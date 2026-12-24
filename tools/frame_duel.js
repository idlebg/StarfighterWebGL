// tools/frame_duel.js — two copies of the game side by side, timed in turns, 30 pictures each: the clock of the card and the load of the computer are
// the same for both, so small differences can be trusted (single runs of frame_times.js lie by up to a third on LOW: the card changes its clock).
//
//   node tools/frame_duel.js high academy,battle                                 this copy against .claude/worktrees/before, 10 rounds, 2560x1440
//   node tools/frame_duel.js low,high cockpit --rounds 6 --a .claude/worktrees/before --b .claude/worktrees/ground --size 1920x1080
//   node tools/frame_duel.js ultra "?mission=T/8"                                 any place
// all = the whole picture with the card drained; js = the page's own work. Median and the best sixth.
'use strict';
const path = require('path'), { open, copyOf } = require('./page_driver.js'), { take } = require('./gpu_turn.js'), R = path.resolve(__dirname, '..'), a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a.splice(i, 2)[1]; };
const rounds = +get('rounds', 10), size = get('size', '2560x1440').split('x').map(Number), roots = [get('a', '.claude/worktrees/before'), get('b', '.')].map(copyOf), [qs, places] = a;
const SC = { academy: '?map=ACADEMY1_M_09M_09', battle: '?battle=own&map=ACADEMY1_M_09M_09&f=12,0,2&e=12,0,2&rule=endless&seed=7', cockpit: '?mission=T/3&cam=cockpit&look=glass', islands: '?map=EARTH1_E_11E_11' };
const at = (x, k) => x.slice().sort((p, q) => p - q)[Math.floor(x.length * k)], CARD = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];
const PREPARE = `(() => { window.requestAnimationFrame = () => 0; const A = SF.app; A.sceneRunning = true; A.resScale = 1; A.renderer.setPixelRatio(1); dispatchEvent(new Event('resize'));
  const gl = A.renderer.getContext(), read = gl.readPixels.bind(gl), js = []; let t = 0; gl.readPixels = function (...x) { const n = performance.now(); if (t) js.push(n - t); const r = read(...x); t = performance.now(); return r; };
  window.__go = (n) => { t = 0; js.length = 0; const b = SF.debug.bench(n), s = js.filter((x) => x > 0.05).sort((p, q) => p - q); return JSON.stringify([b.avg, s[s.length >> 1] || 0, b.calls, b.ktris]); }; __go(60); return 1; })()`;
(async () => {
  const turn = await take(true);      // one turn alone on the card for the whole table: about 15 s a line
  for (const q of (qs || 'high').split(',')) for (const pl of (places || 'academy').split(',')) {
    let P = []; try {
      P = await Promise.all(roots.map((root) => open((SC[pl] || pl) + '&quality=' + q, { size, file: true, root, gpu: false, args: CARD })));
      await Promise.all(P.map(async (p) => { await p.ready(); if (/scene=/.test(pl)) await p.until('/SCENE DONE/.test(document.title)', 60000); await p.wait(2500); })); for (const p of P) await p.eval(PREPARE);
      const all = [[], []]; for (let k = 0; k < rounds; k++) for (let i = 0; i < 2; i++) { const w = (i + k) % 2; all[w].push(JSON.parse(await P[w].eval('__go(30)'))); }
      if (process.env.ROUNDS) all.forEach((s, w) => console.log(w ? "this  " : "before", s.map((x) => x[0].toFixed(1) + "/" + x[1].toFixed(1)).join(" ")));
      all.forEach((s, w) => console.log((pl.slice(0, 24) + ' ' + q + ' ' + (roots[w] === R ? 'this' : path.basename(roots[w]))).padEnd(38), 'all', at(s.map((x) => x[0]), 0.5).toFixed(2), '(best ' + at(s.map((x) => x[0]), 0.15).toFixed(2) + ')', ' js', at(s.map((x) => x[1]), 0.5).toFixed(2), '(best ' + at(s.map((x) => x[1]), 0.15).toFixed(2) + ')', ' calls', s[0][2], ' ktris', s[0][3]));
    } catch (e) { console.log(pl, q, 'FAILED', String(e.message).slice(0, 300)); }
    for (const p of P) { if (p.errors.length) console.log('page errors: ' + p.errors.slice(0, 2).map((x) => x.slice(0, 200)).join(' | ')); await p.close(); }
  }
  turn.done();
})();
