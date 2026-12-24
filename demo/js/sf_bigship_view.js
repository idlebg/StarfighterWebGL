// sf_bigship_view.js — the big ships (sf_mission.js entries of kind 'big'), whole or in pieces: it knows their poses and hands them on: cruisers of type 32 and 34 to
// SF.CruiserView (sf_cruiser_view.js), stations to SF.StationView, motherships to SF.MotherView (sf_mother_view.js). What it draws itself are records without a design (HULK) and,
// as the base of SF.CraftView, satellites and vehicles. Positions and orientations are the sim's, interpolated between ticks. The look
// is invented; like the buildings, every model is built on the original's decoded collision boxes of its ships record
// (demo/data/graphics_<SET>.js ships[type].boxes): what you see is what a laser hits, and the mothership's docking
// bay (the box of type 1) is the hollow you fly into.
//
// Frames. Collision boxes are in the ship's box frame (Collision.s big_ship_collision_check: x and y reversed
// against the model frame of the fire / thruster points, which rotate_node_from_c turns). Box frame (bx, by, bz) in
// cells -> this file's kit coordinates (x = -bx, y = by, z = bz) -> three.js local (bx, bz, by) * 8: +Z is the
// ship's rear, -Z its nose, as the fighter. A model-frame point (lx, ly, lz) is box-frame (-lx, -ly, lz).
(function (root) {
  'use strict';
  const SF = root.SF;
  const P24 = 16777216;

  // The warships (type 32 and 34: sf_models_bigships.js) are instanced,
  // one set per ships record and side, near and far version. Reads the game, never writes it; Math.random only.
  const FAR = 240, RL = (1 << 20) - 1, DIRTY = 0.72, FULL = { lamps: 1, thrust: 1 };                   // FAR: scene units from the camera to the plain version
  class BigShipView {
    constructor(scene) {
      this.scene = scene; this.mothers = null;          // SF.MotherView, when the first one flies
      this.group = new THREE.Group(); this.group.name = 'bigships'; scene.add(this.group);
      this.sets = new Map();                            // record + side -> { near, far, parts, n, engines, lamps }
      this.bySection = new Map();                       // a flying section -> { set, part, off, seed }
      this.keys = new Map();                            // record -> number
      this.max = 12; this.size = 1;                      // instances per set; size of the smoke (sf_craft_view.js: more, smaller)
      this.cam = new THREE.Vector3(); this.time = 0; this.count = 0; this.wrecks = 0;
      this.cruisers = new.target === BigShipView && SF.CruiserView ? new SF.CruiserView(this) : null;
      this.stations = new.target === BigShipView && SF.StationView ? new SF.StationView(this) : null;      // the SPACE set's type 34 (sf_station_view.js)
      this._q0 = new THREE.Quaternion(); this._q1 = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
      this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._p = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4(); this._s = new THREE.Vector3(1, 1, 1);
    }
    _build(rec, side, lite) { return SF.buildBigShip(rec, side, lite); }
    _side(e) { return (e.sdb && e.sdb.side !== undefined ? e.sdb.side : e.side) === 1 ? 1 : 0; }
    // the models of one ships record in one side's paint, built once per session
    _set(rec, side) {
      let k = this.keys.get(rec); if (k === undefined) this.keys.set(rec, k = JSON.stringify([rec.boxes, rec.lasers, rec.thrusters]));
      const key = (side === 1 ? 1 : 0) + k; let s = this.sets.get(key); if (s) return s;
      if (!this.mat) this.mat = SF.gfx.modelMaterial({ inst: true, emissive: [1.1, 1.05, 0.95] });
      const hi = this._build(rec, side), lo = this._build(rec, side, true);
      s = { design: hi.design, side: hi.side, engines: hi.engines, lamps: hi.lamps, mesh: {}, n: {}, src: hi.parts, all: hi.whole, mids: [] };
      this._mesh(s, 'near', hi.whole); this._mesh(s, 'far', lo.whole); this.sets.set(key, s);
      return s;
    }
    _mesh(s, k, mb) {
      const geo = mb.toGeometry(0.5).opaque; s.n[k] = 0; if (!geo) return null;
      const m = s.mesh[k] = new THREE.InstancedMesh(geo, this.mat, this.max), a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 2), 2);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aInst', a);
      m.count = 0; m.visible = false; m.frustumCulled = false; m.name = this.group.name + ':' + s.design + ':' + s.side + ':' + k; SF.gfx.castShadow(m); this.group.add(m);
      return m;
    }
    _put(s, k, m, dmg, seed) {
      const h = s.mesh[k], i = s.n[k]; if (!h || i >= this.max) return;
      h.setMatrixAt(i, m); const a = h.geometry.getAttribute('aInst').array; a[i * 2] = dmg; a[i * 2 + 1] = seed; s.n[k] = i + 1;
    }
    // a new game: the warships it can meet are built before the first frame, not in the middle of a fight (types: which
    // records; both sides, since a fleet can fly any mix)
    prepare(game, types) {
      this.bySection.clear(); if (!game || !game.gfx) return 0; let n = 0;
      if (!types && game.ships) for (const e of game.ships.items) if (e.kind === 'big' && e.type === SF.MOTHER_SHIP && e.rec) { const s = game.ship, d = s ? Math.hypot(SF.unwrapNear((e.x >>> 0) / P24, s.x) - s.x, SF.unwrapNear((e.y >>> 0) / P24, s.y) - s.y) : 0; n += this._mothers().prepare(e.rec, this._side(e), d); break; }
      for (const t of types || [32, 34]) {
        const r = game.gfx.ships[String(t)]; if (r && this.stations && this.stations.takes({ rec: r })) { const M = game.mm && game.mission && game.mission.ships, S = new Set(M ? M.filter((q) => q.type === t).map((q) => (q.side === 1 ? 1 : 0)) : game.battle ? [0, 1] : []); for (const side of S) { this.stations.prepare(SF.stationDesign(side)); n++; } continue; }
        if (this.cruisers && this.cruisers.takes(r)) { const M = game.mm && game.mission && game.mission.ships, S = new Set(M ? M.filter((q) => q.type === t).map((q) => (q.side === 1 ? 1 : 0)) : game.battle ? [0, 1] : []); if (S.size) n += this.cruisers.prepare(r, S); continue; }
        if (r && r.boxes && r.boxes.length) for (const side of [0, 1]) { this._set(r, side); n++; }
      }
      return n;
    }
    _mothers() { return this.mothers || (this.mothers = new SF.MotherView(this.scene, this)).begin() || this.mothers; }
    // the rendered pose of a big ship (scene position + quaternion), also for the docked camera: out { pos, q }
    pose(e, alpha, refX, refY, out) {
      const a = e.born ? 0 : alpha;
      const ix = (e.px + ((e.x - e.px) | 0) * a) / P24, iy = (e.py + ((e.y - e.py) | 0) * a) / P24, iz = (e.pz + (e.z - e.pz) * a) / P24;
      out.pos.set(SF.sx(SF.unwrapNear(ix, refX)), SF.sy(iz), SF.sz(SF.unwrapNear(iy, refY)));
      this._q0.setFromEuler(this._e.set(SF.rotToRad(e.pyr), -SF.rotToRad(e.pxr), SF.rotToRad(e.pzr)));
      this._q1.setFromEuler(this._e.set(SF.rotToRad(e.yr), -SF.rotToRad(e.xr), SF.rotToRad(e.zr)));
      out.q.copy(this._q0).slerp(this._q1, a);
      return out;
    }
    // ships: SF.ShipList; fx: SF.FX or null (map open: no particles)
    update(ships, alpha, refX, refY, time, fx) {
      this.ships = ships; const dt = this._begin(time, fx), last = [], MV = this.mothers; if (MV) MV.begin(dt, fx);
      for (const e of ships.items) {
        if (!e.alive) continue;
        if (e.kind === 'shipSection' && (e.stype >> 4) === 2) { if (e.stype === SF.MOTHER_SHIP) this._mothers().section(e, SF.clamp(alpha, 0, 1), refX, refY, dt, fx); else this._section(e, SF.clamp(alpha, 0, 1), refX, refY, dt, fx); continue; }
        if (e.kind !== 'big') continue;
        if (e.type !== SF.MOTHER_SHIP) { if (e.rec && e.rec.boxes && e.rec.boxes.length) { this._warship(e, alpha, refX, refY, time, dt, fx); last.push({ rec: e.rec, x: e.x, y: e.y, side: this._side(e) }); } continue; }
        if (e.rec && e.rec.boxes && e.rec.boxes.length) this._mothers().draw(e, alpha, refX, refY, time, dt, fx);
      }
      if (this.mothers) this.mothers.end();
      this._end(last);
    }
    // the frame of the instanced sets: counters to zero, seconds since the last frame; then the counts to the GPU.
    // last: the ships of this frame { rec, x, y, side }: whose sections fly in the next one
    _begin(time, fx) {
      const dt = fx ? SF.clamp(time - this.time, 0, 0.1) : 0; this.time = time; if (fx) this.cam.set(fx.cx, fx.cy, fx.cz);
      for (const s of this.sets.values()) for (const k in s.n) s.n[k] = 0; if (this.stations) this.stations.begin(time, fx);
      if (this.cruisers) this.cruisers.begin(time, fx, dt); this.count = 0; this.wrecks = 0; return dt;
    }
    _end(last) {
      if (this.stations) this.stations.end(); if (this.cruisers) this.cruisers.end(); this.last = last; for (const e of this.bySection.keys()) if (!e.alive) this.bySection.delete(e);
      for (const s of this.sets.values()) for (const k in s.n) {
        const h = s.mesh[k], n = s.n[k]; if (!h) continue; h.count = n; h.visible = n > 0; if (!n) continue;
        h.instanceMatrix.needsUpdate = true; h.geometry.getAttribute('aInst').needsUpdate = true;
      }
    }
    // ---- a warship: hull, flames, lamps, the fires of a hurt one. The paint follows the side it is on now
    _warship(e, alpha, refX, refY, time, dt, fx) {
      const side = this._side(e), own = this.stations && this.stations.takes(e), mine = !own && this.cruisers && this.cruisers.takes(e.rec), s = own || mine ? null : this._set(e.rec, side), p = this._p, m = this._m, C = SF.CELL; this.count++;
      this.pose(e, alpha, refX, refY, { pos: p, q: this._q }); m.compose(p, this._q, this._s);
      const cam = this.cam, dist = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z), full = Math.max(1, e.perf && e.perf.shields ? e.perf.shields << 5 : 100), hurt = SF.clamp(1 - e.shields / full, 0, 1), seed = ((e.sdb && e.sdb.start ? e.sdb.start[0] * 7 + e.sdb.start[1] * 13 : 5) * 0.137) % 1;
      if (own) { this.stations.draw(e, e.benchHurt === undefined ? hurt : e.benchHurt, m, side, seed, dt); return; }
      if (mine) { this.cruisers.draw(e, m, side, e.benchHurt === undefined ? hurt : e.benchHurt, seed, time, dt, fx, this.ships, refX, refY); return; }
      this._put(s, dist > FAR ? 'far' : 'near', m, hurt < 0.2 ? 0 : 0.16 + 0.62 * (hurt - 0.2), seed);
      if (!fx) return;
      const L = SF.BIGSHIP_LIGHT[side], on = fx.power ? fx.power(e) : FULL, flick = (0.94 + 0.07 * Math.sin(time * 37 + seed * 40)) * (0.2 + 0.8 * on.thrust), dim = 0.3 + 0.7 * on.thrust, at = (x, y, z, v) => v.set(-x * C, z * C, y * C).applyMatrix4(m);
      let gx = 0, gy = 0, gz = 0, gn = 0;
      for (const n of s.engines) {
        const r = n[3] * C, a = at(n[0], n[1] - 0.06, n[2], this._a), ax = a.x, ay = a.y, az = a.z, b = at(n[0], n[1] + (0.35 + n[3] * 4.2) * flick, n[2], this._b); gx += ax; gy += ay; gz += az; gn++;
        fx.spawnBeam(ax, ay, az, b.x, b.y, b.z, Math.max(r * 2.6, dist * 0.004), L[0], L[1], L[2], 1e-4, (side ? 0.72 : 0.55) * on.thrust, 3);
        // a point of the side's own light that keeps a few pixels at any distance: friend or foe before the hull can be read
        fx.add(ax, ay, az, { s0: Math.max(r * 6.5, dist * 0.030), life: 1e-4, c: [L[0] * 1.7 * dim, L[1] * 1.7 * dim, L[2] * 1.7 * dim], type: 2, seed: 0 });
      }
      if (gn && dist < 380) fx.glow(gx / gn, gy / gn, gz / gn, 40, L[0], L[1], L[2], 1.2 * on.thrust);
      if (dist < 700 && on.lamps) for (let i = 0; i < s.lamps.length; i++) {            // running lights: a double flash, one after the other
        const t = (time * 0.62 + i * 0.137 + seed) % 1; if (t > 0.05 && (t < 0.10 || t > 0.15)) continue;
        const q = s.lamps[i], a = at(q[0], q[1], q[2], this._a); fx.add(a.x, a.y, a.z, { s0: Math.max(2.2, dist * 0.013), life: 1e-4, c: [L[0] * 1.9 + 0.2, L[1] * 1.9, L[2] * 1.9], type: 2, seed: 0 });
      }
      if (hurt > 0.4 && dt > 0 && dist < 900) this._burn(s, hurt, seed, dt, dist, m, fx);
    }
    // burning decks, more of them as the shields go
    _burn(s, hurt, seed, dt, dist, m, fx) {
      if (!s.mids.length) this._mids(s); const z0 = this.size, n = Math.ceil((1 + Math.floor((hurt - 0.4) * 11)) * Math.min(1, z0 * 1.4)), o = Math.floor(seed * 97), C = SF.CELL;
      for (let i = 0; i < n; i++) {
        const q = s.mids[(i + o) % s.mids.length], a = this._a.set(-q[0] * C, q[2] * C, q[1] * C).applyMatrix4(m), x = a.x, y = a.y, z = a.z;
        if (Math.random() < dt * 22) fx.add(x + (Math.random() - 0.5) * 2 * z0, y, z + (Math.random() - 0.5) * 2 * z0, { v: [0, (5 + Math.random() * 3) * z0, 0], s0: 2.2 * z0, s1: 3.6 * z0, life: 0.55 + Math.random() * 0.3, c: [0.06, 0.045, 0.04], a: 0.8, grav: -3, drag: 0.6, heat: 1.05, cool: 0.9 });
        if (Math.random() < dt * 7) fx.add(x, y + 1.5 * z0, z, { v: [Math.random() - 0.5, 4.5 * z0, Math.random() - 0.5], s0: 2 * z0, s1: (9 + 5 * hurt) * z0, life: 1.6 + Math.random(), c: [0.045, 0.040, 0.040], a: 0.55, grav: -1.4, drag: 0.5, heat: 0.7, cool: 0.3 });
        if (i === 0 && dist < 380) fx.glow(x, y + 2 * z0, z, 10 + 16 * z0, 1.0, 0.42, 0.10, 0.9 + 0.5 * Math.random());
      }
    }
    // places on the hull where a hurt ship burns: decks of its own model that look up, spread over the whole ship
    _mids(s) {
      const V = s.all.verts, up = []; for (let i = 0; i < V.length; i += 16) if (V[i + 4] > 0.8 && V[i + 12] < 0.35) up.push(i);
      const n = up.length || 1; for (let k = 0; k < 14; k++) { const i = up[Math.floor(((k * 0.618) % 1) * n)] || 0; s.mids.push([-V[i] / 16, V[i + 2] / 16, V[i + 1] / 16]); }
    }
    // ---- one flying section of a broken warship: the part of our model on that collision group (records with a single
    // group: the whole hull). It turns about the sim's goto point and keeps the place it had, so nothing jumps
    _section(e, alpha, refX, refY, dt, fx) {
      if (!e.rec || !e.rec.boxes || !e.rec.boxes.length) return; if (this.cruisers && !(this.stations && this.stations.takes(e)) && this.cruisers.takes(e.rec)) { this.cruisers.section(e, alpha, refX, refY, dt, fx); return; } let r = this.bySection.get(e);
      const a = e.born ? 0 : alpha, G = this._a, m = this._m, q = this._q1;
      const at = (px, py, pz, x, y, z, out) => out.set(SF.sx(SF.unwrapNear((px + ((x - px) | 0) * a) / P24, refX)), SF.sy((pz + (z - pz) * a) / P24), SF.sz(SF.unwrapNear((py + ((y - py) | 0) * a) / P24, refY)));
      at(e.pgx, e.pgy, e.pgz, e.gx, e.gy, e.gz, G);
      const yr = (e.pyr + SF.rotDelta((e.yr - e.pyr) & RL) * a) & RL, zr = (e.pzr + SF.rotDelta((e.zr - e.pzr) & RL) * a) & RL;
      q.setFromEuler(this._e.set(SF.rotToRad(yr), -SF.rotToRad(e.xr), SF.rotToRad(zr)));
      if (this.stations && this.stations.takes(e)) {              // a station: one of its five parts
        if (!r) { const X = at(e.px, e.py, e.pz, e.x, e.y, e.z, this._b); r = { name: SF.stationDesign(e.side !== undefined ? e.side : this._sideOf(e)), off: X.sub(G).applyQuaternion(this._q0.copy(q).invert()).clone(), seed: Math.random() }; this.bySection.set(e, r); }
        const p = this._p.copy(r.off).applyQuaternion(q).add(G); m.compose(p, q, this._s); this.stations.section(r.name, e.centre % 5, m, r.seed); this.wrecks++; return;
      }
      if (!r) {
        // whose it was: the section carries no side, the last warship seen of this type near this place does
        const s = this._set(e.rec, e.side !== undefined ? e.side : this._sideOf(e)), k = 'part' + e.centre; if (!(k in s.n)) this._mesh(s, k, s.src[e.centre] || s.src[0]);
        const X = at(e.px, e.py, e.pz, e.x, e.y, e.z, this._b), off = X.sub(G).applyQuaternion(this._q0.copy(q).invert());
        r = { set: s, part: k, off: off.clone(), seed: Math.random() }; this.bySection.set(e, r);
      }
      if (!r.set.mesh[r.part]) return; this.wrecks++;
      const p = this._p.copy(r.off).applyQuaternion(q).add(G); m.compose(p, q, this._s); this._put(r.set, r.part, m, this.size === 1 ? DIRTY : 0.25, r.seed);
      if (!fx || !(dt > 0)) return;
      const B = r.set.mesh[r.part].geometry.boundingBox, c = this._b.set(B.min.x + Math.random() * (B.max.x - B.min.x), (B.min.y + B.max.y) / 2, B.min.z + Math.random() * (B.max.z - B.min.z)).applyMatrix4(m);
      if (Math.hypot(c.x - this.cam.x, c.z - this.cam.z) > 900) return;
      const k = 200 / P24; fx.burnPiece(c.x, c.y, c.z, [-((e.gx - e.pgx) | 0) * k, (e.gz - e.pgz) * k, ((e.gy - e.pgy) | 0) * k], 3.4 * this.size, dt);      // (the smoke: sf_wrecks.js)
      if (Math.random() < dt * 14) fx.sparks(c.x, c.y, c.z, 2, 14 * this.size, 0.3 * this.size + 0.05, [8, 3, 0.6], 0.9);
      if (this.size === 1 || e.centre === 0) fx.glow(c.x, c.y, c.z, 44 * this.size + 6, 1.0, 0.45, 0.12, 1.3);
    }
    _sideOf(e) { let side = 0, best = 1e9; for (const w of this.last || []) { if (w.rec !== e.rec) continue; const d = Math.hypot((w.x - e.x) | 0, (w.y - e.y) | 0); if (d < best) { best = d; side = w.side; } } return side; }
    get meshes() { const out = [this.group]; if (this.cruisers) out.push(this.cruisers.group); if (this.stations) out.push(this.stations.group, this.stations.glass); if (this.mothers) out.push(...this.mothers.groups); return out; }
    dispose() {
      if (this.stations) this.stations.dispose(); if (this.cruisers) this.cruisers.dispose(); if (this.mothers) this.mothers.dispose(); this.scene.remove(this.group);
      for (const s of this.sets.values()) for (const k in s.mesh) { s.mesh[k].geometry.dispose(); s.mesh[k].dispose(); } this.sets.clear(); if (this.mat) this.mat.dispose();
    }
  }
  SF.BigShipView = BigShipView;
})(window);
