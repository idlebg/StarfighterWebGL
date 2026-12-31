// tests/fit_test.js — the game starts on LOW and recommends what this device can run (demo/js/sf_fit.js, contract C109): the estimate against what was measured on real cards, the
// measurement itself with a played card, and that nothing ever changes the quality but the player.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let P = 0, F = 0; const ok = (v, t) => { if (v) P++; else { F++; console.log('FAIL ' + t); } };

const TOP = { low: 1, high: 2, ultra: 2 };
function page(store, o) {
  store = store || {}; let clock = 0; const parts = [], c = { console, URLSearchParams, setTimeout, clearTimeout, performance: { now: () => clock }, devicePixelRatio: (o && o.dpr) || 1, document: { hidden: false },
    localStorage: { getItem: (k) => { if (o && o.refuse) throw new Error('no'); return k in store ? store[k] : null; }, setItem: (k, v) => { if (o && o.refuse) throw new Error('no'); store[k] = String(v); } } };
  c.window = c.globalThis = c; vm.createContext(c); c.SF = { addPart: (p) => { parts.push(p); return p; }, FrontEnd: function FrontEnd() {} };
  const T = { ext: {}, ms: 0, last: 0, seen: 0, load: 1, js: (o && o.js) || 1 }; c.SF.gfx = { timer: T, quality: { id: (o && o.q) || 'low' }, presets: { low: { dpr: TOP.low }, high: { dpr: TOP.high }, ultra: { dpr: TOP.ultra } } };
  vm.runInContext(read('demo/js/sf_fit.js'), c, { filename: 'sf_fit.js' });
  const app = { attract: true, loading: false, resScale: 1, world: { name: 'A' }, front: { told: 0, fitKnown() { this.told++; } } }, loads = [], held = [];
  // so many ms of the page's life: a picture every sixtieth of a second, an answer of the card every few of them. card(load) = ms for one picture at that load
  const run = (ms, card) => {
    const end = clock + ms; let n = 0; while (clock < end) {
      clock += 1000 / 60; if (card && T.ext && n++ % (T.load > 1 ? 2 : 8) === 0) { T.last = card(T.load); T.seen++; } parts[0].frame(app); loads.push(T.load);
      const p = c.SF.gfx.probe; if (p) { c.SF.gfx.probe = null; const one = Math.max(card(p.n), T.js), all = T.js + p.n * one + 0.6; held.push(all); clock += all; p.done(all); }      // (so many pictures at once, and the page waits for the card)
    } return c.SF.fit.level;
  };
  return { c, SF: c.SF, fit: c.SF.fit, T, app, run, loads, held, store };
}

// ---- the estimate: measured on 2026-12-31 (tools/frame_times.js), what the card needed for LOW, and what the other levels really took
{
  const g = (ms, from, dpr, js) => page().fit.guess(ms, from, dpr, TOP, js);
  let q = g(19.4, 'low', 1); ok(q.level === 'low' && Math.abs(q.high - 45.4) < 3, 'Intel UHD 770 at 1920 x 1080: LOW 19 ms, HIGH took 45: ' + q.high.toFixed(0));
  q = g(9.6, 'low', 3); ok(q.level === 'low' && q.high > 60 && q.high < 111, 'the window of a phone: LOW 9.6 ms with one pixel a point, HIGH draws four and took 73 to 111: ' + q.high.toFixed(0));
  q = g(3.5, 'low', 1); ok(q.level === 'high' && q.high > 6.7 && q.high < 9 && q.ultra > 85, 'GTX 1070 at 1920 x 1080: HIGH took 6.7 ms and ULTRA 85, twelve pictures a second, so nobody sends it there: ' + q.high.toFixed(1) + ', ' + q.ultra.toFixed(0));
  ok(g(0.7, 'low', 1).level === 'ultra' && g(0.8, 'low', 1).level === 'high' && g(0.7, 'low', 1.5).level === 'high', 'ULTRA is for a card about five times as strong, and for more points it needs a stronger one still');
  ok(g(4, 'low', 1).level === 'high' && g(8, 'low', 1).level === 'low', 'between them HIGH, and LOW as soon as HIGH would lose its resolution'); ok(g(1.6, 'high', 1).level === 'ultra' && g(20, 'high', 1).level === 'low' && g(11, 'high', 1).level === 'high', 'asked from HIGH');
  ok(g(0.6, 'low', 1, 12).level === 'low' && g(0.6, 'low', 1, 4).level === 'ultra', 'a strong card beside a slow processor: LOW');
  const R = { low: 0, high: 1, ultra: 2 }; let last = 2, falls = true; for (let ms = 0.2; ms < 60; ms += 0.2) { const r = R[g(ms, 'low', 1).level]; if (r > last) falls = false; last = r; } ok(falls && last === 0, 'a slower card never gets a higher level');
  for (const from of ['low', 'high', 'ultra']) { const L = [1, 1.5, 2, 3].map((d) => R[g(3, from, d).level]); ok(L.every((v, i) => !i || from !== 'low' || v <= L[i - 1]), 'a sharper screen never gets more from ' + from); }
  const f = page().fit; ok(f.load(1, 1) === 8 && f.load(3, 1) === 3 && f.load(20, 1) === 1 && f.load(1, 5) === 1 && f.load(0, 0) === 8, 'never more at once than fits into a frame, for the card and for the page');
}

