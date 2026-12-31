// sf_controls.js — mouse flight and gamepad (invented: the original is played with the 3DO pad). Both only write the
// inputs a pad writes (SF.PlayerControls x / y / z / thrust / fire); ship_control itself is untouched, so the flight
// model, its turn rates and its rounding are the original's.
//
// Mouse flight: the mouse moves an AIM point (a direction in the world, drawn as a ring); every 25 Hz tick an autopilot
// steers the nose to it with pitch and rudder and banks into the turn. Hold the mouse still and the ship flies straight.
//   left button  fire the selected weapon        right button  look around while flying
//   wheel        next weapon                     the keys of flight work as without the mouse   (sf_keys.js)
// With SOFT MOUSE (sf_steer.js) the aim is all that happens here; without it the two autopilots below steer to it.
// ship_control rounds turns to 1/1024 of a circle a frame, so weak inputs do nothing: `pulse` saves them up and sends
// them as one input that counts (the rendered pose is a spline, the pulses are not visible).
(function (root) {
  'use strict';
  const SF = root.SF, TAU = Math.PI * 2, wrapPi = (a) => a - TAU * Math.floor((a + Math.PI) / TAU), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  SF.controlOptions = Object.assign({ predictiveMouse: false, proStickPad: false }, SF.controlOptions);

  // aim direction <-> game angles: heading clockwise seen from above, pitch up positive. Scene axes (x right at heading 0)
  SF.aimVector = function (h, p, out) { out.x = Math.cos(p) * Math.sin(h); out.y = Math.sin(p); out.z = -Math.cos(p) * Math.cos(h); return out; };
  // ship axes in the scene from heading, pitch, roll (radians): yaw -h, pitch p, roll r, order YXZ (SF.applyPose)
  SF.shipBasis = function (h, p, r, B) {
    const ch = Math.cos(h), sh = Math.sin(h), cp = Math.cos(p), sp = Math.sin(p), cr = Math.cos(r), sr = Math.sin(r);
    B.rx = ch * cr - sh * sp * sr; B.ry = cp * sr; B.rz = sh * cr + ch * sp * sr;
    B.ux = -ch * sr - sh * sp * cr; B.uy = cp * cr; B.uz = -sh * sr + ch * sp * cr;
    B.fx = cp * sh; B.fy = sp; B.fz = -cp * ch; return B;
  };

  class MouseFlight {
    constructor() {
      this.on = false;            // mouse flight engaged (pointer locked, or the cursor fallback)
      this.locked = false; this.sens = 1; this.left = false; this.right = false; this.wheel = 0;
      this.h = 0; this.p = 0;     // the aim: heading, pitch (radians)
      this.dx = 0; this.dy = 0;   // what the hand did since SF.Steer last asked, right and up (radians): FREE flight has no heading and no climb
      this.lookX = 0; this.lookY = 0; this.lvx = 0; this.lvy = 0;      // right button: view offset (radians), goes home
      this.cx = 0; this.cy = 0;                          // cursor fallback: -1..1 from the window centre
      this.ax = 0; this.ay = 0; this.az = 0; this.B = {}; this.A = { x: 0, y: 0, z: -1 };
      this.MAX = 0.62;                                   // the aim never leads the nose by more than ~35 degrees
    }
    align(ship) { this.h = SF.rotToRad(ship.x_rot); this.p = clamp(wrapPi(SF.rotToRad(ship.y_rot)), -1.35, 1.35); this.ax = this.ay = this.az = 0; }
    engage(ship, locked) { this.on = true; this.locked = !!locked; this.left = this.right = false; if (ship) this.align(ship); }
    release() { this.on = this.locked = this.left = this.right = false; this.lookX = this.lookY = 0; }
    // relative motion in CSS pixels; invert: mouse up = nose down
    move(dx, dy, invert) {
      const k = 0.0019 * this.sens; dx = clamp(dx, -250, 250); dy = clamp(dy, -250, 250);
      if (this.right) { this.lookX = clamp(this.lookX + dx * k * 1.6, -2.7, 2.7); this.lookY = clamp(this.lookY - dy * k * 1.4, -1.0, 1.0); return; }
      this.dx += dx * k; this.dy += (invert ? dy : -dy) * k; this.h = wrapPi(this.h + dx * k / Math.max(0.35, Math.cos(this.p))); this.p = clamp(this.p + (invert ? dy : -dy) * k, -1.35, 1.35);
    }
    // saves up inputs the original's rounding would swallow: returns 0 or at least `min`
    pulse(key, want, min) {
      if (Math.abs(want) >= min) { this[key] = 0; return want; }
      const a = this[key] += want; if (Math.abs(a) < min) return 0; this[key] = 0; return a < 0 ? -min : min;
    }
    // no pointer lock, for SF.Steer: how far the cursor's place leads the nose
    cursor(flip) { const dz = (v) => Math.sign(v) * Math.pow(Math.max(0, Math.abs(v) - 0.04) / 0.96, 1.3), c = this.cur || (this.cur = { h: 0, p: 0 }); c.h = dz(clamp(this.cx, -1, 1)) * 0.55 * this.sens; c.p = -flip * dz(clamp(this.cy, -1, 1)) * 0.42 * this.sens; return c; }
    // no pointer lock: the cursor's offset from the centre leads the nose
    follow(ctrl, h, p) {
      if (this.locked || this.right) return;
      const dz = (v) => Math.sign(v) * Math.pow(Math.max(0, Math.abs(v) - 0.04) / 0.96, 1.3); this.h = h + dz(this.cx) * 0.55 * this.sens; this.p = clamp(p - (ctrl.invertPitch ? -1 : 1) * dz(this.cy) * 0.42 * this.sens, -1.35, 1.35);
    }
    // keep the aim on a leash
    leash(B) {
      const a = SF.aimVector(this.h, this.p, this.A);
      let f = a.x * B.fx + a.y * B.fy + a.z * B.fz, x = a.x * B.rx + a.y * B.ry + a.z * B.rz, y = a.x * B.ux + a.y * B.uy + a.z * B.uz;
      if (Math.atan2(Math.hypot(x, y), f) <= this.MAX) return { f, x, y };
      const l = Math.hypot(x, y) || 1, s = Math.sin(this.MAX) / l; f = Math.cos(this.MAX); x *= s; y *= s;
      const wx = B.fx * f + B.rx * x + B.ux * y, wy = B.fy * f + B.ry * x + B.uy * y, wz = B.fz * f + B.rz * x + B.uz * y; this.h = Math.atan2(wx, -wz); this.p = clamp(Math.asin(clamp(wy, -1, 1)), -1.35, 1.35);
      return { f, x, y };
    }
    // one 25 Hz tick, after SF.PlayerControls.update(input)
    update(ctrl, input, ship) {
      if (!this.on || ship.dead) { if (this.on) this.align(ship); return; }
      const k = (action) => SF.keyDown(action, input), h = SF.rotToRad(ship.x_rot), p = wrapPi(SF.rotToRad(ship.y_rot)), r = wrapPi(SF.rotToRad(ship.z_rot)), B = SF.shipBasis(h, p, r, this.B);
      if (this.left) ctrl.fire = ctrl.weapon;
      while (this.wheel > 0) { ctrl.selectWeapon = true; this.wheel = 0; }
      if (SF.steerOptions && SF.steerOptions.softMouse) return;       // SF.Steer has the aim, its leash and the cursor, at every moment
      const byHand = k('rollLeft') || k('rollRight');      // steering by hand takes the aim along
      if (k('pitchDown') || k('pitchUp')) { this.p = clamp(p, -1.35, 1.35); this.h = h; return; }
      this.follow(ctrl, h, p);
      const { f, x, y } = this.leash(B), a = SF.aimVector(this.h, this.p, this.A);
      // inputs for a turn of e radians this tick: ship_control turns by (control * (1 + c / 8) * t >> 11) / 4096 rad
      if (SF.controlOptions && SF.controlOptions.predictiveMouse) {
        const FO = SF.flightOptions || {}, agile = !!FO.agileTurn, fine = !!FO.fineControl;
        let t = agile ? (1024 - (ship.speed >> 3)) : (1024 - (ship.speed >> 2));
        const minTurn = agile ? 608 : 320;
        if (t < minTurn) t = minTurn;
        const c = SF.controlLevel(ship.perf.control, agile);
        const mult = (1 + c * 0.125) * (t / 2048);
        // Feed-forward compensate this tick's passive bank-to-turn heading sweep before solving local pitch/rudder
        const dHBank = -Math.sin(r) * Math.cos(p) * (4096 / (SF.ROT || 1048576)) * TAU;
        const B1 = SF.shipBasis(h + dHBank, p, r, this.B1 || (this.B1 = {}));
        const f1 = a.x * B1.fx + a.y * B1.fy + a.z * B1.fz;
        const x1 = a.x * B1.rx + a.y * B1.ry + a.z * B1.rz;
        const y1 = a.x * B1.ux + a.y * B1.uy + a.z * B1.uz;
        const ex1 = Math.atan2(x1, Math.max(1e-4, f1)), ey1 = Math.atan2(y1, Math.max(1e-4, f1));
        const kAim = fine ? 0.88 : 0.72;
        const wantY = (4096 * Math.tan(clamp(ey1 * kAim, -0.75, 0.75))) / mult;
        const wantZ = (-4096 * Math.tan(clamp(ex1 * kAim, -0.75, 0.75))) / mult;
        let cy, cz;
        if (fine) {
          cy = Math.abs(ey1) < 0.00025 ? 0 : wantY;
          cz = Math.abs(ex1) < 0.00025 ? 0 : wantZ;
          this.ay = this.az = 0;
        } else {
          const min = 0.0055 * (4096 / mult);
          cy = Math.abs(ey1) < 0.0018 ? 0 : this.pulse('ay', wantY, min);
          cz = Math.abs(ex1) < 0.0018 ? 0 : this.pulse('az', wantZ, min);
        }
        ctrl.y = clamp(Math.round(cy), -1024, 1024) * (ctrl.invertPitch ? -1 : 1);
        ctrl.z = clamp(Math.round(cz), -1024, 1024);
        if (!byHand) {
          const yaw = wrapPi(this.h - h) * Math.cos(p), bank = clamp(-yaw * 3.4, -1.05, 1.05), er = wrapPi(bank - r);
          const rg = ((SF.ROT || 1048576) / TAU) / (64 * mult);
          ctrl.x = Math.abs(er) < 0.001 ? 0 : clamp(Math.round(er * 0.68 * rg), -1024, 1024);
        }
        return;
      }
      let t = 1024 - (ship.speed >> 2); if (t < 320) t = 320;
      const gain = 4096 * 2048 / (t * (1 + ship.perf.control / 8)), min = 0.0066 * gain, ex = Math.atan2(x, f), ey = Math.atan2(y, f), soft = 0.30;
      let cy = this.pulse('ay', ey * soft * gain, min), cz = this.pulse('az', -ex * soft * gain, min);
      if (Math.abs(ey) < 0.0035) cy = 0; if (Math.abs(ex) < 0.0035) cz = 0;
      ctrl.y = clamp(Math.round(cy), -1024, 1024) * (ctrl.invertPitch ? -1 : 1); ctrl.z = clamp(Math.round(cz), -1024, 1024);
      if (!byHand) {                                     // bank into the turn, level when it is done
        const yaw = wrapPi(this.h - h) * Math.cos(p), bank = clamp(-yaw * 4.6, -1.2, 1.2), er = wrapPi(bank - r), rg = 2048 / (t * (1 + ship.perf.control / 8)) * (SF.ROT / TAU) / 64;
        ctrl.x = clamp(Math.round(er * 0.22 * rg), -1024, 1024);
      }
    }
    // per rendered frame: the look-around goes home when the right button is up, softly at both ends (critically damped, exact for any length of a frame)
    frame(dt) { if (this.right) { this.lvx = this.lvy = 0; return; } const k = 8.5, e = Math.exp(-dt * k), a = this.lvx + k * this.lookX, b = this.lvy + k * this.lookY; this.lookX = (this.lookX + a * dt) * e; this.lvx = (this.lvx - k * a * dt) * e; this.lookY = (this.lookY + b * dt) * e; this.lvy = (this.lvy - k * b * dt) * e; if (Math.abs(this.lookX) + Math.abs(this.lookY) + Math.abs(this.lvx) + Math.abs(this.lvy) < 1e-4) this.lookX = this.lookY = this.lvx = this.lvy = 0; }
  }
  SF.MouseFlight = MouseFlight;

  // Standard-mapping gamepad, polled every tick: left stick fly (pull back = climb), RT thrust, LT brake, A / RB fire,
  // X laser, B ECM, Y next weapon, right stick look, LB camera, View (back) map, Menu (start) game menu: SF.PAD_BUTTONS.
  // state.camera / map / pause are true on the tick of the press; state.mute = true (the page sets it when a menu closes)
  // makes every button that is still held count only after it was let go.
  // Fingers on the glass are a pad too (sf_touch.js): the same axes and buttons, and while they are used it is the one that flies. take: a tick reads it
  const pads = (take) => { const t = SF.touch ? SF.touch.pad(take) : null; if (t) return t; const nav = root.navigator, list = nav && nav.getGamepads ? nav.getGamepads() : null; if (list) for (const q of list) if (q && q.connected && q.mapping === 'standard') return q; return null; };
  SF.stickCurve = () => (SF.controlOptions && SF.controlOptions.proStickPad ? [0.07, 1.35] : [0.12, 1.6]);      // the dead zone of a gamepad's stick and how its way is bent
  const axis = (g, i) => { const [dz, c] = SF.stickCurve(), v = g.axes[i] || 0; return Math.abs(v) < dz ? 0 : Math.sign(v) * Math.pow((Math.abs(v) - dz) / (1 - dz), c); };
  // where the sticks are at this moment, for the smooth steering between two ticks (sf_steer.js). It touches nothing else
  SF.peekSticks = function (state) { const g = pads(); if (!g) return false; state.sx = axis(g, 0); state.sy = axis(g, 1); state.lookX = axis(g, 2) * 2.4; state.lookY = -axis(g, 3) * 0.9; return true; };
  SF.pollGamepad = function (ctrl, state) {
    state.stick = state.camera = state.map = state.pause = false; if (state.hits) state.hits.length = 0; state.held = {};
    const g = pads(true); if (!g) { state.x = state.y = state.was = null; state.sx = state.sy = 0; return false; }
    const P = SF.PAD_BUTTONS, val = (i) => (g.buttons[i] ? g.buttons[i].value : 0);
    if (g.glass) state.mute = null;                              // (every finger was dropped when the page changed; the lever is meant to stay)
    if (state.mute === true) state.mute = g.buttons.map((q, i) => val(i) > 0.3);
    if (state.mute) { state.mute = state.mute.map((m, i) => m && val(i) > 0.3); if (!state.mute.some((m) => m)) state.mute = null; }
    const pro = !!(SF.controlOptions && SF.controlOptions.proStickPad);
    const ax = (i) => axis(g, i), b = (id) => { let v = 0; for (const i of P[id]) if (!state.mute || !state.mute[i]) v = Math.max(v, val(i)); return v; };
    const x = ax(0), y = ax(1);
    state.stick = !!(x || y); state.sx = x; state.sy = y;      // a deflected stick flies: the auto-level keeps off
    if (SF.steerOptions && SF.steerOptions.smoothSteer) {        // SF.Steer reads the stick itself
      state.x = state.y = null;
    } else if (pro) {
      // the ramp runs on the stick's own values: ctrl.update has already moved ctrl.x / y towards the keys this tick (to
      // 0 with none held), and stepping from there would hold a full stick at one step. A centred stick writes nothing,
      // so an idle pad leaves the keys and the mouse alone and ctrl.update centres what the stick left
      const ramp = (key, axis, want) => {
        if (!axis) { state[key] = null; return; }
        const from = state[key] != null ? state[key] : ctrl[key];
        ctrl[key] = state[key] = clamp(from + clamp(want - from, -160, 160), -1024, 1024);
      };
      ramp('x', x, Math.round(-x * 1024)); ramp('y', y, Math.round(y * 1024));
    } else {
      if (x) ctrl.x = Math.round(-x * 1024); if (y) ctrl.y = Math.round(y * 1024);
    }
    if (b('thrust') > 0.05) ctrl.thrust = Math.max(ctrl.thrust, Math.round(b('thrust') * 1024));
    if (b('brake') > 0.3) ctrl.brake = true;
    if (b('ecm') > 0.5) ctrl.fire = 7; else if (b('fire') > 0.5) ctrl.fire = ctrl.weapon; else if (b('laser') > 0.5) ctrl.fire = 0;
    const next = b('nextWeapon') > 0.5; if (next && !state.next) ctrl.selectWeapon = true; state.next = next;
    const was = state.was || {}; state.was = {};
    for (const id of ['map', 'pause']) { const on = b(id) > 0.5; state[id] = on && !was[id]; state.was[id] = on; }
    state.hits = state.hits || []; state.hits.length = 0; state.held = state.held || {};      // the buttons of the parts of the page: pressed this tick, and held
    // the camera button: a tap changes the camera when it is let go, held for a quarter of a second it looks behind
    { const on = b('camera') > 0.5, n = state.camT || 0; state.camera = !on && n > 0 && n < 7; state.camT = on ? n + 1 : 0; state.held.rearView = state.camT >= 7 || !!g.behind; }
    for (const id of ['cycleTarget', 'eyes', 'orderMine', 'orderRegroup', 'orderMe', 'orderAttack']) { const on = b(id) > 0.5; if (on && !was[id]) state.hits.push(id); state.was[id] = state.held[id] = on; }
    state.lookX = ax(2) * 2.4; state.lookY = -ax(3) * 0.9; return true;
  };
})(typeof window !== 'undefined' ? window : globalThis);
