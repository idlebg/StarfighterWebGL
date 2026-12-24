// sf_labels.js — order among the names in the middle of the picture. invented; pure, no page needed (tests/labels_test.js).
// Every thing in the world has a symbol at its place, its distance always straight under the symbol, and perhaps a name. The most important is placed
// first, then the next one looks for room: over its symbol, beside it, one line higher; if there is none it tries its short name, and then it stays a symbol. No name
// ever lies on another name, on a distance, on the symbol of something more important or on an instrument. Steady: a name keeps its side while it can, what is
// shown has the right of the older, what was pushed out waits a moment before it comes back, and nothing hops: it fades out and in. While two names change places
// the lesser one goes at once: at no moment does one lie on the other.
//
//   const L = new SF.Labels();
//   L.place(items, n, { W, H, blocks, dt, width: (text, size) => units, max, same })      items[i]: { id, x, y, r, name, short, dist, p, size }
//   then every item has: na, nx, ny, text (the name's strength 0..1, its middle, what to write) and da (the strength of the distance; its middle is x, dy)
//
// ru, rs, rd: how far a big thing reaches up, to the sides, down, when that is not r: its name stands over it, its distance under it, never on it. rn: how far its name
//   stands off when it goes to a side, when that is not rs (a small sign over a large ship: the word belongs to the sign)
// same: how often one and the same word may stand in the picture (six times SATELLITE says nothing new: the rest are a symbol and a distance), and never twice close together
// id: anything that stays the same for the same thing · r: half the size of its symbol · p: importance, higher first (under 0: symbol and distance only) · blocks: [[x, y, w, h], ...]
(function (root) {
  'use strict';
  const SF = root.SF = root.SF || {}, GAP = 3, WAIT = 0.35, STAY = 0.5, ROOM = 6;      // ROOM: a new place needs this much more than one that is held, so nothing flickers at the limit
  const hit = (a, x, y, w, h) => x < a[0] + a[2] && x + w > a[0] && y < a[1] + a[3] && y + h > a[1];

  class Labels {
    constructor() { this.mem = new Map(); this.t = 0; this.taken = []; this.order = []; }
    clear() { this.mem.clear(); }
    free(x, y, w, h, o, own) {
      if (x < 12 || y < 6 || x + w > o.W - 12 || y + h > o.H - 6) return false; const B = o.blocks; if (B) for (let i = 0; i < B.length; i++) if (hit(B[i], x, y, w, h)) return false;
      const T = this.taken; for (let i = 0; i < T.length; i++) if (T[i][4] !== own && hit(T[i], x, y, w, h)) return false; return true;
    }
    // the same word close by already: two of them side by side say no more than one
    twin(s, x, y) { const L = this.says; for (let i = 0; i < L.length; i += 3) if (L[i] === s && Math.abs(L[i + 1] - x) < 90 && Math.abs(L[i + 2] - y) < 40) return true; return false; }
    take(x, y, w, h, own) { this.taken.push([x, y, w, h, own]); }
    // does something shown here lie on this box?
    covers(x, y, w, h) { const T = this.taken; for (let i = 0; i < T.length; i++) if (hit(T[i], x, y, w, h)) return true; return false; }
    place(items, n, o) {
      const dt = o.dt || 0, max = o.max == null ? 7 : o.max, S = this.order; this.t += dt; this.taken.length = 0; S.length = 0; let names = 0; const said = this.said || (this.said = new Map()), says = this.says || (this.says = []); said.clear(); says.length = 0;
      for (let i = 0; i < n; i++) { const q = items[i]; if (q.p < 0 && !q.dist) { q.na = q.da = 0; q.text = ''; q.shown = q.near = false; q.nw = 0; continue; } let m = this.mem.get(q.id);      // (only a sign: far away, nothing to say)
        if (!m) { m = { slot: 0, a: 0, d: 0, off: -9, seen: 0, text: '', on: false, x: 0, y: 0 }; this.mem.set(q.id, m); } m.seen = this.t; q.m = m; q._p = q.p + (m.on ? STAY : 0); S.push(q); }
      S.sort((a, b) => b._p - a._p || a.dist - b.dist || 0);
      for (const q of S) {
        const m = q.m, z = q.size || 12, h = z * 0.86, r = q.r || 5, ru = q.ru || r, rs = q.rs || r, rd = q.rd || r, rn = q.rn || rs; q.dy = q.y + rd + GAP + z * 0.40;
        // the distance: under the symbol or not at all
        const dw = q.dist ? o.width(q.dist, z) + 4 : 0, dOk = !!dw && this.free(q.x - dw / 2, q.dy - h / 2, dw, h, o, q.id); if (dOk) this.take(q.x - dw / 2, q.dy - h / 2, dw, h, q.id);
        // the name: its old side first, then over, right, left, a line higher
        let put = null, text = ''; if (q.p >= 0 && q.name && names < max && !((said.get(q.name) || 0) >= (o.same || 99)) && !(o.same && this.twin(q.name, q.x, q.y)) && !(m.off > this.t - WAIT && !m.on)) {
          for (const s of q.short && q.short !== q.name ? [q.name, q.short] : [q.name]) {
            const w = o.width(s, z) + 6; for (let c = -1; c < 4 && !put; c++) { const j = c < 0 ? m.slot : c; if (c === m.slot) continue; const X = j === 1 ? q.x + rn + GAP + w / 2 : j === 2 ? q.x - rn - GAP - w / 2 : q.x, Y = j === 1 || j === 2 ? q.y : q.y - ru - GAP - z * 0.40 - (j === 3 ? z * 1.15 : 0); const e = c < 0 && m.on ? 0 : ROOM; if (this.free(X - w / 2 - e, Y - h / 2 - e / 2, w + 2 * e, h + e, o, q.id)) put = [X, Y, j, w]; }
            if (put) { text = s; break; }
          }
        }
        // a change of side waits until the name has faded out at the old one
        if (put && m.on && (put[2] !== m.slot || text !== m.text) && m.a > 0.05) { q.leave = true; } else q.leave = false;
        if (put) { this.take(put[0] - put[3] / 2, put[1] - h / 2, put[3], h, q.id); names++; said.set(q.name, (said.get(q.name) || 0) + 1); says.push(q.name, q.x, q.y); if (!q.leave) { m.slot = put[2]; m.text = text; m.on = true; } } else { if (m.on) m.off = this.t; m.on = false; }
        // the symbol itself: a name of something less important keeps off it
        if (q.p >= 0) this.take(q.x - rs, q.y - ru, 2 * rs, ru + rd, q.id);
        const up = 1 - Math.exp(-dt / 0.09), down = 1 - Math.exp(-dt / 0.045); const w1 = put && !q.leave ? 1 : 0; m.a += (w1 - m.a) * (w1 ? up : down); if (!put || q.leave) { if (m.a < 0.04) m.a = 0; } m.d += ((dOk ? 1 : 0) - m.d) * (dOk ? up : down);
        if (put && !q.leave) { q.nx = put[0]; q.ny = put[1]; } else { const j = m.slot, w = m.text ? o.width(m.text, z) + 6 : 0; q.nx = j === 1 ? q.x + rn + GAP + w / 2 : j === 2 ? q.x - rn - GAP - w / 2 : q.x; q.ny = j === 1 || j === 2 ? q.y : q.y - ru - GAP - z * 0.40 - (j === 3 ? z * 1.15 : 0); }
        q.na = m.a; q.da = m.d < 0.04 ? 0 : m.d; q.text = m.text; q.shown = !!put && !q.leave; q.nw = put ? put[3] : 0; q.near = dOk;
      }
      // what is still fading where another one now stands: the lesser of the two is not drawn, and it comes in from nothing when its place is free
      const V = this.seen || (this.seen = []); let v = 0; for (const q of S) { if (!(q.na > 0.03) || !q.text) continue; const z = q.size || 12, h = z * 0.86, w = o.width(q.text, z) + 2, x = q.nx - w / 2, y = q.ny - h / 2; let on = false; for (let i = 0; i < v && !on; i++) on = hit(V[i], x, y, w, h); if (on) { q.na = q.m.a = 0; q.shown = false; continue; } const b = V[v] || (V[v] = [0, 0, 0, 0]); v++; b[0] = x; b[1] = y; b[2] = w; b[3] = h; }
      if (this.mem.size > 60) for (const [k, m] of this.mem) if (m.seen < this.t - 1.5) this.mem.delete(k);
      return items;
    }
  }
  SF.Labels = Labels;
})(typeof window !== 'undefined' ? window : globalThis);
