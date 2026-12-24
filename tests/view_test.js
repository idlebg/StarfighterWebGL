// node tests/view_test.js — what the player sees of his ship (sf_steer.js, sf_camera.js, sf_view.js): how soon the picture answers a key or the
// mouse, how evenly it moves at any picture rate, and that no change (a hit, a pause, a new ship, eyes on a target, a loop, FREE flight) is a jump.
// The page's own loop and classes without a browser (tools/feel_frames.js); the same on the real page: node tools/feel_page.js
'use strict';
const V = require('../tools/feel_frames.js'), SF = V.boot(), T3 = SF.THREE;
let passes = 0, fails = 0; const ok = (c, what) => { if (c) passes++; else { fails++; console.log('FAIL', what); } }, n = (v, d) => (v == null ? '-' : v.toFixed(d == null ? 1 : d));
const MODES = ['classic', 'modern'], VIEWS = ['chase', 'cockpit'], top = (r, k) => Math.max(...V.rates(r, k).map((v) => Math.hypot(...v))), last = (r) => r[r.length - 1];

// ---- 1. the way from the hand to the picture, ms, over eight moments between two ticks (it counts the wait for the next picture, 8 ms at 60 a second)
const first = (o, ev, k, by) => { let sum = 0; for (let i = 0; i < 8; i++) { const te = 42 + i * 5, f = V.flight(SF, o); ev(f, te); const r = f.run({ hz: 60, ms: 700, phase: (i * 7.3) % 16.6 }), b = r.filter((q) => q.t <= te).pop() || r[0], q = r.find((q) => q.t > te && (by === 'nose' ? V.nose(b[k], q[k]) : V.Q.angle(b[k], q[k])) > 0.25); if (!q) return 999; sum += q.t - te; } return sum / 8; };
// what it was before this run, for the reader: MODERN from behind D 43 | 105, W 61 | 97, mouse 53 | 80; ORIGINAL D 61 | 170 (tools/feel_page.js)
// the ship answers first, the world follows it softly: a camera that starts with the key itself is a kick (2026-12-22: 10 and 19 degrees a second in the first two pictures)
const LIMIT = { modern: { chase: [30, 62, 66, 54, 12, 30], cockpit: [30, 44, 56, 54, 12, 30] }, classic: { chase: [32, 88, 66, 56, 12, 30], cockpit: [32, 50, 56, 56, 12, 30] } };
for (const mode of MODES) for (const view of VIEWS) {
  const o = { mode, view }, m = { mode, view, mouse: true }, D = (f, t) => f.key(t, 'KeyD', true), W = (f, t) => f.key(t, 'KeyW', true), M = (f, t) => f.move(t, 36), L = LIMIT[mode][view];
  const got = [first(o, D, 'q'), first(o, D, 'cq'), first(o, W, 'cq'), first(o, W, 'q'), first(m, M, 'cq'), first(m, M, 'q', 'nose')];
  ok(got.every((v, i) => v <= L[i]) && got[0] < got[1], mode + ' ' + view + ': soon in the picture, the ship first: D ship, view ' + n(got[0], 0) + ', ' + n(got[1], 0) + '; W view, nose ' + n(got[2], 0) + ', ' + n(got[3], 0) + '; mouse view, nose ' + n(got[4], 0) + ', ' + n(got[5], 0));
}
// a key counts from its own moment and for as long as it was down, whatever the ticks do: a tap of 60 ms is the same tap at every moment
for (const mode of MODES) { const c = []; for (let i = 0; i < 6; i++) { const t = 50 + i * 7; c.push(last(V.flight(SF, { mode }).key(t, 'KeyD', true).key(t + 60, 'KeyD', false).run({ hz: 60, ms: 1600 })).sH); } ok(Math.max(...c) - Math.min(...c) < 0.12 && c[0] > 0.3 && c[0] < 3.5, mode + ': a tap of 60 ms turns by ' + n(Math.min(...c), 2) + ' to ' + n(Math.max(...c), 2)); }

// ---- 2. evenly: the same flight at other picture rates and at uneven times is the same flight, and nothing beats with the 25 ticks
// (the mouse's steps are spread over the time since the last picture, so a slow picture may put them a little elsewhere: 0.35 degrees)
const RATES = [[{ hz: 60 }, 1], [{ hz: 120 }, 1], [{ hz: 144 }, 1], [{ hz: 165 }, 1], [{ dts: V.uneven(1800) }, 1.6]];
const FLIGHTS = {
  'a turn': [{}, (f) => f.key(100, 'KeyD', true).key(900, 'KeyD', false)], 'up and down': [{}, (f) => f.key(100, 'KeyW', true).key(700, 'KeyW', false).key(700, 'KeyS', true).key(1300, 'KeyS', false)],
  'other side': [{}, (f) => f.key(100, 'KeyA', true).key(700, 'KeyA', false).key(700, 'KeyD', true)], 'D and mouse': [{ mouse: true }, (f) => { f.key(100, 'KeyD', true).key(900, 'KeyD', false); for (let i = 0; i < 400; i++) f.move(200 + i * 2, 0.6 * Math.sin(i / 90), 0.4); }],
  'full speed': [{ speed: 3600 }, (f) => f.key(100, 'KeyA', true).key(100, 'KeyS', true).key(800, 'KeyA', false).key(900, 'KeyS', false)],
};
// (g: whoever turns faster starts and stops by more degrees; the limits were set at 52 degrees a second. PACE: what D alone turns when these flights let go of it; a held turn gets tighter)
const PACE = {}; for (const mode of MODES) { const r = V.flight(SF, { mode }).key(100, 'KeyD', true).run({ hz: 60, ms: 900 }); PACE[mode] = V.nose(r[r.length - 1].q, r[r.length - 4].q) / 3 * 60; }
for (const mode of MODES) for (const view of VIEWS) for (const name in FLIGHTS) {
  const [o, ev] = FLIGHTS[name], go = (r) => { const f = V.flight(SF, Object.assign({ mode, view }, o)); ev(f); return f.run(Object.assign({ ms: 1800 }, r)); }, ref = go({ hz: 1000, ms: 1900 }), hard = /up|other/.test(name) ? 1.4 : 1, g = Math.max(1, PACE.modern / 52); let bad = null, worst = 0, off = 0;
  for (const [r, k] of RATES) { const rows = go(r), t = V.tremble(rows, 'cq'), a = V.away(rows, ref); worst = Math.max(worst, t.top / k); off = Math.max(off, a.ship, a.cam); if (t.top > (view === 'chase' ? 2.6 : 4.5) * k * hard * g || t.rms > (view === 'chase' ? 0.45 : 0.8) * k * hard * g || a.ship > (o.mouse ? 0.35 : 0.06) || a.cam > 0.45 || a.place > 0.03) bad = [r.hz || 'uneven', n(t.top), n(t.rms, 2), n(a.ship, 2), n(a.cam, 2), n(a.place, 3)].join(' '); }
  ok(!bad, mode + ' ' + view + ', ' + name + ': even at every picture rate (worst ' + n(worst) + ' degrees / s, ' + n(off, 2) + ' off) ' + (bad || ''));
}

