// sf_station_view.js — draws the two stations of the SPACE set (type 34, models: sf_models_space.js). They are put together from pieces every frame, so that rings turn,
// guns follow somebody, and a hurt station comes apart piece by piece: first soot and holes, then the torn piece in the place of the whole one, with a blast.
// Faithful: place, turn, boxes, shields and the five flying sections are the simulation's. invented: everything one sees. Reads the game, never writes it; Math.random only.
//
// Used by sf_bigship_view.js, which asks takes(e) first:   begin(time, fx) .. draw(e, hurt, matrix, side, dt) .. section(r, matrix) .. end()
// Levels: every piece picks its own (SF.PassView.level): 0 only on ULTRA. What throws the shadow is the next coarser one. A station far away is one mesh in one draw.
// The core tells how the station is: calm and blue-white (friend) or deep red (enemy); from a quarter of its shields lost it beats faster and turns amber, near the end it
// flickers red or white-hot. The same light runs in lines over the whole hull: lamps with the program 'life' (sf_kit.js, sf_model_shader.js). SF.lifeLight is that colour for the light they throw.
(function (root) {
  'use strict';
  const SF = root.SF, TAU = Math.PI * 2, C = SF.CELL, SC = SF.MODEL_SCALE || 0.5, HURT = 2;
  const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

  // the column or the ball of the core: threads of fire on four shells round a hot middle, looked through along the eye's ray
  const CORE_VS = /* glsl */`
    attribute vec2 aInst; flat varying vec2 vInst; varying vec3 vL, vW; flat varying vec3 vEye;
    void main() { mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(position, 1.0); vL = position; vW = w.xyz; vInst = aInst; vEye = (inverse(m) * vec4(cameraPosition, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
  const CORE_FS = /* glsl */`
    uniform sampler2D uMacro; uniform vec4 uCore; uniform float uFoe; flat varying vec2 vInst; varying vec3 vL, vW; flat varying vec3 vEye;
    LIFE
    // uCore: radius, y of the middle, 1 = a ball, half its height
    float web(vec2 q, float t, float s) { vec2 w = textureLod(uMacro, q * 0.37 + vec2(t * 0.013, -t * 0.02), 2.0).ra - 0.5; float a = textureLod(uMacro, q + w * 0.16 + vec2(0.0, t * 0.05 * s), 1.0).r, b = textureLod(uMacro, q * 2.1 - w * 0.2 - vec2(t * 0.03, t * 0.09 * s), 1.0).a; a = 1.0 - abs(a * 2.0 - 1.0) * 1.9; b = 1.0 - abs(b * 2.0 - 1.0) * 2.2; return pow(max(a, 0.0), 5.0) * 1.2 + pow(max(b, 0.0), 6.0) * 0.8; }
    void main() {
      float h = floor(vInst.x * 0.5) * 0.01; vec4 life = lifeLamp(uFoe, h, uTime, 0.0); vec3 o = vEye - vec3(0.0, uCore.y, 0.0), d = normalize(vL - vEye), sum = vec3(0.0); float R = uCore.x, sp = 1.0 + 3.0 * h; bool ball = uCore.z > 0.5;
      vec3 hot = mix(life.rgb, vec3(1.0), 0.55); vec3 od = ball ? o : vec3(o.x, 0.0, o.z), dd = ball ? d : vec3(d.x, 0.0, d.z); float A = max(dot(dd, dd), 1e-5), B = dot(od, dd), near = length(od - dd * (B / A)) / R;
      for (int i = 0; i < 4; i++) {
        float s = R * (1.0 - 0.21 * float(i)), q = B * B - A * (dot(od, od) - s * s); if (q < 0.0) break; q = sqrt(q);
        for (int k = 0; k < 2; k++) {
          vec3 p = o + d * ((k == 0 ? -B - q : -B + q) / A); if (!ball && abs(p.y) > uCore.w) continue; vec2 uv = ball ? vec2(atan(p.x, p.z) * 0.159155 * 2.0, asin(clamp(p.y / s, -1.0, 1.0)) * 0.32) : vec2(atan(p.x, p.z) * 0.159155, p.y * 0.045); uv += float(i) * vec2(0.31, 0.17) + vInst.y;
          float n = web(uv, uTime * sp * (1.0 + 0.3 * float(i)), ball ? 0.4 : 1.0); sum += mix(life.rgb, hot, 0.25 * float(i)) * n * (k == 0 ? 1.0 : 0.6) * (0.8 + 0.35 * float(i));
        }
      }
      float mid = exp(-near * near * (ball ? 9.0 : 11.0)), rim = smoothstep(0.55, 1.0, near); sum = sum * 1.15 + mix(hot, life.rgb, 0.4) * mid * 0.85 + life.rgb * (0.10 + rim * 0.35);
      gl_FragColor = vec4(applyAtmosphereFog(sum * (0.45 + 0.95 * life.a) * (ball ? 1.5 : 0.62), vW), 1.0);
    }`;

  class StationView {
    constructor(ships) {
      this.ships = ships; this.group = new THREE.Group(); this.group.name = 'stations'; this.glass = new THREE.Group(); ships.scene.add(this.group); SF.gfx.fxScene.add(this.glass);
      this.items = new Map(); this.plans = new Map(); this.view = null; this.cam = new THREE.Vector3(); this.time = 0; this.fx = null; this.V = new SF.PassView(); this.state = new Map(); this.drawn = 0; this.dt = 0;
      this._m = new THREE.Matrix4(); this._n = new THREE.Matrix4(); this._o = new THREE.Matrix4(); this._v = new THREE.Vector3(); this._w = new THREE.Vector3();
      this.wreck = new SF.StationWreck(this); this.life = new SF.StationLife(this);      // pieces that fly: sf_station_end.js; craft, lanes, lifeboats: sf_station_life.js
      this._off = SF.onPass(ships.scene, (cam, h) => { if (cam.layers.mask & 1 && cam.isPerspectiveCamera) this.V.set(cam, h); });
    }
    // is it one of ours: the SPACE set's type 34
    takes(e) { const G = root.SF_GFXDATA && root.SF_GFXDATA.SPACE; return !!(G && e.rec && (e.rec === G.ships['34'])); }
    mats() {
      if (!this.opaque) { this.opaque = SF.gfx.modelMaterial({ inst: true, emissive: [1.1, 1.05, 0.95] }); this.pane = SF.gfx.modelMaterial({ transparent: true, inst: true, refract: true }); } return this;
    }
    _drop() { this.wreck.clear(); this.life.clear(); for (const it of this.items.values()) for (const h of [...it.meshes, it.shadow]) if (h) { (h.parent || this.group).remove(h); h.geometry.dispose(); h.dispose(); } this.items.clear(); this.plans.clear(); }
    // everything a station can show, built before the first picture
    prepare(name) {
      if (this.plans.has(name)) return this.plans.get(name); this.mats(); const S = SF.STATIONS[name], base = SF.gfx.quality && SF.gfx.quality.models > 1 ? 0 : 1, uses = {}, broken = {}; for (const q of S.plan) { uses[q.part] = (uses[q.part] || 0) + 1; if (q.breaks || S.torn && S.torn.includes(q.part)) broken[q.part] = true; }
      const p = { name, S, base, uses, torn: broken, lamps: {}, mid: {}, whole: [] };
      for (const part in uses) for (const b of broken[part] ? [false, true] : [false]) for (let l = base; l < 4; l++) this._item(p, part, b, l);
      p.whole[3] = this._whole(p, 3); p.whole[2] = this._whole(p, 2); p.core = this._core(p); this.life.prepare(p); this.plans.set(name, p); return p;
    }
    _key(p, part, b, l, shadow) { return p.name + ':' + part + (b ? ':torn:' : ':') + l + (shadow ? ':shadow' : ''); }
    _mesh(geo, mat, max, name, glass, shadow) {
      const g = SF.sameGeometry(geo), m = new THREE.InstancedMesh(g, mat, max), a = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aInst', a); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.count = 0; m.visible = false; m.frustumCulled = false; m.name = name; if (shadow) m.layers.set(1); if (glass) m.renderOrder = -1; (glass ? this.glass : this.group).add(m); return m;
    }
    _entry(key, mb, max, shadow) {
      const G = mb.toGeometry(SC), it = { key, n: 0, max, tris: mb.indices.length / 3, meshes: [], shadow: null }; if (G.opaque) { it.meshes.push(this._mesh(G.opaque, this.opaque, max, key)); if (shadow) it.shadow = this._mesh(G.opaque, this.opaque, max, key + ':shadow', false, true); it.sn = 0; it.box = G.opaque.boundingBox; }
      if (G.translucent) it.meshes.push(this._mesh(G.translucent, this.pane, max, key + ':glass', true)); this.items.set(key, it); return it;
    }
    _item(p, part, b, l) {
      const key = this._key(p, part, b, l); let it = this.items.get(key); if (it) return it; const mb = SF.atLevel(l, () => SF.buildStationPart(p.name, part, b));
      it = this._entry(key, mb, p.uses[part] * 4, l > p.base); if (l === Math.max(1, p.base) && !b || !p.lamps[part + b]) p.lamps[part + b] = (mb.lamps || []).filter((q) => q.power > 0).sort((x, y) => y.power * y.radius - x.power * x.radius);
      if (!p.mid[part]) { const B = it.box; p.mid[part] = { x: (B.min.x + B.max.x) / 2, y: (B.min.y + B.max.y) / 2, z: (B.min.z + B.max.z) / 2, r: Math.hypot(B.max.x - B.min.x, B.max.y - B.min.y, B.max.z - B.min.z) / 2 }; } return it;
    }
    _whole(p, l) { return this._entry(p.name + ':whole:' + l, SF.atLevel(l, () => SF.buildStation(p.name)), 6, true); }
    _core(p) {
      const c = p.S.core, foe = p.S.side ? 0 : 1, T = SF.gfx.tex, h = c.kind === 'ball' ? 0 : (c.y1 - c.y0) / 2, y = c.kind === 'ball' ? c.y : (c.y0 + c.y1) / 2; let geo;
      if (c.kind === 'ball') { geo = new THREE.SphereGeometry(c.r * SC, 40, 28); geo.translate(0, y * SC, 0); } else { geo = new THREE.CylinderGeometry(c.r * SC, c.r * SC, h * 2 * SC, 40, 1, false); geo.translate(0, y * SC, 0); }
      if (!this.coreMat) this.coreMat = {}; const mat = this.coreMat[p.name] || (this.coreMat[p.name] = new THREE.ShaderMaterial({ uniforms: SF.gfx.sharedUniforms({ uMacro: { value: T.macro }, uCore: { value: new THREE.Vector4(c.r * SC, y * SC, c.kind === 'ball' ? 1 : 0, h * SC) }, uFoe: { value: foe } }), vertexShader: CORE_VS, fragmentShader: SF.gfx.GLSL_COMMON + CORE_FS.replace('LIFE', SF.LIFE_GLSL) }));
      const it = { key: p.name + ':core', n: 0, max: 6, tris: geo.index.count / 3, meshes: [this._mesh(geo, mat, 6, p.name + ':core')], shadow: null, light: { x: 0, y: y * SC, z: 0, r: c.r * SC, h: h * SC } }; this.items.set(it.key, it); return it;
    }
    _put(it, m, dmg, seed, shadowOnly) {
      if (shadowOnly) { const s = it.shadow; if (!s || it.sn >= it.max) return; s.setMatrixAt(it.sn, m); const a = s.geometry.getAttribute('aInst').array; a[it.sn * 2] = dmg; a[it.sn * 2 + 1] = seed; it.sn++; return; }
      if (it.n >= it.max) return; const i = it.n++; for (const h of it.meshes) { h.setMatrixAt(i, m); const a = h.geometry.getAttribute('aInst').array; a[i * 2] = dmg; a[i * 2 + 1] = seed; } this.drawn += it.tris;
    }
    begin(time, fx) {
      const G = SF.app && SF.app.game; if (G !== this.game) { this.game = G; this.wreck.clear(); this.life.clear(); this.state.clear(); }      // another battle: nothing is left of the last one
      const Q = SF.gfx.quality && SF.gfx.quality.models > 1 ? 0 : 1; if (fx && Q !== this.finest) { if (this.finest !== undefined) this._drop(); this.finest = Q; }      // ULTRA switched on or off: other levels
      this.dt = fx ? Math.max(0, Math.min(0.1, time - this.time)) : 0; this.time = time; this.fx = fx; if (fx) this.cam.set(fx.cx, fx.cy, fx.cz); for (const it of this.items.values()) { it.n = 0; it.sn = 0; } this.drawn = 0; }
    // the level of a thing of radius r, d away. LOW takes the next simpler one from eight cells on: a sixth of the triangles, and only small things are missed
    lod(p, d, r) { const l = this.V.level(d, r); return Math.max(p.base, Math.min(3, SF.gfx.quality && SF.gfx.quality.models === 0 && d > 64 ? Math.max(2, l) : l)); }
    // the place of a piece in its station
    _place(q, s, m, out) {
      const yaw = (q.yaw || 0) + (q.turn ? (((s.turn || 0) * q.turn) % 1) * TAU : 0) + (q.aim ? s.aim[q.at[0] > 0 ? 0 : 1] : 0), c = Math.cos(yaw), n = Math.sin(yaw), a = q.at, e = this._o.elements; e[0] = c; e[1] = 0; e[2] = -n; e[3] = 0; e[4] = 0; e[5] = 1; e[6] = 0; e[7] = 0; e[8] = n; e[9] = 0; e[10] = c; e[11] = 0; e[12] = a ? a[0] * SC : 0; e[13] = a ? a[1] * SC : 0; e[14] = a ? a[2] * SC : 0; e[15] = 1; return out.multiplyMatrices(m, this._o);
    }
    // how hurt one piece is: soot before it tears; what never tears gets dark late
    _hurt(q, hurt) { if (q.breaks) return hurt >= q.breaks ? 0.52 : ss(q.breaks - 0.34, q.breaks, hurt) * 0.5; return hurt < 0.2 ? 0 : 0.06 + 0.86 * (hurt - 0.2); }
    // one station. hurt 0 .. 1, m = its matrix, seed 0 .. 1, dt = seconds since the last picture (0: standing)
    draw(e, hurt, m, side, seed, dt) {
      const name = SF.stationDesign(side), p = this.prepare(name), cam = this.cam, px = m.elements[12], py = m.elements[13], pz = m.elements[14], dist = Math.hypot(px - cam.x, py - cam.y, pz - cam.z), fx = this.fx, life = HURT * Math.round(hurt * 100);
      let s = this.state.get(e); if (!s || s.name !== name) this.state.set(e, s = { name, torn: p.S.plan.map((q) => !!q.breaks && hurt >= q.breaks), off: p.S.plan.map((q) => !!q.gone && hurt >= q.gone), age: p.S.plan.map(() => 9), aim: [0, 0], turn: this.time }); s.seen = this.time; s.hurt = hurt; s.m = (s.m || new THREE.Matrix4()).copy(m); s.seed = seed; s.side = side;
      // how fast the simulation turns it (radians a second, about 1.2): what leaves it takes that swing along
      { const a = Math.atan2(m.elements[8], m.elements[10]), d = a - s.yaw; if (s.yaw === undefined) s.spin = 0; else if (this.dt > 0) s.spin += (Math.atan2(Math.sin(d), Math.cos(d)) / this.dt - s.spin) * Math.min(1, this.dt * 8); s.yaw = a; s.turn += this.dt; }
      this._put(p.core, m, life, seed); this._light(p, m, hurt, dist, side, seed);
      this.life.draw(e, s, p, m, hurt, side, seed, dist, this.dt);
      const V = this.V, far = V.level(dist, 46) , whole = p.whole[Math.max(2, far)]; if (dist > 330 && far >= 2) { const d = hurt < 0.3 ? 0 : 0.10 + 0.55 * (hurt - 0.3); this._put(whole, m, life + d, seed); this._put(p.whole[3], m, life + d, seed, true); s.far = true; return; } s.far = false;
      // the guns look at whoever looks at them (the enemy's), or sweep the sky
      for (let i = 0; i < 2; i++) { const want = side ? Math.sin(this.time * 0.13 + i * 2 + seed * 9) * 0.9 : this._bear(m, i, cam), d = Math.max(-1.3, Math.min(1.3, want)); s.aim[i] += (d - s.aim[i]) * Math.min(1, dt * 1.6); }
      let lights = 0; const L = p.S.plan, most = p.base ? 6 : 70;
      for (let i = 0; i < L.length; i++) {
        const q = L[i]; if (s.off[i]) continue; const M = this._place(q, s, m, this._m), mid = p.mid[q.part], v = this._v.set(mid.x, mid.y, mid.z).applyMatrix4(M), d = Math.hypot(v.x - cam.x, v.y - cam.y, v.z - cam.z), torn = !!q.breaks && hurt >= q.breaks, dmg = life + this._hurt(q, hurt), sd = (seed + i * 0.173) % 1;
        const l = this.lod(p, d, mid.r); this._put(this._item(p, q.part, torn, l), M, dmg, sd); this._put(this._item(p, q.part, torn, Math.min(3, l + 1)), M, dmg, sd, true);
        if (torn !== s.torn[i]) { s.torn[i] = torn; s.age[i] = 0; if (torn && fx && dist < 900) this._tear(v, m, mid.r, side); }
        if (q.gone && hurt >= q.gone) { s.off[i] = true; if (fx && dist < 900) this.wreck.off(p, q, i, m, s, seed, side); continue; }
        if (torn) { s.age[i] += this.dt; this._flame(q, M, i, s.age[i], d); }
        if (d < 260 && lights < most) lights += this._lamps(p.lamps[q.part + torn], M, hurt, side, d, most - lights);
      }
    }
    _bear(m, i, cam) { const v = this._w.copy(cam).applyMatrix4(this._n.copy(m).invert()), x = (i ? -71.9 : 71.9) * SC, a = Math.atan2(v.x - x, v.z) - (i ? -Math.PI / 2 : Math.PI / 2); return Math.atan2(Math.sin(a), Math.cos(a)); }
    // a torn piece burns: gas on fire blows out of the hole, hard at first, then as long as the station lives. One sees it from thirty cells
    _flame(q, M, i, age, d) {
      const F = SF.STATION_FLAME[q.part], fx = this.fx, dt = this.dt; if (!F || !fx || d > 900) return; const a = F[2] * Math.PI / 180, x = Math.sin(a), z = Math.cos(a), v = this._w.set(x * F[0] * SC, F[1] * SC, z * F[0] * SC).applyMatrix4(M), X = v.x, Y = v.y, Z = v.z, n = v.set(x, 0, z).transformDirection(M), W = fx.world(), R = Math.random;
      const k = (0.62 + 0.75 * Math.exp(-age / 4)) * (0.82 + 0.18 * Math.sin(this.time * 11 + i * 1.7) * Math.sin(this.time * 5.3 + i)), s3 = (u) => (R() - 0.5) * 2 * u, j = 0.8 + 0.2 * R();
      fx.add(X + n.x * 2, Y + n.y * 2, Z + n.z * 2, { s0: Math.max(9 * k, d * 0.035) * j, life: 1e-4, c: [3.0 * j, 1.05 * j, 0.22 * j], type: SF.FX.TYPE.GLOW, seed: 0 }); if (d < 420) fx.glow(X + n.x * 4, Y + n.y * 4, Z + n.z * 4, 30 * k, 1, 0.46, 0.13, 3.2 * j * k); if (!(dt > 0)) return;      // (a still picture keeps its glow)
      for (let c = dt * (d > 420 ? 9 : 26) * [0.5, 1, 1.5][fx.fire] + R(); c >= 1; c--) { const u = (17 + 15 * R()) * k; fx.add(X + s3(1.2), Y + s3(1.2), Z + s3(1.2), { v: [n.x * u + s3(2.4), n.y * u + s3(2.4) + 1.5, n.z * u + s3(2.4)], s0: 2.0 * k, s1: (6 + 4 * R()) * k, life: 0.45 + 0.4 * R(), c: W.smoke.map((v) => v * 0.3), a: 0.85, drag: 0.8, heat: 1.25, cool: 0.75 }); }
      if (d < 500 && R() < dt * 3.2) { fx.sparks(X, Y, Z, 5, 22, 0.22, q.at || F[1] > 60 ? [3.2, 5.5, 9] : [9, 4, 0.9], 0.8); if (R() < 0.3) { const c = fx.crumb(X, Y, Z, n.x * 12 + s3(5), n.y * 12 + s3(5), n.z * 12 + s3(5), 0.25 + 0.4 * R(), 0.9); if (c) c.iron = true; } }
    }
    // the end of a station (sf_wrecks.js, as soon as the simulation has taken it): m = where it was, v = its own way
    die(e, m, v) { const s = this.state.get(e), side = this.ships._side ? this.ships._side(e) : 0, p = this.prepare(s ? s.name : SF.stationDesign(side)); if (!this.fx) this.fx = SF.app && SF.app.fx; this.wreck.die(p, s && s.m || m, { side, seed: s ? s.seed : 0.5, state: s, v: v ? [v.x, v.y, v.z] : null, from: this.cam }); }
    // the lamps of a piece as light, the strongest first
    _lamps(L, M, hurt, side, d, room) {
      if (!L) return 0; let n = 0; const per = Math.min(room, d < 70 ? 14 : d < 140 ? 7 : 3), v = this._w; for (const q of L) {
        if (n >= per) break; v.set(q.at[0] * SC, q.at[1] * SC, q.at[2] * SC).applyMatrix4(M); let c = q.color, k = q.power * 1.7; if (q.lamp >= 128) { const f = SF.lifeLight(side ? 0 : 1, hurt, this.time, (q.lamp % 16) / 16); c = f; k *= f[3]; } else k *= SF.lampLevel(q.lamp, this.time); if (k < 0.02) continue;
        SF.gfx.lights.put(v.x, v.y, v.z, q.radius * SC * 1.5, c[0], c[1], c[2], k); n++;
      } return n;
    }
    // the core throws its colour on everything round it
    _light(p, m, hurt, dist, side, seed) {
      const c = p.core.light, f = SF.lifeLight(side ? 0 : 1, hurt, this.time, 0), a = this._v.set(0, c.y - c.h * 0.8, 0).applyMatrix4(m), k = (0.5 + f[3]) * (side ? 2.6 : 3.4); if (dist > 700) return;
      if (c.h) { const x = a.x, y = a.y, z = a.z, b = a.set(0, c.y + c.h * 0.8, 0).applyMatrix4(m); SF.gfx.lights.put(x, y, z, 34, f[0], f[1], f[2], k, b.x, b.y, b.z); } else SF.gfx.lights.put(a.x, a.y, a.z, 46, f[0], f[1], f[2], k);
    }
    // a piece tears: a blast where it sat, away from the middle
    _tear(v, m, r, side) { const fx = this.fx, x = v.x - m.elements[12], y = v.y - m.elements[13], z = v.z - m.elements[14], l = Math.hypot(x, y, z) || 1, L = SF.BIGSHIP_LIGHT[side]; fx.spawnExplosion(v.x, v.y, v.z, 0.9 + r * 0.03, true, { dir: [x / l * 26, y / l * 26, z / l * 26] }); fx.spawnFlashLight(v.x, v.y, v.z, 90, 1, 0.55, 0.2, 6, 0.4); for (let i = 0; i < 26; i++) fx.add(v.x, v.y, v.z, { v: [x / l * 20 + (Math.random() - 0.5) * 30, y / l * 20 + (Math.random() - 0.5) * 30, z / l * 20 + (Math.random() - 0.5) * 30], s0: 0.35, s1: 0.1, life: 0.6 + Math.random() * 1.2, c: [6, 2.2 + L[2], 0.5 + L[2] * 2], type: 1, grav: 0, drag: 0.4 }); }
    // ---- a flying piece of a dead one: the pieces of its group, all of them torn that can be. r: { name, group }
    section(name, group, m, seed) {
      if (this.wreck.hides(m, seed)) return; const p = this.prepare(name), d = Math.hypot(m.elements[12] - this.cam.x, m.elements[13] - this.cam.y, m.elements[14] - this.cam.z), s = this._dead || (this._dead = { aim: [0.6, -0.4], turn: 0 });
      p.S.plan.forEach((q, i) => { if ((q.group || 0) !== group) return; const M = this._place(q, s, m, this._m), l = this.lod(p, d, 20), it = this._item(p, q.part, !!q.breaks, l); this._put(it, M, 0.62, (seed + i * 0.173) % 1); this._put(this._item(p, q.part, !!q.breaks, Math.min(3, l + 1)), M, 0.62, seed, true); });
    }
    end() {
      this.wreck.draw(this.dt); this.life.fly(this.dt);
      for (const it of this.items.values()) {
        for (const h of it.meshes) { h.count = it.n; h.visible = it.n > 0; if (it.n) { h.instanceMatrix.needsUpdate = true; h.geometry.getAttribute('aInst').needsUpdate = true; } } const h = it.shadow; if (h) { h.count = it.sn; h.visible = it.sn > 0; if (it.sn) { h.instanceMatrix.needsUpdate = true; h.geometry.getAttribute('aInst').needsUpdate = true; } }
      }
      if (this.state.size) for (const [e, s] of this.state) if (!e.alive && this.time - s.seen > 20) this.state.delete(e);
    }
    dispose() { this._off(); this.wreck.dispose(); this.ships.scene.remove(this.group); SF.gfx.fxScene.remove(this.glass); for (const it of this.items.values()) for (const h of [...it.meshes, it.shadow]) if (h) { h.geometry.dispose(); h.dispose(); } this.items.clear(); this.plans.clear(); if (this.opaque) { this.opaque.dispose(); this.pane.dispose(); } for (const k in this.coreMat || {}) this.coreMat[k].dispose(); }
  }
  SF.StationView = StationView;
  // a station close by hums: the nearest one that lives, within 30 cells, louder the nearer
  if (SF.addPart) SF.addPart({
    name: 'stationhum',
    view(app) {
      const g = app.game, A = app.audio; if (!g || !A || !A.loop || !app.world || !app.world.space) return; let near = null, d = 30; const s = app.ship;
      if (g.mm && s && app.mode === 'flight' && !app.attract && !app.paused) for (const e of g.mm.entries) if (e.alive && e.kind === 'big' && SF.isStation && SF.isStation(e)) { const q = Math.hypot(SF.wrapDelta(e.x / 16777216 - s.x), SF.wrapDelta(e.y / 16777216 - s.y), (e.z | 0) / 16777216 - s.z); if (q < d) { d = q; near = e; } }
      A.loop('station', 'big.station', !!near, near ? { cell: { x: near.x / 16777216, y: near.y / 16777216, z: (near.z | 0) / 16777216 }, db: -2 - d * 0.35 } : undefined);
    },
  });
})(window);
