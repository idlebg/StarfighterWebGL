// node tests/destr_test.js — M3 destruction: replays the tools/destr_sim.py oracle (a Python port written straight
// from the C/asm: Setup_Tables.c, Collision.s, Explosion.c, Graphics_Set.c, Bit_Control.c, Smoke_Control.c,
// SF_ARMLink.s, Maths_Stuff.s — independently of the JS) through the demo's JS and compares every frame.
//
// Fixtures: tests/fixtures/destr_<MAP>.json, regenerate with `python tools/destr_sim.py --make-fixtures`.
// Scenarios, ACADEMY1_M_09M_09 / EARTH1_E_11E_11: setup (setup_tables only), chain (a LINK/pipe run, 120 frames),
// towers (every section tower type on the map, 200 frames), strike (40 seeded static_explode calls over 100 frames,
// then 300), rubble (a building, then its rubble hit until cleared, +60 frames). SYNTH (an invented map stored raw in
// its fixture, built to reach the limits the real maps never reach): setup (touching big objects -> collision
// pointers overwrite objects), sections (75 towers at once: the 62-slot ships list fills), flood (61 chain cells: the
// 31-slot explosion list fills), seam (links across the x seam, the object at grid ref 0, touching big objects),
// strike. Inputs are stored explicitly in the fixture: [frame, grid, damage, ...].
//
// JS contract (load order: sf_core, sf_tables, sf_fixed, sf_world, sf_weapons, sf_ships, sf_destruction,
// data/graphics_EARTH.js, maps/<MAP>.js; the context's `window` is the context itself):
//   const world = new SF.World(SF_MAPS[name]); const ships = new SF.ShipList();
//   const d = new SF.Destruction(world, SF.gfxFor(world), ships);  SF.rng.init(); d.setup();
//   per frame: [inputs: d.staticExplode(grid, damage)] SF.smokeTick(); d.bitUpdate(); d.explosionUpdate();
//              ships.each(s => d.shipControl(s)); d.collisionPass(); ships.resort();
//   observables: world.poly / d.collision (Uint8Array 16384, (y<<7)|x), world.height (65536), SF.rng.s1/s2,
//   d.score, d.destroyed, d.scores (64), d.bits [{x,y,z,xv,yv,zv,type,counter,owner}], d.explosions
//   [{grid,counter,dead}], ships.items [{kind:'section', alive, x, y, z, shields}]; d.onAddBonus stays null.
// Checksums (same as the oracle): see the fixture's "checksum" text. The rng draws are counted by wrapping
// SF.rng.next (diagnostics only).
//
// Debug a divergence:   DESTR_TRACE=ACADEMY1_M_09M_09:towers:40:45 node tests/destr_test.js
//                  vs   python tools/destr_sim.py --trace ACADEMY1_M_09M_09:towers 40 45     (same format; diff them)
// Only some scenarios:  DESTR_ONLY=EARTH1_E_11E_11:chain,strike
// Harness self-check:   DESTR_MOCK=rng:F (one extra draw after bitUpdate at frame F) | recipe:T:R (cells of type T
//                       turn into R instead of their rubble) | hits:T:H (graphics hits_counter of type T = H)
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const FIX = path.join(__dirname, 'fixtures');
const MAPS = ['ACADEMY1_M_09M_09', 'EARTH1_E_11E_11', 'SYNTH'];   // SYNTH = invented map stored in its fixture
const JS_FILES = ['demo/js/sf_core.js', 'demo/js/sf_tables.js', 'demo/js/sf_fixed.js', 'demo/js/sf_world.js',
  'demo/js/sf_weapons.js', 'demo/js/sf_ships.js', 'demo/js/sf_destruction.js', 'demo/data/graphics_EARTH.js',
  // T-026: EARTH1_E_11E_11 is flown with the sea set (its mission's planettype); its recipes come from recipes.js as in the page
  'demo/data/graphics_EARTH2.js', 'demo/data/recipes.js'];

let passes = 0, fails = 0;
function ok(cond, what) { if (cond) passes++; else { fails++; console.log('FAIL', what); } return cond; }
function note(s) { console.log('     ' + s); }

