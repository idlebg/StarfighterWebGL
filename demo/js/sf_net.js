// sf_net.js — the tractor beam matrix of M/2: eight enemy satellites hold a net of light between them, and it pulls six of our pilots round and round. In the original one sees satellites and
// ships and has to know the rest; here it is shown (invented, view only: who flies where is the mission's):
//   beams     between neighbours (the triangles of Delaunay over the satellites, so no beam crosses another), three strands wound round a white thread, light running along them
//   the web   a fine lattice in every field of the net; it lights up round the pilot when he flies through it
//   the pull  from the nearest satellite a cone of rings runs to every caught ship, the rings run back to the satellite; round the ship a cage of light
//   it dies   with a satellite its beams whip back to the others, its fields burn open from its corner: one sees the net open. The caught ships go to the next satellite, with the last one they are free
// Three draws in the effects' layer (SF.gfx.fxScene). The beams are found along the eye's ray (nearest point to a line), so one can fly beside them, along them and through them.
//   app.net = SF.TractorNet, made by the part 'net' for the missions in NETS
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, NETS = { 'M/2': 1 }, MAXB = 64, MAXC = 12, MAXT = 24, TINT = 'vec3(0.62, 0.20, 1.0)', HEAR = 110;
  const heard = (app, id, p, near) => { if (app.audio && app.audio.play) app.audio.play(id, { pos: { x: p[0], y: p[1], z: p[2] }, near, minGap: 0.12 }); };
  const DEPTH = /* glsl */`
    uniform sampler2D uDepth; uniform mat4 uInvProj; uniform vec2 uRes; uniform float uSoft;
    float before(float z, float d) { if (uSoft < 0.5) return 1.0; vec2 uv = gl_FragCoord.xy * uRes; vec4 p = uInvProj * vec4(vec3(uv, texture(uDepth, uv).r) * 2.0 - 1.0, 1.0); return clamp((-p.z / p.w - z) / d, 0.0, 1.0); }`;

  const BEAM_VS = /* glsl */`
    attribute vec4 aA, aB, aLook; flat varying vec4 vA, vB, vLook; flat varying vec3 vD, vFore; flat varying vec2 vL; varying vec3 vP; uniform vec2 uRes;
    void main() {
      vec3 a = aA.xyz, d = aB.xyz - a; float L = max(length(d), 1e-3); d /= L; vec3 e = normalize(abs(d.y) < 0.9 ? cross(d, vec3(0.0, 1.0, 0.0)) : cross(d, vec3(1.0, 0.0, 0.0))), f = cross(d, e), q = a + d * position.z * L; float one = 2.0 / projectionMatrix[1][1] * uRes.y;
      float r = max(aA.w, aB.w), hull = r * 2.6 + max(length(q - cameraPosition), aLook.x < 1.5 ? L * 0.5 : 0.0) * one * 5.0; vP = q + (e * position.x + f * position.y) * hull * 1.09 + d * (position.z * 2.0 - 1.0) * hull;
      vA = aA; vB = aB; vLook = aLook; vD = d; vL = vec2(L, one); vFore = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
    }`;
  const BEAM_FS = /* glsl */`
    flat varying vec4 vA, vB, vLook; flat varying vec3 vD, vFore; flat varying vec2 vL; varying vec3 vP; uniform float uTime;
    ${DEPTH}
    void main() {      // vLook: kind (0 net, 1 pull, 2 knot), phase, strength, how much of it is gone (from the first end, minus: from the last)
      vec3 ro = cameraPosition, rd = normalize(vP - ro), w0 = ro - vA.xyz; float L = vL.x, b = dot(rd, vD), d1 = dot(rd, w0), e1 = dot(vD, w0), D = max(1.0 - b * b, 1e-5), u0 = (e1 - b * d1) / D, lo = max(vLook.w, 0.0) * L, hi = L * (1.0 + min(vLook.w, 0.0)), u = clamp(u0, lo, hi), in0 = smoothstep(lo - 0.6, lo + 0.6, u0) * smoothstep(hi + 0.6, hi - 0.6, u0);
      float s = max(dot(vA.xyz + vD * u - ro, rd), 0.0); vec3 o = ro + rd * s - vA.xyz - vD * u; float far = length(o), px = s * vL.y, R = mix(vA.w, vB.w, u / L), W = max(R, px * 1.25), x = dot(o, cross(rd, vD)) / sqrt(D) / W, y = far / W, near = smoothstep(0.7, 2.6, R / px), t = uTime, ph = vLook.y;
      vec3 tint = ${TINT}, c; float edge = max(1.0 - pow(far / (R * 2.6 + px * 5.0), 2.0), 0.0);
      if (vLook.x < 0.5) {
        float a = u * 0.42 - t * 6.0 + ph, run = pow(0.5 + 0.5 * cos((u * 0.016 - t * 0.9 + ph) * 6.2832), 14.0) + pow(0.5 + 0.5 * cos((u * 0.016 + t * 0.7 + ph * 1.7) * 6.2832), 14.0), braid = 0.0;
        for (int i = 0; i < 3; i++) { float k = a + float(i) * 2.0944, q = (x - 0.80 * cos(k)) / 0.17; braid += exp(-q * q) * (0.65 + 0.35 * sin(k)) * in0; }
        c = tint * (exp(-y * 1.9) * 0.55 + braid * 1.5 * near) + mix(tint, vec3(1.0), 0.72) * (exp(-y * y * 14.0) * mix(1.6, 1.0, near) + exp(-y * y * 5.0) * run * 2.4);
      } else if (vLook.x < 1.5) {
        // a cone of rings, each seen as the ellipse it is; threads of light wind along its skin
        float S = 13.0, arc = sqrt(max(1.0 - x * x, 0.0)) * R * b / sqrt(D), v = t * 1.5 + ph, r1 = (fract((u + arc) / S + v) - 0.5) * S / 0.8, r2 = (fract((u - arc) / S + v) - 0.5) * S / 0.8, in_ = smoothstep(1.02, 0.94, abs(x)) * in0, wind = asin(clamp(x, -1.0, 1.0)) * 9.0, thread = pow(0.5 + 0.5 * sin(wind + u * 0.21 + t * 3.0), 8.0) + pow(0.5 + 0.5 * sin(wind * 1.3 - u * 0.13 + t * 2.3 + 2.0), 10.0);
        float rings = (exp(-r1 * r1) + 0.45 * exp(-r2 * r2)) * in_, shell = exp(-pow((abs(x) - 0.93) / 0.08, 2.0)) * in0, dash = 0.55 + 0.45 * cos((u / S + v) * 6.2832); c = tint * near * (rings * 0.85 + shell * 0.26 + in_ * (0.05 + 0.17 * thread)) + mix(tint, vec3(1.0), 0.45) * exp(-pow(far / max(R * 0.08, px * 0.9), 2.0)) * (0.30 + 0.70 * dash) + tint * exp(-y * 2.4) * 0.12;
        c *= mix(1.0, 0.62, smoothstep(0.80, 1.0, u / L)) * mix(0.12, 1.0, smoothstep(3.0, 46.0, s));      // (not a wall before the eyes of one who flies beside it)
      } else { float q = far / max(vA.w, px * 2.2); c = tint * exp(-q * 1.5) * 1.5 + mix(tint, vec3(1.0), 0.8) * (exp(-q * q * 3.0) * 2.6 + 0.35 * exp(-q * 0.9) * pow(0.5 + 0.5 * cos(t * 3.1 + ph * 6.0), 6.0)); }
      float k = vLook.z * edge * before(s * dot(rd, vFore), 1.5) * smoothstep(0.5, 9.0, s); c *= k; if (max(c.r, max(c.g, c.b)) < 0.002) discard; gl_FragColor = vec4(min(c, vec3(40.0)), 0.0);
    }`;
  // the lattice: lines of equal weight of the three corners, so it goes on over every edge
  const WEB_VS = /* glsl */`
    attribute vec3 aBary; attribute vec4 aGone; varying vec3 vB, vP; varying float vZ; flat varying vec4 vGone;
    void main() { vB = aBary; vGone = aGone; vP = position; vec4 v = viewMatrix * vec4(position, 1.0); vZ = -v.z; gl_Position = projectionMatrix * v; }`;
  const WEB_FS = /* glsl */`
    varying vec3 vB, vP; varying float vZ; flat varying vec4 vGone; uniform float uTime, uOn; uniform vec3 uMe;
    ${DEPTH}
    void main() {      // vGone: the corner that died, how far the fire has eaten from it
      float left = 1.0 - dot(vB, vGone.xyz) - vGone.w * 1.15; if (left < 0.0) discard;
      vec3 g = vB * 9.0, f = max(fwidth(g), 1e-4), l = smoothstep(f * 1.5 + 0.012, vec3(0.0), 0.5 - abs(fract(g) - 0.5)) * (1.0 - smoothstep(0.25, 0.8, f)); float net = max(l.x, max(l.y, l.z)), m = max(vB.x, max(vB.y, vB.z)), wave = pow(0.5 + 0.5 * cos((m * 2.0 + uTime * 0.45) * 6.2832), 10.0), me = exp(-dot(vP - uMe, vP - uMe) / 1500.0);
      vec3 c = ${TINT} * (net * (0.10 + 0.34 * wave + 0.9 * me) + 0.012 + 0.03 * me); if (vGone.w > 0.0) c += vec3(1.0, 0.75, 1.0) * exp(-left * 60.0) * (0.35 + 2.0 * net);
      c *= uOn * before(vZ, 2.0) * smoothstep(2.0, 20.0, vZ); if (max(c.r, c.b) < 0.0015) discard; gl_FragColor = vec4(c, 0.0);
    }`;
  const CAGE_VS = /* glsl */`
    attribute vec4 aA, aB; varying vec3 vN, vP; varying float vZ; flat varying vec4 vB; void main() { vN = position; vP = aA.xyz + position * aA.w; vB = aB; vec4 v = viewMatrix * vec4(vP, 1.0); vZ = -v.z; gl_Position = projectionMatrix * v; }`;
  const CAGE_FS = /* glsl */`
    varying vec3 vN, vP; varying float vZ; flat varying vec4 vB; uniform float uTime;
    ${DEPTH}
    void main() {      // vB: the way to who pulls, strength
      vec3 n = normalize(vN), a = normalize(abs(vB.y) < 0.9 ? cross(vB.xyz, vec3(0.0, 1.0, 0.0)) : cross(vB.xyz, vec3(1.0, 0.0, 0.0))); float t = uTime, nv = abs(dot(n, normalize(cameraPosition - vP))), rim = pow(1.0 - nv, 1.7) * smoothstep(0.0, 0.30, nv), q = dot(n, vB.xyz), ph = atan(dot(n, cross(vB.xyz, a)), dot(n, a)), f = fract(q * 2.2 - t * 1.3), w = fwidth(q * 2.2), ring = smoothstep(0.10 + w, 0.0, abs(f - 0.5)) * (0.55 + 0.45 * sin(ph * 3.0 + t * 4.0 + q * 5.0));
      // lightning that runs from the ring where the pull takes hold over the skin
      float z = ph * 2.546 + 0.35 * sin(q * 7.0 + t * 9.0) + 0.20 * sin(q * 17.0 - t * 23.0), bolt = smoothstep(0.05 + fwidth(z), 0.0, abs(fract(z) - 0.5)) * step(0.62, fract(sin(floor(z) * 78.2 + floor(t * 9.0) * 12.9) * 4375.5)) * smoothstep(1.0, 0.92, abs(q));
      vec3 c = ${TINT} * (rim * 0.42 + ring * (0.20 + 0.75 * rim) + 0.012) + vec3(0.85, 0.66, 1.0) * bolt * (0.16 + 0.9 * rim); c *= vB.w * before(vZ, 1.0) * smoothstep(1.0, 8.0, vZ) * (gl_FrontFacing ? 1.0 : 0.55); if (max(c.r, c.b) < 0.002) discard; gl_FragColor = vec4(c, 0.0);
    }`;

  // who is whose neighbour: all triples of points whose circle holds no other point
  function fields(S) {
    const T = []; for (let a = 0; a < S.length; a++) for (let b = a + 1; b < S.length; b++) for (let c = b + 1; c < S.length; c++) {
      const [x1, y1] = S[a], [x2, y2] = S[b], [x3, y3] = S[c], D = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2)); if (Math.abs(D) < 1e-6) continue; const q = (x, y) => x * x + y * y;
      const ux = (q(x1, y1) * (y2 - y3) + q(x2, y2) * (y3 - y1) + q(x3, y3) * (y1 - y2)) / D, uy = (q(x1, y1) * (x3 - x2) + q(x2, y2) * (x1 - x3) + q(x3, y3) * (x2 - x1)) / D, r = Math.hypot(x1 - ux, y1 - uy); if (S.every((p, i) => i === a || i === b || i === c || Math.hypot(p[0] - ux, p[1] - uy) > r - 1e-7)) T.push([a, b, c]);
    }
    const E = new Map(); for (const t of T) for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) E.set(t[i] + '-' + t[j], [t[i], t[j]]); return { T, E: [...E.values()] };
  }

  class TractorNet {
    constructor() {
      const gfx = SF.gfx, V3 = THREE.Vector3, soft = { uDepth: gfx.fxDepth, uInvProj: gfx.fxInvProj, uRes: gfx.fxRes, uSoft: gfx.fxSoft }, mat = (vs, fs, side, inst, x) => gfx.early(new THREE.ShaderMaterial({ uniforms: gfx.sharedUniforms(Object.assign({}, soft, x)), vertexShader: vs, fragmentShader: fs, side, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), { inst: false, fx: true });
      this.group = new THREE.Group(); this.group.name = 'net'; this.group.visible = false; gfx.fxScene.add(this.group); this.on = false; this.uMe = { value: new V3() }; this.uOn = { value: 1 };
      const inst = (geo, m, names, max) => { const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; g.setAttribute('position', geo.getAttribute('position')); const A = {}; for (const n of names) { const a = A[n] = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); } g.instanceCount = 0; const h = new THREE.Mesh(g, m); h.frustumCulled = false; this.group.add(h); return { h, g, A, n: 0, max }; };
      const P = [], I = [], n = 9; for (const z of [0, 1]) { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; P.push(Math.cos(a), Math.sin(a), z); } P.push(0, 0, z); } for (let i = 0; i < n; i++) { const j = (i + 1) % n, k = n + 1; I.push(i, j, k + i, j, k + j, k + i, n, j, i, k + n, k + i, k + j); } const tube = new THREE.BufferGeometry(); tube.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); tube.setIndex(I);
      this.beams = inst(tube, mat(BEAM_VS, BEAM_FS, THREE.BackSide), ['aA', 'aB', 'aLook'], MAXB); this.cages = inst(new THREE.SphereGeometry(1, 28, 18), mat(CAGE_VS, CAGE_FS, THREE.DoubleSide), ['aA', 'aB'], MAXC); this.beams.h.renderOrder = 2; this.cages.h.renderOrder = 1;
      const w = this.web = { g: new THREE.BufferGeometry(), A: {} }; for (const [k, z] of [['position', 3], ['aBary', 3], ['aGone', 4]]) { const a = w.A[k] = new THREE.BufferAttribute(new Float32Array(MAXT * 3 * z), z); a.setUsage(THREE.DynamicDrawUsage); w.g.setAttribute(k, a); } for (let i = 0; i < MAXT * 3; i++) w.A.aBary.array[i * 3 + i % 3] = 1; w.h = new THREE.Mesh(w.g, mat(WEB_VS, WEB_FS, THREE.DoubleSide, false, { uMe: this.uMe, uOn: this.uOn })); w.h.frustumCulled = false; w.h.renderOrder = 0; this.group.add(w.h);
      this.out = { pos: new V3(), q: new THREE.Quaternion() }; this._v = new V3();
    }
    // the satellites that hold it and the ships it holds, as the mission sets them
    begin(game) {
      this.on = false; this.group.visible = false; const M = game && game.mm && game.mission; if (!M || !NETS[M.id]) return; const L = game.ships.items, S = L.filter((e) => e.alive && e.kind === 'sat' && e.sdb && e.sdb.side !== 1); if (S.length < 3) return;
      const x0 = (S[0].x >>> 0) / P24, y0 = (S[0].y >>> 0) / P24, F = fields(S.map((e) => [SF.wrapDelta((e.x >>> 0) / P24 - x0), SF.wrapDelta((e.y >>> 0) / P24 - y0)]));
      this.sats = S.map((e, i) => ({ e, i, alive: true, gone: 0, p: [0, 0, 0], ph: i * 0.37 % 1 })); this.fields = F.T.map((t) => ({ t, dead: -1, gone: 0 })); this.links = F.E.map(([a, b], i) => ({ a, b, dead: 0, gone: 0, ph: i * 0.618 % 1 }));
      this.held = L.filter((e) => e.alive && e.kind === 'fighter' && e.sdb && e.sdb.side === 1 && e.sdb.kill === 2 && !e.isPlayer).slice(0, MAXC).map((e, i) => ({ e, by: null, grip: 0, free: 0, ph: i * 0.29 % 1 })); this.on = true; this.time = undefined; this.group.visible = true;
    }
    _beam(A, B, ra, rb, kind, ph, k, cut) { const b = this.beams, i = b.n; if (i >= b.max || k <= 0.003) return; b.n = i + 1; const a = b.A.aA.array, c = b.A.aB.array, l = b.A.aLook.array, j = i * 4; a[j] = A[0]; a[j + 1] = A[1]; a[j + 2] = A[2]; a[j + 3] = ra; c[j] = B[0]; c[j + 1] = B[1]; c[j + 2] = B[2]; c[j + 3] = rb; l[j] = kind; l[j + 1] = ph; l[j + 2] = k; l[j + 3] = cut || 0; }
    // app.crafts, app.fighterView: whose poses these are
    update(app, dt) {
      if (!this.on) return; const alpha = app._alpha || 0, o = this.out, C = SF.CELL, S = this.sats, B = this.beams, near = (v, w) => v - Math.round((v - w) / (256 * C)) * 256 * C; B.n = 0; this.cages.n = 0; const map = !!(app.ui && app.ui.mapOpen); this.group.visible = !map; if (map) return;
      for (const s of S) { if (s.alive && !s.e.alive) { s.alive = false; for (const f of this.fields) if (f.dead < 0 && f.t.includes(s.i)) f.dead = f.t.indexOf(s.i); for (const l of this.links) if (!l.dead && (l.a === s.i || l.b === s.i)) l.dead = l.a === s.i ? 1 : -1; if (app.fx && dt > 0) { app.fx.sparks(s.p[0], s.p[1], s.p[2], 40, 60, 0.5, [3.4, 1.4, 6], 1.1); app.fx.glow(s.p[0], s.p[1], s.p[2], 160, 0.7, 0.35, 1.0, 5); heard(app, 'net.snap', s.p, 6); } } if (s.alive) { app.crafts.pose(s.e, alpha, app.refX, app.refY, o); s.p[0] = o.pos.x; s.p[1] = o.pos.y; s.p[2] = o.pos.z; } }
      for (const s of S) if (s !== S[0]) { s.p[0] = near(s.p[0], S[0].p[0]); s.p[2] = near(s.p[2], S[0].p[2]); }      // the map is a ring: the net stays in one piece
      const living = S.filter((s) => s.alive), flick = 0.93 + 0.07 * Math.sin((app.time || 0) * 31);
      for (const l of this.links) { if (l.dead) l.gone = Math.min(1, l.gone + dt / 0.55); if (l.gone >= 1) continue; const g = l.gone * l.gone * (3 - 2 * l.gone); this._beam(S[l.a].p, S[l.b].p, 1.15, 1.15, 0, l.ph, flick * (1 + 2.5 * l.gone * (1 - l.gone)), l.dead * g); }
      for (const s of living) this._beam(s.p, [s.p[0], s.p[1] + 0.01, s.p[2]], 3.4, 3.4, 2, s.ph, 1);
      // the fields
      const W = this.web.A, P = W.position.array, G = W.aGone.array; let n = 0; for (const f of this.fields) { if (f.dead >= 0) f.gone = Math.min(1, f.gone + dt / 1.1); if (f.gone >= 1 || n >= MAXT) continue; for (let i = 0; i < 3; i++) { const v = (n * 3 + i), p = S[f.t[i]].p; P[v * 3] = p[0]; P[v * 3 + 1] = p[1]; P[v * 3 + 2] = p[2]; for (let k = 0; k < 3; k++) G[v * 4 + k] = f.dead === k ? 1 : 0; G[v * 4 + 3] = f.gone; } n++; } this.web.g.setDrawRange(0, n * 3); W.position.needsUpdate = W.aGone.needsUpdate = true; const me = app.persp ? app.persp.position : null; if (me) { const sh = app.shipMesh && app.shipMesh.position; this.uMe.value.copy(sh || me); }
      // the caught ones
      for (const h of this.held) {
        if (!h.e.alive) { h.grip = 0; continue; } app.fighterView.pose(h.e, alpha, app.refX, app.refY, o.pos, o.q); const p = [o.pos.x, o.pos.y, o.pos.z]; let best = null, d0 = 1e9; for (const s of living) { const d = Math.hypot(near(s.p[0], p[0]) - p[0], s.p[1] - p[1], near(s.p[2], p[2]) - p[2]) * (s === h.by ? 0.75 : 1); if (d < d0) { d0 = d; best = s; } }
        if (best !== h.by) { h.by = best; h.grip = 0; } if (!best) { if (!h.free && dt > 0) heard(app, 'net.free', p, 5); h.free = Math.min(1, h.free + dt / 0.8); if (h.free < 1) this._cage(p, [0, 1, 0], (1 - h.free) * (1 - h.free) * 2.2, 6.2 + 9 * h.free); continue; }
        h.grip = Math.min(1, h.grip + dt / 0.45); const a = [near(best.p[0], p[0]), best.p[1], near(best.p[2], p[2])], g = h.grip * h.grip * (3 - 2 * h.grip); this._beam(a, p, 0.5, 5.4, 1, h.ph, flick, g < 1 ? -(1 - g) : 0); const v = this._v.set(a[0] - p[0], a[1] - p[1], a[2] - p[2]).normalize(); this._cage(p, [v.x, v.y, v.z], g, 6.2);
      }
      for (const q of [B, this.cages]) { q.g.instanceCount = q.n; q.h.visible = q.n > 0; for (const k in q.A) q.A[k].needsUpdate = true; } this.web.h.visible = n > 0;
      this._through(app, dt);
    }
    _cage(p, d, k, r) { const c = this.cages, i = c.n; if (i >= c.max) return; c.n = i + 1; const a = c.A.aA.array, b = c.A.aB.array, j = i * 4; a[j] = p[0]; a[j + 1] = p[1]; a[j + 2] = p[2]; a[j + 3] = r; b[j] = d[0]; b[j + 1] = d[1]; b[j + 2] = d[2]; b[j + 3] = k; }
    // the pilot flies through a beam: sparks along his wings, nothing else (the mission knows no such thing)
    _through(app, dt) {
      const p = app.shipMesh && app.shipMesh.position; if (!p || !(dt > 0) || !app.fx || app.mode !== 'flight') { this.hum(app, 1e9); return; } const S = this.sats; let far = 1e9;
      for (const l of this.links) { if (l.dead) continue; const a = S[l.a].p, b = S[l.b].p, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], t = SF.clamp(((p.x - a[0]) * d[0] + (p.y - a[1]) * d[1] + (p.z - a[2]) * d[2]) / L2, 0, 1), x = a[0] + d[0] * t, y = a[1] + d[1] * t, z = a[2] + d[2] * t, r = Math.hypot(p.x - x, p.y - y, p.z - z); far = Math.min(far, r); if (r < 5.5 && Math.random() < dt * 40) { app.fx.sparks(p.x + (x - p.x) * 0.5, p.y + (y - p.y) * 0.5, p.z + (z - p.z) * 0.5, 4, 22, 0.22, [3, 1.6, 5], 0.45); app.fx.glow(p.x, p.y, p.z, 40, 0.6, 0.3, 1.0, 1.6); } }
      this.hum(app, far);
    }
    // what is under such tension hums, the nearer the louder (r: to the nearest beam, scene units; a beam is 2 thick)
    hum(app, r) { const on = r < HEAR; if (!on && !this.hums) return; this.hums = on; if (app.audio && app.audio.loop) app.audio.loop('nethum', 'net.hum', on, { db: -2 - 28 * Math.pow(Math.min(1, r / HEAR), 0.7), rate: 1 + 0.10 * Math.max(0, 1 - r / 12), fade: 0.4 }); }
  }
  SF.TractorNet = TractorNet; SF.netFields = fields;
  SF.addPart({ id: 'net', boot(app) { if (SF.gfx.fxScene && app.crafts && app.fighterView) app.net = new TractorNet(); }, map(app, game) { if (app.net) { app.net.hum(app, 1e9); app.net.begin(game); } }, stop(app) { if (app.net) app.net.hum(app, 1e9); }, frame(app, camera, dt) { if (app.net) app.net.update(app, dt); } });
})(typeof window !== 'undefined' ? window : globalThis);
