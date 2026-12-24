// node tests/light_test.js — the light of the worlds without WebGL (sf_sky.js, sf_light.js): every sky has its own light and
// none paints its world purple, the shade has the colour of the sky above
// it, whites are white in the sun, the list of small lights keeps the strongest and finds them in its grid.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const ctx = { console: { log: console.log, warn() {}, error: console.error }, Math, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float32Array, Promise, performance };
ctx.globalThis = ctx; ctx.window = ctx; ctx.self = ctx; vm.createContext(ctx);
for (const f of ['vendor/three.min.js', 'js/sf_core.js', 'js/sf_sky.js', 'js/sf_light.js', 'js/sf_gfx.js', 'js/sf_post.js', 'data/missions.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', f), 'utf8'), ctx, { filename: f });
const SF = ctx.SF;
let fails = 0, passes = 0;
function ok(cond, what) { if (cond) passes++; else { fails++; console.log('FAIL', what); } }
const lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, near = (a, b, e) => Math.abs(a - b) <= e;

// ---- the nine skies the missions name, plus the Plastic world's own
{
  const names = [...new Set(ctx.SF_MISSIONS.missions.map((m) => m.sky))].filter((n) => n && n !== 'X');
  ok(names.length === 9 && names.every((n) => SF.SKY_LOOK[n]), 'every sky a mission names has its row (' + names.join(' ') + ')');
  const worlds = [['EARTH', 'Earth'], ['EARTH2', 'Earth2'], ['EARTH2', 'Earth3'], ['ICE', 'Ice'], ['CHEMICAL', 'Chem'], ['DEATH', 'Death'], ['PLASTIC', 'Death'], ['WARRIOR', 'Warrior'], ['WARRIOR', 'Warrior2'], ['WARRIOR', 'Warrior3']];
  const L = {}, I = {};
  for (const [g, s] of worlds) { const k = g === 'PLASTIC' ? 'Plastic' : s; L[k] = SF.lookFor(g, s); I[k] = SF.skyLight(L[k]); }
  ok(L.Plastic.sky === 'Plastic' && L.Death.sky === 'Death', 'the Plastic world under the Death sky gets its own sky');
  const purple = (c) => c[1] < Math.min(c[0], c[2]);      // green the weakest channel: violet, magenta, pink
  for (const k in L) {
    const l = L[k], i = I[k];
    ok(Array.from(i.sh).every(Number.isFinite) && i.up.every((v) => v > 0) && i.dn.every((v) => v > 0), k + ': the shade is a number everywhere, never black');
    ok(!purple(i.up) && !purple(l.sun1), k + ': no purple light from above (shade ' + i.up.map((v) => v.toFixed(3)).join(' ') + ')');
    if (k !== 'Earth') ok(!purple(l.horizon) && !purple(l.mid) && !purple(l.cloud), k + ': no purple sky, haze or clouds');
    ok(Math.min(...l.sun1) / Math.max(...l.sun1) > (k === 'Earth3' ? 0.2 : 0.42), k + ': a white wall is still white in the sun');
  }
  const up = (k) => I[k].up, blue = (c) => c[2] / lum(c);
  ok(blue(up('Ice')) > 1.3 && blue(up('Warrior')) > 1.15 && blue(up('Chem')) > 1.1 && up('Chem')[1] > up('Chem')[0] * 1.45 && L.Chem.sun1[2] < L.Chem.sun1[0] * 0.55 && blue(up('Plastic')) < 1, 'the shade has the colour of its own sky: blue on Ice and Warrior, teal in the poison under a yellow sun, warm on Plastic');
  ok(lum(up('Warrior')) > 4 * lum(up('Warrior3')) && lum(up('Death')) < 0.07 * lum(L.Death.sun1) && lum(L.Death.zenith) < 0.002 && L.Death.clouds === 0 && L.Death.haze < 1 / 5000, 'night is darker than day; Darkworld has no air: its shade is a fifteenth of its sun and comes from its own lamps');
  ok(L.Chem.haze > 1.7 * L.Warrior.haze && L.Warrior2.haze > 2 * L.Warrior.haze, 'poison and storm swallow the distance');
  ok(L.Ice.disc[2] === 1 && L.Warrior3.face === 1 && L.Earth3.sunUp < L.Earth.sunUp && L.Earth.sunUp < L.Earth2.sunUp && L.Warrior.sunUp > 40, 'halo on Ice, the moon as the light of the night, Earth at three hours, noon on Warrior');
  ok(I.Earth.suns.every((d) => near(Math.hypot(...d), 1, 1e-9)) && near(Math.asin(I.Earth3.suns[0][1]) * 180 / Math.PI, L.Earth3.sunUp, 1e-6), 'the sun stands where the row says');
}
// ---- the harmonics: an even sky of 1 over land of the same brightness gives 1 on every side
{
  const flat = Object.assign({}, SF.SKY_LOOK.Earth, { zenith: [1, 1, 1], mid: [1, 1, 1], low: [1, 1, 1], horizon: [1, 1, 1], horizonSun: [1, 1, 1], glow: [0, 0, 0], sun1: [0, 0, 0], sun2: [0, 0, 0], sun2on: 0, clouds: 0, amb: 1, ambSat: 1, fill: [0, 0, 0], ground: [1, 1, 1] });
  const i = SF.skyLight(flat), at = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [0, 0, -1], [0.6, 0.8, 0]].map((n) => SF.shEval(i.sh, ...n)[0]);
  ok(at.every((v) => near(v, 1, 0.05)), 'an even sky lights every side alike (' + at.map((v) => v.toFixed(3)).join(' ') + ')');
  const G = SF.GLSL_SKY; for (const n of ['13.0, 8.5', '0.08, 0.44', '0.30, 0.95', '0.82', '0.42', '1.12']) ok(G.includes(n), 'the sky formula is the same in GLSL and in JavaScript (' + n + ')');
}
// ---- the hour of the day (photo mode)
{
  const eq = (a, b, e) => a.every((v, i) => near(v, b[i], e || 1e-6 + Math.abs(b[i]) * 0.002)), keys = ['zenith', 'mid', 'low', 'horizon', 'horizonSun', 'cloud', 'sun1'];
  for (const [g, s] of [['EARTH', 'Earth'], ['EARTH2', 'Earth2'], ['EARTH2', 'Earth3'], ['ICE', 'Ice'], ['CHEMICAL', 'Chem'], ['DEATH', 'Death'], ['PLASTIC', 'Death'], ['WARRIOR', 'Warrior'], ['WARRIOR', 'Warrior2'], ['WARRIOR', 'Warrior3']]) {
    const L = SF.lookFor(g, s), h = SF.hourOf(L), A = SF.lookAtHour(L, h, 1), own = SF.sunDirs(L)[0], at = SF.sunDirs(A)[0], name = L.sky + ' ' + h.toFixed(1) + ' h';
    ok(eq(at, own, 1e-6), name + ': its own hour has its own sun'); ok(s === 'Warrior3' ? near(lum(A.zenith), lum(L.zenith), 0.002) && A.face === 1 : keys.every((k) => eq(A[k], L[k])), name + ': and its own colours');
    const B = SF.lookAtHour(L, null, 1.5); ok(near(B.sun1[0], L.sun1[0] * 1.5, 1e-9) && eq(B.zenith, L.zenith) && L.sun1[0] !== B.sun1[0], name + ': no hour given: only the strength counts, the look itself is not touched');
    let jump = 0, prev = null, bad = 0; for (let t = 0; t <= 24.001; t += 0.05) { const X = SF.lookAtHour(L, t, 1), I = SF.skyLight(X), v = lum(X.sun1) * Math.max(0, SF.sunDirs(X)[0][1]) + lum(I.up); if (!Array.from(I.sh).every(Number.isFinite) || SF.sunDirs(X)[0][1] < -0.03) bad++; if (prev !== null) jump = Math.max(jump, Math.abs(v - prev)); prev = v; }
    ok(bad === 0 && jump < 0.12, name + ': a whole day without a jump in the light (largest step in 3 minutes ' + jump.toFixed(3) + '), the light never comes from below');
    const noon = SF.lookAtHour(L, 12, 1), mid = SF.lookAtHour(L, 0, 1); ok(lum(SF.skyLight(noon).up) + lum(noon.sun1) > 2 * (lum(SF.skyLight(mid).up) + lum(mid.sun1)), name + ': noon is much brighter than midnight');
    if (g !== 'DEATH') ok(mid.stars > 0.1 && mid.face === 1 && noon.stars === 0 && noon.face === 0, name + ': stars and a moon at midnight, none at noon');
  }
  const c = SF.lookAtHour(SF.lookFor('CHEMICAL', 'Chem'), 0, 1), w = SF.lookAtHour(SF.lookFor('WARRIOR', 'Warrior'), 0, 1); ok(c.horizon[2] < c.horizon[1] * 0.75 && w.horizon[2] > w.horizon[1], 'poison stays poison at midnight, Warrior\'s night is blue');
}
// ---- the list of small lights
{
  const U = SF.gfx.U, Q = SF.gfx.lights, cam = { x: 2040, y: 20, z: -1000 };
  Q.clear(); const a = Q.add({ x: 10, y: 5, z: -1000 + 2048 * 3, radius: 40, color: [1, 0.5, 0.2], power: 2 });      // another wrap copy, 18 units away across the seam
  Q.update(cam, 0, 1, 0); const P = U.uLightsPosRad.value, C = U.uLightsColor.value;
  ok(U.uLightCount.value === 1 && near(P[0], 2058, 1e-6) && near(P[2], -1000, 1e-6) && P[3] === 40 && C[0] === 1 && C[3] === 2, 'a light is brought next to the camera across the seam of the world');
  Q.update(cam, 0.02, 1, 0); ok(U.uLightCount.value === 1, 'its own uniforms are not taken in again');
  U.uLightsPosRad.value.set([2030, 1, -1000, 20]); U.uLightsColor.value.set([0, 1, 0, 9]); U.uLightCount.value = 1; Q.update(cam, 0.02, 1, 0);
  ok(U.uLightCount.value === 2 && C[1] === 1 && C[3] === 9, 'what sf_fx.js writes itself is taken in, the strongest first');
  a.dead = true; U.uLightCount.value = 0; Q.update(cam, 0.02, 1, 0); ok(U.uLightCount.value === 0 && Q.stats().kept === 0, 'dead = true removes a lamp');
  const f = Q.add({ x: 2040, y: 5, z: -1000, radius: 30, power: 4, life: 0.5 }); Q.update(cam, 0.25, 1, 0); ok(near(C[3], 1, 1e-5), 'a light with an end fades with the square of its time'); Q.update(cam, 0.3, 1, 0); ok(U.uLightCount.value === 0, 'and goes by itself');
  for (let i = 0; i < 400; i++) Q.put(2040 + (i % 20) * 8 - 80, 5, -1000 + (i / 20 | 0) * 8 - 80, 12, 1, 1, 1, 1 + i / 400);
  Q.update(cam, 0.02, 2, 0); const s = Q.stats();
  ok(s.all === 400 && s.used === SF.LIGHTS.MAX && U.uLightCount.value === SF.LIGHTS.TOP && U.uLGridO.value[2] === 1, 'ULTRA keeps ' + SF.LIGHTS.MAX + ', the uniforms the strongest ' + SF.LIGHTS.TOP);
  const g = Q.grid, W = SF.LIGHTS.GRID * SF.LIGHTS.PER, c = (Math.floor(cam.z / 16) - U.uLGridO.value[1]) * W + (Math.floor(cam.x / 16) - U.uLGridO.value[0]) * SF.LIGHTS.PER, here = Array.from(g.subarray(c, c + SF.LIGHTS.PER)).filter(Boolean);
  ok(here.length === SF.LIGHTS.PER && here.every((v, i) => !i || v > here[i - 1]), 'the column under the camera names its ' + SF.LIGHTS.PER + ' strongest, in order');
  ok(here.every((id) => Math.hypot(Math.max(0, Math.abs(Q.data[id * 4] - 2040) - 16), Math.max(0, Math.abs(Q.data[id * 4 + 2] + 1000) - 16)) <= 12), 'and only lights that reach it');
  for (let i = 0; i < 50; i++) Q.put(2040, 5, -1000, 12, 1, 1, 1, 1); Q.update(cam, 0.02, 0, 0); ok(U.uLightCount.value === 4 && U.uLGridO.value[2] === 0, 'LOW gets four and no grid');
  Q.put(2040, 5, -1000, 10, 1, 1, 1, 2, 2140, 5, -1000); Q.update(cam, 0.02, 2, 0); const n = Array.from(Q.grid).filter(Boolean).length; ok(n >= 7 * 2 && n <= 9 * 3, 'a long light (a beam) stands in every column along its way (' + n + ')');
  Q.update(cam, 0.02, 2, 0); ok(Q.stats().all === 0, 'put() is for one frame'); Q.clear();
  Q.put(2040, NaN, -1000, 18, 1, 0.13, 0.03, 1.1); Q.put(NaN, 5, -1000, 18, 1, 1, 1, 1); Q.put(2040, 5, -1000, 18, 1, 1, 1, NaN); Q.put(2040, 5, -1000, 18, 1, 1, 1, 1); Q.update(cam, 0.02, 1, 0);
  ok(U.uLightCount.value === 1 && [P[0], P[1], P[2], P[3], C[3]].every(Number.isFinite), 'a light without a place is left out: one of them made the ship, the rocks and the stations black for a picture'); Q.update(cam, 0.02, 1, 0); Q.clear();
}
// ---- quality levels and the brightness grid
{
  const m = { isShaderMaterial: true, fragmentShader: 'x SF_TIER y', vertexShader: '', defines: {}, needsUpdate: false }, o = { isShaderMaterial: true, fragmentShader: 'x', vertexShader: '', defines: {}, needsUpdate: false };
  SF.gfx.quality = SF.gfx.presets.ultra; SF.gfx.setTier(m); SF.gfx.setTier(o); ok(m.defines.SF_TIER === 2 && m.needsUpdate && !('SF_TIER' in o.defines) && !o.needsUpdate, 'a shader that names SF_TIER is compiled for the level, another one is left alone');
  m.needsUpdate = false; SF.gfx.setTier(m); ok(!m.needsUpdate, 'once per level'); SF.gfx.quality = SF.gfx.presets.high; SF.gfx.setTier(m); ok(m.defines.SF_TIER === 1 && m.needsUpdate, 'and again after a change');
  ok(SF.gfx.lumAt(0.5, 0.5) === 0.4, 'no brightness grid yet: a middle value'); const L = SF.gfx.lum = new Float32Array(144); for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) L[y * 16 + x] = y / 8;
  ok(near(SF.gfx.lumAt(0.3, 0.5), 0.5, 1e-6) && SF.gfx.lumAt(0.5, 0) < 0.01 && SF.gfx.lumAt(1, 1) > 0.98, 'row 0 is the top of the screen'); SF.gfx.lum = null;
}
// ---- the eye (sf_post.js) and the light that needs the last picture (sf_taa.js), read from the shader texts
{
  const post = fs.readFileSync(path.join(ROOT, 'demo/js/sf_post.js'), 'utf8'), taa = fs.readFileSync(path.join(ROOT, 'demo/js/sf_taa.js'), 'utf8'), light = SF.GLSL_LIGHT;
  ok(/\(lg \/ 48\.0 \+ 13\.0\) \/ 20\.0/.test(post) && /\.g \* 20\.0 - 13\.0/.test(post), 'the eye reads the logarithm the way the grid writes it');
  const w = /uWish: v\(new THREE\.Vector4\((-?[\d.]+), ([\d.]+), (-?[\d.]+), ([\d.]+)\)\)/.exec(post).slice(1).map(Number), open = (log) => Math.min(w[3], Math.max(w[2], (w[0] - log) * w[1]));
  ok(open(-6.2) > 1.6 && open(-6.2) <= 2, 'in a canyon (log2 -6.2) the eye opens by nearly two stops (' + open(-6.2).toFixed(2) + ')');
  ok(Math.abs(open(-2.7)) < 0.05 && open(-1.5) < -0.3, 'an open daylight picture stays as it is, snow closes the eye a little');
  ok(open(-5.35) < 1.5 && -5.35 + open(-5.35) < -3.5, 'a night stays a night: it is lifted, not evened out');
  // span(): the fields of the half circle that a thing covers. A flat floor must cover nothing (it once closed 29 of 32)
  const src = /uint span\(float a, float b\) \{([^}]*)\}/.exec(taa)[1], js = src.replace(/int i = /, 'let i = ').replace(/int\(floor/g, '(Math.floor').replace(/int\(ceil/g, '(Math.ceil').replace(/min\(/g, 'Math.min(').replace(/uint\(/g, '(').replace(/0xffffffffu/g, '0xffffffff').replace(/(\d)u\b/g, '$1');
  const span = new Function('a', 'b', 'const clamp = (x, l, h) => Math.max(l, Math.min(h, x)); ' + js), bits = (x) => { let n = 0; for (x >>>= 0; x; x >>>= 1) n += x & 1; return n; };
  ok(bits(span(-0.89, 0)) === 0 && bits(span(1, 1.6)) === 0, 'openness: what lies in or under the floor covers nothing');
  ok(bits(span(0, 1)) === 32 && bits(span(0.25, 0.5)) === 8 && bits(span(-2, 0.25)) === 8 && bits(span(0.75, 3)) === 8, 'openness: a wall covers its own part');
  for (const f of ['softShadow', 'contact', 'bounce', 'sceneRefl', 'envRefl', 'envPart']) ok(new RegExp('\\b' + f + '\\(').test(light), 'sf_light.js has ' + f + '()');
  ok(!/uShadowMap0|uShadowMap1|uGlowTex|uCloudSh\b/.test(fs.readdirSync(path.join(ROOT, 'demo/js')).map((f) => fs.readFileSync(path.join(ROOT, 'demo/js', f), 'utf8')).join('\n')), 'nobody asks for the textures that were packed together');
  const un = (light.match(/uniform[^;]*sampler\w+ [^;]+;/g) || []).join(' ').match(/\bu[A-Z]\w*/g).filter((n, i, a) => a.indexOf(n) === i); ok(un.length <= 9, 'the light takes at most nine of the sixteen texture units (' + un.join(' ') + ')');
  // the shared shader text (sky + light) is the head of every surface shader: a uniform declared twice there, and land, sea and houses are gone (it happened)
  const names = (t) => (t.replace(/\/\/.*$/gm, '').match(/\buniform [^;]+;/g) || []).flatMap((x) => x.replace(/;|\[[^\]]*\]/g, '').replace(/uniform\s+(highp |mediump |lowp )?\w+/, '').split(',').map((n) => n.trim())), all = names(SF.GLSL_SKY).concat(names(SF.GLSL_LIGHT)), twice = all.filter((n, i) => all.indexOf(n) !== i);
  ok(all.length > 40 && !twice.length, 'no uniform is declared twice in the shared shader text (' + all.length + ' of them) ' + twice.join(' '));
  const page = fs.readFileSync(path.join(ROOT, 'demo/index.html'), 'utf8'), at = (f) => page.indexOf('js/' + f + '.js'); ok(at('sf_gfx') > 0 && at('sf_taa') > at('sf_gfx') && at('sf_post') > at('sf_taa') && at('sf_post') > at('sf_air') === (at('sf_air') < at('sf_post')) && at('sf_weather') > at('sf_air'), 'sf_taa.js is loaded after sf_gfx.js and before sf_post.js');
}
console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