// ---------------------------------------------------------------------------------------------------------------
// env
const TRACE = (() => {
  const m = /^(?:(\w+):)?(\w+):(\d+):(\d+)$/.exec(process.env.DESTR_TRACE || '');
  return m ? { map: m[1] || MAPS[0], scn: m[2], lo: +m[3], hi: +m[4] } : null;
})();
const ONLY = (() => {
  const s = process.env.DESTR_ONLY;
  if (!s) return null;
  const out = {};
  for (const part of s.split(';')) {
    const [m, list] = part.includes(':') ? part.split(':') : [MAPS[0], part];
    out[m] = new Set(list.split(','));
  }
  return out;
})();
const MOCK = (() => {
  const s = process.env.DESTR_MOCK;
  if (!s) return null;
  const p = s.split(':');
  return { kind: p[0], a: +p[1], b: +p[2] };
})();
if (MOCK) console.log('NOTE harness self-check: DESTR_MOCK=' + process.env.DESTR_MOCK + ' (the JS is deliberately perturbed)');

// ---------------------------------------------------------------------------------------------------------------
// load the demo in a vm. Every scenario boots a fresh context: it is the first mission after power-on, so the graphics
// file has just been loaded and setup_tables relocates it (score fix, 135 draws on EARTH). Module-level caches in the
// JS (like SF_Access.c's cache_planet) cannot leak from one scenario into the next.
let ctx = null, SF = null, loadError = null, API = null;
function boot() {
  ctx = { console, Buffer, Math, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array,
    Float32Array, Float64Array, Promise };
  ctx.globalThis = ctx; ctx.window = ctx;
  vm.createContext(ctx);
  loadError = null;
  for (const f of JS_FILES) {
    try { vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }); }
    catch (e) { loadError = loadError || (f + ': ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e)); }
  }
  SF = ctx.SF;
  API = SF ? ['World', 'ShipList', 'Destruction', 'gfxFor', 'smokeTick', 'rng'].filter((k) => !SF[k]) : ['SF'];
  if (!loadError && API.length === 0) installDrawCounter();
  return !loadError && API.length === 0;
}
boot();
ok(!loadError, 'load demo scripts' + (loadError ? ' — ' + loadError : ''));
ok(API.length === 0, 'JS contract: SF.World/ShipList/Destruction/gfxFor/smokeTick/rng present' +
  (API.length ? ' — missing ' + API.join(', ') : ''));

let SYNTH_REC = null;   // { name, planet, variant, graphics, H_MAP, P_MAP (base64) } from destr_SYNTH.json
function loadMapScript(name) {
  if (name === 'SYNTH') return SYNTH_REC;
  ctx.SF_MAPS = ctx.SF_MAPS || {};
  if (!ctx.SF_MAPS[name]) vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'maps', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  return ctx.SF_MAPS[name];
}
const rawMap = require('./original.js').map;      // the original's bytes, or the converted ones

// ---------------------------------------------------------------------------------------------------------------
// shared with tools/destr_sim.py
const M32 = 0xffffffff;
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
const ownerKey = (o) => (typeof o === 'number' && o >= 0 && o < 16384 ? o : M32);
const hex = (v) => ('0000000' + (v >>> 0).toString(16)).slice(-8);

class Rng {   // arm_random, for decoding draw offsets (SF_ARMUtils.s)
  constructor(s1, s2) { this.s1 = s1 >>> 0; this.s2 = s2 >>> 0; }
  next() {
    const n = this.s2 & 31;
    const rot = n ? ((this.s2 >>> n) | (this.s2 << (32 - n))) >>> 0 : this.s2;
    this.s1 = (this.s1 ^ rot) >>> 0; this.s2 = (this.s2 + this.s1) >>> 0;
    return (this.s1 ^ this.s2) >>> 0;
  }
}
function drawDistance(s1, s2, t1, t2, max) {   // draws from (s1,s2) to (t1,t2), or -1
  const r = new Rng(s1, s2);
  for (let k = 0; k <= max; k++) { if (r.s1 === t1 >>> 0 && r.s2 === t2 >>> 0) return k; r.next(); }
  return -1;
}

// ---------------------------------------------------------------------------------------------------------------
// observables of the JS side
function jsBits(d) {
  return (d.bits || []).filter((b) => b && b.dead !== true && b.alive !== false).map((b) => [b.x >>> 0, b.y >>> 0,
    b.z | 0, b.xv | 0, b.yv | 0, b.zv | 0, b.type | 0, b.counter | 0, ownerKey(b.owner)]);
}
function jsShips(ships) {
  return (ships.items || []).filter((s) => s && s.alive !== false).map((s) => [s.x >>> 0, s.y >>> 0, s.z | 0, s.shields | 0]);
}
function jsExpl(d) { return (d.explosions || []).filter((e) => e && !e.dead).map((e) => [e.grid | 0, e.counter | 0]); }

