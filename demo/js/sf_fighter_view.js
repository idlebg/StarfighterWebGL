// sf_fighter_view.js — draws the fighters of both sides (entries of kind 'fighter', sf_fighters.js) and what is left of them. Positions, rotations, thrust and shields are the sim's,
// interpolated between ticks; the look is invented (models: sf_models_fighters.js, surface: sf_craft_skin.js). Each design is one set of meshes, one InstancedMesh for each level of detail, one
// for the glass of the cockpits close by, one per part for the wreckage, one for the landing gear. Paint, lamps and flames follow the side the entry is on now (sdb.side: 1 = a friend), never the
// type: in a battle both sides fly the types 16 to 19, and a friend can turn.
//
// LEVELS   by how many pixels a cell is high on the screen (NEAR below): ULTRA 0, 1, 2, 3, HIGH 1, 2, 3, LOW 2 and 3. Level 0 is built by SF.workshop while the game runs; until then 1 stands in.
// STATE    what the ship does shows on it: aFly (sf_craft_skin.js) carries the heat of the engines, the flaps, a fresh hit; this view keeps it between pictures and eases it.
// Break-up. Explosion.c explode_ship (SMALL_SHIP) throws up to five sections (Fighters.explodeShip: each of the groups 0..4 on a 1-in-2 roll). A fighter's record has one collision box, all of
// it group 0, so the original draws the hull for the first section and nothing for the others. Here each of the five carries a part of our model (invented): 0 hull, 1 left wing, 2 right wing,
// 3 tail, 4 nose; every part flies and tumbles exactly as its section does.
//
// Reads the game, never writes it (CONTRACTS C23); Math.random only.
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, MAX = 64, RL = (1 << 20) - 1;
  const DIRTY = 1.0;                                       // soot of a wreck part (aInst.x)
  const NEAR = [170, 74, 24];                              // from so many pixels a cell on: level 0, 1, 2 (a cell is about twice a fighter)
  const ease = (a, b, k) => a + (b - a) * k, clamp1 = (v) => Math.max(-1, Math.min(1, v));

  class FighterView {
    constructor(scene, name) {      // name: another kind of craft on the same frame (sf_craft_view.js)
      this.scene = scene; this.group = new THREE.Group(); this.group.name = name || 'fighters'; scene.add(this.group); SF.craftSkin.warm(); this.fire = null; if (!name && SF.CraftFire && SF.gfx.fxScene) { this.fire = new SF.CraftFire(); SF.gfx.fxScene.add(this.fire.mesh); }
      this.last = [];                                      // the fighters of the last frame: whose sections fly now
      this.sets = new Map();                               // side + box signature -> { design, shape, meshes: { l0 .. l3, glass, hull, ..., gear } }
      this.bySection = new Map();                          // a flying section -> { set, part, off, q0 }
      this.state = new Map();                              // fighter -> what is remembered between pictures: heat, flaps, shields, wing tips (vapour)
      this._m = new THREE.Matrix4(); this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
      this._q0 = new THREE.Quaternion(); this._q1 = new THREE.Quaternion(); this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._c = new THREE.Vector3(); this._f = [0, 0, 0, 0];
      this.count = 0; this.wrecks = 0; this.levels = [0, 0, 0, 0];                     // drawn this frame
    }
    // ---- the models of one ships record, built once per session
    _build(rec, side, o) { return SF.buildFighterParts(rec, side, o); }
    _part(e) { return SF.FIGHTER_PARTS[e.centre] || 'hull'; }                       // which part flies as this section
    _side(e) { return (e.sdb && e.sdb.side !== undefined ? e.sdb.side : e.side) === 1 ? 1 : 0; }
    _mesh(s, k, geo, mat) {
      const m = new THREE.InstancedMesh(geo, mat, MAX); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false; m.frustumCulled = false; m.name = (this.group.name === 'fighters' ? 'fighter:' : 'craft:') + s.design + ':' + s.side + ':' + k;
      for (const [n, z] of [['aInst', 2], ['aFly', 4]]) { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * z), z); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); }
      if (mat !== s.glass) SF.gfx.castShadow(m); else m.renderOrder = 2; this.group.add(m); s.mesh[k] = m; s.n[k] = 0; return m;
    }
    _set(rec, side) {
      const key = (side === 1 ? 1 : 0) + rec.boxes[0].slice(4).join() + '|' + JSON.stringify(rec.lasers) + JSON.stringify(rec.thrusters);
      let s = this.sets.get(key); if (s) return s;
      const o = SF.atLevel(1, () => this._build(rec, side)), T = (rec.thrusters || []).map((t) => [-t[0] / P24 * 16, t[2] / P24 * 16, -t[1] / P24 * 16, 0.6]), M = { side, engines: T };
      s = { key, side: side === 1 ? 1 : 0, rec, design: o.design, shape: o.shape, gearHeight: o.gearHeight, mesh: {}, n: {}, M, mats: new Map(), glass: SF.craftSkin.material(Object.assign({ glass: true }, M)), size: Math.max(o.shape.c.W * 2, o.shape.c.y1 - o.shape.c.y0), nozzle: o.nozzle };
      const put = (l, o) => { const g = o.whole.toGeometry(0.5); this._mesh(s, 'l' + l, g.opaque, this._mat(s, o)); if (g.translucent) this._mesh(s, 'g' + l, g.translucent, s.glass); };
      put(1, o); for (const l of [2, 3]) put(l, SF.atLevel(l, () => this._build(rec, side)));
      const torn = SF.atLevel(1, () => this._build(rec, side, { torn: true })); for (const k of ['gear'].concat(SF.FIGHTER_PARTS)) { const g = torn[k] && torn[k].toGeometry(0.5).opaque; if (g) this._mesh(s, k, g, this._mat(s, torn)); }
      this.sets.set(key, s); return s;
    }
    // what moves has another place in the list at every level (only the finest one has nozzles that open): each list has its own material, all with the same program
    _mat(s, o) { const k = JSON.stringify(o.hinges); let m = s.mats.get(k); if (!m) s.mats.set(k, m = SF.craftSkin.material(Object.assign({ hinges: o.hinges }, s.M))); return m; }
    // ULTRA: the finest level, a few milliseconds a design, made between two pictures
    _fine(s) { if (s.asked) return; s.asked = true; const self = this; SF.workshop.add('fighter:' + s.key, (function* () { const o = SF.atLevel(0, () => self._build(s.rec, s.side)); yield; const g = yield* o.whole.geometry(0.5); return [g, o]; })(), ([g, o]) => { self._mesh(s, 'l0', g.opaque, self._mat(s, o)); if (g.translucent) self._mesh(s, 'g0', g.translucent, s.glass); }); }
    // a new game: the models of the types it can meet are built before the first frame, not in the middle of a fight
    prepare(game) {
      this.bySection.clear(); this.state.clear();
      if (!game || !game.fighters || !game.gfx) return 0;
      let n = 0; for (const t of [16, 17, 18, 19]) { const r = game.gfx.ships[String(t)]; if (r && r.boxes && r.boxes.length) for (const side of [0, 1]) { this._set(r, side); n++; } }
      return n;
    }
    _put(s, k, m, dmg, seed, fly) {
      const h = s.mesh[k], i = s.n[k]; if (!h || i >= MAX) return;
      h.setMatrixAt(i, m); const a = h.geometry.getAttribute('aInst').array, f = h.geometry.getAttribute('aFly').array; a[i * 2] = dmg; a[i * 2 + 1] = seed; f[i * 4] = fly[0]; f[i * 4 + 1] = fly[1]; f[i * 4 + 2] = fly[2]; f[i * 4 + 3] = fly[3]; s.n[k] = i + 1;
    }
    _euler(q, xr, yr, zr) { return q.setFromEuler(this._e.set(SF.rotToRad(yr), -SF.rotToRad(xr), SF.rotToRad(zr))); }
    // the rendered pose of a fighter: scene position and quaternion
    pose(e, alpha, refX, refY, pos, q) {
      const a = e.born ? 0 : alpha;
      const ix = (e.px + ((e.x - e.px) | 0) * a) / P24, iy = (e.py + ((e.y - e.py) | 0) * a) / P24, iz = (e.pz + (e.z - e.pz) * a) / P24;
      pos.set(SF.sx(SF.unwrapNear(ix, refX)), SF.sy(iz), SF.sz(SF.unwrapNear(iy, refY)));
      this._euler(this._q0, e.pxr, e.pyr, e.pzr); this._euler(this._q1, e.xr, e.yr, e.zr);
      q.copy(this._q0).slerp(this._q1, a);
      return pos;
    }
    // what the ship does, eased: heat of the engines, how it rolls and pitches (from the turn of the last tick), a hit that fades
    _fly(e, dt, thr) {
      let w = this.state.get(e); const roll = SF.rotToRad(SF.rotDelta((e.zr - e.pzr) & RL)), pitch = SF.rotToRad(SF.rotDelta((e.yr - e.pyr) & RL)), sh = e.shields; if (!w) this.state.set(e, w = { heat: thr, r: 0, p: 0, hit: 0, sh, tips: null });
      if (dt > 0) { const k = 1 - Math.exp(-dt / 0.12); w.heat = ease(w.heat, thr, 1 - Math.exp(-dt / (thr > w.heat ? 0.22 : 0.7))); w.r = ease(w.r, clamp1(-roll / 0.10), k); w.p = ease(w.p, clamp1(-pitch / 0.07), k); w.hit = Math.max(0, w.hit - dt * 3.2); if (sh < w.sh) w.hit = 1; w.sh = sh; }
      const f = this._f; f[0] = w.heat; f[1] = w.r; f[2] = w.p; f[3] = w.hit * w.hit; return w;
    }

    // ships: SF.ShipList; world: SF.World; cam: the camera position (scene); fx: SF.FX, or null (map open, paused)
    update(ships, alpha, refX, refY, time, dt, fx, world, cam) {
      const m = this._m, p = this._p, q = this._qq || (this._qq = new THREE.Quaternion()), C = SF.CELL, U = C / P24, K = SF.FIGHTER_COMMAND, Q = SF.gfx.quality || {}, tier = Q.models === undefined ? 1 : Q.models;
      const A = SF.gfx.U.uAmbUp.value, view = SF.app && SF.app.persp, tall = root.innerHeight || 900, pix = C * tall / (2 * Math.tan((view && view.fov ? view.fov : 60) * Math.PI / 360)); const dark = 1 - Math.min(1, (0.30 * A.x + 0.59 * A.y + 0.11 * A.z) / 0.20), fire = tier && fx ? this.fire : null; SF.craftSkin.update(dark); if (fire) fire.begin(fx.tex, dark);
      for (const s of this.sets.values()) for (const k in s.n) s.n[k] = 0;
      alpha = SF.clamp(alpha, 0, 1);                       // (headless captures run on a clock that can step back)
      this.count = 0; let wrecks = 0; const last = [], L_ = this.levels; L_.fill(0);
      for (const e of ships.items) {
        if (!e.alive) continue;
        if (e.kind === 'shipSection' && (e.stype >> 4) === 1) { this._section(e, alpha, refX, refY, dt, fx, cam); wrecks++; continue; }
        if (e.kind !== 'fighter' || !e.rec || !e.rec.boxes || !e.rec.boxes.length) continue;
        const side = this._side(e), s = this._set(e.rec, side), F = SF.FIGHTER_LIGHT[side]; this.count++; last.push({ rec: e.rec, x: e.x, y: e.y, side });
        this.pose(e, alpha, refX, refY, p, q);
        const deck = e.command === K.TAXI_TURN || e.command === K.TAXI_TAKEOFF, low = deck || e.command === K.TAKEOFF_CLIMB;
        if (low) {
          // on some planets the runway point lies in the deck (record height 0): the model stands on its wheels (view only)
          const g = Math.max(0, world.findHeight(SF.wrap(e.x / P24), SF.wrap(e.y / P24))) / SF.STEPS_PER_CELL * C;
          const need = g + (-s.shape.c.z0 + (deck ? s.gearHeight : 0)) * C; if (p.y < need) p.y = need;
        }
        const full = Math.max(1, (e.perf && e.perf.shields ? e.perf.shields << 5 : 100)), hurt = SF.clamp(1 - e.shields / full, 0, 1), dist = cam.distanceTo(p), taxi = e.command === K.TAXI_TURN, thr = taxi ? 0.06 : SF.clamp(Math.max(0, e.thrustControl | 0) / 1024, 0.22, 1);
        m.compose(p, q, this._s);
        const w = this._fly(e, dt, 0.18 + 0.90 * thr), px = pix / Math.max(dist, 1) * (0.6 + 0.4 * s.size); let l = px > NEAR[0] ? 0 : px > NEAR[1] ? 1 : px > NEAR[2] ? 2 : 3; if (tier < 2 && l === 0) l = 1; if (!tier && l === 1) l = 2; if (l === 0 && !s.mesh.l0) { this._fine(s); l = 1; }
        const dmg = hurt < 0.15 ? 0 : hurt * 0.85, seed = (e.id * 0.137) % 1; this._put(s, 'l' + l, m, dmg, seed, this._f); if (s.mesh['g' + l]) this._put(s, 'g' + l, m, dmg, seed, this._f); L_[l]++;
        if (deck) this._put(s, 'gear', m, 0, 0, this._f);
        if (!fx) continue;
        // ---- flames, the far glow
        const flick = 0.93 + 0.09 * Math.sin(time * 47 + e.id * 2.1), r = s.shape.engines.length > 1 && s.design !== 'BASTION' ? 0.85 : s.shape.c.W > 0.4 ? 1.35 : 0.95;
        const len = (0.5 + 4.6 * thr) * r * flick, wide = Math.max(0.62 * r * (0.75 + 0.35 * thr), dist * 0.0016);
        const T = e.rec.thrusters || [], k = (0.5 + 0.9 * thr) / Math.max(1, T.length * 0.7), jet = fire && px > 15 && !taxi, burn = SF.clamp((w.heat - 0.30) / 0.75, 0, 1), jr = s.nozzle * 0.5;
        for (const t of T) {
          const a = this._a.set(-t[0] * U, t[2] * U, -t[1] * U - 0.05).applyMatrix4(m), ax = a.x, ay = a.y, az = a.z, b = this._b.set(-t[0] * U, t[2] * U, -t[1] * U + len).applyMatrix4(m);
          if (!(jet && fire.put(m, -t[0] * U, t[2] * U, -t[1] * U - jr * 0.5, jr, (3.2 + 9.5 * burn) * flick, burn, 0.55 + 0.6 * burn, side))) fx.spawnBeam(ax, ay, az, b.x, b.y, b.z, wide, F[0], F[1] + 0.08 * thr, F[2], 1e-4, 0.55 + 0.5 * thr, 3);
          // a point in the side's light that keeps a few pixels at any distance, so a fighter is found against the dusk (invented)
          if (!jet || px < 60) fx.add(ax, ay, az, { s0: Math.max(jet ? 0.4 : 1.7 * r, dist * 0.021), life: 1e-4, c: [2.1 * F[0] * k, 1.72 * F[1] * k, 1.7 * F[2] * k], type: 2, seed: 0 });
        }
        const n0 = this._a.set(0, 0, s.shape.c.y1 * C).applyMatrix4(m);
        if (dist < 260) fx.glow(n0.x, n0.y, n0.z, 9 + 9 * thr, F[0], F[1] + 0.06, F[2] + 0.05, 0.7 + 0.6 * thr);
        // a hurt fighter burns: from a third of its shields down, thicker as they go
        if (hurt > 0.62 && dt > 0 && dist < 700 && Math.random() < dt * (12 + 30 * (hurt - 0.62))) {
          fx.add(p.x, p.y, p.z, { v: [0, 1.2, 0], s0: 1.0 * r, s1: 5.5 * r, life: 1.1 + Math.random() * 0.6, c: [0.05, 0.045, 0.045], a: 0.6, grav: -1, drag: 0.6, heat: hurt > 0.8 ? 0.9 : 0.35, cool: 0.35 });
        }
        // vapour off the wing tips in a hard turn, close by
        if (dist < 110 && dt > 0) {
          const roll = Math.abs(SF.rotToRad(SF.rotDelta(e.zr & RL))), bank = SF.clamp((Math.min(roll, Math.PI - roll) - 0.35) * 1.2, 0, 1);
          const L = this._b.set(-s.shape.c.W * C, 0, s.shape.c.y1 * C * 0.8).applyMatrix4(m).clone(), R = this._c.set(s.shape.c.W * C, 0, s.shape.c.y1 * C * 0.8).applyMatrix4(m).clone(), old = w.tips;
          if (old && bank > 0.1 && old[0].distanceTo(L) < 40) {
            fx.spawnBeam(old[0].x, old[0].y, old[0].z, L.x, L.y, L.z, 0.16, 0.95, 0.82, 0.78, 0.45, bank * 0.4, 1); fx.spawnBeam(old[1].x, old[1].y, old[1].z, R.x, R.y, R.z, 0.16, 0.95, 0.82, 0.78, 0.45, bank * 0.4, 1);
          }
          w.tips = [L, R];
        } else w.tips = null;
      }
      for (const e of this.state.keys()) if (!e.alive) this.state.delete(e);
      for (const e of this.bySection.keys()) if (!e.alive) this.bySection.delete(e);
      this.wrecks = wrecks; this.last = last; if (this.fire) { if (!fire) this.fire.n = 0; this.fire.end(); }
      for (const s of this.sets.values()) for (const k in s.n) {
        const h = s.mesh[k], n = s.n[k]; h.count = n; h.visible = n > 0; if (!n) continue;
        h.instanceMatrix.needsUpdate = true; h.geometry.getAttribute('aInst').needsUpdate = true; h.geometry.getAttribute('aFly').needsUpdate = true;
      }
    }

    // ---- one flying section of a broken fighter. Its body turns about the goto point (Explosion.c
    // add_ship_explosion_section); the part keeps the place it had in the ship, so nothing jumps when it breaks
    _section(e, alpha, refX, refY, dt, fx, cam) {
      if (!e.rec || !e.rec.boxes || !e.rec.boxes.length) return;
      const a = e.born ? 0 : alpha, G = this._a, m = this._m, q = this._q1;
      const at = (px, py, pz, x, y, z, out) => out.set(SF.sx(SF.unwrapNear((px + ((x - px) | 0) * a) / P24, refX)), SF.sy((pz + (z - pz) * a) / P24), SF.sz(SF.unwrapNear((py + ((y - py) | 0) * a) / P24, refY)));
      at(e.pgx, e.pgy, e.pgz, e.gx, e.gy, e.gz, G);
      const yr = (e.pyr + SF.rotDelta((e.yr - e.pyr) & RL) * a) & RL, zr = (e.pzr + SF.rotDelta((e.zr - e.pzr) & RL) * a) & RL;
      this._euler(q, e.xr, yr, zr);
      let r = this.bySection.get(e);
      if (!r) {
        const X = at(e.px, e.py, e.pz, e.x, e.y, e.z, this._b), off = X.sub(G).applyQuaternion(this._q0.copy(q).invert());
        let side = e.side, best = 1e9;                      // the section carries no side: the fighter of this record that was nearest does
        if (side === undefined) for (const w of this.last) if (w.rec === e.rec) { const d = Math.hypot((w.x - e.x) | 0, (w.y - e.y) | 0); if (d < best) { best = d; side = w.side; } }
        r = { set: this._set(e.rec, side), part: this._part(e), off: off.clone(), seed: Math.random(), heat: 1 }; this.bySection.set(e, r);
      }
      const p = this._p.copy(r.off).applyQuaternion(q).add(G), f = this._f; r.heat *= Math.exp(-Math.max(dt, 0) / 1.6); f[0] = r.heat; f[1] = f[2] = f[3] = 0;
      m.compose(p, q, this._s); this._put(r.set, r.part, m, DIRTY, r.seed, f);
      if (!fx || !(dt > 0)) return;
      // fire and smoke behind every piece, the hull's the thickest
      const big = r.part === 'hull' ? 1 : 0.6, dist = cam.distanceTo(p); if (dist > 800) return;
      const c = this._c.copy(r.set.mesh[r.part].geometry.boundingSphere.center).applyMatrix4(m);
      const k = 200 / P24; fx.burnPiece(c.x, c.y, c.z, [-((e.gx - e.pgx) | 0) * k, (e.gz - e.pgz) * k, ((e.gy - e.pgy) | 0) * k], 1.0 * big, dt);      // (the smoke: sf_wrecks.js)
      if (r.part === 'hull' && dist < 260) fx.glow(c.x, c.y, c.z, 20, 1.0, 0.45, 0.12, 1.0);
    }
    get meshes() { const out = []; for (const s of this.sets.values()) for (const k in s.mesh) out.push(s.mesh[k]); return out; }
    dispose() { this.scene.remove(this.group); if (this.fire) SF.gfx.fxScene.remove(this.fire.mesh); for (const m of this.meshes) { m.geometry.dispose(); m.dispose(); } for (const s of this.sets.values()) { for (const m of s.mats.values()) m.dispose(); s.glass.dispose(); } this.sets.clear(); }
  }
  SF.FighterView = FighterView;
})(window);
