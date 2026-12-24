// tools/feel_page.js — how the ship answers and how evenly the picture moves, measured on the real page with made-up times (block A of the
// run "everything finer, then space"). It takes the page's own loop by the hand: every picture gets an exact time, every key and mouse event
// too, so a run gives the same numbers again and again. Nothing is drawn, everything up to the camera and the HUD runs. It stands in nobody's way:
// lowest priority, two pages at a time on the whole machine, a small window, and the graphics card only while the page loads (gpu_turn.js).
// What needs no page is far cheaper in node: tools/feel_frames.js, tools/feel_fly.js
//
//   node tools/feel_page.js                        both tables of this copy (about a minute)
//   node tools/feel_page.js --latency              the way from the key to the picture, in milliseconds
//   node tools/feel_page.js --even                 how evenly ship and camera move at 60, 120, 144, 165 pictures a second and at uneven times
//   node tools/feel_page.js --root DIR             another copy of the game (before / after)
//   node tools/feel_page.js --json FILE            all numbers as JSON
//   node tools/feel_page.js --film DIR             a few flights as pictures 1/60 s apart, for the eye (this one draws, on the graphics card)
//        --what turn,climb,sides,hard --mode modern --view chase,cockpit --name now --set behind.soft=0.02,inside.keys=0.05 (SF.CAM_FEEL)
//        then: python tools/feel_strip.py DIR/turn_modern_chase_now   one line of every picture under the other: a jerk is a kink there
//
// As a module: const R = await rig({ root }); await R.run({ mode, view, map, at, hz, ms, events, hold }) -> rows, one a picture (ROW below).
//
// Time to the picture: from the event to the time of the first picture that shows it. What screen and graphics card add on top (one to three
// pictures) is not in it. "leans" / "turns": the drawn ship / the camera has turned by 0.25 degrees; "half": half of the turn rate it settles at.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { open } = require('./page_driver.js'), { take } = require('./gpu_turn.js');
const ROOT = path.join(__dirname, '..'), DEG = 180 / Math.PI;