function jsVector(st, frame, draws) {
  const { world, d, ships } = st;
  const pf = fnv(world.poly), cf = fnv(d.collision), hf = fnv(world.height);
  const ex = jsExpl(d), br = jsBits(d), sr = jsShips(ships);
  const ef = rowsFnv(ex);
  const all = fnvWords([pf, cf, hf, SF.rng.s1, SF.rng.s2, br.length, sr.length, ex.length, ef]);
  const sm = jsSmokes();
  return [frame, all, pf, cf, hf, SF.rng.s1, SF.rng.s2, br.length, sr.length, ex.length, ef, rowsFnv(br), rowsFnv(sr),
    d.score, d.destroyed].concat(draws, sm ? [sm.length, rowsFnv(sm.map((c) => [c]))] : [0, 0]).map((v) => v | 0);
}
function jsSmokes() {   // live smoke counters in list order, if the JS models the smoke list (SF.smokeList)
  return Array.isArray(SF.smokeList) ? SF.smokeList.filter((e) => e && !e.dead).map((e) => e.counter | 0) : null;
}

// ---------------------------------------------------------------------------------------------------------------
// fixture decoding
function readVecs(sc, fields) {
  const b = inflate(sc.vec_zb64), n = fields.length, dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const rows = [];
  for (let o = 0; o < b.length; o += 4 * n) { const r = []; for (let k = 0; k < n; k++) r.push(dv.getInt32(o + 4 * k, true)); rows.push(r); }
  return rows;
}
function readDeltas(sc) {   // -> per frame { poly: [[i,v]], coll, height, expl: [[grid, counter]] }
  const b = inflate(sc.deltas_zb64), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let o = 0;
  const out = [null];
  const list = (n) => { const a = []; for (let k = 0; k < n; k++) { a.push([dv.getUint16(o, true), b[o + 2]]); o += 3; } return a; };
  for (let f = 1; f <= sc.frames; f++) {
    const fr = {};
    let n = dv.getUint16(o, true); o += 2; fr.poly = list(n);
    n = dv.getUint16(o, true); o += 2; fr.coll = list(n);
    n = dv.getUint32(o, true); o += 4; fr.height = list(n);
    n = b[o]; o += 1; fr.expl = [];
    for (let k = 0; k < n; k++) { fr.expl.push([dv.getUint16(o, true), dv.getInt8(o + 2)]); o += 3; }
    out.push(fr);
  }
  if (o !== b.length) throw new Error('deltas stream length mismatch');
  return out;
}
function oracleMapsAt(fx, sc, deltas, f) {
  const poly = inflate(fx.setup.poly_zb64), coll = inflate(fx.setup.coll_zb64);
  const height = fx.synthetic ? inflate(fx.synthetic.H_MAP_zb64) : new Uint8Array(rawMap(fx.map, 'H_MAP'));
  let expl = [];
  for (let k = 1; k <= f; k++) {
    for (const [i, v] of deltas[k].poly) poly[i] = v;
    for (const [i, v] of deltas[k].coll) coll[i] = v;
    for (const [i, v] of deltas[k].height) height[i] = v;
    expl = deltas[k].expl;
  }
  return { poly, coll, height, expl };
}
function cellDiff(a, b, w, label, max) {
  const out = []; let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { if (out.length < max) out.push(label + ' ' + (i % w) + ',' + Math.floor(i / w) + ': oracle ' + a[i] + ', js ' + b[i]); n++; }
  return { n, out };
}

