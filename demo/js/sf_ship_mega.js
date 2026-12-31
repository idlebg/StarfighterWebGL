// sf_ship_mega.js — the megaship: what is added to the player's own fighter (sf_ship_model.js, in its other paint) while he flies on player_megaperformance, and in the
// missions that lend him a ship no crystal can make (performances[0] with values above 7). In the original it looks like any other; here every strong value is a thing one
// sees. Outline, guns and nozzles of the ship below stay where shots and flames expect them (C86): everything here is on top. invented look.
//   SF.shipMega.build()        a MeshBuilder at the level of now, all pieces one after the other; .pieces: [{ name, side, from, to }] (where each stands in the list of triangles)
//   SF.shipMega.PIECES         name -> { needs: which value it stands for, from: where it comes from (ship's units), turn: how it is folded, at: when (seconds after the flash) }
// The page's side is the second half: who gets it, how it comes together, how it breaks away again. Units: the ship's model units, nose to -Z. The same bytes every time.
(function (SF) {
  'use strict';
  const M = SF.shipModel, T = M.tools, { face, skin, lid, patch, normalOf, track, lines, step, blade, tail, nozzle, glow, strip, sign, body, on, IVORY, SEAM, ICE, EX, EY } = T, RAD = Math.PI / 180, UP = [0, 1, 0];
  const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, sgn = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);
  const GILT = 'band', side = (s, f) => (u, v) => { const p = f(u, v); return [s * p[0], p[1], p[2]]; };
  // a housing round an axis: K = track of z, half width, half height, how square; rake: how far its mouth leans forward
  const tubeOf = (X, Y, K, rake, z0, z1) => (s, a, z, q, dz) => { const [w, h, e] = K(z), x = Math.sin(a * RAD), y = sgn(Math.cos(a * RAD), 2 / e); return [s * (X + w * (q || 1) * sgn(x, 2 / e)), Y + h * (q || 1) * y, z - rake * (1 - step(z0, z1, z)) * y + (dz || 0)]; };
  const RING = [0, 22, 45, 68, 90, 112, 135, 158, 180, 202, 225, 248, 270, 292, 315, 338, 360], COARSE = [0, 45, 90, 135, 180, 225, 270, 315, 360], round = (k) => lines(k.lod > 1 ? COARSE : RING, k.lod === 0 ? 2 : 1).slice(0, -1);

  // ---- a plate of armour on a surface f(u, v): bevelled, a finger above the hull, and the light of the ship leaks out all round it. C: its corners (u, v) in turn
  function plate(k, f, up, C, h, m, shade, nu, nv) {
    const mb = k.mb, uv = (a, b) => [0, 1].map((c) => (C[0][c] * (1 - a) + C[1][c] * a) * (1 - b) + (C[3][c] * (1 - a) + C[2][c] * a) * b), size = (a, b) => Math.hypot(...[0, 1, 2].map((c) => f(...uv(...a))[c] - f(...uv(...b))[c])), W = size([0, 0.5], [1, 0.5]), H = size([0.5, 0], [0.5, 1]);
    const at = (a, b, l) => { const q = uv(a, b), N = normalOf(f, q[0], q[1], up); return [add(f(q[0], q[1]), N, l), N]; }, grid = (e, g, l, L) => { for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([x, y]) => at(e + (1 - 2 * e) * x / nu, g + (1 - 2 * g) * y / nv, l)); face(mb, q.map((p) => p[0]), q.map((p) => p[1]), L ? [j * H / nv, (nu - 1 - i) * W / nu, (nv - 1 - j) * H / nv, i * W / nu] : null, 0); } };
    if (k.lod < 2) { glow(k, SEAM, 1.5); grid(-0.030 / W, -0.030 / H, 0.006, false); } k.mat(m, shade); const e = 0.045 / W, g = 0.045 / H; grid(e, g, h, true);      // (the light, then the top)
    const rim = []; for (let i = 0; i < nu; i++) rim.push([i / nu, 0]); for (let j = 0; j < nv; j++) rim.push([1, j / nv]); for (let i = nu; i > 0; i--) rim.push([i / nu, 1]); for (let j = nv; j > 0; j--) rim.push([0, j / nv]);
    const c = at(0.5, 0.5, 0)[0]; for (let i = 0; i < rim.length; i++) { const A = rim[i], B = rim[(i + 1) % rim.length], w = ([a, b], l) => at(l ? e + (1 - 2 * e) * a : a, l ? g + (1 - 2 * g) * b : b, l ? h : 0.012), a0 = w(A, 0), b0 = w(B, 0), a1 = w(A, 1), b1 = w(B, 1), out = unit(add(add(a0[0], b0[0], 1).map((v) => v / 2), c, -1)), N = unit(add(a0[1], out, 0.9)); face(mb, [a0[0], b0[0], b1[0], a1[0]], [N, N, N, N], [0, 1000, 0, 1000], 0); }
  }

  // ---- larger intakes: a cowl over the mouth of each engine, further ahead and wider, with a vane in it; the light of the engine shows through three gills and behind its rim
  const CW = tubeOf(EX, EY, track([[-2.16, 0.560, 0.545, 3.7], [-1.86, 0.635, 0.620, 3.5], [-1.10, 0.680, 0.655, 3.2], [-0.52, 0.655, 0.630, 2.9], [-0.28, 0.575, 0.552, 2.9]]), 0.36, -2.16, -1.0);
  function cowl(k, s) {
    const f = k.lod === 0 ? 2 : 1, A = round(k), n = A.length, Z = lines([-2.16, -1.86, -1.48, -1.10, -0.52, -0.28], f), J = (v) => v * f, q = n / 16, at = (u, v) => CW(s, u, v);
    skin(k, Z.map((z) => A.map((a) => CW(s, a, z))), { heart: [s * EX, EY, -1.2], edges: [], seams: k.lod > 1 ? [] : [['z', J(1), 0, n], ['z', J(3), 0, n]], paint: (i, j) => (j < J(1) ? [GILT, 1] : i >= 5 * q && i < 11 * q ? ['hull2', 1] : j < J(3) ? [IVORY, 1] : ['hull', 1]) });
    const ring = (w, dz) => A.map((a) => CW(s, a, -2.16, w, dz)), end = A.map((a) => CW(s, a, -1.30, 0.60)); skin(k, [ring(1, 0), ring(0.93, -0.05), ring(0.86, 0.0)], { heart: [s * EX, EY, -1.0], ends: false, paint: () => [GILT, 1.05] });
    skin(k, [ring(0.86, 0.0), end], { inside: true, sky: (p) => 0.6 - 0.35 * step(-2.2, -1.4, p[2]), paint: () => ['dark', 0.9] });
    k.slab(s * EX - 0.49, EY - 0.022, -1.98, s * EX + 0.49, EY + 0.022, -1.42, 0.02, 'steel', 0.8); if (k.lod < 2) { glow(k, ICE, 1.6); k.mb.push().translate(s * EX, EY, -1.425).addBox(0.92, 0.020, 0.010).pop(); }
    if (k.lod < 2) for (const u of [90, 270]) for (let i = 0; i < 3; i++) { const z = -0.98 + i * 0.145, w = [s * (u < 180 ? 1 : -1), 0, 0]; if (u > 180) continue; k.mat('dark', 0.4); patch(k, at, w, u - 17, z - 0.02, u + 17, z + 0.085, 0.006, 2, 1, false, 0.6); glow(k, ICE, 1.5); patch(k, at, w, u - 14, z, u + 14, z + 0.050, 0.012, 2, 1); }
    // the light behind its rim is what one sees of it from behind
    glow(k, SEAM, 1.9); for (let i = 0; i < n; i++) { const p = (a, w, d) => CW(s, a, -0.28, w, d), a = A[i], b = i + 1 < n ? A[i + 1] : 360; face(k.mb, [p(a, 1.0, 0.004), p(b, 1.0, 0.004), p(b, 0.945, 0.060), p(a, 0.945, 0.060)], [0, 1, 2, 3].map(() => [0, 0.3, 1]), null, 0); }
  }

  // ---- a second engine on each shoulder, between the back and the fin
  const BX = 0.70, BY = 0.71, BO = tubeOf(BX, BY, track([[-0.74, 0.235, 0.205, 3.8], [-0.36, 0.282, 0.252, 3.4], [0.90, 0.300, 0.280, 2.7], [1.90, 0.284, 0.270, 2.3], [2.36, 0.250, 0.250, 2.0]]), 0.17, -0.74, -0.2);
  function boost(k, s) {
    const f = k.lod === 0 ? 2 : 1, A = lines([0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360], f).slice(0, -1), n = A.length, Z = lines([-0.74, -0.52, -0.30, 0.55, 1.35, 1.90, 2.12, 2.36], f), J = (v) => v * f;
    skin(k, Z.map((z) => A.map((a) => BO(s, a, z))), { heart: [s * BX, BY, 0.8], seams: k.lod > 1 ? [] : [['z', J(2), 0, n], ['z', J(4), 0, n]], paint: (i, j) => (j < J(1) ? [GILT, 1] : j < J(2) ? [IVORY, 1] : j >= J(5) ? j < J(6) ? [GILT, 0.95] : ['iron', 0.9] : j >= J(4) ? [IVORY, 0.97] : ['hull', 1]), sky: (p) => 1 - 0.4 * step(BY, BY - 0.25, p[1]) });
    const ring = (w, dz) => A.map((a) => BO(s, a, -0.74, w, dz)); skin(k, [ring(1, 0), ring(0.90, -0.035), ring(0.80, 0.0)], { heart: [s * BX, BY, 0], ends: false, paint: () => [GILT, 1.05] });
    const deep = A.map((a) => BO(s, a, -0.20, 0.55)); skin(k, [ring(0.80, 0.0), deep], { inside: true, sky: () => 0.4, paint: () => ['dark', 0.8] }); glow(k, ICE, 1.1); lidIn(k, deep, [0, 0, -1]);
    if (k.lod < 2) { const top = (u, v) => BO(s, u, v); for (let i = 0; i < 4; i++) { const z = -0.10 + i * 0.14; k.mat('dark', 0.4); patch(k, top, UP, -24, z - 0.015, 24, z + 0.075, 0.005, 2, 1, false, 0.6); glow(k, ICE, 1.0); patch(k, top, UP, -20, z, 20, z + 0.045, 0.010, 2, 1); } }
    nozzle(k, s, 7, { x: BX, y: BY, z: 2.36, q: 0.5, name: 'nozzle2' });
  }
  function lidIn(k, ring, N) { const c = [0, 1, 2].map((i) => ring.reduce((a, p) => a + p[i], 0) / ring.length), n = ring.length; for (let i = 0; i < n; i++) face(k.mb, [c, c, ring[(i + 1) % n], ring[i]], [N, N, N, N], null, 0.4); }

  // a line of light along the trailing edge, turned aft: from behind, where the pilot sees his ship most, the raised wings stand there as a golden V
  function rim(k, S, q0, q1, h) { glow(k, SEAM, 2.1); const n = k.lod === 0 ? 4 : 2; for (let i = 0; i < n; i++) { const P = [q0 + (q1 - q0) * i / n, q0 + (q1 - q0) * (i + 1) / n].map((q) => { const p = S(q); return [add(add(p.b, p.up, -h), [0, 0, 1], 0.006), add(add(p.b, p.up, h), [0, 0, 1], 0.006), p.up]; }), N = [0, 0, 1]; face(k.mb, [P[0][0], P[1][0], P[1][1], P[0][1]], [N, N, N, N], null, 0); face(k.mb, [P[0][1], P[1][1], add(add(P[1][1], [0, 0, 1], -0.05), P[1][2], 0.012), add(add(P[0][1], [0, 0, 1], -0.05), P[0][2], 0.012)], [0, 1, 2, 3].map(() => P[0][2]), null, 0); } }
  // ---- a second pair of wings, raised, each with a gun of its own at the tip
  const TILT = 23.5 * RAD, S2 = (s) => (q) => ({ a: [s * (1.30 + 2.62 * q), 0.42 + 1.14 * q, -1.02 + 1.30 * q], b: [s * (1.30 + 2.62 * q), 0.42 + 1.14 * q, 1.10 + 0.24 * q], t: 0.105 - 0.055 * q, up: [-s * Math.sin(TILT), Math.cos(TILT), 0] });
  function wing(k, s) {
    const S = S2(s), Q = [0, 0.16, 0.56, 0.60, 0.70, 0.74, 1], top = (u, v) => on(S, v, u, 1), up = S(0).up;
    blade(k, S, Q, { seams: k.lod > 1 ? [] : [['z', 1, 0, 8], ['i', 3, 1, 2]], sky: (p) => 1 - 0.4 * (1 - step(1.5, 2.0, Math.abs(p[0]))), paint: (i, j) => (j === 3 ? [GILT, 1] : j === 2 || j === 4 ? [IVORY, 1] : i > 2 && i < 6 ? [IVORY, 1] : i > 5 ? ['hull2', 1.1] : ['hull', 1]) });
    tail(k, S, 0.02, 0.555, 'hull2', 1); tail(k, S, 0.56, 0.735, IVORY, 1, 'hull2', 0); tail(k, S, 0.74, 0.94, 'hull2', 1);
    glow(k, SEAM, 1.9); patch(k, top, up, 0.655, 0.10, 0.700, 0.545, 0.010, 1, 2); if (k.lod < 2) patch(k, top, up, 0.655, 0.75, 0.700, 0.90, 0.010, 1, 1); rim(k, S, 0.05, 0.93, 0.017);
    k.mb.push().translate(s * 1.30, 0.42, -0.95).rotateZ(s * TILT); k.mat(IVORY, 0.95); k.slab(s < 0 ? -0.16 : -0.10, -0.12, 0.0, s < 0 ? 0.10 : 0.16, 0.13, 1.9, 0.05, IVORY, 0.9); k.mb.pop();      // its root
  }
  function gun(k, s) {
    const mb = k.mb, box = (z, w, h) => { const c = 0.42; return [[-w, h * c], [-w * c, h], [w * c, h], [w, h * c], [w, -h * c], [w * c, -h], [-w * c, -h], [-w, -h * c]].map(([a, b]) => [a, b, z]); }; mb.push().translate(s * 3.96, 1.575, 0).rotateZ(s * TILT);
    const R = [box(-0.60, 0.090, 0.085), box(-0.42, 0.150, 0.135), box(0.10, 0.165, 0.150), box(0.36, 0.165, 0.150), box(1.02, 0.150, 0.135), box(1.42, 0.060, 0.055)]; skin(k, R, { heart: [0, 0, 0.3], paint: (i, j) => (j === 2 ? [GILT, 1] : j < 2 ? [IVORY, 1] : ['hull', 1]), seams: k.lod > 1 ? [] : [['z', 2, 0, 8]] }); lid(k, R[0], [0, 0, -1], 'iron', 0.8); lid(k, R[5], [0, 0, 1], 'dark', 0.8);
    for (const q of [-1, 1]) { const x = q * 0.066; k.tube([x, 0, -0.55], [x, 0, -1.92], 0.060, 0.046, k.lod > 1 ? 5 : 8, 'steel'); for (let i = 0; i < 5; i++) k.tube([x, 0, -0.74 - i * 0.16], [x, 0, -0.82 - i * 0.16], 0.086, 0.086, 6, i % 2 ? GILT : 'iron', k.lod === 0); glow(k, SEAM, 2.0); k.on([x, 0, -1.922], '-z', () => k.lathe([[0.036, 0], [0, 0.012]], { seg: 8 })); }
    k.tube([0, 0, -1.72], [0, 0, -1.84], 0.155, 0.140, 10, 'iron'); glow(k, SEAM, 1.7); if (k.lod < 2) for (let i = 0; i < 5; i++) k.slab(-0.05, 0.145 - 0.001 * i, 0.44 + i * 0.10, 0.05, 0.157, 0.50 + i * 0.10, 0, null); mb.pop();
  }

  // ---- foreplanes beside the nose
  const S3 = (s) => (q) => ({ a: [s * (0.40 + 1.42 * q), 0.27 + 0.36 * q, -3.62 + 0.78 * q], b: [s * (0.40 + 1.42 * q), 0.27 + 0.36 * q, -2.62 + 0.16 * q], t: 0.052 - 0.028 * q, up: [-s * 0.246, 0.969, 0] });
  function canard(k, s) { const S = S3(s); blade(k, S, [0, 0.74, 0.86, 1], { paint: (i, j) => (j === 1 ? [GILT, 1] : i > 2 && i < 6 ? [IVORY, 1] : ['hull', 1]) }); tail(k, S, 0.01, 0.99, 'hull', 0.95); const p = S(1), c = [0.02, 0.13, 0.5, 0.98].map((v) => on(S, 1, v, 1)).concat([0.98, 0.5, 0.13].map((v) => on(S, 1, v, -0.9))); lid(k, c, [s, 0.2, 0], 'hull', 0.9); return p; }

  // ---- armour: on the wings, on the nose, on the tips of the fins
  function armour(k, s) { const f = side(s, T.onWing(1)); plate(k, f, UP, [[1.93, -0.50], [3.04, -0.10], [3.04, 0.78], [1.93, 0.66]], 0.075, IVORY, 1, 2, 2); plate(k, f, UP, [[3.20, -0.02], [4.22, 0.30], [4.22, 0.44], [3.20, 0.36]], 0.060, IVORY, 0.97, 2, 1); }
  function nose(k, s) { const f = side(s, (a, z) => body(a, z)); plate(k, f, [s * 0.6, 0.8, 0], [[30, -4.38], [82, -4.38], [84, -2.94], [26, -3.12]], 0.055, IVORY, 1, 3, 3); plate(k, f, [s * 0.6, -0.6, 0], [[96, -4.30], [138, -4.30], [132, -2.90], [97, -2.90]], 0.045, 'hull2', 1.1, 2, 2); }
  const S4 = (s) => (q) => ({ a: [s * (1.715 + 0.27 * q), 1.69 + 0.78 * q, 1.52 + 0.60 * q], b: [s * (1.715 + 0.27 * q), 1.69 + 0.78 * q, 2.40 + 0.12 * q], t: 0.050 - 0.030 * q, up: unit([1.24 * s, -0.46, 0]) });
  function crown(k, s) {
    const S = S4(s), out = S(0).up; blade(k, S, [0, 0.30, 1], { paint: (i, j) => (j ? [IVORY, 1] : [GILT, 1]) }); tail(k, S, 0, 1, IVORY, 0.95); lid(k, [0.02, 0.13, 0.5, 0.98].map((v) => on(S, 1, v, 1)).concat([0.98, 0.5, 0.13].map((v) => on(S, 1, v, -0.9))), UP, GILT, 1);
    rim(k, S, 0.10, 0.95, 0.013); glow(k, SEAM, 1.9); for (const d of [-1, 1]) patch(k, (u, v) => on(S, v, u, d < 0 ? -0.9 : 1), [out[0] * d, out[1] * d, 0], 0.60, 0.34, 0.68, 0.92, 0.008, 1, 1);
  }

  // which value each piece stands for (perf), where it comes from when the ship is put together, and when it is in its place
  const PIECES = {
    cowl: { fn: cowl, needs: 'engine', from: [0.5, 0, -5.5], at: 0.10 }, boost: { fn: boost, needs: 'engine', from: [0.4, 2.6, 2.4], at: 0.24 }, wing: { fn: wing, needs: 'control', from: [0, 0, 0], turn: 1.25, at: 0.42 }, gun: { fn: gun, needs: 'laser', from: [1.2, 0.4, -5.0], at: 0.72 },
    canard: { fn: canard, needs: 'control', from: [-0.9, 0, 0.5], at: 0.52 }, armour: { fn: armour, needs: 'shields', from: [2.2, 2.4, 0], at: 0.36 }, nose: { fn: nose, needs: 'shields', from: [2.4, 0.6, -1.4], at: 0.62 }, crown: { fn: crown, needs: 'control', from: [0.6, 2.4, 1.2], at: 0.84 },
  };
  function* parts(list) { const k = M.paint(true), L = k.mb.pieces = []; k.mb.miss = 0;      // (LOW: the smallest things on its pieces are left out)
    for (const n in PIECES) for (const s of [-1, 1]) { const from = k.mb.indices.length; PIECES[n].fn(k, s); L.push({ name: n, side: s, from, to: k.mb.indices.length }); yield; } return k.mb; }
  function build() { const G = parts(); let r = G.next(); while (!r.done) r = G.next(); return r.value; }

  // ================ the page's side. Read only: app.ship, app.bonus and the mission say who flies it. When a crystal gives it, its pieces stand round the ship as light, draw in
  // for half a second and close on the hull one after the other; when its time is over they break away and stay behind. A lent ship wears its pieces from the first picture
  const G = SF.shipMega = { build, job: parts, PIECES, gilt: false, light: 0, left: 0, has: (n) => !!G.gilt && G.on.has(n), on: new Set(), due }, ALL = Object.keys(PIECES), NONE = [], CHARGE = 0.55, SLAM = 0.20, WARN = 6;
  // which pieces the ship of now has. All of them while the megaship of the crystals flies; a lent ship those whose value is beyond what a crystal can give (a gun needs its wing)
  function due(app) {
    const sh = app.ship, P = sh && sh.perf, b = app.bonus; if (!P || !P.weapons || app.watching) return NONE; if (sh.normalPerf && b && b.megaShip > 0) return ALL; if (!SF.hangar || !SF.hangar.lent || !SF.hangar.lent(app.game)) return NONE;
    const guns = P.weapons[0] > 5, steers = P.control > 7, L = ALL.filter((n) => (n === 'gun' ? guns : n === 'wing' ? guns || steers : PIECES[n].needs === 'shields' ? P.shields > 5 : P[PIECES[n].needs] > 7)); return L.length ? L : NONE;
  }
  const heard = (id, o) => { const A = SF.app && SF.app.audio, F = SF.app && SF.app.front; if (A && A.play && !(F && F.isOpen)) A.play(id, o); }, calm = () => !!(SF.uiOptions && SF.uiOptions.calmFx), rnd = (k) => (Math.random() - 0.5) * 2 * k, clamp = (x) => Math.max(0, Math.min(1, x));

  class Rig {
    constructor(app, sm) {
      this.sm = sm; this.group = new THREE.Group(); this.group.name = 'ship:mega'; sm.add(this.group); this.loose = new THREE.Group(); this.loose.name = 'ship:mega:loose'; app.scene.add(this.loose); this.mat = SF.shipSkin.material(SF.gfx.modelMaterial({ emissive: [1.15, 1.05, 0.95] }), true);
      const mesh = (name, pick) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), this.mat), v = this.mat.uniforms.uShipPick; m.name = 'mega:' + name; m.frustumCulled = false; m.visible = false; SF.gfx.castShadow(m); this.group.add(m); m.onBeforeRender = (r, s, c, g, mat) => { if (mat !== this.mat) return; v.value.set(pick.holo > 0 || pick.y > 0.01 ? 5 : 0, pick.y, pick.holo, 1); mat.uniformsNeedUpdate = true; }; return m; };
      this.still = { holo: 0, y: 0 }; this.whole = mesh('whole', this.still); this.pieces = []; for (const name in PIECES) for (const side of [-1, 1]) { const q = { name, side, P: PIECES[name], holo: 0, y: 0, u: 0, c: new THREE.Vector3(), p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), age: -1 }; q.mesh = mesh(name + (side < 0 ? 'L' : 'R'), q); this.pieces.push(q); }
      this.lod = -1; this._q = new THREE.Quaternion(); this._a = new THREE.Vector3(); this._m = new THREE.Matrix4(); if (app._inside) this.group.traverse((o) => { o.layers.disable(0); o.layers.disable(1); o.layers.enable(2); });
    }
    // its geometry at the level of now: beside the game, or at once. -> true when it is there
    ready(now) {
      const lod = [2, 1, 0][SF.gfx.quality.models || 0], W = SF.workshop, job = 'ship:mega:' + lod; if (this.lod === lod) return true; const s = this.sm.userData.scale;
      if (!W.has(job)) W.add(job, (function* () { const J = SF.atLevel(lod, () => parts()); let r = J.next(); while (!r.done) { yield; r = J.next(); } const g = yield* r.value.geometry(s); return { g: g.opaque, L: r.value.pieces }; })(), ({ g, L }) => this.take(g, L, lod), true); if (now) W.finish((k) => k === job); else W.run(1.5); return this.lod === lod;
    }
    take(g, L, lod) {
      const I = g.index.array, P = g.getAttribute('position'); this.whole.geometry.dispose(); this.whole.geometry = g; this.lod = lod;
      L.forEach((d, i) => { const q = this.pieces[i], n = new THREE.BufferGeometry(); for (const k in g.attributes) n.setAttribute(k, g.attributes[k]); n.setIndex(new THREE.BufferAttribute(I.slice(d.from, d.to), 1)); q.mesh.geometry.setIndex(null); q.mesh.geometry = n; q.c.set(0, 0, 0); let c = 0; for (let t = d.from; t < d.to; t += 5) { const v = I[t]; q.c.x += P.getX(v); q.c.y += P.getY(v); q.c.z += P.getZ(v); c++; } q.c.multiplyScalar(1 / Math.max(1, c)); });
    }
    // t: seconds since the award (null: it is simply there). dt: of this picture
    set(app, on, t, dt) {
      const s = this.sm.userData.scale, still = t === null || t > CHARGE + 1.5; let shown = 0; this.still.y = 0; this.whole.visible = still && on.size === ALL.length; if (still) for (const q of this.pieces) if (q.age < 0) { q.holo = 0; q.y = 0; q.u = 1; q.mesh.position.set(0, 0, 0); q.mesh.quaternion.identity(); q.mesh.scale.setScalar(1); q.mesh.visible = !this.whole.visible && on.has(q.name); if (q.mesh.visible) shown++; }
      if (still) { this.group.visible = this.whole.visible || shown > 0; return; } this.group.visible = true;
      for (const q of this.pieces) {
        if (q.age >= 0) continue; if (!on.has(q.name)) { q.mesh.visible = false; continue; } const end = CHARGE + q.P.at + SLAM, near = clamp(t / CHARGE), w = clamp((t - end + SLAM) / SLAM), u = w * w * (1.6 - 0.6 * w), far = 1.30 - 0.30 * near * (2 - near), m = q.mesh, from = q.P.from; q.mesh.visible = t > 0;
        if (q.u < 1 && w >= 1) { q.y = 2.4; this.lock(app, q); } q.u = w; q.holo = w >= 1 ? 0 : 1; q.y = w >= 1 ? q.y * Math.exp(-dt / 0.13) : 0.25 + 0.5 * near; m.scale.setScalar(Math.max(0.001, clamp(t / 0.22)));
        m.position.set(q.side * from[0], from[1], from[2]).multiplyScalar(s * far * (1 - u)); m.quaternion.identity(); if (q.P.turn) { this.folded(q, q.side * q.P.turn * (1 - u) * far, s); }
      }
    }
    // a wing opens about its root
    folded(q, a, s) { const p = this._a.set(q.side * 1.30 * s, 0.42 * s, 0), m = q.mesh; m.quaternion.setFromAxisAngle(this._z || (this._z = new THREE.Vector3(0, 0, 1)), a); m.position.add(p).sub(p.clone().applyQuaternion(m.quaternion)); }
    lock(app, q) { const p = this._a.copy(q.c); this.sm.localToWorld(p); if (this.sm.visible && !app._inside && app.fx) { app.fx.sparks(p.x, p.y, p.z, calm() ? 3 : 7, 9, 0.05, [6, 3.6, 1.4], 0.35, 0.3); app.fx.glow(p.x, p.y, p.z, 5, 1.0, 0.74, 0.36, 0.8); } if (app.chase && !calm()) app.chase.shake(0.05); }
    // they break away: each is left behind, tumbling, its light goes out
    release(app, on) {
      const sm = this.sm, P = app.proxy || {}, V = [-(P.xv | 0), P.zv | 0, P.yv | 0].map((v) => v / 16777216 * SF.CELL * 25), k = sm.scale.x || 1; sm.updateMatrixWorld(true);
      for (const q of this.pieces) {
        if (!on.has(q.name) || q.u < 1 || q.age >= 0) { q.mesh.visible = false; continue; } const m = q.mesh; q.p.copy(q.c); sm.localToWorld(q.p); q.q.copy(sm.quaternion); const out = this._a.copy(q.c); out.y += 0.4; out.normalize().applyQuaternion(sm.quaternion); const f = 0.80 + 0.10 * Math.random();
        q.v.set(V[0] * f + out.x * 9 + rnd(3), V[1] * f + out.y * 8 + 4 + rnd(2), V[2] * f + out.z * 5 + rnd(3)); q.w.set(rnd(7), rnd(5), rnd(9)); q.age = 0; q.holo = 0; q.y = 1.5; this.loose.add(m); for (const l of [0, 1]) m.layers.enable(l); m.visible = true; m.scale.setScalar(k); if (app.fx) app.fx.sparks(q.p.x, q.p.y, q.p.z, 6, 14, 0.05, [5, 3, 1.2], 0.5, 0.4);
      }
      this.fly(app, 0); this.group.visible = false;
    }
    home(q) { if (q.age < 0) return; q.age = -1; q.u = 0; q.mesh.visible = false; this.group.add(q.mesh); q.mesh.layers.mask = this.whole.layers.mask; }
    fly(app, dt) {
      const span = 256 * SF.CELL, space = !!(app.world && app.world.space); for (const q of this.pieces) {
        if (q.age < 0) continue; q.age += dt; const m = q.mesh, k = this.sm.scale.x || 1; if (q.age > 2.2 || app.attract) { this.home(q); continue; } if (dt > 0) { if (!space) q.v.y -= 26 * dt; q.v.multiplyScalar(Math.exp(-dt * 0.55)); q.p.addScaledVector(q.v, dt); const l = q.w.length(); q.q.premultiply(this._q.setFromAxisAngle(this._a.copy(q.w).multiplyScalar(1 / l), l * dt)).normalize(); q.y *= Math.exp(-dt / 0.25); }
        const x = q.p.x + Math.round((SF.sx(app.refX) - q.p.x) / span) * span, z = q.p.z + Math.round((SF.sz(app.refY) - q.p.z) / span) * span, size = k * clamp((2.2 - q.age) / 0.5); m.scale.setScalar(Math.max(0.001, size)); m.quaternion.copy(q.q); m.position.copy(q.c).multiplyScalar(-size).applyQuaternion(q.q); m.position.x += x; m.position.y += q.p.y; m.position.z += z;
        if (dt > 0 && app.fx && app.fx.trail) app.fx.trail(q, x, q.p.y, z, { w0: 0.06, w1: 0.30, life: 0.7, c: [0.9, 0.62, 0.30], a: 0.28 * clamp(1 - q.age / 1.4), hot: 0.9, cool: 0.25, step: 1.2 });
      }
    }
    get flying() { for (const q of this.pieces) if (q.age >= 0) return true; return false; }
  }

  // a warm light at the edge of the picture: who sits in the cockpit does not see his ship change
  function edge(a) { if (!root.document || !document.body || (!edge.el && !(a > 0))) return; const v = Math.round(a * 50) / 50; if (edge.was === v) return; edge.was = v; if (!edge.el) { const e = edge.el = document.createElement('div'); e.id = 'sf-mega'; e.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:3;background:radial-gradient(ellipse at center, rgba(255,205,120,0) 42%, rgba(255,190,90,0.55) 100%)'; document.body.appendChild(e); } edge.el.style.display = v ? '' : 'none'; edge.el.style.opacity = v; }
  const root = typeof window !== 'undefined' ? window : globalThis; let rig = null, key = '', t = null, fresh = true, flash = 0, beep = 0, dark = 1;
  // whoever flies with him says a word about it, two seconds later (sf_orders.js: silent with the switches of ORIGINAL 1995)
  const WORDS = ['WHAT A SHIP. LEAD THE WAY.', 'NOW THEY WILL RUN.', 'WE STAY BEHIND YOU.', 'GO. WE COVER YOU.'], word = () => { const O = SF.orders, W = O && O.wing; if (W && W.length && O.tell) O.tell(W[Math.floor(Math.random() * W.length)].name, WORDS[Math.floor(Math.random() * WORDS.length)], 'join', 50); };
  const wear = (L) => { G.on.clear(); for (const n of L) G.on.add(n); }, U = SF.shipSkin && SF.shipSkin.U, pa = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
  SF.addPart({
    id: 'megaship',
    map() { fresh = true; if (rig) for (const q of rig.pieces) rig.home(q); }, 
    // a flight begins: what a lent ship wears is there in the first picture
    start(app) { fresh = true; if (rig) for (const q of rig.pieces) rig.home(q); const L = due(app); wear(L); key = L.join(); t = null; flash = 0; G.gilt = L.length > 0; G.light = G.gilt ? 1 : 0; if (G.gilt && SF.shipView.ahead && SF.gfx.quality && SF.kit) SF.shipView.ahead(app.ship.perf, true, true); },
    // how long it still flies (seconds): every 32nd frame takes one of forty
    tick(app) { const b = app.bonus; G.left = b && b.megaShip > 0 && app.ship && app.ship.normalPerf ? ((b.megaShip - 1) * 32 + 32 - (b.clock2 & 31)) / 25 : 0; if (G.left > 0 && G.left < WARN && G.gilt && Math.ceil(G.left) !== beep) { beep = Math.ceil(G.left); heard('mega.low', { rate: 1 - (WARN - beep) * 0.035 }); } else if (!(G.left > 0)) beep = 0; },
    frame(app, camera, dt) {
      const sm = app.shipMesh; if (!sm || !app.ship || !SF.gfx.quality || !SF.kit || !SF.shipSkin) return; const V = SF.shipView, shop = !!(SF.garage && SF.garage.perf), L = due(app), now = L.join(), begin = fresh; fresh = false; if (!now && !key && !G.gilt && !(G.light > 0) && !flash && !(rig && rig.flying)) { if (rig && rig.group.visible) rig.group.visible = false; return; }
      if (now && !rig) rig = new Rig(app, sm);
      if (now !== key || (begin && now)) {
        if (!now) { if (!begin && G.gilt) { rig.release(app, G.on); heard('mega.off'); flash = 0.5; if (app.chase && !calm()) app.chase.shake(0.25); } G.gilt = false; t = null; if (begin) G.light = 0; }
        else if (begin || key) { wear(L); G.gilt = true; G.light = 1; t = null; rig.ready(true); }      // (a lent ship; the megaship carried over to another map)
        else { wear(L); t = 0; heard('mega.on'); word(); for (const q of rig.pieces) { rig.home(q); q.u = 0; } }
        key = now;
      }
      if (rig && rig.flying) rig.fly(app, dt);
      if (key && t !== null) {
        const there = V.ahead(app.ship.perf, true) & rig.ready(false); t += dt; if (!G.gilt && t >= CHARGE) { if (!there) t = CHARGE - 1e-3; else { G.gilt = true; flash = 1; if (app.chase && !calm()) app.chase.shake(0.3); } } if (t > CHARGE + 1.6) t = null;
      } else if (key && !rig.ready(true)) return;
      if (key && !shop) rig.set(app, G.on, G.gilt || t !== null ? t : null, dt); else if (rig && (shop || !key)) rig.group.visible = false;
      G.light = G.gilt ? Math.min(1, G.light + dt * 6) : Math.max(0, G.light - dt * 2.5); flash = Math.max(0, flash - dt / 0.55);
      // the light in the seams breathes; in the last seconds it goes out again and again
      const a = app.time || 0, low = G.left > 0 && G.left < WARN && t === null, want = low && !calm() ? (Math.sin(a * (9 + 9 * (1 - G.left / WARN))) > 0.1 - 0.5 * (G.left / WARN) ? 1 : 0.12) : low ? 0.45 : 1; dark += (want - dark) * (1 - Math.exp(-dt / 0.03));
      if (rig) { const e = rig.mat.uniforms.uEmissiveTint, k = dark * (1 + 0.10 * Math.sin(a * 2.4)); if (e) e.value.set(1.15 * k, 1.05 * k, 0.95 * k); }
      const lit = calm() ? 0.35 : 1, rise = key && !G.gilt && t !== null ? 0.8 * clamp(t / CHARGE) ** 2 : 0, y = (rise + 2.0 * flash * flash) * lit; if (!shop && U) { if (y > 0.004) { U.uShipPick.value.set(5, y, 0, 1); G.lit = true; } else if (G.lit) { U.uShipPick.value.set(0, 0, 0, 0); G.lit = false; } }
      if (y > 0.01 && sm.visible && !app._inside && app.fx) { sm.localToWorld(pa.set(0, 0.4, 0)); app.fx.glow(pa.x, pa.y, pa.z, 11, 1.0, 0.76, 0.40, 0.9 * y); if (SF.gfx.lights && SF.gfx.lights.put) SF.gfx.lights.put(pa.x, pa.y + 1, pa.z, 16, 1.0, 0.74, 0.40, 2.4 * y); }
      edge((app._inside ? 0.85 : 0.35) * (0.5 * rise + flash * flash) * lit);
    },
  });
})(window.SF = window.SF || {});
