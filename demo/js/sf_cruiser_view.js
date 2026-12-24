// sf_cruiser_view.js — draws the cruisers (big ships of type 32 and 34; models: sf_models_cruisers.js, surface: sf_cruiser_skin.js), whole, hurt and in pieces. SF.BigShipView hands them over;
// the poses are the sim's.
//   - every design in one side's paint is one set of instanced meshes, one for each level of detail (LEVEL below, as the mothership has them); her shadow is drawn from a coarser one. What the
//     mission can meet is ready before the first picture, the finest level (ULTRA) and the torn parts of a wreck are built in small steps while the game runs (SF.workshop)
//   - guns turn: theirs to the pilot, ours to the nearest enemy, with the speed of something heavy; without a target they go back to rest
//   - hurt: soot, holes, lost plates over glowing wounds (skin), burning decks here, blasts and failing power from sf_wrecks.js (fx.power): lamps go out, engines cough, red light in need
//   - the end: the simulation throws each of five parts on a roll of one in two; those fly as it says, torn open where they broke off (a ship with one collision group breaks into parts of our
//     own). The others it blows to bits: one sees them too, for a moment, before they burst
// Reads the game, never writes it; Math.random only.
(function (root) {
  'use strict';
  const SF = root.SF, S = SF.MODEL_SCALE, C = SF.CELL, P24 = 16777216, RL = (1 << 20) - 1, K = 16, MAX = 14, GUNS = 72, FULL = { lamps: 1, thrust: 1 }, ONE = new THREE.Vector3(1, 1, 1);
  // [level of detail, things smaller than this are left out]; NEED: the smallest thing (metres) a level lacks; SHADE: the finest level each quality casts a shadow from
  const LEVEL = [[0], [1], [2, 0.3], [2], [3]], NEED = [0, 0.25, 0.4, 0.9, 2.8], MID = 3, LAST = 4, SHADE = [3, 2, 1];
  const clamp = SF.clamp, ease = (v, to, k) => v + (to - v) * k, turn = (d) => { d %= 6.2831853; return d > 3.14159265 ? d - 6.2831853 : d < -3.14159265 ? d + 6.2831853 : d; };
  class CruiserView {
    constructor(host) {
      this.host = host; this.group = new THREE.Group(); this.group.name = 'cruisers'; host.scene.add(this.group); this.sets = new Map(); this.guns = {}; this.state = new Map(); this.bySection = new Map(); this.loose = []; this.pv = new SF.PassView(); this.pv.wide = 1.25; this.pv.slack = 14; this.seen = false;
      SF.cruiserSkin.warm(); this.fire = null; if (SF.CraftFire && SF.gfx.fxScene) { this.fire = new SF.CraftFire(); SF.gfx.fxScene.add(this.fire.mesh); }
      SF.onPass(host.scene, (cam, high) => { if (cam.isPerspectiveCamera && (!SF.app || !SF.app.persp || cam === SF.app.persp)) { this.pv.set(cam, high); this.seen = true; } });
      this._m = new THREE.Matrix4(); this._n = new THREE.Matrix4(); this._i = new THREE.Matrix4(); this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._c = new THREE.Vector3(); this._p = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._q0 = new THREE.Quaternion(); this._t = new THREE.Vector3(); this._f = [1, 1, 0, 0];
    }
    get models() { return SF.gfx.quality ? SF.gfx.quality.models : 1; }
    get base() { return 2 - this.models; }
    hurry() { const A = SF.app; return !A || !!A.sceneRunning || !!A.freeze || !!A._bench; }
    takes(rec) { return !!(rec && rec.boxes && rec.boxes.length && SF.cruiserDesign(rec)); }
    // ---- the models
    _mesh(s, k, geo, mat, max) {
      if (!geo) return null; const m = new THREE.InstancedMesh(geo, mat, max || MAX); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false; m.frustumCulled = false; m.name = 'cruiser:' + s.design + ':' + s.side + ':' + k;
      for (const [n, z] of [['aInst', 2], ['aFly', 4]]) { const a = new THREE.InstancedBufferAttribute(new Float32Array((max || MAX) * z), z); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); }
      if (mat === s.glass) m.renderOrder = 2; this.group.add(m); s.mesh[k] = m; s.n[k] = 0; return m;
    }
    _level(s, l) {                                                 // one level, now
      if (s.lv[l]) return; const o = SF.buildCruiser(s.rec, { side: s.side, lod: LEVEL[l][0], miss: LEVEL[l][1] }); this._put_level(s, l, o, o.whole.toGeometry(S));
    }
    _put_level(s, l, o, g) {
      if (s.lv[l]) return; s.lv[l] = true; this._mesh(s, 'l' + l, g.opaque, s.mat); if (g.translucent) this._mesh(s, 'g' + l, g.translucent, s.glass);
      if (l >= 1) { const c = new THREE.BufferGeometry(); c.index = g.opaque.index; for (const k of ['position', 'normal', 'uv', 'aColor', 'aMat', 'aFace', 'aExt']) if (g.opaque.attributes[k]) c.setAttribute(k, g.opaque.attributes[k]); c.boundingBox = g.opaque.boundingBox; c.boundingSphere = g.opaque.boundingSphere; this._mesh(s, 's' + l, c, s.mat).layers.set(1); }      // the same model for the shadows, with a list of its own
      if (!s.box) { s.box = g.opaque.boundingBox; s.ball = g.opaque.boundingSphere; }
    }
    *_steps(s, l) { const o = yield* SF.cruiserSteps(s.rec, { side: s.side, lod: LEVEL[l][0], miss: LEVEL[l][1] }), g = yield* o.whole.geometry(S); return { o, g }; }
    *_torn(s) { const l = this.models ? 1 : 2, o = yield* SF.cruiserSteps(s.rec, { side: s.side, lod: LEVEL[l][0], miss: LEVEL[l][1], torn: true }), out = []; for (const p of o.parts) out.push(p.indices.length ? (yield* p.geometry(S)).opaque : null); return out; }
    _tornReady(s, L) { if (s.torn) return; s.torn = true; L.forEach((g, i) => { if (g) { this._mesh(s, 'p' + i, g, s.mat); SF.gfx.castShadow(s.mesh['p' + i]); } }); }
    set(rec, side) {
      const design = SF.cruiserDesign(rec), key = design + (side === 1 ? 1 : 0); let s = this.sets.get(key); if (s) return s;
      const o = SF.buildCruiser(rec, { side, lod: 3 }), M = { side, engines: o.engines.slice().sort((a, b) => b[3] - a[3]) };
      s = { key, rec, design, side: side === 1 ? 1 : 0, mesh: {}, n: {}, lv: [], torn: false, asked: {}, loose: o.loose, engines: o.engines, turrets: o.turrets, ends: o.ends, size: 1, mids: o.fires.map((p) => [-p[0] / K, p[2] / K, p[1] / K]), mat: SF.cruiserSkin.material(M), glass: SF.cruiserSkin.material(Object.assign({ glass: true }, M)) };
      this._put_level(s, LAST, o, o.whole.toGeometry(S)); this._level(s, MID); this._level(s, 2); this.sets.set(key, s); return s;
    }
    // what a mission can meet, before its first picture. types: ships types, sides: a list for each
    prepare(rec, sides) { let n = 0; for (const side of sides) { const s = this.set(rec, side); if (this.base < 2) this._level(s, 1); this._ask(s, 'torn'); if (this.base === 0) this._ask(s, 0); this._gun(side, 1); this._gun(side, 2); n++; } return n; }
    // a level (or 'torn': the parts of a wreck) goes on the work list; now: it cannot wait
    _ask(s, what, first, now) {
      if (what === 'torn' ? s.torn : s.lv[what]) return; const key = 'cruiser:' + s.key + ':' + what; if (now && SF.workshop.has(key)) { SF.workshop.finish((k) => k === key); return; } if (s.asked[what] && !now) return;
      if (now || this.hurry()) { if (what === 'torn') { const J = this._torn(s); let r = J.next(); while (!r.done) r = J.next(); this._tornReady(s, r.value); } else this._level(s, what); return; }
      s.asked[what] = true; if (what === 'torn') SF.workshop.add(key, this._torn(s), (L) => this._tornReady(s, L), first); else SF.workshop.add(key, this._steps(s, what), (r) => this._put_level(s, what, r.o, r.g), first);
    }
    // the best there is for level l
    _best(s, l) { if (s.lv[l]) return l; this._ask(s, l, true); if (s.lv[l]) return l; for (let n = l + 1; n <= LAST; n++) if (s.lv[n]) return n; return LAST; }
    _gun(side, l) {
      const key = side + ':' + l; let g = this.guns[key]; if (g) return g; g = this.guns[key] = { design: 'gun', side, mesh: {}, n: {}, mat: SF.cruiserSkin.material({ side }), glass: null }; const o = SF.buildCruiserGun(side, l > 1 ? 2 : this.base ? 1 : 0, l > 1 ? 0.12 : undefined); for (const k of ['head', 'barrels']) { this._mesh(g, k, o[k].toGeometry(S).opaque, g.mat, GUNS); SF.gfx.castShadow(g.mesh[k]); } return g;
    }
    _put(s, k, m, dmg, seed, f) {
      const h = s.mesh[k], i = s.n[k]; if (!h || i >= h.instanceMatrix.count) return; h.setMatrixAt(i, m); const a = h.geometry.getAttribute('aInst').array, b = h.geometry.getAttribute('aFly').array; a[i * 2] = dmg; a[i * 2 + 1] = seed; b[i * 4] = f[0]; b[i * 4 + 1] = f[1]; b[i * 4 + 2] = f[2]; b[i * 4 + 3] = f[3]; s.n[k] = i + 1;
    }
    _slot(d) { const V = this.pv, px = S * V.k / Math.max(1, d); let l = this.base; if (CruiserView.force !== undefined) return Math.max(l, CruiserView.force); while (l < LAST && NEED[l + 1] * px < V.tol) l++; return l; }

    // ---- a frame
    begin(time, fx, dt) { if (SF.workshop.length && !this.host.mothers) SF.workshop.run(3); for (const s of this.sets.values()) for (const k in s.n) s.n[k] = 0; for (const g in this.guns) for (const k in this.guns[g].n) this.guns[g].n[k] = 0; for (const w of this.state.values()) w.seen = false; this.flames = this.models > 0 && fx ? this.fire : null; if (this.flames) this.flames.begin(fx.tex, 0.5); this._flying(dt || 0, fx); }
    end() {
      const show = (s) => { for (const k in s.n) { const h = s.mesh[k], n = s.n[k]; h.count = n; h.visible = n > 0; if (n) { h.instanceMatrix.needsUpdate = true; h.geometry.getAttribute('aInst').needsUpdate = true; h.geometry.getAttribute('aFly').needsUpdate = true; } } };
      for (const s of this.sets.values()) show(s); for (const g in this.guns) show(this.guns[g]); if (this.fire) { if (!this.flames) this.fire.n = 0; this.fire.end(); } for (const [e, w] of this.state) if (!w.seen) { if (!e.alive) this._burst(e, w); this.state.delete(e); } for (const e of this.bySection.keys()) if (!e.alive) this.bySection.delete(e);
    }
    draw(e, m, side, hurt, seed, time, dt, fx, ships, refX, refY) {
      const s = this.set(e.rec, side), host = this.host, cam = host.cam; let w = this.state.get(e); if (!w || w.set !== s) this.state.set(e, w = { set: s, heat: 0.7, hit: 0, sh: e.shields, lv: -1, cough: 0, guns: s.turrets.map(() => [0, 0.06]), m: new THREE.Matrix4(), at: new THREE.Vector3(), gone: {} }); w.seen = true; w.m.copy(m); w.at.setFromMatrixPosition(m);
      const L = this._c.copy(cam).applyMatrix4(this._i.copy(m).invert()), B = s.box, d = Math.hypot(Math.max(B.min.x - L.x, 0, L.x - B.max.x), Math.max(B.min.y - L.y, 0, L.y - B.max.y), Math.max(B.min.z - L.z, 0, L.z - B.max.z));
      if (this.seen) { const n = this._slot(d * 0.94), f = this._slot(d * 1.06); if (w.lv < n || w.lv > f) w.lv = w.lv < n ? n : f; } else w.lv = Math.max(this.base, 2);
      // ---- her state: heat of the engines, power, need, a fresh hit
      const on = fx && fx.power ? fx.power(e) : FULL, cough = hurt > 0.6 && Math.sin(time * 2.3 + seed * 40) + Math.sin(time * 5.1 + seed * 9) > 0.9 ? 0.35 : 1; w.heat = ease(w.heat, (0.30 + 0.62 * on.thrust) * cough, dt > 0 ? 1 - Math.exp(-dt / 0.25) : 0); if (dt > 0) w.hit = Math.max(0, w.hit - dt * 3); if (e.shields < w.sh) w.hit = 1; w.sh = e.shields;
      const F = this._f, dmg = hurt < 0.10 ? 0 : 0.08 + 0.70 * (hurt - 0.10); F[0] = w.heat; F[1] = on.lamps; F[2] = clamp((hurt - 0.5) * 4, 0, 1); F[3] = w.hit * w.hit * 0.5;
      const G = this._a.copy(s.ball.center).applyMatrix4(m), l = this._best(s, w.lv); if (!this.seen || this.pv.ball(G.x, G.y, G.z, s.ball.radius)) { this._put(s, 'l' + l, m, dmg, seed, F); this._put(s, 'g' + l, m, dmg, seed, F); } this._put(s, 's' + this._best(s, Math.max(l, SHADE[this.models], 1)), m, dmg, seed, F);
      if (d < 520) this._aim(s, w, m, L, d, side, dmg, seed, F, dt, ships, refX, refY); if (!fx) return;
      this._light(s, w, m, side, d, seed, time, on, fx, L); if (hurt > 0.4 && dt > 0 && d < 900) host._burn(s, hurt, seed, dt, d, m, fx);
    }
    // ---- the guns: whom they mean, how fast they turn
    _target(side, ships, refX, refY, P) {
      const g = SF.app && SF.app.game, near = (x, y, z, out) => out.set(SF.sx(SF.unwrapNear(x, refX)), SF.sy(z), SF.sz(SF.unwrapNear(y, refY)));
      if (side === 0) { const p = SF.app && SF.app.ship; if (!p || (SF.app.proxy && SF.app.proxy.suspended)) return null; near(p.x, p.y, p.z, this._t); return this._t.distanceTo(P) < 60 * C ? this._t : null; }
      let best = 40 * C, hit = null; for (const o of ships.items) { if (!o.alive || !o.sdb || o.sdb.side === 1 || o.sdb.alive !== 1 || (o.kind !== 'fighter' && o.kind !== 'big') || (SF.isCloaked && SF.isCloaked(o))) continue; near((o.x >>> 0) / P24, (o.y >>> 0) / P24, o.z / P24, this._b); const q = this._b.distanceTo(P); if (q < best) { best = q; hit = (this._h || (this._h = new THREE.Vector3())).copy(this._b); } } return g ? hit : null;
    }
    _aim(s, w, m, L, d, side, dmg, seed, F, dt, ships, refX, refY) {
      if (!s.turrets.length) return; const T = this._target(side, ships, refX, refY, this._p.setFromMatrixPosition(m)), g = this._gun(side, d < 70 && this.models ? 1 : 2), loc = T ? this._b.copy(T).applyMatrix4(this._i.copy(m).invert()) : null, step = dt > 0 ? dt : 0;
      s.turrets.forEach((t, i) => {
        const b = t.base || (t.base = basis(t)), a = w.guns[i]; let yaw = 0, pitch = 0.06; if (loc) { const x = loc.x - b.p[0], y = loc.y - b.p[1], z = loc.z - b.p[2], X = x * b.X[0] + y * b.X[1] + z * b.X[2], Y = x * b.Y[0] + y * b.Y[1] + z * b.Y[2] - 0.62 * t.r * S, Z = x * b.Z[0] + y * b.Z[1] + z * b.Z[2]; const h = Math.hypot(X, Z); if (Y > -0.25 * h) { yaw = Math.atan2(-X, -Z); pitch = clamp(Math.atan2(Y, h), -0.05, 1.35); } }
        const v = 1.1 * step; if (step === 0 && this.hurry()) { a[0] = yaw; a[1] = pitch; } else { a[0] += clamp(turn(yaw - a[0]), -v, v); a[1] += clamp(pitch - a[1], -v * 0.7, v * 0.7); }
        const M = this._n, r = t.r, ca = Math.cos(a[0]), sa = Math.sin(a[0]), cp = Math.cos(a[1]), sp = Math.sin(a[1]), e = M.elements, x = [0, 1, 2].map((k) => b.X[k] * ca - b.Z[k] * sa), z = [0, 1, 2].map((k) => b.X[k] * sa + b.Z[k] * ca);
        for (let k = 0; k < 3; k++) { e[k] = x[k] * r; e[4 + k] = b.Y[k] * r; e[8 + k] = z[k] * r; e[12 + k] = b.p[k]; } e[3] = e[7] = e[11] = 0; e[15] = 1; this._put(g, 'head', this._i.multiplyMatrices(m, M), dmg, seed, F);
        const u = 0.62 * r * S; for (let k = 0; k < 3; k++) { const Y = b.Y[k] * cp + z[k] * sp, Z = z[k] * cp - b.Y[k] * sp; e[k] = x[k] * r; e[4 + k] = Y * r; e[8 + k] = Z * r; e[12 + k] = b.p[k] + b.Y[k] * u - Y * u; } this._put(g, 'barrels', this._i.multiplyMatrices(m, M), dmg, seed, F);
      });
    }
    // ---- flames, lamps, their light
    _light(s, w, m, side, dist, seed, time, on, fx, eye) {
      const P = SF.BIGSHIP_LIGHT[side], LG = SF.gfx.lights, flick = 0.94 + 0.07 * Math.sin(time * 37 + seed * 40), burn = clamp((w.heat - 0.12) / 0.8, 0, 1), near = dist < 220 && this.flames; let gx = 0, gy = 0, gz = 0, n = 1e9; const cam = this.host.cam;
      const at = (x, y, z, v) => v.set(x * S, y * S, z * S).applyMatrix4(m);
      for (const q of s.engines) {
        const r = q[3] * S, a = at(q[0], q[1], q[2], this._a), ax = a.x, ay = a.y, az = a.z, b = at(q[0], q[1], q[2] + (6 + q[3] * 9) * flick * (0.3 + 0.7 * burn), this._b), far = clamp((dist - 60) / 260, 0, 1); const nd = Math.hypot(ax - cam.x, ay - cam.y, az - cam.z); if (nd < n) { n = nd; const t = 5 / (b.distanceTo(a) || 1); gx = ax + (b.x - ax) * t; gy = ay + (b.y - ay) * t; gz = az + (b.z - az) * t; }      // (the light of the flames hangs behind the engine that is nearest to the eye)
        if (near) this.flames.put(m, q[0] * S, q[1] * S, q[2] * S, r * 0.95, 9 + 5 * burn, burn * flick, 1, side); else fx.spawnBeam(ax, ay, az, b.x, b.y, b.z, Math.max(r * 2.4, dist * 0.004), P[0], P[1], P[2], 1e-4, (side ? 0.72 : 0.55) * burn, 3);
        // a point of the side's own light that keeps a few pixels at any distance: friend or foe before the hull can be read
        fx.add(ax, ay, az, { s0: Math.max(r * (2.6 + 3.4 * far), dist * 0.028), life: 1e-4, c: [P[0] * (0.8 + 0.9 * far) * burn, P[1] * (0.8 + 0.9 * far) * burn, P[2] * (0.8 + 0.9 * far) * burn], type: 2, seed: 0 });
        if (LG && LG.put && dist < 150 && this.models > 1) LG.put(ax, ay, az, 9 + r * 7, P[0], P[1], P[2], 0.9 * burn * flick, b.x, b.y, b.z);
      }
      if (n < 420) fx.glow(gx, gy, gz, 26, P[0], P[1], P[2], 0.8 * burn);
      if (dist < 900 && on.lamps > 0.4) s.ends.forEach((q, i) => {            // running lights: a double flash, one after the other
        const t = (time * 0.62 + i * 0.137 + seed) % 1; if (t > 0.05 && (t < 0.10 || t > 0.15)) return; const a = at(q[0], q[1], q[2], this._a), c = side && i % 4 === 3 ? [0.2, 1.8, 0.7] : side && i % 4 === 2 ? [2.0, 0.3, 0.2] : [P[0] * 1.9 + 0.2, P[1] * 1.9, P[2] * 1.9]; fx.add(a.x, a.y, a.z, { s0: Math.max(1.6, dist * 0.011), life: 1e-4, c, type: 2, seed: 0 });
      });
    }

    // ---- one flying part of a broken ship. It turns about the sim's goto point and keeps the place it had, so nothing jumps
    section(e, alpha, refX, refY, dt, fx) {
      let r = this.bySection.get(e); const a = e.born ? 0 : alpha, G = this._a, q = this._q, host = this.host, at = (px, py, pz, x, y, z, out) => out.set(SF.sx(SF.unwrapNear((px + ((x - px) | 0) * a) / P24, refX)), SF.sy((pz + (z - pz) * a) / P24), SF.sz(SF.unwrapNear((py + ((y - py) | 0) * a) / P24, refY)));
      at(e.pgx, e.pgy, e.pgz, e.gx, e.gy, e.gz, G); const yr = (e.pyr + SF.rotDelta((e.yr - e.pyr) & RL) * a) & RL, zr = (e.pzr + SF.rotDelta((e.zr - e.pzr) & RL) * a) & RL; q.setFromEuler(host._e.set(SF.rotToRad(yr), -SF.rotToRad(e.xr), SF.rotToRad(zr)));
      if (!r) {
        const s = this.set(e.rec, e.side !== undefined ? (e.side === 1 ? 1 : 0) : host._sideOf(e)); this._ask(s, 'torn', true, true);
        r = { set: s, k: 'p' + e.centre, off: at(e.px, e.py, e.pz, e.x, e.y, e.z, this._b).sub(G).applyQuaternion(this._q0.copy(q).invert()).clone(), seed: Math.random(), t: 0 }; this.bySection.set(e, r);
        let near = null, best = 9e9; for (const [, w] of this.state) if (w.set === s && w.at) { const d = w.at.distanceTo(G); if (d < best) { best = d; near = w; } } if (near && best < 60) near.gone[e.centre] = true;      // this part flies as the simulation says
      }
      if (!r.set.mesh[r.k]) return; r.t += dt; host.wrecks++; this._piece(r, this._m.compose(this._p.copy(r.off).applyQuaternion(q).add(G), q, ONE), dt, fx, [-((e.gx - e.pgx) | 0) * 200 / P24, (e.gz - e.pgz) * 200 / P24, ((e.gy - e.pgy) | 0) * 200 / P24], e.centre < 2);
    }
    // a piece in flight: its glow cools down, fire and sparks trail from it. v: units a second
    _piece(r, m, dt, fx, v, smoke) {
      const F = this._f, h = r.set.mesh[r.k]; F[0] = 0.95 * Math.exp(-r.t * 0.25); F[1] = F[2] = F[3] = 0; this._put(r.set, r.k, m, 0.66, r.seed, F); if (!fx || !(dt > 0)) return;
      const X = h.geometry.boundingBox, c = this._b.set(X.min.x + Math.random() * (X.max.x - X.min.x), (X.min.y + X.max.y) / 2, X.min.z + Math.random() * (X.max.z - X.min.z)).applyMatrix4(m); if (Math.hypot(c.x - this.host.cam.x, c.z - this.host.cam.z) > 900) return;
      if (smoke || Math.random() < 0.4) fx.burnPiece(c.x, c.y, c.z, v, 3.4, dt); if (Math.random() < dt * 14) fx.sparks(c.x, c.y, c.z, 2, 14, 0.35, [8, 3, 0.6], 0.9); if (smoke) fx.glow(c.x, c.y, c.z, 50, 1.0, 0.45, 0.12, 1.3);
    }
    // the parts the simulation blew to bits (it throws each of the five on a roll of one in two): one sees them too, for a moment, before they burst
    _burst(e, w) {
      const s = w.set, d = w.at.distanceTo(this.host.cam); if (d > 700) return; this._ask(s, 'torn', true, true); const k = C * 25 / P24, v0 = [-(e.xv | 0) * k, (e.zv | 0) * k, (e.yv | 0) * k];
      for (let i = 0; i < 6; i++) { const h = s.mesh['p' + i]; if (!h || w.gone[i] || this.loose.length > 11) continue; const c = h.geometry.boundingSphere.center, o = c.clone().transformDirection(w.m).multiplyScalar(c.length() > 1 ? 1 : 0), R = () => Math.random() - 0.5; this.loose.push({ set: s, k: 'p' + i, c, seed: Math.random(), t: 0, end: 0.9 + Math.random() * 1.7, m: w.m.clone(), p: c.clone().applyMatrix4(w.m), q: new THREE.Quaternion().setFromRotationMatrix(w.m), v: new THREE.Vector3(v0[0] + o.x * 13 + R() * 9, v0[1] + o.y * 9 + 5 + R() * 8, v0[2] + o.z * 13 + R() * 9), w: new THREE.Vector3(R(), R(), R()).multiplyScalar(1.6) }); }
    }
    _flying(dt, fx) {
      const space = SF.app && SF.app.world && SF.app.world.space; this.loose = this.loose.filter((o) => {
        if (dt > 0) { o.t += dt; if (!space) o.v.y -= 26 * dt; o.v.multiplyScalar(1 - 0.3 * dt); o.p.addScaledVector(o.v, dt); o.q.multiply(this._q0.setFromEuler(this.host._e.set(o.w.x * dt, o.w.y * dt, o.w.z * dt))).normalize(); }
        const ground = fx && fx.ground ? fx.ground(o.p.x, o.p.z) : -1e9; if (o.t > o.end || (!space && o.p.y < ground)) { if (fx) fx.spawnExplosion(o.p.x, o.p.y, o.p.z, 1.5); return false; }
        this._piece(o, this._m.compose(o.p, o.q, ONE).multiply(this._n.makeTranslation(-o.c.x, -o.c.y, -o.c.z)), dt, fx, [o.v.x, o.v.y, o.v.z], true); return true;
      });
    }
    dispose() { this.host.scene.remove(this.group); if (this.fire) SF.gfx.fxScene.remove(this.fire.mesh); const drop = (s) => { for (const k in s.mesh) { s.mesh[k].geometry.dispose(); s.mesh[k].dispose(); } s.mat.dispose(); if (s.glass) s.glass.dispose(); }; for (const s of this.sets.values()) drop(s); for (const g in this.guns) drop(this.guns[g]); this.sets.clear(); this.guns = {}; this.state.clear(); this.bySection.clear(); }
  }
  // the frame a gun stands in: Y off the hull, -Z where it looks at rest (scene units, the ship's frame)
  function basis(t) {
    const F = { 1: [[0, 1, 0], [0, 0, -1]], '-1': [[0, -1, 0], [0, 0, -1]], '+x': [[1, 0, 0], [0, 0, -1]], '-x': [[-1, 0, 0], [0, 0, -1]], '+y': [[0, 1, 0], [0, 0, -1]], '-y': [[0, -1, 0], [0, 0, -1]], '+z': [[0, 0, 1], [0, 1, 0]], '-z': [[0, 0, -1], [0, 1, 0]] }, q = Array.isArray(t.up) ? [t.up[0], [0, 0, -1]] : F[t.up], Y = q[0], f = q[1];
    return { p: t.at.map((v) => v * S), Y, Z: [-f[0], -f[1], -f[2]], X: [f[1] * Y[2] - f[2] * Y[1], f[2] * Y[0] - f[0] * Y[2], f[0] * Y[1] - f[1] * Y[0]] };
  }
  SF.CruiserView = CruiserView;
})(window);
