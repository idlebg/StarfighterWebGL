// sf_models_sets.js — which model stands for which object of each graphics set (SF.SET_NAMES, SF.SET_MODEL; names: Graphics_Set.h), and the few models of the first
// years that are still in use: the space wall, the palm, and the arch in three dresses (skin(): an Earth builder with other materials behind its names, ICE_SKIN,
// CHEM_SKIN, DARK_SKIN). Everything else is in the files of the worlds (sf_models_ice.js, _chem, _warrior, _death, _sea, _city, _space), which take over their keys.
// Every model stands on the original's decoded collision boxes of its own set (demo/data/graphics_<SET>.js statics[id].boxes; tests/art_test.js): what you see is what a
// laser hits. Box extents in the comments are in cells, map axes (x, y, z up). Shapes, materials and details are invented look.
(function (SF) {
  'use strict';
  const { P, M, mat, box, tube, ball, roof, New } = SF.modelKit;

  // set palettes: [r, g, b, a, emissive, rough, glass, texture] (sRGB; textures 1 facade, 2 glass, 3 plating, 5 concrete,
  // 7 dressed stone, 8 roof tiles, 9 machine decks, 10 ribbed cladding, 11 rough stone; 0 and 6 none)
  Object.assign(M, {
    woodD: [0.22, 0.15, 0.09, 1, 0, 0.9, 0, 0],
    palm: [0.22, 0.36, 0.12, 1, 0, 0.85, 0, 6],
    // Chemical: verdigris, rust, pale stained cladding, steel, hazard yellow and black, concrete, three facades, lamps, acid
    cmT: [0.215, 0.325, 0.29, 1, 0, 0.7, 0, 10], cmR: [0.42, 0.21, 0.11, 1, 0, 0.85, 0, 3], cmL: [0.56, 0.54, 0.43, 1, 0, 0.6, 0, 3], cmD: [0.12, 0.125, 0.12, 1, 0, 0.6, 0, 3], cmY: [0.70, 0.49, 0.08, 1, 0, 0.6, 0, 3],
    cmC: [0.38, 0.36, 0.29, 1, 0, 0.9, 0, 5], cmCd: [0.24, 0.23, 0.19, 1, 0, 0.92, 0, 5], cmF: [0.27, 0.335, 0.30, 1, 0, 0.78, 0, 1], cmFr: [0.42, 0.27, 0.18, 1, 0, 0.8, 0, 1], cmFd: [0.18, 0.24, 0.22, 1, 0, 0.7, 0, 1],
    cmLamp: [0.90, 0.95, 0.35, 1, 1.1, 0.3, 0, 0], cmGl: [0.48, 0.62, 0.32, 0.55, 0, 0.07, 1, 2], acid: [0.42, 1.0, 0.10, 1, 1.5, 0.3, 0, 0], acidP: [0.35, 1.0, 0.10, 1, 2.6, 0.1, 0, 0],
    // Ice: ribbed cladding white, blue-grey, orange, dark structure, plating, three facades, warm window, snow, ice
    icW: [0.68, 0.72, 0.77, 1, 0, 0.6, 0, 10], icG: [0.38, 0.45, 0.53, 1, 0, 0.6, 0, 10], icD: [0.27, 0.33, 0.40, 1, 0, 0.7, 0, 3], icO: [0.84, 0.36, 0.09, 1, 0, 0.55, 0, 10], icB: [0.14, 0.18, 0.24, 1, 0, 0.5, 0, 3],
    icF: [0.60, 0.65, 0.71, 1, 0, 0.7, 0, 1], icFb: [0.26, 0.34, 0.44, 1, 0, 0.7, 0, 1], snow: [0.78, 0.84, 0.93, 1, 0, 0.95, 0, 0], ice: [0.52, 0.74, 0.90, 1, 0, 0.12, 0, 0],
    // Darkworld / Plastic: machine decks, plain dark metal, violet steel, dark facade, dim window
    dkH: [0.17, 0.17, 0.21, 1, 0, 0.5, 0, 9], dkD: [0.085, 0.085, 0.11, 1, 0, 0.5, 0, 9], dkP: [0.06, 0.06, 0.075, 1, 0, 0.45, 0, 3], dkM: [0.30, 0.28, 0.36, 1, 0, 0.4, 0, 3], dkF: [0.11, 0.11, 0.145, 1, 0, 0.6, 0, 1], ember: [1.0, 0.30, 0.09, 1, 1.2, 0.3, 0, 0], emberP: [1.0, 0.28, 0.07, 1, 2.4, 0.2, 0, 0], dkGl: [0.40, 0.14, 0.18, 0.5, 0, 0.07, 1, 2],
    neonM: [1.0, 0.25, 0.85, 1, 2.2, 0.3, 0, 0],
    snowS: [0.80, 0.84, 0.90, 1, 0, 0.9, 0, 0], slabC: [0.30, 0.30, 0.26, 1, 0, 0.9, 0, 0], slabW: [0.26, 0.27, 0.16, 1, 0, 0.95, 0, 0], slabD: [0.16, 0.15, 0.18, 1, 0, 0.5, 0, 3],      // floors of the look-set-* scenes
  });
  const H = (n) => SF.ag.mulberry32(n);
  // a box helper that swaps the map axes for objects that run along y
  const along = (mb, alongY) => (m, a0, b0, z0, a1, b1, z1, t) => (alongY ? box(mb, m, b0, a0, z0, b1, a1, z1, t) : box(mb, m, a0, b0, z0, a1, b1, z1, t));
  // a triangle seen from both sides (thin leaves, fins)
  const tri2 = (mb, a, b, c) => { mb.addTriangle(a, b, c); mb.addTriangle(a, c, b); };
  // ===================== more helpers (T-041 5c), for the sets of this file =====================
  // Sides of a wall: 0 = -y, 1 = +x, 2 = +y, 3 = -x. (s, a, u, z): the point of side s at distance a, u along the wall, z up.
  const at = (s, a, u, z) => (s & 1 ? P(a, u, z) : P(u, a, z)), out = (s) => (s === 0 || s === 3 ? -1 : 1);
  // Ice pieces. skin(map, fn): run an Earth builder with other materials behind its names; what it returns is a new mesh
  function skin(map, fn) { const old = {}; for (const k in map) old[k] = M[k]; try { for (const k in map) M[k] = typeof map[k] === 'string' ? M[map[k]] : map[k]; return fn(); } finally { Object.assign(M, old); } }
  // a cap of snow on a roof: a soft edge that hangs over a little, uneven; n points a side (1 = plain)
  function snow(mb, x0, y0, x1, y1, z, h, seed, n) {
    const R = H((seed || 1) * 31 + 5), N = n || 1, o = 0.035, C = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], a = [], b = [], c = [], q = Math.min(h * 1.5, (x1 - x0) * 0.3, (y1 - y0) * 0.3);
    C.forEach((p, s) => { const e = C[(s + 1) % 4]; for (let i = 0; i < N; i++) { const t = i / N, x = p[0] + (e[0] - p[0]) * t, y = p[1] + (e[1] - p[1]) * t, ex = x < x0 + 1e-6 ? -1 : x > x1 - 1e-6 ? 1 : 0, ey = y < y0 + 1e-6 ? -1 : y > y1 - 1e-6 ? 1 : 0;
      a.push(P(x + ex * o, y + ey * o, z - 0.015 - (n ? R() * Math.min(0.11, h * 1.1) : 0.02))); b.push(P(x + ex * o, y + ey * o, z + h * (0.45 + 0.2 * R()))); c.push(P(Math.min(x1 - q, Math.max(x0 + q, x)), Math.min(y1 - q, Math.max(y0 + q, y)), z + h * (0.85 + 0.3 * R()))); } });
    mat(mb, 'snow'); const L = a.length, m = P((x0 + x1) / 2, (y0 + y1) / 2, z + h * 1.08); for (let i = 0; i < L; i++) { const j = (i + 1) % L; mb.addQuad(a[i], a[j], b[j], b[i]); mb.addQuad(b[i], b[j], c[j], c[i]); mb.addTriangle(c[i], c[j], m); } return mb;
  }
  // a drift against the foot of a building: high at the wall, running out over the ground
  function drift(mb, x0, y0, x1, y1, h, seed, n) {
    const R = H((seed || 1) * 17 + 3), N = n || 3, C = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], a = [], b = []; mat(mb, 'snow');
    C.forEach((p, s) => { const e = C[(s + 1) % 4]; for (let i = 0; i < N; i++) { const t = i / N, x = p[0] + (e[0] - p[0]) * t, y = p[1] + (e[1] - p[1]) * t, ex = x < x0 + 1e-6 ? -1 : x > x1 - 1e-6 ? 1 : 0, ey = y < y0 + 1e-6 ? -1 : y > y1 - 1e-6 ? 1 : 0, d = 0.16 + 0.24 * R(); a.push(P(x, y, h * (0.25 + 0.75 * R()))); b.push(P(x + ex * d, y + ey * d, -0.08)); } });
    for (let i = 0; i < a.length; i++) { const j = (i + 1) % a.length; mb.addQuad(b[i], b[j], a[j], a[i]); if (x1 - x0 < 2.2 || y1 - y0 < 2.2) mb.addTriangle(a[i], a[j], P((x0 + x1) / 2, (y0 + y1) / 2, h * 0.6)); } return mb;     // (closed on top: lattice towers show it)
  }
  // icicles along an edge of side s, hanging from z
  function icicles(mb, s, a, u0, u1, z, n, seed, l) {
    const R = H((seed || 1) * 13 + 1); mat(mb, 'ice'); for (let i = 0; i < n; i++) { const u = u0 + (u1 - u0) * (i + 0.15 + 0.7 * R()) / n, w = 0.018 + 0.016 * R(), h = (l || 0.3) * (0.35 + 0.65 * R()), q = a + out(s) * w * 1.3, e = s < 2 ? w : -w, A = at(s, a, u - e, z), B2 = at(s, q, u, z), C = at(s, a, u + e, z), T = at(s, a, u, z - h); mb.addTriangle(T, B2, A); mb.addTriangle(T, C, B2); } return mb;
  }
  const ICE_SKIN = { con: 'icG', conD: 'icD', conL: 'icW', fac: 'icF', facW: 'icF', facD: 'icFb', met: 'icG', metD: 'icB', metL: 'icW', olive: 'icW', rust: 'icO', yel: 'icO', red: 'icO', white: 'icO', hull: 'icB' };
  const iced = (key, ...args) => skin(ICE_SKIN, () => SF.buildingModels[key](...args));
  const CHEM_SKIN = { con: 'cmC', conD: 'cmCd', conL: 'cmL', fac: 'cmF', facW: 'cmFr', facD: 'cmFd', met: 'cmR', metD: 'cmD', metL: 'cmL', olive: 'cmT', rust: 'cmR', yel: 'cmY', red: 'cmY', white: 'cmL', hull: 'cmD', lampA: 'cmLamp', lampW: 'cmLamp', lampC: 'acid', plasma: 'acidP', glass: 'cmGl' };
  const toxed = (key, ...args) => skin(CHEM_SKIN, () => SF.buildingModels[key](...args));
  const DARK_SKIN = { con: 'dkD', conD: 'dkP', conL: 'dkH', fac: 'dkF', facW: 'dkF', facD: 'dkF', met: 'dkM', metD: 'dkP', metL: 'dkM', olive: 'dkH', rust: 'dkP', yel: 'dkM', red: 'dkM', white: 'dkM', hull: 'dkP', lampA: 'ember', lampW: 'ember', lampC: 'neonM', plasma: 'emberP', glass: 'dkGl' };

  const B = {
    // ===================== Earth sea set (ES_*) =====================
    // 20, 21 space wall ±1 x ±0.5 to 1.25 (along x; 21 along y; also CM 27/28, DS 25/26): pylons and a force field
    SPACEWALL(alongY) {
      const mb = New(), bx = along(mb, alongY);
      bx('conD', -1, -0.5, -0.6, 1, 0.5, 0.2, 0.05); for (const a of [-0.85, 0.85]) { bx('metD', a - 0.15, -0.3, 0.2, a + 0.15, 0.3, 1.25, 0.04); bx('lampC', a - 0.17, -0.05, 0.9, a + 0.17, 0.05, 1.1); }
      bx('lampC', -0.7, -0.03, 0.3, 0.7, 0.03, 1.15); for (const z of [0.45, 0.8]) bx('plasma', -0.7, -0.05, z, 0.7, 0.05, z + 0.04); return mb;
    },
    // 25 palm: trunk ±0.12 to 1, crown -0.62..0.75 to 2.99
    PALM() {
      const mb = New(), R = H(25); let x = 0; for (let i = 0; i < 6; i++) { const z = i * 0.42, nx = x + 0.005 * i; tube(mb, i % 2 ? 'bark' : 'woodD', [x, 0, i ? z : -0.4], [nx, 0, z + 0.45], 0.11 - i * 0.008, 0.10 - i * 0.008, 7, false); x = nx; }
      for (let i = 0; i < 8; i++) {
        const a = i * 0.785 + R() * 0.3, l = 0.64 + R() * 0.08, w = 0.16, s = [-Math.sin(a) * w, Math.cos(a) * w]; mat(mb, i % 2 ? 'palm' : 'leafD');
        const p0 = [x + s[0], s[1], 2.55], p1 = [x - s[0], -s[1], 2.55], q = [x + Math.cos(a) * l * 0.5, Math.sin(a) * l * 0.5, 2.95], q0 = [q[0] + s[0], q[1] + s[1], 2.95], q1 = [q[0] - s[0], q[1] - s[1], 2.95], r = [x + Math.cos(a) * l, Math.sin(a) * l, 2.35];
        tri2(mb, P(...p0), P(...q), P(...p1)); tri2(mb, P(...q0), P(...r), P(...q1));
      }
      ball(mb, 'woodD', x, 0, 2.55, 0.14, 5, 7); return mb;
    },

    // ===================== Chemical set (CM_*) =====================
    CM_SKIN(key, ...args) { return toxed(key, ...args); },

    // ===================== Ice set (IC_*): the ids and boxes of the Earth land set =====================
    IC_ARCH() { const mb = iced('ARCH'); drift(mb, -2.0, -1.05, -1.0, 1.05, 0.30, 9); drift(mb, 0.95, -1.05, 2.0, 1.05, 0.30, 10); snow(mb, -1.95, -0.95, 1.95, 0.95, 5.24, 0.16, 13, 4); for (const s of [0, 2]) icicles(mb, s, out(s) * 1.0, -0.95, 0.9, 4.26, 9, s + 2, 0.5); return mb; },

    // ===================== Darkworld / Plastic set (DS_*) =====================
    DK_SKIN(key, ...args) { return skin(DARK_SKIN, () => SF.buildingModels[key](...args)); },
  };
  Object.assign(SF.buildingModels, B);

  // model keys -> parts (SF.MODELS, as the Earth set)
  const one = (build, ...args) => ({ parts: [{ build, args }] });
  Object.assign(SF.MODELS, {
    PALM: one('PALM'),
    CM_WALL_X: one('CM_SKIN', 'SPACEWALL', false), CM_WALL_Y: one('CM_SKIN', 'SPACEWALL', true),
    DK_ARCH: one('DK_SKIN', 'ARCH'), DK_WALL_X: one('DK_SKIN', 'SPACEWALL', false), DK_WALL_Y: one('DK_SKIN', 'SPACEWALL', true),
    IC_ARCH: one('IC_ARCH'),
  });

  // object ids -> names, per graphics set (Graphics_Set.h ES_*, CM_*, TH_*, SP_*, DS_*; the Earth land set's EL_* is
  // SF.EL_NAMES). ICE has the ids of EL_* (its graphics file is a byte copy of EARTH), PLASTIC those of DS_* (a copy of DEATH).
  // tests/art_test.js checks these against Graphics_Set.h when source/ is present.
  SF.SET_NAMES = {
    EARTH2: [null, 'GUN1', 'GUN2', 'SUB', 'SAM_BASE1', 'SAM_BASE2', 'SAM_BOAT', 'HANGER', 'CARRIER', 'CON_TOWER', 'OFFICE_1', 'OFFICE_R', 'TOWER1', 'FACTORY', 'OIL_RIG', 'FACTORY2', 'LIGHTHOUSE', 'PIER', 'L_TOWER', 'TOWER2', 'SPACEWALL1', 'SPACEWALL2', 'LINK1', 'LINK2', 'TREE', 'BIG_TREE', 'DESTROYED_MEDIUM', 'DESTROYED_LONG', 'DESTROYED_BIG', 'DESTROYED_SMALL'],
    CHEMICAL: [null, 'GUN3', 'GUN2', 'GUN1', 'SAM_BASE3', 'SAM_BASE2', 'SAM_BASE1', 'HANG_2', 'DEATH_HANG', 'FUEL_TANK', 'CHEM_1', 'CHEM_2', 'RADAR_BASE', 'ROCKIT', 'B_OFFICE', 'CON_TOWER', 'COOL_TOWER', 'NOFFICE_1', 'Nl_TOWER', 'L_TOWER2', 'NTOWER1', 'NTOWER3', 'NFACTORY2', 'FACTORY1', 'ARCH_TOWER', 'LINK1', 'LINK2', 'SPACEWALL1', 'SPACEWALL2', 'CX_PIPE', 'CB_PIPE1_1', 'CB_PIPE1_2', 'CPIPE1', 'CB_PIPE2_1', 'CB_PIPE2_2', 'CPIPE2', 'DESTROYED_MEDIUM', 'DESTROYED_LONG', 'DESTROYED_BIG', 'DESTROYED_SMALL'],
    WARRIOR: [null, 'R_GUN1', 'R_GUN2', 'R_GUN3', 'R_SAM1', 'R_SAM2', 'R_SAM3', 'ROCK_HANG', 'T_R_HANG', 'C_L_TOWER', 'CHURCH', 'DES_OFF', 'HEAD', 'PALACE_R', 'ROCKHOUSE', 'ROCKTOWER', 'WATCHTOWER', 'CROSS', 'DES_HOUSE', 'DES_TREE', 'GRAVE', 'WALL1', 'WALL2', 'C_LINK1', 'C_LINK2', 'RADAR_ROCK', 'C_TOWER2', 'WALL1_S', 'WALL2_S', 'DESTROYED_MEDIUM', 'DESTROYED_LONG', 'DESTROYED_BIG', 'DESTROYED_SMALL'],
    SPACE: [null, 'SPACE_GUNL', 'SPACE_GUNM', 'SPACE_GUNH', 'SPACE_SAML', 'SPACE_SAMM', 'SPACE_SAMH', 'FREE', 'FREE2', 'AST_2_H0', 'AST_2_H1', 'AST_2_H2', 'AST_2_H3', 'AST_2_H4', 'AST_2_H5', 'AST_2_H6', 'AST_2_H7', 'AST_1_H0', 'AST_1_H1', 'AST_1_H2', 'AST_1_H3', 'AST_1_H4', 'AST_1_H5', 'AST_1_H6', 'AST_1_H7'],
    DEATH: [null, 'GUN_F', 'GUN_F2', 'GUN_F3', 'SAM_F', 'SAM_F2', 'SAM_F3', 'DEATH_HANG', 'FREE', 'TOWER1', 'TOWER2', 'TOWER3', 'TOWER4', 'TOWER5', 'TOWER6', 'TOWER7', 'TOWER8', 'DEATH_DOME', 'STAR_TOWER', 'SPACETOWER', 'DEATH_DOM2', 'DEATH_ARCH', 'COOL_DEATH', 'NMEGATOWER', 'ROCKIT', 'SPACEWALL1', 'SPACEWALL2', 'DL_LINK1', 'DL_LINK2', 'DH_LINK1', 'DH_LINK2', 'DEATH_PYR', 'DESTROYED_MEDIUM', 'DESTROYED_LONG', 'DESTROYED_BIG', 'DESTROYED_SMALL'],
  };
  SF.SET_NAMES.EARTH = SF.SET_NAMES.ICE = SF.EL_NAMES; SF.SET_NAMES.PLASTIC = SF.SET_NAMES.DEATH;

  // object ids -> model keys per set. Same boxes as an Earth land object -> its model (checked by tests/art_test.js on
  // the set's own boxes); null -> massing from the set's own boxes (SF.autoModel). OBJECT_CLOUD (60) is the same everywhere.
  const RUB = ['RUBBLE_M', 'RUBBLE_L', 'RUBBLE', 'RUBBLE_S'];
  SF.SET_MODEL = {
    EARTH2: [null, 'GUN1', 'GUN2', 'SUB', 'SAM2', 'SAM3', 'SAM_BOAT', 'HANGAR', 'CARRIER', 'CON_TOWER', 'OFFICE_LOW', 'OFFICE_R', 'COMMS_TOWER', 'FACTORY_S', 'OIL_RIG',
      'FACTORY2', 'LIGHTHOUSE', 'PIER', 'BLOCK5', 'BLOCK_TOWER', 'SPACEWALL_X', 'SPACEWALL_Y', 'LINK_X', 'LINK_Y', 'TREE', 'PALM', ...RUB],
    CHEMICAL: [null, 'CM_GUN3', 'CM_GUN2', 'CM_GUN1', 'CM_SAM4', 'CM_SAM3', 'CM_SAM2', 'HANG_2', 'DEATH_HANG', 'FUEL_TANK', 'CHEM_1', 'CHEM_2', 'CM_RADAR', 'CM_ROCKIT', 'CM_OFFICE', 'CM_CON_TOWER',
      'COOL_TOWER', 'CM_OFFICE_LOW', 'CM_BLOCK5', 'CM_BLOCK_TOWER', 'CM_COMMS', 'CM_TANK_TOWER', 'CM_FACTORY2', 'CM_FACTORY1', 'CM_ARCH', 'CM_LINK_X', 'CM_LINK_Y', 'CM_WALL_X', 'CM_WALL_Y',
      'CPIPE_X', 'CPIPE_B11', 'CPIPE_B12', 'CPIPE_1', 'CPIPE_B21', 'CPIPE_B22', 'CPIPE_2', ...RUB],
    WARRIOR: [null, 'R_GUN1', 'R_GUN2', 'R_GUN3', 'R_SAM1', 'R_SAM2', 'R_SAM3', 'ROCK_HANG', 'T_R_HANG', 'C_L_TOWER', 'CHURCH', 'DES_OFF', 'HEAD', 'PALACE_R', 'ROCKHOUSE',
      'ROCKTOWER', 'WATCHTOWER', 'CROSS', 'DES_HOUSE', 'DES_TREE', 'GRAVE', 'WALL1', 'WALL2', 'C_LINK1', 'C_LINK2', 'RADAR_ROCK', 'C_TOWER2', 'WALL1_S', 'WALL2_S', ...RUB],
    DEATH: [null, 'GUN_F1', 'GUN_F2', 'GUN_F3', 'SAM_F1', 'SAM_F2', 'SAM_F3', 'DEATH_HANG_D', null, 'DS_TOWER0', 'DS_TOWER1', 'DS_TOWER2', 'DS_TOWER3', 'DS_TOWER0', 'DS_TOWER1',
      'DS_TOWER2', 'DS_TOWER3', 'DEATH_DOME', 'STAR_TOWER', 'SPACETOWER', 'DK_DOME_S', 'DK_ARCH', 'COOL_DEATH', 'DK_SAUCER', 'DK_ROCKIT', 'DK_WALL_X', 'DK_WALL_Y',
      'DL_LINK1', 'DL_LINK2', 'DH_LINK1', 'DH_LINK2', 'DK_PYRAMID', ...RUB],
  };
  // Ice: the Earth land set's ids and boxes (its graphics file is a byte copy), models of its own; trees and rubble are Earth's
  SF.SET_MODEL.ICE = [null, 'IC_GUN1', 'IC_GUN2', 'SUB', 'IC_SAM2', 'IC_SAM3', 'IC_SAM4', 'IC_HANGAR', 'IC_TALL_HANGAR', 'IC_ARCH', 'IC_OFFICE', 'IC_PYRAMID', 'IC_NEEDLE', 'IC_SKYSCRAPER', 'IC_SAUCER', 'IC_FACTORY1',
    'IC_FACTORY2', 'IC_BLOCK_TOWER', 'IC_COMMS', 'IC_TANK_TOWER', 'IC_LINK_X', 'IC_LINK_Y', 'IC_DOME', 'TREE', 'IC_DOME_S', 'BIG_TREE', 'IC_RADAR', 'IC_PIPE_X', 'IC_PIPE_B11', 'IC_PIPE_B12', 'IC_PIPE_1', 'IC_PIPE_B21', 'IC_PIPE_B22', 'IC_PIPE_2', 'TALL_TREE', ...RUB];
  SF.SET_MODEL.EARTH = SF.EL_MODEL; SF.SET_MODEL.PLASTIC = SF.SET_MODEL.DEATH;
})(window.SF = window.SF || {});
