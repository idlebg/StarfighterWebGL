// tests/sim_state.js — what the tests of the fighters and of the battles share (fighter_test.js, battle_test.js): the simulation in
// a context of its own, the fixtures' formats, and our state in the fixtures' words. No test by itself.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..'), FIXDIR = path.join(__dirname, 'fixtures');
const ONE = 16777216, KEY_PLAYER = 1 << 20, KEY_LIST = (1 << 20) + 1, KEY_GONE = (1 << 20) + 255;
const STATUS = { zoomin: 0, continue: 1, missioncompleted: 2, crashed: 3, gameoverwait: 4, gameover: 5, missioncompletedwait: 6 };
const SIM_JS = ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction', 'sf_crystals',
  'sf_player', 'sf_combat', 'sf_mission', 'sf_wing', 'sf_fighters', 'sf_battle_cfg', 'sf_battle', 'sf_game', 'sf_camera'].map((f) => 'demo/js/' + f + '.js');
const s32 = (v) => v | 0;

// the simulation without a page: a context with SF, the exported data and the maps asked for. ctx.draws counts arm_random's calls
function loadGame(maps) {
  const ctx = { console, Buffer };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  const data = fs.readdirSync(path.join(ROOT, 'demo', 'data')).filter((f) => /^(graphics_|missions|recipes).*\.js$/.test(f)).sort()
    .map((f) => 'demo/data/' + f);
  for (const f of SIM_JS.concat(data, ['index'].concat(maps).map((m) => 'demo/maps/' + m + '.js'))) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  const r = ctx.SF.rng, real = r.next;
  ctx.draws = 0;
  r.next = function () { ctx.draws++; return real.apply(this, arguments); };
  return ctx;
}
const unz = (s) => zlib.inflateSync(Buffer.from(s, 'base64'));
function readRows(s, cols) {                 // 4 byte planes per column -> rows of int32
  const b = unz(s), n = b.length / 4 / cols, rows = [];
  for (let r = 0; r < n; r++) {
    const row = new Int32Array(cols);
    for (let c = 0; c < cols; c++) { const o = c * 4 * n + r; row[c] = b[o] | (b[o + n] << 8) | (b[o + 2 * n] << 16) | (b[o + 3 * n] << 24); }
    rows.push(row);
  }
  return rows;
}
const BASIS = 0x811C9DC5;
function fnvWords(words, h) {
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    h = Math.imul(h ^ (w & 255), 0x01000193); h = Math.imul(h ^ ((w >>> 8) & 255), 0x01000193);
    h = Math.imul(h ^ ((w >>> 16) & 255), 0x01000193); h = Math.imul(h ^ (w >>> 24), 0x01000193);
  }
  return h;
}
const rowsFnv = (rows) => { let h = BASIS; for (const r of rows) h = fnvWords(r, h); return h | 0; };
const fnvBytes = (b) => { let h = BASIS; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193); return h | 0; };

