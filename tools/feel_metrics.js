// tools/feel_metrics.js — how the steering feels, in numbers (T-050). Called by `node tools/gameplay_metrics.js --feel`.
// A flat map, the speed held, keys and mouse through the page's own classes in the page's own order: SF.PlayerControls,
// SF.MouseFlight, SF.Steer, SF.FlightAssist, then ship_control. tests/steer_test.js uses the same rig.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const JS = ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction', 'sf_crystals', 'sf_player', 'sf_controls', 'sf_steer', 'sf_assist'];
const DEG = 180 / Math.PI, MODES = ['original', 'classic', 'modern'];

function boot() {
  const ctx = { console, Math, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float32Array, Map, Set, Buffer, atob: (b) => Buffer.from(b, 'base64').toString('binary') };
  ctx.window = ctx.globalThis = ctx; vm.createContext(ctx);
  for (const f of JS) vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo/js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  ctx.SF.flightOptions.steadyNose = true;
  return ctx.SF;
}
const flat = (SF) => new SF.World({ name: 'flat', graphics: 'EARTH', H_MAP: Buffer.alloc(65536, 17).toString('base64'), P_MAP: Buffer.alloc(16384).toString('base64'), S_MAP: Buffer.alloc(65536, 8).toString('base64') });

// o: { mode, speed (held; 0: free), ticks, keys(i) -> [codes], mouse, move(i, mouse), perf, start(ship) }. Returns one row a tick
function fly(SF, o) {
  SF.applyGameplayPreset(o.mode); if (o.soft != null) SF.steerOptions.steerSoft = o.soft;
  const s = new SF.Ship(flat(SF), o.perf || SF.resetPerformance()), c = new SF.PlayerControls(), m = new SF.MouseFlight(), a = new SF.FlightAssist(), st = new SF.Steer(); s.spawn(128, 128, 45);
  c.invertPitch = !!o.invert; if (o.speed) s.speed = o.speed; if (o.start) o.start(s); s.savePrev(); st.reset(s);
  let down = []; const input = { isDown: (k) => down.indexOf(k) >= 0 }, pad = o.pad || { stick: false }, rows = [], rad = (r) => SF.rotDelta(r & SF.ROT_LIMIT) / SF.ROT * 360;
  if (o.mouse || o.move) m.engage(s, true);
  const B0 = SF.shipBasis(SF.rotToRad(s.x_rot), SF.rotToRad(s.y_rot), SF.rotToRad(s.z_rot), {}); let nose = [B0.fx, B0.fy, B0.fz], h0 = s.x_rot;
  for (let i = 0; i < o.ticks; i++) {
    down = o.keys ? o.keys(i) || [] : []; if (o.speed) s.speed = o.speed; s.z = 45; if (o.move) o.move(i, m); if (o.stick) Object.assign(pad, { stick: true }, o.stick(i));
    c.update(input); m.update(c, input, s); st.update(c, input, s, { mouse: m, pad }); a.update(c, input, s, null, { mouse: m, pad });
    s.tick(c);
    const B = SF.shipBasis(SF.rotToRad(s.x_rot), SF.rotToRad(s.y_rot), SF.rotToRad(s.z_rot), {}), n = [B.fx, B.fy, B.fz], A = SF.aimVector(m.h, m.p, {});
    const ang = (u, v) => Math.acos(Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])) * DEG;
    rows.push({ t: (i + 1) / 25, bank: -rad(s.z_rot), pitch: rad(s.y_rot), course: rad(s.x_rot - h0), rate: ang(nose, n) * 25, off: m.on ? ang(n, [A.x, A.y, A.z]) : 0, x: c.x, y: c.y, z: c.z, speed: s.speed, ship: s });
    nose = n;
  }
  for (let i = 1; i < rows.length; i++) { rows[i].turn = SF.rotDelta(Math.round((rows[i].course - rows[i - 1].course) / 360 * SF.ROT) & SF.ROT_LIMIT) / SF.ROT * 360 * 25; rows[i].roll = SF.rotDelta(Math.round((rows[i].bank - rows[i - 1].bank) / 360 * SF.ROT) & SF.ROT_LIMIT) / SF.ROT * 360 * 25; }
  rows[0].turn = rows[0].roll = 0;
  return rows;
}
const max = (r, f) => r.reduce((a, q) => Math.max(a, f(q)), -1e9), min = (r, f) => -max(r, (q) => -f(q));
const jump = (r, k) => { let j = 0; for (let i = 1; i < r.length; i++) j = Math.max(j, Math.abs(r[i][k] - r[i - 1][k])); return j; };
const since = (r, from, f) => { for (let i = r.length - 1; i >= from; i--) if (!f(r[i])) return (i + 1 - from) / 25; return 0; };      // when it is true for good

