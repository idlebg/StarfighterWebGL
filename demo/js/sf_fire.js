// sf_fire.js — fire and smoke, made by us on the graphics card when the game starts (no files): a tiling 3D noise, and an atlas of puffs that
// roll: up to 4 kinds x 32 moments, every one a small cloud that was marched through and lit from six sides. A sprite of sf_fx.js mixes the six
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

  // what each level gets. cell: pixels of one puff's picture, kinds x frames of them in `cols` columns, steps through a puff, looks towards each of its six lights, size of the noise; per: pieces of
  // work a turn (a slice of the noise, a picture). ULTRA: twice as many moments, so a puff rolls instead of melting from one picture into the next. LOW: two kinds and fewer looks, a sixth of the work: each puff is turned and mirrored anyway, and there it is some 60 pixels wide
  const PLAN = SF.FIRE = [{ cell: 128, kinds: 2, frames: 16, cols: 8, steps: 32, lit: 4, noise: 64, per: 3 }, { cell: 256, kinds: 4, frames: 16, cols: 8, steps: 56, lit: 5, noise: 96, per: 4 }, { cell: 256, kinds: 4, frames: 32, cols: 16, steps: 72, lit: 6, noise: 128, per: 8 }];
  // the noise and the atlas of a level, made in small pieces: nobody waits for the two shaders, and the card has time for the game between the pieces (at once they took an old computer 1.2 s of the start).
  // { noise, a, b, cell: the level, plan, step(all): true when everything is there, dispose }; a: light from +x, +y, +z and cover, b: light from -x, -y, -z and heat (x, y: the picture's own axes, z: towards the eye)
  SF.makeFire = function (renderer, level) {
    const P = PLAN[level] || PLAN[1], q = quadOf(), gl = renderer.getContext(), rows = Math.ceil(P.kinds * P.frames / P.cols), n3 = P.noise, work = []; let at = 0, done = false, ms = 0;
    const mk = (fs, u, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: VS, fragmentShader: fs, uniforms: Object.assign({ uRect: { value: new THREE.Vector4(0, 0, 1, 1) } }, u), depthTest: false, depthWrite: false, blending: THREE.NoBlending }, extra));
    const rt3 = new THREE.WebGL3DRenderTarget(n3, n3, n3), N = rt3.texture; rt3.depthBuffer = false; N.format = THREE.RGBAFormat; N.type = THREE.UnsignedByteType; N.wrapS = N.wrapT = N.wrapR = THREE.RepeatWrapping; N.minFilter = THREE.LinearMipmapLinearFilter; N.magFilter = THREE.LinearFilter; N.generateMipmaps = false;
    const rt = new THREE.WebGLMultipleRenderTargets(P.cell * P.cols, P.cell * rows, 2, { depthBuffer: false }), aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    for (const t of rt.texture) { t.type = THREE.UnsignedByteType; t.format = THREE.RGBAFormat; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.anisotropy = aniso; }
    const mn = mk(NOISE_FS, { uZ: { value: 0 }, uI: { value: 1 } }), mp = mk(PUFF_FS, { uN: { value: N }, uT: { value: 0 }, uS: { value: new THREE.Vector3() }, uSteps: { value: P.steps }, uLit: { value: P.lit } }, { glslVersion: THREE.GLSL3 });
    const mips = (kind, t) => { renderer.state.bindTexture(kind, glTex(renderer, t)); gl.generateMipmap(kind); renderer.state.unbindTexture(); }, draw = (m, target, layer) => { q.quad.material = m; renderer.setRenderTarget(target, layer); renderer.render(q.scene, q.cam); };
    for (let z = 0; z < n3; z++) work.push(() => { mn.uniforms.uZ.value = (z + 0.5) / n3; draw(mn, rt3, z); if (z === n3 - 1) mips(gl.TEXTURE_3D, N); });
    for (let k = 0; k < P.kinds; k++) for (let f = 0; f < P.frames; f++) work.push(() => {
      const i = k * P.frames + f, u = mp.uniforms; u.uRect.value.set((i % P.cols) / P.cols, Math.floor(i / P.cols) / rows, 1 / P.cols, 1 / rows); u.uT.value = f / (P.frames - 1); u.uS.value.set(0.13 + k * 0.27, 0.61 - k * 0.19, 0.37 + k * 0.41); draw(mp, rt);
    });
    work.push(() => { for (const t of rt.texture) mips(gl.TEXTURE_2D, t); }); let there = false; for (const m of [mn, mp]) { q.quad.material = m; renderer.compile(q.scene, q.cam); }      // (handed over; asked for when the browser says that they are there)
    const ready = () => there || (there = [mn, mp].every((m) => { const g = renderer.properties.get(m).currentProgram; return !g || !g.isReady || g.isReady(); }));
    return { noise: N, a: rt.texture[0], b: rt.texture[1], cell: level, plan: P, rows, get ms() { return ms; }, get left() { return work.length - at; },
      step(all) {
        if (done) return true; if (!all && !ready()) return false; const t0 = performance.now(), prev = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false;
        for (let n = all ? 1e9 : P.per; n > 0 && at < work.length; n--) { work[at++](); if (all && at % 8 === 0) gl.flush(); }
        renderer.setRenderTarget(prev); renderer.autoClear = ac; ms += performance.now() - t0; if (at < work.length) return false; done = true; work.length = at = 0; mn.dispose(); mp.dispose(); q.quad.geometry.dispose(); return true;
      },
      dispose() { if (!done) { mn.dispose(); mp.dispose(); q.quad.geometry.dispose(); } done = true; work.length = at = 0; rt3.dispose(); rt.dispose(); } };
  };

  // ---- ULTRA: blasts and fires that were let loose --------------------------------------------------------------------------------------
  // After the start, a few steps a picture, the card works out how real gas moves: a small solver (heat that rises and cools, soot, whirls, pressure, a floor) in boxes of one to three million cells.
  // 48 moments of each of seven takes are kept as one picture in three dimensions. A blast of the game plays one of them: turned, mirrored, as large and as fast as it has to be (SF.Gas, below), and is
  // looked at step by step along the eye's ray, so it is a body: it shades itself under the world's sun, glows from inside, and one can fly round it. Until the takes are there the puffs do it.
  const times = (list) => { const r = []; let t = 0; for (const [n, d] of list) for (let i = 0; i < n; i++) { t += d; r.push(t); } return r; }, MOMENTS = 48, BLAST_T = times([[16, 2], [16, 4], [16, 6]]);
  const dice = (s) => { let a = s >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  // where gas is let in, step by step: [x, y, z, radius (cells), heat, soot, push]. A blast: a heart, children that go off round it a little later, jets that shoot out of it
  const blastOf = (N, seed, o) => {
    const R = dice(seed), c = N / 2, L = [{ p: [c, o.y * N, c], v: [0, 0, 0], r: o.r * N, h: 1.05, push: o.push, t: 0, len: o.len }];
    for (let i = 0; i < o.kids; i++) { const a = (i + R() * 0.8) / o.kids * 6.283, e = o.floor ? 0.10 + R() * 1.1 : (R() - 0.5) * 2.6, d = o.out * (0.6 + 0.7 * R()) * N; L.push({ p: [c + Math.cos(a) * Math.cos(e) * d, Math.max(2, o.y * N + Math.sin(e) * d), c + Math.sin(a) * Math.cos(e) * d], v: [0, 0, 0], r: o.r * N * (0.42 + 0.40 * R()), h: 1.05 * (0.85 + 0.2 * R()), push: o.push * (0.7 + 0.6 * R()), t: Math.round(o.wait * (0.2 + R())), len: Math.round(o.len * (0.6 + 0.5 * R())) }); }
    for (let i = 0; i < o.jets; i++) { const a = (i + R()) / o.jets * 6.283, e = o.floor ? 0.25 + R() : (R() - 0.5) * 2.8, u = o.fast * (0.6 + 0.7 * R()), n = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]; L.push({ p: n.map((v, k) => (k === 1 ? o.y * N : c) + v * o.r * N * 0.5), v: n.map((v) => v * u), r: N * (0.020 + 0.016 * R()), h: 1.1, push: 0.6, t: 1 + (R() * 3 | 0), len: 9 + (R() * 9 | 0), slow: 0.93 }); }
    return (s) => L.filter((q) => s >= q.t && s < q.t + q.len).slice(0, 12).map((q) => { const n = s - q.t, k = q.slow ? (1 - Math.pow(q.slow, n)) / (1 - q.slow) : n; return [q.p[0] + q.v[0] * k, q.p[1] + q.v[1] * k, q.p[2] + q.v[2] * k, q.r * (q.slow ? 1 - 0.5 * n / q.len : 1), q.h, 1, q.push]; });
  };
  // a fire that goes on: a few hearths on the ground, each with its own beat
  const hearthOf = (X, seed, o) => { const R = dice(seed), L = []; for (let i = 0; i < o.n; i++) { const a = R() * 6.283, d = Math.sqrt(R()) * o.wide * X; L.push([X / 2 + Math.cos(a) * d, o.y, X / 2 + Math.sin(a) * d, X * 0.070 * (0.6 + 0.8 * R()), R() * 6.283, 0.10 + 0.16 * R(), R() * 6.283]); } return (s) => L.map((q) => { const f = 0.5 + 0.5 * Math.sin(q[4] + s * q[5]) * Math.cos(q[6] + s * q[5] * 0.37), w = X * 0.03; return [q[0] + Math.sin(s * q[5] * 0.7 + q[6]) * w, q[1], q[2] + Math.cos(s * q[5] * 0.6 + q[4]) * w, q[3] * (0.55 + 0.6 * f), o.heat * (0.7 + 0.4 * f), o.soot, o.push * (0.5 + f)]; }); };
  // dust that a blow drives over the ground: twelve lumps run outwards and leave what they have torn up; [.., its way (cells a step), how much it takes the air along]
  const rollOf = (X, seed, o) => { const R = dice(seed), L = []; for (let i = 0; i < 12; i++) { const a = (i + 0.15 + 0.7 * R()) / 12 * 6.283; L.push([Math.cos(a), Math.sin(a), o.fast * (0.72 + 0.56 * R()), X * (0.026 + 0.018 * R()), 0.12 + 0.30 * R()]); } return (s) => (s < 30 ? L.map((q) => { const k = (1 - Math.pow(0.955, s)) / 0.045, v = q[2] * Math.pow(0.955, s), r = X * 0.05 + q[2] * k; return [X / 2 + q[0] * r, 3 + s * 0.10, X / 2 + q[1] * r, q[3] * (1 + s * 0.03), 0, 1, 0.3, q[0] * v, q[4] * v, q[1] * v, 0.75]; }) : []); };
  // water that something throws up: a column in the middle, a crown round it; it is heavy (lift below 0) and falls back
  const geyserOf = (X, seed) => {
    const R = dice(seed), c = X / 2, L = []; for (let i = 0; i < 4; i++) L.push({ a: i * 1.7 + R(), t: i ? 0.10 + 0.10 * R() : 0, v: i ? 3.4 + R() : 5.0, r: X * (i ? 0.034 : 0.052), len: i ? 9 + R() * 6 : 15, d: i ? X * 0.03 : 0 }); for (let i = 0; i < 8; i++) L.push({ a: (i + R()) / 8 * 6.283, t: 0.62 + 0.25 * R(), v: 3.0 + R(), r: X * 0.030, len: 6 + R() * 4, d: X * 0.055 });
    return (s) => L.filter((q) => s < q.len).map((q) => { const up = q.v * (1 - 0.35 * s / q.len) * Math.cos(q.t), out = q.v * Math.sin(q.t); return [c + Math.cos(q.a) * q.d, 3, c + Math.sin(q.a) * q.d, q.r, 1, 1, 0.3, Math.cos(q.a) * out, up, Math.sin(q.a) * out, 0.9]; });
  };
  // n: cells, cols: slices beside each other in the solver's flat pictures; whirl: how much of the small whirls is stirred again, lift, keep: speed that is left after a step, wild: unrest in the hot gas;
  // cool, last: soot that is left; calm: a rim where the air stands still (or the box's own air begins to turn); room: [moment, half width, lowest, highest cell] what is kept of the box: the early
  // moments are small, so they are kept as finely as the late ones. loop: the last moments are blended into the first; rise: how far such a fire climbs from one moment to the next (parts of its height)
  const TAKES = [
    { id: 'heap', n: [128, 128, 128], cols: 16, floor: 1, seed: 0.86, whirl: 0.15, lift: 0.066, keep: 0.985, wild: 0.075, cool: 0.0065, last: 0.999, calm: 0, at: BLAST_T, tile: [96, 96, 96], room: [[0, 18, 0, 24], [3, 30, 0, 35], [6, 35, 0, 44], [12, 39, 0, 52], [18, 41, 0, 62], [24, 44, 0, 73], [30, 49, 0, 84], [36, 56, 0, 97], [42, 61, 0, 107], [47, 63, 0, 112]], from: () => blastOf(128, 77, { y: 0.045, r: 0.075, push: 4.6, len: 8, kids: 9, out: 0.17, wait: 16, floor: 1, jets: 10, fast: 3.4 }) },
    { id: 'burst', n: [128, 128, 128], cols: 16, floor: 0, seed: 0.93, whirl: 0.05, lift: 0.036, keep: 0.985, wild: 0.03, cool: 0.0070, last: 0.998, calm: 0, at: BLAST_T, tile: [96, 96, 96], room: [[0, 18, 34, 73], [3, 29, 20, 87], [6, 35, 14, 92], [12, 38, 12, 96], [18, 41, 14, 106], [24, 43, 18, 118], [30, 45, 19, 128], [36, 48, 21, 128], [42, 52, 21, 128], [47, 54, 21, 128]], from: () => blastOf(128, 63, { y: 0.42, r: 0.075, push: 5.0, len: 9, kids: 11, out: 0.12, wait: 14, jets: 7, fast: 4.2 }) },
    { id: 'dust', n: [128, 40, 128], cols: 16, floor: 1, seed: 0.23, whirl: 0.12, lift: 0, keep: 0.972, wild: 0, cool: 0, last: 0.9975, calm: 0, at: BLAST_T, tile: [96, 24, 96], room: [[0, 24, 0, 16], [5, 42, 0, 22], [10, 54, 0, 28], [16, 62, 0, 34], [24, 64, 0, 40], [47, 64, 0, 40]], from: () => rollOf(128, 19, { fast: 2.5 }) },
    { id: 'column', n: [96, 144, 96], cols: 12, floor: 1, seed: 0.47, whirl: 0, lift: 0.075, keep: 0.990, wild: 0.03, cool: 0.0085, last: 0.9985, calm: 6, at: times([[1, 330], [59, 3]]), loop: 12, rise: 0.032, tile: [64, 96, 64], room: [[0, 48, 0, 144], [47, 48, 0, 144]], from: () => hearthOf(96, 28, { n: 4, wide: 0.045, y: 4, heat: 0.8, soot: 1, push: 0.8 }) },
    { id: 'flame', n: [64, 96, 64], cols: 8, floor: 1, seed: 0.31, whirl: 0.06, lift: 0.110, keep: 0.988, wild: 0.05, cool: 0.0130, last: 0.978, calm: 12, at: times([[1, 160], [59, 2]]), loop: 12, rise: 0.040, tile: [64, 96, 64], room: [[0, 32, 0, 96], [47, 32, 0, 96]], from: () => hearthOf(64, 3, { n: 8, wide: 0.17, y: 2, heat: 1.0, soot: 0.8, push: 0.5 }) },
    { id: 'geyser', n: [96, 128, 96], cols: 12, floor: 1, seed: 0.64, whirl: 0.10, lift: -0.085, keep: 0.990, wild: 0.05, cool: 0, last: 0.988, calm: 0, at: BLAST_T, tile: [64, 96, 64], room: [[0, 14, 0, 24], [5, 28, 0, 66], [10, 38, 0, 98], [16, 46, 0, 120], [22, 48, 0, 128], [47, 48, 0, 128]], from: () => geyserOf(96, 41) },
    { id: 'cap', n: [128, 160, 128], cols: 16, floor: 1, seed: 0.62, whirl: 0.03, lift: 0.090, keep: 0.987, wild: 0.03, cool: 0.0060, last: 0.999, calm: 0, at: BLAST_T, tile: [96, 96, 96], room: [[0, 20, 0, 28], [3, 31, 0, 42], [6, 40, 0, 54], [12, 46, 0, 68], [18, 50, 0, 84], [24, 52, 0, 104], [30, 55, 0, 126], [36, 60, 0, 148], [42, 64, 0, 160], [47, 64, 0, 160]], from: () => blastOf(128, 44, { y: 0.05, r: 0.100, push: 4.6, len: 9, kids: 5, out: 0.10, wait: 8, floor: 1, jets: 6, fast: 2.6 }) },
  ];
  // the room of a moment, as parts of the box: half width, lowest, height
  const roomAt = (T, k) => { const L = T.room; let i = 0; while (i < L.length - 2 && k > L[i + 1][0]) i++; const a = L[i], b = L[i + 1], f = Math.min(1, Math.max(0, (k - a[0]) / (b[0] - a[0]))), m = (j) => a[j] + (b[j] - a[j]) * f; return [m(1), m(2), m(3) - m(2)]; };

  // the solver keeps a box flat: its slices beside and above each other in one picture
  const FLAT_VS = `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const GRID = /* glsl */`
    precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; uniform ivec4 uN;      // cells along x, y, z; w: slices beside each other
    ivec3 cell() { ivec2 p = ivec2(gl_FragCoord.xy); return ivec3(p.x % uN.x, p.y % uN.y, p.x / uN.x + p.y / uN.y * uN.w); }
    ivec2 px(ivec3 c) { return ivec2(c.x + c.z % uN.w * uN.x, c.y + c.z / uN.w * uN.y); }
    vec4 at(sampler2D t, ivec3 c) { return texelFetch(t, px(clamp(c, ivec3(0), uN.xyz - 1)), 0); }
    vec4 look(sampler2D t, vec3 p) { p = clamp(p, vec3(0.5), vec3(uN.xyz) - 0.5); float z = p.z - 0.5, k = floor(z); int a = int(k), b = min(a + 1, uN.z - 1); vec2 s = vec2(textureSize(t, 0)); return mix(textureLod(t, (vec2(a % uN.w * uN.x, a / uN.w * uN.y) + p.xy) / s, 0.0), textureLod(t, (vec2(b % uN.w * uN.x, b / uN.w * uN.y) + p.xy) / s, 0.0), z - k); }
    #define X ivec3(1, 0, 0)
    #define Y ivec3(0, 1, 0)
    #define Z ivec3(0, 0, 1)`;
  const PRESS = `uniform sampler2D uPr; uniform float uFloor; float pr(ivec3 c, float own) { if (c.y < 0 && uFloor > 0.5) return own; if (any(lessThan(c, ivec3(0))) || any(greaterThanEqual(c, uN.xyz))) return 0.0; return texelFetch(uPr, px(c), 0).r; }`;
  const FLOW = {      // U: speed (cells a step), what expands; Q: heat, soot
    // where was this cell's gas a step ago (uDir 1), where will it be (-1)
    carry: `uniform sampler2D uU, uA, uB; uniform float uDir; layout(location = 0) out vec4 oA; layout(location = 1) out vec4 oB; void main() { vec3 q = vec3(cell()) + 0.5 - at(uU, cell()).xyz * uDir; oA = look(uA, q); oB = look(uB, q); }`,
    // what the way there and back has blurred is put back, within what stands round the place it came from (MacCormack); then whirls, lift, cooling, what is let in
    act: `uniform sampler2D uU0, uQ0, uU1, uQ1, uU2, uQ2, uW; uniform sampler3D uNoise; uniform vec4 uS[12], uK[12], uM[12], uP, uP2; uniform float uT, uSeed, uCalm; layout(location = 0) out vec4 oU; layout(location = 1) out vec4 oQ;
      void main() {
        ivec3 c = cell(); vec3 p = vec3(c) + 0.5; vec4 u = at(uU1, c), q = at(uQ1, c), u0 = at(uU0, c); ivec3 b = ivec3(floor(p - u0.xyz - 0.5)); vec4 lo = vec4(1e9), hi = vec4(-1e9), lu = lo, hu = hi;
        for (int i = 0; i < 8; i++) { ivec3 k = b + ivec3(i & 1, (i >> 1) & 1, i >> 2); vec4 a = at(uQ0, k), d = at(uU0, k); lo = min(lo, a); hi = max(hi, a); lu = min(lu, d); hu = max(hu, d); }
        q = clamp(q + 0.5 * (at(uQ0, c) - at(uQ2, c)), lo, hi); u = clamp(u + 0.5 * (u0 - at(uU2, c)), lu, hu);
        vec3 w = at(uW, c).xyz, g = vec3(at(uW, c + X).w - at(uW, c - X).w, at(uW, c + Y).w - at(uW, c - Y).w, at(uW, c + Z).w - at(uW, c - Z).w); u.xyz += uP.x * cross(g / (length(g) + 1e-4), w);
        float T = q.x, S = q.y; u.y += uP.y * T; u.xyz *= uP.z;
        u.xyz += (textureLod(uNoise, p / 96.0 * 1.1 + uSeed + vec3(0.0, uT * -0.006, 0.0), 0.0).bar - 0.5 + (textureLod(uNoise, p / 96.0 * 2.7 - uSeed, 0.0).bra - 0.5) * 0.6) * uP.w * smoothstep(0.02, 0.5, T);
        T -= uP2.x * (0.25 + T * T * 1.6); S *= uP2.y; float grow = 0.0; vec3 ho = textureLod(uNoise, p * 0.034 + uSeed * 5.0, 0.0).rga; float uneven = 0.50 + 0.62 * smoothstep(0.25, 0.75, ho.x * 0.55 + ho.y * 0.45);
        for (int i = 0; i < 12; i++) { if (uK[i].w <= 0.0) continue; vec3 d = p - uS[i].xyz; float r = length(d) / uS[i].w, k = smoothstep(1.0, 0.72, r + (textureLod(uNoise, p * 0.021 + uSeed + float(i) * 0.37, 0.0).r - 0.5) * 1.1); if (k <= 0.0) continue; T = mix(T, max(T, uK[i].x * uneven), k); S = mix(S, max(S, uK[i].y), k); u.xyz += d / (length(d) + 1.0) * k * uK[i].z * 0.15; u.xyz = mix(u.xyz, uM[i].xyz, k * uM[i].w); grow += k * uK[i].z * 0.12; }
        vec3 e = min(p, vec3(uN.xyz) - p); float rim = smoothstep(1.0, 6.0, min(min(e.x, e.z), min(float(uN.y) - p.y, uP2.z > 0.5 ? 9.0 : e.y))); S *= rim; T *= rim;
        if (uCalm > 0.0) { float side = smoothstep(0.0, uCalm, min(e.x, e.z)); u.xz *= mix(0.80, 1.0, side); u.y = u.y < 0.0 ? u.y * mix(0.55, 0.93, side) : u.y * mix(0.90, 1.0, side); if (float(uN.y) - p.y < 10.0) u.y = max(u.y, 0.0); }
        if (uP2.z > 0.5 && c.y == 0) u.y = max(u.y, 0.0); u.xyz *= min(1.0, 6.0 / max(length(u.xyz), 1e-4)); oU = vec4(u.xyz, grow); oQ = vec4(max(T, 0.0), max(S, 0.0), 0.0, 1.0);
      }`,
    whirl: `uniform sampler2D uU; void main() { ivec3 c = cell(); vec3 a = at(uU, c + X).xyz - at(uU, c - X).xyz, b = at(uU, c + Y).xyz - at(uU, c - Y).xyz, d = at(uU, c + Z).xyz - at(uU, c - Z).xyz, w = 0.5 * vec3(b.z - d.y, d.x - a.z, a.y - b.x); gl_FragColor = vec4(w, length(w)); }`,
    div: `uniform sampler2D uU; uniform float uFloor; void main() { ivec3 c = cell(); vec4 m = at(uU, c); gl_FragColor = vec4(0.5 * (at(uU, c + X).x - at(uU, c - X).x + at(uU, c + Z).z - at(uU, c - Z).z + at(uU, c + Y).y - (c.y == 0 ? (uFloor > 0.5 ? -m.y : m.y) : at(uU, c - Y).y)) - m.w, 0.0, 0.0, 1.0); }`,
    press: `uniform sampler2D uD; ${PRESS} void main() { ivec3 c = cell(); float o = texelFetch(uPr, ivec2(gl_FragCoord.xy), 0).r; gl_FragColor = vec4((pr(c + X, o) + pr(c - X, o) + pr(c + Y, o) + pr(c - Y, o) + pr(c + Z, o) + pr(c - Z, o) - texelFetch(uD, ivec2(gl_FragCoord.xy), 0).r) / 6.0, 0.0, 0.0, 1.0); }`,
    free: `uniform sampler2D uU; ${PRESS} void main() { ivec3 c = cell(); float o = texelFetch(uPr, ivec2(gl_FragCoord.xy), 0).r; vec4 u = at(uU, c); u.xyz -= 0.5 * vec3(pr(c + X, o) - pr(c - X, o), pr(c + Y, o) - pr(c - Y, o), pr(c + Z, o) - pr(c - Z, o)); if (uFloor > 0.5 && c.y == 0) u.y = max(u.y, 0.0); gl_FragColor = vec4(u.xyz, 0.0); }`,
    // a slice of a moment, cut to its room, as bytes: the root of the soot, heat. And the same four times as coarse: soot, what glows, the most soot anywhere near (where there is none the eye's ray takes long steps)
    keep: `uniform sampler2D uQ; uniform vec3 uRoom, uTile; uniform ivec3 uAt; uniform float uMix, uRough;
      void main() {
        vec3 t = vec3(ivec3(ivec2(gl_FragCoord.xy) - uAt.xy, uAt.z)) + 0.5, q = t / uTile, size = vec3(2.0 * uRoom.x, uRoom.z, 2.0 * uRoom.x), p = vec3(float(uN.x) * 0.5, uRoom.y, float(uN.z) * 0.5) + (q - vec3(0.5, 0.0, 0.5)) * size, h = size / uTile;
        if (uRough < 0.5) { vec2 s = vec2(0.0); for (int i = 0; i < 8; i++) s += look(uQ, p + (vec3(i & 1, (i >> 1) & 1, i >> 2) - 0.5) * 0.5 * h).yx; s *= 0.125; vec3 e = min(t, uTile - t); s *= smoothstep(0.5, 3.0, min(min(e.x, e.z), uTile.y - t.y)); gl_FragColor = vec4(sqrt(clamp(s.x, 0.0, 1.0)), clamp(s.y / 1.5, 0.0, 1.0), 0.0, uMix); return; }
        float soot = 0.0, glow = 0.0, most = 0.0; for (int i = 0; i < 64; i++) { vec3 o = vec3(i & 3, (i >> 2) & 3, i >> 4) - 1.5; vec2 s = look(uQ, p + o * 0.5 * h).yx; most = max(most, s.x); if (max(abs(o.x), max(abs(o.y), abs(o.z))) < 1.0) { soot += s.x; glow += s.x * s.y; } }
        gl_FragColor = vec4(soot * 0.125, glow * 0.125 / 1.5, clamp(most * 3.0, 0.0, 1.0), uMix);
      }`,
  };
  const MRT = { carry: 1, act: 1 };

  // the takes, worked out in the background. { tex, soft: the two pictures, size: of tex, takes, step(n): n pieces of work, true when all is done; ready: how many takes can be played, dispose }
  SF.makeGas = function (renderer, noise) {
    const gl = renderer.getContext(), W = 384, H = 288, q = quadOf(), half = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }, one = { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }; let D = 0;
    // every take has its shelf: so many moments beside and above each other, layer behind layer
    for (const T of TAKES) { const [a, b, c] = T.tile; T.nx = Math.floor(W / a); T.ny = Math.floor(H / b); T.z0 = D; D += Math.ceil(MOMENTS / (T.nx * T.ny)) * c; T.steps = T.loop ? null : T.at; }
    const box = (w, h, d, f) => { const r = new THREE.WebGL3DRenderTarget(w, h, d), t = r.texture; r.depthBuffer = false; t.format = f; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; return r; }, big = box(W, H, D, THREE.RGFormat), soft = box(W / 4, H / 4, D / 4, THREE.RGBAFormat);
    const u = (names, more) => { const r = { uN: { value: [1, 1, 1, 1] } }; for (const n of names) r[n] = { value: null }; for (const k in more) r[k] = { value: more[k] }; return r; }, V = (n) => Array.from({ length: n }, () => new THREE.Vector4()), sets = { carry: u(['uU', 'uA', 'uB'], { uDir: 1 }), act: u(['uU0', 'uQ0', 'uU1', 'uQ1', 'uU2', 'uQ2', 'uW'], { uNoise: noise, uS: V(12), uK: V(12), uM: V(12), uP: new THREE.Vector4(), uP2: new THREE.Vector4(), uT: 0, uSeed: 0, uCalm: 0 }), whirl: u(['uU']), div: u(['uU'], { uFloor: 0 }), press: u(['uPr', 'uD'], { uFloor: 0 }), free: u(['uU', 'uPr'], { uFloor: 0 }), keep: u(['uQ'], { uRoom: new THREE.Vector3(), uTile: new THREE.Vector3(), uAt: [0, 0, 0], uMix: 1, uRough: 0 }) }, m = {};
    for (const k in FLOW) { m[k] = new THREE.ShaderMaterial(Object.assign({ vertexShader: FLAT_VS, fragmentShader: GRID + '\n' + FLOW[k], uniforms: sets[k], depthTest: false, depthWrite: false, blending: THREE.NoBlending }, MRT[k] ? { glslVersion: THREE.GLSL3 } : {}, k === 'keep' ? { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : {})); q.quad.material = m[k]; renderer.compile(q.scene, q.cam); }
    let there = false, take = 0, step = 0, kept = 0, F = null, done = false, failed = false; const ready = () => there || (there = Object.values(m).every((x) => { const g = renderer.properties.get(x).currentProgram; return !g || !g.isReady || g.isReady(); })), pass = (k, t, layer) => { q.quad.material = m[k]; renderer.setRenderTarget(t, layer); renderer.render(q.scene, q.cam); };
    const two = (w, h) => { const t = new THREE.WebGLMultipleRenderTargets(w, h, 2, half); for (const x of t.texture) { x.type = THREE.HalfFloatType; x.minFilter = x.magFilter = THREE.LinearFilter; x.generateMipmaps = false; } return t; };
    function begin(T) {
      const [x, y, z] = T.n, w = x * T.cols, h = y * Math.ceil(z / T.cols); F = { a: two(w, h), b: two(w, h), c: two(w, h), d: two(w, h), w: new THREE.WebGLRenderTarget(w, h, half), v: [0, 1].map(() => new THREE.WebGLRenderTarget(w, h, half)), e: new THREE.WebGLRenderTarget(w, h, one), p: [0, 1].map(() => new THREE.WebGLRenderTarget(w, h, one)), from: T.from() };
      for (const k in sets) { sets[k].uN.value = [x, y, z, T.cols]; if (sets[k].uFloor) sets[k].uFloor.value = T.floor; } const A = sets.act; A.uP.value.set(T.whirl, T.lift, T.keep, T.wild); A.uP2.value.set(T.cool, T.last, T.floor, 0); A.uSeed.value = T.seed; A.uCalm.value = T.calm; sets.keep.uTile.value.fromArray(T.tile);
      const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(0, 0); for (const t of [F.a, F.c, F.v[0], F.p[0], F.p[1]]) { renderer.setRenderTarget(t); renderer.clear(true, false, false); } renderer.setClearColor(cc, ca); F.U = F.v[0].texture; F.Q = F.a.texture[1]; F.now = F.a; F.next = F.c; step = kept = 0;
    }
    const drop = () => { if (F) for (const t of [F.a, F.b, F.c, F.d, F.w, ...F.v, F.e, ...F.p]) t.dispose(); F = null; };
    function advance(T) {
      const S = F.from(step), s = sets; s.carry.uU.value = F.U; s.carry.uA.value = F.U; s.carry.uB.value = F.Q; s.carry.uDir.value = 1; pass('carry', F.b); s.carry.uA.value = F.b.texture[0]; s.carry.uB.value = F.b.texture[1]; s.carry.uDir.value = -1; pass('carry', F.d); s.whirl.uU.value = F.U; pass('whirl', F.w);
      const a = s.act; a.uU0.value = F.U; a.uQ0.value = F.Q; a.uU1.value = F.b.texture[0]; a.uQ1.value = F.b.texture[1]; a.uU2.value = F.d.texture[0]; a.uQ2.value = F.d.texture[1]; a.uW.value = F.w.texture; a.uT.value = step; for (let i = 0; i < 12; i++) { const g = S[i]; if (g) { a.uS.value[i].set(g[0], g[1], g[2], g[3]); a.uK.value[i].set(g[4], g[5], g[6], 1); a.uM.value[i].set(g[7] || 0, g[8] || 0, g[9] || 0, g[10] || 0); } else a.uK.value[i].w = 0; } pass('act', F.next);
      s.div.uU.value = F.next.texture[0]; pass('div', F.e); s.press.uD.value = F.e.texture; for (let i = 0; i < 26; i++) { s.press.uPr.value = F.p[0].texture; pass('press', F.p[1]); F.p.reverse(); }
      s.free.uU.value = F.next.texture[0]; s.free.uPr.value = F.p[0].texture; pass('free', F.v[1]); F.v.reverse(); F.U = F.v[0].texture; F.Q = F.next.texture[1]; const o = F.now; F.now = F.next; F.next = o; step++;
    }
    // where moment k lies in the big picture (texels)
    const shelf = (T, k) => { const l = Math.floor(k / (T.nx * T.ny)), r = k - l * T.nx * T.ny; return [(r % T.nx) * T.tile[0], Math.floor(r / T.nx) * T.tile[1], T.z0 + l * T.tile[2]]; };
    // a loop: its first twelve moments go to the end of the shelf, and what comes last is laid over them, stronger first
    function store(T) {
      const L = T.loop || 0, k = L ? (kept < L ? MOMENTS - L + kept : kept - L) : kept, over = L && kept >= MOMENTS, at = shelf(T, k), K = sets.keep, R = roomAt(T, k); K.uQ.value = F.Q; K.uRoom.value.fromArray(R); K.uMix.value = over ? 1 - (kept - MOMENTS + 1) / (L + 1) : 1;
      for (const [t, f] of [[big, 1], [soft, 4]]) { K.uRough.value = f > 1 ? 1 : 0; K.uTile.value.fromArray(T.tile).divideScalar(f); t.viewport.set(at[0] / f, at[1] / f, T.tile[0] / f, T.tile[1] / f); for (let z = 0; z < T.tile[2] / f; z++) { K.uAt.value = [at[0] / f, at[1] / f, z]; pass('keep', t, at[2] / f + z); } } kept++;
    }
    return { tex: big.texture, soft: soft.texture, size: [W, H, D], takes: TAKES, shelf, get ready() { return take; }, get failed() { return failed; }, get left() { return TAKES.length - take; },
      step(n, all) {
        if (done) return true; if (!all && !ready()) return false; const prev = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false;
        try {
          for (; n > 0 && take < TAKES.length; n--) { const T = TAKES[take]; if (!F) { if (!take) { while (gl.getError()) { /* what others left */ } } begin(T); } if (step > T.at[kept]) { store(T); if (!take && kept === 1 && gl.getError()) { failed = done = true; break; } if (kept >= T.at.length) { drop(); take++; } } else advance(T); if (all && n % 12 === 0) gl.flush(); }
        } catch (e) { failed = done = true; console.warn(e); }
        renderer.setRenderTarget(prev); renderer.autoClear = ac; if (done || take >= TAKES.length) { done = true; drop(); for (const k in m) m[k].dispose(); q.quad.geometry.dispose(); } return done;
      },
      dispose() { drop(); if (!done) { for (const k in m) m[k].dispose(); q.quad.geometry.dispose(); } done = true; big.dispose(); soft.dispose(); } };
  };

  // ---- one body of gas on the screen: a box round it, and every point of the picture walks through the box. All numbers of a body (uV):
  // 0 its foot in the scene, width of the box; 1 cos and sin of its turn, mirrored -1 | 1, height of the box in widths; 2, 3 the rooms of the two moments round now (1 / width, lowest, 1 / height, all as parts of the
  // box), 2.w how far between them, 3.w seed; 4, 5 where these moments lie in the big picture (texels), 4.w how much the noise eats, 5.w how dense; 6 size of a moment (texels), heat; 7 how far its top leans (widths),
  // from what height it thins out, how far the noise has rolled; 8 colour of the smoke, 0 smoke .. 1 only fire (where there is no air); 9 half width, foot, top, one cell; 10 light of lamps near by, how much soot already veins the fire; 11 where that comes from, grain;
  // 12 a fire that goes on: how far it rises from one moment to the next (height of the box), 1 = it stands on its axis, how bright fire is here (in the dark the eye opens: the same fire would be a white star), 1 = the lamp stands in its middle (dust round a blast)
  const GAS_VS = /* glsl */`
    uniform vec4 uV[13]; uniform float uSoft; uniform vec2 uRes; varying vec3 vPos; flat varying vec4 vFog; flat varying float vPix;
    void main() {
      vec4 B = uV[9], L = uV[7], r = uV[1]; L.x *= r.z; vec3 e = vec3(position.x > 0.0 ? B.x + max(L.x, 0.0) : -B.x + min(L.x, 0.0), position.y > 0.0 ? B.z : B.y, position.z > 0.0 ? B.x + max(L.y, 0.0) : -B.x + min(L.y, 0.0));
      vec3 w = uV[0].xyz + vec3(e.x * r.x + e.z * r.y, e.y, e.z * r.x - e.x * r.y) * uV[0].w, m = uV[0].xyz + vec3(0.0, (B.y + B.z) * 0.5 * uV[0].w, 0.0), to = m - cameraPosition; float dist = length(to);
      vPos = w; vPix = 2.0 * uRes.y / projectionMatrix[1][1]; vFog = uFogOn > 0.5 ? vec4(hazeColor(to / max(dist, 0.01)) * 0.86, hazeAmount(m, dist)) : vec4(0.0); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      if (uSoft < 0.5) { vec4 q = projectionMatrix * viewMatrix * vec4(m, 1.0); gl_Position.z = q.z / max(q.w, 0.01) * gl_Position.w; }      // in the water's mirror there is a depth to hide behind, but none to look at: the whole box stands where its middle is
    }`;
  const THROUGH = /* glsl */`
    vec3 turn(vec3 v) { vec4 r = uV[1]; return vec3((v.x * r.x - v.z * r.y) * r.z, v.y, v.x * r.y + v.z * r.x); }
    // a place of the box (widths, its foot in the middle at 0) in the two moments round now
    void spots(vec3 u, vec3 e, out vec3 a, out vec3 b) {
      float y = u.y / uV[1].w, r = uV[12].x; u.xz -= uV[7].xy * y * y; vec4 A = uV[2], B = uV[3]; a = clamp(vec3(u.x * A.x + 0.5, (y - r * A.w - A.y) * A.z, u.z * A.x + 0.5), e, 1.0 - e); b = clamp(vec3(u.x * B.x + 0.5, (y + r * (1.0 - A.w) - B.y) * B.z, u.z * B.x + 0.5), e, 1.0 - e);
      a = (uV[4].xyz + a * uV[6].xyz) / uGasSize; b = (uV[5].xyz + b * uV[6].xyz) / uGasSize;
    }
    vec3 rough(vec3 u) { vec3 a, b; spots(u, 2.0 / uV[6].xyz, a, b); return mix(textureLod(uGasSoft, a, 0.0).rgb, textureLod(uGasSoft, b, 0.0).rgb, uV[2].w); }
    float thick(vec3 u) { float s = sqrt(rough(u).r), c = uV[4].w * 0.45; return smoothstep(c, c + 0.30, s); }`;
  const GAS_FS = /* glsl */`
    precision highp float; precision highp int; precision highp sampler3D; varying vec3 vPos; flat varying vec4 vFog; flat varying float vPix;
    uniform vec4 uV[13]; uniform sampler3D uGasTex, uGasSoft, uNoise; uniform vec3 uGasSize, uSunCol, uSun1Dir, uAmbUp, uAmbDn, uRamp[3]; uniform sampler2D uDepth, uLightTex; uniform mat4 uInvProj; uniform vec2 uRes; uniform float uSoft, uFull; uniform int uOne;      // uFull: 1, or longer strides when gas fills much of the picture
    ${SF.GLSL_FIRE}
    const float SIG = 58.0;
    ${THROUGH}
    // how dense it is at a place, its heat T, the grain n of the noise there (the take is as fine as its cells; the lumps smaller than that are cut out by the noise that rolls along with it)
    float dens(vec3 u, out float T, out float n) {
      vec4 W = uV[7]; float y = u.y / uV[1].w; vec3 o = vec3(u.x - W.x * y * y, u.y, u.z - W.y * y * y), w = (o - vec3(0.0, W.w, 0.0)) * uV[11].w + uV[3].w, q = textureLod(uNoise, w, 0.0).rgb; n = q.r * 0.6 + textureLod(uNoise, w * 2.7 + (q.b - 0.5) * 0.25, 0.0).g * 0.4;
      vec3 from = o - vec3(0.0, mix(mix(uV[9].y, uV[9].z, 0.42), o.y, uV[12].y), 0.0); u -= from / (length(from) + 1e-4) * (n - 0.42) * uV[9].x * 0.26;
      vec3 a, b; spots(u, 0.5 / uV[6].xyz, a, b); vec2 v = mix(textureLod(uGasTex, a, 0.0).rg, textureLod(uGasTex, b, 0.0).rg, uV[2].w); T = v.y * 1.5; if (W.z < 0.99) v.x *= 1.0 - smoothstep(W.z, 1.0, y);
      T -= (1.0 - smoothstep(0.30, 0.62, q.b * 0.55 + n * 0.45)) * uV[10].w; return v.x < 0.03 ? 0.0 : smoothstep(0.0, 0.30, v.x - (1.0 - n) * uV[4].w);
    }
    void main() {
      vec4 B = uV[9], L4 = uV[7]; float S = uV[0].w; vec3 rw = normalize(vPos - cameraPosition), ro = turn(cameraPosition - uV[0].xyz) / S, rd = turn(rw), L = turn(uSun1Dir), iv = 1.0 / (rd + vec3(lessThan(abs(rd), vec3(1e-5))) * 1e-5), a = (vec3(-B.x + min(L4.x, 0.0), B.y, -B.x + min(L4.y, 0.0)) - ro) * iv, b = (vec3(B.x + max(L4.x, 0.0), B.z, B.x + max(L4.y, 0.0)) - ro) * iv, mn = min(a, b), mx = max(a, b);
      float t0 = max(max(mn.x, mn.y), max(mn.z, 0.0)), t1 = min(mx.x, min(mx.y, mx.z)); if (uSoft > 0.5) { vec2 uv = gl_FragCoord.xy * uRes; vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, texture(uDepth, uv).r * 2.0 - 1.0, 1.0); t1 = min(t1, length(p.xyz / p.w) / S); } if (t1 <= t0) discard;
      float big = B.w / max(t0 * vPix, 1e-6), fine = max(B.w * mix(0.70, 0.32, smoothstep(5.0, 18.0, big)), min(t0 * vPix * 0.7, B.w * 3.0)) * (uSoft > 0.5 ? uFull : 2.5), jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), t = t0 + fine * jit, Tr = 1.0, c = dot(rw, uSun1Dir), ph = 0.55 + 0.65 * pow(max(c, 0.0), 6.0) + 0.25 * (1.0 - c * c), only = uV[8].w; vec3 col = vec3(0.0), lit = vec3(0.0); int lamp = 0;      // lit: the light changes slowly along the way, so it is asked at every second dense place
      for (int i = 0; i < 420 * uOne; i++) {
        if (t > t1 || Tr < 0.012) break; vec3 u = ro + rd * t, r = rough(u); if (r.b < 0.012) { t += max(fine, B.w * 2.2); continue; }      // nothing near: a long step
        float T, n, d = dens(u, T, n) * uV[5].w * smoothstep(1.2, 14.0, t * S), hot = T * uV[6].w * (0.50 + 1.05 * n); d *= mix(1.0, smoothstep(0.04, 0.45, hot), only);      // (nothing hangs in front of the pilot's eyes)
        if (d > 0.004) {
          vec3 em = fire(hot) * uV[12].z;
          if (only < 0.99 && hot < 0.5 && (lamp++ & 1) == 0) {
            float tau = 0.0, s = B.x * 0.030, x, y; vec3 p = u; for (int j = 0; j < 6 * uOne; j++) { p += L * s; tau += (j < 2 ? dens(p, x, y) : thick(p)) * s; s *= 1.6; } tau *= SIG;
            vec3 pw = cameraPosition + rw * (t * S); float land = smoothstep(-4.0, 1.0, pw.y - textureLod(uLightTex, (vec2(-pw.x, pw.z) / 8.0 + 0.5) / 256.0, 0.0).r), h = B.x * 0.15;
            float sun = (0.72 * exp(-tau) + 0.28 * exp(-tau * 0.22)) * land, up = exp(-SIG * B.x * 0.20 * thick(u + vec3(0.0, h, 0.0))), dn = exp(-SIG * B.x * 0.16 * thick(u - vec3(0.0, h, 0.0)));
            vec3 mid = u - vec3(0.0, (B.y + B.z) * 0.5, 0.0); float to = mix(0.35 + 0.65 * smoothstep(-0.6, 0.8, dot(mid, uV[11].xyz) / B.x), 2.6 * exp(-3.2 * length(u.xz) / B.x), uV[12].w);
            lit = uV[8].rgb * (uSunCol * sun * ph + uAmbUp * (0.25 + 0.75 * up) + uAmbDn * (0.2 + 0.6 * dn) + uV[10].rgb * to + r.g * uV[6].w * 5.0 * (uRamp[1] * 0.16 + uRamp[0] * 0.25));      // (the last: its own fire lights it from inside)
          }
          float al = 1.0 - exp(-d * SIG * fine); col += Tr * al * mix(lit, em, smoothstep(0.05, 0.32, hot)); Tr *= 1.0 - al;
        }
        t += fine;
      }
      float al = 1.0 - Tr; if (al < 0.004) discard; gl_FragColor = min(max(vec4(mix(col, vFog.rgb * al, vFog.a), al), 0.0), vec4(vec3(400.0), 1.0));
    }`;
  // the shadow of a body on everything the scene shows: from there one looks towards the sun through the body. uB: the box round all places the shadow can fall on (middle, half size)
  const SHADE_VS = /* glsl */`uniform vec3 uB[2]; uniform float uSoft; void main() { gl_Position = uSoft < 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(uB[0] + position * uB[1], 1.0); }`;
  const SHADE_FS = /* glsl */`
    precision highp float; precision highp int; precision highp sampler3D; uniform vec4 uV[13]; uniform sampler3D uGasSoft; uniform vec3 uGasSize, uSunCol, uSun1Dir, uAmbUp; uniform sampler2D uDepth, uLightTex; uniform mat4 uInvProj; uniform vec2 uRes; uniform int uOne;
    ${THROUGH}
    void main() {
      vec2 uv = gl_FragCoord.xy * uRes; float z = texture(uDepth, uv).r; if (z > 0.99999) discard; vec4 q = uInvProj * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec3 p = transpose(mat3(viewMatrix)) * (q.xyz / q.w), N = normalize(cross(dFdx(p), dFdy(p)) + 1e-9); p += cameraPosition;
      vec4 B = uV[9]; float S = uV[0].w, face = dot(N, uSun1Dir); if (dot(N, p - cameraPosition) > 0.0) face = -face; vec3 ro = turn(p - uV[0].xyz) / S, rd = turn(uSun1Dir), iv = 1.0 / (rd + vec3(lessThan(abs(rd), vec3(1e-5))) * 1e-5), a = (vec3(-B.x, B.y, -B.x) - ro) * iv, b = (vec3(B.x, B.z, B.x) - ro) * iv, mn = min(a, b), mx = max(a, b); float t0 = max(max(mn.x, mn.y), max(mn.z, 0.0)), t1 = min(mx.x, min(mx.y, mx.z)); if (t1 <= t0) discard;
      float land = smoothstep(-4.0, 1.0, p.y - textureLod(uLightTex, (vec2(-p.x, p.z) / 8.0 + 0.5) / 256.0, 0.0).r); if (land < 0.02) discard;
      float dt = (t1 - t0) / 18.0, t = t0 + dt * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), tau = 0.0; for (int i = 0; i < 18 * uOne; i++) { tau += thick(ro + rd * t) * dt; t += dt; }
      float sun = dot(uSunCol, vec3(0.21, 0.72, 0.07)) * max(face, 0.12), air = dot(uAmbUp, vec3(0.21, 0.72, 0.07)) * 1.6, k = (1.0 - exp(-tau * 58.0 * 0.45 * uV[5].w)) * land * sun / (sun + air + 0.01) * (1.0 - uV[8].w); if (k < 0.006) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, min(k, 0.94));
    }`;
  const MOST = 24, TAKE = {}; TAKES.forEach((T, i) => { TAKE[T.id] = i; });
  // the bodies of gas of the game. fx: SF.FX, whose wind, lamps and camera they use
  SF.Gas = class {
    constructor(fx, soft, blend) {
      const gfx = SF.gfx; this.fx = fx; this.list = []; this.shown = []; this.job = SF.makeGas(gfx.renderer, fx.tex.noise.value); const J = this.job;
      this.mat = new THREE.ShaderMaterial(Object.assign({ uniforms: gfx.sharedUniforms(Object.assign({ uV: { value: new Float32Array(52) }, uGasTex: { value: J.tex }, uGasSoft: { value: J.soft }, uGasSize: { value: new THREE.Vector3(...J.size) }, uNoise: fx.tex.noise, uRamp: fx.ramp, uFull: { value: 1 } }, soft)), vertexShader: gfx.GLSL_SKY + GAS_VS, fragmentShader: GAS_FS, side: THREE.BackSide }, blend));
      this.dark = new THREE.ShaderMaterial(Object.assign({ uniforms: gfx.sharedUniforms(Object.assign({ uV: { value: new Float32Array(52) }, uB: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uGasSoft: { value: J.soft }, uGasSize: { value: new THREE.Vector3(...J.size) } }, soft)), vertexShader: SHADE_VS, fragmentShader: SHADE_FS, side: THREE.BackSide }, blend, { depthTest: false }));
      const box = this.box = new THREE.BoxGeometry(2, 2, 2); this.pool = []; for (let i = 0; i < MOST; i++) { const m = new THREE.Mesh(box, this.mat), v = m.userData.v = new Float32Array(52); m.name = 'gas'; m.frustumCulled = false; m.visible = false; m.renderOrder = 5; m.onBeforeRender = () => { this.mat.uniforms.uV.value = v; this.mat.uniformsNeedUpdate = true; }; fx.fxScene.add(m); this.pool.push(m);
        const q = m.userData.shade = new THREE.Mesh(box, this.dark), at = q.userData.b = [new THREE.Vector3(), new THREE.Vector3()]; q.name = 'gas shade'; q.frustumCulled = false; q.visible = false; q.renderOrder = 2.9; q.onBeforeRender = () => { const u = this.dark.uniforms; u.uV.value = v; u.uB.value = at; this.dark.uniformsNeedUpdate = true; }; fx.fxScene.add(q); }
      gfx.renderer.compile(fx.fxScene, SF.app && SF.app.persp ? SF.app.persp : new THREE.PerspectiveCamera());
    }
    dispose() { for (const m of this.pool) this.fx.fxScene.remove(m, m.userData.shade); this.box.dispose(); this.mat.dispose(); this.dark.dispose(); this.job.dispose(); this.list.length = 0; }
    clear() { this.list.length = 0; for (const m of this.pool) m.visible = m.userData.shade.visible = false; }
    // a few steps of the solver; all: everything at once (a scripted picture)
    work(all) { const J = this.job, ms = SF.gfx.timer ? SF.gfx.timer.ms : 0; if (J.left < 1 || J.failed) return; this._turn = (this._turn || 0) + 1; if (all || ms < 20 || this._turn % 3 === 0) J.step(all ? 1e9 : Math.max(1, Math.min(4, Math.floor((14 - ms) / 1.6))), all); }      // (a step takes about 1.4 ms of an RTX 4090: as many as the picture leaves room for, on a slow card one in every third)
    has(id) { if (this.job.failed || TAKE[id] >= this.job.ready) return false; if (!this._met) { const g = SF.gfx.renderer.properties.get(this.mat).currentProgram; if (g && g.isReady && !g.isReady()) return false; this._met = true; } return true; }
    // o: { take, x, y, z (its foot; a burst in the air: its middle), size (width of the box), tau (seconds: how fast it plays), v: its way, smoke: colour, heat, only (0 smoke .. 1 only fire), hold: seconds the smoke stays, wind 0..1, key: a fire that goes on, until it is taken away }
    add(o) {
      if (!this.has(o.take) || this.list.length >= MOST * 2 || this.fx.indoors(o.x, o.y, o.z)) return null; const T = TAKES[TAKE[o.take]];
      const g = Object.assign({ T, age: 0, yaw: Math.random() * 6.283, mir: Math.random() < 0.5 ? -1 : 1, seed: Math.random() * 7, v: [0, 0, 0], heat: 1, only: 0, hold: 3, wind: 1, k: 1, d: 0 }, o); g.v = g.v.slice(); if (T.loop) { g.age = Math.random() * 9; g.k = 0.02; g.keep = 0.3; } this.list.push(g); return g;
    }
    update(dt) {
      const W = this.fx.wind; let k = 0; for (const g of this.list) {
        g.age += dt; if (g.T.loop) { if ((g.keep -= dt) > 0) g.k = Math.min(1, g.k + dt * 1.4); else g.k -= dt * 1.1; if (g.k > 0) this.list[k++] = g; else g.gone = true; continue; }      // (whoever lit it says every picture that it still burns: keep)
        const f = Math.exp(-1.6 * dt); for (let i = 0; i < 3; i++) g.v[i] *= f; const w = Math.min(1, g.age / 2.5) * g.wind * 0.75; g.x += (g.v[0] + W[0] * w) * dt; g.y += g.v[1] * dt; g.z += (g.v[2] + W[1] * w) * dt; if (g.age < this.life(g)) this.list[k++] = g;
      } this.list.length = k;
    }
    // the fire plays at its own speed; when it has burnt out (step 125) the rest slows down more and more
    life(g) { return 1.25 * g.tau + g.hold; }
    step(g) { const r = 100 / g.tau, t = g.age * r; return t < 125 ? t : 125 + 67 * (1 - Math.exp(-(t - 125) * 0.35 / 67)); }
    // fills the numbers of everything that is seen, the farthest first
    prepare(cx, cy, cz, wx, wz) {
      const out = this.shown, cam = SF.app && SF.app.persp && SF.app.persp.matrixWorld.elements, U = SF.gfx.U, J = this.job, up = U.uAmbUp ? U.uAmbUp.value : null, bright = (up ? 0.42 + 0.58 * Math.min(1, (0.30 * up.x + 0.59 * up.y + 0.11 * up.z) / 0.20) : 1) * (this.fx.calm() ? 0.6 : 1); out.length = 0;
      for (const g of this.list) {
        const X = wx(g.x), Z = wz(g.z), c = g.y + g.size * (g.T.floor ? 0.3 : 0), dx = X - cx, dy = c - cy, dz = Z - cz, d = Math.hypot(dx, dy, dz), R = g.size * 0.8; if (d - R > 1500 || (cam && -(dx * cam[8] + dy * cam[9] + dz * cam[10]) < -R)) continue; g.X = X; g.Z = Z; g.d = d; out.push(g);
      }
      { let full = 0; const e5 = cam ? SF.app.persp.projectionMatrix.elements[5] : 1.5; for (const g of out) { const r = Math.min(1, g.size * 0.36 * e5 / Math.max(g.d, 1)); full += r * r; } this.mat.uniforms.uFull.value = 1 + 0.8 * Math.min(1, Math.max(0, (full - 0.06) / 0.9)); }      // (how much of the picture's height each one takes, squared)
      out.sort((a, b) => b.d - a.d); if (out.length > MOST) out.splice(0, out.length - MOST);
      for (let i = 0; i < MOST; i++) {
        const m = this.pool[i], g = out[i]; m.visible = !!g; m.userData.shade.visible = false; if (!g) continue; g.mesh = m; const v = m.userData.v, T = g.T, vH = T.n[1] / T.n[0] * (g.flat || 1), S = g.size; let a, b, f, eat = g.eat || 0.55, dense = g.k * (g.full || 1), vein = 0.10;
        if (T.loop) { const s = (g.age * g.rate) % MOMENTS; a = Math.floor(s); b = (a + 1) % MOMENTS; f = s - a; }
        else { const s = this.step(g), L = T.at; vein = 0.42 * Math.min(1, Math.max(0, (s - 12) / 70)); a = 0; while (a < MOMENTS - 2 && s >= L[a + 1]) a++; b = a + 1; f = Math.min(1, Math.max(0, (s - L[a]) / (L[b] - L[a]))); const u = Math.max(0, (g.age - 1.25 * g.tau) / g.hold); eat += 0.42 * u * u; dense *= 1 - u * u * u; }
        const ra = roomAt(T, a), rb = roomAt(T, b), N = T.n, ha = ra[0] / N[0], hb = rb[0] / N[0], A = J.shelf(T, a), C = J.shelf(T, b), foot = T.floor ? 0 : -0.42 * vH, half = ha + (hb - ha) * f, cs = Math.cos(g.yaw), sn = Math.sin(g.yaw), way = this.fx.wind, blow = T.loop ? g.lean || 0.35 : Math.min(0.5, g.age * 0.10) * g.wind, lx = way[0] * blow / 2, lz = way[1] * blow / 2;
        v[0] = g.X; v[1] = g.y + foot * S; v[2] = g.Z; v[3] = S; v[4] = cs; v[5] = sn; v[6] = g.mir; v[7] = vH; v[8] = 0.5 / ha; v[9] = ra[1] / N[1]; v[10] = N[1] / ra[2]; v[11] = f; v[12] = 0.5 / hb; v[13] = rb[1] / N[1]; v[14] = N[1] / rb[2]; v[15] = g.seed; v[16] = A[0]; v[17] = A[1]; v[18] = A[2]; v[19] = eat; v[20] = C[0]; v[21] = C[1]; v[22] = C[2]; v[23] = dense;
        v[24] = T.tile[0]; v[25] = T.tile[1]; v[26] = T.tile[2]; v[27] = g.heat; v[28] = (lx * cs - lz * sn) * g.mir; v[29] = lx * sn + lz * cs; v[30] = T.loop ? 0.60 : 2; v[31] = T.loop ? g.age * g.rate * T.rise * vH : 0.05 * Math.sqrt(g.age); v[48] = T.loop ? T.rise : 0; v[49] = T.loop ? 1 : 0; v[50] = bright; v[51] = g.T.id === 'dust' ? 1 : 0; v[32] = g.smoke[0]; v[33] = g.smoke[1]; v[34] = g.smoke[2]; v[35] = g.only;
        v[36] = Math.max(ha, hb); v[37] = Math.min(ra[1], rb[1]) / N[1] * vH; v[38] = Math.max(ra[1] + ra[2], rb[1] + rb[2]) / N[1] * vH; v[39] = 2 * half / T.tile[0]; v[43] = vein; v[47] = 0.75 / Math.max(0.12, half);
        // where its shadow can fall: the box itself, and the same box moved away from the sun as far as the ground lies below its top
        const sun = U.uSun1Dir.value, sh = m.userData.shade, tall = (v[38] - v[37]) * S + 14, far = Math.min(260, tall / Math.max(0.10, sun.y)), hw = Math.max(ha, hb) * S * 1.05 + (Math.abs(lx) + Math.abs(lz)) * S * 0.5, y0 = v[1] + v[37] * S, y1 = v[1] + v[38] * S, x1 = -sun.x * far, z1 = -sun.z * far; sh.visible = g.only < 0.5 && dense > 0.05 && sun.y > 0.05 && g.d < 900 && y1 - y0 > 1;
        if (sh.visible) { const [M, E] = sh.userData.b; M.set(g.X + x1 / 2, (y0 - sun.y * far + y1) / 2, g.Z + z1 / 2); E.set(hw + Math.abs(x1) / 2, (y1 - y0 + sun.y * far) / 2, hw + Math.abs(z1) / 2); }
        // lamps near by: their light and where it comes from (the flash of its own fire counts little, that glows by itself)
        let r = 0, G = 0, B = 0, X = 0, Y = 0, Z = 0, w = 0; const P = U.uLightsPosRad ? U.uLightsPosRad.value : null, C4 = P && U.uLightsColor.value, my = v[1] + (v[37] + v[38]) * 0.5 * S; for (let j = 0; P && j < U.uLightCount.value; j++) { const o = j * 4, x = P[o] - g.X, y = P[o + 1] - my, z = P[o + 2] - g.Z, l = Math.sqrt(x * x + y * y + z * z), q = 1 - l * l / (P[o + 3] * P[o + 3]); if (q <= 0) continue; const e = q * q * C4[o + 3] * (g.heat > 0 ? Math.min(1, l / (half * S * 1.4)) : 1); r += C4[o] * e; G += C4[o + 1] * e; B += C4[o + 2] * e; X += x / (l + 0.01) * e; Y += y / (l + 0.01) * e; Z += z / (l + 0.01) * e; w += e; }
        g.my = my; g.wide = half * S; g.high = (v[38] - v[37]) * 0.5 * S; g.R = Math.sqrt(g.wide * g.high); g.solid = Math.min(1, dense * 1.4) * (T.loop ? 0.8 : 1); const n = w ? 1 / Math.max(1e-4, Math.hypot(X, Y, Z)) : 0; X *= n; Y *= n; Z *= n; v[40] = r; v[41] = G; v[42] = B; v[44] = (X * cs - Z * sn) * g.mir; v[45] = Y; v[46] = X * sn + Z * cs;
      }
      return out;
    }
  };
  SF.Gas.on = true;      // (false: ULTRA keeps its puffs)
})(window);
