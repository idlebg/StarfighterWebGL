// tools/draw_calls.js — what one picture draws, object by object: calls and thousands of triangles, grouped by the kind of object and by the pass
// (main, shadow, mirror, small passes). Calls are the page's own work: on LOW every one of them counts.
//
//   node tools/draw_calls.js battle --q low                       this copy;  --root .claude/worktrees/before: another
'use strict';
const path = require('path'), { open } = require('./page_driver.js'), a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a.splice(i, 2)[1]; };
const q = get('q', 'low'), top = +get('top', 45), root = path.resolve(__dirname, '..', get('root', '.')), at = a[0] || 'battle';
const SC = { academy: '?map=ACADEMY1_M_09M_09', battle: '?battle=own&map=ACADEMY1_M_09M_09&f=12,0,2&e=12,0,2&rule=endless&seed=7', cockpit: '?mission=T/3&cam=cockpit&look=glass', islands: '?map=EARTH1_E_11E_11' };
(async () => {
  const p = await open((SC[at] || at) + '&quality=' + q, { size: [2560, 1440], file: true, root }); try {
    await p.ready(); await p.wait(2500);
    const r = JSON.parse(await p.eval(`(() => { window.requestAnimationFrame = () => 0; const A = SF.app, R = A.renderer, G = SF.gfx; SF.debug.bench(6); const old = R.renderBufferDirect, M = {}; let all = 0;
      R.renderBufferDirect = function (cam, scene, geo, mat, o, group) { const rt = R.getRenderTarget(), po = scene && scene.overrideMaterial, pass = cam && cam.isOrthographicCamera && po ? 'shadow' : G.reflection && rt === G.reflection.rt ? 'mirror' : scene === G.scene ? 'main' : scene === G.fxScene ? 'glass+fire' : 'passes';
        let n = o.name, q = o; while (!n && q.parent) { q = q.parent; n = q.name ? q.name + '/..' : ''; } n = n || (mat && (mat.name || (mat.fragmentShader ? (mat.fragmentShader.match(/\\/\\/ ?([^\\n]{8,46})/g) || []).slice(-1)[0] : mat.type))) || o.type;
        const c = R.info.render.calls, t = R.info.render.triangles, v = old.apply(this, arguments), dc = R.info.render.calls - c, k = pass + ' | ' + String(n).replace(/[0-9]+/g, '#').slice(0, 60), e = M[k] || (M[k] = [0, 0]); e[0] += dc; e[1] += (R.info.render.triangles - t) / 1000; all += dc; return v; };
      const N = 8; for (let i = 0; i < N; i++) SF.debug.bench(1); R.renderBufferDirect = old; const P = N * 6; return JSON.stringify({ all: all / P, M: Object.entries(M).map(([k, v]) => [k, v[0] / P, v[1] / P]) }); })()`));
    const S = {}; for (const [k, c] of r.M) { const s = k.split(' | ')[0]; S[s] = (S[s] || 0) + c; } console.log(at, q, r.all.toFixed(0) + ' calls: ' + Object.entries(S).map(([k, v]) => k + ' ' + v.toFixed(0)).join(', '));
    for (const [k, c, t] of r.M.sort((x, y) => y[1] - x[1]).slice(0, top)) console.log(c.toFixed(1).padStart(7), t.toFixed(0).padStart(6) + 'k ', k);
  } finally { await p.close(); }
})();
