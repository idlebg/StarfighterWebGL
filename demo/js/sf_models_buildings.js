// sf_models_buildings.js — models for the P_MAP objects, built on the original's decoded collision boxes
// (demo/data/graphics_EARTH.js statics[id].boxes, T-022): what you see is what a laser hits. Extents in the comments are
// those boxes, in cells, map axes (x, y, z up). Everything else (material, windows, greebles) is invented look.
// The first set of models came from antigravity/src/models_buildings.js (their pyramid, high-rise, reactor and radar
// ideas live on here); the polish run rebuilt all of them to the boxes and toward docs/art/.
// Builders return an unscaled SF.MeshBuilder in "model units": 16 per cell; SF.MODEL_SCALE (0.5) goes into toGeometry().
// Texture ids: 0 none, 1 facade, 2 glass, 3 plating, 5 concrete, 6 foliage (sf_textures.js, sf_gfx.js MODEL_FS).
// Other graphics sets have no hand-made models (T-009): AUTO builds their massing from their own decoded boxes.
(function (SF) {
  'use strict';
  const K = 16;                                    // model units per cell
  const P = (x, y, z) => [-x * K, z * K, y * K];   // map cells -> model space (scene X = -x, Y = z, Z = y)

  // material presets: [r, g, b, a, emissive, rough, glass, texture] (colours sRGB)
  const M = {
    con: [0.56, 0.545, 0.515, 1, 0, 0.88, 0, 5], conD: [0.40, 0.39, 0.375, 1, 0, 0.9, 0, 5], conL: [0.68, 0.665, 0.63, 1, 0, 0.85, 0, 5],
    fac: [0.54, 0.535, 0.525, 1, 0, 0.8, 0, 1], facW: [0.63, 0.58, 0.51, 1, 0, 0.8, 0, 1], facD: [0.40, 0.42, 0.46, 1, 0, 0.75, 0, 1],
    met: [0.47, 0.48, 0.49, 1, 0, 0.5, 0, 3], metD: [0.25, 0.26, 0.28, 1, 0, 0.5, 0, 3], metL: [0.66, 0.67, 0.67, 1, 0, 0.45, 0, 3],
    olive: [0.36, 0.385, 0.27, 1, 0, 0.6, 0, 3], rust: [0.48, 0.30, 0.20, 1, 0, 0.8, 0, 3], hull: [0.17, 0.185, 0.205, 1, 0, 0.45, 0, 3],
    yel: [0.84, 0.60, 0.11, 1, 0, 0.55, 0, 3], red: [0.70, 0.13, 0.10, 1, 0, 0.5, 0, 3], white: [0.82, 0.82, 0.80, 1, 0, 0.45, 0, 3],
    glass: [0.42, 0.62, 0.72, 0.52, 0, 0.07, 1, 2], glassD: [0.16, 0.24, 0.30, 1, 0, 0.07, 1, 2],
    lampA: [1.0, 0.62, 0.22, 1, 1.5, 0.3, 0, 0], lampR: [1.0, 0.10, 0.07, 1, 2.2, 0.3, 0, 0], lampC: [0.25, 0.80, 1.0, 1, 1.5, 0.3, 0, 0], lampW: [1.0, 0.88, 0.66, 1, 1.7, 0.3, 0, 0],
    plasma: [0.16, 0.50, 1.0, 1, 3.0, 0.1, 0, 0], leaf: [0.25, 0.345, 0.14, 1, 0, 0.9, 0, 6], leafD: [0.17, 0.265, 0.12, 1, 0, 0.9, 0, 6], bark: [0.29, 0.21, 0.145, 1, 0, 0.95, 0, 0],
    char: [0.20, 0.185, 0.175, 1, 0, 0.95, 0, 5], rebar: [0.26, 0.17, 0.12, 1, 0, 0.8, 0, 0],
  };
  function mat(mb, m) { const q = typeof m === 'string' ? M[m] : m; mb.setMaterial(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], 1, 1); return q[7]; }
  const TILE = { 1: [2, 4], 2: [1.5, 1.5], 3: [1.5, 1.5], 5: [3, 3] };   // cells per texture repeat (u, v)

  // box in map cells with world-proportional UVs; t = inset of the top on each side (tapered), tx/ty separately
  function box(mb, m, x0, y0, z0, x1, y1, z1, t, ty) {
    const id = mat(mb, m), T = TILE[id] || [1, 1], a = t || 0, b = ty === undefined ? a : ty, w = x1 - x0, d = y1 - y0, h = z1 - z0;
    const B = [P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0)], U = [P(x0 + a, y0 + b, z1), P(x1 - a, y0 + b, z1), P(x1 - a, y1 - b, z1), P(x0 + a, y1 - b, z1)];
    const uw = Math.max(0.25, w / T[0]), ud = Math.max(0.25, d / T[0]), vh = Math.max(0.125, h / T[1]);
    const R = (v) => (id === 1 ? Math.max(1, Math.round(v * 8)) / 8 : v), V = (v) => (id === 1 ? Math.max(1, Math.round(v * 16)) / 16 : v);   // whole windows
    mb.addOrientedQuad(B[0], B[1], U[1], U[0], [0, 0, -1], R(uw), V(vh)); mb.addOrientedQuad(B[2], B[3], U[3], U[2], [0, 0, 1], R(uw), V(vh));
    mb.addOrientedQuad(B[1], B[2], U[2], U[1], [-1, 0, 0], R(ud), V(vh)); mb.addOrientedQuad(B[3], B[0], U[0], U[3], [1, 0, 0], R(ud), V(vh));
    if (id === 1) mat(mb, 'con');
    mb.addOrientedQuad(U[0], U[1], U[2], U[3], [0, 1, 0], w / 3, d / 3); if (z0 > 0.02) mb.addOrientedQuad(B[0], B[1], B[2], B[3], [0, -1, 0], w / 3, d / 3);
    return mb;
  }
  // bar of width w (cells) from a to b (map cells)
  function bar(mb, m, a, b, w) {
    mat(mb, m); const p = P(...a), q = P(...b), dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], l = Math.hypot(dx, dy, dz);
    mb.push().translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2).rotateY(Math.atan2(dx, dz)).rotateX(Math.atan2(Math.hypot(dx, dz), dy)).addBox(w * K, l, w * K).pop(); return mb;
  }
  // round bar, radius r0 -> r1
  function tube(mb, m, a, b, r0, r1, seg, caps) {
    const id = mat(mb, m), p = P(...a), q = P(...b), dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], l = Math.hypot(dx, dy, dz), T = TILE[id] || [1, 1];
    mb.uvScale = [Math.max(1, Math.round(r0 * 6.28 / T[0])), Math.max(0.2, l / K / T[1])];
    mb.push().translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2).rotateY(Math.atan2(dx, dz)).rotateX(Math.atan2(Math.hypot(dx, dz), dy)).addCylinder(r0 * K, (r1 === undefined ? r0 : r1) * K, l, seg || 10, 'Y', caps !== false).pop(); mb.uvScale = [1, 1]; return mb;
  }
  function ball(mb, m, x, y, z, r, la, lo, sy) { mat(mb, m); const p = P(x, y, z); mb.push().translate(p[0], p[1], p[2]).scale(1, sy || 1, 1).addSphere(r * K, la || 8, lo || 12).pop(); return mb; }
  function ring(mb, m, x, y, z, R, r, seg, rot) { mat(mb, m); const p = P(x, y, z); mb.push().translate(p[0], p[1], p[2]); if (rot) mb.rotateX(rot[0]).rotateZ(rot[1]); mb.addTorus(R * K, r * K, seg || 18, 6).pop(); return mb; }
  // foundation: a low slab sunk into the ground, so objects on slopes do not float
  function base(mb, x0, y0, x1, y1, m) { box(mb, m || 'conD', x0 - 0.10, y0 - 0.10, -0.75, x1 + 0.10, y1 + 0.10, 0.045, 0.03); return mb; }
  // deterministic clutter for a roof: vents, boxes, pipes, a mast
  function roof(mb, seed, x0, y0, x1, y1, z, n, hMax) {
    const R = SF.ag.mulberry32(seed), w = x1 - x0, d = y1 - y0, H = hMax || 0.22;
    box(mb, 'con', x0, y0, z, x1, y0 + 0.05, z + 0.07); box(mb, 'con', x0, y1 - 0.05, z, x1, y1, z + 0.07); box(mb, 'con', x0, y0, z, x0 + 0.05, y1, z + 0.07); box(mb, 'con', x1 - 0.05, y0, z, x1, y1, z + 0.07);
    for (let i = 0; i < n; i++) {
      const s = 0.10 + R() * 0.20, t = 0.10 + R() * 0.20, x = x0 + 0.12 + R() * (w - 0.24 - s), y = y0 + 0.12 + R() * (d - 0.24 - t), h = H * (0.35 + R() * 0.65), k = R();
      if (k < 0.45) { box(mb, 'met', x, y, z, x + s, y + t, z + h); box(mb, 'metD', x + 0.02, y + 0.02, z + h, x + s - 0.02, y + t - 0.02, z + h + 0.02); }
      else if (k < 0.7) { tube(mb, 'metL', [x + s / 2, y + t / 2, z], [x + s / 2, y + t / 2, z + h], s * 0.4, s * 0.4, 8); }
      else if (k < 0.88) { box(mb, 'conL', x, y, z, x + s, y + t, z + h * 0.7, 0.02); box(mb, 'lampW', x + s * 0.3, y - 0.004, z + h * 0.2, x + s * 0.7, y, z + h * 0.45); }
      else { tube(mb, 'metD', [x, y, z], [x, y, z + H * 2.2], 0.012, 0.006, 5); box(mb, 'lampR', x - 0.014, y - 0.014, z + H * 2.2, x + 0.014, y + 0.014, z + H * 2.2 + 0.03); }
    }
    return mb;
  }
  function door(mb, x, y, w, h, side) {           // lit doorway on the -y / +y face
    const o = side > 0 ? 0.012 : -0.012, a = Math.min(y, y + o), b = Math.max(y, y + o); box(mb, 'metD', x - w / 2 - 0.03, a, 0.03, x + w / 2 + 0.03, b, h + 0.04); box(mb, 'lampA', x - w / 2, Math.min(y + o, y + o * 1.4), 0.03, x + w / 2, Math.max(y + o, y + o * 1.4), h); return mb;
  }
  const New = () => new SF.MeshBuilder();

  // ---------------------------------------------------------------------------------------------------------
  // 1, 2: gun turrets. GUN1 ±0.5 x 0.75, GUN2 ±0.5 x 1.25
  function buildGun(v) {
    const mb = New(); base(mb, -0.5, -0.5, 0.5, 0.5, 'con');
    if (v === 1) {
      tube(mb, 'conL', [0, 0, 0], [0, 0, 0.24], 0.48, 0.42, 8); tube(mb, 'metD', [0, 0, 0.24], [0, 0, 0.32], 0.34, 0.34, 12);
      box(mb, 'olive', -0.30, -0.32, 0.30, 0.30, 0.28, 0.62, 0.07, 0.10); box(mb, 'metD', -0.14, 0.10, 0.36, 0.14, 0.36, 0.54);
      for (const x of [-0.08, 0.08]) { tube(mb, 'metD', [x, 0.30, 0.45], [x, 0.94, 0.58], 0.034, 0.028, 8); tube(mb, 'met', [x, 0.86, 0.565], [x, 0.98, 0.59], 0.046, 0.046, 8); }
      box(mb, 'metD', -0.20, -0.26, 0.62, -0.04, -0.10, 0.68); tube(mb, 'metD', [0.15, -0.18, 0.60], [0.15, -0.18, 0.75], 0.01, 0.01, 4); box(mb, 'lampR', 0.13, -0.20, 0.74, 0.17, -0.16, 0.77);
    } else {
      box(mb, 'con', -0.46, -0.46, 0, 0.46, 0.46, 0.42, 0.10); box(mb, 'yel', -0.37, -0.365, 0.36, 0.37, 0.365, 0.39); tube(mb, 'metD', [0, 0, 0.42], [0, 0, 0.54], 0.27, 0.27, 12);
      box(mb, 'olive', -0.22, -0.26, 0.54, 0.22, 0.22, 0.98, 0.05); for (const s of [-1, 1]) { box(mb, 'olive', s * 0.31 - 0.08, -0.16, 0.60, s * 0.31 + 0.08, 0.24, 0.90, 0.02); for (const z of [0.69, 0.82]) tube(mb, 'metD', [s * 0.31, 0.22, z], [s * 0.31, 0.80, z + 0.24], 0.026, 0.02, 7); }
      tube(mb, 'metD', [0, -0.16, 0.98], [0, -0.16, 1.12], 0.03, 0.03, 6); box(mb, 'metL', -0.22, -0.18, 1.06, 0.22, -0.14, 1.22, 0.04, 0.0); box(mb, 'lampA', -0.03, -0.18, 1.22, 0.03, -0.14, 1.25);
    }
    return mb;
  }
  // 3: submarine, ±3.99 x ±1.0 x 0.56; sail x -0.5..1.5 to 2.43; hump x -2.5..-1.5 to 1.06. Bow at +x
  function buildSub() {
    const mb = New(), st = [[-3.99, 0.10, 0.05], [-3.7, 0.34, 0.2], [-3.1, 0.62, 0.36], [-2.2, 0.86, 0.48], [-1, 0.97, 0.54], [0.6, 1.0, 0.56], [2.2, 0.97, 0.55], [3.2, 0.80, 0.48], [3.75, 0.46, 0.32], [3.99, 0.12, 0.10]], rings = [];
    for (const [x, w, h] of st) { const r = []; for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, s = Math.sin(a); r.push(P(x, Math.cos(a) * w, s > 0 ? Math.pow(s, 0.8) * h : s * 0.9)); } rings.push(r); }
    mat(mb, 'hull'); mb.uvScale = [1, 1]; mb.addLoftedRings(rings, true, true);
    box(mb, 'metD', -2.9, -0.26, 0.50, 3.0, 0.26, 0.585, 0.05); box(mb, 'hull', -0.5, -0.30, 0.54, 1.5, 0.30, 1.9, 0.16, 0.09); box(mb, 'metD', -0.3, -0.20, 1.9, 1.25, 0.20, 2.02, 0.05);
    box(mb, 'hull', 0.35, -0.95, 1.36, 0.95, 0.95, 1.42, 0.08, 0.02); box(mb, 'glassD', 1.22, -0.15, 1.72, 1.40, 0.15, 1.84);
    for (const [x, h, r] of [[0.1, 2.43, 0.035], [0.4, 2.3, 0.05], [0.75, 2.40, 0.028]]) { tube(mb, 'metD', [x, 0, 2.0], [x, 0, h], r, r, 6); } ball(mb, 'metL', 0.4, 0, 2.32, 0.09, 6, 8);
    box(mb, 'hull', -2.5, -0.32, 0.5, -1.5, 0.32, 0.98, 0.16, 0.10); for (const x of [-2.2, -1.8]) tube(mb, 'metD', [x, 0, 0.98], [x, 0, 1.06], 0.11, 0.11, 10);
    box(mb, 'hull', -3.9, -0.05, 0.1, -3.3, 0.05, 1.0, 0.12, 0.0); box(mb, 'hull', -3.85, -0.9, 0.06, -3.4, 0.9, 0.12, 0.1, 0.02);
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) tube(mb, 'metD', [1.75 + i * 0.2, s * 0.14, 0.55], [1.75 + i * 0.2, s * 0.14, 0.60], 0.07, 0.07, 8);
    box(mb, 'lampR', 1.28, -0.02, 2.02, 1.34, 0.02, 2.08); box(mb, 'lampA', -3.2, -0.02, 0.60, -3.14, 0.02, 0.66); box(mb, 'lampW', 0.2, -0.303, 0.62, 0.32, -0.29, 0.86);
    return mb;
  }
  // 4..6: SAM sites. BASE1 ±1 x 1.99, BASE2 ±1 x 1.75, BASE3 ±1 x 1 + beam y ±2.99 z 1..2 + launchers at y ∓2 to 3.0
  function launcher(mb, x, y, z, n, s, tilt) {
    tube(mb, 'metD', [x, y, z], [x, y, z + 0.18 * s], 0.30 * s, 0.30 * s, 12); for (const k of [-1, 1]) box(mb, 'met', x + k * 0.34 * s - 0.05 * s, y - 0.16 * s, z + 0.1 * s, x + k * 0.34 * s + 0.05 * s, y + 0.14 * s, z + 0.62 * s, 0.01);
    const c = Math.cos(tilt), q = Math.sin(tilt), L = 0.82 * s, pt = (u, v, w) => [x + u, y - 0.1 * s + (v * c - w * q), z + 0.50 * s + (v * q + w * c)];
    const cols = n === 3 ? [-0.19, 0, 0.19] : [-0.14, 0.14], rows = n === 4 ? [0, 0.22] : [0.06];
    for (const u of cols) for (const w of rows) { tube(mb, 'olive', pt(u * s, -0.42 * s, w * s), pt(u * s, L, w * s), 0.095 * s, 0.095 * s, 8); tube(mb, 'white', pt(u * s, L, w * s), pt(u * s, L + 0.07 * s, w * s), 0.07 * s, 0.05 * s, 8); tube(mb, 'red', pt(u * s, L + 0.07 * s, w * s), pt(u * s, L + 0.20 * s, w * s), 0.05 * s, 0.004 * s, 8); }
    for (const v of [-0.2, 0.35]) bar(mb, 'metD', pt(-0.30 * s, v * s, 0.06 * s), pt(0.30 * s, v * s, 0.06 * s), 0.07 * s);
  }
  function buildSam(n) {
    const mb = New();
    if (n === 4) {
      base(mb, -1, -1, 1, 1); box(mb, 'con', -1, -1, 0, 1, 1, 1.0, 0.12); door(mb, 0, -0.97, 0.5, 0.5, -1); for (const s of [-1, 1]) { box(mb, 'conD', s * 0.96 - 0.07, -0.5, 0, s * 0.96 + 0.07, 0.5, 0.8, 0.02); bar(mb, 'met', [s * 0.7, 0.9, 0.5], [s * 0.7, 2.2, 1.05], 0.10); bar(mb, 'met', [s * 0.7, -0.9, 0.5], [s * 0.7, -2.2, 1.05], 0.10); }
      box(mb, 'met', -1, -2.99, 1.0, 1, 2.99, 1.30, 0.0, 0.0); box(mb, 'con', -0.92, -2.9, 1.30, 0.92, 2.9, 1.80, 0.10, 0.14); box(mb, 'yel', -0.83, -2.77, 1.74, 0.83, 2.77, 1.785); box(mb, 'metD', -0.72, -2.66, 1.80, 0.72, 2.66, 1.97, 0.05);
      for (let i = 0; i < 7; i++) for (const s of [-1, 1]) box(mb, i % 3 ? 'glassD' : 'lampA', s * 0.90 - 0.02, -2.4 + i * 0.7, 1.44, s * 0.90 + 0.02, -2.0 + i * 0.7, 1.58);
      launcher(mb, 0, -2.0, 1.97, 4, 0.92, 0.62); launcher(mb, 0, 2.0, 1.97, 4, 0.92, 0.62); box(mb, 'conL', -0.3, -0.4, 1.97, 0.3, 0.4, 2.25, 0.05); tube(mb, 'metD', [0, 0, 2.25], [0, 0, 2.7], 0.02, 0.01, 5); box(mb, 'lampR', -0.02, -0.02, 2.7, 0.02, 0.02, 2.74);
    } else {
      base(mb, -1, -1, 1, 1); box(mb, 'con', -0.98, -0.98, 0, 0.98, 0.98, 0.55, 0.22); box(mb, 'metD', -0.6, -0.6, 0.55, 0.6, 0.6, 0.66, 0.04);
      for (const a of [0, 1, 2, 3]) { const s = a & 1 ? 1 : -1, t = a & 2 ? 1 : -1; box(mb, 'conD', s * 0.80 - 0.14, t * 0.80 - 0.14, 0, s * 0.80 + 0.14, t * 0.80 + 0.14, 0.72, 0.05); box(mb, 'lampA', s * 0.80 - 0.03, t * 0.80 - 0.03, 0.72, s * 0.80 + 0.03, t * 0.80 + 0.03, 0.76); }
      door(mb, 0, -0.93, 0.36, 0.30, -1); launcher(mb, 0, 0, 0.66, n, n === 2 ? 1.12 : 0.98, 0.72); box(mb, 'olive', 0.42, -0.72, 0.55, 0.78, -0.36, 0.95, 0.04); bar(mb, 'metD', [0.6, -0.54, 0.95], [0.6, -0.54, 1.5], 0.02);
    }
    return mb;
  }
  // 7: hangar. Hall ±1.99 x -2.87..1.0 x 1.0; control tower x -1.74..-0.75 y -0.75..0.25 to 4.0, cab to 4.98
  function buildHangar() {
    const mb = New(); base(mb, -2, -2.87, 2, 1); box(mb, 'con', -1.99, -2.87, 0, 1.99, 1.0, 0.62, 0.03); box(mb, 'metL', -1.96, -2.84, 0.62, 1.96, 0.97, 1.0, 0.42, 0.10);
    for (let i = 0; i < 7; i++) { const y = -2.7 + i * 0.58; box(mb, 'met', -2.02, y, 0, 2.02, y + 0.10, 0.66, 0.03, 0.0); bar(mb, 'met', [-1.97, y + 0.05, 0.64], [-1.55, y + 0.05, 1.02], 0.07); bar(mb, 'met', [1.97, y + 0.05, 0.64], [1.55, y + 0.05, 1.02], 0.07); bar(mb, 'met', [-1.55, y + 0.05, 1.01], [1.55, y + 0.05, 1.01], 0.06); }
    for (const y of [-2.88, 1.0]) { const s = y > 0 ? 1 : -1, a = Math.min(y, y + s * 0.015), b = Math.max(y, y + s * 0.015); box(mb, 'metD', -1.45, a, 0.02, 1.45, b, 0.82); box(mb, 'lampW', -1.32, Math.min(b, y + s * 0.02), 0.03, 1.32, Math.max(a, y + s * 0.022), 0.30); for (let i = 0; i < 5; i++) box(mb, 'met', -1.34 + i * 0.54, Math.min(y, y + s * 0.03), 0.30, -0.84 + i * 0.54, Math.max(y, y + s * 0.03), 0.74); box(mb, 'yel', -1.5, a, 0.80, 1.5, b + s * 0.01, 0.85); }
    box(mb, 'fac', -1.74, -0.75, 0.6, -0.75, 0.25, 3.98, 0.06); for (const a of [-1.74, -0.75]) for (const b of [-0.75, 0.25]) box(mb, 'con', a - 0.05, b - 0.05, 0.9, a + 0.05, b + 0.05, 4.0);
    box(mb, 'met', -2.10, -1.12, 3.92, -0.39, 0.62, 4.12, -0.10); box(mb, 'glassD', -2.18, -1.20, 4.12, -0.31, 0.70, 4.60, -0.05); box(mb, 'metD', -2.24, -1.25, 4.60, -0.25, 0.75, 4.76, 0.10);
    for (let i = 0; i < 7; i++) { const x = -2.18 + i * 0.31; box(mb, 'metD', x - 0.012, -1.24, 4.12, x + 0.012, -1.20, 4.6); box(mb, 'metD', x - 0.012, 0.70, 4.12, x + 0.012, 0.74, 4.6); }
    box(mb, 'lampA', -2.0, -1.225, 4.17, -0.5, -1.205, 4.22); roof(mb, 7, -1.9, -0.9, -0.6, 0.4, 4.76, 4, 0.14); tube(mb, 'metD', [-1.25, -0.25, 4.76], [-1.25, -0.25, 5.5], 0.03, 0.01, 6); box(mb, 'lampR', -1.28, -0.28, 5.5, -1.22, -0.22, 5.56);
    box(mb, 'conL', 0.25, -0.25, 0.9, 1.25, 0.75, 1.42, 0.05); roof(mb, 8, 0.32, -0.18, 1.18, 0.68, 1.42, 4, 0.10); tube(mb, 'metL', [1.5, -1.9, 0.9], [1.5, -1.9, 1.16], 0.14, 0.14, 10); tube(mb, 'metL', [-1.4, -2.1, 0.9], [-1.4, -2.1, 1.16], 0.14, 0.14, 10);
    return mb;
  }
  // 8: tall hangar: stem ±1 to 4, flaring to a deck ±2.99 x ±1.99 at 5.73..6.73, command block to 9.22
  function buildTallHangar() {
    const mb = New(); base(mb, -1.1, -1.1, 1.1, 1.1); box(mb, 'fac', -0.94, -1.0, 0, 0.94, 1.0, 3.99, 0.04); for (const a of [-1, 1]) for (const b of [-1, 1]) { box(mb, 'con', a * 0.94 - 0.11, b * 1.0 - 0.11, 0, a * 0.94 + 0.11, b * 1.0 + 0.11, 4.1, 0.02); bar(mb, 'met', [a * 0.95, b * 0.95, 3.3], [a * 2.6, b * 1.7, 5.75], 0.16); }
    door(mb, 0, -1.0, 0.7, 0.55, -1); door(mb, 0, 1.0, 0.7, 0.55, 1);
    box(mb, 'con', -1.0, -0.9, 3.99, 1.0, 0.95, 4.95, -0.52, -0.25); box(mb, 'met', -1.56, -1.18, 4.92, 1.52, 1.2, 5.73, -0.85, -0.45);
    box(mb, 'con', -2.99, -1.99, 5.73, 2.99, 1.99, 6.55, 0.0); box(mb, 'yel', -3.0, -2.0, 6.42, 3.0, 2.0, 6.48); for (const s of [-1, 1]) { box(mb, 'metD', -2.2, Math.min(s * 1.985, s * 2.01), 5.82, 2.2, Math.max(s * 1.985, s * 2.01), 6.36); box(mb, 'lampW', -2.05, Math.min(s * 2.0, s * 2.02), 5.86, 2.05, Math.max(s * 2.0, s * 2.02), 5.98); }
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) box(mb, 'lampA', -2.7 + i * 0.77, s * 1.92 - 0.02, 6.55, -2.66 + i * 0.77, s * 1.92 + 0.02, 6.59);
    roof(mb, 18, -2.95, -1.95, -1.1, 1.95, 6.55, 6, 0.18); box(mb, 'fac', -0.94, -0.81, 6.55, 0.97, 0.84, 8.6, 0.05); box(mb, 'glassD', -1.02, -0.89, 8.6, 1.05, 0.92, 8.95, -0.04); box(mb, 'metD', -1.02, -0.88, 8.95, 1.05, 0.92, 9.10, 0.12); tube(mb, 'metD', [0, 0, 9.1], [0, 0, 9.9], 0.04, 0.01, 6); box(mb, 'lampR', -0.04, -0.04, 9.9, 0.04, 0.04, 9.98);
    ring(mb, 'yel', 1.9, 0, 6.57, 0.75, 0.025, 24);
    return mb;
  }
  // 9: arch: legs x ±(1..2) x y ±1 to 4.24, bridge to 5.23
  function buildArch() {
    const mb = New(); base(mb, -2, -1, 2, 1);
    for (const s of [-1, 1]) { const a = s < 0 ? -1.99 : 0.98; box(mb, 'fac', a + 0.04, -0.95, 0, a + 0.97, 0.95, 4.26); for (const y of [-1, 0.86]) { box(mb, 'con', a, y, 0, a + 0.14, y + 0.14, 4.3); box(mb, 'con', a + 0.87, y, 0, a + 1.01, y + 0.14, 4.3); } door(mb, a + 0.5, -0.95, 0.35, 0.34, -1); door(mb, a + 0.5, 0.95, 0.35, 0.34, 1); bar(mb, 'met', [s * 1.0, -0.8, 3.45], [s * 0.35, -0.8, 4.26], 0.12); bar(mb, 'met', [s * 1.0, 0.8, 3.45], [s * 0.35, 0.8, 4.26], 0.12); }
    box(mb, 'con', -2.0, -1.0, 4.24, 1.99, 1.0, 4.42); box(mb, 'glassD', -1.95, -0.95, 4.42, 1.94, 0.95, 4.82); box(mb, 'con', -2.0, -1.0, 4.82, 1.99, 1.0, 5.14, 0.06); for (let i = 0; i < 9; i++) for (const y of [-0.97, 0.93]) box(mb, 'con', -1.92 + i * 0.46, y, 4.4, -1.86 + i * 0.46, y + 0.04, 4.84);
    for (let i = 0; i < 4; i++) box(mb, 'lampC', -1.6 + i * 0.92, -0.99, 4.30, -1.1 + i * 0.92, -0.985, 4.34); box(mb, 'lampA', -0.8, -1.02, 4.21, 0.8, 1.02, 4.24);
    roof(mb, 9, -1.9, -0.9, 1.9, 0.9, 5.14, 9, 0.16); return mb;
  }
  // 10: office block ±2 x ±1 x 3.99, roof block x -1.75..0.25 to 4.49, lift tower x 0.75..1.25 to 4.99
  function buildOffice() {
    const mb = New(); base(mb, -2, -1, 2, 1); box(mb, 'conD', -1.98, -0.98, 0, 1.98, 0.98, 0.34); box(mb, 'facW', -1.94, -0.94, 0.34, 1.94, 0.94, 3.86);
    for (const x of [-1.98, -0.68, 0.62, 1.84]) for (const y of [-1.0, 0.86]) box(mb, 'con', x, y, 0, x + 0.14, y + 0.14, 3.99); for (const z of [0.34, 2.1, 3.86]) box(mb, 'con', -2.0, -1.0, z, 2.0, 1.0, z + 0.11); door(mb, 0, -0.98, 0.6, 0.28, -1); door(mb, -1, 0.98, 0.4, 0.28, 1);
    roof(mb, 10, -1.98, -0.98, 1.98, 0.98, 3.97, 9, 0.17); box(mb, 'con', -1.75, -0.5, 3.97, 0.25, 0.5, 4.44, 0.04); for (let i = 0; i < 6; i++) box(mb, 'metD', -1.6 + i * 0.3, -0.51, 4.08, -1.4 + i * 0.3, -0.49, 4.32); box(mb, 'conL', 0.75, -0.25, 3.97, 1.25, 0.25, 4.93, 0.02); tube(mb, 'metD', [1, 0, 4.93], [1, 0, 5.4], 0.02, 0.008, 5); box(mb, 'lampR', 0.97, -0.03, 5.4, 1.03, 0.03, 5.45);
    return mb;
  }
  // 11: glass pyramid. Plinth ±2 x 0.5; boxes ±1.3 to 1.5, ±1 to 1.75, ±0.5 to 2.21 -> one pyramid through them
  const PY = { z0: 0.42, h: 2.16, w: 1.90 };
  function buildPyramidOuter() {
    const mb = New(), at = (z) => PY.w * (1 - (z - PY.z0) / PY.h); base(mb, -2, -2, 2, 2); box(mb, 'con', -2, -2, 0, 2, 2, 0.42, 0.07); box(mb, 'metD', -1.95, -1.95, 0.36, 1.95, 1.95, 0.44);
    mat(mb, 'glass'); const b = at(PY.z0), top = P(0, 0, PY.z0 + PY.h), c = [P(-b, -b, PY.z0), P(b, -b, PY.z0), P(b, b, PY.z0), P(-b, b, PY.z0)];
    for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4], o = [(p[0] + q[0]), 0, (p[2] + q[2])], u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [top[0] - p[0], top[1] - p[1], top[2] - p[2]], d = (u[1] * v[2] - u[2] * v[1]) * o[0] + (u[0] * v[1] - u[1] * v[0]) * o[2]; if (d > 0) mb.addTriangle(p, q, top, [0, 1.5], [1.5, 1.5], [0.75, 0]); else mb.addTriangle(q, p, top, [0, 1.5], [1.5, 1.5], [0.75, 0]); }
    // steel lattice: edges, belts and the triangles between them
    const N = 4, e = 0.012, pt = (side, u, z) => { const w = at(z) + e, t = u * w; return side === 0 ? [t, -w, z] : side === 1 ? [w, t, z] : side === 2 ? [-t, w, z] : [-w, -t, z]; };
    for (let s = 0; s < 4; s++) { bar(mb, 'met', pt(s, -1, PY.z0), [0, 0, PY.z0 + PY.h + 0.02], 0.085); for (let k = 0; k < N; k++) { const z = PY.z0 + PY.h * k / (N + 0.25), z2 = PY.z0 + PY.h * (k + 1) / (N + 0.25), n = N - k; bar(mb, 'met', pt(s, -1, z), pt(s, 1, z), k ? 0.045 : 0.07); for (let i = 0; i < n; i++) { const u0 = -1 + 2 * i / n, u1 = -1 + 2 * (i + 1) / n, um = n > 1 ? -1 + 2 * (i) / (n - 1) : 0; bar(mb, 'met', pt(s, u0, z), pt(s, n > 1 ? um : 0, z2), 0.036); bar(mb, 'met', pt(s, u1, z), pt(s, n > 1 ? um : 0, z2), 0.036); } } }
    box(mb, 'metD', -0.07, -0.07, PY.z0 + PY.h - 0.06, 0.07, 0.07, PY.z0 + PY.h + 0.08); box(mb, 'lampR', -0.025, -0.025, PY.z0 + PY.h + 0.08, 0.025, 0.025, PY.z0 + PY.h + 0.13);
    // entrance
    box(mb, 'con', -0.42, -2.05, 0.0, 0.42, -1.45, 0.86, 0.06, 0.0); box(mb, 'metD', -0.30, -2.07, 0.08, 0.30, -2.04, 0.70); box(mb, 'lampC', -0.27, -2.08, 0.64, 0.27, -2.07, 0.68); box(mb, 'lampW', -0.20, -2.08, 0.08, 0.20, -2.07, 0.40); for (const s of [-1, 1]) bar(mb, 'yel', [s * 0.42, -2.05, 0.5], [s * 0.42, -2.55, 0.06], 0.03); box(mb, 'con', -0.40, -2.6, -0.2, 0.40, -2.0, 0.10, 0.0);
    return mb;
  }
  function buildPyramidCore() {
    const mb = New(); tube(mb, 'metD', [0, 0, 0.44], [0, 0, 0.62], 0.62, 0.5, 16); tube(mb, 'met', [0, 0, 0.62], [0, 0, 0.95], 0.12, 0.10, 10); ball(mb, 'plasma', 0, 0, 1.18, 0.23, 10, 14);
    for (const r of [[0.5, 0], [-0.5, 0.9], [1.4, 0.3]]) ring(mb, 'lampC', 0, 0, 1.18, 0.36, 0.018, 24, r); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; bar(mb, 'met', [Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.5], [Math.cos(a) * 0.42, Math.sin(a) * 0.42, 1.3], 0.05); box(mb, 'fac', Math.cos(a) * 1.0 - 0.14, Math.sin(a) * 1.0 - 0.14, 0.42, Math.cos(a) * 1.0 + 0.14, Math.sin(a) * 1.0 + 0.14, 0.92); }
    return mb;
  }
  // 12: needle tower: ±0.5 to 4, head ±0.75 to 4.73, mast ±0.25 to 5.73
  function buildNeedle() {
    const mb = New(); base(mb, -0.5, -0.5, 0.5, 0.5); tube(mb, 'con', [0, 0, 0], [0, 0, 0.5], 0.55, 0.40, 10); tube(mb, 'facD', [0, 0, 0.4], [0, 0, 3.7], 0.36, 0.32, 12, false);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a); bar(mb, 'con', [c * 0.62, s * 0.62, 0], [c * 0.40, s * 0.40, 2.2], 0.11); bar(mb, 'con', [c * 0.40, s * 0.40, 2.2], [c * 0.66, s * 0.66, 4.0], 0.11); }
    tube(mb, 'met', [0, 0, 3.6], [0, 0, 3.98], 0.34, 0.74, 16); tube(mb, 'glassD', [0, 0, 3.98], [0, 0, 4.3], 0.74, 0.78, 16); tube(mb, 'metL', [0, 0, 4.3], [0, 0, 4.42], 0.80, 0.76, 16); tube(mb, 'con', [0, 0, 4.42], [0, 0, 4.73], 0.62, 0.38, 16); ring(mb, 'lampC', 0, 0, 4.0, 0.755, 0.014, 24);
    tube(mb, 'met', [0, 0, 4.73], [0, 0, 5.2], 0.2, 0.1, 10); tube(mb, 'metD', [0, 0, 5.2], [0, 0, 6.1], 0.03, 0.01, 6); ball(mb, 'lampR', 0, 0, 5.73, 0.05, 6, 8); door(mb, 0, -0.53, 0.2, 0.26, -1); return mb;
  }
  // 13: skyscraper ±1 to 7.98, crown ±0.5 to 9.04
  function buildSkyscraper() {
    const mb = New(); base(mb, -1, -1, 1, 1); box(mb, 'conD', -1, -1, 0, 1, 1, 0.42); box(mb, 'facD', -0.94, -0.94, 0.42, 0.94, 0.94, 3.95); box(mb, 'met', -1.0, -1.0, 3.92, 1.0, 1.0, 4.10); box(mb, 'facD', -0.92, -0.92, 4.10, 0.92, 0.92, 7.6);
    for (const s of [-1, 1]) for (const t of [-1, 1]) { box(mb, 'con', s * 0.93 - 0.08, t * 0.93 - 0.08, 0, s * 0.93 + 0.08, t * 0.93 + 0.08, 7.75); } for (const s of [-1, 1]) { box(mb, 'con', s * 0.95 - 0.06, -0.11, 0.4, s * 0.95 + 0.06, 0.11, 7.9); box(mb, 'con', -0.11, s * 0.95 - 0.06, 0.4, 0.11, s * 0.95 + 0.06, 7.9); }
    box(mb, 'con', -1, -1, 7.6, 1, 1, 7.82); box(mb, 'con', -0.96, -0.96, 7.82, 0.96, 0.96, 7.98, 0.2); box(mb, 'facD', -0.5, -0.5, 7.9, 0.5, 0.5, 8.75); box(mb, 'met', -0.54, -0.54, 8.75, 0.54, 0.54, 8.95, 0.14); roof(mb, 13, -0.95, -0.95, 0.95, 0.95, 7.82, 5, 0.16);
    tube(mb, 'metD', [0.18, 0.1, 8.95], [0.18, 0.1, 10.1], 0.035, 0.01, 6); tube(mb, 'metD', [-0.2, -0.15, 8.95], [-0.2, -0.15, 9.6], 0.025, 0.01, 5); ball(mb, 'lampR', 0.18, 0.1, 10.1, 0.05, 6, 8); box(mb, 'lampR', -0.23, -0.18, 9.6, -0.17, -0.12, 9.66); door(mb, 0, -1.0, 0.7, 0.32, -1); door(mb, 0, 1.0, 0.7, 0.32, 1); box(mb, 'lampC', -0.9, -1.005, 3.98, 0.9, -1.0, 4.03); return mb;
  }
  // 14: saucer tower: stem ±0.5 to 4, deck ±2 at 3.99..4.49, mast ±0.5 to 5.98
  function buildSaucer() {
    const mb = New(); base(mb, -0.6, -0.6, 0.6, 0.6); tube(mb, 'con', [0, 0, 0], [0, 0, 0.7], 0.72, 0.46, 12); tube(mb, 'facD', [0, 0, 0.6], [0, 0, 3.6], 0.42, 0.40, 14, false);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, c = Math.cos(a), s = Math.sin(a); bar(mb, 'con', [c * 0.62, s * 0.62, 0], [c * 0.46, s * 0.46, 3.2], 0.09); bar(mb, 'met', [c * 0.46, s * 0.46, 3.1], [c * 1.6, s * 1.6, 4.02], 0.10); }
    tube(mb, 'metD', [0, 0, 3.55], [0, 0, 4.0], 0.5, 1.85, 24); tube(mb, 'metL', [0, 0, 4.0], [0, 0, 4.12], 1.98, 2.02, 28); tube(mb, 'glassD', [0, 0, 4.12], [0, 0, 4.34], 1.95, 1.86, 28); tube(mb, 'con', [0, 0, 4.34], [0, 0, 4.52], 1.98, 1.55, 28); ring(mb, 'lampA', 0, 0, 4.06, 2.02, 0.014, 40); ring(mb, 'lampC', 0, 0, 3.72, 0.95, 0.016, 30);
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; bar(mb, 'metD', [Math.cos(a) * 1.97, Math.sin(a) * 1.97, 4.12], [Math.cos(a) * 1.88, Math.sin(a) * 1.88, 4.34], 0.035); } tube(mb, 'con', [0, 0, 4.5], [0, 0, 5.1], 0.5, 0.36, 12); tube(mb, 'metD', [0, 0, 5.1], [0, 0, 5.3], 0.42, 0.42, 12); tube(mb, 'met', [0, 0, 5.3], [0, 0, 6.0], 0.14, 0.05, 8); tube(mb, 'metD', [0, 0, 6.0], [0, 0, 6.9], 0.025, 0.008, 5); ball(mb, 'lampR', 0, 0, 6.02, 0.06, 6, 8);
    for (const [x, y] of [[1.0, 0.5], [-0.9, 0.8], [0.3, -1.1]]) { tube(mb, 'metL', [x, y, 4.45], [x, y, 4.62], 0.16, 0.12, 10); } door(mb, 0, -0.71, 0.28, 0.3, -1); return mb;
  }
  // 15: plasma works ±1.99 x ±1 x 1.99: hall, tanks and the glowing orb of docs/art
  function buildFactory1() {
    const mb = New(); base(mb, -2, -1, 2, 1); box(mb, 'con', -1.99, -0.99, 0, 1.99, 0.99, 0.5, 0.05); box(mb, 'fac', -1.95, -0.9, 0.5, -0.75, 0.9, 1.55); box(mb, 'con', -2, -0.95, 1.55, -0.7, 0.95, 1.68); roof(mb, 15, -1.95, -0.9, -0.75, 0.9, 1.68, 5, 0.22); door(mb, -1.35, -0.97, 0.5, 0.36, -1);
    for (const y of [-0.5, 0.5]) { tube(mb, 'metL', [1.55, y, 0.45], [1.55, y, 1.45], 0.36, 0.36, 16); ball(mb, 'metL', 1.55, y, 1.45, 0.36, 8, 16, 0.55); tube(mb, 'yel', [1.55, y, 0.95], [1.55, y, 1.05], 0.367, 0.367, 16); tube(mb, 'met', [1.25, y, 0.75], [0.6, y * 0.4, 0.75], 0.06, 0.06, 8); }
    tube(mb, 'metD', [0.32, 0, 0.48], [0.32, 0, 0.75], 0.75, 0.55, 18); ball(mb, 'plasma', 0.32, 0, 1.36, 0.43, 14, 20); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a); bar(mb, 'met', [0.32 + c * 0.66, s * 0.66, 0.6], [0.32 + c * 0.62, s * 0.62, 1.5], 0.10); bar(mb, 'met', [0.32 + c * 0.62, s * 0.62, 1.5], [0.32 + c * 0.34, s * 0.34, 1.98], 0.08); }
    for (const r of [[0.45, 0], [-0.45, 0.5], [1.5, 0.2]]) ring(mb, 'metL', 0.32, 0, 1.36, 0.53, 0.026, 28, r); return mb;
  }
  // 16: works ±1 x ±1.99 x 1.0 with a chimney x -0.5..0 y 1..1.49 to 4.98
  function buildFactory2() {
    const mb = New(); base(mb, -1, -2, 1, 2); box(mb, 'con', -0.99, -1.98, 0, 0.99, 1.98, 0.68); for (let i = 0; i < 6; i++) { const y = -1.95 + i * 0.5; mat(mb, 'met'); const a = P(-0.95, y, 0.68), b = P(0.95, y, 0.68), c = P(0.95, y + 0.48, 0.68), d = P(-0.95, y + 0.48, 0.68), e = P(-0.95, y + 0.06, 1.0), f = P(0.95, y + 0.06, 1.0); mb.addOrientedQuad(e, f, c, d, [0, 1, 1], 2, 0.5); mat(mb, 'glassD'); mb.addOrientedQuad(a, b, f, e, [0, 0.2, -1], 2, 0.4); mat(mb, 'con'); mb.addOrientedQuad(a, d, e, e, [1, 0, 0]); mb.addOrientedQuad(b, c, f, f, [-1, 0, 0]); }
    tube(mb, 'con', [-0.25, 1.25, 0], [-0.25, 1.25, 4.9], 0.30, 0.19, 14); for (const z of [2.6, 3.4, 4.2]) tube(mb, 'red', [-0.25, 1.25, z], [-0.25, 1.25, z + 0.28], 0.262 - (z - 2.6) * 0.022, 0.255 - (z - 2.6) * 0.022, 14); tube(mb, 'metD', [-0.25, 1.25, 4.86], [-0.25, 1.25, 4.98], 0.22, 0.22, 14); ring(mb, 'lampR', -0.25, 1.25, 4.7, 0.215, 0.014, 16);
    box(mb, 'fac', 0.35, 1.05, 0.5, 0.95, 1.9, 0.98); tube(mb, 'metL', [0.55, 1.35, 0.6], [0.55, 1.35, 1.2], 0.14, 0.14, 10); tube(mb, 'met', [0.55, 1.35, 1.1], [-0.2, 1.28, 1.1], 0.06, 0.06, 8); door(mb, 0, -1.98, 0.8, 0.42, -1); door(mb, 0.4, 1.98, 0.5, 0.4, 1); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) box(mb, i % 2 ? 'lampA' : 'glassD', s * 0.99 - 0.006, -1.75 + i * 0.5, 0.30, s * 0.99 + 0.006, -1.45 + i * 0.5, 0.46); return mb;
  }
  // 17: tower block ±1 to 3.99, top ±0.5 to 5.45
  function buildBlockTower() {
    const mb = New(); base(mb, -1, -1, 1, 1); box(mb, 'conD', -1, -1, 0, 1, 1, 0.4, 0.02); box(mb, 'fac', -0.9, -0.9, 0.4, 0.9, 0.9, 3.75); for (const s of [-1, 1]) { for (const t of [-0.94, -0.32, 0.30, 0.86]) { box(mb, 'con', t - 0.04, s * 0.94 - 0.06, 0.3, t + 0.08, s * 0.94 + 0.06, 3.9); box(mb, 'con', s * 0.94 - 0.06, t - 0.04, 0.3, s * 0.94 + 0.06, t + 0.08, 3.9); } }
    box(mb, 'con', -1, -1, 3.72, 1, 1, 3.95, 0.03); roof(mb, 17, -0.95, -0.95, 0.95, 0.95, 3.95, 5, 0.18); box(mb, 'fac', -0.45, -0.45, 3.9, 0.45, 0.45, 5.15); box(mb, 'met', -0.5, -0.5, 5.15, 0.5, 0.5, 5.35, 0.06); tube(mb, 'metL', [0, 0, 5.35], [0, 0, 5.45], 0.3, 0.3, 14); tube(mb, 'metD', [0.3, 0.3, 5.35], [0.3, 0.3, 6.2], 0.02, 0.008, 5); box(mb, 'lampR', 0.27, 0.27, 6.2, 0.33, 0.33, 6.26); door(mb, 0, -0.99, 0.5, 0.3, -1); return mb;
  }
  // lattice mast with square section, half width h0 -> h1, z0 -> z1
  function lattice(mb, cx, cy, h0, h1, z0, z1, n, w, stripes) {
    const at = (z) => h0 + (h1 - h0) * (z - z0) / (z1 - z0);
    for (let k = 0; k < n; k++) {
      const a = z0 + (z1 - z0) * k / n, b = z0 + (z1 - z0) * (k + 1) / n, p = at(a), q = at(b), m = stripes && k % 2 ? 'red' : 'metL';
      for (const s of [-1, 1]) { for (const t of [-1, 1]) bar(mb, m, [cx + s * p, cy + t * p, a], [cx + s * q, cy + t * q, b], w); const d = k % 2 ? 1 : -1; bar(mb, m, [cx + s * p, cy - d * p, a], [cx + s * q, cy + d * q, b], w * 0.6); bar(mb, m, [cx - d * p, cy + s * p, a], [cx + d * q, cy + s * q, b], w * 0.6); bar(mb, m, [cx + s * q, cy - q, b], [cx + s * q, cy + q, b], w * 0.6); bar(mb, m, [cx - q, cy + s * q, b], [cx + q, cy + s * q, b], w * 0.6); }
    }
  }
  // 18: comms tower ±0.5 to 4.73, mast to 9.98
  function buildCommsTower() {
    const mb = New(); base(mb, -0.5, -0.5, 0.5, 0.5, 'con'); box(mb, 'con', -0.42, -0.42, 0, 0.42, 0.42, 0.5, 0.04); door(mb, 0, -0.41, 0.2, 0.26, -1); lattice(mb, 0, 0, 0.40, 0.26, 0.5, 4.5, 8, 0.05, false); box(mb, 'met', -0.5, -0.5, 4.5, 0.5, 0.5, 4.58); box(mb, 'metD', -0.34, -0.34, 4.58, 0.34, 0.34, 4.9, 0.03); for (const s of [-1, 1]) { bar(mb, 'metD', [s * 0.48, -0.48, 4.72], [s * 0.48, 0.48, 4.72], 0.016); bar(mb, 'metD', [-0.48, s * 0.48, 4.72], [0.48, s * 0.48, 4.72], 0.016); }
    for (const [x, y, z, a] of [[0.40, 0, 3.4, 0], [-0.38, 0.1, 3.9, 1], [0, 0.42, 2.9, 2]]) { const q = a === 0 ? [x + 0.1, y, z] : a === 1 ? [x - 0.1, y, z] : [x, y + 0.1, z]; tube(mb, 'white', [x, y, z], q, 0.05, 0.22, 14); } lattice(mb, 0, 0.2, 0.13, 0.05, 4.9, 9.0, 10, 0.03, true); tube(mb, 'metL', [0, 0.2, 9.0], [0, 0.2, 9.98], 0.025, 0.01, 6); ball(mb, 'lampR', 0, 0.2, 9.98, 0.05, 6, 8); box(mb, 'lampR', -0.16, 0.06, 6.95, -0.10, 0.12, 7.0); return mb;
  }
  // 19: water tower ±0.5 to 4.48
  function buildTankTower() {
    const mb = New(); base(mb, -0.5, -0.5, 0.5, 0.5, 'con'); lattice(mb, 0, 0, 0.44, 0.34, 0, 3.0, 5, 0.055, false); tube(mb, 'metD', [0, 0, 0], [0, 0, 3.1], 0.07, 0.07, 8); tube(mb, 'met', [0, 0, 3.0], [0, 0, 3.2], 0.36, 0.5, 18); tube(mb, 'metL', [0, 0, 3.2], [0, 0, 4.05], 0.5, 0.5, 18); tube(mb, 'red', [0, 0, 3.55], [0, 0, 3.72], 0.506, 0.506, 18); tube(mb, 'met', [0, 0, 4.05], [0, 0, 4.36], 0.53, 0.10, 18); tube(mb, 'metD', [0, 0, 4.36], [0, 0, 4.48], 0.05, 0.05, 6); ring(mb, 'metD', 0, 0, 3.22, 0.58, 0.02, 20); bar(mb, 'metD', [0.52, 0, 0], [0.52, 0, 4.0], 0.03); ball(mb, 'lampR', 0, 0, 4.52, 0.045, 6, 8); return mb;
  }
  // 20, 21: elevated link ±1 along the run x ±0.5, z 1.99..2.99: an enclosed transit tube on pylons. 20 = along map x
  function buildLink(alongY) {
    const mb = New(), Q = (a, b) => (alongY ? [b, a] : [a, b]), bx = (m, a0, b0, z0, a1, b1, z1, t, u) => { if (alongY) box(mb, m, b0, a0, z0, b1, a1, z1, u === undefined ? t : u, t); else box(mb, m, a0, b0, z0, a1, b1, z1, t, u); };
    bx('con', -0.26, -0.34, -0.75, 0.26, 0.34, 0.10, 0.04); bx('con', -0.13, -0.20, 0.10, 0.13, 0.20, 1.80, 0.03, -0.0); bx('con', -0.16, -0.46, 1.78, 0.16, 0.46, 2.0, 0.0, 0.0); for (const s of [-1, 1]) bar(mb, 'met', [...Q(0, s * 0.16), 1.45], [...Q(0, s * 0.43), 1.85], 0.07);
    bx('met', -1, -0.46, 1.99, 1, 0.46, 2.14, 0, 0); bx('metL', -1, -0.48, 2.14, 1, 0.48, 2.34, 0, 0.02); bx('glassD', -1, -0.455, 2.34, 1, 0.455, 2.66, 0, 0.02); bx('metL', -1, -0.48, 2.66, 1, 0.48, 2.90, 0, 0.16); bx('metD', -1, -0.18, 2.90, 1, 0.18, 2.97, 0, 0.03);
    for (const a of [-0.98, -0.5, 0, 0.5, 0.92]) { for (const s of [-1, 1]) bar(mb, 'metD', [...Q(a + 0.03, s * 0.475), 2.14], [...Q(a + 0.03, s * 0.45), 2.70], 0.05); } for (const s of [-1, 1]) bar(mb, 'lampC', [...Q(-1, s * 0.487), 2.22], [...Q(1, s * 0.487), 2.22], 0.018); bx('lampA', -0.05, -0.05, 2.97, 0.05, 0.05, 3.0); return mb;
  }
  // geodesic dome: radius rad, squashed to height h, floor z0; returns lattice + glass
  function dome(mb, rad, h, z0, nA, nL, w) {
    const pt = (i, j, k) => { const f = (j / nL) * Math.PI * 0.5, a = (i + (j % 2) * 0.5) / nA * Math.PI * 2, R = rad * k; return [Math.cos(a) * Math.cos(f) * R, Math.sin(a) * Math.cos(f) * R, z0 + Math.sin(f) * h * k]; };
    for (let j = 0; j < nL; j++) for (let i = 0; i < nA; i++) {
      const o = j % 2, A = [i, j], B = [i + 1, j], C = [o ? i + 1 : i, j + 1], D = [o ? i : i - 1, j + 1]; mat(mb, 'glass');
      const tri = (p, q, r) => { const a = P(...pt(p[0], p[1], 1)), b = P(...pt(q[0], q[1], 1)), c = P(...pt(r[0], r[1], 1)), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], g = [a[0] + b[0] + c[0], a[1] + b[1] + c[1] - 3 * z0 * K + 1, a[2] + b[2] + c[2]]; if (Math.hypot(...n) < 1e-6) return; if (n[0] * g[0] + n[1] * g[1] + n[2] * g[2] > 0) mb.addTriangle(a, b, c); else mb.addTriangle(a, c, b); };
      tri(A, B, C); if (j < nL - 1) tri(A, C, D); bar(mb, 'metL', pt(A[0], A[1], 1.008), pt(B[0], B[1], 1.008), w); bar(mb, 'metL', pt(A[0], A[1], 1.008), pt(C[0], C[1], 1.008), w); if (j < nL - 1) bar(mb, 'metL', pt(A[0], A[1], 1.008), pt(D[0], D[1], 1.008), w);
    }
  }
  // 22: habitat dome: ±2 to 2.4, top to 2.99, four annexes out to ±2.99 (z 2) and porches to ±3.7 (z 1.5)
  function buildDome() {
    const mb = New(); tube(mb, 'conD', [0, 0, -0.75], [0, 0, 0.10], 3.15, 3.05, 28); tube(mb, 'con', [0, 0, 0.1], [0, 0, 0.75], 2.45, 2.35, 28, false); tube(mb, 'metL', [0, 0, 0.75], [0, 0, 0.86], 2.42, 2.36, 28); dome(mb, 2.34, 2.12, 0.84, 14, 5, 0.05); tube(mb, 'met', [0, 0, 2.88], [0, 0, 3.02], 0.34, 0.2, 12); ball(mb, 'lampR', 0, 0, 3.06, 0.05, 6, 8);
    for (let i = 0; i < 4; i++) { const c = [1, 0, -1, 0][i], s = [0, 1, 0, -1][i], r = (a0, b0, a1, b1) => { const x = [a0 * c - b0 * s, a1 * c - b1 * s], y = [a0 * s + b0 * c, a1 * s + b1 * c]; return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; }; let q = r(1.95, -1.35, 2.98, 1.35); box(mb, 'con', q[0], q[1], 0, q[2], q[3], 1.55, 0.04); box(mb, 'metL', q[0], q[1], 1.55, q[2], q[3], 1.95, 0.22); q = r(2.9, -0.8, 3.7, 0.8); box(mb, 'con', q[0], q[1], 0, q[2], q[3], 1.35, 0.06); box(mb, 'met', q[0] - 0.02, q[1] - 0.02, 1.3, q[2] + 0.02, q[3] + 0.02, 1.48, 0.08); q = r(3.68, -0.4, 3.72, 0.4); box(mb, 'metD', q[0], q[1], 0.05, q[2], q[3], 0.95); q = r(3.715, -0.3, 3.73, 0.3); box(mb, 'lampW', q[0], q[1], 0.06, q[2], q[3], 0.5); q = r(3.715, -0.36, 3.73, 0.36); box(mb, 'lampC', q[0], q[1], 0.86, q[2], q[3], 0.92); for (const t of [-0.9, 0.9]) { q = r(2.975, t - 0.22, 2.99, t + 0.22); box(mb, 'lampA', q[0], q[1], 0.85, q[2], q[3], 1.05); } }
    tube(mb, 'metD', [0, 0, 0.1], [0, 0, 1.2], 0.5, 0.3, 12); ball(mb, 'plasma', 0, 0, 1.55, 0.4, 10, 14); for (let i = 0; i < 5; i++) { const a = i * 1.256 + 0.3, x = Math.cos(a) * 1.35, y = Math.sin(a) * 1.35; box(mb, 'fac', x - 0.25, y - 0.25, 0.1, x + 0.25, y + 0.25, 0.9 + 0.35 * (i % 3)); } return mb;
  }
  // 24: small dome ±1 x 1.5
  function buildDomeS() { const mb = New(); tube(mb, 'con', [0, 0, -0.75], [0, 0, 0.35], 1.0, 0.96, 18); tube(mb, 'metL', [0, 0, 0.35], [0, 0, 0.42], 0.97, 0.94, 18); dome(mb, 0.93, 1.02, 0.41, 10, 4, 0.032); tube(mb, 'met', [0, 0, 1.40], [0, 0, 1.5], 0.14, 0.08, 10); tube(mb, 'metD', [0, 0, 0.35], [0, 0, 0.7], 0.3, 0.2, 10); ball(mb, 'plasma', 0, 0, 0.86, 0.19, 8, 12); box(mb, 'con', -0.24, -1.05, 0, 0.24, -0.7, 0.55, 0.03); box(mb, 'lampW', -0.13, -1.06, 0.05, 0.13, -1.05, 0.36); box(mb, 'lampC', -0.16, -1.06, 0.40, 0.16, -1.05, 0.43); return mb; }
  // 23 tree ±0.5 x 2.5; 25 big tree: trunk to 1.06, crown ±0.65 to 2.9; 34 tall tree: crown ±0.6 from 0.56 to 3.96
  function buildTree(kind) {
    const mb = New(), R = SF.ag.mulberry32({ TREE: 23, BIG_TREE: 25, TALL_TREE: 34 }[kind] || 1);
    const blob = (x, y, z, r, sy, m) => {
      mat(mb, m); const g = [], la = 6, lo = 8, c = P(x, y, z); for (let j = 0; j <= la; j++) { const f = j / la * Math.PI, row = []; for (let i = 0; i <= lo; i++) { const a = (i % lo) / lo * Math.PI * 2 + (j % 2) * 0.35, k = j === 0 || j === la ? 1 : 0.80 + R() * 0.40, nx = Math.cos(a) * Math.sin(f), ny = Math.cos(f), nz = Math.sin(a) * Math.sin(f); if (i === lo) { row.push(row[0]); continue; } row.push(mb._addVertex(c[0] + nx * r * K * k, c[1] + ny * r * K * sy * k, c[2] + nz * r * K * k, nx, ny + 0.25, nz, i / lo, j / la)); } g.push(row); }
      for (let j = 0; j < la; j++) for (let i = 0; i < lo; i++) { const a = g[j][i], b = g[j][i + 1], d = g[j + 1][i], e = g[j + 1][i + 1]; if (j > 0) mb.indices.push(a, b, e); if (j < la - 1) mb.indices.push(a, e, d); }
    };
    if (kind === 'TALL_TREE') { tube(mb, 'bark', [0, 0, -0.4], [0, 0, 3.0], 0.085, 0.03, 7, false); for (let i = 0; i < 9; i++) { const t = i / 8, z = 0.72 + t * 2.95, r = 0.56 * (1 - t * 0.80); blob((R() - 0.5) * 0.10, (R() - 0.5) * 0.10, z, r, 0.62, i % 3 ? 'leafD' : 'leaf'); } }
    else { const big = kind === 'BIG_TREE', h = big ? 1.15 : 0.95; tube(mb, 'bark', [0, 0, -0.4], [0.02, 0, h], 0.12, 0.08, 8, false); for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.4; tube(mb, 'bark', [0.02, 0, h - 0.1], [Math.cos(a) * 0.36, Math.sin(a) * 0.34, h + 0.55], 0.05, 0.02, 5, false); } const n = big ? 11 : 9, z0 = big ? 1.45 : 1.15, z1 = big ? 2.75 : 2.25; for (let i = 0; i < n; i++) { const a = i * 2.4, q = i === 0 ? 0 : 0.36 * Math.sqrt(R() * 0.6 + 0.4), z = z0 + (z1 - z0) * R(); blob(Math.cos(a) * q, Math.sin(a) * q, i === 0 ? (z0 + z1) / 2 + 0.22 : z, i === 0 ? 0.46 : 0.24 + R() * 0.15, 0.82, i % 3 ? 'leaf' : 'leafD'); } }
    return mb;
  }
  // 26: radar mast ±0.5 x 3.59 (the dish turns)
  function buildRadarBase() { const mb = New(); base(mb, -0.5, -0.5, 0.5, 0.5, 'con'); box(mb, 'con', -0.48, -0.48, 0, 0.48, 0.48, 0.62, 0.06); door(mb, 0, -0.46, 0.22, 0.28, -1); box(mb, 'lampA', 0.1, 0.44, 0.34, 0.34, 0.455, 0.44); tube(mb, 'con', [0, 0, 0.6], [0, 0, 2.3], 0.26, 0.18, 10); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; bar(mb, 'met', [Math.cos(a) * 0.56, Math.sin(a) * 0.56, 0.55], [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 1.9], 0.05); } tube(mb, 'met', [0, 0, 2.3], [0, 0, 2.42], 0.42, 0.42, 14); ring(mb, 'metD', 0, 0, 2.56, 0.42, 0.012, 18); box(mb, 'lampR', 0.36, -0.02, 2.42, 0.40, 0.02, 2.48); return mb; }
  function buildRadarDish() {
    const mb = New(); tube(mb, 'metD', [0, 0, 2.42], [0, 0, 2.62], 0.16, 0.14, 12); box(mb, 'met', -0.10, -0.12, 2.6, 0.10, 0.14, 2.95, 0.02); const n = 18, L = 4, f = (r) => r * r * 0.55, pt = (i, j, o) => { const a = i / n * Math.PI * 2, r = 0.56 * j / L; return [Math.cos(a) * r * 1.18, 0.18 + f(r) + o, 3.02 + Math.sin(a) * r * 0.95]; };
    for (let j = 0; j < L; j++) for (let i = 0; i < n; i++) { mat(mb, 'white'); mb.addOrientedQuad(P(...pt(i, j, 0)), P(...pt(i + 1, j, 0)), P(...pt(i + 1, j + 1, 0)), P(...pt(i, j + 1, 0)), [0, 0, 1], 0.2, 0.2); mat(mb, 'met'); mb.addOrientedQuad(P(...pt(i, j, -0.02)), P(...pt(i + 1, j, -0.02)), P(...pt(i + 1, j + 1, -0.02)), P(...pt(i, j + 1, -0.02)), [0, 0, -1], 0.2, 0.2); }
    for (const a of [0.5, 2.6, 4.7]) bar(mb, 'metD', [Math.cos(a) * 0.42, 0.30, 3.02 + Math.sin(a) * 0.36], [0, 0.74, 3.02], 0.02); ball(mb, 'metD', 0, 0.76, 3.02, 0.05, 6, 8); box(mb, 'lampR', -0.02, 0.22, 3.57, 0.02, 0.26, 3.61); return mb;
  }
  // 27..33: twin pipeline, half width 0.5, z 0.47..1.0. d = direction of the arm(s); ends turn down into the ground
  const PZ = 0.74, PR = 0.185, PO = 0.25;
  function pipes(mb, ax, a0, a1) { for (const s of [-1, 1]) { const o = s * PO, p = ax ? [o, a0, PZ] : [a0, o, PZ], q = ax ? [o, a1, PZ] : [a1, o, PZ]; tube(mb, s > 0 ? 'metL' : 'rust', p, q, PR, PR, 12, false); for (const a of [a0 + 0.07, (a0 + a1) / 2, a1 - 0.07]) { const u = ax ? [o, a - 0.035, PZ] : [a - 0.035, o, PZ], v = ax ? [o, a + 0.035, PZ] : [a + 0.035, o, PZ]; tube(mb, 'metD', u, v, PR + 0.045, PR + 0.045, 12); } } }
  function trestle(mb, ax, a) { const X = (u, v) => (ax ? [v, u] : [u, v]); for (const s of [-1, 1]) { bar(mb, 'con', [...X(a, s * 0.42), -0.6], [...X(a, s * 0.40), 0.52], 0.09); } bar(mb, 'con', [...X(a, -0.5), 0.50], [...X(a, 0.5), 0.50], 0.11); }
  function buildPipeRun(ax) { const mb = New(); pipes(mb, ax, -1, 1); trestle(mb, ax, -0.5); trestle(mb, ax, 0.5); return mb; }
  function buildPipeEnd(ax, dir) { // the arm runs to -dir, the riser stands at +dir * 0.25
    const mb = New(); pipes(mb, ax, dir > 0 ? -1 : -0.25, dir > 0 ? 0.25 : 1); trestle(mb, ax, -dir * 0.6); for (const s of [-1, 1]) { const p = ax ? [s * PO, dir * 0.25] : [dir * 0.25, s * PO]; tube(mb, s > 0 ? 'metL' : 'rust', [...p, -0.6], [...p, PZ], PR, PR, 12, false); ball(mb, s > 0 ? 'metL' : 'rust', p[0], p[1], PZ, PR * 1.02, 8, 12); tube(mb, 'metD', [...p, 0.16], [...p, 0.24], PR + 0.05, PR + 0.05, 12); }
    const c = ax ? [0, dir * 0.25] : [dir * 0.25, 0]; box(mb, 'con', c[0] - (ax ? 0.52 : 0.28), c[1] - (ax ? 0.28 : 0.52), -0.6, c[0] + (ax ? 0.52 : 0.28), c[1] + (ax ? 0.28 : 0.52), 0.10, 0.03); return mb;
  }
  function buildPipeCross() { const mb = New(); pipes(mb, false, -1, 1); pipes(mb, true, -1, 1); box(mb, 'con', -0.5, -0.5, -0.6, 0.5, 0.5, 0.36, 0.04); box(mb, 'met', -0.44, -0.44, 0.36, 0.44, 0.44, 0.98, 0.04); box(mb, 'yel', -0.42, -0.42, 0.84, 0.42, 0.42, 0.88); tube(mb, 'metD', [0, 0, 0.98], [0, 0, 1.16], 0.03, 0.03, 6); ring(mb, 'red', 0, 0, 1.16, 0.15, 0.018, 16); for (const a of [-0.8, 0.8]) { trestle(mb, false, a); trestle(mb, true, a); } box(mb, 'lampC', 0.28, 0.28, 0.98, 0.34, 0.34, 1.02); return mb; }
  // 35..38: wrecks. w x d footprint (half), h the box height: a broken shell, slabs, girders
  function buildRubble(w, d, h, seed) {
    const mb = New(), R = SF.ag.mulberry32(seed), q = () => R() * 2 - 1; box(mb, 'char', -w, -d, -0.7, w, d, 0.05, 0.04);
    for (let i = 0, n = Math.round(6 + w * d * 5); i < n; i++) { const s = 0.10 + R() * 0.26 * Math.min(1.4, w), x = q() * (w - s), y = q() * (d - s), z = R() * h * 0.28, p = P(x, y, z); mat(mb, R() < 0.3 ? 'conD' : 'char'); mb.uvScale = [0.2, 0.2]; mb.push().translate(p[0], p[1], p[2]).rotateY(R() * 6.3).rotateX(q() * 0.7).rotateZ(q() * 0.7).addBox(s * 2 * K, s * (0.35 + R() * 0.8) * K, s * (0.7 + R() * 1.4) * K).pop(); mb.uvScale = [1, 1]; }
    const wall = (x0, y0, x1, y1, n) => { for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, z = h * (0.25 + 0.75 * R()) * (R() < 0.2 ? 0.2 : 1), xa = x0 + (x1 - x0) * a, xb = x0 + (x1 - x0) * b, ya = y0 + (y1 - y0) * a, yb = y0 + (y1 - y0) * b, t = 0.045; box(mb, R() < 0.5 ? 'fac' : 'char', Math.min(xa, xb) - (xa === xb ? t : 0), Math.min(ya, yb) - (ya === yb ? t : 0), 0, Math.max(xa, xb) + (xa === xb ? t : 0), Math.max(ya, yb) + (ya === yb ? t : 0), z); if (R() < 0.5) bar(mb, 'rebar', [xa, ya, z - 0.05], [xa + q() * 0.12, ya + q() * 0.12, z + 0.12 + R() * 0.2], 0.018); } };
    const a = w * 0.86, b = d * 0.86, m = Math.max(3, Math.round(w * 5)), k = Math.max(3, Math.round(d * 5)); wall(-a, -b, a, -b, m); wall(-a, -b, -a, b, k); if (w > 0.6) wall(a, b * 0.1, a, b, Math.ceil(k / 2)); for (let i = 0; i < 5; i++) { const x = q() * a * 0.8, y = q() * b * 0.8; bar(mb, 'rust', [x, y, 0], [x + q() * 0.4 * w, y + q() * 0.4 * d, h * (0.5 + R() * 0.6)], 0.045); } return mb;
  }
  // rubble chunk (sf_fx.js, sf_debris_view.js): a broken slab about 1 unit across
  function buildChunk() {
    const mb = New(), R = SF.ag.mulberry32(4), v = []; mat(mb, [0.46, 0.44, 0.41, 1, 0, 0.9, 0, 5]); for (let i = 0; i < 8; i++) v.push([((i & 1) ? 1 : -1) * (0.42 + R() * 0.28), ((i & 2) ? 1 : -1) * (0.24 + R() * 0.22), ((i & 4) ? 1 : -1) * (0.38 + R() * 0.3)]);
    for (const [a, b, c, d] of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) { const m = [v[a], v[b], v[c], v[d]], o = [0, 1, 2].map((i) => m[0][i] + m[1][i] + m[2][i] + m[3][i]); const tri = (p, q, r) => { const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], w = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], uv = [[0, 0], [0.2, 0], [0.2, 0.2]]; if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] > 0) mb.addTriangle(p, q, r, ...uv); else mb.addTriangle(p, r, q, ...uv); }; tri(m[0], m[1], m[2]); tri(m[0], m[2], m[3]); } return mb;
  }
  // any object of another graphics set: its decoded collision boxes as massing, dressed by size and box colour
  function buildAuto(boxes) {
    const mb = New(), P24 = 16777216; let k = 0;
    for (const b of boxes) {
      const x = [b[4], b[7]].map((v) => v / P24).sort((p, q) => p - q), y = [b[5], b[8]].map((v) => v / P24).sort((p, q) => p - q), z = [b[6], b[9]].map((v) => v / P24).sort((p, q) => p - q), w = x[1] - x[0], d = y[1] - y[0], h = z[1] - z[0]; if (w < 0.02 || d < 0.02 || h < 0.02) continue; k++;
      const c = b[1] % 5, m = h > 1.4 && w > 0.7 ? (c & 1 ? 'fac' : 'facD') : ['con', 'met', 'conL', 'olive', 'metD'][c], t = Math.min(0.08, w * 0.08, d * 0.08); if (z[0] < 0.15) base(mb, x[0], y[0], x[1], y[1]);
      box(mb, m, x[0], y[0], z[0], x[1], y[1], z[1] - Math.min(0.10, h * 0.2), t * 0.4); box(mb, 'con', x[0], y[0], z[1] - Math.min(0.10, h * 0.2), x[1], y[1], z[1], t); if (w > 0.9 && d > 0.9 && boxes.length < 7) roof(mb, b[1] * 7 + k, x[0] + 0.06, y[0] + 0.06, x[1] - 0.06, y[1] - 0.06, z[1], 3, 0.14); if (h > 0.5) box(mb, c & 1 ? 'lampC' : 'lampA', x[0] + w * 0.3, y[0] - 0.006, z[0] + h * 0.62, x[0] + w * 0.7, y[0], z[0] + h * 0.62 + 0.04);
    }
    return k ? mb : null;
  }
  function buildNeutralBlock() { const mb = New(); base(mb, -0.5, -0.5, 0.5, 0.5); box(mb, 'fac', -0.45, -0.45, 0, 0.45, 0.45, 0.95); box(mb, 'con', -0.5, -0.5, 0.95, 0.5, 0.5, 1.05, 0.03); roof(mb, 3, -0.45, -0.45, 0.45, 0.45, 1.05, 3, 0.12); return mb; }

  // ---------------------------------------------------------------------------------------------------------
  SF.buildingModels = {
    GUN: buildGun, SUB: buildSub, SAM: buildSam, HANGAR: buildHangar, TALL_HANGAR: buildTallHangar, ARCH: buildArch, OFFICE: buildOffice,
    PYRAMID_OUTER: buildPyramidOuter, PYRAMID_CORE: buildPyramidCore, NEEDLE: buildNeedle, SKYSCRAPER: buildSkyscraper, SAUCER: buildSaucer, FACTORY1: buildFactory1, FACTORY2: buildFactory2,
    BLOCK_TOWER: buildBlockTower, COMMS_TOWER: buildCommsTower, TANK_TOWER: buildTankTower, LINK: buildLink, DOME: buildDome, DOME_S: buildDomeS, TREE: buildTree,
    RADAR_BASE: buildRadarBase, RADAR_DISH: buildRadarDish, PIPE_CROSS: buildPipeCross, PIPE_RUN: buildPipeRun, PIPE_END: buildPipeEnd, RUBBLE: buildRubble, DEBRIS_SHARD: buildChunk, BLOCK: buildNeutralBlock,
  };
  SF.autoModel = buildAuto;
  // the helpers, for the other graphics sets' models (sf_models_sets.js)
  SF.modelKit = { K, P, M, mat, box, bar, tube, ball, ring, base, roof, door, dome, New, tree: buildTree, rubble: buildRubble };

  // model key -> parts; a part is SF.buildingModels[build](...args); spin = yaw speed in rad/s (invented); wreck =
  // drawn burnt from the start
  SF.MODEL_SCALE = 0.5;   // 16 model units = 1 cell = 8 scene units
  const part = (build, ...args) => ({ build, args }), one = (build, ...args) => ({ parts: [part(build, ...args)] }), wreck = (...a) => ({ parts: [part('RUBBLE', ...a)], wreck: true });
  SF.MODELS = {
    GUN1: one('GUN', 1), GUN2: one('GUN', 2), SUB: one('SUB'), SAM2: one('SAM', 2), SAM3: one('SAM', 3), SAM4: one('SAM', 4), HANGAR: one('HANGAR'), TALL_HANGAR: one('TALL_HANGAR'),
    ARCH: one('ARCH'), OFFICE: one('OFFICE'), PYRAMID: { parts: [part('PYRAMID_OUTER'), { build: 'PYRAMID_CORE', args: [], spin: 0.25 }] }, NEEDLE: one('NEEDLE'), SKYSCRAPER: one('SKYSCRAPER'), SAUCER: one('SAUCER'),
    FACTORY1: one('FACTORY1'), FACTORY2: one('FACTORY2'), BLOCK_TOWER: one('BLOCK_TOWER'), COMMS_TOWER: one('COMMS_TOWER'), TANK_TOWER: one('TANK_TOWER'), LINK_X: one('LINK', false), LINK_Y: one('LINK', true),
    DOME: one('DOME'), DOME_S: one('DOME_S'), TREE: one('TREE', 'TREE'), BIG_TREE: one('TREE', 'BIG_TREE'), TALL_TREE: one('TREE', 'TALL_TREE'), RADAR: { parts: [part('RADAR_BASE'), { build: 'RADAR_DISH', args: [], spin: 0.9 }] },
    PIPE_X: one('PIPE_CROSS'), PIPE_1: one('PIPE_RUN', false), PIPE_2: one('PIPE_RUN', true), PIPE_B11: one('PIPE_END', false, 1), PIPE_B12: one('PIPE_END', false, -1), PIPE_B21: one('PIPE_END', true, 1), PIPE_B22: one('PIPE_END', true, -1),
    RUBBLE_M: wreck(1.0, 1.0, 1.3, 35), RUBBLE_L: wreck(2.0, 1.0, 0.85, 36), RUBBLE: wreck(2.0, 1.8, 0.75, 37), RUBBLE_S: wreck(0.5, 0.5, 0.45, 38), BLOCK: one('BLOCK'),
  };

  // EL_* object ids (Graphics_Set.h, Earth land set; docs/01-world-and-maps.md). Index = P_MAP id.
  SF.EL_NAMES = [null,
    'GUN1', 'GUN2', 'SUB', 'SAM_BASE1', 'SAM_BASE2', 'SAM_BASE3', 'HANGER', 'TALL_HANG',            // 1..8
    'ARCH_TOWER', 'B_OFFICE', 'PYRAMID', 'MEGATOWER2', 'T_OFFICE', 'MEGATOWER', 'FACTORY1',         // 9..15
    'FACTORY2', 'L_TOWER2', 'TOWER1', 'TOWER3', 'LINK1', 'LINK2', 'DOME', 'TREE', 'DOME_S',         // 16..24
    'BIG_TREE', 'RADAR_BASE', 'X_PIPE', 'B_PIPE1_1', 'B_PIPE1_2', 'PIPE1', 'B_PIPE2_1',             // 25..31
    'B_PIPE2_2', 'PIPE2', 'TALL_TREE', 'DESTROYED_MEDIUM', 'DESTROYED_LONG', 'DESTROYED_BIG',       // 32..37
    'DESTROYED_SMALL'];                                                                              // 38
  SF.EL_MODEL = [null,
    'GUN1', 'GUN2', 'SUB', 'SAM2', 'SAM3', 'SAM4', 'HANGAR', 'TALL_HANGAR',
    'ARCH', 'OFFICE', 'PYRAMID', 'NEEDLE', 'SKYSCRAPER', 'SAUCER', 'FACTORY1',
    'FACTORY2', 'BLOCK_TOWER', 'COMMS_TOWER', 'TANK_TOWER', 'LINK_X', 'LINK_Y', 'DOME', 'TREE', 'DOME_S',
    'BIG_TREE', 'RADAR', 'PIPE_X', 'PIPE_B11', 'PIPE_B12', 'PIPE_1', 'PIPE_B21',
    'PIPE_B22', 'PIPE_2', 'TALL_TREE', 'RUBBLE_M', 'RUBBLE_L', 'RUBBLE', 'RUBBLE_S'];
})(window.SF = window.SF || {});