// ---------------------------------------------------------------------------------------------------------------
// trace (same text as destr_sim.py trace_text)
function traceText(f, inputs, vec, st, prev, fields) {
  const V = {}; fields.forEach((k, i) => { V[k] = vec[i]; });
  const { world, d, ships } = st;
  const lines = ['F' + f + ' in=' + (inputs.map((g) => g[0] + ':' + g[1]).join(';') || '-') + ' draws=' +
    [V.d_in, V.d_smoke, V.d_bits, V.d_expl, V.d_ships, V.d_coll].join(',') + ' rng=' + (V.s1 >>> 0) + ',' + (V.s2 >>> 0) +
    ' nb=' + V.nbits + ' ns=' + V.nships + ' ne=' + V.nexpl + ' score=' + V.score + ' destroyed=' + V.destroyed + ' fnv=' + hex(V.fnv)];
  lines.push('  E ' + (jsExpl(d).map(([g, k]) => (g & 127) + ',' + (g >> 7) + ':' + k).join(' ') || '-'));
  const ch = (a, b, w) => { const o = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) o.push((i % w) + ',' + Math.floor(i / w) + ':' + a[i] + '>' + b[i]); return o; };
  lines.push('  P ' + (ch(prev.poly, world.poly, 128).join(' ') || '-'));
  lines.push('  C ' + (ch(prev.coll, d.collision, 128).join(' ') || '-'));
  const hh = ch(prev.height, world.height, 256);
  lines.push('  H n=' + hh.length + ' ' + hh.slice(0, 40).join(' '));
  jsBits(d).forEach((r, k) => lines.push('  B' + k + ' x=' + r[0] + ' y=' + r[1] + ' z=' + r[2] + ' v=' + r[3] + ',' + r[4] + ',' + r[5] +
    ' t=' + r[6] + ' c=' + r[7] + ' o=' + (r[8] === M32 ? 'S' : r[8])));
  jsShips(ships).forEach((r, k) => lines.push('  S' + k + ' x=' + r[0] + ' y=' + r[1] + ' z=' + r[2] + ' sh=' + r[3]));
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------------------------------
// one scenario
function newState(name) {
  const rec = loadMapScript(name);
  if (MOCK && MOCK.kind === 'hits') {
    const set = ctx.SF_GFXDATA && ctx.SF_GFXDATA[rec.graphics];
    if (set && set.statics[MOCK.a] && set.__mockHits === undefined) { set.__mockHits = set.statics[MOCK.a].hits; set.statics[MOCK.a].hits = MOCK.b; }
  }
  const world = new SF.World(rec);
  const ships = new SF.ShipList();
  const d = new SF.Destruction(world, SF.gfxFor(world), ships);
  return { world, ships, d };
}

let draws = 0;
function installDrawCounter() {
  const proto = Object.getPrototypeOf(SF.rng);
  const real = proto.next;
  SF.rng.next = function () { draws++; return real.call(this); };
}

