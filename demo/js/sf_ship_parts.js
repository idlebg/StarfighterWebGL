// sf_ship_parts.js — what hangs on the fighter and what it stands on: missiles, mega bomb, mine, the box of the multi missiles, the eye of the beam laser, the ECM dome,
// pylons, and the legs. One model for each thing, on the wing and in the air (sf_ship_view.js hangs them up, sf_weapon_view.js flies them), so that what leaves the wing is
// what was seen there. The missiles of the enemy's sites are here too. Units: the ship's model units (nose to -Z), middle of the thing at 0.
//   SF.shipParts.build(name)      a MeshBuilder at the level of now: atg ata sam bomb mine multi beam ecm pylon rail leg nose door
//   SF.shipParts.geometry(name, level)   the same as a geometry in the ship's scale, made once
//   SF.shipParts.SLOTS            where they hang on the ship: kind -> [[x, y, z, turn about the long axis], ...], the first ones are filled first
//   SF.shipParts.LEGS             the legs: { at: the joint, main, fold: how far it turns into the hull }
// Colours say what it is: blue bands = for things on the ground (blue frame), green = for things in the air (green frame), yellow and black = keep away, dark and red = theirs.
// No Math.random and no time while building. invented look (the original plots small models of its own, ships records 96 .. 101).
(function (SF) {
  'use strict';
  const LOOK = { base: 'friend', hull: [0.66, 0.665, 0.65], hull2: [0.52, 0.54, 0.54], band: [0.10, 0.34, 0.86], line: [0.93, 0.74, 0.10], dark: [0.10, 0.11, 0.115] }, GREEN = [0.13, 0.62, 0.26], BLUE = [0.10, 0.36, 0.90], RED = [0.66, 0.085, 0.06];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const quad = (k, P, N) => { if (dot(cross(sub(P[1], P[0]), sub(P[2], P[0])), N) < 0) P = [P[0], P[3], P[2], P[1]]; k._q(P[0], P[1], P[2], P[3]); };
  // a fin that stands out from the axis z of the frame at the angle w: root from z0 to z1 at the radius r0, tip from z2 to z3 at r1, thick t in the middle of its root
  function fin(k, w, r0, r1, z0, z1, z2, z3, t) {
    const c = Math.cos(w), s = Math.sin(w), p = (r, v, z) => [c * r - s * v, s * r + c * v, z], m0 = (z0 + z1) / 2, m1 = (z2 + z3) / 2;
    for (const q of [-1, 1]) { const N = [-s * q, c * q, 0], h = t * q; quad(k, [p(r0, 0, z0), p(r0, h, m0), p(r1, h * 0.35, m1), p(r1, 0, z2)], N); quad(k, [p(r0, h, m0), p(r0, 0, z1), p(r1, 0, z3), p(r1, h * 0.35, m1)], N); }
  }
  const cross4 = (k, turn, ...a) => { for (let i = 0; i < 4; i++) fin(k, i * Math.PI / 2 + turn, ...a); }, glow = (k, c, e, lamp) => { k.mb.setMaterial(c[0], c[1], c[2], 1, e, 0.2, 0, 0); k.mb.lamp = lamp || 0; }, dull = (k) => { k.mb.lamp = 0; };
  const forward = (k, fn) => k.on([0, 0, 0], '-z', fn), S = (k, hi, lo) => (k.lod === 0 ? hi : lo);

  const PARTS = {
    // for the ground: thick, a big glass eye, wide wings
    atg(k) {
      forward(k, () => {
        const seg = S(k, 18, 10); k.lathe([[0.070, -1.06], [0.098, -1.04], [0.115, -0.98], [0.115, 0.56], [0.108, 0.72], [0.090, 0.86]], { seg, smooth: k.lod === 0 }, 'hull'); k.lathe([[0.094, 0.855], [0.084, 0.90]], { seg }, 'dark'); k.mat('glass'); k.lathe([[0.080, 0.90], [0.066, 0.965], [0.038, 1.005], [0, 1.02]], { seg, smooth: true });
        k.lathe([[0.1165, 0.30], [0.1185, 0.31], [0.1185, 0.45], [0.1165, 0.46]], { seg }, BLUE); k.lathe([[0.1165, -0.80], [0.1185, -0.79], [0.1185, -0.73], [0.1165, -0.72]], { seg }, 'line'); k.lathe([[0.070, -1.06], [0.050, -1.00], [0, -0.96]].reverse(), { seg }, 'heat', 0.5);
        k.mat('hull', 0.93); cross4(k, Math.PI / 4, 0.105, 0.305, -0.62, 0.12, -0.60, -0.42, 0.014); k.mat(BLUE); cross4(k, Math.PI / 4, 0.105, 0.225, -1.02, -0.74, -1.02, -0.88, 0.014);
      });
    },
    // for the air: long and thin, small wings ahead that steer it, a dark nose
    ata(k) {
      forward(k, () => {
        const seg = S(k, 16, 8); k.lathe([[0.050, -1.02], [0.074, -1.00], [0.074, 0.62], [0.069, 0.76]], { seg }, 'hull'); k.lathe([[0.069, 0.76], [0.058, 0.88], [0.036, 0.985], [0, 1.045]], { seg, smooth: true }, 'dark', 1.3);
        k.lathe([[0.0750, 0.36], [0.0775, 0.37], [0.0775, 0.52], [0.0750, 0.53]], { seg }, GREEN); k.lathe([[0.0750, -0.62], [0.0775, -0.61], [0.0775, -0.57], [0.0750, -0.56]], { seg }, 'line'); k.lathe([[0.050, -1.02], [0.036, -0.97], [0, -0.94]].reverse(), { seg }, 'heat', 0.5);
        k.mat('hull2'); cross4(k, Math.PI / 4, 0.066, 0.185, 0.56, 0.74, 0.55, 0.60, 0.010); k.mat('hull', 0.93); cross4(k, Math.PI / 4, 0.066, 0.215, -0.98, -0.60, -0.98, -0.84, 0.011); k.mat(GREEN); cross4(k, Math.PI / 4, 0.214, 0.232, -0.98, -0.84, -0.98, -0.86, 0.006);
      });
    },
    // theirs, from the ground: olive and black, a red nose, two rows of fins, a belt of red lamps
    sam(k) {
      forward(k, () => {
        const seg = S(k, 20, 12), OLIVE = [0.235, 0.255, 0.185]; k.lathe([[0.095, -1.06], [0.150, -1.02], [0.150, -0.36], [0.132, -0.28], [0.122, -0.24], [0.122, 0.62], [0.114, 0.70]], { seg }, OLIVE); k.lathe([[0.114, 0.70], [0.096, 0.84], [0.058, 0.98], [0.016, 1.07], [0, 1.08]], { seg, smooth: true }, RED); k.lathe([[0.122, 0.655], [0.127, 0.66], [0.127, 0.70], [0.118, 0.705]], { seg }, 'dark');
        for (const z of [-0.94, -0.44]) k.lathe([[0.150, z], [0.156, z + 0.012], [0.156, z + 0.055], [0.150, z + 0.067]], { seg }, 'iron'); k.lathe([[0.095, -1.06], [0.060, -0.98], [0, -0.92]].reverse(), { seg }, 'heat', 0.4);
        glow(k, [1.0, 0.12, 0.04], 2.2, SF.lamp('blink', 0.2)); const n = S(k, 6, 4); for (let i = 0; i < n; i++) { const w = (i + 0.5) / n * 6.2831853, c = Math.cos(w), s = Math.sin(w), p = (v, z) => [c * 0.1245 - s * v, s * 0.1245 + c * v, z]; quad(k, [p(-0.022, 0.50), p(0.022, 0.50), p(0.022, 0.56), p(-0.022, 0.56)], [c, s, 0]); } dull(k);
        k.mat('dark', 1.6); cross4(k, 0, 0.135, 0.420, -1.00, -0.42, -1.00, -0.80, 0.018); k.mat(OLIVE, 0.8); cross4(k, 0, 0.115, 0.270, 0.02, 0.34, 0.02, 0.14, 0.014); k.mat(RED); cross4(k, 0, 0.418, 0.440, -1.00, -0.80, -1.00, -0.82, 0.008);
      });
    },
    // theirs, from the air: a pike of black iron with a blood-red head, an ember slit round its neck, bone rings, four claws at the tail
    foe(k) {
      forward(k, () => {
        const seg = S(k, 20, 12), COAL = [0.105, 0.098, 0.108], BONE = [0.74, 0.66, 0.52], BLOOD = [0.62, 0.045, 0.040]; k.lathe([[0.078, -1.06], [0.128, -1.00], [0.128, -0.34], [0.098, -0.16], [0.098, 0.44], [0.140, 0.58]], { seg }, COAL); k.lathe([[0.146, 0.655], [0.150, 0.74], [0.128, 0.90], [0.078, 1.02], [0, 1.08]], { seg, smooth: true }, BLOOD);
        glow(k, [1.0, 0.24, 0.06], 2.0); k.lathe([[0.128, 0.58], [0.128, 0.655]], { seg }); dull(k); k.lathe([[0.146, 0.655], [0.128, 0.655]].reverse(), { seg }, 'dark'); k.lathe([[0.140, 0.58], [0.128, 0.58]], { seg }, 'dark');
        for (const z of [-0.30, 0.40]) k.lathe([[z < 0 ? 0.124 : 0.098, z - 0.02], [z < 0 ? 0.134 : 0.106, z - 0.01], [z < 0 ? 0.130 : 0.108, z + 0.025], [z < 0 ? 0.118 : 0.099, z + 0.035]], { seg }, BONE); k.lathe([[0.078, -1.06], [0.054, -0.98], [0, -0.93]].reverse(), { seg }, 'heat', 0.4);
        k.mat(BLOOD); cross4(k, Math.PI / 4, 0.115, 0.300, -0.98, -0.40, -0.92, -0.66, 0.018); cross4(k, Math.PI / 4, 0.298, 0.400, -0.92, -0.66, -0.62, -0.56, 0.009); k.mat(COAL, 1.3); cross4(k, 0, 0.092, 0.215, 0.10, 0.36, 0.06, 0.13, 0.012); k.mat(BONE); cross4(k, 0, 0.214, 0.232, 0.06, 0.13, 0.05, 0.08, 0.007);
      });
    },
    // the mega bomb: a heavy dark egg with a girdle of warning stripes, a ring round its tail fins, an eye that says it is awake
    bomb(k) {
      forward(k, () => {
        const seg = S(k, 24, 14); k.lathe([[0.090, -0.74], [0.150, -0.58], [0.225, -0.28], [0.258, 0.02], [0.262, 0.22], [0.238, 0.46], [0.178, 0.66], [0.096, 0.77], [0.060, 0.785]], { seg, smooth: true }, [0.115, 0.120, 0.130]); k.lathe([[0.062, 0.780], [0.050, 0.815], [0, 0.822]], { seg }, 'steel');
        k.lathe([[0.262, 0.04], [0.270, 0.055], [0.271, 0.215], [0.263, 0.23]], { seg, v: 0 }, 'line'); k.mat('dark', 0.7); const n = S(k, 12, 8); for (let i = 0; i < n; i++) { const w = (q) => (i + q) / n * 6.2831853, p = (q, z) => [Math.cos(w(q)) * 0.2735, Math.sin(w(q)) * 0.2735, z]; quad(k, [p(0, 0.06), p(0.42, 0.06), p(0.80, 0.21), p(0.38, 0.21)], [Math.cos(w(0.4)), Math.sin(w(0.4)), 0]); }
        for (const z of [-0.30, 0.40]) k.lathe([[z < 0 ? 0.219 : 0.240, z - 0.02], [z < 0 ? 0.232 : 0.250, z], [z < 0 ? 0.226 : 0.242, z + 0.02]], { seg }, 'iron');
        k.mat([0.20, 0.205, 0.215]); cross4(k, Math.PI / 4, 0.085, 0.292, -0.86, -0.42, -0.86, -0.66, 0.016); k.lathe([[0.284, -0.86], [0.298, -0.85], [0.298, -0.69], [0.284, -0.68]], { seg }, 'line', 0.9); k.lathe([[0.280, -0.68], [0.280, -0.86]], { seg }, 'dark');
        k.lathe([[0.030, -0.78], [0.086, -0.76], [0.092, -0.73]], { seg }, 'iron'); glow(k, [1.0, 0.16, 0.05], 2.4, SF.lamp('breathe', 0)); k.lathe([[0, -0.785], [0.052, -0.775]], { seg }); dull(k);
      });
    },
    // the mine: a ball of iron with a hot seam, eight horns
    mine(k) {
      forward(k, () => {
        const seg = S(k, 20, 12), R = 0.150, P = (a) => [Math.cos(a) * R, Math.sin(a) * R], arc = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => P(a + (b - a) * i / n)); k.lathe(arc(-Math.PI / 2, -0.17, S(k, 6, 4)), { seg, smooth: true }, [0.235, 0.215, 0.205]); k.lathe(arc(0.17, Math.PI / 2, S(k, 6, 4)), { seg, smooth: true }, [0.235, 0.215, 0.205]);
        k.lathe([[0.147, -0.028], [0.132, -0.018]], { seg }, 'iron'); k.lathe([[0.132, 0.018], [0.147, 0.028]], { seg }, 'iron'); glow(k, [1.0, 0.20, 0.05], 2.4, SF.lamp('alarm', 0)); k.lathe([[0.133, -0.020], [0.133, 0.020]], { seg }); dull(k);
      });
      const h = 1 / Math.sqrt(3); for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const d = [x * h, y * h, z * h], p = (r) => [d[0] * r, d[1] * r, d[2] * r]; k.tube(p(0.142), p(0.185), 0.026, 0.020, S(k, 8, 5), 'iron'); k.tube(p(0.185), p(0.235), 0.011, 0.006, S(k, 6, 4), 'steel'); }
    },
    // the box of the multi missiles: six mouths, in every one that is loaded a nose (they are drawn by the view, one for each missile)
    multi(k) {
      k.slab(-0.170, -0.125, -0.66, 0.170, 0.125, 0.66, 0.030, [0.30, 0.42, 0.35]); k.slab(-0.178, -0.133, -0.52, 0.178, 0.133, -0.45, 0.012, 'line'); k.slab(-0.178, -0.133, 0.50, 0.178, 0.133, 0.56, 0.012, 'dark');
      for (const z of ['-z', '+z']) k.on([0, 0, z === '-z' ? -0.66 : 0.66], z, () => { for (const x of [-0.108, 0, 0.108]) for (const y of [-0.056, 0.056]) { k.mb.push().translate(x, y, 0); k.lathe([[0.050, 0.004], [0.050, 0.016], [0.040, 0.016]], { seg: S(k, 14, 8) }, 'iron'); k.mb.open = 0.3; k.lathe([[0, 0.006], [0.040, 0.006]].reverse(), { seg: S(k, 14, 8) }, 'dark', 0.3); k.mb.open = 1; k.mb.pop(); } });
    },
    tip(k) { forward(k, () => { k.lathe([[0.038, -0.02], [0.036, 0.02], [0.022, 0.056], [0, 0.072]], { seg: S(k, 12, 7), smooth: true }, GREEN); }); },
    // the wing pod: a small gunship without a pilot. A drop with one big eye, two stub wings with a gun each, one engine, the colours of the ship it follows
    pod(k) {
      const seg = S(k, 22, 12), T = k.tint, G = T ? 'hull' : [0.255, 0.445, 0.335], PALE = T ? SF.shipModel.tools.IVORY : [0.42, 0.60, 0.49], BAND = T ? 'band' : [0.62, 0.085, 0.065];      // (tint: the megaship's paint)
      forward(k, () => {
        k.mb.push().scale(1, 0.82, 1); k.lathe([[0.56, -2.30], [0.66, -1.70], [0.74, -0.70], [0.72, 0.30], [0.60, 1.20]], { seg, smooth: true }, G); k.lathe([[0.60, 1.20], [0.52, 1.58]], { seg }, BAND); k.lathe([[0.52, 1.58], [0.42, 1.90], [0.36, 2.02]], { seg, smooth: true }, G); k.lathe([[0.36, 2.02], [0.34, 2.10], [0.28, 2.08]], { seg }, 'dark'); k.mat('glass'); k.lathe([[0.30, 2.04], [0.22, 2.22], [0.11, 2.31], [0, 2.34]], { seg, smooth: true });
        k.lathe([[0.745, -0.86], [0.755, -0.84], [0.755, -0.62], [0.745, -0.60]], { seg }, 'line'); k.mb.pop(); k.lathe([[0.42, -2.62], [0.50, -2.40], [0.53, -2.28]], { seg }, 'heat', 0.8); glow(k, [1.0, 0.55, 0.16], 1.3); k.lathe([[0.42, -2.62], [0.30, -2.30], [0, -2.28]].reverse(), { seg }); dull(k);
        glow(k, [0.30, 0.86, 1.0], 1.5, SF.lamp('breathe', 0.1)); k.mb.push().translate(0, 0.02, 0); k.lathe([[0.13, 2.27], [0, 2.36]], { seg: S(k, 12, 7) }); k.mb.pop(); dull(k);
      });
      const W = [[0.60, 0.02, -0.60, 0.95, 0.085], [2.30, -0.10, 0.28, 0.95, 0.050]].map(([x, y, a, b, t]) => ({ x, y, a, b, t }));
      for (const s of [-1, 1]) {
        const p = (w, z, h) => [s * w.x, w.y + h, z]; for (const q of [-1, 1]) { k.mat(q > 0 ? G : [0.33, 0.415, 0.385]); const A = W.map((w) => p(w, w.a, 0)), M = W.map((w) => p(w, w.a + (w.b - w.a) * 0.4, q * w.t)), B = W.map((w) => p(w, w.b, 0)); quad(k, [A[0], M[0], M[1], A[1]], [0, q, 0]); quad(k, [M[0], B[0], B[1], M[1]], [0, q, 0]); }
        k.mat(BAND); k.slab(s * 1.30 - 0.14, -0.105, -0.10, s * 1.30 + 0.14, 0.045, 0.93, 0.02, BAND); k.tube([s * 2.32, -0.10, 1.06], [s * 2.32, -0.10, -0.30], 0.115, 0.105, S(k, 12, 8), PALE); k.tube([s * 2.32, -0.10, -0.30], [s * 2.32, -0.10, -1.15], 0.048, 0.040, S(k, 10, 6), 'steel'); glow(k, [1.0, 0.38, 0.90], 1.6); k.on([s * 2.32, -0.10, -1.152], '-z', () => k.lathe([[0.030, 0], [0, 0.01]], { seg: 6 })); dull(k);
        const f = (h, z) => [s * (0.40 + 0.26 * h), 0.44 + 0.86 * h, z]; for (const q of [-1, 1]) { k.mat(G, q > 0 ? 1 : 0.92); quad(k, [f(0, 1.30), f(0, 2.20), f(1, 2.24), f(1, 1.86)].map((v) => [v[0] + q * 0.022, v[1], v[2]]), [q, 0, 0]); } k.slab(s * 0.63 - 0.035, 1.18, 1.80, s * 0.63 + 0.035, 1.33, 2.26, 0.012, BAND);
      }
    },
    // the eye of the beam laser in its ring
    beam(k) {
      k.on([0, 0.10, 0], '-y', () => k.lathe([[0.150, 0], [0.150, 0.05], [0.130, 0.085]], { seg: S(k, 18, 10) }, 'hull2')); k.on([0, -0.02, 0], '-z', () => { const seg = S(k, 18, 10); k.ball(0, 0, 0, 0.115, seg, 'dark'); k.lathe([[0.078, 0.080], [0.078, 0.150], [0.062, 0.156], [0.058, 0.110]], { seg }, 'steel'); glow(k, [0.20, 0.62, 1.0], 1.8, SF.lamp('breathe', 0.3)); k.lathe([[0.058, 0.112], [0, 0.128]], { seg }); dull(k); });
    },
    ecm(k) { k.on([0, 0, 0], '+y', () => { const seg = S(k, 18, 10); k.lathe([[0.135, -0.02], [0.125, 0.030], [0.095, 0.052]], { seg }, 'dark', 1.4); glow(k, [0.55, 0.36, 1.0], 1.1, SF.lamp('breathe', 0.6)); k.lathe([[0.095, 0.052], [0.080, 0.057]], { seg }); dull(k); k.lathe([[0.080, 0.057], [0.040, 0.078], [0, 0.082]], { seg }, 'hull2'); }); },
    // what they hang on: a blade under the wing with a rail on its foot; the rail alone. Top at y = 0
    pylon(k) {
      const P = (y, w, a, b) => [[0, y, a], [w, y, a + 0.16], [w, y, b - 0.10], [0, y, b], [-w, y, b - 0.10], [-w, y, a + 0.16]], A = P(0.03, 0.034, -0.56, 0.52), B = P(-0.115, 0.026, -0.36, 0.46); k.mat([0.36, 0.50, 0.42]);
      for (let i = 0; i < 6; i++) { const j = (i + 1) % 6, a = A[i], b = A[j], m = [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2 - 0.03]; quad(k, [a, b, B[j], B[i]], m); }
      k.slab(-0.200, -0.175, -0.40, 0.200, -0.110, 0.44, 0.018, 'iron'); for (const s of [-1, 1]) k.slab(s * 0.17 - 0.026, -0.205, -0.34, s * 0.17 + 0.026, -0.170, 0.38, 0.008, 'steel');
    },
    rail(k) { k.slab(-0.022, -0.045, -0.46, 0.022, 0.020, 0.44, 0.008, 'iron'); },
    // a main leg, foot at y = -1: cylinder, piston, the scissors behind it, a strut, a fat wheel. The joint is at 0
    leg(k) {
      const n = S(k, 14, 8); k.tube([0, 0.06, 0], [0, -0.42, 0], 0.075, 0.070, n, 'hull', true); k.tube([0, -0.42, 0], [0, -0.46, 0], 0.082, 0.082, n, 'iron'); k.tube([0, -0.44, 0], [0, -0.80, 0], 0.048, 0.048, n, 'steel');
      for (const s of [-1, 1]) { k.tube([s * 0.032, -0.40, 0.060], [s * 0.018, -0.56, 0.170], 0.016, 0.013, 5, 'iron'); k.tube([s * 0.018, -0.56, 0.170], [s * 0.032, -0.73, 0.050], 0.013, 0.016, 5, 'iron'); } k.tube([-0.05, -0.56, 0.170], [0.05, -0.56, 0.170], 0.016, 0.016, 5, 'steel');
      k.tube([0, -0.24, -0.04], [0, 0.06, -0.42], 0.026, 0.026, 7, 'iron'); k.tube([-0.150, -0.785, 0], [0.150, -0.785, 0], 0.034, 0.034, 8, 'iron'); for (const s of [-1, 1]) wheel(k, s * 0.118, -0.785, 0, 0.215, 0.085, s);
      k.slab(-0.055, -0.36, -0.092, 0.055, -0.20, -0.070, 0.006, 'line');
    },
    // the nose leg: thinner, two small wheels, a lamp that shines ahead
    nose(k) {
      const n = S(k, 12, 7); k.tube([0, 0.05, 0], [0, -0.48, 0], 0.056, 0.052, n, 'hull', true); k.tube([0, -0.48, 0], [0, -0.51, 0], 0.062, 0.062, n, 'iron'); k.tube([0, -0.49, 0], [0, -0.86, 0], 0.036, 0.036, n, 'steel'); k.tube([0, -0.28, 0.03], [0, 0.05, 0.40], 0.020, 0.020, 6, 'iron');
      k.tube([-0.10, -0.86, 0], [0.10, -0.86, 0], 0.024, 0.024, 7, 'iron'); for (const s of [-1, 1]) wheel(k, s * 0.082, -0.86, 0, 0.140, 0.055, s);
      k.on([0, -0.34, -0.055], '-z', () => { k.lathe([[0.050, 0], [0.058, 0.03], [0.058, 0.055], [0.046, 0.058]], { seg: n }, 'dark'); glow(k, [1.0, 0.95, 0.86], 2.6); k.lathe([[0.046, 0.052], [0, 0.058]], { seg: n }); });
    },
    // the marks under the cockpit: a fighter shot down, a cruiser destroyed. They lie on the frame's x (ahead) and y, z out of the skin
    tally(k) { const T = [[0.034, 0], [-0.030, 0.030], [-0.014, 0], [-0.030, -0.030]], q = (s, z, m) => { k.mat(m); const P = T.map(([x, y]) => [x * s, y * s, z]); quad(k, [P[0], P[0], P[1], P[2]], [0, 0, 1]); quad(k, [P[0], P[0], P[2], P[3]], [0, 0, 1]); }; q(1.38, 0.004, [0.86, 0.85, 0.80]); q(0.92, 0.007, RED); },
    prize(k) { const S6 = (r, z, m) => { k.mat(m); for (let i = 0; i < 5; i++) { const p = (w, q) => [Math.cos(w) * q, Math.sin(w) * q, z], a = i * 1.2566 + 1.5708, b = p(a, r), c = p(a + 0.6283, r * 0.42), d = p(a - 0.6283, r * 0.42); quad(k, [[0, 0, z], d, b, c], [0, 0, 1]); } }; S6(0.072, 0.004, [0.16, 0.10, 0.02]); S6(0.058, 0.007, [0.95, 0.72, 0.12]); },
    // a piece of the skin of a ship, torn off: bent, painted on one side, ribs on the other
    scrap(k) {
      const P = [[-0.62, 0.10, -0.50], [0.10, 0.0, -0.62], [0.66, 0.16, -0.30], [0.46, 0.05, 0.40], [-0.12, -0.06, 0.60], [-0.58, 0.02, 0.28]], M = [0.02, -0.04, 0.0], t = 0.035, up = (p, h) => [p[0], p[1] + h, p[2]];
      for (let i = 0; i < 6; i++) { const a = P[i], b = P[(i + 1) % 6]; k.mat([0.25, 0.30, 0.28], 1); quad(k, [up(M, t), up(M, t), up(b, t), up(a, t)], [0, 1, 0]); k.mat('iron', 0.55); quad(k, [up(M, -t), up(M, -t), up(a, -t), up(b, -t)], [0, -1, 0]); quad(k, [up(a, -t), up(b, -t), up(b, t), up(a, t)], [a[0] + b[0], 0, a[2] + b[2]]); }
      k.tube([-0.5, -0.02, -0.2], [0.5, -0.02, 0.06], 0.045, 0.045, 5, 'steel');
    },
    // a door of a leg's bay: its hinge at 0, it hangs down
    door(k) { k.slab(-0.012, -0.30, -0.46, 0.012, 0.0, 0.46, 0.006, [0.255, 0.445, 0.335]); k.slab(-0.022, -0.27, -0.42, -0.010, -0.03, 0.42, 0.004, 'hull', 0.95); },
  };
  function wheel(k, x, y, z, r, w, s) {
    k.on([x - s * w / 2, y, z], s > 0 ? '+x' : '-x', () => { const seg = S(k, 24, 12); k.lathe(k.lod === 0 ? [[r * 0.62, 0], [r * 0.90, w * 0.02], [r, w * 0.22], [r, w * 0.78], [r * 0.90, w * 0.98], [r * 0.62, w]] : [[r * 0.62, 0], [r, w * 0.16], [r, w * 0.84], [r * 0.62, w]], { seg, smooth: true }, 'rubber'); k.lathe([[r * 0.62, w * 0.97], [r * 0.46, w * 0.72], [r * 0.20, w * 0.80], [r * 0.20, w * 1.04], [0, w * 1.06]], { seg: S(k, 16, 9) }, 'hull2'); k.lathe([[0, 0.002], [r * 0.62, 0.002]].reverse(), { seg: S(k, 16, 9) }, 'dark'); });
  }

  // Where things hang. Wing: x 2.62 the heavy ones, x 3.60 the thin ones and one under each tip; bombs under the middle, the boxes at the roots, mines under the tail
  const both = (L) => [].concat(...L.map(([x, y, z, r]) => [[-x, y, z, -(r || 0)], [x, y, z, r || 0]]));
  const SLOTS = {
    ata: both([[5.385, -0.205, 0.62], [3.74, -0.345, 0.62], [3.46, -0.340, 0.62]]), atg: both([[2.79, -0.425, 0.66], [2.45, -0.420, 0.66]]), bomb: [[0, -0.690, 0.86, 0], [0, -0.700, -0.92, 0]], mine: [[0, -0.470, 2.52, 0], [-0.40, -0.440, 2.46, 0], [0.40, -0.440, 2.46, 0]],
    multi: both([[1.930, -0.275, 0.30]]), beam: [[0, -0.440, -2.05, 0]], ecm: [[0, 0.655, 0.52, 0]],
  };
  const MOUNTS = { atg: both([[2.62, -0.120, 0.66]]).map((p) => ['pylon', ...p]), ata: both([[3.60, -0.105, 0.60]]).map((p) => ['pylon', ...p]).concat(both([[5.385, -0.100, 0.62]]).map((p) => ['rail', ...p])), bomb: [['rail', 0, -0.40, 0.86, 0], ['rail', 0, -0.41, -0.92, 0]] };
  // legs: the joint, how long, the angle that lays them inside the hull. DECK: how far under the ship's middle the floor is while it stands
  const LEGS = [{ kind: 'nose', at: [0, -0.36, -2.72], fold: 1.70 }, { kind: 'leg', at: [-1.18, -0.36, 0.40], fold: -1.72 }, { kind: 'leg', at: [1.18, -0.36, 0.40], fold: -1.72 }], DOORS = [[-0.17, -0.30, -2.40, 1], [0.17, -0.30, -2.40, -1], [-1.42, -0.42, 0.10, 1], [-0.94, -0.42, 0.10, -1], [0.94, -0.42, 0.10, 1], [1.42, -0.42, 0.10, -1]], DECK = 1.36;
  function build(name) { if (name === 'podGilt') { const g = SF.shipModel.paint(true); PARTS.pod(g); return g.mb; } const mb = new SF.MeshBuilder(); if (mb.lod > 1) mb.miss = 0.05; const k = SF.kit(mb, { look: LOOK, seed: 5, age: name === 'leg' || name === 'nose' ? 0.35 : 0.15 }); PARTS[name](k); return mb; }
  // the same geometry on the wing and in the air: in the ship's scale, one for each level of detail (0 ULTRA, 1 HIGH, 2 LOW), kept for good
  const made = new Map(), geometry = (name, lod) => { const key = name + lod; let g = made.get(key); if (!g) { g = SF.atLevel(lod, () => build(name)).toGeometry(SF.SHIP_MODEL_SCALE()).opaque; made.set(key, g); } return g; };
  SF.shipParts = { build, geometry, SLOTS, MOUNTS, LEGS, DOORS, DECK, KINDS: Object.keys(PARTS), LOOK };
})(window.SF = window.SF || {});
