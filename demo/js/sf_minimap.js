// sf_minimap.js — small always-on corner minimap (K toggles). invented UI: the original has no minimap (its map
// is the full-screen 3D map screen, SF_Map.c). North up, centred on the ship, wraps with the world.
// The 256x256 colour image is redrawn only where the terrain changed (World dirty rects) and where the burn map is
// still hot, so live digging shows up at once.
(function (root) {
  'use strict';
  const SF = root.SF;
  const SPAN = 128;          // invented: cells shown across

  class Minimap {
    constructor() {
      const doc = document;
      this.el = doc.createElement('canvas');
      this.el.id = 'ui-minimap';
      this.el.title = 'minimap (K)';
      (doc.body || doc.documentElement).appendChild(this.el);
      this.ctx = this.el.getContext('2d');
      this.img = doc.createElement('canvas'); this.img.width = 256; this.img.height = 256;
      this.ictx = this.img.getContext('2d');
      this.data = this.ictx.createImageData(256, 256);
      this.visible = true; this.world = null; this.changed = false; this._px = 0;
      this.hidden = false;
    }
    setWorld(world) {
      // land colours, low ground -> peaks: the planet's own (SF.PLANET_GROUND[graphics].map, phase 1b), else Earth's
      const G = SF.PLANET_GROUND && SF.PLANET_GROUND[world.graphics];
      this.land = (G && G.map) || [[52, 96, 44], [172, 166, 154]];
      this.world = world; this.redraw(0, 0, 255, 255);
    }
    toggle() { this.visible = !this.visible; this.el.style.display = this.visible ? '' : 'none'; return this.visible; }

    // colour of height cell (x, y) into data at row 255 - y (north up)
    _cell(x, y) {
      const w = this.world, H = w.height, i = (y << 8) | x, h = H[i];
      let r, g, b;
      const cls = SF.tileClass(w.sprite[i]);
      if (h < 17) { const t = h / 17; r = 14 + 20 * t; g = 38 + 40 * t; b = 70 + 60 * t; }
      else if (h === 17 && cls === SF.TILE_SEA) { r = 30; g = 74; b = 128; }
      else if (h === 17 && SF.cellKind && SF.cellKind(h, w.sprite[i]) === SF.CELLKIND.COAST) { r = 150; g = 132; b = 92; }   // beach, as drawn in 3D
      else if (h === 17 && cls === SF.TILE_PAD) { r = 112; g = 116; b = 118; }
      else {
        const t = Math.min(1, (h - 17) / 150);
        const L = this.land || [[52, 96, 44], [172, 166, 154]];
        r = L[0][0] + (L[1][0] - L[0][0]) * t; g = L[0][1] + (L[1][1] - L[0][1]) * t; b = L[0][2] + (L[1][2] - L[0][2]) * t;
        // relief: light from the north-west
        const sl = (H[(y << 8) | ((x - 1) & 255)] - H[(((y + 1) & 255) << 8) | x]) * 2.2;
        r += sl; g += sl; b += sl;
        if (cls === SF.TILE_ROCK) { r += 10; g -= 4; b -= 8; }
      }
      // carved ground: darker the deeper it went below the original height (crater / trench)
      const dug = w.orig[i] - h;
      if (dug > 0) { const k = Math.max(0.35, 1 - dug / 60); r = r * k + 40 * (1 - k); g = g * k + 26 * (1 - k); b = b * k + 18 * (1 - k); }
      const B = SF.burn;
      if (B) {
        const sc = B.scorch[i], ht = B.heat[i];
        if (sc > 0) { const k = 1 - 0.6 * sc; r *= k; g *= k; b *= k; }
        if (ht > 0) { r += 255 * ht; g += 110 * ht; b += 20 * ht; }
      }
      // objects: P_MAP cell (ox, oy) covers height cells 2ox..2ox+1, 2oy..2oy+1
      const pid = w.poly[((y >> 1) << 7) | (x >> 1)];
      if (pid && pid < 64) { if (pid === 60) { r = r * 0.5 + 120; g = g * 0.5 + 120; b = b * 0.5 + 125; } else { r = 235; g = 64; b = 52; } }
      const o = (((255 - y) << 8) | x) * 4, D = this.data.data;
      D[o] = r < 0 ? 0 : r > 255 ? 255 : r; D[o + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      D[o + 2] = b < 0 ? 0 : b > 255 ? 255 : b; D[o + 3] = 255;
    }
    // inclusive rect, may wrap (x0 < 0 or x1 > 255); one extra cell for the relief shading
    redraw(x0, y0, x1, y1) {
      if (!this.world) return;
      for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) this._cell(x & 255, y & 255);
      this.changed = true;
    }
    // per tick: hot burn cells keep changing colour
    tick() {
      if (!this.world || !SF.burn || !this.visible) return;
      if ((++this._px & 1) !== 0) return;
      for (const c of SF.burn.active) this._cell(c & 255, c >> 8);
      if (SF.burn.active.size) this.changed = true;
    }
    // per render frame
    frame(ship, hidden) {
      if (!this.visible || !this.world) return;
      if (hidden !== this.hidden) { this.hidden = hidden; this.el.style.opacity = hidden ? '0' : ''; }
      if (hidden) return;
      const cv = this.el, dpr = Math.min(2, root.devicePixelRatio || 1);
      const css = cv.clientWidth || 176, px = Math.round(css * dpr);
      if (cv.width !== px) { cv.width = px; cv.height = px; }
      if (this.changed) { this.ictx.putImageData(this.data, 0, 0); this.changed = false; }
      const ctx = this.ctx, k = px / SPAN;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = false;
      // image column = x, row = 255 - y; ship at the centre
      const sx = SF.wrap(ship.x), sy = 255 - SF.wrap(ship.y);
      const ox = px / 2 - sx * k, oy = px / 2 - sy * k;
      for (let ty = -1; ty <= 1; ty++) for (let tx = -1; tx <= 1; tx++) {
        const X = ox + tx * 256 * k, Y = oy + ty * 256 * k;
        if (X > px || Y > px || X + 256 * k < 0 || Y + 256 * k < 0) continue;
        ctx.drawImage(this.img, X, Y, 256 * k, 256 * k);
      }
      // ship arrow: heading 0 flies to -y = down on a north-up map
      const a = (ship.x_rot || 0) / (1 << 20) * Math.PI * 2, c = px / 2;
      const dx = -Math.sin(a), dy = Math.cos(a), s = 7 * dpr;
      ctx.fillStyle = '#ffe14a'; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = dpr;
      ctx.beginPath();
      ctx.moveTo(c + dx * s, c + dy * s);
      ctx.lineTo(c - dx * s * 0.6 - dy * s * 0.55, c - dy * s * 0.6 + dx * s * 0.55);
      ctx.lineTo(c - dx * s * 0.6 + dy * s * 0.55, c - dy * s * 0.6 - dx * s * 0.55);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    dispose() { if (this.el.parentNode) this.el.parentNode.removeChild(this.el); }
  }
  SF.Minimap = Minimap;
})(window);
