// node tests/ship_test.js — the pilot's ship (T-051): every recipe, every level and every weapon in ORIGINAL 1995, CLASSIC and MODERN, played through
// SF.Game with real crystals, locks and shots; then what is ours: the bars of the crystals, the kept ship, its mark, the easy and the long crystals and
// the room in the ships list. --table prints what was measured (as a table).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), P24 = 16777216, MAP = 'EARTH1_E_11E_11', MODES = ['original', 'classic', 'modern'], table = process.argv.includes('--table');
const JS = ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction', 'sf_crystals', 'sf_hangar', 'sf_player', 'sf_combat', 'sf_mission', 'sf_fighters', 'sf_battle_cfg', 'sf_battle', 'sf_game', 'sf_lockon', 'sf_camera'].map((f) => 'demo/js/' + f + '.js');
const DATA = fs.readdirSync(path.join(ROOT, 'demo/data')).filter((f) => /^(graphics_|missions|recipes).*\.js$/.test(f)).sort().map((f) => 'demo/data/' + f);
let passes = 0, fails = 0; function ok(c, what) { if (c) passes++; else { fails++; console.log('FAIL', what); } }
const near = (a, b, d) => Math.abs(a - b) <= d, rows = [];
function boot(mode) {
  const store = {}, c = { console, Buffer }; c.window = c; c.globalThis = c; c.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } }; c.store = store;
  vm.createContext(c); for (const f of JS.concat(DATA, ['demo/maps/index.js', 'demo/maps/' + MAP + '.js'])) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
  c.SF.applyGameplayPreset(mode); return c;
}
// a game of its own on a quiet map; the ship stands at (x, y, z) facing -y unless `hold` says something else
function fly(c, o) {
  o = o || {}; const SF = c.SF, w = new SF.World(c.SF_MAPS[MAP]), g = new SF.Game(w, { god: o.god !== false, fighters: true, perf: o.perf || { engine: 3, control: 3, shields: 3, weapons: [3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } });
  g.combat.defenceTimer = 1e9; g.destr.hangarCapacity = 0;
  const sh = g.ship, ctl = new SF.PlayerControls(), cam = new SF.DrawCamera(4710400), at = o.at || [100, 100, 40], T = { SF, g, w, sh, ctl, log: [], foes: [] };
  T.put = () => { sh.x = at[0]; sh.y = at[1]; sh.z = at[2]; sh.x_rot = sh.x_dir = at[3] || 0; sh.y_rot = sh.y_dir = at[4] || 0; sh.z_rot = 0; sh.speed = 256; sh.x_vel = sh.y_vel = sh.z_vel = 0; sh.savePrev(); };
  T.foe = (dx, dy, dz) => { const e = g.fighters.addShip((at[0] + dx) * P24, (at[1] + dy) * P24, (at[2] + dz) * P24, 0, 16, Object.assign({}, g.fighters.pleb, { side: 0, alive: 1, command: g.proxy, own: true }), { engine: 0, control: 0, shields: 7, weapons: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], laserRate: 0, missileRate: 0, launchRate: 0 }); e.sdb.ship = e; e.home = [e.x, e.y, e.z]; e.shields = 5000; T.foes.push(e); return e; };
  T.tick = (n, f) => { for (let i = 0; i < n; i++) {
    ctl.fire = null; if (f) f(i); g.tick(ctl, { pin: () => { T.put(); for (const e of T.foes) if (e.alive) { [e.x, e.y, e.z] = e.home; e.xv = e.yv = e.zv = e.speed = 0; } } }); g.lockPass(cam.tick(sh, 'chase', false, null));
    for (const q of [g.combat, g.lasers, g.arsenal, g.destr, g.bonus, g.fighters, sh]) if (q.events) { for (const e of q.events) T.log.push(e); q.events.length = 0; }
  } return T; };
  T.catch = (id) => { const b = g.bonus.addBonus(Math.round(sh.x * P24) >>> 0, Math.round(sh.y * P24) >>> 0, Math.round(sh.z * P24), 0, 0, 0, id - 1), n = T.log.length; T.tick(6); return !!b && T.log.slice(n).filter((e) => e.type === 'pickup' && e.b === b).length === 1; };
  T.tick(3); return T;
}

