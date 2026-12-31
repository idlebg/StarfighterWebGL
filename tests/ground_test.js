// node tests/ground_test.js — the ground, its plants and the sea (run "everything finer"), as far as they need no WebGL:
//   the near mesh (and the rings that are LOW's whole ground) covers its square once and without cracks, all the way out; the beds of rock begin and end alike;
//   plants, stones and blades are the same bytes every time, nothing without a collision box is higher than 3.1 units, the map's trees
//   stay inside theirs; waves are whole numbers round their tile and never rise much over the floor; patterns repeat once a world (C31)
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const ctx = { console, Buffer, Math, Map, Set, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float32Array, Float64Array, Promise, performance };
ctx.globalThis = ctx; ctx.window = ctx; ctx.self = ctx; vm.createContext(ctx);
const load = (rel) => vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel }), warn = console.warn; console.warn = () => {};
load('demo/vendor/three.min.js'); console.warn = warn;
for (const f of ['sf_core.js', 'sf_ag.js', 'sf_matgen.js', 'sf_fields.js', 'sf_geology.js', 'sf_ground.js', 'sf_lowland.js', 'sf_terrain_shader.js', 'sf_water.js', 'sf_plants.js', 'sf_flora.js', 'sf_grass.js']) load('demo/js/' + f);
const SF = ctx.SF; let fails = 0, passes = 0;
function ok(cond, what) { if (cond) passes++; else { fails++; console.log('FAIL', what); } }
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]), sum = (m) => { let h = 0; for (const k of ['P', 'N', 'U', 'X', 'I']) for (const v of m[k]) h = (h * 31 + Math.round(v * 1e5)) | 0; return h; };

