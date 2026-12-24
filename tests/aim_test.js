// node tests/aim_test.js — what the pilot means (SF.Aim, demo/js/sf_lockon.js; invented, block A): the one target, chosen by the nose or by
// hand; the lead (where the nose must point for a laser shot); the soft pull of the shots. Real games in node, no page.
'use strict';
const path = require('path'), ROOT = path.join(__dirname, '..'), P24 = 16777216, DEG = 180 / Math.PI;
const { boot } = require(path.join(ROOT, 'tools', 'combat_metrics.js'));
let passes = 0, fails = 0;
function ok(c, what) { if (c) passes++; else { fails++; console.log('FAIL', what); } }
const c = boot(['demo/maps/ACADEMY1_BLNKBLNK.js', 'demo/maps/EARTH1_BLNKBLNK.js', 'demo/maps/BLANK_M_04BLNK.js']), SF = c.SF, MAP = c.SF_MAPS.ACADEMY1_BLNKBLNK;
const modern = () => { SF.applyGameplayPreset('modern'); }, seedOf = () => JSON.stringify(SF.rng.state ? SF.rng.state : SF.rng.seed != null ? SF.rng.seed : SF.rng);

// a battle over the academy's sea of hills: f friends, e enemies of a kind, b big enemies; the ship is put where nothing disturbs
function arena(o) {
  modern(); const q = Object.assign({ f: 0, e: 1, type: 17, b: 0, fb: 0, seed: 5, level: 0 }, o);
  const g = new SF.Game(new SF.World(MAP), { battle: { map: 'ACADEMY1_BLNKBLNK', rule: 'endless', mode: 'join', seed: q.seed, friend: { fighters: q.f, type: 16, big: q.fb }, enemy: { fighters: q.e, type: q.type, big: q.b } }, god: true, perf: SF.hangar.perf(SF.hangar.bare()) });
  const ctl = new SF.PlayerControls(); for (let i = 0; i < 3; i++) g.tick(ctl, { pin: null }); g.ship.perf.weapons[0] = q.level;
  hold(g.ship, 1500); clear(g); return { g, ctl, A: g.combat.aim, foes: g.mm.entries.filter((e) => e.alive && e.sdb.side === 0), friends: g.mm.entries.filter((e) => e.alive && e.sdb.side === 1 && e !== g.proxy) };
}
function hold(sh, speed) { sh.x = 128; sh.y = 128; sh.z = 40; sh.x_rot = sh.x_dir = sh.y_rot = sh.y_dir = sh.z_rot = 0; sh.speed = speed; sh.x_vel = 0; sh.y_vel = -Math.round(speed / 4096 * P24); sh.z_vel = 0; }
function clear(g) { for (const q of [g.mm, g.fighters, g.combat, g.lasers, g.arsenal, g.destr, g.bonus, g.ship, g.battle]) if (q.events) q.events.length = 0; }
// puts an entry d cells away, r degrees to the right of the ship's (level) heading and u degrees up, flying v cells a tick
function put(g, e, d, r, u, v) {
  const h = g.ship.x_rot / SF.ROT * Math.PI * 2 + (r || 0) / DEG, p = (u || 0) / DEG, x = g.ship.x - Math.sin(h) * Math.cos(p) * d, y = g.ship.y - Math.cos(h) * Math.cos(p) * d, z = g.ship.z + Math.sin(p) * d; v = v || [0, 0, 0];
  e.x = SF.toFixed24(x); e.y = SF.toFixed24(y); e.z = Math.round(z * P24); e.xv = Math.round(v[0] * P24); e.yv = Math.round(v[1] * P24); e.zv = Math.round(v[2] * P24); e.px = (e.x - e.xv) >>> 0; e.py = (e.y - e.yv) >>> 0; e.pz = e.z - e.zv; e.born = false; return e;
}
const far = (g, list) => list.forEach((e, i) => put(g, e, 95, 150 + i * 5, 0));

