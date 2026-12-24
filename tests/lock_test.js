// node tests/lock_test.js — M5 lock-on (demo/js/sf_lockon.js) and multi-target selection (sf_combat.js), unit cases
// written from the original (Plot_Graphic.s plot_ship_graphic ~1295-1416 / plot_static_from_grid ~1770-1935,
// Draw_Land.c ~611-654, Maths_Stuff.s scan_poly_map_2, SF_War.c ship_setmultipletargets ~973-1080) and the M5
// lock-on (docs/05-flight-weapons-damage.md). No rng anywhere in these paths.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
let passes = 0, fails = 0;
function ok(c, what) { if (c) passes++; else { fails++; console.log('FAIL', what); } }

const ctx = { console, Math, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, Float32Array, Float64Array };
ctx.globalThis = ctx; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction', 'sf_crystals',
  'sf_player', 'sf_combat', 'sf_game', 'sf_lockon']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'js', f + '.js'), 'utf8'), ctx, { filename: f });
const SF = ctx.SF;
ok(typeof SF.LockOn === 'function' && typeof SF.camRot === 'function', 'sf_lockon.js loads');

// a ship candidate (sprite path: plot_ship_graphic re-tests ship_to_plot / plot_graphic_x_pos, which we set)
const ship = (type) => ({ type, x: 0, y: 0, z: 0, canSee: false, alive: true });
function cand(lock, s, P, ata, atg) { lock.S = s; lock.P = P.slice(); lock.plotShip(ship(0x10), null, 0, 0, 0, ata, atg, [0, 0, 0]); }

{ // air cone: y >= 4|x| and y >= 4|z|, smallest |x| wins, ties go to the later plotted ship
  const L = new SF.LockOn(), a = ship(0x10), b = ship(0x11);
  cand(L, a, [10, 40, 0], true, false);
  ok(L.aTemp === a && L.aX === 10, 'y == 4|x| is inside the air cone');
  const L2 = new SF.LockOn(); cand(L2, a, [10, 39, 0], true, false);
  ok(L2.aTemp === null, 'y == 4|x| - 1 is outside');
  const L3 = new SF.LockOn(); cand(L3, a, [0, 40, 11], true, false);
  ok(L3.aTemp === null, 'y < 4|z| is outside (ships: vertical cone 4|z|)');
  cand(L, b, [-10, 100, 0], true, false);
  ok(L.aTemp === b, 'equal |x|: the later plotted ship wins (ax <= air_to_air_x)');
  cand(L, a, [-11, 100, 0], true, false);
  ok(L.aTemp === b, 'a larger |x| does not replace the best');
}
{ // classes: never the player, crystals or weapons; cars only under ATG (and never under ATA alone)
  const types = { player: 0x00, crystal: 0x31, weapon: 0x61, parachute: 0x40, satellite: 0x50, car: 0x70 };
  const got = {};
  for (const k in types) { const L = new SF.LockOn(); cand(L, ship(types[k]), [0, 100, 0], true, false); got[k] = L.aTemp !== null; }
  ok(!got.player && !got.crystal && !got.weapon, 'ATA never locks the player, crystals or weapons');
  ok(got.parachute && got.satellite, 'ATA locks parachutes and satellites');
  ok(!got.car, 'ATA alone does not lock cars ("ata don\'t like trucks")');
  const L = new SF.LockOn(); cand(L, ship(types.car), [0, 100, 0], false, true);
  ok(L.aTemp !== null, 'ATG locks cars through the ship path');
  const L2 = new SF.LockOn(); cand(L2, ship(0x10), [0, 100, 0], false, true);
  ok(L2.aTemp === null, 'ATG alone does not take a small ship');
  const L3 = new SF.LockOn(); cand(L3, ship(256 + 5), [0, 100, 0], true, false);
  ok(L3.aTemp === null, 'sections (type >= 256) are never candidates');
}

