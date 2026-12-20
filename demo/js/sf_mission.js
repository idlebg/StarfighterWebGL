// sf_mission.js — mission mode on the 25 Hz tick (no DOM; loads in node): what a mission adds to the frame of
// sf_game.js. Phase 2 (mission rules) and the part of phase 3 that the first missions need (big ships, docking).
//   SF_Control.c   control_startmission (flags, "just docking"), control_registerdeath (mission ships), control_gameover
//   SF_Status.c    status_updatestatus (STATUS_ZOOMIN, the STATUS_CONTINUE mission checks, MISSIONCOMPLETEDWAIT, the
//                  chain timer, the mission timer), status_groundhit, status_awardmissionbonus (the GROUND_* tags)
//   SF_War.c       war_addmissionships, war_updatemissionships, war_updatemissionship, war_updateship_flightpath,
//                  war_update_attacked_friend / _enemy, war_settoattack, ship_settoflightpoint,
//                  war_update_multipleattackrequests, ship_setmultipletargets
//   Ship_Control.c big_ship_control, update_docking, add_ship (big ships)
//   Collision.s    big_ship_collision_check (check_collision_boxes on the ship's boxes; box type 1 = the docking bay)
//   Explosion.c    explode_ship (BIG_SHIP path)
//   Setup_Tables.c the docking details at mission start
// A free flight (SF.Game without opts.mission) builds none of this: its frame is unchanged.
//
// Not ported yet (phase 3, T-015 / T-014): small ships (fighters, wingmen), vehicles, satellites, and big ships that
// start in attack or formation mode. Their entries of the mission file are left out (`skipped`), marked invented below.
// Fixed point as everywhere in the sim: x / y uint32 (1 << 24 per cell), z int32, angles 20-bit.
(function (root) {
  'use strict';
  const SF = root.SF;
  const W = SF.WEAPON, CLASS = SF.SHIP_CLASS;
  const RL = SF.ROT_LIMIT;
  const absd = (d) => { d |= 0; return d < 0 ? (-d) | 0 : d; };
  const cls = (e) => (e.type >> 4);

  // SF_Mission.h
  const GROUND = { DESTROY: 0, SWEAPONBONUS1: 1, SWEAPONBONUS2: 2, SWEAPONBONUS3: 3, SWEAPONBONUS4: 4, ADDTODEFENCETIME: 5,
    BLOWUPPREVIOUS: 6, NULL: 7, SETSHIPSHIELD: 8, RANDOMAWARD: 9, TOGGLETIMER: 10, FEDNETHIT: 11, HIDDENDESTROY: 12,
    OBJECTJAMSCANNER: 13 };
  SF.GROUND = GROUND;
  // SF_War.h
  const SDB = { MODE_ATTACK: 0, MODE_FLIGHTPATH: 1, MODE_FORMATION: 2, SIDE_ENEMY: 0, SIDE_FRIEND: 1,
    KILL_NULL: 0, KILL_MUSTDIE: 1, KILL_MUSTSURVIVE: 2, KILL_MUSTSURVIVEFLIGHT: 3, KILL_MUSTSTOPFLIGHT: 4,
    INCOMING_RESPOND: 0, INCOMING_IGNORE: 1, INCOMING_KEEPFLIGHTPATH: 2, TYPE_NORMAL: 0, TYPE_PLEB: 1, TYPE_PLAYER: 2,
    TARGETTYPE_NORMAL: 0, TARGETTYPE_MULTIPLE: 1 };
  SF.SDB = SDB;
  const WAR_MFF = 15;                 // __WAR_MFF: friendly fires before a mutiny
  const WAR_TC = 24;                  // __WAR_TC: frames between target re-allocations
  const WAR_SR_LOCAL = 40 << 24;      // __WAR_SR_LOCAL: search distance on every axis
  // Misc_Struct.h docking_struct.status
  const DOCKING = { OUT: 0, ENTER: 1, EXIT: 2, FIXED: 3 };
  SF.DOCKING = DOCKING;
  const MOTHER_SHIP = (2 << 4) + 1;   // Ship_Struct.h
  SF.MOTHER_SHIP = MOTHER_SHIP;
  // Ship_Control.h big ship command_override
  const BIG_CMD = { NORMAL: 0, ROTATE_Z: 1, ROTATE_X: 2, STATIC: 3, STATIC_FREE: 4 };
  const WEAPON_LAUNCH_SHIP = 12;
  const LASER_POWER_6 = 6;            // Laser_Control.h
  // status_awardmissionbonus random_awards[8]: weapon, its name, how many
  const RANDOM_AWARDS = [[W.LASER, 'LASER', 1], [W.ATG, 'ATG', 5], [W.ATA, 'ATA', 5], [W.MEGA_BOMB, 'MEGABOMB', 5],
    [W.BEAM_LASER, 'BEAM LASER', 25], [W.MULTI_MISSILE, 'MULTI MISSILE', 5], [W.MINE, 'MINES', 5], [W.ECM, 'ECM', 5]];

  // ---- a mission of demo/data/missions.js by its id ('T/1'): the record SF.Game flies in mission mode. The game
  // copies everything it changes (ground list, timers, the ships' data blocks), so the data stays as exported.
  SF.missionById = function (id) {
    const D = root.SF_MISSIONS;
    return (D && D.missions.find((m) => m.id === id)) || null;
  };
  // what a mission needs that the demo cannot fly yet (the menu offers a mission only when this is empty)
  SF.missionNeeds = function (m) {
    const out = [];
    if (!m) return ['data'];
    if (/^space$/i.test(m.planet)) out.push('space');
    let small = 0, big = 0, cars = 0, sats = 0;
    for (const s of m.ships || []) {
      const c = s.type >> 4;
      if (c === CLASS.SMALL_SHIP && s.side === SDB.SIDE_ENEMY) small++;
      else if (c === CLASS.BIG_SHIP && (s.mode !== SDB.MODE_FLIGHTPATH || s.side === SDB.SIDE_ENEMY)) big++;
      else if (c === CLASS.SATELLITE) sats++;
      else if (c === CLASS.CAR && (s.kill !== SDB.KILL_NULL || s.side === SDB.SIDE_ENEMY)) cars++;
    }
    if (small || m.hangarCapacity > 0) out.push('fighters');
    if (big) out.push('big ships');
    if (sats) out.push('satellites');
    if (cars) out.push('vehicles');
    return out;
  };
  // performance_data of the mission file -> the block SF.Ship flies with (special_setup: mission.performances[0])
  SF.missionPerformance = function (p) {
    return { engine: p.engine, control: p.control, shields: p.shields, weapons: p.weapons.slice() };
  };

  class Mission {
    constructor(game, data) {
      this.g = game; this.data = data;
      this.events = [];                                 // { type, ... } for the HUD / FX / front end
      // control_startmission: the mission flags and counters
      this.flagAllShipDead = 0; this.flagDefendLand = 0; this.flagWaitingToDock = 0; this.flagAllGroundDead = 0;
      this.friendlyFire = 0; this.enemyAirCount = 0; this.enemyGroundCount = 0;
      // the mission's own copies of what the game changes in `mission`
      this.timer = data.missionTimer | 0;               // mission.mission_timer (0 = none; counts every 32 frames)
      this.hitsAllowed = data.hitsAllowed | 0;
      this.scannerBust = data.scannerBust | 0;
      this.chainNext = 0; this.chainTimer = 0;          // status.chain_next / chain_timer (GROUND_BLOWUPPREVIOUS)
      this.displayLives = 0;                            // status.display_lives
      this.docked = null;                               // status.docked: the ship the player is docked in
      this.dock = { thisFrame: 0, ship: null, counter: 0, status: DOCKING.OUT };   // docking_struct docked
      this.entries = [];                                // the mission's ships by ship_special index (null: left out)
      this.skipped = [];                                // invented: indices of the entries that are not ported
      this.cockpitEnemyBig = 0;
      this._tf = [0, 0, 0]; this._nd = [0, 0, 0];
    }
    msg(text, kind) { this.events.push({ type: 'message', text, kind: kind || 'big' }); }

    // ---- war_addmissionships (SF_War.c ~149-236), the special ships; the player's add_ship came first (SF.Game).
    // Runs before setup_tables: each add_ship draws aim_counter = arm_random() & 7. The entries join the ships list
    // in link() once the player's record is in it, in the same order.
    createShips() {
      const D = this.data, list = D.ships || [];
      for (let k = 0; k < list.length; k++) {
        const src = list[k], type = src.type, tclass = type >> 4, inst = type & 15;
        // invented: only big ships on a flight path are ported; fighters, wingmen, vehicles, satellites and big
        // ships in attack / formation mode are left out of the mission (phase 3), with their kill counters
        if (tclass !== CLASS.BIG_SHIP || src.mode !== SDB.MODE_FLIGHTPATH || !(D.paths && D.paths[src.init])) {
          this.entries.push(null); this.skipped.push(k);
          continue;
        }
        switch (src.kill) {
          case SDB.KILL_MUSTDIE: case SDB.KILL_MUSTSTOPFLIGHT: this.flagAllShipDead += 1; break;
          case SDB.KILL_MUSTSURVIVEFLIGHT: this.flagDefendLand += 1; break;
        }
        // BIG_SHIP: multiple targets, keeps its flight path under fire, performance block 5 + instance
        const perf = D.performances[5 + inst] || null;
        const sdb = {
          mode: src.mode, alive: 1, side: src.side, kill: src.kill, point: src.point, override: src.override,
          formation: 0, fire: SDB.INCOMING_KEEPFLIGHTPATH, dist: src.dist, pilot: src.pilot, cloak: src.cloak,
          bombs: src.bombs, bombTimer: src.bombTimer, sdbType: src.sdbType | 0, targetType: SDB.TARGETTYPE_MULTIPLE,
          targetCounter: src.targetCounter | 0, maxCanLaunch: perf ? perf.weapons[WEAPON_LAUNCH_SHIP] : 0,
          ship: null, command: null, index: k,
        };
        const e = this.addShip((src.start[0] << 24) >>> 0, (src.start[1] << 24) >>> 0, src.start[2] << 24, src.dir << 17, type, sdb, perf);
        sdb.ship = e;
        if (D.startingDocked === 1 && e.type === MOTHER_SHIP) this.docked = e;
        this.entries.push(e);
      }
      // now initialise them by control mode: SDB_MODE_FLIGHTPATH -> the path in command_address, the first point
      for (const e of this.entries) {
        if (!e) continue;
        e.sdb.formation = 0;
        e.sdb.command = D.paths[list[e.sdb.index].init];
        this.setToFlightPoint(e, e.sdb);
      }
    }
    // add_ship (Ship_Control.c ~1606) for a big ship: the memset-0 ship_stack, then its start values
    addShip(x, y, z, xr, type, sdb, perf) {
      const e = {
        kind: 'big', type, x: x >>> 0, y: y >>> 0, z: z | 0, xr: xr & RL, yr: 0, zr: 0,
        xv: 0, yv: 0, zv: 0, speed: 0, xc: 0, yc: 0, thrustControl: 1024,
        perf, sdb, canSee: false, zRoller: 0, miscCounter: 0, damage: 0, damageCounter: 0,
        shields: perf ? perf.shields << 5 : 100,
        owner: null, hitBy: 0, whoHit: -1, fireRequest: W.NOTHING, lastFireRequest: -1,
        collisionSize: 1 << 26,                         // BIG_SHIP / CAR
        target: null, target2: null, target3: null, gotoX: 0, gotoY: 0, gotoZ: 0, counter: 0,
        rec: (this.g.gfx && this.g.gfx.ships[String(type)]) || null,
        px: x >>> 0, py: y >>> 0, pz: z | 0, pxr: xr & RL, pyr: 0, pzr: 0, born: true,
      };
      e.owner = e;                                      // who_owns_me = the ship itself
      e.aimCounter = SF.rng.next() & 7;                 // ship->aim_counter = arm_random() & 7
      return e;
    }
    // the entries join the ships list (armlink_sorttolist by x_pos), the player's special data block, the docking
    // details of setup_tables (Setup_Tables.c ~105-119)
    link() {
      const g = this.g;
      for (const e of this.entries) if (e) g.ships.add(e, e.x | 0);
      g.proxy.sdb = { alive: 1, side: SDB.SIDE_FRIEND, sdbType: SDB.TYPE_PLAYER, fire: SDB.INCOMING_IGNORE, formation: 0, pilot: 0, ship: g.proxy };
      // control_startmission: total up the ground objects to destroy (hidden and normal)
      this.flagAllGroundDead = 0;
      for (const o of g.groundList) if (o[2] === GROUND.DESTROY || o[2] === GROUND.HIDDENDESTROY) this.flagAllGroundDead += 1;
      // "Just Docking ???"
      if (this.flagAllGroundDead === 0 && this.flagAllShipDead === 0 && this.flagDefendLand === 0) this.flagWaitingToDock = 1;
      const d = this.dock;
      if (this.data.startingDocked === 0) { d.thisFrame = 0; d.ship = null; d.counter = 0; d.status = DOCKING.OUT; }
      else { d.thisFrame = 1; d.ship = this.docked; d.counter = 0; d.status = DOCKING.FIXED; }
    }
    // the mothership of this mission (the tactical map and the HUD point at it), or null
    mother() { for (const e of this.entries) if (e && e.alive && e.type === MOTHER_SHIP) return e; return null; }

    // =================================================================================================================
    // status
    // ---- SF_Status.c status_groundhit: an object of the map was destroyed at height cell (xpos, ypos)
    groundHit(xpos, ypos) {
      const L = this.g.groundList;
      this.enemyGroundCount += 1;
      for (let k = 0; k < L.length; k++) {
        const o = L[k], type = o[2];
        if (type === GROUND.NULL) continue;
        if (o[0] === xpos && o[1] === ypos) {
          o[2] = GROUND.NULL;
          this.awardMissionBonus(type, o[3], k, 0, xpos, ypos);
        }
      }
    }
    // ---- status_awardmissionbonus(object_type, object_var, object_loop, check_type (0 = ground object), gridx, gridy)
    awardMissionBonus(type, v, loop, checkType, gridx, gridy) {
      const g = this.g, sh = g.ship, P = sh.normalPerf || sh.perf;      // player_performance
      const gridpos = (gridx + gridy) >> 1;
      // ground objects and ships
      switch (type) {
        case GROUND.SWEAPONBONUS1: P.weapons[W.MEGA_BOMB] += v; this.msg('MEGABOMBS COLLECTED', 'award'); break;
        case GROUND.SWEAPONBONUS2: P.weapons[W.BEAM_LASER] += v; this.msg('BEAM LASERS COLLECTED', 'award'); break;
        case GROUND.SWEAPONBONUS3: P.weapons[W.MULTI_MISSILE] += v; this.msg('MULTIMISSILE COLLECTED', 'award'); break;
        case GROUND.SWEAPONBONUS4: P.weapons[W.MINE] += v; this.msg('MINES COLLECTED', 'award'); break;
        case GROUND.ADDTODEFENCETIME:
          if (v === 255) { g.combat.defenceTimer = 0; this.msg('DEFENCES ACTIVE !', 'warn'); }
          else { g.combat.defenceTimer += v * 10; this.msg('ENEMY DEFENCES DOWN', 'award'); }
          break;
        case GROUND.SETSHIPSHIELD:
          for (const s of g.ships.items) if (s.alive && s.type === v) s.shields = 256;
          // falls through (no break in the original, sic): the mission timer is toggled with the same value
        case GROUND.TOGGLETIMER:                        // eslint-disable-line no-fallthrough
          if (this.timer === 0) this.timer = v; else this.timer = 0;
          this.events.push({ type: 'timer', timer: this.timer });       // message_addtimer
          break;
      }
      if (checkType !== 0) return;
      // ground objects only
      switch (type) {
        case GROUND.DESTROY:
          this.msg('MISSION TARGET DESTROYED', 'target');
          this.flagAllGroundDead -= 1;
          break;
        case GROUND.HIDDENDESTROY:
          this.msg('SECRET MISSION TARGET DESTROYED', 'target');
          this.flagAllGroundDead -= 1;
          break;
        case GROUND.BLOWUPPREVIOUS:
          if (loop > 0) { this.chainNext = loop - 1; this.chainTimer = (v << 1) & 255; }   // (a char in the status block)
          break;
        case GROUND.OBJECTJAMSCANNER:
          if (this.scannerBust === 1) { this.scannerBust = 0; this.msg('SCANNERS ARE FREE', 'award'); }
          break;
        case GROUND.RANDOMAWARD:
          if ((gridpos & 1) === 1) { const a = RANDOM_AWARDS[gridpos & 7]; g.bonus.bonusWeapon(a[0], a[1], a[2]); }
          else g.bonus.startCrystalAdder(gridx >> 1, gridy >> 1);
          break;
        case GROUND.FEDNETHIT:
          if (this.hitsAllowed > 0) { this.msg('STRATEGIC TARGET DESTROYED', 'warn'); this.hitsAllowed -= 1; }
          else { this.msg('STRATEGIC COMMAND OVERRUN', 'warn'); g.combat.register('gameoverwait', 32, 1); this.events.push({ type: 'failed', why: 'STRATEGIC COMMAND OVERRUN' }); }
          break;
      }
    }
    // ---- status_updatestatus, "CHAIN REACTION ?" (before the clocks): the previous entry of the ground list blows up
    chainUpdate() {
      if (this.displayLives > 0) this.displayLives -= 1;
      if (this.chainTimer > 0 && --this.chainTimer === 0) {
        const o = this.g.groundList[this.chainNext];
        if (o) this.g.destr.staticExplode((o[0] >> 1) + ((o[1] >> 1) << 7), 256);
      }
    }
    // ---- status_updatestatus, the 32-frame clock: the mission timer (before the megaship timer)
    clock2Update() {
      if (this.timer > 0) {
        if (--this.timer <= 0) {
          this.msg('YOU HAVE RUN OUT OF TIME', 'warn');
          this.g.combat.gameOver('YOU HAVE RUN OUT OF TIME');
        }
        this.events.push({ type: 'timer', timer: this.timer });
      }
    }
    // ---- status_updatestatus, STATUS_CONTINUE: docked while waiting to dock, or everything done
    continueUpdate() {
      const C = this.g.combat;
      if (this.flagWaitingToDock === 1 && this.docked !== null) {
        this.msg('DOCKING SUCCESSFUL', 'big');
        this.msg('MISSION COMPLETED', 'done');
        C.register('missioncompletedwait', 64, 1);
      }
      if (this.flagAllGroundDead === 0 && this.flagAllShipDead === 0 && this.flagDefendLand === 0) {
        if (this.flagWaitingToDock === 0) {
          this.msg('MISSION COMPLETED', 'done');
          if (this.data.dockToFinish === 1) {
            if (this.docked === null) this.msg('RETURN TO MOTHERSHIP', 'order');
            this.flagWaitingToDock = 1;
          } else C.register('missioncompletedwait', 64, 1);
        }
      }
      // docked: the mothership is a friend again
      if (this.docked !== null) this.docked.sdb.side = SDB.SIDE_FRIEND;
    }

    // =================================================================================================================
    // the war: the mission's ships every frame, first thing in collision_update
    // ---- war_updatemissionships (SF_War.c ~274-351) for the ships with a mission data block, in list order
    warUpdate() {
      const g = this.g;
      this.cockpitEnemyBig = 0;
      for (const s of g.ships.items) {
        if (!s.alive || s.kind !== 'big') continue;
        const sdb = s.sdb;
        if (sdb.alive !== 1) continue;
        s.lastFireRequest = s.fireRequest;               // copy over, then clear the fire request
        s.fireRequest = W.NOTHING;
        this.updateMissionShip(s, sdb);
        if (sdb.targetType === SDB.TARGETTYPE_MULTIPLE) this.multipleAttackRequests(s, sdb);
        // friends regenerate 1 shield every 4th tick of the slow clock
        if (sdb.side === SDB.SIDE_FRIEND && (g.bonus.clock2 & 3) === 3 && s.shields < (s.perf.shields << 5) && s.shields > 0) s.shields += 1;
      }
    }
    // who fired: who_hit_me as a ship entry (the player's lasers carry SF.PLAYER_REF), or null (nothing, a ground gun)
    firee(w) {
      if (w === -1 || w === 0 || w == null) return null;
      if (typeof w === 'number') return w === SF.PLAYER_REF ? this.g.proxy : null;     // grid refs are <= 16384
      return w;
    }
    // ---- war_updatemissionship
    updateMissionShip(ship, sdb) {
      const by = this.firee(ship.whoHit);
      if (by && sdb.fire !== SDB.INCOMING_IGNORE) {
        if (sdb.side === SDB.SIDE_FRIEND) this.attackedFriend(ship, sdb, by);
        else this.attackedEnemy(ship, sdb, by);
      }
      // (SDB_MODE_ATTACK and SDB_MODE_FORMATION: phase 3; a big ship that was sent to attack has no update)
      if (sdb.mode === SDB.MODE_FLIGHTPATH) this.updateFlightpath(ship, sdb);
    }
    // ---- war_update_attacked_friend (SF_War.c ~663): a friendly ship was fired upon
    attackedFriend(ship, sdb, by) {
      const g = this.g, fs = by.sdb;
      if (!fs) return;                                  // "HUTCH BIFF CHECK": the firer has no data block
      if (sdb.override === BIG_CMD.STATIC_FREE) sdb.override = BIG_CMD.NORMAL;
      if (by === g.proxy) {
        if (++this.friendlyFire > WAR_MFF && (SF.rng.next() & 3) === 0) {
          this.setToAttack(ship, g.proxy);
          sdb.side = SDB.SIDE_ENEMY;
          this.msg('REQUEST TERMINATION OF LEADER', 'warn');
          this.events.push({ type: 'mutiny', ship });
        } else this.msg('WARNING ! FRIENDLY FIRE !', 'warn');
      }
      if (fs.side !== SDB.SIDE_ENEMY) return;           // a friend firing on a friend: nothing more
      if (ship.type === MOTHER_SHIP) this.msg(ship.shields <= 64 ? 'WARNING ! MOTHERSHIP SHIELDS LOW' : 'WARNING ! MOTHERSHIP UNDER ATTACK', 'warn');
      if (ship.shields <= 32) this.msg('MAYDAY! MAYDAY! REQUEST ASSISTANCE', 'warn');
      if (sdb.formation === 0) this.setToAttack(ship, by);
      // (in formation with the player: wingmen, phase 3)
    }
    // ---- war_update_attacked_enemy (SF_War.c ~777)
    attackedEnemy(ship, sdb, by) {
      const fs = by.sdb;
      if (!fs) return;
      if (sdb.override === BIG_CMD.STATIC_FREE) sdb.override = BIG_CMD.NORMAL;
      if (fs.side === SDB.SIDE_FRIEND) this.setToAttack(ship, by);
    }
    // ---- war_settoattack: never for a ship that keeps its flight path
    setToAttack(ship, target) {
      const sdb = ship.sdb;
      if (sdb.mode === SDB.MODE_FLIGHTPATH && sdb.fire === SDB.INCOMING_KEEPFLIGHTPATH) return 0;
      sdb.command = target; sdb.mode = SDB.MODE_ATTACK;
      ship.target = target;
      if (target === this.g.proxy) this.msg('ENEMY RADAR LOCK DETECTED', 'warn');
      return 1;
    }
    // ---- ship_settoflightpoint: goto x / y / z from the current point of the path
    setToFlightPoint(ship, sdb) {
      const p = sdb.command[sdb.point];
      ship.gotoX = (p[0] << 24) >>> 0; ship.gotoY = (p[1] << 24) >>> 0; ship.gotoZ = p[2] << 24;
      if (p[3] > 0) { sdb.bombs = p[3]; sdb.bombTimer = 0; }      // start dropping bombs from here
    }
    // ---- war_updateship_flightpath (SF_War.c ~558-656)
    updateFlightpath(ship, sdb) {
      if (sdb.side === SDB.SIDE_ENEMY) this.cockpitEnemyBig += 1;
      // (distance_check with the player: joins the formation or attacks; wingmen and fighters, phase 3)
      if (sdb.bombs > 0) {
        const t = sdb.bombTimer; sdb.bombTimer = (t - 1) & 255;
        if (t === 0) { sdb.bombTimer = 15; sdb.bombs -= 1; ship.fireRequest = W.MEGA_BOMB; }
      }
      // within 4 quarter cells of the point on every axis (vehicles skip the z test)
      if (absd(((ship.gotoX - ship.x) | 0) >> 22) > 4) return;
      if (absd(((ship.gotoY - ship.y) | 0) >> 22) > 4) return;
      if (cls(ship) !== CLASS.CAR && absd(((ship.gotoZ - ship.z) | 0) >> 22) > 4) return;
      if (++sdb.point >= sdb.command.length) {
        if (sdb.kill === SDB.KILL_MUSTSTOPFLIGHT) { this.msg('ENEMY VESSEL HAS LANDED', 'warn'); this.g.combat.gameOver('ENEMY VESSEL HAS LANDED'); }
        if (sdb.kill === SDB.KILL_MUSTSURVIVEFLIGHT) { this.msg('FRIENDLY VESSEL HAS LANDED', 'award'); sdb.kill = SDB.KILL_NULL; this.flagDefendLand -= 1; }
        sdb.point = 0;
      }
      this.setToFlightPoint(ship, sdb);
    }
    // ---- war_update_multipleattackrequests (SF_War.c ~921): big ships pick up to three targets every 24 frames
    // (the counter starts at the mission file's value) and roll once a frame for laser / missile / launch
    multipleAttackRequests(ship, sdb) {
      const was = sdb.targetCounter; sdb.targetCounter = (was - 1) & 255;
      if (was === 0) { sdb.targetCounter = WAR_TC; this.setMultipleTargets(ship, WAR_SR_LOCAL, sdb.side); }
      if (ship.target == null) return;
      const r = SF.rng.next() & 4095, p = ship.perf;
      if (r < p.laserRate) ship.fireRequest = W.LASER;
      if (r < p.missileRate) ship.fireRequest = W.ATA;
      if (sdb.side === SDB.SIDE_ENEMY && r < p.launchRate) ship.fireRequest = WEAPON_LAUNCH_SHIP;
    }
    // ---- ship_setmultipletargets (SF_War.c ~973): ships of the other side with a data block, alive, within `maxd`
    // on every axis. The distance table is never updated (sic), so the result is the LAST three qualifiers in list
    // order, latest first (as SF.Combat.setMultipleTargets does for the player). No rng.
    setMultipleTargets(me, maxd, side) {
      const t = [null, null, null];
      for (const s of this.g.ships.items) {
        const sdb = s.alive && s.sdb;
        if (!sdb || sdb.alive !== 1 || sdb.side === side) continue;
        if (!(absd(s.x - me.x) < maxd && absd(s.y - me.y) < maxd && absd(s.z - me.z) < maxd)) continue;
        t[2] = t[1]; t[1] = t[0]; t[0] = s;
      }
      me.target = t[0]; me.target2 = t[1]; me.target3 = t[2];
      return t[0] != null ? 1 : 0;
    }

    // =================================================================================================================
    // ---- big_ship_control (Ship_Control.c ~1132-1594), in the ships pass of update_frame
    bigShipControl(ship) {
      const g = this.g, sdb = ship.sdb, sinT = SF.sinT, cosT = SF.cosT, rec = ship.rec || {};
      ship.px = ship.x; ship.py = ship.y; ship.pz = ship.z; ship.pxr = ship.xr; ship.pyr = ship.yr; ship.pzr = ship.zr; ship.born = false;
      switch (sdb.override) {
        case BIG_CMD.NORMAL: {
          const t = SF.targetFinderFull(ship.x, ship.y, ship.z, ship.gotoX, ship.gotoY, ship.gotoZ, this._tf);
          // the relative rotation to the aim, limited, added to the rates of turn, which centre themselves
          let xa = SF.rotDelta(t[0] - ship.xr), ya = SF.rotDelta(t[1] - ship.yr);
          if (xa > 64 * 1024) xa = 64 * 1024; if (ya > 64 * 1024) ya = 64 * 1024;
          if (xa < -64 * 1024) xa = -64 * 1024; if (ya < -64 * 1024) ya = -64 * 1024;
          ship.xc += xa >> 2; ship.yc += ya >> 2;
          ship.xc -= ship.xc >> 4; ship.yc -= ship.yc >> 4;
          ship.xr = (ship.xr + (ship.xc >> 6)) & RL;
          ship.yr = (ship.yr + (ship.yc >> 6)) & RL;
          ship.zr = ((-ship.xc) >> 2) & RL;             // "roll abit based on x rate of change - just for effect"
          ship.speed = 640;
          const xr = ship.xr >> 10, yr = ship.yr >> 10;
          ship.xv = -Math.imul((sinT(xr) * cosT(yr)) >> 12, ship.speed) | 0;
          ship.yv = -Math.imul((cosT(xr) * cosT(yr)) >> 12, ship.speed) | 0;
          ship.zv = Math.imul(sinT(yr), ship.speed) | 0;
          ship.x = (ship.x + ship.xv) >>> 0; ship.y = (ship.y + ship.yv) >>> 0; ship.z = (ship.z + ship.zv) | 0;
          break;
        }
        case BIG_CMD.ROTATE_Z: ship.zr = (ship.zr + 8 * 1024) & RL; ship.speed = 0; ship.xv = ship.yv = ship.zv = 0; break;
        case BIG_CMD.ROTATE_X: ship.xr = (ship.xr + 8 * 1024) & RL; ship.speed = 0; ship.xv = ship.yv = ship.zv = 0; break;
        case BIG_CMD.STATIC: ship.speed = 0; ship.xv = ship.yv = ship.zv = 0; break;
        // (BIG_SHIP_COMMAND_STATIC_FREE has no case: the ship keeps what it has)
      }
      // thrusters (always on) and damage smoke, only while the ship is drawn (can_see, the lock pass)
      if (ship.canSee && sdb.override !== BIG_CMD.STATIC) {
        if (ship.type !== ((CLASS.BIG_SHIP << 4) + 2)) {
          for (let k = 0, n = (rec.thrusters || []).length; k < n; k++) SF.addSmoke('BIG_THRUSTER');
        }
        if (ship.shields < 128) {
          for (const p of rec.smoke || []) { SF.addSmoke('BIG_DAMAGE'); this.events.push({ type: 'bigSmoke', ship, p }); }
        }
      }
      const nd = this._nd;
      // lasers: every gun point fires at the nearest of the three targets; power ground_laser_type + gun index
      if (ship.fireRequest === W.LASER && ship.counter === 0 && ship.target != null) {
        const pts = rec.lasers || [], shots = [];
        for (let k = 0; k < pts.length; k++) {
          let type = g.combat.groundLaserType + k;
          if (type >= LASER_POWER_6) type = LASER_POWER_6;
          SF.rotateNode(pts[k][0], pts[k][1], pts[k][2], ship.xr, ship.yr, ship.zr, nd);
          const gx = (ship.x + nd[0]) >>> 0, gy = (ship.y + nd[1]) >>> 0, gz = (ship.z + nd[2]) | 0;
          const far = (t) => Math.max(absd(t.x - gx), absd(t.y - gy), absd(t.z - gz));
          let tgt = ship.target, dist = far(tgt);
          if (ship.target2 != null) { const d = far(ship.target2); if (d < dist) { dist = d; tgt = ship.target2; } }
          if (ship.target3 != null) { if (far(ship.target3) < dist) tgt = ship.target3; }
          const L = SF.aimLaser(g.lasers, gx, gy, gz, tgt.x, tgt.y, tgt.z, ship.xv, ship.yv, ship.zv, tgt.xv, tgt.yv, tgt.zv, type, ship);
          shots.push({ x: gx, y: gy, z: gz, laser: L });
        }
        if (pts.length) this.events.push({ type: 'bigFire', ship, shots });      // make_sound(LASER_SOUND)
        ship.counter = 2;
      }
      // missiles: a SAM from every launch point at the first target
      if (ship.fireRequest === W.ATA && ship.counter === 0 && ship.target != null) {
        const pts = rec.missiles;
        if (pts) {
          for (const p of pts) {
            SF.rotateNode(p[0], p[1], p[2], ship.xr, ship.yr, ship.zr, nd);
            g.arsenal.addSam((ship.x + nd[0]) >>> 0, (ship.y + nd[1]) >>> 0, (ship.z + nd[2]) | 0, ship.target, ship);
          }
          if (ship.target === g.proxy) this.msg('WARNING ! INCOMING A.T.A.M', 'warn');
          ship.counter = 4;
        }
      }
      // a bomber's mega bomb (flight-path points with a command)
      if (ship.fireRequest === W.MEGA_BOMB) {
        g.arsenal.addMegaBomb({ entry: ship, x: ship.x, y: ship.y, z: ship.z, xr: ship.xr, yr: ship.yr, zr: ship.zr, xv: ship.xv, yv: ship.yv, zv: ship.zv, counter: 0 });
      }
      // (WEAPON_LAUNCH_SHIP: an enemy big ship launches a fighter. invented: no fighters yet, nothing happens)
      if (ship.counter > 0) ship.counter -= 1;
    }

    // ---- Collision.s big_ship_collision_check(big, small): the small ship's position in the big ship's box frame
    // (oppo_rotate_node_from_c with the y rotation reversed), then check_collision_boxes on the ship's boxes.
    // Returns 0 = miss, else the box type + 1: 1 = hull, 2 = the docking bay
    bigShipCollisionCheck(big, small) {
      const v = this._v || (this._v = [0, 0, 0]);
      v[0] = ((big.x - small.x) | 0) >> 12; v[1] = ((big.y - small.y) | 0) >> 12; v[2] = ((small.z - big.z) | 0) >> 12;
      SF.rotX(v, big.xr >> 10);
      SF.rotY(v, ((1 << 20) - big.yr) >> 10);
      SF.rotZ(v, 1024 - (big.zr >> 10));
      const rx = v[0] * 4096, ry = -(v[1] * 4096), rz = v[2] * 4096;
      const boxes = (big.rec && big.rec.boxes) || [];
      for (const b of boxes) {
        const x1 = b[4], y1 = b[5], z1 = b[6];
        // cmp x,x1 / cmpgt y,y1 / cmpgt z,z1 / blt fail: an equal earlier coordinate skips the later tests
        const lower = rx === x1 || (rx > x1 && (ry === y1 || (ry > y1 && rz >= z1)));
        if (lower && rx < b[7] && ry < b[8] && rz < b[9]) return b[0] + 1;
      }
      return 0;
    }

    // ---- small_ship_collision's BIG_SHIP branch for the player (Collision_Update.c ~381-434): returns true when
    // the pair collided. `ship` is the player's record, `o` the big ship armcol paired it with.
    playerHitsBig(ship, o) {
      const g = this.g, d = this.dock;
      const cc = this.bigShipCollisionCheck(o, ship);
      // in the docking bay of a ship that is not an enemy
      if (cc === 2 && o.sdb.side !== SDB.SIDE_ENEMY) { d.thisFrame = 1; d.ship = o; }
      if (cc !== 0) {
        ship.speed = -ship.speed;
        if (o.sdb.side === SDB.SIDE_ENEMY || (d.status === DOCKING.OUT && d.thisFrame !== 1)) {
          ship.whoHit = o;
          let t = ship.speed < 0 ? -(ship.speed >> 4) : ship.speed >> 4;
          ship.shields -= t; o.shields -= t;
          if ((SF.rng.next() & 3) === 0) SF.downgradeShip(g.ship, (t - 16) >> 4);
          g.combat.events.push({ type: 'thud', ship, o });
          this.events.push({ type: 'bigBump', ship: o, damage: t });
        }
      }
      return cc !== 0;
    }

    // ---- ship_control's docking branch for the player (Ship_Control.c ~216-224): true = the frame was the docking's
    playerDocking() {
      const d = this.dock;
      if (!(d.thisFrame === 1 || d.status !== DOCKING.OUT)) return false;
      this.updateDocking();
      return true;
    }
    // ---- update_docking (Ship_Control.c ~27-181). ship = the player's record (fixed point view of SF.Ship)
    updateDocking() {
      const g = this.g, d = this.dock, ship = g.proxy, sh = g.ship, mother = d.ship;
      // the player's centre sits 1/8 cell ahead of and above the bay floor
      const nd = mother ? SF.rotateNode(0, 1 << 21, 1 << 21, mother.xr, mother.yr, mother.zr, this._nd) : this._nd;
      if (d.status === DOCKING.OUT) {                   // just entered the docking bay
        d.counter = 16; d.status = DOCKING.ENTER;
        this.events.push({ type: 'dock', state: 'enter', ship: mother });
        return;
      }
      // is the mother ship still here and alive
      if (!mother || !mother.alive || cls(mother) !== CLASS.BIG_SHIP || mother.shields <= 0) { d.status = DOCKING.OUT; d.counter = 0; }
      switch (d.status) {
        case DOCKING.ENTER: {
          this.docked = mother;                         // status.docked
          const xr = SF.rotDelta(sh.x_rot - mother.xr), yr = SF.rotDelta(sh.y_rot - mother.yr), zr = SF.rotDelta(sh.z_rot - mother.zr);
          const xp = (ship.x - ((mother.x + nd[0]) | 0)) | 0, yp = (ship.y - ((mother.y + nd[1]) | 0)) | 0, zp = (ship.z - ((mother.z + nd[2]) | 0)) | 0;
          const c = 16 - d.counter;
          ship.x = (ship.x - (Math.imul(c, xp) >> 4) + sh.x_vel) >>> 0;
          ship.y = (ship.y - (Math.imul(c, yp) >> 4) + sh.y_vel) >>> 0;
          ship.z = (ship.z - (Math.imul(c, zp) >> 4) + sh.z_vel) | 0;
          sh.x_vel -= sh.x_vel >> 4; sh.y_vel -= sh.y_vel >> 4; sh.z_vel -= sh.z_vel >> 4;
          sh.x_rot = (sh.x_rot - (Math.imul(c, xr) >> 4)) & RL;
          sh.y_rot = (sh.y_rot - (Math.imul(c, yr) >> 4)) & RL;
          sh.z_rot = (sh.z_rot - (Math.imul(c, zr) >> 4)) & RL;
          if (d.counter <= 0) { d.counter = 0; d.status = DOCKING.FIXED; this.events.push({ type: 'dock', state: 'fixed', ship: mother }); }
          break;
        }
        case DOCKING.EXIT: {
          if (d.counter >= 16) { d.counter = 0; d.status = DOCKING.OUT; this.docked = null; this.events.push({ type: 'dock', state: 'out', ship: mother }); }
          d.counter += 2;
          sh.x_dir = mother.xr; sh.y_dir = mother.yr;
          sh.speed -= 8;
          const xd = sh.x_dir >> 10, yd = sh.y_dir >> 10;
          sh.x_vel = -(((SF.sinT(xd) * SF.cosT(yd)) >> 12) * sh.speed);
          sh.y_vel = -(((SF.cosT(xd) * SF.cosT(yd)) >> 12) * sh.speed);
          sh.z_vel = SF.sinT(yd) * sh.speed;
          ship.x = (ship.x + sh.x_vel) >>> 0; ship.y = (ship.y + sh.y_vel) >>> 0; ship.z = (ship.z + sh.z_vel) | 0;
          break;
        }
        case DOCKING.FIXED:
          ship.x = (mother.x + nd[0]) >>> 0; ship.y = (mother.y + nd[1]) >>> 0; ship.z = (mother.z + nd[2]) | 0;
          sh.x_vel = mother.xv; sh.y_vel = mother.yv; sh.z_vel = mother.zv;
          sh.x_rot = mother.xr; sh.y_rot = mother.yr; sh.z_rot = mother.zr;
          sh.speed = mother.speed;
          // the fire button launches
          if (sh.fire_request !== W.NOTHING) { d.status = DOCKING.EXIT; d.counter = 0; this.events.push({ type: 'dock', state: 'exit', ship: mother }); }
          break;
      }
      if (d.counter > 0) d.counter -= 1;
    }

    // =================================================================================================================
    // ---- collision_update's dead pass for a big ship: explode_ship (Explosion.c ~106-332, BIG_SHIP: velocity 16,
    // NORMAL style, one pass; each of the 5 groups flies off as a section on a 1-in-2 roll and is then left out of
    // the bits), its score, then control_registerdeath
    explodeShip(ship) {
      const g = this.g, D = g.destr, rng = SF.rng, rec = ship.rec;
      let mask = 255;
      for (let k = 0; k < 5; k++) {
        if ((rng.next() & 1) === 0) {
          mask &= 63 & ~(1 << k);
          D.addShipExplosionSection(ship, 63 & ~(1 << k), k, rec);
        }
      }
      D.explodeShipFromCollisionBox(ship, 16, SF.SHIP_PTR, SF.EXPLOSION_STYLE.NORMAL, mask, 0, rec, 0);
      D.addScore(D.shipScores[ship.type] || 0);          // message_addscore(details[type].score)
      this.events.push({ type: 'bigShipDestroyed', ship, x: ship.x, y: ship.y, z: ship.z });
      this.registerDeath(ship);
    }
    // ---- control_registerdeath (SF_Control.c ~165-312) for a mission ship
    registerDeath(ship) {
      const g = this.g, sdb = ship.sdb;
      if (this.docked === ship) this.docked = null;
      g.ships.remove(ship);                             // armlink_deleteitem
      if (!sdb) return;
      if (sdb.side === SDB.SIDE_ENEMY) this.enemyAirCount += 1;
      else if (sdb.pilot !== 0) this.msg((ship.type === MOTHER_SHIP ? 'MOTHERSHIP' : 'PILOT') + ' LOST IN DUTY !', 'warn');
      if (sdb.sdbType === SDB.TYPE_NORMAL) {
        sdb.alive = 0;
        if (sdb.kill === SDB.KILL_MUSTSURVIVE || sdb.kill === SDB.KILL_MUSTSURVIVEFLIGHT) {
          const why = ship.type === MOTHER_SHIP ? 'MOTHERSHIP DESTROYED' : 'DEFENCE TARGET DESTROYED';
          this.msg(why, 'warn');
          g.combat.gameOver(why);
          return;
        }
        if (sdb.kill === SDB.KILL_MUSTDIE || sdb.kill === SDB.KILL_MUSTSTOPFLIGHT) {
          this.msg('MISSION TARGET DESTROYED', 'target');
          this.flagAllShipDead -= 1;
        }
      }
    }

    // ---- what is left to do, for the HUD and the tactical map (view only; no state)
    objective() {
      const g = this.g, C = g.combat.status.status;
      let targets = 0;
      for (const o of g.groundList) if (o[2] === GROUND.DESTROY) targets++;
      return {
        status: C, targets, hidden: this.flagAllGroundDead - targets, ships: this.flagAllShipDead, defend: this.flagDefendLand,
        waitingToDock: this.flagWaitingToDock === 1, dockToFinish: this.data.dockToFinish === 1, docked: this.docked !== null,
        dockStatus: this.dock.status, timer: this.timer, scannerBust: this.scannerBust === 1,
      };
    }
  }
  SF.Mission = Mission;
})(typeof window !== 'undefined' ? window : globalThis);
