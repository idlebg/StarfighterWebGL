// sf_assist.js — optional input-shaping wings auto-level assist.
// Inspired by roll auto-level in antigravity/src/ship.js (// from antigravity/src/ship.js),
// adapted strictly as an input-only layer: reads `ship.z_rot` read-only, writes ONLY `ctrl.x`
// (roll) when roll keys are idle, never touches pitch/thrust/mouse aim or terrain, and never
// mutates simulation state or draws `SF.rng` (CONTRACTS C23, C33).
(function (root) {
  'use strict';
  const SF = root.SF = root.SF || {};
  SF.assistOptions = Object.assign({
    autoLevel: false,
  }, SF.assistOptions);

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrapPi = (a) => a - TAU * Math.floor((a + Math.PI) / TAU);

  class FlightAssist {
    constructor() { this.x = null; }                       // the roll input this layer gave last tick (null: it was off)
    update(ctrl, input, ship, world, opts) {
      const last = this.x; this.x = null;
      const AO = SF.assistOptions;
      if (!AO || !AO.autoLevel || (SF.steerOptions && SF.steerOptions.smoothSteer)) return;      // (the smooth steering levels by itself)
      if (!ship || ship.dead || ship.shields <= 0) return;
      if (opts && opts.docking) return;
      if (opts && opts.mouse && opts.mouse.on) return;
      if (opts && opts.pad && opts.pad.stick) return;      // the gamepad's stick is flying

      const k = (code) => !!(input && typeof input.isDown === 'function' && input.isDown(code));
      const rollHeld = k('ArrowLeft') || k('ArrowRight') || k('KeyA') || k('KeyD');
      if (rollHeld) return;

      // towards the input that levels the wings, at most 160 a tick (the original's pro_stick slew). It steps from its
      // own last value, because ctrl.update pulls ctrl.x back to 0 in between: the roll then settles without a ripple
      const rollRad = wrapPi(SF.rotToRad(ship.z_rot));
      const want = Math.abs(rollRad) > 0.003 ? clamp(Math.round(-rollRad * 780), -460, 460) : 0;
      const from = last != null ? last : ctrl.x;
      ctrl.x = this.x = clamp(from + clamp(want - from, -160, 160), -1024, 1024);
    }
  }

  SF.FlightAssist = FlightAssist;
})(typeof window !== 'undefined' ? window : globalThis);
