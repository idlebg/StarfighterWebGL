// node tests/missions_play_test.js — every mission the menu offers can be played to its end (T-040).
// A robot plays each one by the game's own rules (SF.Game in mission mode, the draw pass's camera and lock): it launches
// from the bay when the mission starts docked, attacks every target of the ground list with real weapons, shoots down the
// fighters that have to go, and flies into the mothership's bay when the mission ends there. It gets two helps: the
// way (it is put near each target instead of flying across the map: flying is tests/flight_oracle_test.js's business) and
// missiles (99, and 99 more when they are gone: H/13's four fighters carry over 1,100 shields each). God mode is on,
// armour is the original's.
// The eleven missions in space are not for the robot: there the test's pilot flies them from the first second to the last (tests/pilot.js: a person's
// hands, the page's MODERN, the bare ship, three lives, nobody puts him anywhere), up to three tries each. H/8 he flies with the help the page
// gives after two failed tries (sf_aid.js, step 1): without it about every second flight loses a lab.
//
//   node tests/missions_play_test.js E/1 M/4 ...    try others (--all: every mission that needs nothing missing); --show
//   node tests/missions_play_test.js --bare [--classic] [E/1 ...]    a table instead of a test (T-051): the page's MODERN (or CLASSIC), the bare ship
//     of sf_hangar.js, no god mode, no refills, three lives; it catches every second crystal that comes near. It still does not fly across the map
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const ROOT = path.join(__dirname, '..'), P24 = 16777216, JS = ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction', 'sf_crystals', 'sf_hangar',
  'sf_player', 'sf_combat', 'sf_mission', 'sf_fighters', 'sf_game', 'sf_lockon', 'sf_camera'].map((f) => 'demo/js/' + f + '.js');
const DATA = fs.readdirSync(path.join(ROOT, 'demo/data')).filter((f) => /^(graphics_|missions|recipes).*\.js$/.test(f)).sort().map((f) => 'demo/data/' + f);
const boot = (more) => { const c = { console, Buffer }; c.window = c; c.globalThis = c; vm.createContext(c); for (const f of JS.concat(DATA, more || [])) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f }); return c; };
const wrap = (d) => ((d + 128) % 256 + 256) % 256 - 128;