// ---- the near mesh and the sea's: every ring where the shader has slid its rim onto the next grid (NEAR_VS, MESH_VS: k = 1 at the rim)
for (const [step, rings, n, low] of [[0.25, 4, 256], [1, 2, 128], [0.25, 7, 256], [1, 6, 64], [8, 3, 160, 1]]) {      // (the last: the whole ground of LOW, sf_lowland.js)
  const G = low ? SF.lowRings() : SF.nearGrid(step, rings, n), P = G.pos, I = G.idx, R = G.R, top = G.top, at = (i) => { const x = P[i * 3], z = P[i * 3 + 1], s = P[i * 3 + 2], rim = Math.max(Math.abs(x), Math.abs(z)) / (s * G.half) > 0.99 && s < top; const f = (v) => { const q = v / (2 * s); return rim ? v - (q - Math.floor(q)) * 2 * s : v; }; return [f(x), f(z)]; };
  let area = 0, turned = 0; const edge = new Map(); for (let t = 0; t < I.length; t += 3) { const a = at(I[t]), b = at(I[t + 1]), c = at(I[t + 2]), A = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; area += Math.abs(A); if (A * ((P[I[1] * 3] - P[I[0] * 3]) * (P[I[2] * 3 + 1] - P[I[0] * 3 + 1]) - (P[I[1] * 3 + 1] - P[I[0] * 3 + 1]) * (P[I[2] * 3] - P[I[0] * 3])) < 0) turned++; }
  ok(Math.abs(area - 4 * R * R) < 1e-3 * R * R, `grid ${step} x ${rings}: covers its square exactly once (${area.toFixed(1)} of ${4 * R * R})`); ok(!turned, 'no triangle is turned over');
  ok(R === (n / 2) * step * 2 ** (rings - 1), 'half side ' + R); void edge;
}
// ... and wherever the eye is: each ring's rim meets the hole of the next one (the sea had a crack right below the ship). As in MESH_VS (rings in steps of their own) and NEAR_VS (all in steps of the coarsest)
for (const [step, rings, n, own, low] of [[0.25, 7, 256, 1], [1, 6, 64, 1], [0.25, 4, 256, 0], [1, 2, 128, 0], [8, 3, 160, 0, 1]]) {
  const G = low ? SF.lowRings() : SF.nearGrid(step, rings, n), P = G.pos, I = G.idx, top = G.top, N = P.length / 3, ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }; let bad = 0, turned = 0, off = 0;
  for (const eye of [[0, 0], [31.9, -32.1], [16.01, 15.99], [1003.3, -777.7], [-64.5, 95.5], [8, 8.001]]) {
    const X = new Float64Array(N), Z = new Float64Array(N), near = (v, m) => Math.floor(v / m + 0.5) * m, count = new Map();
    for (let i = 0; i < N; i++) {
      const s = P[i * 3 + 2], g = [P[i * 3], P[i * 3 + 1]], p = [0, 1].map((a) => { const at = near(eye[a], own ? 2 * s : 2 * top), to = own && s < top ? near(eye[a], 4 * s) - at : 0; return at + g[a] + (Math.abs(g[a]) / s >= G.half - 0.5 - (to >= 0 ? 1 : 0) ? to : 0); });
      const k = s < top ? ss(0.60, 0.84, Math.max(Math.abs(p[0] - eye[0]), Math.abs(p[1] - eye[1])) / (s * G.half)) : 0, m = (a) => { const q = g[a] / (2 * s); return p[a] - (q - Math.floor(q)) * 2 * s * k; }; X[i] = m(0); Z[i] = m(1);
    }
    const key = (i) => (Math.round(X[i] * 1e4) | 0) / 1e4 + ',' + (Math.round(Z[i] * 1e4) | 0) / 1e4; let area = 0;
    for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t], I[t + 1], I[t + 2]], A = ((X[b] - X[a]) * (Z[c] - Z[a]) - (Z[b] - Z[a]) * (X[c] - X[a])) / 2; area += Math.abs(A); if (A > 1e-6) turned++; for (const [u, v] of [[a, b], [b, c], [c, a]]) { const p = key(u), q = key(v); if (p === q) continue; const e = p < q ? p + '|' + q : q + '|' + p; count.set(e, (count.get(e) || 0) + (p < q ? 1 : -1)); } }
    const R = G.R, c = [0, 1].map((a) => near(eye[a], 2 * top)); if (Math.abs(area - 4 * R * R) > 1e-3 * R * R) off++;      // an edge that only one triangle has must lie on the outermost rim
    for (const [e, v] of count) if (v) { const q = e.split('|').map((w) => w.split(',').map(Number)); if (!q.every((w) => Math.max(Math.abs(w[0] - c[0]), Math.abs(w[1] - c[1])) > R - 0.01)) bad++; }
  }
  ok(!bad && !turned && !off, `grid ${step} x ${rings}: no crack and no turned triangle wherever the eye is (${bad} open edges, ${turned} turned, ${off} with holes)`);
}

// ---- LOW's rings: near the middle every corner is a corner of the map, squares are split like the simulation's, what is near is drawn first, and all of it is a quarter of what the whole map had
{
  const G = SF.lowRings(), P = G.pos, I = G.idx, far = (t) => Math.min(...[0, 1, 2].map((q) => Math.max(Math.abs(P[I[t + q] * 3]), Math.abs(P[I[t + q] * 3 + 1])))); let turn = 0, split = 0; for (let t = 3; t < I.length; t += 3) if (far(t) < far(t - 3) - G.top) turn++;
  for (let t = 0; t < I.length; t += 6) { const p = I[t], d = I[t + 2], s = P[p * 3 + 2]; if (P[d * 3] - P[p * 3] !== s || P[d * 3 + 1] - P[p * 3 + 1] !== s) split++; }
  ok(P.every((v, i) => i % 3 === 2 || Number.isInteger(v / 8)) && I.length / 3 < 140000 && G.R >= 1900, `the rings of LOW: whole cells, ${I.length / 3} triangles, ${G.R} units far`); ok(!turn && !split, `from the middle outward (${turn}), split like the cells (${split})`);
}

