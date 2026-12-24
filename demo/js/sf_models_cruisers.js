// sf_models_cruisers.js — the cruisers: big ships of type 32 and 34 of every world (all but the stations of space, sf_models_space.js), built from the kit (sf_kit.js) with the
// mothership's tools (SF.shipyard, sf_models_mother.js). invented look, our own designs; what is the original's are the collision boxes, gun, engine and missile points of the ships
// record (demo/data/graphics_<SET>.js): every design stands on the boxes of its record (C45), engines on the engine points, turrets on the gun points.
//
//   SF.buildCruiser(rec, { side, lod, miss, torn, only })  ->  { design, side, parts, whole, engines, turrets, ends, fires }
//      parts      six MeshBuilders, one for each collision group: whole she is all of them (whole: one builder with everything), broken each flies off by itself (Explosion.c); torn: with
//                 the machinery one sees where it broke off
//      engines    [x, y, z, r] of the nozzles, where the flames start      turrets  [{ at, up, r, group, gun }]: guns that turn, drawn by the view (SF.buildCruiserGun: head and barrels)
//      ends       [x, y, z] of the lamps one sees from afar                 fires    decks that burn when she is hurt      loose: the record has one group only, but the parts are ours
//   SF.cruiserSteps(rec, o): the same as a generator in small steps, for SF.workshop.      SF.cruiserDesign(rec): the name, found by the size of the boxes (sf_models_bigships.js)
//
// Frame: metres, 16 a cell. x right, y up, z to the rear (nose -z). The side makes paint and edges, not the type (fleets can be swapped, a friend can turn):
//   side 1, ours:   white plates with broad bevels, blue bands, a thin orange line, round nozzles with blue light, warm windows, domes and dishes
//   side 0, theirs: black iron with edges like knives, blood-red wings and bows, six-sided nozzles with ember light, red slits, blades
// LAMP BYTES read by sf_cruiser_skin.js only: HEAT + 0..15 metal as hot as the engine of this ship is now; EMBER + 0..15 what glows in a wound; LOST, LOST + 1 a plate that is gone at a third, at two thirds of the damage.
(function (SF) {
  'use strict';
  const P24 = 16777216, PARTS = 6, HEAT = 144, EMBER = 160, LOST = 190, { oct, face, hull, cap, flank, bake } = SF.shipyard;
  const LOOK = [
    { base: 'foe', hull: [0.205, 0.195, 0.206], hull2: [0.105, 0.100, 0.110], dark: [0.055, 0.053, 0.060], band: [0.50, 0.028, 0.022], line: [0.74, 0.15, 0.03], iron: [0.23, 0.22, 0.23], steel: [0.42, 0.40, 0.40], light: [1.0, 0.24, 0.07], window: [1.0, 0.36, 0.13] },
    { base: 'friend', hull: [0.80, 0.81, 0.815], hull2: [0.42, 0.455, 0.505], dark: [0.12, 0.14, 0.17], band: [0.045, 0.27, 0.62], line: [0.90, 0.40, 0.07], light: [0.74, 0.89, 1.0] }];
  const SKIN = [{ size: 3.4, mix: { vent: 0.05, hatch: 0.06, bay: 0.05, inset: 0.12 }, vary: 0.34, tight: true }, { size: 4.4, mix: { vent: 0.02, hatch: 0.05, bay: 0.015, inset: 0.07 }, vary: 0.07, tight: true }], CORE = [0.10, 0.09, 0.09];

  // ================================================================ the dock: one ship on her boxes
  class Dock {
    constructor(rec, side, o) {
      this.rec = rec; this.side = side === 1 ? 1 : 0; this.F = this.side === 0; this.o = o; this.kits = []; this.engines = []; this.turrets = []; this.ends = []; this.fires = []; const n = o.seed || 7;
      for (let g = 0; g < PARTS; g++) { const mb = Object.assign(new SF.MeshBuilder(o.lod), { miss: o.miss }), k = SF.kit(mb, { look: LOOK[this.side], seed: n * 10 + g, age: this.F ? 0.5 : 0.3 }); k.group = g; this.kits.push(k); }
      this.lod = this.kits[0].lod; this.near = this.lod < 2; this.fine = this.lod === 0; const m = (b, a) => [Math.min(b[4 + a], b[7 + a]) / P24 * 16, Math.max(b[4 + a], b[7 + a]) / P24 * 16];
      this.boxes = rec.boxes.filter((b) => b[0] !== 1).map((b) => ({ g: Math.min(PARTS - 1, b[2] || 0), x: m(b, 0), y: m(b, 2), z: m(b, 1) }));
      const p = (q) => [-q[0] / P24 * 16, q[2] / P24 * 16, -q[1] / P24 * 16]; this.gunAt = (rec.lasers || []).map(p); this.engineAt = (rec.thrusters || []).map(p);
    }
    // the builder of the collision group a place belongs to
    k(x, y, z) { let best = 1e9, g = 0; for (const b of this.boxes) { const f = (r, v) => Math.max(r[0] - v, 0, v - r[1]), d = Math.hypot(f(b.x, x), f(b.y, y), f(b.z, z)); if (d < best - 1e-6) { best = d; g = b.g; } } return this.kits[g]; }
    // a record with one collision group breaks as one piece (the original); the view lets our pieces of it drift apart. n: 1 .. 5
    piece(n) { this.loose = true; return this.kits[n]; }
    // the cross section of a body: ours an eight-sided one, theirs with an edge like a knife at half height. Same eight points as oct(): 0 lower right, 1 right, 2 upper right, 3 top .. 7 below
    sec(w, h, y, x, q) {
      const F = this.F, a = q && q.a !== undefined ? q.a : F ? 0.60 : 0.72, b = q && q.b !== undefined ? q.b : F ? 0.66 : 0.76, lo = q && q.lo !== undefined ? q.lo : F ? -0.22 : -0.52, hi = q && q.hi !== undefined ? q.hi : F ? 0.10 : 0.52; x = x || 0; y = y || 0;
      return [[x + a * w, y - h], [x + w, y + lo * h], [x + w, y + hi * h], [x + b * w, y + h], [x - b * w, y + h], [x - w, y + hi * h], [x - w, y + lo * h], [x - a * w, y - h]];
    }
    // a body along z: S = [[z, half width, half height, y, options of the stretch behind it], ...]. o: x its middle line, ends [front, rear] false = open, 'torn' = something breaks off there; q: the section
    body(k, S, o) {
      o = o || {}; const x = o.x || 0, L = S.map((s) => [s[0], this.sec(s[1], s[2], s[3], x + ((s[4] || {}).x || 0), o.q), Object.assign({}, s[4])]); hull(k, L, Object.assign({ bead: 'fine', beadMat: 'hull2', r: 0.12 }, SKIN[this.side], o)); this.close(k, L, o.ends); return this;
    }
    close(k, L, ends) { [0, 1].forEach((e) => { const w = ends ? ends[e] : true, q = L[e ? L.length - 1 : 0]; if (w === false) return; if (w === 'torn') { if (this.o.torn) this.tear(k, q[1], q[0], !!e); else if (this.lod < 3) cap(k, q[1], q[0], !!e, 'machine', 0.7); } else this.plate(k, q[1], q[0], !!e); }); }
    // the closed end of a body: a plate, a dark field in it with a rim
    plate(k, P, z, back) {
      cap(k, P, z, back, this.near ? 'hull2' : 'dark'); if (!this.near) return this; const n = P.length, x = P.reduce((a, p) => a + p[0], 0) / n, y = P.reduce((a, p) => a + p[1], 0) / n, d = back ? 1 : -1, in_ = (f) => P.map((p) => [x + (p[0] - x) * f, y + (p[1] - y) * f]), A = in_(0.84), B = in_(0.80); if (Math.abs(P[1][0] - x) < 1.4) return this;
      cap(k, B, z + d * 0.05, back, 'dark'); k.mat('steel', 0.8); for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = [A[i][0], A[i][1], z + d * 0.03], b = [A[j][0], A[j][1], z + d * 0.03], c = [B[j][0], B[j][1], z + d * 0.16], e = [B[i][0], B[i][1], z + d * 0.16]; if (back) k._q(a, b, c, e); else k._q(b, a, e, c); }
      return this;
    }
    // a wing away from the middle line: S = [[x, front edge z0, rear edge z1, lower y0, upper y1, options], ...], s = side
    wing(k, s, S, o) {
      const F = this.F, L = S.map((q) => {
        const [x, z0, z1, y0, y1] = q, t = y1 - y0, m = y0 + t * 0.5, c = z1 - z0, f = F ? Math.min(c * 0.32, 7) : Math.min(c * 0.18, 3.4), r = Math.min(c * 0.12, 2.2), e = F ? 0.05 : 0.24, P = [[z0, m - e * t], [z0, m + e * t], [z0 + f, y1], [z1 - r, y1], [z1, m + 0.2 * t], [z1, m - 0.2 * t], [z1 - r, y0], [z0 + f, y0]].map((p) => [s > 0 ? -p[0] : p[0], p[1]]);
        return [x, s > 0 ? P : P.reverse(), Object.assign({}, q[5])];
      });
      k.on([0, 0, 0], s > 0 ? '+x' : '-x', () => { hull(k, L, Object.assign({ bead: 'fine', beadMat: 'hull2', r: 0.10 }, SKIN[this.side], o)); this.close(k, L, (o && o.ends) || ['torn', true]); }); return this;
    }
    // a column along y: S = [[y, half width, front z, rear z, options], ...]: a mast, a sail, a neck. Front and rear edge sharp. o.x: its middle line
    sail(k, S, o) {
      const F = this.F, x = (o && o.x) || 0, L = S.map((q) => { const [y, w, z0, z1] = q, c = z1 - z0, f = Math.min(c * (F ? 0.4 : 0.26), 6), e = F ? 0.06 : 0.34, r = Math.min(c * 0.2, 3); return [y, [[-e * w, -z0], [-w, -z0 - f], [-w, -z1 + r], [-0.4 * w, -z1], [0.4 * w, -z1], [w, -z1 + r], [w, -z0 - f], [e * w, -z0]].map((p) => [p[0] + x, p[1]]), Object.assign({}, q[4])]; });
      k.on([0, 0, 0], '+y', () => { hull(k, L, Object.assign({ bead: 'fine', beadMat: 'hull2', r: 0.10 }, SKIN[this.side], o)); this.close(k, L, (o && o.ends) || [false, false]); }); return this;
    }
    // where a part broke off: machinery, a ragged rim that still glows
    tear(k, P, z, back) {
      const n = P.length, mid = [P.reduce((s, p) => s + p[0], 0) / n, P.reduce((s, p) => s + p[1], 0) / n], d = back ? 1 : -1, R = k.rng(z, n, mid[0]), mb = k.mb, was = mb.lamp; cap(k, P.map((p) => [mid[0] + (p[0] - mid[0]) * 0.9, mid[1] + (p[1] - mid[1]) * 0.9]), z - d * 0.8, back, 'machine', 0.6);
      for (let i = 0; i < n; i++) {
        const a = P[i], b = P[(i + 1) % n], N = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.2)); for (let j = 0; j < N; j++) {
          const u = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], p = u(j / N), q = u((j + 1) / N), m = u((j + 0.2 + 0.6 * R()) / N), h = 0.5 + 2.2 * R() * R(), A = [p[0], p[1], z], B = [q[0], q[1], z], C = [m[0], m[1], z + d * h], T = back ? [A, B, C] : [B, A, C];
          k.mat('machine', 0.5); mb.addTriangle(...T); mb.addTriangle(T[1], T[0], T[2]); mb.lamp = EMBER + 9; mb.setMaterial(CORE[0], CORE[1], CORE[2], 1, 1, 0.5, 0, 0); const w = (v) => [mid[0] + (v[0] - mid[0]) * 0.93, mid[1] + (v[1] - mid[1]) * 0.93, z - d * 0.6]; if (back) k._q(w(A), w(B), B, A); else k._q(w(B), w(A), A, B); mb.lamp = was;
        }
      }
      if (this.near) { mb.lamp = EMBER + 12; mb.setMaterial(CORE[0], CORE[1], CORE[2], 1, 1, 0.5, 0, 0); for (let i = 0; i < 5; i++) { const t = 0.75 * Math.sqrt(R()), g = R() * 6.28, r = 0.3 + 0.5 * R(), e = P[1][0] - mid[0], f = P[3][1] - mid[1]; k.box(mid[0] + t * e * Math.cos(g) - r, mid[1] + t * f * Math.sin(g) - 0.12, z - 0.7, mid[0] + t * e * Math.cos(g) + r, mid[1] + t * f * Math.sin(g) + 0.12, z + d * 0.6 * R()); } mb.lamp = was; }
      return this;
    }
    // a flat blade or fin through the points P, t thick
    fin(k, P, t, m) {
      if (!k.see(2.4)) return this; const a = P[0], b = P[1], c = P[2], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...N) || 1, off = (h) => P.map((p) => [0, 1, 2].map((i) => p[i] + N[i] / l * h));
      k.wedge(off(-t / 2), off(t / 2), m || 'hull2'); return this;
    }
    // ---- an engine: its housing is somebody else's; ring, bell and throat glow with the heat of this very ship
    engine(k, x, y, z, r, L) {
      L = L || r * 1.5; this.engines.push([x, y, z + L * 0.8, r]); const F = this.F, mb = k.mb, l = this.lod, was = mb.lamp, q = { seg: F ? 6 : l === 0 ? 36 : l === 1 ? 20 : 12, flat: F, turn: 0.5 }, hot = (d, P) => { mb.lamp = HEAT + d; mb.setMaterial(0.13, 0.12, 0.12, 1, 1, 0.45, 0, 0); k.lathe(P, q); };
      k.on([x, y, z], '+z', () => {
        k.lathe([[r * 1.24, -L * 0.3], [r * 1.24, L * 0.10], [r * 1.10, L * 0.22], [r * 0.95, L * 0.22]], q, 'hull2'); k.lathe([[r * 0.92, L * 0.1], [r * 1.0, L * 0.6], [r * 1.03, L]], q, 'iron');
        hot(1, [[r * 1.03, L], [r * 0.95, L]]); hot(4, [[r * 0.95, L], [r * 0.84, L * 0.55]]); hot(9, [[r * 0.84, L * 0.55], [r * 0.62, L * 0.16]]); hot(14, [[r * 0.62, L * 0.16], [0, L * 0.05]]); mb.lamp = was;
        if (this.near) { const n = F ? 6 : 12; for (let i = 0; i < n; i++) { k.mb.push().rotateZ((i + (F ? 0 : 0.5)) / n * 6.2832); k.wedge([[r * 0.98, -0.12, L * 0.18], [r * 1.22, -0.12, L * 0.18], [r * 1.22, 0.12, L * 0.18], [r * 0.98, 0.12, L * 0.18]], [[r * 1.0, -0.07, L * 0.92], [r * 1.10, -0.07, L * 0.92], [r * 1.10, 0.07, L * 0.92], [r * 1.0, 0.07, L * 0.92]], F ? 'band' : 'hull2'); k.mb.pop(); } }
      }); return this;
    }
    // ---- a gun that turns; r = radius of its ring. up = the way it stands off the hull
    turret(k, at, up, r, gun) { this.turrets.push({ at, up, r, group: k.group, gun: gun === undefined ? -1 : gun }); if (k.see(r)) k.on(at, up === 1 ? '+y' : up === -1 ? '-y' : up, () => k.lathe([[r * 1.35, -r * 0.4], [r * 1.35, r * 0.10], [r * 1.12, r * 0.26], [0, r * 0.26]], { seg: this.near ? 20 : 8 }, 'hull2')); return this; }
    // ---- on walls (in a wall's frame)
    rows(k, x, y, w, n, o) { o = o || {}; const h = o.h || 0.85, p = o.pitch || 2.3; for (let i = 0; i < n; i++) k.window(x, y + (i - (n - 1) / 2) * p, w, h, { rooms: Math.max(1, Math.round(w / 1.5)), out: 0.12 }); return this; }
    slit(k, x, y, w, h, o) { return k.strip(x, y, w, h || 0.3, this.F ? 'red' : 'light', o), this; }
    // a place that is wounded: plates over an ember hole
    wound(k, x, y, w, h, n) {
      if (!this.near) return this; const mb = k.mb, was = mb.lamp; mb.lamp = EMBER + 7; mb.setMaterial(CORE[0], CORE[1], CORE[2], 1, 1, 0.6, 0, 0); k._q([x - w * 0.36, y - h * 0.34, 0.125], [x + w * 0.36, y - h * 0.34, 0.125], [x + w * 0.36, y + h * 0.34, 0.125], [x - w * 0.36, y + h * 0.34, 0.125]); mb.lamp = was;
      k.mat('machine', 0.5); k._q([x - w / 2, y - h / 2, 0.11], [x + w / 2, y - h / 2, 0.11], [x + w / 2, y + h / 2, 0.11], [x - w / 2, y + h / 2, 0.11]); mb.lamp = LOST + (n || 0); k.mat('hull', 0.94); k._lump((a, b, c) => [a, b, c], x - w / 2 - 0.1, y - h / 2 - 0.1, x + w / 2 + 0.1, y + h / 2 + 0.1, 0.0, 0.26, 0.06); mb.lamp = was; return this;
    }
    nav(k, at, up, c, prog, ph) { this.ends.push(at); k.on(at, up, () => k.lamp(0, 0, 'nav', { color: c, program: prog || 'flash', phase: ph || 0, r: 0.3, power: 0.7, radius: 14 })); return this; }
    // machinery along the back of a body: a dark ridge with ribs, pipes beside it. frame: on a deck, y = forward
    ridge(k, x, y0, y1, w, o) {
      o = o || {}; const L = y1 - y0, m = (y0 + y1) / 2; if (!k.see(w)) return this; k.pad(x, m, w, L, { h: o.h || 0.55, mat: 'dark', b: 0.15 }); if (this.lod > 2) return this; k.ribs(x, m, w * 0.7, L * 0.94, Math.max(2, Math.round(w / 1.1)), { w: 0.16, h: (o.h || 0.55) + 0.35, mat: 'iron' });
      if (this.near) for (const s of [-1, 1]) k.pipe([[x + s * (w / 2 + 0.45), y0 + 0.6, 0.3], [x + s * (w / 2 + 0.45), y1 - 0.6, 0.3]], 0.2, { step: 6, mat: s > 0 ? 'line' : 'steel' }); return this;
    }
    // close up on ULTRA: a deck has a rail, somebody stands there, a ladder leads up. x0 z0 x1 z1 the deck at height y
    crew(k, x0, z0, x1, z1, y, n) {
      if (!this.fine) return this; const R = k.rng(x0, z0, y); for (const x of [x0, x1]) k.rail([[x, y, z0], [x, y, z1]]); for (let i = 0; i < (n || 2); i++) k.person(x0 + (x1 - x0) * (0.12 + 0.2 * R() + (i % 2) * 0.55), y, z0 + (z1 - z0) * R(), { yaw: R() * 6.28 }); return this;
    }
    // the command bridge: real windows with people behind them, looks forward
    bridge(k, x, y, z, w, h, d) { k.at(x, y, z, Math.PI, () => k.bridge(0, 0, 0, w, h, d, { light: this.F ? 'red' : 'light' })); return this; }
    masts(k, x, y, z, h) { k.at(x, y, z, 0, () => { if (this.F) { this.fin(k, [[0, 0, -1.6], [0, 0, 1.6], [0, h * 0.8, 2.4]], 0.3, 'dark'); k.mast(0, 0, 2.6, h, { beacon: true }); } else { k.mast(0, 0, 0, h).radar(2.2, 0, 1.2, 2.6); } }); return this; }
  }

  // ================================================================ the designs
  const DESIGN = {};
  // ---- GALLOWS (Earth, Ice 32): a hammer bow, gull wings that hang down to the engines, the command hull below on its neck
  DESIGN.GALLOWS = function* (D) {
    const F = D.F, B = { mat: 'band', size: 5 }, G = { mat: 'hull2', size: 3 }; let k = D.k(0, 0, -10);
    D.body(k, [[-33, 6.6, 2.4, 0, G], [-30, 8.4, 3.0, 0.2, {}], [-6, 8.6, 3.2, 0, B], [-2, 8.8, 5.6, -2.9, {}], [18, 9.0, 6.2, -3.6, {}], [33, 8.4, 5.6, -3.4, G], [40.5, 5.6, 3.2, -4.4]], { ends: ['torn', true] }); yield;
    k.on([0, 3.0, 0], '+y', () => { D.ridge(k, 0, -28, 2, 5.2); k.hatch(0, 20, 3.4, 3.4).hatch(0, 14.4, 3.4, 3.4); if (!F) k.number(-6.2, 24, 2.4, '32', { plate: null, paint: 'band' }); D.wound(k, 5.8, 10, 3, 3.4, 0).wound(k, -5.6, -12, 3.2, 4, 1); });
    for (const s of [-1, 1]) { flank(k, s, 8.75, 0, -18, (X) => { D.rows(k, X(0), 0.2, 9, 1); D.slit(k, X(8), 0.2, 4, 0.22); }); k.on([s * 5, -4.4, 40.5], '+z', () => {}); } D.turret(k, [0, 2.9, 22], 1, 1.7); yield;
    k = D.k(0, 0, -45);                                            // the bow
    if (F) { D.body(k, [[-56.5, 6.0, 2.0, -0.6, G], [-52, 12.4, 4.4, 0, B], [-42, 13.2, 6.4, 0, {}], [-34, 9.6, 5.4, 0, G], [-31.5, 6.4, 2.4, 0]], { ends: [true, 'torn'] }); for (const s of [-1, 1]) { D.fin(k, [[s * 12.6, 0.4, -40], [s * 9.4, 0.4, -55], [s * 13.8, -0.4, -63]], 1.5, 'band'); D.fin(k, [[s * 7, 5.6, -34], [s * 7, 5.6, -46], [s * 9.4, 10.6, -33]], 0.8, 'dark'); } }
    else D.body(k, [[-57, 7.6, 3.6, 0, G], [-55, 10.4, 5.0, 0, B], [-50.5, 12.4, 6.2, 0, {}], [-40, 12.8, 6.6, 0, {}], [-34, 10.4, 5.6, 0, G], [-31.5, 7.0, 3.0, 0]], { ends: [true, 'torn'] }); yield;
    k.on([0, 0, F ? -56.55 : -57.05], '-z', () => { if (F) { D.slit(k, -2.6, 0.4, 3.6, 0.5, { program: 'breathe' }).slit(k, 2.6, 0.4, 3.6, 0.5, { program: 'breathe' }); k.intake(0, -1.2, 6, 0.9, 1.4); } else { k.intake(0, -1.4, 9, 2.0, 1.4); k.window(0, 1.5, 9.6, 1.1, { rooms: 7 }); } });
    k.on([0, F ? 6.4 : 6.6, -44], '+y', () => { for (let i = 0; i < 3; i++) for (const q of [-1, 1]) k.hatch(q * 1.9, 3.4 - i * 3.4, 3.0, 3.0); k.stripes(0, -7.2, 7, 0.5); D.wound(k, 7, 0, 3.4, 4, 0); });
    for (const s of [-1, 1]) flank(k, s, F ? 13.1 : 12.75, 0, -41, (X) => { D.rows(k, X(-2.4), F ? -0.5 : 0, 7.6, F ? 1 : 2); if (!F) k.number(X(-9.0), 0, 2.6, '32', { plate: null, paint: 'band' }); }); D.turret(k, [0, F ? 6.3 : 6.5, -37], 1, 1.8); D.nav(k, [0, 0, -57.2], '-z', F ? 'red' : 'white', 'flash', 0); yield;
    for (const s of [-1, 1]) {
      k = D.k(s * 16, 0, 16); D.wing(k, s, [[7.6, -3, 33, -4.4, 2.6, {}], [15, -1, 33, -4.8, 2.4, B], [19, 2.5, 33, -5.4, 2.0, {}], [25, 9, 33, -7.0, 0.8, {}], [33, 14.5, 33, -10.2, -2.0, F ? B : {}], [40.8, 16, 32.6, -14.6, -8.4]], { ends: ['torn', 'torn'] }); yield;
      k.on([s * 16, 2.35, 18], '+y', () => { k.ribs(0, 0, 6, 12, 6, { w: 0.3, h: 0.5, mat: 'dark' }); D.wound(k, s * 1.0, -10.4, 3, 3.2, 1); }); D.masts(k, s * 22, 0.9, 29, F ? 7 : 5);
      k = D.k(s * 46, -12, 8);                                     // the nacelle with its engine
      D.body(k, F ? [[-24, 0.8, 0.6, -12, B], [-16, 5.0, 3.4, -12, {}], [-8, 6.8, 4.8, -12, {}], [14, 6.8, 4.9, -12, B], [20, 6.6, 4.8, -12, G], [31, 5.2, 4.2, -12]] : [[-18.5, 3.4, 2.6, -12, B], [-15, 5.4, 3.8, -12, {}], [-8, 6.6, 4.7, -12, {}], [12, 6.7, 4.8, -12, B], [16, 6.6, 4.7, -12, G], [31, 5.4, 4.3, -12]], { x: s * 46, ends: [true, true] }); D.engine(k, s * 46, -12, 31, 3.7, 4.6); yield;
      if (!F) k.on([s * 46, -12, -18.55], '-z', () => k.intake(0, 0, 4.4, 2.8, 1.6)); flank(k, s, 52.6, -12, 2, (X) => { D.rows(k, X(-6), 0.2, 6.6, 1); k.number(X(1.6), 0.4, 3, F ? '6' : s > 0 ? '1' : '2', { plate: null, paint: F ? 'line' : 'band' }); k.vent(X(7.4), 0.2, 4, 1.8); });
      k.on([s * 46, -7.2, 0], '+y', () => { D.ridge(k, 0, -9, 7, 3.4); D.wound(k, s * 3.4, -14, 2.4, 3.6, 0); }); if (F) { D.fin(k, [[s * 46, -7.4, 30], [s * 46, -7.4, 14], [s * 48.5, 0.6, 33]], 0.8, 'band'); D.fin(k, [[s * 46, -16.8, 30], [s * 46, -16.8, 16], [s * 47.5, -22.4, 32]], 0.8, 'dark'); }
      D.turret(k, [s * 52.4, -12, 23], [[s, 0, 0], [0, 1, 0]], 1.7, 0); D.nav(k, [s * 52.8, -12, -9], s > 0 ? '+x' : '-x', F ? 'red' : s > 0 ? 'green' : 'red', 'flash', 0.3 + 0.2 * s); yield;
    }
    k = D.k(0, -18, 20);                                           // the neck and the command hull
    D.sail(k, [[-27.5, F ? 4.4 : 5.2, F ? 2 : 4, 41, {}], [-22, 4.4, 7, 40.5, B], [-19, 4.3, 8, 40.5, {}], [-7, 4.8, 6, 40.6]]); for (const s of [-1, 1]) flank(k, s, 4.4, -14.4, 24, (X) => { D.rows(k, X(-3), 0, 14, 2); D.slit(k, X(11), 0, 0.3, 5); }); yield;
    D.body(k, F ? [[-26, 2.4, 1.2, -31, B], [-19, 6.4, 3.6, -31.6, {}], [-10, 8.6, 6.4, -32, {}], [26, 8.8, 6.6, -32, B], [31, 8.4, 6.2, -32, G], [41, 5.0, 4.2, -31]] : [[-22.5, 5.0, 3.6, -32, B], [-19.5, 7.2, 5.4, -32, {}], [-12, 8.6, 6.5, -32, {}], [22, 8.7, 6.6, -32, B], [26.5, 8.6, 6.4, -32, G], [41, 6.0, 4.6, -31]]); yield;
    D.bridge(k, 0, -26.2, F ? -4 : -9, 10.4, 3.4, 7); k.block(-4.4, -26, F ? 3.6 : -1.4, 4.4, -23.4, 8, { size: 2.6, mat: 'hull2', faces: '+x-x+y+z' }); for (const s of [-1, 1]) flank(k, s, 8.7, -32, 6, (X) => { D.rows(k, X(-6), F ? -0.6 : 0, 13, F ? 1 : 2); D.rows(k, X(9), F ? -0.6 : 0, 9, F ? 1 : 2); }); yield;
    k.on([0, F ? -31 : -32, F ? -25.4 : -22.55], '-z', () => { if (F) D.slit(k, 0, 0.2, 3, 0.5); else k.window(0, 0.6, 7, 1.6, { rooms: 5 }); }); k.on([0, -38.5, 6], '-y', () => { D.ridge(k, 0, -18, 14, 4); D.wound(k, 4.6, 4, 2.6, 4, 1); }); D.turret(k, [0, -38.4, -7], -1, 1.8); D.nav(k, [0, -31, 41.2], '+z', F ? 'red' : 'white', 'flash', 0.6); D.masts(k, 0, F ? -25.6 : -25.5, 34, 5);
    if (D.fine) { yield; D.crew(k, -7.6, -51, 7.6, -40, F ? 6.4 : 6.6, 3); k = D.k(0, -32, 6); D.crew(k, -5.2, 10, 5.2, 24, F ? -25.35 : -25.45, 3); D.crew(D.k(0, 0, 10), -6.4, 4, 6.4, 31, 2.65, 4); }
    D.fires = [[0, 3, 10], [4, 3, -20], [-6, 6.5, -44], [0, 6.5, -50], [46, -7, 10], [-46, -7, 0], [20, 2, 20], [-24, 1, 24], [6, -25.5, 0], [-6, -25.5, 24]];
  };
  // ---- LANCER (Earth, Ice 34): a slim lance, two engines below, a tall sail that carries the bridge
  DESIGN.LANCER = function* (D) {
    const F = D.F, B = { mat: 'band', size: 5 }, G = { mat: 'hull2', size: 3 }; let k = D.k(0, 0, -6);
    D.body(k, [[-17.5, 3.6, 2.2, 0, G], [-14, 4.6, 2.9, 0, {}], [4, 5.0, 3.0, 0, {}], [22, 5.0, 3.0, 0, G], [33.5, 3.4, 2.4, 0]], { ends: ['torn', true] }); k.on([0, 2.9, -8], '+y', () => D.ridge(k, 0, -5, 5, 3)); D.wound(k, 0, 0, 0.01, 0.01, 0); yield;
    if (F) { D.body(k, [[-46, 0.7, 0.4, -0.8, B], [-38, 3.8, 2.0, -0.6, {}], [-30, 6.4, 4.0, 0, {}], [-23, 6.8, 4.4, 0, B], [-19, 6.0, 4.0, 0, G], [-15.5, 3.8, 2.4, 0]], { ends: [true, false] }); for (const s of [-1, 1]) D.fin(k, [[s * 6, 0, -18], [s * 6, 0, -31], [s * 10.6, -1.6, -15]], 0.9, 'band'); }
    else D.body(k, [[-45, 2.6, 2.0, 0, B], [-42, 4.6, 3.2, 0, {}], [-34, 6.2, 4.3, 0, {}], [-24, 6.5, 4.5, 0, B], [-20, 6.2, 4.2, 0, G], [-15.5, 4.0, 2.6, 0]], { ends: [true, false] }); yield;
    for (const s of [-1, 1]) flank(k, s, F ? 6.7 : 6.45, 0, -27, (X) => { D.rows(k, X(0), F ? -0.4 : 0.1, 8, F ? 1 : 2); if (!F) k.number(X(-7), 0, 2.6, '34', { plate: null, paint: 'band' }); }); k.on([0, 4.4, -28], '+y', () => { k.hatch(-1.7, 0, 2.8, 2.8).hatch(1.7, 0, 2.8, 2.8).hatch(-1.7, 3.2, 2.8, 2.8).hatch(1.7, 3.2, 2.8, 2.8); D.wound(k, 3, -5.4, 2.2, 3, 0); });
    k.on([0, F ? -0.7 : 0, F ? -44 : -45.05], '-z', () => { if (!F) k.window(0, 0.5, 3.8, 1.0, { rooms: 3 }); else D.slit(k, 0, 0.5, 1.6, 0.4); }); D.turret(k, [0, 4.4, -20.6], 1, 1.3); D.nav(k, [0, F ? -0.6 : 0, F ? -46.2 : -45.2], '-z', F ? 'red' : 'white', 'flash', 0); yield;
    for (const s of [-1, 1]) {
      k = D.k(s * 8, -3, 16); D.wing(k, s, [[3.6, -1, 33, -5.6, 0.8, {}], [9, 2, 33, -6.6, -0.2, B], [12, 5, 33, -7.4, -1.6, {}], [18.6, 11, 32.4, -11.4, -6.4]], { ends: ['torn', 'torn'] }); k.on([s * 8, 0.1, 18], '+y', () => { k.vent(0, 0, 3.4, 9); }); yield;
      D.body(k, F ? [[-3, 0.6, 0.5, -10, B], [6, 3.0, 2.2, -10, {}], [12, 3.9, 2.9, -10, {}], [24, 3.9, 2.9, -10, G], [31.5, 3.2, 2.6, -10]] : [[4.5, 2.0, 1.6, -10, B], [7.5, 3.4, 2.6, -10, {}], [13, 3.8, 2.9, -10, {}], [24, 3.8, 2.9, -10, G], [31.5, 3.3, 2.7, -10]], { x: s * 21 }); D.engine(k, s * 21, -10, 31.5, 2.3, 3.2); if (F) D.fin(k, [[s * 22, -12.6, 31], [s * 22, -12.6, 18], [s * 24, -18, 33]], 0.7, 'band');
      flank(k, s, 24.8, -10, 18, (X) => { D.rows(k, X(-2), F ? -0.3 : 0.1, 6, 1); k.vent(X(6), 0.1, 3, 1.4); }); D.turret(k, [s * 21, -13, 25], -1, 1.2, s > 0 ? 1 : 0); D.nav(k, [s * 24.9, -10, 13], s > 0 ? '+x' : '-x', F ? 'red' : s > 0 ? 'green' : 'red', 'flash', 0.3 + 0.2 * s); yield;
    }
    k = D.k(0, 10, 26);                                            // the sail and the bridge deck on it
    D.sail(k, [[1.6, 3.2, -3, 34, {}], [7.6, 2.8, 5, 35.5, B], [10, 2.7, 8, 36, {}], [18.4, 3.0, 10, 38.5]]); for (const s of [-1, 1]) flank(k, s, 2.85, 12.6, 24, (X) => { D.rows(k, X(-2), 1.4, 15, 2); k.number(X(-6), -4.4, 2.6, F ? '4' : '34', { plate: null, paint: F ? 'line' : 'line' }); D.slit(k, X(8.6), -1.6, 0.26, 5); }); yield;
    D.body(k, F ? [[4, 1.0, 0.6, 19.2, B], [10, 4.2, 2.0, 19.6, {}], [15, 4.8, 2.7, 20, {}], [34, 4.7, 2.6, 20, B], [38, 4.2, 2.4, 20, G], [41, 2.6, 1.6, 20]] : [[7.5, 2.6, 1.6, 19.6, B], [10, 4.4, 2.6, 20, {}], [34, 4.7, 2.7, 20, B], [37, 4.4, 2.5, 20, G], [41, 3.2, 1.8, 20]]); D.bridge(k, 0, 22.4, 12, 7.0, 2.7, 5); k.block(-2.6, 22.4, 17.2, 2.6, 24.4, 25, { size: 2.4, mat: 'hull2', faces: '+x-x+y+z' });
    for (const s of [-1, 1]) flank(k, s, F ? 4.75 : 4.65, 20, 24, (X) => D.rows(k, X(0), F ? -0.2 : 0.1, 12, 1)); k.on([0, 22.6, 30], '+y', () => { D.wound(k, 1.6, 0, 2.4, 2.8, 1); k.hatch(-1.6, 1, 2.2, 2.2); }); D.turret(k, [0, 22.6, 36], 1, 1.4, 2); D.masts(k, 0, 24.4, 22, F ? 6 : 5); if (!F) k.dish(0, 22.7, 29, 1.7); D.nav(k, [0, 20, 41.2], '+z', F ? 'red' : 'white', 'flash', 0.6);
    if (D.fine) { yield; D.crew(D.k(0, 0, -30), -4.4, -36, 4.4, -24, 4.45, 3); D.crew(D.k(0, 20, 30), -3.2, 26, 3.2, 38, 22.65, 2); }
    D.fires = [[0, 3, -10], [3, 4.5, -26], [-3, 4.5, -32], [21, -7.2, 18], [-21, -7.2, 24], [8, 0.2, 14], [-8, 0.2, 24], [2, 22.8, 28], [-2, 22.8, 34], [0, 3, 2]];
  };
  // ---- PIKE (Earth2 32): a gunboat with a ram, two engines slung under her
  DESIGN.PIKE = function* (D) {
    const F = D.F, B = { mat: 'band', size: 5 }, G = { mat: 'hull2', size: 3 }; let k = D.piece(3); const body = D.kits[0], bow = k;
    D.body(k, F ? [[-46, 0.5, 0.5, 0, B], [-38, 1.9, 1.7, 0, G], [-34, 2.6, 2.2, 0, {}], [-29, 6.4, 4.2, 0, {}], [-20, 6.7, 4.4, 0, B], [-16.5, 5.2, 3.4, 0, G], [-13.5, 4.0, 2.4, 0]] : [[-45, 1.4, 1.4, 0, B], [-42, 2.2, 2.1, 0, {}], [-35, 2.6, 2.4, 0, {}], [-32, 5.4, 3.8, 0, {}], [-28, 6.3, 4.4, 0, {}], [-20, 6.4, 4.5, 0, B], [-16.5, 5.6, 3.8, 0, G], [-13.5, 4.2, 2.6, 0]]); yield; k = body;
    D.body(k, [[-15, 4.0, 2.3, 0, G], [-2.5, 4.2, 2.6, 0, {}], [0.5, 6.0, 4.2, 0, {}], [18, 6.6, 4.6, 0, B], [22, 6.6, 4.6, 0, {}], [28, 6.2, 4.3, 0, G], [33.5, 4.4, 3.0, 0]]); k.on([0, 2.4, -8], '+y', () => D.ridge(k, 0, -4.4, 4.4, 2.8)); yield;
    for (const s of [-1, 1]) {
      k = body; flank(bow, s, F ? 6.6 : 6.35, 0, -24, (X) => { D.rows(bow, X(0), F ? -0.4 : 0.1, 7, F ? 1 : 2); }); flank(k, s, 6.55, 0, 10, (X) => { D.rows(k, X(-1), F ? -0.4 : 0.1, 12, F ? 1 : 2); if (!F) k.number(X(15), 0.1, 2.6, '32', { plate: null, paint: 'band' }); }); if (F) D.fin(bow, [[s * 6.2, 0, -17], [s * 6.2, 0, -28], [s * 10.4, -1.4, -14]], 0.8, 'band');
      k = D.piece(s > 0 ? 1 : 2); D.body(k, F ? [[-13, 0.6, 0.5, -9, B], [-5, 2.8, 2.6, -9, {}], [2, 3.4, 3.3, -9, {}], [22, 3.4, 3.3, -9, G], [30.5, 2.9, 2.8, -9]] : [[-9, 1.8, 1.7, -9, B], [-6, 2.9, 2.8, -9, {}], [0, 3.3, 3.2, -9, {}], [22, 3.3, 3.2, -9, G], [30.5, 2.8, 2.8, -9]], { x: s * 11 }); D.engine(k, s * 11, -9, 30.5, 2.4, 3.4);
      for (const z of [4, 28]) k.wedge(...((P) => (s > 0 ? P : P.map((q) => q.map((v) => [-v[0], v[1], v[2]]).reverse())))([[[4.4, -2.2, z - 3.6], [9.2, -7.2, z - 2.6], [9.2, -7.2, z + 2.6], [4.4, -2.2, z + 3.6]].reverse(), [[6.4, -0.8, z - 3.6], [11.4, -6.0, z - 2.6], [11.4, -6.0, z + 2.6], [6.4, -0.8, z + 3.6]].reverse()]), 'hull2');
      flank(k, s, 14.3, -9, 10, (X) => { D.rows(k, X(-6), F ? -0.2 : 0, 6, 1); k.vent(X(3), 0, 3.4, 1.6); k.number(X(8), 0, 2.2, s > 0 ? '1' : '2', { plate: null, paint: F ? 'line' : 'band' }); }); k.on([s * 11, -5.8, 10], '+y', () => { k.ribs(0, 0, 2.6, 12, 8, { w: 0.24, h: 0.4, mat: 'dark' }); }); if (F) D.fin(k, [[s * 12, -11.8, 31], [s * 12, -11.8, 19], [s * 14, -17, 33]], 0.7, 'band');
      D.turret(k, [s * 11, -5.8, 25], 1, 1.3, s > 0 ? 0 : 1); D.nav(k, [s * 14.4, -9, -2], s > 0 ? '+x' : '-x', F ? 'red' : s > 0 ? 'green' : 'red', 'flash', 0.3 + 0.2 * s); yield;
    }
    k = bow; k.on([0, F ? 4.3 : 4.5, -24], '+y', () => { for (const q of [-1, 1]) k.hatch(q * 1.8, 1.6, 2.8, 2.8).hatch(q * 1.8, -1.6, 2.8, 2.8); D.wound(k, 0, 6, 2.6, 2.4, 0); }); D.turret(k, [0, F ? -4.2 : -4.4, -24], -1, 1.4); k.on([0, 0, F ? -45 : -45], '-z', () => { if (!F) k.lamp(0, 0, 'flood', { tilt: 0 }); });
    k = body; D.bridge(k, 0, 4.4, 4.5, 7.4, 2.9, 5.2); k.block(-3.0, 4.4, 9.8, 3.0, 6.8, 17, { size: 2.4, mat: 'hull2', faces: '+x-x+y+z' }); D.turret(k, [0, 4.6, 27], 1, 1.5, 2); D.masts(k, 0, 6.8, 13.4, F ? 7 : 5.5); if (!F) k.dish(0, 6.8, 10.8, 1.3); yield;
    k.on([0, 4.6, 21], '+y', () => { D.wound(k, 3.4, 0, 2.6, 3, 1); k.vent(-3.2, 0, 2.6, 3); }); k.on([0, -4.6, 10], '-y', () => { D.ridge(k, 0, -8, 8, 3.2); }); D.nav(k, [0, 0, 33.8], '+z', F ? 'red' : 'white', 'flash', 0.6); D.nav(k, [0, 0, -45.6], '-z', F ? 'red' : 'white', 'flash', 0);
    if (D.fine) { yield; D.crew(D.kits[0], -4.4, 11, 4.4, 26, 4.65, 3); D.crew(D.kits[3], -4.2, -31, 4.2, -21, F ? 4.3 : 4.5, 2); }
    D.fires = [[0, 4.6, 20], [4, 4.6, 14], [-3, 4.5, -22], [3, 4.4, -27], [11, -5.8, 6], [-11, -5.8, 14], [0, 2.5, -8], [-4, 4.6, 24]];
  };
  // ---- WHEEL (Earth2 34): a fortress that stands across the line of flight like a shield: ring, four spokes, a hub with an eye
  DESIGN.WHEEL = function* (D) {
    let k; const F = D.F, body = D.kits[0], N = 16, R = 28.8, SK = SKIN[D.side], P = F ? [[-3.0, -1.4], [-1.2, -3.2], [2.2, -3.2], [4.2, -0.5], [4.2, 0.5], [2.2, 3.2], [-1.2, 3.2], [-3.0, 1.4]] : [[-3.4, -1.7], [-1.9, -3.3], [1.9, -3.3], [3.5, -1.7], [3.5, 1.7], [1.9, 3.3], [-1.9, 3.3], [-3.4, 1.7]];
    for (let i = 0; i < N; i++) {                                  // the ring: P = [away from the middle, z]
      if (!(i & 1)) yield; k = D.piece(1 + (((i + 2) >> 2) & 3)); const a0 = (i - 0.5) / N * 6.2832, a1 = (i + 0.5) / N * 6.2832, red = i % 4 === 2, q = Object.assign({}, SK, red ? { mat: 'band', size: 5 } : i % 4 === 0 ? { mat: 'hull2', size: 3 } : {}), v = (a, p) => [Math.sin(a) * (R + p[0]), Math.cos(a) * (R + p[0]), p[1]];
      for (let j = 0; j < 8; j++) { const p = P[j], n = P[(j + 1) % 8]; k.skin(v(a1, p), v(a0, p), v(a0, n), v(a1, n), q); }
      k.mb.push().rotateZ(-(a0 + a1) / 2); if (F && i % 2) D.fin(k, [[-3.0, R + 3.0, 0], [3.0, R + 3.0, 0], [0.8, R + 8.2, 0]], 1.4, i % 4 === 1 ? 'dark' : 'band');
      if (i % 4 === 1 || i % 4 === 3) for (const e of [1, -1]) k.on([0, R, e * 3.3], e > 0 ? '+z' : '-z', () => { D.rows(k, 0, 0, 7, F ? 1 : 2, { pitch: 1.7 }); }); if (!F && i % 4 === 2) k.on([0, R + 3.5, 0], '+y', () => k.vent(0, 0, 5, 2)); if (i % 8 === 5) k.on([0, R, 3.3], '+z', () => D.wound(k, 4.0, 0, 2.6, 3, i > 8 ? 1 : 0)); k.mb.pop();
    }
    for (let i = 0; i < 4; i++) {                                  // the spokes
      yield; k = D.piece(1 + ((4 - i) & 3)); k.mb.push().rotateZ(i * Math.PI / 2); D.sail(k, [[9, 2.6, -2.8, 2.8, {}], [15, 2.1, -2.3, 2.3, { mat: 'band' }], [17.6, 2.1, -2.3, 2.3, {}], [26.4, 2.4, -2.6, 2.6]], { ends: [false, false] }); for (const e of [1, -1]) k.on([0, 21, e * 2.4], e > 0 ? '+z' : '-z', () => { k.ladder(1.0, -4, 8, { cage: false }); D.slit(k, -0.6, 0, 0.24, 6, { program: 'chase', phase: i / 4 }); }); k.mb.pop();
    }
    k = body; const hub = oct(8.6, 12.4, 4, 0.4), HB = (f) => hub.map((p) => [p[0] * f, 0.4 + (p[1] - 0.4) * f]); yield; hull(k, [[-7.6, HB(0.42), { mat: 'dark' }], [-6.4, HB(0.62), { mat: 'band' }], [-3.4, HB(1), {}], [3.4, HB(1), { mat: 'hull2' }], [6.4, HB(0.62), { mat: 'dark' }], [7.6, HB(0.42)]], Object.assign({ bead: 'fine' }, SK)); cap(k, HB(0.42), -7.6, false, 'dark'); cap(k, HB(0.42), 7.6, true, 'dark'); yield;
    for (const e of [-1, 1]) k.on([0, 0.4, e * 7.6], e > 0 ? '+z' : '-z', () => { const mb = k.mb, was = mb.lamp, q = { seg: D.near ? 28 : 10 }; k.lathe([[3.4, -0.2], [3.4, 0.7], [2.7, 0.9], [2.5, 0.2]], q, 'steel'); mb.lamp = HEAT + 11; mb.setMaterial(CORE[0], CORE[1], CORE[2], 1, 1, 0.4, 0, 0); k.lathe([[2.5, 0.2], [0, 0.55]], q); mb.lamp = was; k.move({ kind: 'turn', at: [0, 0, 0], axis: [0, 0, 1], speed: 0.05 }, () => { for (let i = 0; i < 4; i++) { mb.push().rotateZ(i * Math.PI / 2 + 0.4); k.slab(2.8, -0.35, 0.5, 5.4, 0.35, 1.3, 0.1, 'dark'); mb.pop(); } }); });
    D.engines.push([0, 0.4, 7.8, 2.0]); for (const s of [-1, 1]) flank(k, s, 8.6, 0.4, 0, (X) => { D.rows(k, X(0), 0, 5.6, 3); }); const of = (a) => D.kits[1 + ((Math.round(a / 1.5708) + 8) & 3)]; D.gunAt.forEach((p, i) => { const a = Math.atan2(p[0], p[1]), x = Math.sin(a) * R, y = Math.cos(a) * R; D.turret(of(a), [x, y, -3.3], '-z', 1.7, i); D.turret(of(a + 0.8), [Math.sin(a + 0.8) * R, Math.cos(a + 0.8) * R, 3.3], '+z', 1.5); });
    D.masts(k, 0, 12.6, 0, 4); D.nav(D.kits[1], [0, F ? 32.9 : 32.6, 0], '+y', F ? 'red' : 'white', 'flash', 0); D.nav(D.kits[3], [0, F ? -32.9 : -32.6, 0], '-y', F ? 'red' : 'white', 'flash', 0.5); for (const s of [-1, 1]) D.nav(D.kits[s > 0 ? 2 : 4], [s * (F ? 33.1 : 32.4), 0, 0], s > 0 ? '+x' : '-x', F ? 'red' : s > 0 ? 'green' : 'red', 'flash', 0.3 + 0.2 * s);
    for (let i = 0; i < 9; i++) { const a = i * 2.4; D.fires.push([Math.sin(a) * R, Math.cos(a) * R, i % 2 ? 3 : -3]); } D.fires.push([0, 8, 4], [4, -6, 4]);
  };
  // ---- CATAMARAN (Chemical 32): a tanker for things one does not want to spill: two hulls with domes, a cross bow that carries the bridge
  DESIGN.CATAMARAN = function* (D) {
    const F = D.F, B = { mat: 'band', size: 5 }, G = { mat: 'hull2', size: 3 }; let k;
    for (const s of [-1, 1]) {
      k = D.k(s * 8, 0, 4); D.body(k, [[-18, 3.6, 3.4, 0, G], [-14.5, 6.0, 6.0, 0, {}], [-10, 6.2, 6.3, 0, {}], [14, 6.2, 6.3, 0, B], [17.5, 6.2, 6.2, 0, G], [24.6, 4.8, 4.8, 0]], { x: s * 8.1, ends: ['torn', 'torn'], q: { a: 0.7, b: 0.74, lo: F ? -0.3 : -0.52, hi: F ? 0.16 : 0.52 } }); yield;
      for (const z of [-7.4, 1.4, 10.2]) k.at(s * 8.1, 6.1, z, 0, () => { k.mb.push().rotateX(-Math.PI / 2); k.lathe([[4.3, -0.4], [4.3, 0.5], [3.9, 0.7], [3.9, 1.0]], { seg: D.near ? 22 : 8 }, 'hull2'); if (F) k.lathe([[3.8, 0.9], [3.4, 2.4], [1.2, 3.4], [0, 3.4]], { seg: 6, flat: true }, 'dark'); else k.ball(0, 0, 0.8, 3.7, D.near ? 22 : 8, 'hull', true); k.mb.pop(); if (D.near) k.at(0, F ? 4.2 : 4.4, 0, 0, () => k.on([0, 0, 0], '+y', () => k.lamp(0, 0, 'nav', { color: 'amber', program: 'breathe', r: 0.2, power: 0.3, radius: 6 }))); });
      flank(k, s, 14.35, 0, 2, (X) => { k.stripes(X(0), -3.6, 22, 0.7); D.rows(k, X(-5), 0.3, 10, 1); k.sign(X(5.4), 0.9, 3.2, 3.2, 'drop', { plate: null, paint: F ? 'line' : 'band' }); if (!F) k.number(X(11), 0.6, 3.0, '32', { plate: null, paint: 'band' }); D.wound(k, X(1.6), 0.4, 2.8, 2.6, 0); }); yield;
      k.pipe([[s * 1.9, 2.6, -14], [s * 1.9, 2.6, 21]], 0.55, { step: 5, mat: 'line' }).pipe([[s * 1.9, 0.8, -14], [s * 1.9, 0.8, 21]], 0.7, { step: 5, mat: 'steel' }); k.on([s * 8, -6.3, 0], '-y', () => D.ridge(k, 0, -12, 10, 3.6)); if (F) D.fin(k, [[s * 14, 0, 14], [s * 14, 0, 0], [s * 18.6, -1, 20]], 0.9, 'band');
      k = D.k(s * 8, 0, 28); D.body(k, [[22.5, 5.4, 5.2, 0, G], [26, 4.9, 4.7, 0, G], [30.5, 4.2, 4.2, 0]], { x: s * 8.1, ends: ['torn', true] }); D.engine(k, s * 8.1, 0, 30.5, 3.3, 4.4); D.turret(D.k(s * 8, 0, 4), [s * 8.1, 6.2, 18.6], 1, 1.5); yield;
      k = D.k(s * 8, 0, -24); D.body(k, [[-34, 2.7, 2.7, 0, {}], [-29, 2.5, 2.5, 0, B], [-27, 2.5, 2.5, 0, G], [-15, 2.8, 2.8, 0]], { x: s * 8, ends: [false, 'torn'] }); D.turret(k, [s * 8, 2.6, -23.5], 1, 1.5, s > 0 ? 0 : 1);
    }
    k = D.k(0, 0, 21.5); D.body(k, [[18, 5.4, 2.5, 0, G], [25, 5.0, 2.4, 0]], { ends: [true, true] }); k.on([0, 0, 25], '+z', () => k.vent(0, 0, 5, 2.4)); yield;
    k = D.k(0, 0, -36); D.wing(k, 1, [[-14.4, -38.6, -31.4, -4.6, 4.6, F ? B : {}], [-9, -40, -31, -6.3, 6.3, {}], [9, -40, -31, -6.3, 6.3, F ? B : {}], [14.4, -38.6, -31.4, -4.6, 4.6]], { ends: [true, true] }); yield;
    D.body(k, F ? [[-49, 5.4, 0.7, -0.4, B], [-44, 10.6, 2.2, 0, {}], [-38.5, 10.6, 2.8, 0]] : [[-46.8, 7.0, 1.5, 0, B], [-44.6, 10.2, 2.4, 0, {}], [-38.5, 10.4, 3.0, 0]], { ends: [true, false] }); if (F) for (const s of [-1, 1]) D.fin(k, [[s * 13.6, 0, -32], [s * 10.4, 0, -44], [s * 15.6, -0.8, -53]], 1.5, 'dark');
    D.bridge(k, 0, 6.2, -35.6, 11.4, 3.0, 5.0); k.on([0, 2.6, -42], '+y', () => { for (const q of [-6.4, -2.2, 2.2, 6.4]) k.hatch(q, 0.4, 2.8, 2.8); }); k.on([0, 0, F ? -39.8 : -40], '-z', () => { for (const q of [-1, 1]) D.rows(k, q * 0, 4.2, 13, 1); }); D.masts(k, 7.6, 6.3, -34, F ? 7 : 5.4); if (!F) k.dish(-7.8, 6.3, -34.4, 1.6);
    k.on([0, F ? -0.4 : 0, F ? -49.05 : -46.85], '-z', () => { D.slit(k, 0, 0, F ? 8 : 9, 0.4, F ? { program: 'breathe' } : {}); }); k.on([0, -6.3, -35.5], '-y', () => { D.wound(k, 5, 0, 3, 4, 1); k.greebles(-7, -3.4, 9, 6.6, { n: 0.4, h: 0.7 }); }); for (const s of [-1, 1]) D.nav(k, [s * 14.6, 0, -35], s > 0 ? '+x' : '-x', F ? 'red' : s > 0 ? 'green' : 'red', 'flash', 0.3 + 0.2 * s); D.nav(k, [0, 0, -47.4], '-z', F ? 'red' : 'white', 'flash', 0);
    if (D.fine) { yield; D.crew(D.k(0, 0, -36), -12, -33.6, 12, -31.8, 6.35, 3); for (const s of [-1, 1]) D.crew(D.k(s * 8, 0, 4), s * 8 - 4.4, -14, s * 8 + 4.4, 22, 6.35, 4); }
    D.fires = [[8, 6.4, -2.8], [-8, 6.4, 6], [8, 6.4, 14.6], [-8, 6.4, -11.6], [0, 6.4, -33], [6, 2.8, -43], [-6, 2.8, -42], [8, 5, 26], [-8, 5, 26], [0, 2.4, 21]];
  };
  // ---- CITADEL (Chemical 34): a town that floats: a deck like a plate, the keep below, a tower with four arms above
  DESIGN.CITADEL = function* (D) {
    const F = D.F, B = { mat: 'band', size: 8 }, G = { mat: 'hull2', size: 5 }, body = D.kits[0]; let k = D.piece(1); const SK = Object.assign({ bead: 'fine', beadMat: 'hull2', r: 0.2 }, SKIN[D.side], { size: 7.5 }), up = (S, o) => k.on([0, 0, 0], '+y', () => { hull(k, S.map((q) => [q[0], oct(q[1], q[2] === undefined ? q[1] : q[2], F ? q[1] * 0.42 : q[1] * 0.5), q[3] || {}]), Object.assign({}, SK, o)); });
    up([[-66, 12, 12, G], [-62, 20, 20, {}], [-52, 24.4, 24.4, {}], [-30, 24.4, 24.4, B], [-25, 24.4, 24.4, {}], [-16, 20, 20, G], [-11, 10, 10, G], [14, 8.8, 8.8]]); k.on([0, 0, 0], '+y', () => cap(k, oct(12, 12, 5), -66, false, 'dark')); yield;
    for (const [u, f] of [['+x', 0], ['-x', 1], ['+z', 2], ['-z', 3]]) { yield; const P = u === '+x' ? [24.45, 0, 0] : u === '-x' ? [-24.45, 0, 0] : u === '+z' ? [0, 0, 24.45] : [0, 0, -24.45]; k.on(P, u, () => { for (let i = 0; i < 4; i++) k.window(0, -34.6 - i * 4.4, 17, 1.7, { rooms: 9 }); k.gate(0, -52, 7, 5.4, { open: 0.3 }); if (f < 2) k.lamp(0, -44.6, 'flood', { tilt: 1.0, power: 1.2 }); }); D.turret(k, [P[0] * 1, -40 + (f % 2) * 8, P[2]].map((v, i) => (i === 1 ? -21.5 : v * 0.93)), u, 2.4); }
    k = body; const plan = (r, y) => { const a = 71.4 * r, b = 40.6 * r; return [[a, y, -b], [a, y, b], [b, y, a], [-b, y, a], [-a, y, b], [-a, y, -b], [-b, y, -a], [b, y, -a]]; }, belt = (A, C, o) => { for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; k.skin(A[j], A[i], C[i], C[j], Object.assign({}, SK, o)); } };
    const e = F ? 1.035 : 1.0; belt(plan(0.88, 19.6), plan(e, 25.4), { mat: 'hull2' }); yield; belt(plan(e, 25.4), plan(e, 28.4), { mat: 'band', size: 9 }); yield; belt(plan(e, 28.4), plan(0.93, 36.4), {}); yield;
    for (const [y, r, dn] of [[36.4, 0.93, 0], [19.6, 0.88, 1]]) { const P = plan(r, y); for (const [a, b, c, d] of [[5, 0, 1, 4], [6, 7, 0, 5], [4, 1, 2, 3]]) { const Q = [P[a], P[b], P[c], P[d]].map((p) => p.slice()); if (dn) k.skin(Q[0], Q[1], Q[2], Q[3], Object.assign({}, SK, { mat: 'hull2', size: 9 })); else k.skin(Q[3], Q[2], Q[1], Q[0], Object.assign({}, SK, { mat: 'deck', size: 9, lift: 0.03, raise: 0.05, mix: { vent: 0.03, hatch: 0.03, bay: 0.02, inset: 0.05 } })); } yield; }
    for (let i = 0; i < 8; i++) { yield; const P = plan(e, 26.9), A = P[i], C = P[(i + 1) % 8], m = [(A[0] + C[0]) / 2, 26.9, (A[2] + C[2]) / 2], n = [-(A[2] - C[2]), 0, A[0] - C[0]], l = Math.hypot(...n), w = l; k.on(m, [[n[0] / l * (m[0] * n[0] + m[2] * n[2] > 0 ? 1 : -1), 0, n[2] / l * (m[0] * n[0] + m[2] * n[2] > 0 ? 1 : -1)], [0, 1, 0]], () => { for (const q of [-1, 0, 1]) k.window(q * w * 0.3, 0.1, w * 0.24, 1.7, { rooms: Math.round(w * 0.12) }); }); }
    for (const [x, z] of [[46, 0], [-46, 0], [0, 48], [0, -48]]) { yield; k.at(x, 36.6, z, 0, () => { k.on([0, 0.05, 0], '+y', () => { k.sign(0, 0, 17, 17, 'ring', { on: 'deck', paint: 'line', out: 0.05 }); for (let i = 0; i < 8; i++) k.lamp(Math.cos(i * 0.785 + 0.4) * 9.4, Math.sin(i * 0.785 + 0.4) * 9.4, 'dot', { color: F ? 'red' : 'white', r: 0.2 }); }); if (k.see(3)) { if (x > 0 || z > 0) SF.shipyard.shuttle(k, 0, 0, 0, 0.7, { band: 'band' }); else SF.shipyard.dart(k, 0, 0, 0, 2.4, { band: 'band' }); } }); }
    for (const [x, z] of [[40, 34], [-40, 34], [40, -34], [-40, -34]]) { yield; k.at(x, 36.5, z, 0, () => { if (F) { k.mb.push().rotateX(-Math.PI / 2); k.lathe([[7, 0], [6.4, 6], [3, 9.4], [0, 9.4]], { seg: 6, flat: true }, 'hull2'); k.mb.pop(); } else { k.tank(-4.4, 0, 0, 3.6, 7).tank(4.4, 0, 0, 3.6, 7); } k.crate(0, 0, 8.4, 2.2).crate(3, 0, 8.8, 1.8); }); D.turret(k, [x * 1.24, 36.4, z * 0.4], 1, 2.4); }
    k = D.piece(2); up([[34, 12, 12, G], [40, 9.6, 9.6, {}], [58, 9.2, 9.2, B], [62, 9.2, 9.2, {}], [84, 8.8, 8.8, G], [88, 7, 7, {}], [100, 5.4, 5.4, B], [104, 4.6, 4.6, {}], [108.5, 2.6, 2.6]]); k.on([0, 0, 0], '+y', () => cap(k, oct(2.6, 2.6, 1.3), 108.5, true, 'dark')); yield;
    for (const u of ['+x', '-x', '+z', '-z']) k.on(u === '+x' ? [9.4, 0, 0] : u === '-x' ? [-9.4, 0, 0] : u === '+z' ? [0, 0, 9.4] : [0, 0, -9.4], u, () => { for (let i = 0; i < 4; i++) k.window(0, 44 + i * 3.6, 7, 1.4, { rooms: 4 }); D.slit(k, 0, 93, 0.5, 12, { program: 'chase' }); }); yield;
    for (const [s, ax] of [[1, 0], [-1, 0], [1, 1], [-1, 1]]) { yield; k = D.piece(s > 0 ? 3 : 4); const m = k.mb; m.push(); if (ax) m.rotateY(-Math.PI / 2); D.wing(k, s, F ? [[7, -7.4, 7.4, 67.5, 78, {}], [24, -7.0, 7.0, 67.5, 77.5, B], [30, -8.8, 8.8, 65.6, 79.6, {}], [38, -7.6, 7.6, 66.6, 78.8, B], [47, -1.0, 1.0, 72, 73.6]] : [[7, -5.4, 5.4, 68.5, 77, {}], [25, -5.4, 5.4, 68.5, 77, B], [28.5, -8.6, 8.6, 65.4, 79.8, {}], [40.4, -8.4, 8.4, 65.8, 79.4]], { ends: [false, true] }); flank(k, s, F ? 38 : 40.4, 72.6, 0, () => { if (!F) k.window(0, 0, 11, 2.2, { rooms: 6, storeys: 1 }); }); k.on([s * 34, 72.6, 8.7], '+z', () => D.rows(k, 0, 0, 8, F ? 2 : 3)); k.on([s * 34, 72.6, -8.7], '-z', () => D.rows(k, 0, 0, 8, F ? 2 : 3)); m.pop(); }
    k = D.kits[2]; k.at(0, 88, 0, 0, () => { k.radar(0, 0, 9.4, 5); k.dish(-9, -4, 0, 3.4); }); k.mast(0, 108.4, 0, 9, { beacon: true }); D.gunAt.forEach((p, i) => { const s = p[0] > 0 ? 1 : -1; D.turret(body, [s * 71.6 * e, 26.9, 0], s > 0 ? '+x' : '-x', 3.0, i); }); k = D.kits[1]; k.on([0, -66, 0], '-y', () => { const mb = k.mb, was = mb.lamp, q = { seg: F ? 6 : 24, flat: F }; k.lathe([[8.6, -0.4], [8.6, 1.4], [7.4, 1.8], [7, 0.6]], q, 'steel'); mb.lamp = HEAT + 11; mb.setMaterial(CORE[0], CORE[1], CORE[2], 1, 1, 0.4, 0, 0); k.lathe([[7, 0.6], [0, 0.3]], q); mb.lamp = was; }); k = D.kits[2]; if (F) { for (const s of [-1, 1]) D.fin(k, [[0, 100, s * 4], [0, 88, s * 6], [0, 112, s * 11]], 1.0, 'band'); }
    D.nav(k, [0, 117, 0], '+y', F ? 'red' : 'white', 'beacon', 0); k = body; for (const [x, z, p] of [[72, 0, 0.2], [-72, 0, 0.45], [0, 72, 0.7], [0, -72, 0.95]]) D.nav(k, [x * e, 30, z * e], x > 0 ? '+x' : x < 0 ? '-x' : z > 0 ? '+z' : '-z', F ? 'red' : x > 0 ? 'green' : 'red', 'flash', p); k.on([0, 36.45, 22], '+y', () => { D.wound(k, 14, 0, 5, 6, 0); D.wound(k, -20, 4, 5, 6, 1); D.wound(k, 26, -24, 6, 5, 1); });
    D.fires = [[30, 37, 20], [-30, 37, -20], [20, 37, -40], [-24, 37, 36], [52, 37, 6], [-54, 37, -4], [0, 80, 20], [30, 80, 0], [-30, 80, 0], [0, 104, 0], [10, 37, 14], [-10, 37, -16]];
  };
  // ---- TRIDENT (Warrior 32): three engines round a spine, one of them on a mast that leans forward
  DESIGN.TRIDENT = function* (D) {
    const F = D.F, B = { mat: 'band', size: 5 }, G = { mat: 'hull2', size: 3 }; let k = D.k(0, 0, 0);
    D.body(k, [[-17.5, 3.6, 2.2, 0, G], [-13, 4.6, 2.9, 0, {}], [6, 5.0, 3.0, 0, {}], [24, 4.6, 2.9, 0, G], [33.5, F ? 1.2 : 2.8, F ? 1.0 : 2.0, 0]], { ends: ['torn', true] }); k.on([0, 2.9, -6], '+y', () => D.ridge(k, 0, -3, 5, 3)); D.nav(k, [0, 0, 33.8], '+z', F ? 'red' : 'white', 'flash', 0.6); yield;
    k = D.k(0, 0, -30);
    if (F) { D.body(k, [[-41, 2.0, 0.8, -0.8, B], [-36.5, 5.2, 2.8, -0.4, {}], [-30, 6.8, 4.3, 0, {}], [-22, 6.8, 4.4, 0, B], [-18.5, 5.8, 3.8, 0, G], [-15.5, 3.8, 2.4, 0]], { ends: [true, 'torn'] }); for (const s of [-1, 1]) D.fin(k, [[s * 3.4, 0, -37], [s * 6.6, 0, -29], [s * 5.4, -0.6, -47]], 1.1, 'band'); D.fin(k, [[0, 4.2, -22], [0, 4.2, -31], [0, 9.4, -19]], 0.8, 'dark'); }
    else D.body(k, [[-39, 3.4, 2.4, 0, B], [-36.5, 5.0, 3.5, 0, {}], [-30, 6.3, 4.4, 0, {}], [-22, 6.5, 4.5, 0, B], [-18.5, 6.0, 4.0, 0, G], [-15.5, 4.0, 2.6, 0]], { ends: [true, 'torn'] }); yield;
    for (const s of [-1, 1]) flank(k, s, F ? 6.75 : 6.45, 0, -26, (X) => { D.rows(k, X(0), F ? -0.4 : 0.1, 8, F ? 1 : 2); }); k.on([0, 4.4, -28], '+y', () => { for (const q of [-1, 1]) k.hatch(q * 1.8, 1.4, 2.8, 2.8).hatch(q * 1.8, -1.8, 2.8, 2.8); D.wound(k, 0.4, -5, 2.6, 2.6, 0); }); k.on([0, F ? -0.8 : 0, F ? -41.05 : -39.05], '-z', () => { if (F) D.slit(k, 0, 0.1, 2.6, 0.4, { program: 'breathe' }); else k.window(0, 0.4, 4.6, 1.2, { rooms: 3 }); }); D.nav(k, [0, F ? -0.8 : 0, F ? -41.4 : -39.2], '-z', F ? 'red' : 'white', 'flash', 0); D.turret(k, [0, -4.4, -26], -1, 1.4); yield;
    for (const s of [-1, 1]) {
      k = D.k(s * 8, -3, 14); D.wing(k, s, [[3.6, 5, 28, -5.6, 0.8, {}], [8.6, 5, 27, -6.6, -0.4, B], [12, 1.4, 23.6, -7.4, -1.6, {}], [18.8, -4, 15, -11.4, -6.6]], { ends: ['torn', 'torn'] }); k.on([s * 8.4, 0.0, 17], '+y', () => k.vent(0, 0, 3.2, 8)); yield;
      D.body(k, F ? [[-23, 0.6, 0.5, -10, B], [-14, 3.2, 2.4, -10, {}], [-8, 3.9, 2.9, -10, {}], [6, 3.9, 2.9, -10, G], [14.6, 3.2, 2.6, -10]] : [[-18, 2.0, 1.7, -10, B], [-15, 3.4, 2.6, -10, {}], [-9, 3.8, 2.9, -10, {}], [6, 3.8, 2.9, -10, G], [14.6, 3.3, 2.7, -10]], { x: s * 21 }); D.engine(k, s * 21, -10, 14.6, 2.3, 3.2); if (F) D.fin(k, [[s * 22, -12.4, 14], [s * 22, -12.4, 1], [s * 24.6, -18, 17]], 0.7, 'band');
      flank(k, s, 24.8, -10, 0, (X) => { D.rows(k, X(-2), F ? -0.3 : 0.1, 6, 1); k.number(X(-8.4), 0.1, 2.0, s > 0 ? '1' : '2', { plate: null, paint: F ? 'line' : 'band' }); k.vent(X(5), 0.1, 3, 1.4); }); D.turret(k, [s * 21, -13, 7], -1, 1.2, s > 0 ? 1 : 2); D.nav(k, [s * 24.9, -10, -7], s > 0 ? '+x' : '-x', F ? 'red' : s > 0 ? 'green' : 'red', 'flash', 0.3 + 0.2 * s); yield;
    }
    k = D.k(0, 10, 15);                                            // the mast: broad at the foot behind, it leans forward to the upper engine
    D.sail(k, [[1.6, 3.2, 6, 33, {}], [8.2, 2.8, 8, 31.5, {}], [9.4, 2.7, 7, 24, B], [12.6, 2.7, 1.5, 22.5, {}], [18.6, 3.2, -1, 18]], {}); for (const s of [-1, 1]) flank(k, s, 2.85, 13.6, 12, (X) => { D.rows(k, X(0), 1.6, 12, 2); D.slit(k, X(10), -8.4, 6, 0.26); }); flank(k, 1, 3.1, 5, 20, (X) => k.number(X(-3), 0, 3.4, '32', { plate: null, paint: F ? 'line' : 'band' })); flank(k, -1, 3.1, 5, 20, (X) => k.number(X(-3), 0, 3.4, '32', { plate: null, paint: F ? 'line' : 'band' })); yield;
    D.body(k, F ? [[-26, 0.6, 0.5, 19.4, B], [-15, 3.8, 2.2, 19.8, {}], [-9, 4.6, 2.8, 20, {}], [6, 4.6, 2.8, 20, B], [9, 4.3, 2.6, 20, G], [14.6, 3.2, 2.5, 20]] : [[-18, 2.6, 1.8, 20, B], [-15, 4.0, 2.6, 20, {}], [-9, 4.5, 2.8, 20, {}], [5, 4.5, 2.8, 20, B], [8.5, 4.3, 2.6, 20, G], [14.6, 3.3, 2.6, 20]]); D.engine(k, 0, 20, 14.6, 2.3, 3.2); D.bridge(k, 0, 22.5, -9, 7.0, 2.6, 4.6); k.block(-2.6, 22.5, -4.4, 2.6, 24.4, 2, { size: 2.4, mat: 'hull2', faces: '+x-x+y+z' });
    for (const s of [-1, 1]) flank(k, s, 4.55, 20, -2, (X) => D.rows(k, X(0), F ? -0.2 : 0.1, 9, 1)); D.turret(k, [0, 22.7, 9], 1, 1.3, 0); D.masts(k, 0, 24.4, -1.6, F ? 6 : 5); k.on([0, 22.8, 4.4], '+y', () => D.wound(k, 0, 0, 2.6, 2, 1));
    if (D.fine) { yield; D.crew(D.k(0, 0, -30), -4.4, -33, 4.4, -22, 4.45, 3); D.crew(D.k(0, 20, 0), -3, -2, 3, 8, 22.75, 2); }
    D.fires = [[0, 3, -8], [3, 4.4, -24], [-3, 4.4, -32], [21, -7.2, -4], [-21, -7.2, 4], [8, 0, 12], [-8, 0, 20], [2, 22.8, 6], [0, 3, 28]];
  };
  // ---- RAMPART (Warrior 34): a broad platform for guns, engines on short wings, it can stand on its legs
  DESIGN.RAMPART = function* (D) {
    const F = D.F, B = { mat: 'band', size: 5 }, G = { mat: 'hull2', size: 3 }; let k = D.k(0, 0, 0);
    D.body(k, [[-18, 6.4, 1.9, 0, G], [-14, 8.4, 2.5, 0, {}], [2, 8.6, 2.6, 0, {}], [24, 8.6, 2.6, 0, G], [30.5, 6.6, 2.4, 0]], { ends: ['torn', true] }); D.engine(k, 0, 0, 30, 2.2, 3.0); for (const q of [-1, 1]) k.on([q * 5.2, 0, 30.6], '+z', () => k.vent(0, 0, 2.6, 2)); k.on([0, 2.6, 0], '+y', () => { D.ridge(k, 0, -28, -4, 5.6); k.hatch(0, 6, 5.6, 5.6).stripes(0, 9.8, 6, 0.5); }); yield;
    k = D.k(0, 0, -24); D.body(k, F ? [[-38, 1.2, 0.7, -1, B], [-32.5, 9.4, 3.2, -0.4, {}], [-27, 13.0, 5.4, 0, {}], [-20, 12.8, 5.8, 0, B], [-15.6, 9.4, 4.2, 0]] : [[-33.6, 7.4, 3.6, 0, B], [-31, 10.6, 5.0, 0, {}], [-27, 12.5, 6.0, 0, {}], [-20, 12.5, 6.1, 0, B], [-15.6, 9.6, 4.6, 0]], { ends: [true, 'torn'] }); if (F) for (const s of [-1, 1]) D.fin(k, [[s * 11.6, 0, -20], [s * 11.6, 0, -31], [s * 14.4, -0.8, -42]], 1.4, 'band'); yield;
    for (const s of [-1, 1]) flank(k, s, F ? 12.9 : 12.55, 0, -24, (X) => D.rows(k, X(0), F ? -0.6 : 0, 6, F ? 1 : 2)); k.on([0, F ? 5.6 : 6.0, -23.5], '+y', () => { for (let i = 0; i < 2; i++) for (const q of [-1, 1]) k.hatch(q * 5.6, 1.8 - i * 3.6, 3.2, 3.2); D.wound(k, 0, -2.4, 3.4, 2.6, 0); }); k.on([0, F ? -0.9 : 0, F ? -37.6 : -33.65], '-z', () => { if (F) D.slit(k, 0, 0.2, 1.8, 0.4); else k.window(0, 1.2, 10, 1.3, { rooms: 7 }).intake(0, -1.6, 8, 1.6, 1.2); }); D.turret(k, [0, F ? 5.7 : 6.1, -19], 1, 1.7); D.nav(k, [0, F ? -1 : 0, F ? -38.4 : -33.8], '-z', F ? 'red' : 'white', 'flash', 0); yield;
    for (const s of [-1, 1]) {
      k = D.k(s * 16, 4, 16); const E = F ? { a: 0.86, b: 0.62, lo: -0.4, hi: 0.2 } : { a: 0.84, b: 0.78, lo: -0.6, hi: 0.6 }; D.body(k, [[-2.4, 6.2, 3.4, 3.4, B], [1.6, 8.3, 5.6, 4.0, {}], [18, 8.4, 6.0, 4.1, B], [23, 8.4, 6.0, 4.1, G], [33, 6.8, 4.4, 3.8]], { x: s * 16, q: E }); yield;
      flank(k, s, 24.35, 4, 0, (X) => {}); k.on([s * 16, 10.1, 12], '+y', () => { D.ridge(k, -s * 4.6, -8, 10, 2.6); k.ribs(s * 2.4, 6.5, 6, 6, 6, { w: 0.28, h: 0.45, mat: 'dark' }); D.wound(k, s * 2.6, -6.4, 3, 3, s > 0 ? 0 : 1); }); D.turret(k, [s * 17.4, 10.1, 9.6], 1, 2.1); k.on([s * 16, 4, 33], '+z', () => { k.vent(0, 1.2, 7, 2.6); D.rows(k, 0, -1.8, 7, 1); }); k.on([s * 16, 3.6, -2.5], '-z', () => { k.window(0, 1.4, 8, 1.2, { rooms: 6 }); k.vent(0, -1.0, 6, 1.4); }); k.on([-s * 0 + s * 7.6, 5.4, 12], s > 0 ? '-x' : '+x', () => D.rows(k, 0, 0, 14, 1));
      D.wing(k, s, [[23, 9.6, 26, -2.4, 10.4, {}], [28, 11, 25, -2.6, 8.6, B], [33.4, 11.6, 24.4, -4.6, 1.6]], { ends: ['torn', 'torn'] }); yield;
      k = D.k(s * 38, -2, 0); D.body(k, F ? [[-29, 0.8, 0.6, -2, B], [-20, 4.6, 3.0, -2, {}], [-12, 6.6, 4.5, -2, {}], [6, 6.6, 4.5, -2, B], [10, 6.4, 4.4, -2, G], [18.5, 4.6, 3.8, -2]] : [[-22.4, 3.4, 2.6, -2, B], [-19.4, 5.2, 3.6, -2, {}], [-12, 6.4, 4.4, -2, {}], [6, 6.5, 4.5, -2, B], [10, 6.4, 4.4, -2, G], [18.5, 4.8, 3.9, -2]], { x: s * 38 }); D.engine(k, s * 38, -2, 18.4, 3.2, 4.2); yield;
      flank(k, s, 44.5, -2, -4, (X) => { D.rows(k, X(-3), F ? -0.3 : 0.1, 8, 1); k.number(X(4.4), 0.1, 2.6, s > 0 ? '1' : '2', { plate: null, paint: F ? 'line' : 'band' }); }); if (!F) k.on([s * 38, -2, -22.45], '-z', () => k.intake(0, 0, 4.4, 2.8, 1.4)); D.turret(k, [s * 44.4, -2, 13.5], [[s, 0, 0], [0, 1, 0]], 1.5, s > 0 ? 1 : 0); D.nav(k, [s * 44.7, -2, -13], s > 0 ? '+x' : '-x', F ? 'red' : s > 0 ? 'green' : 'red', 'flash', 0.3 + 0.2 * s); k.on([s * 38, 2.5, -4], '+y', () => { k.vent(0, 0, 3.4, 7); D.wound(k, 0, 7.4, 2.8, 3, 1); });
      D.sail(k, [[-22.6, 3.4, 8.6, 23.4, { mat: 'dark', size: 3 }], [-20.6, 3.0, 9.4, 22.6, G], [-19.6, 2.1, 11.6, 20.4, {}], [-9, 2.2, 11.4, 20.6, B], [-5.4, 2.4, 11, 21]], { x: s * 38, ends: [true, false] }); if (D.near) { k.tube([s * 38, -6, 8], [s * 38, -18, 11.6], 0.5, 0.42, 10, 'steel'); k.tube([s * 38, -6, 24.4], [s * 38, -18, 20.6], 0.5, 0.42, 10, 'steel'); } if (F) D.fin(k, [[s * 40, 2.2, 18], [s * 40, 2.2, 4], [s * 43, 9.6, 21]], 0.8, 'band'); yield;
    }
    k = D.k(0, 0, 10); k.block(-5.4, 2.4, 0, 5.4, 7.0, 14, { size: 3, mat: 'hull', faces: '+x-x+y+z-z' }); D.bridge(k, 0, 7.0, 6, 9.4, 3.2, 6.0); k.block(-3.6, 7.0, 12.2, 3.6, 9.6, 14, { size: 2.6, mat: 'hull2', faces: '+x-x+y+z' }); k.on([0, 5, -0.1], '-z', () => D.rows(k, 0, 0, 8, 1)); D.masts(k, 3, 7.0, 13, F ? 8 : 6); if (!F) k.dish(-2.8, 9.6, 13, 1.5); k.on([0, -2.7, 4], '-y', () => { D.ridge(k, 0, -18, 12, 5); });
    if (D.fine) { yield; D.crew(D.k(0, 0, -24), -9.4, -29, 9.4, -19, F ? 5.7 : 6.1, 4); for (const s of [-1, 1]) D.crew(D.k(s * 16, 4, 16), s * 16 - 6, 3, s * 16 + 6, 23, 10.15, 4); }
    D.fires = [[0, 2.8, -8], [16, 10.2, 4], [-16, 10.2, 22], [18, 10.2, 26], [-14, 10.2, 8], [6, 6, -24], [-7, 6, -20], [38, 2.6, -8], [-38, 2.6, 6], [0, 7.2, 16]];
  };
  // ---- GANTRY (Darkworld, Plastic 32): an arch between two pods, the bridge on top of it, swept blades outside
  DESIGN.GANTRY = function* (D) {
    const F = D.F, B = { mat: 'band', size: 5 }, G = { mat: 'hull2', size: 3 }, top = D.kits[0]; let k = top;
    D.body(k, F ? [[-25.4, 1.2, 0.9, 18.4, B], [-19, 6.8, 3.2, 19.4, {}], [-12, 10.4, 4.6, 20, {}], [14, 10.6, 4.7, 20, B], [19, 10.4, 4.6, 20, G], [32.6, 7.0, 3.2, 20.4]] : [[-19.5, 5.4, 3.0, 20, B], [-16.6, 8.4, 4.2, 20, {}], [-10, 10.3, 4.6, 20, {}], [16, 10.5, 4.7, 20, B], [20, 10.3, 4.6, 20, G], [32.6, 7.6, 3.4, 20.2]]); yield;
    for (const s of [-1, 1]) { flank(k, s, F ? 10.55 : 10.4, 20, 2, (X) => { D.rows(k, X(-3), F ? -0.6 : 0, 14, F ? 1 : 2); if (!F) k.number(X(8.4), 0.1, 3, '32', { plate: null, paint: 'band' }); }); } D.bridge(k, 0, 24.5, -9, 9.0, 2.9, 5.6); k.block(-3.8, 24.5, -3.2, 3.8, 26.8, 8, { size: 2.6, mat: 'hull2', faces: '+x-x+y+z' }); k.on([0, 24.7, 20], '+y', () => { D.ridge(k, 0, -9, 7, 4.4); D.wound(k, 6, 2, 3, 3.4, 0).wound(k, -6, -5, 3, 3, 1); });
    k.on([0, F ? 18.4 : 20, F ? -25.7 : -19.55], '-z', () => { if (F) D.slit(k, 0, 0.1, 1.6, 0.5); else k.window(0, 0.6, 7.6, 1.4, { rooms: 5 }).intake(0, -1.4, 6, 1.2, 1); }); D.turret(k, [0, 15.3, 24], -1, 1.6, 2); D.turret(k, [0, 24.6, 28.4], 1, 1.4); D.masts(k, 2.4, 26.8, 6, F ? 7 : 5.4); D.nav(k, [0, 20.2, 32.9], '+z', F ? 'red' : 'white', 'flash', 0.6); D.nav(k, [0, F ? 18.4 : 20, F ? -26.1 : -19.8], '-z', F ? 'red' : 'white', 'flash', 0); yield;
    k = D.piece(3); D.body(k, [[-1.4, 6.6, 1.8, -2, G], [1.4, 8.4, 2.4, -2, {}], [13, 8.6, 2.5, -2, G], [17, 6.6, 2.0, -2]]); k.on([0, 0.5, 7], '+y', () => { k.sign(0, 0, 9, 9, 'ring', { on: 'hull', paint: 'line', out: 0.12 }); }); k.on([0, -4.6, 7], '-y', () => D.ridge(k, 0, -6, 6, 4.6)); yield;
    for (const s of [-1, 1]) {
      k = D.piece(s > 0 ? 1 : 2); D.wing(k, s, [[7.6, 1.4, 19.4, 15.4, 23, {}], [12, 5, 24.6, 10.4, 17.6, {}], [17, 7, 25, 5.8, 12.4, B], [21, 7.4, 25, 1.6, 8.4, {}], [26, 7, 26, -2, 3.8]], { ends: ['torn', false] }); yield;      // the arch
      D.wing(k, s, [[7.8, 1.6, 17, -4.4, 0.6, {}], [16.6, 9, 24, -4.5, 0.5, B], [20, 11, 29, -4.6, 0.6, {}], [25, 12.6, 30.4, -4.6, 0.6]], { ends: ['torn', false] }); yield;
      D.body(k, F ? [[-26, 0.6, 0.6, -2, B], [-17, 3.4, 3.4, -2, {}], [-10, 4.5, 4.5, -2, {}], [16, 4.6, 4.6, -2, B], [20, 4.5, 4.5, -2, G], [31, 3.8, 3.8, -2]] : [[-19, 2.4, 2.4, -2, B], [-16, 3.8, 3.8, -2, {}], [-10, 4.4, 4.5, -2, {}], [16, 4.5, 4.6, -2, B], [20, 4.4, 4.5, -2, G], [31, 3.8, 3.9, -2]], { x: s * 28 }); D.engine(k, s * 28, -2, 31, 3.0, 4.0); if (!F) k.on([s * 28, -2, -19.05], '-z', () => k.intake(0, 0, 2.8, 2.4, 1.2)); yield;
      flank(k, s, 32.5, -2, 0, (X) => { D.rows(k, X(-4), F ? -0.3 : 0.1, 10, F ? 1 : 2); k.number(X(6), 0.1, 2.8, s > 0 ? '1' : '2', { plate: null, paint: F ? 'line' : 'band' }); }); k.on([s * 28, 2.6, 4], '+y', () => { D.ridge(k, 0, -4, 12, 2.4); D.wound(k, 0, -8.6, 2.6, 3.4, s > 0 ? 1 : 0); }); D.turret(k, [s * 29, -6.6, 26], -1, 1.5, s > 0 ? 1 : 0); D.turret(k, [s * 28, 2.6, -11.5], 1, 1.4);
      D.wing(k, s, F ? [[31.6, 15, 33, -4.6, 0.6, {}], [39, 26, 42, -4.4, 0.4, B], [48.5, 35, 48, -3.4, -0.6, { mat: 'dark' }], [54, 46, 54, -2.6, -1.6]] : [[31.6, 16, 33, -4.6, 0.6, {}], [39, 25, 40.6, -4.5, 0.5, {}], [44, 29, 45, -4.4, 0.4, B], [48.6, 34, 47.4, -3.6, -0.4]], { ends: ['torn', true] }); yield;
      D.nav(k, [s * (F ? 53.8 : 48.7), -2, F ? 52 : 42], s > 0 ? '+x' : '-x', F ? 'red' : s > 0 ? 'green' : 'red', 'flash', 0.3 + 0.2 * s); if (!F) D.fin(k, [[s * 45, 0.3, 46], [s * 45, 0.3, 34], [s * 46.4, 7.6, 46.5], [s * 46.4, 7.6, 49]], 0.7, 'band'); else D.fin(k, [[s * 40, 0.3, 41], [s * 40, 0.3, 28], [s * 43, 8.4, 45]], 0.7, 'dark'); yield;
    }
    if (D.fine) { yield; D.crew(D.kits[0], -7.2, 9, 7.2, 26, 24.7, 4); D.crew(D.kits[3], -5.6, 2, 5.6, 14, 0.55, 3); }
    D.fires = [[4, 24.8, 14], [-5, 24.8, 24], [0, 24.8, -12], [28, 2.8, 14], [-28, 2.8, -2], [0, 0.6, 8], [14, 0.6, 14], [-20, 0.6, 20], [38, 0.6, 30], [-38, 0.6, 32]];
  };
  // ---- HALO (Darkworld, Plastic 34): a closed ring of wings, swept back, round a lower hull and an upper deck
  DESIGN.HALO = function* (D) {
    const F = D.F, B = { mat: 'band', size: 5 }, G = { mat: 'hull2', size: 3 }, top = D.kits[0]; let k = D.piece(3);
    D.body(k, F ? [[-45, 0.6, 0.5, -1.4, B], [-37, 2.8, 1.9, -1.2, {}], [-28, 4.0, 2.4, -1, {}], [-24, 6.2, 2.9, -1, {}], [-8, 6.6, 3.0, -1, B], [-4, 9.6, 3.2, -1, {}], [22, 10.4, 3.5, -1, G], [30.6, 6.6, 3.0, -1]] : [[-39.5, 2.0, 1.6, -1, B], [-37, 3.2, 2.3, -1, {}], [-27.5, 3.9, 2.6, -1, {}], [-24.5, 5.8, 3.0, -1, {}], [-8, 6.4, 3.1, -1, B], [-4, 9.4, 3.3, -1, {}], [22, 10.2, 3.5, -1, G], [30.6, 7.0, 3.1, -1]]); D.engine(k, 0, -1, 30.6, 2.5, 3.6); yield;
    for (const s of [-1, 1]) flank(k, s, F ? 6.45 : 6.2, -1, -16, (X) => D.rows(k, X(0), F ? -0.2 : 0.1, 11, 1)); k.on([0, 2.3, 6], '+y', () => { D.ridge(k, 0, -20, 8, 4.2); D.wound(k, 5.6, -6, 3, 3.6, 0); k.hatch(-5.6, -4, 3.2, 3.2).hatch(-5.6, 0, 3.2, 3.2); }); D.turret(k, [0, 2.0, -20], 1, 1.5); D.nav(k, [0, F ? -1.4 : -1, F ? -45.4 : -39.8], '-z', F ? 'red' : 'white', 'flash', 0); yield;
    k = top; D.body(k, F ? [[-27, 0.8, 0.6, 20.4, B], [-18, 4.4, 2.2, 20.8, {}], [-12, 6.3, 3.3, 21, {}], [16, 6.5, 3.4, 21, B], [20, 6.3, 3.3, 21, G], [32.6, 4.4, 2.4, 21]] : [[-19, 3.2, 2.0, 21, B], [-16, 5.2, 3.0, 21, {}], [-11, 6.2, 3.4, 21, {}], [16, 6.4, 3.4, 21, B], [20, 6.2, 3.3, 21, G], [32.6, 4.8, 2.6, 21]]); yield;
    for (const s of [-1, 1]) flank(k, s, F ? 6.4 : 6.3, 21, 2, (X) => { D.rows(k, X(-3), F ? -0.2 : 0.1, 13, F ? 1 : 2); if (!F) k.number(X(8), 0.1, 2.6, '34', { plate: null, paint: 'band' }); }); D.bridge(k, 0, 24.2, -8.6, 7.6, 2.8, 5.0); k.block(-3, 24.2, -3.4, 3, 26.4, 6, { size: 2.6, mat: 'hull2', faces: '+x-x+y+z' }); k.on([0, 24.4, 18], '+y', () => { k.vent(0, -2, 3.2, 6); D.wound(k, 0, 6, 3, 3, 1); }); D.turret(k, [0, 24.3, 28], 1, 1.4); D.masts(k, 0, 26.4, 4, F ? 7 : 5.4); D.nav(k, [0, 21, 32.8], '+z', F ? 'red' : 'white', 'flash', 0.6); if (!F) k.on([0, 21, -19.05], '-z', () => k.window(0, 0.4, 4.6, 1.2, { rooms: 3 })); yield;
    for (const s of [-1, 1]) {
      k = D.piece(s > 0 ? 1 : 2); D.wing(k, s, [[5.4, 0, 33.5, 16.4, 22, {}], [10, 3, 36, 15.2, 20.8, {}], [17.5, 10, 41, 11.8, 17.4, B], [21, 13, 44, 9.4, 15.0, {}], [26.4, 17, 47, 6.4, 11.6]], { ends: ['torn', 'torn'] }); yield;      // the upper half of the ring
      D.wing(k, s, [[8.6, -1.4, 35, -3.4, 2.4, {}], [14, 3, 39, -2.6, 3.8, {}], [20.4, 8, 45, 0.2, 6.0, B], [23, 9.6, 47, 2.0, 7.2, {}], [27, 13, 48, 4.4, 9.2]], { ends: ['torn', 'torn'] }); yield;
      D.body(k, F ? [[-12, 0.5, 0.5, 7, B], [0, 2.4, 2.2, 7, {}], [8, 3.0, 3.1, 7, {}], [34, 3.1, 3.2, 7, B], [38, 3.0, 3.1, 7, G], [46.6, 2.5, 2.5, 7]] : [[-3, 1.4, 1.4, 7, B], [0, 2.4, 2.4, 7, {}], [6, 3.0, 3.1, 7, {}], [34, 3.0, 3.2, 7, B], [38, 3.0, 3.1, 7, G], [46.6, 2.5, 2.6, 7]], { x: s * 28 }); D.engine(k, s * 28, 7, 46.6, 2.1, 2.8); yield;
      flank(k, s, 31.0, 7, 22, (X) => { D.rows(k, X(-5), F ? -0.2 : 0.1, 9, 1); k.number(X(6), 0, 2.2, s > 0 ? '1' : '2', { plate: null, paint: F ? 'line' : 'band' }); }); D.turret(k, [s * 28, 10.2, 36], 1, 1.4, s > 0 ? 0 : 1); D.turret(k, [s * 16, -1.7, 32], -1, 1.3, s > 0 ? 2 : 3); D.nav(k, [s * 31.2, 7, 12], s > 0 ? '+x' : '-x', F ? 'red' : s > 0 ? 'green' : 'red', 'flash', 0.3 + 0.2 * s);
      if (F) D.fin(k, [[s * 29, 9.6, 46], [s * 29, 9.6, 30], [s * 32, 16.6, 50]], 0.8, 'band'); else D.fin(k, [[s * 28, 9.8, 46], [s * 28, 9.8, 38], [s * 28.8, 15, 46.6], [s * 28.8, 15, 49]], 0.7, 'band'); yield;
    }
    if (D.fine) { yield; D.crew(D.kits[0], -4.4, 8, 4.4, 26, 24.45, 3); D.crew(D.kits[3], -7, 0, 7, 20, 2.45, 4); }
    D.fires = [[4, 2.6, 2], [-5, 2.6, 16], [0, 2.4, -14], [3, 24.6, 14], [-3, 24.6, 24], [28, 10.2, 18], [-28, 10.2, 28], [16, 18, 24], [-17, 17, 20], [0, 2.4, 24]];
  };
  // ---- CROSSBOW (Space 32): broad wings with four engines, a high deck on a mast that reaches far over the nose
  DESIGN.CROSSBOW = function* (D) {
    const F = D.F, B = { mat: 'band', size: 5 }, G = { mat: 'hull2', size: 3 }; let k = D.k(0, -1, 10);
    D.body(k, F ? [[-33, 5.4, 1.6, -0.9, G], [-28, 10.6, 2.3, -0.9, {}], [-6, 11.6, 2.5, -0.9, B], [-2, 16.4, 3.4, -1, {}], [22, 16.6, 3.5, -1, G], [30.6, 14.6, 3.1, -1]] : [[-33, 7.0, 1.9, -0.9, G], [-29.5, 10.2, 2.4, -0.9, {}], [-6, 11.4, 2.6, -0.9, B], [-2, 16.0, 3.5, -1, {}], [22, 16.4, 3.6, -1, G], [30.6, 14.8, 3.2, -1]], { ends: ['torn', true] }); yield;
    for (const q of [-1, 1]) { D.engine(k, q * 12, -1, 30.4, 2.4, 3.6); k.on([q * 5.4, -1, 30.7], '+z', () => k.vent(0, 0, 6.4, 2.2)); flank(k, q, F ? 11.2 : 10.9, -0.9, -17, (X) => D.rows(k, X(0), 0, 13, 1)); k.on([q * 9.4, 2.6, 12], '+y', () => { D.ridge(k, 0, -14, 10, 4); }); k.on([q * 6, 1.7, -17], '+y', () => { k.hatch(0, 6, 3, 3).hatch(0, 2.4, 3, 3); D.wound(k, 0, -4, 3, 3.6, q > 0 ? 0 : 1); }); D.turret(k, [q * 9, 2.6, 27], 1, 1.4); } k.on([0, -4.6, 10], '-y', () => { D.ridge(k, 0, -18, 14, 5); k.greebles(6, -12, 7, 20, { n: 0.25, h: 0.6 }); k.greebles(-13, -12, 7, 20, { n: 0.25, h: 0.6 }); }); D.turret(k, [0, -4.4, -6], -1, 1.7); yield;
    k = D.k(0, -1, -36); D.body(k, F ? [[-48, 0.5, 0.4, -1.2, B], [-40, 3.0, 1.2, -1, {}], [-35, 4.4, 1.6, -1, G], [-31, 4.8, 1.6, -0.9]] : [[-41.6, 1.8, 1.1, -1, B], [-39, 3.6, 1.6, -1, {}], [-34, 4.4, 1.8, -1, G], [-31, 5, 1.8, -0.9]], { ends: [true, 'torn'] }); D.turret(k, [0, F ? 0.4 : 0.7, -35], 1, 1.3, 2); D.nav(k, [0, F ? -1.2 : -1, F ? -48.4 : -42], '-z', F ? 'red' : 'white', 'flash', 0); yield;
    for (const s of [-1, 1]) {
      k = D.k(s * 24, -1, 16); D.wing(k, s, F ? [[14, -4, 31, -3.4, 1.4, {}], [23, -1, 32, -3.0, 0.9, B], [27, 6, 32.6, -2.9, 0.8, {}], [34, 8, 32.8, -3.0, 0.9]] : [[14, -3, 31, -3.4, 1.4, {}], [23, 1, 32, -3.1, 1.0, B], [26, 5, 32.6, -3.0, 1.0, {}], [34, 8, 32.8, -3.1, 1.0]], { ends: ['torn', false] }); k.on([s * 24.6, 1.05, 20], '+y', () => { k.vent(0, -2, 6, 7); D.wound(k, s * 1.6, 8.4, 3.2, 3.6, s > 0 ? 1 : 0); k.number(-s * 5.2, -5, 3, s > 0 ? '1' : '2', { plate: null, paint: F ? 'line' : 'band' }); }); yield;
      D.body(k, F ? [[-9, 0.6, 0.5, -1, B], [2, 3.4, 2.6, -1, {}], [8, 4.5, 3.4, -1, {}], [20, 4.6, 3.4, -1, B], [23, 4.5, 3.4, -1, G], [30.6, 3.8, 3.0, -1]] : [[-3, 2.2, 1.8, -1, B], [0, 3.6, 2.8, -1, {}], [6, 4.4, 3.4, -1, {}], [20, 4.5, 3.5, -1, B], [23, 4.4, 3.4, -1, G], [30.6, 3.8, 3.1, -1]], { x: s * 36 }); D.engine(k, s * 36, -1, 30.4, 2.6, 3.6); if (!F) k.on([s * 36, -1, -3.05], '-z', () => k.intake(0, 0, 2.6, 1.8, 1)); yield;
      flank(k, s, 40.5, -1, 14, (X) => { D.rows(k, X(-2), F ? -0.2 : 0.1, 8, 1); k.vent(X(6), 0, 3, 1.5); }); D.turret(k, [s * 36.4, 2.4, 9], 1, 1.6, s > 0 ? 0 : 1); D.nav(k, [s * 40.7, -1, 6], s > 0 ? '+x' : '-x', F ? 'red' : s > 0 ? 'green' : 'red', 'flash', 0.3 + 0.2 * s); if (F) { D.fin(k, [[s * 37, 2.0, 30], [s * 37, 2.0, 14], [s * 40, 9.6, 34]], 0.8, 'band'); D.fin(k, [[s * 37, -4.0, 30], [s * 37, -4.0, 18], [s * 39, -9.6, 33]], 0.7, 'dark'); } else D.fin(k, [[s * 36, 2.3, 31], [s * 36, 2.3, 21], [s * 36.6, 8.8, 32], [s * 36.6, 8.8, 34.6]], 0.7, 'band'); yield;
    }
    k = D.k(0, 9, 14); D.sail(k, [[1.2, 3.4, -8, 34, {}], [6.4, 2.8, -7, 33.4, B], [9, 2.7, -7, 33.2, {}], [16.8, 3.2, -9, 33]]); for (const s of [-1, 1]) flank(k, s, 2.85, 11.6, 14, (X) => { D.rows(k, X(0), 1.2, 24, 2); D.slit(k, X(16), 0, 0.26, 5); }); flank(k, 1, 3.1, 4.6, 10, (X) => k.number(X(0), 0, 3, '32', { plate: null, paint: F ? 'line' : 'band' })); flank(k, -1, 3.1, 4.6, 10, (X) => k.number(X(0), 0, 3, '32', { plate: null, paint: F ? 'line' : 'band' })); yield;
    k.wedge([[-1.5, 0.4, -27], [1.5, 0.4, -27], [1.5, 0.4, -23], [-1.5, 0.4, -23]].reverse(), [[-1.7, 16.6, -9], [1.7, 16.6, -9], [1.7, 16.6, -4], [-1.7, 16.6, -4]].reverse(), 'hull2'); for (const y of [5, 10]) k.on([0, y, -26 + y * 1.06], '-z', () => k.lamp(0, 0.4, 'dot', { color: F ? 'red' : 'light', r: 0.16 }));
    D.body(k, F ? [[-27, 0.8, 0.6, 19.2, B], [-18, 3.6, 2.6, 19.8, {}], [-11, 4.7, 4.3, 20, {}], [18, 4.8, 4.4, 20, B], [22, 4.7, 4.3, 20, G], [33, 3.2, 2.8, 20.4]] : [[-19, 2.4, 2.4, 20, B], [-16.4, 3.8, 3.8, 20, {}], [-10, 4.5, 4.4, 20, {}], [18, 4.6, 4.5, 20, B], [22, 4.5, 4.4, 20, G], [33, 3.4, 3.0, 20.2]]); yield;
    for (const s of [-1, 1]) flank(k, s, F ? 4.75 : 4.55, 20, 4, (X) => D.rows(k, X(0), F ? -0.8 : 0, 22, F ? 1 : 2)); D.bridge(k, 0, 24.2, -8, 7.4, 2.8, 5.2); k.block(-2.8, 24.2, -2.4, 2.8, 26.6, 9, { size: 2.6, mat: 'hull2', faces: '+x-x+y+z' }); k.on([0, 24.4, 19], '+y', () => { D.ridge(k, 0, -4, 7, 2.6); D.wound(k, 0, -9, 2.8, 3, 1); }); k.on([0, 20.3, 33.2], '+z', () => k.vent(0, 0, 3.4, 2.6)); D.masts(k, 0, 26.6, 7, F ? 7 : 5.4); if (!F) k.dish(0, 26.6, 1.2, 1.5).on([0, 20, -19.05], '-z', () => k.window(0, 0.6, 3.6, 1.2, { rooms: 3 })); D.nav(k, [0, 25, 33], '+z', F ? 'red' : 'white', 'flash', 0.6);
    if (D.fine) { yield; D.crew(D.k(0, 0, -20), -8, -27, 8, -8, 1.75, 4); D.crew(D.k(0, 20, 20), -3.2, 11, 3.2, 28, 24.45, 3); D.crew(D.k(0, 0, 14), -13, 2, 13, 24, 2.55, 6); }
    D.fires = [[9, 2.8, 4], [-9, 2.8, 20], [5, 1.8, -20], [-6, 1.8, -12], [24, 1.2, 14], [-26, 1.2, 24], [36, 2.6, 18], [-36, 2.6, 12], [0, 24.6, 14], [0, 24.6, 26], [12, 2.8, 24]];
  };

  // ================================================================ the guns: head and barrels for r = 1, up +y, muzzles to -z. The view turns them (head: about y; barrels: about x at y = 0.62)
  SF.buildCruiserGun = function (side, lod, miss) {
    const F = side !== 1, kit = () => SF.kit(Object.assign(new SF.MeshBuilder(lod), { miss }), { look: LOOK[F ? 0 : 1], seed: 5, age: F ? 0.5 : 0.3 }), a = kit(), b = kit(), near = a.lod < 2;
    a.mb.push().scale(1); if (F) { a.wedge([[-0.95, 0.26, 0.85], [0.95, 0.26, 0.85], [0.6, 1.15, 0.75], [-0.6, 1.15, 0.75]].reverse(), [[-0.95, 0.26, -0.75], [0.95, 0.26, -0.75], [0.55, 0.95, -0.35], [-0.55, 0.95, -0.35]].reverse(), 'hull'); a.box(-0.5, 0.5, -0.72, 0.5, 0.62, -0.5, 'red'); a.wedge([[0, 1.1, 0.7], [0.08, 1.1, 0.7], [0.08, 1.1, 0], [0, 1.1, 0]], [[0, 1.7, 0.9], [0.06, 1.7, 0.9], [0.06, 1.7, 0.75], [0, 1.7, 0.75]], 'band'); }
    else { a.slab(-0.85, 0.26, -0.8, 0.85, 1.1, 0.9, 0.22, 'hull'); a.slab(-0.87, 0.42, 0.3, 0.87, 0.9, 0.62, 0.05, 'band'); if (near) a.mb.push().translate(0.45, 1.1, 0.35).rotateX(-Math.PI / 2), a.ball(0, 0, 0, 0.26, 12, 'glass', true), a.mb.pop(); }
    a.mb.pop(); for (const s of F ? [-0.42, 0, 0.42] : [-0.38, 0.38]) { b.tube([s, 0.62, -0.3], [s, 0.62, -1.5], 0.17, 0.15, near ? 10 : 5, 'dark'); b.tube([s, 0.62, -1.5], [s, 0.62, F ? -3.0 : -3.4], 0.09, 0.09, near ? 8 : 4, 'steel', false); b.tube([s, 0.62, F ? -2.7 : -3.1], [s, 0.62, F ? -3.05 : -3.5], 0.14, 0.14, near ? 8 : 4, 'dark'); }
    return { head: a.mb, barrels: b.mb };
  };

  // ================================================================ the whole ship
  SF.joinBuilders = function (L) {
    const mb = new SF.MeshBuilder(L[0].lod); mb.lamps = []; for (const p of L) { const n = mb.verts.length / 16, V = p.verts, E = p.ext, I = p.indices; for (let i = 0; i < V.length; i++) mb.verts.push(V[i]); for (let i = 0; i < E.length; i++) mb.ext.push(E[i]); for (let i = 0; i < I.length; i++) mb.indices.push(I[i] + n); mb.lamps.push(...(p.lamps || [])); } return mb;
  };
  SF.cruiserDesign = (rec) => { const n = SF.bigShipDesign(rec); return DESIGN[n] ? n : null; };
  SF.CRUISERS = DESIGN; SF.CRUISER_LOOK = LOOK;
  SF.cruiserSteps = function* (rec, o) {
    o = o || {}; const name = SF.cruiserDesign(rec), D = new Dock(rec, o.side, Object.assign({ seed: 3 + name.length * 7 + name.charCodeAt(1) }, o)); yield* DESIGN[name](D);
    for (const k of D.kits) if (k.mb.verts.length) yield* bake(k.mb, undefined, 0.07); const parts = D.kits.map((k) => k.mb); yield;
    return { design: name, side: D.side, parts, whole: o.torn ? null : SF.joinBuilders(parts), engines: D.engines, turrets: D.turrets, ends: D.ends, fires: D.fires, loose: !!D.loose };
  };
  SF.buildCruiser = function (rec, o) { const S = SF.cruiserSteps(rec, o); let r = S.next(); while (!r.done) r = S.next(); return r.value; };
})(typeof window !== 'undefined' ? (window.SF = window.SF || {}) : (globalThis.SF = globalThis.SF || {}));
