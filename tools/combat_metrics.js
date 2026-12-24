// tools/combat_metrics.js — where damage comes from and what hits (T-052). A pilot who flies like a beginner takes the bare ship of sf_hangar.js through
// the first minutes of the missions: a course to the nearest target, 45 degrees a second at the most, over the hills (not over every roof), firing when the
// nose is near the target. No help, no refills, no crystals on purpose. Every shield point lost is counted with its source.
//
//   node tools/combat_metrics.js [--classic|--original] [--sec 90] [--seeds 2] [--ship 0..7] [E/1 ...]     all 49 missions: about 20 s
//   node tools/combat_metrics.js --duel [--ship n] [--sec 120]         one fighter of each type against him, all three modes: about 5 s
//   node tools/combat_metrics.js --hands [--ship n] [--sec 120] [--with file.js]     three people (bad, average, good) with the helps of block A off and on: about 15 s
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const ROOT = path.join(__dirname, '..'), P24 = 16777216, TAU = Math.PI * 2;
const JS = ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction', 'sf_crystals', 'sf_hangar', 'sf_player', 'sf_combat', 'sf_mission', 'sf_fighters', 'sf_battle_cfg', 'sf_battle', 'sf_game', 'sf_lockon', 'sf_camera'].map((f) => 'demo/js/' + f + '.js');
const DATA = fs.readdirSync(path.join(ROOT, 'demo/data')).filter((f) => /^(graphics_|missions|recipes).*\.js$/.test(f)).sort().map((f) => 'demo/data/' + f);
const boot = (more) => { const c = { console, Buffer, vmLoad: (m) => vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo/maps/' + m + '.js'), 'utf8'), c) }; c.window = c; c.globalThis = c; vm.createContext(c); for (const f of JS.concat(DATA, ['demo/maps/index.js'], more || [])) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f }); return c; };
const wrap = (d) => ((d + 128) % 256 + 256) % 256 - 128;

// every change of the player's shields with its source: { src: points }. log: [tick, shields before, after, source]
function watch(g, SF) {
  const sh = g.ship, P = g.proxy, out = { by: {}, log: [], rams: 0, dents: 0 }, C = g.combat; out.t = 0;
  const kind = (o) => (typeof o === 'number' ? (o === SF.PLAYER_REF ? 'own' : 'ground gun') : !o ? '?' : o === P ? 'own' : o.type >> 4 === 2 ? 'cruiser' : o.type >> 4 === 7 ? 'tank' : o.type >> 4 === 5 ? 'satellite' : o.sdb && o.sdb.side === 1 ? 'friend' : 'fighter');
  const add = (was, src) => { const d = was - sh.shields; if (d > 0) { out.by[src] = (out.by[src] || 0) + d; out.log.push([out.t, was, sh.shields, src]); } };
  const lh = C.laserHits.bind(C); C.laserHits = (h) => { for (let i = 0; i < h.length; i += 2) { const s = sh.shields; lh([h[i], h[i + 1]]); add(s, 'laser: ' + kind(h[i].owner)); } };
  const mc = C.missileCollision.bind(C); C.missileCollision = (m) => { const s = sh.shields, o = m.owner; mc(m); add(s, 'missile: ' + kind(o)); };
  const sc = C.smallShipCollision.bind(C); C.smallShipCollision = (e) => { const s = sh.shields, o = e === P ? e.hitBy : e, w = o && o.type >> 4 === 6; sc(e); if (!w) { add(s, 'touching: ' + kind(o)); if (s > sh.shields) out.rams++; } };
  const cc = sh.checkShippyCollision.bind(sh); sh.checkShippyCollision = () => { const s = sh.shields; cc(); if (s > sh.shields) out.dents++; add(s, 'ground'); };
  out.tick = (t) => { out.t = t; for (const e of sh.events) if (e.type === 'ram' && e.damage) { out.by.building = (out.by.building || 0) + e.damage; out.log.push([t, sh.shields + e.damage, sh.shields, 'building']); } };
  return out;
}

function flight(o) {
  const c = boot(), SF = c.SF, m = SF.missionById(o.id), ROT = SF.ROT, W = SF.WEAPON; vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo/maps/' + m.map + '.js'), 'utf8'), c);
  SF.applyGameplayPreset(o.mode); for (const k in o.set || {}) for (const h of ['combatOptions', 'flightOptions', 'destructionOptions']) if (SF[h] && k in SF[h]) SF[h][k] = o.set[k];
  SF.destructionOptions.damageScale = 3; SF.combatOptions.hitboxScale = 0.18 / 0.2804; SF.flightOptions.steadyNose = true;
  const n = o.ship || 0, H = SF.hangar, s0 = Object.assign(H.bare(), n ? { laser: n, shields: n, engine: n, control: n } : null), w = new SF.World(c.SF_MAPS[m.map]);
  const g = new SF.Game(w, { mission: m, god: false, perf: o.mode === 'original' ? SF.resetPerformance() : H.perf(s0) }), sh = g.ship, P = g.proxy, ctl = new SF.PlayerControls(), cam = new SF.DrawCamera(4710400), X = watch(g, SF); if (o.mode !== 'original') H.fit(g, s0);
  for (let i = 0; i < o.seed * 17; i++) SF.rng.next();
  const r = { id: o.id, lost: 0, shots: 0, deaths: [], air: 0, fired: 0, hits: 0, kills: 0, quick: 0 }; let safe = 0, turnMax = ROT * 45 / 360 / 25, out = 0, born = 0;
  const step = (a, want, k) => { let d = ((want - a) % ROT + ROT * 1.5) % ROT - ROT / 2; d = Math.max(-k, Math.min(k, d)); return Math.round(a + d) & SF.ROT_LIMIT; };
  for (let t = 0; t < o.sec * 25; t++) {
    const S = g.combat.status.status; if (S === 'missioncompleted' || S === 'gameover') break; ctl.fire = null; ctl.weapon = W.LASER; let hold = null;
    const live = S === 'continue' && sh.shields > 0 && g.mm.dock.status === 0; if (S === 'zoomin' || S === 'missioncompletedwait') { /* wait */ } else if (g.mm.dock.status !== 0) { ctl.fire = 0; out = 35; } else if (out-- > 0) { /* thrown out of the bay */ } else if (live) {
      r.air++; let T = null, bd = 1e9; const near = (x, y, z, k) => { const d = Math.hypot(wrap(x - sh.x), wrap(y - sh.y)) + k; if (d < bd) { bd = d; T = [x, y, z]; } };
      for (const q of g.groundList) if (q[2] === 0) near(q[0], q[1], Math.max(0, w.height[(q[1] & 254) << 8 | (q[0] & 254)] - 17) / 8 + 0.5, 0);
      for (const e of g.ships.items) if (e.alive && e.sdb && e.sdb.side === 0 && e.kind !== 'pod' && (e.sdb.kill === 1 || e.sdb.kill === 4 || Math.hypot(wrap(e.x / P24 - sh.x), wrap(e.y / P24 - sh.y)) < 14)) near(e.x / P24, e.y / P24, e.z / P24, 4);
      hold = () => {
        // the way over the hills: the highest ground of the next 1.6 s, two cells over it; at a target the nose goes down on it until 3 cells
        const v = Math.max(1000, 1400), sx = -Math.sin(sh.x_rot / ROT * TAU), sy = -Math.cos(sh.x_rot / ROT * TAU); let top = 0; for (let k = 1; k <= 8; k++) top = Math.max(top, w.findHeight(sh.x + sx * k * 1.8, sh.y + sy * k * 1.8) / 8);
        let want = Math.max(top + 2.2, 3), pitch, away = false; const dx = T ? wrap(T[0] - sh.x) : 1, dy = T ? wrap(T[1] - sh.y) : 1, d = Math.hypot(dx, dy); if (safe > 0) { safe--; away = true; } else if (T && d < 3.5) safe = 45;
        const h = T && !away ? Math.atan2(-dx, -dy) / TAU * ROT : sh.x_rot; sh.x_rot = step(sh.x_rot, h, turnMax * (1 + s0.control / 8)); sh.x_dir = sh.x_rot;
        if (T && !away && d < 12 && d > 3) pitch = Math.atan2(T[2] - sh.z, d); else pitch = Math.max(-0.5, Math.min(0.75, (want - sh.z) / 6)); if (w.findHeight(sh.x + sx * 3, sh.y + sy * 3) / 8 + 0.8 > sh.z) pitch = 0.7;
        sh.y_rot = step(sh.y_rot, pitch / TAU * ROT, turnMax); sh.y_dir = sh.y_rot; sh.z_rot = 0; sh.speed = Math.abs(sh.speed) < v ? sh.speed + 60 : sh.speed - 20;
        if (T && !away && d < 14) { const e = Math.abs(((h - sh.x_rot) % ROT + ROT * 1.5) % ROT - ROT / 2) / ROT * 360; if (e < 5) ctl.fire = W.LASER; }
      };
    }
    const before = sh.shields; g.tick(ctl, { pin: hold }); for (const e of sh.events) if (e.type === 'downgrade') { if (e.idx >= 7) r.lost += e.from - e.to; else r.shots += e.from - e.to; } g.lockPass(cam.tick(sh, 'chase', false, null)); X.tick(t);
    for (const e of g.combat.events) {
      if (e.type === 'playerDestroyed') { const L = X.log.filter((q) => t - q[0] < 25), full = X.log.length ? L.length ? L[0][1] : before : before; r.deaths.push([t, full, Array.from(new Set(L.map((q) => q[3]))).join('+'), t - born]); if (full >= sh.maxShields * 0.75) r.quick++; }
      if (e.type === 'respawn') born = t;
    }
    for (const e of g.fighters.events) if (e.type === 'death') r.kills++;
    for (const q of [g.mm, g.fighters, g.combat, g.lasers, g.arsenal, g.destr, g.bonus, sh]) if (q.events) q.events.length = 0;
  }
  r.by = X.by; r.rams = X.rams; r.dents = X.dents; r.status = g.combat.status.status; return r;
}
// one fighter of its type against the pilot, with the real behaviour (a battle of one's own): he chases with `rate` degrees a second at the most,
// aims ahead of it, fires within 4 degrees; flee: he runs in a straight line instead
function duel(o) {
  const c = boot(['demo/maps/ACADEMY1_BLNKBLNK.js']), SF = c.SF, ROT = SF.ROT, H = SF.hangar, W = SF.WEAPON; SF.applyGameplayPreset(o.mode); for (const k in o.set || {}) if (k in SF.combatOptions) SF.combatOptions[k] = o.set[k];
  SF.destructionOptions.damageScale = 3; SF.combatOptions.hitboxScale = 0.18 / 0.2804; SF.flightOptions.steadyNose = true; const n = o.ship || 0, s0 = Object.assign(H.bare(), n ? { laser: n, shields: n, engine: n, control: n } : null);
  const g = new SF.Game(new SF.World(c.SF_MAPS.ACADEMY1_BLNKBLNK), { battle: { map: 'ACADEMY1_BLNKBLNK', rule: 'endless', mode: 'join', seed: 5 + o.seed, friend: { fighters: 0, type: 16, big: 0 }, enemy: { fighters: 1, type: o.type, big: 0 } }, god: false, perf: o.mode === 'original' ? SF.resetPerformance() : H.perf(s0) });
  const B = g.battle, sh = g.ship, P = g.proxy, ctl = new SF.PlayerControls(), cam = new SF.DrawCamera(4710400), X = watch(g, SF), r = { id: 'duel', type: o.type, mode: o.mode, flee: !!o.flee, kills: 0, deaths: 0, shots: 0, hits: 0, close: 0, hunted: 0, near: 0, ticks: 0, far: 0, fast: 0 }, turn = ROT * 50 / 360 / 25 * (1 + s0.control / 8);
  const step = (a, want, k) => { let d = ((want - a) % ROT + ROT * 1.5) % ROT - ROT / 2; return Math.round(a + Math.max(-k, Math.min(k, d))) & SF.ROT_LIMIT; };
  for (let t = 0; t < o.sec * 25; t++) {
    const foe = g.mm.entries.find((e) => e.alive && e.sdb.side === 0); ctl.fire = null; ctl.weapon = W.LASER; let hold = null;
    if (g.combat.status.status === 'continue' && sh.shields > 0) {
      r.ticks++; hold = () => {
        let hd = sh.x_rot, pt = 0, v = 1500 + 200 * s0.engine; const ground = Math.max(g.world.findHeight(sh.x, sh.y), g.world.findHeight(sh.x - Math.sin(sh.x_rot / ROT * TAU) * 5, sh.y - Math.cos(sh.x_rot / ROT * TAU) * 5)) / 8;
        if (foe && !o.flee) { const dx = wrap(foe.x / P24 - sh.x), dy = wrap(foe.y / P24 - sh.y), dz = foe.z / P24 - sh.z, d = Math.hypot(dx, dy, dz), tt = d / (1 + v / 4096), ax = dx + foe.xv / P24 * tt - sh.x_vel / P24 * tt, ay = dy + foe.yv / P24 * tt - sh.y_vel / P24 * tt, az = dz + (foe.zv - sh.z_vel) / P24 * tt; hd = Math.atan2(-ax, -ay) / TAU * ROT; pt = Math.atan2(az, Math.hypot(ax, ay)) / TAU * ROT;
          const e = Math.hypot(((hd - sh.x_rot) % ROT + ROT * 1.5) % ROT - ROT / 2, ((pt - sh.y_rot) % ROT + ROT * 1.5) % ROT - ROT / 2) / ROT * 360; if (d < 16 && e < 4) ctl.fire = W.LASER; if (d < 1) r.close++; if (d < 16) r.near++; r.far = Math.max(r.far, d); r.fast = Math.max(r.fast, Math.abs(foe.speed)); }
        else if (foe) { r.far = Math.max(r.far, Math.hypot(wrap(foe.x / P24 - sh.x), wrap(foe.y / P24 - sh.y))); if (t > o.sec * 12) r.near += foe.target === P || foe.sdb.command === P ? 1 : 0; }
        if (sh.z < ground + 1.5) pt = ROT * 0.08; sh.x_rot = step(sh.x_rot, hd, turn); sh.y_rot = step(sh.y_rot, pt, turn); sh.x_dir = sh.x_rot; sh.y_dir = sh.y_rot; sh.z_rot = 0; sh.speed = Math.abs(sh.speed) < v ? sh.speed + 60 : sh.speed - 20;
      };
    }
    if (foe && (foe.target === P || (foe.sdb && foe.sdb.command === P))) r.hunted++;
    g.tick(ctl, { pin: hold }); g.lockPass(cam.tick(sh, 'chase', false, null)); X.tick(t); for (const e of sh.events) if (e.type === 'fire') r.shots += e.shots ? e.shots.length || e.shots : 2; for (const e of g.combat.events) { if (e.type === 'playerDestroyed') r.deaths++; if (e.type === 'laserHit' && !e.player && e.owner === SF.PLAYER_REF && e.ship.kind === 'fighter') r.hits++; }
    for (const q of [g.mm, g.fighters, g.combat, g.lasers, g.arsenal, g.destr, g.bonus, sh, B]) if (q.events) q.events.length = 0;
  }
  r.kills = B.kills; r.by = X.by; r.rams = X.rams; return r;
}
// ---- somebody with eyes and hands (block A): he sees what was there `late` ticks ago and guesses on from it, steers towards it with at most `turn` degrees
// a second and a hand that wanders by `shake` degrees, and shoots when he believes the nose is within `near` degrees. Without a lead mark he aims `lead` of the
// way from the ship to the place where he should; with it, at the mark. One fighter after the other, all four types, a battle of one's own
const PEOPLE = {
  bad: { late: 9, shake: 4.2, lead: 0.15, turn: 42, near: 7, far: 34 }, average: { late: 7, shake: 2.4, lead: 0.5, turn: 52, near: 4.5, far: 32 }, good: { late: 5, shake: 1.1, lead: 0.85, turn: 62, near: 2.5, far: 30 },
};
function hands(o) {
  const c = boot(['demo/maps/ACADEMY1_BLNKBLNK.js']), SF = c.SF, ROT = SF.ROT, H = SF.hangar, W = SF.WEAPON, D = 180 / Math.PI, Q = PEOPLE[o.who]; SF.applyGameplayPreset(o.mode || 'modern'); SF.aimOptions.leadMark = o.mark; SF.aimOptions.softAim = o.pull;
  if (o.with) vm.runInContext(fs.readFileSync(o.with, 'utf8'), c, { filename: o.with });
  SF.destructionOptions.damageScale = 3; SF.combatOptions.hitboxScale = 0.18 / 0.2804; SF.flightOptions.steadyNose = true; const n = o.ship || 0, s0 = Object.assign(H.bare(), n ? { laser: n, shields: n, engine: n, control: n } : null);
  const g = new SF.Game(new SF.World(c.SF_MAPS.ACADEMY1_BLNKBLNK), { battle: { map: 'ACADEMY1_BLNKBLNK', rule: 'endless', mode: 'join', seed: 5 + o.seed, friend: { fighters: 0, type: 16, big: 0 }, enemy: { fighters: o.foes || 1, type: o.type, big: 0 } }, god: false, perf: H.perf(s0) });
  const B = g.battle, sh = g.ship, ctl = new SF.PlayerControls(), cam = new SF.DrawCamera(4710400), X = watch(g, SF), A = g.combat.aim, r = { id: 'hands', who: o.who, type: o.type, mark: o.mark, pull: o.pull, kills: 0, deaths: 0, shots: 0, hits: 0, salvos: 0, ticks: 0, near: 0, far: [0, 0, 0, 0], hit: [0, 0, 0, 0] }; let R = 77 + o.seed * 131 + o.type; const rnd = () => { R = (R * 16807) % 2147483647; return R / 2147483647 * 2 - 1; };
  const lh = g.combat.laserHits; g.combat.laserHits = (h) => { for (let i = 0; i < h.length; i += 2) if (h[i].bin != null && h[i + 1].kind === 'fighter') { r.hit[h[i].bin]++; h[i].bin = null; } lh.call(g.combat, h); };
  if (A && o.wide) A.wide = o.wide; const seen = []; let hx = 0, hy = 0, wx = 0, wy = 0, foe = null; const turn = Q.turn / 25 * (1 + s0.control / 8), wrapA = (a) => a - 360 * Math.floor((a + 180) / 360);
  for (let t = 0; t < o.sec * 25; t++) {
    if (!foe || !foe.alive || t % 50 === 0) { let bd = 1e9; foe = null; for (const e of g.mm.entries) if (e.alive && e.sdb.side === 0) { const d = Math.hypot(wrap(e.x / P24 - sh.x), wrap(e.y / P24 - sh.y)); if (d < bd) { bd = d; foe = e; } } } ctl.fire = null; ctl.weapon = W.LASER; let hold = null;
    // the hand wanders (it forgets where it was in half a second), whatever he aims at
    const k = Math.exp(-1 / 10); wx = wx * k + rnd() * Q.shake * Math.sqrt(3 * (1 - k * k)); wy = wy * k + rnd() * Q.shake * 0.7 * Math.sqrt(3 * (1 - k * k));
    if (g.combat.status.status === 'continue' && sh.shields > 0) {
      r.ticks++; let want = null; const nose = [sh.x_rot / ROT * 360, wrapA(sh.y_rot / ROT * 360)];
      if (foe) {
        const dx = wrap(foe.x / P24 - sh.x), dy = wrap(foe.y / P24 - sh.y), dz = foe.z / P24 - sh.z, d = Math.hypot(dx, dy, dz), sp = 1 + Math.abs(sh.speed) / 4096, tt = d / sp; let ax = dx + foe.xv / P24 * tt * Q.lead, ay = dy + foe.yv / P24 * tt * Q.lead, az = dz + foe.zv / P24 * tt * Q.lead;
        if (o.mark && A && A.lead.on && A.t === foe) { ax = A.lead.x; ay = A.lead.y; az = A.lead.z; }
        seen.push([Math.atan2(-ax, -ay) * D, Math.atan2(az, Math.hypot(ax, ay)) * D, d]); if (seen.length > 40) seen.shift(); if (d < 24) r.near++;
        const L = seen.length, a = seen[Math.max(0, L - 1 - Q.late)], b = seen[Math.max(0, L - 4 - Q.late)], g0 = Q.late / 3 * 0.75; want = [a[0] + wrapA(a[0] - b[0]) * g0, a[1] + (a[1] - b[1]) * g0, a[2]];
      } else seen.length = 0;
      const ground = Math.max(g.world.findHeight(sh.x, sh.y), g.world.findHeight(sh.x - Math.sin(sh.x_rot / ROT * TAU) * 5, sh.y - Math.cos(sh.x_rot / ROT * TAU) * 5)) / 8, low = sh.z < ground + 1.5;
      if (want) { const ex = wrapA(want[0] - nose[0]), ey = want[1] - nose[1]; if (want[2] < Q.far && Math.hypot(ex * Math.cos(nose[1] / D), ey) < Q.near) ctl.fire = W.LASER; const v = 1500 + 200 * s0.engine;
        hold = () => { const lim = (x) => Math.max(-turn, Math.min(turn, x)); hx = hx * 0.45 + lim((ex + wx) * 0.4) * 0.55; hy = hy * 0.45 + lim((ey + wy) * 0.4) * 0.55; if (low) hy = 2.4; sh.x_rot = Math.round(sh.x_rot + hx / 360 * ROT) & SF.ROT_LIMIT; sh.y_rot = Math.round(sh.y_rot + hy / 360 * ROT) & SF.ROT_LIMIT; sh.x_dir = sh.x_rot; sh.y_dir = sh.y_rot; sh.z_rot = 0; sh.speed = Math.abs(sh.speed) < v ? sh.speed + 60 : sh.speed - 20; }; }
    } else seen.length = 0;
    g.tick(ctl, { pin: hold }); g.lockPass(cam.tick(sh, 'chase', false, null)); X.tick(t); for (const e of sh.events) if (e.type === 'fire') { r.salvos++; r.shots += e.shots ? e.shots.length : 0; const d = foe ? Math.hypot(wrap(foe.x / P24 - sh.x), wrap(foe.y / P24 - sh.y), foe.z / P24 - sh.z) : 99, b = d < 8 ? 0 : d < 16 ? 1 : d < 24 ? 2 : 3; for (const q of e.shots || []) { q.laser.bin = b; r.far[b]++; } } for (const e of g.combat.events) { if (e.type === 'playerDestroyed') r.deaths++; if (e.type === 'laserHit' && !e.player && e.owner === SF.PLAYER_REF && e.ship.kind === 'fighter') r.hits++; }
    for (const q of [g.mm, g.fighters, g.combat, g.lasers, g.arsenal, g.destr, g.bonus, sh, B]) if (q.events) q.events.length = 0;
  }
  r.kills = B.kills; r.by = X.by; return r;
}
if (!isMainThread && workerData && workerData.sec) parentPort.postMessage((() => { try { return workerData.hands ? hands(workerData) : workerData.duel ? duel(workerData) : flight(workerData); } catch (e) { return { id: workerData.id, error: String(e.stack).slice(0, 400) }; } })());
else if (require.main === module) (async () => {
  const a = process.argv.slice(2), num = (k, d) => { const i = a.indexOf(k); return i < 0 ? d : +a[i + 1]; }, t0 = Date.now(), mode = a.includes('--classic') ? 'classic' : a.includes('--original') ? 'original' : 'modern', show = a.includes('--each');
  const READY = JSON.parse((/const READY = (\[[^\]]*\])/.exec(fs.readFileSync(path.join(ROOT, 'demo/js/sf_briefs.js'), 'utf8')) || [])[1].replace(/'/g, '"')); let ids = a.filter((q) => /^[TEMH]\/\d+$/.test(q)); if (!ids.length) ids = READY;
  if (a.includes('--hands')) {
    const jobs = [], R = [], file = a.indexOf('--with') < 0 ? null : a[a.indexOf('--with') + 1], sets = [[false, false, 'nothing'], [true, false, 'the mark'], [false, true, 'the pull'], [true, true, 'both']], seeds = num('--seeds', 3); for (const who in PEOPLE) for (const s of sets) for (let type = 16; type < 20; type++) for (let k = 0; k < seeds; k++) jobs.push({ hands: 1, who, mark: s[0], pull: s[1], type, seed: k, sec: num('--sec', 120), ship: num('--ship', 0), wide: num('--wide', 0), foes: num('--foes', 1), with: file, mode });
    await Promise.all(Array.from({ length: 14 }, async () => { while (jobs.length) { const j = jobs.shift(); R.push(await new Promise((s, e) => { const w = new Worker(__filename, { workerData: j }); w.once('message', s); w.once('error', e); })); } })); const bad = R.find((r) => r.error); if (bad) console.log(bad.error);
    console.log(mode + ', ship ' + num('--ship', 0) + (num('--wide', 0) ? ', pull ' + num('--wide', 0) + ' times as wide' : '') + ': shots that hit, kills a minute, deaths a minute');
    for (const who in PEOPLE) console.log('  ' + who.padEnd(8) + sets.map((q) => { const L = R.filter((r) => r.who === who && r.mark === q[0] && r.pull === q[1]), s = (k) => L.reduce((x, r) => x + r[k], 0), m = s('ticks') / 1500 || 1; return (q[2] + ' ' + (100 * s('hits') / Math.max(1, s('shots'))).toFixed(0) + ' %  ' + (s('kills') / m).toFixed(1) + '  ' + (s('deaths') / m).toFixed(1)).padEnd(31); }).join(''));
    console.log('shots that hit, by the distance when they left: under 8 cells, 8 to 16, 16 to 24, further'); for (const who in PEOPLE) console.log('  ' + who.padEnd(8) + sets.map((q) => { const L = R.filter((r) => r.who === who && r.mark === q[0] && r.pull === q[1]); return (q[2] + ' ' + [0, 1, 2, 3].map((i) => { const f = L.reduce((x, r) => x + r.far[i], 0), h = L.reduce((x, r) => x + r.hit[i], 0); return f ? Math.round(100 * h / f) : '-'; }).join(' ')).padEnd(31); }).join(''));
    console.log(((Date.now() - t0) / 1000).toFixed(1) + ' s'); process.exit(0);
  }
  if (a.includes('--duel')) {
    const jobs = [], R = []; for (const m of ['original', 'classic', 'modern']) for (let type = 16; type < 20; type++) for (let s = 0; s < 3; s++) for (const flee of [false, true]) if (!flee || s === 0) jobs.push({ duel: 1, mode: m, type, seed: s, flee, sec: num('--sec', 120), ship: num('--ship', 0) });
    await Promise.all(Array.from({ length: 14 }, async () => { while (jobs.length) { const j = jobs.shift(); R.push(await new Promise((s, e) => { const w = new Worker(__filename, { workerData: j }); w.once('message', s); w.once('error', e); })); } })); const bad = R.find((r) => r.error); if (bad) console.log(bad.error);
    for (const m of ['original', 'classic', 'modern']) for (let type = 16; type < 20; type++) { const L = R.filter((r) => r.mode === m && r.type === type && !r.flee), F = R.find((r) => r.mode === m && r.type === type && r.flee), s = (k) => L.reduce((q, r) => q + r[k], 0), min = s('ticks') / 1500, pts = {}; for (const r of L) for (const k in r.by) pts[k] = (pts[k] || 0) + r.by[k]; if (!L.length || !F) continue;
      console.log(m.padEnd(9) + type + '  kills/min ' + (s('kills') / min).toFixed(1) + '  hits ' + s('hits') + ' of ' + s('shots') + ' shots  deaths/min ' + (s('deaths') / min).toFixed(1) + '  within 16 cells ' + Math.round(100 * s('near') / s('ticks')) + ' %, under 1 cell ' + (100 * s('close') / s('ticks')).toFixed(1) + ' %  hunts him ' + Math.round(100 * s('hunted') / s('ticks')) + ' %  points/min ' + Object.keys(pts).map((k) => k + ' ' + (pts[k] / min).toFixed(1)).join(', ') + '  | runs away: still hunted ' + Math.round(100 * F.near / Math.max(1, F.ticks / 2)) + ' % of the second half, farthest ' + F.far.toFixed(0)); }
    console.log(((Date.now() - t0) / 1000).toFixed(1) + ' s'); process.exit(0);
  }
  const sec = num('--sec', 90), seeds = num('--seeds', 2), ship = num('--ship', 0), jobs = [], R = [], set = {}; for (const q of a) { const m = /^--set=(\w+):([\d.a-z]+)$/.exec(q); if (m) set[m[1]] = m[2] === 'true' ? true : m[2] === 'false' ? false : +m[2]; } for (const id of ids) for (let s = 0; s < seeds; s++) jobs.push({ id, seed: s, mode, sec, ship, set });
  const lane = async () => { while (jobs.length) { const j = jobs.shift(); R.push(await new Promise((s, e) => { const w = new Worker(__filename, { workerData: j }); w.once('message', s); w.once('error', e); })); } }; await Promise.all(Array.from({ length: 14 }, lane));
  const bad = R.filter((r) => r.error); if (bad.length) console.log(bad.length + ' errors, the first: ' + bad[0].id + ' ' + bad[0].error); const G = R.filter((r) => !r.error), by = {}, air = G.reduce((s, r) => s + r.air, 0) / 1500; for (const r of G) for (const k in r.by) by[k] = (by[k] || 0) + r.by[k];
  if (show) for (const id of ids) { const L = G.filter((r) => r.id === id); console.log(id.padEnd(6), 'deaths ' + L.map((r) => r.deaths.length).join('/'), ' ', L.flatMap((r) => r.deaths.map((d) => (d[0] / 25).toFixed(0) + ' s from ' + d[1] + ' by ' + d[2])).slice(0, 4).join(' | ')); }
  const D = G.flatMap((r) => r.deaths), sum = Object.values(by).reduce((x, y) => x + y, 0), first = G.map((r) => (r.deaths.length ? r.deaths[0][0] / 25 : sec)).sort((x, y) => x - y);
  console.log(mode + ', ship ' + ship + ': ' + G.length + ' flights, ' + air.toFixed(0) + ' minutes in the air; ' + (D.length / air).toFixed(2) + ' deaths a minute, ' + G.filter((r) => r.deaths.length === 0).length + ' flights without one, the first after ' + first[first.length >> 1].toFixed(0) + ' s (middle); out of nearly full shields within a second: ' + D.filter((d) => d[1] >= 24 * Math.max(1, ship)).length + '; less than 3 s after a new start: ' + D.filter((d) => d[3] < 75 && d[0] !== d[3]).length);
  console.log('shield points a minute: ' + Object.keys(by).sort((x, y) => by[y] - by[x]).map((k) => k + ' ' + (by[k] / air).toFixed(1) + ' (' + Math.round(100 * by[k] / sum) + ' %)').join(', '));
  console.log('hits cost ' + (G.reduce((s, r) => s + r.lost, 0) / air).toFixed(2) + ' levels and ' + (G.reduce((s, r) => s + r.shots, 0) / air).toFixed(1) + ' shots a minute');
  const last = {}; for (const d of D) for (const k of d[2].split('+')) last[k] = (last[k] || 0) + 1; console.log('in the last second of a death: ' + Object.keys(last).sort((x, y) => last[y] - last[x]).map((k) => (k || '?') + ' ' + last[k]).join(', ')); console.log(((Date.now() - t0) / 1000).toFixed(1) + ' s'); process.exit(0);
})();
module.exports = { boot, watch, flight, duel, hands };