// ---- plants
const PL = SF.PLANTS, seen = new Set();
ok(PL.tiles().length > 3000 && JSON.stringify(PL.tiles().slice(0, 500)) === JSON.stringify(PL.tiles().slice(0, 500)), 'the twigs of the atlas are the same every time');
const BOX = { TREE: [4, 20], BIG_TREE: [5.2, 23.2], TALL_TREE: [4.8, 31.7], PALM: [6, 24], DES_TREE: [4, 20] };
for (const w of Object.keys(PL.FLORA)) for (const K of [...PL.FLORA[w].list, ...(PL.FLORA[w].map || [])]) {
  const o = { wide: K.wide, fine: K.fine }, key = JSON.stringify([K.k, K.seed, K.h, o]); if (seen.has(key)) continue; seen.add(key);
  const m = [0, 1, 2].map((l) => PL.mesh(PL.skeleton(K.k, K.seed, K.h, o), l)); ok(sum(m[0]) === sum(PL.mesh(PL.skeleton(K.k, K.seed, K.h, o), 0)), `${w} ${K.k}: the same bytes every time`);
  ok(m.every((q) => q.P.every(Number.isFinite) && q.N.every(Number.isFinite)) && Math.max(...m[0].I) < m[0].P.length / 3, `${w} ${K.k}: whole numbers, no hole in the index`); ok(m[1].I.length < m[0].I.length, `${w} ${K.k}: the second level is smaller`);
  let top = 0, r = []; for (let i = 0; i < m[0].P.length; i += 3) { top = Math.max(top, m[0].P[i + 1]); r.push(Math.hypot(m[0].P[i], m[0].P[i + 2])); } r.sort((a, b) => a - b);
  if (K.model) { const B = BOX[K.model]; ok(top < B[1] * 1.08 && top > B[1] * 0.85 && r[Math.floor(r.length * 0.95)] < B[0] * 1.25, `${w} ${K.model}: ${top.toFixed(1)} high, 95 % within ${r[Math.floor(r.length * 0.95)].toFixed(1)}: fits its box of ${B[0]} x ${B[1]} (C30)`); } else ok(top < 3.9, `${w} ${K.k} is low: ${top.toFixed(2)}`);
}
for (const d of [0, 1, 3]) { const a = PL.stone(3, d, 0.7), b = PL.stone(3, d, 0.7); ok(sum(a) === sum(b) && a.top < 1.3, 'stone ' + d + ' the same every time'); }

