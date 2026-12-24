// sf_plants.js — what grows: trees, bushes, ferns and stranger things, built by code from branches and cards of leaves (run "everything finer").
//   atlas     16 tiles of twigs, drawn leaf by leaf on the graphics card at the first map: colour x coverage (premultiplied, so no dark rims in the
//             smaller levels) and normal, thickness, both with all their levels
//   species   a skeleton grows from a seed (trunk, boughs, twigs), cards of leaves sit on its twigs. From one skeleton come: level 0 (branches and
//             bent cards), level 1 (a trunk and fewer, larger cards), a coarse opaque body for the shadow maps, and the far picture:
//             16 views each (8 sides x 2 heights) in one atlas, lit like the plant itself
//   FLORA     which species a world has, how high, how dense, where (sf_scatter.js places them)
// Heights are units (1 = 2 m). They stay under 3 units, because nothing of this can be hit. The same bytes every time: seeds only. invented.
(function (root) {
  'use strict';
  const SF = root.SF, V3 = (x, y, z) => new THREE.Vector3(x, y, z);

  // ---- 1. the atlas of twigs. A tile is a list of leaves: x, y = foot (0..1, foot of the twig = 0.5, 0), a = direction (0 = up, clockwise),
  // l = length, w = half width as a share of it, k = kind of shape, c = colour (sRGB), t = light that comes through, n = tilt
  const TILE = { BROAD: 0, SMALL: 1, OAK: 2, DENSE: 3, SPRAY: 4, TUFT: 5, SCALE: 6, FERN: 7, BARE: 8, FROST: 9, REED: 10, FLOWER: 11, CORAL: 12, STALK: 13, GOO: 14, BARK: 15 };
  const LEAF = 0, LOBED = 1, BLADE = 2, STEM = 3, DISC = 4, SPIKE = 5, LUMP = 6, BARK = 7;
  function tiles() {
    const out = [];      // [tile, x, y, a, l, w, kind, r, g, b, t, nx, ny]
    for (let tile = 0; tile < 16; tile++) {
      const R = SF.ag.mulberry32(700 + tile * 31), q = (s) => (R() - 0.5) * 2 * s, L = [];
      const put = (x, y, a, l, w, k, c, t, v) => { const m = 1 + q(v === undefined ? 0.16 : v), h = q(0.05); L.push([tile, x, y, a, l, w, k, c[0] * m * (1 + h), c[1] * m, c[2] * m * (1 - h), t, q(0.45), q(0.45)]); };
      // a line of stem pieces from (x, y), bent a little; returns points along it
      const stem = (x, y, a, l, r, c, bend, n) => { const P = [[x, y, a]]; n = n || 6; for (let i = 0; i < n; i++) { const s = l / n; put(x, y, a, s * 1.12, r * (1 - 0.7 * i / n) / s, STEM, c, 0, 0.08); x += Math.sin(a) * s; y += Math.cos(a) * s; a += bend / n + q(0.05); P.push([x, y, a]); } return P; };
      const at = (P, t) => { const f = t * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)), k = f - i, A = P[i], B = P[i + 1]; return [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k]; };
      const WOOD = [0.27, 0.21, 0.15];
      // a leafy twig: side twigs left and right, leaves along them. m: side twigs, e: leaves on each, len: length of a leaf
      const leafy = (m, e, len, wid, kind, dark, light, spread, reach, t) => {
        const S = stem(0.5, 0.0, q(0.06), 0.80, 0.010, WOOD, q(0.25)), back = [], front = [];
        for (let i = 0; i < m; i++) { const f = 0.10 + 0.86 * (i + 0.5) / m, p = at(S, f), sd = i % 2 ? 1 : -1, a = p[2] + sd * (spread * (1.15 - 0.55 * f) + q(0.12)), l = reach * (1.0 - 0.45 * f) * (0.85 + 0.3 * R()), B = stem(p[0], p[1], a, l, 0.005, WOOD, sd * -0.25 + q(0.15), 4);
          for (let j = 0; j < e; j++) { const g = 0.18 + 0.86 * j / (e - 1), b = at(B, Math.min(1, g)), s2 = j % 2 ? 1 : -1, end = j === e - 1; (R() < 0.45 ? back : front).push([b[0], b[1], b[2] + (end ? q(0.2) : s2 * (0.75 + q(0.25))), len * (0.78 + 0.44 * R()) * (1 - 0.15 * f)]); } }
        for (let j = 0; j < 5; j++) { const p = at(S, 0.72 + 0.07 * j); front.push([p[0], p[1], p[2] + (j % 2 ? 1 : -1) * (0.7 - 0.13 * j) + q(0.15), len * (0.9 + 0.3 * R())]); }
        for (const b of back) put(b[0], b[1], b[2], b[3], wid, kind, dark, t); for (const b of front.sort(() => R() - 0.5)) { const k = R(); put(b[0], b[1], b[2], b[3], wid, kind, light.map((v, i) => v + (dark[i] - v) * k * 0.7), t); }
      };
      if (tile === TILE.BROAD) leafy(11, 7, 0.155, 0.34, LEAF, [0.20, 0.29, 0.10], [0.39, 0.50, 0.19], 1.05, 0.40, 1);
      if (tile === TILE.SMALL) leafy(13, 8, 0.095, 0.40, LEAF, [0.27, 0.35, 0.12], [0.50, 0.57, 0.23], 1.0, 0.42, 1);
      if (tile === TILE.OAK) leafy(9, 6, 0.185, 0.30, LOBED, [0.17, 0.25, 0.09], [0.36, 0.43, 0.17], 1.05, 0.38, 0.8);
      if (tile === TILE.DENSE) { leafy(17, 9, 0.085, 0.36, LEAF, [0.15, 0.24, 0.09], [0.33, 0.45, 0.17], 1.15, 0.45, 0.8); }
      if (tile === TILE.SPRAY) {      // spruce: a flat fan, needles on both sides of every twig
        const D = [0.095, 0.155, 0.085], H = [0.24, 0.34, 0.16], S = stem(0.5, 0, 0, 0.90, 0.010, WOOD, q(0.1), 8), needles = (P, len, nl) => { const m = Math.round(len * 95); for (let i = 0; i < m; i++) { const f = (i + 0.5) / m, p = at(P, f), k = nl * (1 - 0.35 * f) * (0.85 + 0.3 * R()), v = R(); for (const s of [-1, 1]) put(p[0], p[1], p[2] + s * (0.95 + q(0.18)), k, 0.085, BLADE, H.map((h, j) => D[j] + (h - D[j]) * (0.25 + 0.75 * v * f)), 0.35, 0.1); } };
        for (let i = 0; i < 22; i++) { const f = 0.06 + 0.92 * i / 22, p = at(S, f), s = i % 2 ? 1 : -1, l = (0.46 * (1 - f) + 0.07) * (0.88 + 0.24 * R()); needles(stem(p[0], p[1], p[2] + s * (1.02 - 0.25 * f), l, 0.005, WOOD, -s * 0.35, 4), l, 0.052); } needles(S, 0.9, 0.055);
      }
      if (tile === TILE.TUFT) {       // pine: brushes of long needles
        const D = [0.13, 0.20, 0.08], H = [0.34, 0.43, 0.19], S = stem(0.5, 0, 0, 0.62, 0.014, WOOD, q(0.2), 5), brush = (x, y, a, l, m) => { for (let i = 0; i < m; i++) { const v = R(); put(x, y, a + q(1.25) * (0.3 + 0.7 * R()), l * (0.7 + 0.4 * R()), 0.022, BLADE, H.map((h, j) => D[j] + (h - D[j]) * v), 0.4, 0.1); } };
        for (let i = 0; i < 7; i++) { const p = at(S, 0.25 + 0.12 * i), s = i % 2 ? 1 : -1, B = stem(p[0], p[1], p[2] + s * (1.0 - 0.09 * i), 0.24 * (1 - i * 0.07), 0.008, WOOD, -s * 0.4, 3), e = B[B.length - 1]; brush(e[0], e[1], e[2], 0.25, 46); } const e = S[S.length - 1]; brush(e[0], e[1], 0, 0.30, 64);
      }
      if (tile === TILE.SCALE) {      // juniper, heath: fine scaly twigs that stand up
        const D = [0.16, 0.21, 0.13], H = [0.40, 0.45, 0.27]; for (let i = 0; i < 30; i++) { const f = i / 30, a = q(0.75), S = stem(0.5 + a * 0.16, 0.02 + 0.32 * R(), a * 0.8, 0.28 + 0.36 * R(), 0.005, WOOD, -a * 0.4, 5); for (let j = 0; j < 34; j++) { const g = 0.12 + 0.9 * j / 34, p = at(S, Math.min(1, g)), v = R(); put(p[0], p[1], p[2] + (j % 2 ? 1 : -1) * (0.55 + q(0.2)), 0.045 * (1.1 - 0.5 * g), 0.20, LEAF, H.map((h, k) => D[k] + (h - D[k]) * v * (0.4 + 0.6 * f)), 0.4, 0.1); } }
      }
      if (tile === TILE.FERN) { const S = stem(0.5, 0, 0, 0.95, 0.008, [0.25, 0.30, 0.12], q(0.25), 9), n = 24; for (let i = 0; i < n; i++) { const f = 0.07 + 0.91 * i / n, p = at(S, f), l = 0.40 * Math.sin(Math.PI * Math.pow(0.14 + 0.86 * f, 0.60)) + 0.02; for (const s of [-1, 1]) { const a = p[2] + s * (1.24 - 0.50 * f), m = Math.max(3, Math.round(l * 46)), B = stem(p[0], p[1], a, l, 0.0025, [0.25, 0.32, 0.12], -s * 0.30, 4); for (let j = 0; j < m; j++) { const g = (j + 0.6) / m, b = at(B, Math.min(1, g)), v = 0.72 + 0.28 * R(); for (const u of [-1, 1]) put(b[0], b[1], b[2] + u * (1.05 - 0.3 * g), 0.036 * (1.12 - 0.75 * g), 0.30, LEAF, [0.31 * v, 0.46 * v, 0.16 * v], 0.9, 0.08); } } } }
      if (tile === TILE.BARE || tile === TILE.FROST) {
        const fr = tile === TILE.FROST, C = fr ? [0.48, 0.47, 0.47] : [0.30, 0.25, 0.20], grow = (x, y, a, l, r, d) => { const S = stem(x, y, a, l, r, C, q(0.5), 5); if (fr) for (let i = 0; i < l * 110; i++) { const p = at(S, R()); put(p[0], p[1], p[2] + q(2.2), 0.016 + 0.022 * R(), 0.16, SPIKE, [0.80, 0.86, 0.93], 0.7, 0.06); } if (d > 0) for (let i = 0; i < 5; i++) { const p = at(S, 0.22 + 0.16 * i + q(0.05)), s = i % 2 ? 1 : -1; grow(p[0], p[1], p[2] + s * (0.62 + q(0.22)), l * (0.56 - 0.05 * i), r * 0.55, d - 1); } };
        grow(0.5, 0, 0, 0.62, 0.013, 2);
      }
      if (tile === TILE.REED) for (let i = 0; i < 46; i++) { const x = 0.5 + q(0.30), a = (x - 0.5) * 0.9 + q(0.16), l = 0.45 + 0.52 * R(), v = R(); put(x, 0, a, l, 0.017, BLADE, [0.30 + 0.20 * v, 0.38 + 0.12 * v, 0.15 + 0.08 * v], 0.8, 0.1); if (i % 6 === 0) put(x + Math.sin(a) * l * 0.86, Math.cos(a) * l * 0.86, a, 0.10, 0.10, LEAF, [0.31, 0.21, 0.12], 0); }
      if (tile === TILE.FLOWER) { const C = [[0.93, 0.91, 0.85], [0.92, 0.78, 0.22], [0.66, 0.50, 0.78]]; for (let i = 0; i < 34; i++) { const x = 0.5 + q(0.34), a = (x - 0.5) * 0.7 + q(0.14), l = 0.30 + 0.55 * R(); put(x, 0, a, l, 0.008, BLADE, [0.33, 0.42, 0.17], 0.8); const u = x + Math.sin(a) * l * 0.95, w = Math.cos(a) * l * 0.95; for (let k = 0; k < 5; k++) put(u, w, k * 1.2566 + a, 0.034, 0.42, LEAF, C[i % 3], 0.9, 0.05); put(u, w - 0.008, 0, 0.018, 0.5, DISC, [0.80, 0.62, 0.15], 0); } for (let i = 0; i < 30; i++) { const x = 0.5 + q(0.32); put(x, 0, q(0.6), 0.16 + 0.16 * R(), 0.05, BLADE, [0.27, 0.38, 0.14], 0.8); } }
      if (tile === TILE.CORAL) { const grow = (x, y, a, l, r, d) => { const v = d / 4, C = [0.62 - 0.26 * v, 0.54 - 0.32 * v, 0.20 - 0.06 * v], S = stem(x, y, a, l, r, C, q(0.35), 4), e = S[S.length - 1]; if (d > 0) for (const s of [-1, 0, 1]) { if (!s && R() < 0.4) continue; grow(e[0], e[1], e[2] + s * (0.48 + q(0.14)), l * 0.70, r * 0.74, d - 1); } else put(e[0], e[1] - 0.012, e[2], 0.032, 0.62, DISC, [0.80, 0.82, 0.32], 0.8); }; for (const s of [-1, 0, 1]) grow(0.5 + s * 0.04, 0, s * 0.30, 0.215, 0.020, 4); }
      if (tile === TILE.STALK) for (let i = 0; i < 9; i++) { const x = 0.5 + q(0.16), a = (x - 0.5) * 1.5 + q(0.13), l = 0.4 + 0.42 * R(), S = stem(x, 0, a, l, 0.013, [0.33, 0.19, 0.16], q(0.5), 6); for (let j = 0; j < 7; j++) { const p = at(S, 0.3 + 0.1 * j); put(p[0], p[1], p[2] + (j % 2 ? 1 : -1) * 1.2, 0.06 * (1 - j * 0.07), 0.14, SPIKE, [0.45, 0.32, 0.18], 0.3); } const e = S[S.length - 1]; for (let j = 0; j < 7; j++) put(e[0], e[1], e[2] + (j - 3) * 0.42, 0.075, 0.34, LEAF, [0.72, 0.60, 0.16], 0.9); put(e[0], e[1] - 0.02, e[2], 0.055, 0.52, DISC, [0.60, 0.13, 0.07], 0.4); }
      if (tile === TILE.GOO) for (let i = 0; i < 12; i++) { const x = 0.5 + q(0.20), a = (x - 0.5) * 1.1 + q(0.15), l = 0.30 + 0.46 * R(), v = R(), S = stem(x, 0, a, l, 0.016, [0.05, 0.26, 0.13], q(0.7), 6), e = S[S.length - 1]; put(e[0] - Math.sin(e[2]) * 0.05, e[1] - Math.cos(e[2]) * 0.05, e[2], 0.15 + 0.08 * v, 0.42, DISC, v < 0.3 ? [0.62, 0.08, 0.05] : [0.10 + 0.14 * v, 0.52, 0.24], 0.7); }
      if (tile === TILE.BARK) put(0.5, -0.02, 0, 1.04, 0.52, BARK, [0.36, 0.29, 0.22], 0, 0);
      for (const e of L) out.push(e);
    }
    return out;
  }
  const ATLAS_VS = /* glsl */`attribute vec2 aP, aL; attribute vec4 aC, aN; varying vec2 vL; varying vec4 vC, vN; void main() { vL = aL; vC = aC; vN = aN; gl_Position = vec4(aP * 2.0 - 1.0, 0.0, 1.0); }`;
  const ATLAS_FS = /* glsl */`
    layout(location = 1) out highp vec4 outN;
    varying vec2 vL; varying vec4 vC, vN;      // vL: along 0..1, across -1..1 (the widest place); vC: colour, light through; vN: tilt, direction
    void main() {
      float u = vL.x, v = vL.y, k = floor(vN.w + 0.5), w = 1.0, a, shade = 1.0, fold = 0.0, thru = vC.a; vec2 across = vec2(cos(vN.z), -sin(vN.z)), al = vec2(sin(vN.z), cos(vN.z)); vec3 c = vC.rgb;
      if (k < 1.5) {
        w = 2.05 * pow(u, 0.62) * pow(max(1.0 - u, 0.0), 0.85); if (k > 0.5) w = 1.65 * pow(u, 0.75) * pow(max(1.0 - u, 0.0), 0.5) * (0.72 + 0.28 * cos(u * 25.0));
        float e = abs(v) / max(w, 1e-3), rib = smoothstep(0.16, 0.0, abs(v)); shade = (0.80 + 0.28 * u) * (1.0 - 0.22 * rib) * (0.93 + 0.07 * cos((u * 8.0 - abs(v) * 1.8) * 6.28)); fold = sign(v) * 0.40 * (1.0 - rib) + v * 0.25; c = mix(c, c * vec3(1.25, 1.12, 0.8), smoothstep(0.75, 1.0, e) * 0.5); thru *= 1.0 - 0.45 * rib;
      } else if (k < 2.5) { w = pow(max(1.0 - u, 0.0), 0.6) * min(1.0, 0.55 + u * 4.0); shade = 0.72 + 0.40 * u; fold = v * 0.5; }
      else if (k < 3.5) { w = 1.0; fold = v * 0.95; shade = 0.80 + 0.3 * (0.5 - 0.5 * v * v); }
      else if (k < 4.5) { float y = u * 2.0 - 1.0; w = sqrt(max(0.0, 1.0 - y * y)); fold = v * 0.9; shade = 0.72 + 0.45 * u; al *= y * 1.5; }
      else if (k < 5.5) { w = 1.0 - u; fold = sign(v) * 0.6; }
      else if (k > 6.5) { w = 1.0; float x = v * 9.0 + 0.9 * sin(u * 11.0 + v * 3.0) + 0.5 * sin(u * 29.0 - v * 7.0), id = floor(x), y = u * 7.0 + 3.7 * fract(id * 0.618), f1 = abs(fract(x) - 0.5) * 2.0, f2 = abs(fract(y + 0.25 * sin(x * 5.0)) - 0.5) * 2.0, cr = max(smoothstep(0.55, 0.98, f1), smoothstep(0.80, 0.99, f2)), g = sin(u * 170.0 + 6.0 * sin(x * 2.0)) * 0.5 + 0.5; shade = (0.70 + 0.45 * fract(id * 0.37 + floor(y) * 0.71)) * mix(1.0, 0.36, cr) * (0.90 + 0.14 * g); fold = (fract(x) - 0.5) * 1.5 * smoothstep(0.35, 0.9, f1); }
      float d = (w - abs(v)) / max(fwidth(v), 1e-4); a = clamp(d + 0.5, 0.0, 1.0) * step(0.0, u) * step(u, 1.0); if (k > 6.5) a = 1.0; if (a <= 0.0) discard;
      vec2 n = clamp(vN.xy + across * fold + (k > 3.5 && k < 4.5 ? al : vec2(0.0)), -0.95, 0.95);
      gl_FragColor = vec4(c * shade, 1.0) * a; outN = vec4(n * 0.5 + 0.5, thru, 1.0) * a;
    }`;
  function makeAtlas(renderer) {
    const L = tiles(), n = L.length, P = new Float32Array(n * 8), U = new Float32Array(n * 8), C = new Float32Array(n * 16), N = new Float32Array(n * 16), I = new Uint32Array(n * 6);
    L.forEach((e, i) => {
      const [tile, x, y, a, l, w, k, r, g, b, t, nx, ny] = e, ox = tile % 4, oy = Math.floor(tile / 4), s = Math.sin(a), c = Math.cos(a), hw = l * w * 1.08;
      [[-0.02, -1], [-0.02, 1], [1.02, 1], [1.02, -1]].forEach(([u, v], j) => { const q = i * 4 + j, X = x + s * l * u + c * hw * v, Y = y + c * l * u - s * hw * v; P[q * 2] = (ox + 0.025 + 0.95 * X) / 4; P[q * 2 + 1] = (oy + 0.012 + 0.96 * Y) / 4; U[q * 2] = u; U[q * 2 + 1] = v * 1.08; C.set([Math.max(0, Math.min(1, r)), Math.max(0, Math.min(1, g)), Math.max(0, Math.min(1, b)), t], q * 4); N.set([nx, ny, a, k], q * 4); });
      I.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    });
    const G = new THREE.BufferGeometry(), set = (k, A, m) => G.setAttribute(k, new THREE.BufferAttribute(A, m)); set('aP', P, 2); set('aL', U, 2); set('aC', C, 4); set('aN', N, 4); set('position', new Float32Array(n * 12), 3); G.setIndex(new THREE.BufferAttribute(I, 1));
    const S = 2048, rt = new THREE.WebGLMultipleRenderTargets(S, S, 2, { depthBuffer: false }), an = Math.min(4, renderer.capabilities.getMaxAnisotropy()); rt.texture.forEach((t) => { t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = an; });
    const m = new THREE.ShaderMaterial({ vertexShader: ATLAS_VS, fragmentShader: ATLAS_FS, depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    const mesh = new THREE.Mesh(G, m), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), prev = renderer.getRenderTarget(), cc = new THREE.Color(), ca = renderer.getClearAlpha(); renderer.getClearColor(cc); mesh.frustumCulled = false; sc.add(mesh);
    renderer.setClearColor(0, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(prev); renderer.setClearColor(cc, ca); G.dispose(); m.dispose(); return rt;
  }

  // ---- 2. skeletons. A species returns { bark: [ax, ay, az, ra, bx, by, bz, rb], cards: [px, py, pz, dx, dy, dz, length, width, tile, turn, droop, clump x, y, z] }
  // in units. opt: wide = its width is stretched by this, fine = more and smaller twigs (the big trees of the maps)
  const TAU = Math.PI * 2, GOLD = 2.399963;
  function skeleton(kind, seed, h, opt) {
    const R = SF.ag.mulberry32(seed), q = (s) => (R() - 0.5) * 2 * s, bark = [], cards = [], up = V3(0, 1, 0), wide = (opt && opt.wide) || 1, fine = (opt && opt.fine) || 1, low = -0.12 - h * 0.02;
    // a bent bough: returns the points along it
    const bough = (p, d, l, r0, r1, n, rise, wild) => { const P = [p.clone()]; d = d.clone().normalize(); for (let i = 0; i < n; i++) { const a = P[i], b = a.clone().addScaledVector(d, l / n); bark.push([a.x, a.y, a.z, r0 + (r1 - r0) * i / n, b.x, b.y, b.z, r0 + (r1 - r0) * (i + 1) / n]); P.push(b); d.x += q(wild); d.z += q(wild); d.y += rise / n + q(wild * 0.5); d.normalize(); } return P; };
    // a bough that ends at a given place, bent upward on its way
    const reach = (a, b, r0, r1, arch) => { const m = a.clone().lerp(b, 0.55); m.y -= a.distanceTo(b) * arch; m.x += q(0.05) * h; m.z += q(0.05) * h; let c = a; for (let i = 1; i <= 4; i++) { const t = i / 4, e = a.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(m, 2 * t * (1 - t)).addScaledVector(b, t * t), f = (i - 1) / 4; bark.push([c.x, c.y, c.z, r0 + (r1 - r0) * f, e.x, e.y, e.z, r0 + (r1 - r0) * t]); c = e; } };
    const at = (P, t) => { const f = Math.min(0.9999, Math.max(0, t)) * (P.length - 1), i = Math.floor(f); return P[i].clone().lerp(P[i + 1], f - i); }, dirAt = (P, t) => { const i = Math.min(P.length - 2, Math.floor(t * (P.length - 1))); return P[i + 1].clone().sub(P[i]).normalize(); };
    const side = (d, a, open) => { const x = V3(1, 0, 0).cross(d); if (x.lengthSq() < 0.05) x.set(0, 0, 1).cross(d); x.normalize(); const z = d.clone().cross(x); return d.clone().multiplyScalar(Math.cos(open)).addScaledVector(x, Math.sin(open) * Math.cos(a)).addScaledVector(z, Math.sin(open) * Math.sin(a)); };
    const card = (p, d, l, w, tile, c, droop, turn) => cards.push([p.x, p.y, p.z, d.x, d.y, d.z, l, w, tile, turn === undefined ? R() * TAU : turn, droop === undefined ? 1 : droop, c ? c.x : 1e9, c ? c.y : 0, c ? c.z : 0]);
    const trunk = (o) => { const T = bough(V3(0, low, 0), V3(q(0.08), 1, q(0.08)), h * o.trunk - low, h * o.r, h * o.r * (o.end || 0.4), 7, 0.1, o.wild || 0.06); bark.push([0, low, 0, h * o.r * 1.75, 0, h * 0.035, 0, h * o.r * 1.02]); return T; };
    // a tree whose foliage hangs in clumps at the ends of its boughs, as real crowns do: light on their tops, dark gaps between them.
    // mid, rx, ry: the crown's middle and half axes (shares of h); n clumps of size clump with m twigs each; flat: how flat a clump is; under: how far down the crown closes
    const crown = (o) => {
      const T = trunk(o), n = Math.round(o.n * Math.pow(fine, 0.62)), m = Math.round(o.m * Math.pow(fine, 0.38)), k = Math.pow(fine, -0.40), turn = R() * TAU, top = T[T.length - 1].y;
      for (let i = 0; i < n; i++) {
        const v = 1 - (1 - (o.under === undefined ? -0.55 : o.under)) * (i + 0.5) / n, r = Math.sqrt(Math.max(0, 1 - v * v)), a = turn + i * GOLD, deep = i % 6 === 5 ? 0.42 : 0.74 + 0.14 * R(), C = V3(Math.cos(a) * r * deep * o.rx * h, (o.mid + v * deep * o.ry) * h, Math.sin(a) * r * deep * o.rx * h), out = V3(C.x, 0, C.z).length();
        const ty = Math.max(o.from * h, Math.min(top * 0.98, C.y - out * 0.75 - h * 0.03)), p = at(T, (ty - low) / (top - low)); reach(p, C, h * o.r * (0.44 - 0.16 * v) * k, h * 0.0035, o.arch === undefined ? 0.10 : o.arch); if (o.limbs && i % o.limbs === 0) for (let j = 2; j <= 4; j++) bark[bark.length - j][8] = 1;      // limbs: every so many-th bough stays when only thick wood is drawn: a bare trunk below a crown that begins above it lets it float
        const rc = o.clump * h * k * (0.80 + 0.42 * R()), side2 = V3(C.x, 0, C.z).normalize(), t0 = R() * TAU;
        for (let j = 0; j < m; j++) {
          const y = 1 - (1 + (o.belly === undefined ? 0.45 : o.belly)) * (j + 0.5) / m, w = Math.sqrt(Math.max(0, 1 - y * y)), b = t0 + j * GOLD, d = V3(Math.cos(b) * w, y * (o.flat || 1), Math.sin(b) * w).addScaledVector(side2, 0.38 * (out > 0 ? 1 : 0)).addScaledVector(up, o.sun || 0); d.normalize();
          card(C.clone().addScaledVector(d, rc * 0.22 * R()).addScaledVector(V3(Math.cos(b) * w, y * (o.flat || 1) * 0.6, Math.sin(b) * w), rc * 0.34), d, rc * o.card * (0.80 + 0.42 * R()), rc * o.card * (o.cw || 0.92), o.tile[(i + j) % o.tile.length], C, o.droop);
        }
      }
    };
    // a bush: stems from the ground that lean out, covered with twigs
    const bush = (o) => { for (let i = 0; i < o.n; i++) { const a = i / o.n * TAU + q(0.5), lean = o.lean * (0.25 + 0.95 * R()), l = h * (0.62 + 0.38 * R()) * (1.1 - lean * 0.18), S = bough(V3(Math.cos(a) * h * 0.05, -0.06, Math.sin(a) * h * 0.05), V3(Math.cos(a) * lean, 1, Math.sin(a) * lean), l, h * o.r, h * 0.006, 5, 0.05, 0.13); for (let j = 0; j < o.twigs; j++) { const f = o.low + (1.02 - o.low) * (j + 0.5) / o.twigs, d = side(dirAt(S, Math.min(0.99, f)), R() * TAU, o.open * (1.1 - 0.6 * f)).addScaledVector(up, 0.2).normalize(); card(at(S, f), d, h * o.card * (0.75 + 0.5 * R()), h * o.card * (o.cw || 0.95), o.tile[(i + j) % o.tile.length]); } } };
    const FR = seed % 2 ? TILE.FROST : TILE.BARE;
    const K = {
      oak: () => crown({ trunk: 0.52, r: 0.032, from: 0.28, mid: 0.66, rx: 0.42, ry: 0.32, n: 13, m: 11, clump: 0.165, card: 1.30, flat: 0.72, tile: [TILE.OAK, TILE.OAK, TILE.BROAD], wild: 0.10, under: -0.45 }),
      maple: () => crown({ trunk: 0.62, r: 0.025, from: 0.24, mid: 0.60, rx: 0.30, ry: 0.38, n: 15, m: 10, clump: 0.150, card: 1.28, flat: 0.85, tile: [TILE.BROAD], under: -0.7 }),
      birch: () => crown({ trunk: 0.86, r: 0.016, end: 0.25, from: 0.22, mid: 0.60, rx: 0.21, ry: 0.40, n: 17, m: 8, clump: 0.120, card: 1.45, flat: 0.9, tile: [TILE.SMALL], sun: -0.30, droop: 2.4, under: -0.8, arch: -0.05 }),
      pine: () => crown({ trunk: 0.80, r: 0.024, from: 0.44, mid: 0.79, rx: 0.36, ry: 0.20, n: 12, m: 13, clump: 0.150, card: 1.02, cw: 1, flat: 0.42, belly: 0.05, sun: 0.55, tile: [TILE.TUFT], wild: 0.12, under: -0.75, arch: 0.16 }),
      dragon: () => crown({ limbs: 2, trunk: 0.66, r: 0.050, end: 0.7, from: 0.40, mid: 0.80, rx: 0.40, ry: 0.15, n: 13, m: 15, clump: 0.150, card: 1.00, cw: 0.9, flat: 0.45, belly: 0.0, sun: 0.7, tile: [TILE.TUFT], wild: 0.10, under: -0.35, arch: 0.18 }),
      spruce: () => { const W = Math.round(15 * Math.sqrt(fine)), T = bough(V3(0, low, 0), up, h * 0.97 - low, h * 0.018, h * 0.003, 6, 0, 0.02); for (let i = 0; i < W; i++) { const t = i / (W - 1), y = 0.09 + 0.87 * t, l = h * (0.235 * Math.pow(1 - t, 0.85) + 0.03), n = Math.max(4, Math.round((9 - 4 * t) * Math.pow(fine, 0.30))); for (let j = 0; j < n; j++) { const a = j / n * TAU + i * 1.1 + q(0.2), k = l * (0.78 + 0.35 * R()), p = at(T, y + q(0.012)), d = V3(Math.cos(a), 0.10 - 0.50 * (1 - t), Math.sin(a)).normalize(); card(p, d, k * 1.12, k * 0.86, TILE.SPRAY, null, 1.6, 0); } } for (let j = 0; j < 4; j++) card(V3(0, h * 0.88, 0), V3(q(0.2), 1, q(0.2)).normalize(), h * 0.13, h * 0.09, TILE.SPRAY); },
      palm: () => { let p = V3(0, low, 0), d = V3(0.10, 1, 0.03).normalize(); for (let i = 0; i < 10; i++) { const e = p.clone().addScaledVector(d, h * 0.082 - low * 0.1), r = h * (0.021 - 0.0008 * i) * (i ? 1 : 1.5); bark.push([p.x, p.y, p.z, r * 1.14, e.x, e.y, e.z, r * 0.92]); p = e; d.x += -0.014; d.normalize(); } const n = 24; for (let i = 0; i < n; i++) { const a = i * GOLD, t = i / n, l = 0.95 - 1.15 * t; card(p, V3(Math.cos(a), l, Math.sin(a)).normalize(), h * (0.245 + 0.02 * R()), h * 0.088, TILE.FERN, null, 4.6 - 1.2 * t, 0); } },
      juniper: () => { bough(V3(0, -0.1, 0), up, h * 0.7, h * 0.03, h * 0.01, 4, 0, 0.05); for (let i = 0; i < 70; i++) { const t = Math.pow(R(), 0.8), y = 0.04 + 0.80 * t, r = (0.21 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.22 + 0.80 * t)), 0.7) + 0.02) * h * (0.6 + 0.5 * R()), a = R() * TAU; card(V3(Math.cos(a) * r * 0.55, y * h * 0.86, Math.sin(a) * r * 0.55), V3(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55).normalize(), h * 0.24, h * 0.17, TILE.SCALE); } },
      hazel: () => bush({ n: 9, lean: 0.62, r: 0.018, twigs: 11, low: 0.20, card: 0.36, open: 1.0, tile: [TILE.BROAD, TILE.BROAD, TILE.SMALL] }),
      box: () => bush({ n: 10, lean: 0.78, r: 0.018, twigs: 10, low: 0.12, card: 0.42, open: 1.1, tile: [TILE.DENSE] }),
      thorn: () => bush({ n: 9, lean: 0.75, r: 0.018, twigs: 10, low: 0.15, card: 0.40, open: 1.0, tile: [TILE.SMALL, TILE.DENSE, TILE.BARE] }),
      sage: () => { for (let i = 0; i < 34; i++) { const a = R() * TAU, r = Math.sqrt(R()) * h * 0.85, l = 0.35 + 0.9 * r / h; card(V3(Math.cos(a) * r * 0.55, -0.02, Math.sin(a) * r * 0.55), V3(Math.cos(a) * l, 1, Math.sin(a) * l).normalize(), h * (0.75 + 0.45 * R()), h * 0.80, TILE.SCALE); } },
      fern: () => { for (let i = 0; i < 15; i++) { const a = i * GOLD + q(0.2), l = 0.55 + 0.75 * R(); card(V3(Math.cos(a) * h * 0.05, -0.02, Math.sin(a) * h * 0.05), V3(Math.cos(a) * l, 0.85, Math.sin(a) * l).normalize(), h * (1.15 + 0.4 * R()), h * 0.62, TILE.FERN, null, 3, 0); } },
      reed: () => { for (let i = 0; i < 9; i++) { const a = R() * TAU, r = Math.sqrt(R()) * h * 0.45; card(V3(Math.cos(a) * r, -0.03, Math.sin(a) * r), V3(q(0.12), 1, q(0.12)).normalize(), h, h * 0.75, TILE.REED); } },
      flower: () => { for (let i = 0; i < 8; i++) { const a = R() * TAU, r = Math.sqrt(R()) * h * 1.1; card(V3(Math.cos(a) * r, -0.03, Math.sin(a) * r), V3(q(0.2), 1, q(0.2)).normalize(), h, h * 0.9, TILE.FLOWER); } },
      dead: () => { const T = trunk({ trunk: 0.90, r: 0.028, end: 0.22, wild: 0.12 }), n = Math.round(11 * Math.pow(fine, 0.6)); let a = R() * TAU; for (let i = 0; i < n; i++) { const t = 0.26 + 0.70 * i / n, p = at(T, t); a += GOLD; const B = bough(p, V3(Math.cos(a), 0.55 + 0.4 * R(), Math.sin(a)), h * (0.42 * (1.1 - t)), h * 0.012, h * 0.0025, 4, 0.5, 0.2), m = Math.round(4 * Math.pow(fine, 0.4)); for (let j = 0; j < m; j++) card(at(B, 0.35 + 0.64 * j / m), side(dirAt(B, 0.4 + 0.5 * j / m), R() * TAU, 0.6), h * 0.22 * Math.pow(fine, -0.3), h * 0.19 * Math.pow(fine, -0.3), FR); } card(T[T.length - 1], up, h * 0.18, h * 0.15, FR); },
      frost: () => { for (let i = 0; i < 20; i++) { const a = R() * TAU, l = 0.3 + 0.8 * R(); card(V3(Math.cos(a) * h * 0.12, -0.04, Math.sin(a) * h * 0.12), V3(Math.cos(a) * l, 1, Math.sin(a) * l).normalize(), h * (0.8 + 0.4 * R()), h * 0.72, TILE.FROST); } },
      coral: () => { for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI + q(0.2), l = 0.35 * R(); card(V3(q(h * 0.10), -0.05, q(h * 0.10)), V3(Math.cos(a * 2) * l, 1, Math.sin(a * 2) * l).normalize(), h * (0.85 + 0.35 * R()), h * 1.05, TILE.CORAL, null, 0, a); } },
      stalk: () => { for (let i = 0; i < 9; i++) { const a = R() * TAU, r = Math.sqrt(R()) * h * 0.30; card(V3(Math.cos(a) * r, -0.05, Math.sin(a) * r), V3(q(0.25), 1, q(0.25)).normalize(), h * (0.8 + 0.3 * R()), h * 0.72, TILE.STALK); } },
      goo: () => { for (let i = 0; i < 9; i++) { const a = R() * TAU, r = Math.sqrt(R()) * h * 0.28; card(V3(Math.cos(a) * r, -0.05, Math.sin(a) * r), V3(q(0.3), 1, q(0.3)).normalize(), h * (0.75 + 0.4 * R()), h * 0.85, TILE.GOO); } },
    };
    K[kind]();
    if (wide !== 1) { for (const b of bark) { b[0] *= wide; b[2] *= wide; b[4] *= wide; b[6] *= wide; } for (const c of cards) { c[0] *= wide; c[2] *= wide; if (c[11] < 1e8) { c[11] *= wide; c[13] *= wide; } if (kind === 'spruce') { c[6] *= Math.hypot(c[3] * wide, c[4], c[5] * wide); c[7] *= 0.5 + 0.5 * wide; const l = Math.hypot(c[3] * wide, c[4], c[5] * wide); c[3] *= wide / l; c[4] /= l; c[5] *= wide / l; } } }
    return { bark, cards };
  }

  // ---- 3. from a skeleton to triangles. level 0: everything; 1: thick wood only, every third card but larger; 2: the body for shadows (opaque)
  // aP: x = how free the place is (0 deep inside .. 1), y = phase of its flutter, z = how far it bends in the wind (0 at the foot), w = 1 for leaves
  const up1 = V3(0, 1, 0);
  function pack(P, N, U, X, I, top, rad) { return { P: new Float32Array(P), N: new Float32Array(N), U: new Float32Array(U), X: new Float32Array(X), I: P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I), top, rad, mid: top * 0.52 }; }
  function mesh(sk, level) {
    const P = [], N = [], U = [], X = [], I = [], a = V3(), b = V3(), t = V3(), s = V3(), n = V3(), c = V3(), o = V3(), e2 = V3(); let top = 0.01, rad = 0.01;
    for (const k of sk.cards) { const y = k[1] + k[4] * k[6] * 0.7; top = Math.max(top, y); rad = Math.max(rad, Math.hypot(k[0] + k[3] * k[6] * 0.7, k[2] + k[5] * k[6] * 0.7)); } let lo = top; for (const k of sk.cards) lo = Math.min(lo, k[1]); lo = Math.max(0, lo); const mid = V3(0, (lo + top) * 0.5, 0), hy = Math.max((top - lo) * 0.55, top * 0.2);
    const free = (p) => { const x = p.x / rad, y = (p.y - mid.y) / hy, z = p.z / rad; return Math.min(1, Math.sqrt(x * x + y * y + z * z)); };
    const vert = (p, nn, u, v, w, ph, shade) => { P.push(p.x, p.y, p.z); N.push(nn.x, nn.y, nn.z); U.push(u, v); const y = Math.max(0, p.y) / top; X.push(w ? (0.20 + 0.80 * free(p)) * (shade === undefined ? 0.75 + 0.25 * Math.max(0, Math.min(1, y * 1.3)) : shade) : 0.60, ph, Math.pow(y, 1.4) + (w ? 0.12 : 0), w); return P.length / 3 - 1; };
    const uv = (tile, u, v) => [(tile % 4 + 0.025 + 0.95 * u) / 4, (Math.floor(tile / 4) + 0.012 + 0.96 * v) / 4];
    let thick = 0; for (const k of sk.bark) thick = Math.max(thick, k[7]);
    for (const k of sk.bark) {
      if (level && !(level === 1 && k[8]) && k[3] < thick * (level > 1 ? 0.45 : 0.34)) continue; a.set(k[0], k[1], k[2]); b.set(k[4], k[5], k[6]); t.copy(b).sub(a).normalize(); s.set(t.y, -t.x, 0); if (s.lengthSq() < 0.01) s.set(1, 0, 0); s.normalize(); o.copy(t).cross(s); const m = level > 1 ? 3 : level ? 4 : k[3] > thick * 0.4 ? 8 : 4, i0 = P.length / 3;
      for (let j = 0; j <= m; j++) { const q = j / m * TAU, x = Math.cos(q), y = Math.sin(q); n.copy(s).multiplyScalar(x).addScaledVector(o, y); for (const [pt, r, v] of [[a, k[3], 0], [b, k[7], 1]]) { c.copy(pt).addScaledVector(n, r); const g = uv(TILE.BARK, 0.06 + 0.88 * j / m, 0.1 + 0.8 * v); vert(c, n, g[0], g[1], 0, 0); } }
      for (let j = 0; j < m; j++) { const q = i0 + j * 2; I.push(q, q + 1, q + 3, q, q + 3, q + 2); }
    }
    const step = level === 1 ? (sk.cards.length > 60 ? 3 : 2) : level === 2 ? (sk.cards.length > 260 ? 3 : sk.cards.length > 70 ? 2 : 1) : 1, big = level === 1 ? (step === 3 ? 1.55 : 1.32) : level === 2 ? 1 + (step - 1) * 0.25 : 1;
    sk.cards.forEach((k, i) => {
      if (i % step) return; const d = V3(k[3], k[4], k[5]), l = k[6] * big, w = k[7] * big * 0.5, ph = (i * 0.618) % 1, clump = k[11] < 1e8, dr = 0.07 * k[10]; a.set(k[0], k[1], k[2]); if (big > 1 && level === 1) a.addScaledVector(d, -k[6] * 0.25);
      s.set(d.z, 0, -d.x); if (s.lengthSq() < 0.02) s.set(1, 0, 0); s.normalize(); o.copy(d).cross(s); const cs = Math.cos(k[9]), sn = Math.sin(k[9]), x = s.clone().multiplyScalar(cs).addScaledVector(o, sn), z = x.clone().cross(d);
      if (level === 2) {      // three leaves of light and shade for each card
        for (let j = 0; j < 3; j++) { const f = 0.22 + 0.28 * j, y = (j - 1) * 0.42, A = a.clone().addScaledVector(d, l * (f - 0.18)).addScaledVector(x, w * (y - 0.42)), B = a.clone().addScaledVector(d, l * (f - 0.10)).addScaledVector(x, w * (y + 0.46)), D = a.clone().addScaledVector(d, l * (f + 0.36)).addScaledVector(x, w * y); for (const p of [A, B, D]) { const g = Math.max(0, p.clone().sub(a).dot(d) / l); p.y -= l * dr * g * g; } const v = [A, B, D].map((p) => vert(p, up1, 0, 0, 1, 0)); I.push(v[0], v[1], v[2]); } return;
      }
      // the light comes from the shape of the clump and of the whole crown, not from the card; its lower side lies in its own shade
      const g = k[10] > 2 ? (level ? 2 : 4) : level ? 1 : 2, i0 = P.length / 3; if (clump) e2.set(k[11], k[12], k[13]);
      for (let j = 0; j <= g; j++) for (const v of [-1, 1]) { const f = j / g; c.copy(a).addScaledVector(d, l * f).addScaledVector(x, w * v).addScaledVector(z, k[10] > 2 ? 0 : l * (k[8] === TILE.TUFT ? 0.05 : 0.14) * f * f); c.y -= l * dr * f * f; n.copy(c).sub(mid); n.y *= rad / hy; n.normalize(); let sh; if (clump) { o.copy(c).sub(e2).normalize(); sh = 0.52 + 0.48 * Math.max(0, Math.min(1, 0.55 + 0.75 * o.y)); n.multiplyScalar(0.55).addScaledVector(o, 0.75); } n.addScaledVector(z, n.dot(z) < 0 ? -0.30 : 0.30).addScaledVector(up1, 0.12).normalize(); const e = uv(k[8], 0.5 + 0.5 * v, f); vert(c, n, e[0], e[1], 1, ph, sh); }
      for (let j = 0; j < g; j++) { const q = i0 + j * 2; I.push(q, q + 1, q + 3, q, q + 3, q + 2); }
    });
    return pack(P, N, U, X, I, top, rad * 1.12);
  }
  // a stone: a ball cut by planes; its light has the facets with their edges a little worn. flat: height against width. It sinks into the ground by a quarter
  function stone(seed, detail, flat, cuts) {
    const R = SF.ag.mulberry32(seed), S = new THREE.IcosahedronGeometry(1, detail).getAttribute('position').array, C = [], P = [], N = [], U = [], X = [], I = [], id = new Map(), n = cuts || 14, turn = R() * TAU; let top = 0.01, rad = 0.01;
    for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n + (R() - 0.5) * 0.35, w = Math.sqrt(Math.max(0, 1 - y * y)), a = turn + i * GOLD + (R() - 0.5) * 0.9; C.push([Math.cos(a) * w, y, Math.sin(a) * w, 0.46 + 0.52 * R()]); }
    for (let i = 0; i < S.length; i += 3) {
      const k = Math.round(S[i] * 500) + ',' + Math.round(S[i + 1] * 500) + ',' + Math.round(S[i + 2] * 500); let v = id.get(k);
      if (v === undefined) {
        const l = Math.hypot(S[i], S[i + 1], S[i + 2]), d = [S[i] / l, S[i + 1] / l, S[i + 2] / l], rs = C.map((c) => c[3] / Math.max(0.16, c[0] * d[0] + c[1] * d[1] + c[2] * d[2])), m = Math.min(1.18, ...rs), nn = V3(d[0], d[1], d[2]).multiplyScalar(m >= 1.18 ? 1 : 0.03); C.forEach((c, j) => nn.addScaledVector(V3(c[0], c[1], c[2]), Math.exp(-(rs[j] - m) * 34)));
        nn.y /= flat; nn.normalize(); const y = d[1] * m * flat + flat * 0.30; v = P.length / 3; id.set(k, v); P.push(d[0] * m, y, d[2] * m); N.push(nn.x, nn.y, nn.z); U.push(d[0], d[2]); X.push(Math.max(0.25, Math.min(1, 0.45 + y / flat * 0.6)), 0, 0, 0); top = Math.max(top, y); rad = Math.max(rad, Math.hypot(d[0], d[2]) * m);
      }
      I.push(v);
    }
    return pack(P, N, U, X, I, top, rad);
  }

  // small machines that stand on Darkworld's deck: boxes and tubes, each corner with its own light (aP: x = how open the place is, y = lamp: 0 none, 1 blue,
  // 2 amber, 3 red that blinks). level 1: only the bodies
  function gadget(kind, level) {
    const P = [], N = [], U = [], X = [], I = []; let top = 0.01, rad = 0.01;
    const quad = (a, b, c, d, lamp, ao) => { const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize(), i = P.length / 3; for (const p of [a, b, c, d]) { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); U.push(p.x + p.y * 0.5, p.z + p.y * 0.5); X.push(ao === undefined ? Math.min(1, 0.45 + p.y * 0.7) : ao, lamp || 0, 0, 0); top = Math.max(top, p.y); rad = Math.max(rad, Math.hypot(p.x, p.z)); } I.push(i, i + 1, i + 2, i, i + 2, i + 3); };
    const tri = (a, b, c, n, lamp) => { const i = P.length / 3; for (const p of [a, b, c]) { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); U.push(p.x, p.z); X.push(Math.min(1, 0.45 + p.y * 0.7), lamp || 0, 0, 0); } I.push(i, i + 1, i + 2); };
    const box = (x, y, z, w, h, d, lamp, ao) => { const a = w / 2, b = d / 2, v = (i, j, k) => V3(x + i * a, y + j * h, z + k * b); quad(v(-1, 0, 1), v(1, 0, 1), v(1, 1, 1), v(-1, 1, 1), lamp, ao); quad(v(1, 0, -1), v(-1, 0, -1), v(-1, 1, -1), v(1, 1, -1), lamp, ao); quad(v(1, 0, 1), v(1, 0, -1), v(1, 1, -1), v(1, 1, 1), lamp, ao); quad(v(-1, 0, -1), v(-1, 0, 1), v(-1, 1, 1), v(-1, 1, -1), lamp, ao); quad(v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), v(-1, 1, -1), lamp, ao); };
    // a tube from a to b, its ends closed
    const tube = (a, b, r0, r1, m, lamp, caps) => { const t = b.clone().sub(a).normalize(), s = Math.abs(t.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0).cross(t).normalize(), o = t.clone().cross(s), at = (p, r, j) => { const q = j / m * Math.PI * 2; return p.clone().addScaledVector(s, Math.cos(q) * r).addScaledVector(o, Math.sin(q) * r); }; for (let j = 0; j < m; j++) { quad(at(a, r0, j), at(a, r0, j + 1), at(b, r1, j + 1), at(b, r1, j), lamp); if (caps !== 0) tri(b, at(b, r1, j), at(b, r1, j + 1), t, lamp); if (caps === 2) tri(a, at(a, r0, j + 1), at(a, r0, j), t.clone().negate(), lamp); } };
    const near = !level, K = {
      mast: () => { box(0, 0, 0, 0.62, 0.20, 0.62); if (near) box(0, 0.20, 0, 0.30, 0.16, 0.30); tube(V3(0, 0.2, 0), V3(0, 2.75, 0), 0.055, 0.022, near ? 6 : 3); if (near) { box(0, 1.55, 0, 0.72, 0.035, 0.035); box(0, 1.95, 0, 0.035, 0.035, 0.50); box(0.30, 1.42, 0, 0.09, 0.15, 0.09); box(-0.30, 1.50, 0, 0.06, 0.24, 0.06); box(0.17, 0.05, 0.315, 0.12, 0.07, 0.02, 1); } box(0, 2.74, 0, 0.085, 0.10, 0.085, 3); },
      vent: () => { box(0, 0, 0, 1.50, 0.42, 1.10); box(0, 0.42, 0, 1.30, 0.03, 0.90, 2, 0.5); for (let i = 0; i < (near ? 7 : 3); i++) box(-0.57 + i * (near ? 0.19 : 0.57), 0.43, 0, 0.09, 0.13, 0.94); box(-0.69, 0.42, 0, 0.12, 0.18, 1.10); box(0.69, 0.42, 0, 0.12, 0.18, 1.10); if (near) { box(0, 0.10, 0.56, 0.9, 0.05, 0.02, 1); box(0.6, 0, 0.66, 0.16, 0.30, 0.22); } },
      dish: () => { box(0, 0, 0, 0.60, 0.24, 0.60); tube(V3(0, 0.24, 0), V3(0, 0.86, 0), 0.13, 0.09, near ? 8 : 4); const t = V3(0.62, 0.70, 0.35).normalize(), c = V3(0, 0.90, 0); tube(c.clone(), c.clone().addScaledVector(t, 0.30), 0.12, 0.74, near ? 14 : 7, 0, 0); tube(c.clone().addScaledVector(t, 0.31), c.clone().addScaledVector(t, 0.05), 0.72, 0.10, near ? 14 : 7, 0, 1); tube(c.clone(), c.clone().addScaledVector(t, 0.66), 0.03, 0.015, 4); if (near) box(c.x + t.x * 0.68, c.y + t.y * 0.68 - 0.04, c.z + t.z * 0.68, 0.09, 0.09, 0.09, 3); },
      crates: () => { box(-0.35, 0, 0.10, 0.95, 0.62, 0.80); box(0.48, 0, -0.18, 0.58, 0.42, 0.72); box(-0.28, 0.62, 0.02, 0.60, 0.40, 0.56); if (near) { box(-0.35, 0.28, 0.505, 0.74, 0.05, 0.02, 2); box(0.48, 0.42, -0.18, 0.36, 0.05, 0.44); box(0.775, 0.18, -0.18, 0.02, 0.05, 0.48, 1); for (const x of [-0.78, 0.08]) box(x, 0, 0.10, 0.05, 0.66, 0.84); } },
      tank: () => { box(-0.62, 0, 0, 0.18, 0.34, 0.86); box(0.62, 0, 0, 0.18, 0.34, 0.86); tube(V3(-1.10, 0.60, 0), V3(1.10, 0.60, 0), 0.46, 0.46, near ? 14 : 7, 0, 2); if (near) { tube(V3(-0.40, 0.60, 0), V3(-0.32, 0.60, 0), 0.475, 0.475, 14, 1, 0); tube(V3(0.32, 0.60, 0), V3(0.40, 0.60, 0), 0.475, 0.475, 14, 1, 0); tube(V3(0, 1.0, 0), V3(0, 1.28, 0), 0.10, 0.08, 8); tube(V3(0.9, 1.02, 0.1), V3(1.42, 0.1, 0.1), 0.06, 0.06, 6); } },
      post: () => { box(0, 0, 0, 0.26, 0.10, 0.26); box(0, 0.10, 0, 0.12, 0.72, 0.12); box(0, 0.82, 0, 0.20, 0.10, 0.20, 1); box(0, 0.92, 0, 0.24, 0.04, 0.24); },
    };
    K[kind](); return pack(P, N, U, X, I, top, rad);
  }

  // ---- 4. what grows on which world. k: species, h: height, tint: colour (linear, multiplies the leaf), where: 'tree' (heart of a wood), 'bush' (its
  // edge, single ones outside), 'low' (open ground, near only), 'shore' (at the water); n: share among its kind; stiff: how little it gives to the wind
  // stones: look 0 rock, 1 ice, 2 shell; flat: height against width; top: what lies on it (linear colour, how much, roughness)
  // map: the trees that are objects of the map (sf_objects.js), kept inside their collision boxes: ±0.5 x 2.5 cells, ±0.65 x 2.9, ±0.6 x 3.96 ...
  const E = { list: [
    { k: 'pine', h: 2.9, where: 'tree', n: 1.0, seed: 3 }, { k: 'pine', h: 2.4, where: 'tree', n: 0.8, seed: 14 }, { k: 'oak', h: 2.5, where: 'tree', n: 0.9, seed: 5 }, { k: 'maple', h: 2.7, where: 'tree', n: 0.9, seed: 8 }, { k: 'birch', h: 2.8, where: 'tree', n: 0.7, seed: 21, pale: 1 },
    { k: 'hazel', h: 1.15, where: 'bush', n: 1.0, seed: 4 }, { k: 'box', h: 0.80, where: 'bush', n: 1.0, seed: 9 }, { k: 'juniper', h: 1.5, where: 'bush', n: 0.6, seed: 6 },
    { k: 'sage', h: 0.34, where: 'low', n: 1.0, seed: 2, tint: [1.15, 1.10, 1.25] }, { k: 'fern', h: 0.36, where: 'low', n: 0.5, seed: 7 }, { k: 'flower', h: 0.32, where: 'low', n: 0.6, seed: 12 }, { k: 'reed', h: 0.75, where: 'shore', n: 1.0, seed: 11 }],
    stones: [{ k: 'stone', h: 1, where: 'stone', n: 1, seed: 3, flat: 0.62 }, { k: 'stone', h: 1, where: 'stone', n: 1, seed: 8, flat: 0.85, cuts: 11 }] };
  const TREES = [{ k: 'maple', model: 'TREE', h: 20, where: 'map', seed: 8, wide: 0.45, fine: 4, stiff: 0.14 }, { k: 'oak', model: 'BIG_TREE', h: 22.5, where: 'map', seed: 5, wide: 0.42, fine: 4, stiff: 0.12 }];
  const FLORA = {
    EARTH: { ...E, map: [...TREES, { k: 'spruce', model: 'TALL_TREE', h: 31, where: 'map', seed: 3, wide: 0.64, fine: 4, stiff: 0.10 }] },
    EARTH2: { ...E, map: [TREES[0], { k: 'palm', model: 'PALM', h: 24, where: 'map', seed: 4, stiff: 0.18, tint: [1.0, 1.0, 0.9] }] },
    WARRIOR: { list: [
      { k: 'spruce', h: 2.95, where: 'tree', n: 1.2, seed: 3, tint: [0.80, 0.92, 0.85] }, { k: 'spruce', h: 2.4, where: 'tree', n: 1.0, seed: 17, tint: [0.88, 1.0, 0.85] }, { k: 'oak', h: 2.3, where: 'tree', n: 0.7, seed: 31, tint: [0.78, 0.92, 0.72] }, { k: 'birch', h: 2.6, where: 'tree', n: 0.4, seed: 23, tint: [0.85, 1.0, 0.8], pale: 1 },
      { k: 'hazel', h: 1.2, where: 'bush', n: 1.0, seed: 14, tint: [0.72, 0.92, 0.7] }, { k: 'thorn', h: 0.9, where: 'bush', n: 0.9, seed: 19, tint: [0.75, 0.9, 0.7] }, { k: 'juniper', h: 1.3, where: 'bush', n: 0.5, seed: 26, tint: [0.75, 0.9, 0.75] },
      { k: 'fern', h: 0.48, where: 'low', n: 1.3, seed: 7, tint: [0.75, 0.95, 0.7] }, { k: 'sage', h: 0.30, where: 'low', n: 0.6, seed: 2, tint: [1.0, 0.72, 0.95] }, { k: 'reed', h: 0.8, where: 'shore', n: 1.0, seed: 11, tint: [0.8, 0.95, 0.8] }],
      stones: [{ k: 'stone', h: 1, where: 'stone', n: 1, seed: 5, flat: 0.60, top: [0.050, 0.085, 0.022, 0.9, 0.95] }, { k: 'stone', h: 1, where: 'stone', n: 1, seed: 12, flat: 0.95, cuts: 10, top: [0.055, 0.085, 0.025, 0.7, 0.95] }],
      map: [{ k: 'dragon', model: 'DES_TREE', h: 19.5, where: 'map', seed: 9, wide: 0.42, fine: 3, stiff: 0.10, tint: [6.0, 0.42, 0.45], tint2: [7.5, 0.95, 0.40] }] },
    ICE: { list: [{ k: 'dead', h: 2.7, where: 'tree', n: 1.0, seed: 5 }, { k: 'dead', h: 2.2, where: 'tree', n: 1.0, seed: 9 }, { k: 'dead', h: 2.4, where: 'tree', n: 0.6, seed: 12 }, { k: 'spruce', h: 2.3, where: 'tree', n: 0.8, seed: 21, snow: 1, tint: [0.75, 0.92, 1.0] }, { k: 'frost', h: 0.55, where: 'bush', n: 1.0, seed: 6 }, { k: 'frost', h: 0.30, where: 'low', n: 0.6, seed: 8 }],
      stones: [{ k: 'stone', h: 1, where: 'stone', n: 1, seed: 5, flat: 0.65, top: [0.64, 0.70, 0.78, 1.0, 0.8] }, { k: 'stone', h: 1, where: 'stone', n: 1.2, seed: 21, flat: 1.15, cuts: 9, look: 1, top: [0.70, 0.76, 0.83, 0.5, 0.8] }],
      map: [{ ...TREES[0], k: 'dead', seed: 5, wide: 0.55, tint: [1, 1, 1], pale: 0.3 }, { ...TREES[1], k: 'spruce', seed: 7, wide: 0.92, snow: 1, tint: [0.7, 0.9, 1.0] }, { k: 'spruce', model: 'TALL_TREE', h: 31, where: 'map', seed: 3, wide: 0.64, fine: 4, stiff: 0.10, snow: 1, tint: [0.7, 0.9, 1.0] }] },
    CHEMICAL: { list: [{ k: 'stalk', h: 1.8, where: 'tree', n: 1.0, seed: 4, stiff: 0.6 }, { k: 'coral', h: 1.4, where: 'tree', n: 0.8, seed: 9, stiff: 0.2 }, { k: 'coral', h: 0.8, where: 'bush', n: 1.0, seed: 15, stiff: 0.2 }, { k: 'stalk', h: 0.8, where: 'bush', n: 0.8, seed: 8, stiff: 0.6 }, { k: 'coral', h: 0.30, where: 'low', n: 1.0, seed: 22, stiff: 0.2 }],
      stones: [{ k: 'stone', h: 1, where: 'stone', n: 1, seed: 6, flat: 0.60, top: [0.50, 0.36, 0.045, 0.8, 0.9] }, { k: 'stone', h: 1, where: 'stone', n: 1, seed: 15, flat: 0.9, cuts: 10, top: [0.42, 0.30, 0.05, 0.5, 0.9] }] },
    PLASTIC: { list: [{ k: 'goo', h: 1.9, where: 'tree', n: 1.0, seed: 4, gloss: 1, stiff: 0.7 }, { k: 'goo', h: 1.3, where: 'tree', n: 1.0, seed: 13, gloss: 1, stiff: 0.7 }, { k: 'goo', h: 0.7, where: 'bush', n: 1.0, seed: 7, gloss: 1, stiff: 0.7 }, { k: 'goo', h: 0.35, where: 'low', n: 0.7, seed: 16, gloss: 1, stiff: 0.7 }],
      stones: [{ k: 'stone', h: 1, where: 'stone', n: 1, seed: 9, flat: 0.55, cuts: 22, look: 2 }] },
    DEATH: { list: [], deck: [['mast', 0.8], ['vent', 1], ['dish', 0.5], ['crates', 1], ['tank', 0.8], ['post', 1.6]].map(([k, n]) => ({ k, h: 1, where: 'deck', n, look: 3 })) }, SPACE: { list: [] },
  };
  SF.PLANTS = { TILE, FLORA, tiles, skeleton, mesh, stone, gadget, makeAtlas };
})(typeof window !== 'undefined' ? window : globalThis);