// ---- 3. the way back: a key let go stops the picture soon and it does not swing back
for (const mode of MODES) for (const view of VIEWS) for (const [key, i] of [['KeyW', 'P'], ['KeyD', 'H']]) {
  if (mode === 'classic' && key === 'KeyD') continue;      // (there the lean turns the ship, and it takes its time to come level)
  const r = V.flight(SF, { mode, view }).key(50, key, true).key(850, key, false).run({ hz: 60, ms: 3000 }), at = r.find((q) => q.t > 850), e = last(r), s = r.filter((q) => q.t > 1050); const after = Math.abs(e['s' + i] - at['s' + i]), back = Math.max(...r.filter((q) => q.t > 850).map((q) => (q['c' + i] - e['c' + i]) * Math.sign(e['c' + i])));
  const F = SF.STEER_FEEL[mode], ms = after / ((key === 'KeyD' ? F.turn : F.climb) * V.DEG) * 1000;      // (as long as it takes the rate to die away)
  ok(ms < 72, mode + ' ' + view + ', ' + key + ' let go: the nose goes on by ' + n(after) + ' degrees, ' + n(ms, 0) + ' ms of its turn'); ok(back < 0.5, '  and the view does not swing back: ' + n(back, 2)); ok(Math.max(...s.map((q) => Math.abs(q['s' + i] - e['s' + i]))) < 0.6, '  after 0.2 s the nose stands still');
}

// ---- 4. nothing is a jump
for (const mode of MODES) for (const view of VIEWS) {
  const at = mode + ' ' + view + ': ';
  // a hit turns and rolls the ship within one tick: in the picture it melts, and ship and path are one again
  let k0 = null; const hit = V.flight(SF, { mode, view, before: (k, f) => { if (k === 24) { k0 = f; f.ship.x_rot = (f.ship.x_rot + 14000) & SF.ROT_LIMIT; f.ship.y_rot = (f.ship.y_rot - 9000) & SF.ROT_LIMIT; f.ship.z_rot = (f.ship.z_rot + 60000) & SF.ROT_LIMIT; } } }).key(50, 'KeyD', true).run({ hz: 60, ms: 1500 }), t = V.tremble(hit, 'q');
  ok(k0 && t.top < 60 && last(hit).off < 0.02, at + 'a hit melts (' + n(t.top) + ' degrees / s)');
  // a pause in the middle of a turn: the picture stands still and goes on from the very same place
  const p = V.flight(SF, { mode, view }).key(50, 'KeyD', true).at(700, (f) => { f.paused = true; }).at(1200, (f) => { f.paused = false; }).run({ hz: 60, ms: 1800 }), s = p.filter((q) => q.t > 720 && q.t < 1195), a = p.filter((q) => q.t > 1199.9), dt = (a[1].t - a[0].t) / 1000, v = V.Q.angle(a[0].cq, a[1].cq) / dt;
  ok(s.every((q) => q.x === s[0].x && q.z === s[0].z && V.Q.angle(q.cq, s[0].cq) < 1e-3), at + 'a pause stands still'); ok(V.Q.angle(last(s).cq, a[0].cq) / dt < v * 1.6 + 5, at + 'and goes on without a jump');
  // looking round with the right button and back
  const l = V.flight(SF, { mode, view, mouse: true }).at(100, (f) => { f.mouse.right = true; }); for (let i = 0; i < 400; i++) l.move(110 + i, 1.2, 0.2); l.at(700, (f) => { f.mouse.right = false; }); const lr = l.run({ hz: 60, ms: 2200 }), tl = V.tremble(lr.filter((q) => q.t > 640), 'cq'); ok(Math.abs(lr.find((q) => q.t > 690).cH) > 55 && Math.abs(last(lr).cH) < 0.3 && tl.top < 45, at + 'the look round comes home softly (' + n(tl.top) + ')');
  // the steering is taken over (a docking) and given back
  const d = V.flight(SF, { mode, view }).at(500, (f) => { f.docking = true; }).at(900, (f) => { f.docking = false; }).key(1000, 'KeyD', true).run({ hz: 60, ms: 1600 }); ok(V.tremble(d, 'cq').top < 25, at + 'taken over and given back');
  // the keys take over from the mouse and give back
  const m = V.flight(SF, { mode, view, mouse: true }); for (let i = 0; i < 200; i++) m.move(60 + i * 2, 1, 0); m.key(500, 'KeyA', true).key(1000, 'KeyA', false); for (let i = 0; i < 200; i++) m.move(1050 + i * 2, 1, -0.4); const mr = m.run({ hz: 60, ms: 2400 }), e = last(mr); ok(V.tremble(mr, 'cq').top < 18 && Math.abs(e.aimh * V.DEG - e.sH) < 0.5, at + 'mouse, keys, mouse (' + n(V.tremble(mr, 'cq').top) + '), the nose ends on the aim');
}
for (const view of ['chase', 'cockpit']) { // a blow shakes the picture, it does not throw it: the shake swells within two or three pictures
  const f = V.flight(SF, { mode: 'modern', view }).at(300, (g) => g.chase.shake(1)), r = f.run({ hz: 144, ms: 1400 }); let step = 0, amp = 0; for (let i = 20; i < r.length; i++) { step = Math.max(step, V.Q.angle(r[i - 1].cq, r[i].cq)); amp = Math.max(amp, V.Q.angle(r[10].cq, r[i].cq)); }
  ok(step < 0.7 && amp > (view === 'chase' ? 1.2 : 0.5) && V.Q.angle(r[10].cq, r[r.length - 1].cq) < 0.15, view + ', a blow: no picture turns by more than ' + n(step, 2) + ' degrees, it swings ' + n(amp, 2) + ' and ends');
}
{ // a new ship after a wreck, or a ship put somewhere else: the picture is there at once, no flight across the map
  const f = V.flight(SF, { mode: 'modern', before: (k, g) => { if (k === 20) { g.ship.x = 40; g.ship.y = 60; } } }), r = f.run({ hz: 60, ms: 900 }), far = r.map((q) => Math.hypot(q.cx - q.x, q.cy - q.y, q.cz - q.z)); ok(Math.max(...far) < 6.5 && f.pose.jumps === 2, 'a ship put somewhere else takes its camera along (' + n(Math.max(...far)) + ')');
}

