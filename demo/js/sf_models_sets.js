// sf_models_sets.js — models for the other graphics sets (phase 1c, T-009): Earth sea (ES_*), Chemical (CM_*),
// Thorg / Warrior (TH_*) and Death Star / Plastic (DS_*). Like the Earth land set (sf_models_buildings.js), every model
// is built on the original's decoded collision boxes of its own set (demo/data/graphics_<SET>.js statics[id].boxes;
// tests/art_test.js checks each against them): what you see is what a laser hits. Box extents in the comments are in
// cells, map axes (x, y, z up). Where a set's object has exactly the boxes of an Earth land object (guns, SAM sites,
// links, rubble, several towers) it uses that model. Names: Graphics_Set.h. Shapes, materials and details are
// invented look, guided by the names and each planet's original textures (docs/art/original/, local reference).
// The Space set (SP_*) comes with the space missions (phase 3).
(function (SF) {
  'use strict';
  const { K, P, M, mat, box, bar, tube, ball, ring, base, roof, door, New } = SF.modelKit;

  // set palettes: [r, g, b, a, emissive, rough, glass, texture] (sRGB; textures 1 facade, 2 glass, 3 plating, 5 concrete)
  Object.assign(M, {
    hullS: [0.30, 0.33, 0.36, 1, 0, 0.5, 0, 3], deck: [0.22, 0.23, 0.24, 1, 0, 0.7, 0, 5], navy: [0.20, 0.25, 0.32, 1, 0, 0.5, 0, 3],
    redW: [0.62, 0.10, 0.08, 1, 0, 0.6, 0, 5], whiteW: [0.86, 0.85, 0.82, 1, 0, 0.6, 0, 5], wood: [0.36, 0.25, 0.15, 1, 0, 0.9, 0, 0], woodD: [0.22, 0.15, 0.09, 1, 0, 0.9, 0, 0],
    palm: [0.22, 0.36, 0.12, 1, 0, 0.85, 0, 6],
    chem: [0.70, 0.72, 0.68, 1, 0, 0.45, 0, 3], chemY: [0.80, 0.66, 0.12, 1, 0, 0.5, 0, 3], chemG: [0.30, 0.52, 0.22, 1, 0, 0.5, 0, 3], tank: [0.78, 0.78, 0.76, 1, 0, 0.35, 0, 3],
    toxic: [0.45, 0.95, 0.15, 1, 1.6, 0.3, 0, 0], maroon: [0.40, 0.06, 0.05, 1, 0, 0.6, 0, 3],
    stone: [0.55, 0.50, 0.42, 1, 0, 0.9, 0, 5], stoneD: [0.36, 0.33, 0.28, 1, 0, 0.92, 0, 5], stoneL: [0.70, 0.65, 0.55, 1, 0, 0.88, 0, 5], rockW: [0.38, 0.34, 0.29, 1, 0, 0.95, 0, 5],
    adobe: [0.70, 0.55, 0.38, 1, 0, 0.9, 0, 5], roofR: [0.45, 0.18, 0.12, 1, 0, 0.8, 0, 0], iron: [0.22, 0.22, 0.23, 1, 0, 0.55, 0, 3], fire: [1.0, 0.45, 0.10, 1, 2.0, 0.3, 0, 0],
    ds: [0.20, 0.21, 0.24, 1, 0, 0.45, 0, 3], dsD: [0.10, 0.10, 0.12, 1, 0, 0.45, 0, 3], dsL: [0.42, 0.43, 0.47, 1, 0, 0.4, 0, 3],
    neonG: [0.25, 1.0, 0.55, 1, 2.2, 0.3, 0, 0], neonM: [1.0, 0.25, 0.85, 1, 2.2, 0.3, 0, 0], neonY: [1.0, 0.85, 0.20, 1, 2.0, 0.3, 0, 0], neonC: [0.25, 0.85, 1.0, 1, 2.2, 0.3, 0, 0],
  });
  const H = (n) => SF.ag.mulberry32(n);
  // a lumpy rock mound inside [x0, x1] x [y0, y1], up to z1 (Warrior bases, outcrops)
  function mound(mb, m, x0, y0, x1, y1, z1, seed) {
    const R = H(seed || 7), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
    box(mb, 'rockW', x0 + rx * 0.1, y0 + ry * 0.1, -0.7, x1 - rx * 0.1, y1 - ry * 0.1, z1 * 0.55, Math.min(rx, ry) * 0.25);
    for (let i = 0; i < 7; i++) { const a = i * 0.9 + R() * 0.6, r = 0.35 + R() * 0.4; mat(mb, m); const p = P(cx + Math.cos(a) * rx * 0.5, cy + Math.sin(a) * ry * 0.5, z1 * 0.3); mb.push().translate(p[0], p[1], p[2]).scale(rx * r * K, z1 * (0.6 + R() * 0.4) * K, ry * r * K).addSphere(1, 5, 7).pop(); }
    return mb;
  }
  // a box helper that swaps the map axes for objects that run along y
  const along = (mb, alongY) => (m, a0, b0, z0, a1, b1, z1, t) => (alongY ? box(mb, m, b0, a0, z0, b1, a1, z1, t) : box(mb, m, a0, b0, z0, a1, b1, z1, t));
  // a triangle seen from both sides (thin leaves, fins)
  const tri2 = (mb, a, b, c) => { mb.addTriangle(a, b, c); mb.addTriangle(a, c, b); };

  const B = {
    // ===================== Earth sea set (ES_*) =====================
    // 6 SAM boat: hull ±1 x -2.5..4 to 1, house -1.5..0.5 to 1.5, mast -1..-0.5 to 3.74, launcher 1.5..2.5 to 1.25
    SAM_BOAT() {
      const mb = New(); box(mb, 'navy', -0.95, -2.5, -0.4, 0.95, 2.6, 0.75, 0.12, 0); box(mb, 'navy', -0.6, 2.6, -0.2, 0.6, 3.6, 0.75, 0.2, 0.45); box(mb, 'navy', -0.15, 3.55, 0.3, 0.15, 3.98, 0.75);
      box(mb, 'deck', -0.82, -2.4, 0.75, 0.82, 3.4, 0.8); box(mb, 'redW', -0.97, -2.5, -0.05, 0.97, 2.6, 0.08);
      box(mb, 'hullS', -0.5, -1.5, 0.8, 0.5, 0.5, 1.42, 0.06); box(mb, 'glassD', -0.46, 0.49, 1.12, 0.46, 0.51, 1.34); box(mb, 'hullS', -0.36, -1.2, 1.42, 0.36, 0.2, 1.5);
      tube(mb, 'metD', [0, -0.75, 1.5], [0, -0.75, 3.5], 0.08, 0.04, 6); for (const z of [2.2, 2.9]) bar(mb, 'metD', [-0.24, -0.75, z], [0.24, -0.75, z], 0.03); box(mb, 'lampR', -0.03, -0.78, 3.62, 0.03, -0.72, 3.7);
      box(mb, 'hullS', -0.45, 1.5, 0.8, 0.45, 2.5, 0.98); for (const x of [-0.25, 0.08]) for (const z of [1.0, 1.14]) tube(mb, 'white', [x, 1.6, z], [x + 0.17, 2.45, z + 0.06], 0.06, 0.06, 8);
      return mb;
    },
    // 8 carrier: deck ±1 x -5.98..4.49 to 1, island 0.5..1 x -1.5..2.49 to 2.46, mast to 3.24
    CARRIER() {
      const mb = New(); box(mb, 'navy', -0.9, -5.6, -0.5, 0.9, 4.2, 0.8, 0.1, 0); box(mb, 'navy', -0.55, 4.2, -0.3, 0.55, 4.49, 0.8, 0.1, 0.1); box(mb, 'navy', -0.6, -5.98, 0.0, 0.6, -5.6, 0.8);
      box(mb, 'deck', -1.0, -5.98, 0.8, 1.0, 4.49, 0.95); box(mb, 'redW', -0.92, -5.6, -0.05, 0.92, 4.2, 0.06);
      for (let y = -5.6; y < 4.2; y += 0.8) box(mb, 'lampW', -0.02, y, 0.95, 0.02, y + 0.35, 0.958); for (const x of [-0.92, 0.92]) box(mb, 'lampA', x - 0.015, -5.9, 0.95, x + 0.015, 4.4, 0.956);
      box(mb, 'hullS', 0.5, -1.5, 0.95, 1.0, 2.49, 1.9, 0.03); box(mb, 'glassD', 0.49, -1.2, 1.6, 0.51, 2.2, 1.8); box(mb, 'hullS', 0.55, -1.2, 1.9, 0.95, 1.6, 2.46, 0.05); box(mb, 'glassD', 0.54, -1.0, 2.2, 0.56, 1.4, 2.36);
      tube(mb, 'metD', [0.7, -0.45, 2.46], [0.7, -0.45, 3.2], 0.05, 0.03, 6); ring(mb, 'met', 0.7, -0.45, 2.9, 0.16, 0.012, 14); box(mb, 'lampR', 0.68, -0.47, 3.18, 0.72, -0.43, 3.24);
      for (const [x, y] of [[-0.5, -3.5], [0.2, -1.0], [-0.3, 1.2]]) { box(mb, 'hullS', x - 0.12, y - 0.1, 0.95, x + 0.12, y + 0.1, 1.0); bar(mb, 'hullS', [x - 0.32, y, 1.0], [x + 0.32, y, 1.0], 0.06); bar(mb, 'hullS', [x, y - 0.1, 1.0], [x, y + 0.3, 1.0], 0.05); }
      return mb;
    },
    // 9 control tower ±0.5 to 3.98, cab ±2 to 4.98 (also CM_CON_TOWER)
    CON_TOWER() {
      const mb = New(); base(mb, -0.7, -0.7, 0.7, 0.7); tube(mb, 'con', [0, 0, 0], [0, 0, 3.5], 0.5, 0.36, 12); box(mb, 'lampA', -0.05, -0.47, 0.4, 0.05, -0.44, 3.2);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.785; bar(mb, 'met', [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 3.0], [Math.cos(a) * 1.7, Math.sin(a) * 1.7, 3.98], 0.06); }
      tube(mb, 'con', [0, 0, 3.5], [0, 0, 3.98], 0.6, 1.95, 16); tube(mb, 'metD', [0, 0, 3.98], [0, 0, 4.06], 1.98, 1.98, 16); tube(mb, 'glass', [0, 0, 4.06], [0, 0, 4.62], 1.96, 1.9, 16, false);
      tube(mb, 'metL', [0, 0, 4.62], [0, 0, 4.78], 1.97, 1.7, 16); tube(mb, 'met', [0, 0, 4.78], [0, 0, 4.98], 0.6, 0.4, 10); box(mb, 'lampR', -0.04, -0.04, 4.96, 0.04, 0.04, 5.06); return mb;
    },
    // 10 low office ±2 x ±1 to 1.99 (also CM_NOFFICE_1)
    OFFICE_LOW() { const mb = New(); base(mb, -2, -1, 2, 1); box(mb, 'facW', -1.98, -0.98, 0, 1.98, 0.98, 1.8); box(mb, 'con', -2, -1, 1.8, 2, 1, 1.9); roof(mb, 101, -1.9, -0.9, 1.9, 0.9, 1.9, 5, 0.1); door(mb, 0, -0.98, 0.4, 0.45, -1); return mb; },
    // 11 office tower ±2 to 7.98, crown -1.15..1.13 x -1.1..1 to 9.48
    OFFICE_R() {
      const mb = New(); base(mb, -2, -2, 2, 2); box(mb, 'con', -2, -2, 0, 2, 2, 0.8, 0.02); box(mb, 'facD', -1.9, -1.9, 0.8, 1.9, 1.9, 7.7); for (const z of [2.6, 4.6, 6.6]) box(mb, 'con', -1.95, -1.95, z, 1.95, 1.95, z + 0.12);
      box(mb, 'con', -2, -2, 7.7, 2, 2, 7.98); box(mb, 'metL', -1.1, -1.05, 7.98, 1.08, 0.95, 8.8, 0.15); tube(mb, 'metD', [0, 0, 8.8], [0, 0, 9.4], 0.12, 0.05, 8); box(mb, 'lampR', -0.04, -0.04, 9.4, 0.04, 0.04, 9.48);
      for (const s of [-1, 1]) box(mb, 'lampC', s * 1.12 - 0.02, -0.6, 8.2, s * 1.12 + 0.02, 0.6, 8.3); return mb;
    },
    // 13 factory ±1.99 to 2: sawtooth roof, chimneys inside the box
    FACTORY_S() {
      const mb = New(); base(mb, -2, -2, 2, 2); box(mb, 'facW', -1.98, -1.98, 0, 1.98, 1.98, 1.3);
      for (let i = 0; i < 4; i++) { const y = -1.98 + i * 0.99; box(mb, 'met', -1.98, y, 1.3, 1.98, y + 0.99, 1.45); box(mb, 'met', -1.98, y + 0.15, 1.45, 1.98, y + 0.45, 1.95, 0, 0.1); box(mb, 'glass', -1.9, y + 0.14, 1.5, 1.9, y + 0.15, 1.9); }
      for (const [x, y] of [[1.4, -1.4], [1.4, 1.2]]) { tube(mb, 'rust', [x, y, 1.3], [x, y, 2.0], 0.2, 0.16, 10); ring(mb, 'red', x, y, 1.85, 0.18, 0.02, 12); }
      door(mb, -0.8, -1.98, 0.8, 0.8, -1); return mb;
    },
    // 14 oil rig: legs at ±1..1.5 to 1.99, deck ±2 to 2.24, derrick 0.75..1.75 x 0.75..1.74 to 4.74, crane house, modules
    OIL_RIG() {
      const mb = New(); for (const x of [-1.25, 1.25]) for (const y of [-1.25, 1.25]) { tube(mb, 'yel', [x, y, -0.8], [x, y, 2.0], 0.22, 0.2, 10); for (const z of [0.4, 1.2]) ring(mb, 'metD', x, y, z, 0.23, 0.03, 10); }
      for (const z of [0.7, 1.5]) { bar(mb, 'met', [-1.25, -1.25, z], [1.25, 1.25, z + 0.3], 0.05); bar(mb, 'met', [1.25, -1.25, z], [-1.25, 1.25, z + 0.3], 0.05); }
      box(mb, 'metD', -2, -2, 1.99, 2, 2, 2.24); box(mb, 'yel', -2, -2, 2.2, 2, -1.96, 2.32);
      for (let i = 0; i < 4; i++) { const t = i / 4, w = 0.5 * (1 - t * 0.7), u = 0.5 * (1 - (t + 0.25) * 0.7), z0 = 2.24 + t * 2.4, z1 = z0 + 0.6; for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) bar(mb, 'white', [1.25 + sx * w, 1.25 + sy * w, z0], [1.25 + sx * u, 1.25 + sy * u, z1], 0.035); bar(mb, 'white', [1.25 - w, 1.25 - w, z0], [1.25 + u, 1.25 - u, z1], 0.02); }
      box(mb, 'lampR', 1.2, 1.2, 4.66, 1.3, 1.3, 4.74);
      box(mb, 'hullS', 0.8, -1.2, 2.24, 1.7, -0.3, 3.0, 0.04); bar(mb, 'yel', [1.25, -0.75, 3.0], [-1.5, 1.4, 3.24], 0.07);
      box(mb, 'white', -1.75, -1.74, 2.24, 0.25, 0.2, 2.9, 0.03); box(mb, 'glassD', -1.76, -1.4, 2.5, -1.74, 0.0, 2.75); box(mb, 'redW', -1.75, 0.3, 2.24, 0.25, 1.74, 2.7, 0.03);
      tube(mb, 'metL', [-1.2, -1.2, 2.9], [-1.2, -1.2, 3.25], 0.1, 0.1, 8); box(mb, 'lampA', -1.0, 1.0, 2.7, -0.6, 1.4, 2.74); return mb;
    },
    // 16 lighthouse: base -1.44..1.25 x ±0.94 to 0.47, tower ±0.5 from 0.5 to 2.99, lantern ±0.25 to 3.74
    LIGHTHOUSE() {
      const mb = New(); box(mb, 'stone', -1.44, -0.94, -0.7, 1.25, 0.94, 0.47, 0.06); box(mb, 'whiteW', -1.3, -0.6, 0.47, -0.55, 0.6, 1.0, 0.03); box(mb, 'roofR', -1.32, -0.62, 1.0, -0.53, 0.62, 1.12, 0.2, 0.3);
      for (let i = 0; i < 5; i++) { const z0 = 0.47 + i * 0.5, r0 = 0.5 - i * 0.05, r1 = r0 - 0.05; tube(mb, i % 2 ? 'redW' : 'whiteW', [0, 0, z0], [0, 0, z0 + 0.5], r0, r1, 14, false); }
      tube(mb, 'metD', [0, 0, 2.97], [0, 0, 3.05], 0.42, 0.42, 14); tube(mb, 'lampW', [0, 0, 3.05], [0, 0, 3.4], 0.2, 0.2, 10); tube(mb, 'roofR', [0, 0, 3.4], [0, 0, 3.74], 0.26, 0.02, 10); return mb;
    },
    // 17 pier: deck ±0.5 x ±1.99 at 0.4..0.75 on posts, harbour office ±1 x -2.99..-1.99 to 1.25, hut to 2.06
    PIER() {
      const mb = New(); box(mb, 'wood', -0.5, -1.99, 0.55, 0.5, 1.99, 0.72); for (let y = -1.8; y < 2; y += 0.6) for (const x of [-0.42, 0.42]) tube(mb, 'woodD', [x, y, -0.8], [x, y, 0.55], 0.06, 0.06, 6);
      for (const x of [-0.48, 0.48]) bar(mb, 'woodD', [x, -1.99, 0.95], [x, 1.99, 0.95], 0.03);
      box(mb, 'con', -1, -2.99, -0.6, 1, -1.99, 0.3); box(mb, 'whiteW', -0.95, -2.95, 0.3, 0.95, -2.03, 1.2, 0.02); box(mb, 'navy', -1, -2.99, 1.2, 1, -1.99, 1.25);
      box(mb, 'glassD', -0.7, -2.04, 0.6, 0.7, -2.02, 0.95); box(mb, 'whiteW', -0.5, -2.7, 1.25, 0.45, -2.2, 1.85, 0.02); box(mb, 'redW', -0.55, -2.76, 1.85, 0.49, -2.15, 2.06, 0.2, 0.1);
      box(mb, 'lampA', -0.05, 1.9, 0.72, 0.05, 1.99, 1.3); return mb;
    },
    // 18 tower block ±1 to 4.98 (also CM_Nl_TOWER)
    BLOCK5() { const mb = New(); base(mb, -1, -1, 1, 1); box(mb, 'con', -1, -1, 0, 1, 1, 0.5, 0.02); box(mb, 'fac', -0.95, -0.95, 0.5, 0.95, 0.95, 4.7); box(mb, 'con', -1, -1, 4.7, 1, 1, 4.82); roof(mb, 118, -0.9, -0.9, 0.9, 0.9, 4.82, 3, 0.15); door(mb, 0, -0.95, 0.4, 0.4, -1); return mb; },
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
    // 7 tall hangar -1.99..1.99 x -1..1.99 to 5.98 + annex -3.98..-1.99 x ±1 to 2.99
    HANG_2() {
      const mb = New(); base(mb, -3.98, -1, 1.99, 1.99); box(mb, 'chem', -1.97, -0.98, 0, 1.97, 1.97, 5.5, 0.04); box(mb, 'chemY', -1.99, -1, 5.5, 1.99, 1.99, 5.98, 0.3, 0.2);
      box(mb, 'metD', -1.4, -1.0, 0.03, 1.4, -0.98, 4.6); for (let z = 0.6; z < 4.6; z += 0.6) box(mb, 'met', -1.38, -1.01, z, 1.38, -0.99, z + 0.05); box(mb, 'lampA', -1.4, -1.02, 4.62, 1.4, -1.0, 4.7);
      box(mb, 'maroon', -3.96, -0.98, 0, -1.99, 0.98, 2.7, 0.03); box(mb, 'chemY', -3.98, -1, 2.7, -1.99, 1, 2.99, 0.08); box(mb, 'lampA', -3.4, -0.99, 0.05, -2.6, -0.98, 0.9);
      for (const x of [-1.6, 1.6]) box(mb, 'lampR', x - 0.04, 1.95, 5.86, x + 0.04, 1.99, 5.95); return mb;
    },
    // 8 death hangar (also DS 7): pedestal ±1 to 1.99, deck ±2.99 x ±1.99 2.06..3.74, top -1.53..1.62 x ±1 to 5.73
    DEATH_HANG(dark) {
      const mb = New(), a = dark ? 'ds' : 'chem', b = dark ? 'dsD' : 'metD', c = dark ? 'neonM' : 'chemY'; base(mb, -1, -1, 1, 1); tube(mb, b, [0, 0, 0], [0, 0, 2.06], 0.98, 0.8, 12);
      for (const [x, y] of [[-2.6, -1.6], [2.6, -1.6], [2.6, 1.6], [-2.6, 1.6]]) bar(mb, b, [x * 0.3, y * 0.3, 0.6], [x, y, 2.06], 0.12);
      box(mb, a, -2.99, -1.99, 2.06, 2.99, 1.99, 3.5, 0.05); box(mb, b, -2.99, -1.99, 3.5, 2.99, 1.99, 3.74, 0.1); box(mb, 'metD', -2.2, -2.0, 2.3, 2.2, -1.98, 3.3); box(mb, c, -2.2, -2.01, 3.32, 2.2, -1.99, 3.38);
      box(mb, a, -1.53, -1.0, 3.74, 1.62, 1.0, 5.4, 0.1); box(mb, 'glassD', -1.2, -0.92, 4.5, 1.3, -0.9, 5.1); box(mb, b, -1.4, -0.9, 5.4, 1.5, 0.9, 5.73, 0.2);
      return mb;
    },
    // 9 fuel tank ±0.37 x ±1.23 to 1: a horizontal tank on saddles
    FUEL_TANK() {
      const mb = New(); for (const y of [-0.8, 0, 0.8]) box(mb, 'conD', -0.33, y - 0.1, -0.5, 0.33, y + 0.1, 0.35, 0.05);
      tube(mb, 'tank', [0, -0.9, 0.63], [0, 0.9, 0.63], 0.36, 0.36, 14, false); ball(mb, 'tank', 0, -0.9, 0.63, 0.36, 7, 14); ball(mb, 'tank', 0, 0.9, 0.63, 0.36, 7, 14);
      for (const y of [-0.6, 0.6]) tube(mb, 'red', [0, y - 0.03, 0.63], [0, y + 0.03, 0.63], 0.37, 0.37, 14); box(mb, 'chemY', -0.02, -0.3, 0.97, 0.02, 0.3, 1.0); return mb;
    },
    // 10 chemical plant: vat house ±1 x -2..0.03 to 2.46, stack ±0.25 x 1..1.5 to 2.99, overhead pipe to 3.49
    CHEM_1() {
      const mb = New(); base(mb, -1, -2, 1, 1.5); box(mb, 'chem', -0.98, -1.98, 0, 0.98, 0.02, 2.1, 0.02); box(mb, 'chemG', -1, -2, 2.1, 1, 0.03, 2.46, 0.25, 0.1);
      for (const y of [-1.5, -0.5]) { tube(mb, 'tank', [0, y, 2.46], [0, y, 2.6], 0.35, 0.3, 10); box(mb, 'toxic', -0.2, y - 0.2, 2.6, 0.2, y + 0.2, 2.62); }
      tube(mb, 'rust', [0, 1.25, 0], [0, 1.25, 2.99], 0.24, 0.18, 10); ring(mb, 'chemY', 0, 1.25, 2.5, 0.22, 0.02, 10); tube(mb, 'metL', [0, 1.25, 3.24], [0, -0.75, 3.24], 0.18, 0.18, 10); tube(mb, 'metL', [0, -0.75, 3.24], [0, -1.0, 3.24], 0.22, 0.22, 10);
      tube(mb, 'metL', [0, -1.0, 2.46], [0, -1.0, 3.24], 0.18, 0.18, 10); bar(mb, 'metD', [0, 0.2, 2.46], [0, 0.2, 3.1], 0.08); door(mb, 0.4, -1.98, 0.5, 0.7, -1); return mb;
    },
    // 11 chemical tank ±0.69 to 2.97: a vertical vessel with bands, ladder and a glowing sight glass
    CHEM_2() {
      const mb = New(); tube(mb, 'conD', [0, 0, -0.6], [0, 0, 0.15], 0.7, 0.68, 14); tube(mb, 'tank', [0, 0, 0.15], [0, 0, 2.45], 0.64, 0.64, 16, false); ball(mb, 'tank', 0, 0, 2.45, 0.64, 6, 16, 0.8);
      for (const z of [0.7, 1.4, 2.1]) tube(mb, 'chemG', [0, 0, z], [0, 0, z + 0.08], 0.66, 0.66, 16); box(mb, 'toxic', -0.1, -0.66, 0.9, 0.1, -0.64, 1.9);
      bar(mb, 'metD', [0.55, -0.4, 0.15], [0.55, -0.4, 2.6], 0.03); bar(mb, 'metD', [0.4, -0.55, 0.15], [0.4, -0.55, 2.6], 0.03); tube(mb, 'metD', [0, 0, 2.9], [0, 0, 2.97], 0.12, 0.12, 8); return mb;
    },
    // 13 rocket on its pad (also DS 24): pad ±1 to 0.97, rocket ±0.53 x ±0.5 from 0.9 to 7.92
    ROCKIT() {
      const mb = New(); base(mb, -1, -1, 1, 1); box(mb, 'conD', -1, -1, 0, 1, 1, 0.9, 0.08); box(mb, 'lampA', -0.9, -0.9, 0.9, 0.9, -0.86, 0.94);
      tube(mb, 'white', [0, 0, 0.9], [0, 0, 6.3], 0.42, 0.42, 16, false); tube(mb, 'white', [0, 0, 6.3], [0, 0, 7.92], 0.42, 0.0, 16); tube(mb, 'red', [0, 0, 5.4], [0, 0, 5.7], 0.43, 0.43, 16); tube(mb, 'metD', [0, 0, 0.9], [0, 0, 1.3], 0.32, 0.42, 16);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, p = (r, z) => P(Math.cos(a) * r, Math.sin(a) * r * 0.94, z); mat(mb, 'red'); tri2(mb, p(0.4, 1.0), p(0.53, 1.0), p(0.4, 2.1)); }
      box(mb, 'met', 0.42, -0.1, 0.97, 0.53, 0.1, 6.0); box(mb, 'lampR', -0.04, -0.04, 7.88, 0.04, 0.04, 7.92); return mb;
    },
    // 16 cooling stack (also DS 22): base ±1 to 1, stack ±0.5 to 4.97
    COOL_TOWER(dark) {
      const mb = New(), a = dark ? 'ds' : 'con', b = dark ? 'neonG' : 'chemY'; base(mb, -1, -1, 1, 1); box(mb, a, -1, -1, 0, 1, 1, 0.95, 0.05);
      const f = (t) => 0.5 - 0.14 * Math.sin(Math.PI * t); for (let i = 0; i < 6; i++) { const z0 = 0.95 + i * 0.63; tube(mb, a, [0, 0, z0], [0, 0, z0 + 0.63], f(i / 6), f((i + 1) / 6), 16, false); }
      tube(mb, b, [0, 0, 4.7], [0, 0, 4.82], 0.5, 0.5, 16); tube(mb, 'dsD', [0, 0, 4.9], [0, 0, 4.97], 0.36, 0.36, 16); return mb;
    },
    // 29-35 elevated chemical pipe, z 0.97..1.5: arm along x from a0 to a1, along y from b0 to b1; riser at (px, py)
    // (the run's own post box, 0..1) or trestles. Half width 0.5 across the run, like the boxes.
    CPIPE(a0, a1, b0, b1, px, py) {
      const mb = New(), pz = 1.24, X = a1 > a0, Y = b1 > b0;
      if (X) tube(mb, 'chemY', [a0, 0, pz], [a1, 0, pz], 0.22, 0.22, 12, false); if (Y) tube(mb, 'chemY', [0, b0, pz], [0, b1, pz], 0.22, 0.22, 12, false); ball(mb, 'chemY', 0, 0, pz, 0.23, 6, 10);
      if (X) for (const t of [a0 + 0.06, a1 - 0.06]) tube(mb, 'metD', [t - 0.03, 0, pz], [t + 0.03, 0, pz], 0.27, 0.27, 12); if (Y) for (const t of [b0 + 0.06, b1 - 0.06]) tube(mb, 'metD', [0, t - 0.03, pz], [0, t + 0.03, pz], 0.27, 0.27, 12);
      const trestle = (x, y, acrossY) => { const w = 0.48; for (const s of [-1, 1]) { const q = acrossY ? [x, y + s * w * 0.85] : [x + s * w * 0.85, y]; tube(mb, 'metD', [q[0], q[1], -0.5], [q[0], q[1], 1.0], 0.05, 0.05, 6); } if (acrossY) box(mb, 'met', x - 0.06, y - w, 0.97, x + 0.06, y + w, 1.03); else box(mb, 'met', x - w, y - 0.06, 0.97, x + w, y + 0.06, 1.03); };
      if (px !== undefined) { const acrossY = X; box(mb, 'conD', px - (acrossY ? 0.24 : 0.48), py - (acrossY ? 0.48 : 0.24), -0.6, px + (acrossY ? 0.24 : 0.48), py + (acrossY ? 0.48 : 0.24), 0.85, 0.04); tube(mb, 'chemY', [px, py, 0.85], [px, py, pz], 0.22, 0.22, 12, false); }
      else { if (X) for (const t of [-0.55, 0.55]) trestle(t, 0, true); if (Y) for (const t of [-0.55, 0.55]) trestle(0, t, false); }
      return mb;
    },

    // ===================== Thorg / Warrior set (TH_*) =====================
    // 1-3 rock turrets: rock base [x0, y0, x1, y1, top], turret ±0.5 from z0 to h
    R_GUN(z0, h, rb) {
      const mb = New(); mound(mb, 'rockW', rb[0], rb[1], rb[2], rb[3], rb[4] + 0.05, 11 + Math.round(h * 10));
      tube(mb, 'stone', [0, 0, z0 - 0.1], [0, 0, z0 + (h - z0) * 0.45], 0.48, 0.44, 10); box(mb, 'iron', -0.36, -0.34, z0 + (h - z0) * 0.45, 0.36, 0.34, h, 0.06);
      for (const s of [-0.12, 0.12]) tube(mb, 'iron', [s, 0.1, h - 0.18], [s, 0.5, h - 0.14], 0.05, 0.04, 6); box(mb, 'fire', -0.1, -0.35, h - 0.3, 0.1, -0.34, h - 0.2); return mb;
    },
    // 4-6 rock SAM sites: rock base, launcher ±0.5 to h
    R_SAM(z0, h, rb) {
      const mb = New(); mound(mb, 'rockW', rb[0], rb[1], rb[2], rb[3], rb[4] + 0.05, 21 + Math.round(h * 10)); tube(mb, 'stone', [0, 0, z0 - 0.1], [0, 0, z0 + 0.35], 0.5, 0.45, 10);
      box(mb, 'iron', -0.12, -0.12, z0 + 0.35, 0.12, 0.12, h - 0.55); for (const x of [-0.3, 0.06]) for (const z of [h - 0.5, h - 0.3]) tube(mb, 'stoneL', [x + 0.12, -0.45, z], [x + 0.12, 0.45, z + 0.12], 0.09, 0.09, 8);
      box(mb, 'fire', -0.03, -0.47, h - 0.24, 0.03, -0.44, h - 0.2); return mb;
    },
    // 7 rock hangar: an outcrop -2..1 x -0.86..1.99 to 1 with a gate, a stone tower -1..0 x -0.25..0.75 to 4.99, a hall on top to 5.7
    ROCK_HANG() {
      const mb = New(); mound(mb, 'rockW', -3.1, -1.5, 2.06, 1.99, 0.95, 71); box(mb, 'stoneD', -1.9, -0.86, 0, 1.0, 1.9, 1.0, 0.12);
      box(mb, 'woodD', -1.2, -0.87, 0.02, 0.2, -0.85, 0.85); box(mb, 'fire', -1.0, -0.88, 0.8, 0.0, -0.86, 0.86);
      box(mb, 'stone', -1, -0.25, 1, 0, 0.75, 4.99, 0.06); for (let z = 1.6; z < 4.8; z += 0.8) box(mb, 'fire', -0.62, -0.26, z, -0.38, -0.25, z + 0.25);
      box(mb, 'stoneD', -1.9, -0.78, 4.99, 2.0, 1.03, 5.3, 0.02); box(mb, 'stone', -1.6, -0.6, 5.3, 1.7, 0.85, 5.7, 0.2); return mb;
    },
    // 8 tower hangar: shaft ±1 to 3.99, collars to 5.73, a wide hall ±2.99 x ±1.99 5.73..7.29, spire to 10.13
    T_R_HANG() {
      const mb = New(); mound(mb, 'rockW', -1.6, -1.5, 1.6, 1.5, 0.6, 81); box(mb, 'stone', -1, -1.09, 0, 1, 1.03, 3.99, 0.08); box(mb, 'woodD', -0.5, -1.1, 0.02, 0.5, -1.08, 0.9);
      box(mb, 'stoneD', -1.56, -1.15, 3.99, 1.5, 1.18, 4.96); box(mb, 'stone', -2.37, -1.62, 4.92, 2.49, 1.65, 5.73); box(mb, 'stoneL', -2.99, -1.99, 5.73, 2.99, 1.99, 7.0, 0.05);
      for (let x = -2.6; x < 2.7; x += 0.65) box(mb, 'fire', x, -2.0, 6.2, x + 0.25, -1.99, 6.6); box(mb, 'roofR', -2.99, -1.99, 7.0, 2.99, 1.99, 7.29, 0.3, 0.3);
      box(mb, 'stone', -1.2, -1.2, 7.23, 1.0, 1.0, 8.3, 0.3); tube(mb, 'iron', [-0.1, -0.1, 8.3], [-0.1, -0.1, 10.13], 0.2, 0.0, 8); return mb;
    },
    // 9 castle tower ±1 to 6.01; 26 keep ±1 to 3.99 with a wide top ±1.5 to 6.89
    C_TOWER(wide) {
      const mb = New(); base(mb, -1, -1, 1, 1, 'stoneD'); const top = wide ? 3.99 : 5.5; tube(mb, 'stone', [0, 0, 0], [0, 0, top], 1.0, 0.92, 12);
      for (let z = 1.2; z < top - 0.4; z += 1.1) box(mb, 'fire', -0.08, -0.96, z, 0.08, -0.9, z + 0.3);
      if (wide) { tube(mb, 'stoneD', [0, 0, 3.99], [0, 0, 4.4], 0.95, 1.5, 12); tube(mb, 'stone', [0, 0, 4.4], [0, 0, 6.3], 1.5, 1.5, 14); for (let i = 0; i < 10; i++) { const a = i * 0.628; box(mb, 'stone', Math.cos(a) * 1.3 - 0.15, Math.sin(a) * 1.3 - 0.15, 6.3, Math.cos(a) * 1.3 + 0.15, Math.sin(a) * 1.3 + 0.15, 6.7); } tube(mb, 'roofR', [0, 0, 6.3], [0, 0, 6.89], 1.0, 0.1, 12); }
      else { tube(mb, 'stoneD', [0, 0, 5.5], [0, 0, 5.7], 1.0, 1.0, 12); for (let i = 0; i < 8; i++) { const a = i * 0.785; box(mb, 'stone', Math.cos(a) * 0.82 - 0.14, Math.sin(a) * 0.82 - 0.14, 5.7, Math.cos(a) * 0.82 + 0.14, Math.sin(a) * 0.82 + 0.14, 6.01); } }
      return mb;
    },
    // 10 church: nave ±1 x ±1.99 to 2.9, steeple ±1 x -1.99..0 to 5.98
    CHURCH() {
      const mb = New(); base(mb, -1, -1.99, 1, 1.99, 'stoneD'); box(mb, 'stone', -0.95, -1.95, 0, 0.95, 1.95, 1.9); box(mb, 'roofR', -1, -1.99, 1.9, 1, 1.99, 2.9, 0.96, 0);
      for (let y = 0.3; y < 1.8; y += 0.55) for (const x of [-0.96, 0.96]) box(mb, 'fire', x - 0.01, y, 0.6, x + 0.01, y + 0.18, 1.4);
      box(mb, 'stoneL', -0.8, -1.99, 0, 0.8, -0.4, 4.3, 0.02); box(mb, 'fire', -0.15, -2.0, 3.4, 0.15, -1.99, 3.9); tube(mb, 'roofR', [0, -1.2, 4.3], [0, -1.2, 5.6], 0.8, 0.02, 4); bar(mb, 'iron', [0, -1.2, 5.5], [0, -1.2, 5.98], 0.05); bar(mb, 'iron', [-0.15, -1.2, 5.8], [0.15, -1.2, 5.8], 0.04);
      door(mb, 0, -1.99, 0.4, 0.9, -1); return mb;
    },
    // 11 desert office ±2 x ±1.99 to 7.98, crown -1.62..1.06 x -1.47..1.65 8.23..9.19
    DES_OFF() {
      const mb = New(); base(mb, -2, -2, 2, 2, 'stoneD'); box(mb, 'adobe', -2, -1.99, 0, 2, 1.99, 3.0, 0.04); box(mb, 'adobe', -1.8, -1.8, 3.0, 1.8, 1.8, 6.0, 0.08); box(mb, 'adobe', -1.5, -1.5, 6.0, 1.5, 1.5, 7.98, 0.1);
      for (const [z, r] of [[1.2, 1.99], [4.2, 1.75], [6.8, 1.45]]) for (let x = -r + 0.4; x < r - 0.3; x += 0.6) box(mb, 'fire', x, -r - 0.01, z, x + 0.2, -r, z + 0.4);
      for (const z of [3.0, 6.0]) box(mb, 'stoneD', -2, -2, z - 0.1, 2, 2, z + 0.06); box(mb, 'stoneD', -1.3, -1.2, 7.98, 0.9, 1.4, 8.23); tube(mb, 'adobe', [-0.28, 0.09, 8.23], [-0.28, 0.09, 9.19], 1.1, 0.4, 10); box(mb, 'fire', -0.4, -0.04, 9.0, -0.16, 0.22, 9.19);
      door(mb, 0, -1.99, 0.7, 1.0, -1); return mb;
    },
    // 12 stone head facing -x: block -1.5..1.5 x ±1 to 1.99, head -1..2.47 x ±1 1.99..4.96, nose -2.5..-0.84 x ±0.47 2.99..3.93
    HEAD() {
      const mb = New(); mound(mb, 'rockW', -1.6, -1.1, 1.6, 1.1, 1.2, 91); box(mb, 'stoneD', -1.5, -1, 0, 1.5, 1, 1.99, 0.1);
      box(mb, 'stone', -1.0, -0.98, 1.99, 2.2, 0.98, 4.6, 0.1); box(mb, 'stoneD', -0.8, -1.0, 4.6, 2.47, 1.0, 4.96, 0.1);
      box(mb, 'stone', -2.5, -0.2, 2.99, -0.9, 0.2, 3.25, 0, 0.08); box(mb, 'stone', -1.8, -0.4, 3.2, -0.9, 0.4, 3.93, 0.25, 0.15);
      for (const y of [-0.5, 0.5]) { box(mb, 'stoneD', -1.04, y - 0.25, 3.95, -0.98, y + 0.25, 4.15); box(mb, 'fire', -1.03, y - 0.12, 3.75, -0.99, y + 0.12, 3.88); }
      box(mb, 'stoneD', -1.06, -0.5, 2.3, -0.98, 0.5, 2.5); return mb;
    },
    // 13 palace: platform -3.99..4.49 x ±2.49 to 0.56, wings to ±4.46, hall ±1.99 1..2.99, spire tower -1.49..-0.5 x 0..0.99 to 7.97, crown to 9.97
    PALACE_R() {
      const mb = New(); box(mb, 'stoneD', -3.99, -2.49, -0.6, 4.49, 2.49, 0.56, 0.05); box(mb, 'stoneD', -2.28, -4.49, -0.6, 2.0, -2.55, 0.41, 0.05); box(mb, 'stoneD', -3.99, 2.46, -0.6, 4.49, 4.46, 0.63, 0.05);
      box(mb, 'stone', -2.68, -2.31, 0.5, 3.0, 1.99, 1.0, 0.04); box(mb, 'stoneL', -1.99, -1.99, 1.0, 1.99, 1.99, 2.7, 0.05); box(mb, 'roofR', -1.99, -1.99, 2.7, 1.99, 1.99, 2.99, 0.2);
      for (let x = -1.7; x < 1.8; x += 0.5) box(mb, 'fire', x, -2.0, 1.5, x + 0.18, -1.99, 2.2);
      box(mb, 'stone', 1.49, -1.99, 2.99, 1.99, -1.5, 3.99); box(mb, 'stone', 1.25, -2.24, 3.99, 2.24, -1.25, 4.99, 0.05); tube(mb, 'roofR', [1.75, -1.75, 4.99], [1.75, -1.75, 5.5], 0.6, 0.02, 8);
      box(mb, 'stoneL', -1.49, 0, 2.99, -0.5, 0.99, 7.97, 0.05); box(mb, 'stone', -1.25, 0.99, 4.98, -0.75, 1.99, 5.98); box(mb, 'stone', -1.49, 1.24, 5.98, -0.5, 2.24, 6.98, 0.05);
      box(mb, 'stoneD', -1.99, -0.5, 7.97, 0.0, 1.49, 8.6, 0.05); tube(mb, 'roofR', [-1.0, 0.5, 8.6], [-1.0, 0.5, 9.97], 0.95, 0.02, 8); box(mb, 'fire', -1.1, -0.01, 6.5, -0.9, 0.0, 7.2);
      for (const [x, y] of [[-3.6, -2.0], [4.1, -2.0], [-3.6, 2.0], [4.1, 2.0]]) { tube(mb, 'stone', [x, y, 0.5], [x, y, 1.0], 0.3, 0.3, 8); ball(mb, 'fire', x, y, 1.08, 0.1, 5, 7); }
      return mb;
    },
    // 14 rock house: -2..2 x -2.49..3.49 to 1, chimney ±0.5 x -0.5..1.49 to 2.74
    ROCKHOUSE() {
      const mb = New(); base(mb, -2, -2.49, 2, 3.49, 'stoneD'); box(mb, 'stone', -1.95, -2.45, 0, 1.95, 3.45, 0.8, 0.02); box(mb, 'roofR', -2, -2.49, 0.8, 2, 3.49, 1.0, 0.6, 0.3);
      for (let y = -1.8; y < 3; y += 1.1) box(mb, 'fire', 1.95, y, 0.35, 1.96, y + 0.25, 0.6); door(mb, -0.8, -2.45, 0.4, 0.6, -1);
      box(mb, 'stoneD', -0.5, -0.5, 0.8, 0.5, 1.49, 2.5, 0.08); box(mb, 'stone', -0.45, -0.45, 2.5, 0.45, 1.44, 2.74); return mb;
    },
    // 15 rock tower: shaft -1.25..0.75 to 3.98, overhang -3.75..2.25 x -1.74..1.25 to 5.98
    ROCKTOWER() {
      const mb = New(); mound(mb, 'rockW', -1.7, -1.7, 1.2, 1.2, 1.0, 151); box(mb, 'stone', -1.25, -1.25, 0, 0.75, 0.75, 3.98, 0.1);
      for (const a of [-1, 1]) bar(mb, 'stoneD', [-0.25, -0.25 + a * 0.3, 2.8], [-3.3, -0.25 + a * 0.6, 4.0], 0.25); box(mb, 'stoneD', -3.75, -1.74, 3.98, 2.25, 1.25, 4.4, 0.02);
      box(mb, 'stone', -3.6, -1.6, 4.4, 2.1, 1.1, 5.7, 0.05); for (let x = -3.3; x < 2; x += 0.7) box(mb, 'fire', x, -1.61, 4.8, x + 0.25, -1.6, 5.3); box(mb, 'roofR', -3.75, -1.74, 5.7, 2.25, 1.25, 5.98, 0.4); return mb;
    },
    // 16 watchtower: footing to 0.5, legs ±0.5 x -0.25..0.75 to 4.49, cabin ±1 x -0.75..1.25 to 5.3, roof to 6.52
    WATCHTOWER() {
      const mb = New(); box(mb, 'stoneD', -0.94, -0.75, -0.5, 1.0, 1.09, 0.5, 0.15); for (const [x, y] of [[-0.42, -0.17], [0.42, -0.17], [0.42, 0.67], [-0.42, 0.67]]) bar(mb, 'wood', [x * 1.4, 0.25 + (y - 0.25) * 1.4, 0.5], [x, y, 4.49], 0.09);
      for (const z of [1.5, 3.0]) { bar(mb, 'woodD', [-0.45, -0.17, z], [0.45, 0.67, z + 0.6], 0.05); bar(mb, 'woodD', [0.45, -0.17, z], [-0.45, 0.67, z + 0.6], 0.05); }
      box(mb, 'wood', -1, -0.75, 4.49, 1, 1.25, 4.6); box(mb, 'woodD', -0.95, -0.7, 4.6, 0.95, 1.2, 5.2, 0.02); box(mb, 'fire', -0.6, -0.72, 4.8, 0.6, -0.7, 5.05);
      box(mb, 'woodD', -1, -0.75, 5.2, 1, 1.25, 5.33); tube(mb, 'roofR', [0, 0.25, 5.33], [0, 0.25, 6.52], 1.15, 0.05, 4); return mb;
    },
    // 17 cross / monument -0.75..0.62 x -0.41..0.37 to 2
    CROSS() { const mb = New(); box(mb, 'stoneD', -0.75, -0.41, -0.4, 0.62, 0.37, 0.25, 0.08); box(mb, 'stone', -0.15, -0.15, 0.25, 0.15, 0.15, 2.0); box(mb, 'stone', -0.7, -0.13, 1.35, 0.6, 0.13, 1.6); box(mb, 'fire', -0.05, -0.16, 1.4, 0.05, -0.15, 1.55); return mb; },
    // 18 desert hut ±0.5 x -1..1.16 to 1
    DES_HOUSE() { const mb = New(); box(mb, 'adobe', -0.5, -1, -0.4, 0.5, 1.16, 0.75, 0.02); box(mb, 'adobe', -0.42, -0.85, 0.75, 0.42, 1.0, 1.0, 0.15); door(mb, 0, -1, 0.3, 0.45, -1); box(mb, 'fire', 0.5, 0.3, 0.4, 0.51, 0.6, 0.6); return mb; },
    // 20 grave: obelisk ±0.41 x ±0.5 to 2
    GRAVE() { const mb = New(); box(mb, 'stoneD', -0.41, -0.5, -0.3, 0.41, 0.5, 0.3, 0.04); box(mb, 'stoneL', -0.25, -0.3, 0.3, 0.25, 0.3, 1.75, 0.1); tube(mb, 'stoneL', [0, 0, 1.75], [0, 0, 2.0], 0.21, 0.0, 4); box(mb, 'fire', -0.05, -0.31, 1.2, 0.05, -0.3, 1.4); return mb; },
    // 21, 22 battlement ±1 x ±0.5 to 1.5, merlons at the ends to 1.99; 27, 28 plain wall to 1.99
    WALL(alongY, plain) {
      const mb = New(), bx = along(mb, alongY);
      bx('stoneD', -1, -0.5, -0.5, 1, 0.5, 0.3, 0.02); bx('stone', -1, -0.45, 0.3, 1, 0.45, plain ? 1.8 : 1.4, 0.04);
      if (plain) bx('stoneD', -1, -0.48, 1.8, 1, 0.48, 1.99); else for (const a of [-0.75, 0.75]) bx('stoneL', a - 0.25, -0.5, 1.4, a + 0.25, 0.5, 1.99, 0.02);
      bx('fire', -0.1, -0.46, 0.8, 0.1, -0.45, 1.1); return mb;
    },
    // 23, 24 stone bridge ±1 x ±0.5 1.99..2.99 with a parapet to 3.49 (the original has no pillar box: ours stands on one)
    C_LINK(alongY) {
      const mb = New(), bx = along(mb, alongY);
      bx('stoneD', -0.3, -0.35, -0.6, 0.3, 0.35, 1.99, 0.02); bx('stone', -1, -0.5, 1.99, 1, 0.5, 2.6); bx('stoneD', -1, -0.5, 2.6, 1, 0.5, 2.99);
      bx('stone', -0.5, -0.5, 2.99, 0.5, 0.5, 3.49, 0.05); bx('fire', -0.1, -0.51, 3.1, 0.1, -0.5, 3.35); return mb;
    },
    // 25 rock radar: rock to 1.06, mast ±0.5 1..4.59
    RADAR_ROCK() {
      const mb = New(); mound(mb, 'rockW', -1, -0.94, 1.5, 1.09, 1.06, 251); tube(mb, 'stone', [0, 0, 0.8], [0, 0, 3.6], 0.42, 0.22, 8);
      tube(mb, 'iron', [0, 0, 3.6], [0, 0, 3.8], 0.3, 0.3, 10); for (let i = 0; i < 3; i++) { const a = i * 2.09; bar(mb, 'iron', [0, 0, 3.8], [Math.cos(a) * 0.45, Math.sin(a) * 0.45, 4.4], 0.04); } ring(mb, 'iron', 0, 0, 4.4, 0.45, 0.03, 14); ball(mb, 'fire', 0, 0, 4.5, 0.08, 5, 7); return mb;
    },

    // ===================== Death Star / Plastic set (DS_*) =====================
    // 1-3 floating gun: base ±0.5 to 0.53, head ±0.5 1.53..2.03, a beam of light between
    GUN_F(v) {
      const mb = New(), n = ['neonG', 'neonY', 'neonM'][v - 1]; base(mb, -0.5, -0.5, 0.5, 0.5, 'dsD'); tube(mb, 'ds', [0, 0, 0], [0, 0, 0.53], 0.48, 0.38, 8); ring(mb, n, 0, 0, 0.5, 0.3, 0.03, 12);
      tube(mb, n, [0, 0, 0.53], [0, 0, 1.53], 0.05, 0.05, 6); box(mb, 'dsL', -0.42, -0.42, 1.53, 0.42, 0.42, 1.85, 0.1, 0.1); box(mb, 'dsD', -0.3, -0.3, 1.85, 0.3, 0.3, 2.03, 0.05);
      for (let k = 0; k < v; k++) tube(mb, 'dsD', [-0.12 + k * 0.12, 0.2, 1.72], [-0.12 + k * 0.12, 0.5, 1.72], 0.045, 0.04, 6); box(mb, n, -0.25, -0.43, 1.65, 0.25, -0.42, 1.72); return mb;
    },
    // 4-6 floating SAM: base ±1 to 1.06, launcher ±1 1.93..3.05
    SAM_F(v) {
      const mb = New(), n = ['neonG', 'neonY', 'neonM'][v - 1]; base(mb, -1, -1, 1, 1, 'dsD'); box(mb, 'ds', -0.95, -0.95, 0, 0.95, 0.95, 1.06, 0.3); ring(mb, n, 0, 0, 1.06, 0.4, 0.04, 14);
      tube(mb, n, [0, 0, 1.06], [0, 0, 1.93], 0.08, 0.08, 6); box(mb, 'dsL', -0.9, -0.9, 1.93, 0.9, 0.9, 2.3, 0.15); box(mb, 'ds', -0.7, -0.7, 2.3, 0.7, 0.7, 2.7, 0.05);
      for (const x of [-0.45, 0, 0.45]) tube(mb, 'white', [x, -0.6, 2.75], [x, 0.6, 2.95], 0.1, 0.1, 8); box(mb, n, -0.7, -0.71, 2.4, 0.7, -0.7, 2.5); return mb;
    },
    // 9-16 towers ±1 to 3.99: four looks, alternating
    DS_TOWER(v) {
      const mb = New(), n = ['neonG', 'neonC', 'neonM', 'neonY'][v % 4]; base(mb, -1, -1, 1, 1, 'dsD');
      if (v % 4 === 0) { box(mb, 'ds', -0.95, -0.95, 0, 0.95, 0.95, 3.7, 0.15); for (let z = 0.5; z < 3.5; z += 0.5) box(mb, 'dsD', -0.93 + z * 0.04, -0.93 + z * 0.04, z, 0.93 - z * 0.04, 0.93 - z * 0.04, z + 0.06); box(mb, n, -0.05, -0.96, 0.2, 0.05, -0.9, 2.6); box(mb, 'dsL', -0.7, -0.7, 3.7, 0.7, 0.7, 3.99, 0.2); }
      else if (v % 4 === 1) { tube(mb, 'ds', [0, 0, 0], [0, 0, 3.99], 0.98, 0.55, 6); for (const z of [1.0, 2.0, 3.0]) ring(mb, n, 0, 0, z, 0.98 - z * 0.108, 0.035, 6); }
      else if (v % 4 === 2) { for (const [x, y] of [[-0.55, -0.55], [0.55, -0.55], [0.55, 0.55], [-0.55, 0.55]]) box(mb, 'ds', x - 0.42, y - 0.42, 0, x + 0.42, y + 0.42, 2.5 + (x + y + 1.1) * 0.6, 0.05); box(mb, n, -0.12, -0.12, 0, 0.12, 0.12, 3.99); }
      else { box(mb, 'dsD', -0.98, -0.98, 0, 0.98, 0.98, 1.0, 0.1); tube(mb, 'dsL', [0, 0, 1.0], [0, 0, 3.4], 0.5, 0.5, 12); ball(mb, n, 0, 0, 3.6, 0.38, 8, 12); }
      return mb;
    },
    // 17 death dome: core ±2 to 4.9, cap to 5.96, wings out to ±3.84 to 2.06..3.47
    DEATH_DOME() {
      const mb = New(); base(mb, -3, -3, 3, 3, 'dsD'); tube(mb, 'ds', [0, 0, 0], [0, 0, 2.2], 2.0, 1.95, 24, false); ball(mb, 'dsL', 0, 0, 2.2, 1.95, 10, 24, 1.38);
      for (let i = 0; i < 12; i++) { const a = i * 0.5236; bar(mb, 'dsD', [Math.cos(a) * 1.96, Math.sin(a) * 1.96, 2.2], [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 4.85], 0.05); } tube(mb, 'ds', [0, 0, 4.8], [0, 0, 5.4], 1.25, 1.1, 14); tube(mb, 'neonM', [0, 0, 5.4], [0, 0, 5.5], 1.0, 1.0, 14); tube(mb, 'dsD', [0, 0, 5.5], [0, 0, 5.96], 0.9, 0.3, 14);
      for (let i = 0; i < 4; i++) { const c = [1, 0, -1, 0][i], s = [0, 1, 0, -1][i], q = (a0, b0, a1, b1) => { const x = [a0 * c - b0 * s, a1 * c - b1 * s], y = [a0 * s + b0 * c, a1 * s + b1 * c]; return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
        let r = q(1.99, -1.9, 2.99, 1.9); box(mb, 'ds', r[0], r[1], 0, r[2], r[3], 3.3, 0.06); r = q(2.99, -0.95, 3.8, 0.95); box(mb, 'dsL', r[0], r[1], 0, r[2], r[3], 2.05, 0.08); r = q(3.79, -0.4, 3.82, 0.4); box(mb, 'neonC', r[0], r[1], 0.1, r[2], r[3], 1.2); r = q(2.98, -1.5, 3.0, 1.5); box(mb, 'neonM', r[0], r[1], 2.6, r[2], r[3], 2.7); }
      return mb;
    },
    // 18 star tower: base ±1 to 3.45, disc ±2.99 3.45..4.45, neck to 6.5, cross arms ±2.5 at 6.44..7.01, spire to 10.98
    STAR_TOWER() {
      const mb = New(); base(mb, -1, -1, 1, 1, 'dsD'); box(mb, 'ds', -1, -1, 0, 1, 1, 3.45, 0.1); box(mb, 'neonC', -0.05, -1.0, 0.3, 0.05, -0.98, 3.3);
      tube(mb, 'dsL', [0, 0.06, 3.45], [0, 0.06, 4.0], 1.2, 2.95, 8); tube(mb, 'ds', [0, 0.06, 4.0], [0, 0.06, 4.45], 2.95, 2.5, 8); tube(mb, 'neonM', [0, 0.06, 4.0], [0, 0.06, 4.08], 2.97, 2.97, 8);
      box(mb, 'ds', -0.5, -0.5, 4.45, 0.5, 0.5, 6.5, 0.1); bar(mb, 'dsL', [-2.5, 0.06, 6.72], [2.5, 0.06, 6.72], 0.4); bar(mb, 'dsL', [0.03, -2.45, 6.72], [0.03, 2.45, 6.72], 0.4);
      for (const [x, y] of [[-2.5, 0], [2.5, 0], [0, -2.45], [0, 2.45]]) ball(mb, 'neonY', x, y, 6.72, 0.16, 5, 8); tube(mb, 'ds', [0, 0, 7.0], [0, 0, 10.6], 0.5, 0.06, 8); box(mb, 'lampR', -0.04, -0.04, 10.9, 0.04, 0.04, 10.98); return mb;
    },
    // 19 space tower: block ±1 to 2, needle ±0.25 to 3.99, pod ±1 to 4.83, cap to 5.99
    SPACETOWER() {
      const mb = New(); base(mb, -1, -1, 1, 1, 'dsD'); box(mb, 'ds', -1, -1, 0, 1.02, 1.03, 2.0, 0.25); tube(mb, 'dsL', [0, 0, 2.0], [0, 0, 3.99], 0.25, 0.22, 8); for (const z of [2.6, 3.3]) ring(mb, 'neonG', 0, 0, z, 0.26, 0.03, 10);
      tube(mb, 'ds', [0, 0.03, 3.99], [0, 0.03, 4.4], 0.4, 1.0, 12); tube(mb, 'glassD', [0, 0.03, 4.4], [0, 0.03, 4.6], 1.0, 1.0, 12); tube(mb, 'ds', [0, 0.03, 4.6], [0, 0.03, 4.83], 1.0, 0.75, 12);
      tube(mb, 'dsL', [0, -0.12, 4.85], [0, -0.12, 5.5], 0.72, 0.3, 10); tube(mb, 'neonG', [0, -0.12, 5.5], [0, -0.12, 5.99], 0.05, 0.02, 6); return mb;
    },
    // 27-30 conduit links: DL ±1 x ±0.5 1..1.99, DH 3.49..3.99 (27, 29 along x; 28, 30 along y)
    DS_LINK(alongY, high) {
      const mb = New(), bx = along(mb, alongY), z0 = high ? 3.49 : 1.0, z1 = high ? 3.99 : 1.99, n = high ? 'neonC' : 'neonM';
      bx('dsD', -0.25, -0.25, -0.5, 0.25, 0.25, z0, 0.02); bx('ds', -1, -0.5, z0, 1, 0.5, z0 + (z1 - z0) * 0.3); bx('dsL', -1, -0.4, z0 + (z1 - z0) * 0.3, 1, 0.4, z1 - 0.05); bx(n, -1, -0.12, z1 - 0.06, 1, 0.12, z1); bx(n, -1, -0.41, z0 + (z1 - z0) * 0.5, 1, -0.4, z0 + (z1 - z0) * 0.6);
      return mb;
    },
  };
  Object.assign(SF.buildingModels, B);

  // model keys -> parts (SF.MODELS, as the Earth set)
  const one = (build, ...args) => ({ parts: [{ build, args }] });
  Object.assign(SF.MODELS, {
    SAM_BOAT: one('SAM_BOAT'), CARRIER: one('CARRIER'), CON_TOWER: one('CON_TOWER'), OFFICE_LOW: one('OFFICE_LOW'), OFFICE_R: one('OFFICE_R'), FACTORY_S: one('FACTORY_S'),
    OIL_RIG: one('OIL_RIG'), LIGHTHOUSE: one('LIGHTHOUSE'), PIER: one('PIER'), BLOCK5: one('BLOCK5'), SPACEWALL_X: one('SPACEWALL', false), SPACEWALL_Y: one('SPACEWALL', true), PALM: one('PALM'),
    HANG_2: one('HANG_2'), DEATH_HANG: one('DEATH_HANG', false), DEATH_HANG_D: one('DEATH_HANG', true), FUEL_TANK: one('FUEL_TANK'), CHEM_1: one('CHEM_1'), CHEM_2: one('CHEM_2'), ROCKIT: one('ROCKIT'),
    COOL_TOWER: one('COOL_TOWER', false), COOL_DEATH: one('COOL_TOWER', true),
    CPIPE_X: one('CPIPE', -1, 1, -1, 1), CPIPE_B11: one('CPIPE', -1, 0.5, 0, 0, 0.25, 0), CPIPE_B12: one('CPIPE', -0.5, 1, 0, 0, -0.25, 0), CPIPE_1: one('CPIPE', -1, 1, 0, 0),
    CPIPE_B21: one('CPIPE', 0, 0, -1, 0.5, 0, 0.25), CPIPE_B22: one('CPIPE', 0, 0, -0.5, 1, 0, -0.25), CPIPE_2: one('CPIPE', 0, 0, -1, 1),
    R_GUN1: one('R_GUN', 0.5, 1.0, [-1.25, -0.97, 1.0, 0.97, 0.53]), R_GUN2: one('R_GUN', 0.28, 1.25, [-1.25, -0.66, 1.0, 1.25, 0.31]), R_GUN3: one('R_GUN', 0.34, 1.25, [-1.03, -1.0, 1.0, 0.97, 0.34]),
    R_SAM1: one('R_SAM', 0.5, 1.72, [-1.25, -0.97, 1.0, 0.97, 0.53]), R_SAM2: one('R_SAM', 0.28, 2.0, [-1.25, -0.66, 1.0, 1.25, 0.31]), R_SAM3: one('R_SAM', 0.34, 2.0, [-1.03, -1.0, 1.0, 0.97, 0.34]),
    ROCK_HANG: one('ROCK_HANG'), T_R_HANG: one('T_R_HANG'), C_L_TOWER: one('C_TOWER', false), C_TOWER2: one('C_TOWER', true), CHURCH: one('CHURCH'), DES_OFF: one('DES_OFF'), HEAD: one('HEAD'),
    PALACE_R: one('PALACE_R'), ROCKHOUSE: one('ROCKHOUSE'), ROCKTOWER: one('ROCKTOWER'), WATCHTOWER: one('WATCHTOWER'), CROSS: one('CROSS'), DES_HOUSE: one('DES_HOUSE'), GRAVE: one('GRAVE'),
    WALL1: one('WALL', false, false), WALL2: one('WALL', true, false), WALL1_S: one('WALL', false, true), WALL2_S: one('WALL', true, true), C_LINK1: one('C_LINK', false), C_LINK2: one('C_LINK', true), RADAR_ROCK: one('RADAR_ROCK'),
    GUN_F1: one('GUN_F', 1), GUN_F2: one('GUN_F', 2), GUN_F3: one('GUN_F', 3), SAM_F1: one('SAM_F', 1), SAM_F2: one('SAM_F', 2), SAM_F3: one('SAM_F', 3),
    DS_TOWER0: one('DS_TOWER', 0), DS_TOWER1: one('DS_TOWER', 1), DS_TOWER2: one('DS_TOWER', 2), DS_TOWER3: one('DS_TOWER', 3),
    DEATH_DOME: one('DEATH_DOME'), STAR_TOWER: one('STAR_TOWER'), SPACETOWER: one('SPACETOWER'),
    DL_LINK1: one('DS_LINK', false, false), DL_LINK2: one('DS_LINK', true, false), DH_LINK1: one('DS_LINK', false, true), DH_LINK2: one('DS_LINK', true, true),
  });

  // object ids -> names, per graphics set (Graphics_Set.h ES_*, CM_*, TH_*, SP_*, DS_*; the Earth land set's EL_* is
  // SF.EL_NAMES). ICE uses EL_* (its graphics file is a byte copy of EARTH), PLASTIC uses DS_* (a copy of DEATH).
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
    CHEMICAL: [null, 'GUN2', 'GUN2', 'GUN1', 'SAM4', 'SAM3', 'SAM2', 'HANG_2', 'DEATH_HANG', 'FUEL_TANK', 'CHEM_1', 'CHEM_2', 'RADAR', 'ROCKIT', 'OFFICE', 'CON_TOWER',
      'COOL_TOWER', 'OFFICE_LOW', 'BLOCK5', 'BLOCK_TOWER', 'COMMS_TOWER', 'TANK_TOWER', 'FACTORY2', 'FACTORY1', 'ARCH', 'LINK_X', 'LINK_Y', 'SPACEWALL_X', 'SPACEWALL_Y',
      'CPIPE_X', 'CPIPE_B11', 'CPIPE_B12', 'CPIPE_1', 'CPIPE_B21', 'CPIPE_B22', 'CPIPE_2', ...RUB],
    WARRIOR: [null, 'R_GUN1', 'R_GUN2', 'R_GUN3', 'R_SAM1', 'R_SAM2', 'R_SAM3', 'ROCK_HANG', 'T_R_HANG', 'C_L_TOWER', 'CHURCH', 'DES_OFF', 'HEAD', 'PALACE_R', 'ROCKHOUSE',
      'ROCKTOWER', 'WATCHTOWER', 'CROSS', 'DES_HOUSE', 'TREE', 'GRAVE', 'WALL1', 'WALL2', 'C_LINK1', 'C_LINK2', 'RADAR_ROCK', 'C_TOWER2', 'WALL1_S', 'WALL2_S', ...RUB],
    DEATH: [null, 'GUN_F1', 'GUN_F2', 'GUN_F3', 'SAM_F1', 'SAM_F2', 'SAM_F3', 'DEATH_HANG_D', null, 'DS_TOWER0', 'DS_TOWER1', 'DS_TOWER2', 'DS_TOWER3', 'DS_TOWER0', 'DS_TOWER1',
      'DS_TOWER2', 'DS_TOWER3', 'DEATH_DOME', 'STAR_TOWER', 'SPACETOWER', 'DOME_S', 'ARCH', 'COOL_DEATH', 'SAUCER', 'ROCKIT', 'SPACEWALL_X', 'SPACEWALL_Y',
      'DL_LINK1', 'DL_LINK2', 'DH_LINK1', 'DH_LINK2', 'PYRAMID', ...RUB],
  };
  SF.SET_MODEL.EARTH = SF.SET_MODEL.ICE = SF.EL_MODEL; SF.SET_MODEL.PLASTIC = SF.SET_MODEL.DEATH;
})(window.SF = window.SF || {});
