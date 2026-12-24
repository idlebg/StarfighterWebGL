// tools/hit_shapes.js — what you see against what counts (T-052). Rays from everywhere at the model of every craft and building, and at the boxes
// (or the cube) the game tests a shot with. "Slips through": the ray meets the picture, the game counts nothing. "Hits air": the other way round.
//   node tools/hit_shapes.js [rays] [--pad=0.2] [--sum]     a line per design (--sum: only the means); --pad: the boxes grown by so many cells
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..'), P24 = 16777216, ARG = process.argv.slice(2), N = +ARG.find((q) => /^\d+$/.test(q)) || 400, PAD = +((ARG.find((q) => /^--pad=/.test(q)) || '').slice(6)) || 0, QUIET = ARG.includes('--sum');
const c = { console, Buffer, Promise, performance }; c.globalThis = c.window = c.self = c; vm.createContext(c);
const load = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
load('demo/vendor/three.min.js'); for (const f of ['core', 'ag', 'meshbuilder', 'terrain_shader', 'model_mats', 'kit', 'models_ship', 'models_buildings', 'models_earth', 'models_sets', 'models_sea', 'models_city', 'models_worldkit', 'models_ice', 'models_chem', 'models_warrior', 'models_death', 'ship_model', 'craft_kit', 'models_fighters', 'models_bigships', 'models_mother', 'models_cruisers', 'models_craft', 'models_space', 'models_rocks']) load('demo/js/sf_' + f + '.js');
for (const f of fs.readdirSync(path.join(ROOT, 'demo/data')).filter((q) => /^graphics_.*\.js$/.test(q))) load('demo/data/' + f);
const SF = c.SF, G = c.SF_GFXDATA; let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

