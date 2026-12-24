// node tests/space_test.js — whole missions against tools/space_sim.py: the eleven missions in space from the start to their ending, the
// battle D/1, and the orders to the wingmen (also on three planets), every frame.
// The oracle is written from the original's C and ARM code and checked against its compiled objects (tools/arm_referee.py missions), never
// from demo/js. Fixtures: tests/fixtures/space_*.json (python tools/space_sim.py --make-fixtures); "format" in the files explains them.
//
// Every option is off. Per frame five checksums: the state (random generator, status, flags, formation, docking, crystals), all ships, all
// shots and pieces, the player and the camera, the maps. The camera is the original's (class Cameras below, from Draw_Frame.c and
// Star3000.c): what it sees decides which ships burn thruster smoke, and that draws random numbers.
//
//   SPACE_TRACE=M/6:win:FROM:TO node tests/space_test.js       our states; the same text as
//   python tools/space_sim.py --trace M/6:win FROM TO          so a diff shows the first word that differs
//   SPACE_ONLY=M/6[:win] node tests/space_test.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const S = require('./sim_state.js'), { s32, ONE, KEY_PLAYER, KEY_LIST, KEY_GONE, FIXDIR } = S;
const T0 = Date.now(), KEYS = [[1, 'ArrowRight'], [2, 'ArrowLeft'], [4, 'ArrowUp'], [8, 'ArrowDown'], [16, 'ShiftLeft']];
const GROUPS = ['state', 'ships', 'shots', 'player', 'maps'], TYPES = ['chase', 'cockpit', 'track', 'flyby'];
const WORDS = JSON.parse(fs.readFileSync(path.join(FIXDIR, 'fighters_T7.json'), 'utf8')).fighter_words;

const files = () => fs.readdirSync(FIXDIR).filter((f) => /^space_.*\.json$/.test(f)).sort();
const readFx = (f) => JSON.parse(fs.readFileSync(path.join(FIXDIR, f), 'utf8'));
const crc = (words, seed) => zlib.crc32(Buffer.from(Int32Array.from(words).buffer), seed || 0);

