// sf_fx.js — the pools behind every effect: one depth-sorted particle system (fire that cools into smoke lit from six sides, sparks and
// embers that bounce, flashes, spray, clouds), tumbling rubble, one-frame and fading lights, jobs that go on for a while. The recipes are in
// sf_blasts.js, bolts and trails in sf_beams.js, marks on things in sf_marks.js, the pictures of the puffs in sf_fire.js. All of it is
// invented look, never game logic: Math.random, not SF.rng, and nothing here writes simulation state (CONTRACTS C23).
// Started from antigravity/src/particles.js (pools, spawn recipes); rewritten twice. Particles live in SF.gfx.fxScene: their own
// full-resolution layer that reads the scene depth (soft edges where smoke meets ground), and they also show in the water's mirror.
// Colours are linear HDR, output is premultiplied (fire adds, smoke covers). Positions are scene units, re-wrapped next to the camera
// every frame (the world wraps every 256 cells).
(function (root) {
  'use strict';
  const SF = root.SF;
  // particles by quality.fire: when the budget is spent the least visible of a few (thin, small, far, nearly gone) makes room
  const MAX = 5200, BUDGET = [900, 2600, 5200], MAX_DEBRIS = 420, RUBBLE = [120, 300, 420], FLASHES = 48, GLOWS = [16, 40, 260], MARKS = [40, 110, 160];
  const T = { SMOKE: 0, SPARK: 1, GLOW: 2, STAR: 3, RING: 4, SPRAY: 5, CLOUD: 6, FLAKE: 7 };
  // one particle in the pool: S numbers
  const S = 25, X = 0, Y = 1, Z = 2, VX = 3, VY = 4, VZ = 5, AGE = 6, LIFE = 7, S0 = 8, S1 = 9, R = 10, G = 11, B = 12, A = 13, TYPE = 14, SEED = 15, HEAT = 16, COOL = 17, GRAV = 18, DRAG = 19, F0 = 20, F1 = 21, FLAG = 22, FIN = 23, GRP = 24, GROUPS = 64;
  const FLAT = 1, BOUNCE = 2, HUG = 3, NONE = [];

  const VS = /* glsl */`
    attribute vec2 aQuad; attribute vec4 aPos, aCol, aMisc, aVel;      // aPos.w size; aMisc: type, age 0..1, seed, heat; aVel: speed, w 1 = a flat ring, a spark that flies along with the camera; a puff: sun and sky that reach it through its cloud, 0, its moment 0..1
    varying vec2 vUv; varying float vZ; flat varying vec4 vCol, vMisc, vTex, vSun, vFog, vPoint, vDir, vUp; flat varying float vSoft, vSky;
    uniform sampler2D uLightTex; uniform int uLightCount; uniform vec4 uLightsPosRad[12]; uniform vec4 uLightsColor[12]; uniform vec2 uRes; uniform float uNear; uniform vec3 uCamV; uniform vec4 uAtlas;      // the pictures of the puffs: kinds, moments, columns, rows
    void main() {
      float type = aMisc.x, size = aPos.w; vec3 c = aPos.xyz, to = c - cameraPosition; float dist = length(to), px = 2.0 * dist / projectionMatrix[1][1] * uRes.y;
      vec3 Rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), Up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), F = cross(Rt, Up), wp;
      vUv = aQuad + 0.5; vCol = aCol; vMisc = aMisc; vTex = vSun = vPoint = vDir = vUp = vec4(0.0); vSky = 1.0;
      if (type > 1.5 && type < 3.5) { float m = dist * (type < 2.5 ? 0.75 : 0.5); if (size > m) { vCol.a *= mix(1.0, m / size, 0.5); size = m; } }      // a flash before one's nose stays a flash, not a white picture
      if (type > 0.5 && type < 1.5) {                                // spark: a streak along its velocity, never thinner than a pixel (then fainter)
        vec3 v = aVel.xyz - uCamV * aVel.w, s = normalize(cross(v, to) + 1e-5); float l = length(v), w = max(size, px * 2.2); vCol.a *= size / w * smoothstep(0.5, 6.0, dist);
        wp = c + s * aQuad.x * w - v * (aQuad.y + 0.5) * min(0.045, (1.6 + size * 5.0) / max(l, 0.1)) + normalize(v + 1e-5) * aQuad.y * w;
      } else if (type > 6.5) {                                       // a flake: leaf, grain, drop: a small thing that turns over as it flies
        float a = aMisc.z * 40.0 + aMisc.y * (7.0 + 16.0 * fract(aMisc.z * 7.7)), w = max(size, px * 1.5); vec3 n = normalize(vec3(sin(a), cos(a * 0.7 + aMisc.z * 9.0), cos(a))), t = normalize(cross(n, vec3(0.3, 1.0, 0.2))); wp = c + (t * aQuad.x + cross(n, t) * aQuad.y * 0.6) * w; vCol.a *= size / w;
        vSun = vec4(abs(dot(n, uSun1Dir)), 0.0, 0.0, smoothstep(-4.0, 1.0, c.y + 0.2 - textureLod(uLightTex, (vec2(-c.x, c.z) / 8.0 + 0.5) / 256.0, 0.0).r));
      } else if (type > 4.5 && type < 5.5) {                         // spray, powder snow, vapour: a torn sheet, drawn out along its way (aVel: speed, sun that reaches it)
        vec3 v = aVel.xyz + Up * 0.4, s = normalize(cross(v, to) + 1e-5), y = normalize(cross(to, s)); wp = c + (y * aQuad.y * (1.0 + min(1.3, length(aVel.xyz) * 0.026)) - s * aQuad.x) * size;      // (minus: its face to the camera, or it is culled)
        vSun = vec4(pow(max(dot(to / max(dist, 0.01), uSun1Dir), 0.0), 6.0), 0.0, 0.0, smoothstep(-4.0, 1.0, c.y + size * 0.3 - textureLod(uLightTex, (vec2(-c.x, c.z) / 8.0 + 0.5) / 256.0, 0.0).r) * aVel.w);
        for (int i = 0; i < 12; i++) { if (i >= uLightCount) break; vec3 d = uLightsPosRad[i].xyz - c; float r = uLightsPosRad[i].w, q = max(0.0, 1.0 - dot(d, d) / (r * r)); vPoint.rgb += uLightsColor[i].rgb * q * q * uLightsColor[i].a; }
      } else if (type > 3.5 && type < 4.5 && aVel.w > 0.5) wp = c + vec3(aQuad.x, 0.0, aQuad.y) * size;      // ground ring
      else {
        float a = aMisc.z * 6.2831853 + aMisc.y * (fract(aMisc.z * 13.0) - 0.5) * 1.3, cs = cos(a), sn = sin(a), fl = fract(aMisc.z * 57.0) < 0.5 ? -1.0 : 1.0; if (type > 2.5 && type < 3.5) { cs = cos(aMisc.z); sn = sin(aMisc.z); }
        vec3 ax = Rt * cs + Up * sn, ay = Up * cs - Rt * sn; wp = c + (ax * aQuad.x + ay * aQuad.y) * size;
        if (type < 0.5 || type > 4.5) {                              // a puff: which two moments of which kind, and its light in the picture's own axes
          vUv.x = 0.5 + fl * aQuad.x; ax *= fl; mat3 M = mat3(ax, ay, F); float f = clamp(aVel.w, 0.0, 1.0) * (uAtlas.y - 1.0), k = floor(fract(aMisc.z * 7.13) * uAtlas.x) * uAtlas.y, i0 = k + floor(f), i1 = k + min(floor(f) + 1.0, uAtlas.y - 1.0);
          vTex = vec4(mod(i0, uAtlas.z), floor(i0 / uAtlas.z), mod(i1, uAtlas.z), floor(i1 / uAtlas.z)) / uAtlas.zwzw; vPoint.w = fract(f);
          float sh = textureLod(uLightTex, (vec2(-c.x, c.z) / 8.0 + 0.5) / 256.0, 0.0).r;
          vSun = vec4(uSun1Dir * M, smoothstep(-4.0, 1.0, c.y + size * 0.2 - sh) * aVel.x); vSky = aVel.y; vUp = vec4(vec3(0.0, 1.0, 0.0) * M, clamp(size / px / 330.0 - 0.28, 0.0, 1.0) * uNear);
          vec3 pd = vec3(0.0); float ps = 0.0;
          for (int i = 0; i < 12; i++) { if (i >= uLightCount) break; vec3 d = uLightsPosRad[i].xyz - c; float r = uLightsPosRad[i].w, q = max(0.0, 1.0 - dot(d, d) / (r * r)); q *= q * uLightsColor[i].a; vPoint.rgb += uLightsColor[i].rgb * q; pd += d / (length(d) + size * 0.25) * q; ps += q; }
          if (ps > 0.0) { pd /= ps; float l = length(pd); vDir = vec4(l > 0.001 ? pd / l * M : vec3(0.0, 0.0, 1.0), l); }
        }
      }
      vec4 vp = viewMatrix * vec4(wp, 1.0); vZ = -vp.z; vSoft = type > 6.5 ? 0.2 : type > 5.5 ? size * 0.35 : type < 0.5 || type > 4.5 ? size * 0.20 + 0.1 : 0.35; if (type < 0.5 || type > 4.5 && type < 5.5) vCol.a *= smoothstep(0.6, min(15.0, 3.0 + 1.6 * size), dist - size * 0.30);      // nothing hangs in front of the pilot's eyes
      vFog = uFogOn > 0.5 ? vec4(hazeColor(to / max(dist, 0.01)) * 0.86, hazeAmount(c, dist)) : vec4(0.0);
      gl_Position = projectionMatrix * vp;
    }`;
  const FS = /* glsl */`
    precision highp sampler3D; varying vec2 vUv; varying float vZ; flat varying vec4 vCol, vMisc, vTex, vSun, vFog, vPoint, vDir, vUp; flat varying float vSoft, vSky;
    uniform vec3 uSunCol, uSun2Col, uAmbUp, uAmbDn; uniform sampler2D uFireA, uFireB; uniform sampler3D uNoise; uniform vec3 uRamp[3]; uniform vec4 uAtlas;
    ${SF.GLSL_SOFT}
    ${SF.GLSL_FIRE}
    void main() {
      float type = vMisc.x, age = vMisc.y; vec2 d = vUv * 2.0 - 1.0; float r = length(d), a = 0.0; vec3 c = vec3(0.0);
      if (type > 6.5) { a = smoothstep(1.0, 0.75, r) * vCol.a; if (a < 0.01) discard; c = vCol.rgb * (uSunCol * vSun.x * vSun.w * 0.85 + uAmbUp * 0.65) * a; }
      else if (type > 4.5 && type < 5.5) {                            // a torn sheet: threads along its way that break up into drops
        // (soft at both ends and finer the nearer it is, or a wall of spray beside the ship is a row of brush strokes)
        float body = 1.0 - r * r; if (body <= 0.0) discard; body *= mix(1.0, smoothstep(-1.0, 0.4, d.y) * smoothstep(1.0, 0.1, d.y), 0.60); vec3 q = vec3(d.x * 1.15, d.y * 0.30 - age * 0.20, vMisc.z * 9.0); float n = texture(uNoise, q).r, m = texture(uNoise, q * vec3(2.9, 2.3, 1.0) + 0.37).g, f = texture(uNoise, q * vec3(8.0, 5.0, 1.0) + 0.71).g, p = texture(uNoise, q * vec3(17.0, 12.0, 1.0) + 0.13).g;
        float g = 0.42 * n + 0.28 * m + 0.18 * f + 0.12 * p + (body - 0.55) * 0.46; a = smoothstep(0.28 + 0.18 * age, 0.86 + 0.08 * age, g) * smoothstep(0.0, 0.55, body) * vCol.a; if (a < 0.004) discard;
        c = vCol.rgb * (uSunCol * vSun.w * (0.36 + 0.42 * f + 1.6 * vSun.x) + uAmbUp * 0.62 + uAmbDn * 0.22 + vPoint.rgb * 0.7) * a;
      } else if (type < 0.5 || type > 4.5) {                          // a puff: two moments of the atlas, light from six sides
        if (r > 1.0) discard; vec2 u0 = vTex.xy + vUv / uAtlas.zw, u1 = vTex.zw + vUv / uAtlas.zw; vec4 P = mix(texture(uFireA, u0), texture(uFireA, u1), vPoint.w), Q = mix(texture(uFireB, u0), texture(uFireB, u1), vPoint.w); float k = P.a;
        if (vUp.w > 0.0) {                                            // near the eye the puff needs more grain than its picture has
          vec3 n = texture(uNoise, vec3(vUv * 1.9, vMisc.z * 7.0 + age * 0.35)).rgb, f = texture(uNoise, vec3(vUv * 5.7 + n.rg * 0.34, vMisc.z * 3.0 - age * 0.55)).rgb; k = clamp(k + ((n.g - 0.5) * 5.0 + (f.g - 0.5) * 3.4) * k * (1.0 - k) * vUp.w, 0.0, 1.0); Q.a += ((n.r - 0.5) * 0.34 + (f.r - 0.5) * 0.46) * vUp.w; P.rgb *= 1.0 + (f.b - 0.5) * 0.5 * vUp.w;
        }
        a = k * vCol.a; if (type > 5.5 && uSoft < 0.5) a *= 0.42; if (a < 0.004) discard;      // in the water's mirror a cloud is a faint smear, not a white blot (look 3)
        vec3 p2 = P.rgb * P.rgb, q2 = Q.rgb * Q.rgb; float mean = dot(p2 + q2, vec3(1.0 / 6.0));
        #define SIX(L) dot(mix(q2, p2, step(vec3(0.0), (L))), (L) * (L))
        float sun = SIX(vSun.xyz) * (0.80 + 1.7 * pow(max(-vSun.z, 0.0), 5.0)) * vSun.w;      // against the sun its rim lights up
        c = vCol.rgb * (uSunCol * (sun + 0.22 * vCol.rgb * vCol.rgb * vSun.w) + uAmbUp * (0.80 * SIX(vUp.xyz) + 0.25 * mean) * vSky + uAmbDn * (0.55 * SIX(-vUp.xyz) + 0.20 * mean) * (0.4 + 0.6 * vSky) + vPoint.rgb * mix(mean, SIX(vDir.xyz), vDir.w));
        if (vMisc.w > 0.01) { float t = fireAt(Q.a, vMisc.w), g = smoothstep(0.04, 0.30, t); c = mix(c, fire(t), g); a = min(1.0, a * (1.0 + 0.3 * g)); }
        c *= a;
      } else if (type < 1.5) {                                        // spark: white-hot, then orange, then a red ember
        float x = abs(d.x); c = vCol.rgb * mix(vec3(1.0), vec3(0.75, 0.32, 0.12), smoothstep(0.05, 0.9, age)) * vCol.a * exp(-x * x * 7.0) * smoothstep(-1.0, 0.85, d.y) * smoothstep(1.0, 0.9, d.y);
      } else if (type < 2.5) { float g = max(0.0, 1.0 - r); c = vCol.rgb * vCol.a * (g * g * g * 0.30 + exp(-r * r * 26.0) * 0.60 * g); }
      else if (type < 3.5) {                                          // muzzle / impact star
        float an = atan(d.y, d.x), ray = pow(abs(cos(an * 2.0)), 26.0) + 0.55 * pow(abs(cos(an * 3.0 + vMisc.z * 9.0)), 40.0); float g = max(0.0, 1.0 - r);
        c = vCol.rgb * vCol.a * (exp(-r * r * 26.0) * 2.2 + ray * g * g * g * 0.9 + g * g * g * 0.35); c += vCol.a * exp(-r * r * 60.0) * min(5.0, 1.6 * max(vCol.r, max(vCol.g, vCol.b)));
      } else {                                                        // shock ring in the air
        float w = 0.014 + 0.040 * (1.0 - age), q = (r - 0.94) / w; a = exp(-q * q * 3.0) * smoothstep(1.0, 0.985, r) * (1.0 - age) * vCol.a; c = vCol.rgb * a; a *= 0.25 * vMisc.w;
      }
      float s = softFade(vZ, vSoft); s *= smoothstep(0.05, 0.6 + vSoft * 1.3, vZ); c *= s; a *= s;                         // and no popping through the camera
      if (max(a, max(c.r, max(c.g, c.b))) < 0.002) discard;
      gl_FragColor = min(max(vec4(mix(c, vFog.rgb * a, vFog.a), a), 0.0), vec4(vec3(400.0), 1.0));      // (max also takes a NaN out: one bad quad made a white square of the picture)
    }`;
  const rnd = Math.random, spread = (k) => (Math.random() - 0.5) * 2 * k, LIT = 2.2, VOID = () => -1e9;

  class FX {
    constructor(scene) {
      const gfx = SF.gfx, fxs = this.fxScene = gfx.fxScene; this.scene = scene; this.span = 256 * SF.CELL;
      const soft = this._soft = Object.assign({ uDepth: gfx.fxDepth, uInvProj: gfx.fxInvProj, uRes: gfx.fxRes, uSoft: gfx.fxSoft }), blend = { transparent: true, depthWrite: false, depthTest: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
      this._blend = blend; this.tex = { a: { value: null }, b: { value: null }, noise: { value: null } }; this.ramp = { value: [[1, 0.09, 0.006], [4.6, 1.35, 0.10], [9, 6, 1.9]].map((c) => new THREE.Vector3().fromArray(c)) };
      this.camV = new THREE.Vector3(); this.was = null;      // how fast the camera flies, units a second
      // ---- particles: one array of numbers, the live ones first in `idx`, one instanced draw, sorted far to near
      this.D = new Float32Array(MAX * S); this.idx = new Uint16Array(MAX).map((v, i) => i); this.count = 0; this.budget = BUDGET[1]; this.key = new Uint16Array(MAX); this.order = new Uint16Array(MAX);
      const g = this.geo = new THREE.InstancedBufferGeometry(), e = [], o = 0.5 / Math.cos(Math.PI / 8), at8 = (k) => [Math.cos((k + 0.5) * Math.PI / 4) * o, Math.sin((k + 0.5) * Math.PI / 4) * o];      // an eight-cornered card: less empty air to paint than a square
      for (let k = 1; k < 7; k++) e.push(...at8(0), ...at8(k), ...at8(k + 1));
      g.setAttribute('aQuad', new THREE.Float32BufferAttribute(e, 2)); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(54), 3));            // (position: unused; three wants one)
      const at = (name) => { const a = new THREE.InstancedInterleavedBuffer(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, new THREE.InterleavedBufferAttribute(a, 4, 0)); return a; };      // (this kind of list can be drawn from any place on: see _between)
      this.aPos = at('aPos'); this.aCol = at('aCol'); this.aMisc = at('aMisc'); this.aVel = at('aVel'); g.instanceCount = 0; this.gas = null; this.more = [];
      this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial(Object.assign({ uniforms: gfx.sharedUniforms(Object.assign({ uFireA: this.tex.a, uFireB: this.tex.b, uNoise: this.tex.noise, uRamp: this.ramp, uNear: { value: 1 }, uCamV: { value: this.camV }, uAtlas: this.layout = { value: new THREE.Vector4(4, 16, 8, 8) } }, soft)), vertexShader: gfx.GLSL_SKY + VS, fragmentShader: FS, side: THREE.DoubleSide }, blend)));
      this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; fxs.add(this.mesh);
      this.beams = new SF.Beams(fxs, soft, blend, this.tex.noise, this.ramp); this.marks = new SF.Marks(fxs, soft, this.tex.noise, blend); this.shelter = null; this.marks.keepOut = (m) => !!this.shelter && this.indoors(m.x, m.y, m.z);
      // ---- rubble
      this.debris = []; for (let i = 0; i < MAX_DEBRIS; i++) this.debris.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0, scale: 1, sx: 1, sy: 1, sz: 1, hot: 0, trail: 0, age: 0, life: 3 });
      this.debrisCursor = 0; this.rubble = RUBBLE[1]; this.loose = false; this.warm = 6;      // loose: some rubble may fly
      this.debrisMesh = new THREE.InstancedMesh(FX.SCRAP.stone(), gfx.modelMaterial({ damage: 0.42 }), MAX_DEBRIS);
      this.ironMesh = new THREE.InstancedMesh(FX.SCRAP.iron(), this.debrisMesh.material, MAX_DEBRIS);                                                                     // what flies off ships and weapons
      for (const m of [this.debrisMesh, this.ironMesh]) { m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); gfx.castShadow(m); scene.add(m); }
      this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
      // ---- lights that fade (flashes) and lights of one frame (glows: engines, crystals, lasers)
      this.lights = []; for (let i = 0; i < FLASHES; i++) this.lights.push({ active: false, x: 0, y: 0, z: 0, vy: 0, radius: 60, r: 1, g: 0.6, b: 0.2, intensity: 0, age: 0, life: 0.3 });
      this.waves = []; this.dt = 0; this.glows = []; this.fires = new Map(); this.clouds = []; this.jobs = []; this.wind = [1.7, 0.95]; this.cx = 0; this.cy = 0; this.cz = 0; this.groundY = null; this.space = false; this.sea = SF.WATER_Y; this.veil = this._blind = this._cover = this._thick = 0; this.Q = null; this.atlas = this.job = null;
      this.applyQuality(gfx.quality); const later = root.setTimeout, turn = () => { if (!this.gone && !this.pictures()) later(turn, 12); }; if (later) later(turn, 0);      // (the quality of the page is chosen a moment after this: whoever starts on LOW had waited for the pictures of HIGH as well)
    }
    get ribbon() { return this.beams.ribbon; } set ribbon(r) { this.beams.ribbon = r; }      // [{x, y, z}] points of the beam laser this frame

    // budgets
    applyQuality(Q) {
      this.Q = Q; const f = this.fire = Q.fire || 0; this.budget = BUDGET[f]; this.rubble = RUBBLE[f]; this.marks.budget = MARKS[f]; this.beams.budget = [16, 48, 72][f]; while (this.count > this.budget) this.count--; this.mesh.material.uniforms.uNear.value = f ? 1 : 0; this.warm = 6;
    }
    // the noise and the pictures of the puffs for this level (sf_fire.js), a few at a time, while the page still loads and in the first pictures of a flight; the old ones stay until the new
    // ones are all there. all: at once (a scripted picture). true: they are there
    pictures(all) {
      if (SF.gfx.quality !== this.Q) this.applyQuality(SF.gfx.quality); const f = this.fire; if (this.atlas && this.atlas.cell === f) { if (this.job) { this.job.dispose(); this.job = null; } return true; }
      if (this.job && this.job.cell !== f) { this.job.dispose(); this.job = null; } const F = this.job || (this.job = SF.makeFire(SF.gfx.renderer, f)), P = F.plan; if (F.step && !F.step(all)) return false;
      if (this.gas) { this.gas.dispose(); this.gas = null; } if (this.atlas) this.atlas.dispose(); this.atlas = F; this.job = null; this.tex.a.value = F.a; this.tex.b.value = F.b; this.tex.noise.value = F.noise; if (P) this.layout.value.set(P.kinds, P.frames, P.cols, F.rows); if (f > 1 && SF.Gas && SF.Gas.on && P) this.gas = new SF.Gas(this, this._soft, this._blend); return true;      // (ULTRA: blasts that were let loose)
    }
    clear() {
      this.count = 0; if (this.gas) this.gas.clear(); this.fires.clear(); this.clouds.length = this.glows.length = this.waves.length = this.jobs.length = 0; this.veil = this._blind = this._cover = this._thick = 0; this.beams.clear(); this.marks.clear();
      for (const l of [this.debris, this.lights]) for (const d of l) d.active = false; this.loose = false;
    }
    dispose() { this.fxScene.remove(this.mesh); this.scene.remove(this.debrisMesh); this.scene.remove(this.ironMesh); this.beams.dispose(); this.marks.dispose(); this.gone = true; for (const a of [this.gas, this.atlas, this.job]) if (a) a.dispose(); for (const m of this.more) { this.fxScene.remove(m); m.geometry.dispose(); } for (const o of [this.mesh, this.debrisMesh, this.ironMesh]) { o.geometry.dispose(); o.material.dispose(); } }

    // ---- one particle ---------------------------------------------------------------------------------------
    // o: { v: [x,y,z], s0, s1 (size at birth and end), life, c: [r,g,b], a, type, grav, drag, heat, cool (seconds until cold), seed,
    //      f0, f1 (moments of the puff 0 dense .. 1 torn), ride (a spark that flies along with the camera: its streak is drawn by the difference), fin (seconds to fade in), grp (its cloud, from group()), flat | bounce | hug (stays on the ground) }
    // in the mothership's bay one is safe: what bursts on her hull or is meant for the docked ship stays outside (shelter: her middle and a radius squared, set by
    // sf_main.js while the view is the bay's); the alarm light, the shaking and the sound tell of it
    indoors(x, y, z) { const s = this.shelter; if (!s) return false; const a = this.near(x - s.x), b = y - s.y, c = this.near(z - s.z); return a * a + b * b + c * c < s.r2; }
    add(x, y, z, o) {
      if (this.still && o.life < 0.001) return;                 // a standing picture keeps the lamps it has
      if (this.shelter && this.indoors(x, y, z)) return;
      const D = this.D; let i;
      if (this.count < this.budget) i = this.idx[this.count++];
      else { let best = Infinity; for (let n = 0; n < 9; n++) { const k = this.idx[(rnd() * this.count) | 0], m = this._worth(k * S); if (m < best) { best = m; i = k; } } }
      const q = i * S, v = o.v, c = o.c, hot = o.heat || 0;
      D[q] = x; D[q + Y] = y; D[q + Z] = z; D[q + VX] = v ? v[0] : 0; D[q + VY] = v ? v[1] : 0; D[q + VZ] = v ? v[2] : 0; D[q + AGE] = 0; D[q + LIFE] = o.life; D[q + S0] = o.s0; D[q + S1] = o.s1 === undefined ? o.s0 : o.s1;
      D[q + R] = c[0]; D[q + G] = c[1]; D[q + B] = c[2]; D[q + A] = o.a === undefined ? 1 : o.a; D[q + TYPE] = o.type || 0; D[q + SEED] = o.seed === undefined ? rnd() : o.seed; D[q + HEAT] = hot; D[q + COOL] = o.cool || 1; D[q + GRAV] = this.space ? 0 : o.grav || 0; D[q + DRAG] = o.drag || 0;
      D[q + F0] = o.f0 === undefined ? (hot > 0.5 ? 0 : 0.3) : o.f0; D[q + F1] = o.type === T.SPARK ? (o.ride ? 1 : 0) : o.f1 === undefined ? 1 : o.f1; D[q + FLAG] = o.flat ? FLAT : o.bounce ? BOUNCE : o.hug ? HUG : 0; D[q + FIN] = o.fin === undefined ? (hot > 0.5 ? 0.03 : 0.10) : o.fin; D[q + GRP] = o.grp || 0;
    }
    // the puffs of one cloud shade each other: a number for a new cloud
    group() { this._grp = ((this._grp || 0) % (GROUPS - 1)) + 1; return this._grp; }
    // how much of a particle one sees: cover, size on the screen, what is left of its life
    _worth(q) { const D = this.D, t = D[q + AGE] / D[q + LIFE], d = Math.abs(this.near(D[q] - this.cx)) + Math.abs(D[q + Y] - this.cy) + Math.abs(this.near(D[q + Z] - this.cz)); return D[q + A] * (D[q + S0] + (D[q + S1] - D[q + S0]) * t) * (1 - t) * (D[q + TYPE] === T.SMOKE ? 1 : 3) / (20 + d); }
    sparks(x, y, z, n, speed, size, c, life, up = 0.7, o) {
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.283, e = this.space ? Math.asin(spread(1)) : rnd() * 1.1 * up + 0.12, s = speed * (0.35 + rnd()), ce = Math.cos(e);
        this.add(x, y, z, { v: [Math.cos(a) * s * ce, Math.sin(e) * s * 1.15, Math.sin(a) * s * ce], s0: size * (0.5 + rnd()), s1: size * 0.25, life: life * (0.4 + rnd() * 0.9), c, type: T.SPARK, grav: o && o.grav !== undefined ? o.grav : speed * 0.85, drag: o && o.drag !== undefined ? o.drag : 0.7, bounce: o && o.bounce });
      }
    }
    // ---- lights: every light of the effects goes through these two and leaves in _lights()
    spawnFlashLight(x, y, z, radius, r, g, b, intensity, life, vy = 0) {
      if (this.shelter && this.indoors(x, y, z)) return;
      let slot = this.lights[0]; const w = (l) => l.intensity * l.radius * (1 - l.age / l.life);
      for (const l of this.lights) { if (!l.active) { slot = l; break; } if (w(l) < w(slot)) slot = l; }
      Object.assign(slot, { active: true, x, y, z, vy, radius, r, g, b, intensity: intensity * (this.calm() ? 0.45 : 1), age: 0, life });
    }
    // one frame of light; x2, y2, z2: the other end of a long one (a beam, a flame)
    glow(x, y, z, radius, r, g, b, k, x2, y2, z2) { if (this.glows.length < GLOWS[this.fire] && !this.still && !(this.shelter && this.indoors(x, y, z))) this.glows.push([x, y, z, radius, r, g, b, k, x2, y2, z2]); }
    calm() { return !!(SF.uiOptions && SF.uiOptions.calmFx); }      // the option "fewer flashes"
    // ---- long and thin things (sf_beams.js)
    spawnBeam(x0, y0, z0, x1, y1, z1, width, r, g, b, life = 0.085, alpha = 1.0, kind = 0, par) { if ((!this.still || life > 0.001) && !(this.shelter && (this.indoors(x0, y0, z0) || this.indoors(x1, y1, z1)))) this.beams.spawn(x0, y0, z0, x1, y1, z1, width, r, g, b, life, alpha, kind, par); }
    trail(key, x, y, z, o) { if (!(this.shelter && this.indoors(x, y, z))) this.beams.trail(key, x, y, z, o); }
    // ---- things that take a while: fn once after `delay` seconds, or `rate` times a second for `dur` seconds (fn gets 0..1, how far it is)
    later(delay, fn) { this.jobs.push({ t: -delay, dur: 0, rate: 0, acc: 0, fn }); }
    emit(dur, rate, fn, delay = 0) { this.jobs.push({ t: -delay, dur, rate, acc: rnd(), fn }); }
    _jobs(dt) {
      const L = this.jobs, n = L.length; let k = 0;
      for (let i = 0; i < n; i++) {
        const j = L[i]; j.t += dt; let on = j.t < 0;
        if (!on && !j.rate) j.fn(1);
        else if (!on) { j.acc += Math.min(dt, j.t) * j.rate; for (let m = 0; j.acc >= 1 && m < 12; m++) { j.acc -= 1; j.fn(Math.min(1, j.t / j.dur)); } on = j.t < j.dur; }
        if (on) L[k++] = j;
      }
      L.splice(k, n - k);                                    // (a job may have started new ones: they stand behind n and stay)
    }
    near(d) { const h = this.span / 2; return ((((d + h) % this.span) + this.span) % this.span) - h; }
    ground(x, z) { return this.space ? -1e9 : this.groundY ? this.groundY(x, z) : -40; }

    // ---- per render frame (dt seconds). groundY(x, z): scene ground height for what bounces and creeps ----
    update(dt, groundY) {
      const space = this.space = !!(SF.app && SF.app.world && SF.app.world.space), sea = this.sea = space ? -1e9 : SF.WATER_Y; if (space) groundY = VOID;      // CONTRACTS C81: no ground, no sea, no weight
      this.still = !(dt > 0); this.dt = dt; this.groundY = groundY; if (SF.gfx.quality !== this.Q) this.applyQuality(SF.gfx.quality); if (!this.atlas || this.atlas.cell !== this.fire) { const A = SF.app; this.pictures(!!A && !!(A.sceneRunning || A.freeze || A.scripted || A.photo)); }
      if (this.gas) { const A = SF.app; if (!(A && A.loading)) this.gas.work(!!A && !!(A.sceneRunning || A.freeze || A.scripted)); this.gas.update(dt); this._gleam(); }
      this._eyes(dt); this._fires(dt); this._jobs(dt); const eyes = !(SF.app && SF.app.proxy && SF.app.proxy.suspended), D = this.D, I = this.idx, wx = this.wind[0], wz = this.wind[1];
      for (let j = this.count - 1; j >= 0; j--) {
        const q = I[j] * S; if ((D[q + AGE] += dt) >= D[q + LIFE]) { const l = --this.count, k = I[j]; I[j] = I[l]; I[l] = k; continue; }
        const ty = D[q + TYPE]; if (eyes && (ty === T.SMOKE || ty === T.SPRAY)) { const r = 20 + D[q + S1] * 0.5, d = Math.abs(this.near(D[q] - this.cx)) + Math.abs(D[q + Y] - this.cy) + Math.abs(this.near(D[q + Z] - this.cz)); if (d < r) D[q + AGE] += dt * (1.2 + 3 * this.veil) * (1 - d / r); }      // round the camera it thins out faster (not while the pilot looks at his own wreck)
        const f = Math.exp(-D[q + DRAG] * dt), air = (ty === T.SMOKE || ty === T.FLAKE) && D[q + DRAG] > 0 && !space ? 1 : 0; D[q + VX] = wx * air + (D[q + VX] - wx * air) * f; D[q + VY] = (D[q + VY] - D[q + GRAV] * dt) * f; D[q + VZ] = wz * air + (D[q + VZ] - wz * air) * f;
        D[q] += D[q + VX] * dt; D[q + Y] += D[q + VY] * dt; D[q + Z] += D[q + VZ] * dt; const w = D[q + FLAG]; if (w < BOUNCE) continue;
        const g = Math.max(groundY(D[q], D[q + Z]), sea);
        if (w === HUG) { const h = g + (D[q + S0] + (D[q + S1] - D[q + S0]) * D[q + AGE] / D[q + LIFE]) * 0.16; D[q + Y] += (h - D[q + Y]) * Math.min(1, dt * 9); }
        else if (D[q + Y] < g) { D[q + Y] = g + 0.02; D[q + VY] = Math.abs(D[q + VY]) * 0.42; D[q + VX] *= 0.62; D[q + VZ] *= 0.62; if (g <= sea) D[q + AGE] = D[q + LIFE]; }
      }
      if (this.loose) { let any = false; for (const d of this.debris) if (d.active) { this._shard(d, dt, groundY); any = any || d.active; } this.loose = any; }
      for (let i = this.waves.length - 1; i >= 0; i--) if ((this.waves[i].t += dt) > this.waves[i].life) this.waves.splice(i, 1);
      for (const l of this.lights) if (l.active) { l.y += l.vy * dt; if ((l.age += dt) >= l.life) l.active = false; }
      this.beams.update(dt, this.wind); this.marks.update(dt);
    }

    // the light a fireball throws while it burns, as long and as uneven as the fire is
    _gleam() {
      const L = this.world().light, k0 = this.calm() ? 0.45 : 1; for (const g of this.gas.list) { if (g.T.loop) continue; const s = this.gas.step(g), k = Math.min(1, s / 6) * (1 - Math.min(1, Math.max(0, (s - 45) / 85))); if (k <= 0.02) continue; const y = g.y + g.size * (g.T.floor ? 0.16 + 0.0028 * s : 0.0012 * s); this.glow(g.x, y, g.z, g.size * 1.25, L[0], L[1], L[2], 1.5 * k * k0 * g.heat * (0.86 + 0.14 * Math.sin(g.age * 41 + g.seed * 9))); }
    }
    // the pilot is never blind for longer than about half a second: when smoke covers the middle of the view (_thick, from prepare: how much
    // hangs there, before anything is taken away), what is near the camera thins out until one sees again; then it may come back slowly
    _eyes(dt) {
      if (!(dt > 0)) return; const on = this._thick > (this.veil > 0.02 ? 0.36 : 0.60); this._blind = on ? this._blind + dt : Math.max(0, this._blind - dt * 3);
      this.veil = Math.min(1, Math.max(0, this.veil + (this._blind > 0.20 && on ? dt / 0.22 : -dt / 1.4)));
    }

    // ---- fill GPU buffers, positions wrapped next to the camera (cx, cz scene) ----
    prepare(cx, cy, cz) {
      if (this.dt > 0) { const w = this.was || (this.was = { x: cx, y: cy, z: cz }), x = this.near(cx - w.x), y = cy - w.y, z = this.near(cz - w.z); if (Math.hypot(x, y, z) < 40) this.camV.set(x, y, z).divideScalar(this.dt); else this.camV.set(0, 0, 0); w.x = cx; w.y = cy; w.z = cz; }
      this.cx = cx; this.cy = cy; this.cz = cz; const span = this.span, half = span / 2, wx = (x) => cx + ((((x - cx + half) % span) + span) % span) - half, wz = (z) => cz + ((((z - cz + half) % span) + span) % span) - half;
      // sort keys: log distance in 1024 steps, far first (counting sort)
      const n0 = this._bin || (this._bin = new Uint32Array(1025)), K = this.key, I = this.idx, D = this.D, n = this.count, O = this.order; if (n) n0.fill(0);
      for (let j = 0; j < n; j++) { const q = I[j] * S, x = wx(D[q]) - cx, y = D[q + Y] - cy, z = wz(D[q + Z]) - cz, k = 1023 - Math.min(1023, Math.max(0, Math.log2(Math.sqrt(x * x + y * y + z * z) + 1) * 92) | 0); K[j] = k; n0[k + 1]++; }
      if (n) for (let i = 0; i < 1024; i++) n0[i + 1] += n0[i]; for (let j = 0; j < n; j++) O[n0[K[j]]++] = I[j];
      // how deep a puff sits in its cloud, seen from the sun and from above: its place among the others of the group (mean and spread along both ways)
      const sun = SF.gfx.U.uSun1Dir.value, W = this._gw || (this._gw = new Float64Array(GROUPS * 5)); if (n) W.fill(0);
      for (let j = 0; j < n; j++) { const q = I[j] * S, g = D[q + GRP] * 5; if (!g) continue; const h = D[q + Y], a = (wx(D[q]) - cx) * sun.x + h * sun.y + (wz(D[q + Z]) - cz) * sun.z; W[g] += 1; W[g + 1] += a; W[g + 2] += a * a; W[g + 3] += h; W[g + 4] += h * h; }
      if (n) for (let g = 5; g < W.length; g += 5) { const m = W[g]; if (!m) continue; W[g + 1] /= m; W[g + 2] = 1 / Math.sqrt(Math.max(1, W[g + 2] / m - W[g + 1] * W[g + 1])); W[g + 3] /= m; W[g + 4] = 1 / Math.sqrt(Math.max(1, W[g + 4] / m - W[g + 3] * W[g + 3])); }
      const P = this.aPos.array, C = this.aCol.array, M = this.aMisc.array, V = this.aVel.array; let w = 0;
      // clouds first (far behind everything that burns): soft puffs, nearest wrap copy, gone before the copy would switch
      for (const c of this.clouds) {
        const x = wx(c.x), z = wz(c.z), d = Math.hypot(x - cx, z - cz), a = 1 - Math.min(1, Math.max(0, (d - 720) / 260)); if (a <= 0) continue;
        for (const q of c.puffs) { if (w >= MAX) break; const o = w * 4; w++; P[o] = x + q[0]; P[o + 1] = c.y + q[1]; P[o + 2] = z + q[2]; P[o + 3] = q[3]; C[o] = 0.46; C[o + 1] = 0.40; C[o + 2] = 0.46; C[o + 3] = a * 0.20; M[o] = T.CLOUD; M[o + 1] = 0; M[o + 2] = q[4]; M[o + 3] = 0; V[o] = V[o + 1] = 1; V[o + 2] = 0; V[o + 3] = 0.80; }
      }
      const cam = SF.app && SF.app.persp && SF.app.persp.matrixWorld.elements, veil = this.veil, thin = Math.min(1, 0.36 / (this._thick || 1e-6)), first = w; let thick = 0, seen = 0;      // smoke before the middle of the view (as -log of what comes through): all of it, and what is left of it
      const gas = this.gas ? this.gas.prepare(cx, cy, cz, wx, wz) : NONE; for (const g of gas) {      // (a body of gas counts like a very dense puff)
        const r = g.R * 0.7, d = g.d + 0.1, ax = (g.X - cx) / g.wide, ay = (g.my - cy) / g.high, az = (g.Z - cz) / g.wide, in_ = ax * ax + ay * ay + az * az < 0.5, near = 1 - (d - r - 34) / 60; if (near <= 0 || !cam) continue; const u = r / d, f = -((g.X - cx) * cam[8] + (g.my - cy) * cam[9] + (g.Z - cz) * cam[10]) / d, m = Math.min(1, near), k = in_ ? 1 : f > 0.5 ? Math.min(1, u * u / 0.16) * Math.min(1, Math.max(0, (u + 0.42 - Math.acos(Math.min(1, f))) / 0.42)) : 0, s = -Math.log(1 - 0.95 * k * g.solid), less = veil * m * (1 - thin * 0.25), left = 1 - less, v = g.mesh.userData.v; thick += s; seen += s * left; v[23] *= 1 - less * less; v[19] += 0.55 * less;      // (it is torn to shreds, not made into glass)
      }
      for (let j = 0; j < n && w < MAX; j++) {
        const q = O[j] * S, o = w++ * 4, t = D[q + AGE] / D[q + LIFE], ty = D[q + TYPE], puff = ty === T.SMOKE || ty === T.SPRAY, e = puff || ty === T.RING ? 1 - (1 - t) * (1 - t) : t, u = Math.min(1, (1 - t) / 0.45);      // smoke grows fast, then slowly
        P[o] = wx(D[q]); P[o + 1] = D[q + Y]; P[o + 2] = wz(D[q + Z]); P[o + 3] = D[q + S0] + (D[q + S1] - D[q + S0]) * e;
        C[o] = D[q + R]; C[o + 1] = D[q + G]; C[o + 2] = D[q + B]; C[o + 3] = D[q + A] * (puff ? Math.min(1, D[q + AGE] / D[q + FIN] + 0.2) * u * u * (3 - 2 * u) : 1 - t * t);
        M[o] = ty; M[o + 1] = t; M[o + 2] = D[q + SEED]; M[o + 3] = ty === T.SMOKE ? D[q + HEAT] * Math.max(0, 1 - D[q + AGE] / D[q + COOL]) : ty === T.RING ? D[q + HEAT] : 0;
        if (puff) {
          const g = D[q + GRP] * 5; let a = 1, h = 1; if (g && W[g] > 3) { a = ((P[o] - cx) * sun.x + P[o + 1] * sun.y + (P[o + 2] - cz) * sun.z - W[g + 1]) * W[g + 2]; a = Math.min(1, Math.max(0.12, 0.52 + 0.42 * a)); h = Math.min(1, Math.max(0.25, 0.66 + 0.30 * (P[o + 1] - W[g + 3]) * W[g + 4])); }
          if (ty === T.SPRAY) { V[o] = D[q + VX]; V[o + 1] = D[q + VY]; V[o + 2] = D[q + VZ]; V[o + 3] = a; } else { V[o] = a; V[o + 1] = h; V[o + 2] = 0; V[o + 3] = D[q + F0] + (D[q + F1] - D[q + F0]) * Math.sqrt(t); }
          const dx = P[o] - cx, dy = P[o + 1] - cy, dz = P[o + 2] - cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.1, r = P[o + 3] * 0.36, near = 1 - (d - r - 34) / 60;
          if (near > 0 && cam) { const u = r / d, f = -(dx * cam[8] + dy * cam[9] + dz * cam[10]) / d, m = Math.min(1, near); if (f > 0.5) { const k = Math.min(1, u * u / 0.16) * Math.min(1, Math.max(0, (u + 0.42 - Math.acos(Math.min(1, f))) / 0.42)), e = Math.min(1, Math.max(0, (d - P[o + 3] * 0.30 - 0.6) / (Math.min(15, 3 + 1.6 * P[o + 3]) - 0.6))); const s = -Math.log(1 - Math.min(0.95, C[o + 3] * k * e)); thick += s; seen += s * (1 - veil * m * (1 - thin)); } C[o + 3] *= 1 - veil * m * (1 - thin); }
        } else { V[o] = D[q + VX]; V[o + 1] = D[q + VY]; V[o + 2] = D[q + VZ]; V[o + 3] = ty === T.SPARK ? D[q + F1] : D[q + FLAG] === FLAT ? 1 : 0; }
      }
      const warm = this.warm > 0; if (warm) { this.warm--; if (!w) { for (const a of [P, C, M, V]) a.fill(0, 0, 4); w = 1; } }      // (in the first pictures an invisible one, so the first blast meets a program that was used before; later nothing at all is drawn and sent where nothing burns)
      this.mesh.visible = w > 0; this.geo.instanceCount = w; if (gas.length || this.split) this._between(gas, first, w, n, n0); if (w) for (const a of [this.aPos, this.aCol, this.aMisc, this.aVel]) { a.updateRange.count = w * 4; a.needsUpdate = true; } this.drawn = w;
      this.beams.prepare(cx, cy, cz, wx, wz, warm); this.marks.prepare(wx, wz, warm);
      // rubble: stone, and iron from ships and weapons
      let nd = 0, ni = 0;
      if (this.loose) for (const d of this.debris) {
        if (!d.active) continue;
        const s = d.scale * (d.age > d.life - 0.5 ? Math.max(0.01, (d.life - d.age) * 2.0) : 1.0);
        this._q.setFromEuler(this._e.set(d.rx, d.ry, d.rz)); this._m.compose(this._p.set(wx(d.x), d.y, wz(d.z)), this._q, this._s.set(s * d.sx, s * d.sy, s * d.sz)); if (d.iron) this.ironMesh.setMatrixAt(ni++, this._m); else this.debrisMesh.setMatrixAt(nd++, this._m);
      }
      this.debrisMesh.count = nd; this.debrisMesh.instanceMatrix.needsUpdate = nd > 0; this.ironMesh.count = ni; this.ironMesh.instanceMatrix.needsUpdate = ni > 0; this._thick = thick; this._cover = 1 - Math.exp(-seen);
      this._lights(cx, cy, cz, wx, wz);
    }
    // bodies of gas stand between the particles: what is farther away than one is drawn before it, what is nearer after it. The particles are sorted already, so each part of them is a stretch of the list
    _between(gas, first, w, n, n0) {
      const at = [0]; for (const g of gas) { const key = 1023 - Math.min(1023, Math.max(0, Math.log2(g.d + 1) * 92) | 0); at.push(Math.min(w, first + (n && key > 0 ? n0[key - 1] : 0))); } at.push(w); this.split = gas.length > 0; let k = 0;
      this.geo.instanceCount = at[1]; this.mesh.visible = at[1] > 0; gas.forEach((g, i) => { g.mesh.renderOrder = 5.01 + i * 0.02; });
      for (let i = 1; i < at.length - 1; i++) {
        const from = at[i], m = at[i + 1] - from; if (m <= 0) continue; let q = this.more[k++]; if (!q) { const G = new THREE.InstancedBufferGeometry(); G.setAttribute('aQuad', this.geo.attributes.aQuad); G.setAttribute('position', this.geo.attributes.position); q = new THREE.Mesh(G, this.mesh.material); q.frustumCulled = false; this.fxScene.add(q); this.more.push(q); }
        for (const [name, b] of [['aPos', this.aPos], ['aCol', this.aCol], ['aMisc', this.aMisc], ['aVel', this.aVel]]) q.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(b, 4, from * 4)); q.geometry.instanceCount = m; q.renderOrder = 5 + i * 0.02; q.visible = true;
      }
      for (; k < this.more.length; k++) this.more[k].visible = false;
    }
    // the only place that hands the effects' lights to the graphics (SF.gfx.lights, sf_light.js, keeps the strongest it can afford)
    _lights(cx, cy, cz, wx, wz) {
      if (this.still) { if (this._held) this.glows = this._held.slice(); } else this._held = this.glows.slice(); const L = SF.gfx.lights, N = this.glows; let n = 0;
      // many blasts in one place are one big fire, not a white ground: together they give no more than LIT
      const F = this._live || (this._live = []); F.length = 0; for (const l of this.lights) if (l.active) { const f = 1 - l.age / l.life; l.now = l.intensity * f * f; F.push(l); }
      for (const l of F) { let s = l.now; for (const m of F) if (m !== l) { const d = Math.hypot(this.near(m.x - l.x), m.y - l.y, this.near(m.z - l.z)) / (0.6 * Math.min(l.radius, m.radius)); if (d < 1) s += m.now * (1 - d); } L.put(l.x, l.y, l.z, l.radius, l.r, l.g, l.b, l.now * Math.min(1, LIT / s)); n++; }
      for (const g of N) { L.put(g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7], g[8], g[9], g[10]); n++; }
      N.length = 0; this.lit = n;
    }
    // the map's cloud objects (OBJECT_CLOUD): soft puffs instead of meshes. list: [{ x, y, z }] scene positions
    setClouds(list) {
      this.clouds = list.map((c) => {
        const puffs = [], n = 12 + (rnd() * 6 | 0), l = 16 + rnd() * 16;
        for (let i = 0; i < n; i++) { const t = (i / (n - 1)) * 2 - 1, r = (1 - t * t * 0.62) * (9 + rnd() * 5); puffs.push([t * l + spread(3), r * 0.16 + spread(1.0), spread(6), r * 3.4, rnd()]); }
        return { x: c.x, y: c.y, z: c.z, puffs };
      });
    }
    // the next free place of the rubble
    shard() { const d = this.debris[this.debrisCursor]; this.debrisCursor = (this.debrisCursor + 1) % this.rubble; this.loose = d.active = true; return d; }
    stats() { let d = 0; for (const x of this.debris) d += x.active ? 1 : 0; return { billboards: this.count, beams: this.beams.count(), debris: d, lights: this.lit || 0, trails: this.beams.trails.size, fires: this.fires.size, marks: this.marks.list.length, jobs: this.jobs.length, gas: this.gas ? this.gas.list.length : 0, takes: this.gas ? this.gas.job.ready : 0 }; }
  }
  FX.TYPE = T; SF.FX = FX;
})(window);
