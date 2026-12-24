// sf_water.js — the sea as HIGH and ULTRA see it (LOW keeps the flat water of sf_terrain_shader.js).
//   coast   once a map: how far every place is from the water line (units, sea +, land -), how deep the bottom lies, how open the water is to the
//           wind, how near a quay. From it the swell knows where to build up and break
//   waves   every picture: two fields of waves that tile (512 and 64 units, whole numbers of waves), each the sum of some forty trains of
//           a wind sea that run at the speed of deep water: slopes with all their levels (the slopes a level averages away come back as roughness: no
//           glitter in dots, no crawling), and how far they move the surface
//   surf    swell near an open shore: lines that crowd, rise, break and run up the beach. A formula, so the surface, its light, the foam and
//           the wet sand agree
//   pond    a window of 256 units round the camera that remembers: rings and wakes that run on (ship, shots, wrecks), foam that stays and is carried,
//           sand that dries slowly. It holds its place in the world while the camera moves
//   mesh    rings round the camera like the near ground: real waves. Everything stays under about +0.35 at quays (C29: never what is hit)
// Water is looks only: the simulation knows a flat floor. invented.
(function (root) {
  'use strict';
  const SF = root.SF, CS = 1024, PA = 512, PB = 64, TAU = Math.PI * 2;

  // strength (1: a fresh breeze), where the wind and its waves go (angle from scene x to z), foam
  const SEAS = { EARTH: [1.0, 0.65, 1.0], EARTH2: [1.0, 0.65, 1.0], WARRIOR: [1.35, 2.2, 1.25], ICE: [0.62, 1.2, 0.6], CHEMICAL: [0.5, 0.8, 0.6], DEATH: [0.6, 0.5, 0.5], PLASTIC: [0.5, 0.5, 0.5], SPACE: [0.5, 0.5, 0.5] };

  // the swell near a shore. D: units from the still water line, n: slow noise along the shore, e: how open the water is
  // returns height, foam of the breaking crest, foam it leaves behind, how high the water runs up the beach
  SF.GLSL_SURF = /* glsl */`
    vec4 surf(float D, float n, float e, float t) {
      if (e <= 0.02 || D > 46.0) return vec4(0.0); float q = max(D, 0.0), u = q / 17.0 + 0.85 * (1.0 - exp(-q / 9.0)) + t / 6.5 + n * 2.6, id = floor(u), p = u - id, set = e * (0.55 + 0.45 * sin(id * 2.4 + n * 19.0));
      float brk = 4.0 + 11.0 * set, near = smoothstep(brk + 7.0, brk - 2.0, q), wf = mix(0.26, 0.075, near), prof = smoothstep(0.5 - wf, 0.5, p) * (1.0 - smoothstep(0.5, mix(0.95, 0.80, near), p));
      float amp = set * smoothstep(44.0, 20.0, q) * (0.10 + 0.34 * smoothstep(26.0, 9.0, q)) * smoothstep(-1.0, 6.0, q);
      float face = smoothstep(0.40, 0.49, p) * (1.0 - smoothstep(0.50, 0.60, p)), left = p > 0.5 ? 1.0 - (p - 0.5) * 2.0 : 0.0;
      float p0 = fract(t / 6.5 + n * 2.6 - 0.44), id0 = floor(t / 6.5 + n * 2.6 - 0.44), s0 = e * (0.55 + 0.45 * sin(id0 * 2.4 + n * 19.0)), run = p0 < 0.20 ? smoothstep(0.0, 0.20, p0) : 1.0 - smoothstep(0.20, 1.0, p0);
      return vec4(amp * (prof - 0.28), face * near * smoothstep(0.25, 0.6, set) * smoothstep(-0.5, 1.5, q), left * near * set * smoothstep(-1.0, 1.0, D), 0.30 * s0 * run);
    }`;
  // the sea's own numbers in a shader. uSeaK: strength, foam, height over which nothing goes, unused
  const LIB = /* glsl */`uniform sampler2D uCoast; uniform vec4 uSeaK;
    float seaAtt(vec4 co) { return uSeaK.x * mix(0.16, 1.0, smoothstep(1.0, 26.0, co.r)) * mix(0.22, 1.0, co.b) * mix(1.0, 0.55, co.a); }      // waves are lower in bays, in the shallows, at quays
    float along(sampler2D m, vec2 xz) { return texture(m, xz * (5.0 / 2048.0)).r + 0.35 * texture(m, xz * (19.0 / 2048.0)).g; }`;

  const FSV = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  // ---- the coast: seeds on the water line, jump flooding round the world, distance
  const SEED_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uShoreTex, uMacro; uniform highp sampler2D uT; uniform int uStep;
    float f(vec2 uv) { vec4 sh = textureLod(uShoreTex, uv, 0.0); vec2 xz = vec2(-(uv.x * 256.0 - 0.5), uv.y * 256.0 - 0.5) * 8.0; return mix(WATER_Y - shoreLine(sh, uMacro, xz), sh.r < WATER_Y ? 1.0 : -1.0, smoothstep(0.02, 0.4, sh.b)); }
    void main() {
      ivec2 c = ivec2(gl_FragCoord.xy);
      if (uStep == 0) {
        float e = 1.0 / ${CS}.0, a = f(vUv); vec2 best = vec2(1e5);
        for (int i = 0; i < 4; i++) { vec2 d = i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(-1.0, 0.0) : i == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0); float b = f(vUv + d * e); if (a * b < 0.0 || a == 0.0) { vec2 s = d * (a / (a - b)); if (dot(s, s) < dot(best, best)) best = s; } }
        gl_FragColor = vec4(best.x < 1e4 ? vec2(c) + best : vec2(-1e4), a, 0.0); return;
      }
      vec4 me = texelFetch(uT, c, 0); vec2 at = vec2(c); float bd = 1e12; vec2 bs = vec2(-1e4);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 s = texelFetch(uT, (c + ivec2(x, y) * uStep) & ${CS - 1}, 0).xy; if (s.x < -1e3) continue; vec2 d = s - at; d -= floor(d / ${CS}.0 + 0.5) * ${CS}.0; float q = dot(d, d); if (q < bd) { bd = q; bs = at + d; } }
      gl_FragColor = vec4(bs, me.z, 0.0);
    }`;
  const COAST_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uShoreTex; uniform highp sampler2D uT; uniform vec2 uWind;      // uWind: where the wind blows to (scene x, z)
    float dist(ivec2 c) { vec4 s = texelFetch(uT, c & ${CS - 1}, 0); vec2 d = s.xy - vec2(c & ${CS - 1}); d -= floor(d / ${CS}.0 + 0.5) * ${CS}.0; float l = s.x < -1e3 ? 400.0 : min(length(d) * 2.0, 400.0); return s.z > 0.0 ? l : -l; }
    void main() {
      ivec2 c = ivec2(gl_FragCoord.xy); float D = 0.0, w = 0.0; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { float k = exp(-float(x * x + y * y) * 0.35); D += dist(c + ivec2(x, y)) * k; w += k; } D /= w;
      float open = 0.0, up = 0.0, quay = 0.0; for (int i = 0; i < 16; i++) { float a = (float(i) + 0.5) * 0.392699; vec2 d = vec2(cos(a), sin(a)) / 2048.0; open += smoothstep(-2.0, 12.0, dist(c + ivec2(d * ${CS}.0 * 90.0))) + smoothstep(-2.0, 12.0, dist(c + ivec2(d * ${CS}.0 * 190.0))); quay += textureLod(uShoreTex, vUv + d * 9.0, 0.0).b + textureLod(uShoreTex, vUv + d * 20.0, 0.0).b; }
      for (int i = 0; i < 12; i++) up += smoothstep(-4.0, 10.0, dist(c + ivec2(vec2(uWind.x, -uWind.y) * ((18.0 + 26.0 * float(i)) * ${(CS / 2048).toFixed(3)}))));      // water to windward: the sea has room to grow
      float e = smoothstep(0.30, 0.72, open / 32.0) * mix(0.45, 1.0, smoothstep(0.25, 0.85, up / 12.0));
      vec2 cp = vUv * 256.0 - 0.5; float M = meshY(cp);
      gl_FragColor = vec4(D, mix(M, WATER_Y + log(max(seaBed(cp), 0.012)) / 0.24, smoothstep(0.2, 0.7, WATER_Y - M)), e, smoothstep(0.10, 0.45, quay / 16.0));
    }`;
  // ---- the waves: uW: whole numbers round the tile, slope of the train, phase now
  const WAVES_FS = (n, tile) => /* glsl */`
    layout(location = 1) out highp vec4 outD; varying vec2 vUv; uniform vec4 uW[${n}]; uniform float uChop, uFoamAt;
    void main() {
      vec2 s = vec2(0.0), d = vec2(0.0); float h = 0.0, xx = 0.0, zz = 0.0, xz = 0.0;
      for (int i = 0; i < ${n}; i++) { vec4 w = uW[i]; float k = length(w.xy), p = dot(w.xy, vUv) * 6.28318530718 + w.w, sn = sin(p), cs = cos(p); vec2 u = w.xy / k; float a = w.z / (k * ${(TAU / tile).toFixed(8)}); h += a * sn; s += u * (w.z * cs); d += u * (a * cs); float q = w.z * sn; xx += u.x * u.x * q; zz += u.y * u.y * q; xz += u.x * u.y * q; }
      float J = (1.0 - uChop * xx) * (1.0 - uChop * zz) - uChop * uChop * xz * xz; gl_FragColor = vec4(s, clamp((uFoamAt - J) * 3.2, 0.0, 1.0), dot(s, s)); outD = vec4(d.x * uChop, h, d.y * uChop, 1.0);
    }`;
  // ---- the pond: R height, G speed of the ripples, B foam, A wet
  const POND_FS = (n) => /* glsl */`
    varying vec2 vUv; uniform highp sampler2D uT; uniform sampler2D uSeaA, uSeaB, uShoreTex, uPosts; uniform vec2 uAt, uWas; uniform float uDx, uDt, uC, uTime; uniform vec4 uShip[2], uDropP[8]; uniform vec2 uWindD;
    const int N = ${n};
    vec4 at(ivec2 c) { return texelFetch(uT, c & (N - 1), 0); }
    float seg(vec2 p, vec2 a, vec2 b) { vec2 e = b - a, q = p - a; return length(q - e * clamp(dot(q, e) / max(dot(e, e), 1e-4), 0.0, 1.0)); }
    vec2 near(vec2 d) { return d - floor(d / 2048.0 + 0.5) * 2048.0; }
    void main() {
      ivec2 c = ivec2(gl_FragCoord.xy); vec2 w = uAt + mod(vec2(c) - uAt + ${n / 2}.0, ${n}.0) - ${n / 2}.0, xz = (w + 0.5) * uDx, r = abs(w - uAt), was = abs(w - uWas); float rim = 1.0 - smoothstep(${n / 2 - 14}.0, ${n / 2 - 2}.0, max(r.x, r.y));
      vec2 uv = (vec2(-xz.x, xz.y) / 8.0 + 0.5) / 256.0; vec4 co = texture(uCoast, uv); if (max(was.x, was.y) >= ${n / 2}.0) { gl_FragColor = vec4(0.0); return; }
      vec4 s = at(c); float lap = (at(c + ivec2(1, 0)).r + at(c - ivec2(1, 0)).r + at(c + ivec2(0, 1)).r + at(c - ivec2(0, 1)).r) * 0.25 - s.r, sea = smoothstep(-1.5, 1.0, co.r);
      float v = (s.g + lap * uC) * exp(-uDt * 0.75), h = s.r + v; vec4 sh = texture(uShoreTex, uv); float al = along(uMacro, xz), t = uTime; vec4 sf = surf(co.r, al, co.b * (1.0 - co.a), t);
      // foam rides with the crest toward the shore, slides back behind it, and drifts with the wind
      vec2 g = vec2(textureLod(uCoast, uv + vec2(-0.0012, 0.0), 0.0).r - textureLod(uCoast, uv + vec2(0.0012, 0.0), 0.0).r, textureLod(uCoast, uv + vec2(0.0, 0.0012), 0.0).r - textureLod(uCoast, uv - vec2(0.0, 0.0012), 0.0).r) / 4.9; vec2 go = -g * (sf.y * 2.4 - 0.35 * smoothstep(12.0, 2.0, co.r)) + uWindD * 0.25;
      float f = textureLod(uT, (vec2(c) + 0.5 - go * uDt / uDx) / ${n}.0, 0.0).b; f = mix(f, 0.25 * (at(c + ivec2(1, 0)).b + at(c - ivec2(1, 0)).b + at(c + ivec2(0, 1)).b + at(c - ivec2(0, 1)).b), 0.05); f = max(0.0, f - uDt * (0.030 + 0.13 * f)); float att = seaAtt(co);
      f = max(f, sf.y * 1.05); f = max(f, (1.0 - smoothstep(0.0, 0.9, abs(co.r + 0.2 - sf.w * 7.0))) * 0.50 * (0.4 + co.b));
      // the ship's wake: what it leaves on a stretch of water does not depend on how fast it went over it (once: how many steps this place lies under it). A torn middle, two lines of spray
      if (uShip[1].w > 0.0) { vec2 a = near(uShip[0].xy - xz), b = near(uShip[1].xy - xz); float d = seg(vec2(0.0), a, b), k = uShip[1].w, once = 1.0 / (1.0 + 3.4 / max(distance(a, b), 0.04)), n = texture(uMacro, xz * (301.0 / 2048.0)).a, e = d - 2.1; h -= k * once * 0.55 * exp(-d * d * 0.5); f += k * once * (1.0 * smoothstep(1.7, 0.3, d) * (0.35 + 1.1 * n) + 1.15 * exp(-e * e * 5.0) * (0.55 + 0.8 * n)); }
      for (int i = 0; i < 8; i++) { vec4 q = uDropP[i]; if (q.w <= 0.0) continue; vec2 d = near(q.xy - xz) / q.z; float l = dot(d, d); if (l < 9.0) { h += q.w * (l - 0.55) * exp(-l * 1.7) * 1.5; f += q.w * 1.6 * exp(-l * 0.8) * (0.4 + texture(uMacro, xz * (201.0 / 2048.0)).a); } }
      // pillars, piers and hulls that stand in the water (their boxes): foam that breathes with the swell round them, and waves come back from them
      float post = texture(uPosts, uv).r * 16.0 - 4.0; if (post < 6.0) { float solid = smoothstep(0.4, -0.4, post), br = 0.5 + 0.5 * sin(t * 1.7 + texture(uMacro, xz * (37.0 / 2048.0)).r * 14.0 + dot(xz, uWindD) * 0.5); f = max(f, (1.0 - smoothstep(0.15, 0.7 + 1.1 * br * min(att + 0.35, 1.2), abs(post))) * (0.42 + 0.40 * br) * min(att + 0.45, 1.0)); h += (1.0 - solid) * smoothstep(1.8, 0.2, post) * uDt * 1.1 * sin(t * 2.3 + dot(xz, uWindD) * 0.8) * att; h *= 1.0 - solid; v *= 1.0 - solid; }
      float still = WATER_Y - shoreLine(sh, uMacro, xz), wet = max(s.a - uDt / 11.0, smoothstep(-0.02, 0.05, still + sf.w));
      gl_FragColor = vec4(clamp(h, -1.2, 1.2) * rim * sea, v * rim * sea, clamp(f, 0.0, 1.5) * rim, wet);
    }`;

  // ---- the surface
  const MESH_VS = /* glsl */`
    attribute vec3 aGrid; uniform vec2 uSeaE, uSeaN; uniform sampler2D uDispA, uDispB, uPond; uniform highp sampler2DArray uMats; uniform vec4 uPondK; uniform mat4 uReflMat;      // uSeaN: half a ring in steps, coarsest step; uPondK: middle, half side it is good for, 1 / side
    varying vec3 vWorldPos; varying vec2 vXZ; varying vec4 vRefl; varying vec3 vH;
    void main() {
      // every ring lies round the eye in steps of its own next grid, so its places stay where they are in the world; its rim leans over to where the next ring has its hole (to: 0 or one step of that ring; leaning outward to the right it takes its neighbour along, so none of the places on the rim is left out)
      float s = aGrid.z, last = step(uSeaN.y, s); vec2 at = floor(uSeaE / (2.0 * s) + 0.5) * 2.0 * s, to = floor(uSeaE / (4.0 * s) + 0.5) * 4.0 * s - at, xz = at + aGrid.xy + step(uSeaN.x - 0.5 - step(0.0, to), abs(aGrid.xy) / s) * (1.0 - last) * to, d = abs(xz - uSeaE); float k = smoothstep(0.60, 0.84, max(d.x, d.y) / (s * uSeaN.x)) * (1.0 - last); xz -= fract(aGrid.xy / (2.0 * s)) * 2.0 * s * k;
      vec2 uv = (vec2(-xz.x, xz.y) / 8.0 + 0.5) / 256.0; vec4 co = textureLod(uCoast, uv, 0.0); float st = s * (1.0 + k), att = seaAtt(co); vec3 a = textureLod(uDispA, xz / ${PA}.0, log2(st) - LA).xyz * att, b = textureLod(uDispB, xz / ${PB}.0, max(log2(st) - LB, 0.0)).xyz * att * (1.0 - smoothstep(2.0, 5.0, st));
      vec4 sf = surf(co.r, textureLod(uMats, vec3(xz * (5.0 / 2048.0), ${SF.matgen.LAYER.macro}.0), 0.0).r + 0.35 * textureLod(uMats, vec3(xz * (19.0 / 2048.0), ${SF.matgen.LAYER.macro}.0), 0.0).g, co.b * (1.0 - co.a), uTime); float pk = 1.0 - smoothstep(uPondK.z * 0.82, uPondK.z, max(d.x, d.y)), pd = pk > 0.0 ? textureLod(uPond, xz * uPondK.w, 0.0).r * pk : 0.0;
      float h = a.y + b.y + sf.x + sf.w * (1.0 - smoothstep(0.0, 9.0, co.r)) + pd; h = min(h, 0.72 + 0.4 * (h - 0.72)); vXZ = xz; vH = vec3(a.y + b.y, sf.x, att); vec3 p = vec3(xz.x + a.x + b.x, WATER_Y + h, xz.y + a.z + b.z); vWorldPos = p; vRefl = uReflMat * vec4(xz.x, WATER_Y, xz.y, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`;
  const SURF_FS = (tier) => /* glsl */`
    varying vec3 vWorldPos; varying vec2 vXZ; varying vec4 vRefl; varying vec3 vH;
    uniform sampler2D uRefl, uSeaA, uSeaB, uPond${tier > 1 ? '' : ', uWaves'}; uniform highp sampler2DArray uMats; uniform float uReflOn; uniform vec3 uDeep, uShallow; uniform vec4 uPondK; uniform vec2 uSeaE, uWindD;
    vec4 mac(vec2 uv) { return texture(uMats, vec3(uv, ${SF.matgen.LAYER.macro}.0)); }
    // the smallest ripples. ULTRA takes them from the wind sea itself, drawn smaller and as steep as they always were: both halves of its shader together read 16 pictures, no more
    ${tier > 1 ? 'float gRip = 1.0; vec2 ripple(vec2 uv) { return texture(uSeaB, uv).xy * gRip; }' : 'vec2 ripple(vec2 uv) { return texture(uWaves, uv).xy * 2.0 - 1.0; }'}
    float shoreM(vec4 sh, vec2 xz) { return sh.a + (mac(rotI(xz, 31.0, 12.0)).a - 0.5) * 0.95 + (mac(rotI(xz, 14.0, -9.0)).g - 0.5) * 0.9; }
    void main() {
      vec3 wp = vWorldPos; vec2 xz = vXZ, uv = cellUv(vec3(xz.x, 0.0, xz.y)); vec4 sh = texture(uShoreTex, uv), co = texture(uCoast, uv); float al = mac(xz * (5.0 * KU)).r + 0.35 * mac(xz * (19.0 * KU)).g; vec3 to = uCamPos - wp; float dist = length(to); vec3 V = to / dist;
      vec4 sf = surf(co.r, al, co.b * (1.0 - co.a), uTime); float still = mix(WATER_Y - shoreM(sh, xz), 9.0, smoothstep(0.02, 0.4, sh.b)), depth = min(WATER_Y - co.g, still) + sf.w; if (depth <= 0.0) discard;

      // ---- slopes: the wind sea, the swell that breaks, what the pond remembers, ripples too small for any of them. Gusts darken and roughen patches of it
      float att = seaAtt(co), gust = mac(rotI(xz, 9.0, 4.0) - uWindD * uTime * 0.0022).g, gu = mix(0.62, 1.30, smoothstep(0.32, 0.68, gust)); vec4 A = texture(uSeaA, xz / ${PA}.0), B = texture(uSeaB, xz / ${PB}.0);
      vec2 sl = (A.xy + B.xy * gu) * att; float var = (max(A.w - dot(A.xy, A.xy), 0.0) + max(B.w - dot(B.xy, B.xy), 0.0) * gu * gu) * att * att;
      if (sf.x != 0.0 && co.r < 46.0 && dist < 900.0) { vec2 gr = vec2(texture(uCoast, uv + vec2(-0.0010, 0.0)).r - texture(uCoast, uv + vec2(0.0010, 0.0)).r, texture(uCoast, uv + vec2(0.0, 0.0010)).r - texture(uCoast, uv - vec2(0.0, 0.0010)).r) / 4.1; float dh = (surf(co.r + 0.35, al, co.b * (1.0 - co.a), uTime).x - surf(co.r - 0.35, al, co.b * (1.0 - co.a), uTime).x) / 0.7; sl += gr * clamp(dh, -0.9, 0.9); }
      vec2 pd = abs(xz - uSeaE); float pk = 1.0 - smoothstep(uPondK.z * 0.82, uPondK.z, max(pd.x, pd.y)); vec4 pn = vec4(0.0); if (pk > 0.0) { vec2 q = xz * uPondK.w; float e = 1.0 / float(textureSize(uPond, 0).x), hw = 0.5 * uPondK.w / e; pn = texture(uPond, q); sl += vec2(texture(uPond, q + vec2(e, 0.0)).r - texture(uPond, q - vec2(e, 0.0)).r, texture(uPond, q + vec2(0.0, e)).r - texture(uPond, q - vec2(0.0, e)).r) * hw * pk; }
      #ifndef NORAIN
      if (uWet > 0.0 && dist < 110.0) for (int k = 0; k < 2; k++) {      // rain: rings, each from its own drop
        vec2 q = xz * (k == 0 ? 1.0 : 1.75) + float(k) * 17.0, i = floor(q), fr = fract(q) - 0.5; float h0 = hash12(mod(i, 1024.0)), a = fract(uTime * (0.9 + 0.5 * h0) + h0 * 7.0); vec2 c = (vec2(h0, fract(h0 * 57.0)) - 0.5) * 0.44, d = fr - c; float r = length(d), ring = r - a * 0.42;
        sl += d / max(r, 0.01) * (sin(ring * 46.0) * smoothstep(0.10, 0.02, abs(ring)) * (1.0 - a) * step(0.25, h0) * uWet * 0.55 * (1.0 - smoothstep(35.0, 110.0, dist)));
      }
      var += uWet * 0.006 * smoothstep(25.0, 110.0, dist);
      #endif
      ${tier > 1 ? 'gRip = 0.30 / sqrt(max(textureLod(uSeaB, vec2(0.5), 12.0).w, 1e-4));' : ''}
      float fine = (0.35 + 0.65 * min(att, 1.0)) * gu; vec2 r1 = ripple(rotI(xz, 163.0, 88.0) + uTime * vec2(0.030, -0.021)), r2 = ripple(rotI(xz, 421.0, -190.0) + uTime * vec2(-0.052, 0.061)); sl += (r1 * 0.085 + r2 * 0.070) * fine;
      var += 0.0022 * fine * fine * smoothstep(20.0, 300.0, dist) + 0.0006; vec3 N = normalize(vec3(-sl.x, 1.0, -sl.y)); if (dot(N, V) < 0.02) N = normalize(N + V * (0.02 - dot(N, V)));

      // ---- sky and shore in it. A rough sea far away shows the higher sky on the faces that look at us, never the pale line over the horizon
      float rgh = sqrt(var), far = smoothstep(40.0, 900.0, dist), nv = max(dot(N, V), 0.0), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0) / (1.0 + 9.0 * rgh), al2 = clamp(var * 1.4 + 0.0011, 0.0011, 0.16); vec3 R = reflect(-V, N); R.y = abs(R.y) + rgh * 0.9 * (1.0 - R.y * R.y); R = normalize(R); vec3 refl;
      if (uReflOn > 0.5) {
        vec2 q = vRefl.xy / vRefl.w; q += vec2(sl.x * V.z - sl.y * V.x, sl.x * V.x + sl.y * V.z) * vec2(0.38, 0.55) * clamp(24.0 / (dist + 14.0), 0.03, 1.0); float st = 0.004 + rgh * 0.12, lod = clamp(log2(1.0 + rgh * 60.0), 0.0, 4.0); refl = vec3(0.0); float wt = 0.0;
        for (int i = 0; i < ${tier > 1 ? 5 : 3}; i++) { float g = float(i) / ${tier > 1 ? '4.0' : '2.0'}, w = 1.0 - 0.6 * g; refl += textureLod(uRefl, clamp(q - vec2(r1.x * 0.006 * g, st * g * g * 2.0), 0.002, 0.998), lod).rgb * w; wt += w; } refl = min(refl / wt, vec3(9.0)); refl = mix(refl, envRefl(R, 0.12), smoothstep(0.05, 0.16, rgh) * smoothstep(120.0, 800.0, dist) * 0.75);
      } else refl = skyRefl(R);

      // ---- the sun on it: every small face is a mirror; what the eye cannot resolve is a wide path of light, not a dust of dots
      vec2 vis = sunVis(vec3(wp.x, max(wp.y, WATER_Y) + 0.2, wp.z), vec3(0.0, 1.0, 0.0)); vec3 H = normalize(uSun1Dir + V), H2 = normalize(uSun2Dir + V); float a1 = sqrt(al2 + 0.0030);
      vec3 Ng = N; ${tier > 1 ? `{ float pw = min(length(dFdx(xz)), length(dFdy(xz))) * 1.4, k1 = 1.0 - smoothstep(0.10, 0.42, pw), k2 = 1.0 - smoothstep(0.05, 0.20, pw); if (k1 > 0.0 && vis.x > 0.02) {      // near by the light path is no white cloth: ripples of a hand's breadth break it into sparks
        vec2 g1 = ripple(rotI(xz, 1403.0, 611.0) + uTime * vec2(0.21, -0.13)), g2 = ripple(rotI(xz, -2917.0, 1290.0) + uTime * vec2(-0.27, 0.33)); Ng = normalize(N + vec3(g1.x, 0.0, g1.y) * (0.20 * k1) + vec3(g2.x, 0.0, g2.y) * (0.16 * k2)); a1 = mix(a1, a1 * 0.62, k1); } }` : ''}
      vec3 glit = uSunCol * vis.x * min(ggx(max(dot(Ng, H), 0.0), a1), 60.0) * (0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0)) * 0.55 + uSun2Col * vis.y * min(ggx(max(dot(N, H2), 0.0), a1 * 1.2), 24.0) * 0.08; glit = min(glit, vec3(${tier > 1 ? '14.0' : '6.0'}));

      // ---- the water itself: colour by depth, never one colour: gusts, drifts of plankton, the shade of clouds, light through the crests toward the sun
      float drift = mac(xz * (3.0 * KU)).r, streak = mac(vec2(dot(xz, vec2(4.0, 3.0)), dot(xz, vec2(-45.0, 60.0))) * KU).g, thru = pow(max(dot(-V.xz, normalize(uSun1Dir.xz)), 0.0), 2.0), lift = clamp((vH.x + vH.y * 1.6) * 1.6 + 0.15, 0.0, 1.0);
      vec3 deep = mix(uDeep, uDeep * vec3(0.7, 1.35, 1.12) + uShallow * 0.05, smoothstep(0.38, 0.66, drift)), body = mix(uShallow, deep, 1.0 - exp(-depth * 0.24)); body *= 0.82 + 0.36 * smoothstep(0.35, 0.65, gust);
      body = body * (uWaterSky + uWaterSun * vis.x) + uShallow * (uWaterSun * vis.x) * (lift * lift * (0.10 + 1.15 * thru) * smoothstep(0.8, 4.0, depth)) + uShallow * pointLights(wp, N) * 0.5; float bodyA = (1.0 - exp(-depth * 0.30)) * 0.96;

      // ---- foam: how much there is comes from the pond near by, from the formula farther out; the lace of bubbles decides where it still holds
      // caps: only where the wind has worked on the water, whole seas have none, others many (a map ten times as wide as the waves' own tiles, which repeat every 64 units and stood in rows); soft, drawn out along the wind
      float many = smoothstep(0.43, 0.66, mac(rotI(xz, 3.0, -2.0) - uWindD * uTime * 0.0005).r) * smoothstep(0.34, 0.62, mac(rotI(xz, 23.0, 14.0)).a) * smoothstep(0.30, 0.56, gust), cap = (A.b * 0.95 + B.b * 0.55) * smoothstep(0.30, 1.0, att) * uSeaK.y * many * 1.5;
      float threads = mac(vec2(dot(xz, vec2(36.0, 27.0)), dot(xz, vec2(-198.0, 264.0)) + (gust - 0.5) * 900.0) * KU).a * 0.6 + mac(vec2(dot(xz, vec2(92.0, 69.0)), dot(xz, vec2(-438.0, 584.0))) * KU).g * 0.4, capF = smoothstep(0.06, 0.85, cap) * smoothstep(0.38, 0.66, threads) * 0.60;
      float line = max(sf.y, sf.z * 0.62), open = line, f = mix(open, max(pn.b, sf.y), pk), st2 = smoothstep(0.50, 0.72, streak) * smoothstep(0.55, 1.1, att) * uSeaK.y;
      capF = max(capF, st2 * many * smoothstep(0.42, 0.70, threads) * 0.20);      // the long threads between the caps: a veil, not a row of shreds
      vec4 w1 = texture(uMats, vec3(rotI(xz, 197.0, 61.0) + vec2(uTime * 0.0021, 0.0), ${SF.matgen.LAYER.water}.0)), w2 = texture(uMats, vec3(rotI(xz, 67.0, -31.0) - vec2(0.0, uTime * 0.0013), ${SF.matgen.LAYER.water}.0)); float lace = mix(w1.b * 0.62 + w2.b * 0.38, w2.b * 0.4 + 0.3, smoothstep(90.0, 420.0, dist)), foam = smoothstep(1.0 - f, 1.0 - f + 0.42, lace + 0.12) * smoothstep(0.0, 0.10, f) * smoothstep(0.0, 0.03, depth);
      foam = mix(foam, clamp(f * 0.8, 0.0, 1.0), smoothstep(300.0, 1200.0, dist)); vec3 fN = normalize(vec3(-sl.x * 1.6 + (w1.a - 0.5) * 0.5, 1.0, -sl.y * 1.6)); vec3 fc = (uSunCol * (max(dot(fN, uSun1Dir), 0.0) * 0.55 + 0.12) * vis.x + uAmbUp + pointLights(wp, N)) * (0.62 + 0.30 * w1.a);

      float edge = smoothstep(0.0, 0.07, depth), alpha = 1.0 - (1.0 - F) * (1.0 - bodyA); vec3 col = refl * F + body * bodyA * (1.0 - F) + glit; foam = min(max(foam, capF), 0.94);
      col = mix(col, fc, foam); alpha = mix(alpha, 1.0, foam); col *= edge; alpha = clamp(alpha * edge, 0.0, 1.0); if (alpha < 0.003) discard;
      #ifdef DBG
        col = DBG; alpha = 1.0;
      #endif
      gl_FragColor = vec4(applyAtmosphereFog(col / alpha, wp) * alpha, alpha);
    }`;

  // forty trains of a wind sea in one tile. Every octave has about the same slope; the longest are cut where the wind has no more strength. The same every time
  // l0 .. l1: from the longest to the shortest wave (units), lp: where the wind's strength ends
  function trains(tile, n, l0, l1, lp, wind, seed) {
    const R = SF.ag.mulberry32(seed), out = [], used = new Set(), norm = () => (R() + R() + R() - 1.5) * 1.15; for (let i = 0; i < n; i++) {
      const l = l0 * Math.pow(l1 / l0, (i + 0.5 * R()) / n), spread = 0.42 + 0.55 * (1 - Math.min(1, l / lp)), a = wind + norm() * spread; let x = Math.round(Math.cos(a) * tile / l), z = Math.round(Math.sin(a) * tile / l); if (!x && !z) x = 1; while (used.has(x + ',' + z)) { x += R() < 0.5 ? 1 : -1; if (!x && !z) z = 1; } used.add(x + ',' + z);
      const L = tile / Math.hypot(x, z), k = TAU / L; out.push({ x, z, s: 0.030 * Math.exp(-Math.pow(L / lp, 2) * 0.9) * (0.7 + 0.6 * R()), w: Math.sqrt(4.9 * k), p: R() * TAU, L });
    }
    return out;
  }

  class Sea {
    constructor() { this.age = 0; this.tier = -1; this.mesh = null; this.t = 0; this.acc = 0; this.at = [0, 0]; this.drops = []; this.ship = null; this.K = { value: new THREE.Vector4(1, 1, 0, 0) }; this.windD = { value: new THREE.Vector2() }; this.pondK = { value: new THREE.Vector4(1e6, 1e6, 1, 1) };      // nowhere, until there is a pond
      this.eye = { value: new THREE.Vector2() }; this.uCoast = { value: null }; this.uPond = { value: null }; this.uA = { value: null }; this.uB = { value: null }; this.uDA = { value: null }; this.uDB = { value: null }; this.stale = true; this.seen = null; }
    get r() { return SF.gfx.renderer; }
    pass(m, rt) { if (!this.scene) { this.scene = new THREE.Scene(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); } this.quad.material = m; this.r.setRenderTarget(rt); this.r.render(this.scene, this.cam); }
    mat(fs, u, defs) { return new THREE.ShaderMaterial({ vertexShader: FSV, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending, defines: defs || {} }); }
    // sizes and materials of a quality
    build(tier) {
      for (const k of ['rA', 'rB', 'p0', 'p1', 'coast', 'j0', 'j1']) if (this[k]) { this[k].dispose(); this[k] = null; } this.tier = tier; if (!tier) return; const T = SF.gfx.tex, F = SF.gfx.fields, K = SF.GLSL_K + SF.GLSL_SURF + LIB, H = 'precision highp int;\n';
      const n = this.nw = tier > 1 ? 44 : 30, sz = this.sz = tier > 1 ? 512 : 256, wave = () => { const rt = new THREE.WebGLMultipleRenderTargets(sz, sz, 2, { depthBuffer: false }); rt.texture.forEach((t) => { t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; }); rt.texture[0].anisotropy = tier > 1 ? 8 : 4; return rt; };
      this.rA = wave(); this.rB = wave(); this.uA.value = this.rA.texture[0]; this.uDA.value = this.rA.texture[1]; this.uB.value = this.rB.texture[0]; this.uDB.value = this.rB.texture[1];
      const W = () => ({ uW: { value: Array.from({ length: n }, () => new THREE.Vector4()) }, uChop: { value: 1.15 }, uFoamAt: { value: 0.60 } }); this.mA = this.mat(WAVES_FS(n, PA), W()); this.mB = this.mat(WAVES_FS(n, PB), W());
      const full = { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, half = { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping };
      this.j0 = new THREE.WebGLRenderTarget(CS, CS, full); this.j1 = new THREE.WebGLRenderTarget(CS, CS, full); this.coast = new THREE.WebGLRenderTarget(CS, CS, half); this.uCoast.value = this.coast.texture;
      const shore = { value: F.shore.texture }, macro = { value: T.macro }; this.mSeed = this.mat(H + K + SEED_FS, { uShoreTex: shore, uMacro: macro, uT: { value: null }, uStep: { value: 0 }, uCoast: { value: null }, uSeaK: this.K }); this.mCoast = this.mat(H + '#define WATER_Y (' + SF.WATER_Y.toFixed(3) + ')\n' + SF.GLSL_CELL + SF.GLSL_SEABED + COAST_FS, { uShoreTex: shore, uCellTex: { value: F.cellTex }, uT: { value: null }, uWind: this.windD });
      const pn = this.pn = tier > 1 ? 1024 : 512; this.dx = 256 / pn; this.p0 = new THREE.WebGLRenderTarget(pn, pn, half); this.p1 = new THREE.WebGLRenderTarget(pn, pn, half); this.fresh = true;
      this.mPond = this.mat(H + 'uniform sampler2D uMacro;\n' + K + POND_FS(pn), { uT: { value: null }, uPosts: { value: null }, uCoast: this.uCoast, uSeaK: this.K, uSeaA: this.uA, uSeaB: this.uB, uShoreTex: shore, uMacro: macro, uAt: { value: new THREE.Vector2() }, uWas: { value: new THREE.Vector2(1e9, 1e9) }, uDx: { value: this.dx }, uDt: { value: 1 / 60 }, uC: { value: 0 }, uTime: { value: 0 }, uShip: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uDropP: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uWindD: this.windD });
      this.stale = true; this.waves();
    }
    // how far every place is from what stands in the water: -4 .. 12 units, inside < 0
    posts() {
      const N = 1024, t = this.postTex || (this.postTex = new THREE.DataTexture(new Uint8Array(N * N), N, N, THREE.RedFormat, THREE.UnsignedByteType)), D = t.image.data, W = this.world, X = SF.app && SF.app.destr, P = W && W.poly, C1 = 16777216, H1 = 2097152; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; D.fill(255); this.postN = 0;
      if (P && X && X.rec) for (let g = 0; g < 16384; g++) {
        const ty = P[g]; if (!ty || ty >= 64) continue; const x = (g & 127) * 2, y = (g >> 7) * 2; let sea = false; for (let j = 0; j < 3 && !sea; j++) for (let i = 0; i < 3; i++) if (W.height[((y + j & 255) << 8) | (x + i & 255)] < 17) { sea = true; break; } if (!sea) continue; const r = X.rec(ty); if (!r || !r.boxes) continue;
        for (const b of r.boxes) {
          if (b[6] / H1 > 1.5) continue; const x0 = x + b[4] / C1, y0 = y + b[5] / C1, x1 = x + b[7] / C1, y1 = y + b[8] / C1; if (!(x1 > x0) || !(y1 > y0)) continue; this.postN++;      // cells
          for (let v = Math.floor((y0 + 0.5) * 4 - 6); v <= (y1 + 0.5) * 4 + 6; v++) for (let u = Math.floor((x0 + 0.5) * 4 - 6); u <= (x1 + 0.5) * 4 + 6; u++) {
            const cx = (u + 0.5) / 4 - 0.5, cy = (v + 0.5) / 4 - 0.5, dx = Math.max(x0 - cx, cx - x1) * 8, dy = Math.max(y0 - cy, cy - y1) * 8, d = Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)), k = ((v % N + N) % N) * N + (u % N + N) % N, q = Math.max(0, Math.min(255, Math.round((d + 4) / 16 * 255))); if (q < D[k]) D[k] = q;
          }
        }
      }
      t.needsUpdate = true; return t;
    }
    setWorld(world, look) { this.world = world; const S = SEAS[look.graphics] || SEAS.EARTH; this.K.value.set(S[0], S[2], 0, 0); this.wind = S[1]; this.windD.value.set(Math.cos(S[1]), Math.sin(S[1])); this.stale = true; this.fresh = true; if (this.tier > 0) this.waves(); }
    waves() { if (!this.mA || this.wind === undefined) return; const n = this.nw, a = this.wind; this.TA = trains(PA, n, ...SF.SEA_BANDS[0], a, 11); this.TB = trains(PB, n, ...SF.SEA_BANDS[1], a, 12); for (const [m, L] of [[this.mA, this.TA], [this.mB, this.TB]]) L.forEach((w, i) => m.uniforms.uW.value[i].set(w.x, w.z, w.s, w.p)); }
    // something fell into the water: size as SF.FX has it (1 = a big shell)
    drop(x, z, size) { if (this.tier > 0 && this.drops.length < 24) this.drops.push([x, z, Math.min(6, 0.9 + 1.9 * size), Math.min(0.75, 0.16 + 0.34 * size)]); }

    // the surface: rings of n x n steps round the camera
    grid(tier) { const g = new THREE.BufferGeometry(), N = SF.nearGrid(tier > 1 ? 0.5 : 1, tier > 1 ? 7 : 6, tier > 1 ? 128 : 64); g.setAttribute('aGrid', new THREE.BufferAttribute(N.pos, 3)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N.pos.length), 3)); g.setIndex(new THREE.BufferAttribute(N.idx, 1)); g.userData = N; return g; }
    // sizes, passes and surface of a quality: before the first picture, so that their shaders are known early (gfx.handOver)
    ready(water) { const q = SF.gfx.quality.water; if (this.tier !== q) this.build(q); this.dress(water, q); return q; }
    // the water mesh of sf_terrain.js gets the surface of its quality; LOW: the plane it was made with
    dress(water, tier) {
      if (water.userData.tier === tier) return; if (!water.userData.flat) water.userData.flat = { g: water.geometry, m: water.material, y: water.position.clone() }; const F = water.userData.flat; water.userData.tier = tier;
      if (!tier) { water.geometry = F.g; water.material = F.m; water.position.copy(F.y); water.updateMatrixWorld(); return; } const T = SF.gfx.tex, L = SF.gfx.look, v = (a) => ({ value: new THREE.Vector3().fromArray(a) }), g = this.grids = this.grids || {}; water.geometry = g[tier] || (g[tier] = this.grid(tier)); const N = water.geometry.userData, old = F.m.uniforms;
      const mats = this.mats = this.mats || {}; let m = mats[tier]; if (!m) m = mats[tier] = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, defines: { LA: Math.log2(PA / this.sz).toFixed(3), LB: Math.log2(PB / this.sz).toFixed(3) },
        vertexShader: 'uniform float uTime;\n' + SF.GLSL_K + SF.GLSL_SURF + LIB + MESH_VS, fragmentShader: SF.gfx.GLSL_COMMON + SF.GLSL_K + SF.GLSL_SURF + LIB + SURF_FS(tier),
        uniforms: SF.gfx.sharedUniforms({ uCoast: this.uCoast, uSeaK: this.K, uSeaE: this.eye, uSeaN: { value: new THREE.Vector2(N.half, N.top) }, uDispA: this.uDA, uDispB: this.uDB, uSeaA: this.uA, uSeaB: this.uB, uPond: this.uPond, uPondK: this.pondK, uMacro: { value: T.macro }, uWaves: { value: T.waves }, uMats: { value: T.mats }, uWindD: this.windD, uRefl: { value: null }, uReflOn: { value: 0 }, uReflMat: { value: new THREE.Matrix4() }, uDeep: v(L.water), uShallow: v(L.shallow), uWake: old.uWake, uWakeN: old.uWakeN, uDrops: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 0, 0)) } }) });      // (a bare Vector4 has w = 1: a splash in every picture at map cell 0, 0, a white disc on the sea for ever)
      m.uniforms.uDeep.value.fromArray(L.water); m.uniforms.uShallow.value.fromArray(L.shallow); water.material = m; water.frustumCulled = false; water.position.set(0, 0, 0); water.updateMatrixWorld();
    }

    // before every picture; dt in seconds (0: paused), p: where the camera is, ship: { x, y, z, on }
    frame(water, camera, dt, ship) {
      const F = SF.gfx.fields, q = this.ready(water);
      if (!q || !F.hasSea) { if (q) water.geometry.setDrawRange(0, 0); return; } water.geometry.setDrawRange(0, Infinity); this.due = true; this.dt = dt; const c = camera.position; this.eye.value.set(c.x, c.z);
      const D = water.material.uniforms.uDrops.value; for (const d of D) if (d.w > 0 && d.z < 0.05 && !this.drops.some((e) => Math.hypot(e[0] - d.x, e[1] - d.y) < 3)) this.drop(d.x, d.y, d.w * 0.3); this.lastShip = this.nowShip; this.nowShip = ship;
    }
    // the passes, after the fields of sf_fields.js are up to date
    render() {
      if (!this.tier || !this.rA || !this.coast || !this.p0) { this.due = false; return; }      // (another quality took the sea away since the last picture asked for it: found by tools/monkey.js)
      if (!this.due) return; this.due = false; if (!SF.gfx.sight.on && !this.stale && !this.fresh && (SF.gfx.turn & 7)) return;      // (no water in the picture: the waves nearly rest)
      const r = this.r, prev = r.getRenderTarget(), t = SF.gfx.U.uTime.value;
      if (this.stale) { this.stale = false; this.mPond.uniforms.uPosts.value = this.posts(); let a = this.j0, b = this.j1; const u = this.mSeed.uniforms; u.uStep.value = 0; u.uT.value = null; this.pass(this.mSeed, a); for (let s = CS / 2; s >= 1; s /= 2) { u.uT.value = a.texture; u.uStep.value = s; this.pass(this.mSeed, b); const x = a; a = b; b = x; } this.mCoast.uniforms.uT.value = a.texture; this.pass(this.mCoast, this.coast); }
      for (const [m, L, rt] of [[this.mA, this.TA, this.rA], [this.mB, this.TB, this.rB]]) { L.forEach((w, i) => { m.uniforms.uW.value[i].w = (w.p - w.w * t) % TAU; }); this.pass(m, rt); }
      // the pond in steps of a sixtieth
      const u = this.mPond.uniforms, dx = this.dx, e = this.eye.value; this.acc = Math.min(this.acc + Math.min(this.dt || 0, 0.1), 0.067); let n = 0; const at = [Math.floor(e.x / dx), Math.floor(e.y / dx)]; u.uC.value = Math.min(0.5, 2 * Math.pow(6.3 / 60 / dx, 2)); u.uTime.value = t;
      const A = this.lastShip, B = this.nowShip, on = A && B && A.on && B.on; while (this.acc >= 1 / 60 || this.fresh) {
        this.acc -= 1 / 60; if (this.fresh) { this.fresh = false; this.acc = Math.max(0, this.acc); u.uWas.value.set(1e9, 1e9); } else u.uWas.value.set(this.at[0], this.at[1]); u.uAt.value.set(at[0], at[1]); this.at = at; u.uShip.value[0].set(on ? A.x : 0, on ? A.z : 0, 0, 0); u.uShip.value[1].set(on ? B.x : 0, on ? B.z : 0, 0, on ? B.on : 0); const d = this.drops.splice(0, 8); u.uDropP.value.forEach((v, i) => (d[i] ? v.set(...d[i]) : v.set(0, 0, 1, 0)));
        u.uT.value = this.p0.texture; this.pass(this.mPond, this.p1); const x = this.p0; this.p0 = this.p1; this.p1 = x; if (++n > 4) { this.acc = 0; break; }
      }
      this.uPond.value = this.p0.texture; this.pondK.value.set((at[0] + 0.5) * dx, (at[1] + 0.5) * dx, 118, 1 / 256); r.setRenderTarget(prev);
    }
  }
  SF.SEA_BANDS = [[95, 9, 27], [8.5, 0.95, 27]]; let one = null; SF.sea = () => one || (one = new Sea()); SF.seaTrains = trains;
  SF.addPart({
    id: 'sea',
    boot(app) { const f = app.fx, was = f.spawnWaterSplash; f.spawnWaterSplash = function (x, y, z, k) { was.apply(this, arguments); SF.sea().drop(x, z, k === undefined ? 1 : k); }; },
    map(app) { SF.sea().setWorld(app.world, SF.gfx.look); },
    frame(app, camera, dt) { const w = app.terrain && app.terrain.water; if (!w) return; const p = app._v && app._v.pos, s = app.ship, h = p ? p.y - SF.WATER_Y : 99, low = p && s && !s.dead && app.mode === 'flight' ? Math.min(1, Math.max(0, 1.55 - h / 6.5)) * Math.min(1, Math.max(0, s.thrust_control || 0) / 700 + 0.55) : 0; SF.sea().frame(w, camera, app.paused ? 0 : dt, p ? { x: p.x, z: p.z, on: low } : null); },
  });
})(typeof window !== 'undefined' ? window : globalThis);
