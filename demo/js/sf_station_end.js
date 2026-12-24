// sf_station_end.js — SF.StationWreck: how a station of the SPACE set comes apart, piece by piece while it lives and all of it when it dies. invented look: the
// simulation takes the station and throws five sections of its own; they stay unseen here (sf_station_view.js), what one sees are the pieces of our models with ways of
// their own. Reads the game, writes nothing of it (CONTRACTS C23); Math.random only. The blasts are those of sf_blasts.js.
//
//   0.00 s   the lamps fail, only the heart still burns
//   0.12     blasts run round the ring (or from wing to wing) from the side of the last hit, both ways; every piece of it breaks loose
//   0.70     the ends of the mast go, one after the other; the heart draws in its light and grows white
//   1.90     the heart goes up: a star for a moment, a shell of torn gas that flies outwards, two jets along the mast. Hub, mast and keep part
//   2.6 ..   the keep loses its towers, small blasts eat on; torn edges glow for half a minute, the pieces drift apart and stay until nobody looks
//
// Used by sf_station_view.js: new SF.StationWreck(view)   .off(p, i, M, v)  one piece leaves a living station   .die(p, m, o)  the end   .draw(dt)   .hides(name, m, key)
(function (root) {
  'use strict';
  const SF = root.SF, TAU = Math.PI * 2, C = SF.CELL, SC = SF.MODEL_SCALE || 0.5, HEART = 1.9, rnd = Math.random, spread = (k) => (Math.random() - 0.5) * 2 * k, V3 = () => new THREE.Vector3();
  const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  // which pieces hold together, by the names of the parts (sf_models_space.js), and the place where such a piece was torn off: a point and a way out of it (model units,
  // in the frame of the part)
  const KIND = { homes: 'ring', green: 'ring', works: 'ring', blade: 'ring', tongue: 'ring', hubA: 'hub', hubB: 'hub', dock: 'hub', mount: 'hub', turret: 'hub', shieldA: 'hub', shieldB: 'hub', cannon: 'hub', neck: 'neck', heartWell: 'neck', keep: 'keep', donjon: 'keep', tower: 'tower', vat: 'tower', spur: 'tower', mast: 'mast', spire: 'mast', arm: 'arm', sea: 'arm', leaf: 'arm', fire: 'arm', star: 'arm', horn: 'arm', gear: 'tooth', fang: 'tooth', claw: 'tooth' };
  const WOUND = { homes: [59, 28, 0, 15], green: [59, 28, 0, 15], works: [59, 28, 0, 15], blade: [44, 28, 0, 0], hubA: [22, 25, 0, 0], shieldA: [24, 27, 0, 0], keep: [0, -14, 0, 0], donjon: [0, -14, 0, 0], mast: [0, 38, 0, 0], spire: [0, 44, 0, 0], tower: [-5, -34, 0, 0], vat: [-5, -34, 0, 0], spur: [22, -34, 0, 0], arm: [15, 72.5, 0, 0], horn: [14, 74, 0, 0], sea: [15, 72.5, 0, 0], leaf: [15, 72.5, 0, 0], fire: [15, 72.5, 0, 0], star: [15, 72.5, 0, 0] };
  // where a torn piece of a living station burns: radius, height, angle (degrees), and how far out its flame points
  const FLAME = { homes: [67, 29, 7.5], green: [67, 29, 7.5], works: [67, 29, 7.5], tower: [7.5, -38, 28], vat: [6, -34, 0], arm: [28.5, 72.5, 0], sea: [27, 72.5, 0], leaf: [27, 72.5, 0], fire: [27, 72.5, 0], star: [27, 72.5, 0], dock: [73, 24, 0], blade: [50, 28, 21], horn: [32, 74, 0], fang: [16, 2, 0], claw: [16, 4, 0], spur: [27, -50, 0] };
  SF.STATION_FLAME = FLAME; SF.STATION_KIND = KIND;

  const SHELL_VS = /* glsl */`
    uniform sampler2D uMacro; uniform vec4 uShell; varying vec3 vN, vW; varying float vR;
    float lump(vec3 n, float s) { vec3 p = abs(n); p /= p.x + p.y + p.z; return textureLod(uMacro, n.yz * s, 4.0).r * p.x + textureLod(uMacro, n.zx * s + 0.37, 4.0).r * p.y + textureLod(uMacro, n.xy * s + 0.71, 4.0).r * p.z; }
    void main() { vN = normalize(position); float t = uShell.w, l = lump(vN, 0.21) * 0.65 + lump(vN.zxy, 0.6) * 0.35; vR = l; vec4 w = modelMatrix * vec4(position * (1.0 + (l - 0.5) * 1.5 * (0.4 + 0.6 * t)), 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
  const SHELL_FS = /* glsl */`
    uniform sampler2D uMacro; uniform vec4 uShell; varying vec3 vN, vW; varying float vR;                 // uShell: colour, moment 0..1
    void main() {
      vec3 n = normalize(vN), to = cameraPosition - vW, V = normalize(to); float t = uShell.w, f = 1.0 - abs(dot(n, V)), o = 1.0 - t;
      // threads of gas: the seams of a slow noise, bent by a slower one, stretched along the way out. Three plain lookups along the axes, no seam and no pole
      vec3 w = n + (textureLod(uMacro, n.xy * 0.31 + n.z * 0.17, 3.0).rga - 0.5) * 0.7, p = abs(n); p /= p.x + p.y + p.z; float s = 0.42 + 0.2 * o;
      float a = textureLod(uMacro, w.yz * s, 2.5).r * p.x + textureLod(uMacro, w.zx * s + 0.37, 2.5).r * p.y + textureLod(uMacro, w.xy * s + 0.71, 2.5).r * p.z, b = textureLod(uMacro, w.yz * s * 2.7, 2.5).a * p.x + textureLod(uMacro, w.zx * s * 2.7, 2.5).a * p.y + textureLod(uMacro, w.xy * s * 2.7, 2.5).a * p.z;
      a = 1.0 - min(abs(a - 0.5) * (6.0 + 7.0 * t), 1.0); b = 1.0 - min(abs(b - 0.5) * 5.0, 1.0); float web = a * a * a * (0.35 + 1.3 * b * b) * smoothstep(0.36 + 0.10 * t, 0.62, vR + 0.10 * o), rim = pow(f, 2.2) * (1.0 - smoothstep(0.62, 0.99, f));      // (nothing at the very edge: gas has none)
      float k = (web * (0.05 + 2.6 * rim) + 0.16 * rim * o * o) * o * o * smoothstep(10.0, 90.0, length(to)); vec3 c = mix(uShell.rgb, vec3(1.0, 0.93, 0.84) * dot(uShell.rgb, vec3(0.45)), o * o * o * 0.7);
      gl_FragColor = vec4(c * k * 5.0, 0.0);
    }`;

  class StationWreck {
    constructor(view) {
      this.view = view; this.bodies = []; this.ends = []; this.known = new Map(); this._m = new THREE.Matrix4(); this._n = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = V3(); this._w = V3(); this._u = V3(); this.one = new THREE.Vector3(1, 1, 1);
      this.mat = new THREE.ShaderMaterial({ uniforms: SF.gfx.sharedUniforms({ uMacro: { value: SF.gfx.tex.macro }, uShell: { value: new THREE.Vector4(1, 0.5, 0.2, 0) } }), vertexShader: SHELL_VS, fragmentShader: SF.gfx.GLSL_COMMON + SHELL_FS, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, side: THREE.DoubleSide });
      this.shell = new THREE.Mesh(new THREE.SphereGeometry(1, 72, 48), this.mat); this.shell.visible = false; this.shell.frustumCulled = false; this.shell.name = 'station:shell'; view.glass.add(this.shell); if (SF.gfx.early) SF.gfx.early(this.mat, { fx: true });
    }
    sound(id, x, y, z, o) { const A = SF.app && SF.app.audio; if (A && A.play) A.play(id, Object.assign({ cell: { x: SF.wrap(-x / C), y: SF.wrap(z / C), z: y / C } }, o)); }
    shake(k, d) { const c = SF.app && SF.app.chase; if (c && c.shake) c.shake(Math.max(0.1, k - d / 60)); }
    // ---- one body: the pieces L = [[plan entry, its index]] that fly as one; m = the matrix of the station, s = its state (aim, turn)
    body(p, L, m, s, seed, kind) {
      const b = { p, kind, seed, L: L.map(([q, i]) => ({ q, i, M: this.view._place(q, s, m, new THREE.Matrix4()).clone() })), c: V3(), v: V3(), w: 0, axis: V3().set(spread(1), spread(1), spread(1)).normalize(), rot: new THREE.Quaternion(), t: 0, loose: false, r: 0, heat: 0, pop: 0, wound: null };
      let n = 0; for (const h of b.L) { const mid = p.mid[h.q.part]; this._v.set(mid.x, mid.y, mid.z).applyMatrix4(h.M); b.c.add(this._v); n++; b.r = Math.max(b.r, mid.r); } b.c.multiplyScalar(1 / n); this._n.makeTranslation(-b.c.x, -b.c.y, -b.c.z); for (const h of b.L) h.M.premultiply(this._n);
      const q = b.L[0], w = WOUND[q.q.part]; if (w) b.wound = V3().set(Math.sin(w[3] * 0.01745) * w[0] * SC, w[1] * SC, Math.cos(w[3] * 0.01745) * w[0] * SC).applyMatrix4(q.M); this.bodies.push(b); return b;
    }
    // it breaks loose: its way (units a second), its turn (radians a second), and the blast that does it
    free(b, v, w, size, o, spin) {
      if (b.loose) return; b.loose = true; b.on = null; b.t = 0; b.heat = 1; b.v.copy(v); b.w = w; if (spin) { const x = b.c.x - o.x, z = b.c.z - o.z; b.v.x += z * spin * 0.62; b.v.z -= x * spin * 0.62; b.axis.set(spread(0.35), Math.sign(spin), spread(0.35)).normalize(); b.w += Math.abs(spin) * 0.6; }      // (thrown off a turning thing: along the edge, and it turns on)
      b.pop = 0.6 + rnd() * 1.6; if (size) this.blast(b, b.wound, size, b.v);
      if (size && b.r > 5) this.sound('big.tear', b.c.x, b.c.y, b.c.z, { near: 7, minGap: 0.30, maxSame: 2, rate: Math.max(0.72, 1.12 - b.r / 90) * (0.95 + rnd() * 0.10), db: -1 }); }      // (the larger the piece the deeper it groans)
    blast(b, at, size, v) {
      const fx = this.view.fx; if (!fx) return; const a = at ? this._w.copy(at).applyQuaternion(b.rot).add(b.c) : this._w.copy(b.c), x = a.x, y = a.y, z = a.z, D = fx.far(x, y, z), W = fx.world(); if (D > 1500) return;
      fx.spawnExplosion(x, y, z, size, D < 700, { dir: [v.x * 0.8, v.y * 0.8, v.z * 0.8], iron: true }); fx.spawnFlashLight(x, y, z, 70 + 60 * size, W.light[0], W.light[1], W.light[2], 4, 0.35); fx.sparks(x, y, z, fx.fire ? 14 : 5, 34, 0.34, [9, 4.2, 1.0], 1.1);
      this.sound(size > 0.8 ? 'exp.l' : 'big.inner', x, y, z, { near: 5, minGap: 0.07, maxSame: 4, rate: 0.9 + rnd() * 0.2 });
    }
    // a piece leaves a living station
    off(p, q, i, m, s, seed, side) {
      const b = this.body(p, [[q, i]], m, s, seed, 'piece'), o = this._u.set(m.elements[12], m.elements[13], m.elements[14]), v = V3().copy(b.c).sub(o); v.normalize().multiplyScalar(5 + rnd() * 4); v.y += spread(2.5); this.free(b, v, 0.05 + rnd() * 0.12, 1.0, o, s.spin || 0); this.shake(0.5, this.view.fx ? this.view.fx.far(b.c.x, b.c.y, b.c.z) / C : 60); return b;
    }
    // ---- the end. o: { side, seed, state, v: [x, y, z] its own way, from: a point (scene) where the last shot came from }
    die(p, m, o) {
      const S = p.S, s = o.state || { aim: [0.6, -0.4], off: [] }, E = { p, m: m.clone(), t: 0, side: o.side, seed: o.seed, heart: V3().set(0, S.core.kind === 'ball' ? S.core.y * SC : (S.core.y0 + S.core.y1) / 2 * SC, 0).applyMatrix4(m), up: V3().set(0, 1, 0).transformDirection(m), v: V3().fromArray(o.v || [0, 0, 0]), jobs: [], sets: {}, blown: false, spark: 0, spin: s.spin || 0, all: [] }, G = {};
      S.plan.forEach((q, i) => { if (s.off && s.off[i]) return; const k = KIND[q.part] || 'hub', a = q.at && !q.yaw ? Math.atan2(q.at[0], q.at[2]) : q.yaw || 0, key = k === 'hub' ? 'hub' + (Math.round(a / (Math.PI / 2)) & 3) : k === 'ring' && q.part === 'tongue' ? 'ring:' + q.yaw : k === 'ring' && q.part === 'blade' ? 'ring:' + q.yaw : k === 'neck' || k === 'keep' || k === 'mast' ? k : k + i; (G[key] = G[key] || []).push([q, i]); });
      for (const k in G) { const kind = k.replace(/[:\d.-].*$/, ''), b = this.body(p, G[k], m, s, o.seed, kind); (E.sets[kind] = E.sets[kind] || []).push(b); E.all.push(b); }
      const at = (t, fn) => E.jobs.push([t, fn]), H = E.heart, out = (b, k, up) => { const v = V3().copy(b.c).sub(H), y = v.dot(E.up); v.addScaledVector(E.up, -y).normalize().multiplyScalar(k); return v.addScaledVector(E.up, up).add(E.v); };
      // round the ring from the side the shot came from
      const f = o.from ? V3().copy(o.from).sub(H) : V3().set(spread(1), 0, spread(1)), ring = (E.sets.ring || []).map((b) => { const v = V3().copy(b.c).sub(H); return [b, Math.abs(Math.atan2(v.x * f.z - v.z * f.x, v.x * f.x + v.z * f.z))]; }).sort((x, y) => x[1] - y[1]), few = ring.length < 6;
      ring.forEach(([b], n) => at(0.12 + n * (few ? 0.26 : 0.095), () => this.free(b, out(b, (few ? 5 : 6) + rnd() * 3.5, spread(2.6)), 0.05 + rnd() * 0.2, few ? 1.25 : 0.85 + rnd() * 0.3, H, E.spin)));
      (E.sets.arm || []).forEach((b, n) => at(0.70 + n * 0.25, () => this.free(b, out(b, 6 + rnd() * 4, 2 + rnd() * 3), 0.1 + rnd() * 0.25, 0.8, H, E.spin)));
      for (let n = 0; n < 5; n++) at(0.25 + n * 0.3, () => { const b = (n & 1 ? E.sets.mast : E.sets.keep || [])[0]; if (b) { const h = b.L[0], w = p.mid[h.q.part]; this._v.set(w.x + spread(w.r * 0.4), w.y + spread(w.r * 0.45), w.z + spread(w.r * 0.4)).applyMatrix4(h.M); this.blast(b, V3().copy(this._v), 0.5 + rnd() * 0.3, E.v); } });
      at(HEART, () => this.nova(E));
      for (const [k, sp, up, w, size] of [['hub', 10, 1.5, 0.22, 1.3], ['tooth', 24, 3, 1.3, 0], ['mast', 1.5, 9, 0.16, 1.2], ['keep', 1.0, -5.5, 0.10, 1.2]]) (E.sets[k] || []).forEach((b, n) => at(HEART + 0.02 + n * 0.03, () => this.free(b, out(b, sp * (0.8 + 0.5 * rnd()), up * (0.8 + 0.5 * rnd()) + (k === 'hub' ? spread(4) : 0)), w * (0.7 + 0.7 * rnd()), size * (0.85 + 0.3 * rnd()), H, E.spin)));
      // the towers go with the keep until they break off
      at(HEART + 0.03, () => { const K = (E.sets.keep || [])[0]; if (K) for (const b of E.sets.tower || []) if (!b.loose) { const q = K.rot.clone().invert(); b.on = { K, c: b.c.clone().sub(K.c).applyQuaternion(q), q: q.multiply(b.rot) }; } });
      (E.sets.tower || []).forEach((b, n) => at(HEART + 0.75 + n * 0.85 + rnd() * 0.3, () => { const K = (E.sets.keep || [])[0], v = out(b, 5 + rnd() * 3, 0); if (K) v.add(K.v).sub(E.v); this.free(b, v, 0.1 + rnd() * 0.25, 0.95); }));
      // small blasts eat on for some seconds
      for (let n = 0, t = HEART + 0.5; n < 16; n++, t += 0.18 + rnd() * 0.32 + n * 0.05) at(t, () => { const L = this.bodies.filter((b) => b.p === p && b.r > 6 && b.t < 12), b = L[(rnd() * L.length) | 0]; if (b) this.blast(b, V3().set(spread(b.r * 0.5), spread(b.r * 0.5), spread(b.r * 0.4)), 0.32 + rnd() * 0.45, b.v); });
      E.jobs.sort((x, y) => x[0] - y[0]); this.ends.push(E); this.sound('big.groan', H.x, H.y, H.z, { near: 6, maxSame: 1, db: -4 }); this.sound('big.heart', H.x, H.y, H.z, { near: 11, maxSame: 1 }); return E;      // (the sound of the heart is as long as HEART)
    }
    // the heart goes up
    nova(E) {
      E.blown = true; const fx = this.view.fx, H = E.heart, x = H.x, y = H.y, z = H.z; for (const b of E.sets.neck || []) { const i = this.bodies.indexOf(b); if (i >= 0) this.bodies.splice(i, 1); }
      for (const b of this.bodies) if (b.loose && b.p === E.p && b.kind !== 'piece') { const v = this._v.copy(b.c).sub(H), l = v.length() || 1; b.v.addScaledVector(v, 8 / l); b.w *= 1.2; } if (!fx) return;
      const D = fx.far(x, y, z), close = Math.min(1, Math.max(0.2, D / 260)) * (fx.calm() ? 0.3 : 1), W = fx.world(), T = SF.FX.TYPE, L = E.side ? [0.45, 0.80, 1.0] : [1.0, 0.34, 0.14], n = [0.4, 1, 1.7][fx.fire];
      fx.add(x, y, z, { s0: 210, s1: 60, life: 0.42, c: [9 * close, 8.6 * close, 8 * close], type: T.STAR }); fx.add(x, y, z, { s0: 330, s1: 520, life: 0.9, c: L.map((v) => v * 1.7 * close), type: T.GLOW }); fx.add(x, y, z, { s0: 90, s1: 40, life: 1.2, c: [5 * close, 3.6 * close, 2.4 * close], type: T.GLOW });
      fx.spawnFlashLight(x, y, z, 620, 1, 0.95, 0.88, 9 * close, 0.55); fx.spawnFlashLight(x, y, z, 460, L[0], L[1], L[2], 6, 2.6);
      fx.spawnExplosion(x, y, z, 3.4, true, { iron: true }); for (let i = 0; i < 6; i++) fx.later(0.05 + i * 0.07, () => { const a = i / 6 * TAU + rnd() * 0.5, r = 16 + 10 * rnd(); fx.spawnExplosion(x + Math.cos(a) * r, y + spread(14), z + Math.sin(a) * r, 1.4 + rnd() * 0.7, i & 1, { dir: [Math.cos(a) * 26, spread(12), Math.sin(a) * 26], iron: true }); });
      // the jets along the mast, and pieces on fire in all directions
      for (const s of [-1, 1]) fx.emit(1.1, 60 * n, (t) => { const u = E.up, k = (62 + rnd() * 50) * (1 - 0.55 * t) * s; fx.add(x + u.x * s * 5, y + u.y * s * 5, z + u.z * s * 5, { v: [u.x * k + spread(6), u.y * k + spread(6), u.z * k + spread(6)], s0: 5, s1: 20 + rnd() * 10, life: 0.9 + rnd() * 0.6, c: W.smoke.map((v) => v * 0.35), a: 0.8, drag: 0.7, heat: 1.35, cool: 0.8 }); });
      for (let i = 0, m = Math.round(15 * n); i < m; i++) { const a = rnd() * TAU, e = Math.asin(spread(1)), u = 42 + rnd() * 62, c = Math.cos(e), d = fx.crumb(x, y, z, Math.cos(a) * c * u, Math.sin(e) * u, Math.sin(a) * c * u, 0.9 + rnd() * 1.6, 1); if (d) { d.iron = true; d.trail = 1; d.life = 3.6 + rnd() * 1.6; } }
      fx.splinters(x, y, z, 3.2, Math.round(60 * n), null, false); fx.spawnDebrisBurst(x, y, z, Math.round(26 * n), 2.4, 1, true);
      // thin gas that is left of it and glows for a while
      for (let i = 0, m = Math.round(20 * n); i < m; i++) { const a = rnd() * TAU, e = Math.asin(spread(1)), u = 9 + rnd() * 17, c = Math.cos(e); fx.add(x + Math.cos(a) * c * 9, y + Math.sin(e) * 7, z + Math.sin(a) * c * 9, { v: [Math.cos(a) * c * u, Math.sin(e) * u * 0.7, Math.sin(a) * c * u], s0: 24, s1: 66 + rnd() * 34, life: 2.6 + rnd() * 2.6, c: W.smoke.map((v) => v * 0.16), a: 0.20, drag: 0.22, heat: 0.92, cool: 3.2 + rnd() * 2, fin: 0.05, f0: 0.3 }); }
      E.shell = 0; this.shake(1.25, D / C); this.sound('big.nova', x, y, z, { near: 18, maxSame: 2 }); this.sound('exp.rock', x, y, z, { near: 12, maxSame: 2, rate: 0.6 }); const A = SF.app && SF.app.audio; if (A && A.playExplosion) A.playExplosion(D / C * 1.2, 2);
    }
    // before it goes: light runs into the heart, beams break out of it
    charge(E, dt) {
      const fx = this.view.fx; if (!fx || !(dt > 0)) return; const H = E.heart, k = ss(0.6, HEART, E.t), L = E.side ? [0.55, 0.85, 1.0] : [1.0, 0.42, 0.16], T = SF.FX.TYPE, u = E.up, j = 0.75 + 0.25 * rnd();
      fx.add(H.x, H.y, H.z, { s0: (14 + 74 * k * k) * j, life: 1e-4, c: L.map((v) => v * (0.8 + 3.2 * k) * 0.8 + 1.2 * k * k), type: T.GLOW, seed: 0 }); fx.glow(H.x, H.y, H.z, 60 + 150 * k, L[0], L[1], L[2], 2 + 9 * k * k * j);
      for (E.spark += dt * (20 + 170 * k) * [0.4, 1, 1.6][fx.fire]; E.spark >= 1; E.spark--) { const a = rnd() * TAU, e = Math.asin(spread(1)), r = 34 + 40 * rnd(), c = Math.cos(e), x = Math.cos(a) * c * r, y = Math.sin(e) * r, z = Math.sin(a) * c * r, t = 0.30 + 0.25 * rnd(); fx.add(H.x + x, H.y + y, H.z + z, { v: [-x / t, -y / t, -z / t], s0: 0.5, s1: 0.2, life: t * 0.95, c: L.map((v) => v * 7), type: T.SPARK, grav: 0, drag: 0 }); }
      if (k > 0.35) { const l = 40 + 190 * (k - 0.35), w = 2 + 9 * (k - 0.35) * j; for (const s of [-1, 1]) fx.spawnBeam(H.x, H.y, H.z, H.x + u.x * l * s, H.y + u.y * l * s, H.z + u.z * l * s, w, L[0] * 2, L[1] * 2, L[2] * 2, 1e-4, 0.8 * k, 3); }
    }
    draw(dt) {
      const V = this.view, cam = V.cam, fx = V.fx; for (let i = this.ends.length - 1; i >= 0; i--) {
        const E = this.ends[i]; E.t += dt; if (dt > 0) { E.spin *= Math.exp(-dt * 0.35); this._q.setFromAxisAngle(this._u.set(0, 1, 0), E.spin * dt); for (const b of E.all) if (!b.loose && !b.on) { b.c.sub(E.heart).applyQuaternion(this._q).add(E.heart); b.rot.premultiply(this._q); } }      // it turns on while it dies
        while (E.jobs.length && E.jobs[0][0] <= E.t) E.jobs.shift()[1](); if (!E.blown) this.charge(E, dt); if (!E.blown || E.t < HEART + 0.05) { this._m.copy(E.m); V._put(E.p.core, this._m, 2 * 100, E.seed); }
        if (E.shell !== undefined) { E.shell += dt / 1.9; const k = Math.min(1, E.shell), r = 10 + 140 * (1 - Math.pow(1 - k, 2.0)), S = this.shell; S.visible = k < 1; S.position.set(cam.x + SF.wrapUnits(E.heart.x - cam.x), E.heart.y, cam.z + SF.wrapUnits(E.heart.z - cam.z)); S.scale.setScalar(r); const c = E.side ? [0.28, 0.66, 1.0] : [1.0, 0.27, 0.07], calm = fx && fx.calm() ? 0.5 : 1; this.mat.uniforms.uShell.value.set(c[0] * calm, c[1] * calm, c[2] * calm, k); if (k >= 1) E.shell = undefined; }
        if (E.t > 25 && !E.jobs.length) { this.ends.splice(i, 1); }
      }
      const W = fx ? fx.world() : null; for (let i = this.bodies.length - 1; i >= 0; i--) {
        const b = this.bodies[i]; b.t += dt; if (b.on) { const K = b.on.K; b.c.copy(b.on.c).applyQuaternion(K.rot).add(K.c); b.rot.copy(K.rot).multiply(b.on.q); } if (b.loose && dt > 0) { b.c.addScaledVector(b.v, dt); this._q.setFromAxisAngle(b.axis, b.w * dt); b.rot.premultiply(this._q).normalize(); b.heat = Math.exp(-b.t / 11); const l = b.v.length(); if (l > 2.6) b.v.multiplyScalar(Math.max(2.6 / l, Math.exp(-dt * 0.42))); }      // (thrown hard, then they drift: a wreck stays where it fell)
        const x = cam.x + SF.wrapUnits(b.c.x - cam.x), z = cam.z + SF.wrapUnits(b.c.z - cam.z), d = Math.hypot(x - cam.x, b.c.y - cam.y, z - cam.z); if (b.t > 40 && (d > 1200 || !V.V.ball(x, b.c.y, z, b.r * 1.6)) || b.t > 240) { this.bodies.splice(i, 1); continue; } b.c.x = x; b.c.z = z;
        this._m.compose(b.c, b.rot, this.one); const dmg = b.loose ? 0.70 : 0.45, life = 2 * (b.loose ? 101 + Math.round(24 * Math.min(1, b.t / 2.6)) : 97);
        for (const h of b.L) { this._n.multiplyMatrices(this._m, h.M); const torn = !!b.p.torn[h.q.part], l = V.lod(b.p, d, b.p.mid[h.q.part].r), sd = (b.seed + h.i * 0.173) % 1; V._put(V._item(b.p, h.q.part, torn, l), this._n, life + dmg, sd); V._put(V._item(b.p, h.q.part, torn, Math.min(3, l + 1)), this._n, life + dmg, sd, true); }
        if (b.loose && fx) this.burn(b, d, dt, W);
      }
    }
    // the torn edge of a loose piece: hot at first, a flame that dies down, sparks and crumbs
    burn(b, d, dt, W) {
      const fx = this.view.fx; if (d > 1000 || b.heat < 0.04 || !b.wound) return; const h = b.heat, a = this._w.copy(b.wound).applyQuaternion(b.rot).add(b.c), j = 0.8 + 0.2 * rnd(), k = Math.min(1.4, 0.5 + b.r * 0.05), n = this._u.copy(b.wound).applyQuaternion(b.rot).normalize(), far = d > 420 ? 0.4 : 1;
      fx.add(a.x, a.y, a.z, { s0: (9 + 13 * h) * k * j, life: 1e-4, c: [2.6 * h * j, 0.85 * h * h * j, 0.18 * h * h * j], type: SF.FX.TYPE.GLOW, seed: 0 }); if (d < 420) fx.glow(a.x, a.y, a.z, 16 + 22 * h * k, 1, 0.42 + 0.2 * h, 0.12, 2.6 * h * j); if (!(dt > 0)) return;
      if (rnd() < dt * 26 * h * far) fx.add(a.x + spread(2.5 * k), a.y + spread(2.5 * k), a.z + spread(2.5 * k), { v: [b.v.x + n.x * 9 + spread(3), b.v.y + n.y * 9 + spread(3), b.v.z + n.z * 9 + spread(3)], s0: 2.4 * k, s1: (6 + 4 * rnd()) * k, life: 0.5 + 0.5 * rnd(), c: W.smoke.map((v) => v * 0.3), a: 0.75, drag: 0.5, heat: 0.8 + 0.4 * h, cool: 0.8 });
      if (rnd() < dt * 9 * h * far) fx.sparks(a.x, a.y, a.z, 2, 16, 0.2, [9, 3.6, 0.7], 0.8); if (rnd() < dt * 1.6 * h * far) { const c = fx.crumb(a.x, a.y, a.z, b.v.x + spread(9), b.v.y + spread(9), b.v.z + spread(9), 0.3 + rnd() * 0.6, 0.9); if (c) c.iron = true; }
      if ((b.pop -= dt) < 0 && b.t < 14) { b.pop = 1.1 + rnd() * 2.6 + b.t * 0.3; if (b.r > 5) this.blast(b, V3().set(spread(b.r * 0.5), spread(b.r * 0.5), spread(b.r * 0.5)), 0.24 + 0.022 * b.r * rnd(), b.v); }
    }
    // the simulation's own flying sections of a station that ends here are not drawn: key = one of them, m = where it is
    hides(m, key) { let h = this.known.get(key); if (h === undefined) { const e = m.elements; h = this.ends.some((E) => Math.hypot(SF.wrapUnits(e[12] - E.m.elements[12]), e[13] - E.m.elements[13], SF.wrapUnits(e[14] - E.m.elements[14])) < 120); this.known.set(key, h); if (this.known.size > 200) this.known.delete(this.known.keys().next().value); } return h; }
    clear() { this.bodies.length = this.ends.length = 0; this.known.clear(); this.shell.visible = false; }
    dispose() { this.clear(); this.view.glass.remove(this.shell); this.shell.geometry.dispose(); this.mat.dispose(); }
  }
  // the world repeats every 256 cells: a distance of scene units the short way
  SF.wrapUnits = SF.wrapUnits || ((d) => { const s = 256 * C, h = s / 2; return ((((d + h) % s) + s) % s) - h; });
  SF.StationWreck = StationWreck;
})(window);
