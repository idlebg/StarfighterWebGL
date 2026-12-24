// node tests/world_test.js — M0 checks for sf_core.js / sf_world.js (no browser needed)
//  * exported map scripts decode to exactly the original H_MAP / P_MAP / S_MAP bytes
//  * map data matches the preview PNG classes (sea bed / floor / land / object), checked in Python separately
//  * wrap helpers, arm_random port, find_height port (incl. the doubled cross-term quirk)
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const ctx = { console, Buffer, Math, Uint8Array, Float32Array, Promise };
ctx.globalThis = ctx; ctx.window = undefined;
vm.createContext(ctx);
for (const f of ['demo/js/sf_core.js', 'demo/js/sf_world.js'])
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const SF = ctx.SF;

let fails = 0, passes = 0, skipped = 0;
const ORIGINAL = require('./original.js');
function ok(cond, what) { if (cond) passes++; else { fails++; console.log('FAIL', what); } }

// ---- wrap helpers ----
ok(SF.wrap(-1) === 255 && SF.wrap(256) === 0 && SF.wrap(511.5) === 255.5, 'wrap');
ok(SF.wrapDelta(255) === -1 && SF.wrapDelta(-255) === 1 && SF.wrapDelta(10) === 10 && SF.wrapDelta(128) === -128, 'wrapDelta');

// ---- arm_random port ----
{
  const r = new SF.Random();
  // reference: independent step-by-step evaluation of the ARM sequence (eor r0,r0,r1,ror r1 / add r1,r1,r0 / eor)
  function refStep(s) {
    const n = s.b & 31, rot = n ? ((s.b >>> n) | (s.b << (32 - n))) >>> 0 : s.b;
    const r0 = (s.a ^ rot) >>> 0, r1 = (s.b + r0) >>> 0; s.a = r0; s.b = r1; return (r0 ^ r1) >>> 0;
  }
  const s = { a: 1023, b: 1023 };
  let same = true; for (let i = 0; i < 10000; i++) if (r.next() !== refStep(s)) same = false;
  ok(same, 'arm_random sequence');
  // first values from the default seeds, hand-evaluated: s2=1023 -> ror by 31 -> 2046; r0=1023^2046=1025; r1=2048; out=3073
  const r2 = new SF.Random(); ok(r2.next() === 3073, 'arm_random first value (got ' + new SF.Random().next() + ')');
  let inRange = true, hitMax = false;
  for (let i = 0; i < 20000; i++) { const v = r.value(10); if (v < 0 || v > 10) inRange = false; if (v === 10) hitMax = true; }
  ok(inRange && hitMax, 'arm_randomvalue(10) in 0..10 inclusive');
}

// ---- maps: exported JS decodes to the original bytes ----
if (!ORIGINAL.data) { skipped++; console.log(ORIGINAL.HOW + ': the maps are not compared with them'); }
function loadWorld(name) {
  ctx.SF_MAPS = ctx.SF_MAPS || {};
  const src = fs.readFileSync(path.join(ROOT, 'demo', 'maps', name + '.js'), 'utf8').replace(/window\./g, 'globalThis.');
  vm.runInContext(src, ctx, { filename: name + '.js' });
  return new SF.World(ctx.SF_MAPS[name]);
}
for (const name of ['EARTH1_E_11E_11', 'ACADEMY1_M_09M_09']) {
  const w = loadWorld(name);
  if (ORIGINAL.data) for (const [mine, f] of [[w.height, 'H_MAP'], [w.poly, 'P_MAP'], [w.sprite, 'S_MAP']]) ok(Buffer.compare(Buffer.from(mine), ORIGINAL.map(name, f)) === 0, name + ' ' + f + ' bytes');
  // row-major, row = y: height_map[y][x]
  const H = ORIGINAL.map(name, 'H_MAP');
  ok(w.h(37, 201) === H[201 * 256 + 37] && w.h(-1, 256) === H[0 * 256 + 255], name + ' indexing + wrap');

  // find_height: exact at cell corners, corners below 17 count as 17
  let cornerOk = true;
  for (let i = 0; i < 2000; i++) {
    const x = (i * 97) & 255, y = (i * 61 + 13) & 255;
    if (Math.abs(w.findHeight(x, y) - Math.max(0, w.h(x, y) - 17)) > 1e-9) cornerOk = false;
  }
  ok(cornerOk, name + ' find_height at corners');
}

// find_height quirk: doubled cross term (saddle cell a=b=d=17, c=17+8)
{
  const H = new Uint8Array(65536).fill(17); H[11 * 256 + 11] = 25;
  const b64 = Buffer.from(H).toString('base64'), z = Buffer.alloc(16384).toString('base64');
  const w = new SF.World({ name: 't', H_MAP: b64, P_MAP: z, S_MAP: b64 });
  const mid = w.findHeight(10.5, 10.5);          // true bilinear: 8 * 0.25 = 2; original: 2 * 2 = 4
  ok(Math.abs(mid - 4) < 1e-9, 'find_height doubled cross term (got ' + mid + ')');
  ok(Math.abs(w.findHeight(10.999, 10.999) - 15.97) < 0.05, 'find_height overshoots near the raised corner');
  ok(Math.abs(w.findHeight(11, 11) - 8) < 1e-9, 'find_height exact on the corner itself');
  ok(Math.abs(w.meshHeight(10.5, 10.5) - 0) < 1e-9 && Math.abs(w.meshHeight(10.75, 10.75) - 4) < 1e-9, 'meshHeight triangle split');
}

console.log(passes + ' passed, ' + fails + ' failed' + (skipped ? ', ' + skipped + ' skipped' : ''));
process.exit(fails ? 1 : 0);
