// node tests/combat_test.js — M5 combat: replays the tools/combat_sim.py oracle (a Python port written straight from the
// C/asm and the original data: Update_Frame.c, Ship_Control.c fire block, Weapons.c, Laser_Control.c, Ground_Control.c,
// Collision_Update.c, SF_ARMLink.s armcol_collisioncheck, SF_War.c, SF_Bonus.c, Bonus_Control.c, Explosion.c,
// SF_Control.c, SF_Status.c, Ship_Command.c, Maths_Stuff.s — independently of the JS) through the demo's JS and
// compares every frame: rng state, map hashes, the laser list, the ships list, the player, status, bonus status, ground
// counters, smokes, bits and the explosion queue.
//
// Fixtures: tests/fixtures/combat_<MAP>.json (+ combat_units.json), regenerate with
//   python tools/combat_sim.py --make-fixtures
// Scenarios (inputs stored explicitly in the fixture, see its inputs_format): ACADEMY1_M_09M_09 (mission M/1) guns, sams,
// weapons; EARTH1_E_11E_11 (T/9) beam, pods, megaship, parachutes; SYNTH (an invented map stored in its fixture, handed
// to the JS as a map record named after EARTH1_E_11E_11) field (fills the 223-laser and 63-ship lists), extralife.
// Unit cases: SF.laserShipCollisions, SF.scanPolyMap, SF.targetFinderFull, SF.aimLaser.
//
// JS contract (load order: sf_core, sf_tables, sf_fixed, sf_world, sf_weapons, sf_ships, sf_destruction, sf_crystals,
// sf_player, sf_combat, sf_game, data/graphics_<SET>.js, data/missions.js, maps/<MAP>.js; window = the context):
//   const world = new SF.World(rec); const game = new SF.Game(world, { turret: true }); const ctrl = new SF.PlayerControls();
//   per frame: inputs, then game.tick(ctrl, { camera: null, canSee: false }).
// Checksums: the fixture's "checksum" text (same code as the oracle).
//
// Debug a divergence:  COMBAT_TRACE=EARTH1_E_11E_11:pods:40:45 node tests/combat_test.js
//                 vs   python tools/combat_sim.py --trace EARTH1_E_11E_11:pods 40 45      (same text; diff the two)
// Only some scenarios: COMBAT_ONLY=EARTH1_E_11E_11:pods,beam;SYNTH:field   (units: COMBAT_ONLY=units)
// Look past a known divergence: COMBAT_IGNORE=score (fields left out of the comparison); COMBAT_FIXDIR=<dir> (fixtures)
// Harness self-check:  COMBAT_MOCK=rng:F (one extra draw after frame F) | shield:F (player shields - 1 after frame F)
//                      | armcol (drops the last pair of every armcol unit case)
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const FIX = process.env.COMBAT_FIXDIR ? path.resolve(process.env.COMBAT_FIXDIR) : path.join(__dirname, 'fixtures');
const MAPS = ['ACADEMY1_M_09M_09', 'EARTH1_E_11E_11', 'SYNTH'];
const JS_FILES = ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction',
  'sf_crystals', 'sf_player', 'sf_combat', 'sf_game'].map((f) => 'demo/js/' + f + '.js');
const M32 = 0xffffffff;
const STATUS = { zoomin: 0, continue: 1, missioncompleted: 2, crashed: 3, gameoverwait: 4, gameover: 5, missioncompletedwait: 6 };

let passes = 0, fails = 0;
function ok(cond, what) { if (cond) passes++; else { fails++; console.log('FAIL', what); } return cond; }
function note(s) { console.log('     ' + s); }
const errText = (e) => (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : String(e));

// ---------------------------------------------------------------------------------------------------------------
// env
const TRACE = (() => {
  const m = /^(\w+):(\w+):(\d+):(\d+)$/.exec(process.env.COMBAT_TRACE || '');
  return m ? { map: m[1], scn: m[2], lo: +m[3], hi: +m[4] } : null;
})();
const ONLY = (() => {
  const s = process.env.COMBAT_ONLY;
  if (!s) return null;
  const out = {};
  for (const part of s.split(';')) {
    if (part === 'units') { out.units = true; continue; }
    const [m, list] = part.includes(':') ? part.split(':') : [part, ''];
    out[m] = list ? new Set(list.split(',')) : 'all';
  }
  return out;
})();
const IGNORE = new Set((process.env.COMBAT_IGNORE || '').split(',').filter(Boolean));   // look past a known divergence
if (IGNORE.size) console.log('NOTE fields not compared: ' + Array.from(IGNORE).join(', ') + ' (COMBAT_IGNORE)');
const MOCK = (() => {
  const s = process.env.COMBAT_MOCK;
  if (!s) return null;
  const p = s.split(':');
  return { kind: p[0], f: +p[1] };
})();
if (MOCK) console.log('NOTE harness self-check: COMBAT_MOCK=' + process.env.COMBAT_MOCK + ' (the JS is deliberately perturbed)');

