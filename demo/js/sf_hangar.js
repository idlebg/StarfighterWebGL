// sf_hangar.js — the pilot's own ship: what it is worth, how crystals make it better, how it is kept (invented; T-051). Pure
// functions on plain records, no DOM, no SF.rng. sf_crystals.js calls the XP part, sf_main.js loads and saves, sf_menu_ship.js shows.
//
//   a kept ship: { v, laser, shields, engine, control, stock: { atg, ata, bomb, beam, multi, mine, ecm }, pods,
//                  xp: { laser, shields, engine, control, atg, ata, ecm }, rack: [4], cheat }
//   SF.hangar.bare()                 the ship everybody starts with in CLASSIC and MODERN
//   SF.hangar.clean(any)             checked and clamped, or null when it is no ship at all
//   SF.hangar.load() / save(s)       this browser's ('idleStarF.ship')
//   SF.hangar.perf(s)                -> a performance block for SF.Game; fit(game, s): pods, rack, XP into a running game
//   SF.hangar.read(game, kept)       the ship as it flies now (the normal one while the megaship is on)
//   SF.hangar.better(a, b)           value by value the better of two: failing makes nobody weaker
//   SF.hangar.gain(perf, xp, id)     one crystal: fills a bar, gives the level or the stock. -> { name, have, need, level, up, text }
// ORIGINAL 1995 uses none of this: SF.resetPerformance() is its ship, and the kept one stays as it is.
(function (root) {
  'use strict';
  const SF = root.SF, STORE = 'idleStarF.ship', VERSION = 1;
  const LEVELS = ['laser', 'shields', 'engine', 'control'], LOW = { laser: 0, shields: 1, engine: 0, control: 0 }, TOP = 7;
  // key, name, weapon id (sf_crystals.js W), the most that is kept
  const STOCKS = [['atg', 'ATG MISSILES', 1, 999], ['ata', 'ATA MISSILES', 2, 999], ['bomb', 'MEGA BOMBS', 3, 999], ['beam', 'BEAM LASER', 4, 9999], ['multi', 'MULTI MISSILES', 5, 999], ['mine', 'MINES', 6, 999], ['ecm', 'ECM', 7, 999]];
  // crystals for the next level: from level 0, 1, .. 6. A bar of missiles: how many crystals, what they give
  const COST = [3, 4, 5, 7, 9, 12, 15];
  const BAR = { atg: { need: 3, give: 10, weapon: 1, name: 'ATG' }, ata: { need: 3, give: 10, weapon: 2, name: 'ATA' }, ecm: { need: 3, give: 5, weapon: 7, name: 'ECM' } };
  // crystal id (SF.CRYSTAL_NAMES) -> what it fills; null: the lowest of the four levels
  const FILLS = [null, 'laser', 'engine', 'shields', 'atg', 'ata', 'ecm', 'control', null];
  const int = (v, lo, hi, d) => { v = Math.floor(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
  const get = (P, k) => (k === 'laser' ? P.weapons[0] : P[k]), set = (P, k, v) => { if (k === 'laser') P.weapons[0] = v; else P[k] = v; };
  const noXp = () => ({ laser: 0, shields: 0, engine: 0, control: 0, atg: 0, ata: 0, ecm: 0 });
  const lowest = (P) => LEVELS.slice().sort((a, b) => get(P, a) - get(P, b) || LEVELS.indexOf(a) - LEVELS.indexOf(b))[0];

  const H = SF.hangar = {
    LEVELS, STOCKS, COST, BAR, FILLS, TOP, LOW, STORE, noXp,
    need: (level) => (level >= TOP ? 0 : COST[Math.max(0, level)]),
    bare() { return { v: VERSION, laser: 0, shields: 1, engine: 0, control: 0, stock: { atg: 0, ata: 0, bomb: 0, beam: 0, multi: 0, mine: 0, ecm: 0 }, pods: 0, xp: noXp(), rack: [0, 0, 0, 0], cheat: false }; },
    clean(s) {
      if (!s || typeof s !== 'object' || Array.isArray(s) || !LEVELS.some((k) => Number.isFinite(s[k]))) return null;
      const o = H.bare(), st = s.stock && typeof s.stock === 'object' ? s.stock : {}, xp = s.xp && typeof s.xp === 'object' ? s.xp : {};
      for (const k of LEVELS) { o[k] = int(s[k], LOW[k], TOP, LOW[k]); o.xp[k] = o[k] >= TOP ? 0 : int(xp[k], 0, H.need(o[k]) - 1, 0); }
      for (const [k, , , max] of STOCKS) o.stock[k] = int(st[k], 0, max, 0);
      for (const k in BAR) o.xp[k] = int(xp[k], 0, BAR[k].need - 1, 0);
      o.pods = int(s.pods, 0, 4, 0); o.rack = [0, 1, 2, 3].map((i) => int(Array.isArray(s.rack) ? s.rack[i] : 0, 0, 8, 0)); o.cheat = s.cheat === true;
      return o;
    },
    load() { let s = null; try { s = JSON.parse(root.localStorage.getItem(STORE) || 'null'); } catch (e) { s = null; } return H.clean(s) || H.bare(); },
    save(s) { try { root.localStorage.setItem(STORE, JSON.stringify(H.clean(s) || H.bare())); return true; } catch (e) { return false; } },
    copy: (s) => JSON.parse(JSON.stringify(s)),
    perf(s) { const w = [s.laser, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; for (const [k, , id] of STOCKS) w[id] = s.stock[k]; return { engine: s.engine, control: s.control, shields: s.shields, weapons: w }; },
    // a mission with special_setup (E/5, M/1, H/3 ..) flies its own ship (control_startmission). The kept one waits: only the bars of
    // the crystals go to it (bonus.home, a performance block nobody flies)
    lent: (game) => !!(game.mm && game.mm.data.specialSetup === 1),
    // the rest of the kept ship, once the game is there. Pods take a place in the ships list each, as add_wing_pod does
    fit(game, s) {
      const b = game.bonus, sh = game.ship; if (H.lent(game)) { b.home = H.perf(s); b.xp = Object.assign(noXp(), s.xp); b.cheat = false; return; }
      b.home = null; b.pickups = s.rack.slice(); b.xp = Object.assign(noXp(), s.xp); b.cheat = !!s.cheat;
      while (sh.podCount() < s.pods && sh.addWingPod()) { /* one more */ }
    },
    // change the levels and stocks of a ship that is flying (the SHIP page in the pause menu)
    apply(game, s) {
      if (game.bonus.home) { game.bonus.home = H.perf(s); game.bonus.xp = Object.assign(noXp(), s.xp); return; }
      const sh = game.ship, P = sh.normalPerf || sh.perf, Q = H.perf(s), more = Math.max(0, (Q.shields - P.shields) << 5);
      P.engine = Q.engine; P.control = Q.control; P.shields = Q.shields; for (let i = 0; i <= 7; i++) P.weapons[i] = Q.weapons[i];
      if (!sh.normalPerf && sh.shields > 0) sh.shields = Math.min(P.shields << 5, sh.shields + more);
      if (!sh.normalPerf && sh.podCount() !== s.pods) { if (sh.podCount() > s.pods) sh.deleteWingPods(); while (sh.podCount() < s.pods && sh.addWingPod()) { /* one more */ } } else if (sh.normalPerf) P.weapons[11] = s.pods;
      game.bonus.pickups = s.rack.slice(); game.bonus.xp = Object.assign(noXp(), s.xp); game.bonus.cheat = !!s.cheat;
    },
    read(game, kept) {
      const sh = game.ship, b = game.bonus, P = b.home || sh.normalPerf || sh.perf, o = H.bare();
      for (const k of LEVELS) o[k] = get(P, k); for (const [k, , id] of STOCKS) o.stock[k] = P.weapons[id];
      o.xp = Object.assign(noXp(), b.xp); if (b.home) { o.pods = kept.pods; o.rack = kept.rack.slice(); o.cheat = kept.cheat; return H.clean(o); }
      o.pods = sh.normalPerf ? P.weapons[11] : sh.podCount(); o.rack = b.pickups.slice(); o.cheat = !!b.cheat;
      return H.clean(o);
    },
    better(a, b) {
      const o = H.copy(a);
      for (const k of LEVELS) if (b[k] > a[k]) { o[k] = b[k]; o.xp[k] = b.xp[k]; } else if (b[k] === a[k]) o.xp[k] = Math.max(a.xp[k], b.xp[k]);
      for (const [k] of STOCKS) o.stock[k] = Math.max(a.stock[k], b.stock[k]); for (const k in BAR) o.xp[k] = Math.max(a.xp[k], b.xp[k]);
      o.pods = Math.max(a.pods, b.pods); const n = (s) => s.rack.filter(Boolean).length; o.rack = (n(b) >= n(a) ? b : a).rack.slice(); o.cheat = !!(a.cheat || b.cheat);
      return H.clean(o);
    },
    full(s) { const o = H.copy(s); for (const k of LEVELS) { o[k] = TOP; o.xp[k] = 0; } o.stock = { atg: 99, ata: 99, bomb: 30, beam: 999, multi: 50, mine: 50, ecm: 50 }; o.pods = 4; return o; },

    // ---- the honest help for a weak ship (T-051): which level in all four a mission asks for. Measured with the pilot who really flies
    // (node tools/aid_metrics.js --level=0,2,3,4,5,7), looked over by hand with the robot of tests/missions_play_test.js --levels; everything
    // that is not here: any ship. So are all eleven missions in space: ten are won with the bare ship, and in H/8 it is not the ship
    // that decides (400 flights each: level 0 51 of 100, level 4 58)
    ADVICE: { 'T/14': 3, 'E/7': 2, 'E/14': 3, 'E/15': 2, 'M/3': 2, 'M/9': 5, 'M/10': 3, 'M/13': 5, 'H/2': 3, 'H/4': 3, 'H/6': 4, 'H/7': 3, 'H/11': 3, 'H/13': 3, 'H/14': 5, 'H/15': 4 },
    // with the full damage of 1995 (CLASSIC) five of the eleven in space ask for a ship. Won of 12 flights with level 0, 2, 4, 6: T/8 6 10 12 12, E/12 0 0 9 11,
    // M/6 0 0 11 12, H/10 0 0 7 12, H/12 0 0 1 7; H/8 with none of them
    FULL: { 'T/8': 2, 'E/12': 4, 'M/6': 4, 'H/10': 5, 'H/12': 6 },
    advice: (m) => (!m || m.specialSetup === 1 ? 0 : Math.max(H.ADVICE[m.id] || 0, SF.combatOptions && SF.combatOptions.playerDamageScale >= 1 ? H.FULL[m.id] || 0 : 0)),
    // how often a mission is won without help, in percent, with a ship of level 0, 2, 3, 4, 5 in its four parts: the test pilot, who flies as a person does, six
    // flights each (node tools/aid_metrics.js --level=0,2,3,4,5 --n=6 --odds, and --mode=classic). What is not here is won nearly always
    ODDS: {
      modern: { 'T/14': [33, 58, 58, 58, 58], 'E/3': [17, 58, 58, 67, 67], 'E/4': [67, 100, 100, 100, 100], 'E/10': [67, 100, 100, 100, 100], 'E/14': [33, 100, 100, 100, 100], 'M/1': [0, 0, 0, 0, 0], 'M/3': [67, 83, 94, 94, 94], 'M/9': [0, 0, 0, 0, 17], 'M/13': [0, 0, 33, 67, 67], 'H/2': [33, 42, 42, 58, 58], 'H/4': [50, 67, 100, 100, 100], 'H/6': [17, 39, 39, 39, 50], 'H/8': [33, 33, 83, 92, 92], 'H/11': [0, 0, 0, 0, 0], 'H/13': [67, 92, 92, 100, 100], 'H/14': [0, 17, 50, 50, 100] },
      classic: { 'T/1': [50, 100, 100, 100, 100], 'T/2': [50, 83, 100, 100, 100], 'T/4': [33, 33, 33, 33, 50], 'T/5': [0, 100, 100, 100, 100], 'T/6': [33, 62, 62, 62, 62], 'T/7': [25, 25, 78, 78, 78], 'T/8': [75, 75, 92, 92, 100], 'T/9': [50, 67, 83, 100, 100], 'T/10': [0, 0, 0, 0, 33], 'T/11': [17, 58, 58, 92, 92], 'T/12': [50, 78, 78, 78, 100], 'T/13': [0, 50, 67, 67, 83], 'T/14': [0, 0, 0, 0, 0], 'T/15': [0, 67, 67, 67, 83], 'E/1': [8, 8, 50, 83, 100], 'E/2': [67, 83, 83, 83, 83], 'E/3': [0, 0, 0, 0, 0], 'E/4': [0, 0, 0, 0, 17], 'E/6': [0, 0, 33, 50, 83], 'E/7': [0, 8, 8, 67, 83], 'E/8': [17, 17, 67, 83, 100], 'E/9': [0, 0, 17, 17, 17], 'E/10': [0, 0, 17, 17, 17], 'E/11': [17, 17, 67, 75, 75], 'E/12': [0, 0, 67, 83, 100], 'E/13': [72, 72, 72, 92, 92], 'E/14': [0, 0, 0, 0, 0], 'E/15': [6, 6, 6, 33, 67], 'M/1': [0, 0, 0, 0, 0], 'M/3': [0, 6, 6, 6, 83], 'M/4': [0, 0, 0, 33, 50], 'M/6': [0, 33, 83, 83, 83], 'M/7': [33, 33, 33, 50, 83], 'M/8': [0, 17, 50, 67, 83], 'M/9': [0, 0, 0, 0, 0], 'M/10': [0, 0, 0, 0, 0], 'M/13': [0, 0, 0, 0, 0], 'M/14': [0, 0, 0, 0, 0], 'M/15': [0, 0, 0, 17, 17], 'H/1': [50, 50, 50, 67, 67], 'H/2': [0, 0, 0, 0, 0], 'H/4': [0, 0, 0, 0, 0], 'H/5': [0, 0, 0, 33, 33], 'H/6': [0, 0, 0, 0, 0], 'H/7': [0, 0, 0, 0, 0], 'H/8': [0, 17, 22, 22, 22], 'H/9': [0, 0, 17, 50, 50], 'H/10': [0, 0, 50, 50, 83], 'H/11': [0, 0, 0, 0, 0], 'H/12': [0, 0, 0, 17, 33], 'H/13': [0, 0, 0, 0, 0], 'H/14': [0, 0, 0, 0, 0], 'H/15': [0, 0, 0, 33, 50] },
    },
    odds: (m) => (!m ? null : H.ODDS[SF.combatOptions && SF.combatOptions.playerDamageScale >= 1 ? 'classic' : 'modern'][m.id] || null),
    chance(m, s) { const T = H.odds(m); if (!T) return 1; if (m.specialSetup === 1) return T[0] / 100;      // (a ship that is lent)
      const X = [0, 2, 3, 4, 5], l = LEVELS.reduce((q, k) => q + Math.min(5, s[k]), 0) / LEVELS.length; let i = 0; while (i < 3 && l > X[i + 1]) i++; return (T[i] + (T[i + 1] - T[i]) * Math.min(1, (l - X[i]) / (X[i + 1] - X[i]))) / 100; },
    // the lowest level that wins it three times out of four; 0: any ship, or none of them
    enough(m) { const T = H.odds(m), i = T && m.specialSetup !== 1 ? T.findIndex((v) => v >= 75) : 0; return i > 0 ? [0, 2, 3, 4, 5][i] : 0; },
    weak: (s, level) => LEVELS.filter((k) => s[k] < level),
    // up to six crystals in a line ahead of a ship below that level: pairs that make a recipe each, for what is missing most. SF.rng: two draws
    // each, as add_bonus does. -> how many
    supply(game, level) {
      const sh = game.ship, P = sh.normalPerf || sh.perf, want = {}, line = [], PAIR = { shields: [3, 3], laser: [1, 1], engine: [4, 3], control: [1, 3] };
      for (const k of LEVELS) want[k] = level - get(P, k);
      while (line.length < 6) { const k = ['shields', 'laser', 'engine', 'control'].sort((a, b) => want[b] - want[a])[0]; if (want[k] <= 0) break; want[k]--; line.push.apply(line, PAIR[k]); }
      const a = SF.rotToRad(sh.x_rot), P24 = 16777216; let n = 0;
      line.forEach((id, i) => {
        const d = 9 + i * 2.6, x = SF.wrap(sh.x - Math.sin(a) * d), y = SF.wrap(sh.y - Math.cos(a) * d), z = game.world.space ? sh.z : Math.max(sh.z, game.world.findHeight(x, y) / SF.STEPS_PER_CELL + 2);
        const b = game.bonus.addBonus(Math.round(x * P24) >>> 0, Math.round(y * P24) >>> 0, Math.round(z * P24), 0, 0, 0, id - 1); if (b) { b.shields = 255; b.age = 160; n++; }
      });
      return n;
    },

    // ---- XP. xp is changed in place; the performance block too when a bar is full. Which bar a crystal fills: FILLS; at level 7, and
    // for the dark one, the lowest of the four levels, so nothing is wasted
    target(P, id) { let k = FILLS[id]; if (BAR[k]) return k; if (!k || get(P, k) >= TOP) k = lowest(P); return get(P, k) >= TOP ? null : k; },
    gain(P, xp, id) {
      const k = H.target(P, id); if (!k) return null;
      if (BAR[k]) {
        const B = BAR[k], have = ++xp[k]; if (have < B.need) return { key: k, name: B.name, crystal: id, have, need: B.need, level: null, up: false, text: '' };
        xp[k] = 0; P.weapons[B.weapon] += B.give; return { key: k, name: B.name, crystal: id, have: B.need, need: B.need, level: null, up: true, text: '+' + B.give };
      }
      const was = get(P, k), need = H.need(was), have = ++xp[k], name = k.toUpperCase();
      if (have < need) return { key: k, name, crystal: id, have, need, level: was, up: false, text: '' };
      xp[k] = 0; set(P, k, was + 1); return { key: k, name, crystal: id, have: need, need, level: was + 1, up: true, text: H.next(k, was + 1).now };
    },
    // the bars for the HUD and the SHIP page
    bars(P, xp) { return LEVELS.map((k) => ({ id: k, name: k.toUpperCase(), crystal: FILLS.indexOf(k), level: get(P, k), have: xp[k], need: H.need(get(P, k)) })).concat(Object.keys(BAR).map((k) => ({ id: k, name: BAR[k].name, crystal: FILLS.indexOf(k), level: null, have: xp[k], need: BAR[k].need }))); },
    topSpeed: (n) => 128 * (20 + 4 * n) / 4096 * SF.TICK_HZ,
    turns(n) { const agile = !!(SF.flightOptions && SF.flightOptions.agileTurn), q = (1 + SF.controlLevel(n, agile) / 8) / (1 + SF.controlLevel(0, agile) / 8); return SF.steerOptions && SF.steerOptions.smoothSteer ? Math.pow(q, 0.75) : q; },
    // what a level is worth, in plain numbers: { now, next }
    next(k, level) { const t = H.worth[k]; return { now: t(level), next: level < TOP ? t(level + 1) : '' }; },
    worth: {
      shields: (n) => (n << 5) + ' shield points',
      // level flight at full thrust: 20 + 4 x engine a tick against a drag of speed >> 7 (ship_control)
      engine: (n) => 'top speed ' + H.topSpeed(n).toFixed(1) + ' cells/s',
      control: (n) => (n ? 'turns ' + Math.round((H.turns(n) - 1) * 100) + ' % quicker' : 'turns slowly'),
      laser: (n) => { const b = SF.LASER_LEVELS[n]; return (b.length > 1 ? b.length + ' beams' : 'one beam') + ', strength ' + b.reduce((a, q) => a + q[1], 0); },
    },
  };

  // ---- the one ship of this browser through a flight (sf_main.js: app.keeper). While a flight with it runs, what is stored is the better of
  // "as it began" and "now", value by value: failing, dying, restarting or closing the page makes nobody weaker. A finished mission stores
  // the ship as it is. Scripted scenes, watched battles and ORIGINAL 1995 never start one
  class Keeper {
    constructor() { this.ship = H.load(); this.game = null; this.begin = null; this.marked = false; }
    get on() { return !!(SF.hangarOptions && SF.hangarOptions.keepShip); }
    get flying() { return !!this.game; }
    perf() { return H.perf(this.ship); }
    start(game) { this.begin = H.copy(this.ship); this.marked = this.ship.cheat && !H.lent(game); this.game = game; H.fit(game, this.ship); }
    // once a flight, as soon as the ship flies by itself (sf_main.js, every tick): -> crystals put out, or 0
    supply(level) {
      const g = this.game; if (!g || !this.on || this.supplied === g || H.lent(g)) return 0;
      if (g.combat.status.status !== 'continue' || g.ship.shields <= 0 || (g.mm && g.mm.dock && g.mm.dock.status !== 0)) return 0;
      this.supplied = g; return H.supply(g, level);
    }
    now() { return this.game && this.on ? H.read(this.game, this.ship) : H.copy(this.ship); }
    sync(won) {
      if (!this.game || !this.on) return; const now = H.read(this.game, this.ship), s = won ? now : H.better(this.begin, now);
      if (JSON.stringify(s) !== JSON.stringify(this.ship)) { this.ship = s; H.save(s); }
    }
    stop(won) { this.sync(won); this.game = null; }
    // the SHIP page: at once, also in the air
    set(s) { this.ship = H.clean(s) || H.bare(); H.save(this.ship); if (this.game && this.on) { this.begin = H.copy(this.ship); if (this.ship.cheat && !H.lent(this.game)) this.marked = true; H.apply(this.game, this.ship); } }
    // what a flight has brought: [[name, from, to], ..] (the debrief)
    news() { if (!this.game || !this.on) return []; const a = this.begin, b = H.read(this.game, this.ship); return LEVELS.filter((k) => a[k] !== b[k]).map((k) => [k.toUpperCase(), a[k], b[k]]); }
  }
  SF.ShipKeeper = Keeper;
})(typeof window !== 'undefined' ? window : globalThis);
