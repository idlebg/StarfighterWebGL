// node tests/flight_test.js — M1 checks for sf_fixed.js (Maths_Stuff port) and sf_player.js (ship_control)
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const ctx = { console, Buffer, Math, Uint8Array, Int32Array, Float32Array, Promise };
ctx.globalThis = ctx; ctx.window = undefined;
vm.createContext(ctx);
for (const f of ['sf_core.js', 'sf_tables.js', 'sf_fixed.js', 'sf_world.js', 'sf_player.js', 'sf_camera.js'])
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'js', f), 'utf8'), ctx, { filename: f });
const SF = ctx.SF;

let fails = 0, passes = 0;
function ok(cond, what) { if (cond) passes++; else { fails++; console.log('FAIL', what); } }
const DEG = (1 << 20) / 360;

// ---- tables (SF_Resources/Data) ----
ok(SF.COS[0] === 4095 && SF.COS[1024] === 4096 && SF.COS[512] === -4095 && SF.sinT(256) === 4096 && SF.sinT(0) === 0, 'cos/sin tables');
ok(SF.TAN[0] === 0 && SF.TAN[1024] === 131072, 'tangent table: atan(1) = 1/8 turn');

// ---- find_rotation = atan2(-a, b) ----
{
  let worst = 0;
  for (let i = 0; i < 3600; i++) {
    const t = i * Math.PI * 2 / 3600, r = 1000 + (i % 7) * 300;
    const a = Math.round(-Math.sin(t) * r), b = Math.round(Math.cos(t) * r);
    const got = SF.findRotation(a, b), want = (Math.atan2(-a, b) / (2 * Math.PI) * (1 << 20) + (1 << 20)) % (1 << 20);
    worst = Math.max(worst, Math.abs(SF.rotDelta(got - Math.round(want))));
  }
  ok(worst < 0.2 * DEG, 'find_rotation all quadrants (worst ' + (worst / DEG).toFixed(3) + ' deg)');
  ok(SF.findRotation(0, 0) === 0, 'find_rotation(0,0)');
}

// ---- rotate_node_from_c / target_finder ----
{
  const v = SF.rotateNode(0, 1 << 22, 0, 0, 0, 0);
  // cos[0] is 4095 in the original table, so each 0-angle rotation truncates: 1024 -> 1023 -> 1022
  ok(v[0] === 0 && v[1] === -1022 * 4096 && v[2] === 0, 'rotate_node: forward at heading 0 is -y (' + v[1] + ')');
  const w = SF.rotateNode(0, 1 << 22, 0, 256 * 1024, 0, 0);   // heading 90 deg
  ok(w[0] < -4000000 && Math.abs(w[1]) < 20000, 'heading 90 deg flies to -x (x_vel = -sin)');
  // the left wing (+x local) dips when roll is positive (bank left)
  const l = SF.rotateNode(1 << 22, 0, 0, 0, 0, 30 * DEG);
  ok(l[2] < 0, 'positive roll lowers local +x (left) wing');
  let worst = 0;
  for (let i = 0; i < 500; i++) {
    const h = Math.floor((i * 7919) % 1048576), p = Math.floor(((i * 104729) % (150 * DEG)) - 75 * DEG) & SF.ROT_LIMIT;
    const n = SF.rotateNode(0, 1 << 22, 0, h, p, (i * 31337) & SF.ROT_LIMIT);
    const t = SF.targetFinder(n[0], n[1], n[2]);
    worst = Math.max(worst, Math.abs(SF.rotDelta(t[0] - h)), Math.abs(SF.rotDelta(t[1] - p)));
  }
  // target_finder works on (coords >> 14) ~ 256-long vectors: about 1/256 rad resolution
  ok(worst < 1.0 * DEG, 'target_finder(rotate_node(fwd)) round trip (worst ' + (worst / DEG).toFixed(3) + ' deg)');
}