// ---- 5. eyes on a target (SmoothCam.eye): softly there, it stays there while the ship turns, softly back; one that rushes past does not whip the picture
for (const mode of MODES) for (const view of VIEWS) {
  const at = (x, y, z, id) => ({ id, x: SF.sx(x), y: SF.sy(z), z: SF.sz(y) }), aim = (q, p) => { const f = V.Q.fwd(q.cq), d = [p.x - q.cx, p.y - q.cy, p.z - q.cz], l = Math.hypot(...d); return Math.acos(Math.min(1, (f[0] * d[0] + f[1] * d[1] + f[2] * d[2]) / l)) * V.DEG; }, tag = mode + ' ' + view + ', eyes: ';
  const p = at(153, 122, 50, 'a'), r = V.flight(SF, { mode, view, eye: (f, t) => (t > 100 && t < 1700 ? p : null) }).key(300, 'KeyA', true).key(1500, 'KeyA', false).run({ hz: 60, ms: 3500 }), on = r.filter((q) => q.t > 1000 && q.t < 1690);
  ok(r.find((q) => q.t > 900).eyes > 0.97 && Math.max(...on.map((q) => aim(q, p))) < 2.5, tag + 'on it after 0.8 s and it stays there in a turn (' + n(Math.max(...on.map((q) => aim(q, p)))) + ' degrees off)');
  ok(top(r, 'cq') < 330 && V.tremble(r, 'cq').top < 30, tag + 'softly there and back (' + n(top(r, 'cq'), 0) + ', ' + n(V.tremble(r, 'cq').top) + ')'); ok(last(r).eyes === 0 && Math.abs(last(r).cH - last(r).sH) < 1, tag + 'and the view is home again');
  const b = V.flight(SF, { mode, view, eye: (f, t) => (t > 100 ? at(129.2, 90 + t * 0.03, 45.3, 'a') : null) }).run({ hz: 60, ms: 2400 }); ok(top(b, 'cq') < 330, tag + 'a target that rushes past (' + n(top(b, 'cq'), 0) + ')');
  const c = V.flight(SF, { mode, view, eye: (f, t) => (t > 100 ? (t < 900 ? p : at(127, 150, 44, 'b')) : null) }).run({ hz: 60, ms: 2600 }); ok(top(c, 'cq') < 330 && V.tremble(c, 'cq').top < 30, tag + 'from one target to the next (' + n(V.tremble(c, 'cq').top) + ')');
}

