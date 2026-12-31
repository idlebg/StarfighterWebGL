// sf_light.js — light that reaches things (run "everything finer"): the list of all small lights (engines, shots, fires,
// explosions, lava, lamps), the grid that lets a pixel find its few among many, and the shader side of shade, sun and
// lamps. Look only: reads the simulation, never writes it, never draws SF.rng. invented.
//
// HOW ANYTHING BECOMES A LIGHT (positions in scene units, any wrap copy; colour in linear light)
//   SF.gfx.lights.put(x, y, z, radius, r, g, b, power, x2, y2, z2)   for ONE frame: engines, bolts in flight, fires. Call it
//       every frame before gfx.update() (the 'frame' hook of a part, SF.addPart, is the right place). The last three numbers are optional: the other end of a long
//       light (a laser beam, a rocket's plume); the nearest point of the line then gives the light
//   const l = SF.gfx.lights.add({ x, y, z, radius, color: [r, g, b], power, life })   stays: with life (seconds) it fades out
//       and goes by itself, without it (lamps) until l.dead = true. Its fields may be changed at any time; move it by
//       writing x, y, z. x2, y2, z2 as above. flicker: 0..1 (torches), size: metres of the lamp itself (soft highlights)
//   SF.gfx.lights.clear()            a new map: every light with an end is gone (setPlanet calls it)
//   power 1 with colour 1, 1, 1 lights a wall at the middle of its radius about as bright as the shade of a clear day; an engine
//   has 1 to 2, a bolt 2 to 4, an explosion 6 to 20. radius: where it ends (nothing outside costs anything).
// NUMBERS   LOW: the 4 strongest. HIGH: the 12 strongest (seen from the camera: power x radius / distance).
//           ULTRA: 250, in a grid of 64 x 64 columns of 16 units around the camera, 16 a column (the strongest win), with a
//           highlight on smooth surfaces and the shadow of the land. The air (sf_air.js) glows with the 24 strongest.
//           sf_fx.js still writes uLightsPosRad / uLightsColor / uLightCount itself: those lights are taken in here as well,
//           and after gfx.update() the three uniforms hold the strongest 12 of all.
//
// HOW A SHADER ASKS (GLSL_COMMON; the material needs SF.gfx.sharedUniforms()):
//   ambient(N) · sunVis(wp, N) · pointLights(wp, N) · lavaLight(wp, N) · skyRefl(R) · shade(...)
//   #if SF_TIER > 0 / > 1 : what only HIGH / ULTRA gets. gfx sets the define in every ShaderMaterial whose text names it, also
//   in those made later, and again after a change of quality; no material has to care.
(function (root) {
  'use strict';
  const SF = root.SF;
  const TOP = 12, MAX = 250, CELL = 16, GRID = 64, PER = 16;
  SF.LIGHTS = { TOP, MAX, CELL, GRID, PER, BUDGET: [4, 12, MAX] };

  // ---- shader side -------------------------------------------------------------------------------------------
  // Texture units are short (16 a shader): this block takes 5 on LOW and HIGH, 9 on ULTRA. So one picture holds several things:
  //   uShadowMap  every cascade side by side (uShadowR0..2 = place and size of each)      uShadowBlk  its nearest depths, 1/4 size
  //   uDynTex     512, the whole world, new every frame: R, G light of fresh lava (near, wide), A how high that lava lies, B shade of the clouds on the
  //               ground along the sun's direction (0 dark .. 1 clear)
  //   uSkyTex     2048 x 320. Rows 64..319: the sky with its clouds (u = azimuth, v = sqrt(height)). Rows 0..63: eight balls of
  //               the surroundings, each blurred as a surface of roughness 1/8 .. 1 sees them, the land's light below
  //   uLData      the lamps, 256 wide: rows 0..2 place, colour, other end; from row 4 the grid, 4 texels a column
  //   uPrev       ULTRA: the last picture (linear light) with its depth in A; uGI: light thrown on by what the picture shows, A = how open
  SF.GLSL_LIGHT = /* glsl */`
    #ifndef SF_TIER
    #define SF_TIER 1
    #endif
    #define uCamPos cameraPosition
    #ifndef UONE
    #define UONE
    uniform int uOne;      // always 1. Where a loop ends at 12 * uOne the compiler cannot write its rounds out one after the other, which took it many seconds for every shader
    #endif
    uniform vec3 uAmbUp, uAmbDn, uLavaCol, uWaterSky, uWaterSun, uSH[9], uSE[9];
    uniform mat4 uShadowVP0, uShadowVP1;
    uniform highp sampler2DShadow uShadowMap;
    uniform vec4 uShadowTexel, uShadowR0, uShadowR1;
    uniform int uShadowsEnabled, uLightCount;
    uniform sampler2D uLightTex, uShoreTex, uDynTex;      // (uSkyTex: GLSL_SKY)
    uniform vec4 uLightsPosRad[${TOP}];
    uniform vec4 uLightsColor[${TOP}];
    uniform float uDetail, uCloudAmt, uSunSoft, uWet; uniform vec4 uCloudVol, uFlash;
    #if SF_TIER > 1
    uniform highp sampler2D uLData, uPrev, uShadowBlk; uniform sampler2D uGI;
    uniform vec4 uLGridO;      // column 0, 0 in columns of the world; z: 1 = there are lights
    uniform mat4 uShadowVP2, uPrevVP; uniform vec4 uShadowR2, uShadowE, uPrevK;      // half sizes of the cascades (units), w: number of the frame; 1 / size, z: 1 = the last picture is there
    uniform vec3 uSunX, uSunY;
    #endif

    // the alpha of the scene's picture: how much of its pixel a leaf covers (a, up to 1), and over 1 how it dances in the wind: there sf_taa.js trusts the frames before less, or leaves near by smear
    #if SF_TIER > 1
      #define RESTLESS(a, p) ((a) > 0.99 ? 1.0 + 0.8 * (1.0 - smoothstep(14.0, 75.0, distance(p, uCamPos))) : (a))
    #else
      #define RESTLESS(a, p) (a)
    #endif
    vec3 toLin(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
    // scene (X, Z) -> world uv; texel centres of the 256² maps sit on the height vertices
    vec2 cellUv(vec3 wp) { return (vec2(-wp.x, wp.z) / ${SF.CELL.toFixed(1)} + 0.5) / 256.0; }

    #if SF_TIER > 1
    // noise that differs from pixel to pixel and from frame to frame: what it leaves is averaged over time (sf_taa.js)
    float dither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uShadowE.w, vec2(0.06711056, 0.00583715)))); }
    vec2 vogel(int i, float n, float a) { float r = sqrt((float(i) + 0.5) / n), q = float(i) * 2.39996323 + a; return vec2(cos(q), sin(q)) * r; }
    // a shadow as wide as the sun's disc makes it: first how far away the caster is, then a disc of looks of that size.
    // p: place in the cascade, R: the cascade in the atlas, E: its half size, D: its depth, n: noise 0..1
    float softShadow(vec3 p, vec4 R, float E, float D, vec3 N, float n) {
      float tx = 1.0 / float(textureSize(uShadowMap, 0).y), u = 2.0 * E, find = min(uSunSoft * 110.0, E * 0.16) / u, zb = 0.0, w = 0.0;
      vec2 g = clamp(vec2(dot(N, uSunX), dot(N, uSunY)) / max(dot(N, uSun1Dir), 0.10), -5.0, 5.0) * (u / D);      // the surface's own tilt toward the sun
      float bias = E * 0.0011 / D + tx * u / D, b4 = bias + (abs(g.x) + abs(g.y)) * tx * 4.0; n *= 6.2831853;
      for (int i = 0; i < 12 * uOne; i++) { vec2 o = vogel(i, 12.0, n) * find; float z = textureLod(uShadowBlk, R.xy + clamp(p.xy + o, 0.004, 0.996) * R.zw, 0.0).r; if (z < p.z + dot(o, g) - b4) { zb += z; w += 1.0; } }
      if (w < 0.5) return 1.0;
      float r = clamp((p.z - zb / w) * D * uSunSoft / u, tx * 1.4, find), s = 0.0;
      for (int i = 0; i < 16 * uOne; i++) { vec2 o = vogel(i, 16.0, n) * r; s += textureGrad(uShadowMap, vec3(R.xy + clamp(p.xy + o, 0.002, 0.998) * R.zw, p.z + dot(o, g) - bias), vec2(0.0), vec2(0.0)); }      // (textureGrad: Chrome turns it into the plain lookup that needs no neighbours)
      return s / 16.0;
    }
    // small things on the ground (grass, stones, rivets) stand in no shadow map: ten looks toward the sun through the last picture
    float contact(vec3 wp, vec3 N, float n) {
      if (uPrevK.z < 0.5) return 1.0;
      vec4 q0 = uPrevVP * vec4(wp + N * 0.03, 1.0); float z0 = q0.w; if (z0 > 300.0 || z0 < 0.3) return 1.0;
      float L = clamp(z0 * 0.05, 0.25, 7.0); vec4 dq = uPrevVP * vec4(uSun1Dir * L, 0.0);
      for (int i = 0; i < 10 * uOne; i++) {
        float t = (float(i) + 0.25 + 0.75 * n) * 0.1; vec4 q = q0 + dq * t; vec2 uv = q.xy / q.w * 0.5 + 0.5; if (abs(uv.x - 0.5) > 0.5 || abs(uv.y - 0.5) > 0.5) break;
        float d = q.w - textureLod(uPrev, uv, 0.0).a; if (d > z0 * 0.004 + 0.012 && d < L * 0.45 + z0 * 0.008) return clamp(t * 1.5 - 0.35, 0.0, 1.0) * (1.0 - smoothstep(180.0, 300.0, z0)) + smoothstep(180.0, 300.0, z0);
      }
      return 1.0;
    }
    #endif
    float pcf(vec4 R, vec3 sc, float t) {
      float z = sc.z; vec2 k = R.zw * t, c = R.xy + clamp(sc.xy, 0.002, 0.998) * R.zw; float s = texture(uShadowMap, vec3(c, z)) * 2.0;
      s += texture(uShadowMap, vec3(c + vec2(0.9, 0.35) * k, z)) + texture(uShadowMap, vec3(c + vec2(-0.35, 0.9) * k, z));
      s += texture(uShadowMap, vec3(c + vec2(-0.9, -0.35) * k, z)) + texture(uShadowMap, vec3(c + vec2(0.35, -0.9) * k, z));
      s += texture(uShadowMap, vec3(c + vec2(1.7, -1.2) * k, z)) + texture(uShadowMap, vec3(c + vec2(1.2, 1.7) * k, z));
      s += texture(uShadowMap, vec3(c + vec2(-1.7, 1.2) * k, z)) + texture(uShadowMap, vec3(c + vec2(-1.2, -1.7) * k, z));
      return s * 0.1;
    }
    // the sun over the land alone: the height of its shadow (R of uLightTex) and how far away the ridge is that throws it (G):
    // sharp at its foot, wide a kilometre behind it. And the clouds: their shade slides over land and sea
    float gLift = 0.0;      // (ground drawn deeper than the land these heights know, sf_ground.js: so much is not shade)
    float landSun(vec3 wp) {
      vec2 s = texture(uLightTex, cellUv(wp)).rg; float v = smoothstep(-3.4 - 2.4 * s.g * uSunSoft / max(1.0 - uSun1Dir.y * uSun1Dir.y, 0.1), -0.75, wp.y + gLift - s.r);
      if (uCloudAmt > 0.02 && v > 0.0) { vec2 d = uSun1Dir.xz * (max(wp.y, 0.0) / max(uSun1Dir.y, 0.06)); v *= mix(texture(uDynTex, cellUv(vec3(wp.x - d.x, 0.0, wp.z - d.y))).b, 1.0, smoothstep(uCloudVol.x, uCloudVol.x + uCloudVol.y * 0.5 + 1.0, wp.y)); }      // over the clouds the sun is out
      return v;
    }
    // x = sun 1, y = sun 2: land and clouds x object cascades
    vec2 sunVis(vec3 wp, vec3 N) {
      if (uShadowsEnabled == 0) return vec2(1.0);
      float v = landSun(wp); vec2 res = vec2(v, 0.3 + 0.7 * v); if (v < 0.01) return res;
      float o = 1.0; vec3 p0 = (uShadowVP0 * vec4(wp + N * 0.07 * uShadowTexel.w, 1.0)).xyz * 0.5 + 0.5, p1 = (uShadowVP1 * vec4(wp + N * 0.42, 1.0)).xyz * 0.5 + 0.5;
      vec2 e0 = abs(p0.xy - 0.5), e1 = abs(p1.xy - 0.5);
      float k0 = uShadowTexel.z * (1.0 - smoothstep(0.42, 0.485, max(e0.x, e0.y))), k1 = 1.0 - smoothstep(0.43, 0.49, max(e1.x, e1.y));
    #if SF_TIER > 1
      float n = dither(), m = fract(n * 7.13 + 0.37);      // one cascade a pixel; where two meet, the noise picks
      if (m < k0) { if (p0.z < 0.999) o = softShadow(p0, uShadowR0, uShadowE.x, ${(2 * 260).toFixed(1)}, N, n); }
      else if (m < k1) { if (p1.z < 0.999) o = softShadow(p1, uShadowR1, uShadowE.y, uShadowTexel.y, N, n); }
      else { vec3 p2 = (uShadowVP2 * vec4(wp + N * 0.9, 1.0)).xyz * 0.5 + 0.5; vec2 e2 = abs(p2.xy - 0.5); float k2 = 1.0 - smoothstep(0.43, 0.49, max(e2.x, e2.y)); if (k2 > 0.0 && p2.z < 0.999) o = mix(1.0, softShadow(p2, uShadowR2, uShadowE.z, uShadowTexel.y, N, n), k2); }
      if (o > 0.01 && uShadowTexel.w > 0.5) o = min(o, contact(wp, N, n));
    #else
      if (k1 > 0.0 && k0 < 1.0 && p1.z < 0.999) o = mix(1.0, pcf(uShadowR1, vec3(p1.xy, p1.z - 0.00045), uShadowTexel.y), k1);
      if (k0 > 0.0 && p0.z < 0.999) o = mix(o, pcf(uShadowR0, vec3(p0.xy, p0.z - 0.00022 * uShadowTexel.w), uShadowTexel.x), k0);
    #endif
      return res * vec2(o, mix(1.0, o, 0.5));
    }
    // light of the sky and of the lit ground on a surface facing N: the world's own sky, gathered by SF.skyLight (sf_sky.js)
    vec3 ambient(vec3 N) {
      return max(uSH[0] + uSH[1] * N.y + uSH[2] * N.z + uSH[3] * N.x + uSH[4] * (N.x * N.y) + uSH[5] * (N.y * N.z) + uSH[6] * (3.0 * N.z * N.z - 1.0) + uSH[7] * (N.x * N.z) + uSH[8] * (N.x * N.x - N.y * N.y), 0.0) + uFlash.w * vec3(0.55, 0.66, 1.05) * (0.7 + 0.3 * N.y);      // (and the lightning: sf_weather.js)
    }
    // the surroundings as rough stone, soil or a wall mirrors them, without a look at the picture: the same nine numbers as ambient(), but of the sky as it is, not of the shade we want
    vec3 envSoft(vec3 R) { return max(uSE[0] + uSE[1] * R.y + uSE[2] * R.z + uSE[3] * R.x + uSE[4] * (R.x * R.y) + uSE[5] * (R.y * R.z) + uSE[6] * (3.0 * R.z * R.z - 1.0) + uSE[7] * (R.x * R.z) + uSE[8] * (R.x * R.x - R.y * R.y), 0.0); }
    // the surroundings (sky, clouds, the land below) as a surface of that roughness mirrors them in direction R. No sun disc in it
    vec3 envRefl(vec3 R, float rough) {
      float az = fract(atan(R.z, R.x) / 6.2831853 + 0.5), q = clamp(rough * 8.0 - 1.0, 0.0, 7.0), i = floor(q); vec2 t = vec2((az * 255.0 + 0.5) / 2048.0, ((R.y * 0.5 + 0.5) * 63.0 + 0.5) / 320.0);
      vec3 c = textureLod(uSkyTex, t + vec2(i * 0.125, 0.0), 0.0).rgb; if (q > i) c = mix(c, textureLod(uSkyTex, t + vec2((i + 1.0) * 0.125, 0.0), 0.0).rgb, q - i);
      bool all = uSlab.w > 0.5;      // in space the sharp picture shows every direction, not the upper half only
      if (rough < 0.125 && (all || R.y > 0.0)) c = mix(all ? spaceSky(R) : textureLod(uSkyTex, vec2(az, (64.5 + sqrt(R.y) * 255.0) / 320.0), 0.0).rgb, c, max(rough * 16.0 - 1.0, 0.0));
      return c;
    }
    // how much of the surroundings a surface mirrors (fit by Brian Karis): F0 = head on, rough, nv = N.V
    vec3 envPart(vec3 F0, float rough, float nv) { vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04); float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; return F0 * (r.z - 1.04 * a) + max(r.w + 1.04 * a, 0.0); }
    #if SF_TIER > 1
    // what the picture itself throws on: rgb = light from lit surfaces near by (multiply by the surface colour), a = how open the
    // place is (0 in a corner .. 1). Looked up where this point was in the last picture
    vec4 bounce(vec3 wp) {
      vec4 none = vec4(0.0, 0.0, 0.0, 1.0); if (uPrevK.z < 0.5) return none; vec4 q = uPrevVP * vec4(wp, 1.0); vec2 uv = q.xy / max(q.w, 1e-3) * 0.5 + 0.5, e = min(uv, 1.0 - uv); if (q.w < 0.05 || min(e.x, e.y) < 0.0) return none;
      float z = textureLod(uPrev, uv, 0.0).a, k = 1.0 - smoothstep(0.02, 0.07, abs(z - q.w) / (q.w + 0.5)); vec4 g = textureLod(uGI, uv, 0.0); g = vec4(g.rgb * 1.35, pow(g.a, 1.45)); return mix(none, g, k);      // (the picture knows only what it shows: what stands behind and beside would darken a corner as well)
    }
    // the scene in a smooth surface: 26 looks along the mirrored ray through the last picture, then four closer ones. a: 1 = found
    vec4 sceneRefl(vec3 wp, vec3 R, float rough, float n) {
      if (uPrevK.z < 0.5) return vec4(0.0); vec4 q0 = uPrevVP * vec4(wp, 1.0), dq = uPrevVP * vec4(R, 0.0); float z0 = max(q0.w, 0.5), len = 40.0 + z0 * 1.6, t = 0.0, last = 0.0; if (dq.w < 0.0) len = min(len, (q0.w - 0.3) / -dq.w * 0.95);
      for (int i = 0; i < 26 * uOne; i++) {
        float f = (float(i) + n) / 26.0; t = 0.02 * z0 + len * f * f; vec4 q = q0 + dq * t; vec2 uv = q.xy / q.w * 0.5 + 0.5; if (abs(uv.x - 0.5) > 0.5 || abs(uv.y - 0.5) > 0.5) break;
        float z = textureLod(uPrev, uv, 0.0).a, d = q.w - z, th = (t - last) * abs(dq.w) * 1.2 + 0.02 * q.w + 0.25;
        if (d > 0.0 && d < th && z < 1500.0) {
          float a = last, b = t; for (int j = 0; j < 4 * uOne; j++) { float h = 0.5 * (a + b); vec4 s = q0 + dq * h; if (s.w > textureLod(uPrev, s.xy / s.w * 0.5 + 0.5, 0.0).a) b = h; else a = h; }
          vec4 s = q0 + dq * b; uv = s.xy / s.w * 0.5 + 0.5; if (s.w - textureLod(uPrev, uv, 0.0).a > 0.08 + s.w * 0.005) { last = t; continue; }      // it did not arrive on anything, it went by behind a bar or a pillar: every second ray that did was a black dot in the pane
          vec2 e = min(uv, 1.0 - uv); return vec4(min(textureLod(uPrev, uv, clamp(rough * 9.0 * min(1.0, b / z0 + 0.15), 0.0, 5.0)).rgb, vec3(24.0)), smoothstep(0.0, 0.10, min(e.x, e.y)) * (1.0 - smoothstep(0.7, 1.0, f)));
        }
        last = t;
      }
      return vec4(0.0);
    }
    #endif
    float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
    // how a small light fades: 1 at the lamp, 0 at its radius
    float lampFall(float q) { float w = 1.0 - q; return w * w / (0.20 + q * 7.0); }
    #if SF_TIER > 1
    // does the land stand between a point and a lamp? Six looks at the smooth ground
    float lampLand(vec3 wp, vec3 to) {
      float v = 1.0;
      for (int i = 1; i < 7 * uOne; i++) { vec3 p = wp + to * (float(i) / 7.0); v = min(v, smoothstep(-2.2, 0.4, p.y - textureLod(uShoreTex, cellUv(p), 0.0).r)); if (v < 0.02) break; }
      return v;
    }
    // does something in the picture stand between a point and a lamp? Ten looks through the last picture, close ones first: ships, pillars and walls throw shade in the light of fires, engines and lamps. L: the whole way
    // to the lamp. What the picture does not show throws none, and at the edges of the picture it fades
    float lampPast(vec3 wp, vec3 N, vec3 L) {
      if (uPrevK.z < 0.5) return 1.0; vec4 q0 = uPrevVP * vec4(wp + N * 0.06, 1.0), dq = uPrevVP * vec4(L * 0.94, 0.0); if (q0.w < 0.5 || q0.w > 420.0) return 1.0; float n = fract(dither() * 5.31 + 0.19), v = 1.0, len = length(L);
      for (int i = 0; i < 10 * uOne; i++) {
        float t = (float(i) + n) * 0.1; t = t * (0.35 + 0.65 * t); vec4 q = q0 + dq * t; if (q.w < 0.3) break; vec2 uv = q.xy / q.w * 0.5 + 0.5, e = min(uv, 1.0 - uv); if (min(e.x, e.y) < 0.0) break;
        float d = q.w - textureLod(uPrev, uv, 0.0).a; if (d > 0.03 + q0.w * 0.006 + t * len * 0.02 && d < 1.0 + len * 0.22) v = min(v, 1.0 - smoothstep(0.0, 0.05, min(e.x, e.y)));
      }
      return v;
    }
    // every lamp of this column. dif: surface colour; F0, a: highlight (a = roughness squared; F0.x < 0: none)
    vec3 lampsAt(vec3 wp, vec3 N, vec3 V, vec3 dif, vec3 F0, float a) {
      vec3 sum = vec3(0.0); if (uLGridO.z < 0.5) return sum;
      ivec2 c = ivec2(floor(wp.xz / ${CELL.toFixed(1)}) - uLGridO.xy); if (c.x < 0 || c.y < 0 || c.x >= ${GRID} || c.y >= ${GRID}) return sum;
      for (int t = 0; t < ${PER / 4} * uOne; t++) {
        ivec4 id = ivec4(texelFetch(uLData, ivec2(c.x * ${PER / 4} + t, c.y + 4), 0) + 0.5);
        for (int k = 0; k < 4 * uOne; k++) {
          int n = id[k]; if (n == 0) return sum;
          vec4 p = texelFetch(uLData, ivec2(n, 0), 0), q = texelFetch(uLData, ivec2(n, 1), 0); vec3 ab = texelFetch(uLData, ivec2(n, 2), 0).xyz - p.xyz, L = p.xyz - wp; float ll = dot(ab, ab);
          if (ll > 1e-4) L += ab * clamp(-dot(L, ab) / ll, 0.0, 1.0);
          float d2 = dot(L, L), r2 = p.w * p.w; if (d2 > r2) continue;
          float d = sqrt(d2); L /= max(d, 1e-3); vec3 li = q.rgb * lampFall(d2 / r2); float nl = max(dot(N, L), 0.0);
          if (p.w > 14.0 && d > 5.0) li *= lampLand(wp + N * 0.6, L * d);
          if (nl > 0.0 && d > 1.2 && max(li.r, max(li.g, li.b)) > 0.035) li *= lampPast(wp, N, L * d);
          vec3 s = dif * (nl * 0.88 + 0.12);
          if (F0.x >= 0.0 && nl > 0.0) { vec3 H = normalize(L + V); float a2 = min(1.0, a + q.w / (d * 2.0 + 1.0)); s += (F0 + (1.0 - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0)) * min(ggx(max(dot(N, H), 0.0), a2) * (a * a) / (a2 * a2) * 0.5, 14.0) * nl; }
          sum += li * s;
        }
      }
      return sum;
    }
    vec3 pointLights(vec3 wp, vec3 N) { return lampsAt(wp, N, N, vec3(1.0), vec3(-1.0), 1.0); }
    #else
    vec3 pointLights(vec3 wp, vec3 N) {
      vec3 sum = vec3(0.0);
      for (int i = 0; i < ${TOP}; i++) {
        if (i >= uLightCount) break;
        vec3 L = uLightsPosRad[i].xyz - wp; float d2 = dot(L, L), r = uLightsPosRad[i].w;
        if (d2 > r * r) continue;
        float d = sqrt(d2); L /= max(d, 0.001);
        sum += uLightsColor[i].rgb * uLightsColor[i].a * lampFall(d2 / (r * r)) * (max(dot(N, L), 0.0) * 0.8 + 0.2);
      }
      return sum;
    }
    #endif
    // light of fresh lava (burn map heat, blurred) on walls, buildings and the ship's belly: it comes from below and fades with the height over the lava
    vec3 lavaLight(vec3 wp, vec3 N) {
      vec4 g = texture(uDynTex, cellUv(wp)); if (g.x + g.y < 0.002) return vec3(0.0);
      float h = max(wp.y - g.a, 0.0);
      return uLavaCol * (g.x * 2.0 * exp(-h * 0.22) + g.y * 2.3 * exp(-h * 0.075)) * (0.62 - 0.38 * N.y);
    }
    // the sky a mirror sees, with its clouds (sharp reflections: glass, still water, polished things)
    vec3 skyRefl(vec3 R) { return envRefl(R, 0.0); }
    // rain on it: darker, smoother, and water standing where the ground is flat
    float wetNoise(vec2 p, float n) { vec2 i = floor(p), f = fract(p), o = vec2(1.0, 0.0); f = f * f * (3.0 - 2.0 * f);
      #define H(q) fract(sin(dot(mod(q, n), vec2(12.9898, 78.233))) * 43758.5453)
      return mix(mix(H(i), H(i + o), f.x), mix(H(i + o.yx), H(i + o.xx), f.x), f.y); }
      #undef H
    void wetted(inout vec3 alb, inout float rough, inout vec3 N, float metal, vec3 gN, vec3 wp, float ao) {
      float w = uWet * (0.45 + 0.55 * smoothstep(0.2, 0.85, gN.y)) * smoothstep(0.15, 0.6, ao), p = 0.0;
    #if SF_TIER > 1
      if (gN.y > 0.95 && uWet > 0.0) {      // ULTRA: hard ground lies under a film that mirrors what stands on it, water stands in every low spot, and every drop draws its ring
        vec2 q = wp.xz + 2048.0; float level = smoothstep(0.955, 0.994, gN.y) * smoothstep(0.985, 0.80, rough) * uWet, near = 1.0 - smoothstep(30.0, 90.0, length(uCamPos - wp)); p = smoothstep(0.43, 0.57, wetNoise(q * 0.0625, 128.0) * 0.55 + wetNoise(q * 0.25, 512.0) * 0.45) * level;
        vec2 r = q * 3.0 + uTime * vec2(9.0, -7.0), s = vec2(wetNoise(r, 6144.0), wetNoise(r.yx + 40.0, 6144.0)) - 0.5;
        if (near > 0.0) for (int k = 0; k < 2 * uOne; k++) { vec2 g = q * (k == 0 ? 1.0 : 1.5), c = floor(g); float h = fract(sin(dot(mod(c, k == 0 ? 2048.0 : 3072.0) + float(k) * 31.0, vec2(12.9898, 78.233))) * 43758.5453), a = fract(uTime * (0.9 + 0.5 * h) + h * 7.0); vec2 d = g - c - 0.5 - (vec2(fract(h * 17.0), fract(h * 43.0)) - 0.5) * 0.5; float l = length(d), b = l - a * 0.46; s += d / max(l, 0.02) * sin(b * 62.0) * smoothstep(0.09, 0.0, abs(b)) * (1.0 - a) * near * 3.2; }
        N = normalize(mix(N, vec3(s.x, 9.0, s.y), max(p * 0.94, level * 0.62))); rough = mix(rough, 0.24, level * 0.80);
      }
    #elif SF_TIER > 0
      if (gN.y > 0.97) { vec2 q = wp.xz + 2048.0; p = smoothstep(0.52, 0.64, wetNoise(q * 0.0625, 128.0) * 0.55 + wetNoise(q * 0.25, 512.0) * 0.45) * smoothstep(0.970, 0.996, gN.y) * uWet * smoothstep(0.98, 0.80, rough); vec2 r = q * 3.0 + uTime * vec2(9.0, -7.0); N = normalize(mix(N, vec3(wetNoise(r, 6144.0) - 0.5, 9.0, wetNoise(r.yx + 40.0, 6144.0) - 0.5), p * 0.92)); }
    #endif
      alb *= 1.0 - (0.38 * w + 0.22 * p) * (1.0 - metal); rough = mix(mix(rough, rough * 0.48, w), 0.05, p);
    }
    // full surface response. rough 0..1, metal 0..1, ao = sky visibility
    vec3 shade(vec3 alb, float rough, float metal, vec3 N, vec3 gN, vec3 V, vec3 wp, float ao) {
      if (uWet > 0.0) wetted(alb, rough, N, metal, gN, wp, ao);
      vec2 vis = sunVis(wp, gN);
      float nl = max(dot(N, uSun1Dir), 0.0) * smoothstep(-0.05, 0.12, dot(gN, uSun1Dir)), nv = max(dot(N, V), 0.02);
      vec3 H = normalize(uSun1Dir + V); float a = max(rough * rough, 0.012);
      vec3 F0 = mix(vec3(0.04), alb, metal), F = F0 + (1.0 - F0) * pow(1.0 - clamp(dot(H, V), 0.0, 1.0), 5.0);
      vec3 dif = alb * (1.0 - metal);
      vec3 A = normalize(N + (N - gN) * 1.4);      // the sky lights from everywhere and so shows little of a rough surface: for its light every bump and crack counts more, or shaded slopes are flat
      vec3 c = uSunCol * vis.x * nl * (dif + F * min(ggx(max(dot(N, H), 0.0), a) * 0.25 / mix(nv, 1.0, 0.35), 24.0));
      c += uSun2Col * vis.y * max(dot(N, uSun2Dir), 0.0) * dif;
      vec3 R = reflect(-V, N); R = normalize(mix(R, N, rough * rough * 0.5));
    #if SF_TIER > 1
      vec4 gi = bounce(wp); float op = mix(min(ao, gi.a), ao * gi.a, 0.3);      // both know the same corners: the darker one counts, not the product
      c += dif * (ambient(A) * op + gi.rgb); float so = clamp(pow(nv + op, exp2(-16.0 * rough - 1.0)) - 1.0 + op, 0.0, 1.0);
      vec3 mir = envRefl(R, rough) * so; if (rough < 0.42) { vec4 s = sceneRefl(wp + gN * 0.02, R, rough, dither()); mir = mix(mir, s.rgb, s.a * (1.0 - smoothstep(0.30, 0.42, rough))); }
      c += envPart(F0, rough, nv) * mir;
      vec3 lp = lampsAt(wp, N, V, dif, F0, a); lp /= 1.0 + max(dot(lp, vec3(0.3, 0.6, 0.1)) - 0.7, 0.0) * 0.8;      // (a whole salvo at the muzzles lights the hull, it does not paint it)
      return c + lp + dif * lavaLight(wp, N);
    #else
      vec3 mir = envSoft(R);
    #if SF_TIER > 0
      if (rough < 0.65) mir = mix(envRefl(R, rough), mir, smoothstep(0.45, 0.65, rough));
    #else
      if (metal > 0.3 && rough < 0.45) mir = envRefl(R, rough);      // (the ground says metal 0: for it the compiler throws the picture out)
    #endif
      c += (dif * ambient(A) + envPart(F0, rough, nv) * mir) * ao;
      return c + dif * (pointLights(wp, N) + lavaLight(wp, N));
    #endif
    }`;

  // ---- the list ----------------------------------------------------------------------------------------------
  class Lights {
    constructor(U) {
      this.U = U; this.keep = []; this.frame = []; this.n = 0; this.all = 0; this._pool = []; this._used = 0; this._fx = []; this._list = [];
      // sf_fx.js writes the uniforms itself: notice when it does, so that its lights are taken in once a frame and never twice
      let cnt = 0; const me = this; this._fresh = false; U.uLightCount = { get value() { return cnt; }, set value(v) { cnt = v; me._fresh = true; } };
      U.uLData = { value: null }; U.uLGridO = { value: [0, 0, 0, 0] };
    }
    _slot() { return this._pool[this._used] || (this._pool[this._used] = {}); }
    put(x, y, z, radius, r, g, b, power, x2, y2, z2) {
      if (this.frame.length >= 600) return; const o = this._slot(); this._used++; o.x = x; o.y = y; o.z = z; o.radius = radius; o.r = r; o.g = g; o.b = b; o.power = power; o.x2 = x2; o.y2 = y2; o.z2 = z2; o.size = 0; this.frame.push(o);
    }
    add(o) { const c = o.color || [1, 1, 1], l = Object.assign({ x: 0, y: 0, z: 0, radius: 20, power: 1, life: 0, age: 0, size: 0.3, flicker: 0, seed: Math.random() * 100, dead: false, r: c[0], g: c[1], b: c[2] }, o); this.keep.push(l); return l; }
    clear() { this.keep = this.keep.filter((l) => !l.life && l.stays); this.frame.length = 0; this._used = 0; this._fx.length = 0; }
    // once a frame, before drawing: age, bring every light next to the camera, keep the strongest, fill the uniforms and the grid
    update(cam, dt, tier, time) {
      const U = this.U, P = U.uLightsPosRad.value, C = U.uLightsColor.value, span = 256 * SF.CELL, half = span / 2, near = (v, c) => c + ((((v - c + half) % span) + span) % span) - half, L = this._list; L.length = 0;
      if (this._fresh) { const n = U.uLightCount.value; this._fx.length = 0; for (let i = 0; i < n; i++) { const o = i * 4; this._fx.push({ x: P[o], y: P[o + 1], z: P[o + 2], radius: P[o + 3], r: C[o], g: C[o + 1], b: C[o + 2], power: C[o + 3], size: 0 }); } }
      const take = (l, k) => { if (!(k > 0) || !(l.radius > 0)) return; const x = near(l.x, cam.x), z = near(l.z, cam.z), d = Math.hypot(x - cam.x, l.y - cam.y, z - cam.z); if (!(d - l.radius <= 560)) return;      // (a place that is no number goes too: one such light makes everything black)
        const e = this._ent(L.length); e.l = l; e.x = x; e.z = z; e.k = k; e.s = k * Math.max(l.r, l.g, l.b) * l.radius / (30 + Math.max(0, d - l.radius * 0.5)); L.push(e); };
      for (const l of this._fx) take(l, l.power);
      for (const l of this.frame) take(l, l.power);
      let w = 0;
      for (const l of this.keep) {
        if (l.life) l.age += dt; if (l.dead || (l.life && l.age >= l.life)) continue; this.keep[w++] = l;
        const f = l.life ? 1 - l.age / l.life : 1, fl = l.flicker ? 1 - l.flicker * (0.5 + 0.28 * Math.sin(time * 11 + l.seed) + 0.22 * Math.sin(time * 23.7 + l.seed * 3.1)) : 1; take(l, l.power * f * f * fl);
      }
      this.keep.length = w; this.frame.length = 0; this._used = 0; this.all = L.length;
      L.sort((a, b) => b.s - a.s);
      const top = Math.min(L.length, SF.LIGHTS.BUDGET[Math.min(tier, 1)]), n = this.n = Math.min(L.length, SF.LIGHTS.BUDGET[tier] || TOP);
      for (let i = 0; i < top; i++) { const e = L[i], l = e.l, o = i * 4, m = l.x2 !== undefined; P[o] = m ? e.x + (l.x2 - l.x) * 0.5 : e.x; P[o + 1] = m ? (l.y + l.y2) * 0.5 : l.y; P[o + 2] = m ? e.z + (l.z2 - l.z) * 0.5 : e.z; P[o + 3] = l.radius; C[o] = l.r; C[o + 1] = l.g; C[o + 2] = l.b; C[o + 3] = e.k; }
      U.uLightCount.value = top; this._fresh = false; U.uLGridO.value[2] = 0;
      if (tier > 1 && n) this._grid(cam, n);
    }
    _ent(i) { const E = this._ents || (this._ents = []); return E[i] || (E[i] = {}); }
    // columns of the world -> the numbers of the lights that touch them, the strongest first. One float texture: rows 0..2 the
    // lights, from row 4 the grid (a texture unit saved)
    _grid(cam, n) {
      const U = this.U, W = GRID * PER;
      if (!this.data) {
        this.data = new Float32Array(256 * (GRID + 4) * 4); this.grid = this.data.subarray(256 * 4 * 4); this.cnt = new Uint8Array(GRID * GRID);
        const t = U.uLData.value = this.dataTex = new THREE.DataTexture(this.data, 256, GRID + 4, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter;
      }
      const G = this.grid, K = this.cnt, D = this.data, ox = Math.floor(cam.x / CELL) - GRID / 2, oz = Math.floor(cam.z / CELL) - GRID / 2; G.fill(0); K.fill(0); U.uLGridO.value[0] = ox; U.uLGridO.value[1] = oz; U.uLGridO.value[2] = 1;
      for (let i = 0; i < n; i++) {
        const e = this._list[i], l = e.l, m = l.x2 !== undefined, x2 = m ? e.x + l.x2 - l.x : e.x, z2 = m ? e.z + l.z2 - l.z : e.z, y2 = m ? l.y2 : l.y, r = l.radius, id = i + 1, o = id * 4;
        D[o] = e.x; D[o + 1] = l.y; D[o + 2] = e.z; D[o + 3] = r; D[1024 + o] = l.r * e.k; D[1024 + o + 1] = l.g * e.k; D[1024 + o + 2] = l.b * e.k; D[1024 + o + 3] = l.size || 0.3; D[2048 + o] = x2; D[2048 + o + 1] = y2; D[2048 + o + 2] = z2;
        const a0 = Math.max(0, Math.floor((Math.min(e.x, x2) - r) / CELL) - ox), a1 = Math.min(GRID - 1, Math.floor((Math.max(e.x, x2) + r) / CELL) - ox), b0 = Math.max(0, Math.floor((Math.min(e.z, z2) - r) / CELL) - oz), b1 = Math.min(GRID - 1, Math.floor((Math.max(e.z, z2) + r) / CELL) - oz);
        for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
          if (!m) { const dx = Math.max((a + ox) * CELL - e.x, e.x - (a + ox + 1) * CELL, 0), dz = Math.max((b + oz) * CELL - e.z, e.z - (b + oz + 1) * CELL, 0); if (dx * dx + dz * dz > r * r) continue; }
          const c = b * GRID + a; if (K[c] < PER) G[b * W + a * PER + K[c]++] = id;
        }
      }
      this.dataTex.needsUpdate = true;
    }
    stats() { return { all: this.all, used: this.n, kept: this.keep.length }; }
  }
  SF.Lights = Lights;
})(typeof window !== 'undefined' ? window : globalThis);
