// sf_calm_cam.js — the calm camera of a watched battle (invented; 2026-12-22: the original's jumps too often). SF.CalmCam has the
// place and the interface of SF.BattleCam (sf_battle_view.js) and is that camera again while the option BATTLE CAMERA says AS IN 1995.
// It reads the battle and never writes it, not even the director: the original's director goes on beside it (C59). Math.random only.
//
//   cam.update(camera, director, alpha, dt)     every picture; afterwards .x .y (the render origin, cells), .at (what is looked at)
//   cam.dark                                    0..1, how far the picture is faded out (sf_battle_page.js draws it)
//   cam.pick(d) .show(e) .turn() .auto()        a person at the camera: another ship, another view, back to the automatic one
//   cam.subject()                               { e, note } for the texts;  cam.log: the shots so far (tools/battle_camera_metrics.js)
//   cam.takeOver(pose)                          goes on from the picture of another camera (sf_observer.js)
//   cam.newShot(e, foe, kind, o), cam.drive(shot, alpha, dt)      one shot by itself; the observer follows a ship with it
//
// How it films. A shot lasts 8 to 15 s (LEN). It is about one ship, chosen by what happens there: who shoots, who is hit, who is close to
// its enemy, a cruiser that is about to go. The camera travels with that ship and turns slowly round it, the horizon stays level.
//   shoulder  behind the ship, its enemy ahead in the picture     capital  slowly round a cruiser
//   front     ahead of it, its hunter behind                      station  a still place near a cruiser's way
//   side      beside it                                           pass     slower than the ship, which goes by
//   follow, cockpit                                               by hand only
// The next ship is near: the camera flies there. Far away, behind a hill or a hull: a short soft fade. The line of a fight is not crossed:
// the camera keeps to its side of attacker and target. A ship that dies: the camera stays with the wreck, backs off, leaves slowly.
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, PI = Math.PI, DEG = PI / 180;
  const LEN = [9, 14], LONGEST = 15, SHORTEST = 6, NEAR = 26, WRECK = 3.2, BIG_WRECK = 5.5;                 // seconds, cells, seconds
  const FADE = [0.45, 0.6], QUICK = [0.14, 0.32];                                                         // seconds out and in; by hand
  const NOTE = { shoulder: 'DUEL', front: 'DUEL', side: 'TRACKING', pass: 'FLY-BY', station: 'FLY-BY', capital: 'TRACKING', follow: 'CHASE', cockpit: 'COCKPIT', still: '' };
  const HAND = ['follow', 'side', 'pass', 'cockpit'];
  const rnd = (a, b) => a + Math.random() * (b - a), ease = (dt, tau) => 1 - Math.exp(-dt / tau), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (k) => { k = clamp(k, 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); }, turn = (a) => a - 2 * PI * Math.floor((a + PI) / (2 * PI));
  const isBig = (e) => (e.type >> 4) === 2, side = (e) => (e.sdb ? e.sdb.side : -1), living = (e) => !!e && !!e.alive && !(e.shields != null && e.shields <= 0);
  const px = (e) => (e.x >>> 0) / P24, py = (e) => (e.y >>> 0) / P24, pz = (e) => e.z / P24;
  const apart = (a, b) => Math.hypot(SF.wrapDelta(px(a) - px(b)), SF.wrapDelta(py(a) - py(b)), pz(a) - pz(b));

  class CalmCam extends SF.BattleCam {
    constructor(world) {
      super(world);
      this.now = null; this.prev = null; this.k = 1; this.kT = 1; this.hump = 0;      // the shot; the one before, while the camera flies
      this.dark = 0; this.fade = null;                             // fade: { t, out, in, to }
      this.hand = null; this.facts = new Map(); this.seen = -1; this.clock = 0; this.log = []; this.asked = 0; this.B = null;
      this.c = { x: 128, y: 128, z: 20 }; this.cv = { x: 0, y: 0, z: 0 }; this.S = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }; this.S2 = Object.assign({}, this.S); this.fq = this.q0.clone(); this.ea = this.e.clone(); this.eb = this.e.clone(); this.dy = null; this.dr = null;
    }
    get calm() { const o = SF.app && SF.app.opts; return !(o && o.battleCam === 'original'); }

    // ================================================================================================ what happens where
    // once a tick: whose shields fall, who fires, who is close to whom. A look at the lists, nothing is kept in them
    watch(B) {
      if (B.ticks === this.seen) return;
      this.seen = B.ticks; this.B = B; const list = B.g.mm.entries, keep = Math.exp(-0.04 / 3.5);
      for (const e of list) {
        if (!e || !e.sdb) continue;
        let f = this.facts.get(e); if (!f) this.facts.set(e, (f = { hp: e.shields, hot: 0, foe: null, d: 99, crowd: 0, last: -99 }));
        f.hot *= keep;
        if (e.alive && e.shields < f.hp) {
          f.hot = Math.min(2, f.hot + 0.25 + (f.hp - e.shields) / Math.max(1, e.perf.shields << 5) * 2);
          const w = this.facts.get(e.whoHit); if (w && w !== f) { w.hot = Math.min(2, w.hot + 0.3); f.by = e.whoHit; f.byAt = B.ticks; }
        }
        f.hp = e.shields;
      }
      for (const L of B.g.lasers.items) { const f = typeof L.owner === 'object' && L.owner ? this.facts.get(L.owner) : null; if (f) f.hot = Math.min(2, f.hot + 0.012); }
      if (B.ticks % 5) return;
      for (const e of list) if (e && e.sdb && living(e)) {
        const f = this.facts.get(e), c = e.sdb.mode === 0 ? e.sdb.command : null; let foe = c && typeof c === 'object' && c.sdb && c !== e && side(c) !== side(e) && living(c) ? c : null;
        if (!foe && f.by && B.ticks - f.byAt < 100 && living(f.by) && side(f.by) !== side(e)) foe = f.by;
        let crowd = 0, best = 14; for (const q of list) if (q && q !== e && q.sdb && living(q)) { const d = apart(e, q); if (d < 9) crowd++; if (!foe && isBig(e) && side(q) !== side(e) && d < best) { best = d; f.near = q; } }
        if (!foe && best < 14) foe = f.near;
        f.foe = foe; f.d = foe ? apart(e, foe) : 99; f.crowd = crowd;
      }
    }
    // how much there is to see at a ship, without where the camera is
    interest(e) {
      const f = this.facts.get(e); if (!f || !living(e)) return -9;
      const full = Math.max(1, e.perf.shields << 5), low = e.shields / full, big = isBig(e); let s = 2.2 * Math.min(1, f.hot) + 0.25 * Math.min(4, f.crowd);
      if (f.foe) s += 1.3 * clamp(1 - (f.d - (big || isBig(f.foe) ? 5 : 0)) / 12, 0, 1);
      if (big) s += 0.8 + (low < 0.35 ? 1 : 0) + (low < 0.14 && f.hot > 0.15 ? 2.5 : 0); else if (e.shields <= 32 && f.hot > 0.1) s += 0.7;
      if (pz(e) - this.ground(px(e), py(e)) < 0.8) s -= 1;
      return s;
    }
    // the ship for the next shot: what happens there, not the same again, rather near than far
    choose() {
      const c = this.c, was = this.now ? this.now.e : null, foe = this.now ? this.now.foe : null; let best = null, bs = -1e9;
      for (const e of this.B ? this.B.g.mm.entries : []) {
        if (!e || !e.sdb || !living(e)) continue;
        const f = this.facts.get(e); if (!f) continue;
        const d = Math.hypot(SF.wrapDelta(px(e) - c.x), SF.wrapDelta(py(e) - c.y), pz(e) - c.z); let s = this.interest(e) + Math.random() * 0.5 - Math.min(1.5, d / 45) + (d < NEAR ? 0.4 : 0);
        if (e === was) s -= 3; else if (e === foe) s -= 0.3; s -= 2 * clamp(1 - (this.clock - f.last) / 60, 0, 1);
        if (was && isBig(was) && isBig(e)) s -= 1; if (was && side(was) === side(e)) s -= 0.25;
        if (s > bs) { bs = s; best = e; }
      }
      return best;
    }

    // ================================================================================================ one shot
    // o: { side, az, el, d, len, first }. Fields: F the point that is followed (smooth), V its speed (cells a second), out: the pose
    newShot(e, foe, kind, o) {
      o = o || {}; const big = isBig(e), R = this.radius(e), S = this.pose(e, 1, this.S, this.fq);
      const s = { e, foe, kind, big, R, side: o.side || (Math.random() < 0.5 ? -1 : 1), t: 0, len: o.len || rnd(LEN[0], LEN[1]), az: o.az || 0, el: o.el != null ? o.el : 0.2, d: o.d || 3, azv: 0, lift: 0, boom: 0, blind: 0, check: 0, dead: 0,
        yaw: 0, tilt: 0, zoom: 1, fov: o.fov || (big ? 54 : 48), first: true, F: { x: S.x, y: S.y, z: S.z }, V: { x: S.vx * 25, y: S.vy * 25, z: S.vz * 25 }, off: { x: 0, y: 0, z: 0 }, P: o.P || null, L: { x: S.x, y: S.y, z: S.z },
        out: { x: 0, y: 0, z: 0, q: this.q0.clone(), fov: 50, ax: 0, ay: 0, az: 0 } };
      return s;
    }
    // the way the ship flies (or points, when it stands), as an angle on the map
    heading(S, q) { if (S.vx * S.vx + S.vy * S.vy > 1e-6) return Math.atan2(S.vy, S.vx); this.f.set(0, 0, -1).applyQuaternion(q); return Math.atan2(this.f.z, -this.f.x); }
    // where the camera wants to be round the ship, for the kinds that turn with it
    wish(s, S, q) {
      const T = s.foe && living(s.foe) ? s.foe : null;
      if (s.kind === 'follow') return this.heading(S, q) + PI + s.yaw;
      if (T && (s.kind === 'shoulder' || s.kind === 'front')) {
        const a = Math.atan2(SF.wrapDelta(py(T) - S.y), SF.wrapDelta(px(T) - S.x));
        return s.kind === 'shoulder' ? a + PI + s.side * 0.55 : a + s.side * 2.45;            // behind it with the enemy ahead; ahead of it with the hunter behind
      }
      return null;
    }
    // one picture of a shot: s.out. The ship's own jerks end in F and V, the camera's in the rates
    drive(s, alpha, dt) {
      const S = s === this.prev ? this.S2 : this.S, q = this.sq, o = s.out, C = SF.CELL; s.t += dt;
      if (s.kind === 'still') { const k = Math.exp(-dt / 0.5); o.x += s.V.x * dt; o.y += s.V.y * dt; o.z += s.V.z * dt; s.V.x *= k; s.V.y *= k; s.V.z *= k; o.z = Math.max(o.z, this.ground(o.x, o.y) + 0.3); return o; }
      const e = s.e, F = s.F, V = s.V; let gone = s.dead > 0 || !living(e);
      if (!gone) { this.pose(e, alpha, S, q); if (Math.hypot(SF.wrapDelta(S.x - F.x), SF.wrapDelta(S.y - F.y), S.z - F.z) > 6) gone = true; }      // (shot down and back somewhere else)
      if (gone) { s.dead += dt; const k = Math.exp(-dt / 0.9); V.x *= k; V.y *= k; V.z *= k; S.x = F.x; S.y = F.y; S.z = F.z; S.vx = V.x / 25; S.vy = V.y / 25; S.vz = V.z / 25; }
      else { const k = s.first ? 1 : ease(dt, 0.32); V.x += (S.vx * 25 - V.x) * k; V.y += (S.vy * 25 - V.y) * k; V.z += (S.vz * 25 - V.z) * k; }
      F.x += V.x * dt; F.y += V.y * dt; F.z += V.z * dt;
      if (!gone) { const k = s.first ? 1 : ease(dt, 0.17); F.x = SF.wrap(F.x + SF.wrapDelta(S.x - F.x) * k); F.y = SF.wrap(F.y + SF.wrapDelta(S.y - F.y) * k); F.z += (S.z - F.z) * k; }
      if (s.kind === 'cockpit' && !gone) return this.cabin(s, S, q, dt);
      // round the ship: slowly, with soft starts
      const w = gone ? null : this.wish(s, S, q), cap = s.kind === 'follow' ? 75 * DEG : 13 * DEG, acc = cap * (s.kind === 'follow' ? 3.5 : 1.1);
      let rate = w == null ? (gone ? s.azv * 0.97 : s.kind === 'capital' ? s.side * 1.6 * DEG : s.kind === 'side' ? s.side * 2.6 * DEG : 0) : clamp(turn(w - s.az) * (s.kind === 'follow' ? 2.2 : 0.9), -cap, cap);
      if (s.first) { if (w != null) s.az = w; rate = s.kind === 'capital' || s.kind === 'side' ? rate : 0; s.azv = rate; }
      s.azv += clamp(rate - s.azv, -acc * dt, acc * dt); s.az += s.azv * dt;
      const back = gone ? 1 + Math.min(1.1, s.dead * (s.big ? 0.05 : 0.2)) : 1, el = clamp(s.el + s.boom + s.tilt + (gone ? Math.min(0.2, s.dead * 0.05) : 0), -0.6, 1.35), d = s.d * s.zoom * back;
      let x, y, z;
      if (s.P) {
        // a place of its own: still at a cruiser's way, or slower than the ship. A leash keeps a ship that turns away from being lost
        const P = s.P, k = s.kind === 'station' ? 0 : 0.84; P.x += V.x * k * dt; P.y += V.y * k * dt; P.z += V.z * k * dt;
        const dx = SF.wrapDelta(P.x - F.x), dy = SF.wrapDelta(P.y - F.y), dz = P.z - F.z, l = Math.max(0.01, Math.hypot(dx, dy, dz)), far = s.big ? s.R * 4 : 6.5, near = s.big ? s.R * 1.25 : 2.1, pull = l > far ? (far - l) / l : l < near ? (near - l) / l : 0;
        if (pull) { const m = pull * ease(dt, pull > 0 ? 0.3 : 0.7); P.x += dx * m; P.y += dy * m; P.z += dz * m; }
        x = P.x; y = P.y; z = P.z + s.boom * l;
      } else { const h = d * Math.cos(el); x = F.x + h * Math.cos(s.az); y = F.y + h * Math.sin(s.az); z = F.z + d * Math.sin(el); }
      // over the ground: the hill that comes is seen half a second before
      const clear = s.big ? 1 : 0.55, g = Math.max(this.ground(x, y), this.ground(x + V.x * 0.6, y + V.y * 0.6)) + clear, need = Math.max(0, g - z);
      s.lift += (need - s.lift) * (s.first ? 1 : ease(dt, need > s.lift ? 0.3 : 1.8)); z = Math.max(z + s.lift, this.ground(x, y) + 0.35);
      // a hill between: go up until the ship is there again
      s.check += dt; if (s.check > 0.12 || s.first) { s.check = 0; s.hid = !this.sees(x, y, z, x + SF.wrapDelta(F.x - x), y + SF.wrapDelta(F.y - y), F.z); }
      s.blind = s.hid ? s.blind + dt : 0; s.boom += ((s.hid ? 1.1 : 0) - s.boom) * ease(dt, s.hid ? 1.3 : 3.5);
      // what is looked at: the ship, and a part of the way to its enemy, as much as keeps the ship in the picture
      const T = !gone && s.foe && living(s.foe) ? s.foe : null, D = Math.hypot(SF.wrapDelta(x - F.x), SF.wrapDelta(y - F.y), z - F.z), lim = D * Math.tan(s.fov * DEG / 2) * (s.big ? 0.4 : 0.62); let ox = 0, oy = 0, oz = 0;
      if (T) { ox = SF.wrapDelta(px(T) - F.x); oy = SF.wrapDelta(py(T) - F.y); oz = pz(T) - F.z; const l = Math.hypot(ox, oy, oz), m = l > 16 + s.R * 2 ? 0 : Math.min(0.5, lim / Math.max(0.01, l)); ox *= m; oy *= m; oz *= m; } else if (!gone) { const m = Math.min(0.25, lim * 0.5 / Math.max(0.01, Math.hypot(V.x, V.y, V.z))); ox = V.x * m; oy = V.y * m; oz = V.z * m; }
      const m = s.first ? 1 : ease(dt, 0.8), O = s.off; O.x += (ox - O.x) * m; O.y += (oy - O.y) * m; O.z += (oz - O.z) * m;
      { const l = Math.hypot(O.x, O.y, O.z); if (l > lim) { O.x *= lim / l; O.y *= lim / l; O.z *= lim / l; } }
      o.ax = F.x + O.x; o.ay = F.y + O.y; o.az = F.z + O.z; o.x = x; o.y = y; o.z = z; o.fov = s.fov;
      this.m.lookAt(this.v.set(0, 0, 0), this.f.set(-SF.wrapDelta(o.ax - x), o.az - z, SF.wrapDelta(o.ay - y)), this.u.set(0, 1, 0)); this.tq.setFromRotationMatrix(this.m);
      if (s.first) o.q.copy(this.tq); else { const A = this.euler(o.q, this.ea), B = this.euler(this.tq, this.eb), n = ease(dt, 0.1); o.q.setFromEuler(this.e.set(A.x + (B.x - A.x) * n, A.y + turn(B.y - A.y) * n, A.z * (1 - n))); }      // (the horizon level: no slerp)
      s.first = false; s.gone = gone; return o;
    }
    // from its nose; from a big ship's bridge, over the hull
    cabin(s, S, q, dt) {
      const o = s.out, f = this.f.set(0, 0, -1).applyQuaternion(q), u = this.u.set(0, 1, 0).applyQuaternion(q), b = s.big ? this.top(s.e) : null, a = b ? -b.y : 0.86 * s.R, h = b ? b.z + 0.55 : 0.05;
      o.x = S.x - f.x * a - u.x * h; o.y = S.y + f.z * a + u.z * h; o.z = S.z + f.y * a + u.y * h; o.ax = o.x - f.x * 6; o.ay = o.y + f.z * 6; o.az = o.z + f.y * 6; o.fov = 72;
      this.tq.copy(q); if (b) this.tq.multiply(this.q1.setFromEuler(this.e.set(-0.11, 0, 0))); if (s.first) o.q.copy(this.tq); else o.q.slerp(this.tq, ease(dt, 0.09)); s.first = false; s.gone = false; return o;
    }

    // ---- the best of a dozen ways to show a ship: in sight, clear of the ground and of hulls, not into the sun, with the fight behind it, and
    // on the camera's side of the line (attacker to target; a ship alone: the way it flies)
    frame(e, o) {
      o = o || {}; const f = this.facts.get(e) || {}, big = isBig(e), R = this.radius(e), foe = f.foe && f.d < (big ? 30 : 18) ? f.foe : null, S = this.pose(e, 1, this.S, this.fq), head = this.heading(S, this.fq), c = this.c;
      const line = foe ? Math.atan2(SF.wrapDelta(py(foe) - S.y), SF.wrapDelta(px(foe) - S.x)) : head, dx = SF.wrapDelta(c.x - S.x), dy = SF.wrapDelta(c.y - S.y), close = Math.hypot(dx, dy) < 30 && this.now;
      const keep = close ? (Math.cos(line) * dy - Math.sin(line) * dx >= 0 ? 1 : -1) : 0;                           // the side of the line the camera is on now
      const kinds = o.kind ? [o.kind] : big ? ['capital', 'capital', 'station'] : foe ? ['shoulder', 'shoulder', 'front', 'side'] : ['side', 'pass'], was = this.now && this.now.kind;
      const sun = SF.gfx && SF.gfx.U && SF.gfx.U.uSun1Dir ? SF.gfx.U.uSun1Dir.value : null; let best = null, bs = -1e9;
      for (let i = 0; i < 12; i++) {
        const kind = kinds[(Math.random() * kinds.length) | 0], sd = keep || (Math.random() < 0.5 ? -1 : 1), s = this.newShot(e, foe, kind, { side: sd, len: o.len }); let score = Math.random() * 0.7 - (kind === was ? 0.6 : 0);
        // sd = +1: left of the line, seen from above with the map's x to the right and y up
        if (kind === 'shoulder') { s.side = -sd; s.az = line + PI + s.side * 0.55; s.d = rnd(2.5, 3.3); s.el = rnd(0.12, 0.34); s.fov = 50; } else if (kind === 'front') { s.az = line + sd * 2.45; s.d = rnd(2.9, 3.8); s.el = rnd(0.02, 0.26); s.fov = 46; }
        else if (kind === 'side') { s.az = line + sd * rnd(0.9, 2.2); s.d = rnd(2.6, 3.6); s.el = rnd(0.05, 0.35); s.side = Math.random() < 0.5 ? -1 : 1; if (turn(s.az - line) * sd < 1.3 === (s.side === -sd)) s.side = -s.side; }
        else if (kind === 'capital') { s.az = line + sd * rnd(0.6, 2.5); s.d = R * rnd(2.0, 2.7); s.el = rnd(0.02, 0.38); s.fov = 54; s.side = turn(s.az - line) * sd > PI / 2 ? -sd : sd; }
        else if (kind === 'follow') { s.az = head + PI; s.d = (big ? 1.5 : 1.25) * (0.25 + R) * (big ? 1.25 : 1.5); s.el = 0.24; s.fov = 58; }
        else if (kind === 'pass' || kind === 'station') {
          // ahead of it and beside its way; it takes the length of the shot to go by
          const v = Math.hypot(S.vx, S.vy, S.vz) * 25, rel = kind === 'station' ? 1 : 0.16, a = Math.min(big ? R * 3 : 5.5, v * rel * s.len * 0.45 + (big ? R * 0.8 : 1)), b = big ? R * rnd(1.6, 2.2) : rnd(2.2, 2.9), ca = Math.cos(head), sa = Math.sin(head);
          s.P = { x: S.x + ca * a - sa * b * sd, y: S.y + sa * a + ca * b * sd, z: S.z + (big ? R * rnd(-0.25, 0.35) : rnd(-0.4, 0.7)) }; s.fov = big ? 58 : 46;
        }
        const p = this.drive(s, 1, 0.001); s.t = 0; s.boom = 0; if (s.hid) score -= 4; score -= s.lift * 0.5;
        for (const h of this.B ? this.B.g.mm.entries : []) if (h && h !== e && living(h) && isBig(h) && Math.hypot(SF.wrapDelta(px(h) - p.x), SF.wrapDelta(py(h) - p.y), pz(h) - p.z) < this.radius(h)) score -= 5;
        const ux = SF.wrapDelta(p.ax - p.x), uy = SF.wrapDelta(p.ay - p.y), uz = p.az - p.z, n = Math.hypot(ux, uy, uz) || 1;
        if (sun) { const k = (-ux * sun.x + uz * sun.y + uy * sun.z) / n; if (k > 0.75) score -= (k - 0.75) * 7; }
        let crowd = 0; for (const h of this.B ? this.B.g.mm.entries : []) if (h && h !== e && living(h)) { const hx = SF.wrapDelta(px(h) - p.x), hy = SF.wrapDelta(py(h) - p.y), hz = pz(h) - p.z, l = Math.hypot(hx, hy, hz) || 1; if (l < (isBig(h) ? 60 : 22) && (hx * ux + hy * uy + hz * uz) / l / n > 0.9) crowd += isBig(h) ? 2 : 1; } score += Math.min(4, crowd) * 0.35;
        const go = Math.hypot(SF.wrapDelta(p.x - c.x), SF.wrapDelta(p.y - c.y), p.z - c.z); if (go < NEAR) score += 0.5 - go / NEAR * 0.5;
        s.first = true; if (s.P) s.P0 = 1; if (score > bs) { bs = score; best = s; }
      }
      return best;
    }

    // ================================================================================================ from shot to shot
    // can the camera fly there: near, not through a hill or a hull. Returns how high it has to rise on the way, or -1
    way(s) {
      const c = this.c, p = s.out, dx = SF.wrapDelta(p.x - c.x), dy = SF.wrapDelta(p.y - c.y), dz = p.z - c.z; if (Math.hypot(dx, dy, dz) > NEAR) return -1;
      let up = 0; for (let i = 1; i < 12; i++) { const k = i / 12; up = Math.max(up, (this.ground(c.x + dx * k, c.y + dy * k) + 0.9 - c.z - dz * k) / (4 * k * (1 - k))); }
      if (up > 6) return -1;
      for (const h of this.B ? this.B.g.mm.entries : []) if (h && h.alive && isBig(h)) { const R = this.radius(h) * 0.95, hx = SF.wrapDelta(px(h) - c.x), hy = SF.wrapDelta(py(h) - c.y), hz = pz(h) - c.z, l = dx * dx + dy * dy + dz * dz || 1, k = clamp((hx * dx + hy * dy + hz * dz) / l, 0, 1); if (Math.hypot(hx - dx * k, hy - dy * k, hz - dz * k) < R) return -1; }
      return Math.max(0, up);
    }
    go(s, why, o) {
      o = o || {}; const quick = !!o.hand, first = !this.now, up = first ? -1 : this.way(s), name = (side(s.e) === 1 ? 'friendly ' : 'enemy ') + SF.battleShipName(s.e).toLowerCase(), f = this.facts.get(s.e); if (f) f.last = this.clock;
      const entry = { at: this.clock, how: first ? 'cut' : up >= 0 ? 'fly' : 'fade', kind: s.kind, name, why };
      if (first) { this.now = s; this.prev = null; this.fade = null; this.dark = 0; }
      else if (up >= 0) {                              // the old shot goes on while the camera leaves it
        const p = s.out, c = this.c, l = Math.hypot(SF.wrapDelta(p.x - c.x), SF.wrapDelta(p.y - c.y), p.z - c.z), a = Math.abs(turn(this.euler(p.q, this.eb).y - this.euler(this.q, this.ea).y)) / DEG;
        this.prev = this.prev || this.fade ? this.still() : this.now; this.now = s; this.k = 0; this.hump = up; this.kT = quick ? clamp(Math.max(0.6 + l / 26, a / 110), 0.7, 1.7) : clamp(Math.max((this.prev.dead ? 2.4 : 1.7) + l / 9, a / 34), 2.2, 5.4); this.fade = null; this.dy = this.dr = null;
      } else { const T = quick ? QUICK : FADE; this.fade = { t: this.fade ? Math.min(this.fade.t, T[0]) * 0.99 : 0, out: T[0], in: T[1], to: s }; }
      this.log.push(entry); if (this.log.length > 400) this.log.shift();
    }
    euler(q, e) { return e.setFromQuaternion(q, 'YXZ'); }
    // the camera as it stands and moves now, as a shot (the start of a flight out of a flight)
    still() { const c = this.c, s = { kind: 'still', e: null, t: 0, dead: 0, V: Object.assign({}, this.cv), out: { x: c.x, y: c.y, z: c.z, q: this.q.clone(), fov: this.fov, ax: c.x, ay: c.y, az: c.z } }; return s; }
    takeOver(o) { this.c.x = SF.wrap(o.x); this.c.y = SF.wrap(o.y); this.c.z = o.z; this.q.copy(o.q); this.fov = o.fov; this.cv.x = this.cv.y = this.cv.z = 0; this.fade = null; this.dark = 0; this.prev = null; this.now = this.still(); this.now.len = 0; }

    // does this shot end now, and why
    due() {
      const s = this.now; if (!s) return 'start'; if (s.kind === 'still') return 'take over';
      if (this.prev && this.k < 1) return null;                                       // on the way
      if (s.dead) return s.dead > (s.big ? BIG_WRECK : WRECK) && s.t > SHORTEST + 1.5 ? 'shot down' : null;
      if (s.t < SHORTEST) return null;
      if (s.blind > 2.2) return 'hidden';
      if (this.hand) return null;
      if (s.t > LONGEST) return 'time';
      if (s.t > s.len) return this.interest(s.e) > 2.6 && s.t < LONGEST - 0.5 ? null : 'time';                  // (it stays a little when it is just getting good)
      const cur = this.interest(s.e); let most = 0; for (const e of this.B ? this.B.g.mm.entries : []) if (e && e !== s.e && e.sdb && living(e)) most = Math.max(most, this.interest(e) - (isBig(e) && e.shields < (e.perf.shields << 5) * 0.14 ? 0 : 1));
      if (most > 3.4 && most > cur + 2) return 'a cruiser is about to go';
      if (s.t > 8 && cur < 0.45 && most > 1) return 'nothing happens here';
      return null;
    }

    // ---- a person at the camera: at once
    pick(d) { const e = this.after(this.now && this.now.e, d); if (e) this.show(e); }
    after(from, d) {
      const all = this.B ? this.B.g.mm.entries : [], n = all.length, at = from && from.sdb ? from.sdb.index : d > 0 ? -1 : 0;
      for (let k = 1; k <= n; k++) { const e = all[(((at + d * k) % n) + n) % n]; if (e && e.alive && e.sdb.alive === 1 && living(e)) return e; }
      return null;
    }
    show(e, kind) { this.hand = { e, kind: kind || (this.hand ? this.hand.kind : 'follow') }; this.byHand('by hand'); }
    byHand(why) { const h = this.hand, k = h.kind === 'side' && isBig(h.e) ? 'capital' : h.kind === 'pass' && isBig(h.e) ? 'station' : h.kind; this.go(this.frame(h.e, { kind: k, len: 1e9 }), why, { hand: true }); }
    turn() { const e = this.hand ? this.hand.e : this.now && this.now.e; if (!e) return; const s = this.now, i = this.hand ? HAND.indexOf(this.hand.kind) : s && s.kind === 'follow' ? 0 : -1; this.show(living(e) ? e : this.after(e, 1) || e, HAND[(i + 1) % HAND.length]); }
    auto() { if (!this.hand && !(this.now && this.now.kind === 'still')) return; this.hand = null; const e = this.choose(); if (e) this.go(this.frame(e), 'automatic', { hand: true }); }
    subject() { const s = this.fade && this.fade.t < this.fade.out ? this.now : this.fade ? this.fade.to : this.now; return s && s.e && !s.dead ? { e: s.e, note: NOTE[s.kind] } : null; }

    // ================================================================================================ every picture
    update(cam, D, alpha, dt) {
      this.alpha = alpha;                                                            // (the marks are drawn for the same moment)
      if (!this.calm || !D) { if (this.now) this.reset(); this.dark = 0; super.update(cam, D, alpha, dt); return; }
      this.watch(D.b); this.time += dt; this.clock += dt;
      if (dt > 0 && !this.fade && (this.asked += dt) > 0.15 || !this.now) {
        this.asked = 0; const why = this.due();
        if (why && this.hand) {                                                       // the ship of a person's choice: it comes back, or the next one
          const e = this.hand.e; this.hand.e = living(e) ? e : this.after(e, 1) || e; if (living(this.hand.e)) this.go(this.frame(this.hand.e, { kind: this.hand.kind, len: 1e9 }), why);
        } else if (why) { const e = this.choose(); if (e) this.go(this.frame(e), why); }
      }
      if (!this.now) { super.update(cam, D, alpha, dt); return; }
      if (this.fade) {
        const f = this.fade; f.t += dt;
        if (f.t >= f.out && f.to) { this.now = f.to; this.prev = null; this.k = 1; f.to = null; this.hop = true; }
        this.dark = f.t < f.out ? smooth(f.t / f.out) : 1 - smooth((f.t - f.out) / f.in); if (f.t >= f.out + f.in) { this.fade = null; this.dark = 0; }
      }
      const s = this.now, b = this.drive(s, alpha, dt), c = this.c, ox = c.x, oy = c.y, oz = c.z; let x = b.x, y = b.y, z = b.z, fov = b.fov, ax = b.ax, ay = b.ay, az = b.az; this.q.copy(b.q);
      if (this.prev) {
        const a = this.drive(this.prev, alpha, dt); this.k += dt / this.kT; const k = smooth(this.k), h = smooth(this.k * 1.15);     // (first the head, then the way)
        x = a.x + SF.wrapDelta(b.x - a.x) * k; y = a.y + SF.wrapDelta(b.y - a.y) * k; z = a.z + (b.z - a.z) * k + this.hump * 4 * k * (1 - k); fov = a.fov + (b.fov - a.fov) * k;
        this.mix(a.q, b.q, h); ax = a.ax + SF.wrapDelta(b.ax - a.ax) * k; ay = a.ay + SF.wrapDelta(b.ay - a.ay) * k; az = a.az + (b.az - a.az) * k;
        z = Math.max(z, this.ground(x, y) + 0.35); if (this.k >= 1) this.prev = null;
      }
      const C = SF.CELL, jump = this.hop || Math.hypot(SF.wrapDelta(x - ox), SF.wrapDelta(y - oy), z - oz) > 3; this.hop = false;
      this.x = SF.wrap(x); this.y = SF.wrap(y); this.pos.set(SF.sx(this.x), SF.sy(z), SF.sz(this.y)); if (s.kind !== 'cockpit') this.clear(s.big ? s.e : null, jump ? 9 : dt);
      c.x = SF.wrap(-this.pos.x / C); c.y = SF.wrap(this.pos.z / C); c.z = this.pos.y / C;
      if (dt > 0 && !jump) { const k = ease(dt, 0.08), v = this.cv; v.x += (SF.wrapDelta(c.x - ox) / dt - v.x) * k; v.y += (SF.wrapDelta(c.y - oy) / dt - v.y) * k; v.z += ((c.z - oz) / dt - v.z) * k; } else if (jump) this.cv.x = this.cv.y = this.cv.z = 0;
      this.vel.x = -this.cv.x * C; this.vel.y = this.cv.z * C; this.vel.z = this.cv.y * C;                 // (for the ears: sf_audio_director.js)
      this.at.set(SF.sx(SF.unwrapNear(ax, this.x)), SF.sy(az), SF.sz(SF.unwrapNear(ay, this.y))); this.fov = fov;
      cam.position.copy(this.pos); cam.quaternion.copy(this.q); if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    }
    // between two directions of view with a level horizon all the way; the way round is chosen once, or it would flip at half a turn
    mix(a, b, h) {
      const A = this.euler(a, this.ea), B = this.euler(b, this.eb), y = B.y - A.y, r = B.z - A.z; this.dy = this.dy == null ? turn(y) : this.dy + turn(y - this.dy); this.dr = this.dr == null ? turn(r) : this.dr + turn(r - this.dr);
      this.q.setFromEuler(this.e.set(A.x + (B.x - A.x) * h, A.y + this.dy * h, A.z + this.dr * h));
    }
    reset() { this.now = this.prev = this.fade = null; this.hand = null; this.dark = 0; this.shot = null; this.last = null; }
  }
  SF.CalmCam = CalmCam;
})(window);