// ---- draw_frame with the two cameras a mission has: camera[1] is the player's (chase or cockpit), camera[0] zooms in at the start, looks
// at the place where the player died, or circles the place of who had to survive (Star3000.c:648-662, Draw_Frame.c)
class Cameras {
  constructor(ctx, g) {
    this.SF = ctx.SF; this.g = g; this.view = 'chase'; this.current = 0; this.yRot0 = 0; this.zoom0 = 1100; this.tracking0 = false;
    this.dead1 = 0; this.dead1At = null; this.lost = null; this.lostRot = 0; this.engineZoom = 0; this.seen = false; this.lastXRot = 0;
    this.x = this.y = this.z = 0; this.viewed = false; this.size = ((1 << 22) + g.gfx.ships['0'].clip) >> 12;
    const C = g.combat, M = g.mm, reg = M.registerDeath.bind(M), dead = C.playerDeath.bind(C), count = C.statusCount.bind(C), update = C.statusUpdate.bind(C);
    // control_registerdeath: somebody who had to survive; the player
    M.registerDeath = (e) => { const k = e.sdb && e.sdb.sdbType === 0 && (e.sdb.kill === 2 || e.sdb.kill === 3), at = [e.x | 0, e.y | 0, e.z | 0]; reg(e); if (k) { this.lost = at; this.current = 0; } };
    C.playerDeath = () => { const p = g.proxy, at = [p.x | 0, p.y | 0, p.z | 0]; dead(); this.tracking0 = true; this.current = 0; this.dead1 = 37; this.dead1At = at; };
    // status_updatestatus
    C.statusCount = () => { if (this.dead1 > 0) this.dead1 -= 1; count(); };
    C.statusUpdate = () => {
      const st = C.status;
      if (st.status === 'zoomin') {
        if (this.current === 0) { if (st.count < 0) this.current = 1; else { this.yRot0 = -(st.count << 10); this.zoom0 = 1100 + (st.count << 6); } }
      } else if ((st.status === 'crashed' || st.status === 'gameoverwait') && st.count < 0) this.current = 1;
      update();
    };
  }
  at(v, x, y, z, xr, yr, zr) { const n = this.SF.rotateNode(x, y, z, xr, yr, zr, [0, 0, 0]); this.x = (v.x + n[0]) | 0; this.y = (v.y + n[1]) | 0; this.z = (v.z + n[2]) | 0; }
  floor(up) { const h = ((this.g.world.findHeightFixed(this.x >>> 0, this.y >>> 0) | 0) + up) | 0; if (this.z < h) this.z = h; }
  draw() {
    const g = this.g, SF = this.SF, st = g.combat.status.status, p = g.proxy, dock = g.mm.dock, ground = !g.world.space, away = st === 'crashed' || st === 'gameoverwait' || this.current === 0;
    const kind = away ? (this.tracking0 ? 'track' : 'chase') : this.view, yRot = away ? this.yRot0 : 0, zoom = away ? this.zoom0 : 1100, lost = away ? this.lost : this.dead1 > 0 ? this.dead1At : null;
    const docked = dock.status !== 0; let ship = docked ? g.ships.now(dock.ship) : p;
    this.viewed = false;
    if (kind === 'chase' && !docked && !lost) this.follow(yRot, zoom);
    if (kind === 'track' || docked || lost) {
      this.seen = false;
      if (kind === 'track' || lost) { const b = ship.type >> 4 === 2 && !lost ? 30 : 28, mid = (q) => (((q >> b) << b) + (1 << (b - 1))) | 0; this.x = mid(ship.x | 0); this.y = mid(ship.y | 0); this.z = mid(ship.z | 0); }
      if (kind !== 'track' && !lost) { this.at(ship, 0, 7 << 21, 5 << 20, ship.xr, ship.yr, ship.zr); ship = p; }
      if (lost) { this.lostRot = (this.lostRot + 16) & 1023; this.x = (lost[0] + (SF.cosT(this.lostRot) << 15)) | 0; this.y = (lost[1] + (SF.sinT(this.lostRot) << 15)) | 0; this.z = (lost[2] + (8 << 24)) | 0; }
      if (ground) this.floor(1 << 24);
    } else if (ground) this.floor(1 << 21);
    if (kind === 'cockpit' && !docked && !lost) { this.at(p, 0, 0, 1 << 20, p.xr, p.yr, p.zr); this.viewed = true; this.seen = false; }
    this.engineZoom += ship.thrustControl >> 6; this.engineZoom -= this.engineZoom >> 4;
    this.near();
  }
  follow(yRot, zoom) {
    const SF = this.SF, RL = SF.ROT_LIMIT, s = this.g.ship, p = this.g.proxy, zr = p.zr >> 10, back = Math.imul(zoom, this.size) >> 10;
    let cy = (p.yr + yRot) & RL; if (cy > 1 << 19) cy -= 1 << 20; cy = (Math.imul(cy, SF.cosT(0)) >> 12) & RL;
    const x = Math.imul(s.y_control, SF.sinT(zr)) >> 1, y = (-(back + this.engineZoom) << 12) | 0, z = (Math.imul(back >> 2, SF.cosT((yRot & RL) >> 10)) + (Math.imul(s.y_control, SF.cosT(zr)) >> 3)) | 0;
    let cx = (512 + (p.xr >> 10)) & 1023;
    if (this.seen) {
      let t = cx - this.lastXRot; if (t > 512) t -= 1024; if (t < -512) t += 1024;
      if (t > 32) { t -= (t - 32) >> 1; if (t > 48) t -= (t - 48) >> 1; if (t > 64) t = 64; }
      if (t < -32) { t -= (t + 32) >> 1; if (t < -48) t -= (t + 48) >> 1; if (t < -64) t = -64; }
      cx = (this.lastXRot + t) & 1023;
    }
    this.lastXRot = cx; this.at(p, x, y, z, ((cx - 512) << 10) & RL, (cy >> 10) << 10, 0); this.seen = true;
  }
  // Draw_Land.c:144-290: can_see for the next frame
  near() {
    const H = 1 << 29, F = 1 << 30;
    for (const e of this.g.ships.items) {
      if (!e.alive) continue;
      const small = e.kind === 'fighter', big = e.kind === 'big';
      if ((small || big) && this.SF.isCloaked(e)) { e.canSee = true; continue; }
      if (!small && !big && !(e === this.g.proxy && !this.viewed)) continue;
      const r = small || big ? F : H, d = [(e.x - this.x) | 0, (e.y - this.y) | 0, (e.z - this.z) | 0];
      const see = d.every((v) => v > -r && v < r) && !(small && Math.max(...d.map(Math.abs)) > H);
      if (e === this.g.proxy) this.g.ship.canSee = see; else e.canSee = see;
    }
  }
}

