// node tests/spaceview_test.js — the picture side of space (sf_space.js, sf_space_sky.js, sf_space_rocks.js) as far as it can be told without a
// graphics card: every mission has its sky, rocks stand on the boxes one can hit, the edge of the field lies where nothing is, and the look
// two seconds ahead warns of what one really flies into, of nothing one turns away from, and not of a friend's bay.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), S = require('./sim_state.js');
const MAPS = ['BLANK_BLNKBLNK', 'BLANK_H_09BLNK', 'BLANK_M_04BLNK', 'SPACE_BLANK'], P24 = 16777216;
let passes = 0, fails = 0; const ok = (c, what) => { if (c) passes++; else { fails++; console.log('FAIL', what); } };
const boot = () => { const c = S.loadGame(MAPS); c.self = c; c.performance = performance; for (const f of ['demo/vendor/three.min.js', 'demo/js/sf_sky.js', 'demo/js/sf_light.js', 'demo/js/sf_space_sky.js', 'demo/js/sf_gfx.js', 'demo/js/sf_objects.js', 'demo/js/sf_models_rocks.js', 'demo/js/sf_space_rocks.js', 'demo/js/sf_space_belt.js', 'demo/js/sf_space_marks.js', 'demo/js/sf_space.js']) vm.runInContext(fs.readFileSync(path.join(S.ROOT, f), 'utf8'), c, { filename: f }); return c; };
const warn = console.warn; console.warn = () => {}; const ctx = boot(), SF = ctx.SF, Space = SF.space; console.warn = warn;
const IDS = ['T/8', 'E/2', 'E/12', 'M/2', 'M/5', 'M/6', 'M/11', 'M/12', 'H/8', 'H/10', 'H/12'];

// ---- the skies
for (const id of IDS.concat('D/1')) {
  const r = SF.SPACE_SKY[id]; ok(!!r, 'a sky for ' + id); if (!r) continue;
  ok(r.sun && r.sun.at.length === 2 && r.sun.col.every((v) => v > 0), id + ': its sun'); ok(r.dust && r.dust.len > 200 && r.dust.h > 5, id + ': its belt'); ok(r.rock && r.rock.a.length === 3 && r.rock.b.every((v, k) => v > r.rock.a[k]), id + ': the colours of its rocks');
  const L = SF.spaceLook(id); ok(L && L.space === r || (L && L.space && L.space.sun === r.sun), id + ': spaceLook brings the row');
}
const pick = (mission, map) => Space.pick({ game: { mm: mission ? { data: { id: mission } } : null }, world: { name: map } });
for (const id of IDS) ok(pick(id, 'BLANK_BLNKBLNK') === id, 'the mission has its own sky: ' + id);
ok(new Set(MAPS.map((m) => pick(null, m))).size === 4, 'four maps, four skies in free flight'); ok(pick('OWN', 'BLANK_H_09BLNK') === 'M/2', "one's own battle takes the sky of its map");

// ---- the start: all shaders of a sky go to the browser together, nobody draws with one before it is translated, and until then there is a plain light
{
  const T = ctx.THREE, G = SF.gfx, made = new Map(); let drawn = 0, done = false; const r = { getContext: () => ({ getExtension: () => ({ COMPLETION_STATUS_KHR: 1 }), getProgramParameter: () => done }), properties: { get: (m) => made.get(m) || {} }, getRenderTarget: () => null, setRenderTarget() {}, render() { drawn++; } };
  const sky = new T.Group(), X = new SF.SpaceSky({ renderer: r, U: { uSlab: { value: new T.Vector4() }, uSlabCol: { value: new T.Vector3() }, uSlabSun: { value: new T.Vector3() }, uTime: { value: 0 } }, quality: { id: 'high' }, sky, skyMat: 'planet', tex: {} });
  for (const id of IDS.concat('D/1')) { const w = X.wants(SF.SPACE_SKY[id]); ok(w.length > 6 && w.every((n) => X.keepOf[n]) && new Set(w).size === w.length, id + ': its shaders: ' + w); }
  const row = SF.SPACE_SKY['T/8']; X.later = true; const I = X.look(SF.spaceLook('T/8')); ok(X.due && X.on && !drawn, 'while the map is loaded nothing is drawn yet'); ok(I.sh.length === 27 && I.suns.length === 2 && I.up.length === 3 && [...I.sh].every(Number.isFinite), 'a plain light meanwhile'); ok(X.wants(row).every((n) => X.keep[n] && X.keep[n].isShaderMaterial), 'and every material is there for gfx.handOver');
  for (const n in X.keep) made.set(X.keep[n], { currentProgram: { program: {} } }); ok(!X.prepare(row), 'handed over, not yet translated'); done = true; ok(X.prepare(row), 'translated: it may draw'); X.look(SF.lookFor('EARTH', 'Earth')); ok(!X.on && sky.material === 'planet' && !sky.children.length, 'a planet again: nothing of space stays'); void G;
}

