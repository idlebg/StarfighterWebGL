// sf_cloak.js — ships with a cloaking device on (entries whose sdb.cloak is set: H/12). The original does not draw them at all until something hits them (SF.isCloaked, Draw_Land.c:160). Here they
// are drawn as what light does round them, so whoever looks for one finds it (invented; the simulation is not touched: what may be locked stays the original's rule):
//   at rest       the picture behind the ship is bent, as through running water; a thin film of colour lies on the outline (ours blue, theirs like oil), now and then a wave of light runs along it
//   its engines   nothing glows, but the hot gas behind them lets the stars swim
//   it fires      the bending jumps, the film flares up
//   it is hit     a ring runs from the place over the hull, and for a second the hull itself shows through the torn skin of light; the more it is hurt, the worse the skin holds
// One draw for each kind of ship and one for all wakes, in the effects' layer (SF.gfx.fxScene) before everything else there: it reads the finished picture (SF.gfx.fxScene3) and puts it back
// shifted, so it costs what it covers. The views of fighters and big ships do not know about it: part 'cloak' takes the hidden ones out of the list they get, so hull, guns, flames and lamps are
// theirs no longer. A cruiser has her new hull here as well (SF.buildCruiser); her guns turn as SF.CruiserView turns them (its _aim), and it learns of her, so her parts fly when she dies.
//   app.cloak = new SF.CloakView(app);   app.cloak.struck(e, x, y, z) (scene units)   app.cloak.fired(e)
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, MAX = 24, WAKES = 64;

  const VS = /* glsl */`
    attribute vec4 aCloak, aBlow; varying vec3 vW, vN, vL; flat varying vec4 vCloak, vBlow; flat varying vec3 vPx; varying float vZ;
    #ifndef WAKE
      attribute vec3 aTint; varying vec3 vTint;
    #endif
    void main() {
      mat4 M = modelMatrix * instanceMatrix; vec4 w = M * vec4(position, 1.0), v = viewMatrix * w; vW = w.xyz; vL = position; vN = normalize(mat3(M) * normal); vCloak = aCloak; vBlow = aBlow; vZ = -v.z;
      #ifndef WAKE
        vTint = aTint;
      #endif
      float s = min(abs(aCloak.w) * 0.5 / max(-(viewMatrix * M[3]).z, 0.5), 0.16); vPx = vec3(projectionMatrix[0][0] * s, projectionMatrix[1][1] * s, s);      // how large the ship is on the screen
      gl_Position = projectionMatrix * v;
    }`;
  const FS = /* glsl */`
    varying vec3 vW, vN, vL; flat varying vec4 vCloak, vBlow; flat varying vec3 vPx; varying float vZ;
    uniform sampler2D uScene3, uDepth, uHz; uniform mat4 uInvProj; uniform vec2 uRes; uniform float uSoft, uTime, uHzk; uniform vec3 uSunCol, uSun1Dir, uAmbUp;
    AIR
    float zAt(vec2 uv) { vec4 q = uInvProj * vec4(vec3(uv, texture(uDepth, uv).r) * 2.0 - 1.0, 1.0); return -q.z / q.w; }
    vec3 back(vec2 uv) {      // the picture without the effects, with the haze and the clouds that are laid over it later
      vec3 c = min(max(texture(uScene3, uv).rgb, 0.0), vec3(60.0)); if (uHzk > 0.0) { vec4 h = texture(uHz, uv); c = c * (1.0 - h.a) + h.rgb; }
      if (uAirOn > 0.5) { float z = texture(uDepth, uv).r; vec4 q = uInvProj * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0), a = airAt(uv, z > 0.99999 ? 2000.0 : length(q.xyz / q.w)); c = c * a.a + a.rgb; }
      return c;
    }
    #ifdef WAKE
      void main() {      // hot gas that nobody sees: vL.z runs from the nozzle (0) to where it is cold (1)
        if (uSoft < 0.5) discard; vec2 uv = gl_FragCoord.xy * uRes; if (zAt(uv) < vZ - 0.1) discard; float u = vL.z, t = uTime * 7.0 + vCloak.z * 31.0, nv = abs(dot(normalize(vN), normalize(cameraPosition - vW)));
        float k = smoothstep(0.0, 0.05, u) * pow(max(1.0 - u, 0.0), 1.3) * smoothstep(0.05, 0.75, nv) * smoothstep(2.0, 34.0, vZ); vec3 p = vW * 1.1;      // (who flies through it is not blinded)
        vec2 o = vec2(sin(p.y * 2.1 - t + sin(p.z * 1.7 + t * 0.6)) + 0.6 * sin(p.x * 3.7 + t * 1.9), cos(p.x * 1.9 + t * 1.1 + sin(p.y * 1.3 - t * 0.7)) + 0.6 * sin(p.z * 3.1 - t * 1.7)) * vPx.xy * 0.17 * k * (1.0 + 1.6 * vCloak.y);
        vec2 a = uv + o; if (zAt(a) < vZ - 0.1) a = uv; gl_FragColor = vec4(back(a) * (1.0 + 0.05 * k), 1.0);
      }
    #else
      varying vec3 vTint;
      vec3 hex(vec2 p) {      // six-sided tiles: which one, how far from its rim
        const vec2 S = vec2(1.0, 1.7320508); vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / S.xyxy) + 0.5, h = vec4(p - c.xy * S, p - (c.zw + 0.5) * S); vec4 r = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, c.xy) : vec4(h.zw, c.zw + 0.5); vec2 q = abs(r.xy); return vec3(r.zw, 0.5 - max(dot(q, S * 0.5), q.x));
      }
      float dice(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        if (uSoft < 0.5) discard; vec2 uv = gl_FragCoord.xy * uRes; if (zAt(uv) < vZ - 0.1) discard;      // something stands before it
        float seen = vCloak.x, fire = vCloak.y, R = abs(vCloak.w), own = step(vCloak.w, 0.0), t = uTime + vCloak.z * 17.0, wild = max(seen, fire); vec3 V = normalize(cameraPosition - vW), n0 = normalize(vN), p = vL / R * 3.4;
        float nv = clamp(dot(n0, V), 0.0, 1.0), rim = 1.0 - nv;
        // the skin is never at rest, and a hit runs over it as a ring over water
        vec3 w = vec3(sin(p.y * 2.3 + t * 2.1 + 1.7 * sin(p.z * 1.2 - t * 1.3)), sin(p.z * 1.9 - t * 1.7 + 1.5 * sin(p.x * 1.6 + t)), sin(p.x * 2.6 + t * 1.9 + 1.6 * sin(p.y * 1.4 + t * 0.8)));
        vec3 N = n0 + w * (0.10 + 0.45 * wild); float ring = 0.0, spot = 1.0;
        if (vBlow.w >= 0.0) { vec3 d = vL - vBlow.xyz; float l = length(d) / R, q = (l - vBlow.w * 1.7) / 0.13; ring = exp(-q * q) * exp(-vBlow.w * 1.6); N += (d / max(length(d), 1e-3)) * ring * 1.2; spot = 1.0 - smoothstep(0.30, 1.05, l); }
        vec3 e = mat3(viewMatrix) * normalize(N); vec2 a = uv - e.xy * vPx.xy * smoothstep(0.0, 0.42, nv) * (0.30 + 0.35 * wild), o = a - uv;
        if (zAt(a) < vZ - 0.1) { a = uv; o = vec2(0.0); }      // (it would show what stands before it)
        #if SF_TIER > 0
          vec3 c = vec3(back(a - o * 0.05).r, back(a).g, back(a + o * 0.05).b);
        #else
          vec3 c = back(a);
        #endif
        float L = dot(c, vec3(0.25, 0.60, 0.15));
        // the film: colours that lie side by side, most of it at the outline; a wave of light from nose to tail every few seconds
        vec3 film = mix(vec3(0.62, 0.54, 0.62) + 0.34 * cos(6.2832 * (nv * 0.9 + w.x * 0.07 + t * 0.04 + vec3(0.00, 0.30, 0.62))), vec3(0.10, 0.55, 1.0) + 0.16 * w, own); film = max(film, 0.0);
        float line = smoothstep(0.50, 0.86, rim) * smoothstep(1.0, 0.93, rim), pass = fract(t * 0.21) * 3.4 - 1.7 - vL.z / R, wave = exp(-pass * pass * 26.0) * smoothstep(0.15, 0.7, rim + 0.25), far = 1.0 - smoothstep(0.012, 0.11, vPx.z), base = (0.016 + 0.22 * L) * (1.0 + 2.6 * far);      // (the smaller it is on the screen, the more of it is film: it is never quite gone)
        vec3 light = film * base * (line * (1.0 + own) + 0.10 * rim + 0.16 * far + wave * 0.8 + wild * (0.5 + 2.4 * line));
        // the skin is laid of six-sided tiles of light. At rest one of them blinks here and there; where it is torn they go out one by one, with burning rims, and the hull shows
        vec3 an = abs(n0), T = hex((an.y > max(an.x, an.z) ? p.xz : an.x > an.z ? p.zy : p.xy) * 4.0); float id = dice(T.xy), rimT = smoothstep(0.10, 0.015, T.z), beat = floor(t * 1.4 + id * 7.0), blink = step(0.975, dice(T.xy + beat * 0.37)) * (1.0 - fract(t * 1.4 + id * 7.0));
        vec3 spark = mix(vec3(0.80, 0.55, 1.0), vec3(0.40, 0.78, 1.0), own); float torn = seen * (0.30 + 0.80 * spot), grain = 0.10 + 0.70 * id + 0.16 * (w.x * w.y), k = smoothstep(grain, grain + 0.07, torn), near = smoothstep(grain - 0.40, grain, torn) * smoothstep(0.02, 0.15, torn);
        light += film * base * blink * (0.6 + 1.6 * rimT) + spark * (rimT * (fire * 0.055 + near * (1.0 - k) * 0.42 + k * 0.10 * seen) + near * (1.0 - k) * 0.035 + ring * (0.14 + 0.9 * rimT) + (seen * 0.22 + fire * 0.10) * far);
        vec3 hull = vTint * (0.30 + 0.26 * dice(T.yx + 3.1)) * (uSunCol * max(dot(n0, uSun1Dir), 0.0) * 0.30 + uAmbUp * (0.75 + 0.25 * n0.y) + 0.012);
        c = mix(c, hull, k) + light;
        gl_FragColor = vec4(min(c, vec3(40.0)), 1.0) * smoothstep(0.0, 0.10, nv);
      }
    #endif`;

  // the outline of a model as one skin: the same place has one normal, so light runs round its edges as over a drop
  function skinOf(mb, scale) {
    const V = mb.verts, I = mb.indices, n = V.length / 16, at = new Int32Array(n), key = new Map(), pos = [], tint = [], idx = [];
    for (let i = 0; i < n; i++) { const o = i * 16, k = Math.round(V[o] * 24) + ',' + Math.round(V[o + 1] * 24) + ',' + Math.round(V[o + 2] * 24); let j = key.get(k); if (j === undefined) { key.set(k, j = pos.length / 3); pos.push(V[o] * scale, V[o + 1] * scale, V[o + 2] * scale); tint.push(V[o + 8], V[o + 9], V[o + 10]); } at[i] = j; }
    const N = new Float32Array(pos.length); let r2 = 0; for (let i = 0; i < pos.length; i += 3) r2 = Math.max(r2, pos[i] * pos[i] + pos[i + 1] * pos[i + 1] + pos[i + 2] * pos[i + 2]);
    for (let t = 0; t < I.length; t += 3) {
      const a = at[I[t]], b = at[I[t + 1]], c = at[I[t + 2]]; if (a === b || b === c || a === c) continue; idx.push(a, b, c);
      const u = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k]), v = [0, 1, 2].map((k) => pos[c * 3 + k] - pos[a * 3 + k]), x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const q of [a, b, c]) for (let k = 0; k < 3; k++) N[q * 3 + k] += x[k];
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 3)); g.setIndex(idx); g.radius = Math.sqrt(r2); return g;
  }
  const cloaked = (e) => e.alive && !!(e.sdb && e.sdb.cloak) && (e.kind === 'fighter' || e.kind === 'big') && !!(e.rec && e.rec.boxes && e.rec.boxes.length);
  const sideOf = (e) => ((e.sdb && e.sdb.side !== undefined ? e.sdb.side : e.side) === 1 ? 1 : 0);

  class CloakView {
    constructor(app) {
      const gfx = SF.gfx; this.app = app; this.sets = new Map(); this.state = new Map(); this.group = new THREE.Group(); this.group.name = 'cloaks'; gfx.fxScene.add(this.group); this.count = 0;
      const post = gfx.post && gfx.post.mMerge ? gfx.post.mMerge.uniforms : {}, air = gfx.air && gfx.air.over ? gfx.air.over : {}, no = () => ({ value: null });
      const u = gfx.sharedUniforms({ uScene3: gfx.fxScene3, uDepth: gfx.fxDepth, uInvProj: gfx.fxInvProj, uRes: gfx.fxRes, uSoft: gfx.fxSoft, uHz: post.uHz || no(), uHzk: post.uHzk || { value: 0 }, uAir: air.uAir || no(), uAirD: air.uAirD || no(), uAirOn: post.uAirOn || { value: 0 } });
      const mat = (defines) => gfx.early(new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS.replace('AIR', () => SF.GLSL_AIR || 'uniform float uAirOn; vec4 airAt(vec2 u, float l) { return vec4(0.0, 0.0, 0.0, 1.0); }'), defines, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), { inst: true, fx: true });
      this.mat = mat({}); this.gas = mat({ WAKE: 1 }); this._m = new THREE.Matrix4(); this._w = new THREE.Matrix4(); this._p = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(1, 1, 1); this._a = new THREE.Vector3();
      // the wake: a cone that opens, one unit long
      const P = [], N = [], I = [], n = 14, m = 6; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI, z = j / m, r = 0.45 + 0.75 * Math.sqrt(z); P.push(Math.cos(a) * r, Math.sin(a) * r, z); N.push(Math.cos(a), Math.sin(a), 0); }
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); this.wakes = this._mesh(g, this.gas, WAKES, -21);
    }
    _mesh(geo, mat, max, order) {
      const h = new THREE.InstancedMesh(geo, mat, max); h.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (const n of ['aCloak', 'aBlow']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); }
      h.frustumCulled = false; h.renderOrder = order; h.count = 0; h.visible = false; h.name = 'cloak'; this.group.add(h); return { mesh: h, n: 0, max };
    }
    _set(e) {
      const side = sideOf(e), key = side + e.kind + JSON.stringify(e.rec.boxes) + JSON.stringify(e.rec.thrusters); let s = this.sets.get(key); if (s) return s; const small = e.kind === 'fighter';
      const ship = !small && SF.cruiserDesign && SF.cruiserDesign(e.rec) ? SF.buildCruiser(e.rec, { side, lod: 2 }) : null, mb = small ? SF.atLevel(2, () => SF.buildFighterParts(e.rec, side)).whole : ship ? ship.whole : SF.buildBigShip(e.rec, side, true).whole, g = skinOf(mb, 0.5); s = this._mesh(g, this.mat, MAX, -20); s.r = g.radius; s.small = small; s.side = side;
      s.jets = ship ? ship.engines.map((q) => [q[0] * 0.5, q[1] * 0.5, q[2] * 0.5, q[3] * 0.65]) : (e.rec.thrusters || []).map((t) => [-t[0] / P24 * SF.CELL, t[2] / P24 * SF.CELL, -t[1] / P24 * SF.CELL, small ? 0.8 : 1.7]); s.design = ship ? ship.design : ''; if (ship && ship.turrets.length) this._guns(side); this.sets.set(key, s); return s;
    }
    // the guns of a cruiser under the same skin: head and barrels, as many as her view turns
    _guns(side) { const G = this.guns || (this.guns = {}); if (!G[side]) { const o = SF.buildCruiserGun(side, 2, 0.12), t = G[side] = {}; for (const k of ['head', 'barrels']) { const g = skinOf(o[k], 0.5); t[k] = this._mesh(g, this.mat, 72, -20); t[k].r = g.radius; } } return G[side]; }
    get all() { const L = [this.wakes, ...this.sets.values()]; for (const k in this.guns || {}) L.push(this.guns[k].head, this.guns[k].barrels); return L; }
    prepare(game) { this.state.clear(); let n = 0; if (game && game.ships) for (const e of game.ships.items) if (cloaked(e)) { this._set(e); n++; } return n; }
    _of(e) { let s = this.state.get(e); if (!s) this.state.set(e, s = { seen: 0, fire: 0, age: -1, at: new THREE.Vector3(), fresh: false, sh: e.shields }); return s; }
    fired(e) { this._of(e).fire = 1; }
    struck(e, x, y, z) { const s = this._of(e); s.seen = 1; s.age = 0; if (x !== undefined) { s.at.set(x, y, z); s.fresh = true; } else { s.at.set(0, 0, 0); s.fresh = false; } }
    begin() { for (const s of this.all) s.n = 0; this.count = 0; }
    // one hidden ship in the pose its view gives it
    draw(e, view, alpha, rx, ry, dt, fx, ships) {
      const s = this._set(e), k = this._of(e), i = s.n; if (i >= s.max) return; const p = this._p, q = this._q, m = this._m; if (s.small) view.pose(e, alpha, rx, ry, p, q); else view.pose(e, alpha, rx, ry, { pos: p, q }); m.compose(p, q, this._s); s.n = i + 1; this.count++;
      if (k.fresh) { k.at.applyMatrix4(this._w.copy(m).invert()); k.fresh = false; } const full = Math.max(1, e.perf && e.perf.shields ? e.perf.shields << 5 : 100), hurt = SF.clamp(1 - e.shields / full, 0, 1);
      if (dt > 0) {
        if (e.shields < k.sh && k.seen < 0.9) this.struck(e); k.sh = e.shields; k.seen *= Math.exp(-dt / (s.small ? 0.55 : 0.8)); k.fire *= Math.exp(-dt / 0.35); if (k.age >= 0) { k.age += dt; if (k.age > 3) k.age = -1; }
        if (hurt > 0.45 && Math.random() < dt * (hurt - 0.35) * 1.6) k.seen = Math.max(k.seen, 0.35 + 0.4 * Math.random());      // a hurt skin of light gives way by itself
      }
      const seen = e.benchSeen === undefined ? k.seen : e.benchSeen, fire = e.benchFire === undefined ? k.fire : e.benchFire, side = sideOf(e), seed = (e.id === undefined ? s.n * 0.37 : e.id * 0.137) % 1, put = (h, j, r, b) => { const A = h.mesh.geometry.getAttribute('aCloak').array, B = h.mesh.geometry.getAttribute('aBlow').array; A[j * 4] = seen; A[j * 4 + 1] = fire; A[j * 4 + 2] = seed; A[j * 4 + 3] = side ? -r : r; B[j * 4] = k.at.x; B[j * 4 + 1] = k.at.y; B[j * 4 + 2] = k.at.z; B[j * 4 + 3] = b; };
      s.mesh.setMatrixAt(i, m); put(s, i, s.r, k.age); const W = this.wakes, long = s.small ? 13 : 26; for (const j of s.jets) { if (W.n >= W.max) break; const r = j[3]; this._w.makeTranslation(j[0], j[1], j[2]).premultiply(m).scale(this._a.set(r, r, long)); W.mesh.setMatrixAt(W.n, this._w); put(W, W.n++, s.small ? 4 : 9, -1); }
      if (s.design && view.cruisers) this._crew(e, s, k, view, m, p, dt, ships, rx, ry, put);
      // far away a glint, seldom and short: a star that was not there before
      if (fx && dt > 0) { const d = Math.hypot(p.x - fx.cx, p.y - fx.cy, p.z - fx.cz); if (d > 110 && Math.random() < dt * (side ? 1.4 : 0.45)) fx.add(p.x, p.y, p.z, { v: [0, 0, 0], s0: Math.max(0.9, d * 0.011), s1: d * 0.004, life: 0.16, c: side ? [0.35, 0.75, 1.3] : [0.85, 0.75, 1.0], type: 2 }); }
    }
    // what her own view knows of a cruiser: where her guns point (they are put here, not there), and that she was there, for the moment she breaks
    _crew(e, s, k, view, m, p, dt, ships, rx, ry, put) {
      const V = view.cruisers, c = V.set(e.rec, s.side), d = p.distanceTo(view.cam), w = k.w || (k.w = { set: c, heat: 0.5, hit: 0, sh: e.shields, lv: -1, cough: 0, guns: c.turrets.map(() => [0, 0.06]), m: new THREE.Matrix4(), at: new THREE.Vector3(), gone: {} }); w.seen = true; w.m.copy(m); w.at.copy(p); V.state.set(e, w); if (d > 520 || !V._aim) return;
      const G = this._guns(s.side), T = this._hand && this._hand.of === V ? this._hand : (this._hand = Object.create(V, { of: { value: V }, _put: { value: (g, part, M) => this._gunAt(part, M), writable: true } })); this._gunAt = (part, M) => { const h = G[part]; if (!h || h.n >= h.max) return; h.mesh.setMatrixAt(h.n, M); put(h, h.n++, h.r, -1); };
      V._aim.call(T, c, w, m, this._a.copy(view.cam).applyMatrix4(this._w.copy(m).invert()), d, s.side, 0, 0, V._f, dt, ships || { items: [] }, rx, ry);
    }
    end() {
      for (const s of this.all) { const h = s.mesh; h.count = s.n; h.visible = s.n > 0; if (!s.n) continue; h.instanceMatrix.needsUpdate = true; h.geometry.getAttribute('aCloak').needsUpdate = true; h.geometry.getAttribute('aBlow').needsUpdate = true; }
      for (const e of this.state.keys()) if (!e.alive) this.state.delete(e);
    }
    get meshes() { return [this.group]; }
  }
  SF.CloakView = CloakView; SF.cloakSkin = skinOf;

  // the part: the views of the page get a list without the hidden ships, the hidden ones are drawn here. Shots and hits are read from this tick's lists
  const seenShots = new WeakSet(), scene = (app, x, y, z) => [SF.sx(SF.unwrapNear((x >>> 0) / P24, app.refX)), SF.sy(z / P24), SF.sz(SF.unwrapNear((y >>> 0) / P24, app.refY))];
  SF.addPart({
    id: 'cloak',
    boot(app) {
      if (!SF.gfx.fxScene || !app.bigships || !app.fighterView) return; const C = app.cloak = new CloakView(app);
      const veil = (view, small) => { const up = view.update.bind(view); view.update = (ships, alpha, rx, ry, time, ...a) => {
        if (!small) { C.begin(); C.dt = a[0] ? SF.clamp(time - (C.time || 0), 0, 0.1) : 0; C.time = time; } const L = ships.items, any = L.some(cloaked), fx = small ? a[1] : a[0]; up(any ? { items: L.filter((e) => !cloaked(e)), bench: ships.bench } : ships, alpha, rx, ry, time, ...a);
        if (any && view.last) for (const e of L) if (cloaked(e) && (e.kind === 'fighter') === small) view.last.push({ rec: e.rec, x: e.x, y: e.y, side: sideOf(e) });      // (whose wreck it is, if he breaks now)
        if (any) for (const e of L) if (cloaked(e) && (e.kind === 'fighter') === small) C.draw(e, view, small ? SF.clamp(alpha, 0, 1) : alpha, rx, ry, small ? (fx ? a[0] : 0) : C.dt, fx, ships); if (small) C.end(); }; };
      veil(app.bigships, false); veil(app.fighterView, true);
    },
    map(app, game) { if (app.cloak) app.cloak.prepare(game); },
    tick(app) {
      const C = app.cloak, g = app.game; if (!C || !C.count || !g) return;
      if (g.lasers) for (const l of g.lasers.items) { if (seenShots.has(l)) continue; seenShots.add(l); const o = l.owner; if (o && typeof o === 'object' && cloaked(o)) C.fired(o); }
      if (g.combat) for (const e of g.combat.events) { const s = e.type === 'laserHit' ? e.ship : e.type === 'missileHit' ? e.o : null, q = e.type === 'laserHit' ? e : e.m; if (s && s.sdb && cloaked(s)) { const p = scene(app, q.x, q.y, q.z); C.struck(s, p[0], p[1], p[2]); if (app.audio && app.audio.play) app.audio.play('cloak.hit', { pos: { x: p[0], y: p[1], z: p[2] }, near: 2, maxSame: 3, minGap: 0.05, rate: 0.94 + 0.12 * Math.random() }); } }
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