// ---- in the page: made-up time. Works on copies from before this run too, so it may use only what they have
function inPage() {
  const SF = window.SF, app = SF.app, L = app.loop, R = window.__rig = {}, P24 = 16777216;
  let clock = 1e7, hold = null, bases = [];
  const RAF = window.requestAnimationFrame.bind(window), stop = () => { window.requestAnimationFrame = () => 0; L.running = false; }; stop();      // the page's own pictures stop; one that is already on its way finds the loop switched off
  const picture = (t) => { L.running = true; L._frame(t); L.running = false; };
  const paint = SF.gfx.render; R.paint = false; SF.gfx.render = function () { if (R.paint) return paint.apply(this, arguments); }; if (app.audio) app.audio.tick = app.audio.updateEngine = () => {};
  const ev = (type, init, t, at) => { const e = new (/^key/.test(type) ? KeyboardEvent : MouseEvent)(type, Object.assign({ bubbles: true, cancelable: true }, init)); Object.defineProperty(e, 'timeStamp', { value: t }); at.dispatchEvent(e); };
  if (!app.api) { const h = app.front.hooks || app.front.h; app.api = { setOption: h.setOption, setView: h.setView || ((v) => { app.cam = v; app.chase.reset(); }) }; }      // (copies from before the run)
  R.mode = (m) => { app.api.setOption('gameplay', m); };
  const wrapTick = () => { const g = app.game; if (g.__rig) return; g.__rig = true; const f = g.tick; g.tick = function () { const s = app.ship; if (hold) { if (hold.speed) s.speed = hold.speed; if (hold.z) s.z = hold.z; if (hold.low) low(s, hold.low); } if (R.before) R.before(L.ticks); const r = f.apply(this, arguments); if (!R.mortal) s.shields = Math.max(s.shields, s.maxShields); return r; }; };
  // terrain following by hand: `up` cells over the highest ground within the next second, eased, so that no run touches the ground
  const low = (s, up) => { const w = app.world, a = SF.rotToRad(s.x_dir), v = s.speed / 4096; let g = -99; for (let k = 0; k < 26; k += 2) g = Math.max(g, w.findHeight(SF.wrap(s.x + Math.sin(a) * v * k), SF.wrap(s.y - Math.cos(a) * v * k)) / 8); R.lowZ = R.lowZ == null ? g + up : R.lowZ + (g + up - R.lowZ) * 0.16; s.z = Math.max(R.lowZ, w.findHeight(s.x, s.y) / 8 + 0.2); };
  // o: { mode, view, x, y, z (cells; up: over the ground; stay: true: where the mission put him), h, p (degrees), speed, hz or dts (list of ms), ms, events [{ t, key, down } | { t, dx, dy } | { t, btn, down }], mouse, hold, phase (ms the picture clock is ahead of the ticks),
  //   mortal: he can die, raw: nothing is set, the page goes on from where it is }
  // begin, go(until ms) as often as one likes, end: the rows. run: all of it at once
  let J = null; R.run = (o) => { R.begin(o); R.go(1e9); return R.end(); };
  R.begin = (o) => {
    const D = o.dts, ready = (T0, warm) => { const dt = 1000 / (o.hz || 60); J = { rows: [], dt, D, n: D ? D.length : Math.round(o.ms / dt), t: 0, ph: 0, i: 0, k: 0, bx: 0, bz: 0, lx: null, lz: null, E: (o.events || []).slice().sort((a, b) => a.t - b.t), T0, warm }; }; R.mortal = !!o.mortal;
    if (o.raw) { clock += 5000; wrapTick(); hold = o.hold || null; R.before = R.each = null; L.last = clock; L.acc = 0; if (o.setup) (0, eval)('(' + o.setup + ')')(SF, app); ready(clock, 0); return; }      // the page as it stands: a start, a launch, whatever comes next
    for (const c of Array.from(app.input.down)) ev('keyup', { code: c }, clock, window); app.input.held.clear();
    if (!o.guns) { const g = app.world.poly; for (let i = 1; i < 16384; i++) if (g[i] >= 1 && g[i] <= 6) g[i] = 0; for (const e of app.ships.items) if (e.kind === 'weapon') e.alive = false; }      // (nobody shoots at the measured ship)
    if (o.mode) R.mode(o.mode); if (o.soft != null) app.api.setOption('steerSoft', o.soft); app.api.setView(o.view || 'chase'); wrapTick(); hold = o.hold || null; R.before = R.each = null; R.lowZ = null; SF.rng.s1 = 11; SF.rng.s2 = 22;
    const s = app.ship, rot = (d) => Math.round(d / 360 * SF.ROT) & SF.ROT_LIMIT, M = app.mouse; s.god = true; s.damage = 0; s.damage_counter = 0; s.z_roller = 0;
    if (!o.stay) { s.x = SF.wrap(o.x == null ? 128 : o.x); s.y = SF.wrap(o.y == null ? 128 : o.y); s.z = o.z != null ? o.z : app.world.findHeight(s.x, s.y) / 8 + (o.up == null ? 40 : o.up); }
    s.x_rot = s.x_dir = o.stay ? s.x_rot : rot(o.h || 0); s.y_rot = s.y_dir = rot(o.p || 0); s.z_rot = rot(o.r || 0); s._fxr = s._fyr = s._fzr = 0; s.speed = o.speed || 1200; s.calcVelocity(); s.savePrev();
    app.ctrl.x = app.ctrl.y = app.ctrl.z = app.ctrl.thrust = 0; M.left = M.right = false; M.lookX = M.lookY = 0; if (o.mouse) M.engage(s, true); else M.release();
    if (SF.setClock) SF.setClock(null); app.pose.reset(); app.pose.push(s); app.steer.reset(s); app.steer.on = false; app.chase.reset(); app.lasers.items.length = 0; if (o.setup) (0, eval)('(' + o.setup + ')')(SF, app);
    clock += 5000; const warm = o.warm == null ? 480 : o.warm, t0 = clock; void rot; L.last = t0; L.acc = 0;
    // a little flight at 100 pictures a second first, so everything is steady; it ends exactly on a tick, plus the wanted phase
    for (let t = 10; t <= warm; t += 10) picture(t0 + t); const T0 = t0 + warm, E = (o.events || []).slice().sort((a, b) => a.t - b.t); let ph = o.phase || 0; if (ph) picture(T0 + ph);
    const dt = 1000 / (o.hz || 60); J = { rows: [], dt, D, n: D ? D.length : Math.round(o.ms / dt), t: ph, ph, i: 0, k: 0, bx: 0, bz: 0, lx: null, lz: null, E, T0, warm };
  };
  R.go = (until, last) => {
    const { rows, dt, D, n, ph, E, T0 } = J; let { t, k, bx, bz, lx, lz } = J; const ui = app.ui || {}, s = app.ship, M = app.mouse;
    for (let i = J.i; i < n; i++) {
      const next = D ? t + D[i] : ph + (i + 1) * dt; if (next > until) break; t = next; J.i = i + 1; R.paint = !!last && until - t < last;
      for (; k < E.length && E[k].t <= t; k++) { const e = E[k], T = T0 + e.t; if (e.key) ev(e.down ? 'keydown' : 'keyup', { code: e.key }, T, window); else if (e.btn != null) ev(e.down ? 'mousedown' : 'mouseup', { button: e.btn }, T, app.renderer.domElement); else if (e.js) (0, eval)('(' + e.js + ')')(SF, app); else ev('mousemove', { movementX: e.dx || 0, movementY: e.dy || 0, clientX: innerWidth / 2, clientY: innerHeight / 2 }, T, document); }
      picture(T0 + t); if (R.each) R.each(t, T0, ev); const c = app.persp, p = app.pose, W = 256 * SF.CELL, X = app._v.pos;
      if (lx != null) { bx += SF.wrapDelta((X.x - lx) / SF.CELL) * SF.CELL - (X.x - lx); bz += SF.wrapDelta((X.z - lz) / SF.CELL) * SF.CELL - (X.z - lz); } lx = X.x; lz = X.z; void W;
      const aim = M.on ? [M.h, M.p] : [0, 0];
      rows.push([t, X.x + bx, X.y, X.z + bz, p.q.x, p.q.y, p.q.z, p.q.w, c.position.x + bx, c.position.y, c.position.z + bz, c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w, c.fov, L.acc / 40, s.x, s.y, s.z, s.x_rot, s.y_rot, s.z_rot, s.speed, ui._retX || 0, ui._retY || 0, aim[0], aim[1], app.game.ticks, app.world.meshHeight(-c.position.x / SF.CELL, c.position.z / SF.CELL), app.eyes || 0]);
    }
    Object.assign(J, { t, k, bx, bz, lx, lz }); R.paint = false; void P24; void bases; return J.i < n;
  };
  // the mission once more from its start (null: the same map in free flight), without loading the page again
  R.again = async (id) => { hold = null; R.before = R.each = null; window.requestAnimationFrame = RAF; const h = app.front.hooks || app.front.h; if (id) h.startMission(id); else h.restart(); await new Promise((r) => setTimeout(r, 60)); while (app.loading) await new Promise((r) => setTimeout(r, 40)); stop(); };
  R.end = () => { hold = null; clock += J.warm + J.t + 100; return J.rows; };
  return Object.keys(SF.app.game.mission || {}).length;
}
const ROW = ['t', 'x', 'y', 'z', 'qx', 'qy', 'qz', 'qw', 'cx', 'cy', 'cz', 'cqx', 'cqy', 'cqz', 'cqw', 'fov', 'alpha', 'sx', 'sy', 'sz', 'sh', 'sp', 'sr', 'speed', 'nx', 'ny', 'aimh', 'aimp', 'tick', 'ground', 'eyes'];

