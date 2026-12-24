// tools/shader_times.js — which shaders make the page start slowly: every program of the running page is compiled once more, one after the other, with a
// line changed so that no cache helps. The browser compiles side by side, so the start takes about as long as the slowest ones, not the sum.
//
//   node tools/shader_times.js                              T/1 on HIGH, the slowest 25 (at most 50 s of compiling)
//   node tools/shader_times.js --q ultra --at "?mission=T/8" --root .claude/worktrees/before
'use strict';
const path = require('path'), { open } = require('./page_driver.js'), a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a.splice(i, 2)[1]; };
(async () => {
  const q = get('q', 'high'), at = get('at', '?mission=T/1'), p = await open(at + '&quality=' + q, { size: [1280, 720], file: true, root: path.resolve(__dirname, '..', get('root', '.')), gpu: false, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });      // (compiling is the processor's work: it needs no turn on the card)
  try {
    await p.ready(); await p.wait(1500);
    const r = JSON.parse(await p.eval(`(async () => {
      const A = SF.app, R = A.renderer, gl = R.getContext(), L = R.info.programs.map((w) => { const [v, f] = gl.getAttachedShaders(w.program).map((s) => [gl.getShaderParameter(s, gl.SHADER_TYPE), gl.getShaderSource(s)]).sort((x, y) => (x[0] === gl.VERTEX_SHADER ? -1 : 1)); return { name: w.name, used: w.usedTimes, v: v[1], f: f[1] }; });
      const who = new Map(), note = (m, o) => { if (!m) return; const e = R.properties && R.properties.get ? R.properties.get(m) : null; if (e && e.programs) for (const w of e.programs.values()) if (!who.has(w.program)) who.set(w.program, (m.name || m.type) + (o ? ' on ' + (o.name || (o.parent && o.parent.name) || o.type) : '')); };
      if (SF.gfx.scene) SF.gfx.scene.traverse((o) => { for (const m of [].concat(o.material || [])) note(m, o); });
      A.sceneRunning = true; window.requestAnimationFrame = () => 0; const out = [], t0 = performance.now(), sorted = L.map((x, i) => Object.assign(x, { i })).sort((x, y) => y.f.length + y.v.length - x.f.length - x.v.length);
      for (const x of sorted) { if (performance.now() - t0 > 50000) break; const mark = '\\n#define ONCE_' + Math.floor(Math.random() * 1e9) + ' 1.0\\n', put = (s) => { const i = s.indexOf('precision'); return i < 0 ? s + mark : s.slice(0, i) + mark + s.slice(i); };
        const mk = (t, s) => { const h = gl.createShader(t); gl.shaderSource(h, s.replace(/gl_Position\\s*=([^;]+);/, 'gl_Position =$1 + vec4(' + (Math.random() * 1e-12).toExponential(6) + ');')); gl.compileShader(h); return h; }, a = performance.now(), pr = gl.createProgram(), v = mk(gl.VERTEX_SHADER, put(x.v));
        const h = gl.createShader(gl.FRAGMENT_SHADER), k = x.f.lastIndexOf('}'); gl.shaderSource(h, put(x.f.slice(0, k) + ' if (gl_FragCoord.x < -' + (1 + Math.random()).toFixed(6) + ') discard; }' + x.f.slice(k + 1))); gl.compileShader(h);
        gl.attachShader(pr, v); gl.attachShader(pr, h); gl.linkProgram(pr); const ok = gl.getProgramParameter(pr, gl.LINK_STATUS); out.push({ ms: performance.now() - a, ok, name: x.name, v: x.v.length, f: x.f.length, i: x.i, hint: (x.f.match(/\\/\\/ ?([^\\n]{12,70})/g) || []).slice(-2).join(' | '), who: who.get(R.info.programs[x.i].program) || '', defs: (x.f.match(/#define [A-Z_]+[^\\n]*/g) || []).slice(0, 6).join(' ').slice(0, 120) }); gl.deleteProgram(pr); await 0; }
      return JSON.stringify({ all: L.length, out }); })()`)), s = r.out.sort((x, y) => y.ms - x.ms);
    console.log(at, q, r.all + ' programs, ' + r.out.length + ' measured, together ' + (s.reduce((t, x) => t + x.ms, 0) / 1000).toFixed(1) + ' s' + (s.some((x) => !x.ok) ? ', ' + s.filter((x) => !x.ok).length + ' did not link (changed line)' : ''));
    for (const x of s.slice(0, 25)) console.log(String(Math.round(x.ms)).padStart(6) + ' ms', String(x.v).padStart(6), String(x.f).padStart(7) + ' characters ', (x.name + ' ' + x.who).slice(0, 60).padEnd(60), x.hint.slice(0, 110), x.ok ? '' : ' (not linked)');
  } finally { await p.close(); }
})();
