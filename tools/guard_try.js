// tools/guard_try.js — never a black page, tried by force on the real card (sf_guard.js): a card without WebGL 2, without float pictures, shaders it refuses on
// ULTRA, HIGH and LOW, and a context that is lost in the middle of a flight (free roam and a mission). Prints what the page says and does, takes a picture of each.
//
//   node tools/guard_try.js OUTDIR [case,case]
'use strict';
const fs = require('fs'), path = require('path'), { open } = require('./page_driver.js'), out = path.resolve(process.argv[2] || 'guard_try'), only = (process.argv[3] || '').split(',').filter(Boolean); fs.mkdirSync(out, { recursive: true });
const SEE = `(() => { const A = window.SF && SF.app, G = window.SF && SF.gfx, p = document.getElementById('sf-guard'), t = document.querySelector('.sf-toast'); let mean = -1; try { const gl = A.renderer.getContext(), w = 64, c = document.createElement('canvas'); c.width = 64; c.height = 36; A.api.render(1, 16); const g = c.getContext('2d'); g.drawImage(A.renderer.domElement, 0, 0, 64, 36); const d = g.getImageData(0, 0, 64, 36).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; mean = s / (64 * 36 * 3); } catch (e) { mean = -2; }
  return JSON.stringify({ quality: G && G.quality.id, panel: p ? p.textContent : '', toast: window.__said || '', bright: +mean.toFixed(1), refused: SF.guard ? SF.guard.refused.length : -1, count: SF.guard ? SF.guard.count : -1, map: A && A.world && A.world.name, session: A && A.session, at: A && A.ship ? [A.ship.x, A.ship.y, A.ship.z].map((v) => +v.toFixed(1)) : null, front: !!(A && A.front && A.front.isOpen) }); })()`;
const HEAR = `(() => { const f = () => { const u = window.SF && SF.app && SF.app.ui; if (!u || !u.toast || u.__h) return; u.__h = 1; const w = u.toast; u.toast = function (t, s) { if (/graphics card/.test(t)) window.__said = (window.__said || '') + t + ' '; return w.call(this, t, s); }; }; setInterval(f, 50); })()`;
const CASES = {
  webgl: { q: '?map=EARTH1_E_11E_11&break=webgl', dead: 1 }, float: { q: '?map=EARTH1_E_11E_11&break=float', dead: 1 },
  ultra: { q: '?map=EARTH1_E_11E_11&quality=ultra&break=shader', wait: 6000 }, high: { q: '?map=EARTH1_E_11E_11&quality=high&break=shader1', wait: 6000 }, low: { q: '?map=EARTH1_E_11E_11&quality=low&break=shader0', wait: 6000 },
  free: { q: '?map=EARTH1_E_11E_11&quality=ultra', lose: 1 }, mission: { q: '?mission=T/3&quality=high', lose: 1 }, menu: { q: '', lose: 1, begin: 1 },
};
(async () => { const names = Object.keys(CASES).filter((k) => !only.length || only.includes(k)); await Promise.all([0, 1, 2].map(async () => { while (names.length) { const k = names.shift(), c = CASES[k]; let p; try {
  p = await open(c.q, { size: [1280, 720], file: true }); await p.eval(HEAR); if (c.dead) { await p.wait(2500); await p.shot(path.join(out, k + '.png')); console.log(k.padEnd(8), await p.eval("JSON.stringify({ panel: (document.getElementById('sf-guard') || {}).textContent || 'NOTHING' })")); await p.close(); continue; }
  if (c.begin) { await p.until('window.SF && SF.app && SF.app.api && !SF.app.loading', 60000); await p.wait(1500); await p.eval("(async () => { await SF.app.api.begin(null, 'WARRIOR1_BLNKBLNK', { hour: 12 }); return 1; })()"); } else await p.ready();
  await p.wait(c.wait || 2500); const a = await p.eval(SEE);
  if (c.lose) {
    await p.shot(path.join(out, k + '_1.png')); await p.eval("(() => { const x = SF.app.renderer.getContext().getExtension('WEBGL_lose_context'); window.__x = x; x.loseContext(); setTimeout(() => x.restoreContext(), 1200); return 1; })()"); await p.wait(500); await p.shot(path.join(out, k + '_2.png')); const said = await p.eval("(document.getElementById('sf-guard') || {}).textContent || 'NOTHING'");
    await p.wait(4000); await p.until('window.SF && SF.app && SF.app._inFlight && !SF.app.loading', 60000); await p.eval(HEAR); await p.wait(2500); console.log(k.padEnd(8), 'before', a, '\n         said:', said, '\n         after', await p.eval(SEE)); await p.shot(path.join(out, k + '_3.png'));
  } else { console.log(k.padEnd(8), a); await p.shot(path.join(out, k + '.png')); }
  } catch (e) { console.log(k.padEnd(8), 'FAILED', String(e.message).slice(0, 300), p ? p.errors.slice(0, 2).map((x) => x.slice(0, 200)) : ''); } if (p) await p.close(); } })); process.exit(0); })();
