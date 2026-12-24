// node tests/spacesim_test.js — what is ours in the simulation of space: the cruisers that keep their formation (holdFormation, sf_mission.js) and the
// patrols of a free flight in space (sf_fighters.js). With the switches off tests/space_test.js and fighter_test.js compare every frame with the original.
'use strict';
const S = require('./sim_state.js');
let P = 0, F = 0; const ok = (c, t) => { if (c) P++; else { F++; console.log('FAIL ' + t); } return c; };
const c0 = S.loadGame([]), ctx = S.loadGame([...new Set(['M/6', 'H/10', 'T/8', 'T/1'].map((id) => c0.SF.missionById(id).map))]), SF = ctx.SF, P24 = 16777216;
const NOTHING = { ownOrders: false, wingSense: false, wingSpeed: false, wingCare: false };
const fresh = () => { SF.wingOptions = Object.assign({}, NOTHING); SF.powerOn = true; SF.podShieldAdder = 7; SF.Destruction.cache = null; for (const k in SF.groundState) SF.groundState[k] = 0; };
const clear = (g) => { for (const q of [g.ship, g.lasers, g.destr, g.bonus, g.arsenal, g.combat, g.fighters, g.mm]) if (q && q.events) q.events.length = 0; };

{ // CRUISERS KEEP FORMATION: 17 and 18 beside 15, in both missions; the leader gone, the first of them takes over
  const fly = (id, on, ticks, kill, hurt) => {
    fresh(); SF.spaceOptions.holdFormation = on; const m = SF.missionById(id), g = new SF.Game(new SF.World(ctx.SF_MAPS[m.map]), { mission: m, god: true }), E = g.mm.entries, ctl = new SF.PlayerControls();
    // where one is as seen from another: [to the right of her, behind her, above her], cells
    const seen = (a, b) => { const i = b.xr >> 10, x = ((a.x - b.x) | 0) / P24, y = ((a.y - b.y) | 0) / P24, sn = SF.sinT(i) / 4096, cs = SF.cosT(i) / 4096; return [x * cs - y * sn, x * sn + y * cs, ((a.z - b.z) | 0) / P24]; };
    let jump = 0; for (let t = 0; t < ticks; t++) { if (t === kill) E[15].shields = 0; if (t === hurt) for (const k of [17, 18]) E[k].whoHit = g.proxy; const was = [17, 18].map((k) => E[k].speed); g.tick(ctl, { camera: null }); clear(g); if (on && t > 1) [17, 18].forEach((k, n) => { if (E[k].alive) jump = Math.max(jump, Math.abs(E[k].speed - was[n])); }); }
    SF.spaceOptions.holdFormation = false; return { g, E, seen, jump };
  };
  for (const id of ['M/6', 'H/10']) {
    const a = fly(id, false, 600), b = fly(id, true, 700, -1, 450), A = [17, 18].map((k) => a.seen(a.E[k], a.E[15])), B = [17, 18].map((k) => b.seen(b.E[k], b.E[15]));
    ok(A.every((p) => Math.hypot(p[0], p[1], p[2]) > 40), id + ': in the original both fly off on their own: ' + A.map((p) => Math.hypot(...p).toFixed(0)));
    ok(B.every((p) => Math.abs(Math.abs(p[0]) - 7) < 1 && Math.abs(p[1] - 5.6) < 1 && Math.abs(p[2]) < 0.5) && B[0][0] * B[1][0] < 0, id + ': now they fly beside her, one on each side, also after a hit: ' + B.map((p) => p.map((v) => v.toFixed(1)).join('/')));
    ok(b.jump <= 11, id + ': and their speed never jumps: ' + b.jump); ok(b.E[15].speed === 640, id + ': the leader flies as in 1995');
    if (id === 'M/6') continue; const c = fly(id, true, 950, 400), q = c.seen(c.E[18], c.E[17]); ok(!c.E[15].alive && Array.isArray(c.E[17].sdb.command) && c.E[17].sdb.mode === 1, id + ': the leader is gone, the first one takes over her path');
    ok(Math.abs(Math.abs(q[0]) - 14) < 1.5 && Math.abs(q[1]) < 1.5, id + ': and the other one flies beside him: ' + q.map((v) => v.toFixed(1)).join('/'));
  }
}
{ // a free flight in space with fighters: a patrol after half a minute, the next when it is gone; without fighters nothing, and not one draw
  const fly = (id, on, ticks, each) => { fresh(); const m = SF.missionById(id), g = new SF.Game(new SF.World(ctx.SF_MAPS[m.map]), { god: true }), ctl = new SF.PlayerControls(); if (on !== undefined) g.setFighters(on); const seen = []; for (let t = 0; t < ticks; t++) { g.tick(ctl, { camera: null }); if (g.fighters) for (const e of g.fighters.events) if (e.type === 'patrol') seen.push({ t, n: e.n, d: Math.hypot((e.ship.x - g.proxy.x) | 0, (e.ship.y - g.proxy.y) | 0) / P24 }); if (each) each(g, t); clear(g); } return { g, seen, out: () => g.ships.items.filter((e) => e.alive && e.patrol) }; };
  const draws = (f) => { let n = 0; const old = SF.rng.next; SF.rng.next = function () { n++; return old.call(this); }; try { f(); } finally { SF.rng.next = old; } return n; };
  const a = fly('T/8', true, 800); ok(a.seen.length === 1 && a.seen[0].t >= 740 && a.seen[0].t <= 760, 'the first patrol after half a minute: ' + a.seen.map((s) => s.t)); ok(a.seen[0].n >= 2 && a.seen[0].n <= 4 && a.out().length === a.seen[0].n, 'two to four of them: ' + a.seen[0].n);
  ok(a.seen[0].d > 70, 'from far away: ' + a.seen[0].d.toFixed(0) + ' cells'); ok(a.out().every((e) => e.sdb.side === 0 && e.sdb.command === a.g.proxy), 'and they come for him');
  const b = fly('T/8', true, 2900, (g, t) => { if (t % 200 === 199) for (const e of g.ships.items) if (e.patrol) e.shields = 0; }); ok(b.seen.length >= 2 && b.seen.every((s, k) => !k || (s.t - b.seen[k - 1].t >= 1000 && s.t - b.seen[k - 1].t <= 2300)), 'the next one a while after the last one is gone: ' + b.seen.map((s) => s.t));
  let most = 0; fly('T/8', true, 2200, (g) => { most = Math.max(most, g.ships.items.filter((e) => e.alive && e.patrol).length); }); ok(most <= 4, 'never a second one while the first is there: ' + most);
  const none = draws(() => fly('T/8', undefined, 900)); let quiet = null; const off = draws(() => { quiet = fly('T/8', false, 900); }); ok(quiet.seen.length === 0 && none === off, 'fighters off: nobody, and not one draw more: ' + none + ', ' + off);
  const gone = fly('T/8', true, 700); gone.g.setFighters(false); const n = draws(() => { for (let t = 0; t < 300; t++) { gone.g.tick(new SF.PlayerControls(), { camera: null }); clear(gone.g); } }); ok(gone.out().length === 0 && gone.g.fighters.patrols === null, 'switched off before they come: they stay away (' + n + ' draws)');
  ok(fly('T/1', true, 900).g.fighters.patrols === null, 'over ground the hangars send them, no patrol');
}
console.log(P + ' passed, ' + F + ' failed'); process.exit(F ? 1 : 0);
