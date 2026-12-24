// node tests/wing_test.js — our own orders to the wingmen and their skills in the simulation (demo/js/sf_wing.js): SF.giveOrder, SF.orderState,
// ATTACK MY TARGET, PROTECT ME, PROTECT THE MOTHERSHIP, HOLD FIRE, and the switches wingSense, wingSpeed, wingCare. The five orders of
// 1995 are compared with the original's code in tests/space_test.js; how the page gives orders is tests/squadron_test.js's business.
'use strict';
const S = require('./sim_state.js'), zlib = require('zlib');
let P = 0, F = 0; const ok = (c, t) => { if (c) P++; else { F++; console.log('FAIL ' + t); } return c; };
const IDS = ['T/7', 'T/8', 'E/2', 'E/4', 'M/5', 'M/10', 'M/12', 'H/8', 'H/12'], c0 = S.loadGame([]), ctx = S.loadGame([...new Set(IDS.map((id) => c0.SF.missionById(id).map).concat(c0.SF.battleMap(c0.SF.battleConfig({ preset: 'D/2' }))))]);
const SF = ctx.SF, P24 = 16777216, OFF = { ownOrders: false, wingSense: false, wingSpeed: false, wingCare: false }, wrap = (v) => ((v + 128) % 256 + 256) % 256 - 128;
const dist = (a, b) => Math.max(Math.abs((a.x - b.x) | 0), Math.abs((a.y - b.y) | 0), Math.abs((a.z - b.z) | 0)) / P24;

// one flight. o.opts: the switches that are on; o.at: the pilot is held there (else he flies straight on); o.fire: his finger on the trigger
function start(id, o) {
  o = o || {}; SF.wingOptions = Object.assign({}, OFF, Object.fromEntries((o.opts || ['ownOrders']).map((k) => [k, true])));
  SF.powerOn = true; SF.podShieldAdder = 7; SF.Destruction.cache = null; for (const k in SF.groundState) SF.groundState[k] = 0;
  const m = id && SF.missionById(id), g = new SF.Game(new SF.World(ctx.SF_MAPS[m ? m.map : SF.missionById('T/8').map]), m ? { mission: m, god: true, perf: { engine: 4, control: 4, shields: 6, weapons: [6, 99, 99, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0] } } : {});
  const M = g.mm, s = g.ship, ctl = new SF.PlayerControls(), f = { g, M, s, t: 0, events: [], shots: [], at: o.at || null, speed: o.speed || 0, fire: !!o.fire };
  f.run = (n, each) => {
    for (let i = 0; i < n; i++) {
      if (f.at) { [s.x, s.y, s.z] = f.at; s.x_vel = s.y_vel = s.z_vel = 0; s.speed = 0; } else if (f.speed) { s.speed = f.speed; s.y_rot = 0; }
      ctl.fire = f.fire ? 0 : null; const before = new Set(g.lasers.items); g.tick(ctl, { camera: null }); f.t++;
      for (const L of g.lasers.items) if (!before.has(L) && typeof L.owner === 'object' && L.owner && L.owner.sdb && L.owner.sdb.side === 1) f.shots.push({ t: f.t, by: L.owner });
      if (M) for (const e of M.events) f.events.push(e);
      for (const q of [s, g.lasers, g.destr, g.bonus, g.arsenal, g.combat, g.fighters, M]) if (q) q.events.length = 0;
      if (each && each(f) === true) return true;
    }
    return false;
  };
  f.order = (what, target) => SF.giveOrder(g, what, target); f.state = () => SF.orderState(g); f.pals = () => f.state().friends;
  f.crc = () => zlib.crc32(Buffer.from(Int32Array.from([].concat(...g.ships.items.map((e) => [e.type, e.x | 0, e.y | 0, e.z | 0, e.xr | 0, e.shields | 0]))).buffer));
  return f;
}
const no = (r, why) => r.ok === false && r.n === 0 && r.why === why;