// ---- 5b. looking behind (SmoothCam.back): a cut in the next picture, then the last bit of the turn, and it stands still; the ship flies on as if nothing were
for (const mode of MODES) for (const view of VIEWS) for (const side of [1, -1]) {
  const tag = mode + ' ' + view + ', behind: ', go = (on) => { const f = V.flight(SF, { mode, view }).key(100, 'KeyD', true).key(1500, 'KeyD', false); if (on) f.at(500, (g) => { g.chase.backSide = side; g.chase.back = true; }).at(1100, (g) => { g.chase.back = false; }); return f.run({ hz: 60, ms: 2400 }); }, r = go(true), o = go(false);
  const turned = r.map((q, i) => V.nose(o[i].cq, q.cq)), i0 = turned.findIndex((w) => w > 90), i1 = turned.findIndex((w, i) => i > i0 && w < 90), own = V.rates(o, 'cq'), v = V.rates(r, 'cq').map((w, i) => Math.abs(Math.hypot(...w) - Math.hypot(...own[i]))).filter((w, i) => i + 1 !== i0 && i + 1 !== i1);
  ok(r[i0].t < 517.1 && r[i1].t < 1117.1 && turned[i0 - 1] < 0.01 && turned[i0] > 158 && turned[i0 + 20] > 179 && turned[i1 - 1] > 179.8 && turned[i1] < 20 && turned[i1 + 20] < 1 && last(turned) < 0.01, tag + 'there in the next picture and back in the next (' + [turned[i0], turned[i0 + 20], turned[i1], turned[i1 + 20]].map((w) => n(w, 1)).join(' ') + ')');
  ok(Math.max(...v) < 240, tag + 'the rest of the turn is soft (' + n(Math.max(...v), 0) + ')'); ok(r.every((q, i) => V.Q.angle(q.q, o[i].q) < 1e-6 && q.x === o[i].x), tag + 'the ship flies on as if nothing were');
  if (view === 'chase') { const mid = r.slice(i0 + 20, i1), at = mid.map((q) => { const f = V.Q.fwd(q.cq), d = [q.x - q.cx, q.y - q.cy, q.z - q.cz], l = Math.hypot(...d); return Math.acos(Math.min(1, (f[0] * d[0] + f[1] * d[1] + f[2] * d[2]) / l)) * V.DEG; }); ok(Math.max(...at) < 20 && Math.min(...at) > 8, tag + 'the own ship stands below the middle, so who follows right behind is not hidden (' + n(Math.max(...at)) + ')'); }
}
{ const W = V.world(SF, (x, y) => (y < 118 ? Math.min(9, (118 - y) * 1.1) : 0)), f = V.flight(SF, { mode: 'modern', world: W, z: 2.5, speed: 1600 }).key(100, 'KeyS', true).at(300, (g) => { g.chase.back = true; }), r = f.run({ hz: 60, ms: 1600 }); ok(r.every((q) => q.cy > q.ground + 0.2), 'behind: with a hill before him the camera, which flies ahead now, stays out of the ground'); }
{ const f = V.flight(SF, { mode: 'original' }).at(300, (g) => { g.chase.back = true; }), r = f.run({ hz: 60, ms: 900 }); ok(V.nose(r[0].cq, last(r).cq) < 5, 'ORIGINAL: no view behind'); }

// ---- 6. over the top: CLASSIC loops, FREE flight without a horizon. The camera goes along and never spins
{ const r = V.flight(SF, { mode: 'classic' }).key(60, 'KeyS', true).key(5000, 'KeyS', false).run({ hz: 60, ms: 7000 }); ok(top(r, 'cq') < 215 && V.tremble(r, 'cq').top < 12, 'CLASSIC: the camera behind a loop turns no faster than the ship (' + n(top(r, 'cq'), 0) + ')'); ok(Math.abs(last(r).sR) < 1 && Math.abs(last(r).cR) < 1, '  and comes upright with it'); }
for (const mode of MODES) for (const view of VIEWS) {
  const tag = 'FREE ' + mode + ' ' + view + ', ', go = (o, ev, ms) => { const f = V.flight(SF, Object.assign({ mode, view, free: true }, o)); ev(f); return f.run({ hz: 60, ms }); };
  let r = go({}, (f) => f.key(60, 'KeyS', true), 9000), up = 0; for (let i = 1; i < r.length; i++) up += V.turn(r[i - 1].q, r[i].q)[1]; ok(up > 400 && top(r, 'cq') < 75 && V.tremble(r, 'cq').top < 9, tag + 'S held: loop after loop (' + n(up, 0) + ' degrees), evenly (' + n(top(r, 'cq'), 0) + ')');
  r = go({ mouse: true }, (f) => { for (let i = 0; i < 2500; i++) f.move(60 + i * 2, 0, -1.2); }, 6000); up = 0; for (let i = 1; i < r.length; i++) up += V.turn(r[i - 1].q, r[i].q)[1]; ok(up > 250 && top(r, 'cq') < 110 && V.tremble(r, 'cq').top < 12, tag + 'the mouse pulls right over (' + n(up, 0) + ')');
  r = go({ r: 180, p: 80 }, (f) => f.key(60, 'KeyS', true).key(1500, 'KeyD', true), 4000); ok(top(r, 'cq') < 200 && V.tremble(r, 'cq').top < 14, tag + 'upside down near the pole: no flip (' + n(top(r, 'cq'), 0) + ')');
  const roll = mode === 'modern' ? ['KeyQ'] : ['KeyA']; r = go({}, (f) => roll.forEach((k) => f.key(60, k, true).key(700, k, false)), 3000); const e = last(r), g = r[r.length - 40]; ok(Math.abs(e.sR) > 30 && Math.abs(e.sR - g.sR) < 0.1, tag + 'a roll stays where it was let go (' + n(e.sR, 0) + ')');
  r = go({ pad: { stick: true, sx: 0, sy: 1, lookX: 0, lookY: 0 } }, () => {}, 9000); up = 0; for (let i = 1; i < r.length; i++) up += V.turn(r[i - 1].q, r[i].q)[1]; ok(up > 400, tag + 'the stick loops too (' + n(up, 0) + ')');
}
// space is round in height too: at 128 cells up she comes back from 128 below. The scene jumps by the whole height, and ship and camera with it: no picture shows a hiccup
for (const mode of ['original', 'classic', 'modern']) for (const p of [80, -80]) { const f = V.flight(SF, { mode, view: 'chase', free: true, world: Object.assign(V.world(SF), { space: true, graphics: 'SPACE' }), z: p > 0 ? 122 : -122, p, speed: 3000, holdSpeed: 3000 }), r = f.run({ hz: 60, ms: 1500, warm: 0 }).slice(3), w = (d) => d - 2048 * Math.round(d / 2048), st = r.slice(1).map((q, i) => Math.hypot(q.x - r[i].x, w(q.y - r[i].y), q.z - r[i].z)), gap = r.map((q) => Math.hypot(q.cx - q.x, q.cy - q.y, q.cz - q.z)); ok(r.some((q, i) => i && Math.abs(q.y - r[i - 1].y) > 1000) && Math.max(...st) < 3 && Math.max(...gap) - Math.min(...gap) < 1.5, mode + ', through the border of height in space ' + (p > 0 ? 'up' : 'down') + ': at most ' + n(Math.max(...st)) + ' units a picture, the camera ' + n(Math.min(...gap)) + ' to ' + n(Math.max(...gap)) + ' from the ship'); }
for (const mode of MODES) for (const view of VIEWS) { // FREE: a ram that spins the ship for half a second is a spin in the picture, not a jerk with every tick
  const f = V.flight(SF, { mode, view, free: true, holdZ: false, after: (t, g) => { if (t > 12 && t < 26) g.app.ship.z_rot += Math.round(0.045 * 1048576 * Math.pow(0.88, t - 13)); } }), r = f.run({ hz: 60, ms: 2200 }); let was = 0, jump = 0, top = 0; for (let i = 5; i < r.length; i++) { const c = V.Q.angle(r[i - 1].cq, r[i].cq) / ((r[i].t - r[i - 1].t) / 1000); jump = Math.max(jump, Math.abs(c - was)); top = Math.max(top, c); was = c; }
  ok(f.steer.free && jump < (view === 'chase' ? 75 : 160) && top > 40, 'FREE ' + mode + ' ' + view + ', spun by a ram: from picture to picture ' + n(jump, 0) + ' of ' + n(top, 0) + ' degrees a second');
}
{ // LEVEL is as over a planet: MODERN does not go over the top, and it rights itself
  const r = V.flight(SF, { mode: 'modern', free: false }).key(60, 'KeyS', true).key(2600, 'KeyS', false).key(60, 'KeyD', true).key(2600, 'KeyD', false).run({ hz: 60, ms: 5000 }); ok(Math.max(...r.map((q) => q.sP)) < 81 && Math.abs(last(r).sR) < 0.5, 'LEVEL: no loop, and level again'); }

