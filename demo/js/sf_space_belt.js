// sf_space_belt.js — what hangs between the rocks of a field: dust with a volume, in lanes and clumps, and the rubble that drifts with it.
// invented, all of it (the original's space is a black picture). Nothing here can be hit, and the simulation knows nothing of it.
//
//   SF.beltMap(row, rocks) -> { data: Uint8Array(256 * 256 * 4), mean }       the map of a belt; it repeats with the world. R how much dust lies there, G how far its middle
//                             hangs down or up, B how thick it is, A how much rubble. From the lanes of the row (SF.SPACE_SKY, belt) and from where the rocks stand close
//   SF.SpaceBelt(scene, row, rocks)       the dust: a small picture marched through the map in the place of a planet's clouds (gfx.air.other), laid over the scene by its
//                             depth, so nothing else in space needs a haze of its own. The rubble: stones far smaller than a rock, in swarms; they give way to a ship
(function (root) {
  'use strict';
  const SF = root.SF, N = 256, SPAN = 256 * SF.CELL, TAU = Math.PI * 2;
  const dice = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const step = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, frac = (x) => x - Math.floor(x);

  // ---- the row of a belt ----------------------------------------------------------------------------------------------------------
  //   way      [a, b, c, d], a d - b c = 1: a x + b y counts across the lanes, c x + d y along them (whole numbers: so they close round the world)
  //   lanes    how many lanes a turn, sharp: how much they differ, bend: how far they swing, thread: how much of it is drawn out into threads, clump: how much more lies
  //            where the rocks stand close       base: what lies everywhere      mid: how far it hangs up and down (units), rough: how torn (0..1), far: how far it goes (units)
  //   isle     0 .. 1: how much it is gathered in islands with nothing between     swirl    [[x, z, how wide, turns]..] (parts of the world, 0 .. 1): the lanes are wound round these places
  //   plume    how much rises out of it like smoke       high     how much more of it one sees from far above       shade: how dark its underside is       stones: how much rubble (1: as always)
  const BELT = { way: [2, 1, 1, 1], lanes: 5, sharp: 1.0, bend: 0.07, thread: 0.55, clump: 0.55, base: 0.32, mid: 40, rough: 0.85, far: 1150, high: 2, shade: 4, plume: 0.8, isle: 0, swirl: null, stones: 1 };
  SF.beltRow = (row) => Object.assign({}, BELT, row.belt);

  SF.beltMap = function (row, rocks) {
    const B = SF.beltRow(row), W = B.way, R = dice(Math.round(row.gas.seed * 311) + 5), T = new Float32Array(2048); for (let i = 0; i < 1024; i++) { const a = R() * TAU; T[i * 2] = Math.cos(a); T[i * 2 + 1] = Math.sin(a); }
    // waves that repeat after one turn of u and of v: nu, nv of them, about -1 .. 1
    const wave = (u, v, nu, nv, s) => {
      u *= nu; v *= nv; const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, p = f * f * f * (f * (f * 6 - 15) + 10), q = g * g * g * (g * (g * 6 - 15) + 10), i0 = ((i % nu) + nu) % nu, i1 = (i0 + 1) % nu, j0 = ((j % nv) + nv) % nv, j1 = (j0 + 1) % nv;
      const at = (a, b, x, y) => { const h = ((a * 73 + b * 179 + s * 57 + ((a * b) << 3)) & 1023) * 2; return T[h] * x + T[h + 1] * y; }, a = at(i0, j0, f, g), b = at(i1, j0, f - 1, g), c = at(i0, j1, f, g - 1), d = at(i1, j1, f - 1, g - 1); return (a + (b - a) * p + (c - a) * q + (a - b - c + d) * p * q) * 1.55;
    };
    // how close the rocks stand, and how high: spread over some 45 units
    const K = new Float32Array(N * N), H = new Float32Array(N * N), n = rocks ? rocks.n : 0; for (let i = 0; i < n; i++) { const k = (Math.floor(frac(rocks.z[i] / SPAN) * N) % N) * N + Math.floor(frac(rocks.x[i] / SPAN) * N) % N; K[k]++; H[k] += rocks.y[i]; }
    const blur = (A) => { const r = 5, t = new Float32Array(N * N); for (let turn = 0; turn < 3; turn++) for (const [sa, sb] of [[1, N], [N, 1]]) { for (let l = 0; l < N; l++) { let s = 0; for (let k = -r; k <= r; k++) s += A[l * sb + ((k + N) % N) * sa]; for (let k = 0; k < N; k++) { t[l * sb + k * sa] = s / (2 * r + 1); s += A[l * sb + ((k + r + 1) % N) * sa] - A[l * sb + ((k - r + N) % N) * sa]; } } A.set(t); } }; blur(K); blur(H);
    const even = n / (N * N) || 1, data = new Uint8Array(N * N * 4), byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255))); let sum = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let x = (i + 0.5) / N, y = (j + 0.5) / N; const q = j * N + i, close = n ? K[q] / even - 1 : 0;
      for (const w of B.swirl || []) { const a = x - w[0] - Math.round(x - w[0]), b = y - w[1] - Math.round(y - w[1]), r = Math.hypot(a, b) / w[2]; if (r >= 1) continue; const t = w[3] * TAU * (1 - r) * (1 - r), c = Math.cos(t), e = Math.sin(t); x += a * c - b * e - a; y += a * e + b * c - b; }
      const u = W[0] * x + W[1] * y + B.bend * wave(x, y, 3, 3, 1) + B.bend * 0.35 * wave(x, y, 9, 9, 11), v = W[2] * x + W[3] * y + B.bend * wave(x, y, 3, 3, 2), m = B.lanes;
      const broad = wave(u, v, m, 2, 3) + 0.6 * wave(u, v, m * 2, 3, 4), thread = 1 - 1.5 * Math.abs(wave(u, v, m * 3, 5, 5) + 0.55 * wave(u, v, m * 7, 11, 6)), fine = wave(x, y, 28, 28, 7);
      const plume = B.plume * step(0.10, 0.62, wave(x, y, 5, 5, 12) + 0.25 * wave(x, y, 13, 13, 13)); let d = B.base + B.sharp * 0.52 * broad + B.thread * (thread - 0.52) * 0.80 + B.clump * close * 0.55 + 0.30 * plume + 0.06 * fine; if (B.isle) d *= 1 + B.isle * (1.9 * step(0.34, 0.80, 0.42 + 0.62 * wave(x, y, 6, 6, 14) + 0.28 * wave(x, y, 15, 15, 15) + 0.22 * close) - 1); d = step(0.05, 1, d); sum += d;
      const high = n && K[q] > 0.05 * even ? (H[q] / K[q] - row.dust.y) / B.mid : 0, mid = 0.6 * Math.max(-1, Math.min(1, high)) + 0.55 * wave(x, y, 5, 5, 8) + 0.25 * wave(x, y, 11, 11, 9), thick = 0.20 + 0.16 * wave(x, y, 6, 6, 10) + 0.80 * plume + 0.12 * (d - 0.4), stones = step(0.30, 0.95, d * 0.62 + 0.28 * thread + 0.42 * close);
      data[q * 4] = byte(d); data[q * 4 + 1] = byte(mid * 0.5 + 0.5); data[q * 4 + 2] = byte(thick); data[q * 4 + 3] = byte(stones);
    }
    return { data, mean: sum / (N * N) };
  };
  // that map at a place (scene units): [dust, middle -1..1, thick, stones]
  SF.beltAt = (map, x, z) => { const i = Math.floor(frac(x / SPAN) * N) % N, j = Math.floor(frac(z / SPAN) * N) % N, q = (j * N + i) * 4, d = map.data; return [d[q] / 255, d[q + 1] / 127.5 - 1, d[q + 2] / 255, d[q + 3] / 255]; };

  // ---- the dust ----------------------------------------------------------------------------------------------------------------------
  // One ray for every small dot of the picture, from the eye to what the scene has there. The layer is as thick as exp(-y²), its middle swings, and noise
  // tears it; it thins out with the distance, so it has no end one could see. The sun shines through it: brightest against the light, dark in the shadow of
  // the rocks (from HIGH on) and on the side of a clump that looks away. Light and way out as sf_air.js wants them: its passes smooth and lay it over
  const DUST_FS = /* glsl */`
    layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oD; uniform highp sampler2D uDepth; uniform mat4 uInvProj, uCamWorld; uniform vec3 uCamP, uScale;
    uniform sampler2D uBelt; uniform highp sampler3D uNoise3;
    uniform vec4 uBeltK, uBeltL;      // K: how much light a unit takes, height of the middle, how thick, how far the middle swings      L: how torn, how far it goes, how dark its underside, 1 = on
    #if SF_TIER > 1
    const int STEPS = 88;
    #elif SF_TIER > 0
    const int STEPS = 24;
    #else
    const int STEPS = 13;
    #endif
    float shaft(vec3 p) {      // is this place in the shadow of a rock? one look into the shadow maps (ULTRA: also into the sharp one round the ship)
      float v = 1.0;
    #if SF_TIER > 0
      if (uShadowsEnabled > 0) {
        vec3 a = (uShadowVP1 * vec4(p, 1.0)).xyz * 0.5 + 0.5; vec4 R = uShadowR1; vec2 e = abs(a.xy - 0.5); float m = max(e.x, e.y);
      #if SF_TIER > 1
        vec3 q = (uShadowVP0 * vec4(p, 1.0)).xyz * 0.5 + 0.5; e = abs(q.xy - 0.5); float n = max(e.x, e.y); if (uShadowTexel.w > 0.5 && n < 0.47) { a = q; R = uShadowR0; m = 0.0; }
        if (m >= 0.49) { a = (uShadowVP2 * vec4(p, 1.0)).xyz * 0.5 + 0.5; R = uShadowR2; e = abs(a.xy - 0.5); m = max(e.x, e.y); }
      #endif
        if (m < 0.49 && a.z < 0.999) v = mix(textureLod(uShadowMap, vec3(R.xy + a.xy * R.zw, a.z), 0.0), 1.0, smoothstep(0.40, 0.49, m));
      }
    #endif
      return v;
    }
    float dustAt(vec3 p) { vec4 w = textureLod(uBelt, p.xz / ${SPAN.toFixed(1)}, 1.0); float y = (p.y - uBeltK.y - (w.g * 2.0 - 1.0) * uBeltK.w) / (uBeltK.z * (0.35 + 2.3 * w.b)); return w.r * exp(-y * y); }
    void main() {
      ivec2 lim = textureSize(uDepth, 0) - 1, c = min(ivec2((floor(gl_FragCoord.xy) + 0.5) * uScale.xy), lim); float z = texelFetch(uDepth, c, 0).r; vec2 ndc = (vec2(c) + 0.5) / vec2(lim + 1) * 2.0 - 1.0;
      vec4 q = uInvProj * vec4(ndc, z * 2.0 - 1.0, 1.0), f = uInvProj * vec4(ndc, 1.0, 1.0); vec3 rd = mat3(uCamWorld) * normalize(f.xyz / f.w), ro = uCamP; float l = z > 0.99999 ? 4000.0 : length(q.xyz / q.w);
      float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uScale.z, vec2(0.06711056, 0.00583715))));
      float W = uBeltK.z * 4.2 + uBeltK.w, iy = 1.0 / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y), a = (uBeltK.y - W - ro.y) * iy, b = (uBeltK.y + W - ro.y) * iy, t0 = max(min(a, b), 0.0), t1 = min(min(max(a, b), l), uBeltL.y * 1.9), T = 1.0, sum = 0.0, seen = 0.0; vec3 C = vec3(0.0);
      if (t1 > t0) {
        float cs = dot(rd, uSun1Dir), m = max(cs, 0.0), up = uSun1Dir.y < 0.0 ? -1.0 : 1.0, low = max(abs(uSun1Dir.y), 0.14), inside = 1.0 - clamp(t0 / 160.0, 0.0, 1.0), was = 0.0, L = t1 - t0;
      #if SF_TIER > 1
        vec3 sun = uSlabSun * (0.20 + 0.06 * cs * cs + 0.34 * m * m + 1.7 * pow(m, 7.0) + 3.0 * pow(m, 40.0));
      #else
        vec3 sun = uSlabSun * (0.19 + 0.06 * cs * cs + 0.30 * m * m + 1.0 * pow(m, 9.0) + 2.3 * pow(m, 80.0));      // (bright against the light, dark with the sun behind one: there the rocks stand out, not the dust)
      #endif
        vec3 behind = textureLod(uSkyTex, vec2((fract(atan(rd.z, rd.x) / 6.2831853 + 0.5) * 255.0 + 1536.5) / 2048.0, ((rd.y * 0.5 + 0.5) * 63.0 + 0.5) / 320.0), 0.0).rgb, amb = uSlabCol + behind * 0.5;
        for (int i = 0; i < STEPS; i++) {
          float u = (float(i) + 1.0) / float(STEPS), e = L * mix(u, pow(u, 2.3), inside), dt = e - was, t = t0 + was + dt * n; was = e; vec3 p = ro + rd * t;
          vec4 w = textureLod(uBelt, p.xz / ${SPAN.toFixed(1)}, max(log2(dt / 10.0), 0.0)); float thick = uBeltK.z * (0.35 + 2.3 * w.b), y = (p.y - uBeltK.y - (w.g * 2.0 - 1.0) * uBeltK.w) / thick, d = w.r * exp(-y * y);
          if (d > 0.004 && T > 0.012) {
            float far = t / uBeltL.y, fine = 1.0 - smoothstep(500.0, 1100.0, t);
            if (fine > 0.0) { vec3 s = p * vec3(${(16 / SPAN).toFixed(8)}, 0.0125, ${(16 / SPAN).toFixed(8)}); vec4 h = textureLod(uNoise3, s, dt * 0.02); float g = h.g * 0.55 + h.r * 0.45;
        #if SF_TIER > 0
              vec4 h2 = textureLod(uNoise3, s * 3.0 + h.g * 0.35, dt * 0.05); g = g * 0.66 + (h2.b * 0.6 + h2.g * 0.4) * 0.34;
        #endif
        #if SF_TIER > 1
              // close by it is torn into threads: folds of a third and a fourth size, drawn along by the ones before
              if (t < 620.0) { vec4 h3 = textureLod(uNoise3, s * 8.0 + h2.gbr * 0.30, dt * 0.10); float w3 = smoothstep(620.0, 260.0, t); g += (0.55 - abs(h3.g * 2.0 - 1.0) * 1.1 + (h3.b - 0.5) * 0.5) * 0.17 * w3; if (t < 190.0) { vec4 h4 = textureLod(uNoise3, s * 23.0 + h3.gbr * 0.24, dt * 0.25); g += (0.5 - abs(h4.g * 2.0 - 1.0)) * 0.13 * smoothstep(190.0, 70.0, t); } }
        #endif
              d *= mix(1.0, smoothstep(0.26, 0.64, g + (d - 0.4) * 0.25) * 1.75, uBeltL.x * fine); }
        #if SF_TIER > 1
            d *= exp(-far * far) * (0.42 * smoothstep(1.0, 26.0, t) + 0.58 * smoothstep(20.0, 150.0, t));      // (here one flies through it)
        #else
            d *= exp(-far * far) * smoothstep(0.0, 130.0, t);
        #endif
            float od = w.r * uBeltK.x * uBeltL.z * thick * (1.0 - tanh(y * up * 1.2)) / low, k = 1.0 - exp(-d * uBeltK.x * dt), lit = exp(-od);
            C += (sun * lit * shaft(p) + amb * (0.55 + 0.45 * lit)) * (T * k); sum += t * T * k; seen += T * k; T *= 1.0 - k;
          }
        }
      }
    #if SF_TIER > 0
      // what burns in the dust lights it: blasts, engines, bolts, the twelve strongest, each along its piece of the way
      if (t1 > t0) for (int i = 0; i < 12; i++) {
        if (i >= uLightCount) break; vec3 at = uLightsPosRad[i].xyz, to = at - ro; float r = uLightsPosRad[i].w * 1.5, tc = dot(to, rd), h2 = dot(to, to) - tc * tc; if (h2 >= r * r) continue;
        float e = sqrt(r * r - h2), a0 = max(tc - e, t0), b0 = min(tc + e, t1), g = 0.0, ds = (b0 - a0) / 5.0, far = tc / uBeltL.y; if (ds <= 0.0) continue;
        for (int j = 0; j < 5; j++) { float t = a0 + (float(j) + n) * ds; vec3 p = ro + rd * t, v = p - at; g += dustAt(p) * lampFall(min(dot(v, v) / (r * r), 1.0)) * smoothstep(0.0, 40.0, t); }
        C += uLightsColor[i].rgb * uLightsColor[i].a * (g * ds * uBeltK.x * 0.30 * exp(-far * far) * mix(1.0, T, clamp((tc - t0) / max(t1 - t0, 1.0), 0.0, 1.0)));
      }
    #endif
      oC = vec4(C, T); oD = vec4(seen > 0.002 ? sum / seen : min(l, 1900.0), min(l, 2000.0), 0.0, 1.0);
    }`;

  // ---- the rubble ----------------------------------------------------------------------------------------------------------------------
  // aStone: place (scene units, the world's) and radius; aLook: tone, how it lies, how it turns, how flat. They lie in one picture for the whole world, two texels a stone, sorted
  // into 16 x 16 squares and in each from the largest stone to the smallest: a square far away draws the first few. What is drawn is a list of numbers of stones (aId). A large stone is never large close by: it shrinks on the way to the eye, so that
  // nobody takes one for a rock he has to avoid. And stones give way to a ship and to the eye, as if pushed aside
  const STONE_VS = /* glsl */`
    attribute float aId; uniform highp sampler2D uStones; varying vec3 vWorldPos, vNormal;
    #ifdef AS_ROCK
      // ULTRA: the bodies and the skin of the rocks themselves (ROCK_FS), only small
      attribute vec4 aRock; varying vec3 vLocal, vLocalN; varying vec4 vRock; flat varying vec4 vInst; flat varying mat3 vTurn;
    #else
      varying vec3 vAt; flat varying vec2 vTone;
    #endif
    uniform vec4 uShip; uniform vec3 uShipDir; uniform vec2 uStone;
    void main() {
      int id = int(aId + 0.5); ivec2 t0 = ivec2((id & 1023) * 2, id >> 10); vec4 aStone = texelFetch(uStones, t0, 0), aLook = texelFetch(uStones, t0 + ivec2(1, 0), 0);
      vec3 c = aStone.xyz; c.xz = cameraPosition.xz + mod(c.xz - cameraPosition.xz + ${(SPAN / 2).toFixed(1)}, ${SPAN.toFixed(1)}) - ${(SPAN / 2).toFixed(1)}; vec3 r = c - uShip.xyz; r.xz = mod(r.xz + ${(SPAN / 2).toFixed(1)}, ${SPAN.toFixed(1)}) - ${(SPAN / 2).toFixed(1)};
      float al = dot(r, uShipDir), room = uShip.w * smoothstep(34.0, 8.0, al) * smoothstep(-26.0, -12.0, al); vec3 side = r - uShipDir * al; float q = length(side); if (q < room * 1.6 && q > 1e-3) c += side / q * (room - q * 0.625);
      vec3 e = c - cameraPosition; float d = length(e), k = min(aStone.w, 0.26 + d * 0.0088) * smoothstep(uStone.x, uStone.x * 0.82, d) * smoothstep(1.4, 4.5, d);
      float a = aLook.y * 6.2831853 + uTime * (aLook.z - 0.5) * 0.9, s = sin(a), o = cos(a), h = aLook.x * 40.0, t = sin(h), v = cos(h); mat3 m = mat3(o, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, o) * mat3(1.0, 0.0, 0.0, 0.0, v, t, 0.0, -t, v);
      vec3 w = vec3(1.12, 0.42 + 0.45 * aLook.w, 0.62 + 0.42 * fract(aLook.w * 7.0)); vWorldPos = c + m * (position * w) * k; vNormal = m * (normal / w);
    #ifdef AS_ROCK
      vLocal = position * w * (2.2 + 1.3 * k); vLocalN = normalize(normal / w); vNormal = normalize(vNormal); vRock = aRock; vTurn = m; float q9 = fract(aLook.x * 13.0 + aLook.w), r9 = fract(q9 * 91.0); vInst = vec4((floor(q9 * 7.0) + (r9 < 0.25 ? 0.45 + r9 * 2.0 : 0.40 * r9)) / 7.7, 0.0, 0.0, fract(aLook.x * 7.0) * 0.8);      // (one in four has a vein: ROCK_FS)
    #else
      vAt = position * 0.35 + aLook.xyz * 3.0; vTone = vec2(fract(aLook.x * 13.0), k);
    #endif
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
    }`;
  const STONE_FS = /* glsl */`
    varying vec3 vWorldPos, vNormal, vAt; flat varying vec2 vTone; uniform vec3 uRockA, uRockB, uGlint; uniform vec4 uRockK; uniform highp sampler2DArray uMats;
    void main() {
      vec3 N = normalize(vNormal), to = vWorldPos - cameraPosition; float d = length(to); vec3 V = -to / d, c = mix(uRockA, uRockB, 0.42 * vTone.x); vec2 vis = vec2(1.0);
    #if SF_TIER > 0
      if (vTone.y / d > 0.004) { vec3 g = texture(uMats, vec3(vAt.xy + vAt.z, 2.0)).rgb, m = textureLod(uMats, vec3(0.5, 0.5, 2.0), 12.0).rgb; c *= 0.17 + 0.33 * dot(g, g) / max(dot(m, m), 0.01); } else c *= 0.50; if (d < 400.0) vis = sunVis(vWorldPos, N);
    #else
      c *= 0.50;
    #endif
      float nl = max(dot(N, uSun1Dir), 0.0), rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * smoothstep(-0.3, 0.3, dot(N, uSun1Dir)) * (0.08 + 0.8 * pow(max(-dot(V, uSun1Dir), 0.0), 5.0));
      // they turn, and now and then a broken face stands right and flashes (more often where there is ice)
      float flash = pow(max(dot(N, normalize(uSun1Dir + V)), 0.0), 70.0) * step(0.55 - 0.45 * uRockK.x, fract(vTone.x * 9.7));
      gl_FragColor = vec4(c * (uSunCol * vis.x * (nl + rim * 2.0) + ambient(N) * 0.75 + uSun2Col * max(dot(N, uSun2Dir), 0.0)) + uGlint * uSunCol * (flash * vis.x * 0.16), 1.0);
    }`;
  // a splinter: a ball of 20 or 80 faces, each corner in or out, no smooth edges
  const chips = new Map();
  SF.beltStone = function (kind, fine) {
    const key = kind * 2 + (fine ? 1 : 0); let g = chips.get(key); if (g) return g; const R = dice(911 + kind * 77), t = (1 + Math.sqrt(5)) / 2, P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => { const l = Math.hypot(...p), k = (0.62 + R() * 0.55) / l; return p.map((v) => v * k); });
    let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    if (fine) { const M = new Map(), mid = (a, b) => { const k = Math.min(a, b) * 512 + Math.max(a, b); let i = M.get(k); if (i === undefined) { const l = 0.97 + (R() - 0.35) * 0.22; M.set(k, i = P.length); P.push(P[a].map((v, q) => (v + P[b][q]) / 2 * l)); } return i; }, G = []; for (const [a, b, c] of F) { const x = mid(a, b), y = mid(b, c), z = mid(c, a); G.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); } F = G; }
    const p = [], n = []; for (const f of F) { const [a, b, c] = f.map((i) => P[i]), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...m); for (const v of [a, b, c]) { p.push(...v); n.push(m[0] / l, m[1] / l, m[2] / l); } }
    g = { position: new THREE.Float32BufferAttribute(p, 3), normal: new THREE.Float32BufferAttribute(n, 3) }; chips.set(key, g); return g;
  };
  // ULTRA: four of the rocks' own bodies, brought to the size of a ball of radius 1, far, near and close by
  const SMALL = [0, 3, 5, 7], small = new Map(), smallStone = (kind, level) => {
    const key = kind * 8 + level; let g = small.get(key); if (g) return g; const q = SF.spaceRock(1, SMALL[kind], level), P = q.attributes.position.array, top = SF.spaceRock(1, SMALL[kind], 4).boundingSphere, c = top.center, r = 1 / (top.radius * 0.86), p = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) { p[i] = (P[i] - c.x) * r; p[i + 1] = (P[i + 1] - c.y) * r * 1.35; p[i + 2] = (P[i + 2] - c.z) * r; }
    g = { position: new THREE.BufferAttribute(p, 3), normal: q.attributes.normal, rock: q.attributes.aRock, index: q.index }; small.set(key, g); return g;
  };
  const SQ = 16, SIDE = SPAN / SQ, COUNT = { low: 14000, high: 46000, ultra: 90000 }, FARST = { low: 620, high: 950, ultra: 1250 };      // stones in the whole world, and how far off the largest are still drawn
  // where they lie: six of ten in swarms drawn out along the lanes, the rest where the map has much, and round the rocks. Always the same ones: a generator of its own
  SF.beltStones = function (row, map, rocks, count) {
    const B = SF.beltRow(row), R = dice(Math.round(row.gas.seed * 733) + 11), G = () => (R() + R() + R() + R() - 2) * 1.0, W = B.way, len = Math.hypot(W[0], W[1]), al = [-W[1] / len, W[0] / len], n = Math.round(count * B.stones), out = [], S = [];
    const put = (x, y, z, big) => { const s = R() < 0.52 ? 0.9 * Math.pow(1 - R() * 0.965, -0.54) : 0.12 * Math.pow(1 - R() * 0.96, -0.62); out.push({ x: frac(x / SPAN) * SPAN, y, z: frac(z / SPAN) * SPAN, s: Math.min(5.5, s * (big || 1)) }); }, place = () => { for (let t = 0; ; t++) { const x = R() * SPAN, z = R() * SPAN, m = SF.beltAt(map, x, z); if (R() < m[3] * 0.98 + 0.02 || t > 60) return [x, z, m]; } };
    for (let i = 0; i < 300; i++) { const [x, z, m] = place(), a = Math.atan2(al[1], al[0]) + G() * 0.35, w = 0.12 + R() * R(); S.push({ x, z, y: row.dust.y + m[1] * B.mid + G() * 16, c: Math.cos(a), s: Math.sin(a), l: 26 + R() * 85, b: 5 + R() * 17, h: 3 + R() * 9, k: (R() - 0.5) * 0.010, w }); }
    const all = S.reduce((a, s) => a + s.w, 0); for (const s of S) { const m = Math.round(s.w / all * n * 0.62); for (let i = 0; i < m; i++) { const a = G() * s.l, b = G() * s.b + a * a * s.k; put(s.x + s.c * a - s.s * b, s.y + G() * s.h + a * 0.04, s.z + s.s * a + s.c * b); } }
    while (out.length < n * 0.80) { const [x, z, m] = place(); put(x, row.dust.y + m[1] * B.mid + G() * row.dust.h * (0.35 + 0.9 * m[2]), z); }
    while (out.length < n) { if (!rocks || !rocks.n) break; const i = Math.floor(R() * rocks.n), a = R() * TAU, d = 11 + R() * R() * 20; put(rocks.x[i] + Math.cos(a) * d, rocks.y[i] + G() * 7, rocks.z[i] + Math.sin(a) * d, 0.8); }
    const sq = Array.from({ length: SQ * SQ }, () => []); for (const p of out) sq[(Math.floor(p.z / SIDE) % SQ) * SQ + Math.floor(p.x / SIDE) % SQ].push(p); for (const l of sq) l.sort((a, b) => b.s - a.s);
    const data = new Float32Array(out.length * 8), cells = []; let o = 0; for (let k = 0; k < sq.length; k++) { const l = sq[k]; let lo = 1e9, hi = -1e9; const at = o, sizes = new Float32Array(l.length); l.forEach((p, i) => { data.set([p.x, p.y, p.z, p.s, R(), R(), R(), R()], o * 8); sizes[i] = p.s; lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); o++; }); cells.push({ x: (k % SQ + 0.5) * SIDE, z: (Math.floor(k / SQ) + 0.5) * SIDE, at, n: l.length, sizes, lo, hi }); }
    return { data, cells };
  };

  class SpaceBelt {
    constructor(scene, row, rocks) {
      const gfx = SF.gfx, v = (x) => ({ value: x }), B = this.B = SF.beltRow(row), t0 = performance.now(); this.scene = scene; this.row = row; this.rocks = rocks; this.map = SF.beltMap(row, rocks);
      const t = this.tex = new THREE.DataTexture(this.map.data, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
      this.K = new THREE.Vector4(); this.L = new THREE.Vector4(B.rough, B.far, B.shade, 1); const A = gfx.air, d = A.mDraw.uniforms;
      this.mat = SF.gfx.post.mk(gfx.GLSL_COMMON + DUST_FS, gfx.sharedUniforms({ uBelt: v(t), uNoise3: gfx.U.uNoise3, uBeltK: v(this.K), uBeltL: v(this.L), uScale: d.uScale, uDepth: d.uDepth, uInvProj: d.uInvProj, uCamWorld: d.uCamWorld, uCamP: d.uCamP }), { glslVersion: THREE.GLSL3 }); gfx.setTier(this.mat); A.other = this.mat; A.ok = false;
      const u = rocks.mat.uniforms; this.ship = v(new THREE.Vector4(0, -1e4, 0, 3.2)); this.dir = v(new THREE.Vector3(0, 0, -1)); this.far = v(new THREE.Vector2(900, 0));
      const own = { uShip: this.ship, uShipDir: this.dir, uStone: this.far, uStones: this.pic = v(null) };
      this.stone = new THREE.ShaderMaterial({ uniforms: gfx.sharedUniforms({ uRockA: u.uRockA, uRockB: u.uRockB, uGlint: u.uGlint, uRockK: u.uRockK, uMats: u.uMats, ...own }), vertexShader: 'uniform float uTime;' + STONE_VS, fragmentShader: gfx.GLSL_COMMON + STONE_FS });
      this.pebble = new THREE.ShaderMaterial({ defines: { AS_ROCK: 1 }, uniforms: Object.assign({}, rocks.mat.uniforms, own), vertexShader: 'uniform float uTime;' + STONE_VS, fragmentShader: gfx.GLSL_COMMON + SF.ROCK_FS }); if (gfx.early && gfx.quality.models > 1) gfx.early(this.pebble);
      this.group = new THREE.Group(); this.group.name = 'objects'; this.group.updateMatrixWorld = () => {}; this.view = new SF.PassView(); scene.add(this.group); this.off = SF.onPass(scene, (cam, h) => this.pass(cam, h)); this.make(gfx.quality.id); this.ms = performance.now() - t0;
    }
    // the stones for a level of quality: their picture, and for each of the four shapes, coarse and fine, a mesh with a list of its own
    make(q) {
      this.level = q; this.sweep(); const S = SF.beltStones(this.row, this.map, this.rocks, COUNT[q] || COUNT.high), n = this.stones = S.data.length / 8, D = new Float32Array(2048 * Math.max(1, Math.ceil(n / 1024)) * 4); D.set(S.data); const t = this.pic.value = new THREE.DataTexture(D, 2048, D.length / 8192, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true;
      this.reach = FARST[q] || FARST.high; this.cells = S.cells.filter((c) => c.n); this.held = new SF.HeldView();
      const best = this.best = SF.gfx.quality.models > 1, most = best ? [(n >> 2) + 2, 2400, 500] : [(n >> 2) + 2, Math.min(n, 3000)]; this.most = most;
      this.mesh = most.map((room, f) => [0, 1, 2, 3].map((k) => {
        const g = new THREE.InstancedBufferGeometry(), b = best ? smallStone(k, 4 - f) : SF.beltStone(k, f), a = new THREE.InstancedBufferAttribute(new Float32Array(room), 1); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', b.position); g.setAttribute('normal', b.normal); if (best) { g.setAttribute('aRock', b.rock); g.setIndex(b.index); } g.setAttribute('aId', a); g.instanceCount = 0;
        const m = new THREE.Mesh(g, best ? this.pebble : this.stone); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; this.group.add(m); return m;
      })); this.data = S.data;
    }
    sweep() { for (const L of this.mesh || []) for (const m of L) { this.group.remove(m); m.geometry.dispose(); } this.mesh = null; if (this.pic && this.pic.value) this.pic.value.dispose(); }
    pass(cam, h) {
      if (!this.group.visible) return; const V = this.view.set(cam, h); if (V.shadow || !V.persp) return; const far = Math.min(this.far.value.x, V.far), R = SIDE * 0.7072, half = SPAN / 2, X = SF.HeldView, now = this.rocks.now, id = far; if (this.held.same(cam, V.at, now, id)) return; this.held.keep(cam, V.at, now, id);
      const n = this.most.map(() => [0, 0, 0, 0]), best = SF.gfx.quality.light > 0, D = this.data, tiny = [1.0, 0.8, 0.62][SF.gfx.quality.light]; let all = 0;      // (tiny: dots of the picture, the radius from which on a stone is drawn)
      for (const c of this.cells) {
        const x = V.at[0] + ((((c.x - V.at[0] + half) % SPAN) + SPAN) % SPAN) - half, z = V.at[2] + ((((c.z - V.at[2] + half) % SPAN) + SPAN) % SPAN) - half, y = (c.lo + c.hi) / 2, dx = Math.max(0, Math.abs(x - V.at[0]) - SIDE / 2), dz = Math.max(0, Math.abs(z - V.at[2]) - SIDE / 2), dy = Math.max(0, Math.abs(y - V.at[1]) - (c.hi - c.lo) / 2), d = Math.hypot(dx, dy, dz);
        if (d > far || !V.ball(x, y, z, R + (c.hi - c.lo) * 0.3 + X.SLACK + X.LEAN * (d + R))) continue; const small = tiny * d / V.k; let lo = 0, hi = c.n; while (lo < hi) { const m = (lo + hi) >> 1; if (c.sizes[m] >= small) lo = m + 1; else hi = m; }
        if (this.best && d < 170) {      // ULTRA: every stone close by for itself: how many dots of the picture it is
          const ox = x - c.x - V.at[0], oz = z - c.z - V.at[2]; for (let i = c.at, e = c.at + lo; i < e; i++) { const o = i * 8, px = D[o + 3] * V.k / Math.max(3, Math.hypot(D[o] + ox, D[o + 1] - V.at[1], D[o + 2] + oz)), k = i & 3; let f = px > 34 ? 2 : px > 7 ? 1 : 0; while (f && n[f][k] >= this.most[f]) f--; const q = n[f][k]; if (q >= this.most[f]) continue; this.mesh[f][k].geometry.attributes.aId.array[q] = i; n[f][k] = q + 1; } all += lo; continue;
        }
        let f = best && !this.best && d < 40 ? 1 : 0; for (let i = c.at, e = c.at + lo; i < e; i++) { const k = i & 3; let q = n[f][k]; if (f && q >= 3000) { f = 0; q = n[0][k]; } this.mesh[f][k].geometry.attributes.aId.array[q] = i; n[f][k] = q + 1; } all += lo;
      }
      for (let f = 0; f < n.length; f++) for (let k = 0; k < 4; k++) { const m = this.mesh[f][k], a = m.geometry.attributes.aId; m.geometry.instanceCount = n[f][k]; m.visible = n[f][k] > 0; if (m.visible) { a.updateRange.offset = 0; a.updateRange.count = n[f][k]; a.needsUpdate = true; } } this.drawn = all;
    }
    // before a picture: a ship the stones give way to (its place, its way, how much room), how much of the dust one sees from up there
    update(camera, ship, vel, see, lid = 1) {
      const D = this.row.dust, B = this.B, y = Math.abs(camera.position.y - D.y), a = Math.max(0, Math.min(1, (y - D.h * 1.6) / 330)), b = Math.max(0, Math.min(1, (y - D.h * 1.2) / 150)), v = vel ? Math.hypot(vel.x, vel.y, vel.z) : 0; this.L.y = B.far * (1 - 0.36 * b * b * (3 - 2 * b));      // (from above it goes out sooner: it must never look like ground with a horizon)
      if (this.level !== SF.gfx.quality.id) this.make(SF.gfx.quality.id);
      this.group.visible = see; this.K.set(lid * (1 + B.high * a * a * (3 - 2 * a)) / (D.len * this.map.mean), D.y, D.h, B.mid); this.far.value.x = this.reach * (0.48 + 0.52 * lid); SF.gfx.air.other = see ? this.mat : null;
      if (ship) this.ship.value.set(ship.x, ship.y, ship.z, 3.2); else this.ship.value.y = -1e4; if (v > 4) this.dir.value.set(vel.x / v, vel.y / v, vel.z / v);
    }
    dispose() { this.off(); this.sweep(); this.pic.value = null; this.scene.remove(this.group); this.tex.dispose(); this.mat.dispose(); this.stone.dispose(); this.pebble.dispose(); if (SF.gfx.air.other === this.mat) SF.gfx.air.other = null; }
  }
  SF.SpaceBelt = SpaceBelt;
})(typeof window !== 'undefined' ? window : globalThis);