// ---- our state in the fixture's rows (the same observables as tests/combat_test.js)
const pos = (c) => { let v = c % 256; if (v < 0) v += 256; return Math.floor(v * ONE) | 0; };
const live = (e) => e && e.dead !== true && e.alive !== false;
function ownerKey(o, g) { return typeof o === 'number' ? (o >= 0 && o < 16384 ? o : o === KEY_PLAYER ? KEY_PLAYER : -1) : o === g.proxy ? KEY_PLAYER : -1; }
function shipRow(e, g) {
  if (e === g.proxy) return [0, pos(g.ship.x), pos(g.ship.y), Math.round(g.ship.z * ONE) | 0, g.ship.shields | 0];
  const r = [e.type, e.x | 0, e.y | 0, e.z | 0, e.shields | 0], t = e.type;
  if (t >= 96 && t <= 101) r.push(e.xv, e.yv, e.zv, e.xr, e.yr, e.zr, e.speed, e.counter, e.ref | 0);
  else if (t >= 48 && t <= 63) r.push(e.xv, e.yv, e.zv, e.xr);
  return r;
}
const perfWords = (p) => [p.engine, p.control, p.shields].concat(Array.from({ length: 13 }, (_, i) => p.weapons[i] | 0));
const laserRows = (g) => g.lasers.items.map((L) => [L.x | 0, L.y | 0, L.z | 0, L.x2 | 0, L.y2 | 0, L.z2 | 0, L.xv, L.yv, L.zv, L.type, L.counter, ownerKey(L.owner, g)]);
const shipRows = (g) => g.ships.items.filter((e) => e.alive).map((e) => shipRow(e, g));
function effectRows(ctx, g) {                // smokes, pieces of debris, explosions
  const sm = ctx.SF.smokeList.filter((e) => !e.dead).map((e) => [e.counter | 0]);
  const br = g.destr.bits.filter(live).map((e) => [e.x | 0, e.y | 0, e.z | 0, e.xv, e.yv, e.zv, e.type, e.counter, typeof e.owner === 'number' && e.owner >= 0 && e.owner < 16384 ? e.owner : -1]);
  const ex = g.destr.explosions.filter((e) => !e.dead).map((e) => [e.grid | 0, e.counter | 0]);
  return { sm, br, ex };
}
const fireOf = (s) => (s.fire_request === null || s.fire_request === undefined ? 255 : s.fire_request | 0);
function flightWords(ctx, s) {               // the player's words of flight_*.json
  const SF = ctx.SF, p = s.perf;
  return [pos(s.x), pos(s.y), Math.round(s.z * ONE) | 0, s.x_rot, s.y_rot, s.z_rot, s.x_dir, s.y_dir, s.x_vel, s.y_vel, s.z_vel, s.speed, s.x_control,
    s.y_control, s.z_control, s.thrust_control, s.z_roller, s.damage, s.damage_counter, s.shields, s.counter, fireOf(s), s.deadPlayerCounter | 0,
    p.engine + (p.control << 8) + (p.shields << 16), SF.rng.s1, SF.rng.s2];
}
const FIELD = { x_pos: 'x', y_pos: 'y', z_pos: 'z', x_rot: 'xr', y_rot: 'yr', z_rot: 'zr', x_dir: 'xDir', y_dir: 'yDir', x_vel: 'xv', y_vel: 'yv', z_vel: 'zv',
  x_control: 'xc', y_control: 'yc', z_control: 'zc', thrust_control: 'thrustControl', z_roller: 'zRoller', misc_counter: 'miscCounter', fire_request: 'fireRequest',
  last_fire_request: 'lastFireRequest', damage_counter: 'damageCounter', can_see: 'canSee', command_counter: 'commandCounter', attacker_rating: 'attackerRating',
  aim_counter: 'aimCounter', aim_x_vel: 'aimXVel', aim_goto_x: 'aimGotoX', aim_goto_y: 'aimGotoY', aim_goto_z: 'aimGotoZ', aim_x_rot: 'aimXRot', aim_y_rot: 'aimYRot',
  aim_z_rot: 'aimZRot', goto_x: 'gotoX', goto_y: 'gotoY', goto_z: 'gotoZ', what_hit_me: 'hitBy', who_hit_me: 'whoHit', flightpath_point: 'point', control_mode: 'mode',
  distance_check: 'dist', bomb_todrop: 'bombs', bomb_timer: 'bombTimer', target_counter: 'targetCounter' };
const REFS = new Set(['owner', 'target', 'target2', 'target3', 'what_hit_me', 'who_hit_me', 'command_address']);
const BLOCK = new Set(['side', 'control_mode', 'flightpath_point', 'distance_check', 'bomb_todrop', 'bomb_timer', 'target_counter']);
// fields of the ship_stack that our big ships do not have (nothing reads them there): not compared for a big ship
const NOT_BIG = new Set(['x_dir', 'y_dir', 'z_control', 'thrust_control', 'command', 'command_counter', 'attacker_rating', 'aim_counter', 'aim_x_vel',
  'aim_goto_x', 'aim_goto_y', 'aim_goto_z', 'aim_x_rot', 'aim_y_rot', 'aim_z_rot']);
// theirs: the oracle's rows of the frame (only the words of NOT_BIG are taken from them, so that the rows' checksum can be compared)
// raw: a reference to an entry that is gone names whoever has its slot now (the battles)
// zero: the words of NOT_BIG are 0 in the oracle's rows (its sparse files)
function fighterRows(ctx, g, words, theirs, raw, zero) {
  const list = g.ships.items.filter((e) => e.alive), out = [], P = ctx.SF.PLAYER_REF;
  const key = (v) => {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number') return v === P ? KEY_PLAYER : v;
    if (v === g.proxy) return KEY_PLAYER;
    const i = list.indexOf(raw ? g.ships.now(v) : v);
    return i < 0 ? KEY_GONE : KEY_LIST + i;
  };
  list.forEach((e, i) => {
    const big = (e.type >> 4 === 2 || e.type >> 4 === 5 || e.type >> 4 === 7) && !!g.mm, ref = zero ? null : theirs[out.length];
    if ((e.type >> 4) !== 1 && !big) return;
    out.push(words.map((w, k) => {
      if (w === 'index') return i;
      if (big && NOT_BIG.has(w)) return ref ? ref[k] : 0;
      if (BLOCK.has(w)) return e.sdb[FIELD[w] || w] | 0;
      if (w === 'command_address') return Array.isArray(e.sdb.command) ? 0 : key(e.sdb.command);
      const v = e[FIELD[w] || w];
      return REFS.has(w) ? s32(key(v)) : s32(v);
    }));
  });
  return out;
}
const byName = (names, a, b) => names.filter((_, i) => a[i] !== b[i]).map((k) => { const i = names.indexOf(k); return k + ' ' + a[i] + ' (oracle ' + b[i] + ')'; });

module.exports = { ROOT, FIXDIR, perfWords, ONE, KEY_PLAYER, KEY_LIST, KEY_GONE, STATUS, BASIS, s32, loadGame, unz, readRows, fnvWords, rowsFnv, fnvBytes, pos, live,
  ownerKey, laserRows, shipRows, effectRows, fireOf, flightWords, fighterRows, byName, NOT_BIG };
