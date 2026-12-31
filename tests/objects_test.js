// node tests/objects_test.js — the drawing of the object layer (sf_objects.js) without a graphics card: before every pass the lists hold exactly what the
// pass's camera can see (compared with a plain search over all nine wrap copies), at a level whose missing parts are too small to see; and the levels
// themselves (sf_meshbuilder.js): the same bytes at every build, never bigger than the finer one, distances to a face's edges.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..'), ctx = { console, performance, Promise };
ctx.globalThis = ctx; ctx.window = ctx; ctx.self = ctx; vm.createContext(ctx);
const load = (rel) => vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel });
load('demo/vendor/three.min.js'); for (const f of ['core', 'ag', 'meshbuilder', 'model_mats', 'kit', 'terrain_shader', 'models_ship', 'models_buildings', 'models_earth', 'models_sets', 'models_sea', 'models_city', 'models_worldkit', 'models_ice', 'models_chem', 'models_warrior', 'models_death', 'objects']) load('demo/js/sf_' + f + '.js');
const SF = ctx.SF, THREE = ctx.THREE; let passes = 0, fails = 0; const ok = (c, what) => { if (c) passes++; else { fails++; console.log('FAIL', what); } };
let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

SF.ATMOS = SF.ATMOS || {}; SF.ATMOS.FOG_FAR = 1900;
SF.gfx = { quality: { models: 1 }, fxScene: new THREE.Scene(), modelMaterial: () => new THREE.MeshBasicMaterial(), early: (m) => m, castShadow: (o) => o };
// a map: 400 objects of twelve kinds, some on hills
const cells = new Map(); while (cells.size < 400) cells.set(Math.floor(rnd() * 16384), [1, 2, 3, 5, 6, 7, 9, 12, 14, 18, 22, 40][Math.floor(rnd() * 12)]);
const world = { graphics: 'EARTH', p: (x, y) => cells.get((y << 7) | x) || 0, objectBaseHeight: (x, y) => ((x * 7 + y * 3) % 5) * 9 };
const scene = new THREE.Scene(), layer = new SF.ObjectLayer(world, scene), SPAN = 256 * SF.CELL;
ok(layer.count === 400, 'the map\'s objects are in the list');

