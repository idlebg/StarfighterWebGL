// sf_fire.js — fire and smoke, made by us on the graphics card when the game starts (no files): a tiling 3D noise, and an atlas of puffs that
// roll: 4 kinds x 16 moments, every one a small cloud that was marched through and lit from six sides. A sprite of sf_fx.js mixes the six
// pictures by where its light comes from, so smoke shades itself under every sun and beside every blast.
// invented look, view only: Math.random, nothing here knows the simulation.
(function (root) {
  'use strict';
  const SF = root.SF;
  const VS = /* glsl */`uniform vec4 uRect; varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4((uRect.xy + uv * uRect.zw) * 2.0 - 1.0, 0.0, 1.0); }`;

  // the 3D noise, tiling: R round lumps (the cauliflower of smoke), G finer lumps, B and A soft clouds (for bending, for uneven fire)
  const NOISE_FS = /* glsl */`
    precision highp int; varying vec2 vUv; uniform float uZ; uniform int uI;      // uI = 1: a loop the compiler cannot unroll (compiling was ten times the work itself)
    uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
    vec3 h3(ivec3 p, int per, int seed) { p = ((p % per) + per) % per; return vec3(pcg(uvec3(p) + uvec3(uint(seed) * 97u, uint(seed) * 57u, uint(seed))) >> 8u) / 16777216.0; }
    float lump(vec3 x, int per, int seed) {
      vec3 p = x * float(per); ivec3 i = ivec3(floor(p)); vec3 f = p - vec3(i); float d = 4.0;
      for (int c = -uI; c <= uI; c++) for (int b = -uI; b <= uI; b++) for (int a = -uI; a <= uI; a++) { ivec3 o = ivec3(a, b, c); vec3 q = vec3(o) + h3(i + o, per, seed) - f; d = min(d, dot(q, q)); }
      return 1.0 - min(1.0, sqrt(d));
    }
    float soft(vec3 x, int per, int seed) {
      vec3 p = x * float(per); ivec3 i = ivec3(floor(p)); vec3 f = p - vec3(i), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); float r = 0.0;
      for (int k = 0; k < 8 * uI; k++) { ivec3 o = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 w = mix(1.0 - u, u, vec3(o)); r += w.x * w.y * w.z * dot(h3(i + o, per, seed) * 2.0 - 1.0, f - vec3(o)); }
      return r;
    }
    float cloud(vec3 x, int per, int seed) { float r = 0.0, a = 0.62; for (int k = 0; k < 4 * uI; k++) { r += a * soft(x, per << k, seed + k); a *= 0.5; } return clamp(0.5 + r, 0.0, 1.0); }
    float lumps(vec3 x, ivec3 per, int seed, vec3 w) { float r = 0.0; for (int k = 0; k < 3 * uI; k++) r += w[k] * lump(x, per[k], seed + k); return r; }
    void main() {
      vec3 x = vec3(vUv, uZ);
      gl_FragColor = vec4(0.0); for (int k = 0; k < 2 * uI; k++) { float l = lumps(x, k == 0 ? ivec3(4, 8, 16) : ivec3(10, 20, 32), 11 + k * 10, vec3(0.56, 0.29, 0.15)), c = cloud(x, 4 + k, 31 + k * 10); if (k == 0) gl_FragColor.rb = vec2(l, c); else gl_FragColor.ga = vec2(l, c); }
    }`;

  // one puff: the depth under its skin at p (-1..1), moment t; s: where it lies in the noise. The noise is carried outward with the growing
  // puff and turns, faster inside than outside, so the lumps roll. Used by the atlas; the clouds of ULTRA have their own shape
  const PUFF = /* glsl */`
    precision highp sampler3D; uniform sampler3D uN; uniform float uT; uniform vec3 uS;
    vec3 roll(vec3 q) { float a = uT * 1.5 * (1.15 - 0.75 * min(1.0, dot(q, q))), c = cos(a), s = sin(a); q.yz = mat2(c, -s, s, c) * q.yz; return q; }
    float skin(vec3 p, float detail, out float un) {
      float r = mix(0.46, 0.80, sqrt(uT)); vec3 q = roll(p / r), b = q * 0.24 + uS; vec4 w = textureLod(uN, b * 0.8, 1.0); b += (w.bar - 0.5) * 0.11;
      vec4 n = textureLod(uN, b, 0.0); float d = 1.0 - length(q) + (n.r - 0.50) * 1.55; un = n.b;
      if (detail > 0.5) d += (textureLod(uN, b * 2.7 + 0.37, 0.0).r - 0.5) * mix(0.42, 0.75, uT) + (textureLod(uN, b * 5.1 + 0.11, 0.0).g - 0.5) * 0.20;
      return d - uT * uT * 0.55 * (0.4 + 1.2 * n.b);
    }`;
  const PUFF_FS = /* glsl */`
    layout(location = 0) out vec4 oA; layout(location = 1) out vec4 oB; varying vec2 vUv; uniform int uSteps, uLit; ${PUFF}
    float dens(vec3 p, float detail, out float un, out float d) { d = skin(p, detail, un); return smoothstep(0.0, mix(0.10, 0.42, uT), d) * smoothstep(1.0, 0.86, length(p)); }
    float lit(vec3 p, vec3 l) { float t = 0.0, u, d; for (int k = 0; k < uLit; k++) { float s = 0.05 + 0.075 * float(k) + 0.022 * float(k * k); t += dens(p + l * s, k < 2 ? 1.0 : 0.0, u, d) * (0.07 + 0.045 * float(k)); } t *= mix(13.0, 8.0, uT); return max(exp(-t), 0.30 * exp(-0.28 * t)); }
    void main() {
      vec2 xy = vUv * 2.0 - 1.0; float ds = 2.0 / float(uSteps), T = 1.0, sig = mix(26.0, 7.0, sqrt(uT)), H = 0.0, W = 0.0; vec3 a = vec3(0.0), b = vec3(0.0);
      if (dot(xy, xy) < 1.0) for (int i = 0; i < uSteps; i++) {
        vec3 p = vec3(xy, 1.0 - (float(i) + 0.5) * ds); float un, d, k = dens(p, 1.0, un, d); if (k < 0.004) continue;
        float o = 1.0 - exp(-k * sig * ds), w = T * o; T *= 1.0 - o; W += w;
        for (int j = 0; j < 3; j++) { vec3 l = vec3(j == 0, j == 1, j == 2); a += w * l * lit(p, l); b += w * l * lit(p, -l); }
        H += w * clamp(0.18 + d * 0.75 + (un - 0.5) * 1.5, 0.0, 1.0); if (T < 0.01) break;
      }
      if (W < 0.003) { oA = vec4(1.0, 1.0, 1.0, 0.0); oB = vec4(1.0, 1.0, 1.0, 0.0); return; }
      oA = vec4(sqrt(a / W), clamp(1.0 - T, 0.0, 1.0)); oB = vec4(sqrt(b / W), H / W);      // roots: more steps in the dark
    }`;

  // the colours of fire (uniform vec3 uRamp[3]: dark, middle, hot; the world gives them), and how hot a puff is: b its own pattern, h 1 fresh .. 0 cold
  SF.GLSL_FIRE = /* glsl */`
    vec3 fire(float t) { return uRamp[0] * smoothstep(0.06, 0.34, t) * 2.2 + uRamp[1] * smoothstep(0.26, 0.62, t) + uRamp[2] * smoothstep(0.58, 1.02, t); }
    float fireAt(float b, float h) { return b * 1.15 * h - (1.0 - h) * 0.30; }`;

  function quadOf() {
    const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
    return { scene, cam, quad };
  }
  const glTex = (r, t) => r.properties.get(t).__webglTexture;

  // the noise and the atlas. size: pixels of one puff's picture (128 on LOW, 256 else). { noise, a, b, ms }; a: light from +x, +y, +z and cover,
  // b: light from -x, -y, -z and heat (x, y: the picture's own axes, z: towards the eye)
  SF.FIRE = { KINDS: 4, FRAMES: 16, COLS: 8 };
  SF.makeFire = function (renderer, cell, n3) {
    const t0 = performance.now(), q = quadOf(), gl = renderer.getContext(), prev = renderer.getRenderTarget(), ac = renderer.autoClear, S = cell * SF.FIRE.COLS; renderer.autoClear = false;
    const mk = (fs, u, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: VS, fragmentShader: fs, uniforms: Object.assign({ uRect: { value: new THREE.Vector4(0, 0, 1, 1) } }, u), depthTest: false, depthWrite: false, blending: THREE.NoBlending }, extra));
    const rt3 = new THREE.WebGL3DRenderTarget(n3, n3, n3), N = rt3.texture; rt3.depthBuffer = false; N.format = THREE.RGBAFormat; N.type = THREE.UnsignedByteType; N.wrapS = N.wrapT = N.wrapR = THREE.RepeatWrapping; N.minFilter = THREE.LinearMipmapLinearFilter; N.magFilter = THREE.LinearFilter; N.generateMipmaps = false;
    const mn = mk(NOISE_FS, { uZ: { value: 0 }, uI: { value: 1 } }); q.quad.material = mn;
    for (let z = 0; z < n3; z++) { mn.uniforms.uZ.value = (z + 0.5) / n3; renderer.setRenderTarget(rt3, z); renderer.render(q.scene, q.cam); }
    renderer.setRenderTarget(null); renderer.state.bindTexture(gl.TEXTURE_3D, glTex(renderer, N)); gl.generateMipmap(gl.TEXTURE_3D); renderer.state.unbindTexture(); mn.dispose();
    const rt = new THREE.WebGLMultipleRenderTargets(S, S, 2, { depthBuffer: false }), aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    for (const t of rt.texture) { t.type = THREE.UnsignedByteType; t.format = THREE.RGBAFormat; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.anisotropy = aniso; }
    const mp = mk(PUFF_FS, { uN: { value: N }, uT: { value: 0 }, uS: { value: new THREE.Vector3() }, uSteps: { value: 56 }, uLit: { value: 5 } }, { glslVersion: THREE.GLSL3 }); q.quad.material = mp; renderer.setRenderTarget(rt);
    const F = SF.FIRE.FRAMES, C = SF.FIRE.COLS;
    for (let k = 0; k < SF.FIRE.KINDS; k++) for (let f = 0; f < F; f++) {
      const i = k * F + f; mp.uniforms.uRect.value.set((i % C) / C, Math.floor(i / C) / C, 1 / C, 1 / C); mp.uniforms.uT.value = f / (F - 1); mp.uniforms.uS.value.set(0.13 + k * 0.27, 0.61 - k * 0.19, 0.37 + k * 0.41);
      renderer.render(q.scene, q.cam); if (i % 8 === 7) gl.flush();
    }
    renderer.setRenderTarget(null); for (const t of rt.texture) { renderer.state.bindTexture(gl.TEXTURE_2D, glTex(renderer, t)); gl.generateMipmap(gl.TEXTURE_2D); } renderer.state.unbindTexture();
    mp.dispose(); q.quad.geometry.dispose(); renderer.setRenderTarget(prev); renderer.autoClear = ac;
    return { noise: N, a: rt.texture[0], b: rt.texture[1], cell, ms: performance.now() - t0, dispose() { rt3.dispose(); rt.dispose(); } };
  };
})(window);
