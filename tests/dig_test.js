// tests/dig_test.js — node: digging that never stops (option GROUND AS YOU SEE IT, contract C98). World.dig, the drawn ground as the ground of the
// game, the way of a shot through the hills, and whole flights through a mountain (tools/tunnel.js does it on six planets with 3,456 flights).
'use strict';
const { boot, fly, plan, mountain } = require('../tools/tunnel.js');
const c = boot(), SF = c.SF, P24 = 16777216, MAP = 'EARTH1_E_11E_11'; let pass = 0, fail = 0;
const ok = (v, m) => { if (v) pass++; else { fail++; console.log('FAIL ' + m); } }, seen = (on) => { SF.groundOptions.seenGround = on; }, world = () => new SF.World(c.load(MAP));
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

// ---- 1. the switch off: 1995, to the last bit
{
  seen(false); const a = world(), b = world(); let same = true;
  for (let n = 0; n < 3000; n++) {
    const x = rnd() * 256, y = rnd() * 256, d = 1 + Math.floor(rnd() * 20), s = [SF.rng.s1, SF.rng.s2]; a.dentGround(x, y, d); const after = [SF.rng.s1, SF.rng.s2]; SF.rng.s1 = s[0]; SF.rng.s2 = s[1]; const was = b.h(Math.floor(x + 0.5), Math.floor(y + 0.5)), took = b.dig(x, y, d);
    if (SF.rng.s1 !== after[0] || SF.rng.s2 !== after[1] || took !== was - b.h(Math.floor(x + 0.5), Math.floor(y + 0.5))) same = false;
  }
  ok(same, 'switch off: dig draws the random numbers of dent_ground and says what it took'); ok(Buffer.compare(Buffer.from(a.height), Buffer.from(b.height)) === 0, 'switch off: 3,000 digs leave the land of dent_ground, byte by byte');
  ok(SF.GAMEPLAY_PRESETS.original.seenGround === false && SF.GAMEPLAY_PRESETS.classic.seenGround === true && SF.GAMEPLAY_PRESETS.modern.seenGround === true, 'off in ORIGINAL 1995, on in CLASSIC and MODERN');
}
// ---- 2. the ground of the game is the drawn one, water at 0
{
  const w = world(); for (let n = 0; n < 1500; n++) w.dentGround(rnd() * 256, rnd() * 256, 20); let bad = 0, old = 0, wet = 0;
  for (let n = 0; n < 20000; n++) { const x = rnd() * 256, y = rnd() * 256, m = Math.max(0, w.meshHeight(x, y)); seen(true); const a = w.findHeight(x, y), b = w.findHeightFixed(x * P24, y * P24) / 2097152; seen(false); if (Math.abs(a - m) > 1e-9 || Math.abs(b - m) > 1e-3) bad++; if (Math.abs(w.findHeight(x, y) - m) > 2) old++; if (m === 0) wet++; }
  ok(bad === 0, 'switch on: findHeight and findHeightFixed are the drawn triangles (' + bad + ' differ)'); ok(old > 200, 'the ground of 1995 is another one in dug places (' + old + ' of 20,000 off by a quarter of a cell)'); ok(wet > 0, 'water counts as 0');
}
// ---- 3. no hit above the floor is lost, wherever it lands and however weak it is; the ground sinks at this very place
{
  seen(true); const w = world(); let lost = 0, rose = 0, n = 0, floor = 0, most = 0;
  for (let k = 0; k < 400; k++) {
    const x = rnd() * 256, y = rnd() * 256, d = [1, 2, 4, 12, 20][k % 5]; let i = 0;
    for (; i < 600; i++) { const h = w.findHeight(x, y); if (h <= 1e-9) break; const took = w.dig(x, y, d), g = w.findHeight(x, y); n++; if (took < 1) lost++; if (g >= h) rose++; }
    if (w.findHeight(x, y) <= 1e-9) floor++; most = Math.max(most, i * d);
  }
  ok(lost === 0, 'every hit above the floor takes something (' + lost + ' of ' + n + ' did not)'); ok(rose === 0, 'and the ground at that place sinks every time (' + rose + ' did not)'); ok(floor === 400, 'so every place comes down to the floor (' + floor + ' of 400)');
  const s = w.slopeCheck(); ok(s.bad === 0, 'the slopes keep the rule of dent_ground (C6): ' + JSON.stringify(s.first)); let low = 0; for (let i = 0; i < 65536; i++) if (w.height[i] < 17 && w.orig[i] !== w.height[i]) low++; ok(low === 0, 'nothing goes under the floor, the bed of the sea stays');
}
// ---- 4. a hit on the water digs as in 1995: not the shore beside it
{
  const a = world(), b = world(); let same = true, n = 0;
  for (let k = 0; k < 200000 && n < 400; k++) { const x = rnd() * 256, y = rnd() * 256; if (a.meshHeight(x, y) > 0) continue; n++; seen(true); a.dig(x, y, 4); seen(false); b.dentGround(x, y, 4); }
  for (let i = 0; i < 65536; i++) if (a.height[i] !== b.height[i]) same = false; ok(n === 400 && same, 'hits on water and floor leave what dent_ground leaves');
}
// ---- 5. the way of a shot: a thin wall stops it in CLASSIC too, a free way does not
{
  seen(true); const w = world(); w.height.fill(17); for (let y = 0; y < 256; y++) w.height[(y << 8) | 100] = 90; const out = {}, z = 2 * P24, at = (v) => Math.round(v * P24) >>> 0;
  ok(w.checkGround(at(98), at(50.3), z, at(103), at(50.3), z, out) < 0 && Math.abs(out.x / P24 - 99.22) < 0.1, 'checkGround meets the wall where it stands (' + (out.x / P24).toFixed(2) + ')'); ok(w.checkGround(at(90), at(50), z, at(95), at(50), z, out) === 0, 'and nothing on a free way'); ok(w.checkGround(at(98), at(50), 12 * P24, at(103), at(50), 12 * P24, out) === 0, 'and nothing above the wall');
  for (const mode of ['original', 'classic', 'modern']) {
    SF.applyGameplayPreset(mode); const L = new SF.LaserList(), g = world(); g.height.set(w.height); let behind = 0, hits = 0; g.dig = (x) => { if (x > 101) behind++; else hits++; return 1; };
    for (let k = 0; k < 40; k++) { L.items.length = 0; const xv = Math.round(1.7 * P24); L.items.push({ x: at(94 + k * 0.05), y: at(60), z, x2: at(95 + k * 0.05), y2: at(60), z2: z, px: at(94), py: at(60), pz: z, xv, yv: 0, zv: 0, counter: 12, type: 2, owner: SF.PLAYER_REF, beam: false }); for (let t = 0; t < 12; t++) L.update(g, null); }
    if (mode === 'original') ok(behind === 0 && hits < 40 && hits > 0, 'ORIGINAL 1995: some shots slip through a thin wall (' + (40 - hits) + ' of 40)'); else ok(hits === 40 && behind === 0, mode.toUpperCase() + ': none does (' + hits + ' of 40 stopped)');
  }
}
// ---- 6. whole flights through a mountain, the trigger held
for (const mode of ['classic', 'modern']) { const R = plan(MAP, mode, 5, [1, 4]).map((j) => fly(c, j)), n = (f) => R.reduce((q, r) => q + f(r), 0); ok(R.every((r) => r.done), mode.toUpperCase() + ': ' + R.filter((r) => r.done).length + ' of ' + R.length + ' flights get through'); ok(n((r) => r.vain) === 0 && n((r) => r.shots) > 500, mode.toUpperCase() + ': no shot at a slope in vain (' + n((r) => r.vain) + ' of ' + n((r) => r.shots) + ')'); }
{ const R = plan(MAP, 'original', 3, [4]).map((j) => fly(c, j)); ok(R.some((r) => !r.done && r.vain > r.shots * 0.5), 'ORIGINAL 1995 keeps its dead spots'); }
{ const r = fly(c, Object.assign(plan(MAP, 'modern', 1, [0])[0], { weapon: 'bomb' })); ok(r.shots > 0 && r.vain === 0, 'bombs dig, none in vain (' + r.vain + ' of ' + r.shots + ')'); }
{ const fs = require('fs'), dir = require('path').join(__dirname, '../demo/js'), who = fs.readdirSync(dir).filter((f) => f !== 'sf_world.js' && /\.dentGround\(/.test(fs.readFileSync(dir + '/' + f, 'utf8'))); ok(who.length === 0, 'everything that digs asks World.dig: ' + who.join(' ')); }
ok(mountain(world()).sum > 5000, 'the test map has a mountain');
SF.applyGameplayPreset('original');
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
