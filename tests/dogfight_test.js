// node tests/dogfight_test.js — the player against the enemy fighters, with every weapon, in CLASSIC and in MODERN (3a).
// A robot pilot flies mission E/1 (ten fighters hunting the player) the way the page does: the real frame (SF.Game), the
// draw pass's camera and lock (SF.DrawCamera, SF.LockOn), the selected weapon's fire key. It steers its nose at the
// nearest fighter with a limited turn rate; nothing else is helped. This is not an oracle test (tests/fighter_test.js is):
// it checks that the pieces work together: weapons hurt fighters, kills are scored, marked and paid in crystals, the locks
// find them, the gameplay options reach them, and god mode holds.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), P24 = 16777216;
let passes = 0, fails = 0;
const ok = (c, m) => { if (c) passes++; else { fails++; console.log('FAIL', m); } return c; };
const JS = ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction', 'sf_crystals', 'sf_player', 'sf_combat',
  'sf_mission', 'sf_fighters', 'sf_game', 'sf_lockon', 'sf_camera'].map((f) => 'demo/js/' + f + '.js');
const data = fs.readdirSync(path.join(ROOT, 'demo/data')).filter((f) => /^(graphics_|missions|recipes).*\.js$/.test(f)).sort().map((f) => 'demo/data/' + f);
const cache = JS.concat(data, ['demo/maps/EARTH1_E_22BLNK.js']).map((f) => new vm.Script(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f }));
function load(modern) {
  const c = { console, Buffer }; c.window = c; c.globalThis = c; vm.createContext(c); for (const s of cache) s.runInContext(c);
  if (modern) c.SF.applyGameplayPreset('modern');
  return c;
}
const wrap = (d) => ((d + 128) % 256 + 256) % 256 - 128;

