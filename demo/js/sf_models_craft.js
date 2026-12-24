// sf_models_craft.js — satellites (ship type 80) and ground vehicles (types 112 and 113), built from SF.craftKit like the fighters. invented look, our own designs on the collision boxes of the
// ships records (C45; they are the same in every graphics set):
//   SATELLITE  80    a hub with two long wings of cells that whirl round it (the simulation turns it 0.78 times a second), a crown above and, hanging below and not turning with it, an eye
//                    that looks at the pilot
//   CARRIER    112   a missile carrier on ten axles: slanted cab, a missile lying in its cradles, the launch-control house behind it with a radar that turns
//   TANK       113   a hull between four track pods, a broad eight-sided turret with rockets at its sides and one heavy gun: turret and gun follow the pilot, the belts run
// The enemy's: dark iron with one strong red or amber, serrated wings, ember eyes; ours: white and azure, square blue wings.
// SF.buildCraftParts(rec, side, { torn }) at the level of now (SF.atLevel) -> { design, shape, hinges, hull, wingL, wingR, tail, nose, whole } : MeshBuilder, model units (16 a cell, nose to -Z).
//   What the five parts are (what flies off as section 0..4):   SATELLITE hub, wing, wing, crown, eye   CARRIER bed, missile, (fins of it), house, cab   TANK hull, tracks, tracks, turret, gun
// SF.buildCraft(rec, side, far) -> { design, side, parts: [five builders], whole } for tests and tools.
(function (root) {
  'use strict';
  const SF = root.SF, U = 16, P24 = 16777216, PARTS = SF.FIGHTER_PARTS, UP = [0, 1, 0], DUSK = SF.shipModel.DUSK, { face } = SF.shipModel.tools, { sub, cross, unit, lerp, go } = SF.craftKit.v, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const RUBBER = [0.055, 0.053, 0.057], IRON = { base: 'foe', dark: [0.075, 0.072, 0.080], steel: [0.46, 0.44, 0.43], iron: [0.25, 0.24, 0.25] }, OURS = { base: 'friend', hull: [0.83, 0.845, 0.86], hull2: [0.085, 0.235, 0.47], band: [0.045, 0.295, 0.68], line: [0.93, 0.42, 0.07], dark: [0.12, 0.14, 0.17], steel: [0.66, 0.68, 0.70], iron: [0.36, 0.38, 0.41] };
  const FOE = {
    SATELLITE: { hull: [0.30, 0.285, 0.305], hull2: [0.125, 0.115, 0.13], band: [0.62, 0.055, 0.045], line: [0.74, 0.66, 0.52] },
    TANK: { hull: [0.50, 0.046, 0.040], hull2: [0.150, 0.140, 0.150], band: [0.86, 0.47, 0.06], line: [0.74, 0.66, 0.52] },
    CARRIER: { hull: [0.36, 0.05, 0.075], hull2: [0.150, 0.140, 0.150], band: [0.86, 0.47, 0.06], line: [0.74, 0.66, 0.52] },
  };
  const EMBER = [1.0, 0.24, 0.07], AZURE = [0.42, 0.80, 1.0];

  // ---- flat things, wound the right way whatever the order of their points is
  const quad = (C, P, N, sky) => { if (dot(cross(sub(P[1], P[0]), sub(P[2], P[0])), N) < 0) P = [P[1], P[0], P[3], P[2]]; face(C.mb, P, [N, N, N, N], null, sky || 0); };
  const mid = (R) => { const c = [0, 0, 0]; for (const p of R) for (let k = 0; k < 3; k++) c[k] += p[k] / R.length; return c; };
  // a prism: an outline [[z, y] ..] (convex) drawn from x0 to x1
  function prism(C, O, x0, x1, m, shade) { let A = O.map(([z, y]) => [x0, y, z]), B = O.map(([z, y]) => [x1, y, z]); const c = lerp(mid(A), mid(B), 0.5), n = cross(sub(A[1], A[0]), sub(B[0], A[0])); if (dot(n, sub(lerp(A[0], B[1], 0.5), c)) < 0) { A.reverse(); B.reverse(); } C.k.wedge(A, B, m, shade); }
  // plates between outlines [[x, y, z] ..] that lie above one another; mat(side, floor) -> [material, shade]
  function plates(C, R, mat, o) {
    if (C.near) { C.k.mat('dark', 0.5); const In = R.map((r) => { const m = mid(r); return r.map((q) => [m[0] + (q[0] - m[0]) * 0.988, q[1], m[2] + (q[2] - m[2]) * 0.988]); }); for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < R[0].length; i++) { const q = [In[j][i], In[j][(i + 1) % R[0].length], In[j + 1][(i + 1) % R[0].length], In[j + 1][i]]; quad(C, q, sub(mid(q), lerp(mid(R[j]), mid(R[j + 1]), 0.5))); } }      // what one sees through the gaps
    const n = R[0].length; for (let j = 0; j + 1 < R.length; j++) { const ax = lerp(mid(R[j]), mid(R[j + 1]), 0.5); for (let i = 0; i < n; i++) { const q = [R[j][i], R[j][(i + 1) % n], R[j + 1][(i + 1) % n], R[j + 1][i]], N = cross(sub(q[1], q[0]), sub(q[3], q[0])), m = mat(i, j), p = dot(N, sub(mid(q), ax)) > 0 ? q : [q[1], q[0], q[3], q[2]]; C.k.skin(p[0], p[1], p[2], p[3], Object.assign({ size: 5, lift: 0.05, mat: m[0], shade: m[1], mix: { vent: 0, hatch: 0.12, bay: 0, inset: 0 } }, o)); } }
  }
  const disc = (C, p, N, r, n, sky) => { const u = unit(Math.abs(N[1]) > 0.9 ? [1, 0, 0] : cross(UP, N)), v = cross(N, u); for (let i = 0; i < n; i += 2) { const a = (q) => { const w = q / n * 2 * Math.PI; return [0, 1, 2].map((k) => p[k] + (u[k] * Math.cos(w) + v[k] * Math.sin(w)) * r); }; quad(C, [p, a(i), a(i + 1), a(i + 2)], N, sky); } };

  const DESIGN = {
    // ---- the watcher. Its box: 9.9 wide, 18 high, 52 long; the wings stand askew like the blades of a propeller, so they are seen from every side
    SATELLITE(C, c) {
      const F = C.side === 1, near = C.near, l = C.lod, lamp = F ? AZURE : EMBER, ring = (y, P, m, s, o) => { C.k.mat(m, s); C.k.on([0, y, 0], '+y', () => C.k.lathe(P, Object.assign({ seg: l > 1 ? 20 : 16, smooth: true }, o))); };
      // the hub: a drum with a glowing slit round it
      C.to('hull'); ring(0, [[2.6, -1.7], [4.3, -1.5], [4.9, -0.75], [4.9, -0.15]], F ? 'hull' : 'hull2', 1); ring(0, [[4.9, 0.55], [4.9, 1.3], [4.2, 2.15], [1.3, 2.7]], F ? 'hull' : 'hull', 1); C.glow(lamp, F ? 0.9 : 1.1); C.k.on([0, 0, 0], '+y', () => C.k.lathe([[4.62, -0.15], [4.62, 0.55]], { seg: 16, smooth: true })); if (near) { C.k.mat('dark', 0.6); C.k.on([0, 0, 0], '+y', () => { C.k.lathe([[4.9, -0.15], [4.62, -0.15]], { seg: 16 }); C.k.lathe([[4.62, 0.55], [4.9, 0.55]], { seg: 16 }); }); }
      for (let i = 0; i < (near ? 8 : 0); i++) { const a = (i + 0.5) / 8 * 2 * Math.PI, s = Math.sin(a), q = Math.cos(a); C.k.at(s * 3.6, 1.55, q * 3.6, a, () => C.k.slab(-0.55, 0, -0.7, 0.55, 0.75, 0.55, 0.08, i & 1 ? 'band' : 'dark')); }
      ring(0, [[0.0, -1.9], [2.7, -1.7]], 'dark', 0.6);
      // two wings: a spar, three fields of cells on each, the enemy's cut like feathers
      const T = 48 * Math.PI / 180, R = [Math.cos(T), Math.sin(T), 0], N = [-Math.sin(T), Math.cos(T), 0], cell = F ? [[0.035, 0.085, 0.26], [0.05, 0.13, 0.36]] : [[0.115, 0.024, 0.034], [0.19, 0.035, 0.040]];
      const G = F ? [[6.4, 12.4, -6.2, 6.2, -6.2, 6.2], [13.0, 19.0, -6.2, 6.2, -6.2, 6.2], [19.6, 25.5, -6.2, 6.2, -6.2, 6.2]] : [[6.2, 12.8, -3.2, 6.3, -6.3, 5.9], [13.1, 19.4, -3.4, 5.7, -5.9, 5.1], [19.7, 25.7, -3.0, 4.9, -5.0, 1.4]];      // from, to along the wing; edges at the near and at the far end
      for (const d of [-1, 1]) {
        C.to(d < 0 ? 'wingL' : 'wingR'); const at = (w, z, h) => [R[0] * w * d + N[0] * h * d, 0.35 + R[1] * w + N[1] * h, z * d], n = [N[0] * d, N[1], 0], back = [-n[0], -n[1], 0], m = (q) => (d < 0 ? C.k.mat(...q) : C.k.mat(...q));
        C.k.tube([0, 0.35, 3.6 * d], [0, 0.35, 25.4 * d], 0.42, 0.22, 7, 'steel'); if (near) for (const x of [-1, 1]) C.k.tube([0, 0.35, 4.4 * d], at(x * 4.2, 7.0, -0.25), 0.14, 0.14, 5, 'steel');
        for (const [z0, z1, a0, b0, a1, b1] of G) {
          const e = (v, w, h) => at(a0 + (a1 - a0) * v + (b0 - a0 + (b1 - a1 - b0 + a0) * v) * w, z0 + (z1 - z0) * v, h), P = [e(0, 0, 0), e(0, 1, 0), e(1, 1, 0), e(1, 0, 0)], H = 0.16, nx = l === 0 ? 8 : l === 1 ? 5 : 1, ny = l === 0 ? 5 : l === 1 ? 3 : 1, u0 = 0.045, v0 = 0.05;
          m([F ? 'steel' : 'line', 0.92]); quad(C, [e(0, 0, H), e(0, 1, H), e(1, 1, H), e(1, 0, H)], n); if (l < 3) for (let i = 0; i < 4; i++) { const A = P[i], B = P[(i + 1) % 4], O = unit(sub(lerp(A, B, 0.5), mid(P))); quad(C, [go(A, n, H), go(B, n, H), go(B, n, -H), go(A, n, -H)], O); }
          m(['hull2', 0.9]); quad(C, [e(0, 0, -H), e(0, 1, -H), e(1, 1, -H), e(1, 0, -H)], back);
          for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const g = 0.10 / nx, k = 0.09 / ny, w0 = u0 + (1 - 2 * u0) * (i / nx + (i ? g : 0)), w1 = u0 + (1 - 2 * u0) * ((i + 1) / nx - (i + 1 < nx ? g : 0)), q0 = v0 + (1 - 2 * v0) * (j / ny + (j ? k : 0)), q1 = v0 + (1 - 2 * v0) * ((j + 1) / ny - (j + 1 < ny ? k : 0)); C.mb.setMaterial(...cell[(i + j) & 1], 1, 0, 0.16, 0, 0); quad(C, [e(q0, w0, H + 0.05), e(q0, w1, H + 0.05), e(q1, w1, H + 0.05), e(q1, w0, H + 0.05)], n); }
          if (near) for (const w of [0.2, 0.5, 0.8]) { C.k.mat('steel', 0.8); const A = e(0.04, w - 0.015, -H - 0.10), B = e(0.04, w + 0.015, -H - 0.10), D = e(0.96, w + 0.015, -H - 0.10), E = e(0.96, w - 0.015, -H - 0.10); quad(C, [A, B, D, E], back); }
          C.glow(lamp, 1.0); C.mb.lamp = DUSK; for (const h of [H + 0.09, -H - 0.09]) quad(C, [e(0.04, 0.955, h), e(0.04, 0.995, h), e(0.96, 0.995, h), e(0.96, 0.955, h)], h > 0 ? n : back); C.mb.lamp = 0;
        }
        C.lamp(0, 0.35, 25.55 * d, 0.30);
      }
      // the crown: the enemy's horns, our dish and mast
      C.to('tail'); C.k.tube([0, 2.4, 0], [0, 6.4, 0], 0.95, 0.5, 8, 'iron'); if (near) C.k.tube([0, 4.0, 0], [0, 4.6, 0], 1.15, 1.15, 10, 'steel');
      if (F) { C.k.mat('hull', 1); C.k.on([0, 6.2, 0], '+y', () => C.k.lathe([[0.6, 0], [2.0, 0.55], [3.1, 1.6]], { seg: 14, smooth: true })); C.k.mat('steel', 0.9); C.k.on([0, 6.2, 0], '+y', () => C.k.lathe([[3.1, 1.6], [1.9, 0.75], [0, 0.35]], { seg: 14, smooth: true })); if (l < 3) C.k.tube([0, 6.4, 0], [0, 9.9, 0], 0.14, 0.09, 5, 'steel'); else C.box(-0.14, 6.4, -0.14, 0.14, 10.0, 0.14, 'steel'); }
      else for (const d of [-1, 1]) { const S = (h) => { const z = d * (0.8 + 3.7 * Math.sin(h * 1.9)), b = 1.9 * (1 - h) + 0.30; return { a: [0, 2.6 + 7.4 * h, z - b * 0.5], b: [0, 2.6 + 7.4 * h, z + b * 0.5], t: 0.26 * (1 - 0.7 * h), up: [1, 0, 0] }; }; C.wing(S, [0, '0.18', 0.36, '0.54', 0.72, 1], { sharp: true, paint: (h) => (h > 0.6 ? ['line', 1] : ['band', 1]) }); }
      C.lamp(0, F ? 9.95 : 6.7, 0, 0.34);
      // the eye: a ball in a fork, a ring, an iris that glows
      C.to('nose'); const y = -4.3, h = C.hinge('eye', [0, y, 0], [1, 0, 0], 0, 'barrel'); C.k.tube([0, -1.8, 0], [0, -1.0, 0], 1.5, 1.9, 10, 'iron'); C.mb.lamp = h;
      const eye = (P, m, s, o) => { if (m) C.k.mat(m, s); C.k.on([0, y, 0], '-z', () => C.k.lathe(P, Object.assign({ seg: 16, smooth: true }, o))); }; eye([[0, -3.65], [1.9, -3.1], [3.2, -1.75], [3.65, 0], [3.35, 1.45]], F ? 'hull' : 'hull2', 1); eye([[3.35, 1.45], [2.65, 2.5]], 'band', 1); eye([[2.65, 2.5], [2.30, 2.85], [2.10, 2.55]], 'steel', 0.9); eye([[2.10, 2.55], [1.75, 1.95]], 'dark', 0.5); C.glow(lamp, F ? 1.4 : 2.0); eye([[1.75, 1.95], [0.95, 2.15]]); C.glow(F ? [0.02, 0.05, 0.10] : [0.10, 0.004, 0.002], 0.2); eye([[0.95, 2.15], [0, 2.30]]);
      if (near) { for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2, s = Math.sin(a), q = Math.cos(a); C.k.mat(F ? 'line' : 'line', 1); C.k.on([0, y, 0], '-z', () => { C.mb.push().rotateZ(a); C.k.wedge([[-0.42, 2.2, 1.9], [0.42, 2.2, 1.9], [0.42, 3.4, 1.3], [-0.42, 3.4, 1.3]], [[-0.10, 1.9, 3.35], [0.10, 1.9, 3.35], [0.14, 2.6, 2.9], [-0.14, 2.6, 2.9]]); C.mb.pop(); }); } }
      C.mb.lamp = 0;
    },

    // ---- the crusher. Boxes: hull 19.8 x 9.9 x 35.8, turret 16 x 12 x 16, gun 16 long
    TANK(C, c) {
      const F = C.side === 1, near = C.near, l = C.lod, k = () => C.k, lamp = F ? AZURE : EMBER, SIDE = [[-1, 'wingL'], [1, 'wingR']];
      // the belt: its line seen from the side (z, y), one pad after the other along it; every stretch slides one pad's length on and starts anew
      const B = [[-5.3, 0.35], [5.3, 0.35], [7.0, 1.45], [7.75, 3.3], [7.0, 5.1], [5.3, 6.1], [-5.3, 6.1], [-7.0, 5.1], [-7.75, 3.3], [-7.0, 1.45]], nb = B.length, seg = B.map((a, i) => { const b = B[(i + 1) % nb], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, L, t: [0, (b[1] - a[1]) / L, (b[0] - a[0]) / L] }; }), all = seg.reduce((s, q) => s + q.L, 0), np = 27, step = all / np;
      const hs = near ? seg.map((q, i) => C.hinge('belt' + i, [0, 0, 0], q.t, step, 'slide')) : [];
      for (const [s, part] of SIDE) for (const zc of [-9.85, 9.85]) {
        C.to(part); const x0 = s * 5.5, x1 = s * 9.75, X = [Math.min(x0, x1), Math.max(x0, x1)], out = [s, 0, 0], p = (i, x, r) => { const q = B[i % nb]; return [x, 3.25 + (q[1] - 3.25) * r, zc + q[0] * r]; };
        for (let i = 0; i < nb; i++) { const q = seg[i], n = [0, -q.t[2], q.t[1]]; C.k.mat(near ? RUBBER : [0.10, 0.095, 0.095], 1); quad(C, [p(i, X[0], 1), p(i, X[1], 1), p(i + 1, X[1], 1), p(i + 1, X[0], 1)], n); if (l < 3) { C.k.mat('iron', 0.62); quad(C, [p(i, x1, 1), p(i + 1, x1, 1), p(i + 1, x1, 0.84), p(i, x1, 0.84)], out); C.k.mat('dark', 0.5); quad(C, [p(i, x1, 0.84), p(i + 1, x1, 0.84), p(i + 1, x1 - s * 0.5, 0.84), p(i, x1 - s * 0.5, 0.84)], [0, -n[1], -n[2]], 0.4); } }
        const rim = B.map((q, i) => p(i, x1 - s * (l < 3 ? 0.5 : 0), l < 3 ? 0.85 : 1)); C.lid(rim, out, 'dark', 0.55, 0.3); C.lid(B.map((q, i) => p(i, x0, 1)), [-s, 0, 0], 'dark', 0.5);
        if (near) {
          let g = 0, i = 0; for (let j = 0; j < np; j++) { const at = j * step; while (at > g + seg[i].L + 1e-6) { g += seg[i].L; i++; } const q = seg[i], n = [0, -q.t[2], q.t[1]], o = [0, q.a[1] + q.t[1] * (at - g), zc + q.a[0] + q.t[2] * (at - g)], h = step * 0.39, T = (x, a, b) => [x, o[1] + q.t[1] * a + n[1] * b, o[2] + q.t[2] * a + n[2] * b], xs = [X[0] + 0.03, X[1] - 0.03]; C.mb.lamp = hs[i]; C.k.mat('iron', 0.95 + 0.1 * (j & 1)); quad(C, [T(xs[0], -h, 0.34), T(xs[1], -h, 0.34), T(xs[1], h, 0.34), T(xs[0], h, 0.34)], n); C.k.mat('iron', 0.7); for (const e of [-1, 1]) quad(C, [T(xs[0], h * e, 0), T(xs[1], h * e, 0), T(xs[1], h * e, 0.34), T(xs[0], h * e, 0.34)], [0, q.t[1] * e, q.t[2] * e]); for (const w of [0, 1]) quad(C, [T(xs[w], -h, 0), T(xs[w], h, 0), T(xs[w], h, 0.34), T(xs[w], -h, 0.34)], [w ? 1 : -1, 0, 0]); }
          C.mb.lamp = 0; for (const [z, y, r] of [[-4.4, 1.95, 1.45], [-1.45, 1.95, 1.45], [1.45, 1.95, 1.45], [4.4, 1.95, 1.45], [-5.9, 3.4, 1.55], [5.9, 3.4, 1.55]]) { C.k.tube([x1 - s * 0.52, y, zc + z], [x1 - s * 0.05, y, zc + z], r, r * 0.92, 10, 'hull2'); C.k.tube([x1 - s * 0.08, y, zc + z], [x1 + s * 0.06, y, zc + z], r * 0.42, r * 0.34, 6, 'steel'); }
        }
        // the plate over it, and a skirt: the strong colour
        prism(C, [[zc - 8.05, 6.55], [zc - 6.5, 8.25], [zc + 6.5, 8.25], [zc + 8.05, 6.55]], s * 5.05, s * 9.9, 'hull', near ? 0.8 : 1); if (near) for (const [a, b] of [[[-8.05, 6.55], [-6.5, 8.25]], [[-6.5, 8.25], [6.5, 8.25]], [[6.5, 8.25], [8.05, 6.55]]]) { const P = [[s * 5.2, a[1], zc + a[0]], [s * 9.75, a[1], zc + a[0]], [s * 9.75, b[1], zc + b[0]], [s * 5.2, b[1], zc + b[0]]], up = cross(sub(P[1], P[0]), sub(P[3], P[0]))[1] > 0 ? P : [P[1], P[0], P[3], P[2]]; C.k.skin(...up, { size: 3.6, lift: 0.035, mat: 'hull', mix: { vent: 0, hatch: 0.18, bay: 0, inset: 0 } }); } if (l < 3) { C.k.mat('line', 1); quad(C, [[s * 8.6, 8.38, zc - 6.2], [s * 9.2, 8.38, zc - 6.2], [s * 9.2, 8.38, zc + 6.2], [s * 8.6, 8.38, zc + 6.2]], UP); }
        if (l < 3) for (const z of [-3.2, 3.2]) C.k.slab(...(s > 0 ? [9.58] : [-9.92]), 4.35, zc + z - 3.0, ...(s > 0 ? [9.92] : [-9.58]), 6.75, zc + z + 3.0, near ? 0.10 : 0, 'hull', z < 0 ? 0.92 : 1);
        C.lost((x, z) => [x, 8.26, z], UP, Math.min(s * 5.7, s * 8.2), zc - 3.6, Math.max(s * 5.7, s * 8.2), zc + 2.2, (s > 0) === (zc > 0) ? 0 : 1, 'hull'); if (near) C.k.slab(Math.min(s * 5.6, s * 8.0), 8.2, zc + 3.4, Math.max(s * 5.6, s * 8.0), 9.4, zc + 6.0, 0.15, 'hull2');
      }
      // the hull between them: a boat of iron, a ram with teeth, lamps behind slits, two stacks
      C.to('hull').pod(0, 5.75, [[-16.2, 3.6, 1.7, 5], [-13.2, 5.2, 3.0, 6], [11.5, 5.3, 3.75, 7], [15.0, 5.0, 3.3, 6], [17.4, 4.2, 2.5, 5]], { seg: 16, front: 'iron', back: 'grille', joints: [-13.2], paint: (a, z) => (z < -13.2 ? ['hull', 1] : ['hull2', 1]) });
      for (const x of near ? [-3.0, -1.0, 1.0, 3.0] : []) C.k.tube([x, 4.7, -15.9], [x, 4.3, -17.9], 0.72, 0.06, 6, F ? 'line' : 'line'); for (const s of [-1, 1]) { C.glow(F ? [0.85, 0.95, 1.0] : [1.0, 0.45, 0.14], 1.8); quad(C, [[s * 1.3, 6.45, -16.26], [s * 3.1, 6.45, -16.26], [s * 3.1, 7.0, -16.26], [s * 1.3, 7.0, -16.26]], [0, 0, -1]); if (l < 3) { C.k.tube([s * 3.3, 8.6, 14.0], [s * 3.3, 10.6, 14.7], 0.85, 0.95, 9, 'iron'); C.glow([0.9, 0.24, 0.05], 0.7); disc(C, [s * 3.3, 10.5, 14.68], UP, 0.72, 8, 0.3); } }
      if (near) C.k.on([0, 9.50, 11.4], '+y', () => { C.k.vent(0, 0, 5.0, 3.0); }); C.k.tube([0, 9.2, 0], [0, 10.7, 0], 6.7, 6.4, 18, 'dark');
      // the turret
      C.to('tail'); const aim = C.hinge('turret', [0, 14, 0], UP, 0, 'aim'), O = [[-3.1, -7.95], [3.1, -7.95], [7.95, -2.4], [7.95, 4.4], [5.0, 7.95], [-5.0, 7.95], [-7.95, 4.4], [-7.95, -2.4]], ring = (y, q, dz) => O.map(([x, z]) => [x * q, y, z * q + (dz || 0)]), RR = [ring(10.5, 0.88), ring(12.6, 1), ring(17.3, 0.70, 0.9)]; C.mb.lamp = aim;
      plates(C, RR, (i, j) => (j === 0 ? ['hull2', 0.9] : i === 2 || i === 6 ? ['hull', 1] : i === 4 ? ['hull2', 1] : ['hull', i === 0 ? 1 : 0.96])); C.lid(RR[2], UP, 'hull2', 1); C.lid(RR[0], [0, -1, 0], 'dark', 0.5);
      if (l < 3) { C.k.mat('line', 1); quad(C, [[-0.75, 17.36, -4.2], [0.75, 17.36, -4.2], [0.75, 17.36, 5.6], [-0.75, 17.36, 5.6]], UP); }
      C.k.tube([-2.9, 17.2, 2.6], [-2.9, 18.7, 2.6], 1.75, 1.55, 10, 'hull'); if (near) { C.k.tube([-2.9, 18.65, 2.6], [-2.9, 18.95, 2.6], 1.25, 1.1, 10, 'steel'); C.glow(lamp, 1.4); C.k.tube([-2.9, 18.0, 2.6], [-2.9, 18.35, 2.6], 1.72, 1.70, 10); }
      C.k.slab(1.7, 17.2, -2.2, 4.3, 19.5, 1.0, near ? 0.25 : 0, 'hull2'); C.glow(lamp, 2.2); C.k.on([3.0, 18.4, -2.22], '-z', () => C.k.lathe([[0.85, 0], [0.5, 0.22], [0, 0.30]], { seg: near ? 12 : 6 }));
      for (const s of [-1, 1]) { const a = s > 0 ? 5.7 : -7.95, b = s > 0 ? 7.95 : -5.7; C.k.slab(a, 15.6, -1.4, b, 18.9, 6.2, near ? 0.2 : 0, 'hull2'); C.k.mat('band', 1); quad(C, [[a, 18.94, 0.2], [b, 18.94, 0.2], [b, 18.94, 1.6], [a, 18.94, 1.6]], UP); for (let i = 0; i < (l < 3 ? 4 : 0); i++) { const x = (a + b) / 2 + (i & 1 ? 0.55 : -0.55), y = i < 2 ? 16.5 : 18.0; C.k.mat('dark', 0.35); disc(C, [x, y, -1.45], [0, 0, -1], 0.48, 8, 0.5); C.glow(lamp, 0.9); disc(C, [x, y, -1.50], [0, 0, -1], 0.20, 6); } }
      if (near) { C.lost((x, z) => [x, 17.36, z], UP, 0.9, 1.9, 3.1, 5.4, 0, 'hull2'); C.k.tube([-4.2, 17.2, 5.6], [-4.4, 21.7, 6.0], 0.10, 0.05, 5, 'steel'); } else C.box(-4.42, 17.2, 5.86, -4.22, 21.8, 6.06, 'steel'); C.mb.lamp = aim; C.lamp(-4.4, 21.65, 6.0, 0.24);
      // the gun: it is lifted at its bearing and turns with the turret
      C.to('nose'); C.mb.lamp = C.hinge('gun', [0, 14, -6.4], [1, 0, 0], 0, 'barrel'); C.pod(0, 14, [[-10.6, 1.75, 1.55, 4], [-9.0, 2.45, 1.95, 5], [-6.2, 2.6, 2.0, 5]], { seg: 12, front: 'dark', paint: () => ['hull2', 1] });
      C.pod(0, 14, [[-21.7, 1.10, 1.10, 2], [-15.9, 1.22, 1.22, 2], [-15.8, 1.58, 1.58, 2], [-12.4, 1.66, 1.66, 2], [-12.3, 1.36, 1.36, 2], [-10.0, 1.42, 1.42, 2]], { seg: 12, paint: (a, z) => (z < -15.85 ? ['iron', 1.1] : z < -12.35 ? ['band', 1] : ['iron', 0.9]) }); C.mb.lamp = C.hinge('gun'); C.pod(0, 14, [[-24.0, 1.62, 1.50, 3], [-23.2, 1.80, 1.66, 3], [-22.1, 1.80, 1.66, 3], [-21.4, 1.30, 1.25, 2.4]], { seg: 12, mouth: 1.3, lip: 'steel', back: 'dark', paint: () => ['hull2', 1] }); C.mb.lamp = C.hinge('gun'); C.glow(F ? [0.06, 0.16, 0.34] : [0.42, 0.055, 0.015], 0.5); disc(C, [0, 14, -23.0], [0, 0, -1], 1.0, near ? 12 : 8); C.mb.lamp = 0;
    },

    // ---- the carrier. Boxes: bed 8 x 4 x 68, cab 8 x 8 x 8, missile 8 x 8 x 48, house 16 x 16 x 15
    CARRIER(C, c) {
      const F = C.side === 1, near = C.near, l = C.lod, lamp = F ? AZURE : EMBER, AX = [-40.6, -36.6, -29.4, -25.4, -13.6, -9.6, 1.4, 5.4, 18.6, 22.6];
      C.to('hull'); for (const s of [-1, 1]) C.k.slab(Math.min(s * 0.9, s * 2.1), 2.0, -43.0, Math.max(s * 0.9, s * 2.1), 3.7, 23.9, near ? 0.12 : 0, 'hull2');
      C.k.slab(-2.2, 3.4, -35.4, 2.2, 3.95, 16.6, 0, 'iron', 0.8); for (const [a, b] of [[-35.2, -22.0], [-17.6, -5.6], [-3.6, 10.6]]) for (const s of [-1, 1]) prism(C, [[a, 3.1], [a + 1.6, 4.0], [b - 1.6, 4.0], [b, 3.1]], s * 2.2, s * 3.98, 'hull', 1);
      if (l < 3) for (const s of [-1, 1]) { C.k.mat('line', 1); quad(C, [[s * 2.12, 2.5, -34.8], [s * 2.12, 3.0, -34.8], [s * 2.12, 3.0, 23.6], [s * 2.12, 2.5, 23.6]], [s, 0, 0]); }
      // wheels: every axle rolls
      AX.forEach((z, i) => { if (l > 2) { const w = i > 7 ? 6.6 : 3.95; C.box(-w, 0.05, z - 1.8, w, 4.0, z + 1.8, RUBBER); return; } const h = near ? C.hinge('axle' + i, [0, 2.05, z], [1, 0, 0], 2.05, 'wheel') : 0, wide = i > 7; for (const s of [-1, 1]) { const a = s * (wide ? 4.6 : 2.35), b = s * (wide ? 6.6 : 3.95); C.mb.lamp = h; C.k.tube([a, 2.05, z], [b, 2.05, z], 2.05, 2.05, l === 0 ? 20 : l === 1 ? 12 : 8, RUBBER); C.k.tube([b - s * 0.1, 2.05, z], [b + s * 0.05, 2.05, z], 1.12, 0.95, near ? 5 : 6, 'steel'); if (near) for (let j = 0; j < 5; j++) { const w = j / 5 * 2 * Math.PI; C.k.mat('dark', 0.8); quad(C, [[-0.16, -0.05], [0.16, -0.05], [0.16, 0.65], [-0.16, 0.65]].map(([u, v]) => { const y = v + 0.25; return [b + s * 0.07, 2.05 + Math.cos(w) * y - Math.sin(w) * u, z + Math.sin(w) * y + Math.cos(w) * u]; }), [s, 0, 0]); } C.mb.lamp = 0; } if (wide) C.k.tube([-4.6, 2.05, z], [4.6, 2.05, z], 0.4, 0.4, 6, 'iron'); });
      // cradles
      for (const z of [-24.5, -7.6, 8.4]) { for (const s of [-1, 1]) prism(C, [[z - 1.0, 3.9], [z - 0.7, 9.2], [z + 0.7, 9.2], [z + 1.0, 3.9]], s * 2.6, s * 3.6, 'hull2', 1); C.k.slab(-3.2, 3.9, z - 0.8, 3.2, 8.2, z + 0.8, 0, 'hull2', 0.85); }
      // the cab: a wedge with a slanted window over its whole width
      C.to('nose'); prism(C, [[-43.8, 4.1], [-43.8, 7.4], [-41.9, 11.7], [-41.2, 12.0], [-35.9, 12.0], [-35.9, 4.1]], -3.98, 3.98, 'hull', 1); const slant = (x, v, h) => { const d = unit([0, 1.9, 4.3]); return [x, 7.4 + 4.3 * v + d[1] * h, -43.8 + 1.9 * v - d[2] * h]; }, sn = unit([0, 1.9, -4.3]); C.k.mat('dark', 0.5); quad(C, [slant(-3.7, 0.06, 0.03), slant(3.7, 0.06, 0.03), slant(3.7, 0.94, 0.03), slant(-3.7, 0.94, 0.03)], sn);
      C.mb.setMaterial(...(F ? [0.05, 0.13, 0.22] : [0.17, 0.03, 0.022]), 1, F ? 0 : 0.5, 0.08, 1, 0); for (const [a, b] of near ? [[-3.55, -0.12], [0.12, 3.55]] : [[-3.6, 3.6]]) quad(C, [slant(a, 0.10, 0.08), slant(b, 0.10, 0.08), slant(b, 0.90, 0.08), slant(a, 0.90, 0.08)], sn);
      for (const s of [-1, 1]) { C.mb.setMaterial(...(F ? [0.05, 0.13, 0.22] : [0.17, 0.03, 0.022]), 1, F ? 0 : 0.5, 0.08, 1, 0); quad(C, [[s * 4.0, 8.0, -42.6], [s * 4.0, 8.0, -39.4], [s * 4.0, 11.0, -39.4], [s * 4.0, 11.0, -41.5]], [s, 0, 0]); C.k.mat('band', 1); quad(C, [[s * 4.0, 5.6, -43.6], [s * 4.0, 5.6, -36.0], [s * 4.0, 7.0, -36.0], [s * 4.0, 7.0, -43.6]], [s, 0, 0]); C.glow(F ? [0.9, 0.96, 1.0] : [1.0, 0.45, 0.14], 1.7); quad(C, [[s * 2.2, 5.3, -43.84], [s * 3.6, 5.3, -43.84], [s * 3.6, 6.1, -43.84], [s * 2.2, 6.1, -43.84]], [0, 0, -1]); if (near) C.k.slab(Math.min(s * 3.9, s * 3.4), 12.0, -41.0, Math.max(s * 3.9, s * 3.4), 12.4, -36.4, 0.1, 'hull2'); }
      C.k.slab(-3.98, 4.0, -43.95, 3.98, 4.8, -42.0, near ? 0.1 : 0, 'line'); if (near) { C.k.tube([-2.6, 12, -36.8], [-2.6, 13.6, -36.8], 0.30, 0.34, 8, 'steel'); C.k.on([0, 12.02, -38.6], '+y', () => C.k.hatch(0, 0, 2.4, 2.4)); }
      // the missile
      C.to('wingL'); const y = 12; C.pod(0, y, [[-31.9, 0.12, 0.12, 2], [-31.0, 0.95, 0.95, 2], [-29.2, 1.95, 1.95, 2], [-26.6, 2.85, 2.85, 2], [-23.2, 3.45, 3.45, 2], [-19.6, 3.70, 3.70, 2], [-16.0, 3.70, 3.70, 2], [-13.6, 3.70, 3.70, 2], [6.0, 3.70, 3.70, 2], [8.0, 3.70, 3.70, 2], [13.2, 3.70, 3.70, 2], [14.4, 3.2, 3.2, 2]], { seg: 16, thin: [-31.0, -16.0, 6.0], joints: [-19.6, 13.2], back: 'dark', paint: (a, z) => (z < -29.2 ? ['line', 1] : z < -19.6 ? ['hull', 1] : z < -16 ? ['band', 1] : z < -13.6 ? ['hull', 1] : z < 6 ? ['hull', 0.97] : z < 8 ? ['band', 1] : ['hull', 1]) }).nozzle(0, y, 15.9, 2.1, { l: 2.6, m: 'heat' });
      C.to('wingR'); for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2, s = Math.sin(a), q = Math.cos(a), up = [q, -s, 0], S = (r) => ({ a: [s * r, y + q * r, 7.4 + (r - 3.5) * 2.0], b: [s * r, y + q * r, 14.2], t: 0.24 - 0.07 * (r - 3.5), up }); C.wing(S, [3.5, 5.55], { sharp: true, paint: () => ['band', 1] }); }
      // the house: two storeys of windows, a door, vents; on its roof a radar that turns
      C.to('tail'); const H = [-7.95, 4.3, 17.2, 7.95, 16.6, 31.7]; if (l < 3) C.k.block(H[0], H[1], H[2], H[3], H[4], H[5], { size: 5, trim: 0.3, mat: 'hull', lift: 0.05 }); else C.box(...H, 'hull'); C.k.slab(-7.6, 3.6, 17.4, 7.6, 4.4, 31.5, 0, 'dark');
      for (const s of [-1, 1]) C.k.on([s * 8.02, 0, 24.4], s > 0 ? '+x' : '-x', () => { C.k.mat('band', 1); quad(C, [[-7.2, 13.9, 0.05], [7.2, 13.9, 0.05], [7.2, 15.5, 0.05], [-7.2, 15.5, 0.05]], [0, 0, 1]); if (l < 3) { C.k.windows(-4.8, 11.2, 4, { w: 2.0, h: 1.5, gap: 1.2 }); if (near) { C.k.windows(-1.0, 7.6, 3, { w: 1.6, h: 1.3, gap: 1.0 }).door(-5.2, 4.4).ladder(6.6, 4.4, 12); } } });
      C.k.on([0, 0, 31.76], '+z', () => { if (l < 3) { C.k.vent(-4.0, 9.6, 4.6, 5.0); C.k.vent(4.0, 9.6, 4.6, 5.0); } C.glow(F ? [1.0, 0.12, 0.06] : EMBER, 1.6); for (const s of [-1, 1]) quad(C, [[s * 5.4, 5.0, 0.04], [s * 7.4, 5.0, 0.04], [s * 7.4, 5.6, 0.04], [s * 5.4, 5.6, 0.04]], [0, 0, 1]); });
      if (near) C.k.rail([[-7.6, 16.6, 17.6], [7.6, 16.6, 17.6], [7.6, 16.6, 31.4], [-7.6, 16.6, 31.4], [-7.6, 16.6, 17.6]]); C.k.slab(-2.6, 16.6, 19.0, 2.6, 17.6, 23.0, 0.15, 'hull2'); C.k.at(0, 17.6, 21, 0, () => C.k.move({ kind: 'turn', speed: 0.28 }, () => { C.k.tube([0, 0, 0], [0, 0.9, 0], 0.4, 0.3, 7, 'steel'); C.k.slab(-3.6, 0.7, -0.35, 3.6, 2.3, 0.35, 0.12, 'line'); }));
      C.lamp(-7.2, 17.4, 30.8, 0.32); C.lamp(7.2, 17.4, 30.8, 0.32);
    }
  };

  // by the shape of the boxes, as the warships: one box, three, four
  SF.craftDesign = function (rec) { const n = ((rec && rec.boxes) || []).length; return n === 1 ? 'SATELLITE' : n === 4 ? 'CARRIER' : n === 3 ? 'TANK' : null; };
  SF.buildCraftParts = function (rec, side, o) {
    side = side === 1 ? 1 : 0; const name = SF.craftDesign(rec) || 'SATELLITE', b = [9, 9, 9, -9, -9, -9]; for (const q of rec.boxes) for (let i = 0; i < 6; i++) { const v = q[4 + i] / P24, a = i % 3; b[a] = Math.min(b[a], v); b[3 + a] = Math.max(b[3 + a], v); }
    const c = { x0: b[0], x1: b[3], y0: b[1], y1: b[4], z0: b[2], z1: b[5], W: Math.min(-b[0], b[3]) }, C = new SF.craftKit({ look: side ? OURS : Object.assign({}, IRON, FOE[name]), side, seed: 21 + name.length * 13, age: side ? 0.25 : 0.5, parts: PARTS, torn: o && o.torn });
    DESIGN[name](C, c); const out = { design: name, side, shape: { c, engines: [], guns: [], nose: null }, hinges: C.hinges, nozzle: 0.5 }; for (const p of PARTS) out[p] = C.kits[p].mb; out.whole = SF.craftKit.join(PARTS.map((p) => out[p])); return out;
  };
  SF.buildCraft = function (rec, side, far) { if (!SF.craftDesign(rec)) return SF.buildBigShip(rec, side, far); const o = SF.atLevel(far ? 3 : 1, () => SF.buildCraftParts(rec, side)); o.parts = PARTS.map((p) => o[p]); return o; };
})(typeof window !== 'undefined' ? window : globalThis);
