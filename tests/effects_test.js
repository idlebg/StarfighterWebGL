// node tests/effects_test.js — the effects (sf_fx.js and what fills its pools) without a graphics card: the budgets hold in the worst minute, nothing
// stays for ever, a picture that stands still changes nothing, smoke never keeps the pilot blind, fewer flashes are fewer, everything is drawn beside
// the camera across the seam of the world, and in space nothing rises or falls.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..'), ctx = { console, performance, Promise };
ctx.globalThis = ctx; ctx.window = ctx; ctx.self = ctx; vm.createContext(ctx);
const load = (rel) => vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel });
load('demo/vendor/three.min.js'); for (const f of ['core', 'ag', 'meshbuilder', 'models_buildings']) load('demo/js/sf_' + f + '.js');
const SF = ctx.SF, THREE = ctx.THREE; let passes = 0, fails = 0; const ok = (c, what) => { if (c) passes++; else { fails++; console.log('FAIL', what); } };

// ---- what stands in for the page: a graphics card that takes everything, a flat world with a sea in the west, a camera
const Q = [0, 1, 2].map((fire) => ({ name: ['low', 'high', 'ultra'][fire], fire })), kinds = new Uint8Array(65536), lamps = [];
SF.gfx = {
  quality: Q[1], fxScene: new THREE.Scene(), renderer: { compile() {} }, fxDepth: { value: null }, fxInvProj: { value: new THREE.Matrix4() }, fxRes: { value: new THREE.Vector2(1 / 1280, 1 / 720) }, fxSoft: { value: 1 }, GLSL_SKY: '', look: { graphics: 'EARTH' },
  sharedUniforms: (u) => u, modelMaterial: () => new THREE.MeshBasicMaterial(), castShadow: (o) => o, U: { uSun1Dir: { value: new THREE.Vector3(0.4, 0.7, 0.2).normalize() } }, fields: { kinds }, lights: { put(...a) { lamps.push(a); } }, post: { waves: [] },
  water: { material: { uniforms: { uWake: { value: new Float32Array(112) }, uWakeN: { value: 0 } } } }
};
const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.16, 2000); SF.app = { world: { space: false }, persp: camera }; SF.uiOptions = {};
for (const f of ['fire', 'beams', 'marks', 'fx', 'blasts']) load('demo/js/sf_' + f + '.js');
SF.makeFire = (r, cell) => ({ noise: {}, a: {}, b: {}, cell, ms: 0, dispose() {} });
SF.WATER_Y = -0.42; const K = SF.CELLKIND = { SEA: 0, GRASS: 1, ROCK: 2, PAD: 3, COAST: 4, ALT: 5 }, C = SF.CELL;      // (sf_fields.js)
 for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) kinds[(y << 8) | x] = x > 200 ? K.SEA : x > 196 ? K.COAST : x < 40 ? K.PAD : K.GRASS;
const ground = (x) => { const c = ((-x / C) % 256 + 256) % 256; return c > 200 ? -6 : 0; };
const scene = new THREE.Scene(), fx = new SF.FX(scene), at = (x, y, z) => { camera.position.set(x, y, z); camera.updateMatrixWorld(); };
const frame = (dt) => { lamps.length = 0; fx.update(dt, ground); fx.prepare(camera.position.x, camera.position.y, camera.position.z); };
const left = () => ({ particles: fx.count, beams: fx.beams.list.filter((b) => b.active).length, trails: fx.beams.trails.size, marks: fx.marks.list.length, jobs: fx.jobs.length, lights: fx.lights.filter((l) => l.active).length, waves: fx.waves.length, fires: fx.fires.size, rubble: fx.debris.filter((d) => d.active).length });
const none = (o) => Object.keys(o).filter((k) => o[k]).map((k) => k + ' ' + o[k]).join(', '), spread = (k) => (Math.random() - 0.5) * 2 * k;

