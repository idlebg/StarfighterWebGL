// node tests/cloak_test.js — the cloaked ships of H/12 (demo/js/sf_cloak.js, view only): the views of fighters and big ships never get them, each is drawn once as bent light, a shot and a hit
// make it clearer for a moment, nothing of the simulation is written, and the names it reads from the last step of the picture are there. A cruiser is hidden with the hull, the nozzles and the
// turning guns her own view (SF.CruiserView) has, and her parts fly when she dies.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..'), P24 = 16777216;
let passes = 0, fails = 0; const ok = (c, what) => { if (c) passes++; else { fails++; console.log('FAIL', what); } };
const c = { console: { log() {}, warn() {}, error: console.error }, performance, Math }; c.window = c.self = c.globalThis = c; vm.createContext(c);
const load = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
load('demo/vendor/three.min.js'); for (const f of ['core', 'ag', 'model_mats', 'meshbuilder', 'ships', 'kit', 'models_buildings', 'models_ship', 'ship_model', 'craft_kit', 'models_fighters', 'models_bigships', 'models_mother', 'models_cruisers']) load('demo/js/sf_' + f + '.js'); load('demo/data/graphics_SPACE.js');
const SF = c.SF, THREE = c.THREE, R = c.SF_GFXDATA.SPACE.ships, v = (value) => ({ value }), early = [];
SF.gfx = { fxScene: new THREE.Scene(), fxScene3: v(null), fxDepth: v(null), fxInvProj: v(new THREE.Matrix4()), fxRes: v(new THREE.Vector2()), fxSoft: v(1), sharedUniforms: (x) => Object.assign({ uTime: v(0) }, x), early: (m, o) => { early.push(o); return m; }, post: { mMerge: { uniforms: { uHz: v(null), uHzk: v(0), uAirOn: v(0) } } }, air: { over: { uAir: v(null), uAirD: v(null) } } };
load('demo/js/sf_cloak.js');