for (const mode of MODES) {
  const c = boot(mode), SF = c.SF, W = SF.WEAPON, H = SF.hangar, own = mode !== 'original', name = mode.toUpperCase();
  const row = (what, value, good) => { ok(good, name + ': ' + what + ': ' + value); rows.push([mode, what, value, good]); };
  // ---- the 21 recipes, each caught in flight, crystal by crystal
  SF.CRYSTAL_AWARDS.forEach((a, k) => {
    const T = fly(c), sh = T.sh, P0 = { engine: sh.perf.engine, control: sh.perf.control, shields: sh.perf.shields, weapons: sh.perf.weapons.slice() }, seq = a.seq.filter(Boolean); let caught = 0, given = null;
    seq.forEach((id) => { if (T.catch(id)) caught++; });
    given = T.log.filter((e) => e.type === 'rack' && e.award === k); const P = sh.normalPerf || sh.perf; let good = caught === seq.length && given.length === 1 && given[0].given === 1, v = '';
    if (a.fn === 'weapon') { v = P0.weapons[a.p[0]] + ' to ' + P.weapons[a.p[0]]; good = good && P.weapons[a.p[0]] === P0.weapons[a.p[0]] + a.p[2]; }
    else if (a.fn === 'performance') { const q = a.p[1].toLowerCase(); v = P0[q] + ' to ' + P[q]; good = good && P[q] === P0[q] + a.p[0]; }
    else if (a.fn === 'wingpod') { v = sh.podCount() + ' pods'; good = good && sh.podCount() === a.p[0] && T.g.ships.items.filter((e) => e.kind === 'pod' && e.alive).length === a.p[0]; }
    else if (a.fn === 'fastcrystal') { const n = T.g.bonus.fastCrystals; T.tick(400); v = n + ' on the way, ' + T.g.bonus.fastCrystals + ' left after 16 s'; good = good && n > 0 && n <= a.p[0] && T.g.bonus.fastCrystals < n; }
    else if (a.fn === 'megasetup') {
      const up = sh.perf !== P && sh.perf.weapons[0] === 7 && sh.shields === 224 && sh.podCount() === 4; let t = 0; while (sh.normalPerf && t < 3000) { T.tick(25); t += 25; }
      v = 'all 7 for ' + (t / 25) + ' s, then laser ' + sh.perf.weapons[0]; good = good && up && !sh.normalPerf && sh.perf === P && sh.podCount() === 0 && near(t, 1280, 60);
    }
    row('recipe ' + (k + 1) + ' ' + a.name, v, good);
  });
  // ---- the levels
  const beams = [], speeds = [], shields = [];
  for (let n = 0; n <= 7; n++) {
    const T = fly(c, { perf: { engine: n, control: 0, shields: Math.max(1, n), weapons: [n, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } }); T.log.length = 0; T.tick(1, () => { T.ctl.weapon = W.LASER; T.ctl.fire = W.LASER; }); T.tick(1);
    const f = T.log.find((e) => e.type === 'fire'); beams.push(f ? f.shots.length + ':' + f.shots.reduce((s, q) => s + q.power, 0) : '-'); shields.push(T.sh.maxShields);
    const sh = T.sh, g = T.g; T.put(); sh.z = 100; for (let i = 0; i < 500; i++) { T.ctl.thrust = 1024; g.tick(T.ctl, { pin: () => { sh.z = 100; sh.y_rot = sh.y_dir = 0; } }); } speeds.push(sh.speed / 4096 * 25);
  }
  row('laser 0 to 7, beams : strength', beams.join('  '), beams.join() === '1:2,1:3,2:4,2:6,2:8,3:10,3:13,3:16');
  row('engine 0 to 7, top speed in cells/s', speeds.map((v) => v.toFixed(1)).join('  '), speeds.every((v, i) => near(v, H.topSpeed(i), 0.8) && (!i || v > speeds[i - 1] + 2)));
  row('shields 1 to 7, points', shields.slice(1).join('  '), shields.slice(1).every((v, i) => v === (i + 1) * 32));
  // ---- the weapons: chosen with the key, locked, fired, and they hit
  const hurt = (e) => 5000 - e.shields, choose = (T, id) => { T.ctl.weapon = W.LASER; for (let i = 0; i < 9 && T.ctl.weapon !== id; i++) T.g.combat.selectWeapon(T.ctl); return T.ctl.weapon === id; };
  const arm = (id, n) => { const w = [3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; w[id] = n; return { engine: 3, control: 3, shields: 3, weapons: w }; };
  { const T = fly(c), e = T.foe(0, -6, 0); T.tick(40, () => { T.ctl.weapon = W.LASER; T.ctl.fire = W.LASER; }); row('laser at a fighter', hurt(e) + ' points in 1.6 s', hurt(e) > 30); }
  for (const [id, what, n, dy] of [[W.ATA, 'ATA missile', 10, -10], [W.MULTI_MISSILE, 'multi missile', 10, -12], [W.BEAM_LASER, 'beam laser', 250, -8], [W.MINE, 'mine', 10, 8]]) {
    const T = fly(c, { perf: arm(id, n) }), e = T.foe(0, dy, 0), sel = choose(T, id); let k = 0;
    T.tick(220, (i) => { T.ctl.weapon = id; if (i > 15 && (id === W.BEAM_LASER ? i < 80 : k < 1) && (id !== W.ATA || T.g.proxy.target === e)) { T.ctl.fire = id; if (T.log.some((q) => q.type === 'fire' && q.weapon === id) || (id === W.BEAM_LASER && i > 78)) k++; } });
    const left = T.sh.perf.weapons[id]; row(what, (sel ? 'chosen, ' : 'NOT CHOSEN, ') + (n - left) + ' used, ' + hurt(e) + ' points', sel && left < n && hurt(e) > 0 && (id !== W.ATA || hurt(e) === 50) && (id !== W.BEAM_LASER || hurt(e) <= 15 * 65));      // (one hit a missile, one a tick for the beam: T-052)
  }
  { // a building: the first one with a box that stands free
    const c0 = fly(c), w = c0.w, D = c0.g.destr; let at = null; for (let i = 0; i < 16384 && !at; i++) { const r = w.poly[i] > 0 && w.poly[i] < 60 && D.rec(w.poly[i]); if (r && r.boxes && r.boxes.length && r.hits !== 0 && w.poly[i] === 1) at = i; }
    if (at === null) for (let i = 0; i < 16384 && at === null; i++) { const r = w.poly[i] > 0 && w.poly[i] < 60 && D.rec(w.poly[i]); if (r && r.boxes && r.boxes.length) at = i; }
    const ox = (at & 127) * 2, oy = (at >> 7) * 2, h = w.findHeight(ox, oy) / 8, look = [ox, oy + 7, h + 3, 0, SF.ROT - Math.round(Math.atan2(2.4, 7) / 6.28318 * SF.ROT)];
    const T = fly(c, { at: look, perf: arm(W.ATG, 10) }), sel = choose(T, W.ATG); T.tick(160, (i) => { T.ctl.weapon = W.ATG; if (i > 15 && typeof T.g.proxy.target === 'number' && T.g.proxy.target) T.ctl.fire = W.ATG; });
    const hits = T.log.filter((e) => /explo|hit|destroy|replace/i.test(e.type)).length; row('ATG missile', (sel ? 'chosen, ' : 'NOT CHOSEN, ') + (10 - T.sh.perf.weapons[W.ATG]) + ' used, ' + hits + ' effects', sel && T.sh.perf.weapons[W.ATG] < 10 && hits > 0);
  }
  { const H0 = fly(c).w.height; let hill = 0; for (let i = 0; i < 65536; i++) if ((i & 255) > 20 && (i & 255) < 236 && i >> 8 > 20 && i >> 8 < 236 && H0[i] > H0[hill]) hill = i; const U = fly(c, { at: [hill & 255, hill >> 8, (H0[hill] - 17) / 8 + 12], perf: arm(W.MEGA_BOMB, 5) }), sel = choose(U, W.MEGA_BOMB), was = U.w.height.slice(); U.tick(260, (i) => { U.ctl.weapon = W.MEGA_BOMB; if (i === 5) U.ctl.fire = W.MEGA_BOMB; }); let dug = 0; for (let i = 0; i < 65536; i++) if (U.w.height[i] < was[i]) dug++; row('mega bomb', (sel ? 'chosen, ' : 'NOT CHOSEN, ') + (5 - U.sh.perf.weapons[3]) + ' used, ' + dug + ' cells dug', sel && U.sh.perf.weapons[3] === 4 && dug > 15); }
  { const T = fly(c, { perf: arm(W.ECM, 5) }), e = T.foe(0, -20, 0), sel = choose(T, W.ECM), m = T.g.arsenal.addAirToAir({ entry: e, x: e.x, y: e.y, z: e.z, xr: 1 << 19, yr: 0, zr: 0, xv: 0, yv: 0, zv: 0, speed: 0, target: T.g.proxy, counter: 0 }, T.g.proxy); T.tick(3); const there = !!m && m.alive; T.tick(4, (i) => { if (i === 0) T.ctl.fire = W.ECM; }); row('ECM', (sel ? 'choosable, ' : 'by its key only, ') + (there ? 'a missile was coming, ' : 'NO MISSILE, ') + (m && m.alive && m.shields > 0 ? 'it flies on' : 'gone'), there && !(m.alive && m.shields > 0) && T.sh.perf.weapons[W.ECM] === 4); }
  { // wing pods stay at the ship and fire with it
    const shots = [0, 2].map((n) => { const T = fly(c), e = T.foe(0, -6, 0); for (let i = 0; i < n; i++) T.sh.addWingPod(); T.tick(20); const P = T.g.ships.items.filter((q) => q.kind === 'pod' && q.alive); T.far = Math.max(0, ...P.map((q) => Math.hypot(q.x / P24 - 100, q.y / P24 - 100, q.z / P24 - 40))); const b = hurt(e); let most = 0; T.tick(40, () => { T.ctl.weapon = W.LASER; T.ctl.fire = W.LASER; most = Math.max(most, T.g.lasers.count); }); return { hurt: hurt(e) - b, most, far: T.far, n: P.length }; });
    row('two wing pods', 'at most ' + shots[1].far.toFixed(1) + ' cells away, ' + shots[1].most + ' lasers in the air instead of ' + shots[0].most, shots[1].n === 2 && shots[1].far < 3 && shots[1].most > shots[0].most);
  }
  { const T = fly(c), n = T.log.length, p = T.g.bonus.addParachute(Math.round(T.sh.x * P24) >>> 0, Math.round(T.sh.y * P24) >>> 0); if (p) { p.z = Math.round(T.sh.z * P24); p.pz = p.z; } T.tick(8); const a = T.log.slice(n).find((e) => e.type === 'parachuteAward'); row('parachute', a ? a.name : 'nothing', !!a); }
  // ---- hits cost levels, god mode keeps them; a bar stays as it is
  for (const god of [false, true]) {
    const T = fly(c, { god, perf: { engine: 5, control: 5, shields: 5, weapons: [5, 50, 50, 50, 50, 50, 50, 50, 0, 0, 0, 0, 0] } }), sum = () => T.sh.perf.engine + T.sh.perf.control + T.sh.perf.shields + T.sh.perf.weapons.reduce((a, b) => a + b, 0), was = sum(); T.g.bonus.xp.laser = 2;
    for (let i = 0; i < 60; i++) SF.downgradeShip(T.sh, 3); row('60 hard hits' + (god ? ' in god mode' : ''), (was - sum()) + ' levels and shots lost', (god ? sum() === was : sum() < was) && T.g.bonus.xp.laser === 2);
  }

  // ---- ours: the bars
  { const T = fly(c, { perf: H.perf(H.bare()) }), sh = T.sh; T.catch(1); const e = T.log.find((q) => q.type === 'pickup'); ok(own ? e.xp && e.xp.have === 1 && e.xp.need === H.COST[0] && e.xp.level === 0 : !e.xp, name + ': one red crystal fills the laser bar'); T.catch(7); T.catch(1); T.catch(7); T.catch(1); ok(sh.perf.weapons[0] === (own ? 1 : 0), name + ': three of them are a level, not next to each other ' + sh.perf.weapons[0]); ok(own === T.log.some((q) => q.type === 'levelUp'), name + ': a level says so'); }
  // ---- ours: crystals wait, come and are caught beside the ship
  { const T = fly(c), g = T.g, B = [0, 1, 2, 3, 4, 5].map((i) => g.bonus.addBonus((150 + i * 4) * P24, 150 * P24, 60 * P24, 0, 0, 0, i)); let t = 0, last = 0; for (; t < 900; t++) { T.tick(1); if (B.some((b) => b.alive)) last = t; } ok(own ? last > 380 && last < 780 : last < 256, name + ': a crystal lives ' + (last / 25).toFixed(1) + ' s');
    const b = g.bonus.addBonus(Math.round((T.sh.x + 1.6) * P24), Math.round(T.sh.y * P24), Math.round(T.sh.z * P24), 0, 0, 0, 2), n = T.log.length; T.tick(20); ok(T.log.slice(n).some((e) => e.type === 'pickup' && e.b === b) === own, name + ': one at 1.6 cells beside the ship is ' + (own ? '' : 'not ') + 'taken'); }
}

// ---- the ship as a record
{
  const c = boot('modern'), SF = c.SF, H = SF.hangar, J = JSON.stringify, B = H.bare();
  ok(J([B.laser, B.shields, B.engine, B.control, B.pods, H.perf(B).weapons.every((v) => v === 0)]) === '[0,1,0,0,0,true]', 'the bare ship: laser 0, shields 1, nothing else');
  for (const bad of [null, 7, 'x', [], {}, { stock: 3 }]) ok(H.clean(bad) === null, 'no ship: ' + J(bad));
  const w = H.clean({ laser: 99, shields: -4, engine: 'NaN', control: 2.9, stock: { atg: 1e9, bomb: -1 }, xp: { laser: 5, control: 99, atg: 7 }, pods: 9, rack: [1, 99, 'x'], cheat: 'yes' });
  ok(w.laser === 7 && w.shields === 1 && w.engine === 0 && w.control === 2 && w.stock.atg === 999 && w.stock.bomb === 0 && w.xp.laser === 0 && w.xp.control === H.need(2) - 1 && w.xp.atg === 2 && w.pods === 4 && w.rack.join() === '1,8,0,0' && w.cheat === false, 'what is read back is checked and clamped ' + J(w));
  c.store[H.STORE] = '{broken'; ok(J(H.load()) === J(B), 'a broken store gives the bare ship');
  // all crystals of one kind: every level costs more than the one before, and nothing is wasted at the top
  const P = H.perf(B), xp = H.noXp(), at = []; for (let i = 1; i < 400 && P.weapons[0] < 7; i++) { const g = H.gain(P, xp, 1); if (g.up) at.push(i); } ok(at.length === 7 && at.every((v, i) => !i || v - at[i - 1] > (at[i - 1] - (at[i - 2] || 0) - 0.5)), 'laser by red crystals: levels after ' + at.join(', '));
  const g8 = H.gain(P, xp, 1); ok(g8 && g8.key !== 'laser', 'at level 7 a red crystal goes to the weakest part: ' + g8.key); for (const k of ['engine', 'control', 'shields']) P[k] = 7; ok(H.gain(P, xp, 1) === null, 'everything at 7: nothing to fill');
  // better(): value by value
  const a = Object.assign(H.bare(), { laser: 3, engine: 1, xp: Object.assign(H.noXp(), { laser: 1, engine: 2 }) }), b = Object.assign(H.bare(), { laser: 2, engine: 2, xp: Object.assign(H.noXp(), { laser: 4, engine: 1 }) }); a.stock.atg = 5; b.stock.ata = 7; const m = H.better(a, b);
  ok(m.laser === 3 && m.xp.laser === 1 && m.engine === 2 && m.xp.engine === 1 && m.stock.atg === 5 && m.stock.ata === 7, 'the better of two, value by value');
  // the keeper: a lost flight makes nobody weaker, a won one stores the ship as it is, a mark sticks to the flight
  const K = new SF.ShipKeeper(), s = H.bare(); s.laser = 4; s.shields = 3; s.stock.atg = 20; s.pods = 2; s.rack = [0, 0, 3, 5]; K.set(s);
  let T = fly(c, { god: false, perf: K.perf() }); K.start(T.g); ok(T.sh.podCount() === 2 && T.g.bonus.pickups.join() === '0,0,3,5' && T.sh.maxShields === 96, 'the flight has pods, rack and shields of the kept ship');
  T.sh.perf.weapons[0] = 1; T.sh.perf.weapons[1] = 0; T.sh.perf.engine = 2; T.sh.deleteWingPods(); K.stop(false); ok(K.ship.laser === 4 && K.ship.stock.atg === 20 && K.ship.engine === 2 && K.ship.pods === 2 && J(H.load()) === J(K.ship), 'a lost flight: what was gained stays, what was lost comes back');
  T = fly(c, { god: false, perf: K.perf() }); K.start(T.g); T.sh.perf.weapons[1] = 3; K.stop(true); ok(K.ship.stock.atg === 3 && K.ship.laser === 4, 'a won flight: the ship as it is');
  T = fly(c, { perf: K.perf() }); K.start(T.g); ok(!K.marked, 'a clean ship, no mark'); const q = K.now(); q.cheat = true; q.laser = 7; q.shields = 7; q.stock.bomb = 15; q.pods = 4; K.set(q); ok(T.sh.perf.weapons[0] === 7 && T.sh.maxShields === 224 && T.sh.shields === 224 && T.sh.perf.weapons[3] === 15 && T.sh.podCount() === 4 && K.marked, 'CHEAT MODE works at once in the air, and marks the flight');
  K.set(H.bare()); ok(K.marked && T.sh.perf.weapons[0] === 0 && T.sh.podCount() === 0 && T.sh.shields === 32 && !H.load().cheat, 'RESET SHIP in the air: the ship is clean, the flight stays marked'); K.stop(true);
  SF.hangarOptions.keepShip = false; const was = c.store[H.STORE]; T = fly(c); K.game = null; T.sh.perf.weapons[0] = 7; K.stop(true); ok(c.store[H.STORE] === was, 'ORIGINAL 1995 changes nothing of it');
}
// ---- the biggest battle with far too many crystals: the list never runs full for the others
const RUN = {};
for (const mode of MODES) {
  const c = boot(mode), SF = c.SF, w = new SF.World(c.SF_MAPS[MAP]), g = new SF.Game(w, { battle: SF.battleConfig({ map: MAP, friend: { fighters: 12, big: 4 }, enemy: { fighters: 12, big: 4 }, rule: 'endless', mode: 'join', god: true, seed: 5 }), perf: SF.hangar.perf(SF.hangar.bare()) }), ctl = new SF.PlayerControls(); let most = 0, extra = 0, refused = 0, asked = 0, ships = 0;
  for (let t = 0; t < 6000; t++) {
    g.tick(ctl); if (t % 12 === 0) g.bonus.addBonus(SF.rng.next() >>> 0, SF.rng.next() >>> 0, 40 * P24, 0, 0, 0, t & 7);
    const L = g.ships.items, long = L.filter((e) => e.kind === 'bonus' && e.alive && e.extra).length; extra = Math.max(extra, long); most = Math.max(most, g.ships.count); ships = Math.max(ships, L.filter((e) => e.alive && e.kind !== 'bonus').length);
    if (t > 300 && t % 50 === 0) { asked++; const m = g.arsenal.addSam(1000, 1000, 60 * P24, g.proxy, 0); if (!m) refused++; else m.shields = 0; }
    for (const q of [g.combat, g.lasers, g.arsenal, g.destr, g.bonus, g.fighters, g.ship, g.battle, g.mm]) if (q && q.events) q.events.length = 0;
  }
  RUN[mode] = refused; ok(most <= SF.MAX_SHIPS - 1 && extra <= 14 && asked > 100 && refused <= RUN.original * 1.5 + 3 /* (each battle runs its own way) */, mode + ': the biggest battle (' + ships + ' others): list at most ' + most + ', long crystals ' + extra + ', missiles refused ' + refused + ' of ' + asked); rows.push([mode, 'biggest battle, 4 minutes', 'list ' + most + ' of 63, long crystals ' + extra + ', refused ' + refused + ' of ' + asked, true]);
}
if (table) { const by = new Map(); for (const [m, w, v, g] of rows) { if (!by.has(w)) by.set(w, {}); by.get(w)[m] = (g ? '' : 'NO: ') + v; } console.log('| What | ORIGINAL | CLASSIC | MODERN |\n|---|---|---|---|'); for (const [w, o] of by) { const v = MODES.map((m) => o[m] || ''); console.log('| ' + w + ' | ' + (v[0] === v[1] && v[1] === v[2] ? v[0] + ' | same | same' : v.join(' | ')) + ' |'); } }
console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