// ---- the measurement
{
  const a = page(), strong = (n) => (n > 1 ? 0.6 : 3.3); a.run(1900, strong); ok(a.fit.level === '' && a.T.load === 1, 'the first two seconds are left alone'); a.run(4000, strong);
  ok(a.fit.level === 'ultra' && Math.abs(a.fit.ms - 0.6) < 0.1 && Math.max(...a.loads) > 2, 'a strong card that dozes is woken before it is judged: ' + a.fit.ms); ok(a.T.load === 1 && a.app.front.told === 1 && a.SF.cardFit() === 'ultra', 'then one picture at a time again, and the menu is told once');
  ok(a.SF.gfx.quality.id === 'low' && !('idleStarF.quality' in a.store), 'it recommends and changes nothing'); const n = a.loads.length; a.run(3000, strong); ok(a.loads.slice(n).every((l) => l === 1) && a.app.front.told === 1, 'and it is done');
  const b = page(); b.run(9000, () => 41); ok(b.fit.level === 'low' && Math.max(...b.loads) === 1, 'a weak card never gets more to do than its picture');
  const h = page(); h.app.resScale = 0.5; h.run(9000, () => 10); ok(h.fit.level === 'low' && h.fit.ms > 18, 'a picture that was made smaller to save time does not make the card look strong: ' + h.fit.ms.toFixed(0));
  const s = page(null, { js: 12 }); s.run(9000, strong); ok(s.fit.level === 'low', 'nor does a slow processor get HIGH');
  const m = page(); m.run(2600, strong); m.app.attract = false; m.run(200, strong); ok(m.T.load === 1 && m.fit.level === '', 'a flight begins in the middle: at once back to one picture, nothing is said'); m.app.attract = true; m.run(6000, strong); ok(m.fit.level === 'ultra', 'and the next time in the menu it begins again');
  const w = page(); w.run(2600, strong); w.app.loading = true; w.run(100, strong); ok(w.T.load === 1, 'another world is loaded: the same'); const d = page(); d.c.document.hidden = true; d.run(9000, strong); ok(d.fit.level === '', 'a hidden page measures nothing');
  // a browser without the card's clock: several pictures at once, and the page waits for them
  const blind = (js, ms, o) => { const x = page(null, Object.assign({ js }, o)); x.T.ext = false; x.run(9000, () => ms); return x; };
  let x = blind(1.3, 1.0); ok(x.fit.blind && x.fit.level !== '' && x.fit.level !== 'low' && x.app.front.told === 1, 'without the clock a strong card gets its answer too: ' + x.fit.level); ok(Math.max(...x.held) < 60 && x.held.length <= 6, `it holds the page ${x.held.length} times, never longer than a twentieth of a second: ${Math.max(...x.held).toFixed(0)} ms`); ok(x.fit.ms >= 1.0, 'and the card is never taken for quicker than it is: ' + x.fit.ms.toFixed(1));
  x = blind(3, 40); ok(x.fit.level === 'low' && Math.abs(x.fit.ms - 40) < 3 && x.held.length <= 6, 'a weak one: LOW, ' + x.fit.ms.toFixed(0) + ' ms'); x = blind(4, 9, { dpr: 3 }); ok(x.fit.level === 'low', 'a phone in the middle: LOW'); x = blind(1, 1.4, { dpr: 3 }); ok(x.fit.level !== 'low', 'a quick phone: more');
  { const y = page(); y.T.ext = false; y.run(2500, () => 5); y.app.attract = false; y.run(300, () => 5); ok(!y.SF.gfx.probe && y.fit.level === '', 'a flight begins in the middle of it: nobody waits for the card any more'); }
}