// ---- flight model on synthetic maps ----
function makeWorld(fn) {
  const H = new Uint8Array(65536);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) H[y * 256 + x] = fn(x, y);
  const b = Buffer.from(H).toString('base64');
  return new SF.World({ name: 'test', H_MAP: b, P_MAP: Buffer.alloc(16384).toString('base64'), S_MAP: b });
}
function keys(...down) { const s = new Set(down); return { isDown: (c) => s.has(c) }; }
function fly(ship, input, n, each) {
  const ctrl = new SF.PlayerControls();
  for (let i = 0; i < n; i++) { ctrl.update(input); ship.tick(ctrl); if (each) each(ship, i); }
  return ship;
}
const flat = makeWorld(() => 17);

{ // no input: settles at min speed, level, heading 0 -> moves -y
  const s = new SF.Ship(flat); s.spawn(100, 100, 10);
  fly(s, keys(), 300);
  ok(s.speed === 256, 'no thrust: speed settles at 256 (got ' + s.speed + ')');
  ok(s.y_rot === 0 && s.x_rot === 0 && Math.abs(s.z - 10) < 1e-9, 'level flight holds heading/pitch/altitude');
  ok(SF.wrapDelta(s.y - 100) < -10 && Math.abs(SF.wrapDelta(s.x - 100)) < 1e-9, 'heading 0 flies towards -y');
}
{ // thrust: terminal speed where speed/128 = (20 + 4*engine)
  for (const e of [1, 3, 7]) {
    const s = new SF.Ship(flat, { engine: e }); s.spawn(100, 100, 30);
    fly(s, keys('ShiftLeft'), 1500);
    const want = (20 + 4 * e) * 128;
    ok(Math.abs(s.speed - want) / want < 0.03, 'engine ' + e + ' terminal speed ' + s.speed + ' ~ ' + want);
  }
}
{ // right turns right: heading increases, path bends towards -x
  const s = new SF.Ship(flat); s.spawn(100, 100, 40);
  let minRoll = 0;
  fly(s, keys('ArrowRight', 'ShiftLeft'), 12, (sh) => { minRoll = Math.min(minRoll, SF.rotDelta(sh.z_rot)); });
  ok(minRoll < -20 * DEG, 'right banks right (roll negative), got ' + (minRoll / DEG).toFixed(1));
  fly(s, keys('ShiftLeft'), 40);
  const h = SF.rotDelta(s.x_rot);
  ok(h > 10 * DEG, 'bank right turns right: heading increases (' + (h / DEG).toFixed(1) + ' deg)');
  ok(SF.wrapDelta(s.x - 100) < -1, 'turning right from heading 0 moves towards -x');
  const s2 = new SF.Ship(flat); s2.spawn(100, 100, 40);
  fly(s2, keys('ArrowLeft', 'ShiftLeft'), 12); fly(s2, keys('ShiftLeft'), 40);
  ok(SF.rotDelta(s2.x_rot) < -10 * DEG && SF.wrapDelta(s2.x - 100) > 1, 'left mirrors right');
}
{ // up = nose down (joypad up, FLIGHT_FLIP off); invert flips it
  const s = new SF.Ship(flat); s.spawn(100, 100, 60);
  fly(s, keys('ArrowUp', 'ShiftLeft'), 15);
  ok(s.z < 60 && SF.rotDelta(s.y_rot) < 0, 'up pushes the nose down');
  const s2 = new SF.Ship(flat); s2.spawn(100, 100, 60);
  const c = new SF.PlayerControls(); c.invertPitch = true;
  for (let i = 0; i < 15; i++) { c.update(keys('ArrowUp', 'ShiftLeft')); s2.tick(c); }
  ok(s2.z > 60, 'inverted: up climbs');
}
{ // climbing costs speed (gravity on speed)
  const s = new SF.Ship(flat); s.spawn(100, 100, 20);
  fly(s, keys('ShiftLeft'), 200);
  const v0 = s.speed;
  fly(s, keys('ArrowDown', 'ShiftLeft'), 8); fly(s, keys('ShiftLeft'), 20);
  ok(s.speed < v0, 'climbing slows the ship (' + v0 + ' -> ' + s.speed + ')');
}
{ // ceiling: never above 124 cells
  const s = new SF.Ship(flat); s.spawn(100, 100, 90);
  let top = 0;
  fly(s, keys('ArrowDown', 'ShiftLeft'), 600, (sh) => { top = Math.max(top, sh.z); });
  ok(top <= 124, 'hard ceiling at 124 cells (max ' + top.toFixed(2) + ')');
}
{ // hills: never below the ground; a shallow scrape bounces and hurts, a steep head-on hit kills (original)
  const run = (world, alt, shields) => {
    const s = new SF.Ship(world, { shields }); s.spawn(100, 120, alt);
    const r = { below: 0, thuds: 0, dead: false, bounced: false, minShields: s.shields };
    fly(s, keys('ShiftLeft'), 200, (sh) => {
      for (const e of sh.events) if (e.type === 'thud') r.thuds++;
      if (sh.dead) { r.dead = true; sh.events.length = 0; return; }   // shields <= 0 (M5: the original's death test)
      if (sh.z < world.findHeight(sh.x, sh.y) / 8 - 1e-9) r.below++;
      if (sh.damage & 256) r.bounced = true;
      r.minShields = Math.min(r.minShields, sh.shields);
      sh.events.length = 0;
    });
    return r;
  };
  const ramp = makeWorld((x, y) => y < 95 ? Math.min(255, 17 + (95 - y) * 2) : 17);          // ~14 deg slope
  const a = run(ramp, 0.3, 7);
  ok(a.below === 0 && a.thuds > 0 && a.bounced && !a.dead && a.minShields < 224, 'shallow slope: ' + a.thuds + ' thuds, shields down to ' + a.minShields + '/224, alive');
  const wall = makeWorld((x, y) => (y > 60 && y < 90) ? 17 + Math.min(200, Math.min(y - 60, 90 - y) * 16) : 17);   // 63 deg
  const b = run(wall, 1.5, 7);
  ok(b.below === 0 && b.thuds > 0 && b.dead, 'steep head-on: destroyed (damage = (1 - cos(reflection)) * speed / 4)');
}
{ // damage "half value" quirk: the rebound bit is not cleared halfway, it stays until the state ends
  const s = new SF.Ship(flat); s.spawn(100, 100, 50);
  s.damage = 256 + SF.DAMAGE.SLIGHT; s.damage_counter = 30;
  let withBit = 0;
  fly(s, keys(), 40, (sh) => { if (sh.damage & 256) withBit++; });
  ok(withBit === 29 && s.damage === 0, 'slight bounce state keeps the rebound bit for 29 frames (got ' + withBit + ')');
}
{ // chase camera: behind (+y for heading 0) and above the ship
  const s = new SF.Ship(flat); s.spawn(100, 100, 20);
  const cam = new SF.ChaseCam();
  for (let i = 0; i < 5; i++) { s.tick(new SF.PlayerControls()); cam.tick(s); }
  const dy = SF.wrapDelta(cam.pose.y - s.y), dz = cam.pose.z - s.z;
  ok(dy > 0.5 && dy < 0.65 && dz > 0.10 && dz < 0.18 && Math.abs(SF.wrapDelta(cam.pose.x - s.x)) < 1e-6, 'chase cam behind/above: dy ' + dy.toFixed(3) + ' dz ' + dz.toFixed(3));
}
{ // determinism
  const run = () => { SF.rng.init(); const s = new SF.Ship(flat); s.spawn(10, 10, 5); fly(s, keys('ArrowRight', 'ArrowUp', 'ShiftLeft'), 200); return [s.x, s.y, s.z, s.x_rot, s.y_rot, s.z_rot, s.speed].join(','); };
  ok(run() === run(), 'deterministic');
}

console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