// a minimal game for drawLand's decision (camera above 40 cells: no ground scan, no ships, no bits)
function stubGame() {
  return { world: { poly: new Uint8Array(16384), height: new Uint8Array(65536) }, gfx: { statics: {} },
    destr: { setId: SF.GRAPHICS_SET.EARTH_LAND, bits: [] }, ships: { items: [] }, lasers: { items: [] },
    proxy: { target: 'unchanged' }, ship: {} };
}
const HIGH = { x: 0, y: 0, z: 50 << 24, cx: 0, cy: 0, cz: 0, internal: false };
{ // the decision (Draw_Land.c ~611-643): ATG compares air and ground, ground wins ties; ATA alone takes the air scan
  const g = stubGame(), L = new SF.LockOn(), s = ship(0x10);
  L.aTemp = s; L.aX = 7; L.gTemp = 300; L.gX = 7;
  L.drawLand(g, HIGH, { atg: true, ata: false, lastFire: 255 });
  ok(g.proxy.target === 300, 'ATG: equal |x| -> the ground object wins (air_to_air_x < air_to_ground_x is strict)');
  L.aTemp = s; L.aX = 6; L.gTemp = 300; L.gX = 7;
  L.drawLand(g, HIGH, { atg: true, ata: false, lastFire: 255 });
  ok(g.proxy.target === s, 'ATG: a nearer-to-centre ship wins');
  L.aTemp = null; L.aX = 1 << 30; L.gTemp = 300; L.gX = 3;
  L.drawLand(g, HIGH, { atg: false, ata: true, lastFire: 255 });
  ok(g.proxy.target === null, 'ATA alone ignores the ground scan');
  L.aTemp = s; L.aX = 9; L.gTemp = 300; L.gX = 3;
  L.drawLand(g, HIGH, { atg: false, ata: true, lastFire: SF.WEAPON.BEAM_LASER });
  ok(g.proxy.target === 300, 'last_fire_request BEAM keeps the air-v-ground comparison for ATA');
  L.aTemp = null; L.aX = 1 << 30; L.gTemp = 0; L.gX = 0;
  L.drawLand(g, HIGH, { atg: true, ata: false, lastFire: 255 });
  ok(g.proxy.target === null, 'grid ref 0 is NULL (no target)');
  g.proxy.target = 'kept';
  L.drawLand(g, HIGH, { atg: false, ata: false, lastFire: 255 });
  ok(g.proxy.target === 'kept', 'with neither ATA nor ATG selected the target is left as it was');
  ok(L.gTemp === 0 && L.aTemp === null && L.gX === (1 << 30) && L.aX === (1 << 30), 'the candidates are reset after the decision');
}
{ // two-tick latency: a candidate collected in pass k is decided in pass k + 1
  const g = stubGame(), L = new SF.LockOn();
  L.drawLand(g, HIGH, { atg: true, ata: false, lastFire: 255 });
  ok(g.proxy.target === null, 'first pass: nothing collected yet');
}
{ // scan_poly_map_2: window x quad-aligned down, rows from y0, ids 1..247, collision pointers excluded
  const P = new Uint8Array(16384);
  P[(5 << 7) | 8] = 3; P[(5 << 7) | 9] = 248; P[(5 << 7) | 11] = 60; P[(37 << 7) | 8] = 2; P[(5 << 7) | 40] = 7; P[(4 << 7) | 8] = 1;
  P[(36 << 7) | 39] = 5;
  const f = SF.scanPolyMap2(P, 10, 5);
  ok(f.length === 3 && f[0] === ((5 << 7) | 8) && f[1] === ((5 << 7) | 11) && f[2] === ((36 << 7) | 39),
    'scan_poly_map_2: x from 10 & ~3 = 8 (columns 8..39), rows 5..36, row by row; ids 1..247, pointer 248 out; row 37, row 4 and column 40 outside');
  const Q = new Uint8Array(16384); Q[(4 << 7) | 1] = 4; Q[(4 << 7) | 30] = 4; Q[(4 << 7) | 125] = 4;
  const w = SF.scanPolyMap2(Q, 126, 4);
  ok(w.length === 2 && w[0] === ((4 << 7) | 125) && w[1] === ((4 << 7) | 1), 'the window wraps at 128 (columns 124..127 then 0..27, in that order)');
}
{ // rotate_node_x_y_z_camera: 32-bit wrapping sums, then asr 12
  const rows = [[4096, 0, 0], [0, 4096, 0], [0, 0, 4096]];
  const o = SF.camRot(rows, 1 << 19, 0, 0, [0, 0, 0]);
  ok(o[0] === ((Math.imul(1 << 19, 4096) | 0) >> 12), 'camRot wraps like the ARM (no float sums)');
}
{ // ship_setmultipletargets: the LAST three qualifying ships in list order (the distance table is never updated)
  const g = { ships: { items: [] } };
  const C = Object.create(SF.Combat.prototype); C.g = g;
  const me = { x: 0, y: 0, z: 0, target: 1, target2: 1, target3: 1 };
  const mk = (x, side, alive) => ({ alive: true, x: x << 24, y: 0, z: 0, sdb: { alive: alive == null ? 1 : alive, side } });
  const a = mk(1, 0), b = mk(39, 0), c = mk(2, 0), d = mk(3, 1), e = mk(41, 0), f = mk(5, 0, 0), h = mk(4, 0);
  g.ships.items = [a, b, c, d, e, f, h, { alive: true, x: 0, y: 0, z: 0 }];
  const r = C.setMultipleTargets(me);
  ok(r === 1 && me.target === h && me.target2 === c && me.target3 === b, 'last three enemies within 40 cells, latest first (friend, dead, 41 cells and no-sdb entries skipped)');
  g.ships.items = [d];
  ok(C.setMultipleTargets(me) === 0 && me.target === null && me.target2 === null, 'no enemy: returns 0 and clears target / target2 / target3');
  // missileGuidance fixes quirk #33: picks nearest 3 enemies instead of last 3 in list order
  SF.combatOptions.missileGuidance = true;
  g.ships.items = [a, b, c, d, e, f, h];
  const rNear = C.setMultipleTargets(me);
  SF.combatOptions.missileGuidance = false;
  ok(rNear === 1 && me.target === a && me.target2 === c && me.target3 === h, 'missileGuidance: setMultipleTargets picks nearest 3 enemies (x=1, 2, 4)');
}

