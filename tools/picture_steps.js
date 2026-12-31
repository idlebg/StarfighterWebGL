// tools/picture_steps.js — what every step of a picture leaves behind: one place of the game, looked at in the middle of the work, for workshop/picture/README.md.
// The game is not changed for it: the page gets one more number (uPeek) into its light function while it loads, and after a finished picture a pass of ours lays the wanted one on the screen.
//
//   node tools/picture_steps.js OUT_DIR                                the steps on ULTRA, one PNG each, the sheet OUT_DIR/steps.jpg, and OUT_DIR/bands.jpg: five of them in one picture
//   node tools/picture_steps.js OUT_DIR --only sun,depth --q high      some of them, another quality
//   --map NAME --eye x,y,z --at x,y,z --fov N --hour H                 another place (cells; z: over the floor), another hour
//   --ship x,y,z,heading,pitch,roll    where the ship flies (cells, degrees)       --size 1600x900       --ticks N  so long (25 a second) before the time stands still       --fire  it shoots       --gain 0.5  the light on grey darker
'use strict';
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process'), { open } = require('./page_driver.js');
const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A.splice(i, 2)[1]; }, nums = (s) => s.split(',').map(Number);
const FIRE = A.includes('--fire'), TICKS = +opt('ticks', 60); if (FIRE) A.splice(A.indexOf('--fire'), 1);
const Q = opt('q', 'ultra'), MAP = opt('map', 'ACADEMY1_M_09M_09'), EYE = nums(opt('eye', '58.9,64.4,6.0')), AT = nums(opt('at', '50,40,4.6')), FOV = +opt('fov', 0), HOUR = opt('hour', ''), SHIP = nums(opt('ship', '58.62,63.50,5.74,19,-4,-14')), SIZE = opt('size', '1600x900').split('x').map(Number), ONLY = opt('only', ''), GAIN = +opt('gain', 1), OUT = path.resolve(A[0] || '.');

// before the page's own scripts: whoever writes the light function (SF.GLSL_LIGHT, sf_light.js) writes ours into it
const BEFORE = `(() => { const SF = window.SF = {}, trap = (o, k, f) => { let v; Object.defineProperty(o, k, { configurable: true, enumerable: true, get: () => v, set: (x) => { v = f(x); } }); };
  const once = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('picture_steps: "' + a + '" is not there once'); return s.replace(a, b); };
  trap(SF, 'GLSL_SKY', (s) => once('uniform int uPeek;\\n' + s, 'vec3 applyAtmosphereFog(vec3 color, vec3 wp) {', 'vec3 applyAtmosphereFog(vec3 color, vec3 wp) { if (uPeek > 0) return color;'));
  trap(SF, 'GLSL_LIGHT', (s) => once(s, 'vec3 shade(vec3 alb, float rough, float metal, vec3 N, vec3 gN, vec3 V, vec3 wp, float ao) {', \`vec3 shade(vec3 alb, float rough, float metal, vec3 N, vec3 gN, vec3 V, vec3 wp, float ao) {
    if (uPeek == 1) return alb;                                                                   // the colour of the thing itself
    if (uPeek == 2) return N.xzy * 0.5 + 0.5;                                                     // which way it looks
    if (uPeek == 3) return uSunCol * (sunVis(wp, gN).x * max(dot(N, uSun1Dir), 0.0));             // the sun, where nothing stands before it
    #if SF_TIER > 1
      if (uPeek == 4) { vec4 b = bounce(wp); return ambient(N) * min(ao, b.a) + b.rgb; }           // the sky, less in corners, and what lit things throw on
      if (uPeek == 5) return lampsAt(wp, N, V, vec3(1.0), vec3(-1.0), 1.0) + lavaLight(wp, N);
    #else
      if (uPeek == 4) return ambient(N) * ao;
      if (uPeek == 5) return pointLights(wp, N) + lavaLight(wp, N);
    #endif
    if (uPeek >= 6) { alb = vec3(0.5); rough = 0.9; metal = 0.0; if (uPeek == 7) N = gN; }        // all of it on grey; 7: without the small bumps of the ground\`));
  trap(SF, 'gfx', (g) => { let u; Object.defineProperty(g, 'U', { configurable: true, enumerable: true, get: () => u, set: (x) => { u = x; u.uPeek = { value: 0 }; } }); return g; });
})()`;
// plants and stones have small light functions of their own (sf_flora.js): patched once they are there
const LEAVES = `(() => { const F = 'vec3 leafLight(vec3 alb, vec3 N, vec3 V, vec3 wp, float ao, float thru, float gloss, float sun) {', S = 'vec3 fill = col * uSunCol'; let n = 0; const seen = new Set();
  SF.app.scene.traverse((o) => { for (const m of [].concat(o.material || [])) { if (!m.fragmentShader || seen.has(m)) continue; seen.add(m); let f = m.fragmentShader;
    if (f.includes(F)) f = f.replace(F, F + ' if (uPeek > 0) return uPeek == 1 ? alb : uPeek == 6 ? shade(vec3(0.5), 0.9, 0.0, N, N, V, wp, ao) : shade(alb, 0.8, 0.0, N, N, V, wp, ao);'); if (f.includes(S)) f = f.replace(S, 'vec3 fill = (uPeek > 0 ? vec3(0.0) : col) * uSunCol');
    f = f.replace(/vec3 col = (shade\\(m\\.c, rr, METAL[^;]*?, ao\\)) \\+ emis/, (t, q) => 'if (uPeek > 0) { gl_FragColor = vec4(' + q + ' + (uPeek == 5 ? emis : vec3(0.0)), 1.0); return; } ' + t).replace('ao) + glow;', 'ao) + (uPeek == 0 || uPeek == 5 ? glow : vec3(0.0));');      // (the ground adds glowing rock and the water over it, the models their lamps: not in the parts)
    if (f !== m.fragmentShader) { m.fragmentShader = f; m.needsUpdate = true; n++; } } }); return n; })()`;
