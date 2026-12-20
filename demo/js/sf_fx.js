// sf_fx.js — cosmetic effects (polish run): one depth-sorted particle system (fire that cools into lit smoke, sparks,
// embers, flashes, shock rings, spray, clouds), glowing beams and the beam-laser ribbon, tumbling rubble with burning
// trails, fires on wrecks, flash lights. All of it is invented look, never game logic: Math.random, not SF.rng, and
// nothing here writes simulation state (CONTRACTS C23).
// Started from antigravity/src/particles.js (pools, spawn recipes) and shaders.js (beams); rewritten. Particles live in
// SF.gfx.fxScene: their own full-resolution layer that reads the scene depth (soft edges where smoke meets ground), and
// they also show in the water's mirror. Colours are linear HDR, output is premultiplied (fire adds, smoke covers).
// Positions are scene units, re-wrapped next to the camera every frame (the world wraps every 256 cells).
(function (root) {
  'use strict';
  const SF = root.SF;
  const MAX = 3600, MAX_DEBRIS = 420, MAX_BEAMS = 900, MAX_LIGHTS = 12, RIBBON = 33;
  // particle types
  const T = { SMOKE: 0, SPARK: 1, GLOW: 2, STAR: 3, RING: 4, SPRAY: 5, CLOUD: 6 };

  const VS = /* glsl */`
    attribute vec2 aQuad; attribute vec4 aPos, aCol, aMisc, aVel;      // aPos.w size; aMisc: type, age 0..1, seed, heat
    varying vec2 vUv; varying vec4 vCol, vMisc, vLight; varying vec3 vN0, vN1, vN2; varying float vZ, vSoft;
    varying vec4 vFog;
    uniform sampler2D uLightTex; uniform vec3 uAmbUp, uAmbDn; uniform int uLightCount; uniform vec4 uLightsPosRad[12]; uniform vec4 uLightsColor[12];
    void main() {
      float type = aMisc.x, size = aPos.w; vec3 c = aPos.xyz;
      vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), Up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), F = cross(R, Up), wp;
      vUv = aQuad + 0.5; vCol = aCol; vMisc = aMisc;
      if (type > 0.5 && type < 1.5) {                                // spark: a streak along its velocity
        vec3 v = aVel.xyz, s = normalize(cross(v, c - cameraPosition) + 1e-5); float l = length(v);
        wp = c + s * aQuad.x * size - v * (aQuad.y + 0.5) * min(0.045, 3.0 / max(l, 0.1)) + normalize(v + 1e-5) * aQuad.y * size;
      } else if (type > 3.5 && type < 4.5 && aVel.w > 0.5) wp = c + vec3(aQuad.x, 0.0, aQuad.y) * size;      // ground ring
      else {
        float a = aMisc.z * 6.2831853 + aMisc.y * (fract(aMisc.z * 13.0) - 0.5) * 1.6, cs = cos(a), sn = sin(a); if (type > 2.5 && type < 3.5) { cs = cos(aMisc.z); sn = sin(aMisc.z); }
        vec2 q = vec2(cs * aQuad.x - sn * aQuad.y, sn * aQuad.x + cs * aQuad.y); wp = c + (R * q.x + Up * q.y) * size;
        vN0 = R * cs + Up * sn; vN1 = -R * sn + Up * cs; vN2 = F;
      }
      vec4 vp = viewMatrix * vec4(wp, 1.0); vZ = -vp.z; vSoft = type > 5.5 ? size * 0.35 : type < 0.5 || type > 4.5 ? size * 0.28 + 0.1 : 0.35;
      // light at the particle: sun through the terrain's shadow plane, sky, flashes
      vec2 uv = (vec2(-c.x, c.z) / 8.0 + 0.5) / 256.0; float s1 = textureLod(uLightTex, uv, 0.0).r;
      vLight = vec4(mix(uAmbDn, uAmbUp, 0.62), smoothstep(-4.0, 1.0, c.y + size * 0.2 - s1));
      for (int i = 0; i < 12; i++) { if (i >= uLightCount) break; vec3 d = uLightsPosRad[i].xyz - c; float r = uLightsPosRad[i].w, k = max(0.0, 1.0 - dot(d, d) / (r * r)); vLight.rgb += uLightsColor[i].rgb * uLightsColor[i].a * k * k * 0.5; }
      vec3 to = c - cameraPosition; float dist = length(to); vFog = uFogOn > 0.5 ? vec4(hazeColor(to / max(dist, 0.01)) * 0.86, hazeAmount(c, dist)) : vec4(0.0);
      gl_Position = projectionMatrix * vp;
    }`;
  const SOFT = /* glsl */`
    uniform sampler2D uDepth; uniform mat4 uInvProj; uniform vec2 uRes; uniform float uSoft;
    float softFade(float z, float d) {
      if (uSoft < 0.5) return 1.0;
      vec2 uv = gl_FragCoord.xy * uRes; vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, texture(uDepth, uv).r * 2.0 - 1.0, 1.0);
      return clamp((-p.z / p.w - z) / d, 0.0, 1.0);
    }`;
  const FS = /* glsl */`
    varying vec2 vUv; varying vec4 vCol, vMisc, vLight; varying vec3 vN0, vN1, vN2; varying float vZ, vSoft; varying vec4 vFog;
    uniform sampler2D uPuffs;
    ${SOFT}
    // black body, roughly: soot red -> orange -> yellow -> white
    vec3 fire(float t) { return vec3(1.0, 0.09, 0.006) * smoothstep(0.06, 0.34, t) * 2.2 + vec3(4.6, 1.35, 0.10) * smoothstep(0.26, 0.62, t) + vec3(9.0, 6.0, 1.9) * smoothstep(0.58, 1.02, t); }
    void main() {
      float type = vMisc.x, age = vMisc.y; vec2 d = vUv * 2.0 - 1.0; float r = length(d), a = 0.0; vec3 c = vec3(0.0);
      if (type < 0.5 || type > 4.5) {                                 // puffs from the atlas
        float k = floor(vMisc.z * 15.99); vec4 p = texture(uPuffs, (vec2(mod(k, 4.0), floor(k / 4.0)) + clamp(vUv, 0.01, 0.99)) * 0.25);
        vec2 n = p.xy * 2.0 - 1.0; vec3 N = normalize(vN0 * n.x + vN1 * n.y + vN2 * (0.35 + sqrt(max(0.0, 1.0 - dot(n, n)))));
        float er = type > 5.5 ? 0.10 : 0.06 + 0.92 * age * age; a = smoothstep(er * 0.70, er * 0.70 + 0.55, p.b * (0.50 + 0.85 * p.a)) * vCol.a;
        if (type > 5.5) { a = smoothstep(0.0, 1.0, p.b) * smoothstep(1.0, 0.25, r) * vCol.a; N = normalize(mix(N, vN2, 0.45)); if (uSoft < 0.5) a *= 0.42; }      // in the water's mirror a cloud is a faint smear, not a white blot (look 3)
        if (a < 0.004) discard;
        float nl = dot(N, uSun1Dir), wrap = type > 5.5 ? 0.45 : 0.25, dif = max(0.0, (nl + wrap) / (1.0 + wrap)) * vLight.w;
        float thru = pow(max(dot(-vN2, uSun1Dir), 0.0), 6.0) * (1.0 - smoothstep(0.0, 0.8, p.b)) * a * vLight.w;              // light through the thin rim
        c = vCol.rgb * (uSunCol * (dif * 0.62 + thru * 0.9) + uSun2Col * max(0.0, dot(N, uSun2Dir)) * 0.6 + vLight.rgb * (0.75 + 0.45 * N.y));
        if (type > 5.5) c = vCol.rgb * (vLight.rgb * 1.05 + uSunCol * (0.06 + 0.26 * dif + 0.55 * pow(max(dot(-vN2, uSun1Dir), 0.0), 4.0) * (1.0 - 0.6 * p.b)) * vLight.w);      // thin evening cloud: lit through, no hard shading
        float heat = vMisc.w; if (heat > 0.01 && type < 0.5) {
          float t = heat * (0.28 + 0.60 * p.b + 0.55 * p.a) * mix(0.55, 1.12, smoothstep(0.22, 0.62, p.a)) - (1.0 - heat) * 0.22; float g = smoothstep(0.05, 0.30, t);
          c = mix(c, fire(t), g); a = min(1.0, a * mix(1.0, 1.25, g));
        }
        c *= a;
      } else if (type < 1.5) {                                        // spark
        float x = abs(d.x); a = 0.0; c = vCol.rgb * vCol.a * exp(-x * x * 7.0) * smoothstep(-1.0, 0.85, d.y) * smoothstep(1.0, 0.9, d.y);
      } else if (type < 2.5) { float g = max(0.0, 1.0 - r); c = vCol.rgb * vCol.a * (g * g * g * 0.30 + exp(-r * r * 26.0) * 0.60 * g); }
      else if (type < 3.5) {                                          // muzzle / impact star
        float an = atan(d.y, d.x), ray = pow(abs(cos(an * 2.0)), 26.0) + 0.55 * pow(abs(cos(an * 3.0 + vMisc.z * 9.0)), 40.0); float g = max(0.0, 1.0 - r);
        c = vCol.rgb * vCol.a * (exp(-r * r * 26.0) * 2.2 + ray * g * g * g * 0.9 + g * g * g * 0.35); c += vCol.a * exp(-r * r * 60.0) * 5.0;
      } else {                                                        // shock ring
        float w = 0.10 + 0.10 * (1.0 - age), q = (r - 0.86) / w; a = exp(-q * q * 4.0) * smoothstep(1.0, 0.94, r) * vCol.a; c = vCol.rgb * a * (1.0 + vLight.w); a *= 0.25 * vMisc.w;
      }
      float s = softFade(vZ, vSoft); s *= smoothstep(0.05, 0.6 + vSoft * 1.3, vZ); c *= s; a *= s;                         // and no popping through the camera
      if (max(a, max(c.r, c.b)) < 0.002) discard;
      gl_FragColor = vec4(mix(c, vFog.rgb * a, vFog.a), a);
    }`;

  const BEAM_VS = /* glsl */`
    attribute vec4 aColor, aSeg; varying vec4 vColor, vSeg; varying float vZ;
    void main() { vColor = aColor; vSeg = aSeg; vec4 p = viewMatrix * vec4(position, 1.0); vZ = -p.z; gl_Position = projectionMatrix * p; }`;
  // aSeg: x = along (units of the half width, 0 = start), y = across -1..1, z = length in half widths, w = kind
  // (0 laser: white-hot core in a coloured glow, 1 vapour trail, 2 ribbon of the beam laser, 3 engine plume)
  const BEAM_FS = /* glsl */`
    varying vec4 vColor, vSeg; varying float vZ; uniform float uTime;
    ${SOFT}
    void main() {
      float s = softFade(vZ, 0.25), x = vSeg.x, over = max(0.0, max(-x, x - vSeg.z)), d = vSeg.w > 0.5 ? abs(vSeg.y) : length(vec2(over, vSeg.y)); if (d > 1.0) discard;
      vec3 c; float a = 0.0;
      if (vSeg.w > 0.5 && vSeg.w < 1.5) { if (over > 0.0) discard; a = (1.0 - d * d); a *= a * vColor.a * 0.5 * smoothstep(1.5, 9.0, vZ); c = vColor.rgb * a; }
      else if (vSeg.w > 2.5) {                                        // plume: white-violet, tapering, with shock diamonds
        float t = clamp(x / vSeg.z, 0.0, 1.0), y = abs(vSeg.y) / mix(0.80, 0.22, sqrt(t)), g = exp(-y * y * 2.2) * smoothstep(-0.7, 0.25, x), c0 = exp(-y * y * 9.0);
        float dia = 0.72 + 0.28 * cos(x * 5.2 - 0.6) * (1.0 - t), fl = 0.9 + 0.1 * sin(uTime * 71.0 + x * 2.0);
        c = (mix(vColor.rgb * 3.4, vColor.rgb * 0.9, t) * g * pow(1.0 - t, 1.3) + vec3(1.0, 0.86, 0.98) * c0 * pow(1.0 - t, 2.6) * 8.0) * dia * fl * vColor.a * smoothstep(1.0, 0.7, abs(vSeg.y));
      } else {
        float run = 0.88 + 0.12 * sin(x * 1.1 - uTime * 60.0), core = exp(-d * d * 70.0), hot = exp(-d * d * 17.0), glow = pow(1.0 - d, 2.6);
        c = (vec3(1.0, 0.90, 0.97) * core * 8.0 + mix(vColor.rgb, vec3(1.0), 0.10) * hot * 4.2 + vColor.rgb * glow * 0.95 * run) * vColor.a; a = core * 0.35 * vColor.a;
        if (vSeg.w < 0.5) { float nr = smoothstep(0.4, 7.0, vZ); c *= (0.55 + 0.45 * smoothstep(-1.0, vSeg.z * 0.7, x)) * nr; a *= nr; }      // brighter at the head, not in the pilot's eyes
      }
      gl_FragColor = vec4(c * s, a * s);
    }`;

  // invented laser colours per laser level 1..7 (linear)
  const LASER_RGB = [[1.0, 0.10, 0.75], [1.0, 0.10, 0.75], [0.10, 1.0, 0.30], [0.10, 1.0, 0.30], [0.12, 0.75, 1.0], [0.12, 0.75, 1.0], [1.0, 0.60, 0.08]];
  const rnd = Math.random, spread = (k) => (Math.random() - 0.5) * 2 * k;

  class FX {
    constructor(scene) {
      const gfx = SF.gfx, fxs = this.fxScene = gfx.fxScene; this.scene = scene; this.span = 256 * SF.CELL;
      const soft = { uDepth: gfx.fxDepth, uInvProj: gfx.fxInvProj, uRes: gfx.fxRes, uSoft: gfx.fxSoft };
      // ---- particles: struct of arrays, one instanced draw, sorted far to near
      const F = (n) => new Float32Array(MAX * n);
      this.live = new Uint8Array(MAX); this.p = F(3); this.v = F(3); this.age = F(1); this.life = F(1); this.s0 = F(1); this.s1 = F(1); this.col = F(4); this.type = F(1);
      this.grav = F(1); this.drag = F(1); this.seed = F(1); this.heat = F(1); this.cool = F(1); this.flat = new Uint8Array(MAX); this.cur = 0; this.count = 0;
      this.key = new Uint16Array(MAX); this.order = new Uint16Array(MAX); this.order2 = new Uint16Array(MAX);
      const g = this.geo = new THREE.InstancedBufferGeometry();
      g.setAttribute('aQuad', new THREE.Float32BufferAttribute([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5], 2));
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3));            // unused; three wants one
      const at = (name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
      this.aPos = at('aPos'); this.aCol = at('aCol'); this.aMisc = at('aMisc'); this.aVel = at('aVel'); g.instanceCount = 0;
      const pm = { transparent: true, depthWrite: false, depthTest: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
      this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial(Object.assign({ uniforms: gfx.sharedUniforms(Object.assign({ uPuffs: { value: gfx.tex.puffs } }, soft)),
        vertexShader: gfx.GLSL_SKY + VS, fragmentShader: 'uniform vec3 uSun1Dir, uSun2Dir, uSunCol, uSun2Col;\n' + FS }, pm)));
      this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; fxs.add(this.mesh);
      // ---- beams
      this.beams = []; for (let i = 0; i < MAX_BEAMS; i++) this.beams.push({ active: false, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, width: 1, r: 1, g: 0.3, b: 0.85, a: 1, age: 0, life: 0.1, kind: 0 });
      this.beamCursor = 0; const V = (MAX_BEAMS + RIBBON) * 6, bg = this.beamGeo = new THREE.BufferGeometry();
      this.bPos = new THREE.BufferAttribute(new Float32Array(V * 3), 3); this.bSeg = new THREE.BufferAttribute(new Float32Array(V * 4), 4); this.bCol = new THREE.BufferAttribute(new Float32Array(V * 4), 4);
      for (const a of [this.bPos, this.bSeg, this.bCol]) a.setUsage(THREE.DynamicDrawUsage);
      bg.setAttribute('position', this.bPos); bg.setAttribute('aSeg', this.bSeg); bg.setAttribute('aColor', this.bCol); bg.setDrawRange(0, 0);
      this.beamMesh = new THREE.Mesh(bg, new THREE.ShaderMaterial(Object.assign({ uniforms: Object.assign({ uTime: gfx.U.uTime }, soft), vertexShader: BEAM_VS, fragmentShader: BEAM_FS, side: THREE.DoubleSide }, pm)));
      this.beamMesh.frustumCulled = false; this.beamMesh.renderOrder = 7; fxs.add(this.beamMesh);
      this.ribbon = null;                                    // [{x, y, z}] points of the beam laser this frame
      // ---- rubble
      this.debris = []; for (let i = 0; i < MAX_DEBRIS; i++) this.debris.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0, scale: 1, sx: 1, sy: 1, sz: 1, hot: 0, trail: 0, age: 0, life: 3 });
      this.debrisCursor = 0;
      this.debrisMesh = new THREE.InstancedMesh(SF.buildingModels.DEBRIS_SHARD().toGeometry(1).opaque, gfx.modelMaterial({ damage: 0.42 }), MAX_DEBRIS);
      this.debrisMesh.count = 0; this.debrisMesh.frustumCulled = false; this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); gfx.castShadow(this.debrisMesh); scene.add(this.debrisMesh);
      this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
      // ---- flash lights -> SF.gfx shared uniforms; glows: one-frame lights set by the views (lasers, crystals, engines)
      this.lights = []; for (let i = 0; i < MAX_LIGHTS; i++) this.lights.push({ active: false, x: 0, y: 0, z: 0, radius: 60, r: 1, g: 0.6, b: 0.2, intensity: 0, age: 0, life: 0.3 });
      this.waves = []; this.glows = []; this.fires = new Map(); this.clouds = []; this.cx = 0; this.cy = 0; this.cz = 0; this.scaleCount = 1;
    }

    clear() {
      this.live.fill(0); this.count = 0; this.fires.clear(); this.clouds.length = 0; this.ribbon = null; this.glows.length = 0; this.waves.length = 0;
      for (const l of [this.debris, this.beams, this.lights]) for (const d of l) d.active = false;
    }
    dispose() { this.fxScene.remove(this.mesh); this.fxScene.remove(this.beamMesh); this.scene.remove(this.debrisMesh); for (const o of [this.mesh, this.beamMesh, this.debrisMesh]) { o.geometry.dispose(); o.material.dispose(); } }

    // ---- spawners -------------------------------------------------------------------------------------------
    // o: { v: [x,y,z], s0, s1, life, c: [r,g,b], a, type, grav, drag, heat, cool (seconds until cold), flat, seed }
    add(x, y, z, o) {
      const i = this.cur; this.cur = (this.cur + 1) % MAX; if (!this.live[i]) this.count++;
      this.live[i] = 1; const k = i * 3, q = i * 4, v = o.v, c = o.c;
      this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z; this.v[k] = v ? v[0] : 0; this.v[k + 1] = v ? v[1] : 0; this.v[k + 2] = v ? v[2] : 0;
      this.age[i] = 0; this.life[i] = o.life; this.s0[i] = o.s0; this.s1[i] = o.s1 === undefined ? o.s0 : o.s1;
      this.col[q] = c[0]; this.col[q + 1] = c[1]; this.col[q + 2] = c[2]; this.col[q + 3] = o.a === undefined ? 1 : o.a;
      this.type[i] = o.type || 0; this.grav[i] = o.grav || 0; this.drag[i] = o.drag || 0; this.heat[i] = o.heat || 0; this.cool[i] = o.cool || 1; this.seed[i] = o.seed === undefined ? rnd() : o.seed; this.flat[i] = o.flat ? 1 : 0;
    }
    spawnMuzzleFlash(x, y, z, vx, vy, vz, r, g, b, size = 4.2) {
      this.add(x, y, z, { v: [vx, vy, vz], s0: size * 1.25, s1: size * 0.5, life: 0.07, c: [r * 3, g * 3, b * 3], type: T.STAR });
      this.glow(x, y, z, 10 + size * 4, r, g, b, 1.2);
    }
    spawnFlashLight(x, y, z, radius, r, g, b, intensity, life) {
      let slot = this.lights[0];
      for (const l of this.lights) { if (!l.active) { slot = l; break; } if (l.age / l.life > slot.age / slot.life) slot = l; }
      Object.assign(slot, { active: true, x, y, z, radius, r, g, b, intensity, age: 0, life });
    }
    glow(x, y, z, radius, r, g, b, k) { if (this.glows.length < 24) this.glows.push([x, y, z, radius, r, g, b, k]); }
    spawnBeam(x0, y0, z0, x1, y1, z1, width, r, g, b, life = 0.085, alpha = 1.0, kind = 0) {
      const s = this.beams[this.beamCursor]; this.beamCursor = (this.beamCursor + 1) % MAX_BEAMS;
      s.active = true; s.x0 = x0; s.y0 = y0; s.z0 = z0; s.x1 = x1; s.y1 = y1; s.z1 = z1; s.width = width; s.r = r; s.g = g; s.b = b; s.a = alpha; s.age = 0; s.life = life; s.kind = kind;
    }
    sparks(x, y, z, n, speed, size, c, life, up = 0.7) {
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.283, e = rnd() * 1.1 * up + 0.12, s = speed * (0.35 + rnd()), ce = Math.cos(e);
        this.add(x, y, z, { v: [Math.cos(a) * s * ce, Math.sin(e) * s * 1.15, Math.sin(a) * s * ce], s0: size * (0.5 + rnd()), s1: size * 0.25, life: life * (0.4 + rnd() * 0.9), c, type: T.SPARK, grav: speed * 0.85, drag: 0.7 });
      }
    }
    spawnDebrisBurst(x, y, z, count, forceScale = 1.0, hotGlow = 0.5) {
      for (let i = 0; i < count; i++) {
        const d = this.debris[this.debrisCursor]; this.debrisCursor = (this.debrisCursor + 1) % MAX_DEBRIS;
        const a = rnd() * 6.283, s = (10 + rnd() * 40) * forceScale, big = Math.pow(rnd(), 3.2);
        d.active = true; d.x = x + spread(3 * forceScale); d.y = y + 1 + rnd() * 5 * forceScale; d.z = z + spread(3 * forceScale);
        d.vx = Math.cos(a) * s; d.vy = (16 + rnd() * 42) * forceScale; d.vz = Math.sin(a) * s; d.rx = rnd() * 6; d.ry = rnd() * 6; d.rz = rnd() * 6; d.vrx = spread(7); d.vry = spread(7); d.vrz = spread(7);
        d.scale = (0.20 + big * 1.5) * Math.min(1.3, forceScale); d.sx = 0.6 + rnd() * 1.1; d.sy = 0.5 + rnd() * 0.8; d.sz = 0.6 + rnd() * 1.1;
        d.hot = hotGlow; d.trail = rnd() < 0.34 ? 1 : 0; d.age = 0; d.life = 2.6 + rnd() * 2.4;
      }
    }
    // fireball -> boiling smoke column, sparks, burning rubble, ground ring, light
    spawnExplosion(x, y, z, scale = 1.0, withDebris = true) {
      const s = scale, far = Math.hypot(this.near(x - this.cx), this.near(z - this.cz)), q = far > 700 ? 0.4 : far > 320 ? 0.7 : 1, n = Math.min(1.8, 0.5 + s * 0.6) * q;
      const close = Math.min(1, Math.max(0.18, Math.hypot(far, y - this.cy) / (90 * s + 1)));                                    // a burst in the pilot's face must not white out the frame
      if (s > 0.28) this.waves.push({ x, y: y + 4 * s, z, t: 0, life: 0.55, size: 64 * s, k: 0.020 });
      this.add(x, y + 2 * s, z, { s0: 34 * s, s1: 12 * s, life: 0.13, c: [7 * close, 4.6 * close, 2.4 * close], type: T.STAR });
      this.add(x, y + 3 * s, z, { s0: 62 * s, s1: 30 * s, life: 0.42, c: [2.6 * close, 0.95 * close, 0.22 * close], type: T.GLOW });
      if (y < 40) this.add(x, Math.max(y * 0.25, 0.6), z, { s0: 6 * s, s1: 92 * s, life: 0.75, c: [0.85, 0.62, 0.45], a: 0.55, type: T.RING, flat: 1, heat: 1 });
      this.spawnFlashLight(x, y + 5 * s, z, 130 * Math.min(1.7, 0.4 + s), 1.0, 0.46, 0.13, 5.5 * close * Math.min(1.6, 0.4 + s), 0.75);
      for (let i = 0, m = Math.round(17 * n); i < m; i++) {            // the fireball itself
        const a = rnd() * 6.283, e = rnd() * 1.45, sp = (16 + rnd() * 30) * s, c = Math.cos(e);
        this.add(x + spread(2.6 * s), y + 1.5 * s + rnd() * 3 * s, z + spread(2.6 * s), { v: [Math.cos(a) * sp * c, Math.sin(e) * sp + 5 * s, Math.sin(a) * sp * c], s0: 6 * s, s1: (17 + rnd() * 13) * s, life: 1.0 + rnd() * 1.1, c: [0.055, 0.045, 0.042], a: 0.92, grav: -6 * s, drag: 3.1, heat: 1.0 + rnd() * 0.2, cool: 0.42 + rnd() * 0.55 });
      }
      for (let i = 0, m = Math.round(9 * n); i < m; i++) this.add(x + spread(5 * s), y + (3 + rnd() * 8) * s, z + spread(5 * s), { v: [spread(5) * s, (9 + rnd() * 13) * s, spread(5) * s], s0: 9 * s, s1: (30 + rnd() * 18) * s, life: 2.6 + rnd() * 2.2, c: [0.065, 0.056, 0.054], a: 0.80, grav: -2.2, drag: 0.8, heat: 0.75, cool: 0.5 });
      for (let i = 0, m = Math.round(5 * n); i < m; i++) { const a = rnd() * 6.283, sp = (26 + rnd() * 20) * s; this.add(x, y + 0.8 * s, z, { v: [Math.cos(a) * sp, 1.5, Math.sin(a) * sp], s0: 7 * s, s1: 26 * s, life: 1.5 + rnd(), c: [0.25, 0.19, 0.145], a: 0.42, drag: 2.2, grav: -0.8 }); }
      this.sparks(x, y + 2 * s, z, Math.round(30 * n), 62 * s, 0.75 * Math.min(1.4, 0.45 + s * 0.6), [9, 3.6, 0.8], 1.1, 1.2);
      if (withDebris) this.spawnDebrisBurst(x, y, z, Math.round(15 * Math.min(1.5, 0.4 + s * 0.6) * q), Math.min(1.5, 0.35 + s * 0.7), 1);
    }
    // k: size scale (the fighter is tiny, so most callers pass 0.2 .. 1)
    spawnImpactSparks(x, y, z, r = 1.0, g = 0.55, b = 0.2, count = 9, withLavaChunks = false, k = 1) {
      this.spawnFlashLight(x, y + 1.5 * k, z, 50 * k, r, g * 0.8, b * 0.7, 2.6, 0.16);
      this.add(x, y + 0.6 * k, z, { s0: 9 * k, s1: 3 * k, life: 0.10, c: [r * 4, g * 4, b * 4], type: T.STAR });
      this.add(x, y + 0.6 * k, z, { s0: 7 * k, s1: 14 * k, life: 0.22, c: [r * 1.2, g * 0.9, b * 0.8], type: T.GLOW });
      this.sparks(x, y + 0.4 * k, z, count + 5, 34 * k, 0.42 * k + 0.05, [r * 7, g * 5.5, b * 4], 0.5, 1.0);
      for (let i = 0; i < 2; i++) this.add(x + spread(k), y + 0.6 * k, z + spread(k), { v: [spread(5 * k), (7 + rnd() * 9) * k, spread(5 * k)], s0: 2.5 * k, s1: 10 * k, life: 0.7 + rnd() * 0.6, c: [0.17, 0.125, 0.095], a: 0.55, drag: 2, grav: -1, heat: withLavaChunks ? 0.8 : 0.35, cool: 0.2 });
      if (withLavaChunks) { this.spawnDebrisBurst(x, y, z, 2, 0.42 * k + 0.1, 1); this.sparks(x, y, z, 5, 22 * k, 0.9 * k, [6, 1.2, 0.08], 1.0, 1.3); }
    }
    spawnWaterSplash(x, y, z, scale = 1.0) {
      const k = scale;
      this.add(x, SF.WATER_Y + 0.08, z, { s0: 2 * k, s1: 26 * k, life: 0.9, c: [0.55, 0.60, 0.66], a: 0.5, type: T.RING, flat: 1, heat: 1 });
      for (let i = 0, n = Math.round(10 * Math.max(0.6, k)); i < n; i++) { const a = rnd() * 6.283, s = (2 + rnd() * 9) * k; this.add(x, y + 0.3, z, { v: [Math.cos(a) * s, (16 + rnd() * 22) * k, Math.sin(a) * s], s0: 1.8 * k, s1: (6 + rnd() * 6) * k, life: 0.55 + rnd() * 0.5, c: [0.50, 0.56, 0.62], a: 0.55, type: T.SPRAY, grav: 40 * k, drag: 0.8 }); }
      this.sparks(x, y + 0.2, z, 8, 26 * k, 0.35 * k, [0.8, 1.0, 1.2], 0.5, 1.3);
    }
    // the original's add_smoke: kind 'damage' = dark puff, 'explosion' = small fireball. k: size scale.
    spawnSmoke(x, y, z, kind, k = 1) {
      if (kind === 'explosion') this.add(x, y, z, { v: [spread(1.5 * k), 4 * k, spread(1.5 * k)], s0: 2.2 * k, s1: 8 * k, life: 0.9, c: [0.075, 0.065, 0.06], a: 0.75, grav: -3, drag: 1, heat: 1.0, cool: 0.32 });
      else this.add(x, y, z, { v: [spread(1.4 * k), 4.5 * k, spread(1.4 * k)], s0: 1.8 * k, s1: 10 * k, life: 1.6 + rnd() * 0.8, c: [0.055, 0.05, 0.05], a: 0.62, grav: -1.5, drag: 0.5, heat: 0.25, cool: 0.2 });
    }
    // missile exhaust: a hot puff that leaves a pale trail
    spawnTrail(x, y, z, k = 1) { this.add(x, y, z, { v: [spread(0.6), 0.4, spread(0.6)], s0: 0.55 * k, s1: 3.4 * k, life: 1.3 + rnd() * 0.5, c: [0.34, 0.31, 0.32], a: 0.5, drag: 1, heat: 0.9, cool: 0.09 }); }
    // crystal picked up: a coloured burst that rises
    spawnPickup(x, y, z, c) {
      this.add(x, y, z, { s0: 10, s1: 3, life: 0.22, c: c.map((v) => v * 5 + 0.6), type: T.STAR }); this.add(x, y, z, { s0: 4, s1: 16, life: 0.5, c: c.map((v) => v * 2.2), type: T.GLOW });
      this.add(x, y, z, { s0: 1, s1: 15, life: 0.45, c: c.map((v) => v * 1.6 + 0.2), type: T.RING, a: 0.9 }); this.sparks(x, y, z, 26, 17, 0.28, c.map((v) => v * 8 + 0.8), 0.9, 1.4);
      this.spawnFlashLight(x, y + 1, z, 34, c[0] + 0.1, c[1] + 0.1, c[2] + 0.1, 3, 0.35);
    }
    // expanding blast of the mega bomb
    spawnShockwave(x, y, z, s) {
      this.waves.push({ x, y: y + 8 * s, z, t: 0, life: 1.1, size: 210 * s, k: 0.045 });
      this.add(x, y + 1, z, { s0: 8 * s, s1: 210 * s, life: 1.15, c: [2.4, 1.15, 0.5], a: 0.9, type: T.RING, flat: 1, heat: 1 }); this.add(x, y + 6 * s, z, { s0: 10 * s, s1: 150 * s, life: 0.7, c: [0.9, 0.55, 0.42], a: 0.28, type: T.RING });
      this.add(x, y + 8 * s, z, { s0: 170 * s, s1: 90 * s, life: 0.5, c: [5, 2.8, 1.2], type: T.GLOW }); this.spawnFlashLight(x, y + 16 * s, z, 320 * s, 1.0, 0.6, 0.28, 9, 1.1);
    }
    // a laser shot from muzzle (x0..) to hit point (x1..) for the X test key
    laser(x0, y0, z0, x1, y1, z1, level = 1, k = 1) {
      const c = LASER_RGB[Math.max(0, Math.min(6, level - 1))]; this.spawnBeam(x0, y0, z0, x1, y1, z1, 1.3, c[0], c[1], c[2], 0.09, 1.0); this.spawnMuzzleFlash(x0, y0, z0, 0, 0, 0, c[0], c[1], c[2], 4.6 * k); return c;
    }

    // ---- standing fires: key -> { x, y, z, size (footprint radius), fire 0..1, smoke 0..1, ttl seconds (Infinity = until removed) }
    setFire(key, f) { if (f) this.fires.set(key, Object.assign(this.fires.get(key) || { t: rnd() * 0.2 }, f)); else this.fires.delete(key); }
    _fires(dt) {
      for (const [key, f] of this.fires) {
        f.ttl -= dt; if (f.ttl <= 0) { this.fires.delete(key); continue; }
        const dx = this.near(f.x - this.cx), dz = this.near(f.z - this.cz), d = Math.hypot(dx, dz); if (d > 900) continue;
        const fade = Math.min(1, f.ttl / 8), fire = f.fire * fade, s = f.size; f.t -= dt * (d > 350 ? 0.5 : 1); if (f.t > 0) continue; f.t = 0.085 + rnd() * 0.06;
        if (fire > 0.05) {
          this.add(f.x + spread(s * 0.5), f.y + rnd() * s * 0.2, f.z + spread(s * 0.5), { v: [spread(1.2), (3.4 + rnd() * 4) * (0.6 + s * 0.06), spread(1.2)], s0: s * (0.30 + rnd() * 0.25), s1: s * (0.55 + rnd() * 0.3), life: 0.75 + rnd() * 0.5, c: [0.05, 0.042, 0.04], a: 0.85, grav: -5, drag: 0.6, heat: 0.95 * (0.6 + 0.4 * fire), cool: 0.75 });
          if (rnd() < 0.25) this.sparks(f.x + spread(s * 0.4), f.y + s * 0.3, f.z + spread(s * 0.4), 1, 9 + s, 0.16, [7, 2.4, 0.4], 1.4, 2.0);
          if (d < 260) this.glow(f.x, f.y + s * 0.5, f.z, 20 + s * 5, 1.0, 0.36, 0.07, 1.5 * fire * (0.75 + 0.25 * Math.sin(f.ttl * 23 + f.x)));
        }
        if (rnd() < 0.62 * f.smoke * fade + 0.05) this.add(f.x + spread(s * 0.35), f.y + s * 0.45, f.z + spread(s * 0.35), { v: [1.4 + spread(1.2), 8 + rnd() * 4 + s * 0.25, 0.8 + spread(1.2)], s0: s * 0.55, s1: s * (2.2 + rnd() * 1.2), life: 4.6 + rnd() * 2.2, c: [0.045, 0.040, 0.041], a: 0.62 * (0.5 + 0.5 * f.smoke), grav: -0.4, drag: 0.28 });
      }
    }
    near(d) { const h = this.span / 2; return ((((d + h) % this.span) + this.span) % this.span) - h; }

    // ---- per render frame (dt seconds). groundY(x, z): scene ground height for debris bounces ----
    update(dt, groundY) {
      this._fires(dt);
      const p = this.p, v = this.v;
      for (let i = 0; i < MAX; i++) {
        if (!this.live[i]) continue;
        if ((this.age[i] += dt) >= this.life[i]) { this.live[i] = 0; this.count--; continue; }
        const k = i * 3, f = Math.exp(-this.drag[i] * dt); v[k] *= f; v[k + 1] = (v[k + 1] - this.grav[i] * dt) * f; v[k + 2] *= f;
        p[k] += v[k] * dt; p[k + 1] += v[k + 1] * dt; p[k + 2] += v[k + 2] * dt;
      }
      for (const d of this.debris) {
        if (!d.active) continue;
        d.age += dt; if (d.age >= d.life) { d.active = false; continue; }
        d.vy -= 44.0 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.vrx * dt; d.ry += d.vry * dt; d.rz += d.vrz * dt;
        const g = groundY(d.x, d.z), gy = Math.max(g, SF.WATER_Y - 2) + d.scale * 0.4;
        if (d.y < gy) {
          if (g < SF.WATER_Y) { this.spawnWaterSplash(d.x, SF.WATER_Y, d.z, 0.12 + d.scale * 0.14); d.active = false; continue; }
          if (d.vy < -14) this.add(d.x, gy, d.z, { v: [0, 2, 0], s0: d.scale * 1.5, s1: d.scale * 6, life: 0.8, c: [0.22, 0.17, 0.13], a: 0.35, drag: 1 });
          d.y = gy; d.vy = Math.abs(d.vy) * 0.34; d.vx *= 0.6; d.vz *= 0.6; d.vrx *= 0.5; d.vry *= 0.5; d.vrz *= 0.5;
        }
        if (d.trail && d.age < 1.5 && rnd() < dt * 34) this.add(d.x, d.y, d.z, { v: [spread(1), 2, spread(1)], s0: d.scale * 1.3 + 0.2, s1: d.scale * 4.2 + 0.8, life: 0.75 + rnd() * 0.5, c: [0.06, 0.052, 0.05], a: 0.6, grav: -2, drag: 1, heat: 1 - d.age * 0.45, cool: 0.30 });
      }
      for (let i = this.waves.length - 1; i >= 0; i--) if ((this.waves[i].t += dt) > this.waves[i].life) this.waves.splice(i, 1);
      for (const b of this.beams) if (b.active && (b.age += dt) >= b.life) b.active = false;
      for (const l of this.lights) if (l.active && (l.age += dt) >= l.life) l.active = false;
    }

    // ---- fill GPU buffers, positions wrapped next to the camera (cx, cz scene) ----
    prepare(cx, cy, cz) {
      this.cx = cx; this.cy = cy; this.cz = cz;
      const span = this.span, half = span / 2, wx = (x) => cx + ((((x - cx + half) % span) + span) % span) - half, wz = (z) => cz + ((((z - cz + half) % span) + span) % span) - half;
      // sort keys: log distance in 1024 steps, far first (counting sort)
      const n0 = this._bin || (this._bin = new Uint32Array(1025)); n0.fill(0); const K = this.key, O = this.order, P = this.p; let n = 0;
      const key = (x, y, z) => { const d = Math.sqrt(x * x + y * y + z * z); return 1023 - Math.min(1023, Math.max(0, Math.log2(d + 1) * 92) | 0); };
      for (let i = 0; i < MAX; i++) { if (!this.live[i]) continue; const k = i * 3, q = key(wx(P[k]) - cx, P[k + 1] - cy, wz(P[k + 2]) - cz); K[i] = q; n0[q + 1]++; O[n++] = i; }
      for (let i = 0; i < 1024; i++) n0[i + 1] += n0[i];
      const S = this.order2; for (let i = 0; i < n; i++) S[n0[K[O[i]]]++] = O[i];
      const A = this.aPos.array, C = this.aCol.array, M = this.aMisc.array, V = this.aVel.array; let w = 0;
      // clouds first (far behind everything that burns): soft puffs, nearest wrap copy, gone before the copy would switch
      for (const c of this.clouds) {
        const x = wx(c.x), z = wz(c.z), d = Math.hypot(x - cx, z - cz), a = 1 - Math.min(1, Math.max(0, (d - 720) / 260)); if (a <= 0) continue;
        for (const q of c.puffs) { if (w >= MAX) break; const o = w * 4; w++; A[o] = x + q[0]; A[o + 1] = c.y + q[1]; A[o + 2] = z + q[2]; A[o + 3] = q[3]; C[o] = 0.80; C[o + 1] = 0.70; C[o + 2] = 0.78; C[o + 3] = a * 0.25; M[o] = T.CLOUD; M[o + 1] = 0; M[o + 2] = q[4]; M[o + 3] = 0; V[o] = V[o + 1] = V[o + 2] = V[o + 3] = 0; }
      }
      for (let j = 0; j < n && w < MAX; j++) {
        const i = S[j], k = i * 3, q = i * 4, o = w * 4, t = this.age[i] / this.life[i], ty = this.type[i]; w++;
        const e = ty === T.SMOKE || ty === T.SPRAY || ty === T.RING ? 1 - (1 - t) * (1 - t) : t;                      // smoke grows fast, then slowly
        A[o] = wx(P[k]); A[o + 1] = P[k + 1]; A[o + 2] = wz(P[k + 2]); A[o + 3] = this.s0[i] + (this.s1[i] - this.s0[i]) * e;
        C[o] = this.col[q]; C[o + 1] = this.col[q + 1]; C[o + 2] = this.col[q + 2]; C[o + 3] = this.col[q + 3] * (ty === T.SMOKE ? Math.min(1, t * 12 + 0.35) * (1 - t * t * t) : 1 - t * t);
        M[o] = ty; M[o + 1] = t; M[o + 2] = this.seed[i]; M[o + 3] = ty === T.SMOKE ? this.heat[i] * Math.max(0, 1 - this.age[i] / this.cool[i]) : this.heat[i];
        V[o] = this.v[k]; V[o + 1] = this.v[k + 1]; V[o + 2] = this.v[k + 2]; V[o + 3] = this.flat[i];
      }
      this.geo.instanceCount = w; for (const a of [this.aPos, this.aCol, this.aMisc, this.aVel]) { a.updateRange.count = w * 4; a.needsUpdate = w > 0; }
      this.drawn = w;
      // beams: camera-facing capsules, then the beam laser as one mitred ribbon
      const bp = this.bPos.array, bs = this.bSeg.array, bc = this.bCol.array; let v = 0;
      const push = (x, y, z, a0, a1, len, kind, b, a) => { bp[v * 3] = x; bp[v * 3 + 1] = y; bp[v * 3 + 2] = z; const q = v * 4; bs[q] = a0; bs[q + 1] = a1; bs[q + 2] = len; bs[q + 3] = kind; bc[q] = b.r; bc[q + 1] = b.g; bc[q + 2] = b.b; bc[q + 3] = a; v++; };
      for (const b of this.beams) {
        if (!b.active) continue;
        const x0 = wx(b.x0), z0 = wz(b.z0), x1 = x0 + (b.x1 - b.x0), z1 = z0 + (b.z1 - b.z0), y0 = b.y0, y1 = b.y1; let dx = x1 - x0, dy = y1 - y0, dz = z1 - z0; const L = Math.hypot(dx, dy, dz) || 1e-4; dx /= L; dy /= L; dz /= L;
        const mx = (x0 + x1) * 0.5 - cx, my = (y0 + y1) * 0.5 - cy, mz = (z0 + z1) * 0.5 - cz, dist = Math.hypot(mx, my, mz); let sx = dy * mz - dz * my, sy = dz * mx - dx * mz, sz = dx * my - dy * mx;
        const hw = Math.max(b.width * 0.5, dist * 0.0016) , il = hw / (Math.hypot(sx, sy, sz) || 1); sx *= il; sy *= il; sz *= il;                        // never thinner than a couple of pixels
        const a = b.a * (1 - b.age / b.life), l = L / hw, ex = dx * hw, ey = dy * hw, ez = dz * hw;
        const ax = x0 - ex, ay = y0 - ey, az = z0 - ez, gx = x1 + ex, gy = y1 + ey, gz = z1 + ez, k = b.kind;
        push(ax - sx, ay - sy, az - sz, -1, -1, l, k, b, a); push(gx - sx, gy - sy, gz - sz, l + 1, -1, l, k, b, a); push(gx + sx, gy + sy, gz + sz, l + 1, 1, l, k, b, a);
        push(ax - sx, ay - sy, az - sz, -1, -1, l, k, b, a); push(gx + sx, gy + sy, gz + sz, l + 1, 1, l, k, b, a); push(ax + sx, ay + sy, az + sz, -1, 1, l, k, b, a);
      }
      const R = this.ribbon;
      if (R && R.length > 1) {
        const c = { r: 0.30, g: 0.22, b: 1.0 }, N = R.length, side = [], hw = 0.5; let run = 0;
        for (let i = 0; i < N; i++) {
          const a = R[Math.max(0, i - 1)], b = R[Math.min(N - 1, i + 1)], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, mx = R[i].x - cx, my = R[i].y - cy, mz = R[i].z - cz;
          const x = dy * mz - dz * my, y = dz * mx - dx * mz, z = dx * my - dy * mx, l = hw * Math.min(1, 0.4 + i * 0.12) / (Math.hypot(x, y, z) || 1); side.push([x * l, y * l, z * l]);
        }
        for (let i = 0; i + 1 < N; i++) {
          const a = R[i], b = R[i + 1], s = side[i], t = side[i + 1], l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / hw, u0 = run, u1 = run += l, al = 1 - 0.55 * i / N;
          push(a.x - s[0], a.y - s[1], a.z - s[2], u0, -1, 1e4, 2, c, al); push(b.x - t[0], b.y - t[1], b.z - t[2], u1, -1, 1e4, 2, c, al); push(b.x + t[0], b.y + t[1], b.z + t[2], u1, 1, 1e4, 2, c, al);
          push(a.x - s[0], a.y - s[1], a.z - s[2], u0, -1, 1e4, 2, c, al); push(b.x + t[0], b.y + t[1], b.z + t[2], u1, 1, 1e4, 2, c, al); push(a.x + s[0], a.y + s[1], a.z + s[2], u0, 1, 1e4, 2, c, al);
        }
      }
      this.beamGeo.setDrawRange(0, v);
      for (const a of [this.bPos, this.bSeg, this.bCol]) { a.updateRange.count = v * a.itemSize; a.needsUpdate = v > 0; }
      // rubble
      let nd = 0;
      for (const d of this.debris) {
        if (!d.active) continue;
        const s = d.scale * (d.age > d.life - 0.5 ? Math.max(0.01, (d.life - d.age) * 2.0) : 1.0);
        this._q.setFromEuler(this._e.set(d.rx, d.ry, d.rz)); this._m.compose(this._p.set(wx(d.x), d.y, wz(d.z)), this._q, this._s.set(s * d.sx, s * d.sy, s * d.sz)); this.debrisMesh.setMatrixAt(nd++, this._m);
      }
      this.debrisMesh.count = nd; this.debrisMesh.instanceMatrix.needsUpdate = nd > 0;
      // lights: flashes first, then the strongest one-frame glows near the camera
      const U = SF.gfx.U, LP = U.uLightsPosRad.value, LC = U.uLightsColor.value; let lc = 0;
      const put = (x, y, z, rad, r, g, b, k) => { LP[lc * 4] = wx(x); LP[lc * 4 + 1] = y; LP[lc * 4 + 2] = wz(z); LP[lc * 4 + 3] = rad; LC[lc * 4] = r; LC[lc * 4 + 1] = g; LC[lc * 4 + 2] = b; LC[lc * 4 + 3] = k; lc++; };
      for (const l of this.lights) if (l.active && lc < MAX_LIGHTS) { const f = 1 - l.age / l.life; put(l.x, l.y, l.z, l.radius, l.r, l.g, l.b, l.intensity * f * f); }
      if (this.glows.length) { const s = (g) => g[7] * g[3] / (30 + Math.hypot(wx(g[0]) - cx, g[1] - cy, wz(g[2]) - cz)); this.glows.sort((a, b) => s(b) - s(a)); for (const g of this.glows) { if (lc >= MAX_LIGHTS) break; put(g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7]); } this.glows.length = 0; }
      U.uLightCount.value = lc;
    }
    // the map's cloud objects (OBJECT_CLOUD): soft puffs instead of meshes. list: [{ x, y, z }] scene positions
    setClouds(list) {
      this.clouds = list.map((c) => {
        const puffs = [], n = 12 + (rnd() * 6 | 0), l = 16 + rnd() * 16;
        for (let i = 0; i < n; i++) { const t = (i / (n - 1)) * 2 - 1, r = (1 - t * t * 0.62) * (9 + rnd() * 5); puffs.push([t * l + spread(3), r * 0.16 + spread(1.0), spread(6), r * 2.3, rnd()]); }
        return { x: c.x, y: c.y, z: c.z, puffs };
      });
    }
    stats() {
      let m = 0, d = 0; for (const x of this.beams) m += x.active ? 1 : 0; for (const x of this.debris) d += x.active ? 1 : 0;
      return { billboards: this.count, beams: m, debris: d, lights: SF.gfx.U.uLightCount.value, fires: this.fires.size };
    }
  }
  SF.FX = FX;
})(window);
