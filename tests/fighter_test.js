// node tests/fighter_test.js — the enemy fighters against tools/fighter_sim.py (T-015): every scenario, every frame.
// The oracle is written from the original's C and ARM code and checked against its compiled objects (tools/arm_referee.py),
// never from demo/js. Fixtures: tests/fixtures/fighters_*.json (python tools/fighter_sim.py --make-fixtures); "format" in the
// files explains them. Every gameplay option is off.
//
// Per frame: the whole vector of the combat test (random generator, maps, lasers, ships list, player, status, crystals,
// smokes, bits, explosions, score), the player's flight words, every word of every fighter, and the ships shot down.
// can_see comes from the camera the oracle stored, as the draw pass would have left it.
//
//   FIGHTER_TRACE=MAP:SCENARIO:FROM:TO node tests/fighter_test.js       our states; the same text as
//   python tools/fighter_sim.py --trace MAP:SCENARIO FROM TO            so a diff shows the first word that differs
//   FIGHTER_ONLY=MAP[:SCENARIO] node tests/fighter_test.js
//   FIGHTER_DIR=folder ...              fixtures from another folder (scenarios that are tried out, not kept)
'use strict';
const fs = require('fs'), path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { FIXDIR, ONE, perfWords, STATUS, BASIS, s32, loadGame, unz, readRows, fnvWords, rowsFnv, fnvBytes, pos, laserRows, shipRows, effectRows, fireOf, flightWords,
  fighterRows, byName } = require('./sim_state.js');
const KEYS = [[1, 'ArrowRight'], [2, 'ArrowLeft'], [4, 'ArrowUp'], [8, 'ArrowDown'], [16, 'ShiftLeft']];

// ---- the frame's vector (the same observables as tests/combat_test.js)
function vector(ctx, g, frame, draws, rows) {
  const SF = ctx.SF, s = g.ship, b = g.bonus, a = b.adder || {}, c = g.combat, gs = SF.groundState;
  const lr = laserRows(g), sr = shipRows(g), { sm, br, ex } = effectRows(ctx, g), fr = fireOf(s), fl = flightWords(ctx, s);
  const pl = [pos(s.x), pos(s.y), Math.round(s.z * ONE) | 0, s.x_rot, s.y_rot, s.z_rot, s.x_vel, s.y_vel, s.z_vel, s.speed, s.shields, s.damage,
    s.damage_counter, s.z_roller, s.counter, fr, s.podBits | 0, s.deadPlayerCounter | 0].concat(perfWords(s.perf), s.normalPerf ? [1].concat(perfWords(s.normalPerf)) : [0]);
  const bo = [0, 1, 2, 3].map((i) => b.pickups[i] | 0).concat([b.pickupCount, b.fastCrystals, b.megaShip, b.clock1, b.clock2, b.clock3, b.collisionThisFrame,
    b.toggle, a.x | 0, a.y | 0, a.z | 0, a.counter].map((v) => v | 0));
  return [frame, SF.rng.s1, SF.rng.s2, fnvBytes(g.world.height), fnvBytes(g.world.poly), fnvBytes(g.destr.collision), lr.length, rowsFnv(lr), sr.length, rowsFnv(sr),
    fnvWords(pl, BASIS), STATUS[c.status.status], c.status.count, c.status.dec, c.lives, c.defenceTimer, c.beam.onLastFrame, c.beam.xBend, c.beam.yBend, gs.laserCounter,
    gs.missileCounter, gs.hangarCounter, gs.podCounter, SF.podShieldAdder, fnvWords(bo, BASIS), sm.length, rowsFnv(sm), br.length, rowsFnv(br), ex.length, rowsFnv(ex),
    g.destr.score, g.destr.destroyed, draws, fnvWords(fl, BASIS), 0, 0, 0, 0, rows.length, rowsFnv(rows)]
    .concat(g.mm ? [g.mm.enemyAirCount, g.mm.flagAllShipDead, g.mm.friendlyFire] : [g.fighters.enemyAirCount]).map(s32);
}
// ---- Draw_Land.c:144-290: can_see for the next frame, from the stored camera (a cloaked ship nobody has hit: always)
function draw(g, v, col) {
  const cx = v[col.cam_x], cy = v[col.cam_y], cz = v[col.cam_z], H = 1 << 29, F = 1 << 30;
  const near = (e, r) => { const d = [(e.x - cx) | 0, (e.y - cy) | 0, (e.z - cz) | 0]; return d.every((q) => q > -r && q < r) ? Math.max(...d.map(Math.abs)) : -1; };
  for (const e of g.ships.items) {
    if (!e.alive || (e.kind !== 'fighter' && e.kind !== 'big')) continue;
    const m = near(e, F), hit = e.whoHit === g.proxy || (typeof e.whoHit === 'object' && e.whoHit) || e.whoHit > 0;
    e.canSee = e.sdb.cloak && !hit ? true : m >= 0 && (e.kind === 'big' || m <= H);
  }
  if (!v[col.viewed] && g.proxy.alive) g.ship.canSee = near(g.proxy, H) >= 0;
}