// ---- our state in the words of the fixture's checksums
function words(ctx, g, draws, cam) {
  const SF = ctx.SF, s = g.ship, b = g.bonus, a = b.adder || {}, c = g.combat, M = g.mm, gs = SF.groundState, live = g.ships.items.filter((e) => e.alive);
  const key = (v) => { if (v === null || v === undefined) return 0; if (typeof v === 'number') return v; const e = g.ships.now(v), i = live.indexOf(e); return e === g.proxy ? KEY_PLAYER : i < 0 ? KEY_GONE : KEY_LIST + i; };
  const state = [SF.rng.s1, SF.rng.s2, draws, S.STATUS[c.status.status], c.status.count, c.status.dec, g.destr.score, c.lives, c.defenceTimer, M.timer, g.destr.destroyed, M.enemyAirCount, M.enemyGroundCount,
    M.flagAllGroundDead, M.flagAllShipDead, M.flagDefendLand, M.flagWaitingToDock, M.friendlyFire, g.battle ? g.battle.formationMode : M.formationMode].concat(M.formation.slice(1).map(key),
    [M.dock.status, M.dock.counter, key(M.docked), M.scannerBust, M.hitsAllowed, gs.laserCounter, gs.missileCounter, gs.podCounter], [0, 1, 2, 3].map((i) => b.pickups[i] | 0),
    [b.pickupCount, b.fastCrystals, b.megaShip, b.clock1, b.clock2, b.clock3, b.collisionThisFrame, b.toggle, a.x, a.y, a.z, a.counter].map((v) => v | 0));
  const { sm, br, ex } = S.effectRows(ctx, g), lr = S.laserRows(g), sr = S.shipRows(g), fr = S.fighterRows(ctx, g, WORDS, [], true, true), fl = S.flightWords(ctx, s);
  let player;
  if (g.battle) { const D = g.battle.director, at = live.indexOf(g.ships.now(D.entry)); player = fl.concat([D.x, D.y, D.z, TYPES.indexOf(D.type), at < 0 ? KEY_GONE : KEY_LIST + at, D.view, D.instance]); } else {
    const p = g.proxy, p1 = M.data.performances[0];
    player = [S.pos(s.x), S.pos(s.y), Math.round(s.z * ONE) | 0, s.x_rot, s.y_rot, s.z_rot, s.x_vel, s.y_vel, s.z_vel, s.speed, s.shields, s.damage, s.damage_counter, s.z_roller, s.counter, S.fireOf(s), s.podBits | 0,
      s.deadPlayerCounter | 0].concat(S.perfWords(s.perf), M.data.specialSetup === 1 ? [p1.laserRate, p1.missileRate, p1.launchRate] : [], s.normalPerf ? [1].concat(S.perfWords(s.normalPerf)) : [0], fl, [key(p.target), key(p.target2), key(p.target3), s.canSee ? 1 : 0, cam.x, cam.y, cam.z, cam.viewed ? 1 : 0]);
  }
  return { state, player, sr, fr, lr, sm, br, ex, beam: [c.beam.onLastFrame, c.beam.xBend, c.beam.yBend] };
}
function checks(g, w) {
  const W = g.world, flat = (rows) => [].concat(...rows);
  const maps = zlib.crc32(Buffer.from(g.destr.collision), zlib.crc32(Buffer.from(W.poly), zlib.crc32(Buffer.from(W.height))));
  return [crc(w.state), crc(flat(w.sr).concat(flat(w.fr))), crc(w.beam.concat(flat(w.lr), flat(w.sm), flat(w.br), flat(w.ex))), crc(w.player), maps].map((v) => v & 65535);
}
function text(f, ops, w) {
  const row = (r) => r.map((v) => String(s32(v))).join(' '), out = ['F' + f + ' in=' + JSON.stringify(ops), '  state ' + row(w.state), '  player ' + row(w.player)];
  w.sr.forEach((r, k) => out.push('  entry ' + k + ' ' + row(r))); w.fr.forEach((r) => out.push('  ship ' + row(r)));
  for (const [name, rows] of [['laser', w.lr], ['smoke', w.sm], ['bit', w.br], ['boom', w.ex]]) rows.forEach((r, k) => out.push('  ' + name + ' ' + k + ' ' + row(r)));
  return out.join('\n');
}

