// sf_craft_fire.js — the flames of the fighters close by (HIGH and ULTRA): a cone of burning gas behind every nozzle, followed step by step along the eye's ray, with the knots of a jet that is
// faster than sound. One draw for all of them, in the effects' layer (SF.gfx.fxScene), like the player's own (SF.ShipFire, sf_ship_skin.js). Far away and on LOW a flame is a beam (sf_fx.js).
//   const F = new SF.CraftFire();  F.begin(app);  F.put(matrix of the ship, x, y, z, radius (scene units, in the ship's frame), length (radii), burn 0..1, strength, side);  F.end();
// invented look. Reads nothing of the game.
(function (SF) {
  'use strict';
  const MAX = 96;
  const VS = /* glsl */`
    attribute vec4 aFire; flat varying vec4 vFire; varying vec3 vP; flat varying vec3 vCam, vRow; flat varying float vSeed;
    void main() {
      mat4 M = modelMatrix * instanceMatrix, mv = viewMatrix * M; vec3 p = vec3(position.xy * 2.15, position.z * aFire.x); vP = p; vFire = aFire; vSeed = fract(dot(vec2(float(gl_InstanceID), 1.0), vec2(0.379, 0.71)));
      vCam = (inverse(M) * vec4(cameraPosition, 1.0)).xyz; vRow = -vec3(mv[0][2], mv[1][2], mv[2][2]); gl_Position = projectionMatrix * mv * vec4(p, 1.0);
    }`;
  const FS = /* glsl */`
    precision highp sampler3D; flat varying vec4 vFire; varying vec3 vP; flat varying vec3 vCam, vRow; flat varying float vSeed; uniform float uTime, uGain; uniform sampler3D uNoise;
    uniform sampler2D uDepth; uniform mat4 uInvProj; uniform vec2 uRes; uniform float uSoft;
    BEHIND
    void main() {
      vec3 ro = vCam, rd = normalize(vP - vCam); float L = vFire.x, burn = vFire.y, side = vFire.w, a = max(dot(rd.xy, rd.xy), 1e-7), b = dot(ro.xy, rd.xy), h = b * b - a * (dot(ro.xy, ro.xy) - 3.6); if (h <= 0.0) discard;
      h = sqrt(h); float iz = 1.0 / (abs(rd.z) < 1e-5 ? 1e-5 : rd.z), z0 = -ro.z * iz, z1 = (L - ro.z) * iz, t0 = max(max((-b - h) / a, min(z0, z1)), 0.0), t1 = min((-b + h) / a, max(z0, z1)), way = dot(vRow, rd);
      if (uSoft > 0.5) { vec2 uv = gl_FragCoord.xy * uRes; vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, texture(uDepth, uv).r * 2.0 - 1.0, 1.0); t1 = min(t1, -p.z / p.w / max(way, 1e-4)); }
      if (t1 <= t0) discard;
      float dt = (t1 - t0) / float(STEPS), jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5; vec3 sum = vec3(0.0);
      const float CELL = 2.5; vec3 core = mix(vec3(1.0, 0.62, 0.26), vec3(0.55, 0.86, 1.0), side), skin = mix(vec3(1.0, 0.20, 0.025), vec3(0.05, 0.26, 1.0), side), tail = mix(vec3(0.95, 0.13, 0.012), vec3(0.03, 0.13, 0.90), side);
      for (int i = 0; i < STEPS; i++) {
        vec3 p = ro + rd * (t0 + (float(i) + 0.5 + jit * 0.8) * dt); float z = p.z, u = z / L, r = length(p.xy), out_ = smoothstep(0.0, 0.7, z);
        vec3 n = texture(uNoise, vec3(p.xy * 0.24 + vSeed, z * 0.085 - uTime * 2.4 + vSeed * 7.0)).rgb; float wild = smoothstep(0.02, 0.75, u);
        float w = 0.84 * mix(1.0, 0.45, smoothstep(0.0, 1.0, u)) * (1.0 + 0.14 * burn * cos((z - 1.2) / CELL * 6.2831853) * exp(-z * 0.13)), q = r / w + (n.r - 0.5) * 1.4 * wild;
        float body = exp(-q * q * 1.7), hull = exp(-pow((q - 0.86) / 0.30, 2.0)), fade = pow(max(1.0 - u, 0.0), 1.55), heart = exp(-q * q * 4.2) * exp(-z * mix(0.9, 0.36, burn));
        float f = (z - 1.3) / CELL, k = fract(f) - 0.40, kk = k < 0.0 ? k * 2.9 : k * 1.75, rk = r / (0.80 * w * sqrt(max(1.0 - kk * kk, 0.0)) + 0.07), knot = exp(-rk * rk * 2.2) * smoothstep(1.0, 0.25, abs(kk)) * step(0.0, f) * exp(-z * 0.12) * fade;
        sum += (mix(skin, tail, smoothstep(0.30, 0.85, u + (n.g - 0.5) * 0.35)) * (hull * 0.62 + body * 0.40) * fade * out_ * (0.55 + 0.9 * n.b) + core * (heart * mix(0.9, 2.8, burn) + knot * mix(0.3, 4.6, burn))) * dt;
      }
      sum *= 0.42 * vFire.z * uGain * behind(t0 * way); if (max(sum.r, max(sum.g, sum.b)) < 0.002) discard; gl_FragColor = vec4(min(sum, vec3(40.0)), 0.0);
    }`;
  class CraftFire {
    constructor() {
      const gfx = SF.gfx, P = [], I = [], n = 10; for (const z of [0, 1]) { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; P.push(Math.cos(a), Math.sin(a), z); } P.push(0, 0, z); }
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, q = n + 1; I.push(i, j, q + j, i, q + j, q + i, n, j, i, q + n, q + i, q + j); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); this.at = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aFire', this.at);
      const q = gfx.quality && gfx.quality.models > 1 ? 24 : 10; this.gain = { value: 2.6 };
      this.mat = new THREE.ShaderMaterial({ uniforms: gfx.sharedUniforms(Object.assign({ uNoise: this.noise = { value: null }, uGain: this.gain, uDepth: gfx.fxDepth, uInvProj: gfx.fxInvProj, uRes: gfx.fxRes, uSoft: gfx.fxSoft }, SF.VOLUME || {})), vertexShader: VS, fragmentShader: FS.replace('BEHIND', () => SF.GLSL_BEHIND || 'float behind(float z) { return 1.0; }'), defines: { STEPS: q },
        side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
      const m = this.mesh = new THREE.InstancedMesh(g, this.mat, MAX); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.renderOrder = 3; m.count = 0; m.visible = false; m.name = 'craftfire'; this.n = 0; this._m = new THREE.Matrix4(); this._t = new THREE.Matrix4(); this._z = new THREE.Vector3();
    }
    // tex: SF.FX's pictures (the noise in three dimensions); dark 0..1: in the dark the eye opens, there the same fire would be a white star
    begin(tex, dark) { this.n = 0; if (tex) this.noise.value = tex.noise.value || tex.noise; this.gain.value = 3.0 - 2.1 * dark; const q = SF.gfx.quality && SF.gfx.quality.models > 1 ? 24 : 10; if (this.mat.defines.STEPS !== q) { this.mat.defines.STEPS = q; this.mat.needsUpdate = true; } }
    put(ship, x, y, z, r, length, burn, strength, side) {
      if (this.n >= MAX || !this.noise.value) return false; const i = this.n++, a = this.at.array; this._m.copy(ship).multiply(this._t.makeTranslation(x, y, z)); this._m.scale(this._z.set(r, r, r)); this.mesh.setMatrixAt(i, this._m); a[i * 4] = length; a[i * 4 + 1] = burn; a[i * 4 + 2] = strength; a[i * 4 + 3] = side; return true;
    }
    end() { const m = this.mesh; m.count = this.n; m.visible = this.n > 0; if (this.n) { m.instanceMatrix.needsUpdate = true; this.at.needsUpdate = true; } }
  }
  SF.CraftFire = CraftFire;
})(window.SF = window.SF || {});