// ---------------------------------------------------------------------------------------------------------------
// load the demo in a fresh vm context (power-on: no module-level state survives from the previous scenario)
let ctx = null, SF = null, draws = 0;
function boot(graphics) {
  ctx = { console, Buffer, Math, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array,
    Float32Array, Float64Array, Promise, Map, Set, Array, Object, JSON };
  ctx.globalThis = ctx; ctx.window = ctx;
  vm.createContext(ctx);
  const files = JS_FILES.concat(['demo/data/graphics_' + graphics + '.js', 'demo/data/missions.js', 'demo/data/recipes.js']);
  for (const f of files) {
    try { vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }); }
    catch (e) { return f + ': ' + errText(e); }
  }
  SF = ctx.SF;
  const missing = SF ? ['World', 'Game', 'PlayerControls', 'rng'].filter((k) => !SF[k]) : ['SF'];
  if (missing.length) return 'missing ' + missing.join(', ');
  installDrawCounter();
  return null;
}
function installDrawCounter() {
  const r = SF.rng;
  if (r.__counted) return;
  const real = r.next;
  r.next = function () { draws++; return real.apply(this, arguments); };
  r.__counted = true;
}
function mapRecord(fx) {
  if (fx.synthetic) {
    const S = fx.synthetic;
    const b64 = (z) => Buffer.from(zlib.inflateSync(Buffer.from(z, 'base64'))).toString('base64');
    return { name: S.name, planet: S.planet, variant: S.variant, graphics: S.graphics, H_MAP: b64(S.H_MAP_zb64),
      P_MAP: b64(S.P_MAP_zb64) };
  }
  ctx.SF_MAPS = ctx.SF_MAPS || {};
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'maps', fx.map + '.js'), 'utf8'), ctx, { filename: fx.map + '.js' });
  return ctx.SF_MAPS[fx.map];
}

// ---------------------------------------------------------------------------------------------------------------
// shared with tools/combat_sim.py
function fnv(bytes, h) {
  h = h === undefined ? 0x811c9dc5 : h;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193) >>> 0;
  return h >>> 0;
}
function fnvWords(words, h) {
  h = h === undefined ? 0x811c9dc5 : h;
  for (const w0 of words) {
    const w = w0 >>> 0;
    h = Math.imul(h ^ (w & 255), 0x01000193) >>> 0;
    h = Math.imul(h ^ ((w >>> 8) & 255), 0x01000193) >>> 0;
    h = Math.imul(h ^ ((w >>> 16) & 255), 0x01000193) >>> 0;
    h = Math.imul(h ^ (w >>> 24), 0x01000193) >>> 0;
  }
  return h >>> 0;
}
function rowsFnv(rows) { let h = 0x811c9dc5; for (const r of rows) h = fnvWords(r, h); return h >>> 0; }
const inflate = (s) => new Uint8Array(zlib.inflateSync(Buffer.from(s, 'base64')));
const hex = (v) => ('0000000' + (v >>> 0).toString(16)).slice(-8);
const live = (e) => e && e.dead !== true && e.alive !== false;

class Rng {   // arm_random (SF_ARMUtils.s), for decoding draw offsets
  constructor(s1, s2) { this.s1 = s1 >>> 0; this.s2 = s2 >>> 0; }
  next() {
    const n = this.s2 & 31;
    const rot = n ? ((this.s2 >>> n) | (this.s2 << (32 - n))) >>> 0 : this.s2;
    this.s1 = (this.s1 ^ rot) >>> 0; this.s2 = (this.s2 + this.s1) >>> 0;
    return (this.s1 ^ this.s2) >>> 0;
  }
}
function drawDistance(s1, s2, t1, t2, max) {
  const r = new Rng(s1, s2);
  for (let k = 0; k <= max; k++) { if (r.s1 === t1 >>> 0 && r.s2 === t2 >>> 0) return k; r.next(); }
  return -1;
}

