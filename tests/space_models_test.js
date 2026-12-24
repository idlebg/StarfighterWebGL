// tests/space_models_test.js — the models of what stands in space (sf_models_space.js, sf_models_rocks.js), without a page: node tests/space_models_test.js [--list]
// The two stations, the six floating guns and the rocks stand on the original's collision boxes (C30), are wound outward, have no bad numbers, come out the same at every build,
// get simpler from level to level, stay inside their triangle budgets; torn pieces exist for everything that can tear; the enemy's station and the friend's differ.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..'), P24 = 16777216, LIST = process.argv.includes('--list');
const c = globalThis; c.window = c.self = c;      // (in node's own world: in a sandbox this test takes about twice as long)
const load = (f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f }), warn = console.warn; console.warn = () => {}; load('demo/vendor/three.min.js'); console.warn = warn;
for (const f of ['core', 'ag', 'model_mats', 'meshbuilder', 'kit', 'models_buildings', 'models_sets', 'models_ship', 'ship_model', 'craft_kit', 'models_fighters', 'models_bigships', 'models_craft', 'models_space', 'models_rocks', 'station_end', 'station_life']) load('demo/js/sf_' + f + '.js');
load('demo/data/graphics_SPACE.js');
const SF = c.SF, G = c.SF_GFXDATA.SPACE; let fails = 0, checks = 0; const ok = (v, t) => { checks++; if (!v) { fails++; console.log('FAIL ' + t); } else if (LIST) console.log('ok   ' + t); };
const boxes = (r, big) => r.boxes.filter((b) => b[0] !== 1).map((b) => { const s = big ? 1 : -1, x = [b[4] * s / P24, b[7] * s / P24].sort((p, q) => p - q), z = [b[5] / P24, b[8] / P24].sort((p, q) => p - q), y = [b[6] / P24, b[9] / P24].sort((p, q) => p - q); return [x[0], y[0], z[0], x[1], y[1], z[1]].map((v) => v * 16); });
// how far a point is from the nearest box, and whether it is over its top
const AWAY = [0, false]; const away3 = (x, y, z, B) => { let best = 1e9, top = false; for (const b of B) { const dx = Math.max(b[0] - x, 0, x - b[3]), dy = Math.max(b[1] - y, 0, y - b[4]), dz = Math.max(b[2] - z, 0, z - b[5]), l = dx * dx + dy * dy + dz * dz; if (l < best) { best = l; top = y > b[4] && dy >= dx && dy >= dz; if (!l) break; } } AWAY[0] = Math.sqrt(best) / 16; AWAY[1] = top; return AWAY; }, away = (p, B) => away3(p[0], p[1], p[2], B);
function look(mb) {
  const V = mb.verts, I = mb.indices; let nan = 0, inv = 0; for (let i = 0; i < V.length; i++) { const v = V[i]; if (!(v > -1e5 && v < 1e5)) nan++; }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 16, b = I[t + 1] * 16, c = I[t + 2] * 16, ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], wx = V[c] - V[a], wy = V[c + 1] - V[a + 1], wz = V[c + 2] - V[a + 2];
    if ((uy * wz - uz * wy) * (V[a + 3] + V[b + 3] + V[c + 3]) + (uz * wx - ux * wz) * (V[a + 4] + V[b + 4] + V[c + 4]) + (ux * wy - uy * wx) * (V[a + 5] + V[b + 5] + V[c + 5]) < -1e-7) inv++;
  }
  return { nan, inv, tris: I.length / 3 };
}
const hash = (mb) => { let h = 2166136261; for (const L of [mb.verts, mb.indices, mb.ext]) for (let i = 0; i < L.length; i++) h = Math.imul(h ^ Math.round(L[i] * 1000), 16777619) >>> 0; return h; };