// ---- 6b. two keys at once: right and up, right and down go where they say. CLASSIC lies on its side to pull through a hard turn and lies flat to push
for (const [mode, code, sign] of [['classic', 'KeyS', 1], ['classic', 'KeyW', -1], ['modern', 'KeyS', 1], ['modern', 'KeyW', -1]]) {
  const f = V.flight(SF, { mode, holdZ: false, holdSpeed: 1200, z: 60 }).key(50, 'KeyD', true).key(350, code, true), r = f.run({ hz: 60, ms: 1300 }); let h = 0, back = 0; for (let i = 1; i < r.length; i++) { const d = ((r[i].sH - r[i - 1].sH + 540) % 360) - 180; h += d; back = Math.min(back, d); }
  const q = r[r.length - 1], hard = mode === 'classic' && sign > 0, climb = q.sP * sign;
  ok(h > (hard ? 60 : 9) && back > -0.02, mode + ', D and ' + code + ': it turns right and never back ' + n(h) + ' ' + n(back, 2)); ok(hard ? climb > 3 && climb < 20 : climb > 30, mode + ', D and ' + code + ': the nose goes ' + (sign > 0 ? 'up ' : 'down ') + n(q.sP)); if (mode === 'classic') ok(hard ? q.sR > 72 && q.sR < 86 : q.sR < 30, 'CLASSIC leans ' + n(q.sR) + ' for it');
}

// a dive that ends on the ground, as at a target: the camera from behind stays behind the ship. It had climbed over her and looked down on her, 260 degrees a second
for (const mode of MODES) for (const deg of [16, 30]) { const f = V.flight(SF, { mode, view: 'chase', speed: 1300, holdZ: false, z: 1.6, p: -deg }), r = f.run({ hz: 60, ms: 1400 }).filter((q) => q.t > 0), off = Math.max(...r.map((q) => V.nose(q.q, q.cq))), low = Math.min(...r.map((q) => q.cy - (q.ground || 0))), top = Math.max(...V.rates(r, 'cq').map((v) => Math.hypot(...v))); ok(off < 20 && low > 0.3 && top < 160, mode + ', a dive of ' + deg + ' degrees into the ground: the view stays within ' + n(off, 0) + ' of the nose, ' + n(low, 1) + ' over the ground, ' + n(top, 0) + ' degrees a second'); }

{ // the calm horizon holds in a hard turn on the side too: from inside the picture leans about 32 degrees, not 54 and more; a ram that tips the ship over does not whip it round
  const lean = (o, ev) => { const f = V.flight(SF, Object.assign({ mode: 'classic', view: 'cockpit', holdZ: false, holdSpeed: 1200, z: 60 }, o)); if (ev) ev(f); const r = f.run({ hz: 60, ms: 1800 }).filter((q) => q.t > 0); return [Math.max(...r.map((q) => Math.abs(q.sR))), Math.max(...r.map((q) => Math.abs(q.cR))), Math.max(...V.rates(r, 'cq').map((v) => Math.hypot(...v)))]; };
  const a = lean({}, (f) => f.key(50, 'KeyD', true).key(350, 'KeyS', true)); ok(a[0] > 76 && a[1] > 20 && a[1] < 38, 'CLASSIC, inside, a hard turn: the ship leans ' + n(a[0], 0) + ', the picture ' + n(a[1], 0));
  const b = lean({ after: (t, g) => { if (t > 20 && t < 32) g.app.ship.z_rot -= Math.round(0.05 * 1048576 * Math.pow(0.9, t - 21)); } }, (f) => f.key(50, 'KeyD', true)); ok(b[0] > 100 && b[2] < 260, '  a ram tips it to ' + n(b[0], 0) + ': the picture turns ' + n(b[2], 0) + ' degrees a second at the most');
}

