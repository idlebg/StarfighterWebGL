// sf_taa.js — the picture over time (ULTRA). Every frame looks at the scene from a slightly shifted pixel raster; the frames
// are laid over each other where things were a moment ago, so edges, grass, soft shadows and all noisy light become calm and
// finer than one frame can be. Nothing is smeared: what does not fit into the colours around a pixel now is cut back.
// It keeps three things of the last frame, which make light possible that one frame alone does not know:
//   uPrev   the last finished picture in linear light with the depth in A (mip chain: blurred for rough mirrors and for uGI)
//   uGI     half size: rgb = light that lit surfaces in the picture throw on their neighbours, A = how open a place is
//   velocity of everything that moved by itself (ships, rubble, the cockpit): collected here from the scene, nobody has to
//           register. Exempt is the group named 'objects' (buildings stand still)
// Shaders ask with bounce(), sceneRefl(), contact() (sf_light.js). After a jump of the camera (gfx.cut = true, or more than 30
// units in a frame) the frame is drawn twice, so that the first picture already has its light. invented look.
(function (root) {
  'use strict';
  const SF = root.SF, gfx = SF.gfx, U = gfx.U, M4 = () => new THREE.Matrix4(), v = (x) => ({ value: x }), SPAN = 256 * SF.CELL;
  Object.assign(U, { uPrev: v(null), uGI: v(null), uPrevVP: v(M4()), uPrevK: v(new THREE.Vector4(1, 1, 0, 0)) });

  // the movers: where every corner was one frame ago
  const VEL_VS = /* glsl */`
    uniform mat4 uCurVP, uPrevVP; uniform highp sampler2D uPM; uniform int uBase; varying vec4 vC, vP; varying float vZ;
    void main() {
      mat4 m = modelMatrix; int k = uBase;
      #ifdef USE_INSTANCING
        m = modelMatrix * instanceMatrix; k += gl_InstanceID;
      #endif
      ivec2 t = ivec2((k % 64) * 4, k / 64); mat4 pm = mat4(texelFetch(uPM, t, 0), texelFetch(uPM, t + ivec2(1, 0), 0), texelFetch(uPM, t + ivec2(2, 0), 0), texelFetch(uPM, t + ivec2(3, 0), 0));
      vec4 wp = m * vec4(position, 1.0), vp = viewMatrix * wp; vC = uCurVP * wp; vP = uPrevVP * (pm * vec4(position, 1.0)); vZ = -vp.z; gl_Position = projectionMatrix * vp;
    }`;
  const VEL_FS = /* glsl */`
    uniform highp sampler2D uDepth; uniform mat4 uInvProj; varying vec4 vC, vP; varying float vZ;
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy); vec2 s = vec2(textureSize(uDepth, 0)); vec4 q = uInvProj * vec4((gl_FragCoord.xy / s) * 2.0 - 1.0, texelFetch(uDepth, p, 0).r * 2.0 - 1.0, 1.0);
      if (vZ > -q.z / q.w + 0.03 + vZ * 0.012) discard;                // something stands in front
      gl_FragColor = vec4((vC.xy / vC.w - vP.xy / vP.w) * 0.5, 1.0, 1.0);
    }`;
  // the average over time. uJit: where in its pixel this frame looked (pixels); uK: share of the new frame, 1 = there is a last one
  const RESOLVE_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uT, uHist, uVel; uniform mat4 uCurP, uPrevP; uniform vec4 uK; uniform vec2 uJit;
    DEPTH
    vec3 enc(vec3 c) { c = max(c, 0.0); c /= 1.0 + max(c.r, max(c.g, c.b)); return vec3(dot(c, vec3(0.25, 0.5, 0.25)), (c.r - c.b) * 0.5, dot(c, vec3(-0.25, 0.5, -0.25))); }
    vec3 dec(vec3 y) { vec3 c = max(vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z), 0.0); return c / max(1.0 - max(c.r, max(c.g, c.b)), 1.0 / 400.0); }
    vec3 hist(vec2 uv) {                                             // Catmull-Rom in five looks: moving pictures stay sharp
      vec2 s = 1.0 / uPx, p = uv * s, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2, a = (c - 1.0) * uPx, b = (c + w2 / w12) * uPx, d = (c + 2.0) * uPx;
      vec4 r = vec4(texture(uHist, b).rgb, 1.0) * (w12.x * w12.y) + vec4(texture(uHist, vec2(b.x, a.y)).rgb, 1.0) * (w12.x * w0.y) + vec4(texture(uHist, vec2(a.x, b.y)).rgb, 1.0) * (w0.x * w12.y) + vec4(texture(uHist, vec2(d.x, b.y)).rgb, 1.0) * (w3.x * w12.y) + vec4(texture(uHist, vec2(b.x, d.y)).rgb, 1.0) * (w12.x * w3.y);
      return max(r.rgb / r.a, 0.0);
    }
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy), lim = textureSize(uT, 0) - 1, n = p; float zn = 2.0;
      vec3 cur = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0); float ws = 0.0, calm = 1.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        ivec2 q = clamp(p + ivec2(x, y), ivec2(0), lim); vec4 c4 = texelFetch(uT, q, 0); vec3 c = enc(c4.rgb); calm = max(calm, min(c4.a, 1.8)); vec2 d = vec2(float(x), float(y)) + uJit; float w = exp(-2.2 * dot(d, d)); cur += c * w; ws += w; m1 += c; m2 += c * c;
        float z = texelFetch(uDepth, q, 0).r; if (z < zn) { zn = z; n = q; }      // the nearest thing round here gives the motion: outlines travel with their ship
      }
      cur /= ws; m1 /= 9.0; vec3 sd = sqrt(max(m2 / 9.0 - m1 * m1, 0.0));
      vec4 mv = texelFetch(uVel, n, 0); vec2 vel = mv.xy; vec3 P = texelPos(n);
      if (mv.z < 0.5) { vec4 a = uCurP * vec4(P, 1.0), b = uPrevP * vec4(P, zn < 0.999999 ? 1.0 : 0.0);      // (the sky is endlessly far: only the turn of the camera moves it)
        vel = (a.xy / a.w - b.xy / b.w) * 0.5; }
      vec2 h = vUv - vel; float fast = length(vel / uPx), k = uK.x;
      if (uK.y < 0.5 || h.x < 0.0 || h.y < 0.0 || h.x > 1.0 || h.y > 1.0) { gl_FragColor = vec4(dec(cur), 1.0); return; }
      vec3 H = enc(hist(h)), e = sd * mix(1.35, 0.9, clamp(fast * 0.05, 0.0, 1.0)) + 0.0015, d = H - m1, a = abs(d / e); float ma = max(a.x, max(a.y, a.z)); if (ma > 1.0) H = m1 + d / ma;
      k = mix(k, 0.18, clamp((fast - 2.0) * 0.03, 0.0, 1.0)); if (mv.z > 0.5) k = max(k, 0.14); k = max(k, (calm - 1.0) * 0.42);      // (leaves and blades in the wind: sf_light.js, RESTLESS)
      gl_FragColor = vec4(min(dec(mix(H, cur, k)), vec3(400.0)), 1.0);
    }`;
  const KEEP_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uT;
    DEPTH
    void main() { vec4 p = uInvProj * vec4(vec3(vUv, texture(uDepth, vUv).r) * 2.0 - 1.0, 1.0); gl_FragColor = vec4(min(max(texture(uT, vUv).rgb, 0.0), vec3(48.0)), -p.z / p.w); }`;      // the bed under water, not its surface: contact() is asked for the bed too
  // half size: the flat normal of the surface (view space) and its depth
  const NZ_FS = /* glsl */`
    varying vec2 vUv;
    DEPTH
    void main() {
      ivec2 c = ivec2(gl_FragCoord.xy) * 2; vec3 P = texelPos(c), r = texelPos(c + ivec2(1, 0)) - P, l = P - texelPos(c - ivec2(1, 0)), u = texelPos(c + ivec2(0, 1)) - P, d = P - texelPos(c - ivec2(0, 1));
      vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d)); gl_FragColor = vec4(N, -P.z);
    }`;
  // light and occlusion from what the picture shows: in three directions the surface near by is walked, every step covers a part
  // of the half circle over the point (32 fields, a bit each: Therrien's visibility bitmask); a field that is covered for the
  // first time brings the light of the thing that covers it. Things are taken as 'thick' as said, so light passes behind a mast
  const GI_FS = /* glsl */`
    varying vec2 vUv; uniform highp sampler2D uNZ, uPrev; uniform vec4 uV; uniform float uFrame; uniform vec2 uHalf;      // uV: 1 / P00, 1 / P11, P11
    float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
    int pop(uint x) { x = x - ((x >> 1u) & 0x55555555u); x = (x & 0x33333333u) + ((x >> 2u) & 0x33333333u); x = (x + (x >> 4u)) & 0x0f0f0f0fu; return int((x * 0x01010101u) >> 24u); }
    uint span(float a, float b) { a = clamp(a, 0.0, 1.0); b = clamp(b, 0.0, 1.0); int i = int(floor(a * 32.0)), n = int(ceil((b - a) * 32.0)); n = min(n, 32 - i); return n <= 0 ? 0u : (n > 31 ? 0xffffffffu : ((1u << uint(n)) - 1u) << uint(i)); }
    vec3 at(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uV.xy * z, -z); }
    void main() {
      ivec2 c = ivec2(gl_FragCoord.xy), lim = ivec2(uHalf) - 1; vec4 g = texelFetch(uNZ, c, 0); float z = g.w; if (z > 1500.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
      vec3 P = at(vUv, z), N = g.xyz, V = normalize(-P); P += N * (z * 0.0015); float n0 = ign(gl_FragCoord.xy + 5.588238 * uFrame), n1 = ign(gl_FragCoord.yx + 3.7 + 7.238 * uFrame), asp = uHalf.y / uHalf.x;
      float R = clamp(z * 0.42, 1.2, 90.0), sr = min(R * uV.z / z * 0.5, 0.42), thick = clamp(z * 0.035, 0.25, 14.0), occ = 0.0; vec3 sum = vec3(0.0);
      for (int s = 0; s < 3; s++) {
        float a = (float(s) + n0) * 1.04719755; vec2 om = vec2(cos(a), sin(a)); vec3 D = vec3(om, 0.0), ax = normalize(cross(D, V)), pn = N - ax * dot(N, ax), T = cross(V, ax); float pl = max(length(pn), 1e-4), gam = atan(dot(pn, T), dot(pn, V)); uint mask = 0u;
        for (int side = 0; side < 2; side++) {
          float sg = side == 0 ? -1.0 : 1.0;
          for (int j = 0; j < 9; j++) {
            float t = (float(j) + n1) / 9.0; t = t * t; vec2 uv = vUv + om * vec2(asp, 1.0) * (sg * (sr * t + (float(j) + 1.0) / uHalf.y)); if (min(uv.x, uv.y) < 0.0 || max(uv.x, uv.y) > 1.0) break;
            ivec2 q = ivec2(uv * uHalf); float sz = texelFetch(uNZ, clamp(q, ivec2(0), lim), 0).w; vec3 S = at((vec2(q) + 0.5) / uHalf, sz), d = S - P, b = d - V * thick; float l = length(d); if (l > R * 1.6) continue;
            float h0 = atan(dot(d, T), dot(d, V)), h1 = atan(dot(b, T), dot(b, V)); vec2 h = (vec2(min(h0, h1), max(h0, h1)) - gam) / 3.14159265 + 0.5;      // the angle over the surface, 0 .. 1
            uint m = span(h.x, h.y), fresh = m & ~mask; mask |= m; if (fresh == 0u) continue;
            vec3 L = d / max(l, 1e-4); float w = float(pop(fresh)) / 32.0 * max(dot(N, L), 0.0); if (w <= 0.0) continue;
            vec3 sn = texelFetch(uNZ, clamp(q, ivec2(0), lim), 0).xyz; sum += min(textureLod(uPrev, uv, clamp(1.0 + 4.5 * t, 1.0, 5.0)).rgb, vec3(10.0)) * (w * pl * smoothstep(-0.15, 0.35, dot(sn, -L)) * (1.0 - smoothstep(R, R * 1.6, l)));
          }
        }
        occ += float(pop(mask)) / 32.0;
      }
      gl_FragColor = vec4(sum / 3.0 * 1.5708, 1.0 - occ / 3.0);
    }`;
  const GIT_FS = /* glsl */`
    varying vec2 vUv; uniform highp sampler2D uNZ, uNZ0; uniform sampler2D uT, uHist; uniform mat4 uPrevP; uniform vec4 uV; uniform vec2 uHalf; uniform float uOn;
    void main() {
      ivec2 c = ivec2(gl_FragCoord.xy), lim = ivec2(uHalf) - 1; vec4 cur = texelFetch(uT, c, 0), lo = cur, hi = cur, m = cur; float z = texelFetch(uNZ, c, 0).w, w = 1.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { if (x == 0 && y == 0) continue; vec4 q = texelFetch(uT, clamp(c + ivec2(x, y), ivec2(0), lim), 0); lo = min(lo, q); hi = max(hi, q); }
      vec4 q = uPrevP * vec4((vUv * 2.0 - 1.0) * uV.xy * z, -z, 1.0); vec2 uv = q.xy / q.w * 0.5 + 0.5; float k = 1.0;
      if (uOn > 0.5 && min(uv.x, uv.y) > 0.0 && max(uv.x, uv.y) < 1.0) { float z0 = texture(uNZ0, uv).w; k = mix(0.07, 1.0, smoothstep(0.02, 0.06, abs(z0 - q.w) / q.w)); }
      vec4 old = texture(uHist, uv), pad = (hi - lo) * 0.35 + 0.01; gl_FragColor = mix(clamp(old, lo - pad, hi + pad), cur, k);
    }`;
  const GIB_FS = /* glsl */`
    varying vec2 vUv; uniform highp sampler2D uNZ; uniform sampler2D uT; uniform vec2 uHalf; uniform float uStep;
    void main() {
      ivec2 c = ivec2(gl_FragCoord.xy), lim = ivec2(uHalf) - 1, st = ivec2(int(uStep)); vec4 g = texelFetch(uNZ, c, 0), s = texelFetch(uT, c, 0); float w = 1.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        if (x == 0 && y == 0) continue; ivec2 p = clamp(c + ivec2(x, y) * st, ivec2(0), lim); vec4 h = texelFetch(uNZ, p, 0); float k = (x == 0 || y == 0 ? 0.6 : 0.36) * exp(-abs(h.w - g.w) / (g.w * 0.012 * uStep + 0.02) ) * pow(max(dot(h.xyz, g.xyz), 0.0), 8.0); s += texelFetch(uT, p, 0) * k; w += k;
      }
      gl_FragColor = s / w;
    }`;

  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = (i / b) | 0; } return r; }, JIT = [], STILL = [0, 0]; for (let i = 1; i <= 16; i++) JIT.push([halton(i, 2) - 0.5, halton(i, 3) - 0.5]);

  class Taa {
    constructor(post) {
      const mk = post.mk, D = post.dep, g = (s) => s.replace('DEPTH', post.GLSL_DEPTH), half = v(new THREE.Vector2()), uV = v(new THREE.Vector4()), nz = v(null), nz0 = v(null), prevP = v(M4());
      this.post = post; this.u = { half, uV, nz, nz0, prevP };
      this.mVel = new THREE.ShaderMaterial({ uniforms: { uCurVP: v(M4()), uPrevVP: v(M4()), uPM: v(null), uBase: v(0), uDepth: D.uDepth, uInvProj: D.uInvProj }, vertexShader: VEL_VS, fragmentShader: VEL_FS, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
      this.mVel.onBeforeRender = (r, s, c, geo, o) => { this.mVel.uniforms.uBase.value = o.userData.velAt | 0; this.mVel.uniformsNeedUpdate = true; };
      gfx.early(this.mVel, { inst: true });
      this.mResolve = mk(g(RESOLVE_FS), Object.assign({ uT: v(null), uHist: v(null), uVel: v(null), uCurP: v(M4()), uPrevP: prevP, uK: v(new THREE.Vector4(0.08, 0, 0, 0)), uJit: v(new THREE.Vector2()) }, D));
      this.mKeep = mk(g(KEEP_FS), Object.assign({ uT: v(null) }, D)); this.mNZ = mk(g(NZ_FS), Object.assign({}, D));
      this.mGI = mk(GI_FS, { uNZ: nz, uPrev: U.uPrev, uV, uFrame: v(0), uHalf: half }); this.mGIT = mk(GIT_FS, { uNZ: nz, uNZ0: nz0, uT: v(null), uHist: v(null), uPrevP: prevP, uV, uHalf: half, uOn: v(0) }); this.mGIB = mk(GIB_FS, { uNZ: nz, uT: v(null), uHalf: half, uStep: v(1) });
      this.vp = M4(); this.vp0 = M4(); this.pos0 = new THREE.Vector3(1e9, 0, 0); this.shift = new THREE.Vector3(); this.ok = false; this.n = 0; this._m = M4(); this._p = new THREE.Vector3();
      this.tracks = new Map(); this.list = []; this.pm = new Float32Array(256 * 32 * 4); const t = this.pmTex = new THREE.DataTexture(this.pm, 256, 32, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; this.mVel.uniforms.uPM.value = t;
    }
    dispose() { for (const k of ['hist', 'nz', 'gi']) if (this[k]) for (const t of this[k]) t.dispose(); for (const k of ['prev', 'vel']) if (this[k]) this[k].dispose(); this.hist = this.nz = this.gi = this.prev = this.vel = null; U.uPrev.value = U.uGI.value = null; U.uPrevK.value.z = 0; this.ok = false; }
    resize(w, h) {
      this.dispose(); if (!gfx.quality.taa) return; const H = THREE.HalfFloatType, T = (a, b, o) => new THREE.WebGLRenderTarget(a, b, Object.assign({ type: H, depthBuffer: false }, o)), N = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, hw = w >> 1, hh = h >> 1;
      this.w = w; this.h = h; this.hist = [T(w, h), T(w, h)]; this.vel = T(w, h, N); this.prev = T(w, h, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      this.nz = [T(hw, hh, Object.assign({}, N, { type: THREE.FloatType })), T(hw, hh, Object.assign({}, N, { type: THREE.FloatType }))]; this.gi = [T(hw, hh), T(hw, hh), T(hw, hh), T(hw, hh)]; this.u.half.value.set(hw, hh); U.uPrevK.value.set(1 / w, 1 / h, 0, 0);
    }
    // before the scene: is there a last frame that fits, and where does this one look. film: the photo mode (sf_photo.js) moves the
    // camera itself and averages its exposures itself; it takes the last picture for mirrors and bounce light and new noise every time
    begin(camera, film) {
      const P = camera.position, d = this.shift, s = (a) => Math.round(a / SPAN) * SPAN; camera.updateMatrixWorld(); this.n = (this.n + 1) % 1024;
      d.set(s(this.pos0.x - P.x), 0, s(this.pos0.z - P.z)); if (Math.abs(d.x) > SPAN * 3) d.set(0, 0, 0);      // over the edge of the map the world starts again: the same place has other numbers
      const jump = this._p.copy(P).add(d).distanceToSquared(this.pos0) > 900 || gfx.cut || !this.ok; gfx.cut = false; if (jump) { this.ok = false; this.fresh = true; }
      this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); if (jump) this.vp0.copy(this.vp); else if (d.x || d.z) this.vp0.multiply(this._m.makeTranslation(d.x, d.y, d.z));
      U.uPrevVP.value.copy(this.vp0); U.uPrevK.value.z = jump ? 0 : 1; this.u.prevP.value.multiplyMatrices(this.vp0, camera.matrixWorld); this.mResolve.uniforms.uCurP.value.copy(camera.projectionMatrix);
      U.uShadowE.value.w = film ? this.n : this.n % 64;      // the noise of soft shadows and mirrors: new in every picture
      const j = film ? STILL : JIT[this.n & 15], e = camera.projectionMatrix.elements; if (film) this.fresh = true; this.j = j; this.e8 = e[8]; this.e9 = e[9]; e[8] += 2 * j[0] / this.w; e[9] += 2 * j[1] / this.h; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); return jump;
    }
    straight(camera) { const e = camera.projectionMatrix.elements; e[8] = this.e8; e[9] = this.e9; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }
    // everything that has moved by itself since the last frame, with the place it had then
    collect(scene) {
      const L = this.list, D = this.pm, T = this.tracks, sx = this.shift.x, sz = this.shift.z; let at = 0; L.length = 0;
      const put = (a, i) => { D.set(a.subarray(i * 16, i * 16 + 16), at * 16); at++; };
      const see = (o) => {
        if (!o.isMesh || !o.geometry || o === gfx.sky) return; const inst = o.isInstancedMesh, n = inst ? o.count : 1; if (!n || at + n > 2048) return; const cur = inst ? o.instanceMatrix.array : o.matrixWorld.elements; let t = T.get(o.id), moved = false;
        if (!t || t.a.length < n * 16) { t = { a: new Float32Array(Math.max(n, inst ? 16 : 1) * 16), n: 0, seen: 0 }; T.set(o.id, t); }
        if (t.n && t.seen === this.n - 1) for (let i = 0; i < n * 16; i++) if (t.a[i] !== Math.fround(cur[i])) { moved = true; break; }
        if (moved) {
          o.userData.velAt = at; o.layers.enable(3); L.push(o); const A = t.a, near = (i, k) => { const x = cur[i * 16 + 12] + sx - A[k * 16 + 12], y = cur[i * 16 + 13] - A[k * 16 + 13], z = cur[i * 16 + 14] + sz - A[k * 16 + 14]; return x * x + y * y + z * z; };
          for (let i = 0; i < n; i++) {
            let k = i, b = i < t.n ? near(i, i) : 1e9; if (inst && b > 9 && t.n <= 128) { b = 900; k = -1; for (let q = 0; q < t.n; q++) { const e = near(i, q); if (e < b) { b = e; k = q; } } }      // the list was sorted anew: the nearest one is the same ship
            if (k < 0 || b > 900) { D.set(cur.subarray ? cur.subarray(i * 16, i * 16 + 16) : cur, at * 16); at++; } else { put(A, k); D[at * 16 - 4] -= sx; D[at * 16 - 2] -= sz; }
          }
        }
        if (inst) t.a.set(cur.subarray(0, n * 16)); else t.a.set(cur); t.n = n; t.seen = this.n;
      };
      const walk = (o) => { if (!o.visible || o.name === 'objects') return; see(o); const c = o.children; for (let i = 0; i < c.length; i++) walk(c[i]); }; walk(scene);
      if ((this.n & 255) === 0) for (const [id, t] of T) if (t.seen !== this.n) T.delete(id); if (at) this.pmTex.needsUpdate = true;
    }
    velocity(r, scene, camera) {
      this.collect(scene); const ca = r.getClearAlpha(), ac = r.autoClear, po = scene.overrideMaterial, m = this.mVel.uniforms; r.setRenderTarget(this.vel); r.setClearAlpha(0); r.clear(true, false, false); r.setClearAlpha(ca); if (this.ok && gfx.air && gfx.air.motion) gfx.air.motion(r, this); if (!this.list.length || !this.ok) return;
      m.uCurVP.value.copy(this.vp); m.uPrevVP.value.copy(this.vp0); const mask = camera.layers.mask; camera.layers.set(3); scene.overrideMaterial = this.mVel; r.autoClear = false;
      r.render(scene, camera); r.autoClear = ac; scene.overrideMaterial = po; camera.layers.mask = mask; for (const o of this.list) o.layers.disable(3);
    }
    resolve(r, tex) {
      const u = this.mResolve.uniforms, H = this.hist; u.uT.value = tex; u.uHist.value = H[0].texture; u.uVel.value = this.vel.texture; u.uK.value.set(0.08, this.fresh ? 0 : 1, 0, 0); this.fresh = false; u.uJit.value.set(this.j[0], this.j[1]); this.post.pass(r, this.mResolve, H[1]); this.hist = [H[1], H[0]]; return H[1].texture;
    }
    // after the picture is put together: keep it, and gather its light for the next frame
    keep(r, tex, camera) {
      const P = this.post, p = camera.projectionMatrix.elements, U1 = this.u, N = this.nz, G = this.gi; this.mKeep.uniforms.uT.value = tex; P.pass(r, this.mKeep, this.prev); U.uPrev.value = this.prev.texture;
      U1.nz0.value = N[0].texture; P.pass(r, this.mNZ, N[1]); U1.nz.value = N[1].texture; this.nz = [N[1], N[0]]; U1.uV.value.set(1 / p[0], 1 / p[5], p[5], 0);
      this.mGI.uniforms.uFrame.value = U.uShadowE.value.w; P.pass(r, this.mGI, G[0]);
      const t = this.mGIT.uniforms, b = this.mGIB.uniforms; t.uT.value = G[0].texture; t.uHist.value = G[1].texture; t.uOn.value = this.ok ? 1 : 0; P.pass(r, this.mGIT, G[2]); this.gi = [G[0], G[2], G[1], G[3]];
      b.uT.value = G[2].texture; b.uStep.value = 1; P.pass(r, this.mGIB, G[0]); b.uT.value = G[0].texture; b.uStep.value = 3; P.pass(r, this.mGIB, G[3]); U.uGI.value = G[3].texture;
      this.vp0.copy(this.vp); this.pos0.copy(camera.position); this.ok = true;
    }
  }
  SF.Taa = Taa;
})(window);
