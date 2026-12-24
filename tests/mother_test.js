// node tests/mother_test.js — the mothership (sf_models_mother.js): stands on the original's boxes, her bay is hollow and open (C30, C42, C45), sound faces,
// the same bytes at every build, budgets for HIGH and ULTRA, five parts for her five collision groups, a hostile one that looks like one.
'use strict';
const path = require('path'), { SF, G, compare, tri, boxOf } = require(path.join(__dirname, '..', 'tools', 'hit_shapes.js'));
let fails = 0, passes = 0; const ok = (c, what) => { if (c) passes++; else { fails++; console.log('FAIL', what); } }, P24 = 16777216;

const recs = Object.keys(G).map((s) => [s, G[s].ships && G[s].ships['33']]).filter((r) => r[1] && r[1].boxes && r[1].boxes.length), rec = recs[0][1];
const shape = (r) => JSON.stringify([r.boxes.map((b) => [b[0], b[2]].concat(b.slice(4))), r.lasers, r.thrusters]);      // (a box's second number is its picture)
ok(recs.length >= 5 && recs.every((r) => shape(r[1]) === shape(rec)), 'record 33 is the same on every planet (' + recs.map((r) => r[0]).join(' ') + ')');

const NAMES = ['hull', 'wing', 'wing', 'fin', 'head', 'bay'], ship = {}, all = (m) => m.parts.concat([m.bay]), count = (m) => m.indices.length / 3;
for (const side of [1, 0]) for (const lod of [0, 1, 2, 3]) ship[side + '' + lod] = SF.buildMothership(rec, { side, lod });

