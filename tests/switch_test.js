// node tests/switch_test.js — another quality in the middle of a flight (demo/js/sf_switch.js): the picture and the game wait until the shaders are there, the
// page never does; the last choice wins; a new map takes over; nothing is left standing when something breaks.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let passes = 0, fails = 0; const ok = (c, m) => { if (c) passes++; else { fails++; console.log('FAIL ' + m); } };
const w = { SF: {}, performance: { now: () => 0 }, setTimeout }; w.window = w; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../demo/js/sf_switch.js'), 'utf8'), w); const SF = w.SF;
// a clock of its own; ready: what gfx.translated would say at a time; on: things that happen at a time
function run(o) {
  const L = { held: [], said: [], made: 0, t: 0, hold: false }, on = (o.on || []).slice();
  const S = new SF.QualitySwitch({ make: () => { L.made++; if (o.broken) throw new Error('no shader'); L.from = L.t; }, ready: () => o.ready(L.t - L.from, L), busy: () => !!L.busy, hold: (v) => { L.hold = v; L.held.push(v); }, show: (t) => L.said.push(t), now: () => L.t,
    wait: async (ms) => { L.t += ms || 1; while (on.length && L.t >= on[0][0]) on.shift()[1](S, L); } }); L.S = S; return L;
}
(async () => {
  { const L = run({ ready: (t) => 0.5 + 0.5 * Math.min(1, t / 2000) }), r = await L.S.go('ULTRA'), n = L.said.filter(Boolean).map((s) => +/(\d+) %/.exec(s)[1]);
    ok(r === true && L.made === 1 && L.t >= 2000 && L.t < 2100, 'it waits until all are ready, not longer: ' + L.t); ok(L.held[0] === true && L.hold === false, 'the picture waits, then goes on');
    ok(/^GETTING ULTRA READY/.test(L.said[0]) && n[0] < 20 && n[n.length - 1] > 95 && n.every((v, i) => !i || v >= n[i - 1]), 'it says how far it is, from what was missing and not from what was there: ' + n[0] + ' to ' + n[n.length - 1]); ok(L.said[L.said.length - 1] === '', 'and clears its line'); }
  { const L = run({ ready: () => 1 }); await L.S.go('HIGH'); ok(L.said.filter(Boolean).length === 0 && L.t < 50 && !L.hold, 'what is there already needs no word'); }
  { let second = null; const L = run({ ready: (t) => Math.min(0.999 + (t > 1000 ? 1 : 0), 1), on: [[600, (S) => { second = S.go('LOW'); }]] }), first = await L.S.go('ULTRA');
    ok(first === false && L.hold === true, 'a second choice: the first one lets go and leaves the picture to the second'); ok(await second === true && L.hold === false && L.made === 2 && /LOW/.test(L.said.filter(Boolean).pop()), 'the last choice wins'); }
  { const L = run({ ready: () => 0.2, on: [[500, (S, l) => { l.busy = true; }]] }), r = await L.S.go('ULTRA'); ok(r === true && L.held.join() === 'true', 'a new map meanwhile: it stops, and the map lets the picture go: ' + L.held); }
  { const L = run({ ready: () => 0.3 }); await L.S.go('ULTRA'); ok(L.t >= 90000 && L.t < 91000 && !L.hold, 'a card that never answers: after a minute and a half it goes on'); }
  { const L = run({ ready: () => 0.3 }), r = await L.S.go('THE FINE PICTURE', 4000); ok(r === false && L.t >= 4000 && L.t < 4100 && !L.hold && L.said[L.said.length - 1] === '', 'the quick photo waits four seconds and no longer: ' + L.t); }
  { const L = run({ ready: (t) => (t > 900 ? 1 : 0.5) }); ok(await L.S.go('THE FINE PICTURE', 4000) === true && L.t < 1100, 'and takes the fine picture when it is there in time'); }
  { const L = run({ ready: () => 1, broken: true }); let e = null; await L.S.go('ULTRA').catch((x) => { e = x; }); ok(!!e && L.hold === false, 'something breaks: the error is told, the picture is not left standing'); }
  { const L = run({ ready: () => 1 }); L.busy = true; ok(await L.S.go('LOW') === false && !L.made && !L.held.length, 'while a map is being made it does nothing: the map does it'); }
  console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
})();