// a minute no pilot will see: blasts of every size on land, over water and in the air, shots, splashes, trails, fires, all at once
function storm(i) {
  const x = -700 + spread(500), z = 900 + spread(500), y = Math.max(0, ground(x)) + Math.random() * 90, s = [0.16, 0.34, 0.6, 1, 2, 3.2][i % 6];
  fx.spawnExplosion(x, i % 3 ? y : 1, z, s, true, i % 4 ? undefined : { dir: [spread(60), 5, spread(60)] }); if (i % 9 === 0) fx.spawnShockwave(x, 1, z, 1); fx.spawnImpactSparks(x, y, z, 1, 0.5, 0.2, 9, i % 2 === 0, 0.6); fx.spawnMuzzleFlash(x, y, z, 0, 0, 0, 1, 0.3, 0.1);
  fx.spawnWaterSplash(-1700, 0, z, s); fx.spawnSmoke(x, y, z, i % 2 ? 'damage' : 'explosion', 1); fx.spawnPickup(x, y, z, [0.2, 0.9, 1]); fx.setFire('house' + (i % 40), { x, y, z, size: 6, fire: 1, smoke: 1, ttl: 9 }); fx.burnPiece(x, y, z, [30, 5, 10], 3, 0.02); fx.crumb(x, y, z, 1, 9, 2, 0.4, 1);
  if (i % 40 === 0) fx.spawnMegaBomb(x, 1, z); if (i % 40 === 20) fx.spawnOwnEnd(x, y, z, [60, -9, 30]); fx.spawnFighterEnd(x, y, z, [40, 5, -60]); fx.splinters(x, y, z, 1.5, 20);
  for (let k = 0; k < 6; k++) { fx.spawnBeam(x, y, z, x + 40, y, z + k, 0.8, 1, 0.3, 0.1, 0.2, 1, k % 4); fx.trail('t' + ((i * 6 + k) % 300), x + i, y, z, { w0: 0.3, w1: 2, life: 2, c: [0.1, 0.1, 0.1], a: 0.8, hot: 1, cool: 0.3, step: 0.1 }); }
}
for (const q of Q) {
  SF.gfx.quality = q; fx.clear(); at(-700, 40, 900); frame(0.016); const top = {}; let lit = 0, bad = 0;
  for (let n = 0; n < 60 * 12; n++) {
    if (n % 3 === 0) storm(n / 3); frame(1 / 60); const L = left(); for (const k in L) top[k] = Math.max(top[k] || 0, L[k]); lit = Math.max(lit, lamps.length);
    if (n % 40 === 0) for (const a of [fx.aPos, fx.aCol, fx.aMisc, fx.aVel]) for (let i = 0; i < fx.drawn * 4; i++) if (!isFinite(a.array[i])) bad++;
  }
  const most = [900, 2600, 5200][q.fire], rub = [120, 300, 420][q.fire], marks = [40, 110, 160][q.fire], trails = [16, 48, 72][q.fire];
  ok(top.particles <= most && top.particles > most * 0.9, q.name + ': at most ' + most + ' particles, ' + top.particles + ' in the worst minute'); ok(fx.geo.instanceCount <= most + 1, q.name + ': no more are drawn');
  ok(top.rubble <= rub && top.marks <= marks && top.trails <= trails, q.name + ': rubble ' + top.rubble + ' of ' + rub + ', marks ' + top.marks + ' of ' + marks + ', trails ' + top.trails + ' of ' + trails);
  ok(lit <= 48 + [16, 40, 260][q.fire], q.name + ': ' + lit + ' lights offered at most'); ok(top.waves < 200 && top.jobs < 400, q.name + ': waves ' + top.waves + ', jobs ' + top.jobs); ok(bad === 0, q.name + ': every number that goes to the card is a number (' + bad + ')');
  for (let n = 0; n < 55 * 20; n++) frame(0.05); const L = left(); ok(!none(L), q.name + ': after 55 quiet seconds nothing is left (' + none(L) + ')'); ok(lamps.length === 0, q.name + ': and no lamp burns');
}

// a picture that stands still (pause, photo): nothing moves, nothing ages, nothing is added by a frame that lasts 0 seconds
{
  SF.gfx.quality = Q[1]; fx.clear(); at(-700, 40, 900); for (let i = 0; i < 6; i++) storm(i); for (let n = 0; n < 12; n++) frame(1 / 60); const a = JSON.stringify(left()), D = Array.from(fx.aPos.array.slice(0, fx.drawn * 4)).join(), lit = lamps.length;
  for (let n = 0; n < 30; n++) frame(0); ok(a === JSON.stringify(left()) && D === Array.from(fx.aPos.array.slice(0, fx.drawn * 4)).join(), 'thirty frames of 0 seconds change nothing'); ok(lamps.length === lit, 'and the lamps stay as they were (' + lit + ', ' + lamps.length + ')');
}

// dust in the pilot's face, thrown up again and again: he sees something after about half a second at the latest
{
  fx.clear(); at(-700, 20, 900); let worst = 0, now = 0; const f = new THREE.Vector3(0, 0, -1);
  for (let n = 0; n < 60 * 4; n++) { for (let i = 0; i < 3; i++) fx.add(-700 + spread(6), 20 + spread(4), 900 - 10 - Math.random() * 22, { v: [spread(2), 1, 0], s0: 8, s1: 20, life: 2, c: [0.3, 0.2, 0.1], a: 0.5, drag: 1 }); frame(1 / 60); now = fx._cover > 0.6 ? now + 1 / 60 : 0; worst = Math.max(worst, now); }
  ok(worst > 0.1 && worst < 0.6, 'smoke before the camera covers the middle of the view for ' + worst.toFixed(2) + ' s at most'); for (let n = 0; n < 240; n++) frame(1 / 60); ok(fx.veil === 0, 'and the guard lets go again');
}