{ // STEADY TARGET LOCK (invented): the lock decides nothing itself, it takes what the pilot means (SF.Aim; tests/aim_test.js) while that stands in the cone
  ok(SF.lockOptions && SF.lockOptions.stickyLock === false, 'SF.lockOptions.stickyLock defaults to false');
  const REF = (10 << 7) | 50, g = stubGame(), L = new SF.LockOn(), s = ship(0x10), foe = ship(0x11); let meant = null; g.combat = { aim: { lock: () => meant } };
  const S = SF.cameraRows(HIGH.cx, HIGH.cy, HIGH.cz, []), LOW = Object.assign({}, HIGH, { x: 100 << 24, y: 0 }), put = (e, deg) => { const r = deg * Math.PI / 180, d = 30; e.x = (100 << 24) + Math.round(Math.sin(r) * d * 16777216); e.y = -Math.round(Math.cos(r) * d * 16777216) >>> 0; e.z = 50 << 24; return e; };
  // which way does this camera look? take the side on which a ship dead ahead is in the cone
  const ahead = [0, 180].find((a) => L.inCone(put(foe, a), S, LOW.x, LOW.y, LOW.z, g.world.height, false)); ok(ahead !== undefined && !L.inCone(put(foe, ahead + 180), S, LOW.x, LOW.y, LOW.z, g.world.height, true), 'the cone lies before the camera, not behind it');
  const cone = (deg, has) => L.inCone(put(foe, ahead + deg), S, LOW.x, LOW.y, LOW.z, g.world.height, has);
  ok(cone(26, false) && cone(-26, false) && !cone(28, false) && !cone(-28, false), 'a new lock within 27 degrees'); ok(cone(30, true) && cone(-30, true) && !cone(32, true), 'and it holds to 31');
  const decide = (o) => { L.aTemp = s; L.aX = 0; L.gTemp = 300; L.gX = 0; L.drawLand(g, LOW, Object.assign({ atg: true, ata: true, lastFire: 255 }, o)); return g.proxy.target; };
  put(foe, ahead + 20); meant = foe; ok(decide() === 300, 'without the option the original decides');
  SF.lockOptions.stickyLock = true; g.proxy.target = null;
  ok(decide() === foe && L.aScan === foe && L.gScan === 0, 'with it what he means is locked, whatever stands nearer to the middle');
  put(foe, ahead + 30); ok(decide() === foe, 'it is held when it drifts out to 30 degrees'); g.proxy.target = null; ok(decide() === null, 'but not taken there');
  meant = null; ok(decide() === null, 'nothing meant (or nothing this missile can lock): no lock, never something else');
  meant = REF; ok(decide() === (L.inCone(REF, S, LOW.x, LOW.y, LOW.z, g.world.height, false) ? REF : null), 'a place on the ground goes the same way');
  g.proxy.target = 'unchanged'; meant = foe; L.drawLand(g, LOW, { atg: false, ata: false, lastFire: 255 }); ok(g.proxy.target === 'unchanged', 'no missile selected: the lock stays as it was, as in the original');
  SF.lockOptions.stickyLock = false;
}

console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
