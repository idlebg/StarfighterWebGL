// node tests/mission_test.js — phase 2, mission mode (demo/js/sf_mission.js) and the mission data it flies.
//
// 1. demo/data/missions.js `ships` and `paths` (tools/export_missions.py, T-037) against this file's own decoder of
//    SF_Resources/Missions/<set>/MISS_n, written from SF_Mission.h only: flightpath_count @1356, flight_paths[8] @1360
//    (long flight_points + 64 x {x_pos, y_pos, z_pos, command}), special_ships @3440, ship_special[32] @3444 (ship_sdb,
//    44 bytes). Skipped when the original files are not there (source/ is not in the repository).
// 2. The mission sim, checked against what the C says must happen (no oracle replay yet: tools/combat_sim.py does not
//    fly missions, T-039): a free flight builds no mission state; control_startmission's flags; STATUS_ZOOMIN; the
//    mothership on her flight path (big_ship_control, war_updateship_flightpath); big_ship_collision_check and the
//    docking bay; update_docking in and out; mission completed by docking (T/1) and by the last target (T/2); every
//    GROUND_* tag of status_awardmissionbonus; the chain and mission timers; friendly fire and the mutiny; the
//    mothership's death (control_registerdeath -> control_gameover).
// The sim files are loaded as tests/combat_test.js loads them (window = the vm context).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const MIS_DIR = path.join(ROOT, 'source/3do-star-fighter/SF_Resources/Missions');
let passes = 0, fails = 0, skipped = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL ' + msg); } return c; };
const P24 = 16777216;

const JS_FILES = ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction',
  'sf_crystals', 'sf_player', 'sf_combat', 'sf_mission', 'sf_game'].map((f) => 'demo/js/' + f + '.js');
const DATA = ['graphics_EARTH', 'graphics_DEATH', 'missions', 'recipes'].map((f) => 'demo/data/' + f + '.js');
function boot() {
  const ctx = { console, Buffer, Math, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array,
    Float32Array, Float64Array, Promise, Map, Set, Array, Object, JSON };
  ctx.globalThis = ctx; ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of JS_FILES.concat(DATA, ['demo/maps/index.js'])) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return ctx;
}
function mapIn(ctx, name) {
  ctx.SF_MAPS = ctx.SF_MAPS || {};
  if (!ctx.SF_MAPS[name]) vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'maps', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  return ctx.SF_MAPS[name];
}
const ctx = boot(), SF = ctx.SF, MIS = ctx.SF_MISSIONS;
function game(id, opts) {
  const m = SF.missionById(id), world = new SF.World(mapIn(ctx, m.map));
  return new SF.Game(world, Object.assign({ mission: m }, opts || {}));
}
const run = (g, ctrl, n, each) => { for (let f = 0; f < n; f++) { if (each && each(f) === false) return f; g.tick(ctrl, { camera: null, canSee: false }); } return n; };
const cell = (v) => (v >>> 0) / P24;