// the option for fewer flashes
{
  const bright = (calm) => { SF.uiOptions.calmFx = calm; fx.clear(); at(-700, 40, 900); frame(0.016); fx.spawnExplosion(-740, 1, 860, 1, false); frame(1 / 240); let star = 0; const M = fx.aMisc.array, A = fx.aCol.array; for (let i = 0; i < fx.drawn; i++) if (M[i * 4] === 3) star = Math.max(star, A[i * 4]); return [lamps.reduce((s, l) => s + l[7], 0), star]; }, a = bright(false), b = bright(true); SF.uiOptions.calmFx = false;
  ok(b[0] < a[0] * 0.6 && b[1] < a[1] * 0.6 && b[0] > 0, 'calmFx: light ' + b[0].toFixed(2) + ' of ' + a[0].toFixed(2) + ', star ' + b[1].toFixed(2) + ' of ' + a[1].toFixed(2));
}

// the seam of the world: what burns on the other side of it is drawn beside the camera, not 2048 units away
{
  fx.clear(); at(-2, 30, 2046); frame(0.016); fx.spawnExplosion(-2047, 1, 3, 1, true); fx.spawnBeam(-2040, 5, 4, -2030, 5, 4, 0.5, 1, 0, 0, 1, 1, 0); fx.trail('seam', -2046, 4, 2, { w0: 1, w1: 2, life: 2, c: [0, 0, 0], a: 1, step: 0.1 }); for (let n = 0; n < 20; n++) frame(1 / 60); let far = 0;
  for (let i = 0; i < fx.drawn; i++) far = Math.max(far, Math.hypot(fx.aPos.array[i * 4] + 2, fx.aPos.array[i * 4 + 2] - 2046)); ok(fx.drawn > 20 && far < 200, 'across the seam everything is near (' + far.toFixed(0) + ' units)');
}

// rings belong to the air: where there is none (space, Darkworld) no blast of any kind throws one, whatever its size; with air they are faint
{
  const rings = (what) => { fx.clear(); at(-700, 40, 900); frame(0.016); what(); let n = 0, a = 0; for (let k = 0; k < 90; k++) { frame(1 / 60); for (let i = 0; i < fx.drawn; i++) if (fx.aMisc.array[i * 4] === 4) { n++; a = Math.max(a, fx.aCol.array[i * 4 + 3]); } } return [n, a]; }, all = () => { for (const s of [0.2, 0.6, 1, 2, 3.2]) fx.spawnExplosion(-740, 5, 860, s, true); fx.spawnShockwave(-740, 5, 860, 1.6); fx.spawnMegaBomb(-760, 1, 840); fx.spawnFighterEnd(-700, 30, 860, [30, 0, 0]); fx.spawnOwnEnd(-700, 30, 860, [30, 0, 0]); };
  SF.gfx.quality = Q[1]; for (const w of ['DEATH', 'SPACE']) { SF.gfx.look.graphics = w; SF.app.world.space = w === 'SPACE'; const [n] = rings(all); ok(n === 0, w + ': no ring where there is no air (' + n + ')'); } SF.app.world.space = false; SF.gfx.look.graphics = 'EARTH';
  const [n, a] = rings(all); ok(n > 0 && a < 0.2, 'with air a ring is faint: ' + a.toFixed(2)); ok(fx.mesh.material.side === THREE.DoubleSide, 'no card of a particle can turn its back to the camera and vanish (the spray did)');
}

// the mega bomb: a cap that climbs and stays within the picture, and on the ground a fire that goes out
{
  SF.gfx.quality = Q[1]; fx.clear(); at(-700, 40, 1000); frame(0.016); fx.spawnMegaBomb(-740, 0, 860); let hot = 0, high = 0; const S = 25; for (let n = 0; n < 60 * 4; n++) { frame(1 / 60); if (n === 6) for (let j = 0; j < fx.count; j++) if (fx.D[fx.idx[j] * S + 16] > 1) hot++; if (n === 120) for (let j = 0; j < fx.count; j++) { const q = fx.idx[j] * S; if (fx.D[q + 14] === 0 && fx.D[q + 16] > 1.1) high = Math.max(high, fx.D[q + 1]); } }
  ok(hot > 40, 'mega bomb: ' + hot + ' puffs burn after a tenth of a second'); ok(high > 45 && high < 95, 'its cap stands ' + high.toFixed(0) + ' units high after two seconds');
}

