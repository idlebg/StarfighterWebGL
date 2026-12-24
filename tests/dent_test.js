// node tests/dent_test.js — M2: replays the tools/dent_sim.py oracle (Explosion.c dent_ground / undent_ground,
// ported from the C independently of the JS) through SF.World and compares byte for byte.
//
// Fixtures: tests/fixtures/dent_<MAP>.json (10,000 digs each) and undent_EARTH1_E_11E_11.json (2,000 raises),
// regenerate with `python tools/dent_sim.py --make-fixtures`. The digs are NOT stored: both sides rebuild them
// from the fixture's xorshift32 seed (genDigs below == dent_sim.gen_digs; the fixture's digs_fnv checks that).
//
// JS contract (demo/js/sf_world.js, SF.World):
//   world.dentGround(x, y, damage)     x = x_pos / 2^24, y = y_pos / 2^24 (exact), one SF.rng.next() per call
//                                      incl. recursion, in the original depth-first order
//   world.undentGround(x, y, damage)   same units, no rng draw
//   world.onObjectDug = fn(ox, oy)     called synchronously where the C calls static_explode(ox + (oy << 7), 255)
//   world.height / world.orig          Uint8Array(65536), index (y << 8) | x
//   world.touched                      Uint8Array(65536), 1 where dentGround lowered/assigned the cell since load
//   world.slopeCheck()                 -> { bad, checked, first }   (finding A over touched cells)
//   world.flushDirty()                 -> null | { x0, y0, x1, y1 } inclusive, wrap-aware; notifies world.listeners once
//   SF.rng                             SF.Random instance (s1, s2, next(), init() -> seeds 1023, 1023)
//
// Debug a divergence:  DENT_TRACE=EARTH1_E_11E_11:1000:1500 node tests/dent_test.js   (or undent:FROM:TO)
//                 vs   python tools/dent_sim.py --trace EARTH1_E_11E_11 1000 1500   -> same line format, diff them.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const FIX = path.join(__dirname, 'fixtures');

const ctx = { console, Buffer, Math, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array,
  Float32Array, Float64Array, Promise };
ctx.globalThis = ctx; ctx.window = undefined;
vm.createContext(ctx);
for (const f of ['demo/js/sf_core.js', 'demo/js/sf_world.js'])
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const SF = ctx.SF;

let fails = 0, passes = 0;
function ok(cond, what) { if (cond) passes++; else { fails++; console.log('FAIL', what); } }

function loadWorld(name) {
  ctx.SF_MAPS = ctx.SF_MAPS || {};
  if (!ctx.SF_MAPS[name]) {
    const src = fs.readFileSync(path.join(ROOT, 'demo', 'maps', name + '.js'), 'utf8').replace(/window\./g, 'globalThis.');
    vm.runInContext(src, ctx, { filename: name + '.js' });
  }
  return new SF.World(ctx.SF_MAPS[name]);
}
const rawMap = require('./original.js').map;      // the original's bytes, or the converted ones

// ---- shared with tools/dent_sim.py ----
const TWO32 = 4294967296, HALF = 8388608, CELL = 16777216;
const mod32 = (v) => ((v % TWO32) + TWO32) % TWO32;
const cellOf = (pos) => (pos + HALF) >>> 24;       // ToUint32 wraps mod 2^32
function fnv(bytes, h) {                           // FNV-1a 32
  h = h === undefined ? 0x811c9dc5 : h;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193) >>> 0;
  return h >>> 0;
}
class XorShift32 {
  constructor(seed) { this.s = seed >>> 0; }
  next() { let x = this.s; x = (x ^ (x << 13)) >>> 0; x = (x ^ (x >>> 17)) >>> 0; x = (x ^ (x << 5)) >>> 0; this.s = x; return x; }
  below(n) { return this.next() % n; }
}
function genDigs(seed, count) {                    // == dent_sim.gen_digs (see the fixture's "generator" text)
  const r = new XorShift32(seed);
  const seam = () => mod32(254 * CELL + HALF + r.below(2 * CELL));
  const coord = () => (r.below(100) < 8 ? seam() : r.next());
  const digs = [];
  while (digs.length < count) {
    if (r.below(100) < 30) {
      const n = 5 + r.below(16), dmg = 1 + r.below(20), jit = [0, HALF, CELL, 2 * CELL][r.below(4)];
      const bx = coord(), by = coord();
      for (let i = 0; i < n && digs.length < count; i++) {
        const dx = jit ? r.below(2 * jit) - jit : 0;
        const dy = jit ? r.below(2 * jit) - jit : 0;
        digs.push([mod32(bx + dx), mod32(by + dy), dmg]);
      }
    } else {
      const x = coord(), y = coord(), dmg = 1 + r.below(20);
      digs.push([x, y, dmg]);
    }
  }
  return digs;
}
function digsFnv(digs) {
  const b = Buffer.alloc(9 * digs.length);
  digs.forEach(([x, y, d], i) => { b.writeUInt32LE(x, 9 * i); b.writeUInt32LE(y, 9 * i + 4); b[9 * i + 8] = d & 255; });
  return fnv(b);
}
const unz = (s) => zlib.inflateSync(Buffer.from(s, 'base64'));
const hex8 = (v) => (v >>> 0).toString(16).padStart(8, '0');

