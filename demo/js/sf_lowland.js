// sf_lowland.js — the ground of LOW (phones too), and what lies far away on HIGH. Everybody starts on LOW, so it has to be fast and good at once: the look of HIGH (sf_ground.js: gullies, ledges, ice, crusts, beds of rock) is worked out
// ONCE for every place of the world, when a map begins and again where somebody digs, into two pictures of the whole world. Drawing then only looks them up: three pictures for a hill a kilometre away
// where the old shader asked twenty to thirty.
//   uLandC   2048² (HIGH: 4096²), bytes: colour (its root), A = how open the place is; under water exp(-0.24 depth)
//   uLandN   the same size, bytes: R, G slope with the relief and its own shadow, B gloss, A = what lies there (0 pad or road, 0.4 what grows, 0.6 sand or what stands, 0.8 loose earth, 1 rock)
//   uLandS   1024², one byte: how much sun gets there past the land and the clouds; a quarter of it anew in every picture, the clouds move slowly
// One texel is one unit (HIGH: half a unit). What is finer (grain, blades, cracks, the lines on a road) comes from the layers of sf_matgen.js, only near the ship and only as far as a pixel can show it: what this place has
// more or less than the mean of its unit is laid over the picture, so nothing changes where the grain ends. Darkworld's deck is drawn from its own layers at every distance.
// The mesh: rings round the camera, a cell a step up to 380 units (there every corner is the simulation's), then two and four cells; a corner slides onto the next grid, so nothing cracks or jumps, and
// where the coarser grid would step over a ridge its corners stand higher: the outline of the land stays.
// HIGH reckons every pixel within 128 units with its full shader on its finer mesh (sf_ground.js) and looks the rest up here: that was more than half of its picture on a weak card. ULTRA looks nothing up.
// Look only: reads the simulation, never writes it (C29). invented.
(function (root) {
  'use strict';
  const SF = root.SF, LY = SF.matgen.LAYER, f1 = (x) => x.toFixed(1), FINE = [2048, 4096], PIECE = 512, EDGE = 16, SUN = 1024, RINGS = { step: 8, rings: 3, n: 160 };
  const FSVS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

  // the haze for every corner instead of every pixel: it changes slowly over the land
  const HAZE = /* glsl */`
    varying vec4 vHaze; void hazeFor(vec3 wp) { vec3 to = wp - cameraPosition; float d = length(to); vHaze = uFogOn < 0.5 ? vec4(0.0) : vec4(hazeColor(to / max(d, 0.001)) * 0.90, hazeAmount(wp, d)); }`;
  SF.GLSL_HAZEFOR = HAZE;
  // the rings. aGrid: place in units from the middle, step of its ring (as in sf_ground.js: NEAR_VS)
  SF.LOW_VS = /* glsl */`
    attribute vec3 aGrid; uniform vec2 uRingC, uNearC; uniform vec3 uRingK; varying vec3 vWorldPos, vNormal;
    ${HAZE}
    float hAt(ivec2 c) { return cellY(cellAt(c)); }
    // a grid of that step (units) steps over a ridge that is one cell wide, and the outline of a mountain would lose its teeth: its corners stand higher by as much as what lies between them does
    float over(ivec2 c, ivec2 a, float y) { float m = hAt(c + a); return min(m - 0.5 * (y + hAt(c + a + a)), max(m - y, 0.0)); }      // (never higher than what stands beside it: the rim of a table mountain is no ridge)
    float lift(vec2 xz, float s) {
      if (s < 9.0) return 0.0; ivec2 c = ivec2(floor(vec2(-xz.x, xz.y) / 8.0 + 0.5)), a = ivec2(int(s / 16.0 + 0.5), 0), b = a.yx; float y = hAt(c); return max(0.0, max(max(over(c, a, y), over(c, -a, y)), max(over(c, b, y), over(c, -b, y))));
    }
    void main() {
      float s = aGrid.z; vec2 x0 = uRingC + aGrid.xy, d = abs(x0 - uNearC), x1 = x0 - fract(aGrid.xy / (2.0 * s)) * 2.0 * s; float k = smoothstep(0.60, 0.84, max(d.x, d.y) / (s * uRingK.x)) * step(s + 0.01, uRingK.y); vec2 xz = mix(x0, x1, k);
      vec2 cp = vec2(-xz.x, xz.y) / 8.0; ivec2 c = ivec2(floor(cp + 0.5)); vec2 g = vec2(cellY(cellAt(c + ivec2(1, 0))) - cellY(cellAt(c - ivec2(1, 0))), cellY(cellAt(c + ivec2(0, 1))) - cellY(cellAt(c - ivec2(0, 1)))) / 16.0;
      vWorldPos = vec3(xz.x, meshY(cp) + (k < 1.0 ? lift(x0, s) * (1.0 - k) : 0.0) + (k > 0.0 ? lift(x1, 2.0 * s) * k : 0.0), xz.y); vNormal = normalize(vec3(g.x, 1.0, -g.y)); hazeFor(vWorldPos); gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
    }`;
  // the whole map as sf_terrain.js has it (the view from above, the tactical map's land)
  SF.LOW_TILE_VS = /* glsl */`
    varying vec3 vWorldPos, vNormal;
    ${HAZE}
    void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWorldPos = wp.xyz; vNormal = normal; hazeFor(vWorldPos); gl_Position = projectionMatrix * viewMatrix * wp; }`;

  SF.LOWLAND_FS = SF.BEDWARP + /* glsl */`
    varying vec3 vWorldPos, vNormal; varying vec4 vHaze;
    uniform highp sampler2DArray uMats; uniform sampler2D uLandN, uBeds, uBurn, uWaves; uniform vec3 uDeep, uShallow, uHot0, uHot1, uHot2, uNeon; uniform float uGlint, uFarRough, uBurnOn, uPatchR, uLandT; uniform vec2 uPatchC;
    #define FINER 1.0
    struct Mat { vec3 c; float h; vec3 n; float r; float ao; };
    vec4 macro(vec2 uv) { return texture(uMats, vec3(uv, ${f1(LY.macro)})); }      // (from the layers, not from its own picture: some phones give a shader 13 and no more)
    #if STYLE == 4
    ${SF.GLSL_DECK}
    #endif
    float gPx = 1.0;      // units a pixel covers here
    #define HUE 0.30      // how much of its own colour the grain brings: where two stuffs meet, the layer between them would draw a line round every patch
    // the grain of a layer, f times round the world, over the baked colour: what this spot has more or less than the mean of its texel (uLandT: log2 of how many units that is). ax, ay: where its two sides point
    void grain(inout vec3 alb, inout vec3 n, inout float ao, vec2 p, float f, float l, float w, float up, vec3 ax, vec3 ay) {
      float z = log2(float(textureSize(uMats, 0).x) * f * KU), lod = z + log2(gPx); z += uLandT; if (lod > z - 0.05) return; vec3 u = vec3(p * (f * KU), l), v = vec3(u.xy, l + ${f1(LY.normals)}); vec4 b = textureLod(uMats, v, lod);
      vec3 c = toLin(textureLod(uMats, u, lod).rgb), m = max(toLin(textureLod(uMats, u, z).rgb), vec3(0.004)); const vec3 L3 = vec3(0.30, 0.59, 0.11); alb *= mix(vec3(1.0), clamp(mix(vec3(dot(c, L3) / dot(m, L3)), c / m, HUE), 0.30, 2.6), w); b.xy = (b.xy * 2.0 - 1.0) * (w * up); n += ax * b.x + ay * b.y; ao *= mix(1.0, b.w, w * 0.7);
    }
    const vec3 X = vec3(1.0, 0.0, 0.0), Y = vec3(0.0, 1.0, 0.0), Z = vec3(0.0, 0.0, 1.0);
    void stone(inout vec3 alb, inout vec3 n, inout float ao, vec3 p, vec3 w, float f, float k, float up) {      // from the sides it faces
      if (w.x * k > 0.04) grain(alb, n, ao, p.zy, f, 2.0, w.x * k, up, Z, Y); if (w.y * k > 0.04) grain(alb, n, ao, p.xz, f, 2.0, w.y * k, up, X, Z); if (w.z * k > 0.04) grain(alb, n, ao, p.xy, f, 2.0, w.z * k, up, X, Y);
    }
    bool isPad(ivec2 c) { return abs(cellAt(c).b * 40.0 - 3.0) < 0.5; }
    float padEdge(vec2 cp) {      // how far inside a pad or road (sf_ground.js)
      ivec2 c = ivec2(floor(cp + 0.5)); vec2 f = cp - vec2(c); bool in0 = isPad(c); float d = 1.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { if ((x == 0 && y == 0) || isPad(c + ivec2(x, y)) == in0) continue; vec2 q = max(abs(f - vec2(float(x), float(y))) - 0.5, 0.0); d = min(d, length(q)); }
      return (in0 ? d : -d) * 8.0;
    }
    // what things throw on the ground: four looks, each the mean of four texels
    float thrown(vec3 wp, vec3 G) {
      vec3 p = (uShadowVP1 * vec4(wp + G * 0.42, 1.0)).xyz * 0.5 + 0.5; vec2 e = abs(p.xy - 0.5); float k = 1.0 - smoothstep(0.43, 0.49, max(e.x, e.y)); if (k <= 0.0 || p.z > 0.999) return 1.0;
      vec2 c = uShadowR1.xy + p.xy * uShadowR1.zw, t = uShadowR1.zw * uShadowTexel.y; float z = p.z - 0.00045;
      return mix(1.0, (texture(uShadowMap, vec3(c + vec2(0.35, 0.80) * t, z)) + texture(uShadowMap, vec3(c + vec2(-0.80, 0.35) * t, z)) + texture(uShadowMap, vec3(c + vec2(-0.35, -0.80) * t, z)) + texture(uShadowMap, vec3(c + vec2(0.80, -0.35) * t, z))) * 0.25, k);
    }
    void main() {
      #ifdef HOLE
        { vec2 q = abs(vWorldPos.xz - uPatchC); float pe = max(q.x, q.y); if (pe < uPatchR - min(fwidth(pe) * 1.5, 4.0)) discard; }      // HIGH: the near mesh draws this (sf_ground.js); they overlap by a pixel and a half (C47)
      #endif
      vec3 wp = vWorldPos, G = normalize(vNormal), V = uCamPos - wp; float dist = length(V); V /= dist; vec2 wuv = cellUv(wp), cp = wuv * 256.0 - 0.5; vec3 dx = dFdx(wp), dy = dFdy(wp); gPx = sqrt(max(length(dx), 1e-4) * max(length(dy), 1e-4));
      vec4 a = texture(uLandC, wuv), b = texture(uLandN, wuv); vec3 alb = a.rgb * a.rgb, em = vec3(0.0), n = vec3(0.0); float ao = a.a, rough = b.z, kind = b.w, sun = texture(uLandS, wuv).r, near = 1.0 - smoothstep(250.0, 430.0, dist), sea = wp.y < WATER_Y ? 1.0 : 0.0, wd = 0.0, dug = 0.0, metal = 0.0;
      vec3 N; N.xz = b.xy * 2.0 - 1.0; N.y = sqrt(max(1.0 - dot(N.xz, N.xz), 0.03)); if (sea > 0.0) { wd = -log(max(ao, 0.004)) / 0.24; ao = 1.0; }

      #if STYLE == 4
        // Darkworld: the deck itself, but where it was torn open or a road runs over it
        { vec3 lm; float own; Mat m = deck(wp, V, dist, dx, dy, lm, own); float k = 1.0 - max(smoothstep(0.62, 0.78, kind), smoothstep(0.30, 0.10, kind)); alb = mix(alb, m.c, k); n += m.n * (0.62 * k); rough = mix(rough, m.r, k); ao *= mix(1.0, m.ao, 0.7 * k); em = lm * k; metal = 0.35 * k * near; dug = 1.0 - k; }
      #endif
      // ---- grain, as far as a pixel can show it
      if (near > 0.0) {
        float steep = 1.0 - G.y;
        if (kind > 0.68) {      // rock, and what lies loose under it
          float r = smoothstep(0.78, 0.94, kind); vec3 w = clamp((abs(G) - 0.45) / 0.55, 0.0, 1.0); w = w * w; w /= max(w.x + w.y + w.z, 1e-3);
          if (r < 1.0) grain(alb, n, ao, wp.xz, 118.0, steep > 0.06 ? ${f1(LY.scree)} : 1.0, near * (1.0 - r), 0.8, X, Z);
          if (r > 0.0) {
            if (steep > 0.10) {      // on a wall the picture from above is drawn out: the beds of the rock are looked up where they are
              float by = wp.y + BEDWARP(macro(wuv)), y0 = (by - ${f1(SF.BEDS.Y0)}) / ${f1(SF.BEDS.H)}, tall = sqrt(max(1.0 - G.y * G.y, 0.0)) / max(G.y, 0.15), lo = log2(max(tall * 3.55 * exp2(uLandT), 1.0)), hi = log2(max(gPx * 3.55, 1.0));
              if (hi < lo) alb *= mix(vec3(1.0), clamp((textureLod(uBeds, vec2(y0, 0.5), hi).rgb + 0.01) / (textureLod(uBeds, vec2(y0, 0.5), lo).rgb + 0.01), 0.35, 2.4), r * near * 0.85);
            }
            { float k = smoothstep(0.24, 0.46, steep) * r * near; N = normalize(mix(N, G, 0.55 * k)); ao = mix(ao, max(ao, 0.78), k); }      // (seen from above its gullies hang down a wall like a curtain and its cracks are blotches: there the stone's own grain counts for more)
            stone(alb, n, ao, wp, w, 44.0, r * near, 1.1); if (dist < 220.0) stone(alb, n, ao, wp, w, 171.0, r * (1.0 - smoothstep(130.0, 220.0, dist)), 1.0);
          }
        }
        #if STYLE < 4
        else if (kind > 0.30) {      // what grows, snow, crust, a shell; sand and what stands
          float t = smoothstep(0.46, 0.56, kind);
          #if STYLE == 1
            // the ridges the wind cuts lie on level ground, along the wind; on a slope the snow is soft. In the ice where it lies bare: cracks in three depths, white because the sun gets into them
            if (t < 1.0) grain(alb, n, ao, vec2(74.0 * wp.x + 55.0 * wp.z, 74.0 * wp.z - 55.0 * wp.x) / 92.2, 92.2, 0.0, near * (1.0 - t) * mix(0.75, 0.12, smoothstep(0.012, 0.075, steep)), 0.62, vec3(0.803, 0.0, 0.597), vec3(-0.597, 0.0, 0.803));
            if (t > 0.0) {
              vec2 o = -V.xz / max(V.y, 0.30); float z = log2(float(textureSize(uMats, 0).x) * 61.0 * KU), lod = max(z + log2(gPx), 0.0), c = textureLod(uMats, vec3(wp.xz * (61.0 * KU), 3.0), lod).a * 0.85 + textureLod(uMats, vec3(rotI(wp.xz + o * 0.45, 43.0, 29.0), 3.0), lod).a * 0.42 + textureLod(uMats, vec3(rotI(wp.xz + o * 1.5, -17.0, 31.0), 3.0), lod).a * 0.24, m = textureLod(uMats, vec3(0.5, 0.5, 3.0), 10.0).a * 1.51;
              alb = max(mix(alb, vec3(0.50, 0.66, 0.76), (c - m) * t * near * (0.30 + 0.70 * smoothstep(0.10, 0.90, dot(uSunCol, vec3(0.21, 0.72, 0.07)) * max(uSun1Dir.y, 0.0) * 2.0))), vec3(0.004));
            }
          #else
            if (t < 1.0) grain(alb, n, ao, wp.xz, 92.0, 0.0, near * (1.0 - t) * 0.75, 0.62, X, Z); if (t > 0.0) grain(alb, n, ao, wp.xz, STYLE == 2 ? 64.0 : 230.0, 3.0, near * t * (STYLE == 2 ? 0.8 : 0.35), 0.4, X, Z);
          #endif
        }
        #endif
        if (dist < 46.0) { float k = (1.0 - smoothstep(22.0, 46.0, dist)) * (STYLE == 1 && kind < 0.9 ? mix(1.0, 0.12, smoothstep(0.012, 0.075, steep)) : 1.0), l = kind > 0.9 ? 2.0 : kind > 0.68 ? 1.0 : kind > 0.5 || kind < 0.3 ? 3.0 : ${'STYLE == 1 || STYLE == 4 ? 0.0 : 1.0'}; vec4 q = textureLod(uMats, vec3(abs(G.y) > 0.6 ? rotI(wp.xz, 287.0, 435.0) : rotI(vec2(wp.x + wp.z, wp.y), 287.0, 435.0), l + ${f1(LY.normals)}), log2(float(textureSize(uMats, 0).x) * 521.0 * KU * gPx)); alb *= mix(1.0, 0.55 + 0.55 * q.w, k * 0.8); n.xz += (q.xy * 2.0 - 1.0) * (k * (STYLE == 3 ? 0.10 : 0.45)); }      // right in front of the ship
      }

      // ---- pads, quays and roads: edges, joints and lines are finer than the picture
      float pad = 0.0; vec3 lamps = vec3(0.0);
      if (kind < 0.36 && dist < 760.0) {
        float padD = kind < 0.008 ? 8.0 : padEdge(cp); pad = smoothstep(-0.5, 0.5, padD / max(gPx, 0.03)) * (1.0 - smoothstep(560.0, 760.0, dist));
        if (pad > 0.0) {
          float fine2 = macro(rotI(wp.xz, 37.0, -23.0)).g; ivec2 ci = ivec2(floor(cp + 0.5)); vec4 ce = cellAt(ci); float code = floor(ce.a * 255.0 + 0.5); vec3 conc = STYLE == 4 ? vec3(0.060, 0.062, 0.070) : vec3(0.165, 0.160, 0.148), pc = mix(conc, alb, smoothstep(0.8, 2.2, padD)), pn = vec3(0.0); float po = 1.0;
          if (near > 0.0) grain(pc, pn, po, wp.xz, 96.0, 4.0, near, 0.8, X, Z);
          vec3 paint = vec3(0.0); float pk = 0.0, aa = clamp(gPx * 0.18, 0.002, 0.5);
          if (code > 0.5 && code < 250.0) {      // road: asphalt, dashed centre line, edge lines
            bool alongX = code < 100.0; float w = floor(mod(code, 100.0) / 20.0), off = mod(mod(code, 100.0), 20.0) * 0.5 - 4.5, lat = (alongX ? cp.y - float(ci.y) : cp.x - float(ci.x)) + off, lon = alongX ? cp.x : cp.y, hw = w * 0.5;
            pc = mix(pc, vec3(0.046) * (0.6 + 0.9 * fine2), smoothstep(hw - 0.12, hw - 0.18, abs(lat))); float c1 = (1.0 - smoothstep(0.025, 0.025 + aa, abs(lat))) * step(fract(lon * 0.5), 0.55), e1 = 1.0 - smoothstep(0.018, 0.018 + aa, abs(abs(lat) - (hw - 0.28)));
            paint = mix(vec3(0.55, 0.55, 0.50), vec3(0.62, 0.40, 0.06), step(e1, c1)); pk = max(c1, e1) * 0.75;
          } else {      // open pad: landing circles, hatched boxes, taxi lines
            vec2 bl = floor(cp / 8.0), f = cp - (bl + 0.5) * 8.0; float r = hash12(mod(bl, 32.0) + 3.0), d = length(f), line = 0.0;
            if (r > 0.62) { line = 1.0 - smoothstep(0.035, 0.035 + aa, abs(d - 2.3)); line = max(line, (1.0 - smoothstep(0.03, 0.03 + aa, abs(abs(f.x) - 0.45))) * step(abs(f.y), 0.9)); line = max(line, (1.0 - smoothstep(0.03, 0.03 + aa, abs(f.y))) * step(abs(f.x), 0.45)); }
            else if (r > 0.34) { vec2 q = abs(f); float bx = max(q.x, q.y); line = 1.0 - smoothstep(0.03, 0.03 + aa, abs(bx - 2.6)); line = max(line, step(bx, 2.6) * step(2.2, bx) * smoothstep(0.4, 0.5, abs(fract((f.x + f.y) * 1.6) - 0.5) * 2.0 - 0.1) * 0.7); }
            else line = (1.0 - smoothstep(0.03, 0.03 + aa, abs(f.x))) * step(fract(cp.y), 0.6);
            paint = r > 0.62 ? vec3(0.60, 0.40, 0.06) : vec3(0.50, 0.36, 0.08); pk = line * 0.6;
          }
          pk *= smoothstep(0.26, 0.50, fine2) * smoothstep(0.55, 0.75, padD) * (1.0 - smoothstep(350.0, 760.0, dist)); pc = mix(pc, paint, pk);
          { float px = max(gPx, 0.02), kr = clamp((0.42 - padD) / px + 0.5, 0.0, 1.0), gap = 1.0 - clamp((abs(padD - 0.46) - 0.035) / px + 0.5, 0.0, 1.0); pc = mix(pc, pc * 1.45 + 0.012, kr * 0.75); pc *= 1.0 - 0.55 * gap; }      // kerb stones, a joint behind them
          pc = mix(pc, pc * vec3(0.30, 0.36, 0.28), smoothstep(-0.08, -0.22, wp.y) * 0.85);      // quay wall, weed at the water
          lamps = (paint.b < paint.r * 0.5 ? uNeon.zyx : uNeon) * (pk * pad * 3.2); alb = mix(alb, pc, pad); n = mix(n, pn, pad); N = normalize(mix(N, Y, pad)); rough = mix(rough, 0.82, pad); ao = mix(ao, max(ao, 0.6) * po, pad); em *= 1.0 - pad;
        }
      }

      // ---- what the war has done to it: soot, and rock that glows where it was cut
      vec3 emis = vec3(0.0);
      if (uBurnOn > 0.5) {
        vec2 burn = texture(uBurn, wuv).rg; float heat = burn.r; if (burn.g > 0.004) { float ash = clamp(burn.g * (0.45 + 0.75 * macro(rotI(wp.xz, 37.0, -23.0)).g), 0.0, 0.80) * mix(0.75, 0.30, smoothstep(0.6, 0.9, kind)); alb = mix(alb, alb * vec3(0.30, 0.26, 0.25) + 0.002, ash); }
        if (heat > 0.012) heat *= 1.0 - smoothstep(3.0, 14.0, wp.y - texture(uDynTex, wuv).a);      // it glows at the height of what melted
        if (heat > 0.012) {
          vec3 w = abs(G), q = wp + vec3(uTime * 0.05, 0.0, uTime * 0.035) * heat; vec2 u = w.y > 0.62 ? q.xz : w.x > w.z ? q.zy : q.xy; float lod = log2(float(textureSize(uMats, 0).x) * 58.0 * KU * gPx); vec4 c1 = textureLod(uMats, vec3(u * (58.0 * KU), 5.0), lod); float h = c1.a;
          if (dist < 240.0) h = mix(h, clamp(h * 0.66 + textureLod(uMats, vec3(u * (203.0 * KU), 5.0), lod + 1.8).a * 0.50, 0.0, 1.0), 1.0 - smoothstep(110.0, 240.0, dist));
          vec3 bc = floor(wp * 0.62 + 0.37); float block = hash12(mod(bc.xz, 1270.0) + bc.y * 17.0), hot = heat * 0.90 + (block - 0.5) * 0.20 * smoothstep(0.02, 0.2, heat) - h * (1.10 - 0.06 * heat), k = smoothstep(0.02, 0.16, heat); alb = mix(alb, toLin(c1.rgb) * 0.75, k); rough = mix(rough, 0.8, k);
          float t = clamp(hot * 1.75 + 0.10 * sin(uTime * 2.3 + wp.x * (90.0 * KW) + wp.z * (70.0 * KW)) * heat, 0.0, 1.0); emis = mix(uHot0, uHot1, smoothstep(0.10, 0.55, t)); emis = mix(emis, uHot2, smoothstep(0.60, 1.05, t)); emis = emis * smoothstep(0.0, 0.20, t) + uHot0 * 0.13 * heat * k * max(1.25 - h * 1.5, 0.0); em *= 1.0 - k; lamps *= 1.0 - k;
        }
      }

      // ---- light: the same as shade() of sf_light.js, but what the picture knows already is not asked again
      // in the shade the grain has to show by the sky alone (sf_ground.js): faces that look to the brighter half of it are lighter
      { float shady = (1.0 - smoothstep(0.02, 0.28, sun * max(dot(G, uSun1Dir), 0.0))) * (1.0 - pad); vec3 b0 = N, l2 = normalize(vec3(uSun1Dir.x, 0.75, uSun1Dir.z)); N = normalize(N + n * (1.0 + 0.6 * shady)); ao = min(ao * mix(1.0, (0.42 + 0.98 * max(dot(N, l2), 0.0)) / (0.42 + 0.98 * max(dot(b0, l2), 0.0)), shady * 0.85), 1.2); }
      float rr = min(1.0, sqrt(rough * rough + uFarRough * smoothstep(60.0, 420.0, dist))); rr = clamp(rr, 0.05, 1.0);
      if (uWet > 0.0) wetted(alb, rr, N, metal, G, wp, ao);
      float nl = max(dot(N, uSun1Dir), 0.0), v1 = sun; if (uShadowsEnabled == 0) v1 = 1.0; else if (nl * sun > 0.004) v1 *= thrown(wp, G);
      float nv = max(dot(N, V), 0.02), ar = max(rr * rr, 0.012); vec3 H = normalize(uSun1Dir + V), F0 = mix(vec3(0.04), alb, metal), F = F0 + (1.0 - F0) * pow(1.0 - clamp(dot(H, V), 0.0, 1.0), 5.0), dif = alb * (1.0 - metal), A = normalize(N + (N - G) * 1.1);
      vec3 col = uSunCol * v1 * nl * (dif + F * min(ggx(max(dot(N, H), 0.0), ar) * 0.25 / mix(nv, 1.0, 0.35), 24.0)) + uSun2Col * ((0.3 + 0.7 * sun) * max(dot(N, uSun2Dir), 0.0)) * dif;
      vec3 R = reflect(-V, N), mir; if (rr < 0.30) mir = envRefl(vec3(R.x, abs(R.y), R.z), rr); else mir = envSoft(normalize(mix(R, N, rr * rr * 0.5)));
      col += (dif * ambient(A) + envPart(F0, rr, nv) * mir) * ao + dif * uSunCol * (v1 * nl * 0.11); if (uLightCount > 0) col += dif * pointLights(wp, N); if (uBurnOn > 0.5) col += dif * lavaLight(wp, N); col += emis + em + lamps;
      #if STYLE == 1 || STYLE == 3
      // snow and frost sparkle: grains that catch the sun, each for a narrow range of eye directions
      if (uGlint > 0.0 && dist < 120.0 && sun > 0.2) {
        vec2 gq = wp.xz * (18432.0 * KU) + 3.0 * wp.y, gi = mod(floor(gq), 18432.0); float gr = hash12(gi); if (gr > 0.80) { float gd = length(fract(gq) - 0.5 - (vec2(hash12(gi + 17.0), hash12(gi + 41.0)) - 0.5) * 0.6), flash = pow(max(1.0 - abs(fract(gr * 13.0 + dot(V, vec3(3.1, 1.7, 2.3)) * 2.2) - 0.5) * 2.0, 0.0), 9.0); col += uSunCol * (uGlint * 0.55 * flash * (1.0 - smoothstep(0.05, 0.16, gd)) * (1.0 - smoothstep(50.0, 120.0, dist)) * (1.0 - pad) * v1 * nl); }
      }
      #endif
      // ---- under water: light nets, then absorption along the way down and up (red goes first)
      if (wd > 0.0) {
        if (dist < 260.0 && wd < 6.0) { float ca = min(texture(uWaves, rotI(wp.xz, 150.0, 41.0) + uTime * 0.021).b, texture(uWaves, rotI(wp.xz, 121.0, -77.0) - uTime * 0.017).b); col *= 0.85 + 1.6 * smoothstep(0.42, 0.95, ca) * exp(-wd * 0.55) * (1.0 - smoothstep(120.0, 260.0, dist)); }
        float path = wd * (1.0 + 1.0 / max(V.y, 0.22)); vec3 T = exp(-path * vec3(0.52, 0.135, 0.105)), body = mix(uShallow, uDeep, 1.0 - exp(-wd * 0.24)) * (uWaterSky + uWaterSun); col = col * T + body * (1.0 - T);
      }
      col = mix(col, vHaze.rgb, vHaze.a); if (uFogOn > 0.5) { float e = smoothstep(uFogFar * 0.72, uFogFar, dist); if (e > 0.0) col = mix(col, SKY_OR_LAND(-V), e); }
      gl_FragColor = vec4(col, 1.0);
    }`;

  // the sun on the ground: past the land (the planes of sf_fields.js) and through the clouds, at the height the ground has there
  const SUN_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uLightTex; uniform highp sampler3D uCloudLight; uniform vec4 uCloudVol, uCloudK; uniform vec3 uSun1Dir; uniform float uSunSoft, uShade;
    ${SF.GLSL_CELL}
    void main() {
      vec2 cp = vUv * 256.0 - 0.5, s = texture(uLightTex, vUv).rg; float y = meshY(cp), v = smoothstep(-3.4 - 2.4 * s.g * uSunSoft / max(1.0 - uSun1Dir.y * uSun1Dir.y, 0.1), -0.75, y - s.r);
      if (uCloudVol.y > 0.0 && v > 0.0) { vec2 p = vec2(-cp.x, cp.y) * 8.0 + uSun1Dir.xz * ((uCloudVol.x - max(y, 0.0)) / max(uSun1Dir.y, 0.06)); float b = 1.0 - uShade * (1.0 - pow(textureLod(uCloudLight, vec3((p - uCloudVol.zw) / 2048.0, 0.03), 0.0).r, 60.0 * uCloudK.x * 0.45)); v *= mix(b, 1.0, smoothstep(uCloudVol.x, uCloudVol.x + uCloudVol.y * 0.5 + 1.0, y)); }
      gl_FragColor = vec4(v, 0.0, 0.0, 1.0);
    }`;

  class Lowland {
    constructor(renderer) {
      this.renderer = renderer; this.on = false; this.jobs = []; this.mats = {}; this.sun = new THREE.Vector3(); this.key = ''; this.stale = 0; this.late = null; this.part = 0; this.fresh = true; this.N = 0; const v = (x) => ({ value: x });
      this.U = { uLandC: v(null), uLandN: v(null), uLandS: v(null), uBurnOn: v(0), uLandT: v(0) }; this.piece = { uGeoA: v(null), uGeoB: v(null), uGeoT: v(new THREE.Vector4()), uBakeN: v(FINE[0]) };
      this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    }
    // LOW and HIGH have the pictures, ULTRA reckons every pixel anew
    set(on) {
      const N = on ? FINE[SF.gfx.quality.ground] : 0; if (N === this.N) return; this.N = N; this.on = on; const U = this.U;
      { for (const k of ['rt', 'tile', 'sunny']) if (this[k]) { this[k].dispose(); this[k] = null; } U.uLandC.value = U.uLandN.value = U.uLandS.value = null; } if (!on) return; this.piece.uBakeN.value = N; U.uLandT.value = Math.log2(2048 / N);
      const an = Math.min(4, this.renderer.capabilities.getMaxAnisotropy()), rt = this.rt = new THREE.WebGLMultipleRenderTargets(N, N, 2, { depthBuffer: false });
      rt.texture.forEach((t, i) => { t.type = THREE.UnsignedByteType; t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = false; t.anisotropy = i ? Math.min(2, an) : an; });
      const s = PIECE + 2 * EDGE, T = this.tile = new THREE.WebGLMultipleRenderTargets(s, s, 2, { depthBuffer: false }); T.texture.forEach((t, i) => { t.type = i ? THREE.UnsignedByteType : THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; });
      this.sunny = new THREE.WebGLRenderTarget(SUN, SUN, { depthBuffer: false, format: THREE.RedFormat, type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      U.uLandC.value = rt.texture[0]; U.uLandN.value = rt.texture[1]; U.uLandS.value = this.sunny.texture; this.piece.uGeoA.value = T.texture[0]; this.piece.uGeoB.value = T.texture[1]; this.all();
    }
    // the shader that bakes: HIGH's own (sf_ground.js), one for each kind of world
    mat(style) {
      if (this.mats[style]) return this.mats[style]; const base = SF.terrainMaterial().uniforms, T = SF.gfx.tex;
      return this.mats[style] = new THREE.ShaderMaterial({ uniforms: Object.assign({}, base, this.piece, { uMacro: { value: T.macro } }), defines: { BAKE: 1, STYLE: style }, vertexShader: FSVS, fragmentShader: SF.gfx.GLSL_COMMON + SF.GLSL_CELL + SF.GLSL_K + SF.GLSL_LAND + '\n' + SF.GROUND_FS, depthTest: false, depthWrite: false });
    }
    sunMat() {
      if (this.mSun) return this.mSun; const G = SF.gfx, U = G.U; return this.mSun = new THREE.ShaderMaterial({ uniforms: { uCellTex: { value: G.fields.cellTex }, uLightTex: U.uLightTex, uCloudLight: U.uCloudLight, uCloudVol: U.uCloudVol, uCloudK: U.uCloudK, uSun1Dir: U.uSun1Dir, uSunSoft: U.uSunSoft, uShade: G.dynMat.uniforms.uShade }, vertexShader: FSVS, fragmentShader: SUN_FS, depthTest: false, depthWrite: false });
    }
    ready(style) { if (SF.gfx.quality.ground < 2) { this.mat(style); this.sunMat(); } }      // (made before the first picture, so that gfx.handOver finds them)
    all() { const N = this.N; this.jobs.length = 0; for (let y = 0; y < N; y += PIECE) for (let x = 0; x < N; x += PIECE) this.jobs.push([x, y, PIECE, PIECE]); this.fresh = true; this.late = null; }
    // cells that have changed, and the relief of what lies round them; once more when the shore and the openness of the place are known anew (sf_fields.js waits a tenth of a second)
    dirty(x0, y0, w, h) {
      if (!this.on) return; if (w >= 128 || h >= 128) return this.all(); const N = this.N, k = N / 256, m = 5, j = [(x0 - m) * k, (y0 - m) * k, (w + 2 * m) * k, (h + 2 * m) * k]; this.jobs.push(j); const L = this.late, near = L && Math.abs(L[0] - j[0]) < PIECE && Math.abs(L[1] - j[1]) < PIECE;
      if (!near) this.late = j.slice(); else { const x = Math.min(L[0], j[0]), y = Math.min(L[1], j[1]); this.late = [x, y, Math.max(L[0] + L[2], j[0] + j[2]) - x, Math.max(L[1] + L[3], j[1] + j[3]) - y]; } this.lateAt = root.performance.now() + 220;
    }
    pass(m, rt) { this.quad.material = m; this.renderer.setRenderTarget(rt); this.renderer.render(this.scene, this.cam); }
    bake(x, y, w, h) {      // texels
      const N = this.N, geo = SF.geology(), T = this.tile, R = this.rt; geo.loose(T, N, EDGE, x, y, w, h); this.piece.uGeoT.value.set(x - EDGE, y - EDGE, 1 / T.width, 1 / T.height); R.viewport.set(x, y, w, h); R.scissor.set(x, y, w, h); R.scissorTest = true; this.pass(this.mat(geo.W.style), R); R.scissorTest = false;
      this.renderer.getContext().flush();      // each piece goes to the card by itself: all 64 of HIGH in one go kept an Intel chip busy for more than two seconds, and Windows took the card away
    }
    // once a frame, after the fields and the relief (sf_terrain.js)
    update() {
      const G = SF.gfx, A = SF.app, geo = SF.geology(); this.set(G.quality.ground < 2 && !!geo.W && !(geo.world && geo.world.space)); if (!this.on) return; const N = this.N, r = this.renderer, prev = r.getRenderTarget(), ac = r.autoClear, now = root.performance.now(), d = G.U.uSun1Dir.value, once = this.fresh || G.cut || G.jump || (A && (A.sceneRunning || A.freeze));
      const key = geo.world.name + geo.W.style + (G.look && G.look.sky) + (G.U.uWet.value > 0 ? G.U.uWet.value.toFixed(1) : ''); if (key !== this.key || this.sun.distanceToSquared(d) > 1e-6) { const other = key !== this.key; this.key = key; this.sun.copy(d); const f = this.fresh; this.all(); this.fresh = f || other; }
      if (this.late && now > this.lateAt) { this.jobs.push(this.late); this.late = null; } r.autoClear = false; let big = 0, did = 0;
      // a new world at once (behind the loading screen); while somebody turns the hour, two pieces a picture, what is near the camera first; holes at once
      if (this.jobs.length > 2 && !this.fresh && this.jobs[0][2] === PIECE) { const c = A && A.persp ? A.persp.position : null, at = c ? [(-c.x / 8 + 0.5) * N / 256, (c.z / 8 + 0.5) * N / 256] : [0, 0], far = (j) => { const q = (a, b) => { const e = Math.abs(((a - b) % N + N) % N); return Math.min(e, N - e); }; return q(j[0] + j[2] / 2, at[0]) + q(j[1] + j[3] / 2, at[1]) + (j[2] < PIECE ? -1e6 : 0); }; this.jobs.sort((p, q) => far(p) - far(q)); }
      while (this.jobs.length && (this.fresh || big < N / 1024 || this.jobs[0][2] < PIECE)) {
        const [x0, y0, w0, h0] = this.jobs.shift(); if (w0 >= PIECE) big++; did++;
        for (let y = y0; y < y0 + h0;) { const yy = ((y % N) + N) % N, h = Math.min(PIECE, y0 + h0 - y, N - yy); for (let x = x0; x < x0 + w0;) { const xx = ((x % N) + N) % N, w = Math.min(PIECE, x0 + w0 - x, N - xx); this.bake(xx, yy, w, h); x += w; } y += h; }
      }
      if (did) this.stale = big || this.fresh ? 1 : this.stale || now + 160; if (this.stale && now > this.stale) this.mips();
      // the sun on it: a sixteenth in every picture (the clouds' shade walks slowly), all of it after a cut
      const m = this.sunMat(), S = this.sunny; if (once) { S.scissorTest = false; this.pass(m, S); } else { this.part = (this.part + 1) & 15; S.scissorTest = true; S.scissor.set(0, this.part * SUN / 16, SUN, SUN / 16); this.pass(m, S); S.scissorTest = false; }
      this.U.uBurnOn.value = SF.burn.marked ? 1 : 0; this.fresh = false; r.autoClear = ac; r.setRenderTarget(prev);
    }
    mips() { const gl = this.renderer.getContext(), st = this.renderer.state; for (const t of this.rt.texture) { st.bindTexture(gl.TEXTURE_2D, this.renderer.properties.get(t).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D); } st.unbindTexture(); this.stale = 0; }
  }
  let one = null; SF.lowland = () => one || (one = new Lowland(SF.gfx.renderer));
  SF.Lowland = Lowland;

  // the first so many corners of the index are the square of so many units round the middle: there HIGH leaves a hole for the near mesh, everywhere else the card may throw away what is hidden
  SF.lowRingsHole = (units) => { const k = Math.ceil(units / RINGS.step); return 4 * k * k * 6; };
  // the rings: every square of the grid once, from the middle outward, so that what is near hides what is far before anybody paints it
  SF.lowRings = function () {
    const { step, rings, n } = RINGS, P = [], I = [], h = n / 2;
    for (let r = 0; r < rings; r++) {
      const s = step * 2 ** r, at = P.length / 3, id = new Int32Array((n + 1) * (n + 1)).fill(-1); let c = 0;
      const v = (i, j) => { const k = j * (n + 1) + i; if (id[k] < 0) { id[k] = at + c++; P.push((i - h) * s, (j - h) * s, s); } return id[k]; }, quad = (i, j) => { const p = v(i, j), a = v(i + 1, j), b = v(i, j + 1), d = v(i + 1, j + 1); I.push(p, b, d, p, d, a); };      // split like the cells
      for (let k = r ? n / 4 : 0; k < h; k++) { const lo = h - 1 - k, hi = h + k; for (let i = lo; i <= hi; i++) { quad(i, lo); if (hi !== lo) quad(i, hi); } for (let j = lo + 1; j < hi; j++) { quad(lo, j); quad(hi, j); } }
    }
    return { pos: new Float32Array(P), idx: new Uint32Array(I), R: h * step * 2 ** (rings - 1), top: step * 2 ** (rings - 1), half: h };
  };
})(typeof window !== 'undefined' ? window : globalThis);
