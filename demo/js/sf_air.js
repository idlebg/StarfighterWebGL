// sf_air.js — what stands in the air: clouds with a volume, on every level the same ones. LOW and HIGH look at them with fewer
// steps through a smaller picture, ULTRA with many; one can fly through them, and their shade lies on land and sea.
//   gfx.air.setClouds(list)   the map's own cloud objects (id 60) join the world's clouds: [{ x, z }] scene positions
//   gfx.air.stats()           sizes and steps, for tests and the bench
//   gfx.air.other             a material that is drawn in the place of the clouds where there are none (the dust of space, sf_space_belt.js)
// How it is made. A map of the whole world (256², it repeats like the world every 2048 units) says how high a cloud stands over
// every place; its bases are flat and lie at one height (SF.AIR_LOOK, sf_sky.js), its top follows the size of the cloud. A noise
// volume (128³, made here on the card) roughens it: big billows, small ones, torn edges below. A second volume over the whole world
// holds how much sun, sky and ground light gets to every place inside: looked up once a step, so light is cheap. It is made anew
// only when the sun or the world changes; the wind moves everything together.
//   uCloudVol: height of the bases, height of the layer (0 = no clouds), how far the wind has carried them (x, z)
//   uCloudK:   light a unit of cloud takes away, how rough the outline is, how soft its edge, how deep it is torn (units)
// invented look: the original has cloud sprites only.
(function (root) {
  'use strict';
  const SF = root.SF, gfx = SF.gfx, U = gfx.U, v = (x) => ({ value: x }), M4 = () => new THREE.Matrix4(), V4 = (a, b, c, d) => new THREE.Vector4(a || 0, b || 0, c || 0, d || 0), SPAN = 256 * SF.CELL, MAP = 256, OWN = 160;
  Object.assign(U, { uCloudVol: v(V4(140, 0, 0, 0)), uCloudK: v(V4(0.06, 30, 10, 9)), uWeather: v(null), uNoise3: v(null), uCloudLight: v(null) });

  const HASH = /* glsl */`
    vec3 hash3(ivec3 p) { uvec3 q = uvec3(p) * 1664525u + 1013904223u; q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y; q ^= q >> 16u; q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y; return vec3(q) * (1.0 / 4294967295.0); }`;
  // the noise volume, one slice a pass. R: billows, round domes with creases between them like a cauliflower (cells of 1/4, 1/8, 1/16), G: soft
  // waves, B: small billows (1/8, 1/16, 1/32)
  const NOISE_FS = /* glsl */`
    varying vec2 vUv; uniform float uZ;
    ${HASH}
    float puffs(vec3 p, int n) {
      p *= float(n); ivec3 i = ivec3(floor(p)); vec3 f = p - vec3(i); float m = 1.0;
      for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec3 o = ivec3(x, y, z); vec3 d = vec3(o) + hash3((i + o + n) % n + n * 7) - f; m = min(m, dot(d, d)); }
      return 1.0 - m * 1.2;
    }
    float waves(vec3 p, int n) {
      p *= float(n); ivec3 i = ivec3(floor(p)); vec3 f = p - vec3(i), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); float r = 0.0;
      for (int k = 0; k < 8; k++) { ivec3 o = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 g = hash3((i + o) % n + n * 13) * 2.0 - 1.0, w = mix(1.0 - u, u, vec3(o)); r += dot(g, f - vec3(o)) * w.x * w.y * w.z; }
      return r;
    }
    void main() {
      vec3 p = vec3(vUv, uZ); float a = puffs(p, 4) * 0.60 + puffs(p, 8) * 0.27 + puffs(p, 16) * 0.13, b = puffs(p, 8) * 0.55 + puffs(p, 16) * 0.30 + puffs(p, 32) * 0.15;
      gl_FragColor = vec4(clamp(a * 1.5 - 0.5, 0.0, 1.0), clamp(0.5 + (waves(p, 4) + waves(p, 8) * 0.5 + waves(p, 16) * 0.25) * 0.85, 0.0, 1.0), clamp(b * 1.5 - 0.5, 0.0, 1.0), 1.0);
    }`;
  // the map: R how high the cloud stands over its base, G how far the base hangs up or down (both units / 100), A how dense. Three sizes
  // of clouds on loose grids, each a heap of domes; a lid that covers all (storm, poison); and the clouds the map itself names
  const MAP_FS = /* glsl */`
    varying vec2 vUv; uniform vec4 uKind[3], uLid; uniform vec2 uLong; uniform highp sampler2D uOwn; uniform int uOwnN; uniform float uSeed, uHigh;
    ${HASH}
    float wave(vec2 p, int n, int s) {
      p *= float(n); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i), u = f * f * (3.0 - 2.0 * f); float r = 0.0;
      for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1); vec2 w = mix(1.0 - u, u, vec2(o)); r += hash3(ivec3((i + o + n) % n, s)).x * w.x * w.y; }      // (+ n: places a little outside the map, or there is a wall where the world begins again)
      return r;
    }
    float where(vec2 p) { return smoothstep(0.38, 0.62, wave(p, 3, 21) * 0.6 + wave(p, 7, 23) * 0.4); }      // clouds keep company: here many, there open sky
    // d: from the middle, R: its radius, both units. Seven low domes make a broad foot, four steep towers of different height stand on it
    float heap(vec2 d, float R, vec3 h, float tall, float was) {
      d /= uLong; float join = 5.0 + R * 0.05; if (dot(d, d) > R * R * 1.4) return was;
      for (int k = 0; k < 11; k++) {
        bool up = k > 6; float f = float(k), a = h.z * 6.2831 + f * 2.39996, v = fract(h.x * 7.31 + f * 0.618), q = up ? 0.10 + 0.34 * fract(h.y * 5.17 + f * 0.755) : 0.66 * sqrt((f + 0.2) / 7.0), r = R * (up ? 0.21 + 0.13 * v : (0.62 - 0.34 * sqrt((f + 0.2) / 7.0)) * (0.8 + 0.4 * v));
        vec2 e = d - vec2(cos(a), sin(a)) * R * q; float s = 1.0 - dot(e, e) / (r * r); if (s <= 0.0) continue;
        float t = up ? sqrt(s) * R * tall * (0.50 + 0.80 * v * h.y) : s * (1.7 - 0.7 * s) * r * tall * 0.75, m = max(join - abs(t - was), 0.0); was = max(was, t) + m * m / (4.0 * join);
      }
      return was;
    }
    void main() {
      vec2 p = vUv; p += (vec2(wave(p, 11, 3), wave(p, 11, 5)) - 0.5) * 0.030 + (vec2(wave(p, 37, 7), wave(p, 37, 9)) - 0.5) * 0.009; float H = 0.0;
      for (int s = 0; s < 3; s++) {
        vec4 K = uKind[s]; if (K.y <= 0.0) continue; int n = int(K.x); vec2 g = p * K.x; ivec2 i = ivec2(floor(g)); float S = ${SPAN.toFixed(1)} / K.x;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          ivec2 c = i + ivec2(x, y); vec3 h = hash3(ivec3((c + n) % n, s * 31 + int(uSeed))), h2 = hash3(ivec3((c + n) % n, s * 31 + 400 + int(uSeed))); if (h.x > K.y * (0.30 + 1.4 * where((vec2((c + n) % n) + 0.5) / K.x))) continue;      // (asked for the middle of the cloud, or the border would cut through it)
          H = heap((g - vec2(c) - 0.5 - (h2.xy - 0.5) * 0.7) * S, S * K.z * (0.55 + 0.45 * h.y), vec3(h2.z, h.y, h.z), K.w * (0.75 + 0.5 * h.z), H);
        }
      }
      for (int k = 0; k < uOwnN; k++) { vec4 o = texelFetch(uOwn, ivec2(k, 0), 0); vec2 d = fract(vUv - o.xy + 0.5) - 0.5; if (dot(d, d) > 0.02) continue; H = heap((d + p - vUv) * ${SPAN.toFixed(1)}, o.z, hash3(ivec3(k, 77, 5)), 0.95, H); }
      if (uLid.x > 0.0) { float f = wave(p, 5, 41) * 0.5 + wave(p, 13, 43) * 0.3 + wave(p, 29, 47) * 0.2, c = smoothstep(1.0 - uLid.x, 1.0 - uLid.x + 0.30, f); H = max(H, uLid.y * c * (0.55 + 0.9 * f)); }
      float low = (wave(p, 9, 61) - 0.5) * 1.3 + (wave(p, 31, 63) - 0.5) * 0.7;
      float top = uHigh * 0.72; if (H > top) H = top + (uHigh - top) * (1.0 - exp(-(H - top) / (uHigh - top)));      // what is too high for the layer ends round, not cut
      gl_FragColor = vec4(H / 100.0, low * uLid.z / 100.0, 0.0, 1.0);
    }`;
  // the way to the next cloud (units / 100), so that rays leap over open sky
  const FAR_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uMapA;
    void main() {
      ivec2 c = ivec2(gl_FragCoord.xy); vec4 a = vec4(0.0); float m = 17.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) a += texelFetch(uMapA, (c + ivec2(x, y) + ${MAP}) % ${MAP}, 0) * (x == 0 ? 0.5 : 0.25) * (y == 0 ? 0.5 : 0.25);      // steep sides without steps
      for (int y = -8; y <= 8; y++) for (int x = -8; x <= 8; x++) if (texelFetch(uMapA, (c + ivec2(x, y) * 2 + ${MAP}) % ${MAP}, 0).r > 0.0) m = min(m, length(vec2(float(x), float(y))) * 2.0);
      gl_FragColor = vec4(a.r, a.g, max(m - 3.5, 0.0) * ${(SPAN / MAP / 100).toFixed(4)}, a.a);
    }`;
  const FIELD = /* glsl */`
    uniform sampler2D uWeather; uniform highp sampler3D uNoise3; uniform vec4 uCloudVol, uCloudK;
    vec4 cloudMap(vec2 xz) { vec4 w = textureLod(uWeather, (xz - uCloudVol.zw) / ${SPAN.toFixed(1)}, 0.0); w.rgb *= 100.0; return w; }
    // how deep a place lies inside a cloud (units; below 0: outside), without the small billows. The noise also pushes the map to the side: sides bulge and hang over
    float cloudField(vec3 p, vec4 w) {
      float y = p.y - uCloudVol.x - w.g; if (w.r < 0.5 || y < -8.0 || y > w.r + uCloudK.y) return -50.0;
      vec4 b = textureLod(uNoise3, vec3(p.x - uCloudVol.z, p.y, p.z - uCloudVol.w).xzy / 256.0, 0.0);
      float H = textureLod(uWeather, (p.xz + (b.gr - 0.5) * vec2(44.0, 26.0) - uCloudVol.zw) / ${SPAN.toFixed(1)}, 0.0).r * 100.0;
      return min(y * 1.8 + 2.0, (H - y) * 0.9) + (b.r - 0.56) * min(uCloudK.y * 2.0, H + 6.0) * smoothstep(-2.0, 18.0, y);
    }
    // the small billows (cells of 12, 6, 3 units, near by down to 1): how much they take away, 0..1. At the base they are turned round into wisps
    float cloudTorn(vec3 p, float y, float t) {
      vec3 q = vec3(p.x - uCloudVol.z, p.z - uCloudVol.w, p.y); float e = textureLod(uNoise3, q * ${(21 / SPAN).toFixed(8)} - vec3(0.0, 0.0, uTime * 0.008), 0.0).b;
      if (t < 420.0) e = mix(e, textureLod(uNoise3, q * ${(85 / SPAN).toFixed(8)}, 0.0).b, 0.28 * (1.0 - smoothstep(260.0, 420.0, t)));
      return 1.0 - mix(1.0 - e, e, smoothstep(0.0, 22.0, y));
    }`;

  // the light inside, one slice a pass: R sun (exp(-way through cloud / 60 units)), G sky from above, B light from the land below
  const LIGHT_FS = /* glsl */`
    varying vec2 vUv; uniform float uH, uTime; uniform vec3 uSun1Dir;
    ${FIELD}
    float dens(vec3 p) { vec4 w = cloudMap(p.xz); return clamp((cloudField(p, w) - uCloudK.w * 0.3) / uCloudK.z, 0.0, 1.0); }
    void main() {
      vec3 p = vec3(vUv.x * ${SPAN.toFixed(1)} + uCloudVol.z, uCloudVol.x + uH * uCloudVol.y, vUv.y * ${SPAN.toFixed(1)} + uCloudVol.w), s = normalize(vec3(uSun1Dir.x, max(uSun1Dir.y, 0.06), uSun1Dir.z)); float a = 0.0, b = 0.0, c = 0.0, t = 3.0, d = 5.0;
      for (int i = 0; i < 12; i++) { a += dens(p + s * t) * d; t += d; d *= 1.33; }
      t = 4.0; d = 8.0; for (int i = 0; i < 4; i++) { b += dens(p + vec3(0.18, 1.0, 0.1) * t) * d; c += dens(p - vec3(0.1, 1.0, -0.18) * t) * d; t += d; d *= 1.8; }
      gl_FragColor = vec4(exp(-a / 60.0), exp(-b / 45.0), exp(-c / 45.0), 1.0);
    }`;
  // a ray through the layer. fa: units it may go, n: noise 0..1, way: how far away the cloud is that it saw. rgb light, a: what shines through
  const MARCH = /* glsl */`
    uniform highp sampler3D uCloudLight; uniform vec3 uCloudSun, uCloudTop, uCloudLow; uniform vec4 uStep, uFlash; float gFrom = 0.0;      // gFrom: nothing nearer than this
    float hg(float c, float g) { float q = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (q * sqrt(q)); }
    vec4 clouds(vec3 ro, vec3 rd, float fa, float n, out float way) {
      // the land fades away between 1370 and 1900 units; the clouds go on far behind it (uStep.w), so what stands there half gone lets them through
      float veil = smoothstep(1368.0, 1880.0, fa), last = veil > 0.0 ? uStep.w : fa; vec4 none = vec4(0.0, 0.0, 0.0, 1.0); way = min(fa, 1900.0); if (uCloudVol.y < 1.0) return none;
      float iy = 1.0 / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y), a = (uCloudVol.x - 16.0 - ro.y) * iy, b = (uCloudVol.x + uCloudVol.y + 8.0 - ro.y) * iy, t = max(min(a, b), gFrom), end = min(max(a, b), last); if (t >= end) return none;
      float cs = dot(rd, uSun1Dir), p1 = min(mix(hg(cs, -0.22), hg(cs, 0.72), 0.55), 5.0), p2 = min(mix(hg(cs, -0.10), hg(cs, 0.36), 0.55), 3.0), T = 1.0, seen = 0.0, sum = 0.0, flat2 = max(length(rd.xz), 0.05); vec3 C = vec3(0.0); t += (uStep.x + t * uStep.y + max(t - 1300.0, 0.0) * 0.045) * n;
      for (int i = 0; i < STEPS; i++) {
        if (t >= end || T < 0.015) break;
        float dt = uStep.x + t * uStep.y + max(t - 1300.0, 0.0) * 0.045; vec3 p = ro + rd * t; vec4 w = cloudMap(p.xz); float leap = w.b / flat2; if (leap > dt) { t += leap; continue; }
        float f = cloudField(p, w), y = p.y - uCloudVol.x - w.g, soft = uCloudK.z + t * uStep.z;
        if (f > -1.0) {
          float torn = f < 30.0 ? cloudTorn(p, y, t) * (1.0 - smoothstep(12.0, 30.0, f)) : 0.0; f -= torn * uCloudK.w;
          float d = clamp(f / soft, 0.0, 1.0);
          if (d > 0.004) {
            vec3 l = textureLod(uCloudLight, vec3((p.xz - uCloudVol.zw) / ${SPAN.toFixed(1)}, clamp((p.y - uCloudVol.x) / uCloudVol.y, 0.01, 0.99)), 0.0).rgb; float od = -log(max(l.r, 0.004)) * 60.0 * uCloudK.x, face = 0.5;
        #ifdef FINE
            if (t < 900.0) {      // a bump that looks at the sun is lighter than one that looks away, and throws its own shade
              vec3 h = p + uSun1Dir * 7.0; float g = cloudField(h, cloudMap(h.xz)); if (g > -10.0 && g < 30.0) g -= cloudTorn(h, h.y - uCloudVol.x - w.g, t) * uCloudK.w; float k = 1.0 - smoothstep(600.0, 900.0, t);
              face = mix(0.5, clamp(0.5 + (f - max(g, -12.0)) / 18.0, 0.0, 1.0), k); od += clamp(g / soft, 0.0, 1.0) * 7.0 * uCloudK.x * k;
            }
        #endif
            // light that went once, a few times, many times round inside: each reaches deeper and forgets more of where it came from
            vec3 s = uCloudSun * (p1 * exp(-od) * (0.35 + 1.30 * face) + 0.50 * p2 * exp(-od * 0.40) * (0.65 + 0.70 * face) + 0.20 * exp(-od * 0.12)) + (uCloudTop * (0.20 + 0.80 * l.g) * smoothstep(-6.0, 40.0, y) + uCloudLow * l.b) * (1.0 - 0.55 * torn);
            if (y < 26.0) { float r = textureLod(uNoise3, vec3(p.x - uCloudVol.z, p.z - uCloudVol.w, p.y * 0.5).xyz * ${(13 / SPAN).toFixed(8)}, 0.0).g; s *= mix(1.0, 0.62 + 0.76 * smoothstep(0.30, 0.72, r), smoothstep(26.0, 2.0, y)); }      // the flat underside has its lighter and its darker fields
            if (uFlash.w > 0.002) { vec3 q = p - uFlash.xyz; s += vec3(3.4, 4.0, 6.4) * uFlash.w * exp(-dot(q, q) / 30000.0); }
            float k = 1.0 - exp(-d * d * (3.0 - 2.0 * d) * uCloudK.x * w.a * (0.30 + 0.70 * smoothstep(5.0, 60.0, t)) * dt); if (t > fa) k *= veil; C += s * (T * k); sum += t * T * k; seen += T * k; T *= 1.0 - k;      // thinner close to the eye: one still sees one's ship in there
          }
        }
        t += max(dt, clamp(-f * 0.5, 0.0, 16.0));
      }
      if (seen < 0.002) return none; way = sum / seen; T = (T - 0.015) / 0.985; vec3 p = ro + rd * way; float k = 1.0 - clamp(T, 0.0, 1.0), e = 1.0 - smoothstep(uStep.w * 0.55, uStep.w * 0.97, way), h = uFogOn > 0.5 ? hazeAmount(p, way) : 0.0;
      return vec4(mix(C, hazeColor(rd) * 0.92 * k, h) * e, 1.0 - k * e);
    }`;
  // HIGH and ULTRA look closer than LOW: a cloud is a solid thing with a skin of billows. The ray goes in long strides through clear air, as far as the field says that nothing is near, and in short ones through
  // the skin; from every place inside looks go toward the sun through the same billows (LOOKS: two on HIGH, four on ULTRA), so each has its bright brow and its own shadow, and only what lies further asks the light volume
  const RICH = /* glsl */`
    float gRim = 1.0;      // toward the outermost rim the cloud is only a veil: no crumbs with hard edges round it
    float billow(vec3 p, float t, out float torn, out float y) {
      vec4 w = cloudMap(p.xz); y = p.y + (textureLod(uNoise3, vec3(p.x - uCloudVol.z, p.z - uCloudVol.w, p.y).xyz * ${(31 / SPAN).toFixed(8)}, 0.0).g - 0.5) * 15.0 * smoothstep(34.0, 4.0, p.y - uCloudVol.x - w.g) - uCloudVol.x - w.g;      // the flat foot is not cut with a ruler
      float f = cloudField(vec3(p.x, y + uCloudVol.x + w.g, p.z), w); torn = 0.0; gRim = smoothstep(-1.5, 4.0 + uCloudK.w * 0.55, f); if (f < -1.5 || f > 34.0) return f; torn = cloudTorn(p, y, t) * (1.0 - smoothstep(14.0, 34.0, f)); return f - torn * uCloudK.w * 1.25 + uCloudK.w * 0.22;
    }
    vec4 cloudsRich(vec3 ro, vec3 rd, float fa, float n, out float way) {
      float veil = smoothstep(1368.0, 1880.0, fa), last = veil > 0.0 ? uStep.w : fa; vec4 none = vec4(0.0, 0.0, 0.0, 1.0); way = min(fa, 1900.0); if (uCloudVol.y < 1.0) return none;
      float iy = 1.0 / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y), a = (uCloudVol.x - 16.0 - ro.y) * iy, b = (uCloudVol.x + uCloudVol.y + 8.0 - ro.y) * iy, t = max(min(a, b), gFrom), end = min(max(a, b), last); if (t >= end) return none;
      float cs = dot(rd, uSun1Dir), p1 = min(mix(hg(cs, -0.22), hg(cs, 0.76), 0.55), 7.0), p2 = min(mix(hg(cs, -0.10), hg(cs, 0.40), 0.55), 3.5), T = 1.0, seen = 0.0, sum = 0.0, flat2 = max(length(rd.xz), 0.05), ext = uCloudK.x * 2.6; vec3 C = vec3(0.0); t += (1.0 + t * 0.006) * n;
      for (int i = 0; i < STEPS; i++) {
        if (t >= end || T < 0.012) break;
        vec3 p = ro + rd * t; vec4 w = cloudMap(p.xz); float far = max(t - 1300.0, 0.0), leap = w.b / flat2, fine = uStep.x * 0.61 + t * uStep.y * 0.37 + far * 0.030; if (leap > fine * 2.0) { t += leap; continue; }
        float torn, y, f = billow(p, t, torn, y), soft = uCloudK.z * 0.42 + t * uStep.z * EDGE, dt = fine * (1.0 + 1.6 * (1.0 - T));
        if (f > 0.0) {
          float d = clamp(f / soft, 0.0, 1.0); d = d * d * (3.0 - 2.0 * d) * (0.05 + 0.95 * gRim * gRim);
          float od = 0.0, g1 = f, h = LOOKS > 2 ? 2.2 : 3.4, was = 0.0; for (int k = 0; k < LOOKS; k++) { float q1, q2, g = billow(p + uSun1Dir * h, t + float(k) * 140.0, q1, q2); if (k == 0) g1 = g; od += clamp(g / (soft + h * 0.35), 0.0, 1.0) * (h - was) * 1.25; was = h; h *= LOOKS > 2 ? 2.15 : 4.2; }
          vec3 l = textureLod(uCloudLight, vec3((p.xz + uSun1Dir.xz * was - uCloudVol.zw) / ${SPAN.toFixed(1)}, clamp((p.y + uSun1Dir.y * was - uCloudVol.x) / uCloudVol.y, 0.01, 0.99)), 0.0).rgb; vec2 l2 = textureLod(uCloudLight, vec3((p.xz - uCloudVol.zw) / ${SPAN.toFixed(1)}, clamp((p.y - uCloudVol.x) / uCloudVol.y, 0.01, 0.99)), 0.0).gb;
          od = (od - log(max(l.r, 0.004)) * 60.0) * uCloudK.x; float face = clamp(0.5 + (f - max(g1, -8.0)) / 9.0, 0.0, 1.0), nook = 1.0 - 0.62 * torn * smoothstep(9.0, 0.0, f);      // nook: between two billows little sky arrives
          vec3 s = uCloudSun * (p1 * exp(-od * 1.15) * (0.35 + 1.30 * face) + 0.50 * p2 * exp(-od * 0.40) * (0.60 + 0.80 * face) + 0.20 * exp(-od * 0.11)) + (uCloudTop * (0.20 + 0.80 * l2.x) * smoothstep(-6.0, 40.0, y) + uCloudLow * l2.y) * nook;
          if (y < 30.0) { float r = textureLod(uNoise3, vec3(p.x - uCloudVol.z, p.z - uCloudVol.w, p.y * 0.5).xyz * ${(13 / SPAN).toFixed(8)}, 0.0).g * 0.6 + textureLod(uNoise3, vec3(p.x - uCloudVol.z, p.z - uCloudVol.w, p.y * 0.5).xyz * ${(37 / SPAN).toFixed(8)}, 0.0).r * 0.4; s *= mix(1.0, 0.50 + 1.00 * smoothstep(0.28, 0.70, r), smoothstep(30.0, 2.0, y)); }      // the underside: bellies that hang, and darker folds between them
          if (uFlash.w > 0.002) { vec3 q = p - uFlash.xyz; s += vec3(3.4, 4.0, 6.4) * uFlash.w * exp(-dot(q, q) / 30000.0); }
          float k = 1.0 - exp(-d * ext * w.a * (0.22 + 0.78 * smoothstep(8.0, 70.0, t)) * dt); if (t > fa) k *= veil; C += s * (T * k); sum += t * T * k; seen += T * k; T *= 1.0 - k; t += dt;
        } else t += clamp(-f * 0.60, fine, 18.0 + t * 0.01);
      }
      if (seen < 0.002) return none; way = sum / seen; T = (T - 0.012) / 0.988; vec3 p = ro + rd * way; float k = 1.0 - clamp(T, 0.0, 1.0), e = 1.0 - smoothstep(uStep.w * 0.55, uStep.w * 0.97, way), h = uFogOn > 0.5 ? hazeAmount(p, way) : 0.0;
      return vec4(mix(C, hazeColor(rd) * 0.92 * k, h) * e, 1.0 - k * e);
    }`;
  // the picture of the clouds, smaller than the screen. uScale: screen pixels a texel, z: which frame; uJit: where in its texel the ray goes through
  const DRAW_FS = /* glsl */`
    layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oD; uniform highp sampler2D uDepth; uniform mat4 uInvProj, uCamWorld; uniform vec3 uScale; uniform vec2 uJit;
    ${FIELD}
    ${MARCH}
    #ifdef RICHLY
    ${RICH}
    #define clouds cloudsRich
    #endif
    void main() {
      vec2 at = (floor(gl_FragCoord.xy) + uJit) * uScale.xy; ivec2 lim = textureSize(uDepth, 0) - 1, c = min(ivec2(at), lim); float z = texelFetch(uDepth, c, 0).r; vec2 ndc = at / vec2(lim + 1) * 2.0 - 1.0;
      vec4 q = uInvProj * vec4(ndc, z * 2.0 - 1.0, 1.0), f = uInvProj * vec4(ndc, 1.0, 1.0); vec3 rv = normalize(f.xyz / f.w), rd = mat3(uCamWorld) * rv; float l = length(q.xyz / q.w), way; if (z > 0.99999) l = 4000.0;
      float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uScale.z, vec2(0.06711056, 0.00583715))));
      oC = clouds(uCamP, rd, l, n, way); oD = vec4(way, min(l, 2000.0), 0.0, 1.0);
    }`;
  // over time: the frames look through different places of their coarse texels, laid over each other they make a picture twice as fine (Q.up) as one of them. Each new look counts most
  // where it fell; of the last picture that is taken which showed the same piece of cloud, and what no longer fits its neighbours is cut back. A texel whose ray ended at another depth
  // (a ridge, a ship) counts little. o0: light and what shines through; o1: how far the cloud is, how far the ray could go
  const TIME_FS = /* glsl */`
    varying vec2 vUv; uniform highp sampler2D uNew, uNewD, uOld, uDepth; uniform mat4 uInvProj, uCamWorld, uOldVP; uniform vec3 uCamP, uBack; uniform vec2 uJit; uniform float uK, uSoft;
    layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
    vec4 past(vec2 uv) {                                             // Catmull-Rom in five looks: with plain ones, sixty times a second over each other, clouds in flight become cotton wool
      vec2 s = vec2(textureSize(uOld, 0)), p = uv * s, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2, a = (c - 1.0) / s, b = (c + w2 / w12) / s, d = (c + 2.0) / s;
      vec4 r = textureLod(uOld, b, 0.0) * (w12.x * w12.y) + textureLod(uOld, vec2(b.x, a.y), 0.0) * (w12.x * w0.y) + textureLod(uOld, vec2(a.x, b.y), 0.0) * (w0.x * w12.y) + textureLod(uOld, vec2(d.x, b.y), 0.0) * (w3.x * w12.y) + textureLod(uOld, vec2(b.x, d.y), 0.0) * (w12.x * w3.y);
      return max(r / (w12.x * w12.y + w12.x * w0.y + w0.x * w12.y + w3.x * w12.y + w12.x * w3.y), 0.0);
    }
    void main() {
      ivec2 dl = textureSize(uDepth, 0) - 1, lim = textureSize(uNew, 0) - 1; float z = texelFetch(uDepth, min(ivec2(vUv * vec2(dl + 1)), dl), 0).r; vec4 e = uInvProj * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0), f = uInvProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); float l = z > 0.99999 ? 2000.0 : min(length(e.xyz / e.w), 2000.0);
      vec2 p = vUv * vec2(lim + 1) - uJit; ivec2 c = ivec2(floor(p + 0.5)); vec2 d = p - vec2(c); vec4 a = vec4(0.0), lo = vec4(1e3), hi = vec4(-1e3); float w = 0.0, w2 = 0.0, way = 1e4, nearest = 1e4; vec4 a2 = vec4(0.0);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        ivec2 q = clamp(c + ivec2(x, y), ivec2(0), lim); vec4 n = texelFetch(uNew, q, 0); vec2 g = texelFetch(uNewD, q, 0).rg, o = vec2(float(x), float(y)) - d; float r = g.r * 1.3 + 30.0, m = min(l, r), off = max(abs(min(g.g, r) - m) / (m * 0.06 + 2.0) - 0.3, 0.0), k = 1.0 / (off * off * 24.0 + 1.0);
        float b = exp(-dot(o, o) * uSoft) * k + 1e-4; a += n * b; w += b; b = (exp(-dot(o, o) * 0.62) + 1e-3) * k; a2 += n * b; w2 += b; if (k > 0.25) { lo = min(lo, n); hi = max(hi, n); way = min(way, g.r); } nearest = min(nearest, g.r);
      }
      a /= w; a2 /= max(w2, 1e-5); if (way > 9e3) { way = nearest; lo = hi = a2 = a; } o1 = vec4(way, l, 0.0, 1.0); if (uK > 0.99) { o0 = a; return; }
      vec3 P = uCamP + mat3(uCamWorld) * normalize(f.xyz / f.w) * way - uBack; vec4 q = uOldVP * vec4(P, 1.0); vec2 uv = q.xy / q.w * 0.5 + 0.5; if (q.w <= 0.0 || min(uv.x, uv.y) < 0.0 || max(uv.x, uv.y) > 1.0) { o0 = a2; return; }      // (nobody has looked here before: a wide soft look at its neighbours, or the first single look shows its hatching and its steps)
      a = mix(a, a2, smoothstep(1.5, 9.0, length((uv - vUv) * vec2(textureSize(uOld, 0)))));      // in a fast turn there are few frames to lay over each other: softer ones, where the eye sees nothing sharp anyway
      vec4 pad = (hi - lo) * 0.25 + 0.004; o0 = mix(clamp(past(uv), lo - pad, hi + pad), a, min(uK * mix(0.45, 1.55, exp(-dot(d, d) * 5.0)), 1.0));
    }`;
  // the whole upper sky from where the camera is, for mirrors, water and the shade of things (sf_gfx.js mixes it into uSkyTex)
  const PAN_FS = /* glsl */`
    varying vec2 vUv;
    ${FIELD}
    ${MARCH}
    void main() { float y = vUv.y * vUv.y, r = sqrt(max(1.0 - y * y, 0.0)), a = (vUv.x - 0.5) * 6.2831853, way; gl_FragColor = clouds(uCamP, normalize(vec3(cos(a) * r, y + 0.004, sin(a) * r)), 4000.0, fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), way); }`;
  // the far banks: the same clouds six times as large, beyond the edge of the world. One stands under them in an open spot of the map and looks at what is more than 640 units
  // away; along the horizon they rise and sink. A picture of the lowest degrees of the sky (uBank.y), made once for a look; sf_sky.js lays it behind the cirrus
  const BANK_FS = /* glsl */`
    varying vec2 vUv; uniform vec4 uBank;
    ${FIELD}
    ${MARCH}
    void main() {
      float az = (vUv.x - 0.5) * 6.2831853, el = vUv.y * uBank.y, way; vec2 c = vec2(cos(az), sin(az)); vec3 rd = vec3(c.x * cos(el), sin(el), c.y * cos(el));
      float g = sin(az * 2.0 + uBank.z * 40.0) * 0.30 + sin(az * 3.0 + uBank.z * 71.0) * 0.27 + sin(az * 5.0 + uBank.z * 17.0) * 0.22 + sin(az * 11.0 + uBank.z * 93.0) * 0.10, here = smoothstep(0.55, -0.75, g - (uBank.x - 0.5) * 1.6);      // 0: they stand high here, 1: under the horizon
      gFrom = 640.0; vec4 o = clouds(vec3(fract(uBank.z * 3.7) * 2048.0 + uCloudVol.z, uCloudVol.x - 8.0 + here * uCloudVol.y, fract(uBank.z * 7.3) * 2048.0 + uCloudVol.w), rd, 1300.0, 0.5, way); float k = 1.0 - o.a;
      float low = exp(-vUv.y * 9.0), air = mix(0.34, 1.0, low); gl_FragColor = vec4(mix(o.rgb, skyBase(rd) * k, air), k) * smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
    }`;
  // for the pass that puts the picture together: the small picture of the clouds at a screen place whose scene is l units away.
  // Of the four texels round it those count that looked at the same thing: no halo round a ship or a ridge
  SF.GLSL_AIR = /* glsl */`
    uniform sampler2D uAir, uAirD; uniform float uAirOn;
    vec4 airAt(vec2 uv, float l) {
      vec2 n = vec2(textureSize(uAir, 0)), p = uv * n - 0.5, f = fract(p); ivec2 i = ivec2(floor(p)), lim = ivec2(n) - 1; vec4 s = vec4(0.0); float w = 0.0, worst = 0.0; l = min(l, 2000.0);
      for (int k = 0; k < 4; k++) {
        ivec2 o = ivec2(k & 1, k >> 1), q = clamp(i + o, ivec2(0), lim); vec2 b = mix(1.0 - f, f, vec2(o)), g = texelFetch(uAirD, q, 0).rg; float r = g.r * 1.3 + 30.0, m = min(l, r), d = max(abs(min(g.g, r) - m) / (m * 0.06 + 2.0) - 0.3, 0.0);      // (what lies behind the cloud does not matter to it)
        worst = max(worst, d); float h = (b.x * b.y + 1e-3) / (d * d * 24.0 + 0.02); s += texelFetch(uAir, q, 0) * h; w += h;
      }
      if (worst > 0.0) return s / w; vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return textureLod(uAir, (vec2(i) + 0.5 + mix(f, u, 0.45)) / n, 0.0);      // (all four saw the same: a look that steps from texel to texel without corners)
    }`;
  const OVER_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uT; uniform highp sampler2D uDepth; uniform mat4 uInvProj;
    ${SF.GLSL_AIR}
    void main() { float z = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r; vec4 q = uInvProj * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0), a = airAt(vUv, z > 0.99999 ? 2000.0 : length(q.xyz / q.w)); vec4 c = texelFetch(uT, ivec2(gl_FragCoord.xy), 0); gl_FragColor = vec4(c.rgb * a.a + a.rgb, c.a); }`;

  // steps, first step and growth, how much softer the edge gets with the distance, screen pixels a texel, how much finer the picture gets over time, share of the new frame, how narrow its looks count, noise volume, light volume (wide, high), how far they reach, the picture of the far banks [wide, high, steps]
  const LEVELS = [
    { steps: 34, step: 6, grow: 0.040, edge: 0.012, scale: 7, up: 2, k: 0.18, soft: 1.8, noise: 64, wide: 128, high: 16, fine: 0, pan: 192, far: 3600, bank: [2048, 96, 60] },
    { steps: 96, rich: 2, step: 4, grow: 0.020, edge: 0.007, scale: 3.5, up: 2, k: 0.13, soft: 2.2, noise: 128, wide: 192, high: 24, fine: 1, pan: 384, far: 5200, bank: [4096, 160, 110] },
    { steps: 190, rich: 4, step: 2.2, grow: 0.008, edge: 0.003, scale: 2, up: 2, k: 0.08, soft: 2.6, noise: 128, wide: 256, high: 32, fine: 1, pan: 512, far: 6000, bank: [4096, 192, 180] },
  ];
  const HALTON = Array.from({ length: 16 }, (_, i) => [2, 3].map((b) => { let f = 1, r = 0, k = i + 1; while (k) { f /= b; r += f * (k % b); k = Math.floor(k / b); } return r; }));      // places spread evenly over a texel
  class Air {
    constructor(post) {
      this.post = post; const mk = (fs, u, x) => post.mk(fs, u, x), S = (o) => gfx.sharedUniforms(o), dep = post.dep, sky = gfx.GLSL_SKY, eye = 'uniform vec3 uCamP;\n#define cameraPosition uCamP\n' + sky;      // (the haze asks how high the eye is; the camera of a pass lies at zero)
      this.cam = { uCamWorld: v(M4()), uCamP: v(new THREE.Vector3()) };
      const light = this.light = { uCloudSun: v(new THREE.Vector3()), uCloudTop: v(new THREE.Vector3()), uCloudLow: v(new THREE.Vector3()), uStep: v(V4()) };
      this.mNoise = mk(NOISE_FS, { uZ: v(0) }); this.mMap = mk(MAP_FS, { uKind: v([V4(), V4(), V4()]), uLid: v(V4()), uLong: v(new THREE.Vector2(1, 1)), uOwn: v(null), uOwnN: v(0), uSeed: v(1), uHigh: v(150) }); this.mFar = mk(FAR_FS, { uMapA: v(null) });
      this.mLight = mk(LIGHT_FS, { uH: v(0), uTime: U.uTime, uSun1Dir: U.uSun1Dir, uWeather: U.uWeather, uNoise3: U.uNoise3, uCloudVol: U.uCloudVol, uCloudK: U.uCloudK });
      this.mDraw = mk(eye + DRAW_FS, S(Object.assign({ uScale: v(new THREE.Vector3(2, 2, 0)), uJit: this.jit = v(new THREE.Vector2(0.5, 0.5)), uDepth: dep.uDepth, uInvProj: dep.uInvProj }, light, this.cam)), { glslVersion: THREE.GLSL3, defines: { STEPS: 52 } });
      this.mTime = mk(TIME_FS, Object.assign({ uNew: v(null), uNewD: v(null), uOld: v(null), uOldVP: v(M4()), uBack: v(new THREE.Vector3()), uK: v(1), uSoft: v(2), uJit: this.jit, uDepth: dep.uDepth, uInvProj: dep.uInvProj }, this.cam), { glslVersion: THREE.GLSL3 });
      this.mPan = mk(eye + PAN_FS, S(Object.assign({}, light, { uCamP: v(new THREE.Vector3()) })), { defines: { STEPS: 40 } });
      this.mBank = mk(sky + BANK_FS, S(Object.assign({}, light, { uStep: v(V4(7, 0.004, 0.003, 1750)) })), { defines: { STEPS: 110, FINE: 1 } });
      this.over = { uAir: v(null), uAirD: v(null), uAirOn: v(0) }; this.mOver = mk(OVER_FS, Object.assign({ uT: v(null), uDepth: dep.uDepth, uInvProj: dep.uInvProj }, this.over));
      this.own = new THREE.DataTexture(new Float32Array(OWN * 4), OWN, 1, THREE.RGBAFormat, THREE.FloatType); this.mMap.uniforms.uOwn.value = this.own; this.pan = v(null);
      const T = { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }; this.mapA = new THREE.WebGLRenderTarget(MAP, MAP, Object.assign({}, T, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })); this.map = new THREE.WebGLRenderTarget(MAP, MAP, T); U.uWeather.value = this.map.texture;
      this.level = -1; this.todo = { map: false, light: 0 }; this.n = 0; this.vp = M4(); this.vp0 = M4(); this.p0 = new THREE.Vector3(1e9, 0, 0); this.wind = [0, 0]; this.last = 0; this.drift = new THREE.Vector3(); this.ok = false; this.other = null;
    }
    get on() { return U.uCloudVol.value.y > 0; }
    // a block of texels on the card: every slice is a pass. No depth buffer: Direct3D draws nothing into a slice that has a flat one beside it
    volume(n, m, old) { if (old) old.dispose(); const t = new THREE.WebGL3DRenderTarget(n, n, m), x = t.texture; t.depthBuffer = false; x.format = THREE.RGBAFormat; x.type = THREE.UnsignedByteType; x.wrapS = x.wrapT = THREE.RepeatWrapping; x.wrapR = m === n ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; x.minFilter = x.magFilter = THREE.LinearFilter; x.generateMipmaps = false; return t; }
    slices(r, mat, uni, target, from, to, n) { const P = this.post; P.quad.material = mat; for (let i = from; i < to; i++) { uni.value = (i + 0.5) / n; r.setRenderTarget(target, i); r.render(P.qscene, P.qcam); } }
    quality(r) {
      const l = gfx.quality.air | 0, Q = LEVELS[l]; if (this.level === l) return; const old = LEVELS[this.level]; this.level = l; this.Q = Q;
      if (!old || old.noise !== Q.noise) { this.noise = this.volume(Q.noise, Q.noise, this.noise); this.slices(r, this.mNoise, this.mNoise.uniforms.uZ, this.noise, 0, Q.noise, Q.noise); U.uNoise3.value = this.noise.texture; }
      if (!old || old.wide !== Q.wide) { this.vol = this.volume(Q.wide, Q.high, this.vol); U.uCloudLight.value = this.vol.texture; }
      for (const m of [this.mDraw, this.mPan]) { m.defines.STEPS = m === this.mPan ? 40 : Q.steps; if (Q.fine && m === this.mDraw) m.defines.FINE = 1; else delete m.defines.FINE; if (Q.rich && m === this.mDraw) { m.defines.RICHLY = 1; m.defines.LOOKS = Q.rich; m.defines.EDGE = Q.rich > 2 ? '1.0' : '0.6'; } else { delete m.defines.RICHLY; delete m.defines.LOOKS; delete m.defines.EDGE; } m.needsUpdate = true; }
      if (this.bankT) this.bankT.dispose(); this.bankT = new THREE.WebGLRenderTarget(Q.bank[0], Q.bank[1], { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping }); U.uBankTex.value = this.bankT.texture; this.mBank.defines.STEPS = Q.bank[2]; this.mBank.needsUpdate = true;
      this.light.uStep.value.set(Q.step, Q.grow, Q.edge, Q.far); this.mTime.uniforms.uSoft.value = Q.soft; if (this.panT) this.panT.dispose(); this.panT = new THREE.WebGLRenderTarget(Q.pan, Q.pan >> 2, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping }); this.pan.value = this.panT.texture;
      this.todo.light = 1e3; this.size(0, 0);
    }
    size(w, h) {
      if (this.rt) { this.rt.dispose(); this.hist[0].dispose(); this.hist[1].dispose(); this.rt = null; } this.w = w; this.h = h; this.ok = false; if (!w) return; const s = this.Q.scale, a = this.aw = Math.max(8, Math.ceil(w / s)), b = this.ah = Math.max(8, Math.ceil(h / s)), half = { type: THREE.HalfFloatType, depthBuffer: false }, two = (x, y, f) => { const r = new THREE.WebGLMultipleRenderTargets(x, y, 2, half); r.texture.forEach((t, i) => { t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = i ? THREE.NearestFilter : f; t.generateMipmaps = false; }); return r; };
      this.rt = two(a, b, THREE.NearestFilter); this.hist = [0, 1].map(() => two(a * this.Q.up, b * this.Q.up, THREE.LinearFilter)); this.mDraw.uniforms.uScale.value.set(w / a, h / b, 0);
    }
    // the clouds of a look (SF.AIR_LOOK, a row in look.air). Only the light is made anew when nothing but the sun has changed
    setLook(L, I) {
      const A = L.air, W = U.uCloudVol.value, K = U.uCloudK.value, m = this.mMap.uniforms, key = JSON.stringify(A || 0), c3 = (u, a, k) => u.value.set(a[0] * k, a[1] * k, a[2] * k), l = this.light;
      if (!A) { W.y = 0; this.key = key; this.ok = false; return; } W.x = A.base; W.y = A.high; K.set(A.dense, A.rough, A.edge, A.torn); this.wind = A.wind;
      if (key !== this.key) { this.key = key; A.kinds.forEach((k, i) => m.uKind.value[i].fromArray(k)); m.uLid.value.set(A.lid || 0, A.lidHigh || 0, A.hang == null ? 8 : A.hang, 0); m.uLong.value.set(Math.sqrt(A.long || 1), 1 / Math.sqrt(A.long || 1)); m.uSeed.value = A.seed || 1; m.uHigh.value = A.high; this.todo.map = true; }
      c3(l.uCloudSun, L.cloud, A.sun || 0.95); c3(l.uCloudTop, I.up, A.sky || 0.75); { const g = I.dn[0] * 0.2126 + I.dn[1] * 0.7152 + I.dn[2] * 0.0722; c3(l.uCloudLow, I.dn.map((x) => x * 0.45 + g * 0.55), A.land || 0.85); }      // (green land makes no green clouds)
      this.todo.light = Math.max(this.todo.light, 1); this.lit = 0;
    }
    // (the map strews them one by one, like cotton balls: those that stand near each other become one, the larger the more there were)
    setClouds(list) {
      const d = this.own.image.data, f = (x) => ((x / SPAN) % 1 + 1) % 1, way = (a, b) => a - b - Math.round((a - b) / SPAN) * SPAN, REACH = 150, left = list.slice(), out = [], near = (c) => left.filter((q) => Math.hypot(way(q.x, c.x), way(q.z, c.z)) < REACH);
      while (left.length && out.length < OWN) {
        let c = left[0], g = near(c); for (const q of left) { const l = near(q); if (l.length > g.length) { c = q; g = l; } }
        const n = g.length, x = c.x + g.reduce((a, q) => a + way(q.x, c.x), 0) / n, z = c.z + g.reduce((a, q) => a + way(q.z, c.z), 0) / n, h = Math.abs(Math.sin(c.x * 12.9898 + c.z * 78.233) * 43758.5453) % 1; out.push([f(x), f(z), Math.min(190, (44 + 34 * h) * Math.sqrt(0.55 + 0.45 * n)), n]); for (const q of g) left.splice(left.indexOf(q), 1);
      }
      out.forEach((o, i) => d.set(o, i * 4)); this.own.needsUpdate = true; this.mMap.uniforms.uOwnN.value = out.length; this.todo.map = true;
    }
    // before the scene: the wind, and whatever has to be baked. all: at once (a new map, a cut, a scripted scene), else a few slices a frame
    update(r, time, all) {
      this.quality(r); const W = U.uCloudVol.value; if (!this.on) { this.drift.set(0, 0, 0); return; } const dt = Math.min(0.1, Math.max(0, time - this.last)); this.last = time; this.drift.set(this.wind[0] * dt, 0, this.wind[1] * dt); W.z = (W.z + this.drift.x) % SPAN; W.w = (W.w + this.drift.z) % SPAN;
      if (this.todo.map) { this.fresh = true; const P = this.post; P.pass(r, this.mMap, this.mapA); this.mFar.uniforms.uMapA.value = this.mapA.texture; P.pass(r, this.mFar, this.map); this.todo.map = false; this.todo.light = 1e3; this.ok = false; }
      if (this.todo.light) {
        const n = this.Q.high, done = () => { this.todo.light = this.lit = 0; gfx._cloudAge = 1e9; this.todo.bank = U.uBank.value.x > 0; }; if (this.todo.light > 1 || all) { this.lit = 0; this.slices(r, this.mLight, this.mLight.uniforms.uH, this.vol, 0, n, n); done(); }
        else { this.calm = 0; const a = this.lit, b = Math.min(n, a + 6); this.slices(r, this.mLight, this.mLight.uniforms.uH, this.vol, a, b, n); this.lit = b; if (b >= n) done(); }
      }
      if (this.todo.bank && (all || this.fresh || ++this.calm > 12)) { this.todo.bank = this.fresh = false; this.post.pass(r, this.mBank, this.bankT); gfx._cloudAge = 1e9; }      // (the dearest of these pictures: while somebody turns the hour it waits until the hand is still)
      r.setRenderTarget(null);
    }
    panorama(r, p) { this.mPan.uniforms.uCamP.value.copy(p); if (this.on) this.post.pass(r, this.mPan, this.panT); else { const c = r.getClearAlpha(); r.setRenderTarget(this.panT); r.setClearAlpha(1); r.clear(true, false, false); r.setClearAlpha(c); } r.setRenderTarget(null); }
    // after the scene (its depth is known): the picture of the clouds for this frame
    draw(r, camera, still) {
      const O = this.over, M = this.on ? this.mDraw : this.other; if (!M || !camera.isPerspectiveCamera || U.uFogOn.value < 0.5 || !this.Q) { O.uAirOn.value = 0; this.ok = false; return false; }
      const P = this.post, C = this.cam, m = this.mTime.uniforms, s = this.mDraw.uniforms.uScale.value; if (this.w !== P.w || this.h !== P.h || !this.rt) this.size(P.w, P.h);
      C.uCamWorld.value.copy(camera.matrixWorld); C.uCamP.value.copy(camera.position); const step = () => { s.z = this.n = (this.n + 1) % 64; if (M === this.mDraw) this.jit.value.set(HALTON[this.n % 16][0], HALTON[this.n % 16][1]); else this.jit.value.set(0.5, 0.5); }; step(); P.pass(r, M, this.rt);
      const near = (a) => Math.round(a / SPAN) * SPAN, sx = near(camera.position.x - this.p0.x), sz = near(camera.position.z - this.p0.z), jump = !this.ok || Math.hypot(camera.position.x - sx - this.p0.x, camera.position.y - this.p0.y, camera.position.z - sz - this.p0.z) > 40;
      m.uNew.value = this.rt.texture[0]; m.uNewD.value = this.rt.texture[1]; m.uOld.value = this.hist[0].texture[0]; m.uOldVP.value.copy(this.vp0); m.uBack.value.set(this.drift.x + sx, 0, this.drift.z + sz); m.uK.value = jump ? 1 : this.Q.k;
      P.pass(r, this.mTime, this.hist[1]); this.hist.reverse(); this.vp0.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.p0.copy(camera.position); this.ok = true;
      if (jump && !still) for (let i = 0; i < 9; i++) { step(); m.uK.value = 1 / (i + 2); m.uBack.value.set(0, 0, 0); m.uOldVP.value.copy(this.vp0); P.pass(r, M, this.rt); m.uOld.value = this.hist[0].texture[0]; P.pass(r, this.mTime, this.hist[1]); this.hist.reverse(); }      // the first picture after a cut has no past: it looks a few times
      O.uAir.value = this.hist[0].texture[0]; O.uAirD.value = this.hist[0].texture[1]; O.uAirOn.value = 1; return true;
    }
    stats() { const Q = this.Q || {}; return { on: this.on, steps: Q.steps, size: [this.aw, this.ah], noise: Q.noise, light: [Q.wide, Q.high], own: this.mMap.uniforms.uOwnN.value }; }
  }
  SF.Air = Air;
})(window);