// ---- the stations
const SB = boxes(G.ships['34'], true), totals = {};
for (const name of Object.keys(SF.STATIONS)) {
  const S = SF.STATIONS[name], uses = {}; for (const q of S.plan) uses[q.part] = (uses[q.part] || 0) + 1; let side = 0, over = 0, where = '', whereT = ''; const tris = [0, 0, 0, 0];
  for (const part of Object.keys(uses)) {
    ok(typeof S.parts[part] === 'function', name + ': the piece ' + part + ' has a builder');
    for (const torn of S.plan.some((q) => q.part === part && q.breaks) ? [false, true] : [false]) for (const l of [0, 1, 2, 3]) {
      const mb = SF.atLevel(l, () => SF.buildStationPart(name, part, torn)), r = look(mb); if (r.nan || r.inv) ok(false, name + ' ' + part + (torn ? ' torn' : '') + ' level ' + l + ': ' + r.nan + ' bad numbers, ' + r.inv + ' triangles wound inward'); if (!torn) tris[l] += r.tris * uses[part];
      if (l === 3 && !torn) ok(hash(mb) === hash(SF.atLevel(l, () => SF.buildStationPart(name, part))), name + ' ' + part + ': the same bytes at every build'); if (l === 1 && !torn) { ok(mb.lamps.length > 0 || !/keep|mast|donjon|spire|blade/.test(part), name + ' ' + part + ' has lamps');
        for (const q of S.plan) if (q.part === part) { const a = q.yaw || 0, co = Math.cos(a), si = Math.sin(a), at = q.at || [0, 0, 0], V = mb.verts, turns = q.turn ? [0, 0.17] : [0]; for (const t of turns) { const c2 = Math.cos(t), s2 = Math.sin(t); for (let i = 0; i < V.length; i += 16) { const x = V[i] * co + V[i + 2] * si + at[0], z = -V[i] * si + V[i + 2] * co + at[2], px = x * c2 + z * s2, py = V[i + 1] + at[1], pz = -x * s2 + z * c2, A = away3(px, py, pz, SB), d = A[0]; if (A[1] ? d > over : d > side) { const w = part + ' ' + [px, py, pz].map((v) => v.toFixed(0)); if (A[1]) { over = d; whereT = w; } else { side = d; where = w; } } } } } }
    }
  }
  totals[name] = tris; if (LIST) console.log('     ' + name + ': triangles ' + tris.join(' ') + ', sticks out ' + side.toFixed(2) + ' (' + where + '), over the top ' + over.toFixed(2) + ' (' + whereT + ')');
  ok(side <= 0.75 && over <= 1.1, name + ' stands on its boxes: out ' + side.toFixed(2) + ' cells at ' + where + ', over ' + over.toFixed(2) + ' at ' + whereT);
  ok(tris[0] > tris[1] && tris[1] > tris[2] * 2 && tris[2] > tris[3], name + ' gets simpler from level to level: ' + tris.join(' ')); ok(tris[0] < 950000 && tris[1] < 320000 && tris[2] < 45000 && tris[3] < 22000, name + ' stays in its budget: ' + tris.join(' '));
  const breaks = S.plan.filter((q) => q.breaks).map((q) => q.breaks).sort((a, b) => a - b); ok(breaks.length >= 8 && breaks[0] < 0.4 && breaks[breaks.length - 1] < 0.95, name + ' comes apart in many steps (' + breaks.join(' ') + ')'); ok([0, 1, 2, 3, 4].every((g) => S.plan.some((q) => (q.group || 0) === g)), name + ': something for each of the five flying sections');
}
ok(SF.stationDesign(1) !== SF.stationDesign(0), 'friend and enemy have stations of their own');
for (const [name, S] of Object.entries(SF.STATIONS)) for (const q of S.plan) { if (!SF.STATION_KIND[q.part]) ok(false, name + ': the end of a station knows the piece ' + q.part); if (q.breaks && !SF.STATION_FLAME[q.part]) ok(false, name + ': a torn ' + q.part + ' has a place where it burns'); if (q.gone && !(q.gone > q.breaks)) ok(false, name + ': ' + q.part + ' tears before it flies away'); }
{ const was = SF.app, ship = (kill) => ({ game: { mm: {}, mission: { ships: [{ type: 34, side: 1, kill }] } } }); SF.app = ship(2); ok(SF.stationDesign(1) === 'LAB' && SF.stationDesign(0) === 'THORN', 'a station of ours that must live is a laboratory'); SF.app = ship(0); ok(SF.stationDesign(1) === 'HAVEN', 'any other of ours is a harbour'); SF.app = was; }

