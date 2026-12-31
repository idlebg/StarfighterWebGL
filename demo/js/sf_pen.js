// sf_pen.js — the pen of the display: everything it shows is a stroke of light (as in the head-up display of a real aircraft, which writes its
// letters and circles with one beam). invented. Looks only: nothing here knows the game.
//
//   const ink = new SF.Ink();  ink.start(k);          a list; k = device pixels a unit, all places and sizes below are in units
//   ink.pen('#e4f7ff', 0.5, { w, glow, veil, fix, glass, paint });   colour, strength and manner of what follows
//   ink.line(x0, y0, x1, y1, w)  .poly([x, y, ...], w, closed)  .arc(x, y, r, a0, a1, w)  .text(s, x, y, size, o)  .number(...)
//   ink.box(x, y, w, h, skew)  .tri(...)  .disc(x, y, rx, ry)  .gem(i, x, y, size)                    filled shapes
//   ink.group(x, y) ... ink.group()                  what is drawn between belongs to one instrument at x, y: it turns light or dark as a whole
//   const pen = new SF.Pen(canvas);  pen.size(w, h);  pen.draw([ink, ink2], { on, move, bend, hit, time, lum, soft })
//
// How light becomes ink. Over a dark picture a stroke is ADDED to it (colour without cover: the canvas is premultiplied, so the browser adds
// it); over a bright one (snow, the sun's glow) the same stroke turns dark. Which of the two is decided for every place, for a line of text and for a
// group as a whole, by `lum`, a coarse picture of the brightness behind (sf_glass.js): never something between the two, and it changes its mind only
// when the picture has clearly become brighter or darker (inks() below). Strokes are joined with the MAX of their values, never added up, so
// crossings and joints have no bright dots, and glow and veil follow the outline of the whole letter. Without WebGL 2 the same lists are
// drawn with the 2D canvas (paint2d), which also makes the menu's small pictures.
//
// manner: glow = a soft halo of its own light · veil = the picture behind gets a little darker round it (text) · fix = tied to the world: no curve of
// the glass, no parallax · glass = stands on a dark pane: always light · paint = plain colour with cover (panes, bars, symbols that must not shine through) ·
// breath = a soft field behind a group: dark while its letters are light, light when they are dark
(function (root) {
  'use strict';
  const SF = root.SF = root.SF || {}, T = SF.letters, N = 12, TAU = Math.PI * 2;
  const STROKE = 0, TRI = 1, DISC = 2, IMAGE = 3, BOX = 4, FIX = 1, GLASS = 2, PAINT = 4, TEXT = 8, GROUP = 16, BREATH = 32, STAY = 64, DARK = 128, KNOWN = 256, FIELD = 512;      // STAY: there from the first moment, not drawn from the middle outwards; KNOWN: light or ink is decided (judge), DARK: ink; FIELD: something dark behind an instrument, stronger where the picture is bright
  const cols = new Map();
  // '#rgb', '#rrggbb' -> the four bytes the shader reads
  function colour(c) { let v = cols.get(c); if (v !== undefined) return v; const s = c.length === 4 ? c.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3') : c, n = parseInt(s.slice(1), 16) || 0; v = ((n >> 16) & 255 | (n & 0xff00) | (n & 255) << 16 | 255 << 24) >>> 0; cols.set(c, v); return v; }
  const PLAIN = {};

  class Ink {
    constructor(room) { this.grow(room || 400); this.judge = null; this.n = 0; this.k = 1; this.fat = 1; this.bold = 0; this.at = 0; this.pen('#ffffff', 1); }
    grow(room) { const b = new ArrayBuffer(room * N * 4), old = this.f; this.f = new Float32Array(b); this.u = new Uint32Array(b); if (old) this.f.set(old); this.size = room; }
    // in a small window everything is drawn with more weight (px a unit: 1 at 1280 x 720, 2 at 2560 x 1440): a quarter more at 1, nothing more from 2 on
    weigh(k) { this.fat = this.bold = Math.min(1.28, Math.max(1, 1.5 - 0.25 * k)); return this; }
    start(k) { this.k = k; this.n = 0; this.at++; this.grp = 0; this.keep = null; return this; }
    // lines keep out of what `taken(x, y, w, h)` says is written there (units); room(null): they go everywhere again
    room(taken) { this.keep = taken; return this; }
    // one sign: light or ink is decided once for all of it. judge(x, y), if there is one (px -> true: ink), remembers what it said about this sign: one that hovers where bright meets dark does not flicker
    group(x, y, thin) { if (x == null) this.grp = 0; else { this.gx = x * this.k; this.gy = y * this.k; this.grp = GROUP | (this.judge ? KNOWN | (this.judge(this.gx, this.gy, thin) ? DARK : 0) : 0); } return this; }      // (thin: only lines, with nothing dark round them: they turn dark earlier)
    pen(col, s, o) { this.c = colour(col); this.s = s == null ? 1 : s; const m = o || PLAIN; this.glow = m.glow || 0; this.veil = m.veil || 0; this.fl = (m.fix ? FIX : 0) | (m.glass ? GLASS : 0) | (m.paint ? PAINT : 0) | (m.breath ? PAINT | BREATH : 0) | (m.stay ? STAY : 0) | (m.field ? PAINT | FIELD : 0); this.w = m.w || 1.2; return this; }
    // one stroke, in pixels. ends: 1 = the start is free, 2 = the end is
    put(x0, y0, x1, y1, hw, ends, type, g, v, ax, ay, fl) {
      if (this.keep && type === STROKE && !(fl & TEXT) && this.keep((x0 + x1) / 2 / this.k - 2, (y0 + y1) / 2 / this.k - 2, 4, 4)) return; if (this.n >= this.size) this.grow(this.size * 2); const f = this.f, i = this.n++ * N; fl = (fl == null ? this.fl : fl) | this.grp; if (this.grp) { ax = this.gx; ay = this.gy; }
      f[i] = x0; f[i + 1] = y0; f[i + 2] = x1; f[i + 3] = y1; f[i + 4] = hw; f[i + 5] = ends + type * 4 + fl * 32; f[i + 6] = g; f[i + 7] = v; f[i + 8] = ax; f[i + 9] = ay; f[i + 10] = this.s; this.u[i + 11] = this.c;
    }
    line(x0, y0, x1, y1, w) { const k = this.k; this.put(x0 * k, y0 * k, x1 * k, y1 * k, (w || this.w) * k * this.fat / 2, 3, STROKE, this.glow, this.veil, (x0 + x1) * k / 2, (y0 + y1) * k / 2); return this; }
    poly(P, w, closed) {
      const k = this.k, h = (w || this.w) * k * this.fat / 2, m = P.length / 2, e = closed ? m : m - 1;
      for (let i = 0; i < e; i++) { const j = (i + 1) % m, x0 = P[i * 2] * k, y0 = P[i * 2 + 1] * k, x1 = P[j * 2] * k, y1 = P[j * 2 + 1] * k; this.put(x0, y0, x1, y1, h, closed ? 0 : (i ? 0 : 1) | (i === e - 1 ? 2 : 0), STROKE, this.glow, this.veil, (x0 + x1) / 2, (y0 + y1) / 2); } return this;
    }
    arc(x, y, r, a0, a1, w, ry) {
      const k = this.k, h = (w || this.w) * k * this.fat / 2, R = r * k, Ry = (ry == null ? r : ry) * k, X = x * k, Y = y * k, full = Math.abs(a1 - a0) > TAU - 1e-4, n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (2 * Math.sqrt(0.32 / Math.max(2, R)))));
      // the direction turns by the same step from piece to piece: two numbers instead of a sine and a cosine each. Written straight into the list, like the letters: these two are most of the strokes
      const da = (a1 - a0) / n, cd = Math.cos(da), sd = Math.sin(da), g = this.glow, v = this.veil, s = this.s, c = this.c, grp = this.grp, keep = this.keep, fl = (this.fl | grp) * 32; let co = Math.cos(a0), si = Math.sin(a0), px = X + R * co, py = Y + Ry * si; if (this.n + n > this.size) this.grow(Math.max(this.size * 2, this.n + n)); const f = this.f, u = this.u;
      for (let i = 1; i <= n; i++) {
        const t = co * cd - si * sd; si = si * cd + co * sd; co = t; const qx = X + R * co, qy = Y + Ry * si, mx = (px + qx) / 2, my = (py + qy) / 2;
        if (!keep || !keep(mx / k - 2, my / k - 2, 4, 4)) { const j = this.n++ * N; f[j] = px; f[j + 1] = py; f[j + 2] = qx; f[j + 3] = qy; f[j + 4] = h; f[j + 5] = (full ? 0 : (i === 1 ? 1 : 0) | (i === n ? 2 : 0)) + fl; f[j + 6] = g; f[j + 7] = v; f[j + 8] = grp ? this.gx : mx; f[j + 9] = grp ? this.gy : my; f[j + 10] = s; u[j + 11] = c; } px = qx; py = qy;
      } return this;
    }
    // a curve that fades along its way: P points, a(t) its strength 0..1 from the start (t 0) to the end (t 1)
    fade(P, w, a) {
      const k = this.k, h = (w || this.w) * k * this.fat / 2, e = P.length / 2 - 1, s = this.s;
      for (let i = 0; i < e; i++) { this.s = s * a((i + 0.5) / e); if (this.s < 0.012) continue; const x0 = P[i * 2] * k, y0 = P[i * 2 + 1] * k, x1 = P[i * 2 + 2] * k, y1 = P[i * 2 + 3] * k; this.put(x0, y0, x1, y1, h, 3, STROKE, this.glow, this.veil, (x0 + x1) / 2, (y0 + y1) / 2); } this.s = s; return this;
    }
    // a line of text; y = the middle of its capitals. o: a (0 left, 0.5 middle, 1 right), weight, track (units between letters), plain (no veil). -> its width
    text(s, x, y, size, o) {
      const k = this.k, m = o || PLAIN, r = T.line(s, size * k, m.weight || 500, (m.track || 0) * k), S = r.s, l = S.length; let X = x * k - r.w * (m.a || 0), Y = y * k; if (r.small) { X = Math.round(X); Y = Math.round(Y); } if (this.n + l / 5 > this.size) this.grow(Math.max(this.size * 2, this.n + l / 5));
      const h = r.t / 2 * (this.bold || 1 + (this.fat - 1) * 0.4), v = m.plain ? 0 : this.veil, grp = this.grp, ax = grp ? this.gx : X + r.w / 2, ay = grp ? this.gy : Y, fl = (this.fl | TEXT | grp | (!grp && this.judge && !(this.fl & GLASS) ? KNOWN | (this.judge(ax, ay) ? DARK : 0) : 0)) * 32, g = this.glow, a = this.s, c = this.c, f = this.f, u = this.u; let j = this.n * N;
      for (let i = 0; i < l; i += 5, j += N) { f[j] = X + S[i]; f[j + 1] = Y + S[i + 1]; f[j + 2] = X + S[i + 2]; f[j + 3] = Y + S[i + 3]; f[j + 4] = h; f[j + 5] = S[i + 4] + fl; f[j + 6] = g; f[j + 7] = v; f[j + 8] = ax; f[j + 9] = ay; f[j + 10] = a; u[j + 11] = c; } this.n += l / 5;
      return r.w / k;
    }
    // a number whose whole part ends at x: nothing moves while it changes; the tenths small behind it
    number(v, x, y, size, o) { const t = (Math.round(v * 10) / 10).toFixed(1), i = t.indexOf('.'), m = o || PLAIN; this.text(t.slice(0, i), x, y, size, { a: 1, weight: m.weight || 400 }); return this.text(t.slice(i), x + size * 0.16, y + size * 0.13, size * 0.62, { weight: m.weight || 400 }); }
    box(x, y, w, h, skew, round, soft) { if (w <= 0) return this; const k = this.k; this.put(x * k, y * k, (x + w) * k, (y + h) * k, (skew || 0) * k, 0, BOX, (round || 0) * k, (soft || 0) * k, (x + w / 2) * k, (y + h / 2) * k); return this; }
    tri(x0, y0, x1, y1, x2, y2) { const k = this.k; this.put(x0 * k, y0 * k, x1 * k, y1 * k, 0, 0, TRI, x2 * k, y2 * k, (x0 + x1 + x2) * k / 3, (y0 + y1 + y2) * k / 3); return this; }
    disc(x, y, rx, ry, soft) { const k = this.k; this.put(x * k, y * k, rx * k, (ry == null ? rx : ry) * k, soft || 0, 0, DISC, 0, 0, x * k, y * k); return this; }
    gem(i, x, y, size) { const k = this.k, h = size * k / 2; this.put(x * k - h, y * k - h, x * k + h, y * k + h, i, 0, IMAGE, 0, 0, x * k, y * k); return this; }
  }

  // ---- WebGL 2 -----------------------------------------------------------------------------------------------------------------
  const VS = `#version 300 es
  precision highp float; precision highp int;
  layout(location=0) in vec4 aP; layout(location=1) in vec4 aQ; layout(location=2) in vec3 aR; layout(location=3) in vec4 aC;
  uniform vec2 uRes; uniform vec4 uGlass, uMove, uHit; uniform vec2 uSoft; uniform sampler2D uLum;
  flat out vec4 vA, vB, vC; flat out vec3 vD; flat out int vT; out vec2 vP;
  // the curve of the glass: what is far from the middle comes a little nearer to it
  vec2 bend(vec2 p) { vec2 d = p - uGlass.xy; return uGlass.xy + d * (1.0 - uGlass.z * dot(d, d) * uGlass.w) + uMove.xy; }
  float rnd(float v) { return fract(sin(v * 12.9898) * 43758.5453); }
  void main() {
    int code = int(aQ.y + 0.5), type = (code >> 2) & 7, fl = code >> 5; vec2 a = aP.xy, b = aP.zw, an = aR.xy, c = vec2(0.0); float s = aR.z, hw = aQ.x, g = aQ.z, v = aQ.w; if (type == 1) c = aQ.zw;
    if ((fl & 1) == 0) {
      if (type == 0 && (fl & 8) == 0) { a = bend(a); b = bend(b); } else { vec2 d = floor(bend(an) - an + 0.5); a += d; c += d; if (type != 2) b += d; }
      an = bend(an);
    }
    // switching on: from the middle outwards, every stroke draws itself
    float gr = (fl & 64) != 0 ? 1.0 : clamp((uMove.z * 1.5 - length(an - uGlass.xy) / length(uGlass.xy)) / 0.5, 0.0, 1.0); if (type == 0) b = mix(a, b, gr); s *= gr > 0.0 ? 1.0 + (1.0 - gr) * 0.8 : 0.0;
    // a hit: bands of the picture tear sideways, some of it drops out
    if (uHit.x > 0.0) { float bd = floor(an.y / uHit.z), r = rnd(bd + uHit.y); float dx = (r - 0.5) * uHit.x * uHit.w * step(0.45, rnd(bd * 3.1 + uHit.y * 1.7)); a.x += dx; c.x += dx; if (type != 2) b.x += dx; s *= 1.0 - uHit.x * 0.75 * step(0.55, rnd(an.x * 0.013 + bd + uHit.y * 2.3)); }
    vec4 lm = textureLod(uLum, an / uRes, 0.0); float ink = (fl & 2) != 0 ? 0.0 : (fl & 256) != 0 ? ((fl & 128) != 0 ? 1.0 : 0.0) : (fl & 24) != 0 ? step(0.5, lm.a) : smoothstep(0.38, 0.62, lm.r); if (type == 0 && (fl & 14) == 0) hw *= 1.0 + 0.35 * ink;      // (dark lines have no glow: a little wider they are as strong as the light ones)
    float pad = 1.5, r0 = 0.0; if (type == 0) pad += hw + max(g > 0.0 ? uSoft.x * 2.0 : 0.0, v > 0.0 ? uSoft.y * 1.9 : 0.0);
    vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)), p;
    if (type == 0) { vec2 d = b - a; float l = length(d); d = l > 0.001 ? d / l : vec2(1.0, 0.0); vec2 n = vec2(-d.y, d.x); p = mix(a - d * pad, b + d * pad, q.x) + n * (q.y * 2.0 - 1.0) * pad; }
    else if (type == 1) { vec2 lo = min(a, min(b, c)) - pad, hi = max(a, max(b, c)) + pad; p = mix(lo, hi, q); }
    else if (type == 2) p = a + (q * 2.0 - 1.0) * (b + pad);
    else { float e = pad + (type == 4 ? abs(hw) : 0.0); p = mix(a - e, b + e, q); }
    if (s <= 0.0) p = vec2(-9.0);
    vP = p; vA = vec4(a, b); vB = vec4(hw, type == 1 ? c : vec2(g, v), s); vC = aC; vT = code;
    if ((fl & 6) == 0) s = min(max(s, 1.0), s * (1.0 + 0.5 * max(smoothstep(0.36, 0.52, lm.g) * (1.0 - smoothstep(0.68, 0.84, lm.g)), (fl & 8) != 0 ? smoothstep(0.42, 0.62, lm.b) : 0.0)));      // (in the middle, where neither light nor ink has much to stand on, a stroke gets stronger)
    if ((fl & 512) != 0) s = min(0.80, s * (1.0 + 0.9 * smoothstep(0.32, 0.75, lm.g)));
    vB.w = s; vD = vec3((fl & 282) != 0 ? ink : -1.0, 0.0, 0.0);      // (a sign is the one or the other, never grey; a long line may change on its way)
    gl_Position = vec4(p / uRes * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
  }`;
  const FS = `#version 300 es
  precision highp float; precision highp int;
  flat in vec4 vA, vB, vC; flat in vec3 vD; flat in int vT; in vec2 vP; uniform vec2 uRes, uSoft; uniform sampler2D uLum, uGems; out vec4 o;
  float edge(vec2 p, vec2 a, vec2 b, float s) { vec2 e = b - a; return s * (e.x * (p.y - a.y) - e.y * (p.x - a.x)) / max(length(e), 1e-4); }
  void main() {
    int type = (vT >> 2) & 7, fl = vT >> 5; float hw = vB.x, s = vB.w, cov = 0.0, g = 0.0, v = 0.0; vec3 c = vC.rgb;
    if (type == 0) {
      vec2 ba = vA.zw - vA.xy, pa = vP - vA.xy; float l = length(ba); vec2 u = l > 0.001 ? ba / l : vec2(1.0, 0.0); float t = dot(pa, u), n = abs(dot(pa, vec2(-u.y, u.x))), e = max(-t, t - l), d;
      if (e <= 0.0) d = n - hw; else if ((vT & (-t > t - l ? 1 : 2)) != 0) d = max(n, e) - hw; else d = length(vec2(e, n)) - hw;
      cov = clamp(0.5 - d, 0.0, min(1.0, 2.0 * hw)); vec2 q = vec2(max(e - ((vT & 3) != 0 ? hw : 0.0), 0.0), max(n - hw, 0.0)); d = dot(q, q); if (vB.y > 0.0) g = vB.y * exp(-d / (uSoft.x * uSoft.x)); if (vB.z > 0.0) v = vB.z * exp(-d / (uSoft.y * uSoft.y));      // (the halo is round, also at square ends)
    } else if (type == 1) { vec2 a = vA.xy, b = vA.zw, q = vB.yz; float w = sign((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)); cov = clamp(0.5 + min(edge(vP, a, b, w), min(edge(vP, b, q, w), edge(vP, q, a, w))), 0.0, 1.0); }
    else if (type == 2) { vec2 q = (vP - vA.xy) / max(vA.zw, 0.001); float r = length(q); cov = clamp(0.5 - (r - 1.0) * min(vA.z, vA.w), 0.0, 1.0); if (hw > 0.0) cov *= 1.0 - smoothstep(1.0 - hw, 1.0, r); }
    else if (type == 4) { vec2 m = (vA.xy + vA.zw) * 0.5, h = abs(vA.zw - vA.xy) * 0.5, q = vP - m; q.x += hw * q.y / max(h.y * 2.0, 0.001); vec2 e = abs(q) - h + vB.y; float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - vB.y; cov = vB.z > 0.0 ? 1.0 - smoothstep(-vB.z, 0.0, d) : clamp(0.5 - d, 0.0, 1.0); }
    else { vec2 uv = (vP - vA.xy) / (vA.zw - vA.xy); if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard; vec4 t = texture(uGems, vec2((uv.x + floor(hw + 0.5)) / 8.0, uv.y)); o = t * s; return; }
    float a = cov * s; if ((fl & 32) != 0) { float n = max(vD.x, 0.0); a *= mix(1.0, 0.16, n); if (a < 0.004) discard; o = vec4(mix(vec3(0.012, 0.04, 0.08), vec3(0.90, 0.95, 1.0), n) * a, a); return; } if ((fl & 4) != 0) { o = vec4(c * a, a); return; }
    float k = vD.x >= 0.0 ? vD.x : smoothstep(0.38, 0.62, texture(uLum, vP / uRes).r); bool txt = (fl & 8) != 0;
    float lo = min(c.r, min(c.g, c.b)), hi = max(c.r, max(c.g, c.b)); vec3 w = c; if (c.r > c.g && c.g > c.b) w.gb *= mix(vec2(1.0), vec2(0.86, 0.3), clamp((hi - lo) * 1.7, 0.0, 1.0)); vec3 dark = mix(vec3(0.015, 0.06, 0.11), txt ? w * w * 0.42 : pow(w, vec3(1.8)) * 0.62, clamp((hi - lo) * 1.7, 0.0, 1.0));      // (dark amber is brown and says nothing: a deep orange does)
    float da = min(1.0, a * 1.3), l = (1.0 - k) * (1.0 - k); g *= s * (1.0 - cov) * l;
    float sat = clamp((hi - lo) * 1.7, 0.0, 1.0), hold = txt ? 0.88 : type == 0 ? mix(0.20, 0.55, sat) : 0.80;      // white lines let the picture through, a colour that means something keeps its colour
    o = mix(vec4(c * (a + g), max(a * hold, v * min(1.0, s * 1.2) * l)), vec4(dark * da, da), k);
    if (o.a + o.r + o.g + o.b < 0.004) discard;
  }`;
  // the ground under a radar: the map of the scanner, turned, in a disc
  const MVS = `#version 300 es
  precision highp float; uniform vec2 uRes; uniform vec4 uDisc; out vec2 vQ; void main() { vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0; vQ = q * 1.02; gl_Position = vec4((uDisc.xy + vQ * uDisc.z) / uRes * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0); }`;
  const MFS = `#version 300 es
  precision highp float; in vec2 vQ; uniform vec4 uDisc, uAt; uniform vec2 uTurn; uniform sampler2D uMap; out vec4 o;
  void main() { float r = length(vQ), a = clamp((1.0 - r) * uDisc.z + 0.5, 0.0, 1.0) * uDisc.w; if (a <= 0.0) discard; vec2 p = vec2(vQ.x * uTurn.x - vQ.y * uTurn.y, vQ.x * uTurn.y + vQ.y * uTurn.x) * uAt.z; vec3 c = texture(uMap, (uAt.xy + p) / 256.0).rgb; float l = dot(c, vec3(0.3, 0.6, 0.1)); c = mix(vec3(l), c, 0.72) * (0.92 - 0.42 * r * r); o = vec4(c * a, a); }`;

  class Pen {
    constructor(canvas, o) {
      this.cv = canvas; this.w = this.h = 0; this.born = 0; this.x = null; this.gl = null; const att = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
      if (!(o && o.flat)) try { this.gl = canvas.getContext('webgl2', att); } catch (e) { this.gl = null; }
      if (this.gl && typeof this.gl.createProgram === 'function') { this.init(); canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.born++; this.lists = new WeakMap(); this.init(); }); } else { this.gl = null; this.x = canvas.getContext('2d'); }
    }
    init() {
      { const x = this.gl.getExtension('WEBGL_provoking_vertex'); if (x) x.provokingVertexWEBGL(x.FIRST_VERTEX_CONVENTION_WEBGL); }      // (no geometry shader on Windows, as in sf_guard.js)
      const gl = this.gl, make = (vs, fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('sf_pen: ' + gl.getProgramInfoLog(p)); const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
      this.lists = this.lists || new WeakMap(); this.main = make(VS, FS); this.disc = make(MVS, MFS); this.none = gl.createVertexArray();
      const tex = (filter, wrap) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); return t; };
      this.tLum = tex(gl.LINEAR, gl.CLAMP_TO_EDGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 60, 60, 0])); this.ink = null;
      this.tGems = tex(gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); this.gems = false; this.tMap = tex(gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([20, 40, 50, 255])); this.mapAt = null;
    }
    size(w, h) { if (w === this.w && h === this.h) return; this.w = this.cv.width = w; this.h = this.cv.height = h; }
    // the eight crystals side by side (a canvas of 8 equal squares)
    setGems(cv) { this.gems = cv; const gl = this.gl; if (!gl) return; gl.bindTexture(gl.TEXTURE_2D, this.tGems); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); }
    list(ink) {
      const gl = this.gl; let q = this.lists.get(ink); if (!q) { q = { vbo: gl.createBuffer(), vao: gl.createVertexArray(), at: -1, room: 0 }; this.lists.set(ink, q); gl.bindVertexArray(q.vao); gl.bindBuffer(gl.ARRAY_BUFFER, q.vbo); for (const [i, n, t, nz, at] of [[0, 4, gl.FLOAT, false, 0], [1, 4, gl.FLOAT, false, 16], [2, 3, gl.FLOAT, false, 32], [3, 4, gl.UNSIGNED_BYTE, true, 44]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, nz, N * 4, at); gl.vertexAttribDivisor(i, 1); } }
      if (q.at !== ink.at) { gl.bindBuffer(gl.ARRAY_BUFFER, q.vbo); if (q.room < ink.size) { q.room = ink.size; gl.bufferData(gl.ARRAY_BUFFER, q.room * N * 4, gl.DYNAMIC_DRAW); } if (ink.n) gl.bufferSubData(gl.ARRAY_BUFFER, 0, ink.f, 0, ink.n * N); q.at = ink.at; }
      return q;
    }
    // four bytes for every field: light (0) or ink (255), the brightness itself, the brightest point near it (L.m, else the brightness), light or ink for letters (they have something dark round them and stay light longer). A field turns when it is clearly brighter or darker than the middle, in a fifth of a second. -> true when the picture of it changed
    inks(L, dt) {
      const n = L.w * L.h, v = L.v, m = L.m || v; let q = this.ink, first = false; if (!q || q.length !== n) { first = true; q = this.ink = new Float32Array(n); this.inkTo = new Uint8Array(n); this.inkTx = new Uint8Array(n); this.inkV = new Uint8Array(4 * n); for (let i = 0; i < n; i++) { this.inkTo[i] = v[i] > 151 ? 1 : 0; this.inkTx[i] = v[i] > 172 ? 1 : 0; } }
      const k = first || !(dt > 0) ? 1 : 1 - Math.exp(-dt / 0.07), to = this.inkTo, tx = this.inkTx, V = this.inkV; let any = first; for (let i = 0; i < n; i++) { const b = v[i] > 188 ? 1 : v[i] < 156 ? 0 : tx[i]; if (tx[i] !== b || first) { tx[i] = b; V[4 * i + 3] = b * 255; any = true; } const a = v[i] > 162 ? 1 : v[i] < 140 ? 0 : to[i]; to[i] = a; if (V[4 * i + 1] !== v[i] || V[4 * i + 2] !== m[i]) { V[4 * i + 1] = v[i]; V[4 * i + 2] = m[i]; any = true; } if (q[i] === a) continue; q[i] += (a - q[i]) * k; if (Math.abs(a - q[i]) < 0.004) q[i] = a; V[4 * i] = q[i] * 255 + 0.5; any = true; } return any;
    }
    // u: on 0..1 (the switch-on), move [x, y] (parallax, px), bend (curve of the glass, 0..0.03), hit 0..1, soft [glow, veil] (px), time, dt, lum { v: Uint8Array, w, h },
    // map { canvas, at, x, y, r (px), turn, mx, my, range, a }
    draw(lists, u) {
      const gl = this.gl, w = this.w, h = this.h; if (!gl) { this.flat(lists, u); return; } if (this.lost) return;
      gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (!lists) return; if (u.under) u.under(gl, this.born, w, h); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); let n = 0; for (const l of lists) n += l.n;
      const M = u.map; if (M && M.canvas && M.a > 0) { const d = this.disc; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tMap); if (this.mapAt !== M.at) { this.mapAt = M.at; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, M.canvas); gl.generateMipmap(gl.TEXTURE_2D); } gl.useProgram(d.p); gl.uniform2f(d.u.uRes, w, h); gl.uniform4f(d.u.uDisc, M.x, M.y, M.r, M.a); gl.uniform4f(d.u.uAt, M.mx, M.my, M.range, 0); gl.uniform2f(d.u.uTurn, Math.cos(M.turn), Math.sin(M.turn)); gl.uniform1i(d.u.uMap, 0); gl.bindVertexArray(this.none); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      if (n) {
        const c = this.main, U = c.u, mv = u.move || [0, 0], so = u.soft || [5, 5], L = u.lum, hit = u.hit || 0; gl.useProgram(c.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tLum); if (L && L.v && this.inks(L, u.dt)) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, L.w, L.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.inkV); } gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tGems);
        gl.uniform1i(U.uLum, 0); gl.uniform1i(U.uGems, 1); gl.uniform2f(U.uRes, w, h); gl.uniform4f(U.uGlass, w / 2, h / 2, u.bend || 0, 4 / (w * w + h * h)); gl.uniform4f(U.uMove, mv[0], mv[1], u.on == null ? 1 : u.on, u.time || 0); gl.uniform4f(U.uHit, hit, u.seed || 0, h * 0.036, h * 0.05); gl.uniform2f(U.uSoft, so[0], so[1]);
        for (const l of lists) if (l.n) { const q = this.list(l); gl.bindVertexArray(q.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, l.n); }
      }
      gl.bindVertexArray(null);
    }
    flat(lists, u) { const x = this.x; if (!x) return; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, this.w, this.h); if (lists) paint2d(x, lists, Object.assign({ gems: this.gems }, u)); }
  }

  // ---- the same lists on a 2D canvas: light is added ('lighter'), the rest painted. For the menu's pictures and browsers without WebGL 2
  function paint2d(x, lists, u) {
    const css = (v, a) => 'rgba(' + (v & 255) + ',' + ((v >> 8) & 255) + ',' + ((v >> 16) & 255) + ',' + (a > 1 ? 1 : a).toFixed(3) + ')'; x.save(); x.lineJoin = 'round';
    const M = u && u.map; if (M && M.canvas && M.a > 0) { const k = M.r / M.range; x.save(); x.beginPath(); x.arc(M.x, M.y, M.r, 0, TAU); x.clip(); x.globalAlpha = M.a; x.translate(M.x, M.y); x.rotate(-M.turn); x.scale(k, k); for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { const px = ox - M.mx, py = oy - M.my; if (px < M.range && px > -256 - M.range && py < M.range && py > -256 - M.range) x.drawImage(M.canvas, px, py); } x.restore(); }
    // paint first, then the strokes; strokes of one manner in one path
    for (const pass of [0, 1]) for (const l of lists) {
      const f = l.f, U = l.u; let key = null, open = false; const end = () => { if (open) { x.stroke(); open = false; } };
      for (let j = 0; j < l.n; j++) {
        const i = j * N, code = Math.round(f[i + 5]), type = (code >> 2) & 7, fl = code >> 5, s = f[i + 10]; if ((type === STROKE ? 1 : 0) !== pass || fl & BREATH) continue;
        if (type === STROKE) {
          const lw = Math.max(0.5, f[i + 4] * 2), e = code & 3, q = U[i + 11] + '|' + s.toFixed(3) + '|' + lw.toFixed(2) + '|' + (e ? 1 : 0) + (fl & 8);
          if (q !== key) { end(); key = q; x.globalCompositeOperation = fl & 8 ? 'source-over' : 'lighter'; x.strokeStyle = css(U[i + 11], s); x.lineWidth = lw; x.lineCap = e ? 'square' : 'round'; x.beginPath(); open = true; }
          x.moveTo(f[i], f[i + 1]); x.lineTo(f[i + 2] + (f[i] === f[i + 2] && f[i + 1] === f[i + 3] ? 0.01 : 0), f[i + 3]); continue;
        }
        x.globalCompositeOperation = 'source-over'; x.fillStyle = css(U[i + 11], s); x.beginPath();
        if (type === TRI) { x.moveTo(f[i], f[i + 1]); x.lineTo(f[i + 2], f[i + 3]); x.lineTo(f[i + 6], f[i + 7]); x.closePath(); x.fill(); } else if (type === DISC) { x.ellipse(f[i], f[i + 1], Math.max(0, f[i + 2]), Math.max(0, f[i + 3]), 0, 0, TAU); x.fill(); }
        else if (type === BOX) { const h = f[i + 4] / 2; x.moveTo(f[i] + h, f[i + 1]); x.lineTo(f[i + 2] + h, f[i + 1]); x.lineTo(f[i + 2] - h, f[i + 3]); x.lineTo(f[i] - h, f[i + 3]); x.closePath(); x.fill(); }
        else if (type === IMAGE && u && u.gems) { const g = u.gems.height; x.globalAlpha = s; x.drawImage(u.gems, Math.round(f[i + 4]) * g, 0, g, g, f[i], f[i + 1], f[i + 2] - f[i], f[i + 3] - f[i + 1]); x.globalAlpha = 1; }
      }
      end();
    }
    x.restore();
  }
  SF.Ink = Ink; SF.Pen = Pen; SF.Pen.paint2d = paint2d; SF.Pen.STRIDE = N; SF.Pen.colour = colour;
})(typeof window !== 'undefined' ? window : globalThis);