// ---- 1. the exported ships and flight paths ----------------------------------------------------------------------
if (!fs.existsSync(MIS_DIR)) { skipped++; console.log(require('./original.js').HOW + ': the ships and paths of the mission files are not compared'); }
else {
  let ships = 0, pts = 0;
  for (const m of MIS.missions) {
    const [set, n] = m.id.split('/'), d = fs.readFileSync(path.join(MIS_DIR, set, 'MISS_' + n));
    const be = (o) => d.readInt32BE(o);
    ok(d.length === 4924, m.id + ': 4,924 bytes');
    const fc = Math.max(0, Math.min(8, be(1356))), sc = Math.max(0, Math.min(32, be(3440)));
    ok(m.paths.length === fc && m.ships.length === sc, m.id + ': ' + fc + ' flight paths, ' + sc + ' ships');
    let same = true;
    for (let f = 0; f < fc && same; f++) {
      const o = 1360 + 260 * f, np = Math.max(0, Math.min(64, be(o)));
      if (m.paths[f].length !== np) same = false;
      for (let k = 0; k < np && same; k++) { for (let i = 0; i < 4; i++) if (m.paths[f][k][i] !== d[o + 4 + 4 * k + i]) same = false; pts++; }
    }
    ok(same, m.id + ': flight points equal the file');
    same = true;
    for (let k = 0; k < sc && same; k++) {
      const o = 3444 + 44 * k, s = m.ships[k];
      const want = { mode: d[o], side: d[o + 2], kill: d[o + 3], point: d[o + 4], override: d[o + 5], fire: d[o + 7], dist: d[o + 8], pilot: d[o + 9],
        cloak: d[o + 10], dir: d[o + 11], bombs: d[o + 13], bombTimer: d[o + 14], type: d[o + 15], init: d[o + 16], start: [d[o + 17], d[o + 18], d[o + 19]],
        sdbType: d[o + 20], targetCounter: d[o + 22], offset: [be(o + 32), be(o + 36), be(o + 40)] };
      if (JSON.stringify(s) !== JSON.stringify(want)) same = false;
      ships++;
    }
    ok(same, m.id + ': ship data blocks equal the file');
  }
  ok(ships > 600 && pts > 1000, 'compared ' + ships + ' ships and ' + pts + ' flight points');
}
{
  const t1 = SF.missionById('T/1'), t2 = SF.missionById('T/2');
  ok(t1 && t1.ships.length === 6 && t1.ships[0].type === 33 && t1.ships[0].mode === 1 && t1.ships[0].kill === 2, 'T/1: the mothership (type 33) on a flight path, must survive');
  ok(t1.dockToFinish === 1 && t1.startingDocked === 0 && t1.ground.every((g) => g[2] === 9), 'T/1: dock to finish, four random-award buildings, no targets');
  ok(t2.dockToFinish === 0 && t2.ground.filter((g) => g[2] === 0).length === 3, 'T/2: three targets, no docking');
  ok(SF.missionNeeds(t1).length === 0 && SF.missionNeeds(t2).length === 0, 'T/1 and T/2 need nothing that is not built');
  const open = MIS.missions.filter((m) => m.id[0] !== 'D'), space = open.filter((m) => /^space$/i.test(m.planet));
  ok(open.length > 40 && open.every((m) => !SF.missionNeeds(m).length && m.ships.every((s) => SF.missionShipKept(m, s))), 'no mission needs anything, none leaves a ship out (' + open.length + ')');
  ok(space.map((m) => m.id).join() === 'T/8,E/2,E/12,M/2,M/5,M/6,M/11,M/12,H/8,H/10,H/12', 'eleven of them in space: ' + space.map((m) => m.id).join());
  ok(open.filter((m) => m.ships.some((s) => s.type >> 4 === 2 && s.mode === 2)).map((m) => m.id).join() === 'M/6,H/10', 'big ships in formation: two missions in space');
  ok(SF.missionById('X/9') === null, 'an unknown mission id gives null');
}

// ---- 2. a free flight has no mission state ---------------------------------------------------------------------------
{
  const world = new SF.World(mapIn(ctx, 'ACADEMY1_BLNKBLNK')), g = new SF.Game(world, {});
  ok(g.mm === null && g.ship.dockHook === null && !g.proxy.sdb, 'a free flight builds no mission (no hooks, no data block on the player)');
  ok(g.ships.items.every((e) => e.kind !== 'big'), 'a free flight has no big ship in the list');
  ok(g.combat.status.status === 'continue', 'a free flight starts in STATUS_CONTINUE as before');
  ok(g.bonus.onChain == null && g.bonus.onClock2 == null, 'no mission timers are hooked into status_updatestatus');
}