function runScenario(fx, scn, sc, fields) {
  const name = fx.map, label = name + ' ' + scn;
  const idx = {}; fields.forEach((k, i) => { idx[k] = i; });
  const vecs = readVecs(sc, fields);
  let deltas = null;
  const getDeltas = () => (deltas = deltas || readDeltas(sc));
  const inputs = {};
  for (const row of sc.inputs) { const l = inputs[row[0]] = []; for (let k = 1; k < row.length; k += 2) l.push([row[k], row[k + 1]]); }

  // ---- setup (fresh boot: first mission after power-on)
  if (!boot()) { ok(false, label + ': boot failed ' + (loadError || API.join(','))); return; }
  const st = newState(name);
  const { world, d, ships } = st;
  SF.rng.init();
  draws = 0;
  d.setup();
  const setupDraws = draws;
  const S = fx.setup;
  if (scn === 'setup') {
    const ep = inflate(S.poly_zb64), ec = inflate(S.coll_zb64);
    const dp = cellDiff(ep, world.poly, 128, 'poly', 12), dc = cellDiff(ec, d.collision, 128, 'collision', 12);
    if (!ok(dp.n === 0, label + ': poly_map after setup_tables (' + dp.n + ' cells differ)')) dp.out.forEach(note);
    if (!ok(dc.n === 0, label + ': collision_map after setup_tables (' + dc.n + ' cells differ)')) dc.out.forEach(note);
    const rngOk = SF.rng.s1 === S.rng_s1 && SF.rng.s2 === S.rng_s2;
    if (!ok(rngOk, label + ': rng after setup: oracle ' + S.rng_s1 + ',' + S.rng_s2 + ' (' + S.rng_draws + ' draws), js ' +
      SF.rng.s1 + ',' + SF.rng.s2 + ' (' + setupDraws + ' draws counted)')) {
      const k = drawDistance(1023, 1023, SF.rng.s1, SF.rng.s2, 60000);
      note('js state is ' + (k < 0 ? 'not within 60000 draws of the seed' : k + ' draws from the seed; oracle: ' + S.rng_draws +
        ' (scores ' + S.stats.score_draws + ', clouds/trees ' + S.stats.map_draws + ', stars/planets ' + S.stats.star_draws + ')'));
    }
    const js = d.scores ? Array.from(d.scores, (v) => v | 0) : null;
    const bad = js ? S.scores.map((v, i) => (v !== js[i] ? i + ': oracle ' + v + ' js ' + js[i] : null)).filter(Boolean) : ['d.scores missing'];
    if (!ok(bad.length === 0, label + ': relocated static scores (' + bad.length + ' differ)')) bad.slice(0, 8).forEach(note);
    ok(jsBits(d).length === 0 && jsExpl(d).length === 0 && jsShips(ships).length === 0 && d.score === 0 && d.destroyed === 0,
      label + ': empty lists, score 0 after setup');
    ok(!jsSmokes() || jsSmokes().length === 0, label + ': empty smoke list after setup');
    if (dp.n + dc.n === 0 && rngOk) console.log('ok   ' + label + ': setup_tables (' + S.rng_draws + ' draws, ' +
      S.stats.clouds + ' clouds, ' + S.stats.tall_trees + ' tall trees)');
    // second mission on the same planet, same process: SF_Access.c load_missionfiles does not reload the graphics
    // file (cache_planet), so setup_tables does not relocate it again (graphics_data[3] == 193543): no score fix,
    // the scores keep their first random values; clouds/trees/stars draw as usual.
    const C = fx.setup_cached;
    if (C) {
      const st2 = newState(name);
      SF.rng.init();
      draws = 0;
      st2.d.setup();
      const p2 = fnv(st2.world.poly), c2 = fnv(st2.d.collision);
      const sc2 = st2.d.scores ? Array.from(st2.d.scores, (v) => v | 0) : [];
      const good = SF.rng.s1 === C.rng_s1 && SF.rng.s2 === C.rng_s2 && p2 === C.poly_fnv && c2 === C.coll_fnv &&
        JSON.stringify(sc2) === JSON.stringify(S.scores);
      if (!ok(good, label + ': a second setup on the same planet skips the score fix (oracle ' + C.rng_draws + ' draws, js ' +
        draws + ' counted; scores ' + (JSON.stringify(sc2) === JSON.stringify(S.scores) ? 'kept' : 'changed') + ')')) {
        const k = drawDistance(1023, 1023, SF.rng.s1, SF.rng.s2, 60000);
        note('js state is ' + (k < 0 ? 'not within 60000 draws of the seed' : k + ' draws from the seed') + '; SF_Access.c ' +
          'load_missionfiles reloads graphics_data only when mission.planettype changes, and setup_tables relocates + ' +
          'fixes scores only while graphics_data[3] != 193543');
      }
    }
    return;
  }
  const v0 = jsVector(st, 0, [0, 0, 0, 0, 0, 0]);
  if (!ok(v0[idx.fnv] === vecs[0][idx.fnv], label + ': state after setup (fnv ' + hex(vecs[0][idx.fnv]) + ' vs js ' + hex(v0[idx.fnv]) + ')')) return;

  // ---- frames
  const traceOn = TRACE && TRACE.map === name && TRACE.scn === scn;
  let prev = { poly: world.poly.slice(), coll: d.collision.slice(), height: world.height.slice() };
  const phase = (fn) => { const d0 = draws; fn(); return draws - d0; };
  let firstBad = 0;
  let mockPrev = null;
  for (let f = 1; f <= sc.frames; f++) {
    const fin = inputs[f] || [];
    if (MOCK && MOCK.kind === 'recipe') mockPrev = world.poly.slice();
    let dr;
    try {
      dr = [
        phase(() => { for (const [g, dmg] of fin) d.staticExplode(g, dmg); }),
        phase(() => SF.smokeTick()),
        phase(() => { d.bitUpdate(); if (MOCK && MOCK.kind === 'rng' && f === MOCK.a) SF.rng.next(); }),
        phase(() => d.explosionUpdate()),
        phase(() => ships.each((s) => d.shipControl(s))),
        phase(() => d.collisionPass()),
      ];
      ships.resort();
    } catch (e) {
      ok(false, label + ': frame ' + f + ' threw ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e));
      return;
    }
    if (MOCK && MOCK.kind === 'recipe')
      for (let i = 0; i < 16384; i++) if (mockPrev[i] === MOCK.a && world.poly[i] !== MOCK.a && world.poly[i] !== 0) world.poly[i] = MOCK.b;
    const v = jsVector(st, f, dr);
    if (traceOn && f >= TRACE.lo && f <= TRACE.hi) console.log(traceText(f, fin, v, st, prev, fields));
    const want = vecs[f];
    const cmp = fx.compared_fields.concat(jsSmokes() ? ['nsmokes', 'smokes_fnv'] : []);
    const diff = fields.filter((k) => cmp.includes(k) && (v[idx[k]] | 0) !== (want[idx[k]] | 0));
    if (diff.length && !firstBad) {
      firstBad = f;
      ok(false, label + ': first divergence at frame ' + f + ' of ' + sc.frames + ' — ' + diff.join(', '));
      explain(fx, scn, sc, f, v, want, idx, st, getDeltas, fin);
      if (!traceOn) break;
    }
    prev = { poly: world.poly.slice(), coll: d.collision.slice(), height: world.height.slice() };
  }
  if (firstBad) return;
  ok(true, label + ': ' + sc.frames + ' frames identical');
  console.log('ok   ' + label + ': ' + sc.frames + ' frames identical (' + sc.inputs.length + ' input frames, ' +
    (sc.final.rng_draws - S.rng_draws) + ' draws, ' + sc.final.destroyed + ' objects destroyed)');

  // ---- final state details
  const F = sc.final;
  const fp = cellDiff(inflate(F.poly_zb64), world.poly, 128, 'poly', 6), fc = cellDiff(inflate(F.coll_zb64), d.collision, 128, 'collision', 6);
  const fh = cellDiff(inflate(F.height_zb64), world.height, 256, 'height', 6);
  if (!ok(fp.n + fc.n + fh.n === 0, label + ': final maps')) [...fp.out, ...fc.out, ...fh.out].forEach(note);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok(same(jsBits(d), F.bits.map((r) => r.map((x) => x | 0)).map((r) => (r[0] >>>= 0, r[1] >>>= 0, r[8] >>>= 0, r))),
    label + ': final bits list (' + F.bits.length + ' bits)');
  ok(same(jsShips(ships), F.ships.map((r) => [r[0] >>> 0, r[1] >>> 0, r[2] | 0, r[3] | 0])), label + ': final ships list (' + F.ships.length + ')');
  ok(same(jsExpl(d), F.explosions), label + ': final explosions list (' + F.explosions.length + ')');
  ok(d.score === F.score && d.destroyed === F.destroyed, label + ': score ' + F.score + ' / destroyed ' + F.destroyed +
    ' (js ' + d.score + ' / ' + d.destroyed + ')');
  const sm = jsSmokes();
  if (sm) ok(sm.length === F.smokes, label + ': live smokes ' + F.smokes + ' (js ' + sm.length + ')');
}

const PHASES = ['inputs', 'smoke_update', 'bit_update', 'explosion_update', 'ships update', 'collision pass'];
function explain(fx, scn, sc, f, v, want, idx, st, getDeltas, fin) {
  const { world, d, ships } = st;
  note('inputs this frame: ' + (fin.map((g) => 'static_explode(' + g[0] + ' = ' + (g[0] & 127) + ',' + (g[0] >> 7) + ', ' + g[1] + ')').join(' ') || 'none'));
  const pd = ['d_in', 'd_smoke', 'd_bits', 'd_expl', 'd_ships', 'd_coll'];
  note('rng draws per phase  oracle ' + pd.map((k) => want[idx[k]]).join(',') + '   js ' + pd.map((k) => v[idx[k]]).join(',') + '   (' + PHASES.join(', ') + ')');
  const pr = (k) => k + ' oracle ' + want[idx[k]] + ' js ' + v[idx[k]];
  for (const k of ['nbits', 'nships', 'nexpl', 'score', 'destroyed']) if (want[idx[k]] !== v[idx[k]]) note(pr(k));
  if ((want[idx.s1] | 0) !== (v[idx.s1] | 0) || (want[idx.s2] | 0) !== (v[idx.s2] | 0)) {
    const vecs = readVecs(sc, fx.frame_fields), p = vecs[f - 1];
    const k = drawDistance(p[idx.s1], p[idx.s2], v[idx.s1], v[idx.s2], 50000);
    const o = pd.reduce((a, kk) => a + want[idx[kk]], 0);
    note('rng: from the oracle state at the end of frame ' + (f - 1) + ' the js state is ' + (k < 0 ? 'NOT reachable within 50000 draws (a different seed/sequence)' :
      k + ' draws on; the oracle drew ' + o + ' (' + (k > o ? '+' : '') + (k - o) + ')'));
  }
  const O = oracleMapsAt(fx, sc, getDeltas(), f);
  const dp = cellDiff(O.poly, world.poly, 128, 'poly', 10), dc = cellDiff(O.coll, d.collision, 128, 'collision', 10),
    dh = cellDiff(O.height, world.height, 256, 'height', 10);
  if (dp.n) { note(dp.n + ' poly_map cells differ (x,y in object cells):'); dp.out.forEach((s) => note('  ' + s)); }
  if (dc.n) { note(dc.n + ' collision_map cells differ:'); dc.out.forEach((s) => note('  ' + s)); }
  if (dh.n) { note(dh.n + ' height_map cells differ (x,y in height cells):'); dh.out.forEach((s) => note('  ' + s)); }
  const je = jsExpl(d);
  if (JSON.stringify(je) !== JSON.stringify(O.expl))
    note('explosions oracle [' + O.expl.map(([g, c]) => (g & 127) + ',' + (g >> 7) + ':' + c).join(' ') + ']  js [' + je.map(([g, c]) => (g & 127) + ',' + (g >> 7) + ':' + c).join(' ') + ']');
  if (want[idx.bits_fnv] !== v[idx.bits_fnv]) note('bits list differs (count oracle ' + want[idx.nbits] + ', js ' + v[idx.nbits] + '); js first bits: ' + JSON.stringify(jsBits(d).slice(0, 3)));
  if (want[idx.ships_fnv] !== v[idx.ships_fnv]) note('ships list differs; js: ' + JSON.stringify(jsShips(ships).slice(0, 6)));
  if (jsSmokes() && (want[idx.nsmokes] !== v[idx.nsmokes] || want[idx.smokes_fnv] !== v[idx.smokes_fnv]))
    note('smoke list differs: oracle ' + want[idx.nsmokes] + ' live smokes, js ' + v[idx.nsmokes]);
  const evs = (sc.events || []).filter((e) => e[0] <= f && e[0] >= f - 10);
  if (evs.length) note('oracle object changes in frames ' + Math.max(1, f - 10) + '..' + f + ': ' + evs.map((e) => 'f' + e[0] + ' ' + e[1] + ',' + e[2] + ' ' + e[3] + '>' + e[4]).join('  '));
  note('reproduce: python tools/destr_sim.py --trace ' + fx.map + ':' + scn + ' ' + Math.max(1, f - 2) + ' ' + f +
    '   vs   DESTR_TRACE=' + fx.map + ':' + scn + ':' + Math.max(1, f - 2) + ':' + f + ' node tests/destr_test.js');
}

// ---------------------------------------------------------------------------------------------------------------
if (!loadError && API.length === 0) {
  for (const name of MAPS) {
    const file = path.join(FIX, 'destr_' + name + '.json');
    if (!ok(fs.existsSync(file), 'fixture ' + path.relative(ROOT, file) + ' (python tools/destr_sim.py --make-fixtures)')) continue;
    const fx = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (fx.synthetic) {
      const b64 = (z) => Buffer.from(zlib.inflateSync(Buffer.from(z, 'base64'))).toString('base64');
      SYNTH_REC = { name: fx.map, planet: fx.map, variant: '', graphics: fx.graphics,
        H_MAP: b64(fx.synthetic.H_MAP_zb64), P_MAP: b64(fx.synthetic.P_MAP_zb64) };
    }
    for (const [scn, sc] of Object.entries(fx.scenarios)) {
      if (ONLY && !(ONLY[name] && ONLY[name].has(scn))) continue;
      if (TRACE && !(TRACE.map === name && TRACE.scn === scn)) continue;
      try { runScenario(fx, scn, sc, fx.frame_fields); }
      catch (e) { ok(false, name + ' ' + scn + ': ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e)); }
    }
  }
}

console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
