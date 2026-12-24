// node tests/docking_test.js — the way into the bay and out of it (sf_docking.js, the switch HELP WITH DOCKING): the way that is laid, strangers
// who fly it at the first try, the pull and how one gets out of it, the course the mothership holds, the launch, what the page says and plays
// on the way, and that nothing of it runs in ORIGINAL and CLASSIC.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { boot, Flight, Pilot, bay, wrap, P24 } = require('./pilot.js');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8'), J = (v) => JSON.stringify(v);
let passes = 0, fails = 0; const ok = (c, m) => { if (c) passes++; else { fails++; console.log('FAIL ' + m); } };
const c = boot(['T/1', 'E/10', 'T/4', 'M/2']), SF = c.SF, floor = (W) => (x, y) => W.meshHeight(x, y) / SF.STEPS_PER_CELL;

// ---- the switch
for (const [p, on] of [['original', false], ['classic', false], ['modern', true]]) { SF.applyGameplayPreset(p); ok(SF.aidOptions.dockHelp === on, p + ': HELP WITH DOCKING ' + (on ? 'on' : 'off')); }
{ const F = new Flight(SF, 'T/1', { mode: 'original' }); ok(F.dockHelp === null, 'ORIGINAL flies without it'); }

// T/1 with everything on the ground gone, the ship put at a place in the mothership's own frame: b cells behind the bay, s to the side, u above
const PLACES = { behind: [16, 0, 0], low: [14, 3, -6], side: [2, 14, 0], ahead: [-22, 4, 3], above: [-3, 2, 12], close: [4, 3, 1], far: [60, 50, 5] };
function at(place, k, o) {
  const F = new Flight(SF, 'T/1', Object.assign({ seed: k * 5, supply: false }, o)), M = F.M, sh = F.sh; while (F.status !== 'continue') F.tick();
  for (const g of F.g.groundList) if (g[2] === 0) g[2] = 255; M.flagAllGroundDead = 0; M.flagWaitingToDock = 1;
  const m = M.mother(), A = bay(SF, m, sh), [b, q, u] = PLACES[place], s = k & 1 ? -q : q; sh.x = SF.wrap(A.x + A.bx * b + A.by * s); sh.y = SF.wrap(A.y + A.by * b - A.bx * s); sh.z = Math.max(A.z + u, F.w.findHeight(sh.x, sh.y) / 8 + 2);
  sh.speed = 2200; sh.x_rot = sh.x_dir = Math.floor(((k * 0.21) % 1) * SF.ROT); sh.y_rot = sh.z_rot = sh.y_dir = 0; sh.savePrev(); F.steer.reset(sh); F.mother = m; return F;
}

// ---- the way: from (nearly) everywhere there is one; it begins at the ship, ends in the bay, and stays off her hull and off the ground
{
  let none = 0, n = 0, worst = 0, slow = 0; const bad = [];
  for (let i = 0; i < 160; i++) {
    const F = i % 40 === 0 ? (at.F = at('behind', i / 40)) : at.F, D = SF.Docking.door(F.mother, F.sh, {}), r = 5 + (i * 7.31) % 36, a = i * 2.399963; D.s = Math.cos(a) * r; D.t = Math.sin(a) * r; D.u = ((i * 3.7) % 14) - 5; D.d = ((i * 1.37) % 6.283) - 3.14; D.p = 0; D.far = Math.hypot(D.s, D.t, D.u);
    if (Math.abs(D.t) < 5 && D.s < 5 && D.s > -12) continue; const g = floor(F.w)(D.x + D.bx * D.s + D.by * D.t, D.y + D.by * D.s - D.bx * D.t); if (D.z + D.u < g + 2) D.u = g + 2 - D.z;
    n++; const t0 = process.hrtime.bigint(), w = SF.Docking.plan(D, 6 + i % 7, floor(F.w)); let ms = Number(process.hrtime.bigint() - t0) / 1e6; for (let q = 0; q < 5 && ms > 30; q++) { const t1 = process.hrtime.bigint(); SF.Docking.plan(D, 6 + i % 7, floor(F.w)); ms = Math.min(ms, Number(process.hrtime.bigint() - t1) / 1e6); } worst = Math.max(worst, ms); if (!w) { none++; continue; } const P = w.P, e = P[P.length - 1]; slow += w.cost;
    if (Math.hypot(P[0].s - D.s, P[0].t - D.t, P[0].u - D.u) > 0.6) bad.push('starts elsewhere'); if (Math.hypot(e.t, e.u) > 0.4 || Math.abs(e.d) > 0.45 || e.s > 0.2) bad.push('does not end in the bay ' + J(e));
    for (let j = 1; j < P.length; j++) { const p = P[j], q = P[j - 1]; if (Math.hypot(p.s - q.s, p.t - q.t, p.u - q.u) > 3) { bad.push('a jump'); break; } if (p.l < q.l) { bad.push('runs backwards'); break; } }
    if (P.some((p, j) => j > 6 && D.z + p.u < floor(F.w)(D.x + D.bx * p.s + D.by * p.t, D.y + D.by * p.s - D.bx * p.t) - 0.2 && p.l < w.l - 12)) bad.push('through a hill');
  }
  ok(n > 100 && none <= n * 0.06, 'a way in from ' + (n - none) + ' of ' + n + ' places'); ok(bad.length <= 2, 'every way starts at the ship and ends in the bay: ' + bad.slice(0, 4).join(', ')); ok(worst < 60, 'one plan takes no longer than ' + worst.toFixed(0) + ' ms'); ok(slow / (n - none) < 26, 'and lasts ' + (slow / (n - none)).toFixed(1) + ' s');
}