// ---- 3. T/1: the start, STATUS_ZOOMIN, the mothership's route --------------------------------------------------------
{
  const g = game('T/1'), M = g.mm, ms = M.mother(), ctrl = new SF.PlayerControls();
  ok(!!ms && ms.kind === 'big' && ms.type === 33, 'T/1: the mothership is in the ships list');
  ok(M.skipped.join() === '4,5', 'T/1: without sf_fighters.js (this test does not load it) the 2 friends behind the mothership are left out: ' + M.skipped.join());
  ok([1, 2, 3].every((k) => M.entries[k].kind === 'car' && M.entries[k].perf === M.data.performances[9] && M.entries[k].collisionSize === 1 << 26), 'T/1: three trucks, vehicles of performances[9]');
  ok(ms.collisionSize === (1 << 26) && ms.owner === ms && ms.sdb.fire === 2 && ms.sdb.targetType === 1, 'big ship: catchment 4 cells, owns itself, keeps its flight path, multiple targets');
  const perf = M.data.performances[6];
  ok(ms.perf === perf && ms.shields === perf.shields << 5, 'the mothership flies performances[5 + 1] (shields ' + (perf.shields << 5) + ')');
  { const R = new SF.Random(); R.init(); R.next(); ok(ms.aimCounter === (R.next() & 7), 'add_ship draws aim_counter right after the player\'s draw, before setup_tables'); }
  ok(M.flagAllGroundDead === 0 && M.flagAllShipDead === 0 && M.flagWaitingToDock === 1, 'T/1 has nothing to destroy: "just docking" (flag_waitingtodock = 1)');
  ok(g.combat.status.status === 'zoomin' && g.combat.status.count === 256 && g.combat.status.dec === 8, 'mission mode starts in STATUS_ZOOMIN (256, 8)');
  ok(g.proxy.sdb && g.proxy.sdb.side === 1 && g.proxy.sdb.sdbType === 2, 'the player has its special data block (friend, SDB_TYPE_PLAYER)');
  run(g, ctrl, 32);
  ok(g.combat.status.status === 'zoomin', 'still zooming in after 32 frames');
  run(g, ctrl, 1);
  ok(g.combat.status.status === 'continue' && g.combat.status.count === 32 && M.displayLives === 32, 'STATUS_CONTINUE after 33 frames, the lives shown for 32');
  // the route: every point in order, a point is taken within 1 cell on every axis, the path loops
  const path = M.data.paths[0], seen = [0];
  let speedOk = true, maxStep = 0, px = ms.x, py = ms.y, near = true;
  for (let f = 0; f < 5200; f++) {
    const before = ms.sdb.point;
    g.tick(ctrl, { camera: null, canSee: false });
    if (ms.speed !== 640) speedOk = false;
    maxStep = Math.max(maxStep, Math.hypot(((ms.x - px) | 0) / P24, ((ms.y - py) | 0) / P24)); px = ms.x; py = ms.y;
    if (ms.sdb.point !== before) {
      seen.push(ms.sdb.point);
      const p = path[before];
      if (Math.abs(((ms.x - (p[0] << 24)) | 0) / P24) > 1.26 || Math.abs(((ms.y - (p[1] << 24)) | 0) / P24) > 1.26 || Math.abs((ms.z - (p[2] << 24)) / P24) > 1.26) near = false;
    }
  }
  ok(speedOk && maxStep <= 640 / 4096 + 1e-6, 'the mothership flies at speed 640 (' + maxStep.toFixed(4) + ' cells a frame at most)');
  const want = []; for (let k = 0; k <= seen.length - 1; k++) want.push(k % path.length);
  ok(seen.length > path.length && seen.join() === want.join(), 'she takes the 13 points in order and starts again (' + seen.length + ' points taken)');
  ok(near, 'a flight point is taken within 5 quarter cells on every axis');
  ok(g.combat.status.status === 'continue' && M.docked === null, 'nobody docked: the mission goes on');
}

// ---- 4. big_ship_collision_check: the hull, the docking bay, a turned ship --------------------------------------------
{
  const g = game('T/1'), M = g.mm, ms = M.mother(), ctrl = new SF.PlayerControls();
  const at = (lx, ly, lz) => { const n = SF.rotateNode(Math.round(lx * P24), Math.round(ly * P24), Math.round(lz * P24), ms.xr, ms.yr, ms.zr, [0, 0, 0]); return { x: (ms.x + n[0]) >>> 0, y: (ms.y + n[1]) >>> 0, z: (ms.z + n[2]) | 0 }; };
  const check = (tag) => {
    ok(M.bigShipCollisionCheck(ms, at(0, 0.125, 0.125)) === 2, tag + ': the docking spot (1/8 ahead, 1/8 up) is in the bay (2)');
    ok(M.bigShipCollisionCheck(ms, at(0, -2.3, 0.25)) === 2, tag + ': the bay reaches 2.68 cells behind the centre (model y -2.3 -> 2)');
    ok(M.bigShipCollisionCheck(ms, at(0, -3.2, 0.25)) === 0, tag + ': behind the bay mouth is free air');
    ok(M.bigShipCollisionCheck(ms, at(2.5, 0, 0.25)) === 1 && M.bigShipCollisionCheck(ms, at(-2.5, 0, 0.25)) === 1, tag + ': both engine pods are hull (1)');
    ok(M.bigShipCollisionCheck(ms, at(0, 3, 0.25)) === 1, tag + ': ahead of the bay is the hull (the bay is closed at the front)');
    ok(M.bigShipCollisionCheck(ms, at(0, 0, 0.6)) === 1 && M.bigShipCollisionCheck(ms, at(0, 0, -0.1)) === 1, tag + ': roof and floor of the tunnel are hull');
    ok(M.bigShipCollisionCheck(ms, at(0, 0, 4)) === 0 && M.bigShipCollisionCheck(ms, at(8, 0, 0)) === 0, tag + ': above and beside her: nothing');
  };
  check('heading 180');
  run(g, ctrl, 700);                                   // she has turned and banked by now
  ok(ms.xr !== (4 << 17), 'the mothership has turned (heading ' + (ms.xr >> 10) + ' / 1024)');
  check('turned');
}

