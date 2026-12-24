// sf_weather.js — what falls and floats in the air: rain, drifting snow, motes of sulphur, embers over lava; the wet ground, and the
// lightning of a storm. Look only: Math.random, nothing here is seen by the simulation (CONTRACTS C23, C29).
//   SF.lookInWeather(look, id)   the same world in other weather: 'clear' | 'clouds' | 'haze' | 'shower' | 'rain' | 'storm' (as SF.lookAtHour, and after it:
//                                gfx.setLook(SF.lookInWeather(SF.lookAtHour(look, 12.5, 1), 'rain'))). null: the look as it is
//   SF.weathersOf(look)          the ids that make sense there; [] where there is no air. SF.weatherName(look, id): the word for it (RAIN, SNOW)
//   a look's own weather is a row in its clouds (SF.AIR_LOOK, sf_sky.js): fall: { kind: 'rain' | 'snow' | 'motes', much: 0..1, wet: 0..1, bolts: seconds between two }
//   gfx.weather.onBolt = (distance in units, 0..1 how strong) => {}      for the thunder
// Every flake is one instance: its place is a random number in a box that repeats round the camera, so nothing is moved here, only the box.
// invented: the original has no weather.
(function (root) {
  'use strict';
  const SF = root.SF, gfx = SF.gfx, U = gfx.U, v = (x) => ({ value: x }), V3 = (a) => new THREE.Vector3().fromArray(a || [0, 0, 0]), SPAN = 256 * SF.CELL;
  Object.assign(U, { uWet: v(0), uFlash: v(new THREE.Vector4(0, 0, 0, 0)) });

  const LINE = /* glsl */`
    // a line from a to b as wide as r units (never thinner than half a pixel: then it is fainter instead). q: corner -1..1
    vec4 line(vec3 a, vec3 b, float r, vec2 q, out float thin) {
      vec4 c0 = viewMatrix * vec4(a, 1.0), c1 = viewMatrix * vec4(b, 1.0); thin = 0.0; if (max(c0.z, c1.z) > -0.05) return vec4(2.0, 2.0, 2.0, 1.0);
      c0 = projectionMatrix * c0; c1 = projectionMatrix * c1; vec2 hp = 0.5 / uRes, s0 = c0.xy / c0.w * hp, s1 = c1.xy / c1.w * hp, d = s1 - s0; float l = length(d), w = r * projectionMatrix[1][1] * hp.y / (0.5 * (c0.w + c1.w)), k = max(w, 0.75); thin = min(w / k, 1.0);
      d = l > 1e-3 ? d / l : vec2(0.0, 1.0); return vec4((mix(s0, s1, q.y * 0.5 + 0.5) + (d * q.y + vec2(-d.y, d.x) * q.x) * k) / hp, 0.0, 1.0);
    }`;
  const FALL_VS = /* glsl */`
    attribute vec4 aSeed; attribute vec2 aQuad; uniform vec3 uShift, uFall, uGo, uTint; uniform vec4 uKind; uniform vec2 uRes; uniform float uSoft, uTime, uNear2; uniform int uWhat; uniform sampler2D uDynTex, uShoreTex;
    uniform vec3 uSkyH, uAmbUp, uSunCol, uSun1Dir;
    varying vec2 vQ; varying vec4 vC; varying float vD, vDot;
    ${LINE}
    void main() {
      vDot = uWhat == 0 ? 0.0 : 1.0; vQ = aQuad; vC = vec4(0.0); vD = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (uSoft < 0.5) return;
      bool wide = aSeed.w > 0.62; float box = wide ? 128.0 : 32.0, s = fract(aSeed.w * 37.0); vec3 p = cameraPosition + (fract((aSeed.xyz * box + uShift - cameraPosition) / box + 0.5) - 0.5) * box;
      p += uKind.w * vec3(sin(uTime * (0.8 + s) + s * 60.0), sin(uTime * (0.5 + s * 0.7) + s * 90.0) * 0.4, cos(uTime * (0.7 + s * 0.8) + s * 40.0));
      float glow = 1.0; if (uWhat == 3) { vec2 uv = (vec2(-p.x, p.z) / ${SF.CELL.toFixed(1)} + 0.5) / 256.0, g = textureLod(uDynTex, uv, 0.0).rg; float h = p.y - textureLod(uShoreTex, uv, 0.0).r; glow = smoothstep(0.03, 0.30, g.x + g.y * 0.6) * smoothstep(34.0 * (0.3 + 0.7 * s), 0.0, h) * step(-1.0, h); if (glow < 0.01) return; }
      vec3 a = (uFall - uGo) * uKind.y; float al = length(a); a *= min(1.0, (wide ? 9.0 : 3.5) / max(al, 1e-3)); float d = distance(p, cameraPosition), thin;
      float r = uKind.x * (0.6 + 0.8 * s) * (wide ? 2.6 : 1.0); gl_Position = line(p - a * 0.5, p + a * 0.5, r, aQuad, thin); vD = d;
      float k = uKind.z * thin * smoothstep(uNear2, uNear2 * 2.4, d) * (1.0 - smoothstep(box * 0.38, box * 0.5, d)) / (1.0 + al * (uWhat == 0 ? 0.0 : 1.6)); float c = max(dot(normalize(p - cameraPosition), uSun1Dir), 0.0);
      if (uWhat == 0) vC = vec4(uSkyH * 1.25 + uAmbUp * 0.30, 1.0) * k;
      else if (uWhat == 3) vC = vec4(vec3(9.0, 2.3, 0.35) * (0.55 + 0.45 * sin(uTime * (9.0 + 14.0 * s) + s * 200.0)) * glow * k, 0.0);
      else vC = vec4((uAmbUp * 0.42 + uSunCol * (0.16 + 0.9 * pow(c, 10.0))) * uTint, 1.0) * k;
    }`;
  const FALL_FS = /* glsl */`
    varying vec2 vQ; varying vec4 vC; varying float vD, vDot; uniform highp sampler2D uDepth; uniform mat4 uInvProj; uniform vec2 uRes;
    void main() {
      float z = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r; vec4 q = uInvProj * vec4(gl_FragCoord.xy * uRes * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); if (length(q.xyz / q.w) < vD) discard;
      float a = exp(-vQ.x * vQ.x * 3.0) * smoothstep(1.0, 0.55, abs(vQ.y)), e = max(1.0 - dot(vQ, vQ), 0.0); gl_FragColor = vC * mix(a, e * e * 1.25, vDot);      // drops are strokes, flakes and motes soft and round
    }`;
  const BOLT_VS = /* glsl */`
    attribute vec4 aA, aB; attribute vec2 aQuad; uniform vec2 uRes; uniform float uSoft, uHaze; uniform vec4 uFlash; varying vec2 vQ; varying vec4 vC; varying float vD, vDot;      // (drawn with FALL_FS: it needs all of them)
    ${LINE}
    void main() { vQ = aQuad; vDot = 0.0; float d = distance((aA.xyz + aB.xyz) * 0.5, cameraPosition), thin; vD = d; gl_Position = line(aA.xyz, aB.xyz, aA.w, aQuad, thin); if (uSoft < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vC = vec4(vec3(16.0, 19.0, 34.0) * aB.w * uFlash.w * exp(-d * uHaze * 0.8), 0.0) * max(thin, 0.4); }`;

  const COUNT = [500, 2600, 7000], KIND = { rain: 0, snow: 1, motes: 2, embers: 3 };
  // per kind: size (units), streak (seconds of its flight), how much it covers, sway (units); speed down
  const FALL = { rain: [0.013, 0.030, 0.42, 0, -36], snow: [0.034, 0.014, 0.85, 0.5, -2.6], motes: [0.028, 0.012, 0.42, 0.9, -0.2], embers: [0.026, 0.020, 1.0, 0.8, 4.2] };
  class Weather {
    constructor() {
      const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3)); g.setAttribute('aQuad', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1], 2)); g.instanceCount = 0; return g; };
      const soft = { uDepth: gfx.fxDepth, uInvProj: gfx.fxInvProj, uRes: gfx.fxRes, uSoft: gfx.fxSoft }, blend = { transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
      const seeds = (n) => { const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); return new THREE.InstancedBufferAttribute(a, 4); };
      const make = (n) => { const g = quad(); g.setAttribute('aSeed', seeds(n)); const m = new THREE.Mesh(g, new THREE.ShaderMaterial(Object.assign({ uniforms: gfx.sharedUniforms(Object.assign({ uShift: v(V3()), uFall: v(V3()), uGo: this.go, uTint: v(V3([1, 1, 1])), uKind: v(new THREE.Vector4()), uNear2: this.near, uWhat: v(0) }, soft)), vertexShader: FALL_VS, fragmentShader: FALL_FS }, blend))); m.frustumCulled = false; m.renderOrder = 20; m.visible = false; gfx.fxScene.add(m); return m; };
      this.go = v(V3()); this.near = v(0.5); this.fall = make(COUNT[2]); this.embers = make(1400); this.last = V3(); this.kind = null; this.next = 6; this.pulse = null; this.wind = [2, -1]; this.onBolt = null; this.much = 0;
      const g = quad(); this.bA = new THREE.InstancedBufferAttribute(new Float32Array(64 * 4), 4); this.bB = new THREE.InstancedBufferAttribute(new Float32Array(64 * 4), 4); g.setAttribute('aA', this.bA); g.setAttribute('aB', this.bB);
      this.bolt = new THREE.Mesh(g, new THREE.ShaderMaterial(Object.assign({ uniforms: gfx.sharedUniforms(soft), vertexShader: BOLT_VS, fragmentShader: FALL_FS }, blend))); this.bolt.frustumCulled = false; this.bolt.renderOrder = 19; this.bolt.visible = false; gfx.fxScene.add(this.bolt); this.kindOf(this.embers, 'embers', [1.5, -0.8]);
    }
    kindOf(mesh, kind, wind, tint) { const f = FALL[kind], u = mesh.material.uniforms; u.uWhat.value = KIND[kind]; u.uKind.value.set(f[0], f[1], f[2], f[3]); u.uFall.value.set(wind[0], f[4], wind[1]); if (tint) u.uTint.value.fromArray(tint); }
    setLook(L) {
      const A = L.air, F = A && A.fall, l = gfx.quality ? gfx.quality.air | 0 : 1; this.L = L; this.F = F || null; U.uWet.value = (F && F.wet) || 0; const w = this.wind = A ? A.wind : [0, 0];
      this.kind = F ? F.kind : null; if (F) this.kindOf(this.fall, F.kind, F.kind === 'rain' ? [w[0] * 1.6, w[1] * 1.6] : [w[0] * 1.2, w[1] * 1.2], F.tint || [1, 1, 1]);
      this.fall.geometry.instanceCount = F ? Math.round(COUNT[l] * (F.much === undefined ? 0.5 : F.much)) : 0; this.fall.visible = !!F; this.embers.geometry.instanceCount = l > 1 ? 1400 : l > 0 ? 600 : 0; this.embers.visible = l > 0 && !L.airless; this.next = 3 + Math.random() * 4;
    }
    // before every picture: the boxes go with wind and fall, the camera's own speed makes the streaks longer
    update(camera, dt, time) {
      const p = camera.position, g = this.go.value, near = (a) => a - Math.round(a / SPAN) * SPAN; this.near.value = SF.app && SF.app.cam === 'cockpit' ? 2.3 : 0.5;
      if (dt > 1e-4) { const x = near(p.x - this.last.x) / dt, y = (p.y - this.last.y) / dt, z = near(p.z - this.last.z) / dt, k = Math.min(1, dt * 14); if (Math.hypot(x, y, z) < 900) g.set(g.x + (x - g.x) * k, g.y + (y - g.y) * k, g.z + (z - g.z) * k); this.last.copy(p); }
      for (const m of [this.fall, this.embers]) if (m.visible) { const u = m.material.uniforms, s = u.uShift.value, f = u.uFall.value; s.set((s.x + f.x * dt) % SPAN, (s.y + f.y * dt) % SPAN, (s.z + f.z * dt) % SPAN); }
      const F = this.F, B = U.uFlash.value, A = SF.app; if (!F || !F.bolts) { B.w = 0; this.bolt.visible = false; return; }
      const calm = !!(SF.uiOptions && SF.uiOptions.calmFx); if (!(A && (A.sceneRunning || A.freeze))) { this.next -= dt; if (this.next <= 0) { this.strike(camera, calm); this.next = F.bolts * (0.35 + 1.3 * Math.random()) * (calm ? 2 : 1); } }
      const q = this.pulse; if (q) { q.t += dt; let k = 0; if (q.calm) k = q.t < 1.6 ? 0.16 * Math.pow(Math.sin(q.t / 1.6 * Math.PI), 2) : 0; else for (const [t, a, d] of q.beats) if (q.t >= t) k = Math.max(k, a * Math.exp(-(q.t - t) / d)); B.w = k * q.k; this.bolt.visible = !q.calm && q.seen && k > 0.05; if (q.t > 1.7) { this.pulse = null; B.w = 0; this.bolt.visible = false; } }
    }
    // a flash inside the clouds, mostly where the eye looks; two of three come down to the ground
    strike(camera, calm) {
      const e = camera.matrixWorld.elements, r = Math.random, a = Math.atan2(-e[10], -e[8]) + (r() < 0.75 ? (r() - 0.5) * 1.5 : r() * 6.283), d = 260 + 620 * r(), x = camera.position.x + Math.cos(a) * d, z = camera.position.z + Math.sin(a) * d, top = U.uCloudVol.value.x + 26, P = this.bA.array, Q = this.bB.array; let n = 0;
      U.uFlash.value.set(x, top + 20, z, 0); const seen = r() < 0.67, k = 0.55 + 0.45 * r(); this.pulse = { t: 0, k, calm, seen, beats: [[0, 1, 0.05], [0.07 + r() * 0.05, 0.65, 0.05], [0.19 + r() * 0.12, 0.9, 0.12]] };
      if (seen && !calm) {
        const way = (x, y, z, x1, y1, z1, m, w, b, deep) => { for (let i = 1; i <= m && n < 64; i++) { const f = i / m, s = i < m ? (y - y1) * 0.10 + 3 : 0, X = x + (x1 - x) / (m - i + 1) + (r() - 0.5) * s, Y = y + (y1 - y) / (m - i + 1), Z = z + (z1 - z) / (m - i + 1) + (r() - 0.5) * s; P.set([x, y, z, w], n * 4); Q.set([X, Y, Z, b], n * 4); n++; if (deep && r() < 0.24 && f < 0.8) way(X, Y, Z, X + (r() - 0.5) * 90, Y - 20 - r() * 45, Z + (r() - 0.5) * 90, 6, w * 0.55, b * 0.4, 0); x = X; y = Y; z = Z; } };
        way(x, top, z, x + (r() - 0.5) * 110, -2, z + (r() - 0.5) * 110, 22, 0.55, 1, 1); this.bA.needsUpdate = this.bB.needsUpdate = true; this.bolt.geometry.instanceCount = n;
      }
      if (this.onBolt) this.onBolt(d, k);
    }
  }
  SF.Weather = Weather;

  // ---- the same world in other weather ------------------------------------------------------------------------------------------------
  const IDS = ['clear', 'clouds', 'haze', 'shower', 'rain', 'storm'], lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, grey = (c, k, m) => { const l = lum(c), t = [0.95, 1.0, 1.06]; return c.map((x, i) => (x + (l * t[i] - x) * k) * m); }, SKY = ['zenith', 'mid', 'low', 'horizon', 'horizonSun', 'glow'];
  SF.weathersOf = (look) => look && look.air && !look.airless ? IDS : [];
  SF.weatherName = (look, id) => id === 'shower' ? (look && look.cold ? 'SUN AND SNOW' : 'SUN AND RAIN') : id === 'rain' && look && look.cold ? 'SNOW' : id === 'storm' && look && look.cold ? 'SNOW STORM' : String(id || '').toUpperCase();
  SF.lookInWeather = function (look, id) {
    if (!id || !look || !look.air || look.airless) return look; const fair = look.fair && id !== 'storm' ? Object.assign({}, look, SF.SKY_LOOK[look.fair], { air: SF.AIR_LOOK[look.fair] }) : look;      // a world of storms clears up as its sister does
    const own = fair.hue !== undefined && fair.hue < 0.5 ? 0.55 : 1, A = fair.air, o = Object.assign({}, fair), a = o.air = Object.assign({}, A), kinds = (n, r, h) => A.kinds.map((q) => [q[0], Math.min(0.96, q[1] * n), q[2] * (r || 1), q[3] * (h || 1)]), all = (k, m) => { for (const n of SKY) o[n] = grey(fair[n], k * own, m); }, wet = fair.cold ? { kind: 'snow', wet: 0 } : { kind: 'rain', wet: 0.85 };
    if (id === 'clear') { a.kinds = kinds(0.32, 0.9, 0.8); a.lid *= 0.4; a.fall = A.fall && A.fall.kind === 'motes' ? A.fall : null; o.haze *= 0.68; o.clouds *= 0.5; }
    else if (id === 'clouds') { a.kinds = kinds(2.0, 1.12, 1.05); if (!a.kinds.length) a.lid = Math.min(1.1, a.lid * 1.4); o.sun1 = grey(fair.sun1, 0.05, 0.96); }
    else if (id === 'shower') { a.kinds = kinds(1.3, 1.05); if (!a.kinds.length) a.lid = Math.min(0.7, a.lid * 1.2); all(0.12, 0.90); o.sun1 = fair.sun1.map((x) => x * 0.94); o.haze *= 1.3; o.mist = 0.12; o.bow = fair.cold ? 0 : 1; a.fall = Object.assign({ much: 0.5 }, wet, fair.cold ? {} : { wet: 0.95 }); }      // the sun comes through under the cloud: a rainbow, wet ground that shines
    else if (id === 'haze') { a.kinds = kinds(0.5); o.mist = 1; a.shade *= 0.5; o.haze = Math.min(1 / 300, fair.haze * 3.2); o.hazeH = fair.hazeH * 0.62; all(0.35, 0.98); o.mid = grey(fair.mid.map((x, i) => x * 0.45 + fair.low[i] * 0.55), 0.35, 1); o.sun1 = grey(fair.sun1, 0.25, 0.62); o.disc = [fair.disc[0] * 1.25, 0, 0, 0.6]; o.disc1 = fair.disc1.map((x) => x * 0.35); o.soft = 0.07; o.clouds *= 0.5; o.stars = fair.stars * 0.2; }
    else {
      const hard = id === 'storm', m = hard ? 0.36 : 0.62; o.mist = hard ? 0.25 : 0.40; all(hard ? 0.72 : 0.6, m); o.low = grey(fair.low, 0.6 * own, m * 1.2); o.horizon = grey(fair.horizon, 0.55 * own, m * 1.15); o.sun1 = grey(fair.sun1, 0.55 * own, hard ? 0.17 : 0.34); o.cloud = grey(fair.cloud, 0.6 * own, hard ? 0.30 : 0.55);      // (own: a world of its own colours keeps them in the rain: poison stays poison)
      o.disc = [fair.disc[0], 0, 0, 0.2]; o.disc1 = fair.disc1.map((x) => x * 0.05); o.sun2 = fair.sun2.map((x) => x * 0.2); o.sun2on = 0;
      o.haze = Math.min(1 / 380, fair.haze * (hard ? 2.3 : 1.9)); o.hazeH = Math.max(fair.hazeH, 190); o.amb = fair.amb * (hard ? 1.55 : 1.3); o.soft = 0.09; o.stars = 0; o.clouds = Math.max(1.5, fair.clouds);
      a.kinds = kinds(hard ? 0.8 : 0.5); a.lid = hard ? 1.15 : 1.02; a.lidHigh = hard ? 105 : 74; a.hang = hard ? 30 : 20; a.high = 140; a.base = Math.max(A.base, 245); a.edge = 7; a.torn = 14; a.rough = 36; a.shade = 0.35; a.wind = hard ? [9, -4] : [4.5, -2]; a.fall = Object.assign({ much: hard ? 1 : 0.55, bolts: hard && !fair.cold ? 8 : 0 }, wet);
      if (hard && look.fair) return look;                     // it is a storm already
    }
    return o;
  };
})(window);