// ---- strangers: the first flight of their life, by mouse and by keys, without knowing that one must be slow
for (const [hand, known] of [['mouse', false], ['keys', false], ['keys', true]]) {
  let first = 0, n = 0, bumps = 0, secs = 0; const out = [];
  Object.keys(PLACES).forEach((name, i) => { const k = i % 4, F = at(name, k), P = new Pilot(F, { hand, skill: 0, seed: k + 1, known }), t0 = F.t; while (F.M.dock.status !== 3 && F.t - t0 < 2500 && !F.over) { P.think(); F.tick(); } const good = F.M.dock.status === 3 && (P.tries ? P.tries.n : 1) === 1; n++; bumps += F.count.bumps; secs += (F.t - t0) / 25; if (good) first++; else out.push(name); });
  ok(first === n, hand + (known ? '' : ', not knowing to be slow') + ': ' + first + ' of ' + n + ' dock at the first try' + (out.length ? ' (not: ' + out.join(', ') + ')' : '')); ok(bumps === 0, 'and nobody touches her hull (' + bumps + ')'); ok(secs / n < 32, 'in ' + (secs / n).toFixed(1) + ' s each');
}

// ---- she holds her course while one comes in, and flies on for her own point afterwards; frames stand from far to near
{
  const F = at('behind', 0), m = F.mother, K = F.dockHelp, goal = [m.gotoX, m.gotoY, m.gotoZ]; let n = 0; const calls = SF.rng.next; SF.rng.next = function () { if (F.inside) n++; return calls.call(SF.rng); }; const steer = K.steer; K.steer = function (...a) { F.inside = 1; steer.apply(K, a); F.inside = 0; };
  for (let i = 0; i < 3; i++) F.tick(); ok(K.state === 'way' && K.gates.length >= 4, 'behind her the way is there at once: ' + K.state + ', ' + K.gates.length + ' frames'); ok(K.gates.every((q, i) => !i || q.left < K.gates[i - 1].left), 'far to near'); ok(K.way.l - K.gates[0].left >= 4.4, 'the first one stands far enough ahead to be flown through');
  ok(m.gotoX !== goal[0] || m.gotoY !== goal[1], 'she flies straight on meanwhile'); const h0 = m.xr; for (let i = 0; i < 100; i++) { F.held.clear(); F.held.add('KeyX'); F.tick(); } ok(Math.abs(SF.wrapDelta((m.xr - h0) / SF.ROT * 256)) < 6, 'her heading stays');
  K.hold(F.g, false); ok(m.gotoX === goal[0] && m.gotoY === goal[1] && m.gotoZ === goal[2], 'and she has her own point back'); ok(n === 0, 'the help draws nothing from the game\'s dice'); SF.rng.next = calls;
}

