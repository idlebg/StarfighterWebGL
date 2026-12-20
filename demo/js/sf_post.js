// sf_post.js — the post chain (polish run): scene (MSAA, half float, depth texture) -> half-res ambient occlusion +
// sunlit haze through the terrain's shadow planes -> particles on their own full-res layer (they read the depth: soft
// edges, no MSAA cost) -> merge -> 6-level bloom pyramid -> lens ghosts, ACES, grade, vignette, sRGB, dither.
// Replaces antigravity/src/postfx.js (bright pass + two Gaussians). G toggles the bloom. invented look.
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
  // sunlight in the haze with the terrain's shadow planes: shafts between mountains, shaded valleys
  const HAZE_FS = /* glsl */`
    varying vec2 vUv; uniform mat4 uCamWorld; uniform vec3 uCamP; uniform int uN; uniform sampler2D uLightTex;
    ${DEPTH}
    void main() {
      vec3 vp = viewPos(vUv); float L = min(length(vp), 900.0); vec3 dir = normalize(mat3(uCamWorld) * vp); float sum = 0.0, j = ign(gl_FragCoord.xy);
      for (int i = 0; i < 48; i++) {
        if (i >= uN) break;
        float t = (float(i) + j) / float(uN); t = t * t; float dt = 2.0 * sqrt(t) / float(uN); vec3 p = uCamP + dir * L * t;
        float s = texture(uLightTex, (vec2(-p.x, p.z) / 8.0 + 0.5) / 256.0).r;
        sum += smoothstep(-6.0, 2.0, p.y - s) * exp(-max(p.y, 0.0) / 95.0) * dt;
      }
      float c = dot(dir, uSun1Dir), ph = 0.10 + 0.55 * pow(max(c, 0.0), 6.0) + 0.9 * pow(max(c, 0.0), 40.0);
      gl_FragColor = vec4(uSkyG * ph * sum * L * 0.00062, 1.0);
    }`;
  const BLUR_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uAO, uHz; uniform vec2 uDir;
    layout(location = 0) out vec4 oAO; layout(location = 1) out vec4 oHz;
    void main() {
      vec2 c = texture(uAO, vUv).rg; float s = c.r, w = 1.0; vec3 h = texture(uHz, vUv).rgb; float hw = 1.0;
      for (int i = -3; i <= 3; i++) {
        if (i == 0) continue;
        vec2 uv = vUv + uDir * float(i); vec2 q = texture(uAO, uv).rg; float k = exp(-abs(q.g - c.g) * 7.0 / (c.g * 0.06 + 0.4)); s += q.r * k; w += k;
        h += texture(uHz, uv).rgb * (k + 0.05); hw += k + 0.05;
      }
      oAO = vec4(s / w, c.g, 0.0, 1.0); oHz = vec4(h / hw, 1.0);
    }`;
  const MERGE_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uScene, uFx, uAO, uHz; uniform float uAOk, uHzk, uTime; uniform vec4 uWave[6]; uniform int uWaveN;
    ${DEPTH}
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
      if (uHzk > 0.0) c += texture(uHz, vUv).rgb * uHzk;
      vec4 f = texture(uFx, vUv);
      gl_FragColor = vec4(c * (1.0 - clamp(f.a, 0.0, 1.0)) + min(f.rgb, vec3(60.0)), 1.0);
    }`;
  // camera motion blur from the depth buffer: what is near (ship, cockpit) stays sharp and does not smear into the rest
  const BLURM_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uT; uniform mat4 uReproj; uniform float uK; uniform int uN;
    ${DEPTH}
    void main() {
      float z = texture(uDepth, vUv).r; vec4 q = uReproj * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0); vec2 v = (vUv - (q.xy / q.w * 0.5 + 0.5)) * uK;
      float far = smoothstep(7.5, 15.0, -viewPos(vUv).z), l = length(v); v *= min(1.0, 0.014 / max(l, 1e-5)) * far; vec3 c = texture(uT, vUv).rgb;
      if (l * far > 0.0006) {
        float w = 1.0, j = ign(gl_FragCoord.xy) - 0.5; c = min(c, vec3(24.0));
        for (int i = 0; i < 14; i++) { if (i >= uN) break; float t = (float(i) + 0.5 + j) / float(uN) - 0.5; vec2 uv = vUv + v * t; float k = smoothstep(7.5, 15.0, -viewPos(uv).z) + 0.001; c += min(texture(uT, uv).rgb, vec3(24.0)) * k; w += k; } c /= w;
      }
      gl_FragColor = vec4(c, 1.0);
    }`;
  const DOWN_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst;
    vec3 s(vec2 o) { vec3 c = texture(uT, vUv + o * uPx).rgb; if (uFirst > 0.5) { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c *= smoothstep(0.55, 2.6, l) / (1.0 + l * 0.055); } return c; }
    void main() {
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
  const COMPOSITE_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uScene, uBloom; uniform float uBloomK, uExposure, uSharp, uTime; uniform vec2 uPx; uniform vec3 uFlare;
    uniform vec4 uGrade; uniform vec3 uGradeLo, uGradeHi; uniform float uGradeEx;      // SF.GRADES: saturation, vignette, S-curve, tone curve; shadow and highlight tints; gain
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
    float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
    void main() {
      vec3 c = texture(uScene, vUv).rgb;
      if (uSharp > 0.0) {                                           // a light unsharp on what is not already glowing
        vec3 b = (texture(uScene, vUv + vec2(uPx.x, 0.0)).rgb + texture(uScene, vUv - vec2(uPx.x, 0.0)).rgb + texture(uScene, vUv + vec2(0.0, uPx.y)).rgb + texture(uScene, vUv - vec2(0.0, uPx.y)).rgb) * 0.25;
        c = max(c + clamp(c - b, -0.12, 0.12) * uSharp, 0.0);
      }
      c += texture(uBloom, vUv).rgb * uBloomK;
      if (uFlare.z > 0.0) {                                         // a restrained lens flare: three faint ghosts
        vec2 s = uFlare.xy, v = vec2(0.5) - s; float asp = uPx.y / uPx.x;
        for (int i = 0; i < 3; i++) {
          float k = i == 0 ? 0.62 : i == 1 ? 1.38 : 1.85, r = i == 0 ? 0.030 : i == 1 ? 0.052 : 0.085; vec2 d = (vUv - s - v * k) * vec2(asp, 1.0);
          float g = smoothstep(r, r * 0.82, length(d)) * (0.45 + 0.55 * smoothstep(r * 0.5, r, length(d)));
          c += (i == 0 ? vec3(0.9, 0.35, 0.75) : i == 1 ? vec3(0.35, 0.55, 0.9) : vec3(0.9, 0.5, 0.25)) * g * 0.024 * uFlare.z;
        }
      }
      c *= uExposure * uGradeEx; c = uGrade.w > 0.5 ? agx(c) : aces(c);
      // grade (classic: violet shadows, warm highlights, a little more colour, gentle S)
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c *= mix(uGradeLo, uGradeHi, smoothstep(0.02, 0.55, l));
      c = mix(vec3(l), c, uGrade.x);
      vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * uGrade.y;
      c = clamp(c, 0.0, 1.0); c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c = mix(c, c * c * (3.0 - 2.0 * c), uGrade.z);
      gl_FragColor = vec4(c + (ign(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0 * 1.5, 1.0);
    }`;
  const LEVELS = 6;
  // ---- colour grades (look 3): the last step of the picture, a choice in the H drawer and the menu's options.
  // classic = the look of docs/ART_DIRECTION.md (ACES x 1.35, the values that were fixed in the shader before);
  // natural = the same curve with little tint, plain saturation and a light vignette; cinematic = AgX: softer
  // highlights (suns, fire and beams fade to white instead of clipping), deeper shadows, a stronger vignette.
  SF.GRADES = {
    classic: { ex: 1.35, sat: 1.14, vig: 0.42, s: 0.16, tone: 0, lo: [0.955, 0.965, 1.10], hi: [1.035, 1.0, 0.955] },
    natural: { ex: 1.28, sat: 1.0, vig: 0.24, s: 0.08, tone: 0, lo: [0.985, 0.99, 1.03], hi: [1.012, 1.0, 0.985] },
    cinematic: { ex: 2.2, sat: 1.30, vig: 0.50, s: 0.14, tone: 1, lo: [0.95, 0.975, 1.08], hi: [1.04, 1.0, 0.95] },
  };

  class Post {
    constructor() {
      this.bloom = true; this.w = 0; this.h = 0; this.exposure = 1.0;
      const v = (x) => ({ value: x });
      const mk = (fs, u, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: FS_VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false }, extra));
      const dep = this.dep = { uDepth: v(null), uInvProj: v(new THREE.Matrix4()), uPx: v(new THREE.Vector2()), uWaterPl: v(new THREE.Vector4()) };
      this.mAO = mk(AO_FS, Object.assign({ uDirs: v(4), uSteps: v(4), uProjY: v(1) }, dep));
      this.mHaze = mk(gfx.GLSL_SKY + HAZE_FS, gfx.sharedUniforms(Object.assign({ uCamWorld: v(new THREE.Matrix4()), uCamP: v(new THREE.Vector3()), uN: v(16) }, dep)));
      this.mBlur = mk(BLUR_FS, { uAO: v(null), uHz: v(null), uDir: v(new THREE.Vector2()) }, { glslVersion: THREE.GLSL3 });
      this.mMerge = mk(MERGE_FS, { uScene: v(null), uFx: v(null), uAO: v(null), uHz: v(null), uAOk: v(0), uHzk: v(0), uTime: U.uTime, uWave: v(new Float32Array(24)), uWaveN: v(0), uDepth: dep.uDepth, uInvProj: dep.uInvProj, uPx: dep.uPx, uWaterPl: dep.uWaterPl });
      this.mBlurM = mk(BLURM_FS, Object.assign({ uT: v(null), uReproj: v(new THREE.Matrix4()), uK: v(1), uN: v(8) }, dep)); this.prevVP = new THREE.Matrix4(); this.prevPos = new THREE.Vector3(1e9, 0, 0); this.dt = 1 / 60; this.waves = [];
      this.mDown = mk(DOWN_FS, { uT: v(null), uPx: v(new THREE.Vector2()), uFirst: v(0) });
      this.mUp = mk(UP_FS, { uT: v(null), uBase: v(null), uPx: v(new THREE.Vector2()), uK: v(1) });
      this.mComp = mk(COMPOSITE_FS, { uScene: v(null), uBloom: v(null), uBloomK: v(0.2), uExposure: v(1), uSharp: v(0), uPx: v(new THREE.Vector2()), uFlare: v(new THREE.Vector3()), uTime: U.uTime,
        uGrade: v(new THREE.Vector4()), uGradeLo: v(new THREE.Vector3()), uGradeHi: v(new THREE.Vector3()), uGradeEx: v(1.35) }); this.setGrade('classic');
      this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mComp); this.quad.frustumCulled = false;
      this.qscene = new THREE.Scene(); this.qscene.add(this.quad); this.qcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this._v = new THREE.Vector3(); this._flare = 0;
    }
    resize(w, h, force) {
      if (!force && w === this.w && h === this.h) return;
      this.w = w; this.h = h;
      const Q = gfx.quality, half = { type: THREE.HalfFloatType, depthBuffer: false };
      for (const k of ['rtScene', 'rtFx', 'rtHdr', 'rtHdr2', 'rtAO', 'rtHz', 'rtB', 'rtC']) if (this[k]) { if (this[k].depthTexture) this[k].depthTexture.dispose(); this[k].dispose(); }
      if (this.mips) for (const m of this.mips) { m[0].dispose(); m[1].dispose(); }
      this.rtScene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: Q.msaa, depthBuffer: true });
      const dt = this.rtScene.depthTexture = new THREE.DepthTexture(w, h); dt.format = THREE.DepthFormat; dt.type = THREE.UnsignedIntType; dt.minFilter = dt.magFilter = THREE.NearestFilter;
      this.rtFx = new THREE.WebGLRenderTarget(w, h, half); this.rtHdr = new THREE.WebGLRenderTarget(w, h, half); this.rtHdr2 = Q.blur ? new THREE.WebGLRenderTarget(w, h, half) : null;
      const hw = this.hw = Math.max(2, w >> 1), hh = this.hh = Math.max(2, h >> 1);
      this.rtAO = new THREE.WebGLRenderTarget(hw, hh, half); this.rtHz = new THREE.WebGLRenderTarget(hw, hh, half);
      const two = () => { const r = new THREE.WebGLMultipleRenderTargets(hw, hh, 2, half); for (const t of r.texture) { t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; } return r; };
      this.rtB = two(); this.rtC = two();
      this.mips = [];
      for (let i = 0, a = hw, b = hh; i < LEVELS; i++, a = Math.max(2, a >> 1), b = Math.max(2, b >> 1)) this.mips.push([new THREE.WebGLRenderTarget(a, b, half), new THREE.WebGLRenderTarget(a, b, half), a, b]);
    }
    setGrade(id) {
      const g = SF.GRADES[id] || SF.GRADES.classic, u = this.mComp.uniforms; this.grade = SF.GRADES[id] ? id : 'classic';
      u.uGrade.value.set(g.sat, g.vig, g.s, g.tone); u.uGradeLo.value.fromArray(g.lo); u.uGradeHi.value.fromArray(g.hi); u.uGradeEx.value = g.ex; return this.grade;
    }
    pass(r, mat, target) { this.quad.material = mat; r.setRenderTarget(target); r.render(this.qscene, this.qcam); }
    render(r, scene, fxScene, camera) {
      const Q = gfx.quality, dep = this.dep, ac = r.autoClear;
      r.setRenderTarget(this.rtScene); r.render(scene, camera);
      dep.uDepth.value = this.rtScene.depthTexture; dep.uInvProj.value.copy(camera.projectionMatrixInverse); dep.uPx.value.set(1 / this.w, 1 / this.h);
      { const e = camera.matrixWorldInverse.elements, up = camera.position.y - SF.WATER_Y, wet = gfx.water && gfx.water.visible && gfx.fields.hasSea && camera.isPerspectiveCamera && up > 0.02; dep.uWaterPl.value.set(e[4], e[5], e[6], wet ? up : 0); }   // world up in view space
      const persp = camera.isPerspectiveCamera && U.uFogOn.value > 0.5, ao = Q.ao && persp, hz = Q.haze && persp;
      if (ao || hz) {
        this.mAO.uniforms.uDirs.value = Q.ao > 1 ? 8 : 5; this.mAO.uniforms.uSteps.value = Q.ao > 1 ? 6 : 4; this.mAO.uniforms.uProjY.value = camera.projectionMatrix.elements[5];
        this.pass(r, this.mAO, this.rtAO);
        const h = this.mHaze.uniforms; h.uCamWorld.value.copy(camera.matrixWorld); h.uCamP.value.copy(camera.position); h.uN.value = Q.haze;
        this.pass(r, this.mHaze, this.rtHz);
        const b = this.mBlur.uniforms;
        b.uAO.value = this.rtAO.texture; b.uHz.value = this.rtHz.texture; b.uDir.value.set(1 / this.hw, 0); this.pass(r, this.mBlur, this.rtB);
        b.uAO.value = this.rtB.texture[0]; b.uHz.value = this.rtB.texture[1]; b.uDir.value.set(0, 1 / this.hh); this.pass(r, this.mBlur, this.rtC);
      }
      // particles, beams, plumes: premultiplied colour + coverage on a clear layer
      gfx.fxScene3.value = this.rtScene.texture; gfx.fxDepth.value = this.rtScene.depthTexture; gfx.fxInvProj.value.copy(camera.projectionMatrixInverse); gfx.fxRes.value.set(1 / this.w, 1 / this.h);
      const ca = r.getClearAlpha(); r.setRenderTarget(this.rtFx); r.setClearAlpha(0); r.clear(true, false, false); r.autoClear = false;
      if (fxScene) r.render(fxScene, camera);
      r.autoClear = ac; r.setClearAlpha(ca);
      const m = this.mMerge.uniforms;
      m.uScene.value = this.rtScene.texture; m.uFx.value = this.rtFx.texture; m.uAO.value = this.rtC.texture[0]; m.uHz.value = this.rtC.texture[1]; m.uAOk.value = ao ? 0.85 : 0; m.uHzk.value = hz ? 1 : 0;
      this.distort(camera); this.pass(r, this.mMerge, this.rtHdr);
      let hdr = this.rtHdr;
      const vp = this._vp || (this._vp = new THREE.Matrix4()), jump = this.prevPos.distanceToSquared(camera.position) > 900; vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (Q.blur && this.rtHdr2 && persp && !jump && this.motion !== false) {
        const b = this.mBlurM.uniforms; b.uT.value = hdr.texture; b.uN.value = Q.blur; b.uK.value = Math.min(0.5, 0.0040 / Math.max(this.dt, 0.002)); b.uReproj.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse).premultiply(this.prevVP);
        this.pass(r, this.mBlurM, this.rtHdr2); hdr = this.rtHdr2;
      }
      this.prevVP.copy(vp); this.prevPos.copy(camera.position);
      if (this.bloom) {
        let src = hdr.texture, sw = this.w, sh = this.h; const d = this.mDown.uniforms, u = this.mUp.uniforms, M = this.mips;
        for (let i = 0; i < LEVELS; i++) { d.uT.value = src; d.uPx.value.set(1 / sw, 1 / sh); d.uFirst.value = i ? 0 : 1; this.pass(r, this.mDown, M[i][0]); src = M[i][0].texture; sw = M[i][2]; sh = M[i][3]; }
        for (let i = LEVELS - 2; i >= 0; i--) { u.uT.value = src; u.uBase.value = M[i][0].texture; u.uPx.value.set(1.2 / M[i + 1][2], 1.2 / M[i + 1][3]); u.uK.value = 0.92; this.pass(r, this.mUp, M[i][1]); src = M[i][1].texture; }
      }
      const c = this.mComp.uniforms;
      c.uScene.value = hdr.texture; c.uBloom.value = this.mips[0][1].texture; c.uBloomK.value = this.bloom ? 0.17 : 0; c.uExposure.value = this.exposure; c.uPx.value.set(1 / this.w, 1 / this.h);
      c.uSharp.value = Q.detail ? 0.35 : 0;
      this.flare(camera);
      this.pass(r, this.mComp, null);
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
})(window);