function measure(SF, mode, speed, perf, soft) {
  const base = { mode, speed, perf, soft }, out = {};
  // D held for 2 s, then released
  let r = fly(SF, Object.assign({ ticks: 125, keys: (i) => (i < 50 ? ['KeyD'] : []) }, base)); const H = r.slice(0, 50), R = r.slice(50), top = H[49].bank;
  out.hold = { bankAt06: H[14].bank, bankEnd: top, over: max(H, (q) => Math.abs(q.bank)) > 90, reach: since(H, 0, (q) => Math.abs(q.bank - top) < 3), roll: max(H, (q) => Math.abs(q.roll)), turn: H[49].turn, early: H[12].turn, middle: H[24].turn, step: jump(H.slice(12), 'turn'), turnMin: min(H.slice(15), (q) => q.turn), turnMax: max(H, (q) => q.turn), pitch: max(r, (q) => Math.abs(q.pitch)) };
  out.free = { level: since(r, 50, (q) => Math.abs(q.bank) < 2), past: -min(R, (q) => q.bank * Math.sign(top || 1)), more: r[124].course - r[49].course };
  // D tapped, 3 ticks
  r = fly(SF, Object.assign({ ticks: 100, keys: (i) => (i < 3 ? ['KeyD'] : []) }, base)); out.tap = { bank: max(r, (q) => q.bank), course: r[99].course, level: since(r, 3, (q) => Math.abs(q.bank) < 1), end: r[99].bank };
  // W held 1 s, then released
  r = fly(SF, Object.assign({ ticks: 75, keys: (i) => (i < 25 ? ['KeyW'] : []) }, base)); out.nose = { rate: max(r, (q) => q.rate), at: r[24].pitch, end: r[74].pitch, jump: jump(r, 'rate') };
  // the mouse, 300 pixels to the right within one tick; then a slow circle
  r = fly(SF, Object.assign({ ticks: 75, move: (i, m) => { if (i === 0) { m.move(150, 0, false); m.move(150, 0, false); } } }, base));
  out.jerk = { max: max(r, (q) => q.rate), jump: Math.max(r[0].rate, jump(r, 'rate')), there: since(r, 0, (q) => q.off < 1.5), past: max(r, (q) => q.course) - r[74].course, bank: max(r, (q) => Math.abs(q.bank)) };
  // the mouse and D together: the aim keeps its place, the turn is the sum
  r = fly(SF, Object.assign({ ticks: 75, keys: (i) => (i < 50 ? ['KeyD'] : []), move: (i, m) => { if (i === 10) m.move(100, 0, false); } }, base)); out.both = { course: r[74].course, off: r[74].off, bank: max(r, (q) => Math.abs(q.bank)), jump: jump(r, 'rate') };
  return out;
}

function report(speeds) {
  const SF = boot(), f = (v, d) => (v == null ? '-' : v.toFixed(d == null ? 0 : d));
  for (const speed of speeds || [1200, 2560]) {
    console.log('\nspeed ' + speed + ' (control 0)' + ' '.repeat(26) + MODES.map((m) => m.toUpperCase().padStart(12)).join(''));
    const M = MODES.map((m) => measure(SF, m, speed)), line = (name, g) => console.log('  ' + name.padEnd(48) + M.map((m) => String(g(m)).padStart(12)).join(''));
    line('D held 2 s: bank after 0.6 s', (m) => f(m.hold.bankAt06) + '°'); line('  bank after 2 s', (m) => (m.hold.over ? 'rolls over' : f(m.hold.bankEnd) + '°')); line('  steady after', (m) => (m.hold.over ? '-' : f(m.hold.reach, 2) + ' s'));
    line('  fastest roll', (m) => f(m.hold.roll) + '°/s'); line('  turn after half a second', (m) => f(m.hold.early) + '°/s'); line('  turn after 2 s (a held turn tightens)', (m) => f(m.hold.turn) + '°/s'); line('  climb angle leaves its place by', (m) => f(m.hold.pitch, 1) + '°');
    line('released: level after', (m) => (m.free.level > 2.9 ? 'never' : f(m.free.level, 2) + ' s')); line('  past level by', (m) => (m.hold.over ? '-' : f(Math.max(0, m.free.past), 1) + '°')); line('  turns on by', (m) => f(m.free.more) + '°');
    line('D tapped 0.12 s: bank, change of course', (m) => f(m.tap.bank) + '°, ' + f(m.tap.course, 1) + '°'); line('  level after', (m) => (Math.abs(m.tap.end) > 1 ? 'never' : f(m.tap.level, 2) + ' s'));
    line('W held 1 s: fastest, biggest step', (m) => f(m.nose.rate) + ', ' + f(m.nose.jump) + '°/s'); line('  nose at the end, 2 s later', (m) => f(m.nose.at) + '°, ' + f(m.nose.end) + '°');
    line('mouse jerk 33°: fastest', (m) => f(m.jerk.max) + '°/s'); line('  biggest step between two ticks', (m) => f(m.jerk.jump) + '°/s'); line('  there after', (m) => f(m.jerk.there, 2) + ' s'); line('  past the aim by, bank', (m) => f(m.jerk.past, 1) + '°, ' + f(m.jerk.bank) + '°');
    line('mouse and D: course, aim off at the end', (m) => f(m.both.course) + '°, ' + f(m.both.off, 1) + '°'); line('  biggest step', (m) => f(m.both.jump) + '°/s');
  }
  console.log('\ncontrol level 0, 3, 7 at speed 1200: turn with D held, mouse jerk there after');
  for (const m of MODES) console.log('  ' + m.toUpperCase().padEnd(12) + [0, 3, 7].map((l) => { const q = measure(SF, m, 1200, { engine: 0, control: l, shields: 2, weapons: [2, 10, 10, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0] }); return f(q.hold.turn) + '°/s ' + f(q.jerk.there, 2) + ' s'; }).join('   '));
}
module.exports = { boot, flat, fly, measure, report, MODES };
if (require.main === module) report(process.argv.slice(2).map(Number).filter(Boolean).length ? process.argv.slice(2).map(Number).filter(Boolean) : null);
