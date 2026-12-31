// sf_textures.js — the pictures of all model materials, made at the start, no image files. Two texture arrays, one layer a material (its id - 1):
//   model      RGB = tint around a neutral 0.73 sRGB (the shader multiplies by 2, so the vertex colour is the base colour),
//              A = mask: lamps of windows, where paint goes first, the dark stripe, the paint of a sign (sf_model_shader.js)
//   modelNorm  RG = tangent normal, B = roughness, A = height
// v runs DOWN the wall, as MeshBuilder.addQuad lays it: the top of a canvas is v = 0. Rain runs down, letters stand upright.
// THE LIST (names: SF.TEX, metres a repeat: SF.TEX_TILE, sf_model_mats.js)
//   drawn here on canvases: 1 facade with windows, 2 glass panes, 3 armour plating, 4 ship hull, 5 bare concrete, 7 dressed stone, 8 roof tiles,
//   9 machine decks, 10 ribbed cladding, 11 rough natural stone (7 to 11 for the other planets' buildings, sf_models_sets.js); 6 is foliage: no picture
//   sf_model_mats.js: 12 paint, 13 steel, 14 composite, 15 rubber, 16 tread, 17 machine, 18 grille, 19 heat, 20 window, 21 sign, 22 stripes, 23 cast concrete
// 1024 pixels a layer, 512 on LOW, 2048 on ULTRA (made again when the quality is switched: SF.textures.follow). Canvases are drawn on, everything else happens on the card.
// Recipes (window grid, geodesic glass, plating with seams and rivets, hull panels) start from antigravity/src/textures.js; redrawn for the polish run
// (neutral tint, lamp mask, wear). Terrain layers: sf_matgen.js. invented look.
(function (SF) {
  'use strict';
  const SIZE = 1024;                                           // the drawings count in these; on ULTRA a canvas has twice as many pixels, on LOW half as many (the two arrays: 61 MB of the card, 245 on HIGH, 981 on ULTRA)
  let scale = 1, used = 0; const pool = [];

  // the next of three canvases that every layer uses again: colour, height, mask
  function canvas() { const q = pool[used] || (pool[used] = document.createElement('canvas')); used++; q.width = q.height = SIZE * scale; const x = q.getContext('2d'); x.scale(scale, scale); return [q, x]; }
  const grey = (v, a) => 'rgba(' + v + ',' + v + ',' + v + ',' + (a === undefined ? 1 : a) + ')';
  function speckle(x, rng, n, dark, light, w, h) {
    for (let i = 0; i < n; i++) { x.fillStyle = rng() > 0.5 ? grey(255, light) : grey(0, dark); x.fillRect(rng() * SIZE, rng() * SIZE, 1 + rng() * w, 1 + rng() * h); }
  }
  function streaks(x, rng, n, col, w, h) {                     // rain and rust running down
    for (let i = 0; i < n; i++) {
      const px = rng() * SIZE, py = rng() * SIZE, l = h * (0.3 + rng()), g = x.createLinearGradient(0, py, 0, py + l);
      g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(px, py, 1 + rng() * w, l);
    }
  }
  function blotches(x, rng, n, col, r) {
    for (let i = 0; i < n; i++) {
      const px = rng() * SIZE, py = rng() * SIZE, q = r * (0.3 + rng());
      for (const [ox, oy] of [[0, 0], [SIZE, 0], [0, SIZE], [-SIZE, 0], [0, -SIZE]]) {
        const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, q); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g; x.fillRect(px + ox - q, py + oy - q, q * 2, q * 2);
      }
    }
  }

  // 1. facade: 8 bays x 16 floors, precast bands, recessed windows (alpha = glass, lit per room in the shader)
  function facade() {
    const [c, x] = canvas(), [h, y] = canvas(), [m, z] = canvas(), rng = SF.ag.mulberry32(1111), cw = SIZE / 8, ch = SIZE / 16; z.fillStyle = '#000'; z.fillRect(0, 0, SIZE, SIZE); z.fillStyle = '#fff';
    x.fillStyle = grey(184); x.fillRect(0, 0, SIZE, SIZE); y.fillStyle = grey(190); y.fillRect(0, 0, SIZE, SIZE);
    for (let r = 0; r < 16; r++) {
      x.fillStyle = grey(r % 4 === 0 ? 150 : 176 + rng() * 22); x.fillRect(0, r * ch, SIZE, ch);
      y.fillStyle = grey(r % 4 === 0 ? 150 : 200); y.fillRect(0, r * ch, SIZE, 13);
      x.fillStyle = grey(20, 0.5); x.fillRect(0, r * ch, SIZE, 3); x.fillStyle = grey(255, 0.16); x.fillRect(0, r * ch + 3, SIZE, 2);
    }
    for (let b = 0; b < 8; b++) { x.fillStyle = grey(206, 0.55); x.fillRect(b * cw - 7, 0, 14, SIZE); y.fillStyle = grey(245); y.fillRect(b * cw - 8, 0, 16, SIZE); }
    speckle(x, rng, 5000, 0.06, 0.05, 8, 8); streaks(x, rng, 260, 'rgba(20,16,12,0.30)', 5, 190); blotches(x, rng, 22, 'rgba(60,44,30,0.16)', 150);
    for (let r = 0; r < 16; r++) for (let b = 0; b < 8; b++) {
      const px = b * cw + 18, py = r * ch + 17, w = cw - 36, q = ch - 28;
      if (r % 8 === 7) {                                          // service floors: louvres
        for (let k = 0; k < 6; k++) { x.fillStyle = grey(70); x.fillRect(px, py + k * 6, w, 3); y.fillStyle = grey(90); y.fillRect(px, py + k * 6, w, 3); } continue;
      }
      x.fillStyle = grey(52); x.fillRect(px - 4, py - 4, w + 8, q + 8); y.fillStyle = grey(70); y.fillRect(px - 4, py - 4, w + 8, q + 8);
      x.fillStyle = rng() < 0.12 ? '#8b9aa6' : '#56636f'; x.fillRect(px, py, w, q); y.fillStyle = grey(40); y.fillRect(px, py, w, q);
      x.fillStyle = grey(60); x.fillRect(px + w * 0.5 - 1.5, py, 3, q);
      z.fillRect(px, py, w * 0.5 - 2, q); z.fillRect(px + w * 0.5 + 2, py, w * 0.5 - 2, q);
    }
    return { c, h, m, strength: 1.5, rough: [0.80, 0, 60, -0.62] };
  }
  // 2. glass: dark panes in a steel lattice
  function glass() {
    const [c, x] = canvas(), [h, y] = canvas(), rng = SF.ag.mulberry32(77);
    const g = x.createLinearGradient(0, 0, SIZE, SIZE); g.addColorStop(0, '#6f97ad'); g.addColorStop(0.5, '#53788f'); g.addColorStop(1, '#85b2c6');
    x.fillStyle = g; x.fillRect(0, 0, SIZE, SIZE); y.fillStyle = grey(60); y.fillRect(0, 0, SIZE, SIZE);
    const n = 4, q = SIZE / n;
    for (let r = 0; r < n; r++) for (let b = 0; b < n; b++) { x.fillStyle = rng() > 0.5 ? 'rgba(190,235,255,0.10)' : 'rgba(0,10,25,0.16)'; x.beginPath(); x.moveTo(b * q, r * q); x.lineTo((b + 1) * q, r * q); x.lineTo(b * q, (r + 1) * q); x.fill(); }
    for (const [z, col, lw] of [[x, '#9aa4ad', 12], [y, grey(230), 12]]) {
      z.strokeStyle = col; z.lineWidth = lw; z.beginPath();
      for (let k = 0; k <= n; k++) { z.moveTo(k * q, 0); z.lineTo(k * q, SIZE); z.moveTo(0, k * q); z.lineTo(SIZE, k * q); }
      z.stroke(); z.lineWidth = lw * 0.6; z.beginPath(); for (let k = -n; k <= n; k++) { z.moveTo(k * q, 0); z.lineTo(k * q + SIZE, SIZE); } z.stroke();
    }
    return { c, h, strength: 1.2, rough: [0.42, 0, 151, -0.35] };
  }
  // 3. armour plating: panels of mixed size, seams, rivets, hatches, chipped edges
  function plating() {
    const [c, x] = canvas(), [h, y] = canvas(), rng = SF.ag.mulberry32(2222);
    x.fillStyle = grey(182); x.fillRect(0, 0, SIZE, SIZE); y.fillStyle = grey(180); y.fillRect(0, 0, SIZE, SIZE);
    const panel = (px, py, w, q) => {
      const v = 160 + rng() * 46; x.fillStyle = 'rgb(' + [v, v, v * (0.97 + rng() * 0.07)].map(Math.round).join(',') + ')'; x.fillRect(px, py, w, q);
      y.fillStyle = grey(168 + rng() * 34); y.fillRect(px, py, w, q);
      x.strokeStyle = grey(24, 0.85); x.lineWidth = 4; x.strokeRect(px, py, w, q); y.strokeStyle = grey(50); y.lineWidth = 5; y.strokeRect(px, py, w, q);
      x.strokeStyle = grey(255, 0.28); x.lineWidth = 1.5; x.strokeRect(px + 4, py + 4, w - 8, q - 8);
      for (let k = 14; k < w - 8; k += 28) for (const ry of [py + 11, py + q - 13]) { x.fillStyle = grey(215, 0.7); x.fillRect(px + k, ry, 4, 4); y.fillStyle = grey(250); y.fillRect(px + k, ry, 4, 4); }
      const t = rng();
      if (t > 0.84 && w > 100) { for (let k = 0; k < 7; k++) { x.fillStyle = grey(44); x.fillRect(px + 26, py + q * 0.3 + k * 8, w - 52, 4); y.fillStyle = grey(70); y.fillRect(px + 26, py + q * 0.3 + k * 8, w - 52, 4); } }
      else if (t > 0.72) { x.strokeStyle = grey(40, 0.8); x.lineWidth = 3; x.strokeRect(px + w * 0.28, py + q * 0.25, w * 0.44, q * 0.5); y.strokeStyle = grey(90); y.lineWidth = 3; y.strokeRect(px + w * 0.28, py + q * 0.25, w * 0.44, q * 0.5); }
    };
    const split = (px, py, w, q, d) => {
      if (d === 0 || (d < 3 && rng() < 0.28)) return panel(px, py, w, q);
      if (w >= q) { split(px, py, w / 2, q, d - 1); split(px + w / 2, py, w / 2, q, d - 1); } else { split(px, py, w, q / 2, d - 1); split(px, py + q / 2, w, q / 2, d - 1); }
    };
    split(0, 0, SIZE, SIZE, 6);
    speckle(x, rng, 6000, 0.06, 0.06, 26, 2); streaks(x, rng, 240, 'rgba(48,26,12,0.36)', 6, 170); blotches(x, rng, 26, 'rgba(30,24,20,0.18)', 120);
    return { c, h, strength: 1.5, rough: [0.50, 0.5, 0, 0] };
  }
  // 4. ship hull: teal-green panels (vertex colour tints it), soot, chipped paint, stencils
  function hull() {
    const [c, x] = canvas(), [h, y] = canvas(), rng = SF.ag.mulberry32(3333);
    x.fillStyle = 'rgb(146,188,162)'; x.fillRect(0, 0, SIZE, SIZE); y.fillStyle = grey(190); y.fillRect(0, 0, SIZE, SIZE);
    const n = 8, q = SIZE / n;
    for (let r = 0; r < n; r++) for (let b = 0; b < n; b++) {
      const v = rng() * 30 - 15; x.fillStyle = 'rgb(' + [146 + v, 188 + v, 162 + v * 0.8].map(Math.round).join(',') + ')'; x.fillRect(b * q, r * q, q, q);
      y.fillStyle = grey(184 + rng() * 18); y.fillRect(b * q, r * q, q, q);
    }
    for (let r = 0; r <= n; r++) for (const [z, col, w] of [[x, 'rgba(22,40,32,0.85)', 4], [y, grey(60), 5]]) {
      z.fillStyle = col; z.fillRect(0, r * q - w / 2, SIZE, w);
      for (let b = 0; b < n; b++) z.fillRect(b * q + ((r & 1) ? q / 2 : 0) - w / 2, r * q, w, q);
    }
    for (let r = 0; r < n; r++) for (let k = 10; k < SIZE; k += 22) { x.fillStyle = 'rgba(225,245,232,0.5)'; x.fillRect(k, r * q + 9, 3, 3); y.fillStyle = grey(250); y.fillRect(k, r * q + 9, 3, 3); }
    for (let i = 0; i < 16; i++) { const px = rng() * 900, py = rng() * 900, w = 34 + rng() * 60, l = 26 + rng() * 50; x.strokeStyle = 'rgba(24,44,34,0.8)'; x.lineWidth = 2.5; x.strokeRect(px, py, w, l); y.strokeStyle = grey(100); y.lineWidth = 3; y.strokeRect(px, py, w, l); }
    speckle(x, rng, 5200, 0.07, 0.06, 4, 46); streaks(x, rng, 170, 'rgba(14,16,14,0.42)', 8, 210); blotches(x, rng, 20, 'rgba(16,20,18,0.24)', 120);
    for (let i = 0; i < 420; i++) { x.fillStyle = rng() > 0.4 ? 'rgba(205,210,206,0.75)' : 'rgba(70,74,70,0.8)'; const b = Math.floor(rng() * n) * q + rng() * 8, r = rng() * SIZE; if (rng() > 0.5) x.fillRect(b, r, 2 + rng() * 5, 2 + rng() * 9); else x.fillRect(r, b, 2 + rng() * 9, 2 + rng() * 5); }
    x.fillStyle = 'rgba(240,236,214,0.75)'; x.font = 'bold 26px monospace'; for (const [t, px, py] of [['NO STEP', 60, 330], ['FED-07', 560, 76], ['RESCUE', 700, 600], ['07', 190, 860]]) x.fillText(t, px, py);
    return { c, h, strength: 1.3, rough: [0.36, 0.75, 0, 0] };
  }
  // 5. bare concrete: board marks, pour joints, tie holes, stains
  function concrete() {
    const [c, x] = canvas(), [h, y] = canvas(), rng = SF.ag.mulberry32(5151);
    x.fillStyle = grey(188); x.fillRect(0, 0, SIZE, SIZE); y.fillStyle = grey(185); y.fillRect(0, 0, SIZE, SIZE);
    for (let r = 0; r < 32; r++) { const v = 172 + rng() * 32; x.fillStyle = grey(Math.round(v)); x.fillRect(0, r * 32, SIZE, 32); y.fillStyle = grey(Math.round(176 + rng() * 18)); y.fillRect(0, r * 32, SIZE, 32); x.fillStyle = grey(30, 0.16); x.fillRect(0, r * 32, SIZE, 2); }
    for (let k = 0; k < 4; k++) { x.fillStyle = grey(30, 0.6); x.fillRect(0, k * 256, SIZE, 4); x.fillRect(k * 256, 0, 4, SIZE); y.fillStyle = grey(80); y.fillRect(0, k * 256, SIZE, 6); y.fillRect(k * 256, 0, 6, SIZE); }
    for (let a = 64; a < SIZE; a += 128) for (let b = 64; b < SIZE; b += 128) { x.fillStyle = grey(60, 0.8); y.fillStyle = grey(60); for (const z of [x, y]) { z.beginPath(); z.arc(a, b, 5, 0, 7); z.fill(); } }
    speckle(x, rng, 9000, 0.08, 0.06, 5, 5); streaks(x, rng, 320, 'rgba(24,20,16,0.30)', 8, 230); blotches(x, rng, 40, 'rgba(50,38,28,0.15)', 150); blotches(x, rng, 12, 'rgba(255,255,255,0.10)', 110);
    return { c, h, strength: 1.1, rough: [0.88, 0, 0, 0] };
  }

  // 7. dressed stone: courses of uneven blocks, worn edges, a few lost corners, moss and rain marks. 2 cells a repeat
  function stone() {
    const [c, x] = canvas(), [h, y] = canvas(), rng = SF.ag.mulberry32(7070);
    x.fillStyle = grey(96); x.fillRect(0, 0, SIZE, SIZE); y.fillStyle = grey(70); y.fillRect(0, 0, SIZE, SIZE);
    const rows = [72, 58, 66, 80, 54, 64, 74, 60, 68, 56, 78, 62, 70, 58, 104]; let py = 0;
    rows.forEach((q, r) => {
      let px = -rng() * 120, first = px; const W = SIZE;
      while (px < first + W - 1) {
        let w = 62 + rng() * 118; if (first + W - px - w < 56) w = first + W - px;
        const v = 152 + rng() * 66, warm = 0.93 + rng() * 0.09, up = 176 + rng() * 52, cut = rng();
        for (const o of [0, W]) {
          const X = px + o; if (X > W || X + w < 0) continue;
          x.fillStyle = 'rgb(' + [v, v * (0.5 + warm * 0.5), v * warm].map(Math.round).join(',') + ')'; x.fillRect(X + 3, py + 3, w - 6, q - 6);
          x.fillStyle = grey(255, 0.20); x.fillRect(X + 4, py + 3, w - 8, 4); x.fillStyle = grey(0, 0.24); x.fillRect(X + 4, py + q - 9, w - 8, 6); x.fillStyle = grey(0, 0.12); x.fillRect(X + w - 8, py + 4, 5, q - 8);
          y.fillStyle = grey(Math.round(up * 0.72)); y.fillRect(X + 3, py + 3, w - 6, q - 6); y.fillStyle = grey(Math.round(up * 0.9)); y.fillRect(X + 6, py + 6, w - 12, q - 12); y.fillStyle = grey(Math.round(up)); y.fillRect(X + 10, py + 10, w - 20, q - 20);
          if (cut < 0.16) for (const [z, col] of [[x, grey(104)], [y, grey(84)]]) { z.fillStyle = col; z.beginPath(); z.moveTo(X + 3, py + 3); z.lineTo(X + 3 + 26 + cut * 90, py + 3); z.lineTo(X + 3, py + 3 + 18 + cut * 70); z.fill(); }
          else if (cut > 0.93) { x.strokeStyle = grey(40, 0.6); x.lineWidth = 2.5; x.beginPath(); x.moveTo(X + w * 0.3, py + 4); x.lineTo(X + w * 0.45, py + q * 0.5); x.lineTo(X + w * 0.4, py + q - 6); x.stroke(); y.strokeStyle = grey(70); y.lineWidth = 3; y.beginPath(); y.moveTo(X + w * 0.3, py + 4); y.lineTo(X + w * 0.45, py + q * 0.5); y.lineTo(X + w * 0.4, py + q - 6); y.stroke(); }
        }
        px += w;
      }
      py += q;
    });
    speckle(x, rng, 15000, 0.13, 0.10, 6, 5); speckle(y, rng, 9000, 0.10, 0.10, 6, 5);
    streaks(x, rng, 150, 'rgba(26,22,18,0.26)', 10, 240); blotches(x, rng, 22, 'rgba(54,62,30,0.24)', 120); blotches(x, rng, 16, 'rgba(255,244,220,0.12)', 130);
    return { c, h, strength: 1.9, rough: [0.92, 0, 0, 0] };
  }
  // 8. roof tiles: rounded tiles in overlapping rows, each its own tone, some slipped. The lower edge of a row is its high edge
  function tiles() {
    const [c, x] = canvas(), [h, y] = canvas(), rng = SF.ag.mulberry32(8080), R = 14, C = 16, q = SIZE / R, w = SIZE / C;
    x.fillStyle = grey(60); x.fillRect(0, 0, SIZE, SIZE); y.fillStyle = grey(40); y.fillRect(0, 0, SIZE, SIZE);
    for (let r = -1; r < R; r++) for (let b = -1; b <= C; b++) {
      const t = SF.ag.mulberry32(((r + R) % R) * 131 + ((b + C) % C) * 17 + 5), v = 142 + t() * 78, slip = t() < 0.07 ? 9 : 0, px = b * w + (r & 1 ? w / 2 : 0), py = r * q + slip;
      const shape = (z, i) => { z.beginPath(); z.moveTo(px + i, py); z.lineTo(px + w - i, py); z.lineTo(px + w - i, py + q * 0.86); z.quadraticCurveTo(px + w / 2, py + q * 1.34 - i, px + i, py + q * 0.86); z.closePath(); };
      const g = x.createLinearGradient(0, py, 0, py + q * 1.1); g.addColorStop(0, grey(Math.round(v * 0.52))); g.addColorStop(0.35, grey(Math.round(v * 0.9))); g.addColorStop(1, grey(Math.round(v * 1.08))); x.fillStyle = grey(38); shape(x, 0); x.fill(); x.fillStyle = g; shape(x, 3.5); x.fill();
      const k = y.createLinearGradient(0, py, 0, py + q * 1.1); k.addColorStop(0, grey(80)); k.addColorStop(1, grey(236)); y.fillStyle = grey(50); shape(y, 0); y.fill(); y.fillStyle = k; shape(y, 4); y.fill();
    }
    speckle(x, rng, 6000, 0.10, 0.08, 5, 6); blotches(x, rng, 20, 'rgba(40,50,24,0.28)', 110); blotches(x, rng, 14, 'rgba(20,16,14,0.22)', 150); streaks(x, rng, 90, 'rgba(20,16,12,0.26)', 8, 200);
    return { c, h, strength: 1.6, rough: [0.80, 0, 0, 0] };
  }
  // 9. machine decks: a grid of trenches with boxes, vents and pipe runs of many sizes between them. 2 cells a repeat
  function decks() {
    const [c, x] = canvas(), [h, y] = canvas(), rng = SF.ag.mulberry32(9090), N = 8, q = SIZE / N;
    x.fillStyle = grey(150); x.fillRect(0, 0, SIZE, SIZE); y.fillStyle = grey(120); y.fillRect(0, 0, SIZE, SIZE);
    const put = (px, py, w, d, v, z) => { x.fillStyle = grey(Math.round(v)); x.fillRect(px, py, w, d); x.fillStyle = grey(255, 0.22); x.fillRect(px, py, w, 2); x.fillRect(px, py, 2, d); x.fillStyle = grey(0, 0.40); x.fillRect(px, py + d - 3, w, 3); x.fillRect(px + w - 3, py, 3, d); y.fillStyle = grey(Math.round(z)); y.fillRect(px, py, w, d); };
    for (let r = 0; r < N; r++) for (let b = 0; b < N; b++) {
      const X = b * q + 7, Y = r * q + 7, S = q - 14, k = rng(); put(X, Y, S, S, 164 + rng() * 34, 140);
      if (k < 0.26) for (let i = 0; i < 7; i++) put(X + 10, Y + 10 + i * (S - 20) / 7, S - 20, (S - 20) / 7 - 5, i & 1 ? 120 : 186, i & 1 ? 110 : 190);
      else if (k < 0.52) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { if (rng() < 0.25) continue; const u = (S - 12) / 4; put(X + 6 + i * u, Y + 6 + j * u, u - 5 - rng() * 8, u - 5 - rng() * 8, 130 + rng() * 80, 150 + rng() * 90); }
      else if (k < 0.72) { const u = 10 + rng() * 12; put(X + u, Y + u, S - 2 * u, S - 2 * u, 140 + rng() * 40, 205); put(X + u + 14, Y + u + 14, S - 2 * u - 28, S - 2 * u - 28, 110 + rng() * 80, 235); }
      else for (let i = 0; i < 5; i++) { const w = 12 + rng() * 34, d = 12 + rng() * 34; put(X + 4 + rng() * (S - w - 8), Y + 4 + rng() * (S - d - 8), w, d, 120 + rng() * 90, 160 + rng() * 80); }
    }
    for (const [z, col] of [[x, grey(40)], [y, grey(20)]]) { z.fillStyle = col; for (let k = 0; k < N; k++) { z.fillRect(0, k * q - 4, SIZE, 8); z.fillRect(k * q - 4, 0, 8, SIZE); } z.fillRect(0, SIZE - 4, SIZE, 4); z.fillRect(SIZE - 4, 0, 4, SIZE); }
    for (let i = 0; i < 9; i++) { const k = Math.floor(rng() * N) * q + (i % 3) * 5 - 8, up = i & 1; for (const [z, a, b] of [[x, grey(176), grey(70, 0.7)], [y, grey(230), grey(120)]]) { z.fillStyle = a; if (up) z.fillRect(k, 0, 6, SIZE); else z.fillRect(0, k, SIZE, 6); z.fillStyle = b; for (let j = 0; j < SIZE; j += 128) if (up) z.fillRect(k - 2, j + 40, 10, 8); else z.fillRect(j + 40, k - 2, 8, 10); } }
    speckle(x, rng, 5000, 0.08, 0.07, 12, 3); streaks(x, rng, 120, 'rgba(12,12,16,0.32)', 7, 160); blotches(x, rng, 18, 'rgba(16,16,22,0.20)', 130);
    return { c, h, strength: 1.7, rough: [0.42, 0.6, 0, 0] };
  }
  // 10. ribbed cladding: upright ribs, sheets with lapped joints and screws, run-off marks under every joint. 2 cells a repeat
  function cladding() {
    const [c, x] = canvas(), [h, y] = canvas(), rng = SF.ag.mulberry32(1010), N = 32, w = SIZE / N, Q = 4, q = SIZE / Q;
    for (let r = 0; r < Q; r++) for (let b = 0; b < 4; b++) { const v = 176 + rng() * 26; x.fillStyle = grey(Math.round(v)); x.fillRect(b * SIZE / 4, r * q, SIZE / 4, q); }
    y.fillStyle = grey(110); y.fillRect(0, 0, SIZE, SIZE);
    for (let k = 0; k < N; k++) {
      const g = x.createLinearGradient(k * w, 0, (k + 1) * w, 0); g.addColorStop(0, grey(0, 0.24)); g.addColorStop(0.22, grey(0, 0.02)); g.addColorStop(0.45, grey(255, 0.18)); g.addColorStop(0.62, grey(255, 0.05)); g.addColorStop(1, grey(0, 0.22)); x.fillStyle = g; x.fillRect(k * w, 0, w, SIZE);
      const f = y.createLinearGradient(k * w, 0, (k + 1) * w, 0); f.addColorStop(0, grey(90)); f.addColorStop(0.28, grey(200)); f.addColorStop(0.62, grey(200)); f.addColorStop(1, grey(90)); y.fillStyle = f; y.fillRect(k * w, 0, w, SIZE);
    }
    for (let r = 0; r < Q; r++) {
      x.fillStyle = grey(30, 0.8); x.fillRect(0, r * q, SIZE, 5); x.fillStyle = grey(255, 0.3); x.fillRect(0, r * q + 5, SIZE, 3); y.fillStyle = grey(40); y.fillRect(0, r * q, SIZE, 6); y.fillStyle = grey(235); y.fillRect(0, r * q + 6, SIZE, 12);
      for (let k = 0; k < N; k++) { x.fillStyle = grey(70, 0.8); x.fillRect(k * w + w * 0.4, r * q + 12, 5, 5); y.fillStyle = grey(250); y.fillRect(k * w + w * 0.4, r * q + 12, 5, 5); if (rng() < 0.42) { const l = 40 + rng() * 150, g = x.createLinearGradient(0, r * q + 14, 0, r * q + 14 + l); g.addColorStop(0, 'rgba(52,34,20,0.42)'); g.addColorStop(1, 'rgba(52,34,20,0)'); x.fillStyle = g; x.fillRect(k * w + w * 0.3, r * q + 14, 5 + rng() * 8, l); } }
    }
    for (const b of [0, 1, 2, 3]) { x.fillStyle = grey(30, 0.55); x.fillRect(b * SIZE / 4, 0, 4, SIZE); y.fillStyle = grey(50); y.fillRect(b * SIZE / 4, 0, 5, SIZE); }
    speckle(x, rng, 5000, 0.07, 0.07, 4, 16); blotches(x, rng, 18, 'rgba(40,34,28,0.16)', 140);
    return { c, h, strength: 1.4, rough: [0.50, 0.5, 0, 0] };
  }
  // 11. rough natural stone: broken faces at three sizes, fine cracks, lichen. For rocks, carved stone and trims. 2 cells a repeat
  function rough() {
    const [c, x] = canvas(), [h, y] = canvas(), rng = SF.ag.mulberry32(1111 * 3);
    x.fillStyle = grey(182); x.fillRect(0, 0, SIZE, SIZE); y.fillStyle = grey(140); y.fillRect(0, 0, SIZE, SIZE);
    for (const [n, r, a] of [[60, 150, 0.16], [260, 62, 0.20], [1100, 24, 0.24]]) for (let i = 0; i < n; i++) {
      const px = rng() * SIZE, py = rng() * SIZE, k = r * (0.5 + rng()), up = rng() < 0.5, m = 5 + Math.floor(rng() * 3), p0 = rng() * 6.28, pts = []; for (let j = 0; j < m; j++) { const t = p0 + j / m * 6.283, q = k * (0.6 + rng() * 0.5); pts.push([Math.cos(t) * q * 1.25, Math.sin(t) * q * 0.8]); }
      for (const ox of [-SIZE, 0, SIZE]) for (const oy of [-SIZE, 0, SIZE]) { if (px + ox < -r * 2 || px + ox > SIZE + r * 2 || py + oy < -r * 2 || py + oy > SIZE + r * 2) continue; for (const [z, g] of [[x, a * 0.55], [y, a]]) { z.fillStyle = grey(up ? 255 : 0, g); z.beginPath(); pts.forEach((q, j) => (j ? z.lineTo(px + ox + q[0], py + oy + q[1]) : z.moveTo(px + ox + q[0], py + oy + q[1]))); z.fill(); } }
    }
    for (let i = 0; i < 46; i++) { let px = rng() * SIZE, py = rng() * SIZE, t = rng() * 6.28; for (const z of [x, y]) { z.strokeStyle = grey(z === x ? 46 : 30, 0.55); z.lineWidth = 2.2; z.beginPath(); z.moveTo(px, py); } for (let j = 0; j < 9; j++) { t += (rng() - 0.5) * 1.2; px += Math.cos(t) * 24; py += Math.sin(t) * 24; x.lineTo(px, py); y.lineTo(px, py); } x.stroke(); y.stroke(); }
    speckle(x, rng, 14000, 0.10, 0.09, 5, 5); speckle(y, rng, 9000, 0.10, 0.10, 5, 5); streaks(x, rng, 120, 'rgba(28,24,20,0.24)', 9, 210); blotches(x, rng, 18, 'rgba(66,72,36,0.20)', 90); blotches(x, rng, 14, 'rgba(255,246,226,0.14)', 120);
    return { c, h, strength: 1.5, rough: [0.92, 0, 0, 0] };
  }

  // ---- packing. A body (sf_model_mats.js) or a drawn sheet gives colour, mask, height and roughness; the second step makes the normal from the height
  const VS = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const HEAD = 'precision highp float; precision highp int; varying vec2 vUv; uniform int uOut;\n';
  const TAIL = '\n if (uOut == 0) gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(m, 0.0, 1.0)); else gl_FragColor = vec4(h, clamp(r, 0.05, 1.0), 0.0, 1.0); }';
  const MAIN = '\nvoid main() { vec2 uv = vUv; vec3 col = vec3(0.73); float h = 0.5, r = 0.7, m = 0.0;\n';
  const SHEET = '\nuniform sampler2D tC, tH, tM; uniform vec4 uRough; uniform float uWear;\n' + MAIN + /* glsl */`
    col = texture(tC, uv).rgb; h = texture(tH, uv).r; r = uRough.x + uRough.y * (0.72 - col.r) + (h * 255.0 < uRough.z ? uRough.w : 0.0);
    m = uWear > 0.5 ? clamp(fbm(uv, 19, 5, 17) * 0.55 + fbm(uv, 72, 4, 41) * 0.50, 0.0, 1.0) : texture(tM, uv).r;` + TAIL;
  const NORMAL = HEAD + /* glsl */`
    uniform sampler2D tH; uniform float uE, uStr;
    void main() {
      vec4 c = texture(tH, vUv); float l = texture(tH, vUv - vec2(uE, 0.0)).r, r = texture(tH, vUv + vec2(uE, 0.0)).r, d = texture(tH, vUv - vec2(0.0, uE)).r, u = texture(tH, vUv + vec2(0.0, uE)).r;
      vec3 n = normalize(vec3((l - r) * uStr, (d - u) * uStr, 1.0)); gl_FragColor = vec4(n.xy * 0.5 + 0.5, c.g, clamp(c.r, 0.0, 1.0));
    }`;

  // In two steps: start() asks for the programs, draws() draws. The driver translates them on other threads meanwhile (the ground's pictures are made in between)
  function start(renderer, N) {
    const t0 = performance.now(), MM = SF.modelMats, LAYERS = MM.LAYERS, cam = new THREE.Camera();
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const quad = new THREE.Mesh(tri); quad.frustumCulled = false;
    const mk = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: Object.assign({ uOut: { value: 0 } }, u), depthTest: false, depthWrite: false });
    const arr = () => {
      const a = new THREE.WebGLArrayRenderTarget(N, N, LAYERS), t = a.texture; a.depthBuffer = false; t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = false; t.anisotropy = Math.min(N > 1024 ? 16 : 8, renderer.capabilities.getMaxAnisotropy()); return a;
    };
    const A = arr(), B = arr(), tmp = new THREE.WebGLRenderTarget(N, N, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const bodies = {}; for (const id in MM.BODY) bodies[id] = mk(HEAD + MM.NOISE + MAIN + MM.BODY[id].body + TAIL);
    const tex = [0, 1, 2].map(() => { const t = new THREE.Texture(); t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; return t; });
    const sheet = mk(HEAD + MM.NOISE + SHEET, { tC: { value: tex[0] }, tH: { value: tex[1] }, tM: { value: tex[2] }, uRough: { value: new THREE.Vector4() }, uWear: { value: 0 } }), normal = mk(NORMAL, { tH: { value: tmp.texture }, uE: { value: 1 / N }, uStr: { value: 1 } });
    SF.shaders.want([...Object.values(bodies), sheet, normal]);
    return { renderer, size: N, A, B, tmp, bodies, tex, sheet, normal, quad, tri, cam, ms: performance.now() - t0, done: false };
  }
  // draws them: a generator that lets go after every layer, so that a loading screen stays alive in between (step), or all at once (finish)
  function* draws(job) {
    const { renderer, size: N, A, B, tmp, bodies, tex, sheet, normal, quad, tri, cam } = job, MM = SF.modelMats, scene = new THREE.Scene(); scene.add(quad);
    const draw = (m, out, target, layer) => { quad.material = m; m.uniforms.uOut.value = out; renderer.setRenderTarget(target, layer || 0); renderer.render(scene, cam); };
    const pack = (id, m, str) => { const prev = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = false; draw(m, 0, A, id - 1); draw(m, 1, tmp); normal.uniforms.uStr.value = str; draw(normal, 0, B, id - 1); renderer.setRenderTarget(prev); renderer.autoClear = auto; };
    const drawn = Object.assign({ 1: facade, 2: glass, 3: plating, 4: hull, 5: concrete, 7: stone, 8: tiles, 9: decks, 10: cladding, 11: rough }, MM.SHEETS);
    for (const id in bodies) { yield [bodies[id], normal]; pack(+id, bodies[id], MM.BODY[id].strength * 4 * N / 1024); }
    for (const id in drawn) {
      yield [sheet, normal]; used = 0; scale = N / SIZE; const t = drawn[id]({ canvas }); sheet.uniforms.uWear.value = t.m ? 0 : 1; sheet.uniforms.uRough.value.fromArray(t.rough);
      [t.c, t.h, t.m || t.h].forEach((c, i) => { tex[i].image = c; tex[i].needsUpdate = true; }); pack(+id, sheet, t.strength * 2 * Math.min(1, N / SIZE));
    }
    const prev = renderer.getRenderTarget(); renderer.setRenderTarget(null); const gl = renderer.getContext();
    for (const a of [A, B]) { renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(a.texture).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); renderer.state.unbindTexture(); }
    renderer.setRenderTarget(prev);
    for (const m of [...Object.values(bodies), sheet, normal]) m.dispose(); tex.forEach((t) => t.dispose()); tmp.dispose(); tri.dispose(); for (const c of pool) c.width = c.height = 1; pool.length = 0;
  }
  // ms: so long at most; true when everything is drawn. A shader that is not translated yet is not waited for (without ms it is)
  function step(job, ms) {
    if (!job || job.done) return true; const t0 = performance.now(), G = job.draws || (job.draws = draws(job)), S = SF.shaders;
    for (;;) {
      if (ms !== undefined && job.next && !job.next.every(S.here)) break;
      const r = G.next(); if (r.done) { job.done = true; break; } job.next = r.value; if (ms !== undefined && performance.now() - t0 > ms) break;
    }
    job.ms += performance.now() - t0; SF.textures.buildMs = job.ms; return job.done;
  }

  const U = { uMTex: { value: null }, uMNrm: { value: null } }; let have = null;
  SF.textures = {
    SIZE, U, sizeOf: (Q) => (Q && Q.models > 1 ? SIZE * 2 : Q && Q.models < 1 ? SIZE / 2 : SIZE),      // U: the two uniforms every model material shares, so that a new size reaches all of them
    // returns { model, modelNorm }: texture arrays, one layer a material; empty until finish(), which the first model material calls
    create(renderer) {
      const Q = SF.gfx && SF.gfx.quality, old = have; have = start(renderer, this.sizeOf(Q)); U.uMTex.value = have.A.texture; U.uMNrm.value = have.B.texture; if (old) for (const a of [old.A, old.B]) a.dispose();
      return { model: have.A.texture, modelNorm: have.B.texture };
    },
    finish() { step(have); }, step: (ms) => step(have, ms),
    // after a change of quality (the object layer asks before every picture): the pictures in the other size, those of the ground too
    follow() { const Q = SF.gfx.quality; if (SF.matgen && SF.matgen.follow) SF.matgen.follow(); if (have && Q && this.sizeOf(Q) !== have.size) Object.assign(SF.gfx.tex, this.create(have.renderer)); },      // (drawn by finish() before the next picture: until then the browser translates the shaders beside the page)
    get size() { return have ? have.size : 0; },
  };
})(window.SF = window.SF || {});
