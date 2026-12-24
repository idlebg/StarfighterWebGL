// sf_models_earth.js — Earth's buildings on the kit of all models (sf_kit.js): one hand, a few materials, every kind known by its outline. They stand on the
// original's collision boxes like the old ones (C30; the boxes are in the comments, in cells, map axes x | y | z up) and take over their keys in SF.MODELS.
// The old builders in sf_models_buildings.js stay: Ice, Chemical and Darkworld wear them in their own colours (skin() in sf_models_sets.js).
// Units are model units, about metres: 16 to a cell; a storey is 3.6, a door 2.1. All of it is invented.
//
//   four(k, x, z, fn)         fn(width, side) on the four walls of a block of the half sizes x, z
//   lobby, prism, belt, rooms ...    the pieces of a house, further down with their own comments; SF.earthKit hands them to sf_models_sea.js and sf_models_city.js
//   pool, plume, people       light on the ground (ULTRA), steam from a chimney, somebody to show the size: the view asks for them (sf_objects.js: shine, breathe)
(function (SF) {
  'use strict';
  const H = 16;
  // (at the farthest level the material 'warm' is a lit wall and no lamp: it would shine out of the haze by day)
  const kit = (seed, age, look) => {
    const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: look || 'city', seed, age: age === undefined ? 0.35 : age }); if (mb.lod > 2) k.mat = function (name, s) { if (name !== 'warm') return SF.Kit.prototype.mat.call(this, name, s); s = s || 1; mb.setMaterial(0.86 * s, 0.67 * s, 0.43 * s, 1, 0.30, 0.5, 0, 0); this.T = [5, 5]; return this; }; return k;
  };
  function four(k, x, z, fn) { k.on([0, 0, z], '+z', () => fn(2 * x, 0)); k.on([x, 0, 0], '+x', () => fn(2 * z, 1)); k.on([0, 0, -z], '-z', () => fn(2 * x, 2)); k.on([-x, 0, 0], '-x', () => fn(2 * z, 3)); return k; }

  // ---- A HOUSE IN FEW FACES. A player sees a house from 5 to 40 cells, and HIGH draws all of that at level 1: so the mass of a house is made of these, and the
  // kit's own pieces (a railing: 300 triangles, a dish: 650) stand on it on ULTRA only. X, Z: half sizes of the block round x = z = 0
  //   own(k, colour, rough, id, em)   a material that the kit has no name for (id: the list in sf_textures.js; 10 = ribbed sheets, 8 = tiles, 2 = glass panes)
  //   found(k, X, Z)                  the foundation, sunk into the ground for slopes
  //   belt(k, X, Z, y0, y1, d, m)     a band all round that stands out by d: the floors of a front. under: with its lower side, inner: a parapet with its inner side
  //   glass(k, X, Z, y0, ny, sy, o)   storeys of rooms all round. rooms(k, x0, y0, x1, ny, sy, nx, o): on one wall. Lamps come in groups: every storey is cut into runs that draw
  //                                   their light from o.lights (a floor that works late, a dark office, a cold lab); the shader switches single rooms on top, in every house others
  //   ac duct tank mast pad dish      machines of a roof (x y z = foot). pad: a landing place
  //   prism(k, x0, z0, x1, z1, y0, y1, o)    a whole block of a tower: storeys of glass with o.skin 'floors' (bands), 'fins' (upright blades), 'grid' (both) or 'wall' (few windows), its
  //                                   roof with a parapet. o: sy storey, mat, fin (metres between two blades), out, lights, room, group (storeys that share a lamp), roof false: none
  const own = (k, c, r, id, em, gl) => { k.mb.setMaterial(c[0], c[1], c[2], 1, em || 0, r === undefined ? 0.6 : r, gl || 0, id || 0); k.T = SF.TEX_TILE[id] || [5, 5]; return k; };
  // a wall of lit rooms (the kit's _room) that keeps clear of the wall it lies on: the picture's depth is coarse far away (0.08 m at 40 cells, 0.8 at 130)
  const CLEAR = [0.1, 0.12, 0.45, 1.1], clear = (k, z) => (z > 0 && z < 0.5 ? Math.max(z, CLEAR[k.lod]) : z), room = (k, x0, y0, x1, y1, z, ...more) => k._room(x0, y0, x1, y1, clear(k, z), ...more);
  const LAMPS = { warm: [1.0, 0.80, 0.52], late: [1.0, 0.64, 0.32], cold: [0.66, 0.85, 1.0], pale: [0.74, 0.80, 0.82], soft: [0.60, 0.47, 0.31], dim: [0.17, 0.125, 0.075], dusk: [0.10, 0.115, 0.13], dark: [0.05, 0.046, 0.042] }, GLOW = [0.70, 0.57, 0.40], NIGHT = ['dark', 'dim', 'warm', 'dark', 'late', 'dim', 'dark', 'cold', 'dim'];
  function found(k, X, Z, m) { return k.box(-X, -11, -Z, X, 0.35, Z, m || 'conc', '+x-x+y+z-z', 0.8); }
  function belt(k, X, Z, y0, y1, d, m, o) {
    o = o || {}; const a = X + d, b = Z + d, q = (...p) => k._q(...p); if (m) k.mat(m, o.shade);
    q([-a, y0, b], [a, y0, b], [a, y1, b], [-a, y1, b]); q([a, y0, b], [a, y0, -b], [a, y1, -b], [a, y1, b]); q([a, y0, -b], [-a, y0, -b], [-a, y1, -b], [a, y1, -b]); q([-a, y0, -b], [-a, y0, b], [-a, y1, b], [-a, y1, -b]);
    if ((k.lod > 1 || o.lean) && !o.inner) return k; const x = o.inner ? X - 0.3 : X, z = o.inner ? Z - 0.3 : Z;
    q([-a, y1, b], [a, y1, b], [x, y1, z], [-x, y1, z]); q([a, y1, b], [a, y1, -b], [x, y1, -z], [x, y1, z]); q([a, y1, -b], [-a, y1, -b], [-x, y1, -z], [x, y1, -z]); q([-a, y1, -b], [-a, y1, b], [-x, y1, z], [-x, y1, -z]);
    if (o.under && k.lod < 2) { q([-X, y0, Z], [X, y0, Z], [a, y0, b], [-a, y0, b]); q([X, y0, Z], [X, y0, -Z], [a, y0, -b], [a, y0, b]); q([X, y0, -Z], [-X, y0, -Z], [-a, y0, -b], [a, y0, -b]); q([-X, y0, -Z], [-X, y0, Z], [-a, y0, b], [-a, y0, -b]); }
    if (o.inner) { const f = o.inner; q([x, f, z], [-x, f, z], [-x, y1, z], [x, y1, z]); q([-x, f, z], [-x, f, -z], [-x, y1, -z], [-x, y1, z]); q([-x, f, -z], [x, f, -z], [x, y1, -z], [-x, y1, -z]); q([x, f, -z], [x, f, z], [x, y1, z], [x, y1, -z]); }
    return k;
  }
  function rooms(k, x0, y0, x1, ny, sy, nx, o) {
    o = o || {}; const L = o.lights || NIGHT, runs = Math.min(nx, o.runs || Math.max(1, Math.round(nx / 6))), z = clear(k, o.z || 0), G = o.group || 1;
    if (k.lod > 2) {                                                                                                      // far away: one pane for the wall, its lamps mixed, and the wall between the storeys gathered in broad stripes (o.far their colour, o.up: they stand, o.share of the wall), so it keeps its colour
      const m = [0, 1, 2].map((a) => Math.pow(L.reduce((t, q) => t + Math.pow((LAMPS[q] || q)[a], 2.2), 0) / L.length, 1 / 2.2)), Y = ny * sy, f = z + 1.1, w = x1 - x0, t = o.share || 0.34, n = Math.max(1, Math.round((o.up ? w / 11 : Y / 11))); k._room(x0, y0, x1, y0 + Y, z, nx, ny, m); if (!o.far) return k;
      for (let i = 0; i < n; i++) { const a = (i + 0.5) / n; if (o.up) k.quad([x0 + w * (a - t / n / 2), y0, f], [x0 + w * (a + t / n / 2), y0, f], [x0 + w * (a + t / n / 2), y0 + Y, f], [x0 + w * (a - t / n / 2), y0 + Y, f], o.far, 0.96); else { const b = y0 + Y * (i + 1) / n; k.quad([x0, b - Y * t / n, f], [x1, b - Y * t / n, f], [x1, b, f], [x0, b, f], o.far, 0.96); } } return k;
    }
    const R = k.rng(x0, y0, x1, ny, nx, 7);
    for (let j = 0; j < ny; j += G) for (let i = 0, a = 0, n = Math.min(G, ny - j); i < runs; i++) { const b = i === runs - 1 ? nx : Math.min(nx - (runs - 1 - i), Math.max(a + 1, Math.round(nx * (i + 0.6 + 0.8 * R()) / runs))), c = L[Math.floor(R() * L.length)]; room(k, x0 + (x1 - x0) * a / nx, y0 + j * sy, x0 + (x1 - x0) * b / nx, y0 + (j + n) * sy, z, b - a, n, LAMPS[c] || c); a = b; }
    if (k.lod === 0) { const s = (x1 - x0) / nx, w = Math.min(0.09, s * 0.03); for (let i = 0; i <= nx; i++) k.box(x0 + i * s - w, y0, z, x0 + i * s + w, y0 + ny * sy, z + 0.16, 'dark', '+x-x+z', 1.5); for (let j = 0; j <= ny; j++) k.box(x0, y0 + j * sy - 0.14, z, x1, y0 + j * sy + 0.10, z + 0.12, 'dark', '+y-y+z', 1.5); }      // ULTRA: the frames of the panes stand out
    return k;
  }
  function prism(k, x0, z0, x1, z1, y0, y1, o) {
    o = o || {}; const X = (x1 - x0) / 2, Z = (z1 - z0) / 2, ny = Math.max(1, Math.round((y1 - y0) / (o.sy || 3.6))), sy = (y1 - y0) / ny, near = k.lod < 2, m = o.mat || 'hull', out = o.out || 0.7, skin = o.skin || 'floors', d = near ? out : Math.max(0.5, out), a = X - out, b = Z - out, fins = skin === 'fins' || skin === 'grid', P = o.parapet === undefined ? 1.1 : o.parapet;
    return k.at((x0 + x1) / 2, 0, (z0 + z1) / 2, 0, () => {
      if (k.lod > 2) { glass(k, X - 1.1, Z - 1.1, y0, ny, sy, { far: fins ? o.finMat || m : m, up: skin === 'fins', share: skin === 'grid' ? 0.42 : skin === 'wall' ? 0.7 : 0.34, lights: o.lights, room: o.room || 4 }); if (o.roof !== false) k.quad([-X, y1, Z], [X, y1, Z], [X, y1, -Z], [-X, y1, -Z], 'conc', 0.8); return; }
      if (skin === 'wall') { k.box(-X + 0.2, y0, -Z + 0.2, X - 0.2, y1, Z - 0.2, m, '+x-x+z-z'); four(k, X - 0.2, Z - 0.2, (w, side) => { if (!o.sides || o.sides.includes(side)) rooms(k, -w * 0.32, y0 + sy, w * 0.32, ny - 2, sy, Math.max(1, Math.round(w * 0.64 / 4)), { z: 0.12, group: o.group || 2, lights: o.lights }); }); }
      else glass(k, a, b, y0, ny, sy, { room: o.room || 3.6, group: o.group || (fins ? 3 : 1), runs: o.runs, lights: o.lights });
      if (skin === 'floors') for (let i = 0; i <= ny; i += o.step || 1) belt(k, a, b, y0 + i * sy - (i ? 0.5 : 0), y0 + i * sy + (i === ny ? P : i ? 0.6 : 0.9), d, m, { inner: i === ny && P > 0.4 ? y1 : 0, shade: 1 - (i % 3 === 1 ? 0.05 : 0), lean: o.lean && i % 2 }); if (skin === 'floors' && k.lod === 0 && d > 0.5) for (let i = 1; i < ny; i++) belt(k, a, b, y0 + i * sy + 1.42, y0 + i * sy + 1.50, d - 0.08, 'steel', { under: true });
      if (fins) {
        const st = o.fin || 3.2, w = o.finW || 0.5, s = o.finMat || m, up = o.finUp || 0; four(k, a, b, (W) => { const n = Math.max(1, Math.round((W + 2 * d) / st)); for (let i = 0; i < n; i++) { const x = -W / 2 - d + (W + 2 * d) * (i + 0.5) / n; k.box(x - w / 2, y0, 0, x + w / 2, y1 + up, d, s, near ? (up ? '+x-x+y+z' : '+x-x+z') : '+z'); if (up && near) k.box(x - w / 2, y1 + 0.2, -0.05, x + w / 2, y1 + up, 0, s, '-z'); } });
        for (let i = 0; i <= ny; i += skin === 'grid' ? 1 : o.every || 6) belt(k, a, b, y0 + i * sy - (i ? 0.45 : 0), y0 + i * sy + 0.55, skin === 'grid' ? d * 0.5 : d * 0.9, m, { shade: 0.96 }); belt(k, a, b, y1 - 0.4, y1 + (up ? 0.3 : P), d, m, { inner: up ? 0 : y1 });
      }
      if (o.roof !== false) k.quad([-a, y1 + 0.04, b], [a, y1 + 0.04, b], [a, y1 + 0.04, -b], [-a, y1 + 0.04, -b], 'apron', 0.62);
    });
  }
  function glass(k, X, Z, y0, ny, sy, o) { o = o || {}; return four(k, X, Z, (w, side) => { if (!o.sides || o.sides.includes(side)) rooms(k, -w / 2, y0, w / 2, ny, sy, Math.max(1, Math.round(w / (o.room || 4))), o); }); }
  // the movers' table (sf_kit.js) has 63 rows for everything: what turns for its own sake on a roof stands still
  function still(k, fn) { k.move = (o, draw) => { draw(k); return k; }; fn(); delete k.move; return k; }
  function ac(k, x, y, z, w, h, d, m) {
    if (!k.see(Math.max(w, d) * 0.5)) return k; k.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, m || 'hull2', '+x-x+y+z-z'); if (k.lod > 1) return k; const a = w * 0.40, b = d * 0.38;
    if (k.lod === 0) still(k, () => k.on([x, y + h, z], '+y', () => { const n = Math.max(1, Math.round(w / d)); for (let i = 0; i < n; i++) k.fan(-w / 2 + w * (i + 0.5) / n, 0, Math.min(w / n, d) * 0.36); })); else k.quad([x - a, y + h + 0.05, z + b], [x + a, y + h + 0.05, z + b], [x + a, y + h + 0.05, z - b], [x - a, y + h + 0.05, z - b], 'grille');
    return k.quad([x - a, y + h * 0.18, z + d / 2 + 0.04], [x + a, y + h * 0.18, z + d / 2 + 0.04], [x + a, y + h * 0.8, z + d / 2 + 0.04], [x - a, y + h * 0.8, z + d / 2 + 0.04], 'grille');
  }
  function duct(k, x0, y0, z0, x1, y1, z1, m) { return k.see(1.2) ? k.box(x0, y0, z0, x1, y1, z1, m || 'steel', '+x-x+y+z-z') : k; }
  function tank(k, x, y, z, r, h, m) { if (k.lod === 0) return k.tank(x, y, z, r, h, { mat: m }); if (!k.see(r)) return k; return k.on([x, y, z], '+y', () => k.lathe([[r, 0], [r, h - r * 0.28], [0, h]], { seg: 10 }, m || 'hull')); }
  function mast(k, x, y, z, h, o) {
    if (k.lod === 0) return k.mast(x, y, z, h, o); if (!k.see(h * 0.25)) return k; const r = 0.10 + h * 0.012; k.tube([x, y, z], [x, y + h, z], r, r * 0.4, 5, 'steel', false); if (k.lod > 1) return k;
    for (const [f, w] of [[0.55, 0.16], [0.78, 0.10]]) k.box(x - h * w, y + h * f, z - 0.09, x + h * w, y + h * f + 0.2, z + 0.09, 'iron', '+y+z-z'); return o && o.beacon === false ? k : lampBox(k, x, y + h, z, 0.24, 'red', 'blink');
  }
  // a lamp as a small cube: seen from far
  function lampBox(k, x, y, z, s, colour, program, phase) { const was = k.mb.lamp, r = Math.max(s, SF.MeshBuilder.MISS[k.lod] * 0.36); k.mb.lamp = program ? SF.lamp(program, phase) : 0; k.box(x - r, y, z - r, x + r, y + r * 1.6, z + r, colour, '+x-x+y+z-z'); k.mb.lamp = was; k.at(x, y, z, 0, () => k._note([0, r, 0], colour, 0.4, 10, program ? SF.lamp(program, phase) : 0)); return k; }
  // light that a house throws on what stands around it (ULTRA takes it into the list of lights: ObjectLayer.shine); nothing is drawn
  const pool = (k, x, y, z, colour, power, radius, lamp) => k.at(0, 0, 0, 0, () => k._note([x, y, z], LAMPS[colour] || colour, power, radius, lamp || 0));
  // people, on ULTRA from near: they tell how big a thing is. L: [[x, y, z], ...]
  const people = (k, L) => { if (k.lod === 0) for (const [x, y, z] of L) k.person(x, y, z); return k; };
  // steam from a chimney (HIGH, ULTRA): where, how wide in metres, how much (0..1). ObjectLayer.breathe lets it rise
  const plume = (k, x, y, z, size, much) => { (k.mb.plumes || (k.mb.plumes = [])).push({ at: [x, y, z], size, much }); return k; };
  function pad(k, x, y, z, r) {
    if (!k.see(r)) return k; k.on([x, y + 0.06, z], '+y', () => { k.sign(0, 0, r * 2, r * 2, 'ring', { paint: 'line', on: 'deck', out: 0.02 }); if (k.lod > 2) return; const s = r * 0.42, w = r * 0.13; k.mat('white'); k.mb.mat[0] = 0; for (const q of [-1, 1]) k._q([q * s - w, -s * 1.25, 0.05], [q * s + w, -s * 1.25, 0.05], [q * s + w, s * 1.25, 0.05], [q * s - w, s * 1.25, 0.05]); k._q([-s, -w, 0.05], [s, -w, 0.05], [s, w, 0.05], [-s, w, 0.05]); });
    if (k.lod < 2) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) lampBox(k, x + a * r * 0.95, y, z + b * r * 0.95, 0.22, 'green'); return k;
  }
  function dish(k, x, y, z, r, yaw) { if (k.lod === 0) return k.dish(x, y, z, r, { still: true }); if (!k.see(r)) return k; return k.at(x, y, z, yaw || 0, () => { k.tube([0, 0, 0], [0, r * 0.8, 0], r * 0.14, r * 0.12, 4, 'iron', false); k.mb.push().translate(0, r * 0.9, 0).rotateX(-0.9); k.lathe([[0, 0], [r * 0.6, r * 0.14], [r, r * 0.36]], { seg: 9 }, 'hull'); k.lathe([[r, r * 0.36], [r * 0.6, r * 0.17], [0, r * 0.03]], { seg: 9 }, 'hull', 0.8); k.mb.pop(); }); }

  function lobby(k, X, Z, h, o) {                                          // a tall ground floor, lit all night, under the edge of the house; canopies at two doors
    if (k.lod > 2) return k; glass(k, X - 2.4, Z - 2.4, 0.35, 1, h - 0.35, { lights: ['warm', 'late'], room: 5, runs: 1 }); if (k.lod > 1) return k; people(k, [[-2.4, 0.35, Z + 1], [1.6, 0.35, Z + 1.8], [3.4, 0.35, -Z - 1], [X * 0.6, 0.35, Z + 0.4]]); for (const q of [-1, 1]) { pool(k, 0, h * 0.5, q * (Z + 5), 'warm', 0.8, 36); pool(k, q * (X + 5), h * 0.5, 0, 'warm', 0.6, 32); }
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1]]) k.box(x * (X - 0.9) - 0.7, 0.3, z * (Z - 0.9) - 0.7, x * (X - 0.9) + 0.7, h, z * (Z - 0.9) + 0.7, 'conc', '+x-x+z-z');
    for (const s of [-1, 1]) k.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => { k.box(-4.6, h * 0.62, Z - 2.4, 4.6, h * 0.62 + 0.5, Z + 2.2, (o && o.mat) || 'band'); k.quad([-4, h * 0.62 - 0.03, Z + 1.8], [-4, h * 0.62 - 0.03, Z - 2], [4, h * 0.62 - 0.03, Z - 2], [4, h * 0.62 - 0.03, Z + 1.8], 'warm'); }); return k;
  }

  // ---- MORE OF THE TOOLBOX, for round and leaning things
  const TAU = Math.PI * 2;
  // n flat walls round the axis, the first one looks to +z: r how far they stand from it, fn(width, i) in the frame of each wall. corner(...): a point on the edge between i and i + 1
  function facets(k, n, r, fn) { const w = 2 * r * Math.tan(Math.PI / n); for (let i = 0; i < n; i++) { const a = i / n * 6.2831853; k.on([Math.sin(a) * r, 0, Math.cos(a) * r], [[Math.sin(a), 0, Math.cos(a)], [0, 1, 0]], () => fn(w, i)); } return k; }
  const ringN = (k, n, P, m, sh) => k.on([0, 0, 0], '+y', () => k.lathe(P.map(([r, y]) => [r / Math.cos(Math.PI / n), y]), { seg: n, flat: true, turn: n % 4 ? 0 : 0.5 }, m, sh));
  // green(...): a hedge or a lawn as a box. tree: a round one, h high. room(...): one wall of lit rooms. slant: a block whose walls lean, half sizes at the foot and at the top, without its underside.
  // cone: rooms on a ring of n walls that lean from the radius r0 (height y0) to r1 (y1). strut: a flat bar seen from both sides
  const GREEN = [0.20, 0.30, 0.12];
  const green = (k, x0, y0, z0, x1, y1, z1) => { own(k, GREEN, 0.95, 6); return k.box(x0, y0, z0, x1, y1, z1, null, '+x-x+y+z-z'); };
  function tree(k, x, y, z, h) { if (!k.see(h * 0.3)) return k; own(k, [0.17 + (h % 1) * 0.06, 0.29, 0.10], 0.95, 6); k.on([x, y, z], '+y', () => k.lathe([[0, h * 0.22], [h * 0.30, h * 0.42], [h * 0.24, h * 0.80], [0, h]], { seg: k.lod ? 6 : 12, smooth: true })); if (k.lod < 2) k.tube([x, y, z], [x, y + h * 0.4, z], 0.18, 0.12, 4, [0.24, 0.17, 0.11], false); return k; }
  function slant(k, y0, a0, b0, y1, a1, b1, m, sh, o) { const [x, z] = (o && o.to) || [0, 0], q = (...p) => k.quad(...p, m, sh); q([-a0, y0, b0], [a0, y0, b0], [x + a1, y1, z + b1], [x - a1, y1, z + b1]); q([a0, y0, -b0], [-a0, y0, -b0], [x - a1, y1, z - b1], [x + a1, y1, z - b1]); q([a0, y0, b0], [a0, y0, -b0], [x + a1, y1, z - b1], [x + a1, y1, z + b1]); q([-a0, y0, -b0], [-a0, y0, b0], [x - a1, y1, z + b1], [x - a1, y1, z - b1]); if (o && o.top) q([x - a1, y1, z + b1], [x + a1, y1, z + b1], [x + a1, y1, z - b1], [x - a1, y1, z - b1]); return k; }
  function cone(k, n, r0, y0, r1, y1, nx, ny, L, turn) {
    const c = 1 / Math.cos(Math.PI / n), R = k.rng(r0, y0, r1, n); for (let i = 0; i < n; i++) {
      const a = (i - 0.5 + (turn || 0)) / n * TAU, b = (i + 0.5 + (turn || 0)) / n * TAU, p = (w, r, y) => [Math.sin(w) * r * c, y, Math.cos(w) * r * c], l = LAMPS[L[Math.floor(R() * L.length)]], u = Math.floor(R() * 40), v = Math.floor(R() * 40);
      k.mb.setMaterial(l[0], l[1], l[2], 1, 0, 0.1, 1, 20); k._uv(p(a, r0, y0), p(b, r0, y0), p(b, r1, y1), p(a, r1, y1), u, v, u + nx, v + ny);
    } return k;
  }
  function strut(k, a, b, w, up) { const d = [0, 1, 2].map((i) => b[i] - a[i]), q = up || [0, 1, 0], s = [d[1] * q[2] - d[2] * q[1], d[2] * q[0] - d[0] * q[2], d[0] * q[1] - d[1] * q[0]], l = Math.hypot(...s) || 1, o = s.map((v) => v / l * w / 2), P = [[-1, a], [1, a], [1, b], [-1, b]].map(([m, p]) => p.map((v, i) => v + m * o[i])); k._q(...P); k._q(P[1], P[0], P[3], P[2]); return k; }

  // ---- SKYSCRAPER (T_OFFICE): +-1 | +-1 | 0 .. 3.99, the same 3.99 .. 7.98, the head +-0.5 to 9.04: 128 m high, 145 with its head. It is what one steers by on the land maps: three
  // towers known by their outline, two dresses each. Shot down, the upper half and the head fall off as bodies of their own (sf_debris_view.js): nothing passes the joint in one piece
  const JOINT = [62, 66], SKY = [
    { hull: [0.735, 0.725, 0.695], hull2: [0.255, 0.285, 0.315], band: [0.075, 0.285, 0.325], line: [0.88, 0.38, 0.08] }, { hull: [0.50, 0.335, 0.235], hull2: [0.195, 0.19, 0.19], band: [0.66, 0.60, 0.49], line: [0.92, 0.66, 0.24] },
    { hull: [0.75, 0.745, 0.72], hull2: [0.20, 0.245, 0.28], band: [0.17, 0.37, 0.31], line: [0.90, 0.60, 0.20] }, { hull: [0.665, 0.585, 0.455], hull2: [0.135, 0.205, 0.19], band: [0.50, 0.325, 0.14], line: [0.86, 0.80, 0.66] },
    { hull: [0.72, 0.71, 0.68], hull2: [0.385, 0.415, 0.435], band: [0.52, 0.235, 0.145], line: [0.90, 0.62, 0.20] }, { hull: [0.62, 0.545, 0.43], hull2: [0.225, 0.24, 0.25], band: [0.10, 0.305, 0.335], line: [0.88, 0.40, 0.10] },
  ];
  // the gate: two slabs back to back, moved against each other, a canyon of lit glass between them; bridges cross it and the head closes it. A line of light runs up every end wall
  function buildGateTower(d) {
    const k = kit(13 + d, 0.45, Object.assign({ base: 'city' }, SKY[d])), near = k.lod < 2, B = 8.6, T = 122.6, L = ['dark', 'pale', 'dusk', 'dark', 'pale', 'dusk', 'dark', 'soft']; found(k, 16.8, 16.8); lobby(k, 16.4, 16.4, 7.4, { mat: 'line' });
    k.box(-15.9, 7.4, -15.9, 15.9, B, 15.9, 'hull', near ? '+x-x+y-y+z-z' : '+x-x+y+z-z');
    for (const s of [-1, 1]) {
      const z0 = s < 0 ? -15.6 : -11.4, z1 = s < 0 ? 11.4 : 15.6, w = z1 - z0 - 2.8, zm = (z0 + z1) / 2, x0 = s < 0 ? -15.6 : 5.2, x1 = s < 0 ? -5.2 : 15.6;
      [[B, JOINT[0]], [JOINT[1], T]].forEach(([a, b], h) => {
        const ny = 15, sy = (b - a) / ny, up = h ? (s < 0 ? 8.4 : 5.0) : 0; for (const [p, q] of [[z0, z0 + 1.4], [z1 - 1.4, z1]]) k.box(x0, a, p, x1, b + up, q, 'hull', near ? '+x-x+z-z' + (up ? '+y' : '') : '+x-x+z-z');
        for (const f of [1, -1]) k.on([(x0 + x1) / 2, 0, f > 0 ? z1 : z0], f > 0 ? '+z' : '-z', () => { if (k.lod > 2) k.quad([-0.9, a + 1, 0.3], [0.9, a + 1, 0.3], [0.9, b, 0.3], [-0.9, b, 0.3], 'warm', 0.75); else room(k, -0.9, a + 1.4, 0.9, b + up * 0.5, 0.08, 1, ny, LAMPS[s * f > 0 ? 'warm' : 'cold']); });
        k.on([s * 14.7, 0, zm], s > 0 ? '+x' : '-x', () => {
          rooms(k, -w / 2, a, w / 2, ny, sy, 8, { group: 3, runs: 2, lights: L, far: 'hull2' }); if (k.lod > 2) return; const n = near ? 7 : 4; for (let i = 0; i < n; i++) { const x = -w / 2 + w * (i + 0.5) / n; k.box(x - 0.24, a, 0, x + 0.24, b + (h ? 1.2 : 0), 0.85, 'hull', near ? '+x-x+z' : '+z'); }
          for (let i = 0; i <= 3; i++) k.box(-w / 2, a + (b - a) * i / 3 - (i ? 0.35 : 0), 0, w / 2, a + (b - a) * i / 3 + 0.45, 0.42, 'hull2', near ? '+z+y' : '+z');
        });
        k.on([s * 6.0, 0, zm], s > 0 ? '-x' : '+x', () => rooms(k, -w / 2, a, w / 2, ny, sy, 8, { group: 3, runs: 2, lights: ['warm', 'soft', 'warm', 'dim', 'warm', 'late'], far: GLOW }));
      });
      k.quad([x0, T, z1 - 1.4], [x1, T, z1 - 1.4], [x1, T, z0 + 1.4], [x0, T, z0 + 1.4], 'apron', 0.62); k.box(x0 + 0.5, JOINT[0], z0 + 0.5, x1 - 0.5, JOINT[1], z1 - 0.5, 'dark', '+x-x+z-z');
      if (near) { k.box(x0, JOINT[0] - 0.05, z0, x1, JOINT[0], z1, 'hull', '+y'); k.on([s * 15.1, 0, zm], s > 0 ? '+x' : '-x', () => { k.quad([-w / 2, JOINT[0] + 0.7, 0.1], [w / 2, JOINT[0] + 0.7, 0.1], [w / 2, JOINT[1] - 0.7, 0.1], [-w / 2, JOINT[1] - 0.7, 0.1], 'grille'); }); ac(k, s * 11.8, T, zm + s * 5.6, 5.0, 2.2, 6); ac(k, s * 12, T, zm - s * 9.4, 4.2, 1.8, 3.6); lampBox(k, s * 10.4, T + (s < 0 ? 8.4 : 5), s < 0 ? z0 + 0.7 : z1 - 0.7, 0.34, 'red', 'blink'); }
    }
    if (near) { tank(k, -11.4, T, 3.4 - 9, 1.6, 3.6); dish(k, 11.4, T, -3.4, 2.3, 2.4); }
    for (const [y, z] of [[34.4, 5.4], [JOINT[0] - 0.2, 0], [93.6, -5.4]]) {                                                    // the bridges
      const w = y === JOINT[0] ? 6.4 : 2.8, h = 4.4, x = 6; k.box(-x, y, z - w, x, y + 0.9, z + w, 'band', '+z-z-y'); k.box(-x, y + h - 0.8, z - w, x, y + h, z + w, 'hull', '+z-z+y'); if (k.lod < 3) for (const f of [1, -1]) k.on([0, 0, z + f * (w - 0.3)], f > 0 ? '+z' : '-z', () => room(k, -x, y + 0.9, x, y + h - 0.8, 0, 4, 1, LAMPS.warm)); else k.box(-x, y + 0.9, z - w + 0.3, x, y + h - 0.8, z + w - 0.3, 'warm', '+z-z', 0.6);
    }
    const Q = 8.2, H0 = 121.4, H1 = 9.04 * H; k.box(-Q, H0, -Q, Q, H0 + 1.6, Q, 'hull', '+x-x+z-z'); k.quad([-Q, H0, -Q], [Q, H0, -Q], [Q, H0, Q], [-Q, H0, Q], 'hull', 0.8); if (k.lod < 3) k.quad([-4, H0 - 0.05, -Q + 1], [4, H0 - 0.05, -Q + 1], [4, H0 - 0.05, Q - 1], [-4, H0 - 0.05, Q - 1], 'warm');      // the head: its lit floor hangs over the canyon
    prism(k, -Q, -Q, Q, Q, H0 + 1.6, 132.6, { skin: 'grid', sy: 4.8, fin: 5.4, finW: 0.6, mat: 'hull', parapet: 0.9, group: 1, runs: 1, room: 4, lights: ['warm', 'late', 'warm'] }); k.box(-6.6, 132.6, -6.6, 6.6, H1 - 2.2, 6.6, 'band', '+x-x+z-z'); if (!(k.lod > 2)) four(k, 6.6, 6.6, () => { for (const x of near ? [-4.3, 0, 4.3] : [0]) { const v = near ? 1.8 : 5.6; k.quad([x - v, 134, 0.08], [x + v, 134, 0.08], [x + v, H1 - 3.2, 0.08], [x - v, H1 - 3.2, 0.08], 'grille', 0.8); } });
    k.box(-Q, H1 - 2.2, -Q, Q, H1 - 0.9, Q, 'hull', near ? '+x-x+y-y+z-z' : '+x-x+y+z-z'); if (near) { four(k, Q, Q, (w) => k.strip(0, H1 - 1.5, w * 0.86, 0.4, 'line', { power: 0.3 })); ac(k, 3.6, H1 - 0.9, 3.2, 4.6, 1.8, 4.6); dish(k, -4, H1 - 0.9, 4, 1.9, 0.6); } mast(k, -3.4, H1 - 0.9, -3.4, 13); mast(k, 3.8, H1 - 0.9, -4, 8.5); return k.mb;
  }
  // the crown: a round tower, twelve blades that stand on feet, run up between the glass and open over the roof; a garden and the lamp room in the middle of them
  function buildCrownTower(d) {
    const k = kit(13 + d, 0.45, Object.assign({ base: 'city' }, SKY[d])), near = k.lod < 2, far = k.lod > 2, n = 12, R = 14.1, T = 121.6, L = ['dark', 'dim', 'soft', 'dark', 'warm', 'dim', 'dark', 'soft', 'dark']; k.on([0, 0, 0], '+y', () => k.lathe([[18.0, -11], [18.0, 0.35], [0, 0.35]], { seg: n, flat: true, turn: 0 }, 'conc', 0.8));
    facets(k, n, R, (w, i) => {
      if (far) { for (const [a, b] of [[0.35, JOINT[0]], [JOINT[1], T]]) rooms(k, -w / 2, a, w / 2, 16, (b - a) / 16, 2, { far: i % 3 ? 'hull2' : 'hull' }); k.quad([-w / 2, JOINT[0], -0.2], [w / 2, JOINT[0], -0.2], [w / 2, JOINT[1], -0.2], [-w / 2, JOINT[1], -0.2], 'dark'); return; }
      k.on([0, 0, -1.8], '+z', () => room(k, -w / 2 * 0.88, 0.35, w / 2 * 0.88, 9.4, 0, 2, 1, LAMPS.warm)); for (const [a, b, h] of [[9.4, JOINT[0], 0], [JOINT[1], T, 1]]) { const N = h ? 15 : 14; rooms(k, -w / 2, a, w / 2, N, (b - a) / N, 2, { group: near ? 4 : 8, runs: 1, lights: L }); }
      k.quad([-w / 2, JOINT[0], -0.4], [w / 2, JOINT[0], -0.4], [w / 2, JOINT[1], -0.4], [-w / 2, JOINT[1], -0.4], 'grille');
    });
    const plate = (y, r, h, m) => ringN(k, n, near ? [[r, y], [r, y + h], [R - 0.5, y + h]] : [[r, y], [r, y + h]], m); if (!far) { plate(9.0, 15.4, 1.0, 'hull'); for (const y of [26.6, 44.4, 84, 102.8]) plate(y, 14.9, 0.7, 'hull'); } plate(JOINT[0] - 0.8, 15.3, 0.9, 'hull'); plate(JOINT[1] - 0.1, 15.3, 0.9, 'hull'); plate(T - 0.4, 15.4, 1.2, 'hull');
    ringN(k, n, [[R, T + 0.2], [0, T + 0.2]], 'apron', 0.62); if (!far) { own(k, [0.20, 0.30, 0.12], 0.95, 6); ringN(k, n, [[13.2, T + 0.7], [13.0, T + 1.9], [11.2, T + 1.9], [11.0, T + 0.2]]); }
    for (let i = 0; i < n; i++) {                                                                                         // the blades: [y, inside, outside]
      const a = (i + 0.5) / n * 6.2831853, P = !near ? [[0, 14, 16.6], [JOINT[0], 14, 15.8], null, [JOINT[1], 14, 15.8], [T, 14, 16.0], [135.6, 16.0, 17.4]] : [[0, 14, 17.0], [9.6, 14, 15.9], [JOINT[0] + 1, 14, 15.9], null, [JOINT[1] - 1, 14, 15.9], [T - 6, 14, 15.9], [T + 5, 14.4, 16.5], [136.4, 16.4, 17.7]];
      k.at(0, 0, 0, a, () => { for (let j = 0; j < P.length - 1; j++) { const p = P[j], q = P[j + 1], t = 0.55, u = j > P.length - 3 ? 0.22 : t; if (!p || !q) continue; k.mat('hull'); k._q([-t, p[0], p[2]], [t, p[0], p[2]], [u, q[0], q[2]], [-u, q[0], q[2]]); if (far || (!near && j < P.length - 2)) continue; k._q([t, p[0], p[2]], [t, p[0], p[1]], [u, q[0], q[1]], [u, q[0], q[2]]); k._q([-t, p[0], p[1]], [-t, p[0], p[2]], [-u, q[0], q[2]], [-u, q[0], q[1]]); if (j > P.length - 4) { k._q([t, p[0], p[1]], [-t, p[0], p[1]], [-u, q[0], q[1]], [u, q[0], q[1]]); } } });
      if (near && i % 3 === 0) k.at(0, 0, 0, a, () => lampBox(k, 0, 136.3, 17.0, 0.3, 'red', 'blink', 0));
    }
    const H1 = 9.04 * H, m = 8, q = 7.6; facets(k, m, q - 0.8, (w) => { if (far) { k.quad([-w / 2, T, 0], [w / 2, T, 0], [w / 2, 139, 0], [-w / 2, 139, 0], 'warm', 0.45); return; } room(k, -w / 2, T + 0.2, w / 2, 132.6, 0, 2, 3, LAMPS.late); room(k, -w / 2, 134, w / 2, 139.6, 0, 1, 1, LAMPS.warm); });      // the lamp room
    const ring = (P, mat) => ringN(k, m, P, mat); ring([[q - 0.8, 132.4], [q + 0.6, 132.8], [q + 0.6, 134.0], [q - 0.8, 134.2]], 'hull'); ring([[q - 0.8, 139.4], [q + 0.9, 140.2], [q + 0.9, 141.2], [4.6, H1 - 1.2], [0, H1 - 0.8]], 'band'); if (!far) ring([[q + 0.62, 133.1], [q + 0.62, 133.6]], 'line');
    mast(k, 0, H1 - 1, 0, 14); return k.mb;
  }
  // the stack: five houses put on each other, each one moved out to another side; lit glass floors between them, gardens where a roof is free, a landing place on the head
  function buildStackTower(d) {
    const k = kit(13 + d, 0.45, Object.assign({ base: 'city' }, SKY[d])), near = k.lod < 2, far = k.lod > 2, S = 13.0, L = [['dark', 'warm', 'dim', 'dark', 'soft'], ['dark', 'pale', 'dusk', 'dark', 'pale', 'dusk'], ['late', 'dim', 'dark', 'late', 'dim', 'dark'], ['dark', 'soft', 'dim', 'warm', 'dark'], ['pale', 'dusk', 'dark', 'pale']]; found(k, 16.8, 16.8); lobby(k, 15.8, 15.8, 7.6, { mat: 'line' }); if (!far) k.box(-15.9, 7.6, -15.9, 15.9, 8.5, 15.9, 'hull', '+x-x+y+z-z');
    const P = [[8.4, 33.6, -2.4, 2.4, 'floors', 'hull'], [37.4, JOINT[0] - 0.4, 2.5, -1.0, 'fins', 'hull2'], [JOINT[1], 88.4, -1.6, -2.6, 'floors', 'band'], [91.8, 113.4, 2.4, 2.2, 'grid', 'hull'], [116.4, 127.4, -1.2, 0.6, 'floors', 'hull2']];
    P.forEach(([a, b, x, z, skin, m], i) => {
      const s = i === 4 ? 11.6 : S, ny = Math.round((b - a) / 3.6), Q = P[i + 1], y = Q ? Q[0] : 0; k.at(x, 0, z, 0, () => prism(k, -s, -s, s, s, far && !i ? 0.35 : a, b, { skin, sy: (b - a) / ny, mat: m, out: skin === 'fins' ? 1.0 : 0.8, fin: skin === 'grid' ? 5.2 : 3.7, finW: skin === 'grid' ? 0.9 : 0.6, every: 99, finMat: 'hull', group: 2, runs: near && i % 2 ? 2 : 1, room: 3.7, lights: L[i], parapet: 0.9, lean: true }));
      if (near && i) k.quad([x - s + 0.6, a, z - s + 0.6], [x + s - 0.6, a, z - s + 0.6], [x + s - 0.6, a, z + s - 0.6], [x - s + 0.6, a, z + s - 0.6], 'dark'); if (!Q) return;      // its underside, seen where it stands out
      const X = (x + Q[2]) / 2, Z = (z + Q[3]) / 2, g = 9.6; k.at(X, 0, Z, 0, () => { if (far) k.box(-g, b, -g, g, y, g, 'dark', '+x-x+z-z'); else glass(k, g, g, b, 1, y - b, { lights: ['warm', 'late'], room: 4, runs: 1 }); });
      if (far) return; const gx = x - Q[2], gz = z - Q[3]; own(k, [0.19, 0.29, 0.11], 0.95, 6); if (Math.abs(gx) > 2) { const u = x + Math.sign(gx) * (S - 1.9); k.box(u - 0.9, b, z - S + 2, u + 0.9, b + 1.6, z + S - 2, null, '+x-x+y+z-z'); } if (Math.abs(gz) > 2) { const u = z + Math.sign(gz) * (S - 1.9); k.box(x - S + 4, b, u - 0.9, x + S - 4, b + 1.6, u + 0.9, null, '+x-x+y+z-z'); }
    });
    const H1 = 9.04 * H, q = 8.1; prism(k, -q, -q, q, q, 127.4, H1 - 1.2, { skin: 'grid', sy: 5.2, fin: 4, finW: 0.7, mat: 'hull', group: 1, runs: 1, room: 4, lights: ['warm', 'late', 'dim'], parapet: 0.5 }); pad(k, 0, H1 - 1.1, 0, 6.9); if (!far) { ac(k, 9.2 - 1.2, 127.4, 9.4 + 0.6, 4.2, 1.8, 2.4); k.box(-9.6, 127.4, -10.4, -6, 130.6, -8.4, 'hull2', '+x-x+y+z-z'); } mast(k, -11.2, 127.4, -9.6, 24); return k.mb;
  }

  // ---- GUN1 +-0.5 | +-0.5 | 0 .. 0.75 (16 x 16 x 12 m): a sunk ring of concrete, in it a low turret with two long barrels. GUN2 .. 0.06 .. 1.25 (20 m high): a pillbox with
  // firing slits, on it a broad turret with two heavy barrels. The turret is a part of its own that turns to the pilot (aim, sf_objects.js): a gun looks at you. What shoots says
  // so from afar: dark olive steel, striped rims, a red eye between the barrels
  const GUN = { base: 'city', hull: [0.315, 0.325, 0.25], hull2: [0.215, 0.225, 0.19], band: [0.215, 0.225, 0.19], dark: [0.11, 0.115, 0.11], iron: [0.20, 0.205, 0.21], conc: [0.50, 0.485, 0.45], line: [0.62, 0.10, 0.05] };
  // an outline with cut corners at the height y: half width w, from z = -b to f. two of them make a wedge of the kit
  const cut8 = (w, b, f, c, y) => [[w, y, f - c], [w, y, -b + c], [w - c, y, -b], [-w + c, y, -b], [-w, y, -b + c], [-w, y, f - c], [-w + c, y, f], [w - c, y, f]];
  const ring8 = (k, y, P, m, s) => k.on([0, y, 0], '+y', () => k.lathe(P, { seg: 8, flat: true, turn: 0.5 }, m, s));
  function barrel(k, a, b, r) {                                             // jacket, tube, muzzle, a red coil
    return k._along(a, b, (L) => {
      if (k.lod > 2) { k.box(-r * 1.2, -r * 1.2, 0, r * 1.2, r * 1.2, L, 'iron', '+x-x+y-y+z'); return; } const n = k.lod > 1 ? 5 : k.lod ? 7 : 16; k.lathe([[r * 1.75, -0.5], [r * 1.75, L * 0.34], [r * 1.05, L * 0.40], [r * 0.92, L * 0.84]], { seg: n }, 'iron'); if (k.lod < 2) k.lathe([[r * 0.95, L * 0.83], [r * 1.65, L * 0.86], [r * 1.65, L], [r * 0.8, L], [r * 0.75, L * 0.9]], { seg: n }, 'dark'); else k.lathe([[r * 1.4, L * 0.85], [r * 1.4, L], [0, L]], { seg: n }, 'dark');
      if (k.lod === 0) for (let i = 0; i < 6; i++) k.lathe([[r * 1.76, 0.4 + i * L * 0.05], [r * 1.95, 0.5 + i * L * 0.05], [r * 1.95, 0.7 + i * L * 0.05], [r * 1.76, 0.8 + i * L * 0.05]], { seg: n }, 'steel');
    });
  }
  function buildGunBase(kind) {
    const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: GUN, seed: 30 + kind, age: 0.75 }), near = k.lod < 2;
    if (kind === 1) {
      ring8(k, 0, [[9.4, -10], [9.2, 0.4], [8.6, 3.7], [6.9, 3.7]], 'conc'); if (k.lod < 3) ring8(k, 3.72, [[8.6, 0], [8.0, 0]], 'stripe'); ring8(k, 0, [[6.9, 3.7], [6.9, 1.8], [0, 1.8]], 'conc', 0.7);
      if (near) { k.at(0, 0, 0, Math.PI, () => { k.box(-1.6, 1.2, 7.0, 1.6, 4.1, 9.4, 'hull2', '+x-x+y+z'); k.quad([-1.0, 0.4, 9.42], [1.0, 0.4, 9.42], [1.0, 2.8, 9.42], [-1.0, 2.8, 9.42], 'dark'); }); for (const [x, z] of [[-6.9, 4.2], [6.7, -4.6]]) k.box(x - 0.9, 3.6, z - 1.3, x + 0.9, 4.9, z + 1.3, 'hull', '+x-x+y+z-z'); }
      return mb;
    }
    const T = 9.2; ring8(k, 0, [[9.4, -10], [9.2, 0.4], [8.5, 1.4], [8.1, 1.4]], 'conc', 0.8); ring8(k, 1.4, [[8.1, 0], [7.5, T - 3.0]], 'conc'); ring8(k, T - 1.6, [[7.5, 0], [8.5, 0.7], [8.5, 1.8], [0, 1.8]], 'conc'); if (k.lod < 3) ring8(k, T - 0.9, [[8.55, 0.15], [8.55, 0.95]], 'stripe');
    if (k.lod < 3) for (let i = 0; i < 4; i++) k.at(0, 0, 0, i * Math.PI / 2, () => { const z = 7.4; if (i === 2 && near) { k.quad([-1.1, 1.4, z + 0.12], [1.1, 1.4, z + 0.12], [1.1, 4.6, z + 0.12], [-1.1, 4.6, z + 0.12], 'dark'); k.box(-1.5, 4.6, z - 0.4, 1.5, 5.0, z + 0.7, 'hull2', '+x-x+y-y+z'); return; } if (near) k.box(-2.7, 3.7, z - 0.4, 2.7, 6.3, z + 0.35, 'hull2', '+x-x+y-y+z'); const f = z + (near ? 0.4 : 0.3); k.quad([-2.1, 4.5, f], [2.1, 4.5, f], [2.1, 5.4, f], [-2.1, 5.4, f], 'dark'); k.mb.setMaterial(1, 0.16, 0.05, 1, 0.9, 0.3, 0, 0); k._q([-1.8, 4.75, f + 0.02], [1.8, 4.75, f + 0.02], [1.8, 4.95, f + 0.02], [-1.8, 4.95, f + 0.02]); });
    return mb;
  }
  function buildGunHead(kind) {
    const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: GUN, seed: 40 + kind, age: 0.65 }), near = k.lod < 2, big = kind === 2, y = big ? 9.4 : 1.8, s = big ? 1.14 : 1.05, h = big ? 6.6 : 7.4, r = big ? 0.92 : 0.44, L = big ? 15.5 : 12.5, e = big ? 0.80 : 0.92, Y = y + h * 0.52, F = 1.4 * s, X = big ? [0] : [-1.0, 1.0], C = Math.cos(e), S = Math.sin(e), w = big ? 1.9 : 2.2;
    if (near) k.on([0, y, 0], '+y', () => k.lathe([[4.9 * s, 0], [4.9 * s, 1.0]], { seg: 10 }, 'dark'));
    // two cheeks of armour with the cradle of the barrels between them, wide at the belt, leaning in to the roof; the magazine behind
    const m = y + h * 0.42; k.wedge(cut8(5.4 * s, 6.0 * s, 5.0 * s, 1.5, y + 1), cut8(6.2 * s, 6.6 * s, 5.8 * s, 1.7, m), 'hull2'); for (const q of [-1, 1]) { const at = (a, b, z0, z1, c, v) => [[b, v, z1 - c], [b, v, z0 + c], [b - c, v, z0], [a, v, z0], [a, v, z1], [b - c, v, z1]].map((p) => (q > 0 ? p : [-p[0], p[1], p[2]])), A = at(w, 6.2 * s, -6.6 * s, 5.8 * s, 1.7, m), B = at(w + 0.2, 4.3 * s, -5.4 * s, 1.4 * s, 1.2, y + h); if (q < 0) { A.reverse(); B.reverse(); } k.wedge(A, B, 'hull'); }
    k.box(-w - 0.1, m - 0.4, -5.6 * s, w + 0.1, y + h * 0.86, 0.4, 'dark', '+y+z-z');
    for (const x of X) barrel(k, [x, Y, F - 1.6], [x, Y + S * L, F - 1.6 + C * L], r); if (k.lod < 3) k._along([0, Y - S * 1.2, F - 1.6 - C * 1.2], [0, Y + S * 3, F - 1.6 + C * 3], (l) => k.box(-w + 0.25, -r * 2, 0, w - 0.25, r * 2, l, 'hull2', '+x-x+y-y+z-z'));
    if (k.lod < 3) k.box(-4.8 * s, y + h * 0.46, -9.0 * s, 4.8 * s, y + h * 0.84, -5.6 * s, 'hull2', '+x-x+y+z-z-y'); if (near) k.quad([4.0 * s, y + h * 0.54, -9.04 * s], [-4.0 * s, y + h * 0.54, -9.04 * s], [-4.0 * s, y + h * 0.74, -9.04 * s], [4.0 * s, y + h * 0.74, -9.04 * s], 'stripe');
    // the eye: one red lens in its own housing on the right shoulder, and a thin red line at the belt on either side
    const ex = 4.6 * s, ey = y + h * 0.78, ez = 3.0 * s; if (k.lod < 3) k.box(ex - 1.15, ey - 0.9, ez - 3.4, ex + 1.15, ey + 1.0, ez + 1.0, 'dark', '+x-x+y+z'); const was = k.mb.lamp; k.mb.lamp = SF.lamp('breathe', 0); if (near) k.on([ex, ey, ez + 1.0], '+z', () => k.lathe([[0.72, 0], [0.62, 0.22], [0, 0.34]], { seg: k.lod ? 8 : 16 }, 'red')); else k.quad([ex - 0.9, ey - 0.8, ez + 1.05], [ex + 0.9, ey - 0.8, ez + 1.05], [ex + 0.9, ey + 0.8, ez + 1.05], [ex - 0.9, ey + 0.8, ez + 1.05], 'red'); k.mb.lamp = was; k._note([ex, ey, ez + 3], 'red', 0.5, 12, SF.lamp('breathe', 0));
    if (k.lod < 3) for (const q of [-1, 1]) k.on([q * 6.22 * s, m, -0.4 * s], q > 0 ? '+x' : '-x', () => { k.mat('red'); k._q([-3.6 * s, -0.2, 0.02], [3.6 * s, -0.2, 0.02], [3.6 * s, 0.05, 0.02], [-3.6 * s, 0.05, 0.02]); });
    if (near) { k.at(-3.6 * s, y + h, -3.4 * s, 0, () => { k.tube([0, 0, 0], [0, 1.3, 0], 0.22, 0.18, 5, 'iron', false); k.box(-1.3, 1.3, -0.25, 1.3, 2.3, 0.15, 'grille', '+z-z+x-x+y'); }); mast(k, 3.4 * s, y + h, -4.2 * s, 5.2, { beacon: false }); }
    return mb;
  }

  // ---- SAM_BASE1 +-1 | +-1 | 0 .. 1.99, SAM_BASE2 +-1 | +-1 | 0.12 .. 1.75: a bunker with leaning walls, on it a launcher that turns to the pilot. BASE1 carries two big rockets on
  // rails, BASE2 a pack of six tubes. SAM_BASE3 +-1 | +-1 | 0 .. 1, a deck +-1 | +-2.99 | 1 .. 1.99, on both its ends a launcher to 3.03 (they search the sky: a mover of the kit)
  const SAM = { base: 'city', hull: [0.40, 0.395, 0.30], hull2: [0.27, 0.275, 0.225], band: [0.22, 0.25, 0.20], dark: [0.12, 0.125, 0.12], conc: [0.53, 0.51, 0.47], line: [0.74, 0.50, 0.12] }, WHITE = [0.76, 0.75, 0.71], ROT = [0.56, 0.07, 0.045];
  // a block whose walls lean in: half sizes at the foot and at the top; faces without its underside
  function lean(k, X0, Z0, X1, Z1, y0, y1, m, sh) {
    k.quad([-X0, y0, Z0], [X0, y0, Z0], [X1, y1, Z1], [-X1, y1, Z1], m, sh); k.quad([X0, y0, -Z0], [-X0, y0, -Z0], [-X1, y1, -Z1], [X1, y1, -Z1], m, sh); k.quad([X0, y0, Z0], [X0, y0, -Z0], [X1, y1, -Z1], [X1, y1, Z1], m, sh); k.quad([-X0, y0, -Z0], [-X0, y0, Z0], [-X1, y1, Z1], [-X1, y1, -Z1], m, sh);
    return k.quad([-X1, y1, Z1], [X1, y1, Z1], [X1, y1, -Z1], [-X1, y1, -Z1], m, (sh || 1) * 0.96);
  }
  function rocket(k, a, b, r) {                                               // from tail to nose
    return k._along(a, b, (L) => {
      const n = k.lod > 2 ? 4 : k.lod > 1 ? 6 : k.lod ? 9 : 20, q = (P, m) => k.lathe(P, { seg: n }, m); if (k.lod > 2) { q([[r, 0], [r, L * 0.8], [0, L]], WHITE); return; }
      q([[0, 0], [r * 0.7, 0], [r, L * 0.03]], 'dark'); q([[r, L * 0.03], [r, L * 0.60]], WHITE); q([[r, L * 0.60], [r, L * 0.66]], ROT); q([[r, L * 0.66], [r, L * 0.76]], WHITE); k.lathe([[r, L * 0.76], [r * 0.66, L * 0.89], [0, L]], { seg: n, smooth: true }, ROT);
      if (k.lod < 2) for (let i = 0; i < 4; i++) { k.mb.push().rotateZ(Math.PI / 4 + i * Math.PI / 2); for (const [z0, z1, w] of [[0.02, 0.17, 1.5], [0.44, 0.54, 0.9]]) { k.mat('dark'); const y = r + r * w, p = [[0.05, r * 0.9, L * z0], [0.05, y, L * z0], [0.05, y, L * (z0 + (z1 - z0) * 0.5)], [0.05, r * 0.9, L * z1]]; k._q(...p); k._q(...p.map((v) => [-0.05, v[1], v[2]]).reverse()); } k.mb.pop(); }
    });
  }
  function buildSamBase(n) {
    const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: SAM, seed: 20 + n, age: 0.75 }), near = k.lod < 2, H = n === 2 ? 10.5 : 9.5; found(k, 17, 17);
    lean(k, 16.4, 16.4, 13.4, 13.4, 0.3, H, 'conc'); if (k.lod < 3) { belt(k, 13.4, 13.4, H - 0.02, H + 1.2, 0.35, 'conc', { inner: H, shade: 0.9 }); k.on([0, H + 0.04, 0], '+y', () => { k.lathe([[8.8, 0], [7.9, 0]], { seg: near ? 20 : 10 }, 'stripe'); }); }
    for (const s of [-1, 1]) for (const q of [-1, 1]) if (k.lod < 3) { k.box(s * 14.6 - 1.7, 0.3, q * 14.6 - 1.7, s * 14.6 + 1.7, H * 0.72, q * 14.6 + 1.7, 'conc', '+x-x+y+z-z', 0.86); lampBox(k, s * 14.6, H * 0.72, q * 14.6, 0.35, 'amber'); }
    if (near) {
      for (const s of [-1, 1]) k.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => { k.box(-3.6, 0.3, 14.4, 3.6, 6.2, 17.4, 'hull2', '+x-x+y+z'); k.quad([-2.4, 0.4, 17.44], [2.4, 0.4, 17.44], [2.4, 4.8, 17.44], [-2.4, 4.8, 17.44], s > 0 ? 'line' : 'dark', 0.8); k.lamp(0, 5.4, 'wall'); k.strip(0, 0, 0.01, 0.01, 'light'); });
      for (const s of [-1, 1]) k.on([s * 15.4, 4.2, 0], [[s, 0.32, 0], [0, 1, 0]], () => { for (const x of [-6, 0, 6]) { k.quad([x - 1.9, -0.8, 0.1], [x + 1.9, -0.8, 0.1], [x + 1.9, 0.7, 0.1], [x - 1.9, 0.7, 0.1], 'dark'); room(k, x - 1.6, -0.5, x + 1.6, 0.4, 0.14, 1, 1, LAMPS[x ? 'late' : 'cold']); } });
      ac(k, 10.6, H, -10.4, 3.4, 2.2, 3.4, 'hull'); k.box(-12.2, H, 7.6, -9.0, H + 2.8, 12.2, 'hull', '+x-x+y+z-z'); k.quad([-11.6, H + 0.6, 12.24], [-9.6, H + 0.6, 12.24], [-9.6, H + 2.2, 12.24], [-11.6, H + 2.2, 12.24], 'grille');
    }
    if (k.lod < 3) { k.box(9.9, H, 9.9, 11.7, H + 3.4, 11.7, 'hull', '+x-x+z-z'); k.move({ kind: 'turn', at: [10.8, 0, 10.8], axis: [0, 1, 0], speed: 0.22 }, () => { k.box(7.8, H + 3.4, 10.4, 13.8, H + 5.6, 11.2, 'grille'); }); mast(k, -10.8, H + (near ? 2.8 : 0), 10.4, 11); }
    return mb;
  }
  // the launcher round x = z = 0, y0 = the deck, looks to +z and up: a mast on a turntable, a beam on it, on the beam's arms two rockets (n 2) that hang free, or a pack of six tubes
  function launcher(k, y0, n, s) {
    const near = k.lod < 2, e = n === 2 ? 0.98 : 0.80, C = Math.cos(e), S = Math.sin(e), L = (n === 2 ? 23 : 15.5) * s, py = y0 + (n === 2 ? 9.6 : 8.8) * s, at = (u, v, w) => [u, py + S * v + C * w, C * v - S * w];
    k.on([0, y0, 0], '+y', () => { k.lathe([[7.6 * s, 0], [7.2 * s, 1.6 * s], [5.0 * s, 2.4 * s], [0, 2.4 * s]], { seg: k.lod > 1 ? 7 : k.lod ? 12 : 32 }, 'hull2'); });
    const P = [[-4.6, 2.0], [3.4, 2.0], [1.5, (py - y0) / s + 0.8], [-2.2, (py - y0) / s + 0.8]].map(([z, y]) => [z * s, y0 + y * s]), w = 1.7 * s; k.wedge(P.map(([z, y]) => [-w, y, z]).reverse(), P.map(([z, y]) => [w, y, z]).reverse(), 'hull');
    const was = k.mb.lamp; k.mb.lamp = SF.lamp('breathe', 0.3); if (k.lod < 3) k.quad([-0.7 * s, py - 3.2 * s, 2.9 * s], [0.7 * s, py - 3.2 * s, 2.9 * s], [0.7 * s, py - 1.9 * s, 2.55 * s], [-0.7 * s, py - 1.9 * s, 2.55 * s], 'red'); k.mb.lamp = was;
    if (n === 2) {
      k._along(at(0, -L * 0.36, 0), at(0, L * 0.26, 0), (l) => k.box(-0.95 * s, -1.0 * s, 0, 0.95 * s, 1.0 * s, l, 'hull2')); if (k.lod < 3) for (const v of [-0.26, 0.16]) k._along(at(0, L * v, 0), at(0, L * (v + 0.07), 0), (l) => k.box(-3.0 * s, -0.6 * s, 0, 3.0 * s, 0.6 * s, l, 'hull2', '+y-y+z-z'));
      for (const q of [-1, 1]) { rocket(k, at(q * 3.5 * s, -L * 0.42, 0), at(q * 3.5 * s, L * 0.58, 0), 1.75 * s); if (k.lod > 2) continue; k._along(at(q * 2.2 * s, -L * 0.44, -1.5 * s), at(q * 2.2 * s, L * 0.30, -1.5 * s), (l) => k.box(-0.55 * s, -0.5 * s, 0, 0.55 * s, 0.5 * s, l, 'hull', near ? undefined : '+x-x+y-y')); k._along(at(q * 2.9 * s, -L * 0.49, -0.4 * s), at(q * 2.9 * s, -L * 0.44, -0.4 * s), (l) => k.box(-1.8 * s, -1.9 * s, 0, 1.8 * s, 1.9 * s, l, 'hull2')); }      // each on its rail, a shoe under its tail
    } else k._along(at(0, -L * 0.45, 1.6 * s), at(0, L * 0.5, 1.6 * s), (l) => {
      const a = 4.0 * s, b = 2.9 * s; k.box(-a, -b, 0, a, b, l, 'hull'); if (k.lod > 2) return; if (near) for (const z of [0.18, 0.62]) k.box(-a - 0.3, -b - 0.3, l * z, a + 0.3, b + 0.3, l * (z + 0.07), 'hull2');
      for (const x of [-1, 0, 1]) for (const y of [-1, 1]) { k.mb.push().translate(x * 2.5 * s, y * 1.4 * s, l); if (!near) k.quad([-1.1 * s, -1.1 * s, 0.05], [1.1 * s, -1.1 * s, 0.05], [1.1 * s, 1.1 * s, 0.05], [-1.1 * s, 1.1 * s, 0.05], ROT); else { k.lathe([[1.18 * s, 0.03], [0.85 * s, 0.03]], { seg: 8 }, 'line'); k.lathe([[0.85 * s, 0.03], [0, 1.5 * s]], { seg: 8 }, ROT); } k.mb.pop(); }
    });
    if (near) { for (const q of [-1, 1]) k.tube([q * 1.0 * s, y0 + 2.4 * s, 5.0 * s], at(q * 0.7 * s, L * 0.16, -1.0 * s), 0.42 * s, 0.28 * s, 6, 'steel', false); k.box(-6.4 * s, y0 + 2.0 * s, -4.6 * s, -3.4 * s, y0 + 5.4 * s, -0.8 * s, 'hull', '+x-x+y+z-z'); k.quad([-6.1 * s, y0 + 3.6 * s, -0.76 * s], [-3.7 * s, y0 + 3.6 * s, -0.76 * s], [-3.7 * s, y0 + 5.0 * s, -0.76 * s], [-6.1 * s, y0 + 5.0 * s, -0.76 * s], 'glass'); k.box(3.6 * s, y0 + 2.0 * s, -5.0 * s, 5.8 * s, y0 + 4.4 * s, -1.6 * s, 'hull2', '+x-x+y+z-z'); }
    return k;
  }
  function buildSamHead(n) { const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: SAM, seed: 24 + n, age: 0.6 }); launcher(k, n === 2 ? 10.5 : 9.5, n, 1); return mb; }
  function buildSamFort() {
    const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: SAM, seed: 27, age: 0.75 }), near = k.lod < 2, H = 15.6, T = 27.5; found(k, 17, 17); lean(k, 16.4, 16.4, 14.6, 14.6, 0.3, H, 'conc');
    k.box(-15.6, H, -47.6, 15.6, T, 47.6, 'conc'); if (k.lod < 3) { belt(k, 15.2, 47.2, H + 0.4, H + 2.2, 0.7, 'hull2'); belt(k, 15.2, 47.2, T - 1.4, T + 1.3, 0.8, 'hull', { inner: T, under: true }); }
    for (const s of [-1, 1]) {
      if (k.lod < 3) for (const x of [-10, 10]) { const P = [[15.6, 5], [32, H], [26, H], [15.6, 11]].map(([z, y]) => [s * z, y]); if (s > 0) P.reverse(); k.wedge(P.map(([z, y]) => [x - 1.4, y, z]), P.map(([z, y]) => [x + 1.4, y, z]), 'conc', 0.75); }      // struts under the deck
      if (k.lod < 3) k.on([s * 15.6, 0, 0], s > 0 ? '+x' : '-x', () => rooms(k, -44, H + 4.6, 44, 1, 3.4, 18, { z: 0.1, runs: 4, lights: ['late', 'dark', 'warm', 'dark', 'dim'] }));
      k.at(0, 0, s * 32, 0, () => { if (k.lod < 3) k.on([0, T + 0.04, 0], '+y', () => k.lathe([[9.6, 0], [8.8, 0]], { seg: near ? 18 : 9 }, 'stripe')); k.move({ kind: 'swing', at: [0, 0, 0], axis: [0, 1, 0], speed: 0.03, amp: 0.9, phase: s > 0 ? 0.5 : 0 }, () => { k.mb.push(); if (s < 0) k.mb.rotateY(Math.PI); launcher(k, T, 3, 1.0); k.mb.pop(); }); });
    }
    if (near) for (const s of [-1, 1]) k.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => { k.box(-4.4, 0.3, 15, 4.4, 8.4, 17.6, 'hull2', '+x-x+y+z'); k.quad([-3.2, 0.4, 17.64], [3.2, 0.4, 17.64], [3.2, 6.6, 17.64], [-3.2, 6.6, 17.64], 'line', 0.75); k.stripes(0, 0.4, 6.4, 0.8, { out: 17.7 }); });
    prism(k, -7.6, -8.4, 7.6, 8.4, T, T + 7.4, { skin: 'floors', sy: 3.7, mat: 'hull', runs: 2, lights: ['warm', 'cold', 'dark', 'late'] }); mast(k, -4, T + 7.4, 3, 13); if (k.lod < 3) k.move({ kind: 'turn', at: [2.6, 0, -2.6], axis: [0, 1, 0], speed: 0.2 }, () => { k.box(-1.4, T + 9.6, -3.0, 6.6, T + 12.2, -2.2, 'grille'); }); k.tube([2.6, T + 7.4, -2.6], [2.6, T + 9.6, -2.6], 0.7, 0.5, 6, 'iron', false); for (const [x, z] of [[-15.6, -47.6], [15.6, -47.6], [15.6, 47.6], [-15.6, 47.6]]) lampBox(k, x, T + 1.3, z, 0.4, 'red', 'blink');
    return mb;
  }

  // ---- LINK1 +-1 | +-0.5 | 1.99 .. 2.99 (LINK2 lies along y): 32 m of a transit line 32 m over the ground. A tube with a band of glass, lit inside, on a pylon with a hammer head; a lamp
  // runs along the whole chain (its phase is the place, so it goes on from piece to piece) like a cabin that passes. kind 1: a stop with its stair tower
  const LINE = { base: 'city', hull: [0.68, 0.675, 0.65], hull2: [0.36, 0.375, 0.385], band: [0.09, 0.30, 0.34], line: [0.80, 0.42, 0.12], conc: [0.56, 0.55, 0.52] };
  function buildLink(alongY, kind) {
    const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: LINE, seed: 110 + kind, age: 0.6 }), near = k.lod < 2, Y = 32;
    k.at(0, 0, 0, alongY ? Math.PI / 2 : 0, () => {
      k.box(-4.6, -11, -5.4, 4.6, 0.8, 5.4, 'conc', '+x-x+y+z-z', 0.8);                                                                     // foot, column, hammer head
      const c = (y0, a, b, y1, d, e, m, sh) => { k.quad([-a, y0, b], [a, y0, b], [d, y1, e], [-d, y1, e], m, sh); k.quad([a, y0, -b], [-a, y0, -b], [-d, y1, -e], [d, y1, -e], m, sh); k.quad([a, y0, b], [a, y0, -b], [d, y1, -e], [d, y1, e], m, sh); k.quad([-a, y0, -b], [-a, y0, b], [-d, y1, e], [-d, y1, -e], m, sh); };
      c(0.8, 2.5, 3.6, 25.0, 1.9, 2.6, 'conc'); c(25.0, 1.9, 2.6, 31.0, 2.6, 7.4, 'conc'); if (k.lod < 3) k.box(-2.6, 31.0, -7.4, 2.6, 32.4, 7.4, 'conc', '+x-x+y+z-z'); if (near) for (const z of [-1, 1]) k.on([0, 3, z * 3.5], z > 0 ? '+z' : '-z', () => k.stripes(0, 0, 4.4, 1.6, { out: 0.12 }));
      const P = [[-6.0, Y], [6.0, Y], [7.4, Y + 2.8], [7.4, Y + 4.6], [6.9, Y + 9.6], [4.6, Y + 13.0], [-4.6, Y + 13.0], [-6.9, Y + 9.6], [-7.4, Y + 4.6], [-7.4, Y + 2.8]], n = P.length;      // [z, y] round the tube
      for (let i = 0; i < n; i++) {
        const a = P[i], b = P[(i + 1) % n], glassy = i === 3 || i === 7, q = [[16, a[1], a[0]], [-16, a[1], a[0]], [-16, b[1], b[0]], [16, b[1], b[0]]];      // seen from outside: along -x on the +z side
        if (glassy) { if (k.lod > 2) k.quad(q[1], q[0], q[3], q[2], 'warm', 0.5); else { k.mb.setMaterial(...LAMPS[i === 3 ? 'warm' : 'late'], 1, 0, 0.1, 1, 20); const s = i === 3; k._uv(...(s ? [q[1], q[0], q[3], q[2]] : [q[3], q[2], q[1], q[0]]), i * 5, 0, i * 5 + 5, 1); } }
        else k.quad(q[1], q[0], q[3], q[2], i === 0 ? 'hull2' : i === 1 || i === 9 ? 'band' : i === 5 ? 'hull2' : 'hull');
      }
      for (const s of [-1, 1]) { const E = P.map(([z, y]) => [s * 16, y, z]); k.mat('dark'); for (let i = 0; i < 4; i++) { const a = E[i], b = E[i + 1], c = E[8 - i], d = E[(9 - i) % 10]; if (s > 0) k._q(d, c, b, a); else k._q(a, b, c, d); } }      // end walls: the next piece may be shot away
      if (k.lod < 3) for (const x of near ? [-12, -4, 4, 12] : [-8, 8]) for (const s of [-1, 1]) k.on([x, Y + 4.6, s * 7.4], [[0, 0.1, s], [0, 1, 0]], () => k.box(-0.5, -0.4, -0.3, 0.5, 5.6, 0.45, 'hull2', '+x-x+y-y+z'));      // the posts of the glass
      if (near) { k.box(-16, Y + 13, -1.3, 16, Y + 13.5, 1.3, 'hull2', '+y+z-z'); for (const x of [-8, 8]) k.box(x - 1.5, Y + 13.5, -1.1, x + 1.5, Y + 14.7, 1.1, 'hull', '+x-x+y+z-z'); }
      for (const q of [-1, 1]) pool(k, 0, Y - 3, q * 9, 'warm', 0.55, 40); const was = k.mb.lamp; for (let i = 0; i < (k.lod > 2 ? 0 : 8); i++) for (const s of [-1, 1]) { k.mb.lamp = SF.lamp('chase', i / 8); const x0 = -16 + i * 4, q = [[x0 + 0.5, Y + 3.3, 7.46], [x0 + 3.5, Y + 3.3, 7.46], [x0 + 3.5, Y + 3.75, 7.46], [x0 + 0.5, Y + 3.75, 7.46]]; k.mb.setMaterial(0.55, 0.86, 1.0, 1, 1.7, 0.3, 0, 0); k._q(...(s > 0 ? q : [1, 0, 3, 2].map((j) => [q[j][0], q[j][1], -q[j][2]]))); } k.mb.lamp = was;
      if (kind === 1) {                                                                                                                       // the stop: a wider house round the tube, stairs down
        if (k.lod < 3) { k.box(-9.5, Y - 0.6, -9.6, 9.5, Y + 1.2, 9.6, 'conc'); belt(k, 9.2, 9.3, Y + 1.2, Y + 2.6, 0.2, 'line'); belt(k, 9.4, 9.5, Y + 12.4, Y + 14.2, 0.5, 'hull'); glass(k, 9.2, 9.2, Y + 2.6, 1, 9.8, { room: 4.6, runs: 1, lights: ['warm'] }); } else k.box(-9.5, Y, -9.6, 9.5, Y + 14, 9.6, 'hull', '+x-x+z-z-y'); k.quad([-9.6, Y + 14.2, 9.7], [9.6, Y + 14.2, 9.7], [9.6, Y + 14.2, -9.7], [-9.6, Y + 14.2, -9.7], 'apron', 0.7);
        k.box(5.4, 0.3, 9.6, 10.6, Y + 9, 14.4, 'band', '+x-x+y+z-z'); if (k.lod < 3) k.on([8, 0, 14.4], '+z', () => room(k, -1.0, 3, 1.0, Y + 7, 0.08, 1, 9, LAMPS.cold)); if (near) { ac(k, -4, Y + 14.2, 3, 4, 1.7, 4); k.at(0, 0, 0, 0, () => k.sign(0, 0, 0.01, 0.01, 'ring')); lampBox(k, 8, Y + 9, 12, 0.3, 'red', 'blink'); }
      }
    }); return mb;
  }

  // ---- the pipelines: half width 0.5, z 0.47 .. 1.0 (7.5 .. 16 m over the ground). Two mains, red primer and bare steel, on trestles; a walkway with a rail between them.
  //   PIPE1 runs along x, PIPE2 along y; kind 1: an expansion loop that stands up over the line, 2: a valve house.  B_PIPE: the end, down into the ground.  X_PIPE: the crossing
  const PIPE = { base: 'city', hull: [0.62, 0.615, 0.59], hull2: [0.33, 0.34, 0.345], band: [0.40, 0.155, 0.10], line: [0.78, 0.55, 0.13], steel: [0.62, 0.625, 0.63], conc: [0.55, 0.54, 0.51] }, PY = 11.9, PR = 2.75, PZ = 4.1;
  const pseg = (k, r) => (k.lod === 0 ? 24 : k.lod === 1 ? 11 : k.lod === 2 ? 7 : 4);
  function run(k, a, b, r, m) { return k._along(a, b, (L) => k.lathe([[0, 0], [r, 0], [r, L], [0, L]], { seg: pseg(k) }, m)); }      // (closed at its ends: the next piece may be shot away)
  function lid(k, p, face, r) { return k.on(p, face, () => k.lathe([[r, 0], [0, 0]], { seg: pseg(k) }, 'dark')); }
  function flange(k, p, d, r) { if (k.lod > 1) return k; return k._along([p[0] - d[0] * 0.35, p[1] - d[1] * 0.35, p[2] - d[2] * 0.35], [p[0] + d[0] * 0.35, p[1] + d[1] * 0.35, p[2] + d[2] * 0.35], (L) => k.lathe([[r, 0], [r * 1.2, 0], [r * 1.2, L], [r, L]], { seg: pseg(k) }, 'hull2')); }
  function trestle(k, x) { if (k.lod > 2) return k.box(x - 0.6, -9, -6, x + 0.6, PY - PR, 6, 'conc', '+x-x+z-z'); for (const z of [-6.2, 6.2]) k.box(x - 0.7, -10, z - 0.7, x + 0.7, PY - PR - 0.4, z + 0.7, 'conc', '+x-x+z-z'); return k.box(x - 0.8, PY - PR - 1.3, -7.6, x + 0.8, PY - PR, 7.6, 'hull2'); }
  function walk(k, x0, x1, y) { if (k.lod > 2) return k; k.box(x0, y, -1.1, x1, y + 0.25, 1.1, 'deck', '+x-x+y+z-z'); if (k.lod < 2) for (const z of [-1.1, 1.1]) { k.box(x0, y + 1.1, z - 0.05, x1, y + 1.25, z + 0.05, 'line', '+z-z+y'); for (let x = x0 + 2; x < x1; x += 4) k.box(x - 0.05, y, z - 0.05, x + 0.05, y + 1.1, z + 0.05, 'line', '+z-z'); } return k; }
  // a pipe through points that lie in one plane, corners cut once
  function bends(k, P, r, m) { const l = k.lod; k.mat(m); return k._sweep(P, r, pseg(k), l > 2 ? 0 : r * 1.3); }
  const pipeKit = (seed, age) => SF.kit(new SF.MeshBuilder(), { look: PIPE, seed, age: age || 0.8 });
  function buildPipe(alongY, kind) {
    const k = pipeKit(120 + kind); k.at(0, 0, 0, alongY ? Math.PI / 2 : 0, () => {
      trestle(k, -8.5); trestle(k, 8.5); const X = [1, 0, 0];
      if (kind === 1) {                                                                                                                         // the loop
        const U = (z, r, m) => bends(k, [[-16, PY, z], [-8.2, PY, z], [-8.2, PY + 11.5, z], [8.2, PY + 11.5, z], [8.2, PY, z], [16, PY, z]], r, m); U(-PZ, PR, 'band'); U(PZ, PR, 'steel'); for (const z of [-PZ, PZ]) { lid(k, [16, PY, z], '+x', PR); lid(k, [-16, PY, z], '-x', PR); } if (k.lod < 3) { k.box(-9.4, PY - PR, -7.6, -7.0, PY + 8.2, -6.9, 'hull2', '+x-x+z-z'); for (const x of [-4.4, 4.4]) for (const z of [-7.2, 7.2]) k.box(x - 0.4, 0, z - 0.4, x + 0.4, PY + 8.2, z + 0.4, 'hull2', '+x-x+z-z'); for (const x of [-4.4, 4.4]) k.box(x - 0.6, PY + 8.0, -7.6, x + 0.6, PY + 8.8, 7.6, 'hull2'); }
        for (const z of [-PZ, PZ]) for (const x of [-14.5, 14.5]) flange(k, [x, PY, z], X, PR); walk(k, -16, 16, PY - 0.4); if (k.lod < 2) lampBox(k, 0, PY + 14.4, 0, 0.3, 'red', 'blink');
      } else {
        run(k, [-16, PY, -PZ], [16, PY, -PZ], PR, 'band'); run(k, [-16, PY, PZ], [16, PY, PZ], PR, 'steel'); for (const z of [-PZ, PZ]) { flange(k, [-14.5, PY, z], X, PR); if (kind !== 2) flange(k, [3, PY, z], X, PR); }
        if (k.lod < 2) run(k, [-16, PY - 2.0, 0], [16, PY - 2.0, 0], 0.7, 'hull'); walk(k, -16, 16, PY + 0.2);
        if (kind === 2) {                                                                                                                       // the valves: two bodies with hand wheels, a small house
          for (const z of [-PZ, PZ]) { k.box(-2.6, PY - 3.4, z - 3.4, 2.6, PY + 3.4, z + 3.4, 'line', '+x-x+y+z-z'); if (k.lod < 2) { k.tube([0, PY + 3.4, z], [0, PY + 5.6, z], 0.5, 0.4, 6, 'steel', false); k.on([0, PY + 5.6, z], '+y', () => k.lathe([[2.1, 0], [2.3, 0.2], [2.1, 0.4], [1.7, 0.2], [2.1, 0]], { seg: 10 }, 'red')); } }
          if (k.lod < 3) { k.box(5.6, 0, -6.4, 14.4, 6.4, 6.4, 'hull', '+x-x+y+z-z'); belt(k, 0, 0, 0, 0, 0, 'hull'); k.on([10, 0, 6.4], '+z', () => { room(k, -3, 2.6, 0.2, 4.8, 0.08, 2, 1, 'warm'); k.quad([1.4, 0.2, 0.08], [3.2, 0.2, 0.08], [3.2, 4.0, 0.08], [1.4, 4.0, 0.08], 'dark'); }); } lampBox(k, 0, PY + 6.4, 0, 0.3, 'amber', 'beacon');
        }
      }
    }); return k.mb;
  }
  function buildPipeEnd(alongY, dir) {                                          // the arm runs to -dir, the elbow stands at +dir * 0.25 and goes down
    const k = pipeKit(126); k.at(0, 0, 0, (alongY ? -Math.PI / 2 : Math.PI) + (dir > 0 ? 0 : Math.PI), () => {
      for (const [z, m] of [[-PZ, 'band'], [PZ, 'steel']]) { bends(k, [[-16, PY, z], [4, PY, z], [4, -10, z]], PR, m); lid(k, [-16, PY, z], '-x', PR); flange(k, [-14.5, PY, z], [1, 0, 0], PR); flange(k, [4, 3.4, z], [0, 1, 0], PR); } trestle(k, -9); walk(k, -16, 4, PY + 0.2);
      if (k.lod < 3) { k.box(-0.6, -10, -8.2, 8.4, 2.2, 8.2, 'conc', '+x-x+y+z-z'); belt(k, 0, 0, 0, 0, 0, 'hull'); if (k.lod < 2) { k.on([8.4, 1.1, 0], '+x', () => k.stripes(0, -0.5, 14, 1.2)); lampBox(k, 7.4, 2.2, 0, 0.35, 'amber', 'beacon'); } }
    }); return k.mb;
  }
  function buildPipeCross() {
    const k = pipeKit(127); for (let i = 0; i < 2; i++) k.at(0, 0, 0, i * Math.PI / 2, () => { for (const [z, m] of [[-PZ, 'band'], [PZ, 'steel']]) for (const s of [-1, 1]) { run(k, s > 0 ? [7, PY, z] : [-16, PY, z], s > 0 ? [16, PY, z] : [-7, PY, z], PR, m); flange(k, [s * 14.5, PY, z], [1, 0, 0], PR); } trestle(k, -12); trestle(k, 12); walk(k, 7, 16, PY + 0.2); walk(k, -16, -7, PY + 0.2); });
    lean(k, 8.0, 8.0, 7.6, 7.6, -10, 7.0, 'conc'); lean(k, 7.2, 7.2, 7.2, 7.2, 7.0, 15.6, 'hull'); if (k.lod < 3) { belt(k, 7.2, 7.2, 7.4, 8.4, 0.3, 'line'); belt(k, 7.2, 7.2, 14.8, 15.9, 0.3, 'hull2', { inner: 15.6 }); } if (k.lod < 2) { k.on([0, 15.6, 0], '+y', () => k.lathe([[3.6, 0], [3.6, 1.4], [2.8, 2.0], [0, 2.0]], { seg: 10 }, 'hull2')); lampBox(k, 6, 15.9, 6, 0.35, 'amber', 'beacon'); ac(k, -4.6, 15.6, 4.6, 2.4, 1.4, 2.4); }
    return k.mb;
  }

  Object.assign(SF.buildingModels, { E_LINK: buildLink, E_PIPE: buildPipe, E_PIPE_END: buildPipeEnd, E_PIPE_CROSS: buildPipeCross, E_SAM_BASE: buildSamBase, E_SAM_HEAD: buildSamHead, E_SAM_FORT: buildSamFort, E_GATE_TOWER: buildGateTower, E_CROWN_TOWER: buildCrownTower, E_STACK_TOWER: buildStackTower, E_GUN_BASE: buildGunBase, E_GUN_HEAD: buildGunHead });
  const one = (build, ...args) => ({ parts: [{ build, args }] });
  for (const n of [1, 2]) SF.MODELS['GUN' + n] = { parts: [{ build: 'E_GUN_BASE', args: [n] }, { build: 'E_GUN_HEAD', args: [n], aim: 1 }] };
  for (const n of [2, 3]) SF.MODELS['SAM' + n] = { parts: [{ build: 'E_SAM_BASE', args: [n] }, { build: 'E_SAM_HEAD', args: [n], aim: 1 }] }; SF.MODELS.SAM4 = one('E_SAM_FORT');
  const V = SF.MODEL_VARIANTS = SF.MODEL_VARIANTS || {}, dresses = (key, L) => { V[key] = L.map(([b, ...a], i) => { const q = key + (i ? '_' + (i + 1) : ''); SF.MODELS[q] = one(b, ...a); return q; }); };
  dresses('SKYSCRAPER', [['E_GATE_TOWER', 0], ['E_CROWN_TOWER', 2], ['E_STACK_TOWER', 4], ['E_GATE_TOWER', 1], ['E_CROWN_TOWER', 3], ['E_STACK_TOWER', 5]]);
  for (const [n, y] of [['X', false], ['Y', true]]) { SF.MODELS['LINK_' + n] = one('E_LINK', y, 0); SF.MODELS['LINK_' + n + '_2'] = one('E_LINK', y, 1); V['LINK_' + n] = ['LINK_' + n, 'LINK_' + n, 'LINK_' + n + '_2', 'LINK_' + n, 'LINK_' + n, 'LINK_' + n]; }
  for (const [n, y] of [[1, false], [2, true]]) { for (let i = 0; i < 3; i++) SF.MODELS['PIPE_' + n + (i ? '_' + (i + 1) : '')] = one('E_PIPE', y, i); const q = 'PIPE_' + n; V[q] = [q, q, q + '_2', q, q, q + '_3']; } Object.assign(SF.MODELS, { PIPE_X: one('E_PIPE_CROSS'), PIPE_B11: one('E_PIPE_END', false, 1), PIPE_B12: one('E_PIPE_END', false, -1), PIPE_B21: one('E_PIPE_END', true, 1), PIPE_B22: one('E_PIPE_END', true, -1) });
  SF.earthKit = { kit, room, four, own, found, belt, rooms, glass, prism, ac, duct, tank, mast, lampBox, pad, dish, lobby, facets, ringN, green, tree, slant, cone, strut, barrel, launcher, pool, plume, people, GREEN, GLOW, LAMPS, NIGHT };
})(window.SF = window.SF || {});
// made with ❤ by idlebg.com