// ---- 5. T/1: fly into the bay -> update_docking -> DOCKING SUCCESSFUL -> mission completed -----------------------------
{
  const g = game('T/1'), M = g.mm, ms = M.mother(), ctrl = new SF.PlayerControls(), sh = g.ship, P = g.proxy;
  run(g, ctrl, 60);
  let back = 4.0; const log = []; let fixedAt = -1, doneAt = -1, enterAt = -1;
  for (let f = 0; f < 400 && doneAt < 0; f++) {
    if (M.dock.status === 0 && back > -1) {             // along the bay's centre line, from behind, a little faster than her
      const n = SF.rotateNode(0, Math.round(-back * P24), 1 << 21, ms.xr, ms.yr, ms.zr, [0, 0, 0]);
      P.x = (ms.x + ms.xv + n[0]) >>> 0; P.y = (ms.y + ms.yv + n[1]) >>> 0; P.z = (ms.z + ms.zv + n[2]) | 0;
      sh.x_rot = ms.xr; sh.y_rot = ms.yr; sh.z_rot = ms.zr; sh.x_dir = ms.xr; sh.y_dir = ms.yr; sh.speed = 900; back -= 0.05;
    }
    g.tick(ctrl, { camera: null, canSee: false });
    for (const e of M.events) { if (e.type === 'dock') { log.push(e.state); if (e.state === 'enter') enterAt = f; if (e.state === 'fixed') fixedAt = f; } else if (e.type === 'message') log.push(e.text); }
    M.events.length = 0;
    for (const e of g.combat.events) if (e.type === 'missionCompleted') doneAt = f;
    g.combat.events.length = 0;
  }
  ok(log.join(' | ') === 'enter | DOCKING SUCCESSFUL | MISSION COMPLETED | fixed', 'docking: ' + log.join(' | '));
  ok(fixedAt - enterAt === 17, 'DOCKING_ENTER pulls the ship in for 16 frames, then DOCKING_FIXED (' + (fixedAt - enterAt) + ' frames after the bay was entered)');
  ok(doneAt - enterAt === 66, 'STATUS_MISSIONCOMPLETED 64 frames after the docking was seen (' + (doneAt - enterAt) + ')');
  ok(g.combat.status.status === 'missioncompleted' && M.dock.status === 3 && M.docked === ms, 'mission completed, docked in the mothership');
  // (the player's ship_control runs before the ships pass: it sits where she was before this frame's move)
  const n = SF.rotateNode(0, 1 << 21, 1 << 21, ms.pxr, ms.pyr, ms.pzr, [0, 0, 0]);
  ok(P.x === ((ms.px + n[0]) >>> 0) && P.y === ((ms.py + n[1]) >>> 0) && P.z === ((ms.pz + n[2]) | 0), 'docked: the fighter sits on the docking spot (of her position before this frame\'s move)');
  ok(sh.x_rot === ms.pxr && sh.y_rot === ms.pyr && sh.speed === ms.speed, 'docked: her heading and speed');
  ok(sh.shields === sh.maxShields && ms.shields === ms.perf.shields << 5, 'docking costs no shields on either side');
  g.combat.gameOver('x');
  ok(g.combat.status.status === 'missioncompleted', 'control_gameover does nothing once the mission is completed');
}