// ---- quaternions as [x, y, z, w]
const V = {
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3],
  angle: (a, b) => 2 * Math.acos(Math.min(1, Math.abs(V.dot(a, b)))) * DEG,
  fwd: (q) => [-2 * (q[0] * q[2] + q[3] * q[1]), -2 * (q[1] * q[2] - q[3] * q[0]), -(1 - 2 * (q[0] * q[0] + q[1] * q[1]))],
  up: (q) => [2 * (q[0] * q[1] - q[3] * q[2]), 1 - 2 * (q[0] * q[0] + q[2] * q[2]), 2 * (q[1] * q[2] + q[3] * q[0])],
  right: (q) => [1 - 2 * (q[1] * q[1] + q[2] * q[2]), 2 * (q[0] * q[1] + q[3] * q[2]), 2 * (q[0] * q[2] - q[3] * q[1])],
  // body rates (degrees, + right, + up, + lean to the right) from a to b
  step(a, b) { const c = [-a[0], -a[1], -a[2], a[3]], m = (p, q) => [p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1], p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0], p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3], p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2]]; const d = m(c, b), s = d[3] < 0 ? -2 : 2; return [-d[1] * s * DEG, d[0] * s * DEG, -d[2] * s * DEG]; },
};
// a row as an object: ship and camera with heading, climb and lean in degrees
function unpack(r) {
  const o = {}; ROW.forEach((k, i) => { o[k] = r[i]; }); o.q = [o.qx, o.qy, o.qz, o.qw]; o.cq = [o.cqx, o.cqy, o.cqz, o.cqw];
  for (const [n, q] of [['s', o.q], ['c', o.cq]]) { const f = V.fwd(q), R = V.right(q); o[n + 'H'] = Math.atan2(f[0], -f[2]) * DEG; o[n + 'P'] = Math.asin(Math.max(-1, Math.min(1, f[1]))) * DEG; o[n + 'R'] = -Math.asin(Math.max(-1, Math.min(1, R[1] / Math.max(1e-6, Math.cos(o[n + 'P'] / DEG))))) * DEG; }
  return o;
}