// ---------------------------------------------------------------------------------------------------------------
// observables of the JS side (normalised exactly like the oracle's rows)
function wrapPos(c) { let v = c % 256; if (v < 0) v += 256; return Math.floor(v * 16777216) >>> 0; }
function shipPos(s) { return [wrapPos(s.x), wrapPos(s.y), Math.round(s.z * 16777216) | 0]; }
function ownerKey(o, game) {
  if (typeof o === 'number') return o >= 0 && o < 16384 ? o : o === 1048576 ? 1048576 : M32;
  if (o && game && (o === game.proxy || o === game.ship)) return 1048576;
  return M32;
}
function bitOwner(o) { return typeof o === 'number' && o >= 0 && o < 16384 ? o : M32; }
function jsLasers(game) {
  return ((game.lasers && game.lasers.items) || []).filter(live).map((L) => [L.x >>> 0, L.y >>> 0, L.z | 0, L.x2 >>> 0,
    L.y2 >>> 0, L.z2 | 0, L.xv | 0, L.yv | 0, L.zv | 0, L.type | 0, L.counter | 0, ownerKey(L.owner, game)]);
}
function jsShipRow(e, game) {
  if (e === game.proxy) { const p = shipPos(game.ship); return [0, p[0], p[1], p[2], game.ship.shields | 0]; }
  const r = [e.type | 0, e.x >>> 0, e.y >>> 0, e.z | 0, e.shields | 0];
  const t = e.type | 0;
  if (t >= 96 && t <= 101) r.push(e.xv | 0, e.yv | 0, e.zv | 0, e.xr | 0, e.yr | 0, e.zr | 0, e.speed | 0, e.counter | 0, e.ref | 0);
  else if (t >= 48 && t <= 63) r.push(e.xv | 0, e.yv | 0, e.zv | 0, e.xr | 0);
  return r;
}
function jsShips(game) { return ((game.ships && game.ships.items) || []).filter((e) => e && e.alive === true).map((e) => jsShipRow(e, game)); }
function perfWords(p) { return [p.engine | 0, p.control | 0, p.shields | 0].concat(Array.from({ length: 13 }, (_, i) => p.weapons[i] | 0)); }
function jsPlayer(game) {
  const s = game.ship, p = shipPos(s);
  const fr = s.fire_request === null || s.fire_request === undefined ? 255 : s.fire_request | 0;
  return p.concat([s.x_rot | 0, s.y_rot | 0, s.z_rot | 0, s.x_vel | 0, s.y_vel | 0, s.z_vel | 0, s.speed | 0, s.shields | 0,
    s.damage | 0, s.damage_counter | 0, s.z_roller | 0, s.counter | 0, fr, s.podBits | 0, s.deadPlayerCounter | 0],
  perfWords(s.perf), s.normalPerf ? [1].concat(perfWords(s.normalPerf)) : [0]);
}
function jsBonus(game) {
  const b = game.bonus, a = b.adder || {};
  return [0, 1, 2, 3].map((i) => b.pickups[i] | 0).concat([b.pickupCount | 0, b.fastCrystals | 0, b.megaShip | 0,
    b.clock1 | 0, b.clock2 | 0, b.clock3 | 0, b.collisionThisFrame | 0, b.toggle | 0, a.x >>> 0, a.y >>> 0, a.z | 0, a.counter | 0]);
}
function jsSmokes() { return (Array.isArray(SF.smokeList) ? SF.smokeList : []).filter((e) => e && !e.dead).map((e) => [e.counter | 0]); }
function jsBits(game) {
  return ((game.destr && game.destr.bits) || []).filter(live).map((b) => [b.x >>> 0, b.y >>> 0, b.z | 0, b.xv | 0,
    b.yv | 0, b.zv | 0, b.type | 0, b.counter | 0, bitOwner(b.owner)]);
}
function jsExpl(game) { return ((game.destr && game.destr.explosions) || []).filter((e) => e && !e.dead).map((e) => [e.grid | 0, e.counter | 0]); }
function statusNum(s) { return typeof s === 'number' ? s : (STATUS[String(s).toLowerCase()] ?? -1); }

