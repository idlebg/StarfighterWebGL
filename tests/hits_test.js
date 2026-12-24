// node tests/hits_test.js — the fairer hits of MODERN (T-052): seenHits, softRams, safeStart, weakShields; all of them off is the
// original (the oracle tests prove the same, frame by frame). One hit a missile and one a tick for the beam: tests/ship_test.js.
'use strict';
const { boot } = require('../tools/combat_metrics.js'), P24 = 16777216;
let passes = 0, fails = 0; const ok = (c, m) => { if (c) passes++; else { fails++; console.log('FAIL ' + m); } };
const MAP = 'ACADEMY1_BLNKBLNK', c = boot(['demo/maps/' + MAP + '.js']), SF = c.SF, W = SF.WEAPON;
const missions = c.SF_MISSIONS.missions, sat = missions.find((m) => /SAT/i.test(JSON.stringify(m)));
const drain = (g) => { for (const q of [g.mm, g.fighters, g.combat, g.lasers, g.arsenal, g.destr, g.bonus, g.ship]) if (q && q.events) q.events.length = 0; };

// ---- what a hit costs
{
  const sh = (max, safe) => ({ maxShields: max, safe: safe || 0, ramWait: 0 });
  SF.applyGameplayPreset('original'); ok([0, 1, 7, 30, 175].every((d) => SF.playerDamage(sh(32, 75), d, false) === d && SF.playerDamage(sh(32, 75), d, true) === d), 'everything off: the points of the original, for a new ship too');
  SF.applyGameplayPreset('classic'); ok(SF.playerDamage(sh(32, 75), 30, true) === 30, 'CLASSIC too');
  SF.applyGameplayPreset('modern'); ok(SF.playerDamage(sh(32), 30) === 10 && SF.playerDamage(sh(64), 30) === 15 && SF.playerDamage(sh(224), 30) === 15 && SF.playerDamage(sh(32), 1) === 1, 'MODERN: half, a third with 32 shields, one point at least');
  ok([32, 64, 96, 128, 160, 192, 224].every((m, i, a) => !i || m / SF.playerDamage(sh(m), 300) > a[i - 1] / SF.playerDamage(sh(a[i - 1]), 300)), 'every level of the shields holds longer than the one before');
  const r = sh(64); ok(SF.playerDamage(r, 175, true) === 20 && SF.playerDamage(r, 175, true) === 0 && r.ramWait > 0, 'a crash: 20 of 64 shields at the most, once a second'); ok(SF.playerDamage(sh(32, 5), 30) === 0, 'nothing for a new ship');
}
// ---- in the game: a building at full speed, a missile and the ground, at the start and later
const fly = (mode, o) => { SF.applyGameplayPreset(mode); SF.rng.init(); const g = new SF.Game(new SF.World(c.SF_MAPS[MAP]), Object.assign({ god: false, perf: SF.hangar.perf(SF.hangar.bare()) }, o)); return g; };
{
  const ram = (mode) => {
    const g = fly(mode), sh = g.ship, w = g.world, ctl = new SF.PlayerControls(); let gr = -1; for (let i = 0; i < 16384 && gr < 0; i++) { const t = w.poly[i], r = t > 6 && t < 64 && g.destr.rec(t); if (r && r.boxes.length && r.boxes.some((b) => Math.max(b[6], b[9]) > 3 * P24)) gr = i; }
    const x = (gr & 127) * 2, y = (gr >> 7) * 2, z = Math.max(0, w.height[(y << 8) | x] - 17) / 8 + 1.5; sh.safe = 0; let low = 999, first = 0;
    for (let t = 0; t < 30; t++) g.tick(ctl, { pin: () => { if (first) return; sh.x = (x + 0.2) % 256; sh.y = (y + 3 - t * 0.35 + 256) % 256; sh.z = z; sh.x_rot = sh.x_dir = 0; sh.y_rot = sh.y_dir = sh.z_rot = 0; sh.speed = 1433; if (sh.shields < low) low = sh.shields; if (sh.shields < 32) first = 1; } });
    return sh.shields < low ? sh.shields : low;
  };
  const o = ram('original'), m = ram('modern'); ok(o <= 0, 'the original: into a building at normal speed is the end of 32 shields: ' + o); ok(m > 0 && m <= 24, 'MODERN: it hurts, and he lives: ' + m);
  const hit = (mode, safe) => { const g = fly(mode), sh = g.ship; if (safe != null) sh.safe = safe; const L = { x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, type: 5, owner: 77, counter: 9 }; g.combat.laserHits([L, g.proxy]); return 32 - sh.shields; };
  ok(hit('original') === 11 && hit('classic') === 11 && hit('modern') === 0 && hit('modern', 0) === 4, 'a gun\'s shot: ' + [hit('original'), hit('classic'), hit('modern'), hit('modern', 0)]);
  const g = fly('modern'), ctl = new SF.PlayerControls(); g.ship.z = 60; for (let t = 0; t < 76; t++) { g.tick(ctl); drain(g); } ok(g.ship.safe === 0, 'the three seconds run out'); g.combat.respawn(); ok(g.ship.safe === 75, 'and begin again with a new ship');
}
// ---- the player's shots on what one sees: a quarter of a cell round the boxes of guns, a satellite over its whole length
{
  const shots = (mode) => {
    const g = fly(mode), w = g.world; let n = 0, tried = 0;
    for (let i = 0; i < 16384 && tried < 12; i++) {
      const t = w.poly[i]; if (t < 1 || t > 3) continue; const b = g.destr.rec(t).boxes[0], x = (i & 127) * 2, y = (i >> 7) * 2; tried++;
      const lx = x + Math.max(b[4], b[7]) / P24 + 0.15, lz = Math.max(0, w.height[(y << 8) | x] - 17) / 8 + (b[6] + b[9]) / 2 / P24, f = (v) => Math.round(v * P24) >>> 0;
      g.lasers.items.length = 0; g.lasers.events.length = 0; g.lasers.items.push({ x: f(lx), y: f(y + 1), z: f(lz) | 0, x2: f(lx), y2: f(y + 0.5), z2: f(lz) | 0, xv: 0, yv: -2 * P24, zv: 0, type: 2, owner: SF.PLAYER_REF, counter: 9 }); g.lasers.update(w, {}); if (g.lasers.events.some((e) => e.type === 'object' && e.obj === i)) n++;
    }
    return [n, tried];
  };
  const a = shots('classic'), b = shots('modern'); ok(a[1] >= 3 && a[0] === 0 && b[0] >= b[1] - 1, 'beside the box of a gun, on its picture: CLASSIC ' + a + ', MODERN ' + b);
  const m = missions.find((q) => (q.ships || []).some((s) => s.type >> 4 === 5)) || sat;
  const far = (mode, own) => {
    const map = m.map; if (!c.SF_MAPS[map]) c.vmLoad(map); SF.applyGameplayPreset(mode); SF.rng.init(); const g = new SF.Game(new SF.World(c.SF_MAPS[map]), { mission: m, perf: SF.resetPerformance() }), s = g.mm.entries.find((e) => e.type >> 4 === 5); if (!s) return null; const ys = s.rec.boxes.flatMap((b) => [b[4], b[7]]), xs = s.rec.boxes.flatMap((b) => [b[5], b[8]]), longX = Math.max(...ys) - Math.min(...ys) > Math.max(...xs) - Math.min(...xs);
    s.xr = s.yr = s.zr = 0; const end = (longX ? Math.max(...ys) : Math.max(...xs)) - 0.2 * P24, p = (dx, dy, dz) => ({ x: (s.x + dx) >>> 0, y: (s.y + dy) >>> 0, z: (s.z + dz) | 0 }); let n = 0;
    for (const e of [end, -end]) for (const h of [-0.3, -0.15, 0, 0.15, 0.3]) { const q = p(longX ? e : h * P24, longX ? h * P24 : e, 2 * P24), r = p(longX ? e : h * P24, longX ? h * P24 : e, -2 * P24), L = { x: r.x, y: r.y, z: r.z, px: q.x, py: q.y, pz: q.z, type: 2, owner: own ? SF.PLAYER_REF : 77, counter: 9 }; g.lasers.items.length = 0; g.lasers.items.push(L); g.ships.resort(); if (g.combat.armcol(g.ships.items).some((v, i, l) => v === L && l[i + 1] === s)) n++; }
    return n;
  };
  const A = far('classic', true), B = far('modern', true), C = far('modern', false); ok(A === 0 && B >= 2 && C === 0, 'the ends of a satellite: CLASSIC ' + A + ', MODERN ' + B + ' of 10 lines, for others ' + C);
}
// ---- a missile that has missed him (one in four, the original's rule) must not come back: its owner is he himself now, and MODERN's missiles of the
// player are smart. Four fighters behind somebody who flies straight on
{
  SF.applyGameplayPreset('modern'); let miss = 0, back = 0; for (let seed = 0; seed < 5; seed++) {
    const g = new SF.Game(new SF.World(c.SF_MAPS[MAP]), { battle: { map: MAP, rule: 'endless', mode: 'join', seed: 5 + seed, friend: { fighters: 0, type: 16, big: 0 }, enemy: { fighters: 4, type: 17, big: 0 } }, god: false, perf: SF.hangar.perf(SF.hangar.bare()) }), sh = g.ship, ctl = new SF.PlayerControls(), M = new Set();
    for (let t = 0; t < 2200; t++) {
      g.tick(ctl, { pin: () => { sh.z = Math.max(sh.z, g.world.findHeight(sh.x, sh.y) / 8 + 6); sh.x_dir = sh.x_rot; sh.y_rot = sh.y_dir = sh.z_rot = 0; sh.speed = 1500; } });
      for (const e of g.combat.events) if (e.type === 'missileMiss') { miss++; M.add(e.m); } else if (e.type === 'missileHit' && e.o === g.proxy && M.has(e.m)) back++; drain(g); if (g.battle.events) g.battle.events.length = 0;
    }
  }
  ok(miss > 4 && back === 0, 'MODERN: ' + miss + ' missiles missed him, and ' + back + ' of those hit him after all');
}
// ---- a mine against a missile from the ground, no enemy ship near: MODERN drops it and the missile goes for it. The original's rule needs a ship
{
  const run = (mode, mine, k) => {
    SF.applyGameplayPreset(mode); SF.combatOptions.safeStart = false; SF.rng.init(); const g = new SF.Game(new SF.World(c.SF_MAPS[MAP]), { god: false, perf: SF.hangar.perf(SF.hangar.bare()) }), sh = g.ship, ctl = new SF.PlayerControls(), W = SF.WEAPON; g.combat.defenceTimer = 99999; sh.perf.weapons[W.MINE] = 5; for (let i = 0; i < 4; i++) g.tick(ctl, {}); drain(g);
    sh.x = 60 + k * 7; sh.y = 200; sh.z = 26; sh.safe = 0; sh.speed = 1600; ctl.weapon = W.MINE; let m = null, hits = 0, asked = 0, no = 0, turned = false; ctl.thrust = true;
    for (let t = 0; t < 260; t++) {
      sh.z = Math.max(sh.z, 22); if (t === 10) { g.arsenal.addSam(SF.toFixed24(sh.x + Math.sin(k * 1.7) * 22), SF.toFixed24(sh.y + Math.cos(k * 1.7) * 22), Math.round((sh.z - 4) * P24), g.proxy, 0); m = g.ships.items.find((e) => e.alive && e.kind === 'weapon'); }
      const go = mine && m && m.alive && !asked && Math.hypot(SF.wrapDelta(m.x / P24 - sh.x), SF.wrapDelta(m.y / P24 - sh.y), m.z / P24 - sh.z) < 9; ctl.fire = go ? W.MINE : null; if (go) asked++; g.tick(ctl, {}); if (go && m.target !== g.proxy) turned = true;
      for (const e of g.combat.events) if (e.type === 'missileHit' && e.o === g.proxy) hits++; else if (e.type === 'noTarget') no++; drain(g);
    }
    return { hits, left: sh.perf.weapons[W.MINE], no, turned, asked };
  };
  let bare = 0, hit = 0, used = 0, turned = 0, same = 0; for (let k = 0; k < 12; k++) { bare += run('modern', false, k).hits; const r = run('modern', true, k); hit += r.hits; used += 5 - r.left; turned += r.turned ? 1 : 0; const o = run('original', true, k); if (o.asked && o.left === 5 && o.no === 1 && !o.turned) same++; }
  ok(bare >= 3 && hit <= 1 && used === 12 && turned === 12, 'MODERN: a mine draws the missile away: ' + bare + ' hits without, ' + hit + ' with it'); ok(same >= 10, 'ORIGINAL: no enemy ship near, no mine (' + same + ' of 12)');
}
// ---- a new ship among missile sites: MODERN sends none in its three safe seconds, and what hunted the old ship is gone. The original does neither
{
  const run = (mode) => {
    SF.applyGameplayPreset(mode); SF.rng.init(); const g = new SF.Game(new SF.World(c.SF_MAPS[MAP]), { god: true, perf: SF.hangar.perf(SF.hangar.bare()) }), sh = g.ship, ctl = new SF.PlayerControls(), P = g.world.poly; let best = 0, at = 0;
    for (let r = 0; r < 16384; r++) if (P[r] >= 4 && P[r] <= 6) { let n = 0; for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) { const q = P[((((r >> 7) + y) & 127) << 7) | (((r & 127) + x) & 127)]; if (q >= 4 && q <= 6) n++; } if (n > best) { best = n; at = r; } }
    for (let i = 0; i < 4; i++) g.tick(ctl, {}); drain(g); g.combat.defenceTimer = 0; g.combat.groundSamRate = 200; const pin = () => { sh.x = (at & 127) * 2 + 9; sh.y = (at >> 7) * 2; sh.z = 26; sh.speed = 0; }, count = (n) => { let k = 0; for (let t = 0; t < n; t++) { g.tick(ctl, { pin }); for (const e of g.combat.events) if (e.type === 'samWarning') k++; drain(g); } return k; };
    pin(); sh.safe = SF.SAFE_TICKS; const safe = count(SF.SAFE_TICKS - 1), later = count(120), hunt = () => g.ships.items.filter((e) => e.alive && e.shields > 0 && e.type === SF.WEAPON_TYPE.SAM_TO_AIR && e.target === g.proxy).length, before = hunt(); g.combat.respawn(); return { best, safe, later, before, after: hunt() };
  };
  const m = run('modern'), o = run('original'); ok(m.best > 0 && m.safe === 0 && m.later > 3 && m.before > 0 && m.after === 0, 'MODERN: ' + m.safe + ' missiles in the safe seconds, ' + m.later + ' after them; a new ship: ' + m.before + ' hunted the old one, ' + m.after + ' the new one'); ok(o.safe > 1 && o.after === o.before, 'ORIGINAL: ' + o.safe + ' missiles at once, and they go on hunting');
}
// ---- he flies into a friend: her escort in T/1 stands exactly where the frames of the docking help lead
{
  const T1 = missions.find((m) => m.id === 'T/1'), touch = (mode, leads) => {
    SF.applyGameplayPreset(mode); SF.rng.init(); const g = new SF.Game(new SF.World(c.SF_MAPS[MAP]), { god: false, mission: T1, perf: SF.hangar.perf(SF.hangar.bare()) }), sh = g.ship, ctl = new SF.PlayerControls(); for (let t = 0; t < 60; t++) { g.tick(ctl); drain(g); }
    const f = g.ships.items.find((e) => e.kind === 'fighter' && e.sdb && e.sdb.side === 1), was = f.shields; let low = was, mine = sh.shields, thuds = 0;
    for (let t = 0; t < 20; t++) { g.leadsIn = leads; g.tick(ctl, { pin: () => { sh.x = f.x / P24; sh.y = f.y / P24; sh.z = f.z / P24; sh.speed = 1100; sh.safe = 0; } }); thuds += g.combat.events.filter((e) => e.type === 'thud').length; drain(g); low = Math.min(low, f.shields); mine = Math.min(mine, sh.shields); }
    return { was, low, mine, thuds };
  };
  const o = touch('original', false), m = touch('modern', false), d = touch('modern', true);
  ok(o.low < o.was - 90 && o.mine <= 0, 'the original: he loses more with every tick, and the bare ship is gone: ' + JSON.stringify(o)); ok(m.low === m.was - 16 && m.thuds >= 1 && m.mine < 32, 'MODERN: a bump, 16 points: ' + JSON.stringify(m)); ok(d.low === d.was && d.mine === 32 && !d.thuds, 'on the way into the bay they pass each other: ' + JSON.stringify(d));
}
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