// after a picture: one of its parts, flat on the screen. how: 0 light (as bright as the eye of the finished picture sees it), 7 the same, cut off at white, 1 a plain value, 6 the same without a curve, 2 depth, 5 a shadow map
const SHOW = `(() => { const G = SF.gfx, P = G.post, r = G.renderer, v = (x) => ({ value: x }), real = G.render, m = P.mk(\`varying vec2 vUv; uniform sampler2D uT, uEye; uniform int uHow; uniform float uGain; uniform vec4 uPart; uniform mat4 uInv;
      vec3 srgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      void main() { vec4 t = texture(uT, uPart.xy + vUv * uPart.zw); vec3 c = t.rgb;
        if (uHow == 0) { c = max(c, 0.0) * uGain * exp2(texelFetch(uEye, ivec2(0), 0).r); c = srgb(c / (1.0 + max(max(c.r, c.g), c.b) * 0.35)); }
        else if (uHow == 7) c = srgb(c * uGain * exp2(texelFetch(uEye, ivec2(0), 0).r));
        else if (uHow == 1) c = srgb(c * uGain); else if (uHow == 6) c = c * uGain;
        else if (uHow == 2) { vec4 p = uInv * vec4(vUv * 2.0 - 1.0, t.r * 2.0 - 1.0, 1.0); float d = length(p.xyz / p.w); float k = clamp(log(d / uGain) / log(1500.0 / uGain), 0.0, 1.0); c = t.r > 0.99999 ? vec3(0.0) : k < 0.5 ? mix(vec3(0.93, 0.97, 1.0), vec3(0.25, 0.56, 0.86), k * 2.0) : mix(vec3(0.25, 0.56, 0.86), vec3(0.03, 0.08, 0.17), k * 2.0 - 1.0); }
        else if (uHow == 5) c = vec3(1.0 - t.r) * uGain + vec3(0.03, 0.05, 0.09);
        gl_FragColor = vec4(c, 1.0); }\`, { uT: v(null), uEye: v(null), uHow: v(0), uGain: v(1), uPart: v(new THREE.Vector4(0, 0, 1, 1)), uInv: v(new THREE.Matrix4()) }), eye = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }), copy = P.mk('uniform sampler2D uT; void main() { gl_FragColor = texelFetch(uT, ivec2(0), 0); }', { uT: P.eye });
  P.pass(r, copy, eye); r.setRenderTarget(null); m.uniforms.uEye.value = eye.texture;      // (how far the eye is open in the finished picture: it does not follow the dark parts)
  window.__peek = (n, tex, how, gain, o) => { G.U.uPeek.value = n; window.__bare = n > 0; window.__tex = tex; m.uniforms.uHow.value = how || 0; m.uniforms.uGain.value = gain || 1; window.__o = o || {}; return 1; };
  G.render = function (rr, s, cam) { const w = G.water, b = window.__bare, was = [G.sky.visible, w && w.visible, G.quality.haze, G.air.draw, G.fxScene.visible]; if (b) { G.sky.visible = false; if (w) w.visible = false; G.quality.haze = 0; G.air.draw = () => false; G.fxScene.visible = false; } real.call(G, rr, s, cam); if (b) { G.sky.visible = was[0]; if (w) w.visible = was[1]; G.quality.haze = was[2]; G.air.draw = was[3]; G.fxScene.visible = was[4]; } const f = window.__tex; if (!f) return; const t = f(), raw = window.__o.raw, gl = rr.getContext(); m.uniforms.uT.value = t; m.uniforms.uInv.value.copy(cam.projectionMatrixInverse); m.uniforms.uPart.value.fromArray((window.__o.part && window.__o.part()) || [0, 0, 1, 1]);
    const h = raw && rr.properties.get(t).__webglTexture, set = (k, q) => { rr.state.activeTexture(gl.TEXTURE0); rr.state.bindTexture(gl.TEXTURE_2D, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, k); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, q); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, q); };
    if (raw) set(gl.NONE, gl.NEAREST); P.pass(rr, m, null); if (raw) set(gl.COMPARE_REF_TO_TEXTURE, gl.LINEAR); };
  return 1; })()`;