// ---- the rocks: the drawn body fills its boxes and hardly leaves them (levels, bytes, net: tests/space_models_test.js)
for (const kind of [0, 1]) for (let body = 0; body < SF.ROCK_BODIES; body++) {
  const P = SF.spaceRock(kind, body, 1).attributes.position.array, B = SF.ROCK_BOX[kind], n = 'rock ' + kind + '/' + SF.ROCK_TYPES[body]; let far = 0; const lo = [9, 9, 9], hi = [-9, -9, -9], blo = [9, 9, 9], bhi = [-9, -9, -9];
  for (const b of B) for (let k = 0; k < 3; k++) { blo[k] = Math.min(blo[k], b[k] - b[k + 3]); bhi[k] = Math.max(bhi[k], b[k] + b[k + 3]); }
  for (let i = 0; i < P.length; i += 3) { let d = 99; for (const b of B) d = Math.min(d, Math.hypot(...[0, 1, 2].map((k) => Math.max(0, Math.abs(P[i + k] - b[k]) - b[k + 3])))); far = Math.max(far, d); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); } }
  ok(far < 1.4, n + ': nothing stands further out of the boxes than a pilot is wide (' + far.toFixed(2) + ' units)'); ok([0, 1, 2].every((k) => hi[k] - lo[k] > 0.62 * (bhi[k] - blo[k])), n + ': it fills them');
}
ok(SF.ROCK_BODIES === 8, 'eight bodies of each kind');
// all bodies of a level are one draw: what the shader reads for a point of a body is that body's point
{
  const T = SF.rockSkin(), D = T.image.data, W = T.image.width, H = SF.rockSkin.rows, n = 2 * SF.ROCK_BODIES; ok(W === 3072 && T.image.height === H * n, 'a picture of ' + W + ' x ' + T.image.height); let bad = 0, seen = 0;
  for (let b = 0; b < n; b += 3) for (let l = 1; l < SF.ROCK_LEVELS; l++) { const g = SF.spaceRock(b >= SF.ROCK_BODIES ? 1 : 0, b % SF.ROCK_BODIES, l), ix = g.index.array, net = SF.rockSkin.nets[l].array; if (net.length !== ix.length) bad++; for (let i = 0; i < ix.length; i += 41) { const id = net[i], o = ((b * H + (id >> 10)) * W + (id & 1023) * 3) * 4, v = ix[i]; seen++; for (let k = 0; k < 3; k++) if (D[o + k] !== g.attributes.position.array[v * 3 + k] || D[o + 4 + k] !== g.attributes.normal.array[v * 3 + k]) bad++; for (let k = 0; k < 4; k++) if (D[o + 8 + k] !== g.attributes.aRock.array[v * 4 + k]) bad++; } }
  ok(seen > 400 && !bad, 'points read back from it: ' + seen + ', wrong ' + bad);
}
// their skin comes from the array of sf_matgen.js (once it was asked for under names that no longer existed: smooth rocks, and nobody was told)
{ const was = SF.gfx.tex; SF.gfx.tex = { mats: { a: 1 }, macro: { a: 2 } }; const U = SF.rockMaterial().uniforms, gone = Object.keys(U).filter((k) => !U[k] || U[k].value === undefined); ok(!gone.length && U.uMats.value === SF.gfx.tex.mats, 'every picture the rocks ask for is there: ' + gone); SF.gfx.tex = was; }
// ---- no ground
const world = new SF.World(ctx.SF_MAPS.BLANK_BLNKBLNK); ok(world.space && world.meshHeight(20, 20) < -1e5 && world.meshHeight(33.3, 90.1) < -1e5, 'the drawn ground is out of reach');