// ---- the pull: hands off and one is in; the brake lets go at once; a hand that keeps steering away gets out
function pulled(hands) {
  const F = at('behind', 0), K = F.dockHelp, sh = F.sh, A = bay(SF, F.mother, sh); sh.x = SF.wrap(A.x + A.bx * 5.2 + A.by * 0.7); sh.y = SF.wrap(A.y + A.by * 5.2 - A.bx * 0.7); sh.z = A.z + 0.4; sh.x_rot = sh.x_dir = F.mother.xr; sh.speed = 1000; sh.savePrev(); F.steer.reset(sh);
  const S = []; for (let i = 0; i < 260 && F.M.dock.status === 0; i++) { F.held.clear(); if (K.state === 'pull' || S.indexOf('pull') >= 0) for (const k of hands) F.held.add(k); F.tick(); if (S[S.length - 1] !== K.state) S.push(K.state); } return { F, S, bumps: F.count.bumps, docked: F.M.dock.status !== 0, t: F.t };
}
{ const a = pulled([]); ok(a.S.indexOf('pull') >= 0 && a.docked && !a.bumps, 'nobody touches anything: she draws the ship in (' + a.S.join(' ') + ')');
  const b = pulled(['KeyX']); ok(!b.docked && b.S.indexOf('pull') >= 0 && b.S[b.S.length - 1] !== 'pull' && b.F.dockLog.some((e) => e.type === 'free'), 'the brake lets go (' + b.S.join(' ') + ')');
  const d = pulled(['ShiftLeft']); ok(d.docked && !d.bumps, 'full thrust in the pull does no harm (' + d.S.join(' ') + ')'); }

// ---- the key that launches him does not shoot at her: fire held down goes on outside after two seconds, let go and pressed again at once
{
  const run = (help, keys) => { SF.applyGameplayPreset('modern'); SF.aidOptions.dockHelp = help; const F = new Flight(SF, 'E/12', { mode: 'modern', supply: false }), out = []; if (!help) F.dockHelp = null; let free = 0, hit = 0; const M = F.M, f = M.attackedFriend; M.attackedFriend = function (ship, sdb, by) { if (by === F.P) hit++; return f.call(this, ship, sdb, by); };
    for (let i = 0; i < 400 && free < 90; i++) { F.held.clear(); if (F.status === 'continue' && (M.dock.status !== 0 || !free || keys(free))) F.held.add('Space'); F.tick(); if (F.status === 'continue' && M.dock.status === 0) { free++; if (F.sh.last_fire_request === 0 && F.g.lasers.items.some((q) => q.owner === SF.PLAYER_REF || q.owner === F.P)) out.push(free); } } return { first: out[0] || 0, hit }; };
  const held = run(true, () => true), tap = run(true, (n) => n > 6), old = run(false, () => true); ok(old.hit > 0 && old.first < 10, 'without help: the shots of the launch hit her, ' + old.hit); ok(held.hit === 0 && held.first > 45, 'held down: the first shot after ' + (held.first / 25).toFixed(1) + ' s, none hits her'); ok(tap.first > 6 && tap.first < 14, 'let go and pressed again: at once, ' + tap.first); SF.applyGameplayPreset('modern');
}
// ---- the launch: whoever does nothing, and whoever holds the thrust, gets clear of her
for (const id of ['E/10', 'T/4', 'M/2']) for (const hands of [[], ['ShiftLeft']]) for (const help of [true, false]) {
  if (!help && (!hands.length || id !== 'E/10')) continue; const F = new Flight(SF, id, { seed: 1, supply: false }); if (!help) F.dockHelp = null; let out = 0, back = false, shots = 0, top = -9;
  while (!F.over && F.t < 420) { const st = F.M.dock.status; F.held.clear(); if (!out && st === 3 && F.status === 'continue' && F.t % 10 === 0) { F.held.add('Space'); F.weapon = 0; shots++; } if (st === 2 && shots) out = out || F.t; if (out && st === 0) hands.forEach((k) => F.held.add(k)); F.tick(); if (out && F.t - out > 25 && F.M.dock.status !== 0) { back = true; break; } const m = F.M.mother(); if (!m) break; if (out) top = Math.max(top, bay(SF, m, F.sh).up); if (out && F.t - out > 200) break; }
  if (help) ok(out && !back && !F.count.bumps && top > 1.5, id + (hands.length ? ' with the thrust held' : ' without a hand') + ': clear of her, ' + top.toFixed(1) + ' cells up'); else ok(back, id + ' without the help and the thrust held: back in the bay');
}

