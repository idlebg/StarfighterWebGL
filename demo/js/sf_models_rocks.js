// sf_models_rocks.js — the bodies of the rocks in space (ids 9..24 of the SPACE set, about 2,000 on every map). Models only: sf_space_rocks.js draws them.
// invented: the looks. The original's are the boxes: a slab with a nose (kind 0, AST_2, two boxes) and a loaf (kind 1, AST_1, one). Every body fills them.
//
//   SF.spaceRock(kind, body, level) -> geometry      kind 0: ids 9..16, 1: ids 17..24; body 0 .. SF.ROCK_BODIES - 1; level 0 (ULTRA, close) .. 4 (far): 49152, 6912, 1728, 432, 108
//                                                    triangles. Scene units round the object's point, lying as id 9 / id 17 lie. The same body: the same bytes, one geometry.
//   attributes: position, normal, aRock (four numbers; a shader that wants two takes the first two)
//     x how open to the sky (0 deep in a crack .. 1)    y how sharp and bare an edge is (0 .. 1)
//     z the way to the vein in units / 4, with its sign (0: in the middle of the vein; |z| = 1: none near)            w how much dust lies there (0 .. 1)
//
// How a body comes about: each box is a cut stone (six faces a little askew, edges and corners knocked off), both grown together; then bites (a scoop out of a sphere, with
// the rings a blow leaves), ledges (layers of different hardness), cracks, craters with a rim, and three sizes of roughness, all in space, so that nothing is stretched.
// The points: rays from the middle, moved about until they lie evenly. Coarser levels are the fine one with 4, 16, 64 points drawn together, each in the place that fits all
// their faces best (so an edge stays an edge). TYPES says what a body is: broken, old, layered, bitten, veined, a heap grown together, split, eaten away by the sun.
(function (root) {
  'use strict';
  const SF = root.SF, SIDE = [64, 24, 12, 6, 3], N1 = 24;
  // the boxes of id 9 and id 17 in scene units (X = -8 x, Y = 8 z, Z = 8 y): [middle, half]; the first is the big one. CORE: a point inside all of them
  const BOX = [[[4.608, -0.375, 0, 3.376, 3.875, 7.976], [-3.112, -1.003, 0.125, 4.624, 1.747, 3.625]], [[0.624, -0.012, 0.748, 8.112, 3.748, 5.996]]], CORE = [[2.3, -0.9, 0.1], [0.6, 0, 0.7]];
  //             cut: how much is knocked off edges    round: how soft they are   rough: three sizes   bites [n, from, to radius, depth]   pits [n, small, big]   ledge [height, depth]   cracks [n, depth]
  const TYPES = [
    { name: 'broken', cut: 1.5, more: 6, round: 0.10, rough: [0.42, 0.20, 0.10], bites: [3, 4, 9, 1.3], pits: [2, 0.5, 1.2], ledge: null, cracks: [1, 0.5] },
    { name: 'old', cut: 2.0, more: 3, round: 0.9, rough: [0.60, 0.14, 0.05], bites: [1, 5, 8, 0.9], pits: [17, 0.5, 2.7], ledge: null, cracks: [0, 0] },
    { name: 'layered', cut: 1.3, more: 4, round: 0.12, rough: [0.34, 0.16, 0.08], bites: [2, 4, 7, 1.0], pits: [2, 0.5, 1.0], ledge: [1.15, 0.62], cracks: [1, 0.4] },
    { name: 'bitten', cut: 1.4, more: 4, round: 0.16, rough: [0.38, 0.18, 0.09], bites: [7, 3, 6, 1.7], pits: [3, 0.5, 1.4], ledge: null, cracks: [1, 0.4] },
    { name: 'veined', cut: 1.7, more: 5, round: 0.22, rough: [0.50, 0.22, 0.09], bites: [2, 4, 8, 1.1], pits: [4, 0.4, 1.3], ledge: null, cracks: [1, 0.5], rib: 0.42 },
    { name: 'heap', cut: 1.6, more: 2, round: 0.35, rough: [0.30, 0.16, 0.08], bites: [1, 4, 6, 0.8], pits: [3, 0.4, 1.0], ledge: null, cracks: [0, 0], lumps: [46, 0.95] },
    { name: 'split', cut: 1.5, more: 6, round: 0.12, rough: [0.40, 0.20, 0.10], bites: [2, 4, 8, 1.2], pits: [3, 0.5, 1.6], ledge: null, cracks: [3, 1.25] },
    { name: 'eaten', cut: 1.4, more: 2, round: 0.5, rough: [0.40, 0.34, 0.12], bites: [2, 3, 6, 0.8], pits: [5, 0.6, 1.8], ledge: [2.1, 0.26], cracks: [1, 0.4], holes: 0.72 },
  ];
  SF.ROCK_BODIES = TYPES.length; SF.ROCK_TYPES = TYPES.map((t) => t.name); SF.ROCK_LEVELS = SIDE.length;

  const dice = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  // smooth noise in space, 0 .. 1, out of one table
  const T = new Float32Array(4096); { const R = dice(77); for (let i = 0; i < 4096; i++) T[i] = R(); }
  function noise(x, y, z) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = x - i, g = y - j, h = z - k, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = h * h * (3 - 2 * h), a = i * 73 + j * 1597 + k * 911, q = (n) => T[n & 4095];
    const c0 = q(a) + (q(a + 73) - q(a)) * u, c1 = q(a + 1597) + (q(a + 1670) - q(a + 1597)) * u, c2 = q(a + 911) + (q(a + 984) - q(a + 911)) * u, c3 = q(a + 2508) + (q(a + 2581) - q(a + 2508)) * u, b0 = c0 + (c1 - c0) * v, b1 = c2 + (c3 - c2) * v; return b0 + (b1 - b0) * w;
  }
  const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z, unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, clamp = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), step = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

  // ---- what a body is made of
  const plans = new Map();
  function plan(kind, body) {
    const key = kind * 32 + body; let P = plans.get(key); if (P) return P; const Y = TYPES[body], R = dice(4001 + key * 7717), c = CORE[kind], rnd = (a, b) => a + (b - a) * R(), way = () => { for (;;) { const v = [R() * 2 - 1, R() * 2 - 1, R() * 2 - 1], l = Math.hypot(...v); if (l > 0.2 && l < 1) return v.map((q) => q / l); } };
    P = { Y, c, solid: [], bites: [], pits: [], cracks: [], lumps: [], shift: [rnd(3, 90), rnd(3, 90), rnd(3, 90)] }; plans.set(key, P);
    BOX[kind].forEach((b0, n) => {
      const b = b0.slice(), L = []; if (n) { b[0] = (b0[0] - b0[3] + 5.4) / 2; b[3] = 5.4 - b[0]; }                        // (the nose goes on into the slab)
      const put = (v, cut) => { v = unit(v); const far = Math.abs(v[0]) * b[3] + Math.abs(v[1]) * b[4] + Math.abs(v[2]) * b[5]; let h = far - cut + dot(v, b[0] - c[0], b[1] - c[1], b[2] - c[2]); if (h < 0.55) h = 0.55; L.push([v[0], v[1], v[2], h]); }, tilt = 0.11;
      const lean = (a, s) => { const v = [rnd(-tilt, tilt), rnd(-tilt, tilt), rnd(-tilt, tilt)]; v[a] = s; const u = unit(v), far = Math.abs(u[0]) * b[3] + Math.abs(u[1]) * b[4] + Math.abs(u[2]) * b[5]; return [u, (far - b[3 + a]) * 0.62 + rnd(0, 0.25)]; };      // askew, through the box's face about where its corners reach a little over it
      for (let a = 0; a < 3; a++) for (const s of [-1, 1]) put(...lean(a, s));
      for (let a = 0; a < 3; a++) for (const s of [-1, 1]) for (const t of [-1, 1]) { const v = [0, 0, 0], p = (a + 1) % 3, q = (a + 2) % 3; v[p] = s * rnd(0.6, 1.4); v[q] = t * rnd(0.6, 1.4); v[a] = rnd(-0.25, 0.25); put(v, Math.min(Y.cut * rnd(0.25, 1.15), Math.min(b[3 + p], b[3 + q]) * 0.62)); }
      for (const s of [-1, 1]) for (const t of [-1, 1]) for (const u of [-1, 1]) put([s * rnd(0.6, 1.3), t * rnd(0.6, 1.3), u * rnd(0.6, 1.3)], Math.min(Y.cut * rnd(1.0, 2.6), Math.min(b[3], b[4], b[5]) * 1.15));
      for (let i = 0; i < Y.more; i++) { const v = way(); put(v, (Math.abs(v[0]) * b[3] + Math.abs(v[1]) * b[4] + Math.abs(v[2]) * b[5]) * rnd(0.10, 0.24)); } P.solid.push(new Float64Array(L.flat()));
    });
    const on = (d) => { const r = base(P, d[0], d[1], d[2]); return [d[0] * r + c[0], d[1] * r + c[1], d[2] * r + c[2]]; };
    if (Y.lumps) { const g = grid(N1); for (let i = 0; i < Y.lumps[0]; i++) { let p, d = 0; for (let t = 0; t < 6; t++) { const j = Math.floor(R() * g.num) * 3, q = on([g.dirs[j], g.dirs[j + 1], g.dirs[j + 2]]); let e = 99; for (const o of P.lumps) e = Math.min(e, Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2])); if (e > d) { d = e; p = q; } } p = p || on(way()); const f = way(); P.lumps.push([p[0], p[1], p[2], rnd(-0.55, 0.55), f[0] * 0.30, f[1] * 0.30, f[2] * 0.30]); } }      // (boulders: middle, how far out, how askew)
    // a bite must open outwards: seen from the middle the ball's horizon has to lie outside the stone, or the scoop would reach behind its own edge
    for (let i = 0, t = 0; i < Y.bites[0] && t < 90; t++) {
      const d = way(), p = on(d), r = rnd(Y.bites[1], Y.bites[2]), n = unit([d[0] + rnd(-0.4, 0.4), d[1] + rnd(-0.4, 0.4), d[2] + rnd(-0.4, 0.4)]), e = Y.bites[3] * rnd(0.55, 1.1), s = [p[0] + n[0] * (r - e), p[1] + n[1] * (r - e), p[2] + n[2] * (r - e)], a = [s[0] - c[0], s[1] - c[1], s[2] - c[2]], D = Math.hypot(...a); if (D < r + 1.6) continue;
      const u = a.map((v) => v / D), far = Math.sqrt(D * D - r * r), co = far / D, si = r / D, f = unit(Math.abs(u[1]) < 0.9 ? [u[2], 0, -u[0]] : [1, 0, 0]), h = [u[1] * f[2] - u[2] * f[1], u[2] * f[0] - u[0] * f[2], u[0] * f[1] - u[1] * f[0]]; let bad = false; for (let k = 0; k < 12 && !bad; k++) { const w = k / 12 * 6.2831853, x = Math.cos(w) * si, y = Math.sin(w) * si; bad = base(P, u[0] * co + f[0] * x + h[0] * y, u[1] * co + f[1] * x + h[1] * y, u[2] * co + f[2] * x + h[2] * y) > far + 0.25; }
      if (bad) continue; P.bites.push([s[0], s[1], s[2], r, p[0] + n[0] * 0.6 + rnd(-1, 1), p[1] + n[1] * 0.6 + rnd(-1, 1), p[2] + n[2] * 0.6 + rnd(-1, 1)]); i++;
    }
    for (let i = 0; i < Y.pits[0]; i++) { const p = on(way()), s = Y.pits[1] + (Y.pits[2] - Y.pits[1]) * Math.pow(R(), 2.2); P.pits.push([p[0], p[1], p[2], s, s * rnd(0.20, 0.34)]); } P.pits.sort((a, b) => b[3] - a[3]);
    for (let i = 0; i < Y.cracks[0]; i++) { const n = unit([rnd(-1, 1), rnd(-0.5, 0.5), rnd(-1, 1)]), b = BOX[kind][0]; P.cracks.push([n[0], n[1], n[2], dot(n, b[0], b[1], b[2]) + rnd(-0.35, 0.35) * (Math.abs(n[0]) * b[3] + Math.abs(n[2]) * b[5]) * (i ? 1.6 : 0.6), Y.cracks[1] * rnd(0.7, 1.1)]); }
    { const n = unit([rnd(-0.8, 0.8), rnd(-1, 1), rnd(-0.8, 0.8)]), b = BOX[kind][0]; P.vein = [n[0], n[1], n[2], dot(n, c[0] + rnd(-1, 1), c[1], c[2] + rnd(-2, 2))]; } if (Y.ledge) P.ledge = unit([rnd(-0.35, 0.35), 1, rnd(-0.35, 0.35)]).concat(Y.ledge); return P;
  }
  // how far the cut stone goes from the middle in a direction, bites taken out of it. FACE.id: which face that is
  const FACE = { id: 0 };
  function base(P, x, y, z) {
    const k = P.Y.round, S = P.solid; let far = 0, id = 0; for (let n = 0; n < S.length; n++) { const L = S[n]; let r = 40, w = 0; for (let i = 0; i < L.length; i += 4) { const t = L[i] * x + L[i + 1] * y + L[i + 2] * z; if (L[i + 3] >= t * (r + k)) continue; const h = L[i + 3] / t, e = k - Math.abs(h - r); if (h < r) { r = h; w = i; } if (e > 0) r -= e * e * 0.25 / k; } if (n) { const e = 0.8 - Math.abs(far - r); if (r > far) { far = r; id = 4096 + w; } if (e > 0) far += e * e * 0.3; } else { far = r; id = w; } }
    const c = P.c, B = P.bites; for (let i = 0; i < B.length; i++) { const s = B[i], a = s[0] - c[0], b = s[1] - c[1], d = s[2] - c[2], m = a * x + b * y + d * z, q = s[3] * s[3] - (a * a + b * b + d * d - m * m); if (q > 0 && m > 0) { const r = m - Math.sqrt(q); if (r < far) { far = Math.max(r, far * 0.55, 0.6); id = 9000 + i; } } } FACE.id = id; return far;
  }
  // what is on top of it, along the outward direction N at the place p: how far out. fine: 1 for the closest level, else what a coarser one can still show. Leaves the vein in V.v
  const V = { v: 1, deep: 0 }, sqrt = Math.sqrt, abs = Math.abs;
  function skin(P, x, y, z, nx, ny, nz, fine) {
    const Y = P.Y, s = P.shift, X = x + s[0], W = y + s[1], Z = z + s[2], o = Y.rough, n1 = noise(X * 0.21, W * 0.21, Z * 0.21), n2 = noise(X * 0.62, W * 0.62, Z * 0.62), n3 = noise(X * 1.55, W * 1.55, Z * 1.55); let out = (n1 - 0.55) * 2 * o[0] - Math.abs(n2 - 0.5) * 2.6 * o[1] + (n3 - 0.5) * 1.5 * o[2], deep = 0;
    if (fine) { const n4 = noise(X * 3.3, W * 3.3, Z * 3.3), n5 = noise(X * 6.7, W * 6.7, Z * 6.7); out += (Math.abs(n4 - 0.5) * -2 + 0.5) * o[2] * 0.75 + (n5 - 0.5) * 0.07; }
    if (P.ledge) { const q = P.ledge, up = q[0] * nx + q[1] * ny + q[2] * nz, side = 1 - up * up, t = (q[0] * X + q[1] * W + q[2] * Z) / q[3] + (n1 - 0.5) * 0.9 + (n2 - 0.5) * 0.25, i = Math.floor(t), f = t - i, a = T[(i * 37) & 4095], b = T[(i * 37 + 37) & 4095]; out += q[4] * side * (a + (b - a) * step(0.80, 1, f) - 0.72); if (f > 0.76 && b > a) deep = Math.max(deep, side * step(0.72, 0.9, f) * (b - a) * 0.5); }
    for (const q of P.cracks) { const w = (n2 - 0.5) * 1.5 + (n1 - 0.5) * 2.6 + (n3 - 0.5) * 0.35, d = Math.abs(q[0] * x + q[1] * y + q[2] * z - q[3] + w), m = 0.35 + 0.65 * step(0.32, 0.55, noise(X * 0.13 + 9, W * 0.13, Z * 0.13)), g = fine ? 0.20 + 0.16 * q[4] : 0.55; if (d < g * 3) { const e = Math.exp(-(d / g) * (d / g)) * m; out -= q[4] * e * (fine ? 1 : 0.6); deep = Math.max(deep, e * Math.min(1, q[4] * 1.1)); } }
    if (Y.lumps) { let f1 = 1e9, f2 = 1e9, m = null; for (const q of P.lumps) { const a = x - q[0], b = y - q[1], c = z - q[2], d = a * a + b * b + c * c; if (d < f1) { f2 = f1; f1 = d; m = q; } else if (d < f2) f2 = d; } const g = sqrt(f2) - sqrt(f1) + (n3 - 0.5) * 0.7, w = step(0, 1.5, g); out += Y.lumps[1] * (sqrt(w) - 0.75) + (m[3] + (x - m[0]) * m[4] + (y - m[1]) * m[5] + (z - m[2]) * m[6]) * w; deep = Math.max(deep, (1 - step(0, 0.9, g)) * 0.9); }
    if (Y.holes) { const h = noise(X * 0.95 + 31, W * 0.95, Z * 0.95), e = step(0.58, 0.80, h); out -= Y.holes * e; deep = Math.max(deep, e * 0.8); }
    for (const q of P.bites) { let a = x - q[0], b = y - q[1], c = z - q[2]; const d = sqrt(a * a + b * b + c * c); if (abs(d - q[3]) < 0.25) { a = x - q[4]; b = y - q[5]; c = z - q[6]; const r = sqrt(a * a + b * b + c * c); out += Math.sin(r * 4.2 + (n2 - 0.5) * 2) * 0.075 * Math.exp(-r * 0.22); } }
    for (const q of P.pits) { const a = x - q[0], b = y - q[1], c = z - q[2], e = a * a + b * b + c * c, t = e < q[3] * q[3] * 3.1 ? sqrt(e) / q[3] : 9; if (t < 1.75) { const v = t < 1 ? 1 - t * t : 0; out += q[4] * (Math.exp(-(t - 1.08) * (t - 1.08) * 16) * 0.42 - v); deep = Math.max(deep, v * 0.55); } }
    const q = P.vein, w = q[0] * x + q[1] * y + q[2] * z - q[3] + (n1 - 0.5) * 5.0 + (n2 - 0.5) * 1.3; V.v = w; if (Y.rib) { const e = Math.exp(-(w / 0.42) * (w / 0.42)); out += Y.rib * e * (0.6 + 0.8 * n3); } V.deep = deep; return out;
  }

  // ---- points on a cube blown up to a ball: a grid of n x n on each of the six sides, the seams shared
  const grids = new Map();
  function grid(n) {
    let G = grids.get(n); if (G) return G; const ids = new Map(), at = [], tri = [], id = (x, y, z) => { const k = (x * 80 + y) * 80 + z; let i = ids.get(k); if (i === undefined) { ids.set(k, i = at.length); at.push([x, y, z]); } return i; };
    const side = (f, u, v) => (f < 2 ? id(f ? n : 0, u, v) : f < 4 ? id(u, f === 3 ? n : 0, v) : id(u, v, f === 5 ? n : 0)), near = [];
    for (let f = 0; f < 6; f++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = side(f, i, j), b = side(f, i + 1, j), c = side(f, i + 1, j + 1), d = side(f, i, j + 1), q = (i + j) & 1 ? [a, b, c, a, c, d] : [a, b, d, b, c, d], flip = f === 0 || f === 3 || f === 4; for (let k = 0; k < 6; k += 3) flip ? tri.push(q[k], q[k + 2], q[k + 1]) : tri.push(q[k], q[k + 1], q[k + 2]); for (const [p, r] of [[a, b], [b, c], [c, d], [d, a]]) { (near[p] = near[p] || new Set()).add(r); (near[r] = near[r] || new Set()).add(p); } }
    const num = at.length, list = new Uint32Array(num * 4), dirs = new Float64Array(num * 3); near.forEach((s, i) => { const a = [...s]; for (let k = 0; k < 4; k++) list[i * 4 + k] = a[k % a.length]; }); at.forEach((p, i) => { const e = p.map((v) => Math.tan((v / n * 2 - 1) * 0.7853981)), l = Math.hypot(...e); for (let k = 0; k < 3; k++) dirs[i * 3 + k] = e[k] / l; });
    // (list: the four neighbours along the lines; at a corner of the cube, where three meet, the first counts twice)
    G = { n, num, at, ids, tri: new Uint32Array(tri), list, dirs, id }; grids.set(n, G); return G;
  }
  const normals = (p, tri, out) => { out.fill(0); for (let k = 0; k < tri.length; k += 3) { const a = tri[k] * 3, b = tri[k + 1] * 3, c = tri[k + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const i of [a, b, c]) { out[i] += x; out[i + 1] += y; out[i + 2] += z; } } for (let i = 0; i < out.length; i += 3) { const l = Math.sqrt(out[i] * out[i] + out[i + 1] * out[i + 1] + out[i + 2] * out[i + 2]) || 1; out[i] /= l; out[i + 1] /= l; out[i + 2] /= l; } return out; };
  // the directions of a grid, moved until the points lie evenly on the body. A finer grid starts from a coarser one's; in the end the points next to an edge of the stone go onto it
  function spread(P, G, turns, from) {
    const n = G.num, d = new Float64Array(n * 3), p = new Float64Array(n * 3), id = new Int32Array(n), c = P.c, L = G.list; if (!from) d.set(G.dirs); else {
      const g = from.G, f = g.n / G.n, D = from.d, v = [0, 0, 0], m = [0, 0, 0]; for (let i = 0; i < n; i++) {
        const q = G.at[i], k = q[0] === 0 || q[0] === G.n ? 0 : q[1] === 0 || q[1] === G.n ? 1 : 2, a = (k + 1) % 3, b = (k + 2) % 3; v[a] = q[a] * f; v[b] = q[b] * f; const a0 = Math.min(g.n - 1, Math.floor(v[a])), b0 = Math.min(g.n - 1, Math.floor(v[b])), s = v[a] - a0, t = v[b] - b0; let x = 0, y = 0, z = 0; m[k] = q[k] ? g.n : 0;
        for (let e = 0; e < 4; e++) { const w = (e & 1 ? s : 1 - s) * (e & 2 ? t : 1 - t); if (!w) continue; m[a] = a0 + (e & 1); m[b] = b0 + (e >> 1); const j = g.ids.get((m[0] * 80 + m[1]) * 80 + m[2]) * 3; x += D[j] * w; y += D[j + 1] * w; z += D[j + 2] * w; } const l = Math.sqrt(x * x + y * y + z * z); d[i * 3] = x / l; d[i * 3 + 1] = y / l; d[i * 3 + 2] = z / l;
      }
    }
    const cast = () => { for (let i = 0; i < n; i++) { const a = i * 3, r = base(P, d[a], d[a + 1], d[a + 2]); p[a] = d[a] * r; p[a + 1] = d[a + 1] * r; p[a + 2] = d[a + 2] * r; id[i] = FACE.id; } }; cast();
    for (let t = 0; t < turns; t++) { for (let i = 0; i < n; i++) { const a = i * 3, h = i * 4, e = L[h] * 3, f = L[h + 1] * 3, g = L[h + 2] * 3, o = L[h + 3] * 3, x = p[a] * 0.2 + (p[e] + p[f] + p[g] + p[o]) * 0.2, y = p[a + 1] * 0.2 + (p[e + 1] + p[f + 1] + p[g + 1] + p[o + 1]) * 0.2, z = p[a + 2] * 0.2 + (p[e + 2] + p[f + 2] + p[g + 2] + p[o + 2]) * 0.2, l = Math.sqrt(x * x + y * y + z * z) || 1; d[a] = x / l; d[a + 1] = y / l; d[a + 2] = z / l; } cast(); }
    const u = new Float64Array(d); for (let i = 0; i < n; i++) {
      let best = 0.5, bx = 0, by = 0, bz = 0; const a = i * 3; for (let k = 0; k < 4; k++) { const j = L[i * 4 + k]; if (id[j] === id[i]) continue; const e = j * 3; let lo = 0, hi = 1; for (let t = 0; t < 5; t++) { const w = (lo + hi) / 2; base(P, u[a] + (u[e] - u[a]) * w, u[a + 1] + (u[e + 1] - u[a + 1]) * w, u[a + 2] + (u[e + 2] - u[a + 2]) * w); if (FACE.id === id[i]) lo = w; else hi = w; } if (lo < best) { best = lo; bx = u[a] + (u[e] - u[a]) * lo; by = u[a + 1] + (u[e + 1] - u[a + 1]) * lo; bz = u[a + 2] + (u[e + 2] - u[a + 2]) * lo; } }
      if (best < 0.5) { const l = Math.sqrt(bx * bx + by * by + bz * bz); d[a] = bx / l; d[a + 1] = by / l; d[a + 2] = bz / l; }
    } cast();
    for (let i = 0; i < n * 3; i += 3) { p[i] += c[0]; p[i + 1] += c[1]; p[i + 2] += c[2]; } return { G, d, p, u };
  }
  // one body at one fineness: places, normals and the four numbers
  function make(P, S, fine) {
    const G = S.G, n = G.num, p = S.p, N0 = normals(p, G.tri, new Float64Array(n * 3)), q = new Float64Array(n * 3), rock = new Float32Array(n * 4), deep = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = i * 3, g = N0[a] * S.d[a] + N0[a + 1] * S.d[a + 1] + N0[a + 2] * S.d[a + 2], o = skin(P, p[a], p[a + 1], p[a + 2], N0[a], N0[a + 1], N0[a + 2], fine) * (0.12 + 0.88 * step(0.05, 0.5, g)); for (let k = 0; k < 3; k++) q[a + k] = p[a + k] + N0[a + k] * o; rock[i * 4 + 2] = Math.max(-1, Math.min(1, V.v / 4)); deep[i] = V.deep; }
    const N = normals(q, G.tri, new Float64Array(n * 3)); let m = q, w = new Float64Array(n * 3), ring = [[1, 1.5], [3, 1.1], [7, 0.8]], turn = 0;              // hollow or edge: against the same skin made smoother and smoother
    const open = new Float32Array(n).fill(1), edge = new Float32Array(n), dust = new Float32Array(n), cell = 24 / G.n; const rounds = fine ? [2, 8, 18] : [1, 3, 7];
    rounds.forEach((t, r) => { for (; turn < t; turn++) { for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) w[i * 3 + k] = (m[i * 3 + k] * 2 + m[G.list[i * 4] * 3 + k] + m[G.list[i * 4 + 1] * 3 + k] + m[G.list[i * 4 + 2] * 3 + k] + m[G.list[i * 4 + 3] * 3 + k]) / 6; const x = m === q ? new Float64Array(n * 3) : m; m = w; w = x; } for (let i = 0; i < n; i++) { const a = i * 3, h = (m[a] - q[a]) * N[a] + (m[a + 1] - q[a + 1]) * N[a + 1] + (m[a + 2] - q[a + 2]) * N[a + 2]; open[i] *= 1 - clamp(h * [1.7, 1.15, 0.8][r]) * 0.72; if (r < 2) edge[i] = Math.max(edge[i], clamp(-h * [3.6, 1.5][r] - 0.10)); if (r) dust[i] = Math.max(dust[i], clamp(h * [0, 1.6, 1.1][r])); } });
    for (let i = 0; i < n; i++) { rock[i * 4] = Math.max(0.06, open[i] * (1 - 0.62 * deep[i])); rock[i * 4 + 1] = edge[i]; rock[i * 4 + 3] = clamp(dust[i] * 1.2 - edge[i]) * (1 - 0.5 * deep[i]); } return { G, p: q, N, rock };
  }
  // a coarser level out of the middle one: every point stands for those round it, in the place that lies best in all their faces
  function gather(M, n) {
    const g = M.G, G = grid(n), f = g.n / n, num = G.num, A = new Float64Array(num * 6), B = new Float64Array(num * 3), sum = new Float64Array(num * 3), nor = new Float64Array(num * 3), rock = new Float32Array(num * 4), w = new Float32Array(num), P = M.p, N = M.N;
    g.at.forEach((q, i) => { const t = q.map((v) => Math.round(v / f)), j = G.ids.get((t[0] * 80 + t[1]) * 80 + t[2]); if (j === undefined) return; const a = i * 3, x = N[a], y = N[a + 1], z = N[a + 2], d = x * P[a] + y * P[a + 1] + z * P[a + 2], c = j * 3, e = j * 6; A[e] += x * x; A[e + 1] += x * y; A[e + 2] += x * z; A[e + 3] += y * y; A[e + 4] += y * z; A[e + 5] += z * z; for (let k = 0; k < 3; k++) { B[c + k] += N[a + k] * d; sum[c + k] += P[a + k]; nor[c + k] += N[a + k]; } for (let k = 0; k < 4; k++) rock[j * 4 + k] += M.rock[i * 4 + k]; w[j]++; });
    const p = new Float64Array(num * 3), reach = 0.62 * 14 / n; for (let j = 0; j < num; j++) {
      const c = j * 3, e = j * 6, m = w[j] || 1, X = [sum[c] / m, sum[c + 1] / m, sum[c + 2] / m], k = 0.06 * m, a = A[e] + k, b = A[e + 1], d = A[e + 2], h = A[e + 3] + k, i = A[e + 4], l = A[e + 5] + k, u = B[c] + k * X[0], v = B[c + 1] + k * X[1], o = B[c + 2] + k * X[2];
      const D = a * (h * l - i * i) - b * (b * l - i * d) + d * (b * i - h * d), x = (u * (h * l - i * i) - b * (v * l - i * o) + d * (v * i - h * o)) / D, y = (a * (v * l - i * o) - u * (b * l - i * d) + d * (b * o - v * d)) / D, z = (a * (h * o - v * i) - b * (b * o - v * d) + u * (b * i - h * d)) / D, s = Math.hypot(x - X[0], y - X[1], z - X[2]), r = s > reach ? reach / s : 1;
      p[c] = X[0] + (x - X[0]) * r; p[c + 1] = X[1] + (y - X[1]) * r; p[c + 2] = X[2] + (z - X[2]) * r; const q = Math.hypot(nor[c], nor[c + 1], nor[c + 2]) || 1; for (let t = 0; t < 3; t++) nor[c + t] /= q; for (let t = 0; t < 4; t++) rock[j * 4 + t] /= m;
    }
    // what a coarse level loses at its edges it gets back: its normals half from its own faces
    const own = normals(p, G.tri, new Float64Array(num * 3)); for (let i = 0; i < num * 3; i += 3) { const x = nor[i] + own[i] * 0.6, y = nor[i + 1] + own[i + 1] * 0.6, z = nor[i + 2] + own[i + 2] * 0.6, l = Math.hypot(x, y, z) || 1; nor[i] = x / l; nor[i + 1] = y / l; nor[i + 2] = z / l; } return { G, p, N: nor, rock };
  }

  const made = new Map(), mid = new Map();
  SF.spaceRock = function (kind, body, level) {
    body %= TYPES.length; const key = kind * 1000 + body * 10 + level; let g = made.get(key); if (g) return g; const P = plan(kind, body), k2 = kind * 100 + body; let S = mid.get(k2);
    if (!S) { S = { spread: spread(P, grid(N1), 3, spread(P, grid(N1 / 2), 14)) }; S.mesh = make(P, S.spread, false); mid.set(k2, S); }
    const M = level === 0 ? make(P, spread(P, grid(SIDE[0]), 3, { G: S.spread.G, d: S.spread.u }), true) : level === 1 ? S.mesh : gather(S.mesh, SIDE[level]);
    g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(M.N), 3)); g.setAttribute('aRock', new THREE.BufferAttribute(M.rock, 4)); g.setIndex(new THREE.BufferAttribute(M.G.num < 65536 ? new Uint16Array(M.G.tri) : M.G.tri, 1)); g.computeBoundingBox(); g.computeBoundingSphere(); g.name = 'rock:' + kind + ':' + TYPES[body].name + ':' + level; made.set(key, g); return g;
  };
  // all bodies of these levels now, so that none has to be built in the middle of a flight: about 0.4 s for 1..4, 1 s more with 0
  SF.spaceRocksReady = (from) => { for (const kind of [0, 1]) for (let b = 0; b < TYPES.length; b++) for (let l = from; l < SIDE.length; l++) SF.spaceRock(kind, b, l); };
  SF.ROCK_BOX = BOX;
})(typeof window !== 'undefined' ? window : globalThis);
