// sf_audio_director.js — what the studio sound set plays, and where (phase 4). Reads the game's event lists once a
// tick, before sf_main.js drains them (the one hook line in sf_main tick(): app.audio.tick(app)), and the game's
// state every render frame (engine, warnings, beam, missiles, big ships, wreck fires, sea spray, the planet's bed).
// What happened to the pilot himself comes from app.events (sf_aim.js): near misses, a missile that lost him, a new level.
// Menus are heard from the #sf-front element and the keys, so sf_frontend.js stays untouched.
// Sound ids are tools/sound_recipes.py's (docs/audio/SOUND_CATALOG.json). Which original sound each one stands for is
// in the catalog's `original` field (SF_Sound.c, Sound_Control.c). Positions and timing are cosmetic: Math.random,
// never SF.rng, and nothing here writes to the game.
(function (root) {
  'use strict';
  const SF = root.SF = root.SF || {};
  const P24 = 16777216;
  // D major pentatonic from A5 for the crystal colours 1..8 (invented)
  const CRYSTAL_STEPS = [0, 0, 2, 5, 7, 9, 12, 14, 17];
  const BED = { 0: 'amb.earth', 1: 'amb.sea', 2: 'amb.chem', 3: 'amb.warrior', 4: 'amb.space', 5: 'amb.death' };
  // invented: a call that comes again and again (MAYDAY nine times in 45 seconds of a battle) hides what is new: not twice in twelve seconds, neither its words
  // (sf_effects.js) nor its sound. Asked twice in one tick it says the same. ORIGINAL says all of them
  const said = new Map();
  SF.isNews = function (text, tick) {
    if (!/^(MAYDAY|ENEMY RADAR LOCK|PARACHUTE DROP|ENEMY FIGHTER LAUNCHED|WARNING ! (INCOMING|MOTHERSHIP UNDER))/.test(text) || !(SF.uiOptions && SF.uiOptions.newHud)) return true;
    const k = said.get(text); if (k != null && tick > k && tick - k < 300) return false; said.set(text, tick); return true;
  };
  // the warnings, one speaker at a time: rank, and how many ticks each holds the floor (see warn())
  const WARN = { 'warn.pullup': [3, 17], 'warn.incoming': [2, 25], 'warn.close': [1, 6], 'warn.alert': [1, 14], 'warn.lock': [0, 9] };
  // invented: when a missile may speak (closing()). In cells: NEAR, from here on it is dangerous; HIT, what passes nearer than this hits him. In ticks: SOON, so long before the hit comes its
  // second, higher call; the pauses: PAUSE after any call, SIREN after the siren, CROWD after either of them while more than two are on their way; HIGH between two high calls, but one that
  // hits within LATE ticks waits only URGENT, and there is never a third within TWO
  const CLOSE = { NEAR: 20, SOON: 25, HIT: 0.45, PAUSE: 75, CROWD: 112, SIREN: 50, HIGH: 38, LATE: 10, URGENT: 12, TWO: 50 };
  // decoded first, in the background, after the first gesture (the rest decode on first use)
  const EARLY = ['wpn.laser.1', 'wpn.laser.2', 'wpn.laser.3', 'imp.ground', 'imp.water', 'imp.object', 'imp.hull', 'imp.thud',
    'exp.s', 'exp.m', 'exp.l', 'exp.far', 'eng.whine', 'eng.roar', 'eng.burner', 'eng.air', 'eng.cabin', 'ui.move', 'ui.ok',
    'ui.back', 'ui.toggle', 'ui.ready', 'amb.menu', 'enm.gun', 'enm.sam', 'warn.incoming', 'pick.crystal', 'wpn.missile',
    'ui.msg', 'deb.bits', 'exp.player', 'ship.respawn', 'imp.scrape', 'imp.missile', 'ui.pause.in', 'ui.pause.out', 'warn.lock', 'warn.close', 'warn.pullup', 'cue.hit', 'cue.kill',
    'enm.fighter.laser', 'enm.fighter.engine', 'enm.fighter.flyby', 'enm.fighter.launch'];

  // keys seen before sf_frontend's capture handler stops them (this file loads first, so this listener runs first)
  const keys = { code: '', t: -1 };
  if (typeof root.addEventListener === 'function') {
    root.addEventListener('keydown', (e) => { if (!e.repeat) { keys.code = e.code; keys.t = now(); } }, true);
  }
  function now() { return (root.performance || Date).now(); }

  // invented, read only: does missile m hit him (P, his record) if he goes on as he flies now, turning by `turn` radians a tick? It is flown ahead as airToAirControl does it
  // (sf_weapons.js): it turns towards him and gets faster. -> in how many ticks (at most `most`), or 0. Most missiles miss (19 of 20 in H/14); a straight line knows the
  // hit 0.4 s before, this 0.85 s
  const TF = [0, 0, 0], FULL = 1 << 20, RIM = 64 << 10;
  function hitsIn(m, P, turn, most) {
    const c = Math.cos(turn), s = Math.sin(turn), K = Math.PI * 2 / FULL, rate = (d) => { if (d > FULL / 2) d -= FULL; else if (d < -FULL / 2) d += FULL; return d > RIM ? RIM : d < -RIM ? -RIM : d; };
    let x = m.x, y = m.y, z = m.z, xr = m.xr, yr = m.yr, xc = m.xc | 0, yc = m.yc | 0, v = m.speed, X = P.x, Y = P.y, Z = P.z, vx = P.xv, vy = P.yv, ox = ((x - X) | 0) / P24, oy = ((y - Y) | 0) / P24, oz = (z - Z) / P24, was = Math.hypot(ox, oy, oz);
    if (was > most * (v / 4096 + Math.hypot(vx, vy, P.zv) / P24 + 0.15)) return 0;      // (too far away to be here in time)
    for (let n = 1, end = Math.min(most, m.shields); n <= end; n++) {
      SF.targetFinderFull(x, y, z, X, Y, Z, TF); xc += rate(TF[0] - xr); yc += rate(TF[1] - yr); xc -= xc >> 2; yc -= yc >> 2; xr = (xr + (xc >> 4)) & (FULL - 1); yr = (yr + (yc >> 4)) & (FULL - 1); v += 48; v -= v >> 7;
      const l = v * 4096, f = Math.cos(yr * K) * l; x -= Math.sin(xr * K) * f; y -= Math.cos(xr * K) * f; z += Math.sin(yr * K) * l;
      const t = vx * c - vy * s; vy = vx * s + vy * c; vx = t; X += vx; Y += vy; Z += P.zv;
      // the closest place on its way of this tick, seen from him
      const dx = ((x - X) | 0) / P24, dy = ((y - Y) | 0) / P24, dz = (z - Z) / P24, ex = dx - ox, ey = dy - oy, ez = dz - oz, q = ex * ex + ey * ey + ez * ez, u = q > 1e-9 ? Math.max(0, Math.min(1, -(ox * ex + oy * ey + oz * ez) / q)) : 1;
      if (Math.hypot(ox + ex * u, oy + ey * u, oz + ez * u) < CLOSE.HIT) return n; const now = Math.hypot(dx, dy, dz); if (now > was) return 0; was = now; ox = dx; oy = dy; oz = dz;      // (past him: it needs longer than that to turn round)
    }
    return 0;
  }

  class AudioDirector {
    constructor(mixer) {
      this.m = mixer; this.bank = mixer.bank;
      this.ticked = false; this.inTick = false;
      this.loops = {};                     // name -> voice
      this.bed = null; this.bedId = '';
      this.lock = { target: null, held: 0, fresh: false, tick: 0, seen: new Map() };
      this.floor = { rank: -1, until: 0 };                 // the warning that is speaking
      this.ground = { on: 0, off: 99, next: 0 };           // PULL UP: ticks with and without it, when the next whoop is due
      this.near = { list: [], said: new WeakMap(), last: -999, high: -999, two: -999, way: null }; this.siren = -999;      // the missiles that come for him (closing()): who has spoken (1: is near, 2: hits), when somebody did
      this.prev = { shields: false, beam: false, mapOpen: false, menu: '', dead: false };
      this.tmp = { x: 0, y: 0, z: 0 }; this.way = null; this.load = 0; this.rain = 0;      // which way he flew in the last tick, how hard he turns (turning()); how many shots pass him (answers())
      this.tracked = new Map();            // moving loop sources: key -> { voice, d (last distance), t }
      this.lastFrame = 0;
      this.front = null; this.frontScreen = ''; this.frontT = 0; this.mo = null;
      this.preload();
      this.watchFront();
    }
    // the common sounds first, then every other one-shot and loop (the planets' beds decode when they are needed)
    preload() { this.bank.preload(EARLY.concat(this.bank.ids().filter((i) => i.indexOf('amb.') !== 0 && EARLY.indexOf(i) < 0))); }

    // ----------------------------------------------------------------------------------------------- helpers
    scene(xp, yp, zp, app) {
      const o = { x: 0, y: 0, z: 0 };
      o.x = SF.sx(SF.unwrapNear(xp / P24, app.refX || 128));
      o.y = SF.sy(zp / P24);
      o.z = SF.sz(SF.unwrapNear(yp / P24, app.refY || 128));
      return o;
    }
    at(e, app) { return this.scene(e.x >>> 0, e.y >>> 0, Math.max(0, e.z | 0), app); }
    cells(p) { return this.m.dist(p) / SF.CELL; }
    play(id, o) { return this.m.play(id, o); }
    // a warning. While a more pressing one speaks, a lesser one is 9 dB quieter and the lock tone waits its turn (null). rank: another one than the table's
    // (nobody is flying while a battle is watched, app.watching: no warnings, no engine, no hull of one's own)
    warn(id, o, rank) {
      if (SF.app && SF.app.watching) return null;
      const F = this.floor, n = this.lock.tick, W = WARN[id], r = rank == null ? W[0] : rank, under = n < F.until && r < F.rank;
      if (under && r === 0) return null;
      const v = this.play(id, under ? Object.assign({}, o, { db: ((o && o.db) || 0) - 9 }) : o);
      if (v && id === 'warn.incoming') this.siren = n;
      if (v && !under) {
        F.rank = r; F.until = n + W[1];
        if (r > 0 && (this.m.voices || []).length >= 14) this.m.duck(-5, 0.4, 0.5);      // a heavy fight makes room for it
      }
      return v;
    }
    // where an attacker is heard: 1.5 cells from the ears in its direction, so only the side changes, not the level
    towards(owner, app) {
      const a = SF.attackerAt(owner); if (!a) return null;
      const x = SF.sx(SF.wrapDelta(a.x - app.ship.x)), z = SF.sz(SF.wrapDelta(a.y - app.ship.y)), l = Math.hypot(x, z), L = this.m.listener;
      if (!L || l < 0.5) return null;
      return { x: L.x + x / l * 12, y: L.y, z: L.z + z / l * 12 };
    }
    // the same for an answer (app.events: x, y, z in cells), above and below too
    beside(e, app) {
      const s = app.ship, L = this.m.listener, x = SF.sx(SF.wrapDelta(e.x - s.x)), y = SF.sy(e.z - s.z), z = SF.sz(SF.wrapDelta(e.y - s.y)), l = Math.hypot(x, y, z); if (!L || !(l > 0.01)) return null;
      return { x: L.x + x / l * 12, y: L.y + y / l * 12, z: L.z + z / l * 12 };
    }
    // a hit on the player's hull: in the middle, or from the attacker's side with the hit direction option
    hull(id, o, owner, app) {
      const p = SF.uiOptions && SF.uiOptions.hitDirection ? this.towards(owner, app) : null;
      return this.play(id, p ? Object.assign({ pos: p, dry: true }, o) : o || {});
    }
    // an explosion of a size class at a place: the near body, plus the far layer past ~60 cells. A blast that pushes the others down (duck, over) plays on the bus that stays up,
    // or it would push itself down with them; so does every sound below with a duck beside it
    boom(cls, p, o) {
      o = o || {};
      const d = this.cells(p);
      if (d > 45) this.play('exp.far', { pos: p, near: 6, db: Math.min(0, -6 + (d - 45) / 10) + (o.db || 0), maxSame: 3, rate: 0.95 + Math.random() * 0.1 });
      if (d < 140) this.play('exp.' + cls, { pos: p, near: o.near || 1.5, db: o.db || 0, maxSame: 6, rate: 0.94 + Math.random() * 0.12, bus: o.over || (o.duck && d < 20) ? 'hi' : 'sfx' });
      if (o.duck && d < 20) this.m.duck(o.duck, 0.25, 0.9);
      // so near that small pieces of it rattle on his hull, a moment later
      const app = SF.app, near = 9 + (cls === 'l' ? 4 : cls === 'xl' ? 14 : 0); if (d < near && app && !app.watching && app.ship && app.ship.shields > 0) this.play('imp.grit', { db: -15 + 13 * (1 - d / near), delay: 0.12 + d * 0.025, minGap: 0.16, maxSame: 2, rate: 0.92 + Math.random() * 0.16 });
    }
    sizeClass(size) { return size <= 2 ? 's' : size <= 5 ? 'm' : 'l'; }
    msg(kind) {
      if (kind === 'done') this.play('ui.objective');
      else if (kind === 'award') this.play('pick.award');
      else if (kind === 'warn') this.warn('warn.alert', { minGap: 0.6 });
      else if (kind === 'trap') this.play('pick.trap');
      else if (kind === 'target') this.play('ui.objective', { db: -4 });
      else this.play('ui.msg', { minGap: 0.12 });
    }

    // ----------------------------------------------------------------------------------------------- events
    tick(app) {
      this.ticked = true; this.inTick = true;
      Promise.resolve().then(() => { this.inTick = false; });   // sf_main's drains run in this same task
      const g = app.game; if (!g || !app.ship) return;
      this.ears(app);                                       // where the camera is now (a tick may run before a frame)
      this.shipEvents(app);
      this.laserEvents(app);
      this.destrEvents(app);
      this.bonusEvents(app);
      this.arsenalEvents(app);
      this.combatEvents(app);
      this.missionEvents(app);
      this.fighterEvents(app);
      this.answers(app);
      this.cues(app); this.closing(app);
      this.lockTone(app);
      this.turning(app);
    }
    // the siren for one more missile: while others are on their way already it says little that is new, so it waits, the longer the more there are (seconds). From three on: 8, at most 12 as its words
    crowd() { const n = this.near.list.length; return n ? Math.min(12, 2 + 2 * n) : 0.8; }
    // what happened to him (app.events) and has no sound by the simulation's own events
    answers(app) {
      const L = app.events, g = app.game; if (app.watching || !L || L.at !== g.ticks) return;      // (a list of another tick: he is not flying)
      this.rain *= 0.96;                                 // (over a base the shots rain: the more of them, the fewer are heard, or it is one long hiss)
      const inside = app.cam === 'cockpit', cue = !!(SF.uiOptions && SF.uiOptions.hitDirection);
      for (const e of L) {
        if (e.t === 'near') this.play(e.missile ? 'enm.near.missile' : 'enm.near', { pos: this.beside(e, app) || undefined, dry: true, db: e.missile ? -5 + 6 * e.power : -12 + 11 * e.power, minGap: (e.missile ? 0.15 : 0.07) + 0.05 * Math.min(8, this.rain++), maxSame: 3, rate: 0.93 + Math.random() * 0.14 });
        else if (e.t === 'hurt') { if (inside && e.by !== 'ground') this.play('glass.hit', { db: -13 + 13 * e.power, minGap: 0.2 }); }
        else if (e.t === 'lost') { if (cue) this.play('cue.evade', { db: e.left ? -5 : 0, minGap: e.left ? 4 : 0.6 }); }      // (while others still come it is no relief: now and then)
        else if (e.t === 'level') this.play('pick.level', { minGap: 0.3 });
      }
    }
    // how hard he turns: degrees a tick of his way through the air, times his speed (about 1 in a normal turn, 2 in the hardest)
    turning(app) {
      const s = app.ship, K = Math.PI * 2 / SF.ROT, h = s.x_dir * K, p = s.y_dir * K, c = Math.cos(p), x = Math.sin(h) * c, y = Math.cos(h) * c, z = Math.sin(p), w = this.way; let a = 0;
      if (w) { a = Math.acos(Math.max(-1, Math.min(1, x * w[0] + y * w[1] + z * w[2]))) * 180 / Math.PI; if (!(a < 12)) a = 0; w[0] = x; w[1] = y; w[2] = z; } else this.way = [x, y, z];
      this.load += (a * Math.min(1.4, Math.abs(s.speed || 0) / 2000) - this.load) * 0.3;
    }
    // the sounds of the gameplay options, each only while its own option is on
    cues(app) {
      const UO = SF.uiOptions || {}, H = app.hits, G = this.ground, n = this.lock.tick;
      if (UO.hitDirection && H && (H.hit || H.kill)) {   // the hit and kill marks (SF.playerHits): one of the two a tick
        const beam = !!(app.game.combat.beamOn && app.game.combat.beamOn());
        // a big one falls with a deeper bell; the tick of a hit climbs while the thing gets weaker (left, 1 .. 0), and is dull on a friend
        const E = app.events && app.events.at === app.game.ticks ? app.events : [], big = E.some((e) => e.t === 'kill' && e.big), hit = E.reduce((a, e) => (e.t === 'hit' && e.left != null && (!a || e.left < a.left) ? e : a), null), wrong = E.some((e) => (e.t === 'hit' || e.t === 'kill') && e.friend);
        if (H.kill) this.play('cue.kill', { minGap: 0.12, maxSame: 2, rate: wrong ? 0.6 : big ? 0.8 : 1, db: big ? 2 : 0 });
        else this.play('cue.hit', { minGap: beam ? 0.24 : 0.11, rate: (wrong ? 0.55 : hit ? 0.92 + 0.36 * (1 - hit.left) : 1) * (0.98 + Math.random() * 0.04) });
      }
      // a chain of houses that fall after one another: the same bell, softer, a step higher each time
      const ch = UO.hitDirection && !(H && H.kill) && app.events && app.events.at === app.game.ticks ? app.events.find((e) => e.chain) : null; if (ch) this.play('cue.kill', { minGap: 0.2, maxSame: 2, db: -6, rate: 1 + Math.min(14, ch.chain) * 0.035 });
      // PULL UP: from 1 s before the ground, after 2 ticks of it; a gap of up to 6 ticks (a ridge line) does not restart it
      const pu = UO.pullUpWarn && app.pullUp && app.pullUp.tti <= 1 ? app.pullUp : null;
      if (pu) { G.on++; G.off = 0; } else if (++G.off > 6) G.on = 0;
      if (pu && G.on >= 2 && n >= G.next) {
        const fast = pu.tti <= 0.6;
        if (this.warn('warn.pullup', { rate: fast ? 1.12 : 1 })) G.next = n + (fast ? 11 : 16);
      }
    }
    // invented: the missiles that come for him (SF.threats). Each says so once, from its side, when it is NEAR; in a crowd only the nearest one speaks, and then there is a
    // pause. One that will hit him within a second if he flies on like this calls once more, higher and twice: now is the time to turn, for a mine or the ECM. Who missed and
    // comes back may call again. (A blip every 4 to 11 ticks as long as anything was near: 144 a minute in H/14, the first one 0.6 s before the hit. tools/warn_metrics.js)
    closing(app) {
      const B = this.m.bank, C = this.near, P = app.proxy, n = this.lock.tick; if (!SF.threats || !B || !B.info || !B.info('warn.close') || app.watching || !(SF.uiOptions && SF.uiOptions.hitDirection) || P.suspended) { C.list.length = 0; C.way = null; return; }
      const L = SF.threats(app.game, P, C.list), way = Math.atan2(P.yv, P.xv); let turn = C.way == null ? 0 : way - C.way; C.way = way; turn -= Math.PI * 2 * Math.round(turn / Math.PI / 2); if (Math.abs(turn) > 0.3) turn = 0;
      if (!L.length) return; const away = (e) => ((e.x - P.x) | 0) * (e.xv - P.xv) + ((e.y - P.y) | 0) * (e.yv - P.yv) + (e.z - P.z) * (e.zv - P.zv) >= 0; let first = null, at = 0;
      for (const { e, d } of L) {
        if (d > 45) break; const said = C.said.get(e); if (away(e)) { if (said === 2) C.said.set(e, 1); continue; }
        const k = said === 2 ? 0 : hitsIn(e, P, turn, CLOSE.SOON); if (k && (!first || k < at)) { first = e; at = k; }
      }
      if (first && (n - C.high >= CLOSE.HIGH || (at <= CLOSE.LATE && n - C.high >= CLOSE.URGENT && n - C.two >= CLOSE.TWO))) {
        const o = { pos: this.at(first, app), near: CLOSE.NEAR, bus: 'hi', db: 1, rate: 1.4 }; C.said.set(first, 2); C.two = C.high; C.high = C.last = n; this.warn('warn.close', o, 2); this.warn('warn.close', Object.assign({}, o, { db: 3, delay: 0.09 }), 2); return;
      }
      const q = L[0], crowd = L.length > 2; if (q.d > CLOSE.NEAR || C.said.get(q.e) || away(q.e) || n - C.last < (crowd ? CLOSE.CROWD : CLOSE.PAUSE) || n - this.siren < (crowd ? CLOSE.CROWD : CLOSE.SIREN)) return;
      C.said.set(q.e, 1); C.last = n; this.warn('warn.close', { pos: this.at(q.e, app), near: CLOSE.NEAR, bus: 'hi' });
    }
    // the keys' own answers (sf_aim.js -> AudioEngine.cue): U, the next target. With a missile the lock tone follows when it is locked
    cue(name, app) {
      if (name === 'none') this.play('wpn.empty', { minGap: 0.1 });
      else if (name === 'same') this.play('ui.move', { minGap: 0.05 });
      else if (name === 'target') this.play('cue.target', { minGap: 0.05 });
      else if (name === 'laser') this.play('wpn.select', { rate: 0.75 });
    }
    // the lock: a new target (Draw_Land.c lock; LockOn.aiff is loaded but never played by the original), while a weapon
    // that locks is selected, as the HUD's brackets. The original's lock flickers between objects as the nose swings, so
    // a target speaks once it has been held for 3 ticks, and again only after 1.5 s without it
    lockTone(app) {
      const g = app.game, L = this.lock, n = ++L.tick, t = (g.ataSelected || g.atgSelected) && app.proxy ? app.proxy.target || null : null;
      if (t !== L.target) { const at = L.seen.get(t); L.target = t; L.held = 0; L.fresh = at === undefined || n - at > 37; }
      if (!t) return;
      if (++L.held >= 3 && L.fresh && this.warn('warn.lock', { minGap: 0.6 })) L.fresh = false;
      if (L.seen.size > 64) L.seen.clear();
      L.seen.set(t, n);
    }
    shipEvents(app) {
      if (app.watching) return;
      const W = SF.WEAPON || {};
      for (const e of app.ship.events) {
        switch (e.type) {
          case 'fire':
            if (e.shots) {                                   // LASER_SOUND, pitch 45..60 over the 8 levels (SF_Sound.c)
              const lv = Math.max(1, app.ship.perf.weapons[0] | 0), tier = lv <= 2 ? 1 : lv <= 4 ? 2 : 3, base = tier * 2 - 1;
              this.play('wpn.laser.' + tier, { rate: Math.pow(2, (lv - base) / 12) * (0.985 + Math.random() * 0.03), maxSame: 4 });
            } else if (e.weapon === W.ATG || e.weapon === W.ATA || e.weapon === W.MULTI_MISSILE) this.play('wpn.missile', { maxSame: 3 });
            else if (e.weapon === W.MINE) this.play('wpn.mine');
            else if (e.weapon === W.MEGA_BOMB) this.play('wpn.bomb');
            else if (e.weapon === W.ECM) { this.play('wpn.ecm', { bus: 'hi' }); this.m.duck(-4, 0.2, 0.6); }
            break;
          case 'thud': this.play('imp.thud', { minGap: 0.12 }); break;
          case 'dent': this.play('imp.scrape', { db: Math.min(0, -10 + ((e.impact != null ? e.impact : e.damage) | 0) / 4), minGap: 0.1 }); break;
          case 'downgrade': this.play('dmg.system'); break;
        }
      }
    }
    laserEvents(app) {
      const L = app.lasers; if (!L) return;
      let best = null, bd = 1e9, n = 0;
      for (const e of L.events) {
        if (e.type === 'object') { if (n++ < 2) this.play('imp.object', { pos: this.at(e, app), maxSame: 3, minGap: 0.04 }); continue; }
        if (e.type !== 'ground') continue;
        const p = this.at(e, app), d = this.m.dist(p);
        if (d < bd) { bd = d; best = { e, p }; }
      }
      if (best) {
        const e = best.e, sea = app.world.h(((e.x + 0x800000) >>> 0) >>> 24, ((e.y + 0x800000) >>> 0) >>> 24) < SF.FLOOR;
        this.play(sea ? 'imp.water' : 'imp.ground', { pos: best.p, db: -6 + Math.min(6, (e.power | 0)), maxSame: 4, minGap: 0.05, rate: 0.95 + Math.random() * 0.1 });
      }
    }
    destrEvents(app) {
      const D = app.destr; if (!D) return;
      let bits = 0;
      for (const e of D.events) {
        switch (e.type) {
          case 'explode': this.boom(this.sizeClass(e.size | 0), this.at(e, app), { duck: e.size >= 6 ? -5 : 0 }); break;
          case 'bitGround': if (bits++ < 2 && Math.random() < 0.6) this.play('deb.bits', { pos: this.at(e, app), maxSame: 3, minGap: 0.06 }); break;
          case 'knock': this.play('imp.object', { pos: this.at(e, app), maxSame: 3, minGap: 0.05 }); break;
          case 'sectionDie':
            // a piece of a fighter (or of the player's ship) bursts: a small bang and metal, not a tower's collapse
            if (e.sec && e.sec.kind === 'shipSection' && (e.sec.stype >> 4) < 2) { const p = this.at(e, app); this.play('exp.s', { pos: p, maxSame: 4, db: -3 }); this.play('deb.bits', { pos: p, maxSame: 3, minGap: 0.06 }); break; }
            this.play('deb.collapse', { pos: this.at(e, app), near: 2, maxSame: 2 }); break;
          case 'undermined': { const p = this.scene((e.ox * 2 + 1) * P24, (e.oy * 2 + 1) * P24, 0, app); this.play('deb.collapse', { pos: p, near: 2, maxSame: 2, db: -3 }); break; }
        }
      }
    }
    bonusEvents(app) {
      const B = app.bonus; if (!B) return;
      for (const e of B.events) {
        switch (e.type) {
          case 'pickup': this.play('pick.crystal', { rate: Math.pow(2, (CRYSTAL_STEPS[e.id | 0] || 0) / 12), maxSame: 3 }); break;
          case 'rack': if (e.award >= 0) this.play('pick.award', { delay: 0.12 }); break;
          case 'message': this.msg(e.kind === 'trap' ? 'trap' : 'msg'); break;
          case 'parachuteDrop': this.play('pick.chute', e.p ? { pos: this.at(e.p, app), near: 3 } : {}); break;
          case 'fountain': this.play('pick.fountain'); break;
        }
      }
    }
    arsenalEvents(app) {
      const A = app.game.arsenal; if (!A) return;
      const WT = SF.WEAPON_TYPE || {};
      for (const e of A.events) {
        switch (e.type) {
          case 'launch': {
            const w = e.e, mine = w.owner === app.proxy || w.owner === app.ship;
            if (w.type === WT.SAM_TO_AIR) this.play('enm.sam', { pos: this.at(w, app), near: 2, maxSame: 3 });
            else if (!mine && w.type === WT.AIR_TO_AIR) this.play('enm.sam', { pos: this.at(w, app), near: 2, maxSame: 3, rate: 1.08 });
            if (!mine && (w.target === app.proxy || w.target === app.ship) && (!SF.canReach || w.x == null || SF.canReach(w, app.proxy.x == null ? w : app.proxy, app.game))) this.warn('warn.incoming', { minGap: this.crowd() });
            break;
          }
          case 'impact': {
            const w = e.e, big = w.type === WT.MEGA_BOMB || w.type === WT.MINE, mega = w.type === WT.MEGA_BOMB;      // the mega bomb has the voice of a dying cruiser: nothing he carries is stronger
            this.boom(mega ? 'xl' : big ? 'l' : 'm', this.at(w, app), { near: mega ? 3 : 1.5, duck: mega ? -9 : big ? -6 : 0 });
            break;
          }
          case 'podFire': if (e.laser) this.play('wpn.pod.fire', { pos: this.at(e.laser, app), maxSame: 3, minGap: 0.05 }); break;
          case 'podAdded': this.play('wpn.pod.ready'); break;
        }
      }
    }
    combatEvents(app) {
      const C = app.game.combat; if (!C) return;
      for (const e of C.events) {
        switch (e.type) {
          case 'gunFire': if (e.laser) this.play('enm.gun', { pos: this.at(e.laser, app), near: 1.5, maxSame: 3, minGap: 0.05, rate: 0.96 + Math.random() * 0.08 }); break;
          case 'samWarning': case 'launchWarning': this.warn('warn.incoming', { minGap: this.crowd() }); break;
          case 'defencesActive': this.warn('warn.alert', { minGap: 0.6 }); break;
          case 'laserHit':
            if (e.player && app.watching) break;
            if (e.player) this.hull('imp.hull', { maxSame: 2, minGap: 0.06 }, e.owner, app);
            else this.play('imp.object', { pos: this.at(e, app), maxSame: 3, minGap: 0.05 });
            break;
          case 'missileHit':
            if (e.o && e.o.isPlayer) { this.hull('imp.missile', { bus: 'hi' }, e.m && e.m.owner, app); this.m.duck(-6, 0.3, 0.9); } else if (e.o) this.boom('m', this.at(e.o, app));
            break;
          case 'weaponDie': this.boom(e.mega ? 'l' : 's', this.at(e.e, app), { duck: e.mega ? -6 : 0 }); break;
          case 'playerDestroyed': if (!app.watching) { this.play('exp.player', { bus: 'hi' }); this.m.duck(-10, 0.6, 1.6); } break;
          case 'wreckBurst': if (Math.random() < 0.5) this.play('exp.s', { pos: this.at(e, app), db: -6, maxSame: 4 }); break;
          case 'respawn': if (!app.watching) this.play('ship.respawn'); break;
          case 'extraLife': this.play('pick.life'); break;
          case 'weaponSelected': this.play('wpn.select'); break;
          case 'click': this.play('wpn.empty', { minGap: 0.1 }); break;
          case 'beamStart': this.play('wpn.beam.start'); this.beam(true); this.prev.beam = true; break;
          case 'beamStop': this.beam(false); break;
          case 'missionCompleted': this.play('ui.complete', { minGap: 3 }); break;
          case 'missionFailed': case 'gameOver': this.play('ui.failed', { minGap: 3 }); break;
        }
      }
    }
    missionEvents(app) {
      const M = app.game.mm; if (!M) return;
      for (const e of M.events) {
        switch (e.type) {
          case 'message': if (SF.isNews(e.text, app.game.ticks)) this.msg(e.kind); break;
          case 'bigFire': if (e.ship && e.ship.kind === 'car') this.play('tank.gun', { pos: this.at(e.ship, app), near: 2, maxSame: 2, minGap: 0.1, rate: 0.95 + Math.random() * 0.10 }); else if (e.ship) this.play('enm.big', e.ship.kind === 'big' ? { pos: this.at(e.ship, app), near: 3, maxSame: 2, minGap: 0.1 } : { pos: this.at(e.ship, app), near: 1.5, maxSame: 2, minGap: 0.1, db: -4, rate: 1.3 }); break;      // (a satellite)
          case 'bigBump': this.play('imp.thud', { db: 2, minGap: 0.2, bus: 'hi' }); this.m.duck(-4, 0.2, 0.6); break;
          case 'dock': if (e.state === 'enter') this.play('ship.dock'); else if (e.state === 'exit') this.play('ship.launch'); break;
          case 'craftDestroyed': this.boom('m', this.at(e, app), { duck: -4 }); break;
          case 'bigShipDestroyed': this.boom('xl', this.at(e, app), { near: 4, duck: -9, over: true }); this.m.duck(-9, 0.8, 2.0); break;
          case 'timer': if (e.timer > 0 && e.timer <= 10) this.play('ui.timer', { rate: e.timer <= 3 ? 1.12 : 1 }); break;
          case 'failed': this.play('ui.failed', { minGap: 3 }); break;
        }
      }
    }
    // the enemy fighters (sf_fighters.js events; sf_main clears them after its own effects). Their lasers come by the
    // laser level's pitch; the south decks throw a fighter out at once, a runway one lights its burner when it takes off
    fighterEvents(app) {
      const F = app.game.fighters; if (!F) return;
      for (const e of F.events) {
        const s = e.ship; if (!s) continue;
        switch (e.type) {
          case 'patrol': this.warn('warn.alert', { minGap: 0.6 }); break;
          case 'launch': if (!e.runway) this.play('enm.fighter.launch', { pos: this.at(s, app), near: 3, maxSame: 2, rate: 0.97 + Math.random() * 0.06 }); break;
          case 'takeoff': this.play('enm.fighter.launch', { pos: this.at(s, app), near: 3, maxSame: 2, rate: 0.97 + Math.random() * 0.06 }); break;
          case 'fire': if (e.shots) this.play('enm.fighter.laser', { pos: this.at(s, app), near: 1.5, maxSame: 3, minGap: 0.045, db: s.target === app.proxy ? 0 : -3,
            rate: 0.94 + 0.035 * Math.min(6, (s.perf && s.perf.laserType) || 0) + (Math.random() - 0.5) * 0.06 }); break;
          case 'ram': case 'bounce': this.play('imp.object', { pos: this.at(e, app), maxSame: 3, minGap: 0.05, rate: 0.82 }); break;
          case 'death': this.boom('m', this.at(e, app), { duck: -4 }); break;       // its pieces and the kill mark have their own
        }
      }
    }
    beam(on) {
      if (on && !this.loops.beam) this.loops.beam = this.play('wpn.beam.loop', { loop: true, fadeIn: 0.08, prio: 80 });
      if (!on && this.loops.beam) { this.loops.beam.stop(0.12); this.loops.beam = null; this.play('wpn.beam.stop'); }
    }

    // ----------------------------------------------------------------------------------------------- state, every frame
    ears(app) {
      const cam = app.persp;
      if (!cam || !root.THREE) return;
      if (!this.v3) this.v3 = [new root.THREE.Vector3(), new root.THREE.Vector3()];
      const q = cam.quaternion, f = this.v3[0].set(0, 0, -1).applyQuaternion(q), u = this.v3[1].set(0, 1, 0).applyQuaternion(q);
      this.m.setListener(cam.position, f, u);
    }
    loop(name, id, want, p) {
      let v = this.loops[name];
      if (!want) { if (v) { v.stop(p && p.fade != null ? p.fade : 0.25); this.loops[name] = null; } return null; }
      if (!v || v.done) {
        v = this.loops[name] = this.play(id, Object.assign({ loop: true, fadeIn: 0.3, offset: Math.random() * 2 }, p));
        if (!v) return null;
      } else if (p) v.set(p);                             // (nothing given: it goes on as it is)
      return v;
    }
    frame(app, thr, boost, paused) {
      const t = now(); if (t - this.lastFrame < 33) return; const dt = Math.min(0.2, (t - this.lastFrame) / 1000); this.lastFrame = t;
      if (!this.ticked) this.inTick = false;
      const ship = app.ship;
      this.ears(app);
      const menu = this.menuScreen();
      const flying = !!ship && !paused && app.mode === 'flight' && !ship.dead && !app.watching, scene = flying || (!!app.watching && !app.paused && !app.ended && !app.attract);
      // the planet's bed (or the menu's), cross-faded
      let bed = '';
      if (menu && menu !== 'pause' && menu !== 'loading') bed = 'amb.menu';
      else if (app.world && app.destr && app.mode !== undefined) {
        const pl = String(app.world.planet || '');
        bed = pl.indexOf('ICE') >= 0 ? 'amb.ice' : pl.indexOf('PLASTIC') >= 0 ? 'amb.plastic' : (BED[app.destr.setId] || 'amb.earth');
      }
      if (bed !== this.bedId) {
        if (this.bed) this.bed.stop(2.0);
        this.bed = bed ? this.play(bed, { loop: true, fadeIn: 2.5, offset: Math.random() * 10 }) : null;
        this.bedId = this.bed ? bed : '';
      } else if (this.bed) this.bed.set({ db: menu === 'pause' ? -10 : 0, tau: 0.4 });
      // the engine (SF_Sound.c: ENGINE while thrusting, WIND when not, pitch from thrust and speed)
      const spd = ship ? Math.min(1.5, Math.abs(ship.speed || 0) / 4096) : 0, ck = app.cam === 'cockpit' && !app.watching;
      const off = -60, lp = ck ? 3800 : 0, tau = paused ? 0.15 : 0.08;
      this.loop('whine', 'eng.whine', !!ship, { db: flying ? -14 + 12 * thr - (ck ? 4 : 0) : off, rate: Math.max(0.6, Math.min(1.7, 0.72 + 0.55 * thr + 0.25 * spd)), lp, tau });
      this.loop('roar', 'eng.roar', !!ship, { db: flying ? -30 + 28 * Math.pow(thr, 0.7) - (ck ? 3 : 0) : off, rate: 0.85 + 0.3 * thr, lp, tau });
      this.loop('burner', 'eng.burner', !!ship, { db: flying && boost ? -2 : off, lp, tau: boost ? 0.12 : 0.25 });
      this.loop('air', 'eng.air', !!ship, { db: flying ? -18 + 16 * Math.min(1, spd) : off, rate: 0.8 + 0.5 * Math.min(1, spd), tau });
      this.loop('cabin', 'eng.cabin', !!ship && ck, { db: flying ? -6 : off, tau });
      // skimming the sea (invented)
      let spray = 0;
      if (flying && app.world) {
        const sea = app.world.h(Math.floor(ship.x) & 255, Math.floor(ship.y) & 255) < SF.FLOOR;
        if (sea && ship.z < 3) spray = (1 - Math.max(0, ship.z) / 3) * Math.min(1, spd * 2);
      }
      this.loop('spray', 'eng.spray', spray > 0.05, { db: -20 * (1 - spray) - (ck ? 6 : 0) });
      // force and speed (invented): the air shakes the hull in a hard turn; low and fast over land the ground rushes by. A warning goes first
      const back = this.floor.rank >= 1 && this.lock.tick < this.floor.until ? -7 : 0, pull = flying ? Math.max(0, Math.min(1, (this.load - 0.9) / 1.4)) : 0;
      this.loop('buffet', 'eng.buffet', pull > 0.04, { db: -20 * (1 - pull) - 3 + back, rate: 0.9 + 0.25 * pull, tau: 0.1, fade: 0.3 });
      let skim = 0; if (flying && app.world && !spray && app.game && !(app.game.mm && app.game.mm.dock.status !== 0)) { const up = ship.z - app.world.findHeight(ship.x, ship.y) / SF.STEPS_PER_CELL; skim = up < 2.5 && up > -1 && app.destr.setId !== SF.GRAPHICS_SET.SPACE ? (1 - Math.max(0, up) / 2.5) * Math.min(1, spd * 2) : 0; }
      this.loop('skim', 'eng.skim', skim > 0.05, { db: -20 * (1 - skim) - (ck ? 6 : 0) - 2 + back, rate: 0.75 + 0.5 * Math.min(1, spd), tau: 0.1 });
      // shields low or damage: ALARM (Update_Frame.c)
      const alarm = flying && ((SF.uiOptions && SF.uiOptions.newHud && SF.shieldsLow ? SF.shieldsLow(ship.shields, ship.maxShields) : ship.shields < 32) || !!ship.damage);
      this.loop('alarm', 'warn.shields', alarm, { db: this.floor.rank >= 2 && this.lock.tick < this.floor.until ? -8 : 0, fadeIn: 0.01, offset: 0 });    // under a more pressing warning
      // the beam's loop follows the combat state as well as its events (a stop may come with no event: death, a new game)
      const C = app.game && app.game.combat, on = flying && !!(C && C.beamOn && C.beamOn());
      if (on && !this.loops.beam) { if (!this.prev.beam) this.play('wpn.beam.start'); this.beam(true); }
      if (!on && this.loops.beam) this.beam(false);
      this.prev.beam = on;
      // missiles in flight, the nearest two (Doppler from the distance change); big ships' engines; wreck fires
      this.movers(app, dt, scene);
      if (app.ui) this.prev.mapOpen = !!app.ui.mapOpen;
    }
    movers(app, dt, flying) {
      const seen = new Set();
      const track = (key, id, p, o) => {
        seen.add(key);
        const d = this.m.dist(p), tr = this.tracked.get(key);
        let rate = o.rate || 1;
        if (tr) {
          const vr = o.vr != null ? o.vr : (d - tr.d) / Math.max(dt, 0.016);                   // scene units / s, + = going away
          rate *= Math.max(0.75, Math.min(1.3, 420 / (420 + vr)));
          tr.rate += (rate - tr.rate) * 0.3; tr.d = d;
          tr.v.set({ pos: p, rate: tr.rate, db: o.db || 0, rateTau: 0.08 });
        } else {
          const v = this.play(id, { loop: true, pos: p, near: o.near, fadeIn: 0.2, offset: Math.random() * 2, db: o.db || 0, rate });
          if (v) this.tracked.set(key, { v, d, rate });
        }
      };
      if (flying && app.game && app.game.ships && app.game.ships.items) {
        // missiles are ships of class WEAPON (Weapons.c add_*); big ships class BIG_SHIP (sf_ships.js SF.SHIP_CLASS)
        const WT = SF.WEAPON_TYPE || {}, CL = SF.SHIP_CLASS || { BIG_SHIP: 2, WEAPON: 6 }, list = [];
        const big = [];
        for (const s of app.game.ships.items) {
          if (!s || !s.alive) continue;
          const c = s.type >> 4;
          if (c === CL.WEAPON && (s.type === WT.AIR_TO_GROUND || s.type === WT.AIR_TO_AIR || s.type === WT.SAM_TO_AIR)) {
            const p = this.at(s, app); list.push([this.m.dist(p), s, p]);
          } else if (c === CL.BIG_SHIP && app.game.mm) {
            const p = this.at(s, app); big.push([this.m.dist(p), s, p]);
          }
        }
        list.sort((a, b) => a[0] - b[0]);
        for (let i = 0; i < Math.min(2, list.length); i++) if (list[i][0] < 60 * SF.CELL) track(list[i][1], 'enm.fly', list[i][2], { near: 1.5 });
        if (app.game.fighters) this.fighterVoices(app, track);
        big.sort((a, b) => a[0] - b[0]);
        for (let i = 0; i < Math.min(app.game.battle ? 2 : 1, big.length); i++) if (big[i][0] < 120 * SF.CELL) track(big[i][1], 'big.engine', big[i][2], { near: 5, db: -3 * i });
      }
      if (flying && app.fx && app.fx.fires) {
        let best = null;
        for (const [key, f] of app.fx.fires) {
          if (!f || !(f.fire > 0) || f.y == null) continue;
          const p = { x: f.x, y: f.y, z: f.z }, d = this.m.dist(p);
          if (!best || d < best[0]) best = [d, key, p, f];
        }
        if (best && best[0] < 40 * SF.CELL) track('fire', 'fire.loop', best[2], { near: 1.5, db: -4 + Math.min(4, best[3].size || 0) });
      }
      for (const [key, tr] of this.tracked) if (!seen.has(key)) { tr.v.stop(0.3); this.tracked.delete(key); }
    }
    // the engines of the nearest three fighters (the original: the nearest one), a fly-by for each that tears past the
    // camera, and the nearest burning piece on its way down. While a warning speaks the engines step back 7 dB
    fighterVoices(app, track) {
      const near = [], cam = this.m.listener, C = SF.CELL, t = now() / 1000, back = this.floor.rank >= 1 && this.lock.tick < this.floor.until ? -7 : 0; let piece = null; if (!cam) return;
      if (!this.passes) this.passes = new Map();
      for (const s of app.game.ships.items) {
        if (!s || !s.alive) continue;
        if (s.kind === 'shipSection' && (s.stype >> 4) === 1) { const p = this.at(s, app), d = this.m.dist(p); if (d < 40 * C && (!piece || d < piece[0])) piece = [d, s, p]; continue; }
        if (s.kind !== 'fighter') continue;
        const p = this.at(s, app), d = this.m.dist(p); if (d < 55 * C) near.push([d, s, p]);
      }
      near.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < near.length; i++) {
        const [d, s, p] = near[i], sp = Math.min(1.2, Math.abs(s.speed || 0) / 4096), th = Math.max(0, Math.min(1, (s.thrustControl || 0) / 1024));
        // the closest point: the recording's pass is 0.32 s in, so it starts that long before, on the ship, once a pass
        // velocities from the sim (cells a tick -> scene units a second): positions only move at 25 Hz, which would flutter
        const k = 25 * C / P24, P = app.ship, W = app.watching && app.battleCam ? app.battleCam.vel : null, L = this.passes.get(s) || {}, rx = p.x - cam.x, ry = p.y - cam.y, rz = p.z - cam.z;
        const vx = W ? -(s.xv || 0) * k - W.x : -((s.xv || 0) - (P.x_vel || 0)) * k, vy = W ? (s.zv || 0) * k - W.y : ((s.zv || 0) - (P.z_vel || 0)) * k, vz = W ? (s.yv || 0) * k - W.z : ((s.yv || 0) - (P.y_vel || 0)) * k, rv = rx * vx + ry * vy + rz * vz, v2 = vx * vx + vy * vy + vz * vz, tc = -rv / Math.max(1, v2);
        if (tc > 0.05 && tc < 0.36 && v2 > 144 * C * C && Math.hypot(rx + vx * tc, ry + vy * tc, rz + vz * tc) < 3.5 * C && t - (L.last || -9) > 1.2) {
          L.last = t; L.voice = this.play('enm.fighter.flyby', { pos: p, near: 3, db: 3, maxSame: 2, minGap: 0.25, offset: Math.max(0, 0.32 - tc), rate: 0.95 + Math.random() * 0.1 });
        }
        if (L.voice && !L.voice.done) L.voice.set({ pos: p });
        this.passes.set(s, L);
        if (i < 3) track(s, 'enm.fighter.engine', p, { near: 1.8, vr: rv / Math.max(1, d), db: -7 + 5 * th - 2 * i + back, rate: 0.8 + 0.3 * th + 0.2 * sp });
      }
      for (const [s] of this.passes) if (!s.alive || !near.some((n) => n[1] === s)) this.passes.delete(s);
      if (piece) track(piece[1], 'enm.fighter.wreck', piece[2], { near: 2, db: 1 + back, rate: 0.85 + 0.3 * Math.min(1, Math.max(0, piece[1].z) / P24 / 15) });
    }
    stopLoops() {
      for (const k in this.loops) if (this.loops[k]) { this.loops[k].stop(0.2); this.loops[k] = null; }
      for (const [, tr] of this.tracked) tr.v.stop(0.2);
      this.tracked.clear();
      if (this.bed) { this.bed.stop(0.5); this.bed = null; this.bedId = ''; }
    }

    // ----------------------------------------------------------------------------------------------- the menus
    menuScreen() {
      const el = this.front || (typeof document !== 'undefined' ? document.getElementById('sf-front') : null);
      if (!el) return '';
      if (!this.front) this.attachFront(el);
      const m = /sf-s-(\w+)/.exec(el.className || '');
      return m ? m[1] : '';
    }
    watchFront() {
      if (typeof document === 'undefined' || !root.MutationObserver) return;
      const el = document.getElementById('sf-front');
      if (el) { this.attachFront(el); return; }
      const mo = new root.MutationObserver(() => { const f = document.getElementById('sf-front'); if (f) { mo.disconnect(); this.attachFront(f); } });
      mo.observe(document.body || document.documentElement, { childList: true, subtree: false });
    }
    attachFront(el) {
      if (this.front === el) return;
      this.front = el; this.frontScreen = (/sf-s-(\w+)/.exec(el.className || '') || [])[1] || '';
      const mo = this.mo = new root.MutationObserver((recs) => this.onFront(recs));
      mo.observe(el, { attributes: true, attributeFilter: ['class'], attributeOldValue: true, subtree: true, childList: true });
      el.addEventListener('click', () => { keys.code = 'Click'; keys.t = now(); }, true);
    }
    onFront(recs) {
      const el = this.front, t = now(), cls = el.className || '', scr = (/sf-s-(\w+)/.exec(cls) || [])[1] || '';
      const old = this.frontScreen, back = (keys.code === 'Escape' || keys.code === 'Backspace') && t - keys.t < 400;
      let screenSet = false, focus = false, redraw = false;
      for (const r of recs) {
        if (r.type === 'attributes' && r.target === el) screenSet = true;
        else if (r.type === 'attributes' && r.target !== el && r.target.classList && r.target.classList.contains('sf-focus') && !/sf-focus/.test(r.oldValue || '')) focus = true;
        else if (r.type === 'childList' && r.target === el) redraw = true;
      }
      this.frontScreen = scr;
      if (screenSet && scr !== old) {
        this.frontT = t;
        if (!old && scr === 'pause') this.play('ui.pause.in');
        else if (old === 'pause' && !scr) this.play('ui.pause.out');
        else if (old === 'brief' && scr === 'loading') this.play('ui.launch');
        else if (!old || !scr || scr === 'loading' || scr === 'debrief') { /* the game's own sounds speak (ready, stings) */ }
        else this.play(back ? 'ui.back' : 'ui.ok');
        return;
      }
      if (screenSet && scr === old && scr) { this.frontT = t; this.play(scr === 'missions' ? 'ui.move' : 'ui.toggle'); return; }   // a re-show
      if (redraw && !screenSet && scr === 'options') { this.frontT = t; this.play('ui.toggle'); return; }                 // an option changed
      if (focus && t - this.frontT > 90) this.play('ui.move', { minGap: 0.03 });
    }

    // ----------------------------------------------------------------------------------------------- the old calls
    // sf_main's play* calls: inside a tick they are the same events this director already played (ignored); outside
    // one they are the loading chime, the map key or the debug X key
    legacy(name, a, b) {
      if (this.inTick) return;
      const app = SF.app || {};
      switch (name) {
        case 'chime':
          if (a) { this.play('pick.crystal'); break; }
          if (app.ui && !!app.ui.mapOpen !== this.prev.mapOpen) { this.prev.mapOpen = !!app.ui.mapOpen; this.play(app.ui.mapOpen ? 'ui.map.open' : 'ui.map.close'); }
          else this.play('ui.ready');
          break;
        case 'laser': this.play('wpn.laser.' + Math.max(1, Math.min(3, a | 0))); break;
        case 'missile': this.play('wpn.missile'); break;
        case 'scrape': this.play('imp.thud', { minGap: 0.12 }); break;
        case 'explosion': {
          const pw = b == null ? 1 : b, db = -20 * Math.log10(Math.max(1, (a || 0) / 40));
          const id = pw >= 1.7 ? 'exp.xl' : pw >= 1.1 ? 'exp.l' : pw >= 0.6 ? 'exp.m' : pw < 0.3 ? 'imp.ground' : 'exp.s';
          this.play(id, { db, maxSame: 6 });
          break;
        }
      }
    }
  }

  SF.AudioDirector = AudioDirector;
})(typeof window !== 'undefined' ? window : globalThis);