// ---- what the menu says and does
{
  const front = (p) => { const f = Object.create(p.SF.FrontEnd.prototype), did = []; Object.assign(f, { screen: 'title', isOpen: true, ask: null, h: { options: () => ({ quality: p.SF.gfx.quality.id }), setOption: (k, v) => { did.push(k + '=' + v); p.SF.gfx.quality.id = v; } }, show: (n) => did.push(n), redraw: () => did.push('redraw') }); f.did = did; return f; };
  let p = page(), f = front(p); ok(/starts on LOW/.test(f.fitLine()) && /being measured/.test(f.fitLine()) && f.fitCard() === '', 'before: LOW, and that it is being measured');
  p.fit.level = 'high'; ok(/HIGH should run smoothly here/.test(f.fitLine()) && p.fit.due, 'HIGH fits'); const h = f.fitCard(); ok(/data-act="fit:high"><span>SWITCH TO HIGH/.test(h) && /data-act="fit:stay"><span>STAY ON LOW/.test(h) && !/undefined|NaN/.test(h), 'the title asks, with two answers');
  f.fitKnown(); ok(f.did.join() === 'redraw', 'as soon as it is known'); f.did.length = 0; f.moreFit('fit:high'); ok(f.did.join() === 'quality=high,title' && p.store['idleStarF.quality'] === 'high' && f.fitCard() === '', 'SWITCH does it, and nobody asks again');
  p = page(); f = front(p); p.fit.level = 'ultra'; f.moreFit('fit:stay'); ok(f.did.join() === 'title' && p.store['idleStarF.quality'] === 'low' && !p.fit.due && f.fitCard() === '', 'STAY is a choice too'); ok(!f.moreFit('news:ok'), 'other words are not its business');
  p = page({ 'idleStarF.quality': 'low' }); p.fit.level = 'ultra'; ok(!p.fit.due, 'who has chosen LOW himself is left alone'); p = page(null, { q: 'high' }); p.fit.level = 'high'; ok(!p.fit.due, 'nothing to ask when it runs on that level'); p.fit.level = 'low'; ok(!p.fit.due && /right for this device/.test(front(p).fitLine()), 'and nobody is sent down');
  p = page(null, { refuse: true }); f = front(p); p.fit.level = 'high'; ok(p.fit.due, 'a browser that keeps nothing'); f.moreFit('fit:stay'); ok(!p.fit.due, 'is asked once a visit');
  p = page(); f = front(p); f.ask = {}; p.fit.level = 'high'; f.fitKnown(); f.ask = null; f.screen = 'brief'; f.fitKnown(); ok(!f.did.length, 'it breaks into no question and no other page');
  // the other way round: who comes back with a level that is too much for this device (he chose ULTRA when it was light) is told once, and offered the level that fits
  p = page({ 'idleStarF.quality': 'ultra' }, { q: 'ultra' }); f = front(p); ok(!p.fit.heavy && f.fitCard() === '', 'a saved ULTRA: nothing is said before it is known'); p.fit.level = 'high'; ok(p.fit.heavy && !p.fit.due, 'on a card for HIGH it is heavy');
  let w = f.fitCard(); ok(/ULTRA IS HEAVY FOR THIS DEVICE/.test(w) && /very strong graphics card/.test(w) && /data-act="fit:high"><span>SWITCH TO HIGH/.test(w) && /data-act="fit:stay"><span>STAY ON ULTRA/.test(w) && !/undefined|NaN/.test(w), 'the title says so and offers HIGH');
  ok(/^You fly on ULTRA\. /.test(f.fitLine()) && !/starts on LOW/.test(f.fitLine()) && /HIGH should run smoothly here/.test(f.fitLine()), 'the first screen does not tell him that the game starts on LOW'); f.fitKnown(); ok(f.did.join() === 'redraw', 'the title shows it as soon as it is known'); f.did.length = 0;
  f.moreFit('fit:stay'); ok(f.did.join() === 'title' && p.store['idleStarF.quality'] === 'ultra' && p.store['idleStarF.heavy'] === 'ultra' && !p.fit.heavy && f.fitCard() === '', 'STAY ON ULTRA: it stays, and nobody asks again');
  p = page({ 'idleStarF.quality': 'ultra', 'idleStarF.heavy': 'ultra' }, { q: 'ultra' }); p.fit.level = 'high'; ok(!p.fit.heavy && front(p).fitCard() === '', 'nor on his next visit');
  p = page({ 'idleStarF.quality': 'ultra' }, { q: 'ultra' }); f = front(p); p.fit.level = 'high'; f.moreFit('fit:high'); ok(f.did.join() === 'quality=high,title' && p.store['idleStarF.quality'] === 'high' && !p.fit.heavy && !p.fit.due && f.fitCard() === '', 'SWITCH TO HIGH does it');
  p = page({ 'idleStarF.quality': 'ultra' }, { q: 'ultra' }); p.fit.level = 'ultra'; ok(!p.fit.heavy && !p.fit.due, 'a card that runs ULTRA smoothly is left alone');
  p = page({ 'idleStarF.quality': 'high' }, { q: 'high' }); f = front(p); p.fit.level = 'low'; w = f.fitCard(); ok(p.fit.heavy && /HIGH IS HEAVY FOR THIS DEVICE/.test(w) && /SWITCH TO LOW/.test(w) && /STAY ON HIGH/.test(w) && /it is the fastest/.test(w) && !/very strong/.test(w), 'a saved HIGH on a weak device: LOW is offered');
  p = page({ 'idleStarF.quality': 'ultra' }, { q: 'ultra' }); p.fit.level = 'high'; p.fit.bear('ultra'); ok(!p.fit.heavy, 'a level he chooses himself in this version is his');
  ok(/if \(name === 'quality'\) \{ setQuality\(value\); if \(SF\.fit && SF\.fit\.bear\) SF\.fit\.bear\(value\); \}/.test(read('demo/js/sf_main.js')), 'the options, the first screen and the key say so (setOption in sf_main.js)');
  p = page(null, { q: 'ultra', refuse: true }); f = front(p); p.fit.level = 'high'; ok(p.fit.heavy, 'a browser that keeps nothing'); f.moreFit('fit:stay'); ok(!p.fit.heavy, 'is told once a visit');
  p = page(); p.fit.level = 'high'; ok(!p.fit.heavy && p.fit.due, 'a new visitor on LOW is offered more, never less'); p = page(); p.fit.level = 'low'; ok(!p.fit.heavy && !p.fit.due && front(p).fitCard() === '', 'and on a weak device nothing at all');
}

