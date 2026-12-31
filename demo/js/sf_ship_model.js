// sf_ship_model.js — the player's fighter: smooth calm surfaces with a few real joints (on LOW, level 2, they are paint: sf_ship_skin.js). Same outline, guns and nozzles as
// the hull of sf_models_ship.js it follows (HARDPOINTS): tests/ship_model_test.js holds both together. Units: its model units (9.07 long, nose to -Z), drawn at SF.SHIP_MODEL_SCALE.
//   SF.shipModel.build(o)      a MeshBuilder at the level of now. o: { laser 0..7, engine 0..7, control 0..7, shields 0..7 }: every step is seen from behind and from the side;
//                              mega: true: the same ship in the paint and the light of the megaship (what is added to it then: sf_ship_mega.js)
//   SF.shipModel.job(o)        the same as a job of SF.workshop: it rests between the parts
//   SF.shipModel.key(perf, mega)   the levels as a short text: another text, another ship
//   SF.shipModel.pose(p)       { flaps, ailerons, rudders, nozzle, gear } in radians, a pair [against, alike] for ailerons and rudders: all of it is one mesh, the graphics card turns it (SF.mover)
// The page's side (levels, steering, what hangs under the wings, scars) is sf_ship_view.js. No Math.random and no time while building: the same bytes every time.
// invented look; the original's ship: docs/05, 67 nodes.
(function (SF) {
  'use strict';
  const LOOK = { base: 'friend', hull: [0.255, 0.445, 0.335], hull2: [0.185, 0.335, 0.255], band: [0.62, 0.085, 0.065], line: [0.93, 0.74, 0.10], dark: [0.105, 0.125, 0.125] };
  const BELLY = [0.33, 0.415, 0.385], PALE = [0.42, 0.60, 0.49], CHARGE = [1.0, 0.38, 0.90], FIELD = [0.35, 0.85, 1.0], AWAKE = [1.0, 0.50, 0.13], EVENING = [0.70, 1.0, 0.64], RAD = Math.PI / 180;
  // the megaship: a deep green, ivory and gold instead of red, warm light in its seams, blue-white fire. `swap`: what stands in for the colours above
  const MEGA = { base: 'friend', hull: [0.105, 0.365, 0.275], hull2: [0.075, 0.245, 0.195], band: [0.98, 0.70, 0.17], line: [1.0, 0.80, 0.26], dark: [0.085, 0.105, 0.105] }, SEAM = [1.0, 0.70, 0.30], ICE = [0.52, 0.78, 1.0], IVORY = [0.80, 0.765, 0.665];
  const swap = new Map([[BELLY, [0.26, 0.36, 0.34]], [PALE, IVORY], [CHARGE, SEAM], [FIELD, [1.0, 0.86, 0.60]], [AWAKE, ICE], [EVENING, [1.0, 0.84, 0.50]]]);
  function gild(k) { const mat = k.mat; k.tint = swap; k.mat = (n, s) => { if (n !== 'band') return mat.call(k, swap.get(n) || n, s); const g = MEGA.band, q = s === undefined ? 1 : s; return k.mb.setMaterial(Math.min(1, g[0] * q), Math.min(1, g[1] * q), Math.min(1, g[2] * q), 1, 0.09, 0.32, 0, 12, 1, 1); }; return k; }      // (what is painted red on his own ship is gilded here; real metal would only mirror the brown land)
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], go = (p, d, l) => [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l];
  const mid = (P) => { const c = [0, 0, 0]; for (const p of P) for (let k = 0; k < 3; k++) c[k] += p[k] / P.length; return c; }, near = (a, b) => len(sub(a, b)) < 1e-5, clampLevel = (v) => Math.max(0, Math.min(7, v | 0)), step = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  // a smooth line through keys [at, v1, v2, ...] that never swings over them
  const track = (K) => (x) => {
    const n = K.length; if (x <= K[0][0]) return K[0].slice(1); if (x >= K[n - 1][0]) return K[n - 1].slice(1); let i = 0; while (x > K[i + 1][0]) i++;
    const a = K[i], b = K[i + 1], h = b[0] - a[0], t = (x - a[0]) / h, t2 = t * t, t3 = t2 * t, rise = (q, c) => (q < 0 || q > n - 2 ? 0 : (K[q + 1][c] - K[q][c]) / (K[q + 1][0] - K[q][0])), at = (q, c) => { if (!q || q === n - 1) return rise(q ? q - 1 : 0, c); const u = rise(q - 1, c), v = rise(q, c); return u * v <= 0 ? 0 : 2 * u * v / (u + v); };
    return a.slice(1).map((_, c) => { c++; return (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * at(i, c) + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * at(i + 1, c); });
  };
  // every key, and on ULTRA one more line between two
  const lines = (K, n) => { const L = [K[0]]; for (let i = 1; i < K.length; i++) for (let q = 1; q <= n; q++) L.push(K[i - 1] + (K[i] - K[i - 1]) * q / n); return L; };

  const HEAT = 144, DUSK = 160;      // lamp bytes that only the player's ship knows

  // ---- surfaces
  // one four-sided piece. P, N: its corners and their normals in turn; D: how far beyond each side (01, 12, 23, 30) the next real edge is (0: the side is one); sky: how
  // open it lies there; tint: a colour for each corner (and its lamp byte). The side that looks ahead is the upper one for the shader: dirt runs aft
  function face(mb, P, N, D, sky, uv, tint) {
    let q = [0, 1, 2, 3], s = q; const g = cross(sub(P[2], P[0]), sub(P[3], P[1])); if (dot(g, N[0]) + dot(g, N[1]) + dot(g, N[2]) + dot(g, N[3]) < 0) { q = [1, 0, 3, 2]; s = [0, 3, 2, 1]; }
    let t = 0, low = 1e9; for (let i = 0; i < 4; i++) { const z = P[q[i]][2] + P[q[(i + 1) & 3]][2]; if (z < low - 1e-6) { low = z; t = i; } }
    const c = [2, 3, 0, 1].map((v) => q[(t + v) & 3]), X = c.map((v) => P[v]), i0 = mb.verts.length / 16, L = (a, b) => len(sub(X[a], X[b])), side = (v) => (D ? D[s[(t + v) & 3]] : 1000), T = side(0), l = side(1), b = side(2), r = side(3), w0 = L(0, 1), w1 = L(3, 2), h0 = L(0, 3), h1 = L(1, 2);
    c.forEach((v) => { if (tint) mb.color = tint[v]; mb._addVertex(...P[v], ...N[v], uv ? uv[v][0] / 5 : (P[v][0] + P[v][1]) / 5, uv ? uv[v][1] / 5 : P[v][2] / 5); });
    if (w0 > 1e-5 && h1 > 1e-5) mb.indices.push(i0, i0 + 1, i0 + 2); if (w1 > 1e-5 && h0 > 1e-5) mb.indices.push(i0, i0 + 2, i0 + 3);
    mb._ext(4, [l, r + w0, b, T + h0, l + w0, r, b, T + h1, l + w1, r, b + h1, T, l, r + w1, b + h0, T]); if (sky) c.forEach((v, n) => { mb.ext[(i0 + n) * 8 + 4] = mb.open * (sky.length ? sky[v] : sky); }); if (tint && tint[0].length > 4) c.forEach((v, n) => { mb.ext[(i0 + n) * 8 + 5] = tint[v][4]; });
  }
  // a skin over rings of points. o: shut (the ring closes, true), edges (points where the shape has a corner), seams [['z', ring, from, to] | ['i', point, from, to]]: joints with
  // a real gap, paint(i, j) -> [material, shade] or null (nothing there), sky(p, n) 0..1, inside (seen from within), ends (false: it goes on beyond its first and last ring)
  function skin(k, R, o) {
    o = o || {}; const mb = k.mb, J = R.length - 1, n = R[0].length, shut = o.shut !== false, I = shut ? n : n - 1, w = (i) => (shut ? ((i % n) + n) % n : i), at = (i, j) => R[j][w(i)], A = [], B = [], F = [], W = [], H = [];
    for (let j = 0; j <= J; j++) { A.push(new Uint8Array(I)); if (j < J) B.push(new Uint8Array(n)); }                      // the lines of the grid: A along a ring, B from ring to ring. 0 the surface goes on, 1 a corner of the shape, 2 a joint
    if (o.ends !== false) { A[0].fill(1); A[J].fill(1); } if (!shut) for (const b of B) b[0] = b[n - 1] = 1; for (const i of o.edges || []) for (const b of B) b[w(i)] = 1; for (const [q, l, a, b] of o.seams || []) for (let c = a; c < b; c++) if (q === 'z') A[l][w(c)] = 2; else B[c][w(l)] = 2;
    let turn = 0; const heart = R.map(mid), gap = (o.gap || 0.032) / 2;
    for (let j = 0; j < J; j++) { const f = [], a = [], h = []; for (let i = 0; i < I; i++) { const p = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], N = cross(sub(p[2], p[0]), sub(p[3], p[1])); f.push(N); turn += dot(N, sub(mid(p), o.heart || lerp(heart[j], heart[j + 1], 0.5))); a.push((len(sub(p[1], p[0])) + len(sub(p[2], p[3]))) / 2); h.push((len(sub(p[3], p[0])) + len(sub(p[2], p[1]))) / 2); } F.push(f); W.push(a); H.push(h); }
    if (turn < 0 !== !!o.inside) for (const f of F) for (const N of f) for (let c = 0; c < 3; c++) N[c] = -N[c];
    const cell = (i, j) => (j < 0 || j >= J || (!shut && (i < 0 || i >= I)) ? null : F[j][w(i)]);
    const normal = (i, j, ci, cj) => {                             // at a corner of a cell: of all faces round it with no edge between
      const pi = w(i + ci), i2 = ci ? i + 1 : i - 1, pj = j + cj, j2 = cj ? j + 1 : j - 1, S = F[j][i].slice(), add = (f) => { if (f) for (let c = 0; c < 3; c++) S[c] += f[c]; }, x = B[j][pi] !== 1, y = A[pj][i] !== 1, d = cell(i2, j2);
      if (x) add(cell(i2, j)); if (y) add(cell(i, j2)); if (d && ((x && A[pj][w(i2)] !== 1) || (y && B[j2][pi] !== 1))) add(d); return unit(S);
    };
    const reach = (i, j, di, dj) => { let d = 0; for (let q = 0; q < 99; q++) { if (di) { if (B[j][w(di > 0 ? i + 1 : i)]) return d; if (q > n) return 1000; i = w(i + di); d += W[j][i]; } else { if (A[dj > 0 ? j + 1 : j][i]) return d; j += dj; if (j < 0 || j >= J) return 1000; d += H[j][i]; } } return 1000; };
    const U = R.map((_, j) => { const u = [0]; for (let i = 0; i < I; i++) u.push(u[i] + len(sub(at(i + 1, j), at(i, j)))); return u.map((v) => v - u[I] / 2); }), Z = [0]; for (let j = 0; j < J; j++) Z.push(Z[j] + H[j].reduce((a, b) => a + b, 0) / I);
    // the plates: cells with no line between them belong together. Each has a tone and a gloss of its own, as if it had been painted on another day
    const plate = F.map((f) => new Int16Array(f.length).fill(-1)); let plates = 0;
    for (let j = 0; j < J; j++) for (let i = 0; i < I; i++) { if (plate[j][i] >= 0) continue; const Q = [[i, j]]; plate[j][i] = plates; while (Q.length) { const [a, b] = Q.pop(); for (const [c, d, e] of [[a + 1, b, B[b][w(a + 1)]], [a - 1, b, B[b][a]], [a, b + 1, A[b + 1][a]], [a, b - 1, A[b][a]]]) if (!e && d >= 0 && d < J && (shut || (c >= 0 && c < I)) && plate[d][w(c)] < 0) { plate[d][w(c)] = plates; Q.push([w(c), d]); } } plates++; }
    const own = (id, q) => { const v = (id * 0.618 + I * 0.271 + J * 0.137 + q) * 7.13; return v - Math.floor(v) - 0.5; };
    const deep = k.lod === 0 ? 0.034 : 0.022, cut = k.lod < 2;      // (LOW: a joint is paint, the plates meet. sf_ship_skin.js draws the line where the distance to the edge is nothing)
    for (let j = 0; j < J; j++) for (let i = 0; i < I; i++) {
      const p = o.paint ? o.paint(i, j) : ['hull', 1]; if (!p) continue; const P = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], N = [normal(i, j, 0, 0), normal(i, j, 1, 0), normal(i, j, 1, 1), normal(i, j, 0, 1)], S = [A[j][i], B[j][w(i + 1)], A[j + 1][i], B[j][w(i)]], Q = P.map((v) => v.slice());
      const pull = (x, y) => { const d = sub(P[y], P[x]), l = len(d); if (l > 1e-5) for (let c = 0; c < 3; c++) Q[x][c] += d[c] / l * Math.min(gap, l * 0.3); };      // the plate ends half a gap before the joint
      if (cut) { if (S[0] === 2) { pull(0, 3); pull(1, 2); } if (S[1] === 2) { pull(1, 0); pull(2, 3); } if (S[2] === 2) { pull(2, 1); pull(3, 0); } if (S[3] === 2) { pull(3, 2); pull(0, 1); } }
      const id = plate[j][i]; k.mat(p[0], (p[1] || 1) * (1 + 0.10 * own(id, 0))); mb.mat[1] += 0.22 * own(id, 0.37); if (p[2]) mb.mat[0] = p[2]; face(mb, Q, N, [reach(i, j, 0, -1), reach(i, j, 1, 0), reach(i, j, 0, 1), reach(i, j, -1, 0)], o.sky ? Q.map((v, c) => o.sky(v, N[c])) : 0, [[U[j][i], Z[j]], [U[j][i + 1], Z[j]], [U[j + 1][i + 1], Z[j + 1]], [U[j + 1][i], Z[j + 1]]]);
      if (k.lod === 0) for (let c = 0; c < 4; c++) if (S[c] === 2) { const e = (c + 1) & 3, a = Q[c], b = Q[e]; if (len(sub(a, b)) < 0.05) continue; const n0 = unit(sub(a, Q[(c + 3) & 3])); k.mat(p[0], (p[1] || 1) * 0.6); face(mb, [a, b, go(b, N[e], -deep), go(a, N[c], -deep)], [n0, n0, n0, n0], null, 0.5); }      // the side of the plate
    }
    if (!cut) return;
    // the ground of the joints
    const point = (i, j) => { const S = [0, 0, 0]; for (const f of [cell(i, j), cell(i - 1, j), cell(i, j - 1), cell(i - 1, j - 1)]) if (f) for (let c = 0; c < 3; c++) S[c] += f[c]; return unit(S); }, G = gap + (k.lod === 0 ? 0.004 : 0.045); k.mat('dark', 0.45);
    const bed = (a, b, ta, tb, na, nb) => { if (len(sub(a, b)) < 0.06) return; const x = go(a, na, -deep), y = go(b, nb, -deep); face(mb, [go(x, ta, -G), go(y, tb, -G), go(y, tb, G), go(x, ta, G)], [na, nb, nb, na], null, 0.4); };
    for (let j = 0; j <= J; j++) for (let i = 0; i < I; i++) if (A[j][i] === 2) { const u = Math.max(0, j - 1), v = Math.min(J, j + 1), t = (q) => unit(sub(at(q, v), at(q, u))); bed(at(i, j), at(i + 1, j), t(i), t(i + 1), point(i, j), point(i + 1, j)); }
    for (let j = 0; j < J; j++) for (let i = 0; i < n; i++) if (B[j][i] === 2) { const t = (q) => unit(sub(at(i + 1, q), at(i - 1, q))); bed(at(i, j), at(i, j + 1), t(j), t(j + 1), point(i, j), point(i, j + 1)); }
  }
  // the flat end of a loft
  function lid(k, ring, N, m, shade, sky) { k.mat(m, shade); const c = mid(ring), n = ring.length; for (let i = 0; i < n; i++) face(k.mb, [c, c, ring[(i + 1) % n], ring[i]], [N, N, N, N], null, sky || 0); }
  // things on a surface f(u, v) -> point that looks towards `up`: a patch, a ring of paint, a hatch
  const normalOf = (f, u, v, up) => { const e = 0.004, p = f(u, v), N = unit(cross(sub(f(u + e, v), p), sub(f(u, v + e), p))); return dot(N, up) < 0 ? [-N[0], -N[1], -N[2]] : N; };
  function patch(k, f, up, u0, v0, u1, v1, lift, nu, nv, edge, sky) {
    const at = (i, j) => { const u = u0 + (u1 - u0) * i / nu, v = v0 + (v1 - v0) * j / nv, N = normalOf(f, u, v, up); return [go(f(u, v), N, lift), N]; };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], w = len(sub(q[1][0], q[0][0])), h = len(sub(q[3][0], q[0][0])); face(k.mb, q.map((a) => a[0]), q.map((a) => a[1]), edge ? [j * h, (nu - 1 - i) * w, (nv - 1 - j) * h, i * w] : null, sky); }
  }
  function ringMark(k, f, up, u, v, r, w, seg, lift) {
    const n = k.lod === 0 ? seg * 2 : seg, at = (i, q) => { const a = i / n * 2 * Math.PI, x = u + Math.cos(a) * q, y = v + Math.sin(a) * q, N = normalOf(f, x, y, up); return [go(f(x, y), N, lift || 0.008), N]; };
    for (let i = 0; i < n; i++) { const q = [at(i, r - w / 2), at(i + 1, r - w / 2), at(i + 1, r + w / 2), at(i, r + w / 2)]; face(k.mb, q.map((a) => a[0]), q.map((a) => a[1]), null, 0); }
  }
  function hatch(k, f, up, u0, v0, u1, v1, m, shade, nu, nv, eu) { const e = 0.016; eu = eu || e; k.mat('dark', 0.45); patch(k, f, up, u0 - eu, v0 - e, u1 + eu, v1 + e, 0.004, nu || 1, nv || 1, false, 0.5); k.mat(m || 'hull', shade); patch(k, f, up, u0, v0, u1, v1, 0.010, nu || 1, nv || 1, true, 0); }
  const sign = (k) => { k.mat('line'); k.mb.mat[0] = 0.10; };         // the yellow marks: luminous paint, they are read in the shade too
  const glow = (k, c, e) => { c = (k.tint && k.tint.get(c)) || c; k.mb.setMaterial(c[0], c[1], c[2], 1, e, 0.2, 0, 0); };
  // a strip that lights up by itself when it gets dark (its lamp byte: sf_ship_skin.js), so that the others in the formation see where one is
  const strip = (k, f, up, u0, v0, u1, v1, nu, nv) => { k.mat('dark', 0.6); patch(k, f, up, u0 - (u1 - u0) * 0.04, v0 - (v1 - v0) * 0.04, u1 + (u1 - u0) * 0.04, v1 + (v1 - v0) * 0.04, 0.006, nu, nv); glow(k, EVENING, 1.0); k.mb.lamp = DUSK; patch(k, f, up, u0, v0, u1, v1, 0.010, nu, nv); k.mb.lamp = 0; };

  // ---- the body. Keys: z, half width at the chine, top, height of the chine, bottom
  const BODY = track([[-5.35, 0.09, 0.02, -0.04, -0.08], [-4.45, 0.36, 0.14, -0.025, -0.19], [-4.10, 0.44, 0.18, -0.02, -0.22], [-2.55, 0.76, 0.40, 0.02, -0.34], [-0.95, 0.92, 0.52, 0.05, -0.38], [0.85, 0.90, 0.58, 0.08, -0.36], [2.20, 0.80, 0.53, 0.08, -0.33], [2.72, 0.66, 0.43, 0.07, -0.29]]);
  const body = (a, z) => { const [w, t, c, b] = BODY(z), s = Math.sin(a * RAD), q = Math.cos(a * RAD); return q > -1e-9 ? [w * s, c + (t - c) * q, z] : [w * Math.sign(s) * Math.pow(Math.abs(s), 0.72), c - (c - b) * Math.pow(-q, 0.72), z]; };      // a: 0 the spine, 90 the right chine, 180 the keel
  const deck = (x, z) => { const [w, t, c] = BODY(z); return [x, c + (t - c) * Math.sqrt(Math.max(0, 1 - x * x / w / w)), z]; }, UP = [0, 1, 0];
  function fuselage(k) {
    const f = k.lod === 0 ? 2 : 1, a = lines([0, 24, 46, 68, 90, 118, 150, 180, 210, 242, 270, 292, 314, 336, 360], f).slice(0, -1), Z = [-5.35, -4.92, -4.45, -4.10, -3.35, -2.55, -1.75, -0.95, 0.30, 1.25, 2.20, 2.72], z = lines(Z, f), n = a.length, r = (v) => Z.indexOf(v) * f;
    skin(k, z.map((q) => a.map((w) => body(w, q))), { edges: [4 * f, 10 * f], seams: [['z', r(-4.45), 0, n], ['z', r(0.30), 10 * f, 18 * f], ['i', 2 * f, r(0.30), r(2.72)], ['i', 12 * f, r(0.30), r(2.72)], ['z', r(-0.95), 6 * f, 8 * f], ['z', r(1.25), 6 * f, 8 * f], ['i', 6 * f, r(-0.95), r(1.25)], ['i', 7 * f, r(-0.95), r(1.25)], ['i', 8 * f, r(-0.95), r(1.25)]],
      paint: (i, j) => (j < r(-4.45) ? ['hull2', 0.92] : j < r(-4.10) ? ['band', 1] : i >= 4 * f && i < 10 * f ? [BELLY, 1] : j >= r(0.30) && (i < 2 * f || i >= 12 * f) ? ['hull', 0.93] : ['hull', 1]), sky: (p) => 1 - 0.5 * step(0.45, 0.80, Math.abs(p[0])) * step(-1.3, -0.4, p[2]) });
    k.tube([0, -0.04, -5.28], [0, -0.04, -5.50], 0.070, 0.050, 8, 'iron'); k.tube([0, -0.04, -5.50], [0, -0.04, -6.04], 0.028, 0.012, 6, 'steel');
    for (const s of [-1, 1]) hatch(k, (u, v) => body(u * s, v), [s, 0.6, 0], 34, -3.62, 72, -2.86, 'hull', 0.95, 2, 1, 1.4);      // the instruments in the nose
    // the tail between the engines: a plate in a frame with the ship's yellow sign
    const E = a.map((w) => body(w, 2.72)), c = mid(E), S = (q, zz) => E.map((p) => [c[0] + (p[0] - c[0]) * q, c[1] + (p[1] - c[1]) * q, zz]), T = [E, S(0.90, 2.735), S(0.86, 2.665)];
    skin(k, T, { heart: [0, c[1], 2.0], paint: (i, j) => (j ? ['dark', 0.8] : [PALE, 0.9]), edges: [] }); lid(k, T[2], [0, 0, 1], 'hull2', 0.86, 0.9);
    const F = (x, y) => [x, y, 2.665], A = [0, 0, 1]; sign(k); ringMark(k, F, A, 0, c[1], 0.165, 0.060, 16); for (const s of [-1, 1]) { patch(k, F, A, s * 0.285, c[1] - 0.13, s * 0.33, c[1] + 0.13, 0.008, 1, 1); patch(k, F, A, s * 0.39, c[1] - 0.075, s * 0.435, c[1] + 0.075, 0.008, 1, 1); }
    for (const s of [-1, 1]) strip(k, (u, v) => body(u * s, v), [s * 0.7, 0.7, 0], 44.5, 0.50, 49.0, 1.12, 1, 2);
    // the ring on the back, as big as a hatch, with its four marks
    sign(k); ringMark(k, deck, UP, 0, 1.62, 0.37, 0.14, 24, 0.012); for (const y of [0.99, 2.12]) patch(k, deck, UP, -0.045, y, 0.045, y + 0.13, 0.012, 1, 1);
  }

  // ---- the cockpit: glass that stands on the body, a frame that follows it, somebody inside, a fairing behind. Keys: z, half width at the sill, top
  const GLASS = track([[-2.55, 0.17, 0.425], [-1.95, 0.42, 0.76], [-1.20, 0.49, 0.92], [-0.45, 0.43, 0.82], [0.30, 0.29, 0.665], [1.02, 0.15, 0.59]]), glass = (a, z) => { const [w, t] = GLASS(z), y = deck(w, z)[1] - 0.012; return [w * Math.sin(a * RAD), y + (t - y) * Math.pow(Math.max(0, Math.cos(a * RAD)), 0.92), z]; };
  function cockpit(k) {
    const mb = k.mb, f = k.lod === 0 ? 2 : 1, a = lines([-90, -62, -36, -12, 12, 36, 62, 90], f), up = (p) => [p[0] * 1.4, p[1] - 0.45, 0];
    skin(k, lines([-0.60, -0.15, 0.38, 1.02], f).map((z) => a.map((w) => glass(w, z))), { shut: false, heart: [0, 0.3, 0.2], paint: () => ['hull', 0.98] });
    k.mat('dark', 0.35); patch(k, deck, UP, -0.36, -2.25, 0.36, -0.58, 0.006, 3, 3, false, 0.5); lid(k, a.map((w) => glass(w, -0.60)), [0, 0, -1], 'dark', 0.5, 0.5);
    k.slab(-0.17, 0.48, -0.92, 0.17, 0.80, -0.76, 0.04, 'rubber'); k.slab(-0.23, 0.44, -1.32, 0.23, 0.62, -0.92, 0.05, [0.17, 0.19, 0.13]); for (const s of [-1, 1]) k.slab(s * 0.10 - 0.02, 0.60, -1.29, s * 0.10 + 0.02, 0.635, -0.95, 0, 'band', 0.8);      // seat, shoulders, belts
    mb.push().translate(0, 0.735, -1.13); k.mat([0.84, 0.84, 0.80]); mb.addSphere(0.118, 6, 9); k.mat('band'); mb.push().translate(0, 0.012, 0.004).addBox(0.045, 0.228, 0.20).pop(); mb.push().translate(0, -0.012, -0.030); k.mat('pane'); mb.addSphere(0.104, 5, 7); mb.pop(); mb.pop();      // the helmet with its visor
    k.slab(-0.29, 0.44, -1.98, 0.29, 0.62, -1.84, 0.03, 'dark'); glow(k, [0.28, 0.92, 1.0], 1.2); mb.push().translate(0, 0.575, -1.825).rotateX(-0.35).addBox(0.38, 0.055, 0.010).pop();
    const bow = (z0, z1) => { for (const inside of [false, true]) skin(k, [z0, z1].map((z) => a.map((w) => { const p = glass(w, z), N = unit(up(p)); return go(p, N, inside ? 0.004 : 0.016); })), { shut: false, heart: [0, 0.3, z0], inside, paint: () => (inside ? ['dark', 0.8] : ['hull2', 0.9]) }); }; bow(-1.96, -1.85); bow(-0.68, -0.58);
    for (const s of [-1, 1]) { const Q = lines([-2.46, -1.95, -1.20, -0.60], f).map((z) => [78, 96].map((w) => { const p = glass(s * Math.min(w, 90), z); return go(p, [s, 0, 0], w > 90 ? 0.035 : 0.014); })); skin(k, Q, { shut: false, heart: [0, 0.4, -1.4], paint: () => ['hull2', 0.9] }); }      // the sill
    mb.setMaterial(0.05, 0.13, 0.20, k.lod ? 0.40 : 0.26, 0.0, 0.05, 1.0, 0); const Z = lines([-2.55, -2.25, -1.90, -1.50, -1.05, -0.60], f), G = Z.map((z) => a.map((w) => glass(w, z)));
    for (let j = 0; j + 1 < Z.length; j++) for (let i = 0; i + 1 < a.length; i++) { const P = [G[j][i], G[j][i + 1], G[j + 1][i + 1], G[j + 1][i]], N = [[a[i], Z[j]], [a[i + 1], Z[j]], [a[i + 1], Z[j + 1]], [a[i], Z[j + 1]]].map(([w, z]) => normalOf((u, v) => glass(Math.max(-89.9, Math.min(89.9, u)), Math.max(-2.545, v)), w * 0.995, z, [Math.sin(w * RAD), Math.cos(w * RAD) + 0.05, -0.2])); face(mb, P, N, null, 0); }
  }

  // ---- an engine: a housing that is square ahead and round behind. Keys: z, half width, half height, how square (2 = round)
  const NAC = track([[-1.35, 0.432, 0.414, 3.3], [-0.75, 0.538, 0.515, 3.0], [1.15, 0.557, 0.534, 2.5], [2.36, 0.520, 0.500, 2.0]]), EX = 1.18, EY = 0.06;
  const nac = (s, a, z, q, dz) => { const [w, h, e] = NAC(z), x = Math.sin(a * RAD), y = Math.cos(a * RAD), P = (v) => Math.sign(v) * Math.pow(Math.abs(v), 2 / e), rake = 0.17 * (1 - step(-1.35, -0.72, z)); q = q || 1; return [s * (EX + w * q * P(x)), EY + h * q * P(y), z - rake * P(y) + (dz || 0)]; };      // a: 0 on top, 90 the outer side
  function engine(k, s, L) {
    const e = L.engine, mb = k.mb, f = k.lod === 0 ? 2 : 1, a = lines([0, 22, 45, 68, 90, 112, 135, 158, 180, 202, 225, 248, 270, 292, 315, 338, 360], f).slice(0, -1), Z = [-1.35, -1.04, -0.75, -0.05, 0.85, 1.75, 2.10, 2.36], z = lines(Z, f), n = a.length, r = (v) => Z.indexOf(v) * f;
    const sky = (p, N) => 1 - 0.55 * Math.max(0, -N[0] * s) * step(-1.2, -0.6, p[2]) * (1 - 0.6 * step(1.9, 2.3, p[2]));
    skin(k, z.map((q) => a.map((w) => nac(s, w, q))), { seams: [['z', r(-0.75), 0, n], ['z', r(1.75), 0, n], ['i', 5 * f, r(-0.75), r(1.75)], ['i', 11 * f, r(-0.75), r(1.75)]].concat(k.lod ? [] : [['z', r(0.85), 0, n], ['i', 3 * f, r(-0.75), r(0.85)], ['i', 13 * f, r(-0.75), r(0.85)]]), sky, paint: (i, j) => (j < r(-0.75) ? ['band', 1] : j >= r(1.75) ? ['iron', j >= r(2.10) ? 0.78 : 0.98] : i >= 5 * f && i < 11 * f ? [BELLY, 0.97] : ['hull', 1]) });
    // the mouth: a steel lip, a tunnel one can look into, the fan at its end
    const ring = (q, dz) => a.map((w) => nac(s, w, -1.35, q, dz)); skin(k, [ring(1, 0), ring(0.95, -0.055), ring(0.87, -0.01)], { heart: [s * EX, EY, -0.6], ends: false, paint: () => ['steel', 0.95] });
    const round = (rr, zz) => a.map((w) => [s * (EX + rr * Math.sin(w * RAD)), EY + rr * Math.cos(w * RAD), zz]); skin(k, [ring(0.87, -0.01), ring(0.80, 0.42), round(0.34, -0.48)], { inside: true, sky: (p) => 0.55 - 0.40 * step(-1.4, -0.5, p[2]), paint: (i, j) => ['dark', j ? 0.6 : 0.9] });
    k.on([s * EX, EY, -0.50], '-z', () => { mb.open = 0.25; k.lathe([[0.35, 0], [0, 0]], { seg: 14 }, 'dark', 0.35); mb.open = 0.55; const m = k.lod === 0 ? 16 : 9; k.move({ kind: 'turn', at: [0, 0, 0], axis: [0, 0, 1], speed: 1.35, own: 0 }, () => { k.mat('steel', 0.75); for (let i = 0; i < m; i++) { mb.push().rotateZ(i / m * 2 * Math.PI); k._q([-0.055, 0.06, 0.02], [0.030, 0.06, 0.09], [0.075, 0.33, 0.10], [-0.075, 0.33, 0.02]); mb.pop(); } });      // (the fan turns)
      k.lathe([[0.095, 0.02], [0.065, 0.14], [0, 0.20]], { seg: 9, smooth: true }, 'iron'); mb.open = 1; });
    // the back of the housing: a dark panel with seven louvres; as many of them are awake as the engine has levels
    const top = (u, v) => nac(s, u, v); hatch(k, top, UP, -17, -0.42, 17, 1.62, 'hull2', 0.72, 2, 2, 1.7);
    for (let i = 0; i < 7; i++) { const v = -0.30 + i * 0.27; if (i < e) glow(k, AWAKE, 0.9); else k.mat('dark', 0.35); patch(k, top, UP, -12, v, 12, v + 0.105, 0.015, 1, 1, false, 0.7); k.mat(PALE, 0.95); const A = [-13, 13].map((w) => top(w, v - 0.045)), C = [-13, 13].map((w) => go(top(w, v + 0.035), UP, 0.052)), N = unit([0, 0.86, -0.5]); face(mb, [go(A[0], UP, 0.012), go(A[1], UP, 0.012), C[1], C[0]], [N, N, N, N], [0, 0, 0, 0], 0); }
    nozzle(k, s, e);
    for (let i = 0; i < [0, 0, 1, 2, 3, 4, 4, 4][e]; i++) {          // boosters round the nozzle from level 2 on; at 6 and 7 they are longer
      const w = [52, -52, 128, -128][i] * RAD, x = s * (EX + 0.565 * Math.sin(w)), y = EY + 0.545 * Math.cos(w), l = e > 5 ? 0.16 : 0; k.on([x, y, 1.90], '+z', () => { k.lathe([[0.030, 0], [0.080, 0.12], [0.086, 0.80 + l], [0.054, 0.81 + l]], { seg: 6 }, 'iron'); mb.setMaterial(0.14, 0.12, 0.11, 1, 1, 0.55, 0, 0); mb.lamp = HEAT + (e > 6 ? 15 : 11); k.lathe([[0.055, 0.80 + l], [0, 0.72 + l]], { seg: 6 }); mb.lamp = 0; });
    }
  }
  // the nozzle: petals that open with the thrust (pose), a duct one can look into, two rings that hold the flame. Cold it is scorched metal; what glows in it is as hot as the
  // engine is now (the lamp byte HEAT + depth, sf_ship_skin.js). Every level is wider and burns whiter
  const PETAL = [0.150, 0.135, 0.130, 1], DUCT = [0.165, 0.135, 0.115, 1], CORE = [0.120, 0.105, 0.100, 1], hotter = (c, d) => [c[0], c[1], c[2], 1, HEAT + d];
  const MAIN = { x: EX, y: EY, z: 2.36, q: 1, name: 'nozzle' };      // where it sits, how big it is, the name of its petals in pose()
  function nozzle(k, s, e, O) {
    O = O || MAIN; const mb = k.mb, fine = k.lod === 0, Q = O.q, few = Q < 0.8 ? 2 / 3 : 1, n = (fine ? 18 : 12) * few, S = (fine ? 36 : 18) * few, rim = 0.385 + 0.0085 * e, z0 = O.z, l = 0.62, P = (r, w, z) => [s * O.x + Q * r * Math.cos(w), O.y + Q * r * Math.sin(w), z0 + Q * z], ember = (c, d) => { mb.setMaterial(c[0], c[1], c[2], 1, 1, 0.55, 0, 0); mb.lamp = d === undefined ? 0 : HEAT + d; };
    const turn = (A, B, V, tint, sky) => { for (let i = 0; i < S; i++) { const a = i / S * 2 * Math.PI, b = (i + 1) / S * 2 * Math.PI, nn = (w) => unit([V[0] * Math.cos(w), V[0] * Math.sin(w), V[1]]); face(mb, [P(A[0], a, A[1]), P(A[0], b, A[1]), P(B[0], b, B[1]), P(B[0], a, B[1])], [nn(a), nn(b), nn(b), nn(a)], null, sky || 0, null, tint && [tint[0], tint[0], tint[1], tint[1]]); } };
    k.mat('dark', 0.5); turn([0.512, 0], [0.42, -0.01], [0, 1], null, 0.6);
    ember(DUCT); for (const [A, B, a, b, sky] of [[[0.415, 0.05], [0.388, -0.18], 4, 7, 0.55], [[0.388, -0.18], [0.350, -0.44], 7, 10, 0.35]]) turn(A, B, [-1, 0.2], [hotter(DUCT, a), hotter(DUCT, b)], sky);
    for (const [A, B, a, b] of [[0.350, 0.255, 11, 15], [0.255, 0.135, 15, 11], [0.135, 0, 9, 3]]) turn([A, -0.44], [B, B > 0.2 ? -0.44 : B ? -0.40 : -0.26], [0, 1], [hotter(CORE, a), hotter(CORE, b)], 0.3);
    for (const [r, w, z, d] of [[0.292, 0.020, -0.27, 5], [0.168, 0.017, -0.24, 6]]) { ember(CORE, d); mb.open = 0.35; for (let i = 0; i < S; i++) { const a = i / S * 2 * Math.PI, b = (i + 1) / S * 2 * Math.PI; for (const [r0, r1, zz, N] of [[r - w, r, 0.018, -0.7], [r, r + w, 0.018, 0.7]]) face(mb, [P(r0, a, z + (N < 0 ? 0 : zz)), P(r0, b, z + (N < 0 ? 0 : zz)), P(r1, b, z + (N < 0 ? zz : 0)), P(r1, a, z + (N < 0 ? zz : 0))], [a, b, b, a].map((q) => unit([N * Math.cos(q), N * Math.sin(q), 0.8])), null, 0.4); } mb.open = 1; }
    if (k.lod < 2) { ember(CORE, 4); const m = fine ? 12 : 8; for (let i = 0; i < m; i++) { const a = (i + 0.5) / m * 2 * Math.PI, c = Math.cos(a), q = Math.sin(a), w = 0.011, p = (r, v, z) => [s * O.x + Q * (r * c - v * q), O.y + Q * (r * q + v * c), z0 + Q * z], N = [0, 0, 1]; face(mb, [p(0.10, -w, -0.262), p(0.10, w, -0.262), p(0.352, w, -0.285), p(0.352, -w, -0.285)], [N, N, N, N], null, 0.4); } }
    mb.lamp = 0;
    moving(k, O.name, { kind: 'bloom', at: [O.x, O.y, z0], axis: [0, 0, 1], speed: 0, amp: 0, phase: 0.485 * Q }, () => {
      for (let i = 0; i < n; i++) {
        const g0 = i / n * 2 * Math.PI, g1 = (i + 1) / n * 2 * Math.PI, w0 = g0 + 0.02, w1 = g1 - 0.02, m = (w0 + w1) / 2, N = unit([Math.cos(m), Math.sin(m), 0.14]), M = [g0, g1].map((w) => [-Math.cos(w), -Math.sin(w), 0.12]), q = (r0, zz0, r1, zz1, V, D, sky, tint) => face(mb, [P(r0, w0, zz0), P(r0, w1, zz0), P(r1, w1, zz1), P(r1, w0, zz1)], [V, V, V, V], D, sky, null, tint);
        k.mat('heat', 0.95 + 0.15 * (i % 2)); q(0.505, 0, 0.492, l * 0.42, N, [1000, 0, 1000, 0], 0); q(0.492, l * 0.42, rim + 0.050, l, N, [1000, 0, 0, 0], 0);
        ember(PETAL); q(rim + 0.050, l, rim, l + 0.004, [0, 0, 1], null, 0, [0, 0, 1, 1].map((d) => hotter(PETAL, d))); mb.mat[3] = 13; face(mb, [P(rim, g0, l), P(rim, g1, l), P(0.404, g1, 0.30), P(0.404, g0, 0.30)], [M[0], M[1], M[1], M[0]], null, 0.9, null, [1, 1, 3, 3].map((d) => hotter(PETAL, d))); face(mb, [P(0.404, g0, 0.30), P(0.404, g1, 0.30), P(0.412, g1, 0.03), P(0.412, g0, 0.03)], [M[0], M[1], M[1], M[0]], null, 0.7, null, [3, 3, 5, 5].map((d) => hotter(PETAL, d)));
      }
    });
    mb.lamp = 0;
  }

  // ---- a surface of wing or fin. S(q) -> { a, b: points of the leading and trailing edge, t: half thickness, up: direction of the thickness }; c: 0 ahead, 1 behind
  const FOIL = track([[0, 0], [0.035, 0.44], [0.13, 0.82], [0.32, 1], [0.52, 0.93], [0.70, 0.70], [0.85, 0.42], [1, 0.10]]), on = (S, q, c, side) => { const p = S(q), m = lerp(p.a, p.b, c); return go(m, p.up, p.t * FOIL(c)[0] * side); };
  const TOPS = [0.70, 0.52, 0.32, 0.13, 0.035, 0, -0.06, -0.36, -0.70];      // round the section of the fixed part, from the hinge over the leading edge; minus: the lower side
  // the part before the hinge line; paint(cell round the section, ring), seams as in skin
  function blade(k, S, Q, o) { const f = k.lod === 0 ? 2 : 1, c = lines(TOPS, f), q = lines(Q, f), n = c.length; skin(k, q.map((v) => c.map((w) => on(S, v, Math.abs(w), w < 0 ? -0.9 : 1))), Object.assign({ edges: [0, n - 1], paint: (i, j) => (i === n - 1 ? ['dark', 0.6] : o.paint(Math.floor(i / f), Math.floor(j / f))), sky: o.sky, seams: (o.seams || []).map(([t, l, a, b]) => [t, l * f, a * f, b * f]) })); }
  // what stands or moves behind it, from q0 to q1
  function tail(k, S, q0, q1, m, shade, under, end) {
    const c = [0.725, 0.86, 1, -1, -0.86, -0.725], N = c.length, R = [q0, q1].map((v) => c.map((w) => on(S, v, Math.abs(w), w < 0 ? -0.9 : 1)).concat([on(S, v, 0.708, 0)])); skin(k, R, { edges: [0, 2, 3, 5], paint: (i) => (i === 2 ? [PALE, 0.9] : i > 4 ? ['dark', 0.7] : i > 2 ? [under || m, shade] : [m, shade]) });
    const d = unit(sub(R[1][0], R[0][0])), P = R.map((r) => r.slice(0, N)); if (end !== 0) { lid(k, P[0], [-d[0], -d[1], -d[2]], m, 0.7); lid(k, P[1], d, m, 0.7); }
  }
  // what moves: a name, its row of SF.MOVE_TABLE; pose() writes the angle of now
  const MOVE = {}, moving = (k, name, o, fn) => { MOVE[name] = SF.mover(o, k.mb); k.move(o, fn); };
  const hinge = (S, q0, q1, s, kind) => { const a = on(S, q0, 0.725, 0), b = on(S, q1, 0.725, 0); return { kind, at: s < 0 ? [-a[0], a[1], a[2]] : a, axis: unit(s < 0 ? [-(b[0] - a[0]), b[1] - a[1], b[2] - a[2]] : sub(b, a)), speed: 0, amp: 0 }; };      // (always of the right side: the left one is its mirror image)

  function fin(k, s, L) {
    const c = L.control, out = unit([1.24 * s, -0.46, 0]), S = (t) => ({ a: [s * (1.28 + 0.46 * t), 0.42 + 1.34 * t, 0.80 + 0.82 * t], b: [s * (1.28 + 0.46 * t), 0.42 + 1.34 * t, 2.45 - 0.10 * t], t: 0.080 - 0.050 * t, up: out });
    const F = [0, 0.20, 0.74, 0.79, 1]; blade(k, S, F, { paint: (i, j) => (j === 3 ? ['band', 1] : j === 2 ? [PALE, 1] : i === 3 || i === 4 || i === 5 ? [PALE, 0.96] : ['hull', 1]), seams: [['z', 1, 0, 8]] });
    tail(k, S, 0, 0.195, 'hull', 0.95); tail(k, S, 0.795, 1, 'band', 1); moving(k, 'rudders', hinge(S, 0.21, 0.78, s, 'twin'), () => tail(k, S, 0.21, 0.78, 'hull2', 1)); lid(k, [0.02, 0.13, 0.5, 0.98].map((v) => on(S, 1, v, 1)).concat([0.98, 0.5, 0.13].map((v) => on(S, 1, v, -0.9))), [0, 1, 0], 'band', 0.9);
    if (c > 4) { const p = on(S, 1, 0.42, 0); k.tube([p[0], p[1] - 0.005, p[2] - 0.34], [p[0], p[1] - 0.005, p[2] - 0.20], 0.012, 0.042, 7, PALE); k.tube([p[0], p[1] - 0.005, p[2] - 0.20], [p[0], p[1] - 0.005, p[2] + 0.52], 0.042, 0.034, 7, PALE); }      // sensors on the tips from level 5
    for (const side of [-1, 1]) strip(k, (u, v) => on(S, v, u, side < 0 ? -0.9 : 1), [out[0] * side, out[1] * side, 0], 0.20, 0.440, 0.60, 0.490, 2, 1);
    // the small fin below
    const w = (x, y, z0, z1, t) => [[x - t, y, z0], [x + t, y, z0], [x + t, y, z1], [x - t, y, z1]], r = w(s * 1.24, -0.38, 1.38, 2.32, 0.030), t = w(s * 1.40, -0.71, 1.86, 2.30, 0.016); skin(k, [r, t], { edges: [0, 1, 2, 3], paint: () => ['hull2', 0.95] }); lid(k, t, [0, -1, 0], 'hull2', 0.8);
  }

  // ---- a wing. x along it, WX: root, flap, pale line, red band, pale line, gun, tip
  const WX = [1.45, 1.80, 2.42, 2.50, 3.10, 3.18, 4.20, 5.00, 5.35], span = track([[1.45, 0.022, -0.775, 1.988, 0.142], [2.45, -0.01, -0.42, 1.88, 0.115], [3.22, -0.03, -0.14, 1.80, 0.095], [4.45, -0.05, 0.28, 1.68, 0.072], [5.35, -0.06, 0.62, 1.56, 0.042]]);
  const wingS = (s) => (x) => { const [y, a, b, t] = span(x); return { a: [s * x, y, a], b: [s * x, y, b], t, up: UP }; };
  function wing(k, s, L) {
    const S = wingS(s), c = L.control, top = (x, z) => { const [, a, b] = span(x); return on(S, x, Math.max(0, Math.min(1, (z - a) / (b - a))), 1); }, mb = k.mb;
    blade(k, S, WX, { seams: [['i', 3, 1, 2], ['i', 3, 5, 7], ['z', 7, 0, 8]].concat(k.lod ? [] : [['z', 1, 0, 3], ['z', 6, 0, 3], ['i', 2, 1, 2]]), sky: (p) => 1 - 0.4 * (1 - step(1.70, 2.05, Math.abs(p[0]))), paint: (i, j) => (j === 3 ? ['band', 1] : j === 2 || j === 4 ? (i < 6 ? [PALE, 1] : [BELLY, 1]) : i > 2 && i < 6 ? [PALE, 0.96] : i > 5 ? [BELLY, 1] : ['hull', j > 6 ? 0.95 : 1]) });
    tail(k, S, 1.45, 1.79, 'hull', 0.97, BELLY); tail(k, S, 2.43, 2.50, PALE, 1, BELLY, 0); tail(k, S, 2.50, 3.10, 'band', 1, 'band', 0); tail(k, S, 3.10, 3.17, PALE, 1, BELLY, 0); tail(k, S, 5.01, 5.35, 'hull', 0.95, BELLY);
    moving(k, 'flaps', hinge(S, 1.81, 2.41, s, 'pair'), () => tail(k, S, 1.81, 2.41, 'hull2', 1, BELLY)); moving(k, 'ailerons', hinge(S, 3.19, 4.99, s, 'twin'), () => tail(k, S, 3.19, 4.99, 'hull2', 1, BELLY));
    sign(k); ringMark(k, top, UP, 3.76, 0.75, 0.285, 0.13, 20, 0.012); strip(k, top, UP, s > 0 ? 4.885 : 4.885, 0.74, 4.945, 1.16, 1, 2);
    // the tip: a slim rail with the lamp of its side
    const T = [[0.44, 0.012], [0.68, 0.050], [1.50, 0.052], [1.74, 0.022]].map(([z, r]) => (k.lod === 0 ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 4 / 3, 8 / 3, 4, 16 / 3, 20 / 3]).map((i) => { const a = i / 4 * Math.PI; return [s * 5.385 + Math.cos(a) * r, -0.06 + Math.sin(a) * r * 0.9, z]; })); skin(k, T, { paint: (i, j) => ['hull2', 0.9] }); lid(k, T[3], [0, 0, 1], 'dark', 0.8);
    glow(k, s < 0 ? [1.0, 0.16, 0.10] : [0.16, 1.0, 0.38], 2.0); mb.push().translate(s * 5.435, -0.05, 0.86).scale(0.9, 0.9, 1.6).addSphere(0.055, 4, 6).pop();
    gun(k, s, L);
    // what steers better, level by level: the rails of the flaps (1, 2), fences (3, 6), thrusters at the tips (4), sensors on the fins (5), vanes round the nozzles (7)
    const rail = (x) => { const [y, , b, t] = span(x), Z = [[b - 0.66, 0.012], [b - 0.34, 0.052], [b + 0.17, 0.014]].map(([z, r]) => [0, 1, 2, 3, 4].map((i) => { const a = (i / 2.5 - 0.5) * Math.PI; return [s * x + Math.cos(a) * r, y - t * 0.55 - 0.035 + Math.sin(a) * r * 1.35, z]; })); skin(k, Z, { paint: (i, j) => [j ? 'band' : 'hull2', 1] }); };
    if (c > 0) for (const x of [2.12, 2.83]) rail(x); if (c > 1) for (const x of [3.50, 4.12]) rail(x);
    const fence = (x) => { const [y, a, b, t] = span(x), z0 = a - 0.02, z1 = a + (b - a) * 0.66, y1 = y + t, P = (zz, h) => [s * x, y1 + h, zz]; for (const n of [-1, 1]) { const A = [P(z0, -t), P(z0 + 0.12, 0.10), P(z1 - 0.16, 0.135), P(z1, 0.0)], B = [P(z0, -t), P(z0 + 0.12, -t), P(z1 - 0.16, -t), P(z1, -t)]; k.mat(n > 0 ? PALE : 'hull2', 1); for (let i = 0; i < 3; i++) face(mb, [B[i], B[i + 1], A[i + 1], A[i]].map((p) => [p[0] + n * 0.013, p[1], p[2]]), [0, 1, 2, 3].map(() => [n, 0, 0]), [1000, i < 2 ? 1000 : 0, 0, i ? 1000 : 0], 0); } k.mat(PALE, 1.05); for (const [i, j] of [[z0, z0 + 0.12], [z0 + 0.12, z1 - 0.16], [z1 - 0.16, z1]].entries()) { const h = [[-t, 0.10], [0.10, 0.135], [0.135, 0]][i]; face(mb, [[s * x - 0.013, y1 + h[0], j[0]], [s * x + 0.013, y1 + h[0], j[0]], [s * x + 0.013, y1 + h[1], j[1]], [s * x - 0.013, y1 + h[1], j[1]]], [0, 1, 2, 3].map(() => UP), null, 0); } };
    if (c > 2) fence(3.11); if (c > 5) fence(4.90);
    if (c > 3) { k.slab(s * 5.20 - 0.10, -0.115, 1.50, s * 5.20 + 0.10, 0.005, 1.70, 0.02, 'iron', 0.9); for (const [p, d] of [[[s * 5.20, 0.005, 1.60], '+y'], [[s * 5.20, -0.055, 1.70], '+z'], [[s * 5.20, -0.115, 1.60], '-y']]) k.on(p, d, () => { k.lathe([[0.045, 0], [0.052, 0.040], [0.026, 0.004]], { seg: 6 }, 'steel'); }); }
    if (c > 6) for (const w of [90, 210, 330]) { const a = w * RAD, r = 0.60, p = [s * EX + Math.cos(a) * r, EY + Math.sin(a) * r, 2.52], d = [Math.cos(a), Math.sin(a), 0], u = [-d[1], d[0], 0], Q = [[-0.10, 0], [0.10, 0], [0.075, 0.50], [-0.075, 0.50]].map(([x, z]) => go([p[0], p[1], p[2] + z], u, x)); k.mat('steel', 0.85); face(mb, Q, Q.map(() => d), [0, 0, 0, 0], 0); k.mat('iron', 0.7); face(mb, Q.map((q) => go(q, d, -0.02)), Q.map(() => [-d[0], -d[1], 0]), [0, 0, 0, 0], 0.7); k.tube(go([p[0], p[1], 2.12], d, -0.06), go(p, d, -0.01), 0.022, 0.022, 4, 'steel', false); }
  }

  // ---- the guns on their hardpoints (4.52, -0.10, -1.42). SF.LASER_LEVELS: the wings carry the shots from level 2 on, the nose has its own at 0, 1 and 5 to 7
  const WINGS = [0, 0, 2, 3, 4, 3, 4, 5], NOSE = [2, 3, 0, 0, 0, 4, 5, 6];
  function gun(k, s, L) {
    const l = L.laser, n = WINGS[l], x = s * 4.52, y = -0.10, fat = 0.92 + 0.05 * n, mb = k.mb, box = (z, w, h) => { const c = 0.42; return [[-w, h * c], [-w * c, h], [w * c, h], [w, h * c], [w, -h * c], [w * c, -h], [-w * c, -h], [-w, -h * c]].map(([a, b]) => [x + a * fat, y + b * fat, z]); };
    const R = [box(-0.44, 0.085, 0.080), box(-0.30, 0.145, 0.130), box(0.02, 0.155, 0.140), box(0.24, 0.155, 0.140), box(0.86, 0.145, 0.130), box(1.20, 0.055, 0.050)]; skin(k, R, { paint: (i, j) => (j === 2 ? ['band', 1] : ['hull2', j === 0 ? 0.8 : 1]), seams: [['z', 2, 0, 8]] }); lid(k, R[0], [0, 0, -1], 'iron', 0.8); lid(k, R[5], [0, 0, 1], 'dark', 0.8);
    const back = (u, v) => [x + u, y + (0.140 - 0.010 * step(0.3, 0.86, v)) * fat, v]; k.mat('dark', 0.4); patch(k, back, UP, -0.055, 0.28, 0.055, 0.86, 0.004, 1, 1, false, 0.7); for (let i = 0; i < 7; i++) { if (i < l) glow(k, CHARGE, 1.3); else k.mat('hull2', 0.7); patch(k, back, UP, -0.045, 0.300 + i * 0.080, 0.045, 0.342 + i * 0.080, 0.012, 1, 1, false, 0); }      // the charge: one bar for every level
    if (!n) { k.tube([x, y, -0.42], [x, y, -1.06], 0.080, 0.058, 9, 'iron'); k.tube([x, y, -1.06], [x, y, -1.50], 0.048, 0.034, 7, 'dark'); return; }      // asleep: a cap on the mouth
    const two = n > 3 ? 0.062 : 0, r = 0.052 + 0.006 * n; for (const q of two ? [-1, 1] : [0]) { const X = x + q * two; k.tube([X, y, -0.42], [X, y, -1.46], r, r * 0.82, two ? 8 : 10, 'steel'); for (let i = 0; i < n; i++) k.tube([X, y, -0.60 - i * 0.15], [X, y, -0.68 - i * 0.15], r * 1.42, r * 1.42, 6, 'iron', k.lod === 0); glow(k, CHARGE, 1.2 + 0.2 * n); k.on([X, y, -1.462], '-z', () => k.lathe([[r * 0.62, 0], [0, 0.012]], { seg: 8 })); }
    k.tube([x, y, -1.32], [x, y, -1.42], (two ? 0.135 : 0.10) * fat, (two ? 0.12 : 0.09) * fat, 10, 'iron');
  }
  function noseGun(k, L) {
    const n = NOSE[L.laser]; if (!n) return; const r = 0.024 + 0.004 * n; for (const s of n > 3 ? [-1, 1] : [1]) { const x = n > 3 ? s * 0.15 : 0; k.slab(x - 0.075, -0.31, -4.22, x + 0.075, -0.16, -3.2, 0.03, 'iron'); k.tube([x, -0.235, -4.2], [x, -0.215, -4.75 - 0.05 * n], r, r * 0.85, 7, 'steel'); glow(k, CHARGE, 1.0 + 0.2 * n); k.on([x, -0.215, -4.752 - 0.05 * n], '-z', () => k.lathe([[r * 0.6, 0], [0, 0.01]], { seg: 7 })); }
  }

  // ---- shields: every level one more pair of emitters, spread over the ship as a field needs it
  function emitters(k, L) {
    const n = L.shields, eye = (p, N) => { const X = unit(cross([0, 0, 1], N)); k.on(p, [N, cross(N, X)], () => { const S = k.lod === 0 ? 10 : 6; k.lathe(k.lod === 0 ? [[0.105, -0.02], [0.094, 0.026], [0.062, 0.040]] : [[0.108, -0.02], [0.066, 0.036]], { seg: S }, 'dark', 0.9); glow(k, FIELD, 1.0); k.lathe([[0.062, 0.036], [0, 0.056]], { seg: S }); }); }, W = (x, c) => { const p = on(wingS(1), x, c, 1); return p; };
    const at = [[deck(0, 2.42), UP, 0], [nac(1, 45, -0.45), [0.7, 0.7, 0], 1], [nac(1, 45, 1.45), [0.7, 0.7, 0], 1], [W(2.12, 0.42), UP, 1], [W(4.76, 0.55), UP, 1], [body(62, -2.62), [0.55, 0.82, -0.1], 1], [body(52, -3.98), [0.5, 0.85, -0.15], 1]];
    for (let i = 0; i < n; i++) { const [p, N, two] = at[i]; for (const s of two ? [-1, 1] : [1]) eye([p[0] * s, p[1], p[2]], unit([N[0] * s, N[1], N[2]])); }
  }

  // how much of the sky a place sees past the ship itself, laid down in its corners once: body and engines are long barrels, wings and fins are boards. The gaps between them were as bright as the back
  const BARRELS = [[0, 0.08, 0.80, 0.42, -4.6, 2.75], [EX, EY, 0.53, 0.52, -1.3, 2.9], [-EX, EY, 0.53, 0.52, -1.3, 2.9]];
  function gloom(mb) {
    const V = mb.verts, E = mb.ext; for (let i = 0; i < E.length / 8; i++) {
      const o = i * 16; if (V[o + 11] < 0.995 || V[o + 12] >= 0.35) continue; const x = V[o], y = V[o + 1], z = V[o + 2], nx = V[o + 3], ny = V[o + 4], a = Math.abs(x), out = x < 0 ? -nx : nx; let open = 1;
      for (const [cx, cy, rx, ry, z0, z1] of BARRELS) { const d = Math.hypot((cx - x) / rx, (cy - y) / ry), l = Math.hypot(cx - x, cy - y); if (d < 1.12) continue; open *= 1 - 0.80 * step(z0 - 0.7, z0 + 0.5, z) * (1 - step(z1 - 0.3, z1 + 0.6, z)) * Math.max(0, 0.22 + 0.78 * (nx * (cx - x) + ny * (cy - y)) / l) / (d * d); }
      if (a > 1.40) { const [wy, wa, wb] = span(Math.min(a, 5.35)), h = y - wy, s = Math.sign(h); if (Math.abs(h) > 0.17) open *= 1 - 0.62 * step(wa - 0.5, wa + 0.3, z) * (1 - step(wb - 0.2, wb + 0.4, z)) * Math.max(0, 0.45 - 0.55 * s * ny) * Math.exp(-(Math.abs(h) - 0.17) * 1.6); }
      if (z > 0.6 && z < 2.8 && y > 0.25) { const e = a - 1.28 - 0.343 * (Math.max(0.42, y) - 0.42), s = Math.sign(e); if (Math.abs(e) > 0.09) open *= 1 - 0.55 * step(0.6, 1.3, z) * Math.max(0, 0.42 - 0.58 * s * out) * Math.exp(-Math.abs(e) * 1.9); }
      E[i * 8 + 4] *= Math.max(0.22, open);
    }
    return mb;
  }
  function* parts(k, L) { fuselage(k); yield; cockpit(k); yield; noseGun(k, L); emitters(k, L); for (const s of [-1, 1]) { yield; engine(k, s, L); yield; fin(k, s, L); yield; wing(k, s, L); } yield; return gloom(k.mb); }
  const paint = (mega) => { const mb = new SF.MeshBuilder(); if (mb.lod > 1) mb.miss = 0.02; const k = SF.kit(mb, { look: mega ? MEGA : LOOK, seed: 7, age: mega ? 0.12 : 0.30 }); return mega ? gild(k) : k; }, start = (o) => { const L = { laser: 1, engine: 3, control: 3, shields: 3 }; for (const q in L) if (o && o[q] !== undefined) L[q] = clampLevel(o[q]); return [paint(o && o.mega), L]; };
  function build(o) { const G = parts(...start(o)); let r = G.next(); while (!r.done) r = G.next(); return r.value; }
  const key = (p, mega) => { const w = p.weapons || []; return [w[0], p.engine, p.control, p.shields].map(clampLevel).join('') + (mega ? 'm' : ''); };
  const pose = (p) => { for (const q in p) { const row = SF.moverRow(MOVE[q], SF.SHIP_MODEL_SCALE()), v = p[q]; if (row) { SF.MOVE_TABLE[row * 12 + 8] = v.length ? v[0] : v; SF.MOVE_TABLE[row * 12 + 11] = v.length ? v[1] : 0; } } };
  // a place on the skin of the body: a = 0 the spine, 90 the right chine; z along the ship -> { p, n } (for the marks under the cockpit)
  const skinAt = (a, z) => ({ p: body(a, z), n: normalOf(body, a, z, [Math.sin(a * RAD), Math.cos(a * RAD) + 0.2, 0]) });
  SF.shipModel = { HEAT, DUSK, skinAt, build, pose, job: (o) => parts(...start(o)), key, levels: (t) => ({ laser: +t[0], engine: +t[1], control: +t[2], shields: +t[3], mega: t[4] === 'm' }), LOOK, paint, tools: { face, skin, lid, patch, ringMark, hatch, normalOf, track, lines, step, blade, tail, nozzle, glow, strip, sign, body, onWing: (s) => (x, z) => { const [, a, b] = span(x); return on(wingS(s), x, Math.max(0, Math.min(1, (z - a) / (b - a))), 1); }, on, IVORY, SEAM, ICE, EX, EY } };      // tools: sf_craft_kit.js builds the other fighters with them
})(window.SF = window.SF || {});
