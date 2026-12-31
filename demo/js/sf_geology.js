// sf_geology.js — the shape of the land between the cells (run "everything finer", HIGH and ULTRA). The original's ground is one height
// every 8 units; each world has its own geology laid over it here: gullies that run down the slopes and join, hard and soft beds, blocks
// and joints, scree at the foot of cliffs, snow drifts and crevasses, crusts and terraces, plates, deck plating. It is baked on the graphics card from
// the live height map into two pictures of the whole world, once per map and again in small pieces where the ground was dug:
//   uGeoA  half float: R, G = the full slope of the ground (dY/dX, dY/dZ), B = the relief in units over the smooth land (its own blurred
//          levels tell how far a point lies in a crack or on an edge), A = how far the drawn ground lies under the simulation's surface
//          (0 .. -0.8 units, never above it)
//   uGeoB  bytes: R = 0.5 .. 1 bare rock, 0.5 .. 0 what stands there (puddles, brine, bare ice: 0.4 on its edge), G = 0.5 + loose stuff (scree, soil, dust) / 2 - cracks / 2, B = how well things grow (grass from 0.1, woods from 0.6),
//          A = the sun on it: the shadow this relief throws on itself
// The slope holds more relief than the geometry (gullies three units deep): light shows it from far away, where a tenth of a cell
// of real depth would not be seen. sf_terrain_shader.js draws with it, sf_scatter.js reads uGeoB back once per map to know where things grow.
// Noise lattices have whole numbers of cells per world, so everything wraps (C31). Read-only user of the simulation (C29). invented.
(function (root) {
  'use strict';
  const SF = root.SF, DEEP = 0.8;
  const FSVS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const BED = SF.BEDS = { Y0: -24, H: 288, N: 1024 };      // the beds of the rock: heights the row of colours covers

  // ---- what each world is made of. style: which body below; gully: height of the biggest (units), how many side by side round the world, 0 round .. 1 cut
  // sharp, share left for the next smaller; fade: slope where they begin and where they are full; rock: slope where it is bare, and wholly;
  // block: broken blocks; ledge: how far the beds make cliffs and benches; hum: bumps of soil and turf; scree; wood: how much of it is wooded;
  // cliff, bench: thickness of hard and soft beds, least and most; stone: colours of the hard beds, of the soft ones (sRGB); turf: what grows, in hollows,
  // on crowns, in the woods
  const EARTH = { style: 0, gully: [3.1, 36, 0.70, 0.47], fade: [0.10, 0.55], rock: [0.62, 0.98], block: 0.75, ledge: 1, hum: 0.34, scree: 1, wood: 1, cliff: [0.9, 3.4], bench: [2.0, 7.5],
    stone: [[[0.56, 0.47, 0.37], [0.52, 0.41, 0.31], [0.58, 0.48, 0.36]], [[0.47, 0.34, 0.26], [0.51, 0.39, 0.30], [0.42, 0.36, 0.31], [0.45, 0.31, 0.24]]], turf: [[0.270, 0.345, 0.150], [0.425, 0.425, 0.265], [0.150, 0.195, 0.085]], bloom: [0.52, 0.45, 0.24, 0.26] };      // bloom: what flowers in patches, how much
  const WORLDS = SF.GEOLOGY = {
    EARTH, EARTH2: EARTH,
    WARRIOR: { style: 0, gully: [2.6, 28, 0.40, 0.48], fade: [0.10, 0.60], rock: [0.74, 1.15], block: 1.15, ledge: 0.45, hum: 0.42, scree: 0.7, wood: 0.9, cliff: [1.2, 3.4], bench: [3, 9],
      stone: [[[0.47, 0.47, 0.43], [0.41, 0.42, 0.39], [0.50, 0.49, 0.44]], [[0.33, 0.33, 0.29], [0.36, 0.33, 0.27], [0.29, 0.31, 0.28]]], turf: [[0.198, 0.268, 0.118], [0.380, 0.372, 0.205], [0.105, 0.160, 0.072]], bloom: [0.46, 0.27, 0.44, 0.85] },
    ICE: { style: 1, gully: [1.9, 26, 0.0, 0.42], fade: [0.35, 0.95], rock: [0.86, 1.22], block: 0.9, ledge: 0.9, hum: 0.5, scree: 0.3, wood: 0.5, cliff: [1, 3], bench: [2.5, 7],
      stone: [[[0.52, 0.64, 0.72], [0.44, 0.57, 0.67]], [[0.30, 0.36, 0.42], [0.36, 0.48, 0.58], [0.27, 0.30, 0.35]]], turf: [[0.80, 0.84, 0.90], [0.87, 0.89, 0.92], [0.70, 0.75, 0.82]] },
    CHEMICAL: { style: 2, gully: [2.1, 44, 0.9, 0.45], fade: [0.20, 0.70], rock: [0.66, 1.05], block: 0.6, ledge: 1.1, hum: 0.2, scree: 0.8, wood: 0.6, cliff: [0.8, 2.2], bench: [1.6, 5],
      stone: [[[0.40, 0.41, 0.43], [0.56, 0.50, 0.33], [0.48, 0.48, 0.47]], [[0.25, 0.25, 0.28], [0.34, 0.205, 0.155], [0.455, 0.385, 0.235]]], turf: [[0.30, 0.31, 0.30], [0.58, 0.52, 0.28], [0.24, 0.26, 0.24]] },
    PLASTIC: { style: 3, gully: [0, 40, 0, 0.5], fade: [0.2, 0.8], rock: [0.9, 1.4], block: 0, ledge: 0, hum: 0, scree: 0, wood: 0.4, cliff: [1, 3], bench: [3, 8],
      stone: [[[0.10, 0.32, 0.15], [0.05, 0.20, 0.10]], [[0.03, 0.09, 0.05], [0.24, 0.05, 0.04]]], turf: [[0.05, 0.25, 0.14], [0.20, 0.34, 0.10], [0.04, 0.17, 0.10]] },
    DEATH: { style: 4, gully: [0, 40, 0, 0.5], fade: [0.2, 0.8], rock: [0.9, 1.4], block: 0.4, ledge: 0.8, hum: 0, scree: 0, wood: 0, cliff: [0.8, 1.6], bench: [1, 2.4],
      stone: [[[0.40, 0.41, 0.45], [0.30, 0.31, 0.34]], [[0.15, 0.15, 0.17], [0.24, 0.19, 0.15]]], turf: [[0.36, 0.37, 0.41], [0.44, 0.45, 0.49], [0.30, 0.31, 0.34]] },
  };
  WORLDS.SPACE = WORLDS.DEATH;

  // how the beds lie: bent up and down over the land. The ground shader looks up the same bed (macro map in m)
  SF.BEDWARP = '#define BEDWARP(m) (((m).r - 0.5) * 26.0 + ((m).b - 0.5) * 10.0)\n';
  // the smooth surface through the cells (cubic spline): x height, yz its slope toward growing cell x and y; the drawn mesh; steps dug
  const LAND = /* glsl */`
    vec4 w4(float t) { float t2 = t * t, t3 = t2 * t; return vec4(1.0 - 3.0 * t + 3.0 * t2 - t3, 4.0 - 6.0 * t2 + 3.0 * t3, 1.0 + 3.0 * t + 3.0 * t2 - 3.0 * t3, t3) / 6.0; }
    vec4 d4(float t) { return vec4(-(1.0 - t) * (1.0 - t), 3.0 * t * t - 4.0 * t, -3.0 * t * t + 2.0 * t + 1.0, t * t) * 0.5; }
    vec3 land(vec2 cp) {
      vec2 i = floor(cp), f = cp - i; ivec2 c = ivec2(i); vec4 wx = w4(f.x), wy = w4(f.y), dx = d4(f.x), dy = d4(f.y); vec3 s = vec3(0.0);
      for (int b = 0; b < 4; b++) for (int a = 0; a < 4; a++) { float y = cellY(cellAt(c + ivec2(a - 1, b - 1))); s += y * vec3(wx[a] * wy[b], dx[a] * wy[b], wx[a] * dy[b]); }
      return vec3(s.x, s.yz / 8.0);
    }
    float dugAt(vec2 cp) {
      vec2 i = floor(cp), f = smoothstep(0.0, 1.0, cp - i); vec4 d;
      for (int k = 0; k < 4; k++) { vec4 q = cellAt(ivec2(i) + ivec2(k & 1, k >> 1)); d[k] = abs(q.b * 40.0 - 3.0) < 0.5 ? 0.0 : q.a * 255.0; }
      return mix(mix(d.x, d.y, f.x), mix(d.z, d.w, f.x), f.y);
    }`;

  SF.GLSL_LAND = LAND;
  // how much light comes back from the sea bed, 1 at the shore .. 0 in the deep, spread over three cells: the maps fall from the shelf to the deep in one step, and
  // that step would show as a straight bright edge. The ground and the water (sf_water.js) darken by the same number
  SF.GLSL_SEABED = /* glsl */`
    float seaBed(vec2 cp) {
      vec2 c = floor(cp + 0.5); float s = 0.0, w = 1e-4; for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) { vec2 q = c + vec2(float(x), float(y)); vec4 t = cellAt(ivec2(q)); float k = abs(t.b * 40.0 - 3.0) < 0.5 ? 0.0 : exp(-dot(q - cp, q - cp) * 0.24); s += exp(-0.24 * max(WATER_Y - cellY(t), 0.0)) * k; w += k; }
      return s / w;
    }`;

  // first pass: x = relief over the smooth land, y = the smooth land, z = how high the relief could be here, w = loose stuff (1) .. crack (-1)
  const RELIEF_FS = /* glsl */`
    // furrows that run down the slope: every lattice cell brings waves of its own, neighbours blend, so furrows join and split.
    // dir: across the slope, its length = furrows per cell. x: height -1 .. 1, yz: its slope per cell; v: 0 round, 1 cut sharp
    vec3 gully(vec2 uv, int per, vec2 dir, int seed, float v) {
      vec2 p = uv * float(per); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i); vec3 s = vec3(0.0); float ws = 0.0;
      for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
        vec3 h = h3(i + ivec2(x, y), per, seed); vec2 d = f - vec2(float(x), float(y)) - (h.xy - 0.5) * 0.7; float w = exp(-2.2 * dot(d, d)), a = dot(d, dir) * 3.14159265, c = cos(a), n = sin(a);
        s += vec3(mix(2.0 * c * c - 1.0, 2.0 * abs(c) - 1.0, v), dir * (3.14159265 * mix(-4.0 * c * n, -2.0 * n * sign(c), v))) * w; ws += w;
      }
      return s / ws;
    }
    vec4 bedAt(float y) { return textureLod(uBeds, vec2((y - ${BED.Y0.toFixed(1)}) / ${BED.H.toFixed(1)}, 0.5), 0.0); }
    // broken stone: every cell is a block with a face of its own tilt and height, joints between them. The cells fill space, so a block on a steep wall is as
    // wide as high (seen from above it would be drawn out into a rib). q: units (x and z wrap with the world), per: blocks round the world, low: how much lower than wide. y: 1 on a joint
    vec2 blocks(vec3 q, int per, float low, int seed) {
      vec3 p = vec3(q.x, q.y * low, q.z) * (float(per) / 2048.0), f = fract(p), oa = vec3(0.0), ia = vec3(0.0); ivec3 i = ivec3(floor(p)); float d1 = 9.0, d2 = 9.0;
      for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec3 h = h3(i.xz + ivec2(x, z), per, seed + (i.y + y + 64) * 31), v = vec3(float(x), float(y), float(z)) + 0.14 + h * 0.72 - f, w = v * v; float d = dot(w, w);
        if (d < d1) { d2 = d1; d1 = d; oa = v; ia = h; } else if (d < d2) d2 = d;
      }
      float e = sqrt(sqrt(d2)) - sqrt(sqrt(d1)), j = 1.0 - smoothstep(0.0, 0.13, e); vec3 k = fract(ia * vec3(17.3, 41.7, 29.9)); return vec2((k.x - 0.5) * 0.72 + dot(oa, k * 2.0 - 1.0) * 0.80 - j * 0.45, j);
    }
    // two sizes of blocks on a slope; what is smaller than the picture can hold fades. st: length of the slope for one unit of ground
    vec2 crags(vec3 q, float st) { float k = smoothstep(1.7, 0.8, uUnit * st); vec2 a = blocks(q, 300, 1.25, 911), b = k > 0.0 ? blocks(q + 7.3, 700, 1.15, 917) : vec2(0.0); return vec2((a.x + 0.42 * k * b.x) * min(st, 2.5), max(a.y, b.y * k)); }
    void main() {
      vec2 uv = uRect.xy + vUv * uRect.zw, cp = uv * 256.0 - 0.5; vec3 L = land(cp); vec2 g = L.yz; float sl = length(g); vec2 up = g / max(sl, 1e-3);
      vec4 sh = textureLod(uShoreTex, uv, 0.0), mac = textureLod(uMacro, uv, 0.0); float pad = smoothstep(0.02, 0.30, sh.b), dry = smoothstep(-0.2, 0.55, sh.a), dug = dugAt(cp), cut = smoothstep(0.3, 1.6, dug), here = (1.0 - pad) * dry;
      float R = 0.0, top = 0.0, loose = 0.0, pool = 0.0; vec2 dR = vec2(0.0); vec4 kind = cellAt(ivec2(floor(cp + 0.5))); float alt = 1.0 - step(0.5, abs(kind.b * 40.0 - 5.0));
      // pool: what stands here (water, brine, bare ice): 0.2 on its edge, a tenth more for every unit further in
      vec2 warp = vec2(fbm(uv, 90, 3, 921), fbm(uv, 90, 3, 927)) - 0.5; float sl1 = sqrt(1.0 + sl * sl);
      float steep = 0.0; for (int k = 1; k < 5; k++) steep = max(steep, length(land(cp + up * (float(k) * 0.9)).yz));      // is there a cliff above?
      here *= 1.0 - textureLod(uHold, uv, 0.0).r * 0.85;      // round a house or a tree the ground lies where the simulation has it
      #if STYLE < 3
        float A = uGully.x, fade = smoothstep(uFade.x, uFade.y, sl) * here * (1.0 - cut); int per = int(uGully.y);
        for (int k = 0; k < OCT; k++) {
          vec2 t = g + dR; float l = length(t); vec3 e = gully(uv, per, vec2(-t.y, t.x) / max(l, 1e-3) * 1.25, 901 + k * 7, uGully.z); float q = A * fade * smoothstep(0.03, 0.30, l);
          R += q * e.x; top += q; dR += q * e.yz * (float(per) / 2048.0); per *= 2;
          #if STYLE == 1
            A *= mix(0.24, uGully.w, smoothstep(0.98, 1.30, sl));      // snow lies in long soft waves, only the steep walls are cut finely
          #else
            A *= uGully.w;
          #endif
        }
      #endif
      #if STYLE == 0 || STYLE == 2
        // beds: the hard ones stand as small cliffs, the soft ones are washed back to benches, more here, less there
        float b = L.x + R * 0.7 + BEDWARP(mac), some = smoothstep(0.36, 0.60, fbm(uv, 40, 4, 941)) * mix(0.30, 1.0, smoothstep(0.40, 0.60, fbm(uv, 140, 3, 947))), k0 = smoothstep(0.30, 0.95, sl) * here; vec4 bd = bedAt(b + (fbm(uv, 210, 4, 943) - 0.5) * 3.4);
        float led = uLedge * k0 * mix(0.12, 1.0, some) * mix(1.0, 0.7, cut); R += led * bd.a; top += led * 1.3;
        // blocks and joints where it is steep, and in what was dug
        float st = length(g + dR), crag = smoothstep(uRock.x * 0.85, uRock.y, st + (mac.a - 0.5) * 0.5) * here; crag = max(crag, cut * 0.8);
        if (crag > 0.01) { crag *= mix(mix(0.18, 1.15, smoothstep(0.40, 0.62, fbm(uv, 31, 3, 949))), 1.0, cut); R += crag * uBlock * crags(vec3(uv.x * 2048.0 + warp.x * 7.0, L.x + R, uv.y * 2048.0 + warp.y * 7.0), sl1).x; top += crag * uBlock * 0.9 * min(sl1, 2.0); }      // broken stone here, whole faces there: the same blocks all over a mountain were a net
        // scree: under a cliff the slope is an even apron of rubble
        float talus = smoothstep(0.12, 0.42, steep - sl) * smoothstep(0.62, 0.95, steep) * smoothstep(0.10, 0.22, sl) * smoothstep(0.85, 0.65, sl) * uScree * here * smoothstep(0.32, 0.56, fbm(uv, 60, 4, 951) + 0.12);
        vec2 o; vec4 rb = voro(uv, 760, 957, o); R = mix(R, R * 0.35 + (0.5 - rb.x) * 0.55 * step(0.35, rb.z), talus); loose = talus;
        // turf, soil and washed-out hollows
        float turf = (1.0 - crag) * (1.0 - talus) * here; R += turf * uHum * ((fbm(uv, 170, 4, 931) - 0.5) * 2.0 + (fbm(uv, 60, 2, 933) - 0.5)); top += turf * uHum * 0.6;
        loose = max(loose, turf * smoothstep(0.60, 0.72, mac.b + (mac.a - 0.5) * 0.25 + smoothstep(0.35, 0.7, sl) * 0.05));
        #if STYLE == 0
        { float s = 0.30 - sl * 3.2 + (loose - 0.75) * 0.8 + (fbm(uv, 230, 3, 965) - 0.52) * 3.4 + (fbm(uv, 34, 3, 967) - 0.5) * 1.6; pool = clamp(0.2 + s * 0.45, 0.0, 1.0) * uPool * here * (1.0 - cut) * (1.0 - alt); R = mix(R, min(R, 0.0) - 0.12, smoothstep(0.14, 0.24, pool)); }      // puddles: hollows in trodden mud on the flat
        #endif
        // round a hole: thrown-out earth
        float rim = max(max(dugAt(cp + vec2(1.2, 0.0)), dugAt(cp - vec2(1.2, 0.0))), max(dugAt(cp + vec2(0.0, 1.2)), dugAt(cp - vec2(0.0, 1.2)))); loose = max(loose, smoothstep(0.5, 3.0, rim) * (1.0 - cut) * here * smoothstep(0.35, 0.6, fbm(uv, 220, 3, 961) + 0.1));
      #endif
      #if STYLE == 2
        // Chemical: springs of brine and sulphur, like Dallol's. The flat ground is a crust in plates whose edges curl up, here and there one stands full;
        // gentle slopes are terraces, on every step a row of pools behind rims of sinter
        float flats = smoothstep(0.55, 0.25, sl) * here * (1.0 - cut); vec2 o2; vec4 pl = voro(uv + warp * 0.004, 128, 971, o2); float edge = smoothstep(0.22, 0.03, pl.y), gap = smoothstep(0.045, 0.0, pl.y), wetland = fbm(uv, 15, 3, 983);
        float ter = smoothstep(0.09, 0.17, sl) * smoothstep(0.74, 0.50, sl) * here * (1.0 - cut) * smoothstep(0.55, 0.61, fbm(uv, 22, 3, 975) + (wetland - 0.5) * 0.35) * (1.0 - alt), hi = 4.4; float tq = (L.x + (fbm(uv, 100, 3, 977) - 0.5) * 6.0) / hi, tf = fract(tq);
        float in2 = (fbm(uv + warp * 0.004, 30, 4, 987) - 0.555 + (wetland - 0.5) * 0.30) * 95.0, full = smoothstep(-2.5, 0.5, in2);      // calm ponds, some twenty units and more across: units to the shore
        R += flats * (1.0 - ter) * (1.0 - alt) * mix(edge * 0.42 - gap * 0.85 + (pl.z - 0.5) * 0.22, smoothstep(0.1, -0.5, in2) * 0.40 - 0.10, full); top += flats * 0.45; loose = mix(loose, -gap * (1.0 - full), flats * (1.0 - ter) * (1.0 - alt));
        vec2 o4; vec4 p4 = voro(uv + warp * 0.007, 80, 985, o4); float wide = hi / max(sl, 0.09), in1 = min(min((tf - 0.20) * wide, (0.985 - tf) * wide), (p4.y - 0.04) * 12.0);      // units to the edge of a pool on a terrace
        R = mix(R, (smoothstep(0.0, 0.13, tf) * (1.0 + 0.15 * smoothstep(0.35, -0.25, in1)) - tf) * hi * 0.92, ter); top += ter * 1.1; loose = mix(loose, 0.0, ter);
        pool = max(flats * (1.0 - ter) * full * clamp(0.2 + in2 * 0.1, 0.0, 1.0), step(0.5, ter) * clamp(0.2 + in1 * 0.1, 0.15, 1.0)) * (1.0 - alt);      // (0.15: the steps between the pools wear sinter too)
        R = mix(R, (fbm(uv, 90, 3, 981) - 0.5) * 0.5, alt * smoothstep(0.7, 0.4, sl) * here);
      #endif
      #if STYLE == 1
        // Ice: drifts laid by the wind, its long cut ridges on open ground, cornices; crevasses across the slope; bare rock where it is too steep for snow
        vec2 wuv = vec2(4.0 * uv.x + 3.0 * uv.y, 4.0 * uv.y - 3.0 * uv.x); float open = smoothstep(0.75, 0.35, sl) * here * (1.0 - cut), n1 = fbm(uv, 24, 4, 1001);
        float du = fbA(wuv + warp * 0.030, ivec2(4, 12), 4, 1003), dr = smoothstep(0.25, 0.85, du); R += open * (dr - 0.4) * 1.5; top += open * 0.9;
        float ss = fbA(wuv + warp * 0.008, ivec2(20, 96), 4, 1007), rid = smoothstep(0.40, 0.72, ss), pack = open * smoothstep(0.52, 0.70, n1); R += pack * uHum * (rid - 0.3) * 0.34; top += pack * uHum * 0.4;      // (wuv: along the wind)
        { float so = here * (1.0 - cut) * smoothstep(0.05, 0.30, sl) * smoothstep(1.15, 0.80, sl); R += so * ((fbm(uv, 58, 3, 1031) - 0.5) * 2.4 + (fbm(uv, 190, 4, 1033) - 0.5) * 0.85); top += so * 0.9; }      // on a slope the snow lies in low soft waves, as wide as high
        vec3 cv = gully(uv + warp * 0.004, 62, up * 0.62, 1011, 0.0); float crev = smoothstep(0.962, 0.995, -cv.x + (fbm(uv, 240, 3, 1013) - 0.5) * 0.05) * smoothstep(0.24, 0.40, sl) * smoothstep(1.0, 0.72, sl) * here * smoothstep(0.50, 0.62, fbm(uv, 16, 3, 1015)) * (1.0 - cut);
        float bare = smoothstep(uRock.x, uRock.y, length(g + dR) + (mac.a - 0.5) * 0.35) * here; bare = max(bare, cut * 0.9); float b = L.x + R * 0.6 + BEDWARP(mac); vec4 bd = bedAt(b + (fbm(uv, 210, 4, 943) - 0.5) * 2.4);
        R += bare * uLedge * bd.a; top += bare * uLedge * 1.2; if (bare > 0.01) { R += bare * uBlock * crags(vec3(uv.x * 2048.0 + warp.x * 7.0, L.x + R, uv.y * 2048.0 + warp.y * 7.0), sl1).x; top += bare * uBlock * 0.9 * min(sl1, 2.0); }
        // where the wind keeps the snow away the ice lies bare: lakes in the hollows, blue fields on gentle slopes; drifts reach over them like tongues
        float lake = (5.0 - L.x) * 0.12 + 0.30 - sl * 1.7, field = (fbm(uv, 17, 4, 1021) - 0.565) * 7.0 - max(sl - 0.26, 0.0) * 5.0, ice1 = max(lake, field) - dr * 0.42 + (n1 - 0.5) * 0.5; pool = clamp(0.2 + ice1 * 0.4, 0.0, 1.0) * open * (1.0 - bare);
        R = mix(R, -0.30, smoothstep(0.12, 0.26, pool) * open); R -= crev * 2.4; loose = max(smoothstep(0.30, 0.65, dr) * open * 0.6 * (1.0 - smoothstep(0.1, 0.2, pool)), 0.0) - crev * 2.0;
      #endif
      #if STYLE == 3
        // Plastic: a shell of plates like the armour of an animal: each lies with its lower edge on the next one down the slope; seams between them
        vec2 o3; vec4 p1 = voro(uv + warp * 0.010, 118, 1021, o3); vec2 q = -o3 * (2048.0 / 118.0); float dome = smoothstep(0.0, 0.42, p1.y), seam = smoothstep(0.085, 0.0, p1.y), k3 = here * (1.0 - cut);
        float lean = -dot(q, up) * smoothstep(0.08, 0.35, sl) * 0.075; R += k3 * ((dome - 0.6) * 1.35 + lean + (p1.z - 0.5) * 0.8 - seam * 0.9); top += k3 * 1.3;
        vec2 o4; vec4 p2 = voro(uv + warp * 0.004, 470, 1023, o4); R += k3 * (smoothstep(0.0, 0.3, p2.y) - 0.6) * 0.13 * (1.0 - seam); loose = -max(seam, 0.0) * k3;
        if (cut > 0.01) { R += cut * 0.9 * crags(vec3(uv.x * 2048.0 + warp.x * 7.0, L.x + R, uv.y * 2048.0 + warp.y * 7.0), sl1).x; top += cut * 0.6; }
      #endif
      #if STYLE == 4
        DECK
      #endif
      gl_FragColor = vec4(R, L.x, top, loose + 8.0 * floor(clamp(pool, 0.0, 1.0) * 255.0 + 0.5));
    }`;

  // Darkworld's skin is drawn by the ground shader itself (sf_ground.js: deck()), finer than a picture of the whole world could be; here only what was torn open
  const DECK = /* glsl */`
        if (cut > 0.01) { R += cut * 0.8 * crags(vec3(uv.x * 2048.0, L.x + R, uv.y * 2048.0), sl1).x; top += cut * 0.5; }`;

  // second pass, from the first one's picture (uT: this piece with a margin all round): slope, depth, corners, the sun, what grows
  const FINISH_FS = /* glsl */`
    layout(location = 1) out highp vec4 outB;
    uniform highp sampler2D uT; uniform vec4 uPiece; uniform vec3 uSunUv; uniform float uDiv;      // uPiece: first texel of the picture in uT, units per texel; uSunUv: toward the sun, rise per unit
    void main() {
      ivec2 c = ivec2(gl_FragCoord.xy) - ivec2(uPiece.xy) + ivec2(uPiece.zz); float e = uPiece.w; vec2 uv = uRect.xy + (gl_FragCoord.xy - uPiece.xy) * uRect.zw, cp = uv * 256.0 - 0.5;
      vec4 t = texelFetch(uT, c, 0); float pq = floor(t.w / 8.0 + 0.5), pool = pq / 255.0; t.w -= pq * 8.0; float l = texelFetch(uT, c - ivec2(1, 0), 0).x, r = texelFetch(uT, c + ivec2(1, 0), 0).x, d = texelFetch(uT, c - ivec2(0, 1), 0).x, u = texelFetch(uT, c + ivec2(0, 1), 0).x;
      vec3 L = land(cp); vec2 dR = vec2(r - l, u - d) / (2.0 * e), g = L.yz + dR; vec4 sh = textureLod(uShoreTex, uv, 0.0), mac = textureLod(uMacro, uv, 0.0); float pad = smoothstep(0.30, 0.55, sh.b), M = meshY(cp), dug = dugAt(cp), cut = smoothstep(0.3, 1.6, dug), dry = smoothstep(-0.2, 0.55, sh.a);
      float a2 = 0.0; for (int k = 0; k < 8; k++) { float q = float(k) * 0.7853982; vec2 o = vec2(cos(q), sin(q)); a2 += texelFetch(uT, c + ivec2(floor(o * (5.0 / e) + 0.5)), 0).x; }      // the land round about: am I in a hollow?
      // the relief's own shadow: along the sun's direction, looks that get wider
      float H = t.x + t.y, vis = 1.0, s = e * 1.2; for (int k = 0; k < 12; k++) { vec2 p = vec2(c) + 0.5 + uSunUv.xy * (s / e); ivec2 q = ivec2(p); vec4 h = texelFetch(uT, q, 0); vis = min(vis, 1.0 - clamp((h.x + h.y - H - s * uSunUv.z) / (0.10 + s * 0.09), 0.0, 1.0)); s *= 1.36; if (s > uDiv) break; }
      float q = max(t.z - t.x, 0.0) + max(M - t.y, 0.0) * 0.8; float D = -${DEEP.toFixed(1)} * (1.0 - exp(-q / 1.5));
      #if STYLE == 4
        D = clamp(t.x, -${DEEP.toFixed(1)}, 0.0);
      #endif
      float sb = length(L.yz), st = length(g), bench = smoothstep(0.62, 0.30, st) * smoothstep(0.55, 0.85, sb) * dry * smoothstep(0.35, 0.6, fbm(uv, 90, 3, 971)) * step(0.01, uLedge), lo = max(max(t.w, 0.0), bench * 0.8 * uScree), cr = max(-t.w, 0.0), n = (mac.a - 0.5) * 0.34 + (mac.g - 0.5) * 0.2;
      vec2 fc = fract(cp); ivec2 ic = ivec2(floor(cp)); vec4 kr = 1.0 - step(0.5, abs(vec4(cellAt(ic).b, cellAt(ic + ivec2(1, 0)).b, cellAt(ic + ivec2(0, 1)).b, cellAt(ic + ivec2(1, 1)).b) * 40.0 - 2.0)); n += mix(mix(kr.x, kr.y, fc.x), mix(kr.z, kr.w, fc.x), fc.y) * 0.12 - 0.05;      // where the original's map has rock tiles, rock shows sooner
      float rock = smoothstep(uRock.x, uRock.y, sb * 0.52 + st * 0.48 + n) * (1.0 - lo * 0.85) * dry; rock = max(rock, cut * smoothstep(0.25, 0.6, st + n)) * (1.0 - smoothstep(0.08, 0.14, pool)); pool *= dry * (1.0 - pad);
      // what grows: soil that holds, hollows and the shore better than ridges, nothing on scree. Woods in patches (0.6 and up)
      float hollow = clamp((a2 * 0.125 - t.x) * 0.35, -0.25, 0.35), wet = smoothstep(0.95, 0.70, sh.a), keep = (1.0 - rock) * (1.0 - smoothstep(0.25, 0.7, lo)) * (1.0 - pad) * dry * (1.0 - smoothstep(0.2, 1.0, dug));
      float wd = mac.g + (mac.a - 0.5) * 0.12 + hollow * 0.22 - smoothstep(0.35, 0.80, sb) * 0.10 + wet * 0.02, veg = keep * clamp(0.36 + (mac.r - 0.5) * -0.7 + hollow * 0.5, 0.12, 0.55); veg = mix(veg, 0.6 + 0.4 * smoothstep(0.50, 0.62, wd), step(0.5, wd) * smoothstep(0.35, 0.8, keep) * step(0.01, uWood));
      #if STYLE == 0
          veg *= 1.0 - smoothstep(0.22, 0.34, pool);      // the blades stand up to the mud
      #else
        veg *= 1.0 - smoothstep(0.08, 0.18, pool);
      #endif
      { float under = max(smoothstep(0.2, 0.7, WATER_Y - M), smoothstep(0.30, 1.0, WATER_Y - sh.a) * (1.0 - pad)); if (under > 0.0) { rock *= 1.0 - under; if (M < WATER_Y - 0.2) rock = 0.0; pool = mix(pool, seaBed(cp), under); } }
      g *= 1.0 - pad; gl_FragColor = vec4(-g.x, g.y, t.x * (1.0 - pad), D * (1.0 - pad) * smoothstep(0.05, 0.5, sh.a)); outB = vec4(0.5 + 0.5 * rock * (1.0 - pad) - 0.5 * pool, 0.5 + 0.5 * (lo - cr) * (1.0 - pad), veg, mix(vis, 1.0, pad));
    }`;

  class Geology {
    constructor(renderer) {
      this.renderer = renderer; this.res = 0; this.world = null; this.jobs = []; this.mats = {}; this.stale = 0; this.sun = new THREE.Vector3();
      this.paint = { uLushC: { value: new THREE.Vector3() }, uDryC: { value: new THREE.Vector3() }, uWoodC: { value: new THREE.Vector3() }, uBloom: { value: new THREE.Vector4() } }; this.uA = { value: null }; this.uB = { value: null };
      this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
      const t = this.beds = new THREE.DataTexture(new Uint16Array(BED.N * 4), BED.N, 1, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
      const ho = this.hold = new THREE.DataTexture(new Uint8Array(65536), 256, 256, THREE.RedFormat, THREE.UnsignedByteType); ho.wrapS = ho.wrapT = THREE.RepeatWrapping; ho.magFilter = ho.minFilter = THREE.LinearFilter;
      this.U = { uCellTex: { value: SF.gfx.fields.cellTex }, uShoreTex: { value: SF.gfx.fields.shore.texture }, uMacro: { value: SF.gfx.tex.macro }, uBeds: { value: t }, uHold: { value: null }, uRect: { value: new THREE.Vector4() },
        uGully: { value: new THREE.Vector4() }, uFade: { value: new THREE.Vector2() }, uRock: { value: new THREE.Vector2() }, uBlock: { value: 0 }, uLedge: { value: 0 }, uHum: { value: 0 }, uScree: { value: 0 }, uWood: { value: 0 }, uPool: { value: 0 }, uUnit: { value: 1 },
        uT: { value: null }, uPiece: { value: new THREE.Vector4() }, uSunUv: { value: new THREE.Vector3() }, uDiv: { value: 20 } };
    }
    // the beds of this world from the foot to the top: rgb = colour of the stone (linear), a = the profile they give a slope, in units: up along a hard bed
    // (steeper than the slope: a cliff), down along a soft one (flatter: a bench), back to nothing after each pair
    bedRow(W) {
      const R = SF.ag.mulberry32(5081), N = BED.N, D = this.beds.image.data, per = N / BED.H, prof = new Float32Array(N), col = new Float32Array(N * 3), lin = (c) => c.map((v) => Math.pow(v, 2.2)), hard = W.stone[0].map(lin), soft = W.stone[1].map(lin), pick = (L) => L[Math.floor(R() * L.length)], put = (y, h, base, a0, a1) => {
        let y0 = y; while (y0 < y + h - 1e-6) { const t = Math.min(y + h - y0, 0.25 + 0.9 * R()), v = 0.86 + 0.28 * R(), w = (R() - 0.5) * 0.05; for (let k = Math.max(0, Math.floor(y0 * per)); k < Math.min(N, (y0 + t) * per); k++) { const u = (k / per - y) / h; prof[k] = a0 + (a1 - a0) * u; for (let q = 0; q < 3; q++) col[k * 3 + q] = base[q] * (v + w * (q - 1)); } y0 += t; }
      };
      for (let y = 0; y < BED.H;) {      // now and then a big step, small ones between
        const big = R() < 0.30, a = big ? W.bench[1] * (0.8 + 0.7 * R()) : W.bench[0] * (0.6 + 1.1 * R()), b = Math.min(a * 0.6, big ? W.cliff[1] * (0.8 + 0.5 * R()) : W.cliff[0] * (0.4 + 0.9 * R())), r = 0.85 * b; put(y, a, pick(soft), r, -r); put(y + a, b, pick(R() < 0.6 ? hard : soft), -r, r); y += a + b;
      }
      const half = THREE.DataUtils.toHalfFloat; for (let k = 0; k < N; k++) { const g = (A, q, s, o) => (A[Math.max(0, k - 1) * s + o] + 2 * A[k * s + o] + A[Math.min(N - 1, k + 1) * s + o]) / 4; for (let q = 0; q < 3; q++) D[k * 4 + q] = half(g(col, q, 3, q)); D[k * 4 + 3] = half(g(prof, 0, 1, 0)); }
      this.beds.needsUpdate = true;
    }

    mat(style, oct) {
      const key = style + ':' + oct; if (this.mats[key]) return this.mats[key];
      const head = 'precision highp int; precision highp sampler2D;\n#define WATER_Y (' + SF.WATER_Y.toFixed(3) + ')\n' + SF.BEDWARP + '#define STYLE ' + style + '\n#define OCT ' + oct + '\nuniform sampler2D uMacro, uShoreTex, uBeds, uHold; uniform vec4 uRect, uGully; uniform vec2 uFade, uRock; uniform float uBlock, uLedge, uHum, uScree, uWood, uUnit, uPool;\n', mk = (fs, x) => new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: FSVS, fragmentShader: head + 'varying vec2 vUv;\n' + SF.GLSL_CELL + SF.matgen.NOISE + LAND + SF.GLSL_SEABED + fs, depthTest: false, depthWrite: false, ...x });
      return this.mats[key] = { relief: mk(RELIEF_FS.replace('DECK', () => style === 4 ? DECK : '')), finish: mk(FINISH_FS) };
    }
    // res: texels round the world
    setSize(res) {
      if (res === this.res) return; this.res = res; if (this.rt) { this.rt.dispose(); this.scratch.dispose(); this.rt = this.scratch = null; } this.uA.value = this.uB.value = null; if (!res) return;
      const rt = this.rt = new THREE.WebGLMultipleRenderTargets(res, res, 2, { depthBuffer: false }), an = Math.min(res > 2048 ? 8 : 4, this.renderer.capabilities.getMaxAnisotropy());
      rt.texture.forEach((t, i) => { t.type = i ? THREE.UnsignedByteType : THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = false; t.anisotropy = an; });
      this.unit = 2048 / res; this.tile = 512; this.margin = Math.ceil(24 / this.unit); const s = this.tile + 2 * this.margin;
      this.scratch = new THREE.WebGLRenderTarget(s, s, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      this.uA.value = rt.texture[0]; this.uB.value = rt.texture[1]; this.all();
    }
    setWorld(world, look) {
      this.world = world; this.look = look; const W = this.W = WORLDS[world.graphics] || EARTH, U = this.U; this.bedRow(W); const c3 = (v, c) => v.fromArray(c.map((x) => Math.pow(x, 2.2))); c3(this.paint.uLushC.value, W.turf[0]); c3(this.paint.uDryC.value, W.turf[1]); c3(this.paint.uWoodC.value, W.turf[2]); const bl = W.bloom || [0, 0, 0, 0]; this.paint.uBloom.value.set(...bl.slice(0, 3).map((x) => Math.pow(x, 2.2)), bl[3]); U.uGully.value.fromArray(W.gully); U.uFade.value.fromArray(W.fade); U.uRock.value.fromArray(W.rock);
      const P = world.poly, D = this.hold.image.data; D.fill(0); if (P) for (let i = 0; i < 16384; i++) if (P[i]) { const x = (i & 127) * 2, y = (i >> 7) * 2; for (let b = -1; b < 3; b++) for (let a = -1; a < 3; a++) D[((y + b & 255) << 8) | (x + a & 255)] = 255; }
      this.hold.needsUpdate = true; U.uHold.value = this.hold; U.uBlock.value = W.block; U.uLedge.value = W.ledge; U.uHum.value = W.hum; U.uScree.value = W.scree; U.uWood.value = W.wood; U.uPool.value = W.pool === undefined ? 1 : W.pool; this.all();
      this.mat(W.style, SF.gfx.quality.ground > 1 ? 5 : 4);      // (made here, so that gfx.handOver finds the shaders before they are needed)
    }
    all() { this.jobs = [[0, 0, 256, 256]]; }
    // cells x0 .. x0 + w - 1 have changed: the relief of what lies round them too
    dirty(x0, y0, w, h) { if (!this.res) return; if (this.onDirty) this.onDirty(x0, y0, w, h); const L = this.jobs, m = 5; if (w >= 200 || h >= 200) return this.all(); if (L.length > 24) return this.all(); L.push([x0 - m, y0 - m, w + 2 * m, h + 2 * m]); }
    // one piece of the world: texels x, y .. + w, h of the two pictures
    _piece(M, x, y, w, h) {
      const r = this.renderer, U = this.U, m = this.margin, s = this.tile + 2 * m, N = this.res, S = this.scratch; this.quad.material = M.relief; U.uUnit.value = this.unit;
      U.uRect.value.set((x - m) / N, (y - m) / N, (w + 2 * m) / N, (h + 2 * m) / N); U.uT.value = null; S.viewport.set(0, 0, w + 2 * m, h + 2 * m); S.scissor.set(0, 0, s, s); r.setRenderTarget(S); r.render(this.scene, this.cam);
      this.quad.material = M.finish; U.uT.value = S.texture; U.uRect.value.set(x / N, y / N, 1 / N, 1 / N); U.uPiece.value.set(x, y, m, this.unit); const T = this.rt; T.viewport.set(x, y, w, h); T.scissor.set(x, y, w, h); T.scissorTest = true; r.setRenderTarget(T); r.render(this.scene, this.cam); r.getContext().flush();
    }
    // the same relief in loose pieces, at a resolution of one's own and into a target of one's own: LOW bakes its whole ground from it and keeps nothing (sf_lowland.js). T: a target of two
    // pictures like this.rt, N: texels round the world; x, y, w, h: the piece, in T it lies g texels from the edge
    loose(T, N, g, x, y, w, h) {
      const r = this.renderer, U = this.U, u = 2048 / N, m = g + Math.ceil(24 / u), M = this.mat(this.W.style, 4), d = SF.gfx.U.uSun1Dir.value, l = Math.hypot(d.x, d.z) || 1, big = T.width + 2 * (m - g), o = [U.uSunUv.value.clone(), U.uDiv.value];
      if (!this.tray || this.tray.width < big) { if (this.tray) this.tray.dispose(); this.tray = new THREE.WebGLRenderTarget(big, big, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); } const S = this.tray;
      U.uSunUv.value.set(-d.x / l, d.z / l, d.y / l); U.uDiv.value = 20; this.quad.material = M.relief; U.uUnit.value = u; U.uRect.value.set((x - m) / N, (y - m) / N, (w + 2 * m) / N, (h + 2 * m) / N); U.uT.value = null; S.viewport.set(0, 0, w + 2 * m, h + 2 * m); r.setRenderTarget(S); r.render(this.scene, this.cam);
      this.quad.material = M.finish; U.uT.value = S.texture; U.uRect.value.set((x - g) / N, (y - g) / N, 1 / N, 1 / N); U.uPiece.value.set(0, 0, m - g, u); T.viewport.set(0, 0, w + 2 * g, h + 2 * g); r.setRenderTarget(T); r.render(this.scene, this.cam); U.uSunUv.value.copy(o[0]); U.uDiv.value = o[1];
    }
    // once a frame, after the fields: bake what changed. Whole worlds at once (behind the loading screen), holes in the ground in small pieces
    update() {
      const q = SF.gfx.quality.ground; this.setSize(q > 1 ? 4096 : q ? 2048 : 1024);      // LOW draws nothing of it, but its plants ask it where they may stand
      if (!this.res || !this.world) return; const d = SF.gfx.U.uSun1Dir.value; if (this.sun.distanceToSquared(d) > 1e-6) { this.sun.copy(d); this.all(); }
      const L = this.jobs, now = root.performance.now(); if (!L.length) { if (this.stale && now > this.stale) this._mips(); return; }
      const r = this.renderer, prev = r.getRenderTarget(), ac = r.autoClear, N = this.res, k = N / 256, W = this.W, M = this.mat(W.style, N > 2048 ? 5 : 4), l = Math.hypot(d.x, d.z) || 1; this.U.uSunUv.value.set(-d.x / l, d.z / l, d.y / l); this.U.uDiv.value = Math.min(20, this.margin * this.unit - 2); r.autoClear = false;
      let whole = false;
      for (const [x0, y0, w0, h0] of L) {
        whole = whole || w0 >= 256; const X0 = x0 * k, Y0 = y0 * k, X1 = X0 + w0 * k, Y1 = Y0 + h0 * k;
        for (let y = Y0; y < Y1;) { const yy = ((y % N) + N) % N, h = Math.min(this.tile, Y1 - y, N - yy); for (let x = X0; x < X1;) { const xx = ((x % N) + N) % N, w = Math.min(this.tile, X1 - x, N - xx); this._piece(M, xx, yy, w, h); x += w; } y += h; }
      }
      L.length = 0; this.rt.scissorTest = false; r.autoClear = ac; r.setRenderTarget(prev); if (whole) this._mips(); else if (!this.stale) this.stale = now + 160; this.version = (this.version || 0) + (whole ? 1 : 0);
    }
    _mips() { const gl = this.renderer.getContext(), st = this.renderer.state; for (const t of this.rt.texture) { st.bindTexture(gl.TEXTURE_2D, this.renderer.properties.get(t).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D); } st.unbindTexture(); this.stale = 0; }
  }
  let one = null; SF.geology = () => one || (one = new Geology(SF.gfx.renderer));      // one for the session
  SF.Geology = Geology; SF.GEO_DEEP = DEEP;
})(typeof window !== 'undefined' ? window : globalThis);
