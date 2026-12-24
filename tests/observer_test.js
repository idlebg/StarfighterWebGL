// node tests/observer_test.js — the calm camera of a watched battle (sf_calm_cam.js), the observer's free camera (sf_observer.js) and the
// names of what stands on the ground (sf_battle_marks.js), flown without a page over the simulation of a battle.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..');
const M = require('../tools/battle_camera_metrics.js'), P24 = 16777216;
let passes = 0, fails = 0; const ok = (c, what) => { if (c) passes++; else { fails++; console.log('FAIL', what); } };
const warn = console.warn; console.warn = () => {};
const OWN = { map: 'WARRIOR1_BLNKBLNK', friend: { fighters: 12, type: 'mixed', big: 3 }, enemy: { fighters: 12, type: 'mixed', big: 3 }, rule: 'endless', seed: 7 };

// ---- the calm camera: five minutes of the original's battle and of the biggest one
for (const [name, cfg] of [['D/2', null], ['12 + 3 a side', OWN]]) {
  let hop = 0, dark = 0, level = 0;
  const o = M.fly(true, 300, cfg, (cam, t, jump, q) => {
    if (jump) { hop++; if (cam.dark > 0.9) dark++; }
    const e = q.view.matrixWorld.elements; q.view.updateMatrixWorld(); level = Math.max(level, Math.abs(e[1]));            // the camera's right hand: no height in it
  });
  const at = o.cam.log.map((s) => s.at), len = at.map((t, i) => (i + 1 < at.length ? at[i + 1] : 300) - t).slice(0, -1);
  ok(len.length > 12, name + ': the camera goes on, ' + len.length + ' shots');
  ok(Math.min(...len) >= 6, name + ': no shot under 6 s (' + Math.min(...len).toFixed(1) + ')');
  ok(len.reduce((a, b) => a + b, 0) / len.length > 8 && Math.max(...len) < 22, name + ': 8 s and more in the middle, none without an end (' + Math.max(...len).toFixed(1) + ')');
  ok(o.under === 0, name + ': never under the ground');
  ok(hop === dark, name + ': every jump happens in the dark of a fade (' + hop + ' jumps, ' + dark + ' dark)');
  ok(level < 0.01, name + ': the horizon stays level (' + level.toFixed(4) + ')');
  ok(o.cam.log.slice(1).every((s) => s.how === 'fly' || s.how === 'fade'), name + ': from shot to shot by a flight or a fade');
}

// ---- it only looks: the same battle with it, without it, and with somebody at the camera
{
  const run = (calm, hand) => {
    const { ctx, SF, world, game } = M.boot(), B = game.battle, view = new ctx.THREE.PerspectiveCamera(60, 1.6, 0.5, 6000); SF.app = { ships: game.ships, opts: { battleCam: 'calm' }, game, world };
    const cam = calm ? new SF.CalmCam(world) : null;
    for (let k = 0; k < 1500; k++) { game.tick(); B.events.length = 0; if (cam) { if (hand && k % 200 === 60) cam.pick(1); if (hand && k % 200 === 120) cam.turn(); if (hand && k % 600 === 500) cam.auto(); cam.update(view, B.director, 1, 0.04); } }
    return [SF.rng.s1, SF.rng.s2, B.director.x, B.director.y, B.director.type, B.director.auto].concat(game.ships.items.map((e) => [e.x, e.y, e.z, e.shields].join())).join('|');
  };
  const a = run(false); ok(a === run(true), 'the battle is the same with the calm camera on it'); ok(a === run(true, true), 'and with a person who picks ships and views');
}

// ---- by hand: at once, and the other camera whenever the option says so
{
  const { ctx, SF, world, game } = M.boot(), B = game.battle, view = new ctx.THREE.PerspectiveCamera(60, 1.6, 0.5, 6000), cam = new SF.CalmCam(world), app = SF.app = { ships: game.ships, opts: { battleCam: 'calm' }, game, world };
  const go = (n, f) => { for (let k = 0; k < n; k++) { game.tick(); B.events.length = 0; for (let i = 1; i <= 2; i++) cam.update(view, B.director, i / 2, 0.02); if (f) f(); } };
  go(75); const was = cam.now.e; cam.pick(1); const h = cam.hand.e; ok(h !== was && h.sdb.index === (was.sdb.index + 1) % B.g.mm.entries.length, 'the next ship in the order of the fleets');
  go(13); ok(cam.now.e === h, 'a pick counts within half a second');
  for (const [k, big] of [['side', 'capital'], ['pass', 'station'], ['cockpit', 'cockpit'], ['follow', 'follow']]) { cam.turn(); go(16); const want = cam.now.big ? big : k; ok(cam.hand && cam.hand.kind === k && cam.now.kind === want, 'the next view: ' + k); }
  cam.hand.kind = 'follow'; go(1500); ok(!!cam.hand && cam.now && cam.now.kind === 'follow', 'it stays with a person\'s choice when ships are lost'); cam.auto(); go(50); ok(!cam.hand && cam.now.kind !== 'follow', 'back to the automatic camera');
  app.opts.battleCam = 'original'; go(50); ok(cam.shot && !cam.now && cam.dark === 0, 'AS IN 1995 in the middle of a battle'); app.opts.battleCam = 'calm'; go(50); ok(!!cam.now, 'and CALM again');
}