// ---- 0 the ground: what he flies at, and only while no enemy flies in front of him
{
  const { g, A, foes } = arena({ e: 3 }), P = g.world.poly, H = g.world.height; far(g, foes);
  // a clean piece of land with two guns on it: 14 cells ahead, one 8 degrees to the left, one 11 to the right
  for (let i = 0; i < P.length; i++) P[i] = 0; H.fill(17); const at = (d, r) => ((Math.round((128 - Math.cos(r / DEG) * d) / 2) & 127) << 7) | (Math.round((128 + Math.sin(r / DEG) * d) / 2) & 127), left = at(26, -8), right = at(26, 14), side = at(20, 40), away = at(38, 0); P[left] = P[right] = P[side] = P[away] = 1; g.ship.z = 2;
  A.drop(); A.tick(); ok(A.t === left && A.c.kind === 'ground', 'the gun nearest to the nose is meant'); ok(!A.list.some((c) => c.t === side || c.t === away), 'not one at the side, not one far away');
  A.drop(); A.fired(right); A.tick(); ok(A.t === right, 'the one that has just shot at him comes first'); for (let i = 0; i < 90; i++) A.tick(); ok(A.t === left, 'and three seconds later no more');
  put(g, foes[0], 16, 14); A.drop(); A.tick(); ok(A.t === foes[0], 'an enemy that flies in front of him comes before a gun that lies nearer to the nose'); far(g, foes); A.tick(); A.tick(); ok(A.t === left, 'when he is gone the ground counts again');
  put(g, foes[0], 16, 14); g.atgSelected = true; A.drop(); A.tick(); ok(A.t === left, 'with an ATG the gun is meant all the same'); g.atgSelected = false;
  if (g.groundList) { g.groundList.push([(side & 127) * 2, (side >> 7) * 2, 0, 0]); far(g, foes); A.drop(); A.tick(); ok(A.list.some((c) => c.t === side && c.must), 'a target of the mission counts wherever it is'); g.groundList.pop(); }
}
// ---- the multi missile: the first of the three goes to the one he means
{
  const { g, A, foes } = arena({ e: 3 }); put(g, foes[0], 12, 60); put(g, foes[1], 20, 0); put(g, foes[2], 30, -70); A.tick(); ok(A.t === foes[1], '(the one ahead is meant)');
  g.combat.setMultipleTargets(g.proxy); ok(g.proxy.target === foes[1] && g.proxy.target2 === foes[0] && g.proxy.target3 === foes[2], 'multi missile: his target first, then the nearest ones');
  SF.lockOptions.stickyLock = false; g.combat.setMultipleTargets(g.proxy); ok(g.proxy.target === foes[0], 'without STEADY TARGET LOCK the nearest first, as before'); modern();
}
// ---- 1 what can be meant, and which
{
  const { g, A, foes, friends } = arena({ f: 2, e: 3 }); far(g, foes); far(g, friends); A.tick(); ok(A.t === null && !A.lead.on, 'nobody near: nothing is meant');
  put(g, friends[0], 10, 0); A.tick(); ok(A.t === null, 'a friend is never meant, not even dead ahead');
  put(g, foes[0], 14, 12); put(g, foes[1], 14, -30); A.tick(); ok(A.t === foes[0] && !A.byHand, 'the enemy nearest to the nose is meant');
  put(g, foes[1], 14, -10); for (let i = 0; i < 30; i++) A.tick(); ok(A.t === foes[0], 'another one that is only a little nearer does not take over');
  put(g, foes[1], 14, -1); for (let i = 0; i < 12; i++) A.tick(); ok(A.t === foes[1], 'one that is clearly nearer does');
  // two that cross before the nose, a hand that shakes: it must not hop
  far(g, foes); let hops = 0, last = null; for (let i = 0; i < 250; i++) { g.ship.x_rot = g.ship.x_dir = Math.round(Math.sin(i * 1.7) * 1.2 / 360 * SF.ROT) & SF.ROT_LIMIT; const h = g.ship.x_rot; g.ship.x_rot = 0; put(g, foes[0], 14, 6); put(g, foes[1], 14, -6); g.ship.x_rot = h; A.tick(); if (last && A.t !== last) hops++; last = A.t; } ok(hops <= 1, 'a shaking hand between two: no hopping (' + hops + ')');
  g.ship.x_rot = g.ship.x_dir = 0; far(g, foes); put(g, foes[0], 45, 8); put(g, foes[1], 9, 14); A.drop(); A.tick(); ok(A.t === foes[1], 'near and dangerous comes before far');
  far(g, foes); put(g, foes[0], 20, 10); put(g, foes[1], 20, -8); foes[0].sdb.kill = 1; A.drop(); A.tick(); ok(A.t === foes[0] && A.c.must, 'what must die counts more'); foes[0].sdb.kill = 0;
  far(g, foes); put(g, foes[0], 57, 69); foes[0].sdb.kill = 1; put(g, foes[1], 17, 82); foes[1].target = g.proxy; foes[1].sdb.mode = 0; A.drop(); A.tick(); ok(A.t === foes[1], 'outside the picture the near one that hunts him comes before the far one that must die'); foes[0].sdb.kill = 0; foes[1].target = null;
  // aiming ahead of a crossing fighter means it just as well: the lead counts as near
  far(g, foes); put(g, foes[0], 20, 16, 0, [0.45, 0, 0]); put(g, foes[1], 20, -9, 0); const u = [0, 0, 0]; A.drop(); A.tick(); const q = A.list.find((x) => x.t === foes[0]); A.meet(q.p, q.v, null, u); const lead = Math.atan2(-u[0], -u[1]) * DEG;
  g.ship.x_rot = g.ship.x_dir = Math.round(lead / 360 * SF.ROT) & SF.ROT_LIMIT; const w = g.ship.x_rot; g.ship.x_rot = 0; put(g, foes[0], 20, 16, 0, [0.45, 0, 0]); g.ship.x_rot = w; A.drop(); A.tick(); ok(Math.abs(lead) > 1 && A.t === foes[0], 'the one he leads is the one he means');
}
// ---- 2 by hand
{
  const { g, A, foes } = arena({ e: 4 }); far(g, foes); put(g, foes[0], 14, 2); put(g, foes[1], 16, -15); put(g, foes[2], 18, 25); A.tick(); ok(A.t === foes[0], 'by the nose first');
  const a = A.cycle(false); ok(a === foes[1] && A.byHand && A.t === a, 'the key takes the next one'); for (let i = 0; i < 60; i++) A.tick(); ok(A.t === foes[1] && A.byHand, 'and it stays, though another one is nearer to the nose');
  const b = A.cycle(false); A.tick(); ok(b === foes[2], 'again: the next'); ok(A.cycle(true) === foes[1], 'back: the one before'); A.tick();
  const seen = new Set([A.t]); for (let i = 0; i < 6; i++) { seen.add(A.cycle(false)); A.tick(); } ok(seen.size >= 3, 'it goes round all of them (' + seen.size + ')');
  while (A.t !== foes[1]) { A.cycle(false); A.tick(); } foes[1].alive = false; A.tick(); ok(A.t === foes[0] && !A.byHand, 'when it is gone the nose chooses again'); foes[1].alive = true;
  far(g, foes); put(g, foes[0], 14, 0); put(g, foes[1], 16, 100); A.drop(); A.tick(); while (A.t !== foes[1]) A.cycle(false); for (let i = 0; i < 50; i++) A.tick(); ok(A.t === foes[1], 'he may look elsewhere for a moment'); for (let i = 0; i < 80; i++) A.tick(); ok(A.t === foes[0], 'but who stays on another one means that one');
  while (A.t !== foes[1]) A.cycle(false); put(g, foes[1], 14, 100); put(g, foes[0], 14, 60); for (let i = 0; i < 300; i++) A.tick(); ok(A.t === foes[1], 'nobody before the nose: the chosen one stays');
  far(g, foes); A.drop(); A.tick(); ok(A.cycle(false) === null, 'nobody there: the key finds nothing');
  put(g, foes[0], 14, 0); g.proxy.suspended = true; A.tick(); ok(A.t === null, 'a dead pilot means nothing'); g.proxy.suspended = false;
}
// ---- 3 things on the ground, and the lock
{
  modern(); const W = SF.WEAPON, g = new SF.Game(new SF.World(c.SF_MAPS.EARTH1_BLNKBLNK), { god: true }), P = g.world.poly, D = g.destr, A = g.combat.aim, sh = g.ship; let gun = 0, house = 0, tree = 0; for (let r = 1; r < 16384; r++) { if (!gun && P[r] >= 1 && P[r] <= 6) gun = r; if (!house && P[r] >= 9 && P[r] < 20) house = r; if (!tree && P[r] === 25) tree = r; }
  const look = (r, d) => { const x = (r & 127) * 2, y = (r >> 7) * 2; sh.x = SF.wrap(x); sh.y = SF.wrap(y + d); sh.z = Math.max(0, g.world.height[(y << 8) | x] - 17) / 8 + 1.5; sh.x_rot = sh.x_dir = sh.y_rot = sh.y_dir = 0; };
  ok(gun && house && tree, 'the map has a gun, a house and a tree (' + [gun, house, tree] + ')'); g.ataSelected = g.atgSelected = false; A.drop(); look(gun, 14); A.tick(); ok(A.list.some((q) => q.t === gun && q.kind === 'ground'), 'a gun can be meant with the laser');
  look(house, 14); A.tick(); ok(!A.list.some((q) => q.kind === 'house'), 'a plain house only with a missile for the ground'); g.atgSelected = true; A.tick(); ok(A.list.some((q) => q.t === house), 'then it can');
  look(tree, 14); A.tick(); ok(!A.list.some((q) => q.t === tree), 'a tree never'); ok(!A.list.some((q) => P[q.t] >= 60 || D.replacementIds().has(P[q.t])), 'nor clouds and rubble');
  look(gun, 14); A.drop(); A.tick(); while (A.t !== gun && A.cycle(false) !== gun) A.tick(); ok(A.lock() === gun, 'the missile lock is what he means'); g.atgSelected = false; g.ataSelected = true; A.tick(); ok(A.lock() === null, 'a missile for the air does not lock a gun'); g.ataSelected = false; A.tick(); ok(A.lock() === null, 'no missile, no lock');
}
// ---- 4 the lead: shots fired exactly along it hit, at every laser level; `good` says so before
// one duel in the air: the foe flies as told ({ h, v, w: heading, cells a tick, turn a tick, vz }), the ship aims where `aim` says and fires one salvo
function range(o) {
  const { g, ctl, A, foes } = arena(Object.assign({ seed: 3 }, o)), sh = g.ship, TAU = Math.PI * 2; SF.aimOptions.softAim = !!o.pull; SF.flightOptions.steadyNose = true; let R = o.rnd || 7, foe = foes[0]; const rnd = () => { R = (R * 16807) % 2147483647; return R / 2147483647; };
  const move = (e) => { e.px = e.x; e.py = e.y; e.pz = e.z; e.born = false; const q = e.q; if (!q) return; q.h += q.w; e.xv = Math.round(-Math.sin(q.h) * q.v * P24); e.yv = Math.round(-Math.cos(q.h) * q.v * P24); e.zv = Math.round(q.vz * P24); e.x = (e.x + e.xv) >>> 0; e.y = (e.y + e.yv) >>> 0; e.z += e.zv; };
  g.fighters.shipControl = move; const out = { shots: 0, hits: 0, good: 0, right: 0, friend: 0, off: 0, salvo: 0 };
  for (let k = 0; k < (o.n || 60); k++) {
    g.lasers.items.length = 0; for (const e of g.ships.items) if (e.kind === 'fighter' && e !== foe) { put(g, e, 90, 180); e.q = null; }
    const D = (o.d ? o.d[0] : 4) + rnd() * (o.d ? o.d[1] - o.d[0] : 28), dir = rnd() * TAU; let want = null, h0 = dir; const sp = Math.round(rnd() * 2600);
    sh.x = 100; sh.y = 100; sh.z = 30; foe.shields = 9999; foe.x = SF.toFixed24(100 - Math.sin(dir) * D); foe.y = SF.toFixed24(100 - Math.cos(dir) * D); foe.z = Math.round((30 + (rnd() - 0.5) * 4) * P24); foe.px = foe.x; foe.py = foe.y; foe.pz = foe.z; foe.q = { h: rnd() * TAU, v: o.v == null ? 0.2 + rnd() * 0.28 : o.v, vz: (rnd() - 0.5) * 0.1, w: o.curve ? (rnd() - 0.5) * 0.04 : 0 }; A.drop();      // (it was put somewhere else: what was known of its flight is gone)
    const pin = () => { sh.speed = sp; sh.z_rot = 0; sh.x_rot = sh.x_dir = want ? want[0] : Math.round(h0 / TAU * SF.ROT) & SF.ROT_LIMIT; sh.y_rot = sh.y_dir = want ? want[1] : 0; }; ctl.fire = null; ctl.weapon = 0; ctl.laserSelected = true;
    const to = (x, y, z) => { const l = Math.hypot(x, y, z); return [Math.round(Math.atan2(-x, -y) / TAU * SF.ROT) & SF.ROT_LIMIT, Math.round(Math.asin(z / l) / TAU * SF.ROT) & SF.ROT_LIMIT]; };
    for (let i = 0; i < 6; i++) { g.tick(ctl, { pin }); clear(g); const L = A.lead; if (i < 5 && A.c && A.c.t === foe && L.on) {      // (the last tick with the nose at rest: that is what `good` speaks of)
      const m = o.miss ? o.miss(L, D) : [0, 0]; const a = to(L.x, L.y, L.z); want = [a[0] + Math.round(m[0] / 360 * SF.ROT) & SF.ROT_LIMIT, a[1] + Math.round(m[1] / 360 * SF.ROT) & SF.ROT_LIMIT]; } }
    if (!want || A.t !== foe) { out.off++; continue; } if (o.guest) o.guest(g, foe, D, dir); const good = A.lead.good; ctl.fire = 0; g.tick(ctl, { pin }); ctl.fire = null; const mine = g.lasers.items.filter((L) => L.owner === SF.PLAYER_REF); if (mine.length > out.salvo) out.salvo = mine.length;
    let hit = 0, friend = 0; for (let i = 1; i <= 42; i++) { clear(g); g.tick(ctl, { pin }); for (const e of g.combat.events) if (e.type === 'laserHit' && e.owner === SF.PLAYER_REF) { if (e.ship === foe) hit = hit || i; else if (e.ship.sdb && e.ship.sdb.side === 1) friend = 1; } if (hit && !o.guest) break; }
    out.shots++; if (hit) out.hits++; if (good) out.good++; if (!!hit === good) out.right++; if (friend) out.friend++;
  }
  return out;
}
{
  for (const level of [0, 1, 2, 3, 4, 5, 6]) { const r = range({ level, n: 40 }); ok(r.shots > 25 && r.hits / r.shots > 0.97, 'laser level ' + (level + 1) + ' (' + r.salvo + ' shots a salvo): aimed at the lead, a straight flier is hit (' + r.hits + ' of ' + r.shots + ')'); ok(r.right / r.shots > 0.94, 'and `good` said so before (' + r.right + ')'); }
  const r = range({ curve: true, n: 120 }); ok(r.hits / r.shots > 0.8, 'a flier in a steady curve is mostly hit too (' + r.hits + ' of ' + r.shots + ')'); ok(r.right / r.shots > 0.85, '`good` is mostly right there (' + r.right + ')');
  const w = range({ n: 60, d: [12, 28], miss: (L, D) => [(D % 2 < 1 ? 1 : -1) * (6 + 80 / D), 0] }); ok(w.hits === 0 && w.good === 0, 'a shot far beside is not called good and does not hit (' + w.hits + ', ' + w.good + ' of ' + w.shots + ')');
  const { g, A, foes } = arena({ e: 1 }); far(g, foes); put(g, foes[0], 70, 0); A.tick(); ok(A.t === null, 'over 60 cells away nobody is meant'); put(g, foes[0], 56, 0, 0, [0, -0.1, 0]); A.tick(); ok(A.t === foes[0] && !A.lead.on && !A.lead.good, 'too far for the laser: no lead mark'); put(g, foes[0], 30, 0); A.tick(); ok(A.lead.on, 'in range it is there');
}
// ---- 5 big ones: cruisers (thin plates, the middle of the hull is aimed at), and what flies there is hit
{
  const { g, ctl, A } = arena({ e: 0, b: 2, seed: 4 }), sh = g.ship, big = g.mm.entries.filter((e) => e.alive && e.kind === 'big' && e.sdb.side === 0); ok(big.length > 0, 'the enemy has cruisers'); const e = big[0]; if (e) {
    let shots = 0, hits = 0, seen = 0; const TAU = Math.PI * 2; for (let k = 0; k < 24; k++) {
      let want = null; const a = k / 24 * TAU, D = 8 + (k % 5) * 5, pin = () => { sh.speed = 1200; sh.z_rot = 0; if (want) { sh.x_rot = sh.x_dir = want[0]; sh.y_rot = sh.y_dir = want[1]; } }; e.shields = 30000; sh.x = SF.wrap(e.x / P24 + Math.sin(a) * D); sh.y = SF.wrap(e.y / P24 + Math.cos(a) * D); sh.z = Math.max(3, e.z / P24 + 2 - (k % 3)); sh.x_rot = sh.x_dir = Math.round(a / TAU * SF.ROT) & SF.ROT_LIMIT; sh.y_rot = sh.y_dir = 0; ctl.fire = null; ctl.laserSelected = true;
      for (let i = 0; i < 7; i++) { g.tick(ctl, { pin }); clear(g); const L = A.lead; if (A.t === e && L.on) { seen++; want = [Math.round(Math.atan2(-L.x, -L.y) / TAU * SF.ROT) & SF.ROT_LIMIT, Math.round(Math.asin(L.z) / TAU * SF.ROT) & SF.ROT_LIMIT]; } else { A.pin = e; } }
      if (!want || !A.lead.good) continue; ctl.fire = 0; g.tick(ctl, { pin }); ctl.fire = null; shots++; let hit = false; for (let i = 0; i < 42 && !hit; i++) { clear(g); g.tick(ctl, { pin }); hit = g.combat.events.some((q) => q.type === 'laserHit' && q.ship === e && q.owner === SF.PLAYER_REF); } if (hit) hits++; clear(g);
    }
    ok(seen > 60 && shots >= 12, 'a cruiser is meant and led (' + shots + ' shots called good of 24)'); ok(hits / Math.max(1, shots) > 0.9, 'and hit (' + hits + ' of ' + shots + ')');
  }
}
// ---- 6 the soft pull
{
  const by = (deg) => ({ n: 110, d: [8, 26], miss: () => [deg, 0] }), run = (deg, pull) => range(Object.assign(by(deg), { pull })), pc = (r) => r.hits / r.shots;
  const n0 = run(0, false), p0 = run(0, true), n3 = run(3.2, false), p3 = run(3.2, true), n6 = run(7, false), p6 = run(7, true);
  ok(pc(p0) >= pc(n0) - 0.02, 'a good shot is not spoilt by the pull'); ok(pc(p3) > pc(n3) + 0.12, 'a shot that passes close is bent into the target (' + (pc(n3) * 100).toFixed(0) + ' % -> ' + (pc(p3) * 100).toFixed(0) + ' %)'); ok(pc(p6) < pc(n6) + 0.06, 'a bad one is not (' + (pc(n6) * 100).toFixed(0) + ' % -> ' + (pc(p6) * 100).toFixed(0) + ' %)');
  const g2 = run(2, true), e2 = run(2, false); ok(g2.right / g2.shots > 0.96 && g2.good > e2.good, '`good` knows about the pull (right ' + g2.right + ' times of ' + g2.shots + ', good ' + e2.good + ' -> ' + g2.good + ')');
  // how far, for whom, and the same for the whole salvo
  const { g, A, foes, friends } = arena({ e: 2, f: 1 }), sh = g.ship; far(g, foes); far(g, friends); SF.aimOptions.softAim = true; const nose = () => A.nose.slice(), ang = (a, b) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * DEG;
  let most = 0, wide = 0, none = 0; for (const w of [1, 1.35]) for (let d = 5; d < 34; d += 1) for (let a = -9; a <= 9; a += 0.5) { put(g, foes[0], d, a, a / 3); A.wide = w; A.drop(); A.tick(); const q = A.pull(); if (!q) { if (w === 1) none++; continue; } const k = ang(q, nose()); if (w === 1) most = Math.max(most, k); else wide = Math.max(wide, k); } A.wide = 1;
  ok(most > 1 && most <= SF.AIM_PULL.most, 'it never bends a shot by more than ' + SF.AIM_PULL.most + ' degrees (' + most.toFixed(2) + ')'); ok(wide > most && wide < 5.5, 'a little more for the stick of a gamepad (' + wide.toFixed(2) + ')'); ok(none > 400, 'and most shots not at all');
  put(g, foes[0], 14, 2.8); A.drop(); A.tick(); const q = A.pull(); ok(!!q && ang(q, nose()) > 0.8, 'a shot 2.8 degrees beside a fighter at 14 cells is bent'); g.lasers.items.length = 0; sh.perf.weapons[0] = 5; const pts = SF.LASER_LEVELS[5]; SF.fireSmallFighterLasers(g.lasers, sh, pts, SF.PLAYER_REF, q); const L = g.lasers.items.filter((x) => x.owner === SF.PLAYER_REF); ok(L.length > 1 && L.every((x) => x.xv === L[0].xv && x.yv === L[0].yv && x.zv === L[0].zv), 'the whole salvo leaves in one direction (' + L.length + ' shots)');
  // never at a friend, never towards one, never at two at once
  far(g, foes); put(g, friends[0], 14, 3); A.drop(); A.tick(); ok(A.pull() === null, 'no pull at a friend'); put(g, foes[0], 20, 3.5); put(g, friends[0], 12, 3.0); A.drop(); A.tick(); ok(A.t === foes[0] && A.pull() === null, 'none when a friend stands in the way of the bent shot');
  far(g, friends); put(g, foes[0], 14, 3.2); put(g, foes[1], 14, -3.0); A.drop(); A.tick(); const one = A.pull(), right = A.t === foes[0]; ok(!!one && (one[0] < 0) === right, 'of two only the one he means pulls'); SF.aimOptions.softAim = false; ok(A.pull() === null, 'the option off: no pull');
}
// ---- 7 a friend never pays for the pull: shots at an enemy who has a friend close by
{
  const mk = (pull) => range({ e: 1, f: 1, seed: 6, n: 90, d: [10, 24], pull, miss: (L, D) => [(Math.floor(D * 10) % 2 ? 1 : -1) * 2.6, 0], guest: (g, foe) => { const f = g.mm.entries.find((e) => e.alive && e.sdb.side === 1 && e !== g.proxy && e.kind === 'fighter'); if (f) { f.shields = 9999; f.x = (foe.x + Math.round(1.6 * P24)) >>> 0; f.y = foe.y; f.z = foe.z; f.q = Object.assign({}, foe.q); f.xv = foe.xv; f.yv = foe.yv; f.zv = foe.zv; } } });
  const a = mk(false), b = mk(true); ok(a.friend > 5 && b.friend <= a.friend, 'friends beside the target are not hit more often with the pull (' + a.friend + ' -> ' + b.friend + ' of ' + a.shots + ')'); ok(b.hits > a.hits, 'though the enemy is (' + a.hits + ' -> ' + b.hits + ')');
}
// ---- 8 with the options off nothing is different: the same flight with and without SF.Aim, and no number of the game's chance is drawn
{
  const flight = (aim, opts) => {
    modern(); SF.aimOptions.leadMark = SF.aimOptions.softAim = false; SF.lockOptions.stickyLock = false; Object.assign(SF.aimOptions, opts || {}); const keep = SF.Aim; if (!aim) SF.Aim = null;
    const g = new SF.Game(new SF.World(MAP), { battle: { map: 'ACADEMY1_BLNKBLNK', rule: 'endless', mode: 'join', seed: 11, friend: { fighters: 3, type: 16, big: 0 }, enemy: { fighters: 4, type: 18, big: 0 } }, god: true, perf: SF.hangar.perf(SF.hangar.bare()) }); SF.Aim = keep; const ctl = new SF.PlayerControls(), cam = new SF.DrawCamera ? new SF.DrawCamera() : null; let s = '';
    const pin = () => { let e = null, d = 1e9; for (const q of g.mm.entries) if (q.alive && q.sdb.side === 0 && q.kind === 'fighter') { const k = Math.hypot(SF.wrapDelta(q.x / P24 - g.ship.x), SF.wrapDelta(q.y / P24 - g.ship.y)); if (k < d) { d = k; e = q; } } if (!e) return; const h = Math.atan2(-SF.wrapDelta(e.x / P24 - g.ship.x), -SF.wrapDelta(e.y / P24 - g.ship.y)) + 0.04, v = Math.atan2(e.z / P24 - g.ship.z, d); g.ship.x_rot = g.ship.x_dir = Math.round(h / Math.PI / 2 * SF.ROT) & SF.ROT_LIMIT; g.ship.y_rot = g.ship.y_dir = Math.round(v / Math.PI / 2 * SF.ROT) & SF.ROT_LIMIT; };
    for (let t = 0; t < 900; t++) { ctl.fire = t % 9 < 5 ? 0 : null; g.tick(ctl, { pin }); if (cam) g.lockPass(cam.tick(g.ship, 'chase', false, null)); clear(g); if (t % 50 === 0) s += [g.ship.x, g.ship.y, g.ship.z, g.destr.score, g.lasers.items.length].concat(...g.ships.items.map((e) => [e.x, e.y, e.z, e.shields])).join() + '|'; } return s + seedOf();
  };
  const a = flight(false), b = flight(true); ok(a.length > 2000 && a === b, 'options off: 900 ticks of a battle are the same with and without it'); const m = flight(true, { leadMark: true }); ok(a === m, 'the lead mark only looks: nothing changes'); ok(a !== flight(true, { softAim: true }), '(the pull does change the shots)');
}
// ---- 9 the original stays the original
{ SF.applyGameplayPreset('original'); ok(!SF.aimOptions.leadMark && !SF.aimOptions.softAim && !SF.lockOptions.stickyLock, 'ORIGINAL has none of it'); SF.applyGameplayPreset('classic'); ok(!SF.aimOptions.leadMark && !SF.aimOptions.softAim, 'nor CLASSIC'); modern(); ok(SF.aimOptions.leadMark && SF.aimOptions.softAim, 'MODERN has both'); }
// ---- the other side: an enemy behind him that shoots past him closely aims now and then
{
  // the enemy 9 cells behind, `side` cells beside his way, its nose along his; it shoots every second tick. The bolts hit? (the ship flies on, or turns)
  const chase = (o) => {
    const { g, A, foes } = arena(Object.assign({ e: o.e || 1 }, o)), sh = g.ship, P = g.proxy, seed = seedOf(); let aimed = 0, salvos = 0, first = -1, last = -1, least = 99, hits = 0; if (o.off) SF.aimOptions.softAim = false; const bolts = [];
    for (const e of foes) { e.target = o.other ? null : P; e.sdb.command = o.other ? null : P; }
    for (let t = 0; t < 150; t++) {
      if (o.turn) { sh.x_rot = sh.x_dir = (sh.x_rot + Math.round(o.turn / 360 * SF.ROT)) & SF.ROT_LIMIT; } const h = sh.x_rot / SF.ROT * Math.PI * 2; sh.x_vel = -Math.round(Math.sin(h) * 1500 / 4096 * P24); sh.y_vel = -Math.round(Math.cos(h) * 1500 / 4096 * P24); sh.x = SF.wrap(sh.x + sh.x_vel / P24); sh.y = SF.wrap(sh.y + sh.y_vel / P24);
      P.x = SF.toFixed24(sh.x); P.y = SF.toFixed24(sh.y); P.z = Math.round(sh.z * P24);
      if (t % 2 === 0) for (const e of foes) { const n = g.lasers.items.length, q = [128 + (o.side || 0.4), sh.y + 9, sh.z]; e.x = SF.toFixed24(q[0]); e.y = SF.toFixed24(q[1]); e.z = Math.round(q[2] * P24); e.xr = e.yr = e.zr = 0; e.xv = e.zv = 0; e.yv = -Math.round(1500 / 4096 * P24); g.lasers.add(e.x, e.y, e.z, e.xv, e.yv, e.zv, 0, 0, 1, e, 0); salvos++; bolts.push(g.lasers.items[n]); }
      const was = g.lasers.items.map((L) => L.xv); A.tick(); g.lasers.items.forEach((L, i) => { if (L.xv !== was[i]) { aimed++; if (first < 0) first = t; if (last >= 0) least = Math.min(least, t - last); last = t; } });
      for (const L of g.lasers.items) { L.born = false; L.x = (L.x + L.xv) >>> 0; L.y = (L.y + L.yv) >>> 0; L.z = (L.z + L.zv) | 0; const d = Math.hypot(SF.wrapDelta(L.x / P24 - sh.x), SF.wrapDelta(L.y / P24 - sh.y), L.z / P24 - sh.z); L.d = Math.min(L.d == null ? 99 : L.d, d); L.counter--; } g.lasers.items = g.lasers.items.filter((L) => L.counter > 0);
    }
    hits = bolts.filter((L) => L && L.d < 0.75).length; return { aimed, salvos, first, least, hits, calm: seedOf() === seed };
  };
  const a = chase({}); ok(a.aimed >= 5 && a.aimed <= 8 && a.least >= SF.AIM_FOES.gap && a.first >= 4, 'who flies straight on: ' + a.aimed + ' of ' + a.salvos + ' salvos are aimed, one in ' + a.least + ' ticks at the most, the first ones only warn (tick ' + a.first + ')'); ok(a.hits >= a.aimed - 1, 'and those meet him: ' + a.hits); ok(a.calm, 'no SF.rng');
  const b = chase({ turn: 2.5 }); ok(b.hits <= 2, 'who turns, escapes: ' + b.hits + ' met him'); const d = chase({ off: true }); ok(d.aimed === 0, 'without SHOTS BEND A LITTLE the enemy shoots as before'); modern();
  const f = chase({ e: 3 }); ok(f.aimed <= 8, 'three enemies: still one aimed salvo at a time, ' + f.aimed + ' of ' + f.salvos); ok(chase({ side: 3 }).aimed === 0, 'a shot that passes far away stays as it is'); ok(chase({ other: true }).aimed === 0, 'an enemy that hunts somebody else does not aim at him');
  const keep = SF.AIM_FOES; SF.AIM_FOES = null; ok(chase({}).aimed === 0, 'SF.AIM_FOES = null switches it off'); SF.AIM_FOES = keep;
}
// ---- space: no hills; a height there means nothing, below the zero plane too. Only a rock or a gun on the way hides a target
{
  modern(); const M = c.SF_MISSIONS.missions.find((m) => m.id === 'E/12'), g = new SF.Game(new SF.World(c.SF_MAPS.BLANK_M_04BLNK), { mission: M, god: true, perf: SF.hangar.perf(SF.hangar.bare()) }), A = g.combat.aim, P = g.world.poly, sh = g.ship; ok(g.world.space, 'E/12 flies in space');
  let gun = -1; for (let r = 0; r < 16384 && gun < 0; r++) if (P[r] >= 1 && P[r] <= 3) gun = r; const gx = (gun & 127) * 2, gy = (gun >> 7) * 2; const b = g.destr.rec(P[gun]).boxes[0], mid = (Math.min(b[6], b[9]) + Math.max(b[6], b[9])) / 2 / P24;
  const look = (x, y, z, dx, dy, dz) => { sh.x = SF.wrap(x); sh.y = SF.wrap(y); sh.z = z; return A.behind({ t: { x: 1 }, p: [dx, dy, dz], d: Math.hypot(dx, dy, dz) }); };
  ok(look(gx, gy + 24, -30, 0, -50, 0) === false && look(gx, gy + 24, -8, 0, -50, 6) === false, 'below the zero plane nothing hides an enemy'); ok(look(gx, gy + 24, mid, 0, -50, 0) === true, 'behind a gun he is hidden, 24 cells away'); ok(look(gx, gy + 24, mid + 9, 0, -50, 0) === false && look(gx + 9, gy + 24, mid, 0, -50, 0) === false, 'beside it and above it he is not');
  sh.x = SF.wrap(gx); sh.y = SF.wrap(gy + 24); sh.z = mid; ok(A.behind({ t: gun, p: [0, -24, 0], d: 24 }) === false, 'a gun does not hide itself');
}
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