function runScenario(ctx, fx, sc, trace, mock) {
  const SF = ctx.SF, name = title(fx) + ':' + sc.name, words = fx.fighter_words, out = { name, frames: 0, rows: 0, bad: null };
  SF.powerOn = true; SF.podShieldAdder = 7; SF.Destruction.cache = null;
  for (const k in SF.groundState) SF.groundState[k] = 0;
  const col = {}; fx.vec_fields.forEach((k, i) => { col[k] = i; });
  const vecs = readRows(sc.vec, fx.vec_fields.length), rows = readRows(sc.fighters, words.length + 1);
  const inputs = new Map(JSON.parse(unz(sc.inputs).toString()).map((r) => [r[0], r.slice(1)]));
  const pp = sc.player_perf.flat(), perf = { engine: pp[0], control: pp[1], shields: pp[2], weapons: pp.slice(3) };
  const world = new SF.World(ctx.SF_MAPS[fx.map]);
  const start = ctx.draws = 0;
  const opts = { perf, god: false, fighters: true };
  if (isMission(fx)) {
    // the mission's fighters and flight-path ships; what the oracle leaves out is switched off: the ground targets, the swoop of
    // the camera (STATUS_ZOOMIN), the end of the mission, and the start docked where the file does not say `starting_docked`
    opts.mission = Object.assign({}, SF.missionById(fx.mission.id), { startingDocked: fx.mission.starting_docked | 0, dockToFinish: 1, ground: [], specialSetup: 0 });
    const kept = opts.mission.ships.map((e, i) => (SF.missionShipKept(opts.mission, e) ? i : -1)).filter((i) => i >= 0);
    if (JSON.stringify(kept) !== JSON.stringify(fx.mission.ships)) { out.bad = { f: -1, diff: ['the ships we fly: ' + kept + ' (oracle ' + fx.mission.ships + ')'] }; return out; }
  }
  // the mission data are shared by all games of a page, the rates of a scenario ("rates") are not
  if (opts.mission) opts.mission.performances = opts.mission.performances.map((p) => Object.assign({}, p));
  const every = fx.rows_every || 1;                    // sparse files: the ships' rows of every 16th frame only, their checksum always
  const g = new SF.Game(world, opts), ctrl = new SF.PlayerControls(), s = g.ship;
  if (g.mm) g.combat.status = { status: 'continue', count: -1, dec: 1 };
  let keys = 0, stick = null, fire = null, at = 0;
  const input = { isDown: (c) => KEYS.some(([b, k]) => k === c && (keys & b)) };
  const check = (f, d) => {
    const theirs = [];
    while (at < rows.length && rows[at][0] === f) theirs.push(rows[at++].subarray(1));
    const mine = fighterRows(ctx, g, words, theirs, false, every > 1), v = vector(ctx, g, f, d, mine), want = vecs[f];
    for (const k of ['cam_x', 'cam_y', 'cam_z', 'viewed']) v[col[k]] = want[col[k]];
    if (trace && f >= trace[0] && f <= trace[1]) {
      console.log('F' + f + '  ' + fx.vec_fields.map((k, i) => k + '=' + v[i]).join(' '));
      mine.forEach((r, i) => console.log('  FI' + i + ' ' + words.map((k, j) => k + '=' + r[j]).join(' ')));
    }
    const diff = [];
    if (f % every) { /* no rows of theirs in this frame */ } else if (mine.length !== theirs.length) diff.push(mine.length + ' fighters (oracle ' + theirs.length + ')');
    else mine.forEach((r, i) => { const d1 = byName(words, r, theirs[i]); if (d1.length) diff.push('fighter ' + i + ': ' + d1.join(', ')); });
    if (!diff.length) diff.push(...byName(fx.vec_fields, v, want)); else diff.push('| ' + byName(fx.vec_fields, v, want).join(', '));
    if (diff.length) { out.bad = { f, diff }; return false; }
    out.rows += mine.length;
    return true;
  };
  if (!check(0, vecs[0][col.draws])) return out;
  for (let f = 1; f <= sc.frames; f++) {
    for (const op of inputs.get(f) || []) {
      const k = op[0];
      if (k === 'pose') {
        s.x = (op[1] >>> 0) / ONE; s.y = (op[2] >>> 0) / ONE; s.z = op[3] / ONE;
        s.x_rot = op[4]; s.y_rot = op[5]; s.z_rot = op[6]; s.x_dir = op[7]; s.y_dir = op[8]; s.speed = op[9];
      } else if (k === 'keys') { keys = op[1]; stick = null; } else if (k === 'stick') stick = op.slice(1);
      else if (k === 'fire') fire = op[1];
      else if (k === 'shields') s.shields = op[1];
      else if (k === 'ammo') s.perf.weapons[op[1]] = op[2];
      else if (k === 'pods') for (let i = 0; i < op[1]; i++) g.arsenal.addWingPod(g.proxy);
      else if (k === 'target') g.proxy.target = op[1] === null ? null : g.ships.items.filter((e) => e.alive)[op[1]];
      else if (k === 'rates') { const p = g.mission.performances[op[1]]; p.laserRate = op[2]; p.missileRate = op[3]; p.launchRate = op[4]; }
      else if (k === 'hit') g.ships.items.filter((e) => e.alive)[op[1]].shields = op[2];
      else if (k === 'move') { const e = g.ships.items.filter((q) => q.alive)[op[1]]; e.x = op[2] >>> 0; e.y = op[3] >>> 0; e.z = op[4]; }
      else if (k !== 'view') throw new Error('input ' + k);
    }
    if (s.shields > 0) { if (stick) { ctrl.x = stick[0]; ctrl.y = stick[1]; ctrl.z = stick[2]; ctrl.thrust = stick[3]; } else ctrl.update(input); }
    ctrl.fire = fire; ctrl.brake = false;
    ctx.draws = start;
    g.tick(ctrl, { camera: null });
    if (mock === f) { const e = g.ships.items.find((x) => x.kind === 'fighter'); e.aimZRot += 1; }
    for (const o of [s, g.lasers, g.destr, g.bonus, g.arsenal, g.combat, g.fighters, g.mm]) if (o) o.events.length = 0;
    draw(g, vecs[f], col);
    if (!check(f, ctx.draws)) return out;
    out.frames++;
  }
  return out;
}

