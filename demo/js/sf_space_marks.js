// sf_space_marks.js — what space itself shows the pilot: the ring round the thing he is about to hit, the veil at the edge of the field, and a
// spark of its engine for every ship too far away to be seen. Everything thin, everything light (SF.gfx.fxScene, premultiplied, adds only).
// invented: the original shows nothing of the kind.
//   const M = new SF.SpaceMarks(gfx, row); M.update(app, camera, dt, { danger, edge, air }); M.dispose()
(function (root) {
  'use strict';
  const SF = root.SF, C = SF.CELL, SPAN = 256 * C, wrap = (v) => ((((v + SPAN / 2) % SPAN) + SPAN) % SPAN) - SPAN / 2, u = (value) => ({ value });
  const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide };
  // ---- a ring that closes while the time runs out: amber, red in the last second. Three open arcs and three arrow heads that point outwards
  const RING_VS = 'varying vec2 vP; uniform vec3 uAt; uniform float uR; void main() { vP = position.xy * 1.5; vec4 v = viewMatrix * vec4(uAt, 1.0); v.xy += vP * uR; v.xyz *= max(0.2, 1.0 - uR / max(length(v.xyz), 0.01)); gl_Position = projectionMatrix * v; }';
  const RING_FS = /* glsl */`
    varying vec2 vP; uniform vec4 uTone; uniform float uSpin;
    void main() {
      float r = length(vP), w = max(fwidth(r), 1e-4), a = atan(vP.y, vP.x) + uSpin, s = abs(fract(a / 2.0943951) - 0.5) * 2.0;
      float arc = (1.0 - smoothstep(0.8 * w, 2.0 * w, abs(r - 1.0))) * smoothstep(0.30, 0.34, s), soft = exp(-abs(r - 1.0) * 17.0) * 0.06 * smoothstep(0.2, 0.5, s);
      float b = (fract(a / 2.0943951) - 0.5) * 2.0943951, x = b * r, y = r - 1.12, h = abs(y + abs(x) * 0.9 - 0.10) * 0.74, head = (1.0 - smoothstep(0.9 * w, 2.2 * w, h)) * step(abs(x), 0.15);
      gl_FragColor = vec4(uTone.rgb * (arc + soft + head) * uTone.a, 0.0);
    }`;
  // ---- the edge: a row of small lamps that run along the line one after the other, and over them northern lights: folds of thin rays with a hard hem
  // below that die away upwards. It covers nothing: one sees the field behind it, which is where one comes out. Every pattern goes whole into 2048 units
  const VEIL_VS = 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
  const RAYS = /* glsl */`
    varying vec3 vW; uniform vec3 uCool, uWarm; uniform float uTime, uShow, uCover; const float Q = 6.2831853 / 2048.0;
    vec3 bulb(float white) { return uCover > 0.0 ? uCool * 0.5 : uCool * 1.6 + white; }      // (dark dots before a white sky)
    float chance(float n) { uint h = uint(int(floor(n * 2.0 + 0.5)) + 65536) * 2654435769u; h ^= h >> 15u; h *= 2246822519u; h ^= h >> 13u; return float(h & 0xffffffu) / 16777216.0; }      // (halves and whole numbers)
    // soft steps between numbers thrown once, n of them round the world (what is finer than two dots, w units, is left out)
    float ray(float s, float n, float k, float w) { float x = s * n / 2048.0, i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(0.5, mix(chance(mod(i, n) + k), chance(mod(i + 1.0, n) + k), f), smoothstep(0.9, 0.35, w * n / 2048.0)); }`;
  const VEIL_FS = RAYS + /* glsl */`
    uniform float uMid, uAlong;
    void main() {
      vec3 to = vW - cameraPosition; float d = length(to), k = uShow * smoothstep(430.0, 120.0, d) * smoothstep(5.0, 60.0, d); if (k < 0.003) discard;
      float t = uTime, w = max(fwidth(vW.x) + fwidth(vW.z), 1e-3), side = uAlong > 0.5 ? to.x : to.z, deep = max(abs(uAlong > 0.5 ? to.z : to.x), 1.0), s = uAlong > 0.5 ? vW.x : vW.z, all = 0.0; vec3 c = vec3(0.0);
      // three sheets one behind the other: they slide past each other when one flies along them
      for (int i = 0; i < 3; i++) {
        float n = float(i), far = n * 26.0 / deep, x = s + side * far, y = vW.y + to.y * far - uMid, bend = 24.0 * sin(x * Q * 4.0 + t * 0.09 + n * 2.1) + 11.0 * sin(x * Q * 11.0 - t * 0.14 + n * 4.0); x += bend + t * (n - 1.0) * 1.6;
        float hem = y - 26.0 - 0.5 * bend - 9.0 * sin(x * Q * 23.0 + n) + n * 7.0, on = smoothstep(0.42, 0.95, ray(x, 23.0, 40.0 * n, w)), a = on * (0.30 + 0.70 * ray(x, 131.0, 200.0 + n, w)) * (0.42 + 0.58 * ray(x, 397.0, 600.0 + n, w));
        a *= smoothstep(-2.0, 3.5, hem) * exp(-max(hem, 0.0) / (13.0 + 46.0 * on * ray(x, 67.0, 900.0 + n, w))) * (0.44 - 0.09 * n); all += a; c += mix(uCool, uWarm, smoothstep(4.0, 88.0, hem)) * a;
      }
      float n = floor(s / 32.0 + 0.5), px = max(fwidth(s), fwidth(vW.y)), r = max(0.38, 1.25 * px); vec2 v = vec2(s - n * 32.0, vW.y - uMid - 2.0); float lamp = exp(-dot(v, v) / (r * r)), run = pow(max(sin(t * 2.6 - mod(n, 64.0) * 0.7853982), 0.0), 10.0);
      lamp *= 0.30 + 2.6 * run; gl_FragColor = vec4((c + bulb(0.5) * lamp) * k, min(uCover * (all + lamp * 0.5), 0.62) * k);
    }`;
  // ---- the border of height, 128 cells up and down: the same lights as one sees them who stands under them. Folds that run over the sky, each with
  // its own bends, bright only here and there, most of it dark; every ray stands upright, so they all point to where he goes through. The way through
  // them is walked in steps from the hem outwards: what is seen from the side is long and faint, what is seen from below a thin line. The small lamps
  // stand in rows, and rings of them light up one after the other towards the place where he goes through
  const LID_FS = RAYS + /* glsl */`
    #if SF_TIER > 1
    const int STEPS = 20;
    #elif SF_TIER > 0
    const int STEPS = 11;
    #else
    const int STEPS = 6;
    #endif
    void main() {
      vec3 to = vW - cameraPosition; float d = length(to), k = uShow * smoothstep(440.0, 140.0, d) * smoothstep(4.0, 50.0, d); if (k < 0.003) discard;
      vec3 rd = to / d; float t = uTime, up = max(abs(rd.y), 0.16), px = max(length(vec2(fwidth(vW.x), fwidth(vW.z))) * 0.7, 1e-3), wide = sqrt(1.2 + px * px), was = 0.0, l0 = 0.0, n0 = 0.0, all = 0.0; vec3 c = vec3(0.0);
      for (int i = 0; i <= STEPS; i++) {
        float u = float(i) / float(STEPS), h = u * u * 78.0, dh = h - was; vec2 s = vW.xz + rd.xz * (h / up); was = h;
        float x = s.x + 104.0 * sin(s.y * Q * 2.0 + 1.1 * sin(s.y * Q * 5.0 + t * 0.041) + t * 0.023) + 30.0 * sin(s.y * Q * 9.0 - t * 0.052), n = floor(x / 78.76923 + 0.5), m = mod(n, 26.0), g = chance(m + 0.5);
        float l = x - n * 78.76923 - 17.0 * sin(s.y * Q * (5.0 + floor(g * 8.0)) + g * 40.0 + t * 0.06) - 7.0 * sin(s.y * Q * (19.0 + floor(g * 14.0)) + g * 90.0 - t * 0.10), a = l0, b = l; l0 = l; bool cut = i == 0 || n != n0; n0 = n; if (cut) continue;
        // between two steps the way crosses the fold from a to b: its light is taken as a sum over that way, so no step shows
        if (abs(b - a) < 0.2) { float o = b < a ? -0.1 : 0.1; a -= o; b += o; } float e = 0.85 / wide, core = (tanh(b * e) - tanh(a * e)) / (b - a), soft = 0.055 * exp(-max(b, -b * 3.0) / 9.0);
        float on = smoothstep(0.40, 0.92, ray(s.y, 13.0, 50.0 * m, px)) * step(0.18, chance(m + 70.5)), fine = (0.34 + 0.66 * ray(s.y + 0.2 * x, 211.0, 7.0 * m, px)) * (0.5 + 0.5 * ray(s.y, 577.0, 11.0 * m, px));
        float v = (0.75 * core + soft) * on * fine * exp(-h / (9.0 + 24.0 * on * g)) * (dh / up) * 0.13; c += mix(uCool, uWarm, smoothstep(3.0, 50.0, h)) * v; all += v;
      }
      vec2 s = vW.xz, n = floor(s / 64.0 + 0.5), v = s - n * 64.0; float q = max(fwidth(s.x), fwidth(s.y)), r = max(0.42, 1.25 * q), lamp = exp(-dot(v, v) / (r * r)), run = pow(max(sin(t * 2.6 + length(n * 64.0 - cameraPosition.xz) * 0.022), 0.0), 10.0); lamp *= 0.22 + 1.9 * run;
      gl_FragColor = vec4((c + bulb(0.4) * lamp) * k, min(uCover * (all + lamp * 0.5), 0.62) * k);
    }`;
  // ---- the sparks: a point of light in the colour of its side, never smaller than two dots, gone when the ship itself is large enough to be seen
  const SPARK_VS = /* glsl */`
    attribute vec4 aAt, aTone; varying vec2 vP; varying vec3 vC; uniform float uDot;
    void main() {
      vP = position.xy; vec3 to = cameraPosition - aAt.xyz; vec4 c = projectionMatrix * viewMatrix * vec4(aAt.xyz + to / max(length(to), 1.0) * (aAt.w > 2.0 ? 48.0 : 4.0), 1.0);      // (before the hull, not inside it)
      float d = max(c.w, 0.1), px = clamp(aAt.w * projectionMatrix[1][1] / (d * uDot), 2.1, aAt.w > 4.0 ? 20.0 : 9.0); vC = aTone.rgb * aTone.a; gl_Position = c + vec4(position.xy * px * uDot * d * vec2(projectionMatrix[0][0] / projectionMatrix[1][1], 1.0), 0.0, 0.0); if (c.w < 1.0) gl_Position = vec4(9.0, 9.0, 0.0, 1.0); }`;
  const SPARK_FS = 'varying vec2 vP; varying vec3 vC; void main() { float r = dot(vP, vP), h = exp(-r * 7.0) + 0.22 * exp(-abs(vP.y) * 16.0) * (1.0 - min(1.0, abs(vP.x))); gl_FragColor = vec4(mix(vC, vec3(dot(vC, vec3(0.5))), exp(-r * 30.0) * 0.6) * h, 0.0); }';
  const MAX = 96, FAR = SF.SPACE_VEIL = 440 /* units: how far off the lights at the edge are seen at all */, FOE = [2.6, 0.55, 0.22], FRIEND = [0.40, 1.5, 2.1], MUST = [3.0, 1.35, 0.25];
  class SpaceMarks {
    constructor(gfx, row) {
      this.gfx = gfx; this.scene = gfx.fxScene; const quad = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], ix = [0, 1, 2, 0, 2, 3], put = (g, m, o) => { const e = new THREE.Mesh(g, m); e.frustumCulled = false; e.renderOrder = o; e.visible = false; this.scene.add(e); return e; }, mat = (uniforms, vertexShader, fragmentShader, depthTest) => new THREE.ShaderMaterial(Object.assign({ uniforms, vertexShader, fragmentShader, depthTest, extensions: { derivatives: true } }, ADD));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(quad, 3)); g.setIndex(ix);
      this.ring = put(g, mat({ uAt: u(new THREE.Vector3()), uR: u(1), uTone: u(new THREE.Vector4()), uSpin: u(0) }, RING_VS, RING_FS, false), 9); this.ringA = 0; this.at = new THREE.Vector3(); this.spin = 0;
      const wide = new THREE.PlaneGeometry(2048, 900), cool = row.veil ? row.veil[0] : [0.10, 0.42, 0.62], warm = row.veil ? row.veil[1] : [0.34, 0.20, 0.62], V = new THREE.Vector3().fromArray(cool), W = new THREE.Vector3().fromArray(warm);
      this.veil = [0, 1].map((k) => { const m = put(wide, mat({ uCool: u(V), uWarm: u(W), uTime: gfx.U.uTime, uMid: u(row.dust.y), uAlong: u(k), uShow: u(1), uCover: u(row.veil ? row.veil[2] : 0) }, VEIL_VS, VEIL_FS, true), 1); if (!k) m.rotation.y = Math.PI / 2; return m; }); const lid = put(new THREE.PlaneGeometry(1200, 1200), mat({ uCool: u(V), uWarm: u(W), uTime: gfx.U.uTime, uShow: u(1), uCover: u(row.veil ? row.veil[2] : 0) }, VEIL_VS, LID_FS, true), 1); lid.rotation.x = -Math.PI / 2; this.veil.push(lid);
      const s = new THREE.InstancedBufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(quad, 3)); s.setIndex(ix); this.A = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.T = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); for (const a of [this.A, this.T]) a.setUsage(THREE.DynamicDrawUsage); s.setAttribute('aAt', this.A); s.setAttribute('aTone', this.T); this.uDot = u(0.002);
      this.sparks = put(s, mat({ uDot: this.uDot }, SPARK_VS, SPARK_FS, true), 3);
    }
    // s: home: { list: the motherships of the pilot's side, call: he may dock, so their beacon flashes twice every two seconds: that is how one finds her among the stars }
    // s: { show, danger: { t, x, y, z (cells), r (units) } | null, edge: { x, y } (cells) | null, air: contacts (sf_main.js airContacts), pixels }
    update(app, camera, dt, s) {
      const p = camera.position, near = (v, c) => c + wrap(v - c), D = s.show ? s.danger : null, R = this.ring.material.uniforms; this.ringA += ((D ? 1 : 0) - this.ringA) * Math.min(1, dt * (D ? 16 : 15)); this.ring.visible = this.ringA > 0.02;
      if (D) { const x = near(SF.sx(D.x), p.x), y = D.z * C, z = near(SF.sz(D.y), p.z), k = this.ringA < 0.1 || Math.abs(x - this.at.x) + Math.abs(z - this.at.z) > 40 ? 1 : Math.min(1, dt * 14); this.at.set(this.at.x + (x - this.at.x) * k, this.at.y + (y - this.at.y) * k, this.at.z + (z - this.at.z) * k); this.t = D.t; this.size = D.r; } if (this.ring.visible) { const t = this.t, red = t < 0.95, beat = 0.72 + 0.28 * Math.sin((this.spin += dt * (red ? 26 : 13))); R.uAt.value.copy(this.at); R.uR.value = this.size * (1.05 + 0.55 * Math.min(1, t / 2)); R.uSpin.value = this.spin * 0.02; R.uTone.value.set(...(red ? [3.0, 0.42, 0.16] : [2.2, 1.15, 0.22]), this.ringA * beat * Math.min(1, 0.25 + t * 2.2)); }
      { const want = s.edgeA === undefined ? 1 : s.edgeA; this.edgeA = this.edgeA === undefined ? want : this.edgeA + (want - this.edgeA) * Math.min(1, dt * 1.6); for (const V of this.veil) V.material.uniforms.uShow.value = this.edgeA; }      // (it goes and comes slowly)
      for (const k of [0, 1]) { const V = this.veil[k], E = s.show && this.edgeA > 0.01 && s.edge; V.visible = !!E; if (!E) continue; const at = k ? near(SF.sz(E.y), p.z) : near(SF.sx(E.x), p.x); V.position.set(k ? p.x : at, V.material.uniforms.uMid.value, k ? at : p.z); if (Math.abs(at - (k ? p.z : p.x)) > FAR) V.visible = false; V.updateMatrixWorld(); }
      { const L = this.veil[2], y = p.y < 0 ? -128 * C : 128 * C; if ((L.visible = !!(s.show && s.edge && Math.abs(y - p.y) < FAR))) { L.position.set(p.x, y, p.z); L.updateMatrixWorld(); } }
      let n = 0; if (s.show && s.air) for (const q of s.air) {
        if (n >= MAX || (q.kind !== 'fighter' && q.kind !== 'big' && q.kind !== 'sat' && q.kind !== 'car') || (q.e && SF.isCloaked && SF.isCloaked(q.e))) continue; const big = q.kind !== 'fighter', e = q.e, a = !e || e.born || e.px === undefined ? 1 : app._alpha || 0, at = (v, w) => (e && e.px !== undefined ? (w + ((v - w) | 0) * a) / 16777216 : 0), has = e && e.px !== undefined;      // (between two ticks, as the ships themselves are drawn)
        const x = near(SF.sx(has ? at(e.x, e.px) : q.x), p.x), y = (has ? (e.pz + (e.z - e.pz) * a) / 16777216 : q.z) * C, z = near(SF.sz(has ? at(e.y, e.py) : q.y), p.z), d = Math.hypot(x - p.x, y - p.y, z - p.z), k = Math.min(1, Math.max(0, (d - (big ? 760 : 110)) / (big ? 300 : 130))); if (k <= 0) continue;
        const c = q.friend ? FRIEND : q.must ? MUST : FOE, i = n++ * 4, A = this.A.array, T = this.T.array; A[i] = x; A[i + 1] = y; A[i + 2] = z; A[i + 3] = big ? 2.6 : 0.9; T[i] = c[0]; T[i + 1] = c[1]; T[i + 2] = c[2]; T[i + 3] = k * (big ? 0.8 : 1);
      }
      const H = s.show && s.home; if (H && H.list.length) {
        const t = app.time % 2.2, on = H.call ? Math.exp(-(((t - 0.10) / 0.06) ** 2)) + Math.exp(-(((t - 0.36) / 0.06) ** 2)) : 0; for (const e of H.list) {
          if (n >= MAX) break; const a = e.born || e.px === undefined ? 1 : app._alpha || 0, at = (v, w) => (w === undefined ? v : w + ((v - w) | 0) * a) / 16777216, x = near(SF.sx(at(e.x, e.px)), p.x), y = (e.pz === undefined ? e.z : e.pz + (e.z - e.pz) * a) / 16777216 * C + 16, z = near(SF.sz(at(e.y, e.py)), p.z), d = Math.hypot(x - p.x, y - p.y, z - p.z), k = Math.min(1, Math.max(0, (d - (H.call ? 170 : 760)) / 260)); if (k <= 0) continue;
          const i = n++ * 4, A = this.A.array, T = this.T.array; A[i] = x; A[i + 1] = y; A[i + 2] = z; A[i + 3] = 2.6 + 13 * on; T[i] = 0.55 + 1.1 * on; T[i + 1] = 1.5 + on; T[i + 2] = 2.1; T[i + 3] = k * (0.7 + 2.2 * on);
        }
      }
      this.sparks.geometry.instanceCount = n; this.sparks.visible = n > 0; this.uDot.value = 2 / (s.pixels || 1080); if (n) this.A.needsUpdate = this.T.needsUpdate = true;
    }
    dispose() { for (const m of [this.ring, ...this.veil, this.sparks]) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); } }
  }
  SF.SpaceMarks = SpaceMarks;
})(typeof window !== 'undefined' ? window : globalThis);
