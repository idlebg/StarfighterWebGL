// sf_air.js — what stands in the air: clouds with a volume, on every level the same ones. LOW and HIGH look at them with fewer
// steps through a smaller picture, ULTRA with many; one can fly through them, and their shade lies on land and sea.
//   gfx.air.setClouds(list)   the map's own cloud objects (id 60) join the world's clouds: [{ x, z }] scene positions
//   gfx.air.stats()           sizes and steps, for tests and the bench
//   gfx.air.other             a material that is drawn in the place of the clouds where there are none (the dust of space, sf_space_belt.js)
// How it is made. A map of the whole world (256², it repeats like the world every 2048 units) says how high a cloud stands over
// every place; its bases are flat and lie at one height (SF.AIR_LOOK, sf_sky.js), its top follows the size of the cloud. A noise
// volume (made here on the card) roughens it with big billows. From that comes THE FORM, a block of texels over the whole world: how
// many units a place lies inside a cloud (below 0: how far the nearest cloud is). A ray leaps over open sky by that number and never
// jumps into a cloud by surprise. A second block holds how much sun, sky and ground light gets to every place inside: looked up once a
// step, so light is cheap. Small billows are cut out of the form only where a ray meets its skin. The blocks are made anew only when
// the sun or the world changes; the wind moves everything together.
// Every level takes one clean look a frame at a part of the size of the screen (no noise, no past: nothing crawls, smears or breaks
// into blocks, however fast one flies and however few pictures a second there are); a coarse look before it finds out how far the
// way is clear. Only the dust of space still lays its frames over each other.
//   uCloudVol: height of the bases, height of the layer (0 = no clouds), how far the wind has carried them (x, z)
//   uCloudK:   light a unit of cloud takes away, how rough the outline is, how soft its edge, how deep it is torn (units)
// invented look: the original has cloud sprites only.
(function (root) {
  'use strict';
  const SF = root.SF, gfx = SF.gfx, U = gfx.U, v = (x) => ({ value: x }), M4 = () => new THREE.Matrix4(), V4 = (a, b, c, d) => new THREE.Vector4(a || 0, b || 0, c || 0, d || 0), SPAN = 256 * SF.CELL, MAP = 256, OWN = 160, UNDER = 18, OVER = 10;      // the blocks reach so far under the bases and over the layer
  Object.assign(U, { uCloudVol: v(V4(140, 0, 0, 0)), uCloudK: v(V4(0.06, 30, 10, 9)), uWeather: v(null), uNoise3: v(null), uCloudLight: v(null), uCloudForm: v(null), uHazeTex: v(null), uAuroraTex: v(null), uCloudGlow: v(null), uSwirl: v(null) });

  const HASH = /* glsl */`
    vec3 hash3(ivec3 p) { uvec3 q = uvec3(p) * 1664525u + 1013904223u; q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y; q ^= q >> 16u; q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y; return vec3(q) * (1.0 / 4294967295.0); }`;
  // the noise volume, one slice a pass. R: billows, round domes with creases between them like a cauliflower (cells of 1/4, 1/8, 1/16), G: soft
  // waves, B: small billows (1/8, 1/16, 1/32)
  const NOISE_FS = /* glsl */`
    varying vec2 vUv; uniform float uZ; uniform int uMore;      // uMore 1: a fourth, still smaller size in B (ULTRA); 2: the swirl, a flow without springs (x, z, height) that pulls billows into threads, A: where they fray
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
    vec3 pull(vec3 p) { return vec3(waves(p, 4) + waves(p, 9) * 0.45, waves(p + 0.37, 4) + waves(p + 0.37, 9) * 0.45, waves(p + 0.71, 4) + waves(p + 0.71, 9) * 0.45); }
    void main() {
      vec3 p = vec3(vUv, uZ);
      if (uMore == 2) { const vec2 e = vec2(0.012, 0.0); vec3 x = pull(p + e.xyy) - pull(p - e.xyy), y = pull(p + e.yxy) - pull(p - e.yxy), z = pull(p + e.yyx) - pull(p - e.yyx); gl_FragColor = vec4(clamp(vec3(y.z - z.y, z.x - x.z, x.y - y.x) * 1.9 + 0.5, 0.0, 1.0), clamp(waves(p + 0.11, 3) * 1.4 + 0.5, 0.0, 1.0)); return; }
      float a = puffs(p, 4) * 0.60 + puffs(p, 8) * 0.27 + puffs(p, 16) * 0.13, b = puffs(p, 8) * 0.55 + puffs(p, 16) * 0.30 + puffs(p, 32) * 0.15; if (uMore == 1) b = b * 0.93 + puffs(p, 64) * 0.07;
      gl_FragColor = vec4(clamp(a * 1.5 - 0.5, 0.0, 1.0), clamp(0.5 + (waves(p, 4) + waves(p, 8) * 0.5 + waves(p, 16) * 0.25) * 0.85, 0.0, 1.0), clamp(b * 1.5 - 0.5, 0.0, 1.0), 1.0);
    }`;
  // the same once more with a look toward the sun in A: the billows as they are a few units further that way. So one look tells how a bump stands to the light (LOW and HIGH; made anew when the sun moves)
  const SHADED_FS = /* glsl */`
    varying vec2 vUv; uniform float uZ; uniform vec4 uShift; uniform highp sampler3D uPlain;
    void main() { vec4 a = texelFetch(uPlain, ivec3(gl_FragCoord.xy, int(uZ)), 0), b = textureLod(uPlain, vec3(vUv, (uZ + 0.5) / float(textureSize(uPlain, 0).z)) + uShift.xyz, 0.0); gl_FragColor = vec4(a.rgb, uShift.w > 0.5 ? b.b : b.r); }`;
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
  const SMOOTH_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uMapA;
    void main() { ivec2 c = ivec2(gl_FragCoord.xy), n = textureSize(uMapA, 0); vec4 a = vec4(0.0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) a += texelFetch(uMapA, (c + ivec2(x, y) + n) % n, 0) * (x == 0 ? 0.5 : 0.25) * (y == 0 ? 0.5 : 0.25); gl_FragColor = a; }      // steep sides without steps`;
  const FIELD = /* glsl */`
    uniform sampler2D uWeather; uniform highp sampler3D uNoise3; uniform vec4 uCloudVol, uCloudK;
    vec4 cloudMap(vec2 xz) { vec4 w = textureLod(uWeather, (xz - uCloudVol.zw) / ${SPAN.toFixed(1)}, 0.0); w.rgb *= 100.0; return w; }
    vec3 inBlock(vec3 p) { return vec3((p.xz - uCloudVol.zw) / ${SPAN.toFixed(1)}, (p.y - uCloudVol.x + ${UNDER.toFixed(1)}) / (uCloudVol.y + ${(UNDER + OVER).toFixed(1)})); }
    vec3 ofBlock(vec2 uv, float h) { return vec3(uv.x * ${SPAN.toFixed(1)} + uCloudVol.z, uCloudVol.x - ${UNDER.toFixed(1)} + h * (uCloudVol.y + ${(UNDER + OVER).toFixed(1)}), uv.y * ${SPAN.toFixed(1)} + uCloudVol.w); }
    // how deep a place lies inside a cloud, roughly (below 0: outside), without the small billows. The noise also pushes the map to the side: sides bulge and hang over
    float cloudField(vec3 p) {
      vec3 q = vec3(p.x - uCloudVol.z, p.z - uCloudVol.w, p.y); vec4 w = cloudMap(p.xz), b = textureLod(uNoise3, q / 256.0, 0.0); float y = p.y - uCloudVol.x - w.g; y += (textureLod(uNoise3, q * ${(13 / SPAN).toFixed(8)}, 0.0).g - 0.5) * 0.5 * uCloudK.y * smoothstep(34.0, 4.0, y);      // (the flat foot is not cut with a ruler)
      float H = textureLod(uWeather, (p.xz + (b.gr - 0.5) * vec2(44.0, 26.0) - uCloudVol.zw) / ${SPAN.toFixed(1)}, 0.0).r * 100.0;
      return min(min(y * 1.8 + 2.0, (H - y) * 0.9) + (b.r - 0.56) * min(uCloudK.y * 2.0, H + 6.0) * smoothstep(-2.0, 18.0, y), (H - 1.0) * 1.5);
    }`;
  // the form, one slice a pass. uPass 0: the field as it is; 1: next to its surface how far that is, by where the field goes through zero on the way to each neighbour; 2, again and again:
  // from texel to texel how far the nearest surface is, first to the next one, then over two and four (uFar): up to 110 units are known. After that a stride as long as the number says never lands inside a cloud
  const FORM_FS = /* glsl */`
    varying vec2 vUv; uniform vec2 uH; uniform vec3 uCell; uniform int uPass, uFar; uniform highp sampler3D uWas;
    ${FIELD}
    void main() {
      if (uPass == 0) { gl_FragColor = vec4(cloudField(ofBlock(vUv, uH.x)), 0.0, 0.0, 1.0); return; }
      ivec3 n = textureSize(uWas, 0), c = ivec3(gl_FragCoord.xy, int(uH.y)); float s = texelFetch(uWas, c, 0).r, m = uPass == 1 ? 0.0 : abs(s); bool here = s > 0.0;
      for (int z = -1; z <= 1; z++) { if (c.z + z * uFar < 0 || c.z + z * uFar >= n.z) continue; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        int k = abs(x) + abs(y) + abs(z); if (k == 0 || (uPass == 1 && k > 1)) continue; float q = texelFetch(uWas, ivec3((c.xy + ivec2(x, y) * uFar + n.xy) % n.xy, c.z + z * uFar), 0).r, l = length(vec3(x, y, z) * uCell) * float(uFar);
        if (uPass == 1) { if ((q > 0.0) != here) { l *= abs(s) / max(abs(s) + abs(q), 1e-3); m += 1.0 / max(l * l, 1e-4); } } else m = min(m, (q > 0.0) == here ? abs(q) + l : l);
      } }
      if (uPass == 1) m = m > 0.0 ? 1.0 / sqrt(m) : 110.0; gl_FragColor = vec4(here ? m : -m, 0.0, 0.0, 1.0);
    }`;
  // the light inside, one slice a pass: R sun (exp(-way through cloud / 60 units)), G sky from above, B light from the land below, A the form once more (32 units either way), so that one look brings all
  const LIGHT_FS = /* glsl */`
    varying vec2 vUv; uniform vec2 uH; uniform vec3 uSun1Dir; uniform highp sampler3D uCloudForm;
    ${FIELD}
    float dens(vec3 p) { return clamp((textureLod(uCloudForm, inBlock(p), 0.0).r - uCloudK.w * 0.3) / uCloudK.z, 0.0, 1.0); }
    void main() {
      vec3 p = ofBlock(vUv, uH.x), s = normalize(vec3(uSun1Dir.x, max(uSun1Dir.y, 0.06), uSun1Dir.z)); float a = 0.0, b = 0.0, c = 0.0, t = 3.0, d = 5.0;
      for (int i = 0; i < 12; i++) { a += dens(p + s * t) * d; t += d; d *= 1.33; }
      t = 4.0; d = 8.0; for (int i = 0; i < 4; i++) { b += dens(p + vec3(0.18, 1.0, 0.1) * t) * d; c += dens(p - vec3(0.1, 1.0, -0.18) * t) * d; t += d; d *= 1.8; }
      gl_FragColor = vec4(exp(-a / 60.0), exp(-b / 45.0), exp(-c / 45.0), texelFetch(uCloudForm, ivec3(gl_FragCoord.xy, int(uH.y)), 0).r / 64.0 + 0.5);
    }`;
  // ULTRA: light that has been thrown on many times. Every place gathers from twenty sides what the cloud round it held in the round before, and what comes in from outside where the way is clear; after a dozen rounds
  // nothing changes any more: white crowns, sides that glow through, bases dark where the cloud is thick. (Forward scattering is taken out, so a unit counts a fifth: the similarity rule.) R: of the sun, G: of the sky
  // above, B: of the land, A: of the bright sky low on the sun's side
  const GLOW_FS = /* glsl */`
    varying vec2 vUv; uniform vec2 uH; uniform float uShare; uniform int uRound; uniform vec3 uSun1Dir; uniform highp sampler3D uCloudForm, uCloudLight, uWas;
    ${FIELD}
    ${HASH}
    float dens(vec3 p) { return clamp((textureLod(uCloudForm, inBlock(p), 0.0).r - uCloudK.w * 0.25) / uCloudK.z, 0.0, 1.0); }
    void main() {
      vec3 p = ofBlock(vUv, uH.x), h = hash3(ivec3(gl_FragCoord.xy, int(uH.y) + uRound * 97)); ivec3 c = ivec3(gl_FragCoord.xy, int(uH.y)); if (textureLod(uCloudForm, inBlock(p), 0.0).r < -20.0) { gl_FragColor = vec4(0.0); return; }
      float K = uCloudK.x * 0.62, lo = uCloudVol.x - ${UNDER.toFixed(1)}, hi = uCloudVol.x + uCloudVol.y + ${OVER.toFixed(1)}; vec4 sum = vec4(0.0); vec2 s = normalize(uSun1Dir.xz);
      for (int i = 0; i < 20; i++) {
        float y = 1.0 - 2.0 * (float(i) + h.x) / 20.0, r = sqrt(max(1.0 - y * y, 0.0)), a = float(i) * 2.39996323 + h.y * 6.2831853, T = 1.0, t = 0.0, dt = 6.0; vec3 d = vec3(cos(a) * r, y, sin(a) * r);
        for (int k = 0; k < 9; k++) { vec3 q = p + d * (t + dt * h.z); if (q.y < lo || q.y > hi || T < 0.02) break; float x = exp(-dens(q) * K * dt); if (x < 0.999) sum += textureLod(uWas, inBlock(q), 0.0) * (T * (1.0 - x)); T *= x; t += dt; dt *= 1.35; }
        sum += T * vec4(0.0, smoothstep(-0.05, 0.35, y), smoothstep(0.05, -0.35, y), 3.0 * pow(max(dot(d.xz, s), 0.0), 2.0) * smoothstep(-0.12, 0.04, y) * smoothstep(0.65, 0.10, y));
      }
      sum /= 20.0; sum.r += 0.25 * pow(max(textureLod(uCloudLight, inBlock(p), 0.0).r, 0.002), 60.0 * K); gl_FragColor = mix(texelFetch(uWas, c, 0), sum, uShare);
    }`;
  // a ray through the layer. fa: units it may go, way: how far away the cloud is that it saw. rgb light, a: what shines through
  const RAY = /* glsl */`
    #define OUT 0.03      // so little light through it is none
    uniform highp sampler3D uCloudLight; uniform vec3 uCloudSun, uCloudTop, uCloudLow; uniform vec4 uStep, uFlash; uniform int uSteps; float gFrom = 0.0, gTo = 1e5;      // nothing nearer than gFrom, nothing behind gTo
    float hg(float c, float g) { float q = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (q * sqrt(q)); }
    // the way through the layer: x from, y to. The land fades away between 1370 and 1900 units; the clouds go on far behind it (uStep.w), so what stands there half gone lets them through
    vec2 through(vec3 ro, vec3 rd, float last) { float iy = 1.0 / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y), a = (uCloudVol.x - 16.0 - ro.y) * iy, b = (uCloudVol.x + uCloudVol.y + 8.0 - ro.y) * iy; return vec2(max(min(a, b), gFrom), min(max(a, b), min(last, gTo))); }
    // light that went once, a few times, many times round inside: each reaches deeper and forgets more of where it came from. od: how much cloud lies toward the sun, face: does the bump look at it (0..1)
    vec3 sunIn(float p1, float p2, float od, float face) { float x = exp(-od * 0.112), x2 = x * x, x4 = x2 * x2; return uCloudSun * (p1 * x4 * x4 * x2 * (0.35 + 1.30 * face) + 0.50 * p2 * x4 * (0.60 + 0.80 * face) + 0.20 * x); }
    vec4 finish(vec3 C, float T, float way, vec3 ro, vec3 rd) {
      T = (T - OUT) / (1.0 - OUT); vec3 p = ro + rd * way; float k = 1.0 - clamp(T, 0.0, 1.0), e = 1.0 - smoothstep(uStep.w * 0.55, uStep.w * 0.97, way), h = uFogOn > 0.5 ? hazeAmount(p, way) : 0.0;
      return vec4(mix(C, hazeColor(rd) * 0.92 * k, h) * e, 1.0 - k * e);
    }`;
  // the clean look. A ray leaps by the form to the skin of a cloud, finds the very place where it goes in, and from there takes short strides until nothing shines through any more. Between two places it takes the
  // depth as a straight line and adds up exactly how dense that is: neighbours never differ by a stride, so there are no bands and no noise is needed to hide them.
  // Every bump is lit by itself: the noise knows how it goes on toward the sun (TOSUN units, SHADED_FS), HIGH looks once more further on, the block knows the rest of the way
  const TOSUN = 5, MARCH = /* glsl */`
    ${RAY}
    uniform highp sampler3D uCloudForm;
    #define TOSUN ${TOSUN.toFixed(1)}
    // how much the small billows take away at a place (0..1), and at one a few units toward the sun; cells of 20, 10, 5 units on LOW, 12, 6, 3 on HIGH, near by down to 1. At the foot they are turned round into wisps
    float gWave;      // (the soft waves of the same look)
    vec2 billows(vec3 p, float s, float t) {
      vec3 q = vec3(p.x - uCloudVol.z, p.z - uCloudVol.w, p.y);
    #if LOOKS > 1
      vec4 n = textureLod(uNoise3, q * ${(21 / SPAN).toFixed(8)} - vec3(0.0, 0.0, uTime * 0.008), 0.0); vec2 e = n.ba;
      #ifdef PLAIN      // (ULTRA's noise has no look toward the sun in it: its far pictures take one)
        e.y = textureLod(uNoise3, (q + uSun1Dir.xzy * TOSUN) * ${(21 / SPAN).toFixed(8)} - vec3(0.0, 0.0, uTime * 0.008), 0.0).b;
      #endif
      if (t < 420.0) e = mix(e, textureLod(uNoise3, q * ${(85 / SPAN).toFixed(8)}, 0.0).ba, 0.28 * (1.0 - smoothstep(260.0, 420.0, t)));
    #else
      vec4 n = textureLod(uNoise3, q * ${(26 / SPAN).toFixed(8)} - vec3(0.0, 0.0, uTime * 0.008), 0.0); vec2 e = n.ra;
    #endif
      gWave = n.g;       e = mix(e, vec2(0.55), smoothstep(800.0, 2200.0, t)); return (1.0 - mix(1.0 - e, e, smoothstep(0.0, 22.0, p.y - uCloudVol.x))) * (1.0 - smoothstep(12.0, 30.0, s));
    }
    #define CUT(s, b) ((s) + min(uCloudK.w * 0.34, 3.5) - uCloudK.w * 1.25 * (b))      // what is left of a depth when the billows have taken theirs
    float ramp(float d, float soft) { return d <= 0.0 ? 0.0 : d < soft ? d * d / (2.0 * soft) : d - soft * 0.5; }
    vec4 clouds(vec3 ro, vec3 rd, float fa, out float way) {
      float veil = smoothstep(1368.0, 1880.0, fa), last = veil > 0.0 ? uStep.w : fa; vec4 none = vec4(0.0, 0.0, 0.0, 1.0); way = min(fa, 1900.0); if (uCloudVol.y < 1.0) return none; vec2 span = through(ro, rd, last); float t = span.x, end = span.y; if (t >= end) return none;
      float cs = dot(rd, uSun1Dir), p1 = min(mix(hg(cs, -0.22), hg(cs, 0.76), 0.55), 7.0), p2 = min(mix(hg(cs, -0.10), hg(cs, 0.40), 0.55), 3.5), T = 1.0, seen = 0.0, sum = 0.0, ext = uCloudK.x * 2.6, t0 = t, d0 = -1.0; vec3 C = vec3(0.0); bool in_ = false;
      for (int i = 0; i < uSteps; i++) {
        vec3 p = ro + rd * t; vec4 v = textureLod(uCloudLight, inBlock(p), 0.0); float s = v.a * 64.0 - 32.0, thin = 0.22 + 0.78 * smoothstep(8.0, 70.0, t), near = uStep.x / thin + t * uStep.y, d = s; vec2 torn = vec2(0.0); gWave = 0.5; if (s > -0.36 * uCloudK.w && s < 30.0) { torn = billows(p, s, t); d = CUT(s, torn.x) + t * 0.002; }
        if (d <= 0.0 && d0 <= 0.0) { if (t >= end) break; float go = s <= -0.36 * uCloudK.w ? -s - 0.15 * uCloudK.w : -d * 0.8; if (s < -31.0) go = max(go, -0.88 * textureLod(uCloudForm, inBlock(p), 0.0).r - 0.36 * uCloudK.w); t0 = t; d0 = d; t = min(t + max(go, 1.8 + t * 0.0075), end); in_ = false; continue; }      // (short strides along the skin, or thin rims are missed and the outline gets steps)
        if (!in_ && t - t0 > near * 1.1) { in_ = true; if (d0 <= 0.0) { t = mix(t0, t, -d0 / max(d - d0, 1e-3)) + near * 0.5; continue; } }      // it went in somewhere on the last stride: back to that place
        in_ = true; float dt = t - t0, soft = uCloudK.z * 0.42 + t * uStep.z, y = p.y - uCloudVol.x, dens = abs(d - d0) < 0.05 ? clamp(d / soft, 0.0, 1.0) : (ramp(d, soft) - ramp(d0, soft)) / (d - d0);
        if (dens > 0.002) {
          float g = CUT(s, torn.y), od = clamp(g / (soft + 2.0), 0.0, 1.0) * TOSUN * 1.25, face = clamp(0.5 + (d - max(g, -8.0)) / 9.0, 0.0, 1.0), r = v.r, nook = 1.0 - 0.62 * torn.x * smoothstep(9.0, 0.0, d);      // nook: between two billows little sky arrives
        #if LOOKS > 1
          if (r > 0.02 && t < 1800.0) { vec3 q = p + uSun1Dir * 14.0; vec4 w = textureLod(uCloudLight, inBlock(q), 0.0); float s2 = w.a * 64.0 - 32.0; if (s2 > -0.36 * uCloudK.w && s2 < 30.0) s2 = CUT(s2, billows(q, s2, t + 140.0).x); od += clamp(s2 / (soft + 5.0), 0.0, 1.0) * 13.0; r = w.r; }
        #endif
          od = (od - log(max(r, 0.004)) * 60.0) * uCloudK.x; vec3 l = sunIn(p1, p2, od, face) + (uCloudTop * (0.20 + 0.80 * v.g) * smoothstep(-6.0, 40.0, y) + uCloudLow * v.b) * nook;
        #if LOOKS > 1
          if (y < 30.0) gWave = textureLod(uNoise3, vec3(p.x - uCloudVol.z, p.z - uCloudVol.w, p.y * 0.5) * ${(13 / SPAN).toFixed(8)}, 0.0).g;
        #endif
          if (y < 30.0) l *= mix(1.0, 0.55 + 0.90 * smoothstep(0.28, 0.70, gWave), smoothstep(30.0, 2.0, y));      // the underside: bellies that hang, and darker folds between them
          if (uFlash.w > 0.002) { vec3 q = p - uFlash.xyz; l += vec3(3.4, 4.0, 6.4) * uFlash.w * exp(-dot(q, q) / 30000.0); }
          float k = 1.0 - exp(-dens * ext * thin * dt); if (t > fa) k *= veil; C += l * (T * k); sum += t * T * k; seen += T * k; T *= 1.0 - k;      // thinner close to the eye: one still sees one's ship in there
        }
        if (T < OUT || t >= end) break; t0 = t; d0 = d; t = min(t + (d > 0.0 ? near * (1.0 + 1.6 * (1.0 - T)) : max(-d * 0.5, near)), end);
      }
      if (seen < 0.002) return none; way = sum / seen; return finish(C, T, way, ro, rd);
    }`;
  // the coarse look before it: how far a whole tile of 8 x 8 texels goes without touching a cloud (x), and behind what it touches none any more (y). The ray is a cone as wide as the tile. Where all that the
  // tile will look at ends before the first cloud (land, a clear sky) nothing is drawn at all (TILE_VS)
  const CONE_FS = /* glsl */`
    uniform mat4 uInvProj, uCamWorld; uniform vec3 uCamP, uTiles, uScale; uniform vec4 uStep; uniform highp sampler3D uCloudForm; uniform highp sampler2D uDepth;
    ${FIELD}
    // how far one may go from t: over or under the layer as far as it is away, inside by the form; below 1.5: there is a cloud
    float room(vec3 rd, float t) {
      vec3 p = uCamP + rd * t; float r = t * uTiles.z, gap = max(uCloudVol.x - 16.0 - p.y, p.y - uCloudVol.x - uCloudVol.y - 8.0) - r; return gap > 2.0 ? gap / (abs(rd.y) + uTiles.z) : -textureLod(uCloudForm, inBlock(p), 0.0).r * 0.88 - 0.36 * uCloudK.w - r;
    }
    void main() {
      vec4 f = uInvProj * vec4(gl_FragCoord.xy / uTiles.xy * 2.0 - 1.0, 1.0, 1.0); vec3 rv = normalize(f.xyz / f.w), rd = mat3(uCamWorld) * rv; float t = 0.0, e = uStep.w, z = 0.0;
      for (int i = 0; i < 48; i++) { float go = room(rd, t); if (go < 1.5 || t > e) break; t += go; }
      if (t < e) for (int i = 0; i < 48; i++) { float go = room(rd, e); if (go < 1.5 || e < t) break; e -= go; }
      if (t < e) { ivec2 lim = textureSize(uDepth, 0) - 1, c = ivec2(gl_FragCoord.xy) * 8; for (int k = 0; k < 64; k++) z = max(z, texelFetch(uDepth, min(ivec2((vec2(c + ivec2(k & 7, k >> 3)) + 0.5) * uScale.xy), lim), 0).r); if (z < 0.99999) { f = uInvProj * vec4(0.0, 0.0, z * 2.0 - 1.0, 1.0); if (f.z / f.w > rv.z * t * 0.97) e = 0.0; } }      // (the farthest thing in it)
      gl_FragColor = vec4(t < e ? t - 1.0 : 1e4, e + 2.0, 0.0, 1.0);
    }`;
  // one square a tile, and none where the coarse look says that there is nothing to see: an instance is a tile, uTiles as above, uFrom the coarse look. Whoever lays the clouds over a picture may take it for his
  // vertex shader and draw with gfx.air.lay(renderer, material, target): then most of the screen is not touched at all
  const TILE_VS = SF.AIR_TILES = /* glsl */`
    uniform highp sampler2D uFrom; uniform vec3 uTiles; varying vec2 vUv;
    void main() { ivec2 n = textureSize(uFrom, 0), c = ivec2(gl_InstanceID % n.x, gl_InstanceID / n.x); vUv = min((vec2(c) + position.xy) / uTiles.xy, 1.0); gl_Position = texelFetch(uFrom, c, 0).r > 9e3 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(vUv * 2.0 - 1.0, 0.0, 1.0); }`;
  // ULTRA: the same clean way through the cloud with shorter strides, billows down to a third of a unit near by, pulled into threads by a swirl where the cloud frays, four looks toward the sun through all of them,
  // and the light that went round inside many times (GLOW_FS)
  const RICH = /* glsl */`
    ${RAY}
    uniform highp sampler3D uCloudForm, uCloudGlow, uSwirl; uniform vec3 uCloudSide; uniform int uOne; float gWave, gFray;
    float formAt(vec3 p) { return textureLod(uCloudForm, inBlock(p), 0.0).r; }
    float billows(vec3 p, float s, float t) {
      vec3 q = vec3(p.x - uCloudVol.z, p.z - uCloudVol.w, p.y); float foot = smoothstep(26.0, 0.0, p.y - uCloudVol.x); vec4 w = textureLod(uSwirl, q * ${(16 / SPAN).toFixed(8)}, 0.0); gFray = max(smoothstep(0.60, 0.88, w.a), foot * 0.6);
      q += (w.xyz - 0.5) * (3.0 + 13.0 * gFray); vec4 n = textureLod(uNoise3, q * ${(21 / SPAN).toFixed(8)} - vec3(0.0, 0.0, uTime * 0.008), 0.0); float e = n.b; gWave = n.g;
      if (t < 800.0) e += (textureLod(uNoise3, q * ${(85 / SPAN).toFixed(8)} - vec3(0.0, 0.0, uTime * 0.012), 0.0).b - 0.55) * 0.45 * (1.0 - smoothstep(500.0, 800.0, t)); if (t < 220.0) e += (textureLod(uNoise3, q * ${(341 / SPAN).toFixed(8)}, 0.0).b - 0.55) * 0.16 * (1.0 - smoothstep(120.0, 220.0, t));
      e = clamp(e, 0.0, 1.0); return (1.0 - mix(e, 1.0 - e, max(foot, gFray * 0.55))) * (1.0 - smoothstep(14.0, 34.0, s));
    }
    #define CUT(s, b) ((s) + min(uCloudK.w * 0.34, 3.5) - uCloudK.w * 1.25 * (b))
    float ramp(float d, float soft) { return d <= 0.0 ? 0.0 : d < soft ? d * d / (2.0 * soft) : d - soft * 0.5; }
    vec4 clouds(vec3 ro, vec3 rd, float fa, out float way) {
      float veil = smoothstep(1368.0, 1880.0, fa), last = veil > 0.0 ? uStep.w : fa; vec4 none = vec4(0.0, 0.0, 0.0, 1.0); way = min(fa, 1900.0); if (uCloudVol.y < 1.0) return none; vec2 span = through(ro, rd, last); float t = span.x, end = span.y; if (t >= end) return none;
      float cs = dot(rd, uSun1Dir), p1 = min(0.60 * hg(cs, 0.84) + 0.30 * hg(cs, 0.35) + 0.10 * hg(cs, -0.40), 9.0), p2 = 0.70 * hg(cs, 0.50) + 0.30 * hg(cs, -0.20), p3 = 0.55 + 0.45 * hg(cs, 0.25), T = 1.0, seen = 0.0, sum = 0.0, ext = uCloudK.x * 5.5, t0 = t, d0 = -1.0; vec3 C = vec3(0.0); bool in_ = false;
      for (int i = 0; i < uSteps; i++) {
        vec3 p = ro + rd * t; float s = formAt(p), thin = 0.16 + 0.84 * smoothstep(5.0, 60.0, t), near = uStep.x / thin + t * uStep.y, d = s, torn = 0.0; gFray = 0.0; gWave = 0.5; if (s > -0.36 * uCloudK.w && s < 34.0) { torn = billows(p, s, t); d = CUT(s, torn) + t * 0.0008; }
        if (d <= 0.0 && d0 <= 0.0) { if (t >= end) break; float go = s <= -0.36 * uCloudK.w ? -s * 0.88 - 0.10 * uCloudK.w : -d * 0.7; t0 = t; d0 = d; t = min(t + max(go, 0.9 + t * 0.0035), end); in_ = false; continue; }
        if (!in_ && t - t0 > near * 0.8) { in_ = true; if (d0 <= 0.0) { t = mix(t0, t, -d0 / max(d - d0, 1e-3)) + near * 0.35; continue; } }
        in_ = true; float dt = t - t0, soft = uCloudK.z * (0.22 + 1.1 * gFray) + t * uStep.z, y = p.y - uCloudVol.x, dens = abs(d - d0) < 0.05 ? clamp(d / soft, 0.0, 1.0) : (ramp(d, soft) - ramp(d0, soft)) / (d - d0); dens *= (0.50 + 0.50 * smoothstep(0.0, 22.0, d)) * (1.0 - 0.45 * gFray);
        if (dens > 0.0015) {
          float wave = gWave, od = 0.0, h = 1.6, was = 0.0; vec3 q = p; for (int k = 0; k < 4 * uOne; k++) { q = p + uSun1Dir * h; float g = formAt(q); if (g > -0.36 * uCloudK.w && g < 34.0) g = CUT(g, billows(q, g, t + float(k) * 120.0)); od += clamp(g / (soft + h * 0.30), 0.0, 1.0) * (h - was); was = h; h *= 2.35; }
          od = (od - log(max(textureLod(uCloudLight, inBlock(q), 0.0).r, 0.004)) * 60.0) * ext; vec4 G = textureLod(uCloudGlow, inBlock(p), 0.0); float nook = 1.0 - 0.60 * torn * smoothstep(11.0, 0.0, d);      // nook: between two billows little of the light arrives that comes from everywhere
          vec3 l = uCloudSun * (0.47 * (p1 * exp(-od) + 0.62 * p2 * exp(-od * 0.36) + 0.38 * p3 * exp(-od * 0.13)) + 1.20 * pow(G.r, 1.35) * (0.25 + 0.75 * nook)) + (uCloudTop * G.g * 1.15 + uCloudLow * G.b * 1.1 + uCloudSide * G.a) * nook;
          if (y < 46.0) l *= mix(1.0, 0.42 + 0.90 * smoothstep(0.27, 0.72, textureLod(uNoise3, vec3(p.x - uCloudVol.z, p.z - uCloudVol.w, p.y * 0.5) * ${(13 / SPAN).toFixed(8)}, 0.0).g * 0.6 + wave * 0.4), smoothstep(46.0, 3.0, y));      // the underside: bellies that hang, and darker folds between them
          if (uFlash.w > 0.002) { vec3 f = uFlash.xyz - p; float fl = length(f), a = 0.0; for (int k = 1; k < 5 * uOne; k++) a += clamp(formAt(p + f * (float(k) * 0.2)) / 10.0, 0.0, 1.0); l += vec3(3.4, 4.0, 6.4) * (uFlash.w * 2.2 * exp(-fl * fl / 42000.0 - a * 0.2 * fl * ext * 0.10)); }
          float k = 1.0 - exp(-dens * ext * thin * dt); if (t > fa) k *= veil; C += l * (T * k); sum += t * T * k; seen += T * k; T *= 1.0 - k;      // thinner close to the eye: one still sees one's ship in there
        }
        if (T < OUT || t >= end) break; t0 = t; d0 = d; t = min(t + (d > 0.0 ? near * (1.0 + 2.2 * (1.0 - T)) : max(-d * 0.6, near * 0.6)), end);
      }
      if (seen < 0.0015) return none; way = sum / seen; return finish(C, T, way, ro, rd);
    }`;
  // the picture of the clouds, smaller than the screen. uScale: screen pixels a texel, z: which frame; uJit: where in its texel the ray goes through. uFrom: the coarse look before it
  const DRAW_FS = /* glsl */`
    layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oD; uniform highp sampler2D uDepth, uFrom; uniform mat4 uInvProj, uCamWorld; uniform vec3 uScale; uniform vec2 uJit; uniform sampler2D uLast, uLastD; uniform mat4 uLastVP; uniform vec4 uLastAt;
    ${FIELD}
    #ifdef RICHLY
    ${RICH}
    #else
    ${MARCH}
    #endif
    void main() {
      vec2 at = (floor(gl_FragCoord.xy) + uJit) * uScale.xy; ivec2 lim = textureSize(uDepth, 0) - 1, c = min(ivec2(at), lim); float z = texelFetch(uDepth, c, 0).r; vec2 ndc = at / vec2(lim + 1) * 2.0 - 1.0;
      vec4 q = uInvProj * vec4(ndc, z * 2.0 - 1.0, 1.0), f = uInvProj * vec4(ndc, 1.0, 1.0); vec3 rv = normalize(f.xyz / f.w), rd = mat3(uCamWorld) * rv; float l = length(q.xyz / q.w), way; if (z > 0.99999) l = 4000.0;
    #ifndef RICHLY
      if (uLastAt.w > 0.5) {      // a card that is behind looks only in every second picture (sf_ladder.js); between them the last one is seen from here. What it did not see is looked at now
        vec2 n = vec2(textureSize(uLastD, 0)), u = ndc * 0.5 + 0.5, d = texelFetch(uLastD, ivec2(u * n), 0).rg; for (int i = 0; i < 2; i++) { vec4 e = uLastVP * vec4(uCamP + rd * d.x - uLastAt.xyz, 1.0); u = e.xy / e.w * 0.5 + 0.5; d = texelFetch(uLastD, ivec2(clamp(u, 0.0, 0.999) * n), 0).rg; }
        float r = d.x * 1.3 + 30.0, m = min(l, r); if (min(u.x, u.y) > 0.0 && max(u.x, u.y) < 1.0 && abs(min(d.y, r) - m) < m * 0.03 + 2.0) { oC = textureLod(uLast, u, 0.0); oD = vec4(d.x, min(l, 2000.0), 0.0, 1.0); return; }
      }
    #endif
      vec2 way2 = texelFetch(uFrom, ivec2(gl_FragCoord.xy) / 8, 0).rg; gFrom = way2.x; gTo = way2.y; oC = clouds(uCamP, rd, l, way);
      oD = vec4(way, min(l, 2000.0), 0.0, 1.0);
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
  // two pictures of the clouds that are not of this moment, in one shader (uWhat). 0: the whole upper sky from where the camera is, for mirrors, water and the shade of things (sf_gfx.js mixes it into uSkyTex).
  // 1: the far banks: the same clouds six times as large, beyond the edge of the world. One stands under them in an open spot of the map and looks at what is more than 640 units
  // away; along the horizon they rise and sink. A picture of the lowest degrees of the sky (uBank.y), made once for a look; sf_sky.js lays it behind the cirrus
  const FAR_SKY_FS = /* glsl */`
    varying vec2 vUv; uniform vec4 uBank; uniform int uWhat;
    ${FIELD}
    ${MARCH}
    void main() {
      float az = (vUv.x - 0.5) * 6.2831853, y = vUv.y * vUv.y, el = uWhat == 0 ? asin(min(y + 0.004, 1.0)) : vUv.y * uBank.y, way, fa = 4000.0; vec3 rd = vec3(cos(az) * cos(el), sin(el), sin(az) * cos(el)), ro = uCamP;
      if (uWhat == 1) {
        float g = sin(az * 2.0 + uBank.z * 40.0) * 0.30 + sin(az * 3.0 + uBank.z * 71.0) * 0.27 + sin(az * 5.0 + uBank.z * 17.0) * 0.22 + sin(az * 11.0 + uBank.z * 93.0) * 0.10, here = smoothstep(0.55, -0.75, g - (uBank.x - 0.5) * 1.6);      // 0: they stand high here, 1: under the horizon
        gFrom = 640.0; fa = 1300.0; ro = vec3(fract(uBank.z * 3.7) * 2048.0 + uCloudVol.z, uCloudVol.x - 8.0 + here * uCloudVol.y, fract(uBank.z * 7.3) * 2048.0 + uCloudVol.w);
      }
      vec4 o = clouds(ro, rd, fa, way); if (uWhat == 0) { gl_FragColor = o; return; }
      float k = 1.0 - o.a, low = exp(-vUv.y * 9.0), air = mix(0.34, 1.0, low); gl_FragColor = vec4(mix(o.rgb, skyBase(rd) * k, air), k) * smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
    }`;
  // two small pictures of the sky for LOW and HIGH (uWhat). 0: the colour of the haze on every side, for hazeColor (sf_sky.js), painted when the look changes. 1: the northern lights, laid out like the far sky, a strip a frame
  const HAZE_FS = /* glsl */`
    #define CURTAIN 40
    varying vec2 vUv; uniform int uWhat;
    ${SF.GLSL_AURORA}
    void main() {
      if (uWhat == 1) { float a = (vUv.x - 0.5) * 6.2831853, y = vUv.y * vUv.y, r = sqrt(max(1.0 - y * y, 0.0)); gl_FragColor = vec4(aurora(vec3(cos(a) * r, y, sin(a) * r), fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))), 1.0); return; }
      vec2 p = (gl_FragCoord.xy - 0.5) / vec2(127.0, 31.0), s = normalize(uSun1Dir.xz); float y = p.y * p.y, c = 1.0 - 2.0 * p.x * p.x, q = sqrt(max(1.0 - c * c, 0.0)); vec2 h = (s * c + vec2(-s.y, s.x) * q) * sqrt(max(1.0 - y * y, 0.0)); gl_FragColor = vec4(hazeOf(vec3(h.x, y, h.y)), 1.0);
    }`;
  // for the pass that puts the picture together: the small picture of the clouds at a screen place whose scene is l units away. Most of the screen has no cloud (one look), most clouds stand before open sky or
  // before one thing (two looks: all four texels round it ended at the same depth). At the rim of a ship or a ridge those of the four count that looked at the same thing: no halo round it
  SF.GLSL_AIR = /* glsl */`
    uniform sampler2D uAir, uAirD; uniform float uAirOn;
    vec4 airAt(vec2 uv, float l) {
      vec2 n = vec2(textureSize(uAir, 0)), p = uv * n - 0.5, f = fract(p); ivec2 i = ivec2(floor(p)); vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); vec4 a = textureLod(uAir, (vec2(i) + 0.5 + mix(f, u, 0.45)) / n, 0.0);      // (a look that steps from texel to texel without corners)
      if (a.a > 0.998 && a.r + a.g + a.b < 0.003) return vec4(0.0, 0.0, 0.0, 1.0); l = min(l, 2000.0); if (abs(textureLod(uAirD, uv, 0.0).g - l) < l * 0.012 + 0.5) return a;
      ivec2 lim = ivec2(n) - 1; vec4 s = vec4(0.0); float w = 0.0;
      for (int k = 0; k < 4; k++) {
        ivec2 o = ivec2(k & 1, k >> 1), q = clamp(i + o, ivec2(0), lim); vec2 b = mix(1.0 - f, f, vec2(o)), g = texelFetch(uAirD, q, 0).rg; float r = g.r * 1.3 + 30.0, m = min(l, r), d = max(abs(min(g.g, r) - m) / (m * 0.06 + 2.0) - 0.3, 0.0);      // (what lies behind the cloud does not matter to it)
        float h = (b.x * b.y + 1e-3) / (d * d * 24.0 + 0.02); s += texelFetch(uAir, q, 0) * h; w += h;
      }
      return s / w;
    }`;
  const OVER_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uT; uniform highp sampler2D uDepth; uniform mat4 uInvProj;
    ${SF.GLSL_AIR}
    void main() { float z = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r; vec4 q = uInvProj * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0), a = airAt(vUv, z > 0.99999 ? 2000.0 : length(q.xyz / q.w)); vec4 c = texelFetch(uT, ivec2(gl_FragCoord.xy), 0); gl_FragColor = vec4(c.rgb * a.a + a.rgb, c.a); }`;

  // ULTRA lays its whole pictures over each other (sf_taa.js) and takes what has no depth for endlessly far: only a turn of the camera moves it. Clouds are near, flight moves them too. This writes how far
  // each point that is mostly cloud has moved since the last picture, in shares of the screen
  const MOTION_FS = /* glsl */`
    uniform highp sampler2D uDepth; uniform mat4 uInvProj, uCamWorld, uNowVP, uWasVP; uniform vec3 uCamP, uBack;
    ${SF.GLSL_AIR}
    void main() {
      ivec2 c = ivec2(gl_FragCoord.xy); vec2 uv = gl_FragCoord.xy / vec2(textureSize(uDepth, 0)); float z = texelFetch(uDepth, c, 0).r; vec4 q = uInvProj * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0), f = uInvProj * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
      if (airAt(uv, z > 0.99999 ? 2000.0 : length(q.xyz / q.w)).a > 0.5) discard; ivec2 n = textureSize(uAirD, 0); float way = texelFetch(uAirD, min(ivec2(uv * vec2(n)), n - 1), 0).r; vec3 P = uCamP + mat3(uCamWorld) * normalize(f.xyz / f.w) * way; vec4 a = uNowVP * vec4(P, 1.0), b = uWasVP * vec4(P - uBack, 1.0); if (b.w <= 0.0) discard;
      gl_FragColor = vec4((a.xy / a.w - b.xy / b.w) * 0.5, 1.0, 1.0);
    }`;
  // steps, shortest stride and growth, how much softer the edge gets with the distance; scale: screen pixels a texel of the clouds; looks: how many toward the sun from every step; noise: size of the noise volume; wide, high: of the
  // two blocks; far: how far the clouds reach; pan: width of the panorama; bank: the picture of the far banks [wide, high, steps]. dust: the same for the dust of space, which takes several frames: [pixels a texel, how much finer
  // over time, share of the new frame, how narrow its looks count]. rich: ULTRA's own way through the cloud; glow: the block of light that went round many times [wide, high, rounds]
  const LEVELS = [
    { steps: 72, step: 3.0, grow: 0.009, edge: 0.009, scale: 2.5, looks: 1, noise: 64, wide: 256, high: 24, pan: 192, far: 3600, bank: [2048, 96, 40], dust: [7, 2, 0.18, 1.8] },
    { steps: 96, step: 2.4, grow: 0.006, edge: 0.006, scale: 2, looks: 2, noise: 128, wide: 256, high: 32, pan: 384, far: 5200, bank: [4096, 160, 64], dust: [3.5, 2, 0.13, 2.2] },
    { steps: 220, rich: 1, step: 1.6, grow: 0.0038, edge: 0.0016, scale: 1.5, looks: 2, noise: 256, wide: 512, high: 64, glow: [256, 32, 14], pan: 512, far: 6000, bank: [4096, 192, 90], dust: [2, 2, 0.08, 2.6] },
  ];
  const ONE = new THREE.Vector3(1, 1, 0), NONE = new Float32Array([0, 0, 0, 1]), FARTHEST = new Float32Array([1900, 2000, 0, 1]);      // what a tile without a cloud holds
  class Air {
    constructor(post) {
      this.post = post; const mk = (fs, u, x) => post.mk(fs, u, x), S = (o) => gfx.sharedUniforms(o), dep = post.dep, sky = gfx.GLSL_SKY, eye = 'uniform vec3 uCamP;\n#define cameraPosition uCamP\n' + sky;      // (the haze asks how high the eye is; the camera of a pass lies at zero)
      this.cam = { uCamWorld: v(M4()), uCamP: v(new THREE.Vector3()) }; const cut = { uCloudForm: U.uCloudForm, uWeather: U.uWeather, uNoise3: U.uNoise3, uCloudVol: U.uCloudVol, uCloudK: U.uCloudK };
      const light = this.light = { uCloudSun: v(new THREE.Vector3()), uCloudTop: v(new THREE.Vector3()), uCloudLow: v(new THREE.Vector3()), uCloudSide: v(new THREE.Vector3()) }; this.from = v(null);
      this.mNoise = mk(NOISE_FS, { uZ: v(0), uMore: v(0) }); this.mShaded = mk(SHADED_FS, { uZ: v(0), uShift: v(V4()), uPlain: v(null) }); this.mMap = mk(MAP_FS, { uKind: v([V4(), V4(), V4()]), uLid: v(V4()), uLong: v(new THREE.Vector2(1, 1)), uOwn: v(null), uOwnN: v(0), uSeed: v(1), uHigh: v(150) }); this.mFar = mk(SMOOTH_FS, { uMapA: v(null) });
      this.mForm = mk(FORM_FS, Object.assign({ uH: v(new THREE.Vector2()), uCell: v(new THREE.Vector3()), uPass: v(0), uFar: v(1), uWas: v(null) }, cut)); this.mLight = mk(LIGHT_FS, Object.assign({ uH: v(new THREE.Vector2()), uSun1Dir: U.uSun1Dir }, cut));
      this.mDraw = mk(eye + DRAW_FS, S(Object.assign({ uScale: v(new THREE.Vector3(2, 2, 0)), uJit: this.jit = v(new THREE.Vector2(0.5, 0.5)), uStep: v(V4()), uSteps: v(30), uFrom: this.from, uLast: v(null), uLastD: v(null), uLastVP: v(M4()), uLastAt: v(V4()), uDepth: dep.uDepth, uInvProj: dep.uInvProj }, light, this.cam)), { glslVersion: THREE.GLSL3, defines: { LOOKS: 1 } });
      this.tiles = v(new THREE.Vector3()); this.mDraw.uniforms.uTiles = this.tiles; this.mCone = mk(CONE_FS, Object.assign({ uTiles: this.tiles, uScale: this.mDraw.uniforms.uScale, uStep: this.mDraw.uniforms.uStep, uDepth: dep.uDepth, uInvProj: dep.uInvProj }, cut, this.cam));
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0], 3)); this.mesh = new THREE.Mesh(g, this.mDraw); this.mesh.frustumCulled = false; this.tileScene = new THREE.Scene(); this.tileScene.add(this.mesh);
      this.mSky = mk(eye + FAR_SKY_FS, S(Object.assign({ uCamP: v(new THREE.Vector3()), uWhat: v(0), uStep: v(V4()), uSteps: v(40) }, light)), { defines: { LOOKS: 1 } });
      this.mHaze = mk(sky + HAZE_FS, S({ uWhat: v(0) })); this.hazeT = new THREE.WebGLRenderTarget(128, 32, { type: THREE.HalfFloatType, depthBuffer: false }); U.uHazeTex.value = this.hazeT.texture; this.over = { uAir: v(null), uAirD: v(null), uAirOn: v(0) }; this.dep = dep;
      this.own = new THREE.DataTexture(new Float32Array(OWN * 4), OWN, 1, THREE.RGBAFormat, THREE.FloatType); this.mMap.uniforms.uOwn.value = this.own; this.pan = v(null);
      const T = { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }; this.mapA = new THREE.WebGLRenderTarget(MAP, MAP, Object.assign({}, T, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })); this.map = new THREE.WebGLRenderTarget(MAP, MAP, T); U.uWeather.value = this.map.texture;
      this.level = -1; this.todo = { map: false, light: 0 }; this.n = 0; this.vp = M4(); this.vp0 = M4(); this.p0 = new THREE.Vector3(1e9, 0, 0); this.wind = [0, 0]; this.last = 0; this.drift = new THREE.Vector3(); this.ok = false; this.dust = null; this.sun = new THREE.Vector3(); this.lid = 1; this.whole = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType); this.whole.needsUpdate = true;
    }
    get on() { return U.uCloudVol.value.y > 0; }
    get other() { return this.dust; }
    set other(m) { this.dust = m; if (m) this.overTime(); }
    // what lays the frames of the dust of space over each other. Over a planet nobody translates it
    overTime() {
      if (this.mTime) return; const mk = this.post.mk, D = this.dep; this.mTime = mk(TIME_FS, Object.assign({ uNew: v(null), uNewD: v(null), uOld: v(null), uOldVP: v(M4()), uBack: v(new THREE.Vector3()), uK: v(1), uSoft: v(2), uJit: this.jit, uDepth: D.uDepth, uInvProj: D.uInvProj }, this.cam), { glslVersion: THREE.GLSL3 });
    }
    // a block of texels on the card: every slice is a pass. No depth buffer: Direct3D draws nothing into a slice that has a flat one beside it. kind 1: a single half float a texel instead of four bytes, 2: four of them
    volume(n, m, old, kind) { if (old) old.dispose(); const t = new THREE.WebGL3DRenderTarget(n, n, m), x = t.texture; t.depthBuffer = false; x.format = kind === 1 ? THREE.RedFormat : THREE.RGBAFormat; x.type = kind ? THREE.HalfFloatType : THREE.UnsignedByteType; x.wrapS = x.wrapT = THREE.RepeatWrapping; x.wrapR = m === n ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; x.minFilter = x.magFilter = THREE.LinearFilter; x.generateMipmaps = false; return t; }
    slices(r, mat, set, target, from, to) { const P = this.post; P.quad.material = mat; for (let i = from; i < to; i++) { set(i); r.setRenderTarget(target, i); r.render(P.qscene, P.qcam); } }
    quality(r) {
      const l = gfx.quality.air | 0, Q = LEVELS[l]; if (this.level === l) return; const old = LEVELS[this.level], D = this.mDraw, F = this.mSky; this.level = l; this.Q = Q;
      if (!old || old.noise !== Q.noise) { const n = Q.noise, N = this.mNoise.uniforms, make = (t, n, more) => { N.uMore.value = more; this.slices(r, this.mNoise, (i) => { N.uZ.value = (i + 0.5) / n; }, t, 0, n); return t; }; this.noise = make(this.volume(n, n, this.noise), n, Q.rich ? 1 : 0); if (this.swirl) this.swirl.dispose(); this.swirl = Q.rich ? make(this.volume(64, 64), 64, 2) : null; U.uSwirl.value = Q.rich ? this.swirl.texture : null; U.uNoise3.value = this.noise.texture; if (this.shaded) this.shaded.dispose(); this.shaded = Q.rich ? null : this.volume(n, n); }
      if (!old || old.wide !== Q.wide || old.high !== Q.high) { this.vol = this.volume(Q.wide, Q.high, this.vol); U.uCloudLight.value = this.vol.texture; if (this.form) this.form.dispose(); this.form = null; this.todo.map = this.todo.map || !!this.key; }
      D.defines.LOOKS = F.defines.LOOKS = Q.looks; D.vertexShader = TILE_VS; delete D.defines.RICHLY; delete F.defines.PLAIN; if (Q.rich) { D.defines.RICHLY = F.defines.PLAIN = 1; const o = { uDepth: this.dep.uDepth, uInvProj: this.dep.uInvProj }; this.mOver = this.mOver || this.post.mk(OVER_FS, Object.assign({ uT: v(null) }, o, this.over)); this.mMotion = this.mMotion || this.post.mk(MOTION_FS, Object.assign({ uNowVP: v(M4()), uWasVP: v(M4()), uBack: v(new THREE.Vector3()) }, o, this.over, this.cam)); } D.needsUpdate = F.needsUpdate = true; D.uniforms.uSteps.value = Q.steps; D.uniforms.uStep.value.set(Q.step, Q.grow, Q.edge, Q.far);
      if (this.bankT) this.bankT.dispose(); this.bankT = new THREE.WebGLRenderTarget(Q.bank[0], Q.bank[1], { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping }); U.uBankTex.value = this.bankT.texture;
      if (this.panT) this.panT.dispose(); this.panT = new THREE.WebGLRenderTarget(Q.pan, Q.pan >> 2, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping }); this.pan.value = this.panT.texture;
      for (const t of this.glow || []) t.dispose(); this.glow = Q.rich ? [0, 1].map(() => this.volume(Q.glow[0], Q.glow[1], null, 2)) : null; if (Q.rich && !this.mGlow) this.mGlow = this.post.mk(GLOW_FS, { uH: v(new THREE.Vector2()), uShare: v(1), uRound: v(0), uSun1Dir: U.uSun1Dir, uCloudForm: U.uCloudForm, uCloudLight: U.uCloudLight, uWas: v(null), uWeather: U.uWeather, uNoise3: U.uNoise3, uCloudVol: U.uCloudVol, uCloudK: U.uCloudK }); U.uCloudGlow.value = this.glow ? this.glow[0].texture : null;
      this.todo.light = 1e3; this.size(0, 0);
    }
    // so many rounds of light through the clouds (GLOW_FS). It begins with what is there: when the sun has moved a little, little changes
    rounds(r, n) {
      const u = this.mGlow.uniforms, m = this.Q.glow[1], all = this.Q.glow[2]; for (let k = 0; k < n && this.todo.glow > 0; k++) { const i = all - this.todo.glow--, T = this.glow; u.uWas.value = T[0].texture; u.uRound.value = i; u.uShare.value = i < all - 5 ? 1 : 1 / (i - all + 7); this.slices(r, this.mGlow, (q) => u.uH.value.set((q + 0.5) / m, q), T[1], 0, m); T.reverse(); }
      u.uWas.value = null; U.uCloudGlow.value = this.glow[0].texture;
    }
    // the small pictures. clean: clouds, one look a frame with a coarse one before it; else (dust) a coarse one and two finer ones for the frames before
    size(w, h, clean) {
      for (const t of [this.rt, this.rt2, this.start].concat(this.hist || [])) if (t) t.dispose(); this.rt = this.rt2 = this.start = this.hist = null; this.w = w; this.h = h; this.clean = clean; this.ok = false; if (!w) return;
      const Q = this.Q, s = clean ? Q.scale * this.lid : Q.dust[0], up = Q.dust[1], a = this.aw = Math.max(8, Math.ceil(w / s)), b = this.ah = Math.max(8, Math.ceil(h / s)), half = { type: THREE.HalfFloatType, depthBuffer: false };
      const two = (x, y, f) => { const r = new THREE.WebGLMultipleRenderTargets(x, y, 2, half); r.texture.forEach((t, i) => { t.type = THREE.HalfFloatType; if (i) t.format = THREE.RGFormat; t.minFilter = t.magFilter = f; t.generateMipmaps = false; }); return r; };
      this.two = () => two(a, b, THREE.LinearFilter); this.rt = two(a, b, clean ? THREE.LinearFilter : THREE.NearestFilter); this.mDraw.uniforms.uScale.value.set(w / a, h / b, 0); if (!clean) { this.hist = [0, 1].map(() => two(a * up, b * up, THREE.LinearFilter)); return; }
      this.start = new THREE.WebGLRenderTarget(Math.ceil(a / 8), Math.ceil(b / 8), Object.assign({ format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, half)); this.from.value = this.start.texture;
    }
    // the clouds of a look (SF.AIR_LOOK, a row in look.air). Only the light is made anew when nothing but the sun has changed
    setLook(L, I) {
      this.todo.haze = true; if (L.space) this.overTime(); const A = L.air, W = U.uCloudVol.value, K = U.uCloudK.value, m = this.mMap.uniforms, key = JSON.stringify(A || 0), c3 = (u, a, k) => u.value.set(a[0] * k, a[1] * k, a[2] * k), l = this.light;
      if (!A) { W.y = 0; this.key = key; this.ok = false; return; } W.x = A.base; W.y = A.high; K.set(A.dense, A.rough, A.edge, A.torn); this.wind = A.wind; { const k = !(this.Q || {}).rich && A.lid > 0.9 ? 1.4 : 1; if (k !== this.lid) { this.lid = k; this.w = 0; } }      // (a lid over everything is all of the picture and has no edges: larger texels)
      if (key !== this.key) { this.key = key; A.kinds.forEach((k, i) => m.uKind.value[i].fromArray(k)); m.uLid.value.set(A.lid || 0, A.lidHigh || 0, A.hang == null ? 8 : A.hang, 0); m.uLong.value.set(Math.sqrt(A.long || 1), 1 / Math.sqrt(A.long || 1)); m.uSeed.value = A.seed || 1; m.uHigh.value = A.high; this.todo.map = true; }
      c3(l.uCloudSun, L.cloud, A.sun || 0.95); c3(l.uCloudTop, I.up, A.sky || 0.75); c3(l.uCloudSide, L.horizonSun.map((v, i) => v * 0.8 + L.glow[i] * 0.35), A.side || 0.40); { const g = I.dn[0] * 0.2126 + I.dn[1] * 0.7152 + I.dn[2] * 0.0722; c3(l.uCloudLow, I.dn.map((x) => x * 0.45 + g * 0.55), A.land || 0.85); }      // (green land makes no green clouds)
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
    // the form of all clouds: the field, then from texel to texel how far the next surface is (as many rounds as 32 units take)
    shape(r) {
      const Q = this.Q, n = Q.wide, m = Q.high, u = this.mForm.uniforms, cell = SPAN / n, a = this.volume(n, m, null, 1), b = this.form || this.volume(n, m, null, 1), T = [a, b], W = Array(Math.ceil(32 / cell)).fill(1).concat([2, 2, 4, 4].map((x) => x * Math.round(8 / cell))), rounds = W.length; u.uCell.value.set(cell, cell, (U.uCloudVol.value.y + UNDER + OVER) / m);
      let to = rounds & 1; for (let k = 0; k < rounds + 2; k++) { u.uPass.value = Math.min(k, 2); u.uFar.value = k > 1 ? W[k - 2] : 1; u.uWas.value = k ? T[1 - to].texture : null; this.slices(r, this.mForm, (i) => u.uH.value.set((i + 0.5) / m, i), T[to], 0, m); to = 1 - to; } u.uWas.value = null; a.dispose(); this.form = b; U.uCloudForm.value = b.texture;
    }
    // the billows once more, seen from a few units nearer to the sun
    shade(r) {
      const n = this.Q.noise, u = this.mShaded.uniforms, d = U.uSun1Dir.value; if (!this.shaded || (U.uNoise3.value === this.shaded.texture && this.sun.dot(d) > 0.9998)) return; this.sun.copy(d); const two = this.Q.looks > 1, k = TOSUN * (two ? 21 : 26) / SPAN; u.uPlain.value = this.noise.texture; u.uShift.value.set(d.x * k, d.z * k, d.y * k, two ? 1 : 0);
      this.slices(r, this.mShaded, (i) => { u.uZ.value = i; }, this.shaded, 0, n); U.uNoise3.value = this.shaded.texture;
    }
    // before the scene: the wind, and whatever has to be baked. all: at once (a new map, a cut, a scripted scene), else a few slices a frame
    update(r, time, all) {
      this.quality(r); if (this.todo.haze && !U.uSlab.value.w) { this.todo.haze = false; this.mHaze.uniforms.uWhat.value = 0; this.post.pass(r, this.mHaze, this.hazeT); }
      if (U.uAurora.value > 0 && !this.Q.rich) this.curtains(r, all);
      const W = U.uCloudVol.value; if (!this.on) { this.drift.set(0, 0, 0); return; } const dt = Math.min(0.1, Math.max(0, time - this.last)); this.last = time; this.drift.set(this.wind[0] * dt, 0, this.wind[1] * dt); W.z = (W.z + this.drift.x) % SPAN; W.w = (W.w + this.drift.z) % SPAN;
      if (this.todo.map) { this.fresh = true; const P = this.post; P.pass(r, this.mMap, this.mapA); this.mFar.uniforms.uMapA.value = this.mapA.texture; P.pass(r, this.mFar, this.map); this.shape(r); this.todo.map = false; this.todo.light = 1e3; this.ok = false; }
      if (this.todo.light) {
        const n = this.Q.high, h = this.mLight.uniforms.uH.value, set = (i) => h.set((i + 0.5) / n, i), done = () => { this.shade(r); if (this.glow) this.todo.glow = this.Q.glow[2]; this.todo.light = this.lit = 0; gfx._cloudAge = 1e9; this.todo.bank = U.uBank.value.x > 0; }; if (this.todo.light > 1 || all) { this.lit = 0; this.slices(r, this.mLight, set, this.vol, 0, n); done(); }
        else { this.calm = 0; const a = this.lit, b = Math.min(n, a + 6); this.slices(r, this.mLight, set, this.vol, a, b); this.lit = b; if (b >= n) done(); }
      }
      if (this.todo.glow > 0) this.rounds(r, all || this.fresh ? 99 : 1);
      if (this.todo.bank && (all || this.fresh || ++this.calm > 12)) { this.todo.bank = this.fresh = false; this.farSky(r, 1, null, this.bankT, 7, 0.004, 0.003, 1750, this.Q.bank[2]); gfx._cloudAge = 1e9; }      // (the dearest of these pictures: while somebody turns the hour it waits until the hand is still)
      r.setRenderTarget(null);
    }
    // northern lights for LOW and HIGH: they waver slowly, so a sixteenth of their picture a frame is enough
    curtains(r, all) {
      const T = this.auroraT || (this.auroraT = new THREE.WebGLRenderTarget(1024, 128, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping })), n = 16, i = this.strip = ((this.strip | 0) + 1) % n, first = U.uAuroraTex.value !== T.texture; U.uAuroraTex.value = T.texture; this.mHaze.uniforms.uWhat.value = 1;
      T.scissorTest = !(all || first); T.scissor.set(i * T.width / n, 0, T.width / n, T.height); const ac = r.autoClear; r.autoClear = false; this.post.pass(r, this.mHaze, T); r.autoClear = ac; r.setRenderTarget(null);
    }
    farSky(r, what, p, to, a, b, c, d, n) { const u = this.mSky.uniforms; u.uWhat.value = what; if (p) u.uCamP.value.copy(p); else u.uCamP.value.set(0, 0, 0); u.uStep.value.set(a, b, c, d); u.uSteps.value = n; this.post.pass(r, this.mSky, to); }
    panorama(r, p) { const Q = this.Q; if (this.on) this.farSky(r, 0, p, this.panT, 6, 0.012, 0.010, Q.far, 44); else { const c = r.getClearAlpha(); r.setRenderTarget(this.panT); r.setClearAlpha(1); r.clear(true, false, false); r.setClearAlpha(c); } r.setRenderTarget(null); }
    inTiles(r, m, n) { const ac = r.autoClear; this.mesh.material = m; this.mesh.geometry.instanceCount = n; r.autoClear = false; r.render(this.tileScene, this.post.qcam); r.autoClear = ac; }
    // for sf_taa.js, over its picture of motion: T.vp, T.vp0 this picture's and the last one's matrices (the last one already moved over the edge of the world)
    motion(r, T) { const m = this.mMotion; if (!m || !this.on || !this.rt) return; const u = m.uniforms, ac = r.autoClear; u.uNowVP.value.copy(T.vp); u.uWasVP.value.copy(T.vp0); u.uBack.value.copy(this.drift); r.autoClear = false; this.post.pass(r, m, T.vel); r.autoClear = ac; }
    // the coarse look, then the clouds themselves, where it says there are any
    look(r, camera, to) {
      this.tiles.value.set(this.aw / 8, this.ah / 8, 11.6 / (this.ah * camera.projectionMatrix.elements[5])); this.post.pass(r, this.mCone, this.start); const gl = r.getContext(); r.setRenderTarget(to); gl.clearBufferfv(gl.COLOR, 0, NONE); gl.clearBufferfv(gl.COLOR, 1, FARTHEST); this.inTiles(r, this.mDraw, this.start.width * this.start.height);
    }
    // lays the clouds over a target with somebody's material (vertex shader SF.AIR_TILES, uniforms uFrom and uTiles beside its own): only where there are any. The dust of space is everywhere: one tile
    lay(r, m, to) { const c = this.on && this.start, u = m.uniforms; u.uFrom.value = c ? this.start.texture : this.whole; u.uTiles.value.copy(c ? this.tiles.value : ONE); r.setRenderTarget(to); this.inTiles(r, m, c ? this.start.width * this.start.height : 1); }
    // after the scene (its depth is known): the picture of the clouds for this frame
    draw(r, camera, still) {
      const O = this.over, M = this.on ? this.mDraw : this.other; if (!M || !camera.isPerspectiveCamera || U.uFogOn.value < 0.5 || !this.Q) { O.uAirOn.value = 0; this.ok = false; return false; }
      const P = this.post, C = this.cam, s = this.mDraw.uniforms.uScale.value, clean = this.on; if (this.w !== P.w || this.h !== P.h || !this.rt || this.clean !== clean) this.size(P.w, P.h, clean);
      C.uCamWorld.value.copy(camera.matrixWorld); C.uCamP.value.copy(camera.position); O.uAirOn.value = 1;
      const near = (a) => Math.round(a / SPAN) * SPAN, sx = near(camera.position.x - this.p0.x), sz = near(camera.position.z - this.p0.z), jump = !this.ok || Math.hypot(camera.position.x - sx - this.p0.x, camera.position.y - this.p0.y, camera.position.z - sz - this.p0.z) > 40;
      if (clean) {
        const u = this.mDraw.uniforms, every = (gfx.ease && gfx.ease.clouds) || 1, keep = every > 1 && !jump && !still && !gfx.jump && gfx.turn % every !== 0, to = keep ? this.rt2 || (this.rt2 = this.two()) : this.rt; u.uLastAt.value.set(this.drift.x + sx, 0, this.drift.z + sz, keep ? 1 : 0);
        if (keep) { u.uLast.value = this.rt.texture[0]; u.uLastD.value = this.rt.texture[1]; u.uLastVP.value.copy(this.vp0); } else { u.uLast.value = u.uLastD.value = null; this.vp0.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.p0.copy(camera.position); this.ok = true; }
        this.jit.value.set(0.5, 0.5); O.uAir.value = to.texture[0]; O.uAirD.value = to.texture[1]; this.look(r, camera, to); return true;
      }
      const m = this.mTime.uniforms, D = this.Q.dust; m.uSoft.value = D[3];
      const step = () => { s.z = this.n = (this.n + 1) % 64; this.jit.value.set(0.5, 0.5); P.pass(r, M, this.rt); }; step();
      m.uNew.value = this.rt.texture[0]; m.uNewD.value = this.rt.texture[1]; m.uOld.value = this.hist[0].texture[0]; m.uOldVP.value.copy(this.vp0); m.uBack.value.set(this.drift.x + sx, 0, this.drift.z + sz); m.uK.value = jump ? 1 : D[2];
      P.pass(r, this.mTime, this.hist[1]); this.hist.reverse(); this.vp0.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.p0.copy(camera.position); this.ok = true;
      if (jump && !still) for (let i = 0; i < 9; i++) { step(); m.uK.value = 1 / (i + 2); m.uBack.value.set(0, 0, 0); m.uOldVP.value.copy(this.vp0); m.uOld.value = this.hist[0].texture[0]; P.pass(r, this.mTime, this.hist[1]); this.hist.reverse(); }      // the first picture after a cut has no past: it looks a few times
      O.uAir.value = this.hist[0].texture[0]; O.uAirD.value = this.hist[0].texture[1]; return true;
    }
    stats() { const Q = this.Q || {}; return { on: this.on, steps: Q.steps, size: [this.aw, this.ah], noise: Q.noise, light: [Q.wide, Q.high], own: this.mMap.uniforms.uOwnN.value }; }
  }
  SF.Air = Air;
})(window);