// ---- the observer
{
  const { ctx, SF, world, game } = M.boot(); ctx.innerWidth = 1280; ctx.innerHeight = 720; ctx.navigator = {};
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo/js/sf_observer.js'), 'utf8'), ctx, { filename: 'sf_observer.js' }); vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo/js/sf_battle_marks.js'), 'utf8'), ctx, { filename: 'sf_battle_marks.js' });
  const held = new Set(); SF.keyDown = (id) => held.has(id); const view = new ctx.THREE.PerspectiveCamera(60, 1.6, 0.5, 6000), app = SF.app = { ships: game.ships, opts: { battleCam: 'calm' }, game, world, persp: view, input: {}, mouse: { cx: 0, cy: 0 }, battle: { marks: { pick: () => null } } };
  app.battleCam = new SF.CalmCam(world); for (let k = 0; k < 50; k++) { game.tick(); game.battle.events.length = 0; app.battleCam.update(view, game.battle.director, 1, 0.04); }
  const o = new SF.Observer(app, {}), DT = 1 / 60, run = (n, f) => { for (let i = 0; i < n; i++) { const a = { x: o.x, y: o.y, z: o.z }; o.update(view, 1, DT); if (f) f(Math.hypot(SF.wrapDelta(o.x - a.x), SF.wrapDelta(o.y - a.y), o.z - a.z) / DT, o.z - o.ground(o.x, o.y)); } };
  const px = -view.position.x / SF.CELL; o.start(); run(1); ok(Math.abs(SF.wrapDelta(o.x - px)) < 0.01, 'it starts where the picture is');
  o.start({ near: true }); const seen = game.battle.g.mm.entries.filter((e) => { view.updateMatrixWorld(); o.update(view, 1, 0); view.updateMatrixWorld(); const v = new ctx.THREE.Vector3(SF.sx(SF.unwrapNear((e.x >>> 0) / P24, o.x)), SF.sy(e.z / P24), SF.sz(SF.unwrapNear((e.y >>> 0) / P24, o.y))); const d = v.distanceTo(view.position) / SF.CELL; v.project(view); return v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && d < 40; });
  ok(seen.length > 0, 'near the fight: a ship within 40 cells is in the picture');
  o.x = 100; o.y = 100; o.z = 60; o.yaw = o.ty = 0; o.pitch = o.tp = 0; run(1);
  for (const [k, ax, s] of [['obsForward', 'y', -1], ['obsBack', 'y', 1], ['obsLeft', 'x', 1], ['obsRight', 'x', -1], ['obsUp', 'z', 1], ['obsDown', 'z', -1]]) {      // yaw 0 looks along the map's -y; the map's x runs to the left there
    const a = { x: o.x, y: o.y, z: o.z }, v = []; held.add(k); run(60, (q) => v.push(q)); held.clear(); run(60, (q) => v.push(q)); let jerk = 0; for (let i = 1; i < v.length; i++) jerk = Math.max(jerk, Math.abs(v[i] - v[i - 1]));
    const d = { x: SF.wrapDelta(o.x - a.x), y: SF.wrapDelta(o.y - a.y), z: o.z - a.z }; ok(d[ax] * s > 7 && Math.abs(d[ax]) > 20 * Math.max(...['x', 'y', 'z'].filter((q) => q !== ax).map((q) => Math.abs(d[q]))), k + ' goes where it says'); ok(jerk < 1.4 && v[v.length - 1] < 0.05, k + ': soft start and stop (' + jerk.toFixed(2) + ')');
  }
  const s0 = o.speed; o.wheel(-100); ok(o.speed > s0, 'the wheel: faster'); for (let i = 0; i < 60; i++) o.wheel(100); ok(o.speed >= 1.5, 'and not to a standstill'); o.speed = 40;
  let low = 99; held.add('obsForward'); held.add('obsFast'); for (let i = 0; i < 24; i++) { o.ty = i * 0.7; o.tp = i % 3 === 0 ? -1.3 : i % 3 === 1 ? 0 : -0.2; run(60, (v, h) => { low = Math.min(low, h); }); } held.clear(); ok(low >= 0.499, 'never through the ground, at full speed over the whole map (' + low.toFixed(2) + ')');
  o.look(100, 0, false, 0); const y0 = o.ty; o.look(100, 0, false, 1); ok(o.ty < y0, 'without the lock a drag turns the view');
  const ship = game.battle.g.mm.entries.find((e) => e && e.alive && e.shields > 0); o.follow(ship); ok(!!o.shot, 'it follows a ship'); let far = 0; for (let k = 0; k < 100 && o.shot && !o.shot.dead; k++) { game.tick(); game.battle.events.length = 0; o.update(view, 0.5, 0.02); o.update(view, 1, 0.02); if (k > 75) far = Math.max(far, Math.hypot(SF.wrapDelta(o.x - (ship.x >>> 0) / P24), SF.wrapDelta(o.y - (ship.y >>> 0) / P24))); }
  ok(far < 16, 'and is with it after 3 s (' + far.toFixed(1) + ' cells)'); held.add('obsBack'); run(2); held.clear(); ok(!o.shot, 'a flight key leaves the ship'); o.stop(); ok(!o.on && app.battleCam.now.kind === 'still', 'the automatic camera goes on from there');

  // ---- the same with a gamepad: which button does what stands in the one table (sf_keys.js)
  { vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo/js/sf_keys.js'), 'utf8'), ctx, { filename: 'sf_keys.js' }); const K = SF.keymap, g = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ value: 0, pressed: false })) }, set = (i, v) => { g.buttons[i].value = v; g.buttons[i].pressed = v > 0.5; }, press = (id, v, j) => set(K.padButtons(id)[j || 0], v);
    ctx.navigator.getGamepads = () => [null, g]; SF.keyDown = (id) => held.has(id); o.start(); o.x = 100; o.y = 100; o.z = 60; o.yaw = o.ty = 0; o.pitch = o.tp = 0; o.speed = 9; run(1); const go = (f, n) => { const a = { x: o.x, y: o.y, z: o.z }; f(); run(n || 60); g.axes = [0, 0, 0, 0]; g.buttons.forEach((q, i) => set(i, 0)); run(40); return [SF.wrapDelta(o.x - a.x), SF.wrapDelta(o.y - a.y), o.z - a.z]; };
    const fw = go(() => { g.axes = [0, -1, 0, 0]; }), rt = go(() => { g.axes = [1, 0, 0, 0]; }), up = go(() => press('obsUp', 1)), dn = go(() => press('obsDown', 1)), fast = go(() => { g.axes = [0, -1, 0, 0]; press('obsFast', 1); });
    ok(fw[1] < -7 && Math.abs(fw[0]) < 0.4 && rt[0] < -7 && up[2] > 7 && dn[2] < -7, 'the pad: the left stick flies, the triggers lift and lower: ' + [fw[1], rt[0], up[2], dn[2]].map((v) => v.toFixed(1))); ok(fast[1] < fw[1] * 3, 'a click on the left stick: four times as fast');
    const v0 = o.speed; go(() => press('obsSpeed', 1, 0), 20); const v1 = o.speed; go(() => press('obsSpeed', 1, 1), 40); ok(v1 > v0 * 1.3 && o.speed < v1 / 1.5, 'the cross sets how fast: ' + [v0, v1, o.speed].map((v) => v.toFixed(1))); const y1 = o.ty; go(() => { g.axes = [0, 0, 1, 0]; }, 20); ok(o.ty < y1 - 0.3, 'the right stick looks round');
    const e = game.battle.g.mm.entries.find((q) => q && q.alive && q.shields > 0); app.battle.marks.pick = (x, y) => (x === 640 && y === 360 ? e : null); go(() => press('obsFollow', 1), 3); const z0 = o.shot && o.shot.zoomT; ok(!!o.shot && o.shot.e === e, 'R3: it follows the ship in the middle of the picture'); go(() => press('obsSpeed', 1, 0), 20); ok(o.shot && o.shot.zoomT < z0, 'and comes nearer with the cross'); go(() => press('obsFollow', 1), 3); ok(!o.shot, 'R3 again lets go of it'); go(() => press('obsFollow', 1), 3); go(() => { g.axes = [0, -0.6, 0, 0]; }, 5); ok(!o.shot, 'and so does flying on');
    press('obsFollow', 1); o.start(); run(5); ok(!o.shot, 'what is held when the camera starts does not count'); press('obsFollow', 0); K.get('obsUp').pad = [5]; const a5 = go(() => set(5, 1)), a7 = go(() => set(7, 1)); ok(a5[2] > o.speed * 0.8 && Math.abs(a7[2]) < 0.1, 'another button in the table is another button here'); K.get('obsUp').pad = [7]; o.stop(); ctx.navigator.getGamepads = undefined; app.battle.marks.pick = () => null; }

  // ---- names on the ground
  const list = []; for (let i = 0; i < 5; i++) list.push({ id: 13, name: 'T_OFFICE', x: 40 + i * 4, y: 40, z: 0, top: 9 }); list.push({ id: 1, name: 'GUN1', x: 44, y: 44, z: 0, top: 1 }, { id: 7, name: 'HANGER', x: 200, y: 200, z: 0, top: 3 }, { id: 5, name: 'SAM_BASE2', x: 100, y: 10, z: 0, top: 2 }, { id: 23, name: 'TREE', x: 41, y: 41, z: 0, top: 2 }, { id: 60, name: 'CLOUD', x: 42, y: 42, z: 0, top: 12 });
  const S = SF.battleSites(list), one = (k) => S.filter((s) => s.kind === k); ok(one('base').length === 1 && one('base')[0].name === 'BASE 2B' && one('base')[0].n === 6 && one('base')[0].guns === 1, 'buildings that stand together are a base, by its sector'); ok(one('gun').length === 1 && one('hangar').length === 1 && one('sam').length === 1 && S.length === 4, 'guns, missile sites and hangars by name, no trees and clouds');
}
console.warn = warn;
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