// two seats for the whole machine: a file with the number of the program for each; the file of a program that has ended does not count
const SEATS = path.join(os.tmpdir(), 'idlestarf_feel'), lives = (f) => { try { process.kill(+f.split('_')[1], 0); return true; } catch (e) { if (e.code === 'EPERM') return true; try { fs.unlinkSync(path.join(SEATS, f)); } catch (x) { /* gone */ } return false; } }; let seats = 0;
async function seat() {
  fs.mkdirSync(SEATS, { recursive: true }); const me = String(Date.now()) + '_' + process.pid + '_' + ++seats, f = path.join(SEATS, me), up = () => { try { fs.unlinkSync(f); } catch (e) { /* gone */ } }; fs.writeFileSync(f, ''); process.setMaxListeners(40); process.once('exit', up);
  while (fs.readdirSync(SEATS).filter(lives).sort().indexOf(me) > 1) await new Promise((r) => setTimeout(r, 250)); return up;
}
async function rig(o) {
  o = Object.assign({ root: ROOT, map: 'ACADEMY1_BLNKBLNK', draw: false, quality: null }, o); if (!o.size) o.size = o.draw ? [1280, 720] : [640, 360];
  const up = await seat(); try { os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) { /* then not */ } const turn = o.draw ? null : await take(false);
  const p = await open((o.start || (o.mission ? '?mission=' + o.mission : '?map=' + o.map)) + '&quality=' + (o.quality || (o.draw ? 'high' : 'low')) + (o.query || ''), { file: true, root: o.root, size: o.size, gpu: !!o.draw, args: o.draw ? [] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'], storage: { 'idleStarF.options': JSON.stringify({ v: 2, gameplay: 'modern', fighters: !!o.fighters, god: true, sound: false }), 'idleStarF.hints': '{"thrust":true,"view":true}' } });
  await p.until('!!(window.SF && SF.app && SF.app.ship && !SF.app.loading && SF.app.loop.ticks > 4)', 180000); await p.eval('(' + inPage + ')()'); await p.wait(120); if (turn) turn.done();
  // the flight q as pictures at the moments `at` (ms), files dir/name_<ms>.jpg; the whole page with the HUD. Only with { draw: true }
  const film = async (q, at, name) => { const files = []; await p.eval('__rig.begin(' + JSON.stringify(q) + ')'); for (const t of at) { await p.eval('__rig.go(' + (t + 0.01) + ',120)'); await p.wait(90); files.push(await p.shot(name + '_' + String(t).padStart(4, '0') + '.jpg')); } return { files, rows: (await p.eval('__rig.go(1e9);__rig.end()')).map(unpack) }; };
  return { page: p, film, run: async (q) => (await p.eval('__rig.run(' + JSON.stringify(q) + ')')).map(unpack), close: () => Promise.race([p.close(), new Promise((r) => setTimeout(r, 5000))]).then(up), errors: p.errors };
}

// ---- 1. the way from the key to the picture
const MODES = ['original', 'classic', 'modern'], VIEWS = ['chase', 'cockpit'];
async function latency(R, o) {
  o = o || {}; const out = [], hz = o.hz || 60, N = o.phases || 8;
  const cases = [['key D', (t) => [{ t, key: 'KeyD', down: true }], false], ['key W', (t) => [{ t, key: 'KeyW', down: true }], false], ['mouse 33°', (t) => [{ t, dx: 150 }, { t: t + 0.01, dx: 150 }], true], ['mouse 4°', (t) => [{ t, dx: 36 }], true]];
  for (const mode of o.modes || MODES) for (const view of VIEWS) for (const [name, events, mouse] of cases) {
    const got = { ship: [], view: [], half: [], nose: [] };
    for (let i = 0; i < N; i++) {
      const te = 40 + (i + 0.5) * 40 / N, r = await R.run({ mode, view, hz, ms: 1500, phase: (i * 7.3) % (1000 / hz), mouse, events: events(te), hold: { speed: 1200, z: 45 } }), b = r.filter((q) => q.t <= te).pop() || r[0], A = r.filter((q) => q.t > te);
      const first = (f) => { const q = A.find(f); return q ? q.t - te : null; }; got.ship.push(first((q) => V.angle(b.q, q.q) > 0.25)); got.view.push(first((q) => V.angle(b.cq, q.cq) > 0.25));
      const nose = (q) => { const f = V.fwd(b.q), g = V.fwd(q.q); return Math.acos(Math.min(1, f[0] * g[0] + f[1] * g[1] + f[2] * g[2])) * DEG; }; got.nose.push(first((q) => nose(q) > 0.25));
      // the camera's turn rate over 50 ms, and what it settles at (held keys: at the end; the mouse: its highest)
      const rate = (k) => { const a = r[Math.max(0, k - Math.round(hz * 0.05))], c = r[k], f = V.fwd(a.cq), g = V.fwd(c.cq); return Math.acos(Math.min(1, f[0] * g[0] + f[1] * g[1] + f[2] * g[2])) * DEG / Math.max(1e-3, (c.t - a.t) / 1000); };
      const all = r.map((q, k) => (k ? rate(k) : 0)), end = mouse || name === 'key W' ? Math.max(...all) : mode === 'original' ? Math.max(...all) : all[all.length - 1], h = r.findIndex((q, k) => q.t > te && all[k] >= end / 2); got.half.push(h < 0 ? null : r[h].t - te);
    }
    const mean = (l) => (l.some((v) => v == null) ? null : l.reduce((a, c) => a + c, 0) / l.length); out.push({ mode, view, name, ship: mean(got.ship), nose: mean(got.nose), view_: mean(got.view), half: mean(got.half), worst: Math.max(...got.view.map((v) => (v == null ? 1e9 : v))) });
  }
  return out;
}

// ---- 2. evenness. The same flight at several picture rates against the same flight at 1000 pictures a second, and what is left of the 25 Hz
const EVEN = [
  { id: 'turn', name: 'a turn, D held then let go', o: { ms: 2400, events: [{ t: 200, key: 'KeyD', down: true }, { t: 1400, key: 'KeyD', down: false }], speed: 1200, hold: { speed: 1200, z: 45 } } },
  { id: 'both', name: 'mouse still while D turns', o: { ms: 2000, mouse: true, events: [{ t: 200, key: 'KeyD', down: true }, { t: 1400, key: 'KeyD', down: false }], speed: 1200, hold: { speed: 1200, z: 45 } } },
  { id: 'mouse', name: 'the mouse, a slow curve', o: { ms: 2000, mouse: true, events: Array.from({ length: 150 }, (q, i) => ({ t: 200 + i * 8, dx: 3, dy: i < 75 ? 1 : -1 })), speed: 1200, hold: { speed: 1200, z: 45 } } },
  { id: 'fast', name: 'full speed, thrust and a turn', o: { ms: 2400, events: [{ t: 0, key: 'ShiftLeft', down: true }, { t: 500, key: 'KeyA', down: true }, { t: 1500, key: 'KeyA', down: false }], speed: 2500, z: 45 } },
  { id: 'shoot', name: 'shooting while turning', o: { ms: 2000, events: [{ t: 0, key: 'Space', down: true }, { t: 300, key: 'KeyA', down: true }, { t: 1200, key: 'KeyA', down: false }], speed: 1200, z: 45 } },
  { id: 'low', name: 'low over hills', map: 'EARTH1_E_11E_11', o: { ms: 3000, warm: 2000, x: 118, y: 172, up: 0.6, h: 20, events: [{ t: 0, key: 'ShiftLeft', down: true }], speed: 1800, hold: { speed: 1800, low: 0.35 } } },
  { id: 'climb', name: 'pulling up close to a slope', map: 'EARTH1_E_11E_11', o: { ms: 2200, x: 118, y: 172, up: 0.45, h: 20, events: [{ t: 150, key: 'KeyS', down: true }, { t: 900, key: 'KeyS', down: false }], speed: 1200, hold: { speed: 1200 } } },
  { id: 'hit', name: 'a hit on the ground', map: 'EARTH1_E_11E_11', alone: true, o: { ms: 1500, x: 100, y: 90, up: 1.2, h: 200, p: -28, speed: 1600 } },
];
const RATES = [['60', 60], ['120', 120], ['144', 144], ['165', 165], ['uneven', 0]];
// about 60 pictures a second, each up to 4 ms early or late, now and then a slow one
function unevenTimes(ms) { const l = []; let t = 0, s = 12345, late = 0; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; for (let i = 1; t < ms; i++) { let at = i * 1000 / 60 + late + (rnd() - 0.5) * 8; if (i % 47 === 0) { late += 34; at += 34; } if (i % 101 === 0) { late += 67; at += 67; } l.push(Math.max(1, at - t)); t += l[l.length - 1]; } return l; }

// how far a run is from the same flight in fine steps (at the same moments), and how much its speed trembles with the ticks
function compare(r, ref) {
  let j = 0; const at = (t) => { while (j < ref.length - 2 && ref[j + 1].t < t) j++; while (j > 0 && ref[j].t > t) j--; const a = ref[j], b = ref[j + 1], k = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t || 1))), l = (n) => a[n] + (b[n] - a[n]) * k, mix = (p, q) => { const s = V.dot(p, q) < 0 ? -1 : 1, m = p.map((v, i) => v + (q[i] * s - v) * k), n = Math.hypot(...m); return m.map((v) => v / n); }; return { x: l('x'), y: l('y'), z: l('z'), cx: l('cx'), cy: l('cy'), cz: l('cz'), q: mix(a.q, b.q), cq: mix(a.cq, b.cq) }; };
  const o = { shipAng: 0, camAng: 0, camPos: 0 };
  for (const q of r) { const a = at(q.t); o.shipAng = Math.max(o.shipAng, V.angle(a.q, q.q)); o.camAng = Math.max(o.camAng, V.angle(a.cq, q.cq)); o.camPos = Math.max(o.camPos, Math.hypot((a.cx - a.x) - (q.cx - q.x), (a.cy - a.y) - (q.cy - q.y), (a.cz - a.z) - (q.cz - q.z))); }
  return o;
}
// the tremble: how much the speed of turning changes from one picture to the next, beyond what the smooth course asks for (second difference of
// the rate, so a steady speeding up is free), in degrees a second; worst and root mean square. The same for the camera's height and place
function tremble(r, key) {
  const v = []; for (let i = 1; i < r.length; i++) { const dt = (r[i].t - r[i - 1].t) / 1000, a = r[i - 1], b = r[i]; v.push(key === 'cam' ? V.step(a.cq, b.cq).map((q) => q / dt) : key === 'ship' ? V.step(a.q, b.q).map((q) => q / dt) : key === 'rel' ? [(b.cx - b.x - a.cx + a.x) / dt, (b.cy - b.y - a.cy + a.y) / dt, (b.cz - b.z - a.cz + a.z) / dt] : key === 'nose' ? [(b.nx - a.nx) / dt, (b.ny - a.ny) / dt, 0] : [(b.cx - a.cx) / dt, (b.cy - a.cy) / dt, (b.cz - a.cz) / dt]); }
  let top = 0, sum = 0, n = 0; for (let i = 1; i < v.length - 1; i++) { const dt0 = r[i].t - r[i - 1].t, dt1 = r[i + 1].t - r[i].t, dt2 = r[i + 2] ? r[i + 2].t - r[i + 1].t : dt1; const w = (dt0 + dt1) / (dt0 + 2 * dt1 + dt2), d = Math.hypot(...[0, 1, 2].map((k) => v[i][k] - (v[i - 1][k] + (v[i + 1][k] - v[i - 1][k]) * w))); top = Math.max(top, d); sum += d * d; n++; }
  return { top, rms: Math.sqrt(sum / Math.max(1, n)) };
}
async function evenness(R, o) {
  o = o || {}; const out = [];
  for (const mode of o.modes || ['classic', 'modern']) for (const view of VIEWS) for (const S of EVEN) {
    if ((S.map || 'ACADEMY1_BLNKBLNK') !== R.map) continue; if (o.only && o.only !== S.id) continue; const base = Object.assign({ mode, view }, S.o);
    const ref = S.alone ? null : await R.run(Object.assign({}, base, { hz: 1000 })), row = { mode, view, id: S.id, name: S.name, rates: {} };
    let nr = 0; for (const [n, hz] of RATES) { const r = await R.run(Object.assign({}, base, S.alone ? { x: S.o.x + 9 * nr++, y: S.o.y + (view === 'chase' ? 0 : 12) + (mode === 'modern' ? 24 : 0) } : {}, hz ? { hz } : { dts: unevenTimes(S.o.ms) })), c = ref ? compare(r, ref) : { shipAng: 0, camAng: 0, camPos: 0 }, T = tremble(r, 'cam'), U = tremble(r, 'ship'), P = tremble(r, 'rel'); row.rates[n] = { ship: c.shipAng, cam: c.camAng, pos: c.camPos, camTremble: T.top, camRms: T.rms, shipTremble: U.top, shipRms: U.rms, relTop: P.top, relRms: P.rms }; }
    out.push(row);
  }
  return out;
}