const BY_PILOT = { 'T/8': 0, 'E/2': 0, 'E/12': 0, 'M/2': 0, 'M/5': 0, 'M/6': 0, 'M/11': 0, 'M/12': 0, 'H/8': 1, 'H/10': 0, 'H/12': 0 };      // id: the step of the help
const byPilot = (id, maxTicks) => { let r = null; for (let k = 0; k < 3 && !(r && r.status === 'missioncompleted'); k++) { r = pilotFlies(id, maxTicks, k); r.tries = k + 1; } return r; };
function pilotFlies(id, maxTicks, k) {
  const { boot: load, Flight, Pilot } = require('./pilot.js'), c0 = load([id]), SF = c0.SF, m = SF.missionById(id), F = new Flight(SF, id, { mode: 'modern', seed: k * 17, help: BY_PILOT[id] }), P = new Pilot(F, { hand: 'mouse', skill: 1, seed: k + 1 }), M = F.M, w = F.g.world, msgs = [], say = M.msg.bind(M);
  const r = { id, needs: SF.missionNeeds(m).join(', '), planet: String(m.planet).toUpperCase() === w.graphics, gfx: w.graphics, set: F.g.destr.setId, targets0: M.objective().targets, ships0: M.objective().ships, has: !!M.mother(), finish: m.dockToFinish ? 'dock' : 'targets', msgs, carriers: 0, hangars: 0 };
  r.carriers = M.entries.filter((s) => s && s.kind === 'big' && s.sdb.side === 0 && s.type !== 33 && s.rec.shipData && s.perf.launchRate > 0).length; for (let i = 0; i < 16384; i++) if (w.poly[i] === 7 || w.poly[i] === 8) r.hangars++;
  M.msg = (text, kind) => { msgs.push(text); say(text, kind); }; let done = -1; while (!F.over && F.t < maxTicks) { P.think(); F.tick(); if (done < 0 && r.ships0 && M.objective().ships === 0) done = F.t; }
  r.ticks = F.t; r.after = done < 0 ? 0 : F.t - done; r.lost = F.count.deaths; r.status = F.g.combat.status.status; r.why = F.g.combat.failedWhy || ''; r.left = M.objective(); return r;
}
function play(id, maxTicks, bare) {
  if (!bare && BY_PILOT[id] !== undefined) return byPilot(id, maxTicks);
  const c0 = boot(), map = c0.SF.missionById(id).map; vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo/maps/' + map + '.js'), 'utf8'), c0);
  const SF = c0.SF, W = SF.WEAPON, ROT = SF.ROT, TAU = Math.PI * 2, m = SF.missionById(id), w = new SF.World(c0.SF_MAPS[map]);
  if (bare) { SF.applyGameplayPreset(bare.mode); SF.destructionOptions.damageScale = 3; SF.combatOptions.hitboxScale = 0.5; }
  const g = new SF.Game(w, bare ? { mission: m, god: false, perf: SF.hangar.perf(bare.ship || SF.hangar.bare()) } : { mission: m, god: true, perf: { engine: 4, control: 4, shields: 6, weapons: [6, 99, 99, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0] } }), M = g.mm, sh = g.ship, P = g.proxy, ctl = new SF.PlayerControls(), cam = new SF.DrawCamera(4710400);
  if (bare) SF.hangar.fit(g, bare.ship || SF.hangar.bare());
  if (bare) for (let i = 0; i < bare.seed; i++) SF.rng.next();
  const r = { id, needs: SF.missionNeeds(m).join(', '), planet: { EARTH: 'EARTH', EARTH2: 'EARTH2', ICE: 'ICE', CHEMICAL: 'CHEMICAL', WARRIOR: 'WARRIOR', DEATH: 'DEATH', PLASTIC: 'PLASTIC', SPACE: 'SPACE' }[String(m.planet).toUpperCase()] === w.graphics, gfx: w.graphics, set: g.destr.setId, targets0: M.objective().targets, ships0: M.objective().ships, docked0: M.dock.status === 3, status: '', why: '',
    t: { launch: 0, targets: 0, ships: 0, dock: 0 }, tries: {}, launches: 0, refills: 0, msgs: [], kills: 0, mother: null, back: false, alive: 0, skipped: (M.skipped || []).length || 0 };
  r.carriers = M.entries.filter((s) => s && s.kind === 'big' && s.sdb.side === 0 && s.type !== 33 && s.rec.shipData && s.perf.launchRate > 0).length;
  r.hangars = 0; for (let i = 0; i < 16384; i++) if (w.poly[i] === 7 || w.poly[i] === 8) r.hangars++;
  const X = { deaths: 0, taken: 0, seen: 0, ups: [], lost: [], first: 0, hit: 0 }, wanted = new Set(), known = new Set(); let c = null; if (bare) r.x = X;
  const has = !!M.mother(); let phase = 'zoom', out = 0, cur = null, n = 0, back = 3.4, lastS = 0, lastSh = 0;
  const turn = (a, want, max) => { let d = ((want - a) % ROT + ROT * 1.5) % ROT - ROT / 2; d = Math.max(-max, Math.min(max, d)); return Math.round(a + d) & SF.ROT_LIMIT; };
  const aim = (x, y, z, max) => { const dx = wrap(x - sh.x), dy = wrap(y - sh.y), dz = z - sh.z, h = Math.atan2(-dx, -dy) / TAU * ROT, p = Math.atan2(dz, Math.hypot(dx, dy)) / TAU * ROT; sh.x_rot = turn(sh.x_rot, h, max); sh.y_rot = turn(sh.y_rot, p, max); sh.z_rot = 0; sh.x_dir = sh.x_rot; sh.y_dir = sh.y_rot; return Math.abs(((h - sh.x_rot) % ROT + ROT * 1.5) % ROT - ROT / 2) / ROT * 360; };
  const put = (x, y, z) => { sh.x = (x % 256 + 256) % 256; sh.y = (y % 256 + 256) % 256; sh.z = z; sh.x_vel = sh.y_vel = sh.z_vel = 0; sh.savePrev(); };
  // the ships that have to go and are no fighters: before the ground targets when something runs out (a landing, the time, a ship to protect, bombs
  // on protected ground), else after them
  const MUST = (s) => s.alive && s.sdb && (s.sdb.kill === 1 || s.sdb.kill === 4), hurry = m.hitsAllowed > 0 || m.missionTimer > 0 || m.ships.some((s) => s.kill > 1); let e = null;
  const craft = (now) => { if (e && MUST(e) && e.kind !== 'fighter') return e; if (!hurry && !now && M.objective().targets > 0) return null; const l = g.ships.items.filter((s) => MUST(s) && s.kind !== 'fighter'); let b = null, bd = 1e9; for (const s of l) { const d = Math.hypot(wrap(s.x / P24 - sh.x), wrap(s.y / P24 - sh.y)) + (s.sdb.kill === 4 ? 0 : 500); if (d < bd) { bd = d; b = s; } } if (b) n = 0; return b; };
  // who hunts a ship that has to live goes first of all, unless a cruiser that has to go lies beside her
  const WARD = M.entries.filter((s) => s && (s.sdb.kill === 2 || s.sdb.kill === 3)); let f = null;
  const beside = () => g.ships.items.some((s) => MUST(s) && s.kind === 'big' && WARD.some((w) => w.alive && Math.hypot(wrap((s.x - w.x) / P24), wrap((s.y - w.y) / P24)) < 45));
  const hunter = () => { if (!WARD.length || beside()) return null; if (f && f.alive && f.sdb.mode === 0) return f; let b = null, bd = 1e9; for (const s of g.ships.items) if (s.alive && s.kind === 'fighter' && s.sdb && s.sdb.side === 0 && s.sdb.mode === 0 && WARD.includes(s.sdb.command)) { const w = s.sdb.command, d = Math.hypot(wrap((s.x - w.x) / P24), wrap((s.y - w.y) / P24)); if (d < bd) { bd = d; b = s; } } return b; };
  let t = 0;
  for (; t < maxTicks; t++) {
    const S = g.combat.status.status, o = M.objective(); ctl.fire = null; ctl.weapon = W.LASER; let hold = null;
    const shoot = (e) => { if (bare && sh.perf.weapons[W.ATA] < 1) { hold = () => { const x = e.x / P24, y = e.y / P24, z = e.z / P24, h = e.xr / ROT * TAU, d = Math.hypot(wrap(x - sh.x), wrap(y - sh.y), z - sh.z); if (d > 25) { put(x + Math.sin(h) * 9, y + Math.cos(h) * 9, Math.max(z + 1, w.findHeight(x + Math.sin(h) * 9, y + Math.cos(h) * 9) / 8 + 2)); sh.speed = 1600; } const L = d / 3, off = aim(x + (e.xv || 0) / P24 * L, y + (e.yv || 0) / P24 * L, z + (e.zv || 0) / P24 * L, 9000); if (d > 6) sh.speed = Math.max(sh.speed, 1700); if (sh.z < 2.5) sh.z = 2.5; ctl.fire = off < 6 && d < 16 ? W.LASER : null; }; ctl.weapon = W.LASER; return; }
      ctl.weapon = W.ATA; if (sh.perf.weapons[W.ATA] < 1) { sh.perf.weapons[W.ATA] = 99; r.refills++; } const x = e.x / P24, y = e.y / P24, z = e.z / P24; const bd = Math.hypot(wrap(x - sh.x), wrap(y - sh.y), z - sh.z); const h = e.xr / ROT * TAU; if (e === f && bd > 10 && e.sdb.command.type === 33) hold = () => { put(x + Math.sin(h) * 5, y + Math.cos(h) * 5, Math.max(z, w.findHeight(x, y) / 8 + 1)); aim(x, y, z, ROT); }; else if (bd > 30) hold = () => put(x + 6, y + 6, Math.max(z, w.findHeight(x + 6, y + 6) / 8 + 2)); else hold = () => { const off = aim(x, y, z, 16000); sh.speed = bd > 8 ? 2200 : 700; if (sh.z < 3) sh.z = 3; ctl.fire = off < 8 && P.target === e && t - lastS > 6 ? (lastS = t, W.ATA) : null; }; };       // a fighter: behind it, a missile when the lock is on it
    if (S === 'missioncompleted' || S === 'gameover') break;
    if (S === 'zoomin' || S === 'missioncompletedwait') { /* wait */ }
    else if (M.dock.status !== 0 && !o.waitingToDock) { ctl.fire = 0; out = 30; r.t.launch = t; }
    else if (out-- > 0) { /* thrown out backwards: hands off */ }
    else if (bare && sh.shields <= 0) { /* a new ship is on its way */ }
    else if (bare && (c = c && c.alive ? c : (g.ships.items.find((e) => e.kind === 'bonus' && wanted.has(e) && e.alive) || null))) { const q = c, k = X.on === q ? ++X.n : (X.on = q, X.n = 0); hold = () => { const x = q.x / P24, y = q.y / P24, z = q.z / P24; if (k === 0) put(x + 2.2, y + 2.2, Math.max(z + 3.2, w.findHeight(x + 2.2, y + 2.2) / 8 + 3)); aim(x, y, z, ROT); sh.speed = 900; }; /* (from above: a pilot sees the wall) */ if (k > 60) { wanted.delete(q); c = null; } }
    else if ((f = hunter())) shoot(f);
    else if (o.ships > 0 && (e = craft(beside()))) {
      // a cruiser, a satellite, a vehicle: 80 ticks from one of 8 sides, near its height or over it (a cruiser: from behind first), with lasers and
      // the missile for its place
      if (n % 80 === 0 && e.shields < lastSh - 100 && n) n -= 80; if (n % 80 === 0) lastSh = e.shields;       // (a side that does damage is kept)
      const run = Math.floor(n / 80), wd = WARD.find((w) => w.alive && Math.hypot(wrap((e.x - w.x) / P24), wrap((e.y - w.y) / P24)) < 45),       // (its back to her: no friendly fire)
        a = run * TAU / 8 + (wd ? Math.atan2(wrap((wd.x - e.x) / P24), wrap((wd.y - e.y) / P24)) + (Math.hypot(wrap((e.x - wd.x) / P24), wrap((e.y - wd.y) / P24)) < 20 ? 1.57 : 0) : e.kind === 'big' ? e.xr / ROT * TAU : 0.3), D = e.kind === 'big' ? 9 : 5, up = e.kind === 'car' ? 2 + (run >> 3) * 2.5 : (run & 1) * 3 + (run >> 3) * 2; if (n % 80 === 0) r.tries[e.type + '#' + g.ships.items.indexOf(e)] = run + 1;
      const bx = e.kind === 'big' ? e.rec.boxes[run % e.rec.boxes.length] : null, c = bx ? SF.rotateNode((bx[4] + bx[7]) / 2 | 0, (bx[5] + bx[8]) / 2 | 0, (bx[6] + bx[9]) / 2 | 0, e.xr, e.yr, e.zr, [0, 0, 0]) : [0, 0, 0];
      const x = (e.x + c[0]) / P24, y = (e.y + c[1]) / P24, z = (e.z + c[2]) / P24, W2 = e.kind === 'car' ? W.ATG : W.ATA; if (sh.perf.weapons[W2] < 1 && !bare) { sh.perf.weapons[W2] = 99; r.refills++; }
      hold = () => { const px = x + Math.sin(a) * D, py = y + Math.cos(a) * D; put(px, py, Math.max(z + up, w.findHeight(px, py) / 8 + 1.5)); aim(x, y, z, ROT); sh.speed = 300; };
      ctl.weapon = n % 40 === 12 && P.target === e && sh.perf.weapons[W2] > 0 ? W2 : W.LASER; ctl.fire = n % 80 > 3 ? ctl.weapon : null; n++; r.t.ships = t;
      if (run > (bare ? 200 : 60)) { r.stuck = e.kind + ' ' + e.type + ' shields ' + e.shields; break; }
    } else if (o.targets > 0) {
      let k = g.groundList.findIndex((q) => q[2] === 0 && (!cur || q === cur)); if (k < 0) { cur = null; k = g.groundList.findIndex((q) => q[2] === 0); }
      const q = g.groundList[k]; if (q !== cur) { cur = q; n = 0; }
      const gr = (q[1] >> 1) * 128 + (q[0] >> 1), rec = g.destr.rec(w.poly[gr]), b = rec && rec.boxes && rec.boxes[0], hz = Math.max(0, w.height[((q[1] & 254) << 8) | (q[0] & 254)] - 17) / 8;
      const tx = q[0] + (b ? (b[4] + b[7]) / 2 / P24 : 0), ty = q[1] + (b ? (b[5] + b[8]) / 2 / P24 : 0), tz = hz + (b ? (b[6] + b[9]) / 2 / P24 : 0.2);
      // a run: 50 ticks from one of 8 sides, lasers at 5 cells, an ATG on every second run; higher and higher over the hills
      const run = Math.floor(n / 50), a = run * TAU / 8 + 0.3, up = 2 + (run >> 3) * 2.5, D = 5; if (n % 50 === 0) r.tries[q[0] + ',' + q[1]] = run + 1;
      hold = () => { put(tx + Math.sin(a) * D, ty + Math.cos(a) * D, tz + up); aim(tx, ty, tz, ROT); sh.speed = 300; };
      ctl.weapon = run & 1 && sh.perf.weapons[W.ATG] > 0 ? W.ATG : W.LASER; ctl.fire = n % 50 > 3 && (ctl.weapon === W.LASER || n % 50 === 12) ? ctl.weapon : null; n++; r.t.targets = t;
      if (run > (bare ? 120 : 40)) { r.stuck = q.join() + ' poly ' + w.poly[gr]; break; }
    } else if (o.ships > 0) {
      let e = null, bd = 1e9; for (const s of g.ships.items) if (s.alive && s.kind === 'fighter' && s.sdb && (s.sdb.kill === 1 || s.sdb.kill === 4)) { const d = Math.hypot(wrap(s.x / P24 - sh.x), wrap(s.y / P24 - sh.y), s.z / P24 - sh.z); if (d < bd) { bd = d; e = s; } }
      r.t.ships = t; if (e) shoot(e);
    } else if (o.waitingToDock) {
      const ms = M.mother(); r.t.dock = t; if (!ms) { r.why = 'no mothership'; break; }
      if (M.dock.status === 0) { hold = () => { const q = SF.rotateNode(0, Math.round(-back * P24), 1 << 21, ms.xr, ms.yr, ms.zr, [0, 0, 0]); put((ms.x + q[0]) / P24, (ms.y + q[1]) / P24, (ms.z + q[2]) / P24); sh.x_rot = ms.xr; sh.y_rot = sh.z_rot = 0; sh.speed = 900; back -= 0.06; if (back < -0.5) back = 3.4; }; }
    }
    if (bare && !X.sup && !bare.ship && S === 'continue' && M.dock.status === 0) { X.sup = SF.hangar.supply(g, Math.max(1, SF.hangar.advice(m))) || 1; }
    const lv = bare ? SF.hangar.LEVELS.map((k) => (k === 'laser' ? sh.perf.weapons[0] : sh.perf[k])) : null;
    g.tick(ctl, { pin: hold }); g.lockPass(cam.tick(sh, 'chase', false, null));
    if (bare) {
      for (const e of g.ships.items) if (e.kind === 'bonus' && e.alive && !known.has(e)) { known.add(e); X.seen++; if (Math.hypot(wrap(e.x / P24 - sh.x), wrap(e.y / P24 - sh.y)) < 15 && known.size & 1) wanted.add(e); }
      for (const e of g.bonus.events) if (e.type === 'pickup') X.taken++; else if (e.type === 'levelUp' && e.xp.level !== null) X.bars = (X.bars || 0) + 1;
      for (const e of g.combat.events) if (e.type === 'playerDestroyed') { X.deaths++; if (!X.first) X.first = t; }
      SF.hangar.LEVELS.forEach((k, i) => { const v = k === 'laser' ? sh.perf.weapons[0] : sh.perf[k]; if (v > lv[i]) X.ups.push(k); if (v < lv[i]) X.lost.push(k); });
    }
    for (const e of M.events) { if (e.type === 'message' && r.msgs.indexOf(e.text) < 0) r.msgs.push(e.text); if (e.type === 'failed') r.why = e.why; }
    for (const e of g.fighters.events) { if (e.type === 'launch') r.launches++; if (e.type === 'death') r.kills++; }
    r.alive = Math.max(r.alive, g.ships.items.filter((s) => s.kind === 'fighter').length);
    for (const q of [M, g.fighters, g.combat, g.lasers, g.arsenal, g.destr, g.bonus, sh]) if (q.events) q.events.length = 0;
  }
  r.ticks = t; r.status = g.combat.status.status; r.why = r.why || g.combat.failedWhy || ''; r.left = M.objective(); r.score = g.destr.score; r.has = has; const ms = M.mother(); r.mother = ms ? ms.shields + '/' + (ms.perf.shields << 5) : null; r.maxTry = Math.max(0, ...Object.values(r.tries)); r.finish = m.dockToFinish ? 'dock' : 'targets'; if (bare) { delete X.on; X.end = SF.hangar.LEVELS.map((k) => (k === 'laser' ? sh.perf.weapons[0] : sh.perf[k])).join('-'); X.hit = g.combat.hitsTaken || 0; X.lives = g.combat.lives; }
  return r;
}