// space (CONTRACTS C81): no ground, no weight, no smoke that climbs, no splash, light and sparks instead
{
  SF.app.world.space = true; SF.gfx.look.graphics = 'SPACE'; for (const q of [Q[1], Q[2]]) {
    SF.gfx.quality = q; fx.clear(); at(-700, 40, 900); frame(0.016); fx.spawnExplosion(-740, 0, 860, 1, true); fx.spawnExplosion(-600, -60, 860, 3.2, true); fx.spawnWaterSplash(-1700, 0, 900, 2); fx.spawnShockwave(-740, 0, 860, 1); let up = 0, low = 0, n0 = 0, h0 = 0; const S = 24;
    for (let n = 0; n < 60 * 4; n++) { frame(1 / 60); let h = 0; for (let i = 0; i < fx.drawn; i++) h += fx.aPos.array[i * 4 + 1]; if (n === 5) { n0 = fx.drawn; h0 = h / fx.drawn; } if (n === 40) up = h / Math.max(1, fx.drawn) - h0; for (const d of fx.debris) if (d.active && d.y < -70) low++; }
    ok(n0 > 40 && Math.abs(up) < 14, 'space, ' + q.name + ': the cloud neither climbs nor falls (' + up.toFixed(1) + ' units in 0.6 s, ' + n0 + ' particles)'); ok(low > 0, 'space, ' + q.name + ': wreckage flies on below the height of the ground'); ok(fx.marks.list.length === 0, 'space, ' + q.name + ': no marks on a ground that is not there, no splash');
    for (let n = 0; n < 45 * 20; n++) frame(0.05); ok(!none(left()), 'space, ' + q.name + ': nothing is left (' + none(left()) + ')');
  }
  SF.app.world.space = false; SF.gfx.look.graphics = 'EARTH';
}
// vapour (sf_rush.js, wings()): in a hard turn threads hang behind the wings and are gone about a second later, the same at 60 and at 144 pictures a second; level flight leaves none, nor does space.
// How long they live is LIFE. A trail keeps 64 points (sf_beams.js, trail()): whoever wants longer threads sets the points further apart as well (step), or this test says that nothing changed
{
  const LIFE = [0.85, 1.10];                                 // the oldest point of the thread from a wing tip, in seconds
  for (const f of ['tables', 'fixed', 'models_ship', 'rush']) load('demo/js/sf_' + f + '.js'); SF.gfx.quality = Q[1]; const V = () => new THREE.Vector3(), sm = new THREE.Object3D(); sm.userData.scale = 0.5;
  const app = Object.assign(SF.app, { fx, shipMesh: sm, ship: { thrust_control: 512, speed: 0.36 * 4096 }, _v: { wl: V(), wr: V(), pwl: V(), pwr: V(), tmp: V(), hasPrev: false } }), rush = SF.Rush(app, () => ({ x: 0, y: 0, z: 0 }));
  const turn = (deg, fps) => {      // seconds straight on with 72 units a second, the ship on its side by so many degrees: names of the threads, age of the oldest point, how many hang there two seconds after
    fx.clear(); app._v.hasPrev = false; let z = 900; at(-700, 40, z); const r = Math.round(deg / 360 * SF.ROT) & SF.ROT_LIMIT, step = (on) => { z -= 72 / fps; sm.position.set(-700, 40, z); sm.updateMatrixWorld(true); if (on) rush.wings({ r }); frame(1 / fps); };
    for (let n = 0; n < fps * 3; n++) step(true); const T = fx.beams.trails, names = [...T.keys()].filter((k) => typeof k === 'string').sort(), tip = T.get('wingL'), old = tip && tip.pts.length ? tip.pts[0].t : 0; for (let n = 0; n < fps * 2; n++) step(false); return { names, old, left: T.size };
  };
  for (const fps of [60, 144]) {
    const h = turn(80, fps); ok(h.names.join() === 'wingL,wingR,wingaL,wingaR,wingbL,wingbR', 'a hard turn at ' + fps + ' pictures a second: a thread from each wing tip and two from each back edge (' + h.names.join() + ')');
    ok(h.old > LIFE[0] && h.old < LIFE[1], 'they hang for about a second: ' + h.old.toFixed(2) + ' s'); ok(h.left === 0, 'two seconds later none is left (' + h.left + ')');
  }
  ok(turn(25, 60).names.join() === 'wingL,wingR', 'a soft turn: only the two from the tips'); ok(turn(0, 60).names.length === 0, 'straight on: none');
  SF.app.world.space = true; SF.gfx.look.graphics = 'SPACE'; ok(turn(80, 60).names.length === 0, 'in space: none'); SF.app.world.space = false; SF.gfx.look.graphics = 'EARTH';
}
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