const DIR = process.env.FIGHTER_DIR || FIXDIR;
const fixtures = () => fs.readdirSync(DIR).filter((f) => /^fighters_.*\.json$/.test(f)).sort();
const isMission = (fx) => Array.isArray(fx.mission.ships), title = (fx) => (isMission(fx) ? fx.mission.id : fx.map);
const readFx = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
const scenarios = (fx) => (Array.isArray(fx.scenarios) ? fx.scenarios : Object.entries(fx.scenarios).map(([name, s]) => Object.assign({ name }, s)));

if (!isMainThread) {
  const fx = readFx(workerData.file), sc = scenarios(fx)[workerData.n];
  let r;
  try { r = runScenario(loadGame([fx.map]), fx, sc, null, workerData.mock); } catch (e) { r = { name: title(fx) + ':' + sc.name, frames: 0, rows: 0, bad: { f: -1, diff: [String(e.stack).split('\n').slice(0, 4).join(' ')] } }; }
  parentPort.postMessage(r);
} else if (process.env.FIGHTER_TRACE) {
  const [map, scn, lo, hi] = process.env.FIGHTER_TRACE.split(':');
  const fx = fixtures().map(readFx).find((x) => title(x) === map && scenarios(x).some((s) => s.name === scn));
  const r = runScenario(loadGame([fx.map]), fx, scenarios(fx).find((s) => s.name === scn), [+lo, +hi]);
  console.log(r.bad ? 'first divergence at frame ' + r.bad.f + ':\n  ' + r.bad.diff.join('\n  ') : 'equal, ' + r.frames + ' frames');
} else main();

