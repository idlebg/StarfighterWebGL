// sf_models_mother.js — the mothership (ships record 33), built from the kit (sf_kit.js) on her own collision boxes. Invented; the boxes are the original's and
// the same on every planet: what one sees is what a laser hits, and the docking bay (the box of type 1) is the hollow one flies into (C30, C42, C45).
//
//   SF.buildMothership(rec, { side, lod })  ->  { parts: [hull, wing, wing, fin and bridge, head and boom], bay, side, engines, guns }
//      parts     one MeshBuilder for each of her five collision groups: whole she is all of them, broken each flies off by itself (Explosion.c)
//      bay       the inside of the docking bay with everything in it: drawn only for eyes behind her
//      only: [groups, 'bay']  just these; bake: how much of the lamps' light is laid down in the bay's vertices (ULTRA has them as real lights as well)
//      engines   [x, y, z, r] of the nozzles, where the flames start;  guns: the muzzles
//   SF.motherSteps(rec, o): the same as a generator in many small steps, for SF.workshop (sf_meshbuilder.js): her close-up levels are built while the game runs.
//   Every MeshBuilder has its .lamps (see the kit). side 1 = ours (pale plates, the academy's orange), 0 = a hostile one (iron, blood red, edges like knives).
//
// Frame: model units = metres, 16 a map cell. x right, y up, z to the rear (nose -z), y = 0 is the deck of the bay, z = 0 the middle of the record.
//   pods      x +-32..48   y  -4..12   z -48..32        fin      x +-4    y 12..20  z -32..32  and  y 20..28  z -12..32
//   wings     x +-16..32   y   0..8    z -32..32        bridge   x +-8    y 28..36  z -16..32
//   hull      x +-16       y  -4..12   z -44..32        neck     x +-10   y -2..10  z -64..-32
//   bay       x +-8        y   0..8    z -32..32, open  head     x +-12   y -8..16  z -80..-64     boom  x +-4  y 0..8  z -103..-80
// Two valleys lie between the hull and the pods, 16 m wide: her flight decks, with craft, cranes and people on them. Below them hang the tanks.
(function (SF) {
  'use strict';
  const OURS = { base: 'friend', hull: [0.715, 0.70, 0.66], hull2: [0.50, 0.505, 0.50], band: [0.80, 0.33, 0.055], light: [0.72, 0.88, 1.0] };
  const HALL = { base: 'friend', hull: [0.50, 0.51, 0.51], hull2: [0.34, 0.355, 0.375], band: [0.80, 0.33, 0.055], light: [0.96, 0.98, 1.0], deck: [0.40, 0.41, 0.425], floor: [0.235, 0.25, 0.275] }, HALL_FOE = { base: 'foe', light: [1.0, 0.55, 0.40] };
  const TEAL = [0.085, 0.33, 0.35], LIT = 0.3;

  // ---- outlines: counter-clockwise seen from behind (x right, y up). Side 0 of an eight-sided one is the lower right corner, 1 right, 2 upper right, 3 top ... 7 below
  const oct = (w, h, c, y) => { y = y || 0; h = h === undefined ? w : h; const d = c === undefined ? w * 0.586 : c, e = c === undefined ? h * 0.586 : c; return [[w - d, y - h], [w, y - h + e], [w, y + h - e], [w - d, y + h], [d - w, y + h], [-w, y + h - e], [-w, y - h + e], [d - w, y - h]]; };
  const grow = (P, f, y) => P.map((p) => [p[0] * f, y + (p[1] - y) * f]);
  // a flat face of plates: its corners in turn, and roughly where it looks (n). The first two are its lower edge
  function face(k, a, b, c, d, n, o) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], w = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2]; return w < 0 ? k.skin(b, a, d, c, o) : k.skin(a, b, c, d, o);
  }
  // a long body along z: S = [[z, outline, o], ...], o = how the stretch from here to the next one is made: options of skin; bead: false = no rounded edges, 'fine' = only on ULTRA; skip: sides left out; at: { side: options }; hole: [z0, y0, z1, y1] in such a side
  function hull(k, S, o) {
    o = o || {}; for (let j = 0; j + 1 < S.length; j++) {
      const [z0, P, q0] = S[j], [z1, Q] = S[j + 1], q = Object.assign({}, o, q0), n = P.length;
      for (let i = 0; i < n; i++) {
        if (q.skip && q.skip.includes(i)) continue; const h = (i + 1) % n, c = [[Q[i][0], Q[i][1], z1], [P[i][0], P[i][1], z0], [P[h][0], P[h][1], z0], [Q[h][0], Q[h][1], z1]], down = P[h][1] < P[i][1] - 1e-6, r = Object.assign({}, q, q.at && q.at[i]), y = Math.min(P[i][1], P[h][1]);
        if (r.hole) r.holes = r.hole.map((e) => (down ? [e[0] - z0, e[1] - y, e[2] - z0, e[3] - y] : [z1 - e[2], e[1] - y, z1 - e[0], e[3] - y])); if (down) k.skin(c[2], c[3], c[0], c[1], r); else k.skin(c[0], c[1], c[2], c[3], r);
      }
      if (q.bead !== false && k.lod < (q.bead === 'fine' ? 1 : 2) && z1 - z0 > 0.4) for (let i = 0; i < n; i++) if (!(q.nobead && q.nobead.includes(i))) k.tube([P[i][0], P[i][1], z0], [Q[i][0], Q[i][1], z1], q.r || 0.15, q.r || 0.15, 8, q.beadMat || q.mat || 'hull2', false);
    }
  }
  // the same, one stretch a step
  function* hullSteps(k, S, o) { for (let j = 0; j + 1 < S.length; j++) { yield; hull(k, [S[j], S[j + 1]], o); } }
  function* each(frame, L) { for (const f of L) { yield; frame(f); } }      // several things in the same frame, a step for each
  // the end of such a body, flat
  function cap(k, P, z, back, m, shade) { k.mat(m, shade); const V = P.map((p) => [p[0], p[1], z]), n = V.length; for (let i = 1; i + 2 < n; i += 2) if (back) k._q(V[0], V[i], V[i + 1], V[i + 2]); else k._q(V[0], V[i + 2], V[i + 1], V[i]); }
  const flank = (k, s, x, y, z, fn) => k.on([s * x, y, z], s > 0 ? '+x' : '-x', () => fn((q) => (s > 0 ? -q : q)));      // a wall that looks away from the middle line: fn(X), X(q) = its x for a place q metres further back
  const inner = (k, s, x, y, z, fn) => k.on([s * x, y, z], s > 0 ? '-x' : '+x', () => fn((q) => (s > 0 ? q : -q)));      // one that looks towards it

  // ---- small things
  function turret(k, x, y, z, r, L) {      // two barrels to the rear; their muzzles stand at z + L
    k.at(x, y, z, 0, () => {
      k.mb.push().rotateX(-Math.PI / 2); k.lathe([[r * 1.25, 0], [r * 1.25, r * 0.22], [r * 1.05, r * 0.34], [r * 1.0, r * 0.5], [0, r * 0.5]], { seg: 20 }, 'dark'); k.mb.pop(); k.slab(-r * 0.78, r * 0.42, -r * 0.95, r * 0.78, r * 1.35, r * 0.85, r * 0.2, 'hull');
      for (const s of [-1, 1]) { k.tube([s * r * 0.34, r * 0.92, r * 0.6], [s * r * 0.34, r * 0.92, L * 0.6], r * 0.20, r * 0.18, 12, 'dark'); k.tube([s * r * 0.34, r * 0.92, L * 0.6], [s * r * 0.34, r * 0.92, L], r * 0.12, r * 0.12, 10, 'steel'); k.tube([s * r * 0.34, r * 0.92, L - 0.5], [s * r * 0.34, r * 0.92, L], r * 0.17, r * 0.17, 10, 'dark'); }
      k.on([0, r * 0.95, -r * 0.95], '-z', () => k.hatch(0, 0, r * 0.7, r * 0.6)); k.lamp(0, r * 1.35, 'dot', { color: 'red' });
    });
  }
  // a boat that carries people, 10 m long, on its legs; nose -z. And a slim one for one pilot
  function shuttle(k, x, y, z, yaw, o) {
    o = o || {}; if (!k.see(3)) return; k.at(x, y, z, yaw, () => {
      const q = { size: 1.7, lift: 0.03, gap: 0.03, mix: { vent: 0.03, hatch: 0.05, bay: 0.02, inset: 0.05 }, r: 0.06 }, b = o.band || 'band';
      hull(k, [[-5.0, oct(0.85, 0.42, 0.25, 1.45), { bead: false }], [-4.3, oct(1.25, 0.75, 0.4, 1.62), {}], [-2.6, oct(1.55, 1.12, 0.5, 1.95), { mat: b, size: 3 }], [-1.9, oct(1.6, 1.2, 0.5, 2.0), {}], [2.6, oct(1.6, 1.2, 0.5, 2.0), {}], [4.2, oct(1.3, 0.95, 0.4, 2.15)]], q); cap(k, oct(0.85, 0.42, 0.25, 1.45), -5.0, false, 'dark'); cap(k, oct(1.3, 0.95, 0.4, 2.15), 4.2, true, 'dark');
      for (const s of [-1, 1]) { face(k, [s * 1.55, 1.75, 2.4], [s * 1.55, 1.75, -0.6], [s * 4.0, 1.45, 1.0], [s * 4.0, 1.45, 2.9], [0, 1, 0], Object.assign({ bare: true }, q)); face(k, [s * 1.55, 1.5, 2.4], [s * 1.55, 1.5, -0.6], [s * 4.0, 1.4, 1.0], [s * 4.0, 1.4, 2.9], [0, -1, 0], Object.assign({ bare: true }, q)); k.slab(s * 4.0 - 0.34, 0.95, 0.4, s * 4.0 + 0.34, 1.75, 3.4, 0.14, 'hull2'); k.on([s * 4.0, 1.35, 3.4], '+z', () => k.bell(0, 0, 0.30, 0.6, { glow: false })); k.on([s * 4.34, 1.35, 1.6], s > 0 ? '+x' : '-x', () => k.lamp(0, 0, 'nav', { color: s > 0 ? 'green' : 'red', r: 0.08, power: 0.12 })); }
      k.on([0, 2.15, 4.2], '+z', () => { for (const s of [-0.55, 0.55]) k.bell(s, 0, 0.42, 0.8, { glow: false }); }); face(k, [-0.95, 2.45, -4.05], [0.95, 2.45, -4.05], [0.95, 2.95, -2.75], [-0.95, 2.95, -2.75], [0, 0.7, -0.7], { plain: true, bare: true, mat: 'glass', size: 0, lift: 0.05 });
      k.gear(0, 0, -3.1, 1.25); for (const s of [-1, 1]) k.gear(s * 1.35, 0, 1.4, 1.1); k.on([-1.6, 1.4, -0.7], '-x', () => k.door(0, 0, 0.95, 1.45, { lamp: false })); k.on([1.6, 2.0, 0.6], '+x', () => k.number(0, 0, 0.95, o.n || '12', { plate: null, out: 0.05 }));
    });
  }
  function dart(k, x, y, z, yaw, o) {
    o = o || {}; if (!k.see(3)) return; k.at(x, y, z, yaw, () => {
      const q = { size: 1.4, lift: 0.025, gap: 0.03, mix: { vent: 0.02, hatch: 0.04, bay: 0.02, inset: 0.05 }, r: 0.05 }, b = o.band || 'band';
      hull(k, [[-5.2, oct(0.12, 0.10, 0.04, 1.55), { bead: false, mat: 'dark' }], [-4.2, oct(0.42, 0.32, 0.16, 1.6), {}], [-1.4, oct(0.82, 0.62, 0.3, 1.75), { mat: b }], [-0.9, oct(0.86, 0.68, 0.3, 1.78), {}], [2.6, oct(0.95, 0.62, 0.3, 1.8), {}], [3.4, oct(0.8, 0.5, 0.25, 1.8)]], q); cap(k, oct(0.8, 0.5, 0.25, 1.8), 3.4, true, 'dark');
      for (const s of [-1, 1]) { for (const u of [1, -1]) face(k, [s * 0.9, 1.72 + u * 0.09, 2.7], [s * 0.9, 1.72 + u * 0.09, -1.6], [s * 3.7, 1.5 + u * 0.03, 1.5], [s * 3.7, 1.5 + u * 0.03, 2.9], [0, u, 0], Object.assign({ bare: true }, q)); k.wedge([[s * 0.95 - 0.05, 2.2, 3.3], [s * 0.95 + 0.05, 2.2, 3.3], [s * 0.95 + 0.05, 2.2, 1.4], [s * 0.95 - 0.05, 2.2, 1.4]], [[s * 1.55 - 0.03, 3.6, 3.6], [s * 1.55 + 0.03, 3.6, 3.6], [s * 1.55 + 0.03, 3.6, 2.7], [s * 1.55 - 0.03, 3.6, 2.7]], b); k.tube([s * 3.7, 1.5, 0.4], [s * 3.7, 1.5, 3.1], 0.09, 0.09, 8, 'dark'); k.on([s * 0.42, 1.8, 3.4], '+z', () => k.bell(0, 0, 0.36, 0.7, { glow: false })); }
      k.mb.push().translate(0, 2.18, -1.5).scale(1, 0.8, 2.6); k.mb.push().rotateX(-Math.PI / 2); k.ball(0, 0, 0, 0.44, 12, 'glass', true); k.mb.pop(); k.mb.pop(); k.gear(0, 0, -2.7, 1.2); for (const s of [-1, 1]) k.gear(s * 0.95, 0, 1.3, 1.2);
    });
  }
  const crates = (k, x, y, z, n) => { const R = k.rng(x, y, z); for (let i = 0; i < n; i++) { const s = 0.8 + R() * 0.7; k.crate(x + (i % 3) * 1.6 + R() * 0.2, y, z + Math.floor(i / 3) * 1.5 + R() * 0.2, s); if (s > 1.1 && R() < 0.5) k.crate(x + (i % 3) * 1.6 + 0.1, y + s * 0.8, z + Math.floor(i / 3) * 1.5, 0.8); } };
  // a hollow behind a wall: its five inner faces. In a wall's frame: x0 y0 .. x1 y1 the opening, d how deep
  function niche(k, x0, y0, x1, y1, d, o) {
    o = Object.assign({ size: 2.6, mat: 'hull2' }, o); const was = k.mb.open; k.mb.open = was * 0.6; k.skin([x0, y0, -d], [x1, y0, -d], [x1, y1, -d], [x0, y1, -d], o); k.skin([x0, y0, 0], [x0, y0, -d], [x0, y1, -d], [x0, y1, 0], o); k.skin([x1, y0, -d], [x1, y0, 0], [x1, y1, 0], [x1, y1, -d], o);
    k.skin([x0, y0, 0], [x1, y0, 0], [x1, y0, -d], [x0, y0, -d], { size: 2, mat: 'deck', lift: 0.0, bare: true, mix: { vent: 0, hatch: 0, bay: 0, inset: 0 } }); k.skin([x0, y1, -d], [x1, y1, -d], [x1, y1, 0], [x0, y1, 0], { size: 2.6, mat: 'dark', mix: { bay: 0.3, vent: 0.1 } }); k.mb.open = was;
  }

  // ================================================================ 0: the hull and her neck
  const SKIN = { size: 5.2, mix: { vent: 0.03, hatch: 0.05, bay: 0.03, inset: 0.09 } }, CALM = { size: 7, mix: { vent: 0.01, hatch: 0.03, bay: 0.01, inset: 0.07 } }, GROOVE = { mat: 'machine', plain: true, bare: true, lift: 0, bead: false, size: 0 };
  function* body(k, F) {
    const B = [[13, -4], [16, -1], [16, 0], [16, 8], [16, 10.8], [14.8, 12], [-14.8, 12], [-16, 10.8], [-16, 8], [-16, 0], [-16, -1], [-13, -4]], N = [[7, -2], [10, 0.6], [10, 1.4], [10, 6.8], [10, 7.6], [7, 10], [-7, 10], [-10, 7.6], [-10, 6.8], [-10, 1.4], [-10, 0.6], [-7, -2]];
    const n = (f) => grow(N, f, 4), slope = F ? 0.80 : 0.93, dark = { mat: 'hull2', size: 3 };
    yield* hullSteps(k, [[-64, n(0.86), Object.assign({}, dark)], [-62.6, n(1), { mat: 'band', size: 4 }], [-60, n(1), {}], [-56.6, n(1), dark], [-56.6, n(0.84), GROOVE], [-54.2, n(0.84), dark], [-54.2, n(1), {}], [-48, n(1), dark], [-48, n(0.84), GROOVE], [-45.6, n(0.84), dark], [-45.6, n(1), {}], [-44, n(1), { mat: 'hull2', size: 3.4 }], [-44, grow(B, slope, 4), dark], [F ? -39 : -42, B, SKIN],
      [-32, B, Object.assign({ skip: [2, 8], at: { 3: { size: 3.2 }, 7: { size: 3.2 } }, nobead: [2, 3, 8, 9] }, SKIN)], [32, B]], CALM);
    // the grooves in the neck: pipes that run round her, seen in the dark
    yield; for (const z of [-55.4, -46.8]) { const P = n(0.87); for (const e of [-0.6, 0.1, 0.7]) k.pipe(P.concat([P[0]]).map((p) => [p[0], p[1], z + e]), e ? 0.16 : 0.24, { mat: e > 0.5 ? 'line' : 'steel', step: 4 }); }
    yield; for (const s of [-1, 1]) flank(k, s, 10, 0, -51, (X) => { k.windows(-2.0, 5.4, 3, { w: 1.3, h: 0.9 }).windows(-2.0, 2.9, 3, { w: 1.3, h: 0.9 }); }), flank(k, s, 10, 0, -58.3, () => k.windows(-0.9, 5.4, 2, { w: 1.2, h: 0.9 }).door(0, 0.9, 1.2, 2.1));
    yield; k.at(0, 10, -57, 0, () => { k.rail([[-6, 0, -6], [-6, 0, 11]]).rail([[6, 0, -6], [6, 0, 11]]); k.on([0, 0, -1], '+y', () => k.hatch(0, 0, 1.6, 1.6).vent(-3.6, 1, 1.8, 3).vent(3.6, 1, 1.8, 3)); });
    // her front around the neck: intakes and lamps
    yield; k.on([0, 0, -44], '-z', () => { for (const s of [-1, 1]) { k.intake(s * 12.6, 6.6, 2.6, 4.2, 1.6).intake(s * 12.6, 1.6, 2.6, 3.4, 1.6).lamp(s * 13.4, 10.0, 'flood', { tilt: 0.9 }); } k.strip(0, 11.0, 14, 0.24, F ? 'red' : 'light'); });
    // ---- the roof deck, at both sides of the fin
    const roof = (f) => k.at(0, 12, 0, 0, f); for (const s of [-1, 1]) yield* each(roof, [
      () => { k.rail([[s * 14.4, 0, -41], [s * 14.4, 0, 31]]); },
      () => { k.on([s * 9.4, 0, -15], '+y', () => { for (let i = 0; i < 5; i++) for (const q of [-1.55, 1.55]) k.hatch(q, i * 3.1 - 6.2, 2.7, 2.7); }); },
      () => { k.on([s * 9.4, 0, 5], '+y', () => k.pad(0, 0, 8.6, 12, { h: 0.5, mat: 'dark' }).ribs(0, 0, 8, 11.4, 22, { w: 0.16, h: 1.15, mat: 'iron' })); },
      () => { k.on([s * 9.4, 0, 19], '+y', () => k.vent(-2.4, 0, 3.6, 6, {}).vent(2.4, 0, 3.6, 6, {}).fan(0, 6.4, 1.5, { speed: 0.6 })); },
      () => { k.pipe([[s * 5.2, 0.3, -30], [s * 5.2, 0.3, 29]], 0.22, { step: 5 }).pipe([[s * 5.8, 0.25, -30], [s * 5.8, 0.25, -7], [s * 7.4, 0.25, -7]], 0.14, { step: 5, mat: 'line' }); },
      () => { for (let i = 0; i < 8; i++) k.at(s * 14.1, 0, -36 + i * 9, 0, () => k.on([0, 0, 0], '+y', () => k.lamp(0, 0, 'nav', { color: F ? 'red' : 'amber', r: 0.12, power: 0.18, radius: 6 }))); },
      () => { k.person(s * 12.6, 0, -4 + s * 5).person(s * 7, 0, 27.4).tank(s * 12.4, 0, -26.5, 1.15, 2.6).tank(s * 9.6, 0, -26.5, 1.15, 2.6); },
      () => { crates(k, s * 9.5 - 1.6, 0, 26.6, 4); },
    ]);
    // before the fin: the big dome under its ring, two masts
    yield* each(roof, [() => { k.at(0, 0, -37.6, 0, () => { k.mb.push().rotateX(-Math.PI / 2); k.lathe([[4.3, 0], [4.3, 0.7], [3.7, 1.1], [3.5, 1.1]], { seg: 30 }, 'hull2'); k.ball(0, 0, 0.7, 3.5, 30, 'hull', true); k.mb.pop(); k.ladder(0, 0, 1.1, { cage: false }); }); k.mast(-9.5, 0, -39, 9).mast(9.5, 0, -39, 6.5, { beacon: false }); k.radar(9.5, 0, -33.6, 4.2); }]);
    // ---- her walls over the flight decks (2.8 m high)
    for (const s of [-1, 1]) yield* each((f) => flank(k, s, 16, 8, 0, f), [(X) => {
      for (const z of [-27, -9, 11, 26]) k.door(X(z), 0, 1.3, 2.05, { lamp: F ? 'red' : 'warm' }); }, (X) => { for (const z of [-23.4, -5.6, 14.4]) k.windows(X(z) - (s > 0 ? 6.2 : 0), 1.65, 4, { w: 1.5, h: 0.95, gap: 0.55 }); for (const z of [-15, 2, 20.6]) k.lamp(X(z), 2.35, 'wall', { color: F ? 'red' : 'white', power: 0.7, radius: 10 }); k.number(X(-29.6), 1.4, 1.5, s > 0 ? '2' : '1');
      k.pipe([[X(-30), 2.62, 0.2], [X(30), 2.62, 0.2]], 0.11, { step: 4 });
    }]);
    // ---- the rear: the mouth of the bay in its frame of light
    yield; k.on([0, 0, 32], '+z', () => {
      const w = 9.6, q = { size: 3.6 }; k.panels(-16, -1, 16 - w, 11.8, q).panels(w, -1, 16 - w, 11.8, q); k.skin([-13, -4, 0], [13, -4, 0], [16, -1, 0], [-16, -1, 0], { size: 4.2, mat: 'hull2' }); k.skin([-16, 10.8, 0], [16, 10.8, 0], [14.8, 12, 0], [-14.8, 12, 0], { size: 5 });
      const o = 1.5, lamp = F ? 'red' : 'light'; k.slab(-9.7, -1.3, -0.4, -8, 9.5, o, 0.3, 'band'); k.slab(8, -1.3, -0.4, 9.7, 9.5, o, 0.3, 'band'); k.slab(-9.7, 8, -0.4, 9.7, 9.9, o + 0.5, 0.3, 'band'); k.slab(-9.7, -1.5, -0.4, 9.7, 0, o + 0.9, 0.3, 'hull2');
      k.on([0, 0, o], '+z', () => { for (const s of [-1, 1]) { k.strip(s * 8.75, 4, 0.42, 7.2, lamp, { power: 0.9, radius: 13 }); k.stripes(s * 8.85, -1.15, 1.6, 0.9); } }); k.on([0, 0, o + 0.5], '+z', () => { k.strip(0, 8.55, 15.4, 0.42, lamp, { power: 0.8, radius: 13 }); for (const s of [-1, 1]) k.lamp(s * 9.0, 9.35, 'nav', { color: 'amber', program: 'flash', phase: s * 0.25 + 0.25, r: 0.26, power: 0.9, radius: 14 }); k.number(0, 9.4, 0.8, '33', { plate: null, paint: [0.05, 0.05, 0.05], out: 0.02 }); });
      k.on([0, 0, o + 0.9], '+z', () => { k.stripes(0, -0.75, 18.6, 0.62); for (let i = 0; i < 9; i++) k.lamp((i - 4) * 2.1, -1.1, 'dot', { color: F ? 'red' : 'green', r: 0.14 }); }); for (const s of [-1, 1]) { k.at(s * 5.4, 9.9, 0.9, 0, () => k.on([0, 0, 0], '+z', () => k.lamp(0, 0.5, 'flood', { tilt: 1.0, power: 1.1, radius: 18 }))); }
      // beside it: windows of the deck crew, a balcony, the lamps a pilot reads his height from
      for (const s of [-1, 1]) {
        k.windows(s * 12.9 - 1.85, 6.6, 3, { w: 1.3, h: 1.1 }); k.door(s * 12.8, 0.2, 1.3, 2.1, { lamp: F ? 'red' : 'warm', open: s > 0 }); k.slab(s * 12.8 - 2.6, 0, 0, s * 12.8 + 2.6, 0.2, 1.7, 0.05, 'deck'); k.at(s * 12.8, 0.2, 0, 0, () => k.rail([[-2.5, 0, 0.1], [-2.5, 0, 1.6], [2.5, 0, 1.6], [2.5, 0, 0.1]]).person(s * 1.3, 0, 1.1, { yaw: 0.2 * s })); for (const q of [-2.2, 2.2]) k.beam([s * 12.8 + q, -1.6, 0.1], [s * 12.8 + q, 0, 1.4], 0.16, 0.22);
        k.vent(s * 12.8, -2.1, 3.4, 1.5); k.ladder(s * 15.1, -0.6, 11);
      }
      k.mb.push().translate(-11.3, 4.1, 0.1); k.slab(-0.5, -1.5, 0, 0.5, 1.5, 0.45, 0.08, 'dark'); k.on([0, 0, 0.45], '+z', () => { for (let i = 0; i < 5; i++) k.lamp(0, (i - 2) * 0.55, 'dot', { color: i === 2 ? 'amber' : i > 2 ? 'white' : 'red', r: 0.17 }); }); k.box(-1.5, -0.12, 0.1, -0.5, 0.12, 0.4, 'dark'); k.box(0.5, -0.12, 0.1, 1.5, 0.12, 0.4, 'dark'); k.on([0, 0, 0.42], '+z', () => { for (const q of [-1.25, -0.8, 0.8, 1.25]) k.lamp(q, 0, 'dot', { color: 'green', r: 0.1 }); }); k.mb.pop();
      for (let i = 0; i < 4; i++) k.lamp(0, -1.9 - i * 0.55, 'dot', { color: F ? 'red' : 'white', r: 0.13 });      // the line that hangs down from the middle of the deck
    });
    // ---- below: the keel, the big hatches, lamps
    yield* each((f) => k.on([0, -4, 0], '-y', f), [() => {
      k.pad(0, -6, 7, 66, { h: 0.9, b: 0.3 }); k.on([0, -6, 0.9], '+z', () => { for (let i = 0; i < 4; i++) { const y = -24 + i * 16; k.hatch(0, y, 5.2, 9); k.stripes(0, y + 5.6, 5.2, 0.5); k.lamp(0, y + 7.6, 'nav', { color: i % 2 ? 'white' : 'red', program: i % 2 ? 'flash' : 'beacon', phase: i * 0.25, r: 0.28, power: 0.8, radius: 14 }); } });
    }].concat(...[-1, 1].map((s) => [() => k.greebles(s * 8 - 2.6, -34, 5.2, 26, { n: 0.4, h: 0.8 }), () => k.greebles(s * 8 - 2.6, 4, 5.2, 24, { n: 0.4, h: 0.8 }), () => k.pipe([[s * 11.4, -36, 0.3], [s * 11.4, 30, 0.3]], 0.26, { step: 6 })])));
    yield; k.at(0, -4.9, -22, 0, () => { k.mb.push().rotateX(Math.PI / 2); k.lathe([[1.7, 0], [1.7, 0.3], [1.3, 0.5]], { seg: 20 }, 'dark'); k.ball(0, 0, 0.3, 1.3, 20, 'glass', true); k.mb.pop(); });
  }

  // ================================================================ 1, 2: a wing with its flight deck, and the pod
  function* wing(k, s, F) {
    const O = s > 0 ? 1 : 5, I = s > 0 ? 5 : 1, x0 = 16, x1 = 32.7, V = (x, y, z) => [s * x, y, z], strip = (z0, y0, z1, y1, n, o) => face(k, V(x0, y0, z0), V(x1, y0, z0), V(x1, y1, z1), V(x0, y1, z1), n, o);
    // ---- the wing
    yield; strip(-32, 2.4, -32, 5.6, [0, 0, -1], { size: 3.2, mat: 'hull2' }); strip(-32, 5.6, -29, 8, [0, 1, -1], SKIN); strip(-29, 0, -32, 2.4, [0, -1, -1], SKIN); strip(32, 2.4, 32, 5.6, [0, 0, 1], { size: 3.2, mat: 'hull2' }); strip(32, 5.6, 29, 8, [0, 1, 1], SKIN); strip(29, 0, 32, 2.4, [0, -1, 1], SKIN); strip(-29, 0, 29, 0, [0, -1, 0], Object.assign({}, SKIN, { mat: 'hull2' }));
    const plates = { mat: 'deck', size: 4, lift: 0.02, gap: 0.04, mix: { vent: 0, hatch: 0.03, bay: 0, inset: 0.04 } }; for (let i = 0; i < 4; i++) strip(29 - i * 14.5, 8, 14.5 - i * 14.5, 8, [0, 1, 0], plates);
    yield; if (k.lod < 2) for (const [z, y] of [[-32, 2.4], [-32, 5.6], [32, 2.4], [32, 5.6], [-29, 8], [29, 8]]) k.tube(V(x0, y, z), V(x1, y, z), 0.14, 0.14, 8, 'hull2', false);
    yield; k.on(V(24.2, 4, -32), '-z', () => { for (const q of [-5, 0, 5]) k.intake(q, 0.2, 3.8, 1.9, 1.4); k.strip(0, -1.35, 14, 0.16, F ? 'red' : 'light', { power: 0.3 }); });
    yield; k.on(V(24.2, 4, 32), '+z', () => { k.vent(0, 0.3, 4.6, 1.8); for (const q of [-5.2, 5.2]) k.bell(q, 0.2, 0.95, 1.5, {}); for (const q of [-7.4, 7.4]) k.lamp(q, 0, 'nav', { color: F ? 'red' : 'amber', program: 'blink', phase: q > 0 ? 0.5 : 0, r: 0.2 }); });
    // ---- the flight deck between hull and pod
    yield* each((f) => k.at(s * 24.2, 8, 0, 0, f), [() => {
      const pads = [-19, 1, 20]; k.on([0, 0.03, 0], '+y', () => { pads.forEach((z, i) => { k.sign(0, -z, 12, 12, 'ring', { on: 'deck', paint: 'line', out: 0.03 }); k.number(-6.1, -z - 5.2, 1.7, String(i + (s > 0 ? 4 : 1)), { on: 'deck', paint: 'line', out: 0.03 }); for (let j = 0; j < 8; j++) { const a = (j + 0.5) / 8 * 6.2832; k.lamp(Math.cos(a) * 6.4, -z + Math.sin(a) * 6.4, 'dot', { color: F ? 'red' : 'white', r: 0.10 }); } }); k.box(-0.15, -28, 0, 0.15, 28, 0.02, 'line', '+z'); });
      k.rail([[-7.8, 0, -28.7], [7.9, 0, -28.7]]).rail([[-7.8, 0, 28.7], [7.9, 0, 28.7]]);
    }].concat([[1, shuttle, 0.3, -19, 0.12, { n: '21' }], [1, dart, -2.6, 20.5, -0.1], [1, dart, 3.1, 18.6, 0.06, { band: F ? 'band' : TEAL }], [-1, dart, -2.9, -19.5, 0.08], [-1, dart, 2.7, -18, -0.05, { band: F ? 'band' : TEAL }], [-1, shuttle, 0, 1.4, 3.0, { n: '07', band: F ? 'band' : TEAL }]].filter((q) => q[0] === s).map((q) => () => q[1](k, q[2], 0, q[3], q[4], q[5])), [() => { k.tug(-5.6 * s, 0, -9, { yaw: 0.4, driver: true }).tug(5.4 * s, 0, 9.6, { yaw: 2.6 }); }, () => { crates(k, s > 0 ? -7.2 : 3.4, 0, 6.6, 5); crates(k, s > 0 ? -7.4 : 3.6, 0, -13.2, 3); k.barrel(-6.6 * s, 0, 14).barrel(-6.0 * s, 0, 14.7).barrel(-6.9 * s, 0, 15); for (const [x, z] of [[-3.6, -12], [4.6, -14], [2.0, 6.4], [-4.8, 12.4], [-5.4, -25], [5.2, 25.6]]) k.person(x * s, 0, z); }]));
    // the crane that runs over it: one rail on her roof, one on the pod
    yield; k.crane(s * 26.2, 12.1, 0, 20.6, 2.6, 46, { at: 0.42, speed: 0.006, phase: s > 0 ? 0 : 0.4 });
    // ---- below it: the tanks in their cradles, pipes between them
    yield; if (k.see(3)) for (const z of [-15, 13]) { k.mb.push().translate(s * 24, -1.7, z); for (const q of [-3.6, 3.6]) { k.mb.push().translate(q, 0, -11); k.lathe([[0, 0], [1.2, 0.4], [2.1, 1.6], [2.3, 3], [2.3, 19], [2.1, 20.4], [1.2, 21.6], [0, 22]], { seg: 24, smooth: true }, F ? 'hull2' : 'hull'); if (k.lod < 2) for (const e of [5, 11, 17]) k.lathe([[2.3, e - 0.5], [2.44, e - 0.45], [2.44, e + 0.45], [2.3, e + 0.5]], { seg: 24 }, e === 11 ? 'band' : 'dark'); k.mb.pop(); for (const e of [-6, 6]) k.box(q - 1.6, 0.9, e - 0.3, q + 1.6, 1.8, e + 0.3, 'iron'); } k.pipe([[-3.6, 0.2, 11], [-3.6, 0.2, 12.4], [3.6, 0.2, 12.4], [3.6, 0.2, 11]], 0.24).pipe([[0, 1.6, -11], [0, -0.6, -11], [0, -0.6, 10], [0, 1.6, 10]], 0.18, { mat: 'line' }); k.mb.pop(); }

    // ---- the pod: eight-sided, two deep grooves, a gallery with windows on its outer side, a turbine in front, one great nozzle behind
    const pod = (fn) => k.at(s * 40, 4, 0, 0, fn);
    const P = F ? oct(8, 8, 6.3) : oct(8), p = (f) => grow(P, f, 0), half = 8 - (F ? 6.3 : 4.69), g = { z0: -34, z1: -9, y0: -half + 0.5, y1: half - 0.5 }, dark = { mat: 'hull2', size: 3.2 }, hole = [[g.z0, g.y0, g.z1, g.y1]];
    const at = {}; if (!F) at[O] = { size: 3.4, hole };
    const PS = [[-48, p(F ? 0.55 : 0.87), dark], [F ? -42.6 : -46.8, p(1), { mat: 'band', size: 3.6 }], [-42.2, p(1), {}], [-40, p(1), dark], [-40, p(0.85), GROOVE], [-37.2, p(0.85), dark], [-37.2, p(1), { at, nobead: [] }], [-7, p(1), dark], [-7, p(0.85), GROOVE], [-3.6, p(0.85), dark], [-3.6, p(1), Object.assign({}, SKIN)], [11, p(1), { mat: 'band', size: 4 }], [14.6, p(1), Object.assign({}, SKIN, { mix: { vent: 0.16, hatch: 0.04, bay: 0.06, inset: 0.09 } })], [25, p(1), dark], [32, p(F ? 0.80 : 0.88)]]; for (let j = 0; j + 1 < PS.length; j++) { yield; pod(() => hull(k, [PS[j], PS[j + 1]], CALM)); }
    yield; pod(() => { for (const [z, a] of [[-38.6, 0.88], [-5.3, 0.88]]) { const Q = p(a); for (const e of [-0.8, 0, 0.7]) k.pipe(Q.concat([Q[0]]).map((c) => [c[0], c[1], z + e]), e ? 0.17 : 0.26, { mat: e > 0.5 ? 'line' : 'steel', step: 4 }); } });
    // the front: a lip, the duct, the turbine deep in it
    yield; pod(() => { if (!F) k.on([0, 0, -48], '-z', () => {
      const q = { seg: 8, flat: true, turn: 0.5 }, R = 8 * 0.87 / Math.cos(Math.PI / 8); k.lathe([[R, 0], [R * 0.95, 0.35], [R * 0.86, 0.35]], q, 'steel'); k.mb.open = 0.7; k.lathe([[R * 0.86, 0.35], [R * 0.80, -1.6]], q, 'hull2'); k.mb.open = 0.42; k.lathe([[R * 0.80, -1.6], [R * 0.78, -5.4]], q, 'comp', 1.4); k.lathe([[6.3, -5.4], [5.9, -8.6]], { seg: 40 }, 'dark'); k.mb.open = 0.3; k.lathe([[5.9, -9.5], [0, -9.5]], { seg: 40 }, 'comp', 0.8); k.mb.open = 0.4;
      const n = k.lod === 0 ? 26 : k.lod === 1 ? 14 : 6; k.move({ kind: 'turn', at: [0, 0, 0], axis: [0, 0, 1], speed: 0.45 }, () => { k.mat('steel', 0.75); if (k.lod < 3) for (let i = 0; i < n; i++) { const a = i / n * 6.2832, c = a + 4.4 / n, r = (w, d, z) => [Math.cos(w) * d, Math.sin(w) * d, z]; k._q(r(a, 1.5, -8.9), r(a + 0.03, 5.75, -8.5), r(c + 0.03, 5.75, -7.5), r(c, 1.5, -8.2)); } k.lathe([[1.6, -9.2], [1.6, -8.0], [1.1, -6.6], [0, -5.6]], { seg: 24, smooth: true }, 'hull2'); }); k.mb.open = 1;
      for (let i = 0; i < 4; i++) { k.mb.push().rotateZ(i * Math.PI / 2 + Math.PI / 4); k.slab(1.2, -0.22, -7.2, 6.4, 0.22, -6.2, 0.1, 'hull2'); k.mb.pop(); } for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832; k.mb.push().rotateZ(a); k.mb.translate(R * 0.80, 0, 0.36); k.lamp(0, 0, 'dot', { color: 'light', r: 0.12 }); k.mb.pop(); }
    }); else { cap(k, p(0.55), -48, false, 'dark'); k.on([0, 0, -48], '-z', () => { k.intake(0, 0, 4.4, 3.2, 1.8); k.wedge([[-0.5, 1.7, 0], [0.5, 1.7, 0], [0.5, 4.2, 0], [-0.5, 4.2, 0]], [[-0.06, 1.9, 5.5], [0.06, 1.9, 5.5], [0.06, 2.1, 5.5], [-0.06, 2.1, 5.5]], 'hull2'); }); } });
    // the gallery: two storeys behind a rail
    const out = s > 0 ? '+x' : '-x'; pod(() => { if (!F) k.on([s * 8, 0, (g.z0 + g.z1) / 2], out, () => {
      const w = (g.z1 - g.z0) / 2, d = 1.9; niche(k, -w, g.y0, w, g.y1, d, { size: 3.2, mat: 'hull' }); k.on([0, 0, -d], '+z', () => { k.windows(-10.6, 1.45, 12, { w: 1.35, h: 1.05, gap: 0.55 }); k.windows(-10.6, -1.35, 5, { w: 1.35, h: 1.05, gap: 0.55 }).windows(2.4, -1.35, 5, { w: 1.35, h: 1.05, gap: 0.55 }); k.door(-0.6, g.y0 + 0.1, 1.3, 2.1, {}); });
      k.slab(-w, -0.15, -d, w, 0.05, -0.1, 0.03, 'deck'); k.at(0, 0.05, 0, 0, () => k.rail([[-w + 0.1, 0, -0.2], [w - 0.1, 0, -0.2]])); k.at(0, g.y0, 0, 0, () => k.rail([[-w + 0.1, 0, -0.2], [w - 0.1, 0, -0.2]])); k.on([0, g.y1 - 0.02, -0.7], '-y', () => { for (const q of [-9, -3, 3, 9]) k.strip(q, 0, 3.4, 0.2, 'warm', { power: 0.55, radius: 8 }); }); for (const q of [-7.7, 4.4, 9.2]) k.at(q, 0.05, -0.8, 0, () => k.person(0, 0, 0, { yaw: 0.3 * q })); k.at(-4.2, g.y0, -0.8, 0, () => k.person(0, 0, 0)); for (const q of [-6.2, 0, 6.2]) k.slab(q - 0.14, g.y0, -0.34, q + 0.14, g.y1, -0.06, 0.05, 'hull2');
    }); else k.on([s * 8, 0, -21], out, () => { for (let i = 0; i < 8; i++) k.strip((i - 3.5) * 3, 0, 1.9, 0.34, 'red', { power: 0.35 }); }); });
    // her number, big, and the machinery behind it
    yield; pod(() => { k.on([s * 8, 0, 4], out, () => { k.number(0, 0, 5.2, '33', { plate: null, paint: F ? 'line' : [0.10, 0.105, 0.11] }); }); k.on([s * 8, 0, 20], out, () => { k.vent(-1.8, 0, 3.4, half * 1.5).vent(2.2, 0, 3.4, half * 1.5).ladder(s * -4.6, -half, half * 2, { cage: false }); }); k.on([s * 8.05, 0, 26.5], out, () => k.lamp(0, 0, 'nav', { color: s > 0 && !F ? 'green' : 'red', r: 0.42, power: 0.9, radius: 16 })); });
    // the slope that looks at the flight deck: pipes along it, lamps for the deck, ladders up to the walk
    yield; pod(() => { if (!F) k.on([-s * 5.66, 5.66, 0], [[-s, 1, 0], [s, 1, 0]], () => {
      const X = (z) => s * z; k.pipe([[X(-35.5), 2.3, 0.3], [X(9.6), 2.3, 0.3]], 0.2, { step: 4 }).pipe([[X(-35.5), 1.75, 0.22], [X(9.6), 1.75, 0.22]], 0.12, { step: 4, mat: 'line' }).cables([X(-35), 1.3, 0.1], [X(9.6), 1.3, 0.1], 3, 0);
      for (const z of [-31, -20.5, -10.5, 0.5, 8]) k.lamp(X(z), -1.9, 'flood', { tilt: 0.5, color: 'white', power: 0.8, radius: 14 }); for (const z of [-26, 4]) k.ladder(X(z), -3.1, 6.1, { cage: false }); for (const z of [-15.4, 21]) k.vent(X(z), -0.4, 4.2, 2.2); k.hatch(X(-22.6), -0.6, 1.6, 1.9).hatch(X(-8), -0.6, 1.6, 1.9); k.sign(X(-29), -0.4, 2.2, 2.2, 'fan', { plate: 'line', paint: [0.05, 0.05, 0.05] }).number(X(-18.2), -0.2, 2.6, s > 0 ? '4' : '1', { plate: null, paint: 'band' }).number(X(1.8), -0.2, 2.6, s > 0 ? '5' : '2', { plate: null, paint: 'band' });
    }); });
    // on top: a walk, radiators, the gun; below: vents and a lamp
    yield; pod(() => { k.at(0, 8, 0, 0, () => { if (!F) k.rail([[-3, 0, -36.6], [-3, 0, -8]]).rail([[3, 0, -36.6], [3, 0, -8]]); k.on([0, 0, -22], '+y', () => { for (let i = 0; i < 4; i++) k.hatch(0, i * 6 - 9, 2.2, 2.2); }); k.on([0, 0, 3.4], '+y', () => k.pad(0, 0, 5.4, 11, { h: 0.4, mat: 'dark' }).ribs(0, 0, 5, 10.4, 14, { w: 0.15, h: 1.0, mat: 'iron' })); k.on([0, 0, 19.6], '+y', () => k.fan(0, -2.2, 1.9, { speed: 0.5 }).fan(0, 2.2, 1.9, { speed: 0.5 })); k.person(1.4, 0, -14); }); });
    yield; pod(() => turret(k, 0, 7.6, 26.6, 1.7, 5.4)); for (const z of [-30, 2]) { yield; pod(() => k.on([0, -8, 0], '-y', () => k.greebles(-2.8, z, 5.6, 20, { n: 0.45, h: 0.8 }))); } pod(() => { k.on([0, -8, 0], '-y', () => { k.lamp(0, -4, 'nav', { color: s > 0 && !F ? 'green' : 'red', program: 'beacon', r: 0.3, power: 0.8, radius: 14 }); }); });
    // the nozzle, eight cooling fins around it, small ones for steering
    const T = p(F ? 0.80 : 0.88); pod(() => { cap(k, T, 32, true, 'dark'); k.on([0, 0, 32], '+z', () => { k.bell(0, 0, F ? 5.0 : 5.7, 7.6); if (k.lod < 2) for (let i = 0; i < 8; i++) { k.mb.push().rotateZ((i + 0.5) / 8 * 6.2832); k.slab(6.0, -0.18, 0, 6.75, 0.18, 3.4, 0.08, 'hull2'); k.mb.pop(); } }); });
  }

  // ================================================================ 3: the fin and the bridge on it
  function* fin(k, F) {
    const f0 = -32, a = F ? 1.0 : 2.2;
    yield; for (const s of [-1, 1]) {
      const n = [s, 0, 0], V = (x, y, z) => [s * x, y, z]; face(k, V(a, 12, f0), V(4, 12, -25), V(4, 20, -25), V(a, 14.8, f0), n, SKIN); face(k, V(4, 12, -25), V(4, 12, 32), V(4, 20, 32), V(4, 20, -25), n, CALM); face(k, V(a, 20, -13), V(4, 20, -7), V(4, 28, -7), V(a, 23, -13), n, SKIN); face(k, V(4, 20, -7), V(4, 20, 32), V(4, 28, 32), V(4, 28, -7), n, CALM);
      flank(k, s, 4, 12, 0, (X) => {
        for (const z of [-20, 24]) k.door(X(z), 0, 1.3, 2.15, { lamp: F ? 'red' : 'warm' }); k.windows(X(-15) - (s > 0 ? 9 : 0), 5.0, 6, { w: 1.25, h: 1.05, gap: 0.55 }); k.windows(X(-15) - (s > 0 ? 9 : 0), 2.4, 6, { w: 1.25, h: 1.05, gap: 0.55 });
        k.number(X(9), 5.4, 7.2, '33', { plate: null, paint: F ? 'line' : 'band' }); k.sign(X(20.5), 11.4, 5.0, 5.0, F ? 'hex' : 'wings', { plate: null, paint: F ? 'line' : TEAL }); k.windows(X(0) - (s > 0 ? 9 : 0), 13.2, 6, { w: 1.25, h: 1.05, gap: 0.55 }); k.windows(X(0) - (s > 0 ? 9 : 0), 10.6, 6, { w: 1.25, h: 1.05, gap: 0.55 }); k.ladder(X(28.6), 0, 15.6).vent(X(17), 2.0, 3.4, 2.4).pipe([[X(30.6), 0, 0.3], [X(30.6), 15.8, 0.3]], 0.2);
        for (const z of [2.5, 15.5]) k.at(X(z), 0, 2.4, 0, () => k.on([0, 0, 0], '-z', () => k.lamp(0, 0.5, 'flood', { tilt: -0.9, color: F ? 'red' : 'white', power: 1.0, radius: 15 })));
        // the brackets that carry the bridge
        for (let i = 0; i < 6; i++) { const z = X(-4 + i * 7); if (!k.see(2)) break; k.wedge([[z - 0.35, 11.6, 0], [z + 0.35, 11.6, 0], [z + 0.35, 16, 0], [z - 0.35, 16, 0]], [[z - 0.35, 15.2, 3.7], [z + 0.35, 15.2, 3.7], [z + 0.35, 16, 3.7], [z - 0.35, 16, 3.7]], 'hull2'); }
      });
      if (k.lod < 2) k.tube(V(4, 12, -25), V(4, 20, -25), 0.16, 0.16, 8, 'hull2', false);
    }
    yield; face(k, [-a, 12, f0], [a, 12, f0], [a, 14.8, f0], [-a, 14.8, f0], [0, 0, -1], { size: 3, mat: 'hull2' }); face(k, [-a, 14.8, f0], [a, 14.8, f0], [4, 20, -25], [-4, 20, -25], [0, 0.6, -1], { size: 3.2 }); face(k, [-4, 20, 32], [4, 20, 32], [4, 20, -25], [-4, 20, -25], [0, 1, 0], { size: 4, mat: 'hull2' }); face(k, [-a, 20, -13], [a, 20, -13], [a, 23, -13], [-a, 23, -13], [0, 0, -1], { size: 3, mat: 'band' }); face(k, [-a, 23, -13], [a, 23, -13], [4, 28, -7], [-4, 28, -7], [0, 0.6, -1], { size: 3.2 });
    yield; if (F) k.wedge([[-0.5, 14.8, f0 + 1], [0.5, 14.8, f0 + 1], [0.5, 12.2, f0 + 1], [-0.5, 12.2, f0 + 1]].reverse(), [[-0.05, 14.4, f0 - 8], [0.05, 14.4, f0 - 8], [0.05, 14.0, f0 - 8], [-0.05, 14.0, f0 - 8]].reverse(), 'dark');
    yield; k.at(0, 20, -18.6, 0, () => { k.rail([[-3.8, 0, 5], [-3.8, 0, -5.6]]).rail([[3.8, 0, 5], [3.8, 0, -5.6]]); k.dish(0, 0, 0, 3.3, { tilt: 0.75 }); k.person(-2.8, 0, 3.6); });
    // the rear of the fin, over the bay
    yield; face(k, [-4, 12, 32], [4, 12, 32], [4, 28, 32], [-4, 28, 32], [0, 0, 1], { size: 3.6 }); k.on([0, 12, 32], '+z', () => { for (let i = 0; i < 3; i++) k.windows(-1.9, 4.6 + i * 2.7, 3, { w: 1.3, h: 1.05 }); k.door(0, 0, 1.3, 2.1, { lamp: F ? 'red' : 'warm' }); k.pad(0, 13.0, 1.0, 3.6, { h: 0.16, mat: 'dark' }); for (let i = 0; i < 5; i++) k.lamp(0, 11.6 + i * 0.7, 'dot', { color: F ? 'red' : i === 2 ? 'green' : i > 2 ? 'white' : 'red', r: 0.17, out: 0.2, power: i === 2 ? 0.3 : 0.12, radius: 5 }); for (const s of [-1, 1]) k.strip(s * 1.3, 13.0, 1.3, 0.16, F ? 'red' : 'green', { power: 0.12, radius: 5 }); k.sign(0, 3.1, 1, 1, 'arrow', { turn: Math.PI, plate: null }); });
    // ---- the bridge. Below: a storey with cabins, over it the bridge that looks ahead and the one that watches the bay
    const y = 31.4; k.block(-7.7, 28, -15.2, 7.7, y, 31.4, { size: 3.6, trim: 0.3 });
    yield; for (const s of [-1, 1]) flank(k, s, 7.7, 28, 0, (X) => { k.windows(X(-12.4) - (s > 0 ? 18.0 : 0), 1.8, 10, { w: 1.4, h: 1.1, gap: 0.6 }); k.windows(X(10.6) - (s > 0 ? 18.0 : 0), 1.8, 10, { w: 1.4, h: 1.1, gap: 0.6 }); k.lamp(X(30), 1.8, 'nav', { color: s > 0 && !F ? 'green' : 'red', r: 0.2, power: 0.4 }); });
    yield; k.on([0, 28, -15.2], '-z', () => k.windows(-5.7, 1.8, 7, { w: 1.4, h: 1.1, gap: 0.5 })); k.on([0, 28, 31.4], '+z', () => k.windows(-5.7, 1.8, 7, { w: 1.4, h: 1.1, gap: 0.5 }));
    yield; k.at(0, y, -11.6, Math.PI, () => k.bridge(0, 0, 0, 14, 4.4, 8.4, { light: F ? 'red' : 'light' })); k.at(0, y, 27.6, 0, () => k.bridge(0, 0, 0, 11, 3.9, 7.2, { light: F ? 'red' : 'warm' }));
    yield; k.block(-5.6, y, -2.8, 5.6, y + 3.3, 20, { size: 3, mat: 'hull', trim: 0.24, faces: '+x-x+y' }); for (const s of [-1, 1]) flank(k, s, 5.6, y, 0, (X) => { k.door(X(1.5), 0, 1.2, 2.1, { lamp: F ? 'red' : 'warm' }).windows(X(4.4) - (s > 0 ? 6 : 0), 1.7, 4, { w: 1.4, h: 1.0, gap: 0.6 }).vent(X(14.4), 1.6, 3.6, 1.9).lamp(X(17.6), 2.4, 'wall', { color: F ? 'red' : 'warm' }); });
    yield; for (const s of [-1, 1]) k.rail([[s * 7.5, y, -2.6], [s * 7.5, y, 19.4]]); k.person(6.7, y, 6.5).person(-6.6, y, 14);
    yield; k.at(0, y + 3.3, 0, 0, () => {
      k.radar(0, 0.0, 1.2, 7.6, { speed: 0.22 }); k.mast(-3.4, 0, 8, 11).mast(3.2, 0, 12.4, 7.5, { beacon: false }); k.dish(-2.6, 0, 15.6, 1.7, { tilt: 0.5, kind: 'swing', amp: 1.2, speed: 0.04 }); k.at(2.6, 0, 6.6, 0, () => { k.mb.push().rotateX(-Math.PI / 2); k.lathe([[1.5, 0], [1.5, 0.4], [1.25, 0.6]], { seg: 20 }, 'dark'); k.ball(0, 0, 0.4, 1.3, 20, 'hull', true); k.mb.pop(); });
      for (const s of [-1, 1]) k.pipe([[s * 1.1, 0, 17.6], [s * 1.1, 2.2, 17.6], [s * 1.1, 2.6, 18.4]], 0.34, { mat: 'iron' });
    });
    yield; turret(k, 0, y + 3.85, 25.2, 1.0, 6.8);
  }

  // ================================================================ 4: the head with its many decks, the boom before it
  function* head(k, F) {
    const P = oct(12, 12, F ? 8.5 : 4.6, 4), p = (f) => grow(P, f, 4), dark = { mat: 'hull2', size: 3.4 }, h = 12 - (F ? 8.5 : 4.6);
    yield; hull(k, [[-80, p(F ? 0.62 : 0.80), dark], [F ? -73 : -77.4, p(1), SKIN], [-70.4, p(1), { mat: 'band', size: 4 }], [-68, p(1), SKIN], [-66, p(1), dark], [-64, p(0.86)]], CALM); cap(k, p(0.86), -64, true, 'dark'); cap(k, p(F ? 0.62 : 0.80), -80, false, 'hull2');
    yield; for (const s of [-1, 1]) flank(k, s, 12, 4, -73.9, (X) => { if (!F) for (const y of [5.0, 2.4, -0.2, -2.8, -5.4]) k.windows(-2.3, y, 3, { w: 1.25, h: 1.05, gap: 0.6 }); else for (const y of [1.6, -1.6]) k.strip(0, y, 5, 0.4, 'red'); k.lamp(X(6.6), 0, 'nav', { color: s > 0 && !F ? 'green' : 'red', r: 0.26, power: 0.6, radius: 12 }); });
    // her face: two rows of windows over the boom, below it the great eye, lamps
    yield; k.on([0, 4, -80], '-z', () => {
      const w = F ? 5 : 8.4; if (!F) { k.panels(-w, 4.6, 2 * w, 4.4, { size: 3 }).panels(-w, -9, 2 * w, 4.6, { size: 3 }); for (const y of [7.9, 5.6]) k.windows(-6.3, y, 8, { w: 1.3, h: 1.1, gap: 0.5 }); for (const s of [-1, 1]) { k.panels(s > 0 ? 4.4 : -w, -4.2, w - 4.4, 8.6, { size: 3 }).intake(s * 6.4, 1.8, 2.2, 2.6, 1.2).lamp(s * 6.4, -1.8, 'flood', { tilt: 0.3, power: 1.2, radius: 20 }); } }
      k.mb.push().translate(0, -6.6, 0.1); k.lathe([[2.5, 0], [2.5, 0.8], [2.2, 1.1], [1.9, 1.1]], { seg: 32 }, 'dark'); k.lathe([[1.9, 1.1], [1.5, 0.5], [0.9, 0.2], [0, 0.1]], { seg: 32, smooth: true }, 'comp'); k.ball(0, 0, 0.3, 0.8, 20, 'glass', true); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; k.lamp(Math.cos(a) * 2.2, Math.sin(a) * 2.2, 'dot', { color: F ? 'red' : 'light', r: 0.08, out: 1.05 }); } k.mb.pop();
      for (const s of [-1, 1]) k.lamp(s * w * 0.95, 0, 'nav', { color: 'white', program: 'flash', phase: 0.5, r: 0.24, power: 1.0, radius: 16, out: 0.1 });
    });
    yield; k.at(0, 16, -72, 0, () => { k.rail([[-6.8, 0, 6], [-6.8, 0, -5]]).rail([[6.8, 0, 6], [6.8, 0, -5]]); k.mast(-3.6, 0, 2.6, 10).mast(4.4, 0, 4, 6, { beacon: false }); k.at(1.6, 0, -2.2, 0, () => { k.mb.push().rotateX(-Math.PI / 2); k.lathe([[2.4, 0], [2.4, 0.5], [2.0, 0.8]], { seg: 24 }, 'hull2'); k.ball(0, 0, 0.5, 2.1, 24, 'hull', true); k.mb.pop(); }); k.on([-3.6, 0, -1.6], '+y', () => k.hatch(0, 0, 1.8, 1.8)); k.person(-5.4, 0, -3.2); });
    yield; k.on([0, -8, -72], '-y', () => { k.vent(-3.6, 0, 3, 5).vent(3.6, 0, 3, 5).lamp(0, 0, 'nav', { color: 'red', program: 'beacon', r: 0.3, power: 0.8, radius: 14 }); for (const s of [-1, 1]) k.mb.push(), k.mb.translate(s * 6.4, 4, 0), k.mb.rotateX(Math.PI / 2), k.mast(0, 0, 0, 5, { beacon: false }), k.mb.pop(); });
    // the boom: a lattice round a spine, tanks, the launcher (launch point 0, 8, -87.7), the feeler at its end
    yield; k.tube([0, 4, -80], [0, 4, -101], 1.7, 1.45, 20, 'hull2'); k.truss([0, 4, -80], [0, 4, -100.4], F ? 5.6 : 6.6, 'iron'); if (k.lod < 2) { for (const z of [-84, -90, -96]) { k.mb.push().translate(0, 4, z); k.lathe([[1.7, -0.5], [2.1, -0.4], [2.1, 0.4], [1.7, 0.5]], { seg: 20 }, z === -90 ? 'band' : 'dark'); k.mb.pop(); } for (const s of [-1, 1]) k.pipe([[s * 1.9, 5.6, -80], [s * 1.9, 5.6, -99]], 0.16, { step: 4, mat: s > 0 ? 'line' : 'steel' }); }
    yield; hull(k, [[-103.4, oct(1.6, 1.6, 0.8, 4), dark], [-102.2, oct(3.2, 3.2, 1.2, 4), {}], [-99.6, oct(3.2, 3.2, 1.2, 4)]], { size: 2.4 }); cap(k, oct(1.6, 1.6, 0.8, 4), -103.4, false, 'dark'); cap(k, oct(3.2, 3.2, 1.2, 4), -99.6, true, 'dark');
    yield; for (const [x, y, l] of [[0, 4, 7.6], [1.0, 5.0, 4.4], [-1.0, 3.0, 3.6]]) k.tube([x, y, -103.3], [x, y, -103.3 - l], 0.12, 0.03, 8, 'steel'); k.on([0, 7.2, -101], '+y', () => k.lamp(0, 0, 'nav', { color: F ? 'red' : 'white', program: 'flash', r: 0.3, power: 1.0, radius: 16 })); k.on([0, 0.8, -101], '-y', () => k.lamp(0, 0, 'nav', { color: 'red', program: 'blink', r: 0.3, power: 0.7, radius: 14 }));
    yield; k.at(0, 7.3, -83.6, 0, () => { k.slab(-1.9, 0, -4.2, 1.9, 1.5, 2.2, 0.16, 'hull'); k.on([0, 0.75, -4.2], '-z', () => { for (const s of [-0.9, 0.9]) k.lathe([[0.55, 0], [0.55, 0.3], [0.46, 0.3], [0.44, -0.1], [0, -0.1]], { seg: 16 }, 'dark'), k.mb.push(), k.mb.translate(s, 0, 0), k.lathe([[0.6, 0], [0.6, 0.35], [0.48, 0.35]], { seg: 16 }, 'steel'), k.lathe([[0.48, 0.35], [0.46, 0.06], [0, 0.06]], { seg: 16 }, 'comp'), k.mb.pop(); }); k.on([0, 1.5, -1], '+y', () => k.hatch(0, 0, 1.4, 1.8)); });
  }

  // ================================================================ the inside of the bay. Everything in it is lit by its own lamps (bake)
  function* bay(k, F) {
    const lamp = F ? 'red' : 'light', guide = F ? 'red' : 'green', T = 10.4, seg = 8, L = k.lod;
    const wall = (s, z, fn) => k.on([8 * s, 0, z], s > 0 ? '-x' : '+x', () => fn((q) => (s > 0 ? q : -q)));
    // the deck: plates, the slot of the catapult, lines, the ring where a ship stands (z = -2)
    const plates = { mat: 'floor', size: 4, lift: 0.0, raise: 0.01, gap: 0.03, bare: false, mix: { vent: 0.02, hatch: 0.03, bay: 0, inset: 0 } }; for (let i = 0; i < 8; i++) { const z = 32 - i * seg; k.mb.open = Math.max(0.06, 0.5 - i * 0.1); k.skin([-8, 0, z], [8, 0, z], [8, 0, z - seg], [-8, 0, z - seg], plates); }
    k.mb.open = 0.12; k.on([0, 0.02, 0], '+y', () => {
      for (const s of [-1, 1]) { k.box(s * 0.55 - 0.13, -31.6, 0, s * 0.55 + 0.13, -4, 0.035, 'comp', '+z+x-x'); k.box(s * 5.2 - 0.16, -32, 0, s * 5.2 + 0.16, 22, 0.02, 'stripe', '+z'); }
      k.sign(0, 2, 9.6, 9.6, 'ring', { on: 'floor', paint: 'line', out: 0.03 }); k.sign(0, 2, 3.0, 3.0, 'cross', { on: 'floor', paint: 'line', out: 0.04 }); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; k.lamp(Math.cos(a) * 5.05, 2 + Math.sin(a) * 5.05, 'dot', { color: 'white', r: 0.11 }); } k.number(-4.2, 10.4, 2.0, '1', { on: 'floor', paint: 'hull', out: 0.03 }); k.number(4.2, 10.4, 2.0, '1', { on: 'floor', paint: 'hull', out: 0.03 });
      for (let i = 0; i < 15; i++) for (const s of [-1, 1]) k.strip(s * 6.1, -31 + i * 4, 0.34, 1.3, guide, { program: 'chase', phase: i / 8, power: 0.34, radius: 6 }); for (let i = 0; i < 9; i++) k.strip(0, -30.5 + i * 3, 0.16, 1.2, lamp, { program: 'chase', phase: i / 8, power: 0.16, radius: 4 });
    });
    k.mb.open = 0.04; k.mat('dark'); k._q([-8.6, T + 0.35, -32], [8.6, T + 0.35, -32], [8.6, T + 0.35, 32], [-8.6, T + 0.35, 32]); for (let i = 0; i < 8; i++) for (const s of [-1, 1]) for (const e of [0, 1]) { const z = 31.4 - i * 7.85 - (e ? 7.85 : 0), a = z - 0.72, b = z + 0.72; wall(s, z, () => { k.mat('dark'); k._q([-0.75, 0, -0.45], [0.75, 0, -0.45], [0.75, T + 0.4, -0.45], [-0.75, T + 0.4, -0.45]); }); if (e || i) break; }
    yield; for (const s of [-1, 1]) wall(s, 0, () => { k.mat('dark'); k._q([-32, 6.9, -0.5], [32, 6.9, -0.5], [32, T + 0.4, -0.5], [-32, T + 0.4, -0.5]); });
    // portals of steel every eight metres, each with its frame of light for the one who comes in; between them ducts, pipes and big lamps
    for (let i = 0; i <= 8; i++) {
      yield;       const z = 31.4 - i * 7.85, end = i === 8; k.mb.open = Math.max(0.08, 0.55 - i * 0.12); for (const s of [-1, 1]) { k.slab(s > 0 ? 7.3 : -8.1, 0, z - 0.55, s > 0 ? 8.1 : -7.3, T, z + 0.55, 0.14, 'hull2'); k.wedge([[s * 7.4, 6.0, z - 0.3], [s * 7.4, 8.0, z - 0.3], [s * 5.6, 8.0, z - 0.3]].slice()[s > 0 ? 'slice' : 'reverse'](), [[s * 7.4, 6.0, z + 0.3], [s * 7.4, 8.0, z + 0.3], [s * 5.6, 8.0, z + 0.3]].slice()[s > 0 ? 'slice' : 'reverse'](), 'hull2'); }
      k.slab(-7.4, 7.9, z - 0.55, 7.4, 8.9, z + 0.55, 0.14, 'hull2'); if (end) continue;
      k.on([0, 0, z + 0.55], '+z', () => { const o = { program: 'chase', phase: i / 8, power: 0.5, radius: 9 }; for (const s of [-1, 1]) k.strip(s * 7.68, 3.6, 0.20, 5.6, lamp, o); k.strip(0, 8.4, 9, 0.20, lamp, o); }); k.on([0, 0, z - 0.55], '-z', () => { for (const s of [-1, 1]) { k.lamp(s * 7.7, 5.4, 'wall', { color: F ? 'red' : 'warm', power: 0.4 }); k.stripes(s * 7.7, 0.05, 0.7, 1.1); } });
      // the ceiling of this stretch
      const c = z - 3.92; k.mb.open = Math.max(0.05, 0.4 - i * 0.1); k.on([0, T, c], '-y', () => k.panels(-8, -3.4, 16, 6.8, { size: 3, mat: 'dark', mix: { vent: 0.12, bay: 0.34, hatch: 0, inset: 0.1 } }));
      for (const s of [-1, 1]) { k.on([s * 3.1, 9.0, c], '-y', () => { k.pad(0, 0, 1.7, 5.4, { h: 0.12, mat: 'dark' }); }); k.on([s * 3.1, 8.88, c], '-y', () => { for (const q of [-1, 1]) k.strip(q * 0.45, 0, 0.26, 4.8, F ? 'warm' : 'white', { power: F ? 0.8 : 1.1, radius: 14 }); }); for (const q of [-2, 2]) k.tube([s * 3.1, 9.0, c + q], [s * 3.1, T, c + q], 0.05, 0.05, 6, 'iron', false); }
    }
    k.mb.open = 0.1; for (const s of [-1, 1]) { k.pipe([[s * 5.6, 9.5, 31], [s * 5.6, 9.5, -31.4]], 0.46, { step: 3.9, mat: 'hull2' }).pipe([[s * 6.7, 9.6, 31], [s * 6.7, 9.6, -31.4]], 0.2, { step: 3.9 }).pipe([[s * 6.7, 9.0, 31], [s * 6.7, 9.0, -31.4]], 0.13, { step: 3.9, mat: 'line' }); } k.cables([0.6, 9.4, 31], [0.6, 9.4, -31], 5, 0.0); k.box(-0.9, 9.9, -31, -0.1, 10.2, 31, 'iron');

    // ---- the walls, eight stretches a side: what happens behind them
    const big = { size: 2.6 }, skinWall = (o) => k.panels(-3.4, 0, 6.8, T, Object.assign({}, big, o));
    const kinds = { 1: ['plain', 'dart', 'tower', 'dart', 'service', 'stairs', 'shuttle', 'plain'], '-1': ['plain', 'shuttle', 'dart', 'shop', 'dart', 'tanks', 'plain', 'gate'] };
    for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { yield; k.mb.open = Math.max(0.06, 0.45 - i * 0.11); for (const f of kinds[s][i] === 'dart' || kinds[s][i] === 'shuttle' ? [1, 2] : [0]) { if (f > 1) yield; wall(s, 31.4 - 3.925 - i * 7.85, (X) => stretch(k, F, kinds[s][i], i, s, X, skinWall, f)); } }
    // ---- the wall at the inner end: a gate that stands open a little, the window of the deck officer over it
    k.mb.open = 0.06; k.on([0, 0, -31.9], '+z', () => {
      k.panels(-8, 0, 16, T, { size: 3, holes: [[4, 0, 12, 5.2]], mat: 'hull' }); k.gate(0, 0, 8, 5.2, { open: 0.42, light: F ? 'red' : 'warm' }); k.window(0, 6.7, 9.6, 1.7, { rooms: 4, light: F ? 'red' : 'white' }); for (const s of [-1, 1]) { k.number(s * 6.3, 4.2, 1.8, '1', { plate: null, paint: 'band' }).lamp(s * 6.3, 6.6, 'flood', { color: 'white', tilt: 0.9, power: 1.0, radius: 14 }).door(s * 6.2, 0, 1.1, 2.1, { lamp: 'warm' }); } k.strip(0, 5.95, 9, 0.16, F ? 'red' : 'amber', { program: 'breathe', power: 0.4 });
    });
    // ---- who is about: two men with lit wands wave the pilot in, others at work, tugs, crates. The way (|x| < 5) stays free
    yield; for (const s of [-1, 1]) k.at(s * 6.0, 0, -9.4, 0, () => { k.person(0, 0, 0, { yaw: 0, suit: 'line' }); for (const q of [-1, 1]) k.move({ kind: 'swing', at: [q * 0.24, 1.36, 0], axis: [0, 0, 1], amp: 0.7, speed: 0.55, phase: q > 0 ? 0 : 0.5, own: 0 }, () => { k.tube([q * 0.24, 1.36, 0], [q * 0.62, 1.62, 0.12], 0.05, 0.045, 6, 'line'); k.tube([q * 0.62, 1.62, 0.12], [q * 0.92, 2.18, 0.2], 0.035, 0.035, 6, 'amber'); }); });
    yield; k.tug(6.0, 0, -21.6, { yaw: 0.2, driver: true }).tug(-6.1, 0, 12.6, { yaw: 3.0 }); yield; crates(k, 4.3, 0, -29.6, 5); crates(k, -7.0, 0, -29.8, 4); crates(k, -7.2, 0, 26.4, 1); for (const [x, z, y] of [[-6.6, 6.2, 1.6], [6.6, 13.4, -1.6], [6.5, -14.6, -2.4], [-5.6, -17.4, 1.0], [5.6, 27.6, -1.2], [-3.4, -28.6, 0.4], [-6.9, -3.2, 1.7]]) { yield; k.person(x, 0, z, { yaw: y }); }
    // the lip outside: the deck runs on to the edge
    k.mb.open = 0.7; k.on([0, 0.02, 33.2], '+y', () => k.box(-8, -1.1, -0.1, 8, 1.4, 0, 'deck', '+z'));
  }
  // one stretch of a wall, 6.8 m between two portals. x right, y up, z into the bay
  // only: 1 = the hall without the craft in it, 2 = the craft (two steps while she is built in flight)
  function stretch(k, F, what, i, s, X, skinWall, only) {
    const warm = F ? 'red' : 'warm', white = F ? 'warm' : 'white', T = 10.4, hall = (d, h, fn) => { if (only === 2) { const was = k.mb.open; k.mb.open = was * 0.5; fn(d); k.mb.open = was; return; } skinWall({ holes: [[0.2, 0, 6.6, h]] }); k.stripes(0, h + 0.05, 6.6, 0.3); niche(k, -3.2, 0, 3.2, h, d, { size: 2.6 }); const was = k.mb.open; k.mb.open = was * 0.5; k.on([0, h - 0.06, -d * 0.5], '-y', () => { for (const q of [-1.7, 1.7]) k.strip(q, 0, 0.34, d * 0.62, white, { power: 1.0, radius: 12 }); }); fn(d); k.mb.open = was; };
    if (what === 'dart' || what === 'shuttle') hall(what === 'dart' ? 12 : 13, 6.4, (d) => {
      const y = X(1) > 0 ? 1 : -1; if (only !== 1) { if (what === 'dart') dart(k, 0, 0, -d * 0.52, 0.0, { band: (i + s) % 2 || F ? 'band' : TEAL }); else shuttle(k, 0.1, 0, -d * 0.55, 0.0, { n: String(30 + i), band: F ? 'band' : TEAL }); if (only === 2) return; }
      k.on([0, 0, -d], '+z', () => { k.gate(-0.4, 0, 3.8, 3.4).door(2.5, 0, 0.95, 2.1, { lamp: warm }).number(0, 4.9, 1.5, String(10 + i * 2 + (s > 0 ? 1 : 0)), { plate: null }); }); k.at(-2.6, 0, -1.6, 0, () => k.barrel(0, 0, 0).crate(0.1, 0, -1.4, 0.8)); k.person(2.3 * y, 0, -2.2).person(-1.9 * y, 0, -d * 0.4); k.pipe([[-3.0, 0, -d * 0.7], [-3.0, 5.6, -d * 0.7], [-3.0, 5.6, -0.6]], 0.1).cables([3.05, 5.2, -0.8], [3.05, 5.2, -d + 0.5], 4, 0);
    });
    else if (what === 'tower') { skinWall({ holes: [[0.6, 3.9, 6.2, 7.3]] }); k.at(0, 3.5, 0.0, 0, () => k.on([0, 0, 0], '+z', () => { k.window(0, 2.1, 5.4, 2.6, { rooms: 2, light: white, out: 0.2 }); })); k.slab(-3.2, 3.1, 0, 3.2, 3.4, 1.1, 0.05, 'deck'); k.at(0, 3.4, 0, 0, () => k.rail([[-3.1, 0, 1.0], [3.1, 0, 1.0]]).person(1.4, 0, 0.6, { yaw: 0.1 }).person(-1.8, 0, 0.55, { yaw: -0.2 })); for (const q of [-2.6, 0, 2.6]) k.beam([q, 1.9, 0.1], [q, 3.1, 0.9], 0.14, 0.2); k.door(-1.9, 0, 1.2, 2.15, { lamp: warm, open: true }).sign(0.4, 1.9, 0.8, 0.8, 'danger', {}).hatch(2.0, 1.3, 1.4, 1.6); }
    else if (what === 'service' || what === 'shop') hall(4.2, 5.2, (d) => {
      const T0 = what === 'shop'; k.on([0, 0, -d], '+z', () => { k.windows(-1.6, 3.9, 3, { w: 1.2, h: 0.9, gap: 0.4, light: white }); k.greebles(-3.0, 0.2, T0 ? 2.4 : 5.8, 2.6, { n: 0.8, h: 0.7 }); if (T0) k.door(1.9, 0, 1.2, 2.1, { lamp: warm }); });
      if (T0) { k.slab(-2.6, 0, -2.2, 0.6, 0.95, -1.2, 0.05, 'dark'); k.slab(-2.7, 0.95, -2.3, 0.7, 1.05, -1.1, 0.03, 'steel'); k.at(-1.0, 1.05, -1.7, 0, () => k.crate(-0.9, 0, 0, 0.45).tube([0.2, 0.18, 0], [1.2, 0.18, 0.1], 0.18, 0.18, 14, 'steel')); k.person(-1.5, 0, -0.6, { yaw: 3.0 }).person(0.2, 0, -0.5, { yaw: 2.6 }); k.barrel(2.6, 0, -0.8); }
      else { for (let r = 0; r < 3; r++) { k.slab(-2.9, 0.6 + r * 1.15, -2.6, 2.9, 0.72 + r * 1.15, -1.0, 0.03, 'iron'); if (k.see(0.5)) for (let j = 0; j < 4; j++) { k.mb.push().translate(-2.7, 1.0 + r * 1.15, -2.3 + j * 0.42); k.mb.push().rotateY(Math.PI / 2); k.lathe([[0.0, 0], [0.16, 0.5], [0.18, 0.8], [0.18, 3.6], [0.12, 3.8], [0, 3.8]], { seg: 12 }, j % 2 ? 'hull' : 'line'); k.mb.pop(); k.mb.pop(); } } for (const q of [-2.85, 2.85]) k.box(q - 0.08, 0, -2.6, q + 0.08, 3.4, -1.0, 'iron'); k.person(1.6, 0, -0.3, { yaw: 2.9 }); }
    });
    else if (what === 'stairs') { skinWall({}); k.slab(-3.2, 3.6, 0, 3.2, 3.8, 1.3, 0.05, 'deck'); k.at(0, 3.8, 0, 0, () => k.rail([[-1.6, 0, 1.2], [3.1, 0, 1.2]])); k.mb.push().translate(-3.2, 0, 0.65).rotateY(-Math.PI / 2); k.mb.pop(); k.at(2.9, 0, 0.72, Math.PI / 2, () => k.stairs(0, 0, 0, 1.0, 3.7, 4.4)); k.door(2.2, 3.8, 1.2, 2.1, { lamp: warm }).windows(-2.2, 5.2, 2, { w: 1.4, h: 1.0, gap: 0.5, light: white }).lamp(-2.4, 2.6, 'wall', { color: white, power: 0.5 }).sign(-2.4, 1.6, 1.0, 1.0, 'ladder', {}); }
    else if (what === 'tanks') { skinWall({}); for (const q of [-2.1, 0.3, 2.3]) k.tank(q, 0, 1.0, 0.8, 3.4, { sign: q > 0 ? 'drop' : 'flame', mat: q > 1 ? 'line' : 'hull' }); k.pipe([[-3.2, 4.4, 0.4], [3.2, 4.4, 0.4]], 0.18).pipe([[-2.1, 3.4, 1.0], [-2.1, 4.4, 1.0], [-2.1, 4.4, 0.4]], 0.12).pipe([[0.3, 3.4, 1.0], [0.3, 4.4, 1.0], [0.3, 4.4, 0.4]], 0.12).pipe([[2.3, 3.4, 1.0], [2.3, 4.4, 1.0], [2.3, 4.4, 0.4]], 0.12, { mat: 'line' }).lamp(0, 5.6, 'wall', { color: white, power: 0.5 }); k.windows(-1.7, 6.6, 3, { w: 1.2, h: 0.8, gap: 0.5, light: white }); }
    else if (what === 'gate') { skinWall({ holes: [[0.8, 0, 6.0, 4.4]] }); k.gate(0, 0, 5.2, 4.4, { open: 0.25, light: warm }).number(0, 6.2, 1.4, '40', { plate: null }); }
    else { skinWall({}); k.number(X(0.4), 5.2, 2.6, i ? '3' : s > 0 ? '1' : '2', { plate: null, paint: 'band' }).sign(X(-1.8), 1.7, 1.0, 1.0, i ? 'hook' : 'flame', { plate: 'line', paint: [0.05, 0.05, 0.05] }).hatch(X(1.2), 1.6, 1.7, 2.1).lamp(X(-0.4), 3.4, 'wall', { color: white, power: 0.45 }).ladder(X(2.9), 0, 7).pipe([[X(-2.7), 0, 0.25], [X(-2.7), 7.4, 0.25], [X(2.2), 7.4, 0.25]], 0.13); }
  }

  // ---- light from the lamps of the model itself, laid down in the vertices once: it costs nothing while drawing. The lit things carry it as a small emissive
  // number (the shader takes 0 .. 0.35 as "lit by the lamps in here") and a tint of the lamp's colour. room: base brightness of a closed place, else only steady lamps outside
  function* bake(mb, room, gain) {
    const V = mb.verts, L = mb.lamps.filter((l) => l.power > 0.1 && (room !== undefined || l.lamp < 16)); if (!L.length) return mb; const cell = 6, G = new Map(), key = (x, y, z) => x + 512 * (y + 64 * z);
    for (const l of L) { const r = Math.min(l.radius * 1.15, room !== undefined ? 15 : 13), c = l.color, m = Math.max(c[0], c[1], c[2], 1e-3), e = { p: l.at, r, q: l.power * (l.lamp >= 16 ? 0.55 : 1), c: c.map((v) => v / m) }; for (let x = Math.floor((l.at[0] - r) / cell); x <= Math.floor((l.at[0] + r) / cell); x++) for (let y = Math.floor((l.at[1] - r) / cell); y <= Math.floor((l.at[1] + r) / cell); y++) for (let z = Math.floor((l.at[2] - r) / cell); z <= Math.floor((l.at[2] + r) / cell); z++) { const h = key(x, y, z); let a = G.get(h); if (!a) G.set(h, a = []); a.push(e); } }
    for (let i = 0; i < V.length; i += 16) {
      if (!(i & 65535)) yield; const em = V[i + 12], id = V[i + 15]; const sign = id === 21; if (!sign && (em < 0 || em >= 0.35 || id === 20 || V[i + 14] > 0 || (room === undefined && em > 0))) continue; const x = V[i], y = V[i + 1], z = V[i + 2], near = G.get(key(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell))); let a = room || 0, R = a, g = a, b = a;
      if (near) for (const l of near) { const dx = l.p[0] - x, dy = l.p[1] - y, dz = l.p[2] - z, d2 = dx * dx + dy * dy + dz * dz, w = 1 - d2 / (l.r * l.r); if (w <= 0) continue; const d = Math.sqrt(d2) + 1e-3, n = (dx * V[i + 3] + dy * V[i + 4] + dz * V[i + 5]) / d, f = l.q * w * w * (room !== undefined ? 0.22 + 0.78 * Math.max(0, n) : Math.max(0, n)) * gain / (1 + d2 * 0.09); a += f; R += f * l.c[0]; g += f * l.c[1]; b += f * l.c[2]; }
      if (a < 0.002) continue; if (sign) { V[i + 13] = 1 + Math.min(0.345, a / (1 + a * 0.9)); continue; } const m = Math.max(R, g, b), t = (v) => Math.pow(v / m, 0.22); V[i + 12] = Math.min(0.345, a / (1 + a * 0.9)); if (room !== undefined || a > 0.02) { V[i + 8] *= t(R); V[i + 9] *= t(g); V[i + 10] *= t(b); }
    }
    return mb;
  }

  SF.shipyard = { oct, grow, face, hull, hullSteps, cap, each, flank, inner, turret, shuttle, dart, crates, niche, bake };      // for the cruisers (sf_models_cruisers.js)

  // ---- the whole ship
  const boxOf = (rec, g) => { for (const b of (rec && rec.boxes) || []) if (b[2] === g && b[0] !== 1) return b[4] + b[7] > 0 ? 1 : -1; return g === 1 ? 1 : -1; };      // on which side a group lies: x of the boxes and x here are the same
  const PARTS = [body, (k, F, rec) => wing(k, boxOf(rec, 1), F), (k, F, rec) => wing(k, boxOf(rec, 2), F), fin, head];
  // the same as buildMothership, in some two hundred small steps: a job for SF.workshop, that builds her while the game runs
  SF.motherSteps = function* (rec, o) {
    o = o || {}; const side = o.side === 0 ? 0 : 1, F = side === 0, lod = o.lod, soft = o.bake === undefined ? 1 : o.bake, out = { side, parts: [], bay: null, engines: [[-40, 4, 32, F ? 5.0 : 5.7], [40, 4, 32, F ? 5.0 : 5.7]], guns: [[-40, 12, 32], [40, 12, 32], [0, 36, 32]] };
    const kit = (seed, look) => SF.kit(Object.assign(new SF.MeshBuilder(lod), { miss: o.miss }), { look: look || (F ? 'foe' : OURS), seed, age: F ? 0.55 : 0.34 }), want = (g) => !o.only || o.only.includes(g);
    for (let g = 0; g < PARTS.length; g++) { out.parts[g] = null; if (!want(g)) continue; const k = kit(331 + g); yield* PARTS[g](k, F, rec); yield* bake(out.parts[g] = k.mb, undefined, 0.16); }
    if (want('bay')) { const k = kit(340, F ? HALL_FOE : HALL); k.lit = LIT; yield* bay(k, F); yield* bake(out.bay = k.mb, 0.035 * soft, 0.20 * soft); } return out;
  };
  SF.buildMothership = function (rec, o) { const S = SF.motherSteps(rec, o); let r = S.next(); while (!r.done) r = S.next(); return r.value; };
  // what one sees where a part broke off: torn decks, machinery, a ragged rim that still glows. g: the part (0 hull, 1 2 wings, 3 fin and bridge, 4 head)
  SF.motherTorn = function (g, rec) {
    const k = SF.kit(new SF.MeshBuilder(1), { look: 'foe', seed: 350 + g, age: 0.9 }), mb = k.mb, s = g === 2 ? -1 : 1, box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const tear = (p, face_, P) => k.on(p, face_, () => {           // P: the outline of the break, seen from outside, counter-clockwise
      const R = k.rng(P.length, P[0][0], P[1][0]), cx = P.reduce((a, q) => a + q[0], 0) / P.length, cy = P.reduce((a, q) => a + q[1], 0) / P.length, W = Math.max(...P.map((q) => Math.abs(q[0] - cx))), H = Math.max(...P.map((q) => Math.abs(q[1] - cy)));
      k.mat('machine', 0.55); for (let i = 1; i + 1 < P.length; i += 2) { const q = [P[0], P[i], P[i + 1], P[Math.min(i + 2, P.length - 1)]].map((v) => [cx + (v[0] - cx) * 0.96, cy + (v[1] - cy) * 0.96, 0.05]); k._q(...q); }
      const floors = Math.max(1, Math.round(H * 2 / 3.2)); for (let i = 1; i < floors; i++) { const y = cy - H + i * 2 * H / floors, w = W * (0.7 + 0.2 * R()); k.slab(cx - w, y - 0.14, 0, cx + w * (0.6 + 0.4 * R()), y + 0.14, 0.6 + 2.2 * R(), 0.05, 'dark'); }
      for (let i = 0; i < W * H * 0.14; i++) { const x = cx + (R() * 2 - 1) * W * 0.85, y = cy + (R() * 2 - 1) * H * 0.8, l = 0.8 + 2.6 * R(); k.tube([x, y, 0], [x + (R() - 0.5) * l, y + (R() - 0.5) * l, l], 0.10 + 0.14 * R(), 0.06, 5, R() < 0.5 ? 'steel' : 'iron', false); }
      mb.setMaterial(1.0, 0.24, 0.04, 1, 2.4, 0.5, 0, 0); for (let i = 0; i < W * H * 0.10; i++) { const x = cx + (R() * 2 - 1) * W * 0.8, y = cy + (R() * 2 - 1) * H * 0.75, r = 0.3 + 0.7 * R(); k.box(x - r, y - 0.12, 0, x + r, y + 0.12, 0.3 + 0.8 * R()); }
      for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 2.4)); for (let j = 0; j < n; j++) { const u = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], p0 = u(j / n), p1 = u((j + 1) / n), m = u((j + 0.2 + 0.6 * R()) / n), h = 0.4 + 2.4 * R() * R(), A = [p0[0], p0[1], 0], B = [p1[0], p1[1], 0], C = [m[0], m[1], h]; k.mat('dark', 0.8); mb.addTriangle(A, B, C); mb.addTriangle(B, A, C); mb.setMaterial(1.0, 0.30, 0.05, 1, 2.2, 0.5, 0, 0); const w = (v) => [cx + (v[0] - cx) * 0.95, cy + (v[1] - cy) * 0.93, 0.12]; k._q(w(A), w(B), [B[0], B[1], 0.02], [A[0], A[1], 0.02]); } }
    });
    if (g === 1 || g === 2) tear([s * 16.2, 0, 0], s > 0 ? '-x' : '+x', box(-31.5, 0.4, 31.5, 7.6)); if (g === 4) tear([0, 0, -64.1], '+z', oct(9, 5.6, 3, 4)); if (g === 3) tear([0, 12, 0], '-y', box(-3.8, -31, 3.8, 31));
    if (g === 0) { tear([0, 0, -64.2], '-z', oct(8.4, 5.2, 3, 4)); for (const q of [-1, 1]) tear([q * 16.1, 0, 0], q > 0 ? '+x' : '-x', box(-31.5, 0.6, 31.5, 7.4)); tear([0, 12.1, 0], '+y', box(-3.8, -31, 3.8, 31)); } return mb;
  };
  // all of her in one MeshBuilder: for tests and for tools/hit_shapes.js
  SF.wholeMothership = function (rec, o) {
    const m = SF.buildMothership(rec, o), mb = new SF.MeshBuilder(m.parts[0].lod); for (const p of m.parts.concat(m.bay ? [m.bay] : [])) { const n = mb.verts.length / 16; for (let i = 0; i < p.verts.length; i++) mb.verts.push(p.verts[i]); for (let i = 0; i < p.ext.length; i++) mb.ext.push(p.ext[i]); for (const i of p.indices) mb.indices.push(i + n); } return mb;
  };
})(typeof window !== 'undefined' ? (window.SF = window.SF || {}) : (globalThis.SF = globalThis.SF || {}));