// ---- the edge of the field
const start = (id) => { const m = SF.missionById(id), w = new SF.World(ctx.SF_MAPS[m.map]), g = new SF.Game(w, { mission: m, perf: { engine: 4, control: 4, shields: 6, weapons: [6, 9, 9, 0, 0, 0, 0, 9] } }); return { app: { ship: g.ship, proxy: g.proxy, world: w, ships: g.ships, game: g }, g, w }; };
for (const id of IDS) { const { app, g } = start(id), E = Space.findEdge(app); let near = 999; for (const e of g.ships.items) if (e.alive && e.sdb && e.kind !== 'fighter') near = Math.min(near, Math.abs(SF.wrapDelta(e.x / P24 - E.x)), Math.abs(SF.wrapDelta(e.y / P24 - E.y))); near = Math.min(near, Math.abs(SF.wrapDelta(app.ship.x - E.x)), Math.abs(SF.wrapDelta(app.ship.y - E.y))); ok(near >= 10, id + ': the edge keeps ' + near.toFixed(1) + ' cells from all that matters'); }

// the big ships fly: a line that one of them has reached goes elsewhere, but never before the pilot's eyes
{
  const { app } = start('T/8'), m = app.game.mm.mother(), s = app.ship, old = Space.edge; Space.edge = Space.findEdge(app); const E = Object.assign({}, Space.edge), far = SF.SPACE_VEIL / 8 + 20; ok(!Space.moveEdge(app) && Space.edge.x === E.x && Space.edge.y === E.y, 'nobody near it: it stays');
  m.x = Math.round(SF.wrap(E.x + 3) * P24) >>> 0; s.x = SF.wrap(E.x + 10); s.y = SF.wrap(E.y + far); ok(!Space.moveEdge(app) && Space.edge.x === E.x, 'the mothership has reached it, but the pilot stands before it: it stays'); let went = false; for (let k = 0; k < 256 && !went; k += 8) { s.x = k; went = Space.moveEdge(app); }
  ok(went && Math.abs(SF.wrapDelta(Space.edge.x - m.x / P24)) > 16 && Math.abs(SF.wrapDelta(Space.edge.x - s.x)) * 8 > SF.SPACE_VEIL, 'he is far away: it goes to a place with more room, out of his sight'); Space.edge = old;
}
// ---- the belt: its map closes round the world, has lanes and gaps, and is the same at every build; the rubble lies in it, large ones first, and none of it is a rock
{
  const w = start('T/8').w, K = { n: 0, x: [], y: [], z: [] }; for (let oy = 0; oy < 128; oy++) for (let ox = 0; ox < 128; ox++) { const id = w.p(ox, oy); if (id >= 9 && id <= 24) { K.x.push(SF.sx(ox * 2)); K.y.push(SF.sy(w.objectBaseHeight(ox, oy) / SF.STEPS_PER_CELL)); K.z.push(SF.sz(oy * 2)); K.n++; } }
  const shape = {}; for (const id of IDS.concat('D/1')) {
    const row = SF.SPACE_SKY[id], M = SF.beltMap(row, K), d = M.data, R = (i, j, c) => d[(((j + 256) & 255) * 256 + ((i + 256) & 255)) * 4 + c]; let inner = 0, seam = 0, thick = 0, empty = 0; for (let k = 0; k < 256; k++) { seam += Math.abs(R(255, k, 0) - R(256, k, 0)) + Math.abs(R(k, 255, 0) - R(k, 256, 0)); for (let l = 40; l < 200; l += 40) inner += (Math.abs(R(l, k, 0) - R(l + 1, k, 0)) + Math.abs(R(k, l, 0) - R(k, l + 1, 0))) / 4; } for (let i = 0; i < 65536; i++) { if (d[i * 4] > 170) thick++; if (d[i * 4] < 25) empty++; }
    const W = SF.beltRow(row).way; ok(W.every(Number.isInteger) && W[0] * W[3] - W[1] * W[2] === 1, id + ': its lanes close round the world'); ok(seam < inner * 1.5, id + ': no step at the edge of the map (' + seam + ' : ' + Math.round(inner) + ')'); { let a = 0, q = 0, fine = 0; for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const v = R(i, j, 0); a += v; q += v * v; fine += Math.abs(v - R(i + 2, j, 0)); } a /= 65536; const sd = Math.sqrt(q / 65536 - a * a); shape[id] = { h: row.dust.h, empty: empty / 65536, fine: fine / 65536 / sd }; ok(sd > 30, id + ': more here, less there (' + sd.toFixed(0) + ')'); } ok(M.mean > 0.12 && M.mean < 0.6, id + ': mean ' + M.mean.toFixed(2));
    ok(row.mounts && row.mounts.length >= 4 && row.mounts.every((m) => Math.abs(m[1]) < 12 && m[2] > 1 && m[2] < 12), id + ': mountains near its horizon');
  }
  // the four maps told from each other: thin with fine grooves, thick smoke, torn to threads, islands with nothing between
  { const f = (id) => JSON.stringify(shape[id], (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)), T = shape['T/8'], E = shape['E/12'], M = shape['M/2'], D = shape['D/1']; ok(T.h <= 26 && T.fine > 0.5, 'T/8 thin, fine grooves: ' + f('T/8')); ok(E.h >= 2 * T.h && E.empty < 0.15, 'E/12 thick, hardly a gap: ' + f('E/12')); ok(M.empty > 0.45 && M.fine > 0.6, 'M/2 threads and gaps: ' + f('M/2')); ok(D.empty > 0.55 && D.fine < 0.3, 'D/1 islands: ' + f('D/1')); }
  ok(K.n > 1500, 'the field has its rocks: ' + K.n); const row = SF.SPACE_SKY['T/8'], M = SF.beltMap(row, K), S = SF.beltStones(row, M, K, 9000), T = SF.beltStones(row, SF.beltMap(row, K), K, 9000); ok(Buffer.compare(Buffer.from(S.data.buffer), Buffer.from(T.data.buffer)) === 0, 'the same rubble at every build'); ok(Math.abs(S.data.length / 8 - 9000 * SF.beltRow(row).stones) < 90 && S.cells.reduce((a, c) => a + c.n, 0) === S.data.length / 8, 'about as many stones as asked for: ' + S.data.length / 8 + ', ' + S.cells.reduce((a, c) => a + c.n, 0));
  let sorted = true, inside = true, big = 0; for (const c of S.cells) for (let i = 0; i < c.n; i++) { const o = (c.at + i) * 8, s = S.data[o + 3]; if (i && s > S.data[o - 5] + 1e-6) sorted = false; if (Math.abs(S.data[o] - c.x) > 128.01 || Math.abs(S.data[o + 2] - c.z) > 128.01 || Math.abs(s - c.sizes[i]) > 1e-5) inside = false; big = Math.max(big, s); } ok(sorted, 'in every square the largest first'); ok(inside, 'every stone lies in its square'); ok(big < 6 && big > 3, 'none as large as a rock: ' + big.toFixed(2));
}
// ---- what is drawn: a list made for one view holds for some frames, and even in the hardest turn nothing that is in the picture is missing from it
{
  const T = ctx.THREE, G = SF.gfx, was = [G.tex, G.quality, G.post, G.air, SF.ATMOS]; G.tex = { mats: {} }; G.quality = G.presets.high; G.post = { mk: () => new T.ShaderMaterial() }; G.air = { mDraw: { uniforms: {} } }; SF.ATMOS = SF.ATMOS || { FOG_FAR: 1900 }; const w = start('E/12').w, scene = new T.Scene(), row = SF.SPACE_SKY['E/12'], K = new SF.SpaceRocks(w, scene, row), B = new SF.SpaceBelt(scene, row, K);
  const cam = new T.PerspectiveCamera(70, 16 / 9, 0.16, 1940), V = new SF.PassView(), m = new T.Matrix4(), mod = (v) => ((((v + 1024) % 2048) + 2048) % 2048) - 1024; let h = 0, x = -900, z = 900, made = 0, missing = 0, looked = 0, stones = 0, lost = 0; const D = B.pic.value.image.data;
  for (let f = 0; f < 150; f++) {
    const turn = f < 50 ? 0 : f < 100 ? 2.4 : 0.5; h += turn / 60; x += Math.sin(h) * 110 / 60; z -= Math.cos(h) * 110 / 60; cam.position.set(x, 40, z); cam.rotation.set(0, -h, f > 100 ? 0.6 : 0, 'YXZ'); cam.updateMatrixWorld(); K.update(f / 60, 1); if (f === 60) K.gone(...[...K.at.keys()].slice(700, 701).map((k) => [k & 127, k >> 7])[0]);
    const before = [...K.passes.values()].map((L) => L.held.now).join(); K.pass(cam, 1440, null); B.pass(cam, 1440); if ([...K.passes.values()].map((L) => L.held.now).join() !== before) made++; if (f % 3) continue;
    V.set(cam, 1440); const L = [...K.passes.values()][0], have = new Set(); for (const it of L.it.values()) for (let i = 0; i < it.mesh.count; i++) { const o = (it.base + i) * 20; have.add(Math.round(mod(L.data[o + 12])) + ',' + Math.round(L.data[o + 13] * 8) + ',' + Math.round(mod(L.data[o + 14]))); }
    for (let i = 0; i < K.n; i++) { if (!K.live[i]) continue; const px = x + mod(K.x[i] - x), pz = z + mod(K.z[i] - z), d = Math.hypot(px - x, K.y[i] - 40, pz - z); if (d > (860 + 760 * K.seed[i * 6 + 3]) * 0.97 || !V.ball(px, K.y[i], pz, 9)) continue; looked++; if (!have.has(Math.round(mod(px)) + ',' + Math.round(K.y[i] * 8) + ',' + Math.round(mod(pz)))) missing++; }
    const ids = new Set(); for (const S of B.mesh) for (const q of S) { const a = q.geometry.attributes.aId.array; for (let i = 0; i < q.geometry.instanceCount; i++) ids.add(a[i]); } for (let i = 0; i < B.stones; i += 7) { const px = x + mod(D[i * 8] - x), pz = z + mod(D[i * 8 + 2] - z), d = Math.hypot(px - x, D[i * 8 + 1] - 40, pz - z), s = D[i * 8 + 3]; if (d > 800 || s * V.k / Math.max(d, 1) < 0.9 || !V.ball(px, D[i * 8 + 1], pz, 1)) continue; stones++; if (!ids.has(i)) lost++; }
  }
  ok(looked > 5000 && missing === 0, 'rocks in the picture that the list has forgotten: ' + missing + ' of ' + looked); ok(stones > 5000 && lost === 0, 'stones: ' + lost + ' of ' + stones); ok(made < 110, 'lists made in 150 frames: ' + made); void m; K.dispose(); B.dispose(); [G.tex, G.quality, G.post, G.air, SF.ATMOS] = was;
}