// ---- one flight of the fixture. mock: that frame gets one wrong word (does the harness see it?)
function replay(ctx, fx, name, trace, mock) {
  const SF = ctx.SF, fl = fx.flights[name], out = { name: fx.mission + ':' + name, frames: 0, ms: 0, most: 0, eye: 0, bad: null, ending: '' }; const ticks = [];      // the middle tick counts: other work on the computer does not
  SF.powerOn = true; SF.podShieldAdder = 7; SF.Destruction.cache = null; for (const k in SF.groundState) SF.groundState[k] = 0;
  const want = Buffer.from(fl.checks, 'base64'), battle = fx.mission[0] === 'D';
  const pp = fl.perf, inputs = new Map(battle ? [] : JSON.parse(S.unz(fl.inputs).toString()).map((r) => [r[0], r.slice(1)]));
  ctx.draws = 0;
  const world = new SF.World(ctx.SF_MAPS[fx.map]), g = new SF.Game(world, battle ? { battle: { preset: fx.mission }, seeds: fl.seeds } : { mission: SF.missionById(fx.mission), perf: { engine: pp[0], control: pp[1], shields: pp[2], weapons: pp.slice(3) }, god: false });
  g.raw = true;                                        // (the page keeps its references: docs/07 58)
  if (battle) g.battle.director.leaveWreck = 0;
  const cam = battle ? null : new Cameras(ctx, g), eye = battle || !SF.DrawCamera ? null : new SF.DrawCamera(g.gfx.ships['0'].clip), ctrl = new SF.PlayerControls(), s = g.ship;
  let keys = 0, stick = null, fire = null;
  const input = { isDown: (c) => KEYS.some(([b, k]) => k === c && (keys & b)) }, at = (i) => g.ships.items.filter((e) => e.alive)[i];
  const check = (f, ops) => {
    const w = words(ctx, g, ctx.draws, cam), mine = checks(g, w);
    if (trace && f >= trace[0] && f <= trace[1]) console.log(text(f, ops, w));
    const wrong = GROUPS.filter((_, i) => mine[i] !== want.readUInt16LE((f * GROUPS.length + i) * 2));
    if (!wrong.length) return true;
    if (!out.bad) out.bad = { f, diff: wrong };
    return !!trace && f < trace[1];                    // (a trace goes on to its last frame)
  };
  if (!check(0, [])) return out;
  for (let f = 1; f <= fl.frames; f++) {
    const ops = inputs.get(f) || [];
    for (const op of ops) {
      const k = op[0];
      if (k === 'pose') {
        s.x = (op[1] >>> 0) / ONE; s.y = (op[2] >>> 0) / ONE; s.z = op[3] / ONE;
        s.x_rot = op[4]; s.y_rot = op[5]; s.z_rot = op[6]; s.x_dir = op[7]; s.y_dir = op[8]; s.speed = op[9];
      } else if (k === 'keys') { keys = op[1]; stick = null; } else if (k === 'stick') stick = op.slice(1);
      else if (k === 'fire') fire = op[1];
      else if (k === 'shields') s.shields = op[1];
      else if (k === 'ammo') s.perf.weapons[op[1]] = op[2];
      else if (k === 'pods') for (let i = 0; i < op[1]; i++) g.arsenal.addWingPod(g.proxy);
      else if (k === 'target') g.proxy.target = op[1] === null ? null : at(op[1]);
      else if (k === 'lock') g.proxy.target = op[1];
      else if (k === 'view') cam.view = op[1];
      else if (k === 'hit') at(op[1]).shields = op[2];
      else if (k === 'move') { const e = at(op[1]); e.x = op[2] >>> 0; e.y = op[3] >>> 0; e.z = op[4]; }
      else if (k === 'order') SF.giveOrder(g, op[1]);
      else throw new Error('input ' + k);
    }
    if (s.shields > 0) { if (stick) { ctrl.x = stick[0]; ctrl.y = stick[1]; ctrl.z = stick[2]; ctrl.thrust = stick[3]; } else ctrl.update(input); }
    ctrl.fire = fire; ctrl.brake = false;
    ctx.draws = 0;
    const t = process.hrtime.bigint();
    if (battle) g.tick(); else g.tick(ctrl, { camera: { x: (cam.x >>> 0) / ONE, y: (cam.y >>> 0) / ONE, z: cam.z / ONE } });      // (the camera of the last picture: comets)
    ticks.push(Number(process.hrtime.bigint() - t) / 1e6);
    if (mock === f) g.mm.entries.find((e) => e && e.alive).gotoZ += 1;
    for (const o of [s, g.lasers, g.destr, g.bonus, g.arsenal, g.combat, g.fighters, g.mm]) if (o) o.events.length = 0;
    out.most = Math.max(out.most, g.ships.count);
    if (cam) cam.draw();
    // the page's own camera (SF.DrawCamera) stands where the original's does while a mission begins
    if (eye && f < 40) { const st = g.combat.status, bay = g.mm.dock.status !== 0 ? g.mm.dock.ship : null, v = eye.tick(s, bay ? 'docked' : 'chase', g.world.space, bay, st.status === 'zoomin' ? st.count : -1); if ((v.x | 0) !== cam.x || (v.y | 0) !== cam.y || (v.z | 0) !== cam.z) out.eye++; }
    if (!check(f, ops)) break;
    out.frames++;
  }
  ticks.sort((a, b) => a - b); out.ms = (ticks[ticks.length >> 1] || 0) * out.frames;
  const c = g.combat, e = fl.ending;
  out.ending = [S.STATUS[c.status.status], g.destr.score, c.lives, g.mm.enemyAirCount, g.destr.destroyed].join() === [e.status, e.score, e.lives, e.enemies_shot, e.ground_objects].join() ? 'as in the oracle' : 'another one';
  return out;
}