const POST = 'SF.gfx.post', LIT = `() => ${POST}.rtHdr.texture`, STEPS = [      // name, text, the code that sets it
  ['mesh', 'triangles', `window.__wires(true); window.__peek(6, null)`],
  ['colour', 'the colour of everything', `window.__peek(1, ${LIT}, 1, 1.5)`],
  ['normal', 'which way every point looks', `window.__peek(2, ${LIT}, 6, 1)`],
  ['depth', 'how far away it is', `window.__peek(0, () => ${POST}.rtScene.depthTexture, 2, 9)`],
  ['shadow', 'what the sun sees', `window.__peek(0, () => SF.gfx.shadows.rt.depthTexture, 5, 1.9, { raw: true, part: () => { const R = SF.gfx.U.uShadowR1.value; return [R.x, R.y + R.w * 0.22, R.z, R.w * 0.5625]; } })`],
  ['sun', 'the light of the sun', `window.__peek(3, ${LIT}, 0, 1.0)`],
  ['sky', 'the light of the sky', `window.__peek(4, ${LIT}, 0, 1.6)`],
  ['lamps', 'engines, lamps, glowing rock', `window.__peek(5, ${LIT}, 0, 1.6)`],
  ['grey', 'all light together, on grey', `window.__peek(6, ${LIT}, 0, ${1.35 * GAIN})`],
  ['mirror', 'the mirror for the water', `window.__peek(0, () => SF.gfx.reflection.rt.texture, 0, 1.35)`],
  ['clouds', 'the clouds', `window.__peek(0, () => SF.gfx.air.over.uAir.value, 0, 1.35)`],
  ['haze', 'light and mist in the air', `window.__peek(0, () => ${POST}.rtC.texture[1], 0, 3.0)`],
  ['glow', 'what glows, blurred', `window.__peek(0, () => ${POST}.mips[0][1].texture, 0, 0.5)`],
  ['light', 'put together, before the tones', `window.__peek(0, ${LIT}, 7, 1.35)`],
  ['done', 'the finished picture', `window.__peek(0, null)`],
  // (only when it is asked for.) On LOW the ground is looked up in baked pictures and never asks the light function, and LOW has no picture of light of its own: there the ground gets a plain
  // grey skin for this one picture, on its own mesh and with its own vertex shader, lit from the shape of its triangles
  ['bare', 'the plain shape in the light', Q === 'low' ? `window.__plain(); window.__peek(7, null)` : `window.__peek(7, ${LIT}, 0, ${1.35 * GAIN})`],
];

