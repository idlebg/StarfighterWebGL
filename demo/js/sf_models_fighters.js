// sf_models_fighters.js — the fighters of both sides, built from SF.craftKit. invented look, our own designs: nothing is taken from the original's meshes. What is the original's: the
// collision box, the gun points and the thruster points of each ships record (demo/data/graphics_<SET>.js ships[16..19]); every model fills exactly that box, with its barrels and
// nozzles on those points, so what you see is what a laser hits.
//
// OUTLINE FIRST. A pilot has a second and forty pixels to know what he sees. Whoever is ours is an aeroplane: long nose, wings swept back, two fins, white and blue, blue light. The enemy never
// is: dark iron and blood, ember light, and each box shape has one figure of its own, different from above and from behind (SF.fighterDesign picks it from the record):
//              from above                    from behind        where (type)
//   DART       a plain triangle              +  flat cross      Earth, Ice, Earth2 16
//   SICKLE     a crescent, tips ahead        a smile            Earth, Ice 17, Chemical 18
//   WASP       an X                          an X               Darkworld, Plastic 16, Earth2, Space 17, Warrior 18
//   PINCER     two claws round a needle      a flat dome        Space 16
//   HAMMER     a hammer: bar, long shaft     T with two pods    Earth, Ice, Darkworld 18, Warrior 17, Chemical 19
//   MANTA      a ray, tips trailing          an arch            Chemical, Darkworld, Plastic 17, Space 19
//   VULTURE    wings swept ahead             an M               Earth2, Space 18
//   TALON      an H with a needle            |-o-|              Chemical 16, Warrior 19
//   BASTION    three hulls                   a U                Warrior 16
//   BAT        short and wide, torn hem      a flat V           Earth, Ice 19        } the records of the original's own wingmen: an
//   LANCE      a long arrow                  a tall cross       Earth2, Death, Plastic 19 } enemy flies them only in a battle of one's own
//   SWIFT      every record, when a friend flies it: the aeroplane, as long and as wide as the record says
//
// Frame: 16 model units a cell, drawn at half of it (scene units); X to the right, Y up, the nose looks to -Z; a model-frame point (lx, ly, lz) of the record is (-lx, lz, -ly) * 16 here.
// Parts: hull, wingL, wingR, tail, nose fly off on their own when the fighter breaks up (sf_fighter_view.js). SF.buildFighterParts(rec, side) builds at the level of now (SF.atLevel):
// 0 ULTRA close, 1 HIGH close, 2 middle, 3 far.
(function (root) {
  'use strict';
  const SF = root.SF, U = 16, P24 = 16777216, PARTS = ['hull', 'wingL', 'wingR', 'tail', 'nose'], UP = [0, 1, 0], DOWN = [0, -1, 0];
  SF.FIGHTER_PARTS = PARTS;
  SF.FIGHTER_LIGHT = { 0: [1.0, 0.36, 0.07], 1: [0.12, 0.48, 1.0] };      // the light of the flames by side
  const { unit, lerp, go, track, sub } = SF.craftKit.v, on = SF.craftKit.on, SIDES = [[-1, 'wingL'], [1, 'wingR']];

  // ---- paint. The enemy: a strong warm colour over dark iron, a mark in a third; a friend: white, azure, a thin orange line
  const IRON = { base: 'foe', dark: [0.075, 0.072, 0.080], steel: [0.44, 0.42, 0.41], iron: [0.25, 0.24, 0.25] }, paint = (hull, hull2, band, line) => Object.assign({}, IRON, { hull, hull2, band, line });
  const RED = [0.60, 0.055, 0.045], BLOOD = [0.42, 0.035, 0.035], COAL = [0.135, 0.125, 0.140], BONE = [0.74, 0.66, 0.52], AMBER = [0.86, 0.47, 0.06], RUST = [0.62, 0.23, 0.07], GREY = [0.33, 0.32, 0.345], BRONZE = [0.44, 0.27, 0.12];
  const LOOK = {
    DART: paint(RED, COAL, COAL, BONE), SICKLE: paint([0.19, 0.175, 0.195], COAL, RED, BONE), WASP: paint(AMBER, [0.115, 0.10, 0.10], [0.115, 0.10, 0.10], RED), PINCER: paint([0.52, 0.05, 0.05], COAL, AMBER, BONE),
    HAMMER: paint(GREY, [0.17, 0.165, 0.18], RED, BONE), MANTA: paint([0.25, 0.115, 0.165], [0.13, 0.085, 0.11], RED, BONE), VULTURE: paint(BRONZE, [0.14, 0.115, 0.11], RED, BONE), TALON: paint(RUST, COAL, BONE, BONE),
    BASTION: paint([0.40, 0.26, 0.15], [0.17, 0.145, 0.135], RED, AMBER), BAT: paint([0.36, 0.05, 0.075], COAL, RED, BONE), LANCE: paint([0.27, 0.255, 0.275], COAL, RED, BONE),
  };
  const WINGMAN = { base: 'friend', hull: [0.83, 0.845, 0.86], hull2: [0.085, 0.235, 0.47], band: [0.045, 0.295, 0.68], line: [0.93, 0.42, 0.07], dark: [0.12, 0.14, 0.17], steel: [0.66, 0.68, 0.70], iron: [0.36, 0.38, 0.41] };

  // ---- shapes. A wing from its plan: [x, front edge, back edge, height, half thickness] of the right side, s = -1: the left one. A fin between two points: [0..1, front, back, half thickness]
  const plan = (s, K) => { const T = track(K); return (x) => { const [a, b, y, t] = T(x), e = 0.02, dy = (T(x + e)[2] - T(x - e)[2]) / (2 * e); return { a: [s * x, y, a], b: [s * x, y, b], t, up: unit([-s * dy, 1, 0]) }; }; };
  const fin = (p0, p1, K) => { const T = track(K), d = unit([p1[0] - p0[0], p1[1] - p0[1], 0]), up = [d[1], -d[0], 0]; return (h) => { const [a, b, t] = T(h), x = p0[0] + (p1[0] - p0[0]) * h, y = p0[1] + (p1[1] - p0[1]) * h; return { a: [x, y, a], b: [x, y, b], t, up }; }; };
  const top = (S) => (c, q) => on(S, q, c), under = (S) => (c, q) => on(S, q, -c);
  const A14 = [0, '26', 52, '72', 90, '118', 148, 180, 212, '242', 270, '288', 308, '334'];      // round a body: text only close by
  // a gun on its point, in a pod that ends in or on the wing (y1: height of the wing there, z1: where the pod ends)
  function gunPod(C, g, r, l, z1, o) {
    o = o || {}; const [x, y, z] = g; C.gun(x, y, z, l, r * 0.42); C.pod(x, y, [[z + l * 0.55, r * 0.55, r * 0.55, 2.4], [z + l * 0.9, r, r, 2.6], [z + l * 0.9 + (z1 - z - l * 0.9) * 0.66, r * 0.95, r * 0.95, 2.6], [z1, r * 0.30, r * 0.30, 2]], { seg: 10, front: 'iron', back: 'dark', paint: o.paint || ((a, q) => ['hull2', 1]) });
    if (o.wing !== undefined && Math.abs(o.wing - y) > r * 0.8) C.box(x - r * 0.32, Math.min(y, o.wing), z + l * 1.05, x + r * 0.32, Math.max(y, o.wing), z1 - (z1 - z) * 0.22, 'dark');
  }

  const DESIGN = {
    // ---- the triangle: one straight line from the nose to each tip, a black spine, a small fin above and one below
    DART(C, c, G, E, N) {
      const e = E[0], B = C.body([[-5.55, 0.10, 0.07, 0, -0.07], [-4.6, 0.40, 0.25, 0, -0.21], [-3.0, 0.78, 0.44, 0.02, -0.34], [-1.0, 1.00, 0.52, 0.03, -0.42], [0.5, 0.95, 0.50, 0.03, -0.42], [1.25, 0.70, 0.52, 0, -0.52]], { up: [1, 1.1], down: [0.75, 0.8] });
      const P = (a, z) => (z < -4.6 ? ['line', 0.9] : a > 90 && a < 270 ? ['hull2', 0.9] : ['hull2', 1]);
      C.to('nose').shell(B.at, A14, [-5.55, -4.6, '-3.8', -3.0], { edges: [90, 270], paint: P, joints: [['z', -4.6]] }).gunNose(N, -5.45, 0.075);
      C.canopy([[-3.95, 0.13, 0.36], [-3.2, 0.33, 0.66], [-2.5, 0.37, 0.76], [-1.75, 0.29, 0.70], [-0.7, 0.10, 0.56]], B.deck, { hood: -1.75, fairing: ['hull2', 0.9] });
      C.to('hull').shell(B.at, A14, [-3.0, '-2.0', -1.0, 0.5], { edges: [90, 270], paint: P, joints: [['z', -1.0, 90, 270], ['a', 148, -3, 0.5], ['a', 212, -3, 0.5]] });
      C.lost(B.face, UP, -0.42, -0.55, 0.42, 0.35, 0, 'hull2');
      C.to('tail').shell(B.at, A14, [0.5, 1.25], { edges: [90, 270], paint: () => ['dark', 1] }).close().nozzle(e[0], e[1], c.z1, 0.47, { l: 0.80 });
      for (const d of [1, -1]) { const S = fin([0, 0.36 * d, 0], [0, d > 0 ? c.y1 : c.y0, 0], [[0, -0.9, 1.75, 0.085], [1, 0.85, 1.95, 0.035]]); C.wing(S, [0, 1], { paint: (h, q) => ['line', 0.95] }); }
      for (const [s, w] of SIDES) {
        C.to(w); const S = plan(s, [[0.55, -3.95, 1.25, 0.03, 0.21], [2.2, -2.02, 1.50, 0.02, 0.16], [3.9, -0.03, 1.80, 0, 0.09], [c.W, 1.26, c.z1, 0, 0.04]]), g = G[s < 0 ? 0 : 1];
        C.wing(S, [0.55, 1.45, 2.2, '3.0', 3.9, '4.75', c.W], { sharp: true, flaps: [{ q: [1.45, 3.75], h: C.hinge('elevon', S, 1.45, 3.75, 'both'), m: 'hull2' }], paint: (x, q) => (x > 3.9 ? ['hull2', 1] : q < 0 ? ['hull', 0.72] : ['hull', 1]) });
        C.edgeLight(S, 1.4, 4.8); C.lamp(s * (c.W - 0.10), 0, 1.72, 0.11);
        C.pod(s * 0.95, -0.33, [[-2.35, 0.32, 0.24, 3.2], [-1.6, 0.36, 0.28, 3], [0.4, 0.20, 0.20, 2.4]], { mouth: 0.8, lip: 'line', back: 'dark', seg: 10, paint: () => ['hull2', 0.95] });
        gunPod(C, g, 0.25, 0.9, 1.35);
      }
    },
    // ---- the crescent: a slim body far behind, wings that run out, up and forward into two claws
    SICKLE(C, c, G, E, N) {
      const e = E[0], B = C.body([[-5.55, 0.10, 0.07, 0, -0.07], [-4.3, 0.42, 0.30, 0, -0.22], [-2.4, 0.70, 0.50, 0.03, -0.34], [-0.2, 0.80, 0.56, 0.04, -0.40], [2.0, 0.66, 0.46, 0.03, -0.40], [3.2, 0.50, 0.44, 0, -0.44]], { up: [1, 1], down: [0.75, 0.8] });
      const P = (a, z) => (z < -4.3 ? ['band', 1] : z > 2.0 ? ['dark', 1] : Math.min(a, 360 - a) < 27 && z > -0.2 ? ['band', 1] : a > 118 && a < 242 ? ['hull2', 0.9] : ['hull', 1]);
      C.to('nose').shell(B.at, A14, [-5.55, -4.3, '-3.3', -2.4], { edges: [90, 270], paint: P, joints: [['z', -4.3]] }).gunNose(N, -5.45, 0.075);
      C.canopy([[-3.7, 0.14, 0.38], [-2.9, 0.33, 0.70], [-2.1, 0.37, 0.82], [-1.3, 0.29, 0.76], [-0.2, 0.10, 0.60]], B.deck, { hood: -1.3 });
      C.to('hull').shell(B.at, A14, [-2.4, '-1.3', -0.2, 2.0], { edges: [90, 270], paint: P, joints: [['z', -0.2, 90, 270], ['a', 26, -0.2, 2], ['a', 334, -0.2, 2]] });
      C.pod(0, -0.30, [[-2.3, 0.46, 0.17, 4], [-1.2, 0.50, 0.19, 4], [1.6, 0.30, 0.16, 3]], { mouth: 0.8, lip: 'band', back: 'dark', seg: 12, paint: () => ['hull2', 1] }); C.lost(B.face, UP, -0.38, 0.35, 0.38, 1.35, 0, 'hull');
      C.to('tail').shell(B.at, A14, [2.0, '2.6', 3.2], { edges: [90, 270], paint: P }).close().nozzle(e[0], e[1], c.z1, 0.42, { l: 0.85 });
      for (const [s, w] of SIDES) {
        C.to(w); const g = G[s < 0 ? 0 : 1], K = [0.45, 1.2, 2.1, 3.0, 3.8, 4.45, 4.85, c.W].map((x) => { const u = x / 5; return [x, 1.35 - 5.0 * Math.pow(u, 2.7), 3.45 - 6.9 * Math.pow(u, 2.9), -0.22 + (c.y1 + 0.20) * Math.pow(u, 2.2), 0.20 - 0.17 * u]; }), S = plan(s, K);
        C.wing(S, [0.45, 1.2, 2.1, 2.9, '3.1', 3.8, 4.45, '4.85', c.W], { sharp: true, tip: false, flaps: [{ q: [1.2, 2.9], h: C.hinge('elevon', S, 1.2, 2.9, 'both') }], paint: (x, q) => (C.near && x > 2.9 && x < 3.1 ? ['line', 1] : x > 2.95 ? ['band', q < 0 ? 0.8 : 1] : q < 0 ? ['hull2', 0.9] : ['hull', 1]) });
        C.edgeLight(S, 1.0, 4.9);
        C.lamp(s * 4.42, S(4.42).a[1] + 0.10, S(4.42).b[2] - 0.10, 0.10); gunPod(C, g, 0.24, 0.8, 1.75);
      }
    },
    // ---- the X: two wings back and up, two ahead and down, a striped body with a waist
    WASP(C, c, G, E, N) {
      const e = E[0], y = e[1], B = C.body([[-5.55, 0.12, y + 0.08, y, y - 0.08], [-4.7, 0.46, y + 0.30, y, y - 0.28], [-3.5, 0.66, y + 0.46, y, y - 0.46], [-2.35, 0.50, y + 0.40, y, y - 0.38], [-1.5, 0.80, y + 0.62, y, y - 0.62], [-0.4, 0.95, y + 0.74, y, y - 0.78], [0.7, 0.80, y + 0.62, y, y - 0.68], [1.25, 0.62, y + 0.55, y, y - 0.55]], { up: [0.9, 0.95], down: [0.9, 0.9] });
      const stripe = [-1.5, -0.95, -0.4, 0.15, 0.7], P = (a, z) => (z < -4.7 ? ['band', 1] : z > 0.7 ? ['hull2', 1] : z > -2.35 && z < -1.5 ? ['hull2', 1] : z >= -1.5 ? (stripe.filter((v) => v < z).length & 1 ? ['hull', 1] : ['hull2', 1]) : a > 118 && a < 242 ? ['hull', 0.7] : ['hull', 1]);
      C.to('nose').shell(B.at, A14, [-5.55, -4.7, '-4.1', -3.5, '-2.9', -2.35], { edges: [90, 270], paint: P, joints: [['z', -4.7]] }).gunNose(N, -5.45, 0.080);
      C.canopy([[-4.75, 0.14, y + 0.30], [-4.1, 0.38, y + 0.64], [-3.4, 0.44, y + 0.78], [-2.75, 0.34, y + 0.70], [-2.05, 0.12, y + 0.42]], B.deck, { hood: -2.75, fairing: ['hull2', 0.9] });
      C.to('hull').shell(B.at, A14, [-2.35, -1.5, -0.95, -0.4, 0.15, 0.7], { edges: [90, 270], paint: P }); C.lost(B.face, UP, -0.36, -0.36, 0.36, 0.12, 0, 'hull2');
      C.to('tail').shell(B.at, A14, [0.7, 1.25], { edges: [90, 270], paint: P }).close().nozzle(e[0], y, c.z1, 0.50, { l: c.z1 - 1.05 });
      for (const [s, w] of SIDES) {
        C.to(w); const g = G[s < 0 ? 0 : 1], U_ = plan(s, [[0.5, -1.15, 1.10, y + 0.30, 0.16], [2.25, g[2] + 0.55, 1.45, g[1] - 0.02, 0.12], [3.3, 0.72, 1.72, c.y1 - 0.13, 0.08], [c.W, 1.25, c.z1 - 0.12, c.y1 - 0.04, 0.035]]), D = plan(s, [[0.4, -2.35, -0.25, y - 0.22, 0.15], [2.25, -3.05, -1.55, -0.36, 0.10], [3.3, -3.55, -2.45, -0.60, 0.07], [c.W, -4.05, -3.30, c.y0 + 0.04, 0.03]]);
        const Q = [0.5, 1.2, 2.25, 3.3, c.W], W = (x, q) => (x > 3.3 ? ['band', 1] : q < 0 ? ['hull2', 1] : x > 2.25 ? ['hull', 1] : x < 1.2 ? ['hull2', 1] : ['hull', 1]);
        C.wing(U_, Q, { sharp: true, flaps: [{ q: [1.2, 3.3], h: C.hinge('elevon', U_, 1.2, 3.3, 'both'), m: 'hull2' }], paint: W }).edgeLight(U_, 1.1, 3.4); C.wing(D, [0.4, 1.2, 2.25, 3.3, c.W], { sharp: true, paint: W }).edgeLight(D, 1.1, 3.4);
        C.lamp(s * (c.W - 0.10), c.y1 - 0.05, c.z1 - 0.30, 0.10); C.lamp(s * (c.W - 0.10), c.y0 + 0.06, -3.6, 0.09); gunPod(C, g, 0.25, 0.70, Math.min(g[2] + 2.3, c.z1 - 0.15));
      }
    },
    // ---- the claws: a flat shell, two arms that reach round and ahead, the long needle between them
    PINCER(C, c, G, E, N) {
      const e = E[0], y = 0.42, B = C.body([[-2.75, 0.20, y + 0.10, y, y - 0.12], [-2.2, 0.52, y + 0.26, y, y - 0.26], [-1.2, 0.86, y + 0.42, y, y - 0.36], [0.0, 1.02, c.y1 - 0.06, y, 0.02], [0.9, 0.86, y + 0.44, y, 0.03], [1.35, 0.62, y + 0.30, y - 0.04, 0.02]], { up: [0.85, 1], down: [0.7, 0.8] });
      const P = (a, z) => (z < -2.2 ? ['band', 1] : a > 118 && a < 242 ? ['hull2', 0.9] : Math.min(a, 360 - a) < 27 ? ['hull2', 1] : ['hull', 1]);
      C.to('nose').shell(B.at, A14, [-2.75, -2.2, '-1.7', -1.2], { edges: [90, 270], paint: P }).gun(N[0], N[1] + 0.10, N[2], 1.7, 0.075); C.pod(0, 0.10, [[-3.1, 0.15, 0.10, 3], [-2.5, 0.20, 0.10, 3], [-1.0, 0.18, 0.09, 3]], { front: 'iron', seg: 8, paint: () => ['hull2', 1] });
      C.canopy([[-2.3, 0.12, y + 0.26], [-1.75, 0.32, y + 0.50], [-1.1, 0.38, c.y1], [-0.55, 0.28, c.y1 - 0.02], [0.3, 0.10, c.y1 - 0.13]], B.deck, { hood: -0.55, fairing: ['hull2', 1] });
      C.to('hull').shell(B.at, A14, [-1.2, '-0.6', 0.0, 0.9], { edges: [90, 270], paint: P, joints: [['a', 26, -1.2, 0.9], ['a', 334, -1.2, 0.9]] });
      C.to('tail').shell(B.at, A14, [0.9, 1.35], { edges: [90, 270], paint: () => ['dark', 1] }).close().nozzle(e[0], e[1] + 0.06, c.z1, 0.34, { l: 0.75, sy: 0.86 });
      for (const [s, w] of SIDES) {
        C.to(w); const g = G[s < 0 ? 0 : 1], R = Math.PI / 180, at = track([[0, 1.45, 0.30, 1.30, 0.16], [0.18, 2.75, -0.05, 1.02, 0.17], [0.42, 3.55, -1.05, 0.95, 0.15], [0.64, 3.42, -2.25, 0.72, 0.12], [0.84, 2.72, -3.35, 0.44, 0.08], [1, 1.75, -4.0, 0.03, 0.03]]);      // along the arm: its middle (x, z), width, half thickness
        const S = (q) => { const [x, z, b, t] = at(q), e_ = 0.01, u = at(Math.max(0, q - e_)), v = at(Math.min(1, q + e_)), d = unit([v[0] - u[0], 0, v[1] - u[1]]), n = [-d[2], 0, d[0]], h = 0.30 + 0.18 * Math.sin(Math.min(1, q * 1.4) * Math.PI) - 0.12 * q; return { a: [s * (x + n[0] * -b * 0.5), h, z + n[2] * -b * 0.5], b: [s * (x + n[0] * b * 0.5), h, z + n[2] * b * 0.5], t, up: UP }; };
        C.wing(S, [0, '0.09', 0.18, '0.30', 0.42, '0.53', 0.64, '0.74', 0.84, 1], { tip: false, root: true, paint: (q, v) => (q > 0.64 ? ['band', v < 0 ? 0.8 : 1] : v < 0 ? ['hull2', 0.9] : q < 0.18 ? ['hull2', 1] : ['hull', 1]) }).edgeLight(S, 0.2, 0.9);
        C.lamp(s * (c.W - 0.12), 0.40, -1.0, 0.10); C.gun(g[0], g[1] + 0.09, g[2], 1.2, 0.09); C.pod(g[0], 0.14, [[g[2] + 0.45, 0.13, 0.12, 3], [g[2] + 0.8, 0.24, 0.17, 3], [g[2] + 1.9, 0.18, 0.13, 3]], { seg: 8, front: 'iron', back: 'dark', paint: () => ['hull2', 1] });
        const f = plan(s, [[0.55, 0.75, 1.55, 0.34, 0.09], [1.9, 0.80, 1.75, 0.34, 0.05]]); C.wing(f, [0.55, 1.9], { flaps: [{ q: [0.75, 1.8], h: C.hinge('elevon', f, 0.75, 1.8, 'both') }], paint: () => ['hull2', 1] });
      }
    },
    // ---- the hammer: a bar across the nose, a long square shaft, straight wings with a gun at each end, one tall fin
    HAMMER(C, c, G, E, N) {
      const e = E[0], B = C.body([[-9.35, 0.42, 0.34, 0.05, -0.30], [-8.5, 0.72, 0.52, 0.05, -0.50], [-6.4, 0.88, 0.80, 0.08, -0.70], [-3.4, 1.22, 1.20, 0.10, -0.98], [0.6, 1.45, 1.32, 0.10, -1.10], [4.4, 1.28, 1.10, 0.08, -1.00], [6.7, 0.98, 0.95, 0.02, -0.92]], { up: [0.62, 0.72], down: [0.55, 0.62] });
      const P = (a, z) => (z < -8.5 ? ['band', 1] : z > 4.4 ? ['hull2', 1] : z > -3.4 && z < -2.2 ? ['band', 1] : a > 118 && a < 242 ? ['hull2', 0.95] : Math.min(a, 360 - a) < 27 && z > 0.6 ? ['hull2', 1] : ['hull', 1]);
      C.to('nose').shell(B.at, A14, [-9.35, -8.5, '-7.4', -6.4, '-4.9', -3.4], { edges: [90, 270], paint: P, joints: [['z', -8.5], ['z', -6.4]] }).close('iron', 0.8, true).gunNose(N, -9.3, 0.13);
      C.canopy([[-7.7, 0.18, 0.64], [-6.7, 0.42, 1.12], [-5.7, 0.50, 1.34], [-4.5, 0.42, 1.36], [-2.6, 0.18, 1.22]], B.deck, { hood: -4.5, fairing: ['hull2', 1], pilot: -5.6 });
      C.to('hull').shell(B.at, A14, [-3.4, -2.2, '-0.8', 0.6, '2.5', 4.4], { edges: [90, 270], paint: P, joints: [['z', 0.6, 90, 270], ['a', 26, 0.6, 4.4], ['a', 334, 0.6, 4.4], ['z', -2.2, 270, 90]] }); C.lost(B.face, UP, -0.62, 1.2, 0.62, 3.0, 0, 'hull2');
      C.pod(0, -1.05, [[-2.6, 0.50, 0.30, 4], [-1.6, 0.66, 0.42, 4], [3.2, 0.62, 0.42, 4], [4.6, 0.34, 0.20, 3]], { front: 'dark', back: 'dark', seg: 12, joints: [-1.6], paint: (a, z) => (z < -1.6 ? ['band', 1] : ['hull2', 0.9]) });
      C.to('tail').shell(B.at, A14, [4.4, '5.6', 6.7], { edges: [90, 270], paint: P, joints: [['z', 4.4]] }).close().nozzle(e[0], e[1], e[2], 0.78, { l: 1.45 });
      const F = fin([0, 0.8, 0], [0, c.y1, 0], [[0, 2.6, 7.2, 0.17], [0.5, 4.9, 8.1, 0.11], [1, 6.9, c.z1, 0.05]]); C.wing(F, [0, 0.5, 1], { flaps: [{ q: [0.12, 0.92], h: C.hinge('rudder', F, 0.12, 0.92, 'yaw') }], paint: (h) => (h > 0.5 ? ['band', 1] : ['hull', 1]) }).edgeLight(F, 0, 1, 0.24);
      for (const [s, w] of SIDES) {
        const g = G[s < 0 ? 0 : 1], bar = plan(s, [[0.3, -9.25, -7.25, 0, 0.17], [2.75, -8.95, -7.55, 0, 0.12]]); C.to('nose').wing(bar, [0.3, 1.2, 2.75], { sharp: true, flaps: [{ q: [1.2, 2.6], h: C.hinge('canard', bar, 1.2, 2.6, 'pitch') }], paint: (x) => (x > 1.2 ? ['band', 1] : ['hull2', 1]) }); C.pod(s * 2.80, 0, [[-9.7, 0.06, 0.06, 2], [-9.1, 0.17, 0.17, 2], [-7.5, 0.15, 0.15, 2], [-6.9, 0.03, 0.03, 2]], { seg: 8, paint: () => ['hull2', 1] });
        C.to(w); const S = plan(s, [[1.0, -3.0, 2.3, 0.10, 0.34], [3.4, -2.7, 1.8, 0.24, 0.26], [6.1, -2.3, 1.3, g[1] - 0.10, 0.18]]); C.wing(S, [1.0, 2.6, 3.4, 4.6, 6.1], { sharp: true, tip: false, flaps: [{ q: [1.4, 3.4], h: C.hinge('flap', S, 1.4, 3.4, 'pitch'), m: 'hull2' }, { q: [3.4, 5.9], h: C.hinge('aileron', S, 3.4, 5.9, 'roll') }], paint: (x, q) => (x > 3.4 && x < 4.6 ? ['band', q < 0 ? 0.8 : 1] : q < 0 ? ['hull2', 1] : ['hull', 1]) }).edgeLight(S, 2.6, 6.1, 0.22);
        const r = Math.min(c.W - Math.abs(g[0]), 0.6); C.pod(g[0], g[1], [[-3.7, r * 0.56, r * 0.6, 3], [-3.0, r, r * 1.12, 3.4], [1.8, r, r * 1.12, 3.4], [3.6, r * 0.45, r * 0.5, 2]], { front: 'iron', back: 'dark', seg: 12, joints: [-3.0, 1.8], paint: (a, z) => (z < -3.0 ? ['iron', 0.8] : z < 0 ? ['band', 1] : ['hull2', 1]) });
        C.gun(g[0], g[1], g[2], 1.6, 0.19); C.lamp(g[0], g[1], 3.62, 0.15); C.pod(s * 1.45, -0.10, [[-3.9, 0.42, 0.62, 4], [-2.6, 0.46, 0.66, 4], [2.6, 0.22, 0.40, 3]], { mouth: 1.4, lip: 'line', back: 'dark', seg: 12, paint: () => ['hull2', 1] });
        const t = plan(s, [[0.7, 5.6, 7.9, 0.05, 0.14], [3.3, 7.6, c.z1 - 0.05, -0.15, 0.05]]); C.to('tail').wing(t, [0.7, 3.3], { flaps: [{ q: [1.05, 3.1], h: C.hinge('tailplane', t, 1.05, 3.1, 'both') }], paint: () => ['hull', 0.95] });
      }
    },
    // ---- the ray: body and wings in one curve, horns beside the mouth, tips that hang down and trail behind
    MANTA(C, c, G, E, N) {
      const e = E[0], B = C.body([[-11.3, 0.13, 0.10, 0, -0.08], [-9.4, 0.72, 0.44, 0, -0.30], [-6.8, 1.45, 0.86, 0, -0.52], [-3.0, 2.15, 1.22, 0, -0.72], [0.4, 2.05, 1.16, 0, -0.78], [2.7, 1.25, 0.90, 0, -0.78]], { up: [1.05, 1.25], down: [0.8, 0.9] });
      const P = (a, z) => (z < -9.4 ? ['band', 1] : a > 90 && a < 270 ? ['band', 0.62] : Math.min(a, 360 - a) < 27 ? ['hull2', 1] : ['hull', 1]);
      C.to('nose').shell(B.at, A14, [-11.3, -9.4, '-8.1', -6.8], { edges: [90, 270], paint: P, joints: [['z', -9.4]] }).gunNose(N, -11.2, 0.12);
      C.canopy([[-8.9, 0.18, 0.55], [-7.8, 0.44, 1.02], [-6.6, 0.52, 1.30], [-5.3, 0.44, c.y1 - 0.12], [-2.6, 0.24, c.y1], [0.2, 0.10, 1.18]], B.deck, { hood: -5.3, fairing: ['hull2', 1], pilot: -6.5 });
      C.to('hull').shell(B.at, A14, [-6.8, '-4.9', -3.0, '-1.3', 0.4], { edges: [90, 270], paint: P, joints: [['a', 26, -6.8, 0.4], ['a', 334, -6.8, 0.4], ['z', -3.0, 90, 270]] });
      C.to('tail').shell(B.at, A14, [0.4, '1.6', 2.7], { edges: [90, 270], paint: () => ['hull2', 1] }).close().nozzle(e[0], e[1], e[2], 0.82, { l: 1.4 });
      for (const [s, w] of SIDES) {
        const g = G[s < 0 ? 0 : 1]; C.to(w); const yo = (x) => 0.12 - (0.12 - c.y0) * Math.pow(x / c.W, 2.3), K = [[0.9, -8.0, 2.6, 0.42], [2.0, -5.7, 2.5, 0.42], [3.6, -3.35, 2.45, 0.34], [5.5, -1.0, 3.05, 0.26], [7.1, 1.35, 4.1, 0.18], [8.5, 4.2, 5.9, 0.10], [c.W, 7.3, c.z1, 0.03]], S = plan(s, K.map((q) => [q[0], q[1], q[2], yo(q[0]), q[3]]));
        C.wing(S, [0.9, 2.0, '2.8', 3.6, '4.5', 5.5, 7.1, '7.8', 8.5, c.W], { sharp: true, tip: false, flaps: [{ q: [2.0, 5.5], h: C.hinge('elevon', S, 2.0, 5.5, 'both'), m: 'hull2' }], paint: (x, q) => (x > 7.1 ? ['band', q < 0 ? 0.8 : 1] : q < 0 ? ['band', 0.62] : ['hull', 1]) }).edgeLight(S, 2.0, 8.5, 0.22);
        for (let i = 0; i < 3; i++) { const u = 0.30 + i * 0.13; C.strip(top(S), UP, u, 2.55, u + 0.045, 3.6, 1, 2); C.strip(under(S), DOWN, u, 2.55, u + 0.045, 3.6, 1, 2); }      // the gills
        C.lamp(s * 8.9, yo(8.9), 6.3, 0.14); gunPod(C, g, 0.42, 1.3, 3.0, { wing: yo(5.5) });
        const h = plan(s, [[1.0, -8.6, -6.4, 0.02, 0.22], [1.75, -9.5, -7.5, 0.05, 0.16], [1.95, -10.6, -10.0, 0.08, 0.05]]); C.to('nose').wing(h, [1.0, 1.75, 1.95], { sharp: true, tip: false, paint: (x) => (x > 1.75 ? ['line', 1] : ['hull2', 1]) });
        C.to('tail'); const f = fin([s * 1.25, 0.55, 0], [s * 1.9, c.y1 * 0.96, 0], [[0, 0.0, 2.6, 0.12], [1, 2.2, 3.6, 0.04]]); C.wing(f, [0, 1], { flaps: [{ q: [0.1, 0.95], h: C.hinge('rudder' + s, f, 0.1, 0.95, 'yaw') }], paint: () => ['band', 1] });
      }
    },
    // ---- the vulture: a neck, wings that rise to a shoulder and fall to tips far ahead, a fan for a tail
    VULTURE(C, c, G, E, N) {
      const e = E[0], B = C.body([[-11.3, 0.12, 0.10, 0, -0.08], [-9.7, 0.55, 0.36, 0, -0.30], [-8.0, 0.80, 0.62, 0, -0.46], [-5.6, 0.86, 0.78, 0.04, -0.56], [-2.4, 1.45, 1.16, 0.06, -0.80], [0.8, 1.55, 1.12, 0.06, c.y0 + 0.02], [2.7, 1.12, 0.92, 0, -0.86]], { up: [0.95, 1], down: [0.75, 0.8] });
      const P = (a, z) => (z < -9.7 ? ['band', 1] : z > -5.6 && z < -4.7 ? ['line', 1] : z > 0.8 ? ['hull2', 1] : a > 118 && a < 242 ? ['hull2', 0.95] : ['hull', 1]);
      C.to('nose').shell(B.at, A14, [-11.3, -9.7, '-8.8', -8.0, '-6.8', -5.6], { edges: [90, 270], paint: P, joints: [['z', -9.7]] }).gunNose(N, -11.2, 0.12);
      C.canopy([[-9.2, 0.16, 0.44], [-8.3, 0.40, 0.98], [-7.3, 0.46, 1.22], [-6.2, 0.38, 1.16], [-4.6, 0.14, 0.84]], B.deck, { hood: -6.2, fairing: ['hull2', 1], pilot: -7.2 });
      C.to('hull').shell(B.at, A14, [-5.6, -4.7, '-3.5', -2.4, '-0.8', 0.8], { edges: [90, 270], paint: P, joints: [['a', 26, -2.4, 0.8], ['a', 334, -2.4, 0.8], ['z', -2.4, 90, 270]] }); C.lost(B.face, UP, -0.60, -1.6, 0.60, 0.2, 0, 'hull');
      C.to('tail').shell(B.at, A14, [0.8, '1.8', 2.7], { edges: [90, 270], paint: P }).close().nozzle(e[0], e[1], e[2], 0.80, { l: 1.35 });
      for (const [s, w] of SIDES) {
        const g = G[s < 0 ? 0 : 1], S = plan(s, [[0.9, -1.9, 3.0, 0.42, 0.34], [3.0, -2.55, 1.9, 1.15, 0.28], [5.5, -3.5, 0.3, c.y1 - 0.20, 0.20], [7.4, -5.1, -2.2, 0.95, 0.13], [c.W, -7.6, -6.2, c.y0 + 0.05, 0.04]]);
        C.to(w).wing(S, [0.9, '1.9', 3.0, '4.3', 5.5, '6.4', 7.4, '8.5', c.W], { sharp: true, flaps: [{ q: [1.9, 5.5], h: C.hinge('elevon', S, 1.9, 5.5, 'both') }], paint: (x, q) => (x > 7.4 ? ['band', q < 0 ? 0.8 : 1] : x > 5.5 ? ['hull2', 1] : q < 0 ? ['hull2', 1] : ['hull', 1]) }).edgeLight(S, 3.0, c.W - 0.8, 0.22);
        C.lamp(s * (c.W - 0.12), c.y0 + 0.14, -6.7, 0.14); gunPod(C, g, 0.40, 1.3, 1.0, { wing: c.y1 - 0.3, paint: (a, z) => (z < g[2] + 1.6 ? ['band', 1] : ['hull2', 1]) });
        C.pod(s * 1.35, -0.12, [[-3.4, 0.44, 0.46, 3.4], [-2.2, 0.48, 0.50, 3], [2.0, 0.24, 0.26, 2.4]], { mouth: 1.2, lip: 'line', back: 'dark', seg: 12, paint: () => ['hull2', 1] });
        C.to('tail'); for (let i = 0; i < 2; i++) { const t = plan(s, [[0.35 + i * 0.75, 1.9 - i * 0.1, 3.5, 0.10, 0.10], [1.0 + i * 1.55, 3.4 - i * 0.9, c.z1 - i * 0.55, 0.16 + i * 0.12, 0.04]]); C.wing(t, [0.35 + i * 0.75, 1.0 + i * 1.55], { sharp: true, paint: () => [i ? 'band' : 'hull', 1] }); }      // the fan
      }
    },
    // ---- the H: a gun and an engine at each side, joined by two bars, the pilot in a needle between them
    TALON(C, c, G, E, N) {
      const B = C.body([[-9.4, 0.10, 0.08, 0, -0.07], [-8.0, 0.46, 0.32, 0, -0.26], [-5.6, 0.86, 0.56, 0.02, -0.46], [-2.6, 1.12, 0.64, 0.03, -0.58], [0.2, 0.92, 0.52, 0.02, -0.52], [2.3, 0.34, 0.24, 0, -0.22]], { up: [0.95, 1], down: [0.75, 0.8] });
      const P = (a, z) => (z < -8.0 ? ['band', 1] : a > 118 && a < 242 ? ['hull2', 0.95] : z > 0.2 ? ['hull2', 1] : ['hull', 1]);
      C.to('nose').shell(B.at, A14, [-9.4, -8.0, '-6.8', -5.6], { edges: [90, 270], paint: P, joints: [['z', -8.0]] }).gunNose(N, -9.3, 0.10);
      C.canopy([[-7.4, 0.15, 0.40], [-6.5, 0.38, 0.80], [-5.5, 0.44, c.y1 - 0.02], [-4.4, 0.36, c.y1 - 0.06], [-2.6, 0.12, 0.62]], B.deck, { hood: -4.4, fairing: ['hull2', 1], pilot: -5.4 });
      C.to('hull').shell(B.at, A14, [-5.6, '-4.1', -2.6, '-1.2', 0.2], { edges: [90, 270], paint: P, joints: [['z', -2.6, 90, 270], ['a', 52, -2.6, 0.2], ['a', 308, -2.6, 0.2]] }); C.lost(B.face, UP, -0.46, -2.2, 0.46, -0.7, 0, 'hull2');
      C.to('tail').shell(B.at, A14, [0.2, 2.3], { edges: [90, 270], paint: P }).close();
      for (const [s, w] of SIDES) {
        C.to(w); const g = G[s < 0 ? 0 : 1], e = E[s < 0 ? 0 : 1], x = e[0], X = Math.abs(x), r = c.W - X, S = plan(s, [[0.7, -2.7, 0.7, 0.03, 0.22], [2.6, -2.9, -0.1, 0.05, 0.17], [X - 0.2, -4.2, -1.7, 0, 0.12]]), T_ = plan(s, [[0, 1.55, 2.75, 0.06, 0.10], [X - 0.2, 1.75, 3.05, 0, 0.08]]);
        C.wing(S, [0.7, 1.5, 2.6, 4.0, X - 0.2], { sharp: true, tip: false, flaps: [{ q: [1.5, 5.2], h: C.hinge('elevon', S, 1.5, 5.2, 'both'), m: 'hull2' }], paint: (q, v) => (q > 2.6 && q < 4.0 ? ['band', v < 0 ? 0.8 : 1] : v < 0 ? ['hull2', 1] : ['hull', 1]) }).edgeLight(S, 1.5, X, 0.20);
        C.pod(x, e[1], [[-4.9, r * 0.5, r * 0.6, 3], [-4.1, r * 0.92, r * 1.10, 3.2], [-1.6, r, r * 1.26, 3], [1.6, r, r * 1.26, 2.8], [2.9, r * 0.9, r * 1.02, 2]], { front: 'iron', seg: 12, joints: [-4.1, -1.6, 1.6], paint: (a, z) => (z < -4.1 ? ['band', 1] : z < -1.6 ? ['hull2', 1] : z > 1.6 ? ['iron', 0.8] : ['hull', a > 90 && a < 270 ? 0.75 : 1]) });
        C.gun(g[0], g[1], g[2], 1.5, 0.15); C.nozzle(x, e[1], e[2], r * 0.80, { l: 1.15 }); C.lamp(s * (c.W - 0.08), 0, 0.2, 0.11); C.strip((u, v) => [x + s * (r * 1.0) * Math.cos(u), r * 1.24 * Math.sin(u), v], [s, 0.3, 0], 0.16, -3.6, 0.46, 1.2, 1, 1);
        for (const d of [1, -1]) { const f = fin([x, 0.35 * d, 0], [x + s * 0.12, d > 0 ? c.y1 : c.y0, 0], [[0, 0.5, 3.3, 0.10], [1, 2.4, 3.9, 0.035]]); C.wing(f, [0, 1], d > 0 ? { flaps: [{ q: [0.15, 0.95], h: C.hinge('rudder' + s, f, 0.15, 0.95, 'yaw') }], paint: () => ['band', 1] } : { paint: () => ['hull2', 1] }); }
        C.to('tail').wing(T_, [0, 2.2, X - 0.2], { tip: false, flaps: [{ q: [0.35, 5.0], h: C.hinge('tailplane', T_, 0.35, 5.0, 'pitch') }], paint: () => ['hull2', 1] });
      }
    },
    // ---- the fortress: a keel full of armour, two raised hulls with a cannon ahead and an engine behind each
    BASTION(C, c, G, E, N) {
      const B = C.body([[-11.3, 0.34, 0.55, 0.05, -0.25], [-9.8, 1.10, 1.25, 0.35, -0.42], [-6.4, 2.15, 2.25, 0.70, c.y0], [-0.5, 2.70, 2.85, 0.90, c.y0], [5.5, 2.45, 2.65, 0.90, c.y0 + 0.05], [9.4, 1.50, 1.95, 0.90, 0.05]], { up: [0.62, 0.75], down: [0.6, 0.6] });
      const P = (a, z) => (z < -9.8 ? ['band', 1] : z > -6.4 && z < -4.9 ? ['band', 1] : z > 5.5 ? ['hull2', 1] : a > 118 && a < 242 ? ['hull2', 0.95] : Math.min(a, 360 - a) < 27 && z > -0.5 ? ['hull2', 1] : ['hull', 1]);
      C.to('nose').shell(B.at, A14, [-11.3, -9.8, '-8.2', -6.4], { edges: [90, 270], paint: P, joints: [['z', -9.8]] }).close('iron', 0.8, true).gunNose(N, -11.2, 0.20);
      C.canopy([[-9.3, 0.22, 1.36], [-8.2, 0.55, 2.10], [-7.0, 0.64, 2.62], [-5.6, 0.52, 2.86], [-2.6, 0.22, 2.74]], B.deck, { hood: -5.6, fairing: ['hull2', 1], pilot: -6.9 });
      C.to('hull').shell(B.at, A14, [-6.4, -4.9, '-2.7', -0.5, '2.5', 5.5], { edges: [90, 270], paint: P, joints: [['z', -0.5], ['a', 26, -0.5, 5.5], ['a', 334, -0.5, 5.5], ['z', -4.9, 270, 90]] }); C.lost(B.face, UP, -0.9, 2.9, 0.9, 5.0, 0, 'hull2');
      C.pod(0, 2.95, [[-0.4, 0.66, 0.34, 3], [0.2, 0.95, 0.46, 3], [1.6, 0.95, 0.46, 3], [2.4, 0.6, 0.30, 3]], { front: 'dark', back: 'dark', seg: 12, paint: () => ['band', 1] }); for (const q of [-0.3, 0.3]) C.k.tube([q, 3.05, 0], [q, 3.25, -2.3], 0.13, 0.10, 8, 'iron');      // a turret on the back (a shape only: the record has no gun there)
      C.to('tail').shell(B.at, A14, [5.5, '7.4', 9.4], { edges: [90, 270], paint: P, joints: [['z', 5.5]] }).close(); const F = fin([0, 1.9, 0], [0, 4.4, 0], [[0, 5.0, 9.2, 0.20], [1, 7.6, 10.2, 0.07]]); C.wing(F, [0, 0.55, 1], { flaps: [{ q: [0.1, 0.92], h: C.hinge('rudder', F, 0.1, 0.92, 'yaw') }], paint: (h) => (h > 0.55 ? ['band', 1] : ['hull', 1]) });
      for (const [s, w] of SIDES) {
        C.to(w); const g = G[s < 0 ? 0 : 1], e = E[s < 0 ? 0 : 1], x = e[0], y = e[1], r = c.W - Math.abs(x), S = plan(s, [[2.0, -4.6, 5.2, 1.0, 0.55], [4.6, -3.6, 4.4, 2.1, 0.42], [7.3, -2.6, 3.6, y - 0.25, 0.32]]);
        C.wing(S, [2.0, 3.3, 4.6, 6.0, 7.3], { sharp: true, tip: false, flaps: [{ q: [3.3, 6.6], h: C.hinge('elevon', S, 3.3, 6.6, 'both'), m: 'hull2' }], paint: (q, v) => (q > 4.6 && q < 6.0 ? ['band', v < 0 ? 0.8 : 1] : v < 0 ? ['hull2', 1] : ['hull', 1]) }).edgeLight(S, 3.3, 7.3, 0.26);
        C.pod(x, y, [[-9.6, r * 0.62, r * 0.72, 3], [-8.3, r * 0.94, r * 1.18, 3.4], [-3.2, r, r * 1.42, 3.2], [4.6, r, r * 1.46, 3], [9.6, r * 0.88, r * 1.10, 2.4], [10.6, r * 0.84, r * 0.95, 2]], { front: 'iron', seg: 14, joints: [-8.3, -3.2, 4.6, 9.6], paint: (a, z) => (z < -8.3 ? ['iron', 0.8] : z < -6.5 ? ['band', 1] : z > 9.6 ? ['iron', 0.8] : z > 4.6 ? ['hull2', 1] : ['hull', a > 90 && a < 270 ? 0.72 : 1]) });
        C.gun(g[0], g[1], g[2], 3.0, 0.34); C.nozzle(x, y, e[2], r * 0.78, { l: 1.5 }); C.lamp(s * (c.W - 0.06), y, -5.6, 0.17); C.strip((u, v) => [x + s * r * 1.0 * Math.cos(u), y + r * 1.45 * Math.sin(u), v], [s, 0.3, 0], 0.10, -3.0, 0.28, 4.4, 1, 1);
        const f = fin([x, y + 1.1, 0], [x + s * 0.15, c.y1, 0], [[0, 4.2, 10.0, 0.16], [1, 8.4, c.z1 - 0.05, 0.05]]); C.wing(f, [0, 1], { flaps: [{ q: [0.15, 0.95], h: C.hinge('fins' + s, f, 0.15, 0.95, 'yaw') }], paint: () => ['band', 1] }); const t = plan(s, [[1.0, 7.0, 9.9, 1.0, 0.16], [4.4, 9.4, 11.2, 0.75, 0.06]]); C.to('tail').wing(t, [1.0, 4.4], { flaps: [{ q: [1.7, 4.2], h: C.hinge('tailplane', t, 1.7, 4.2, 'pitch') }], paint: () => ['hull', 0.95] });
      }
    },
    // ---- the bat: short and wide, two engines side by side, a hem torn into points
    BAT(C, c, G, E, N) {
      const y = 0.1, B = C.body([[-4.6, 0.10, y + 0.08, y, y - 0.08], [-3.7, 0.46, y + 0.34, y, y - 0.26], [-2.3, 0.82, y + 0.62, y, y - 0.46], [-0.4, 1.0, y + 0.74, y, y - 0.60], [1.0, 0.72, y + 0.46, y, y - 0.44]], { up: [0.95, 1], down: [0.75, 0.8] });
      const P = (a, z) => (z < -3.7 ? ['band', 1] : a > 118 && a < 242 ? ['hull2', 0.95] : ['hull2', 1]);
      C.to('nose').shell(B.at, A14, [-4.6, -3.7, '-3.0', -2.3], { edges: [90, 270], paint: P, joints: [['z', -3.7]] }).gunNose([N[0], N[1] + 0.2, N[2]], -4.5, 0.075);
      C.canopy([[-3.5, 0.14, y + 0.40], [-2.8, 0.34, y + 0.82], [-2.1, 0.40, y + 1.0], [-1.4, 0.32, y + 0.94], [-0.2, 0.12, y + 0.72]], B.deck, { hood: -1.4, fairing: ['hull2', 1] });
      C.to('hull').shell(B.at, A14, [-2.3, '-1.3', -0.4], { edges: [90, 270], paint: P }); C.to('tail').shell(B.at, A14, [-0.4, 1.0], { edges: [90, 270], paint: P }).close();
      for (const [s, w] of SIDES) {
        const g = G[s < 0 ? 0 : 1], e = E[s < 0 ? 0 : 1], X = Math.abs(e[0]); C.to(w); const S = plan(s, [[0.6, -2.9, 0.9, y, 0.22], [2.4, -2.1, 0.5, y - 0.05, 0.18], [3.3, -1.75, 1.6, y + 0.1, 0.14], [4.1, -1.35, 0.55, y + 0.35, 0.12], [5.1, -0.75, 1.75, y + 0.8, 0.08], [5.7, -0.2, 0.95, y + 1.1, 0.06], [c.W, 0.9, c.z1 - 0.05, c.y1 - 0.15, 0.03]]);
        C.wing(S, [0.6, '1.5', 2.4, 3.3, 4.1, 5.1, 5.7, c.W], { sharp: true, tip: false, paint: (x, q) => (x > 5.1 ? ['band', 1] : q < 0 ? ['hull2', 1] : ['hull', 1]) }).edgeLight(S, 2.4, c.W - 0.5);
        C.pod(e[0], e[1], [[-2.1, 0.50, 0.40, 3.4], [-1.2, 0.56, 0.46, 3], [0.6, 0.54, 0.46, 2.6], [1.2, 0.48, 0.44, 2]], { mouth: 0.8, lip: 'band', fan: 'fan' + s, seg: 12, paint: (a, z) => (z > 0.6 ? ['iron', 0.8] : ['hull', 0.9]) }); C.nozzle(e[0], e[1], e[2], 0.40, { l: 0.9 }); C.lamp(s * (c.W - 0.12), c.y1 - 0.2, 1.4, 0.10); gunPod(C, g, 0.24, 0.8, 1.2, { wing: y + 0.5 });
        C.to('tail'); const f = fin([s * X, 0.4, 0], [s * (X + 0.45), c.y1, 0], [[0, -0.4, 1.4, 0.08], [1, 1.0, 1.95, 0.03]]); C.wing(f, [0, 1], { flaps: [{ q: [0.1, 0.95], h: C.hinge('rudder' + s, f, 0.1, 0.95, 'yaw') }], paint: () => ['band', 1] }); C.wing(fin([s * X, -0.35, 0], [s * (X + 0.2), c.y0, 0], [[0, 0, 1.4, 0.06], [1, 0.8, 1.7, 0.03]]), [0, 1], { paint: () => ['hull2', 1] });
      }
    },
    // ---- the lance: a long body between four wings that stand in a cross
    LANCE(C, c, G, E, N) {
      const e = E[0], y = e[1], W = c.W, B = C.body([[-15.3, 0.16, y + 0.14, y, y - 0.12], [-13.2, 0.72, y + 0.56, y, y - 0.46], [-9.4, 1.20, y + 1.06, y, y - 0.86], [-4.0, 1.55, y + 1.36, y, y - 1.20], [0.6, 1.45, y + 1.30, y, y - 1.25], [2.5, 1.05, y + 1.0, y, y - 1.0]], { up: [0.8, 0.85], down: [0.8, 0.85] });
      const P = (a, z) => (z < -13.2 ? ['band', 1] : z > -9.4 && z < -8.2 ? ['band', 1] : z > 0.6 ? ['hull2', 1] : a > 118 && a < 242 ? ['hull2', 1] : ['hull', 1]);
      C.to('nose').shell(B.at, A14, [-15.3, -13.2, '-11.3', -9.4], { edges: [90, 270], paint: P, joints: [['z', -13.2]] }).gunNose(N, -15.2, 0.15);
      C.canopy([[-12.6, 0.2, y + 0.72], [-11.5, 0.48, y + 1.34], [-10.3, 0.56, y + 1.62], [-9.0, 0.46, y + 1.60], [-6.6, 0.18, y + 1.26]], B.deck, { hood: -9.0, fairing: ['hull2', 1], pilot: -10.2 });
      C.to('hull').shell(B.at, A14, [-9.4, -8.2, '-6.1', -4.0, '-1.7', 0.6], { edges: [90, 270], paint: P, joints: [['z', -4.0], ['a', 52, -4.0, 0.6], ['a', 308, -4.0, 0.6]] }); C.lost(B.face, UP, -0.6, -6.6, 0.6, -4.6, 0, 'hull');
      C.to('tail').shell(B.at, A14, [0.6, 2.5], { edges: [90, 270], paint: P }).close().nozzle(e[0], y, e[2], 0.86, { l: 1.6 });
      for (const d of [1, -1]) { const F = fin([0, y + 0.8 * d, 0], [0, d > 0 ? c.y1 : c.y0, 0], [[0, -5.6, 1.6, 0.22], [0.55, -2.4, 2.6, 0.15], [1, 0.6, c.z1 - 0.1, 0.06]]); C.to('hull').wing(F, [0, 0.55, 1], { sharp: true, flaps: [{ q: [0.1, 0.92], h: C.hinge('rudder' + d, F, 0.1, 0.92, 'yaw') }], paint: (h) => (h > 0.55 ? ['band', 1] : ['hull', 1]) }).edgeLight(F, 0, 1, 0.24); }
      for (const [s, w] of SIDES) {
        C.to(w); const g = G[s < 0 ? 0 : 1], q = (v) => 1.0 + (W - 1.0) * v, S = plan(s, [[1.0, -6.4, 1.8, y, 0.32], [q(0.55), -2.6, 2.8, y, 0.20], [W, 1.2, c.z1, y, 0.06]]);
        C.wing(S, [1.0, q(0.28), q(0.55), q(0.78), W], { sharp: true, flaps: [{ q: [q(0.28), q(0.95)], h: C.hinge('elevon', S, q(0.28), q(0.95), 'both'), m: 'hull2' }], paint: (x, v) => (x > q(0.78) ? ['band', v < 0 ? 0.8 : 1] : v < 0 ? ['hull2', 1] : ['hull', 1]) }).edgeLight(S, q(0.28), W, 0.24);
        C.lamp(s * (W - 0.1), y, c.z1 - 1.2, 0.15); gunPod(C, g, 0.38, 1.6, g[2] + 5, { wing: y + 0.1 });
      }
    },
  };
  // ---- ours: an aeroplane, whatever the record says. Its fuselage carries one or two nozzles, or hangs between two when they stand far apart
  DESIGN.SWIFT = function (C, c, G, E, N) {
    const two = E.length > 1, far = two && Math.abs(E[1][0]) > c.W * 0.6, pair = two && !far, ez = E[0][2], ey = far ? Math.max(c.y0 + 0.4 * (c.y1 - c.y0), 0) : E[0][1], tail = far ? ez - (c.z1 - c.z0) * 0.10 : ez, L = tail - c.z0, H = c.y1 - c.y0;
    const R = Math.max(0.62, Math.min(L * 0.082, c.W * 0.21, H * 0.36)), Z = (u) => c.z0 + L * u, lo = Math.max(c.y0 - ey, -R * 0.62), Y = (v) => ey + v * R, Yn = (v, u) => N[1] + (ey - N[1]) * u + v * R, nl = Math.min(1.5 * R, L * 0.13), end = pair ? Z(0.94) : tail - nl * 0.9;
    const B = C.body([[Z(0.055), 0.10 * R, Yn(0.05, 0), Yn(0, 0), Yn(-0.07, 0)], [Z(0.16), 0.46 * R, Yn(0.36, 0.3), Yn(0.02, 0.3), Yn(-0.28, 0.3)], [Z(0.32), 0.78 * R, Yn(0.62, 0.8), Yn(0.05, 0.8), Yn(-0.46, 0.8)], [Z(0.52), 1.06 * R, Y(0.80), Y(0.06), ey + lo], [Z(0.78), 1.02 * R, Y(0.76), Y(0.05), ey + lo], [end, 0.86 * R, Y(0.62), Y(0), ey + lo * 0.9]], { up: [0.9, 0.95], down: [0.7, 0.7] });
    const P = (a, z) => (z < Z(0.16) ? ['hull2', 1] : a > 118 && a < 242 ? ['hull', 0.80] : ['hull', 1]);
    C.to('nose').shell(B.at, A14, [Z(0.055), Z(0.16), String(Z(0.24)), Z(0.32)], { edges: [90, 270], paint: P, joints: [['z', Z(0.16)]] }).gunNose(N, Z(0.06), 0.085 * R + 0.02);
    const cz = Z(0.20), cl = Math.min(3.4, L * 0.30), cw = Math.min(0.42, R * 0.52), ct = (z) => B.top(z) + Math.min(0.42, R * 0.36); C.canopy([[cz, cw * 0.35, B.top(cz) + 0.01], [cz + cl * 0.25, cw * 0.92, ct(cz + cl * 0.25)], [cz + cl * 0.48, cw, ct(cz + cl * 0.45) + 0.06], [cz + cl * 0.70, cw * 0.82, ct(cz + cl * 0.6)], [cz + cl * 1.25, cw * 0.30, B.top(cz + cl * 1.25) - 0.02]], B.deck, { hood: cz + cl * 0.70 });
    C.to('hull').shell(B.at, A14, [Z(0.32), String(Z(0.42)), Z(0.52), Z(0.78)], { edges: [90, 270], paint: P, joints: [['z', Z(0.52), 90, 270], ['a', 52, Z(0.52), Z(0.78)], ['a', 308, Z(0.52), Z(0.78)]] });
    C.lost(B.face, UP, -0.36 * R, Z(0.64), 0.36 * R, Z(0.76), 0, 'hull');
    C.to('tail').shell(B.at, A14, [Z(0.78), end], { edges: [90, 270], paint: () => ['iron', 0.9] }).close(); if (!two) C.nozzle(E[0][0], E[0][1], ez, R * 0.62, { l: nl });
    // engines: one in the tail with an intake at each wing root, two in nacelles beside the body, or two at the wing tips
    const ex = Math.abs(E[E.length - 1][0]), nr = pair ? Math.min(R * 0.86, ex - R * 0.75) : R * 0.42, nx = pair ? ex : R * 1.12, wy = Y(0.02), x0 = pair ? ex + nr * 0.75 : R * 0.8, fx = pair ? ex : R * 0.72, zt = c.z1;
    for (const [s, w] of SIDES) {
      C.to(w); const i = s < 0 ? 0 : 1, g = G[i], W = far ? ex - 0.2 : c.W, e = E[two ? i : 0], ch = far ? L * 0.30 : Math.min(L * 0.16, W * 0.26), xr = R * 0.7, q = (v) => x0 + (W - x0) * v, gx = Math.abs(g[0]), end_ = !far && gx > W * 0.85, high = !far && !end_ && g[1] - wy > 1.0, tz = far ? ez - 2.4 : end_ ? g[2] + 3.2 + ch * 1.5 : zt;
      const yT = far || end_ ? (far ? e : g)[1] : high ? g[1] + 0.25 : wy - Math.min(0.3, H * 0.06), S = plan(s, [[xr, Z(0.36), Z(0.84), wy, Math.min(0.42, 0.24 * R)], [q(0.30), Z(0.54), Z(0.84), high ? wy + (g[1] - wy) * 0.35 : wy + (yT - wy) * 0.3, 0.17 * R + 0.02], ...(high ? [[gx, tz - ch - (W - gx) * 1.15, tz - (W - gx) * 0.55, g[1] - 0.30, 0.10 * R]] : []), [W, tz - ch, tz, yT, 0.05]]);
      C.wing(S, [xr, q(0.30), String(q(0.45)), q(0.58), q(0.82), q(1)], { sharp: true, flaps: [{ q: [q(0.58), q(0.95)], h: C.hinge('aileron', S, q(0.58), q(0.95), 'roll') }, { q: [q(0.30), q(0.55)], h: C.hinge('flap', S, q(0.30), q(0.55), 'pitch') }], paint: (x, v) => (x > q(0.58) && x < q(0.82) ? ['band', v < 0 ? 0.85 : 1] : v < 0 ? ['hull', 0.82] : ['hull', 1]) });
      C.edgeLight(S, q(0.29), q(0.96)); if (!far) C.lamp(s * (W - 0.08), yT + 0.04, tz - ch * 0.4, 0.11);
      if (pair) { C.pod(s * ex, e[1], [[Z(0.36), nr * 0.86, nr * 0.80, 3.4], [Z(0.50), nr, nr * 0.94, 3], [Z(0.80), nr * 0.98, nr * 0.95, 2.4], [ez - nl * 0.9, nr * 0.86, nr * 0.86, 2]], { mouth: nr * 1.3, lip: 'band', fan: 'fan' + s, seg: 12, joints: [Z(0.50)], paint: (a, z) => (z < Z(0.50) ? ['band', 1] : z > Z(0.80) ? ['iron', 0.9] : ['hull', a > 90 && a < 270 ? 0.82 : 1]) }); C.nozzle(e[0], e[1], ez, nr * 0.72, { l: nl }); }
      else C.pod(s * nx, Y(-0.12), [[Z(0.40), nr * 0.95, nr * 0.86, 3.4], [Z(0.50), nr * 1.05, nr * 0.95, 3], [Z(0.80), nr * 0.62, nr * 0.62, 2.4]], { mouth: R * 0.9, lip: 'line', back: 'dark', seg: 10, paint: () => ['hull2', 1] });
      const wS = gx < W - 0.05 && gx > x0 ? S(gx) : null, gr = Math.min(0.30, 0.16 + R * 0.09);
      if (!far) gunPod(C, g, gr, Math.min(1.0 + R * 0.3, (c.z1 - g[2]) * 0.4), Math.min(c.z1 - 0.1, wS ? Math.max(g[2] + 1.8, wS.a[2] + (wS.b[2] - wS.a[2]) * 0.62) : g[2] + 2), { wing: wS ? wS.a[1] : undefined });
      else {      // engines at the wing tips: a short gun ahead of the wing, a short engine behind it
        const h = Math.min(c.W - gx, 1.0), zl = S(W).a[2], zg = zl + (S(W).b[2] - zl) * 0.35, z0 = Math.max(zl - 0.6, ez - 6.5 * h - 1.2); C.gun(g[0], g[1], g[2], Math.max(1.4, (zg - g[2]) * 0.45), 0.16 * h + 0.05); C.pod(g[0], g[1], [[g[2] + 1.2, h * 0.30, h * 0.32, 2.6], [g[2] + 2.0, h * 0.42, h * 0.46, 2.8], [zg - 0.4, h * 0.42, h * 0.46, 2.6], [zg + 0.8, h * 0.2, h * 0.2, 2]], { front: 'iron', back: 'dark', seg: 10, paint: () => ['hull2', 1] });
        C.pod(e[0], e[1], [[z0, h * 0.86, h * 0.92, 3.2], [z0 + h, h * 0.98, h * 1.08, 3], [ez - 1.0, h, h * 1.1, 2.4]], { mouth: h * 1.4, lip: 'band', fan: 'fan' + s, seg: 12, paint: (a, z) => (z < z0 + h ? ['band', 1] : ['hull', a > 90 && a < 270 ? 0.82 : 1]) }); C.nozzle(e[0], e[1], ez, h * 0.80, { l: 1.1 }); C.lamp(s * (c.W - 0.08), e[1], ez - 1.6, 0.12);
      }
      // two fins that lean outward, two tailplanes behind the wing, a keel each below
      C.to('tail'); const zf = Math.min(zt, tail + (zt - tail) * (E.length < 2 && Math.abs(G[1][0]) > c.W * 0.85 ? 1 : 0.5)), fy = pair ? e[1] + nr * 0.6 : Y(0.45), f = fin([s * fx, fy, 0], [s * (fx + Math.min(R * 0.9, H * 0.22)), c.y1, 0], [[0, Z(0.66), Z(0.95), 0.10 * R + 0.02], [1, zf - L * 0.09, zf, 0.04]]);
      C.wing(f, [0, 0.62, 1], { flaps: [{ q: [0.08, 0.62], h: C.hinge('rudder' + s, f, 0.08, 0.62, 'yaw') }], paint: (h) => (h > 0.62 ? ['band', 1] : ['hull', 0.95]) });
      const tx = fx + (pair ? nr * 0.8 : 0), tw = tx + Math.min(W * 0.30, R * 1.9), t = plan(s, [[tx, Z(0.84), Z(0.97), Y(-0.06), 0.09 * R + 0.02], [tw, Math.min(zt, tail) - L * 0.055, Math.min(zt, tail), Y(-0.10), 0.03]]); C.wing(t, [tx, tw], { paint: () => ['hull2', 1] });
      const kz = Z(0.70); C.wing(fin([s * fx * 0.9, pair ? e[1] - nr * 0.7 : ey + lo * 0.7, 0], [s * fx * 1.15, c.y0, 0], [[0, kz, Z(0.92), 0.06], [1, kz + L * 0.10, Z(0.92), 0.03]]), [0, 1], { sharp: true, paint: () => ['hull2', 1] });
    }
  };

  // ---- the box in this file's frame: { W, x0, x1, y0 bottom, y1 top, z0 nose, z1 tail } in model units, the guns [left, right], the nose gun, the engines [left, right] or [one]
  function shape(rec) {
    const b = rec.boxes[0], r = (i, j) => [Math.min(b[i], b[j]) / P24, Math.max(b[i], b[j]) / P24], [x0, x1] = r(4, 7), [f0, f1] = r(5, 8), [z0, z1] = r(6, 9), c = { x0, x1, y0: f0, y1: f1, z0, z1, W: Math.min(-x0, x1) };      // (c: cells, along the ship y, the nose at -y: what sf_fighter_view.js asks for)
    const p = (q) => ({ x: -q[0] / P24, y: -q[1] / P24, z: q[2] / P24 }), byX = (a, q) => a.x - q.x, L = (rec.lasers || []).map(p), nose = L[0] || { x: 0, y: c.y0, z: 0 };
    let guns = L.slice(1).sort(byX); if (guns.length < 2) guns = [{ x: -c.W * 0.6, y: c.y0 * 0.2, z: 0.01 }, { x: c.W * 0.6, y: c.y0 * 0.2, z: 0.01 }];
    let engines = (rec.thrusters || []).map(p).sort(byX); if (!engines.length) engines = [{ x: 0, y: c.y1, z: 0 }]; return { c, nose, guns, engines };
  }
  // which design a ships record gets: by its box and engines (the record itself carries no name). side 1: a friend's
  SF.fighterDesign = function (rec, side) {
    if (side === 1) return 'SWIFT'; if (!rec || !rec.boxes || !rec.boxes.length) return 'DART'; const s = shape(rec), W = s.c.W, L = s.c.y1 - s.c.y0, H = s.c.z1 - s.c.z0;
    if (s.engines.length > 1) return s.c.z1 > 0.3 ? 'BASTION' : Math.abs(s.engines[1].x) > 0.3 ? 'TALON' : 'BAT';
    if (H > 0.4) return 'LANCE'; if (W < 0.29) return L < 0.45 ? 'PINCER' : 'WASP'; if (W < 0.36) return L < 0.56 ? 'DART' : 'SICKLE'; return W < 0.5 ? 'HAMMER' : s.c.z0 < -0.08 ? 'MANTA' : 'VULTURE';
  };
  // builders: { whole, hull, wingL, wingR, tail, nose, gear } -> SF.MeshBuilder (model units), hinges (what moves: sf_craft_skin.js). o.torn: with ragged ends where the parts break
  SF.buildFighterParts = function (rec, side, o) {
    side = side === 1 ? 1 : 0; const s = shape(rec), name = SF.fighterDesign(rec, side), q = (p) => [p.x * U, p.z * U, p.y * U], b = s.c, c = { W: b.W * U, x0: b.x0 * U, x1: b.x1 * U, y0: b.z0 * U, y1: b.z1 * U, z0: b.y0 * U, z1: b.y1 * U };
    const C = new SF.craftKit({ look: side ? WINGMAN : LOOK[name], side, seed: 11 + name.length * 7, age: side ? 0.22 : 0.45, parts: PARTS, torn: o && o.torn }), out = { design: name, shape: s, hinges: C.hinges };
    (DESIGN[name] || DESIGN.DART)(C, c, s.guns.map(q), s.engines.map(q), q(s.nose));
    // the outline fills the box to the hair
    const mbs = PARTS.map((p) => C.kits[p].mb), lim = [[c.x0, c.x1], [c.y0, c.y1], [c.z0, c.z1]]; for (let a = 0; a < 3; a++) { let lo = -1e-6, hi = 1e-6; for (const m of mbs) for (let i = a; i < m.verts.length; i += 16) { const v = m.verts[i]; if (v < lo) lo = v; if (v > hi) hi = v; } out.fit = (out.fit || []).concat([lo / lim[a][0], hi / lim[a][1]]); const k0 = lim[a][0] / lo, k1 = lim[a][1] / hi; for (const m of mbs) for (let i = a; i < m.verts.length; i += 16) m.verts[i] *= m.verts[i] < 0 ? (lim[a][0] < -1e-6 ? k0 : 1) : k1; }
    for (const p of PARTS) out[p] = C.kits[p].mb; out.nozzle = C.rim || 0.5; out.whole = SF.craftKit.join(mbs);
    // landing gear for the runway: three legs under the box (not part of it; drawn while the fighter taxis)
    const g = out.gear = new SF.MeshBuilder(), h = 0.8, len = c.z1 - c.z0, leg = SF.kit(g, { look: side ? WINGMAN : LOOK[name] });
    for (const [x, z, w] of [[0, c.z0 + len * 0.26, 0.16], [-1.15, c.z0 + len * 0.70, 0.22], [1.15, c.z0 + len * 0.70, 0.22]]) {
      const y = c.y0 - h; leg.tube([x, c.y0 + 0.5, z - 0.12], [x, y + 0.30, z], 0.085, 0.065, 7, 'steel'); leg.tube([x, c.y0 + 0.35, z + 0.75], [x, y + 0.42, z + 0.06], 0.045, 0.045, 5, 'iron');
      for (const q of w > 0.2 ? [-1, 1] : [0]) { const X = x + q * 0.13; leg.tube([X - 0.09, y + 0.30, z], [X + 0.09, y + 0.30, z], 0.30, 0.30, 11, 'rubber'); leg.tube([X - 0.10, y + 0.30, z], [X + 0.10, y + 0.30, z], 0.15, 0.15, 7, 'steel'); }
      leg.slab(x - 0.30, c.y0 - 0.02, z - 0.5, x - 0.25, c.y0 + 0.42, z + 0.6, 0, 'hull', 0.9); leg.slab(x + 0.25, c.y0 - 0.02, z - 0.5, x + 0.30, c.y0 + 0.42, z + 0.6, 0, 'hull', 0.9);
    }
    out.gearHeight = h / U; return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
