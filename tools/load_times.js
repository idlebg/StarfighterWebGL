// tools/load_times.js — seconds from opening the page to the first moment the game runs, a cold browser each time (nothing kept from an earlier run),
// and how long the slowest picture of the first ten seconds of the flight takes (shaders that are compiled only when they are needed).
//
//   node tools/load_times.js                                     T/1 and the islands on LOW, HIGH and ULTRA, this copy
//   node tools/load_times.js --root .claude/worktrees/before --q high --at "?mission=T/8"
'use strict';
const path = require('path'), { open } = require('./page_driver.js'), a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a.splice(i, 2)[1]; };
const root = path.resolve(__dirname, '..', get('root', '.')), qs = get('q', 'low,high,ultra').split(','), places = get('at', '?mission=T/1,?map=EARTH1_E_11E_11').split(','), size = get('size', '1920x1080').split('x').map(Number);
(async () => {
  for (const at of places) for (const q of qs) {
    const p = await open('about:blank', { size, file: true, root, alone: true, blank: true }); try {
      const t0 = Date.now(); await p.goto(at + '&quality=' + q); await p.ready(); const s = (Date.now() - t0) / 1000;
      const worst = await p.eval('new Promise((done) => { const t = []; let a = performance.now(); const f = (n) => { t.push(n - a); a = n; if (t.length < 600 && t.reduce((x, y) => x + y, 0) < 10000) requestAnimationFrame(f); else { t.sort((x, y) => y - x); done(t.slice(0, 5).map((x) => Math.round(x))); } }; requestAnimationFrame(f); })');
      console.log((at + ' ' + q).padEnd(34), s.toFixed(1).padStart(5) + ' s', '  slowest pictures of the first 10 s: ' + worst.join(', ') + ' ms', p.errors.length ? 'PAGE ERRORS ' + p.errors.length : '');
    } catch (e) { console.log(at, q, 'FAILED', String(e.message).slice(0, 200)); } finally { await p.close(); }
  }
})();
