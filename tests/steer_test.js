// node tests/steer_test.js — the smooth steering (demo/js/sf_steer.js; T-050): held, tapped and released keys, the soft mouse, both
// together, the gamepad's stick, loops and rolls by hand, and that ORIGINAL 1995 never hears of it. The numbers are the targets
// the run was planned with; `node tools/gameplay_metrics.js --feel` prints them all.
'use strict';
const fs = require('fs'), path = require('path'), F = require('../tools/feel_metrics.js');
let passes = 0, fails = 0;
function ok(c, what) { if (c) passes++; else { fails++; console.log('FAIL', what); } }
const SF = F.boot(), n = (v, d) => v.toFixed(d == null ? 0 : d), jump = (r, k) => { let j = 0; for (let i = 1; i < r.length; i++) j = Math.max(j, Math.abs(r[i][k] - r[i - 1][k])); return j; };
const max = (r, f) => Math.max(...r.map(f));

// ---- the targets, slow and fast, weak and strong ship
for (const speed of [400, 1200, 2560, 3800]) for (const control of [0, 4, 7]) {
  const perf = { engine: 0, control, shields: 2, weapons: [2, 10, 10, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0] }, at = ' (speed ' + speed + ', control ' + control + ')';
  const M = F.measure(SF, 'modern', speed, perf), C = F.measure(SF, 'classic', speed, perf);
  ok(M.hold.bankEnd > 55 && M.hold.bankEnd < 69 && M.hold.bankAt06 > 48 && M.hold.bankAt06 < 62 && M.hold.reach < 1.4, 'MODERN, D held: 55 to 60 degrees after about 0.6 s, a little deeper as the turn tightens ' + n(M.hold.bankAt06) + ' ' + n(M.hold.bankEnd) + ' ' + n(M.hold.reach, 2) + at);
  // a turn that is held gets tighter after half a second, up to one and a half times (or 100 degrees a second), softly: a ship that turns evenly for ever never gets an enemy out of the inside of its circle
  // (tools/feel_fly.js, 12 fights with keys: 0.5 -> 3.0 down a minute). Until then it is the even turn one aims with
  for (const [name, Q, low, high, by] of [['MODERN', M, 34, 101, 1.62], ['CLASSIC', C, 28, 76, 1.85]]) ok(Q.hold.early > low && Q.hold.turn > Q.hold.early * 1.08 && Q.hold.turn < Math.min(high, Q.hold.early * by) && Q.hold.step < 3.6, name + ': the turn stands after half a second and tightens softly while D is held ' + [Q.hold.early, Q.hold.middle, Q.hold.turn].map((v) => n(v)).join(' ') + ', ' + n(Q.hold.step, 1) + ' between two ticks' + at);
  ok(M.hold.pitch < 3, 'MODERN: the climb angle stays in a turn ' + n(M.hold.pitch, 1) + at);
  ok(M.free.level <= 0.85 && M.free.past < 2, 'MODERN, released: level in 0.8 s, not past it ' + n(M.free.level, 2) + ' ' + n(M.free.past, 1) + at);
  ok(M.tap.course > 1.5 && M.tap.course < 6 && Math.abs(M.tap.end) < 0.5, 'MODERN, D tapped: a small change of course, level again ' + n(M.tap.course, 1) + at);
  ok(!C.hold.over && C.hold.bankEnd > 55 && C.hold.bankEnd < 72 && C.hold.roll < 190, 'CLASSIC, D held: leans to its limit, never over ' + n(C.hold.bankEnd) + ', ' + n(C.hold.roll) + '/s' + at);
  // (31 degrees a second by the lean, as ship_control does it, and up to 16 by the little rudder that goes with the bank keys since 2026-12-22; half of the lean's turn comes with the key, half with the lean)
  ok(C.hold.early > 28 && C.hold.early < 49, 'CLASSIC: the lean makes the turn, a little rudder helps ' + n(C.hold.early) + at);
  ok(C.free.level > M.free.level && C.free.level < 2.2 && C.free.past < 2, 'CLASSIC, released: a calm way back ' + n(C.free.level, 2) + at);
  for (const [name, Q, slow] of [['MODERN', M, 1], ['CLASSIC', C, 1.35]]) {
    ok(Q.jerk.max < 112 && (speed !== 1200 || control || Q.jerk.max <= 100), name + ', mouse jerk: never above about 100 a second ' + n(Q.jerk.max) + at);
    // the way from the key to the picture was asked to be short, so the rate may change by what the path's own limit allows in one tick (1000 and 640
    // degrees / s^2 with some of the hand's motion on top); that the picture has no corner there is what tests/view_test.js looks at
    const most = name === 'MODERN' ? 42 : 33; ok(Q.jerk.jump <= most && Q.both.jump <= most && Q.nose.jump <= most, name + ': no jump between two ticks ' + [Q.jerk.jump, Q.both.jump, Q.nose.jump].map((v) => n(v)).join(' ') + at);
    ok(Q.jerk.there >= 0.35 && Q.jerk.there <= slow && Q.jerk.past < 1, name + ', mouse jerk: there in time, not past it ' + n(Q.jerk.there, 2) + ' ' + n(Q.jerk.past, 1) + at);
    ok(Q.both.off < 1 && Q.both.bank < 70, name + ', keys and mouse together add up ' + n(Q.both.off, 2) + at);
  }
}
// ---- the aim held far from the nose: MODERN goes for it at one rate, CLASSIC gets quicker after a while, and a jerk of the hand never feels it
for (const [mode, low, high] of [['modern', 0.97, 1.03], ['classic', 1.2, 1.4]]) { const r = F.fly(SF, { mode, speed: 1200, ticks: 80, mouse: true, move: (i, m) => { m.h += Math.PI / 180 * 5; } }), a = r[14].rate, b = r[70].rate; ok(b / a > low && b / a < high && jump(r.slice(14), 'rate') < 4, mode + ': the aim far to the side for three seconds: ' + n(a) + ', then ' + n(b) + ' degrees / s'); }
// ---- keys and mouse add up: the mouse's share of the course is the same with D held and without
for (const mode of ['classic', 'modern']) {
  const keys = (i) => (i < 40 ? ['KeyD'] : []), move = (i, m) => { if (i === 8) m.move(120, 0, false); }, end = (o) => { const r = F.fly(SF, Object.assign({ mode, speed: 1200, ticks: 120, mouse: true }, o)); return r[119].course; };
  const k = end({ keys }), m = end({ move }), b = end({ keys, move }); ok(Math.abs(k + m - b) < 3 && k > 20 && m > 10, mode + ': D ' + n(k) + ' + mouse ' + n(m) + ' = both ' + n(b));
  // W and S are nose down and up, with the mouse and without it; PITCH TURNED ROUND swaps them
  for (const mouse of [false, true]) for (const invert of [false, true]) { const p = F.fly(SF, { mode, speed: 1200, ticks: 40, mouse, invert, keys: () => ['KeyW'] })[39].pitch; ok(invert ? p > 15 : p < -15, mode + (mouse ? ', mouse' : '') + (invert ? ', turned round' : '') + ': W ' + n(p)); }
}
// ---- the nose keeps the climb angle of a dive or a climb through a whole turn (MODERN)
for (const deg of [-30, 25]) { const r = F.fly(SF, { mode: 'modern', speed: 1500, ticks: 150, start: (s) => { s.y_rot = Math.round(deg / 360 * SF.ROT) & SF.ROT_LIMIT; }, keys: (i) => (i < 110 ? ['KeyA'] : []) }); ok(max(r, (q) => Math.abs(q.pitch - deg)) < 3 && r[109].course !== 0, 'MODERN: ' + deg + ' degrees stay in the turn (' + n(max(r, (q) => Math.abs(q.pitch - deg)), 2) + ')'); }
// ---- never upside down by A or D or by W and S in MODERN; CLASSIC loops as the 3DO did and comes upright when S is let go
{
  let r = F.fly(SF, { mode: 'modern', speed: 1500, ticks: 400, keys: (i) => (i < 300 ? ['KeyS', i & 64 ? 'KeyA' : 'KeyD'] : []) }); ok(max(r, (q) => Math.abs(q.bank)) < 70 && max(r, (q) => q.pitch) < 81, 'MODERN never goes over');
  r = F.fly(SF, { mode: 'classic', speed: 1200, ticks: 300, keys: (i) => (i < 80 ? ['KeyS'] : []) }); ok(max(r, (q) => Math.abs(q.bank)) > 170 && jump(r.slice(20, 78), 'rate') < 2, 'CLASSIC: S held flies an even loop'); ok(Math.abs(r[299].bank) < 2, 'and rolls upright when it is let go');
  // bank and rudder to one side: a roll by hand that keeps the course
  for (const mode of ['classic', 'modern']) { r = F.fly(SF, { mode, speed: 1200, ticks: 150, keys: (i) => (i < 60 ? ['KeyA', 'KeyQ'] : []) }); ok(max(r, (q) => Math.abs(q.bank)) > 170 && Math.abs(r[149].bank) < 2 && max(r, (q) => Math.abs(q.course)) < 2, mode + ': A with Q rolls right over and comes back level, on course'); }
}
// ---- the stick of a gamepad: the same feel, half a stick is half a lean
for (const mode of ['classic', 'modern']) {
  const full = F.fly(SF, { mode, speed: 1200, ticks: 60, stick: () => ({ sx: 1, sy: 0 }) }), half = F.fly(SF, { mode, speed: 1200, ticks: 60, stick: () => ({ sx: 0.5, sy: 0 }) }), key = F.fly(SF, { mode, speed: 1200, ticks: 60, keys: () => ['KeyD'] }), lean = SF.STEER_FEEL[mode].lean * 180 / Math.PI;
  ok(Math.abs(full[59].bank - key[59].bank) < 0.5 && Math.abs(full[59].turn - key[59].turn) < 1 && Math.abs(half[59].bank - lean / 2) < 2 && Math.abs(half[59].turn / half[30].turn - 1) < 0.03, mode + ': the full stick is the key ' + n(full[59].bank) + ', half of it is half the lean and stays an even turn ' + n(half[59].bank));
  ok(F.fly(SF, { mode, speed: 1200, ticks: 40, stick: () => ({ sx: 0, sy: 1 }) })[39].pitch > 15, mode + ': stick pulled back climbs');
}
// ---- fire, look-around and weapon change leave the course alone
for (const mode of ['classic', 'modern']) {
  const run = (busy) => { const r = F.fly(SF, { mode, speed: 1200, ticks: 80, move: (i, m) => { if (i === 2) m.move(90, -40, false); if (busy) { m.left = i > 5; if (i === 6) m.wheel = 1; m.right = i > 8 && i < 40; if (m.right) m.move(30, 20, false); } } }); return r.map((q) => [q.x, q.y, q.z, q.course].join()).join(';'); };
  ok(run(false) === run(true), mode + ': fire, wheel and right button do not touch the course');
}
// ---- softness: less is quicker, more is calmer
{ const t = [0, 50, 100].map((s) => F.measure(SF, 'modern', 1200, null, s)); ok(t[0].jerk.there < t[1].jerk.there && t[1].jerk.there < t[2].jerk.there && t[0].hold.bankAt06 > t[2].hold.bankAt06, 'STEERING SOFTNESS works (' + t.map((q) => n(q.jerk.there, 2)).join(' ') + ')'); SF.steerOptions.steerSoft = 50; }
// ---- a hit's jolt fades, nothing swings up
{ let s0; const r = F.fly(SF, { mode: 'modern', speed: 1200, ticks: 120, start: (s) => { s0 = s; }, keys: (i) => { if (i === 20) s0.z_roller = 40000; return []; } }); ok(max(r, (q) => Math.abs(q.bank)) > 10 && Math.abs(r[70].bank) < 1 && Math.abs(r[119].course) < 8, 'a jolt rolls the ship and fades (' + n(max(r, (q) => Math.abs(q.bank))) + ')'); }
// ---- ORIGINAL 1995: the module writes nothing; the ship only moves by ship_control in every mode
{
  SF.applyGameplayPreset('original'); const s = new SF.Ship(F.flat(SF), SF.resetPerformance()), c = new SF.PlayerControls(), st = new SF.Steer(), down = ['KeyD', 'KeyS'], input = { isDown: (k) => down.includes(k) }; let same = 0, still = 0; s.spawn(128, 128, 40);
  const d = new SF.PlayerControls(); for (let i = 0; i < 100; i++) { c.update(input); d.update(input); st.update(c, input, s, { mouse: { on: i > 50, align() {} }, pad: { stick: true, sx: 1, sy: 1 } }); if (c.x === d.x && c.y === d.y && c.z === d.z) same++; s.tick(c); } ok(same === 100, 'ORIGINAL 1995: not one input is touched');
  for (const mode of ['classic', 'modern']) { SF.applyGameplayPreset(mode); for (let i = 0; i < 50; i++) { const b = [s.x, s.y, s.z, s.x_rot, s.y_rot, s.z_rot, s.speed, s.x_dir].join(); st.update(c, input, s, { mouse: null, pad: null }); if (b === [s.x, s.y, s.z, s.x_rot, s.y_rot, s.z_rot, s.speed, s.x_dir].join() && [c.x, c.y, c.z].every((v) => Number.isInteger(v) && Math.abs(v) <= 1024)) still++; s.tick(c); } }
  ok(still === 100, 'the steering writes only whole pad values within 1024');
  ok(!/SF\.rng|Math\.random/.test(fs.readFileSync(path.join(__dirname, '../demo/js/sf_steer.js'), 'utf8')), 'and draws no random number');
}
console.log(passes + ' passed, ' + fails + ' failed'); if (fails) process.exit(1);
