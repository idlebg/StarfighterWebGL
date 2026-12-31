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

  // ULTRA's, by the sky over it: wind (units a second), where it blows to (x, z: whole numbers, streaks of foam along it fit into the world), the swell (length, mean height, how far it is turned from the wind), how high the three bands stand and the ripples, how sharp the crests are
  const sea2 = (o) => Object.assign({ wind: 5.4, way: [4, 3], swell: [84, 0.10, 0.95], high: [1.2, 1.05, 0.84], rip: 0.75, chop: 1.15, foam: 0.8 }, o), SEAS2 = {
    Earth: sea2(), Earth2: sea2({ wind: 6.4, high: [1.2, 1.2, 1.0], rip: 0.95, foam: 1.1 }), Earth3: sea2({ wind: 4.6, swell: [98, 0.13, 0.7], high: [1.15, 0.92, 0.72], rip: 0.62, foam: 0.5 }),
    Warrior: sea2({ wind: 7.4, way: [-3, 4], swell: [112, 0.17, -0.7], high: [1.2, 1.3, 1.1], rip: 1.0, chop: 1.2, foam: 1.5 }), Warrior3: sea2({ wind: 4.2, way: [-3, 4], swell: [104, 0.11, -0.7], high: [1.15, 0.86, 0.60], rip: 0.48, foam: 0.25 }) };
  // colour and distance (units along the view) of a picture in one. uOver: 1 = one over the distance, 0 for the sky (the mirror's picture: its smaller levels then still know that something stands there)
  const PACK_FS = /* glsl */`varying vec2 vUv; uniform sampler2D uT; uniform highp sampler2D uD; uniform mat4 uInv; uniform float uOver;
    void main() { ivec2 c = ivec2(gl_FragCoord.xy); float z = texelFetch(uD, c, 0).r; vec4 p = uInv * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0); float w = -p.z / p.w; if (z > 0.99998 || !(w > 0.0)) w = 30000.0; gl_FragColor = vec4(min(max(texelFetch(uT, c, 0).rgb, 0.0), vec3(60.0)), uOver > 0.5 ? (w > 29000.0 ? 0.0 : 1.0 / max(w, 0.05)) : min(w, 30000.0)); }`;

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
    float seaAtt(vec4 co) { return uSeaK.x * mix(0.16, 1.0, smoothstep(1.0, 26.0, co.r)) * mix(0.22, 1.0, co.b) * mix(1.0, 0.55, co.a); }`;      // (waves are lower in bays, in the shallows, at quays)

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
    varying vec2 vUv; uniform highp sampler2D uT; uniform sampler2D uShoreTex, uPosts; uniform vec2 uAt, uWas; uniform float uDx, uDt, uC, uKeep, uTime; uniform vec4 uShip[2], uDropP[8]; uniform vec2 uWindD;
    const int N = ${n};
    vec4 at(ivec2 c) { return texelFetch(uT, c & (N - 1), 0); }
    float seg(vec2 p, vec2 a, vec2 b) { vec2 e = b - a, q = p - a; return length(q - e * clamp(dot(q, e) / max(dot(e, e), 1e-4), 0.0, 1.0)); }
    vec2 near(vec2 d) { return d - floor(d / 2048.0 + 0.5) * 2048.0; }
    vec4 mq(vec2 q, float f) { return textureLod(uMacro, q, max(log2(f * uDx * 0.5), 0.0)); }      // noise that repeats f times round the world, as coarse as the pond is
    void main() {
      ivec2 c = ivec2(gl_FragCoord.xy); vec2 w = uAt + mod(vec2(c) - uAt + ${n / 2}.0, ${n}.0) - ${n / 2}.0, xz = (w + 0.5) * uDx, r = abs(w - uAt), was = abs(w - uWas); float rim = 1.0 - smoothstep(${n / 2 - 14}.0, ${n / 2 - 2}.0, max(r.x, r.y));
      vec2 uv = (vec2(-xz.x, xz.y) / 8.0 + 0.5) / 256.0; vec4 co = texture(uCoast, uv); if (max(was.x, was.y) >= ${n / 2}.0) { gl_FragColor = vec4(0.0); return; }
      vec4 s = at(c); float lap = (at(c + ivec2(1, 0)).r + at(c - ivec2(1, 0)).r + at(c + ivec2(0, 1)).r + at(c - ivec2(0, 1)).r) * 0.25 - s.r, sea = smoothstep(-1.5, 1.0, co.r);
      float v = (s.g * uKeep + lap * uC) * exp(-uDt * 0.75), h = s.r + v, e0 = co.b * (1.0 - co.a), t = uTime, wet = s.a - uDt / 11.0; bool near1 = co.r < 47.0; vec4 sf = vec4(0.0); vec2 go = uWindD * 0.25;
      // foam rides with the crest toward the shore, slides back behind it, and drifts with the wind. (Far from a shore nothing of this is asked for: most of the pond is open sea)
      if (near1) {
        if (e0 > 0.02) sf = surf(co.r, mq(xz * (5.0 / 2048.0), 5.0).r + 0.35 * mq(xz * (19.0 / 2048.0), 19.0).g, e0, t);
        vec2 g = vec2(textureLod(uCoast, uv + vec2(-0.0012, 0.0), 0.0).r - textureLod(uCoast, uv + vec2(0.0012, 0.0), 0.0).r, textureLod(uCoast, uv + vec2(0.0, 0.0012), 0.0).r - textureLod(uCoast, uv - vec2(0.0, 0.0012), 0.0).r) / 4.9; go -= g * (sf.y * 2.4 - 0.35 * smoothstep(12.0, 2.0, co.r));
        if (co.r < 9.0) { float still = WATER_Y - textureLod(uShoreTex, uv, 0.0).a - (mq(rotI(xz, 31.0, 12.0), 33.2).a - 0.5) * 0.95 - (mq(rotI(xz, 14.0, -9.0), 16.6).g - 0.5) * 0.9; wet = max(wet, smoothstep(-0.02, 0.05, still + sf.w)); } else wet = 1.0;
      } else wet = 1.0;
      float f = textureLod(uT, (vec2(c) + 0.5 - go * uDt / uDx) / ${n}.0, 0.0).b; f = mix(f, 0.25 * (at(c + ivec2(1, 0)).b + at(c - ivec2(1, 0)).b + at(c + ivec2(0, 1)).b + at(c - ivec2(0, 1)).b), 0.05); f = max(0.0, f - uDt * (0.030 + 0.13 * f)); float att = seaAtt(co);
      if (near1) { f = max(f, sf.y * 1.05); f = max(f, (1.0 - smoothstep(0.0, 0.9, abs(co.r + 0.2 - sf.w * 7.0))) * 0.50 * (0.4 + co.b)); }
      // the ship's wake: what it leaves on a stretch of water does not depend on how fast it went over it (once: how many steps this place lies under it). A torn middle, two lines of spray
      if (uShip[1].w > 0.0) { vec2 a = near(uShip[0].xy - xz), b = near(uShip[1].xy - xz); float d = seg(vec2(0.0), a, b), k = uShip[1].w, once = 1.0 / (1.0 + 3.4 / max(distance(a, b), 0.04)), n = texture(uMacro, xz * (301.0 / 2048.0)).a, e = d - 2.1; h -= k * once * 0.55 * exp(-d * d * 0.5); f += k * once * (1.0 * smoothstep(1.7, 0.3, d) * (0.35 + 1.1 * n) + 1.15 * exp(-e * e * 5.0) * (0.55 + 0.8 * n)); }
      for (int i = 0; i < 8; i++) { vec4 q = uDropP[i]; if (q.w <= 0.0) continue; vec2 d = near(q.xy - xz) / q.z; float l = dot(d, d); if (l < 9.0) { h += q.w * (l - 0.55) * exp(-l * 1.7) * 1.5; f += q.w * 1.6 * exp(-l * 0.8) * (0.4 + texture(uMacro, xz * (201.0 / 2048.0)).a); } }
      // pillars, piers and hulls that stand in the water (their boxes): foam that breathes with the swell round them, and waves come back from them
      float post = texture(uPosts, uv).r * 16.0 - 4.0; if (post < 6.0) { float solid = smoothstep(0.4, -0.4, post), br = 0.5 + 0.5 * sin(t * 1.7 + texture(uMacro, xz * (37.0 / 2048.0)).r * 14.0 + dot(xz, uWindD) * 0.5); f = max(f, (1.0 - smoothstep(0.15, 0.7 + 1.1 * br * min(att + 0.35, 1.2), abs(post))) * (0.42 + 0.40 * br) * min(att + 0.45, 1.0)); h += (1.0 - solid) * smoothstep(1.8, 0.2, post) * uDt * 1.1 * sin(t * 2.3 + dot(xz, uWindD) * 0.8) * att; h *= 1.0 - solid; v *= 1.0 - solid; }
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
  // HIGH. A weak card pays for every picture a pixel reads: what belongs to a shore, to foam or to the ship is asked for only there (behind an if a picture is read with its own slopes, layer(), or the card
  // reads it all the same)
  const SURF1_FS = /* glsl */`
    varying vec3 vWorldPos; varying vec2 vXZ; varying vec4 vRefl; varying vec3 vH;
    uniform sampler2D uRefl, uSeaA, uSeaB, uPond, uWaves; uniform highp sampler2DArray uMats; uniform float uReflOn; uniform vec3 uDeep, uShallow; uniform vec4 uPondK; uniform vec2 uSeaE, uWindD;
    vec2 gX, gY; vec4 layer(vec2 q, vec2 ab, float l) { return textureGrad(uMats, vec3(q, l), rotI(gX, ab.x, ab.y), rotI(gY, ab.x, ab.y)); }
    vec4 mac(vec2 q, vec2 ab) { return layer(q, ab, ${SF.matgen.LAYER.macro}.0); }
    vec4 along2(vec2 xz, vec2 a, vec2 b, float o) { return textureGrad(uMats, vec3(vec2(dot(xz, a), dot(xz, b) + o) * KU, ${SF.matgen.LAYER.macro}.0), vec2(dot(gX, a), dot(gX, b)) * KU, vec2(dot(gY, a), dot(gY, b)) * KU); }      // drawn out along the wind
    vec2 ripple(vec2 xz, vec2 ab, vec2 go) { return textureGrad(uWaves, rotI(xz, ab.x, ab.y) + go, rotI(gX, ab.x, ab.y), rotI(gY, ab.x, ab.y)).xy * 2.0 - 1.0; }
    // sunVis() with four looks into a shadow map instead of ten: on water its edge trembles anyway
    float few(vec4 R, vec3 q, float t) { vec2 k = R.zw * t, c = R.xy + clamp(q.xy, 0.002, 0.998) * R.zw; return 0.25 * (texture(uShadowMap, vec3(c + vec2(1.1, 0.4) * k, q.z)) + texture(uShadowMap, vec3(c + vec2(-0.4, 1.1) * k, q.z)) + texture(uShadowMap, vec3(c + vec2(-1.1, -0.4) * k, q.z)) + texture(uShadowMap, vec3(c + vec2(0.4, -1.1) * k, q.z))); }
    vec2 seaSun(vec3 wp) {
      if (uShadowsEnabled == 0) return vec2(1.0); float v = landSun(wp), o = 1.0; vec2 res = vec2(v, 0.3 + 0.7 * v); if (v < 0.01) return res;
      vec3 p0 = (uShadowVP0 * vec4(wp + vec3(0.0, 0.07 * uShadowTexel.w, 0.0), 1.0)).xyz * 0.5 + 0.5, p1 = (uShadowVP1 * vec4(wp + vec3(0.0, 0.42, 0.0), 1.0)).xyz * 0.5 + 0.5; vec2 e0 = abs(p0.xy - 0.5), e1 = abs(p1.xy - 0.5); float k0 = uShadowTexel.z * (1.0 - smoothstep(0.42, 0.485, max(e0.x, e0.y))), k1 = 1.0 - smoothstep(0.43, 0.49, max(e1.x, e1.y));
      if (k1 > 0.0 && k0 < 1.0 && p1.z < 0.999) o = mix(1.0, few(uShadowR1, vec3(p1.xy, p1.z - 0.00045), uShadowTexel.y), k1); if (k0 > 0.0 && p0.z < 0.999) o = mix(o, few(uShadowR0, vec3(p0.xy, p0.z - 0.00022 * uShadowTexel.w), uShadowTexel.x), k0); return res * vec2(o, mix(1.0, o, 0.5));
    }
    void main() {
      vec3 wp = vWorldPos; vec2 xz = vXZ, uv = cellUv(vec3(xz.x, 0.0, xz.y)); gX = dFdx(xz); gY = dFdy(xz); vec4 sh = texture(uShoreTex, uv), co = texture(uCoast, uv); vec3 to = uCamPos - wp; float dist = length(to); vec3 V = to / dist;
      float e = co.b * (1.0 - co.a), al = 0.0, nz = 0.0; vec4 sf = vec4(0.0); bool swell = e > 0.02 && co.r < 46.0; if (swell) { al = mac(xz * (5.0 * KU), vec2(5.0, 0.0)).r + 0.35 * mac(xz * (19.0 * KU), vec2(19.0, 0.0)).g; sf = surf(co.r, al, e, uTime); }
      if (co.r < 9.0) nz = (mac(rotI(xz, 31.0, 12.0), vec2(31.0, 12.0)).a - 0.5) * 0.95 + (mac(rotI(xz, 14.0, -9.0), vec2(14.0, -9.0)).g - 0.5) * 0.9;
      float still = mix(WATER_Y - sh.a - nz, 9.0, smoothstep(0.02, 0.4, sh.b)), depth = min(WATER_Y - co.g, still) + sf.w; if (depth <= 0.0) discard;

      // ---- slopes: the wind sea, the swell that breaks, what the pond remembers, ripples too small for any of them. Gusts darken and roughen patches of it
      float att = seaAtt(co), gust = texture(uMats, vec3(rotI(xz, 9.0, 4.0) - uWindD * uTime * 0.0022, ${SF.matgen.LAYER.macro}.0)).g, gu = mix(0.62, 1.30, smoothstep(0.32, 0.68, gust)); vec4 A = texture(uSeaA, xz / ${PA}.0), B = texture(uSeaB, xz / ${PB}.0);
      vec2 sl = (A.xy + B.xy * gu) * att; float var = (max(A.w - dot(A.xy, A.xy), 0.0) + max(B.w - dot(B.xy, B.xy), 0.0) * gu * gu) * att * att;
      if (sf.x != 0.0 && dist < 900.0) { vec2 gr = vec2(textureLod(uCoast, uv + vec2(-0.0010, 0.0), 0.0).r - textureLod(uCoast, uv + vec2(0.0010, 0.0), 0.0).r, textureLod(uCoast, uv + vec2(0.0, 0.0010), 0.0).r - textureLod(uCoast, uv - vec2(0.0, 0.0010), 0.0).r) / 4.1; float dh = (surf(co.r + 0.35, al, e, uTime).x - surf(co.r - 0.35, al, e, uTime).x) / 0.7; sl += gr * clamp(dh, -0.9, 0.9); }
      vec2 pd = abs(xz - uSeaE); float pk = 1.0 - smoothstep(uPondK.z * 0.82, uPondK.z, max(pd.x, pd.y)); vec4 pn = vec4(0.0); if (pk > 0.0) { vec2 q = xz * uPondK.w; const float s1 = 1.0 / 512.0, hw = 0.5 * 512.0; float k = uPondK.w * hw * pk; pn = textureLod(uPond, q, 0.0); sl += vec2(textureLod(uPond, q + vec2(s1, 0.0), 0.0).r - textureLod(uPond, q - vec2(s1, 0.0), 0.0).r, textureLod(uPond, q + vec2(0.0, s1), 0.0).r - textureLod(uPond, q - vec2(0.0, s1), 0.0).r) * k; }
      #ifndef NORAIN
      if (uWet > 0.0 && dist < 110.0) for (int k = 0; k < 2; k++) {      // rain: rings, each from its own drop
        vec2 q = xz * (k == 0 ? 1.0 : 1.75) + float(k) * 17.0, i = floor(q), fr = fract(q) - 0.5; float h0 = hash12(mod(i, 1024.0)), a = fract(uTime * (0.9 + 0.5 * h0) + h0 * 7.0); vec2 c = (vec2(h0, fract(h0 * 57.0)) - 0.5) * 0.44, d = fr - c; float r = length(d), ring = r - a * 0.42;
        sl += d / max(r, 0.01) * (sin(ring * 46.0) * smoothstep(0.10, 0.02, abs(ring)) * (1.0 - a) * step(0.25, h0) * uWet * 0.55 * (1.0 - smoothstep(35.0, 110.0, dist)));
      }
      var += uWet * 0.006 * smoothstep(25.0, 110.0, dist);
      #endif
      float fine = (0.35 + 0.65 * min(att, 1.0)) * gu, nr = 1.0 - smoothstep(420.0, 560.0, dist); vec2 r1 = vec2(0.0); if (nr > 0.0) { r1 = ripple(xz, vec2(163.0, 88.0), uTime * vec2(0.030, -0.021)) * nr; sl += (r1 * 0.085 + ripple(xz, vec2(421.0, -190.0), uTime * vec2(-0.052, 0.061)) * (0.070 * nr)) * fine; }      // (farther out nothing is left of them)
      var += 0.0022 * fine * fine * smoothstep(20.0, 300.0, dist) + 0.0006; vec3 N = normalize(vec3(-sl.x, 1.0, -sl.y)); if (dot(N, V) < 0.02) N = normalize(N + V * (0.02 - dot(N, V)));

      // ---- sky and shore in it. A rough sea far away shows the higher sky on the faces that look at us, never the pale line over the horizon
      float rgh = sqrt(var), nv = max(dot(N, V), 0.0), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0) / (1.0 + 9.0 * rgh), al2 = clamp(var * 1.4 + 0.0011, 0.0011, 0.16); vec3 R = reflect(-V, N); R.y = abs(R.y) + rgh * 0.9 * (1.0 - R.y * R.y); R = normalize(R); vec3 refl;
      if (uReflOn > 0.5) {
        vec2 q = vRefl.xy / vRefl.w; q += vec2(sl.x * V.z - sl.y * V.x, sl.x * V.x + sl.y * V.z) * vec2(0.38, 0.55) * clamp(24.0 / (dist + 14.0), 0.03, 1.0); float st = 0.004 + rgh * 0.12, lod = clamp(log2(1.0 + rgh * 60.0), 0.0, 4.0);
        refl = textureLod(uRefl, clamp(q, 0.002, 0.998), lod).rgb + textureLod(uRefl, clamp(q - vec2(r1.x * 0.003, st * 0.5), 0.002, 0.998), lod).rgb * 0.7 + textureLod(uRefl, clamp(q - vec2(r1.x * 0.006, st * 2.0), 0.002, 0.998), lod).rgb * 0.4; refl = min(refl / 2.1, vec3(9.0));
        float sky = smoothstep(0.05, 0.16, rgh) * smoothstep(120.0, 800.0, dist) * 0.75; if (sky > 0.004) refl = mix(refl, envRefl(R, 0.12), sky);
      } else refl = skyRefl(R);

      // ---- the sun on it: every small face is a mirror; what the eye cannot resolve is a wide path of light, not a dust of dots
      vec2 vis = seaSun(vec3(wp.x, max(wp.y, WATER_Y) + 0.2, wp.z)); vec3 H = normalize(uSun1Dir + V), lamp = uLightCount > 0 ? pointLights(wp, N) : vec3(0.0); float a1 = sqrt(al2 + 0.0030);
      vec3 glit = uSunCol * (vis.x * min(ggx(max(dot(N, H), 0.0), a1), 60.0) * (0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0)) * 0.55); if (uSun2Col.r > 0.0) glit += uSun2Col * (vis.y * min(ggx(max(dot(N, normalize(uSun2Dir + V)), 0.0), a1 * 1.2), 24.0) * 0.08); glit = min(glit, vec3(6.0));

      // ---- the water itself: colour by depth, never one colour: gusts, drifts of plankton, the shade of clouds, light through the crests toward the sun
      float thru = pow(max(dot(-V.xz, normalize(uSun1Dir.xz)), 0.0), 2.0), lift = clamp((vH.x + vH.y * 1.6) * 1.6 + 0.15, 0.0, 1.0);
      vec3 deep = mix(uDeep, uDeep * vec3(0.7, 1.35, 1.12) + uShallow * 0.05, smoothstep(0.38, 0.66, mac(xz * (3.0 * KU), vec2(3.0, 0.0)).r)), body = mix(uShallow, deep, 1.0 - exp(-depth * 0.24)); body *= 0.82 + 0.36 * smoothstep(0.35, 0.65, gust);
      body = body * (uWaterSky + uWaterSun * vis.x) + uShallow * (uWaterSun * vis.x) * (lift * lift * (0.10 + 1.15 * thru) * smoothstep(0.8, 4.0, depth)) + uShallow * lamp * 0.5; float bodyA = (1.0 - exp(-depth * 0.30)) * 0.96, edge = smoothstep(0.0, 0.07, depth), alpha = 1.0 - (1.0 - F) * (1.0 - bodyA); vec3 col = refl * F + body * bodyA * (1.0 - F) + glit;

      // ---- foam: how much there is comes from the pond near by, from the formula farther out; the lace of bubbles decides where it still holds
      // caps: only where the wind has worked on the water, whole seas have none, others many (a map ten times as wide as the waves' own tiles, which repeat every 64 units and stood in rows); soft, drawn out along the wind
      float worked = smoothstep(0.30, 0.56, gust) * uSeaK.y, cap = (A.b * 0.95 + B.b * 0.55) * smoothstep(0.30, 1.0, att) * worked * 1.5, thin = smoothstep(0.55, 1.1, att) * worked, capF = 0.0, f = mix(max(sf.y, sf.z * 0.62), max(pn.b, sf.y), pk), foam = 0.0;
      if (max(cap, thin) > 0.08) {
        float many = smoothstep(0.43, 0.66, mac(rotI(xz, 3.0, -2.0) - uWindD * uTime * 0.0005, vec2(3.0, -2.0)).r), full = max(cap * 0.7, thin * 0.2);
        if (many * full > 0.015) many *= smoothstep(0.34, 0.62, mac(rotI(xz, 23.0, 14.0), vec2(23.0, 14.0)).a);
        if (many * full > 0.015) {      // (the long threads between the caps: a veil, not a row of shreds)
          float streak = along2(xz, vec2(4.0, 3.0), vec2(-45.0, 60.0), 0.0).g, threads = along2(xz, vec2(36.0, 27.0), vec2(-198.0, 264.0), (gust - 0.5) * 900.0).a * 0.6 + along2(xz, vec2(92.0, 69.0), vec2(-438.0, 584.0), 0.0).g * 0.4;
          capF = max(smoothstep(0.06, 0.85, cap * many) * smoothstep(0.38, 0.66, threads) * 0.60, smoothstep(0.50, 0.72, streak) * thin * many * smoothstep(0.42, 0.70, threads) * 0.20);
        }
      }
      if (max(f, capF) > 0.004) {
        vec4 w1 = layer(rotI(xz, 197.0, 61.0) + vec2(uTime * 0.0021, 0.0), vec2(197.0, 61.0), ${SF.matgen.LAYER.water}.0), w2 = layer(rotI(xz, 67.0, -31.0) - vec2(0.0, uTime * 0.0013), vec2(67.0, -31.0), ${SF.matgen.LAYER.water}.0); float lace = mix(w1.b * 0.62 + w2.b * 0.38, w2.b * 0.4 + 0.3, smoothstep(90.0, 420.0, dist));
        foam = smoothstep(1.0 - f, 1.0 - f + 0.42, lace + 0.12) * smoothstep(0.0, 0.10, f) * smoothstep(0.0, 0.03, depth); foam = min(max(mix(foam, clamp(f * 0.8, 0.0, 1.0), smoothstep(300.0, 1200.0, dist)), capF), 0.94);
        vec3 fN = normalize(vec3(-sl.x * 1.6 + (w1.a - 0.5) * 0.5, 1.0, -sl.y * 1.6)), fc = (uSunCol * (max(dot(fN, uSun1Dir), 0.0) * 0.55 + 0.12) * vis.x + uAmbUp + lamp) * (0.62 + 0.30 * w1.a); col = mix(col, fc, foam); alpha = mix(alpha, 1.0, foam);
      }
      col *= edge; alpha = clamp(alpha * edge, 0.0, 1.0); if (alpha < 0.003) discard;
      #ifdef DBG
        col = DBG; alpha = 1.0;
      #endif
      gl_FragColor = vec4(applyAtmosphereFog(col / alpha, wp) * alpha, alpha);
    }`;

  // ==== ULTRA: a sea that is one whole spectrum =================================================================================================================================
  // Every picture a card's own Fourier transform adds up 780,000 waves in three tiles, each turned another way and fitted a whole number of times into the world: swell and wind sea (647 units wide), the waves
  // one sees from the ship (120), chop and ripples (19). How strong each length is comes from what has been measured on real seas (Elfouhaily and others 1997), how they fan out from the wind from Donelan
  // and Banner. Long waves are high and smooth, short ones steep: nearly all of what one sees glitter is shorter than two units. A crest is pinched by the way the water moves (uChop), where it folds it breaks
  const FN = 512, TURN = [[3, 1], [15, -8], [91, 57]], WIDE = TURN.map(([a, b]) => 2048 / Math.hypot(a, b)), CUT = [0, TAU / 15, TAU / 2.3, TAU / 0.10], f4 = (x) => { const s = String(+x.toFixed(6)); return /[.e]/.test(s) ? s : s + '.0'; };
  const GLSL_BANDS = /* glsl */`
    const vec2 TURN[3] = vec2[3](${TURN.map((t) => 'vec2(' + t.map((v) => v.toFixed(1)).join(', ') + ')').join(', ')}); const float WIDE[3] = float[3](${WIDE.map(f4).join(', ')});
    vec2 band(vec2 p, int c) { return vec2(TURN[c].x * p.x + TURN[c].y * p.y, TURN[c].x * p.y - TURN[c].y * p.x) / 2048.0; }      // place in the world (or a step in it) -> in a tile
    vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
    float omega(float k) { return sqrt(9.81 * k * (1.0 + k * k / 136900.0)); }`;
  // the strength of every wave, once for a wind: xy its own, zw that of the wave that runs the other way (conjugate)
  const SPEC_FS = /* glsl */`
    uniform vec4 uWindK, uSwell; uniform vec3 uHigh;      // wind in units a second, its age, where it blows to; swell: length, mean height, where it runs to; gain of the three bands
    ${GLSL_BANDS}
    const float CUT[4] = float[4](${CUT.map(f4).join(', ')});
    vec2 dice(ivec2 n, int c) {      // two numbers of a bell curve, the same every time
      uvec3 q = uvec3(ivec3(n + 4096, c + 7)) * 1664525u + 1013904223u; q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y; q ^= q >> 16u; q.x += q.y * q.z; q.y += q.z * q.x; vec2 u = max(vec2(q.xy) / 4294967295.0, 1e-7); return sqrt(-2.0 * log(u.x)) * vec2(cos(6.2831853 * u.y), sin(6.2831853 * u.y)); }
    float omni(float k, float U, float A) {
      float c = omega(k) / k, kp = 9.81 * A * A / (U * U), cp = omega(kp) / kp, us = 0.41 * U / log(10.0 / (3.7e-5 * U * U / 9.81 * pow(U / cp, 0.9))), pm = exp(-1.25 * kp * kp / (k * k)), g = A < 1.0 ? 1.7 : 1.7 + 6.0 * log(A), sg = 0.08 * (1.0 + 4.0 / (A * A * A)), w = sqrt(k / kp) - 1.0;
      float lng = 0.5 * 0.006 * sqrt(A) * cp / c * pm * pow(g, exp(-w * w / (2.0 * sg * sg))) * exp(-A / 3.1622777 * w), sht = 0.5 * 0.01 * max(us < 0.23 ? 1.0 + log(us / 0.23) : 1.0 + 3.0 * log(us / 0.23), 0.0) * 0.23 / c * exp(-0.25 * (k / 370.0 - 1.0) * (k / 370.0 - 1.0)) * pm;
      return (lng + sht) / (k * k * k);
    }
    vec2 wave(ivec2 m, int c) {
      vec2 kl = vec2(m) * (6.28318531 / WIDE[c]); float k = length(kl); if (k < max(CUT[c], 1e-5) || k >= CUT[c + 1] || abs(m.x) > 255 || abs(m.y) > 255) return vec2(0.0);
      vec2 t = TURN[c] * WIDE[c] / 2048.0, d = vec2(t.x * kl.x - t.y * kl.y, t.y * kl.x + t.x * kl.y) / k; float a = atan(d.x * uWindK.w - d.y * uWindK.z, dot(d, uWindK.zw)), r = omega(k) / omega(9.81 * uWindK.y * uWindK.y / (uWindK.x * uWindK.x));
      float be = r < 0.95 ? 2.61 * pow(max(r, 0.56), 1.3) : r < 1.6 ? 2.28 * pow(r, -1.3) : pow(10.0, -0.4 + 0.8393 * exp(-0.567 * log(r * r))), ch = cosh(min(be * a, 20.0)), fan = 0.94 * be * 0.5 / (ch * ch * tanh(be * 3.14159265)) + 0.06 / 6.2831853;
      float e = omni(k, uWindK.x, uWindK.y) * fan / k * uHigh[c] * uHigh[c];
      { float ks = 6.2831853 / uSwell.x, s = 0.14 * ks, q = atan(d.x * uSwell.w - d.y * uSwell.z, dot(d, uSwell.zw)); e += uSwell.y * uSwell.y * exp(-(k - ks) * (k - ks) / (2.0 * s * s) - q * q / 0.05) / (s * 2.5066 * 0.3963 * k); }
      return dice(m, c) * (sqrt(e) * 6.28318531 / WIDE[c] * 0.5);
    }
    void main() { ivec2 p = ivec2(gl_FragCoord.xy), n = ivec2(p.x & ${FN - 1}, p.y), m = n - ivec2(greaterThan(n, ivec2(${FN / 2 - 1}))) * ${FN}; int c = p.x / ${FN}; vec2 b = wave(-m, c); gl_FragColor = vec4(wave(m, c), b.x, -b.y); }`;
  // the same waves at a moment: eight real pictures in four complex numbers. Way across x and z, height, how the way along x changes along z; slopes; how the ways change along themselves
  const TIME_FS = /* glsl */`
    layout(location = 1) out highp vec4 o1; uniform highp sampler2D uT0; uniform float uT;
    ${GLSL_BANDS}
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy), n = ivec2(p.x & ${FN - 1}, p.y), m = n - ivec2(greaterThan(n, ivec2(${FN / 2 - 1}))) * ${FN}; vec4 h0 = texelFetch(uT0, p, 0); vec2 q = vec2(m) * (6.28318531 / WIDE[p.x / ${FN}]); float k = max(length(q), 1e-6), w = omega(k) * uT; vec2 e = vec2(cos(w), sin(w)), h = cmul(h0.xy, vec2(e.x, -e.y)) + cmul(h0.zw, e), u = q / k;
      gl_FragColor = vec4(cmul(h, vec2(-u.y, u.x)), cmul(h, vec2(1.0, -q.y * u.x))); o1 = vec4(cmul(h, vec2(-q.y, q.x)), cmul(h, vec2(-q.x * u.x, -q.y * u.y)));
    }`;
  // one of the six steps of the transform (Stockham, eight at a time: 8 x 8 x 8 along x, the same along y), all three tiles side by side
  const FFT_FS = /* glsl */`
    layout(location = 1) out highp vec4 o1; uniform highp sampler2D uT0, uT1; uniform int uN, uUp;
    ${GLSL_BANDS}
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy); int i = uUp == 1 ? p.y : p.x & ${FN - 1}, at = p.x - i, all = uN * 8, w = i % all, j = (i / all) * uN + w % uN; vec4 a = vec4(0.0), b = vec4(0.0);
      for (int r = 0; r < 8; r++) { int q = j + r * ${FN / 8}; ivec2 c = uUp == 1 ? ivec2(p.x, q) : ivec2(at + q, p.y); float t = 6.28318531 * float((r * w) % all) / float(all); vec2 e = vec2(cos(t), sin(t)); vec4 x = texelFetch(uT0, c, 0), y = texelFetch(uT1, c, 0); a += vec4(cmul(x.xy, e), cmul(x.zw, e)); b += vec4(cmul(y.xy, e), cmul(y.zw, e)); }
      gl_FragColor = a; o1 = b;
    }`;
  // what the surface reads, three layers a tile, in the directions of the world. 0: slope and its squares (their smaller levels say how rough the water is that a pixel can no longer show), 1: way x, height, way z, 2: how much the surface is pinched
  const FIELD_FS = /* glsl */`
    uniform highp sampler2D uT0, uT1; uniform ivec2 uWhat; uniform float uChop;
    ${GLSL_BANDS}
    void main() {
      int c = uWhat.x; ivec2 p = ivec2(gl_FragCoord.xy) + ivec2(c * ${FN}, 0); vec4 a = texelFetch(uT0, p, 0), b = texelFetch(uT1, p, 0); vec2 t = TURN[c] * WIDE[c] / 2048.0; mat2 M = mat2(t.x, t.y, -t.y, t.x);
      if (uWhat.y == 1) { vec2 d = M * a.xy * uChop; gl_FragColor = vec4(d.x, a.z, d.y, 1.0); return; }
      mat2 T = mat2(b.z, a.w, a.w, b.w) * uChop, J = mat2(1.0 + T[0][0], T[0][1], T[1][0], 1.0 + T[1][1]); float det = J[0][0] * J[1][1] - J[0][1] * J[1][0]; vec2 s = M * (vec2(J[1][1] * b.x - J[1][0] * b.y, -J[0][1] * b.x + J[0][0] * b.y) / max(det, 0.35));
      if (uWhat.y == 0) { s *= min(1.0, 1.3 / max(length(s), 1e-4)); gl_FragColor = vec4(s, s * s); } else { mat2 W = M * T * transpose(M); gl_FragColor = vec4(W[0][0], W[1][1], W[0][1], s.x * s.y); }
    }`;
  class Ocean {
    constructor(sea) {
      const F = { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, H = 'precision highp int;\n', v = (x) => ({ value: x }), two = () => { const r = new THREE.WebGLMultipleRenderTargets(FN * 3, FN, 2, F); r.texture.forEach((t) => { t.type = THREE.FloatType; t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; }); return r; };
      this.sea = sea; this.h0 = new THREE.WebGLRenderTarget(FN * 3, FN, F); this.a = two(); this.b = two(); this.out = this.fields(); this.wind = v(new THREE.Vector4(6, 0.84, 1, 0)); this.swell = v(new THREE.Vector4(90, 0.1, 1, 0)); this.high = v(new THREE.Vector3(1, 1, 1)); this.chop = v(1.1); this.fresh = true;
      this.mSpec = sea.mat(H + SPEC_FS, { uWindK: this.wind, uSwell: this.swell, uHigh: this.high }); this.mTime = sea.mat(H + TIME_FS, { uT0: v(this.h0.texture), uT: v(0) }); this.mFFT = sea.mat(H + FFT_FS, { uT0: v(null), uT1: v(null), uN: v(1), uUp: v(0) }); this.mField = sea.mat(H + FIELD_FS, { uT0: v(null), uT1: v(null), uWhat: v([0, 0]), uChop: this.chop });
    }
    fields() { const r = new THREE.WebGLArrayRenderTarget(FN, FN, 9), t = r.texture; r.depthBuffer = false; t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 16; t.generateMipmaps = false; return r; }
    dispose() { for (const k of ['h0', 'a', 'b', 'out']) if (this[k]) { this[k].dispose(); this[k] = null; } }
    // the sea at a moment (seconds)
    run(time) {
      const S = this.sea; if (this.fresh) { this.fresh = false; S.pass(this.mSpec, this.h0); } let a = this.a, b = this.b; this.mTime.uniforms.uT.value = time; S.pass(this.mTime, a); const u = this.mFFT.uniforms;
      for (let up = 0; up < 2; up++) for (let n = 1; n < FN; n *= 8) { u.uT0.value = a.texture[0]; u.uT1.value = a.texture[1]; u.uN.value = n; u.uUp.value = up; S.pass(this.mFFT, b); const x = a; a = b; b = x; }
      const f = this.mField.uniforms; f.uT0.value = a.texture[0]; f.uT1.value = a.texture[1]; for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) { f.uWhat.value = [c, k]; S.pass(this.mField, this.out, c * 3 + k); }
      const gl = S.r.getContext(), st = S.r.state; st.bindTexture(gl.TEXTURE_2D_ARRAY, S.r.properties.get(this.out.texture).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); st.unbindTexture();
    }
  }
  // how much of each band (and of the ripples) there is at a place: long waves do not come into bays, short ones do; everything is lower in the shallows and at quays. go: gusts, 0 calm .. 1
  const LIB2 = /* glsl */`uniform sampler2D uCoast; uniform vec4 uSeaK, uBreak; vec4 mac(vec2 q, float n); uniform highp sampler2DArray uSea;
    ${GLSL_BANDS}
    vec4 seaAtt4(vec4 co) { float e = co.b, q = mix(1.0, 0.55, co.a); return uSeaK.x * vec4(smoothstep(3.0, 46.0, co.r) * mix(0.03, 1.0, e * e) * q, (0.10 + 0.90 * smoothstep(0.0, 24.0, co.r)) * mix(0.12, 1.0, e) * q, (0.30 + 0.70 * smoothstep(0.0, 8.0, co.r)) * mix(0.30, 1.0, e), mix(0.35, 1.0, e)); }
    // where the wind works on the water: x gusts (0 smooth .. 1), y how much of the sea breaks here at all: whole stretches do not. mac: a read of the noise all ground shares
    vec2 worked(vec2 xz, float t, vec2 wd) { return vec2(smoothstep(0.33, 0.62, mac(rotI(xz, 9.0, 4.0) - wd * t * 0.0022, 9.85).g * 0.75 + mac(rotI(xz, 27.0, -16.0) - wd * t * 0.0031, 31.4).r * 0.25), smoothstep(0.36, 0.68, mac(rotI(xz, 3.0, -2.0) - wd * t * 0.0005, 3.6).r)); }
    // the surface's own folding: below uBreak.x it breaks
    float breaks(float J, vec2 wk) { return smoothstep(uBreak.x, uBreak.x - uBreak.y, J + (1.0 - wk.x) * 0.10 + (1.0 - wk.y) * mix(0.24, 0.07, uBreak.w)); }`;
  // where the water is white, on the whole world at once (half a unit a texel): R what breaks at this moment, G what is left of it, carried by the wind, longest in streaks along it. A quarter of the map in every picture
  const WN = 4096, FOAM_FS = /* glsl */`
    uniform sampler2D uT, uPosts, uMacro; uniform float uAt, uDt, uTime; uniform vec2 uWindD, uWay;
    vec4 mac(vec2 q, float n) { return textureLod(uMacro, q, max(log2(n * ${(1024 / WN).toFixed(3)}), 0.0)); }
    void main() {
      vec2 uv = vec2(gl_FragCoord.x, gl_FragCoord.y + uAt) / ${WN}.0, xz = vec2(-(uv.x * 256.0 - 0.5), uv.y * 256.0 - 0.5) * 8.0; vec4 co = textureLod(uCoast, uv, 0.0); if (co.r < -7.0) { gl_FragColor = vec4(0.0); return; }
      vec4 att = seaAtt4(co); vec2 wk = worked(xz, uTime, uWindD), go = uWindD * 0.30; vec3 T = textureLod(uSea, vec3(band(xz, 0), 2.0), 0.0).xyz * att.x + textureLod(uSea, vec3(band(xz, 1), 5.0), 1.1).xyz * (att.y * mix(0.85, 1.08, wk.x)); float now = breaks((1.0 + T.x) * (1.0 + T.y) - T.z * T.z, wk), rest = 0.0;
      if (co.r < 47.0) {      // surf: foam rides with the crest toward the shore and slides back behind it; the edge of the water on the sand
        float e = co.b * (1.0 - co.a); vec4 sf = surf(co.r, mac(xz * (5.0 / 2048.0), 5.0).r + 0.35 * mac(xz * (19.0 / 2048.0), 19.0).g, e, uTime);
        vec2 g = vec2(textureLod(uCoast, uv + vec2(-0.0012, 0.0), 0.0).r - textureLod(uCoast, uv + vec2(0.0012, 0.0), 0.0).r, textureLod(uCoast, uv + vec2(0.0, 0.0012), 0.0).r - textureLod(uCoast, uv - vec2(0.0, 0.0012), 0.0).r) / 4.9;
        go -= g * (sf.y * 2.4 - 0.35 * smoothstep(12.0, 2.0, co.r)); now = max(now, sf.y); rest = (1.0 - smoothstep(0.0, 0.9, abs(co.r + 0.2 - sf.w * 7.0))) * 0.50 * (0.4 + co.b);
      }
      { float post = textureLod(uPosts, uv, 0.0).r * 16.0 - 4.0; if (post < 4.0) { float br = 0.5 + 0.5 * sin(uTime * 1.7 + mac(xz * (37.0 / 2048.0), 37.0).r * 14.0 + dot(xz, uWindD) * 0.5), a = min(att.y + 0.35, 1.0); rest = max(rest, (1.0 - smoothstep(0.15, 0.7 + 1.1 * br * a, abs(post))) * (0.42 + 0.40 * br) * a); } }
      vec2 was = textureLod(uT, uv - vec2(-go.x, go.y) * uDt / 2048.0, 0.0).rg; float streak = smoothstep(0.42, 0.66, mac(vec2(dot(xz, uWay), dot(xz, vec2(-uWay.y, uWay.x)) * 17.0) / 2048.0, 85.0).g);
      float r = max(was.r * exp(-uDt / 0.55), now); gl_FragColor = vec4(r, max(was.g * exp(-uDt / mix(2.6, 13.0, streak * streak)), max(r * 0.92, rest)), 0.0, 1.0);
    }`;
  const MESH2_VS = /* glsl */`
    attribute vec3 aGrid; uniform vec2 uSeaE, uSeaN; uniform sampler2D uPond; uniform highp sampler2DArray uMats; uniform vec4 uPondK;      // (rings and rims as in MESH_VS)
    varying vec3 vWorldPos; varying vec2 vXZ; varying vec3 vH; vec4 mac(vec2 q, float n) { return textureLod(uMats, vec3(q, ${SF.matgen.LAYER.macro}.0), 0.0); }
    void main() {
      float s = aGrid.z, last = step(uSeaN.y, s); vec2 at = floor(uSeaE / (2.0 * s) + 0.5) * 2.0 * s, to = floor(uSeaE / (4.0 * s) + 0.5) * 4.0 * s - at, xz = at + aGrid.xy + step(uSeaN.x - 0.5 - step(0.0, to), abs(aGrid.xy) / s) * (1.0 - last) * to, d = abs(xz - uSeaE); float k = smoothstep(0.60, 0.84, max(d.x, d.y) / (s * uSeaN.x)) * (1.0 - last); xz -= fract(aGrid.xy / (2.0 * s)) * 2.0 * s * k;
      vec2 uv = (vec2(-xz.x, xz.y) / 8.0 + 0.5) / 256.0; vec4 co = textureLod(uCoast, uv, 0.0), att = seaAtt4(co); float st = s * (1.0 + k); vec3 w = vec3(0.0);
      for (int c = 0; c < 3; c++) w += textureLod(uSea, vec3(band(xz, c), float(c * 3 + 1)), max(log2(st * ${FN}.0 / WIDE[c]) + 0.4, 0.0)).xyz * att[c];
      vec4 sf = surf(co.r, textureLod(uMats, vec3(xz * (5.0 / 2048.0), ${SF.matgen.LAYER.macro}.0), 0.0).r + 0.35 * textureLod(uMats, vec3(xz * (19.0 / 2048.0), ${SF.matgen.LAYER.macro}.0), 0.0).g, co.b * (1.0 - co.a), uTime); float pk = 1.0 - smoothstep(uPondK.z * 0.82, uPondK.z, max(d.x, d.y)), pd = pk > 0.0 ? textureLod(uPond, xz * uPondK.w, 0.0).r * pk : 0.0;
      float h = w.y + sf.x + sf.w * (1.0 - smoothstep(0.0, 9.0, co.r)) + pd; h = min(h, 1.10 + 0.4 * (h - 1.10)); h = min(h, max(cameraPosition.y - WATER_Y, 0.4) * mix(0.55, 9.0, smoothstep(5.0, 22.0, length(xz - cameraPosition.xz))));      // (the eye never dives through a crest)
      vXZ = xz; vH = vec3(w.y, sf.x, att.x); vec3 p = vec3(xz.x + w.x, WATER_Y + h, xz.y + w.z); vWorldPos = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`;
  const SURF2_FS = /* glsl */`
    varying vec3 vWorldPos; varying vec2 vXZ; varying vec3 vH;
    uniform sampler2D uRefl, uBack, uPond, uFoam; uniform highp sampler2DArray uMats; uniform float uReflOn, uBackOn, uRip; uniform vec3 uDeep, uShallow; uniform vec4 uPondK, uBackK; uniform float uSunFace; uniform vec2 uSeaE, uWindD, uWay; uniform mat4 uReflMat;      // uBackK: 1 / size of the picture, focal length and height in pixels
    vec4 mac(vec2 q, float n) { return texture(uMats, vec3(q, ${SF.matgen.LAYER.macro}.0)); }
    vec4 mac(vec2 uv) { return texture(uMats, vec3(uv, ${SF.matgen.LAYER.macro}.0)); }
    float shoreM(vec4 sh, vec2 xz) { return sh.a + (mac(rotI(xz, 31.0, 12.0)).a - 0.5) * 0.95 + (mac(rotI(xz, 14.0, -9.0)).g - 0.5) * 0.9; }
    // a ray from the water: seen from the eye under the water its way through the mirror's picture is a short line, from where it starts to where it would end endlessly far away. The first thing it goes behind is what
    // it meets. The longer its steps, the coarser the picture they look at (fast, and nothing thin is stepped over). A of the picture: one over the distance
    vec3 meets(vec4 q0, vec3 R, float n, float lod, bool sky) {
      vec4 dq = uReflMat * vec4(R, 0.0); if (uReflOn < 0.5 || dq.w < 0.03) return envRefl(R, 0.10);
      vec2 a = q0.xy / q0.w, b = dq.xy / dq.w, d = b - a, u = b; float s0 = 0.0, far = 1.0 / q0.w, px = length(d) * uBackK.w; bool hit = false;
      if (!sky) {
        int k = int(clamp(px / 22.0, 1.0, 8.0)); float st = 1.0 / float(k), lm = clamp(log2(px * st) - 2.0, 0.0, 4.0);
        for (int i = 0; i < k; i++) {
          float s = (float(i) + n) * st; vec2 p = a + d * s; if (min(min(p.x, p.y), min(1.0 - p.x, 1.0 - p.y)) < 0.0) break; float iw = far * (1.0 - s * 0.9998), z = textureLod(uRefl, p, lm).a;
          if (z > iw && z * (0.985 / max(far * (1.0 - s0 * 0.9998), 1e-5) - 0.7) < 1.0) { for (int j = 0; j < 3 * uOne; j++) { float m = 0.5 * (s0 + s); if (textureLod(uRefl, a + d * m, max(lm - 1.0, 0.0)).a > far * (1.0 - m * 0.9998)) s = m; else s0 = m; } u = a + d * s; hit = true; break; }
          s0 = s;
        }
      }
      if (!hit && !sky && textureLod(uRefl, clamp(u, 0.001, 0.999), 1.0).a > far * 1.03) return envRefl(R, 0.10);      // (that stands nearer than the water itself: bushes on a ridge one looks over. They are not in it)
      vec2 e = min(u, 1.0 - u); float in1 = smoothstep(-0.002, 0.035, e.y) * smoothstep(-0.14, -0.04, e.x);      // (a little beside the picture its edge goes on: a hill there is no sky)
      vec3 c = in1 > 0.0 ? min(textureLod(uRefl, clamp(u, 0.001, 0.999), hit ? min(lod, 2.0) : lod).rgb, vec3(24.0)) : vec3(0.0); return in1 < 1.0 ? mix(envRefl(R, 0.10), c, in1) : c;
    }
    // how much of a rough sea hides behind its own waves, seen (or lit) at a grazing angle (Smith; after Bruneton, Neyret, Holzschuch 2010)
    float hides(float c, float v2) { float v = c / sqrt(max((1.0 - c * c) * 2.0 * v2, 1e-7)); if (v > 3.0) return 0.0; float ex = exp(-v * v), er = 2.0 * ex / (2.319 * v + sqrt(4.0 + 1.52 * v * v)); return max(0.0, (ex - v * 1.7724539 * er) / (2.0 * v * 1.7724539)); }
    // sparks. A pixel holds so many small faces (a hand wide); where only a few of them could throw the sun at us, one does and its neighbour does not, and a moment later it is another one: points of light instead of a white
    // cloth. As bright on the whole as the bell curve says. n: how many a square unit there are at once; w: how wide a pixel is on the water. Cells of the world (whole numbers), as large as the pixel
    float spark1(vec2 xz, float n, float l) { float s = exp2(l); vec2 c = floor(xz / s), m = mod(c, 2048.0 / s); float h = hash12(m + 3.0), t = uTime * (5.0 + 4.0 * h) + h * 91.0, u = hash12(mod(m + floor(t) * vec2(17.0, 31.0), 4096.0)), k = 1.0 - exp(-min(n * s * s, 20.0)), f = fract(t); return u < k ? min(1.0 / k, 60.0) * 6.0 * f * (1.0 - f) * (0.35 + 1.95 * h * h) : 0.0; }
    float sparks(vec2 xz, float n, float w) { float l = log2(max(w, 0.030)), i = floor(l); return mix(spark1(xz, n, i), spark1(xz + 0.37 * exp2(i), n, i + 1.0), l - i); }
    void main() {
      vec3 wp = vWorldPos; vec2 xz = vXZ, uv = cellUv(vec3(xz.x, 0.0, xz.y)); vec4 sh = texture(uShoreTex, uv), co = texture(uCoast, uv); float al = mac(xz * (5.0 * KU)).r + 0.35 * mac(xz * (19.0 * KU)).g; vec3 to = uCamPos - wp; float dist = length(to); vec3 V = to / dist;
      vec4 sf = surf(co.r, al, co.b * (1.0 - co.a), uTime); float still = mix(WATER_Y - shoreM(sh, xz), 9.0, smoothstep(0.02, 0.4, sh.b)), depth = min(WATER_Y - co.g, still) + sf.w; if (depth <= 0.0) {      // the smooth shore says land. But over a spit one looks down on its far side, steep and under water: what the ground has painted as its bed needs the water over it, or there is a hole
        float z1 = uBackOn > 0.5 ? textureLod(uBack, gl_FragCoord.xy * uBackK.xy, 0.0).a * gl_FragCoord.w : 0.0; vec3 P1 = uCamPos - to * z1; float u1 = WATER_Y - P1.y; if (u1 < 0.15 || z1 > 60.0) discard; vec4 s1 = textureLod(uShoreTex, cellUv(P1), 0.0); float l1 = log2(max(dist * z1 / uBackK.z, 1e-4));
        depth = min(WATER_Y - s1.a - (textureLod(uMats, vec3(rotI(P1.xz, 31.0, 12.0), ${SF.matgen.LAYER.macro}.0), max(l1 + 4.05, 0.0)).a - 0.5) * 0.95 - (textureLod(uMats, vec3(rotI(P1.xz, 14.0, -9.0), ${SF.matgen.LAYER.macro}.0), max(l1 + 3.05, 0.0)).g - 0.5) * 0.9, u1); if (depth <= 0.0 || s1.b > 0.3) discard;
      }

      // ---- slopes of the three bands and of ripples a hand wide (the last band once more, smaller); what is too small for this pixel is in vr, how much the slopes vary (along x and z). Gusts run over it: dark
      // ruffled water beside smooth, and in a bay whole patches where nothing moves
      vec2 wk = worked(xz, uTime, uWindD); float go = wk.x; vec4 att = seaAtt4(co) * vec4(1.0, mix(0.85, 1.08, go), mix(mix(0.12, 0.55, co.b), 1.20, go), mix(mix(0.05, 0.45, co.b), 1.25, go) * uRip);
      vec4 a = texture(uSea, vec3(band(xz, 0), 0.0)), b = texture(uSea, vec3(band(xz, 1), 3.0)), c = texture(uSea, vec3(band(xz, 2), 6.0)), d = texture(uSea, vec3(rotI(xz, -401.0, 467.0), 6.0)); d.xy = vec2(-d.y, d.x); d.zw = d.wz;
      vec2 sl = a.xy * att.x + b.xy * att.y + c.xy * att.z + d.xy * att.w * 0.85, vr = max(a.zw - a.xy * a.xy, 0.0) * att.x * att.x + max(b.zw - b.xy * b.xy, 0.0) * att.y * att.y + max(c.zw - c.xy * c.xy, 0.0) * att.z * att.z + max(d.zw - d.xy * d.xy, 0.0) * (att.w * att.w * 0.72);
      if (sf.x != 0.0 && co.r < 46.0 && dist < 900.0) { vec2 gr = vec2(texture(uCoast, uv + vec2(-0.0010, 0.0)).r - texture(uCoast, uv + vec2(0.0010, 0.0)).r, texture(uCoast, uv + vec2(0.0, 0.0010)).r - texture(uCoast, uv - vec2(0.0, 0.0010)).r) / 4.1; float dh = (surf(co.r + 0.35, al, co.b * (1.0 - co.a), uTime).x - surf(co.r - 0.35, al, co.b * (1.0 - co.a), uTime).x) / 0.7; sl += gr * clamp(dh, -0.9, 0.9); }
      vec2 pd = abs(xz - uSeaE); float pk = 1.0 - smoothstep(uPondK.z * 0.82, uPondK.z, max(pd.x, pd.y)); vec4 pn = vec4(0.0); if (pk > 0.0) { vec2 q = xz * uPondK.w; float e = 1.0 / float(textureSize(uPond, 0).x), hw = 0.5 * uPondK.w / e; pn = texture(uPond, q); sl += vec2(texture(uPond, q + vec2(e, 0.0)).r - texture(uPond, q - vec2(e, 0.0)).r, texture(uPond, q + vec2(0.0, e)).r - texture(uPond, q - vec2(0.0, e)).r) * hw * pk; }
      #ifndef NORAIN
      if (uWet > 0.0 && dist < 110.0) for (int k = 0; k < 2; k++) {      // rain: rings, each from its own drop
        vec2 q = xz * (k == 0 ? 1.0 : 1.75) + float(k) * 17.0, i = floor(q), fr = fract(q) - 0.5; float h0 = hash12(mod(i, 1024.0)), a1 = fract(uTime * (0.9 + 0.5 * h0) + h0 * 7.0); vec2 c1 = (vec2(h0, fract(h0 * 57.0)) - 0.5) * 0.44, d1 = fr - c1; float r = length(d1), ring = r - a1 * 0.42;
        sl += d1 / max(r, 0.01) * (sin(ring * 46.0) * smoothstep(0.10, 0.02, abs(ring)) * (1.0 - a1) * step(0.25, h0) * uWet * 0.55 * (1.0 - smoothstep(35.0, 110.0, dist)));
      }
      vr += uWet * 0.004 * smoothstep(25.0, 110.0, dist);
      #endif
      vr += 0.00012; vec3 N = normalize(vec3(-sl.x, 1.0, -sl.y));

      // ---- sky and shore in it: a pixel holds many small mirrors, each looks another way. Sixteen of them, chosen anew in every picture; what turns more toward us counts more
      float n = dither(), n2 = fract(hash12(mod(gl_FragCoord.xy, 512.0) + 7.0) + uShadowE.w * 0.618034), rs = sqrt(0.5 * (vr.x + vr.y)), lod = clamp(log2(rs * uBackK.z * 0.55), 0.0, 3.5), ws = 0.0, Fm = 0.0; vec3 refl = vec3(0.0); vec4 q0 = uReflMat * vec4(wp, 1.0); bool sky = false;
      { vec3 Rm = reflect(-V, N); Rm.y = max(Rm.y, 0.01); vec4 e = uReflMat * vec4(Rm, 0.0); if (e.w > 0.05) { vec2 e0 = e.xy / e.w, e1 = q0.xy / q0.w; float px = rs * 5.0 * uBackK.z + length(e0 - e1) * uBackK.w; sky = textureLod(uRefl, clamp(e0, 0.0, 1.0), clamp(log2(px) + 0.6, 2.0, 9.0)).a <= 0.0; } }      // nothing but sky anywhere near: no ray has to look for things
      for (int i = 0; i < 16 * uOne; i++) {
        float u = (float(i) + n2) / 16.0, an = 2.39996323 * float(i) + 6.2831853 * n; vec2 s = sl + sqrt(-2.0 * log(1.0 - u * 0.985)) * vec2(cos(an), sin(an)) * sqrt(vr); vec3 m = vec3(-s.x, 1.0, -s.y); float mv = dot(m, V); if (mv < 1e-3) continue;
        m = normalize(m); float cs = dot(m, V), F = 0.02 + 0.98 * pow(1.0 - cs, 5.0), dn = 1.0; vec3 R = 2.0 * cs * m - V; if (R.y < 0.0) { R.y = -R.y; dn = 0.55; } R.y = max(R.y, 0.004);
        refl += meets(q0, normalize(R), fract(n * 3.7 + float(i) * 0.618), lod, sky) * (F * mv * dn); Fm += F * mv; ws += mv;
      }
      if (ws > 0.0) { float mir = mix(1.10, 1.85, uSunFace) / ws; refl *= mir; Fm = min(Fm * mir, 1.0); } else { Fm = 0.6; refl = envRefl(normalize(vec3(-V.x, 0.05, -V.z)), 0.2) * Fm; }

      // ---- the sun on it: how many of those mirrors throw it at us (the bell curve of the slopes, asked at the one slope that would)
      vec2 vis = sunVis(vec3(wp.x, max(wp.y, WATER_Y) + 0.2, wp.z), vec3(0.0, 1.0, 0.0)); vec3 H = normalize(uSun1Dir + V); vec2 vs = vr + 0.0625 * uSunSoft * uSunSoft + 0.00004, dz = -H.xz / max(H.y, 0.05) - sl; float nv = max(dot(N, V), 0.02), v1 = 0.5 * (vs.x + vs.y);
      float pz = exp(-0.5 * (dz.x * dz.x / vs.x + dz.y * dz.y / vs.y)) / (6.2831853 * sqrt(vs.x * vs.y)); vec3 glit = uSunCol * (vis.x * 3.14159265 * (0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0)) * pz / (4.0 * nv * H.y * H.y * H.y * H.y * (1.0 + hides(max(V.y, 0.01), v1) + hides(max(uSun1Dir.y, 0.01), v1))));
      { float px = dist / uBackK.z, w = px / sqrt(max(V.y, 0.04)), n0 = pz * smoothstep(0.05, 1.2, pz) * 0.7854 * uSunSoft * uSunSoft / 0.0036; glit *= mix(1.0, sparks(xz, n0, w * 0.6), smoothstep(0.010, 0.035, w) * smoothstep(0.080, 0.050, uSunSoft)); }      // (a sun behind a lid of cloud throws none)
      if (uSun2Col.r > 0.0) { vec3 H2 = normalize(uSun2Dir + V); vec2 d2 = -H2.xz / max(H2.y, 0.05) - sl; glit += uSun2Col * (vis.y * 0.8 * exp(-0.5 * (d2.x * d2.x / vs.x + d2.y * d2.y / vs.y)) / (6.2831853 * sqrt(vs.x * vs.y)) * 0.02 / nv); }
      glit /= 1.0 + max(glit.r, max(glit.g, glit.b)) / 7.0;      // (it keeps its colour however bright it gets)

      // ---- what lies under it, seen through moving water: the bed, the feet of piers and hulls. The more water over it, the less
      vec2 su = gl_FragCoord.xy * uBackK.xy; float w0 = 1.0 / gl_FragCoord.w; vec4 bk = vec4(0.0, 0.0, 0.0, w0); if (uBackOn > 0.5) { bk = textureLod(uBack, su, 0.0); vec3 vs1 = (viewMatrix * vec4(-sl.x, 0.0, -sl.y, 0.0)).xyz; float th = min(max(bk.a - w0, 0.0), 9.0); vec2 o = vs1.xy * uBackK.zz * uBackK.xy * (0.27 * th / w0); vec4 b2 = textureLod(uBack, clamp(su + o, 0.001, 0.999), 0.0); if (b2.a > w0 + 0.02) bk = b2; }
      float under = depth; if (uBackOn > 0.5) { float up = max((uCamPos.y - wp.y) * (bk.a / w0 - 1.0), 0.0); under = mix(depth, up, smoothstep(0.55, 0.25, up / max(depth, 0.05))); } else under = 9.0;      // (the bed darkens by the smooth number the ground uses too, C91: its cells would show. What stands in the water by its own depth)

      // what grows and lies down there: meadows of weed with ragged edges, stones, pale sand between them, as far down as light reaches. The ground under the water is plain; this is laid over it, where the eye's ray would meet a smooth bed (the drawn one goes down in steps)
      vec3 Pb = uCamPos + (wp - uCamPos) * (bk.a / w0), lies1 = vec3(1.0);
      if (uBackOn > 0.5 && under < 12.0 && dist < 1100.0) {
        vec2 q = xz - V.xz * (0.72 * min(depth, 9.0) / max(V.y, 0.28)) + sl * min(depth, 4.0) * 0.5; float pat = mac(rotI(q, 6.0, -3.0)).r, fine = mac(rotI(q, 37.0, 22.0)).a, leaf = mac(rotI(q, 163.0, 88.0)).b, weed = smoothstep(0.485, 0.545, pat + (fine - 0.5) * 0.11 + (leaf - 0.5) * 0.06) * smoothstep(0.5, 1.5, under), pale = mac(rotI(q, 17.0, 9.0)).b, st = smoothstep(0.42, 0.62, texture(uMats, vec3(rotI(q, 71.0, -38.0), ${SF.matgen.LAYER.water}.0)).a) * smoothstep(0.52, 0.60, mac(rotI(q, 13.0, 8.0)).g) * (1.0 - weed) * smoothstep(0.15, 0.6, under);
        lies1 = mix(vec3(0.80 + 0.46 * pale) * (0.93 + 0.14 * leaf), mix(vec3(0.24, 0.36, 0.27), vec3(0.52, 0.60, 0.40), smoothstep(0.35, 0.68, leaf)), weed); lies1 = mix(lies1, vec3(0.36, 0.40, 0.42) * (0.7 + 0.8 * fine), st * 0.85); lies1 = mix(vec3(1.0), lies1, exp(-under * 0.20) * smoothstep(0.0, 0.25, under) * (1.0 - smoothstep(700.0, 1100.0, dist)));
      }
      // light nets on the bed, thrown by this very surface: where it bulges it gathers the sun, the longer waves deeper down. The place on the surface the sun's ray came through; what the sun's own width blurs is left out
      if (uBackOn > 0.5 && vis.x > 0.02 && under < 7.0 && dist < 420.0) {
        vec3 Ld = refract(-uSun1Dir, vec3(0.0, 1.0, 0.0), 0.75); vec2 q = Pb.xz - Ld.xz / min(Ld.y, -0.2) * -under; float px = dist / uBackK.z;
        vec3 G = textureLod(uSea, vec3(band(q, 1), 5.0), max(log2(px * 4.2), 0.0)).xyz * (att.y * min(0.34 * under, 1.7)) + textureLod(uSea, vec3(band(q, 2), 8.0), max(log2(max(px, 0.035 * under) * 26.8), 0.0)).xyz * (att.z * min(1.7 * under, 3.4));
        float net = min(1.0 / max(abs((1.0 + G.x) * (1.0 + G.y) - G.z * G.z), 0.16), 6.0); bk.rgb *= mix(1.0, 0.52 + 0.46 * net, vis.x * exp(-under * 0.45) * smoothstep(0.02, 0.25, under) * (1.0 - smoothstep(260.0, 420.0, dist)));
      }

      // ---- the water itself: colour by depth, never one colour: gusts, drifts of plankton, the shade of clouds, light through the crests toward the sun
      float drift = mac(xz * (3.0 * KU)).r, thru = pow(max(dot(-V.xz, normalize(uSun1Dir.xz)), 0.0), 2.0), lift = clamp((vH.x + vH.y * 1.6) * 1.2 + 0.15, 0.0, 1.0);
      vec3 deep = mix(uDeep, uDeep * vec3(0.7, 1.35, 1.12) + uShallow * 0.05, smoothstep(0.38, 0.66, drift)), body = mix(uShallow, deep, 1.0 - exp(-depth * 0.24)); body *= (0.86 + 0.28 * go) * mix(1.0, 0.40, uSunFace);      // (by night water is black: what shines in it are the moon, fires and windows)
     
      body = body * (uWaterSky + uWaterSun * vis.x) + uShallow * (uWaterSun * vis.x) * (lift * lift * (0.08 + 1.0 * thru) * smoothstep(0.8, 4.0, depth)) + uShallow * pointLights(wp, N) * 0.5; float bodyA = (1.0 - exp(-under * 0.30)) * 0.96;

      // ---- foam. The map knows where it is, on the whole world; right now it breaks where this very place is folded, as sharp as the screen. A fresh cap is dense and white, what is left tears into lace, thinner and
      // thinner, and lies over water that is lighter than the rest: it is full of bubbles
      vec2 fm = texture(uFoam, uv).rg; vec3 T = texture(uSea, vec3(band(xz, 0), 2.0)).xyz * att.x + texture(uSea, vec3(band(xz, 1), 5.0)).xyz * att.y; float now = max(breaks((1.0 + T.x) * (1.0 + T.y) - T.z * T.z, wk), max(fm.r, sf.y)), old = max(fm.g, pn.b * pk), cov = max(now * 1.06, old * 0.92);
      float foam = 0.0; vec3 fc = vec3(0.0); body += uShallow * (uWaterSky + uWaterSun * vis.x) * (0.55 * smoothstep(0.05, 0.9, old) * smoothstep(0.3, 2.0, depth));
      if (cov > 0.004) {
        vec4 w1 = texture(uMats, vec3(rotI(xz, 197.0, 61.0) + vec2(uTime * 0.0021, 0.0), ${SF.matgen.LAYER.water}.0)), w2 = texture(uMats, vec3(rotI(xz, 67.0, -31.0) - vec2(0.0, uTime * 0.0013), ${SF.matgen.LAYER.water}.0)), w3 = texture(uMats, vec3(rotI(xz, 811.0, -367.0) + vec2(0.0, uTime * 0.004), ${SF.matgen.LAYER.water}.0));
        float near2 = 1.0 - smoothstep(12.0, 70.0, dist), lace = mix(w1.b * 0.60 + w2.b * 0.40, w2.b * 0.62 + w1.b * 0.24 + w3.b * 0.30 - 0.06, near2), far = smoothstep(260.0, 1100.0, dist);
        float dens = lace + 0.10 + cov - 1.0; foam = max(smoothstep(0.0, mix(0.46, 0.26, clamp(now, 0.0, 1.0)), dens), smoothstep(-0.40, 0.25, dens) * smoothstep(0.12, 0.60, cov) * 0.26) * smoothstep(0.0, 0.10, cov);      // (between the threads lies a thin milky skin)
        foam = mix(foam, clamp(cov * 0.62, 0.0, 1.0), far) * smoothstep(0.0, 0.03, depth); foam = min(foam, 0.95);
        float bub = mix(w1.a, w3.a, near2 * 0.7), lump = w2.b * 0.5 + w1.a * 0.5; vec3 fN = normalize(vec3(-sl.x * 2.0 + (bub - 0.5) * 0.7, 1.0, -sl.y * 2.0 + (lump - 0.5) * 0.7 + (w3.r - 0.4) * 0.3 * near2)); fc = (uSunCol * (max(dot(fN, uSun1Dir), 0.0) * 0.62 + 0.10) * vis.x + uAmbUp + pointLights(wp, N)) * ((0.52 + 0.20 * bub + 0.26 * lump + 0.08 * min(now, 1.0)) * mix(0.76, 1.06, smoothstep(0.0, 0.62, dens)));
      }

      vec3 col = refl + mix(bk.rgb, body, bodyA) * lies1 * (1.0 - Fm) + glit; col = mix(col, fc, foam); col = applyAtmosphereFog(col, wp); col = mix(uBackOn > 0.5 ? bk.rgb : col, col, smoothstep(0.0, 0.07, depth));
      #ifdef DBG
        col = DBG;
      #endif
      gl_FragColor = vec4(min(col, vec3(60.0)), 1.0 + 0.55 * (1.0 - smoothstep(30.0, 260.0, dist)));      // (over 1: sf_taa.js, RESTLESS. A wave is another one a moment later: near by the last pictures count for less)
    }`;

  // the wind tears the crests off: where the map says that it broke a moment ago (R fades at a known rate, so it says how long ago) a puff of spray flies on with the wind, grows and thins out. One for every field of 3.2 units
  // round the eye, drawn on the layer of smoke and fire
  const GN = 144, SPRAY_VS = /* glsl */`
    attribute vec2 aQuad; uniform sampler2D uFoam; uniform highp sampler2DArray uMats; uniform vec2 uSeaE, uWindD; uniform vec4 uAgo; uniform float uSoft; varying vec2 vQ; varying vec4 vS; varying vec3 vP; varying float vZ;
    vec4 mac(vec2 q, float n) { return textureLod(uMats, vec3(q, ${SF.matgen.LAYER.macro}.0), 0.0); }
    void main() {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vQ = aQuad; vS = vec4(0.0); vP = vec3(0.0); vZ = 0.0; if (uSoft < 0.5) return; vec2 c = floor(uSeaE / 3.2) + vec2(float(gl_InstanceID % ${GN}), float(gl_InstanceID / ${GN})) - ${GN / 2}.0, m = mod(c, 640.0); float h = hash12(m + 5.0), h2 = hash12(m + 171.0), h3 = hash12(m + 333.0);
      vec2 xz = (c + vec2(h, h2)) * 3.2, uv = (vec2(-xz.x, xz.y) / 8.0 + 0.5) / 256.0; float r = min(textureLod(uFoam, uv, 0.0).r, 1.0); if (r < 0.12) return; vec4 co = textureLod(uCoast, uv, 0.0), att = seaAtt4(co);
      int k = int(fract(uv.y) * 4.0); float age = -0.55 * log(r) + uAgo[k], st = uBreak.w; if (age > 1.35) return; vec3 w = textureLod(uSea, vec3(band(xz, 0), 1.0), 1.0).xyz * att.x + textureLod(uSea, vec3(band(xz, 1), 4.0), 2.0).xyz * att.y;
      vec3 p = vec3(xz.x + w.x, WATER_Y + w.y + 0.10, xz.y + w.z); p.xz += uWindD * (age * mix(3.0, 11.0, st) * (0.5 + 0.8 * h2)); p.y += age * (0.8 + 1.5 * h) * (1.0 + 0.9 * st) - 0.75 * age * age; float d = distance(p, cameraPosition), size = mix(0.35, 1.4 + 1.7 * st, smoothstep(0.0, 1.1, age)) * (0.6 + 0.8 * h3);
      vec4 v = viewMatrix * vec4(p, 1.0); vec2 wv = (viewMatrix * vec4(uWindD.x, 0.15 * (h - 0.3), uWindD.y, 0.0)).xy; float wl = length(wv); wv = wl > 0.05 ? wv / wl : vec2(1.0, 0.0); v.xy += (wv * aQuad.x * (1.0 + (1.0 + 1.4 * st) * wl) + vec2(-wv.y, wv.x) * aQuad.y * 0.72) * size;      // drawn out along the wind
      vZ = -v.z; vP = p; vS = vec4(h * 17.0, h2 * 23.0, age, smoothstep(0.0, 0.16, age) * smoothstep(1.35, 0.25, age) * mix(0.14, 0.24, st) * uBreak.z * 0.6 * smoothstep(2.0, 9.0, d) * (1.0 - smoothstep(150.0, 215.0, d))); if (vS.w > 0.004) gl_Position = projectionMatrix * v;
    }`;
  const SPRAY_FS = /* glsl */`
    varying vec2 vQ; varying vec4 vS; varying vec3 vP; varying float vZ; uniform highp sampler2DArray uMats; uniform sampler2D uDepth; uniform mat4 uInvProj; uniform vec2 uRes;
    void main() {
      float r = dot(vQ, vQ); if (r > 1.0) discard; vec2 uv = gl_FragCoord.xy * uRes; vec4 q = uInvProj * vec4(uv * 2.0 - 1.0, texture(uDepth, uv).r * 2.0 - 1.0, 1.0); float gone = clamp((-q.z / q.w - vZ) / 0.8, 0.0, 1.0);
      float n = texture(uMats, vec3(vQ * 0.045 + vS.xy, ${SF.matgen.LAYER.macro}.0)).b, m = texture(uMats, vec3(vQ * 0.013 - vS.yx, ${SF.matgen.LAYER.macro}.0)).a, a = smoothstep(0.10, 0.95, (1.0 - r) * 1.15 + (n - 0.5) * 1.5 + (m - 0.5) * 1.1 - 0.25 - vS.z * 0.22) * (1.0 - r) * vS.w * gone; if (a < 0.003) discard;
      vec3 V = normalize(vP - cameraPosition); float c = max(dot(V, uSun1Dir), 0.0); vec3 col = uSunCol * (landSun(vP) * (0.30 + 1.1 * pow(c, 6.0))) + uAmbUp * 0.85; gl_FragColor = vec4(applyAtmosphereFog(col, vP) * a, a);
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
      this.eye = { value: new THREE.Vector2() }; this.uCoast = { value: null }; this.uPond = { value: null }; this.uA = { value: null }; this.uB = { value: null }; this.uDA = { value: null }; this.uDB = { value: null }; this.uSea = { value: null }; this.uRip = { value: 1 }; this.uFoam = { value: null }; this.uAgo = { value: new THREE.Vector4() }; this.uWay = { value: new THREE.Vector2(4, 3) }; this.uBreak = { value: new THREE.Vector4(0.5, 0.2, 1, 0) }; this.uBack = { value: null }; this.uBackOn = { value: 0 }; this.uBackK = { value: new THREE.Vector4(1, 1, 1, 0) }; this.stale = true; this.seen = null; }
    get r() { return SF.gfx.renderer; }
    pass(m, rt, layer) { if (!this.scene) { this.scene = new THREE.Scene(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); } this.quad.material = m; this.r.setRenderTarget(rt, layer || 0); this.r.render(this.scene, this.cam); }
    mat(fs, u, defs) { return new THREE.ShaderMaterial({ vertexShader: FSV, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending, defines: defs || {} }); }
    // sizes and materials of a quality
    build(tier) {
      for (const k of ['rA', 'rB', 'p0', 'p1', 'coast', 'ocean', 'back', 'mirror', 'foam', 'quarter']) if (this[k]) { this[k].dispose(); this[k] = null; } this.tier = tier; if (!tier) return; const T = SF.gfx.tex, F = SF.gfx.fields, K = SF.GLSL_K + SF.GLSL_SURF + LIB, H = 'precision highp int;\n';
      this.mA = null; if (tier > 1) { this.ocean = new Ocean(this); this.uSea.value = this.ocean.out.texture; this.mPack = this.mat(PACK_FS, { uT: { value: null }, uD: { value: null }, uInv: { value: new THREE.Matrix4() }, uOver: { value: 0 } }); this.look = null;
        const two = (h, o) => new THREE.WebGLRenderTarget(WN, h, Object.assign({ format: THREE.RGFormat, type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }, o)); this.foam = two(WN, { minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 }); this.quarter = two(WN / 4); this.uFoam.value = this.foam.texture; this.part = -1;
        this.mFoam = this.mat(H + 'uniform float uNone;\n' + SF.GLSL_K + SF.GLSL_SURF + LIB2 + FOAM_FS, { uT: this.uFoam, uPosts: { value: null }, uMacro: { value: T.macro }, uAt: { value: 0 }, uDt: { value: 0 }, uTime: { value: 0 }, uWindD: this.windD, uWay: this.uWay, uCoast: this.uCoast, uSeaK: this.K, uSea: this.uSea, uBreak: this.uBreak }); } else {
        const n = this.nw = 30, sz = this.sz = 256, wave = () => { const rt = new THREE.WebGLMultipleRenderTargets(sz, sz, 2, { depthBuffer: false }); rt.texture.forEach((t) => { t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; }); rt.texture[0].anisotropy = 4; return rt; };
        this.rA = wave(); this.rB = wave(); this.uA.value = this.rA.texture[0]; this.uDA.value = this.rA.texture[1]; this.uB.value = this.rB.texture[0]; this.uDB.value = this.rB.texture[1];
        const W = () => ({ uW: { value: Array.from({ length: n }, () => new THREE.Vector4()) }, uChop: { value: 1.15 }, uFoamAt: { value: 0.60 } }); this.mA = this.mat(WAVES_FS(n, PA), W()); this.mB = this.mat(WAVES_FS(n, PB), W());
      }
      const half = { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping };
      this.coast = new THREE.WebGLRenderTarget(CS, CS, half); this.uCoast.value = this.coast.texture;
      const shore = { value: F.shore.texture }, macro = { value: T.macro }; this.mSeed = this.mat(H + K + SEED_FS, { uShoreTex: shore, uMacro: macro, uT: { value: null }, uStep: { value: 0 }, uCoast: { value: null }, uSeaK: this.K }); this.mCoast = this.mat(H + '#define WATER_Y (' + SF.WATER_Y.toFixed(3) + ')\n' + SF.GLSL_CELL + SF.GLSL_SEABED + COAST_FS, { uShoreTex: shore, uCellTex: { value: F.cellTex }, uT: { value: null }, uWind: this.windD });
      const pn = this.pn = tier > 1 ? 1024 : 512; this.dx = 256 / pn; this.p0 = new THREE.WebGLRenderTarget(pn, pn, half); this.p1 = new THREE.WebGLRenderTarget(pn, pn, half); this.fresh = true;
      this.mPond = this.mat(H + 'uniform sampler2D uMacro;\n' + K + POND_FS(pn), { uT: { value: null }, uPosts: { value: null }, uCoast: this.uCoast, uSeaK: this.K, uShoreTex: shore, uMacro: macro, uAt: { value: new THREE.Vector2() }, uWas: { value: new THREE.Vector2(1e9, 1e9) }, uDx: { value: this.dx }, uDt: { value: 1 / 60 }, uC: { value: 0 }, uKeep: { value: 1 }, uTime: { value: 0 }, uShip: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uDropP: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uWindD: this.windD });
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
    setWorld(world, look) { this.world = world; const S = SEAS[look.graphics] || SEAS.EARTH; this.K.value.set(S[0], S[2], 0, 0); this.wind = S[1]; this.windD.value.set(Math.cos(S[1]), Math.sin(S[1])); this.stale = true; this.fresh = true; this.part = -1; if (this.tier > 0) this.waves(); }
    waves() { if (!this.mA || this.wind === undefined) return; const n = this.nw, a = this.wind; this.TA = trains(PA, n, ...SF.SEA_BANDS[0], a, 11); this.TB = trains(PB, n, ...SF.SEA_BANDS[1], a, 12); for (const [m, L] of [[this.mA, this.TA], [this.mB, this.TB]]) L.forEach((w, i) => m.uniforms.uW.value[i].set(w.x, w.z, w.s, w.p)); }
    // something fell into the water: size as SF.FX has it (1 = a big shell)
    drop(x, z, size) { if (this.tier > 0 && this.drops.length < 24) this.drops.push([x, z, Math.min(6, 0.9 + 1.9 * size), Math.min(0.75, 0.16 + 0.34 * size)]); }

    // the surface: rings of n x n steps round the camera
    grid(tier) { const g = new THREE.BufferGeometry(), N = tier > 1 ? SF.nearGrid(0.25, 7, 256) : SF.nearGrid(1, 6, 64); g.setAttribute('aGrid', new THREE.BufferAttribute(N.pos, 3)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N.pos.length), 3)); g.setIndex(new THREE.BufferAttribute(N.idx, 1)); g.userData = N; return g; }
    // sizes, passes and surface of a quality: before the first picture, so that their shaders are known early (gfx.handOver)
    ready(water) { const q = SF.gfx.quality.water; if (this.tier !== q) this.build(q); this.dress(water, q); return q; }
    // the water mesh of sf_terrain.js gets the surface of its quality; LOW: the plane it was made with
    dress(water, tier) {
      if (water.userData.tier === tier) return; if (!water.userData.flat) water.userData.flat = { g: water.geometry, m: water.material, y: water.position.clone() }; const F = water.userData.flat; water.userData.tier = tier;
      if (!tier) { water.geometry = F.g; water.material = F.m; water.position.copy(F.y); water.updateMatrixWorld(); return; } const T = SF.gfx.tex, L = SF.gfx.look, v = (a) => ({ value: new THREE.Vector3().fromArray(a) }), g = this.grids = this.grids || {}; water.geometry = g[tier] || (g[tier] = this.grid(tier)); const N = water.geometry.userData, old = F.m.uniforms;
      // (the surfaces of the other qualities wait here for a way back. gfx.handOver must not find them: it would hand them to the browser with the define of THIS quality, and ULTRA's surface
      // asks the light for things HIGH does not have. Then "the card refused a shader of HIGH" and the game went down to LOW: after every change from a fully built ULTRA to HIGH, found on
      // 2026-12-31. So the list is not one of the things a walk through this object sees)
      if (!this.mats) Object.defineProperty(this, 'mats', { value: {}, enumerable: false }); const mats = this.mats; let m = mats[tier]; if (!m) {
        const own = { uCoast: this.uCoast, uSeaK: this.K, uSeaE: this.eye, uSeaN: { value: new THREE.Vector2(N.half, N.top) }, uPond: this.uPond, uPondK: this.pondK, uMats: { value: T.mats }, uWindD: this.windD, uRefl: { value: null }, uReflOn: { value: 0 }, uReflMat: { value: new THREE.Matrix4() }, uDeep: v(L.water), uShallow: v(L.shallow), uWake: old.uWake, uWakeN: old.uWakeN, uDrops: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 0, 0)) } };      // (a bare Vector4 has w = 1: a splash in every picture at map cell 0, 0, a white disc on the sea for ever)
        const G = 'uniform float uTime;\n' + SF.GLSL_K + SF.GLSL_SURF, C = SF.gfx.GLSL_COMMON + SF.GLSL_K + SF.GLSL_SURF, over = { depthWrite: false, side: THREE.DoubleSide, transparent: true };
        if (tier > 1) m = new THREE.ShaderMaterial(Object.assign(over, { blending: THREE.NoBlending, vertexShader: 'precision highp int;\n' + G + LIB2 + MESH2_VS, fragmentShader: 'precision highp int;\n' + C + LIB2 + SURF2_FS, uniforms: SF.gfx.sharedUniforms(Object.assign(own, { uSea: this.uSea, uRip: this.uRip, uFoam: this.uFoam, uWay: this.uWay, uBreak: this.uBreak, uBack: this.uBack, uBackOn: this.uBackOn, uBackK: this.uBackK })) }));
        else m = new THREE.ShaderMaterial(Object.assign(over, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, defines: { LA: Math.log2(PA / this.sz).toFixed(3), LB: Math.log2(PB / this.sz).toFixed(3) }, vertexShader: G + LIB + MESH_VS, fragmentShader: C + LIB + SURF1_FS, uniforms: SF.gfx.sharedUniforms(Object.assign(own, { uDispA: this.uDA, uDispB: this.uDB, uSeaA: this.uA, uSeaB: this.uB, uWaves: { value: T.waves } })) }));
        mats[tier] = m;
      }
      if (this.pane) this.pane.visible = tier > 1; else if (tier > 1) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); const p = this.pane = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, vertexShader: 'void main() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }', fragmentShader: 'void main() { discard; }' })); p.frustumCulled = false; p.renderOrder = 0.9; p.onBeforeRender = (r, sc, cam) => this.behind(r, cam); }
      if (this.pane && this.pane.parent !== water) water.add(this.pane);
      if (this.spray) this.spray.visible = tier > 1; else if (tier > 1) {
        const G = new THREE.InstancedBufferGeometry(), X = SF.gfx; G.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3)); G.setAttribute('aQuad', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1], 2)); G.instanceCount = GN * GN;
        const M = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: 'precision highp int;\n' + SF.GLSL_K + LIB2 + SPRAY_VS, fragmentShader: X.GLSL_COMMON + SPRAY_FS, uniforms: X.sharedUniforms({ uCoast: this.uCoast, uSeaK: this.K, uSea: this.uSea, uBreak: this.uBreak, uFoam: this.uFoam, uMats: { value: T.mats }, uSeaE: this.eye, uWindD: this.windD, uAgo: this.uAgo, uDepth: X.fxDepth, uInvProj: X.fxInvProj, uRes: X.fxRes, uSoft: X.fxSoft }) });
        const Y = this.spray = new THREE.Mesh(G, M); Y.frustumCulled = false; Y.renderOrder = 2; X.fxScene.add(Y);
      }
      m.uniforms.uDeep.value.fromArray(L.water); m.uniforms.uShallow.value.fromArray(L.shallow); water.material = m; water.frustumCulled = false; water.position.set(0, 0, 0); water.updateMatrixWorld();
    }

    // ULTRA: the sea belongs to the wind of the sky over it: a storm has its own
    blow(look) {
      const S = SEAS2[look.sky] || (/^Warrior/.test(look.sky) ? SEAS2.Warrior : SEAS2.Earth), w = (look.air && look.air.wind) || [2.4, -1], st = Math.max(0, Math.min(1, (Math.hypot(w[0], w[1]) - 2.7) / 7)), O = this.ocean, a = Math.atan2(S.way[1], S.way[0]); this.look = look; this.uWay.value.set(S.way[0], S.way[1]); const br = Math.min(3, S.foam * (1 + 1.4 * st)); this.uBreak.value.set(0.78 + 0.05 * br, 0.22, br, st); O.wind.value.set(S.wind + 3.2 * st, 0.84, Math.cos(a), Math.sin(a)); O.swell.value.set(S.swell[0] + 30 * st, S.swell[1] * (1 + 0.7 * st), Math.cos(a + S.swell[2]), Math.sin(a + S.swell[2])); O.high.value.fromArray(S.high).lerp(new THREE.Vector3(1.0, 1.25, 1.2), st); this.uRip.value = S.rip + (1.15 - S.rip) * st; O.chop.value = S.chop + 0.1 * st; O.fresh = true; this.part = -1;
    }
    // ULTRA, in the middle of the scene's picture, right before the water is drawn (an empty mesh in front of it says when): everything solid is there by now. It is resolved, and kept with its distance in A: the water
    // shows it bent and coloured. The mirror's picture gets its distances the same way
    behind(r, camera) {
      const rt = r.getRenderTarget(), G = SF.gfx, P = rt && r.properties.get(rt), gl = r.getContext(), st = r.state, u = this.mPack && this.mPack.uniforms, m = this.mats && this.mats[2]; this.uBackOn.value = 0; if (!u || !m) return;
      const half = { type: THREE.HalfFloatType, depthBuffer: false }, fit = (k, w, h, o) => { if (this[k] && (this[k].width !== w || this[k].height !== h)) { this[k].dispose(); this[k] = null; } return this[k] || (this[k] = new THREE.WebGLRenderTarget(w, h, Object.assign({}, half, o))); };
      const R = G.reflection; if (R.on && R.rt.depthTexture && m.uniforms.uReflOn.value) { const t = fit('mirror', R.rt.width, R.rt.height, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); u.uT.value = R.rt.texture; u.uD.value = R.rt.depthTexture; u.uInv.value.copy(R.cam.projectionMatrixInverse); u.uOver.value = 1; this.pass(this.mPack, t); u.uOver.value = 0; m.uniforms.uRefl.value = t.texture; } else m.uniforms.uReflOn.value = 0;
      if (rt && rt.depthTexture && P.__webglMultisampledFramebuffer && camera.isPerspectiveCamera) {
        st.bindFramebuffer(gl.READ_FRAMEBUFFER, P.__webglMultisampledFramebuffer); st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, P.__webglFramebuffer); gl.blitFramebuffer(0, 0, rt.width, rt.height, 0, 0, rt.width, rt.height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); st.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        const t = fit('back', rt.width, rt.height); u.uT.value = rt.texture; u.uD.value = rt.depthTexture; u.uInv.value.copy(camera.projectionMatrixInverse); this.pass(this.mPack, t); this.uBack.value = t.texture; this.uBackOn.value = 1;
      }
      this.uBackK.value.set(1 / (rt ? rt.width : 1), 1 / (rt ? rt.height : 1), 0.5 * camera.projectionMatrix.elements[5] * (rt ? rt.height : 1), rt ? rt.height : 1); r.setRenderTarget(rt);
    }
    // before every picture; dt in seconds (0: paused), p: where the camera is, ship: { x, y, z, on }
    frame(water, camera, dt, ship) {
      const F = SF.gfx.fields, q = this.ready(water);
      if (this.spray) this.spray.visible = q > 1 && F.hasSea && !(SF.app && SF.app.world && SF.app.world.space); if (!q || !F.hasSea) { if (q) water.geometry.setDrawRange(0, 0); return; } water.geometry.setDrawRange(0, Infinity); this.due = true; if (q > 1) { const rt = SF.gfx.reflection.rt; if (!this.wide) { const R = SF.gfx.reflection, was = R.render; this.wide = true; R.render = function (r, sc, fx, cam, wide) { return was.call(this, r, sc, fx, cam, SF.gfx.quality.water > 1 ? 1.16 : wide); }; } if (rt && !rt.depthTexture) {      // (the mirror shows a sixth more than the picture: rays that a wave throws over its edge)
        const d = rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height); d.format = THREE.DepthFormat; d.type = THREE.UnsignedIntType; d.minFilter = d.magFilter = THREE.NearestFilter; rt.texture.generateMipmaps = false; rt.texture.minFilter = THREE.LinearFilter; rt.dispose(); } if (this.look !== SF.gfx.look && SF.gfx.look) this.blow(SF.gfx.look); } this.dt = dt; const c = camera.position; this.eye.value.set(c.x, c.z);
      const D = water.material.uniforms.uDrops.value; for (const d of D) if (d.w > 0 && d.z < 0.05 && !this.drops.some((e) => Math.hypot(e[0] - d.x, e[1] - d.y) < 3)) this.drop(d.x, d.y, d.w * 0.3); this.lastShip = this.nowShip; this.nowShip = ship;
    }
    // ULTRA: the waves of this moment and what they leave white. part -1: a new map or another wind; then the sea has been at it for a while already
    white(t) {
      const O = this.ocean, m = this.mFoam.uniforms, r = this.r, gl = r.getContext(), st = r.state, H = WN / 4, tex = () => r.properties.get(this.foam.texture).__webglTexture, one = (k, dt, now) => { m.uAt.value = k * H; m.uDt.value = dt; m.uTime.value = now; this.pass(this.mFoam, this.quarter); st.activeTexture(gl.TEXTURE0); st.bindTexture(gl.TEXTURE_2D, tex()); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, k * H, 0, 0, WN, H); st.unbindTexture(); }, small = () => { st.bindTexture(gl.TEXTURE_2D, tex()); gl.generateMipmap(gl.TEXTURE_2D); st.unbindTexture(); };
      m.uPosts.value = this.postTex; if (this.part < 0) { this.part = 0; const c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.setRenderTarget(this.foam); r.setClearColor(0, 0); r.clear(true, false, false); r.setClearColor(c, a); for (let i = 14; i > 0; i--) { O.run(t - i * 0.25); for (let k = 0; k < 4; k++) one(k, 0.25, t - i * 0.25); } this.whiteT = [t, t, t, t]; small(); }
      O.run(t); const k = this.part = (this.part + 1) & 3, dt = Math.min(0.2, Math.max(0, t - this.whiteT[k])); this.whiteT[k] = t; if (dt > 0) one(k, dt, t); if (k === 3) small(); this.uAgo.value.fromArray(this.whiteT.map((x) => Math.max(0, t - x)));
    }
    // the passes, after the fields of sf_fields.js are up to date
    render() {
      if (!this.tier || !(this.rA || this.ocean) || !this.coast || !this.p0) { this.due = false; return; }      // (another quality took the sea away since the last picture asked for it: found by tools/monkey.js)
      if (!this.due) return; this.due = false; if (!SF.gfx.sight.on && !this.stale && !this.fresh && (SF.gfx.turn & 7)) return;      // (no water in the picture: the waves nearly rest)
      const r = this.r, prev = r.getRenderTarget(), t = SF.gfx.U.uTime.value;
      if (this.stale) { this.stale = false; this.mPond.uniforms.uPosts.value = this.posts(); const full = { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, u = this.mSeed.uniforms; let a = new THREE.WebGLRenderTarget(CS, CS, full), b = new THREE.WebGLRenderTarget(CS, CS, full); u.uStep.value = 0; u.uT.value = null; this.pass(this.mSeed, a); for (let s = CS / 2; s >= 1; s /= 2) { u.uT.value = a.texture; u.uStep.value = s; this.pass(this.mSeed, b); const x = a; a = b; b = x; } this.mCoast.uniforms.uT.value = a.texture; this.pass(this.mCoast, this.coast); a.dispose(); b.dispose(); }      // (the two pictures of the search: 32 MB nobody needs again on this map)
      if (this.ocean) this.white(t); else for (const [m, L, rt] of [[this.mA, this.TA, this.rA], [this.mB, this.TB, this.rB]]) { L.forEach((w, i) => { m.uniforms.uW.value[i].w = (w.p - w.w * t) % TAU; }); this.pass(m, rt); }
      // the pond in steps of a sixtieth; of a thirtieth on HIGH when the pictures come slowly (a weak card did four steps for every picture). The ship is in the first one only: its way since the last picture counts once
      const u = this.mPond.uniforms, dx = this.dx, e = this.eye.value; this.acc = Math.min(this.acc + Math.min(this.dt || 0, 0.1), 0.067); let n = 0; const at = [Math.floor(e.x / dx), Math.floor(e.y / dx)]; u.uTime.value = t;
      const A = this.lastShip, B = this.nowShip, on = A && B && A.on && B.on; while (this.acc >= 1 / 60 || this.fresh) {
        const h = dx > 0.4 && this.acc >= 1 / 30 ? 1 / 30 : 1 / 60, go = on && !n; this.acc -= h; u.uDt.value = h; u.uC.value = Math.min(0.5, 2 * Math.pow(6.3 * h / dx, 2)); u.uKeep.value = h / (this.step || h); this.step = h; if (this.fresh) { this.fresh = false; this.acc = Math.max(0, this.acc); u.uWas.value.set(1e9, 1e9); } else u.uWas.value.set(this.at[0], this.at[1]); u.uAt.value.set(at[0], at[1]); this.at = at; u.uShip.value[0].set(go ? A.x : 0, go ? A.z : 0, 0, 0); u.uShip.value[1].set(go ? B.x : 0, go ? B.z : 0, 0, go ? B.on : 0); const d = this.drops.splice(0, 8); u.uDropP.value.forEach((v, i) => (d[i] ? v.set(...d[i]) : v.set(0, 0, 1, 0)));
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
