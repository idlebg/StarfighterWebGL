// node tests/extras_test.js — the extras of block G: the kill camera (sf_killcam.js), the photo mode, the pilot's career.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let P = 0, F = 0; const ok = (c, t) => { if (c) P++; else { F++; console.log('FAIL ' + t); } };

function page() {
  let clock = 1000; const on = {};
  const root = { console, Math, Object, Set, Map, performance: { now: () => clock }, requestAnimationFrame: () => 0, setTimeout: () => 0, localStorage: { m: {}, getItem(k) { return k in this.m ? this.m[k] : null; }, setItem(k, v) { this.m[k] = String(v); } }, addEventListener: (k, f) => { (on[k] = on[k] || []).push(f); } };
  root.window = root; root.globalThis = root; const ctx = vm.createContext(root);
  vm.runInContext(read('demo/vendor/three.min.js'), ctx);
  for (const f of ['sf_core', 'sf_killcam', 'sf_pilot', 'sf_photo']) vm.runInContext(read('demo/js/' + f + '.js'), ctx, { filename: f });
  return { root, SF: root.SF, THREE: root.THREE, fire: (k, e) => (on[k] || []).forEach((f) => f(e || {})), pass: (ms) => { clock += ms; } };
}
// ---- the kill camera
{
  const G = page(), { SF, THREE } = G, P24 = 16777216, K = SF.killcam;
  const make = () => {
    const cam = new THREE.PerspectiveCamera(70, 1.6, 0.1, 4000); cam.position.set(SF.sx(100), SF.sy(20), SF.sz(100)); const said = [];
    const foe = { alive: true, kind: 'big', x: 100 * P24, y: 80 * P24, z: 20 * P24, sdb: { side: 0 } }, proxy = {};
    const app = { ship: { x: 100, y: 100, z: 20, x_vel: 0, y_vel: -P24 / 8, z_vel: 0, shields: 32 }, proxy, session: { kind: 'mission', id: 'M/3' }, mode: 'flight', persp: cam, loop: { rate: 1 }, pad: { hits: new Set() }, chase: { dist: 6 },
      audio: { play: (id) => said.push(id) }, ui: {}, world: { findHeight: () => 17 }, game: { ships: { items: [proxy, foe] }, destr: { events: [] }, combat: { status: { status: 'continue' } }, mm: { dock: { status: 0 }, events: [] } } };
    return { app, cam, foe, said };
  };
  const fresh = () => { const m = make(); K.stop(m.app); K.last = -1e9; K.hurt = 0; K.shields = 32; SF.uiOptions.killCam = true; return m; };
  const kill = (m, e) => { m.app.game.mm.events = [{ type: 'bigShipDestroyed', ship: e || m.foe, x: m.foe.x, y: m.foe.y, z: m.foe.z }]; K.tick(m.app); m.app.game.mm.events = []; };
  K.boot(make().app);
  let m = fresh(); kill(m); ok(K.on && m.said.join() === 'kill.in', 'an enemy cruiser dies in view: a look');
  let t = 0, low = 1; while (t < 5 && (K.k > 0 || K.on)) { const c = m.cam.clone(); K.view(m.app, c, 0.016, 1 / 60); low = Math.min(low, m.app.loop.rate); t += 1 / 60; }
  ok(low > 0.15 && low < 0.25 && t > 1.2 && t <= 2.05 && m.app.loop.rate === 1 && m.said.join() === 'kill.in,kill.out', 'time runs at a fifth, two seconds at most, and is back to normal: ' + low.toFixed(2) + ', ' + t.toFixed(2) + ' s, ' + m.app.loop.rate);
  kill(m); ok(!K.on, 'not another one right after it'); G.pass(13000); kill(m); ok(K.on, 'but a while later');
  G.fire('keydown', { repeat: true }); ok(K.on, 'a held key does not end it'); G.fire('keydown', { repeat: false }); ok(!K.on && K.k <= 1, 'a new key does');
  const no = (name, f) => { const n = fresh(); f(n); kill(n, n.who); ok(!K.on, 'no look: ' + name); };
  no('a friend dies', (n) => { n.who = Object.assign({}, n.foe, { sdb: { side: 1 } }); });
  no('switched off', () => { SF.uiOptions.killCam = false; });
  no('a missile is after the pilot', (n) => n.app.game.ships.items.push({ alive: true, kind: 'weapon', target: n.app.proxy, x: 100 * P24, y: 110 * P24, z: 20 * P24 }));
  no('a fighter attacks', (n) => n.app.game.ships.items.push({ alive: true, kind: 'fighter', sdb: { side: 0, mode: 0, command: n.app.proxy }, x: 100 * P24, y: 112 * P24, z: 20 * P24 }));
  no('the ground is ahead', (n) => { n.app.ship.z_vel = -P24 / 4; n.app.ship.z = 5; n.app.world.findHeight = () => 0; n.foe.z = 5 * P24; });
  no('behind the pilot', (n) => { n.foe.y = 125 * P24; }); no('far away', (n) => { n.foe.y = 20 * P24; }); no('docked', (n) => { n.app.game.mm.dock.status = 3; }); no('just hit', () => { K.hurt = 20; });
  no('a scripted scene', (n) => { n.app._pin = () => 0; }); no('watching', (n) => { n.app.watching = true; });
  m = fresh(); kill(m); m.app.ship.shields -= 5; K.tick(m.app); ok(!K.on && m.app.loop.rate === 1, 'a hit ends it at once');
  m = fresh(); m.app.game.combat.status.status = 'missioncompletedwait'; m.app.game.destr.events = [{ type: 'explode', x: 100 * P24, y: 85 * P24, z: 2 * P24 }]; K.st = 'continue'; K.tick(m.app); ok(K.on && K.why === 'last', 'the last target of a mission is worth a look, whatever it is');
  // a fighter: he falls in one tick, the mission knows it in the next (E/1 never had its look)
  m = fresh(); K.st = 'continue'; m.app.game.combat.status.status = 'continue'; m.app.game.ticks = 500; m.app.game.fighters = { events: [{ type: 'death', ship: { kind: 'fighter', sdb: { side: 0 }, x: 100 * P24, y: 85 * P24, z: 20 * P24 } }] }; K.tick(m.app); const early = K.on; m.app.game.ticks++; m.app.game.fighters.events = []; m.app.game.combat.status.status = 'missioncompletedwait'; K.tick(m.app); ok(!early && K.on && K.why === 'last', 'the last fighter of a mission too, one tick later');
  m = fresh(); K.st = 'continue'; m.app.game.ticks = 500; K.fell = { x: 100 * P24, y: 85 * P24, z: 20 * P24, r: 2, at: 470 }; m.app.game.combat.status.status = 'missioncompletedwait'; K.tick(m.app); ok(!K.on, 'but nothing that fell a second before');
  // the clock: a step stays a step
  let n = 0; const L = new SF.Loop(() => n++, () => 0); L.running = true; L.last = 0; for (let i = 1; i <= 100; i++) L._frame(i * 10); const full = n; n = 0; L.rate = 0.2; for (let i = 101; i <= 200; i++) L._frame(i * 10);
  ok(full === 25 && n === 5, 'the slow clock makes fewer steps, not other ones: ' + full + ' and ' + n);
  ok(!/SF\.rng|\.rng\(/.test(read('demo/js/sf_killcam.js').replace(/\/\/.*$/gm, '')), 'it never touches the game\'s dice');
}
// ---- the pilot's career
{
  const { SF, root } = page(), C = SF.Pilot, L = SF.pilot; SF.MISSIONS_READY = ['T/1', 'T/2', 'E/1', 'M/1', 'H/1'];
  const app = { front: { progress: { done: { 'T/1': { score: 900, ticks: 1000 }, 'E/1': { score: 50, ticks: 10, cheat: true } } } }, audio: { play: () => 0 }, proxy: {}, ship: { shields: 32, events: [] }, world: { graphics: 'EARTH' }, bonus: { events: [] },
    hits: { hit: 0, kill: 0, ships: new Set() }, game: { ships: { items: [] }, combat: { events: [] }, mm: { events: [] } } };
  L.boot(app); ok(L.d.done['T/1'].clean === 1 && L.d.done['E/1'].clean === 0 && L.d.medals.first && L.rank().i === 1, 'missions won before there was a career count: ' + JSON.stringify(L.rank()));
  const fly = (id, o) => { app.session = { kind: 'mission', id }; L.start(app); const pals = (o.pals || []); app.game.ships.items = pals; for (let i = 0; i < 30; i++) { app.hits.ships = new Set(o.kills && i < o.kills.length ? [o.kills[i]] : []); app.hits.hit = app.hits.kill = app.hits.ships.size; if (o.at) o.at(i); L.tick(app); }
    const res = Object.assign({ id, won: true, ticks: 2000, score: 100, hits: 3, lives: 3, cheat: false }, o.res); L.end(app, res); return res.pilot; };
  const foe = (k) => ({ kind: k, sdb: { side: 0 } }), pal = () => ({ kind: 'fighter', alive: true, sdb: { side: 1, command: app.proxy } });
  let r = fly('M/1', { kills: [foe('fighter'), foe('fighter'), foe('fighter'), foe('fighter'), foe('fighter'), foe('big')] }); const got = (x) => x.medals.map((m) => m.id).sort().join();
  ok(got(r) === ['M', 'ace', 'bare', 'giant', 'quick', 'try'].sort().join(), 'medals for what was really done: ' + got(r)); ok(L.medalsIn('M/1').length === 6 && L.medalsIn('M/1').includes('ACE') && !L.medalsIn('E/9').length && !L.medalsIn('').length, 'and the mission list knows where they were won: ' + L.medalsIn('M/1').join()); { const H0 = SF.hangar; SF.hangar = { lent: () => true }; ok(L.bare(app) === false, 'a lent ship is not the one from the factory'); SF.hangar = H0; ok(L.bare(app) === true, 'the bare ship is'); } ok(L.d.kills.fighter === 5 && L.d.kills.cruiser === 1 && r.rank === 'SENIOR PILOT', 'kills by kind, and a new rank: ' + r.rank);
  const lost = [pal(), pal()]; r = fly('H/1', { pals: lost, at: (i) => { if (i === 20) lost[1].alive = false; }, res: { won: true } }); ok(got(r).indexOf('wing') < 0, 'a wingman lost: no medal for bringing all home'); r = fly('H/1', { pals: [pal(), pal()] }); ok(got(r) === 'wing', 'all home: the medal: ' + got(r));
  r = fly('T/2', { res: { cheat: true, hits: 0 } }); ok(!r.medals.length && L.d.done['T/2'].clean === 0, 'a marked ship gets no medal'); r = fly('T/2', { res: {} }); ok(L.d.done['T/2'].clean === 1 && got(r) === 'T,all', 'a clean win replaces it and completes the level (and here every mission there is): ' + got(r));
  r = fly('T/2', { res: { won: false } }); ok(!r.medals.length && L.d.tries['T/2'] === 3, 'a lost mission counts as a try');
  const back = C.clean(JSON.parse(JSON.stringify(L.d))); const flat = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, q) => { o[q] = v[q]; return o; }, {}) : v)); ok(flat(back) === flat(L.d), 'comes back from the browser as it was');
  const bad = C.clean({ name: '<img src=x>\u0007 long long long name', ticks: 'x', kills: { fighter: -3 }, done: { 'Q/1': {}, 'T/1': 7, 'T/2': { score: 1e99, clean: 'yes' } }, medals: { nope: {}, ace: { t: 5, id: '<b>' } }, rank: 99 });
  ok(!/[<>]/.test(bad.name) && bad.name.length <= 16 && bad.ticks === 0 && bad.kills.fighter === 0 && !bad.done['Q/1'] && !bad.done['T/1'] && bad.done['T/2'].score <= 1e9 && !bad.medals.nope && bad.medals.ace.id === '' && bad.rank < C.RANKS.length, 'rubbish in a save code becomes a safe career: ' + JSON.stringify(bad).slice(0, 200));
  for (const x of [null, 7, 'a', [], { done: null }]) ok(C.clean(x).name === 'PILOT', 'nothing in, a fresh pilot out');
  L.d.name = 'A&B'; const h = L.html(); ok(/value="A&amp;B"/.test(h) && C.MEDALS.every((m) => h.indexOf(m[1].replace(/&/g, '&amp;')) > 0) && !/undefined|NaN/.test(h), 'the page shows every medal and nothing undefined');
  ok(C.MEDALS.every((m) => /[.]$/.test(m[2]) && m[2].length < 90) && new Set(C.MEDALS.map((m) => m[0])).size === C.MEDALS.length, 'every medal says in one sentence what to do'); void root;
}
// ---- the photo mode
{
  const { SF, THREE, root } = page(), H = SF.Photo, Fm = H.Film, cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 4000); cam.position.set(10, 20, 30); cam.rotation.set(0.2, 0.7, 0.1, 'YXZ'); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const A = 0.5, D = 40, W = 1600, Hh = 900, world = (x, y, z) => new THREE.Vector3(x, y, -z).applyMatrix4(cam.matrixWorld), px = (v) => { const q = v.clone().project(cam); return [q.x * W / 2, q.y * Hh / 2]; };
  const film = Object.assign(Object.create(Fm.prototype), { n: 0, A, D, p0: new THREE.Vector3(), m0: new THREE.Matrix4(), v: new THREE.Vector3() }), post = { w: W, h: Hh }, sharp = world(6, -3, D), near = world(2, 1, 12), far = world(20, 10, 400);
  const at0 = [sharp, near, far].map(px); film.aim(cam, post); ok(px(sharp).join() === at0[0].join(), 'the first exposure is the picture as it was'); film.done(cam);
  let off = 0, nearMost = 0, farMost = 0, sum = [0, 0]; const N = 400, home = cam.matrixWorld.clone(), P0 = cam.projectionMatrix.clone();
  for (film.n = 1; film.n <= N; film.n++) { film.aim(cam, post); const s = px(sharp), a = px(near), b = px(far); off = Math.max(off, Math.abs(s[0] - at0[0][0]), Math.abs(s[1] - at0[0][1])); nearMost = Math.max(nearMost, Math.hypot(a[0] - at0[1][0], a[1] - at0[1][1])); farMost = Math.max(farMost, Math.hypot(b[0] - at0[2][0], b[1] - at0[2][1])); sum[0] += s[0] - at0[0][0]; sum[1] += s[1] - at0[0][1]; film.done(cam); }
  ok(off <= 0.52 && Math.hypot(sum[0], sum[1]) / N < 0.05, 'what is sharp stays within its pixel in every exposure: ' + off.toFixed(3)); const e5 = cam.projectionMatrix.elements[5], blur = (z) => A * Math.abs(1 / z - 1 / D) * e5 * Hh / 2;
  ok(Math.abs(nearMost - blur(12)) < 1.2 && Math.abs(farMost - blur(400)) < 1.2, 'what is nearer or farther blurs as a real lens blurs it: ' + nearMost.toFixed(1) + ' of ' + blur(12).toFixed(1) + ' px, ' + farMost.toFixed(1) + ' of ' + blur(400).toFixed(1) + ' px');
  ok(cam.matrixWorld.equals(home) && cam.projectionMatrix.equals(P0), 'the camera is left as it was found');
  const near1 = (a, b) => Math.abs(a - b) < 1e-9; let s = H.slice('tv', 1.6); ok(s.w === 1 && near1(s.h, 0.9), 'the format 16 : 9 in a 16 : 10 window'); s = H.slice('square', 2); ok(s.h === 1 && s.w === 0.5, 'and a square one'); s = H.slice('window', 2.3); ok(s.w === 1 && s.h === 1, 'or the whole window');
  // in and out, without a page
  const cls = new Set(), U = () => ({ value: { set() {}, fromArray() {} } }), post1 = { motion: undefined, grade: 'classic', exposure: 1.2, setGrade(id) { this.grade = id; }, mComp: { uniforms: { uGrade: U(), uGradeLo: U(), uGradeHi: U(), uGradeEx: U() } } }; let paused = 0;
  root.document = { pointerLockElement: null, body: { classList: { add: (...x) => x.forEach((q) => cls.add(q)), remove: (...x) => x.forEach((q) => cls.delete(q)) } } }; SF.gfx = { post: post1, look: {}, usePost: true, quality: { id: 'high' } };
  const fly = () => { const c = new THREE.PerspectiveCamera(70, 1.6, 0.1, 4000); c.position.set(SF.sx(100), SF.sy(20), SF.sz(100)); return { terrain: {}, mode: 'flight', persp: c, world: { name: 'M', meshHeight: () => 8, graphics: 'EARTH' }, game: { ships: { items: [] } }, proxy: {}, pose: { x: 100, y: 100, z: 20, q: new THREE.Quaternion() }, renderer: {}, input: { release() {} }, pad: {}, shipMesh: { visible: true }, api: { pause: () => paused++ }, _alpha: 0.37 }; };
  const R = SF.photo; let app = fly(); ok(R.may(app), 'one may take a picture in a flight'); for (const k of ['loading', 'attract', 'ended', 'top', 'scripted']) { app[k] = true; ok(!R.may(app), 'not while ' + k); app[k] = false; } app.mode = 'free'; ok(!R.may(app), 'not with the debug camera'); app.mode = 'flight'; app.ui = { mapOpen: true }; ok(!R.may(app), 'not on the map'); app.ui = null;
  ok(R.enter(app) && app.photo === R && R.alpha === 0.37 && cls.has('sf-photo') && post1.film === R.film && post1.motion === false, 'time stands still at that very moment, the display is gone'); const c0 = app.persp.position.clone(); let at = R.view(app, app.persp, 0, 0.016); ok(app.persp.position.distanceTo(c0) < 1e-6 && Math.abs(at.x - 100) < 1e-9 && at.y === 100, 'the camera starts where it was');
  R.held.add('KeyW'); for (let i = 0; i < 60; i++) at = R.view(app, app.persp, 0, 0.016); R.held.clear(); ok(at.y < 99.7 && at.y > 95, 'W flies forward (north, the smaller y): ' + at.y.toFixed(2)); R.held.add('KeyQ'); for (let i = 0; i < 900; i++) R.view(app, app.persp, 0, 0.016); R.held.clear(); ok(R.z > 1 && R.z < 1.1, 'never below the ground: ' + R.z.toFixed(2));
  R.set.ev = 1; R.frame(app, app.persp); R.frame(app, app.persp); ok(Math.abs(post1.exposure - 2.4) < 1e-9, 'one step brighter is twice the light, once: ' + post1.exposure); R.set.ship = false; R.frame(app, app.persp); ok(app.shipMesh.visible === false, 'the own ship can stay out of the picture');
  R.view1(0); const to = new THREE.Vector3(SF.sx(100), SF.sy(20), SF.sz(100)); R.view(app, app.persp, 0, 0.016); app.persp.updateMatrixWorld(); const mid = to.project(app.persp); ok(Math.abs(mid.x) < 1e-6 && Math.abs(mid.y) < 1e-6 && mid.z < 1, 'a ready-made view has the ship in the middle: ' + mid.x.toFixed(3) + ', ' + mid.y.toFixed(3));
  R.leave(); ok(!R.on && app.photo === null && !cls.size && post1.film === null && post1.exposure === 1.2 && post1.motion === undefined && app.persp.fov === 70 && paused === 0, 'back in the flight everything is as before'); app = fly(); app.paused = true; R.enter(app, 'pause'); ok(R.on && !app.paused, 'from the pause menu too'); R.leave(); ok(paused === 1, 'and back to it');
  ok(H.PLACES.length === 8 && Object.keys(H.OWN).every((k) => H.LOOKS[k]), 'every look has a name'); const src = read('demo/js/sf_photo.js').replace(/\/\/.*$/gm, ''); ok(!/rng/.test(src), 'it never touches the game\'s dice');
}
// ---- the menu's side: a battle joined after watching counts, and the debrief gets what is new
{
  const { SF } = page(), L = new SF.Pilot(); L.save = () => {}; L.d = SF.Pilot.blank(); L.d.since = 1;
  const foe = { kind: 'fighter', sdb: { side: 2 } }, app = { watching: true, ended: false, session: { kind: 'battle' }, proxy: {}, ship: { events: [], god: false }, hits: { hit: 2, kill: 1, ships: [foe] }, game: { combat: { events: [] }, ships: { items: [] } } };
  L.tick(app); ok(L.d.flights === 0 && L.d.kills.fighter === 0, 'who only watches gets nothing'); app.watching = false; L.tick(app); ok(L.d.flights === 1 && L.d.kills.fighter === 1 && L.d.hits === 2, 'who joins is counted from that moment');
  const r = {}; L.battle(app, true, 'last', r); ok(L.d.won === 1 && r.pilot && r.pilot.medals.length === 1 && r.pilot.medals[0].id === 'battle' && L.F === null, 'the end of a battle brings the medal to its page');
  const src = read('demo/js/sf_menu_pilot.js'), base = read('demo/js/sf_frontend.js'); const names = [...src.matchAll(/^ {4}(\w+)\([^)]*\) \{/gm)].map((m) => m[1]), twice = names.filter((n) => new RegExp('^ {4}' + n + '\\(', 'm').test(base)); ok(names.length >= 9 && !twice.length, 'every method is new on the menu (C66): ' + twice.join());
}
console.log(P + ' passed, ' + F + ' failed');
process.exit(F ? 1 : 0);