// ---- the small craft: the station turns, so their way keeps clear of everything it sweeps; only the axis below it is theirs
{ const Y = SF.STATION_WAY, o = { p: [0, 0, 0], d: [0, 0, 1], fast: 0, held: 0 }, swept = SB.map((b) => [b[1] - 8, b[4] + 4, Math.max(...[[0, 2], [0, 5], [3, 2], [3, 5]].map(([i, j]) => Math.hypot(b[i], b[j]))) + 12]); let bad = '', jump = 0, last = null, held = 0;
  for (let i = 0; i <= 6000; i++) { Y.where(Y.all * i / 6000, o); const [x, y, z] = o.p, r = Math.hypot(x, z); if (last) jump = Math.max(jump, Math.hypot(x - last[0], y - last[1], z - last[2])); last = o.p.slice(); held += o.held > 0.99 ? 1 : 0; if (!(r < 6 && y < -74)) for (const [y0, y1, R] of swept) if (y > y0 && y < y1 && r < R && !bad) bad = [x, y, z].map((v) => v.toFixed(0)).join(' '); if (o.held > 0.5 && r > 1.5 && !bad) bad = 'turns with the station off its axis: ' + r.toFixed(1); }
  ok(!bad, 'the way of the small craft keeps clear of what turns: ' + bad); ok(jump < Y.speed * Y.all / 6000 * 1.6, 'they never jump: ' + jump.toFixed(2)); ok(held > 600, 'they rest at the berth and turn with the station');
  for (const q of [].concat(...Y.lane)) { const r = Math.hypot(q[0], q[2]); if (swept.some(([y0, y1, R]) => q[1] > y0 && q[1] < y1 && r < R)) ok(false, 'a lamp of the lane stands where the station turns: ' + q.map((v) => v.toFixed(0))); } }
for (const [name, S] of Object.entries(SF.STATIONS)) for (const part in S.fleet) for (const l of [1, 3]) { const mb = SF.atLevel(l, () => SF.buildStationPart(name, part)), r = look(mb); ok(!r.nan && !r.inv && r.tris > 4 && r.tris < (l === 1 ? 2600 : 420), name + ': the small ' + part + ' level ' + l + ' clean, ' + r.tris + ' triangles'); }

