// sf_game.js — the simulation of one mission on the 25 Hz tick, without DOM or rendering (loads in node for the
// oracle tests). It owns the world's sim state: lasers, the ships list, destruction, crystals, the player's ship,
// and runs the original frame (Update_Frame.c update_frame + Collision_Update.c collision_update + SF_Status.c
// status_updatestatus) in the original order. sf_main.js builds one per map and turns its events into FX/HUD/audio.
(function (root) {
  'use strict';
  const SF = root.SF;
  const P24 = 16777216;
  const GROUND_NULL = 7;                             // SF_Mission.h

  // planet_data.comet_rate (SF_Resources/Info/<planet>.info, word 5, read for the demo): 0 on most planets
  const COMET_RATE = { EARTH: 0, EARTH2: 0, ICE: 800, CHEMICAL: 0, WARRIOR: 128, DEATH: 0, PLASTIC: 200, SPACE: 0 };
  SF.COMET_RATE = COMET_RATE;

  // ---- the player's ship_stack as the rest of the game sees it: an entry of the ships list (class PLAYERS_SHIP,
  // type 0) that is a live fixed-point view of SF.Ship (positions in float cells there, exact as dyadic values).
  // Reads and writes go straight to the ship, so missiles, lasers and pods act on the real thing.
  class PlayerRecord {
    constructor(ship) {
      this.ship = ship;
      this.kind = 'player'; this.type = 0; this.isPlayer = true;
      this.collisionSize = 1 << 22;                    // add_ship: collision_size of the player's ship (M4)
      this.hitBy = 0; this.whoHit = -1; this.alive = true; this.suspended = false;
      this.owner = this;                               // add_ship: who_owns_me = the ship itself
      this.laserOwner = SF.PLAYER_REF;                 // the "pointer" its lasers (and its pods' lasers) carry
      this.target = null; this.target2 = null; this.target3 = null;   // ship->target (lock), set by the lock scan
    }
    get x() { return SF.toFixed24(this.ship.x); }
    set x(v) { this.ship.x = (v >>> 0) / P24; }
    get y() { return SF.toFixed24(this.ship.y); }
    set y(v) { this.ship.y = (v >>> 0) / P24; }
    get z() { return Math.round(this.ship.z * P24); }
    set z(v) { this.ship.z = (v | 0) / P24; }
    get px() { return SF.toFixed24(this.ship.p ? this.ship.p.x : this.ship.x); }
    get py() { return SF.toFixed24(this.ship.p ? this.ship.p.y : this.ship.y); }
    get pz() { return Math.round((this.ship.p ? this.ship.p.z : this.ship.z) * P24); }
    get xr() { return this.ship.x_rot; } set xr(v) { this.ship.x_rot = v; }
    get yr() { return this.ship.y_rot; } set yr(v) { this.ship.y_rot = v; }
    get zr() { return this.ship.z_rot; } set zr(v) { this.ship.z_rot = v; }
    get xv() { return this.ship.x_vel; } set xv(v) { this.ship.x_vel = v; }
    get yv() { return this.ship.y_vel; } set yv(v) { this.ship.y_vel = v; }
    get zv() { return this.ship.z_vel; } set zv(v) { this.ship.z_vel = v; }
    get speed() { return this.ship.speed; } set speed(v) { this.ship.speed = v; }
    get shields() { return this.ship.shields; } set shields(v) { this.ship.shields = v; }
    get damage() { return this.ship.damage; } set damage(v) { this.ship.damage = v; }
    get damageCounter() { return this.ship.damage_counter; } set damageCounter(v) { this.ship.damage_counter = v; }
    get zRoller() { return this.ship.z_roller; } set zRoller(v) { this.ship.z_roller = v; }
    get counter() { return this.ship.counter; } set counter(v) { this.ship.counter = v; }
    get fireRequest() { return this.ship.fire_request; }
    get thrustControl() { return this.ship.thrust_control; }
    addSpeed(n) { this.ship.speed += n; }
    podBits() { return this.ship.podBits; }
    setPodBits(b) { this.ship.podBits = b; }
    // invented (gameplay options fittedHitbox): world-space AABB half-extents [hx, hy, hz] of the oriented fighter model
    // (0.35w x 0.29l x 0.10h cells, scaled by hitboxScale for SMALL ship mode; 5x flatter vertically than 1<<22).
    catchment() {
      if (!(SF.combatOptions && SF.combatOptions.fittedHitbox)) return null;
      const sh = this.ship, k = SF.combatOptions.hitboxScale || 1;
      const lx = Math.round(0.175 * P24 * k), ly = Math.round(0.145 * P24 * k), lz = Math.round(0.050 * P24 * k);
      const v = this._cv || (this._cv = [0, 0, 0]), out = this._ce || (this._ce = [0, 0, 0]);
      SF.rotateNode(lx, 0, 0, sh.x_rot, sh.y_rot, sh.z_rot, v);
      let hx = Math.abs(v[0]), hy = Math.abs(v[1]), hz = Math.abs(v[2]);
      SF.rotateNode(0, ly, 0, sh.x_rot, sh.y_rot, sh.z_rot, v);
      hx += Math.abs(v[0]); hy += Math.abs(v[1]); hz += Math.abs(v[2]);
      SF.rotateNode(0, 0, lz, sh.x_rot, sh.y_rot, sh.z_rot, v);
      out[0] = (hx + Math.abs(v[0])) | 0;
      out[1] = (hy + Math.abs(v[1])) | 0;
      out[2] = (hz + Math.abs(v[2])) | 0;
      return out;
    }
  }
  SF.PlayerRecord = PlayerRecord;
  // explode_ship passes (long) ship as the owner of the bits it lays: any value that is not a grid ref (0..16383)
  SF.SHIP_PTR = 1 << 21;

  class Game {
    // world: SF.World of the loaded map. opts: { perf (performance block to fly with), god, carry (previous Game),
    // turret (tests: no flight model), mission (a record of demo/data/missions.js: MISSION MODE, sf_mission.js),
    // battle (SF.battleConfig: BATTLE MODE, sf_battle.js, on top of mission mode) }
    // Without opts.mission it is a free flight: the map's first mission gives the start and the ground fire, and
    // none of the mission's ships, flags or status changes exist (the frame the oracle tests replay).
    constructor(world, opts) {
      opts = opts || {};
      this.raw = false;                                // battles: references read like the C's pointers (deref)
      const B = this.battle = opts.battle && SF.Battle ? new SF.Battle(this, world, opts) : null;
      if (!B) { this.build(world, opts); return; }
      SF.withOriginalRules(() => this.build(world, Object.assign({}, opts, { mission: B.mission, fighters: true, perf: null, god: false, carry: null, turret: false })));
      B.start();
    }
    build(world, opts) {
      const B = this.battle;
      this.world = world;
      this.gfx = SF.gfxFor(world);
      // control_startmission: arm_randominit, then setup_tables (score fix, collision map + pointers, clouds, tall
      // trees, star/planet draws) on the live map before anything is drawn from it
      SF.rng.init();
      if (B) B.begin();
      // war_addmissionships -> add_ship(player): ship->aim_counter = arm_random() & 7 (mission ships would add more
      // draws here; missions are not loaded)
      SF.rng.next();
      this.lasers = new SF.LaserList();
      this.ships = new SF.ShipList();
      // the mission that uses this map (demo/data/missions.js): difficulty, ground laser type, hangar capacity,
      // defence timer (setup_tables, ground_update, status_updatestatus)
      this.mission = opts.mission || SF.missionFor(world.name);
      // mission mode: the mission's ships (war_addmissionships: their add_ship draws come before setup_tables)
      this.mm = opts.mission && SF.Mission ? new SF.Mission(this, opts.mission) : null;
      // the enemy fighters (sf_fighters.js): always there in a mission; in a free flight SF.combatOptions.fighters
      const fighters = opts.fighters !== undefined ? !!opts.fighters : !!this.mm || SF.combatOptions.fighters;
      this.fighters = fighters && SF.Fighters ? new SF.Fighters(this) : null;
      if (this.mm) this.mm.createShips();
      this.destr = new SF.Destruction(world, this.gfx, this.ships);
      this.destr.hangarCapacity = this.fighters ? this.mission.hangarCapacity : 0;   // invented 0: no fighters
      // mission.groundlist, a copy per game. SF_Status.c status_groundhit (from explode_static_graphic with the
      // object's cell << 1): every entry at that position becomes GROUND_NULL (7). Only that part is ported; the
      // award it then runs (status_awardmissionbonus), the ground count and the track cancel are mission mode.
      this.groundList = (this.mission.ground || []).map((g) => g.slice());
      this.destr.onGroundHit = (xp, yp) => {
        if (this.mm) { this.mm.groundHit(xp, yp); return; }      // mission mode: the whole of status_groundhit
        for (const g of this.groundList) if (g[2] !== GROUND_NULL && g[0] === xp && g[1] === yp) g[2] = GROUND_NULL;
      };
      this.destr.setup();
      SF.smokeReset();
      // control_startgame: player_performance = player_resetperformance (engine 0, control 0, shields 2, laser 2,
      // ATG 10, ATA 10, ECM 3)
      // control_startmission: mission.special_setup flies the mission's performances[0] instead. The pilot's own block waits, and what he
      // wins or what a hit takes away goes to that one (SF_Status.c, SF_Bonus.c: player_performance); no megaship either.
      // invented, with a ship of his own (keepShip): awards and damage are the lent ship's, the bars of the crystals his own ship's
      const lent = this.mm && opts.mission.specialSetup === 1, own = opts.perf || SF.resetPerformance();
      const ship = this.ship = new SF.Ship(world, lent ? SF.missionPerformance(opts.mission.performances[0]) : own);
      if (lent && !(SF.hangarOptions && SF.hangarOptions.keepShip)) ship.normalPerf = own;
      ship.game = this;
      ship.god = !!opts.god;
      ship.turret = !!opts.turret;                     // invented: oracle-test mode (sf_player.js turretControl)
      ship.lasers = this.lasers;
      // M5: weapons (Weapons.c) and the rest of the combat (fire block, hits, ground fire, death)
      this.arsenal = new SF.Arsenal(this);
      this.combat = new SF.Combat(this);
      this.lock = SF.LockOn ? new SF.LockOn() : null;  // the draw-time ATG / ATA lock (sf_lockon.js; optional in tests)
      this.ataSelected = false; this.atgSelected = false;   // Plot_Graphic.s ata_selected / atg_selected
      // M4: crystals, rack, parachutes, fountain
      const bonus = this.bonus = new SF.Bonus(world, this.ships, this.destr);
      bonus.ship = ship;
      this.destr.onAddBonus = (x, y, z, xv, yv, zv, colour) => bonus.addBonus(x, y, z, xv, yv, zv, colour);
      this.destr.onJackpot = (ox, oy) => { for (let i = 0; i < 4; i++) bonus.bonusParachute(0); bonus.startCrystalAdder(ox, oy); };
      // war_addmissionships: add_ship(players_ship) at the mission's start (SF_War.c ~135: x/y/z_startpos << 24,
      // x_startrotation << 17), at rest. invented: the turret tests (and maps without a mission) use the M1 spawn
      // (map centre, 4 cells over the highest ground near it, heading 0, speed 2048)
      const st = this.mission.start;
      ship.spawn(128, 128, 4);
      if (st && !opts.turret) {
        ship.x = st[0]; ship.y = st[1]; ship.z = st[2];
        ship.x_rot = (st[3] << 17) & SF.ROT_LIMIT; ship.x_dir = ship.x_rot;
        ship.speed = 0;
        ship.savePrev();
      }
      // the player's ship_stack: an entry of the ships list (war_addmissionships -> add_ship)
      const P = this.proxy = new PlayerRecord(ship);
      this.ships.addPlayer(P);
      if (B) { this.ships.suspend(P); ship.thrust_control = 1024; }      // SF_War.c:146: nobody flies in game_demo; add_ship's thrust
      if (this.fighters) this.fighters.link();
      if (this.mm) {
        // the mission's ships join the list, the docking details (setup_tables), the mission flags, and the game
        // starts in STATUS_ZOOMIN: status_register(STATUS_ZOOMIN, 256, 8)
        this.mm.link();
        ship.dockHook = () => this.mm.playerDocking();
        this.bonus.onChain = () => this.mm.chainUpdate();
        this.bonus.onClock2 = () => this.mm.clock2Update();
        this.combat.status = { status: 'zoomin', count: 256, dec: 8 };
      }
      ship.collisionHook = () => this.playerShipCollision();
      ship.fireHook = () => this.combat.fireBlock(ship);
      ship.deadHook = () => this.combat.deadFrame();
      // a map change = the next mission of the same game (control_startmission): player_performance, lives and the
      // status block carry over (the rack, fast crystals, megaship timer, clocks, bonus globals); the ships list
      // does not, so wing pods are lost (a running megaship gives back the saved count when it ends)
      if (opts.carry) {
        this.bonus.carryFrom(opts.carry.bonus);
        this.combat.lives = opts.carry.combat.lives;
        this.destr.score = opts.carry.destr.score;     // status.score: only control_startgame clears it
      }
      this.destr.onScore = (old, now) => this.combat.scoreAdded(old, now);
      this.feed = [];                                  // invented debug: crystals queued by keys 1..8
      this.laserHooks = {
        staticExplode: (grid, damage) => this.destr.staticExplode(grid, damage),
        // laser_update: bonus_collision_ref >= 2 && the player's laser && an object -> add_bonus_from_collision_box
        boxBonus: (grid) => { if (this.destr.bonusRef >= 2) bonus.addBonusFromCollisionBox(this.destr.bonusRef, grid); },
      };
      // Star3000.c ~591: "Update first frame always before loop": one update_frame(0) (no keys) without
      // status_updatestatus, before the mission loop's update_frame + status_updatestatus pairs
      if (!B) this.tick(new SF.PlayerControls(), { first: true });       // (game_demo has none: Star3000.c:1236-1276)
      this.ticks = 0;
    }
    // what a reference to an entry of the ships list reads. The C keeps raw pointers; in the original's battle that shows
    // (docs/07 58), everywhere else a ship that is gone stays what it was
    deref(e) { return this.raw ? this.ships.now(e) : e; }

    // invented (the page's free-roam switch): fighters on or off while a free flight runs. On: every hangar still
    // standing is filled, with the ship type and the ships' settings of the first mission on this map whose hangars launch
    // (the map's first mission often has none), 3 a hangar or that mission's number if it is higher, and they launch at
    // least as eagerly as at difficulty 200 (T/1 has 0: the default map's hangars would never open). Off: the hangars
    // are empty, fighters in the air fly on until they are shot; on again fills them. Returns how many can launch
    setFighters(on) {
      if (this.mm) return 0;                           // a mission has its fighters, always
      if (on && !this.fighters && SF.Fighters) { this.fighters = new SF.Fighters(this); this.fighters.link(); }
      if (on && this.fighters) {
        const D = root.SF_MISSIONS, src = D && D.missions.find((m) => m.map === this.world.name && m.hangarCapacity > 0);
        this.mission = Object.assign({}, this.mission, { hangarCapacity: Math.max(3, src ? src.hangarCapacity : 0) },
          src ? { shipLaunchGround: src.shipLaunchGround, performances: src.performances } : null);
      }
      this.combat.groundShipRate = Math.max(this.mission.difficulty >> 4, on ? 200 >> 4 : 0);
      if (this.fighters) this.fighters.patrols = on && this.destr.setId === SF.GRAPHICS_SET.SPACE ? { at: this.ticks + 750, n: 0 } : null;       // (in space: SF.Fighters.patrol)
      const P = this.world.poly, cap = on && this.fighters ? this.mission.hangarCapacity | 0 : 0; let n = 0;
      for (let i = 0; i < P.length; i++) if (P[i] === 7 || P[i] === 8) { this.destr.collision[(i & ~127) | ((i + 1) & 127)] = cap; n++; }
      this.destr.hangarCapacity = cap;
      return cap > 0 ? n : 0;
    }

    // ---- one original frame. ctrl: SF.PlayerControls (already updated from the keys this tick).
    // env: { camera: {x, y, z} cells (comets; the camera of the last drawn frame), canSee, pin () }
    tick(ctrl, env) { if (this.battle) this.battle.tick(ctrl, env); else this.frame(ctrl, env); }
    frame(ctrl, env) {
      env = env || {};
      const ship = this.ship;
      // can_see is written by the draw pass (lockPass); tests without a draw pass pass it in
      if (env.canSee !== undefined) ship.canSee = !!env.canSee;
      // Star3000.c: the weapon-select key runs control_selectweapon before update_frame
      if (ctrl.selectWeapon) { this.combat.selectWeapon(ctrl); ctrl.selectWeapon = false; }
      // Update_Frame.c ~469-495: the lock flags from the selected weapon (ATG / BEAM: ground, ATA / BEAM: air), off
      // while dead
      const W = SF.WEAPON, w = ctrl.weapon;
      this.atgSelected = ship.shields > 0 && (w === W.ATG || w === W.BEAM_LASER);
      this.ataSelected = ship.shields > 0 && (w === W.ATA || w === W.BEAM_LASER);
      this.combat.frameStart();                        // laser_counter toggle (ground lasers fire on alternate cells)
      this.world.dug.length = 0;
      this.bonus.frameStart();                         // bonus_collision_this_frame, update_bonus_crystal_adder
      SF.smokeTick();                                  // smoke_update's mushroom-cloud rng draws
      // frame order of Update_Frame.c: ... laser_update, bit_update, explosion_update, ground_update, then the
      // player's ship_control (which fires), then the other ships, then collision_update
      this.lasers.update(this.world, this.laserHooks);
      this.destr.bitUpdate();                          // bit_update
      this.destr.explosionUpdate();                    // explosion_update (chain reactions)
      this.combat.groundUpdate();                      // ground_update: guns and SAM sites fire back (gated inside)
      if (env.pin) env.pin();                          // scripted scene: hold the ship (invented debug)
      if (!this.battle || this.battle.joined || this.battle.ghost) ship.tick(ctrl);
      SF.groundState.podCounter = (SF.groundState.podCounter + 1) & 3;   // pod_counter: one pod fires a frame
      // the ships list (Update_Frame.c switch on type >> 4): PLAYERS_SHIP nothing, weapons, crystals, parachutes,
      // explosion sections
      this.ships.each((s) => {
        if (this.raw) { s.target = this.ships.now(s.target); s.hitBy = this.ships.now(s.hitBy); }
        switch (s.kind) {
          case 'player': break;
          case 'weapon': case 'pod': this.arsenal.weaponControl(s); break;
          case 'fighter': this.fighters.shipControl(s); break;   // SMALL_SHIP: ship_control (Update_Frame.c:648-650)
          case 'big': this.mm.bigShipControl(s); break;          // big_ship_control (mission mode)
          case 'sat': this.mm.satelliteControl(s); break;        // satellite_control (mission mode)
          case 'car': this.mm.carControl(s); break;              // car_control (mission mode)
          default: this.destr.shipControl(s); this.bonus.shipControl(s);
        }
      });
      if (this.mm) this.mm.dock.thisFrame = 0;         // Update_Frame.c ~686: docked.docked_this_frame = 0
      if (this.mm && this.mm.wing) this.mm.wing.after();         // invented (ownOrders)
      if (this.fighters && this.fighters.patrols) this.fighters.patrol();       // invented (fighters in free roam, in space)
      this.collisionUpdate();
      if (SF.destructionOptions && SF.destructionOptions.undermine) this.undermine();
      this.comets(env.camera);
      if (!env.first) {
        this.combat.statusCount();                     // status_updatestatus (after update_frame)
        this.bonus.statusUpdate();
        this.combat.statusUpdate();                    //   its STATUS_CONTINUE / STATUS_CRASHED parts
      }
      while (this.feed.length) this.bonus.addPickup(this.feed.shift());   // invented debug keys 1..8
      this.ticks++;
    }

    // ---- collision_update: what_hit_me cleared and dead ships go, armlink_resortlist(&lasers) and (&ships), then
    // armcol_collisioncheck (ship v ship; the player's ship is a list entry while alive)
    collisionUpdate() {
      // war_updatemissionships: the player's fire_request is cleared here in the original (the demo sets it from
      // the keys every frame, which is the same), hits_taken, the player's shield regeneration
      this.combat.warUpdate();
      // the dead pass (Collision_Update.c ~50-77), walked like the C: the next entry is saved BEFORE the current one
      // is handled (temp_ship) and the walk goes on from it; entries inserted between the two are not visited
      const items = this.ships.items;
      let i = 0;
      while (i < items.length && !items[i].alive) i++;
      while (i < items.length) {
        const s = items[i];
        let next = null;
        for (let j = i + 1; j < items.length; j++) if (items[j].alive) { next = items[j]; break; }
        s.whoHit = -1; s.hitBy = 0;                     // who_hit_me = -1, what_hit_me = 0
        if (s.kind === 'player' && this.ship.god && s.shields < this.ship.maxShields) s.shields = this.ship.maxShields;
        let track = null;
        if (s.shields <= 0) {
          if (s.kind === 'player') track = this.podTrack = { D: [], R: [] };
          switch (s.kind) {
            case 'player': this.combat.playerDeath(); break;      // explode_ship(PLAYERS_SHIP) + suspend
            case 'pod': s.owner.setPodBits(s.owner.podBits() & ~s.ref);   // the owner loses the pod bit
            // fall through
            case 'weapon': this.combat.explodeWeapon(s); break;
            case 'fighter': this.fighters.explodeShip(s); break; // explode_ship + control_registerdeath
            case 'big': this.mm.explodeShip(s); break;           // explode_ship + control_registerdeath (mission mode)
            case 'sat': this.mm.explodeSatellite(s); break;
            case 'car': this.mm.explodeCar(s); break;
            case 'section': case 'shipSection': this.destr.deadShip(s); break;
            default: this.bonus.deadShip(s);
          }
          this.podTrack = null;
        }
        if (!next) break;
        if (next.alive) { i = items.indexOf(next); continue; }
        // the saved next was deleted while the player's death was handled: a megaship death cancels the megaship,
        // which deletes every pod (bonus_deletewingpods, list order) and re-adds the saved number (add_wing_pod).
        // armlink_deleteitem frees a slot to the top of a LIFO free list (status 0), so the C loop ends at a freed
        // pod unless a re-added pod took its slot; then it goes on from that pod's (new, sorted) place (quirk 38)
        if (track) {
          const j = track.D.indexOf(next), nd = track.D.length, nr = track.R.length;
          if (j >= 0 && j >= nd - nr) { const r = track.R[nd - 1 - j]; i = items.indexOf(r); if (i >= 0) continue; }
        }
        break;                                          // the rest keep last frame's what/who_hit_me (sic)
      }
      this.ships.sweep();
      this.lasers.resort();
      this.ships.resort();
      // armcol_collisioncheck: ship v ship (what_hit_me for next frame) and laser v ship, then the laser hits
      if (this.raw) this.derefOwners();
      const hits = this.combat.armcol(this.ships.live());
      this.combat.laserHits(hits);
    }

    // armcol_collisioncheck compares addresses: an owner whose item was given away is the one who has it now
    derefOwners() {
      const now = (e) => this.ships.now(e);
      for (const s of this.ships.items) s.owner = now(s.owner);
      for (const L of this.lasers.items) { const o = L.owner = now(L.owner); if (typeof o === 'object' && !o.alive) o.owner = now(o.owner); }
    }

    // pod_counter (a power-on global: SF.groundState); kept readable here for the tests' contract
    get podCounter() { return SF.groundState.podCounter; }

    // ---- the draw pass's lock (Draw_Land.c draw_land, sf_lockon.js), after the frame, with the camera it ends with.
    // view: { x, y, z fixed point, cx, cy, cz 10-bit camera rotations, internal (cockpit) }
    lockPass(view) {
      if (this.battle && !this.battle.joined) return;  // (nobody flies: the director writes can_see)
      if (this.lock) this.lock.drawLand(this, view, { ata: this.ataSelected, atg: this.atgSelected, lastFire: this.ship.last_fire_request });
    }

    // ---- the player's small_ship_collision (Collision_Update.c ~345) for what armcol found last frame
    playerShipCollision() { this.combat.smallShipCollision(this.proxy); }
    // bonus_deletewingpods (SF_Bonus.c ~400): every WING_POD entry goes at once, its owner loses the pod bit
    deleteWingPods() {
      for (const s of this.ships.items) {
        if (!s.alive || s.type !== SF.WEAPON_TYPE.WING_POD) continue;
        s.owner.setPodBits(s.owner.podBits() & ~s.ref);
        this.ships.remove(s);
        if (this.podTrack) this.podTrack.D.push(s);    // (the dead pass follows the freed slots, collisionUpdate)
        this.arsenal.events.push({ type: 'podGone', e: s });
      }
    }
    // ---- invented, M6 director's cut (from antigravity/src/buildings.js onTerrainCarved, UNDERMINE_THRESHOLD 6):
    // an object whose ground sinks 6+ height steps below the map's original height at its centre vertex, at two of
    // its four corner vertices (2ox +- 1, 2oy +- 1), or 7+ at any of them, collapses (static_explode 255). Checked
    // for the objects next to every cell dug this tick. The original only kills objects on dug cells (dent_ground).
    // Like Antigravity (it skips destroyed buildings), rubble / replacement ids and STATIC_EXPLODE_NOT objects are
    // left alone, and the event only fires when the object changed.
    undermine() {
      const W = this.world, dug = W.dug, H = W.height, O = W.orig, P = W.poly, seen = new Set();
      const D = this.destr, skip = D.replacementIds();
      const drop = (x, y) => { const i = ((y & 255) << 8) | (x & 255); return O[i] - H[i]; };
      for (let k = 0; k < dug.length; k += 2) {
        const cx = dug[k], cy = dug[k + 1];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const ox = ((cx + dx) >> 1) & 127, oy = ((cy + dy) >> 1) & 127, g = (oy << 7) | ox;
          if (seen.has(g)) continue;
          seen.add(g);
          const t = P[g];
          if (t === 0 || t >= 60 || skip.has(t)) continue;
          const r = D.recipe(t);
          if (r && r[3]) continue;
          const x = ox << 1, y = oy << 1, c = drop(x, y);
          const corners = [drop(x - 1, y - 1), drop(x + 1, y - 1), drop(x - 1, y + 1), drop(x + 1, y + 1)];
          const sunk = corners.filter((d) => d >= 6).length, max = Math.max(c, ...corners);
          if (c >= 6 || sunk >= 2 || max >= 7) {
            D.staticExplode(g, 255);
            if (P[g] !== t) D.events.push({ type: 'undermined', ox, oy });
          }
        }
      }
    }

    // the number of WING_POD entries in the list (bonus_megasetup_start counts them)
    countWingPods() { let n = 0; for (const s of this.ships.items) if (s.alive && s.type === SF.WEAPON_TYPE.WING_POD) n++; return n; }

    // Update_Frame.c end of frame, random comets: arm_random() & 1023 < comet_rate (always drawn), camera above 64
    // cells (0 on Darkworld set) -> a falling COMET bit around the camera (it digs like any debris bit)
    comets(cam) {
      const rate = COMET_RATE[this.world.graphics] || 0;
      if ((SF.rng.next() & 1023) >= rate) return;
      if (!cam) return;
      const P = P24;
      const camZ = Math.round(cam.z * P), limit = this.destr.setId === SF.GRAPHICS_SET.DEATH_STAR ? 0 : 64 * P;
      if (!(camZ > limit)) return;
      let z = camZ + 20 * P; if (z > 120 * P) z = 120 * P;
      const rng = SF.rng, cx = SF.toFixed24(cam.x), cy = SF.toFixed24(cam.y);
      // the compiler evaluates add_bit's arguments right to left (Update_Frame.c.o ~0xbdc-0xc34): yv, xv, y, x
      const yv = (rng.next() & (P - 1)) - (P >> 1), xv = (rng.next() & (P - 1)) - (P >> 1);
      const y = (cy + (rng.next() & (64 * P - 1)) - 32 * P) >>> 0, x = (cx + (rng.next() & (64 * P - 1)) - 32 * P) >>> 0;
      this.destr.addBit(x, y, z, xv, yv, -(1 << 18), 2, 2, 1, 0, 0, SF.EXPLOSION_STYLE.COMET);
    }
  }
  SF.Game = Game;
})(typeof window !== 'undefined' ? window : globalThis);