function slab(o, d, b) { let t0 = 0, t1 = 1e9; for (let a = 0; a < 3; a++) { if (Math.abs(d[a]) < 1e-9) { if (o[a] < b[a] || o[a] > b[a + 3]) return false; continue; } let p = (b[a] - o[a]) / d[a], q = (b[a + 3] - o[a]) / d[a]; if (p > q) [p, q] = [q, p]; t0 = Math.max(t0, p); t1 = Math.min(t1, q); if (t0 > t1) return false; } return true; }
function meshHit(o, d, T) {
  for (let i = 0; i < T.length; i += 9) {
    const ax = T[i], ay = T[i + 1], az = T[i + 2], e1x = T[i + 3] - ax, e1y = T[i + 4] - ay, e1z = T[i + 5] - az, e2x = T[i + 6] - ax, e2y = T[i + 7] - ay, e2z = T[i + 8] - az;
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz; if (det > -1e-12 && det < 1e-12) continue;
    const k = 1 / det, sx = o[0] - ax, sy = o[1] - ay, sz = o[2] - az, u = (sx * px + sy * py + sz * pz) * k; if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) * k; if (v < 0 || u + v > 1) continue; if ((e2x * qx + e2y * qy + e2z * qz) * k > 0) return true;
  }
  return false;
}
// T: triangles in cells; B: boxes [x0 y0 z0 x1 y1 z1]; ground: rays come from above only
function compare(T, B, ground) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < T.length; i++) { lo[i % 3] = Math.min(lo[i % 3], T[i]); hi[i % 3] = Math.max(hi[i % 3], T[i]); } for (const b of B) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], b[a]); hi[a] = Math.max(hi[a], b[a + 3]); }
  let seen = 0, slip = 0, box = 0, air = 0;
  for (let n = 0; n < N; n++) {
    const p = [0, 1, 2].map((a) => lo[a] + rnd() * (hi[a] - lo[a])); let z = rnd() * 2 - 1; if (ground) z = -Math.abs(z) * 0.7; const f = rnd() * 6.2832, r = Math.sqrt(1 - z * z), d = [r * Math.cos(f), r * Math.sin(f), z], o = p.map((v, a) => v - d[a] * 30);
    const m = meshHit(o, d, T), h = B.some((b) => slab(o, d, PAD ? b.map((v, k) => v + (k < 3 ? -PAD : PAD)) : b)); if (m) { seen++; if (!h) slip++; } if (h) { box++; if (!m) air++; }
  }
  return { slip: slip / (seen || 1), air: air / (box || 1), size: [0, 1, 2].map((a) => hi[a] - lo[a]) };
}
const tri = (mbs, map) => { const T = []; for (const mb of mbs) for (const i of mb.indices) T.push(...map(mb.verts, i * 16)); return T; }, boxOf = (b) => [0, 1, 2].map((a) => Math.min(b[4 + a], b[7 + a]) / P24).concat([0, 1, 2].map((a) => Math.max(b[4 + a], b[7 + a]) / P24)), pc = (v) => (100 * v).toFixed(0).padStart(3) + ' %';
module.exports = { SF, G, compare, tri, boxOf };
if (require.main === module) {
  const t0 = Date.now(), rows = [], done = new Set(), air = (V, i) => [V[i] / 16, V[i + 2] / 16, V[i + 1] / 16], big = (V, i) => [V[i] / 16, V[i + 2] / 16, V[i + 1] / 16], add = (kind, name, r) => { if (r) rows.push([kind, name, r]); };
  for (const set of Object.keys(G)) for (const t of Object.keys(G[set].ships || {})) {
    const r = G[set].ships[t], k = +t >> 4; if (!r || !r.boxes || !r.boxes.length) continue;
    if (k === 1) { const n = SF.fighterDesign(r); if (done.has(n)) continue; done.add(n); const T = tri([SF.buildFighterParts(r, 0).whole], air); add('fighter, shot', n, compare(T, [[-0.5, -0.5, -0.5, 0.5, 0.5, 0.5]])); add('fighter, own boxes', n, compare(T, r.boxes.filter((b) => b[0] !== 1).map(boxOf))); }
    else if (k === 5) { if (done.has('sat')) continue; done.add('sat'); const T = tri([SF.buildCraft(r, 0, true).whole], big); add('satellite, shot', 'SATELLITE', compare(T, [[-0.5, -0.5, -0.5, 0.5, 0.5, 0.5]])); add('satellite, own boxes', 'SATELLITE', compare(T, r.boxes.map(boxOf))); }
    else if (+t === 33) { if (done.has('mother')) continue; done.add('mother'); add('mothership', 'MOTHERSHIP', compare(tri(SF.buildMothership(r, { side: 1, lod: 1 }).parts, big), r.boxes.filter((b) => b[0] !== 1).map(boxOf))); }
    else if (set === 'SPACE' && +t === 34) { for (const n of Object.keys(SF.STATIONS)) add('space station', n, compare(tri([SF.atLevel(2, () => SF.buildStation(n))], big), r.boxes.map(boxOf))); }
    else if (k === 2 || k === 7) { const n = (k === 7 ? SF.craftDesign(r) : null) || SF.bigShipDesign(r); if (done.has(n)) continue; done.add(n); const B = r.boxes.map(boxOf); if (k === 7) add('vehicle', n, compare(tri([SF.buildCraft(r, 0, true).whole], big), B)); else for (const side of [0, 1]) add('cruiser', n + (side ? ' ours' : ''), compare(tri([SF.cruiserDesign(r) ? SF.buildCruiser(r, { side, lod: 1 }).whole : SF.buildBigShip(r, side, true).whole], big), B)); }
  }
  for (const set of Object.keys(SF.SET_MODEL || {})) for (const id of Object.keys(SF.SET_MODEL[set])) {
    const base = SF.SET_MODEL[set][id], st = (G[set === 'ICE' ? 'EARTH' : set] || {}).statics, r = st && st[id]; if (!base || !r || !r.boxes.length) continue;
    for (const key of (SF.MODEL_VARIANTS || {})[base] || [base]) { if (done.has(key) || !SF.MODELS[key] || SF.MODELS[key].wreck) continue; done.add(key);
    try { const space = set === 'SPACE'; add(space ? 'floating gun' : /GUN|SAM/.test(key) ? 'gun or missile site' : 'building', key, compare(tri(SF.MODELS[key].parts.map((p) => SF.atLevel(space ? 2 : 1, () => SF.buildingModels[p.build](...p.args))), space ? big : air), r.boxes.map(boxOf), !space)); } catch (e) { add('building', key + ' ' + e.message.slice(0, 40), null); } }
  }
  for (const kind of [0, 1]) for (let b = 0; b < SF.ROCK_BODIES; b++) { const g = SF.spaceRock(kind, b, 2), P = g.attributes.position.array, T = []; for (const i of g.index.array) T.push(-P[i * 3] / 8, P[i * 3 + 2] / 8, P[i * 3 + 1] / 8); add('rock', SF.ROCK_TYPES[b] + ' ' + kind, compare(T, G.SPACE.statics[kind ? 17 : 9].boxes.map(boxOf))); }
  if (!QUIET) for (const [k, n, r] of rows) console.log(k.padEnd(22) + n.padEnd(16) + r.size.map((v) => v.toFixed(1)).join(' x ').padEnd(18) + 'slips through ' + pc(r.slip) + '   hits air ' + pc(r.air));
  for (const k of new Set(rows.map((r) => r[0]))) { const L = rows.filter((r) => r[0] === k), m = (f) => L.reduce((s, r) => s + r[2][f], 0) / L.length; console.log('== ' + k + ' (' + L.length + '): slips through ' + pc(m('slip')) + ', hits air ' + pc(m('air'))); }
  console.log(((Date.now() - t0) / 1000).toFixed(1) + ' s');
}