// ---- the guns
for (let id = 1; id <= 6; id++) {
  const key = SF.SET_MODEL.SPACE[id], M = SF.MODELS[key], B = boxes(G.statics[id]); ok(!!M, 'object ' + id + ' has a model'); if (!M) continue; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], tris = [0, 0, 0, 0]; let far = 0;
  for (const p of M.parts) for (const l of [0, 1, 2, 3]) { const mb = SF.atLevel(l, () => SF.buildingModels[p.build](...p.args)), r = look(mb); tris[l] += r.tris; ok(!r.nan && !r.inv, key + ' ' + p.build + ' level ' + l + ': clean (' + r.nan + ', ' + r.inv + ')'); if (l === 1) for (let i = 0; i < mb.verts.length; i += 16) { const q = [mb.verts[i], mb.verts[i + 1], mb.verts[i + 2]]; if (!p.aim) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], q[a]); hi[a] = Math.max(hi[a], q[a]); } far = Math.max(far, away(q, B)[0]); } }
  const b = B[0], out = Math.max(b[0] - lo[0], b[2] - lo[2], hi[0] - b[3], hi[2] - b[5]) / 16, short = Math.max(lo[0] - b[0], lo[2] - b[2], b[3] - hi[0], b[5] - hi[2]) / 16; if (LIST) console.log('     ' + key + ' triangles ' + tris.join(' ') + ' out ' + out.toFixed(2) + ' short ' + short.toFixed(2) + ' farthest ' + far.toFixed(2));
  ok(out < 0.2 && short < 0.2 && far < 0.62, key + ' stands on its box: out ' + out.toFixed(2) + ', short ' + short.toFixed(2) + ', farthest ' + far.toFixed(2)); ok(tris[1] < 17000 && tris[2] < 5000 && tris[3] < 2200, key + ' budget ' + tris.join(' ')); ok(M.parts.some((p) => p.aim), key + ' follows its target');
}
// ---- the rocks
ok(SF.ROCK_BODIES >= 6, 'at least six bodies a kind: ' + SF.ROCK_BODIES); const shapes = new Set();
for (const kind of [0, 1]) for (let body = 0; body < SF.ROCK_BODIES; body++) {
  const B = G.statics[kind ? 17 : 9].boxes.map((b) => { const x = [-b[4] / P24, -b[7] / P24].sort((p, q) => p - q), z = [b[5] / P24, b[8] / P24].sort((p, q) => p - q), y = [b[6] / P24, b[9] / P24].sort((p, q) => p - q); return [x[0], y[0], z[0], x[1], y[1], z[1]].map((v) => v * 16); }), name = 'rock ' + kind + ' ' + SF.ROCK_TYPES[body], tris = [];
  for (const level of [1, 2, 3, 4]) {
    const g = SF.spaceRock(kind, body, level), P = g.attributes.position.array, N = g.attributes.normal.array, A = g.attributes.aRock.array, I = g.index.array; tris.push(I.length / 3); let nan = 0, vol = 0, far = 0, back = 0; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const L of [P, N, A]) for (const v of L) if (!(v === v)) nan++;
    for (let i = 0; i < P.length; i += 3) { const p = [P[i] * 2, P[i + 1] * 2, P[i + 2] * 2]; for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); } far = Math.max(far, away(p, B)[0]); }
    for (let t = 0; t < I.length; t += 3) { const [a, b, q] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], u = [0, 1, 2].map((k) => P[b + k] - P[a + k]), v = [0, 1, 2].map((k) => P[q + k] - P[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; vol += (P[a] * n[0] + P[a + 1] * n[1] + P[a + 2] * n[2]) / 6; if (n[0] * (N[a] + N[b] + N[q]) + n[1] * (N[a + 1] + N[b + 1] + N[q + 1]) + n[2] * (N[a + 2] + N[b + 2] + N[q + 2]) < 0) back++; }
    const box = [0, 1, 2].map((a) => [Math.min(...B.map((b) => b[a])), Math.max(...B.map((b) => b[a + 3]))]), short = Math.max(...[0, 1, 2].map((a) => Math.max(lo[a] - box[a][0], box[a][1] - hi[a]))) / 16, full = B.reduce((s, b) => s + (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]), 0) / 8;
    ok(!nan && vol > full * (level > 3 ? 0.42 : 0.55) && vol < full * 1.05, name + ' level ' + level + ': clean, outside out, fills its boxes (' + nan + ', ' + (vol / full).toFixed(2) + ')'); ok(back < I.length / 3 * 0.03, name + ' level ' + level + ': normals go with the faces (' + back + ' of ' + I.length / 3 + ')'); ok(far < 0.34 && short < 0.27, name + ' level ' + level + ' stands on its boxes: out ' + far.toFixed(2) + ', short ' + short.toFixed(2)); if (level === 2) shapes.add([...P].map((v) => v.toFixed(2)).join());
  }
  ok(tris.join() === '6912,1728,432,108', name + ' levels ' + tris.join(' '));
}
ok(shapes.size === SF.ROCK_BODIES * 2, 'no two bodies alike'); ok(SF.spaceRock(0, 0, 1) === SF.spaceRock(0, 0, 1), 'a body is built once');
console.log((checks - fails) + ' passed, ' + fails + ' failed'); process.exitCode = fails ? 1 : 0;
