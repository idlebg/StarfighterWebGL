// sf_models_bigships.js — which big ship is which, and an older shipyard. The records of the original (demo/data/graphics_<SET>.js ships[32], ships[34]) have no names: SF.bigShipDesign finds the
// design by the size of the boxes, SF.bigShipShape gives boxes, guns, engines and launchers in cells. The models of these ships: sf_models_cruisers.js (cruisers), sf_models_space.js (the
// stations of space). What is still built here: SF.BigShipYard, the yard of the other craft (sf_models_craft.js), and HULK, the boxes of a record nobody has drawn, bevelled and dressed.
//   GALLOWS Earth, Ice 32 · LANCER Earth, Ice 34 · PIKE Earth2 32 · WHEEL Earth2 34 · CATAMARAN Chemical 32 · CITADEL Chemical 34 · TRIDENT Warrior 32 · RAMPART Warrior 34 ·
//   GANTRY Darkworld, Plastic 32 · HALO Darkworld, Plastic 34 · CROSSBOW Space 32
//
// Frame (as sf_bigship_view.js): cells, x to the side, y along the ship (nose -y), z up; box frame (bx, by, bz) is
// (-bx, by, bz) here, a model-frame point (lx, ly, lz) is (lx, -ly, lz). SF.MeshBuilder units: 16 a cell.
// SF.buildBigShip(rec, side, lite) -> { design, parts: 6 mesh builders by collision group, whole, engines, lamps }. invented look.
(function (root) {
  'use strict';
  const SF = root.SF, K = 16, P24 = 16777216, T = 1.25;             // T: cells per repeat of the plating
  const PARTS = 6;                                                  // collision groups 0..5; 0..4 can fly off (explode_ship)
  SF.BIGSHIP_PARTS = PARTS;

  // [r, g, b, a, emissive, rough, glass, texture] (sRGB); texture 3 = plating, 0 = plain
  const pl = (r, g, b, rough) => [r, g, b, 1, 0, rough || 0.46, 0, 3], flat = (r, g, b, rough) => [r, g, b, 1, 0, rough || 0.5, 0, 0], lit = (r, g, b, e) => [r, g, b, 1, e, 0.25, 0, 0];
  const PAL = {
    1: { main: pl(0.72, 0.72, 0.69), light: pl(0.86, 0.85, 0.80), sec: pl(0.37, 0.41, 0.44), dark: flat(0.085, 0.095, 0.11), deck: pl(0.27, 0.30, 0.33, 0.62), steel: flat(0.48, 0.50, 0.52, 0.32),
      band: pl(0.04, 0.47, 0.48), line: pl(0.88, 0.43, 0.10), win: lit(1.0, 0.86, 0.56, 1.9), glass: lit(0.62, 0.92, 1.0, 1.5), strip: lit(0.20, 0.95, 0.88, 1.9), nav: lit(0.25, 1.0, 0.88, 2.8), hot: lit(0.62, 0.95, 1.0, 3.4), hot2: lit(0.16, 0.62, 0.78, 1.5) },
    0: { main: pl(0.40, 0.355, 0.355), light: pl(0.54, 0.475, 0.455), sec: pl(0.215, 0.20, 0.22), dark: flat(0.05, 0.047, 0.055), deck: pl(0.15, 0.14, 0.15, 0.62), steel: flat(0.33, 0.31, 0.32, 0.30),
      band: pl(0.66, 0.055, 0.035), line: pl(0.76, 0.66, 0.48), win: lit(1.0, 0.44, 0.16, 1.7), glass: lit(1.0, 0.16, 0.06, 1.9), strip: lit(1.0, 0.13, 0.05, 2.0), nav: lit(1.0, 0.10, 0.05, 2.8), hot: lit(1.0, 0.47, 0.14, 3.4), hot2: lit(0.85, 0.13, 0.03, 1.5) },
  };
  // the far version has its bands floodlit (the shader takes 0.35 and up as light), so the side can be read against the sun
  const LIT = [PAL, [0, 1].map((q) => { const P = Object.assign({}, PAL[q]); for (const k of ['band', 'line']) { P[k] = P[k].slice(); P[k][4] = q ? 0.8 : 0.36; } return P; })];
  SF.BIGSHIP_LIGHT = { 1: [0.36, 0.86, 1.0], 0: [1.0, 0.24, 0.035] };          // engine light (linear), for the flames

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix = (a, b, k) => a + (b - a) * k, mix3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

  // ---- the shipyard: hull sections, and what is put on their faces
  class Yard {
    constructor(side, lite, seed) {
      this.friend = side === 1; this.pal = LIT[lite ? 1 : 0][side === 1 ? 1 : 0]; this.lite = !!lite; this.parts = []; for (let i = 0; i < PARTS; i++) this.parts.push(new SF.MeshBuilder());
      this.mb = this.parts[0]; this.sx = 1; this.R = SF.ag.mulberry32(seed || 7); this.nozzles = []; this.lamps = []; this.uo = 0; this.k = 1;
      // the edge of a section: how wide top and bottom are, between which heights the side stands upright
      this.cut = this.friend ? { ct: 0.74, cb: 0.72, s0: 0.27, s1: 0.72 } : { ct: 0.52, cb: 0.58, s0: 0.36, s1: 0.50 };
    }
    to(k) { this.mb = this.parts[k]; return this; }
    both(fn) { for (const s of [1, -1]) { this.sx = s; fn(s); } this.sx = 1; }
    pick(f, e) { return this.friend ? f : e; }
    // a triangle or a flat quad facing `hint`; nrm: a normal per corner (round things), k: brightness
    emit(m, pts, hint, k, nrm) {
      const q = typeof m === 'string' ? this.pal[m] : m, s = this.sx, n = pts.length, c = (a) => [-a[0] * s, a[2], a[1]], mb = this.mb;
      let p = pts.map((a) => { const v = c(a); return [v[0] * K, v[1] * K, v[2] * K]; }), N = nrm && nrm.map(c), g = n === 4 ? cross(sub(p[2], p[0]), sub(p[3], p[1])) : cross(sub(p[1], p[0]), sub(p[2], p[0]));
      if (len(g) < 1e-7) return;
      if (dot(g, c(hint)) < 0) { p = p.slice().reverse(); if (N) N = N.slice().reverse(); g = [-g[0], -g[1], -g[2]]; }
      g = unit(g); const X = Math.abs(g[0]), Y = Math.abs(g[1]), Z = Math.abs(g[2]), U = 1 / (K * T), b = (k || 1) * this.k, o = mb.verts.length / 16;
      for (let i = 0; i < n; i++) {
        const v = p[i], w = N ? unit(N[i]) : g, u0 = Y >= X && Y >= Z ? v[2] : X >= Z ? v[2] : v[0], v0 = Y >= X && Y >= Z ? v[0] : -v[1];
        mb.verts.push(v[0], v[1], v[2], w[0], w[1], w[2], u0 * U + this.uo, v0 * U + this.uo * 0.37, Math.min(1, q[0] * b), Math.min(1, q[1] * b), Math.min(1, q[2] * b), q[3], q[4], q[5], q[6], q[7]);
      }
      // (a quad may be a little twisted: split it so both halves face the normal)
      if (n === 3) mb.indices.push(o, o + 1, o + 2); else mb.indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    // ---- a hull lofted along an axis through eight-sided sections. ax 'y': rings [y, x0, x1, z0, z1, cut?] (hulls);
    // 'x': [x, y0, y1, z0, z1] (wings); 'z': [z, y0, y1, x0, x1] (sails). o: { m, bands: [[t0, t1, material]], caps: 1 start | 2 end }
    // Returns its faces; edge 1 is the top (z) face, 5 the bottom, 7 and 3 the sides (wing: 3 leading, 7 trailing edge)
    loft(ax, rs, o) {
      o = o || {}; this.uo = this.R();
      const at = (t, a, b) => (ax === 'y' ? [a, t, b] : ax === 'x' ? [t, a, b] : [b, a, t]);
      let R = rs.map((r) => {
        const [t, a0, a1, b0, b1] = r, q = Object.assign({}, this.cut, o.cut, r[5]), cx = (a0 + a1) / 2, ha = (a1 - a0) / 2, h = b1 - b0;
        return { t, m: null, p: [at(t, a1, b0 + h * q.s1), at(t, cx + ha * q.ct, b1), at(t, cx - ha * q.ct, b1), at(t, a0, b0 + h * q.s1), at(t, a0, b0 + h * q.s0), at(t, cx - ha * q.cb, b0), at(t, cx + ha * q.cb, b0), at(t, a1, b0 + h * q.s0)] };
      });
      const up = R[R.length - 1].t > R[0].t ? 1 : -1;
      const cutAt = (t) => { for (let i = 0; i < R.length; i++) { if (Math.abs(R[i].t - t) < 1e-4) return; if (i && (t - R[i - 1].t) * up > 0 && (R[i].t - t) * up > 0) { const k = (t - R[i - 1].t) / (R[i].t - R[i - 1].t); R.splice(i, 0, { t, p: R[i].p.map((v, j) => mix3(R[i - 1].p[j], v, k)) }); return; } } };
      if (o.bands) for (const b of o.bands) { cutAt(b[0]); cutAt(b[1]); }
      const F = [], mid = (r) => { const c = [0, 0, 0]; for (const v of r.p) for (let j = 0; j < 3; j++) c[j] += v[j] / 8; return c; };
      for (let i = 0; i + 1 < R.length; i++) {
        const A = R[i], B = R[i + 1], tm = (A.t + B.t) / 2, C = mix3(mid(A), mid(B), 0.5), row = []; let m = o.m || 'main', band = false;
        if (o.bands) for (const b of o.bands) if (tm > Math.min(b[0], b[1]) && tm < Math.max(b[0], b[1])) { m = b[2]; band = true; }
        for (let e = 0; e < 8; e++) {
          const a = A.p[e], b = A.p[(e + 1) & 7], c = B.p[(e + 1) & 7], d = B.p[e], f = [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4], hint = sub(f, C);
          let n = unit(cross(sub(c, a), sub(d, b))); if (dot(n, hint) < 0) n = [-n[0], -n[1], -n[2]];
          this.emit(o.under && e === 5 ? o.under : m, [a, b, c, d], hint, ax !== 'z' && e >= 4 && e <= 6 ? 0.86 : 1);
          row.push({ a, b, c, d, n, lu: (len(sub(d, a)) + len(sub(c, b))) / 2, lv: (len(sub(b, a)) + len(sub(c, d))) / 2, band });
        }
        F.push(row);
      }
      for (const [r, q, on] of [[R[0], R[1], 1], [R[R.length - 1], R[R.length - 2], 2]]) {
        if (!((o.caps === undefined ? 3 : o.caps) & on)) continue;
        const c = mid(r), h = sub(c, mid(q)); for (let e = 0; e < 8; e++) this.emit(o.cap || o.m || 'main', [c, r.p[e], r.p[(e + 1) & 7]], h, 0.9);
        // a blunt end is not left bare: a ribbed hatch, a lamp strip under it
        const f = { a: r.p[6], b: r.p[1], c: r.p[2], d: r.p[5], n: unit(h) }; f.lu = (len(sub(f.d, f.a)) + len(sub(f.c, f.b))) / 2; f.lv = (len(sub(f.b, f.a)) + len(sub(f.c, f.d))) / 2;
        if (this.lite || ax !== 'y' || f.lu < 0.24 || f.lv < 0.14) continue;
        this.slab(f, 0.12, 0.88, 0.30, 0.86, 0.022, 'sec', 1, 0.05); for (let i = 0, k = Math.max(3, Math.round(f.lu / 0.075)); i < k; i++) this.slab(f, 0.17 + (i + 0.18) / k * 0.66, 0.17 + (i + 0.82) / k * 0.66, 0.38, 0.78, 0.030, 'dark'); this.slab(f, 0.20, 0.80, 0.14, 0.21, 0.008, 'strip');
      }
      return F;
    }
    hull(rs, o) { return this.loft('y', rs.map((r) => [r[0], -r[1], r[1], r[2], r[3], r[4]]), o); }       // symmetrical: [y, half width, z0, z1]
    // ---- on a face: u along the loft, v across, 0..1; heights in cells
    on(f, u, v, h) { const p = mix3(mix3(f.a, f.b, v), mix3(f.d, f.c, v), u); return h ? add(p, f.n, h) : p; }
    slab(f, u0, u1, v0, v1, h, m, k, inset) {
      const i = inset || 0, B = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], du = (u1 - u0) * i, dv = (v1 - v0) * i, U = [[u0 + du, v0 + dv], [u1 - du, v0 + dv], [u1 - du, v1 - dv], [u0 + du, v1 - dv]].map((q) => this.on(f, q[0], q[1], h));
      this.emit(m, U, f.n, k); if (h < 0.009) return;
      const c = this.on(f, (u0 + u1) / 2, (v0 + v1) / 2, h / 2), L = B.map((q) => this.on(f, q[0], q[1], -0.004));
      for (let j = 0; j < 4; j++) { const a = L[j], b = L[(j + 1) & 3]; this.emit(m, [a, b, U[(j + 1) & 3], U[j]], sub(mix3(a, b, 0.5), c), (k || 1) * 0.86); }
    }
    // rows of windows; whole runs of them are lit or dark
    windows(f, o) {
      if (this.lite || f.band) return; o = o || {};
      const p = o.pitch || 0.072, w = (o.w || 0.044) / f.lu, h = (o.h || 0.024) / f.lv, rows = o.rows || 1, u0 = o.u0 === undefined ? 0.06 : o.u0, u1 = o.u1 === undefined ? 0.94 : o.u1, v0 = o.v0 === undefined ? 0.2 : o.v0, v1 = o.v1 === undefined ? 0.8 : o.v1;
      const n = Math.floor((u1 - u0) * f.lu / p); if (n < 1) return;
      for (let r = 0; r < rows; r++) {
        const v = rows > 1 ? mix(v0, v1, r / (rows - 1)) : (v0 + v1) / 2; let run = 0, on = true;
        for (let i = 0; i < n; i++) {
          if (run-- <= 0) { run = 1 + Math.floor(this.R() * 5); on = this.R() < (o.p || 0.66); }
          const u = u0 + (i + 0.5) / n * (u1 - u0); this.slab(f, u - w / 2, u + w / 2, v - h / 2, v + h / 2, 0.0075, on ? o.m || 'win' : 'dark', on ? 0.62 + 0.4 * this.R() : 1);
        }
      }
    }
    // armour plates of uneven size, a few of them darker or lighter
    plates(f, d) {
      if (this.lite || f.band) return; const n = f.lu * f.lv * d, m = Math.floor(n) + (this.R() < n % 1 ? 1 : 0);
      for (let i = 0; i < m; i++) {
        const su = Math.min(0.9, (0.10 + this.R() * 0.30) / f.lu), sv = Math.min(0.86, (0.07 + this.R() * 0.17) / f.lv), u = 0.03 + this.R() * (0.94 - su), v = 0.05 + this.R() * (0.90 - sv), r = this.R();
        this.slab(f, u, u + su, v, v + sv, 0.010 + 0.0016 * (i % 7), r < 0.68 ? 'main' : r < 0.90 ? 'sec' : 'light', 0.84 + this.R() * 0.22, 0.07);
      }
    }
    // clutter: boxes, conduits
    clutter(f, d, hm) {
      if (this.lite || f.band) return; const n = f.lu * f.lv * d, m = Math.floor(n) + (this.R() < n % 1 ? 1 : 0), H = hm || 0.05;
      for (let i = 0; i < m; i++) {
        const pipe = this.R() < 0.4, su = (pipe ? 0.18 + this.R() * 0.4 : 0.03 + this.R() * 0.10) / f.lu, sv = (pipe ? 0.014 : 0.03 + this.R() * 0.07) / f.lv; if (su > 0.9 || sv > 0.8) continue;
        const u = 0.04 + this.R() * (0.92 - su), v = 0.08 + this.R() * (0.84 - sv); this.slab(f, u, u + su, v, v + sv, pipe ? 0.016 : H * (0.4 + 0.6 * this.R()), pipe ? 'steel' : this.R() < 0.6 ? 'sec' : 'main', 0.8 + this.R() * 0.3, pipe ? 0 : 0.10);
      }
    }
    // a dark recess with ribs; hot: light in it
    vent(f, u0, u1, v0, v1, hot) {
      this.slab(f, u0, u1, v0, v1, 0.0075, hot ? 'hot2' : 'dark'); if (this.lite) return; const n = Math.max(2, Math.round((u1 - u0) * f.lu / 0.07));
      for (let i = 0; i <= n; i++) { const u = mix(u0, u1, i / n), w = 0.012 / f.lu; this.slab(f, u - w, u + w, v0 - 0.01, v1 + 0.01, 0.022, 'sec'); }
    }
    // the usual dress of a hull: p plates and c clutter per square cell, w window rows on the sides (edges 3 and 7)
    dress(F, o) {
      o = o || {}; for (const row of F) for (let e = 0; e < 8; e++) {
        const f = row[e]; if (f.lu * f.lv < 0.012) continue;
        this.plates(f, o.p === undefined ? 7 : o.p); if (o.c && (o.ce || [1]).includes(e)) this.clutter(f, o.c, o.h);
        if (o.w && (e === 3 || e === 7) && f.lu > 0.2) this.windows(f, { rows: o.w, p: o.lit, v0: o.v0, v1: o.v1 });
      }
      return F;
    }
    // ---- round things. from A to B, radius r0 -> r1
    cyl(m, A, B, r0, r1, seg, o) {
      o = o || {}; const ax = unit(sub(B, A)), e = Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], u = unit(cross(ax, e)), v = cross(ax, u); seg = this.lite ? Math.max(5, Math.round((seg || 10) * 0.5)) : seg || 10; if (o.seg) seg = o.seg;
      const pt = (C, r, a) => add(add(C, u, Math.cos(a) * r), v, Math.sin(a) * r), ph = o.turn || 0, sl = (r0 - r1) / (len(sub(B, A)) || 1), io = o.inside ? -1 : 1;
      for (let i = 0; i < seg; i++) {
        const a = ph + i / seg * Math.PI * 2, b = ph + (i + 1) / seg * Math.PI * 2, n = (t) => { const d = add(add([0, 0, 0], u, Math.cos(t)), v, Math.sin(t)); return add(add([0, 0, 0], d, io), ax, sl * io); }, c = (a + b) / 2, q = [pt(A, r0, a), pt(A, r0, b), pt(B, r1, b), pt(B, r1, a)];
        if (r1 < 1e-4) this.emit(m, q.slice(0, 3), n(c), o.k, o.hard ? null : [n(a), n(b), n(c)]); else this.emit(m, q, n(c), o.k, o.hard ? null : [n(a), n(b), n(b), n(a)]);
        if (o.caps !== 0) { if (r0 > 1e-4 && (o.caps === undefined || o.caps & 1)) this.emit(m, [A, pt(A, r0, a), pt(A, r0, b)], [-ax[0], -ax[1], -ax[2]], o.k); if (r1 > 1e-4 && (o.caps === undefined || o.caps & 2)) this.emit(m, [B, pt(B, r1, a), pt(B, r1, b)], ax, o.k); }
      }
    }
    dome(m, C, up, r, sq, k) {
      const la = this.lite ? 2 : 4; let p = 0; for (let i = 0; i < la; i++) { const a = i / la * Math.PI / 2, b = (i + 1) / la * Math.PI / 2, q = r * (sq || 1); this.cyl(m, add(C, up, Math.sin(a) * q), add(C, up, Math.sin(b) * q), Math.cos(a) * r, Math.max(0, Math.cos(b) * r - 1e-6), 12, { caps: 0, k }); p = b; } return p;
    }
    // a box in a frame { o, r, f, u } (right, forward, up)
    fbox(F, x0, x1, y0, y1, z0, z1, m, ty, tx, k) {
      const a = tx || 0, b = ty || 0, at = (x, y, z) => add(add(add(F.o, F.r, x), F.f, y), F.u, z), B = [at(x0, y0, z0), at(x1, y0, z0), at(x1, y1, z0), at(x0, y1, z0)], U = [at(x0 + a, y0 + b, z1), at(x1 - a, y0 + b, z1), at(x1 - a, y1 - b, z1), at(x0 + a, y1 - b, z1)], c = at((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      this.emit(m, U, F.u, k); this.emit(m, B, [-F.u[0], -F.u[1], -F.u[2]], k); for (let j = 0; j < 4; j++) { const p = B[j], q = B[(j + 1) & 3]; this.emit(m, [p, q, U[(j + 1) & 3], U[j]], sub(mix3(p, q, 0.5), c), k); }
    }
    box(x0, y0, z0, x1, y1, z1, m, tx, ty, k) { this.fbox({ o: [0, 0, 0], r: [1, 0, 0], f: [0, 1, 0], u: [0, 0, 1] }, x0, x1, y0, y1, z0, z1, m, ty, tx, k); }
    frame(o, up, fwd) { const u = unit(up), r = unit(cross(fwd, u)); return { o, u, r, f: cross(u, r) }; }
    // a gun turret: ring, housing, two barrels. o: its foot on the hull; s: about its width in cells
    turret(o, up, fwd, s, el) {
      const F = this.frame(o, up, fwd), at = (x, y, z) => add(add(add(F.o, F.r, x * s), F.f, y * s), F.u, z * s);
      this.cyl('sec', at(0, 0, -0.10), at(0, 0, 0.13), 0.50 * s, 0.46 * s, 12); this.cyl('dark', at(0, 0, 0.13), at(0, 0, 0.19), 0.40 * s, 0.40 * s, 12);
      if (this.friend) { this.fbox(F, -0.40 * s, 0.40 * s, -0.42 * s, 0.34 * s, 0.17 * s, 0.56 * s, 'main', 0.10 * s, 0.09 * s); this.fbox(F, -0.34 * s, 0.34 * s, -0.30 * s, -0.14 * s, 0.555 * s, 0.585 * s, 'band'); }
      else { this.fbox(F, -0.44 * s, 0.44 * s, -0.46 * s, 0.44 * s, 0.17 * s, 0.50 * s, 'main', 0.20 * s, 0.17 * s); this.fbox(F, -0.06 * s, 0.06 * s, -0.36 * s, 0.20 * s, 0.49 * s, 0.60 * s, 'band', 0.10 * s, 0.03 * s); }
      this.fbox(F, -0.30 * s, 0.30 * s, 0.30 * s, 0.46 * s, 0.24 * s, 0.46 * s, 'dark', 0.02 * s);
      const e = el === undefined ? 0.10 : el; for (const x of [-0.18, 0.18]) { this.cyl('steel', at(x, 0.36, 0.35), at(x, 1.24, 0.35 + e), 0.062 * s, 0.046 * s, 7); if (!this.lite) this.cyl('dark', at(x, 1.16, 0.35 + e * 0.92), at(x, 1.33, 0.35 + e * 1.1), 0.075 * s, 0.075 * s, 7); }
    }
    // an engine that ends at (x, y, z), looking to the rear
    engine(x, y, z, r, L, m) {
      const h = !this.friend, seg = h ? 6 : this.lite ? 8 : 18, o = { seg, caps: 0, hard: h, turn: h ? 0 : 0 }, l = L || r * 1.6; this.nozzles.push([x * this.sx, y, z, r]);
      const C = (k) => [x, y - l * k, z];
      this.cyl(m || 'sec', C(1), C(0.55), r * 0.94, r * 1.10, 0, o); this.cyl('band', C(0.55), C(0.42), r * 1.13, r * 1.13, 0, Object.assign({}, o, { caps: 3 })); this.cyl('steel', C(0.42), C(0), r * 1.08, r * 0.92, 0, o);
      this.cyl('dark', C(0), C(0.40), r * 0.90, r * 0.72, 0, Object.assign({}, o, { inside: true })); this.cyl('hot2', C(0.36), C(0.33), r * 0.76, r * 0.74, 0, Object.assign({}, o, { caps: 2 })); this.cyl('hot', C(0.33), C(0.29), r * 0.56, r * 0.50, 0, Object.assign({}, o, { caps: 2 }));
      this.cyl('dark', C(0), C(0.001), r * 0.92, r * 0.90, 0, Object.assign({}, o, { caps: 0 }));
      if (this.lite) return; const w = r * 0.035; for (const [ax, az] of h ? [[1, 0], [0.5, 0.866], [-0.5, 0.866]] : [[1, 0], [0, 1]]) { const F = { o: C(0.16), r: [ax, 0, az], f: [0, 1, 0], u: [-az, 0, ax] }; this.fbox(F, -r * 0.86, r * 0.86, -l * 0.07, l * 0.07, -w, w, 'dark'); }
    }
    // a glowing slot in a rear wall at y, behind upright bars
    grille(x0, z0, x1, z1, y) {
      const n = Math.max(2, Math.round((x1 - x0) / 0.055)), w = (x1 - x0) / n; this.box(x0 - 0.03, y - 0.05, z0 - 0.03, x1 + 0.03, y, z1 + 0.03, 'dark'); this.box(x0, y - 0.01, z0, x1, y + 0.004, z1, 'hot2');
      if (!this.lite) for (let i = 1; i < n; i++) this.box(x0 + i * w - w * 0.20, y - 0.01, z0 - 0.015, x0 + i * w + w * 0.20, y + 0.02, z1 + 0.015, 'dark');
    }
    lamp(x, y, z, s) { const q = s || 0.018; this.box(x - q, y - q * 1.5, z - q, x + q, y + q * 1.5, z + q, 'nav'); this.lamps.push([x * this.sx, y, z]); }
    mast(x, y, z0, z1, r) { this.cyl('steel', [x, y, z0], [x, y, z1], r || 0.018, (r || 0.018) * 0.4, 6); }
    // friend: a dish and a dome; enemy: a rake of blades
    sensors(x, y, z, s, dn) {
      const u = dn ? -1 : 1;
      if (this.friend) { this.cyl('sec', [x, y, z], [x, y, z + u * 0.12 * s], 0.05 * s, 0.03 * s, 8); this.cyl('light', [x, y - 0.02 * s, z + u * 0.16 * s], [x, y - 0.10 * s, z + u * 0.24 * s], 0.04 * s, 0.20 * s, 14, { caps: 1 }); this.cyl('sec', [x, y - 0.095 * s, z + u * 0.235 * s], [x, y - 0.03 * s, z + u * 0.17 * s], 0.18 * s, 0.03 * s, 14, { caps: 0, inside: true }); this.dome('light', [x, y + 0.26 * s, z], [0, 0, u], 0.13 * s, 0.8); }
      else for (const d of [-0.16, 0, 0.16]) this.loft('z', [[z, y - 0.10 * s, y + 0.22 * s, x + d * s - 0.018 * s, x + d * s + 0.018 * s], [z + u * (0.46 - Math.abs(d)) * s, y + 0.20 * s, y + 0.30 * s, x + d * s - 0.005, x + d * s + 0.005]], { m: 'sec' });
    }
    // missile cells in the deck round (x, y, z): nx by ny
    cells(x, y, z, nx, ny, s) {
      const w = s || 0.10; this.box(x - nx * w / 2 - 0.03, y - ny * w / 2 - 0.03, z - 0.03, x + nx * w / 2 + 0.03, y + ny * w / 2 + 0.03, z + 0.022, 'sec', 0.012, 0.012);
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const a = x + (i - nx / 2 + 0.5) * w, b = y + (j - ny / 2 + 0.5) * w, h = w * 0.36; this.box(a - h, b - h, z + 0.016, a + h, b + h, z + 0.030, (i * 7 + j * 3) % 5 === 0 ? 'line' : 'dark', 0.004, 0.004); }
    }
    // soot round the nozzles and a slow unevenness over the whole hull; the parts and the whole ship
    finish() {
      const h3 = (a, b, c) => { let q = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return q - Math.floor(q); };
      const noise = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t), a = f(x - i), b = f(y - j), c = f(z - k); let s = 0; for (let q = 0; q < 8; q++) s += h3(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2)) * (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? c : 1 - c); return s; };
      for (const mb of this.parts) for (let i = 0, V = mb.verts; i < V.length; i += 16) {
        if (V[i + 12] >= 0.35) continue; const x = -V[i] / K, z = V[i + 1] / K, y = V[i + 2] / K; let k = 0.84 + 0.30 * noise(x * 1.7 + 9, y * 1.7 + 9, z * 1.7 + 9);
        for (const n of this.nozzles) { const d = Math.hypot(x - n[0], z - n[2]), b = n[1] - y; if (d < n[3] * 2.6 && b < n[3] * 4.5) k *= 1 - 0.55 * (1 - d / (n[3] * 2.6)) * Math.max(0, 1 - Math.max(0, b) / (n[3] * 4.5)); }
        for (let j = 8; j < 11; j++) V[i + j] = Math.min(1, V[i + j] * k);
      }
      const whole = new SF.MeshBuilder(); for (const mb of this.parts) { const o = whole.verts.length / 16; for (const v of mb.verts) whole.verts.push(v); for (const i of mb.indices) whole.indices.push(i + o); }
      return { parts: this.parts, whole, engines: this.nozzles, lamps: this.lamps };
    }
  }

  // ---- the designs. y: the shipyard; the numbers are the boxes of the record (cells)
  const DESIGN = {
    // any record without a design: its boxes, bevelled and dressed
    HULK(y, rec) {
      for (const b of rec.boxes) {
        if (b[0] === 1) continue; const c = cells(b); if (c.x1 - c.x0 < 0.02 || c.y1 - c.y0 < 0.02 || c.z1 - c.z0 < 0.02) continue;
        y.to(Math.min(PARTS - 1, b[2] || 0)); const i = Math.min(0.12, (c.y1 - c.y0) * 0.2), q = (d) => [c.x0 + d, c.x1 - d, c.z0 + d * 0.6, c.z1 - d * 0.6], d = Math.min(0.08, (c.x1 - c.x0) * 0.2, (c.z1 - c.z0) * 0.3);
        y.dress(y.loft('y', [[c.y0, ...q(d)], [c.y0 + i, ...q(0)], [c.y1 - i, ...q(0)], [c.y1, ...q(d)]]), { p: 7, c: 7, w: 1 });
      }
      const s = SF.bigShipShape(rec); y.to(0); for (const e of s.engines) y.engine(e.x, e.y + 0.04, e.z, 0.16, 0.26); for (const g of s.guns) y.turret([g.x, g.y, g.z], [0, 0, 1], [0, -1, 0], 0.22);
    },
  };

  const cells = (b) => ({ x0: Math.min(-b[4], -b[7]) / P24, x1: Math.max(-b[4], -b[7]) / P24, y0: Math.min(b[5], b[8]) / P24, y1: Math.max(b[5], b[8]) / P24, z0: Math.min(b[6], b[9]) / P24, z1: Math.max(b[6], b[9]) / P24 });
  // the record in this file's frame: boxes, their extent, guns, engines, launchers
  SF.bigShipShape = function (rec) {
    const boxes = ((rec && rec.boxes) || []).filter((b) => b[0] !== 1).map(cells), c = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 }, p = (q) => ({ x: q[0] / P24, y: -q[1] / P24, z: q[2] / P24 });
    for (const b of boxes) for (const k in c) c[k] = k[1] === '0' ? Math.min(c[k], b[k]) : Math.max(c[k], b[k]);
    return { boxes, c, guns: ((rec && rec.lasers) || []).map(p), engines: ((rec && rec.thrusters) || []).map(p), missiles: ((rec && rec.missiles) || []).map(p) };
  };
  // which design a record gets: by the size of its boxes (width, length, height in tenths of a cell; a record has no name)
  const BY_SIZE = { '65 60 27': 'GALLOWS', '30 53 21': 'LANCER', '17 47 10': 'PIKE', '40 3 40': 'WHEEL', '18 49 7': 'CATAMARAN', '89 89 107': 'CITADEL', '30 44 21': 'TRIDENT', '55 40 20': 'RAMPART', '60 39 19': 'GANTRY', '37 54 18': 'HALO', '50 45 18': 'CROSSBOW' };
  SF.bigShipDesign = function (rec) {
    const c = SF.bigShipShape(rec).c, w = [c.x1 - c.x0, c.y1 - c.y0, c.z1 - c.z0].map((v) => v * 10);
    for (const k in BY_SIZE) { const s = k.split(' ').map(Number); if (s.every((v, i) => Math.abs(v - w[i]) < 0.8)) return BY_SIZE[k]; }
    return 'HULK';
  };
  SF.buildBigShip = function (rec, side, lite) {
    const name = SF.bigShipDesign(rec), y = new Yard(side, lite, 11 + name.length * 97 + name.charCodeAt(0)); (DESIGN[name] || DESIGN.HULK)(y, rec);
    return Object.assign({ design: DESIGN[name] ? name : 'HULK', side: side === 1 ? 1 : 0 }, y.finish());
  };
  SF.BigShipYard = Yard;                                             // the kit, for the other craft (sf_craft_view.js)
})(typeof window !== 'undefined' ? window : globalThis);