async function main() {
  const t0 = Date.now();
  let passes = 0, fails = 0;
  const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL ' + msg); } return c; };
  const only = (process.env.FIGHTER_ONLY || '').split(':'), jobs = [];
  for (const file of fixtures()) {
    const fx = readFx(file);
    if (only[0] && only[0] !== title(fx)) continue;
    scenarios(fx).forEach((sc, n) => { if (!only[1] || only[1] === sc.name) jobs.push({ file, n }); });
  }
  if (!only[0]) ok(jobs.length >= 11, 'fighter fixtures found (python tools/fighter_sim.py --make-fixtures)');
  if (!only[0]) jobs.push(Object.assign({ mock: 200 }, jobs.find((j) => /EARTH/.test(j.file))));
  const results = await Promise.all(jobs.map((j) => new Promise((res, rej) => {
    const wk = new Worker(__filename, { workerData: j });
    wk.once('message', res); wk.once('error', rej);
  })));
  let frames = 0, rows = 0;
  if (!only[0]) {                             // the harness itself: one word of one fighter 1 off after frame 200 is seen at once
    const m = results.splice(results.length - 1, 1)[0];
    ok(m.bad && m.bad.f === 200 && /aim_z_rot/.test(m.bad.diff[0]), 'the harness sees one wrong word: ' + JSON.stringify(m.bad));
  }
  for (const r of results) {
    frames += r.frames; rows += r.rows;
    ok(!r.bad, r.name + (r.bad ? ': diverges at frame ' + r.bad.f + ' — ' + r.bad.diff.join('; ') : ''));
    ok(r.rows > 0, r.name + ': there were fighters');
  }
  if (!only[0]) {                             // the page's free-roam switch (SF.Game.setFighters), invented
    const c = loadGame(['ACADEMY1_BLNKBLNK', 'SEA_E_20E_20', 'EARTH1_BLNKBLNK']), SF = c.SF, mk = (m) => { SF.rng.init(1); return new SF.Game(new SF.World(c.SF_MAPS[m]), {}); };
    const g = mk('ACADEMY1_BLNKBLNK'), C = g.destr.collision, cap = [(61 << 7) | 54, (76 << 7) | 87];
    ok(g.fighters === null && cap.every((i) => C[i] === 0), 'a free flight has no fighters and empty hangars');
    ok(g.setFighters(true) === 2 && cap.every((i) => C[i] === 3) && g.mission.shipLaunchGround === 2, 'switched on: 3 in both hangars, the ships of T/6, the first mission here whose hangars launch');
    const e = g.fighters.launchFromHangar(53 | (61 << 7), 7); ok(e && e.type === 18 && e.perf && g.ships.items.includes(e), 'and they launch');
    ok(g.setFighters(false) === 0 && cap.every((i) => C[i] === 0) && e.alive, 'switched off: the hangars are empty, the fighter in the air flies on');
    // nobody calls launchFromHangar here: a pilot circles over the runway of the default map, whose own mission (T/1) has
    // difficulty 0, and the hangar has to open by itself; the guns stay silent as before
    const f = mk('ACADEMY1_BLNKBLNK'), P = new SF.PlayerControls(); f.setFighters(true); f.ship.god = true; let n = 0, first = -1, shots = 0;
    for (let t = 0; t < 1500; t++) {
      f.tick(P, { pin: () => { f.ship.x = 106 + Math.sin(t / 90) * 8; f.ship.y = 122 + Math.cos(t / 90) * 8; f.ship.z = 8; f.ship.savePrev(); } });
      for (const q of f.fighters.events) if (q.type === 'launch') { n++; if (first < 0) first = t; }
      for (const q of f.combat.events) if (q.type === 'gunFire') shots++;
      f.fighters.events.length = f.combat.events.length = 0;
    }
    ok(n === 3 && first < 750 && shots === 0, 'free roam on the default map: the runway launches its 3 by itself (first after ' + (first / 25).toFixed(0) + ' s, ' + n + ' launched, ' + shots + ' gun shots)');
    ok(mk('SEA_E_20E_20').setFighters(true) === 0, 'a map without hangars reports none');
    // the two switches of the page, off by default: hangarRefill (an empty hangar gets a new fighter), seaTakeoff (quirk 52)
    const CO = SF.combatOptions; ok(CO.hangarRefill === 0 && CO.seaTakeoff === false, 'both switches are off by default');
    const patrol = (refill, shoot, ticks) => {
      CO.hangarRefill = refill; for (const k in SF.groundState) SF.groundState[k] = 0; SF.powerOn = true; SF.Destruction.cache = null; const h = mk('ACADEMY1_BLNKBLNK'), Q = new SF.PlayerControls(), r = { at: [], most: 0 }; h.setFighters(true); h.ship.god = true;
      for (let t = 0; t < ticks; t++) {
        h.tick(Q, { pin: () => { h.ship.x = 106 + Math.sin(t / 90) * 8; h.ship.y = 122 + Math.cos(t / 90) * 8; h.ship.z = 8; h.ship.savePrev(); } });
        for (const q of h.fighters.events) if (q.type === 'launch') r.at.push(t);
        const air = h.ships.items.filter((q) => q.alive && q.kind === 'fighter'); r.most = Math.max(r.most, air.length);
        if (shoot) for (const q of air) if (q.owner === q) q.shields = 0;
        for (const o of [h.ship, h.lasers, h.destr, h.bonus, h.arsenal, h.combat, h.fighters]) o.events.length = 0;
      }
      CO.hangarRefill = 0; return r;
    };
    const none = patrol(0, true, 6000), some = patrol(500, true, 6000), full = patrol(100, false, 6000);
    ok(none.at.length === 3, 'an empty hangar stays empty, as in the original: ' + none.at.join(' '));
    ok(some.at.length >= 8 && some.at.slice(0, 3).join() === none.at.join() && some.at.slice(3).every((t, i) => t - some.at[i + 2] >= 500), 'with hangarRefill 500 a new one every 20 s or later: ' + some.at.join(' '));
    ok(full.most === 3 && full.at.length > 3, 'never more in the air than the hangar holds (' + full.most + ', ' + full.at.length + ' launched)');
    const decks = (on) => {
      CO.seaTakeoff = on; let n = 0, dead = 0, z = 0;
      const W = new SF.World(c.SF_MAPS.EARTH1_BLNKBLNK), list = []; W.poly.forEach((v, i) => { if (v === 8 && W.height[((i >> 7) << 9) | ((i & 127) << 1)] < 17) list.push(i); });
      for (const gr of list) {
        const h = mk('EARTH1_BLNKBLNK'), Q = new SF.PlayerControls(); h.setFighters(true); h.ship.god = true; const f = h.fighters.launchFromHangar(gr, 8); n++;
        for (let t = 0; t < 150; t++) h.tick(Q, { pin: () => { h.ship.x = ((gr & 127) * 2 + 25) % 256; h.ship.y = ((gr >> 7) * 2 + 25) % 256; h.ship.z = 45; h.ship.savePrev(); } });
        if (!f.alive || f.shields <= 0) dead++; else z = Math.max(z, f.z / 16777216);
      }
      CO.seaTakeoff = false; return { n, dead, z };
    };
    const a = decks(false), b = decks(true);
    ok(a.n > 0 && a.dead === a.n, 'a deck at sea level kills its own fighters, as in the original (' + a.dead + ' of ' + a.n + ')');
    ok(b.n === a.n && b.dead === 0 && b.z > 3, 'with seaTakeoff they get away (' + b.dead + ' of ' + b.n + ' lost)');
  }
  console.log(results.length + ' scenarios, ' + frames + ' frames equal to the oracle, ' + rows + ' fighter states, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  console.log(passes + ' passed, ' + fails + ' failed');
  process.exit(fails ? 1 : 0);
}
