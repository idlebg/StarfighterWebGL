// sf_beams.js — everything long and thin that glows or drifts: laser bolts (one look per level), engine flames with shock diamonds, trails
// of smoke and vapour that hang in the air and dissolve, the braided plasma of the beam laser. Bolts and flames are camera-facing cards
// built on the graphics card, one instanced draw; trails are ribbons through the points a thing has flown through. Both live in
// SF.gfx.fxScene. Look only (CONTRACTS C23): nothing here knows the simulation, Math.random only.
// Shaders started from antigravity/src/shaders.js (beams); rewritten in the run "everything finer, then space". invented look.
(function (root) {
  'use strict';
  const SF = root.SF, MAX = 900, MAX_QUADS = 6000, rnd = Math.random;
  // how near the scene lies behind a fragment of the effects' layer (it has no depth buffer of its own): 0 = touches, 1 = d or more away
  const SOFT = SF.GLSL_SOFT = /* glsl */`
    uniform sampler2D uDepth; uniform mat4 uInvProj; uniform vec2 uRes; uniform float uSoft;
    float softFade(float z, float d) {
      if (uSoft < 0.5) return 1.0;
      vec2 uv = gl_FragCoord.xy * uRes; vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, texture(uDepth, uv).r * 2.0 - 1.0, 1.0);
      return clamp((-p.z / p.w - z) / d, 0.0, 1.0);
    }`;
  // kinds of beams: 0 laser bolt, 1 a stretch of vapour, 2 plain ray, 3 engine flame
  const BEAM_VS = /* glsl */`
    attribute vec2 aQuad; attribute vec4 aA, aB, aColor, aPar;      // start + width, end + kind, colour + strength, four numbers of the look
    flat varying vec4 vColor, vPar, vFog; flat varying float vKind, vLen, vEnd; varying vec3 vSeg; varying float vZ; uniform vec2 uRes;
    void main() {
      vec3 a = aA.xyz, d = aB.xyz - a; float L = max(length(d), 1e-3); d /= L; vec3 p = mix(a, aB.xyz, aQuad.x), to = p - cameraPosition; float px = 2.0 * length(to) / projectionMatrix[1][1] * uRes.y, hw = max(aA.w * 0.5, px * (aB.w < 0.5 ? 3.2 : 1.6));      // a bolt stays a few pixels wide at any distance
      vec3 s = normalize(cross(d, to) + 1e-6), m = mix(a, aB.xyz, 0.5) - cameraPosition; float dist = length(m); vEnd = length(cross(d, m / max(dist, 1e-3)));      // 0 = seen along its axis
      p += d * (aQuad.x * 2.0 - 1.0) * hw + s * aQuad.y * hw; vSeg = vec3((aQuad.x * L + (aQuad.x * 2.0 - 1.0) * hw) / hw, aQuad.y, hw); vLen = L; vKind = aB.w; vColor = aColor; vPar = aPar;
      vFog = uFogOn > 0.5 ? vec4(hazeColor(m / max(dist, 0.01)) * 0.86, hazeAmount(m + cameraPosition, dist)) : vec4(0.0);
      vec4 v = viewMatrix * vec4(p, 1.0); vZ = -v.z; gl_Position = projectionMatrix * v;
    }`;
  const BEAM_FS = /* glsl */`
    flat varying vec4 vColor, vPar, vFog; flat varying float vKind, vLen, vEnd; varying vec3 vSeg; varying float vZ; uniform float uTime;
    ${SOFT}
    void main() {
      float x = vSeg.x, y = vSeg.y, len = vLen / vSeg.z, over = max(0.0, max(-x, x - len)), d = length(vec2(over, y)); if (d > 1.0) discard; float t = clamp(x / len, 0.0, 1.0), a = 0.0; vec3 c;
      if (vKind < 0.5) {                                              // bolt. vPar: pulses along it, twist of the strands, head, glow
        float side = 0.25 + 0.75 * smoothstep(0.02, 0.22, vEnd), nose = clamp((t - 0.62) / 0.38, 0.0, 1.0), w = mix(0.30, 1.0, smoothstep(0.0, 0.62, t)) * sqrt(max(0.02, 1.0 - nose * nose * 0.98)), q = y / w, o2 = over * over * 9.0, run = 1.0; if (vPar.x > 0.5) run = 0.36 + 0.64 * pow(0.5 + 0.5 * cos((t * vPar.x + 0.5 * vPar.x) * 6.2831853), 0.8);
        float body = smoothstep(0.0, 0.50, t) * run, core = exp(-q * q * 230.0 - o2 * 20.0), hot = exp(-q * q * 40.0 - o2 * 5.0), glow = pow(max(0.0, 1.0 - d), 3.0), head = exp(-(pow((t - 0.84) * len * 0.30, 2.0) + y * y * 26.0)) * vPar.z;
        if (vPar.y > 0.01) { float s = sin(x * vPar.y - uTime * 46.0) * 0.46 * w, k = 0.5 + 0.5 * cos(x * vPar.y - uTime * 46.0); hot = hot * 0.7 + (exp(-pow(y - s, 2.0) * 190.0) * (0.35 + 0.65 * k) + exp(-pow(y + s, 2.0) * 190.0) * (1.0 - 0.65 * k)) * 0.9; }
        c = ((mix(vColor.rgb, vec3(1.0), 0.55) * core * 4.2 + vColor.rgb * hot * 2.5) * body + vColor.rgb * glow * vPar.w * side * (0.25 + 0.75 * body) + mix(vColor.rgb, vec3(1.0), 0.30) * head * 1.7) * vColor.a; a = core * body * 0.35 * vColor.a;
        if (vPar.z > 2.2) {      // theirs: a spear of fire, white at the point, blood red and torn at the tail; it covers what is behind it, so it is no pale streak by day
          float tear = 1.0 + (0.20 * sin(x * 1.9 + uTime * 61.0) + 0.14 * sin(x * 4.7 + uTime * 97.0 + y * 3.0)) * (1.0 - 0.8 * t), u = abs(q) * tear, flame = exp(-u * u * 7.0) * smoothstep(0.0, 0.35, t), heart = exp(-u * u * 34.0) * smoothstep(0.25, 0.9, t);
          vec3 hue = mix(vec3(0.62, 0.018, 0.0), vColor.rgb, smoothstep(0.10, 0.60, t)); hue = mix(hue, vec3(1.0, 0.46, 0.10), smoothstep(0.62, 0.95, t));
          vec3 own = hue * (flame * 2.5 + glow * vPar.w * side * 0.8) + vec3(1.0, 0.80, 0.50) * heart * 3.4 + mix(hue, vec3(1.0, 0.7, 0.4), 0.5) * head * 0.9; c = mix(c, own * vColor.a, smoothstep(0.02, 0.22, vEnd)); a = max(a, clamp(flame * 0.95, 0.0, 0.88) * side * vColor.a);
        }
        float nr = smoothstep(0.8, 13.0, vZ); c *= nr; a *= nr;      // not in the pilot's eyes
      } else if (vKind < 1.5) { if (over > 0.0) discard; a = 1.0 - d * d; a *= a * vColor.a * 0.5 * smoothstep(1.5, 9.0, vZ); c = vColor.rgb * a; }
      else if (vKind < 2.5) { float core = exp(-d * d * 60.0), hot = exp(-d * d * 14.0); c = (mix(vColor.rgb, vec3(1.0), 0.7) * core * 7.0 + vColor.rgb * hot * 2.6) * vColor.a; }
      else {                                                          // flame: a sheath that narrows, bright knots where the shocks cross, a hot root
        float u = 1.0 - t, cell = 0.92, f = x / cell, k = fract(f) - 0.5, wob = 0.09 * sin(x * 2.3 - uTime * 83.0) * t, yy = abs(y + wob), r = (0.22 + 0.40 * sqrt(u)) * (1.0 + 0.13 * cos(f * 6.2831853) * u), q = yy / r;
        float sheath = exp(-q * q * 1.9) * smoothstep(-0.8, 0.3, x) * pow(u, 1.7), knot = smoothstep(0.0, 0.8, 1.0 - yy / (r * 0.42) - abs(k) * 1.6) * pow(u, 1.9) * step(0.0, x), root = exp(-yy * yy * 11.0 - max(0.0, x) * 1.0) * smoothstep(-0.9, 0.1, x), fl = 0.86 + 0.14 * sin(uTime * 71.0 + x * 2.0);
        vec3 pale = mix(vColor.rgb, vec3(1.0), 0.48); vec3 round = vColor.rgb * (pow(max(0.0, 1.0 - d), 3.0) * 1.5 + exp(-d * d * 11.0) * 1.7) + pale * exp(-d * d * 34.0) * 4.6;      // seen from behind: a hot throat in a soft halo
        c = (vColor.rgb * (sheath * 2.1 + exp(-yy * yy * 4.0) * 0.40 * u * u) + pale * (knot * 3.1 + root * 3.6)) * smoothstep(1.0, 0.55, abs(y)); float on = smoothstep(0.10, 0.42, vEnd); c = mix(round, c, on) * fl * vColor.a; a = min(0.5, (knot + root) * 0.25 * on) * vColor.a;
      }
      float s = softFade(vZ, 0.25) * (1.0 - vFog.a * 0.85) * (vKind > 2.5 ? smoothstep(0.8, 5.0, vZ) : 1.0); if (max(c.r, max(c.g, c.b)) * s < 0.002 && a < 0.002) discard;
      gl_FragColor = min(max(vec4(c * s, a * s), 0.0), vec4(vec3(400.0), 1.0));
    }`;

  // ribbons: aSeg = along (scene units), across -1..1, age 0..1, seed; aLit = sun from the side, sun from the front, heat, kind (0 smoke, 1 vapour, 2 plasma)
  const TRAIL_VS = /* glsl */`
    attribute vec4 aSeg, aCol, aLit; varying vec4 vSeg, vCol, vLit, vFog; varying float vZ, vSh; uniform sampler2D uLightTex;
    void main() {
      vSeg = aSeg; vCol = aCol; vLit = aLit; vec3 to = position - cameraPosition; float dist = length(to); vFog = uFogOn > 0.5 ? vec4(hazeColor(to / max(dist, 0.01)) * 0.86, hazeAmount(position, dist)) : vec4(0.0);
      vSh = smoothstep(-4.0, 1.0, position.y - textureLod(uLightTex, (vec2(-position.x, position.z) / 8.0 + 0.5) / 256.0, 0.0).r); vec4 v = viewMatrix * vec4(position, 1.0); vZ = -v.z; gl_Position = projectionMatrix * v;
    }`;
  const TRAIL_FS = /* glsl */`
    precision highp sampler3D; varying vec4 vSeg, vCol, vLit, vFog; varying float vZ, vSh; uniform sampler3D uNoise; uniform vec3 uSunCol, uAmbUp, uAmbDn; uniform vec3 uRamp[3];
    ${SOFT}
    ${SF.GLSL_FIRE}
    void main() {
      float v = vSeg.y, e = 1.0 - v * v, age = vSeg.z, a, z = sqrt(max(e, 0.0)); vec3 c; if (e <= 0.0 || vCol.a < 0.003) discard;
      if (vLit.w > 1.5) { float g = exp(-v * v * 5.0) * e; c = (mix(vCol.rgb, vec3(1.0), 0.55) * exp(-v * v * 90.0) * 5.0 + vCol.rgb * exp(-v * v * 16.0) * 2.6 + vCol.rgb * g * 0.5) * vCol.a; a = exp(-v * v * 60.0) * 0.3 * vCol.a; }
      else {
        // the noise is as coarse as the thread is wide (vSeg.x counts in widths) and eats into its edge: billows, not a plank
        // far away, a few pixels wide, it has no grain any more (that made a string of beads): one soft ribbon, torn in long pieces as it ages
        float grain = smoothstep(4.0, 22.0, 1.0 / max(fwidth(v), 1e-4)); vec3 n = mix(vec3(0.46), texture(uNoise, vec3(vSeg.x * 0.45, v * 0.28 + vSeg.w, vSeg.w * 3.0 + age * 0.30)).rgb, grain); vec4 slow = texture(uNoise, vec3(vSeg.x * 0.075, vSeg.w * 5.0 + v * 0.05, age * 0.22)); bool thin = vLit.w > 0.5;
        float q = thin ? v : (v + (slow.b - 0.5) * 0.9 * age) / (0.58 + 0.50 * n.r); e = 1.0 - q * q; if (e <= 0.0) discard; z = sqrt(e);
        vec3 sun = uSunCol * vSh * (0.22 + 0.95 * max(0.0, clamp(q + (n.g - 0.5) * 0.9, -1.0, 1.0) * vLit.x + z * vLit.y) + 0.55 * pow(max(-vLit.y, 0.0), 3.0) * (1.0 - z * 0.6));
        if (thin) { a = e * e * vCol.a * (1.0 - age) * mix(1.0, n.r * 1.6, age); c = vCol.rgb * (sun * 0.55 + uAmbUp * 0.6); }
        else {
          float k = e * (0.65 + 0.7 * n.g); a = smoothstep(0.0, 0.62 + 0.3 * age, k) * vCol.a * pow(1.0 - age, 1.3) * mix(1.0, smoothstep(0.30, 0.56, slow.a * 0.75 + n.r * 0.25), smoothstep(0.15, 0.8, age)); c = vCol.rgb * (sun * (0.50 + 0.80 * n.r) + uAmbUp * (0.40 + 0.35 * n.g) + uAmbDn * 0.3);
          if (vLit.z > 0.01) { float t = fireAt(clamp(z * 0.72 + (n.r - 0.42) * 0.9, 0.0, 1.0), vLit.z), g = smoothstep(0.04, 0.30, t); c = mix(c, fire(t), g); a = max(a, g * smoothstep(0.0, 0.3, k) * vCol.a); }
        }
        c *= a;
      }
      float s = softFade(vZ, 0.4) * (vLit.w > 1.5 ? smoothstep(0.8, 9.0, vZ) : vLit.w > 0.5 ? smoothstep(1.5, 8.0, vZ) : smoothstep(2.0, 16.0, vZ)); c *= s; a *= s; if (max(a, max(c.r, c.b)) < 0.002) discard;
      gl_FragColor = min(max(vec4(mix(c, vFog.rgb * a, vFog.a), a), 0.0), vec4(vec3(400.0), 1.0));
    }`;

  // a growing pile of ribbons in one mesh
  class Ribbons {
    constructor(scene, mat, quads, order) {
      const V = quads * 2 + 64, g = this.geo = new THREE.BufferGeometry(), at = (n, k) => { const a = new THREE.BufferAttribute(new Float32Array(V * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
      this.max = V; this.at = [at('position', 3), at('aSeg', 4), at('aCol', 4), at('aLit', 4)]; this.ix = new THREE.BufferAttribute(new Uint16Array(quads * 6), 1); this.ix.setUsage(THREE.DynamicDrawUsage); g.setIndex(this.ix); g.setDrawRange(0, 0);
      this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; scene.add(this.mesh); this.v = this.i = 0; this.px = 0;
    }
    // P: [{ x, y, z, w (half width), u, age, r, g, b, a, hot }] from one end to the other, already next to the camera
    put(P, n, kind, seed, cx, cy, cz, sun) {
      if (n < 2 || this.v + n * 2 > this.max || (this.i + (n - 1) * 6) > this.ix.array.length) return; const [A, S, C, L] = this.at.map((a) => a.array), I = this.ix.array; let v = this.v;
      for (let i = 0; i < n; i++) {
        const p = P[i], a = P[i ? i - 1 : 0], b = P[i < n - 1 ? i + 1 : i], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, mx = p.x - cx, my = p.y - cy, mz = p.z - cz; let sx = dy * mz - dz * my, sy = dz * mx - dx * mz, sz = dx * my - dy * mx; const cl = Math.hypot(sx, sy, sz), l = 1 / (cl || 1), mh = Math.hypot(mx, my, mz) || 1, ml = -1 / mh, on = kind > 1 ? 1 : Math.min(1, Math.max(0, (cl / (mh * (Math.hypot(dx, dy, dz) || 1)) - 0.05) * 5)); sx *= l; sy *= l; sz *= l;      // on: a ribbon seen along its own length is nothing but a flat card
        const ls = sun.x * sx + sun.y * sy + sun.z * sz, lf = (sun.x * mx + sun.y * my + sun.z * mz) * ml;
        const least = mh * this.px, hw = Math.max(p.w, least), thin = kind > 1 ? 1 : Math.sqrt(p.w / hw);
        for (let e = -1; e < 2; e += 2) { const q = v * 3, o = v * 4; A[q] = p.x + sx * hw * e; A[q + 1] = p.y + sy * hw * e; A[q + 2] = p.z + sz * hw * e; S[o] = p.u; S[o + 1] = e; S[o + 2] = p.age; S[o + 3] = seed; C[o] = p.r; C[o + 1] = p.g; C[o + 2] = p.b; C[o + 3] = p.a * on * thin; L[o] = ls; L[o + 1] = lf; L[o + 2] = p.hot; L[o + 3] = kind; v++; }
        if (i) { const k = this.i, w = v - 4; I[k] = w; I[k + 1] = w + 1; I[k + 2] = w + 2; I[k + 3] = w + 2; I[k + 4] = w + 1; I[k + 5] = w + 3; this.i += 6; }
      }
      this.v = v;
    }
    done(warm) { this.mesh.visible = this.i > 0 || !!warm; this.geo.setDrawRange(0, this.i); for (const a of this.at) { a.updateRange.count = this.v * a.itemSize; a.needsUpdate = this.v > 0; } this.ix.updateRange.count = this.i; this.ix.needsUpdate = this.i > 0; this.v = this.i = 0; }
    dispose(scene) { scene.remove(this.mesh); this.geo.dispose(); }
  }

  SF.Beams = class {
    // soft: uniforms of softFade, blend: premultiplied, noise: { value: 3D texture }, ramp: the colours of fire
    constructor(scene, soft, blend, noise, ramp) {
      const gfx = SF.gfx, sky = gfx.GLSL_SKY; this.scene = scene; this.budget = 48; const none = () => [0, 0, 1, 0.45];
      this.list = []; for (let i = 0; i < MAX; i++) this.list.push({ active: false, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, width: 1, r: 1, g: 0.3, b: 0.85, a: 1, age: 0, life: 0.1, kind: 0, par: none() });
      this.cur = 0; this.on = []; const g = this.geo = new THREE.InstancedBufferGeometry();      // on: those of the list that are seen now
      g.setAttribute('aQuad', new THREE.Float32BufferAttribute([0, -1, 1, -1, 1, 1, 0, -1, 1, 1, 0, 1], 2)); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3));
      const at = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.at = [at('aA'), at('aB'), at('aColor'), at('aPar')]; g.instanceCount = 0;
      this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial(Object.assign({ uniforms: gfx.sharedUniforms(soft), vertexShader: sky + BEAM_VS, fragmentShader: BEAM_FS, side: THREE.DoubleSide }, blend))); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; scene.add(this.mesh);
      this.mat = new THREE.ShaderMaterial(Object.assign({ uniforms: gfx.sharedUniforms(Object.assign({ uNoise: noise, uRamp: ramp }, soft)), vertexShader: sky + TRAIL_VS, fragmentShader: TRAIL_FS, side: THREE.DoubleSide }, blend));
      this.smoke = new Ribbons(scene, this.mat, MAX_QUADS, 4); this.glow = new Ribbons(scene, this.mat, 1200, 7);
      this.trails = new Map(); this.ribbon = null; this.P = []; this.time = 0;                                    // ribbon: [{x, y, z}] points of the beam laser this frame
    }
    clear() { this.ribbon = null; this.trails.clear(); for (const b of this.list) b.active = false; this.on.length = 0; }
    dispose() { this.scene.remove(this.mesh); this.geo.dispose(); this.mesh.material.dispose(); this.smoke.dispose(this.scene); this.glow.dispose(this.scene); this.mat.dispose(); }
    spawn(x0, y0, z0, x1, y1, z1, width, r, g, b, life, alpha, kind, par) {
      const s = this.list[this.cur]; this.cur = (this.cur + 1) % MAX; const q = s.par;
      if (!s.active) this.on.push(s); s.active = true; s.x0 = x0; s.y0 = y0; s.z0 = z0; s.x1 = x1; s.y1 = y1; s.z1 = z1; s.width = width; s.r = r; s.g = g; s.b = b; s.a = alpha; s.age = 0; s.life = life; s.kind = kind;
      if (par) { q[0] = par[0]; q[1] = par[1]; q[2] = par[2]; q[3] = par[3]; } else { q[0] = q[1] = 0; q[2] = 1; q[3] = 0.45; }
    }
    // a trail behind a moving thing: call it every frame with where the thing is; when the calls stop, what hangs in the air fades away.
    // o: { w0, w1 (half width at birth and end), life (seconds), c, a, hot (0..1), cool (seconds), kind 0 smoke | 1 vapour, k (strength now), step, jump (units: further than this in one picture is no flight but another place, the old trail goes) }
    trail(key, x, y, z, o) {
      let t = this.trails.get(key); if (t && !t.live) { this.trails.delete(key); this.trails.set({}, t); t = null; }      // it had stopped: what hangs there stays, a new one begins
      if (!t) { if (this.trails.size >= this.budget) { let old = null, w = Infinity; for (const [k, q] of this.trails) { const v = q.pts.length + (q.live ? 100 : 0); if (v < w) { w = v; old = k; } } if (w >= 100 && !o.must) return; this.trails.delete(old); } t = { pts: [], seed: rnd() * 7, run: 0 }; this.trails.set(key, t); }
      t.o = o; t.live = 2; const L = t.pts, q = L[L.length - 1], d = q ? Math.hypot(this.near(x - q.x), y - q.y, this.near(z - q.z)) : 1e9; t.x = x; t.y = y; t.z = z; t.k = o.k === undefined ? 1 : o.k;
      if (q && d > (o.jump || 90)) { L.length = 0; }                      // it jumped: a new ship, a new place
      if (d > (o.step || 1.4) || !L.length) { t.run += q ? Math.min(d, 90) : 0; L.push({ x, y, z, t: 0, k: t.k, u: t.run }); if (L.length > 64) L.shift(); }
    }
    near(d) { const s = 256 * SF.CELL, h = s / 2; return ((((d + h) % s) + s) % s) - h; }
    update(dt, wind) {
      this.time += dt; { const L = this.on; let k = 0; for (const b of L) if ((b.age += dt) >= b.life) b.active = false; else L[k++] = b; L.length = k; }
      for (const [k, t] of this.trails) { const L = t.pts, w = t.o.kind === 1 ? 0 : 0.5 * dt; for (const p of L) { p.t += dt; p.x += wind[0] * w; p.z += wind[1] * w; } while (L.length && L[0].t > t.o.life) L.shift(); if (t.live && dt > 0) t.live--; if (!L.length || (!t.live && L.length < 2)) this.trails.delete(k); }
    }
    // fill the buffers; wx, wz: scene x / z wrapped next to the camera (cx, cy, cz)
    prepare(cx, cy, cz, wx, wz, warm) {
      const [A, B, C, Q] = this.at.map((a) => a.array), sun = SF.gfx.U.uSun1Dir.value; let n = 0;
      for (const b of this.on) {
        const o = n++ * 4, x0 = wx(b.x0), z0 = wz(b.z0); A[o] = x0; A[o + 1] = b.y0; A[o + 2] = z0; A[o + 3] = b.width; B[o] = x0 + b.x1 - b.x0; B[o + 1] = b.y1; B[o + 2] = z0 + b.z1 - b.z0; B[o + 3] = b.kind;
        C[o] = b.r; C[o + 1] = b.g; C[o + 2] = b.b; C[o + 3] = b.a * (1 - b.age / b.life) * (b.kind === 1 ? Math.min(1, b.age / 0.10) : 1); for (let i = 0; i < 4; i++) Q[o + i] = b.par[i];
      }
      if (!n && warm) { for (const a of [A, B, C, Q]) a.fill(0, 0, 4); n = 1; }            // (an invisible one in the first pictures: sf_fx.js)
      this.mesh.visible = n > 0; this.geo.instanceCount = n; if (n) for (const a of this.at) { a.updateRange.count = n * 4; a.needsUpdate = true; }
      const P = this.P, at = (i) => P[i] || (P[i] = {}), cam = SF.app && SF.app.persp; this.smoke.px = this.glow.px = cam ? 2.6 * SF.gfx.fxRes.value.y / cam.projectionMatrix.elements[5] : 0;      // 1.3 pixels at distance 1
      for (const t of this.trails.values()) {
        const L = t.pts, o = t.o, c = o.c; if (!L.length) continue; const x0 = wx(L[0].x), z0 = wz(L[0].z), gx = L[0].x, gz = L[0].z, uk = 0.20 / Math.max(o.w0, o.w1); let m = 0;
        const put = (x, y, z, age, k, u) => { const p = at(m++), f = age / o.life; p.x = x0 + this.near(x - gx); p.y = y; p.z = z0 + this.near(z - gz); p.w = o.w0 + (o.w1 - o.w0) * Math.sqrt(f); p.u = u * uk; p.age = Math.min(1, f); p.r = c[0]; p.g = c[1]; p.b = c[2]; p.a = o.a * k; p.hot = o.hot ? o.hot * Math.max(0, 1 - age / o.cool) : 0; };
        for (const p of L) put(p.x, p.y, p.z, p.t, p.k, p.u); if (t.live) { const l = L[L.length - 1]; put(t.x, t.y, t.z, 0, t.k, l.u + Math.hypot(this.near(t.x - l.x), t.y - l.y, this.near(t.z - l.z))); }
        P[0].a = 0; if (!t.live && m > 3) { P[m - 1].a = 0; P[m - 2].a *= 0.4; P[m - 3].a *= 0.8; } this.smoke.put(P, m, o.kind || 0, t.seed, cx, cy, cz, sun);
      }
      if (this.ribbon && this.ribbon.length > 1) this._plasma(this.ribbon, cx, cy, cz, wx, wz, sun);
      this.smoke.done(warm); this.glow.done(warm);
    }
    // the beam laser: a hot thread, three strands of plasma wound round it, pulses that run along
    _plasma(R, cx, cy, cz, wx, wz, sun) {
      const P = this.P, at = (i) => P[i] || (P[i] = {}), N = R.length, T = this.time, x0 = wx(R[0].x), z0 = wz(R[0].z), sub = 4, M = (N - 1) * sub;
      const cr = (a, b, c, d, f) => b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));      // a lash, not a chain of rods
      const pos = (i) => { const s = i / sub, j = Math.min(N - 2, s | 0), f = s - j, b = R[j], g = (k, c) => { const p = R[Math.max(0, Math.min(N - 1, j + k))]; return c === 'y' ? p.y : b[c] + this.near(p[c] - b[c]); }, at = (c) => cr(g(-1, c), g(0, c), g(1, c), g(2, c), f); return [x0 + this.near(b.x - R[0].x) + at('x') - b.x, at('y'), z0 + this.near(b.z - R[0].z) + at('z') - b.z]; };
      for (let k = -1; k < 4; k++) {
        for (let i = 0; i <= M; i++) {
          const q = pos(i), p = at(i), f = i / M, amp = Math.min(1, i * 0.10) * (0.34 + 0.55 * f), w = i * 0.62 - T * 27 + k * 2.094, j = k < 1 ? 0 : amp * (1 + 0.45 * Math.sin(i * 1.9 + T * 61 + k)), run = 0.72 + 0.28 * Math.sin(i * 0.8 - T * 70);
          p.x = q[0] + Math.cos(w) * j; p.y = q[1] + Math.sin(w) * j; p.z = q[2] + Math.cos(w * 1.31) * j * 0.6; p.w = k < 0 ? 1.7 + 1.2 * f : k === 0 ? 0.42 : 0.17; p.u = i; p.age = 0; p.hot = 0;
          p.r = k < 1 ? 0.34 : 0.52; p.g = k < 1 ? 0.26 : 0.46; p.b = 1; p.a = (k < 0 ? 0.20 : k === 0 ? 1.0 : 0.85) * run * Math.min(1, i * 0.25 + 0.15) * (1 - 0.35 * f);
        }
        this.glow.put(P, M + 1, 2, 0, cx, cy, cz, sun);
      }
    }
    count() { return this.on.length; }
  };
})(window);
