// tests/ladder_test.js — what gives way when a picture takes too long, and comes back when there is room (demo/js/sf_ladder.js): played machines, strong and weak, with the card's own clock and
// without it, that get hot and cool down again. It must find a step that holds, stay there, use what there is, and never swing to and fro.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..'); let P = 0, F = 0; const ok = (v, t) => { if (v) P++; else { F++; console.log('FAIL ' + t); } };
const load = (win) => { const c = Object.assign({ console }, win); c.window = c.globalThis = c; vm.createContext(c); c.SF = c.SF || {}; vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo/js/sf_ladder.js'), 'utf8'), c, { filename: 'sf_ladder.js' }); return c.SF; };
const SF = load(), S = SF.LADDER;
ok(S.low.length > 4 && S.high.length > 5 && S.ultra.length === 1, 'LOW and HIGH are ladders, ULTRA keeps everything');
for (const id in S) { let c = 1.01, s = 1.01; const E = {}; for (const x of S[id]) { Object.assign(E, x); ok(x.cost < c, id + ': every step costs less than the one above (' + x.cost + ')'); c = x.cost; ok((E.scale || 1) <= s, 'and never has more points'); s = E.scale || 1; } }
ok(!S.low[1].scale && !S.high[1].scale && !S.high[2].scale, 'what one sees least goes first, the points last'); ok(Math.min(...S.low.map((x) => x.scale || 1)) >= 0.5 && Math.min(...S.high.map((x) => x.scale || 1)) >= 0.5, 'never less than half of them each way');

// a machine: the card takes ms for a picture at the top step, the processor js; the screen shows hz pictures a second. clock: does the browser tell what the card took. heat(t): how much slower it is by then
function play(id, o, seconds) {
  const L = new SF.Ladder(id, o), step = 1000 / (o.hz || 60), out = []; let t = 0, n = 0, seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  while (t < seconds * 1000) {
    const k = o.heat ? o.heat(t / 1000) : 1, gpu = o.ms * k * S[id][L.at].cost * (0.95 + 0.1 * rnd()), js = o.js || 3, need = Math.max(gpu, js) + 0.4, one = Math.ceil(need / step - 0.02) * step, dt = L.half ? Math.max(one, 2 * step) : one * (rnd() < 0.02 ? 2 : 1);      // (now and then a picture is late for no reason)
    t += dt; if (L.feed({ dt, gpu: o.clock && n++ % 8 === 0 ? gpu : 0, js })) out.push([+(t / 1000).toFixed(1), L.at, L.half]); }
  return { L, out, gpu: o.ms * (o.heat ? o.heat(seconds) : 1) * S[id][L.at].cost, late: out.filter((x) => x[0] > seconds * 0.6).length };
}
for (const clock of [true, false]) {
  const w = clock ? 'with the clock' : 'without it';
  let r = play('low', { ms: 5, clock }, 120); ok(r.L.at === 0 && !r.L.half && !r.out.length, `a card that is quick enough: nothing is ever taken away, ${w}`);
  r = play('low', { ms: 21, clock }, 240); ok(r.L.at > 0 && !r.L.half && r.gpu < 16.7, `21 ms: some steps down, sixty pictures a second, ${w}: step ${r.L.at}, ${r.gpu.toFixed(1)} ms`); ok(r.late < (clock ? 1 : 5), `and it stays there (${r.late} changes in the last part), ${w}`);
  r = play('high', { ms: 30, clock }, 240); ok(r.L.at >= 4 && r.gpu < 16.7 && !r.L.half, `HIGH on a card for LOW, ${w}: step ${r.L.at}`);
  r = play('low', { ms: 90, clock }, 240); ok(r.L.half && r.gpu < 33, `90 ms: thirty even pictures with as many points as fit, ${w}: step ${r.L.at}, ${r.gpu.toFixed(1)} ms`);
  r = play('ultra', { ms: 60, clock }, 60); ok(r.L.at === 0 && !r.L.half, `ULTRA keeps every point, ${w}`);
  // a phone that gets hot after a minute and cools down three minutes later
  const heat = (t) => (t > 60 && t < 240 ? 2.4 : 1), hot = play('low', { ms: 11, clock, heat }, 200), cool = play('low', { ms: 11, clock, heat }, 900); ok(hot.L.at > 0, `it gets hot: steps down, ${w}`); ok(cool.L.at === 0 && !cool.L.half, `and all of it comes back when it is cool, ${w}: step ${cool.L.at}`);
}
{ const r = play('low', { ms: 5, js: 24, clock: true }, 60); ok(r.L.half && r.L.at === 0, 'a slow processor beside a quick card: an even half rate, the picture keeps everything'); }
{ const r = play('low', { ms: 9, hz: 120, clock: true }, 60); ok(r.L.at === 0 && !r.L.half, 'a screen with 120 pictures a second: sixty are enough, nothing is taken away for more'); const q = play('low', { ms: 9, hz: 30 }, 60); ok(q.L.half && q.L.at === 0 || q.L.at === 0, 'a phone that saves power shows thirty: the points stay' + q.L.at); }
{ const r = play('low', { ms: 40, clock: true }, 14); ok(r.out[0] && r.out[0][0] < 3.5 && r.out[0][1] >= 3, 'far too slow: with the clock it goes down several steps at once, within four seconds'); }
{ const L = new SF.Ladder('low'); ok(!L.feed({ dt: 0 }) && !L.feed({ dt: 5000, gpu: 900 }) && L.at === 0, 'a tab that slept says nothing'); ok(L.ease.scale === 1 && L.ease.clouds === 1, 'at the top everything is there'); L.at = 3; ok(L.ease.clouds === 2 && L.ease.scale === 0.76 && L.ease.haze === 1, 'a step keeps what those above gave up'); }

// ---- in the page
const page = (w, h, dpr, coarse) => { const set = [], gfx = { presets: { low: { id: 'low', dpr: 1 }, high: { id: 'high', dpr: 2 }, ultra: { id: 'ultra', dpr: 2 } }, timer: { load: 1, seen: 0, last: 0, js: 3 }, ease: {}, setEase(e) { this.ease = e; set.push(e); } }; gfx.quality = gfx.presets.low; const s = load({ innerWidth: w, innerHeight: h, devicePixelRatio: dpr, matchMedia: (q) => ({ matches: !!coarse && /coarse/.test(q) }), document: { hidden: false }, SF: { gfx } }); return { SF: s, gfx, set, app: {} }; };
ok(page(1920, 1080, 1).gfx.ratio('low') === 1 && page(2560, 1440, 1.5).gfx.ratio('low') === 1 && page(1366, 768, 1).gfx.ratio('low') === 1, 'LOW on a desktop: a pixel for a point');
{ const g = page(844, 390, 3, true).gfx; ok(g.ratio('low') === 2 && g.ratio('high') === 2, 'in the window of a phone: two each way, sharp'); const t = page(1180, 820, 2, true).gfx.ratio('low'); ok(t > 1.4 && t < 1.55 && 1180 * 820 * t * t < 2.2e6, 'on a tablet as many as a 1920 x 1080 screen has: ' + t.toFixed(2)); ok(page(1600, 900, 0.8).gfx.ratio('low') === 0.8, 'a page that was made smaller'); }
{ const p = page(844, 390, 3, true), E = p.gfx.ladder; E.step(p.app, 16); ok(E.now.at === 3 && p.gfx.ease.scale === 0.76, 'a phone begins in the middle: one and a half pixels each way'); E.reset('low', true); ok(E.now.at === 0, 'a bench wants everything'); const d = page(1920, 1080, 1); d.gfx.ladder.step(d.app, 16); ok(d.gfx.ladder.now.at === 0, 'a desktop begins at the top');
  let n = 0; for (let t = 0; t < 1000; t++) { p.gfx.timer.seen++; p.gfx.timer.last = 4; if (E.step(p.app, 16.7)) n++; } ok(n === 0 && E.now.at === 0, 'a quick phone stays there'); E.now.half = true; const a = E.skip(16, 16), b = E.skip(17, 18); ok((a === null) !== (b === null) && (a || b)[0] === 33 && (a || b)[1] === 34, 'half the rate: every second picture is left out, its time goes to the next'); E.now.half = false; ok(E.skip(16, 16)[0] === 16, 'and the whole rate leaves nothing out');
  p.app.loading = true; for (let t = 0; t < 400; t++) { p.gfx.timer.seen++; p.gfx.timer.last = 99; E.step(p.app, 50); } ok(E.now.at === 0, 'while a world loads nothing is judged'); }
console.log(`${P} passed, ${F} failed`); process.exit(F ? 1 : 0);