// ---- 6. T/4 starts docked: FIRE launches, the fighter leaves through the back of the bay -------------------------------
{
  const g = game('T/4'), M = g.mm, ms = M.mother(), ctrl = new SF.PlayerControls(), sh = g.ship, P = g.proxy;
  ok(M.data.startingDocked === 1 && M.dock.status === 3 && M.docked === ms, 'T/4: starting docked (DOCKING_FIXED, status.docked = the mothership)');
  ok(M.bigShipCollisionCheck(ms, P) === 2, 'after the pre-loop frame the fighter is on the docking spot');
  const log = [];
  let reEnter = false;
  for (let f = 0; f < 220; f++) {
    ctrl.fire = f === 50 ? 0 : null;
    g.tick(ctrl, { camera: null, canSee: false });
    for (const e of M.events) if (e.type === 'dock') log.push(f + ':' + e.state);
    M.events.length = 0;
    if (f > 70 && M.dock.status !== 0) reEnter = true;
  }
  ok(log.join() === '50:exit,67:out', 'FIRE at frame 50 -> DOCKING_EXIT, out 17 frames later (' + log.join() + ')');
  ok(!reEnter && M.docked === null && M.bigShipCollisionCheck(ms, P) === 0, 'the fighter is out and stays out');
  ok(sh.shields === sh.maxShields, 'the launch costs no shields');
  ok(sh.speed === 256, 'the reversed launch speed has settled at the minimum speed (' + sh.speed + ')');
}

// ---- 7. T/2: three targets, then mission completed (no docking) ---------------------------------------------------
{
  const g = game('T/2'), M = g.mm, ctrl = new SF.PlayerControls(), D = g.destr, P = g.world.poly;
  ok(M.flagAllGroundDead === 3 && M.flagWaitingToDock === 0, 'T/2: three targets to destroy, not waiting to dock');
  run(g, ctrl, 40);
  const texts = [];
  const kill = (t) => { const gr = (t[1] >> 1) * 128 + (t[0] >> 1); let n = 0; while (t[2] === 0 && n++ < 8) D.staticExplode(gr, 255); };
  const T = g.groundList.filter((o) => o[2] === 0);
  ok(T.length === 3 && T.every((t) => P[(t[1] >> 1) * 128 + (t[0] >> 1)] !== 0), 'the three targets stand on their cells');
  kill(T[0]); kill(T[1]);
  ok(M.flagAllGroundDead === 1 && T[0][2] === 7 && T[1][2] === 7 && M.enemyGroundCount >= 2, 'two down: flag_allgrounddead 1, their entries GROUND_NULL');
  run(g, ctrl, 5);
  ok(g.combat.status.status === 'continue', 'one target left: the mission goes on');
  kill(T[2]);
  run(g, ctrl, 1);
  for (const e of M.events) if (e.type === 'message') texts.push(e.text);      // (nothing clears the events here)
  ok(texts.filter((t) => t === 'MISSION TARGET DESTROYED').length === 3 && texts[texts.length - 1] === 'MISSION COMPLETED', 'messages: 3 x MISSION TARGET DESTROYED, then MISSION COMPLETED (' + texts.join(' | ') + ')');
  ok(g.combat.status.status === 'missioncompletedwait' && g.combat.status.count === 64, 'dock_to_finish is 0: STATUS_MISSIONCOMPLETEDWAIT at once');
  g.combat.events.length = 0;
  run(g, ctrl, 65);
  ok(g.combat.status.status === 'missioncompleted' && g.combat.events.some((e) => e.type === 'missionCompleted'), 'STATUS_MISSIONCOMPLETED 65 frames later');
  ok(D.score > 0, 'the targets scored (' + D.score + ')');
}