// the skin: one normal for one place, all of them a unit long, and it looks outward
{
  const g = SF.cloakSkin(SF.atLevel(2, () => SF.buildFighterParts(R['17'], 0)).whole, 0.5), P = g.getAttribute('position').array, N = g.getAttribute('normal').array, I = g.getIndex().array, seen = new Set(); let twice = 0, long = 0, vol = 0;
  for (let i = 0; i < P.length; i += 3) { const k = [0, 1, 2].map((a) => P[i + a].toFixed(3)).join(); if (seen.has(k)) twice++; seen.add(k); if (Math.abs(Math.hypot(N[i], N[i + 1], N[i + 2]) - 1) > 1e-3) long++; }
  for (let t = 0; t < I.length; t += 3) { const [a, b, d] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3]; vol += P[a] * (P[b + 1] * P[d + 2] - P[b + 2] * P[d + 1]) + P[a + 1] * (P[b + 2] * P[d] - P[b] * P[d + 2]) + P[a + 2] * (P[b] * P[d + 1] - P[b + 1] * P[d]); }
  ok(twice === 0 && long < P.length / 300 && vol > 0 && I.length / 3 < 1100, 'the skin of a hidden fighter: every place once, normals of one unit, outward (' + [P.length / 3, I.length / 3, twice, long] + ')');
}
// a page with one hidden fighter, one hidden cruiser and one of each that anybody sees
{
  const E = (kind, type, cloak, side, id) => ({ id, kind, type, alive: true, rec: R[type], sdb: { side, alive: 1, cloak }, side, perf: { shields: 4 }, shields: 128, whoHit: null, x: 128 * P24, y: 120 * P24, z: 14 * P24, px: 128 * P24, py: 120 * P24, pz: 14 * P24, xr: 0, yr: 0, zr: 0, pxr: 0, pyr: 0, pzr: 0, born: false });
  const list = [E('fighter', 17, 1, 0, 1), E('fighter', 17, 0, 0, 2), E('big', 32, 1, 0, 3), E('big', 32, 0, 0, 4), E('fighter', 18, 1, 1, 5)], ships = { items: list }, got = { big: [], small: [] };
  const app = { refX: 128, refY: 128, game: { ships, lasers: { items: [] }, combat: { events: [] } },
    bigships: { update(s) { got.big = s.items; }, pose(e, a, x, y, out) { out.pos.set(1, 2, 3); out.q.identity(); return out; } }, fighterView: { update(s) { got.small = s.items; }, pose(e, a, x, y, pos, q) { pos.set(4, 5, 6); q.identity(); return pos; } } };
  SF.callParts('boot', app); SF.callParts('map', app, app.game, {}); const C = app.cloak, before = JSON.stringify(list.map((e) => Object.assign({}, e, { rec: 0 })));
  const draw = (t) => { app.bigships.update(ships, 0.5, 128, 128, t, { cx: 0, cy: 0, cz: 0, add() {} }); app.fighterView.update(ships, 0.5, 128, 128, t, 0.02, { cx: 0, cy: 0, cz: 0, add() {} }, {}, {}); }; draw(1); draw(1.02);
  ok(got.big.map((e) => e.id).join() === '2,4' && got.small.map((e) => e.id).join() === '2,4', 'the views get the list without the hidden ships ' + got.big.map((e) => e.id));
  ok(C.count === 3 && [...C.sets.values()].every((s) => s.mesh.count === 1 && s.mesh.visible && s.mesh.renderOrder < 0), 'each hidden ship is drawn once, before all other effects'); ok(C.wakes.mesh.count === R['17'].thrusters.length + R['32'].thrusters.length + R['18'].thrusters.length, 'a wake for every engine ' + C.wakes.mesh.count);
  ok(early.length === 2 && early.every((o) => o.inst && o.fx), 'its two materials are translated before the first picture');
  const S = (e) => C.state.get(e); app.game.lasers.items.push({ owner: list[0] }, { owner: list[1] }, { owner: 77 }); app.game.combat.events.push({ type: 'laserHit', ship: list[2], x: 128 * P24, y: 121 * P24, z: 14 * P24 }); SF.callParts('tick', app); SF.callParts('tick', app);
  ok(S(list[0]).fire === 1 && !S(list[1]) && S(list[0]).seen === 0, 'who fires is seen better, once for each shot'); ok(S(list[2]).seen === 1 && S(list[2]).fresh && S(list[4]).seen === 0, 'who is hit shows himself from the place of the hit on');
  draw(1.04); const a = S(list[2]).seen, f = S(list[0]).fire; for (let i = 0; i < 60; i++) draw(1.06 + i * 0.05); ok(a > 0.9 && f > 0.8 && S(list[2]).seen < 0.05 && S(list[0]).fire < 0.05, 'and it fades: ' + [a, S(list[2]).seen].map((q) => q.toFixed(3)));
  ok(JSON.stringify(list.map((e) => Object.assign({}, e, { rec: 0 }))) === before && SF.isCloaked(list[0]) && !SF.isCloaked(list[1]), 'nothing of the simulation is written; what is locked stays its own rule'); list[0].alive = false; draw(5); ok(C.count === 2 && !S(list[0]), 'a dead one is gone'); ok(!Object.keys(SF.partErrors).length, 'no error in the part ' + JSON.stringify(SF.partErrors));
}
// a hidden cruiser and the view of all cruisers
{
  SF.PassView = class { set() {} ball() { return true; } }; SF.onPass = () => {}; SF.cruiserSkin = { warm() {}, material: () => new THREE.MeshBasicMaterial() }; SF.gfx.quality = { models: 1 }; SF.gfx.castShadow = (m) => m; SF.workshop = SF.workshop || { length: 0, run() {}, has: () => false, add() {}, finish() {} }; load('demo/js/sf_cruiser_view.js');
  const E = (id, x, side, cloak) => ({ id, kind: 'big', type: 32, alive: true, rec: R['32'], sdb: { side, alive: 1, cloak }, side, perf: { shields: 4 }, shields: 128, whoHit: null, x: x * P24, y: 120 * P24, z: 14 * P24, px: x * P24, py: 120 * P24, pz: 14 * P24, xv: 0, yv: 0, zv: 0, xr: 0, yr: 0, zr: 0, pxr: 0, pyr: 0, pzr: 0, born: false }), hid = E(1, 128, 0, 1), open = E(2, 118, 0, 0), ships = { items: [hid, open] };
  const at = (e, o) => { o.pos.set(SF.sx(e.x / P24), SF.sy(e.z / P24), SF.sz(e.y / P24)); o.q.identity(); return o; }, m = new THREE.Matrix4(), o = { pos: new THREE.Vector3(), q: new THREE.Quaternion() };
  const big = { scene: new THREE.Scene(), cam: new THREE.Vector3(SF.sx(128), SF.sy(16), SF.sz(130)), _e: new THREE.Euler(), last: [], wrecks: 0, _burn() {}, _sideOf: () => 0, pose: (e, a, x, y, q) => at(e, q), update(S, a, x, y, t, fx) { this.cruisers.begin(t, fx, 0.04); this.last = []; for (const e of S.items) if (e.alive && e.kind === 'big') { at(e, o); this.cruisers.draw(e, m.compose(o.pos, o.q, new THREE.Vector3(1, 1, 1)), e.side, 0, 0.3, t, 0.04, fx, S, x, y); } this.cruisers.end(); } }; const V = big.cruisers = new SF.CruiserView(big);
  const app = { refX: 128, refY: 128, game: { ships, lasers: { items: [] }, combat: { events: [] } }, bigships: big, fighterView: { update() {}, pose() {}, last: [] }, ship: { x: 128, y: 128, z: 20 } }; SF.app = app; SF.callParts('boot', app); const C = app.cloak, fx = { cx: big.cam.x, cy: big.cam.y, cz: big.cam.z, add() {}, spawnBeam() {}, glow() {}, burnPiece() {}, sparks() {}, spawnExplosion() {} }, frame = (t) => { app.bigships.update(ships, 1, 128, 128, t, fx); app.fighterView.update(ships, 1, 128, 128, t, 0.04, fx); };
  for (let i = 0; i < 60; i++) frame(1 + i * 0.04);
  const s = [...C.sets.values()][0], box = (g) => { g.computeBoundingBox(); const b = g.boundingBox; return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]; }, new_ = SF.buildCruiser(R['32'], { side: 0, lod: 2 }), a = box(s.mesh.geometry), b = box(new_.whole.toGeometry(0.5).opaque), drawn = (k) => { const q = V.sets.get(s.design + '0'); return Object.keys(q.n).filter((n) => n[0] === k).reduce((x, n) => x + q.n[n], 0); };
  ok(s.design === SF.cruiserDesign(R['32']) && a.every((v, i) => Math.abs(v - b[i]) < 0.05), 'the skin has the new hull of ' + s.design + ', not the old boxes ' + a.map((v) => v.toFixed(1)));
  ok(C.wakes.mesh.count === new_.engines.length && s.jets.every((j, i) => Math.abs(j[2] - new_.engines[i][2] * 0.5) < 1e-6), 'a wake behind each of her nozzles'); ok(drawn('l') === 1 && drawn('s') === 1, 'her own view draws the other one only, hull and shadow ' + [drawn('l'), drawn('s')]);
  const n = new_.turrets.length, G = C.guns[0], H = Object.values(V.guns).reduce((x, q) => x + q.n.head, 0); ok(n === 6 && G.head.mesh.count === n && G.barrels.mesh.count === n && H === n, 'six guns under the skin, six on the other ship ' + [G.head.mesh.count, G.barrels.mesh.count, H]);
  // the barrels point at the pilot where they can: the best of them nearly straight
  const me = new THREE.Vector3(SF.sx(128), SF.sy(20), SF.sz(128)); let best = -1; for (let i = 0; i < n; i++) { const M = new THREE.Matrix4(); G.barrels.mesh.getMatrixAt(i, M); const p = new THREE.Vector3().setFromMatrixPosition(M), d = new THREE.Vector3(0, 0, -1).transformDirection(M); best = Math.max(best, d.dot(me.clone().sub(p).normalize())); } ok(best > 0.99, 'her hidden guns follow the pilot ' + best.toFixed(3));
  ok(big.last.some((q) => q.rec === R['32'] && q.side === 0), 'and it is known whose wreck she will be'); hid.alive = false; frame(4); ok(V.loose.length > 2 && C.count === 0 && !V.state.has(hid), 'she dies: the parts that the simulation does not throw are seen as well, ' + V.loose.length); ok(!Object.keys(SF.partErrors).length, 'no error in the part ' + JSON.stringify(SF.partErrors));
}
// what it reads from the picture's last step
{ const post = fs.readFileSync(path.join(ROOT, 'demo/js/sf_post.js'), 'utf8'), air = fs.readFileSync(path.join(ROOT, 'demo/js/sf_air.js'), 'utf8'); ok(/gfx\.fxScene3\.value = pic/.test(post) && ['uHz:', 'uHzk:', 'uAirOn:'].every((n) => post.includes(n)) && /SF\.GLSL_AIR = /.test(air) && /over = |this\.over/.test(air), 'the picture, the haze and the clouds are where the cloak looks for them'); }
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
