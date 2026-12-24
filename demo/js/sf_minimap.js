// sf_minimap.js — small always-on corner minimap (key K and the options switch it). invented UI: the original has no minimap (its map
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
      (doc.body || doc.documentElement).appendChild(this.el);
      this.ctx = this.el.getContext('2d');
      this.img = doc.createElement('canvas'); this.img.width = 256; this.img.height = 256;
      this.ictx = this.img.getContext('2d');
      this.data = this.ictx.createImageData(256, 256);
      this.visible = true; this.world = null; this.changed = false; this._px = 0; this.at = 0;      // at: counts every new picture of the map (this.img); who keeps a copy of it looks at that
      this.hidden = false;
    }
    setWorld(world) {
      // land colours, low ground -> peaks: the planet's own (SF.PLANET_GROUND[graphics].map, phase 1b), else Earth's
      const G = SF.PLANET_GROUND && SF.PLANET_GROUND[world.graphics];
      this.land = (G && G.map) || [[52, 96, 44], [172, 166, 154]];
      this.world = world; this.redraw(0, 0, 255, 255); this.fresh = true;
    }
    show(v) { this.visible = !!v; this.el.style.display = v ? '' : 'none'; return this.visible; }

    // colour of height cell (x, y) into data at row 255 - y (north up)
    _cell(x, y) {
      const w = this.world, H = w.height, i = (y << 8) | x, h = H[i];
      if (w.space) {                                   // space has no land: the dark, a line every 32 cells, rocks (high ones lighter) and guns
        const id = w.poly[((y >> 1) << 7) | (x >> 1)], D = this.data.data, o = (((255 - y) << 8) | x) * 4, line = !(x & 31) || !(y & 31), k = Math.min(1, Math.max(0, h - 17) / 64); let c = line ? [17, 30, 48] : [7, 12, 21];
        if (id >= 9 && id <= 24) { const g = SF.space && SF.space.row ? SF.space.row.rock.b : [0.3, 0.3, 0.3], m = Math.max(...g); c = g.map((v) => (70 + 95 * k) * (0.35 + 0.65 * v / m)); } else if (id && id < 64) c = id === 60 ? [120, 122, 128] : [235, 64, 52];
        D[o] = c[0]; D[o + 1] = c[1]; D[o + 2] = c[2]; D[o + 3] = 255; return;
      }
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
    // air: the fighters, missiles and parachutes (sf_main.js airContacts), or none
    // jam: the scanner is bust (a mission's jammer stands): noise instead of contacts
    frame(ship, hidden, air, jam) {
      if (!this.world) return;
      // the radars of the display have this picture under them too: a new land at once, burning cells four times a second
      const now = root.performance ? root.performance.now() : 0, on = root.document.body.classList; if (this.changed && (this.fresh || !on.contains('sf-visor') || now - this._put > 240)) { this.ictx.putImageData(this.data, 0, 0); this.changed = this.fresh = false; this._put = now; this.at++; }
      if (!this.visible || on.contains('sf-cockpit') || on.contains('sf-visor')) return;         // (inside, and with the new display, this small map itself is not shown: css/sf_ui.css, sf_visor.css)
      if (hidden !== this.hidden) { this.hidden = hidden; this.el.style.opacity = hidden ? '0' : ''; }
      if (hidden) return;
      const cv = this.el, dpr = Math.min(2, root.devicePixelRatio || 1);
      const css = cv.clientWidth || 176, px = Math.round(css * dpr);
      if (cv.width !== px) { cv.width = px; cv.height = px; }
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
      const space = this.world.space, own = space && SF.app && SF.app.ship ? SF.app.ship.z : 0, edge = space && SF.space && SF.space.edge;
      if (edge) {                                      // the line behind which one comes back on the other side
        ctx.strokeStyle = 'rgba(130,220,255,0.75)'; ctx.lineWidth = dpr; ctx.setLineDash([4 * dpr, 3 * dpr]); ctx.beginPath(); const X = px / 2 + SF.wrapDelta(edge.x - sx) * k, Y = px / 2 - SF.wrapDelta(edge.y - ship.y) * k;
        ctx.moveTo(X, 0); ctx.lineTo(X, px); ctx.moveTo(0, Y); ctx.lineTo(px, Y); ctx.stroke(); ctx.setLineDash([]);
      }
      // the scanner's contacts: enemy fighters red, friends green, arrows along their flight; past the edge of the picture a
      // dot on its rim (invented look; the original has them on the tactical map)
      if (jam) {                                       // invented look: static over the picture, and why
        for (let i = 0; i < 90; i++) { ctx.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '255,255,255' : '10,20,30') + ',' + (0.08 + Math.random() * 0.22).toFixed(2) + ')'; ctx.fillRect(Math.random() * px, Math.random() * px, (4 + Math.random() * 46) * dpr, (1 + Math.random() * 1.5) * dpr); }
        ctx.font = 'bold ' + Math.round(11 * dpr) + 'px Consolas, monospace'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(6,12,20,0.8)'; ctx.fillRect(px / 2 - 44 * dpr, px * 0.74 - 8 * dpr, 88 * dpr, 16 * dpr); ctx.fillStyle = '#ff8a6a'; ctx.fillText('NO SIGNAL', px / 2, px * 0.74 + 4 * dpr);
      }
      if (air) for (const q of air) {
        let X = SF.wrapDelta(q.x - sx) * k, Y = -SF.wrapDelta(q.y - ship.y) * k; const R = px / 2 - 5 * dpr, l = Math.hypot(X, Y), col = q.kind === 'chute' ? '#ffffff' : q.kind === 'missile' ? (q.friend ? '#9fe8ff' : '#ffb060') : q.friend ? '#58ff9e' : '#ff4a3a';
        if (l > R) { if (q.kind !== 'fighter' && !q.must) continue; X *= R / l; Y *= R / l; }
        X += px / 2; Y += px / 2; ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = dpr; ctx.beginPath();
        if (l > R || q.kind === 'chute' || q.kind === 'missile') ctx.arc(X, Y, (l > R ? 2.4 : 1.7) * dpr, 0, 6.2832);
        else if (q.kind === 'sat') { const r = 4 * dpr; ctx.moveTo(X, Y - r); ctx.lineTo(X + r, Y); ctx.lineTo(X, Y + r); ctx.lineTo(X - r, Y); ctx.closePath(); }
        else if (q.kind === 'car') ctx.rect(X - 2.6 * dpr, Y - 2.6 * dpr, 5.2 * dpr, 5.2 * dpr);
        else { const b = q.h / (1 << 20) * Math.PI * 2, ex = -Math.sin(b), ey = Math.cos(b), r = (q.kind === 'big' ? 8 : 5) * dpr; ctx.moveTo(X + ex * r, Y + ey * r); ctx.lineTo(X - ex * r * 0.7 - ey * r * 0.65, Y - ey * r * 0.7 + ex * r * 0.65); ctx.lineTo(X - ex * r * 0.7 + ey * r * 0.65, Y - ey * r * 0.7 - ex * r * 0.65); ctx.closePath(); }
        ctx.stroke(); ctx.fill();
        // in space things are also above and below: a small roof over the sign, or a small keel under it (from 3 cells on; a long way: two)
        const dz = space ? q.z - own : 0; if (Math.abs(dz) >= 3 && q.kind !== 'missile') { const s = dz > 0 ? -1 : 1; ctx.strokeStyle = col; ctx.lineWidth = 1.4 * dpr; ctx.beginPath(); for (let j = 0; j < (Math.abs(dz) >= 20 ? 2 : 1); j++) { const y0 = Y + s * (7 + j * 3) * dpr; ctx.moveTo(X - 3.4 * dpr, y0); ctx.lineTo(X, y0 + s * 3 * dpr); ctx.lineTo(X + 3.4 * dpr, y0); } ctx.stroke(); }
        if (q.must && l <= R) { ctx.strokeStyle = '#ff8a6a'; ctx.beginPath(); ctx.arc(X, Y, 7 * dpr, 0, 6.2832); ctx.stroke(); }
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