// what the last pass drew: every instance of its meshes as model:x,z, read from the buffer that goes to the card
const PICTURE = { height: 1440 }, MAP = { height: 9999, viewport: { w: 2048 } }, page = { domElement: { height: 1440 } };
function lists(shadow) {
  const out = [], S = layer.now; let double = 0, turned = 0; const seen = new Set(); if (S.shadow !== shadow || !S.group.visible || layer.passes.some((q) => q !== S && q.group.visible)) turned = 1e9;
  for (const g of layer.groups.values()) for (const L of new Set(g.lv)) if (L) for (const p of L.parts) {
    const it = S.index.get(p); if (!it) { if (p.solid || !shadow) turned += L.n; continue; } if (it.mesh.count !== (L.n || it.mesh.count) || it.mesh.visible !== it.mesh.count > 0 || it.room < L.n) turned++; if (p !== L.parts[0]) continue;
    for (let k = 0; k < L.n; k++) {
      const o = (it.base + k) * 18, D = it.rows.data, key = g.model + ':' + Math.round(D[o + 12]) + ',' + Math.round(D[o + 13]) + ',' + Math.round(D[o + 14]); if (seen.has(key)) double++; seen.add(key); out.push([key, L, g, D[o + 12], D[o + 13], D[o + 14]]);
      if (Math.abs(Math.hypot(D[o], D[o + 2]) - 1) > 1e-6 || D[o] !== D[o + 10] || D[o + 2] !== -D[o + 8] || D[o + 5] !== 1 || D[o + 15] !== 1 || D[o + 16] !== Math.fround(L.e[k].dmg) || D[o + 17] !== Math.fround(L.e[k].seed)) turned++;
    }
  }
  return { out, seen, double, turned };
}
function search(cam, far, more, wide) {
  const pm = cam.projectionMatrix.clone(); if (wide) { pm.elements[0] /= wide; pm.elements[5] /= wide; }
  const F = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(pm, cam.matrixWorldInverse)), S = new THREE.Sphere(), want = new Set(), c = layer._view.at;
  for (const g of layer.groups.values()) for (const e of g.entries) if (g.lv.length) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const x = e.sx + i * SPAN, z = e.sz + j * SPAN; if (Math.hypot(x - c[0], z - c[2]) > far) continue; S.center.set(x, e.z * SF.CELL + g.midY, z); S.radius = g.r + (more || 0);
    if (F.planes.every((p, i) => i === 4 || p.distanceToPoint(S.center) >= -S.radius)) want.add(g.model + ':' + Math.round(x) + ',' + Math.round(e.z * SF.CELL) + ',' + Math.round(z));
  }
  return want;
}
{
  let lost = 0, extra = 0, twice = 0, total = 0, blind = 0, wrong = 0; const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.16, 1940);
  for (let n = 0; n < 60; n++) {
    cam.position.set(-rnd() * SPAN, 5 + rnd() * 160, rnd() * SPAN); cam.rotation.set((rnd() - 0.6) * 1.2, rnd() * 6.28, (rnd() - 0.5) * 2, 'YXZ'); cam.updateMatrixWorld();
    if (n % 5 === 0) { cam.position.x = 0; cam.updateMatrixWorld(); }                                     // on the seam
    layer.update(n / 60); scene.onBeforeRender(page, scene, cam, PICTURE); const L = lists(false), W = search(cam, 1959.9, -0.01), M = search(cam, 1965.1, 5.01, 1.121); total += W.size; twice += L.double; wrong += L.turned;
    for (const k of W) if (!L.seen.has(k)) lost++; for (const k of L.seen) if (!M.has(k)) extra++;
    for (const [, lv, g, x, y, z] of L.out) if (lv.lod > 1) { const d = Math.max(1, Math.hypot(x - cam.position.x, y + g.midY - cam.position.y, z - cam.position.z) - g.r * 0.6), px = SF.MeshBuilder.MISS[lv.lod] * 0.5 * cam.projectionMatrix.elements[5] * 720 / d; if (px > 1.75) blind++; }
  }
  ok(total > 3000 && lost === 0, 'every wrap copy in view is drawn (' + total + ' seen, ' + lost + ' lost)');
  ok(extra === 0 && twice === 0, 'nothing is drawn that lies outside the margin (5 units, an eighth of the view) the lists keep for the next pictures (' + extra + '), nothing twice (' + twice + ')');
  ok(blind === 0, 'what a level leaves out is smaller than two pixels (' + blind + ')'); ok(wrong === 0, 'the values of every instance stand in its place of the one buffer (' + wrong + ')');
  const S = layer.now; ok(layer.passes.length === 1 && S.grown < 12, 'one target, one set of lists, laid out anew ' + S.grown + ' times on sixty places');
  const [A, B] = S.rows, sent = (R) => { R.lo = 1e9; R.hi = 0; }; layer.version++; layer.pass(cam, 1440, PICTURE); sent(A); sent(B); const v = A.buf.version, w = B.buf.version;
  layer.pass(cam, 1440, PICTURE); ok(A.buf.version === v && B.buf.version === w, 'nothing goes to the card while nothing changes'); cam.position.y += 2; cam.updateMatrixWorld(); layer.pass(cam, 1440, PICTURE); ok(S.was.n === 2, 'a small step of the eye needs no new search');
  cam.position.y += 9; cam.updateMatrixWorld(); layer.pass(cam, 1440, PICTURE); const some = A.hi - A.lo; ok(some > 0 && some < A.data.length / 18 * 0.9, 'and only what lies between the first and the last change afterwards (' + some + ' of ' + A.data.length / 18 + ')');
}
{
  // guns look at the eye and turn in every picture: they alone go to the card then, and as finely as a pixel can show it
  const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.16, 1940), guns = [...cells].filter(([, id]) => /^(GUN|SAM[23])/.test(layer._modelFor(id))).length; cam.position.set(-900, 60, 700); cam.rotation.set(-0.15, 0.6, 0, 'YXZ'); cam.updateMatrixWorld(); layer.version++; layer.pass(cam, 1440, PICTURE);
  const S = layer.now, [A, B] = S.rows; let still = 0, sent = 0, most = 0, worst = 0, searched = 0; A.lo = B.lo = 1e9; A.hi = B.hi = 0;
  for (let n = 0; n < 200; n++) {
    const v = A.buf.version; cam.position.x += 0.21; cam.updateMatrixWorld(); layer.pass(cam, 1440, PICTURE); if (S.was.n) { if (A.buf.version === v) still++; sent += Math.max(0, B.hi - B.lo); } else searched++; most = Math.max(most, S.spins.reduce((t, x) => t + x[1], 0)); A.lo = B.lo = 1e9; A.hi = B.hi = 0;
    for (const [it, k, , X, Z] of S.spins) for (let i = 0; i < k; i++) { const D = it.rows.data, o = (it.base + i) * 18, dx = cam.position.x - X[i], dz = cam.position.z - Z[i], d = Math.hypot(dx, dz); worst = Math.max(worst, Math.acos(Math.min(1, (D[o] * dz + D[o + 8] * dx) / d)) * it.reach * cam.projectionMatrix.elements[5] * 720 / d); }
  }
  ok(guns > 20 && most > 5 && still === 200 - searched, 'while guns turn (' + most + ' in view) what stands is not sent again (' + still + ' of ' + (200 - searched) + ' pictures between searches)'); ok(sent / 200 < most && B.data.length < A.data.length / 2, 'their buffer is small, and not all of it goes every time: ' + (sent / 200).toFixed(1) + ' rows a picture'); ok(worst < 0.4, 'and they look at the eye as exactly as a pixel shows it (off by ' + worst.toFixed(2) + ' pixels at most)');
}
{
  // a flight, picture by picture: the lists of a moment ago serve again and again, and still nobody in view is ever missing
  let lost = 0, total = 0, made = 0; const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.16, 1940), v = new THREE.Vector3(); cam.position.set(-900, 40, 700); cam.rotation.set(-0.1, 1, 0, 'YXZ'); cam.updateMatrixWorld();
  for (let n = 0; n < 240; n++) {
    const hard = n > 120; cam.rotation.y += (hard ? 1.4 : 0.15) * Math.PI / 180; cam.rotation.z += (hard ? 0.9 : 0.1) * Math.PI / 180; v.set(0, 0, -1.7).applyQuaternion(cam.quaternion); cam.position.add(v); cam.updateMatrixWorld();
    layer.update(n / 60); scene.onBeforeRender(page, scene, cam, PICTURE); if (!layer.now.was.n) made++; if (n % 3) continue; const L = lists(false), W = search(cam, 1954.9, -0.01); total += W.size; for (const k of W) if (!L.seen.has(k)) lost++;
  }
  ok(total > 3000 && lost === 0, 'in flight and in a hard turn everybody in view is drawn, from lists that serve for several pictures (' + total + ' seen, ' + lost + ' lost)'); ok(made < 150, 'and most pictures need no search (' + made + ' of 240)');
}
{
  let lost = 0, extra = 0, total = 0, wrong = 0; const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2), v = new THREE.Vector3(); cam.layers.set(1); cam.position.set(300, 250, -640); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
  for (let n = 0; n < 40; n++) {                     // the two shadow maps, as sf_gfx.js sets them up: its left / right may belong to the other one
    const E = n & 1 ? 430 : 46; v.set(-rnd() * SPAN, 35, rnd() * SPAN).applyMatrix4(cam.matrixWorldInverse); cam.left = v.x - E; cam.right = v.x + E; cam.bottom = v.y - E; cam.top = v.y + E; cam.near = -v.z - 900; cam.far = -v.z + 900; cam.updateProjectionMatrix(); cam.left = cam.right = 0;
    scene.onBeforeRender(page, scene, cam, MAP); const L = lists(true), W = search(cam, 1024, -0.01); total += W.size; wrong += L.turned; for (const k of W) if (!L.seen.has(k)) lost++; for (const k of L.seen) if (!W.has(k)) extra++;
  }
  ok(total > 300 && lost === 0, 'shadow maps: every caster in the map\'s view is drawn (' + total + ', ' + lost + ' lost)'); ok(extra <= total * 0.3, 'shadow maps: hardly more than that (' + extra + ')'); ok(wrong === 0 && layer.passes.length === 3, 'each map has lists of its own, also side by side in one target (' + wrong + ')'); ok(Math.abs(layer._view.k - cam.projectionMatrix.elements[5] * 1024) < 1e-9, 'and counts its own pixels');
  ok([...layer.meshes()].every((m) => m.name.endsWith(':shadow') ? m.layers.mask === 2 : (m.layers.mask & 1) === 1), 'pictures and shadows have lists of their own');
}
{
  const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.16, 1940), e = layer.list[5], ox = e.ox, oy = e.oy; cam.position.set(e.sx, e.z * 8 + 40, e.sz + 60); cam.lookAt(e.sx, e.z * 8, e.sz); cam.updateMatrixWorld();
  layer.pass(cam, 1440, PICTURE); const has = () => lists(false).out.some((q) => q[3] === e.sx && q[5] === e.sz); ok(has(), 'an object in front of the camera is there'); layer.setCell(ox, oy, 0); layer.pass(cam, 1440, PICTURE); ok(!has(), 'a destroyed object is gone at once'); layer.setCell(ox, oy, 18); layer.pass(cam, 1440, PICTURE); ok(has(), 'its rubble is there');
  { const old = layer.passes.length; const other = { height: 900 }; for (let i = 0; i < 50; i++) layer.pass(cam, 900, other); layer.pass(cam, 800, { height: 800 }); ok(layer.passes.length === old + 1 && lists(false).turned === 0, 'lists of targets that are gone are used again (' + old + ' -> ' + layer.passes.length + ')'); }
  layer.dispose(); ok(scene.userData.sfPass.size === 0 && scene.children.length === 0, 'dispose takes everything off the scene');
}
// ---- the levels of every building model
{
  const M = SF.buildingModels, bad = [], fat = [], models = new Set(Object.values(SF.EL_MODEL)); for (const s of Object.values(SF.SET_MODEL || {})) for (const k of Object.values(s)) models.add(k); let n = 0;
  for (const key of models) for (const p of (SF.MODELS[key] || { parts: [] }).parts) {
    n++; let last = null; for (let l = 0; l < 4; l++) {
      const a = SF.atLevel(l, () => M[p.build](...(p.args || []))), b = SF.atLevel(l, () => M[p.build](...(p.args || []))); if (a.verts.length !== b.verts.length || a.verts.some((v, i) => v !== b.verts[i]) || a.ext.some((v, i) => v !== b.ext[i])) bad.push(key + ' ' + l);
      const box = [9e9, 9e9, 9e9, -9e9, -9e9, -9e9]; for (let i = 0; i < a.verts.length; i++) { const c = i % 16; if (c < 3) { box[c] = Math.min(box[c], a.verts[i]); box[c + 3] = Math.max(box[c + 3], a.verts[i]); } }
      if (last && a.verts.length && [0, 1, 2].some((c) => { const t = 0.05 + 0.03 * (last[c + 3] - last[c]); return box[c] < last[c] - t || box[c + 3] > last[c + 3] + t; })) fat.push(key + ' ' + l); if (a.verts.length && l < 2) last = box;
      if (a.ext.length > a.verts.length / 2) bad.push(key + ' ' + l + ': more face data than vertices');
    }
  }
  ok(n > 100 && !bad.length, n + ' parts x 4 levels: the same bytes at every build ' + bad.slice(0, 5)); ok(!fat.length, 'a far level never sticks out over the near one (round things: 3 %) ' + fat.slice(0, 8));
  ok(SF.MeshBuilder.level === 1, 'atLevel puts the level back');
}
{
  const mb = new SF.MeshBuilder(); mb.setMaterial(1, 1, 1).push().scale(2).addBox(3, 1, 5).pop(); let worst = 0; const V = mb.verts, E = mb.ext;
  ok(E.length === 24 * 8, 'a box: eight numbers for every vertex'); for (let i = 0; i < 24; i++) { const d = E.slice(i * 8, i * 8 + 4).sort((a, b) => a - b); worst = Math.max(worst, d[0], d[1]); }
  ok(worst < 1e-6, 'its corners lie on two edges'); const f = E.slice(0, 32), w = Math.hypot(V[16] - V[0], V[17] - V[1], V[18] - V[2]); ok(Math.abs(w - 6) < 1e-6 && Math.abs(f[1] - 6) < 1e-6 && Math.abs(f[3] - 2) < 1e-6, 'and are as far from the others as the face is wide, scaled');
  mb.verts.push(...new Array(48).fill(0)); mb.addTriangle([0, 0, 0], [1, 0, 0], [0, 1, 0]); mb.addBox(1, 1, 1); ok(mb.ext.length === mb.verts.length / 2 && mb.ext[24 * 8] === 1000 && mb.ext[24 * 8 + 4] === 1, 'raw vertices and triangles in between have no edges');
  const g = mb.toGeometry(1).opaque; ok(g.attributes.aFace && g.attributes.aFace.count === g.attributes.position.count, 'the geometry carries them');
}
// ---- a house that falls: its pieces wear the real walls, cut from the level of HIGH. The call is the one of every picture (_shell); only the boxes are
// made up here: two halves, each a group of its own, the left one flies
{
  load('demo/js/sf_debris_view.js'); SF.app = { objects: layer }; const D = Object.create(SF.DebrisView.prototype), P24 = 16777216, C = SF.CELL; Object.assign(D, { shells: new Map(), scene: new THREE.Scene(), objects: layer, mat: null, from: new WeakMap() });
  let n = 0, good = 0, bad = ''; for (const id of [1, 2, 3, 5, 6, 7, 9, 12, 14, 18, 22]) {
    const g = layer._group(layer._modelFor(id)), b = new THREE.Box3(); for (const q of g.lv[1].parts) if (q.solid) b.union(q.geo.boundingBox); if (b.isEmpty()) continue; n++;
    const x0 = -b.max.x / C, x1 = -b.min.x / C, m = (x0 + x1) / 2, y0 = b.min.z / C, y1 = b.max.z / C, z0 = b.min.y / C, z1 = b.max.y / C, box = (k, a, c) => [0, 0, k, 0].concat([a, y0, z0, c, y1, z1].map((v) => Math.round(v * P24)));
    const all = g.lv[1].parts.filter((q) => q.solid).reduce((t, q) => t + q.tris, 0), s = D._shell({ kind: 'section', gtype: id, stype: 0, groupMask: 2 }, [box(0, x0, m), box(1, m, x1)]), t = s.meshes.reduce((v, h) => v + h.geometry.index.count / 3, 0);
    if (s.meshes.length && t > 0 && t < all && D._shell({ kind: 'section', gtype: id, stype: 0, groupMask: 2 }, [box(0, x0, m), box(1, m, x1)]) === s) good++; else bad += ' ' + id + ':' + t + '/' + all;
  }
  ok(n > 8 && good === n, 'the pieces of ' + n + ' kinds of houses wear a part of their walls, built once' + bad);
  // a kind with several models: the piece wears the one that stood in the cell it comes from
  const V = SF.MODEL_VARIANTS || {}, was = layer.dress, kind = [2, 3, 5, 9].find((id) => layer._modelFor(id) in SF.MODELS), m = layer._modelFor(kind), other = 'RUBBLE_S', old = V[m]; V[m] = [m, other]; layer.dress = new Map([[(5 << 7) | 127, other], [(6 << 7) | 3, m]]);
  const from = (ox, oy) => D._stood({ gtype: kind, gx: (ox * 2 * P24 - 900000) >>> 0, gy: (oy * 2 * P24 + 700000) >>> 0, ax: 1e6, ay: -8e5 }, layer); ok(from(127, 5) === other && from(3, 6) === m && from(9, 9) === m, 'and of a kind with several models the very one that stood there'); layer.dress = was; if (old) V[m] = old; else delete V[m];
}
// ---- the lamps of the houses near the eye go into the list of lights, on ULTRA only
{
  layer.setCell(40, 40, 2); const { g, e } = layer.cells.get((40 << 7) | 40), was = [SF.gfx.lights, SF.gfx.quality, g.lamps], got = [], at = (x, z) => ({ position: { x, y: 20, z } }); g.lamps = [{ at: [16, 8, 0], color: [1, 0.5, 0.2], power: 1, radius: 40, lamp: 0 }]; SF.gfx.lights = { put: (...a) => got.push(a) };
  SF.gfx.quality = Object.assign({}, was[1], { light: 1 }); layer.shine(at(e.sx, e.sz)); const high = got.length; SF.gfx.quality = Object.assign({}, was[1], { light: 2 }); layer.shine(at(e.sx + SPAN, e.sz)); const S = SF.MODEL_SCALE, near = got.find((q) => Math.abs(q[0] - (e.sx + SPAN + 16 * S)) < 1e-6 && Math.abs(q[2] - e.sz) < 1e-6);
  ok(high === 0 && near && Math.abs(near[3] - 40 * S) < 1e-9, 'a lamp of a house near the eye lights its surroundings, on ULTRA only, in the copy of the world the eye is in'); [SF.gfx.lights, SF.gfx.quality, g.lamps] = was;
  // and a chimney breathes: one puff at a time, over its place, never on LOW, never over a wreck
  const puffs = [], fx = { add: (x, y, z) => puffs.push([x, y, z]) }, Q0 = SF.gfx.quality; g.plumes = [{ at: [4, 80, 20], size: 4, much: 1 }]; SF.gfx.quality = Object.assign({}, Q0, { models: 0 }); layer.breathe(at(e.sx, e.sz), 0.1, fx); const low = puffs.length; SF.gfx.quality = Object.assign({}, Q0, { models: 1 });
  layer.breathe(at(e.sx, e.sz), 0.1, fx); layer.breathe(at(e.sx, e.sz), 0.1, fx); const one = puffs.length; e.dmg = 0.8; layer.breathe(at(e.sx, e.sz), 9, fx); ok(low === 0 && one === 1 && puffs.length === 1 && Math.abs(puffs[0][0] - e.sx - 4 * S) < 1e-9 && puffs[0][1] > 30, 'steam rises from a chimney near the eye, puff by puff, not on LOW and not over a wreck'); SF.gfx.quality = Q0; g.plumes = [];
  // the beams of a lighthouse: seen in the dark only, two against each other, turning with its lens
  const rays = [], bx = { spawnBeam: (...a) => rays.push(a) }, L0 = SF.gfx.look; e.dmg = 0; g.beams = [{ at: [0, 40, 0], speed: 0.16, length: 120, radius: 30, power: 2, color: [1, 0.9, 0.6] }]; SF.gfx.look = { horizon: [0.8, 0.7, 0.5] }; layer.sweep(at(e.sx, e.sz), 0.02, bx); const byDay = rays.length;
  SF.gfx.look = { horizon: [0.02, 0.03, 0.05] }; layer.sweep(at(e.sx, e.sz), 0.02, bx); const p = rays[0], q = rays[rays.length / 2]; ok(byDay === 0 && rays.length > 11 && Math.abs(p[3] - e.sx + (q[3] - e.sx)) < 1e-6 && Math.abs(p[5] - e.sz + (q[5] - e.sz)) < 1e-6 && p[10] < 0.02, 'two beams against each other, in the dark only, for one picture'); SF.gfx.look = L0; g.beams = [];
}
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
