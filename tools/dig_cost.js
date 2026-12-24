// tools/dig_cost.js — what a picture costs while one digs: the game's step, the changed land and the drawing together, the card drained after every
// picture. A ship with the strongest laser and four pods holds the trigger and flies through a mountain, again and again. The page is alone on the card (gpu_turn.js).
//
//   node tools/dig_cost.js                                  LOW, HIGH, ULTRA at 2560x1440
//   node tools/dig_cost.js --root .claude/worktrees/before    another copy of the game       --q low,high   --level 7   --pictures 240
//   --parts        what the pictures are made of, each stage drained by itself (they add up to more than a picture)
'use strict';
const path = require('path'), os = require('os'), { open, copyOf } = require('./page_driver.js'), a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
(async () => {
  const root = get('root', '') && copyOf(get('root')), N = +get('pictures', 240), size = get('size', '2560x1440').split('x').map(Number);
  console.log('quality'.padEnd(9) + 'average   99 %    worst   over 16.6 ms   steps of the game: average, worst   cells changed');
  for (const q of get('q', 'low,high,ultra').split(',')) {
    const p = await open('?map=EARTH1_E_11E_11&quality=' + q, Object.assign({ size, alone: true, file: true, profile: path.join(os.tmpdir(), 'sf_times_profile'), before: 'try { localStorage.clear(); } catch (e) {}' }, root ? { root } : {}));
    try {
      await p.ready(); await p.wait(2500);
      const r = await p.eval(`(() => {
        const A = SF.app, W = A.world, s = A.ship, gl = A.renderer.getContext(), px = new Uint8Array(4), H = 23, a = H * Math.PI / 32, ux = -Math.sin(a), uy = -Math.cos(a); let k = 0, lane = 0;
        A.holdRes = true; A.resScale = 1; A.renderer.setPixelRatio(1); dispatchEvent(new Event('resize')); s.god = true; s.perf.weapons[0] = ${+get('level', 7)}; if (s.perf.weapons[11] !== undefined) for (let i = 9; i < 13; i++) s.perf.weapons[i] = 1;
        const open = () => { for (let q = 0; q <= 2.5; q += 0.25) if (W.findHeight((179.2 + lane - 0 + ux * (k + q) + 256) % 256, (164.2 + uy * (k + q) + 256) % 256) / 8 > 0.8) return false; return true; };
        A._pin = () => { if (k > 26) { k = 0; lane += 3; } else if (open()) k += 0.2; s.x = (179.2 + lane + ux * k + 256) % 256; s.y = (164.2 + uy * k + 256) % 256; s.z = 0.8; s.x_rot = H << 14; s.y_rot = s.z_rot = 0; s.x_dir = s.x_rot; s.y_dir = 0; s.speed = 256; s.shields = 200; };
        const G = SF.gfx, sum = {}, drain = () => { A.renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
        if (${a.includes('--parts')}) for (const [o, f, n] of [[G.fields, 'update', 'fields'], [G.fields, 'after', 'relief and sea'], [A.terrain, 'fillRect', 'mesh'], [G.shadows, 'render', 'shadows'], [G.reflection, 'render', 'mirror'], [A.fx, 'prepare', 'effects'], [G.post, 'render', 'scene and post']]) { const g = o && o[f]; if (g) o[f] = function () { drain(); const u = performance.now(), v = g.apply(this, arguments); drain(); sum[n] = (sum[n] || 0) + performance.now() - u; return v; }; }
        A.input.down.add('Space'); const T = [], S = [], before = Uint8Array.from(W.height); let due = 0;
        for (let i = 0; i < ${N} + 60; i++) { const t0 = performance.now(); due += 25 / 60; let st = 0; while (due >= 1) { const u = performance.now(); A.api.tick(); A.loop.ticks++; st += performance.now() - u; due -= 1; } A.api.render(due, 1000 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i >= 60) { T.push(performance.now() - t0); if (st) S.push(st); } }
        A.input.down.delete('Space'); let n = 0; for (let i = 0; i < 65536; i++) if (W.height[i] !== before[i]) n++; const g = T.slice().sort((p, q) => p - q), avg = (l) => l.reduce((p, q) => p + q, 0) / l.length; return { avg: avg(T), p99: g[Math.floor(g.length * 0.99)], max: g[g.length - 1], over: T.filter((v) => v > 16.6).length, step: avg(S), stepMax: Math.max(...S), n, size: [A.renderer.domElement.width, A.renderer.domElement.height], parts: Object.entries(sum).map(([k, v]) => k + ' ' + (v / (${N} + 60)).toFixed(2)).join('  ') };
      })()`);
      console.log(q.padEnd(9) + [r.avg, r.p99, r.max].map((v) => v.toFixed(1).padStart(6)).join('  ') + ('   ' + r.over + ' of ' + N).padEnd(17) + (r.step.toFixed(2) + ', ' + r.stepMax.toFixed(1)).padStart(20) + String(r.n).padStart(24) + '   ' + r.size.join('x') + (r.parts ? '\n         ' + r.parts : '') + (p.errors.length ? '  ERRORS ' + p.errors[0] : ''));
    } catch (e) { console.log(q, 'failed:', String(e.message).slice(0, 200)); } finally { await p.close(); }
  }
})();