{ // nobody flies with him
  const f = start(null), a = f.state(); ok(a.friends.length === 0 && a.mode === 'normal' && a.own === '' && a.hold === false, 'a free flight has an empty squadron');
  for (const id of ['normal', 'regroup', 'mine', 'me', 'mother', 'hold']) ok(no(f.order(id), 'NOBODY FLIES WITH YOU'), 'free flight: ' + id + ' reaches nobody');
  const l = start('M/5'); l.run(3); for (const id of ['aggressive', 'attack', 'mine', 'hold']) ok(no(l.order(id), 'NOBODY FLIES WITH YOU'), 'M/5 has no wingmen: ' + id);
  ok(l.state().mode === 'aggressive' && !l.state().hold, 'the mode of 1995 is set all the same (the menu did not look who is there); an order of ours is not');
}
{ // the switch off: the five of 1995 alone; the switch on and no order of ours: the same flight
  const orders = { 40: 'aggressive', 160: 'regroup', 220: 'defensive', 300: 'normal', 330: 'attack' };
  const fly = (opts) => { const f = start('T/7', { opts, fire: true }), out = []; f.run(600, () => { if (orders[f.t]) f.order(orders[f.t]); if (f.t % 20 === 0) { out.push(f.crc()); f.state(); } }); return { f, out: out.join() }; };
  const a = fly([]), b = fly(['ownOrders']); ok(a.out === b.out, 'with THREE MORE ORDERS on and none of them given a flight is the same');
  for (const id of ['mine', 'me', 'mother', 'hold']) ok(no(start('T/8', { opts: [] }).order(id, null), 'NO SUCH ORDER'), 'switched off: ' + id + ' is unknown');
  ok(no(start('T/8').order('dance'), 'NO SUCH ORDER'), 'an unknown order says so');
}
{ // who they are, what is refused
  const f = start('T/8', { at: [120, 39, 25] }); f.run(30); const s1 = f.state(), q = s1.friends;
  ok(q.length === 2 && q.every((x) => x.inFormation && x.doing === 'formation' && x.target === null && x.e.sdb.side === 1), 'T/8: two wingmen in formation');
  const rec = q[0]; ok(f.state() === s1 && f.state().friends[0] === rec, 'the state is one object, filled anew');
  ok(no(f.order('mine', null), 'NO TARGET') && no(f.order('mine', undefined), 'NO TARGET'), 'nothing marked: NO TARGET');
  ok(no(f.order('mine', q[0].e), 'NO TARGET') && no(f.order('mine', f.M.mother()), 'NO TARGET') && no(f.order('mine', f.g.proxy), 'NO TARGET'), 'a friend is no target');
  ok(no(f.order('mine', 5), 'NO TARGET'), 'a place where nothing stands is no target'); ok(f.state().own === '', 'a refused order changes nothing');
  const w = start('M/12', { at: [121, 112, 75] }); w.run(5); ok(no(w.order('mother'), 'NOTHING TO PROTECT HERE'), 'M/12 has nobody who must live');
}
{ // ATTACK MY TARGET
  const f = start('M/12', { at: [121, 112, 75] }); f.run(20); const foe = f.M.entries[12], r = f.order('mine', foe);
  ok(r.ok && r.n === 7 && f.state().own === 'mine' && f.pals().every((x) => x.doing === 'attack' && x.target === foe && !x.inFormation), 'all seven go for the one he marked');
  ok(f.M.formation.every((x) => !x), 'their places are free');
  let strayed = 0; const gone = f.run(1500, () => { if (foe.alive) for (const x of f.pals()) if (x.target !== foe) strayed++; return f.state().own === ''; });
  ok(gone && !foe.alive, 'and he is dead after ' + (f.t / 25).toFixed(1) + ' s'); ok(strayed === 0, 'nobody left him for another one, whoever fired: ' + strayed);
  ok(f.events.some((e) => e.type === 'orderDone' && e.id === 'mine'), 'the page hears that it is done');
  f.run(60); ok(f.pals().length > 0 && f.pals().every((x) => x.target !== foe), 'after it the mode of 1995 decides again');
}
{ // a thing on the ground
  const m = SF.missionById('E/4'), f = start('E/4'), o = m.ground.find((q) => q[2] === 0), cell = ((o[1] >> 1) << 7) | (o[0] >> 1); f.at = [wrap(o[0] - 14 + 128) + 128 & 255, o[1], 14]; f.run(80);
  const near = f.pals().length, r = f.order('mine', cell), id = f.g.world.poly[cell]; ok(id > 0 && near > 0 && r.ok && r.n === near && f.pals()[0].target.kind === 'ground' && f.pals()[0].target.cell === cell, 'a building can be marked, too');
  const gone = f.run(2500, () => f.g.world.poly[cell] !== id); ok(gone, 'they shoot it down (' + (f.t / 25).toFixed(0) + ' s)'); f.run(2); ok(f.state().own === '', 'then the order is over');
}
{ // PROTECT ME
  const f = start('M/12', { at: [121, 112, 75] }); f.run(20); const r = f.order('me'); ok(r.ok && r.n === 7 && f.state().own === 'me', 'PROTECT ME: all seven');
  let far = 0, crowd = 0, n = 0, fights = 0; f.run(900, () => { const on = new Map(); for (const x of f.pals()) { n++; far += dist(x.e, f.g.proxy) > 48 ? 1 : 0; if (x.target) { fights++; if (x.target.sdb.command !== x.e) on.set(x.target, (on.get(x.target) || 0) + 1); } } for (const [e, k] of on) if (k > ((e.type >> 4) === 2 ? 4 : 2)) crowd++; });
  ok(fights > n * 0.3, 'they fight whoever comes: ' + (fights / n * 100).toFixed(0) + '% of the time'); ok(far < n * 0.1, 'and stay near: ' + (far / n * 100).toFixed(1) + '% of the time farther than 48 cells');
  ok(crowd <= 5, 'two at one fighter are enough: a third finds something else in the next tick, unless he has to defend himself: ' + crowd + ' ticks of 900');
  for (const e of f.g.ships.items.slice()) if (e.alive && e.sdb && e.sdb.side === 0) { e.x = (e.x + (100 << 24)) >>> 0; e.y = (e.y + (100 << 24)) >>> 0; e.sdb.command = f.M.wing.none; e.target = null; }
  f.g.world && f.run(150); ok(f.pals().every((x) => x.doing !== 'attack' || dist(x.target, f.g.proxy) < 48), 'nobody follows an enemy across the map');
}
{ // PROTECT THE MOTHERSHIP: the ship, or whoever must live
  const f = start('T/8', { at: [120, 39, 25] }); f.run(20); const r = f.order('mother'), m = f.M.mother(); ok(r.ok && r.n === 2 && f.state().own === 'mother' && f.pals().every((x) => x.doing === 'guard' && !x.inFormation), 'both fly to her');
  f.run(420); let out = 0, close = 99; f.run(400, () => { for (const x of f.pals()) { const d = dist(x.e, m); close = Math.min(close, d); if (d > 24) out++; } });
  ok(f.pals().length === 2 && out === 0, 'and stay around her: ' + out); ok(close > 2, 'without flying into her: ' + close.toFixed(1) + ' cells');
  ok(f.order('regroup').ok && f.state().own === '' && f.pals().every((x) => x.inFormation), 'REGROUP calls them back');
  const h = start('H/12'); h.run(5); const w = h.M.wing.wards([]); ok(w.length === 4 && w.every((e) => e.type === 33), 'H/12: four motherships are guarded'); const q = h.order('mother');
  if (q.ok) { const on = new Set(h.pals().map((x) => x.e.sdb.guard).filter(Boolean)); ok(on.size === Math.min(4, q.n), 'they share the four between them: ' + on.size); } else ok(false, 'H/12: ' + q.why);
  const e = start('E/2', { at: [126, 105, 20] }); e.run(20); ok(e.M.wing.wards([]).length === 3 && e.M.wing.wards([]).every((x) => x.type === 34), 'E/2: the three platforms are guarded, not the mothership'); ok(e.order('mother').ok, 'E/2: the order is taken');
  e.run(40); ok(e.pals().some((x) => x.target && e.M.wing.wards([]).includes(x.target.sdb.command)), 'whoever attacks a platform is attacked');
}
{ // HOLD FIRE
  const f = start('M/12', { at: [121, 112, 75], fire: true }); f.run(60); ok(f.shots.length > 20, 'they fire when he fires: ' + f.shots.length); ok(f.order('aggressive').ok, 'and are sent out'); f.run(20);
  const r = f.order('hold'); ok(r.ok && f.state().hold === true && r.n === f.pals().length, 'HOLD FIRE'); f.run(2); f.shots.length = 0;
  f.run(400); ok(f.shots.length === 0, 'nobody shoots for sixteen seconds: ' + f.shots.length); ok(f.pals().length > 0 && f.pals().every((x) => x.inFormation && !x.target), 'nobody attacks, whoever is hit');
  ok(f.order('normal').ok && f.state().hold, 'NORMAL does not say shoot'); f.order('aggressive'); ok(!f.state().hold, 'AGGRESSIVE does'); f.order('hold'); ok(f.state().hold, 'on again'); const again = f.order('hold'); ok(again.ok && !f.state().hold, 'the same key ends it');
  f.run(200); ok(f.shots.length > 0 && f.pals().some((x) => x.target), 'and AGGRESSIVE is what it was: ' + f.shots.length + ' shots, ' + f.pals().filter((x) => x.target).length + ' attack');
}
{ // nobody left: the order is over
  const f = start('T/8', { at: [120, 39, 25] }); f.run(10); f.order('hold'); f.order('me'); for (const x of f.pals()) x.e.shields = 0; f.run(4); const s = f.state(); ok(s.friends.length === 0 && s.own === '' && !s.hold, 'an order that nobody is left to obey is over');
  ok(no(f.order('me'), 'NOBODY FLIES WITH YOU'), 'and the next one says so');
}
{ // the skills. wingSense: near and dangerous first
  const field = (opts, spots, mine) => {                      // M/12 with the enemy where the test wants him: [x, y] from the pilot, everybody else on the other side of the world
    const f = start('M/12', { at: [121, 112, 75], opts }), foes = f.M.entries.filter((e) => e.sdb.side === 0); f.run(20);
    foes.forEach((e, k) => { const s = spots[k] || [118, 118]; e.x = ((121 + s[0]) * P24) >>> 0; e.y = ((112 + s[1]) * P24) >>> 0; e.z = 75 * P24 | 0; e.sdb.command = s[2] ? f.g.proxy : f.M.wing.none; }); f.g.ships.items.sort((a, b) => (a.x | 0) - (b.x | 0));
    if (mine) mine(f, foes); f.order('attack'); return { f, foes, on: foes.map((e) => f.pals().filter((x) => x.target === e).length) };
  };
  const spots = [[12, 4], [30, 0], [20, -8]], a = field([], spots), b = field(['wingSense'], spots);
  ok(Math.max(...a.on) === 7, 'ATTACK in 1995: all seven take the last of the list: ' + a.on.slice(0, 3)); ok(b.on[0] >= 2 && b.on[0] >= b.on[2] && b.on[2] >= b.on[1] && b.on.slice(0, 3).every((n) => n > 0), 'now the nearest first, and everybody gets one: ' + b.on.slice(0, 3));
  const c = field(['wingSense'], [[16, 0], [22, 2, true]]); ok(c.on[1] >= c.on[0], 'who hunts the pilot counts for more than who is a little nearer: ' + c.on.slice(0, 2));
  // wingSpeed: how many of his shots they repeat at 1,500 (22 cells a second is 3,600)
  const shots = (opts, speed) => { const f = start('T/7', { opts, fire: true, speed }); f.run(260); f.shots.length = 0; f.run(100); return f.shots.length; };
  const slow = shots([], 500), fast = shots([], 1500), now = shots(['wingSpeed'], 1500); ok(slow > 60 && fast === 0 && now > slow * 0.6, 'fast flight: ' + slow + ' shots at 500, ' + fast + ' at 1,500, with FIRE IN FAST FLIGHT ' + now);
  // wingCare: nobody fires while somebody else is in the line. A friend ten cells behind the pilot, his prey ten cells in front of him; aside: the pilot is four cells beside the line
  const line = (opts, aside) => {
    const at = [121, 112, 75], f = start('M/12', { opts, at }); f.run(20); const e = f.pals()[0].e, foe = f.M.entries[0], h = f.g.proxy.xr >> 10, sn = SF.sinT(h) * 4096, cs = SF.cosT(h) * 4096, X = 121 * P24, Y = 112 * P24; let n = 0;
    f.M.wing.send(e, foe); if (aside) f.at = [121 + SF.cosT(h) / 4096 * 4, 112 - SF.sinT(h) / 4096 * 4, 75]; for (const x of f.pals()) if (x.e !== e) { x.e.x = (x.e.x + 60 * P24) >>> 0; f.M.setToAttack(x.e, foe); }
    f.shots.length = 0; f.run(60, () => { const put = (q, d) => { q.x = (X - sn * d) >>> 0; q.y = (Y - cs * d) >>> 0; q.z = 75 * P24 | 0; q.xr = q.xDir = f.g.proxy.xr; q.yr = q.yDir = q.zr = 0; }; put(e, -10); put(foe, 10); foe.shields = 900; e.counter = 0; e.fireRequest = 0; }); n = f.shots.filter((q) => q.by === e).length; return n;
  };
  const w0 = line([]), w1 = line(['wingCare']), w2 = line(['wingCare'], true); ok(w0 > 20 && w1 <= 1 && w2 > 20, 'the pilot in the line: ' + w0 + ' shots in 1995, ' + w1 + ' with care, ' + w2 + ' when he is four cells beside it');
}
const M10 = [120, 56, 5];                                  // 15 guns within 26 cells
{ // guns on the ground fire at the pilot alone, and a friend close beside him dies of what misses him: with wingSpeed they spread out, with wingSense two of them take the guns
  const wide = (opts, tune) => {                         // the pilot stands in front of guns of M/10, and there is nobody else
    const had = Object.assign({}, SF.WING_SKILL); Object.assign(SF.WING_SKILL, tune); const f = start('M/10', { opts, at: M10 }); f.M.dock.status = SF.DOCKING.OUT; f.M.docked = null; f.run(5); let turn = 0;
    for (const e of f.M.entries) if (e && e.sdb.side === 0) e.shields = 0; const crew = f.M.entries.filter((e) => e && e.sdb.side === 1 && (e.type >> 4) === 1); for (const e of crew) if (!e.sdb.formation) f.M.addToFormation(e, false);
    crew.forEach((e, k) => { e.x = ((M10[0] + (k % 3 - 1) * 2) * P24) >>> 0; e.y = ((M10[1] + 2 + (k >> 1)) * P24) >>> 0; e.z = M10[2] * P24 | 0; e.shields = 9999; }); const guns = [...f.g.world.poly].map((v, k) => [v, k]).filter((q) => q[0] > 0 && q[0] <= 6).map((q) => q[1]);
    let near = 0, n = 0, took = new Set(); f.run(500, () => { turn += 0.02; f.at = [M10[0] + 14 * Math.sin(turn), M10[1] + 14 * Math.cos(turn), M10[2]]; for (const e of crew) { if (f.t > 150 && e.sdb.formation) { n++; near += dist(e, f.g.proxy); } const c = e.sdb.command; if (e.sdb.mode === 0 && c && c.kind === 'ground') took.add(c.cell); } });
    const out = { f, crew, guns, took: [...took], far: near / Math.max(1, n), gone: guns.filter((c) => { const v = f.g.world.poly[c]; return v === 0 || v > 8; }).length, hurt: crew.reduce((q, e) => q + 9999 - e.shields, 0) }; Object.assign(SF.WING_SKILL, had); return out;
  };
  const old = wide(['wingSpeed'], { wide: 0, line: 0 }), now = wide(['wingSpeed']); ok(now.far > old.far + 2 && now.far > 9 && now.far < 20, 'under fire from the ground they keep away from the pilot: ' + old.far.toFixed(1) + ' cells before, ' + now.far.toFixed(1) + ' now');
  ok(now.hurt < old.hurt * 0.5, 'and are hit much less: ' + old.hurt + ' before, ' + now.hurt + ' now'); ok(old.took.length === 0 && now.took.length === 0, 'nobody leaves him without wingSense');
  const g = wide(['wingSpeed', 'wingSense']); ok(g.took.length > 0 && g.gone > 0, 'with wingSense they go for the guns: ' + g.took.length + ' of ' + g.guns.length + ', ' + g.gone + ' are gone'); const list = new Set(SF.missionById('M/10').ground.map((o) => ((o[1] >> 1) << 7) | (o[0] >> 1)));
  ok(g.took.every((c) => !list.has(c)), 'but for none that the mission counts'); ok(g.f.t > 0 && g.crew.every((e) => e.alive), 'and none of them flies into the ground');
}
{ // the pilot's part: a little ahead of him they leave him whom they have wounded, unless somebody is in need
  const f = start('M/12', { at: [121, 112, 75], opts: ['wingSense', 'wingSpeed', 'wingCare'] }); f.run(20); const W = f.M.wing, T = W.tally, foe = f.M.entries[0], pal = f.pals()[0].e, full = foe.perf.shields << 5; f.g.ship.shields = f.g.ship.maxShields; f.s.shields = f.s.maxShields;
  for (const e of f.M.entries) if (e && e.sdb.side === 0) e.sdb.command = W.none; foe.sdb.command = pal; foe.shields = full * 0.4 | 0;
  Object.assign(T, { pilot: 3, pals: 3, at: f.g.ticks }); ok(!W.modest() && !W.leaves(foe), 'as many as he: they shoot'); T.pals = 5; ok(W.modest() && W.leaves(foe), 'two ahead: whom they have wounded is his'); foe.shields = full; ok(!W.leaves(foe), 'who is not wounded they attack');
  foe.shields = full * 0.4 | 0; T.at = f.g.ticks - 1200; ok(!W.modest(), 'he has shot nobody down for a while: they go on'); T.at = f.g.ticks; pal.shields = pal.perf.shields * 8; foe.x = (pal.x + 5 * P24) >>> 0; foe.y = pal.y; foe.z = pal.z; ok(!W.leaves(foe), 'a friend who is hurt is helped'); pal.shields = pal.perf.shields << 5;
  foe.sdb.command = f.g.proxy; const at = f.g.proxy; foe.x = (at.x + 6 * P24) >>> 0; foe.y = at.y; foe.z = at.z; f.s.shields = 5; ok(!W.leaves(foe), 'the pilot with five shields left is helped'); f.s.shields = f.s.maxShields;
  f.order('aggressive'); ok(!W.modest(), 'AGGRESSIVE: no manners'); f.order('normal'); ok(W.modest(), 'NORMAL again');
  const n = [T.pilot, T.pals]; foe.hisAt = f.g.ticks; foe.palAt = f.g.ticks - 9; W.fell(foe); ok(T.pilot === n[0] + 1 && T.pals === n[1], 'whoever hit last has shot him down'); foe.palAt = f.g.ticks + 1; W.fell(foe); ok(T.pals === n[1] + 1, 'a friend, too');
}
{ // who has to live: they go for her hunters at once, everybody for another one; one of them stays with the pilot while she can wait
  const f = start('H/8', { opts: ['wingSense', 'wingSpeed', 'wingCare'] }); const W = f.M.wing, wards = W.wards([]), on = new Set(); f.run(80, () => { for (const x of f.pals()) if (x.target && x.target.sdb && wards.includes(x.target.sdb.command)) on.add(x.e); }); ok(wards.length === 3 && on.size >= 3, 'H/8, in the first three seconds: ' + on.size + ' of five go for the hunters of the labs');
  // a shot past the arms of a station is no shot at her: the ball around her said so
  const lab = wards[0], e = f.pals()[0].e, h = 0; let ball = 0, hull = 0, wrong = 0; for (let k = 0; k < 400; k++) { const a = k * 2.399963, r = 2 + (k % 20) * 0.5; e.x = (lab.x + Math.round(Math.cos(a) * r * P24)) >>> 0; e.y = (lab.y + 20 * P24) >>> 0; e.z = (lab.z + Math.round(Math.sin(a) * r * 0.5 * P24)) | 0; e.xr = e.yr = h; e.xv = lab.xv; e.yv = lab.yv; e.zv = lab.zv;
    const b = W.crossed(e, lab, lab.rec.clip / P24 * 0.7, false), m = W.meets(e, lab); let real = false; for (let q = 0; q <= 40 && !real; q += 0.125) real = f.M.bigShipCollisionCheck(lab, { x: e.x, y: (e.y - Math.round(q * P24)) >>> 0, z: e.z }) !== 0; if (b) ball++; if (m) hull++; if (real && !m) wrong++; }
  ok(wrong <= 3 && hull < ball * 0.8, 'the real boxes of a station: ' + hull + ' of 400 shots held back, ' + ball + ' with a ball around her, ' + wrong + ' would have hit her');
}
{ // a battle: PROTECT ME calls the nearest to him; when he goes they fight on by themselves
  const cfg = { preset: 'D/2' }; SF.wingOptions = Object.assign({}, OFF, { ownOrders: true }); const g = new SF.Game(new SF.World(ctx.SF_MAPS[SF.battleMap(SF.battleConfig(cfg))]), { battle: cfg }), B = g.battle;
  for (let i = 0; i < 30; i++) g.tick(); ok(no(SF.giveOrder(g, 'me'), 'NOBODY FLIES WITH YOU') && SF.orderState(g).friends.length === 0, 'who only watches a battle commands nobody');
  B.join({ perf: { engine: 4, control: 4, shields: 6, weapons: [6, 99, 99, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0] }, god: true }); const ctl = new SF.PlayerControls(); g.tick(ctl, { camera: null });
  const r = SF.giveOrder(g, 'me'); ok(r.ok && r.n >= 1 && r.n <= 7 && SF.orderState(g).friends.length === r.n, 'joined: ' + r.n + ' of them fly with him'); for (let i = 0; i < 200; i++) g.tick(ctl, { camera: null });
  B.leave(); for (let i = 0; i < 50; i++) g.tick(); ok(g.mm.entries.every((e) => !e || !e.sdb.wing && !e.sdb.guard && (!e.alive || e.sdb.side !== 1 || (e.type >> 4) !== 1 || e.sdb.mode === 0)) && SF.orderState(g).friends.length === 0, 'when he leaves they fight on by themselves');
}
{ // what it costs: the fullest mission, every switch on, everybody at work. The middle tick, so that a busy computer does not count
  const f = start('H/12', { opts: ['ownOrders', 'wingSense', 'wingSpeed', 'wingCare'] }), g = f.g, tick = g.tick.bind(g), ms = []; g.tick = (a, b) => { const t = process.hrtime.bigint(); tick(a, b); ms.push(Number(process.hrtime.bigint() - t) / 1e6); };
  f.run(900); const v = ms.slice(100).sort((a, b) => a - b), mid = v[v.length >> 1], most = v[Math.floor(v.length * 0.95)]; ok(mid < 4, 'a tick of H/12 with everything on: ' + mid.toFixed(2) + ' ms, 95 of 100 under ' + most.toFixed(2)); console.log('a tick of H/12 with every switch on: ' + mid.toFixed(2) + ' ms, 95 of 100 under ' + most.toFixed(2) + ' ms');
}
{ // the same keys, the same flight
  const fly = () => { const f = start('E/2', { opts: ['ownOrders', 'wingSense', 'wingSpeed', 'wingCare'], fire: true }), out = []; f.run(700, () => { if (f.t === 30) f.order('mother'); if (f.t === 300) f.order('me'); if (f.t === 500) f.order('hold'); if (f.t % 25 === 0) out.push(f.crc()); }); return out.join(); };
  ok(fly() === fly(), 'the same keys give the same flight');
}
console.log(P + ' passed, ' + F + ' failed'); process.exit(F ? 1 : 0);
