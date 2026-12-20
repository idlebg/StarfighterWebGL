// sf_controls.js — mouse flight and gamepad (invented: the original is played with the 3DO pad). Both only write the
// inputs a pad writes (SF.PlayerControls x / y / z / thrust / fire); ship_control itself is untouched, so the flight
// model, its turn rates and its rounding are the original's.
//
// Mouse flight: the mouse moves an AIM point (a direction in the world, drawn as a ring); every 25 Hz tick an autopilot
// steers the nose to it with pitch and rudder and banks into the turn. Hold the mouse still and the ship flies straight.
//   left button  fire the selected weapon        right button  look around while flying
//   wheel        next weapon                     W / S  thrust / brake    A / D  roll by hand
// ship_control rounds turns to 1/1024 of a circle a frame, so weak inputs do nothing: `pulse` saves them up and sends
// them as one input that counts (the rendered pose is a spline, the pulses are not visible).
(function (root) {
  'use strict';
  const SF = root.SF, TAU = Math.PI * 2, wrapPi = (a) => a - TAU * Math.floor((a + Math.PI) / TAU), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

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
      this.lookX = 0; this.lookY = 0;                   // right button: view offset (radians), springs back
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
      this.h = wrapPi(this.h + dx * k / Math.max(0.35, Math.cos(this.p))); this.p = clamp(this.p + (invert ? dy : -dy) * k, -1.35, 1.35);
    }
    // saves up inputs the original's rounding would swallow: returns 0 or at least `min`
    pulse(key, want, min) {
      if (Math.abs(want) >= min) { this[key] = 0; return want; }
      const a = this[key] += want; if (Math.abs(a) < min) return 0; this[key] = 0; return a < 0 ? -min : min;
    }
    // one 25 Hz tick, after SF.PlayerControls.update(input)
    update(ctrl, input, ship) {
      if (!this.on || ship.dead) { if (this.on) this.align(ship); return; }
      const k = (c) => input.isDown(c), h = SF.rotToRad(ship.x_rot), p = wrapPi(SF.rotToRad(ship.y_rot)), r = wrapPi(SF.rotToRad(ship.z_rot)), B = SF.shipBasis(h, p, r, this.B);
      // keyboard: W / S are thrust and brake here (arrows still pitch and bank); steering by hand takes the aim along
      if (k('KeyW')) { ctrl.thrust = Math.min(1024, ctrl.thrust + (k('ShiftLeft') || ctrl.thrustLock ? 0 : 640)); }
      if (k('KeyS')) ctrl.brake = true;
      if (this.left) ctrl.fire = ctrl.weapon;
      while (this.wheel > 0) { ctrl.selectWeapon = true; this.wheel = 0; }
      if (k('ArrowUp') || k('ArrowDown')) { this.p = clamp(p, -1.35, 1.35); this.h = h; return; }
      if (!this.locked && !this.right) {                 // no pointer lock: the cursor's offset from the centre leads the nose
        const dz = (v) => Math.sign(v) * Math.pow(Math.max(0, Math.abs(v) - 0.04) / 0.96, 1.3); this.h = h + dz(this.cx) * 0.55 * this.sens; this.p = clamp(p - (ctrl.invertPitch ? -1 : 1) * dz(this.cy) * 0.42 * this.sens, -1.35, 1.35);
      }
      const a = SF.aimVector(this.h, this.p, this.A);
      let f = a.x * B.fx + a.y * B.fy + a.z * B.fz, x = a.x * B.rx + a.y * B.ry + a.z * B.rz, y = a.x * B.ux + a.y * B.uy + a.z * B.uz;
      const off = Math.atan2(Math.hypot(x, y), f);
      if (off > this.MAX) {                              // keep the aim on a leash
        const l = Math.hypot(x, y) || 1, s = Math.sin(this.MAX) / l; f = Math.cos(this.MAX); x *= s; y *= s;
        const wx = B.fx * f + B.rx * x + B.ux * y, wy = B.fy * f + B.ry * x + B.uy * y, wz = B.fz * f + B.rz * x + B.uz * y; this.h = Math.atan2(wx, -wz); this.p = clamp(Math.asin(clamp(wy, -1, 1)), -1.35, 1.35);
      }
      // inputs for a turn of e radians this tick: ship_control turns by (control * (1 + c / 8) * t >> 11) / 4096 rad
      let t = 1024 - (ship.speed >> 2); if (t < 320) t = 320;
      const gain = 4096 * 2048 / (t * (1 + ship.perf.control / 8)), min = 0.0066 * gain, ex = Math.atan2(x, f), ey = Math.atan2(y, f), soft = 0.30;
      let cy = this.pulse('ay', ey * soft * gain, min), cz = this.pulse('az', -ex * soft * gain, min);
      if (Math.abs(ey) < 0.0035) cy = 0; if (Math.abs(ex) < 0.0035) cz = 0;
      ctrl.y = clamp(Math.round(cy), -1024, 1024) * (ctrl.invertPitch ? -1 : 1); ctrl.z = clamp(Math.round(cz), -1024, 1024);
      if (!k('KeyA') && !k('KeyD') && !k('ArrowLeft') && !k('ArrowRight')) {       // bank into the turn, level when it is done
        const yaw = wrapPi(this.h - h) * Math.cos(p), bank = clamp(-yaw * 4.6, -1.2, 1.2), er = wrapPi(bank - r), rg = 2048 / (t * (1 + ship.perf.control / 8)) * (SF.ROT / TAU) / 64;
        ctrl.x = clamp(Math.round(er * 0.22 * rg), -1024, 1024);
      }
    }
    // per rendered frame: the look-around springs back when the right button is up
    frame(dt) { if (!this.right) { const k = Math.exp(-dt * 7); this.lookX *= k; this.lookY *= k; } }
  }
  SF.MouseFlight = MouseFlight;

  // Standard-mapping gamepad, polled every tick: left stick fly (pull back = climb), RT thrust, LT brake, A / RB fire,
  // X laser, B ECM, Y next weapon, right stick look
  SF.pollGamepad = function (ctrl, state) {
    const nav = root.navigator, list = nav && nav.getGamepads ? nav.getGamepads() : null; if (!list) return false;
    let g = null; for (const q of list) if (q && q.connected && q.mapping === 'standard') { g = q; break; } if (!g) return false;
    const ax = (i) => { const v = g.axes[i] || 0; return Math.abs(v) < 0.12 ? 0 : Math.sign(v) * Math.pow((Math.abs(v) - 0.12) / 0.88, 1.6); }, b = (i) => (g.buttons[i] ? g.buttons[i].value : 0);
    const x = ax(0), y = ax(1); if (x) ctrl.x = Math.round(-x * 1024); if (y) ctrl.y = Math.round(y * 1024);
    if (b(7) > 0.05) ctrl.thrust = Math.max(ctrl.thrust, Math.round(b(7) * 1024)); if (b(6) > 0.3) ctrl.brake = true;
    if (b(1) > 0.5) ctrl.fire = 7; else if (b(0) > 0.5 || b(5) > 0.5) ctrl.fire = ctrl.weapon; else if (b(2) > 0.5) ctrl.fire = 0;
    const next = b(3) > 0.5; if (next && !state.next) ctrl.selectWeapon = true; state.next = next;
    state.lookX = ax(2) * 2.4; state.lookY = -ax(3) * 0.9; return true;
  };
})(typeof window !== 'undefined' ? window : globalThis);
