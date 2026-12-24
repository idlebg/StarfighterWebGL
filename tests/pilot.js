// tests/pilot.js — a pilot for node who flies as a person does (no test by itself; docking_test.js, aid_test.js and tools/aid_metrics.js fly
// with it). He has the page's own controls and nothing else: a hand on the mouse (or fingers on the keys), a throttle, a trigger. He sees
// late, his hand shakes, he turns no faster than a hand does, and he is never put anywhere. The robot of missions_play_test.js is the
// other kind: it plays by the rules but is put near each target.
//
//   const { boot, Flight, Pilot } = require('./pilot.js');
//   const SF = boot(['T/1']).SF, F = new Flight(SF, 'T/1', { mode: 'modern', ship: SF.hangar.bare(), seed: 3 });
//   const P = new Pilot(F, { hand: 'mouse', skill: 1 }); while (!F.over && F.t < 9000) { P.think(); F.tick(); }
//
// skill: 0 the first flight of one's life, 1 somebody who has played for an hour, 2 an old hand
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), P24 = 16777216, TAU = Math.PI * 2, D = Math.PI / 180;
const JS = ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction', 'sf_crystals', 'sf_hangar', 'sf_player', 'sf_combat', 'sf_mission', 'sf_wing', 'sf_fighters', 'sf_game',
  'sf_lockon', 'sf_camera', 'sf_keys', 'sf_controls', 'sf_steer', 'sf_assist'];
const wrap = (d) => ((d + 128) % 256 + 256) % 256 - 128, wrapPi = (a) => a - TAU * Math.floor((a + Math.PI) / TAU), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const read = (root, f) => fs.readFileSync(path.join(root, f), 'utf8');

// the simulation of the page in a context of its own. ids: whose maps are needed. o.root: another copy of the game (the one from before)
function boot(ids, o) {
  const root = (o && o.root) || ROOT, c = { console, Buffer }; c.window = c; c.globalThis = c; vm.createContext(c);
  const data = fs.readdirSync(path.join(root, 'demo/data')).filter((f) => /^(graphics_|missions|recipes).*\.js$/.test(f)).sort().map((f) => 'demo/data/' + f);
  const more = ['sf_docking', 'sf_aid'].map((f) => 'demo/js/' + f + '.js').filter((f) => fs.existsSync(path.join(root, f)));
  for (const f of JS.map((q) => 'demo/js/' + q + '.js').concat(data, more)) vm.runInContext(read(root, f), c, { filename: f });
  for (const map of new Set((ids || []).map((id) => c.SF.missionById(id).map))) vm.runInContext(read(root, 'demo/maps/' + map + '.js'), c, { filename: map });
  return c;
}

// one flight, ticked as sf_main.js ticks it: controls, mouse, steering, the parts' hands on the stick, the game, the lock
class Flight {
  constructor(SF, id, o) {
    o = this.o = Object.assign({ mode: 'modern', seed: 0, ship: null, help: 0, god: false, supply: true }, o); this.SF = SF; this.c = null;
    SF.applyGameplayPreset(o.mode); SF.destructionOptions.damageScale = o.mode === 'original' ? 1 : 3; SF.combatOptions.hitboxScale = o.mode === 'original' ? 1 : 0.5;
    const m = SF.missionById(id); this.data = m;
    this.w = new SF.World(o.map || globalMap(SF, m.map)); const ship = this.ship0 = o.ship || SF.hangar.bare();
    this.g = new SF.Game(this.w, { mission: m, god: o.god, perf: SF.hangar.perf(ship) }); SF.hangar.fit(this.g, ship); this.M = this.g.mm; this.sh = this.g.ship; this.P = this.g.proxy;
    for (let i = 0; i < o.seed; i++) SF.rng.next();
    if (o.help && SF.aid) this.aid = SF.aid.begin(this.g, typeof o.help === 'number' ? SF.aid.plan(m, o.help) : o.help);
    this.held = new Set(); this.input = { isDown: (code) => this.held.has(code) };
    this.ctl = new SF.PlayerControls(); this.mouse = new SF.MouseFlight(); this.steer = new SF.Steer(); this.level = new SF.FlightAssist(); this.pad = {}; this.cam = new SF.DrawCamera(4710400);
    this.dockHelp = SF.Docking && SF.aidOptions.dockHelp ? new SF.Docking() : null; this.dockLog = [];
    this.t = 0; this.log = []; this.count = { bumps: 0, deaths: 0, hits: 0, crash: 0, pickups: 0, launches: 0 }; this.supplied = 0; this.msgs = [];
  }
  get status() { return this.g.combat.status.status; }
  get over() { const s = this.status; return s === 'missioncompleted' || s === 'gameover'; }
  get won() { return this.status === 'missioncompleted'; }
  tick() {
    const { g, SF, sh, M } = this, docking = M.dock.status !== 0;
    this.ctl.update(this.input); if (this.weapon !== undefined) this.ctl.weapon = this.weapon;
    this.mouse.update(this.ctl, this.input, sh); this.steer.update(this.ctl, this.input, sh, { mouse: this.mouse, pad: this.pad, docking });
    this.level.update(this.ctl, this.input, sh, this.w, { mouse: this.mouse, pad: this.pad, docking });
    if (this.dockHelp) { this.dockHelp.steer(g, this.ctl, { mouse: this.mouse, steer: this.steer, input: this.input, pad: this.pad }); for (const e of this.dockHelp.events) this.dockLog.push(e); this.dockHelp.events.length = 0; }
    g.tick(this.ctl, {}); if (this.aid && !this.aid.over) SF.aid.tick(this.aid);
    if (this.o.supply && this.o.mode !== 'original' && !this.supplied && this.status === 'continue' && M.dock.status === 0 && sh.shields > 0) this.supplied = SF.hangar.supply(g, Math.max(1, SF.hangar.advice(this.data))) || 1;
    g.lockPass(this.cam.tick(sh, docking ? 'docked' : 'chase', g.destr.setId === SF.GRAPHICS_SET.SPACE, docking ? M.dock.ship : null));
    const C = this.count; this.bumped = false;
    for (const e of M.events) { if (e.type === 'bigBump') { C.bumps++; this.bumped = true; } else if (e.type === 'message' && this.msgs.indexOf(e.text) < 0) this.msgs.push(e.text); else if (e.type === 'failed') this.why = e.why; if (e.type === 'dock') this.log.push([this.t, 'dock ' + e.state]); }
    for (const e of g.combat.events) if (e.type === 'playerDestroyed') { C.deaths++; this.log.push([this.t, 'ship lost']); } else if (e.type === 'laserHit' && e.player) C.hits++;
    for (const e of sh.events) if (e.type === 'dent' || e.type === 'ram') { C.crash++; }
    for (const e of g.bonus.events) if (e.type === 'pickup') C.pickups++;
    for (const e of g.fighters.events) if (e.type === 'launch') C.launches++;
    for (const q of [M, g.fighters, g.combat, g.lasers, g.arsenal, g.destr, g.bonus, sh]) if (q.events) q.events.length = 0;
    this.t++;
  }
}
const MAPS = new Map();
function globalMap(SF, name) { if (!MAPS.has(name)) { const c = { }; c.window = c; c.globalThis = c; vm.createContext(c); vm.runInContext(read(ROOT, 'demo/maps/' + name + '.js'), c); MAPS.set(name, c.SF_MAPS[name]); } return JSON.parse(JSON.stringify(MAPS.get(name))); }

