// tools/feel_frames.js — the page's loop without a browser: keys, mouse and gamepad with exact times, the 25 Hz ticks and the pictures between them
// through the page's own classes (SF.Loop, SF.Input, SF.MouseFlight, SF.Steer, ship_control, SF.RenderPose, SF.SmoothCam), in the page's own order.
// tests/view_test.js uses it; tools/feel_page.js measures the same on the real page.
//
//   const V = require('../tools/feel_frames.js'), SF = V.boot(), f = V.flight(SF, { mode: 'modern', view: 'chase', speed: 1200 });
//   f.key(60, 'KeyD', true); f.key(400, 'KeyD', false); const rows = f.run({ hz: 144, ms: 1500 });      // one row a picture, see row()
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), DEG = 180 / Math.PI, P24 = 16777216;
const JS = ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction', 'sf_crystals', 'sf_player', 'sf_camera', 'sf_controls', 'sf_steer', 'sf_assist'], GAME = ['sf_hangar', 'sf_combat', 'sf_mission', 'sf_fighters', 'sf_game', 'sf_lockon', 'sf_docking', 'sf_aid'];

// more: { missions: ['E/1'], maps: ['ACADEMY1_BLNKBLNK'] }: the whole game with enemies as well (flight: o.mission or o.map)
function boot(root, more) {
  const ctx = { console: { log: console.log, warn() {}, error: console.error }, Math, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float32Array, Map, Set, performance: { now: () => ctx.now || 0 }, Buffer, atob: (b) => Buffer.from(b, 'base64').toString('binary'), requestAnimationFrame: () => 0 };
  ctx.window = ctx.self = ctx.globalThis = ctx; vm.createContext(ctx); const dir = root || ROOT;
  for (const f of ['vendor/three.min.js'].concat(JS.map((x) => 'js/' + x + '.js'))) vm.runInContext(fs.readFileSync(path.join(dir, 'demo', f), 'utf8'), ctx, { filename: f });
  const SF = ctx.SF; SF.THREE = ctx.THREE; SF.ctx = ctx; if (!more) return SF;
  const load = (f) => { const q = path.join(dir, 'demo', f); if (fs.existsSync(q)) vm.runInContext(fs.readFileSync(q, 'utf8'), ctx, { filename: f }); };
  for (const f of GAME) load('js/' + f + '.js'); for (const f of fs.readdirSync(path.join(dir, 'demo/data')).filter((q) => /^(graphics_|missions|recipes).*\.js$/.test(q)).sort()) load('data/' + f);
  for (const m of new Set((more.maps || []).concat((more.missions || []).map((id) => SF.missionById(id).map)))) load('maps/' + m + '.js'); return SF;
}
// a world from a height function (cells; the floor is 0) or flat
const world = (SF, h, graphics) => { const H = Buffer.alloc(65536, 17); if (h) for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) H[y * 256 + x] = Math.max(17, Math.min(255, Math.round(17 + h(x, y) * 8))); return new SF.World({ name: 'made', graphics: graphics || 'EARTH', H_MAP: H.toString('base64'), P_MAP: Buffer.alloc(16384).toString('base64'), S_MAP: Buffer.alloc(65536, 8).toString('base64') }); };

const Q = {
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3],
  angle: (a, b) => { const s = Q.dot(a, b) < 0 ? -1 : 1; return 2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0] * s, a[1] - b[1] * s, a[2] - b[2] * s, a[3] - b[3] * s) / 2)) * 2 * DEG; },
  fwd: (q) => [-2 * (q[0] * q[2] + q[3] * q[1]), -2 * (q[1] * q[2] - q[3] * q[0]), -(1 - 2 * (q[0] * q[0] + q[1] * q[1]))],
  right: (q) => [1 - 2 * (q[1] * q[1] + q[2] * q[2]), 2 * (q[0] * q[1] + q[3] * q[2]), 2 * (q[0] * q[2] - q[3] * q[1])],
  up: (q) => [2 * (q[0] * q[1] - q[3] * q[2]), 1 - 2 * (q[0] * q[0] + q[2] * q[2]), 2 * (q[1] * q[2] + q[3] * q[0])],
};
const nose = (a, b) => { const f = Q.fwd(a), g = Q.fwd(b); return Math.atan2(Math.hypot(f[1] * g[2] - f[2] * g[1], f[2] * g[0] - f[0] * g[2], f[0] * g[1] - f[1] * g[0]), f[0] * g[0] + f[1] * g[1] + f[2] * g[2]) * DEG; };

