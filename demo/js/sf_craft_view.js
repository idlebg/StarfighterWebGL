// sf_craft_view.js — draws the satellites and the ground vehicles of a mission: entries of the ships list of kind 'sat' and 'car' (models: sf_models_craft.js), and what is left of them. It
// stands on the view of the fighters (SF.FighterView: one set of meshes for each design and side, levels by pixels, wrecks in five torn parts) and adds what these do:
//   a satellite   whirls, but its eye stands still in the sky and follows the pilot; it opens wide when it fires; its lamps flash together, so it is found from far away
//   a tank        turns its turret and lifts its gun to the pilot (the simulation shoots from the middle of the turret at him: the shot leaves by the barrel), its belts run as far as it has gone
//   a vehicle dies   the simulation knows no sections of vehicles; here the burnt hull stays for a while and turret, cab, house fly off and come down (invented, view only)
// update(ships, alpha, refX, refY, time, fx), prepare(game), pose(e, alpha, refX, refY, { pos, q }). Reads the game, never writes it (C23); Math.random only.
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, NEAR = [150, 62, 20], G = 26;      // from so many pixels a cell on: level 0, 1, 2; how fast pieces fall (scene units a second, squared)
  const REST = { TANK: [['hull', 'wingL', 'wingR'], ['tail', 'nose']], CARRIER: [['hull'], ['nose'], ['tail'], ['wingL', 'wingR']] }, STAYS = 46;
  class CraftView extends SF.FighterView {
    constructor(scene) { super(scene, 'crafts'); this.cam = new THREE.Vector3(); this.time = 0; this.loose = []; this._d = new THREE.Vector3(); this._qi = new THREE.Quaternion(); this._w = new THREE.Vector3(); this._qq = new THREE.Quaternion(); }
    _build(rec, side, o) { return SF.buildCraftParts(rec, side, o); }
    _part(e) { return SF.FIGHTER_PARTS[e.centre % 5] || 'hull'; }
    pose(e, alpha, refX, refY, out, q) { if (q) return super.pose(e, alpha, refX, refY, out, q); super.pose(e, alpha, refX, refY, out.pos, out.q); return out; }
    prepare(game) {
      this.bySection.clear(); this.state.clear(); this.loose.length = 0; if (!game || !game.gfx || !game.ships) return 0; let n = 0; const seen = new Set();
      for (const e of game.ships.items) if ((e.kind === 'sat' || e.kind === 'car') && e.rec && e.rec.boxes && e.rec.boxes.length) { const k = e.type + ':' + this._side(e); if (!seen.has(k)) { seen.add(k); this._set(e.rec, this._side(e)); n++; } } return n;
    }
    update(ships, alpha, refX, refY, time, fx) {
      const dt = fx ? SF.clamp(time - this.time, 0, 0.1) : 0, app = SF.app, view = app && app.persp, tall = root.innerHeight || 900, Q = SF.gfx.quality || {}, tier = Q.models === undefined ? 1 : Q.models, C = SF.CELL; this.time = time; alpha = SF.clamp(alpha, 0, 1);
      if (view) this.cam.copy(view.position); else if (fx) this.cam.set(fx.cx, fx.cy, fx.cz); const pix = C * tall / (2 * Math.tan((view && view.fov ? view.fov : 60) * Math.PI / 360)); this.aimAt = app && app.pose && app.pose.pos && app.mode === 'flight' && !(app.proxy && app.proxy.suspended) ? app.pose.pos : this.cam;
      for (const s of this.sets.values()) for (const k in s.n) s.n[k] = 0; this.count = 0; let wrecks = 0; const last = []; this.levels.fill(0);
      for (const e of ships.items) {
        if (!e.alive) continue; if (e.kind === 'shipSection') { const g = e.stype >> 4; if (g === 5 || g === 7) { this._section(e, alpha, refX, refY, dt, fx, this.cam); wrecks++; } continue; }
        if ((e.kind !== 'sat' && e.kind !== 'car') || !e.rec || !e.rec.boxes || !e.rec.boxes.length) continue; this._craft(e, alpha, refX, refY, time, dt, fx, pix, tier); last.push({ rec: e.rec, x: e.x, y: e.y, side: this._side(e) });
      }
      this._fall(dt, fx, refX, refY); for (const e of this.state.keys()) if (!e.alive) this.state.delete(e); for (const e of this.bySection.keys()) if (!e.alive) this.bySection.delete(e); this.wrecks = wrecks; this.last = last;
      for (const s of this.sets.values()) for (const k in s.n) { const h = s.mesh[k], n = s.n[k]; h.count = n; h.visible = n > 0; if (!n) continue; h.instanceMatrix.needsUpdate = true; h.geometry.getAttribute('aInst').needsUpdate = true; h.geometry.getAttribute('aFly').needsUpdate = true; }
    }
    _craft(e, alpha, refX, refY, time, dt, fx, pix, tier) {
      const side = this._side(e), s = this._set(e.rec, side), p = this._p, m = this._m, q = this._qq, C = SF.CELL, sat = e.kind === 'sat', sh = e.shields, seed = (e.id === undefined ? this.count * 0.137 : e.id * 0.137) % 1; this.count++; this.pose(e, alpha, refX, refY, p, q); m.compose(p, q, this._s);
      let w = this.state.get(e); if (!w) this.state.set(e, w = { dir: new THREE.Vector3(Math.sin(seed * 40), 0.1, Math.cos(seed * 40)).applyQuaternion(sat ? this._qi.identity() : q), way: 0, was: p.clone(), hit: 0, fire: 0, sh });
      const cam = this.cam, dist = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z), full = e.perf && e.perf.shields ? e.perf.shields << 5 : 0, hurt = full && sh !== undefined ? SF.clamp(1 - sh / full, 0, 1) : 0, L = SF.FIGHTER_LIGHT[side];
      // where the pilot is, seen from the turning part; the head has weight: it follows
      const yp = (sat ? -4.3 : 14) / 2, d = this._d.set(0, yp, 0).applyMatrix4(m).negate().add(this.aimAt), far = d.length(); if (!sat && (side || far > 420)) d.set(0, 0.06, -1).applyQuaternion(q); else if (sat && far > 1400) d.set(Math.sin(time * 0.21 + seed * 9), -0.25, Math.cos(time * 0.21 + seed * 9)); else d.divideScalar(Math.max(far, 1e-3));
      if (dt > 0) { w.dir.lerp(d, 1 - Math.exp(-dt * (sat ? 5 : 2.4))).normalize(); w.hit = Math.max(0, w.hit - dt * 3); if (sh < w.sh) w.hit = 1; w.sh = sh; w.fire *= Math.exp(-dt / 0.22); const step = Math.hypot(p.x - w.was.x, p.z - w.was.z); if (step < 40) w.way += step; w.was.copy(p); }
      const v = this._w.copy(w.dir).applyQuaternion(this._qi.copy(q).invert()), f = this._f, yaw = Math.atan2(-v.x, -v.z), up = Math.atan2(v.y, Math.hypot(v.x, v.z)); f[0] = sat ? 0.5 + w.fire * 0.6 : w.way % 2048; f[1] = yaw / Math.PI; f[2] = SF.clamp(up, sat ? -1.5 : -0.09, sat ? 0.5 : 1.25) / Math.PI; f[3] = w.hit * w.hit;
      const px = pix / Math.max(dist, 1) * (0.7 + 0.3 * s.size); let l = px > NEAR[0] ? 0 : px > NEAR[1] ? 1 : px > NEAR[2] ? 2 : 3; if (tier < 2 && l === 0) l = 1; if (!tier && l === 1) l = 2; if (l === 0 && !s.mesh.l0) { this._fine(s); l = 1; }
      const dmg = hurt < 0.15 ? 0 : hurt * 0.85; this._put(s, 'l' + l, m, dmg, seed, f); if (s.mesh['g' + l]) this._put(s, 'g' + l, m, dmg, seed, f); this.levels[l]++; if (!fx) return;
      const at = (x, y, z, o) => o.set(x / 2, y / 2, z / 2).applyMatrix4(m);
      if (sat) {
        // the lamps at the wing tips and on the crown flash together and keep a few pixels at any distance: that is how it is found in the sky
        if (dist < 1100 && (time * 0.8 + seed) % 1 < 0.20) for (const [y, z] of [[0.7, -51], [0.7, 51], [side ? 19.9 : 13.4, 0]]) { const a = at(0, y / 2 * 2, z / 2, this._a); fx.add(a.x, a.y, a.z, { s0: Math.max(1.3, dist * 0.014), life: 1e-4, c: [L[0] * 1.9 + 0.2, L[1] * 1.9, L[2] * 1.9], type: 2, seed: 0 }); }
        // the eye: a gleam when it looks at him, a flash when it fires
        const k = 0.10 + w.fire * 2.2; if (dist < 500) { const a = this._a.set(0, yp, 0).applyMatrix4(m).addScaledVector(w.dir, 1.45), to = this._b.copy(cam).sub(a).normalize().dot(w.dir); if (to > 0.2) fx.add(a.x, a.y, a.z, { s0: Math.max(1.6 + 2.5 * w.fire, dist * 0.008), life: 1e-4, c: [L[0] * k * to * 2, L[1] * k * to * 2, L[2] * k * to * 2], type: 2, seed: 0 }); if (w.fire > 0.1 && dist < 300) fx.glow(a.x, a.y, a.z, 26, L[0], L[1], L[2], 2 * w.fire); }
      } else {
        const moves = Math.hypot((e.x - e.px) | 0, (e.y - e.py) | 0) / P24; if (moves > 0.002 && !e.born && dt > 0 && dist < 420) for (const x of [-7.4, 7.4]) if (Math.random() < dt * Math.min(26, 8 + moves * 260)) { const a = at(x, 0.8, 16 + Math.random() * 4, this._a); fx.add(a.x, a.y, a.z, { v: [(Math.random() - 0.5) * 1.5, 0.9, (Math.random() - 0.5) * 1.5], s0: 0.8, s1: 6.0, life: 1.2 + Math.random() * 0.9, c: [0.30, 0.25, 0.20], a: 0.32, drag: 1.2 }); }
        if (s.design === 'TANK' && dt > 0 && dist < 300 && Math.random() < dt * 9) { const a = at(Math.random() < 0.5 ? -3.3 : 3.3, 10.8, 14.6, this._a); fx.add(a.x, a.y, a.z, { v: [0, 2.2, 0], s0: 0.35, s1: 1.7, life: 0.8, c: [0.07, 0.065, 0.065], a: 0.35, drag: 0.8 }); }
        if (w.fire > 0.55 && w.shot && s.design === 'TANK') { w.shot = false; const a = this._a.set(0, yp, 0).applyMatrix4(m).addScaledVector(w.dir, 12.4), b = this._b.copy(a).addScaledVector(w.dir, 7); fx.spawnBeam(a.x, a.y, a.z, b.x, b.y, b.z, 3.2, L[0], L[1], L[2], 0.07, 0.9, 3); fx.add(a.x, a.y, a.z, { v: [w.dir.x * 9, w.dir.y * 9, w.dir.z * 9], s0: 2.6, s1: 6, life: 0.55, c: [0.16, 0.14, 0.13], a: 0.5, heat: 0.9, cool: 0.2, drag: 3 }); fx.glow(a.x, a.y, a.z, 46, 1.0, 0.5, 0.16, 3); }
      }
      if (hurt > 0.4 && dt > 0 && dist < 700) this._burn(s, m, hurt, seed, dt, dist, fx);
    }
    // fires on the hull, more of them as the shields go: at places of the model that look up
    _burn(s, m, hurt, seed, dt, dist, fx) {
      if (!s.up) { const g = s.mesh.l2.geometry, P = g.getAttribute('position').array, N = g.getAttribute('normal').array, U = []; for (let i = 0; i * 3 < P.length; i++) if (N[i * 4 + 1] > 24000) U.push(i); s.up = Array.from({ length: 9 }, (_, k) => { const i = U[Math.floor(((k * 0.618) % 1) * U.length)] || 0; return [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; }); }
      const n = 1 + Math.floor((hurt - 0.4) * 5), o = Math.floor(seed * 97);
      for (let i = 0; i < n; i++) { const a = this._a.set(...s.up[(i + o) % 9]).applyMatrix4(m); if (Math.random() < dt * 20) fx.add(a.x + (Math.random() - 0.5) * 0.8, a.y, a.z + (Math.random() - 0.5) * 0.8, { v: [0, 2.2, 0], s0: 0.9, s1: 1.6, life: 0.5, c: [0.06, 0.045, 0.04], a: 0.8, grav: -3, drag: 0.6, heat: 1.05, cool: 0.9 }); if (Math.random() < dt * 7) fx.add(a.x, a.y + 0.6, a.z, { v: [Math.random() - 0.5, 2.0, Math.random() - 0.5], s0: 0.8, s1: 4 + 3 * hurt, life: 1.6 + Math.random(), c: [0.045, 0.04, 0.04], a: 0.55, grav: -1.4, drag: 0.5, heat: 0.7, cool: 0.3 }); if (!i && dist < 300) fx.glow(a.x, a.y + 1, a.z, 14, 1.0, 0.42, 0.10, 0.8 + 0.5 * Math.random()); }
    }
    fired(e) { const w = this.state.get(e); if (w) { w.fire = 1; w.shot = true; } }
    // a vehicle is gone: its hull stays burnt where it stood, the rest flies
    broke(e, refX, refY) {
      const s = this._set(e.rec, this._side(e)), R = REST[s.design]; if (!R) return; const w = this.state.get(e), o = { pos: new THREE.Vector3(), q: new THREE.Quaternion() }; this.pose(e, 1, refX, refY, o); const yaw = w ? this._w.copy(w.dir).applyQuaternion(this._qi.copy(o.q).invert()) : null, rnd = (k) => (Math.random() - 0.5) * 2 * k;
      R.forEach((keys, i) => { const up = i ? 15 + Math.random() * 9 : 0, turned = s.design === 'TANK' && i === 1 && yaw ? Math.atan2(-yaw.x, -yaw.z) : 0; this.loose.push({ s, keys, off: s.mids && s.mids[i], pos: o.pos.clone(), q: o.q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turned)), mid: this._middle(s, keys), v: new THREE.Vector3(i ? rnd(6) : 0, up, i ? rnd(6) : 0), spin: new THREE.Vector3(rnd(1), rnd(1), rnd(1)).normalize(), rate: i ? 1.6 + Math.random() * 2.6 : 0, t: 0, down: !i, heat: 1, seed: Math.random(), burn: 6 + Math.random() * 6 }); }); if (this.loose.length > 24) this.loose.splice(0, this.loose.length - 24);
    }
    _middle(s, keys) { const b = new THREE.Box3(); for (const k of keys) if (s.mesh[k]) { const g = s.mesh[k].geometry; if (!g.boundingBox) g.computeBoundingBox(); b.union(g.boundingBox); } const c = b.getCenter(new THREE.Vector3()); c.low = b.min.y; return c; }
    _fall(dt, fx, refX, refY) {
      const L = this.loose, W = SF.app && SF.app.world, T = 256 * SF.CELL; if (!L.length) return; let n = 0; for (const r of L) {
        r.t += dt; if (r.t > STAYS) continue; L[n++] = r; r.pos.x -= Math.round((r.pos.x - this.cam.x) / T) * T; r.pos.z -= Math.round((r.pos.z - this.cam.z) / T) * T;
        if (!r.down && dt > 0) {
          r.v.y -= G * dt; r.pos.addScaledVector(r.v, dt); const a = this._w.copy(r.mid).applyQuaternion(r.q); this._qi.setFromAxisAngle(r.spin, r.rate * dt); r.q.premultiply(this._qi); r.pos.add(a).sub(this._w.copy(r.mid).applyQuaternion(r.q));      // it turns about its own middle
          const c = this._w.copy(r.mid).applyQuaternion(r.q).add(r.pos), g = W && W.meshHeight ? W.meshHeight(-c.x / SF.CELL, c.z / SF.CELL) / SF.STEPS_PER_CELL * SF.CELL + SF.sy(0) : -1e9; if (c.y - 1.7 < g && r.v.y < 0) { if (r.v.y < -7) { r.v.multiplyScalar(0.3); r.v.y = Math.abs(r.v.y); r.rate *= 0.5; } else { r.down = true; } r.pos.y += g + 1.7 - c.y; if (fx) for (let i = 0; i < 5; i++) fx.add(c.x, g + 0.4, c.z, { v: [(Math.random() - 0.5) * 9, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 9], s0: 1.0, s1: 5.5, life: 1.3, c: [0.28, 0.24, 0.20], a: 0.4, drag: 2 }); }
        }
        const sink = r.t > STAYS - 5 ? (r.t - STAYS + 5) * 1.1 : 0; r.heat *= Math.exp(-dt / 3); const p = this._p.copy(r.pos); p.y -= sink; this._m.compose(p, r.q, this._s); const f = this._f; f[0] = r.heat; f[1] = f[2] = f[3] = 0; for (const k of r.keys) this._put(r.s, k, this._m, 0.96, r.seed, f);
        if (!fx || !(dt > 0)) continue; const c = this._w.copy(r.mid).applyQuaternion(r.q).add(r.pos), d = Math.hypot(c.x - this.cam.x, c.y - this.cam.y, c.z - this.cam.z); if (d > 700) continue; if (!r.down) fx.burnPiece(c.x, c.y, c.z, [r.v.x, r.v.y, r.v.z], 1.0, dt); else if (r.t < r.burn + 14) { if (r.t < r.burn && Math.random() < dt * 24) fx.add(c.x + (Math.random() - 0.5) * 4, c.y, c.z + (Math.random() - 0.5) * 4, { v: [0, 3, 0], s0: 1.4, s1: 2.6, life: 0.6, c: [0.06, 0.045, 0.04], a: 0.8, grav: -3, drag: 0.6, heat: 1.05, cool: 0.9 }); if (Math.random() < dt * 8) fx.add(c.x, c.y + 1, c.z, { v: [Math.random() - 0.5, 3, Math.random() - 0.5], s0: 1.4, s1: 9, life: 2.4 + Math.random() * 1.4, c: [0.045, 0.04, 0.04], a: 0.5, grav: -1.6, drag: 0.4, heat: r.t < r.burn ? 0.7 : 0, cool: 0.3 }); if (r.t < r.burn && d < 300) fx.glow(c.x, c.y + 2, c.z, 26, 1.0, 0.42, 0.10, 0.9 + 0.5 * Math.random()); }
      } L.length = n;
    }
    get meshes() { return [this.group]; }
  }
  SF.CraftView = CraftView;
  // shots and deaths of this tick
  SF.addPart({ id: 'crafts', tick(app) { const V = app.crafts, g = app.game; if (!V || !V.fired || !g || !g.mm) return; for (const e of g.mm.events) { if (e.type === 'bigFire' && e.ship && (e.ship.kind === 'sat' || e.ship.kind === 'car')) V.fired(e.ship); else if (e.type === 'craftDestroyed' && e.ship && e.ship.kind === 'car') V.broke(e.ship, app.refX, app.refY); } } });
})(typeof window !== 'undefined' ? window : globalThis);
