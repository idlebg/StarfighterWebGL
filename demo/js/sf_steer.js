// sf_steer.js — one hand between the devices and the pad's inputs (invented; T-050). Keys, gamepad and mouse state a wish: how
// fast to turn and to climb, or where to aim. From the wishes SF.Steer draws a PATH: the ship's attitude at every moment, in 16 small steps
// a tick, with a soft start, a limit and a quick stop. Once a tick it works out the ctrl.x / y / z that bring the ship to where the path
// is; the ship itself still moves only through ship_control (sf_player.js), so speed, drag, gravity and the ground stay the original's, and
// nothing steers away from the ground. The picture shows the path at the very moment it is drawn (sf_camera.js, SF.RenderPose), so a key
// counts from the moment it went down, for exactly as long as it was down, and nobody waits for the next tick.
// What moves the ship besides (a hit, the ground, the ceiling) is found after the tick: sync() puts the path where the ship is.
//
//   SF.steerOptions.smoothSteer   keys and gamepad go through here       softMouse   the mouse goes through here
//   easyTurn   MODERN: the bank keys turn the ship at an even rate, the pitch keys change the climb angle only.
//              Off (CLASSIC): the bank keys lean the ship and the lean turns it, as ship_control does; the pitch keys pull the
//              nose in the ship's own axes, so a leaning ship that pulls turns tighter, and loops are possible
//   steerSoft  0 quick .. 100 very calm
// With all of them off nothing here runs: ORIGINAL 1995 steers with the ramp of Update_Frame.c.
//
// FREE (space with SF.spaceOptions.spaceLevel off): no horizon. MODERN: the bank keys turn and the ship leans with it, the rudder keys roll
// it and it stays rolled. CLASSIC: the bank keys roll, the pitch keys pull, the rudder keys turn, as in the 3DO's cockpit.
//
// Angles in radians, rates in radians a second. Roll + is left, heading + is right, pitch + is up.
(function (root) {
  'use strict';
  const SF = root.SF, TAU = Math.PI * 2, DT = 1 / 25, SUB = 16, ST = DT / SUB, D = Math.PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrapPi = (a) => a - TAU * Math.floor((a + Math.PI) / TAU), smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const SWEEP = 4096 / (1 << 20) * TAU;                 // ship_control: a leaning ship turns by this x sin(roll) x cos(pitch) a tick
  SF.steerOptions = Object.assign({ smoothSteer: false, easyTurn: false, softMouse: false, steerSoft: 50 }, SF.steerOptions);

  // lean: the limit by the keys (leanIn: from inside, where the lean is only seen as a leaning horizon); k..: how fast a lean is followed (1 / s); turn, climb: rates at speed 1200 with control 0; on / off: how long
  // a rate takes to come and to go (s); deep: CLASSIC lies on its side to pull through a hard turn, so it goes round and hardly up; flat: and
  // hardly leans when the nose is pushed, or the push would turn it out of the turn; yaw: the little rudder that goes with
  // CLASSIC's bank keys, so the nose answers at once and a tap is a small correction; kMouse: how hard the nose goes for the aim (1 / s), top: MODERN goes no steeper;
  // quick: the share of CLASSIC's turn that comes with the key itself, the rest comes with the lean; long: how many times tighter a turn gets while it is held, after: seconds until that begins,
  // within: seconds until it is all there, deeper: how much further she leans then; mlong: the same for the mouse, while the aim stays far from the nose
  const FEEL = {
    modern: { lean: 58 * D, leanIn: 46 * D, most: 64 * D, kIn: 9, kOut: 8, turn: 62 * D, climb: 50 * D, on: 0.06, off: 0.065, rudder: 24 * D, mouse: 98 * D, kMouse: 10.5, inner: 0.03, push: 1000 * D, lead: 0.5, top: 78 * D, roll: 130 * D, quick: 0, long: 1.5, after: 0.35, within: 0.9, deeper: 10 * D, mlong: 1 },
    classic: { lean: 62 * D, leanIn: 0, deep: 82 * D, flat: 20 * D, most: 68 * D, kIn: 7.6, kOut: 6.2, turn: 0, yaw: 12 * D, climb: 78 * D, on: 0.065, off: 0.08, rudder: 22 * D, mouse: 84 * D, kMouse: 7.6, inner: 0.045, push: 640 * D, lead: 0.42, top: 0, roll: 150 * D, quick: 0.5, long: 1.5, after: 0.35, within: 0.9, deeper: 8 * D, mlong: 1.35 },
  };
  SF.STEER_FEEL = FEEL;

  // what a full stick turns in one tick (ship_control): atan(1024 x power / 4096)
  SF.turnPower = function (ship) {
    const agile = !!(SF.flightOptions && SF.flightOptions.agileTurn);
    let t = agile ? 1024 - (ship.speed >> 3) : 1024 - (ship.speed >> 2); const min = agile ? 608 : 320; if (t < min) t = min; if (t > 1024) t = 1024;
    return (1 + SF.controlLevel(ship.perf.control, agile) * 0.125) * (t / 2048);
  };

  // ---- the attitude as two directions, the nose (fx fy fz) and the ship's own up (ux uy uz), in scene axes: no pole, no flip
  const R = { x: 1, y: 0, z: 0 }, B = {}, L = {}, A = { x: 0, y: 0, z: -1 }, O = { h: 0, p: 0, r: 0 }, N = { fx: 0, fy: 0, fz: -1 }, G = { x: 0, y: 1, z: 0 };
  const right = (s) => { R.x = s.fy * s.uz - s.fz * s.uy; R.y = s.fz * s.ux - s.fx * s.uz; R.z = s.fx * s.uy - s.fy * s.ux; return R; };
  const angles = (s, o) => { right(s); o.h = Math.atan2(s.fx, -s.fz); o.p = Math.atan2(s.fy, Math.hypot(s.fx, s.fz)); o.r = Math.atan2(R.y, s.uy); return o; };
  const place = (s, h, p, r) => { SF.shipBasis(h, p, r, B); s.fx = B.fx; s.fy = B.fy; s.fz = B.fz; s.ux = B.ux; s.uy = B.uy; s.uz = B.uz; };
  // the nose goes by the angle a towards the unit vector x y z (at right angles to it) and the ship goes along without rolling
  const swing = (s, x, y, z, a) => {
    const c = Math.cos(a), n = Math.sin(a), k = s.ux * x + s.uy * y + s.uz * z, fx = s.fx, fy = s.fy, fz = s.fz;
    s.fx = fx * c + x * n; s.fy = fy * c + y * n; s.fz = fz * c + z * n; s.ux += k * (x * (c - 1) - fx * n); s.uy += k * (y * (c - 1) - fy * n); s.uz += k * (z * (c - 1) - fz * n);
  };
  const lean = (s, a) => { right(s); const c = Math.cos(a), n = Math.sin(a); s.ux = s.ux * c - R.x * n; s.uy = s.uy * c - R.y * n; s.uz = s.uz * c - R.z * n; };
  const ang = (r) => wrapPi(r / SF.ROT * TAU), BLANK = { fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0, tx: 0, tv: 0, tr: 0, trv: 0, cl: 0, clv: 0, ru: 0, ruv: 0, hb: 0, hn: 0, hr: 0, mx: 0, my: 0, ax: 0, ay: 0, lx: 0, lv: 0, ov: 0, L: 0, le: 0, ld: 0, sp: 0, ah: 0, ap: 0, wr: 0, wu: 0, ka: 0, kb: 0, gx: 0, gy: 1, gz: 0, gv: 0, hl: 0, ml: 0 };

  class Steer {
    constructor() {
      this.on = false; this.live = false; this.loop = null;           // live: the page tells of every key as it goes down (listen)
      this.s = Object.assign({}, BLANK); this.d = Object.assign({}, BLANK);      // the path on its steps, and the copy that runs on to a picture's moment
      this.W = { bank: 0, nose: 0, rud: 0, sx: 0, sy: 0 }; this.V = Object.assign({}, this.W); this.queue = []; this.n = 0; this.q = 0; this.done = true;
      this.E = { power: 0.5, full: 2, level: 1, roll: 3 }; this.F = FEEL.classic; this.K = 1; this.easy = this.free = this.inside = false; this.mouse = null; this.mh = this.mp = this.ph = this.pp = 0; this.cur = null; this.forceFree = null;
      this.guide = null;                                // a second hand on the stick (sf_docking.js): { x right, y up: -1..1, k: how much of the pilot's own is taken off, 0..1 }
      this.reset(null);
    }
    reset(ship) {
      Object.assign(this.s, BLANK); if (ship) { this.take(ship); this.env(ship); G.x = 0; G.y = 1; G.z = 0; turnUp(this.s, 0); } this.s.le = this.inside && this.F.leanIn ? this.F.leanIn : this.F.lean; Object.assign(this.d, this.s); this.n = this.q = 0; this.done = true; this.ph = this.pp = 0;
      const m = this.mouse; if (m && m.on) { this.s.ah = this.mh = m.h; this.s.ap = this.mp = m.p; }
    }
    take(ship) { place(this.s, ang(ship.x_rot + (ship._fxr || 0)), ang(ship.y_rot + (ship._fyr || 0)), ang(ship.z_rot + (ship._fzr || 0))); }
    // what the ship can do at this speed: nose and roll, and the size of a turn beside the one at speed 1200, control 0, MODERN
    env(ship) { const E = this.E; E.power = SF.turnPower(ship); E.full = Math.atan(E.power / 4) / DT; E.level = Math.pow(E.power / 0.5335, 0.75); E.roll = E.power * 65536 / SF.ROT * TAU / DT; }
    // which half of the work is ours this tick
    static wants(mouse) { const o = SF.steerOptions; return !!(mouse && mouse.on ? o.softMouse : o.smoothSteer); }
    // no horizon: space, with SPACE FLIGHT on FREE (forceFree: true / false for tests and trials over a planet)
    isFree(ship) { return this.forceFree != null ? this.forceFree : !!(SF.spaceOptions && !SF.spaceOptions.spaceLevel && ship.world && ship.world.graphics === 'SPACE'); }

    // ---- the hands
    // the page's keys with the moment they went down or up; without this (node) the state at the tick counts for the whole tick
    listen(target, input, loop) {
      this.live = true; this.loop = loop; const f = (e) => { if (e.repeat) return; const w = this.read(input, {}); if (this.queue.length < 64) this.queue.push({ t: e.timeStamp, bank: w.bank, nose: w.nose, rud: w.rud }); };
      target.addEventListener('keydown', f); target.addEventListener('keyup', f);
    }
    read(input, w) { const k = (a) => (SF.keyDown(a, input) ? 1 : 0); w.bank = k('rollLeft') - k('rollRight'); w.nose = k('pitchUp') - k('pitchDown'); w.rud = k('rudderLeft') - k('rudderRight'); return w; }
    // the pad's stick; between two ticks where it is right now (SF.peekSticks)
    stick(pad) { this.pad = pad || null; this.W.sx = pad && pad.stick ? pad.sx || 0 : 0; this.W.sy = pad && pad.stick ? pad.sy || 0 : 0; }

    // one 25 Hz tick, after SF.PlayerControls.update, SF.pollGamepad and SF.MouseFlight.update. o: { mouse, pad, docking }
    update(ctrl, input, ship, o) {
      const mouse = o && o.mouse && o.mouse.on ? o.mouse : null;
      if (!Steer.wants(mouse)) { this.on = false; this.queue.length = 0; return; }
      if (ship.dead || ship.shields <= 0 || (o && o.docking)) { this.on = false; this.queue.length = 0; if (mouse) mouse.align(ship); return; }
      const S = SF.steerOptions; this.easy = !!(S.easyTurn && S.smoothSteer); this.F = this.easy ? FEEL.modern : FEEL.classic; this.free = this.isFree(ship);
      this.K = Math.pow(2, (50 - (S.steerSoft == null ? 50 : S.steerSoft)) / 50 * 0.75);      // 0: x 1.7, 100: x 0.6
      this.flip = ctrl.invertPitch ? -1 : 1; if (mouse !== this.mouse) { this.mouse = mouse; if (mouse) { this.s.ah = this.mh = mouse.h; this.s.ap = this.mp = mouse.p; this.ph = this.pp = 0; } else this.s.mx = this.s.my = 0; }
      const wall = this.loop ? this.loop.last - (this.loop.acc - DT * 1000) / this.loop.rate : 0;
      if (!this.on) { this.on = true; this.reset(ship); this.queue.length = 0; this.read(input, this.W); this.stick(o && o.pad); this.done = false; this.solve(ctrl, ship); return; }
      this.sync(ship); this.stick(o && o.pad); if (!this.live) this.read(input, this.W);
      this.advance(SUB, wall); if (this.live && !this.queue.length) this.read(input, this.W);      // (keys that were let go without an event: another window, a menu)
      this.give(this.s); this.n = this.q = 0; this.done = false; this.env(ship); this.solve(ctrl, ship);
    }

    // ---- time. The path on to `to` small steps after the last tick, which is the moment `wall` of the page's clock. Whole steps are kept, so the
    // path is the same however many pictures are drawn; the rest of a step is taken on a copy (at)
    advance(to, wall) {
      const s = this.s, W = this.W, Q = this.queue, ms = DT * 1000 / SUB / (this.loop ? this.loop.rate : 1); this.hand();
      while (this.n + 1 <= to + 1e-6) {
        const t = wall - (to - this.n - 0.5) * ms; while (Q.length && Q[0].t <= t) { const e = Q.shift(); W.bank = e.bank; W.nose = e.nose; W.rud = e.rud; }
        const k = 1 / Math.max(1, to - this.n), h = this.ph * k, p = this.pp * k; this.ph -= h; this.pp -= p; this.step(s, W, ST, h, p); this.n++;
      }
      return Math.max(0, to - this.n);
    }
    // the attitude at `a` ticks after the last tick (0..1), for the picture. Null: nothing of the kind, the ship is flown by something else
    at(a, wall) {
      if (!this.on) return null; const to = a * SUB; if (to < this.q - 1e-6) return this.d; this.q = to;      // (time stands still or ran back: a pause)
      if (this.pad && this.pad.stick && SF.peekSticks && SF.peekSticks(this.pad)) this.stick(this.pad);
      const rest = this.advance(to, wall || 0), d = this.d; Object.assign(d, this.s);
      if (rest > 1e-6) { const V = Object.assign(this.V, this.W); for (const e of this.queue) if (e.t <= wall) { V.bank = e.bank; V.nose = e.nose; V.rud = e.rud; } this.step(d, V, rest * ST, this.ph, this.pp); }
      this.give(d); return d;
    }
    // what the hand did to the aim since the last look, and back to it where the aim is now (it goes along with the keys, on a leash)
    hand() { const m = this.mouse; this.cur = null; if (!m) return; if (m.locked || m.right || !m.cursor) { if (this.free && m.dx != null) { this.ph += m.dx; this.pp += m.dy; } else { this.ph += wrapPi(m.h - this.mh); this.pp += m.p - this.mp; } this.mh = m.h; this.mp = m.p; } else this.cur = m.cursor(this.flip); m.dx = m.dy = 0; }
    give(s) { const m = this.mouse; if (m) { m.h = this.mh = wrapPi(s.ah); m.p = this.mp = s.ap; } }

    // ---- one small step of the path: s the state, W the wishes, dt seconds, ah / ap what the hand moves the aim by
    step(s, W, dt, ah, ap) {
      const F = this.F, E = this.E, K = this.K, easy = this.easy, free = this.free, near = (x, to, tau) => x + (to - x) * (1 - Math.exp(-dt * K / tau));
      // a key held turns fully; the first moments of it less, so a tap is a small correction
      const held = (h, w) => (w && w * h >= 0 ? h + w * dt : 0), full = (h) => 0.5 + 0.5 * smooth(Math.abs(h) * K / 0.25);
      s.hb = held(s.hb, W.bank); s.hn = held(s.hn, W.nose); s.hr = held(s.hr, W.rud);
      const spin = !free && W.bank && W.bank * W.rud > 0 ? W.bank : 0;                // bank and rudder to one side: a roll by hand, right over; let go and it comes upright
      const U = this.guide, own = U ? 1 - U.k : 1, ux = U ? U.x : 0, uy = U ? U.y : 0, bank = spin ? 0 : clamp((W.bank - W.sx) * own - ux, -1, 1), mine = spin ? 0 : (W.bank * full(s.hb) - W.sx) * own, rud = spin ? 0 : W.rud * full(s.hr) * own, nose = clamp((W.nose * full(s.hn) + W.sy) * this.flip * own + uy, -1, 1);
      // a turn that is held gets tighter after a while, up to `long` times: an enemy inside the circle does not stay there for ever. Short presses never feel it
      s.hl = Math.abs(mine) > 0.85 ? s.hl + dt : 0; const grow = 1 + (Math.min(F.long, Math.max(1, 100 * D / ((F.turn || 44 * D) * E.level))) - 1) * smooth((s.hl * K - F.after) / F.within), turn = spin ? 0 : clamp(mine - ux, -1, 1) * grow;
      angles(s, O); const h = O.h, p = O.p, r = O.r, cp = Math.max(0.05, Math.cos(p)), w = free ? 0 : easy ? 1 : smooth((cp - 0.17) / 0.25);      // w: how much of a horizon there is; none near the vertical

      // -- the lean the wishes ask for: by the keys, by the mouse
      { const l = (this.inside && F.leanIn ? F.leanIn : F.lean) + F.deeper * 2 * (grow - 1) * Math.abs(bank); ease(s, 'le', 'ld', F.deep && !free ? l + ((nose > 0 ? F.deep : F.flat) - l) * Math.min(1, Math.abs(nose)) * Math.abs(bank) : l, 9 * K, 200 * D, 1200 * D, dt); } const most = Math.max(F.most, s.le + 12 * D);
      { const to = free && !easy ? 0 : bank, away = Math.abs(to) > Math.abs(s.tx) || to * s.tx < 0, k = (away ? F.kIn * (easy ? 1 : clamp(Math.sqrt(E.power / 0.35), 0.85, 1.3)) : F.kOut) * K, top = Math.min(3, E.roll * 0.85 / F.lean); ease(s, 'tx', 'tv', to, k, top, easy ? 34 : 20, dt); }
      { const v = s.mx / (F.turn || 44 * D), g = Math.sign(v) * Math.max(0, Math.abs(v) - 0.22) * 1.25; const by = s.tx * s.le, w = clamp(-g * s.le, -s.le, s.le), room = w * by > 0 ? Math.max(0, most - Math.abs(by)) : s.le; ease(s, 'lx', 'lv', clamp(w, -room, room), (easy ? 7.5 : 5.6) * K, 220 * D, 1100 * D, dt); }      // (small corrections hardly lean; what the keys lean already is not leant twice)
      const was = s.L; { const x = s.tx * s.le + s.lx; s.L = x / Math.pow(1 + Math.pow(Math.abs(x) / most, 12), 1 / 12); }      // (a round limit: the ship does not stick to it and break loose)
      N.fx = s.fx; N.fy = s.fy; N.fz = s.fz;

      // -- what the keys do to the course: rates to the right (a) and up (b), and a pull in the ship's own axes
      // (a rate comes and goes without a corner, critically damped: on / off is the mean delay)
      const come = (x, v, to, tau) => { const k = 2 * K / tau; s[v] += (k * k * (to - s[x]) - 2 * k * s[v]) * dt; s[x] += s[v] * dt; }; come('tr', 'trv', turn, Math.abs(turn) >= Math.abs(s.tr) || turn * s.tr < 0 ? F.on : F.off * Math.sqrt(Math.max(1, Math.abs(s.tr))));
      let up = nose * F.climb * Math.min(E.level, 1.5); if (!easy) up = nose * Math.min(F.climb * E.level, E.full * 0.62, 95 * D);
      if (easy && !free && up) up *= clamp((up > 0 ? F.top - p : F.top + p) / (16 * D), 0, 1);      // MODERN: not over the top
      come('cl', 'clv', up, Math.abs(up) >= Math.abs(s.cl) || up * s.cl < 0 ? F.on : F.off); come('ru', 'ruv', free && easy ? 0 : rud * F.rudder * E.level, Math.abs(rud) > 0 ? F.on * 1.2 : F.off);
      const a = -s.ru - (easy ? F.turn * E.level * s.tr * (free ? 1 : cp) : free ? 0 : SWEEP / DT * (Math.sin(s.tx * F.lean) * (1 - F.quick) * grow + Math.sin(clamp(s.tr, -1, 1) * F.lean) * Math.max(1, Math.abs(s.tr)) * F.quick) * cp * cp + F.yaw * E.level * s.tr * cp), b = easy ? s.cl : 0, pull = easy ? 0 : s.cl;

      // -- the axes the course is meant in: level with the horizon; in FREE flight the ship's own without its lean
      right(s); let rx, ry, rz, vx, vy, vz;
      if (free) { const c = Math.cos(was), n = Math.sin(was); vx = s.ux * c + R.x * n; vy = s.uy * c + R.y * n; vz = s.uz * c + R.z * n; rx = R.x * c - s.ux * n; ry = R.y * c - s.uy * n; rz = R.z * c - s.uz * n; }
      else { SF.shipBasis(h, p, 0, L); rx = L.rx; ry = L.ry; rz = L.rz; vx = L.ux; vy = L.uy; vz = L.uz; }

      // -- the mouse: the hand moves the aim, the aim goes along with the keys, the nose follows the aim
      if (this.mouse) {
        let ex, ey, f;
        if (this.cur && free) { A.x = s.fx; A.y = s.fy; A.z = s.fz; carry(A, s, rx, ry, rz, this.cur.h); carry(A, s, vx, vy, vz, this.cur.p); s.ah = Math.atan2(A.x, -A.z); s.ap = Math.atan2(A.y, Math.hypot(A.x, A.z)); } else if (this.cur) { s.ah = h + this.cur.h * own; s.ap = clamp(p + this.cur.p * own, -1.5, 1.5); }
        else {
          if (!free) { s.ah += ah; s.ap = clamp(s.ap + ap, -1.35, 1.35); } if (own < 1) { const q = 1 - Math.exp(-dt * 9 * (1 - own)); s.ah += wrapPi(h - s.ah) * q; s.ap += (p - s.ap) * q; } s.ax = near(s.ax, ah * (free ? 1 : Math.cos(s.ap)) / dt, 0.05); s.ay = near(s.ay, ap / dt, 0.05);
          if (!easy && !free && pull && Math.abs(p) > 1.15) { s.ah = h; s.ap = clamp(p, -1.35, 1.35); s.mx = s.my = s.ax = s.ay = 0; }      // over the top: the aim stays on the nose
          else if (free) { SF.aimVector(s.ah, s.ap, A); carry(A, s, rx, ry, rz, a * dt + ah); carry(A, s, vx, vy, vz, b * dt + ap); if (pull) carry(A, s, s.ux, s.uy, s.uz, pull * dt); s.ah = Math.atan2(A.x, -A.z); s.ap = Math.atan2(A.y, Math.hypot(A.x, A.z)); }
          else { s.ah += (a - pull * Math.sin(r)) * dt / cp; s.ap = clamp(s.ap + (b + pull * Math.cos(r)) * dt, -1.35, 1.35); }
        }
        SF.aimVector(s.ah, s.ap, A); f = A.x * s.fx + A.y * s.fy + A.z * s.fz; ex = A.x * rx + A.y * ry + A.z * rz; ey = A.x * vx + A.y * vy + A.z * vz;
        // (the nose has not made this step's turn by the keys yet, the aim has: that part is not the mouse's)
        if (!this.cur) { ex -= a * dt - pull * dt * Math.sin(free ? was : r); ey -= b * dt + pull * dt * Math.cos(free ? was : r); }
        const l = Math.hypot(ex, ey) || 1e-9; let far = Math.atan2(l, f);
        if (far > this.mouse.MAX && !this.cur) { const c = Math.cos(this.mouse.MAX), n = Math.sin(this.mouse.MAX) / l; A.x = s.fx * c + (rx * ex + vx * ey) * n; A.y = s.fy * c + (ry * ex + vy * ey) * n; A.z = s.fz * c + (rz * ex + vz * ey) * n; s.ah = Math.atan2(A.x, -A.z); s.ap = Math.atan2(A.y, Math.hypot(A.x, A.z)); if (!free) s.ap = clamp(s.ap, -1.35, 1.35); far = this.mouse.MAX; }
        // as fast as the distance asks, plus most of the aim's own motion, so the nose stays on an aim that travels
        s.ml = far > 20 * D ? s.ml + dt : 0; const top = Math.min(F.mouse * Math.min(E.level, 1.1) * (1 + (F.mlong - 1) * smooth((s.ml * K - F.after) / F.within)), E.full * 0.92), v = top * Math.tanh(far * (this.cur ? 4 : F.kMouse) * K / top), g = this.cur ? 0 : F.lead; let tx = v * ex / l + g * s.ax, ty = v * ey / l + g * s.ay; const m = Math.hypot(tx, ty); if (m > top) { tx *= top / m; ty *= top / m; }
        const k = 1 - Math.exp(-dt * K / F.inner); let gx = (tx - s.mx) * k, gy = (ty - s.my) * k; const q = Math.hypot(gx, gy), lim = F.push * K * dt; if (q > lim) { gx *= lim / q; gy *= lim / q; } s.mx += gx; s.my += gy;
      } else s.mx = s.my = 0;

      // -- the nose goes there. The two together never ask for more than the ship can do
      let na = a + s.mx, nb = b + s.my; { const v = Math.hypot(na, nb + pull), top = E.full * 0.93; if (v > top) { na *= top / v; nb *= top / v; } } s.wr = na; s.wu = nb + pull; s.ka = a; s.kb = b + pull;
      if (w === 1 && !pull) place(s, h + na / cp * dt, clamp(p + nb * dt, -1.5, 1.5), r);
      else {
        if (pull) swing(s, s.ux, s.uy, s.uz, pull * dt); const v = Math.hypot(na, nb) * dt; if (v > 1e-9) { const k = dt / v, x = (rx * na + vx * nb) * k, y = (ry * na + vy * nb) * k, z = (rz * na + vz * nb) * k, c = x * s.fx + y * s.fy + z * s.fz, n = 1 / Math.sqrt(Math.max(1e-9, 1 - c * c)); swing(s, (x - s.fx * c) * n, (y - s.fy * c) * n, (z - s.fz * c) * n, v); }
        if (w > 0) { angles(s, O); lean(s, w * wrapPi(r - O.r)); }
      }

      // -- and the lean. Beside the wishes: a roll by hand; what a hit did, or a lean from before, which fades. Upside down after half a loop:
      // it stays so while the nose is still pulled, and near the vertical nothing says what level is
      const off = wrapPi(r - was);
      s.sp = spin ? 1 : s.sp * Math.exp(-dt / 0.4);      // a roll by hand and its end, for the picture from inside (sf_camera.js)
      if (spin || free) { const to = spin ? spin * Math.min(250 * D, E.roll * 0.9) : (easy ? W.rud * full(s.hr) : clamp(W.bank * full(s.hb) - W.sx, -1, 1)) * Math.min(F.roll, E.roll * 0.85); s.ov += clamp((to - s.ov) * (1 - Math.exp(-dt * K / 0.07)), -1300 * D * dt, 1300 * D * dt); }
      else if (!easy && ((nose && Math.abs(off) > 2) || w < 0.3)) s.ov *= Math.exp(-dt / 0.08);
      else {
        // (a quick roll that would run past level is braked just so hard that it ends there)
        const k = (easy ? 6.5 : 4.4) * K, brake = off * s.ov < 0 ? s.ov * s.ov / Math.max(1e-3, 2 * Math.abs(off)) : 0; s.ov = clamp(s.ov + (brake > 420 * D ? -Math.sign(s.ov) * Math.min(brake, 4000 * D) : clamp(-k * k * off - 2 * k * s.ov, -900 * D, 900 * D)) * dt, -260 * D, 260 * D);
      }
      lean(s, s.L - was + s.ov * dt);
      if (!easy && !free) this.keep(s, h, w, nose, dt);
    }
    // CLASSIC: the up of the view from behind (gx gy gz). It is the horizon's; a loop carries it over the top, and it comes upright with the ship
    keep(s, h, w, nose, dt) {
      const tilt = (n) => Math.atan2(n.fz * G.x - n.fx * G.z, G.y); G.x = s.gx; G.y = s.gy; G.z = s.gz; const g = tilt(N), c = N.fx * s.fx + N.fy * s.fy + N.fz * s.fz, x = s.fx - N.fx * c, y = s.fy - N.fy * c, z = s.fz - N.fz * c, l = Math.hypot(x, y, z); if (l > 1e-9) carry(G, N, x / l, y / l, z / l, Math.atan2(l, c));
      if ((nose && Math.abs(g) > 2) || w < 0.3) s.gv *= Math.exp(-dt / 0.08); else { const k = 4.4 * this.K, q = Math.abs(g) > 2.4 && g * s.ov > 0 ? g - Math.sign(g) * TAU : g; s.gv = clamp(s.gv + clamp(-k * k * q - 2 * k * s.gv, -900 * D, 900 * D) * dt, -210 * D, 210 * D); }
      turnUp(s, w * wrapPi(g - tilt(s)) + s.gv * dt);
    }
    // the up the camera from behind keeps, for a state of the path
    level(s, out) { if (this.free) { right(s); const c = Math.cos(s.L), n = Math.sin(s.L); return out.set(s.ux * c + R.x * n, s.uy * c + R.y * n, s.uz * c + R.z * n); } return this.easy ? out.set(0, 1, 0) : out.set(s.gx, s.gy, s.gz); }

    // ---- backwards through ship_control, to where the path is now: the nose first (rudder and pitch in the ship's axes), then the lean sweeps the
    // heading, then the roll input
    solve(ctrl, ship) {
      const h = ang(ship.x_rot + (ship._fxr || 0)), p = ang(ship.y_rot + (ship._fyr || 0)), r = ang(ship.z_rot + (ship._fzr || 0)), P = this.E.power; angles(this.s, O); let h1 = O.h, mid = r;
      for (let i = 0; i < 5; i++) { mid = r + Math.sin(p) * wrapPi(h - h1); h1 = O.h + SWEEP * Math.sin(mid) * Math.cos(O.p); } mid = r + Math.sin(p) * wrapPi(h - h1);
      SF.shipBasis(h, p, r, B); SF.aimVector(h1, O.p, A); const f = Math.max(0.05, A.x * B.fx + A.y * B.fy + A.z * B.fz), x = A.x * B.rx + A.y * B.ry + A.z * B.rz, y = A.x * B.ux + A.y * B.uy + A.z * B.uz, g = 4096 / P;
      ctrl.y = clamp(Math.round(y / f * g), -1024, 1024) * this.flip; ctrl.z = clamp(Math.round(-x / f * g), -1024, 1024); ctrl.x = clamp(Math.round(wrapPi(O.r - mid) / TAU * SF.ROT / (64 * P)), -1024, 1024);
    }
    // after the tick: the ship is where the path is, but for the rounding. If it is not, something else moved it, and the path goes on from there.
    // True: it did (SF.RenderPose lets the difference melt in the picture)
    sync(ship) {
      if (!this.on || this.done) return false; this.done = true; const s = this.s, T = this.T || (this.T = {}); T.fx = s.fx; T.fy = s.fy; T.fz = s.fz; T.ux = s.ux; T.uy = s.uy; T.uz = s.uz;
      SF.shipBasis(ang(ship.x_rot + (ship._fxr || 0)), ang(ship.y_rot + (ship._fyr || 0)), ang(ship.z_rot + (ship._fzr || 0)), B); const e = Math.hypot(B.fx - s.fx, B.fy - s.fy, B.fz - s.fz) + Math.hypot(B.ux - s.ux, B.uy - s.uy, B.uz - s.uz);
      if (e < (SF.flightOptions && SF.flightOptions.fineControl ? 0.004 : 0.02)) return false;
      s.fx = B.fx; s.fy = B.fy; s.fz = B.fz; s.ux = B.ux; s.uy = B.uy; s.uz = B.uz; G.x = s.gx; G.y = s.gy; G.z = s.gz; turnUp(s, 0); return true;
    }
  }
  // G leant by the angle a round the nose, at right angles to it again, into the state
  function turnUp(s, a) { const k = G.x * s.fx + G.y * s.fy + G.z * s.fz; G.x -= s.fx * k; G.y -= s.fy * k; G.z -= s.fz * k; const l = 1 / (Math.hypot(G.x, G.y, G.z) || 1), c = Math.cos(a) * l, n = Math.sin(a) * l; s.gx = G.x * c - (s.fy * G.z - s.fz * G.y) * n; s.gy = G.y * c - (s.fz * G.x - s.fx * G.z) * n; s.gz = G.z * c - (s.fx * G.y - s.fy * G.x) * n; }
  // the aim goes along with a turn of the nose by the angle a towards x y z
  function carry(v, s, x, y, z, a) { const c = Math.cos(a) - 1, n = Math.sin(a), f = v.x * s.fx + v.y * s.fy + v.z * s.fz, d = v.x * x + v.y * y + v.z * z, F = f * c - d * n, G = d * c + f * n; v.x += s.fx * F + x * G; v.y += s.fy * F + y * G; v.z += s.fz * F + z * G; }
  // towards `to`: critically damped, at most vmax fast, speeding up by at most amax. Slowing down is never held back
  function ease(s, x, v, to, k, vmax, amax, dt) { let a = k * k * (to - s[x]) - 2 * k * s[v]; if (a * s[v] >= 0) a = clamp(a, -amax, amax); s[v] = clamp(s[v] + a * dt, -vmax, vmax); s[x] += s[v] * dt; }
  SF.Steer = Steer; Steer.angles = angles;
})(typeof window !== 'undefined' ? window : globalThis);
