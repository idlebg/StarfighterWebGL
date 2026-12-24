// sf_observer.js — OBSERVER: a camera of one's own in a battle that is being watched (invented; 2026-12-22). W A S D fly, E and Q rise
// and sink, the mouse looks, Shift is faster, the wheel sets the speed; a click on a ship follows it (the mouse then turns round it, the
// wheel comes nearer). A gamepad does all of it too (sf_keys.js). sf_battle_page.js starts and ends it, sf_main.js hands it the mouse and asks it for the camera while it is on.
//
//   app.observer = new SF.Observer(app, { say, pause });
//   .start({ near })     near: beside the fight, looking at it; else where the picture is now        .stop()    .on
//   .update(camera, alpha, dt)   every picture; .x .y: the render origin (cells)
//   .look(dx, dy, locked, buttons) .click(button, locked) .wheel(deltaY) .follow(ship) .next(d)
//
// Per picture, not per tick: speed and turn go through two soft steps, so nothing starts or stops hard. Never through the ground, not into
// a cruiser's hull. Reads the simulation, never writes it.
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, DEG = Math.PI / 180, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (dt, tau) => 1 - Math.exp(-dt / tau);
  const SPEED = [1.5, 40], FAST = 4, SENS = 0.0021, LOW = 0.5, HIGH = 120;                  // cells a second (a fighter: 8 to 12); radians a count; cells over the ground
  const isBig = (e) => (e.type >> 4) === 2, living = (e) => !!e && !!e.alive && !(e.shields != null && e.shields <= 0);

  class Observer {
    constructor(app, hooks) {
      this.a = app; this.h = hooks || {}; this.on = false; this.x = 128; this.y = 128; this.z = 20; this.yaw = 0; this.pitch = 0; this.speed = 9; this.told = 0;
      this.ty = 0; this.tp = 0; this.v = { x: 0, y: 0, z: 0 }; this.w = { x: 0, y: 0, z: 0 }; this.shot = null; this.k = 1; this.from = null; this.fov = 62;
      this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.f = new THREE.Vector3(); this.p = new THREE.Vector3();
    }
    get cam() { return this.a.battleCam; }
    get entries() { const b = this.a.game && this.a.game.battle; return b ? b.g.mm.entries : []; }
    ground(x, y) { return this.a.world.space ? -HIGH : Math.max(0, this.a.world.meshHeight(SF.wrap(x), SF.wrap(y))) / SF.STEPS_PER_CELL; }

    start(o) {
      this.on = true; this.shot = null; this.from = null; this.k = 1; if (this.gp) this.gp.was = true; this.v.x = this.v.y = this.v.z = this.w.x = this.w.y = this.w.z = 0; this.fov = 62;
      if (o && o.near) this.nearFight(); else {
        const c = this.a.persp, e = this.e.setFromQuaternion(c.quaternion, 'YXZ'); this.x = SF.wrap(-c.position.x / SF.CELL); this.y = SF.wrap(c.position.z / SF.CELL); this.z = c.position.y / SF.CELL;
        this.yaw = this.ty = e.y; this.pitch = this.tp = clamp(e.x, -1.5, 1.5); this.fov = c.fov;
      }
    }
    // the automatic camera goes on from here
    stop() { if (!this.on) return; this.on = false; if (this.cam && this.cam.takeOver) this.cam.takeOver({ x: this.x, y: this.y, z: this.z, q: this.q, fov: this.fov }); this.shot = null; }

    // beside the fight and looking at it: the best of many places round the ships, by what is in the picture from there (a cruiser counts
    // for three), with a free view of the ship in the middle, no hill in front and not into the sun
    nearFight() {
      const c = this.cam, L = this.entries.filter((e) => e && e.sdb && living(e)).map((e) => {
        const big = isBig(e), h = big ? c.heading(c.pose(e, 1, c.S2, c.sq), c.sq) : 0;                        // (where a cruiser will be in two seconds counts, or it has flown past before one looks)
        return { x: (e.x >>> 0) / P24 + (big ? Math.cos(h) * 8 : 0), y: (e.y >>> 0) / P24 + (big ? Math.sin(h) * 8 : 0), z: e.z / P24, big, h, side: e.sdb.side, R: big ? c.radius(e) : 0.3 };
      }); if (!L.length) return;
      const U = SF.gfx && SF.gfx.U && SF.gfx.U.uSun1Dir ? SF.gfx.U.uSun1Dir.value : null, big = L.filter((q) => q.big), rnd = (a, b) => a + Math.random() * (b - a); let best = null;
      const clear = (x, y, z, dx, dy, dz, l) => { for (let i = 1; i < 11; i++) { const k = i / 11 * l; if (this.ground(x + dx * k, y + dy * k) > z + dz * k + 0.1) return false; } return true; };
      for (let i = 0; i < 260; i++) {
        const m = big.length ? big[(Math.random() * big.length) | 0] : L[(Math.random() * L.length) | 0], a = rnd(-Math.PI, Math.PI), d = m.big ? rnd(13, 23) : rnd(5, 14), x = m.x + Math.cos(a) * d, y = m.y + Math.sin(a) * d, z = Math.max(m.z + rnd(-1.5, 4.5), this.ground(x, y) + 1.6), D = Math.hypot(d, m.z - z);
        const fx = (m.x - x) / D, fy = (m.y - y) / D, fz = (m.z - z) / D; let s = Math.random() * 0.3 - (clear(x, y, z, fx, fy, fz, D) ? 0 : 6); if (Math.abs(fz) > 0.45) s -= 2; if (m.big) { const ux = m.x - Math.cos(m.h) * 8 - x, uy = m.y - Math.sin(m.h) * 8 - y; if ((ux * fx + uy * fy) / Math.hypot(ux, uy, m.z - z) < 0.88) s -= 3; }
        for (const t of [-0.35, 0.35]) if (!clear(x, y, z, fx * Math.cos(t) - fy * Math.sin(t), fy * Math.cos(t) + fx * Math.sin(t), fz - 0.12, 9)) s -= 1.2;
        for (const q of L) { const ux = SF.wrapDelta(q.x - x), uy = SF.wrapDelta(q.y - y), uz = q.z - z, l = Math.hypot(ux, uy, uz) || 1; if (q.big) for (const t of [-14, 0, 14]) if (Math.hypot(ux + Math.cos(q.h) * t, uy + Math.sin(q.h) * t, uz) < q.R * 1.9) s -= 4; if (l < 75 && (ux * fx + uy * fy + uz * fz) / l > 0.82 && clear(x, y, z, ux / l, uy / l, uz / l, l)) s += (q.big ? 3 : 1) * (1.1 - l / 75) * (l < 30 ? 1.5 : 0.6) + (q.side !== m.side ? 0.3 : 0); }
        if (U) { const k = -fx * U.x + fz * U.y + fy * U.z; if (k > 0.8) s -= (k - 0.8) * 8; } if (!best || s > best.s) best = { s, x, y, z, m };
      }
      this.x = SF.wrap(best.x); this.y = SF.wrap(best.y); this.z = best.z; this.face(SF.wrap(best.m.x), SF.wrap(best.m.y), best.m.z);
    }
    face(x, y, z) { const dx = -SF.wrapDelta(x - this.x), dz = SF.wrapDelta(y - this.y), dy = z - this.z; this.yaw = this.ty = Math.atan2(-dx, -dz); this.pitch = this.tp = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -1.5, 1.5); }

    // ---- the mouse
    look(dx, dy, locked, buttons) {
      if (!locked && !(buttons & 3)) return; const k = SENS * clamp(this.a.opts && this.a.opts.sens || 1, 0.2, 4) * (locked ? 1 : 1.6); this.turned = true;
      if (this.shot) { const s = this.shot; s.yawT -= dx * k * 1.2; s.tiltT = clamp(s.tiltT + dy * k * 1.2, -0.75, 1.1); return; }
      this.ty -= dx * k; this.tp = clamp(this.tp - dy * k, -1.5, 1.5);
    }
    wheel(d) { if (Math.abs(d) >= 2) this.faster(d > 0 ? -1 : 1); }
    // n notches of the wheel: faster by 22 % each, or nearer to the ship it follows
    faster(n) {
      if (this.shot) { this.shot.zoomT = clamp(this.shot.zoomT * Math.pow(1.18, -n), 0.55, 6); return; }
      this.speed = clamp(this.speed * Math.pow(1.22, n), SPEED[0], SPEED[1]); this.told = 1.6;
    }
    click(button, locked) {
      if (button === 2) { this.leaveShip(); return; } if (button !== 0) return;
      const M = this.a.battle.marks, m = this.a.mouse, e = M ? M.pick(locked ? root.innerWidth / 2 : (m.cx + 1) / 2 * root.innerWidth, locked ? root.innerHeight / 2 : (m.cy + 1) / 2 * root.innerHeight) : null; if (e) this.follow(e);
    }
    // ---- with a ship: the shot `follow` of the calm camera, turned by hand
    follow(e) {
      if (!living(e)) return; const c = this.cam; if (!c || !c.newShot) return; const big = isBig(e), s = c.newShot(e, null, 'follow', { el: 0.24, fov: 60, len: 1e9 }), R = c.radius(e); s.d = (big ? 1.9 : 1.9) * (0.25 + R) * (big ? 1.25 : 1.5);
      s.yawT = 0; s.tiltT = 0; s.zoomT = 1; this.from = { x: this.x, y: this.y, z: this.z, q: this.q.clone(), fov: this.fov, v: Object.assign({}, this.v) }; this.k = 0; this.shot = s; c.dy = c.dr = null;
      const o = c.drive(s, 1, 0); this.kT = clamp(0.7 + Math.hypot(SF.wrapDelta(o.x - this.x), SF.wrapDelta(o.y - this.y), o.z - this.z) / 30, 0.9, 2.6);
    }
    next(d) { const c = this.cam, e = c && c.after ? (c.B = c.B || this.a.game.battle, c.after(this.shot ? this.shot.e : null, d)) : null; if (e) this.follow(e); }
    leaveShip() { if (!this.shot) return; const e = this.e.setFromQuaternion(this.q, 'YXZ'); this.yaw = this.ty = e.y; this.pitch = this.tp = clamp(e.x, -1.5, 1.5); const V = this.shot.V; this.v.x = this.w.x = V.x; this.v.y = this.w.y = V.y; this.v.z = this.w.z = V.z; this.shot = null; this.from = null; }

    // ---- a gamepad: the left stick flies, the right stick looks; which button does what is asked from the one table (sf_keys.js, OBSERVER), as help and CONTROLS do.
    // follow: true in the picture in which its button goes down (what is held when the camera starts counts after it was let go)
    pad() {
      const P = this.gp || (this.gp = { x: 0, y: 0, lx: 0, ly: 0, up: 0, fast: false, speed: 0, follow: false, was: true }), nav = root.navigator, list = nav && nav.getGamepads ? nav.getGamepads() : null; let g = null; P.x = P.y = P.lx = P.ly = P.up = P.speed = 0; P.fast = P.follow = false;
      if (list) for (const q of list) if (q && q.connected && q.mapping === 'standard') { g = q; break; } if (!g) return P;
      const s = (v) => { const a = Math.abs(v || 0); return a < 0.14 ? 0 : Math.sign(v) * Math.pow((a - 0.14) / 0.86, 1.6); }, B = (id) => (SF.keymap ? SF.keymap.padButtons(id) : []), b = (i) => { const q = g.buttons[i]; return q ? q.value || (q.pressed ? 1 : 0) : 0; }, v = (id) => Math.max(0, ...B(id).map(b));
      P.x = s(g.axes[0]); P.y = -s(g.axes[1]); P.lx = s(g.axes[2]); P.ly = s(g.axes[3]); P.up = v('obsUp') - v('obsDown'); P.fast = v('obsFast') > 0.5; P.speed = b(B('obsSpeed')[0]) - b(B('obsSpeed')[1]);
      const f = v('obsFollow') > 0.5; P.follow = f && !P.was; P.was = f; return P;
    }

    update(camera, alpha, dt) {
      const I = this.a.input, k = (id) => (SF.keyDown(id, I) ? 1 : 0), P = this.pad(), C = SF.CELL, t = Math.min(dt, 0.1);
      const fw = clamp(k('obsForward') - k('obsBack') + P.y, -1, 1), rt = clamp(k('obsRight') - k('obsLeft') + P.x, -1, 1), up = clamp(k('obsUp') - k('obsDown') + P.up, -1, 1), moves = fw || rt || up; this.told = Math.max(0, this.told - dt);
      if (this.shot && moves) this.leaveShip(); if (P.speed) this.faster(P.speed * 6 * t); if (P.follow) { if (this.shot) this.leaveShip(); else this.click(0, true); }      // (the button once more lets go of the ship)
      if (this.shot) { const s = this.shot; s.yawT -= P.lx * 2.4 * t; s.tiltT = clamp(s.tiltT + P.ly * 1.6 * t, -0.75, 1.1); this.withShip(s, alpha, t); } else {
        this.ty -= P.lx * 2.6 * t; this.tp = clamp(this.tp - P.ly * 1.9 * t, -1.5, 1.5); const r = ease(t, 0.045); this.yaw += (this.ty - this.yaw) * r; this.pitch += (this.tp - this.pitch) * r;
        const cp = Math.cos(this.pitch), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), n = Math.max(1, Math.hypot(fw, rt, up)), sp = this.speed * (k('obsFast') || P.fast ? FAST : 1) / n, w = this.w, v = this.v, a = ease(t, 0.13), b = ease(t, 0.11);
        // three's yaw 0 looks along -Z, the map's -y; X = -x
        w.x += ((sy * cp * fw - cy * rt) * sp - w.x) * a; w.y += ((-cy * cp * fw - sy * rt) * sp - w.y) * a; w.z += ((Math.sin(this.pitch) * fw + up) * sp - w.z) * a;
        v.x += (w.x - v.x) * b; v.y += (w.y - v.y) * b; v.z += (w.z - v.z) * b;
        this.x = SF.wrap(this.x + v.x * t); this.y = SF.wrap(this.y + v.y * t); this.z += v.z * t; this.hulls(t);
        // the ground: softly up when it comes near, the hill ahead a moment earlier, and never lower than LOW
        const g = this.ground(this.x, this.y), h = Math.max(g, this.ground(this.x + v.x * 0.22, this.y + v.y * 0.22)) + LOW + 0.35; if (this.z < h) { this.z += (h - this.z) * ease(t, 0.09); if (v.z < 0) v.z *= Math.exp(-t / 0.05); } this.z = clamp(this.z, g + LOW, HIGH);
        this.fov += (62 - this.fov) * ease(t, 0.4); this.q.setFromEuler(this.e.set(this.pitch, this.yaw, 0));
      }
      camera.position.set(SF.sx(this.x), SF.sy(this.z), SF.sz(this.y)); camera.quaternion.copy(this.q); if (Math.abs(camera.fov - this.fov) > 0.01) { camera.fov = this.fov; camera.updateProjectionMatrix(); }
      // the sounds, the shadows and what is measured from the camera ask the battle's camera
      const c = this.cam; if (c) { const v = this.shot ? this.shot.V : this.v; c.x = this.x; c.y = this.y; c.alpha = alpha; if (this.shot) c.at.set(SF.sx(SF.unwrapNear(this.shot.F.x, this.x)), SF.sy(this.shot.F.z), SF.sz(SF.unwrapNear(this.shot.F.y, this.y))); else c.at.copy(camera.position); c.vel.x = -v.x * C; c.vel.y = v.z * C; c.vel.z = v.y * C; }
    }
    withShip(s, alpha, t) {
      const c = this.cam, r = ease(t, 0.07); s.yaw += (s.yawT - s.yaw) * r; s.az += (s.yawT - s.yaw) * r; s.tilt += (s.tiltT - s.tilt) * r; s.zoom += (s.zoomT - s.zoom) * ease(t, 0.16);
      const o = c.drive(s, alpha, t); if (s.dead > 2.6) { const e = living(s.e) ? s.e : null; if (e) this.follow(e); else this.leaveShip(); if (!this.shot) return; }
      if (this.k < 1 && this.from) {
        const f = this.from; this.k = Math.min(1, this.k + t / this.kT); const q = Math.exp(-t / 0.5), k = this.k * this.k * this.k * (this.k * (this.k * 6 - 15) + 10); f.x += f.v.x * t; f.y += f.v.y * t; f.z += f.v.z * t; f.v.x *= q; f.v.y *= q; f.v.z *= q;
        this.x = SF.wrap(f.x + SF.wrapDelta(o.x - f.x) * k); this.y = SF.wrap(f.y + SF.wrapDelta(o.y - f.y) * k); this.z = Math.max(f.z + (o.z - f.z) * k, this.ground(this.x, this.y) + LOW); this.fov = f.fov + (o.fov - f.fov) * k; c.mix(f.q, o.q, k); this.q.copy(c.q); if (this.k >= 1) this.from = null;
      } else { this.x = SF.wrap(o.x); this.y = SF.wrap(o.y); this.z = o.z; this.q.copy(o.q); this.fov = o.fov; }
    }
    // out of a cruiser: its collision boxes in its own axes (Collision.s: x across, y to the stern, z up)
    hulls() {
      for (const e of this.entries) {
        if (!e || !e.alive || !isBig(e) || !e.rec) continue; const c = this.cam, S = c.pose(e, 1, c.S2, c.sq), dx = SF.wrapDelta(this.x - S.x), dy = SF.wrapDelta(this.y - S.y), dz = this.z - S.z, R = c.radius(e) + 2; if (dx * dx + dy * dy + dz * dz > R * R) continue;
        const inv = this.q.copy(c.sq).invert(), p = this.p.set(-dx, dz, dy).applyQuaternion(inv), l = [p.x, p.z, p.y], M = 0.35; let moved = false;
        for (const b of e.rec.boxes || []) {
          if (b[0] === 1) continue; let ax = -1, by = 1e9; for (let i = 0; i < 3; i++) { const lo = Math.min(b[4 + i], b[7 + i]) / P24 - M, hi = Math.max(b[4 + i], b[7 + i]) / P24 + M; if (l[i] <= lo || l[i] >= hi) { ax = -1; break; } const d = l[i] - lo < hi - l[i] ? lo - l[i] : hi - l[i]; if (ax < 0 || Math.abs(d) < Math.abs(by)) { ax = i; by = d; } if (i === 2) { l[ax] += by; moved = true; } }
        }
        if (moved) { this.p.set(l[0], l[2], l[1]).applyQuaternion(c.sq); this.x = SF.wrap(S.x - this.p.x); this.y = SF.wrap(S.y + this.p.z); this.z = S.z + this.p.y; }
      }
    }
  }
  SF.Observer = Observer;
})(window);