// ---- the person. think() before every tick: what he sees and wants, then the hand
const SKILL = [
  { late: 9, shake: 2.2, turn: 90, dead: 5.0, pull: 0.6, rest: 0.25 },
  { late: 6, shake: 1.2, turn: 150, dead: 3.0, pull: 0.9, rest: 0.4 },
  { late: 4, shake: 0.6, turn: 240, dead: 1.8, pull: 1.1, rest: 0.5 },
];
class Pilot {
  constructor(F, o) {
    this.F = F; o = Object.assign({ hand: 'mouse', skill: 1, seed: 1, wise: false }, o); this.o = o; this.k = SKILL[o.skill]; let s = 12345 + o.seed * 7919; this.rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    this.sx = this.sy = 0; this.h = 0; this.p = 0; this.gas = 1; this.stop = false; this.trigger = null; this.note = ''; this.next = 0;
    if (o.hand === 'mouse') F.mouse.engage(F.sh, true);
  }
  gauss() { return Math.sqrt(-2 * Math.log(this.rnd() + 1e-9)) * Math.cos(TAU * this.rnd()); }
  get at() { const s = this.F.sh; return { x: s.x, y: s.y, z: s.z, h: this.F.SF.rotToRad(s.x_rot), p: wrapPi(this.F.SF.rotToRad(s.y_rot)), v: s.speed / 4096 }; }
  // the way to a point as heading, climb angle, distance
  to(x, y, z) { const s = this.F.sh, dx = wrap(x - s.x), dy = wrap(y - s.y), dz = z - s.z, f = Math.hypot(dx, dy); return { h: Math.atan2(-dx, -dy), p: Math.atan2(dz, f), d: Math.hypot(f, dz), f }; }
  aim(x, y, z) { const q = this.to(x, y, z); this.h = q.h; this.p = q.p; return q; }
  // how far the nose is off a direction, in degrees
  off(q) { const a = this.at, c = Math.sin(a.p) * Math.sin(q.p) + Math.cos(a.p) * Math.cos(q.p) * Math.cos(a.h - q.h); return Math.acos(clamp(c, -1, 1)) / D; }
  // he does not fly into the ground he sees, nor into what stands on it: the climb angle that clears it over the next seconds
  clear(p, h, low, but) {
    const { sh } = this.F, v = Math.max(sh.speed, 700) / 4096; let up = p;
    for (const n of [5, 10, 16, 23, 32, 44]) { const d = v * n, z = this.top(sh.x - Math.sin(h) * d, sh.y - Math.cos(h) * d, but) + (low === undefined ? 1.6 : low); up = Math.max(up, Math.atan2(z - sh.z, d)); }
    return Math.min(up, 1.2);
  }
  // the ground at a place, or the roof of what stands there (the collision map: an object's cells point at it)
  top(x, y, but) {
    const { w, g } = this.F, SF = this.F.SF; if (w.space) return -1e6; x = SF.wrap(x); y = SF.wrap(y); const z = w.findHeight(x, y) / 8, gr = ((y >> 1) << 7) | (x >> 1), t = w.poly[gr], rec = t ? g.destr.rec(t) : null; if (!rec || !rec.boxes || !rec.boxes.length || (but && Math.abs((x >> 1) - (but & 127)) < 2 && Math.abs((y >> 1) - (but >> 7)) < 2)) return z;
    let r = this.roofs || (this.roofs = {}); if (r[t] === undefined) r[t] = Math.max(0, ...rec.boxes.map((b) => Math.max(b[6], b[9]))) / P24; return z + Math.min(6, r[t]);
  }
  // the hand: the mouse moves the aim, or fingers press keys. The wish is this.h / this.p, this.gas 0 .. 1, this.stop (brake), this.trigger
  hand() {
    const F = this.F, K = this.k, a = this.at, q = Math.exp(-1 / 10), n = K.shake * D * Math.sqrt(1 - q * q), key = (code, on) => { if (on) F.held.add(code); else F.held.delete(code); };
    this.sx = this.sx * q + this.gauss() * n; this.sy = this.sy * q + this.gauss() * n;
    if (this.o.hand === 'mouse') {
      const m = F.mouse, top = K.turn * D / 25; m.h = wrapPi(m.h + clamp(wrapPi(this.h + this.sx - m.h), -top, top)); m.p = clamp(m.p + clamp(this.p + this.sy - m.p, -top, top), -1.35, 1.35);
    } else if (F.t % 4 === 0) {                            // keys: nothing shorter than a tap, and he lets go when it looks right
      const eh = wrapPi(this.h - a.h + this.sx) / D, ep = (this.p - a.p + this.sy) / D, dead = K.dead, was = this.was || [0, 0], go = (e, w) => (Math.abs(e) > (w ? dead * 0.5 : dead) ? Math.sign(e) : 0);
      const l = go(eh, was[0]), u = go(ep, was[1]); this.was = [l, u]; key('KeyD', l > 0); key('KeyA', l < 0); key('KeyS', u > 0); key('KeyW', u < 0);
    }
    key('ShiftLeft', this.gas > 0.99 || (this.gas > 0 && (F.t % 25) / 25 < this.gas)); key('KeyX', this.stop); key('Space', this.trigger !== null); F.weapon = this.trigger === null ? 0 : this.trigger;
  }
  think() { const F = this.F, s = F.status; if (s !== 'continue') { this.trigger = null; this.gas = 0; this.hand(); return; } this.brain(); this.around(); this.rocks(); this.pullUp(); this.hand(); }
  // a big ship of his own side in the way (a station, the mothership he does not dock with): over it, under it or round it, whichever is nearest
  around() {
    const F = this.F, sh = F.sh; if (F.M.dock.status !== 0 || F.t < (this.free || 0) || F.w.space) return; const docks = F.M.objective().waitingToDock, v = Math.max(700, sh.speed) / 4096;
    for (const e of F.M.entries) {
      if (!e || !e.alive || e.kind !== 'big' || e.sdb.side !== 1 || (docks && e.type === 33)) continue; const B = e.rec && e.rec.boxes; if (!B || !B.length) continue;
      const box = e._hull || (e._hull = { r: Math.max(...B.map((b) => Math.max(Math.abs(b[4]), Math.abs(b[5]), Math.abs(b[7]), Math.abs(b[8])))) / P24 + 1.6, lo: Math.min(...B.map((b) => b[6])) / P24 - 1.4, hi: Math.max(...B.map((b) => b[9])) / P24 + 1.4 });
      const q = this.to(e.x / P24, e.y / P24, e.z / P24), off = wrapPi(this.h - q.h), lat = q.f * Math.sin(off), gap = Math.max(0.6, q.f - box.r), z = e.z / P24 - sh.z, lo = z + box.lo, hi = z + box.hi;
      if (q.f > box.r + v * 34 + 2 || (q.f > box.r && (Math.cos(off) < 0 || Math.abs(lat) > box.r))) continue; const at = Math.tan(clamp(this.p, -1.2, 1.2)) * gap; if (q.f <= box.r ? 0 < lo || 0 > hi : at < lo || at > hi) continue;
      const over = Math.atan2(hi, gap), under = Math.atan2(lo, gap), turn = q.f > box.r ? Math.asin(Math.min(1, box.r / q.f)) - Math.abs(off) : 9, dn = sh.z + lo > (F.g.world.space ? -99 : 2);
      const up = Math.abs(over - this.p), dp = dn ? Math.abs(under - this.p) : 9; if (turn < up && turn < dp) this.h = wrapPi(this.h + (lat < 0 ? -turn : turn)); else this.p = up <= dp ? over : under; this.stop = false;
    }
  }
  // space has no ground, it has rocks, and hulls of his own side: he looks along his way for the next second or two (the better the pilot the further) and goes
  // over, under or round what stands there, by the smallest turn that is free; what is right before the nose comes first. A rock is seen a little bigger than it is
  rocks() {
    const F = this.F, sh = F.sh, W = F.w; if (!W.space || F.M.dock.status !== 0 || sh.dead) return; const a = this.at, v = Math.max(700, sh.speed) / 4096, far = v * 25 * (0.5 + this.k.pull), wide = 0.55 * P24, H = this.hulls();
    const free = (h, p, d) => {
      const cx = -Math.sin(h) * Math.cos(p), cy = -Math.cos(h) * Math.cos(p), cz = Math.sin(p), at = (k) => [Math.round((sh.x + cx * k) * P24), Math.round((sh.y + cy * k) * P24), Math.round((sh.z + cz * k) * P24)];
      for (const q of H) { let deep = q.in; const to = Math.min(d, q.d + 9, q.foe ? v * (q.small ? 10 : 14) : 99); for (let k = 0.6; k < to; k += 0.6) { const n = k / v, u = q.deep(cx * k - q.vx * n, cy * k - q.vy * n, cz * k - q.vz * n); if (u > Math.max(0, deep)) return false; deep = Math.min(deep, u); } }      // (who is too close already may go wherever it does not get closer)
      for (let q = 0; q < d; q += 9) { const e = Math.min(d, q + 9), A = at(q), B = at(e); if (A[2] > 14 * P24 && B[2] > 14 * P24 || A[2] < -2 * P24 && B[2] < -2 * P24) continue; if (W.checkSegment(A[0], A[1], A[2], B[0], B[1], B[2], null, true, wide)) return false; } return true; };
    const now = free(a.h, a.p, far * 0.5), wish = free(this.h, this.p, far); if (now && wish) { this.dodge = null; return; }
    const D0 = this.dodge; if (D0 && F.t < D0.t + 8 && free(D0.h, D0.p, far * 0.8)) { this.h = D0.h; this.p = D0.p; return; }      // (he keeps to the side he has chosen)
    const h0 = now ? this.h : a.h, p0 = now ? this.p : a.p; let best = null, cost = 1e9;
    for (const r of [0.12, 0.22, 0.36, 0.55, 0.8, 1.2]) { for (let k = 0; k < 8; k++) { const h = h0 + Math.cos(k * TAU / 8) * r / Math.max(0.4, Math.cos(p0)), p = clamp(p0 + Math.sin(k * TAU / 8) * r, -1.2, 1.2); if (!free(h, p, far * 0.8)) continue; const c = r + 0.3 * Math.abs(wrapPi(h - this.h)) + 0.3 * Math.abs(p - this.p); if (c < cost) { cost = c; best = { h: wrapPi(h), p, t: F.t }; } } if (best) break; }
    if (best) { this.dodge = best; this.h = best.h; this.p = best.p; if (!now) this.stop = this.o.skill > 0 && this.gas < 1; } else this.stop = true;
  }
  // the big ships and satellites near him (not the one he docks with), as drums a little bigger than they are. Of the others he keeps clear early, at an enemy he flies until
  // half a second before the crash. deep(x, y, z): how deep inside one a place is, seen from him (cells; below 0: outside)
  hulls() {
    const F = this.F, sh = F.sh, out = [], docks = F.M.objective().waitingToDock;
    for (const e of F.M.entries) {
      const foe = !!e && e.sdb.side !== 1; if (!e || !e.alive || (e.kind !== 'big' && !(foe && e.kind === 'sat')) || (docks && !foe && e.type === 33)) continue; const B = e.rec && e.rec.boxes; if (!B || !B.length) continue; const x = wrap(e.x / P24 - sh.x), y = wrap(e.y / P24 - sh.y), z = e.z / P24 - sh.z, d = Math.hypot(x, y, z); if (d > (foe ? 24 : 45)) continue;
      const q = e._drum || (e._drum = { r: Math.max(...B.map((b) => Math.hypot(Math.max(Math.abs(b[4]), Math.abs(b[7])), Math.max(Math.abs(b[5]), Math.abs(b[8]))))) / P24 + 0.9, lo: Math.min(...B.map((b) => b[6])) / P24 - 0.9, hi: Math.max(...B.map((b) => b[9])) / P24 + 0.9 });
      const deep = (X, Y, Z) => Math.min(q.r - Math.hypot(X - x, Y - y), Z - z - q.lo, q.hi - (Z - z)); out.push({ e, foe, small: false, d: d + q.r, r: q.r, x, y, z, vx: (e.xv || 0) / P24, vy: (e.yv || 0) / P24, vz: (e.zv || 0) / P24, deep, in: deep(0, 0, 0) });
    }
    // (and whoever comes at him: nobody flies into a fighter with open eyes)
    if (this.o.skill > 0) for (const e of F.g.ships.items) if (e.alive && e.kind === 'fighter' && e !== F.P) { const x = wrap(e.x / P24 - sh.x), y = wrap(e.y / P24 - sh.y), z = e.z / P24 - sh.z, d = Math.hypot(x, y, z); if (d < 12) { const deep = (X, Y, Z) => 1 - Math.hypot(X - x, Y - y, Z - z); out.push({ e, foe: true, small: true, d: d + 1, r: 1, x, y, z, vx: (e.xv || 0) / P24, vy: (e.yv || 0) / P24, vz: (e.zv || 0) / P24, deep, in: deep(0, 0, 0) }); } }
    return out;
  }
  // the ground comes up: whatever he was at, up with the nose (how early he sees it is his skill; MODERN's PULL UP says the same)
  pullUp() {
    const s = this.F.sh, a = this.at, v = Math.max(3, s.speed / 4096 * 25), up = Math.sin(a.p) * v, K = this.k.pull; if (this.F.M.dock.status !== 0 || this.F.M.objective().waitingToDock) return;
    for (const t of [0, 0.4, 0.8, 1.2]) if (s.z + up * t * K < this.top(s.x - Math.sin(a.h) * v * t * K, s.y - Math.cos(a.h) * v * t * K) + 0.35) { this.p = Math.max(this.p, 0.6); this.stop = false; this.trigger = null; return; }
  }
  // what he does next: launch; fall back when he is hurt; a crystal on the way; who hunts the ship that must live; who hunts him; the
  // mission's targets, the nearest first; home
  brain() {
    const F = this.F, { M, g, sh, SF } = F, o = M.objective(), a = this.at; this.stop = false; this.gas = 1; this.trigger = null;
    if (M.dock.status !== 0 && !o.waitingToDock) { this.trigger = 0; this.h = a.h; this.p = 0; this.free = F.t + 62; this.away = a.h + 0.5; this.note = 'launch'; return; }
    // thrown out behind her with the nose at her: full thrust straight on ends in the bay again. Up and over her, or one flies nowhere
    if (F.t < this.free) { this.note = 'out'; this.h = this.away; this.p = 0.65; return; }
    const foes = this.foes(), hurt = sh.shields / sh.maxShields; this.bigs = foes.filter((e) => e.s.kind === 'big' && e.d < 50 && e.s.perf.laserRate > 0).length; const hot = foes.some((e) => e.danger), home = o.waitingToDock, ward = home ? null : this.hunter(foes);
    if (this.rest ? hurt < 0.92 && F.t < this.rest + 1500 : hurt < this.k.rest && hot) { if (!this.rest) this.rest = F.t; this.fall(foes); return; } this.rest = 0;
    const c = this.crystal(ward || home ? 7 : 24); if (c) { this.note = 'crystal'; this.aim(c.x / P24 + (c.xv || 0) / P24 * 8, c.y / P24 + (c.yv || 0) / P24 * 8, c.z / P24); this.p = this.clear(this.p, this.h, 0.5); return; }
    // who hunts him: he turns on those who are close or in front of him, twelve seconds at the most, then the mission goes on for a while
    if (F.t > (this.fightEnd || 0) + 300) this.fight = 0; const may = (this.fight || 0) < 300;
    const near = may && !home ? foes.filter((e) => e.s.kind === 'fighter' && (e.onMe || e.must) && (e.d < 12 || (e.d < 28 && this.off(this.to(e.x, e.y, e.z)) < 50))).sort((x, y) => x.d - y.d)[0] : null;
    if (ward) { this.note = 'guard'; this.shoot(ward); return; }
    if (near) { this.note = 'fighter'; this.fight = (this.fight || 0) + 1; this.fightEnd = F.t; this.shoot(near); return; }
    // what comes first: the ships that must not land or that hunt somebody; else the targets on the ground, then the ships
    const first = F.data.missionTimer > 0 || foes.some((e) => e.must && e.s.sdb.kill === 4) || F.data.ships.some((q) => q.kill > 1 && q.type !== 33), must = foes.filter((e) => e.must), rank = (e) => e.d + (e.s.kind === 'big' ? 60 : e.s.kind === 'car' ? 20 : 0), ship = must.sort((x, y) => rank(x) - rank(y))[0];
    if (ship && (first || o.targets + o.hidden === 0)) { this.note = 'ship'; this.shoot(ship); return; }
    if (o.targets > 0 || o.hidden > 0) { this.note = 'target'; if (this.ground()) return; } if (ship) { this.note = 'ship'; this.shoot(ship); return; }
    if (home) { this.dock(); return; } const any = foes.sort((x, y) => x.d - y.d)[0]; if (any) { this.note = 'hunt'; this.shoot(any); return; } this.p = this.clear(0.05, this.h); this.note = 'nothing to do';
  }
  // everybody on the other side, how far, and whether he can hurt him from there
  foes() {
    const F = this.F, sh = F.sh, out = []; for (const s of F.g.ships.items) {
      if (!s.alive || !s.sdb || s.sdb.side !== 0 || s === F.P) continue; const x = s.x / P24, y = s.y / P24, z = s.z / P24, d = Math.hypot(wrap(x - sh.x), wrap(y - sh.y), z - sh.z), onMe = s.sdb.command === F.P && s.sdb.mode === 0;
      out.push({ s, x, y, z, d, onMe, must: s.sdb.kill === 1 || s.sdb.kill === 4, danger: s.kind === 'big' ? d < 44 && s.perf.laserRate > 0 : s.kind === 'sat' ? d < 34 : s.kind === 'fighter' ? onMe && d < 34 : d < 34 });
    } return out;
  }
  // who hurts the ships that must live: the cruisers beside them first, then the fighters that hunt them
  hunter(foes) {
    const F = this.F, W = F.M.entries.filter((s) => s && s.alive && (s.sdb.kill === 2 || s.sdb.kill === 3)); if (!W.length) return null;
    const by = foes.filter((e) => e.s.kind === 'big' && e.s.perf.laserRate > 0 && W.some((w) => Math.hypot(wrap(e.x - w.x / P24), wrap(e.y - w.y / P24), e.z - w.z / P24) < 40)).sort((a, b) => a.s.shields + a.d * 20 - b.s.shields - b.d * 20)[0]; if (by) return by;
    // (one after the other: he stays with the one he has begun with for four seconds, and begins with who is in front of him rather than behind)
    const all = foes.filter((e) => e.s.kind === 'fighter' && e.s.sdb.mode === 0 && (W.includes(e.s.sdb.command) || e.s === this.prey)), was = F.t < (this.preyT || 0) && all.find((e) => e.s === this.prey && e.d < 34); if (was) return was;
    const cost = (e) => e.d + this.off(this.to(e.x, e.y, e.z)) / 6, next = all.filter((e) => W.includes(e.s.sdb.command)).sort((a, b) => cost(a) - cost(b))[0] || null; if (next) { this.prey = next.s; this.preyT = F.t + 100; } return next;
  }
  crystal(far) {
    const F = this.F, sh = F.sh; if (sh.shields < sh.maxShields * 0.5) return null; if (this.gem && this.gem.alive && F.t < this.gemT && far > 10) return this.gem; let b = null, bd = far;
    for (const s of F.g.ships.items) if (s.kind === 'bonus' && s.alive && s !== this.gem) { const q = this.to(s.x / P24, s.y / P24, s.z / P24); if (q.d < bd && this.off(q) < 70) { bd = q.d; b = s; } }
    this.gem = b; this.gemT = F.t + 90; return b;
  }
  // away from everybody who can reach him, high or low as it comes, until the shields are back
  fall(foes) {
    const F = this.F; let x = 0, y = 0, near = null; this.note = 'fall back';
    for (const e of foes) if (e.d < 60) { const w = (e.s.kind === 'big' ? 4 : e.s.kind === 'sat' ? 2 : 1) / Math.max(4, e.d), dx = wrap(e.x - F.sh.x), dy = wrap(e.y - F.sh.y), l = Math.hypot(dx, dy) || 1; x -= dx / l * w; y -= dy / l * w; if (e.s.kind === 'fighter' && e.onMe && e.d < 22 && (!near || e.d < near.d)) near = e; }
    const big = foes.some((e) => e.danger && e.s.kind !== 'fighter'); if (!big && near) { this.shoot(near); this.note = 'fall back, fighting'; return; }
    if (x || y) this.h = Math.atan2(-x, -y) + Math.sin(F.t / 9) * 0.35; this.p = this.clear(Math.sin(F.t / 13) * 0.2, this.h);
  }
  // a craft: point at where it will be, fire when the nose is on it; past the big ones and round again
  shoot(e) {
    const F = this.F, sh = F.sh, s = e.s, big = s.kind === 'big', a = this.at, T = e.d, lead = Math.min(T, 40), near = big ? 11 : s.kind === 'sat' ? 5 : 2.5, far = big ? 34 : s.kind === 'fighter' ? 0 : 18;
    const vx = (s.xv || 0) / P24 - sh.x_vel / P24, vy = (s.yv || 0) / P24 - sh.y_vel / P24, vz = (s.zv || 0) / P24 - sh.z_vel / P24, q = this.to(e.x + vx * lead, e.y + vy * lead, e.z + vz * lead), off = this.off(q);
    if (s.kind === 'car') { if (this.run !== s) { this.run = s; this.out = 0; } this.strike(e.x + (s.xv || 0) / P24 * lead, e.y + (s.yv || 0) / P24 * lead, e.z + 0.1, ((e.y | 0) >> 1) * 128 + ((e.x | 0) >> 1)); return; }
    // a cruiser: a strong ship slows down and stays on it until it is hurt, if there are not more than two about; a weak one goes past and comes back. A cruiser picks its targets within
    // 40 cells, a laser flies further: who knows that (o.wise) shoots from out there
    if (big && this.o.skill > 0) {
      const strong = sh.maxShields >= 96 && sh.shields > sh.maxShields * 0.45 && this.bigs < 3, wise = !strong && this.o.wise, lo = strong ? 7 : 43, hi = strong ? 26 : 62; if (this.run !== s) { this.run = s; this.out = 0; }
      if (strong || wise) {
        if (!this.out && T < lo) this.out = F.t; if (this.out && (T > hi || F.t > this.out + 200)) this.out = 0;
        if (this.out) { const w = this.to(e.x, e.y, e.z); this.h = wrapPi(w.h + Math.PI + Math.sin(F.t / 8) * 0.3); this.p = this.clear(0.1, this.h); return; }
        this.h = q.h; this.p = this.clear(q.p, q.h); const v = sh.speed / 4096 * 25, want = strong ? (T > 30 ? 16 : T > 14 ? 9 : 5) : T > 66 ? 16 : 6; this.gas = v < want ? 1 : 0; this.stop = v > want + 2;
        if (T < 60 && off < Math.atan(1.5 / Math.max(1, T)) / D + 1.5) this.trigger = 0; if (F.P.target === s && sh.perf.weapons[2] > 0 && T < 40 && F.t > (this.shot || 0) + 12) { this.trigger = 2; this.shot = F.t; } return;
      }
    }
    if (this.run !== s) { this.run = s; this.out = 0; } if (!this.out && (T < near || (T < near * 2 && off > 100 && !big))) this.out = F.t; if (this.out && (T > far || F.t > this.out + 140)) this.out = 0;
    if (this.out && s.kind !== 'fighter') {               // past it: over it and away, weaving
      const w = this.to(e.x, e.y, e.z); this.h = T < near + 3 ? a.h + 0.7 : wrapPi(w.h + Math.PI + Math.sin(F.t / 8) * 0.4); this.p = this.clear(T < near + 3 ? Math.max(0.25, a.p) : 0.12, this.h); return;
    }
    const weave = big && T > 14 && this.o.skill > 0 ? Math.sin(F.t / 6) * 0.05 : 0; this.h = q.h + weave; this.p = this.clear(q.p, q.h);
    const size = Math.atan((big ? 1.6 : 0.5) / Math.max(1, T)) / D + 1.2; if (T < (big ? 52 : 30) && off < size + 1.5) this.trigger = 0; this.gas = s.kind === 'fighter' && T < 8 ? 0.6 : 1;
    // a ship lent to him that is three times as fast as his own (M/2): he lets go before he is there, or he is past everything and round the world
    const v = sh.speed / 4096 * 25, own = Math.hypot(s.xv || 0, s.yv || 0, s.zv || 0) / P24 * 25, want = Math.max(11, own + (T - 6) * (off > 40 ? 0.35 : 0.9)); if (sh.perf.engine > 8 && v > 14) { if (v > want) this.gas = 0; this.stop = v > want * 1.35; }
    if (F.P.target === s && sh.perf.weapons[2] > 0 && T < 34 && F.t > (this.shot || 0) + (big ? 12 : 45)) { this.trigger = 2; this.shot = F.t; }
  }
  // down on something that stands or drives on the ground: slowly, firing from far off, up again before the ground comes
  strike(x, y, z, gr) {
    const F = this.F, sh = F.sh, t = this.to(x, y, z), a = this.at; if (!this.out && t.d < 4 + sh.speed / 4096 * 25 * 0.42) this.out = F.t; if (this.out && (t.f > 27 || F.t > this.out + 130)) this.out = 0;
    if (this.out) { this.h = t.d < 7 ? a.h : wrapPi(t.h + Math.PI + Math.sin(F.t / 9) * 0.3); this.p = this.clear(0.35, this.h); this.gas = 1; return; }
    if (t.f > 34) { this.h = t.h; this.p = this.clear(Math.atan2(z + 8 - sh.z, t.f), t.h); return; }
    this.h = t.h; this.p = t.f > 7 ? this.clear(t.p, t.h, 0.3, gr) : t.p; const off = this.off(t); if (off < Math.max(1.6, Math.atan(1.1 / t.d) / D) && t.d < 36) this.trigger = 0; this.gas = sh.speed > 1500 ? 0 : 0.7; this.stop = sh.speed > 2300;
  }
  // a thing on the ground: over to it, down on it, up again before the ground comes
  ground() {
    const F = this.F, { g, w, sh, SF } = F; let q = this.tgt; if (!q || q[2] !== 0 && q[2] !== 3) { q = null; let bd = 1e9; for (const o of g.groundList) if (o[2] === 0) { const d = Math.hypot(wrap(o[0] - sh.x), wrap(o[1] - sh.y)); if (d < bd) { bd = d; q = o; } } this.tgt = q; this.out = 0; } if (!q) return false;
    const gr = (q[1] >> 1) * 128 + (q[0] >> 1), rec = g.destr.rec(w.poly[gr]), b = rec && rec.boxes && rec.boxes[0], hz = Math.max(0, w.height[((q[1] & 254) << 8) | (q[0] & 254)] - 17) / 8;
    this.strike(q[0] + (b ? (b[4] + b[7]) / 2 / P24 : 0), q[1] + (b ? (b[5] + b[8]) / 2 / P24 : 0), hz + (b ? (b[6] + b[9]) / 2 / P24 : 0.2), gr);
    if (F.P.target === gr && sh.perf.weapons[1] > 0 && F.t > (this.shot || 0) + 40) { this.trigger = 1; this.shot = F.t; } return true;
  }