const f = (v, d) => (v == null ? '-' : v.toFixed(d == null ? 0 : d));
function printLatency(L) {
  console.log('\nFrom the event to the picture, ms (mean of 8 moments between two ticks, 60 pictures a second, speed 1200):\n' + 'mode'.padEnd(10) + 'view'.padEnd(9) + 'what'.padEnd(12) + 'ship moves'.padStart(11) + 'nose turns'.padStart(12) + 'view turns'.padStart(12) + '(worst)'.padStart(9) + 'half the rate'.padStart(15));
  for (const q of L) console.log(q.mode.toUpperCase().padEnd(10) + (q.view === 'chase' ? 'behind' : 'inside').padEnd(9) + q.name.padEnd(12) + f(q.ship).padStart(11) + f(q.nose).padStart(12) + f(q.view_).padStart(12) + (q.worst > 1e8 ? '-' : f(q.worst)).padStart(9) + f(q.half).padStart(15));
}
function printEven(E) {
  console.log('\nEvenness. off: most the drawn ship | camera are away from the same flight in 1 ms steps, degrees (camera to ship, units). tremble: change of the camera\'s turning speed from picture to picture, degrees a second, worst (root mean square)');
  for (const q of E) { console.log(q.mode.toUpperCase().padEnd(9) + (q.view === 'chase' ? 'behind' : 'inside').padEnd(8) + q.name); for (const n in q.rates) { const r = q.rates[n]; console.log('   ' + n.padEnd(8) + 'off ' + f(r.ship, 2) + ' | ' + f(r.cam, 2) + ' (' + f(r.pos, 3) + ')   camera ' + f(r.camTremble, 1) + ' (' + f(r.camRms, 2) + ')   ship ' + f(r.shipTremble, 1) + ' (' + f(r.shipRms, 2) + ')   place ' + f(r.relTop, 2) + ' (' + f(r.relRms, 3) + ') units/s'); } }
}
// ---- 3. for the eye: the key goes down at 0 and up after 600 ms, over land with a skyline, one picture every 1/60 s
const FILM = {
  turn: { events: [{ t: 0, key: 'KeyD', down: true }, { t: 600, key: 'KeyD', down: false }] }, climb: { events: [{ t: 0, key: 'KeyS', down: true }, { t: 600, key: 'KeyS', down: false }] },
  sides: { events: [{ t: 0, key: 'KeyA', down: true }, { t: 600, key: 'KeyA', down: false }, { t: 600, key: 'KeyD', down: true }] }, hard: { events: [{ t: 0, key: 'KeyD', down: true }, { t: 200, key: 'KeyS', down: true }, { t: 700, key: 'KeyS', down: false }, { t: 700, key: 'KeyD', down: false }] },
};
async function film(o) {
  const R = await rig({ root: o.root, map: 'EARTH1_E_11E_11', draw: true, quality: o.quality || 'medium', size: [960, 540] }); fs.mkdirSync(o.dir, { recursive: true });
  try {
    await R.page.eval('(() => { const S = ' + JSON.stringify(o.set || {}) + '; for (const k in S) { const [a, b] = k.split("."); if (SF.CAM_FEEL) SF.CAM_FEEL[a][b] = S[k]; } })()');
    for (const what of o.what) for (const mode of o.modes) for (const view of o.views) { const id = [what, mode, view, o.name].join('_'), at = Array.from({ length: o.pictures || 60 }, (q, i) => Math.round((i - 1) * 1000 / 60)).filter((t) => t > 0), r = await R.film(Object.assign({ mode, view, hz: 60, ms: 1100, x: 118, y: 172, h: 20, up: 7, speed: 1200, hold: { speed: 1200 } }, FILM[what]), at, path.join(o.dir, id)); console.log(id, r.files.length, 'pictures'); }
  } finally { if (R.errors.length) console.log('ERRORS on the page:', R.errors.slice(0, 5)); await R.close(); }
}
module.exports = { rig, seat, film, FILM, latency, evenness, compare, tremble, unevenTimes, unpack, printLatency, printEven, V, DEG, EVEN, ROW, MODES, VIEWS };

