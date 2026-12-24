// tools/js_times.js — the page's own work for one picture, function by function: a CPU profile of 300 pictures of a standing scene, two copies side by side
// (ms a picture, with everything a function calls). What frame_duel.js calls "js" is the sum of it. The card is drained after every picture (readPixels is that waiting).
//
//   node tools/js_times.js battle --q low                                   this copy and .claude/worktrees/before
//   node tools/js_times.js "?mission=T/8" --q high --only this --top 60      one copy
'use strict';
const path = require('path'), { open } = require('./page_driver.js'), a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a.splice(i, 2)[1]; };
const q = get('q', 'low'), only = get('only', ''), top = +get('top', 45), size = get('size', '2560x1440').split('x').map(Number), N = 300, HOME = path.join(__dirname, '..'), at = a[0] || 'battle';
const SC = { academy: '?map=ACADEMY1_M_09M_09', battle: '?battle=own&map=ACADEMY1_M_09M_09&f=12,0,2&e=12,0,2&rule=endless&seed=7', cockpit: '?mission=T/3&cam=cockpit&look=glass', islands: '?map=EARTH1_E_11E_11' };
const main = HOME.replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, ''), roots = (only === 'this' ? [HOME] : [path.join(main, '.claude/worktrees/before'), HOME]);
(async () => {
  const R = []; for (const root of roots) {
    const p = await open((SC[at] || at) + '&quality=' + q, { size, file: true, root, gpu: false, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }); try {
      await p.ready(); await p.wait(2500); await p.eval('(() => { window.requestAnimationFrame = () => 0; const A = SF.app; A.sceneRunning = true; A.resScale = 1; A.renderer.setPixelRatio(1); dispatchEvent(new Event("resize")); SF.debug.bench(60); return 1; })()');
      await p.send('Profiler.enable'); await p.send('Profiler.setSamplingInterval', { interval: 100 }); await p.send('Profiler.start');
      const ms = await p.eval('(async () => { let t = 0; for (let k = 0; k < 5; k++) { const a = performance.now(); SF.debug.bench(55); t += performance.now() - a; await new Promise((r) => setTimeout(r, 4)); } return t / ' + N + '; })()');      // (60 pictures each, the card drained after every one: readPixels is the waiting)
      const { profile } = await p.send('Profiler.stop'), M = new Map(profile.nodes.map((n) => [n.id, n])), up = new Map(), self = new Map(); for (const n of profile.nodes) for (const c of n.children || []) up.set(c, n.id); profile.samples.forEach((id, i) => self.set(id, (self.get(id) || 0) + profile.timeDeltas[i] / 1000));
      const name = (n) => (n.callFrame.functionName || '(nameless)') + ' ' + (n.callFrame.url.split('/').pop() || ''), inc = {}, own = {}; for (const [id, t] of self) { const seen = new Set(), k0 = name(M.get(id)); own[k0] = (own[k0] || 0) + t / N; for (let k = id; k; k = up.get(k)) { const m = name(M.get(k)); if (!seen.has(m)) { seen.add(m); inc[m] = (inc[m] || 0) + t / N; } } }
      R.push({ ms, inc, own });
    } finally { await p.close(); }
  }
  const L = R[R.length - 1], B = R.length > 1 ? R[0] : null, f = (x) => (x ? x.toFixed(3) : '-').padStart(7); console.log(at, q, size.join('x') + ', ms a picture: ' + (B ? 'before ' + B.ms.toFixed(2) + ', ' : '') + 'this ' + L.ms.toFixed(2)); console.log((B ? ' before ' : '') + '   this   (with what it calls)');
  for (const [k, v] of Object.entries(L.inc).filter(([k]) => !/^\((root|program|idle)\)|three\.min/.test(k)).sort((x, y) => y[1] - x[1]).slice(0, top)) console.log((B ? f(B.inc[k]) + ' ' : '') + f(v) + '   ' + k);
  console.log('own time, the largest:'); for (const [k, v] of Object.entries(L.own).sort((x, y) => y[1] - x[1]).slice(0, 16)) console.log((B ? f(B.own[k]) + ' ' : '') + f(v) + '   ' + k);
})();
