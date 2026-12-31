// tools/quality_try.js — does every quality really run in every world? A shader the card refuses makes the game go down a level without a word on the screen (sf_guard.js): then
// HIGH looks like LOW, and no test sees it. This opens one page for each quality and world and says what it runs as. Where there are storms, lightning strikes at once.
//
// One place is no scripted scene but a real start (?map=): there the ground is painted once more and compared with what the start has made (SF.debug.checkBake); --old and --phone start slowly, as a weak device does.
//
//   node tools/quality_try.js                       LOW, HIGH and ULTRA in seven worlds, and a real start (about a minute on a strong card)
//   node tools/quality_try.js high "?mission=T/8"   one quality, places of your own (with commas between them)
'use strict';
process.setMaxListeners(60);
const path = require('path'), { open } = require('./page_driver.js'), R = path.join(__dirname, '..'), [qs, places] = process.argv.slice(2), WORLDS = '?scene=look-canyon,?scene=look-snow,?scene=look-chem-low,?scene=look-plastic-low,?scene=look-death-deck,?scene=look-planet-storm,?mission=T/8,?map=ACADEMY1_BLNKBLNK';
// pictures a shader reads, for each of its halves: a card need not give more than 16 to one (a name that stands there once is only declared); with --phone 13, and 256 numbers of four for the corners of a
// mesh (what is really used stands in the shader as the browser hands it to the card)
const COUNT = `(() => { const most = window.__phonesCard ? 13 : 16, X = SF.app.renderer.getContext().getExtension('WEBGL_debug_shaders'), WIDE = { float4x4: 4, float3x3: 3, float2x2: 2 }; const R = SF.app.renderer, g = R.getContext(), kinds = [g.SAMPLER_2D, g.SAMPLER_3D, g.SAMPLER_CUBE, g.SAMPLER_2D_SHADOW, g.SAMPLER_2D_ARRAY, g.SAMPLER_2D_ARRAY_SHADOW], bad = []; for (const p of R.info.programs) { const L = []; for (let i = g.getProgramParameter(p.program, g.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const u = g.getActiveUniform(p.program, i); if (kinds.includes(u.type)) L.push(u.name.replace(/\\[.*/, '')); }
  for (const h of [p.vertexShader, p.fragmentShader]) { const s = g.getShaderSource(h) || '', n = L.filter((x) => (s.match(new RegExp('\\\\b' + x + '\\\\b', 'g')) || []).length > 1).length; if (n > most) bad.push(n + ' pictures in one half of a shader (' + most + ' is the limit): ' + L.join(' '));
    if (window.__phonesCard && X) { let top = 0; for (const m of (X.getTranslatedShaderSource(h) || '').matchAll(/uniform\\s+(\\w+)\\s+\\w+(?:\\[(\\d+)\\])?\\s*:\\s*register\\(c(\\d+)\\)/g)) top = Math.max(top, +m[3] + (WIDE[m[1]] || 1) * (+m[2] || 1)); if (top > 252) bad.push(top + ' numbers of four in one half of a shader (256 is all a phone gives): ' + (s.match(/uniform vec4 \\w+\\[[^;]+;/g) || []).join(' ').slice(0, 160)); } } } return bad.join('; ').slice(0, 500); })()`;
(async () => {
  const todo = []; let bad = 0; for (const s of (places || WORLDS).split(',')) for (const q of (qs || 'low,high,ultra').split(',')) todo.push([q, s]); const n = todo.length;
  const one = async ([q, s]) => { let p = null, say = ''; try {
    p = await open(s + '&quality=' + q, { size: [800, 450], file: true, root: R }); await p.ready(); await p.eval('SF.gfx.weather && (SF.gfx.weather.next = 0), 1'); await p.wait(2000); const id = await p.eval('SF.gfx.quality.id'), log = p.logs.find((x) => /refused/i.test(x)) || p.errors[0] || ''; if (id !== q || log) say = 'runs as ' + id + '  ' + log.slice(0, 600); const many = await p.eval(COUNT); if (many) say += '  ' + many; if (!/scene=/.test(s)) { const g = await p.eval('SF.debug.checkBake ? SF.debug.checkBake() : null'); if (g && g.off > 0.02) say += '  the ground the start has painted is not the right one: off by ' + (g.off * 100).toFixed(1) + ' %'; }
  } catch (e) { say = String(e.message).slice(0, 300); } finally { if (p) await p.close(); } if (say) { bad++; console.log('BAD ', q.padEnd(6), s, say); } };
  await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length) await one(todo.shift()); })); console.log(bad ? bad + ' of ' + n + ' are wrong' : n + ' pages, every one runs at its own quality'); process.exit(bad ? 1 : 0);
})();