// ---- the start itself
{
  const opt = read('demo/js/sf_options.js'), main = read('demo/js/sf_main.js'), html = read('demo/index.html'); ok(/id: 'quality',[^\n]*def: 'low'/.test(opt), 'the default is LOW');
  { // firstQuality() of sf_main.js, by itself: the address, what was chosen last, else LOW; a scripted scene without a word about it says nothing and keeps HIGH for its pictures
    const src = /function firstQuality\(qs\) \{[\s\S]*?\n  \}/.exec(main); ok(!!src && /SF\.gfx\.quality = SF\.gfx\.presets\[firstQuality\(/.test(main), 'the quality is known before anything is made');
    const first = (q, kept) => new Function('SF', 'root', src[0] + '; return firstQuality')({ gfx: { presets: { low: 1, high: 1, ultra: 1 } }, optionDefault: () => 'low' }, { localStorage: { getItem: () => { if (kept === 'no') throw new Error('no'); return kept || null; } } })(new URLSearchParams(q));
    ok(first('') === 'low' && first('?map=X') === 'low' && first('', 'nonsense') === 'low' && first('', 'no') === 'low', 'who has not chosen starts on LOW'); ok(first('', 'high') === 'high' && first('?quality=ultra', 'high') === 'ultra', 'what he chose, and what the address says before that'); ok(first('?scene=look-lava', 'low') === null && first('?scene=look-lava&quality=low') === 'low', 'a scripted scene keeps HIGH for its pictures');
  } ok(html.indexOf('js/sf_fit.js') > html.indexOf('js/sf_menu_news.js') && html.indexOf('js/sf_fit.js') < html.indexOf('js/sf_main.js'), 'the page loads it after the menu');
}
console.log(P + ' passed, ' + F + ' failed'); process.exit(F ? 1 : 0);
