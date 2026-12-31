// sf_post.js — the post chain (polish run): scene (MSAA, half float, depth texture) -> half-res ambient occlusion +
// sunlit haze through the terrain's shadow planes -> particles on their own full-res layer (they read the depth: soft
// edges, no MSAA cost) -> merge -> 6-level bloom pyramid -> lens ghosts, ACES, grade, vignette, sRGB, dither.
// Replaces antigravity/src/postfx.js (bright pass + two Gaussians). G toggles the bloom. invented look.
// For other modules: SF.gfx.lum = the brightness of the picture a moment ago, Float32Array(144), 16 columns x 9 rows, 0 black
// .. 1 white as the eye sees it on the screen, row 0 at the top; null until the first one is there (and on LOW). It is
// read back without waiting (a copy on the card, fetched when it is ready, a few frames later). SF.gfx.lumAt(x, y): the
// same at a place of the screen (0..1 from the top left), 0.4 while there is none.
(function (root) {
  'use strict';
  const SF = root.SF, gfx = SF.gfx, U = gfx.U;

  const FS_VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  // uWaterPl: the water plane in view space (xyz normal, w = the camera's height over it; w = 0: no water in the picture).
  // Water writes no depth, so under it the buffer holds the sea bed: a point below the plane is pulled up along its view
  // ray onto the surface. AO, haze and motion blur then treat the sea as the surface it is (look 3).
  const DEPTH = /* glsl */`
    uniform sampler2D uDepth; uniform mat4 uInvProj; uniform vec2 uPx; uniform vec4 uWaterPl;
    vec3 onWater(vec3 p) { if (uWaterPl.w > 0.0) { float s = dot(uWaterPl.xyz, p) + uWaterPl.w; if (s < 0.0) p *= uWaterPl.w / (uWaterPl.w - s); } return p; }
    vec3 viewPos(vec2 uv) { vec4 p = uInvProj * vec4(vec3(uv, texture(uDepth, uv).r) * 2.0 - 1.0, 1.0); return onWater(p.xyz / p.w); }
    // a whole depth texel: its own depth at its own centre. (A uv between two texels pairs the depth of one with the
    // place of another; on far flat ground seen at a grazing angle that is a step of several units.)
    vec3 texelPos(ivec2 t) { vec4 p = uInvProj * vec4(vec3((vec2(t) + 0.5) * uPx, texelFetch(uDepth, clamp(t, ivec2(0), textureSize(uDepth, 0) - 1), 0).r) * 2.0 - 1.0, 1.0); return onWater(p.xyz / p.w); }
    float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;
  // Half-size pass over the full-size depth buffer: its pixel centres lie exactly on the line between two depth rows
  // (and columns), where a nearest lookup by uv goes to either side by rounding. On some screen rows the pixel and its
  // neighbour one row up then read the same texel, the normal turned to face the camera and far flat ground (the sea
  // most of all) got a dark row every few dozen pixels: the "dark lines across the screen" of look 3. So every lookup
  // here is a whole texel (texelPos).
  const AO_FS = /* glsl */`
    varying vec2 vUv; uniform int uDirs, uSteps; uniform float uProjY;
    ${DEPTH}
    void main() {
      ivec2 c = ivec2(gl_FragCoord.xy) * 2; vec3 P = texelPos(c);
      if (P.z < -700.0) { gl_FragColor = vec4(1.0, -P.z, 0.0, 1.0); return; }
      vec3 r = texelPos(c + ivec2(1, 0)) - P, l = P - texelPos(c - ivec2(1, 0)), u = texelPos(c + ivec2(0, 1)) - P, d = P - texelPos(c - ivec2(0, 1));
      vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
      float R = clamp(-P.z * 0.10, 0.5, 9.0), rad = min(R * uProjY / -P.z * 0.5, 0.16), n0 = ign(gl_FragCoord.xy), n1 = ign(gl_FragCoord.yx + 17.0), occ = 0.0;
      for (int i = 0; i < 8; i++) {
        if (i >= uDirs) break;
        float a = (float(i) + n0) * 6.2831853 / float(uDirs); vec2 dir = vec2(cos(a), sin(a)) / uPx.y; float hz = 0.0;      // in depth texels
        for (int s = 0; s < 6; s++) {
          if (s >= uSteps) break;
          float t = (float(s) + n1) / float(uSteps); vec3 q = texelPos(c + ivec2(floor(dir * (rad * t * t + uPx.y) + 0.5))) - P; float L = length(q);
          hz = max(hz, (dot(q, N) / max(L, 1e-4) - 0.12) * clamp(1.0 - L / (R * 1.6), 0.0, 1.0));
        }
        occ += hz;
      }
      gl_FragColor = vec4(mix(1.0, clamp(1.0 - occ / float(uDirs) * 1.55, 0.0, 1.0), 0.45 + 0.55 * smoothstep(1.0, 2.6, -P.z)), -P.z, 0.0, 1.0);      // half strength inside the cockpit
    }`;
  // sunlight in the air. The way through it is walked in uN steps: where the land or a cloud keeps the sun away it stays dark, so shafts stand between mountains and under gaps in the
  // clouds. And the mist that lies in the valleys (uMist: how thick a unit, up to what height, how quickly it ends above that, how strong the shafts are): the hills rise out of it.
  // rgb: light that is added, a: how much of what lies behind is hidden
  const HAZE_FS = /* glsl */`
    varying vec2 vUv; uniform mat4 uCamWorld; uniform vec3 uCamP, uAmbUp; uniform vec4 uMist, uCloudVol; uniform float uCloudAmt; uniform int uN; uniform sampler2D uLightTex, uDynTex; uniform highp sampler3D uNoise3;
    ${DEPTH}
    #if SF_TIER > 1
      // ULTRA: what stands in the light throws its shadow through the air as well (towers, bridges, ships), and small lights have a halo in it
      uniform highp sampler2DShadow uShadowMap; uniform mat4 uShadowVP0, uShadowVP1, uShadowVP2; uniform vec4 uShadowR0, uShadowR1, uShadowR2, uLightsPosRad[12], uLightsColor[12]; uniform int uLightCount, uShadowsEnabled;
      float past(vec3 p) {
        vec3 q = (uShadowVP0 * vec4(p, 1.0)).xyz * 0.5 + 0.5; vec4 R = uShadowR0; vec2 e = abs(q.xy - 0.5);
        if (max(e.x, e.y) > 0.48) { q = (uShadowVP1 * vec4(p, 1.0)).xyz * 0.5 + 0.5; R = uShadowR1; e = abs(q.xy - 0.5); if (max(e.x, e.y) > 0.485) { q = (uShadowVP2 * vec4(p, 1.0)).xyz * 0.5 + 0.5; R = uShadowR2; e = abs(q.xy - 0.5); if (max(e.x, e.y) > 0.49) return 1.0; } }
        return q.z > 0.999 ? 1.0 : textureGrad(uShadowMap, vec3(R.xy + q.xy * R.zw, q.z - 0.0004), vec2(0.0), vec2(0.0));
      }
      // a halo is a small thing round its lamp: at most ten units wide (a great blast fourteen), gone when the lamp comes so near that one would sit in it, and all of them together have a
      // shoulder. A salvo in front of the ship must not colour the picture
      vec3 halos(vec3 dir, float L) {
        vec3 g = vec3(0.0); for (int i = 0; i < 12; i++) {
          if (i >= uLightCount) break; vec3 v = uLightsPosRad[i].xyz - uCamP; float b = dot(v, dir), h = sqrt(max(dot(v, v) - b * b, 0.0)), r = uLightsPosRad[i].w, R = min(4.0 + r * 0.14, 14.0), w = max(1.0 - h / R, 0.0); if (w <= 0.0 || b < 0.0) continue;
          float far = smoothstep(R * 1.2, R * 4.0, b) * smoothstep(-R * 0.4, R * 0.4, L - b); g += uLightsColor[i].rgb * (min(uLightsColor[i].a, 4.0) * w * w * w * far);
        }
        return g / (1.0 + dot(g, vec3(0.3, 0.6, 0.1)) * 0.5);
      }
    #endif
    void main() {
      vec3 vp = viewPos(vUv); float L = min(length(vp), uN > 20 ? 1300.0 : 900.0); vec3 dir = normalize(mat3(uCamWorld) * vp), M = vec3(0.0); float sum = 0.0, T = 1.0, j = ign(gl_FragCoord.xy), c = dot(dir, uSun1Dir); vec2 slant = uSun1Dir.xz / max(uSun1Dir.y, 0.06);
      vec3 inMist = uSunCol * (0.10 + 0.16 * pow(max(c, 0.0), 3.0) + 0.42 * pow(max(c, 0.0), 24.0)), dark = uAmbUp * 0.62;
      for (int i = 0; i < 72; i++) {
        if (i >= uN) break;
        float t = (float(i) + j) / float(uN); t = t * t; float dt = 2.0 * sqrt(t) / float(uN); vec3 p = uCamP + dir * L * t; float y = max(p.y, 0.0);
        float s = smoothstep(-6.0, 2.0, p.y - texture(uLightTex, (vec2(-p.x, p.z) / 8.0 + 0.5) / 256.0).r);
        if (uMist.w > 0.0 && s > 0.0 && y < uCloudVol.x) { vec2 q = p.xz - slant * y; s *= mix(1.0, texture(uDynTex, (vec2(-q.x, q.y) / 8.0 + 0.5) / 256.0).b, uMist.w); }
        #if SF_TIER > 1
          if (s > 0.0 && uShadowsEnabled > 0) s *= past(p);
          { vec3 q = vec3(p.x + uTime * 2.1, p.z - uTime * 0.9, p.y * 1.6) / 2048.0; sum += s * (exp(-y / 120.0) * 0.85 + exp(-y / 34.0) * 2.1 * smoothstep(0.30, 0.72, textureLod(uNoise3, q * 11.0, 0.0).g)) * dt; }      // over the ground hangs dust, thick here and thin there
        #else
        sum += s * exp(-y / 120.0) * dt;
        #endif
        if (uMist.x > 0.0 && y < uMist.y + uMist.z * 5.0) {
          vec3 q = vec3(p.x + uTime * 1.6, p.z - uTime * 0.7, p.y * 2.0) / 2048.0; float n = textureLod(uNoise3, q * 5.0, 0.0).g * 0.65 + textureLod(uNoise3, q * 21.0, 0.0).g * 0.35, d = uMist.x * exp(-max(y - uMist.y * (0.4 + 1.2 * n), 0.0) / uMist.z) * smoothstep(0.30, 0.62, n);
          float k = 1.0 - exp(-d * dt * L); M += T * k * (inMist * s + dark); T *= 1.0 - k;
        }
      }
      float ph = 0.10 + 0.55 * pow(max(c, 0.0), 6.0) + 0.9 * pow(max(c, 0.0), 40.0);
      if (uRainbow.x > 0.0) M += rainbow(dir) * uSunCol * uRainbow.x * (1.0 - exp(-L / 260.0)) * T;      // it hangs in the rain between us and what is far
      #if SF_TIER > 1
        M += halos(dir, length(vp)) * mix(0.012, 0.045, smoothstep(0.10, 1.20, dot(uSunCol, vec3(0.21, 0.72, 0.07))));      // (at night the eye is wide open: the same halo would be a fog)
      #endif
      gl_FragColor = vec4(uSkyG * ph * sum * L * 0.00062 + M, 1.0 - T);
    }`;
  const BLUR_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uAO, uHz; uniform vec2 uDir;
    layout(location = 0) out vec4 oAO; layout(location = 1) out vec4 oHz;
    void main() {
      vec2 c = texture(uAO, vUv).rg; float s = c.r, w = 1.0; vec4 h = texture(uHz, vUv); float hw = 1.0;
      for (int i = -3; i <= 3; i++) {
        if (i == 0) continue;
        vec2 uv = vUv + uDir * float(i); vec2 q = texture(uAO, uv).rg; float k = exp(-abs(q.g - c.g) * 7.0 / (c.g * 0.06 + 0.4)); s += q.r * k; w += k;
        h += texture(uHz, uv) * (k + 0.05); hw += k + 0.05;
      }
      oAO = vec4(s / w, c.g, 0.0, 1.0); oHz = h / hw;
    }`;
  const MERGE_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uScene, uFx, uAO, uHz; uniform float uAOk, uHzk, uTime, uFxOn; uniform vec4 uWave[6]; uniform int uWaveN;
    ${DEPTH}
    ${SF.GLSL_AIR}
    void main() {
      // air bent by blast waves (w > 0: a ring of radius z) and hot exhaust (w < 0: a shimmering spot)
      vec2 uvD = vUv; float asp = uPx.y / uPx.x;
      for (int i = 0; i < 6; i++) {
        if (i >= uWaveN) break; vec4 q = uWave[i]; vec2 d = (vUv - q.xy) * vec2(asp, 1.0); float l = length(d);
        if (q.w > 0.0) { float r = (l - q.z) / (0.16 * q.z + 0.006); uvD -= d / max(l, 1e-4) * exp(-r * r) * q.w / vec2(asp, 1.0); }
        else { float k = exp(-l * l / (q.z * q.z)); uvD += vec2(sin(vUv.y * 420.0 - uTime * 23.0) + sin(vUv.y * 790.0 + vUv.x * 310.0 - uTime * 41.0), cos(vUv.x * 510.0 + vUv.y * 260.0 - uTime * 31.0)) * k * -q.w; }
      }
      // the fighter (or the cockpit) itself stays still: only what is behind it bends
      if (uWaveN > 0 && uvD != vUv) { float keep = smoothstep(13.0, 17.0, min(-viewPos(vUv).z, -viewPos(uvD).z)); uvD = mix(vUv, uvD, keep);
      }
      #define vUv uvD
      vec3 c = min(max(texture(uScene, vUv).rgb, 0.0), vec3(60.0)); float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      if (uAOk > 0.0) { float a = mix(1.0, texture(uAO, vUv).r, uAOk); c *= mix(vec3(a), vec3(1.0), smoothstep(0.7, 2.6, l)); }
      if (uHzk > 0.0) { vec4 h = texture(uHz, vUv); c = c * (1.0 - h.a) + h.rgb; }
      if (uAirOn > 0.5) { float z = texture(uDepth, vUv).r; vec4 q = uInvProj * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0), a = airAt(vUv, z > 0.99999 ? 2000.0 : length(q.xyz / q.w)); c = c * a.a + a.rgb; }      // the clouds (sf_air.js); on ULTRA they are in the picture already
      if (uFxOn > 0.5) { vec4 f = texture(uFx, vUv); c = c * (1.0 - clamp(f.a, 0.0, 1.0)) + min(max(f.rgb, 0.0), vec3(60.0)); }
      gl_FragColor = vec4(c, 1.0);
    }`;
  // LOW and phones: the clouds straight over the picture (premultiplied: what they add, how much of what lies behind shines through); the effects are drawn over that. No second and no third picture of full size
  const OVER_FS = /* glsl */`
    uniform mat4 uInvProj; uniform highp sampler2D uDepth;
    ${SF.GLSL_AIR}
    void main() { ivec2 c = ivec2(gl_FragCoord.xy); vec2 uv = gl_FragCoord.xy / vec2(textureSize(uDepth, 0)); float z = texelFetch(uDepth, c, 0).r, w = uInvProj[2][3] * (z * 2.0 - 1.0) + uInvProj[3][3]; vec2 q = vec2(uInvProj[0][0], uInvProj[1][1]) * (uv * 2.0 - 1.0); gl_FragColor = airAt(uv, z > 0.99999 ? 2000.0 : length(vec3(q, 1.0)) / w); }`;
  // the first and only large step of LOW's glow: a quarter of the size at once, every texel of the picture in it (four looks between texels), so nothing small and bright flickers
  const QUART_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uT, uEye; uniform vec2 uPx; uniform float uFirst; float ex = 1.0;
    vec3 s(vec2 o) { vec3 c = texture(uT, vUv + o * uPx).rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return c * (smoothstep(1.0, 4.2, l * ex) / (1.0 + l * 0.055)); }
    void main() { ex = uFirst * exp2(texelFetch(uEye, ivec2(0), 0).r); gl_FragColor = vec4((s(vec2(-1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0))) * 0.25, 1.0); }`;
  // camera motion blur from the depth buffer: what is near (ship, cockpit) stays sharp and does not smear into the rest
  const BLURM_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uT; uniform mat4 uReproj; uniform float uK; uniform int uN;
    ${DEPTH}
    void main() {
      float z = texture(uDepth, vUv).r; vec4 q = uReproj * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0); vec2 v = (vUv - (q.xy / q.w * 0.5 + 0.5)) * uK;
      float far = smoothstep(7.5, 15.0, -viewPos(vUv).z), l = length(v); v *= min(1.0, 0.014 / max(l, 1e-5)) * far; vec3 c = texture(uT, vUv).rgb;
      if (l * far > 0.0006) {
        float w = 1.0, j = (ign(gl_FragCoord.xy) - 0.5) * 0.4; c = min(c, vec3(24.0));      // (more of this noise was a hatching on soft clouds; less, and hard edges show steps)
       
        for (int i = 0; i < 14; i++) { if (i >= uN) break; float t = (float(i) + 0.5 + j) / float(uN) - 0.5; vec2 uv = vUv + v * t; float k = smoothstep(7.5, 15.0, -viewPos(uv).z) + 0.001; c += min(texture(uT, uv).rgb, vec3(24.0)) * k; w += k; } c /= w;
      }
      gl_FragColor = vec4(c, 1.0);
    }`;
  const DOWN_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uT, uEye; uniform vec2 uPx; uniform float uFirst; float ex = 1.0;      // uFirst: the first step picks what glows (exposure of the picture, else 0): what is bright for the eye of this moment. Snow at noon is no lamp, a window at night is one
    vec3 s(vec2 o) { vec3 c = texture(uT, vUv + o * uPx).rgb; if (uFirst > 0.0) { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c *= smoothstep(1.0, 4.2, l * ex) / (1.0 + l * 0.055); } return c; }
    void main() {
      if (uFirst > 0.0) ex = uFirst * exp2(texelFetch(uEye, ivec2(0), 0).r);
      vec3 c = s(vec2(0.0)) * 0.125;
      c += (s(vec2(-1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0))) * 0.125;
      c += (s(vec2(-2.0, 0.0)) + s(vec2(2.0, 0.0)) + s(vec2(0.0, -2.0)) + s(vec2(0.0, 2.0))) * 0.0625;
      c += (s(vec2(-2.0)) + s(vec2(2.0, -2.0)) + s(vec2(-2.0, 2.0)) + s(vec2(2.0))) * 0.03125;
      gl_FragColor = vec4(c, 1.0);
    }`;
  const UP_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uT, uBase; uniform vec2 uPx; uniform float uK;
    void main() {
      vec3 c = texture(uT, vUv).rgb * 4.0;
      c += (texture(uT, vUv + vec2(uPx.x, 0.0)).rgb + texture(uT, vUv - vec2(uPx.x, 0.0)).rgb + texture(uT, vUv + vec2(0.0, uPx.y)).rgb + texture(uT, vUv - vec2(0.0, uPx.y)).rgb) * 2.0;
      c += texture(uT, vUv + uPx).rgb + texture(uT, vUv - uPx).rgb + texture(uT, vUv + vec2(uPx.x, -uPx.y)).rgb + texture(uT, vUv + vec2(-uPx.x, uPx.y)).rgb;
      gl_FragColor = vec4(texture(uBase, vUv).rgb + c / 16.0 * uK, 1.0);
    }`;
  // light -> screen. uGrade.w picks the curve: 0 ACES, 1 AgX, 2 our own, which keeps the hue
  const TONE = /* glsl */`
    uniform vec4 uGrade;
    // ACES fit (Stephen Hill): RRT + ODT, linear sRGB in and out
    vec3 aces(vec3 c) {
      c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
      c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
      return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
    }
    // AgX (Troy Sobotka), the short fit by Benjamin Wrensch: a softer shoulder than ACES, bright colours fade toward white
    // instead of clipping to a pure hue. Linear sRGB in and out.
    vec3 agx(vec3 c) {
      c = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104) * max(c, 1e-10);
      c = (clamp(log2(c), -12.47393, 4.026069) + 12.47393) / 16.5;
      vec3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
      c = pow(max(c, 0.0), vec3(1.42));                               // the 'punchy' look: AgX alone is flat
      c = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116) * c;
      return pow(clamp(c, 0.0, 1.0), vec3(2.2));
    }
    // our own: one film curve, put on the brightest channel (the hue stays: a blue sky stays blue, a red lamp red) and on every
    // channel for itself (fire runs from red over orange to white), half of each; what is very bright walks to white
    vec3 film(vec3 x) { return (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081); }
    vec3 keepHue(vec3 c) {
      c = max(c, 0.0); float m = max(max(c.r, c.g), max(c.b, 1e-5)); vec3 each = film(c), one = c / m * film(vec3(m)).x;
      one = mix(one, vec3(film(vec3(m)).x), smoothstep(2.0, 24.0, m) * 0.75);
      return clamp(mix(one, each, 0.5), 0.0, 1.0);
    }
    vec3 tone(vec3 c) { return uGrade.w > 1.5 ? keepHue(c) : uGrade.w > 0.5 ? agx(c) : aces(c); }`;
  const COMPOSITE_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uScene, uBloom, uEye, uEyeWas; uniform float uEyeK, uBloomK, uExposure, uSharp, uTime; uniform vec2 uPx; uniform vec3 uFlare;
    uniform vec3 uGradeLo, uGradeHi; uniform float uGradeEx;      // SF.GRADES: saturation, vignette, S-curve, tone curve; shadow and highlight tints; gain
    uniform sampler2D uLoc, uLocWas; uniform float uLocK, uGlare; uniform vec2 uGrain;
    #if SF_TIER == 1
    // HIGH: what the camera's motion smears, in this pass: what is near (ship, cockpit) stays sharp and does not smear into the rest (ULTRA: BLURM_FS)
    uniform highp sampler2D uDepth; uniform mat4 uReproj, uInvProj; uniform vec2 uSmear;      // x: how much of the way, y: how many looks
    float far1(float z) { return smoothstep(7.5, 15.0, 1.0 / (uInvProj[2][3] * (z * 2.0 - 1.0) + uInvProj[3][3])); }
    #endif
    uniform vec4 uShade;      // a menu lies over the picture: how much light is left (x), at the left edge (y), how far that reaches (z), and how much top and bottom lose (w)
    ${TONE}
    float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
    vec3 squash(vec3 c, float k) { c = max(c, 0.0) * k; return c / (1.0 + max(c.r, max(c.g, c.b))); }
    #if SF_TIER < 2
      varying vec4 vEye;      // the eye, the light round this place, the menu's shade: reckoned for the corners of a coarse grid (LEAN_VS)
      #define AROUND vEye.z
    #else
      #define AROUND mix(around(uLocWas), around(uLoc), uEyeK)
    #endif
    // the light round a place of the picture, powers of two, from the grid of 16 x 9: four looks make a soft hill of every field
    float around(sampler2D t) {
      const vec2 S = vec2(${'16.0, 9.0'}); vec2 p = vUv * S - 0.5, i = floor(p), f = p - i, a = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, d = f * f * f / 6.0, b = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, c = 1.0 - a - b - d, g0 = a + b, g1 = c + d; vec4 u = vec4(i - 0.5 + b / g0, i + 1.5 + d / g1) / S.xyxy;
      return (textureLod(t, u.xy, 0.0).r * g0.x + textureLod(t, u.zy, 0.0).r * g1.x) * g0.y + (textureLod(t, u.xw, 0.0).r * g0.x + textureLod(t, u.zw, 0.0).r * g1.x) * g1.y;
    }
    void main() {
      vec3 c = texture(uScene, vUv).rgb; float still = 1.0;
      #if SF_TIER == 1
      if (uSmear.y > 0.5) {
        float z = texture(uDepth, vUv).r; vec4 q = uReproj * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0); vec2 v = (vUv - (q.xy / q.w * 0.5 + 0.5)) * uSmear.x; float f = far1(z), l = length(v); v *= min(1.0, 0.014 / max(l, 1e-5)) * f;
        if (l * f > 0.0006) {
          float w = 1.0, j = (ign(gl_FragCoord.xy) - 0.5) * 0.4; c = min(c, vec3(24.0)); for (int i = 0; i < 8; i++) { if (float(i) >= uSmear.y) break; vec2 uv = vUv + v * ((float(i) + 0.5 + j) / uSmear.y - 0.5); float k = far1(texture(uDepth, uv).r) + 0.001; c += min(texture(uScene, uv).rgb, vec3(24.0)) * k; w += k; } c /= w; still = 1.0 - smoothstep(0.0006, 0.0025, l * f);
        }
      }
      #endif
      if (uSharp > 0.5) {                                           // ULTRA: the frames laid over each other are calm but soft. Sharper as far as the neighbours allow, so no edge gets a rim (after AMD's RCAS)
        float k = uExposure * uGradeEx * exp2(texelFetch(uEye, ivec2(0), 0).r); vec3 e = squash(c, k), b = squash(texture(uScene, vUv + vec2(0.0, uPx.y)).rgb, k), d = squash(texture(uScene, vUv - vec2(uPx.x, 0.0)).rgb, k), f = squash(texture(uScene, vUv + vec2(uPx.x, 0.0)).rgb, k), h = squash(texture(uScene, vUv - vec2(0.0, uPx.y)).rgb, k);
        vec3 lo = min(min(b, d), min(f, h)), hi = max(max(b, d), max(f, h)), l3 = max(-min(lo, e) / (4.0 * hi + 1e-4), (1.0 - max(hi, e)) / (4.0 * lo - 4.0 - 1e-4)); float lobe = max(-0.1875, min(max(l3.r, max(l3.g, l3.b)), 0.0)) * uSharp;
        // (a lone dark point among bright ones was pulled down to black: dots beside the twigs on snow. It may pass its neighbours by three tenths, no more; the same upward)
        e = clamp((lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0), 0.7 * min(lo, e), min(0.3 + 0.7 * max(hi, e), 0.9995)); c = e / ((1.0 - max(e.r, max(e.g, e.b))) * k);
      } else if (uSharp * still > 0.0) {                            // a light unsharp on what is not already glowing
        vec3 b = (texture(uScene, vUv + vec2(uPx.x, 0.0)).rgb + texture(uScene, vUv - vec2(uPx.x, 0.0)).rgb + texture(uScene, vUv + vec2(0.0, uPx.y)).rgb + texture(uScene, vUv - vec2(0.0, uPx.y)).rgb) * 0.25;
        c = max(c + clamp(c - b, -0.12, 0.12) * (uSharp * still), 0.0);
      }
      c += texture(uBloom, vUv).rgb * uBloomK;
      if (uFlare.z > 0.0) {                                         // a restrained lens flare: three faint ghosts
        vec2 s = uFlare.xy, v = vec2(0.5) - s; float asp = uPx.y / uPx.x;
        for (int i = 0; i < 3; i++) {
          float k = i == 0 ? 0.62 : i == 1 ? 1.38 : 1.85, r = i == 0 ? 0.030 : i == 1 ? 0.052 : 0.085; vec2 d = (vUv - s - v * k) * vec2(asp, 1.0);
          float g = smoothstep(r, r * 0.82, length(d)) * (0.45 + 0.55 * smoothstep(r * 0.5, r, length(d)));
          c += (i == 0 ? vec3(0.8, 0.55, 0.40) : i == 1 ? vec3(0.35, 0.60, 0.75) : vec3(0.8, 0.55, 0.30)) * g * 0.020 * uFlare.z;
        }
      }
      if (uGlare > 0.0 && uFlare.z > 0.0) {                         // ULTRA: looking into the sun blinds a little: its rim dissolves in its own light, as in every lens and every eye. As strong as it shines there now (a cloud before it: hardly)
        float r = length((vUv - uFlare.xy) * vec2(uPx.y / uPx.x, 1.0)); vec3 b = min(textureLod(uBloom, clamp(uFlare.xy, 0.0, 1.0), 0.0).rgb, vec3(16.0)); b *= pow(b / max(max(b.r, max(b.g, b.b)), 1e-3), vec3(1.6)); c += b * (uGlare * min(uFlare.z * 1.6, 1.0) * (0.22 * exp(-r * r * 330.0) + 0.050 * exp(-r * 15.0) + 0.0075 * exp(-r * 4.5)));
      }
      #if SF_TIER < 2
      vec2 eye = vEye.xy;
      #else
      vec2 eye = mix(texelFetch(uEyeWas, ivec2(0), 0).rg, texelFetch(uEye, ivec2(0), 0).rg, uEyeK);
      #endif
      if (uLocK > 0.0) {                                            // as an eye does, or a good photographer: the shaded side of a hill gets a little more, the bright sky a little less. What is next to it does not
        float own = log2(dot(c, vec3(0.2126, 0.7152, 0.0722)) + 0.0002), near = own + clamp(AROUND - own, -1.3, 1.3); eye.r -= uLocK * clamp(near - eye.g, -3.2, 3.0);      // change, or there would be a glow round every ridge
      }
      // (taken away here, before the tones are set: a dark sheet over the finished picture made the sun a grey disc)
      #if SF_TIER < 2
      c *= vEye.w;
      #else
      c *= mix(uShade.y, uShade.x, smoothstep(uShade.z * 0.36, uShade.z, vUv.x)) * (1.0 - uShade.w * (smoothstep(0.26, 0.0, vUv.y) + 0.8 * smoothstep(0.78, 1.0, vUv.y)));
      #endif
      c = tone(c * uExposure * uGradeEx * exp2(eye.r));
      // grade: tints of shadow and light, colour, vignette, gentle S
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c *= mix(uGradeLo, uGradeHi, smoothstep(0.02, 0.55, l));
      c = mix(vec3(l), c, uGrade.x);
      vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * uGrade.y;
      c = clamp(c, 0.0, 1.0); c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c = mix(c, c * c * (3.0 - 2.0 * c), uGrade.z);
      if (uGrain.x > 0.0) {                                         // ULTRA: the grain of a fine film, in the middle tones, never on white or black
        vec2 g = floor(gl_FragCoord.xy / uGrain.y) + floor(fract(uTime * 0.37) * 911.0) * vec2(17.0, 59.0); float n = fract(sin(dot(mod(g, 1024.0), vec2(12.9898, 78.233))) * 43758.5453) + fract(sin(dot(mod(g + 311.0, 1024.0), vec2(39.3461, 11.1351))) * 24634.6345) - 1.0, m = dot(c, vec3(0.3, 0.6, 0.1)); c += n * uGrain.x * (0.25 + 3.0 * m * (1.0 - m));
      }
      gl_FragColor = vec4(c + (ign(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0 * 1.5, 1.0);
    }`;
  // the last pass of LOW: the same curve, grade and local exposure, but what changes slowly over the picture (the eye, the light round a place, the menu's shade) is reckoned for the corners of a coarse
  // grid (LEAN_VS, HIGH's last pass has it too); and smooth edges for little: where five neighbours differ in what the eye will see, two or four more looks along the edge (after Timothy Lottes' FXAA, the small one), in the same pass
  const LEAN_VS = /* glsl */`
    varying vec2 vUv; varying vec4 vEye; uniform sampler2D uEye, uEyeWas, uLoc, uLocWas; uniform float uEyeK; uniform vec4 uShade;
    float around(sampler2D t) {
      const vec2 S = vec2(16.0, 9.0); vec2 p = vUv * S - 0.5, i = floor(p), f = p - i, a = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, d = f * f * f / 6.0, b = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, c = 1.0 - a - b - d, g0 = a + b, g1 = c + d; vec4 u = vec4(i - 0.5 + b / g0, i + 1.5 + d / g1) / S.xyxy;
      return (textureLod(t, u.xy, 0.0).r * g0.x + textureLod(t, u.zy, 0.0).r * g1.x) * g0.y + (textureLod(t, u.xw, 0.0).r * g0.x + textureLod(t, u.zw, 0.0).r * g1.x) * g1.y;
    }
    void main() {
      vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); vec2 eye = mix(texelFetch(uEyeWas, ivec2(0), 0).rg, texelFetch(uEye, ivec2(0), 0).rg, uEyeK);
      vEye = vec4(eye, mix(around(uLocWas), around(uLoc), uEyeK), mix(uShade.y, uShade.x, smoothstep(uShade.z * 0.36, uShade.z, vUv.x)) * (1.0 - uShade.w * (smoothstep(0.26, 0.0, vUv.y) + 0.8 * smoothstep(0.78, 1.0, vUv.y))));
    }`;
  const LEAN_FS = /* glsl */`
    varying vec2 vUv; varying vec4 vEye; uniform sampler2D uScene, uBloom; uniform float uBloomK, uExposure, uGradeEx, uLocK, uTime, uCrisp; uniform vec2 uPx; uniform vec3 uGradeLo, uGradeHi;      // uCrisp: how much a smaller picture is sharpened when it is enlarged (0: it has every point)
    ${TONE}
    const vec3 W = vec3(0.2126, 0.7152, 0.0722); float kE = 1.0;
    vec3 squash(vec3 c) { c = max(c, 0.0) * kE; return c / (1.0 + max(c.r, max(c.g, c.b))); }
    vec3 look(vec2 o) { return squash(texture(uScene, vUv + o * uPx).rgb); }
    float seen(vec3 c) { return sqrt(dot(c, W)); }
    void main() {
      kE = uExposure * uGradeEx * exp2(vEye.x);
      vec3 M = look(vec2(0.0)), a = look(vec2(-0.5, 0.5)), b2 = look(vec2(0.5, 0.5)), c2 = look(vec2(-0.5, -0.5)), d2 = look(vec2(0.5, -0.5)); float nw = seen(a), ne = seen(b2) + 0.0026, sw = seen(c2), se = seen(d2), m = seen(M), lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
      if (hi - lo > max(0.045, hi * 0.125)) {
        vec2 d = vec2((sw - ne) + (se - nw), (sw - ne) - (se - nw)); d /= max(length(d), 1e-4); vec3 A = (look(d * -0.5) + look(d * 0.5)) * 0.5; vec2 e = clamp(d / (min(abs(d.x), abs(d.y)) * 8.0 + 1e-4), -2.0, 2.0) * 2.0; vec3 B = (look(-e) + look(e)) * 0.25 + A * 0.5; float b = seen(B); M = b < lo || b > hi ? A : B;
      } else if (uCrisp > 0.0) M = clamp(M + (M - (a + b2 + c2 + d2) * 0.25) * uCrisp, min(min(a, b2), min(c2, d2)) * 0.9, min(max(max(a, b2), max(c2, d2)) * 1.1, 0.985));
      vec3 c = M / ((1.0 - min(max(M.r, max(M.g, M.b)), 0.985)) * kE) + texture(uBloom, vUv).rgb * uBloomK;
      float own = log2(dot(c, W) + 0.0002), near = own + clamp(vEye.z - own, -1.3, 1.3); c = tone(c * (vEye.w * uExposure * uGradeEx * exp2(vEye.x - uLocK * clamp(near - vEye.y, -3.2, 3.0))));
      float l = dot(c, W); c *= mix(uGradeLo, uGradeHi, smoothstep(0.02, 0.55, l)); c = mix(vec3(l), c, uGrade.x); vec2 q = vUv - 0.5; c = clamp(c * (1.0 - dot(q, q) * uGrade.y), 0.0, 1.0);
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); c = mix(c, c * c * (3.0 - 2.0 * c), uGrade.z);
      gl_FragColor = vec4(c + (fract(52.9829189 * fract(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0 * 1.5, 1.0);
    }`;
  // the brightness grid: 48 looks into every one of 16 x 9 fields. r: as bright as on the screen, g: log2 of the light itself, b: the brightest look
  const LUM_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uT, uEye; uniform float uEx;
    ${TONE}
    void main() {
      float s = 0.0, lg = 0.0, hi = 0.0, ex = uEx * exp2(texelFetch(uEye, ivec2(0), 0).r); const vec3 W = vec3(0.2126, 0.7152, 0.0722);
      for (int y = 0; y < 6; y++) for (int x = 0; x < 8; x++) {
        vec3 c = max(textureLod(uT, vUv + ((vec2(float(x), float(y)) + 0.5) / vec2(8.0, 6.0) - 0.5) / vec2(16.0, 9.0), 0.0).rgb, 0.0);
        float d = pow(dot(tone(c * ex), W), 1.0 / 2.2); s += d; hi = max(hi, d); lg += log2(dot(c, W) + 0.0002);
      }
      gl_FragColor = vec4(s / 48.0, clamp((lg / 48.0 + 13.0) / 20.0, 0.0, 1.0), hi, 1.0);
    }`;
  // the eye: one number for the whole picture, powers of two on top of the exposure. It follows the light of what the pilot flies
  // toward (the lower part and the middle count most) and opens in canyons and at night, down to the point where rock and slope can
  // be read; it closes a little on snow. It never makes a night a day: only a part of the difference is taken (uWish: brightness it
  // looks for as log2, share, least, most). Most of what it sees is the plain mean: a lit deck under a black sky must not burn out
  const EYE_FS = /* glsl */`
    uniform sampler2D uLum, uOld; uniform vec4 uWish; uniform vec2 uRate;
    void main() {
      float s = 0.0, m = 0.0, w = 0.0;
      for (int y = 0; y < 9; y++) for (int x = 0; x < 16; x++) { float k = mix(0.12, 1.0, smoothstep(7.0, 3.5, float(y))) * (1.0 - 0.45 * abs(float(x) - 7.5) / 7.5), g = clamp(texelFetch(uLum, ivec2(x, y), 0).g * 20.0 - 13.0, -9.0, 0.5); s += k * g; m += k * exp2(g); w += k; }
      float is = mix(s / w, log2(m / w), 0.85), want = clamp((uWish.x - is) * uWish.y, uWish.z, uWish.w), old = texelFetch(uOld, ivec2(0), 0).r; gl_FragColor = vec4(mix(old, want, want > old ? uRate.x : uRate.y), is, 0.0, 1.0);
    }`;
  const LEVELS = 6, LW = 16, LH = 9;
  // ---- colour grades: the last step of the picture, a choice in the H drawer and the menu's options. Every world has its own
  // small grade on top (SF.SKY_LOOK, field grade; the ground's gain), so that no choice paints all worlds in one colour.
  // classic = the game's look: the curve that keeps hue, a little more colour and contrast; natural = the same curve,
  // plain colour, hardly a vignette; cinematic = AgX: suns, fire and beams fade softly to white, deeper shadows, a
  // cool shade against warm light, a stronger vignette.
  SF.GRADES = {
    classic: { ex: 1.35, sat: 1.08, vig: 0.28, s: 0.16, tone: 2, lo: [1.0, 1.0, 1.0], hi: [1.0, 1.0, 1.0] },
    natural: { ex: 1.30, sat: 0.98, vig: 0.12, s: 0.06, tone: 2, lo: [1.0, 1.0, 1.0], hi: [1.0, 1.0, 1.0] },
    cinematic: { ex: 2.2, sat: 1.24, vig: 0.50, s: 0.14, tone: 1, lo: [0.95, 0.985, 1.06], hi: [1.03, 1.0, 0.96] },
  };

  class Post {
    constructor() {
      this.bloom = true; this.w = 0; this.h = 0; this.exposure = 1.0; this.GLSL_DEPTH = DEPTH;
      const v = (x) => ({ value: x });
      const mk = this.mk = (fs, u, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: FS_VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false }, extra));
      const dep = this.dep = { uDepth: v(null), uInvProj: v(new THREE.Matrix4()), uPx: v(new THREE.Vector2()), uWaterPl: v(new THREE.Vector4()) };
      this.mAO = mk(AO_FS, Object.assign({ uDirs: v(4), uSteps: v(4), uProjY: v(1) }, dep));
      this.mHaze = mk(gfx.GLSL_SKY + HAZE_FS, gfx.sharedUniforms(Object.assign({ uCamWorld: v(new THREE.Matrix4()), uCamP: v(new THREE.Vector3()), uN: v(16), uMist: v(new THREE.Vector4()) }, dep)));
      this.mBlur = mk(BLUR_FS, { uAO: v(null), uHz: v(null), uDir: v(new THREE.Vector2()) }, { glslVersion: THREE.GLSL3 });
      this.mMerge = mk(MERGE_FS, { uScene: v(null), uFx: v(null), uAO: v(null), uHz: v(null), uAOk: v(0), uHzk: v(0), uFxOn: v(1), uTime: U.uTime, uWave: v(new Float32Array(24)), uWaveN: v(0), uAir: v(null), uAirD: v(null), uAirOn: v(0), uDepth: dep.uDepth, uInvProj: dep.uInvProj, uPx: dep.uPx, uWaterPl: dep.uWaterPl });
      this.mOver = mk(OVER_FS, { uAir: v(null), uAirD: v(null), uAirOn: v(1), uDepth: dep.uDepth, uInvProj: dep.uInvProj, uFrom: v(null), uTiles: v(new THREE.Vector3(1, 1, 0)) }, { vertexShader: SF.AIR_TILES, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor });
      this.mBlurM = mk(BLURM_FS, Object.assign({ uT: v(null), uReproj: v(new THREE.Matrix4()), uK: v(1), uN: v(8) }, dep)); this.prevVP = new THREE.Matrix4(); this.prevPos = new THREE.Vector3(1e9, 0, 0); this.dt = 1 / 60; this.waves = [];
      this.mDown = mk(DOWN_FS, { uT: v(null), uEye: v(null), uPx: v(new THREE.Vector2()), uFirst: v(0) });
      this.mQuart = mk(QUART_FS, { uT: v(null), uEye: v(null), uPx: v(new THREE.Vector2()), uFirst: v(1) });
      this.mUp = mk(UP_FS, { uT: v(null), uBase: v(null), uPx: v(new THREE.Vector2()), uK: v(1) });
      this.mComp = mk(COMPOSITE_FS, { uScene: v(null), uBloom: v(null), uEye: this.eye = v(null), uEyeWas: v(null), uEyeK: v(1), uLoc: v(null), uLocWas: v(null), uLocK: v(0.34), uGlare: v(0), uGrain: v(new THREE.Vector2()), uCrisp: v(0), uDepth: dep.uDepth, uInvProj: dep.uInvProj, uReproj: v(new THREE.Matrix4()), uSmear: v(new THREE.Vector2()), uShade: v(new THREE.Vector4(1, 1, 0.6, 0)), uBloomK: v(0.2), uExposure: v(1), uSharp: v(0), uPx: v(new THREE.Vector2()), uFlare: v(new THREE.Vector3()), uTime: U.uTime,
        uGrade: v(new THREE.Vector4()), uGradeLo: v(new THREE.Vector3()), uGradeHi: v(new THREE.Vector3()), uGradeEx: v(1.35) }); this.setGrade('classic');
      this.mComp.vertexShader = '#if SF_TIER < 2\n' + LEAN_VS + '\n#else\n' + FS_VS + '\n#endif\n';      // (ULTRA asks for every pixel)
      this.mLean = new THREE.ShaderMaterial({ vertexShader: LEAN_VS, fragmentShader: LEAN_FS, uniforms: this.mComp.uniforms, depthTest: false, depthWrite: false });
      this.mLum = mk(LUM_FS, { uT: v(null), uEye: this.eye, uEx: v(1), uGrade: this.mComp.uniforms.uGrade }); this.rtLum = new THREE.WebGLRenderTarget(LW, LH, { depthBuffer: false }); this._lum = { buf: null, sync: null, raw: new Uint8Array(LW * LH * 4), n: 0 }; gfx.lum = null; gfx.lumLog = null;
      this.taa = new SF.Taa(this);
      this.mEye = mk(EYE_FS, { uLum: v(this.rtLum.texture), uOld: v(null), uWish: v(new THREE.Vector4(-2.7, 0.53, -0.72, 1.9)), uRate: v(new THREE.Vector2()) }); this.rtEye = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })); this.eye.value = this.rtEye[0].texture; this.mComp.uniforms.uEyeWas.value = this.rtEye[1].texture; this._see = true;
      this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mComp); this.quad.frustumCulled = false;
      this.sheet = new THREE.PlaneGeometry(2, 2, 32, 18); this.flat = this.quad.geometry; this.qscene = new THREE.Scene(); this.qscene.add(this.quad); this.qcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.mLoc = mk('uniform sampler2D uLum, uOld; uniform float uRate; void main() { ivec2 p = ivec2(gl_FragCoord.xy); gl_FragColor = vec4(mix(texelFetch(uOld, p, 0).r, texelFetch(uLum, p, 0).g * 20.0 - 13.0, uRate), 0.0, 0.0, 1.0); }', { uLum: v(this.rtLum.texture), uOld: v(null), uRate: v(1) }); this.rtLoc = [0, 1].map(() => new THREE.WebGLRenderTarget(LW, LH, { type: THREE.HalfFloatType, depthBuffer: false }));      // the grid, calmed over a quarter of a second
      this.mComp.uniforms.uLoc.value = this.mComp.uniforms.uLocWas.value = this.rtLoc[0].texture; this._v = new THREE.Vector3(); this._flare = 0;
    }
    resize(w, h, force) {
      if (!force && w === this.w && h === this.h) return;
      this.w = w; this.h = h;
      const Q = gfx.quality, half = { type: THREE.HalfFloatType, depthBuffer: false }, lean = this.lean = this.leanNow(), thin = Q.light < 2 && this.thin() ? { type: THREE.HalfFloatType, format: 'RGB', internalFormat: 'R11F_G11F_B10F' } : { type: THREE.HalfFloatType };
      for (const k of ['rtScene', 'rtOver', 'rtBack', 'rtFx', 'rtHdr', 'rtHdr2', 'rtAO', 'rtHz', 'rtB', 'rtC']) if (this[k]) { if (this[k].depthTexture) this[k].depthTexture.dispose(); this[k].dispose(); this[k] = null; }
      if (this.mips) for (const m of this.mips) { if (m[0]) m[0].dispose(); m[1].dispose(); }
      this.rtScene = new THREE.WebGLRenderTarget(w, h, Object.assign({ samples: Math.round(Q.msaa * gfx.ease.msaa), depthBuffer: true }, thin));
      const dt = this.rtScene.depthTexture = new THREE.DepthTexture(w, h); dt.format = THREE.DepthFormat; dt.type = THREE.UnsignedIntType; dt.minFilter = dt.magFilter = THREE.NearestFilter;
      if (lean) {      // LOW: this one picture, and a small pyramid that begins at a quarter of its size
        this.thinOf = Object.assign({ depthBuffer: false }, thin); this.hw = Math.max(2, w >> 1); this.hh = Math.max(2, h >> 1); this.taa.resize(w, h); this.mips = [];
        for (let i = 0, a = Math.max(2, w >> 2), b = Math.max(2, h >> 2); i < LEVELS - 1; i++, a = Math.max(2, a >> 1), b = Math.max(2, b >> 1)) this.mips.push([new THREE.WebGLRenderTarget(a, b, this.thinOf), new THREE.WebGLRenderTarget(a, b, this.thinOf), a, b]); return;
      }
      const flat = Object.assign({ depthBuffer: false }, thin); this.rtFx = new THREE.WebGLRenderTarget(w, h, half); this.rtHdr = new THREE.WebGLRenderTarget(w, h, flat); this.rtHdr2 = Q.blur && Q.light > 1 ? new THREE.WebGLRenderTarget(w, h, half) : null;      // (HIGH blurs what moves in its last pass)
      const hw = this.hw = Math.max(2, w >> 1), hh = this.hh = Math.max(2, h >> 1);
      this.rtAO = new THREE.WebGLRenderTarget(hw, hh, Object.assign({ format: THREE.RGFormat }, half)); this.rtHz = new THREE.WebGLRenderTarget(hw, hh, half);
      const two = () => { const r = new THREE.WebGLMultipleRenderTargets(hw, hh, 2, half); r.texture.forEach((t, i) => { t.type = THREE.HalfFloatType; t.format = i ? THREE.RGBAFormat : THREE.RGFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; }); return r; };
      this.rtB = two(); this.rtC = two();
      this.taa.resize(w, h); this.mips = [];
      for (let i = 0, a = hw, b = hh; i < LEVELS; i++, a = Math.max(2, a >> 1), b = Math.max(2, b >> 1)) this.mips.push([new THREE.WebGLRenderTarget(a, b, flat), new THREE.WebGLRenderTarget(a, b, flat), a, b]);
    }
    setGrade(id) {
      const g = SF.GRADES[id] || SF.GRADES.classic, u = this.mComp.uniforms, L = gfx.look, w = (L && L.grade) || { ex: 1, sat: 1, lo: [1, 1, 1], hi: [1, 1, 1] }; this.grade = SF.GRADES[id] ? id : 'classic';
      u.uGrade.value.set(g.sat * w.sat, g.vig, g.s, g.tone); u.uGradeLo.value.fromArray(g.lo.map((v, i) => v * w.lo[i])); u.uGradeHi.value.fromArray(g.hi.map((v, i) => v * w.hi[i])); u.uGradeEx.value = g.ex * w.ex * ((L && L.gain) || 1); return this.grade;
    }
    // LOW takes the short way, but for a photo of many exposures, and where the card does not know one of its shaders
    leanNow() { return gfx.quality.light === 0 && !this.film && !this.noLean; }
    // may pictures of light have 11 + 11 + 10 bits instead of four halves? Half the traffic, which is what a card without memory of its own lacks most
    thin() { const gl = gfx.renderer && gfx.renderer.getContext(); return !!(gl && gl.R11F_G11F_B10F && gl.getExtension('EXT_color_buffer_float')); }
    // the scene's picture as a target without its depth (the clouds and the effects look at that depth while they are drawn over it)
    over(r) {
      if (this.rtOver) return this.rtOver; const T = this.rtOver = new THREE.WebGLRenderTarget(4, 4, this.thinOf), P = r.properties, gl = r.getContext(), tex = P.get(this.rtScene.texture).__webglTexture; r.setRenderTarget(T); const own = P.get(T.texture);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); if (own.__webglTexture && own.__webglTexture !== tex) gl.deleteTexture(own.__webglTexture); own.__webglTexture = tex; T.width = this.w; T.height = this.h; T.viewport.set(0, 0, this.w, this.h); T.scissor.set(0, 0, this.w, this.h);
      const free = T.dispose.bind(T); T.dispose = () => { own.__webglTexture = undefined; free(); }; return T;      // (the picture belongs to rtScene)
    }
    // LOW and phones: the scene, the clouds and the effects in one picture, a small glow, the last pass. Fewer targets, less traffic; on a card that works in tiles every change of the target costs
    short(r, scene, fxScene, camera) {
      const ac = r.autoClear; this.draw(r, scene, camera); U.uPrevK.value.z = 0; const air = gfx.air && gfx.air.draw(r, camera, false), persp = camera.isPerspectiveCamera && U.uFogOn.value > 0.5, O = this.over(r); r.autoClear = false;
      this.mMerge.uniforms.uAirOn.value = this.mMerge.uniforms.uHzk.value = 0;      // (whoever looks at the picture finds the clouds in it)
      if (air) { const o = this.mOver.uniforms; o.uAir.value = gfx.air.over.uAir.value; o.uAirD.value = gfx.air.over.uAirD.value; gfx.air.lay(r, this.mOver, O); }
      if (fxScene) {
        gfx.fxDepth.value = this.rtScene.depthTexture; gfx.fxInvProj.value.copy(camera.projectionMatrixInverse); gfx.fxRes.value.set(1 / this.w, 1 / this.h); let see = null;
        const C = SF.app && SF.app.cloak; if (C && C.group.children.some((m) => m.visible)) {      // cloaked ships show what lies behind them (sf_cloak.js): a copy of the picture, only then
          if (!this.rtBack) this.rtBack = new THREE.WebGLRenderTarget(this.w, this.h, this.thinOf); r.setRenderTarget(this.rtBack); const gl = r.getContext(), P = r.properties; r.setRenderTarget(O); r.state.bindTexture(gl.TEXTURE_2D, P.get(this.rtBack.texture).__webglTexture); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, this.w, this.h); r.state.unbindTexture(); see = this.rtBack.texture;
        }
        gfx.fxScene3.value = see; r.setRenderTarget(O); r.render(fxScene, camera);
      }
      r.autoClear = ac; const pic = this.rtScene.texture, c = this.mComp.uniforms;
      if (this.bloom) {
        const M = this.mips, L = M.length, f = this.mQuart.uniforms, d = this.mDown.uniforms, u = this.mUp.uniforms; f.uT.value = pic; f.uPx.value.set(1 / this.w, 1 / this.h); f.uFirst.value = this.exposure * c.uGradeEx.value; f.uEye.value = this.eye.value; this.pass(r, this.mQuart, M[0][0]);
        d.uFirst.value = 0; d.uEye.value = this.eye.value; for (let i = 1; i < L; i++) { d.uT.value = M[i - 1][0].texture; d.uPx.value.set(1 / M[i - 1][2], 1 / M[i - 1][3]); this.pass(r, this.mDown, M[i][0]); }
        let src = M[L - 1][0].texture; for (let i = L - 2; i >= 0; i--) { u.uT.value = src; u.uBase.value = M[i][0].texture; u.uPx.value.set(1.2 / M[i + 1][2], 1.2 / M[i + 1][3]); u.uK.value = 0.78; this.pass(r, this.mUp, M[i][1]); src = M[i][1].texture; }
      }
      this.prevVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.prevPos.copy(camera.position); this.look(r, pic, persp); c.uScene.value = pic; c.uBloom.value = this.mips[0][1].texture; c.uBloomK.value = this.bloom ? 0.27 : 0; c.uExposure.value = this.exposure; c.uPx.value.set(1 / this.w, 1 / this.h);      // (0.27: the finest step of the pyramid is missing, the next stands in for it)
      c.uCrisp.value = gfx.ease.scale < 0.99 ? 0.8 + (1 - gfx.ease.scale) * 2.4 : 0; this.quad.geometry = this.sheet; this.pass(r, this.mLean, null); this.quad.geometry = this.flat; if (!this._known) { this._known = true; if ([this.mLean, this.mOver, this.mQuart].some(gfx.refused)) this.noLean = true; }
    }
    pass(r, mat, target) { this.quad.material = mat; r.setRenderTarget(target); r.render(this.qscene, this.qcam); }
    render(r, scene, fxScene, camera) {
      if (this.lean !== this.leanNow()) this.resize(this.w, this.h, true);
      if (this.lean) return this.short(r, scene, fxScene, camera);
      const Q = gfx.quality, dep = this.dep, ac = r.autoClear, film = this.film; if (film) film.aim(camera, this);      // film: many exposures, one picture (sf_photo.js); it gathers by itself: T then only keeps the last picture for the light
      const T = Q.taa && camera.isPerspectiveCamera && U.uFogOn.value > 0.5 ? this.taa : null;
      if (T && T.begin(camera, film)) { this.draw(r, scene, camera); T.straight(camera); T.keep(r, this.rtScene.texture, camera); T.begin(camera, film); }      // after a cut: once for the light only
      this.draw(r, scene, camera); if (!T) U.uPrevK.value.z = 0; const air = gfx.air && gfx.air.draw(r, camera, !!film);      // (clouds, in space the dust of the field)
      const persp = camera.isPerspectiveCamera && U.uFogOn.value > 0.5, ao = Q.ao && persp && !T, hz = Q.haze && persp && !U.uSlab.value.w;      // (space has no air to light)
      if (ao || hz) {
        this.mAO.uniforms.uDirs.value = gfx.ease.ao < 1 ? 3 : 5; this.mAO.uniforms.uSteps.value = 4; this.mAO.uniforms.uProjY.value = camera.projectionMatrix.elements[5];
        this.pass(r, this.mAO, this.rtAO);
        const h = this.mHaze.uniforms; h.uCamWorld.value.copy(camera.matrixWorld); h.uCamP.value.copy(camera.position); h.uN.value = Math.max(8, Math.round(Q.haze * gfx.ease.haze)); const am = (gfx.look && gfx.look.mist) || 0; h.uMist.value.set(am * 0.010, 12, 9, U.uCloudVol.value.y > 0 ? 1 : 0);
        if (hz) this.pass(r, this.mHaze, this.rtHz);
        const b = this.mBlur.uniforms;
        b.uAO.value = this.rtAO.texture; b.uHz.value = this.rtHz.texture; b.uDir.value.set(1 / this.hw, 0); this.pass(r, this.mBlur, this.rtB);
        b.uAO.value = this.rtB.texture[0]; b.uHz.value = this.rtB.texture[1]; b.uDir.value.set(0, 1 / this.hh); this.pass(r, this.mBlur, this.rtC);
      }
      let pic = this.rtScene.texture; if (T && air) { const to = film ? this.rtHdr2 : this.rtHdr, o = gfx.air.mOver; o.uniforms.uT.value = pic; this.pass(r, o, to); pic = to.texture; }      // before the frames are laid over each other
      if (T) { if (!film) { T.velocity(r, scene, camera); pic = T.resolve(r, pic); } T.straight(camera); dep.uInvProj.value.copy(camera.projectionMatrixInverse); }
      // particles, beams, plumes: premultiplied colour + coverage on a clear layer
      gfx.fxScene3.value = pic; gfx.fxDepth.value = this.rtScene.depthTexture; gfx.fxInvProj.value.copy(camera.projectionMatrixInverse); gfx.fxRes.value.set(1 / this.w, 1 / this.h);
      const ca = r.getClearAlpha(); r.setRenderTarget(this.rtFx); r.setClearAlpha(0); r.clear(true, false, false); r.autoClear = false;
      const calls = r.info.render.calls; if (fxScene) r.render(fxScene, camera); this.mMerge.uniforms.uFxOn.value = r.info.render.calls > calls ? 1 : 0;      // (nothing burns, no glass, no beam: nobody looks at an empty layer)
      r.autoClear = ac; r.setClearAlpha(ca);
      const m = this.mMerge.uniforms;
      m.uScene.value = pic; m.uFx.value = this.rtFx.texture; m.uAO.value = this.rtC.texture[0]; m.uHz.value = this.rtC.texture[1]; m.uAOk.value = ao ? 0.85 : 0; m.uHzk.value = hz ? 1 : 0;
      m.uAirOn.value = air && !T ? 1 : 0; if (air) { m.uAir.value = gfx.air.over.uAir.value; m.uAirD.value = gfx.air.over.uAirD.value; }
      this.distort(camera); this.pass(r, this.mMerge, this.rtHdr); if (T) T.keep(r, this.rtHdr.texture, camera);
      let hdr = this.rtHdr;
      const vp = this._vp || (this._vp = new THREE.Matrix4()), jump = this.prevPos.distanceToSquared(camera.position) > 900; vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const smear = Q.blur && gfx.ease.blur && persp && !jump && this.motion !== false, wayK = Math.min(0.5, 0.0040 / Math.max(this.dt, 0.002)); { const c = this.mComp.uniforms; c.uSmear.value.set(wayK, smear && !this.rtHdr2 && !film ? Math.min(8, Q.blur) : 0); if (smear && !this.rtHdr2) c.uReproj.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse).premultiply(this.prevVP); }
      if (smear && this.rtHdr2) {
        const b = this.mBlurM.uniforms; b.uT.value = hdr.texture; b.uN.value = Q.blur; b.uK.value = wayK; b.uReproj.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse).premultiply(this.prevVP);
        this.pass(r, this.mBlurM, this.rtHdr2); hdr = this.rtHdr2;
      }
      this.prevVP.copy(vp); this.prevPos.copy(camera.position);
      if (film) { hdr = film.add(this, r, hdr); film.done(camera); }
      if (this.bloom) {
        let src = hdr.texture, sw = this.w, sh = this.h; const d = this.mDown.uniforms, u = this.mUp.uniforms, M = this.mips;
        for (let i = 0; i < LEVELS; i++) { d.uT.value = src; d.uPx.value.set(1 / sw, 1 / sh); d.uFirst.value = i ? 0 : this.exposure * this.mComp.uniforms.uGradeEx.value; d.uEye.value = this.eye.value; this.pass(r, this.mDown, M[i][0]); src = M[i][0].texture; sw = M[i][2]; sh = M[i][3]; }
        for (let i = LEVELS - 2; i >= 0; i--) { u.uT.value = src; u.uBase.value = M[i][0].texture; u.uPx.value.set(1.2 / M[i + 1][2], 1.2 / M[i + 1][3]); u.uK.value = 0.78; this.pass(r, this.mUp, M[i][1]); src = M[i][1].texture; }
      }
      this.look(r, hdr.texture, persp);
      const c = this.mComp.uniforms;
      c.uScene.value = hdr.texture; c.uBloom.value = this.mips[0][1].texture; c.uBloomK.value = this.bloom ? 0.20 : 0; c.uExposure.value = this.exposure; c.uPx.value.set(1 / this.w, 1 / this.h);
      c.uGlare.value = Q.taa && this.bloom ? 1 : 0; c.uSharp.value = Q.taa ? 0.85 : Q.detail ? 0.35 + (1 - gfx.ease.scale) * 1.1 : 0; c.uGrain.value.set(Q.taa ? 0.014 : 0, Math.max(1, Math.round(this.h / 1500)));
      this.flare(camera);
      this.quad.geometry = Q.light < 2 ? this.sheet : this.flat; this.pass(r, this.mComp, null); this.quad.geometry = this.flat;
      if (Q.detail) this.readLum(r);
    }
    // the scene itself, and what the passes after it need to know about its depth
    draw(r, scene, camera) {
      const dep = this.dep; r.setRenderTarget(this.rtScene); r.render(scene, camera);
      dep.uDepth.value = this.rtScene.depthTexture; dep.uInvProj.value.copy(camera.projectionMatrixInverse); dep.uPx.value.set(1 / this.w, 1 / this.h);
      const e = camera.matrixWorldInverse.elements, up = camera.position.y - SF.WATER_Y, wet = gfx.water && gfx.water.visible && gfx.fields.hasSea && camera.isPerspectiveCamera && up > 0.02; dep.uWaterPl.value.set(e[4], e[5], e[6], wet ? up : 0);   // world up in view space
    }
    // the brightness grid of this frame and the eye that follows it (seconds: 0.55 to open, 0.35 to close). At a cut, in a scripted
    // scene and in the first picture of a map it is there at once
    look(r, tex, persp) {
      const u = this.mLum.uniforms, e = this.mEye.uniforms, A = SF.app, snap = this._see || (A && (A.sceneRunning || A.freeze)), k = gfx.quality.light, n = k > 1 ? 1 : k ? 3 : 4, d = this.dt * n, C = this.mComp.uniforms, once = n === 1 || snap || gfx.jump; C.uEyeK.value = once ? 1 : (gfx.turn % n + 1) / n; if (!once && gfx.turn % n) return;      // (the eye is slow: a look every few frames is enough for it, the frames between go there step by step)
      u.uT.value = tex; u.uEx.value = this.exposure * C.uGradeEx.value; this.pass(r, this.mLum, this.rtLum);
      e.uOld.value = this.rtEye[0].texture; e.uRate.value.set(snap ? 1 : 1 - Math.exp(-d / 0.55), snap ? 1 : 1 - Math.exp(-d / 0.35)); if (!persp) return; this.pass(r, this.mEye, this.rtEye[1]); this.rtEye.reverse(); this.eye.value = this.rtEye[0].texture; C.uEyeWas.value = this.rtEye[1].texture; this._see = false;
      const l = this.mLoc.uniforms; l.uOld.value = this.rtLoc[0].texture; l.uRate.value = snap || gfx.jump ? 1 : 1 - Math.exp(-d / 0.22); this.pass(r, this.mLoc, this.rtLoc[1]); this.rtLoc.reverse(); C.uLoc.value = this.rtLoc[0].texture; C.uLocWas.value = this.rtLoc[1].texture;
    }
    // that grid for the page: copy it into a buffer on the card, fetch it when the fence says it is there. Never waits
    readLum(r) {
      const S = this._lum, gl = r.getContext();
      if (S.sync) {
        const k = gl.clientWaitSync(S.sync, 0, 0); if (k === gl.TIMEOUT_EXPIRED) return; gl.deleteSync(S.sync); S.sync = null; if (k === gl.WAIT_FAILED) { gl.deleteBuffer(S.buf); return; }
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, S.buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, S.raw); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(S.buf);      // a new small buffer every time: Chrome warns about one that is used again
        const L = gfx.lum || (gfx.lum = new Float32Array(LW * LH)); let lg = 0; for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) { const o = ((LH - 1 - y) * LW + x) * 4; L[y * LW + x] = S.raw[o] / 255; lg += S.raw[o + 1] / 255; }
        gfx.lumLog = lg / (LW * LH) * 20 - 13; return;
      }
      if (++S.n < 40 || S.n % 4) return;      // (not in the first pictures of a map: to read, even without waiting, the card must have finished what it was given before, and then that is everything)
      r.setRenderTarget(this.rtLum);
      S.buf = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, S.buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, S.raw.length, gl.STREAM_READ);
      gl.readPixels(0, 0, LW, LH, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); S.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); r.setRenderTarget(null);
    }
    // waves: [{ x, y, z scene, r radius in units, k strength }] (k < 0: heat), set every frame by sf_main.js
    distort(camera) {
      const u = this.mMerge.uniforms, a = u.uWave.value, v = this._v; let n = 0;
      if (gfx.quality.detail && camera.isPerspectiveCamera) for (const w of this.waves) {
        if (n >= 6) break; v.set(w.x, w.y, w.z); const d = v.distanceTo(camera.position); v.project(camera); if (v.z > 1 || d < 0.5) continue; const s = camera.projectionMatrix.elements[5] * 0.5 / d;
        a[n * 4] = v.x * 0.5 + 0.5; a[n * 4 + 1] = v.y * 0.5 + 0.5; a[n * 4 + 2] = w.r * s; a[n * 4 + 3] = w.k * Math.min(1, w.k > 0 ? 60 / d : 8 / d); n++;
      }
      u.uWaveN.value = n;
    }
    // the sun on screen; gfx.sunClear = false while the terrain hides it (sf_main.js)
    flare(camera) {
      const f = this.mComp.uniforms.uFlare.value, v = this._v.copy(camera.position).addScaledVector(U.uSun1Dir.value, 1000).project(camera);
      const on = camera.isPerspectiveCamera && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 && gfx.sunClear !== false && gfx.quality.detail > 0;
      this._flare += ((on ? 1 - Math.max(Math.abs(v.x), Math.abs(v.y)) * 0.5 : 0) - this._flare) * 0.2;
      f.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, this._flare < 0.01 ? 0 : this._flare);
    }
  }
  SF.Post = Post;
  gfx.lumAt = function (x, y) { const L = gfx.lum; if (!L) return 0.4; const a = Math.max(0, Math.min(LW - 1.001, x * LW - 0.5)), b = Math.max(0, Math.min(LH - 1.001, y * LH - 0.5)), i = a | 0, j = b | 0, f = a - i, g = b - j, k = j * LW + i; return (L[k] * (1 - f) + L[k + 1] * f) * (1 - g) + (L[k + LW] * (1 - f) + L[k + LW + 1] * f) * g; };
})(window);