if (require.main === module) (async () => {
  const a = process.argv.slice(2), at = (k) => { const i = a.indexOf(k); return i < 0 ? null : a[i + 1]; }, root = at('--root') ? path.resolve(at('--root')) : ROOT, all = !a.includes('--latency') && !a.includes('--even'), res = {}; const jobs = [], bad = [];
  if (at('--film')) { const l = (k, d) => (at(k) ? at(k).split(',') : d); await film({ root, dir: path.resolve(at('--film')), name: at('--name') || 'now', what: l('--what', ['turn']), modes: l('--mode', ['modern']), views: l('--view', ['chase']), set: Object.fromEntries(l('--set', []).map((q) => { const [k, v] = q.split('='); return [k, JSON.parse(v)]; })) }); process.exit(0); }
  if (all || a.includes('--latency')) for (const mode of MODES) jobs.push(async () => { const R = await rig({ root }); try { res[mode] = await latency(R, { modes: [mode] }); } finally { bad.push(...R.errors); await R.close(); } });
  if (all || a.includes('--even')) for (const map of ['ACADEMY1_BLNKBLNK', 'EARTH1_E_11E_11']) for (const mode of ['classic', 'modern']) jobs.push(async () => { const R = await rig({ root, map }); R.map = map; try { (res.even = res.even || {})[mode + map] = await evenness(R, { modes: [mode] }); } finally { bad.push(...R.errors); await R.close(); } });
  let done = false; process.on('exit', () => { if (!done) { console.log('a page went away before it was finished (left: ' + jobs.length + ')'); process.exitCode = 1; } });
  await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); })); done = true; console.log(root === ROOT ? 'this copy' : root);
  if (res.modern) printLatency(MODES.flatMap((m) => res[m])); if (res.even) printEven(Object.keys(res.even).sort().flatMap((k) => res.even[k]));
  if (at('--json')) fs.writeFileSync(at('--json'), JSON.stringify(res)); if (bad.length) { console.log('ERRORS on the page:', bad.slice(0, 5)); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