// ---- 5b. the eyes reach any direction in 0.7 s by the shorter way and come home as calmly, in straight flight and in a hard turn; a cubic way that never stops dead (SmoothCam.see, WAY)
{ const wide = 256 * SF.CELL, near = (v) => v - wide * Math.round(v / wide), off = (q, p) => { const f = V.Q.fwd(q.cq), d = [near(p.x - q.cx), p.y - q.cy, near(p.z - q.cz)]; return Math.acos(Math.max(-1, Math.min(1, (f[0] * d[0] + f[1] * d[1] + f[2] * d[2]) / Math.hypot(...d)))) * V.DEG; };
  // o: a, c: degrees to the right and up from the nose at the moment the key goes down (200 ms), stop: when it is let go, then: a second target [a, c] from that moment on, key: a turn all the while
  const look = (o) => { const P = [], put = (g, a, c, id) => { const s = g.pose, A = s.h + a / V.DEG, C = c / V.DEG, r = 60 * SF.CELL; return { id, x: SF.sx(s.x) + Math.sin(A) * Math.cos(C) * r, y: SF.sy(s.z) + Math.sin(C) * r, z: SF.sz(s.y) - Math.cos(A) * Math.cos(C) * r }; }, stop = o.stop || 1500, end = o.then ? stop + 1300 : stop;
    const f = V.flight(SF, { mode: o.mode, view: o.view, free: o.free, eye: (g, t) => { if (t <= 200 || t >= end) return null; if (t >= stop) return P[1] || (P[1] = put(g, ...o.then, 'b')); return P[0] || (P[0] = put(g, o.a, o.c, 'a')); } }); if (o.key) f.key(20, o.key, true);
    const r = f.run({ hz: o.hz || 60, ms: end + 1300 }), at = (t) => r.findIndex((q) => q.t > t), i0 = at(200), i1 = at(stop - 0.01), i2 = at(end - 0.01), w = V.rates(r, 'cq').map((v) => Math.hypot(...v)), pic = 1000 / (o.hz || 60), on = (p, a, b) => { let i = b - 1; while (i > a && off(r[i], p) <= 3) i--; return i <= a ? 0 : r[i].t - r[a].t + 2 * pic; };
    let way = 0; for (let i = i0; i < Math.min(i1, at(910)); i++) way += V.nose(r[i].cq, r[i + 1].cq); let home = r.length - 1; while (home > i2 && r[home].eyes <= 0.015) home--;
    return { there: P[0] ? on(P[0], i0, i1) : 0, next: P[1] ? on(P[1], i1, i2) : 0, home: home <= i2 ? 0 : r[home].t - r[i2].t + 2 * pic, top: Math.max(...w), jerk: Math.max(...w.slice(1).map((v, k) => Math.abs(v - w[k]))), up: Math.min(...r.map((q) => V.Q.up(q.cq)[1])), way, out: r.map((q) => Math.hypot(q.cx - q.x, q.cy - q.y, q.cz - q.z)), end: r[r.length - 1].eyes }; };
  const most = (L, f) => Math.max(...L.map(f));
  for (const mode of MODES) for (const view of VIEWS) for (const key of [null, 'KeyD']) {
    const L = []; for (const a of [20, 60, 100, 140, 179, -179, -130, -80]) for (const c of [0, 45, -40]) L.push(look({ mode, view, a, c, key })); const d = view === 'chase' ? L.flatMap((r) => r.out) : [1];
    ok(most(L, (r) => r.there) <= 700 && most(L, (r) => r.home) <= 700, mode + ' ' + view + (key ? ', in a turn' : '') + ', eyes: any direction in ' + n(most(L, (r) => r.there), 0) + ' ms, home in ' + n(most(L, (r) => r.home), 0));
    ok(most(L, (r) => r.top) < 420 && most(L, (r) => r.jerk) < 62 && most(L, (r) => r.way) < 200, '  softly, by the shorter way: ' + n(most(L, (r) => r.top), 0) + ' degrees / s, ' + n(most(L, (r) => r.jerk), 0) + ' from picture to picture, ' + n(most(L, (r) => r.way), 0) + ' degrees at most');
    ok(Math.min(...L.map((r) => r.up)) > 0.5 && Math.max(...d) - Math.min(...d) < 0.5 && L.every((r) => r.end === 0), '  never upside down, round the ship and not through her: ' + n(Math.min(...L.map((r) => r.up)), 2) + ', ' + n(Math.min(...d)) + ' to ' + n(Math.max(...d)));
  }
  // from one target to another while the key is held; a tap, and looking again before the eyes are home; other picture rates; FREE flight in the axes of the ship
  { const L = []; for (const view of VIEWS) for (const key of [null, 'KeyA']) for (const [a, b] of [[30, -140], [100, -100], [-170, 10], [60, 80]]) L.push(look({ mode: 'modern', view, a, c: 0, then: [b, 20], key })); ok(most(L, (r) => r.next) <= 700 && most(L, (r) => r.top) < 420 && most(L, (r) => r.jerk) < 62, 'from one target to the next in ' + n(most(L, (r) => r.next), 0) + ' ms, softly (' + n(most(L, (r) => r.top), 0) + ', ' + n(most(L, (r) => r.jerk), 0) + ')'); }
  { const L = [280, 340, 420, 520, 640, 760].map((stop) => look({ mode: 'modern', view: 'chase', a: 150, c: 10, stop, key: 'KeyA' })), M = [300, 380, 460, 600].map((stop) => look({ mode: 'modern', view: 'chase', a: 150, c: 10, stop, then: [-60, 0] })); ok(most(L, (r) => r.jerk) < 62 && most(L, (r) => r.home) <= 700 && most(M, (r) => r.jerk) < 62 && most(M, (r) => r.next) <= 700, 'let go or turned to another target on the way there: no jump (' + n(most(L.concat(M), (r) => r.jerk), 0) + '), home in ' + n(most(L, (r) => r.home), 0) + ', on the other in ' + n(most(M, (r) => r.next), 0)); }
  { const R = [30, 60, 144, 240].map((hz) => look({ mode: 'modern', view: 'chase', a: 170, c: 0, hz })); ok(most(R, (r) => r.there) <= 716 && most(R, (r) => r.there) - Math.min(...R.map((r) => r.there)) < 70 && most(R, (r) => r.top) < 420, 'the same at 30 to 240 pictures a second: ' + R.map((r) => n(r.there, 0)).join(' ')); }
  { const L = []; for (const view of VIEWS) for (const key of [null, 'KeyD']) for (const a of [60, 120, 175, -150]) L.push(look({ mode: 'modern', view, a, c: 20, key, free: true })); ok(most(L, (r) => r.there) <= 700 && most(L, (r) => r.home) <= 700 && most(L, (r) => r.jerk) < 62, 'FREE flight: ' + n(most(L, (r) => r.there), 0) + ' ms, home in ' + n(most(L, (r) => r.home), 0) + ' (' + n(most(L, (r) => r.top), 0) + ', ' + n(most(L, (r) => r.jerk), 0) + ')'); }
}
// the eyes let go while the view is still turning fast after something that rushes past: the turn dies out within a tenth of a second, it had stopped dead (280 to 0 from one picture to the next)
for (const view of VIEWS) for (const stop of [500, 600, 700, 800]) { const f = V.flight(SF, { mode: 'modern', view, eye: (g, t) => (t > 100 && t < stop ? { id: 'a', x: SF.sx(129.2), y: SF.sy(45.3), z: SF.sz(96 + t * 0.045) } : null) }), w = V.rates(f.run({ hz: 60, ms: 1600 }), 'cq').map((v) => Math.hypot(...v)), j = Math.max(...w.slice(1).map((v, k) => Math.abs(v - w[k]))); ok(Math.max(...w) > 100 && j < 80, view + ', the eyes let go at ' + stop + ': the turn of ' + n(Math.max(...w), 0) + ' changes by at most ' + n(j, 0) + ' from picture to picture'); }
// the ship turns away from what he looks at until it lies right behind and further round, then he lets go: the head comes back on the side it went (it had flipped to the other side: 4700 degrees a second in one picture)
for (const view of VIEWS) for (const mode of MODES) { let worst = 0, jerk = 0; for (const a of [90, 150, 200, 240, 280]) for (const stop of [900, 1500]) { const f = V.flight(SF, { mode, view, eye: (g, t) => (t > 200 && t < stop ? { id: 'a', x: SF.sx(128 - Math.sin(a / V.DEG) * 60), y: SF.sy(45), z: SF.sz(128 - Math.cos(a / V.DEG) * 60) } : null) }); f.key(50, 'KeyD', true); const w = V.rates(f.run({ hz: 60, ms: 2300 }), 'cq').map((v) => Math.hypot(...v)); worst = Math.max(worst, ...w); jerk = Math.max(jerk, ...w.slice(1).map((v, k) => Math.abs(v - w[k]))); } ok(worst < 420 && jerk < 60, mode + ' ' + view + ', eyes: past the tail and let go in a turn, no flip (' + n(worst, 0) + ' degrees / s, ' + n(jerk, 0) + ' from picture to picture)'); }