function jsVector(game, frame, d) {
  const lr = jsLasers(game), sr = jsShips(game), sm = jsSmokes(), br = jsBits(game), ex = jsExpl(game);
  const c = game.combat, st = c.status, beam = c.beam || {}, gs = SF.groundState || {};
  const destroyed = typeof game.destr.destroyed === 'number' ? game.destr.destroyed : null;
  return [frame, SF.rng.s1 >>> 0, SF.rng.s2 >>> 0, fnv(game.world.height), fnv(game.world.poly), fnv(game.destr.collision),
    lr.length, rowsFnv(lr), sr.length, rowsFnv(sr), fnvWords(jsPlayer(game)), statusNum(st.status), st.count | 0,
    st.dec | 0, c.lives | 0, c.defenceTimer | 0, Number(beam.onLastFrame) | 0, beam.xBend | 0, beam.yBend | 0,
    gs.laserCounter | 0, gs.missileCounter | 0, gs.hangarCounter | 0, game.podCounter | 0, SF.podShieldAdder | 0,
    fnvWords(jsBonus(game)), sm.length, rowsFnv(sm), br.length, rowsFnv(br), ex.length, rowsFnv(ex), game.destr.score | 0,
    destroyed === null ? null : destroyed | 0, d];
}

// ---------------------------------------------------------------------------------------------------------------
// inputs (the fixture's inputs_format)
function applyOps(game, ctrl, ops) {
  for (const op of ops) {
    const k = op[0];
    if (k === 'pose') {
      const s = game.ship;
      s.x = op[1] / 16777216; s.y = op[2] / 16777216; s.z = op[3] / 16777216;
      s.x_rot = op[4]; s.y_rot = op[5]; s.z_rot = op[6]; s.x_vel = op[7]; s.y_vel = op[8]; s.z_vel = op[9]; s.speed = op[10];
    } else if (k === 'target') game.proxy.target = op[1];
    else if (k === 'target_ship') {
      const e = game.ships.items.find((x) => x && x.alive === true && (x.type | 0) === op[1]);
      if (!e) throw new Error('target_ship: no live entry of type ' + op[1]);
      game.proxy.target = e;
    } else if (k === 'fire') ctrl.fire = op[1];
    else if (k === 'thrust') ctrl.thrust = op[1];
    else if (k === 'ammo') game.ship.perf.weapons[op[1]] = op[2];
    else if (k === 'pods') { for (let i = 0; i < op[1]; i++) game.arsenal.addWingPod(game.proxy); }
    else if (k === 'kill') game.ship.shields = 0;
    else if (k === 'feed') game.feed.push(op[1]);
    else throw new Error('unknown input ' + k);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// fixture decoding
function readVecs(sc, n) {
  const b = inflate(sc.vec_zb64), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const rows = [];
  for (let o = 0; o < b.length; o += 4 * n) { const r = []; for (let k = 0; k < n; k++) r.push(dv.getInt32(o + 4 * k, true)); rows.push(r); }
  return rows;
}
function readDeltas(sc) {
  const b = inflate(sc.deltas_zb64), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let o = 0;
  const out = [null];
  const list = (n) => { const a = []; for (let k = 0; k < n; k++) { a.push([dv.getUint16(o, true), b[o + 2]]); o += 3; } return a; };
  for (let f = 1; f <= sc.frames; f++) {
    const fr = {};
    let n = dv.getUint16(o, true); o += 2; fr.poly = list(n);
    n = dv.getUint16(o, true); o += 2; fr.coll = list(n);
    n = dv.getUint32(o, true); o += 4; fr.height = list(n);
    out.push(fr);
  }
  if (o !== b.length) throw new Error('deltas stream length mismatch');
  return out;
}
function oracleMapsAt(fx, sc, f) {
  const D = readDeltas(sc);
  const poly = inflate(fx.boot.poly_zb64), coll = inflate(fx.boot.coll_zb64), height = inflate(fx.boot.height_zb64);
  for (let k = 1; k <= f; k++) {
    for (const [i, v] of D[k].poly) poly[i] = v;
    for (const [i, v] of D[k].coll) coll[i] = v;
    for (const [i, v] of D[k].height) height[i] = v;
  }
  return { poly, coll, height };
}
function cellDiff(a, b, w, label, max) {
  const out = []; let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { if (out.length < max) out.push(label + ' ' + (i % w) + ',' + Math.floor(i / w) + ': oracle ' + a[i] + ', js ' + b[i]); n++; }
  return { n, out };
}

// ---------------------------------------------------------------------------------------------------------------
// trace (same text as tools/combat_sim.py trace_text)
function traceText(game, f, ops, v, fields, prev) {
  const V = {}; fields.forEach((k, i) => { V[k] = v[i]; });
  const csv = (r) => r.join(',');
  const lines = ['F' + f + ' in=' + JSON.stringify(ops) + ' rng=' + (V.s1 >>> 0) + ',' + (V.s2 >>> 0) + ' draws=' + V.draws +
    ' st=' + V.status + ',' + V.status_count + ',' + V.status_dec + ' lives=' + V.lives + ' dt=' + V.defence_timer +
    ' score=' + V.score + ' destroyed=' + V.destroyed + ' lc=' + V.laser_counter + ' mc=' + V.missile_counter + ' hc=' +
    V.hangar_counter + ' pc=' + V.pod_counter + ' psa=' + V.pod_shield_adder + ' beam=' + V.beam_on + ',' + V.beam_xb + ',' + V.beam_yb];
  lines.push('  PL ' + csv(jsPlayer(game).map((x, i) => (i < 2 ? x >>> 0 : x | 0))));
  lines.push('  BO ' + csv(jsBonus(game)));
  jsShips(game).forEach((r, k) => lines.push('  S' + k + ' ' + csv(r)));
  jsLasers(game).forEach((r, k) => lines.push('  L' + k + ' ' + csv(r)));
  jsBits(game).forEach((r, k) => lines.push('  B' + k + ' ' + csv(r)));
  lines.push('  E ' + (jsExpl(game).map((r) => r[0] + ':' + r[1]).join(' ') || '-'));
  const sm = jsSmokes();
  lines.push('  M ' + sm.length + ' ' + sm.map((r) => r[0]).join(','));
  const ch = (a, b, w) => { const o = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) o.push((i % w) + ',' + Math.floor(i / w) + ':' + a[i] + '>' + b[i]); return o; };
  const dp = ch(prev.poly, game.world.poly, 128), dc = ch(prev.coll, game.destr.collision, 128), dh = ch(prev.height, game.world.height, 256);
  lines.push('  MAP P ' + dp.length + ' ' + dp.slice(0, 12).join(' ') + ' | C ' + dc.length + ' ' + dc.slice(0, 12).join(' ') +
    ' | H ' + dh.length + ' ' + dh.slice(0, 12).join(' '));
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------------------------------
// one scenario
function runScenario(fx, scn, sc) {
  const label = fx.map + ' ' + scn;
  const fields = fx.frame_fields, idx = {};
  fields.forEach((k, i) => { idx[k] = i; });
  const cmp = fx.compared_fields;
  const vecs = readVecs(sc, fields.length);
  const inputs = {};
  for (const row of sc.inputs) inputs[row[0]] = row.slice(1);
  const err = boot(fx.graphics);
  if (!ok(!err, label + ': load the demo — ' + (err || ''))) return;
  let game, ctrl;
  try {
    const rec = mapRecord(fx);
    const world = new SF.World(rec);
    draws = 0;
    game = new SF.Game(world, { turret: true });
    installDrawCounter();
    ctrl = new SF.PlayerControls();
  } catch (e) { ok(false, label + ': boot threw ' + errText(e)); return; }
  const traceOn = TRACE && TRACE.map === fx.map && TRACE.scn === scn;
  let prev = traceOn ? { poly: game.world.poly.slice(), coll: game.destr.collision.slice(), height: game.world.height.slice() } : null;
  const compare = (f, v, want) => fields.filter((k) => cmp.includes(k) && !IGNORE.has(k) && !(k === 'destroyed' && v[idx[k]] === null) &&
    (v[idx[k]] | 0) !== (want[idx[k]] | 0));
  const v0 = jsVector(game, 0, draws);
  const d0 = compare(0, v0, vecs[0]);
  if (!ok(d0.length === 0, label + ': state after the boot (setup_tables, spawn, the pre-loop frame)' +
    (d0.length ? ' — ' + d0.join(', ') : ''))) {
    explain(fx, scn, sc, 0, v0, vecs[0], idx, game, d0, []);
    return;
  }
  let firstBad = 0;
  for (let f = 1; f <= sc.frames; f++) {
    const ops = inputs[f] || [];
    try {
      applyOps(game, ctrl, ops);
      draws = 0;
      game.tick(ctrl, { camera: null, canSee: false });
    } catch (e) { ok(false, label + ': frame ' + f + ' threw ' + errText(e)); return; }
    if (MOCK && MOCK.f === f && MOCK.kind === 'rng') SF.rng.next();
    if (MOCK && MOCK.f === f && MOCK.kind === 'shield') game.ship.shields -= 1;
    const v = jsVector(game, f, draws);
    if (traceOn && f >= TRACE.lo && f <= TRACE.hi) console.log(traceText(game, f, ops, v, fields, prev));
    if (traceOn) prev = { poly: game.world.poly.slice(), coll: game.destr.collision.slice(), height: game.world.height.slice() };
    const diff = compare(f, v, vecs[f]);
    if (diff.length && !firstBad) {
      firstBad = f;
      ok(false, label + ': first divergence at frame ' + f + ' of ' + sc.frames + ' — ' + diff.join(', '));
      explain(fx, scn, sc, f, v, vecs[f], idx, game, diff, ops, vecs[f - 1]);
      if (!traceOn) break;
    }
  }
  if (firstBad) return;
  ok(true, label + ': ' + sc.frames + ' frames identical');
  const F = sc.final;
  console.log('ok   ' + label + ': ' + sc.frames + ' frames identical (' + sc.inputs.length + ' input frames, ' +
    F.rng_draws + ' draws, score ' + F.score + ', lives ' + F.lives + ')');
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok(same(jsShips(game), F.ships.map((r) => r.map((x, i) => (i === 1 || i === 2 ? x >>> 0 : x | 0)))), label + ': final ships list (' + F.ships.length + ')');
  ok(same(jsPlayer(game).map((x, i) => (i < 2 ? x >>> 0 : x | 0)), F.player.map((x, i) => (i < 2 ? x >>> 0 : x | 0))), label + ': final player');
}

const SCALARS = ['status', 'status_count', 'status_dec', 'lives', 'defence_timer', 'beam_on', 'beam_xb', 'beam_yb',
  'laser_counter', 'missile_counter', 'hangar_counter', 'pod_counter', 'pod_shield_adder', 'score', 'destroyed',
  'nlasers', 'nships', 'nsmokes', 'nbits', 'nexpl'];
function explain(fx, scn, sc, f, v, want, idx, game, diff, ops, prevWant) {
  note('inputs this frame: ' + (ops.length ? JSON.stringify(ops) : 'none'));
  for (const k of SCALARS) if (diff.includes(k)) note(k + ': oracle ' + want[idx[k]] + ', js ' + v[idx[k]]);
  if (diff.includes('s1') || diff.includes('s2')) {
    if (prevWant) {
      const k = drawDistance(prevWant[idx.s1], prevWant[idx.s2], v[idx.s1], v[idx.s2], 60000);
      note('rng: from the oracle state at the end of frame ' + (f - 1) + ' the js state is ' + (k < 0 ? 'NOT reachable within 60000 draws' :
        k + ' draws on; the oracle drew ' + want[idx.draws] + ' (' + (k >= want[idx.draws] ? '+' : '') + (k - want[idx.draws]) + ')'));
    } else {
      const k = drawDistance(1023, 1023, v[idx.s1], v[idx.s2], 200000);
      note('rng after the boot: js is ' + (k < 0 ? 'not within 200000 draws of the seed' : k + ' draws from the seed') +
        '; oracle ' + want[idx.draws] + ' (pre-loop frame ' + fx.boot.pre_loop_draws + ')');
    }
  }
  if (diff.includes('player_fnv')) note('js player [' + jsPlayer(game).join(',') + ']' + (f === 0 ? '  oracle [' + fx.boot.player.join(',') + ']' : ''));
  if (diff.includes('ships_fnv') || diff.includes('nships')) {
    const js = jsShips(game);
    note('js ships list (' + js.length + '): ' + js.slice(0, 8).map((r) => '[' + r.join(',') + ']').join(' '));
    if (f === 0) note('oracle ships list: ' + fx.boot.ships.map((r) => '[' + r.join(',') + ']').join(' '));
  }
  if (diff.includes('lasers_fnv') || diff.includes('nlasers')) note('js lasers (' + jsLasers(game).length + '): ' + jsLasers(game).slice(0, 4).map((r) => '[' + r.join(',') + ']').join(' '));
  if (diff.includes('bonus_fnv')) note('js bonus [' + jsBonus(game).join(',') + ']');
  if (diff.includes('bits_fnv')) note('js bits (' + jsBits(game).length + '): ' + jsBits(game).slice(0, 3).map((r) => '[' + r.join(',') + ']').join(' '));
  if (diff.includes('smokes_fnv')) note('js smokes (' + jsSmokes().length + '): ' + jsSmokes().slice(0, 20).map((r) => r[0]).join(','));
  if (diff.includes('expl_fnv')) note('js explosions: ' + jsExpl(game).map((r) => r[0] + ':' + r[1]).join(' '));
  if (f > 0 && (diff.includes('poly_fnv') || diff.includes('coll_fnv') || diff.includes('height_fnv'))) {
    const O = oracleMapsAt(fx, sc, f);
    const dp = cellDiff(O.poly, game.world.poly, 128, 'poly', 8), dc = cellDiff(O.coll, game.destr.collision, 128, 'collision', 8),
      dh = cellDiff(O.height, game.world.height, 256, 'height', 8);
    for (const d of [dp, dc, dh]) if (d.n) { note(d.n + ' cells differ:'); d.out.forEach((s) => note('  ' + s)); }
  }
  const a = Math.max(1, f - 2);
  note('reproduce: python tools/combat_sim.py --trace ' + fx.map + ':' + scn + ' ' + a + ' ' + Math.max(f, 1) + '   vs   COMBAT_TRACE=' +
    fx.map + ':' + scn + ':' + a + ':' + Math.max(f, 1) + ' node tests/combat_test.js');
}

// ---------------------------------------------------------------------------------------------------------------
// unit cases
function runUnits() {
  const file = path.join(FIX, 'combat_units.json');
  if (!ok(fs.existsSync(file), 'fixture ' + path.relative(ROOT, file))) return;
  const U = JSON.parse(fs.readFileSync(file, 'utf8'));
  const err = boot('EARTH');
  if (!ok(!err, 'units: load the demo — ' + (err || ''))) return;

  // SF.laserShipCollisions
  if (ok(typeof SF.laserShipCollisions === 'function', 'units: SF.laserShipCollisions exists')) {
    let bad = 0, n = 0;
    for (const c of U.armcol) {
      const ships = c.ships.map((s) => ({ x: s[0], y: s[1], z: s[2], collisionSize: s[3], owner: null }));
      const ext = c.ext.map(() => ({ x: 0, y: 0, z: 0, collisionSize: 0, owner: null }));
      const res = (spec, me) => (spec[0] === 'self' ? me : spec[0] === 's' ? ships[spec[1]] : spec[0] === 'x' ? ext[spec[1]] : spec[1]);
      ships.forEach((s, i) => { s.owner = res(c.ships[i][4], s); });
      ext.forEach((e, j) => { e.owner = res(c.ext[j][0], e); });
      const lasers = c.lasers.map((l) => ({ x: l[0], y: l[1], z: l[2], owner: res(l[3], null) }));
      let got;
      try { got = SF.laserShipCollisions(lasers, ships, (L) => L.owner); } catch (e) { got = ['threw ' + errText(e)]; }
      const gi = (got || []).map((o, k) => (k % 2 === 0 ? lasers.indexOf(o) : ships.indexOf(o)));
      let want = c.pairs;
      if (MOCK && MOCK.kind === 'armcol') want = want.slice(0, Math.max(0, want.length - 2));
      n++;
      if (JSON.stringify(gi) !== JSON.stringify(want)) {
        if (bad < 4) { ok(false, 'units: armcol case ' + c.name + ' — oracle pairs [' + want.join(',') + '], js [' + gi.join(',') + ']'); }
        bad++;
      }
    }
    if (bad > 4) ok(false, 'units: ' + (bad - 4) + ' more armcol cases differ');
    if (!bad) { ok(true, 'units: armcol'); console.log('ok   units: SF.laserShipCollisions == armcol_collisioncheck on ' + n + ' cases (' + U.armcol_stats.registered + ' pairs; ' + U.armcol_stats.brute_force_overlaps + ' geometric overlaps)'); }
  }
  // SF.scanPolyMap
  if (ok(typeof SF.scanPolyMap === 'function', 'units: SF.scanPolyMap exists')) {
    const poly = inflate(U.scan.poly_zb64);
    let bad = 0;
    for (const c of U.scan.cases) {
      let got;
      try { got = Array.from(SF.scanPolyMap(poly, c[0], c[1])).filter((r) => r >= 0); } catch (e) { got = ['threw ' + errText(e)]; }
      if (JSON.stringify(got) !== JSON.stringify(c.slice(2))) { if (bad < 3) ok(false, 'units: scan_poly_map(' + c[0] + ',' + c[1] + ') oracle ' + (c.length - 2) + ' refs [' + c.slice(2, 8).join(',') + '...], js ' + got.length + ' [' + got.slice(0, 6).join(',') + '...]'); bad++; }
    }
    if (!bad) { ok(true, 'units: scan'); console.log('ok   units: SF.scanPolyMap == scan_poly_map on ' + U.scan.cases.length + ' cases'); }
  }
  // SF.targetFinderFull
  if (ok(typeof SF.targetFinderFull === 'function', 'units: SF.targetFinderFull exists')) {
    let bad = 0;
    for (const c of U.target_finder) {
      let got;
      try { got = Array.from(SF.targetFinderFull(c[0], c[1], c[2], c[3], c[4], c[5])).map((x) => x | 0); } catch (e) { got = ['threw ' + errText(e)]; }
      if (JSON.stringify(got) !== JSON.stringify(c.slice(6))) { if (bad < 3) ok(false, 'units: target_finder(' + c.slice(0, 6).join(',') + ') oracle [' + c.slice(6).join(',') + '], js [' + got.join(',') + ']'); bad++; }
    }
    if (!bad) { ok(true, 'units: target_finder'); console.log('ok   units: SF.targetFinderFull == target_finder on ' + U.target_finder.length + ' cases'); }
  }
  // SF.aimLaser (into the laser list of a booted game)
  if (ok(typeof SF.aimLaser === 'function', 'units: SF.aimLaser exists')) {
    let bad = 0;
    try {
      const rec = (ctx.SF_MAPS = ctx.SF_MAPS || {}, vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'maps', 'EARTH1_E_11E_11.js'), 'utf8'), ctx), ctx.SF_MAPS.EARTH1_E_11E_11);
      const game = new SF.Game(new SF.World(rec), { turret: true });
      for (const c of U.aim) {
        const before = new Set(game.lasers.items);
        SF.aimLaser(game.lasers, c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8], c[9], c[10], c[11], c[12], c[13]);
        const added = game.lasers.items.filter((L) => !before.has(L));
        const got = added.length === 1 ? [added[0].x >>> 0, added[0].y >>> 0, added[0].z | 0, added[0].x2 >>> 0, added[0].y2 >>> 0,
          added[0].z2 | 0, added[0].xv | 0, added[0].yv | 0, added[0].zv | 0, added[0].type | 0, added[0].counter | 0,
          typeof added[0].owner === 'number' ? added[0].owner : -1] : ['added ' + added.length];
        if (JSON.stringify(got) !== JSON.stringify(c.slice(14))) { if (bad < 3) ok(false, 'units: aim_laser(' + c.slice(0, 14).join(',') + ') oracle [' + c.slice(14).join(',') + '], js [' + got.join(',') + ']'); bad++; }
        for (const L of added) { if (game.lasers.remove) game.lasers.remove(L); }
      }
    } catch (e) { ok(false, 'units: aim_laser threw ' + errText(e)); bad++; }
    if (!bad) { ok(true, 'units: aim_laser'); console.log('ok   units: SF.aimLaser == aim_laser + add_laser on ' + U.aim.length + ' cases'); }
  }
}

// ---------------------------------------------------------------------------------------------------------------
for (const name of MAPS) {
  if (ONLY && !ONLY[name]) continue;
  const file = path.join(FIX, 'combat_' + name + '.json');
  if (!ok(fs.existsSync(file), 'fixture ' + path.relative(ROOT, file) + ' (python tools/combat_sim.py --make-fixtures)')) continue;
  const fx = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [scn, sc] of Object.entries(fx.scenarios)) {
    if (ONLY && ONLY[name] !== 'all' && !ONLY[name].has(scn)) continue;
    if (TRACE && !(TRACE.map === name && TRACE.scn === scn)) continue;
    try { runScenario(fx, scn, sc); } catch (e) { ok(false, name + ' ' + scn + ': ' + errText(e)); }
  }
}
if (!TRACE && (!ONLY || ONLY.units)) { try { runUnits(); } catch (e) { ok(false, 'units: ' + errText(e)); } }

console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
