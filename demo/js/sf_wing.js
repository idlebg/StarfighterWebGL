// sf_wing.js — the player's wingmen (no DOM; loads in node): the orders as the page gives them, and everything a wingman of ours can
// do that one of 1995 could not. invented, each behind its switch in SF.wingOptions:
//   ownOrders   four more orders: ATTACK MY TARGET, PROTECT ME, PROTECT THE MOTHERSHIP, HOLD FIRE
//   wingSense   a wingman goes for who hunts a ship that must live, then for who hunts the player, for the guns on the ground that fire at him, then for who is near;
//               he leaves the player what that one aims at and, as long as nobody is in need, the last shots at whom he has wounded
//   wingSpeed   he keeps his place and fires at any speed, and stays away from the player while guns on the ground fire at that one
//   wingCare    he holds his fire while the player, another friend or who has to live is in his line
// The five orders of 1995 are sf_mission.js's (setFormationMode, regroup, sendOut: SF_Menu.c) and equal the original.
//
//   SF.giveOrder(game, id, target) -> { ok, n (how many obey now), why }     between two ticks
//   SF.orderState(game) -> { mode, own, hold, friends: [{ e, inFormation, doing, target }] }     one object, filled anew by every call
//
// Rules: with the switches off nothing here changes a flight (tests/space_test.js, tests/fighter_test.js); nothing draws SF.rng; what
// happens is decided in the walk over the ships list, in list order, so the same keys give the same flight.
// Who takes orders: a friend's small ship of the mission file that flies in the player's formation, attacks, or guards somebody by an
// order of ours. Who follows a flight path or another leader does not (the original's REGROUP leaves them alone, too). In a battle:
// whoever REGROUP, DEFENSIVE or PROTECT ME has called to the pilot.
(function (root) {
  'use strict';
  const SF = root.SF;
  const P24 = 16777216, CELL = 1 << 24, W = SF.WEAPON, CLASS = SF.SHIP_CLASS, MOTHER_SHIP = 33, PLAYER_SIZE = 0.3;
  const FRIEND = 1, ENEMY = 0, ATTACK = 0, FORMATION = 2, MUSTDIE = 1, MUSTSTOPFLIGHT = 4, MUSTSURVIVE = 2, MUSTSURVIVEFLIGHT = 3;      // ship_sdb
  const MODES = ['normal', 'aggressive', 'defensive'], ORIGINAL = ['normal', 'aggressive', 'defensive', 'regroup', 'attack'];
  // cells, [PROTECT ME, PROTECT THE MOTHERSHIP]: a hunter this near to who is guarded is a threat, any fighter this near, so far he is followed
  // (a fighter shoots from 32 cells, at a big ship from 48)
  const HUNTER = [34, 110], NEAR = [14, 22], KEEP = [42, 110];
  const MEMORY = 125, AGAIN = 50;                      // ticks: a hit is remembered; a better target is looked for
  const FAR = [5, 10, 17, 26, 38, 52];                 // ticks ahead at which a friend looks for the ground
  const absd = (d) => { d |= 0; return d < 0 ? (-d) | 0 : d; };
  const far = (a, b) => Math.max(absd(a.x - b.x), absd(a.y - b.y), absd(a.z - b.z)) / P24;
  const small = (e) => (e.type >> 4) === CLASS.SMALL_SHIP, big = (e) => (e.type >> 4) === CLASS.BIG_SHIP;
  const size = (e) => (e.rec && e.rec.clip > 0 ? e.rec.clip / P24 : 0.5);
  const living = (e) => !!e && e.alive !== false && e.shields > 0 && (!e.sdb || e.sdb.alive === 1);
  // how a wingman of ours flies and shoots (wingSense, wingSpeed), found with tools/wing_metrics.js. stick: the most of 1,024 he turns with (an enemy: 256 to 511);
  // burst: so many of the shots his 1995 dice give him he can save for the moment when he is on target; miss, spread: how near the shot must pass (cells,
  // and per cell of the way); gap: the distance he keeps to his prey; lag: so many ticks he aims ahead of his own nose, which follows late; room, soon: who
  // comes this near (cells) within so many ticks is given way to; look: ticks he looks ahead for hills and rocks. Tried and worth nothing: rate, boost, finish (0 = off)
  // wide, line: under fire from the ground he keeps so many cells away from the player, and so many from the line of every gun
  const SKILL = SF.WING_SKILL = { stick: 800, burst: 6, miss: 0.45, spread: 0.02, range: 34, look: 16, room: 1.5, soon: 20, rate: 0, boost: 0, finish: 0, gap: 9, lag: 3, wide: 9, line: 1.5,
    // the pilot's part (this.modest): so many kills the friends may be ahead of him, one more for every `relief` ticks in which he got nowhere; alone: after so many of those they begin with a cruiser themselves; at so much of its
    // shields they leave a small ship, a big one to him; his: the price of what he has under fire or in front of him; help: so much less is it for a cruiser; salvos: he is in need when so many would finish him
    fair: 1, relief: 500, alone: 1500, leave: 0.5, spare: 0.35, his: 40, help: 40, salvos: 3, hunters: 3, berth: 1.2,
    guns: 2 };                                         // so many of them go for guns on the ground that fire at the player
  // a target that is not there: who has it looks for another one at its next turn (SF.Fighters.updateAttack)
  const nobody = () => ({ type: 0, x: 0, y: 0, z: 0, xr: 0, yr: 0, zr: 0, xDir: 0, yDir: 0, xv: 0, yv: 0, zv: 0, speed: 0, shields: 0, alive: false, sdb: null });

  class Wing {
    constructor(mission) {
      this.M = mission; this.g = mission.g;
      this.own = ''; this.target = null; this.hold = false;
      this.guarded = []; this.threats = []; this.at = -1;            // of this tick: who is protected; { e, near, hunts, on (how many are at him) }
      this.hitter = null; this.hitterTill = 0;
      this.none = nobody(); this._n = [0, 0, 0]; this._must = []; this._mustAt = -1;
      this.tally = { pilot: 0, pals: 0, at: 0, ground: -1 };           // enemies shot down by the pilot, by his friends; when he last got somewhere (this.idle)
      this.state = { mode: 'normal', own: '', hold: false, friends: [] }; this.pool = [];
    }
    get on() { return (this.own !== '' || this.hold) && !!(SF.wingOptions && SF.wingOptions.ownOrders); }
    // does this ship take orders now?
    takes(e) {
      const d = e && e.sdb, B = this.g.battle;
      if (!d || !e.alive || d.alive !== 1 || d.sdbType !== 0 || d.side !== FRIEND || !small(e) || e.shields <= 0) return false;
      return B ? B.joined && !!d.wing : d.formation !== 0 || d.mode === ATTACK || !!d.guard;
    }
    // the friends that take orders, in the order of the mission file (the ships list is sorted by x and changes all the time)
    friends(out) { out.length = 0; for (const e of this.M.entries) if (this.takes(e)) out.push(e); return out; }

    // =================================================================================================================
    // the orders
    give(id, target) {
      const M = this.M, F = SF.FORMATION_MODE, B = this.g.battle, all = this._all || (this._all = []);
      if (B && !B.joined) return { ok: false, n: 0, why: 'NOBODY FLIES WITH YOU' };
      if (ORIGINAL.indexOf(id) >= 0) {
        this.end();
        if (id === 'attack' || id === 'aggressive') this.hold = false;          // (it says shoot)
        if (B && (id === 'regroup' || id === 'defensive')) this.call();
        const n = id === 'regroup' ? M.regroup() : id === 'attack' ? M.sendOut() : M.setFormationMode(F[id.toUpperCase()]);
        this.friends(all);
        if (!all.length) return { ok: false, n: 0, why: 'NOBODY FLIES WITH YOU' };
        const out = id === 'attack' ? all.filter((e) => e.sdb.mode === ATTACK).length : all.length;
        return out || n ? { ok: true, n: out, why: '' } : { ok: false, n: 0, why: 'NO ENEMY IN REACH' };
      }
      if (!(SF.wingOptions && SF.wingOptions.ownOrders) || ['mine', 'me', 'mother', 'hold'].indexOf(id) < 0) return { ok: false, n: 0, why: 'NO SUCH ORDER' };
      if (B && id === 'me') this.call();
      if (!this.friends(all).length) return { ok: false, n: 0, why: 'NOBODY FLIES WITH YOU' };
      if (id === 'hold') {
        this.hold = !this.hold;                        // on: who attacks comes back (this.update); off: AGGRESSIVE sends them out again
        if (this.hold && this.own === 'mine') this.end();
        if (!this.hold && this.own === '' && M.formationMode === F.AGGRESSIVE) M.sendOut();
        return { ok: true, n: all.length, why: '' };
      }
      const aim = id === 'mine' ? this.aim(target) : null;
      if (id === 'mine' && !aim) return { ok: false, n: 0, why: 'NO TARGET' };
      if (id === 'mother' && !this.wards(this.guarded).length) return { ok: false, n: 0, why: 'NOTHING TO PROTECT HERE' };
      this.end(); this.own = id; this.target = aim; this.hold = false; this.at = -1; this.hitter = null;
      this.friends(all).forEach((e, k) => {
        const d = e.sdb; d.turn = k;                   // his place in the ring, and whom of several he guards
        if (id === 'mine') this.send(e, aim); else if (d.mode !== ATTACK || !living(d.command)) this.home(e, d);
      });
      return { ok: true, n: all.length, why: '' };
    }
    // our own order ends: who guards comes back into the formation, everybody else does what the mode says
    end() {
      this.own = ''; this.target = null; this.at = -1;
      for (const e of this.M.entries) if (e && e.sdb.guard) { const d = e.sdb; d.guard = null; if (e.alive && !this.M.addToFormation(e, false)) { d.mode = ATTACK; d.command = this.none; e.target = null; } }
    }
    // the pilot of a battle is gone: whoever flew with him fights on by himself
    disband() {
      this.end(); this.hold = false;
      for (const e of this.M.entries) if (e && e.sdb.wing) { const d = e.sdb; d.wing = false; this.leave(d); if (d.mode === FORMATION) { d.mode = ATTACK; d.command = this.none; } }
    }
    // a battle: as many friends as there are places fly with the pilot from now on, first who has flown with him, then the nearest
    call() {
      const P = this.g.proxy, all = this.M.entries.filter((e) => e && living(e) && e.alive && e.sdb.side === FRIEND && small(e) && e.sdb.mode === ATTACK);
      all.sort((a, b) => (b.sdb.wing ? 1 : 0) - (a.sdb.wing ? 1 : 0) || far(a, P) - far(b, P) || a.sdb.index - b.sdb.index);
      for (const e of all) e.sdb.wing = this.M.addToFormation(e, false) === 1;
    }
    // what the pilot marked -> something to attack: a living enemy of the ships list, or a ground object (its grid ref) as a ship that stands
    // still there; null: nothing one can attack
    aim(t) {
      if (typeof t === 'number') {
        const id = this.g.world.poly[t]; if (!(t >= 0 && t < 16384) || !id) return null;
        const x = t & 127, y = t >> 7, z = Math.max(0, (this.g.world.height[(y << 9) | (x << 1)] - 17) << 21) + (this.g.destr.missileAim[id & 63] | 0);
        return Object.assign(nobody(), { kind: 'ground', cell: t, id, type: -16, x: (x << 25) >>> 0, y: (y << 25) >>> 0, z, shields: 1, alive: true });
      }
      return t && t.sdb && t.sdb.side === ENEMY && living(t) ? t : null;
    }
    // who must not be lost: the big ones first; the mothership where nobody has to live; a small ship only if it does not fly with the
    // player. In a battle: the pilot's own big ships
    wards(out) {
      out.length = 0; const own = [], little = [], mother = [];
      for (const e of this.M.entries) {
        if (!e || !living(e) || e.sdb.side !== FRIEND) continue;
        const k = e.sdb.kill, must = k === MUSTSURVIVE || k === MUSTSURVIVEFLIGHT;
        if (big(e) && (must || this.g.battle)) own.push(e); else if (must && !this.takes(e)) little.push(e); else if (e.type === MOTHER_SHIP) mother.push(e);
      }
      for (const e of own.length || little.length ? own.concat(little) : mother) out.push(e);
      return out;
    }

    // the same once a tick, for everything that only looks
    mustLive() { const at = this.g.ticks; if (this._mustAt !== at) { this._mustAt = at; this.wards(this._must); } return this._must; }

    // =================================================================================================================
    // the flight: one friend, in war_updatemissionship after whoever has hit him was looked at (SF.Mission.updateMissionShip)
    update(ship, d) {
      if (!this.takes(ship)) return;
      if (this.own === 'mine') {
        const t = this.target;
        if (t.kind === 'ground' && this.g.world.poly[t.cell] !== t.id) { t.shields = 0; t.alive = false; }
        if (living(t)) { if (d.mode !== ATTACK || d.command !== t) this.send(ship, t); return; }
        this.own = ''; this.target = null; this.M.events.push({ type: 'orderDone', id: 'mine' });          // done: the mode decides again
        return;
      }
      if (this.own !== '') this.look();                // (which ends PROTECT THE MOTHERSHIP when nobody is left to protect)
      if (this.hold || this.own === '') { if (this.hold && d.mode === ATTACK) this.home(ship, d); }      // (nobody shoots: nobody attacks)
      else {
        const t = d.mode === ATTACK ? d.command : null;
        if (this.own === 'me' && SKILL.guns > 0 && this.senses(ship) && (this.at + d.index * 5) % 10 === 0) {       // (nobody hunts the pilot, but guns fire at him)
          if (!t && !this.threats.length) { this.gunner(ship, d); if (d.mode === ATTACK) return; }
        }
        if (t && t.kind === 'ground' && living(t) && !this.threats.length) { if (this.g.world.poly[t.cell] !== t.id) { t.shields = 0; t.alive = false; } else return; }
        // whoever is hit turns on who has hit him, and leaves her alone: so to the next one who is after her, unless this one is as good as dead
        const next = t && this.own === 'mother' && t.sdb && this.guarded.indexOf(t.sdb.command) < 0 && t.shields > 90 && this.at % 5 === d.index % 5;
        if (!t || !living(t) || this.near(t) >= KEEP[this.own === 'me' ? 0 : 1] || next || this.at % AGAIN === d.index % AGAIN || (small(t) && t.sdb.command !== ship && this.on1(t, ship) >= 2)) {       // (the third at one fighter finds something else)
          const next = this.threat(ship, t);
          if (next) { if (next !== t) this.send(ship, next); } else if (t || !d.guard && !d.formation || d.guard && !living(d.guard)) this.home(ship, d);
        }
      }
      if (d.guard && d.mode === FORMATION) this.ring(ship, d);
    }
    // once a tick, after everybody has flown (SF.Game): an order of ours that nobody is left to obey is over
    after() {
      if (this.own === '' && !this.hold) return;
      for (const e of this.M.entries) if (this.takes(e)) return;
      this.own = ''; this.target = null; this.hold = false;
    }
    // once a tick: who is protected, who threatens them, how many of ours are at each of those
    look() {
      const g = this.g, P = g.proxy; if (this.at === g.ticks) return; this.at = g.ticks;
      if (this.own === 'me') { this.guarded.length = 1; this.guarded[0] = P; } else if (!this.wards(this.guarded).length) { this.end(); return; }
      for (const w of this.guarded) { const by = this.M.firee(w.whoHit); if (by && by.sdb && by.sdb.side === ENEMY) { this.hitter = by; this.hitterTill = this.at + MEMORY; } }
      if (this.at > this.hitterTill || !living(this.hitter)) this.hitter = null;
      const T = this.threats, k = this.own === 'me' ? 0 : 1; let n = 0;
      for (const e of g.ships.items) {
        const d = e.alive && e.sdb; if (!d || d.alive !== 1 || d.side !== ENEMY || e.shields <= 0) continue;
        const near = this.near(e), hunts = this.guarded.indexOf(d.command) >= 0 || this.guarded.indexOf(e.target) >= 0;
        if (near > (hunts || e === this.hitter ? HUNTER[k] : small(e) ? NEAR[k] : 0)) continue;
        const o = T[n] || (T[n] = { e: null, near: 0, hunts: false, on: 0 }); n++; o.e = e; o.near = near; o.hunts = hunts; o.on = 0;
      }
      T.length = n;
      for (const e of this.M.entries) if (e && e.sdb.mode === ATTACK && this.takes(e)) { const o = T.find((x) => x.e === e.sdb.command); if (o) o.on++; }
    }
    near(e) { let d = 999; for (const w of this.guarded) d = Math.min(d, far(e, w)); return d; }
    // the threat for this friend: near to him, hunting, not yet the business of two others; `now` stays unless another is clearly better
    threat(ship, now) {
      let best = null, score = 0;
      for (const o of this.threats) {
        const e = o.e, on = o.on - (e === now ? 1 : 0); if (on >= (big(e) ? 4 : 2)) continue;
        const s = far(ship, e) - this.hurt(e) * SKILL.finish + o.near * 0.3 + on * 12 + (o.hunts ? 0 : 16) + (small(e) ? 0 : 14) - (e === this.hitter && this.own === 'me' ? 10 : 0) - (e === now ? (o.hunts || e.shields < 90 ? 12 : 4) : 0) + (this.own === 'mother' && this.his(e) ? 8 : 0);
        if (!best || s < score) { best = o; score = s; }
      }
      if (best && best.e !== now) best.on++;
      return best && best.e;
    }
    leave(d) { if (d.formation !== 0) { this.M.formation[d.formation] = null; d.formation = 0; } }
    send(ship, t) { this.leave(ship.sdb); ship.sdb.guard = null; this.M.setToAttack(ship, t); }
    // back to whom he guards: the player's formation while there is a place, else a ring around him; around a ward always a ring
    home(ship, d) {
      const P = this.g.proxy, ward = this.own === 'mother' ? this.guarded[(d.turn | 0) % this.guarded.length] : P;
      if (d.mode === FORMATION && (ward === P && d.formation !== 0 || d.guard === ward)) return;
      if (ward === P && this.M.formation.indexOf(null, 1) > 0) { d.guard = null; this.M.addToFormation(ship, false); return; }
      this.leave(d); d.guard = ward; d.command = ward; d.mode = FORMATION; d.dist = 0; d.offset = ship._ring || (ship._ring = [0, 0, 0]);
      this.ring(ship, d);
    }
    // his place on the ring: five cells outside of her, a round in about 15 seconds, the friends spread over it and at two heights
    ring(ship, d) {
      const r = size(d.guard) + 5, a = ((d.turn | 0) * 341 + Math.floor(this.g.ticks * 40 / r)) & 1023, o = d.offset;
      o[0] = Math.round(r * SF.cosT(a)) << 12; o[1] = Math.round(r * SF.sinT(a)) << 12; o[2] = ((d.turn | 0) & 1 ? 3 : 1) * CELL;
    }

    // =================================================================================================================
    // wingSense: whom a friend goes for (instead of ship_setmultipletargets). Every enemy gets a price in cells, the cheapest wins: the way to him;
    // less for who hunts the player (much less from behind), somebody who has to live, or himself; more for whom others are at already, whom the
    // player has under fire (his kill), what lies behind, what is too big for one. Fills target, target2, target3. 1 = there is one
    pick(me, maxd) {
      const M = this.M, P = this.g.proxy, B = this.g.battle, free = B || M.formationMode === SF.FORMATION_MODE.AGGRESSIVE, r = maxd / P24, i = me.xr >> 10, fx = -SF.sinT(i) / 4096, fy = -SF.cosT(i) / 4096;
      const wards = this.mustLive(), modest = this.modest(); let a = null, b = null, c = null, sa = 0, sb = 0, sc = 0;
      for (const e of this.g.ships.items) {
        const d = e.alive && e.sdb; if (!d || d.alive !== 1 || d.side !== ENEMY || e.shields <= 0) continue;
        const dist = far(e, me); if (dist >= r) continue;
        const must = d.kill === MUSTDIE || d.kill === MUSTSTOPFLIGHT, prey = d.mode === ATTACK ? d.command : null, onHim = prey === P, onWard = wards.indexOf(prey) >= 0, onMe = prey === me;
        if (!free && !onHim && !onWard && !onMe && far(e, P) > 48 && !wards.some((w) => far(e, w) < 40)) continue;       // (NORMAL, DEFENSIVE: he does not wander off)
        let s = dist - this.hurt(e) * SKILL.finish + (big(e) ? (must ? 24 : 45) : small(e) ? 0 : must ? 5 : 16) - (must ? 4 : 0);
        if (onWard) s -= 14; else if (onHim) s -= this.behind(P, e) ? 18 : 9; else if (onMe) s -= 8;
        if (this.his(e)) s += big(e) ? (this.on1(e, me) < 2 ? -SKILL.help : 10) : onWard ? 10 : SKILL.his;       // (a cruiser he attacks: two of them help him with it; the last third is his)
        if (!free && !small(e) && !big(e) && !onWard && !onMe && !(onHim && this.acute(e))) continue;       // (a satellite, a tank: the pilot's)
        if (!free && big(e) && must && !this.his(e) && !this.acute(e) && !this.idle(SKILL.alone)) continue;       // (a cruiser that is his goal: they help him with it, they do not begin)
        if (modest) { if (!small(e) && !onWard && !onMe && !this.his(e)) continue; if (this.leaves(e)) s += 30; }       // (what does not hunt anybody is his; who is wounded, too)
        for (const f of M.entries) if (f && f !== me && f.alive && f.sdb.side === FRIEND && f.sdb.mode === ATTACK && f.sdb.command === e) s += big(e) ? 2 : 9;
        if (((e.x - me.x) | 0) * fx + ((e.y - me.y) | 0) * fy < 0) s += 5;
        if (!a || s < sa) { c = b; sc = sb; b = a; sb = sa; a = e; sa = s; } else if (!b || s < sb) { c = b; sc = sb; b = e; sb = s; } else if (!c || s < sc) { c = e; sc = s; }
      }
      me.target = a; me.target2 = b; me.target3 = c;
      return a ? 1 : 0;
    }
    // =================================================================================================================
    // the pilot's part. A friend who shoots everybody down is no help but a rival: in the mode NORMAL and without an order of ours the friends may be a little
    // ahead of him; from there on they fight as before, but leave whom they have wounded to him, as long as he is near and nobody is in need
    hit(e, by) { if (by === this.g.proxy) { e.hisAt = this.g.ticks; if (big(e)) this.tally.at = this.g.ticks; } else if (by && by.sdb && by.sdb.side === FRIEND && small(by)) e.palAt = this.g.ticks; }
    fell(e) {
      const at = this.g.ticks, his = e.hisAt === undefined ? -999 : e.hisAt, pal = e.palAt === undefined ? -999 : e.palAt, T = this.tally; if (Math.max(his, pal) < at - 50) return;
      if (his >= pal) { T.pilot++; T.at = at; } else T.pals++;
    }
    // for so many ticks the pilot has got nowhere: nobody shot down, no hit on a big ship, no target of the mission gone
    idle(ticks) { const T = this.tally, n = this.M.flagAllGroundDead; if (T.ground !== n) { T.ground = n; T.at = this.g.ticks; } return this.g.ticks - T.at > ticks; }
    modest() {
      if (this.own !== '' || this.g.battle || this.M.formationMode !== SF.FORMATION_MODE.NORMAL || !SKILL.relief) return false;
      const R = this.raiders(); for (let k = 0; k < R.n; k++) if (R.list[k].fails) this._alarm = this.g.ticks + 250;       // (somebody who has to live will not last: no manners now)
      if (this._alarm > this.g.ticks) return false;
      this.idle(0); const T = this.tally; return T.pals - T.pilot >= SKILL.fair + Math.floor((this.g.ticks - T.at) / SKILL.relief);
    }
    leaves(e) { const P = this.g.proxy; if (big(e) && !(this.g.ticks - (e.hisAt === undefined ? -999 : e.hisAt) < 250 || P.target === e)) return false; return !!e.perf && e.shields < (e.perf.shields << 5) * (small(e) ? SKILL.leave : SKILL.spare) && !P.suspended && this.modest() && !this.acute(e); }
    // somebody is in need: whoever gets the kill, this one has to go. The pilot: three more salvos would finish him (a bare ship among strong enemies: always, so they
    // do more for him the weaker his ship is), three hunt him at once, he has just lost a ship, or this one sits close on his tail. Who has to live: small, or she will
    // not last another minute at this rate. A friend who is hurt
    acute(e) {
      const P = this.g.proxy, d = e.sdb; if (!d) return false;
      if (big(e)) return this.mustLive().some((w) => far(e, w) < 50 && this.fails(w, 90));
      const prey = d.mode === ATTACK ? d.command : null; if (!prey) return false;
      if (prey === P) { const near = far(e, P), S = this.g.ship, N = this.pilot(); return near < 24 && (S.shields < this.salvo(e) * SKILL.salvos || N.hunters >= SKILL.hunters || this.g.ticks < N.lost + 1000 || (near < 10 && S.shields < S.maxShields * 0.8 && this.behind(P, e))); }
      if (!prey.sdb || prey.sdb.side !== FRIEND) return false; const k = prey.sdb.kill;
      return k === MUSTSURVIVE || k === MUSTSURVIVEFLIGHT ? small(prey) || this.fails(prey, 60) : small(prey) && this.hurt(prey) > 0.5 && far(e, prey) < 20;
    }
    // how many hunt the pilot within 30 cells, and when he lost his last ship
    pilot() {
      const N = this._pilot || (this._pilot = { at: -1, hunters: 0, lost: -9999 }), P = this.g.proxy, at = this.g.ticks; if (N.at === at) return N; N.at = at; N.hunters = 0;
      if (this.g.ship.shields <= 0) N.lost = at;
      for (const e of this.g.ships.items) if (e.alive && e.sdb && e.sdb.side === ENEMY && e.sdb.command === P && small(e) && far(e, P) < 30) N.hunters++;
      return N;
    }
    // will she be gone in so many seconds, at the rate of the last five? (or she has less than half of her shields left)
    fails(w, seconds) {
      const at = this.g.ticks, B = w._was || (w._was = { at, v: [w.shields, w.shields, w.shields, w.shields, w.shields] }), v = B.v; while (at - B.at >= 25) { B.at += 25; v.shift(); v.push(w.shields); }
      const rate = (v[0] - w.shields) / (100 + at - B.at) * 25; return this.hurt(w) > 0.5 || (rate > 0 && w.shields < rate * seconds);
    }
    // what one salvo of his lasers takes from the player's shields
    salvo(e) {
      if (e._salvo === undefined) { let n = 0; for (const q of SF.LASER_LEVELS[e.perf && e.perf.weapons[W.LASER] <= 7 ? e.perf.weapons[W.LASER] : 3] || []) n += 1 + 2 * q[1]; e._salvo = n; }
      return e._salvo * (SF.combatOptions && SF.combatOptions.playerDamageScale || 1);
    }
    // how much of him is gone already, 0 to 1
    hurt(e) { return e.perf ? Math.max(0, 1 - e.shields / Math.max(1, e.perf.shields << 5)) : 0; }
    senses(e) { return !!(SF.wingOptions && SF.wingOptions.wingSense) && this.takes(e); }
    // is e behind p, as seen along his nose?
    behind(p, e) { const i = p.xr >> 10; return ((e.x - p.x) | 0) * -SF.sinT(i) + ((e.y - p.y) | 0) * -SF.cosT(i) < 0; }
    // the player's own kill: he has hit him in the last three seconds, or has him locked in front of him
    his(e) { const P = this.g.proxy; return this.g.ticks - (e.hisAt === undefined ? -999 : e.hisAt) < 75 || (P.target === e && !this.behind(P, e) && far(e, P) < 30); }
    // once in two seconds a friend who attacks looks whether somebody else has become more important
    again(ship, d) {
      if (this.own !== '' || !this.senses(ship) || !living(d.command) || d.command === this.g.proxy) return;
      if (this.helps(ship, d)) return;
      if ((this.g.ticks + d.index * 3) % 8 === 0 && this.M.formationMode !== SF.FORMATION_MODE.DEFENSIVE && !(d.command.shields < 90 && d.command.sdb) && ship._saves !== d.command && !this.hunted(d.command) && !this.acute(d.command)) { const t = this.rescue(ship); if (t) { this.M.setToAttack(ship, t); return; } }
      if ((this.g.ticks + d.index * 7) % AGAIN || d.command.kind === 'ground') return;
      if (this.leaves(d.command) && far(ship, this.g.proxy) > 30 && this.M.addToFormation(ship, false)) return;       // (he brings him to the pilot)
      const t = d.command, was = far(t, ship), T = ship.target, T2 = ship.target2, T3 = ship.target3;
      if (was > 12 && this.pick(ship, Math.min(40, was * 0.7) * P24) && ship.target !== t) this.M.setToAttack(ship, ship.target); else { ship.target = T; ship.target2 = T2; ship.target3 = T3; }
    }
    // who hunts somebody who has to live, once a tick: { e, w (whom), fails (she will not last a minute), last (nor a quarter of one), on (how many friends are at him) }.
    // (An enemy who is hit turns on who has hit him. To go from one to the next, a few shots for each, was tried and is worse: they come back)
    raiders() {
      const R = this._raid || (this._raid = { at: -1, n: 0, list: [] }), at = this.g.ticks; if (R.at === at) return R; R.at = at; R.n = 0;
      const W = this.mustLive(); if (!W.length) return R;
      for (const e of this.g.ships.items) {
        const d = e.alive && e.sdb; if (!d || d.alive !== 1 || d.side !== ENEMY || e.shields <= 0 || !small(e) || d.mode !== ATTACK) continue; const w = d.command; if (W.indexOf(w) < 0 || far(e, w) > 70) continue;
        const o = R.list[R.n] || (R.list[R.n] = { e: null, w: null, fails: false, last: false, on: 0 }); R.n++; o.e = e; o.w = w; o.fails = small(w) || this.fails(w, 60); o.last = !small(w) && (this.hurt(w) > 0.7 || this.fails(w, 15)); o.on = 0;
      }
      if (R.n) for (const f of this.M.entries) if (f && f.alive && f.sdb.side === FRIEND && f.sdb.mode === ATTACK && small(f)) for (let k = 0; k < R.n; k++) if (R.list[k].e === f.sdb.command) R.list[k].on++;
      return R;
    }
    hunted(e) { const R = this.raiders(); for (let k = 0; k < R.n; k++) if (R.list[k].e === e) return true; return false; }
    // the one of them this friend should take: near to him, nobody at him yet; two at one only where she will not last
    rescue(ship) {
      const R = this.raiders(); let best = null, s = 0;
      for (let k = 0; k < R.n; k++) { const o = R.list[k]; if (o.on >= (o.fails ? 2 : 1)) continue; const c = far(ship, o.e) + o.on * 14 - (o.fails ? 20 : 0) - (o.last ? 30 : 0) + (this.his(o.e) ? 15 : 0); if (c < 110 && (!best || c < s)) { best = o; s = c; } }
      if (best) { best.on++; ship._saves = best.e; } return best && best.e;       // (he stays with him to the end, also when that one has turned on him: this.again)
    }
    // wingSense, a friend in the player's formation (NORMAL, AGGRESSIVE) and no order of ours: whoever is on the player's tail or very near gets one or two of them
    escort(ship, d) {
      const P = this.g.proxy; if (P.suspended || d.formation === 0 || this.M.formationMode === SF.FORMATION_MODE.DEFENSIVE || (this.g.ticks + d.index * 5) % 10) return;
      let best = null, s = 0; const busy = this.raiders().n > 0;       // (while somebody who has to live is hunted only one friend for each who is a real danger to the pilot)
      for (const e of this.g.ships.items) {
        const q = e.alive && e.sdb; if (!q || q.alive !== 1 || q.side !== ENEMY || !small(e) || e.shields <= 0 || q.mode !== ATTACK || q.command !== P || (busy && !this.acute(e))) continue;
        const near = far(e, P), tail = this.behind(P, e); if (near > (tail ? 24 : 9) || this.on1(e, ship) >= (tail && near < 12 && !busy ? 2 : 1)) continue;
        const k = near + far(e, ship) * 0.5 - (tail ? 8 : 0); if (!best || k < s) { best = e; s = k; }
      }
      if (!best && this.raiders().n) {                 // (one of them stays with the pilot, while she can wait)
        let home = 0, fails = false; for (const f of this.M.formation) if (f) home++; for (let k = 0; k < this._raid.n; k++) if (this._raid.list[k].fails) fails = true;
        best = home > 1 || fails ? this.rescue(ship) : null; if (best) { this.M.leaveFormation(ship, d, 'WINGMEN DEFEND THE TARGET'); this.M.setToAttack(ship, best); return; }
      }
      if (best) { this.M.leaveFormation(ship, d, 'WINGMEN DEFEND YOU'); this.M.setToAttack(ship, best); } else if (SKILL.guns > 0) this.gunner(ship, d);
    }
    // nobody hunts the player, but guns on the ground fire at him, and at nobody else: up to so many of those who fly beside him go for the nearest guns. What stands
    // in the mission's list (gone or not gone: it matters) is his business, and so is what he has locked
    gunner(ship, d) {
      const G = this.guns(), M = this.M, P = this.g.proxy; if (!G.n || this.hurt(ship) > 0.5) return;
      const all = M.entries.filter((f) => f && f !== ship && f.alive && f.sdb.side === FRIEND && f.sdb.mode === ATTACK && f.sdb.command && f.sdb.command.kind === 'ground'); if (all.length >= SKILL.guns) return;
      const i = P.xr >> 10, fx = -SF.sinT(i) / 4096, fy = -SF.cosT(i) / 4096; let best = null, s = 0;
      for (let k = 0; k < G.n; k++) {
        const q = G.list[k], c = q.cell; if (q.l > 32 || P.target === c || all.some((f) => f.sdb.command.cell === c) || this.g.groundList.some((o) => o[2] !== 7 && ((o[1] >> 1) << 7 | o[0] >> 1) === c)) continue;
        const dx = (((c & 127) << 25) - ship.x | 0) / P24, dy = (((c >> 7) << 25) - ship.y | 0) / P24, cost = q.l + Math.sqrt(dx * dx + dy * dy) * 0.5 + (q.x * fx + q.y * fy < 0 ? 10 : 0); if (!best || cost < s) { best = q; s = cost; }
      }
      const t = best && this.aim(best.cell); if (t) { M.leaveFormation(ship, d, 'WINGMAN TAKES THE GUNS'); M.setToAttack(ship, t); }
    }
    // does he help the pilot with the cruiser he attacks?
    helps(ship, d) { const t = d.command; return d.mode === ATTACK && !!t && !!t.sdb && big(t) && SKILL.help > 0 && this.his(t) && this.on1(t, ship) < 2; }
    // how many others are at him
    on1(e, me) { let n = 0; for (const f of this.M.entries) if (f && f !== me && f.alive && f.sdb.side === FRIEND && f.sdb.mode === ATTACK && f.sdb.command === e) n++; return n; }
    // wingSense: somebody has hit this friend, or (hisLeader) the player: does he go for him? Not alone for a cruiser, not all of them for one fighter,
    // and nobody leaves who has somebody in front of him that hunts the player or who has to live
    turns(ship, d, by, hisLeader) {
      if (!small(by) && d.mode === FORMATION) return false;
      if (hisLeader) return this.on1(by, ship) < 2;
      const t = d.mode === ATTACK ? d.command : null; if (!t || !living(t) || t === by) return true; if (this.helps(ship, d) && this.hurt(ship) < 0.5) return false;
      const prey = t.sdb && t.sdb.mode === ATTACK ? t.sdb.command : null; if (prey === this.g.proxy || this.mustLive().indexOf(prey) >= 0) return false;
      return small(by) && far(by, ship) < far(t, ship) + 6;
    }

    // =================================================================================================================
    // the flight of a wingman of ours instead of new_fighter_control (hunt, wingSense) and new_formation_control (keep, wingSpeed). All of it is
    // sums, products and roots on the original's integer tables: the same on every machine. n: a direction as [x, y, z]
    hunts(s) { return !!(SF.wingOptions && SF.wingOptions.wingSense) && s.sdb.side === FRIEND && s.sdb.sdbType === 0 && this.takes(s); }
    keeps(s) { const o = SF.wingOptions; return !!(o && o.wingSpeed) && s.sdb.side === FRIEND && s.sdb.formation !== 0 && s.sdb.command === this.g.proxy && this.M.dock.status === SF.DOCKING.OUT && s.command !== 13; }          // (13: FIXED_FORMATION, the first frame: straight into his place)
    // the stick towards a direction, never into a hill, a rock or somebody else; k: how hard he turns
    point(s, x, y, z, k) {
      const F = this.g.fighters, L = Math.sqrt(x * x + y * y + z * z) || 1, dive = s.sdb.command && s.sdb.command.kind === 'ground' && s._outTill <= this.g.ticks, a = this.floor(s, this.round(s, this.apart(s, x / L, y / L, z / L)), dive ? Math.max(3, L - 3) : 99), w = this.way(s, a[0], a[1], a[2]), r = SF.targetFinder(w[0] * 4 * P24, w[1] * 4 * P24, w[2] * 4 * P24, this._r || (this._r = [0, 0]));
      let roll = -SF.rotDelta(r[0] - s.xr); if (roll > 256 * 1024) roll -= 512 * 1024; if (roll < -256 * 1024) roll += 512 * 1024;
      F.steer(s, Math.round(-w[0] * 2097152), Math.round(-w[1] * 2097152), Math.round(w[2] * 2097152), roll & SF.ROT_LIMIT);
      s.zc = Math.max(-k, Math.min(k, s.zc)); s.yc = Math.max(-k, Math.min(k, s.yc));
    }
    // the guns on the ground that fire now. They see the player within 16 object cells each way and below 40 cells (SF.Combat.groundUpdate) and shoot at nobody but
    // him: a friend dies of what misses the player, close beside him. As seen from the player a shot flies straight from the gun to him and on, whatever
    // his speed. Each gun: the way from the player to it (a unit) and how long it is. this.wide: 0 .. 1, how far the friends have spread out
    guns() {
      const G = this._guns || (this._guns = { at: -1, seen: -99, found: [], n: 0, list: [] }), g = this.g, at = g.ticks; if (G.at === at) return G; G.at = at; G.n = 0;
      const P = g.proxy, C = g.combat, awake = C.groundLaserRate > 0 && C.defenceTimer <= 0 && P.z < (40 << 24) && !P.suspended;
      if (awake) {
        if (at - G.seen > 5 || at < G.seen) { G.seen = at; SF.scanPolyMap(g.world.poly, ((P.x >>> 25) - 16) & 127, ((P.y >>> 25) - 16) & 127, G.found); }
        for (const gr of G.found) {
          const type = g.world.poly[gr]; if (!type || type > 6) continue;
          const x = (((gr & 127) << 25) - P.x | 0) / P24, y = (((gr >> 7) << 25) - P.y | 0) / P24, z = (((g.world.height[(((gr >> 7) << 1) << 8) | ((gr & 127) << 1)] - 17) << 21) - P.z | 0) / P24, l = Math.sqrt(x * x + y * y + z * z); if (l > 42 || l < 1) continue;
          const o = G.list[G.n] || (G.list[G.n] = { x: 0, y: 0, z: 0, l: 0, cell: 0 }); G.n++; o.x = x / l; o.y = y / l; o.z = z / l; o.l = l; o.cell = gr;
        }
      }
      this.wide = Math.max(0, Math.min(1, (this.wide || 0) + (G.n ? 0.05 : -0.02)));
      return G;
    }
    // who would touch him within half a second (a small ship, the player): he turns away from the place where they would meet. A collision at speed is death for both.
    // And out of the line of the guns that shoot at the player
    apart(s, x, y, z) {
      const a = this._ap || (this._ap = [0, 0, 0]); a[0] = x; a[1] = y; a[2] = z; let n = 0;
      if (SKILL.line > 0) {
        const G = this.guns(), P = this.g.proxy, ox = ((s.x - P.x) | 0) / P24, oy = ((s.y - P.y) | 0) / P24, oz = ((s.z - P.z) | 0) / P24;
        for (let k = 0; k < G.n; k++) {
          const q = G.list[k], t = ox * q.x + oy * q.y + oz * q.z; if (t > q.l || t < q.l - 42) continue; const px = ox - q.x * t, py = oy - q.y * t, pz = oz - q.z * t, m = Math.sqrt(px * px + py * py + pz * pz); if (m > SKILL.line || m < 0.01) continue;
          const w = (1 - m / SKILL.line) * 1.2 / m; a[0] += px * w; a[1] += py * w; a[2] += pz * w; n++;
        }
      }
      for (const e of this.g.ships.items) {
        if (e === s || !e.alive || !e.sdb || e.suspended || !(small(e) || e === this.g.proxy)) continue;
        const rx = ((e.x - s.x) | 0) / P24, ry = ((e.y - s.y) | 0) / P24, rz = ((e.z - s.z) | 0) / P24, q = rx * rx + ry * ry + rz * rz; if (q > 400) continue;
        const vx = ((e.xv | 0) - s.xv) / P24, vy = ((e.yv | 0) - s.yv) / P24, vz = ((e.zv | 0) - s.zv) / P24, vv = vx * vx + vy * vy + vz * vz, t = vv > 1e-6 ? -(rx * vx + ry * vy + rz * vz) / vv : 0;
        if (t > SKILL.soon || (t <= 0 && q > 2)) continue; const T = Math.max(0, t), cx = rx + vx * T, cy = ry + vy * T, cz = rz + vz * T, m = Math.sqrt(cx * cx + cy * cy + cz * cz); if (m > SKILL.room) continue;
        const k = (1 - T / (SKILL.soon + 4)) * 1.6 / (m || 1); if (m > 0.05) { a[0] -= cx * k; a[1] -= cy * k; a[2] -= cz * k; } else a[2] += (s.slot | 0) < (e.slot | 0) ? 1.6 : -1.6; n++;
      }
      if (n) { const L = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; a[0] /= L; a[1] /= L; a[2] /= L; }
      return a;
    }
    // over ground a turn of more than 75 degrees is flown level, on one side until it is done: the stick pulls the nose over when the goal is behind him, and as often
    // as not down into the hill
    round(s, a) {
      if (this.g.destr.setId === SF.GRAPHICS_SET.SPACE || s.z > (60 << 24)) return a;
      const l = Math.sqrt(a[0] * a[0] + a[1] * a[1]); if (l < 0.05) return a;
      const h = SF.targetFinder(a[0] * 4 * P24, a[1] * 4 * P24, a[2] * 4 * P24, this._r || (this._r = [0, 0]))[0] >> 10, d = ((h - (s.xr >> 10) + 512) & 1023) - 512, k = Math.abs(d); if (k <= 213) { s._side = 0; return a; }
      if (!s._side || k < 340) s._side = d < 0 ? -1 : 1;
      const t = ((s.xr >> 10) + s._side * 213) & 1023, up = Math.max(-0.15, Math.min(0.5, a[2] / l)), q = Math.sqrt(1 + up * up); a[0] = -SF.sinT(t) / 4096 / q; a[1] = -SF.cosT(t) / 4096 / q; a[2] = up / q; return a;
    }
    // the ground: never a lower angle than the one that clears it by a cell over the next two seconds, where he flies now and where he wants to go (he dived
    // at whoever flew low, and his nose comes up late)
    floor(s, a, but) {
      if (this.g.destr.setId === SF.GRAPHICS_SET.SPACE || s.z > (60 << 24)) return a;
      const W = this.g.world, v = Math.max(900, s.speed) / 4096, i = s.xDir >> 10, dx = -SF.sinT(i) / 4096, dy = -SF.cosT(i) / 4096, h = Math.sqrt(a[0] * a[0] + a[1] * a[1]), ux = h > 0.05 ? a[0] / h : dx, uy = h > 0.05 ? a[1] / h : dy, z = s.z / P24; let up = -9;
      for (const n of FAR) {
        const d = v * n, k = d * P24; if (d > but) break; const g1 = W.findHeightFixed((s.x + Math.round(ux * k)) >>> 0, (s.y + Math.round(uy * k)) >>> 0), g2 = W.findHeightFixed((s.x + Math.round(dx * k)) >>> 0, (s.y + Math.round(dy * k)) >>> 0);
        up = Math.max(up, (Math.max(g1, g2) / P24 + 1 - z) / d);
      }
      if (a[2] >= up * Math.max(h, 0.05)) return a;
      up = Math.min(up, 3); const l = Math.sqrt(1 + up * up); a[0] = ux / l; a[1] = uy / l; a[2] = up / l; return a;
    }
    // is something in the way from him along a direction, so many cells far? Hills, buildings, rocks, the big ships
    free(s, x, y, z, far) {
      const W = this.g.world, space = this.g.destr.setId === SF.GRAPHICS_SET.SPACE, B = this.bigs(), q = this._q || (this._q = { x: 0, y: 0, z: 0 });
      // (as seen from her: a station flies four cells a second. With room to every side: between her arms is no way)
      const t = P24 * Math.max(800, s.speed) / 4096; for (const e of B) if (this.hull(s, e, x - (e.xv | 0) / t, y - (e.yv | 0) / t, z - (e.zv | 0) / t, far, SKILL.berth, 1)) return false;
      for (let k = 1; k <= far; k++) {
        const X = (s.x + Math.round(x * k * P24)) >>> 0, Y = (s.y + Math.round(y * k * P24)) >>> 0, Z = (s.z + Math.round(z * k * P24)) | 0;
        if (W.poly[((((Y + CELL) >>> 0) >>> 25) << 7) | (((X + CELL) >>> 0) >>> 25)] !== 0 && (W.checkCollision(X, Y, Z) > 0 || W.checkCollision(X, Y, (Z - (CELL >> 1)) | 0) > 0 || W.checkCollision(X, Y, (Z + (CELL >> 1)) | 0) > 0)) return false;
        if (!space && Z < (40 << 24) && W.findHeightFixed(X, Y) + (CELL >> 1) > Z) return false;
      }
      return true;
    }
    // the big ships of this tick
    bigs() {
      const B = this._bigs || (this._bigs = []); if (this._bigsAt !== this.g.ticks) { this._bigsAt = this.g.ticks; B.length = 0; for (const e of this.M.entries) if (e && e.alive && big(e)) B.push(e); }
      return B;
    }
    way(s, x, y, z) {
      const w = this._way || (this._way = [0, 0, 0]), at = this.g.ticks, space = this.g.destr.setId === SF.GRAPHICS_SET.SPACE, far = Math.ceil(3 + s.speed / 4096 * SKILL.look);
      if (s._turnTill > at) { w[0] = s._tx; w[1] = s._ty; w[2] = s._tz; return w; }
      w[0] = x; w[1] = y; w[2] = z;
      const c = SF.cosT(s.yDir >> 10) / 4096, i = s.xDir >> 10; if (this.free(s, -SF.sinT(i) / 4096 * c, -SF.cosT(i) / 4096 * c, SF.sinT(s.yDir >> 10) / 4096, far) && this.free(s, x, y, z, Math.min(8, far))) return w;
      if (s._turnTill > at - 12 && this.free(s, s._tx, s._ty, s._tz, Math.max(8, far))) { w[0] = s._tx; w[1] = s._ty; w[2] = s._tz; s._turnTill = at + 4; return w; }       // (the way he has begun with, while it is one: else down, then up, and into her)
      // something is: the nearest direction that is free, up first; in space down, left and right as well
      const r = SF.targetFinder(x * 4 * P24, y * 4 * P24, z * 4 * P24, this._r || (this._r = [0, 0])), h = r[0] >> 10, P = r[1] >> 10, p = !space && P > 512 ? 0 : P;       // (over ground never from below the horizon)
      for (const t of [80, 140, 200]) for (const [dh, dp] of space ? [[0, t], [0, -t], [t, 0], [-t, 0]] : [[0, t], [t >> 1, t], [-(t >> 1), t]]) {
        const q = SF.cosT((p + dp) & 1023) / 4096, X = -SF.sinT((h + dh) & 1023) / 4096 * q, Y = -SF.cosT((h + dh) & 1023) / 4096 * q, Z = SF.sinT((p + dp) & 1023) / 4096;
        if (!this.free(s, X, Y, Z, Math.max(8, far))) continue;
        s._tx = w[0] = X; s._ty = w[1] = Y; s._tz = w[2] = Z; s._turnTill = at + 6; return w;
      }
      w[0] = 0; w[1] = 0; w[2] = 1; return w;
    }
    // the throttle: to `want` (4,096 = a cell a tick), with more than his engine has when he has to keep up, and with brakes
    gas(s, want, more) {
      const cap = 20 + (s.perf.engine << 2), need = (want - s.speed) * 0.2 + s.speed / 128;
      s.thrustControl = Math.max(0, Math.min(1024, Math.round(need / cap * 1024)));
      if (need > cap && more) s.speed = (s.speed + Math.min(cap, Math.round(need - cap))) | 0; else if (s.speed > want + 128) s.speed = (s.speed - Math.min(s.speed >> 5, s.speed - want)) | 0;
    }
    hunt(s) {
      const g = this.g, d = s.sdb, t = d.command = g.deref(d.command), b = !small(t), at = g.ticks, K = SKILL; if (t.kind === 'ground' && g.world.poly[t.cell] !== t.id) { t.shields = 0; t.alive = false; } s.owner = s; s.gotoX = t.x >>> 0; s.gotoY = t.y >>> 0; s.gotoZ = t.z | 0;
      const rx = ((t.x - s.x) | 0) / P24, ry = ((t.y - s.y) | 0) / P24, rz = ((t.z - s.z) | 0) / P24, D = Math.sqrt(rx * rx + ry * ry + rz * rz), c = SF.cosT(s.yr >> 10) / 4096, i = s.xr >> 10;
      const fx = -SF.sinT(i) / 4096 * c, fy = -SF.cosT(i) / 4096 * c, fz = SF.sinT(s.yr >> 10) / 4096, vx = ((t.xv | 0) - s.xv) / P24, vy = ((t.yv | 0) - s.yv) / P24, vz = ((t.zv | 0) - s.zv) / P24;
      // where he will be when the shot gets there: it flies a cell a tick on top of the ship's own speed
      let T = Math.min(40, D), x = rx, y = ry, z = rz; for (let k = 0; k < 3; k++) { x = rx + vx * T; y = ry + vy * T; z = rz + vz * T; T = Math.min(40, Math.sqrt(x * x + y * y + z * z)); }
      const dot = x * fx + y * fy + z * fz, off = Math.sqrt(Math.max(0, x * x + y * y + z * z - dot * dot)), wide = b ? Math.max(1, size(t) * 0.6) : 0;
      if (s.fireRequest === W.LASER) { s._shots = Math.min(K.burst, (s._shots | 0) + 1); s.fireRequest = W.NOTHING; }
      if (K.rate && (at + (s.slot | 0)) % K.rate === 0) s._shots = Math.min(K.burst, (s._shots | 0) + 1);
      const out = s._outTill > at;
      if (s.fireRequest !== W.NOTHING) { if (out || D < 5 || D > 32 || dot < 0.94 * T || (small(t) && this.modest() && !this.acute(t))) s.fireRequest = W.NOTHING; }       // (a missile is a kill)
      else if (!out && s._shots > 0 && s.counter === 0 && dot > 0 && D < (b ? 44 : K.range) && (this.leaves(t) ? !b && off > 1.2 && off < 3.5 : off < wide + K.miss + dot * K.spread)) { s.fireRequest = W.LASER; s._shots--; }       // (whom he leaves to the pilot: close past him)
      // past a big one and round again; a small one: behind him, never into him
      const v = s.speed / 4096, near = b ? size(t) + 3 + v * 12 : 1.6;
      if (!out && D < near && (rx * fx + ry * fy + rz * fz > 0 || D < near * 0.6)) {
        const up = rz > 2 ? -1 : 1, l = D || 1; s._ox = b ? -rx / l * 0.6 + fx : fx; s._oy = b ? -ry / l * 0.6 + fy : fy; s._oz = b ? -rz / l * 0.6 + fz + up * 0.7 : fz + up * 0.5; s._outTill = at + (b ? 60 : 12);
      }
      if (s._outTill > at) { if (b && D > size(t) + 20) s._outTill = at; this.point(s, s._ox, s._oy, s._oz, 1024); this.gas(s, 5000); return; }
      let rank = 0; for (const f of this.M.entries) { if (f === s) break; if (f && f.alive && f.sdb.side === FRIEND && f.sdb.mode === ATTACK && f.sdb.command === t) rank++; }       // (several at one: in a row, not in a heap)
      this.point(s, x + vx * K.lag, y + vy * K.lag, z + vz * K.lag, K.stick);
      this.gas(s, b ? (D > 34 ? 5000 : 2300) : Math.max(700, Math.min(5200, (t.speed | 0) + (D - K.gap - rank * 4) * 260)), K.boost > 0 && D > K.boost);
    }
    // his place beside the player, at any speed: he aims ahead of it along the player's nose, so he flies parallel to him, and has the throttle for it
    keep(s) {
      const g = this.g, P = g.proxy, o = s.sdb.offset, n = SF.rotateNode(o[0], -o[1] | 0, o[2], P.xr, P.yr, P.zr, this._n), c = SF.cosT(P.yr >> 10) / 4096, i = P.xr >> 10; s.owner = P;
      const fx = -SF.sinT(i) / 4096 * c, fy = -SF.cosT(i) / 4096 * c, fz = SF.sinT(P.yr >> 10) / 4096, v = P.speed / 4096; s.gotoX = (P.x + n[0]) >>> 0; s.gotoY = (P.y + n[1]) >>> 0; s.gotoZ = (P.z + n[2]) | 0;
      this.guns(); if (this.wide > 0 && SKILL.wide > 0) {       // guns fire at the player: not a place but a distance, wherever he is now; never in front of him
        const k = s.sdb.formation, u = this.wide; let ox = ((s.x - P.x) | 0) / P24, oy = ((s.y - P.y) | 0) / P24, l = ox * fx + oy * fy; if (l > 0) { ox -= fx * l * 1.1; oy -= fy * l * 1.1; }
        l = Math.sqrt(ox * ox + oy * oy); if (l < 0.5) { ox = k & 1 ? fy : -fy; oy = k & 1 ? -fx : fx; l = Math.sqrt(ox * ox + oy * oy) || 1; } const r = (SKILL.wide + (k >> 1) * 2) / l, oz = Math.max(-1, Math.min(3, ((s.z - P.z) | 0) / P24));
        s.gotoX = (P.x + Math.round(n[0] * (1 - u) + ox * r * u * P24)) >>> 0; s.gotoY = (P.y + Math.round(n[1] * (1 - u) + oy * r * u * P24)) >>> 0; s.gotoZ = (P.z + Math.round(n[2] * (1 - u) + oz * u * P24)) | 0;
      }
      if (g.destr.setId !== SF.GRAPHICS_SET.SPACE) s.gotoZ = Math.max(s.gotoZ, g.world.findHeightFixed(s.gotoX, s.gotoY) + (CELL * 0.8 | 0)) | 0;
      const rx = ((s.gotoX - s.x) | 0) / P24, ry = ((s.gotoY - s.y) | 0) / P24, rz = ((s.gotoZ - s.z) | 0) / P24, along = rx * fx + ry * fy + rz * fz, D = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (D > 14 || along < -6) {                      // far away: where the place will be
        const T = Math.min(60, D / Math.max(0.5, s.speed / 4096)); this.point(s, rx + P.xv / P24 * T, ry + P.yv / P24 * T, rz + P.zv / P24 * T, 1024); this.gas(s, Math.max(3000, P.speed + (D - 4) * 200), true); s.fireRequest = W.NOTHING; return;
      }
      const a = 5 + v * 9; this.point(s, rx - along * fx + fx * a, ry - along * fy + fy * a, rz - along * fz + fz * a, 1024); this.gas(s, Math.max(200, P.speed + along * 240), true);
      const e = SF.cosT(s.yr >> 10) / 4096, j = s.xr >> 10; if (D > 5 || -SF.sinT(j) / 4096 * e * fx - SF.cosT(j) / 4096 * e * fy + SF.sinT(s.yr >> 10) / 4096 * fz < 0.99) s.fireRequest = W.NOTHING;       // (he fires where the player fires, or not)
    }

    // =================================================================================================================
    // may he shoot now? (SF.Fighters.fire, for every small ship of the mission file)
    holdsFire(s, missile) {
      if (s.sdb.side !== FRIEND || s.sdb.sdbType !== 0 || (this.g.battle && !this.g.battle.joined)) return false;
      if (this.hold && this.on && this.takes(s)) return true;
      if (!(SF.wingOptions && SF.wingOptions.wingCare)) {              // (never through who is guarded)
        if (this.on && (this.own === 'me' || this.own === 'mother') && this.takes(s)) for (const e of this.guarded) if (this.crossed(s, e, big(e) ? size(e) * 0.7 : PLAYER_SIZE, missile)) return true;
        return false;
      }
      const P = this.g.proxy; if (missile) return !this.clear(s, s.target); if (!P.suspended && this.crossed(s, P, PLAYER_SIZE, missile)) return true;
      for (const e of this.M.entries) if (e && e !== s && living(e) && e.sdb.side === FRIEND && e !== s.sdb.guard && (big(e) ? this.meets(s, e) : this.crossed(s, e, PLAYER_SIZE, missile))) return true;
      return false;
    }
    // a big ship of ours: does a shot that leaves him now go through one of her boxes? (She is mostly air: with a ball around her the friends of H/8 kept half of
    // their shots.) As seen from her the shot flies straight: a cell a tick, his speed on top, hers off
    meets(s, e) {
      const c = SF.cosT(s.yr >> 10) / 4096, i = s.xr >> 10;
      return this.hull(s, e, -SF.sinT(i) / 4096 * c + ((s.xv | 0) - (e.xv | 0)) / P24, -SF.cosT(i) / 4096 * c + ((s.yv | 0) - (e.yv | 0)) / P24, SF.sinT(s.yr >> 10) / 4096 + ((s.zv | 0) - (e.zv | 0)) / P24, 40, 0.4);
    }
    // is she in the way from him along (x, y, z) * 1 .. far? m: so many cells to every side as well
    hull(s, e, x, y, z, far, m, from) {
      const px = ((s.x - e.x) | 0) / P24, py = ((s.y - e.y) | 0) / P24, pz = ((s.z - e.z) | 0) / P24, r = size(e) + m, vv = x * x + y * y + z * z || 1e-9, l = Math.sqrt(vv), h = Math.sqrt(x * x + y * y) || 1e-9, q = this._q || (this._q = { x: 0, y: 0, z: 0 });
      const mid = -(px * x + py * y + pz * z) / vv, cx = px + x * mid, cy = py + y * mid, cz = pz + z * mid, in2 = r * r - (cx * cx + cy * cy + cz * cz); if (in2 <= 0) return false;
      const half = Math.sqrt(in2) / l, step = 0.5 / l, end = Math.min(far, mid + half), sx = -y / h * m, sy = x / h * m, ux = -x * z / l / h * m, uy = -y * z / l / h * m, uz = h / l * m;       // (sideways, up)
      for (let k = Math.max(from || step, mid - half); k <= end; k += step) for (let n = 0; n < 5; n++) {
        const a = n === 1 ? 1 : n === 2 ? -1 : 0, b = n === 3 ? 1 : n === 4 ? -1 : 0;
        q.x = (s.x + Math.round((x * k + sx * a + ux * b) * P24)) >>> 0; q.y = (s.y + Math.round((y * k + sy * a + uy * b) * P24)) >>> 0; q.z = (s.z + Math.round((z * k + uz * b) * P24)) | 0; if (this.M.bigShipCollisionCheck(e, q) !== 0) return true;
      }
      return false;
    }
    // a missile flies for itself and hits whom it meets: nobody of ours within two and a half cells of its way or four of its target, no big ship of ours in it
    clear(s, t) {
      if (!t || t.x === undefined) return true; const ax = ((t.x - s.x) | 0) / P24, ay = ((t.y - s.y) | 0) / P24, az = ((t.z - s.z) | 0) / P24, L = ax * ax + ay * ay + az * az || 1;
      const near = (e) => {
        if (big(e)) { const l = Math.sqrt(L); return this.hull(s, e, ax / l, ay / l, az / l, l + 6, 1.2); }       // (her boxes, and six cells behind the target)
        const rx = ((e.x - s.x) | 0) / P24, ry = ((e.y - s.y) | 0) / P24, rz = ((e.z - s.z) | 0) / P24, k = Math.max(0, Math.min(1, (rx * ax + ry * ay + rz * az) / L)), x = rx - ax * k, y = ry - ay * k, z = rz - az * k, r = k > 0.85 ? 4 : 2.5;
        return x * x + y * y + z * z < r * r;
      };
      if (!this.g.proxy.suspended && near(this.g.proxy)) return false;
      for (const e of this.M.entries) if (e && e !== s && living(e) && e.sdb.side === FRIEND && near(e)) return false;
      return true;
    }
    // is e in the line of s? A laser flies a cell a tick on top of the ship's own speed, for 40 ticks; the line is wider the further it goes
    crossed(s, e, wide, missile) {
      const rx = ((e.x - s.x) | 0) / P24, ry = ((e.y - s.y) | 0) / P24, rz = ((e.z - s.z) | 0) / P24;
      const c = SF.cosT(s.yr >> 10) / 4096, fx = -SF.sinT(s.xr >> 10) / 4096 * c, fy = -SF.cosT(s.xr >> 10) / 4096 * c, fz = SF.sinT(s.yr >> 10) / 4096;
      const t = rx * fx + ry * fy + rz * fz; if (t <= 0 || t > (missile ? 10 : 36)) return false;
      const x = rx + ((e.xv | 0) - (s.xv | 0)) / P24 * t - fx * t, y = ry + ((e.yv | 0) - (s.yv | 0)) / P24 * t - fy * t, z = rz + ((e.zv | 0) - (s.zv | 0)) / P24 * t - fz * t;
      const k = x * fx + y * fy + z * fz, w = wide + 0.5 + t * 0.045;
      return x * x + y * y + z * z - k * k < w * w;
    }

    // =================================================================================================================
    report() {
      const S = this.state, all = this._all || (this._all = []), P = this.g.proxy, own = this.on; this.friends(all);
      S.mode = MODES[this.M.formationMode] || 'normal'; S.own = own ? this.own : ''; S.hold = own && this.hold; S.friends.length = 0;
      for (let k = 0; k < all.length; k++) {
        const e = all[k], d = e.sdb, o = this.pool[k] || (this.pool[k] = { e: null, inFormation: false, doing: '', target: null }), t = d.mode === ATTACK && living(d.command) ? d.command : null;
        const back = far(e, P), lag = (P.speed | 0) / 256;             // (who flies fast leaves them a little behind)
        e._away = back > (e._away ? 6 : 10) + lag;                     // (for the display alone)
        o.e = e; o.inFormation = d.formation !== 0; o.target = t;
        o.doing = t ? (t.kind === 'ground' && this.own !== 'mine' ? 'guns' : 'attack') : d.guard ? 'guard' : e._away ? 'return' : S.own === 'me' ? 'guard' : 'formation';
        S.friends.push(o);
      }
      return S;
    }
  }
  SF.Wing = Wing;

  const NONE = { mode: 'normal', own: '', hold: false, friends: [] };
  SF.giveOrder = (game, id, target) => (game && game.mm && game.mm.wing ? game.mm.wing.give(id, target) : { ok: false, n: 0, why: 'NOBODY FLIES WITH YOU' });
  SF.orderState = (game) => (game && game.mm && game.mm.wing ? game.mm.wing.report() : NONE);
})(typeof window !== 'undefined' ? window : globalThis);