// inclusive range lo..hi on the 256 ring; accepts hi < lo (wrapped) and lo < 0 / hi > 255 forms
function covers(lo, hi, v) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return false;
  if (hi >= lo) {
    if (hi - lo >= 255) return true;
    return (v >= lo && v <= hi) || (v + 256 >= lo && v + 256 <= hi) || (v - 256 >= lo && v - 256 <= hi);
  }
  return v >= (lo & 255) || v <= (hi & 255);
}

const TRACE = (process.env.DENT_TRACE || '').split(':');

function replay(fx) {
  const t0 = Date.now();
  const tag = fx.op + ' ' + fx.map;
  const undent = fx.op === 'undent';
  const H = rawMap(fx.map, 'H_MAP');

  // the generator itself (independent of the builder)
  const digs = genDigs(fx.seed, fx.count);
  ok(digsFnv(digs) === fx.digs_fnv && JSON.stringify(digs.slice(0, fx.first_digs.length)) === JSON.stringify(fx.first_digs),
    tag + ': dig generator reproduces the fixture (digs_fnv ' + hex8(digsFnv(digs)) + ' want ' + hex8(fx.digs_fnv) + ')');

  const w = loadWorld(fx.map);
  ok(Buffer.compare(Buffer.from(w.height), H) === 0 && w.orig && Buffer.compare(Buffer.from(w.orig), H) === 0,
    tag + ': height and orig equal H_MAP at load');

  const objs = [];
  w.onObjectDug = (ox, oy) => { objs.push(ox + (oy << 7)); };
  let notes = 0, listenersOk = true;
  const L = function () { notes++; };
  if (Array.isArray(w.listeners)) w.listeners.push(L);
  else if (w.listeners && typeof w.listeners.add === 'function') w.listeners.add(L);
  else listenersOk = false;
  ok(listenersOk, tag + ': world.listeners is an array (or Set) of functions');

  SF.rng.init();
  let draws = 0;
  const rng = SF.rng, realNext = rng.next;
  rng.next = function () { draws++; return realNext.apply(this, arguments); };  // diagnostic count only

  try { w.flushDirty(); } catch (e) { /* first flush after load may be anything */ }
  const shadow = Uint8Array.from(w.height), s32 = new Uint32Array(shadow.buffer);
  const cps = fx.checkpoints, every = fx.checkpoint_every;
  let cpi = 1, firstBadCp = null, cpBad = 0;
  if (fnv(w.height) !== cps[0][1] || rng.s1 !== cps[0][2] || rng.s2 !== cps[0][3]) { cpBad++; firstBadCp = cps[0]; }
  let uncovered = 0, firstUncovered = null, badNotes = 0, nullWithChanges = 0, rects = 0, rectArea = 0, err = null;
  const traceOn = (TRACE[0] === fx.map && !undent) || (TRACE[0] === 'undent' && undent);
  const tLo = traceOn ? +TRACE[1] : -1, tHi = traceOn ? +TRACE[2] : -1;

  const fn = undent ? w.undentGround : w.dentGround;
  if (typeof fn !== 'function') { ok(false, tag + ': world.' + (undent ? 'undentGround' : 'dentGround') + ' missing'); rng.next = realNext; return; }
  for (let i = 0; i < digs.length; i++) {
    const [xp, yp, d] = digs[i];
    const d0 = draws, o0 = objs.length;
    let rect;
    try {
      fn.call(w, xp / CELL, yp / CELL, d);
      const n0 = notes;
      rect = w.flushDirty();
      if (rect && notes - n0 !== 1) badNotes++;
    } catch (e) { err = e; break; }
    if (rect) { rects++; rectArea += Math.abs((rect.x1 - rect.x0 + 1) * (rect.y1 - rect.y0 + 1)); }
    // every changed cell must be inside the dirty rect (wrap-aware)
    const h = w.height, changed = [];
    const h32 = h.byteOffset % 4 === 0 && h.length === 65536 ? new Uint32Array(h.buffer, h.byteOffset, 16384) : null;
    for (let c = 0; c < 65536; c++) {
      if (h32 && (c & 3) === 0 && h32[c >> 2] === s32[c >> 2]) { c += 3; continue; }
      if (h[c] !== shadow[c]) {
        const x = c & 255, y = c >> 8;
        if (!rect || !covers(rect.x0, rect.x1, x) || !covers(rect.y0, rect.y1, y)) {
          if (!rect) nullWithChanges++;
          uncovered++;
          if (!firstUncovered) firstUncovered = 'dig #' + i + ' cell ' + x + ',' + y + ' rect ' + JSON.stringify(rect);
        }
        if (i >= tLo && i < tHi) changed.push(x + ',' + y + ':' + shadow[c] + '>' + h[c]);
        shadow[c] = h[c];
      }
    }
    if (i >= tLo && i < tHi)
      console.log('#' + i + ' x=' + hex8(xp) + ' y=' + hex8(yp) + ' d=' + d + ' cell=' + cellOf(xp) + ',' + cellOf(yp) +
        ' draws=' + (draws - d0) + ' obj=' + (objs.length - o0) + ' fnv=' + hex8(fnv(h)) + ' changed=' + changed.length + ' ' + changed.join(' '));
    if ((i + 1) % every === 0 && cpi < cps.length && cps[cpi][0] === i + 1) {
      const cp = cps[cpi++], got = [i + 1, fnv(h), rng.s1 >>> 0, rng.s2 >>> 0, draws, objs.length];
      if (got[1] !== cp[1] || got[2] !== cp[2] || got[3] !== cp[3] || got[5] !== cp[5]) {
        cpBad++;
        if (!firstBadCp) firstBadCp = { want: cp, got };
      }
    }
  }
  rng.next = realNext;
  if (err) { ok(false, tag + ': threw ' + (err && err.stack ? err.stack.split('\n').slice(0, 3).join(' | ') : err)); return; }

  const F = fx.final;
  if (firstBadCp && firstBadCp.want) {
    const a = firstBadCp.want[0] - every;
    console.log('  ' + tag + ': first diverging checkpoint after ' + firstBadCp.want[0] + ' digs ' +
      '[n, heights_fnv, s1, s2, draws, objects] want ' + JSON.stringify(firstBadCp.want) + ' got ' + JSON.stringify(firstBadCp.got) +
      '\n  trace it: python tools/dent_sim.py --trace ' + (undent ? 'undent' : fx.map) + ' ' + a + ' ' + firstBadCp.want[0] +
      '  vs  DENT_TRACE=' + (undent ? 'undent' : fx.map) + ':' + a + ':' + firstBadCp.want[0] + ' node tests/dent_test.js');
  }
  ok(cpBad === 0, tag + ': all ' + cps.length + ' checkpoints (heights FNV, rng s1/s2, object count) match' + (cpBad ? ' (' + cpBad + ' differ)' : ''));

  const want = unz(F.heights_zb64), got = w.height;
  let diff = 0, firstDiff = '';
  for (let c = 0; c < 65536; c++) if (want[c] !== got[c]) {
    if (!diff) firstDiff = ' first at x=' + (c & 255) + ' y=' + (c >> 8) + ' orig ' + H[c] + ' want ' + want[c] + ' got ' + got[c];
    diff++;
  }
  ok(diff === 0 && fnv(got) === F.heights_fnv, tag + ': final heights byte-identical' + (diff ? ' (' + diff + ' cells differ;' + firstDiff + ')' : ''));
  ok((rng.s1 >>> 0) === F.rng_s1 && (rng.s2 >>> 0) === F.rng_s2,
    tag + ': rng state after replay s1/s2 = ' + F.rng_s1 + '/' + F.rng_s2 + ' (got ' + rng.s1 + '/' + rng.s2 + '; draws counted ' + draws + ', want ' + F.rng_draws + ')');
  const ob = Buffer.alloc(2 * objs.length); objs.forEach((o, i) => ob.writeUInt16LE(o & 0xffff, 2 * i));
  let firstObj = '';
  if (objs.length !== F.objects || fnv(ob) !== F.objects_fnv)
    firstObj = ' got ' + objs.length + ' calls, first ' + JSON.stringify(objs.slice(0, 8)) + ' want first ' + JSON.stringify(F.first_objects.slice(0, 8));
  ok(objs.length === F.objects && fnv(ob) === F.objects_fnv, tag + ': onObjectDug ' + F.objects + ' calls, same ordered list' + firstObj);
  ok(uncovered === 0, tag + ': flushDirty() rect covers every changed cell (' + uncovered + ' uncovered' +
    (nullWithChanges ? ', ' + nullWithChanges + ' with a null rect' : '') + (firstUncovered ? '; ' + firstUncovered : '') + ')');
  ok(!listenersOk || badNotes === 0, tag + ': each non-null flushDirty() notifies the listeners exactly once (' + badNotes + ' bad)');
  ok(Buffer.compare(Buffer.from(w.orig), H) === 0, tag + ': world.orig unchanged by the digs');

  if (!undent) {
    let sc = null;
    try { sc = w.slopeCheck(); } catch (e) { sc = { error: String(e) }; }
    ok(sc && sc.bad === 0 && sc.checked > 0, tag + ': slopeCheck().bad === 0 (' + JSON.stringify(sc && { bad: sc.bad, checked: sc.checked, first: sc.first && sc.first.slice ? sc.first.slice(0, 3) : sc.first, error: sc.error }) + ')');
    const asg = unz(F.assigned_zb64), T = w.touched;
    let missing = 0, extra = 0, nT = 0, firstT = '';
    if (!T || T.length !== 65536) ok(false, tag + ': world.touched is a 65536 array');
    else {
      for (let c = 0; c < 65536; c++) {
        if (T[c]) nT++;
        if (got[c] !== H[c] && !T[c]) { missing++; if (!firstT) firstT = ' first changed-but-untouched ' + (c & 255) + ',' + (c >> 8); }
        if (T[c] && !asg[c]) { extra++; if (!firstT) firstT = ' first touched-but-never-dug ' + (c & 255) + ',' + (c >> 8); }
      }
      ok(missing === 0 && extra === 0, tag + ': touched covers every changed cell and only cells dent_ground stored into (' +
        nT + ' touched, oracle ' + F.cells_lowered + ' lowered / ' + F.cells_assigned + ' assigned;' + firstT + ')');
    }
  }
  console.log('  ' + tag + ': ' + digs.length + ' ops, ' + F.rng_draws + ' draws, ' + F.objects + ' object hits, ' +
    (undent ? F.cells_raised + ' raised' : F.cells_lowered + ' lowered, ' + F.floor_reached + ' cut to floor') +
    ', mean dirty rect ' + (rects ? (rectArea / rects).toFixed(1) : '-') + ' cells, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
}

// ---- run ----
const fixtures = fs.existsSync(FIX) ? fs.readdirSync(FIX).filter((f) => /^(un)?dent_.*\.json$/.test(f)).sort() : [];
const probe = fixtures.length ? loadWorld(JSON.parse(fs.readFileSync(path.join(FIX, fixtures[0]), 'utf8')).map) : null;
if (!probe || typeof probe.dentGround !== 'function') {
  console.log(probe ? 'SKIP dent_test (World.dentGround not implemented yet)' : 'SKIP dent_test (no fixtures: python tools/dent_sim.py --make-fixtures)');
  console.log('0 passed, 0 failed, 1 skipped');
  process.exit(0);
}
ok(SF.rng && typeof SF.rng.init === 'function' && typeof SF.rng.next === 'function' && SF.rng instanceof SF.Random,
  'SF.rng is an SF.Random with init() and next()');
{ // SF.rng.init() really resets to the arm_random seeds (first value 3073)
  SF.rng.next(); SF.rng.init();
  ok(SF.rng.s1 === 1023 && SF.rng.s2 === 1023 && SF.rng.next() === 3073, 'SF.rng.init() -> seeds 1023, 1023');
}
for (const f of fixtures) {
  const fx = JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8'));
  replay(fx);
}

console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