// ---- 6b2. what is level changes in flight: the bay takes a ship that lies on its side in FREE flight, and FREE goes over to LEVEL and back. The view rolls over to the new horizon softly (it had jumped by 22 degrees in one picture)
for (const view of VIEWS) for (const mode of MODES) for (const [what, act] of [['the bay takes the ship', (f) => { f.docking = true; }], ['to LEVEL', (f) => { f.steer.forceFree = false; }]]) {
  const f = V.flight(SF, { mode, view, free: true, r: 65 }); f.at(500, act); const r = f.run({ hz: 60, ms: 1800 }), w = V.rates(r, 'cq').map((v) => Math.hypot(...v)), k = r.findIndex((q) => q.t > 495), j = Math.max(...w.slice(k - 2, k + 60).map((v, i, l) => (i ? Math.abs(v - l[i - 1]) : 0)));
  ok(j < 45 && Math.max(...w) < 330, mode + ' ' + view + ', FREE flight on its side, ' + what + ': no jump of the picture (' + n(Math.max(...w), 0) + ' degrees / s, ' + n(j, 0) + ' from picture to picture)');
}
// ---- 6b3. the ship stands somewhere else all of a sudden (somebody joins a battle for the second time): the first picture already looks where she looks (it had shown the last flight's way for two pictures)
for (const view of VIEWS) for (const mode of MODES) for (const mouse of [false, true]) {
  const f = V.flight(SF, { mode, view, mouse }), s = f.ship; f.key(100, 'KeyD', true).key(480, 'KeyD', false); f.at(500, () => { s.spawn(40, 200, 60); s.x_rot = s.x_dir = Math.round(SF.ROT * 0.7); s.speed = 1024; s.savePrev(); f.pose.reset(); f.pose.push(s); f.chase.reset(); });
  const r = f.run({ hz: 60, ms: 1500 }).filter((q) => q.t > 502), h = -108; ok(r.slice(0, 40).every((q) => Math.abs(((q.cH - h + 540) % 360) - 180) < 3 && Math.abs(((q.sH - h + 540) % 360) - 180) < 3), mode + ' ' + view + (mouse ? ', mouse' : '') + ', set down somewhere else: the picture looks there at once (' + r.slice(0, 5).map((q) => n(q.cH, 0)).join(' ') + ')');
}
// ---- 6c. the bay (sf_view.js): the camera swings round the ship inside the hangar. It had flown through her and whipped round, 2400 degrees a second at every docking
{ require('vm').runInContext(require('fs').readFileSync(require('path').join(__dirname, '../demo/js/sf_view.js'), 'utf8'), SF.ctx); const T = SF.THREE, up = new T.Vector3(0, 1, 0), P = (v, h) => new T.Vector3(...v).applyAxisAngle(up, h);
  for (const mode of ['original', 'modern']) for (const turn of [0, 0.6, 2.4, -1.3]) for (const [name, from, status] of [['flown in', 5.5, 1], ['a start in the bay', 0, 3]]) {
    SF.applyGameplayPreset(mode); const app = { cam: 'chase' }, cam = new T.PerspectiveCamera(70, 1.78, 0.1, 900), axis = P([0, 0, -1], turn), side = P([1, 0, 0], turn), at = P([0, 2.5, -7], turn), rows = [], d = { status }; SF.bayView(app, cam, 0.01, up, null); let near = 99, wide = 0, k = 0;
    for (let t = 0; t < 2.6; t += 1 / 60) { const z = from * Math.max(0, 1 - t / 0.68), pos = P([0, 0, z], turn); if (t > 0.68) d.status = 3; cam.position.copy(P([0.02, 1.15, 4.6 + z], turn)); cam.quaternion.setFromAxisAngle(up, turn); k = SF.bayView(app, cam, 1 / 60, pos, d, at, axis); rows.push({ t: t * 1000, cq: cam.quaternion.toArray() }); near = Math.min(near, cam.position.distanceTo(pos)); if (z < 1) wide = Math.max(wide, Math.abs(cam.position.dot(side))); }
    const w = V.rates(rows, 'cq').map((v) => Math.hypot(...v)), top = Math.max(...w), jerk = Math.max(...w.slice(1).map((v, i) => Math.abs(v - w[i]))), end = cam.position.distanceTo(at), tag = mode + ', the bay, ' + name + ': ';
    if (mode === 'original') { ok(k === 1 && w.slice(1).every((v) => v < 60) && end < 1e-6, tag + 'a cut to its camera, as in the original'); continue; }
    ok(k === 1 && top < 260 && jerk < 30, tag + 'the view turns ' + n(top, 0) + ' degrees a second at the most and changes by ' + n(jerk, 0) + ' from picture to picture'); ok(near > 2.4 && wide < 2.8 && end < 1e-6, '  never nearer to her than ' + n(near) + ', ' + n(wide) + ' to the side, and it ends in the place of the bay');
  } }

