// sf_letters.js — letters of our own: a technical line alphabet, every glyph a few strokes on a grid (capitals 10 high, small letters 7).
// invented. The same strokes are used twice: the display draws them as lines of light (sf_pen.js), sharp at every size, and the page gets
// a real font built from them in memory (ttf below), so the canvases and the page's own texts look the same on every computer. The
// figures are all equally wide: a number that changes never moves its neighbours. Pure: no page needed (tests/letters_test.js).
//
//   SF.letters.run(text, size, o)     the strokes of a line of text, in pixels: { w: width, s: Float32Array of x0 y0 x1 y1 ends ... }
//   SF.letters.width(text, size, track)    SF.letters.ttf(stroke) a TrueType font (ArrayBuffer)    SF.letters.load(document)
//
// A glyph: 'x,y x,y* x,y*1.8 z|...': points from the baseline's left end, up is +; * rounds that corner (radius 2.5 or the number),
// z closes the line, | starts the next one; a single point is a dot. The first number is the width (the figures have one of their own).
(function (root) {
  'use strict';
  const SF = root.SF = root.SF || {};
  const EM = 15.6, GAP = 2.7, FIG = 6, R = 2.5, NAME = 'idleStar';      // units: the size of a letter is EM of them, the gap between two, a figure's width
  const G = {
    ' ': [2.6, ''],
    A: [6.6, '0,0 3.3,10 6.6,0|1.12,3.4 5.48,3.4'], B: [6, '0,5.3 6,5.3*2.4 6,0*2.4 0,0 0,10 5.6,10*2.2 5.6,5.3*2.2 3,5.3'], C: [5.8, '5.8,7.2 5.8,10* 0,10* 0,0* 5.8,0* 5.8,2.8'],
    D: [6, '0,0 0,10 6,10*3 6,0*3 z'], E: [5.2, '5.2,0 0,0 0,10 5.2,10|0,5.1 4.5,5.1'], F: [5, '0,0 0,10 5,10|0,5 4.3,5'], G: [6, '6,7.4 6,10* 0,10* 0,0* 6,0* 6,4.9 3.4,4.9'],
    H: [6, '0,0 0,10|6,0 6,10|0,5.1 6,5.1'], I: [0, '0,0 0,10'], J: [4.8, '4.8,10 4.8,0* 0,0* 0,2.8'], K: [5.7, '0,0 0,10|5.6,10 0,4.1|1.9,6.1 5.7,0'], L: [4.9, '0,10 0,0 4.9,0'],
    M: [7.4, '0,0 0,10 3.7,3.8 7.4,10 7.4,0'], N: [6, '0,0 0,10 6,0 6,10'], O: [6.2, '0,0* 0,10* 6.2,10* 6.2,0* z'], P: [5.8, '0,0 0,10 5.8,10*2.5 5.8,4.6*2.5 0,4.6'],
    Q: [6.2, '0,0* 0,10* 6.2,10* 6.2,0* z|3.9,2.9 6.7,-0.9'], R: [6, '0,0 0,10 5.9,10*2.4 5.9,4.9*2.4 0,4.9|3.1,4.9 6,0'], S: [5.8, '5.6,7.5 5.6,10*2.4 0,10*2.4 0,5.2*2.4 5.8,5.2*2.4 5.8,0*2.4 0,0*2.4 0,2.5'],
    T: [6, '0,10 6,10|3,10 3,0'], U: [6, '0,10 0,0* 6,0* 6,10'], V: [6.2, '0,10 3.1,0 6.2,10'], W: [9, '0,10 2.1,0 4.5,7.8 6.9,0 9,10'], X: [6, '0,0 6,10|0,10 6,0'], Y: [6.2, '0,10 3.1,4.7 6.2,10|3.1,4.7 3.1,0'], Z: [5.8, '0,10 5.8,10 0,0 5.8,0'],
    0: [FIG, '0,0* 0,10* 6,10* 6,0* z'], 1: [FIG, '1.2,7.9 3.6,10 3.6,0'], 2: [FIG, '0,7.4 0,10* 6,10* 6,5.7*2 0,0 6,0'], 3: [FIG, '0,7.6 0,10*2.4 5.8,10*2.4 5.8,5.3*2.3 2,5.3|3,5.3 6,5.3*2.4 6,0* 0,0* 0,2.5'], 4: [FIG, '4.5,0 4.5,10 0,2.9 6,2.9'],
    5: [FIG, '5.6,10 0.3,10 0.3,5.8 6,5.8* 6,0* 0,0* 0,2.4'], 6: [FIG, '5.8,7.6 5.8,10* 0,10* 0,0* 6,0* 6,5.8* 0,5.8'], 7: [FIG, '0,10 6,10 2.3,0'], 8: [FIG, '0.3,5.3*2.3 0.3,10*2.3 5.7,10*2.3 5.7,5.3*2.3 z|0,5.3*2.4 6,5.3*2.4 6,0*2.4 0,0*2.4 z'], 9: [FIG, '6,4.2 0,4.2* 0,10* 6,10* 6,0* 0.2,0* 0.2,2.4'],
    a: [4.8, '0.3,7 4.8,7*2 4.8,0 0,0*1.9 0,4*1.9 4.8,4'], b: [4.9, '0,10 0,0 4.9,0*2.2 4.9,7*2.2 0,7'], c: [4.5, '4.5,7 0,7*2.2 0,0*2.2 4.5,0'], d: [4.9, '4.9,10 4.9,0 0,0*2.2 0,7*2.2 4.9,7'], e: [4.9, '4.5,0 0,0*2.2 0,7*2.2 4.9,7*2.2 4.9,3.6 0,3.6'],
    f: [3.4, '1,0 1,10*1.8 3.4,10|0,6.9 3.2,6.9'], g: [4.9, '4.9,0 0,0*2.2 0,7*2.2 4.9,7 4.9,-2.8*2 0.4,-2.8'], h: [4.9, '0,0 0,10|0,7 4.9,7*2.2 4.9,0'], i: [0, '0,0 0,7|0,10 0,10'], j: [1.4, '1.4,7 1.4,-2.8*1.4 0,-2.8|1.4,10 1.4,10'], k: [4.7, '0,0 0,10|4.6,7 0,2.7|1.6,4.2 4.7,0'], l: [1.6, '0,10 0,0*1.6 1.6,0'],
    m: [8, '0,0 0,7 4,7*1.9 4,0|3,7 8,7*1.9 8,0'], n: [4.9, '0,0 0,7 4.9,7*2.2 4.9,0'], o: [4.9, '0,0*2.2 0,7*2.2 4.9,7*2.2 4.9,0*2.2 z'], p: [4.9, '0,-2.8 0,7 4.9,7*2.2 4.9,0*2.2 0,0'], q: [4.9, '4.9,-2.8 4.9,7 0,7*2.2 0,0*2.2 4.9,0'], r: [3.2, '0,0 0,7 3.2,7'], s: [4.5, '4.3,7 0,7*1.7 0,3.6*1.7 4.5,3.6*1.7 4.5,0*1.7 0,0'],
    t: [3.4, '1,9.3 1,0*1.7 3.4,0|0,7 3.2,7'], u: [4.9, '0,7 0,0*2.2 4.9,0 4.9,7'], v: [5, '0,7 2.5,0 5,7'], w: [7.6, '0,7 1.8,0 3.8,5.4 5.8,0 7.6,7'], x: [4.8, '0,0 4.8,7|0,7 4.8,0'], y: [5, '0,7 2.5,0|5,7 1.5,-2.8'], z: [4.5, '0,7 4.5,7 0,0 4.5,0'],
    '.': [0, '0,0 0,0'], ',': [0.6, '0.6,0.1 0,-1.7'], ':': [0, '0,1 0,1|0,6 0,6'], ';': [0.6, '0.6,6 0.6,6|0.6,1 0,-1.2'], '!': [0, '0,10 0,3.2|0,0 0,0'], '?': [5.2, '0,7.6 0,10*2.4 5.2,10*2.4 5.2,5.6*2 2.6,5.6*1.4 2.6,3|2.6,0 2.6,0'],
    '-': [3.6, '0,4.9 3.6,4.9'], '+': [5, '0,4.9 5,4.9|2.5,2.4 2.5,7.4'], '/': [3.6, '0,-0.8 3.6,10.8'], '\\': [3.6, '0,10.8 3.6,-0.8'], '|': [0, '0,-1.6 0,11.6'], '%': [7.4, '0.9,0 6.5,10|0,6.8*1.2 0,10*1.2 2.4,10*1.2 2.4,6.8*1.2 z|5,0*1.2 5,3.2*1.2 7.4,3.2*1.2 7.4,0*1.2 z'],
    '(': [1.9, '1.9,11.6 0,9*2 0,1*2 1.9,-1.6'], ')': [1.9, '0,11.6 1.9,9*2 1.9,1*2 0,-1.6'], '[': [1.8, '1.8,11.4 0,11.4 0,-1.4 1.8,-1.4'], ']': [1.8, '0,11.4 1.8,11.4 1.8,-1.4 0,-1.4'], '<': [4.2, '4.2,8.6 0,4.9 4.2,1.2'], '>': [4.2, '0,8.6 4.2,4.9 0,1.2'], '=': [4.6, '0,3.4 4.6,3.4|0,6.4 4.6,6.4'],
    "'": [0, '0,10.4 0,8'], '"': [1.9, '0,10.4 0,8|1.9,10.4 1.9,8'], '&': [6.8, '6.8,0 1,7.4*1 1,10*1.5 4.2,10*1.5 4.2,7*1.4 0,4*1.8 0,0*2 5,0*2.2 6.6,4.2'], '#': [6.4, '1.4,0 2.4,10|4,0 5,10|0,3.2 6,3.2|0.4,6.8 6.4,6.8'], '*': [4.2, '2.1,10 2.1,5.4|0,8.8 4.2,6.6|4.2,8.8 0,6.6'], '_': [6, '0,-1.4 6,-1.4'], '@': [8, '6,3 6,7*1.6 2.4,7*1.6 2.4,3*1.6 8,3 8,10*2.6 0,10*2.6 0,-0.4*2.6 6.4,-0.4'],
    '\u00b0': [2.7, '0,7.3*1.3 0,10*1.3 2.7,10*1.3 2.7,7.3*1.3 z'], '\u00b7': [1.2, '0.6,4 0.6,5.8'], '\u00d7': [4.6, '0,2.6 4.6,7.2|0,7.2 4.6,2.6'], '\u2013': [5, '0,4.9 5,4.9'], '\u2014': [7.6, '0,4.9 7.6,4.9'], '\u2026': [5.4, '0,0 0,0|2.7,0 2.7,0|5.4,0 5.4,0'],
    '\u221e': [8.8, '4.4,4.9 2.9,2.8*1.4 0,2.8*2 0,7*2 2.9,7*1.4 5.9,2.8*1.4 8.8,2.8*2 8.8,7*2 5.9,7*1.4 z'], '\u2190': [6, '6,4.9 0,4.9|2.6,7.5 0,4.9 2.6,2.3'], '\u2192': [6, '0,4.9 6,4.9|3.4,7.5 6,4.9 3.4,2.3'], '\u2191': [5.2, '2.6,0.4 2.6,9.6|0,7 2.6,9.6 5.2,7'], '\u2193': [5.2, '2.6,9.6 2.6,0.4|0,3 2.6,0.4 5.2,3'],
    '\u2713': [6, '0,4.4 2.2,1.4 6,8.6'],
    // symbols of the ship, on the same grid: the eight weapons (laser, atg, ata, bomb, beam, multi, mine, ecm), ship, pod, shield, cruiser, radio
    '\ue000': [5, '0,0.6 0,6|5,4 5,9.4'], '\ue001': [6, '3,10 3,2.8|0.7,5.2 3,2.8 5.3,5.2|0,0.4 6,0.4'], '\ue002': [6, '3,0.6 3,9.6|0.5,6.9 3,9.6 5.5,6.9|0.9,0.4 3,2.4 5.1,0.4'],
    '\ue003': [6, '0.4,0.4*2.6 0.4,5.8*2.6 5.6,5.8*2.6 5.6,0.4*2.6 z|3,5.8 3,8|1,9.8 3,8 5,9.8'], '\ue004': [8.4, '0,5 8.4,9.4|0,5 8.4,0.6|2.6,5 8.4,5'], '\ue005': [7, '3.5,0.4 3.5,9.6|3.5,0.4 0,8|3.5,0.4 7,8'],
    '\ue006': [8, '4,1.8 7.2,5 4,8.2 0.8,5 z|4,8.2 4,10|4,0 4,1.8|-0.6,5 0.8,5|7.2,5 8.6,5'], '\ue007': [7.4, '0,3.4*1.6 1.8,5*1.6 0,6.6|2.4,1.8*3 4.8,5*3 2.4,8.2|4.8,0.2*4.4 7.8,5*4.4 4.8,9.8'],
    '\ue008': [8, '4,10 5.1,4.2 8,0.4 4,2 0,0.4 2.9,4.2 z'], '\ue009': [3.4, '0,0.6*1.6 0,8.6*1.6 3.4,8.6*1.6 3.4,0.6*1.6 z|0,4.6 3.4,4.6'], '\ue00b': [8, '4,10 5.4,7.2 5.4,1.6 4.6,0.2 3.4,0.2 2.6,1.6 2.6,7.2 z|0,7 0,1.8|8,7 8,1.8|0,4.4 2.6,4.4|5.4,4.4 8,4.4'], '\ue00c': [6.4, '0,5 0,5|1.8,2.8*2 3.2,5*2 1.8,7.2|4,0.8*3 6.4,5*3 4,9.2'],
    '\ue00a': [7, '3.5,10 7,8.6*0.6 7,4.4*2.6 3.5,0.2 0,4.4*2.6 0,8.6*0.6 z'],
  };
  const ALIAS = { '\u2019': "'", '\u2018': "'", '\u201c': '"', '\u201d': '"', '\u2212': '-', '\u2022': '\u00b7', '\u00a0': ' ', '\u2265': '>', '\u2264': '<' };

  // ---- the strokes: every line as points with its corners rounded (n steps a quarter). -> [[x, y, x, y, ...], closed]
  function lines(src, n) {
    const out = [];
    for (const part of src.split('|')) {
      if (!part) continue; const t = part.trim().split(/\s+/), closed = t[t.length - 1] === 'z'; if (closed) t.pop();
      const P = t.map((s) => { const m = /^(-?[\d.]+),(-?[\d.]+)(\*([\d.]+)?)?$/.exec(s); if (!m) throw new Error('letters: ' + s); return [+m[1], +m[2], m[3] ? (m[4] ? +m[4] : R) : 0]; }), L = [], N = P.length;
      for (let i = 0; i < N; i++) {
        const p = P[i], a = P[(i + N - 1) % N], b = P[(i + 1) % N]; if (!p[2] || (!closed && (i === 0 || i === N - 1))) { L.push(p[0], p[1]); continue; }
        const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), ux = (a[0] - p[0]) / la, uy = (a[1] - p[1]) / la, vx = (b[0] - p[0]) / lb, vy = (b[1] - p[1]) / lb;
        const r = Math.min(p[2], a[2] ? la / 2 : la, b[2] ? lb / 2 : lb), x0 = p[0] + ux * r, y0 = p[1] + uy * r, x1 = p[0] + vx * r, y1 = p[1] + vy * r;
        // a quarter of a circle for a right angle, the same curve bent for the others (a quadratic would be too sharp: a cubic with 0.5523)
        for (let j = 0; j <= n; j++) { const q = j / n, w = 1 - q, k = 0.4477; L.push(x0 * w * w * w + 3 * (p[0] + ux * r * k) * w * w * q + 3 * (p[0] + vx * r * k) * w * q * q + x1 * q * q * q, y0 * w * w * w + 3 * (p[1] + uy * r * k) * w * w * q + 3 * (p[1] + vy * r * k) * w * q * q + y1 * q * q * q); }
      }
      out.push([L, closed]);
    }
    return out;
  }
  // a glyph as single strokes: x0 y0 x1 y1 end, end = 1: a free start, 2: a free end (a free end is drawn half a stroke longer, a joint round);
  // kx, ky: the upright and level strokes, which small sizes put on whole pixels
  const cache = new Map();
  function glyph(ch, n) {
    const key = ch + n; let g = cache.get(key); if (g) return g; const src = G[ch] || G[ALIAS[ch]] || (ch.toUpperCase && G[ch.toUpperCase()]) || G['?'], S = [], kx = [], ky = [], add = (l, v) => { if (!l.some((q) => Math.abs(q - v) < 0.02)) l.push(v); };
    for (const [L, closed] of lines(src[1], n)) {
      const N = L.length / 2, m = closed ? N : N - 1;
      for (let i = 0; i < m; i++) { const j = (i + 1) % N, x0 = L[i * 2], y0 = L[i * 2 + 1], x1 = L[j * 2], y1 = L[j * 2 + 1], dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0); if (dx + dy < 1e-4 && m > 1) continue; S.push(x0, y0, x1, y1, closed ? 0 : (i === 0 ? 1 : 0) + (i === m - 1 ? 2 : 0)); if (dx < 1e-3 && dy > 0.8) add(kx, x0); if (dy < 1e-3 && dx > 0.8) add(ky, y0); if (dx + dy < 1e-4) { add(kx, x0); add(ky, y0); } }
    }
    kx.sort((a, b) => a - b); ky.sort((a, b) => a - b); g = { w: src[0], s: S, kx, ky }; cache.set(key, g); return g;
  }
  // a point between lines that were moved onto pixels
  function fit(v, K, F) { const n = K.length; if (!n) return null; if (v <= K[0]) return F[0] + (v - K[0]) * F.u; for (let i = 1; i < n; i++) if (v <= K[i]) return F[i - 1] + (F[i] - F[i - 1]) * (v - K[i - 1]) / (K[i] - K[i - 1]); return F[n - 1] + (v - K[n - 1]) * F.u; }

  const strokeOf = (size, weight) => Math.max(size < 13 ? 1.05 : 1.2, size * (weight >= 600 ? 0.112 : weight >= 500 ? 0.088 : 0.066));
  const runs = new Map(), wides = new Map(); let kept = 0, keptW = 0;
  // a line of text as strokes, in pixels from the middle of its left end (y down). o: weight (400 light, 500 plain, 600 strong), track (more room between letters, in px).
  // Under 26 px the letters stand on whole pixels: upright and level strokes come out sharp. A built line is kept and found again by its text: the display writes the same ones every picture
  function run(text, size, o) { return line(text, size, (o && o.weight) || 500, (o && o.track) || 0); }
  function line(text, size, W, tr) {
    const sz = Math.round(size * 8) / 8; let l = runs.get(text), r = null; if (l) { for (let i = 0; i < l.length; i++) { r = l[i]; if (r.sz === sz && r.W === W && r.tr === tr) return r; } } else { if (kept > 1500) { runs.clear(); kept = 0; } runs.set(text, (l = [])); } kept++;
    const u = sz / EM, n = sz < 15 ? 2 : sz < 30 ? 3 : 5, t = strokeOf(sz, W), small = sz < 26, half = Math.round(t) & 1 ? 0.5 : 0, snap = (v) => Math.round(v - half) + half, out = []; let x = 0;
    const mid = 5 * u; for (const ch of text) {
      const g = glyph(ch, n), S = g.s, adv = small ? Math.round((g.w + GAP) * u + tr) : (g.w + GAP) * u + tr;
      if (small) {
        const X0 = Math.round(x), fx = g.kx.map((v) => snap(v * u)), fy = g.ky.map((v) => snap(mid - v * u)); fx.u = u; fy.u = -u;
        for (let i = 0; i < S.length; i += 5) { const a = fit(S[i], g.kx, fx), b = fit(S[i + 1], g.ky, fy), c = fit(S[i + 2], g.kx, fx), d = fit(S[i + 3], g.ky, fy); out.push(X0 + (a == null ? S[i] * u + 0.5 : a), b == null ? mid - S[i + 1] * u : b, X0 + (c == null ? S[i + 2] * u + 0.5 : c), d == null ? mid - S[i + 3] * u : d, S[i + 4]); }
      } else for (let i = 0; i < S.length; i += 5) out.push(x + S[i] * u, mid - S[i + 1] * u, x + S[i + 2] * u, mid - S[i + 3] * u, S[i + 4]);
      x += adv;
    }
    r = { w: Math.max(0, x - (small ? Math.round(GAP * u + tr) : GAP * u + tr)), s: new Float32Array(out), t, small, sz, W, tr }; l.push(r); return r;
  }
  // how wide a line is, without building it
  const width = (text, size, track, weight) => {
    const sz = Math.round(size * 8) / 8, tr = track || 0; let l = wides.get(text); if (l) { for (let i = 0; i < l.length; i += 3) if (l[i] === sz && l[i + 1] === tr) return l[i + 2]; } else { if (keptW > 3000) { wides.clear(); keptW = 0; } wides.set(text, (l = [])); }
    let w = 0; const u = sz / EM, small = sz < 26; for (const ch of text) { const g = glyph(ch, 3); w += small ? Math.round((g.w + GAP) * u + tr) : (g.w + GAP) * u + tr; } void weight; w = Math.max(0, w - (small ? Math.round(GAP * u + tr) : GAP * u + tr)); keptW++; l.push(sz, tr, w); return w;
  };
  // cut to a width, with three dots
  const cut = (text, size, w, track) => { if (width(text, size, track) <= w) return text; let s = text; while (s.length > 1 && width(s + '\u2026', size, track) > w) s = s.slice(0, -1).trimEnd(); return s + '\u2026'; };

  // ---- the same strokes as a TrueType font -------------------------------------------------------------------------------------
  // Every stroke becomes a four-sided contour whose ends meet its neighbours on the half angle; a sharp corner gets a small round. All
  // contours turn the same way, so where they overlap the letter stays filled (non-zero winding).
  const UPM = 1000, K = UPM / EM;
  function contours(ch, t) {
    const src = G[ch], out = [], h = t / 2, put = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } if (Math.abs(a) < 1e-6) return; if (a > 0) P.reverse(); out.push(P.map((p) => [Math.round((p[0] + GAP / 2) * K), Math.round((p[1] + h) * K)])); };
    for (const [L, closed] of lines(src[1], 5)) {
      const P = []; for (let i = 0; i < L.length; i += 2) { const q = P[P.length - 1]; if (!q || Math.hypot(q[0] - L[i], q[1] - L[i + 1]) > 1e-4) P.push([L[i], L[i + 1]]); } if (closed && P.length > 1 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 1e-4) P.pop();
      const N = P.length; if (N < 2) { const [x, y] = P[0], d = h * 1.12; put([[x - d, y - d], [x + d, y - d], [x + d, y + d], [x - d, y + d]]); continue; }
      const m = closed ? N : N - 1, D = []; for (let i = 0; i < m; i++) { const a = P[i], b = P[(i + 1) % N], l = Math.hypot(b[0] - a[0], b[1] - a[1]); D.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l]); }
      // the end of stroke i at point j: along the half angle to its neighbour, or square and half a stroke longer
      const end = (i, j, s) => { const d = D[i], n = s > 0 ? (closed ? D[(i + 1) % m] : D[i + 1]) : (closed ? D[(i + m - 1) % m] : D[i - 1]), p = P[j]; if (!n) return [[p[0] + s * d[0] * h - d[1] * h, p[1] + s * d[1] * h + d[0] * h], [p[0] + s * d[0] * h + d[1] * h, p[1] + s * d[1] * h - d[0] * h]]; const c = d[0] * n[0] + d[1] * n[1]; if (c < 0.6) return [[p[0] - d[1] * h, p[1] + d[0] * h], [p[0] + d[1] * h, p[1] - d[0] * h]]; const bx = -(d[1] + n[1]), by = d[0] + n[0], l = Math.hypot(bx, by), k = h / l / ((-d[1] * bx + d[0] * by) / l); return [[p[0] + bx * k, p[1] + by * k], [p[0] - bx * k, p[1] - by * k]]; };
      for (let i = 0; i < m; i++) { const a = end(i, i, -1), b = end(i, (i + 1) % N, 1); put([a[0], b[0], b[1], a[1]]); }
      for (let j = closed ? 0 : 1; j < (closed ? N : N - 1); j++) { const a = D[(j + m - 1) % m], b = D[j % m]; if (a[0] * b[0] + a[1] * b[1] >= 0.6) continue; const C = []; for (let q = 0; q < 14; q++) C.push([P[j][0] + h * Math.cos(q * Math.PI / 7), P[j][1] + h * Math.sin(q * Math.PI / 7)]); put(C); }
    }
    return out;
  }
  function ttf(t, name, weight) {
    const chars = Object.keys(G).concat(Object.keys(ALIAS)).map((c) => [c.codePointAt(0), c]).sort((a, b) => a[0] - b[0]), order = [null].concat(Object.keys(G)), index = {}; order.forEach((c, i) => { if (c != null) index[c] = i; });
    const glyf = [], loca = [0], hmtx = []; let at = 0, maxP = 0, maxC = 0, X0 = 1e9, Y0 = 1e9, X1 = -1e9, Y1 = -1e9;
    for (const c of order) {
      const C = c == null ? [[[60, 0], [60, 700], [460, 700], [460, 0]], [[120, 60], [400, 60], [400, 640], [120, 640]]] : contours(c, t); hmtx.push([Math.round((c == null ? 8 : G[c][0] + GAP) * K), 0]);
      if (!C.length) { loca.push(at); continue; } const n = C.reduce((s, p) => s + p.length, 0); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of C) for (const q of p) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
      const len = 10 + C.length * 2 + 2 + n * 5, pad = (len + 3) & ~3, b = new DataView(new ArrayBuffer(pad)); let o = 0; const i16 = (v) => { b.setInt16(o, v); o += 2; }; i16(C.length); i16(x0); i16(y0); i16(x1); i16(y1); let e = -1; for (const p of C) { e += p.length; i16(e); } i16(0);
      for (const p of C) for (let i = 0; i < p.length; i++) b.setUint8(o++, 1 | (e === n - 1 && p === C[0] && i === 0 ? 0x40 : 0)); let l = 0; for (const p of C) for (const q of p) { i16(q[0] - l); l = q[0]; } l = 0; for (const p of C) for (const q of p) { i16(q[1] - l); l = q[1]; }
      glyf.push(b.buffer); at += pad; loca.push(at); maxP = Math.max(maxP, n); maxC = Math.max(maxC, C.length); hmtx[hmtx.length - 1][1] = x0; X0 = Math.min(X0, x0); Y0 = Math.min(Y0, y0); X1 = Math.max(X1, x1); Y1 = Math.max(Y1, y1);
    }
    const buf = (n, f) => { const v = new DataView(new ArrayBuffer(n)); let o = 0; const w = { u8: (x) => { v.setUint8(o, x); o++; }, u16: (x) => { v.setUint16(o, x); o += 2; }, i16: (x) => { v.setInt16(o, x); o += 2; }, u32: (x) => { v.setUint32(o, x >>> 0); o += 4; }, tag: (s) => { for (const c of s) { v.setUint8(o, c.charCodeAt(0)); o++; } } }; f(w); return v.buffer; };
    const N = order.length, asc = 860, desc = -260, adv = Math.max(...hmtx.map((q) => q[0])), T = {};
    T.head = buf(54, (w) => { w.u32(0x10000); w.u32(0x10000); w.u32(0); w.u32(0x5F0F3CF5); w.u16(3); w.u16(UPM); w.u32(0); w.u32(0); w.u32(0); w.u32(0); w.i16(X0); w.i16(Y0); w.i16(X1); w.i16(Y1); w.u16(weight >= 600 ? 1 : 0); w.u16(8); w.i16(2); w.i16(1); w.i16(0); });
    T.hhea = buf(36, (w) => { w.u32(0x10000); w.i16(asc); w.i16(desc); w.i16(0); w.u16(adv); w.i16(X0); w.i16(0); w.i16(X1); w.i16(1); w.i16(0); w.i16(0); for (let i = 0; i < 4; i++) w.i16(0); w.i16(0); w.u16(N); });
    T.maxp = buf(32, (w) => { w.u32(0x10000); w.u16(N); w.u16(maxP); w.u16(maxC); w.u16(0); w.u16(0); w.u16(2); for (let i = 0; i < 8; i++) w.u16(0); });
    T['OS/2'] = buf(96, (w) => { w.u16(4); w.i16(Math.round(8.3 * K)); w.u16(weight); w.u16(5); w.u16(0); for (const v of [650, 600, 0, 75, 650, 600, 0, 350, 50, 300]) w.i16(v); w.i16(0); for (let i = 0; i < 10; i++) w.u8(0); w.u32(1); w.u32(0); w.u32(0); w.u32(0); w.tag('ISFX'); w.u16(weight >= 600 ? 0x20 : 0x40); w.u16(32); w.u16(0xFFFD); w.i16(asc); w.i16(desc); w.i16(0); w.u16(asc); w.u16(-desc); w.u32(1); w.u32(0); w.i16(Math.round((7 + t) * K)); w.i16(Math.round((10 + t) * K)); w.u16(0); w.u16(32); w.u16(1); });
    T.hmtx = buf(N * 4, (w) => { for (const q of hmtx) { w.u16(q[0]); w.i16(q[1]); } });
    // cmap format 4, one segment for every run of code points
    const segs = []; for (const [cp, c] of chars) { const g = index[c] != null ? index[c] : index[ALIAS[c]], s = segs[segs.length - 1]; if (s && s.end === cp - 1 && s.delta === ((g - cp) & 65535)) s.end = cp; else segs.push({ start: cp, end: cp, delta: (g - cp) & 65535 }); } segs.push({ start: 65535, end: 65535, delta: 1 });
    const sc = segs.length, p2 = Math.pow(2, Math.floor(Math.log2(sc))); T.cmap = buf(12 + 16 + sc * 8, (w) => { w.u16(0); w.u16(1); w.u16(3); w.u16(1); w.u32(12); w.u16(4); w.u16(16 + sc * 8); w.u16(0); w.u16(sc * 2); w.u16(p2 * 2); w.u16(Math.log2(p2)); w.u16((sc - p2) * 2); for (const s of segs) w.u16(s.end); w.u16(0); for (const s of segs) w.u16(s.start); for (const s of segs) w.u16(s.delta); for (let i = 0; i < sc; i++) w.u16(0); });
    T.loca = buf((N + 1) * 4, (w) => { for (const v of loca) w.u32(v); }); const gl = new Uint8Array(at); let o = 0; for (const b of glyf) { gl.set(new Uint8Array(b), o); o += b.byteLength; } T.glyf = gl.buffer;
    const names = [[1, name], [2, 'Regular'], [3, name + ' ' + weight], [4, name], [6, name.replace(/\W/g, '')]], sl = names.reduce((s, q) => s + q[1].length * 2, 0); T.name = buf(6 + names.length * 12 + sl, (w) => { w.u16(0); w.u16(names.length); w.u16(6 + names.length * 12); let p = 0; for (const [id, s] of names) { w.u16(3); w.u16(1); w.u16(0x409); w.u16(id); w.u16(s.length * 2); w.u16(p); p += s.length * 2; } for (const [, s] of names) for (const c of s) w.u16(c.charCodeAt(0)); });
    T.post = buf(32, (w) => { w.u32(0x30000); w.u32(0); w.i16(-120); w.i16(60); for (let i = 0; i < 5; i++) w.u32(0); });
    // the file: table directory with its sums
    const tags = Object.keys(T).sort(), n = tags.length, q = Math.pow(2, Math.floor(Math.log2(n))), sum = (b) => { const v = new Uint8Array((b.byteLength + 3) & ~3); v.set(new Uint8Array(b)); const d = new DataView(v.buffer); let s = 0; for (let i = 0; i < v.length; i += 4) s = (s + d.getUint32(i)) >>> 0; return s; };
    let off = 12 + n * 16; const total = tags.reduce((s, k) => s + ((T[k].byteLength + 3) & ~3), off), file = new Uint8Array(total), D = new DataView(file.buffer); D.setUint32(0, 0x10000); D.setUint16(4, n); D.setUint16(6, q * 16); D.setUint16(8, Math.log2(q)); D.setUint16(10, (n - q) * 16); let head = 0;
    tags.forEach((k, i) => { const p = 12 + i * 16; for (let j = 0; j < 4; j++) file[p + j] = k.charCodeAt(j); D.setUint32(p + 4, sum(T[k])); D.setUint32(p + 8, off); D.setUint32(p + 12, T[k].byteLength); file.set(new Uint8Array(T[k]), off); if (k === 'head') head = off; off += (T[k].byteLength + 3) & ~3; });
    D.setUint32(head + 8, (0xB1B0AFBA - sum(file.buffer)) >>> 0); return file.buffer;
  }
  // the three weights as faces of the page; the canvases and the style sheets name the family 'idleStar' first and the old fonts behind it
  let loading = null;
  function load(doc) {
    if (loading || !root.FontFace || !doc || !doc.fonts) return loading || Promise.resolve(false); const all = [];
    for (const [w, t] of [[400, 1.02], [500, 1.32], [700, 1.86]]) { try { const f = new root.FontFace(NAME, ttf(t, NAME, w), { weight: String(w) }); doc.fonts.add(f); all.push(f.load()); } catch (e) { /* the old fonts stay */ } }
    return (loading = Promise.all(all).then(() => true, () => false));
  }
  SF.letters = { EM, GAP, NAME, FAMILY: NAME + ', "Bahnschrift", "DIN Alternate", "Segoe UI", system-ui, sans-serif', glyphs: G, alias: ALIAS, glyph, run, line, width, cut, strokeOf, ttf, load };
})(typeof window !== 'undefined' ? window : globalThis);