// ---- two seconds ahead
{
  const { app, w } = start('T/8'), s = app.ship, go = (x, y, z, vx, vy, vz) => { s.x = SF.wrap(x); s.y = SF.wrap(y); s.z = z; s.x_vel = Math.round(vx * P24); s.y_vel = Math.round(vy * P24); s.z_vel = Math.round((vz || 0) * P24); };
  const M = app.game.mm; if (M) M.dock.status = 0; let rock = null; for (let oy = 10; oy < 118 && !rock; oy++) for (let ox = 10; ox < 118 && !rock; ox++) { const id = w.poly[(oy << 7) | ox]; if (id < 9 || id > 24) continue; let free = true; for (let k = 1; k < 9; k++) for (let d = -1; d <= 1; d++) if (w.poly[((oy + k) << 7) | (ox + d)]) free = false; if (free) rock = [ox, oy]; }
  ok(!!rock, 'a rock with nothing before it'); const z = w.objectBaseHeight(rock[0], rock[1]) / SF.STEPS_PER_CELL, X = rock[0] * 2, Y = rock[1] * 2;
  Space._turn = null; go(X, Y + 11, z, 0, -0.3, 0); const D = Space.look(app); ok(D && D.kind === 'rock' && Math.abs(SF.wrapDelta(D.x - X)) < 0.01 && Math.abs(SF.wrapDelta(D.y - Y)) < 0.01, 'straight at a rock: ' + JSON.stringify(D && D.kind)); ok(D && D.t > 1.1 && D.t < 1.5, 'and when: ' + (D && D.t.toFixed(2)) + ' s, 11 cells at 7.5 a second');
  Space._turn = null; go(X, Y + 17, z, 0, -0.3, 0); ok(!Space.look(app), 'further away than two seconds: nothing yet');
  Space._turn = null; go(X, Y + 11, z + 3.2, 0, -0.3, 0); ok(!Space.look(app), 'well over it: nothing'); Space._turn = null; go(X, Y + 11, z, 0, 0.3, 0); const back = Space.look(app); ok(!back || Math.abs(SF.wrapDelta(back.y - Y)) > 0.01 || Math.abs(SF.wrapDelta(back.x - X)) > 0.01, 'away from it: not this one');
  Space._turn = null; let away = null; for (let k = 0; k < 9; k++) { const a = -Math.PI / 2 + (k - 8) * -0.055 - 0.44; go(X, Y + 11, z, Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0); away = Space.look(app); } go(X, Y + 11, z, 0, -0.3, 0); away = Space.look(app); ok(!away || Math.abs(SF.wrapDelta(away.x - X)) > 0.01, 'it stands before the nose, but the ship is turning off: no alarm');
  const foe = app.ships.items.find((e) => e.alive && e.kind === 'big' && e.sdb && e.sdb.side === 0 && e.rec && e.rec.boxes && e.rec.boxes.length); ok(!!foe, 'the station is there');
  if (foe) { const x = foe.x / P24, y = foe.y / P24, h = foe.z / P24; Space._turn = null; go(x, y + 15, h, 0, -0.35, 0); const H = Space.look(app); ok(H && H.kind === 'hull' && H.ship === foe && H.t > 0.3 && H.t < 2, 'a hull ahead: ' + (H && H.kind + ' ' + H.t.toFixed(2))); }
  const mother = M && M.mother && M.mother(); if (mother) { const x = mother.x / P24, y = mother.y / P24, h = mother.z / P24; let into = 0, against = 0; for (let k = 0; k < 64; k++) for (const dz of [-0.6, -0.3, 0, 0.3, 0.6]) { const a = k / 32 * Math.PI; Space._turn = null; go(x + Math.cos(a) * 9, y + Math.sin(a) * 9, h + dz, -Math.cos(a) * 0.25, -Math.sin(a) * 0.25, 0); const q = Space.look(app); if (q && q.kind === 'hull') against++; else into++; } ok(against > 60, 'a friend has a hull too: ' + against + ' of 320 ways'); ok(into > 0, 'and a bay one may fly into: ' + into + ' ways without an alarm'); }
  if (M) { M.dock.status = 1; Space._turn = null; go(X, Y + 11, z, 0, -0.3, 0); ok(!Space.look(app), 'docked: nothing to warn of'); }
}
// ---- the border of height, 128 cells up and down (the simulation goes round there by itself): the same words as at the sides, its lights only near it, above as below
{
  const { app } = start('T/8'), s = app.ship, said = [], T = ctx.THREE; Object.assign(app, { mode: 'flight', api: { say: (t) => said.push(t) } }); SF.uiOptions = Object.assign(SF.uiOptions || {}, { pullUpWarn: true }); app.game.mm.dock.status = 0; Space.on = true; Space.edge = { x: SF.wrap(s.x + 100), y: SF.wrap(s.y + 100) }; Space._said = -1e9;
  const at = (z, vz) => { s.z = z; s.x_vel = s.y_vel = 0; s.z_vel = Math.round(vz * P24); Space.tick(app); return Space.near; };
  ok(!at(30, 0.4) && !said.length, 'climbing, far below it: nothing'); const up = at(112, 0.4); ok(up && Math.abs(up.far - 16) < 0.01 && Math.abs(up.t - 1.6) < 0.01, 'climbing, 16 cells below it: ' + JSON.stringify(up)); ok(said.length === 1 && /OTHER SIDE/.test(said[0]), 'and it is said'); at(114, 0.4); ok(said.length === 1, 'once'); ok(!at(112, -0.4), 'on the way down again: nothing');
  Space._said = -1e9; const dn = at(-112, -0.4); ok(dn && Math.abs(dn.far - 16) < 0.01 && said.length === 2, 'diving under the field: the same border from the other side'); ok(!at(-112, 0.4), 'and up again: nothing');
  const row = SF.SPACE_SKY['T/8'], M = new SF.SpaceMarks({ fxScene: new T.Scene(), U: { uTime: { value: 0 } } }, row), cam = new T.PerspectiveCamera(70, 1.6, 0.16, 1940), lid = M.veil[2], show = (y, o) => { cam.position.set(100, y, 200); M.update(app, cam, 0.016, Object.assign({ show: true, edge: { x: 0, y: 0 }, danger: null, air: null, pixels: 720 }, o)); return lid.visible ? lid.position.y : null; };
  ok(show(200) === null && show(-300) === null, 'its lights are not there in the middle of the world'); ok(show(800) === 1024 && show(-800) === -1024, 'near it they are, above and below'); ok(show(800, { show: false }) === null && show(800, { edge: null }) === null, 'and not in a photo, nor without the option');
  // the lights at the sides stand on the line itself, wherever he comes from, and go out slowly on the way home
  { const L = { x: 40, y: 200 }, wall = (x, y, a) => { cam.position.set(SF.sx(x), 60, SF.sz(y)); M.update(app, cam, a === undefined ? 0.016 : 9, { show: true, edge: L, edgeA: a, danger: null, air: null, pixels: 720 }); return M.veil.slice(0, 2).map((v) => (v.visible ? [v.position.x, v.position.z] : null)); }, off = (a, b) => Math.abs(((a - b + 1024) % 2048 + 2048) % 2048 - 1024);
    const a = wall(20, 90)[0], b = wall(250, 190)[1], c = wall(150, 60); ok(a && off(a[0], SF.sx(40)) < 0.01 && Math.abs(a[0] - SF.sx(20)) < SF.SPACE_VEIL, 'before the line in x: ' + a); ok(b && off(b[1], SF.sz(200)) < 0.01 && Math.abs(b[1] - SF.sz(190)) < SF.SPACE_VEIL, 'before the line in y: ' + b); ok(!c[0] && !c[1], 'far from both: nothing'); ok(!wall(20, 190, 0)[0], 'on the way home: nothing'); wall(20, 190, 1); }
  // the mothership's beacon: a spark far away, two flashes when she calls him home, nothing when she is near enough to be seen
  { Object.assign(app, { time: 0 }); const H = Space.homes(app), lamp = (o, time) => { app.time = time || 0; const e = H.list[0]; cam.position.set(SF.sx(e.x / P24) + (o.d || 900), 60, SF.sz(e.y / P24)); M.update(app, cam, 0.016, { show: true, edge: null, danger: null, air: null, home: { list: H.list, call: !!o.call }, pixels: 720 }); return M.sparks.visible ? M.T.array[3] : 0; };
    ok(H && H.list.length === 1 && !H.call, 'T/8 has one of them, and she does not call yet'); ok(lamp({ d: 1010 }) > 0.5 && lamp({ d: 60 }) === 0, 'a spark far away, none close by'); ok(lamp({ call: 1 }, 0.10) > 3 * lamp({ call: 1 }, 1.4) && lamp({ call: 1 }, 0.36) > 3 * lamp({ call: 1 }, 1.4), 'two flashes and a pause'); ok(lamp({ d: 300, call: 1 }, 0.1) > 0 && lamp({ d: 300 }, 0.1) === 0, 'calling she is seen from nearer too'); }
  M.dispose(); Space.on = false; Space.edge = null;
}
// ---- the threads of dust: a point or a short thread at cruise, long with the burner, bent in a turn, never a line without end
{
  const F = SF.dustFilm, long = (v, w, b) => v * F(v, w, b).t; ok(long(12, 0, 0) < 0.5 && long(40, 0, 0) < 1.3, 'at cruise: ' + long(40, 0, 0).toFixed(2) + ' units'); ok(long(90, 0, 1) > 8 && long(90, 0, 1) > 6 * long(40, 0, 0), 'with the burner: ' + long(90, 0, 1).toFixed(1) + ' units'); let far = 0, bend = 0; for (let v = 0; v < 1200; v += 7) for (const b of [0, 0.5, 1]) for (const w of [0, 0.4, 1.5, 6, 20]) { far = Math.max(far, long(v, w, b)); bend = Math.max(bend, w * F(v, w, b).turn); }
  ok(far < 26, 'never longer than a fast dive makes them: ' + far.toFixed(1)); ok(bend <= 0.3001, 'never bent by more than 17 degrees'); ok(F(80, 1.2, 1).turn === F(80, 1.2, 1).t, 'a usual turn bends them as it is'); ok(F(0, 0, 0).on === 0 && F(60, 0, 0).on === 1, 'standing still there is less of them');
  // the threads of air of a planet (sf_rush.js) are not drawn in space
  const T = ctx.THREE, G = SF.gfx, was = [G.post, G.fields, G.water, SF.FX]; SF.FX = SF.FX || { TYPE: {} }; SF.CELLKIND = SF.CELLKIND || { SEA: 0, GRASS: 1, ROCK: 2, PAD: 3, COAST: 4, ALT: 5 }; vm.runInContext(fs.readFileSync(path.join(S.ROOT, 'demo/js/sf_rush.js'), 'utf8'), ctx); G.post = { waves: [] }; G.fields = { kinds: null }; G.water = null;
  const lines = (space) => { let n = 0; const fx = { space, fire: 1, waves: [], drops: [], near: (d) => d, ground: () => -1e9, world: () => ({ air: 0 }), spawnBeam: () => n++ }, app = { fx, mode: 'flight', proxy: {}, ship: { speed: 2400, thrust_control: 1000 }, shipMesh: { userData: { size: 1 } }, _v: { pos: new T.Vector3(0, 90, 0), fwd: new T.Vector3(0, 0, -1) } }, R = SF.Rush(app, () => null); for (let i = 0; i < 200; i++) { app._v.pos.z -= 2; R.air(1 / 60); } return n; };
  const air = lines(false), none = lines(true); ok(air > 10 && none === 0, 'streaks of air: ' + air + ' over a planet, ' + none + ' in space'); [G.post, G.fields, G.water, SF.FX] = was;
}
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
