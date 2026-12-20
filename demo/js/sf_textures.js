// sf_textures.js — model textures drawn on canvas at boot, packed into two texture arrays (no image files):
//   model      RGB = tint around a neutral 0.73 sRGB (the shader multiplies by 2, so vertex colour = base colour),
//              A = lamp mask of windows
//   modelNorm  RG = tangent normal, B = roughness
// Layers (aMat texture id - 1): 1 facade with windows, 2 glass panes, 3 armour plating, 4 ship hull, 5 bare concrete.
// Recipes (window grid, geodesic glass, plating with seams and rivets, hull panels) start from
// antigravity/src/textures.js; redrawn for the polish run (neutral tint, lamp mask, wear). Terrain layers are made on
// the GPU now (sf_matgen.js). invented look.
(function (SF) {
  'use strict';
  const SIZE = 1024;

  function canvas() { const c = document.createElement('canvas'); c.width = c.height = SIZE; const x = c.getContext('2d', { willReadFrequently: true }); return [c, x]; }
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
    const [c, x] = canvas(), [h, y] = canvas(), rng = SF.ag.mulberry32(1111), cw = SIZE / 8, ch = SIZE / 16, lamps = [];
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
      lamps.push([px, py, w * 0.5 - 2, q], [px + w * 0.5 + 2, py, w * 0.5 - 2, q]);
    }
    return { c, h, lamps, strength: 1.5, rough: (v) => 0.80 - (v < 60 ? 0.62 : 0) };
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
    return { c, h, lamps: [], strength: 1.2, rough: (v) => (v > 150 ? 0.42 : 0.07) };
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
    return { c, h, lamps: [], strength: 1.5, rough: (v, a) => 0.50 + (0.72 - a) * 0.5 };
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
    return { c, h, lamps: [], strength: 1.3, rough: (v, a) => 0.36 + (0.72 - a) * 0.75 };
  }
  // 5. bare concrete: board marks, pour joints, tie holes, stains
  function concrete() {
    const [c, x] = canvas(), [h, y] = canvas(), rng = SF.ag.mulberry32(5151);
    x.fillStyle = grey(188); x.fillRect(0, 0, SIZE, SIZE); y.fillStyle = grey(185); y.fillRect(0, 0, SIZE, SIZE);
    for (let r = 0; r < 32; r++) { const v = 172 + rng() * 32; x.fillStyle = grey(Math.round(v)); x.fillRect(0, r * 32, SIZE, 32); y.fillStyle = grey(Math.round(176 + rng() * 18)); y.fillRect(0, r * 32, SIZE, 32); x.fillStyle = grey(30, 0.16); x.fillRect(0, r * 32, SIZE, 2); }
    for (let k = 0; k < 4; k++) { x.fillStyle = grey(30, 0.6); x.fillRect(0, k * 256, SIZE, 4); x.fillRect(k * 256, 0, 4, SIZE); y.fillStyle = grey(80); y.fillRect(0, k * 256, SIZE, 6); y.fillRect(k * 256, 0, 6, SIZE); }
    for (let a = 64; a < SIZE; a += 128) for (let b = 64; b < SIZE; b += 128) { x.fillStyle = grey(60, 0.8); y.fillStyle = grey(60); for (const z of [x, y]) { z.beginPath(); z.arc(a, b, 5, 0, 7); z.fill(); } }
    speckle(x, rng, 9000, 0.08, 0.06, 5, 5); streaks(x, rng, 320, 'rgba(24,20,16,0.30)', 8, 230); blotches(x, rng, 40, 'rgba(50,38,28,0.15)', 150); blotches(x, rng, 12, 'rgba(255,255,255,0.10)', 110);
    return { c, h, lamps: [], strength: 1.1, rough: () => 0.88 };
  }

  SF.textures = {
    SIZE,
    // returns { model, modelNorm }: THREE.DataArrayTexture of 5 layers each
    create(renderer) {
      const t0 = performance.now(), gens = [facade, glass, plating, hull, concrete], n = SIZE * SIZE, M = SIZE - 1;
      const alb = new Uint8Array(n * 4 * gens.length), nrm = new Uint8Array(n * 4 * gens.length);
      gens.forEach((g, k) => {
        const t = g(), A = t.c.getContext('2d').getImageData(0, 0, SIZE, SIZE).data, H = t.h.getContext('2d').getImageData(0, 0, SIZE, SIZE).data, o = k * n * 4;
        alb.set(A, o); for (let i = 3; i < n * 4; i += 4) alb[o + i] = 0;
        for (const [x, y, w, q] of t.lamps) for (let j = y | 0; j < y + q; j++) for (let i = x | 0; i < x + w; i++) alb[o + (((j & M) * SIZE + (i & M)) << 2) + 3] = 255;
        const s = t.strength / 255 * 2;
        for (let y = 0; y < SIZE; y++) {
          const r0 = y * SIZE, ru = ((y - 1) & M) * SIZE, rd = ((y + 1) & M) * SIZE;
          for (let x = 0; x < SIZE; x++) {
            const i = (r0 + x) * 4, dx = (H[(r0 + ((x - 1) & M)) * 4] - H[(r0 + ((x + 1) & M)) * 4]) * s, dy = (H[(ru + x) * 4] - H[(rd + x) * 4]) * s;
            const il = 1 / Math.sqrt(dx * dx + dy * dy + 1), r = t.rough(H[i], A[i] / 255);
            nrm[o + i] = (dx * il * 0.5 + 0.5) * 255; nrm[o + i + 1] = (dy * il * 0.5 + 0.5) * 255; nrm[o + i + 2] = Math.max(0.05, Math.min(1, r)) * 255; nrm[o + i + 3] = 255;
          }
        }
      });
      const mk = (d) => {
        const t = new THREE.DataArrayTexture(d, SIZE, SIZE, gens.length);
        t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
        return t;
      };
      const out = { model: mk(alb), modelNorm: mk(nrm) };
      SF.textures.buildMs = performance.now() - t0;
      return out;
    },
  };
})(window.SF = window.SF || {});
