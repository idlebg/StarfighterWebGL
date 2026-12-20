// sf_gfx.js — the look (polish run): linear HDR lighting, twin-sun dusk sky with baked clouds, aerial perspective,
// object shadow cascades + exact terrain shadows (sf_fields.js), the model material, planar water reflection and the
// quality presets. The post chain is in sf_post.js. All of it is invented (not in the original game). The structure
// (pass order, texel-snapped light camera, model attributes aColor / aMat) comes from antigravity/src/shaders.js and
// main.js; the shading is new.
// Units: 1 scene unit = 1 height step (SF.CELL = 8), floor at Y = 0, water drawn at SF.WATER_Y.
// Look code only reads the simulation and never draws from SF.rng (CONTRACTS C23).
(function (root) {
  'use strict';
  const SF = root.SF;

  // both sun directions turned 0.46 rad about Y (Antigravity's SPAWN_YAW), so from the spawn heading the suns sit
  // forward-right, like their opening frame
  const rotY = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
  SF.ATMOS = {
    SUN1_DIR: rotY([-0.14, 0.335, -0.933], -0.46),  // primary white-hot sun, ~19.5 deg up
    SUN2_DIR: rotY([-0.345, 0.205, -0.918], -0.46), // secondary magenta sun, lower and to the left
    HAZE_DENSITY: 1 / 1250,            // aerial perspective: nothing near, violet with distance
    FOG_FAR: 1900,                     // everything has faded into the sky colour by here (wrap tiles never show)
  };
  SF.SHADOWS = { NEAR_HALF: 46, FAR_HALF: 430, DEPTH_HALF: 900 };

  // ---- per planet colours (linear light). The default is the dusk of docs/art; the other sets shift the palette ----
  const EARTH = {
    zenith: [0.022, 0.020, 0.115], mid: [0.064, 0.036, 0.195], low: [0.345, 0.082, 0.270], horizon: [0.235, 0.105, 0.245],
    horizonSun: [1.12, 0.31, 0.24], glow: [1.05, 0.36, 0.22], cloud: [1.15, 0.36, 0.40],
    sun1: [4.00, 2.95, 2.05], sun2: [0.62, 0.13, 0.42], ambUp: [0.450, 0.390, 0.600], ambDn: [0.270, 0.200, 0.180],
    grass: [1, 1, 1], soil: [1, 1, 1], rock: [1, 1, 1], water: [0.0035, 0.024, 0.046], shallow: [0.028, 0.205, 0.215], lush: 1, mono: 0,
  };
  const look = (o) => Object.assign({}, EARTH, o);
  SF.PLANET_LOOK = {
    EARTH, EARTH2: EARTH,
    ICE: look({ grass: [5.6, 6.2, 7.2], soil: [2.2, 2.5, 3.1], rock: [1.15, 1.25, 1.5], lush: 0, mono: 0.96, shallow: [0.05, 0.26, 0.33],
      zenith: [0.014, 0.030, 0.120], mid: [0.060, 0.075, 0.300], low: [0.260, 0.150, 0.420], horizon: [0.230, 0.190, 0.420] }),
    CHEMICAL: look({ mono: 0.35, grass: [1.35, 1.10, 0.50], soil: [0.95, 1.0, 0.6], rock: [0.85, 0.95, 0.7], lush: 0.35, water: [0.012, 0.045, 0.012], shallow: [0.12, 0.24, 0.04],
      zenith: [0.018, 0.034, 0.060], mid: [0.085, 0.085, 0.130], low: [0.330, 0.200, 0.120], horizon: [0.260, 0.220, 0.130], horizonSun: [1.45, 0.72, 0.20], cloud: [0.95, 0.60, 0.25] }),
    WARRIOR: look({ mono: 0.75, grass: [2.3, 0.95, 0.62], soil: [1.35, 0.85, 0.7], rock: [1.25, 0.82, 0.68], lush: 0.15,
      zenith: [0.045, 0.010, 0.060], mid: [0.190, 0.028, 0.140], low: [0.560, 0.085, 0.160], horizon: [0.380, 0.090, 0.160], water: [0.03, 0.012, 0.03], shallow: [0.18, 0.06, 0.10] }),
    DEATH: look({ mono: 0.95, grass: [1.15, 1.0, 1.35], soil: [0.8, 0.75, 0.85], rock: [0.8, 0.78, 0.92], lush: 0.1,
      zenith: [0.006, 0.006, 0.034], mid: [0.030, 0.018, 0.110], low: [0.170, 0.040, 0.210], horizon: [0.170, 0.070, 0.230] }),
    PLASTIC: look({ lush: 0.2 }),
    SPACE: look({ lush: 0, zenith: [0.004, 0.004, 0.020], mid: [0.014, 0.010, 0.060], low: [0.100, 0.030, 0.140] }),
  };

  // ---- presets: key O and the H drawer. Budgets and costs in docs/ART_DIRECTION.md ----
  const PRESETS = {
    low: { id: 'low', dpr: 1, msaa: 0, shadow: [0, 2048], reflect: 0, ao: 0, haze: 0, scatter: 0.35, detail: 0, patch: 0, blur: 0, cloudW: 2048 },
    high: { id: 'high', dpr: 2, msaa: 4, shadow: [2048, 4096], reflect: 0.5, ao: 1, haze: 16, scatter: 1, detail: 1, patch: 1, blur: 8, cloudW: 4096 },
    ultra: { id: 'ultra', dpr: 2, msaa: 8, shadow: [4096, 8192], reflect: 1, ao: 2, haze: 40, scatter: 1.7, detail: 2, patch: 0.5, blur: 14, cloudW: 4096 },
  };
  const gfx = SF.gfx = { presets: PRESETS, quality: PRESETS.high };
  const V3 = (a) => new THREE.Vector3().fromArray(a);

  // ---- shared uniforms: one object per uniform, referenced by every material, updated once per frame ----
  const MAX_L = 12;
  const U = gfx.U = {
    uSun1Dir: { value: V3(SF.ATMOS.SUN1_DIR).normalize() }, uSun2Dir: { value: V3(SF.ATMOS.SUN2_DIR).normalize() },
    uSunCol: { value: V3(EARTH.sun1) }, uSun2Col: { value: V3(EARTH.sun2) },
    uSkyZ: { value: V3(EARTH.zenith) }, uSkyM: { value: V3(EARTH.mid) }, uSkyL: { value: V3(EARTH.low) },
    uSkyH: { value: V3(EARTH.horizon) }, uSkyS: { value: V3(EARTH.horizonSun) }, uSkyG: { value: V3(EARTH.glow) }, uCloudCol: { value: V3(EARTH.cloud) },
    uAmbUp: { value: V3(EARTH.ambUp) }, uAmbDn: { value: V3(EARTH.ambDn) },
    uHaze: { value: SF.ATMOS.HAZE_DENSITY }, uFogFar: { value: SF.ATMOS.FOG_FAR }, uFogOn: { value: 1 },
    uTime: { value: 0 }, uDetail: { value: 1 },
    uShadowVP0: { value: new THREE.Matrix4() }, uShadowVP1: { value: new THREE.Matrix4() },
    uShadowMap0: { value: null }, uShadowMap1: { value: null }, uShadowTexel: { value: new THREE.Vector4(1 / 2048, 1 / 4096, 1, 1) },
    uShadowsEnabled: { value: 1 },
    uLightTex: { value: null }, uShoreTex: { value: null }, uGlowTex: { value: null }, uCloudSh: { value: null },
    uLightCount: { value: 0 }, uLightsPosRad: { value: new Float32Array(MAX_L * 4) }, uLightsColor: { value: new Float32Array(MAX_L * 4) },
  };
  gfx.MAX_LIGHTS = MAX_L;
  gfx.sharedUniforms = function (extra) { return Object.assign({}, U, extra || {}); };

  // ---- GLSL: sky and haze only (FX, sky) ----
  gfx.GLSL_SKY = /* glsl */`
    uniform vec3 uSun1Dir, uSun2Dir, uSunCol, uSun2Col, uSkyZ, uSkyM, uSkyL, uSkyH, uSkyS, uSkyG;
    uniform float uHaze, uFogFar, uFogOn, uTime;
    // dusk gradient: indigo -> violet -> magenta -> a pink-orange band that only burns on the sun's side.
    // No clouds, stars or discs.
    vec3 skyBase(vec3 dir) {
      float h = max(dir.y, 0.0);
      vec2 az = normalize(dir.xz + vec2(1e-5)), s = normalize(uSun1Dir.xz);
      float a = dot(az, s) * 0.5 + 0.5, toSun = a * a * a;
      vec3 hor = mix(uSkyH, uSkyS, pow(a, 5.0) * 0.82 + toSun * 0.10);
      vec3 low = mix(mix(uSkyM, uSkyL, 0.42), uSkyL * 1.12, toSun);
      vec3 col = mix(hor, low, 1.0 - exp(-h * mix(13.0, 8.5, toSun)));
      col = mix(col, uSkyM, smoothstep(0.08, 0.44, h));
      col = mix(col, uSkyZ, smoothstep(0.30, 0.95, h));
      float d1 = max(dot(dir, uSun1Dir), 0.0), d2 = max(dot(dir, uSun2Dir), 0.0);
      col += uSkyG * (pow(d1, 9.0) * 0.16 + pow(d1, 64.0) * 0.30);
      col += uSun2Col * (pow(d2, 24.0) * 0.16);
      if (dir.y < 0.0) col = mix(col, uSkyH * 0.45, smoothstep(0.0, -0.4, dir.y));
      return col;
    }
    // aerial perspective: how much haze sits between the camera and the point
    float hazeAmount(vec3 wp, float dist) {
      float alt = 0.5 * (max(wp.y, 0.0) + max(cameraPosition.y, 0.0));
      float k = uHaze * mix(1.0, 0.55, clamp(alt / 260.0, 0.0, 1.0));
      return 1.0 - exp(-pow(dist * k, 1.55));
    }
    vec3 hazeColor(vec3 dir) { return skyBase(normalize(vec3(dir.x, max(dir.y, 0.0) * 0.6 + 0.018, dir.z))); }
    vec3 applyAtmosphereFog(vec3 color, vec3 wp) {
      if (uFogOn < 0.5) return color;
      vec3 to = wp - cameraPosition; float dist = length(to); vec3 dir = to / max(dist, 0.001);
      float f = hazeAmount(wp, dist); if (f < 0.002) return color;
      vec3 c = mix(color, hazeColor(dir) * 0.86, f);
      return mix(c, skyBase(dir), smoothstep(uFogFar * 0.72, uFogFar, dist));
    }`;

  // ---- GLSL shared by terrain, water, models, scatter: light ----
  gfx.GLSL_COMMON = gfx.GLSL_SKY + /* glsl */`
    #define uCamPos cameraPosition
    uniform vec3 uAmbUp, uAmbDn;
    uniform mat4 uShadowVP0, uShadowVP1;
    uniform highp sampler2DShadow uShadowMap0;
    uniform highp sampler2DShadow uShadowMap1;
    uniform vec4 uShadowTexel;
    uniform int uShadowsEnabled, uLightCount;
    uniform sampler2D uLightTex, uShoreTex, uGlowTex, uCloudSh;
    uniform vec4 uLightsPosRad[${MAX_L}];
    uniform vec4 uLightsColor[${MAX_L}];
    uniform float uDetail;

    vec3 toLin(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
    // scene (X, Z) -> world uv; texel centres of the 256² maps sit on the height vertices
    vec2 cellUv(vec3 wp) { return (vec2(-wp.x, wp.z) / ${SF.CELL.toFixed(1)} + 0.5) / 256.0; }

    float pcf(highp sampler2DShadow map, vec3 sc, float t) {
      float z = sc.z, s = texture(map, vec3(sc.xy, z)) * 2.0;
      s += texture(map, vec3(sc.xy + vec2(0.9, 0.35) * t, z)) + texture(map, vec3(sc.xy + vec2(-0.35, 0.9) * t, z));
      s += texture(map, vec3(sc.xy + vec2(-0.9, -0.35) * t, z)) + texture(map, vec3(sc.xy + vec2(0.35, -0.9) * t, z));
      s += texture(map, vec3(sc.xy + vec2(1.7, -1.2) * t, z)) + texture(map, vec3(sc.xy + vec2(1.2, 1.7) * t, z));
      s += texture(map, vec3(sc.xy + vec2(-1.7, 1.2) * t, z)) + texture(map, vec3(sc.xy + vec2(-1.2, -1.7) * t, z));
      return s * 0.1;
    }
    // x = sun 1, y = sun 2: terrain shadow planes (soft edge) x object cascades
    vec2 sunVis(vec3 wp, vec3 N) {
      if (uShadowsEnabled == 0) return vec2(1.0);
      vec2 s = texture(uLightTex, cellUv(wp)).rg;
      vec2 v = smoothstep(vec2(-3.4, -5.0), vec2(-0.75), vec2(wp.y) - s);
      if (v.x < 0.01) return v;
      v.x *= 1.0 - 0.50 * smoothstep(0.52, 0.66, textureLod(uCloudSh, cellUv(wp) * 2.0 + uTime * vec2(0.0011, 0.0005), 1.0).r);      // cloud shadows drift over the land
      float o = 1.0;
      vec3 p0 = (uShadowVP0 * vec4(wp + N * 0.07 * uShadowTexel.w, 1.0)).xyz * 0.5 + 0.5, p1 = (uShadowVP1 * vec4(wp + N * 0.42, 1.0)).xyz * 0.5 + 0.5;
      vec2 e0 = abs(p0.xy - 0.5), e1 = abs(p1.xy - 0.5);
      float k0 = uShadowTexel.z * (1.0 - smoothstep(0.42, 0.485, max(e0.x, e0.y))), k1 = 1.0 - smoothstep(0.43, 0.49, max(e1.x, e1.y));
      if (k1 > 0.0 && k0 < 1.0 && p1.z < 0.999) o = mix(1.0, pcf(uShadowMap1, vec3(p1.xy, p1.z - 0.00045), uShadowTexel.y), k1);
      if (k0 > 0.0 && p0.z < 0.999) o = mix(o, pcf(uShadowMap0, vec3(p0.xy, p0.z - 0.00022 * uShadowTexel.w), uShadowTexel.x), k0);
      v.x *= o; v.y *= mix(1.0, o, 0.5);
      return v;
    }
    // sky light on a surface: violet from above, warm from the sun's horizon, soil bounce from below
    vec3 ambient(vec3 N) {
      vec3 c = mix(uAmbDn, uAmbUp, N.y * 0.5 + 0.5);
      float side = max(dot(N.xz, normalize(uSun1Dir.xz)), 0.0);
      return c + uSkyS * side * 0.16 + uSkyL * max(0.0, 1.0 - abs(N.y)) * 0.10;
    }
    vec3 pointLights(vec3 wp, vec3 N) {
      vec3 sum = vec3(0.0);
      for (int i = 0; i < ${MAX_L}; i++) {
        if (i >= uLightCount) break;
        vec3 L = uLightsPosRad[i].xyz - wp; float d2 = dot(L, L), r = uLightsPosRad[i].w;
        if (d2 > r * r) continue;
        float d = sqrt(d2), w = 1.0 - d2 / (r * r); L /= max(d, 0.001);
        sum += uLightsColor[i].rgb * uLightsColor[i].a * (w * w / (0.20 + d2 / (r * r) * 7.0)) * (max(dot(N, L), 0.0) * 0.8 + 0.2);
      }
      return sum;
    }
    // light of fresh lava (burn map heat, blurred) on walls, buildings and the ship's belly
    vec3 lavaLight(vec3 wp, vec3 N) {
      vec2 uv = cellUv(wp), g = texture(uGlowTex, uv).rg; if (g.x + g.y < 0.002) return vec3(0.0);
      float h = max(wp.y - texture(uShoreTex, uv).r, 0.0);
      return vec3(1.0, 0.24, 0.035) * (g.x * 2.0 * exp(-h * 0.22) + g.y * 2.3 * exp(-h * 0.075)) * (0.62 - 0.38 * N.y);
    }
    float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
    // full surface response. rough 0..1, metal 0..1, ao = sky visibility
    vec3 shade(vec3 alb, float rough, float metal, vec3 N, vec3 gN, vec3 V, vec3 wp, float ao) {
      vec2 vis = sunVis(wp, gN);
      float nl = max(dot(N, uSun1Dir), 0.0) * smoothstep(-0.05, 0.12, dot(gN, uSun1Dir)), nv = max(dot(N, V), 0.02);
      vec3 H = normalize(uSun1Dir + V); float a = max(rough * rough, 0.012);
      vec3 F0 = mix(vec3(0.04), alb, metal), F = F0 + (1.0 - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
      vec3 dif = alb * (1.0 - metal);
      vec3 c = uSunCol * vis.x * nl * (dif + F * min(ggx(max(dot(N, H), 0.0), a) * 0.25 / mix(nv, 1.0, 0.35), 24.0));
      c += uSun2Col * vis.y * max(dot(N, uSun2Dir), 0.0) * dif;
      vec3 Fa = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - nv, 5.0);
      c += dif * ambient(N) * ao;
      if (rough < 0.72) { vec3 R = reflect(-V, N); R.y = abs(R.y); c += skyBase(R) * Fa * ao * (1.0 - smoothstep(0.45, 0.72, rough)); }
      else c += Fa * uAmbUp * 0.5 * ao;
      return c + dif * (pointLights(wp, N) + lavaLight(wp, N));
    }`;

  // ---- sky: fullscreen triangle at the far plane; clouds are baked into a panorama (u = azimuth, v = sqrt(dir.y)) ----
  const SKY_VS = /* glsl */`varying vec2 vNdc; void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 0.99999, 1.0); }`;
  const FS_VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const HASH = /* glsl */`
    float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise2(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0)), f.x), f.y);
    }
    float fbm2(vec2 p, int oct) {
      float s = 0.0, a = 0.5; mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
      for (int i = 0; i < 7; i++) { if (i >= oct) break; s += noise2(p) * a; p = r * p * 2.03 + 7.1; a *= 0.5; } return s;
    }`;
  const CLOUD_FS = /* glsl */`
    varying vec2 vUv; uniform vec3 uCloudCol;
    ${HASH}
    float deck(vec2 p) {                                           // long torn bands + a few puffs, wind along x
      vec2 w = vec2(fbm2(p * 0.55 + 3.0, 4), fbm2(p * 0.55 + 11.0, 4)) * 1.5;
      float bands = fbm2(vec2(p.x * 0.34, p.y * 1.35) + w, 7), puffs = fbm2(p * 1.15 + w * 1.4 + 23.0, 7), gate = fbm2(p * 0.16 + 5.0, 3);
      return smoothstep(0.50, 0.84, bands + (gate - 0.5) * 0.55) * 0.75 + smoothstep(0.56, 0.86, puffs + (gate - 0.5) * 0.7) * 0.75;
    }
    void main() {
      float y = vUv.y * vUv.y, az = (vUv.x - 0.5) * 6.2831853, r = sqrt(max(1.0 - y * y, 0.0));
      vec3 dir = vec3(cos(az) * r, y, sin(az) * r);
      vec2 p = dir.xz / (y + 0.11) * 1.25 + vec2(uTime * 0.0035, -uTime * 0.0016), s = normalize(uSun1Dir.xz);
      float d = deck(p), fade = smoothstep(0.012, 0.10, y);
      float occ = deck(p + s * 0.10) * 0.55 + deck(p + s * 0.26) * 0.45;                  // thickness toward the sun
      float lit = exp(-occ * 1.9), d1 = max(dot(dir, uSun1Dir), 0.0), d2 = max(dot(dir, uSun2Dir), 0.0);
      float a = dot(normalize(dir.xz + 1e-5), s) * 0.5 + 0.5;
      vec3 belly = mix(uSkyZ * 1.3 + uSkyM * 0.30, uSkyM * 0.6, 0.4);
      vec3 rim = uCloudCol * mix(0.16, 0.85, a * a) + uSkyG * (pow(d1, 5.0) * 0.8 + pow(d1, 40.0) * 2.2) + uSun2Col * pow(d2, 10.0) * 0.9;
      vec3 c = mix(belly, rim, lit * (0.35 + 0.65 * (1.0 - smoothstep(0.5, 1.4, d))));
      c = mix(skyBase(dir), c, smoothstep(0.0, 0.22, y));                                // low clouds sink into the haze
      float k = clamp(d, 0.0, 1.0) * fade * 0.88;
      gl_FragColor = vec4(c * k, k);
    }`;
  const SKY_FS = /* glsl */`
    varying vec2 vNdc; uniform mat4 uInvViewProj; uniform sampler2D uClouds; uniform float uSunDisc, uSkyPx;
    ${HASH}
    void main() {
      vec4 fw = uInvViewProj * vec4(vNdc, 1.0, 1.0);
      vec3 dir = normalize(fw.xyz / fw.w - cameraPosition), col = skyBase(dir);
      if (dir.y > 0.10) {                                                                  // stars, high up only
        vec2 sp = dir.xz / (dir.y + 0.55) * 150.0, si = floor(sp), sf = fract(sp) - 0.5; float sv = hash21(si);
        if (sv > 0.982) {
          vec2 o = (vec2(hash21(si + 7.0), hash21(si + 13.0)) - 0.5) * 0.7; float mag = pow(fract(sv * 91.7), 5.0);
          float tw = 0.7 + 0.3 * sin(uTime * (1.5 + 3.0 * mag) + sv * 900.0);
          col += mix(vec3(0.75, 0.85, 1.1), vec3(1.15, 0.9, 0.75), fract(sv * 37.0)) * exp(-dot(sf - o, sf - o) * 130.0) * (0.10 + 1.6 * mag) * tw * smoothstep(0.10, 0.62, dir.y);
        }
      }
      // discs: crisp edge, white-hot core with limb warmth; the second sun is smaller, soft and pink
      float a1 = acos(clamp(dot(dir, uSun1Dir), -1.0, 1.0)), a2 = acos(clamp(dot(dir, uSun2Dir), -1.0, 1.0));
      const float R1 = 0.044, R2 = 0.024;
      float disc2 = 1.0 - smoothstep(R2 - uSkyPx, R2 + uSkyPx, a2), disc1 = 1.0 - smoothstep(R1 - uSkyPx, R1 + uSkyPx, a1);
      col = mix(col, vec3(2.3, 0.46, 1.25) * (1.05 - 0.35 * pow(a2 / R2, 2.0)), disc2 * 0.94 * uSunDisc);
      col += uSun2Col * exp(-max(a2 - R2, 0.0) * 34.0) * 0.42 * uSunDisc;
      vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), uSun1Dir)), b = cross(uSun1Dir, t);
      float an = atan(dot(dir, b), dot(dir, t)), e = max(a1 - R1, 0.0);
      float rays = pow(abs(cos(an * 4.0 + 0.4)), 60.0) * 0.9 + pow(abs(cos(an * 7.0 - 0.9)), 34.0) * 0.45 + pow(abs(sin(an * 12.0 + 2.0)), 16.0) * 0.16;
      col += uSkyG * (exp(-e * 26.0) * 0.95 + rays * exp(-e * 17.0) * 1.05) * uSunDisc;
      col = mix(col, vec3(15.0, 13.2, 10.8) * (1.0 - 0.28 * pow(min(a1 / R1, 1.0), 6.0)), disc1 * uSunDisc);
      if (dir.y > 0.0) {
        vec4 c = textureLod(uClouds, vec2(atan(dir.z, dir.x) / 6.2831853 + 0.5, sqrt(dir.y)), 0.0);
        col = col * (1.0 - c.a * mix(1.0, 0.45, disc1)) + c.rgb;
      }
      gl_FragColor = vec4(col, 1.0);
    }`;

  // ---- model material (MeshBuilder geometry: aColor sRGB, aMat = emissive, rough, glass, texture id) ----
  // from antigravity/src/shaders.js MODEL_VS / MODEL_FS (cotangent-frame normal mapping, texture ids, uDamage);
  // the lighting, grime, window light, scorch and glass are new. aInst (instanced objects): x = damage, y = seed.
  const MODEL_VS = /* glsl */`
    attribute vec4 aColor, aMat;
    #ifdef SF_INST
      attribute vec2 aInst;
    #endif
    varying vec3 vWorldPos, vNormal, vLocal;
    varying vec2 vUv;
    flat varying vec2 vInst;      // per instance: never interpolated (a varying is not bit-exact, and the hashes below would flicker)
    varying vec4 vColor, vMat;
    uniform float uTime;
    void main() {
      mat4 m = modelMatrix;
      #ifdef USE_INSTANCING
        m = modelMatrix * instanceMatrix;
      #endif
      #ifdef SF_INST
        vInst = aInst;
      #else
        vInst = vec2(0.0);
      #endif
      vec4 wp = m * vec4(position, 1.0);
      if (aMat.w > 5.5 && aMat.w < 6.5) {                          // foliage sways in the wind
        float k = position.y * position.y * 0.0011; wp.x += sin(uTime * 1.3 + position.x + position.z) * k; wp.z += cos(uTime * 1.1 + position.z) * k;
      }
      vWorldPos = wp.xyz; vLocal = position;
      vNormal = normalize(mat3(m) * normal);
      vUv = uv; vColor = aColor; vMat = aMat;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  const MODEL_FS = /* glsl */`
    varying vec3 vWorldPos, vNormal, vLocal;
    varying vec2 vUv;
    flat varying vec2 vInst;      // per instance: never interpolated (a varying is not bit-exact, and the hashes below would flicker)
    varying vec4 vColor, vMat;
    uniform highp sampler2DArray uMTex;
    uniform highp sampler2DArray uMNrm;
    uniform sampler2D uMacro;
    uniform float uDamage, uAlphaScale, uGrime;
    uniform vec3 uEmissiveTint;
    #ifdef REFRACT
      uniform sampler2D uSceneTex, uDepth; uniform mat4 uInvProj; uniform vec2 uRes; uniform float uSoft;
      float sceneZ(vec2 uv) { vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, texture(uDepth, uv).r * 2.0 - 1.0, 1.0); return -p.z / p.w; }
    #endif
    // hashes of whole numbers without sin(): the same on every pixel, frame and GPU (Hoskins)
    float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
    vec4 hash34(vec3 p) { vec4 q = fract(p.xyzx * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
    vec3 perturb(vec3 N, vec3 wp, vec2 uv, vec3 n) {
      vec3 dp1 = dFdx(wp), dp2 = dFdy(wp); vec2 d1 = dFdx(uv), d2 = dFdy(uv);
      vec3 p2 = cross(dp2, N), p1 = cross(N, dp1), T = p2 * d1.x + p1 * d2.x, B = p2 * d1.y + p1 * d2.y;
      float im = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12);
      return normalize(mat3(T * im, B * im, N) * n);
    }
    void main() {
      vec3 gN = normalize(vNormal); if (!gl_FrontFacing) gN = -gN;
      vec3 V = normalize(uCamPos - vWorldPos), alb = toLin(vColor.rgb), N = gN, glowTex = vec3(0.0);
      float rough = clamp(vMat.y, 0.05, 1.0), metal = 0.0, glass = vMat.z, dmg = clamp(max(uDamage, vInst.x), 0.0, 1.0);
      int id = int(vMat.w + 0.5);
      if (id > 0 && id != 6) {
        vec4 t = texture(uMTex, vec3(vUv, float(id - 1))), n = texture(uMNrm, vec3(vUv, float(id - 1)));
        alb *= toLin(t.rgb) * 2.0;
        vec2 xy = n.xy * 2.0 - 1.0; N = perturb(gN, vWorldPos, vUv, vec3(xy, sqrt(max(1.0 - dot(xy, xy), 0.05))));
        rough = clamp(mix(rough, n.b, 0.6), 0.05, 1.0);
        metal = id == 3 ? 0.35 : id == 4 ? 0.25 : 0.0;
        // windows: a = lamp mask. Every building lights its own set of rooms (per floor and bay)
        if (id == 1 && t.a > 0.02) {
          vec2 room = floor(vUv * vec2(8.0, 16.0) + 0.001); float r = hash3(vec3(room, floor(vInst.y * 97.0 + 0.5)));
          float on = step(0.68, r) * (1.0 - smoothstep(0.25, 0.6, dmg));
          glowTex = mix(vec3(2.3, 1.25, 0.42), vec3(0.75, 1.5, 2.1), step(0.90, r)) * (0.25 + 0.55 * fract(r * 17.0)) * on * t.a;
          rough = mix(rough, 0.10, t.a); alb *= mix(1.0, 0.35, t.a);
        }
      }
      // weathering in world space: dust at the foot, rain streaks, a darker underside of everything near the ground
      float ao = 1.0;
      if (uGrime > 0.0) {
        vec3 w = vWorldPos; vec2 q = abs(gN.x) > abs(gN.z) ? w.zy : w.xy; if (abs(gN.y) > 0.7) q = w.xz;
        float n1 = texture(uMacro, q * vec2(0.021, 0.006)).r, n2 = texture(uMacro, w.xz * 0.011 + w.y * 0.003).g;
        float grime = mix(1.0, 0.62 + 0.62 * n1, uGrime * 0.85) * mix(1.0, 0.80 + 0.36 * n2, uGrime);
        ao = mix(0.50, 1.0, smoothstep(-0.2, 3.6, vLocal.y)) * (0.78 + 0.22 * gN.y);
        alb = mix(alb * grime, vec3(0.075, 0.052, 0.034), uGrime * 0.5 * (1.0 - smoothstep(0.0, 2.6, vLocal.y)) * n2);
      }
      { vec2 uv = cellUv(vWorldPos); ao *= mix(max(texture(uLightTex, uv).b, 0.15), 1.0, clamp((vWorldPos.y - texture(uShoreTex, uv).r) / 60.0, 0.0, 1.0)); }   // deep in a canyon little sky arrives
      float em = vMat.x; vec3 glow = toLin(vColor.rgb) * uEmissiveTint * em * 2.2 * step(0.35, em) + glowTex;
      if (dmg > 0.01) {                                            // soot spreading from noise, embers in its cracks
        float s = texture(uMacro, vLocal.xz * 0.013 + vLocal.y * 0.017 + vInst.y).g * 0.55 + texture(uMacro, vLocal.xy * 0.05 + vLocal.z * 0.04).a * 0.45;
        float k = 0.92 * smoothstep(0.84 - dmg * 0.38, 1.04 - dmg * 0.38, s + 0.10);
        alb = mix(alb, vec3(0.011, 0.010, 0.010), k * 0.94); rough = mix(rough, 0.95, k); metal *= 1.0 - k; glow *= 1.0 - k * 0.8;
        if (dmg > 0.28 && id > 0 && id != 4) {                     // blast holes: torn edges, dark rooms with fire deep inside
          vec3 an = abs(gN); vec2 q = an.y > 0.7 ? vLocal.xz : an.x > an.z ? vLocal.zy : vLocal.xy; float face = an.y > 0.7 ? 1.7 : an.x > an.z ? 3.1 + step(0.0, gN.x) * 2.3 : 7.9 + step(0.0, gN.z) * 2.9;
          const float HC = 11.0; vec2 hi = floor(q / HC); float hd = 9.0, nz = texture(uMacro, q * 0.0034 + vInst.y).g * 1.2 + texture(uMacro, q * 0.0090).g * 0.7;
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {                     // one possible hit per 11 x 11 units of wall
            vec2 cc = hi + vec2(i, j); vec4 hr = hash34(vec3(cc + 64.0, floor(face * 10.0 + 0.5) + floor(vInst.y * 97.0 + 0.5) * 131.0));
            float grow = clamp((dmg - 0.28 - hr.z * 0.62) * 4.0, 0.0, 1.0); if (grow <= 0.0) continue; vec2 dv = (q - (cc + 0.2 + 0.6 * hr.xy) * HC) * vec2(1.0, 0.8 + 0.4 * hr.w); hd = min(hd, length(dv) / ((1.5 + 3.1 * hr.w * hr.w) * grow));
          }
          hd += (nz - 0.95) * 1.1 + (texture(uMacro, q * 0.031).g - 0.5) * 0.9 + (texture(uMacro, q * 0.083 + 0.3).g - 0.5) * 0.45; float hole = smoothstep(1.0, 0.94, hd), rim = smoothstep(1.32, 1.06, hd) * (1.0 - hole), deep = smoothstep(0.90, 0.10, hd);
          alb = mix(alb, vec3(0.17, 0.15, 0.13) * (0.35 + texture(uMacro, q * 0.31).a), rim * 0.8); float bars = (1.0 - deep) * smoothstep(0.90, 0.97, abs(sin(q.x * 2.3)));
          alb = mix(alb, mix(vec3(0.004), vec3(0.07, 0.045, 0.03), bars), hole); glow = mix(glow * (1.0 - rim), vec3(1.9, 0.40, 0.035) * deep * smoothstep(0.42, 0.62, texture(uMacro, q * 0.0042 - vec2(0.0, uTime * 0.004)).g) * (0.75 + 0.25 * sin(uTime * 9.0 + hi.x * 5.0)), hole); glow += vec3(3.0, 0.62, 0.05) * smoothstep(0.10, 0.0, abs(hd - 1.02)) * smoothstep(0.47, 0.60, texture(uMacro, q * 0.0060 + vInst.y * 3.0).g) * (0.7 + 0.3 * sin(uTime * 4.0 + q.x));      // embers along the torn edge
          rough = mix(rough, 1.0, hole); metal *= 1.0 - hole; N = normalize(mix(N, gN, hole));
        }
      }
      if (id == 6) {                                               // foliage: rounded light, light through the leaves
        float n = texture(uMacro, vLocal.xz * 0.11 + vLocal.y * 0.07).a, n3 = texture(uMacro, vLocal.xy * 0.27 + vLocal.z * 0.19).a;
        alb *= 0.45 + 0.6 * n + 0.5 * n3; N = normalize(N + vec3(n - 0.5, n3 - 0.5, 0.5 - n) * 1.6); ao *= 0.55 + 0.45 * n3;
        glow += alb * uSunCol * pow(max(dot(-V, uSun1Dir), 0.0), 3.0) * 0.16 * sunVis(vWorldPos, gN).x;
      }
      vec3 col = shade(alb, rough, metal, N, gN, V, vWorldPos, ao) + glow;
      float alpha = clamp(vColor.a * uAlphaScale, 0.0, 1.0);
      if (glass > 0.3 && rough < 0.3) {                            // glass: a dark body under a Fresnel mirror of the sky
        float f = 0.05 + 0.95 * pow(1.0 - max(dot(N, V), 0.0), 5.0); vec3 R = reflect(-V, N); R.y = abs(R.y);
        vec3 refl = skyBase(R) * 1.15 + uSunCol * 2.2 * smoothstep(0.9965, 0.9993, dot(R, uSun1Dir)) * sunVis(vWorldPos, gN).x;
        col = mix(col, refl, clamp(f + 0.10, 0.0, 1.0) * glass); alpha = clamp(alpha + f * 0.8, 0.0, 1.0);
      }
      #ifdef REFRACT                                               // glass on the particle layer: the finished scene bent through the pane
        float a2 = clamp(alpha, 0.0, 1.0);
        if (uSoft > 0.5) {
          vec2 uv = gl_FragCoord.xy * uRes; float z = -(viewMatrix * vec4(vWorldPos, 1.0)).z; if (sceneZ(uv) < z - 0.02 * z - 0.3) discard;
          vec2 b = (viewMatrix * vec4(normalize(mix(gN, N, 0.12)), 0.0)).xy * vec2(uRes.x / uRes.y, 1.0) * min(0.020, 1.6 / z); if (sceneZ(uv + b) < z) b *= 0.0;
          vec3 bg = vec3(texture(uSceneTex, uv + b * 0.97).r, texture(uSceneTex, uv + b).g, texture(uSceneTex, uv + b * 1.03).b) * vec3(0.62, 0.80, 0.88);
          float f = clamp(0.05 + 0.95 * pow(1.0 - max(dot(N, V), 0.0), 5.0), 0.0, 1.0); vec3 R = reflect(-V, N); R.y = abs(R.y); vec3 rf = skyBase(R) * 1.2 + uSunCol * 2.6 * smoothstep(0.9965, 0.9993, dot(R, uSun1Dir)) * sunVis(vWorldPos, gN).x;
          col = mix(mix(bg, rf, clamp(f + 0.07, 0.0, 1.0)), applyAtmosphereFog(shade(vec3(0.22, 0.24, 0.26), 0.4, 0.4, gN, gN, V, vWorldPos, 1.0), vWorldPos), step(0.5, dmg) * 0.35); gl_FragColor = vec4(col, 1.0); return;
        }
        gl_FragColor = vec4(applyAtmosphereFog(col, vWorldPos) * a2, a2); return;
      #endif
      gl_FragColor = vec4(applyAtmosphereFog(col, vWorldPos), alpha);
    }`;

  // opts: { damage, alphaScale, emissive: [r,g,b], transparent, additive, side, inst (aInst attribute), grime 0..1 }
  gfx.modelMaterial = function (opts) {
    opts = opts || {};
    const T = gfx.tex;
    const m = new THREE.ShaderMaterial({
      uniforms: gfx.sharedUniforms({
        uMTex: { value: T.model }, uMNrm: { value: T.modelNorm }, uMacro: { value: T.macro },
        uDamage: { value: opts.damage || 0 }, uAlphaScale: { value: opts.alphaScale === undefined ? 1 : opts.alphaScale },
        uEmissiveTint: { value: V3(opts.emissive || [1.15, 1.05, 0.85]) }, uGrime: { value: opts.grime || 0 },
      }),
      defines: Object.assign({}, opts.inst ? { SF_INST: 1 } : {}, opts.refract ? { REFRACT: 1 } : {}),
      vertexShader: MODEL_VS, fragmentShader: gfx.GLSL_COMMON + MODEL_FS, side: opts.side || THREE.FrontSide,
    });
    if (opts.refract) Object.assign(m.uniforms, { uSceneTex: gfx.fxScene3, uDepth: gfx.fxDepth, uInvProj: gfx.fxInvProj, uRes: gfx.fxRes, uSoft: gfx.fxSoft });
    if (opts.transparent || opts.additive) {
      m.transparent = true; m.depthWrite = false; if (opts.refract) { m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; }
      if (opts.additive) m.blending = THREE.AdditiveBlending;
    }
    return m;
  };

  // Mesh(es) for a MeshBuilder: opaque + translucent parts in one Group. opts as modelMaterial.
  gfx.buildModel = function (mb, scale, opts) {
    const g = mb.toGeometry(scale || 1), group = new THREE.Group();
    if (g.opaque) group.add(new THREE.Mesh(g.opaque, gfx.modelMaterial(opts)));
    if (g.translucent) {
      const tm = new THREE.Mesh(g.translucent, gfx.modelMaterial(Object.assign({}, opts, { transparent: true })));
      tm.renderOrder = 2; group.add(tm);
    }
    return group;
  };

  // ---------------------------------------------------------------------------------------------------------
  // Object shadows: two orthographic cascades along sun 1 (near: crisp, around the ship; far: the base), each snapped
  // to whole shadow texels so nothing shimmers (from antigravity/src/main.js _updateLightSpaceMatrix). Casters are
  // objects with layer 1 (SF.gfx.castShadow); the terrain's own shadows come from SF.Fields.
  class Shadows {
    constructor() {
      this.enabled = true; this.maps = [null, null];
      const cam = this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2), sun = U.uSun1Dir.value;
      cam.position.set(sun.x * 800, sun.y * 800, sun.z * 800); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true); cam.layers.set(1);
      this.view = cam.matrixWorldInverse.clone();
      this.depthMat = new THREE.MeshDepthMaterial();          // handles instancing; colour writes are unused
      this.depthMat.polygonOffset = true; this.depthMat.polygonOffsetFactor = 1.6; this.depthMat.polygonOffsetUnits = 2.5;
      this.proj = [new THREE.Matrix4(), new THREE.Matrix4()]; this._v = new THREE.Vector3();
    }
    setSizes(sizes) {
      for (let i = 0; i < 2; i++) {
        if (this.maps[i]) { this.maps[i].depthTexture.dispose(); this.maps[i].dispose(); }
        const s = sizes[i] || 16, rt = this.maps[i] = new THREE.WebGLRenderTarget(s, s, { depthBuffer: true });
        const dt = rt.depthTexture = new THREE.DepthTexture(s, s);
        dt.format = THREE.DepthFormat; dt.type = THREE.UnsignedIntType; dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter;
        (i ? U.uShadowMap1 : U.uShadowMap0).value = dt;
        // clear it now: a depth texture that was never a target is not a shadow texture yet, and drawing with it fails
        const r = gfx.renderer, prev = r.getRenderTarget(); r.setRenderTarget(rt); r.clear(true, true, false); r.setRenderTarget(prev);
      }
      this.sizes = sizes;
      U.uShadowTexel.value.set(1.1 / (sizes[0] || 16), 1.1 / sizes[1], sizes[0] ? 1 : 0, 1);
    }
    update(fx, fy, fz) {
      const H = [SF.SHADOWS.NEAR_HALF * (this.close ? 0.05 : 1), SF.SHADOWS.FAR_HALF]; U.uShadowTexel.value.w = this.close ? 0.07 : 1;      // close: the cockpit's own shadows (2.3 units around the eye)
      for (let i = 0; i < 2; i++) {
        const E = H[i], texel = 2 * E / (this.sizes[i] || 16), v = this._v.set(fx, i ? 35 : fy, fz).applyMatrix4(this.view), c = this.cam;
        const x = Math.floor(v.x / texel) * texel, y = Math.floor(v.y / texel) * texel, D = i ? SF.SHADOWS.DEPTH_HALF : 260;
        c.left = x - E; c.right = x + E; c.bottom = y - E; c.top = y + E; c.near = -v.z - D; c.far = -v.z + D;
        c.updateProjectionMatrix();
        this.proj[i].copy(c.projectionMatrix);
        (i ? U.uShadowVP1 : U.uShadowVP0).value.multiplyMatrices(c.projectionMatrix, this.view);
      }
    }
    render(renderer, scene) {
      U.uShadowsEnabled.value = this.enabled ? 1 : 0;
      if (!this.enabled) return;
      const po = scene.overrideMaterial, pb = scene.background;
      scene.overrideMaterial = this.depthMat; scene.background = null;
      for (let i = 0; i < 2; i++) {
        if (!this.sizes[i]) continue;
        this.cam.projectionMatrix.copy(this.proj[i]); this.cam.projectionMatrixInverse.copy(this.proj[i]).invert();
        renderer.setRenderTarget(this.maps[i]); renderer.clear(true, true, false); renderer.render(scene, this.cam);
      }
      renderer.setRenderTarget(null);
      scene.overrideMaterial = po; scene.background = pb;
    }
  }
  gfx.castShadow = function (obj) { obj.traverse((o) => o.layers.enable(1)); return obj; };

  // ---------------------------------------------------------------------------------------------------------
  // Planar water reflection: the scene from the camera mirrored in the water plane (three's Reflector recipe: a
  // proper virtual camera + oblique near plane), so the real sky, terrain, buildings and fires are in the water.
  class Reflection {
    constructor() {
      this.cam = new THREE.PerspectiveCamera(); this.rt = null; this.cam.layers.enable(2);      // layer 2: the player's hull, mirrored even in the cockpit view
      this.matrix = new THREE.Matrix4(); this.on = false; this.rendering = false;
      this._n = new THREE.Vector3(0, 1, 0); this._p = new THREE.Vector3(); this._t = new THREE.Vector3(); this._u = new THREE.Vector3();
      this._pl = new THREE.Plane(); this._c4 = new THREE.Vector4(); this._q = new THREE.Vector4();
    }
    resize(w, h) {
      if (this.rt) this.rt.dispose();
      this.rt = new THREE.WebGLRenderTarget(Math.max(4, w), Math.max(4, h), { type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    }
    render(renderer, scene, fxScene, camera) {
      const Y = SF.WATER_Y, c = this.cam, p = camera.position;
      this._u.set(0, 1, 0).transformDirection(camera.matrixWorld); camera.getWorldDirection(this._t);
      c.position.set(p.x, 2 * Y - p.y, p.z);
      c.up.set(this._u.x, -this._u.y, this._u.z);
      this._t.y = -this._t.y; c.lookAt(this._p.copy(c.position).add(this._t));
      c.far = camera.far; c.near = camera.near; c.projectionMatrix.copy(camera.projectionMatrix);
      c.updateMatrixWorld();
      this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
      // oblique near plane at the water (Lengyel)
      const pl = this._pl.setFromNormalAndCoplanarPoint(this._n, this._p.set(0, Y - 0.12, 0)).applyMatrix4(c.matrixWorldInverse), k = this._c4.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
      const m = c.projectionMatrix, e = m.elements, q = this._q;
      q.x = (Math.sign(k.x) + e[8]) / e[0]; q.y = (Math.sign(k.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14];
      k.multiplyScalar(2 / k.dot(q)); e[2] = k.x; e[6] = k.y; e[10] = k.z + 1; e[14] = k.w;
      c.projectionMatrixInverse.copy(m).invert();
      const prev = renderer.getRenderTarget(), ac = renderer.autoClear;
      this.rendering = true;
      renderer.setRenderTarget(this.rt); renderer.render(scene, c);
      if (fxScene) { renderer.autoClear = false; gfx.fxSoft.value = 0; renderer.render(fxScene, c); gfx.fxSoft.value = 1; renderer.autoClear = ac; }
      this.rendering = false;
      renderer.setRenderTarget(prev);
    }
  }
  // soft particles read these (sf_fx.js); sf_post.js fills them
  gfx.fxDepth = { value: null }; gfx.fxInvProj = { value: new THREE.Matrix4() }; gfx.fxRes = { value: new THREE.Vector2() }; gfx.fxSoft = { value: 1 }; gfx.fxScene3 = { value: null };

  // ---------------------------------------------------------------------------------------------------------
  gfx.init = function (renderer, scene) {
    gfx.renderer = renderer; gfx.scene = scene; gfx.fxScene = new THREE.Scene();
    renderer.info.autoReset = false;                               // F3 counts every pass of a frame
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    gfx.skyMat = new THREE.ShaderMaterial({
      uniforms: gfx.sharedUniforms({ uInvViewProj: { value: new THREE.Matrix4() }, uClouds: { value: null }, uSunDisc: { value: 1 }, uSkyPx: { value: 0.001 } }),
      vertexShader: SKY_VS, fragmentShader: gfx.GLSL_SKY + SKY_FS, depthTest: false, depthWrite: false,
    });
    gfx.sky = new THREE.Mesh(sg, gfx.skyMat);
    gfx.sky.frustumCulled = false; gfx.sky.renderOrder = -1000;
    gfx._ivp = new THREE.Matrix4();
    gfx.sky.onBeforeRender = (r, s, cam) => {
      const u = gfx.skyMat.uniforms;
      u.uInvViewProj.value.multiplyMatrices(cam.matrixWorld, gfx._ivp.copy(cam.projectionMatrix).invert());
      u.uSunDisc.value = gfx.reflection.rendering ? 0.3 : 1;      // the water adds its own sharp glitter
      u.uSkyPx.value = 1.3 / Math.max(200, gfx.post.h || 900); gfx.skyMat.uniformsNeedUpdate = true;
    };
    scene.add(gfx.sky);
    gfx.tex = SF.textures.create(renderer);
    Object.assign(gfx.tex, SF.matgen.build(renderer, 1024)); U.uCloudSh.value = gfx.tex.macro;
    gfx.cloudMat = new THREE.ShaderMaterial({ uniforms: gfx.sharedUniforms(), vertexShader: FS_VS, fragmentShader: gfx.GLSL_SKY + CLOUD_FS, depthTest: false, depthWrite: false });
    gfx.shadows = new Shadows(); gfx.reflection = new Reflection(); gfx.post = new SF.Post();
    gfx.fields = new SF.Fields(renderer);
    U.uLightTex.value = gfx.fields.light.texture; U.uShoreTex.value = gfx.fields.shore.texture; U.uGlowTex.value = gfx.fields.glow.texture;
    gfx.usePost = true; gfx._cloudAge = 0;
    gfx.applyQuality(gfx.quality.id);
  };
  gfx.applyQuality = function (id) {
    const Q = gfx.quality = PRESETS[id] || PRESETS.high;
    gfx.shadows.setSizes(Q.shadow);
    if (gfx.clouds) gfx.clouds.dispose();
    gfx.clouds = new THREE.WebGLRenderTarget(Q.cloudW, Q.cloudW / 8, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    gfx.skyMat.uniforms.uClouds.value = gfx.clouds.texture; gfx._cloudAge = 1e9;
    U.uDetail.value = Q.detail;
    if (gfx.post.w) gfx.resize(gfx.post.w, gfx.post.h, true);
    if (gfx.onQuality) gfx.onQuality(Q);
    return Q;
  };
  gfx.setPlanet = function (graphics) {
    const L = gfx.look = SF.PLANET_LOOK[graphics] || EARTH;
    const m = { uSunCol: 'sun1', uSun2Col: 'sun2', uSkyZ: 'zenith', uSkyM: 'mid', uSkyL: 'low', uSkyH: 'horizon', uSkyS: 'horizonSun', uSkyG: 'glow', uCloudCol: 'cloud', uAmbUp: 'ambUp', uAmbDn: 'ambDn' };
    for (const k in m) U[k].value.fromArray(L[m[k]]);
    gfx._cloudAge = 1e9;
    return L;
  };

  // focus: scene position the shadow cascades centre on (the ship). time: seconds.
  gfx.update = function (camera, fx, fy, fz, time) {
    U.uTime.value = time;
    camera.updateMatrixWorld();
    gfx.shadows.update(fx, fy, fz);
  };
  // GPU time of the whole frame (EXT_disjoint_timer_query_webgl2, where the browser has it), every 8th frame, smoothed
  const timer = gfx.timer = { ext: null, q: null, wait: false, ms: 0, n: 0 };
  function timerBegin(r) {
    const gl = r.getContext(); if (timer.ext === null) timer.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') || false; if (!timer.ext) return false;
    if (timer.wait) { if (gl.getQueryParameter(timer.q, gl.QUERY_RESULT_AVAILABLE)) { const ms = gl.getQueryParameter(timer.q, gl.QUERY_RESULT) / 1e6; if (!gl.getParameter(timer.ext.GPU_DISJOINT_EXT)) timer.ms = timer.ms ? timer.ms + (ms - timer.ms) * 0.12 : ms; timer.wait = false; } return false; }
    if (timer.n++ % 8) return false; timer.q = timer.q || gl.createQuery(); gl.beginQuery(timer.ext.TIME_ELAPSED_EXT, timer.q); return true;
  }
  gfx.render = function (renderer, scene, camera) {
    const timed = timerBegin(renderer); drawFrame(renderer, scene, camera);
    if (timed) { renderer.getContext().endQuery(timer.ext.TIME_ELAPSED_EXT); timer.wait = true; }
  };
  function drawFrame(renderer, scene, camera) {
    renderer.info.reset();
    gfx.fields.update(U.uSun1Dir.value, U.uSun2Dir.value, SF.burn);
    if (gfx._cloudAge++ > (gfx.quality.detail ? 24 : 1e8)) {      // the clouds drift slowly: refresh the panorama now and then
      gfx._cloudAge = 0; gfx.post.pass(renderer, gfx.cloudMat, gfx.clouds); renderer.setRenderTarget(null);
    }
    gfx.shadows.render(renderer, scene);
    if (!gfx.usePost) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
    const R = gfx.reflection, w = gfx.water;
    R.on = !!(gfx.quality.reflect && w && w.visible && gfx.fields.hasSea && camera.isPerspectiveCamera && camera.position.y > SF.WATER_Y + 0.02);
    if (R.on) {
      const hide = gfx.noReflect || [], vis = hide.map((o) => o.visible); const pr = gfx.patchR, pr0 = pr ? pr.value : 0; if (pr) pr.value = 0;      // the mirror shows the coarse ground
      w.visible = false; for (const o of hide) o.visible = false;
      R.render(renderer, scene, gfx.fxScene, camera);
      w.visible = true; hide.forEach((o, i) => { o.visible = vis[i]; }); if (pr) pr.value = pr0;
    }
    if (w) { w.material.uniforms.uReflOn.value = R.on ? 1 : 0; w.material.uniforms.uRefl.value = R.on ? R.rt.texture : null; w.material.uniforms.uReflMat.value.copy(R.matrix); }
    gfx.post.render(renderer, scene, gfx.fxScene, camera);
  }
  gfx.resize = function (w, h, force) {
    gfx.post.resize(w, h, force);
    const k = gfx.quality.reflect || 0.25; gfx.reflection.resize(Math.round(w * k), Math.round(h * k));
  };
})(window);