// ---- the page: what is said, played and written on the way in
{
  c.document = {}; SF.addPart = (p) => p; vm.runInContext(read('demo/js/sf_docking.js'), c, { filename: 'sf_docking.js' }); const part = SF.dockPart, played = [], loops = [], radio = [], words = new Set(), boxes = new Set(), learnt = []; SF.orders = { tell: (who, text, kind) => radio.push([who, text, kind]) };
  const F = at('side', 1), app = { game: F.g, ship: F.sh, mode: 'flight', ctrl: F.ctl, mouse: F.mouse, steer: F.steer, input: F.input, pad: F.pad, audio: { play: (id, o) => played.push([id, o.rate]), loop: (n, id, on) => { if (!loops.length || loops[loops.length - 1][1] !== !!on) loops.push([id, !!on]); } }, hints: { done: (id) => learnt.push(id) } };
  part.boot(app); part.start(app); ok(part.on(app) && app.dock === part.dock, 'it runs in a mission'); for (const [k, v] of [['mode', 'free'], ['watching', true], ['attract', true]]) { const was = app[k]; app[k] = v; ok(!part.on(app), 'and not with ' + k + ' ' + v); app[k] = was; } SF.aidOptions.dockHelp = false; ok(!part.on(app), 'nor with the switch off'); SF.aidOptions.dockHelp = true;
  F.dockHelp = part.dock; const steer = part.dock.steer; part.dock.steer = function (g, k, o) { part.was = true; steer.call(this, g, k, o); part.tick(app); }; const P = new Pilot(F, { hand: 'mouse', skill: 0, seed: 1 });
  for (let i = 0, still = 0; i < 1500 && still < 4; i++) { if (F.M.dock.status === 3) still++; P.think(); F.tick(); const d = { mission: { mother: { dist: 20.4 }, approach: {}, sub: 'x' } }; part.data(app, d); if (d.mission.approach.done) { words.add(d.mission.sub.replace(/\d+/g, '#')); boxes.add(String(d.mission.approach.text).replace(/\d+/g, '#')); } }
  const all = played.filter((q) => q[0] === 'dock.gate').map((q) => q[1]), notes = all.slice(-3); ok(F.M.dock.status === 3 && notes.length >= 3, 'in, over ' + all.length + ' notes'); ok(notes.every((q, i) => !i || q > notes[i - 1]) && Math.abs(notes[notes.length - 1] - 2) < 1e-9, 'which rise to the octave at the door: ' + notes.map((q) => q.toFixed(2)).join(' '));
  ok(loops.some((q) => q[0] === 'dock.pull' && q[1]) && loops[loops.length - 1][1] === false, 'the pull is heard and ends'); ok(radio.length >= 3 && radio.length <= 6 && radio.every((q) => q[0] === 'MOTHERSHIP' && /^[A-Z ,.]+\.$/.test(q[1]) && q[1].length < 48 && q[2] === 'msg'), 'her voice: ' + radio.map((q) => q[1]).join(' | '));
  ok([...words].every((w) => /^[A-Z# \u00b7,]+$/.test(w) && w.length < 48) && [...words].some((w) => /FLY THROUGH THE FRAMES/.test(w)) && [...words].some((w) => /LET GO/.test(w)), 'the goal line: ' + [...words].join(' | ')); ok([...boxes].every((w) => w.length < 14), 'the box BAY: ' + [...boxes].join(' | ')); ok(learnt.indexOf('dock') >= 0, 'the hints know that one can dock now');
  app.mode = 'free'; part.steer(app, F.ctl); ok(!part.dock.state && !part.list.some((x) => !x.end) && F.steer.guide === null, 'and nothing of it is left when the flight ends'); SF.addPart = null;
}
console.log(passes + ' passed, ' + fails + ' failed'); process.exitCode = fails ? 1 : 0;
