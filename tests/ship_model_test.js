// node tests/ship_model_test.js — the player's fighter (sf_ship_model.js) beside the hull it follows (sf_models_ship.js): the same outline, guns and
// nozzles at their hardpoints, no triangle turned inward, every level of every part another ship, the same bytes at every build, nothing drawn by dice.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..');
const ctx = { console: Object.assign({}, console, { warn() {} }), Buffer, Math, Uint8Array, Uint16Array, Uint32Array, Int32Array, Int16Array, Float32Array, Promise, performance }; ctx.globalThis = ctx; ctx.window = ctx; ctx.self = ctx; vm.createContext(ctx);
const load = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
load('demo/vendor/three.min.js'); for (const f of ['sf_core.js', 'sf_ag.js', 'sf_meshbuilder.js', 'sf_model_mats.js', 'sf_kit.js', 'sf_models_ship.js', 'sf_ship_model.js', 'sf_ship_parts.js']) load('demo/js/' + f);
const SF = ctx.SF, M = SF.shipModel, H = SF.shipModels.HARDPOINTS; let fails = 0, passes = 0; const ok = (c, what) => { if (c) passes++; else { fails++; console.log('FAIL', what); } };
const at = (lod, o) => SF.atLevel(lod, () => M.build(o)), verts = (mb) => { const V = mb.verts, out = []; for (let i = 0; i < V.length; i += 16) out.push([V[i], V[i + 1], V[i + 2]]); return out; };
const box = (mb) => { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const p of verts(mb)) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } return lo.concat(hi); };
const inward = (mb) => { const V = mb.verts, I = mb.indices; let n = 0; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 16, I[t + 1] * 16, I[t + 2] * 16], u = [0, 1, 2].map((k) => V[b + k] - V[a + k]), w = [0, 1, 2].map((k) => V[c + k] - V[a + k]), N = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; let d = 0; for (let k = 0; k < 3; k++) d += N[k] * (V[a + 3 + k] + V[b + 3 + k] + V[c + 3 + k]); if (d < -1e-9) n++; } return n; };
const bytes = (mb) => { const g = mb.toGeometry(SF.SHIP_MODEL_SCALE()); let h = 0; for (const q of [g.opaque, g.translucent]) for (const k of ['position', 'aColor', 'aMat']) for (const v of q.attributes[k].array) h = (Math.imul(h, 31) + Math.round(v * 1e4)) | 0; return h + ':' + mb.indices.length; };