// ---- the machines on Darkworld's deck: the same every time, low (nothing of them can be hit), faces turned outward, the far one no bigger than the near one
for (const K of PL.FLORA.DEATH.deck) {
  const a = PL.gadget(K.k, 0), b = PL.gadget(K.k, 1); ok(sum(a) === sum(PL.gadget(K.k, 0)) && a.P.every(Number.isFinite) && Math.max(...a.I) < a.P.length / 3, `${K.k}: the same bytes every time`);
  ok(a.top < 3.05 && a.rad < 1.6 && b.I.length <= a.I.length, `${K.k}: ${a.top.toFixed(2)} high, ${a.rad.toFixed(2)} wide, ${a.I.length / 3} and ${b.I.length / 3} triangles`);
  let turned = 0; for (let t = 0; t < a.I.length; t += 3) { const v = [0, 1, 2].map((q) => { const i = a.I[t + q] * 3; return [a.P[i], a.P[i + 1], a.P[i + 2]]; }), u = v[1].map((x, i) => x - v[0][i]), w = v[2].map((x, i) => x - v[0][i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], i = a.I[t] * 3; if (n[0] * a.N[i] + n[1] * a.N[i + 1] + n[2] * a.N[i + 2] < -1e-9) turned++; }
  ok(!turned, `${K.k}: every face looks the way its light says (${turned})`);
}

// ---- what stands in the water, from the boxes one can hit: a pillar in the sea, a house on land, one across the seam of the world
{
  const poly = new Uint8Array(16384), height = new Uint8Array(65536).fill(0), C1 = 16777216, H1 = 2097152, box = (x0, y0, z0, x1, y1, z1) => [0, 0, 0, 0, x0 * C1, y0 * C1, z0 * H1, x1 * C1, y1 * C1, z1 * H1], was = SF.app;
  poly[(20 << 7) | 30] = 1; poly[(50 << 7) | 60] = 1; poly[(90 << 7) | 0] = 2; for (let y = 98; y < 106; y++) for (let x = 118; x < 126; x++) height[(y << 8) | x] = 40;
  SF.app = { destr: { rec: (t) => ({ boxes: t === 1 ? [box(0.5, 0.5, 0, 1.5, 1.5, 20), box(0, 0, 9, 2, 2, 12)] : [box(-1, 0.5, 0, 1, 1.5, 20)] }) } }; const S = SF.sea(); S.world = { poly, height }; const D = S.posts().image.data, at = (x, y) => D[((Math.floor((y + 0.5) * 4) + 1024) % 1024) * 1024 + (Math.floor((x + 0.5) * 4) + 1024) % 1024] / 255 * 16 - 4;
  ok(S.postN === 2, 'a deck high over the water and a house on land leave the sea alone (' + S.postN + ')'); ok(at(61, 41) < -2.5 && Math.abs(at(62.0, 41) - 4) < 1.6 && at(70, 41) > 11.9, `the pillar: ${at(61, 41).toFixed(1)} inside, ${at(62.0, 41).toFixed(1)} beside it, ${at(70, 41).toFixed(1)} far off`); ok(at(255.5, 181) < 0 && at(0.5, 181) < 0, 'and across the seam'); SF.app = was;
}

// ---- grass: ranks are spread evenly over the tile, so thinning out never leaves a pattern
{ const g = SF.grassTile(1024, 2, 5), B = g.getAttribute('aB').array, q = [0, 0, 0, 0]; let n = 0; for (let i = 0; i < B.length; i += 20) if (B[i + 2] < 0.25) { q[(B[i] > 0.5 ? 1 : 0) + (B[i + 1] > 0.5 ? 2 : 0)]++; n++; } ok(n === 256 && q.every((v) => v > 40), 'the first quarter of the ranks stands all over the tile ' + q); }

// ---- waves
for (const [tile, band] of [[512, SF.SEA_BANDS[0]], [64, SF.SEA_BANDS[1]]]) {
  const L = SF.seaTrains(tile, 44, ...band, 0.65, 11), M = SF.seaTrains(tile, 44, ...band, 0.65, 11); ok(L.every((w) => Number.isInteger(w.x) && Number.isInteger(w.z) && (w.x || w.z)) && new Set(L.map((w) => w.x + ',' + w.z)).size === 44, 'trains of ' + tile + ': whole numbers of waves, no two alike'); ok(JSON.stringify(L) === JSON.stringify(M), 'the same sea every time');
  const rms = Math.sqrt(L.reduce((a, w) => a + Math.pow(w.s * w.L / 6.2832, 2) / 2, 0)); ok(rms * 1.35 * 3 < 0.80, `three times the mean height of the roughest sea stays under the floor and a hand (${(rms * 1.35 * 3).toFixed(2)})`);
}

// ---- patterns in the world repeat once a tile of 2048 units
for (const f of ['sf_ground.js', 'sf_lowland.js', 'sf_flora.js', 'sf_grass.js', 'sf_water.js']) {
  const src = fs.readFileSync(path.join(ROOT, 'demo/js', f), 'utf8'), bad = (src.match(/(?:rotI\((?:wp\.)?xz(?:\.xz)?, -?\d+\.\d*[1-9]|(?:wp\.xz|\bxz) \* \(\d+\.\d*[1-9]\d* (?:\* KU|\/ 2048))/g) || []); ok(!bad.length, f + ': whole numbers of repeats round the world ' + bad.slice(0, 3).join(' | '));
}
console.log(`${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
