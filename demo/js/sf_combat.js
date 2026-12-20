// sf_combat.js — M5 combat on the 25 Hz tick (no DOM): the player's fire block (Ship_Control.c ship_control
// ~488-667), missile and ship hits (Collision_Update.c missile_collision, small_ship_collision), explode_ship for
// weapons (Explosion.c), and the hooks for ground fire, laser-v-ship hits, death and the lock (filled in M5).
// Fixed point as everywhere in the sim: x/y uint32 (1 << 24 per cell), z int32, angles 20-bit.
(function (root) {
  'use strict';
  const SF = root.SF;
  const W = SF.WEAPON, WT = SF.WEAPON_TYPE;
  const CLASS = SF.SHIP_CLASS;
  const DAMAGE_MEDIUM = 2, DAMAGE_VERY_BAD = 4;
  const DAMAGE_MEDIUM_COUNTER = 50, DAMAGE_VERY_BAD_COUNTER = 90;
  const cls = (e) => (e.type >> 4);
  const absd = (d) => { d |= 0; return d < 0 ? (-d) | 0 : d; };

  // Setup_Tables.h fire rates (per 1024, scaled by the mission's difficulty in setup_tables)
  const LASER_FIRE_RATE = 800, SAM_FIRE_RATE = 650;
  // ground_update's function statics (hangar_counter, missile_counter) and Update_Frame.c's global laser_counter:
  // set at power-on, never reset between lives or missions (here: the page). invented: laser_counter starts at 0
  // (in the original its phase depends on every frame run since boot).
  // pod_counter (Global_2.h, Update_Frame.c ~617) likewise: power-on only. invented: all start at 0 at page load
  SF.groundState = { laserCounter: 0, missileCounter: 0, hangarCounter: 0, podCounter: 0 };
  // invented: enemy fighters are not ported (M5 decision), so every hangar has capacity 0 (the hangar roll is still
  // drawn: the stream equals a capacity-0 mission, which ACADEMY1_M_09M_09's M/1 really is)
  SF.combatOptions = { fighters: false };

  // ---- the mission that uses a map (demo/data/missions.js, tools/export_missions.py): the fields ground fire and
  // the defence timer read. invented fallback (no mission file for the map; every shipped map has one): difficulty
  // 200, laser type 3 (M/1's), hangars 0, ship type 1, no defence timer, the invented spawn.
  SF.missionFor = function (mapName) {
    const D = root.SF_MISSIONS, ids = D && D.byMap[mapName];
    const m = ids && D.missions.find((x) => x.id === ids[0]);
    if (!m) return { id: null, title: '', difficulty: 200, groundLaserType: 3, hangarCapacity: 0, shipLaunchGround: 1, defenceTimer: 0, start: null, ground: [] };
    return { id: m.id, title: m.title, difficulty: m.difficulty, groundLaserType: m.groundLaserType,
      hangarCapacity: m.hangarCapacity, shipLaunchGround: m.shipLaunchGround, defenceTimer: m.defenceTimer,
      start: m.start,                                  // x/y/z_startpos (cells), x_startrotation (1/8 turns)
      ground: m.ground };                              // mission.groundlist: [xpos, ypos (height cells), type, var]
  };

  // ---- Maths_Stuff.s scan_poly_map: the 32 x 32 object-cell window from (xg & ~3, yg), row by row (y wrapping),
  // x ascending per 4-cell word (wrapping); every value 1..8 (guns, SAM sites, hangars) gives its grid ref
  SF.scanPolyMap = function (poly, xg, yg, out) {
    out = out || []; out.length = 0;
    const x0 = xg & ~3;
    let y = yg;
    for (let r = 0; r < 32; r++) {
      let x = x0;
      for (let w = 0; w < 8; w++) {
        const i = x + (y << 7);
        for (let k = 0; k < 4; k++) { const v = poly[i + k]; if (v !== 0 && v <= 8) out.push(i + k); }
        x = (x + 4) & 127;
      }
      y = (y + 1) & 127;
    }
    return out;
  };

  class Combat {
    constructor(game) {
      this.g = game;
      this.events = [];
      const m = game.mission;
      // Setup_Tables.c ~68-87: the rates from the mission's difficulty
      this.groundShipRate = m.difficulty >> 4;
      this.groundLaserRate = (m.difficulty * LASER_FIRE_RATE) >> 10;
      this.groundSamRate = (m.difficulty * SAM_FIRE_RATE) >> 12;
      this.groundLaserType = m.groundLaserType;
      this.defenceTimer = m.defenceTimer;              // mission.defence_timer (frames)
      this.beam = new SF.BeamLaser(game.lasers, SF.PLAYER_REF);   // setup_tables: the 32 beam segments
      this._found = [];
      // status.status / status_count / status_decrement. invented: the mission starts in STATUS_CONTINUE (the
      // original zooms the camera in first, STATUS_ZOOMIN, during which the defence timer does not count)
      this.status = { status: 'continue', count: -1, dec: 1 };
      this.lives = 3;                                   // control_startgame: 3 lives (99 with the PIZZA cheat)
      this.crash = null;                                // player_crashed_x/y/zpos
    }
    get laserCounter() { return SF.groundState.laserCounter; }
    // Update_Frame.c ~282: laser_counter = 1 - laser_counter, every frame (dead, high or not)
    frameStart() { SF.groundState.laserCounter = 1 - SF.groundState.laserCounter; }

    // ---- Ground_Control.c ground_update (Update_Frame.c ~539: defences active, the player alive and below 40
    // cells). Every gun / SAM site / hangar in the 32 x 32 window draws one roll a frame (before any other test);
    // guns fire on alternate frames by x parity (aim_laser, owner = grid ref, power ground_laser_type + points - 1 +
    // type - 1), SAM sites one per 8 frames map-wide (add_sam), hangars one per 64 (fighters: not ported).
    groundUpdate() {
      const g = this.g, rec = g.proxy, rng = SF.rng, W = g.world, P = W.poly, H = W.height, st = SF.groundState;
      if (!(this.defenceTimer <= 0 && rec.shields > 0 && rec.z < (40 << 24))) return;
      const px = rec.x, py = rec.y, pz = rec.z;
      const found = SF.scanPolyMap(P, ((px >>> 25) - 16) & 127, ((py >>> 25) - 16) & 127, this._found);
      if (st.missileCounter > 0) st.missileCounter -= 1;
      if (st.hangarCounter > 0) st.hangarCounter -= 1;
      const statics = g.gfx ? g.gfx.statics : {};
      for (const gr of found) {
        const xg = gr & 127, yg = gr >> 7, type = P[gr];
        // FIND_OBJECT_POSITION: no clamp at the floor (the clamp is commented out in the original)
        const pos = () => [(xg << 25) >>> 0, (yg << 25) >>> 0, (H[((yg << 1) << 8) | (xg << 1)] - 17) << 21];
        if (type <= 3) {
          if ((rng.next() & 1023) < this.groundLaserRate && (gr & 1) === st.laserCounter) {
            // invented guard: a record without laser points would be a NULL read in the C (no shipped map has one)
            const [x, y, z] = pos(), pts = (statics[type] && statics[type].lasers) || [[0, 0, 0]];
            const counter = pts.length - 1;
            const pt = counter > 0 ? pts[rng.next() & 1] : pts[0];
            const L = SF.aimLaser(g.lasers, (x - pt[0]) >>> 0, (y - pt[1]) >>> 0, (z + pt[2]) | 0, px, py, pz, 0, 0, 0,
              rec.xv, rec.yv, rec.zv, this.groundLaserType + counter + (type - 1), gr);
            this.events.push({ type: 'gunFire', grid: gr, x, y, z, laser: L });   // make_sound(LASER_SOUND)
          }
        }
        if (type >= 4 && type <= 6) {
          if ((rng.next() & 1023) < this.groundSamRate && st.missileCounter === 0) {
            const [x, y, z] = pos(), pts = (statics[type] && statics[type].missiles) || [[0, 0, 0]];
            const pt = pts.length - 1 > 0 ? pts[rng.next() & 1] : pts[0];
            g.arsenal.addSam((x - pt[0]) >>> 0, (y - pt[1]) >>> 0, (z + pt[2]) | 0, rec, gr);
            st.missileCounter = 8;                                    // even when add_sam got no slot
            this.events.push({ type: 'samWarning', grid: gr });       // "Warning ! Incoming S.A.M."
          }
        }
        if (type >= 7) {
          const C = g.destr.collision, cap = (yg << 7) | ((xg + 1) & 127);
          if ((rng.next() & 1023) < this.groundShipRate && st.hangarCounter === 0 && C[cap] > 0) {
            C[cap] -= 1;
            // add_ship of an enemy fighter: not ported (SF.combatOptions.fighters; capacity is 0 without them)
            st.hangarCounter = 64;
            this.events.push({ type: 'launchWarning', grid: gr });    // "Enemy Fighter Launched"
          }
        }
      }
    }
    // ---- SF_Status.c status_updatestatus, the game-status part (after update_frame): the status counter, then
    // STATUS_CONTINUE (defence timer), STATUS_CRASHED (respawn when the counter runs out), STATUS_GAMEOVERWAIT
    statusUpdate() {
      const S = this.status;
      if (S.count >= 0) S.count -= S.dec;            // (at the top of status_updatestatus; nothing in between reads it)
      const M = this.g.mm;                            // mission mode (sf_mission.js), null in a free flight
      switch (S.status) {
        case 'zoomin':
          // STATUS_ZOOMIN (mission mode): the camera swoops in for 33 frames, then the game is on
          if (S.count < 0) { this.register('continue', 32, 1); M.displayLives = 32; this.events.push({ type: 'zoomDone' }); }
          break;
        case 'continue':
          if (this.defenceTimer > 0 && --this.defenceTimer <= 0) this.events.push({ type: 'defencesActive' });
          if (M) M.continueUpdate();                   // waiting to dock, mission completed
          break;
        case 'missioncompletedwait':
          if (S.count < 0) { this.register('missioncompleted', 0, 0); this.events.push({ type: 'missionCompleted' }); }
          break;
        case 'missioncompleted': break;                // pending the next mission (the front end takes over)
        case 'crashed':
          if (S.count < 0) this.respawn();
          break;
        case 'gameoverwait':
          // STATUS_GAMEOVER leaves the game for the menus: in mission mode the front end shows the debrief
          if (S.count < 0 && M) { this.register('gameover', 0, 0); this.events.push({ type: 'missionFailed', why: this.failedWhy || null }); break; }
          // invented (free flight): a new game (control_startgame's reset: score,
          // rack, fast crystals, megaship, performance, 3 lives) on the same map at the crash point
          if (S.count < 0) {
            const g = this.g, b = g.bonus;
            this.register('gameover', 0, 0);
            if (b.megaShip > 0) { b.megaShip = 0; b.megaCancel(); }
            g.ship.normalPerf = null;
            g.ship.perf = SF.resetPerformance();
            b.pickups[0] = b.pickups[1] = b.pickups[2] = b.pickups[3] = 0; b.fastCrystals = 0; b.pickupCount = 0;
            g.destr.score = 0;
            this.lives = 3;
            this.respawn();
            this.events.push({ type: 'newGame' });
          }
          break;
      }
    }
    // message_addscore's extra life (SF_Message.c ~308, control_newlife): at the moment of the score add, when the
    // score passes a multiple of 250,000 (at most one per add), up to 7 lives
    scoreAdded(old, now) {
      if ((old % 250000) > (now % 250000) && this.lives < 7) { this.lives += 1; this.events.push({ type: 'extraLife', lives: this.lives }); }
    }
    // status_register: no change once the mission is lost (or won)
    register(status, count, dec) {
      const S = this.status;
      if (S.status === 'missioncompletedwait' && status !== 'missioncompleted') return;
      if (S.status === 'gameoverwait' && status !== 'gameover') return;
      S.status = status; S.count = count; S.dec = dec;
    }

    // ---- the player's death, in collision_update's dead pass (shields <= 0): explode_ship's PLAYERS_SHIP path
    // (Explosion.c ~106-332) then control_registerdeath (SF_Control.c ~165-345)
    playerDeath() {
      const g = this.g, rec = g.proxy, sh = g.ship, rng = SF.rng, D = g.destr;
      const shipRec = D.gfx && D.gfx.ships['0'];       // (details + ship->type), the player's ship = type 0
      // 5 x a 1-in-2 chance that group k (wing, nose ...) flies off as a section (the other groups masked)
      for (let k = 0; k < 5; k++) {
        if ((rng.next() & 1) === 0) D.addShipExplosionSection(rec, 63 & ~(1 << k), k, shipRec);
      }
      // explosion_counter 4: 5 passes of bits over the boxes (group_mask back to 255), crystals from the nodes on
      // pass 0 (the player's record has none); no score for the player's ship
      for (let loop = 0; loop <= 4; loop++) {
        D.explodeShipFromCollisionBox(rec, 8, SF.PLAYER_REF, SF.EXPLOSION_STYLE.LOADS_OF_BITS, 255, loop, shipRec, 0);
      }
      // control_registerdeath: the player's ship is suspended from the list (not deleted), its crash position kept
      g.ships.suspend(rec);
      this.crash = { x: rec.x, y: rec.y, z: rec.z };
      sh.fire_request = W.NOTHING;
      if (this.status.status === 'continue') {
        if (--this.lives < 1) this.gameOver();
        else this.register('crashed', 64, 1);
      }
      // cancel the megaship (bonus_megasetup_cancel: pods back, shields back to the normal maximum - sic, the dead
      // ship's shields go above 0 again) and clear the rack
      g.bonus.playerDied();
      this.events.push({ type: 'playerDestroyed', x: rec.x, y: rec.y, z: rec.z, lives: this.lives });
    }
    // control_gameover: "You have failed your mission" / "GAME OVER", STATUS_GAMEOVERWAIT for 64 frames; not once
    // the mission is completed. why: the message that came with it (mission mode's debrief; view only)
    gameOver(why) {
      const s = this.status.status;
      if (s === 'missioncompletedwait' || s === 'missioncompleted') return;
      if (why && !this.failedWhy) this.failedWhy = why;
      this.register('gameoverwait', 64, 1);
      this.events.push({ type: 'gameOver' });
    }
    // ---- Update_Frame.c dead branch (~562-610), in the player's place in the frame while shields <= 0: stop the
    // beam, the wreck drifts (gravity, bounces off find_ground_height) and keeps exploding: bits every frame for 16
    // frames, then every other frame up to 32; drag 1/64
    deadFrame() {
      const g = this.g, rec = g.proxy, sh = g.ship, D = g.destr;
      if (this.beamOn()) this.stopBeam();
      rec.x = (rec.x + rec.xv) >>> 0; rec.y = (rec.y + rec.yv) >>> 0; rec.z = (rec.z + rec.zv) | 0;
      if (D.setId !== SF.GRAPHICS_SET.SPACE) {
        rec.zv = (rec.zv - (1 << 17)) | 0;
        const gh = g.world.findHeightFixed(rec.x, rec.y);
        if (rec.z < gh) { rec.z = gh; if (rec.zv < 0) rec.zv = -rec.zv | 0; }
      }
      const n = sh.deadPlayerCounter;
      if (n < 16 || (n < 32 && (n & 1) === 0)) {
        D.explodeShipFromCollisionBox(rec, 8, SF.PLAYER_REF, SF.EXPLOSION_STYLE.LOADS_OF_BITS, 255, 1, D.gfx && D.gfx.ships['0'], 0);
        this.events.push({ type: 'wreckBurst', x: rec.x, y: rec.y, z: rec.z, n });
      }
      sh.deadPlayerCounter = n + 1;
      rec.xv -= rec.xv >> 6; rec.yv -= rec.yv >> 6; rec.zv -= rec.zv >> 6;
    }
    // ---- SF_Status.c STATUS_CRASHED (~217-255): a new life at the crash position + 2 cells, level, at rest
    respawn() {
      const g = this.g, rec = g.proxy, sh = g.ship;
      this.register('continue', 32, 1);
      if (rec.suspended) g.ships.release(rec);
      sh.shields = sh.perf.shields << 5;
      sh.damage = 0; sh.damage_counter = 0;
      sh.x_vel = 0; sh.y_vel = 0; sh.z_vel = 0;
      sh.x_dir = sh.x_rot; sh.y_dir = 0;
      sh.x_control = 0; sh.y_control = 0; sh.z_roller = 0; sh.thrust_control = 0;
      sh.speed = 0; sh.y_rot = 0; sh.z_rot = 0;
      const c = this.crash || { x: rec.x, y: rec.y, z: rec.z };
      rec.x = c.x; rec.y = c.y; rec.z = (c.z + (2 << 24)) | 0;
      // every AIR_TO_AIR missile that is not the player's dies
      for (const s of g.ships.items) if (s.alive && s.type === WT.AIR_TO_AIR && s.owner !== rec) s.shields = 0;
      sh.savePrev();                                    // render: no interpolation across the jump
      this.events.push({ type: 'respawn', lives: this.lives });
    }

    // ---- ship_control's fire block for the player (Ship_Control.c ~488-667). sh = SF.Ship, rec = its record.
    fireBlock(sh) {
      const g = this.g, rec = g.proxy, A = g.arsenal;
      if (sh.counter > 0) sh.counter -= 1;
      if (sh.fire_request !== W.NOTHING && sh.counter === 0) {
        let req = sh.fire_request;
        // the player's ammo (performance->weapons[]: the megaship's block while it flies), lock and targets
        if (req !== W.LASER) {
          const wps = sh.perf.weapons;
          if (wps[req] <= 0) {
            this.events.push({ type: 'click', weapon: req });             // SOUND_CLICK (+ "NO ECMS" for the ECM)
            req = W.NOTHING;
          } else if ((req === W.ATA || req === W.ATG) && !rec.target) {
            req = W.NOTHING;                                              // missiles need a lock (grid ref 0 = NULL)
          } else if (req === W.MINE || req === W.MULTI_MISSILE) {
            if (this.setMultipleTargets(rec) !== 0) { wps[req] -= 1; this.events.push({ type: 'ammo', weapon: req }); }
            else req = W.NOTHING;
          } else {
            wps[req] -= 1; this.events.push({ type: 'ammo', weapon: req });
          }
          sh.fire_request = req;
        }
        switch (req) {
          case W.LASER: {
            const shots = SF.fireSmallFighterLasers(g.lasers, sh, SF.PLAYER_LASER_POINTS, sh.ref);   // counter = 2
            sh.events.push({ type: 'fire', weapon: 0, shots });
            break;
          }
          case W.ATG: case W.ATA: {
            // MISSILE_SOUND; atg missiles act as ata missiles on ships and the other way round: a target below
            // 16384 is a grid ref (ground object), anything else a ship
            const t = rec.target;
            const src = this.src(sh);
            const m = (typeof t === 'number' && t < 16384) ? A.addAirToGround(src) : A.addAirToAir(src, t);
            sh.counter = src.counter;
            sh.events.push({ type: 'fire', weapon: req, missile: m });
            break;
          }
          case W.MINE: { const src = this.src(sh); A.addMine(src); sh.counter = src.counter; sh.events.push({ type: 'fire', weapon: req }); break; }
          case W.MEGA_BOMB: { const src = this.src(sh); A.addMegaBomb(src); sh.counter = src.counter; sh.events.push({ type: 'fire', weapon: req }); break; }
          case W.BEAM_LASER:
            if (!this.beamOn()) this.startBeam();
            sh.counter = 0;
            this.updateBeam();
            break;
          case W.MULTI_MISSILE: {
            // three missiles at the nearest three targets; a missing 2nd / 3rd target gives the 1st another one
            const src = this.src(sh);
            A.addAirToAir(src, rec.target);
            A.addAirToAir(src, rec.target2 != null ? rec.target2 : rec.target);
            A.addAirToAir(src, rec.target3 != null ? rec.target3 : rec.target);
            sh.counter = src.counter;
            sh.events.push({ type: 'fire', weapon: req });
            break;
          }
          case W.ECM: {
            const src = this.src(sh);
            A.ecm(src);
            sh.counter = src.counter;
            sh.events.push({ type: 'fire', weapon: req, left: sh.perf.weapons[W.ECM] });
            break;
          }
        }
      }
      // stop the beam lasers when the player lets go of them
      if (sh.fire_request !== W.BEAM_LASER && this.beamOn()) this.stopBeam();
    }
    // the firing ship as the add_* functions read it: the player's record with its own fire-delay field
    src(sh) {
      const r = this.g.proxy;
      return { entry: r, x: r.x, y: r.y, z: r.z, xr: sh.x_rot, yr: sh.y_rot, zr: sh.z_rot, xv: sh.x_vel, yv: sh.y_vel,
        zv: sh.z_vel, speed: sh.speed, target: r.target, counter: sh.counter };
    }

    // ---- SF_War.c ship_setmultipletargets (~973-1080) for the player (mines, multi-missiles): enemy ships with a
    // special data block (alive, other side) within 40 cells on every axis. The distance table is never updated
    // (sic), so the result is the LAST three qualifiers in list order, latest first. No rng. Mission ships and
    // hangar fighters are the only entries with a special data block: in the demo there are none, so nothing
    // qualifies, the weapon cannot fire and target / target2 / target3 are cleared.
    setMultipleTargets(me) {
      const M = 40 << 24, t = [null, null, null];
      for (const s of this.g.ships.items) {
        const sdb = s.alive && s.sdb;
        if (!sdb || sdb.alive !== 1 || sdb.side === 1) continue;      // SDB_SIDE_FRIEND = the player's side
        const dx = absd(s.x - me.x), dy = absd(s.y - me.y), dz = absd(s.z - me.z);
        if (!(dx < M && dy < M && dz < M)) continue;
        t[2] = t[1]; t[1] = t[0]; t[0] = s;
      }
      me.target = t[0]; me.target2 = t[1]; me.target3 = t[2];
      return t[0] != null ? 1 : 0;
    }
    // ---- SF_Control.c control_selectweapon (~590): fire delay 2 ("to allow weapon locks to be selected"), the next
    // weapon from LASER to MINE that has ammo (the laser always)
    selectWeapon(ctrl) {
      const sh = this.g.ship;
      sh.counter = 2;
      do { if (++ctrl.weapon > W.MINE) ctrl.weapon = W.LASER; }
      while (sh.perf.weapons[ctrl.weapon] <= 0 && ctrl.weapon !== W.LASER);
      this.events.push({ type: 'weaponSelected', weapon: ctrl.weapon });
    }
    // ---- the beam laser (Laser_Control.c start/update/stop_beam_lasers, SF.BeamLaser)
    beamOn() { return this.beam.onLastFrame === 1; }
    startBeam() { this.beam.start(); this.events.push({ type: 'beamStart' }); }
    updateBeam() { const g = this.g; this.beam.update(g.proxy, g.proxy.target, g.world, g.destr.missileAim); }
    stopBeam() { this.beam.stop(); this.events.push({ type: 'beamStop' }); }

    // ---- Collision_Update.c missile_collision (~228): a weapon (missile, bomb, mine, pod) hit a ship
    missileCollision(m) {
      const g = this.g, rng = SF.rng, o = m.hitBy, M = g.mm;
      // the player in a docking bay or docked (mission mode): the missile just dies
      if (M && cls(o) === CLASS.PLAYERS_SHIP && M.dock.status !== 0) { o.hitBy = 0; m.hitBy = 0; m.shields = 0; return; }
      if (cls(o) === CLASS.BONUS || cls(o) === CLASS.PARACHUTE) return;          // what_hit_me stays set (sic)
      // chance of missing the player: the missile becomes the player's and dies 4..7 frames later
      if (cls(o) === CLASS.PLAYERS_SHIP && (rng.next() & 3) === 0) {
        m.owner = o; o.hitBy = 0; m.hitBy = 0;
        m.shields = 4 + (rng.next() & 3);
        this.events.push({ type: 'missileMiss', m });
        return;
      }
      // pods never hit friendly ships: special_data side != enemy (only mission ships have special data; the
      // player's own ship is friendly) - armcol never pairs a pod with its owner anyway
      if (m.type === WT.WING_POD && (cls(o) === CLASS.PLAYERS_SHIP || (o.sdb && o.sdb.side !== 0))) { o.hitBy = 0; m.hitBy = 0; return; }
      // BIG_SHIP / CAR: only when the missile is inside one of the ship's boxes (big_ship_collision_check)
      if (M && (cls(o) === CLASS.BIG_SHIP || cls(o) === CLASS.CAR) && M.bigShipCollisionCheck(o, m) === 0) { o.hitBy = 0; m.hitBy = 0; return; }
      m.shields = 0;
      o.shields -= cls(o) === CLASS.PLAYERS_SHIP ? 30 : 50;
      o.zRoller = 64 * ((rng.next() & 2047) - 1024);
      if ((rng.next() & 7) === 0) {
        o.damage = DAMAGE_MEDIUM; o.damageCounter = DAMAGE_MEDIUM_COUNTER;
        if (cls(o) === CLASS.PLAYERS_SHIP) SF.downgradeShip(g.ship, rng.next() & 1);
      }
      // the player's ship can survive death sometimes (the damage test compares the state with 50: docs/07 #12)
      if (cls(o) === CLASS.PLAYERS_SHIP && o.shields <= 0 && o.damage <= DAMAGE_MEDIUM_COUNTER && (rng.next() & 3) === 0) {
        o.shields = 10; o.damage = DAMAGE_VERY_BAD; o.damageCounter = DAMAGE_VERY_BAD_COUNTER;
        SF.downgradeShip(g.ship, rng.next() & 3);
        this.events.push({ type: 'survived', o });
      }
      if (o.hitBy === m) o.hitBy = 0;
      m.hitBy = 0;
      o.whoHit = m.owner;
      this.events.push({ type: 'missileHit', m, o });
    }

    // ---- Collision_Update.c small_ship_collision (~345) for the player's ship (and, M5 fighters, small ships)
    smallShipCollision(ship) {
      const g = this.g, o = ship.hitBy;
      if (!o) return;
      if (o.type >= SF.SECTION) return;                                    // sections: ignored (what_hit_me kept)
      if (cls(o) === CLASS.BONUS) { o.hitBy = ship; g.bonus.bonusCollision(o, ship); return; }
      if (cls(o) === CLASS.PARACHUTE) { o.hitBy = ship; g.bonus.parachuteCollision(o, ship); return; }
      if (cls(o) === CLASS.WEAPON) { o.hitBy = ship; this.missileCollision(o); return; }
      // BIG_SHIP / CAR (mission mode): big_ship_collision_check on the ship's boxes, the docking bay included
      if (g.mm && (cls(o) === CLASS.BIG_SHIP || cls(o) === CLASS.CAR)) { g.mm.playerHitsBig(ship, o); ship.hitBy = 0; return; }
      // ship v ship: box test on the summed half catchments
      let hit = 0;
      const dx = absd(ship.x - o.x), dy = absd(ship.y - o.y), dz = absd(ship.z - o.z);   // C long abs (-2^31 stays)
      const size = (ship.collisionSize + o.collisionSize) >> 1;
      if (dx < size && dy < size && dz < size) hit = 1;
      if (hit) {
        ship.speed = -ship.speed;
        // (docking: never) the player or any ship hit by an enemy
        ship.whoHit = ship.hitBy;
        let t = ship.speed < 0 ? -(ship.speed >> 4) : ship.speed >> 4;
        ship.shields -= t; o.shields -= t;
        if ((cls(ship) === CLASS.PLAYERS_SHIP || cls(o) === CLASS.PLAYERS_SHIP) && (SF.rng.next() & 3) === 0) {
          SF.downgradeShip(g.ship, (t - 16) >> 4);
        }
        this.events.push({ type: 'thud', ship, o });
      }
      ship.hitBy = 0;
    }

    // ---- Explosion.c explode_ship for a WEAPON entry (missile, mine, pod; MEGA_BOMB: the blast): bits over the
    // collision boxes of its ships-table record, one pass (mega bomb: velocity doubled, z halved and reversed,
    // MEGA_BOMB style, 9 passes); no crystals, no score; control_registerdeath deletes it
    explodeWeapon(e) {
      const g = this.g, rec = g.destr.gfx && g.destr.gfx.ships[String(e.type)];
      let vel = 8, style = SF.EXPLOSION_STYLE.NORMAL, count = 0;
      if (e.type === WT.MEGA_BOMB) {
        e.xv = (e.xv << 1) | 0; e.yv = (e.yv << 1) | 0; e.zv = (-e.zv) >> 1;
        vel = 4; style = SF.EXPLOSION_STYLE.MEGA_BOMB; count = 8;
      }
      for (let loop = 0; loop <= count; loop++) g.destr.explodeShipFromCollisionBox(e, vel, SF.SHIP_PTR, style, 255, loop, rec, 0);
      g.ships.remove(e);
      this.events.push({ type: 'weaponDie', e, mega: e.type === WT.MEGA_BOMB });
    }

    // ---- SF_War.c war_updatemissionships (~274-351), first thing in collision_update. With no mission ships only
    // the player's special data block is in the list: no rng. Its fire_request is cleared (the demo sets it from
    // the keys every frame, the same), hits_taken counts frames it was hit, and its shields regenerate +1 when
    // (status.clock2 & 7) == 7 (every 8 frames; clock2 as the previous status_updatestatus left it) while
    // 0 < shields < the flown block's maximum (the megaship's 224 included).
    warUpdate() {
      const g = this.g, P = g.proxy, sh = g.ship;
      this.incoming = 0;                                // cockpit_missiles: weapons going for the player (HUD)
      for (const s of g.ships.items) if (s.alive && cls(s) === CLASS.WEAPON && s.target === P) this.incoming++;
      const M = g.mm;
      if (M) M.warUpdate();                             // the mission's ships (mission mode; rng in list order)
      if (!P.alive) return;                             // suspended (dead): not in the list
      sh.last_fire_request = sh.fire_request;           // SF_War.c ~315: copy over, then clear the fire request
      sh.fire_request = W.NOTHING;
      const docked = !!(M && M.docked);                 // status.docked != NULL
      if (P.whoHit !== -1 && !docked) this.hitsTaken = (this.hitsTaken || 0) + 1;
      // +1 shield when (clock2 & 7) == 7; docked: (clock2 & 1) == 1, every other frame
      const st = docked ? 1 : 7;
      if ((g.bonus.clock2 & st) === st && sh.shields < (sh.perf.shields << 5) && sh.shields > 0) sh.shields += 1;
    }

    // armcol_collisioncheck (SF_ARMLink.s ~716-946): the ship-v-ship half (SF.shipCollisions, sf_crystals.js) and
    // the laser-v-ship half -> [laser, ship, laser, ship, ...] in temp_store order. Both on the resorted lists.
    armcol(list) {
      SF.shipCollisions(list);
      const P = this.g.proxy;
      // the laser's owner as the sweep compares it: the player's "pointer" is its record; grid refs stay numbers
      return SF.laserShipCollisions(this.g.lasers.items, list, (L) => (L.owner === SF.PLAYER_REF ? P : L.owner));
    }
    // ---- Collision_Update.c ~96-174: the laser hits, in stack order. Crystals are skipped (lasers pass through),
    // anything else: counter 0 (the laser dies after one more move), shields -= type, z_roller jolt (1 draw), then
    // -= 1 + type (x2 for enemy weapons hit by the player's lasers); the player: the survival roll (damage <= 50,
    // sic), then the 1/16 (under 32 shields) and 1/32 downgrade rolls, drawn on every hit; LASER_HIT smoke.
    laserHits(hits) {
      const g = this.g, rng = SF.rng, P = g.proxy;
      for (let i = 0; i < hits.length; i += 2) {
        const L = hits[i], S = hits[i + 1];
        if (cls(S) === CLASS.BONUS) continue;
        // mission mode: a BIG_SHIP / CAR is only hit inside one of its boxes (big_ship_collision_check with the
        // laser's position); the player takes no laser hits in a docking bay or docked
        const M = g.mm;
        if (M) {
          if ((cls(S) === CLASS.BIG_SHIP || cls(S) === CLASS.CAR) && M.bigShipCollisionCheck(S, L) === 0) continue;
          if (cls(S) === CLASS.PLAYERS_SHIP && M.dock.status !== 0) continue;
        }
        L.counter = 0;
        S.shields -= L.type;
        S.zRoller = 32 * ((rng.next() & 2047) - 1024);
        S.whoHit = L.owner;
        if (cls(S) === CLASS.WEAPON && L.owner === SF.PLAYER_REF && S.owner !== P) S.shields -= (1 + L.type) << 1;
        else S.shields -= 1 + L.type;
        const player = cls(S) === CLASS.PLAYERS_SHIP;
        if (player && S.shields <= 0 && S.damage <= DAMAGE_MEDIUM_COUNTER && (rng.next() & 3) === 2) {
          S.shields = 10; S.damage = 3; S.damageCounter = 70;            // DAMAGE_BAD, DAMAGE_BAD_COUNTER
          SF.downgradeShip(g.ship, rng.next() & 3);
          this.events.push({ type: 'survived', o: S });
        }
        if (player && (rng.next() & 15) === 0 && S.shields < 32) SF.downgradeShip(g.ship, 0);
        if (player && (rng.next() & 31) === 0) SF.downgradeShip(g.ship, 0);
        SF.addSmoke('LASER_HIT');
        this.events.push({ type: 'laserHit', x: L.x, y: L.y, z: L.z, ship: S, power: L.type, player, gun: typeof L.owner === 'number' && L.owner <= 16384 });
      }
    }
  }
  SF.Combat = Combat;

  // ---- armcol_collisioncheck, the laser half (SF_ARMLink.s ~849-946), literal walk. ships: the live list (the
  // player included) after armlink_resortlist; lasers likewise. Each laser is tested at its tail point against
  // the ship's own catchment per axis (<=); the inner walk starts at the current outer ship and stops at the first
  // ship whose x box misses the laser; a laser left of the outer ship is dropped for good (pairs are missed: keep).
  // Owner rules: a ground gun's laser (owner <= 16384) hits every ship; others skip the owner, ships owned by the
  // owner, and the ship that owns the owner.
  SF.laserShipCollisions = function (lasers, ships, own) {
    const out = [];
    let li = 0;
    for (let si = 0; si < ships.length; si++) {
      const S = ships[si], sx = S.x | 0, cs = S.collisionSize | 0;
      while (li < lasers.length) {
        const L = lasers[li], lx = L.x | 0;
        if (!(absd(sx - lx) <= cs)) {
          if (lx > sx) break;                          // laser right of S's box: next ship, same laser
          if (lx < sx) { li++; continue; }             // laser left of S's box: next laser, same ship
        }
        const ly = L.y | 0, lz = L.z | 0, o = own(L);
        for (let ui = si; ui < ships.length; ui++) {
          const U = ships[ui], c = U.collisionSize | 0;
          if (absd(lx - U.x) > c) break;
          if (absd(ly - U.y) > c || absd(lz - U.z) > c) continue;
          if (typeof o === 'number' ? o <= 16384 : (U !== o && U.owner !== o && o.owner !== U)) out.push(L, U);
        }
        li++;
      }
    }
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