const old = box(SF.shipModels.buildFighterMesh()), tris = {};
for (const lod of [0, 1, 2]) for (const o of [{}, { laser: 0, engine: 0, control: 0, shields: 0 }, { laser: 7, engine: 7, control: 7, shields: 7 }]) {
  const mb = at(lod, o), b = box(mb), id = 'level ' + lod + ' ' + JSON.stringify(o); tris[lod] = Math.max(tris[lod] || 0, mb.indices.length / 3);
  ok(b.every((v, k) => Math.abs(v - old[k]) < 0.06), 'the outline is that of the old hull, ' + id + ': ' + b.map((v) => v.toFixed(2)) + ' against ' + old.map((v) => v.toFixed(2)));
  ok(inward(mb) === 0, 'no triangle turned inward, ' + id); ok(!mb.verts.some((v) => v !== v), 'every number is a number, ' + id);
}
ok(tris[2] <= 6000 && tris[1] <= 6400 && tris[0] < 20000, 'triangles of the full ship: LOW ' + tris[2] + ', HIGH ' + tris[1] + ', ULTRA ' + tris[0]); console.log('  triangles with all levels: LOW ' + tris[2] + ', HIGH ' + tris[1] + ', ULTRA ' + tris[0]);
// the guns end where shots begin, the nozzles where flames begin
for (const l of [2, 4, 7]) for (const s of ['LEFT', 'RIGHT']) { const g = H[s + '_LASER'], tip = Math.min(...verts(at(1, { laser: l })).filter((p) => Math.abs(p[0] - g[0]) < 0.12 && Math.abs(p[1] - g[1]) < 0.12).map((p) => p[2])); ok(Math.abs(tip - g[2]) < 0.10, s + ' gun of laser ' + l + ' ends at its hardpoint: ' + tip.toFixed(2)); }
for (const s of ['LEFT', 'RIGHT']) { const g = H[s + '_ENGINE'], rim = Math.max(...verts(at(1, {})).filter((p) => Math.hypot(p[0] - g[0], p[1] - g[1]) < 0.55).map((p) => p[2])); ok(rim >= g[2] && rim < g[2] + 0.12, s + ' nozzle ends round its hardpoint: ' + rim.toFixed(2)); }
for (const part of ['laser', 'engine', 'control', 'shields']) { const seen = new Set(); for (let v = 0; v < 8; v++) seen.add(bytes(at(1, { [part]: v }))); console.log('  ' + part + ': ' + seen.size + ' different ships at 8 levels'); ok(seen.size === 8, 'every level of ' + part + ' is another ship: ' + seen.size); }
ok(bytes(at(0, {})) === bytes(at(0, {})) && bytes(at(1, {})) === bytes(at(1, {})), 'the same bytes at every build');
ok(!/Math\.random|SF\.rng|Date\.now/.test(fs.readFileSync(path.join(ROOT, 'demo/js/sf_ship_model.js'), 'utf8').replace(/^\/\/.*$/gm, '')), 'no dice and no clock in the builder');
// what moves is one mesh with the rest: a row of the kit's table each, led by the view, the left side the mirror image of the right one
{
  const mb = at(1, { laser: 7, engine: 7, control: 7, shields: 7 }), E = mb.ext, V = mb.verts, moved = new Map(); for (let i = 0; i < V.length / 16; i++) { const m = E[i * 8 + 6]; if (m) { const q = moved.get(m) || { l: 0, r: 0, z: 9 }; if (V[i * 16] < 0) q.l++; else q.r++; q.z = Math.min(q.z, V[i * 16 + 2]); moved.set(m, q); } }
  for (const [m, q] of moved) if (q.z < 0) moved.delete(m);      // (the two fans turn by the clock, each about its own axis)
  ok(moved.size >= 4 && [...moved.values()].every((q) => q.l === q.r), 'moving parts on both sides alike: ' + JSON.stringify([...moved.values()]));
  mb.toGeometry(SF.SHIP_MODEL_SCALE()); const T = SF.MOVE_TABLE, was = Array.from(T); M.pose({ flaps: 0.1, ailerons: [0.2, -0.1], rudders: [0.3, 0], nozzle: 0.05 }); const n = Array.from(T).filter((v, i) => v !== was[i]).length; ok(n === 5, 'the pose writes the angles and nothing else: ' + n + ' numbers');
}
// the ship's own surface hangs on a few lines of the shader of the models: they must still be there
{
  const src = fs.readFileSync(path.join(ROOT, 'demo/js/sf_model_shader.js'), 'utf8'), skin = fs.readFileSync(path.join(ROOT, 'demo/js/sf_ship_skin.js'), 'utf8'), cut = src.indexOf('const MODEL_FS'); SF.gfx = SF.gfx || {}; vm.runInContext(skin, ctx, { filename: 'sf_ship_skin.js' });
  SF.shipSkin.anchors.forEach((L, i) => { const part = i ? src.slice(cut) : src.slice(0, cut); for (const t of L) ok(part.split(t).length === 2, 'one line of the shader of the models for the ship: ' + t); });
  const mb = at(1, { engine: 7 }), hot = new Set(); for (let i = 5; i < mb.ext.length; i += 8) if (mb.ext[i] >= M.HEAT && mb.ext[i] !== M.DUSK) hot.add(mb.ext[i] - M.HEAT); ok(hot.size >= 8 && Math.max(...hot) <= 15, 'the nozzles are hot in ' + hot.size + ' steps of depth, none over 15');
}
// what hangs under it and what it stands on
{
  const P = SF.shipParts, part = (n, lod) => SF.atLevel(lod, () => P.build(n)), size = {}; let most = [0, 0];
  for (const n of P.KINDS) for (const lod of [0, 1]) { const mb = part(n, lod), t = mb.indices.length / 3; ok(inward(mb) === 0 && !mb.verts.some((v) => v !== v), n + ' at level ' + lod + ': every triangle looks outward'); ok(t <= (lod ? 720 : 1900), n + ' at level ' + lod + ': ' + t + ' triangles'); most[lod] = Math.max(most[lod], t); if (lod) size[n] = box(mb); }
  for (const q of P.LEGS) ok(Math.abs(q.at[1] + size[q.kind][1] + P.DECK) < 0.03, q.kind + ' stands on the deck: ' + (q.at[1] + size[q.kind][1]).toFixed(2));
  let low = 0, all = 0; for (const k in P.SLOTS) for (const [x, y] of P.SLOTS[k]) { low = Math.min(low, y + size[k][1]); all += part(k, 1).indices.length / 3; } ok(low > -P.DECK + 0.25, 'nothing that hangs under it touches the deck: ' + low.toFixed(2)); ok(all < 7500, 'everything it can carry on HIGH: ' + all + ' triangles');
  const near2 = (a, b) => P.SLOTS[a].every((p) => P.SLOTS[b].every((q) => p === q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.2 || Math.abs(p[2] - q[2]) > 1.5)); for (const a in P.SLOTS) for (const b in P.SLOTS) ok(near2(a, b), a + ' and ' + b + ' have room beside each other'); console.log('  what it can carry: ' + all + ' triangles on HIGH; the largest part ' + most.join(' ULTRA, ') + ' HIGH');
}
// the racks tell the real stock: a full one is filled up again after a shot, an empty place stays empty, and what leaves tells from where
{
  const T = ctx.THREE, warn = ctx.console.error; ctx.console.error = () => {}; SF.gfx = { modelMaterial: () => new T.ShaderMaterial(), castShadow: (o) => o, U: {} }; load('demo/js/sf_ship_view.js'); const sm = new T.Group(); sm.userData.scale = SF.SHIP_MODEL_SCALE();
  const S = new SF.shipView.Stores(sm), w = [0, 10, 3, 2, 0, 0, 1, 0], hang = (k) => S.mesh[k].count, run = (s) => { for (let t = 0; t < s; t += 1 / 60) S.update(w, 1 / 60); }; ctx.console.error = warn; S.level(1); S.update(w, 0); ok(hang('atg') === 4 && hang('ata') === 3 && hang('bomb') === 2 && hang('mine') === 1 && hang('ecm') === 0, 'what hangs there is what is in stock');
  const from = [0, 1, 2].map(() => { w[1]--; return S.leave('atg'); }); S.update(w, 0); ok(hang('atg') === 1 && new Set(from.map(String)).size === 3 && from.some((p) => p[0] < 0) && from.some((p) => p[0] > 0), 'three missiles leave from three places on both sides'); run(3); ok(hang('atg') === 4, 'and more come down out of the wing, seven are left');
  // LOW: the same stock as one mesh, put together anew only when it changes
  { ctx.console.error = () => {}; const w = [0, 10, 3, 2, 0, 0, 1, 0], L = new SF.shipView.Stores(sm); ctx.console.error = warn; const size = () => { const g = L.whole.geometry; return g.index ? g.index.count / 3 : 0; }; L.level(2); L.update(w, 0); const full = size(), g = L.whole.geometry; ok(L.whole.visible && full > 1500 && full < 5000 && !g.attributes.position.array.some((v) => v !== v) && Math.max(...g.index.array) < g.attributes.position.count, 'LOW carries it in one mesh: ' + full + ' triangles'); L.update(w, 1); ok(L.whole.geometry === g, 'made once'); w[3] = 0; L.update(w, 0); ok(size() < full && L.whole.geometry !== g, 'and again when a bomb is gone: ' + size()); L.level(1); L.update(w, 0); ok(!L.whole.visible && L.mesh.ata.count === 3, 'another level, the other way'); }
  w[2]--; ok(!!S.leave('ata'), 'one of three leaves'); run(3); ok(hang('ata') === 2, 'its place stays empty'); w[2] = 0; S.update(w, 0); ok(hang('ata') === 0 && S.leave('ata') === null, 'none left, none leaves'); const sent = S.mesh.atg.instanceMatrix.version; run(1); ok(S.mesh.atg.instanceMatrix.version === sent, 'nothing is sent to the card while nothing changes');
}
// the hangar of the page SHIP: built in small steps while the page is open; the crystals; the supplies
{
  for (const f of ['sf_crystal_view.js', 'sf_ship_wreck.js', 'sf_ship_garage.js']) load('demo/js/' + f); const max = { hall: [60000, 26000, 14000], table: [5200, 3400, 3400] };
  for (const n of ['table', 'hall']) for (const lod of [0, 1, 2]) {
    const k = SF.atLevel(lod, () => SF.kit(new SF.MeshBuilder(), { look: { base: 'friend' }, seed: 3 })), G = SF.garage.sets[n](k); let r, slow = 0, steps = 0; do { const t = performance.now(); r = G.next(); slow = Math.max(slow, performance.now() - t); steps++; } while (!r.done);
    const mb = r.value, t = mb.indices.length / 3; ok(!mb.verts.some((v) => v !== v), n + ' at level ' + lod + ': every number is a number'); ok(inward(mb) === 0, n + ' at level ' + lod + ': no triangle turned inward: ' + inward(mb)); ok(t < max[n][lod], n + ' at level ' + lod + ': ' + t + ' triangles'); if (n === 'hall') console.log('  the hangar at level ' + lod + ': ' + t + ' triangles in ' + steps + ' steps, the slowest ' + slow.toFixed(1) + ' ms');
  }
  for (const k of ['laser', 'shields', 'engine', 'control', 'atg', 'ata', 'bomb', 'beam', 'multi', 'mine', 'ecm', 'pods']) ok(!!SF.garage.views[k], 'the page SHIP has a view for ' + k);
  const mb = SF.atLevel(1, () => SF.supplyChute()); ok(inward(mb) === 0 && mb.indices.length / 3 < 1500, 'the supplies on their parachute: ' + mb.indices.length / 3 + ' triangles');
  const at1 = at(1, {}), V = at1.verts, I = at1.indices, n = new Array(8).fill(0); for (let t = 0; t < I.length; t += 3) n[SF.shipWreckPart(...[0, 1, 2].map((c) => (V[I[t] * 16 + c] + V[I[t + 1] * 16 + c] + V[I[t + 2] * 16 + c]) / 3))]++; ok(n.every((v) => v > 60) && [2, 4, 6].every((i) => Math.abs(n[i] - n[i + 1]) < 4), 'the wreck falls into eight parts, left like right: ' + n);
}
ok(M.key({ engine: 3, control: 2, shields: 9, weapons: [5] }) === '5327' && M.levels('5327').engine === 3, 'the key of a ship holds its four levels');
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