// ---- faces: numbers, winding, normals
for (const k in ship) {
  const bad = []; all(ship[k]).forEach((mb, g) => {
    const V = mb.verts, I = mb.indices; let nan = 0, flip = 0, len = 0, over = 0; for (let i = 0; i < V.length; i++) if (!Number.isFinite(V[i])) nan++; for (let i = 0; i < V.length; i += 16) { if (Math.abs(Math.hypot(V[i + 3], V[i + 4], V[i + 5]) - 1) > 0.02) len++; if (V[i + 12] >= 0.35 && V[i + 15] === 12) over++; }
    for (let t = 0; t < I.length; t += 3) { const a = I[t] * 16, b = I[t + 1] * 16, c = I[t + 2] * 16, u = [0, 1, 2].map((j) => V[b + j] - V[a + j]), v = [0, 1, 2].map((j) => V[c + j] - V[a + j]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (Math.hypot(...n) > 1e-7 && n[0] * V[a + 3] + n[1] * V[a + 4] + n[2] * V[a + 5] < 0) flip++; }
    if (nan || flip || len || over || mb.ext.length * 2 !== V.length) bad.push(NAMES[g] + ': ' + [nan, flip, len, over, mb.ext.length].join('/'));
  }); ok(!bad.length, 'side ' + k[0] + ' level ' + k[1] + ': sound numbers, faces look outwards, normals of length 1, painted plates do not glow ' + bad.join(' ; '));
}
// ---- the same bytes
{ const sum = (m) => all(m).map((mb) => { let h = 2166136261; for (const L of [mb.verts, mb.ext, mb.indices]) for (let i = 0; i < L.length; i++) h = Math.imul(h ^ Math.round(L[i] * 8192), 16777619) >>> 0; return h; }).join(); ok(sum(ship['11']) === sum(SF.buildMothership(rec, { side: 1, lod: 1 })), 'two builds give the same bytes'); ok(sum(ship['11']) !== sum(ship['01']), 'a hostile one is another ship'); }

// ---- budgets: [ULTRA close, HIGH close, from about 460 m, from about 1,400 m]. Ship and bay apart: from most places only one of them is drawn
{ const HULL = [480000, 160000, 24000, 7500], BAY = [180000, 60000, 7000, 2600]; for (const side of [1, 0]) for (let l = 0; l < 4; l++) { const m = ship[side + '' + l], a = m.parts.reduce((s, p) => s + count(p), 0), b = count(m.bay); ok(a <= HULL[l] && b <= BAY[l], 'side ' + side + ' level ' + l + ': ' + a + ' triangles of ' + HULL[l] + ', bay ' + b + ' of ' + BAY[l]); } }
for (const side of [1, 0]) { const m = SF.buildMothership(rec, { side, lod: 2, miss: 0.3 }), a = m.parts.reduce((s, p) => s + count(p), 0), b = count(m.bay); ok(a <= 36000 && b <= 14000, 'side ' + side + ' the level in between (LOW close): ' + a + ' + ' + b + ' triangles'); }
{ const t = [0, 1, 2, 3, 4].map((g) => count(SF.motherTorn(g))); ok(t.every((n) => n > 100 && n < 6000), 'where her parts break off: ' + t.join(' ') + ' triangles'); }
ok([1, 0].every((s) => [0, 1, 2].every((l) => all(ship[s + '' + l]).every((mb, g) => count(all(ship[s + '' + (l + 1)])[g]) < count(mb)))), 'every level is lighter than the one before, in every part');

// ---- on her boxes: what a laser hits is what one sees
for (const k of ['11', '01', '12']) {
  const T = tri(ship[k].parts, (V, i) => [V[i] / 16, V[i + 2] / 16, V[i + 1] / 16]), r = compare(T, rec.boxes.filter((b) => b[0] !== 1).map(boxOf)); ok(r.slip < 0.10 && r.air < 0.24, 'side ' + k[0] + ' level ' + k[1] + ': shots that slip through ' + (r.slip * 100).toFixed(1) + ' %, that hit air ' + (r.air * 100).toFixed(1) + ' %');
}
{ // every part belongs to its group: nearly all of its corners lie at boxes of that group
  const bad = []; ship['11'].parts.forEach((mb, g) => { const B = rec.boxes.filter((b) => b[2] === g && b[0] !== 1).map(boxOf), V = mb.verts; let out = 0, far = 0; for (let i = 0; i < V.length; i += 16) { const p = [V[i] / 16, V[i + 2] / 16, V[i + 1] / 16], d = Math.min(...B.map((b) => Math.hypot(...[0, 1, 2].map((a) => Math.max(b[a] - p[a], 0, p[a] - b[a + 3]))))); far = Math.max(far, d); if (d > 0.35) out++; } if (out / (V.length / 16) > 0.12 || far > 0.95) bad.push(NAMES[g] + ' ' + (1600 * out / V.length).toFixed(1) + ' % ' + far.toFixed(2)); }); ok(!bad.length, 'each part stands at the boxes of its own collision group, nothing further out than 0.95 cells ' + bad.join(', '));
}
// ---- nozzles and guns at the record's points (model frame: x and y reversed against the boxes)
{ const m = ship['11'], q = (p) => [p[0] / P24, p[2] / P24, -p[1] / P24], near = (L, p, e) => L.some((a) => Math.hypot(a[0] / 16 - p[0], a[1] / 16 - p[1], a[2] / 16 - p[2]) < e); ok((rec.thrusters || []).every((t) => near(m.engines, [-t[0] / P24, t[2] / P24, -t[1] / P24], 0.3) || near(m.engines, q(t), 0.3)), 'the nozzles sit at the thruster points'); ok((rec.lasers || []).every((t) => near(m.guns, [-t[0] / P24, t[2] / P24, -t[1] / P24], 0.35) || near(m.guns, q(t), 0.35)), 'the guns sit at the laser points'); }

// ---- the bay: a hollow, open to the rear. No face stands in the way in (|x| < 4.8, 0.7 .. 6.8 high, from behind the mouth to where a docked ship stands)
for (const k of ['10', '11', '12', '13', '01']) {
  let hit = 0; const lo = [-4.8, 0.7, -13.5], hi = [4.8, 6.8, 44];
  for (const mb of all(ship[k])) { const V = mb.verts, I = mb.indices; for (let t = 0; t < I.length; t += 3) { const p = [0, 1, 2].map((j) => I[t + j] * 16); if ([0, 1, 2].some((a) => p.every((i) => V[i + a] <= lo[a]) || p.every((i) => V[i + a] >= hi[a]))) continue; hit++; } }
  ok(hit === 0, 'side ' + k[0] + ' level ' + k[1] + ': the way into the bay is free (' + hit + ' faces in it)');
}
{ const b = rec.boxes.filter((q) => q[0] === 1).map(boxOf)[0]; ok(b && [[0, -0.5], [3, 0.5], [1, -2], [2, 0], [5, 0.5]].every(([i, v]) => Math.abs(b[i] - v) < 0.01) && b[4] > 2, 'the docking box is where the bay is built'); }
{ const L = ship['11'].bay.lamps, chase = L.filter((l) => l.lamp >> 4 === SF.LAMP.chase); ok(chase.length >= 30 && L.length <= 200, 'lamps lead in: ' + chase.length + ' of ' + L.length + ' run towards the inner end'); const V = ship['11'].bay.verts; let lit = 0, n = 0; for (let i = 0; i < V.length; i += 16) if (V[i + 15] === 12) { n++; if (V[i + 12] > 0.03) lit++; } ok(lit / n > 0.9, 'the walls of the bay carry the light of its lamps (' + (100 * lit / n).toFixed(0) + ' %)'); }
// ---- friend and foe
{ const mean = (m) => { const s = [0, 0, 0]; let n = 0; for (const p of m.parts) for (let i = 0; i < p.verts.length; i += 16) if (p.verts[i + 15] === 12) { n++; for (let a = 0; a < 3; a++) s[a] += p.verts[i + 8 + a]; } return s.map((v) => v / n); }, a = mean(ship['11']), b = mean(ship['01']); ok(a[0] + a[1] + a[2] > 2 * (b[0] + b[1] + b[2]), 'ours is pale (' + a.map((v) => v.toFixed(2)) + '), a foe is dark (' + b.map((v) => v.toFixed(2)) + ')'); }
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
