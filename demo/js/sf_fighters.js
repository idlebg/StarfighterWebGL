// sf_fighters.js — small ships on the 25 Hz tick (no DOM; loads in node): the enemy fighters, launched from hangars or
// placed by a mission. Phase 3a (T-015).
//   Ground_Control.c  the hangar branch of ground_update (launch from a runway or a south deck)
//   Ship_Control.c    add_ship (small ships), ship_control (the flight model for any small ship), check_shippy_collision,
//                     the fire block without the player's ammo and lock rules
//   Ship_Command.c    small_ship_command_update (taxi, take-off, climb), small_ship_damaged, small_fighter_damage_wobble
//   test_prog.c       new_fighter_control (the attack AI), new_flight_path_control, new_formation_control
//   Laser_Control.c   small_fighter_lasers for a list entry
//   Smoke_Control.c   fighter_thrusters
//   SF_War.c          war_updateship_attack, war_settoattack, ship_setmultipletargets, pleb_special_data
//   Explosion.c       explode_ship (SMALL_SHIP), SF_Control.c control_registerdeath
// Reference: tools/fighter_sim.py, checked against the original's machine code; tests/fighter_test.js compares every frame.
// All of it is the original's integer maths on the list entry's fields (x / y uint32, 1 << 24 per cell; z int32; angles
// 20-bit). The player's own flight (sf_player.js) is another port of ship_control, with the gameplay options; none of those
// options touches a fighter here.
//
(function (root) {
  'use strict';
  const SF = root.SF;
  const W = SF.WEAPON, CLASS = SF.SHIP_CLASS;
  const RL = SF.ROT_LIMIT, FULL = 1 << 20, HALF = 1 << 19, CELL = 1 << 24, P24 = 16777216;
  const imul = Math.imul, trunc = Math.trunc;
  const absd = (d) => { d |= 0; return d < 0 ? (-d) | 0 : d; };
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  // Ship_Struct.h
  const COMMAND = { NOTHING: 0, TAXI_TURN: 1, TAXI_TAKEOFF: 2, TAKEOFF_CLIMB: 3, BIGSHIP_LAUNCH: 4, FLIGHT_PATH: 12,
    FIXED_FORMATION: 13, ENTER_FORMATION: 15, ATTACK_FAR: 17, ATTACK: 19, ATTACK_RUN_AWAY: 20 };
  const TAXI_TURN_COUNTER = 32, TAXI_TAKEOFF_COUNTER = 32, TAKEOFF_CLIMB_COUNTER = 32;
  SF.FIGHTER_COMMAND = COMMAND;
  const AI_RATING = 197;                               // Ship_Command.c: attacker_rating = the AI flies
  const SHIP_RUNWAY_TAKEOFF = 1;                       // Graphic_Struct.h: ship_data's first word (0: a south deck)
  const WAR_SR_AREA = 127 << 24, WAR_SR_LOCAL = 40 << 24;     // SF_War.h
  const HILL_BOUNCE_BIT = 256;                           // Ship_Command.h DAMAGE_HILL_BOUNCE_BIT
  const BOUNCE = { 1: [1, 30], 2: [2, 50], 3: [3, 70] };   // Ship_Control.c:734-754: damage state, counter; else 4, 90

  class Fighters {
    constructor(game) {
      this.g = game;
      this.events = [];                                // { type, ... } for the views, the HUD and the sound; read only
      this.enemyAirCount = 0;                          // status.enemy_aircount (a free flight's; a mission counts its own)
      this.cockpitEnemySmall = 0;                      // cockpit_enemysmall: ships attacking the player (HUD)
      // pleb_special_data (SF_War.c:38-68): ONE block shared by every fighter a hangar launched, so also one target
      this.pleb = { mode: 0, alive: 1, side: 0, kill: 0, point: 0, override: 0, fire: 1, dist: 0, pilot: 0, cloak: 0, bombs: 0,
        bombTimer: 0, sdbType: 1, targetType: 0, targetCounter: 0, formation: 0, ship: null, command: null, index: -1 };
      this._n = [0, 0, 0]; this._t = [0, 0, 0]; this._id = 0;
    }
    // player_special_data: the player needs a data block as soon as anything can search for targets
    link() {
      const P = this.g.proxy;
      if (!P.sdb) P.sdb = { alive: 1, side: 1, sdbType: 2, fire: 1, formation: 0, pilot: 0, ship: P };
      this.patrols = null;                             // invented (patrol)
      this.pleb.command = P;                           // war_addmissionships: pleb_special_data.command_address
    }

    // =================================================================================================================
    // ---- add_ship (Ship_Control.c ~1606) for a small ship. An enemy of instance 3 becomes a random 0..2 (two draws); a
    // friend is always instance 3. `defer`: the entry is made and its draw taken, the caller adds it to the list later
    // (mission start). Returns the entry, or null when the list is full.
    addShip(x, y, z, xr, type, sdb, perf, defer) {
      const rng = SF.rng;
      if (sdb && !sdb.own) {                           // (own, invented: a battle of one's own flies the types it asks for)
        if (sdb.side === 1) type = (CLASS.SMALL_SHIP << 4) + 3;
        else if (type === (CLASS.SMALL_SHIP << 4) + 3) type = (CLASS.SMALL_SHIP << 4) + (rng.next() & 1) + (rng.next() & 1);
      }
      xr &= RL;
      const e = {
        kind: 'fighter', type, x: x >>> 0, y: y >>> 0, z: z | 0, xr, yr: 0, zr: 0, xDir: xr, yDir: 0,
        xv: 0, yv: 0, zv: 0, speed: 0, xc: 0, yc: 0, zc: 0, thrustControl: 1024,
        perf, sdb, canSee: false, zRoller: 0, miscCounter: 0, damage: 0, damageCounter: 0,
        shields: perf ? perf.shields << 5 : 100,
        owner: null, hitBy: 0, whoHit: -1, fireRequest: W.NOTHING, lastFireRequest: -1, collisionSize: 1 << 23,
        target: null, target2: null, target3: null, gotoX: 0, gotoY: 0, gotoZ: 0, counter: 0,
        command: COMMAND.NOTHING, commandCounter: 0, attackerRating: 0,
        aimCounter: 0, aimXVel: 0, aimGotoX: 0, aimGotoY: 0, aimGotoZ: 0, aimXRot: xr, aimYRot: 0, aimZRot: 0,
        rec: (this.g.gfx && this.g.gfx.ships[String(type)]) || null,
        px: x >>> 0, py: y >>> 0, pz: z | 0, pxr: xr, pyr: 0, pzr: 0, born: true,      // render: last tick's pose
        id: ++this._id, hangar: 0,                                                        // invented: for the views
      };
      e.owner = e;                                     // who_owns_me = the ship itself
      if (sdb) e.command = sdb.mode === 1 ? COMMAND.FLIGHT_PATH : sdb.mode === 2 ? COMMAND.FIXED_FORMATION : COMMAND.ATTACK_FAR;
      if (!defer && !this.g.ships.add(e, x | 0)) return null;          // armlink_sorttolist: full, no aim_counter draw
      e.aimCounter = rng.next() & 7;
      return e;
    }
    // ---- Ground_Control.c:121-184 after the roll, the cooldown and the capacity test: a runway's ship starts facing
    // south and taxis; a south deck's starts facing north with the engine on. The cooldown runs even when the list is full.
    launchFromHangar(gr, type) {
      const g = this.g, m = g.mission, xg = gr & 127, yg = gr >> 7, rec = g.gfx && g.gfx.statics[type], sd = rec && rec.shipData;
      if (!sd) return null;                            // invented guard: the C reads a NULL pointer here (no shipped hangar)
      // invented (SF.combatOptions.seaTakeoff): the clamp at the floor that the C has commented out, so a deck at sea level is as
      // good as one on land. Without it z is under water: no climb, and the fighter rams its own deck (docs/07, 52 and 53)
      const h = g.world.height[((yg << 1) << 8) | (xg << 1)], x = (xg << 25) | 0, y = (yg << 25) | 0;
      const z = ((SF.combatOptions.seaTakeoff ? Math.max(h, 17) : h) - 17) << 21;
      const runway = sd[0] === SHIP_RUNWAY_TAKEOFF, inst = m.shipLaunchGround;
      const e = this.addShip((x - sd[1]) | 0, (y - sd[2]) | 0, (z + sd[3]) | 0, runway ? HALF : 0, (CLASS.SMALL_SHIP << 4) + inst,
        this.pleb, m.performances && m.performances[inst + 1]);
      if (!e) return null;
      e.owner = gr; e.hangar = gr;                     // who_owns_me: it cannot crash into its hangar while it takes off
      if (runway) { e.command = COMMAND.TAXI_TURN; e.commandCounter = TAXI_TURN_COUNTER; }
      else { e.command = COMMAND.TAKEOFF_CLIMB; e.commandCounter = TAKEOFF_CLIMB_COUNTER; }
      this.setToAttack(e, g.proxy);
      this.events.push({ type: 'launch', ship: e, grid: gr, runway });
      return e;
    }

    // ---- Ship_Control.c:1545-1590, the end of big_ship_control: a big ship throws out a fighter at its launch point (without one
    // it cannot), facing backwards. Always performances[4], whatever type is drawn; the type's two draws come first, so a full
    // list costs them too. There is no limit: max_canlaunch is never read. The next one may follow after 8 frames
    launchFromShip(ship) {
      const g = this.g, m = g.mission, sd = ship.rec && ship.rec.shipData;
      if (!sd) return null;
      const n = SF.rotateNode(sd[1], sd[2], sd[3], ship.xr, ship.yr, ship.zr, [0, 0, 0]);
      const e = this.addShip((ship.x + n[0]) | 0, (ship.y + n[1]) | 0, (ship.z + n[2]) | 0, (ship.xr - HALF) & RL, (CLASS.SMALL_SHIP << 4) + 3,
        this.pleb, m.performances && m.performances[4]);
      if (!e) return null;
      e.owner = ship;                                  // who_owns_me, until the climb is over: it cannot crash into its carrier
      e.yr = e.pyr = -ship.yr & RL; e.zr = e.pzr = -ship.zr & RL;
      e.command = COMMAND.TAKEOFF_CLIMB; e.commandCounter = TAKEOFF_CLIMB_COUNTER;
      this.setToAttack(e, g.proxy);
      this.events.push({ type: 'launch', ship: e, carrier: ship, runway: false });       // sound_playsample(SOUND_INCOMING)
      ship.counter = 8;
      return e;
    }

    // ---- invented (fighters in free roam, in space): out there are no hangars, so nobody ever came. Half a minute after the start two to four of them come from
    // far away, side by side; the next ones forty to seventy seconds after the last of them is gone. SF.Game.setFighters makes this.patrols: null, or { at: the
    // tick, n: how many times }. Where they come from is a number of our own, made of where the pilot is (SF.rng is drawn by the fighters alone, as by any other)
    patrol() {
      const g = this.g, Q = this.patrols, P = g.proxy; if (!Q || g.mm) return 0;
      if (g.ship.shields <= 0 || g.ships.items.some((e) => e.alive && e.patrol)) { Q.at = Math.max(Q.at, g.ticks + 1000 + ((P.x >>> 9) ^ (P.y >>> 11)) % 750); return 0; }
      if (g.ticks < Q.at) return 0;
      let r = (P.x ^ imul(P.y, 31) ^ imul(P.z, 17) ^ imul(++Q.n, 7919)) >>> 0; const rnd = () => { r = (imul(r, 1103515245) + 12345) >>> 0; return r / 4294967296; }; rnd(); rnd();
      const D = root.SF_MISSIONS, own = D && D.missions.filter((m) => m.performances), m = own && (own.find((q) => q.map === g.world.name) || own.find((q) => /^BLANK_/.test(q.map))); if (!m) return 0;
      const n = 2 + Math.floor(rnd() * 3), a = rnd() * 1024 | 0, sn = SF.sinT(a), cs = SF.cosT(a), up = Math.round((rnd() - 0.4) * 24), kind = Math.floor(rnd() * 3); let first = null;
      for (let k = 0; k < n; k++) {                    // (80 cells away, their noses at him; three cells from one to the next)
        const w = (k - (n - 1) / 2) * 3, b = 80 + Math.abs(w) * 0.8, x = (P.x + Math.round((sn * b + cs * w) * 4096)) | 0, y = (P.y + Math.round((cs * b - sn * w) * 4096)) | 0;
        const e = this.addShip(x, y, (P.z + (up + k % 2) * CELL) | 0, a << 10, (CLASS.SMALL_SHIP << 4) + kind, this.pleb, m.performances[kind + 1]); if (!e) break;
        e.patrol = true; e.speed = 1800; this.setToAttack(e, P); first = first || e;
      }
      if (first) this.events.push({ type: 'patrol', ship: first, n }); Q.at = g.ticks + 1000;
      return n;
    }

    // =================================================================================================================
    // the war (SF_War.c)
    // ---- war_updateship_attack (~396-497): who lost its target takes another one, an enemy of the player's anywhere, a friend
    // within 40 cells and only then, unless the formation mode is NORMAL, anywhere. With nobody left a friend joins the player's
    // formation; when that is full it holds on to its dead target and asks again every frame (the original reads whoever has the
    // dead ship's place in memory by then; only E/5 has more friends than places). In a battle it stays in limbo like the enemy
    updateAttack(ship, sdb) {
      if (sdb.command === this.g.proxy) this.cockpitEnemySmall += 1;
      const t = sdb.command = this.g.deref(sdb.command);
      if (!t || t.shields <= 0) {
        const battle = sdb.wing ? null : this.g.battle, friend = sdb.side === 1, mode = battle ? battle.formationMode : friend ? this.g.mm.formationMode : 0;      // (wing, invented: he flies with the pilot of a battle)
        const near = friend && this.search(ship, WAR_SR_LOCAL, sdb.side);
        if (!near && ((friend && !mode) || !this.search(ship, WAR_SR_AREA, sdb.side))) {      // "it's in limbo !"
          if (friend && !battle) this.g.mm.addToFormation(ship, true);
          return;
        }
        this.setToAttack(ship, ship.target);
      } else if (sdb.side === 1 && this.g.mm && this.g.mm.wing) this.g.mm.wing.again(ship, sdb);       // invented (wingSense)
      const r = SF.rng.next() & 2047;
      if (r < ship.perf.laserRate) ship.fireRequest = W.LASER;
      if (r < ship.perf.missileRate) { ship.fireRequest = W.ATA; ship.target = sdb.command; }
    }
    // ---- war_settoattack (~863-891)
    setToAttack(ship, target) {
      if (this.g.mm) return this.g.mm.setToAttack(ship, target);
      ship.sdb.command = target; ship.sdb.mode = 0; ship.target = target;
      return 1;
    }
    // who to attack next: the original's search, or (invented, wingSense) a wingman's own eyes
    search(ship, maxd, side) {
      const w = side === 1 && this.g.mm ? this.g.mm.wing : null;
      return w && w.senses(ship) ? w.pick(ship, maxd) : this.setMultipleTargets(ship, maxd, side);
    }
    // ---- ship_setmultipletargets (~973-1081): the last three qualifiers in list order, the newest first (sic)
    setMultipleTargets(me, maxd, side) {
      let a = null, b = null, c = null;
      for (const s of this.g.ships.items) {
        const sdb = s.alive && s.sdb;
        if (!sdb || sdb.alive !== 1 || sdb.side === side) continue;
        if (!(absd(s.x - me.x) < maxd && absd(s.y - me.y) < maxd && absd(s.z - me.z) < maxd)) continue;
        c = b; b = a; a = s;
      }
      me.target = a; me.target2 = b; me.target3 = c;
      return a ? 1 : 0;
    }
    // ---- war_updatemissionships for one hangar fighter (a pleb): incoming fire is ignored, it always attacks
    warUpdate(ship) {
      ship.lastFireRequest = ship.fireRequest;
      ship.fireRequest = W.NOTHING;
      const M = this.g.mm; if (M && M.wing && ship.whoHit !== -1) M.wing.hit(ship, M.firee(ship.whoHit));       // (for sf_wing.js alone)
      this.updateAttack(ship, ship.sdb);
    }

    // =================================================================================================================
    // ---- Ship_Command.c small_ship_command_update (~32-128)
    commandUpdate(s) {
      if (s.attackerRating === AI_RATING) { this.control(s); return; }
      s.commandCounter -= 1;
      switch (s.command) {
        case COMMAND.TAXI_TURN:                        // turn round to face the end of the runway
          s.xr = (s.xr + trunc(256 / TAXI_TURN_COUNTER) * 1024) & RL;
          s.fireRequest = W.NOTHING;
          if (s.commandCounter <= 0) { s.command = COMMAND.TAXI_TAKEOFF; s.commandCounter = TAXI_TAKEOFF_COUNTER >> 1; this.events.push({ type: 'takeoff', ship: s }); }
          break;
        case COMMAND.TAXI_TAKEOFF:
          s.thrustControl = 512; s.fireRequest = W.NOTHING; s.yc = 64;
          if (s.commandCounter <= 0) { s.command = COMMAND.TAKEOFF_CLIMB; s.commandCounter = TAKEOFF_CLIMB_COUNTER; }
          break;
        case COMMAND.TAKEOFF_CLIMB:
          s.thrustControl = 1024; s.yc = 160; s.fireRequest = W.NOTHING;
          if (s.commandCounter <= 0) {                 // free of the hanger: it may now crash into it
            s.owner = s; s.command = COMMAND.ATTACK; s.commandCounter = 512; s.attackerRating = AI_RATING;
            this.events.push({ type: 'attack', ship: s });
          }
          break;
        case COMMAND.BIGSHIP_LAUNCH: s.command = COMMAND.TAKEOFF_CLIMB; s.commandCounter = TAKEOFF_CLIMB_COUNTER; break;
        default: s.attackerRating = AI_RATING;
      }
    }
    // new_fighter_control's switch on the control mode (test_prog.c:60-78)
    control(s) {
      const wing = this.g.mm ? this.g.mm.wing : null;
      if (s.sdb.mode === 1) this.flightPathControl(s);
      else if (s.sdb.mode === 0) { if (wing && wing.hunts(s)) wing.hunt(s); else this.fighterControl(s); }           // (hunt: invented, wingSense)
      else { if (wing && wing.keeps(s)) wing.keep(s); else this.formationControl(s); s.command = COMMAND.ENTER_FORMATION; }       // (keep: invented, wingSpeed)
    }

    // ---- test_prog.c new_fighter_control (~34-663), SDB_MODE_ATTACK: steer at the target with a lead, break off when it is
    // close, climb over hills, set the throttle by distance, hold fire when the aim is off
    fighterControl(s) {
      const g = this.g, t = s.sdb.command = g.deref(s.sdb.command), rng = SF.rng, n = this._n, sinT = SF.sinT, cosT = SF.cosT;
      const ts = t.speed | 0;                          // (the place of a ship that is gone may hold a piece of wreck, which has none)
      s.owner = s;
      s.gotoX = t.x >>> 0; s.gotoY = t.y >>> 0; s.gotoZ = t.z | 0;
      let dist = Math.max(absd(s.x - s.gotoX), absd(s.y - s.gotoY), absd(s.z - s.gotoZ));
      s.aimCounter -= 1;
      if (s.aimCounter < 0) {
        // `if (arm_random()&3 == 0)` never holds and the original compiler left the call out: one branch, two draws
        s.aimCounter = 256 + (rng.next() & 511);
        s.aimXVel = 256 + (rng.next() & 255);
      }
      // avoid hills: four points ahead of the nose, 1/2 to 4 cells
      let hill = false, hx = 0, hy = 0, hz = 0;
      if (s.z < (40 << 24) && s.z > -(16 << 24) && g.destr.setId !== SF.GRAPHICS_SET.SPACE) {
        const i = s.xr >> 10, sn = sinT(i), cs = cosT(i);
        for (let k = 0; k < 4; k++) {
          hx = (s.x - (sn << (12 + k))) | 0; hy = (s.y - (cs << (12 + k))) | 0;
          const h = g.world.findHeightFixed(hx >>> 0, hy >>> 0) | 0;
          if (h > ((((s.z + (s.zv << (2 + k))) | 0) - (1 << (23 + k))) | 0)) {
            hz = (h + (1 << (23 + k))) | 0;
            s.aimCounter = 10; s.aimXVel = 512; hill = true;
            break;
          }
        }
      }
      const away = s.command === COMMAND.ATTACK_RUN_AWAY;
      // the aim point, and where it lies in the ship's own frame
      let ax, ay, az, nx, ny, nz;
      if (hill || away) {
        if (hill) { ax = hx; ay = hy; az = hz; } else { ax = s.aimGotoX; ay = s.aimGotoY; az = s.aimGotoZ; }
        nx = ((s.x - ax) | 0) >> 6; ny = ((s.y - ay) | 0) >> 6; nz = ((az - s.z) | 0) >> 6;
      } else {
        ax = s.gotoX; ay = s.gotoY; az = s.gotoZ;
        const d = dist >> 12;                          // the lead: the product wraps at 32 bits, as in the original
        nx = ((s.x - (ax + (imul(d, t.xv) >> 14))) | 0) >> 6;
        ny = ((s.y - (ay + (imul(d, t.yv) >> 14))) | 0) >> 6;
        nz = ((az + (imul(d, t.zv) >> 14) - s.z) | 0) >> 6;
      }
      SF.oppoRotateNode(nx, ny, nz, s.xr, (FULL - s.yr) & RL, s.zr, n);
      nx = n[0] | 0; ny = n[1] | 0; nz = n[2] | 0;
      const div = Math.abs(-(ny >> 10) - 1) || 1;
      const r = SF.targetFinderFull(s.x, s.y, s.z, ax, ay, az, this._t);
      const xa = SF.rotDelta(r[0] - s.xr), ya = SF.rotDelta(r[1] - s.yr);
      let roll = -xa;                                  // bank into the turn
      if (roll > 256 * 1024) roll -= HALF;
      if (roll < -256 * 1024) roll += HALF;
      roll &= RL;
      const aim = Math.max(Math.abs(xa), Math.abs(ya));

      let q = -trunc(nx / div);                        // yaw
      s.zc = q > -128 && q < 128 ? q : s.zc + clamp(q - s.zc, -128, 128);
      let zd = s.zr - roll;
      if (zd > HALF) zd -= FULL;
      if (zd < -HALF) zd += FULL;
      s.xc = -(zd >> 8);
      if (ny > 0) s.yc += nz > 0 ? 32 : -32;           // the target is behind
      else { q = trunc(nz / div); s.yc = q > -128 && q < 128 ? q : s.yc + clamp(q - s.yc, -128, 128); }
      const lim = s.aimXVel;
      s.xc = clamp(s.xc, -1024, 1024);
      s.yc = clamp(s.yc, -lim, lim);
      s.zc = clamp(s.zc, -lim, lim);

      let max = 2048, min = 0;
      const big = (t.type >> 4) === CLASS.BIG_SHIP;
      if (!away) {
        if (big) {
          // a big ship: break off at 8 cells; the angles and the height of the run stay what they were (sic)
          if (dist < (8 << 24)) this.runAway(s);
          dist = Math.max(0, dist - (6 << 24));
        } else {
          if (dist < (4 << 24)) {
            this.runAway(s);
            s.aimXRot = s.xr; s.aimYRot = s.yr;
            s.aimZRot = (rng.next() & 2047) - 1024;
            const up = s.z > (34 << 24) || s.z < -(34 << 24) ? (rng.next() & 1) === 0 : s.z > 0;
            s.aimGotoZ = (t.z + (up ? 4 << 24 : -(4 << 24))) | 0;
          }
          dist = Math.max(0, dist - (5 << 24));
        }
      }
      if (s.command === COMMAND.ATTACK_RUN_AWAY) {
        s.commandCounter -= 1;
        if (s.commandCounter < 0) s.command = COMMAND.ATTACK;
        if (dist < (4 << 24)) {
          const i = s.xDir >> 10, c = cosT(s.yDir >> 10);
          s.aimGotoX = (t.x - (imul(sinT(i), c) << 3)) | 0;
          s.aimGotoY = (t.y - (imul(cosT(i), c) << 3)) | 0;
          min = 1 << 20;                               // "Floor it"
        } else {
          const i = s.aimXRot >> 10, c = cosT(s.aimYRot >> 10);
          s.aimGotoX = (t.x - (imul(sinT(i), c) << 6)) | 0;
          s.aimGotoY = (t.y - (imul(cosT(i), c) << 6)) | 0;
          s.aimGotoZ = (t.z + (sinT(s.aimYRot >> 10) << 18)) | 0;
          const w = ((s.commandCounter & 63) - 32) << 6;
          s.aimXRot = (s.aimZRot + s.aimXRot + w) & RL;
          s.aimYRot = (s.aimYRot - (w >> 1)) & RL;
          if (s.aimYRot > HALF) s.aimYRot -= FULL;     // tends to level
          s.aimYRot = (s.aimYRot - (s.aimYRot >> 4)) & RL;
          min = dist < (8 << 24) ? (ts >> 4) + ts : ts;
          max = min + 64;
          if (dist > (24 << 24)) s.command = COMMAND.ATTACK;
        }
      }
      if (dist > (32 << 24)) min = 1024 + 256;
      if (min > max) max = min;
      let up;
      if (s.speed > max) up = false;
      else if (s.speed < min) up = true;
      else if (dist > (64 << 24)) up = true;
      else if (dist > (32 << 24)) up = !(s.speed > (ts >> 1));
      else up = !((dist >> 16) - s.speed < 0);
      s.thrustControl = clamp(s.thrustControl + (up ? 128 : -128), 0, 1024);
      // no shot while running away, out of range or off the aim
      if (s.fireRequest !== W.NOTHING) {
        const range = big ? 48 << 24 : 32 << 24, off = big ? 64 << 10 : 32 << 10;
        if (s.command === COMMAND.ATTACK_RUN_AWAY || dist > range || aim > off) s.fireRequest = W.NOTHING;
      }
    }
    runAway(s) {
      s.command = COMMAND.ATTACK_RUN_AWAY;
      s.commandCounter = 128 + (SF.rng.next() & 127);
      s.aimCounter = s.commandCounter;
      s.aimXVel = 1024;
      this.events.push({ type: 'runAway', ship: s });
    }

    // ---- test_prog.c new_flight_path_control (~666-838): fly to goto x / y / z (war_updateship_flightpath sets the points)
    flightPathControl(s) {
      const n = this._n;
      const dist = Math.max(absd(s.x - s.gotoX), absd(s.y - s.gotoY), absd(s.z - s.gotoZ));
      const r = SF.targetFinderFull(s.x, s.y, s.z, s.gotoX, s.gotoY, s.gotoZ, this._t);
      let roll = -SF.rotDelta(r[0] - s.xr);
      if (roll > 256 * 1024) roll -= HALF;
      if (roll < -256 * 1024) roll += HALF;
      this.steer(s, ((s.x - s.gotoX) | 0) >> 6, ((s.y - s.gotoY) | 0) >> 6, ((s.gotoZ - s.z) | 0) >> 6, roll & RL);
      const up = dist > (32 << 24) || !((dist >> 16) - s.speed < 0);
      s.thrustControl = up ? Math.min(s.thrustControl + 128, 1024) : Math.max(s.thrustControl - 128, 0);
      if (s.speed > 1024 + 256) s.thrustControl -= 256;    // (goes below 0 and stays there: no floor on this side, sic)
    }
    // the stick towards a point (dx, dy, dz: its offset >> 6), banked like `roll`: the block that new_flight_path_control
    // (~712-757) and new_formation_control (~978-1032) share word for word
    steer(s, dx, dy, dz, roll) {
      const n = SF.oppoRotateNode(dx, dy, dz, s.xr, (FULL - s.yr) & RL, s.zr, this._n);
      const nx = n[0] | 0, ny = n[1] | 0, nz = n[2] | 0;
      const div = Math.abs(-(ny >> 10) - 1) || 1;
      s.zc = clamp(-trunc(nx / div), -1024, 1024);
      let zd = s.zr - roll;
      if (zd > HALF) zd -= FULL;
      if (zd < -HALF) zd += FULL;
      s.xc = clamp(-(zd >> 8), -1024, 1024);
      s.yc = ny > 0 ? (nz > 0 ? 1024 : -1024) : clamp(trunc(nz / div), -1024, 1024);
    }
    // ---- test_prog.c new_formation_control (~793-1053) behind the leader, sdb.command: another ship or the player; while that
    // is docked its wingmen keep three cells further back. A dead leader keeps
    // its last place: those behind it circle there until something else happens (the original reads the freed slot)
    formationControl(s) {
      const n = this._n, sdb = s.sdb, t = sdb.command = this.g.deref(sdb.command), o = sdb.offset;
      const docked = t === this.g.proxy && this.g.mm.dock.status !== SF.DOCKING.OUT;
      if (s.command === COMMAND.FIXED_FORMATION && sdb.point !== 255) {      // the first frame: straight into its place
        SF.rotateNode(o[0], -(o[1] + (docked ? 4 : 1) * CELL) | 0, o[2], t.xr, t.yr, t.zr, n);
        s.x = (t.x + n[0]) >>> 0; s.y = (t.y + n[1]) >>> 0; s.z = (t.z + n[2]) | 0;
        s.px = s.x; s.py = s.y; s.pz = s.z;            // render: no streak from where the file put it
      }
      s.owner = t;                                     // who_owns_me: it cannot hit its leader
      SF.rotateNode(o[0], -(o[1] + (docked ? 2 : -1) * CELL) | 0, o[2], t.xr, t.yr, t.zr, n);
      s.gotoX = (t.x + n[0]) >>> 0; s.gotoY = (t.y + n[1]) >>> 0; s.gotoZ = (t.z + n[2]) | 0;
      let dist = Math.max(absd(s.x - s.gotoX), absd(s.y - s.gotoY), absd(s.z - s.gotoZ));
      s.aimCounter -= 1;
      if (s.aimCounter < 0) { s.aimGotoX = s.gotoX | 0; s.aimGotoY = s.gotoY | 0; s.aimGotoZ = s.gotoZ; s.aimCounter = 7; }
      s.aimXVel = 1024;
      const r = SF.targetFinderFull(s.x, s.y, s.z, s.gotoX, s.gotoY, s.gotoZ, this._t);
      const aim = Math.max(Math.abs(SF.rotDelta(r[0] - s.xr)), Math.abs(SF.rotDelta(r[1] - s.yr)));
      this.steer(s, ((s.x - s.gotoX - 1024) | 0) >> 6, ((s.y - s.gotoY) | 0) >> 6, ((s.gotoZ - s.z) | 0) >> 6, t.zr);
      dist = Math.max(0, dist - CELL);
      if (dist > (32 << 24)) s.thrustControl = 1024;
      else if ((dist >> 16) - s.speed < 0) s.thrustControl = Math.max(s.thrustControl - 128, 0);
      else s.thrustControl = Math.min(s.thrustControl + 128, 1024);
      if (aim > (16 << 10) || dist > (4 << 24)) s.fireRequest = W.NOTHING;
    }

    // =================================================================================================================
    // ---- Ship_Control.c ship_control (~184-667) for a list entry
    shipControl(s) {
      const g = this.g, world = g.world, sinT = SF.sinT, cosT = SF.cosT, space = g.destr.setId === SF.GRAPHICS_SET.SPACE;
      s.px = s.x; s.py = s.y; s.pz = s.z; s.pxr = s.xr; s.pyr = s.yr; s.pzr = s.zr; s.born = false;
      if (s.hitBy) g.combat.smallShipCollision(s);
      if (s.damage !== 0) this.damaged(s);
      this.commandUpdate(s);
      // turn rates: slower the faster it flies
      let t = 1024 - (s.speed >> 2);
      if (t < 320) t = 320;
      const control = s.perf.control;
      const rate = (c) => imul((c + (imul(c, control) >> 3)) | 0, t) >> 11;
      const xc = rate(s.xc), yc = rate(s.yc), zc = rate(s.zc);
      // friction from steering, gravity, the minimum speed
      t = Math.abs(s.xc) + Math.abs(s.yc) + Math.abs(s.zc);
      s.speed = (s.speed - ((s.speed >> 7) + (imul(s.speed, t) >> 16))) | 0;
      if (!space) s.speed = (s.speed - (sinT(s.yDir >> 10) >> 8)) | 0;
      if (s.speed < 256) {
        s.speed -= s.speed >> 3;
        s.speed += 64;
        if (s.speed > 256) s.speed = 256;
      }
      // the nose: a node ahead of the ship, moved by the controls
      const n = SF.rotateNode((zc << 10) | 0, 1 << 22, (yc << 10) | 0, s.xr, s.yr, s.zr, this._n);
      const a = SF.targetFinderFull(0, 0, 0, n[0] | 0, n[1] | 0, n[2] | 0, this._t), tx = a[0], ty = a[1];
      let d = SF.rotDelta(s.xr - tx) >> 2;
      s.zr = (s.zr + (imul(sinT(s.yr >> 10), d) >> 10)) & RL;
      s.xr = tx; s.yr = ty;
      s.xr = (s.xr - (imul(sinT(s.zr >> 10), cosT(s.yr >> 10)) >> 12)) & RL;
      s.zr = (s.zRoller + s.zr + (xc << 6)) & RL;
      s.zRoller -= s.zRoller >> 2;
      // the direction of flight follows the nose; after a hill bounce it is the nose that follows
      if ((s.damage & HILL_BOUNCE_BIT) !== HILL_BOUNCE_BIT) {
        s.xDir = (s.xDir - (SF.rotDelta(s.xDir - s.xr) >> 1)) & RL;
        s.yDir = (s.yDir - (SF.rotDelta(s.yDir - s.yr) >> 1)) & RL;
      } else {
        d = SF.rotDelta(s.xDir - s.xr);
        s.xDir = (s.xDir - (d >> 6)) & RL; s.xr = (s.xr + (d >> 4)) & RL;
        d = SF.rotDelta(s.yDir - s.yr);
        s.yDir = (s.yDir - (d >> 6)) & RL; s.yr = (s.yr + (d >> 4)) & RL;
      }
      this.setVelocity(s);
      s.x = (s.x + s.xv) >>> 0; s.y = (s.y + s.yv) >>> 0; s.z = (s.z + s.zv) | 0;
      if (!space) this.groundBounce(s);
      // the ram: an object (its own hangar excepted while it takes off) or the ground
      const hit = world.checkCollision(s.x, s.y, s.z);
      if (hit !== 0 && hit !== s.owner) {
        t = Math.abs(s.speed >> 3);
        this.events.push({ type: 'ram', ship: s, grid: hit > 0 ? hit : 0, impact: t, x: s.x, y: s.y, z: s.z });
        if (hit > 0) g.destr.staticExplode(hit, t);
        else world.dig(s.x / P24, s.y / P24, t);
        s.shields = (s.shields - t) | 0;
        s.speed = -s.speed | 0;
        s.xv = -s.xv | 0; s.yv = -s.yv | 0; s.zv = -s.zv | 0;
        s.x = (s.x + (s.xv << 1)) >>> 0; s.y = (s.y + (s.yv << 1)) >>> 0; s.z = (s.z + (s.zv << 1)) | 0;
      }
      if (s.z > (100 << 24) && !space) {               // the ceiling
        if (s.z > (124 << 24)) s.z = 124 << 24;
        s.yr = (s.yr - 8192) & RL;
      }
      if (s.thrustControl > 0) {
        s.speed = (s.speed + (imul(20 + (s.perf.engine << 2), s.thrustControl) >> 10)) | 0;
        if (s.canSee) this.thrusters(s);
      } else if (s.miscCounter > 0) s.miscCounter -= 1;
      if (s.counter > 0) s.counter -= 1;
      if (s.fireRequest !== W.NOTHING && s.counter === 0) this.fire(s);
    }
    setVelocity(s) {
      const xi = s.xDir >> 10, yi = s.yDir >> 10, c = SF.cosT(yi);
      s.xv = -imul(imul(SF.sinT(xi), c) >> 12, s.speed) | 0;
      s.yv = -imul(imul(SF.cosT(xi), c) >> 12, s.speed) | 0;
      s.zv = imul(SF.sinT(yi), s.speed) | 0;
    }
    // ---- check_shippy_collision (~671-791): lift, reflect off the slope, damage, dent
    groundBounce(s) {
      const world = this.g.world, ground = world.findHeightFixed(s.x, s.y) | 0;
      if (ground < s.z) return;
      s.z = (ground + (1 << 18)) | 0;
      const i = s.xr >> 10;
      const ahead = world.findHeightFixed((s.x - (SF.sinT(i) << 11)) >>> 0, (s.y - (SF.cosT(i) << 11)) >>> 0) | 0;
      const h = ((ahead - ground) | 0) >> 10;
      const dir = ((SF.findRotation(-h, 1 << 13) << 1) - s.yDir) & RL, rel = (dir - s.yDir) & RL;
      s.yDir = dir;
      const damage = Math.abs((-imul(SF.cosT(rel >> 10) - 4096, s.speed) | 0) >> 14);
      s.shields = (s.shields - damage) | 0;
      world.dig(s.x / P24, s.y / P24, 1 + (damage >> 6));
      const st = BOUNCE[1 + (damage >> 7)] || [4, 90];
      s.damage = HILL_BOUNCE_BIT + st[0]; s.damageCounter = st[1];
      s.xr = (s.xr + (SF.rotDelta(s.xDir - s.xr) >> 2)) & RL;
      s.yr = (s.yr + (SF.rotDelta(s.yDir - s.yr) >> 2)) & RL;
      s.speed = (s.speed - (s.speed >> 3)) | 0;
      this.setVelocity(s);
      this.events.push({ type: 'bounce', ship: s, impact: damage, x: s.x, y: s.y, z: s.z });
    }
    // ---- Smoke_Control.c fighter_thrusters (~378-418), only for a ship the last picture showed (can_see)
    thrusters(s) {
      const n = (s.rec && s.rec.thrusters && s.rec.thrusters.length) || 0;
      for (let k = 0; k < n; k++) if (s.thrustControl > (SF.rng.next() & 1023)) SF.addSmoke('SMALL_THRUSTER');
      if (s.miscCounter < 31) s.miscCounter += 1;
    }
    // ---- Ship_Command.c small_ship_damaged (~130-240): the wobble of a hit ship, fading from state to state
    damaged(s) {
      const rng = SF.rng;
      s.damageCounter -= 1;
      const half = (c) => { if ((s.damageCounter >> 1) === (c >> 1)) s.damage &= 127; };
      const to = (state, count) => { s.damage = state; s.damageCounter = count; };
      switch (s.damage & 127) {
        case 1:
          this.wobble(s, 1 + (rng.next() & 1));
          if (s.damageCounter <= 0) to(0, 0);
          half(30); break;
        case 2:
          this.wobble(s, 2 + (rng.next() & 1));
          if (s.damageCounter <= 0) { if ((rng.next() & 1) === 0) to(1, 30); else to(0, 0); }
          half(50); break;
        case 3:
          this.wobble(s, 3 + (rng.next() & 3));
          if (s.damageCounter <= 0) { if ((rng.next() & 1) === 0) to(1, 30); else to(2, 50); }
          half(70); break;
        case 4:
          this.wobble(s, 5 + (rng.next() & 3));
          // "make the y direction head down": the first test can never hold (docs/07), y_dir may go below 0
          s.yDir -= 128 * (rng.next() & 1023);
          if (s.damageCounter <= 0) { if ((rng.next() & 1) === 0) to(3, 70); else to(2, 50); }
          half(90); break;
      }
    }
    // small_fighter_damage_wobble (~255-294): the draws in the order the compiler evaluates them (sf_player.js wobble)
    wobble(s, how) {
      const rng = SF.rng;
      if (s.zRoller >= 0) s.zRoller += how * ((rng.next() & 4095) - 512);
      else s.zRoller -= how * ((rng.next() & 4095) - 512);
      s.thrustControl += how * ((rng.next() & 63) - 32);
      s.yr += how * ((rng.next() & 1023) - 512);       // not masked (sic)
      s.xc -= imul(how * (rng.next() & 127), s.xc) >> 10;
      s.yc -= imul(how * (rng.next() & 127), s.yc) >> 10;
      const smoke = (rng.next() & 1) === 0;
      const jz = ((rng.next() & 255) - 128) << 13, jy = ((rng.next() & 255) - 128) << 13, jx = ((rng.next() & 255) - 128) << 13;
      SF.addSmoke(smoke ? 'SMALL_DAMAGE' : 'SMALL_EXPLOSION');
      this.events.push({ type: 'smoke', ship: s, kind: smoke ? 'damage' : 'explosion', x: (s.x + jx + s.xv) >>> 0, y: (s.y + jy + s.yv) >>> 0, z: (s.z + jz + s.zv) | 0 });
    }

    // =================================================================================================================
    // ---- the fire block for a computer ship (Ship_Control.c ~491-666): no ammo, no lock rules
    fire(s) {
      const g = this.g, wing = g.mm && g.mm.wing;
      if (wing && s.sdb && wing.holdsFire(s, s.fireRequest !== W.LASER)) { s.fireRequest = W.NOTHING; return; }      // invented (HOLD FIRE, wingCare)
      switch (s.fireRequest) {
        case W.LASER: this.lasers(s); break;
        case W.ATG: case W.ATA: {
          if (!s.target) break;                        // (never: war_updateship_attack sets the target with the request)
          const m = g.arsenal.addAirToAir(s, s.target);
          this.events.push({ type: 'fire', weapon: W.ATA, ship: s, missile: m, target: s.target });
          break;
        }
        case W.MEGA_BOMB: { const m = g.arsenal.addMegaBomb(s); this.events.push({ type: 'fire', weapon: W.MEGA_BOMB, ship: s, missile: m }); break; }
      }
    }
    // small_fighter_lasers (Laser_Control.c ~402) for a list entry: the record's three fire points, the level of its
    // performance block. 255: bits 5 to 7 of the ship's address, which is &ships[slot].data in the released executable
    // (docs/07 56)
    lasers(s) {
      let level = s.perf.weapons[W.LASER];
      if (level === 255) level = ((0x3b1a8 + 228 * s.slot) >> 5) & 7;
      const pts = (s.rec && s.rec.lasers) || SF.PLAYER_LASER_POINTS, shots = [];
      for (const [k, power] of SF.LASER_LEVELS[level] || []) {
        const p = pts[k] || pts[0], n = SF.rotateNode(p[0], p[1], p[2], s.xr, s.yr, s.zr, this._n);
        const L = this.g.lasers.add((s.x + n[0]) | 0, (s.y + n[1]) | 0, (s.z + n[2]) | 0, s.xv, s.yv, s.zv, s.xr, s.yr, power, s, 0);
        if (L) shots.push({ laser: L, point: k, power });
      }
      s.counter = 2;
      this.events.push({ type: 'fire', weapon: W.LASER, ship: s, shots });
    }

    // ---- collision_update's dead pass: explode_ship (Explosion.c ~106-332, SMALL_SHIP): each of the 5 groups flies off as
    // a section on a 1-in-2 roll, 3 passes of bits over all boxes (velocity 8, LOADS_OF_BITS), the crystals of the
    // record's nodes on the first pass, the score, then control_registerdeath
    explodeShip(s) {
      const g = this.g, D = g.destr, rng = SF.rng, rec = s.rec;
      for (let k = 0; k < 5; k++) if ((rng.next() & 1) === 0) D.addShipExplosionSection(s, 63 & ~(1 << k), k, rec);
      for (let loop = 0; loop <= 2; loop++) D.explodeShipFromCollisionBox(s, 8, SF.SHIP_PTR, SF.EXPLOSION_STYLE.LOADS_OF_BITS, 255, loop, rec, 0);
      const score = D.shipScores[s.type] || 0;
      D.addScore(score);
      this.events.push({ type: 'death', ship: s, x: s.x, y: s.y, z: s.z, score });
      if (g.mm) g.mm.registerDeath(s);
      else { g.ships.remove(s); if (s.sdb && s.sdb.side === 0) this.enemyAirCount += 1; }
    }
  }
  SF.Fighters = Fighters;
})(typeof window !== 'undefined' ? window : globalThis);
