// sf_aim.js — the page's side of what the pilot means (SF.Aim, sf_lockon.js) and of what the game answers to him (invented; block A).
//   SF.Answers   (no DOM) one list a tick of what happened to him: hit, kill, hurt, near, pickup, level, award, missile, lost. The HUD
//                (d.events), the sound (sf_audio_director.js), the vibration (sf_rumble.js) and the shake all read this one list, so they agree
//   the part     app.mark and d.mark, app.events and d.events, the keys cycleTarget (U) and prevTarget. A part of the page: SF.addPart, sf_core.js
// SF.aimOptions.leadMark, softAim, SF.lockOptions.stickyLock: with all three off the HUD gets no mark, as in the original.
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, DEG = 180 / Math.PI;

  // ---- plain words for what stands on the ground (the original's names are the file names of its models)
  const WORDS = [[/SUB$/, 'SUBMARINE'], [/BOAT/, 'MISSILE BOAT'], [/CARRIER/, 'CARRIER'], [/GUN/, 'GUN'], [/SAM/, 'MISSILE SITE'], [/HANG/, 'HANGAR'], [/RADAR/, 'RADAR'], [/FUEL/, 'FUEL TANK'], [/CHEM/, 'CHEMICAL PLANT'], [/ROCKIT/, 'ROCKET'],
    [/OIL/, 'OIL RIG'], [/LIGHTHOUSE/, 'LIGHTHOUSE'], [/COOL/, 'COOLING TOWER'], [/TOWER|NEEDLE/, 'TOWER'], [/OFF/, 'OFFICE BLOCK'], [/FACTORY/, 'FACTORY'], [/PIPE/, 'PIPELINE'], [/DOM/, 'DOME'], [/PYR/, 'PYRAMID'], [/PALACE/, 'PALACE'],
    [/CHURCH/, 'CHURCH'], [/HOUSE/, 'HOUSE'], [/PIER/, 'PIER'], [/WALL/, 'WALL'], [/ARCH/, 'ARCH'], [/TREE/, 'TREE'], [/AST/, 'ROCK'], [/HEAD/, 'STATUE'], [/CROSS|GRAVE/, 'GRAVE'], [/LINK/, 'BRIDGE']];
  SF.thingName = function (graphics, type) {
    const raw = ((SF.SET_NAMES && SF.SET_NAMES[graphics]) || SF.EL_NAMES || [])[type] || '';
    for (const w of WORDS) if (w[0].test(raw)) return w[1]; return type >= 1 && type <= 3 ? 'GUN' : type <= 6 ? 'MISSILE SITE' : type <= 8 ? 'HANGAR' : 'BUILDING';
  };
  const CRAFT = { sat: 'SATELLITE', weapon: 'MISSILE', pod: 'WING POD', parachute: 'PARACHUTE' };
  SF.shipName = function (e) { return e.type === 33 ? 'MOTHERSHIP' : e.kind === 'big' ? (SF.bigName ? SF.bigName(e) : 'CRUISER') : e.kind === 'fighter' ? 'FIGHTER' + (SF.fighterDesign && e.rec ? ' ' + SF.fighterDesign(e.rec, e.sdb && e.sdb.side !== undefined ? e.sdb.side : e.side) : '') : e.kind === 'car' ? (e.type === 112 ? 'CARRIER' : 'TANK') : CRAFT[e.kind] || 'SHIP'; };

  // =============================================================================================================
  // ---- what happened to him this tick. Reads the game's event lists before the page empties them, and looks at the shots and missiles in the
  // air itself: an enemy's shot that passes close, a missile on its way, one that lost him. Reads only; no SF.rng
  // an answer: { t, dir (degrees, 0 ahead, clockwise, as he sees it), up (degrees over his wings), power 0..1, name, big, x, y, z (cells), dist }, and
  // hit, kill: friend, must, left (0..1 of its strength); hurt: by (laser, missile, ram, ground, house), lost (shields); near: missile; missile, lost: left (how many still come)
  const NEAR = 1.1, RUSH = 2.6;                                     // cells: how close a shot, a missile must pass to be felt
  class Answers {
    constructor(game) { this.g = game; this.list = []; this.at = -1; this.said = new WeakSet(); this.after = new Map(); this.was = null; this.shields = game.ship ? game.ship.shields : 0; this._o = [0, 0, 0]; }
    // seen from the ship: a place in cells -> dir, up, dist
    from(x, y, z, a) {
      const s = this.g.ship, K = Math.PI * 2 / SF.ROT, h = s.x_rot * K, p = s.y_rot * K, r = s.z_rot * K, dx = SF.wrapDelta(x - s.x), dy = SF.wrapDelta(y - s.y), dz = z - s.z, sh = Math.sin(h), ch = Math.cos(h), sp = Math.sin(p), cp = Math.cos(p);
      const f = -dx * sh * cp - dy * ch * cp + dz * sp, q = -dx * ch + dy * sh, u = dx * sh * sp + dy * ch * sp + dz * cp, R = q * Math.cos(r) + u * Math.sin(r), U = -q * Math.sin(r) + u * Math.cos(r);
      a.x = x; a.y = y; a.z = z; a.dir = Math.round(((Math.atan2(R, f) * DEG) % 360 + 360) % 360); a.up = Math.round(Math.atan2(U, Math.hypot(R, f)) * DEG); a.dist = Math.hypot(dx, dy, dz); return a;
    }
    put(t, x, y, z, power, more) { const a = { t, dir: 0, up: 0, power: SF.clamp(power, 0, 1), name: '', big: false }; if (x != null) this.from(x, y, z, a); if (more) Object.assign(a, more); this.list.push(a); return a; }
    ent(t, e, power, more) { return this.put(t, (e.x >>> 0) / P24, (e.y >>> 0) / P24, e.z / P24, power, more); }
    cell(t, g, power, more) { const w = this.g.world, x = (g & 127) * 2, y = (g >> 7) * 2; return this.put(t, x, y, Math.max(0, w.height[(y << 8) | x] - 17) / 8 + 0.4, power, more); }
    foe(o) { return typeof o === 'number' ? o > 0 && o <= 16384 : !!o && o !== this.g.proxy && !(o.sdb && o.sdb.side === 1); }

    // once a tick. hits: SF.playerHits of this tick
    read(hits) {
      const g = this.g, P = g.proxy, sh = g.ship, C = g.combat.events, L = this.list = []; this.at = g.ticks; const dead = P.suspended || sh.shields <= 0, now = { x: sh.x, y: sh.y, z: sh.z }, was = this.was, jump = !was || Math.abs(SF.wrapDelta(now.x - was.x)) + Math.abs(SF.wrapDelta(now.y - was.y)) > 4; this.was = now;
      this.mine(hits, C); if (!(g.battle && !g.battle.joined)) { this.hurt(C, sh, P); if (!dead) this.passing(P, sh, was, jump); this.missiles(P, dead); } this.gifts(); this.shields = sh.shields; return L;
    }
    // what his own shots did: one answer for each thing, and no hit beside a kill
    mine(hits, C) {
      const g = this.g, D = g.destr, k = SF.destructionOptions.damageScale || 1, ships = new Map(), cells = new Map(), fell = (hits && hits.fell) || [];
      for (const e of C) { const s = e.type === 'laserHit' ? (!e.player && e.owner === SF.PLAYER_REF ? e.ship : null) : e.type === 'missileHit' && e.m.owner === g.proxy && e.o !== g.proxy ? e.o : null; if (s && (s.type >> 4) !== 6) ships.set(s, (ships.get(s) || 0) + (e.type === 'laserHit' ? 1 + 2 * e.power : 50)); }
      for (const e of g.lasers.events) if (e.type === 'object' && e.owner === SF.PLAYER_REF) cells.set(e.obj, (cells.get(e.obj) || 0) + e.power * k); for (const e of g.arsenal.events) if (e.type === 'impact' && e.obj > 0 && e.e.owner === g.proxy) cells.set(e.obj, (cells.get(e.obj) || 0) + 64 * k);
      for (const [s, n] of ships) this.ent(s.shields <= 0 ? 'kill' : 'hit', s, s.shields <= 0 ? 1 : n / 40, { name: SF.shipName(s), big: s.kind === 'big' || s.kind === 'sat', e: s, left: Math.max(0, Math.min(1, s.shields / Math.max(1, s.perf ? s.perf.shields << 5 : 100))), must: !!(g.mm && s.sdb && (s.sdb.kill === 1 || s.sdb.kill === 4)), friend: !!(s.sdb && s.sdb.side === 1) });
      for (const e of C) { const s = SF.rammed(e, g.proxy); if (s && !ships.has(s)) this.ent('kill', s, 1, { name: SF.shipName(s), e: s, left: 0, by: 'ram' }); }
      for (const f of fell) { cells.delete(f.grid); const r = D.rec(f.id), z = r ? r.size : [0, 0, 0]; this.cell('kill', f.grid, 1, { name: SF.thingName(g.world.graphics, f.id), big: f.id === 7 || f.id === 8 || z[0] * z[1] / P24 / P24 > 2.5 || z[2] > 4.5 * P24, cell: f.grid, must: !!f.must }); this.told = g.ticks; }
      this.chain(hits);
      for (const [c, n] of cells) { const id = g.world.poly[c]; const r = D.rec(id); if (id && id < 64) this.cell('hit', c, n / 60, { name: SF.thingName(g.world.graphics, id), cell: c, left: Math.min(1, D.collision[c] / Math.max(1, r ? r.hits & 255 : 50)) }); }
    }
    // what fell because the house beside it fell: one answer for several of them, a third of a second apart, and its number climbs. The last one is always told
    chain(H) {
      const n = this.g.ticks, C = H && H.chain; if (C && C.length) this.more = { n: H.run, c: C[C.length - 1] }; const m = this.more; if (!m || n - (this.told == null ? -99 : this.told) < 8) return; this.more = null; this.told = n;
      this.cell('kill', m.c.grid, 0.5, { name: m.n > 1 ? m.n + ' BUILDINGS' : SF.thingName(this.g.world.graphics, m.c.id), chain: m.n, cell: m.c.grid });
    }
    // what hurt him: from where, and by what. One answer for each attacker; the strength is what it took of the shields he can have
    hurt(C, sh, P) {
      const by = new Map(), add = (k, x, y, z, n, more) => { const o = by.get(k); if (o) { o.n += n; return; } by.set(k, { x, y, z, n, more }); }, at = { x: 0, y: 0 }, lost = Math.max(0, this.shields - sh.shields);
      for (const e of C) {
        if (e.type === 'laserHit' && e.player) { const a = SF.attackerAt(e.owner, at); add(e.owner, a ? a.x : e.x / P24, a ? a.y : e.y / P24, this.heightOf(e.owner, e.z / P24), 1 + 2 * e.power, { by: 'laser', name: this.nameOf(e.owner) }); }
        else if (e.type === 'missileHit' && e.o === P) { const m = e.m; add(m, (m.px >>> 0) / P24, (m.py >>> 0) / P24, m.pz / P24, 30, { by: 'missile', name: this.nameOf(m.owner) }); }
        else if (e.type === 'thud' && (e.ship === P || e.o === P)) { const o = e.ship === P ? e.o : e.ship; add(o, (o.x >>> 0) / P24, (o.y >>> 0) / P24, o.z / P24, 12, { by: 'ram', name: SF.shipName(o) }); }
      }
      const K = Math.PI * 2 / SF.ROT, f = (d) => [sh.x - Math.sin(sh.x_dir * K) * d, sh.y - Math.cos(sh.x_dir * K) * d];
      for (const e of sh.events) {
        if (e.type === 'dent' && e.impact > 0) { const q = f(0.5); add('ground', q[0], q[1], sh.z - 0.6, Math.max(e.damage, e.impact * 0.5), { by: 'ground', name: 'GROUND' }); }
        else if (e.type === 'ram' && e.impact > 0) { const q = f(1); add('house', q[0], q[1], sh.z, Math.max(e.damage, e.impact * 0.5), { by: 'house', name: 'BUILDING' }); }
      }
      if (!by.size) return; let sum = 0; for (const o of by.values()) sum += o.n; const most = Math.max(28, sh.maxShields * 0.45);
      for (const o of by.values()) this.put('hurt', o.x, o.y, o.z, 0.16 + 0.84 * Math.min(1, (lost > 0 ? lost * o.n / sum : o.n * 0.5) / most), Object.assign({ lost: Math.round(lost * o.n / sum) }, o.more));
    }
    heightOf(o, z) { if (typeof o !== 'number') return o && typeof o.z === 'number' ? o.z / P24 : z; const x = (o & 127) * 2, y = (o >> 7) * 2; return o <= 16384 ? Math.max(0, this.g.world.height[(y << 8) | x] - 17) / 8 + 0.4 : z; }
    nameOf(o) { return typeof o === 'number' ? (o > 0 && o <= 16384 ? SF.thingName(this.g.world.graphics, this.g.world.poly[o]) : '') : o && o.kind ? SF.shipName(o) : ''; }
    // the enemy's shots that passed him this tick without a hit: the nearest place of the way of the bolt's middle, seen from the moving ship
    passing(P, sh, was, jump) {
      if (jump) return; const V = [SF.wrapDelta(sh.x - was.x), SF.wrapDelta(sh.y - was.y), sh.z - was.z]; let best = null, bd = 0;
      const pass = (e, x0, y0, z0, x1, y1, z1, reach) => {
        const ax = SF.wrapDelta(x0 - was.x), ay = SF.wrapDelta(y0 - was.y), az = z0 - was.z, dx = SF.wrapDelta(x1 - x0) - V[0], dy = SF.wrapDelta(y1 - y0) - V[1], dz = z1 - z0 - V[2], l = dx * dx + dy * dy + dz * dz; if (l < 1e-6) return null;
        const t = -(ax * dx + ay * dy + az * dz) / l; if (t <= 0 || t > 1) return null; const px = ax + dx * t, py = ay + dy * t, pz = az + dz * t, d = Math.hypot(px, py, pz); return d <= reach ? { x: sh.x + px, y: sh.y + py, z: sh.z + pz, d } : null;
      };
      for (const L of this.g.lasers.items) {
        if (L.born || L.beam || L.counter <= 0 || !this.foe(L.owner) || this.said.has(L)) continue; if (Math.abs((L.z | 0) / P24 - sh.z) > 4) continue;
        const hx = ((L.x2 - L.x) | 0) / P24 / 2, hy = ((L.y2 - L.y) | 0) / P24 / 2, hz = ((L.z2 - L.z) | 0) / P24 / 2, q = pass(L, (L.px >>> 0) / P24 + hx, (L.py >>> 0) / P24 + hy, L.pz / P24 + hz, (L.x >>> 0) / P24 + hx, (L.y >>> 0) / P24 + hy, L.z / P24 + hz, NEAR);
        if (q) { this.said.add(L); if (!best || q.d < bd) { best = q; bd = q.d; best.o = L.owner; } }
      }
      if (best) this.put('near', best.x, best.y, best.z, 1 - (bd - 0.2) / NEAR, { by: 'laser', name: this.nameOf(best.o) });      // (a salvo is one thing: the closest shot speaks)
      for (const e of this.g.ships.items) {
        if (!e.alive || e.kind !== 'weapon' || e.born || !this.foe(e.owner) || this.said.has(e) || e.hitBy) continue; const q = pass(e, (e.px >>> 0) / P24, (e.py >>> 0) / P24, e.pz / P24, (e.x >>> 0) / P24, (e.y >>> 0) / P24, e.z / P24, RUSH);
        if (q) { this.said.add(e); this.put('near', q.x, q.y, q.z, 1 - (q.d - 0.3) / RUSH, { by: 'missile', name: 'MISSILE', missile: true }); }
      }
    }
    // the missiles that come for him: said once, and once more when one has lost him (it flew past, he shot it down, a mine or the ECM took it)
    missiles(P, dead) {
      const M = this.after, g = this.g; if (dead) { M.clear(); return; } let hit = null; for (const e of g.combat.events) if (e.type === 'missileHit' && e.o === P) (hit || (hit = new Set())).add(e.m);
      for (const e of g.ships.items) if (e.alive && e.kind === 'weapon' && e.target === P && e.owner !== P && !M.has(e) && SF.canReach(e, P, g)) { M.set(e, 1); this.ent('missile', e, 0.6, { name: e.type === SF.WEAPON_TYPE.SAM_TO_AIR ? 'GROUND MISSILE' : 'MISSILE', e, left: M.size }); }
      for (const e of M.keys()) { const got = hit && hit.has(e); if (!got && e.alive && e.shields > 0 && e.target === P && e.owner !== P) continue; M.delete(e); if (!got) this.ent('lost', e, 0.5, { name: 'MISSILE', left: M.size }); }
    }
    // what he got: crystals, levels, awards
    gifts() {
      const g = this.g;
      for (const e of g.bonus.events) {
        if (e.type === 'pickup') this.ent('pickup', e.b, 0.4, { name: (SF.CRYSTAL_NAMES && SF.CRYSTAL_NAMES[e.id]) || '', id: e.id });
        else if (e.type === 'levelUp') this.put('level', null, 0, 0, 1, { name: (e.xp && e.xp.name) || '', level: e.xp ? e.xp.level : null });
        else if (e.type === 'rack' && e.award >= 0 && e.given !== false) this.put('award', null, 0, 0, 0.7, { name: String(e.name || '').toUpperCase() });
        else if (e.type === 'parachuteAward') this.put('award', null, 0, 0, 0.7, { name: String(e.name || '').toUpperCase() });
      }
      for (const e of g.combat.events) if (e.type === 'extraLife') this.put('award', null, 0, 0, 1, { name: 'EXTRA LIFE' });
    }
  }
  SF.Answers = Answers;

  // =============================================================================================================
  // ---- the mark: what SF.Aim says, as it is drawn. Filled once a tick, its place moved on with every picture. x, y, z: the middle of the thing;
  // r: how far it reaches (cells). lead: the place to lay the reticle on. It stands as far away as the reticle itself (AHEAD), because the shots leave
  // the ship and not the eye: seen from behind, a mark at the target's own distance would make him shoot too low
  const AHEAD = 40, V3 = () => [0, 0, 0], M = { e: null, cell: null, kind: '', name: '', x: 0, y: 0, z: 0, r: 0.5, dist: 0, enemy: true, must: false, hp: 1, hits: 0, byHand: false, locked: false, hidden: false, lead: null, hull: null, base: 0, off: 0, turn: 0, out: 0 }, LEAD = { x: 0, y: 0, z: 0, off: 0, good: false };
  // a building as it stands there: the box round all of its boxes, x and y from its middle, z from the ground (r is how far its farthest corner is: far too wide for a tower)
  const HULLS = new WeakMap(), hullOf = (s) => { let b = HULLS.get(s); if (!b) { b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const q of s.boxes) for (let i = 0; i < 3; i++) { b[i] = Math.min(b[i], q[i]); b[3 + i] = Math.max(b[3 + i], q[3 + i]); } HULLS.set(s, b); } return b; };
  const T = { t: null, u0: V3(), u1: V3(), h0: V3(), h1: V3(), w: V3(), on: false, laser: 999, dev: 1, devT: 0, most: 1 }; let fresh = [];
  const aimOf = (app) => (app.game && app.game.combat ? app.game.combat.aim : null), wanted = () => !!(SF.aimOptions.leadMark || SF.aimOptions.softAim || (SF.lockOptions && SF.lockOptions.stickyLock));
  // what one full hit of the weapon he has takes: a salvo of the laser counts as one hit, the beam's hits are ticks
  function hitOf(app, land) {
    const W = SF.WEAPON, w = app.ctrl.weapon, k = land ? SF.destructionOptions.damageScale || 1 : 1;
    if (w === W.ATG || w === W.ATA || w === W.MULTI_MISSILE) return land ? 64 * k : 50; if (w === W.MEGA_BOMB || w === W.MINE) return land ? 255 * k : 50; if (w === W.BEAM_LASER) return land ? 7 * k : 15;
    let n = 0; for (const q of SF.LASER_LEVELS[app.ship.perf.weapons[0]] || SF.LASER_LEVELS[0]) n += land ? q[1] * k : 1 + 2 * q[1]; return n;
  }
  function fill(app) {
    const A = aimOf(app), g = app.game, c = A && A.c; for (const e of app.ship.events) if (e.type === 'fire' && e.weapon === 0) T.laser = 0; T.laser++;
    if (!c || A.t == null) { app.mark = null; T.t = T.asideOf = null; return; }
    const t = A.t, land = typeof t === 'number', L = A.lead, id = land ? app.world.poly[t] : 0; M.e = land ? null : t; M.cell = land ? t : null; M.kind = c.kind === 'house' ? 'ground' : c.kind; M.name = land ? SF.thingName(app.world.graphics, id) : SF.shipName(t); M.must = !!c.must; M.enemy = !land || c.kind === 'ground'; M.byHand = A.byHand; M.hidden = c.hid;
    const r = land ? g.destr.rec(id) : null, hp = land ? g.destr.collision[t] : Math.max(0, t.shields); T.most = Math.max(hp, 1, T.t === t ? T.most : land ? (r ? r.hits & 255 : 50) : t.perf ? t.perf.shields << 5 : 100); M.hp = hp / T.most; M.hits = Math.max(1, Math.ceil(hp / hitOf(app, land))); M.locked = !!(g.ataSelected || g.atgSelected) && app.proxy.target === t; M.r = Math.max(0.4, c.shape.r); M.hull = land ? hullOf(c.shape) : null;
    // the lead mark is for the laser: while it is chosen, or was just fired beside another weapon
    T.on = !!(SF.aimOptions.leadMark && L.on && (app.ctrl.weapon === SF.WEAPON.LASER || T.laser < 75)); LEAD.good = L.good; LEAD.off = L.off;
    const same = T.t === t, u = same ? T.u0 : T.u1, h = same ? T.h0 : T.h1; for (let i = 0; i < 3; i++) { u[i] = (i === 0 ? L.x : i === 1 ? L.y : L.z) - c.p[i] / c.d; h[i] = c.p[i] - c.o[i]; }
    if (same) { T.u0 = T.u1; T.u1 = u; T.h0 = T.h1; T.h1 = h; } else for (let i = 0; i < 3; i++) { T.u0[i] = T.w[i] = u[i]; T.h0[i] = h[i]; } T.t = t; app.mark = M; place(app, 0);
  }
  // where all of it stands in the picture: the craft are drawn between their last two ticks, the ship on its own curve (app.pose)
  function place(app, dt) {
    const m = app.mark; if (!m || T.t == null) return; const a = app.loop && app.loop.running ? SF.clamp(app.loop.acc / SF.TICK_MS, 0, 1) : 1, e = m.e, S = app.pose && app.pose.n ? app.pose : app.ship, h = [0, 1, 2].map((i) => T.h0[i] + (T.h1[i] - T.h0[i]) * a);
    if (e) { const b = e.born ? 0 : a; m.x = SF.wrap(((e.px + ((e.x - e.px) | 0) * b) >>> 0) / P24); m.y = SF.wrap(((e.py + ((e.y - e.py) | 0) * b) >>> 0) / P24); m.z = (e.pz + (e.z - e.pz) * b) / P24; }
    else { m.x = (m.cell & 127) * 2; m.y = (m.cell >> 7) * 2; m.base = Math.max(0, app.world.height[(m.y << 8) | m.x] - 17) / 8; m.z = m.base + h[2]; h[2] = 0; }
    const v = [SF.wrapDelta(m.x - S.x) + h[0], SF.wrapDelta(m.y - S.y) + h[1], m.z - S.z + h[2]], l = Math.hypot(v[0], v[1], v[2]) || 0.01; m.dist = l; m.lead = null; if (!T.on) return;
    // beside the target it glides (a sixteenth of a second): the way there is the prediction's, and that is only as calm as the fighter
    const k = dt > 0 ? 1 - Math.exp(-dt * 16) : 0; let q = 0; for (let i = 0; i < 3; i++) { T.w[i] += (T.u0[i] + (T.u1[i] - T.u0[i]) * a - T.w[i]) * k; v[i] = v[i] / l + T.w[i]; q += v[i] * v[i]; } q = AHEAD / (Math.sqrt(q) || 1);
    LEAD.x = SF.wrap(S.x + v[0] * q); LEAD.y = SF.wrap(S.y + v[1] * q); LEAD.z = S.z + v[2] * q; m.lead = LEAD;
  }

  // which way to turn, as the picture has it (the camera, not the ship: from behind she leans and the picture does not). off: degrees between the middle of the
  // picture and the target; turn: where it lies round the middle, as on a clock (0 up, 90 right); out: seconds since it left the picture, 0 while it is in it.
  // Behind him a small movement throws it from one side to the other: there it keeps its side, and says left or right rather than up or down
  function aside(m, C, dt) {
    const P = C && C.position, Q = C && C.quaternion; if (!P || !Q) return; const K = SF.CELL, x = -SF.wrapDelta(m.x + P.x / K), z = SF.wrapDelta(m.y - P.z / K), y = m.z - P.y / K, l = Math.hypot(x, y, z) || 0.01;
    const a = -Q.x, b = -Q.y, c = -Q.z, w = Q.w, tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); let X = x + w * tx + b * tz - c * ty, Y = y + w * ty + c * tx - a * tz; const Z = z + w * tz + a * ty - b * tx;
    const h = Math.tan((C.fov || 60) / 2 / DEG), inside = Z < 0 && Math.abs(Y) < -Z * h * 0.96 && Math.abs(X) < -Z * h * (C.aspect || 1.78) * 0.97; m.off = Math.acos(SF.clamp(-Z / l, -1, 1)) * DEG;
    const back = SF.clamp((m.off - 110) / 40, 0, 1), s = X < 0 ? -1 : 1; if (back > 0 && T.side && s !== T.side && Math.abs(X) < l * 0.35 && T.t === T.asideOf) X = Math.abs(X) * T.side; else T.side = s; Y *= 1 - 0.85 * back;
    const want = Math.atan2(X, Y) * DEG, was = m.turn, near = T.asideOf === T.t && m.out > 0 && dt > 0; let d = want - was; d -= 360 * Math.round(d / 360); m.turn = ((near ? was + d * (1 - Math.exp(-dt * 14)) : want) % 360 + 360) % 360; m.out = inside ? 0 : (T.asideOf === T.t ? m.out : 0) + Math.max(dt, 1e-3); T.asideOf = T.t;
  }

  if (SF.addPart) SF.addPart({
    id: 'aim',
    start(app) { app.mark = null; app.events = []; fresh = []; T.t = null; T.laser = 999; T.answers = null; T.idle = 0; T.asideOf = null; T.side = 0; }, stop(app) { app.mark = null; app.events = []; fresh = []; },
    // the pull is a little wider for the hand that has the coarser tool: the stick of a gamepad, a little for the keys
    steer(app) { const A = aimOf(app); if (!A) return; if (app.pad.stick) { T.dev = 1.35; T.devT = 75; } else if (T.devT > 0) T.devT--; else T.dev = app.mouse && app.mouse.on ? 1 : 1.15; A.wide = T.dev; },
    tick(app) {
      const g = app.game; if (!T.answers || T.answers.g !== g) T.answers = new Answers(g); fill(app); const L = app.events = T.answers.read(app.hits); L.at = g.ticks; for (const e of L) fresh.push(e); if (fresh.length > 40) fresh.splice(0, fresh.length - 40);
      spent(app); idle(app); for (const e of L) if (e.t === 'near' && e.missile && app.chase) app.chase.shake(0.16 * e.power + 0.06);       // (hits, bumps and blasts shake where they are drawn, sf_main.js)
    },
    view(app, camera, dt) { place(app, dt); if (app.mark) aside(app.mark, camera, dt); },
    data(app, d) {
      d.mark = wanted() && !d.hidden ? app.mark : null; d.events = fresh; fresh = [];
      if (d.mark && d.mark.locked && d.lock) d.lock.name = d.mark.name;      // (one target, one name)
    },
    keys: {
      // the next target, whatever weapon he has: the one nearest to the nose first; it stays the target until it is gone, far away or he takes another.
      // (Shift would be "the one before", but Shift is the thrust: with it held the key must still go on. So that has a key of its own)
      cycleTarget(app, e) { choose(app, !!(e && e.shiftKey) && !SF.keysOf('thrust').some((k) => /^Shift/.test(k))); }, prevTarget(app) { choose(app, true); },
    },
  });
  // invented: why nothing flies. The original only clicks at an empty weapon and is silent at a missile without a lock. Said when he presses, and again
  // now and then while he holds the button. Not in ORIGINAL
  const NAMES = { 1: 'ATG', 2: 'ATA', 3: 'MEGA BOMB', 4: 'BEAM LASER', 5: 'MULTI MISSILE', 6: 'MINE' };
  // invented (autoLaser): the last one is gone, so the laser is in the hand again, and says so with a lower click
  function spent(app) {
    if (!SF.aimOptions.autoLaser || !app.ctrl.weapon) return; const w = app.ctrl.weapon, P = app.ship.perf; if (P.weapons[w] > 0 || !app.game.combat.events.some((e) => e.type === 'ammo' && e.weapon === w)) return;
    app.ctrl.weapon = SF.WEAPON.LASER; app.api.say((w === SF.WEAPON.BEAM_LASER ? 'BEAM LASER EMPTY' : 'THAT WAS THE LAST ' + NAMES[w]) + '  ·  LASER', 45); app.audio.cue('laser');
  }
  function idle(app) {
    const g = app.game; if (T.idle > 0) T.idle--; if (!(wanted() || SF.uiOptions && SF.uiOptions.newHud)) return; let e = null; for (const q of g.combat.events) if ((q.type === 'noTarget' || q.type === 'click') && NAMES[q.weapon]) e = q;
    if (!e) { if (app.ctrl && app.ctrl.fire == null) T.idle = 0; return; } if (T.idle > 0) return; T.idle = 45; const A = aimOf(app), name = NAMES[e.weapon], space = g.destr.setId === SF.GRAPHICS_SET.SPACE;
    if (e.type === 'click') { const k = SF.keymap && SF.keymap.labels && !SF.keymap.fingers ? SF.keymap.labels('laser') : ''; app.api.say('NO ' + name + ' LEFT' + (k ? '  ·  ' + k + ' FIRES THE LASER' : ''), 40); return; }
    app.api.say(e.weapon > 2 ? name + ' NEEDS AN ENEMY NEAR YOU' : A && A.t != null && A.c && A.c.fits ? 'TURN TO THE TARGET FIRST' : name + ((e.weapon === 1) !== space ? ' NEEDS A TARGET ON THE GROUND' : ' NEEDS A TARGET IN THE AIR'), 40); app.audio.cue('none');
  }
  function choose(app, back) {
    const A = aimOf(app), g = app.game; if (!A || !wanted() || app.mode !== 'flight') return; const was = A.t, by = A.byHand, t = A.cycle(back), say = app.api.say;
    if (t == null) { say(g.ataSelected || g.atgSelected ? 'NOTHING HERE FOR THIS WEAPON' : 'NO TARGET NEAR YOU', 40); app.audio.cue('none'); return; }
    fill(app); say((t === was ? 'ONLY TARGET: ' : 'TARGET: ') + app.mark.name, 30); app.audio.cue(t === was && by ? 'same' : 'target');
  }
})(typeof window !== 'undefined' ? window : globalThis);