function fly(o) {                              // { weapon, modern, god, ticks, hold (never fire), seed }
  const c = load(o.modern), SF = c.SF, W = SF.WEAPON, T = o.ticks || 1500, TAU = Math.PI * 2, ROT = SF.ROT;
  const m = SF.missionById('E/1'), g = new SF.Game(new SF.World(c.SF_MAPS[m.map]), { mission: m, god: o.god }), sh = g.ship, P = g.proxy, ctl = new SF.PlayerControls(), cam = new SF.DrawCamera(4710400);
  const r = { kills: 0, deaths: 0, hits: 0, marks: 0, locked: 0, ticks: 0, bonus: 0, hurt: 0, onMe: 0, lost: 0, score0: g.destr.score, friend: 0, cycled: 0, types: new Set(), minSh: 1e9 };
  const seen = new Set(); let was = 0; ctl.weapon = o.weapon; for (let i = 0; i < (o.seed || 0); i++) SF.rng.next();      // (seed: another flight)
  const near = () => { let b = null, bd = 1e9; for (const e of g.ships.items) if (e.alive && e.kind === 'fighter' && e.sdb.side === 0) { const d = Math.hypot(wrap(e.x / P24 - sh.x), wrap(e.y / P24 - sh.y), e.z / P24 - sh.z); if (d < bd) { bd = d; b = e; } } return b && { e: b, d: bd }; };
  const turn = (a, want, max) => { let d = ((want - a) % ROT + ROT * 1.5) % ROT - ROT / 2; d = Math.max(-max, Math.min(max, d)); return Math.round(a + d) & SF.ROT_LIMIT; };
  for (let t = 0; t < T; t++) {
    const n = near(); if (!n && t > 60) break;
    if (o.weapon !== W.LASER) sh.perf.weapons[o.weapon] = 50;
    let aim = 9;
    const pin = () => {
      if (!n || sh.shields <= 0) return;
      if (o.hold) { sh.y_rot = sh.z_rot = 0; sh.speed = 500; sh.z = 9; return; }     // slow and straight: a sitting duck
      const k = o.weapon === W.LASER ? n.d / 1.4 : 0, e = n.e, dx = wrap(e.x / P24 + (e.xv || 0) / P24 * k - sh.x), dy = wrap(e.y / P24 + (e.yv || 0) / P24 * k - sh.y), dz = e.z / P24 + (e.zv || 0) / P24 * k - sh.z;
      const h = Math.atan2(-dx, -dy) / TAU * ROT, p = Math.atan2(dz, Math.hypot(dx, dy)) / TAU * ROT;
      sh.x_rot = turn(sh.x_rot, h, 14000); sh.y_rot = turn(sh.y_rot, p, 14000); sh.z_rot = 0; sh.speed = 1900; if (sh.z < 4) sh.z = 4;
      aim = Math.abs(((h - sh.x_rot) % ROT + ROT * 1.5) % ROT - ROT / 2) / ROT * 360;
    };
    pin(); ctl.fire = o.hold || !n || aim > 5 || n.d > (o.weapon === W.MINE || o.weapon === W.MEGA_BOMB ? 5 : 26) ? null : o.weapon; if (o.weapon === W.MEGA_BOMB && t % 40) ctl.fire = null;
    const hurtBefore = P.shields; g.tick(ctl, { pin: null });
    g.lockPass(cam.tick(sh, 'chase', false, null));
    const hit = SF.playerHits(g); r.hits += hit.hit; r.marks += hit.kill;
    if (P.target && typeof P.target === 'object') { r.locked++; if (P.target.kind === 'fighter') r.types.add('fighter'); if (P.target.sdb && P.target.sdb.side === 1) r.friend++; }
    if (o.modern && t % 50 === 25 && g.combat.aim.list.length > 1) { const was = g.combat.aim.t, a = g.combat.aim.cycle(false); if (a && a !== was && g.combat.aim.byHand) r.cycled++; }
    for (const e of g.combat.events) if (e.type === 'laserHit' && e.player && e.owner && e.owner.kind === 'fighter') { r.onMe++; const at = SF.attackerAt(e.owner); if (!at || !isFinite(at.x)) r.lost++; }
    for (const e of g.combat.events) if (e.type === 'playerDestroyed') r.deaths++;
    if (P.shields < hurtBefore) r.hurt += hurtBefore - P.shields; r.minSh = Math.min(r.minSh, P.shields);
    for (const e of g.fighters.events) if (e.type === 'death' && !seen.has(e.ship)) { seen.add(e.ship); r.kills++; }
    g.fighters.events.length = 0; for (const x of [g.combat.events, g.lasers.events, g.arsenal.events, g.destr.events, sh.events, g.bonus.events]) if (x) x.length = 0;
    const b = g.ships.items.filter((e) => e.kind === 'bonus').length; if (b > was) r.bonus += b - was; was = b; r.ticks++;
  }
  r.left = near() ? 1 : 0; r.score = g.destr.score - r.score0; r.status = g.combat.status.status; r.air = g.mm.enemyAirCount;
  return r;
}
const NAME = ['LASER', 'ATG', 'ATA', 'MEGA_BOMB', 'BEAM_LASER', 'MULTI_MISSILE', 'MINE'];
if (require.main === module) {
  const t0 = Date.now(), show = process.argv.includes('--show'), line = (n, r) => { if (show) console.log(n.padEnd(26), JSON.stringify(Object.assign({}, r, { types: undefined }))); };
  for (const w of [0, 2, 3, 4, 5, 6]) for (const modern of [false, true]) {
    const r = fly({ weapon: w, modern, god: true }), n = NAME[w] + (modern ? ' MODERN' : ' CLASSIC'); line(n, r);
    ok(r.kills > 0, n + ': fighters go down (' + r.kills + ')');
    ok(r.score > 0 && r.air >= r.kills, n + ': kills are scored (' + r.score + ') and counted (' + r.air + ')');
    ok(r.marks > 0 || [1, 2, 3].some((seed) => fly({ weapon: w, modern, god: true, seed }).marks > 0), n + ': the hit and kill marks come');
    ok(r.deaths === 0, n + ': god mode holds');
    ok(r.lost === 0, n + ': every hit on the player has a place it came from');
    if (w === 2 || w === 4) ok(r.types.has('fighter') && r.friend === 0, n + ': the lock takes fighters');
    if (modern && w === 2) ok(r.cycled > 0, n + ': U takes the next one');
  }
  // (one flight of two minutes is chance: three of them)
  const sum = (o) => [0, 1, 2].map((seed) => fly(Object.assign({ seed }, o))).reduce((x, y) => { for (const k of ['hurt', 'onMe', 'deaths', 'kills']) x[k] += y[k]; return x; });
  const a = sum({ weapon: 0, modern: false, god: false, hold: true, ticks: 3000 }), b = sum({ weapon: 0, modern: true, god: false, hold: true, ticks: 3000 }); line('no god, holding CLASSIC', a); line('no god, holding MODERN', b);
  ok(a.hurt > 0 && b.hurt > 0, 'without god mode the fighters hurt'); ok(a.onMe > 0 && b.onMe > 0, 'their lasers hit the player');
  ok(a.deaths > 0 && a.deaths >= b.deaths, 'and kill a pilot who does nothing, less often in MODERN (' + a.deaths + ', ' + b.deaths + ')');
  console.log(((Date.now() - t0) / 1000).toFixed(1) + ' s'); console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
}
module.exports = { fly };
