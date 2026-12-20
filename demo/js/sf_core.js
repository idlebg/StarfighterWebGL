// sf_core.js — SF namespace, constants, wrap helpers, original RNG port, fixed 25 Hz tick loop, input.
// Classic script (no modules) so the demo runs from file://. Also loadable in node via vm (tests/).
(function (root) {
  'use strict';
  const SF = root.SF = root.SF || {};

  // ---- World constants (from the original; see docs/01-world-and-maps.md) ----
  SF.MAP = 256;          // height / sprite grid size (cells), wraps with & 255
  SF.OMAP = 128;         // object grid size; 1 object cell = 2x2 height cells
  SF.FLOOR = 17;         // floor / sea surface height
  SF.MAX_SLOPE = 16;     // max height step between neighbours (dent_ground)
  SF.STEPS_PER_CELL = 8; // 1 height step = 1/8 cell (world z = (h-17) << 21, cell = 1 << 24)

  // ---- Simulation clock: game logic runs at 25 Hz "original frames" ----
  SF.TICK_HZ = 25;
  SF.TICK_MS = 1000 / SF.TICK_HZ;

  // ---- Scene scale ----
  SF.CELL = 8;           // invented: three.js units per height cell. 8 = 1 unit per height step = Antigravity units (docs/ANTIGRAVITY_ANALYSIS.md)

  // ---- Wrap helpers (positions are float height-cell units, 0..256) ----
  SF.wrap = function (v) { return ((v % 256) + 256) % 256; };
  SF.wrapObj = function (v) { return ((v % 128) + 128) % 128; };
  // shortest signed delta across the seam, result in [-128, 128)
  SF.wrapDelta = function (d) { return d - 256 * Math.floor((d + 128) / 256); };
  // height step -> vertical cells (0 at floor)
  SF.heightToCells = function (h) { return (h - SF.FLOOR) / SF.STEPS_PER_CELL; };
  // value v (wrapping coordinate) placed next to ref, so things near the seam render beside the camera
  SF.unwrapNear = function (v, ref) { return ref + SF.wrapDelta(v - ref); };
  // float cells <-> the original's unsigned 32-bit fixed point (1 << 24 per cell, wraps like x_pos does).
  // Ship/laser positions are dyadic (integer velocities / 2^24), so this is exact for them.
  SF.P24 = 16777216;
  SF.toFixed24 = function (v) { return Math.floor(SF.wrap(v) * 16777216) >>> 0; };
  SF.fromFixed24 = function (p) { return (p >>> 0) / 16777216; };
  // invented: the player's "ship_stack pointer" as an owner ref. The original compares owner refs with poly_map
  // indices (< 16384) to tell ground guns from ships, so any value > 16384 behaves like a ship.
  SF.PLAYER_REF = 1 << 20;
  // true until the first game of the page is built: zeroed globals that only power-on sets (sf_crystals.js)
  SF.powerOn = true;

  // ---- Map -> three.js axes ----
  // The original world is right-handed: x east, y north, z up (Ship_Control.c: heading 0 flies to -y;
  // Draw_Frame.c puts the camera at heading + 180 deg, so facing -y the +x side is on the LEFT).
  // Proper rotation into three.js (Y up): X = -x, Y = z, Z = y. Heading 0 (-y) is three's default -Z forward,
  // and game heading h (clockwise from above) is three yaw -h. Seen from above with north up, the map is the
  // preview PNG (row 0 = y 0 at the top) mirrored top-to-bottom.
  SF.sx = function (x) { return -x * SF.CELL; };       // map x (cells)        -> scene X
  SF.sy = function (z) { return z * SF.CELL; };        // cells above floor    -> scene Y
  SF.sz = function (y) { return y * SF.CELL; };        // map y (cells)        -> scene Z
  SF.lerp = function (a, b, t) { return a + (b - a) * t; };
  SF.clamp = function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };

  // ---- RNG: port of arm_random / arm_randomvalue (SF_ARMUtils.s) ----
  // Seeds default to 1023,1023 (arm_randominit). Step:
  //   r0 = s1 ^ ROR(s2, s2)   ; register-specified ROR uses the low byte; rotate by bits 4..0
  //   r1 = s2 + r0
  //   s1 = r0, s2 = r1, return r0 ^ r1
  function ror32(v, n) {
    n &= 31;
    return n === 0 ? v >>> 0 : ((v >>> n) | (v << (32 - n))) >>> 0;
  }
  class Random {
    constructor() { this.init(); }
    init() { this.s1 = 1023; this.s2 = 1023; }            // arm_randominit
    seed(a, b) { this.s1 = a >>> 0; this.s2 = (b === undefined ? a : b) >>> 0; }
    next() {                                                // arm_random -> uint32
      const r0 = (this.s1 ^ ror32(this.s2, this.s2)) >>> 0;
      const r1 = (this.s2 + r0) >>> 0;
      this.s1 = r0; this.s2 = r1;
      return (r0 ^ r1) >>> 0;
    }
    // arm_randomvalue(limit): 0..limit inclusive, built bit by bit from bits 15..0 (limit <= 65535)
    value(limit) {
      const r2 = this.next();
      let r0 = 0;
      for (let bit = 1 << 15; bit; bit >>>= 1) {
        if (r2 & bit) { r0 += bit; if (r0 > limit) r0 -= bit; }
      }
      return r0;
    }
    // invented: float helper for visual-only randomness (never used in ported logic)
    float() { return this.next() / 4294967296; }
  }
  SF.Random = Random;
  SF.rng = new Random();       // game-logic RNG (deterministic, like the original)
  SF.fxRng = new Random();     // invented: separate stream for cosmetic effects

  // ---- Smoke_Control.c: the smoke list as far as the game rng is concerned. Smoke itself is cosmetic in the demo
  // (SF.fx), but the original draws each smoke's lifetime / colour from arm_random BEFORE it takes a list slot,
  // and mushroom clouds keep emitting MUSHROOM_SMOKE (1 draw each) from smoke_update. How many they emit depends on
  // the list: 128 items = 127 usable (end marker); when it is full, add_smoke reuses the live smoke with the lowest
  // counter (the first one found), which can cut a mushroom cloud short. So this keeps a counter-only model:
  // { type, counter } per slot, list order, mc_smoke_mover (counter - 1), delete at <= 0.
  // Draw counts per type (add_smoke switch): the counter draw comes first, then the colour draw.
  SF.SMOKE = {
    SMALL_THRUSTER: 1, EXPLOSION: 2, BIG_MUSHROOM_CLOUD: 0, SMALL_MUSHROOM_CLOUD: 0, MUSHROOM: 1, MISSILE: 1,
    BIG_THRUSTER: 2, BIG_DAMAGE: 1, WING_POD: 1, LASER_HIT: 0, MEDIUM_MUSHROOM_CLOUD: 0, BLACK_EXPLOSION: 1,
    SMALL_EXPLOSION: 2, BIG_EXPLOSION: 2, SMALL_DAMAGE: 1, SECTION: 2, SECTION2: 1, SECTION3: 2, SECTION4: 1,
  };
  const SMOKE_COUNTER = {   // [base, mask] of the counter draw; null = fixed counter (value)
    SMALL_THRUSTER: [8, 3], EXPLOSION: [8, 7], MUSHROOM: [16, 7], MISSILE: [4, 3], BIG_THRUSTER: [8, 3],
    BIG_DAMAGE: [8, 3], WING_POD: [4, 3], BLACK_EXPLOSION: [8, 7], SMALL_EXPLOSION: [8, 7], BIG_EXPLOSION: [8, 7],
    SMALL_DAMAGE: [8, 3], SECTION: [4, 3], SECTION2: [4, 3], SECTION3: [6, 3], SECTION4: [6, 3],
  };
  // fixed counters: BIG/SMALL mushroom clouds 8, LASER_HIT 7. MEDIUM_MUSHROOM_CLOUD has no case in add_smoke, so
  // its counter is whatever was on the stack: invented 8 (it is not a mushroom in smoke_update either).
  const SMOKE_FIXED = { BIG_MUSHROOM_CLOUD: 8, SMALL_MUSHROOM_CLOUD: 8, LASER_HIT: 7, MEDIUM_MUSHROOM_CLOUD: 8 };
  const SMOKE_SLOTS = 127;
  SF.smokeList = [];
  SF.smokeReset = function () { SF.smokeList.length = 0; };
  SF.addSmoke = function (type) {
    const n = SF.SMOKE[type] || 0, cd = SMOKE_COUNTER[type];
    let counter = SMOKE_FIXED[type] !== undefined ? SMOKE_FIXED[type] : 8;
    for (let i = 0; i < n; i++) { const r = SF.rng.next(); if (i === 0 && cd) counter = cd[0] + (r & cd[1]); }
    const L = SF.smokeList;
    let live = 0; for (const e of L) if (!e.dead) live++;
    if (live < SMOKE_SLOTS) { L.push({ type, counter, dead: false }); return; }
    let best = 1 << 20, hit = null;                     // full: reuse the first live smoke with the lowest counter
    for (const e of L) if (!e.dead && e.counter < best) { best = e.counter; hit = e; }
    if (hit) { hit.type = type; hit.counter = counter; }
  };
  // smoke_update + update_mushroom, once per frame right after the input (Update_Frame.c order). Smokes added
  // during the pass are appended and visited in the same pass. update_mushroom re-reads the cloud's counter and
  // type every iteration (they change if the cloud's own slot gets reused).
  SF.smokeTick = function () {
    const L = SF.smokeList;
    for (let i = 0; i < L.length; i++) {
      const s = L[i];
      if (s.dead) continue;
      s.counter -= 1;                                   // mc_smoke_mover
      if (s.type === 'BIG_MUSHROOM_CLOUD' || s.type === 'SMALL_MUSHROOM_CLOUD') {
        for (let loop2 = (7 - s.counter) << 1; loop2 <= ((7 - s.counter) << 1) + 1; loop2++) {
          let n = loop2 < 8 ? 2 : 8;
          if (s.type === 'SMALL_MUSHROOM_CLOUD') n >>= 1;
          for (let k = 0; k <= n; k++) SF.addSmoke('MUSHROOM');
        }
      }
      if (s.counter <= 0) s.dead = true;
    }
    let w = 0; for (let i = 0; i < L.length; i++) if (!L[i].dead) L[w++] = L[i]; L.length = w;
  };

  // ---- base64 -> Uint8Array (browser atob, node Buffer) ----
  SF.decodeB64 = function (s) {
    if (typeof atob === 'function') {
      const bin = atob(s), out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(s, 'base64'));
  };

  // ---- Fixed-tick loop with render interpolation ----
  // tick(): advances game logic by one 25 Hz frame.  render(alpha, frameMs): alpha in [0,1) between
  // the previous and current tick states.
  class Loop {
    constructor(tick, render) {
      this.tick = tick; this.render = render;
      this.acc = 0; this.last = 0; this.running = false; this.ticks = 0;
      this.maxCatchUp = 8;     // invented: drop time instead of spiralling after a stall
      this.fps = 0; this._fpsT = 0; this._fpsN = 0;
      this._frame = this._frame.bind(this);
    }
    start() {
      if (this.running) return;
      this.running = true; this.last = performance.now(); this.acc = 0;
      requestAnimationFrame(this._frame);
    }
    stop() { this.running = false; }
    _frame(now) {
      if (!this.running) return;
      requestAnimationFrame(this._frame);        // schedule first: an exception below must not stop the loop
      let dt = now - this.last; this.last = now;
      if (dt > 250) dt = 250;
      this.acc += dt;
      let n = 0;
      while (this.acc >= SF.TICK_MS && n < this.maxCatchUp) {
        this.tick(); this.ticks++; this.acc -= SF.TICK_MS; n++;
      }
      if (n === this.maxCatchUp) this.acc = 0;
      this._fpsN++; this._fpsT += dt;
      if (this._fpsT >= 500) { this.fps = this._fpsN * 1000 / this._fpsT; this._fpsN = 0; this._fpsT = 0; }
      this.render(this.acc / SF.TICK_MS, dt);
    }
  }
  SF.Loop = Loop;

  // ---- Input: held keys + per-tick edge presses ----
  class Input {
    constructor(target) {
      this.down = new Set(); this.pressedQ = new Set(); this.pressed = new Set(); this.held = new Set();
      this.mouseDX = 0; this.mouseDY = 0;
      if (!target) return;
      target.addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) return;
        if (!this.down.has(e.code)) this.pressedQ.add(e.code);
        this.down.add(e.code);
        if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      });
      target.addEventListener('keyup', (e) => { this.down.delete(e.code); this.held.delete(e.code); });
      target.addEventListener('blur', () => { this.down.clear(); this.held.clear(); });
    }
    // call once per tick before game logic: moves queued presses into `pressed`
    beginTick() { this.pressed = this.pressedQ; this.pressedQ = new Set(); }
    isDown(code) { return this.down.has(code) && !this.held.has(code); }
    // invented (front end): forget what is held now; a key still down counts again after it was released once
    release(codes) { for (const c of codes || this.down) this.held.add(c); this.pressedQ.clear(); this.pressed.clear(); }
    wasPressed(code) { return this.pressed.has(code); }
    takeMouse() { const d = [this.mouseDX, this.mouseDY]; this.mouseDX = 0; this.mouseDY = 0; return d; }
  }
  SF.Input = Input;
})(typeof window !== 'undefined' ? window : globalThis);