  // ---- docking, as somebody does it who reads the words on the screen and looks at the ship: round behind her, onto her line, in; too
  // close and not lined up: he lets her go ahead first. o.known: he knows that one has to be slow (nobody reads the help before the first flight)
  dock() {
    const F = this.F, SF = F.SF, ms = F.M.mother(), K = this.k; if (!ms) return false; this.trigger = null;
    if (F.M.dock.status !== 0) { this.gas = 0; this.stop = false; this.note = 'in the bay'; return true; }
    const T = this.tries || (this.tries = { n: 1, in: false }), A = bay(SF, ms, F.sh), sp = F.sh.speed / 4096 * 25, side = Math.hypot(A.side, A.up), V = [ms.xv / P24 * 25, ms.yv / P24 * 25, ms.zv / P24 * 25];
    // a try: he was behind her and close, and then he is past the door or has hit her
    if (A.along > 0.3 && A.along < 8 && side < 3) T.in = true; if (T.in && (A.along < -0.6 || F.bumped)) { T.in = false; T.n++; }
    // with the help: he sees frames of light and flies from one to the next, his eyes half on the one after it; the engine he leaves on
    const H = F.dockHelp; if (H && H.state && H.state !== 'far') {
      if (F.t >= this.next || !this.goal || this.goal.back != null) {
        this.next = F.t + K.late; this.note = H.state; const q = H.ahead(this.Q || (this.Q = {})); this.goal = q ? { X: q.x + V[0] * K.late / 50, Y: q.y + V[1] * K.late / 50, Z: q.z } : { X: ms.x / P24, Y: ms.y / P24, Z: A.z };
      }
      this.aim(this.goal.X, this.goal.Y, this.goal.Z); this.gas = this.o.skill === 0 && H.state !== 'wait' ? 1 : H.state === 'way' && H.left > 24 ? 1 : 0; this.stop = false; return true;
    }
    if (H && this.o.known === false) { this.goal = null; this.note = 'to her'; this.aim(ms.x / P24, ms.y / P24, ms.z / P24 + 1); this.p = this.clear(this.p, this.h); this.gas = 1; this.stop = false; return true; }      // (a stranger flies straight at her)
    if (F.t >= this.next || !this.goal || this.goal.back === undefined) {      // (the frames just went out: their goal has no place behind her, and he flew round the world for ever)
      this.next = F.t + K.late; const was = this.note;
      if (was === 'in' ? A.along > -0.4 && side < Math.max(0.9, A.along * 0.75) : A.along > 3.5 && side < A.along * 0.55) this.note = 'in';
      else if (A.along > -2.5 && A.along < 6 && Math.abs(A.side) < 4) this.note = 'fall back';
      else this.note = 'round';
      const s = A.side < 0 ? -1 : 1, lead = K.late / 25 * 0.5;
      this.goal = this.note === 'in' ? { back: Math.max(-0.9, A.along * 0.5 - 1.3), side: 0, up: 0, lead } : this.note === 'fall back' ? { back: A.along - 6, side: A.side * 0.5, up: 0.4, lead }
        : { back: A.along < 3 ? 9 : 13, side: A.along < 3 ? s * 6 : 0, up: A.along < 3 ? 1.5 : 0, lead: 0.6 };
    }
    const G = this.goal, x = A.x + A.bx * G.back - A.by * G.side * -1 + V[0] * G.lead, y = A.y + A.by * G.back - A.bx * G.side + V[1] * G.lead, z = A.z + G.up + V[2] * G.lead;
    this.aim(x, y, z); this.p = this.clear(this.p, this.h);
    // the throttle: full until she is near; he slows down when he is close, the better the pilot the sooner
    const slow = this.o.known === false ? 3 : this.o.skill === 0 ? 5 : 9, want = this.note === 'fall back' ? 0 : this.note === 'round' ? (Math.hypot(A.along, A.side) < 8 ? 9 : 16) : A.along > slow ? 15 : 7.2; this.gas = sp < want - 0.6 ? 1 : sp < want ? 0.4 : 0; this.stop = sp > want + 2.5 && this.o.skill > 0;
    return true;
  }
}

// the door of the bay and how the ship stands to it, in cells: along > 0 is behind her (the maths of sf_main.js approach)
function bay(SF, e, sh) {
  const b = e.rec.boxes.find((q) => q[0] === 1), a = SF.rotToRad(e.xr), bx = Math.sin(a), by = Math.cos(a), out = Math.min(Math.max(b[5], b[8]), Math.max(...e.rec.boxes.map((q) => (q[0] ? 0 : Math.max(q[5], q[8]))))) / P24, up = (b[6] + b[9]) / 2 / P24, z = SF.rotToRad(e.zr);
  const A = { bx, by, x: e.x / P24 + bx * out + by * up * Math.sin(z), y: e.y / P24 + by * out - bx * up * Math.sin(z), z: e.z / P24 + up * Math.cos(z) }, dx = wrap(sh.x - A.x), dy = wrap(sh.y - A.y);
  A.along = dx * bx + dy * by; A.side = dx * by - dy * bx; A.up = sh.z - A.z; return A;
}

module.exports = { boot, Flight, Pilot, bay, wrap, wrapPi, clamp, P24, ROOT, SKILL };
