// node tests/kit_test.js — the kit of all models (sf_kit.js) without a graphics card: every exhibit of tools/kit_show.js at every level of detail and in every
// look gives the same bytes twice, outward triangles with sound normals and texture coordinates, never sticks out over the finer level, gets cheaper with
// every level; closed solids are closed; the example at the head of the file is the one that is built; lamps note where they stand.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..'), ctx = { console, performance, Promise };
ctx.globalThis = ctx; ctx.window = ctx; ctx.self = ctx; vm.createContext(ctx);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8'), load = (rel) => vm.runInContext(read(rel), ctx, { filename: rel });
load('demo/vendor/three.min.js'); for (const f of ['core', 'ag', 'model_mats', 'meshbuilder', 'kit']) load('demo/js/sf_' + f + '.js'); load('tools/kit_show.js');
const SF = ctx.SF; let passes = 0, fails = 0; const ok = (c, what) => { if (c) passes++; else { fails++; console.log('FAIL', what); } };
const list = (a) => a.length + (a.length ? ': ' + a.slice(0, 6).join(', ') : '');

// what one mesh says about itself
function look(mb) {
  const V = mb.verts, I = mb.indices, R = { tris: I.length / 3, bad: 0, wrong: 0, flat: 0, normals: 0, uv: 0, vol: 0, box: [9e9, 9e9, 9e9, -9e9, -9e9, -9e9] };
  for (let i = 0; i < V.length; i++) if (!Number.isFinite(V[i])) R.bad++;
  for (let i = 0; i < V.length; i += 16) { if (Math.abs(Math.hypot(V[i + 3], V[i + 4], V[i + 5]) - 1) > 1e-3) R.normals++; if (Math.abs(V[i + 6]) > 400 || Math.abs(V[i + 7]) > 400) R.uv++; for (let k = 0; k < 3; k++) { R.box[k] = Math.min(R.box[k], V[i + k]); R.box[k + 3] = Math.max(R.box[k + 3], V[i + k]); } }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 16, b = I[t + 1] * 16, c = I[t + 2] * 16, u = [0, 1, 2].map((k) => V[b + k] - V[a + k]), v = [0, 1, 2].map((k) => V[c + k] - V[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], A = Math.hypot(...n); if (A < 1e-7) { R.flat++; continue; }
    if ([0, 1, 2].reduce((s, k) => s + n[k] * (V[a + 3 + k] + V[b + 3 + k] + V[c + 3 + k]), 0) / A / 3 < 0.1) R.wrong++; R.vol += (n[0] * V[a] + n[1] * V[a + 1] + n[2] * V[a + 2]) / 6;
  }
  return R;
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

{ // every exhibit, every level
  const bytes = [], sick = [], out = [], fat = [], ext = [], heavy = []; let total = [0, 0, 0, 0];
  for (const e of SF.KIT_SHOW) {
    let last = null, box = null; for (let l = 0; l < 4; l++) {
      const a = SF.atLevel(l, () => SF.kitShow(e)), b = SF.atLevel(l, () => SF.kitShow(e)), R = look(a), n = e.name + ' L' + l; total[l] += R.tris;
      if (!same(a.verts, b.verts) || !same(a.indices, b.indices) || !same(a.ext, b.ext)) bytes.push(n); if (R.bad || R.wrong || R.flat || R.normals || R.uv) sick.push(n + ' ' + [R.bad, R.wrong, R.flat, R.normals, R.uv]);
      if (a.ext.length > a.verts.length / 2 || a.ext.some((v) => !Number.isFinite(v))) ext.push(n); if (last !== null && R.tris > last) fat.push(n + ' ' + last + ' -> ' + R.tris); last = R.tris;
      if (box && R.tris) for (let k = 0; k < 3; k++) if (R.box[k] < box[k] - 0.35 || R.box[k + 3] > box[k + 3] + 0.35) out.push(n + ' axis ' + k); if (l < 2) box = R.box;
    }
  }
  ok(SF.KIT_SHOW.length > 25, 'there are exhibits (' + SF.KIT_SHOW.length + ')'); ok(!bytes.length, 'the same bytes at every build ' + list(bytes)); ok(!sick.length, 'numbers, winding, normals, texture coordinates are sound ' + list(sick));
  ok(!ext.length, 'the face data fit their vertices ' + list(ext)); ok(!fat.length, 'a lower level never has more triangles ' + list(fat)); ok(!out.length, 'a lower level never sticks out over the finer one ' + list(out));
  ok(total[1] < total[0] * 0.55 && total[2] < total[1] * 0.2 && total[3] < total[2] * 0.4, 'every level is much cheaper than the one before (' + total.join(' / ') + ')');
}
{ // every look builds; closed solids have the volume they should
  for (const l of ['friend', 'foe', 'city', { base: 'foe', hull: [0.3, 0.1, 0.1] }]) { const mb = new SF.MeshBuilder(1), k = SF.kit(mb, { look: l }); k.block(-3, 0, -2, 3, 3, 2, { size: 2 }).at(0, 3, 0, 0, () => k.bridge(0, 0, 0, 6, 3, 3).dish(1, 3, -1, 1)); ok(mb.indices.length > 900 && !look(mb).bad, 'look ' + JSON.stringify(l) + ' builds'); }
  const solid = (l, fn) => { const mb = new SF.MeshBuilder(l); fn(SF.kit(mb, {})); return look(mb).vol; }, near = (v, w, t) => Math.abs(v - w) <= t * w;
  for (let l = 0; l < 3; l++) {
    ok(near(solid(l, (k) => k.box(-1, 0, -2, 2, 4, 3, 'hull')), 60, 0.001), 'a box is closed, level ' + l); ok(near(solid(l, (k) => k.slab(-1, 0, -2, 2, 4, 3, 0.2, 'hull')), 60, 0.03), 'a slab is closed, level ' + l); ok(near(solid(l, (k) => k.tube([0, 0, 0], [0, 5, 0], 2, 2, 24, 'steel')), 62.8, l === 2 ? 0.13 : 0.03), 'a tube is closed, level ' + l);
    ok(near(solid(l, (k) => k.wedge([[0, 0, 0], [0, 0, -4], [0, 3, -4]], [[2, 0, 0], [2, 0, -4], [2, 3, -4]], 'hull')), 12, 0.001), 'a wedge with its outline counter-clockwise from its far end is closed, level ' + l); ok(solid(l, (k) => k.lathe([[0, 0], [2, 0], [2, 3], [0, 3]], { seg: 20 }, 'hull')) > 30, 'a lathe from low to high z faces out, level ' + l);
  }
  ok(near(solid(2, (k) => k.stairs(0, 0, 0, 1.2, 3, 4)), 7.2, 0.01) && solid(0, (k) => k.crate(0, 0, 0, 1)) > 0.3, 'stairs and crates face out');
}
{ // pieces that are placed by their frame: a wall frame on each side looks the same from its own front
  const n = (face) => { const mb = new SF.MeshBuilder(1), k = SF.kit(mb, {}); k.on([3, 2, 5], face, () => k.box(-1, -1, 0, 1, 1, 0.5, 'hull', '+z')); return [mb.verts[3], mb.verts[4], mb.verts[5]].map(Math.round).join(); };
  ok(n('+x') === '1,0,0' && n('-x') === '-1,0,0' && n('+y') === '0,1,0' && n('-y') === '0,-1,0' && n('+z') === '0,0,1' && n('-z') === '0,0,-1', 'a wall frame looks out of its face');
  const mb = new SF.MeshBuilder(1), k = SF.kit(mb, { age: 0.2, look: 'friend' }); k.with({ age: 0.9, open: 0.3, look: 'foe', lit: 0.2, seed: 9 }, () => { ok(mb.age === 0.9 && mb.open === 0.3 && k.foe && k.lit === 0.2, 'with() holds for its pieces'); }); ok(mb.age === 0.2 && mb.open === 1 && !k.foe && k.lit === 0 && k.seed === 1 && mb.stack.length === 1, 'and gives everything back');
  k.at(4, 1, -2, 0, () => k.lamp(0, 2, 'nav', { program: 'blink' })); const L = mb.lamps[0]; ok(L && Math.abs(L.at[0] - 4) < 1e-6 && Math.abs(L.at[1] - 3) < 1e-6 && L.at[2] > -2 && L.lamp > 0 && SF.lampLevel(L.lamp, 1) >= 0, 'a lamp notes where it stands in the model');
  k.move({ kind: 'turn', at: [0, 0, 0], axis: [0, 1, 0], speed: 0.1 }, () => k.box(0, 0, 0, 1, 1, 1, 'hull')); ok(mb.mover === 0 && mb.ext.some((v, i) => i % 8 === 6 && v > 0), 'what move() draws carries its mover, what follows does not');
}
{ // holes stay holes: no plate of a skin covers them, at any level
  for (let l = 0; l < 4; l++) { const mb = new SF.MeshBuilder(l), k = SF.kit(mb, {}); k.skin([0, 0, 0], [12, 0, 0], [12, 6, 0], [0, 6, 0], { size: 2, holes: [[3, 1, 7, 4]] }); let hit = 0; const V = mb.verts, I = mb.indices;
    for (let t = 0; t < I.length; t += 3) { const c = [0, 1].map((q) => (V[I[t] * 16 + q] + V[I[t + 1] * 16 + q] + V[I[t + 2] * 16 + q]) / 3); if (c[0] > 3.1 && c[0] < 6.9 && c[1] > 1.1 && c[1] < 3.9) hit++; } ok(hit === 0 && I.length > 0, 'a hole in a skin stays open at level ' + l); }
}
{ // the page at the head
  const kit = read('demo/js/sf_kit.js'), head = kit.slice(0, kit.indexOf('(function (SF)')), norm = (s) => s.replace(/^\s*\/\/\s?/gm, '').replace(/\/\/.*$/gm, '').replace(/\s+/g, ' ').trim(), cut = (s) => { const i = s.indexOf('const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: \'city\''); return norm(s.slice(i, s.indexOf('return mb;', i))); };
  ok(cut(head).length > 600 && cut(head) === cut(read('tools/kit_show.js')), 'the example at the head is the one that is built, word for word');
  const named = new Set((head.match(/\b[a-z][a-zA-Z]*(?=\()/g) || [])), miss = Object.getOwnPropertyNames(SF.Kit.prototype).filter((n) => !/^_|^(constructor|see|rng|colour|lod)$/.test(n) && !named.has(n) && !head.includes(n + '(')); ok(!miss.length, 'every piece is named at the head ' + list(miss));
  const gone = [...head.matchAll(/^\/\/\s{3}([a-z][a-zA-Z]*)\(/gm)].map((m) => m[1]).filter((n) => !SF.Kit.prototype[n]); ok(!gone.length, 'and the head names nothing that does not exist ' + list(gone)); ok(!/Math\.random|Date\.now|performance\.now/.test(kit.slice(kit.indexOf('(function (SF)'))), 'no chance and no clock in the kit');
}
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
// made with ❤ by idlebg.com