// ---- 8. the GROUND_* tags (status_awardmissionbonus) -------------------------------------------------------------------
{
  const g = game('T/2'), M = g.mm, ctrl = new SF.PlayerControls(), W = SF.WEAPON, sh = g.ship, ms = M.mother();
  run(g, ctrl, 40);
  const w = sh.perf.weapons, before = w.slice();
  M.awardMissionBonus(1, 3, 0, 0, 10, 10); M.awardMissionBonus(2, 25, 0, 0, 10, 10); M.awardMissionBonus(3, 4, 0, 0, 10, 10); M.awardMissionBonus(4, 6, 0, 0, 10, 10);
  ok(w[W.MEGA_BOMB] === before[W.MEGA_BOMB] + 3 && w[W.BEAM_LASER] === before[W.BEAM_LASER] + 25 && w[W.MULTI_MISSILE] === before[W.MULTI_MISSILE] + 4 && w[W.MINE] === before[W.MINE] + 6,
    'SWEAPONBONUS1-4 add mega bombs, beam lasers, multi-missiles, mines');
  g.combat.defenceTimer = 100; M.awardMissionBonus(5, 7, 0, 0, 10, 10);
  ok(g.combat.defenceTimer === 170, 'ADDTODEFENCETIME adds var x 10 frames');
  M.awardMissionBonus(5, 255, 0, 0, 10, 10);
  ok(g.combat.defenceTimer === 0, 'ADDTODEFENCETIME 255 wakes the defences');
  M.awardMissionBonus(10, 40, 0, 0, 10, 10);
  ok(M.timer === 40, 'TOGGLETIMER starts the mission timer');
  M.awardMissionBonus(10, 40, 0, 0, 10, 10);
  ok(M.timer === 0, 'TOGGLETIMER again stops it');
  ms.shields = 20; M.awardMissionBonus(8, 33, 0, 0, 10, 10);
  ok(ms.shields === 256 && M.timer === 33, 'SETSHIPSHIELD sets every ship of that type to 256 and falls through into the timer toggle (sic)');
  M.timer = 0;
  // RANDOMAWARD: (gridx + gridy) >> 1 odd -> a weapon from the table, even -> the crystal fountain on that cell
  const ecm = w[W.ECM];
  M.awardMissionBonus(9, 0, 0, 0, 116, 74);             // T/1's (58, 37): gridpos 95 -> entry 7, 5 ECMs
  ok(w[W.ECM] === ecm + 5, 'RANDOMAWARD on an odd cell sum gives the table\'s weapon (ECM + 5)');
  M.awardMissionBonus(9, 0, 0, 0, 130, 74);             // (65, 37): gridpos 102, even
  ok(g.bonus.adder.counter === 1024, 'RANDOMAWARD on an even cell sum starts the crystal fountain');
  // BLOWUPPREVIOUS: the entry before it in the list blows up var * 2 frames later
  const L = g.groundList, prev = L[1], gr = (prev[1] >> 1) * 128 + (prev[0] >> 1);
  ok(prev[2] === 0 && g.world.poly[gr] !== 0, 'the entry before stands');
  M.awardMissionBonus(6, 3, 2, 0, 10, 10);
  ok(M.chainNext === 1 && M.chainTimer === 6, 'BLOWUPPREVIOUS: chain_next = the entry before, chain_timer = var << 1');
  run(g, ctrl, 5);
  ok(prev[2] === 0, 'not yet after 5 frames');
  run(g, ctrl, 1);
  ok(prev[2] === 7, 'the 6th status update explodes it (static_explode 256): its entry is GROUND_NULL');
  // JAMSCANNER
  M.scannerBust = 1; M.awardMissionBonus(13, 0, 0, 0, 10, 10);
  ok(M.scannerBust === 0, 'OBJECTJAMSCANNER frees the scanner');
  // a ship's bonus (check_type 1) runs only the first switch
  const fl = M.flagAllGroundDead; M.awardMissionBonus(0, 0, 0, 1, 10, 10);
  ok(M.flagAllGroundDead === fl, 'check_type 1 (a ship): the ground-only tags do nothing');
  // FEDNETHIT
  M.hitsAllowed = 1; M.awardMissionBonus(11, 0, 0, 0, 10, 10);
  ok(M.hitsAllowed === 0 && g.combat.status.status === 'continue', 'FEDNETHIT with a hit allowed: one less');
  M.awardMissionBonus(11, 0, 0, 0, 10, 10);
  ok(g.combat.status.status === 'gameoverwait' && g.combat.status.count === 32, 'FEDNETHIT with none left: STATUS_GAMEOVERWAIT (32)');
  g.combat.events.length = 0;
  run(g, ctrl, 34);
  ok(g.combat.status.status === 'gameover' && g.combat.events.some((e) => e.type === 'missionFailed'), 'then STATUS_GAMEOVER: the mission is failed (no invented restart in mission mode)');
}
// the mission timer runs on the 32-frame clock and ends the mission
{
  const g = game('T/2'), M = g.mm, ctrl = new SF.PlayerControls();
  run(g, ctrl, 40);
  M.timer = 2;
  let over = -1;
  for (let f = 0; f < 80 && over < 0; f++) { g.tick(ctrl, { camera: null, canSee: false }); if (g.combat.status.status === 'gameoverwait') over = f; }
  ok(over >= 32 && over < 64 && M.timer === 0, 'a timer of 2 runs out on the second 32-frame clock (frame ' + over + ')');
  ok(g.combat.failedWhy === 'YOU HAVE RUN OUT OF TIME', 'the debrief knows why');
}

