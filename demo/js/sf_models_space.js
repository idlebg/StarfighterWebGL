// sf_models_space.js — what people built in space: the two stations (type 34 of the SPACE set) and the floating guns, on top of SF.kit. Models only: the stations
// are drawn by sf_station_view.js, the guns by the object layer. invented: all of it; the original's are the collision boxes, the gun points and the hangar mouth.
//
// HAVEN, the friendly one (white and warm, people live here)        THORN, the enemy's (black iron, spikes, a red heart)
//   ring      12 pieces of 30 degrees that turn round the hub: homes, green, works      blade     four black wings with forked ends, a gun between the claws of two
//   hub       8 pieces of 45 degrees: docks below, a garden under glass above            jaw       four teeth round the heart, gear: a toothed wheel that turns round it
//   mast arm  the tower with its bridge, four laboratories                               spire horn
//   neck keep the shaft with the core, the harbour with its open hall (+Z)               keep fang
//   dock mount turret   two arms with a ferry at the end, two with a gun
// Both stand on the same six boxes (model units, 16 = a cell; y up): keep x z +-24, y -63 .. -12; neck x z +-8, y -12 .. 20; deck a cross of 142 x 80, y 20 .. 36;
// mast x z +-8, y 33 .. 108; two arms +-40 long, 17 wide, y 65 .. 80. Guns at x +-71.9, y 27.8; ships leave through (0, -40, 24); missiles from (+-24, -40, 0).
//
// SF.STATIONS[name] = { look, parts: { part: builder(k, broken) }, plan: [{ part, yaw, at, turn, group, breaks }], core, burns }
//   yaw (radians) and at place the part, turn = turns a second round the mast (0: stands), group 0..4 = the five pieces that fly off when the station dies,
//   breaks = the share of its shields a station has lost when this part is torn (missing: never). broken: the builder draws the torn one.
// SF.stationDesign(side) -> name      SF.buildStationPart(name, part, broken) -> mesh builder with .lamps      SF.buildStation(name) -> the whole one in one builder
(function (root) {
  'use strict';
  const SF = root.SF, TAU = Math.PI * 2, D = Math.PI / 180;
  // a point at radius r, angle a (0 = +z, growing to +x), height y
  const P = (r, a, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
  // panels between two corners [r, y] of a profile over the angles a0..a1. The profile runs up the outside, over the top to the inside
  const band = (k, a0, a1, p, q, o) => k.skin(P(p[0], a0, p[1]), P(p[0], a1, p[1]), P(q[0], a1, q[1]), P(q[0], a0, q[1]), o);
  const flat = (k, a0, a1, p, q, m, s) => k.quad(P(p[0], a0, p[1]), P(p[0], a1, p[1]), P(q[0], a1, q[1]), P(q[0], a0, q[1]), m, s);
  // a frame on a wall that looks away from the mast (in: towards it): x right, y up, z out
  const wall = (k, a, d, y, fn, inside) => k.on(P(d, a, y), [inside ? [-Math.sin(a), 0, -Math.cos(a)] : [Math.sin(a), 0, Math.cos(a)], [0, 1, 0]], fn);
  // the corners of a closed profile moved out by e
  function grow(R, e) {
    const n = R.length, nrm = R.map((p, i) => { const q = R[(i + 1) % n], x = q[0] - p[0], y = q[1] - p[1], l = Math.hypot(x, y) || 1; return [y / l, -x / l]; });
    return R.map((p, i) => { const a = nrm[(i + n - 1) % n], b = nrm[i], d = 1 + a[0] * b[0] + a[1] * b[1]; return [p[0] + (a[0] + b[0]) / d * e, p[1] + (a[1] + b[1]) / d * e]; });
  }
  // a rib that follows a closed profile: from a0 to a1, e out of it
  function hoop(k, R, a0, a1, e, m, shade) {
    const G = grow(R, e), n = R.length; if (!k.see(e * 2.2)) return; k.mat(m, shade); const am = (a0 + a1) / 2, f = 0.72, b0 = am + (a0 - am) * f, b1 = am + (a1 - am) * f, S = grow(R, e * 0.72), l = k.lod;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n; flat(k, l ? a0 : b0, l ? a1 : b1, G[i], G[j]); const S0 = l ? G : S;
      if (!l) { k.quad(P(S[i][0], a0, S[i][1]), P(G[i][0], b0, G[i][1]), P(G[j][0], b0, G[j][1]), P(S[j][0], a0, S[j][1])); k.quad(P(G[i][0], b1, G[i][1]), P(S[i][0], a1, S[i][1]), P(S[j][0], a1, S[j][1]), P(G[j][0], b1, G[j][1])); }
      k.quad(P(R[i][0], a0, R[i][1]), P(S0[i][0], a0, S0[i][1]), P(S0[j][0], a0, S0[j][1]), P(R[j][0], a0, R[j][1])); k.quad(P(S0[i][0], a1, S0[i][1]), P(R[i][0], a1, R[i][1]), P(R[j][0], a1, R[j][1]), P(S0[j][0], a1, S0[j][1]));
    }
  }
  // eight-sided things: half their width h, corners cut by c. Wall 0 looks to +z, 2 to +x, 4 to -z, 6 to -x, the odd ones are the cut corners
  const OCT = (h, c) => [[-(h - c), h], [h - c, h], [h, h - c], [h, c - h], [h - c, -h], [c - h, -h], [-h, c - h], [-h, h - c]];
  function oct(k, a, b, o, skip) {                                     // a, b: [h, c, y] of the lower and the upper outline; o: options, or a function of the wall
    const A = OCT(a[0], a[1]), B = OCT(b[0], b[1]); for (let i = 0; i < 8; i++) { if (skip && skip.includes(i)) continue; const j = (i + 1) % 8; k.skin([A[i][0], a[2], A[i][1]], [A[j][0], a[2], A[j][1]], [B[j][0], b[2], B[j][1]], [B[i][0], b[2], B[i][1]], typeof o === 'function' ? o(i) : o); }
  }
  function octCap(k, h, c, y, up, o) { const C = OCT(h, c).map((p) => [p[0], y, p[1]]), Q = up ? [[0, 1, 2, 7], [7, 2, 3, 6], [6, 3, 4, 5]] : [[5, 4, 3, 6], [6, 3, 2, 7], [7, 2, 1, 0]]; for (const q of Q) k.skin(C[q[0]], C[q[1]], C[q[2]], C[q[3]], o); }
  const octWall = (k, h, c, i, y, fn) => { const a = i * Math.PI / 4; wall(k, a, i & 1 ? (h - c / 2) * Math.SQRT2 : h, y, fn); };
  const octW = (h, c, i) => (i & 1 ? c * Math.SQRT2 : 2 * (h - c));
  // a round body about the mast: profile [[r, y], ...] from low to high
  const turned = (k, R, o, m, s) => k.on([0, 0, 0], '+y', () => k.lathe(R, o, m, s));
  // paint of its own: colour, roughness, material, emission, glass
  const own = (k, c, r, id, em, gl) => { k.mb.setMaterial(c[0], c[1], c[2], 1, em || 0, r === undefined ? 0.6 : r, gl || 0, id || 0); k.T = SF.TEX_TILE[id] || [5, 5]; return k; };

  function tree(k, x, y, z, h, tone, em) {
    const R = k.rng(x, y, z, h), r = h * 0.30; k.tube([x, y, z], [x + (R() - 0.5) * h * 0.1, y + h * 0.62, z], h * 0.045, h * 0.028, 6, null, false);
    const n = k.lod > 1 ? 1 : k.lod && h < 2.8 ? 2 : 4; for (let i = 0; i < n; i++) {
      const a = R() * TAU, d = n > 1 ? r * (0.25 + 0.55 * R()) : 0, q = r * (n > 1 ? 0.62 + 0.32 * R() : 1.15), g = tone * (0.8 + 0.4 * R()); own(k, [0.16 * g + 0.05 * R(), 0.33 * g, 0.075 * g], 0.8, 6, em);
      k.mb.push().translate(x + Math.cos(a) * d, y + h * (n > 1 ? 0.52 + 0.30 * R() : 0.66), z + Math.sin(a) * d); k.on([0, 0, 0], '+y', () => k.ball(0, 0, 0, q, 9)); k.mb.pop();
    }
  }
  // a room that something tore open, for the broken pieces: floors and frames between the points of a profile, black inside, embers, hanging cables
  function ruin(k, x0, y0, z0, x1, y1, z1, o) {
    o = o || {}; const R = k.rng(x0, y0, z0, x1), step = o.step || 4, n = Math.max(1, Math.round((x1 - x0) / step)), f = Math.max(1, Math.round((y1 - y0) / 4)); k.with({ open: 0.5, age: 1 }, () => {
      for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, t = R(); k.box(x - 0.16, y0, z0, x + 0.16, y1 - (y1 - y0) * 0.35 * t, z1 - (z1 - z0) * 0.5 * R(), 'iron', null, 0.55); }
      for (let j = 0; j <= f; j++) for (let i = 0; i < n; i++) { if (R() < 0.22) continue; const y = y0 + (y1 - y0) * j / f, x = x0 + (x1 - x0) * i / n, w = (x1 - x0) / n; k.box(x, y - 0.12, z0, x + w * (0.6 + 0.4 * R()), y + 0.12, z1 - (z1 - z0) * 0.7 * R(), 'machine', null, 0.45); }
      k.mat('comp', 0.6); k.box(x0, y0, z0 + 0.3, x1, y1, z0 + 0.5, 'machine', '+z', 0.35);
      for (let i = 0; i < n * f; i++) { const x = x0 + (x1 - x0) * R(), y = y0 + (y1 - y0) * R(), z = z0 + 0.6 + (z1 - z0) * 0.5 * R(), s = 0.12 + 0.35 * R(); k.mb.lamp = SF.lamp('tube', R()); k.mat([1.0, 0.36, 0.06]); k.mb.mat[0] = 1.6; k.mb.mat[3] = 0; k.box(x - s, y - s * 0.3, z, x + s, y + s * 0.3, z + 0.1, null, '+z+y-y'); k.mb.lamp = 0; }
      for (let i = 0; i < 3; i++) k._note([x0 + (x1 - x0) * (i + 0.5) / 3, (y0 + y1) / 2, z0 + (z1 - z0) * 0.6], [1.0, 0.40, 0.10], 0.8, 20, SF.lamp('tube', i / 3));
      for (let i = 0; i < n * 2; i++) { const x = x0 + (x1 - x0) * R(), y = y1 - (y1 - y0) * R() * 0.5; k.cables([x, y, z1 - 1.5 * R()], [x + (R() - 0.5) * 3, y - 2 - 4 * R(), z1 + (R() - 0.3) * 2.5], 2, 0.5); }
    });
  }
  // torn plates that stand out from a wall: what is left of its skin along the edge of a hole
  function shards(k, x0, y0, x1, y1, n, m) {
    const R = k.rng(x0, y0, x1, y1), per = 2 * (x1 - x0 + y1 - y0); k.mat(m || 'hull', 0.55); for (let i = 0; i < n; i++) {
      let t = (i + R()) / n * per, x, y, nx = 0, ny = 0; if (t < x1 - x0) { x = x0 + t; y = y0; ny = 1; } else if ((t -= x1 - x0) < y1 - y0) { x = x1; y = y0 + t; nx = -1; } else if ((t -= y1 - y0) < x1 - x0) { x = x1 - t; y = y1; ny = -1; } else { t -= x1 - x0; x = x0; y = y1 - t; nx = 1; }
      const w = 0.7 + 1.5 * R(), l = 0.8 + 2.2 * R(), up = (R() - 0.25) * 2.2, tx = -ny * w / 2, ty = nx * w / 2, a = [x - tx, y - ty, 0.05], b = [x + tx, y + ty, 0.05], c = [x + tx * 0.4 + nx * l, y + ty * 0.4 + ny * l, up], d = [x - tx * 0.6 + nx * l * 0.8, y - ty * 0.6 + ny * l * 0.8, up * 0.7]; if (!k.see(w)) continue; k.quad(a, b, c, d); k.quad(b, a, d, c);
    }
  }

  // ================================================================ HAVEN
  const RING = [[62.6, 17.4], [66, 20.8], [66, 35], [62.6, 38.4], [55.4, 38.4], [52, 35], [52, 20.8], [55.4, 17.4]], H = 7.5 * D, CO = Math.cos(H), RW = 2 * 66 * Math.sin(H);
  // what looks out of the ring's outer wall; the frame's foot is the wall's, y 0 .. 14.2, x +-8.6
  const FACADE = {
    homes(k, s) {
      k.windows(-6.4, 2.9, 6, { w: 1.85, h: 1.9, gap: 0.71 }); k.window(-4.05, 7.5, 7.0, 2.7, { rooms: 3 }).window(4.05, 7.5, 7.0, 2.7, { rooms: 3 }); k.windows(-6.4, 11.5, 6, { w: 1.85, h: 1.9, gap: 0.71 });
      if (k.see(0.5)) { k.slab(-7.7, 5.75, 0, 7.7, 5.95, 1.5, 0.05, 'hull'); k.mat('line'); k.box(-7.7, 5.95, 1.44, 7.7, 6.02, 1.5, 'line'); k.rail([[-7.6, 5.95, 1.4], [7.6, 5.95, 1.4]]); if (s > 0) k.person(2.2, 5.95, 0.8, { yaw: 0.3 }).person(3.1, 5.95, 0.9, { yaw: -0.6 }); else k.person(-4.4, 5.95, 0.9, { yaw: 0.1 }); }
    },
    green(k, s) {
      k.windows(-6.4, 2.9, 6, { w: 1.85, h: 1.9, gap: 0.71 }); k.window(0, 8.6, 15.2, 4.4, { rooms: 5, storeys: 2 }); k.vent(-6.6, 12.6, 2.2, 0.9).vent(6.6, 12.6, 2.2, 0.9);
      if (s < 0) k.sign(0, 12.6, 1.9, 1.9, 'drop', { paint: 'band' }); else k.sign(0, 12.6, 1.9, 1.9, 'star', { paint: 'band' });
    },
    works(k, s) {
      if (s < 0) { k.gate(-3.9, 1.2, 6.4, 6.2, { open: 0.45 }); k.number(2.9, 5.6, 4.0, '7'); k.ladder(6.7, 0.6, 12.6); k.pipe([[7.7, 0.4, 0.4], [7.7, 13.6, 0.4]], 0.26).pipe([[1.0, 9.0, 0.35], [1.0, 11.4, 0.35], [5.6, 11.4, 0.35], [5.6, 13.6, 0.35]], 0.2); k.windows(-6.2, 10.9, 3, { w: 1.7, h: 1.6, gap: 0.6 }); }
      else {                                                        // lifeboats, each behind its round lid
        for (let i = 0; i < 4; i++) { const x = -5.7 + i * 3.8; k.mb.push().translate(x, 4.2, 0); k.lathe([[1.62, 0], [1.62, 0.34], [1.42, 0.5], [1.30, 0.5], [1.30, 0.18]], { seg: 28 }, 'line'); k.lathe([[1.30, 0.18], [1.0, 0.5], [0, 0.68]], { seg: 28, smooth: true }, 'hull'); k.lathe([[0.42, 0.62], [0.42, 0.74], [0, 0.74]], { seg: 14 }, 'glass'); k.mb.pop(); k.lamp(x, 6.5, 'wall', { color: 'green' }); }
        k.greebles(-7.4, 8.2, 6.2, 4.6, { n: 1.1, h: 0.7 }); k.vent(3.6, 10.5, 6.6, 3.6); k.stripes(0, 1.6, 15.4, 0.35);
      }
    },
  };
  function ringPiece(k, kind, broken) {
    const R = RING;
    if (broken) for (const s of [-1, 1]) {                           // its two ends: what was inside, a wall behind it
      const a = s * (2 * H - 0.055), n = [s * Math.cos(a), 0, -s * Math.sin(a)], Q = R.map((p) => P(p[0] - Math.sign(p[0] - 59) * 0.3, a, p[1])); k.mat('dark', 0.55); for (let i = 1; i < 7; i++) s > 0 ? k.mb.addTriangle(Q[0], Q[i + 1], Q[i]) : k.mb.addTriangle(Q[0], Q[i], Q[i + 1]);
      k.on(P(59, a, 28), [n, [0, 1, 0]], () => { ruin(k, -5.9, -7.4, 0.1, 5.9, 7.4, 3.6, { step: 3 }); shards(k, -6.6, -8.6, 6.6, 8.6, 12, 'hull2'); });
    }
    for (const s of [-1, 1]) {
      const a0 = s < 0 ? -2 * H : 0, a1 = a0 + 2 * H, am = a0 + H, seg = (i, o) => band(k, a0, a1, R[i], R[(i + 1) % 8], o), torn = broken && s > 0;
      seg(0, { mat: 'hull2', size: 3.2 }); seg(4, { size: 3.4 }); seg(6, { mat: 'hull2', size: 3.2 }); seg(7, { mat: 'hull2', size: 3.6, mix: { vent: 0.10, bay: 0.12, hatch: 0.10 } });
      if (torn) {
        seg(1, { size: 3.4, holes: [[3.2, 3.0, 14.6, 14.2]], shade: 0.7 }); seg(5, { size: 3.4, shade: 0.8 });
        wall(k, am, 66 * CO, 20.8, () => { ruin(k, -5.6, 3.0, -9, 6.2, 16.4, 0.2, { step: 3.9 }); shards(k, -5.4, 3.0, 6.0, 14.4, 16); });
      } else { seg(1, { size: 3.4, mix: { vent: 0.02, bay: 0.0, hatch: 0.02, inset: 0.05 } }); seg(5, { size: 3.4 }); wall(k, am, 66 * CO, 20.8, () => FACADE[kind](k, s)); }
      if (!torn) seg(2, { size: 3.4, mat: kind === 'works' ? 'hull2' : 'hull' }); if (kind !== 'green' && !torn) seg(3, { size: 3.6, mix: { vent: 0.08, hatch: 0.10 } });
      // the bands of colour, the line of light that tells how the station is
      wall(k, am, 66 * CO, 20.8, () => {
        if (!torn) { k.slab(-RW / 2, 13.3, -0.1, RW / 2, 14.4, 0.42, 0.1, 'band'); k.slab(-RW / 2, 13.0, -0.1, RW / 2, 13.24, 0.34, 0.05, 'line'); } k.slab(-RW / 2, -0.25, -0.1, RW / 2, 0.85, 0.42, 0.1, 'band');
        k.mb.push().translate(0, 0, 0.42); k.strip(0, 0.30, RW - 1.6, 0.30, 'light', { program: 'life', power: 0.7, radius: 16 }); k.mb.pop();
      });
      // the inner wall looks at the hub's garden
      wall(k, am, 52 * CO, 20.8, () => { k.windows(-4.9, 9.6, 5, { w: 1.6, h: 2.4, gap: 0.85 }); if (k.see(0.5)) k.strip(0, 5.6, 11.4, 0.34, 'warm', { power: 0.6, radius: 14 }); k.vent(-3, 2.6, 3, 1.6).hatch(3.2, 2.6, 1.8, 1.8); }, true);
      // below: hatches and lamps
      k.on(P(59 * CO, am, 17.4), [[0, -1, 0], [Math.sin(am), 0, Math.cos(am)]], () => { k.strip(0, 1.9, 9.6, 0.36, 'light', { power: 0.8, radius: 18 }); if (kind === 'works') k.greebles(-6.6, -3.0, 13, 3.8, { n: 0.9, h: 0.9 }); else k.hatch(-3.6, -1.2, 2.4, 2.4).vent(3.4, -1.2, 4.2, 1.8); });
      // above
      if (torn) continue; if (kind === 'green') continue;
      k.at(...P(59 * CO, am, 38.4), am, () => {
        if (kind === 'homes') { for (const x of [-5, 0, 5]) k.on([x, 0, 0.4], '+y', () => { k.pad(0, 0, 3.9, 3.0, { mat: 'hull2', h: 0.35 }); k.mb.push().translate(0, 0, 0.35); k.window(0, 0, 3.2, 2.3, { rooms: 2, storeys: 1 }); k.mb.pop(); }); if (s > 0) k.dish(5.2, 0, -2.2, 1.1); k.rail([[-7.0, 0, 3.2], [7.0, 0, 3.2]]); k.rail([[7.0, 0, -3.2], [-7.0, 0, -3.2]]); }
        else { for (const z of [-1.7, 1.7]) { k.on([-6.6, 1.55, z], '+x', () => k.lathe([[0, 0], [0.9, 0.16], [1.4, 0.8], [1.4, 12.4], [0.9, 13.04], [0, 13.2]], { seg: k.lod > 2 ? 7 : 20, smooth: true }, s > 0 ? 'hull' : 'steel')); for (const x of [-4.4, 0, 4.4]) k.slab(x - 0.3, 0, z - 1.5, x + 0.3, 1.0, z + 1.5, 0.06, 'dark'); } k.pipe([[-7.4, 0.5, 0], [7.4, 0.5, 0]], 0.3); k.pipe([[-7.0, 0, 3.0], [-7.0, 2.2, 3.0], [-7.0, 2.2, -3.0], [-7.0, 0, -3.0]], 0.16); }
      });
    }
    if (kind === 'green') {                                          // a glass vault over a walk under trees
      const V = [[63.6, 37.2], [62.6, 40.6], [60.6, 42.8], [57.4, 42.8], [55.4, 40.6], [54.4, 37.2]], n = 8, ga = -2 * H, gb = broken ? 0 : 2 * H; k.with({ lit: 0.16, open: 0.8 }, () => {
        for (let i = 0; i < 2; i++) { const a0 = i ? 0 : -2 * H, a1 = a0 + 2 * H; own(k, [0.13, 0.23, 0.055], 0.95, 7, 0.10); flat(k, a0, a1, [63.4, 37.0], [54.6, 37.0]); k.mat('deck'); flat(k, a0, a1, [60.1, 37.12], [58.0, 37.12]); }
        const Q = k.rng(3, 1); for (let i = 0; i < 12; i++) { const a = ga + (i + 0.2 + 0.6 * Q()) / 12 * (gb - ga), r = i & 1 ? 61.6 + Q() : 55.6 + Q(), p = P(r, a, 37.0); tree(k, p[0], p[1], p[2], 2.7 + 1.6 * Q(), 0.8 + 0.4 * Q(), 0.10); }
        for (let i = 0; i < 6; i++) { const a = ga + (i + 0.5) / 6 * (gb - ga), p = P(59.4, a, 37.12); if (i % 3) k.person(p[0], p[1], p[2]); k.at(...P(60.6, a, 37.0), a, () => { k.tube([0, 0, 0], [0, 2.1, 0], 0.05, 0.05, 6, 'dark'); k.on([0, 2.1, 0], '+y', () => k.lamp(0, 0, 'nav', { color: 'warm', r: 0.22, power: 0.7, radius: 12 })); }); }
      });
      for (let i = 0; i <= n; i++) { const a = ga + (gb - ga) * i / n; if (k.lod < 2 || k.lod === 2 && i % 4 === 2) for (let j = 0; j < V.length - 1; j++) k.beam(P(V[j][0], a, V[j][1]), P(V[j + 1][0], a, V[j + 1][1]), k.lod > 1 ? 0.92 : 0.26, 0.4, 'hull'); }
      k.mat('pane'); k.mb.color[3] = 0.14; for (let i = 0; i < n; i++) for (let j = 0; j < V.length - 1; j++) flat(k, ga + (gb - ga) * i / n, ga + (gb - ga) * (i + 1) / n, V[j], V[j + 1]); k.mb.color[3] = 1;
      if (broken) wall(k, H, 59, 37, () => shards(k, -7, 0, 7, 2, 12));
    }
    const g = 1.0 / 66; for (const a of [-2 * H, 2 * H - g]) hoop(k, R, a, a + g, 0.85, 'hull', 1.04);
    wall(k, 2 * H - g / 2, 66.85, 28, () => k.lamp(0, 0, 'nav', { color: 'white', program: 'chase', phase: 0, r: 0.34, power: 0.5, radius: 12 }));
  }

  // a piece of the hub: 45 degrees. Below docks (a) or lamps and coolers (b); above the garden under its vault
  const VAULT = [[45.6, 36.4], [43.6, 41.6], [37.6, 46.4], [28.0, 49.4], [14.6, 50.4]];
  function hubPiece(k, kind, broken) {
    const A = 22.5 * D, N = 3, step = 2 * A / N;
    if (broken) for (const s of [-1, 1]) {                           // where it was joined to the next ones
      const a = s * (A - 0.012), n = [s * Math.cos(a), 0, -s * Math.sin(a)], q = (r, y) => P(r, a, y), W = [[14, 14.2], [38, 16.8], [49, 21.2], [49, 35.2], [14, 35.0]].map((p) => q(p[0], p[1])); k.mat('dark', 0.55); for (let i = 1; i < 4; i++) s > 0 ? k.mb.addTriangle(W[0], W[i + 1], W[i]) : k.mb.addTriangle(W[0], W[i], W[i + 1]);
      k.on(P(31.5, a, 26), [n, [0, 1, 0]], () => { const f = s > 0 ? -1 : 1, x0 = f > 0 ? -16.5 : -15.5, x1 = f > 0 ? 15.5 : 16.5; ruin(k, x0, -7.4, 0.1, x1, 8.4, 2.4, { step: 4.4 }); });
    }
    for (let i = 0; i < N; i++) {
      const a0 = -A + i * step, a1 = a0 + step, am = (a0 + a1) / 2;
      band(k, a0, a1, [38, 16.4], [49.4, 21], { size: 4.6, mat: i === 1 ? 'hull2' : 'hull' }); band(k, a0, a1, [16, 13.8], [38, 16.4], { size: 5, mix: { bay: 0.06, vent: 0.05 } }); band(k, a0, a1, [49.4, 21], [49.4, 35.4], { size: 4.2, mat: 'hull2', mix: { bay: 0.10, vent: 0.08 } });
      band(k, a0, a1, [49.4, 35.4], [48.6, 36.2], { size: 0, mat: 'band', plain: true }); band(k, a0, a1, [48.6, 36.2], [45.8, 36.2], { size: 2.8, mat: 'deck', plain: true }); wall(k, am, 49.4 * Math.cos(step / 2), 33.6, () => k.strip(0, 0, 11.2, 0.4, 'light', { program: 'life', power: 0.8, radius: 14 }));
    }
    k.with({ age: 0.1 }, () => { const e = []; for (let i = 0; i <= N; i++) e.push(P(48.4, -A + i * step, 36.2)); k.rail(e.reverse()); });
    // ---- below
    const under = (r, a, fn) => k.on(P(r, a, 16.4 - (38 - r) * 0.118), [[Math.sin(a) * 0.117, -0.993, Math.cos(a) * 0.117], [Math.sin(a), 0, Math.cos(a)]], fn);
    if (kind === 'a') under(27, 0, () => {
      k.lathe([[5.6, 0], [5.6, 1.4], [4.9, 2.0], [4.1, 2.0], [4.0, 0.2]], { seg: 40 }, 'hull'); k.lathe([[4.98, 1.9], [4.98, 2.12], [4.7, 2.12]], { seg: 40 }, 'line'); k.with({ open: 0.5 }, () => k.lathe([[4.0, 0.2], [2.6, 0.2], [2.6, 0.9], [2.3, 0.9], [2.3, 0.1], [0, 0.1]], { seg: 32 }, 'machine')); k.window(0, 0, 1.7, 1.7, { rooms: 1 });
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; k.lamp(Math.cos(a) * 4.5, Math.sin(a) * 4.5, 'nav', { out: 2.0, r: 0.2, color: i % 3 ? 'light' : 'green', program: 'chase', phase: i / 12, power: i % 3 ? 0 : 0.8, radius: 14 }); }
      for (const s of [-1, 1]) k.window(s * 7.6, 0.4, 2.6, 2.0, { rooms: 2 }).lamp(s * 7.6, 2.4, 'flood', { color: 'light', tilt: 1.1 }); k.greebles(-3, -10.0, 6, 3.6, { n: 0.9, h: 0.9 });
    });
    else { under(29, 0, () => { for (let i = 0; i < 7; i++) k.slab(-4.6 + i * 1.5, -5.6, 0, -4.35 + i * 1.5, 5.6, 2.4, 0.06, 'hull2'); k.strip(6.9, 0, 0.5, 10, 'warm', { power: 1.0, radius: 24 }); k.strip(-6.9, 0, 0.5, 10, 'warm', { power: 1.0, radius: 24 }); }); under(43.4, 0.0, () => k.hatch(0, 0, 2.4, 2.4)); under(20.2, 0, () => { k.vent(-3, 0, 3.6, 2.4).vent(3, 0, 3.6, 2.4); }); }
    // ---- the garden
    k.with({ lit: 0.17, open: 0.85 }, () => {
      const R = k.rng(7, kind === 'a' ? 1 : 2), G = (r, a) => 35.1 + 0.55 * Math.sin(r * 0.33 + (kind === 'a' ? 0 : 2)) * Math.cos(a * 4) * Math.sin((r - 14) / 32 * Math.PI), n = k.lod > 1 ? 2 : 6, m = k.lod > 1 ? 2 : 7;
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a0 = -A + 2 * A * i / n, a1 = -A + 2 * A * (i + 1) / n, r0 = 45.8 - 31.6 * j / m, r1 = 45.8 - 31.6 * (j + 1) / m, g = 0.9 + 0.25 * R(); own(k, [0.125 * g, 0.235 * g, 0.05], 0.95, 7, 0.12); k._q(P(r0, a0, G(r0, a0)), P(r0, a1, G(r0, a1)), P(r1, a1, G(r1, a1)), P(r1, a0, G(r1, a0))); }
      for (let i = 0; i < N; i++) { const a0 = -A + i * step; k.mat([0.58, 0.55, 0.48]); flat(k, a0, a0 + step, [32.2, 35.85], [29.6, 35.85]); flat(k, a0, a0 + step, [16.4, 35.7], [13.8, 35.7]); }
      if (kind === 'a') {                                            // a pond, a lane to the rim, a clump of trees
        own(k, [0.02, 0.055, 0.07], 0.05, 0, 0, 1); const c = P(38.6, 0.10, 35.78), Q = []; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, r = 3.4 + 0.9 * Math.sin(a * 2 + 1) + 0.5 * Math.sin(a * 3); Q.push([c[0] + Math.sin(a) * r * 1.4, c[1], c[2] + Math.cos(a) * r]); } for (let i = 0; i < 12; i++) k.mb.addTriangle(c, Q[i], Q[(i + 1) % 12]);
        k.at(0, 0, 0, -0.24, () => { k.mat([0.58, 0.55, 0.48]); k.quad([-1.1, 35.86, 45.8], [1.1, 35.86, 45.8], [1.1, 35.86, 14.6], [-1.1, 35.86, 14.6]); });
      } else {                                                       // white houses in three steps, their roofs are gardens
        k.at(...P(38.4, -0.08, 35.4), -0.08 + Math.PI, () => { for (const [x0, x1, h, z0, z1] of [[-7.5, -1.5, 3.4, -2.6, 3.0], [-2.0, 4.0, 6.4, -3.0, 2.0], [3.6, 8.0, 3.4, -2.2, 3.0]]) { k.slab(x0, 0, z0, x1, h, z1, 0.12, 'hull', 1.05); k.on([(x0 + x1) / 2, 0, z1], '+z', () => { for (let y = 1.7; y < h; y += 3) k.window(0, y, (x1 - x0) * 0.74, 1.7, { rooms: 3, light: 'warm' }); }); k.on([(x0 + x1) / 2, 0, z0], '-z', () => { for (let y = 1.7; y < h; y += 3) k.window(0, y, (x1 - x0) * 0.74, 1.7, { rooms: 3, light: 'warm' }); }); own(k, [0.14, 0.24, 0.06], 0.9, 7, 0.1); k.box(x0 + 0.3, h, z0 + 0.3, x1 - 0.3, h + 0.12, z1 - 0.3); } });
      }
      const T = kind === 'a' ? 17 : 13; for (let i = 0; i < T; i++) { const a = -A * 0.94 + 1.88 * A * R(), r = [18.4, 21.5, 25, 27.4, 34, 36.5, 41.5, 43.6][Math.floor(R() * 8)] + R(), p = P(r, a, G(r, a) - 0.1), h = (3.0 + 4.4 * R()) * (r > 41 ? 0.55 : r > 35 ? 0.8 : 1); if (kind === 'a' ? Math.hypot(p[0] - P(38.6, 0.1, 0)[0], p[2] - P(38.6, 0.1, 0)[2]) < 5.4 || Math.abs(a + 0.24) * r < 1.9 : r > 33 && r < 42.5) continue; tree(k, p[0], p[1], p[2], h, 0.75 + 0.5 * R(), 0.12); }
      for (let i = 0; i < 4; i++) { const a = -A + (i + 0.5) / 4 * 2 * A; k.at(...P(32.7, a, 35.8), a, () => { k.tube([0, 0, 0], [0, 2.6, 0], 0.06, 0.05, 6, 'dark'); k.on([0, 2.6, 0], '+y', () => k.lamp(0, 0, 'nav', { color: 'warm', r: 0.26, power: 1.0, radius: 18 })); }); const p = P(30.4 + R(), a + 0.09, 35.86); k.person(p[0], p[1], p[2]); if (i & 1) k.person(p[0] + 0.8, p[1], p[2] + 0.5); }
    });
    // ---- the vault: ribs, a ring of sun lamps at its top, panes
    for (let i = 0; i < N * 2; i++) { const a = -A + (i + 0.5) * step / 2, big = !(i & 1); if (!k.see(big ? 1 : 0.4)) continue; for (let j = 0; j < 4; j++) k.beam(P(VAULT[j][0], a, VAULT[j][1]), P(VAULT[j + 1][0], a, VAULT[j + 1][1]), k.lod === 2 ? 0.92 : big ? 0.5 : 0.26, big ? 0.8 : 0.4, 'hull'); }
    for (let j = 1; j < 4; j++) for (let i = 0; i < N; i++) k.beam(P(VAULT[j][0], -A + i * step, VAULT[j][1]), P(VAULT[j][0], -A + (i + 1) * step, VAULT[j][1]), 0.34, 0.5, 'hull');
    for (let i = 0; i < N; i++) { const a0 = -A + i * step, a1 = a0 + step; band(k, a0, a1, [17.4, 50.3], [13.4, 51.4], { size: 3, plain: true }); k.mat('warm'); flat(k, a1, a0, [17.2, 49.9], [15.0, 50.0]); k._note(P(17, a0 + step / 2, 48.2), 'warm', i === 1 ? 1.0 : 0.35, 24, 0); }
    k.mat('pane'); k.mb.color[3] = 0.12; for (let i = 0; i < N * 2; i++) for (let j = 0; j < 4; j++) flat(k, -A + i * step / 2, -A + (i + 1) * step / 2, VAULT[j], VAULT[j + 1]); k.mb.color[3] = 1;
  }
  function neck(k) {
    turned(k, [[16.2, 13.9], [10.5, 13.9]], { seg: k.lod > 2 ? 10 : 24 }, 'hull2');
    for (const [y, r, h] of [[-12, 10.6, 2.4], [-3.2, 7.6, 1.2], [4.2, 7.6, 1.2], [11.4, 10.6, 2.6]]) { turned(k, [[5.6, y], [r - 0.3, y], [r, y + 0.3], [r, y + h - 0.3], [r - 0.3, y + h], [5.6, y + h]], { seg: k.lod > 2 ? 10 : 28 }, 'hull'); turned(k, [[r + 0.02, y + h * 0.36], [r + 0.14, y + h * 0.42], [r + 0.14, y + h * 0.58], [r + 0.02, y + h * 0.64]], { seg: k.lod > 2 ? 10 : 28 }, r > 9 ? 'band' : 'line'); turned(k, [[5.6, y + h], [5.2, y + h * 0.5], [5.6, y]], { seg: k.lod > 2 ? 10 : 28 }, 'steel'); }
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU; k.beam(P(9.4, a, -10), P(6.9, a, -2.4), 0.9, 1.5, 'hull'); k.beam(P(6.9, a, -2.6), P(6.9, a, 5.2), 0.9, 1.3, 'hull'); k.beam(P(6.9, a, 5), P(9.6, a, 12), 0.9, 1.5, 'hull'); if (k.see(0.4)) k.pipe([P(8.2, a + 0.22, -9.6), P(6.4, a + 0.22, -2.6), P(6.4, a + 0.22, 5.0), P(8.4, a + 0.22, 12)], 0.22, { mat: i & 1 ? 'steel' : 'line' }); }
    // two lifts on their rails between the harbour and the hub
    for (const s of [0, 1]) wall(k, s * Math.PI + 0.02, 9.6, -9.6, () => { for (const x of [-1.05, 1.05]) k.box(x - 0.12, 0, -0.5, x + 0.12, 21.2, -0.2, 'steel'); k.move({ kind: 'slide', at: [0, 0, 0], axis: [0, 1, 0], amp: 17.4, speed: 0.045, wait: 0.10, phase: s * 0.5, own: 0 }, () => { k.slab(-1.35, 0, -0.35, 1.35, 3.4, 2.1, 0.25, 'hull'); k.on([0, 1.9, 2.1], '+z', () => k.window(0, 0, 1.9, 1.9, { rooms: 1 })); k.on([1.35, 1.9, 0.9], '+x', () => k.window(0, 0, 1.6, 1.9, { rooms: 1 })); k.on([-1.35, 1.9, 0.9], '-x', () => k.window(0, 0, 1.6, 1.9, { rooms: 1 })); k.slab(-1.45, 3.4, -0.4, 1.45, 3.62, 2.2, 0.06, 'line'); }); });
  }
  // a small ship of the station's own: x +-3.2, 9 long, nose to -z, y 0 = its feet
  function ferry(k, o) {
    o = o || {}; const m = o.mat || 'hull'; const A = [[-1.5, 0.7], [1.5, 0.7], [2.0, 1.5], [1.4, 2.7], [-1.4, 2.7], [-2.0, 1.5]], ring = (z, s, dy) => A.map(([x, y]) => [x * s, 0.7 + (y - 0.7) * s + (dy || 0), z]);
    const S = [ring(4.4, 0.8, 0.2), ring(3.0, 1.05), ring(-1.6, 1.05), ring(-3.4, 0.8, 0.15), ring(-4.8, 0.30, 0.5)]; for (let i = 0; i < 4; i++) k.wedge(S[i + 1], S[i], i === 2 ? 'band' : m, 1);
    k.on([0, 1.72, -4.0], [[0, 0.62, -0.78], [0, 0.78, 0.62]], () => k.window(0, 0.2, 1.5, 0.8, { rooms: 1 })); for (const s of [-1, 1]) { k.slab(s > 0 ? 2.0 : -3.3, 1.0, 0.6, s > 0 ? 3.3 : -2.0, 2.0, 4.0, 0.2, 'hull2'); k.on([s * 2.65, 1.5, 4.0], '+z', () => { k.lathe([[0.3, 0], [0.46, 0.34], [0.52, 0.8], [0.42, 0.8], [0.22, 0.1], [0, 0.1]], { seg: 14 }, 'dark'); }); k.on([s * 2.02, 1.6, -0.4], s > 0 ? '+x' : '-x', () => k.windows(-1.4, 0, 3, { w: 0.6, h: 0.5, gap: 0.3 })); if (!o.fly) for (const z of [-2.2, 2.2]) k.tube([s * 1.3, 0, z], [s * 1.1, 0.8, z], 0.12, 0.12, 6, 'steel'); }
    k.on([0, 2.7, 1], '+y', () => k.lamp(0, 0, 'nav', { program: 'flash', r: 0.16, color: 'red' }));
  }
  // a ring of light round a turned thing: the colour tells how the station is
  const halo = (k, r, y, w, seg, c) => { k.mb.lamp = SF.lamp('life', 0); turned(k, [[r, y - w / 2], [r + 0.05, y - w * 0.3], [r + 0.05, y + w * 0.3], [r, y + w / 2]], { seg: seg || 24 }, c || 'light'); k.mb.lamp = 0; };
  // the keep: a hall for ships between four round towers. The towers are parts of their own (tower, or vat in a laboratory): their middles stand at x z +-17.6
  function keep(k, broken) {
    const h = 21.4, c = 9.6, y0 = -57, y1 = -16.4, a = 9.4, f = -48.2, t = -32.6, dz = -7, SIDE = [1, 3, 5, 7], wide = { size: 4.2, mat: 'hull2', mix: { vent: 0.05, bay: 0.05, hatch: 0.04 } };
    oct(k, [h, c, y0], [h, c, y1], (i) => (i === 0 ? Object.assign({}, wide, { holes: [[h - c - a, f - y0, h - c + a, t - y0]] }) : wide), SIDE); oct(k, [h, c, y1], [16.4, 6.4, -12.4], { size: 3.6, mat: 'band' }); oct(k, [14, 5, -62.8], [h, c, y0], { size: 4.2, mat: 'dark' });
    if (broken) for (const i of SIDE) octWall(k, h, c, i, y0, () => { const w = octW(h, c, i) / 2 - 0.4; k.mat('dark', 0.6); k.quad([-w, 0, 0], [w, 0, 0], [w, 40.6, 0], [-w, 40.6, 0]); for (const y of [2, 21.5]) ruin(k, -w + 0.6, y, 0.1, w - 0.6, y + 17.5, 2.2, { step: 4.2 }); shards(k, -w, 0.5, w, 40, 16, 'hull2'); });      // (where a tower stood)
    octCap(k, 16.4, 6.4, -12.4, true, { size: 4, mat: 'deck', plain: true }); octCap(k, 14, 5, -62.8, false, { size: 3.6, mat: 'hull2' });
    for (const i of [0, 2, 4, 6]) octWall(k, h, c, i, 0, () => { k.slab(-11.8, y1 - 1.5, -0.3, 11.8, y1 + 0.3, 1.0, 0.2, 'hull'); k.strip(0, y1 - 2.2, 22, 0.34, 'light', { program: 'life', power: 0.7, radius: 14 }); k.slab(-11.8, y0 - 0.4, -0.3, 11.8, y0 + 1.0, 0.8, 0.2, 'hull'); });
    // ---- +z: the harbour. An open hall one looks into, a platform before it, the harbour master's bridge above
    k.with({ open: 0.4, lit: 0.20, age: 0.3 }, () => {
      k.skin([-a, f, h], [a, f, h], [a, f, dz], [-a, f, dz], { size: 5, mat: 'deck', plain: true }); k.skin([-a, t, dz], [a, t, dz], [a, t, h], [-a, t, h], { size: 5, mat: 'hull2' }); k.skin([-a, f, h], [-a, f, dz], [-a, t, dz], [-a, t, h], { size: 4, mat: 'hull' }); k.skin([a, f, dz], [a, f, h], [a, t, h], [a, t, dz], { size: 4, mat: 'hull' });
      k.skin([-a, f, dz], [a, f, dz], [a, t, dz], [-a, t, dz], { size: 4, mat: 'hull2' }); k.on([0, f, dz], '+z', () => { k.gate(-4.6, 0, 8.4, 8.2, { open: 0.7 }); k.number(5.6, 6.4, 5.0, '03', { paint: 'line' }); k.window(3.6, 11.8, 10, 2.4, { rooms: 5 }).door(2.6, 0).door(8.4, 0); });
      for (const s of [-1, 1]) k.on([s * a, f, 7], s > 0 ? '-x' : '+x', () => { k.windows(-9, 10.4, 6, { w: 2.0, h: 1.7, gap: 1.2 }); k.door(-10.5, 0).ladder(10.8, 0, 9); k.stripes(0, 0.1, 26, 0.4); for (const x of [-7, 0, 7]) k.crate(x, 0, 1.4, 1.5).crate(x + 1.7, 0, 1.3, 1.1); k.pipe([[-13, 6.2, 0.5], [13, 6.2, 0.5]], 0.3); });
      k.on([0, t, 7], '-y', () => { for (const x of [-7.6, -2.6, 2.6, 7.6]) k.strip(x, 0, 0.7, 24, 'light', { power: 1.1, radius: 26 }); }); k.crane(0, t - 1.6, 8, 2 * a - 1.4, 4.6, 24, { at: 0.7 });
      k.on([0, f + 0.05, 8], '+y', () => { k.sign(-4.6, -6, 8, 8, 'ring', { paint: 'line', plate: null, out: 0.02 }); k.sign(5.4, 3, 6, 6, 'ring', { paint: 'line', plate: null, out: 0.02 }); });
      if (k.lod < 3) k.at(5.6, f, 4.0, -0.3, () => ferry(k, { mat: 'line' }));      // (the other berth is for the ferries that fly: sf_station_life.js)
       if (k.lod < 2) k.tug(1.0, f, 15.6, { yaw: 0.8, driver: true }).tug(-7.0, f, 2, { yaw: 2.4 }); for (const [x, z] of [[2.4, 17.4], [3.2, 16.6], [-1.2, 10], [7.8, 12], [-8.2, 18], [0.4, 3]]) k.person(x, f, z); if (k.lod < 2) k.barrel(8.0, f, 16.8).barrel(8.5, f, 16.2).barrel(7.9, f, 15.7);
    });
    k.on([0, f, h], '+z', () => {
      const u = t - f; k.slab(-a - 1, u, -0.4, a + 1, u + 1.7, 1.9, 0.3, 'line'); k.mb.push().translate(0, u + 0.5, 1.9); k.stripes(0, 0, 2 * a, 0.7, { out: 0.04 }); k.mb.pop();      // the lintel
      for (const s of [-1, 1]) { k.slab(s > 0 ? a : -a - 1.3, -1.4, -0.4, s > 0 ? a + 1.3 : -a, u, 1.7, 0.25, 'hull'); k.mb.push().translate(s * (a + 0.6), 0, 1.7); for (let i = 0; i < 7; i++) k.lamp(0, 1.4 + i * 2.1, 'nav', { r: 0.26, color: 'green', program: 'chase', phase: 1 - i / 7, power: i % 3 ? 0 : 0.7, radius: 12 }); k.mb.pop(); }
      k.slab(-a - 0.4, -1.5, 0, a + 0.4, -0.12, 9.4, 0.25, 'hull'); k.slab(-a - 1.0, -0.7, 0.4, a + 1.0, -0.3, 9.0, 0.1, 'line'); k.on([0, -0.12, 4.7], '+y', () => { k.mat('deck'); k.quad([-a, -4.4, 0.05], [a, -4.4, 0.05], [a, 4.4, 0.05], [-a, 4.4, 0.05]); k.sign(0, 0, 6.6, 6.6, 'arrow', { paint: 'line', plate: null, out: 0.08, turn: Math.PI }); k.stripes(0, -4.5, 2 * a, 0.5, { out: 0.09 }); });
      for (const s of [-1, 1]) { k.rail([[s * (a + 0.2), -0.12, 0.6], [s * (a + 0.2), -0.12, 9.2]]); k.beam([s * 7.4, -8.4, 0.2], [s * 7.4, -1.3, 7.6], 0.8, 1.2, 'hull'); } k.on([0, -0.8, 9.4], '+z', () => k.strip(0, 0, 2 * a - 2, 0.4, 'light', { program: 'life', power: 0.9, radius: 18 }));
      // the bridge of the harbour: a bay of glass that hangs over the mouth
      const Q = [[-9.6, 0], [-6.6, 4.6], [6.6, 4.6], [9.6, 0]], y = u + 2.6; for (let i = 0; i < 3; i++) { const p = Q[i], q = Q[i + 1]; k.skin([p[0], y - 0.9, p[1]], [q[0], y - 0.9, q[1]], [q[0], y + 0.5, q[1]], [p[0], y + 0.5, p[1]], { size: 0, mat: 'hull', plain: true }); k.skin([p[0], y + 3.2, p[1]], [q[0], y + 3.2, q[1]], [q[0] * 0.92, y + 5.0, q[1] * 0.62], [p[0] * 0.92, y + 5.0, p[1] * 0.62], { size: 3.4, mat: 'hull', plain: true });
        const m = [(p[0] + q[0]) / 2, y + 1.85, (p[1] + q[1]) / 2], n = [q[1] - p[1], 0, -(q[0] - p[0])].map((v) => -v), w = Math.hypot(n[0], n[2]); k.on(m, [n, [0, 1, 0]], () => k.window(0, 0, w - 0.3, 2.6, { rooms: Math.max(1, Math.round(w / 2.6)) })); }
      k.mat('hull2'); k.quad([Q[0][0], y - 0.9, 0], [Q[3][0], y - 0.9, 0], [Q[2][0], y - 0.9, 4.6], [Q[1][0], y - 0.9, 4.6]); k.quad([Q[1][0] * 0.92, y + 5.0, 2.85], [Q[2][0] * 0.92, y + 5.0, 2.85], [Q[3][0] * 0.92, y + 5.0, 0], [Q[0][0] * 0.92, y + 5.0, 0]); k.number(0, y + 8.2, 4.6, '03', { paint: 'hull' }); for (const s of [-1, 1]) k.lamp(s * 8, y + 7.0, 'flood', { tilt: 1.0, power: 1.6, radius: 26, color: 'warm' });
      // under the platform: offices, tanks
      k.windows(-9.4, -5.2, 8, { w: 1.7, h: 1.6, gap: 0.8 }); if (k.lod < 3) for (const x of [-3.4, 0, 3.4]) k.on([x, -1.6, 4.6], '-y', () => k.lathe([[0, 0], [1.3, 0.1], [1.5, 0.8], [1.5, 3.2], [0.8, 4.2], [0, 4.3]], { seg: 16, smooth: true }, 'steel'));
    });
    // ---- -z: where they live: a bay of glass over five storeys, a garden before every one
    k.at(0, 0, -15.4, Math.PI, () => {
      const n = 6, A = 78 * D, st = 2 * A / n, r = 9.6; for (let j = 0; j < 5; j++) {
        const y = -55.4 + j * 7.4; k.with({ lit: 0.12 }, () => { for (let i = 0; i < n; i++) { const a0 = -A + i * st, a1 = a0 + st, am = (a0 + a1) / 2; wall(k, am, (r - 1.7) * Math.cos(st / 2), y, () => k.window(0, 3.1, 2 * (r - 1.7) * Math.sin(st / 2) - 0.25, 4.6, { rooms: 2, storeys: 2 }));
          band(k, a0, a1, [r - 1.9, y - 0.9], [r + 0.5, y - 0.3], { size: 0, plain: true, mat: 'hull2' }); band(k, a0, a1, [r + 0.5, y - 0.3], [r + 0.7, y + 1.1], { size: 0, plain: true, mat: 'hull' }); flat(k, a0, a1, [r + 0.7, y + 1.1], [r - 0.2, y + 1.1], 'hull'); own(k, [0.10, 0.20, 0.05], 0.95, 7, 0.08); flat(k, a0, a1, [r - 0.2, y + 0.8], [r - 1.8, y + 0.8]);
          if (k.see(0.8)) { const p = P(r - 0.9, am + (j & 1 ? 0.08 : -0.08), y + 0.8); tree(k, p[0], p[1], p[2], 2.0 + 0.5 * ((i * 7 + j * 5) % 3), 1.0, 0.09); } } });
        if (k.see(0.3)) for (const s of [-1, 1]) k.mat('warm'); wall(k, 0, r + 0.72, y + 0.5, () => k.strip(0, 0, 3.4, 0.3, 'warm', { power: 0.9, radius: 18 }));
      }
      for (let i = 0; i < n; i++) { const a0 = -A + i * st, a1 = a0 + st; band(k, a0, a1, [r - 1.9, -18.4], [r + 0.8, -17.6], { size: 0, plain: true, mat: 'hull' }); band(k, a0, a1, [r + 0.8, -17.6], [r - 2.6, -14.2], { size: 3, plain: true, mat: 'band' }); flat(k, a0, a1, [r - 2.6, -14.2], [0.01, -13.2], 'band'); band(k, a0, a1, [2.0, -61.6], [r - 1.9, -56.3], { size: 3, plain: true, mat: 'hull2' }); }
    });
    // ---- +-x: containers in their racks with a crane that runs along them, the tubes of the defence below
    for (const i of [2, 6]) octWall(k, h, c, i, y0, () => {
      const R = k.rng(i, 5), col = ['band', 'line', 'hull', 'steel', [0.50, 0.10, 0.075], [0.66, 0.50, 0.12]]; for (let r = 0; r < 4; r++) for (let n = 0; n < 4; n++) { const x = -11.2 + n * 5.7, y = 17.6 + r * 5.0; if (y > 36) break; k.box(x - 0.2, y - 0.3, 0, x + 5.4, y - 0.05, 2.6, 'iron'); if (R() < 0.12) continue; const m = col[Math.floor(R() * 6)]; k.slab(x + 0.15, y, 0.1, x + 5.1, y + 2.1, 2.5, 0.08, m, 0.9); if (R() < 0.8) k.slab(x + 0.15, y + 2.2, 0.1, x + 5.1, y + 4.3, 2.4, 0.08, col[Math.floor(R() * 6)], 0.9); }
      k.move({ kind: 'slide', at: [0, 0, 0], axis: [1, 0, 0], amp: 15, speed: 0.03, wait: 0.12, phase: i / 8 }, () => { k.slab(-8.6, 16.6, 2.9, -7.4, 38.2, 3.7, 0.1, 'line'); k.slab(-9.3, 26.0, 2.8, -6.7, 28.6, 4.6, 0.2, 'hull'); if (k.see(0.5)) k.mb.push().translate(-8, 27.3, 4.6), k.lamp(0, 0, 'nav', { program: 'blink', color: 'amber', r: 0.24 }), k.mb.pop(); }); for (const y of [16.4, 38.0]) k.box(-11.4, y - 0.2, 2.9, 11.4, y + 0.2, 3.3, 'steel');
      k.slab(-6.4, 5.4, 0, 6.4, 13.6, 1.6, 0.3, 'hull'); for (const x of [-4.2, -1.4, 1.4, 4.2]) for (const y of [7.6, 11.2]) { if (k.lod > 1) { k.box(x - 1, y - 1, 1.5, x + 1, y + 1, 1.66, 'dark', '+z'); continue; } k.mb.push().translate(x, y, 1.6); k.lathe([[1.15, 0], [1.15, 0.5], [0.95, 0.6], [0.95, -0.9]], { seg: 20 }, 'dark'); k.lathe([[0.95, -0.7], [0.5, -0.3], [0, 0.1]], { seg: 16 }, 'line'); k.mb.pop(); } k.stripes(0, 4.4, 12.8, 0.6); if (k.lod < 3) k.lamp(-7.8, 9.4, 'nav', { program: 'blink', r: 0.25 }).lamp(7.8, 9.4, 'nav', { program: 'blink', r: 0.25 });
    });
    // ---- the roof: four landing places round the shaft
    k.at(0, -12.4, 0, 0, () => { for (let i = 0; i < 4; i++) { const a2 = i / 4 * TAU, p = P(13.2, a2, 0); k.at(p[0], 0, p[2], a2, () => { k.on([0, 0.02, 0], '+y', () => { k.lathe(k.lod > 1 ? [[4.0, 0.3], [0, 0.3]] : [[4.0, -0.3], [4.0, 0.24], [3.8, 0.32], [0, 0.32]], { seg: k.lod > 1 ? 10 : 32 }, 'hull2'); k.sign(0, 0, 5.6, 5.6, 'ring', { paint: 'line', plate: null, out: 0.36 }); if (k.lod < 3) for (let q = 0; q < 8; q++) { const w = q / 8 * TAU; k.lamp(Math.cos(w) * 3.7, Math.sin(w) * 3.7, 'nav', { out: 0.3, r: 0.15, color: 'green', power: q % 4 ? 0 : 0.5 }); } }); if (i !== 2 && k.lod < 3) k.at(0, 0.34, 0.6, i * 1.3, () => ferry(k, { mat: i ? 'hull' : 'line' })); }); } });
    // ---- below: a lounge with windows all round, the long aerial
    turned(k, [[11.4, -62.8], [12.6, -64.0], [12.6, -64.6]].reverse(), { seg: 24 }, 'hull'); for (let i = 0; i < 12; i++) { const a2 = (i + 0.5) / 12 * TAU, w = 2 * 12.4 * Math.sin(Math.PI / 12); wall(k, a2, 12.4 * Math.cos(Math.PI / 12), -66.4, () => { k.quad([-w / 2, -2.0, -1.6], [w / 2, -2.0, -1.6], [w / 2, 2.0, 0], [-w / 2, 2.0, 0], 'hull2'); k.on([0, 0, -0.75], [[0, -0.37, 0.93], [0, 0.93, 0.37]], () => k.window(0, 0, w * 0.86, 3.0, { rooms: 2 })); }); }
    turned(k, [[0, -70.8], [3.0, -70.4], [7.8, -69.2], [10.8, -68.2]], { seg: 24, smooth: true }, 'hull'); k.tube([0, -70.6, 0], [0, -73.4, 0], 0.7, 0.2, 8, 'steel'); k.on([0, -73.4, 0], '-y', () => k.lamp(0, 0, 'nav', { program: 'beacon', r: 0.5, power: 1.2, radius: 24 }));
  }
  // what every tower has: the foot with its lamp, the cap with its lantern; y is the station's, the axis x = z = 0, +z looks away from the keep
  function crown(k, r, top) {
    const g = k.lod > 2 ? 8 : k.lod > 1 ? 12 : 24; turned(k, [[r + 0.5, -17.6], [r + 0.5, -16.0], [r - 0.3, -13.6], [r - 2.2, -11.5], [r - 4.6, -10.4], [1.4, -10.1]], { seg: g, smooth: true }, top || 'band'); for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU; if (k.see(0.5)) k.beam(P(r + 0.4, a, -15.8), P(r - 2.0, a, -11.2), 0.5, 0.5, 'hull'); }
    k.mb.lamp = SF.lamp('life', 0); turned(k, [[1.3, -10.2], [1.5, -9.6], [1.5, -8.0], [1.1, -7.5]], { seg: Math.min(14, g) }, 'light'); k.mb.lamp = 0; k._note([0, -8.8, 0], 'light', 0.9, 24, SF.lamp('life', 0)); turned(k, [[1.9, -7.7], [1.7, -7.2], [0, -6.6]], { seg: Math.min(14, g) }, 'hull'); k.tube([0, -6.8, 0], [0, -3.4, 0], 0.16, 0.06, 6, 'steel');
    turned(k, [[0, -71.2], [1.0, -70.8], [2.6, -68.8], [r - 2.0, -65.4], [r - 0.5, -62.6], [r, -60.6]], { seg: g, smooth: true }, 'hull2'); k.on([0, -71.0, 0], '-y', () => k.lamp(0, 0, 'nav', { program: 'life', color: 'light', r: 0.5, power: 0.7, radius: 18 }));
  }
  // a round tower where people live: a balcony and a ring of light between the storeys
  function tower(k, broken) {
    const r = 7.0, n = k.lod > 2 ? 8 : 12, g = k.lod > 2 ? 8 : k.lod > 1 ? 12 : 24, st = TAU / n, B = [-60.6, -49.9, -39.2, -28.5, -17.6]; crown(k, r);
    for (let b = 0; b < 4; b++) { const y0 = B[b], y1 = B[b + 1], hole = broken && (b === 1 || b === 2);
      for (let i = 0; i < n; i++) { const am = i * st, a0 = am - st / 2, a1 = am + st / 2; if (Math.cos(am) < -0.8) continue; const torn = hole && Math.cos(am - 0.5) > 0.45; if (torn) continue; band(k, a0, a1, [r, y0], [r, y1], { size: 3.7, mat: b & 1 ? 'hull' : 'hull', mix: { vent: 0.03, bay: 0.0, hatch: 0.04, inset: 0.05 }, shade: broken && b < 3 ? 0.7 : 1 });
        if (Math.cos(am) > -0.3) wall(k, am, r * Math.cos(st / 2), y0, () => { if (k.lod > 2) { k.box(-1.9, 2.4, 0.05, 1.9, 8.6, 0.1, 'window', '+z'); return; } for (const y of [3.4, 7.6]) k.window(0, y, 2.5, 2.1, { rooms: 1 }); }); }
      if (hole && b === 1) wall(k, 0.5, r * 0.62, B[1], () => { ruin(k, -5.0, 0, -5, 5.0, 21.4, 2.4, { step: 3.3 }); shards(k, -5.2, 0, 5.2, 21.4, 18); }); }
    for (const [y, big] of [[-49.9, 1], [-39.2, 0], [-28.5, 1]]) { if (broken && !big) continue; turned(k, [[r, y - 0.9], [r + 1.1, y - 0.5], [r + 1.1, y + 0.5], [r, y + 0.7]], { seg: g }, big ? 'hull2' : 'line'); if (big && !broken) halo(k, r + 1.1, y, 0.42, g); if (big && k.see(0.3)) k._note([0, y, r + 1.4], 'light', 0.7, 16, SF.lamp('life', 0)); }
    turned(k, [[r, -61.4], [r + 0.5, -61.0], [r + 0.5, -59.9], [r, -59.4]], { seg: g }, 'line');
  }
  function mast(k, broken) {
    if (broken) { octCap(k, 13.0, 5.4, 38.6, false, { size: 0, plain: true, mat: 'dark' }); k.on([0, 38.4, 0], '-y', () => { ruin(k, -9.5, -9.5, 0, 9.5, 9.5, 3.2, { step: 4 }); shards(k, -11, -11, 11, 11, 18, 'hull2'); }); }      // (its foot, torn off the hub)
    const sh = { size: 3.4, mix: { vent: 0.03, bay: 0.02 } }; oct(k, [14.2, 6, 36], [8.4, 3.4, 50], { size: 3.6, mat: 'hull2' }); oct(k, [8.4, 3.4, 50], [7.6, 3, 63], sh); oct(k, [7.6, 3, 63], [12.6, 5.4, 65.4], { size: 3, mat: 'hull2' }); oct(k, [12.6, 5.4, 65.4], [12.6, 5.4, 79.6], sh); oct(k, [12.6, 5.4, 79.6], [7.0, 2.8, 83], { size: 3, mat: 'band' }); oct(k, [7.0, 2.8, 83], [6.4, 2.6, 90], sh);
    oct(k, [6.4, 2.6, 90], [9.6, 4, 92.2], { size: 3, mat: 'hull2' }); oct(k, [9.6, 4, 92.2], [9.6, 4, 93.4], { size: 0, plain: true, mat: 'band' }); oct(k, [11.4, 4.8, 97.4], [11.4, 4.8, 98.6], { size: 0, plain: true }); octCap(k, 11.4, 4.8, 97.4, false, { size: 3, mat: 'hull2' }); octCap(k, 11.4, 4.8, 98.6, true, { size: 3, mat: 'deck' });
    const g = 0.62; for (let i = 0; i < 8; i++) {                    // the bridge: slanted windows all round
      const a = i * Math.PI / 4, w = octW(9.6, 4, i), w2 = octW(11.2, 4.7, i), d0 = i & 1 ? (9.6 - 2) * Math.SQRT2 : 9.6, d1 = i & 1 ? (11.2 - 2.35) * Math.SQRT2 : 11.2, up = [Math.sin(a) * g, 1, Math.cos(a) * g]; k.on(P((d0 + d1) / 2, a, 95.4), [[Math.sin(a), -(d1 - d0) / 4, Math.cos(a)], up], () => { k.quad([-w / 2, -2.06, -0.05], [w / 2, -2.06, -0.05], [w2 / 2, 2.06, -0.05], [-w2 / 2, 2.06, -0.05], 'dark'); k.window(0, 0, (w + w2) / 2 - 0.9, 3.3, { rooms: Math.max(2, Math.round(w / 2.2)), light: [1.0, 0.90, 0.72] }); });
      octWall(k, 11.4, 4.8, i, 98.0, () => k.strip(0, 0, octW(11.4, 4.8, i) - 1, 0.3, 'light', { program: 'life', power: 0.7, radius: 14 }));
    }
    for (let i = 0; i < 8; i++) octWall(k, 7.9, 3.2, i, 50, () => { const w = octW(7.9, 3.2, i); if (i & 1) { k.strip(0, 6, 0.36, 10.5, 'light', { power: 0.6, radius: 14 }); return; } for (let y = 2.2; y < 12; y += 3.0) k.windows(-w / 2 + 1.5, y, 4, { w: 1.4, h: 1.7, gap: 0.65, out: 0.4 }); });
    for (let i = 1; i < 8; i += 2) octWall(k, 12.6, 5.4, i, 65.4, () => { for (const y of [3.4, 7.2, 11.0]) k.window(0, y, 5.6, 2.3, { rooms: 3 }); k.slab(-3.6, 5.0, 0, 3.6, 5.3, 1.1, 0.05, 'hull'); k.rail([[-3.5, 5.3, 1.0], [3.5, 5.3, 1.0]]); }); for (let i = 0; i < 8; i += 2) octWall(k, 6.7, 2.7, i, 83, () => k.windows(-2.0, 3.4, 3, { w: 1.3, h: 1.8, gap: 0.6, out: 0.35 }));
    for (const s of [1, 3]) wall(k, s * Math.PI / 2 + Math.PI / 4, 9.4, 51, () => { for (const x of [-0.9, 0.9]) k.box(x - 0.1, 0, -1.6, x + 0.1, 13, -1.2, 'steel'); k.move({ kind: 'slide', at: [0, 0, 0], axis: [0, 1, 0], amp: 9.6, speed: 0.06, wait: 0.12, phase: s * 0.3, own: 0 }, () => { k.slab(-1.2, 0, -1.4, 1.2, 3.0, 0.7, 0.2, 'hull'); k.on([0, 1.6, 0.7], '+z', () => k.window(0, 0, 1.6, 1.7, { rooms: 1 })); }); });
    k.at(0, 98.7, 0, 0, () => { k.radar(5.8, 0, 5.0, 6.4).dish(-5.6, 0, 4.4, 2.3, { tilt: 0.9 }).dish(-4.6, 0, -5.6, 1.7).tank(6.4, 0, -4.6, 1.1, 2.4); k.slab(-2.4, 0, -2.4, 2.4, 2.6, 2.4, 0.3, 'hull'); k.truss([0, 2.6, 0], [0, 13, 0], 1.7, 'hull2'); k.mast(0, 13, 0, 9.5, { r: 0.24 }); for (const [y, w] of [[7, 5], [10.5, 3.6]]) { k.box(-w, y, -0.12, w, y + 0.24, 0.12, 'iron'); for (const s of [-1, 1]) k.on([s * w, y + 0.12, 0], s > 0 ? '+x' : '-x', () => k.lamp(0, 0, 'nav', { program: 'blink', r: 0.3, phase: s > 0 ? 0 : 0.5, power: 0.5 })); } k.person(8.6, 0, 0).person(-8.6, 0, 1).rail([[-6.4, 0, 11.0], [6.4, 0, 11.0]]).rail([[6.4, 0, -11.0], [-6.4, 0, -11.0]]); });
  }
  // one of the four laboratories on the mast: it lies along +z, from z 12 to 41, its middle at y 72.5
  function arm(k, broken) {
    k.on([0, 72.5, 12.2], '+z', () => {
      const S = { seg: k.lod > 2 ? 9 : k.lod > 1 ? 14 : 28 }, L = broken ? 15.4 : 24.4; k.lathe([[5.2, 0], [5.2, 1.4], [6.6, 1.8], [7.1, 2.6], [7.1, 8.4], [6.5, 9.0]], S, 'hull'); k.lathe([[6.5, 9.0], [6.5, 9.9]], S, 'machine'); k.lathe([[6.5, 9.9], [7.1, 10.5], [7.1, 15.4]], S, 'hull'); if (!broken) k.lathe([[7.1, 15.4], [7.1, 17.0], [6.5, 17.6]], S, 'hull').lathe([[6.5, 17.6], [6.5, 18.4]], S, 'machine').lathe([[6.5, 18.4], [7.1, 19.0], [7.1, 23.0], [5.9, 24.4]], S, 'hull');
      for (const z of broken ? [3.2] : [3.2, 19.5]) k.lathe([[7.1, z], [7.24, z + 0.1], [7.24, z + 1.0], [7.1, z + 1.1]], S, 'band'); k.lathe([[7.1, 11.0], [7.2, 11.1], [7.2, 11.4], [7.1, 11.5]], S, 'line');
      for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU, X = [Math.cos(a), Math.sin(a), 0]; k.on([X[0] * 7.0, X[1] * 7.0, 0], [X, [0, 0, 1]], () => { if (i % 4 === 1 || i % 4 === 2) { k.vent(0, 6.0, 2.2, 2.6); return; } k.window(0, 6.2, 3.0, 2.4, { rooms: 2 }).window(0, 13.4, 3.0, 2.4, { rooms: 2 }); if (!broken) k.window(0, 21.4, 3.0, 2.0, { rooms: 2 }); }); }
      if (broken) { k.lathe([[7.1, 15.4], [6.7, 15.4], [6.7, 11.5]], S, 'dark', 0.5); k.on([0, 0, 11.6], [[0, 0, 1], [0, 1, 0]], () => { ruin(k, -4.6, -4.6, 0, 4.6, 4.6, 4.6, { step: 3 }); shards(k, -5.2, -5.2, 5.2, 5.2, 14); }); return; }
      // the end: a port for the ships of the long line, four clamps round a dark mouth
      k.lathe([[5.9, 24.4], [4.8, 25.6], [4.8, 26.8], [4.2, 27.2], [3.4, 27.2], [3.4, 25.9]], S, 'hull2'); k.lathe([[4.86, 25.8], [4.86, 26.5]], S, 'line'); k.lathe([[3.4, 25.9], [0, 25.9]], S, 'dark', 0.6);
      for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * TAU; k.on([Math.cos(a) * 4.9, Math.sin(a) * 4.9, 26.2], [[Math.cos(a), Math.sin(a), 0], [0, 0, 1]], () => { k.slab(-0.9, -1.6, -0.2, 0.9, 2.1, 0.8, 0.15, 'hull'); k.lamp(0, 1.5, 'nav', { out: 0.85, r: 0.2, color: 'light', program: 'chase', phase: i / 4, power: i ? 0 : 0.6, radius: 14 }); }); }
    });
    // the wings: cells on a frame, on both sides
    for (const s of [-1, 1]) if (!broken || s < 0) k.at(s * 7.4, 72.5, broken ? 20 : 26, 0, () => { const L = broken ? 6 : 10.5; k.beam([0, 0, -L], [0, 0, L], 0.5, 0.8, 'hull'); k.box(s > 0 ? 0 : -9.2, -0.1, -L, s > 0 ? 9.2 : 0, -0.04, L, 'hull2'); for (let i = 0; i < (broken ? 3 : 5); i++) { const z0 = -L + 0.2 + i * (2 * L / (broken ? 3 : 5)), z1 = z0 + 2 * L / (broken ? 3 : 5) - 0.4, x0 = s > 0 ? 0.6 : -9.0, x1 = s > 0 ? 9.0 : -0.6; own(k, [0.025, 0.055, 0.19], 0.18, 14, 0, 0.6); k.box(x0, -0.06, z0, x1, 0.06, z1); if (k.see(0.1)) { k.mat('steel'); for (let q = 1; q < 6; q++) k.box(x0 + (x1 - x0) * q / 6 - 0.03, 0.06, z0, x0 + (x1 - x0) * q / 6 + 0.03, 0.09, z1, null, '+y'); k.box(x0, 0.06, (z0 + z1) / 2 - 0.03, x1, 0.09, (z0 + z1) / 2 + 0.03, null, '+y'); } } });
  }
  // ---- LAB: what grows and glows behind glass. A colour that shines by itself, e = how strongly
  const shine = (k, c, e) => { own(k, c, 0.4, 0, e); return k; };
  const GLOW = { sea: [0.05, 0.42, 1.0], leaf: [0.17, 0.72, 0.22], fire: [1.0, 0.50, 0.07], star: [0.62, 0.20, 1.0] };
  // an arm of the mast that ends in a great flask, a cage of ribs round it
  function flask(k, kind, broken) {
    const c = GLOW[kind]; k.on([0, 72.5, 12.2], '+z', () => {
      const S = { seg: k.lod > 2 ? 9 : k.lod > 1 ? 14 : 28 }, C = 18.6, R = 8.2, T = (r, a, w) => [Math.cos(a) * r, Math.sin(a) * r, w]; k.lathe([[5.2, 0], [5.2, 1.4], [6.2, 1.8], [6.6, 2.6], [6.6, 6.4], [5.8, 7.4], [4.6, 8.4], [4.6, 11.2]], S, 'hull'); k.lathe([[6.6, 3.2], [6.74, 3.3], [6.74, 4.2], [6.6, 4.3]], S, 'band'); k.lathe([[5.6, 9.4], [5.9, 9.7], [5.9, 11.0], [5.3, 11.9], [4.4, 11.9]], S, 'line');
      for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU, X = [Math.cos(a), Math.sin(a), 0]; k.on([X[0] * 6.5, X[1] * 6.5, 5.6], [X, [0, 0, 1]], () => k.window(0, 0, 2.8, 1.5, { rooms: 2 })); }
      for (let i = 0; i < 6; i++) { if (broken && (i === 1 || i === 2)) continue; const a = (i + 0.5) / 6 * TAU, L = broken && i > 2 ? 4 : 7; let p = T(5.0, a, 11.4); for (let j = 1; j <= L; j++) { const w = -0.92 + j / 7 * 1.92, q = T(Math.cos(w * 1.45) * (R + 0.45) + 0.02, a, C + Math.sin(w * 1.45) * (R + 0.45)); k.beam(p, q, 0.55, 0.7, 'hull'); p = q; } }
      if (broken) { k.lathe([[6.4, 13.2], [3.0, 11.9]].reverse(), S, 'dark', 0.5); k.on([0, 0, 12.2], '+z', () => { ruin(k, -4.2, -4.2, 0, 4.2, 4.2, 4.2, { step: 3 }); shards(k, -4.8, -4.8, 4.8, 4.8, 16); }); shine(k, c, 0.5); for (let i = 0; i < 5; i++) { const a = i * 1.9; k.mb.push().translate(Math.cos(a) * 2.6, Math.sin(a) * 2.6, 13.4 + (i % 3)); k.ball(0, 0, 0, 0.7 + 0.3 * (i % 2), 8); k.mb.pop(); } return; }
      // what is in it
      k.mb.push().translate(0, 0, C); const Q = k.rng(3, kind.length + c[0] * 9); k.mb.lamp = SF.lamp('breathe', c[2] * 0.7);
      if (k.lod > 1) shine(k, c, 0.72).ball(0, 0, 0, 6.2, 12); else if (kind !== 'sea') { shine(k, c, kind === 'leaf' ? 0.5 : 0.95).ball(0, 0, 0, kind === 'leaf' ? 5.0 : 4.6, 22); }
      if (k.lod > 1); else if (kind === 'sea') { shine(k, c, 1.0).ball(0, 0, 0, 5.9, 26); shine(k, [0.5, 0.85, 1.0], 1.6); for (let i = 0; i < 22; i++) { const u = Q() * 2 - 1, w = Q() * TAU, r = 5.5 + Q() * 1.5, s = Math.sqrt(1 - u * u); k.ball(Math.cos(w) * r * s, Math.sin(w) * r * s, u * r, 0.18 + 0.42 * Q(), 7); } }
      else if (kind === 'leaf') { own(k, [0.20, 0.13, 0.06], 0.9, 7).ball(0, 0, 0, 2.4, 14); for (let i = 0; i < 26; i++) { const u = Q() * 2 - 1, w = Q() * TAU, s = Math.sqrt(1 - u * u), r = 4.4 + 1.7 * Q(), g = 0.6 + 0.6 * Q(); shine(k, [c[0] * g + 0.1 * Q(), c[1] * g, c[2] * g], 0.55 + 0.7 * Q()).ball(Math.cos(w) * r * s, Math.sin(w) * r * s, u * r, 1.1 + 1.0 * Q(), 9); } }
      else if (kind === 'fire') { for (let i = 0; i < 16; i++) { const u = Q() * 1.8 - 0.9, w = Q() * TAU, s = Math.sqrt(1 - u * u), l = 5.6 + 1.9 * Q(), d = [Math.cos(w) * s, Math.sin(w) * s, u], g = 0.7 + 0.5 * Q(); shine(k, [c[0], c[1] * g, c[2] * g], 0.8 + 0.8 * Q()); spike(k, [0, 0, 0], d.map((v) => v * l), 1.7, 1.7, null); } shine(k, [1.0, 0.8, 0.4], 2.0).ball(0, 0, 0, 1.8, 10); }
      else { shine(k, [0.85, 0.7, 1.0], 2.2).ball(0, 0, 0, 2.3, 16); for (let i = 0; i < 9; i++) { const b = Q() * TAU, n = [Q() - 0.5, Q() - 0.5, Q() - 0.5]; let p = null; shine(k, c, 1.5); for (let j = 0; j <= 9; j++) { const w = b + j * 0.42, r = 3.2 + j * 0.42, q = [Math.cos(w) * r, Math.sin(w) * r * (0.4 + n[1]), Math.sin(w + n[0] * 5) * r * 0.8]; if (p) k.tube(p, q, 0.20, 0.20, 5, null, false); p = q; } } }
      k.mb.lamp = 0; k._note([0, 0, 0], c, 2.4, 46, SF.lamp('breathe', c[2] * 0.7));
      if (k.lod < 2) { k.mat('pane'); k.mb.color[0] = c[0] * 0.5 + 0.2; k.mb.color[1] = c[1] * 0.5 + 0.2; k.mb.color[2] = c[2] * 0.5 + 0.2; k.mb.color[3] = 0.16; k.ball(0, 0, 0, R, 24); k.mb.color[3] = 1; } k.mb.pop();
      k.on([0, 0, C + R + 0.2], '+z', () => { k.lathe([[2.2, -0.7], [2.2, 0.2], [1.4, 0.9], [0, 0.9]], { seg: 16 }, 'hull'); k.lamp(0, 0, 'nav', { program: 'life', color: 'light', out: 0.95, r: 0.3, power: 0.5, radius: 12 }); });
    });
  }
  // the four towers of a laboratory: farms of light, one glowing floor over the other behind glass. In a torn one the light is out
  function vat(k, broken) {
    const r = 7.0, g = k.lod > 2 ? 8 : k.lod > 1 ? 12 : 24, G = GLOW.leaf, y0 = -59.6, y1 = -18.6, n = k.lod > 2 ? 6 : 12, st = (y1 - y0) / n, Q = k.rng(5, 1); crown(k, r); turned(k, [[r, -60.8], [r + 0.5, -60.4], [r + 0.5, -59.2], [r - 0.9, -58.6]], { seg: g }, 'line'); turned(k, [[r - 0.9, -19.4], [r + 0.4, -18.6], [r + 0.4, -17.6]], { seg: g }, 'hull');
    if (k.lod < 2 && !broken) { k.mb.lamp = SF.lamp('breathe', 0.4); shine(k, [0.42, 1.0, 0.40], 1.5); turned(k, [[1.3, y0], [1.3, y1]], { seg: 8 }); k.mb.lamp = 0; } else turned(k, [[1.5, y0], [1.5, y1]], { seg: 8 }, 'steel');
    for (let i = 0; i < n; i++) {
      const y = y0 + (i + 0.5) * st, dead = broken && i > n * 0.2; if (broken && i > n * 0.55 && i < n * 0.85) continue;
      if (k.lod > 1) { k.mb.lamp = dead ? 0 : SF.lamp('breathe', i / n); if (dead) k.mat('dark', 0.6); else shine(k, [G[0], G[1] * (0.8 + 0.3 * Q()), G[2]], 0.15); turned(k, [[r - 1.1, y - st * 0.30], [r - 1.1, y + st * 0.34]], { seg: k.lod > 2 ? 6 : 9 }); k.mb.lamp = 0; continue; }
      // a tray of plants with its rim, lamps under the tray above it
      turned(k, [[0, y - 0.55], [r - 1.5, y - 0.55], [r - 1.0, y - 0.2], [r - 1.0, y + 0.3], [r - 1.4, y + 0.35]], { seg: g }, dead ? 'dark' : 'steel', dead ? 0.6 : 1); if (dead) continue;
      own(k, [0.10, 0.26, 0.05], 0.95, 7, 0.5); turned(k, [[r - 1.4, y + 0.3], [0, y + 0.3]], { seg: g }); k.mb.lamp = SF.lamp('breathe', i / n); shine(k, [0.62, 1.0, 0.50], 1.7); turned(k, [[r - 2.6, y - 0.6], [r - 2.0, y - 0.6]], { seg: g }); turned(k, [[2.2, y - 0.6], [2.8, y - 0.6]], { seg: 14 }); k.mb.lamp = 0;
      for (let j = 0; j < 11; j++) { const a = (j + Q()) / 11 * TAU, d = 2.2 + 3.0 * Q(), q = 0.7 + 0.7 * Q(), h = 0.6 + 0.6 * Q(); own(k, [0.13 * q + 0.10 * Q(), 0.36 * q, 0.07 * q], 0.8, 6, 0.75); k.mb.push().translate(Math.sin(a) * d, y + 0.35 + h * 0.7, Math.cos(a) * d); k.on([0, 0, 0], '+y', () => k.ball(0, 0, 0, h, 7)); k.mb.pop(); }
    }
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; if (broken && (i === 7 || i === 0)) { k.beam(P(r, a, y0), P(r + 1.4, a, y0 + 9), 0.5, 0.7, 'hull'); continue; } k.beam(P(r, a, y0 - 0.6), P(r, a, y1 + 0.6), 0.55, 0.8, 'hull'); }
    for (const y of [-49.9, -39.2, -28.5]) { if (broken && y > -45) continue; turned(k, [[r - 0.5, y - 0.8], [r + 0.9, y - 0.5], [r + 0.9, y + 0.5], [r - 0.5, y + 0.8]], { seg: g }, 'hull2'); halo(k, r + 0.9, y, 0.42, g); }
    if (broken) wall(k, 0, r * 0.5, -46, () => { ruin(k, -4.6, 0, -4, 4.6, 24, 2.6, { step: 3.2 }); shards(k, -5.2, 0, 5.2, 24, 20, 'steel'); });
    for (const y of [-52, -38, -25]) if (!broken || y < -45) k._note([0, y, 2], G, 1.7, 38, SF.lamp('breathe', 0.3));
    if (k.lod < 2) { k.mat('pane'); k.mb.color[0] = 0.16; k.mb.color[1] = 0.52; k.mb.color[2] = 0.22; k.mb.color[3] = 0.20; turned(k, [[r - 0.4, y0 - 0.4], [r - 0.4, broken ? y0 + 7 : y1 + 0.4]], { seg: 24 }); k.mb.color[3] = 1; }
  }
  // the arms below the ring, along +z: a beam from the hub to r 68, then a tower outside the ring
  function reach(k) { k.block(-3.4, 11.2, 12, 3.4, 15.4, 69, { size: 4, faces: '+x-x+y-y', trim: 0.35 }); for (const s of [-1, 1]) k.on([s * 3.4, 13.3, 40], s > 0 ? '+x' : '-x', () => { k.windows(-24, 0.3, 18, { w: 1.6, h: 1.5, gap: 1.0 }); k.mat('line'); k.box(-28, -1.75, 0.08, 28, -1.55, 0.2, 'line'); }); k.on([0, 11.2, 42], '-y', () => { k.strip(0, 0, 0.6, 46, 'light', { power: 0.7, radius: 18 }); k.pipe([[-2.2, -26, 0.4], [-2.2, 26, 0.4]], 0.4).pipe([[2.2, -26, 0.4], [2.2, 26, 0.4]], 0.28, { mat: 'line' }); }); }
  function dock(k, broken) {
    reach(k); k.block(-6, 9.4, 68, 6, 33, 74.6, { size: 3.4, trim: 0.4 }); k.slab(-6.6, 33, 67.6, 6.6, 34.2, 75.2, 0.3, 'band'); k.on([0, 9.4, 74.6], '+z', () => { for (let y = 3; y < 22; y += 3.8) k.windows(-3.9, y, 4, { w: 1.8, h: 2.0, gap: 0.8 }); k.strip(0, 23.0, 10.6, 0.3, 'light', { program: 'life', power: 0.8, radius: 16 }); });
    k.at(0, 34.2, 71.4, 0, () => { k.slab(-3.4, 0, -2.2, 3.4, 2.6, 2.2, 0.3, 'hull'); k.on([0, 1.4, 2.2], '+z', () => k.window(0, 0, 5.6, 1.5, { rooms: 3 })); k.mast(-2, 2.6, 0, 5.4).dish(1.8, 2.6, 0, 1.2); });
    for (const s of [-1, 1]) { k.on([s * 6, 21, 71.3], s > 0 ? '+x' : '-x', () => { k.lathe([[2.6, 0], [2.6, 1.8], [2.2, 2.2], [1.9, 2.2], [1.9, 1.4], [0, 1.4]], { seg: 28 }, 'hull2'); k.lathe([[2.72, 0.8], [2.72, 1.4]], { seg: 28 }, 'line'); k.lamp(0, 3.6, 'nav', { color: 'green', r: 0.3, program: 'blink' }).lamp(0, -3.8, 'flood', { tilt: 0.4, color: 'warm', power: 1.2 }); }); if (broken && s > 0) continue;
      // a ferry of the long line, twice the size of those in the harbour, moored with its side
      k.mb.push().translate(s * 13.6, 16.2, 71.3).rotateY(s > 0 ? Math.PI : 0).scale(2.1); if (s > 0) ferry(k, { fly: true }); else ferry(k, { fly: true, mat: 'band' }); k.mb.pop(); }
  }
  // the gun arm along +z: the turret itself is a part of its own
  function mount(k) { reach(k); k.wedge([[-6, 11, 67.4], [6, 11, 67.4], [6, 11, 75], [-6, 11, 75]].reverse(), [[-5, 23.6, 68], [5, 23.6, 68], [5, 23.6, 76.4], [-5, 23.6, 76.4]].reverse(), 'hull'); k.on([0, 23.6, 72], '+y', () => { k.lathe([[4.6, 0], [4.6, 0.9], [4.1, 1.2], [0, 1.2]], { seg: 32 }, 'hull2'); k.lathe([[4.64, 0.2], [4.64, 0.6]], { seg: 32 }, 'line'); }); k.on([0, 17.5, 75.8], [[0, -0.11, 1], [0, 1, 0.11]], () => { k.stripes(0, -5.6, 9.6, 0.9); k.vent(0, 0.6, 6.4, 3.2).strip(0, 4.6, 8, 0.3, 'light', { program: 'life', power: 0.8, radius: 14 }); }); }
  // two barrels on a round head; the muzzles look to +z, the axis is x = z = 0, y = 0 the ring it turns on
  function turret(k) {
    const g = k.lod > 2 ? 8 : 32;
    k.on([0, 0, 0], '+y', () => { k.lathe([[3.9, 0], [3.9, 0.7], [3.3, 1.1]], { seg: g }, 'dark'); k.lathe([[3.3, 1.1], [3.2, 3.6], [2.3, 4.9], [0, 5.2]], { seg: g, smooth: true }, 'hull'); k.lathe([[3.32, 1.7], [3.42, 1.8], [3.40, 2.2], [3.28, 2.3]], { seg: g }, 'band'); });
    for (const s of [-1, 1]) { k.slab(s > 0 ? 0.5 : -2.1, 1.7, -0.6, s > 0 ? 2.1 : -0.5, 3.5, 4.4, 0.2, 'hull2'); k.on([s * 1.3, 2.6, 4.4], '+z', () => { k.lathe([[0.62, 0], [0.62, 1.4], [0.42, 1.6], [0.42, 4.9], [0.60, 5.1], [0.60, 6.3], [0.44, 6.5], [0.30, 6.5], [0.30, 5.4], [0, 5.4]], { seg: 20 }, 'steel'); for (const z of [2.4, 3.3, 4.2]) k.lathe([[0.44, z], [0.54, z + 0.05], [0.54, z + 0.3], [0.44, z + 0.35]], { seg: 20 }, 'dark'); k.mat('light'); k.lathe([[0.29, 5.5], [0.12, 5.5]], { seg: 12 }); }); }
    k.on([0, 3.4, 3.0], [[0, 0.35, 1], [0, 1, -0.35]], () => k.window(0, 0.2, 0.7, 0.5, { rooms: 1 })); k.on([0, 5.15, 0], '+y', () => k.lamp(0, 0, 'nav', { program: 'life', color: 'light', r: 0.36, power: 0.6 }));
  }

  // ================================================================ THORN
  // a body through closed outlines (counter-clockwise seen from the end of the last): panels on every side; caps: 1 = close the first, 2 = the last, 3 = both
  function loft(k, S, o, caps) {
    for (let s = 0; s + 1 < S.length; s++) { const A = S[s], B = S[s + 1], n = A.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n, f = typeof o === 'function' ? o(i, s) : o; if (f) k.skin(A[i], A[j], B[j], B[i], f); } }
    const m = (typeof o === 'function' ? o(0, 0) : o) || {}, cap = (Q, back) => { k.mat(m.mat || 'hull', 0.9); for (let i = 1; i + 1 < Q.length; i++) back ? k.mb.addTriangle(Q[0], Q[i + 1], Q[i]) : k.mb.addTriangle(Q[0], Q[i], Q[i + 1]); }; if (caps & 1) cap(S[0], true); if (caps & 2) cap(S[S.length - 1], false);
  }
  // a flat or slightly bent face with the side `up` (a direction) out, whatever the order of its corners
  function face(k, Q, up, o) {
    const [a, b, c] = Q, d = Q[3] || c, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    return n[0] * up[0] + n[1] * up[1] + n[2] * up[2] > 0 ? k.skin(a, b, c, d, o) : k.skin(b, a, d, c, o);
  }
  // a spike: foot at p, tip at q, w wide and t thick at the foot; four sides
  function spike(k, p, q, w, t, m, shade) {
    if (!k.see(Math.max(w, t))) return; const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d); k.on(p, [d, Math.abs(d[1]) > l * 0.9 ? [0, 0, 1] : [0, 1, 0]], () => { k.mat(m || 'hull', shade); const B = [[-w / 2, 0, 0], [0, -t / 2, 0], [w / 2, 0, 0], [0, t / 2, 0]], M = B.map((c) => [c[0] * 0.8, c[1] * 0.8, l * 0.42]); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; k._q(B[i], B[j], M[j], M[i]); k.mb.addTriangle(M[i], M[j], [0, 0, l]); } });
  }
  const LIFE = { program: 'life', power: 0.9, radius: 20 }, IRON = { size: 5, mix: { vent: 0.05, bay: 0.05, hatch: 0.03, inset: 0.14 } }, DARK = { size: 4, mat: 'hull2', mix: { vent: 0.08, bay: 0.10 } };
  const glowLine = (k, a, b, w, up, phase) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d); k.on([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [up, [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]].map((v) => v / l)], () => k.strip(0, 0, l - 0.3, w, 'red', Object.assign({}, LIFE, { phase: phase || 0 }))); };

  // an eighth of the shield in the middle: an outer plate, a step, an inner plate, red light in the cuts between them. Middle along +z, 42 to its wall
  function shield(k, kind) {
    const T = Math.tan(22.5 * D), g = 0.55, at = (z, y, s) => [s * (z * T - g), y, z], Q = (z0, y0, z1, y1, up, o) => face(k, [at(z0, y0, -1), at(z0, y0, 1), at(z1, y1, 1), at(z1, y1, -1)], up, o);
    Q(42, 21.6, 42, 33, [0, 0, 1], kind === 'a' ? DARK : IRON); Q(42, 33, 37.4, 36, [0, 1, 0.6], IRON); Q(37.4, 36, 24.4, 37.4, [0, 1, 0], IRON); Q(24.4, 33.4, 24.4, 37.4, [0, 0, -1], DARK); Q(24.4, 34.2, 22.6, 34.2, [0, 1, 0], DARK); Q(22.6, 34.2, 21.8, 41, [0, 0.2, 1], DARK); Q(21.8, 41, 12, 43.4, [0, 1, 0], IRON);
    Q(42, 21.6, 34, 18.6, [0, -1, 0.4], IRON); Q(34, 18.6, 16.5, 16.4, [0, -1, 0], DARK); Q(16.5, 16.4, 15, 19.6, [0, 0, -1], DARK);
    for (const s of [-1, 1]) { const P0 = [at(42, 21.6, s), at(42, 33, s), at(37.4, 36, s), at(24.4, 37.4, s), at(24.4, 26, s), at(34, 18.6, s)]; k.mat('hull2', 0.8); const nrm = [s, 0, -T]; for (const q of [[0, 1, 2, 5], [5, 2, 3, 4]]) { const c = q.map((i) => P0[i]), u = c.map((v) => v), a = u[0], b = u[1], d = u[3], n = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]); if (n * nrm[0] > 0) k._q(u[0], u[1], u[2], u[3]); else k._q(u[1], u[0], u[3], u[2]); } }
    // the glow in the ring cut and in one of the two side cuts
    k.on([0, 34.3, 23.5], '+y', () => k.strip(0, 0, 2 * 23.5 * T - 1.6, 0.7, 'red', LIFE)); k.at(0, 0, 0, 22.5 * D, () => { k.on([0, 34.2, 33.6], '+y', () => k.strip(0, 0, 0.9, 19, 'red', LIFE)); k.on([0, 41.4, 17.6], '+y', () => k.strip(0, 0, 0.7, 9, 'red', LIFE)); k.on([0, 21.2, 30], '-y', () => k.strip(0, 0, 0.9, 22, 'red', LIFE)); });
    if (kind === 'a') {                                              // towards a wing: turbines and slits
      k.on([0, 36.9, 30.6], [[0, 1, 0.105], [0, 0, -1]], () => { for (const s of [-1, 1]) k.fan(s * 5.4, 0, 3.0, { mat: 'dark', speed: 0.5 * s }); k.greebles(-1.8, -4.5, 3.6, 9, { n: 0.6, h: 0.8 }); });
      k.on([0, 17.4, 24.5], [[0, -1, 0.125], [0, 0, 1]], () => { k.windows(-6.4, 5.0, 8, { w: 1.3, h: 0.6, gap: 0.5 }); k.greebles(-6, -5.6, 12, 8, { n: 0.4, h: 1.2 }); });
    } else {                                                        // towards a gap: a thorn on its corner, tubes, a row of slits in the wall
      spike(k, [0, 35.6, 34.4], [0, 52, 43.6], 7.2, 5.2, 'hull', 1.15); spike(k, [0, 20.4, 36.0], [0, 10.2, 43.0], 6.0, 4.4, 'hull'); for (const s of [-1, 1]) spike(k, [s * 7.8, 36, 34], [s * 9.6, 43.6, 39.6], 3.4, 2.4, 'hull', 1.1);
      k.on([0, 27.4, 42], '+z', () => { k.windows(-13.2, 2.6, 14, { w: 1.4, h: 0.55, gap: 0.63 }); k.greebles(-14, -4.6, 28, 4.4, { n: 0.45, h: 1.1 }); k.strip(0, 4.6, 30, 0.35, 'red', LIFE); }); k.on([0, 36.6, 30.4], [[0, 1, 0.105], [0, 0, -1]], () => { for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { k.mb.push().translate(s * 1.5, -3.6 + i * 2.6, 0); k.lathe([[1.05, 0], [1.05, 0.9], [0.8, 1.0], [0.8, 0.1], [0, 0.1]], { seg: 6, flat: true }, 'dark'); k.mb.pop(); } });
      k.on([0, 17.4, 25], [[0, -1, 0.125], [0, 0, 1]], () => { k.vent(-4, 0, 5, 6, { mat: 'dark' }).vent(4, 0, 5, 6, { mat: 'dark' }); });
    }
  }
  // a wing: from the shield's wall out to two claws, along +z
  const WING = { S0: [0, 40, 38.5, 17.6], I: [0, 55, 36.4, 19.6], B: [17.0, 41.4, 33.6, 21.6], K: [21.5, 53, 39, 17], D: [38.6, 49, 30.2, 25.8], E: [41, 60, 30.2, 25.8], F: [34.6, 78, 28.7, 27.3], G: [25.0, 63.5, 30.6, 25.4], H: [8.6, 58.4, 33, 23] };
  function blade(k, broken) {
    const V = (n, s, lo) => { const q = WING[n]; return [q[0] * s, q[lo ? 3 : 2], q[1]]; };
    for (const s of [-1, 1]) {
      const cut = broken && s > 0, T = cut ? [['S0', 'B', 'K', 'I']] : [['S0', 'B', 'K', 'I'], ['B', 'D', 'K'], ['K', 'D', 'E'], ['K', 'E', 'F'], ['K', 'F', 'G'], ['I', 'K', 'G', 'H']];
      T.forEach((f, i) => { for (const lo of [false, true]) face(k, f.map((n) => V(n, s, lo)), [0, lo ? -1 : 1, 0], i === 1 || i === 4 || (lo && i === 0) ? DARK : IRON); });
      // the edge all round, a red line in it
      const R = cut ? [] : ['B', 'D', 'E', 'F', 'G', 'H']; for (let i = 0; i + 1 < R.length; i++) { const a = V(R[i], s), b = V(R[i + 1], s), c = V(R[i + 1], s, true), d = V(R[i], s, true), dx = b[0] - a[0], dz = b[2] - a[2], n = [dz * s, 0, -dx * s], l = Math.hypot(n[0], n[2]); face(k, [a, b, c, d], n, { size: 3.4, mat: 'hull2', plain: true }); if (i !== 2) { const e = 0.22, off = (p, q) => [(p[0] + q[0]) / 2 + n[0] / l * e, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2 + n[2] / l * e]; glowLine(k, off(a, d), off(b, c), 0.42, [n[0] / l, 0, n[2] / l], i / 5); } }
      if (cut) { k.on([18, 27.6, 47], [[1, 0, 0.25], [0, 1, 0]], () => { ruin(k, -5.5, -5.4, -5, 5.5, 5.6, 3.6, { step: 2.8 }); shards(k, -6, -6, 6, 6, 14, 'hull'); }); continue; }
      // thorns along the back and under it, a channel of light down to the claw
      spike(k, V('K', s), [27.5 * s, 52, 60], 7.6, 5.6, 'hull', 1.15); spike(k, V('K', s, true), [26 * s, 10.2, 57], 6.4, 4.6, 'hull'); spike(k, [31 * s, 33.6, 52], [37.5 * s, 43.5, 55.4], 4.0, 3.0, 'hull', 1.1); spike(k, [31 * s, 31.6, 60], [35.5 * s, 38.5, 66], 3.4, 2.4, 'hull', 1.1);
      const N = [-0.30 * s, 0.95, -0.02]; glowLine(k, [10.5 * s, 37.45, 44.0], [19.5 * s, 38.9, 51.2], 0.6, N, 0.2); glowLine(k, [24.5 * s, 37.7, 56.4], [31.6 * s, 32.2, 69.2], 0.5, [0.2 * s, 0.93, 0.32], 0.5);
      k.on([9 * s, 18.2, 47], [[-0.02 * s, -1, 0], [0, 0, 1]], () => k.windows(-4.4, 1.5, 6, { w: 1.2, h: 0.55, gap: 0.5 }).windows(-4.4, -1.5, 6, { w: 1.2, h: 0.55, gap: 0.5 }));
    }
    // the keel, and the tongue between the claws: it carries a gun, or a ram
    const sec = (z, w, lo, hi) => [[-w * 0.6, lo, z], [w * 0.6, lo, z], [w, (lo + hi) / 2, z], [w * 0.45, hi, z], [-w * 0.45, hi, z], [-w, (lo + hi) / 2, z]]; loft(k, [sec(38, 4.6, 19, 43.5), sec(48, 4.4, 17.4, 43), sec(57, 4.2, 20, 37)], (i) => (i === 0 || i === 3 ? DARK : IRON), 2); loft(k, [sec(55, 6.4, 21, 34), sec(64, 5.6, 22.4, 30.6), sec(69, 4.4, 23.2, 28.6)], (i) => (i === 0 ? DARK : { size: 3.4 }), 2);
    for (const s of [-1, 1]) k.on([s * 4.5, 31.6, 46], s > 0 ? '+x' : '-x', () => k.windows(-4.6, 0, 6, { w: 1.2, h: 0.6, gap: 0.55, out: 0.4 }).strip(0, -3.0, 13, 0.4, 'red', LIFE)); for (let i = 0; i < 3; i++) spike(k, [0, 42.6 - i * 1.0, 41 + i * 5.4], [0, 50 - i * 1.6, 45.5 + i * 5.4], 2.0, 4.0, 'hull', 1.15);
  }
  function tongue(k) { spike(k, [0, 26, 68.6], [0, 25, 82], 7.0, 4.6, 'hull', 1.2); k.on([0, 28.4, 66], [[0, 1, 0.3], [0, 0, -1]], () => k.lamp(0, 0, 'nav', { program: 'life', color: 'red', r: 0.7, power: 1.4, radius: 24 })); }
  // a tooth round the heart: from below (up = 1) or, turned over, from above
  function fang(k, broken) {
    const S = [[-15.5, 15.0, 6.4, 5.6], [-8.5, 17.6, 5.8, 4.6], [0, 17.9, 4.6, 3.6], [8, 16.2, 3.0, 2.6], [14.5, 11.4, 0.5, 0.5]].slice(0, broken ? 3 : 5).map(([y, r, w, t]) => [[-w / 2, y, r - t / 2], [0, y, r - t * 0.85], [w / 2, y, r - t / 2], [w * 0.36, y, r + t / 2], [-w * 0.36, y, r + t / 2]].reverse());
    loft(k, S, (i) => (i === 1 ? { size: 3, plain: true } : { size: 3, mat: i === 3 || i === 2 ? 'hull2' : 'hull' }), 3); if (k.see(0.5)) for (const y of [-9, -3]) k.slab(-3.2, y, 14.8, 3.2, y + 1.0, 19.9, 0.15, 'dark');
  }
  // the toothed wheel round the heart
  function gear(k) {
    turned(k, [[10.4, 2.4], [12.4, 2.0], [12.9, 2.9], [12.9, 5.1], [12.4, 6.0], [10.4, 5.6], [10.0, 4.0], [10.4, 2.4]], { seg: 36 }, 'hull', 1.1); turned(k, [[12.94, 3.7], [13.0, 3.8], [13.0, 4.2], [12.94, 4.3]], { seg: 36 }, 'dark'); for (let i = 0; i < 12; i++) k.at(0, 0, 0, i / 12 * TAU, () => { k.wedge([[-1.3, 2.4, 12.6], [1.3, 2.4, 12.6], [1.3, 5.6, 12.6], [-1.3, 5.6, 12.6]], [[-0.6, 3.2, 14.4], [0.6, 3.2, 14.4], [0.6, 4.8, 14.4], [-0.6, 4.8, 14.4]], i % 3 ? 'hull2' : 'band'); k.on([0, 4, 10.05], '-z', () => k.strip(0, 0, 2.6, 1.1, 'red', Object.assign({}, LIFE, { power: i % 4 ? 0 : 0.8 }))); });
  }
  function heartWell(k) { turned(k, [[7.4, 14.2], [13.6, 16.2], [16.6, 16.4]].reverse(), { seg: 32 }, 'dark'); turned(k, [[16.4, -13.2], [12.6, -12.8], [7.0, -9.4]], { seg: 32 }, 'dark'); for (const [y, r] of [[15.0, 9.8], [-10.6, 9.2]]) turned(k, y > 0 ? [[r + 1.1, y + 0.36], [r, y]].map((q) => [q[0], q[1] - 0.12]) : [[r + 1.1, y - 0.45], [r, y]].map((q) => [q[0], q[1] + 0.35]), { seg: 32 }, 'red'); for (const s of [0, 1, 2, 3]) k.at(0, 0, 0, s * Math.PI / 2, () => { k.pipe([[1.6, -13, 13.5], [1.6, -7, 11.2], [1.0, -4.4, 8.4]], 0.5, { mat: 'steel' }).pipe([[-1.6, 16, 13.5], [-1.6, 12.6, 11.2], [-1.0, 10.6, 7.4]], 0.5, { mat: 'steel' }); }); }
  // the keep: a cone of iron scales, red light under every edge
  function donjon(k) {
    const h = 20.5, c = 6.6, F = -48.6, t = -33.6, a = 11.5, dz = -6, W = 2 * (h - c); octCap(k, 20, 6.4, -12.6, true, DARK); oct(k, [h + 1.6, c + 0.4, -17.2], [20, 6.4, -12.6], IRON); oct(k, [h, c, F - 1.6], [h, c, -17.4], (i) => (i === 0 ? Object.assign({}, DARK, { holes: [[W / 2 - a, 1.6, W / 2 + a, 16.6]] }) : DARK));
    for (const [y0, y1, e, no] of [[-29.6, -18.6, 2.9, []], [-40.6, -30.6, 3.0, [0]], [-51.4, -41.6, 2.7, [0]], [-61, -52, 0.6, []]]) {
      const lo = y0 < -60 ? [12.5, 4, y0] : [h + e, c + e * 0.42, y0], up = [h + 0.7, c + 0.3, y1]; oct(k, lo, up, IRON, no); if (y0 > -60) for (let i = 0; i < 8; i++) if (!no.includes(i)) octWall(k, lo[0], lo[1], i, y0, () => { const w = octW(lo[0], lo[1], i); k.mat('hull2', 0.6); k._q([-w / 2, 0, -3.4], [w / 2, 0, -3.4], [w / 2, 0, 0], [-w / 2, 0, 0]); k.on([0, -0.1, -1.5], '-y', () => k.strip(0, 0, w - 2, 0.8, 'red', LIFE)); if (!(i & 1)) k.on([0, 0, 0.1], [[0, 0.22, 1], [0, 1, -0.22]], () => k.windows(-w / 2 + 3, 3.4, Math.floor((w - 4) / 2.1), { w: 1.5, h: 0.6, gap: 0.6 })); });
    }
    octCap(k, 12.5, 4, -61, false, DARK); k.on([0, -61, 0], '-y', () => { k.lathe([[7, 0], [6.4, 3.0], [3.4, 7.0], [0.8, 12.6], [0, 12.8]].map((q) => q), { seg: 8, flat: true }, 'hull', 1.1); k.lathe([[7.3, 0.4], [7.5, 0.6], [7.5, 1.2], [7.3, 1.4]], { seg: 24 }, 'red'); });
    // the mouth its fighters come out of: teeth above and below, a red hall
    k.with({ open: 0.4, lit: 0.18 }, () => {
      k.skin([-a, F, h], [a, F, h], [a, F, dz], [-a, F, dz], { size: 5, mat: 'deck', plain: true }); k.skin([-a, t, dz], [a, t, dz], [a, t, h], [-a, t, h], { size: 5, mat: 'hull2' }); k.skin([-a, F, h], [-a, F, dz], [-a, t, dz], [-a, t, h], { size: 4 }); k.skin([a, F, dz], [a, F, h], [a, t, h], [a, t, dz], { size: 4 }); k.skin([-a, F, dz], [a, F, dz], [a, t, dz], [-a, t, dz], { size: 4, mat: 'hull2' });
      k.on([0, F, dz], '+z', () => { k.gate(0, 0, 9, 7.6, { open: 0.5 }); k.window(0, 11.2, 15, 1.8, { rooms: 6 }); for (const s of [-1, 1]) k.greebles(s * 8.4 - 2.6, 0.4, 5.2, 9, { n: 0.9, h: 1.0 }); }); for (const s of [-1, 1]) k.on([s * a, F, 7], s > 0 ? '-x' : '+x', () => { for (let i = 0; i < 5; i++) k.slab(-12.4 + i * 5.6, 0, 0, -11.2 + i * 5.6, 15, 1.3, 0.15, 'dark'); k.strip(0, 9.6, 25, 0.5, 'red', { power: 1.3, radius: 24 }); k.pipe([[-13, 4.4, 0.8], [13, 4.4, 0.8]], 0.36); });
      k.on([0, t, 7], '-y', () => { for (const x of [-6, 0, 6]) k.strip(x, 0, 0.6, 22, 'red', { power: 1.5, radius: 30 }); }); k.crane(0, t - 1.5, 7, 2 * a - 3.4, 5, 24, { at: 0.3 }); for (const [x, z, q] of [[-5.6, 12, 0.2], [5.6, 6, -0.2]]) k.at(x, F, z, q, () => raider(k)); for (const [x, z] of [[0, 14], [1.4, 13.2], [-1.4, 4], [9.4, 14]]) k.person(x, F, z);
    });
    k.on([0, F, h], '+z', () => { const u = t - F; for (let i = 0; i < 5; i++) { const x = -a + (i + 0.5) * 2 * a / 5; spike(k, [x, u + 0.6, 2.6], [x, u - 4.4, 5.6], 4.2, 2.6, 'hull', 1.15); if (i !== 2) spike(k, [x, -0.8, 3.0], [x, 2.6, 7.4], 4.0, 2.2, 'hull', 1.1); } k.slab(-a - 2.2, u, -0.5, a + 2.2, u + 3.4, 3.2, 0.3, 'hull', 1.1); k.slab(-a - 2.2, -3.4, -0.5, a + 2.2, -0.05, 3.4, 0.3, 'hull', 1.1); for (const s of [-1, 1]) { k.slab(s > 0 ? a : -a - 2.2, 0, -0.5, s > 0 ? a + 2.2 : -a, u, 2.8, 0.3, 'hull'); k.mb.push().translate(s * (a + 1.1), 0, 2.8); k.strip(0, u / 2, 0.5, u - 2, 'red', LIFE); k.mb.pop(); } });
    // -z: the slit of an eye that wanders, +-x: tubes
    octWall(k, h + 1.2, c, 4, -46, () => { k.slab(-9, -2.6, -1, 9, 2.6, 2.4, 0.5, 'dark'); k.mb.push().translate(0, 0, 2.4); k.quad([-8, -0.9, 0.05], [8, -0.9, 0.05], [8, 0.9, 0.05], [-8, 0.9, 0.05], 'glass'); k.move({ kind: 'slide', at: [0, 0, 0], axis: [1, 0, 0], amp: 11.6, speed: 0.16, wait: 0.04 }, () => { k.mb.push().translate(-5.8, 0, 0.1); k.strip(0, 0, 3.0, 0.9, 'red', { power: 2.0, radius: 26, program: 'life' }); k.mb.pop(); }); k.mb.pop(); });
    for (const i of [2, 6]) octWall(k, h + 1.6, c, i, -46.4, () => { k.slab(-8.4, -4.4, -2, 8.4, 4.6, 2.2, 0.4, 'hull2', 1.1); for (const x of [-5.4, -1.8, 1.8, 5.4]) for (const y of [-2.0, 2.2]) { k.mb.push().translate(x, y, 2.2); k.lathe([[1.4, 0], [1.4, 0.7], [1.1, 0.8], [1.1, -1.4]], { seg: 6, flat: true }, 'dark'); k.lathe([[1.1, -1.2], [0.5, -0.5], [0, 0.2]], { seg: 12 }, 'red'); k.mb.pop(); } });
  }
  // a fighter of theirs, parked: nose to +z
  function raider(k) { const q = (z, w, lo, hi) => [[-w * 0.6, lo, z], [w * 0.6, lo, z], [w, (lo + hi) / 2, z], [w * 0.4, hi, z], [-w * 0.4, hi, z], [-w, (lo + hi) / 2, z]]; loft(k, [q(-3.6, 1.0, 0.8, 2.0), q(0, 1.2, 0.7, 2.3), q(4.4, 0.3, 1.0, 1.4)], (i) => ({ size: 0, plain: true, mat: i === 3 ? 'band' : i & 1 ? 'hull2' : 'hull' }), 3); k.on([0, 1.5, -3.6], '-z', () => k.lathe([[0.75, 0], [0.75, 0.5], [0.55, 0.5], [0.5, 0.1], [0, 0.1]], { seg: 12 }, 'red')); k.on([0, 2.0, 1.6], [[0, 1, 0.42], [0, -0.42, 1]], () => k.window(0, 0, 0.8, 1.6, { rooms: 1 })); for (const s of [-1, 1]) { face(k, [[s * 1.0, 1.5, 1.6], [s * 1.0, 1.5, -3.2], [s * 4.2, 1.2, -4.2], [s * 4.2, 1.2, -1.6]], [0, 1, 0], { size: 0, plain: true, bare: true, mat: 'hull' }); face(k, [[s * 1.0, 1.3, 1.6], [s * 1.0, 1.3, -3.2], [s * 4.2, 1.1, -4.2], [s * 4.2, 1.1, -1.6]], [0, -1, 0], { size: 0, plain: true, bare: true, mat: 'hull' }); k.tube([s * 0.8, 0, -1.8], [s * 0.8, 0.9, -1.8], 0.1, 0.1, 6, 'steel'); } k.tube([0, 0, 2.4], [0, 0.9, 2.4], 0.1, 0.1, 6, 'steel'); }
  // a blade on a corner of the keep, along +z (yaw 45 degrees): from y -8 down to -73
  function spur(k, broken) {
    const S = [[-4, 27.0, 1.0, 1.6], [-14, 29.6, 3.4, 9.5], [-30, 30.4, 4.4, 12.6], [-48, 29.4, 4.0, 11.4], [-62, 25.4, 2.6, 7.4], [-73, 20.4, 0.4, 0.8]].slice(0, broken ? 4 : 6).map(([y, r, w, t]) => [[0, y, r + 3.2 * Math.min(1, t / 6)], [w / 2, y, r - t * 0.25], [w / 2, y, r - t], [-w / 2, y, r - t], [-w / 2, y, r - t * 0.25]]);
    loft(k, S, (i) => (i === 2 ? null : i === 0 || i === 4 ? { size: 4 } : DARK), 3); for (const s of [-1, 1]) { const x = s * 2.3; glowLine(k, [x, -16, 25.8], [x, -46, 25.6], 0.6, [s, 0, 0], 0); if (!broken) glowLine(k, [s * 1.95, -50, 25.0], [s * 1.35, -61, 22.4], 0.4, [s, 0, 0], 0.5); }
    if (broken) k.on([0, -48, 24], '-y', () => { ruin(k, -2, -4, -4, 2, 4, 1.4, { step: 2 }); shards(k, -2.4, -5, 2.4, 5, 8); });
  }
  // the mast: fins, the bridge with its slits, a crown of thorns, the needle
  function spire(k) {
    oct(k, [12.8, 5, 42], [8.6, 3.4, 52], IRON); oct(k, [8.6, 3.4, 52], [7.8, 3, 64], DARK); oct(k, [7.8, 3, 64], [12, 5, 67], IRON); oct(k, [12, 5, 67], [12, 5, 77.4], DARK); oct(k, [12, 5, 77.4], [7, 2.6, 82], IRON); oct(k, [7, 2.6, 82], [5.6, 2.2, 97], DARK); oct(k, [8.2, 3.2, 97], [6.4, 2.6, 101.4], IRON); octCap(k, 8.2, 3.2, 97, false, DARK); oct(k, [6.4, 2.6, 101.4], [1.6, 0.6, 108], IRON);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4; k.at(0, 0, 0, a, () => { const f = i & 1 ? 1 : 0; loft(k, [[[-0.7, 44, 9], [0.7, 44, 9], [0.7, 44, 14.5 - f], [-0.7, 44, 14.5 - f]].reverse(), [[-0.6, 56, 7.4], [0.6, 56, 7.4], [0.6, 56, 11.4 - f], [-0.6, 56, 11.4 - f]].reverse(), [[-0.4, 66, 7.4], [0.4, 66, 7.4], [0.4, 66, 13.6 - f], [-0.4, 66, 13.6 - f]].reverse()], { size: 0, plain: true }, 3); if (f) spike(k, [0, 78, 9.0], [0, 92, 16.4], 3.4, 2.6, 'hull', 1.15); else spike(k, [0, 96.4, 6.6], [0, 105, 13.6], 2.8, 2.2, 'hull', 1.15); });
      octWall(k, 12, 5, i, 67, () => { const w = octW(12, 5, i); k.windows(-w / 2 + 1.3, 6.4, Math.floor((w - 1.4) / 1.9), { w: 1.4, h: 0.9, gap: 0.5 }); k.strip(0, 9.3, w - 1, 0.5, 'red', LIFE); if (i & 1) k.greebles(-w / 2 + 0.8, 0.6, w - 1.6, 3.8, { n: 1.0, h: 0.9 }); }); octWall(k, 6.2, 2.4, i, 84, () => { if (!(i & 1)) for (let y = 2; y < 12; y += 2.6) k.windows(-2.2, y, 3, { w: 1.1, h: 0.5, gap: 0.5, out: 0.5 }); });
    }
    turned(k, [[8.4, 97.2], [8.9, 97.6], [8.4, 98.0]], { seg: 24 }, 'red'); k.tube([0, 107, 0], [0, 121, 0], 0.8, 0.12, 8, 'steel'); for (const [y, w] of [[110, 3.4], [114, 2.2]]) for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * TAU; spike(k, [0, y, 0], [Math.sin(a) * w, y + 2.4, Math.cos(a) * w], 0.7, 0.7, 'iron'); } k.on([0, 121, 0], '+y', () => k.lamp(0, 0, 'nav', { program: 'life', color: 'red', r: 0.6, power: 2.0, radius: 30 }));
  }
  // a sickle on the mast along +z: thick at its root, its point hangs down
  function horn(k, broken) {
    const q = (z, w, lo, hi, dy) => [[-w * 0.5, lo, z], [w * 0.5, lo, z], [w, (lo + hi) / 2, z + (dy || 0)], [w * 0.28, hi, z], [-w * 0.28, hi, z], [-w, (lo + hi) / 2, z + (dy || 0)]], S = [q(10.6, 8.2, 66, 79), q(19, 7.8, 68, 81), q(29, 6.4, 68.6, 80.4), q(37, 4.4, 65.2, 76.8), q(42.0, 2.2, 60.6, 69.6), q(44.0, 0.3, 56.6, 58.6)].slice(0, broken ? 3 : 6);
    loft(k, S, (i) => (i === 0 ? { size: 3.4, mat: 'hull2', plain: true } : { size: 4, mat: i === 3 ? 'hull2' : 'hull', mix: { vent: 0.05, bay: 0.06 } }), 2); for (const s of [-1, 1]) { glowLine(k, [s * 8.15, 73, 12], [s * 7.75, 74.4, 19], 0.5, [s, 0, 0.05], 0); glowLine(k, [s * 7.8, 74.4, 19.4], [s * 6.5, 74.4, 28.6], 0.5, [s, 0, 0.14], 0.3); if (!broken) glowLine(k, [s * 6.4, 74.2, 29.4], [s * 4.5, 70.8, 36.6], 0.4, [s * 0.96, 0, 0.27], 0.6); }
    for (let i = 0; i < (broken ? 2 : 3); i++) spike(k, [0, 80 - i * 0.4, 16 + i * 7.4], [0, 89 - i * 2.6, 22.4 + i * 7.4], 2.4, 4.4, 'hull', 1.15); k.on([0, 67.2, 17], [[0, -1, 0.1], [0, 0, 1]], () => k.windows(-3.0, -2, 4, { w: 1.2, h: 0.6, gap: 0.5 }).windows(-3.0, 2, 4, { w: 1.2, h: 0.6, gap: 0.5 }));
    if (broken) k.on([0, 74.4, 29], '+z', () => { ruin(k, -5, -5.4, -4, 5, 5, 3.0, { step: 2.6 }); shards(k, -6, -6, 6, 6, 14); });
  }
  // the gun of a wing: looks to +z, its ring at y 0
  function cannon(k) {
    k.on([0, 0, 0], '+y', () => k.lathe([[4.6, 0], [4.6, 1.0], [3.8, 1.6], [3.4, 1.6]], { seg: 8, flat: true, turn: 0.5 }, 'dark')); const q = (z, w, lo, hi) => [[-w * 0.7, lo, z], [w * 0.7, lo, z], [w, (lo + hi) / 2, z], [w * 0.5, hi, z], [-w * 0.5, hi, z], [-w, (lo + hi) / 2, z]]; loft(k, [q(-4.4, 1.8, 1.8, 3.4), q(-1.6, 3.4, 1.2, 5.4), q(3.2, 2.7, 1.4, 4.7)], { size: 2.6 }, 3);
    for (const s of [-1, 1]) k.on([s * 1.35, 3.0, 3.2], '+z', () => { k.lathe([[0.86, 0], [0.86, 1.5], [0.56, 1.8], [0.56, 5.6], [0.84, 5.9], [0.84, 7.5], [0.5, 7.7], [0.40, 7.7], [0.40, 6.2], [0, 6.2]], { seg: 6, flat: true }, 'steel', 0.8); for (const z of [2.4, 3.4, 4.4]) k.lathe([[0.60, z], [0.78, z + 0.05], [0.78, z + 0.35], [0.60, z + 0.4]], { seg: 6, flat: true }, 'red'); });
    k.on([0, 5.2, -0.4], [[0, 1, 0.1], [0, 0, -1]], () => k.lamp(0, 0, 'nav', { program: 'life', color: 'red', r: 0.6, power: 1.0, radius: 18 })); for (const s of [-1, 1]) spike(k, [s * 3.0, 3.6, -1.6], [s * 5.4, 8.0, -4.6], 1.8, 1.4, 'hull', 1.15);
  }

  // ================================================================ small craft and lamps that no plan names (sf_station_life.js moves them); noses to -z
  function lifeboat(k) {
    k.on([0, 0, 1.8], '-z', () => k.lathe([[0, 0], [0.95, 0.12], [1.15, 0.7], [1.15, 2.5], [0.8, 3.3], [0, 3.7]], { seg: 14, smooth: true }, 'line')); k.on([0, 0, 1.75], '+z', () => { k.lathe([[0.5, 0], [0.7, 0.5], [0.6, 0.5], [0.4, 0.05], [0, 0.05]], { seg: 12 }, 'dark'); });
    k.on([0, 0, -0.2], '-z', () => k.lathe([[1.17, -0.3], [1.2, -0.2], [1.2, 0.2], [1.17, 0.3]], { seg: 14 }, 'hull')); for (const s of [-1, 1]) k.on([s * 1.12, 0.15, -0.9], s > 0 ? '+x' : '-x', () => k.window(0, 0, 0.6, 0.5, { rooms: 1 }));
  }
  function buoy(k) {
    turned(k, [[0, -2.0], [0.2, -1.9], [0.75, -0.6], [0.8, 0.1], [0.35, 0.8]], { seg: 10 }, 'hull'); turned(k, [[0.82, -0.35], [0.84, -0.1]], { seg: 10 }, 'line'); turned(k, [[0.4, 0.8], [0.4, 1.4], [0, 1.6]], { seg: 8 }, 'light'); for (const s of [-1, 1]) { k.box(s > 0 ? 0.7 : -2.4, -0.05, -0.5, s > 0 ? 2.4 : -0.7, 0.05, 0.5, 'hull2'); }
  }
  // the enemy's tender: a beetle of iron with two claws and one eye
  function tender(k) {
    const q = (z, w, lo, hi) => [[-w * 0.6, lo, z], [w * 0.6, lo, z], [w, (lo + hi) / 2, z], [w * 0.5, hi, z], [-w * 0.5, hi, z], [-w, (lo + hi) / 2, z]]; loft(k, [q(-2.6, 0.9, 0.9, 1.9), q(-0.8, 1.7, 0.4, 2.7), q(1.8, 1.5, 0.5, 2.6), q(3.2, 0.7, 1.0, 2.0)], (i, s) => ({ size: 1.8, mat: i === 3 ? 'band' : i & 1 ? 'hull2' : 'hull', mix: { vent: 0.1, bay: 0.1 } }), 3);
    for (const s of [-1, 1]) { k.beam([s * 1.4, 1.3, -0.6], [s * 2.7, 1.0, -2.4], 0.5, 0.6, 'iron'); spike(k, [s * 2.7, 1.0, -2.2], [s * 1.0, 0.8, -4.6], 0.7, 0.9, 'hull', 1.3); spike(k, [s * 1.2, 2.2, 1.0], [s * 2.2, 3.6, 2.4], 0.9, 0.7, 'hull', 1.2); }
    k.on([0, 1.5, -2.6], '-z', () => k.lamp(0, 0, 'nav', { program: 'life', color: 'red', r: 0.42, power: 0.8, radius: 14 })); k.on([0, 1.5, 3.2], '+z', () => k.lathe([[0.5, 0], [0.75, 0.6], [0.6, 0.6], [0.4, 0.1], [0, 0.1]], { seg: 12 }, 'dark'));
  }

  // ================================================================ the floating guns
  // Boxes: 32 x 32 x 16, the middle at y 0. One sees from afar what it is: light = two wings, medium = a cross, heavy = a wheel of armour; guns have barrels and red lines,
  // missiles have tubes and amber ones. A dead one has no light left. base = what stands, top = what follows its target (barrels to +z)
  // Each kind has a sign of light that one reads from above among the rocks: light = a bar, medium = a cross, heavy = a ring of embers with lamps that run round it
  const GUNS = { look: { base: 'foe', hull: [0.385, 0.350, 0.335], hull2: [0.215, 0.198, 0.200], dark: [0.095, 0.088, 0.094], band: [0.40, 0.030, 0.022] }, age: 0.45 }, PLATE = { size: 2.6, mix: { vent: 0.05, bay: 0.04, hatch: 0.05 } }, PLATE2 = { size: 2.6, mat: 'hull2', mix: { vent: 0.08, bay: 0.08 } };
  const SAMS = Object.assign({}, GUNS.look, { band: [0.56, 0.27, 0.020] });      // (missiles: amber plates, guns: red ones)
  // solar cells on a frame: from x0 to x1, z0 to z1 at height y, n fields
  function cells(k, x0, z0, x1, z1, y, n, tone) {
    k.box(x0, y - 0.14, z0, x1, y - 0.05, z1, 'hull2'); for (let i = 0; i < n; i++) { const a = x0 + (x1 - x0) * i / n + 0.12, b = x0 + (x1 - x0) * (i + 1) / n - 0.12; own(k, tone || [0.10, 0.028, 0.035], 0.16, 14, 0, 0.7); k.box(a, y - 0.05, z0 + 0.12, b, y + 0.03, z1 - 0.12); if (k.see(0.1)) { k.mat('steel', 0.8); const m = Math.max(2, Math.round((z1 - z0) / 1.6)); for (let q = 1; q < m; q++) { const z = z0 + (z1 - z0) * q / m; k.box(a, y + 0.03, z - 0.025, b, y + 0.055, z + 0.025, null, '+y'); } k.box((a + b) / 2 - 0.03, y + 0.03, z0 + 0.12, (a + b) / 2 + 0.03, y + 0.06, z1 - 0.12, null, '+y'); } }
    k.mat('iron'); for (const z of [z0, z1]) k.box(x0, y - 0.2, z - 0.1, x1, y + 0.08, z + 0.1); for (const x of [x0, x1]) k.box(x - 0.1, y - 0.2, z0, x + 0.1, y + 0.08, z1);
  }
  // a pod with a nozzle below and one above that keep the thing in its place: length h round y
  function pod(k, x, y, z, r, h, c) { k.on([x, y, z], '+y', () => { k.lathe([[r * 0.7, -h / 2], [r, -h / 2 + r * 0.5], [r, h / 2 - r * 0.5], [r * 0.7, h / 2]], { seg: 16 }, 'hull'); k.lathe([[r * 1.02, -h * 0.12], [r * 1.08, -h * 0.08], [r * 1.08, h * 0.08], [r * 1.02, h * 0.12]], { seg: 16 }, 'band'); k.mb.push().translate(0, 0, h / 2); k.bell(0, 0, r * 0.62, r * 1.0, { flat: false, glow: c }); k.mb.pop(); }); k.on([x, y - h / 2, z], '-y', () => k.bell(0, 0, r * 0.62, r * 1.0, { flat: false, glow: c })); }
  const line = (k, r, y, w, c, seg) => { k.mb.lamp = SF.lamp('life', 0); turned(k, [[r, y - w / 2], [r + 0.04, y - w * 0.3], [r + 0.04, y + w * 0.3], [r, y + w / 2]], { seg: seg || 28 }, c); k.mb.lamp = 0; };
  const barrels = (k, L) => { for (const [x, y, z, r, l, c] of L) k.on([x, y, z], '+z', () => { k.lathe([[r * 1.5, 0], [r * 1.5, l * 0.18], [r, l * 0.22], [r, l * 0.78], [r * 1.45, l * 0.82], [r * 1.45, l * 0.97], [r * 0.9, l], [r * 0.62, l], [r * 0.62, l * 0.84], [0, l * 0.84]], { seg: 14 }, 'steel', 0.85); for (const q of [0.34, 0.48, 0.62]) k.lathe([[r * 1.02, l * q], [r * 1.28, l * q + 0.06], [r * 1.28, l * q + 0.26], [r * 1.02, l * q + 0.32]], { seg: 14 }, c); }); };
  // a block of tubes that looks to +z and up by `tilt`, nx x ny of them, each with its missile
  function tubes(k, x, y, z, nx, ny, r, L, tilt) {
    k.mb.push().translate(x, y, z).rotateX(-tilt); const p = r * 2.5, w = nx * p, h = ny * p; k.block(-w / 2, -h / 2, -L * 0.55, w / 2, h / 2, L * 0.38, { size: 2.2, trim: 0.18, faces: '+x-x+y-y-z' }); k.on([0, 0, L * 0.38], '+z', () => { for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { k.mb.push().translate((i - (nx - 1) / 2) * p, (j - (ny - 1) / 2) * p, 0); k.lathe([[r * 1.24, -0.2], [r * 1.24, 0.35], [r, 0.5], [r, -L * 0.5]], { seg: 16 }, 'dark'); k.lathe([[r * 0.8, -L * 0.5], [r * 0.8, -r * 0.35]], { seg: 14 }, 'steel', 1.15); k.lathe([[r * 0.8, -r * 0.35], [r * 0.66, 0.4], [0, 1.3]], { seg: 14, smooth: true }, [0.80, 0.30, 0.05]); k.mb.pop(); } k.mat('dark'); k.quad([-w / 2, -h / 2, -0.05], [w / 2, -h / 2, -0.05], [w / 2, h / 2, -0.05], [-w / 2, h / 2, -0.05]); });
    for (const s of [-1, 1]) k.on([s * w / 2, 0, -L * 0.1], s > 0 ? '+x' : '-x', () => { k.stripes(0, -h / 2 + 0.2, L * 0.7, 0.4); k.strip(0, h * 0.22, L * 0.6, 0.22, 'amber', { program: 'life', power: 0.5, radius: 10 }); }); k.mb.pop();
  }
  // a line of light along a beam; embers in a ring between two radii, seen from above and from below, with a grille over them
  const trace = (k, a, b, w, c) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; k.on([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [[0, 1, 0], d], () => k.strip(0, 0, w, Math.hypot(...d), c, { program: c === 'amber' ? 'breathe' : 'life', power: 0.7, radius: 14 })); };
  function embers(k, r0, r1, y, c, n) {
    const up = () => { k.mb.lamp = SF.lamp(c === 'amber' ? 'breathe' : 'life', 0); own(k, c === 'amber' ? [1.0, 0.42, 0.05] : [1.0, 0.10, 0.02], 0.5, 0, 0.95); }; up(); turned(k, [[r1, y], [r0, y]], { seg: 32 }); up(); turned(k, [[r0, y - 0.4], [r1, y - 0.4]], { seg: 32 }); k.mb.lamp = 0;
    if (k.see(0.5)) for (let i = 0; i < n; i++) k.at(0, 0, 0, i / n * TAU, () => { k.box(-0.16, y, r0, 0.16, y + 0.4, r1, 'dark'); k.box(-0.16, y - 0.8, r0, 0.16, y - 0.4, r1, 'dark'); });
  }
  const PLATFORM = {
    // two wings and a slim body: the light ones
    light(k, c, foe) {
      oct(k, [2.6, 0.9, -4.2], [4.4, 1.6, -1.6], PLATE2); oct(k, [4.4, 1.6, -1.6], [4.4, 1.6, 0.8], PLATE); oct(k, [4.4, 1.6, 0.8], [3.4, 1.2, 1.8], PLATE2); octCap(k, 3.4, 1.2, 1.8, true, PLATE2); octCap(k, 2.6, 0.9, -4.2, false, PLATE2); for (let i = 0; i < 8; i++) octWall(k, 4.4, 1.6, i, -0.4, () => k.strip(0, 0, octW(4.4, 1.6, i) - 0.7, 0.3, c, { program: 'life', power: i & 1 ? 0 : 0.6, radius: 12 }));
      for (const s of [-1, 1]) {
        k.beam([s * 4.2, 0, 0], [s * 15.8, 1.0, 0], 0.5, 0.7, 'iron'); k.mb.push().translate(s * 4, 0.2, 0).rotateZ(s * 0.07); const a = s > 0 ? 1.4 : -11.9, b = s > 0 ? 11.9 : -1.4; cells(k, a, -7.6, b, -0.7, 0.1, 3); cells(k, a, 0.7, b, 7.6, 0.1, 3); k.slab(a, 0.05, -0.62, b, 0.5, 0.62, 0.1, 'band'); trace(k, [a + 0.3, 0.52, 0], [b - 0.2, 0.52, 0], 0.5, c); for (const z of [-7.8, 7.8]) k.box(a, -0.2, z - 0.2, b, 0.26, z + 0.2, 'band'); k.on([s * 11.95, 0, 0], s > 0 ? '+x' : '-x', () => k.lamp(0, 0, 'nav', { program: 'life', color: c, r: 0.42, power: 0.7, radius: 14 })); k.mb.pop();
        k.truss([0, -0.8, s * 4], [0, -0.8, s * 13.4], 1.0, 'iron'); pod(k, 0, -0.8, s * 14.2, 1.5, 5.6, c); k.pipe([[0.8, 0, s * 4.2], [0.8, 0, s * 12.8]], 0.12);
      }
      k.tube([0, -4.2, 0], [0, -7.2, 0], 0.5, 0.24, 8, 'iron'); k.on([0, -7.2, 0], '-y', () => k.lamp(0, 0, 'nav', { program: 'life', color: c, r: 0.4, power: 0.8, radius: 14 })); k.at(1.6, 1.8, -1.6, 0, () => k.mast(0, 0, 0, 4.2)); if (foe) k.at(-1.6, 1.8, -1.8, 0, () => k.dish(0, 0, 0, 0.9));
    },
    // four arms in a cross with a pod at each end, cells between two of them
    medium(k, c) {
      oct(k, [4.2, 1.6, -5.4], [6.6, 2.6, -2.4], PLATE2); oct(k, [6.6, 2.6, -2.4], [6.6, 2.6, 1.6], PLATE); oct(k, [6.6, 2.6, 1.6], [5.0, 2.0, 3.0], PLATE2); octCap(k, 5.0, 2.0, 3.0, true, PLATE2); octCap(k, 4.2, 1.6, -5.4, false, PLATE2); for (let i = 0; i < 8; i++) octWall(k, 6.6, 2.6, i, -0.4, () => { k.strip(0, 0.9, octW(6.6, 2.6, i) - 0.8, 0.34, c, { program: 'life', power: i & 1 ? 0 : 0.8, radius: 14 }); if (!(i & 1)) k.greebles(-3, -1.8, 6, 2.0, { n: 0.9, h: 0.5 }); });
      for (let i = 0; i < 4; i++) k.at(0, 0, 0, (i + 0.5) * Math.PI / 2, () => { const w = [[-1.5, -1.9, 6], [1.5, -1.9, 6], [1.5, 1.0, 6], [-1.5, 1.0, 6]], e = [[-0.9, -1.2, 18.4], [0.9, -1.2, 18.4], [0.9, 0.6, 18.4], [-0.9, 0.6, 18.4]]; loft(k, [w, e], PLATE, 2); pod(k, 0, -0.3, 18.6, 1.9, 9.0, c); k.on([0, -0.3, 20.5], '+z', () => k.lamp(0, 0, 'nav', { program: 'life', color: c, r: 0.42, power: 0.7, radius: 14 })); k.on([0, 0.9, 12], [[0, 1, 0.03], [0, 0, -1]], () => k.stripes(0, -3, 1.6, 0.5)); k.slab(-0.7, 0.6, 7.4, 0.7, 1.25, 16.4, 0.12, 'band'); trace(k, [0, 1.27, 7.7], [0, 1.27, 16.1], 0.5, c); });
      for (const s of [-1, 1]) { cells(k, s > 0 ? 7.0 : -15.6, -6.4, s > 0 ? 15.6 : -7.0, 6.4, -0.6, 3); k.beam([s * 6.4, -1.0, 0], [s * 15.6, -1.0, 0], 0.5, 0.7, 'iron'); }
    },
    // a wheel of armour round a hot drum: the heavy ones
    heavy(k, c) {
      const n = 8, T = Math.tan(Math.PI / n); for (let i = 0; i < n; i++) k.at(0, 0, 0, i / n * TAU, () => {
        const q = (z, y, s, g) => [s * (z * T - g), y, z], R = [[15.4, -3.6], [16.0, -1.8], [16.0, 1.8], [15.2, 3.8], [11.6, 3.2], [11.6, -3.0]], g = 0.35; for (let j = 0; j < 6; j++) { const a = R[j], b = R[(j + 1) % 6]; k.skin(q(a[0], a[1], -1, g), q(a[0], a[1], 1, g), q(b[0], b[1], 1, g), q(b[0], b[1], -1, g), j === 1 ? (i & 1 ? Object.assign({}, PLATE, { mat: 'band' }) : PLATE) : j === 4 ? PLATE2 : j === 2 && i & 1 ? { size: 2.6, mat: 'band' } : { size: 3 }); } k.mat('hull2', 0.8); for (const s of [-1, 1]) { const P0 = R.map((p) => q(p[0], p[1], s, g)); for (let j = 1; j < 5; j++) s > 0 ? k.mb.addTriangle(P0[0], P0[j + 1], P0[j]) : k.mb.addTriangle(P0[0], P0[j], P0[j + 1]); }
        k.on([0, 0, 16.0], '+z', () => { if (i & 1) { k.greebles(-3.6, -1.3, 7.2, 2.6, { n: 0.8, h: 0.4 }); k.lamp(0, 0, 'nav', { program: 'life', color: c, r: 0.5, power: 1.0, radius: 18, out: 0.4 }); } else { k.strip(0, 0, 8.4, 0.5, c, { program: 'life', power: 0.9, radius: 16 }); k.stripes(0, -1.5, 8, 0.4); } }); k.on([0, 3.5, 13.4], [[0, 1, 0.16], [0, 0, -1]], () => (i & 1 ? k.vent(0, 0, 5, 1.8, { mat: 'dark' }) : k.hatch(-2, 0, 1.8, 1.8).pad(2.2, 0, 3.0, 1.8)));
        if (!(i & 1)) { loft(k, [[[-1.7, -2.2, 7], [1.7, -2.2, 7], [1.7, 1.4, 7], [-1.7, 1.4, 7]], [[-1.7, -1.8, 11.8], [1.7, -1.8, 11.8], [1.7, 1.6, 11.8], [-1.7, 1.6, 11.8]]], PLATE2); k.pipe([[2.3, -0.6, 7.2], [2.3, -0.6, 11.6]], 0.3); } else k.pipe([[0, 0.4, 7.4], [0, 0.4, 11.6]], 0.45, { mat: 'steel' });
      });
      embers(k, 7.5, 11.5, -1.5, c, 16); for (let i = 0; i < 16; i++) k.on(P(15.1, i / 16 * TAU, 3.9), '+y', () => k.lamp(0, 0, 'nav', { program: 'chase', phase: i / 16, color: c, r: 0.26, power: i % 4 ? 0 : 0.6, radius: 14 }));
      turned(k, [[4.6, -7.0], [6.6, -5.6], [7.4, -3.4]], { seg: 28 }, 'hull2'); turned(k, [[7.4, -3.4], [7.4, 2.4], [5.8, 3.8]], { seg: 28 }, 'hull'); turned(k, [[5.8, 3.8], [0, 3.8]], { seg: 28 }, 'hull2'); for (const y of [-2.2, 1.2]) line(k, 7.42, y, 0.5, c); for (let i = 0; i < 12; i++) k.at(0, 0, 0, i / 12 * TAU, () => k.slab(-0.4, -3.2, 7.3, 0.4, 2.2, 8.0, 0.1, 'dark'));
      for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2; k.on([Math.sin(a) * 4.0, -6.0, Math.cos(a) * 4.0], '-y', () => k.bell(0, 0, 1.3, 1.9, { flat: true, glow: c })); } for (let i = 0; i < 4; i++) k._note(P(12, (i + 0.5) * Math.PI / 2, 5), c, 1.0, 22, SF.lamp('life', 0));
    },
  };
  const gun = (fn) => () => { const mb = new SF.MeshBuilder(); fn(SF.kit(mb, { look: GUNS.look, seed: 19, age: GUNS.age })); return mb; }, B = SF.buildingModels = SF.buildingModels || {};
  Object.assign(B, {
    SP_GUNL: gun((k) => PLATFORM.light(k, 'red', true)), SP_GUNM: gun((k) => { PLATFORM.medium(k, 'red'); }), SP_GUNH: gun((k) => PLATFORM.heavy(k, 'red')), SP_SAML: gun((k) => k.with({ look: SAMS }, () => PLATFORM.light(k, 'amber'))), SP_SAMM: gun((k) => k.with({ look: SAMS }, () => PLATFORM.medium(k, 'amber'))), SP_SAMH: gun((k) => k.with({ look: SAMS }, () => PLATFORM.heavy(k, 'amber'))),
    SP_GUNL_TOP: gun((k) => { turned(k, [[2.6, 1.8], [2.6, 2.4], [2.2, 3.0]], { seg: 20 }, 'dark'); loft(k, [[[-1.0, 2.8, -2.4], [1.0, 2.8, -2.4], [0.8, 4.6, -2.4], [-0.8, 4.6, -2.4]], [[-1.7, 2.6, 0], [1.7, 2.6, 0], [1.3, 5.6, 0], [-1.3, 5.6, 0]], [[-1.3, 2.9, 2.4], [1.3, 2.9, 2.4], [1.0, 4.9, 2.4], [-1.0, 4.9, 2.4]]], PLATE, 3); barrels(k, [[-0.62, 3.9, 2.3, 0.26, 8.6, 'red'], [0.62, 3.9, 2.3, 0.26, 8.6, 'red']]); k.on([0, 5.4, 0.6], [[0, 1, 0.25], [0, 0, -1]], () => k.lamp(0, 0, 'nav', { program: 'life', color: 'red', r: 0.3, power: 0.6 })); }),
    SP_GUNM_TOP: gun((k) => { for (const u of [1, -1]) { const y = (v) => (u > 0 ? v : -v - 2.4), box = (z, w0, w1, a, b) => { const q = [[-w0, y(a), z], [w0, y(a), z], [w1, y(b), z], [-w1, y(b), z]]; return u > 0 ? q : q.reverse(); }; turned(k, u > 0 ? [[3.4, 3.0], [3.4, 3.7], [2.8, 4.2]] : [[2.8, -6.6], [3.4, -6.1], [3.4, -5.4]], { seg: 20 }, 'dark'); loft(k, [box(-3.2, 1.4, 1.1, 4.2, 5.8), box(-0.4, 2.5, 1.8, 3.9, 7.4), box(2.8, 2.0, 1.4, 4.1, 6.6)], PLATE, 3); barrels(k, [[-1.05, y(5.4), 2.7, 0.36, 9.4, 'red'], [1.05, y(5.4), 2.7, 0.36, 9.4, 'red']]); } k.on([0, 7.3, 0.4], [[0, 1, 0.25], [0, 0, -1]], () => k.lamp(0, 0, 'nav', { program: 'life', color: 'red', r: 0.36, power: 0.7 })); }),
    SP_GUNH_TOP: gun((k) => { turned(k, [[5.4, 3.8], [5.4, 4.6], [4.6, 5.2]], { seg: 28 }, 'dark'); line(k, 5.42, 4.2, 0.3, 'red'); loft(k, [[[-2.2, 5.0, -5.0], [2.2, 5.0, -5.0], [1.7, 7.4, -5.0], [-1.7, 7.4, -5.0]], [[-4.4, 4.7, -1.2], [4.4, 4.7, -1.2], [3.2, 9.4, -1.2], [-3.2, 9.4, -1.2]], [[-3.9, 4.8, 2.6], [3.9, 4.8, 2.6], [2.9, 8.8, 2.6], [-2.9, 8.8, 2.6]], [[-3.0, 5.2, 4.4], [3.0, 5.2, 4.4], [2.4, 7.8, 4.4], [-2.4, 7.8, 4.4]]], PLATE, 3); barrels(k, [[-2.1, 5.9, 4.2, 0.46, 11.0, 'red'], [2.1, 5.9, 4.2, 0.46, 11.0, 'red'], [-1.2, 7.3, 4.0, 0.40, 9.6, 'red'], [1.2, 7.3, 4.0, 0.40, 9.6, 'red']]); for (const s of [-1, 1]) { k.slab(s > 0 ? 3.7 : -5.3, 5.2, -3.6, s > 0 ? 5.3 : -3.7, 8.2, 1.8, 0.3, 'hull', 1.1); k.on([s * 5.3, 6.7, -0.9], s > 0 ? '+x' : '-x', () => k.strip(0, 0, 4.2, 0.34, 'red', { program: 'life', power: 0.7, radius: 12 })); } k.on([0, 9.4, -1.0], '+y', () => { k.lamp(0, 0, 'nav', { program: 'life', color: 'red', r: 0.5, power: 1.0, radius: 18 }); }); k.slab(-2.3, 8.7, -1.0, 2.3, 9.7, 2.0, 0.2, 'band'); for (const s of [-1, 1]) trace(k, [s * 1.7, 9.72, -0.9], [s * 1.7, 9.72, 1.9], 0.34, 'red'); }),
    SP_SAML_TOP: gun((k) => { turned(k, [[2.6, 1.8], [2.6, 2.4], [1.4, 3.4]], { seg: 20 }, 'dark'); for (const s of [-1, 1]) k.slab(s > 0 ? 2.5 : -3.1, 2.2, -1.2, s > 0 ? 3.1 : -2.5, 5.6, 1.2, 0.12, 'iron'); tubes(k, 0, 4.9, 0, 2, 2, 0.95, 7.6, 0.42); }),
    SP_SAMM_TOP: gun((k) => { turned(k, [[3.4, 3.0], [3.4, 3.7], [2.0, 4.4]], { seg: 20 }, 'dark'); k.slab(-1.3, 4.0, -1.6, 1.3, 7.8, 1.6, 0.2, 'hull'); k.beam([-3.2, 5.8, 0], [3.2, 5.8, 0], 1.2, 1.2, 'iron'); for (const s of [-1, 1]) tubes(k, s * 4.5, 6.0, 0, 2, 3, 0.86, 8.4, 0.38); k.radar(0, 7.8, 0, 3.6); }),
    SP_SAMH_TOP: gun((k) => { turned(k, [[5.4, 3.8], [5.4, 4.6], [4.0, 5.2]], { seg: 28 }, 'dark'); line(k, 5.42, 4.2, 0.3, 'amber'); k.slab(-1.8, 5.0, -3.4, 1.8, 10.6, 1.8, 0.3, 'hull'); k.beam([-4.4, 7.4, -0.4], [4.4, 7.4, -0.4], 1.8, 1.8, 'iron'); for (const s of [-1, 1]) tubes(k, s * 5.4, 7.7, -0.4, 2, 2, 1.36, 11.4, 0.34); k.on([0, 7.6, 1.8], '+z', () => { k.pad(0, 1.0, 3.2, 3.2, { mat: 'dark', h: 0.5 }); k.mb.push().translate(0, 1.0, 0.5); k.lathe([[1.4, 0], [1.4, 0.3], [1.1, 0.4]], { seg: 24 }, 'iron'); k.lathe([[1.1, 0.2], [0, 0.2]], { seg: 24 }, 'glass'); k.lamp(0, 0, 'nav', { program: 'life', color: 'amber', r: 0.4, power: 1.0, radius: 18, out: 0.2 }); k.mb.pop(); }); }),
  });
  SF.MODELS = SF.MODELS || {}; for (const g of ['GUNL', 'GUNM', 'GUNH', 'SAML', 'SAMM', 'SAMH']) SF.MODELS['SP_' + g] = { parts: [{ build: 'SP_' + g, args: [] }, { build: 'SP_' + g + '_TOP', args: [], aim: true }], space: true };
  if (SF.SET_MODEL) SF.SET_MODEL.SPACE = [null, 'SP_GUNL', 'SP_GUNM', 'SP_GUNH', 'SP_SAML', 'SP_SAMM', 'SP_SAMH'];

  // ================================================================ the plans
  const ringPlan = []; ['homes', 'green', 'homes', 'works', 'homes', 'green', 'homes', 'green', 'homes', 'works', 'homes', 'green'].forEach((p, i) => ringPlan.push({ part: p, yaw: i * 30 * D, turn: 0.014, group: i < 6 ? 3 : 4, breaks: [0.78, 0.30, undefined, 0.62, 0.90, undefined, 0.50, undefined, 0.70, undefined, 0.38, 0.86][i] }));
  const four = (part, group, breaks, from) => [0, 1, 2, 3].map((i) => ({ part, yaw: (i + (from || 0)) * Math.PI / 2, group, breaks: breaks && breaks[i] }));
  const corners = (part, breaks) => [0, 1, 2, 3].map((i) => { const a = (i + 0.5) * Math.PI / 2; return { part, at: [Math.sin(a) * 24.9, 0, Math.cos(a) * 24.9], yaw: a, group: 1, breaks: breaks[i] }; });      // (the four towers of the keep)
  SF.STATIONS = {
    HAVEN: {
      side: 1, look: { base: 'friend', hull: [0.555, 0.535, 0.485], hull2: [0.305, 0.325, 0.345], dark: [0.13, 0.15, 0.17], band: [0.035, 0.205, 0.235], line: [0.70, 0.24, 0.035], window: [1.0, 0.80, 0.52] }, age: 0.25,
      parts: { homes: (k, b) => ringPiece(k, 'homes', b), green: (k, b) => ringPiece(k, 'green', b), works: (k, b) => ringPiece(k, 'works', b), hubA: (k, b) => hubPiece(k, 'a', b), hubB: (k, b) => hubPiece(k, 'b', b), neck, keep, tower, mast, arm, dock, mount, turret },
      plan: [...ringPlan, ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ part: i & 1 ? 'hubB' : 'hubA', yaw: i * 45 * D + 22.5 * D, group: 0 })), { part: 'neck', group: 1 }, { part: 'keep', group: 1 }, ...corners('tower', [0.42, 0.74, undefined, 0.58]), { part: 'mast', group: 2 }, ...four('arm', 2, [0.55, undefined, 0.80, 0.34]),
        { part: 'dock', yaw: 0, group: 0, breaks: 0.66 }, { part: 'dock', yaw: Math.PI, group: 0 }, { part: 'mount', yaw: Math.PI / 2, group: 0 }, { part: 'mount', yaw: -Math.PI / 2, group: 0 }, { part: 'turret', at: [71.9, 24.8, 0], yaw: Math.PI / 2, aim: true, group: 0 }, { part: 'turret', at: [-71.9, 24.8, 0], yaw: -Math.PI / 2, aim: true, group: 0 }],
      fleet: { ferry: 3, buoy: 8, pod: 10 }, torn: ['homes', 'green', 'works', 'hubA', 'hubB', 'keep', 'mast'], core: { kind: 'column', r: 5.0, y0: -11, y1: 13.6 },
    },
    LAB: {
      side: 1, look: { base: 'friend', hull: [0.555, 0.565, 0.55], hull2: [0.285, 0.325, 0.325], dark: [0.12, 0.15, 0.155], band: [0.02, 0.27, 0.135], line: [0.16, 0.56, 0.20], window: [0.86, 1.0, 0.80] }, age: 0.18,
      parts: { homes: (k, b) => ringPiece(k, 'homes', b), green: (k, b) => ringPiece(k, 'green', b), hubA: (k, b) => hubPiece(k, 'a', b), hubB: (k, b) => hubPiece(k, 'b', b), neck, keep, vat, mast, sea: (k, b) => flask(k, 'sea', b), leaf: (k, b) => flask(k, 'leaf', b), fire: (k, b) => flask(k, 'fire', b), star: (k, b) => flask(k, 'star', b), dock, mount, turret },
      fleet: { ferry: 3, buoy: 8, pod: 10 }, torn: ['homes', 'green', 'hubA', 'hubB', 'keep', 'mast'], core: { kind: 'column', r: 5.0, y0: -11, y1: 13.6 },
    },
    THORN: {
      side: 0, look: { base: 'foe', hull: [0.150, 0.136, 0.150], hull2: [0.088, 0.081, 0.092], dark: [0.055, 0.050, 0.058], band: [0.34, 0.022, 0.018], window: [1.0, 0.30, 0.12] }, age: 0.55,
      parts: { shieldA: (k) => shield(k, 'a'), shieldB: (k) => shield(k, 'b'), blade, tongue, fang, claw: (k, b) => k.with({ seed: 9 }, () => { k.mb.push().translate(0, 3, 0).rotateZ(Math.PI); fang(k, b); k.mb.pop(); }), gear, heartWell, donjon, spur, spire, horn, cannon },
      plan: [...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ part: i & 1 ? 'shieldB' : 'shieldA', yaw: i * 45 * D, group: 0 })), ...four('blade', 3, [0.44, 0.78, undefined, 0.62]).map((q, i) => Object.assign(q, { group: i < 2 ? 3 : 4 })), { part: 'tongue', yaw: 0, group: 3 }, { part: 'tongue', yaw: Math.PI, group: 4 },
        ...four('fang', 1, [undefined, 0.70, undefined, 0.52], 0.5), ...four('claw', 1, [0.86, undefined, 0.60, undefined]), { part: 'gear', turn: -0.05, group: 1 }, { part: 'heartWell', group: 0 }, { part: 'donjon', group: 1 }, ...four('spur', 1, [undefined, 0.36, 0.82, undefined], 0.5), { part: 'spire', group: 2 }, ...four('horn', 2, [0.90, 0.30, undefined, 0.66]),
        { part: 'cannon', at: [71.9, 24.6, 0], yaw: Math.PI / 2, aim: true, group: 0 }, { part: 'cannon', at: [-71.9, 24.6, 0], yaw: -Math.PI / 2, aim: true, group: 0 }],
      fleet: { tender: 3 }, core: { kind: 'ball', r: 9.2, y: 3.6 },
    },
  };
  // gone: the share lost at which a torn piece breaks off for good (sf_station_end.js); torn: pieces that have a torn form only for the end
  for (const [n, L] of [['HAVEN', { 1: 0.68, 10: 0.80 }], ['THORN', {}]]) SF.STATIONS[n].plan.forEach((q, i) => { if (L[i]) q.gone = L[i]; });
  // a laboratory stands like a harbour, but its ring is all homes and green, its towers and the ends of its mast are glass
  { const H = SF.STATIONS.HAVEN, F = ['sea', 'leaf', 'fire', 'star']; let n = 0; SF.STATIONS.LAB.plan = H.plan.map((q) => (q.part === 'works' ? Object.assign({}, q, { part: 'green' }) : q.part === 'tower' ? Object.assign({}, q, { part: 'vat' }) : q.part === 'arm' ? Object.assign({}, q, { part: F[n++] }) : q)); }
  // whose station it is; one of ours that the mission wants to live (kill 2, 3: sf_goal.js calls it LAB) is a laboratory
  { const F = SF.STATIONS, fly = (k) => ferry(k, { fly: true }); Object.assign(F.HAVEN.parts, { ferry: fly, buoy, pod: lifeboat }); Object.assign(F.LAB.parts, { ferry: fly, buoy, pod: lifeboat }); F.THORN.parts.tender = tender; }
  SF.stationDesign = function (side) {
    if (side !== 1) return 'THORN'; const g = root.SF && root.SF.app && root.SF.app.game, M = g && g.mm && g.mission && g.mission.ships; return M && M.some((s) => s.type === 34 && s.side === 1 && (s.kill === 2 || s.kill === 3)) ? 'LAB' : 'HAVEN';
  };
  SF.buildStationPart = function (name, part, broken) { const S = SF.STATIONS[name], mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: S.look, seed: S.side ? 71 : 137, age: S.age }); S.parts[part](k, !!broken); return mb; };
  // all of it in one builder; the ring turns by a mover, as fast as the view turns its pieces
  SF.buildStation = function (name) {
    const S = SF.STATIONS[name], mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: S.look, seed: S.side ? 71 : 137, age: S.age });
    for (const q of S.plan) { const at = q.at || [0, 0, 0], draw = () => k.at(at[0], at[1], at[2], q.yaw || 0, () => S.parts[q.part](k, false)); if (!q.turn) { draw(); continue; } k.move({ kind: 'turn', at: [0, 0, 0], axis: [0, 1, 0], speed: q.turn, own: 0 }, () => { k.move = (o, fn) => { fn(k); return k; }; draw(); delete k.move; }); } return mb;      // (one mover for a vertex: what moves inside a turning piece stands still there)
  };
})(typeof window !== 'undefined' ? window : globalThis);
