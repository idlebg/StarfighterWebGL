// sf_crystal_view.js — draws the bonus crystals and supply parachutes of sf_crystals.js. Positions, spin and lifetime are the sim's (interpolated between ticks). Sizes come from
// the original crystal records (ships table entries (BONUS << 4) + n in SF_Resources/Graphics: half extents 0.25 x 0.25 x z cells); the original draws its own polygon shapes.
// invented look: cut gems. Eight kinds, told apart from far away by three things at once: colour, outline (the same as on their icons) and the beat of the light inside:
//   1 red tetrahedron, two quick beats · 2 green cube, a slow breath · 3 yellow octahedron, it twinkles · 4 blue dodecahedron, a long swell · 5 magenta icosahedron, three beats ·
//   6 cyan six-sided quartz with points, a flash · 7 orange spike, it flickers like an ember · 8 dark star, hardly any light, now and then a green one
// The eye's ray is broken at the skin and goes on from wall to wall inside (the walls are planes: a handful of divisions); it brings back sky, the glow of the heart and the edges.
(function (root) {
  'use strict';
  const SF = root.SF;
  const P24 = 16777216, MAX = 64, RL = (1 << 20) - 1, WALLS = 20;
  // colours (sRGB), index = rack id 1..8
  SF.CRYSTAL_COLOURS = [null, '#ff3b3b', '#3bff6a', '#ffe23b', '#3b7bff', '#ff3bf0', '#3bf6ff', '#ff9a2b', '#1f6b3a'];

  function star() {
    // stella octangula: two interpenetrating tetrahedra; aSet says which of the two a corner belongs to
    const t = new THREE.TetrahedronGeometry(1, 0), a = t.index ? t.toNonIndexed() : t, b = a.clone();   // r158 polyhedra are already non-indexed
    b.rotateY(Math.PI / 2);
    const pa = a.getAttribute('position').array, pb = b.getAttribute('position').array;
    const pos = new Float32Array(pa.length + pb.length); pos.set(pa, 0); pos.set(pb, pa.length);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSet', new THREE.BufferAttribute(Float32Array.from({ length: pos.length / 3 }, (_, i) => (i < pa.length / 3 ? 0 : 1)), 1)); g.computeVertexNormals();
    return g;
  }
  const lathe = (P, n) => new THREE.LatheGeometry(P.map(([r, y]) => new THREE.Vector2(r, y)), n);
  // flat facets, and the planes they lie in (normal, distance), those of the second body of the star after those of the first
  function cut(g) {
    const f = g.index ? g.toNonIndexed() : g; f.deleteAttribute('uv'); f.computeVertexNormals(); const A = f.getAttribute('position'), S = f.getAttribute('aSet'), sets = [[], []], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), keep = [];
    for (let i = 0; i < A.count; i += 3) { a.fromBufferAttribute(A, i); b.fromBufferAttribute(A, i + 1); c.fromBufferAttribute(A, i + 2); n.copy(b).sub(a).cross(c.clone().sub(a)); if (n.length() < 1e-6) continue; n.normalize(); if (n.dot(a) < 0) n.negate(); const L = sets[S ? S.getX(i) : 0], w = n.dot(a); if (!L.some((q) => q.x * n.x + q.y * n.y + q.z * n.z > 0.9995)) L.push(new THREE.Vector4(n.x, n.y, n.z, w)); keep.push(i); }
    if (!S) f.setAttribute('aSet', new THREE.BufferAttribute(new Float32Array(A.count), 1)); const all = sets[0].concat(sets[1]), count = sets[0].length; while (all.length < WALLS) all.push(new THREE.Vector4(0, 0, 0, 1)); return { geo: f, walls: all, count };
  }

  const GEM_VS = /* glsl */`
    attribute float aSet; varying vec3 vWorldPos, vL, vN; flat varying vec3 vCam, vAx, vAy, vAz; flat varying float vSet, vSeed;
    void main() {
      mat4 m = modelMatrix * instanceMatrix; vec4 p = m * vec4(position, 1.0); vWorldPos = p.xyz; vL = position; vN = normal; vSet = aSet; vSeed = fract(dot(floor(m[3].xz * 0.02), vec2(0.37, 0.71)));
      vCam = (inverse(m) * vec4(cameraPosition, 1.0)).xyz; vAx = m[0].xyz / max(length(m[0].xyz), 1e-5); vAy = m[1].xyz / max(length(m[1].xyz), 1e-5); vAz = m[2].xyz / max(length(m[2].xyz), 1e-5); gl_Position = projectionMatrix * viewMatrix * p;
    }`;
  const GEM_FS = /* glsl */`
    varying vec3 vWorldPos, vL, vN; flat varying vec3 vCam, vAx, vAy, vAz; flat varying float vSet, vSeed; uniform vec4 uWall[${WALLS}]; uniform int uWalls, uKind; uniform vec3 uCol;
    #if SF_TIER > 0
      #define WAYS 3
    #else
      #define WAYS 1
    #endif
    float beat(float t) {                                          // the light inside, 0 .. 1
      if (uKind == 1) { float x = fract(t * 0.75); return exp(-pow((x - 0.12) * 11.0, 2.0)) + exp(-pow((x - 0.36) * 11.0, 2.0)); } if (uKind == 2) return 0.5 + 0.5 * sin(t * 1.5);
      if (uKind == 3) return pow(0.5 + 0.5 * sin(t * 7.3) * sin(t * 4.1 + 1.0), 2.0); if (uKind == 4) return pow(0.5 + 0.5 * sin(t * 1.05), 2.0); if (uKind == 5) { float x = fract(t * 0.62) * 5.0; return x < 3.0 ? pow(sin(fract(x) * 3.14159), 2.0) : 0.0; }
      if (uKind == 6) { float x = fract(t * 0.8); return exp(-x * 7.0) * 1.3; } if (uKind == 7) return 0.45 + 0.30 * sin(t * 9.0) * sin(t * 5.3) + 0.25 * sin(t * 17.0 + 2.0); return exp(-fract(t * 0.33) * 9.0);
    }
    vec3 sky(vec3 d) { vec3 w = vAx * d.x + vAy * d.y + vAz * d.z; w.y = abs(w.y) + 0.03; return skyRefl(normalize(w)); }
    #if SF_TIER > 1
    // ULTRA. What a ray brings back that leaves the stone: the world as the last picture had it, where that shows the place, else the sky
    vec3 outside(vec3 d) { vec3 w = normalize(vAx * d.x + vAy * d.y + vAz * d.z); vec4 s = sceneRefl(vWorldPos, w, 0.0, dither()); return mix(sky(d), s.rgb, s.a); }
    // the fire inside: threads of light that wind round the heart. rgb: its light, m: place in the stone
    vec3 fire(vec3 m, float lit) { vec3 w = m * 3.4 + vSeed * 20.0; for (int i = 0; i < 3 * uOne; i++) w += 0.62 * sin(w.yzx * 1.7 + uTime * vec3(0.53, 0.71, 0.62)); float r = dot(m, m), th = pow(1.0 - abs(sin(w.x * 0.9 + w.z * 0.7)), 7.0); return (uCol * (0.10 + 2.6 * th) + mix(uCol, vec3(1.0), 0.6) * (2.2 * exp(-r * 30.0) + 2.4 * th * th)) * exp(-r * 4.2) * (0.85 + 1.2 * lit); }
    void ultra(vec3 rd, vec3 N, vec3 p0, int a, int b, float lit, float dark) {
      const vec3 ETA = vec3(1.70, 1.78, 1.88); float near_ = 9.0, F = 0.05 + 0.95 * pow(1.0 - clamp(-dot(N, rd), 0.0, 1.0), 5.0), px = (length(dFdx(vL)) + length(dFdy(vL))) * 0.6; vec3 side = N, S = vec3(dot(uSun1Dir, vAx), dot(uSun1Dir, vAy), dot(uSun1Dir, vAz)), soak = exp(-(1.0 - uCol) * 1.35), in_ = vec3(0.0), burn = vec3(0.0);
      for (int i = a; i < b; i++) { float d = uWall[i].w - dot(uWall[i].xyz, p0); if (d > 0.004 && d < near_) { near_ = d; side = uWall[i].xyz; } }
      float cut = 1.0 - smoothstep(0.030, 0.042 + px, near_); vec3 Nb = normalize(N + side * cut * 0.75);      // every edge is ground off: a narrow facet that looks another way
      for (int c = 0; c < 3 * uOne; c++) {                         // red, green and blue are broken by three amounts
        vec3 M = c == 0 ? vec3(1.0, 0.0, 0.0) : c == 1 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0), p = p0, d = refract(rd, Nb, 1.0 / dot(ETA, M)); float left = 1.0, k = 1.0, s_ = dot(soak, M);
        for (int j = 0; j < 5 * uOne; j++) {
          float t = 9.0, e = 9.0; vec3 n = -d, n2 = n; for (int i = a; i < b; i++) { float g = dot(uWall[i].xyz, d); if (g > 1e-4) { float q = (uWall[i].w - dot(uWall[i].xyz, p)) / g; if (q < t) { t = max(q, 0.0); n = uWall[i].xyz; } } }
          if (c == 1 && j < 3) { float h = dither(); for (int i = 0; i < 9 * uOne; i++) burn += fire(p + d * (t * (float(i) + h) / 9.0), lit) * (t / 9.0 * left * k); }
          p += d * t; left *= pow(s_, t); for (int i = a; i < b; i++) { float q = uWall[i].w - dot(uWall[i].xyz, p); if (q > 0.004 && q < e) { e = q; n2 = uWall[i].xyz; } } n = normalize(n + n2 * 0.75 * (1.0 - smoothstep(0.030, 0.050 + px, e)));
          vec3 o = refract(d, -n, dot(ETA, M)); float thr = dot(o, o) > 0.0 ? 1.0 - pow(1.0 - clamp(dot(o, n), 0.0, 1.0), 4.0) : 0.0; if (thr > 0.0) in_ += M * (j < 2 ? outside(o) : sky(o)) * (left * thr * k + 0.0) + M * uCol * left * k * 18.0 * pow(max(dot(o, S), 0.0), 220.0); d = reflect(d, n); k *= 0.72;
        }
      }
      vec3 R = reflect(rd, Nb), pale = mix(uCol, vec3(1.0), 0.55), glint = pow(vec3(max(dot(R, normalize(S + 0.035 * side)), 0.0), max(dot(R, S), 0.0), max(dot(R, normalize(S - 0.035 * side)), 0.0)), vec3(mix(260.0, 60.0, cut)));
      vec3 col = outside(R) * F * 1.2 + (in_ * 0.85 + uCol * (0.34 + 0.30 * lit) + burn * 1.5) * dark * (1.0 - F) + pale * cut * (0.45 + 0.55 * lit) * (0.35 + 0.65 * dark) + glint * (7.0 + 9.0 * cut) * sunVis(vWorldPos, vAy).x;
      gl_FragColor = vec4(mix(col, applyAtmosphereFog(col, vWorldPos), 0.55), 1.0);
    }
    #endif
    void main() {
      vec3 rd = normalize(vL - vCam), N = normalize(vN), p = vL; if (dot(N, rd) > 0.0) N = -N; int a = vSet > 0.5 ? uWalls : 0, b = a + uWalls; float near_ = 9.0;
      #if SF_TIER > 1
        ultra(rd, N, p, a, b, beat(uTime + vSeed * 9.0), uKind == 8 ? 0.30 : 1.0); return;
      #endif
      for (int i = a; i < b; i++) { float d = uWall[i].w - dot(uWall[i].xyz, p); if (d > 0.004 && d < near_) near_ = d; }                                     // how far to the next edge
      float px = (length(dFdx(vL)) + length(dFdy(vL))) * 0.75, line = 1.0 - smoothstep(0.018, 0.034 + px * 1.6, near_), nv = clamp(-dot(N, rd), 0.0, 1.0), F = 0.05 + 0.95 * pow(1.0 - nv, 5.0), lit = beat(uTime + vSeed * 9.0), dark = uKind == 8 ? 0.30 : 1.0;
      vec3 pale = mix(uCol, vec3(1.0), 0.55), col = sky(reflect(rd, N)) * F * 1.3, d = refract(rd, N, 0.56), in_ = vec3(0.0), left = vec3(1.0), soak = exp(-(1.0 - uCol) * 1.5); float heart = 0.0, wires = 0.0, k = 1.0;
      for (int j = 0; j < WAYS; j++) {
        float t = 9.0, e = 9.0; vec3 n = -d; for (int i = a; i < b; i++) { float c = dot(uWall[i].xyz, d); if (c > 1e-4) { float q = (uWall[i].w - dot(uWall[i].xyz, p)) / c; if (q < t) { t = max(q, 0.0); n = uWall[i].xyz; } } }
        vec3 m = p + d * clamp(-dot(p, d), 0.0, t); heart += exp(-dot(m, m) * 34.0) * k; p += d * t; left *= pow(soak, vec3(t)); for (int i = a; i < b; i++) { float q = uWall[i].w - dot(uWall[i].xyz, p); if (q > 0.004) e = min(e, q); } wires += (1.0 - smoothstep(0.0, 0.05 + px, e)) * k;
        vec3 o = refract(d, -n, 1.78); float through = dot(o, o) > 0.0 ? 1.0 - pow(1.0 - clamp(dot(o, n), 0.0, 1.0), 4.0) : 0.0; if (through > 0.0) in_ += sky(o) * left * through * k; d = reflect(d, n); k *= 0.62;
      }
      float glint = pow(max(dot(reflect(rd, N), vec3(dot(uSun1Dir, vAx), dot(uSun1Dir, vAy), dot(uSun1Dir, vAz))), 0.0), 90.0);
      col += (in_ * 0.85 + uCol * (0.16 + 0.20 * nv) + mix(uCol, vec3(1.0), 0.28) * heart * (0.45 + 2.0 * lit) + uCol * wires * 0.42 * (0.6 + lit)) * dark * (1.0 - F) + pale * line * (0.50 + 0.75 * lit) * (0.35 + 0.65 * dark) + pale * glint * 5.0;
      gl_FragColor = vec4(mix(col, applyAtmosphereFog(col, vWorldPos), 0.55), 1.0);      // (they are seen further than the land)
    }`;

  // ULTRA: what the stone gathers it throws on the land below it, in rays that turn with it. A box round the place, drawn over the finished scene: every point asks the depth where it lies
  const SPILL_VS = 'attribute vec4 aAt, aHue; flat varying vec4 vAt, vHue; flat varying mat4 vBack; void main() { vAt = aAt; vHue = aHue; vBack = inverse(viewMatrix); gl_Position = projectionMatrix * viewMatrix * vec4(aAt.xyz + vec3(0.0, -0.42 * aAt.w, 0.0) + position * aAt.w * vec3(1.0, 0.62, 1.0), 1.0); }';
  const SPILL_FS = /* glsl */`
    flat varying vec4 vAt, vHue; flat varying mat4 vBack; uniform sampler2D uDepth, uSceneTex; uniform mat4 uInvProj; uniform vec2 uRes; uniform vec4 uWaterPl; uniform float uTime;
    void main() {
      vec2 uv = gl_FragCoord.xy * uRes; vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, texture(uDepth, uv).r * 2.0 - 1.0, 1.0); v.xyz /= v.w; if (uWaterPl.w > 0.0) { float s = dot(uWaterPl.xyz, v.xyz) + uWaterPl.w; if (s < 0.0) v.xyz *= uWaterPl.w / (uWaterPl.w - s); } vec3 q = (vBack * vec4(v.xyz, 1.0)).xyz - vAt.xyz;      // (the sea is a surface, its bed is not)
      float h = -q.y, R = vAt.w, r = length(q.xz) / R; if (r > 1.0 || h < 0.4 || h > R) discard;
      float a = atan(q.z, q.x) + vHue.w, l = r * 9.0, w = 0.0; vec2 p = vec2(cos(a), sin(a)) * l; for (int i = 0; i < 3; i++) { p += 0.55 * sin(p.yx * 1.6 + vec2(0.0, 1.9) + uTime * 0.35 + float(i)); w += pow(1.0 - abs(sin(p.x + p.y * 0.6 + float(i) * 1.3)), 4.0); }
      float ray = 0.25 + 0.75 * pow(abs(cos(a * 2.5)), 3.0), k = (w * 0.55 * ray + 0.22) * pow(1.0 - r, 1.7) * smoothstep(R, R * 0.3, h) * smoothstep(0.4, 1.6, h); vec3 s = min(textureLod(uSceneTex, uv, 0.0).rgb, vec3(4.0)), c = vHue.rgb * k; gl_FragColor = vec4(c * (s * 3.2 + 0.035), 0.0);
    }`;
  let SPILL = null;
  function spill(scene) {
    const gfx = SF.gfx; if (SPILL) { scene.add(SPILL); return SPILL; } const b = new THREE.BoxGeometry(2, 2, 2), g = new THREE.InstancedBufferGeometry(); g.index = b.index; g.setAttribute('position', b.getAttribute('position')); for (const k of ['aAt', 'aHue']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ uniforms: { uDepth: gfx.fxDepth, uInvProj: gfx.fxInvProj, uRes: gfx.fxRes, uSceneTex: gfx.fxScene3, uWaterPl: gfx.post.dep.uWaterPl, uTime: gfx.U.uTime }, vertexShader: SPILL_VS, fragmentShader: SPILL_FS, side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    SPILL = new THREE.Mesh(g, m); SPILL.frustumCulled = false; SPILL.renderOrder = -2; SPILL.name = 'crystal:spill'; scene.add(SPILL); return SPILL;
  }

  const MATS = [];                                 // shared by every map (no shader recompiles)
  class CrystalView {
    constructor(scene, gfx) {
      this.scene = scene;
      const shapes = [null, new THREE.TetrahedronGeometry(1.08, 0), new THREE.BoxGeometry(1.25, 1.25, 1.25), new THREE.OctahedronGeometry(1.05, 0), new THREE.DodecahedronGeometry(1, 0), new THREE.IcosahedronGeometry(1, 0),
        lathe([[0, -1.15], [0.60, -0.55], [0.60, 0.55], [0, 1.15]], 6), lathe([[0, -0.70], [0.74, -0.70], [0, 1.25]], 4), star()];
      this.meshes = [null]; this.rgb = [null];
      // per type scale (scene units): x/y half extent 0.25 cell, z half extent from the record, x 8 units a cell
      this.scale = [null];
      for (let t = 1; t <= 8; t++) {
        const rec = gfx && gfx.ships[String(48 + t - 1)];
        const hx = rec ? rec.size[0] / P24 : 0.25, hz = rec ? rec.size[2] / P24 : 0.4;
        this.scale.push([Math.max(1.2, Math.min(hx, 0.7) * SF.CELL * 1.1),      // (the star's record is five times as wide as the others: it stays the largest, but a star)
          Math.max(1.2, Math.min(hz, 0.7) * SF.CELL * 1.1)]);
        const col = new THREE.Color(SF.CRYSTAL_COLOURS[t]); if (t === 8) col.setRGB(0.10, 0.55, 0.20);   // the dark star still has to read at dusk
        this.rgb.push([col.r, col.g, col.b]);
        const { geo, walls, count } = cut(shapes[t]);
        const mat = MATS[t] || (MATS[t] = new THREE.ShaderMaterial({ uniforms: SF.gfx.sharedUniforms({ uCol: { value: new THREE.Vector3(col.r, col.g, col.b) }, uWall: { value: walls }, uWalls: { value: count }, uKind: { value: t } }), vertexShader: GEM_VS, fragmentShader: SF.gfx.GLSL_COMMON + GEM_FS }));
        const m = new THREE.InstancedMesh(geo, mat, MAX);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false;
        scene.add(m); this.meshes.push(m);
      }
      this.chute = new THREE.InstancedMesh(SF.supplyChute().toGeometry(1).opaque, MATS[0] || (MATS[0] = SF.gfx.modelMaterial({ emissive: [1.1, 1.0, 0.9] })), 8);
      this.chute.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.chute.count = 0; this.chute.frustumCulled = false;
      SF.gfx.castShadow(this.chute);
      scene.add(this.chute);
      this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
      this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
      this._n = new Int32Array(9); if (SF.gfx.fxScene && SF.gfx.quality && SF.gfx.quality.models > 1) spill(SF.gfx.fxScene);      // (here, so that its shader is known before the first picture)
    }
    _pos(o, a, refX, refY, out) {
      const ix = (o.px + ((o.x - o.px) | 0) * a) / P24, iy = (o.py + ((o.y - o.py) | 0) * a) / P24, iz = (o.pz + (o.z - o.pz) * a) / P24;
      return out.set(SF.sx(SF.unwrapNear(ix, refX)), SF.sy(iz), SF.sz(SF.unwrapNear(iy, refY)));
    }
    update(ships, alpha, refX, refY, time, fx) {
      const n = this._n; n.fill(0); const ultra = !!(fx && SF.gfx.fxScene && SF.gfx.quality && SF.gfx.quality.models > 1), G = ultra ? spill(SF.gfx.fxScene).geometry : SPILL && SPILL.geometry, A = G && G.getAttribute('aAt').array, H = G && G.getAttribute('aHue').array; let ns = 0;
      let nc = 0;
      // T-051 (CLASSIC and MODERN): half as big again, bigger still from far away, and it blinks before it goes
      const X = SF.crystalOptions || {}, easy = !!X.easyCrystals, long = !!X.longCrystals;
      for (const o of ships.items) {
        if (!o.alive) continue;
        const a = o.born ? 0 : alpha;
        if (o.kind === 'bonus') {
          const t = (o.ctype & 7) + 1, mesh = this.meshes[t];
          if (n[t] >= MAX) continue;
          this._pos(o, a, refX, refY, this._p);
          // spin: x_rot around the vertical axis (even types one way, odd the other), plus a slow invented tumble
          const yaw = SF.rotToRad((o.pxr + SF.rotDelta((o.xr - o.pxr) & RL) * a) & RL);
          this._q.setFromEuler(this._e.set(0.35 * Math.sin(time * 1.7 + t), yaw, 0));
          const dist = Math.hypot(this._p.x - SF.sx(refX), this._p.z - SF.sz(refY)), sc = this.scale[t], far = easy ? 1.5 * Math.min(2.2, Math.max(1, dist / (26 * SF.CELL))) : 1;
          let fade = o.shields < 16 && !long ? Math.max(0.15, o.shields / 16) : 1;                 // invented fade-out
          if (long && o.shields < SF.CRYSTAL_BLINK) { const left = o.shields / SF.CRYSTAL_BLINK; fade = Math.sin(time * (26 - 14 * left)) > -0.1 ? 1 : 0.3; if (o.shields < 4) fade *= o.shields / 4; }
          fade *= far;
          this._p.y += sc[1] * 0.5;
          this._m.compose(this._p, this._q, this._s.set(sc[0] * fade, sc[1] * fade, sc[0] * fade));
          mesh.setMatrixAt(n[t]++, this._m);
          if (fx) {                                    // halo, a light on the ground, a few sparkles. Close by the halo makes way for the stone itself
            const c = this.rgb[t], p = this._p, k = fade / far * (0.85 + 0.15 * Math.sin(time * 5 + p.x)) * (easy ? 1.25 : 1), n1 = Math.min(1, dist / 150), h = 0.22 + 0.98 * n1;
            fx.add(p.x, p.y, p.z, { s0: sc[0] * (2.6 + 3.4 * n1) * far, life: 1e-4, c: [c[0] * 1.35 * k * h, c[1] * 1.35 * k * h, c[2] * 1.35 * k * h], type: 2, seed: 0 }); fx.glow(p.x, p.y, p.z, 20, c[0] + 0.05, c[1] + 0.05, c[2] + 0.05, (ultra ? 1.5 : 0.9) * k);
            if (ultra && dist < 420 && ns < MAX) { A.set([p.x, p.y, p.z, 15 * Math.min(1.4, far)], ns * 4); const q = 0.75 * k / (0.35 + 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2]); H.set([c[0] * q + 0.03, c[1] * q + 0.03, c[2] * q + 0.03, yaw], ns++ * 4); }      // (green is bright, blue is dark: all light the land alike)
            if (Math.random() < 0.10) fx.add(p.x + (Math.random() - 0.5) * 3, p.y + (Math.random() - 0.5) * 3, p.z + (Math.random() - 0.5) * 3, { v: [0, 1.2, 0], s0: 0.9, s1: 0.2, life: 0.6, c: [c[0] * 4 + 0.6, c[1] * 4 + 0.6, c[2] * 4 + 0.6], type: 3 });
          }
        } else if (o.kind === 'parachute' && nc < 8) {
          this._pos(o, a, refX, refY, this._p);
          this._q.setFromEuler(this._e.set(0.06 * Math.sin(time * 1.3 + nc), SF.rotToRad(o.xr), 0.07 * Math.sin(time * 1.1 + nc * 2)));      // (it swings a little)
          this._m.compose(this._p, this._q, this._s.set(1, 1, 1));
          this.chute.setMatrixAt(nc++, this._m); if (fx) { const b = Math.pow(0.5 + 0.5 * Math.sin(time * 5.2), 6); fx.add(this._p.x, this._p.y + 3.7, this._p.z, { s0: 2.5 + 3 * b, life: 1e-4, c: [2.4 * b, 1.6 * b, 0.4 * b], type: 2, seed: 0 }); fx.glow(this._p.x, this._p.y + 4, this._p.z, 16, 1.0, 0.75, 0.3, 0.3 + 1.0 * b); }
        }
      }
      for (let t = 1; t <= 8; t++) { const m = this.meshes[t]; m.count = n[t]; m.instanceMatrix.needsUpdate = true; }
      if (G) { G.instanceCount = ns; SPILL.visible = ns > 0; if (ns) for (const k of ['aAt', 'aHue']) G.getAttribute(k).needsUpdate = true; }
      this.chute.count = nc; this.chute.instanceMatrix.needsUpdate = true;
    }
    hideAll(v) { for (let t = 1; t <= 8; t++) this.meshes[t].visible = v; this.chute.visible = v; }
    dispose() {
      for (let t = 1; t <= 8; t++) { const m = this.meshes[t]; this.scene.remove(m); m.geometry.dispose(); m.dispose(); }
      this.scene.remove(this.chute); this.chute.geometry.dispose(); this.chute.dispose();
    }
  }
  SF.CrystalView = CrystalView;

  // the supplies on their parachute (invented): twelve gores, orange and white, a hole on top, lines, a chest in its straps with a lamp. Units: scene units, the chest stands on 0
  SF.supplyChute = function () {
    const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: { base: 'friend' }, seed: 9, age: 0.3 }), N = 12, R = [[0.7, 12.4], [2.4, 12.1], [3.9, 11.2], [4.9, 9.8], [5.1, 8.8]], ORANGE = [0.93, 0.42, 0.07], WHITE = [0.86, 0.85, 0.80];
    const at = (i, j, d) => { const a = i / N * 2 * Math.PI, puff = i % 1 ? 1.055 : 1, r = R[j][0] * puff - (d || 0); return [Math.cos(a) * r, R[j][1] - (d || 0) - (j === R.length - 1 && i % 1 ? 0.35 : 0), Math.sin(a) * r]; };
    for (let i = 0; i < N; i++) for (const [u, v] of [[i, i + 0.5], [i + 0.5, i + 1]]) for (let j = 0; j + 1 < R.length; j++) { k.mat(i & 1 ? WHITE : ORANGE, j === 3 ? 0.94 : 1); k._q(at(v, j + 1), at(u, j + 1), at(u, j), at(v, j)); k.mat(i & 1 ? WHITE : ORANGE, 0.42); k._q(at(u, j + 1, 0.05), at(v, j + 1, 0.05), at(v, j, 0.05), at(u, j, 0.05)); }
    for (let i = 0; i < N; i += k.lod ? 2 : 1) { const p = at(i, R.length - 1), s = Math.sign; k.tube(p, [s(p[0]) * 0.55, 4.6, s(p[2]) * 0.55], 0.030, 0.030, 4, [0.75, 0.74, 0.70], false); } k.tube([0, 4.7, 0], [0, 4.45, 0], 0.85, 0.85, 8, 'iron'); for (const [x, z] of [[-1.4, -1.4], [1.4, -1.4], [1.4, 1.4], [-1.4, 1.4]]) k.tube([x * 0.5, 4.5, z * 0.5], [x, 3.25, z], 0.05, 0.05, 5, 'rubber');
    k.block(-1.6, 0.15, -1.6, 1.6, 3.2, 1.6, { size: 1.6, trim: 0.22, mat: 'hull2', trimMat: 'dark' }); for (const s of [-0.75, 0.75]) { k.slab(s - 0.14, 0.05, -1.72, s + 0.14, 3.32, 1.72, 0.03, 'line'); } k.slab(-1.72, 1.45, -1.72, 1.72, 1.75, 1.72, 0.03, 'dark'); for (const [f, p] of [['+z', [0, 0, 1.72]], ['-z', [0, 0, -1.72]], ['+x', [1.72, 0, 0]], ['-x', [-1.72, 0, 0]]]) k.on(p, f, () => { k.mat([0.90, 0.88, 0.80]); k._q([-0.55, 1.95, 0.02], [0.55, 1.95, 0.02], [0.55, 2.95, 0.02], [-0.55, 2.95, 0.02]); k.mat(ORANGE); k._q([-0.12, 2.05, 0.04], [0.12, 2.05, 0.04], [0.12, 2.85, 0.04], [-0.12, 2.85, 0.04]); k._q([-0.42, 2.33, 0.04], [0.42, 2.33, 0.04], [0.42, 2.57, 0.04], [-0.42, 2.57, 0.04]); });
    k.beacon(0, 3.3, 0, 'amber'); return mb;
  };
})(window);
