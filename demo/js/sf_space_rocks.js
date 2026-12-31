// sf_space_rocks.js — the field of rocks (block E). About 2,000 of them lie in one thin layer; each is a real object of the simulation (world.poly
// ids 9 to 24, sf_destruction.js, a shot breaks it) and was drawn as its boxes until now. Here every rock has a body: made from its own collision
// boxes, so what one sees is what one hits, chipped, cratered, in four sizes of detail, turned the way its id says, swinging a little (picture only).
//
//   (the bodies themselves: SF.spaceRock in sf_models_rocks.js)
//   SF.rockTurn(id)  -> matrix from there to how that id lies          SF.rockKind(id)
//   SF.SpaceRocks(world, scene, row)                the layer: pass(...) before every pass of the scene (SF.onPass), gone(ox, oy) when one broke
//   SF.SpacePieces(scene, material)                 burst(x, y, z, seed, tone): what is left of a rock, flying apart, cooling, gone after a while
//   SF.SpaceDust(scene, fxScene, row, rocks)        what flies past: motes that become lines with speed, pebbles
(function (root) {
  'use strict';
  const SF = root.SF, C8 = 8, SPAN = 2048, BODIES = SF.ROCK_BODIES;
  const dice = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  // a number for a whole-number place
  const hsh = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  SF.rockKind = (id) => (id >= 17 ? 1 : 0);
  // how the eight ways to lie follow from the first of each kind (sf_gfxdata.js: the boxes of ids 9..12 and 17..20; 13..16 and 21..24 are the same again)
  const CELL = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [-1, 0, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, 1], [-1, 0, 0]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, 1]]];      // where the map's x, y, z go
  const TURN = CELL.map((M) => { const S = (v) => [-v[0], v[2], v[1]], X = S(M[0]).map((v) => -v), Y = S(M[2]), Z = S(M[1]); return new Float32Array([X[0], X[1], X[2], Y[0], Y[1], Y[2], Z[0], Z[1], Z[2]]); });      // columns, scene axes
  SF.rockTurn = (id) => { const t = TURN[(SF.rockKind(id) << 2) | ((id - 1) & 3)]; return new THREE.Matrix4().set(t[0], t[3], t[6], 0, t[1], t[4], t[7], 0, t[2], t[5], t[8], 0, 0, 0, 0, 1); };

  // ---- the stuff ------------------------------------------------------------------------------------------------------------
  // Dark stone, lit hard from one side: what tells a rock is its lit face, the thin bright edge toward the sun and the black of the other side, not its
  // colour. aRock (sf_models_rocks.js): open to the sky, sharp edge, way to the vein, dust. aInst: x seed, y how far it has faded (0 near .. 1 gone; -1: a
  // piece, all flat faces), z heat (a piece fresh from a hit), w the colour's place between the two of the mission. The dust between eye and rock is not made here (sf_space_belt.js)
  // PULL: all bodies of a level in one draw. They share one net of triangles, so a point is only a number, and what it is (place, normal, aRock) lies in a picture (SF.rockSkin):
  // the row of its body stands in the empty corner of the instance's matrix. Sixteen draws less a level, which is most of what the rocks cost the processor
  const ROCK_VS = /* glsl */`
    attribute vec4 aInst; varying vec3 vWorldPos, vNormal, vLocal, vLocalN; varying vec4 vRock; flat varying vec4 vInst; flat varying mat3 vTurn;
    #ifdef PULL
    uniform highp sampler2D uSkin;
    #else
    attribute vec4 aRock;
    #endif
    void main() {
      mat3 m = mat3(instanceMatrix); float s = length(m[0]); vTurn = m / s;
    #ifdef PULL
      ivec2 at = ivec2((gl_VertexID & 1023) * 3, int(instanceMatrix[0][3] + 0.5) * PULL + (gl_VertexID >> 10)); vLocal = texelFetch(uSkin, at, 0).xyz; vLocalN = texelFetch(uSkin, at + ivec2(1, 0), 0).xyz; vRock = texelFetch(uSkin, at + ivec2(2, 0), 0);
    #else
      vLocal = position; vLocalN = normal; vRock = aRock;
    #endif
      vec4 w = modelMatrix * vec4(instanceMatrix[3].xyz + m * vLocal, 1.0); vWorldPos = w.xyz; vNormal = vTurn * vLocalN; vInst = aInst; gl_Position = projectionMatrix * viewMatrix * w;
    }`;
  const ROCK_FS = /* glsl */`
    varying vec3 vWorldPos, vNormal, vLocal, vLocalN; varying vec4 vRock; flat varying vec4 vInst; flat varying mat3 vTurn;
    uniform highp sampler2DArray uMats; uniform vec3 uRockA, uRockB, uGlint, uVein; uniform vec4 uRockK;      // K: ice 0..1, veins, metal, rough
    // the pictures of stone (sf_matgen.js: colours, then the normals of the same stuffs), laid on from three sides; a side that hardly counts is not looked at, and the fine
    // layer only close by. a, b: colour and height, coarse and fine; bump: how the skin leans; k: hollow, rough
    const float NL = ${SF.matgen ? SF.matgen.LAYER.normals.toFixed(1) : '8.0'}; vec4 a, b; vec3 bump, X, Y; vec2 k; float near;
    vec4 look(vec2 u, vec2 x, vec2 y, float l) { return textureGrad(uMats, vec3(u, l), x, y); }
    vec2 lay(vec2 u, vec2 x, vec2 y, float l, float w) {
      vec4 c = look(u, x, y, l), n = look(u, x, y, l + NL); a += vec4(c.rgb * c.rgb, c.a) * w; k += n.ab * w; vec2 t = (n.xy - 0.5) * 1.7;
      if (near > 0.0) { vec2 v = u * 2.7 + 0.3; x *= 2.7; y *= 2.7; c = look(v, x, y, 1.0); b += vec4(c.rgb * c.rgb, c.a) * w; t += (look(v, x, y, 1.0 + NL).xy - 0.5) * 0.9 * near; } return t * w;
    }
    float pat(vec4 c, float l) { vec3 m = textureLod(uMats, vec3(0.5, 0.5, l), 12.0).rgb; return dot(c.rgb, vec3(0.34, 0.45, 0.21)) / max(dot(m * m, vec3(0.34, 0.45, 0.21)), 0.004); }
    void main() {
      vec3 gN = normalize(vInst.y < -0.5 ? cross(dFdx(vWorldPos), dFdy(vWorldPos)) : vNormal), lN = normalize(vLocalN), V = normalize(cameraPosition - vWorldPos), sh = vec3(vInst.x * 7.31, vInst.x * 3.17, vInst.x * 5.77), p = vLocal * 0.085 + sh; float d = length(cameraPosition - vWorldPos);
      float ice = uRockK.x > fract(vInst.x * 5.31) ? 1.0 : 0.0, ore = 2.0 + ice, grey, hgt, ao = vRock.x, rgh = 0.85; vec3 w = pow(abs(lN), vec3(5.0)), N = gN;      // (ice only here and there: the rest is stone)
    #if SF_TIER > 0
      w = max(w / (w.x + w.y + w.z) - 0.06, 0.0); w /= w.x + w.y + w.z; X = dFdx(p); Y = dFdy(p); near = smoothstep(230.0, 150.0, d); a = b = vec4(0.0); bump = vec3(0.0); k = vec2(0.0);
      if (w.x > 0.0) bump.zy += lay(p.zy, X.zy, Y.zy, ore, w.x); if (w.y > 0.0) bump.xz += lay(p.xz, X.xz, Y.xz, ore, w.y); if (w.z > 0.0) bump.xy += lay(p.xy, X.xy, Y.xy, ore, w.z);
      N = normalize(gN + vTurn * bump * 1.45); ao *= k.x; rgh = k.y; hgt = a.a * 0.65 + mix(0.5, b.a, near) * 0.35; grey = pat(a, ore) * 0.62 + (near > 0.0 ? mix(1.0, pat(b, 1.0), near) : 1.0) * 0.38;
    #else
      vec2 uv = w.x > max(w.y, w.z) ? p.zy : w.y > w.z ? p.xz : p.xy; a = texture(uMats, vec3(uv, ore)); a.rgb *= a.rgb; hgt = a.a; grey = pat(a, ore);
    #endif
      // (grey: only the pattern of those pictures, 1 on the average: how light a rock is says the mission's row, whatever ground the planets have)
      // its own colour: between the mission's two; darker in the hollows, dull where dust has settled, paler where an edge has been chipped
      float big = dot(sin(p * 9.0 + sh.yzx * 3.0), vec3(0.14)), chip = vRock.y * smoothstep(0.30, 0.75, hgt), dirt = vRock.w * (0.55 + 0.45 * hgt) * 0.55;
      vec3 c = mix(uRockA, uRockB, clamp(vInst.w * 0.60 + 0.02 + big * 1.3 + (hgt - 0.5) * 0.9, 0.0, 1.0)) * (0.09 + 0.25 * grey) * mix(0.45, 1.0, vRock.x); c = mix(c, c * 0.8 + uGlint * 0.016 * grey, ice); c = mix(c, uRockB * (0.10 + 0.22 * grey), dirt) * (1.0 + 0.75 * chip);
      // the vein that goes through it: a seam and a net of cracks beside it. Light where the mission's rocks have light in them, else a paler stone
      float way = abs(vRock.z) * 4.0 + (0.5 - hgt) * 0.9 + big * 0.7, has = step(0.42, fract(vInst.x * 7.7)), ve = smoothstep(0.42, 0.06, way) * has; vec3 glow = vec3(0.0);
      if (uRockK.y > 0.0) { vec3 q = p * 6.3 + sin(p.yzx * 5.0 + sh) * 0.9; float r = 1.0 - abs(sin(q.x + sin(q.y * 1.3)) * cos(q.z + sin(q.x * 0.7) * 1.4)); ve = max(ve, pow(r, 26.0) * smoothstep(2.9, 0.5, way) * has) * min(uRockK.y * 1.6, 1.0); glow = uVein * ve * (0.35 + 0.9 * hgt); c = mix(c, uVein * 0.12 + 0.01, min(ve, 0.8)); }
      else c = mix(c, uGlint * 0.20, ve * 0.55);
      float rough = clamp(uRockK.w - ice * 0.22 + (rgh - 0.82) * 0.8 - ve * 0.35 + dirt * 0.3, 0.12, 1.0);
      vec3 col = shade(c, rough, uRockK.z, N, gN, V, vWorldPos, ao * 0.62) + glow;
      // the edge toward the sun: a thin line, bright when the sun stands behind the rock (the dust on it and round it)
      { float sl = dot(gN, uSun1Dir), e = pow(1.0 - max(dot(gN, V), 0.0), 3.5) * smoothstep(-0.42, 0.20, sl), g = pow(max(-dot(V, uSun1Dir), 0.0), 5.0); col += uSunCol * e * vRock.x * (0.018 + 0.34 * g) * (0.5 + hgt); }
    #if SF_TIER > 0
      // crystals: tiny faces that flash when they stand right; each about three dots of the picture large, however near the rock is
      if (d < 90.0) { float f = exp2(floor(log2(260.0 / max(d, 1.5)))); vec3 g = floor(vLocal * f + 400.0); vec3 h = fract(sin(vec3(dot(g, vec3(12.99, 78.23, 37.72)), dot(g, vec3(39.35, 11.14, 83.16)), dot(g, vec3(73.16, 52.24, 9.15))) + vInst.x) * 43758.55); vec3 fn = normalize(N + (h - 0.5) * 1.1); float s = pow(max(dot(fn, normalize(uSun1Dir + V)), 0.0), 220.0) * step(0.93, h.z) * smoothstep(90.0, 20.0, d); col += uGlint * uSunCol * s * 0.40 * smoothstep(-0.02, 0.1, dot(gN, uSun1Dir)); }
    #endif
      if (vInst.z > 0.0) { float hot = smoothstep(1.02 - 0.44 * vInst.z, 1.22 - 0.40 * vInst.z, 1.0 - hgt + 0.25 * abs(big)); col = col * (1.0 - 0.5 * vInst.z) + mix(vec3(0.9, 0.10, 0.012), vec3(2.6, 0.95, 0.16), hot * vInst.z) * hot * vInst.z * 1.6; }      // a fresh piece: soot, and in its cracks it still glows
      gl_FragColor = vec4(col, 1.0);
    }`;

  SF.ROCK_FS = ROCK_FS;      // (ULTRA's rubble is made of the same stuff: sf_space_belt.js)

  // ---- the layer ---------------------------------------------------------------------------------------------------------------
  const FL = 20, MISS = [0, 0.05, 0.30, 0.95, 1.9], FAR = { low: [620, 520], high: [860, 760], ultra: [1150, 780] };      // numbers an instance; how much of the skin a level leaves out; how far off a rock is still drawn: from the first number on they become fewer (every rock has a limit of its own), so the field has no edge
  // the skins of all bodies, levels 1 to 4, in one picture: three texels a point, 1024 points a row, ROWS rows a body
  const ALL = 512, NETS = []; let skin = null, ROWS = 0;
  SF.rockSkin = function () {
    if (skin) return skin; const N = [], n = 2 * BODIES; let at = 0; for (let l = 1; l < SF.ROCK_LEVELS; l++) { const g = SF.spaceRock(0, 0, l); N[l] = { from: at, geo: g }; at += g.attributes.position.count; } ROWS = Math.ceil(at / 1024); const D = new Float32Array(3072 * ROWS * n * 4);
    for (let b = 0; b < n; b++) for (let l = 1; l < SF.ROCK_LEVELS; l++) { const g = SF.spaceRock(b >= BODIES ? 1 : 0, b % BODIES, l), P = g.attributes.position.array, R = g.attributes.normal.array, K = g.attributes.aRock.array; for (let i = 0; i < P.length / 3; i++) { const v = N[l].from + i, o = ((b * ROWS + (v >> 10)) * 1024 + (v & 1023)) * 12; D[o] = P[i * 3]; D[o + 1] = P[i * 3 + 1]; D[o + 2] = P[i * 3 + 2]; D[o + 4] = R[i * 3]; D[o + 5] = R[i * 3 + 1]; D[o + 6] = R[i * 3 + 2]; D.set(K.subarray(i * 4, i * 4 + 4), o + 8); } }
    N.forEach((q, l) => { NETS[l] = new THREE.BufferAttribute(new Uint16Array(q.geo.index.array).map((v) => v + q.from), 1); }); skin = new THREE.DataTexture(D, 3072, ROWS * n, THREE.RGBAFormat, THREE.FloatType); skin.needsUpdate = true; SF.rockSkin.nets = NETS; SF.rockSkin.rows = ROWS; return skin;
  };
  const rockNet = (level) => { const g = new THREE.BufferGeometry(); g.setIndex(NETS[level]); return g; };
  // is this view still the one a list was made for? Everything is taken a little wider than it is seen (SLACK units, LEAN of the distance), so a list holds for KEEP frames of
  // quiet flight; a list of a moment ago is as good as a new one, and costs nothing
  const KEEP = 4, SLACK = 16, LEAN = 0.045; const Held = SF.HeldView = class { constructor() { this.v = new Float64Array(13); this.now = -99; this.id = null; }
    same(cam, at, now, id) { const v = this.v, e = cam.matrixWorld.elements, p = cam.projectionMatrix.elements; return now - this.now < KEEP && now >= this.now && this.id === id && (at[0] - v[0]) ** 2 + (at[1] - v[1]) ** 2 + (at[2] - v[2]) ** 2 < SLACK * SLACK * 0.8 && p[0] === v[3] && p[5] === v[4] && e[8] * v[5] + e[9] * v[6] + e[10] * v[7] > 0.9992 && e[4] * v[8] + e[5] * v[9] + e[6] * v[10] > 0.9992; }
    keep(cam, at, now, id) { const v = this.v, e = cam.matrixWorld.elements, p = cam.projectionMatrix.elements; v[0] = at[0]; v[1] = at[1]; v[2] = at[2]; v[3] = p[0]; v[4] = p[5]; v[5] = e[8]; v[6] = e[9]; v[7] = e[10]; v[8] = e[4]; v[9] = e[5]; v[10] = e[6]; this.now = now; this.id = id; } }; Held.SLACK = SLACK; Held.LEAN = LEAN;
  // the lists of one pass: a mesh for every kind, body and level, one buffer for all of them (as PassLists in sf_objects.js)
  class Lists {
    constructor(layer, shadow) { this.layer = layer; this.shadow = shadow; this.group = new THREE.Group(); this.group.visible = false; this.group.updateMatrixWorld = () => {}; layer.group.add(this.group); this.it = new Map(); this.tab = new Array(ALL + 8).fill(null); this.held = new Held(); this.stale = true; this.used = 0; }
    item(key) {
      let it = this.tab[key]; if (it) return it; const [kind, body, level] = [key >> 8, (key >> 4) & 15, key & 15], all = key >= ALL, m = all ? new THREE.InstancedMesh(rockNet(level), this.layer.pull, 0) : new THREE.InstancedMesh(SF.sameGeometry(SF.spaceRock(kind, body, level)), this.layer.mat, 0); m.name = 'rock' + key + (this.shadow ? ':shadow' : ''); m.frustumCulled = false; m.matrixAutoUpdate = false; if (this.shadow) m.layers.set(1);
      this.group.add(m); it = { mesh: m, all, base: 0, room: all ? 32 << level : 8 << level, list: [], n: 0 }; this.it.set(key, it); this.tab[key] = it; this.stale = true; return it;
    }
    layout() {
      let n = 0; for (const it of this.it.values()) { it.base = n; n += it.room; it.mesh.dispose(); } this.data = new Float32Array(n * FL); this.buf = new THREE.InstancedInterleavedBuffer(this.data, FL, 1); this.buf.setUsage(THREE.DynamicDrawUsage);
      for (const it of this.it.values()) { it.mesh.instanceMatrix = new THREE.InterleavedBufferAttribute(this.buf, 16, it.base * FL); it.mesh.geometry.setAttribute('aInst', new THREE.InterleavedBufferAttribute(this.buf, 4, it.base * FL + 16)); } this.stale = false;
    }
    write() {
      for (const it of this.it.values()) if (it.n > it.room) { it.room = Math.ceil(it.n * 1.4) + 4; this.stale = true; } if (this.stale) this.layout(); const D = this.data; let hi = 0, all = 0;
      for (const it of this.it.values()) { const L = it.list, key = this.layer.key; for (let i = 0; i < it.n; i++) { const o = (it.base + i) * FL, r = L[i * 5]; this.layer.put(D, o, r, L[i * 5 + 1], L[i * 5 + 2], L[i * 5 + 3], L[i * 5 + 4]); if (it.all) D[o + 3] = (key[r] >> 4) * BODIES + (key[r] & 15); } it.mesh.count = it.n; it.mesh.visible = it.n > 0; if (it.n) hi = Math.max(hi, it.base + it.n); all += it.n; it.n = 0; }
      this.buf.updateRange.offset = 0; this.buf.updateRange.count = hi * FL; this.buf.needsUpdate = true; this.all = all; this.group.visible = all > 0;
    }
    dispose() { for (const it of this.it.values()) { it.mesh.dispose(); it.mesh.geometry.dispose(); } this.layer.group.remove(this.group); }
  }
  SF.rockMaterial = function (all) {
    const gfx = SF.gfx, v = (a) => ({ value: new THREE.Vector3(...a) });
    const skin = all && SF.rockSkin(); return new THREE.ShaderMaterial({ defines: all ? { PULL: ROWS } : {}, uniforms: gfx.sharedUniforms({ uSkin: { value: skin || null }, uMats: { value: gfx.tex.mats }, uRockA: v([0.1, 0.1, 0.1]), uRockB: v([0.3, 0.3, 0.3]), uGlint: v([1, 1, 1]), uVein: v([0, 0, 0]), uRockK: { value: new THREE.Vector4(0, 0, 0, 0.9) } }), vertexShader: ROCK_VS, fragmentShader: gfx.GLSL_COMMON + ROCK_FS });
  };
  class SpaceRocks {
    constructor(world, scene, row) {
      this.world = world; this.scene = scene; this.group = new THREE.Group(); this.group.name = 'objects'; this.mat = SpaceRocks.mat || (SpaceRocks.mat = SF.rockMaterial()); if (!SpaceRocks.pull) { const m = SpaceRocks.pull = SF.rockMaterial(true); for (const k of ['uRockA', 'uRockB', 'uGlint', 'uVein', 'uRockK']) m.uniforms[k] = this.mat.uniforms[k]; if (SF.gfx.early) SF.gfx.early(m, { inst: true }); } this.pull = SpaceRocks.pull; this.look(row); this.view = new SF.PassView(); this.passes = new Map(); this.time = 0; this.lid = 1;
      const P = [], g = SF.OMAP; for (let oy = 0; oy < g; oy++) for (let ox = 0; ox < g; ox++) { const id = world.p(ox, oy); if (id >= 9 && id <= 24) P.push([ox, oy, id]); }
      // by squares of the world: a pass leaves out whole squares
      const sq = (p) => (((p[1] * 2) >> 4) << 4) | ((p[0] * 2) >> 4); P.sort((a, b) => sq(a) - sq(b) || a[1] - b[1] || a[0] - b[0]);
      const n = this.n = P.length; this.x = new Float32Array(n); this.y = new Float32Array(n); this.z = new Float32Array(n); this.key = new Uint8Array(n); this.turn = new Uint8Array(n); this.seed = new Float32Array(n * 6); this.live = new Uint8Array(n).fill(1); this.at = new Map(); this.id = new Uint8Array(n);
      P.forEach(([ox, oy, id], i) => {
        const s = (k) => hsh(ox + 17 * k, oy + 5, 91 + k), kind = SF.rockKind(id); this.x[i] = SF.sx(ox * 2); this.y[i] = SF.sy(world.objectBaseHeight(ox, oy) / SF.STEPS_PER_CELL); this.z[i] = SF.sz(oy * 2); this.key[i] = (kind << 4) | (s(0) * BODIES | 0); this.turn[i] = (kind << 2) | ((id - 1) & 3); this.id[i] = id; for (let k = 0; k < 6; k++) this.seed[i * 6 + k] = s(k + 1);
        this.at.set((oy << 7) | ox, i);
      });
      this.squares = []; for (let i = 0; i < n;) { const k = sq(P[i]); let j = i, lo = 1e9, hi = -1e9; for (; j < n && sq(P[j]) === k; j++) { lo = Math.min(lo, this.y[j]); hi = Math.max(hi, this.y[j]); } this.squares.push({ x: SF.sx((k & 15) * 16 + 7), z: SF.sz((k >> 4) * 16 + 7), y: (lo + hi) / 2, r: Math.hypot(64, 64, (hi - lo) / 2) + 12, from: i, to: j }); i = j; }
      this.lie = new Float32Array(n * 9); this.when = new Int32Array(n).fill(-1); this.now = 0; this.broken = 0;      // how each rock lies in this frame: worked out once, for all passes
      scene.add(this.group); this.off = SF.onPass(scene, (cam, h, rt) => this.pass(cam, h, rt));
    }
    look(row) { const R = (row && row.rock) || {}, U = this.mat.uniforms; U.uRockA.value.fromArray(R.a || [0.09, 0.085, 0.08]); U.uRockB.value.fromArray(R.b || [0.30, 0.27, 0.23]); U.uGlint.value.fromArray(R.glint || [1, 1, 1]); U.uVein.value.fromArray(R.vein || [0, 0, 0]); U.uRockK.value.set(R.ice || 0, R.vein ? R.veins || 1 : 0, R.metal || 0, R.rough || 0.9); }
    // the matrix of rock i at a place: how its id lies, a slow swing of a few degrees (never out of its box by more than a hand), smaller where it fades
    put(D, o, i, x, y, z, k) {
      const S = this.seed, L = this.lie, q = i * 6, m = i * 9; if (this.when[i] !== this.now) {
        this.when[i] = this.now; const t = this.time, T = TURN[this.turn[i]], a = 0.085, rx = a * Math.sin(t * (0.10 + 0.16 * S[q]) + S[q + 1] * 6.28), ry = a * Math.sin(t * (0.08 + 0.14 * S[q + 2]) + S[q + 3] * 6.28), rz = a * Math.sin(t * (0.09 + 0.15 * S[q + 4]) + S[q] * 6.28);
        for (let c = 0; c < 9; c += 3) { const vx = T[c], vy = T[c + 1], vz = T[c + 2]; L[m + c] = vx + ry * vz - rz * vy; L[m + c + 1] = vy + rz * vx - rx * vz; L[m + c + 2] = vz + rx * vy - ry * vx; }
      }
      const s = k < 1 ? 1 - k : 0.001; D[o] = L[m] * s; D[o + 1] = L[m + 1] * s; D[o + 2] = L[m + 2] * s; D[o + 3] = 0; D[o + 4] = L[m + 3] * s; D[o + 5] = L[m + 4] * s; D[o + 6] = L[m + 5] * s; D[o + 7] = 0; D[o + 8] = L[m + 6] * s; D[o + 9] = L[m + 7] * s; D[o + 10] = L[m + 8] * s; D[o + 11] = 0;
      D[o + 12] = x; D[o + 13] = y; D[o + 14] = z; D[o + 15] = 1; D[o + 16] = S[q + 5]; D[o + 17] = k; D[o + 18] = 0; D[o + 19] = S[q + 2];
    }
    // families: where dust lies thick the rocks are paler, in the empty lanes they are nearly black (map: SF.beltMap)
    tones(map) { for (let i = 0; i < this.n; i++) { const q = i * 6 + 2, d = SF.beltAt(map, this.x[i], this.z[i])[0]; this.seed[q] = Math.max(0, Math.min(1, 0.50 * this.seed[q] + 0.62 * d - 0.04)); } }
    gone(ox, oy) { const i = this.at.get((oy << 7) | ox); if (i === undefined || !this.live[i]) return -1; this.live[i] = 0; this.broken++; return i; }
    // (on LOW rocks throw no shadow; what throws one is a coarser body than the one that is seen; LOW and HIGH leave out rocks more than 900 units toward the sun)
    pass(cam, h, rt) {
      if (!this.group.visible) return; const V = this.view.set(cam, h), sh = V.shadow; if (sh && !SF.gfx.quality.light) { for (const l of this.passes.values()) l.group.visible = false; return; } const key = (rt ? rt.uuid : 'screen') + (sh ? ':' + h + ':' + Math.round(cam.right - cam.left) : ''); let L = this.passes.get(key);
      for (const l of this.passes.values()) l.group.visible = false; if (!L) { if (this.passes.size > 10) { for (const [k, l] of this.passes) { l.dispose(); this.passes.delete(k); break; } } this.passes.set(key, L = new Lists(this, sh)); }
      const id = this.broken * 64 + SF.gfx.quality.light * 16 + Math.round(this.lid * 15); if (L.held.same(cam, V.at, this.now, id)) { L.group.visible = L.all > 0; this.drawn = L.all; return; } L.held.keep(cam, V.at, this.now, id);
      const ax = V.at[0], ay = V.at[1], az = V.at[2], lim = (FAR[SF.gfx.quality.id] || FAR.high).map((v) => v * (0.48 + 0.52 * this.lid)), best = SF.gfx.quality.light > 1, far = Math.min(V.far, sh ? (best ? 1e9 : 900) : lim[0] + lim[1]), far2 = far * far, S = this.seed, R = 11.5, half = SPAN / 2, tol = sh ? (best ? 2 : 4.7) : best ? V.tol : Math.max(2.2, V.tol), half64 = 64, lean = V.persp ? LEAN : 0; let lod;
      const see = (i, x, z) => {
        const y = this.y[i], dx = x - ax, dy = y - ay, dz = z - az, d2 = dx * dx + dy * dy + dz * dz; if (d2 > far2) return; const d = Math.sqrt(d2); if (!V.ball(x, y, z, R + SLACK + lean * d)) return; const own = lim[0] + lim[1] * S[i * 6 + 3]; if (V.persp && d > own) return; const px = V.persp ? V.k / Math.max(1, d - 7) : V.k; const off = sh && !best ? tol + d * 0.015 : tol; lod = V.base + (sh ? 1 : 0); while (lod < 4 && MISS[lod + 1] * px < off) lod++;
        const it = L.item(sh || !lod ? ((this.key[i] >> 4) << 8) | ((this.key[i] & 15) << 4) | lod : ALL | lod), o = it.n++ * 5; it.list[o] = i; it.list[o + 1] = x; it.list[o + 2] = y; it.list[o + 3] = z; it.list[o + 4] = V.persp && d > own * 0.86 ? Math.min(1, (d / own - 0.86) / 0.14) : 0;
      };
      const square = (Q, x, z) => {
        const dx = Math.max(0, Math.abs(x - ax) - half64), dz = Math.max(0, Math.abs(z - az) - half64); const d2 = dx * dx + dz * dz; if (d2 > far2 || !V.ball(x, Q.y, z, Q.r + SLACK + lean * (Math.sqrt(d2) + 90))) return; const ox = x - Q.x, oz = z - Q.z, X = this.x, Z = this.z, live = this.live; for (let i = Q.from; i < Q.to; i++) if (live[i]) see(i, X[i] + ox, Z[i] + oz);
      };
      for (const Q of this.squares) {
        const x = ax + ((((Q.x - ax + half) % SPAN) + SPAN) % SPAN) - half, z = az + ((((Q.z - az + half) % SPAN) + SPAN) % SPAN) - half, x2 = x > ax ? x - SPAN : x + SPAN, z2 = z > az ? z - SPAN : z + SPAN, bx = Math.abs(x2 - ax) - half64 < far, bz = Math.abs(z2 - az) - half64 < far;
        square(Q, x, z); if (bx) square(Q, x2, z); if (bz) { square(Q, x, z2); if (bx) square(Q, x2, z2); }
      }
      L.write(); this.drawn = L.all;
    }
    update(time, lid) { this.now++; this.time = time; this.lid = lid === undefined ? 1 : lid; }      // (lid: 1, and 0 at the border of height, where no rock is seen any more)
    dispose() { this.off(); for (const l of this.passes.values()) l.dispose(); this.passes.clear(); this.scene.remove(this.group); }
  }
  SF.SpaceRocks = SpaceRocks;

  // ---- what is left of a rock ----------------------------------------------------------------------------------------------------
  // pieces that fly apart, turn, cool and are gone after a while. Picture only (Math.random); nothing slows them down out here
  const PIECES = 260;
  class Pieces {
    constructor(scene, mat) {
      this.scene = scene; this.live = []; this.group = new THREE.Group(); this.group.name = 'objects'; this.group.updateMatrixWorld = () => {}; this.mesh = [0, 1].map((k) => { const m = new THREE.InstancedMesh(SF.sameGeometry(SF.spaceRock(1, k, 3)), mat, PIECES / 2); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.geometry.setAttribute('aInst', new THREE.InstancedBufferAttribute(new Float32Array(PIECES * 2), 4)); m.geometry.attributes.aInst.setUsage(THREE.DynamicDrawUsage); SF.gfx.castShadow(m); this.group.add(m); return m; }); scene.add(this.group);
      this._q = new THREE.Quaternion(); this._e = new THREE.Vector3(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._m = new THREE.Matrix4();
    }
    add(x, y, z, vx, vy, vz, size, heat, tone) { if (this.live.length >= PIECES) this.live.shift(); const r = Math.random; this.live.push({ x, y, z, vx, vy, vz, size, heat, tone, seed: r(), age: 0, life: 7 + r() * 9, ax: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), w: (r() - 0.5) * 5 / (0.4 + size * 3), a: r() * 6.28 }); }
    // o: { dir: [x, y, z] the way of the shot, or null }
    burst(x, y, z, seed, tone, o) {
      const r = Math.random, d = (o && o.dir) || [0, 0, 0]; for (let i = 0; i < 30; i++) { const big = i < 8, a = r() * 6.283, c = r() * 2 - 1, s = Math.sqrt(1 - c * c), n = [Math.cos(a) * s, c, Math.sin(a) * s], v = (big ? 3 : 7) + r() * (big ? 6 : 20), k = big ? 3.0 : 4.5; this.add(x + n[0] * k, y + n[1] * k * 0.6, z + n[2] * k, n[0] * v + d[0] * 6, n[1] * v + d[1] * 6, n[2] * v + d[2] * 6, big ? 0.14 + r() * 0.20 : 0.03 + r() * 0.08, big ? 0.5 + r() * 0.5 : r(), tone); }
    }
    update(dt, cam) {
      const L = this.live; let w = 0; const n = [0, 0]; for (const p of L) { p.age += dt; if (p.age < p.life) L[w++] = p; } L.length = w; const half = SPAN / 2, near = (v, c) => c + ((((v - c + half) % SPAN) + SPAN) % SPAN) - half;
      for (let i = 0; i < w; i++) {
        const p = L[i], k = i & 1, m = this.mesh[k], j = n[k]; if (j >= PIECES / 2) continue; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.a += p.w * dt; const s = p.size * Math.min(1, (p.life - p.age) * 0.5); this._q.setFromAxisAngle(p.ax, p.a); this._p.set(near(p.x, cam.x), p.y, near(p.z, cam.z)); this._s.set(s, s, s); this._m.compose(this._p, this._q, this._s); m.setMatrixAt(j, this._m);
        const a = m.geometry.attributes.aInst; a.setXYZW(j, p.seed, -1, p.heat * Math.exp(-p.age * 0.9), p.tone); n[k]++;
      }
      for (const k of [0, 1]) { const m = this.mesh[k]; m.count = n[k]; m.visible = n[k] > 0; if (n[k]) { m.instanceMatrix.needsUpdate = true; m.geometry.attributes.aInst.needsUpdate = true; } }
    }
    dispose() { this.scene.remove(this.group); for (const m of this.mesh) { m.geometry.dispose(); m.dispose(); } }
  }
  SF.SpacePieces = Pieces;

  // ---- what flies past ---------------------------------------------------------------------------------------------------------------
  // Motes: specks in a box round the camera that repeats all over the world, in height too (its side goes into 2048, so nothing jumps at a border).
  // A speck is drawn as a film would hold it: from where it is back to where it stood a moment ago, by the way the eye has flown AND by its turn,
  // as a strip of several pieces. So it is a point when one drifts, a short thread at cruise, a long one with the burner, and it bends in a turn.
  // A long one is fainter, as on a film, but not by as much: it is the long ones that tell the speed. Equal on every size of picture (big: 1 at 720 lines).
  // None round the point one flies to and none in the middle of the picture, where shots are; stronger towards the edge.
  // Pebbles: stones smaller than a hand, in a larger box, thick in the layer of the rocks and rare above it
  const MOTE_VS = /* glsl */`
    attribute vec4 aSeed; uniform vec4 uWay, uTurn; uniform vec2 uBox; uniform float uDot; varying vec2 vQ; varying float vA;
    vec4 at(vec3 p, float x) { vec3 w = uTurn.xyz * x, q = p + uWay.xyz * x; q += cross(w, q + 0.5 * cross(w, q)); return projectionMatrix * vec4(mat3(viewMatrix) * q, 1.0); }
    void main() {
      vec3 p = mod(aSeed.xyz * uBox.x - cameraPosition + uBox.x * 0.5, uBox.x) - uBox.x * 0.5; float d = length(p), asp = projectionMatrix[1][1] / projectionMatrix[0][0], x = position.x, len = length(uWay.xyz);
      vec4 c = at(p, x), a = at(p, max(x - 0.12, 0.0)), b = at(p, min(x + 0.12, 1.0)), h = at(p, 0.0), t = at(p, 1.0); float near = min(min(a.w, b.w), min(h.w, t.w)), ok = step(0.6, near); near = max(near, 0.6);
      vec2 A = a.xy / max(a.w, 0.6), B = b.xy / max(b.w, 0.6), C = c.xy / max(c.w, 0.6), l = (B - A) * vec2(asp, 1.0), e = (t.xy / max(t.w, 0.6) - h.xy / max(h.w, 0.6)) * vec2(asp, 1.0); float L = length(e) / uDot, s = length(l) / uDot; vec2 dir = s > 0.02 ? l / (s * uDot) : vec2(1.0, 0.0), nor = vec2(-dir.y, dir.x);
      float big = 1.0 / (360.0 * uDot), w = clamp((0.009 + 0.017 * aSeed.w) * projectionMatrix[1][1] / (max(h.w, 0.6) * uDot), 0.62, 1.15 + 0.55 * big), end = x < 0.01 ? -1.0 : x > 0.99 ? 1.0 : 0.0; C += (nor * position.y + dir * end) * w * uDot * 1.6 / vec2(asp, 1.0);
      float side = len > 1e-4 ? length(cross(p, uWay.xyz)) / (d * len) : 1.0, mid = smoothstep(0.20, 0.95, length(C * vec2(asp, 1.0))) * mix(1.0, smoothstep(0.10, 0.42, side), uTurn.w);
      vA = ok * uWay.w * mid * smoothstep(0.5, 0.30, d / uBox.x) * smoothstep(1.0, 4.5, d) * (0.30 + 0.70 * aSeed.w * aSeed.w) * min(1.0, 3.4 / sqrt(1.0 + L / (big * w))); vQ = vec2(x, position.y);
      gl_Position = ok > 0.5 && vA > 0.002 ? vec4(C, clamp(c.z / max(c.w, 0.6), -1.0, 1.0), 1.0) : vec4(9.0, 9.0, 0.0, 1.0);
    }`;
  // the head is where the speck is now, the thread behind it dies away. uCol.w: how much of what stands behind it a speck covers (dark dust before a white sky)
  const MOTE_FS = /* glsl */`varying vec2 vQ; varying float vA; uniform vec4 uCol; void main() { float a = vA * exp(-vQ.y * vQ.y * 2.6) * mix(1.0, 0.12, smoothstep(0.0, 1.0, vQ.x)); gl_FragColor = vec4(uCol.rgb * a, uCol.w * min(a, 1.0)); }`;
  const PEB_VS = /* glsl */`
    attribute vec4 aSeed; varying vec3 vWorldPos, vNormal; varying float vTone; uniform vec2 uBox;
    void main() {
      vec3 p = mod(aSeed.xyz * uBox.y - cameraPosition + uBox.y * 0.5, uBox.y) - uBox.y * 0.5; float d = length(p), t = uTime * (0.3 + aSeed.w) + aSeed.x * 40.0, s = sin(t), c = cos(t); mat3 r = mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); float e = fract(aSeed.w * 37.0); r = mat3(1.0, 0.0, 0.0, 0.0, cos(t * e), sin(t * e), 0.0, -sin(t * e), cos(t * e)) * r;
      float k = (0.007 + 0.028 * pow(fract(aSeed.w * 91.0), 3.0)) * smoothstep(0.5, 0.42, d / uBox.y) * smoothstep(1.2, 4.0, d); vWorldPos = cameraPosition + p + r * position * k; vNormal = r * normal; vTone = fract(aSeed.w * 13.0); gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
    }`;
  const PEB_FS = /* glsl */`
    varying vec3 vWorldPos, vNormal; varying float vTone; uniform vec3 uRockA, uRockB;
    void main() { vec3 n = normalize(vNormal), c = mix(uRockA, uRockB, 0.3 + 0.7 * vTone); c = c * (uSunCol * max(dot(n, uSun1Dir), 0.0) + ambient(n) + uSun2Col * max(dot(n, uSun2Dir), 0.0)); gl_FragColor = vec4(c, 1.0); }`;
  const COUNT = { low: [520, 90, 3], high: [1500, 260, 6], ultra: [3200, 700, 10] };      // motes, pebbles, pieces of a thread
  // how long the film is open (seconds), for the way (t) and for the turn (turn): a blink at cruise, long with the burner; v units a second, w radians a second.
  // No thread is longer than a fast dive makes it, none is bent by more than 17 degrees. on: standing still there is less to see
  SF.dustFilm = (v, w, boost) => { const t = (0.026 + 0.084 * boost) * (v > 230 ? 230 / v : 1), bend = w * t; return { t, turn: bend > 0.30 ? t * 0.30 / bend : t, on: Math.min(1, v / 22) }; };
  const strip = (n) => { const p = [], ix = []; for (let i = 0; i <= n; i++) { p.push(i / n, -1, 0, i / n, 1, 0); if (i) ix.push(i * 2 - 2, i * 2, i * 2 + 1, i * 2 - 2, i * 2 + 1, i * 2 - 1); } return [p, ix]; };
  class SpaceDust {
    constructor(scene, fxScene, row, rocks) {
      const gfx = SF.gfx, R = dice(4711), seeds = (n) => { const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = R(); return new THREE.InstancedBufferAttribute(a, 4); }, N = COUNT.ultra, c = row.sun.col, m = Math.max(...c), box = { value: new THREE.Vector2(128, 256) }; this.scene = scene; this.fx = fxScene; this.old = new THREE.Vector3(); this.way = new THREE.Vector4(); this.first = true;
      const q = new THREE.InstancedBufferGeometry(); q.setAttribute('aSeed', seeds(N[0])); this.turn = new THREE.Vector4(); this.pieces = 0;
      const C = row.motes || [0.10 + 0.13 * c[0] / m, 0.11 + 0.12 * c[1] / m, 0.13 + 0.12 * c[2] / m, 0]; this.uCol = { value: new THREE.Vector4().fromArray(C) }; this.uDot = { value: 0.002 };
      this.motes = new THREE.Mesh(q, new THREE.ShaderMaterial({ uniforms: { uWay: { value: this.way }, uTurn: { value: this.turn }, uBox: box, uDot: this.uDot, uCol: this.uCol }, vertexShader: MOTE_VS, fragmentShader: MOTE_FS, side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); this.motes.renderOrder = 2;
      const g = SF.spaceRock(1, 1, 4), b = new THREE.InstancedBufferGeometry(); b.setAttribute('position', g.attributes.position); b.setAttribute('normal', g.attributes.normal); b.setIndex(g.index); b.setAttribute('aSeed', seeds(N[1])); b.instanceCount = COUNT.high[1];
      const u = rocks.mat.uniforms; this.stones = new THREE.Mesh(b, new THREE.ShaderMaterial({ uniforms: gfx.sharedUniforms({ uBox: box, uRockA: u.uRockA, uRockB: u.uRockB }), vertexShader: 'uniform float uTime;' + PEB_VS, fragmentShader: gfx.GLSL_COMMON + PEB_FS })); this.stones.name = 'objects';
      for (const o of [this.motes, this.stones]) { o.frustumCulled = false; o.matrixAutoUpdate = false; } fxScene.add(this.motes); scene.add(this.stones);
    }
    // vel: how the camera moves (units a second), turn: how it turns (radians a second, world), boost 0..1, row.dust.y: the height of the layer's middle
    update(camera, vel, turn, boost, row, show, pixels) {
      const n = COUNT[SF.gfx.quality.id] || COUNT.high, p = camera.position, k = Math.exp(-(((p.y - row.dust.y) / 95) ** 2)), v = Math.hypot(vel.x, vel.y, vel.z), w = Math.hypot(turn.x, turn.y, turn.z), g = this.motes.geometry;
      if (this.pieces !== n[2]) { this.pieces = n[2]; const [a, ix] = strip(n[2]); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.setIndex(ix); }
      const F = SF.dustFilm(v, w, boost), t = F.t, f = F.turn, on = F.on;
      this.motes.visible = this.stones.visible = show; this.uDot.value = 2 / pixels; g.instanceCount = Math.round(n[0] * (0.62 + 0.38 * k)); this.stones.geometry.instanceCount = Math.round(n[1] * (0.16 + 0.84 * k)); this.way.set(vel.x * t, vel.y * t, vel.z * t, (0.30 + 0.70 * on) * (0.80 + 0.90 * boost)); this.turn.set(turn.x * f, turn.y * f, turn.z * f, on);
    }
    dispose() { this.fx.remove(this.motes); this.scene.remove(this.stones); for (const o of [this.motes, this.stones]) { o.geometry.dispose(); o.material.dispose(); } }
  }
  SF.SpaceDust = SpaceDust;
})(typeof window !== 'undefined' ? window : globalThis);
