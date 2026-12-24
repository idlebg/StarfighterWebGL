// tools/start_line.js — the start of the page on a clock: when each shader is handed to the browser, when somebody first waits for it and how long, and the
// long pieces of work between. A cold browser, no turn on the card (compiling is the processor's work). For whoever wants the game to start faster.
//
//   node tools/start_line.js                              T/1 on HIGH
//   node tools/start_line.js --q ultra --at "" --root .claude/worktrees/before       (--at "": the title page)
'use strict';
const { open, copyOf } = require('./page_driver.js'), a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a.splice(i, 2)[1]; };
const SPY = `(() => { const G = WebGL2RenderingContext.prototype, link = G.linkProgram, src = G.shaderSource, att = G.attachShader, S = new WeakMap(), P = new Map(), L = window.__line = { list: [], t0: performance.now(), long: [] };
  G.shaderSource = function (s, t) { S.set(s, t); return src.call(this, s, t); }; G.attachShader = function (p, s) { const e = P.get(p) || { t: 0, f: '', v: '' }; const x = S.get(s) || ''; if (/gl_Position/.test(x)) e.v = x; else e.f = x; P.set(p, e); return att.call(this, p, s); };
  G.linkProgram = function (p) { const e = P.get(p); if (e) { e.t = performance.now(); e.waited = -1; e.n = L.list.length; L.list.push(e); } return link.call(this, p); };
  for (const k of ['getProgramParameter', 'getProgramInfoLog', 'useProgram', 'getUniformLocation', 'getActiveUniform']) { const f = G[k]; G[k] = function (p, ...x) { const a = performance.now(), r = f.call(this, p, ...x), e = P.get(p); if (e && e.waited < 0) { e.at = a; e.waited = performance.now() - a; } return r; }; }
  try { new PerformanceObserver((o) => { for (const x of o.getEntries()) L.long.push([Math.round(x.startTime), Math.round(x.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch (e) {} })()`;
(async () => {
  const q = get('q', 'high'), at = get('at', '?mission=T/1'), n = +get('n', 30), p = await open('', { size: [1920, 1080], file: true, blank: true, root: copyOf(get('root', '.')), gpu: false, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  try {
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: SPY }); const t0 = Date.now(); await p.goto(at + (at.includes('?') ? '&' : '?') + 'quality=' + q);
    await p.until('!!(window.SF && SF.app && SF.app.world && !SF.app.loading && SF.app.loop.ticks > 4)', 90000); const s = (Date.now() - t0) / 1000; await p.wait(3000);
    const r = JSON.parse(await p.eval(`JSON.stringify({ long: __line.long, list: __line.list.map((e) => ({ n: e.n, t: Math.round(e.t), at: Math.round(e.at || 0), w: Math.round(e.waited), len: e.f.length, hint: (e.f.match(/\\/\\/ ?([^\\n]{12,60})/g) || []).slice(-1)[0] || (e.f.match(/uniform[^;]+;/g) || []).slice(-3).join(' ').slice(0, 90), space: /LinearTosRGB\\( value \\)/.test(e.f) && /linearToOutputTexel[^}]*LinearTosRGB/.test(e.f) ? 'screen' : '' })) })`));
    const never = r.list.filter((e) => e.w < 0), wait = r.list.reduce((t, e) => t + Math.max(0, e.w), 0); console.log((at || 'title') + ' ' + q + ': the game runs after ' + s.toFixed(1) + ' s; ' + r.list.length + ' shaders, ' + never.length + ' never used, waited for shaders ' + (wait / 1000).toFixed(1) + ' s');
    console.log('  handed over at | first asked at | waited ms | characters');
    for (const e of r.list.filter((x) => x.w > 25).sort((x, y) => x.at - y.at).slice(0, n)) console.log(String(e.t).padStart(9), String(e.at).padStart(9), String(e.w).padStart(7), String(e.len).padStart(8), ' ', e.space.padEnd(7), e.hint.slice(0, 100));
    const late = JSON.parse(await p.eval(`(() => { const R = SF.app.renderer, g = R.getContext(), T = new Map(__line.list.map((e) => [e.f, Math.round(e.t)])); return JSON.stringify(R.info.programs.filter((w) => w._ready).sort((a, b) => b._ready - a._ready).slice(0, 14).map((w) => { const f = g.getAttachedShaders(w.program).map((s) => g.getShaderSource(s)).find((s) => !/gl_Position/.test(s)) || ''; return [Math.round(w._ready), T.get(f) || 0, f.length, (f.match(/#define (STYLE|PATCH|REFRACT|SF_INST|DOUBLE_SIDED|OPAQUE|OCT)[^\\n]*/g) || []).map((x) => x.slice(8)).join(' '), (f.match(/\\/\\/ ?([^\\n]{12,60})/g) || []).slice(-1)[0] || '']; })); })()`));
    if (late.length) { console.log('  the last ones to be ready: ready at | handed over at | characters'); for (const x of late) console.log(String(x[0]).padStart(9), String(x[1]).padStart(9), String(x[2]).padStart(8), '  ', (x[3] + ' ').padEnd(26), x[4].slice(0, 80)); }
    console.log('  long pieces of work (at, ms): ' + r.long.filter((x) => x[1] > 150).map((x) => x.join(':')).join('  '));
  } finally { await p.close(); }
})();