if (!isMainThread) parentPort.postMessage((() => { try { return play(workerData.id, workerData.bare ? 22000 : 9000, workerData.bare); } catch (e) { return { id: workerData.id, error: String(e.stack).slice(0, 500) }; } })());
else (async () => {
  const t0 = Date.now(), args = process.argv.slice(2), show = args.includes('--show'), c = boot();
  const front = fs.readFileSync(path.join(ROOT, 'demo/js/sf_briefs.js'), 'utf8'), READY = (/const READY = (\[[^\]]*\])/.exec(front) || [])[1];
  let ids = args.filter((a) => /^[TEMHD]\/\d+$/.test(a)); const own = !ids.length && !args.includes('--all');
  if (own) ids = JSON.parse(READY.replace(/'/g, '"')); else if (!ids.length) ids = c.SF_MISSIONS.missions.filter((m) => !c.SF.missionNeeds(m).length).map((m) => m.id);
  // --levels: the bare ship, then ships of level 2, 3, 4, 5 in everything with 10 missiles a level: which one gets through (SF.hangar.ADVICE)
  if (args.includes('--levels')) {
    const jobs = [], out = {}, S = [0, 2, 3, 4, 5, 6]; for (const id of ids) for (const n of S) for (let k = 0; k < 4; k++) jobs.push({ id, n, k });
    const ship = (n) => (n ? { laser: n, shields: n, engine: n, control: n, stock: { atg: 10 * n, ata: 10 * n, bomb: 0, beam: 0, multi: 0, mine: 0, ecm: 3 }, pods: 0, xp: null, rack: [0, 0, 0, 0] } : null);
    const lane = async () => { while (jobs.length) { const j = jobs.shift(), r = await new Promise((s, e) => { const w = new Worker(__filename, { workerData: { id: j.id, bare: { mode: 'modern', seed: j.k * 17, ship: ship(j.n) } } }); w.once('message', s); w.once('error', e); }); const o = out[j.id] = out[j.id] || {}; o[j.n] = (o[j.n] || 0) + (r.status === 'missioncompleted' ? 1 : 0); } };
    await Promise.all(Array.from({ length: 16 }, lane));
    console.log('done of 4 flights with the bare ship, then with ships of level 2, 3, 4, 5, 6'); const adv = {};
    for (const id of ids) { const o = out[id], n = S.find((q) => o[q] >= 3); adv[id] = n === undefined ? 6 : n; console.log(id.padEnd(6), S.map((q) => o[q]).join(' '), ' ->', n === undefined ? 'none' : n || 'bare'); }
    console.log(JSON.stringify(adv)); console.log(((Date.now() - t0) / 1000).toFixed(1) + ' s'); process.exit(0);
  }
  if (args.includes('--bare')) {
    const jobs = [], out = {}, mode = args.includes('--classic') ? 'classic' : 'modern'; for (const id of ids) for (let k = 0; k < 3; k++) jobs.push({ id, k });
    const lane = async () => { while (jobs.length) { const j = jobs.shift(), r = await new Promise((s, e) => { const w = new Worker(__filename, { workerData: { id: j.id, bare: { mode, seed: j.k * 17 } } }); w.once('message', s); w.once('error', e); }); (out[j.id] = out[j.id] || [])[j.k] = r; } };
    await Promise.all(Array.from({ length: 14 }, lane));
    console.log('mission  done of 3   time s         ships lost    crystals taken/seen   levels (by bars)  lost      laser-shields-engine-control at the end'); let done = 0;
    for (const id of ids) { const R = out[id], f = (g) => R.map((r) => (r.error ? 'ERR' : g(r))); done += R.filter((r) => r.status === 'missioncompleted').length;
      console.log(id.padEnd(8), String(R.filter((r) => r.status === 'missioncompleted').length).padEnd(4), f((r) => (r.ticks / 25).toFixed(0)).join('/').padEnd(18), f((r) => r.x.deaths).join('/').padEnd(10), f((r) => r.x.taken + '/' + r.x.seen).join('  ').padEnd(26), f((r) => r.x.ups.length + '(' + (r.x.bars || 0) + ')').join('/').padEnd(17), f((r) => r.x.lost.length).join('/').padEnd(10), f((r) => r.x.end).join(' '), R.map((r) => (r.error || r.status === 'missioncompleted' ? r.error || '' : (r.why || r.status) + (r.stuck ? ' stuck ' + r.stuck : ''))).filter(Boolean)[0] || ''); }
    console.log(done + ' of ' + ids.length * 3 + ' flights done, ' + mode + ', ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s'); process.exit(0);
  }
  let passes = 0, fails = 0; const ok = (v, m) => { if (v) passes++; else { fails++; console.log('FAIL', m); } };
  const queue = ids.slice(), res = {}; const lane = async () => { while (queue.length) { const id = queue.shift(); res[id] = await new Promise((r, j) => { const k = new Worker(__filename, { workerData: { id } }); k.once('message', r); k.once('error', j); }); } };
  await Promise.all(Array.from({ length: 8 }, lane));
  for (const id of ids) {
    const r = res[id]; if (show) console.log(id, JSON.stringify(Object.assign({}, r, { tries: undefined, left: r.status === 'missioncompleted' ? undefined : r.left })));
    ok(!r.error, id + ': ' + r.error); if (r.error) continue;
    ok(r.needs === '', id + ' needs nothing that is missing (' + r.needs + ')');
    ok(r.planet, id + ' loads with its own planet set (' + r.gfx + ')');
    ok(r.status === 'missioncompleted', id + ' is completed (' + r.status + ' ' + r.why + ' ' + (r.stuck || '') + ')');
    ok(r.msgs.includes('MISSION COMPLETED') && (r.finish === 'targets' || r.msgs.includes('DOCKING SUCCESSFUL')), id + ': the messages of its ending (' + r.finish + ')');
    ok(r.finish !== 'dock' || r.has, id + ': the ship to dock with is there');
    if (BY_PILOT[id] !== undefined) {      // in space a person's flight: it ends when it should. With a dock he is called home and flies there, without one it is over at once
      ok(r.finish === 'dock' ? r.msgs.includes('RETURN TO MOTHERSHIP') || r.ships0 === 0 : !r.msgs.includes('RETURN TO MOTHERSHIP') && r.after < 25 * 5, id + ': the end comes at the right time, ' + (r.after / 25).toFixed(1) + ' s after the last target');
      ok(r.ticks < 25 * 600 && r.lost < 3, id + ': won in ' + (r.ticks / 25).toFixed(0) + ' s with ' + r.lost + ' ships lost, at try ' + r.tries);
    }
  }
  // the menu: a briefing of our own for every mission it offers, true facts, all of them open
  if (own) {
    for (const f of ['demo/js/sf_briefs.js', 'demo/js/sf_briefs_space.js', 'demo/js/sf_frontend.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
    const F = c.SF, seen = new Set(), all = c.SF_MISSIONS.missions, open = {};
    for (const id of ids) {
      const B = F.MISSION_BRIEFS[id], m = c.SF.missionById(id), facts = F.frontFacts(m).map((q) => q.join(' ')).join(' | ');
      ok(B && B.text.length > 120 && B.tips.length >= 2 && !seen.has(B.text), id + ' has its own briefing'); if (B) seen.add(B.text);
      ok(/hangars launch more/i.test(facts) === (res[id].hangars > 0 && m.hangarCapacity > 0), id + ': the briefing tells the truth about hangars (' + facts + ')');
      ok(/(?:cruisers|stations) launch more/i.test(facts) === res[id].carriers > 0, id + ': and about cruisers and stations that launch fighters (' + res[id].carriers + ')');
      const num = (re) => { let k = 0, q; while ((q = re.exec(facts))) k += Number(q[1] || 1); return k; }, nr = num(/OBJECTIVE (?:Shoot down|Destroy) the (?:(\d+) )?(?:marked )?(?:enemy fighter|cruiser|station|satellite|tank)/g);
      ok(res[id].ships0 === nr && (res[id].targets0 > 0) === /mission target/.test(facts), id + ': and about what has to be done (' + res[id].ships0 + ' ships, ' + nr + ')');
    }
    // every built mission is open, in any order (2026-12-22); a finished one says DONE and keeps its score
    const front = Object.create(F.FrontEnd.prototype); front.progress = { done: {} };
    ok(all.filter((m) => front.state(m).key === 'open').map((m) => m.id).sort().join() === ids.slice().sort().join(), 'every built mission is open from the start, no other');
    for (const lv of ['T', 'E', 'M', 'H']) {
      const list = ids.filter((id) => id[0] === lv), way = []; let id = list[0];
      while (id && way.length < 99) { way.push(id); front.progress.done[id] = { score: 1234 }; ok(front.state(F.missionById(id)).key === 'done' && front.state(F.missionById(id)).label === '\u2713 1,234', id + ' says \u2713 with its score'); id = front.nextOf(id); }
      ok(way.join() === list.join(), 'level ' + lv + ': NEXT MISSION goes through its built missions ' + way.join(' '));
    }
  }
  console.log(ids.length + ' missions played to their end, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s'); console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
})();
