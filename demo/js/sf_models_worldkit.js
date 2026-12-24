// sf_models_worldkit.js — what the models of the four other worlds share (sf_models_ice.js, sf_models_chem.js, sf_models_warrior.js, sf_models_death.js), on top of the kit of all
// models (sf_kit.js) and the house pieces of Earth (SF.earthKit). A world is known by its own shapes and colours; what stands here has neither. All of it is invented.
//
//   dress(D, seed, age)             a kit in the colours D whose flat pieces keep clear of their walls (layers, below)                    paint(k, m, shade)   a material by name, or a function of the kit (snow, rust, moss)
//   ext(k, P, z0, z1, o)            an outline P pulled along z. P: [[x, y, material, shade], ...] counter-clockwise seen from +z, every point names the side that begins there (none: open)
//                                   o.cap: material of both ends, o.front (+z), o.back (-z)
//   pod(k, x0, y0, x1, y1, z0, z1, c, M, o)   a long module along z with cut edges c, its ends drawn in by o.e. M: { under, low, side, up, top, end, cap }
//   main(k, a, b, r, m)             a fat pipe with closed ends               bend(k, P, r, m)     the same through points, with round corners      flange(k, p, d, r, m)
//   gun(k, a, b, r, m, mm)          a barrel in few faces, with its muzzle    lattice(k, y0, w0, y1, w1, n, m)   a square mast of bars
//   drop(k, a, b, n, L, m, seed)    n thin points that hang from the line a b: icicles, drips
//   snow(k, x0, z0, x1, z1, y, h, o)   snow on a roof: thick in the middle, over the edge at the sides (o.c: how far down)      drift(k, X, Z, h, seed)   snow blown against a foot
//   eye, glow, flame, smoke         the red lens of a gun, a colour that shines, fire, a plume with a tint
//   spin, scanner                   what turns round the middle axis; a radar bar
//   ruins(set, prefix, D)           the rubble of a world in its own colours (D as for a dress, D.stone: the heap): new keys prefix + RUBBLE..., entered in SF.SET_MODEL
//   enter(V, key, L)                several models for one kind: L [[builder, ...arguments], ...], keys KEY, KEY_2, ...
(function (SF) {
  'use strict';
  const E = SF.earthKit, { own, strut } = E, TAU = Math.PI * 2;
  // What lies flat on a wall has to keep clear of it and of what lies under it: the picture's depth is coarse far away (0.08 m at 40 cells, 0.8 at 130) and would let it flicker. So a flat
  // piece within half a metre of its wall is lifted into one of three layers, thicker from level to level: up to 0.1 the lowest (frames, dark grounds), up to 0.22 the middle one (glass, light)
  const LAYER = [0, 0.115, 0.45, 1.1];
  function layers(k) {
    if (!k.lod) return k; const C = LAYER[k.lod], S = k.lod > 2 ? [1, 1, 1.2] : k.lod > 1 ? [1, 1.7, 1.7] : [1, 2, 3], q = k._q, u = k._uv, up = (z, r) => Math.max(z, C * r), flat = (a, b, c, d) => a[2] > 0.02 && a[2] < C && b[2] === a[2] && c[2] === a[2] && d[2] === a[2], to = (p, z) => [p[0], p[1], z];
    k._q = function (a, b, c, d, ou, ov) { if (!flat(a, b, c, d)) return q.call(this, a, b, c, d, ou, ov); const z = up(a[2], S[a[2] <= 0.1 ? 0 : a[2] <= 0.22 ? 1 : 2]); return q.call(this, to(a, z), to(b, z), to(c, z), to(d, z), ou, ov); };
    k._uv = function (a, b, c, d, ...r) { if (!(a[2] > 0.02 && a[2] <= C * 1.45 && b[2] === a[2] && c[2] === a[2] && d[2] === a[2])) return u.call(this, a, b, c, d, ...r); const z = C * S[1]; return u.call(this, to(a, z), to(b, z), to(c, z), to(d, z), ...r); }; return k;
  }
  const dress = (D, seed, age) => layers(E.kit(seed, age === undefined ? 0.6 : age, Object.assign({ base: 'city' }, D)));
  const paint = (k, m, s) => (typeof m === 'function' ? m(k, s) : k.mat(m, s));
  const SNOW = (k, s) => own(k, [0.80, 0.845, 0.90].map((v) => v * (s || 1)), 0.93, 0), ICE = (k, s) => own(k, [0.50, 0.73, 0.88].map((v) => v * (s || 1)), 0.12, 0);

  function cap(k, P, z, up, m, s) {
    const Q = P.map((p) => [p[0], p[1], z]); paint(k, m, s); if (!up) Q.reverse();
    for (let i = 1; i + 1 < Q.length; i += 2) if (i + 2 < Q.length) k._q(Q[0], Q[i], Q[i + 1], Q[i + 2]); else k.mb.addTriangle(Q[0], Q[i], Q[i + 1]); return k;
  }
  function ext(k, P, z0, z1, o) {
    o = o || {}; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if (!a[2]) continue; paint(k, a[2], a[3]); k._q([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]); }
    if (o.front || o.cap) cap(k, P, z1, true, o.front || o.cap, o.shade); if (o.back || o.cap) cap(k, P, z0, false, o.back || o.cap, o.shade); return k;
  }
  function pod(k, x0, y0, x1, y1, z0, z1, c, M, o) {
    o = o || {}; const far = k.lod > 2, e = o.e === undefined ? c * 0.8 : o.e, s = o.s || 0.76, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, side = M.side || 'hull', up = M.up || side, top = M.top || up, low = M.low || side;
    const P = far ? [[x0, y0, M.under || low], [x1, y0, side], [x1, y1, top], [x0, y1, side]] : [[x0 + c, y0, M.under || low], [x1 - c, y0, low], [x1, y0 + c, side], [x1, y1 - c, up], [x1 - c, y1, top], [x0 + c, y1, up], [x0, y1 - c, side], [x0, y0 + c, low]], end = M.cap || M.end || side;
    if (k.lod > 1 || !e) return ext(k, P, z0, z1, { cap: end });
    const R = (z, q) => P.map(([x, y]) => [cx + (x - cx) * q, cy + (y - cy) * q, z]), L = [R(z0, s), R(z0 + e, 1), R(z1 - e, 1), R(z1, s)];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) { const q = (i + 1) % 8; paint(k, j === 1 ? P[i][2] : i > 2 && i < 6 && P[i][2] === SNOW ? SNOW : M.end || P[i][2]); k._q(L[j][i], L[j][q], L[j + 1][q], L[j + 1][i]); }
    cap(k, L[3], z1, true, end); return cap(k, L[0], z0, false, end);
  }
  const seg = (k, r) => (k.lod === 0 ? 24 : k.lod === 1 ? (r > 2 ? 9 : 6) : k.lod === 2 ? 6 : 4);
  const main = (k, a, b, r, m, sh) => k._along(a, b, (L) => { paint(k, m, sh); k.lathe([[0, 0], [r, 0], [r, L], [0, L]], { seg: seg(k, r) }); });
  const bend = (k, P, r, m) => { paint(k, m); return k._sweep(P, r, seg(k, r), k.lod > 2 ? 0 : r * 1.3); };
  function flange(k, p, d, r, m) { if (k.lod > 1) return k; const w = r * 0.13; return k._along(p.map((v, i) => v - d[i] * w), p.map((v, i) => v + d[i] * w), (L) => { paint(k, m || 'hull2'); k.lathe([[r, 0], [r * 1.22, 0], [r * 1.22, L], [r, L]], { seg: seg(k, r) }); }); }
  const gun = (k, a, b, r, m, mm) => k._along(a, b, (L) => { if (k.lod > 1) { k.box(-r * 1.2, -r * 1.2, 0, r * 1.2, r * 1.2, L, m || 'iron', '+x-x+y-y+z'); return; } const n = k.lod ? 6 : 16; k.lathe([[r * 1.5, 0], [r * 1.5, L * 0.40], [r, L * 0.43], [r, L * 0.84]], { seg: n }, m || 'iron'); k.lathe([[r, L * 0.83], [r * 1.6, L * 0.85], [r * 1.6, L], [r * 0.7, L], [r * 0.6, L * 0.92]], { seg: n }, mm || 'dark'); });
  // a mast of four legs, n fields high, half width w0 at the foot and w1 at the top; one bar across each field, turning, is enough for the eye. cx, cz: where its axis stands
  function lattice(k, y0, w0, y1, w1, n, m, o) {
    o = o || {}; const far = k.lod > 2, near = k.lod < 2, at = (t) => w0 + (w1 - w0) * t, Y = (t) => y0 + (y1 - y0) * t, cx = o.cx || 0, cz = o.cz || 0, leg = o.leg || 0.5, C = [[-1, 1], [1, 1], [1, -1], [-1, -1]], M = (i) => (Array.isArray(m) ? m[i % m.length] : m); if (far) n = Math.min(n, 3);
    if (far) { for (let i = 0; i < n; i++) { const a = at(i / n), b = at((i + 1) / n); for (let s = 0; s < 4; s++) { const [p, q] = [C[s], C[(s + 1) % 4]]; paint(k, M(i)); strut(k, [cx + p[0] * a, Y(i / n), cz + p[1] * a], [cx + q[0] * b, Y((i + 1) / n), cz + q[1] * b], leg * 2.4, s % 2 ? [0, 0, 1] : [1, 0, 0]); } } return k; }
    for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, a = at(t0), b = at(t1); for (let s = 0; s < 4; s++) {
      const p = C[s], q = C[(s + 1) % 4], A = [cx + p[0] * a, Y(t0), cz + p[1] * a], B = [cx + p[0] * b, Y(t1), cz + p[1] * b], F = [cx + q[0] * b, Y(t1), cz + q[1] * b], G = [cx + q[0] * a, Y(t0), cz + q[1] * a], out = s % 2 ? [0, 0, 1] : [1, 0, 0]; paint(k, M(i)); strut(k, A, B, leg * 1.7, [1, 0, 0]); strut(k, A, B, leg * 1.7, [0, 0, 1]);
      strut(k, i % 2 ? G : A, i % 2 ? B : F, leg, out); if (near) strut(k, B, F, leg * 1.1, [0, 1, 0]); } } return k;
  }
  function drop(k, a, b, n, L, m, seed) {
    if (k.lod > 1) return k; const R = SF.ag.mulberry32((seed || 1) * 7919 + n), d = a.map((v, i) => b[i] - v), l = Math.hypot(...d) || 1, u = d.map((v) => v / l), s = [u[2], 0, -u[0]]; paint(k, m || ICE);
    for (let i = 0; i < n; i++) { const t = (i + 0.2 + 0.6 * R()) / n, h = L * (0.3 + 0.7 * R() * R()), w = 0.16 + h * 0.07, p = a.map((v, q) => v + d[q] * t), P = [0, 1, 2].map((q) => { const c = Math.cos(q * 2.094) * w, e = Math.sin(q * 2.094) * w; return [p[0] + u[0] * c + s[0] * e, p[1], p[2] + u[2] * c + s[2] * e]; }), z = [p[0], p[1] - h, p[2]]; for (let q = 0; q < 3; q++) k.mb.addTriangle(P[(q + 1) % 3], P[q], z); } return k;
  }
  function snow(k, x0, z0, x1, z1, y, h, o) {
    o = o || {}; const X = x1 - x0, Z = z1 - z0, turn = X > Z, w = (turn ? Z : X) / 2, l = (turn ? X : Z) / 2, c = o.c || 0, n = k.lod > 1 ? 1 : Math.max(2, Math.min(5, Math.round(l / 6))), R = SF.ag.mulberry32(Math.round(x0 * 7 + z0 * 13 + y * 5 + l * 3) >>> 0), g = o.g === undefined ? 0.35 : o.g; if (k.lod > 1 && h < 0.5 && !o.keep) return k;
    return k.at((x0 + x1) / 2, y, (z0 + z1) / 2, turn ? Math.PI / 2 : 0, () => {
      const S = []; for (let i = 0; i <= n; i++) { const q = i === 0 || i === n, f = q ? 0.45 : 0.75 + 0.45 * R(), t = Math.min(w * 0.45, h * 1.3), v = q ? 0.4 : 0, z = -l + 2 * l * i / n; S.push([[w + g, -c, z], [w - t * (0.8 + 0.5 * R()), h * f, z - v * Math.sign(z)], [-w + t * (0.8 + 0.5 * R()), h * (q ? f : 0.75 + 0.45 * R()), z - v * Math.sign(z)], [-w - g, -c, z]]); }
      SNOW(k); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) k._q(S[i][j], S[i][j + 1], S[i + 1][j + 1], S[i + 1][j]); k._q(...S[n]); k._q(...S[0].slice().reverse());
    });
  }
  function drift(k, X, Z, h, seed, o) {
    if (k.lod > 2) return k; const n = k.lod > 1 ? 8 : 14, R = SF.ag.mulberry32((seed || 1) * 6151 + 11), p = o && o.round ? 2 : 6, r = (a, b, c, s) => Math.pow(Math.pow(Math.abs(s) / a, p) + Math.pow(Math.abs(c) / b, p), -1 / p), P = [], cx = (o && o.x) || 0, cz = (o && o.z) || 0;
    for (let i = 0; i < n; i++) { const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a), q = r(X, Z, c, s), g = 1.2 + h * (k.lod > 1 ? 0.45 : 0.5 + 0.9 * R()), H = h * (0.25 + 0.75 * R()); P.push([[cx + s * (q + g), -1.4, cz + c * (q + g)], [cx + s * (q + g * 0.42), H * 0.42, cz + c * (q + g * 0.42)], [cx + s * (q - 0.5), H, cz + c * (q - 0.5)]]); }
    SNOW(k); for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; for (let j = k.lod > 1 ? 1 : 0; j < 2; j++) k._q(k.lod > 1 ? a[0] : a[j], k.lod > 1 ? b[0] : b[j], b[j + 1], a[j + 1]); } return k;
  }

  function ruins(set, pre, D) {
    const V = SF.MODEL_VARIANTS, M = SF.SET_MODEL[set], L = ['RUBBLE_S', 'RUBBLE_M', 'RUBBLE_L', 'RUBBLE'], C = Object.assign({ base: 'city' }, D);
    for (const q of L) { V[pre + q] = V[q].map((v) => { SF.MODELS[pre + v] = { parts: [{ build: 'C_RUBBLE', args: SF.MODELS[v].parts[0].args.concat([C]) }], wreck: true }; return pre + v; }); } M.forEach((m, i) => { if (L.includes(m)) M[i] = pre + m; });
  }
  const one = (build, ...args) => ({ parts: [{ build, args }] }), enter = (key, L) => { SF.MODEL_VARIANTS[key] = L.map(([b, ...args], i) => { const q = key + (i ? '_' + (i + 1) : ''); SF.MODELS[q] = one(b, ...args); return q; }); };

  // the eye of a gun: a red lens that breathes, on a face that looks to +z. glow: a colour that shines by itself, power as in SF.kit. flame: fire that burns off (a flare, a torch): two skins
  const eye = (k, x, y, z, r, c) => { const was = k.mb.lamp; k.mb.lamp = SF.lamp('breathe', 0); k.quad([x - r, y - r * 0.55, z], [x + r, y - r * 0.55, z], [x + r, y + r * 0.55, z], [x - r, y + r * 0.55, z], c || 'red'); k.mb.lamp = was; k._note([x, y, z + 2], c || 'red', 0.5, 12, SF.lamp('breathe', 0)); return k; };
  const glow = (c, p) => (k, s) => { k.mb.setMaterial(c[0], c[1], c[2], 1, p * (s || 1), 0.3, 0, 0); k.T = [5, 5]; return k; };
  function flame(k, x, y, z, s, o) {
    o = o || {}; const was = k.mb.lamp, n = k.lod > 2 ? 4 : k.lod ? (s > 1.4 ? 6 : 5) : 12, w = o.lean || 0; k.at(x, y, z, 0, () => { k.mb.lamp = SF.lamp('flame', Math.min(0.99, Math.max(0, Math.log2(s * 4) / 5))); k.mb.push(); if (w) k.mb.rotateZ(-w); k.on([0, 0, 0], '+y', () => { glow(o.out || [1.0, 0.40, 0.07], 2.4)(k); k.lathe([[s * 0.42, -s * 0.2], [s, s * 1.2], [s * 0.7, s * 2.9], [0, s * 5.6]], { seg: n, smooth: true }); if (k.lod === 0 || (k.lod === 1 && s > 1.05)) { glow(o.core || [1.0, 0.82, 0.40], 4)(k); k.lathe([[s * 0.44, -s * 0.1], [s * 0.60, s * 0.9], [0, s * 2.4]], { seg: n, smooth: true }); } }); k.mb.pop(); k._note([0, s * 2.4, 0], o.note || 'amber', o.power || 1.4, o.reach || s * 26, SF.lamp('tube', o.phase || 0.2)); }); k.mb.lamp = was; return k;
  }
  const smoke = (k, x, y, z, size, much, tint) => { E.plume(k, x, y, z, size, much); k.mb.plumes[k.mb.plumes.length - 1].tint = tint; return k; };

  // what turns for ever round the middle axis of a model: one row of the movers' table (SF.mover) serves all of them, Earth's radars too, because the recipe is the same
  const spin = (k, fn) => k.move({ kind: 'turn', at: [0, 0, 0], axis: [0, 1, 0], speed: 0.2 }, fn);
  const scanner = (k, y, w) => (k.lod > 2 ? k : spin(k, () => { k.box(-w, y + 1.2, -0.35, w, y + 3.2, 0.35, 'grille', '+x-x+y-y+z-z'); k.box(-0.45, y, -0.45, 0.45, y + 1.3, 0.45, 'iron', '+x-x+z-z'); }));

  SF.worldKit = { spin, scanner, eye, glow, flame, smoke, ruins, one, enter, dress, paint, SNOW, ICE, cap, ext, pod, main, bend, flange, gun, lattice, drop, snow, drift, seg };
})(window.SF = window.SF || {});
// made with ❤ by idlebg.com
