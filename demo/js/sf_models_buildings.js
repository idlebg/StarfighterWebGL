// sf_models_buildings.js — models for the P_MAP objects, built on the original's decoded collision boxes
// (demo/data/graphics_EARTH.js statics[id].boxes, T-022): what you see is what a laser hits. Extents in the comments are
// those boxes, in cells, map axes (x, y, z up). Everything else (material, windows, greebles) is invented look.
// Since the run "everything finer, then space" every world has models of its own (sf_models_earth.js, _city, _sea, _ice, _chem, _warrior, _death, _space): they take over
// their keys in SF.MODELS. Here is what is still in use of the first set: the arch and the trees, massing from boxes (AUTO, for an object without a model), the plain block,
// the small kit of boxes that sf_models_sets.js builds on, and the names of the Earth land set.
// Builders return an unscaled SF.MeshBuilder in "model units": 16 per cell; SF.MODEL_SCALE (0.5) goes into toGeometry().
// Texture ids: 0 none, 1 facade, 2 glass, 3 plating, 5 concrete, 6 foliage (sf_textures.js, sf_gfx.js MODEL_FS), 7 to 11 the other planets' (sf_models_sets.js).
(function (SF) {
  'use strict';
  const K = 16;                                    // model units per cell
  const P = (x, y, z) => [-x * K, z * K, y * K];   // map cells -> model space (scene X = -x, Y = z, Z = y)

  // material presets: [r, g, b, a, emissive, rough, glass, texture] (colours sRGB)
  const M = {
    con: [0.56, 0.545, 0.515, 1, 0, 0.88, 0, 5], conD: [0.40, 0.39, 0.375, 1, 0, 0.9, 0, 5], conL: [0.68, 0.665, 0.63, 1, 0, 0.85, 0, 5],
    fac: [0.54, 0.535, 0.525, 1, 0, 0.8, 0, 1], facD: [0.40, 0.42, 0.46, 1, 0, 0.75, 0, 1],
    met: [0.47, 0.48, 0.49, 1, 0, 0.5, 0, 3], metD: [0.25, 0.26, 0.28, 1, 0, 0.5, 0, 3], metL: [0.66, 0.67, 0.67, 1, 0, 0.45, 0, 3],
    olive: [0.36, 0.385, 0.27, 1, 0, 0.6, 0, 3],
    glassD: [0.16, 0.24, 0.30, 1, 0, 0.07, 1, 2],
    lampA: [1.0, 0.62, 0.22, 1, 1.5, 0.3, 0, 0], lampR: [1.0, 0.10, 0.07, 1, 2.2, 0.3, 0, 0], lampC: [0.25, 0.80, 1.0, 1, 1.5, 0.3, 0, 0], lampW: [1.0, 0.88, 0.66, 1, 1.7, 0.3, 0, 0],
    plasma: [0.16, 0.50, 1.0, 1, 3.0, 0.1, 0, 0], leaf: [0.25, 0.345, 0.14, 1, 0, 0.9, 0, 6], leafD: [0.17, 0.265, 0.12, 1, 0, 0.9, 0, 6], bark: [0.29, 0.21, 0.145, 1, 0, 0.95, 0, 0],

  };
  function mat(mb, m) { const q = typeof m === 'string' ? M[m] : m; mb.setMaterial(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], 1, 1); return q[7]; }
  const TILE = { 1: [2, 4], 2: [1.5, 1.5], 3: [1.5, 1.5], 5: [3, 3], 7: [2, 2], 8: [1.6, 1.6], 9: [2, 2], 10: [2, 2], 11: [2, 2] };   // cells per texture repeat (u, v)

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

  // 9: arch: legs x ±(1..2) x y ±1 to 4.24, bridge to 5.23
  function buildArch() {
    const mb = New(); base(mb, -2, -1, 2, 1);
    for (const s of [-1, 1]) { const a = s < 0 ? -1.99 : 0.98; box(mb, 'fac', a + 0.04, -0.95, 0, a + 0.97, 0.95, 4.26); for (const y of [-1, 0.86]) { box(mb, 'con', a, y, 0, a + 0.14, y + 0.14, 4.3); box(mb, 'con', a + 0.87, y, 0, a + 1.01, y + 0.14, 4.3); } door(mb, a + 0.5, -0.95, 0.35, 0.34, -1); door(mb, a + 0.5, 0.95, 0.35, 0.34, 1); bar(mb, 'met', [s * 1.0, -0.8, 3.45], [s * 0.35, -0.8, 4.26], 0.12); bar(mb, 'met', [s * 1.0, 0.8, 3.45], [s * 0.35, 0.8, 4.26], 0.12); }
    box(mb, 'con', -2.0, -1.0, 4.24, 1.99, 1.0, 4.42); box(mb, 'glassD', -1.95, -0.95, 4.42, 1.94, 0.95, 4.82); box(mb, 'con', -2.0, -1.0, 4.82, 1.99, 1.0, 5.14, 0.06); for (let i = 0; i < 9; i++) for (const y of [-0.97, 0.93]) box(mb, 'con', -1.92 + i * 0.46, y, 4.4, -1.86 + i * 0.46, y + 0.04, 4.84);
    for (let i = 0; i < 4; i++) box(mb, 'lampC', -1.6 + i * 0.92, -0.99, 4.30, -1.1 + i * 0.92, -0.985, 4.34); box(mb, 'lampA', -0.8, -1.02, 4.21, 0.8, 1.02, 4.24);
    roof(mb, 9, -1.9, -0.9, 1.9, 0.9, 5.14, 9, 0.16); return mb;
  }
  // 23 tree ±0.5 x 2.5; 25 big tree: trunk to 1.06, crown ±0.65 to 2.9; 34 tall tree: crown ±0.6 from 0.56 to 3.96
  function buildTree(kind) {
    const mb = New(), R = SF.ag.mulberry32({ TREE: 23, BIG_TREE: 25, TALL_TREE: 34 }[kind] || 1);
    const blob = (x, y, z, r, sy, m) => {
      mat(mb, m); const g = [], la = 6, lo = 8, sj = mb.lod > 1 ? 2 : 1, si = mb.lod > 2 ? 2 : 1, c = P(x, y, z); for (let j = 0; j <= la; j++) { const f = j / la * Math.PI, row = []; for (let i = 0; i <= lo; i++) { const a = (i % lo) / lo * Math.PI * 2 + (j % 2) * 0.35, k = j === 0 || j === la ? 1 : 0.80 + R() * 0.40, nx = Math.cos(a) * Math.sin(f), ny = Math.cos(f), nz = Math.sin(a) * Math.sin(f); if (i === lo) { row.push(row[0]); continue; } if (j % sj || i % si) { row.push(0); continue; } row.push(mb._addVertex(c[0] + nx * r * K * k, c[1] + ny * r * K * sy * k, c[2] + nz * r * K * k, nx, ny + 0.25, nz, i / lo, j / la)); } g.push(row); }
      for (let j = 0; j < la; j += sj) for (let i = 0; i < lo; i += si) { const a = g[j][i], b = g[j][i + si], d = g[j + sj][i], e = g[j + sj][i + si]; if (j > 0) mb.indices.push(a, b, e); if (j < la - sj) mb.indices.push(a, e, d); }      // far away every other ring, then every other side: the same lumps
    };
    if (kind === 'TALL_TREE') { tube(mb, 'bark', [0, 0, -0.4], [0, 0, 3.0], 0.085, 0.03, 7, false); for (let i = 0; i < 9; i++) { const t = i / 8, z = 0.72 + t * 2.95, r = 0.56 * (1 - t * 0.80); blob((R() - 0.5) * 0.10, (R() - 0.5) * 0.10, z, r, 0.62, i % 3 ? 'leafD' : 'leaf'); } }
    else { const big = kind === 'BIG_TREE', h = big ? 1.15 : 0.95; tube(mb, 'bark', [0, 0, -0.4], [0.02, 0, h], 0.12, 0.08, 8, false); for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.4; tube(mb, 'bark', [0.02, 0, h - 0.1], [Math.cos(a) * 0.36, Math.sin(a) * 0.34, h + 0.55], 0.05, 0.02, 5, false); } const n = big ? 11 : 9, z0 = big ? 1.45 : 1.15, z1 = big ? 2.75 : 2.25; for (let i = 0; i < n; i++) { const a = i * 2.4, q = i === 0 ? 0 : 0.36 * Math.sqrt(R() * 0.6 + 0.4), z = z0 + (z1 - z0) * R(); blob(Math.cos(a) * q, Math.sin(a) * q, i === 0 ? (z0 + z1) / 2 + 0.22 : z, i === 0 ? 0.46 : 0.24 + R() * 0.15, 0.82, i % 3 ? 'leaf' : 'leafD'); } }
    return mb;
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
    ARCH: buildArch, TREE: buildTree, BLOCK: buildNeutralBlock,
  };
  SF.autoModel = buildAuto;
  // the helpers, for the other graphics sets' models (sf_models_sets.js)
  SF.modelKit = { P, M, mat, box, tube, ball, roof, New };

  // model key -> parts; a part is SF.buildingModels[build](...args); spin = yaw speed in rad/s (invented)
  SF.MODEL_SCALE = 0.5;   // 16 model units = 1 cell = 8 scene units
  const part = (build, ...args) => ({ build, args }), one = (build, ...args) => ({ parts: [part(build, ...args)] });
  SF.MODELS = {
    TREE: one('TREE', 'TREE'), BIG_TREE: one('TREE', 'BIG_TREE'), TALL_TREE: one('TREE', 'TALL_TREE'),
    BLOCK: one('BLOCK'),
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