// ---- 7. ORIGINAL 1995: the picture is what it always was, the quadratic spline through the last three ticks
{
  const f = V.flight(SF, { mode: 'original', holdZ: false }), S = []; f.key(60, 'KeyD', true).key(700, 'KeyD', false).key(700, 'KeyW', true); const o = f.pose.push.bind(f.pose); f.pose.push = (s) => { S.push({ x: s.x, y: s.y, z: s.z, q: new T3.Quaternion().setFromEuler(new T3.Euler(SF.rotToRad(s.y_rot), -SF.rotToRad(s.x_rot), SF.rotToRad(s.z_rot), 'YXZ')) }); o(s); }; f.run({ hz: 60, ms: 20 }); const bad = []; let c = 0;
  f.loop.last = 1e6 + 20; for (let i = 1; i < 90; i++) { f.now = 20 + i * 16.7; f.rows = []; f.loop._frame(1e6 + f.now); const q = f.rows[0]; if (!q || S.length < 4) continue; const [A, B, C] = S.slice(-3), a = q.alpha, u = 0.5 * (1 - a) * (1 - a), w = 0.5 * a * a, v = 1 - u - w, y = SF.sy(A.z * u + B.z * v + C.z * w), g = (s, k) => s * k; void g; c++; const m = [0, 1, 2, 3].map((j) => { const e = (Q) => Q.q.toArray()[j]; return e(A) * (A.q.dot(B.q) < 0 ? -u : u) + e(B) * v + e(C) * (C.q.dot(B.q) < 0 ? -w : w); }), l = Math.hypot(...m); if (Math.abs(y - q.y) > 1e-6 || V.Q.angle(m.map((x) => x / l), q.q) > 1e-4) bad.push(n(f.now)); }
  ok(c > 60 && !bad.length, 'ORIGINAL: drawn as before in ' + c + ' pictures ' + bad.slice(0, 4)); ok(!f.steer.on && f.chase.eyes === 0, 'ORIGINAL: no path, no eyes');
}
console.log(passes + ' passed, ' + fails + ' failed'); if (fails) process.exit(1);