// ---- 9. friendly fire: 15 warnings, then a 1-in-4 roll a hit turns the mothership against you --------------------------
{
  const g = game('T/1'), M = g.mm, ms = M.mother(), ctrl = new SF.PlayerControls(), sh = g.ship, P = g.proxy;
  run(g, ctrl, 40);
  let warn = 0, mutinyAt = -1;
  for (let f = 0; f < 400 && mutinyAt < 0; f++) {
    ms.whoHit = SF.PLAYER_REF;                         // who_hit_me = the player's laser owner
    g.tick(ctrl, { camera: null, canSee: false });
    for (const e of M.events) { if (e.type === 'message' && e.text === 'WARNING ! FRIENDLY FIRE !') warn++; if (e.type === 'mutiny') mutinyAt = f; }
    M.events.length = 0;
  }
  ok(warn >= 15 && mutinyAt >= 15, 'at least 15 friendly-fire warnings before the mutiny (' + warn + ' warnings, mutiny at hit ' + (mutinyAt + 1) + ')');
  ok(ms.sdb.side === 0 && ms.sdb.mode === 1, 'the mothership is an enemy now and keeps her flight path');
  // she looks for targets every 24 frames within 40 cells and fires at the player
  P.x = (ms.x + (10 << 24)) >>> 0; P.y = ms.y; P.z = ms.z; sh.god = true;
  let fired = 0, ownerOk = true;
  for (let f = 0; f < 300; f++) {
    P.x = (ms.x + (10 << 24)) >>> 0; P.y = ms.y; P.z = ms.z;
    g.tick(ctrl, { camera: null, canSee: false });
    for (const e of M.events) if (e.type === 'bigFire') { fired++; for (const s of e.shots) if (s.laser && s.laser.owner !== ms) ownerOk = false; }
    M.events.length = 0;
  }
  ok(ms.target === P, 'ship_setmultipletargets found the player');
  ok(fired > 0 && ownerOk, 'she fires her three guns (' + fired + ' salvos; the lasers are hers)');
  // an enemy's bay does not dock: a collision instead
  const n = SF.rotateNode(0, 1 << 21, 1 << 21, ms.xr, ms.yr, ms.zr, [0, 0, 0]);
  P.x = (ms.x + n[0]) >>> 0; P.y = (ms.y + n[1]) >>> 0; P.z = (ms.z + n[2]) | 0; sh.speed = 800; sh.god = false; sh.shields = sh.maxShields;
  P.hitBy = ms;
  M.playerHitsBig(P, ms);
  ok(M.dock.thisFrame === 0 && M.dock.status === 0, 'in the bay of a hostile mothership: no docking');
  ok(sh.shields === sh.maxShields - 50 && sh.speed === -800, 'a collision instead: speed reversed, |speed| >> 4 shields off both (' + sh.shields + ')');
}

// ---- 10. the mothership dies: MOTHERSHIP DESTROYED, the mission is failed -------------------------------------------
{
  const g = game('T/1'), M = g.mm, ms = M.mother(), ctrl = new SF.PlayerControls(), D = g.destr;
  run(g, ctrl, 40);
  const score = D.score, texts = [];
  ms.shields = 0;
  run(g, ctrl, 1);
  for (const e of M.events) if (e.type === 'message') texts.push(e.text);
  ok(!ms.alive && M.mother() === null && ms.sdb.alive === 0, 'explode_ship + control_registerdeath: she is out of the list');
  ok(M.events.some((e) => e.type === 'bigShipDestroyed') && texts.includes('MOTHERSHIP DESTROYED'), 'MOTHERSHIP DESTROYED');
  ok(D.score === score + D.shipScores[33] && D.shipScores[33] > 0, 'her score is added (message_addscore, ' + D.shipScores[33] + ')');
  ok(D.bits.length > 0, 'her boxes blow into debris bits (' + D.bits.length + ')');
  ok(g.combat.status.status === 'gameoverwait' && g.combat.failedWhy === 'MOTHERSHIP DESTROYED', 'she had to survive: control_gameover');
  g.combat.events.length = 0;
  run(g, ctrl, 66);
  ok(g.combat.status.status === 'gameover' && g.combat.events.some((e) => e.type === 'missionFailed' && e.why === 'MOTHERSHIP DESTROYED'), 'STATUS_GAMEOVER: mission failed');
}

console.log(passes + ' passed, ' + fails + ' failed' + (skipped ? ', ' + skipped + ' skipped' : ''));
process.exit(fails ? 1 : 0);