if (!isMainThread) {
  const ctxs = new Map();
  parentPort.on('message', (j) => {
    const fx = readFx(j.file); let r;
    if (!ctxs.has(fx.map)) ctxs.set(fx.map, S.loadGame([fx.map]));
    try { r = replay(ctxs.get(fx.map), fx, j.name, null, j.mock); } catch (e) { r = { name: fx.mission + ':' + j.name, frames: 0, ms: 0, bad: { f: -1, diff: [String(e.stack).split('\n').slice(0, 5).join(' ')] } }; }
    r.mock = j.mock; parentPort.postMessage(r);
  });
} else if (process.env.SPACE_TRACE) {
  const [mid, name, lo, hi] = process.env.SPACE_TRACE.split(':'), fx = readFx('space_' + mid.replace('/', '') + '.json'), r = replay(S.loadGame([fx.map]), fx, name, [+lo, +hi]);
  console.log(r.bad ? 'first divergence at frame ' + r.bad.f + ': ' + r.bad.diff.join(', ') : 'equal, ' + r.frames + ' frames');
} else main();

async function main() {
  let passes = 0, fails = 0;
  const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL ' + msg); } return c; };
  const only = (process.env.SPACE_ONLY || '').split(':'), jobs = [], results = [];
  for (const file of files()) { const fx = readFx(file); if (only[0] && only[0] !== fx.mission) continue; for (const name in fx.flights) if (!only[1] || only[1] === name) jobs.push({ file, name, frames: fx.flights[name].frames, mission: fx.mission }); }
  jobs.sort((a, b) => b.frames - a.frames);
  if (!only[0]) {
    const have = (m) => jobs.filter((j) => j.mission === m).map((j) => j.name);
    ok(['T/8', 'E/2', 'E/12', 'M/2', 'M/5', 'M/6', 'M/11', 'M/12', 'H/8', 'H/10', 'H/12'].every((m) => have(m).includes('win') && have(m).some((n) => n === 'fail' || n === 'loss')), 'every mission in space is won and lost once');
    ok(have('D/1').length === 2, 'the battle D/1, twice');
    jobs.push(Object.assign({}, jobs.find((j) => j.mission === 'T/8'), { mock: 200 }));
  }
  const pool = Math.min(jobs.length, Math.max(4, Math.min(16, os.cpus().length >> 1)));
  await Promise.all(Array.from({ length: pool }, () => new Promise((res, rej) => {
    const wk = new Worker(__filename), next = () => { const j = jobs.shift(); if (j) wk.postMessage(j); else { wk.terminate(); res(); } };
    wk.on('message', (r) => { results.push(r); next(); }); wk.on('error', rej); next();
  })));
  results.sort((a, b) => (a.name < b.name ? -1 : 1));
  let frames = 0, slow = { ms: 0 };
  for (const r of results) {
    if (r.mock) { ok(r.bad && r.bad.f === 200 && r.bad.diff.join() === 'ships', 'the harness sees one wrong word: ' + JSON.stringify(r.bad)); continue; }
    frames += r.frames; const per = r.ms / Math.max(1, r.frames); if (per > slow.ms) slow = { ms: per, name: r.name, most: r.most };
    ok(!r.bad, r.name + ' leaves the oracle at frame ' + (r.bad && r.bad.f) + ': ' + (r.bad && r.bad.diff.join(', ')) + (r.bad && r.bad.f >= 0 ? '   (SPACE_TRACE=' + r.name + ':' + r.bad.f + ':' + r.bad.f + ')' : ''));
    if (!r.bad) ok(r.ending === 'as in the oracle', r.name + ': the ending is ' + r.ending);
    if (!r.bad) ok(!r.eye, r.name + ": the page's camera stands elsewhere in " + r.eye + ' of the first 39 pictures');
    if (process.argv.includes('--show')) console.log(r.name, r.frames, 'frames', per.toFixed(3) + ' ms', r.most, 'ships', r.bad ? 'BAD ' + r.bad.f + ' ' + r.bad.diff.join(',') : 'ok');
  }
  if (!only[0]) ok(slow.ms < 4, 'the middle tick stays under 4 ms in the fullest flight: ' + slow.name + ' ' + slow.ms.toFixed(2) + ' ms, ' + slow.most + ' ships');
  console.log(frames + ' frames of ' + results.length + ' flights equal; slowest flight ' + slow.name + ' ' + slow.ms.toFixed(2) + ' ms a tick (' + ((Date.now() - T0) / 1000).toFixed(1) + ' s)');
  console.log(passes + ' passed, ' + fails + ' failed');
  process.exit(fails ? 1 : 0);
}
