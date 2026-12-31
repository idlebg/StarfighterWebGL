// sf_blasts.js — the recipes of the effects: explosions in four sizes, each with its own timing, that fit the world they happen in; dust,
// embers, standing smoke, fires on wrecks, rubble, splashes, sparks. They fill the pools of sf_fx.js (methods of SF.FX). invented look,
// view only: Math.random, nothing here writes the simulation. Started from the recipes of antigravity/src/particles.js.
(function (root) {
  'use strict';
  const SF = root.SF, P = SF.FX.prototype, T = SF.FX.TYPE, M = SF.MARK, rnd = Math.random, spread = (k) => (Math.random() - 0.5) * 2 * k, TAU = Math.PI * 2;

  // how things burn on each world. ramp: the colours of fire (dark, middle, hot); smoke; dust: the ground thrown up; spark; light: what a fire
  // throws on things; air 0: no air to carry smoke (hard flash, straight sparks, gas that thins out); steam: ice that boils off
  const EARTH = { ramp: [[1.0, 0.09, 0.006], [4.6, 1.35, 0.10], [9.0, 6.0, 1.9]], smoke: [0.108, 0.094, 0.090], dust: [0.27, 0.20, 0.14], spark: [9.0, 3.6, 0.8], light: [1.0, 0.46, 0.13], flash: [1.0, 0.80, 0.52], water: [0.52, 0.58, 0.64], air: 1, steam: 0 };
  const world = (o) => Object.assign({}, EARTH, o), DEATH = world({ ramp: [[0.9, 0.10, 0.02], [4.8, 1.9, 0.45], [9.0, 8.0, 6.0]], smoke: [0.075, 0.078, 0.090], dust: [0.17, 0.18, 0.20], spark: [9.0, 6.6, 3.8], light: [1.0, 0.70, 0.42], flash: [0.95, 0.95, 1.0], air: 0 });
  const WORLDS = { EARTH, EARTH2: EARTH, DEATH, SPACE: DEATH, WARRIOR: world({ dust: [0.33, 0.18, 0.115], smoke: [0.115, 0.086, 0.078] }),
    CHEMICAL: world({ ramp: [[0.10, 0.42, 0.010], [1.05, 3.3, 0.12], [6.2, 8.8, 2.0]], smoke: [0.098, 0.108, 0.052], dust: [0.36, 0.29, 0.11], spark: [3.6, 9.0, 1.2], light: [0.42, 1.0, 0.14], flash: [0.75, 1.0, 0.45], water: [0.46, 0.50, 0.24] }),
    ICE: world({ dust: [0.72, 0.79, 0.90], smoke: [0.13, 0.135, 0.155], water: [0.60, 0.68, 0.76], steam: 1 }),
    PLASTIC: world({ ramp: [[1.2, 0.06, 0.12], [5.0, 1.5, 0.35], [9.0, 7.0, 3.2]], smoke: [0.17, 0.155, 0.18], dust: [0.10, 0.26, 0.15], chips: [[6, 0.5, 0.4], [0.5, 1.8, 7], [7, 4.6, 0.4], [0.5, 6, 1.6]] }) };
  SF.FX.EARTH = EARTH;
  P.world = function () { const W = WORLDS[(SF.gfx.look || {}).graphics] || EARTH; if (W !== this._world) { this._world = W; W.ramp.forEach((c, i) => this.ramp.value[i].fromArray(c)); } return W; };
  // what the ground is made of at a place: the dust it gives, or null over water
  P.soil = function (x, z) {
    const W = this.world(), K = SF.CELLKIND, F = SF.gfx.fields, C = SF.CELL, k = F && F.kinds ? F.kinds[((Math.round(z / C) & 255) << 8) | (Math.round(-x / C) & 255)] : K.GRASS;
    return k === K.SEA ? null : k === K.PAD ? (W.air ? [0.21, 0.20, 0.19] : W.dust) : k === K.COAST ? [0.42, 0.34, 0.22] : k === K.ROCK && !W.steam ? [W.dust[0] * 0.55 + 0.09, W.dust[1] * 0.55 + 0.08, W.dust[2] * 0.55 + 0.07] : W.dust;
  };
  P.far = function (x, y, z) { return Math.hypot(this.near(x - this.cx), y - this.cy, this.near(z - this.cz)); };

  // a blast. scale: about 0.2 a hit on a ship, 0.6 a fighter, 1 a building, 2 the mega bomb, 3.2 a cruiser. o: { dir: [x,y,z] it is thrown along }
  P.spawnExplosion = function (x, y, z, scale = 1, withDebris = true, o) {
    const W = this.world(), s = scale, cls = s < 0.45 ? 0 : s < 0.9 ? 1 : s < 1.7 ? 2 : 3, D = this.far(x, y, z), q = (D > 700 ? 0.35 : D > 320 ? 0.65 : 1) * (this.fire ? 1 : 0.55), n = (k) => Math.max(1, Math.round(k * q));
    const g = this.ground(x, z), sea = !this.space && g < SF.WATER_Y, floor = Math.max(g, SF.WATER_Y), low = !this.space && y - floor < 9 * s + 2, soil = low ? this.soil(x, z) : null, tau = 0.26 + 0.46 * s, air = W.air, dir = o && o.dir, grp = this.group(), dust = this.group(), thin = air ? null : W.smoke.map((v) => v * 0.35);
    const close = Math.min(1, Math.max(0.16, D / (80 * s + 1))), k = close * (this.calm() ? 0.35 : 1);                              // a burst in the pilot's face must not white out the frame
    // the flash, and the two lights it throws: a hard white one, then the fire's own
    this.add(x, y + 1.2 * s, z, { s0: 27 * s, s1: 11 * s, life: 0.07 + 0.03 * s, c: W.flash.map((v) => 6.5 * k * v), type: T.STAR });
    this.add(x, y + 2 * s, z, { s0: 58 * s, s1: 34 * s, life: 0.16 + 0.10 * s, c: W.light.map((v) => 2.3 * k * v), type: T.GLOW });
    this.spawnFlashLight(x, y + 5 + 9 * s, z, 60 + 110 * Math.min(2.4, s), W.flash[0], W.flash[1], W.flash[2], 2.0 * close, 0.05 + 0.02 * s);      // (they hang above the fire: what is near gets warm light, the ground below does not go white)
    this.spawnFlashLight(x, y + 5 + 10 * s, z, 46 + 92 * Math.min(2.6, s), W.light[0], W.light[1], W.light[2], 1.25 * close, tau * 2.2, 6 * s);
    if (s > 0.28 && air) this.waves.push({ x, y: y + 3 * s, z, t: 0, life: 0.40 + 0.16 * s, size: 60 * s, k: 0.020 });
    // the fireball: puffs thrown out and stopped by the air; the big ones come in several bursts
    const ball = (bx, by, bz, m, kk) => {
      for (let i = 0; i < m; i++) {
        const a = rnd() * TAU, e = low ? rnd() * 1.35 : Math.asin(spread(1)), c = Math.cos(e), drag = air ? 2.5 / Math.sqrt(tau) : 0.9, sp = (2.5 + rnd() * 8.5) * s * kk * (air ? drag : 1.6 / tau), hot = 1.0 + rnd() * 0.22;
        this.add(bx + Math.cos(a) * c * 1.6 * s * kk, by + Math.sin(e) * 1.6 * s * kk + s, bz + Math.sin(a) * c * 1.6 * s * kk, { v: [Math.cos(a) * c * sp + (dir ? dir[0] : 0), Math.sin(e) * sp + (dir ? dir[1] : 0), Math.sin(a) * c * sp + (dir ? dir[2] : 0)],
          s0: 6.5 * s * kk, s1: (16 + rnd() * 9) * s * kk, life: tau * (air ? 2.0 + rnd() * 1.8 : 0.8 + rnd() * 0.45), c: air ? W.smoke : thin, a: air ? 0.96 : 0.90, grav: air ? -7 * s : 0, drag, heat: hot, cool: tau * (air ? 0.75 + rnd() * 0.85 : 0.75 + rnd() * 0.45), grp });
      }
    };
    const gas = this.letLoose(x, y, z, s, low, floor, dir, D), N = [6, 12, 18, 26][cls]; if (!gas) ball(x, y, z, n(cls > 1 ? N * 0.55 : N), 1);
    // LOW has few puffs: a large one in the middle holds them together, or one sees four balls and not one blast
    if (!this.fire && cls > 0) this.add(x, y + 2.5 * s, z, { v: [dir ? dir[0] : 0, (air ? 7 : 0) * s + (dir ? dir[1] : 0), dir ? dir[2] : 0], s0: 9 * s, s1: 33 * s, life: tau * (air ? 2.9 : 1.0), c: air ? W.smoke : thin, a: 0.96, grav: air ? -5 * s : 0, drag: air ? 1.6 : 0.6, heat: 1.24, cool: tau * 1.25, grp });
    if (cls > 1 && !gas) for (let i = 0, m = cls + 1; i < m; i++) this.later((0.05 + rnd() * 0.30) * Math.sqrt(s), () => { const a = rnd() * TAU, r = (3 + rnd() * 5) * s; ball(x + Math.cos(a) * r, y + rnd() * 5 * s, z + Math.sin(a) * r, n(N * 0.5 / m), 0.72); });
    if (air) {
      // smoke that rolls up out of it, hot from below at first; over the ground a big blast grows a stem and a cap
      const rise = (up, wide, hot, cc) => { const a = rnd() * TAU, r = rnd() * wide * s; this.add(x + Math.cos(a) * r, y + (1 + rnd() * 4) * s, z + Math.sin(a) * r, { v: [Math.cos(a) * r * 0.6, up * s * (0.7 + rnd() * 0.6), Math.sin(a) * r * 0.6], s0: 8 * s, s1: (24 + rnd() * 14) * s, life: tau * (3.4 + rnd() * 2.6), c: cc || W.smoke, a: 0.86, grav: -1.6, drag: 0.75, heat: hot, cool: tau * (0.6 + rnd() * 0.6), fin: 0.12, grp }); };
      if (!gas) for (let i = 0, m = n([2, 6, 8, 10][cls]); i < m; i++) rise(12, 4.5, 0.85);
      if (cls > 1 && low && !gas) { this.emit(tau * 1.5, n(9), (t) => rise(17 - 8 * t, 3.2, 0.95 - 0.7 * t), 0.08); this.later(0.12, () => { for (let i = 0, m = n(cls > 2 ? 14 : 7); i < m; i++) { const a = (i + rnd()) / m * TAU; this.add(x + Math.cos(a) * 4 * s, y + 9 * s, z + Math.sin(a) * 4 * s, { v: [Math.cos(a) * 9 * s, (15 + rnd() * 4) * s, Math.sin(a) * 9 * s], s0: 9 * s, s1: (25 + rnd() * 10) * s, life: tau * (3.8 + rnd() * 2), c: W.smoke, a: 0.92, grav: -0.8, drag: 0.95, heat: 1.05, cool: tau * (1.0 + rnd() * 0.6), grp }); } }); }
      if (W.steam) for (let i = 0, m = n([2, 6, 11, 18][cls]); i < m; i++) this.add(x + spread(7 * s), floor + rnd() * 5 * s, z + spread(7 * s), { v: [spread(7) * s, (6 + rnd() * 9) * s, spread(7) * s], s0: 8 * s, s1: (26 + rnd() * 16) * s, life: tau * (3 + rnd() * 3), c: [0.55, 0.60, 0.66], a: 0.55, grav: -1.5, drag: 0.9, f0: 0.35, fin: 0.25 });
      // what stands over the place for a while and drifts off
      if (cls > 0 && !gas) this.emit([0, 1.6, 5, 9][cls], q * [0, 2.2, 1.8, 1.8][cls], (t) => { const a = rnd() * TAU, r = rnd() * 7 * s; this.add(x + Math.cos(a) * r, floor + (low ? 0 : y - floor) + (2 + rnd() * 10) * s, z + Math.sin(a) * r, { v: [spread(1.2), (3.2 + rnd() * 2) * Math.sqrt(s), spread(1.2)], s0: 10 * s, s1: (30 + rnd() * 16) * s, life: 4.5 + rnd() * 3.5 + s, c: W.smoke.map((v) => v * 1.15), a: 0.42 * (1 - 0.4 * t), grav: -0.25, drag: 0.35, f0: 0.35, fin: 0.7, grp }); }, tau * 0.8);
    } else {                                                          // no air: no ring and no smoke that stands; a breath of light without an edge, and splinters that fly straight on
      this.add(x, y, z, { s0: 22 * s, s1: 84 * s, life: 0.13 + 0.10 * s, c: W.flash.map((v) => v * 0.55 * k), type: T.GLOW }); this.splinters(x, y, z, s, n([5, 14, 24, 40][cls]), dir, low);
    }
    // sparks, and embers that fall, bounce and die
    const col = () => W.chips ? W.chips[(rnd() * 4) | 0] : W.spark;
    for (let i = 0, m = n([9, 22, 34, 52][cls]); i < m; i++) { const a = rnd() * TAU, e = low ? 0.1 + rnd() * 1.3 : Math.asin(spread(1)), v = (22 + rnd() * 62) * Math.sqrt(s) * (air ? 1 : 1.2), c = Math.cos(e); this.add(x, y + s, z, { v: [Math.cos(a) * c * v, Math.sin(e) * v, Math.sin(a) * c * v], s0: (0.20 + rnd() * 0.30) * (0.5 + 0.5 * Math.min(1.6, s)), s1: 0.08, life: (0.35 + rnd() * 0.9) * (0.7 + 0.5 * Math.min(2, s)), c: col(), type: T.SPARK, grav: air ? 34 : 6, drag: air ? 1.1 : 0, bounce: 1 }); }
    if (cls > 0) for (let i = 0, m = n([0, 8, 16, 30][cls]); i < m; i++) this.add(x + spread(4 * s), y + (3 + rnd() * 6) * s, z + spread(4 * s), { v: [spread(16) * s, (10 + rnd() * 20) * Math.sqrt(s), spread(16) * s], s0: 0.16 + rnd() * 0.16, s1: 0.10, life: 1.6 + rnd() * 1.6 + 0.4 * s, c: col().map((v) => v * 0.8), type: T.SPARK, grav: air ? 9 : 0, drag: air ? 0.8 : 0, bounce: 1 });
    // the ground answers: a front of dust, a skirt that runs out, soot, and the shadow of the smoke
    if (soil && s > 0.24) {
      const lit = soil.map((v) => v * 1.5 + 0.06); if (air) this.marks.add({ kind: M.FRONT, x, y: floor, z, r0: 4 * s, r1: 52 * s, deep: 12 + 8 * s, life: 0.45 + 0.30 * s, c: lit, a: gas ? 0.42 : 0.66 });
      this.marks.add({ kind: M.BURN, x, y: floor, z, r0: (7 + 3 * rnd()) * s, deep: 3 + 4 * s, life: 14 + 10 * s, c: W.light, a: 0.75, heat: 0.95, cool: 2.0 + 2.2 * s });
      if (air && cls > 0 && !gas) this.marks.add({ kind: M.SHADE, x: x - 6 * s, y: floor, z: z - 3 * s, r0: 14 * s, r1: 30 * s, deep: 10 + 6 * s, life: tau * 5, a: 0.42 });
      const roll = gas && s > 0.3 && this.rollDust(x, floor, z, 70 * s, tau * 1.1, soil, 1.2 + 0.8 * s);
      if (air) for (let i = 0, m = n([4, 9, 15, 24][cls] * (roll ? 0.5 : 1)); i < m; i++) { const a = (i + rnd()) / m * TAU, v = (24 + rnd() * 22) * Math.sqrt(s) * (0.6 + 0.4 * s); this.add(x + Math.cos(a) * 3 * s, floor + s, z + Math.sin(a) * 3 * s, { v: [Math.cos(a) * v, 2.5 * s, Math.sin(a) * v], s0: 5 * s, s1: (17 + rnd() * 10) * s, life: 1.1 + rnd() * 1.3 + s * 0.9, c: soil, a: 0.50, drag: 2.3, hug: 1, f0: 0.22, grp: dust }); }
      if (air && cls > 0) for (let i = 0, m = n(3 + 2 * cls); i < m; i++) this.add(x + spread(13 * s), floor + (1 + rnd() * 3) * s, z + spread(13 * s), { v: [spread(2), 1.2, spread(2)], s0: 14 * s, s1: (30 + rnd() * 12) * s, life: 4 + rnd() * 3 + s, c: soil, a: 0.22, drag: 0.5, f0: 0.4, fin: 0.8, grp: dust });
    } else if (sea && low && s > 0.2) this.spawnWaterSplash(x, SF.WATER_Y, z, (0.5 + s * 1.1) * (gas ? 0.6 : 1));
    if (withDebris) this.spawnDebrisBurst(x, y, z, n(12 * Math.min(1.8, 0.4 + s * 0.6)), Math.min(1.6, 0.35 + s * 0.7), 1, !low || cls < 1 || !!(o && o.iron), dir);
  };

  // ULTRA: the body of a blast is one that was let loose (SF.Gas, sf_fire.js), a big one several, one after the other. What is far away or too small for that stays a heap of puffs. true: it is there
  P.letLoose = function (x, y, z, s, low, floor, dir, D) {
    const G = this.gas, W = this.world(), big = s >= 0.9, take = !W.air || !low ? 'burst' : s >= 1.7 || (big && rnd() < 0.5) ? 'cap' : 'heap'; if (!G || s < 0.13 || D > 1200 || D > 2600 * s || !G.has(take)) return false; const tau = 0.26 + 0.46 * s, v = dir || [0, 0, 0], foot = floor - 0.4 * s;
    const add = (take, dx, dy, dz, k, q) => G.add({ take, x: x + dx, y: low && W.air ? foot : y + dy, z: z + dz, size: ({ burst: 58, heap: 42, cap: 40 }[take] || 50) * (W.air ? 1 : 1.3) * s * k * (0.9 + 0.2 * rnd()), tau: tau * q * (W.air ? 1 : 0.75), v, smoke: W.smoke, only: W.air ? 0 : 1, hold: W.air ? (1.7 + 1.5 * Math.min(2.5, s)) * q : 0.25, wind: W.air ? 1 : 0 });
    if (!add(take, 0, 0, 0, 1, 1)) return false; const m = s >= 1.7 ? 3 : big ? 1 : 0; for (let i = 0; i < m; i++) this.later((0.10 + 0.16 * i + rnd() * 0.12) * Math.sqrt(s), () => { const a = rnd() * TAU, r = (9 + rnd() * 9) * s; add(low && W.air ? 'heap' : 'burst', Math.cos(a) * r, spread(7) * s, Math.sin(a) * r, 0.45 + rnd() * 0.25, 0.75); }); return true;
  };

  // ULTRA: a wall of dust that rolls away over the ground, as a body of gas. c: its colour. true: it is there
  P.rollDust = function (x, y, z, size, tau, c, hold = 2.0, k = 0.12, flat = 0.6) {
    const G = this.gas; if (!G || !this.world().air || this.space || !G.has('dust') || this.far(x, y, z) > 900) return false;
    return !!G.add({ take: 'dust', x, y: y - 0.6, z, size, tau, smoke: c.map((v) => v * 1.25 + 0.02), heat: 0, hold, wind: 0.8, full: k, flat, eat: 0.68 });
  };

  // the mega bomb: a flash that lights the whole land, a dome of fire that tears itself loose and climbs, a cap that rolls and glows in its folds, a stem of
  // dust, a wall of dust (or spray) over the ground, burning pieces in high arcs, embers that rain, a crater that glows for a while
  P.spawnMegaBomb = function (x, y, z) {
    const W = this.world(), D = this.far(x, y, z), g = this.ground(x, z), floor = Math.max(g, this.sea), low = !this.space && y - floor < 40, sea = low && g < SF.WATER_Y, k = this.calm() ? 0.35 : 1, q = [0.42, 1, 1.35][this.fire] * (D > 800 ? 0.6 : 1), n = (v) => Math.max(1, Math.round(v * q));
    if (this.space || !W.air) return this._bombInVoid(x, y, z, W, low, floor, n, k);
    const soil = low ? this.soil(x, z) : null, dust = soil || W.water, grey = W.smoke.map((v, i) => v * 0.6 + dust[i] * (sea ? 0.55 : 0.28)), cap = this.group(), skirt = this.group(), ring = (m, fn) => { for (let i = 0; i < m; i++) { const a = (i + rnd()) / m * TAU; fn(Math.cos(a), Math.sin(a), i / m); } };
    this.add(x, y + 12, z, { s0: 120, s1: 46, life: 0.12, c: W.flash.map((v) => 7 * k * v), type: T.STAR }); this.add(x, y + 16, z, { s0: 250, s1: 150, life: 0.36, c: W.light.map((v) => 1.7 * k * v), type: T.GLOW });
    this.spawnFlashLight(x, y + 64, z, 520, W.flash[0], W.flash[1], W.flash[2], 3.0, 0.16); this.spawnFlashLight(x, y + 40, z, 420, W.light[0], W.light[1], W.light[2], 2.0, 2.8, 24);
    this.waves.push({ x, y: y + 8, z, t: 0, life: 1.5, size: 270, k: 0.045 }); this.add(x, y + 6, z, { s0: 60, s1: 330, life: 0.42, c: [0.6, 0.62, 0.68], a: 0.11, type: T.RING, heat: 0.6 });
    // the dome, then the ball that climbs out of it: its rim rolls outwards, its middle is the hottest and the last to go dark
    const gas = this.gas && this.gas.has('cap'), body = (take, dx, dz, size, tau, hold, heat = 1) => this.gas.add({ take, x: x + dx, y: low ? floor - 1.5 : y, z: z + dz, size, tau, smoke: grey, hold, heat }); if (gas) { body(low ? 'cap' : 'burst', 0, 0, 138, 2.5, 5.5, 1.06); if (low) for (let i = 0; i < 4; i++) this.later(0.10 + 0.09 * i, () => { const a = i * 1.571 + rnd(), r = 20 + rnd() * 12; body('heap', Math.cos(a) * r, Math.sin(a) * r, 50 + rnd() * 16, 1.5 + rnd() * 0.4, 4); }); }
    if (!gas) ring(n(44), (c, s) => { const e = low ? 0.06 + rnd() * 1.4 : Math.asin(spread(1)), v = 44 + rnd() * 52, h = Math.cos(e) * v; this.add(x + c * 4, y + 4, z + s * 4, { v: [c * h, Math.sin(e) * v, s * h], s0: 12, s1: 27 + rnd() * 15, life: 1.7 + rnd() * 1.4, c: grey, a: 0.96, grav: -7, drag: 2.5, heat: 1.12 + rnd() * 0.16, cool: 0.9 + rnd() * 0.8, grp: cap }); });
    // (it slows down at about eight cells: higher up its cap left the picture of whoever looks on from sixteen cells away)
    if (!gas) this.later(0.09, () => {
      ring(n(24), (c, s) => { const o = 17 + rnd() * 8; this.add(x + c * 11, y + 14 + rnd() * 6, z + s * 11, { v: [c * o, 34 + rnd() * 6, s * o], s0: 15, s1: 36 + rnd() * 14, life: 5.4 + rnd() * 2.6, c: grey, a: 0.92, grav: -0.4, drag: 0.80, heat: 1.16 + rnd() * 0.14, cool: 1.7 + rnd() * 1.1, grp: cap }); });
      ring(n(15), (c, s) => { const o = rnd() * 9; this.add(x + c * o, y + 12 + rnd() * 12, z + s * o, { v: [c * o, 38 + rnd() * 7, s * o], s0: 16, s1: 34 + rnd() * 12, life: 5 + rnd() * 2.4, c: grey, a: 0.92, grav: -0.4, drag: 0.80, heat: 1.3, cool: 2.2 + rnd() * 1.0, grp: cap }); });
    });
    // the stem: what the ball sucks up after itself
    if (low && !gas) this.emit(2.4, n(17), (t) => { const a = rnd() * TAU, r = 3 + rnd() * 6, c = grey.map((v, i) => v + (dust[i] - v) * 0.55 * t); this.add(x + Math.cos(a) * r, floor + 3, z + Math.sin(a) * r, { v: [-Math.cos(a) * r * 0.3, 43 - 25 * t + rnd() * 6, -Math.sin(a) * r * 0.3], s0: 11, s1: 21 + rnd() * 9, life: 3.4 + rnd() * 1.8, c, a: 0.86, grav: -0.4, drag: 0.82, heat: 1.05 * (1 - t), cool: 0.8 + 0.8 * (1 - t), grp: cap }); }, 0.10);
    if (low) {
      const lit = dust.map((v) => v * (sea ? 1.4 : 2.4));
      if (sea) { this.spawnWaterSplash(x, SF.WATER_Y, z, 4.6); this.marks.add({ kind: M.FOAM, x, y: SF.WATER_Y, z, r0: 12, r1: 170, deep: 3, life: 3.0, c: [0.80, 0.86, 0.90], a: 0.75 }); }
      else { this.marks.add({ kind: M.FRONT, x, y: floor, z, r0: 14, r1: 190, deep: 34, life: 1.7, c: dust.map((v) => v * 1.5 + 0.06), a: gas ? 0.6 : 0.8 }); this.rollDust(x, floor, z, 270, 2.2, dust, 3.5, 0.16, 0.55); this.marks.add({ kind: M.BURN, x, y: floor, z, r0: 26, deep: 22, life: 34, c: W.light, a: 0.85, heat: 1.0, cool: 8 }); if (!gas) this.marks.add({ kind: M.SHADE, x: x - 14, y: floor, z: z - 8, r0: 40, r1: 76, deep: 26, life: 8, a: 0.42 }); }
      ring(n(sea ? 56 : 72), (c, s) => { const v = 90 + rnd() * 96; this.add(x + c * 12, floor + 2, z + s * 12, { v: [c * v, 3, s * v], s0: 6, s1: 15 + rnd() * 15, life: 1.3 + rnd() * 1.3, c: sea ? dust : lit.map((v) => v * 0.55), a: 0.46, drag: 1.45, hug: 1, grp: skirt, type: T.SPRAY }); });
      this.later(0.16, () => ring(n(40), (c, s) => { const v = 30 + rnd() * 52; this.add(x + c * 12, floor + 4, z + s * 12, { v: [c * v, 2 + rnd() * 5, s * v], s0: 13, s1: 32 + rnd() * 18, life: 3.4 + rnd() * 3.0, c: dust, a: 0.42, drag: 0.95, hug: rnd() < 0.6 ? 1 : 0, f0: 0.25, fin: 0.25, grp: skirt }); }));
    }
    // pieces in high arcs, each with its streamer; sparks; embers that rain for seconds
    for (let i = 0, m = n(13); i < m; i++) { const a = rnd() * TAU, o = 22 + rnd() * 62, d = this.crumb(x + Math.cos(a) * 5, y + 8, z + Math.sin(a) * 5, Math.cos(a) * o, 48 + rnd() * 52, Math.sin(a) * o, 0.8 + rnd() * 1.0, 1); d.life = 4.2; d.trail = 1; }
    this.spawnDebrisBurst(x, y + 3, z, n(24), 1.6, 0.6); const hot = () => (W.chips ? W.chips[(rnd() * 4) | 0] : W.spark);
    for (let i = 0, m = n(70); i < m; i++) { const a = rnd() * TAU, e = 0.08 + rnd() * 1.4, v = 70 + rnd() * 110, c = Math.cos(e); this.add(x, y + 6, z, { v: [Math.cos(a) * c * v, Math.sin(e) * v, Math.sin(a) * c * v], s0: 0.35 + rnd() * 0.45, s1: 0.1, life: 0.6 + rnd() * 1.1, c: hot(), type: T.SPARK, grav: 40, drag: 1.0 }); }
    this.emit(1.5, n(48), (t) => { const a = rnd() * TAU, o = rnd() * 24; this.add(x + Math.cos(a) * o, y + 18 + 50 * t, z + Math.sin(a) * o, { v: [spread(26), 14 + rnd() * 26, spread(26)], s0: 0.26 + rnd() * 0.24, s1: 0.12, life: 2.4 + rnd() * 2.8, c: hot().map((v) => v * 0.9), type: T.SPARK, grav: 12, drag: 0.7, bounce: 1 }); });
    if (low && !sea) for (let i = 0, m = n(4); i < m; i++) { const a = rnd() * TAU, r = 10 + rnd() * 26, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r, Y = this.ground(X, Z); if (Y > SF.WATER_Y) this.setFire({}, { x: X, y: Y + 0.6, z: Z, size: 3 + rnd() * 2.5, fire: 1, smoke: 0.5, ttl: 9 + rnd() * 8 }); }
  };

  // the same where nothing holds it back: a white ball that flies apart, a heart that burns a little longer, threads of light in all directions; on a ground
  // a crown of molten drops that climbs in a wide ring and falls back without a cloud, and a pool that glows for a while
  P._bombInVoid = function (x, y, z, W, low, floor, n, k) {
    const thin = W.smoke.map((v) => v * 0.35), up = () => (low ? 0.05 + rnd() * 1.45 : Math.asin(spread(1))), grp = this.group(), heart = this.group(), soil = low ? this.soil(x, z) || W.dust : null;
    this.add(x, y + 6, z, { s0: 130, s1: 50, life: 0.13, c: W.flash.map((v) => 7 * k * v), type: T.STAR }); this.add(x, y + 6, z, { s0: 120, s1: 300, life: 0.42, c: W.light.map((v) => 1.5 * k * v), type: T.GLOW });
    this.spawnFlashLight(x, y + 60, z, 560, W.flash[0], W.flash[1], W.flash[2], 3.2, 0.18); this.spawnFlashLight(x, y + 34, z, 420, W.light[0], W.light[1], W.light[2], 2.0, 1.9, 6);
    for (let i = 0, m = n(74); i < m; i++) { const a = rnd() * TAU, e = up(), c = Math.cos(e), v = 26 + 78 * Math.sqrt(rnd()); this.add(x + Math.cos(a) * c * 4, y + 3, z + Math.sin(a) * c * 4, { v: [Math.cos(a) * c * v, Math.sin(e) * v, Math.sin(a) * c * v], s0: 9, s1: 20 + rnd() * 16, life: 0.66 + rnd() * 0.5, c: thin, a: 0.90, drag: 0.5, heat: 1.20 + rnd() * 0.16, cool: 0.62 + rnd() * 0.45, grp }); }
    for (let i = 0, m = n(16); i < m; i++) { const a = rnd() * TAU, e = up(), c = Math.cos(e), v = rnd() * 15; this.add(x + Math.cos(a) * c * 5, y + 4 + rnd() * 4, z + Math.sin(a) * c * 5, { v: [Math.cos(a) * c * v, Math.sin(e) * v, Math.sin(a) * c * v], s0: 12, s1: 21 + rnd() * 9, life: 1.2 + rnd() * 0.6, c: thin, a: 0.90, heat: 1.36, cool: 1.2 + rnd() * 0.5, grp: heart }); }
    this.splinters(x, y, z, 3.0, n(64), null, low); this.later(0.16, () => this.splinters(x, y, z, 2.2, n(40), null, low)); this.spawnDebrisBurst(x, y + 2, z, n(34), 1.6, 0.7, true);
    for (let i = 0, m = n(9); i < m; i++) { const a = rnd() * TAU, e = up(), c = Math.cos(e), v = 40 + rnd() * 60, d = this.crumb(x, y + 5, z, Math.cos(a) * c * v, Math.sin(e) * v + (low ? 26 : 0), Math.sin(a) * c * v, 0.8 + rnd() * 0.9, 1); d.iron = true; d.life = 4; d.trail = 1; }
    if (!low) return; this.marks.add({ kind: M.BURN, x, y: floor, z, r0: 26, deep: 20, life: 40, c: W.light, a: 0.9, heat: 1.0, cool: 12 });
    for (let i = 0, m = n(56); i < m; i++) { const a = (i + rnd()) / m * TAU, w = rnd(), o = 10 + 18 * w + rnd() * 5, u = 22 + 20 * w + rnd() * 8; this.add(x + Math.cos(a) * 12, floor + 1, z + Math.sin(a) * 12, { v: [Math.cos(a) * o, u, Math.sin(a) * o], s0: 2.5, s1: 7 + rnd() * 7, life: 2 * u / 30 * (0.92 + rnd() * 0.16), c: soil, a: 0.13, type: T.SPRAY, grav: 30, drag: 0, fin: 0.10 }); }
    for (let i = 0, m = n(150); i < m; i++) { const a = (i + rnd()) / m * TAU, w = rnd(), o = 8 + 30 * w + rnd() * 6, u = 28 + 26 * w + rnd() * 10; this.add(x + Math.cos(a) * 10, floor + 1, z + Math.sin(a) * 10, { v: [Math.cos(a) * o, u, Math.sin(a) * o], s0: 0.45 + rnd() * 0.6, s1: 0.25, life: 2 * u / 30 + rnd() * 0.8, c: W.ramp[1].map((v) => v * (1.4 + rnd())), type: T.SPARK, grav: 30, drag: 0, bounce: 1 }); }      // molten drops
    for (let i = 0, m = n(90); i < m; i++) { const a = rnd() * TAU, o = 12 + rnd() * 34, u = 34 + rnd() * 34; this.add(x + Math.cos(a) * 9, floor + 1, z + Math.sin(a) * 9, { v: [Math.cos(a) * o, u, Math.sin(a) * o], s0: 0.35 + rnd() * 0.5, s1: 0.3, life: 2 * u / 30, c: soil, type: T.FLAKE, grav: 30, drag: 0 }); }
  };

  // splinters of a blast without air: long threads of light that nothing stops, a few that come late and slow
  P.splinters = function (x, y, z, s, m, dir, low) {
    const W = this.world(), r = Math.sqrt(s);
    for (let i = 0; i < m; i++) {
      const a = rnd() * TAU, e = low ? rnd() * 1.4 : Math.asin(spread(1)), c = Math.cos(e), late = rnd() < 0.3, v = (late ? 16 + rnd() * 30 : 70 + rnd() * 120) * r, w = 0.42 + 0.5 * Math.min(2, s);
      this.add(x + Math.cos(a) * c * s, y + Math.sin(e) * s, z + Math.sin(a) * c * s, { v: [Math.cos(a) * c * v + (dir ? dir[0] : 0), Math.sin(e) * v + (dir ? dir[1] : 0), Math.sin(a) * c * v + (dir ? dir[2] : 0)],
        s0: (late ? 0.30 + rnd() * 0.45 : 0.22 + rnd() * 0.30) * w, s1: 0.10, life: (late ? 1.2 + rnd() * 1.6 : 0.4 + rnd() * 0.8) * (0.7 + 0.3 * r), c: rnd() < 0.25 ? W.flash.map((q) => q * 7) : W.spark, type: T.SPARK, drag: 0 });
    }
  };

  // expanding blast of the mega bomb and of a cruiser: a wall of dust runs over the land, the damp air tears white for a moment
  P.spawnShockwave = function (x, y, z, s) {
    const W = this.world(), grp = this.group(), g = this.ground(x, z), floor = Math.max(g, SF.WATER_Y), low = !this.space && y - floor < 24 * s, soil = this.soil(x, z), k = this.calm() ? 0.4 : 1;
    if (W.air) { this.waves.push({ x, y: y + 8 * s, z, t: 0, life: 1.25, size: 210 * s, k: 0.045 }); this.add(x, y + 5 * s, z, { s0: 26 * s, s1: 150 * s, life: 0.44, c: [0.55, 0.56, 0.62], a: 0.11, type: T.RING, heat: 0.6 }); }
    else { this.add(x, y, z, { s0: 60 * s, s1: 230 * s, life: 0.34, c: W.light.map((v) => v * 0.9 * k), type: T.GLOW }); for (const [t, m] of [[0, 46], [0.16, 26]]) this.later(t, () => this.splinters(x, y, z, 2.2 * s, this.fire ? m : m >> 1, null, low)); }
    if (low) {
      if (soil) this.marks.add({ kind: M.FRONT, x, y: floor, z, r0: 10 * s, r1: 112 * s, deep: 30, life: 1.7, c: soil.map((v) => v * 1.5 + 0.06), a: 0.8 }); else this.marks.add({ kind: M.FOAM, x, y: SF.WATER_Y, z, r0: 8 * s, r1: 100 * s, deep: 3, life: 2.2, c: [0.8, 0.86, 0.9], a: 0.8 });
      if (soil) this.rollDust(x, floor, z, 170 * s, 1.6, soil, 3, 0.12, 0.5);
      if (W.air) for (let i = 0, m = this.fire ? 30 : 14; i < m; i++) { const a = (i + rnd()) / m * TAU, v = (88 + rnd() * 24) * s; this.add(x + Math.cos(a) * 9 * s, floor + s, z + Math.sin(a) * 9 * s, { v: [Math.cos(a) * v, 2, Math.sin(a) * v], s0: 7 * s, s1: (24 + rnd() * 12) * s, life: 2.0 + rnd() * 1.6, c: soil || [0.5, 0.55, 0.6], a: 0.40, drag: 1.55, hug: 1, f0: 0.25, grp, type: soil ? T.SMOKE : T.SPRAY }); }
    }
    this.spawnFlashLight(x, y + 40 * s, z, 330 * s, W.light[0], W.light[1], W.light[2], 1.1, 1.0);
  };

  // a fighter: its blast flies on with it, the fuel follows a tenth of a second later, five burning pieces leave streamers to all sides
  P.spawnFighterEnd = function (x, y, z, v) {
    const W = this.world(), go = (k) => v.map((q) => q * k), t = 0.11, far = this.far(x, y, z) > 520; this.spawnExplosion(x, y, z, 0.62, true, { dir: go(0.5), iron: true }); this.spawnFlashLight(x, y, z, 62, W.light[0], W.light[1], W.light[2], 2.2, 0.4);
    this.later(t, () => this.spawnExplosion(x + v[0] * t, y + v[1] * t, z + v[2] * t, 0.40, false, { dir: go(0.75) }));
    for (let i = 0, m = far ? 2 : this.fire ? 5 : 3; i < m; i++) { const a = (i + rnd()) / m * TAU, u = 22 + rnd() * 30, d = this.crumb(x, y, z, v[0] * 0.7 + Math.cos(a) * u, v[1] * 0.7 + (this.space ? spread(34) : 8 + rnd() * 34), v[2] * 0.7 + Math.sin(a) * u, 0.42 + rnd() * 0.4, 1); d.iron = true; d.trail = 1; }
  };

  // the pilot's own ship: a blast that flies on with it, a second one when the fuel goes, splinters of its hull round the camera. v: its way, units a second
  P.spawnOwnEnd = function (x, y, z, v) {
    const W = this.world(), go = (k) => v.map((q) => q * k), n = (q) => Math.round(q * (this.fire ? 1 : 0.5)), k = this.calm() ? 0.35 : 1; this.spawnExplosion(x, y, z, 0.46, false, { dir: go(0.80) }); this.spawnDebrisBurst(x, y, z, n(16), 0.62, 0.8, true, go(0.92));
    this.spawnFlashLight(x, y + 3, z, 90, W.light[0], W.light[1], W.light[2], 2.2 * k, 0.5); for (let i = 0; i < n(26); i++) this.add(x, y, z, { v: [v[0] * 0.8 + spread(26), v[1] * 0.8 + spread(22) + 6, v[2] * 0.8 + spread(26)], s0: 0.10 + rnd() * 0.16, s1: 0.06, life: 0.8 + rnd() * 1.3, c: W.spark, type: T.SPARK, grav: W.air ? 20 : 0, drag: 0.5, bounce: 1, ride: 1 });
    this.later(0.26, () => { const t = 0.26; this.spawnExplosion(x + v[0] * t, y + v[1] * t, z + v[2] * t, 0.36, false, { dir: go(0.85) }); this.spawnDebrisBurst(x + v[0] * t, y + v[1] * t, z + v[2] * t, n(8), 0.5, 1, true, go(0.96)); });
  };

  P.spawnMuzzleFlash = function (x, y, z, vx, vy, vz, r, g, b, size = 4.2) {
    this.add(x, y, z, { v: [vx, vy, vz], s0: size * 1.25, s1: size * 0.5, life: 0.07, c: [r * 3, g * 3, b * 3], type: T.STAR }); this.glow(x, y, z, 10 + size * 4, r, g, b, 1.2);
  };
  // k: size scale (the fighter is tiny, so most callers pass 0.2 .. 1)
  P.spawnImpactSparks = function (x, y, z, r = 1.0, g = 0.55, b = 0.2, count = 9, withLavaChunks = false, k = 1) {
    this.spawnFlashLight(x, y + 4 * k, z, 44 * k, r, g * 0.8, b * 0.7, 0.9, 0.14);
    this.add(x, y + 0.6 * k, z, { s0: 8 * k, s1: 3 * k, life: 0.09, c: [r * 4, g * 4, b * 4], type: T.STAR });
    this.add(x, y + 0.6 * k, z, { s0: 7 * k, s1: 14 * k, life: 0.20, c: [r * 1.0, g * 0.8, b * 0.7], type: T.GLOW });
    this.sparks(x, y + 0.4 * k, z, count + 5, 34 * k, 0.36 * k + 0.05, [r * 7, g * 5.5, b * 4], 0.5, 1.0, { bounce: 1 });
    for (let i = 0; i < 2; i++) this.add(x + spread(k), y + 0.6 * k, z + spread(k), { v: [spread(5 * k), (7 + rnd() * 9) * k, spread(5 * k)], s0: 2.5 * k, s1: 10 * k, life: 0.8 + rnd() * 0.8, c: [0.17, 0.125, 0.095], a: 0.55, drag: 2, grav: -1, heat: withLavaChunks ? 0.8 : 0.35, cool: 0.2, f0: 0.2 });
    if (withLavaChunks) { this.spawnDebrisBurst(x, y, z, 2, 0.42 * k + 0.1, 1); this.sparks(x, y, z, 5, 22 * k, 0.8 * k, [6, 1.2, 0.08], 1.0, 1.3, { bounce: 1 }); }
  };
  // something falls into the water: a thin crown that opens, a column as high as the thing was big (it takes its time to rise and to fall), drops, foam that
  // stays (sf_water.js), mist when it falls back; a big one is followed by a second, slender jet. scale: 0.2 a shot, 0.5 a small blast, 1.5 a building's, 3 and
  // more a cruiser's
  P.spawnWaterSplash = function (x, y, z, scale = 1.0) {
    if (this.space) return; const k = scale, r = Math.sqrt(k), w = Math.pow(k, 0.75), W = this.world(), c = W.water, D = this.far(x, SF.WATER_Y, z), q = (D > 520 ? 0.35 : D > 240 ? 0.65 : 1) * (this.fire ? 1 : 0.5), n = (v) => Math.round(v * q + rnd() * 0.5), y0 = SF.WATER_Y, G = 34, m3 = Math.min(3, k), grp = k > 0.6 ? this.group() : 0; if (D > 1300) return;
    // ULTRA: what is larger than a shot throws up a body of water
    const body = this.gas && k > 0.5 && D < 1000 && this.gas.add({ take: 'geyser', x, y: y0 - 0.4, z, size: 14.5 * k * (0.9 + 0.2 * rnd()), tau: 1.5 * r, smoke: c, heat: 0, hold: 0.7 + 0.5 * r, wind: 0.5, full: 0.32, eat: 0.62 }), part = body ? 0.3 : 1;
    this.marks.add({ kind: M.FOAM, x, y: y0, z, r0: 1.5 * k, r1: 12 * k, deep: 1.2, life: 0.9 + 0.5 * k, c: [0.75, 0.80, 0.86], a: 0.6 });
    for (let i = 0, m = Math.max(6, n((12 + 24 * m3) * part)); i < m; i++) { const a = (i + rnd()) / m * TAU, e = rnd(), o = (4 + e * 9) * r, u = (8 + (1 - e) * 9 + rnd() * 6) * r; this.add(x + Math.cos(a) * k, y0 + 0.2, z + Math.sin(a) * k, { v: [Math.cos(a) * o, u, Math.sin(a) * o], s0: 0.7 * w + 0.15, s1: (1.9 + rnd() * 2.0) * w + 0.35, life: 2 * u / G + 0.1, c, a: 0.36, type: T.SPRAY, grav: G, drag: 0.30, grp }); }
    const jet = (hi, wide, m, t0) => this.emit(0.09 + 0.13 * r, m / (0.09 + 0.13 * r), (t) => { const u = Math.sqrt(2 * G * hi * (0.03 + 0.97 * rnd())) * (1 - 0.25 * t), a = rnd() * TAU, o = rnd() * wide; this.add(x + Math.cos(a) * o, y0 + 0.3, z + Math.sin(a) * o, { v: [Math.cos(a) * o * 1.5, u, Math.sin(a) * o * 1.5], s0: wide * 1.2 + 0.2, s1: wide * (2.7 + rnd() * 1.9) + 0.4, life: 2 * u / G * (0.9 + 0.2 * rnd()) + 0.12, c, a: 0.42, type: T.SPRAY, grav: G, drag: 0.10, fin: 0.04, grp }); }, t0);
    if (k > 0.3 && !body) jet(12.5 * k, 0.62 * w, n(20 + 26 * m3), 0); if (k > 0.8 && !body) jet(8.5 * k, 0.36 * w, n(12 + 8 * m3), 0.52 * r);
    for (let i = 0, m = n(7 + 17 * m3); i < m; i++) { const a = rnd() * TAU, o = rnd() * 10 * r, u = (13 + rnd() * 21) * r; this.add(x, y0 + 0.4, z, { v: [Math.cos(a) * o, u, Math.sin(a) * o], s0: 0.09 + rnd() * 0.10 * (1 + k), s1: 0.07, life: 2 * u / G * (0.8 + 0.3 * rnd()), c: [0.78, 0.85, 0.92], type: T.FLAKE, grav: G, drag: 0.2 }); }
    if (k > 0.5) this.later(0.55 * r, () => { for (let i = 0, m = n(1 + 2.4 * m3); i < m; i++) this.add(x + spread(3 * k), y0 + (1 + rnd() * 3) * k, z + spread(3 * k), { v: [spread(1.5), 1.0 + 1.4 * r, spread(1.5)], s0: 4 * w, s1: (10 + rnd() * 7) * w, life: 1.9 + rnd() * 1.6 + r, c, a: 0.12, drag: 0.7, grav: -0.2, f0: 0.5, fin: 0.5, grp }); });
  };
  // the original's add_smoke: kind 'damage' = dark puff, 'explosion' = small fireball. k: size scale.
  P.spawnSmoke = function (x, y, z, kind, k = 1) {
    const W = this.world();
    // without air no smoke stands: a breath of hot gas that flies apart (as smoke it was a grey ball beside the fire, lit by the flash)
    if (!W.air) { this.add(x, y, z, { v: [spread(9 * k), spread(9 * k), spread(9 * k)], s0: 1.8 * k, s1: 7 * k, life: 0.40 + rnd() * 0.30, c: W.smoke.map((v) => v * 0.3), a: 0.5, drag: 0.2, heat: kind === 'explosion' ? 1.05 : 0.8, cool: 0.45 }); return; }
    if (kind === 'explosion') this.add(x, y, z, { v: [spread(1.5 * k), 4 * k, spread(1.5 * k)], s0: 2.6 * k, s1: 9 * k, life: 1.1, c: W.smoke, a: 0.8, grav: -3, drag: 1, heat: 1.0, cool: 0.36 });
    else this.add(x, y, z, { v: [spread(1.4 * k), 4.5 * k, spread(1.4 * k)], s0: 2.2 * k, s1: 11 * k, life: 1.8 + rnd() * 1.0, c: W.smoke, a: 0.62, grav: -1.5, drag: 0.5, heat: 0.25, cool: 0.2, f0: 0.2 });
  };
  // missile exhaust: a hot puff that leaves a pale trail
  P.spawnTrail = function (x, y, z, k = 1) { this.add(x, y, z, { v: [spread(0.6), 0.4, spread(0.6)], s0: 0.55 * k, s1: 3.4 * k, life: 1.3 + rnd() * 0.5, c: [0.34, 0.31, 0.32], a: 0.5, drag: 1, heat: 0.9, cool: 0.09, f0: 0.3 }); };
  // crystal picked up: a small quick spark where it was and a thin ring no wider than the ship, gone in a quarter of a second. Both fly along with the ship: dozens are picked
  // up in a row, and what stands still in the air comes at the camera behind him and fills the picture
  P.spawnPickup = function (x, y, z, c) {
    const s = SF.app && SF.app.ship, k = SF.CELL * 25 / 16777216, v = s && s.x_vel !== undefined ? [-s.x_vel * k, s.z_vel * k, s.y_vel * k] : [0, 0, 0], m = SF.app && SF.app.shipMesh, w = 2.7 * ((m && m.userData.size) || 1);
    this.add(x, y, z, { v, s0: 2.4, s1: 0.5, life: 0.15, c: c.map((q) => q * 3.2 + 0.5), type: T.STAR, fin: 0 }); this.add(x, y, z, { v, s0: 0.6, s1: w, life: 0.25, c: c.map((q) => q * 1.1 + 0.08), type: T.RING, a: 0.6, fin: 0 });
    for (let i = 0; i < 8; i++) this.add(x, y, z, { v: [v[0] + spread(6), v[1] + spread(6), v[2] + spread(6)], s0: 0.13, s1: 0.03, life: 0.16 + rnd() * 0.12, c: c.map((q) => q * 5 + 0.6), type: T.SPARK, ride: 1 });
    this.spawnFlashLight(x, y, z, 8, c[0] + 0.1, c[1] + 0.1, c[2] + 0.1, 0.8, 0.18);
  };
  // a laser shot from muzzle (x0..) to hit point (x1..) for the X test key
  P.laser = function (x0, y0, z0, x1, y1, z1, level = 1, k = 1) {
    const L = SF.LASER_LOOK[Math.max(0, Math.min(7, level))], c = L.c; this.spawnBeam(x0, y0, z0, x1, y1, z1, 0.8, c[0], c[1], c[2], 0.09, 1.0, 0, L.par); this.spawnMuzzleFlash(x0, y0, z0, 0, 0, 0, c[0], c[1], c[2], 4.6 * k); return c;
  };

  // fire that clings to a piece in flight, for one frame's share dt: it goes along with the piece (v, units a second) and lags a little; the smoke
  // it leaves is one ribbon (trail), never a row of puffs. size: about the half width of what burns
  P.burnPiece = function (x, y, z, v, size, dt) {
    const W = this.world(), d = this.far(x, y, z); if (d > 700) return; const n = dt * (d > 260 ? 14 : 34);
    for (let m = n + rnd(); m >= 1; m--) { const k = 0.84 + rnd() * 0.1, r = size * 0.5; this.add(x + spread(r), y + spread(r), z + spread(r), { v: [v[0] * k + spread(size), v[1] * k + (W.air ? 2 : 0) + spread(size), v[2] * k + spread(size)], s0: size * (0.9 + rnd() * 0.5), s1: size * (1.7 + rnd() * 0.8), life: 0.22 + rnd() * 0.16, c: W.smoke, a: 0.9, drag: 0, heat: 1.12, cool: 0.62, fin: 0.02 }); }
    if (rnd() < dt * 9) this.sparks(x, y, z, 1, 7 + size, 0.13 + 0.02 * size, W.spark, 0.7);
  };

  // ---- what flies: broken stone with iron rods in it, and a bent sheet of a ship's skin with its ribs, torn all round
  SF.FX.SCRAP = {
    stone() {
      const mb = new SF.MeshBuilder(), R = SF.ag.mulberry32(7), t = (1 + Math.sqrt(5)) / 2, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => { const r = (0.20 + R() * 0.17) * (R() < 0.3 ? 0.72 : 1); return [v[0] * r * 1.15, v[1] * r * 0.72, v[2] * r]; });
      for (const [a, b, c] of [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]) { const g = 0.27 + R() * 0.17; mb.setMaterial(g * 1.03, g, g * 0.95, 1, 0, 0.95, 0, 0); mb.addTriangle(V[a], V[b], V[c]); }
      mb.setMaterial(0.20, 0.12, 0.08, 1, 0, 0.85, 0, 0); for (const [x, z, a, l] of [[0.16, 0.1, 0.5, 1.25], [-0.14, -0.05, -0.35, 1.05]]) mb.push().translate(x, 0.05, z).rotateZ(a).addCylinder(0.022, 0.022, l, 5).pop();
      return mb.toGeometry(1).opaque;
    },
    iron() {
      const mb = new SF.MeshBuilder(), R = SF.ag.mulberry32(23), n = 11, P = [], y = (x, z) => 0.62 * Math.max(0, x) * Math.max(0, x) + 0.10 * Math.sin(z * 5 + 1) - 0.08; for (let i = 0; i < n; i++) { const a = i / n * TAU, r = 0.34 + 0.36 * R(); P.push([Math.cos(a) * r * 1.3, Math.sin(a) * r]); }
      const at = (p, k, h) => [p[0] * k, y(p[0] * k, p[1] * k) + h, p[1] * k], T = 0.028, both = (a, b, c) => { mb.setMaterial(0.17, 0.175, 0.19, 1, 0, 0.55, 0, 0); mb.addTriangle(a(T), c(T), b(T)); mb.setMaterial(0.045, 0.042, 0.04, 1, 0, 0.95, 0, 0); mb.addTriangle(a(-T), b(-T), c(-T)); };
      for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; both((h) => at(p, 0, h), (h) => at(p, 0.55, h), (h) => at(q, 0.55, h)); both((h) => at(p, 0.55, h), (h) => at(p, 1, h), (h) => at(q, 1, h)); both((h) => at(p, 0.55, h), (h) => at(q, 1, h), (h) => at(q, 0.55, h));
        mb.setMaterial(0.40, 0.37, 0.34, 1, 0, 0.35, 0, 0); mb.addTriangle(at(p, 1, T), at(q, 1, T), at(q, 1, -T)); mb.addTriangle(at(p, 1, T), at(q, 1, -T), at(p, 1, -T)); }
      mb.setMaterial(0.085, 0.085, 0.09, 1, 0, 0.7, 0, 0); for (const x of [-0.36, -0.04, 0.27]) mb.push().translate(x, y(x, 0) - 0.07, 0).rotateZ(x > 0 ? 0.33 : 0).addBox(0.045, 0.10, 0.62 + 0.3 * R()).pop(); mb.setMaterial(0.24, 0.20, 0.15, 1, 0, 0.4, 0, 0); mb.push().translate(0.05, -0.13, 0.17).rotateZ(0.12).addBox(1.05, 0.035, 0.035).pop();
      return mb.toGeometry(1).opaque;
    }
  };

  // ---- rubble that tumbles, bounces, trails smoke while it is hot
  P.spawnDebrisBurst = function (x, y, z, count, forceScale = 1.0, hotGlow = 0.5, iron = false, dir = null) {      // dir: the way of what broke: its pieces fly on
    for (let i = 0; i < count; i++) {
      const d = this.shard(), a = rnd() * 6.283, s = (10 + rnd() * 40) * forceScale, big = Math.pow(rnd(), 3.2);
      d.x = x + spread(3 * forceScale); d.y = y + 1 + rnd() * 5 * forceScale; d.z = z + spread(3 * forceScale);
      d.vx = Math.cos(a) * s; d.vy = this.space ? spread(40) * forceScale : (16 + rnd() * 42) * forceScale; d.vz = Math.sin(a) * s; if (dir) { d.vx += dir[0]; d.vy += dir[1]; d.vz += dir[2]; } d.rx = rnd() * 6; d.ry = rnd() * 6; d.rz = rnd() * 6; d.vrx = spread(7); d.vry = spread(7); d.vrz = spread(7);
      d.iron = iron; d.scale = (0.16 + big * 1.5 * Math.min(1, forceScale * forceScale * 1.3)) * Math.min(1.3, forceScale); d.sx = 0.6 + rnd() * 1.1; d.sy = 0.5 + rnd() * 0.8; d.sz = 0.6 + rnd() * 1.1; d.hot = hotGlow; d.trail = hotGlow > 0.7 && forceScale > 0.3 && rnd() < 0.30 ? 1 : 0; d.key = {}; d.age = 0; d.life = 2.6 + rnd() * 2.4;
    }
  };
  // one piece that falls out of something: speed, size, how hot
  P.crumb = function (x, y, z, vx, vy, vz, scale, hot) {
    const d = this.shard(); d.x = x; d.y = y; d.z = z; d.vx = vx; d.vy = vy; d.vz = vz; d.rx = rnd() * 6; d.ry = rnd() * 6; d.rz = rnd() * 6; d.vrx = spread(6); d.vry = spread(6); d.vrz = spread(6);
    d.iron = false; d.scale = scale; d.sx = 0.6 + rnd() * 1.1; d.sy = 0.5 + rnd() * 0.8; d.sz = 0.6 + rnd() * 1.1; d.hot = hot; d.trail = hot > 0.7 && scale > 0.3 ? 1 : 0; d.key = {}; d.age = 0; d.life = 2.6 + rnd() * 2.0; return d;
  };
  P._shard = function (d, dt, groundY) {
    d.age += dt; if (d.age >= d.life) { d.active = false; return; }
    if (!this.space) d.vy -= 44.0 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.vrx * dt; d.ry += d.vry * dt; d.rz += d.vrz * dt;
    const g = groundY(d.x, d.z), gy = Math.max(g, SF.WATER_Y - 2) + d.scale * 0.4;
    if (d.y < gy && !this.space) {
      if (g < SF.WATER_Y) { this.spawnWaterSplash(d.x, SF.WATER_Y, d.z, 0.12 + d.scale * 0.14); d.active = false; return; }
      if (d.vy < -14) this.add(d.x, gy, d.z, { v: [0, 2, 0], s0: d.scale * 1.5, s1: d.scale * 6, life: 0.8, c: this.soil(d.x, d.z) || [0.5, 0.55, 0.6], a: 0.35, drag: 1 });
      d.y = gy; d.vy = Math.abs(d.vy) * 0.34; d.vx *= 0.6; d.vz *= 0.6; d.vrx *= 0.5; d.vry *= 0.5; d.vrz *= 0.5;
    }
    if (d.trail && d.age < 1.7) { const W = this.world(), air = W.air && !this.space; this.trail(d.key, d.x, d.y, d.z, { w0: 0.16 + d.scale * 0.34, w1: air ? 0.8 + d.scale * 1.5 : 0.1 + d.scale * 0.3, life: air ? 1.5 : 0.34, c: W.smoke, a: air ? 0.80 : 0.6, hot: 1.05 - d.age * (air ? 0.35 : 0.2), cool: air ? 0.30 : 0.5, step: air ? 1.5 : 1.0 }); }      // a streamer of smoke, hot at the head
  };

  // ---- standing fires: key -> { x, y, z, size (footprint radius), fire 0..1, smoke 0..1, ttl seconds (Infinity = until removed) }
  P.setFire = function (key, f) { if (f) this.fires.set(key, Object.assign(this.fires.get(key) || { t: rnd() * 0.2 }, f)); else this.fires.delete(key); };
  // a fire as bodies of gas: they burn as long as somebody says so
  P._body = function (f, G, W, fire, fade, dt) {
    const s = f.size, set = (k, o) => { let g = f[k]; if (!g || g.gone) g = f[k] = G.add(o); if (g) { g.keep = 0.3; g.x = f.x; g.y = f.y - 0.3; g.z = f.z; g.heat = o.heat; } };
    if (f.smoke > 0.25) set('col', { take: 'column', x: f.x, y: f.y, z: f.z, size: s * 5.2, rate: 34 / Math.sqrt(s * 5.2), smoke: W.smoke, heat: 0.45 + 0.65 * fire, lean: 0.45 }); if (fire > 0.35) set('fla', { take: 'flame', x: f.x, y: f.y, z: f.z, size: s * 3.0, rate: 46 / Math.sqrt(s * 3.0), smoke: W.smoke, heat: 0.55 + 0.45 * fire, lean: 0.25 });
  };
  P._fires = function (dt) {
    const W = this.world(), G = this.gas && W.air && this.gas.has('column') ? this.gas : null;
    // ULTRA: the nearest dozen are bodies of gas: a black column with fire at its foot, flames beside it. Who is near is looked up three times a second
    if (G && (this._near = (this._near || 0) - dt) < 0) { this._near = 0.35; const L = [...this.fires.values()]; for (const f of L) f.far = Math.hypot(this.near(f.x - this.cx), f.y - this.cy, this.near(f.z - this.cz)) - f.size * 8; L.sort((a, b) => a.far - b.far).forEach((f, i) => { f.body = i < 12 && f.far < 760; }); }
    for (const [key, f] of this.fires) {
      f.ttl -= dt; if (f.ttl <= 0) { this.fires.delete(key); continue; }
      const d = Math.hypot(this.near(f.x - this.cx), this.near(f.z - this.cz)); if (d > 900) continue;
      const fade = Math.min(1, f.ttl / 8), fire = f.fire * fade, s = f.size, body = G && f.body; if (body) this._body(f, G, W, fire, fade, dt); f.t -= dt * (d > 350 ? 0.5 : 1); if (fire > 0.05 && d < 260) this.glow(f.x, f.y + s * 0.5, f.z, 20 + s * 5, W.light[0], W.light[1], W.light[2], 1.5 * fire * (0.75 + 0.25 * Math.sin(f.ttl * 23 + f.x))); if (f.t > 0) continue; f.t = 0.085 + rnd() * 0.06;
      if (body) { if (fire > 0.05 && rnd() < 0.4) this.sparks(f.x + spread(s * 0.4), f.y + s * 0.5, f.z + spread(s * 0.4), 1, 9 + s, 0.13, W.spark, 1.8, 2.0, { grav: 1 }); if (f.smoke * fade > 0.2 && rnd() < 0.30) this.add(f.x + 0.95 * s + spread(s * 0.7), f.y + s * 4.6, f.z + 0.55 * s + spread(s * 0.7), { v: [2.2 + spread(1.2), 7 + rnd() * 3, 1.2 + spread(1.2)], s0: s * 2.6, s1: s * (6.2 + rnd() * 2.4), life: 6 + rnd() * 3, c: W.smoke, a: 0.46 * f.smoke, grav: -0.3, drag: 0.22, f0: 0.30, fin: 1.1 }); continue; }      // (over its top the smoke goes on as puffs that drift away)
      if (fire > 0.05) {
        this.add(f.x + spread(s * 0.5), f.y + rnd() * s * 0.2, f.z + spread(s * 0.5), { v: [spread(1.2), (3.4 + rnd() * 4) * (0.6 + s * 0.06), spread(1.2)], s0: s * (0.34 + rnd() * 0.25), s1: s * (0.70 + rnd() * 0.4), life: 0.75 + rnd() * 0.5, c: W.smoke, a: 0.85, grav: -5, drag: 0.6, heat: 1.05 * (0.6 + 0.4 * fire), cool: 0.80, f1: 0.8 });
        if (rnd() < 0.25) this.sparks(f.x + spread(s * 0.4), f.y + s * 0.3, f.z + spread(s * 0.4), 1, 9 + s, 0.14, W.spark, 1.6, 2.0, { grav: 2 });
      }
      if (rnd() < 0.55 * f.smoke * fade + 0.04) this.add(f.x + spread(s * 0.35), f.y + s * 0.45, f.z + spread(s * 0.35), { v: [1.4 + spread(1.2), 8 + rnd() * 4 + s * 0.25, 0.8 + spread(1.2)], s0: s * 0.7, s1: s * (2.6 + rnd() * 1.4), life: 4.6 + rnd() * 2.6, c: W.smoke, a: 0.66 * (0.5 + 0.5 * f.smoke), grav: -0.4, drag: 0.28, f0: 0.12 });
    }
  };
})(window);
