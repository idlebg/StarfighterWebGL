// tools/kit_show.js — one of each: the pieces of the kit (demo/js/sf_kit.js) as small exhibits, and the workshop from the page at its head. Not part of
// the game: a sheet tool puts them on a picture, a test builds and measures them. A classic script like the game's files.
//   SF.KIT_SHOW = [{ name, look, view: [turn in degrees, height, distance, look at height] (metres, all optional), draw(k) }]     x right, y up, z towards the viewer
(function (SF) {
  'use strict';
  const wall = (k, w, h, fn, mat) => { k.slab(-w / 2, 0, -0.6, w / 2, h, 0, 0.1, mat || 'hull'); return k.on([0, 0, 0], '+z', fn); }, S = [], add = (name, look, view, draw) => S.push({ name, look, view, draw });

  // the example of sf_kit.js, word for word
  function buildWorkshop() {
    const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: 'city', seed: 4, age: 0.4 });
    k.block(-8, 0, -5, 8, 5, 5, { size: 2.4 });                           // a hall 16 x 5 x 10 m, every wall panelled, edges trimmed
    k.on([0, 0, 5], '+z', () => {                                         // on its front: x right, y up, z out of the wall
      k.gate(-3, 0, 5, 3.8).door(3, 0).windows(5.6, 1.3, 2);
      k.sign(1.4, 2.2, 1, 1, 7).lamp(3, 2.9, 'wall').ladder(7.6, 0, 5.6).stripes(-3, 0.06, 5, 0.3);
      k.pipe([[1.0, 0, 0.25], [1.0, 4.4, 0.25], [7.0, 4.4, 0.25]], 0.10).cables([1.3, 4.7, 0.1], [7.4, 4.7, 0.1], 4);
    });
    k.on([8, 2.5, 0], '+x', () => k.vent(-2, 0, 2.4, 1.6).fan(2, 0, 0.9));
    k.at(0, 5, 0, 0, () => {                                              // on the roof: x right, y up, z towards you
      k.rail([[-7.8, 0, 4.8], [7.8, 0, 4.8], [7.8, 0, -4.8], [-7.8, 0, -4.8], [-7.8, 0, 4.8]]);
      k.dish(-4, 0, 0, 1.6).mast(5, 0, -3, 6).tank(1, 0, -2, 1.1, 2.4).person(3, 0, 3);
    });
    k.at(-3, 0, 8, 0.4, () => k.crate(0, 0, 0, 1.6).crate(1.9, 0, 0.2, 1.1).barrel(-1.6, 0, 0.3));
    return mb;
  }

  add('panels: friend', 'friend', [22, 3, 11, 2.5], (k) => { k.skin([-5, 0, 0], [5, 0, 0], [5, 5, 0], [-5, 5, 0], { size: 2.4 }); });
  add('panels: foe', 'foe', [22, 3, 11, 2.5], (k) => { k.skin([-5, 0, 0], [5, 0, 0], [4, 5, 0], [-4, 5, 0], { size: 2.4 }); });
  add('panels: city, holes left for a gate', 'city', [-22, 3, 11, 2.5], (k) => { k.skin([-5, 0, 0], [5, 0, 0], [5, 5, 0], [-5, 5, 0], { size: 2.4, holes: [[2, 0, 6, 3]] }); k.on([-1, 0, 0], '+z', () => k.gate(0, 0, 3.6, 2.7, { open: 0.45 })); });
  add('block', 'friend', [30, 5, 11, 1.6], (k) => { k.block(-3.5, 0, -2, 3.5, 3.4, 2, { size: 1.8 }); });
  add('slab, box, wedge', 'friend', [25, 4, 9, 1], (k) => { k.slab(-3.6, 0, -1, -1.4, 1.6, 1, 0.18, 'hull'); k.box(-0.8, 0, -1, 0.9, 1.6, 1, 'band'); k.wedge([[1.6, 0, 1], [1.6, 0, -1], [1.6, 1.7, -1], [1.6, 1.0, 0.2]], [[3.8, 0, 1], [3.8, 0, -1], [3.8, 0.9, -1], [3.8, 0.5, 0.2]], 'dark'); });
  for (const look of ['friend', 'foe']) add('materials: ' + look, look, [0, 5.4, 10.5, 1.8], (k) => { ['hull', 'hull2', 'dark', 'band', 'line', 'steel', 'iron', 'deck', 'rubber', 'comp', 'machine', 'grille', 'heat', 'stripe', 'conc'].forEach((m, i) => { const x = (i % 5 - 2) * 1.75, y = Math.floor(i / 5) * 1.65; k.slab(x - 0.75, y, -y * 0.8 - 0.7, x + 0.75, y + 1.5, -y * 0.8 + 0.7, 0.14, m); }); });
  add('vent, intake, fan', 'friend', [20, 2.6, 9, 1.8], (k) => wall(k, 9, 3.6, () => k.vent(-3, 1.8, 2, 1.8).intake(-0.1, 1.8, 2.1, 1.5).fan(2.9, 1.8, 1.05)));
  add('hatch, door, open door', 'friend', [-16, 2.2, 7.5, 1.5], (k) => wall(k, 7.4, 3.4, () => k.hatch(-2.5, 1.5, 1.3, 1.5).door(-0.2, 0).door(2.3, 0, 1.2, 2.2, { open: true })));
  add('gate, half open', 'city', [18, 2.6, 11, 2.2], (k) => wall(k, 10, 4.6, () => k.gate(0, 0, 6.4, 3.8, { open: 0.5 }), 'conc'));
  add('window, windows', 'city', [-25, 2.2, 7.5, 1.7], (k) => wall(k, 8, 3.4, () => k.windows(-2.9, 1.7, 3, { w: 1.2, h: 1.3 }).window(2.4, 1.7, 2.4, 1.5, { rooms: 1 })));
  add('lamps: wall, flood, nav, dot, strip', 'friend', [18, 2, 6, 1.4], (k) => wall(k, 6, 2.8, () => k.lamp(-2.2, 1.6, 'wall').lamp(-1, 1.8, 'flood').lamp(0.2, 1.6, 'nav', { program: 'blink' }).lamp(0.9, 1.6, 'dot', { color: 'green' }).strip(2, 1.6, 1.3, 0.16).strip(0, 0.6, 4.6, 0.12, 'warm'), 'dark'));
  add('signs', 'friend', [0, 2, 9.4, 2.1], (k) => wall(k, 9.2, 4.2, () => { Object.keys(SF.SIGNS).forEach((n, i) => k.sign(-3.95 + (i % 10) * 0.88, 3.55 - Math.floor(i / 10) * 0.92, 0.8, 0.8, n, { paint: i % 3 ? 'line' : 'band' })); }));
  add('number, stripes, ladder, ribs, pad', 'friend', [-20, 2.6, 9.5, 1.9], (k) => wall(k, 9, 4, () => { k.number(-2.6, 2.6, 1.7, '07').stripes(-2.5, 0.4, 3, 0.5).ladder(0, 0, 4).ribs(2.2, 2.6, 2.6, 1.8, 5).pad(2.2, 0.8, 2.4, 0.9); }));
  add('greebles', 'friend', [20, 2.8, 8, 1.6], (k) => wall(k, 7, 3.2, () => k.greebles(-3.2, 0.2, 6.4, 2.8, { n: 2 }), 'dark'));
  for (const look of ['friend', 'foe']) add('bell: ' + look, look, [24, 2.7, 7.5, 1.9], (k) => wall(k, 5.6, 3.8, () => k.bell(-1.3, 1.9, 1.15, 1.7).bell(1.5, 1.9, 1.15, 1.7, { glow: false }), 'hull2'));
  add('rail, stairs', 'city', [35, 3.6, 9, 1.6], (k) => { k.slab(-3, 0, -3, 1.2, 2.2, -0.6, 0.08, 'conc'); k.stairs(2.0, 0, 1.3, 1.1, 2.2, 3.1).rail([[-2.9, 2.2, -0.7], [1.1, 2.2, -0.7]]).person(-1.4, 2.2, -1.6).person(-1.6, 0, 0.9); });
  add('mast, beacon', 'city', [20, 4.5, 12, 4], (k) => k.mast(0, 0, 0, 8).beacon(2, 0, 1).person(-1.8, 0, 0.6));
  add('dish, radar', 'friend', [20, 3.4, 10, 1.8], (k) => k.dish(-2.4, 0, 0, 2).radar(2.6, 0, 0, 4));
  add('tank, crate, barrel', 'city', [25, 3, 9, 1.4], (k) => k.tank(-2.6, 0, 0, 1.3, 3.2).crate(0.8, 0, 0, 1.6).crate(0.7, 1.28, 0, 1.1).crate(2.7, 0, 0.3, [1.2, 0.8, 1.2]).barrel(4, 0, 0.2).barrel(4.2, 0, -0.7));
  add('gear, person, tug', 'friend', [30, 2.4, 8, 1.1], (k) => k.gear(-2.6, 0, 0, 2.2).person(-0.9, 0, 0.5).tug(1.7, 0, 0, { yaw: 0.5, driver: true }));
  add('crane', 'friend', [28, 4.4, 14, 2.6], (k) => { for (const s of [-1, 1]) for (const z of [-3.6, 3.6]) k.beam([s * 4, 0, z], [s * 4, 4.4, z], 0.3); k.crane(0, 4.6, 0, 8, 2.2, 8).crate(0.4, 0, 0, 1.4); });
  add('bridge: friend', 'friend', [22, 4.2, 11, 2], (k) => k.bridge(0, 0, 0, 9, 4, 5));
  add('bridge: foe', 'foe', [-22, 4.2, 11, 2], (k) => k.bridge(0, 0, 0, 9, 4, 5));
  add('pipe, cables', 'city', [-24, 2.6, 8, 1.6], (k) => wall(k, 8, 3.4, () => k.pipe([[-3.4, 0, 0.3], [-3.4, 2.6, 0.3], [0.4, 2.6, 0.3], [0.4, 0, 0.3]], 0.16).pipe([[-2.6, 0, 0.25], [-2.6, 1.9, 0.25], [-0.4, 1.9, 0.25]], 0.08, { mat: 'line' }).cables([1.2, 2.9, 0.15], [3.8, 2.9, 0.15], 5).cables([1.2, 1.4, 0.3], [3.8, 1.8, 0.3], 4, 0.5), 'conc'));
  add('beam, truss, tube, lathe', 'friend', [24, 3.4, 9, 1.5], (k) => { k.beam([-3.6, 0, 0], [-3.6, 3, 0], 0.4).truss([-2.4, 0.5, 0], [1.4, 0.5, 0], 0.8).tube([-2, 1.5, 0], [1, 2.4, 0], 0.22, 0.12, 12, 'steel'); k.at(2.7, 0, 0, 0, () => k.on([0, 0, 0], '+y', () => k.lathe([[1, 0], [1, 0.4], [0.5, 0.9], [0.6, 1.8], [0.3, 2.4], [0, 2.4]], { seg: 24 }, 'hull'))); });
  S.push({ name: 'the workshop of the example', look: 'city', view: [28, 9, 25, 3], build: buildWorkshop }); S.push({ name: 'the workshop from its door', look: 'city', view: [4, 1.7, 9.5, 2.2], at: [0.6, 0, 5], build: buildWorkshop });

  // from an arm's length: what ULTRA adds (relief, small shadows, bolts, paint with a thickness, glass that mirrors)
  const near = (name, look, view, at, draw) => S.push({ name: 'close: ' + name, look, view, at, draw });
  near('plates', 'friend', [30, 0.2, 2.2, 0], [0, 2.2, 0], (k) => { k.skin([-3, 0, 0], [3, 0, 0], [3, 4, 0], [-3, 4, 0], { size: 1.6, mix: { vent: 0.15, hatch: 0.15, bay: 0.15 } }); });
  near('plates of the foe', 'foe', [30, 0.2, 2.2, 0], [0, 2.2, 0], (k) => { k.skin([-3, 0, 0], [3, 0, 0], [3, 4, 0], [-3, 4, 0], { size: 1.6, mix: { vent: 0.15, hatch: 0.15, bay: 0.15 } }); });
  near('door', 'friend', [-24, 0.1, 2.4, 0], [0.2, 1.5, 0], (k) => wall(k, 7.4, 3.4, () => k.door(0, 0).hatch(1.9, 1.5, 1.1, 1.3).window(-2, 1.6, 1.5, 1.1)));
  near('grille, tread, concrete, machinery', 'city', [28, 0.5, 2.3, 0], [0, 1.0, 0.7], (k) => { ['grille', 'machine', 'conc', 'deck'].forEach((m, i) => k.slab((i % 2) * 1.1 - 1.08, Math.floor(i / 2) * 1.02, -0.7, (i % 2) * 1.1 - 0.02, Math.floor(i / 2) * 1.02 + 1, 0.7, 0.05, m)); });

  // the mesh builder of one exhibit at the level of now
  SF.KIT_SHOW = S; SF.kitShow = (e) => { if (e.build) return e.build(); const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: e.look, seed: 7, age: 0.35 }); e.draw(k); return mb; };
})(typeof window !== 'undefined' ? (window.SF = window.SF || {}) : (globalThis.SF = globalThis.SF || {}));
// made with ❤ by idlebg.com