async function take(Q, want, pics) {
  const p = await open(`?scene=at&map=${MAP}&at=${EYE[0]},${EYE[1]},${EYE[2]},0,0,${TICKS}&freeze&hud=0&quality=${Q}`, { size: SIZE, file: true, before: BEFORE });      // (freeze: at the end of the scene the time stands still)
  try {
    await p.until('window.SF && SF.app && SF.app.sceneRunning && SF.app._look', 240000);
    await p.eval(`(() => { const a = SF.app, d = [0, 1, 2].map((i) => ${JSON.stringify(AT)}[i] - ${JSON.stringify(EYE)}[i]), S = ${JSON.stringify(SHIP)}, D = SF.ROT / 360, R = SF.ROT_LIMIT, css = document.createElement('style'); css.textContent = 'body > :not(#view), body > :not(#view) * { visibility: hidden !important; }'; document.head.appendChild(css);
      a._look = { x: ${EYE[0]}, y: ${EYE[1]}, z: ${EYE[2]}, h: Math.atan2(-d[0], -d[1]) * 180 / Math.PI, p: Math.atan2(d[2], Math.hypot(d[0], d[1])) * 180 / Math.PI${FOV ? ', fov: ' + FOV : ''} }; a.game.combat.groundUpdate = () => {}; const q = a.ship.perf; q.engine = q.control = q.shields = 6; q.weapons[0] = 5; q.weapons[1] = q.weapons[2] = 8;
      a._pin = () => { const s = a.ship; s.x = S[0]; s.y = S[1]; s.z = S[2]; s.x_rot = s.x_dir = Math.round(S[3] * D) & R; s.y_rot = s.y_dir = Math.round(S[4] * D) & R; s.z_rot = Math.round(S[5] * D) & R; s.speed = 1200; s.thrust_control = 1024; s.savePrev(); }; if (${FIRE}) { q.weapons[0] = 7; a.input.down.add('KeyF'); } ${HOUR ? `SF.gfx.setLook(SF.lookAtHour(SF.gfx.look, ${HOUR}, 1));` : ''}
      window.__plain = () => { let n = 0; const made = new Map(), FS = 'varying vec3 vWorldPos; uniform vec3 uPlainSun, uPlainCol; void main() { vec3 n = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos))); if (n.y < 0.0) n = -n; gl_FragColor = vec4(vec3(0.5) * (uPlainCol * max(dot(n, normalize(uPlainSun)), 0.0) + vec3(0.42, 0.46, 0.55) * (0.55 + 0.45 * n.y)), 1.0); }';
        const plain = (m) => { if (!m || !m.fragmentShader || m.fragmentShader.indexOf(SF.LOWLAND_FS) < 0) return m; n++;
          if (!made.has(m)) made.set(m, new THREE.ShaderMaterial({ uniforms: Object.assign({}, m.uniforms, { uPlainSun: SF.gfx.U.uSun1Dir, uPlainCol: SF.gfx.U.uSunCol }), defines: m.defines, vertexShader: m.vertexShader, glslVersion: m.glslVersion, fragmentShader: FS })); return made.get(m); };
        a.scene.traverse((o) => { if (o.material) o.material = Array.isArray(o.material) ? o.material.map(plain) : plain(o.material); }); if (!n) throw new Error('picture_steps: no ground of LOW found'); return n; };      // (the rings of LOW are one mesh with two materials)
      window.__wires = (on) => { a.scene.traverse((o) => { for (const m of [].concat(o.material || [])) if (m !== SF.gfx.skyMat && 'wireframe' in m) m.wireframe = on; }); return 1; }; SF.gfx.cut = true; return 1; })()`); await p.until('/SCENE DONE/.test(document.title)', 240000); await p.wait(2500); await p.eval(SHOW); await p.eval(LEAVES); await p.wait(2500);
    for (const [name, , js] of STEPS) {
      if (!want.includes(name)) continue; await p.eval(js + '; SF.gfx.cut = true; 1'); await p.wait(1600); const f = path.join(OUT, name + '.png'); await p.shot(f); pics[name] = f; if (name === 'mesh') await p.eval('window.__wires(false)'); }
    if (p.errors.length) console.log('PAGE ERRORS', [...new Set(p.errors)].slice(0, 4));
  } catch (e) { console.log('FAILED', e.message, p.errors.slice(0, 4)); process.exitCode = 1; }
  await p.close();
}
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const want = ONLY ? ONLY.split(',') : STEPS.map((s) => s[0]).filter((n) => n !== 'bare'), pics = {}, list = STEPS.filter((s) => want.includes(s[0]));
  if (want.includes('mesh') && Q === 'ultra') await take('high', ['mesh'], pics);      // (ULTRA's triangles are so small that they would fill the picture)
  const rest = Q === 'ultra' ? want.filter((n) => n !== 'mesh') : want; if (rest.length) await take(Q, rest, pics);
  const got = list.filter((s) => pics[s[0]]).flatMap((s) => [pics[s[0]], (STEPS.indexOf(s) + 1) + '\u2002' + s[1]]); if (!got.length) return;
  const style = (...a) => { const r = spawnSync('python', [path.join(__dirname, 'workshop_style.py'), ...a], { encoding: 'utf8' }); process.stdout.write((r.stdout || '') + (r.status ? r.stderr : '')); };
  style(path.join(OUT, 'steps.jpg'), '--cols', '3', '--size', '25', ...got); const five = ['mesh', 'normal', 'colour', 'grey', 'done'], y = Math.round(SIZE[1] * 0.19);
  if (five.every((n) => pics[n])) style(path.join(OUT, 'bands.jpg'), '--bands', '0.16', ...five.map((n) => `${pics[n]}@0,${y},${SIZE[0]},${SIZE[1] - y}`));
})();
// made with ❤ by idlebg.com