// o: { mode, view, speed, holdSpeed, z (up: over the ground), h, p, r (degrees), world, mission or map (boot with more; seed), mouse, free, perf, soft, control, start(ship, f), before(tick, f) }
function flight(SF, o) {
  const T = SF.THREE; SF.applyGameplayPreset(o.mode || 'modern'); SF.steerOptions.steerSoft = o.soft == null ? 50 : o.soft; SF.flightOptions.steadyNose = true; SF.rng.seed(11, 22);
  // with a mission or a map the whole game flies: enemies, targets, the mothership
  const game = o.mission || o.map, M = o.mission ? SF.missionById(o.mission) : null, copy = (n) => JSON.parse(JSON.stringify(SF.ctx.SF_MAPS[n])); if (game) { SF.destructionOptions.damageScale = o.mode === 'original' ? 1 : 3; if (SF.combatOptions) SF.combatOptions.hitboxScale = o.mode === 'original' ? 1 : 0.5; for (let i = 0; i < (o.seed || 0) * 5; i++) SF.rng.next(); }
  const W = game ? new SF.World(copy(M ? M.map : o.map)) : o.world || (SF._flat || (SF._flat = world(SF))), G = game ? new SF.Game(W, { mission: M, god: true, perf: SF.hangar ? SF.hangar.perf(SF.hangar.bare()) : undefined }) : null, s = G ? G.ship : new SF.Ship(W, o.perf || SF.resetPerformance()), rot = (d) => Math.round((d || 0) / 360 * SF.ROT) & SF.ROT_LIMIT, hear = {}, target = { addEventListener: (k, f) => (hear[k] = hear[k] || []).push(f) };
  if (o.control != null) s.perf.control = o.control; if (!(M && o.x == null)) s.spawn(o.x == null ? 128 : o.x, o.y == null ? 128 : o.y, o.z == null ? (o.up == null ? 45 : Math.max(0, W.findHeight(o.x == null ? 128 : o.x, o.y == null ? 128 : o.y) / 8 + o.up)) : o.z); if (M && o.h == null) s.calcVelocity(); else s.x_rot = s.x_dir = rot(o.h); s.y_rot = s.y_dir = rot(o.p); s.z_rot = rot(o.r); s.speed = o.speed || 1200; s.calcVelocity(); s.savePrev();
  const input = new SF.Input(target), ctrl = new SF.PlayerControls(), mouse = new SF.MouseFlight(), steer = new SF.Steer(), pose = new SF.RenderPose(), chase = new SF.SmoothCam(), cam = new T.PerspectiveCamera(70, 16 / 9, 0.1, 3000), pad = o.pad || { stick: false, lookX: 0, lookY: 0 }, pos = new T.Vector3(), C = SF.CELL;
  let events = [], rows = [], base = [0, 0], last = null, mode = o.view || 'chase'; const loop = new SF.Loop(() => tick(), (a, ms) => render(a, ms));
  steer.forceFree = o.free == null ? null : !!o.free; steer.loop = loop; pose.steer = steer; pose.loop = loop; steer.listen && steer.listen(target, input, loop); if (o.mouse) mouse.engage(s, o.mouse !== 'cursor'); pose.push(s); if (steer.reset) steer.reset(s);
  const f = { SF, ship: s, ctrl, mouse, steer, pose, chase, cam, loop, input, pad, time: 0, paused: false, docking: false, ticks: 0, rows };
  const eye = G && SF.DrawCamera ? new SF.DrawCamera(4710400) : null, dock = G && SF.Docking && SF.aidOptions && SF.aidOptions.dockHelp ? new SF.Docking() : null;
  f.game = G; f.world = W; f.app = { game: G, world: W, ship: s, proxy: G && G.proxy, mouse, pose, steer, chase, loop, ctrl, input, pad, eyeQ: () => (f.rows.length ? f.rows[f.rows.length - 1].cq : [0, 0, 0, 1]), get cam() { return mode; } };      // what the page calls app
  function tick() {
    input.beginTick(); if (f.paused) return; f.ticks++;
    if (G) {                                               // the whole game, in the order of sf_main.js
      if (o.before) o.before(f.ticks, f); const mm = G.mm, docking = !!(mm && mm.dock.status !== 0); ctrl.update(input); mouse.update(ctrl, input, s); steer.update(ctrl, input, s, { mouse, pad, docking }); if (dock) dock.steer(G, ctrl, { mouse });
      G.tick(ctrl, {}); if (o.after) o.after(f.ticks, f); pose.push(s); G.lockPass(eye.tick(s, docking ? 'docked' : 'chase', !!W.space, docking ? mm.dock.ship : null)); for (const q of [mm, G.fighters, G.combat, G.lasers, G.arsenal, G.destr, G.bonus, s]) if (q && q.events) q.events.length = 0; return;
    }
    if (o.holdSpeed !== false) s.speed = o.holdSpeed || o.speed || 1200; if (o.holdZ !== false && !o.world) s.z = o.z == null ? 45 : o.z; if (o.before) o.before(f.ticks, f);
    ctrl.update(input); if (f.stick) Object.assign(pad, { stick: true }, f.stick); mouse.update(ctrl, input, s); steer.update(ctrl, input, s, { mouse, pad, docking: f.docking }); if (o.god !== false) s.shields = s.maxShields || s.shields; s.tick(ctrl); if (o.after) o.after(f.ticks, f); pose.push(s); s.events.length = 0;
  }
  const co = { ground: (x, z) => (W.space ? -1e9 : W.meshHeight(-x / C, z / C)) };
  function render(alpha, ms) {
    if (f.paused) { alpha = f.alpha || 0; loop.acc = alpha * SF.TICK_MS; } else f.alpha = alpha;
    const dt = f.paused ? 0 : Math.min(0.1, ms / 1000); f.time += dt; const P = pose.sample(alpha); mouse.frame(dt); pos.set(SF.sx(P.x), SF.sy(P.z), SF.sz(P.y)); steer.inside = mode === 'cockpit';
    co.cockpit = mode === 'cockpit'; co.thrust = Math.max(0, s.thrust_control || 0) / 1024; co.speed = Math.abs(s.speed) / 4096; co.lookX = mouse.lookX + (pad.lookX || 0); co.lookY = mouse.lookY + (pad.lookY || 0); co.time = f.time; co.calm = o.calm !== false; if (o.eye) chase.eye = o.eye(f, f.now); chase.update(cam, P, pos, dt, co);
    if (last) { base[0] += SF.wrapDelta((pos.x - last[0]) / C) * C - (pos.x - last[0]); base[1] += SF.wrapDelta((pos.z - last[1]) / C) * C - (pos.z - last[1]); } last = [pos.x, pos.z];
    const q = [P.q.x, P.q.y, P.q.z, P.q.w], cq = cam.quaternion, c = cam.position, k = [cq.x, cq.y, cq.z, cq.w], g = Q.fwd(q), h = Q.fwd(k), R = Q.right(q), U = Q.up(q), CR = Q.right(k), CU = Q.up(k);
    f.rows.push({ t: f.now, x: pos.x + base[0], y: pos.y, z: pos.z + base[1], q, cq: k, cx: c.x + base[0], cy: c.y, cz: c.z + base[1], fov: cam.fov, alpha, tick: f.ticks, sH: Math.atan2(g[0], -g[2]) * DEG, sP: Math.atan2(g[1], Math.hypot(g[0], g[2])) * DEG, sR: -Math.atan2(R[1], U[1]) * DEG, cH: Math.atan2(h[0], -h[2]) * DEG, cP: Math.atan2(h[1], Math.hypot(h[0], h[2])) * DEG, cR: -Math.atan2(CR[1], CU[1]) * DEG, aimh: mouse.h, aimp: mouse.p, eyes: chase.eyes, speed: s.speed, ground: co.ground(c.x, c.z), roll: s.z_rot, off: pose.off ? pose.off.length() * DEG : 0 });
  }
  const send = (type, e) => { for (const g of hear[type] || []) g(Object.assign({ target: null, preventDefault() {} }, e)); };
  f.key = (t, code, down) => { events.push({ t, run: () => send(down ? 'keydown' : 'keyup', { code, timeStamp: f.t0 + t }) }); return f; };
  f.move = (t, dx, dy) => { events.push({ t, run: () => mouse.move(dx, dy || 0, ctrl.invertPitch) }); return f; };
  f.at = (t, run) => { events.push({ t, run: () => run(f) }); return f; };
  // somebody who flies by what he sees: f.each = (f, t) => ..., called after every picture (f.rows: the pictures so far); f.send: a key at the time t
  f.send = (type, code, t) => send(type, { code, timeStamp: f.t0 + t });
  f.view = (v) => { mode = v; };
  // { hz | dts, ms, phase, warm }: warm ticks at 100 pictures a second first; they end on a tick. rows: the pictures after that
  f.run = (r) => {
    const n0 = 1e6; f.t0 = n0; loop.running = true; loop.last = n0 - (r.warm == null ? 480 : r.warm); loop.acc = 0; f.now = -1; const E = events.slice().sort((a, b) => a.t - b.t); let k = 0; const go = (t) => { for (; k < E.length && E[k].t <= t; k++) E[k].run(); f.now = t; loop._frame(n0 + t); if (f.each) f.each(f, t); };
    for (let t = -(r.warm == null ? 480 : r.warm) + 10; t <= 0; t += 10) go(t); if (r.phase) go(r.phase); f.rows = []; let t = r.phase || 0; const dt = 1000 / (r.hz || 60), N = r.dts ? r.dts.length : Math.round(r.ms / dt); for (let i = 0; i < N; i++) { t = r.dts ? t + r.dts[i] : (r.phase || 0) + (i + 1) * dt; go(t); } return f.rows;
  };
  return f;
}
// ---- what one looks for in the rows
// about 60 pictures a second, each up to 4 ms early or late, now and then a slow one
function uneven(ms) { const l = []; let t = 0, s = 12345, late = 0; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; for (let i = 1; t < ms; i++) { let at = i * 1000 / 60 + late + (rnd() - 0.5) * 8; if (i % 47 === 0) { late += 34; at += 34; } if (i % 101 === 0) { late += 67; at += 67; } l.push(Math.max(1, at - t)); t += l[l.length - 1]; } return l; }
const mul = (p, q) => [p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1], p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0], p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3], p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2]];
// the turn from a to b in a's own axes, degrees: right, up, lean to the right
const turn = (a, b) => { const d = mul([-a[0], -a[1], -a[2], a[3]], b), s = (d[3] < 0 ? -2 : 2) * DEG; return [-d[1] * s, d[0] * s, -d[2] * s]; };
// rates of the camera ('cq') or the ship ('q') from picture to picture, degrees a second
const rates = (r, k) => r.slice(1).map((b, i) => turn(r[i][k], b[k]).map((v) => v / Math.max(1e-6, (b.t - r[i].t) / 1000)));
// how much a rate leaves the straight line between its neighbours: worst and mean square. A steady speeding up is free
function tremble(r, k) { const v = rates(r, k); let top = 0, sum = 0, n = 0, at = 0; for (let i = 1; i < v.length - 1; i++) { const a = r[i].t - r[i - 1].t, b = r[i + 1].t - r[i].t, c = r[i + 2].t - r[i + 1].t, w = (a + b) / (a + 2 * b + c), d = Math.hypot(...[0, 1, 2].map((j) => v[i][j] - (v[i - 1][j] + (v[i + 1][j] - v[i - 1][j]) * w))); if (d > top) { top = d; at = r[i].t; } sum += d * d; n++; } return { top, at, rms: Math.sqrt(sum / Math.max(1, n)) }; }
// the most the rows are away from the same flight in fine steps, at the same moments
function away(r, ref) { let j = 0, ship = 0, cam = 0, place = 0; const mix = (p, q, k) => { const s = Q.dot(p, q) < 0 ? -1 : 1, m = p.map((v, i) => v + (q[i] * s - v) * k), n = Math.hypot(...m); return m.map((v) => v / n); }; for (const q of r) { while (j < ref.length - 2 && ref[j + 1].t < q.t) j++; const a = ref[j], b = ref[j + 1], k = Math.max(0, Math.min(1, (q.t - a.t) / (b.t - a.t || 1))), l = (n) => a[n] + (b[n] - a[n]) * k; ship = Math.max(ship, Q.angle(mix(a.q, b.q, k), q.q)); cam = Math.max(cam, Q.angle(mix(a.cq, b.cq, k), q.cq)); place = Math.max(place, Math.hypot(l('cx') - l('x') - q.cx + q.x, l('cy') - l('y') - q.cy + q.y, l('cz') - l('z') - q.cz + q.z)); } return { ship, cam, place }; }

module.exports = { boot, world, flight, uneven, rates, tremble, away, turn, nose, Q, DEG, P24, ROOT };
