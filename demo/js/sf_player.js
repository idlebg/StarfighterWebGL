// sf_player.js — the player's fighter: joypad control ramp (Update_Frame.c), flight model (Ship_Control.c
// ship_control), hill bounce (Ship_Control.c check_shippy_collision) and damage states (Ship_Command.c
// small_ship_damaged / small_fighter_damage_wobble). All integer maths in the original units:
//   angles 20-bit (1 << 20 = turn), speed 4096 = 1 cell per frame, velocities/z in 1 << 24 per cell.
// Positions are kept as float cells (x_pos / 2^24) — exact for these magnitudes.
(function (root) {
  'use strict';
  const SF = root.SF;
  const P24 = 16777216, P21 = 2097152;

  // Ship_Struct.h
  const DAMAGE = { NOTHING: 0, SLIGHT: 1, MEDIUM: 2, BAD: 3, VERY_BAD: 4 };
  const DAMAGE_COUNTER = [0, 30, 50, 70, 90];
  const DAMAGE_HILL_BOUNCE_BIT = 1 << 8;
  SF.DAMAGE = DAMAGE;
  SF.DAMAGE_NAMES = ['none', 'slight', 'medium', 'bad', 'very bad'];
  // invented (gameplay options flight feel): each defaults to false (exact 1995 integer ship_control)
  SF.flightOptions = SF.flightOptions || {
    fineControl: false,   // continuous double-precision aim rotation + sub-unit angle accumulators (eliminates 0.8 deg snap & <26 stick deadzone)
    agileTurn: false,     // higher high-speed turn floor (608 vs 320), gentler speed-turn falloff, smoothed low-control turn floor (speed & drag unchanged)
    highGrip: false,      // travel vector closes 7/8 of nose delta per tick (7x less sideslip; speed & climb gravity unchanged)
    softBounce: false,    // fixes quirk #8 rebound steering lock-out counter (7-22 frames vs 29-240; ground-hit damage stays original)
    steadyNose: false,    // quirk #10: no nose drop when a damage wobble reads in front of the cosine table (sf_fixed.js); in no
                          // preset: the page has it on in every preset, as it always flew (docs/07 quirk 10)
  };
  // invented (agileTurn): the control level the turn rates use. The original multiplies by 1 + level / 8, so a new game
  // (level 0) turns slowest; agileTurn starts at the original's level 2 and spreads the 7 awards evenly up to its level
  // 7. (gameplay options had max(2, level): the first two awards then changed nothing.) ship_control and the mouse both use it
  SF.controlLevel = function (level, agile) { return agile ? 2 + level * 5 / 7 : level; };
  const ROT_RAD = (Math.PI * 2) / (1 << 20), RAD_ROT = (1 << 20) / (Math.PI * 2);

  // ---------------------------------------------------------------------------------------------
  // Update_Frame.c, digital joypad path (configuration.control_method == 0). Keys are read once per tick.
  class PlayerControls {
    constructor() {
      this.x = 0; this.y = 0; this.z = 0; this.thrust = 0; this.invertPitch = false; this.thrustLock = false;
      this.weapon = 0; this.fire = null;     // status.weapon (selected, Tab cycles), fire request this tick
      this.selectWeapon = false;             // Tab pressed: control_selectweapon before the next frame
    }
    reset() { this.x = 0; this.y = 0; this.thrust = 0; }       // shields <= 0: x, y, thrust cleared (z is not)
    update(input) {
      const k = (action) => SF.keyDown(action, input);          // which keys: SF.FLIGHT_KEYS, sf_keys.js
      // engine key: +256 a frame up to 1024, else decays (x - x/4 - 128)
      if (k('thrust') || this.thrustLock) {
        this.thrust += 256; if (this.thrust > 1024) this.thrust = 1024;
      } else {
        this.thrust -= this.thrust >> 2; this.thrust -= 128; if (this.thrust < 0) this.thrust = 0;
      }
      if (SF.controlOptions && SF.controlOptions.proStickPad) {
        // Update_Frame.c:405-425 proportional pro_stick slew (+-160/frame stick, clean zero snap; engine thrust uses classic ramp above)
        const wantX = (k('rollLeft') ? 1024 : 0) + (k('rollRight') ? -1024 : 0);
        const wantY = (k('pitchUp') ? 1024 : 0) + (k('pitchDown') ? -1024 : 0);
        const wantZ = (k('rudderLeft') ? 1024 : 0) + (k('rudderRight') ? -1024 : 0);
        this.x = SF.clamp(this.x + SF.clamp(wantX - this.x, -160, 160), -1024, 1024);
        this.y = SF.clamp(this.y + SF.clamp(wantY - this.y, -160, 160), -1024, 1024);
        this.z = SF.clamp(this.z + SF.clamp(wantZ - this.z, -160, 160), -1024, 1024);
        this.brake = k('brake');
        this.fire = k('ecm') ? 7 : k('fire') ? this.weapon : k('laser') ? 0 : null;
        return;
      }
      // ControlRight lowers x_control (right = negative); pushing against the current roll recentres faster
      if (k('rollRight')) { if (this.x > 0) { this.x -= 64; this.x -= this.x >> 1; } else { this.x -= 64; this.x += this.x >> 2; } }
      if (k('rollLeft')) { if (this.x < 0) { this.x += 64; this.x -= this.x >> 1; } else { this.x += 64; this.x += this.x >> 2; } }
      // ControlUp lowers y_control = nose down (FLIGHT_FLIP off)
      if (k('pitchDown')) { if (this.y > 0) { this.y -= 64; this.y -= this.y >> 1; } else { this.y -= 64; this.y += this.y >> 2; } }
      if (k('pitchUp')) { if (this.y < 0) { this.y += 64; this.y -= this.y >> 1; } else { this.y += 64; this.y += this.y >> 2; } }
      // invented: rudder on Q/E. The joypad never sets players_z_control (only the auto-centre touches it);
      // same ramp as the roll axis. Positive z_control = nose to the left.
      if (k('rudderRight')) { if (this.z > 0) { this.z -= 64; this.z -= this.z >> 1; } else { this.z -= 64; this.z += this.z >> 2; } }
      if (k('rudderLeft')) { if (this.z < 0) { this.z += 64; this.z -= this.z >> 1; } else { this.z += 64; this.z += this.z >> 2; } }
      // auto centre, then limit to +-1024
      this.x -= this.x >> 3; this.y -= this.y >> 3; this.z -= this.z >> 3;
      this.x = SF.clamp(this.x, -1024, 1024); this.y = SF.clamp(this.y, -1024, 1024); this.z = SF.clamp(this.z, -1024, 1024);
      this.brake = k('brake');                                  // invented
      // fire: Space = selected weapon (status.weapon), F = laser always (invented key). Held = fire every frame
      // the delay allows, like the pad's fire button.
      // invented key B = the original's separate ECM button (FLIGHT_FIRE_ECM: fire_request = WEAPON_ECM, checked last)
      this.fire = k('ecm') ? 7 : k('fire') ? this.weapon : k('laser') ? 0 : null;
    }
  }
  SF.PlayerControls = PlayerControls;

  // ---------------------------------------------------------------------------------------------
  class Ship {
    // perf: performance_data levels { engine, control, shields } 1..7
    constructor(world, perf) {
      this.world = world;
      this.perf = Object.assign({ engine: 3, control: 3, shields: 3 }, perf || {});   // invented defaults
      // performance_data weapons[] (Ship_Struct.h ids): laser level 0..7, then ammo counts. invented start values
      // (the mission file sets them; missions are not loaded): laser level 1, no other weapons yet.
      if (!this.perf.weapons) this.perf.weapons = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      this.lasers = null;           // SF.LaserList, set by sf_main (the player fires into it)
      this.ref = SF.PLAYER_REF;     // stands in for the ship_stack pointer: lasers never hit their owner
      this.who_owns_me = 0;         // a number never equal to a grid ref (add_ship sets who_owns_me = the ship itself;
                                    // the ships-list record SF.PlayerRecord carries that object owner)
      this.normalPerf = null;       // while the megaship is on: the player's own block (perf = player_megaperformance)
      this.podBits = 0;             // ship->ref: POD_1..POD_4 bits of the wing pods flying with it (M5)
      this.game = null;             // SF.Game (sf_game.js): the ships list, arsenal and combat it lives in
      this.collisionHook = null;    // small_ship_collision when what_hit_me != 0 (SF.Game)
      this.fireHook = null;         // the ship_control fire block (SF.Game -> SF.Combat.fireBlock)
      this.deadHook = null;         // Update_Frame.c dead branch (SF.Game -> SF.Combat.deadFrame)
      this.dockHook = null;         // mission mode: update_docking (SF.Mission.playerDocking); true = docking this frame
      this.deadPlayerCounter = 0;   // Update_Frame.c dead_player_counter (frames since the death, while dead)
      this.events = [];             // { type, ... } for HUD / fx: 'thud', 'downgrade', 'smoke', 'dent', 'destroyed'
      this.god = false;
      this.spawn(128, 128, 8);
    }

    // invented: spawn `alt` cells above the highest ground within 24 cells, heading 0
    spawn(x, y, alt) {
      this.x = SF.wrap(x); this.y = SF.wrap(y);
      let top = SF.FLOOR;
      for (let dy = -24; dy <= 24; dy += 2) for (let dx = -24; dx <= 24; dx += 2) top = Math.max(top, this.world.h(Math.floor(x) + dx, Math.floor(y) + dy));
      this.z = SF.heightToCells(top) + alt;              // cells above floor
      this.x_rot = 0; this.y_rot = 0; this.z_rot = 0;   // heading, pitch, roll
      this.x_dir = 0; this.y_dir = 0;                    // direction of travel (lags the nose)
      this.speed = 2048;                                 // invented launch speed
      this.x_vel = 0; this.y_vel = 0; this.z_vel = 0;
      this.x_control = 0; this.y_control = 0; this.z_control = 0; this.thrust_control = 0;
      this.z_roller = 0; this.damage = DAMAGE.NOTHING; this.damage_counter = 0;
      this.shields = this.perf.shields << 5;             // shields << 5 (SF_Bonus.c)
      this.counter = 0;                                  // fire delay (ship->counter)
      this.fire_request = SF.WEAPON ? SF.WEAPON.NOTHING : 255;
      this.last_fire_request = 255;                      // copied from fire_request by war_updatemissionships
      this._fxr = 0; this._fyr = 0; this._fzr = 0;       // invented: sub-unit 20-bit angle residuals for fineControl
      this.savePrev();
    }
    get maxShields() { return this.perf.shields << 5; }
    // the player is dead (shields <= 0) from the hit until STATUS_CRASHED puts it back (SF_Status.c)
    get dead() { return this.shields <= 0; }
    // wing pods: bits of ship->ref (bonus_wingpod counts them), entries of the ships list (Weapons.c)
    get pods() { const b = this.podBits; return (b & 1) + ((b >> 1) & 1) + ((b >> 2) & 1) + ((b >> 3) & 1); }
    podCount() { return this.pods; }
    addWingPod() { return this.game ? this.game.arsenal.addWingPod(this.game.proxy) : null; }   // add_wing_pod
    deleteWingPods() { if (this.game) this.game.deleteWingPods(); }                             // bonus_deletewingpods
    savePrev() {
      this.p = { x: this.x, y: this.y, z: this.z, h: this.x_rot, pi: this.y_rot, r: this.z_rot };
    }

    // one 25 Hz frame
    tick(ctrl) {
      this.savePrev();
      // Update_Frame.c copies the pad state into the ship each frame (FLIGHT_FLIP inverts y)
      const inList = !this.game || !this.game.proxy.suspended;
      if (this.god && inList && this.shields < this.maxShields) this.shields = this.maxShields;
      if (this.shields > 0) {
        this.x_control = ctrl.x; this.y_control = ctrl.invertPitch ? -ctrl.y : ctrl.y;
        this.z_control = ctrl.z; this.thrust_control = ctrl.thrust;
        // Update_Frame.c: the fire key sets fire_request = last_fire_request = status.weapon (Space),
        // FLIGHT_FIRE_ECM -> ECM; the demo adds F = laser whatever is selected (invented key). A key only SETS the
        // request; war_updatemissionships clears it every frame while the ship is in the ships list. A suspended
        // ship (the megaship-death ghost, docs/07) is not, so one press latches its request until the respawn.
        if (ctrl.fire != null) { this.fire_request = ctrl.fire; this.last_fire_request = ctrl.fire; }
        else if (!this.game) this.fire_request = 255;   // (no game, unit tests: nothing clears it)
        if (this.turret) this.turretControl(); else this.shipControl(ctrl);
        this.deadPlayerCounter = 0;                      // Update_Frame.c: dead_player_counter = 0
      } else {
        // the player is dead: fire_request = WEAPON_NOTHING, the control rates reset (z is not), ship_control is
        // not called; the dead branch moves the wreck and keeps it exploding (Update_Frame.c ~490 / ~562)
        ctrl.reset(); this.x_control = 0; this.y_control = 0; this.z_control = ctrl.z; this.thrust_control = 0;
        this.fire_request = 255;
        if (this.deadHook) this.deadHook();
      }
    }

    // ---- ship_control (Ship_Control.c ~183-480), player path; in space (world.space) no gravity, no ground, no ceiling ----
    shipControl(ctrl) {
      const RL = SF.ROT_LIMIT, sinT = SF.sinT, cosT = SF.cosT, w0 = this.world;
      // Check ship collisions: if (ship->what_hit_me != 0) small_ship_collision(ship) (crystals, parachutes, M5: more)
      if (this.collisionHook) this.collisionHook(this);
      // Update the docking details for the players ship (Ship_Control.c ~216): while it is in a docking bay or
      // docked, update_docking moves it and nothing else of ship_control runs
      if (this.dockHook && this.dockHook()) { this.fire_request = 255; this.last_fire_request = 255; return; }
      if (this.damage !== DAMAGE.NOTHING) this.smallShipDamaged();
      const FO = SF.flightOptions;
      const agile = !!(FO && FO.agileTurn), fine = !!(FO && FO.fineControl);
      const grip = !!(FO && FO.highGrip), softB = !!(FO && FO.softBounce);

      // speed based control rate: the faster you go the slower you turn
      let t = agile ? (1024 - (this.speed >> 3)) : (1024 - (this.speed >> 2));
      const minTurn = agile ? 608 : 320;
      if (t < minTurn) t = minTurn;
      const c = SF.controlLevel(this.perf.control, agile);
      const turnScale = t;
      const xc = ((this.x_control + ((this.x_control * c) >> 3)) * t) >> 11;
      const yc = ((this.y_control + ((this.y_control * c) >> 3)) * t) >> 11;
      const zc = ((this.z_control + ((this.z_control * c) >> 3)) * t) >> 11;

      // friction on speed, extra while steering (raw controls)
      t = Math.abs(this.x_control) + Math.abs(this.y_control) + Math.abs(this.z_control);
      this.speed -= (this.speed >> 7) + ((this.speed * t) >> 16);
      // gravity on speed (not in space)
      if (!w0.space) this.speed -= sinT(this.y_dir >> 10) >> 8;
      // minimum speed: settles back to 256
      if (this.speed < 256) {
        this.speed -= this.speed >> 3; this.speed += 64;
        if (this.speed > 256) this.speed = 256;
      }
      // invented: air brake (Ctrl) — drag towards the minimum speed
      if (ctrl && ctrl.brake && this.speed > 256) this.speed -= Math.max(16, this.speed >> 4);

      if (fine) {
        // Continuous double-precision equivalent of rotateNode + targetFinder + bank-to-turn with fractional accumulators
        const mult = (1 + c * 0.125) * (turnScale / 2048);
        const xcf = this.x_control * mult, ycf = this.y_control * mult, zcf = this.z_control * mult;
        let xrC = this.x_rot + (this._fxr || 0), yrC = this.y_rot + (this._fyr || 0), zrC = this.z_rot + (this._fzr || 0);
        const hr = xrC * ROT_RAD, pr = yrC * ROT_RAD, rr = zrC * ROT_RAD;
        const ch = Math.cos(hr), sh = Math.sin(hr), cp = Math.cos(pr), sp = Math.sin(pr), cr = Math.cos(rr), sr = Math.sin(rr);
        const vx = zcf * 0.25, vy = 1024.0, vz = ycf * 0.25;
        const vx1 = vx * cr + vz * sr, vz1 = -vx * sr + vz * cr;
        const vy2 = vy * cp - vz1 * sp, vz2 = vy * sp + vz1 * cp;
        const nx = vx1 * ch - vy2 * sh, ny = -(vx1 * sh + vy2 * ch), nz = vz2;
        let tgtX = Math.atan2(-nx, -ny) * RAD_ROT;
        if (tgtX < 0) tgtX += SF.ROT;
        let tgtY = Math.atan2(nz, Math.hypot(nx, ny)) * RAD_ROT;
        if (tgtY < 0) tgtY += SF.ROT;
        let dh = xrC - tgtX;
        if (dh > 512 * 1024) dh -= SF.ROT; else if (dh < -512 * 1024) dh += SF.ROT;
        zrC += sp * (dh * 0.25) * 4.0;
        const prNew = tgtY * ROT_RAD, zrMid = zrC * ROT_RAD;
        xrC = tgtX - Math.sin(zrMid) * Math.cos(prNew) * 4096.0;
        yrC = tgtY;
        zrC = zrC + this.z_roller + xcf * 64.0;
        this.z_roller -= this.z_roller >> 2;
        const wrapRot = (v) => ((v % SF.ROT) + SF.ROT) % SF.ROT;
        xrC = wrapRot(xrC); yrC = wrapRot(yrC); zrC = wrapRot(zrC);
        const xi = Math.round(xrC), yi = Math.round(yrC), zi = Math.round(zrC);
        this.x_rot = xi & RL; this.y_rot = yi & RL; this.z_rot = zi & RL;
        this._fxr = xrC - xi; this._fyr = yrC - yi; this._fzr = zrC - zi;
      } else {
        // rotate the aim node (x = rudder, y = ahead, z = pitch) by the ship, then point the nose at it
        const node = SF.rotateNode(zc << 10, 1 << 22, yc << 10, this.x_rot, this.y_rot, this.z_rot, this._n || (this._n = [0, 0, 0]));
        const tgt = SF.targetFinder(node[0], node[1], node[2], this._t || (this._t = [0, 0]));
        // when the heading flips over the top/bottom the roll must follow: roll += dHeading * sin(pitch)
        t = SF.rotDelta(this.x_rot - tgt[0]) >> 2;
        this.z_rot = (this.z_rot + ((sinT(this.y_rot >> 10) * t) >> 10)) & RL;
        this.x_rot = tgt[0];
        this.y_rot = tgt[1];
        // bank-to-turn: heading -= sin(roll) * cos(pitch)
        this.x_rot = (this.x_rot - ((sinT(this.z_rot >> 10) * cosT(this.y_rot >> 10)) >> 12)) & RL;
        // roll from the stick plus the hit jolt (z_roller), which decays by 1/4 a frame
        this.z_rot = (this.z_roller + this.z_rot + (xc << 6)) & RL;
        this.z_roller -= this.z_roller >> 2;
      }

      if ((this.damage & DAMAGE_HILL_BOUNCE_BIT) !== DAMAGE_HILL_BOUNCE_BIT) {
        // direction of travel follows the nose by half (or 7/8 with highGrip) the difference a frame
        if (grip) {
          t = SF.rotDelta(this.x_dir - this.x_rot); this.x_dir = (this.x_dir - (t - (t >> 3))) & RL;
          t = SF.rotDelta(this.y_dir - this.y_rot); this.y_dir = (this.y_dir - (t - (t >> 3))) & RL;
        } else {
          t = SF.rotDelta(this.x_dir - this.x_rot); this.x_dir = (this.x_dir - (t >> 1)) & RL;
          t = SF.rotDelta(this.y_dir - this.y_rot); this.y_dir = (this.y_dir - (t >> 1)) & RL;
        }
      } else if (softB) {
        // softBounce: in the short rebound window the nose swings out along the bounce by a quarter a tick (the original: a
        // sixteenth) and the direction follows the nose by an eighth, so the stick already steers. (gameplay options let the
        // direction follow a nose that still pointed into the hill: twice the original's hits in one crash)
        t = SF.rotDelta(this.x_dir - this.x_rot);
        this.x_dir = (this.x_dir - (t >> 3)) & RL; this.x_rot = (this.x_rot + (t >> 2)) & RL;
        t = SF.rotDelta(this.y_dir - this.y_rot);
        this.y_dir = (this.y_dir - (t >> 3)) & RL; this.y_rot = (this.y_rot + (t >> 2)) & RL;
      } else {
        // just bounced off a hill: direction barely follows the nose, the nose drifts towards the direction
        t = SF.rotDelta(this.x_dir - this.x_rot);
        this.x_dir = (this.x_dir - (t >> 6)) & RL; this.x_rot = (this.x_rot + (t >> 4)) & RL;
        t = SF.rotDelta(this.y_dir - this.y_rot);
        this.y_dir = (this.y_dir - (t >> 6)) & RL; this.y_rot = (this.y_rot + (t >> 4)) & RL;
      }

      this.calcVelocity();
      this.x = SF.wrap(this.x + this.x_vel / P24);
      this.y = SF.wrap(this.y + this.y_vel / P24);
      this.z += this.z_vel / P24;

      if (!w0.space) this.checkShippyCollision(); else if (this.z >= 128 || this.z < -128) this.z -= 256 * Math.floor((this.z + 128) / 256);      // (z_pos is an int32)
      // check_collision against ground objects n' ground (Ship_Control.c ~410): ramming. Damage |speed| >> 3 to
      // both the object's hit counter and the shields, speed and velocity reversed, the ship taken back 2 steps.
      // (The hills branch is rare for the player: check_shippy_collision has just lifted it 1/64 cell, but the dent it
      // then makes can raise the sampled ground above that: docs/07 quirk 6. 4 times in the 600,000 oracle frames.)
      if (w0.objectHit) {
        const sxp = SF.toFixed24(this.x), syp = SF.toFixed24(this.y), szp = Math.round(this.z * P24);
        let cc = w0.checkCollision(sxp, syp, szp);
        // invented (gameplay options fittedHitbox): probe nose and left/right wingtips against static object boxes so wings clip buildings
        if (cc === 0 && SF.combatOptions && SF.combatOptions.fittedHitbox) {
          const k = SF.combatOptions.hitboxScale || 1;
          const noseY = Math.round(0.187 * P24 * k), wingX = Math.round(0.166 * P24 * k), wingY = Math.round(-0.047 * P24 * k);
          const probes = [[0, noseY, 0], [wingX, wingY, 0], [-wingX, wingY, 0]];
          const pn = this._pn || (this._pn = [0, 0, 0]);
          for (let pi = 0; pi < 3; pi++) {
            const pr = probes[pi];
            SF.rotateNode(pr[0], pr[1], pr[2], this.x_rot, this.y_rot, this.z_rot, pn);
            const pcc = w0.checkCollision((sxp + pn[0]) >>> 0, (syp + pn[1]) >>> 0, (szp + pn[2]) | 0);
            if (pcc > 0 && pcc !== this.who_owns_me) { cc = pcc; break; }
          }
        }
        if (cc !== 0 && cc !== this.who_owns_me) {
          let t = this.speed >> 3; if (t < 0) t = -t;
          if (cc > 0) { if (w0.staticExplode) w0.staticExplode(cc, t); }
          else w0.dig(this.x, this.y, t);
          let pDmg = t;
          if (cc > 0 && SF.playerDamage) pDmg = SF.playerDamage(this, pDmg, true);
          if (this.god) {
            if (this.shields < this.maxShields) this.shields = this.maxShields;
          } else {
            this.shields -= pDmg;
            if (pDmg > 16 && (SF.rng.next() & 3) === 0) SF.downgradeShip(this, (pDmg - 16) >> 4);
          }
          this.speed = -this.speed;
          this.x_vel = -this.x_vel; this.y_vel = -this.y_vel; this.z_vel = -this.z_vel;
          this.x = SF.wrap(this.x + 2 * this.x_vel / P24); this.y = SF.wrap(this.y + 2 * this.y_vel / P24); this.z += 2 * this.z_vel / P24;
          this.events.push({ type: 'thud' }); this.events.push({ type: 'ram', damage: this.god ? 0 : pDmg, impact: t, grid: cc });
        }
      }

      // max height limit: above 100 cells the nose is pushed down, hard clamp at 124
      if (this.z > 100 && !w0.space) {
        if (this.z > 124) this.z = 124;
        this.y_rot = (this.y_rot - 8192) & RL;
      }
      // thrust (applied after the move, i.e. for next frame)
      if (this.thrust_control > 0) {
        this.speed += ((20 + (this.perf.engine << 2)) * this.thrust_control) >> 10;
        // fighter_thrusters (Smoke_Control.c) when the ship can be seen: per thruster point (the player's model has
        // 2) a thrust_control > (arm_random() & 1023) roll, then add_smoke(SMALL_THRUSTER_SMOKE) (1 draw). The
        // smoke itself is the demo's exhaust plume. canSee: the player's can_see, written by the draw pass
        // (sf_lockon.js; the turret tests pass it in).
        if (this.canSee) for (let k = 0; k < 2; k++) if (this.thrust_control > (SF.rng.next() & 1023)) SF.addSmoke('SMALL_THRUSTER');
      }

      // weapons (Ship_Control.c ~488): the fire delay counts down; fire when it is 0 (SF.Combat.fireBlock: ammo,
      // lock, every weapon, the beam laser). Without a game (unit tests) only the laser.
      if (this.fireHook) this.fireHook();
      else {
        if (this.counter > 0) this.counter -= 1;
        if (this.fire_request === 0 && this.counter === 0 && this.lasers) {      // WEAPON_LASER: small_fighter_lasers
          const shots = SF.fireSmallFighterLasers(this.lasers, this, SF.PLAYER_LASER_POINTS, this.ref);
          this.events.push({ type: 'fire', weapon: 0, shots });
        }
      }

      if (this.god && this.shields < this.maxShields) this.shields = this.maxShields;   // invented debug
    }

    // invented (oracle tests only, SF.Game opts.turret): ship_control without the flight model. The pose is set by
    // the test between frames; the ship keeps its collision (small_ship_collision), damage state (small_ship_damaged,
    // rng) and fire block, in ship_control's order. tests/flight_test.js covers the flight model on its own.
    turretControl() {
      if (this.collisionHook) this.collisionHook(this);
      if (this.dockHook && this.dockHook()) { this.fire_request = 255; this.last_fire_request = 255; return; }
      if (this.damage !== DAMAGE.NOTHING) this.smallShipDamaged();
      if (this.fireHook) this.fireHook();
      if (this.god && this.shields < this.maxShields) this.shields = this.maxShields;   // invented debug
    }

    calcVelocity() {
      if (SF.flightOptions && SF.flightOptions.fineControl) {
        const hr = this.x_dir * ROT_RAD, pr = this.y_dir * ROT_RAD, cp = Math.cos(pr);
        this.x_vel = -Math.round(Math.sin(hr) * cp * 4096 * this.speed);
        this.y_vel = -Math.round(Math.cos(hr) * cp * 4096 * this.speed);
        this.z_vel = Math.round(Math.sin(pr) * 4096 * this.speed);
        return;
      }
      const s = SF.sinT, c = SF.cosT, xd = this.x_dir >> 10, yd = this.y_dir >> 10;
      // 4096 speed = 1 cell per frame
      this.x_vel = -(((s(xd) * c(yd)) >> 12) * this.speed);
      this.y_vel = -(((c(xd) * c(yd)) >> 12) * this.speed);
      this.z_vel = s(yd) * this.speed;
    }

    // ---- check_shippy_collision (Ship_Control.c ~671): lift, reflect off the slope, damage, dent ----
    checkShippyCollision() {
      const RL = SF.ROT_LIMIT, w = this.world;
      const zpos = Math.round(this.z * P24);
      const ground = w.findHeight(this.x, this.y) * P21;            // find_ground_height, z_pos units
      if (ground < zpos) return;
      this.events.push({ type: 'thud' });
      this.z = (ground + (1 << 18)) / P24;
      // ground height half a cell ahead (along the nose)
      const hx = this.x - (SF.sinT(this.x_rot >> 10) << 11) / P24, hy = this.y - (SF.cosT(this.x_rot >> 10) << 11) / P24;
      let ht = w.findHeight(hx, hy) * P21;
      ht = Math.floor((ht - ground) / 1024);                          // >> 10
      // reflect the climb angle off the slope angle
      const slopeRot = SF.findRotation(-ht, 1 << 13);
      const newRot = ((slopeRot << 1) - this.y_dir) & RL;
      const rotTemp = (newRot - this.y_dir) & RL;
      this.y_dir = newRot;
      let damage = (-(SF.cosT(rotTemp >> 10) - 4096) * this.speed) >> 14;
      if (damage < 0) damage = -damage;
      if (this.god) {
        if (this.shields < this.maxShields) this.shields = this.maxShields;
      } else {
        this.shields -= damage;
        if (damage > 16 && (SF.rng.next() & 3) === 0) SF.downgradeShip(this, (damage - 16) >> 4);
      }
      const depth = 1 + (damage >> 6);
      if (w.dig) w.dig(this.x, this.y, depth);
      // damage: what the shields lost (0 in god mode); impact: how hard the hit was, for the picture and the sound
      this.events.push({ type: 'dent', depth, damage: this.god ? 0 : damage, impact: damage });
      const level = 1 + (damage >> 7);
      const st = level >= DAMAGE.VERY_BAD ? DAMAGE.VERY_BAD : level;
      this.damage = DAMAGE_HILL_BOUNCE_BIT + st;
      this.damage_counter = DAMAGE_COUNTER[st];
      // nose swings a quarter of the way towards the new direction
      let t = SF.rotDelta(this.x_dir - this.x_rot); this.x_rot = (this.x_rot + (t >> 2)) & RL;
      t = SF.rotDelta(this.y_dir - this.y_rot); this.y_rot = (this.y_rot + (t >> 2)) & RL;
      this.speed = this.speed - (this.speed >> 3);
      this.calcVelocity();
    }

    // ---- small_ship_damaged (Ship_Command.c ~130) ----
    smallShipDamaged() {
      const rng = SF.rng;
      this.damage_counter -= 1;
      const softB = !!(SF.flightOptions && SF.flightOptions.softBounce);
      // original "half value" test: only true at the very start, so the rebound bit stays (docs/07 #8);
      // softBounce clears the rebound bit after the first quarter of the counter (~7..22 frames instead of 29..240)
      const half = (c) => softB ? (this.damage_counter <= ((c * 3) >> 2)) : ((this.damage_counter >> 1) === (c >> 1));
      switch (this.damage & 127) {
        case DAMAGE.SLIGHT:
          this.wobble(1 + (rng.next() & 1));
          if (this.damage_counter <= 0) { this.damage = DAMAGE.NOTHING; this.damage_counter = 0; }
          if (half(30)) this.damage &= 127;
          break;
        case DAMAGE.MEDIUM:
          this.wobble(2 + (rng.next() & 1));
          if (this.damage_counter <= 0) {
            if ((rng.next() & 1) === 0) { this.damage = DAMAGE.SLIGHT; this.damage_counter = 30; }
            else { this.damage = DAMAGE.NOTHING; this.damage_counter = 0; }
          }
          if (half(50)) this.damage &= 127;
          break;
        case DAMAGE.BAD:
          this.wobble(3 + (rng.next() & 3));
          if (this.damage_counter <= 0) {
            if ((rng.next() & 1) === 0) { this.damage = DAMAGE.SLIGHT; this.damage_counter = 30; }
            else { this.damage = DAMAGE.MEDIUM; this.damage_counter = 50; }
          }
          if (half(70)) this.damage &= 127;
          break;
        case DAMAGE.VERY_BAD:
          this.wobble(5 + (rng.next() & 3));
          // "make their y direction head down": the test (y_dir < 90 deg && y_dir > 270 deg) can never be true,
          // so it always takes the second branch. Not masked, like the original.
          if (this.y_dir < 256 * 1024 && this.y_dir > 3 * 256 * 1024) this.y_dir += 128 * (rng.next() & 1023);
          else this.y_dir -= 128 * (rng.next() & 1023);
          if (this.damage_counter <= 0) {
            if ((rng.next() & 1) === 0) { this.damage = DAMAGE.BAD; this.damage_counter = 70; }
            else { this.damage = DAMAGE.MEDIUM; this.damage_counter = 50; }
          }
          if (half(90)) this.damage &= 127;
          break;
      }
    }

    // small_fighter_damage_wobble(ship, how_bad 1..8)
    wobble(how) {
      const rng = SF.rng;
      if (this.z_roller >= 0) this.z_roller += how * ((rng.next() & 4095) - 512);
      else this.z_roller -= how * ((rng.next() & 4095) - 512);
      this.thrust_control += how * ((rng.next() & 63) - 32);
      this.y_rot += how * ((rng.next() & 1023) - 512);               // not masked in the original either
      this.x_control -= ((how * (rng.next() & 127)) * this.x_control) >> 10;
      this.y_control -= ((how * (rng.next() & 127)) * this.y_control) >> 10;
      // add_smoke(SMALL_DAMAGE_SMOKE or SMALL_EXPLOSION_SMOKE, position +-128 << 13 jitter): same 4 rng draws
      const kind = (rng.next() & 1) === 0 ? 'damage' : 'explosion';
      // the jitters are add_smoke's arguments: evaluated right to left by the compiler (z, y, x); then add_smoke's
      // own draws: SMALL_DAMAGE_SMOKE 1, SMALL_EXPLOSION_SMOKE 2
      const jz = ((rng.next() & 255) - 128) << 13, jy = ((rng.next() & 255) - 128) << 13, jx = ((rng.next() & 255) - 128) << 13;
      if (SF.addSmoke) SF.addSmoke(kind === 'damage' ? 'SMALL_DAMAGE' : 'SMALL_EXPLOSION');
      this.events.push({ type: 'smoke', kind, x: this.x + (jx + this.x_vel) / P24, y: this.y + (jy + this.y_vel) / P24, z: this.z + (jz + this.z_vel) / P24 });
    }

    // ---- render helpers ----
    lerp(alpha, out) {
      const p = this.p;
      out.x = SF.wrap(p.x + SF.wrapDelta(this.x - p.x) * alpha);
      out.y = SF.wrap(p.y + SF.wrapDelta(this.y - p.y) * alpha);
      out.z = p.z + (this.z - p.z) * alpha;
      out.h = p.h + SF.rotDelta(((this.x_rot - p.h) % SF.ROT + SF.ROT) % SF.ROT) * alpha;
      out.pi = p.pi + SF.rotDelta(((this.y_rot - p.pi) % SF.ROT + SF.ROT) % SF.ROT) * alpha;
      out.r = p.r + SF.rotDelta(((this.z_rot - p.r) % SF.ROT + SF.ROT) % SF.ROT) * alpha;
      return out;
    }
    groundCells() { return this.world.findHeight(this.x, this.y) / SF.STEPS_PER_CELL; }
  }
  SF.Ship = Ship;

  // ---- SF_Bonus.c bonus_downgrade_ship(damage_rating): damage one random stat of the player.
  // arm_randomvalue(10) (not uniform: 8, 9 at 1/8, 10 at 1/4) picks the entry of damage_variables[]; entries 0..6
  // are weapons (laser level, ATG, ATA, mega bomb, beam, multi-missile, mines) and lose
  // arm_randomvalue(value >> (3 - rating)); entries 7..10 lose rating >> 1 with a minimum of 1. The table's text
  // column is one off (docs/07 quirk 3): 7 hits the LASER level but says SHIELDS, 8 shields says ENGINE, 9 engine
  // says CONTROL, 10 control says ECM; ECM is never downgraded.
  const DG_TEXT = ['LASER', 'ATG', 'ATA', 'MEGABOMB', 'BEAM LASER', 'MULTI MISSILE', 'MINES', 'SHIELDS', 'ENGINE', 'CONTROL', 'ECM'];
  const DG_WEAPON = [0, 1, 2, 3, 4, 5, 6, 0];         // damage_variables[i][0] for i <= 7 (WEAPON_* ids)
  SF.downgradeShip = function (ship, rating) {
    if (ship && ship.god) return;                      // invented: god mode blocks all stat and weapon downgrades
    const rng = SF.rng, P = ship.normalPerf || ship.perf, idx = rng.value(10);   // player_performance, also during the megaship
    const get = () => idx <= 7 ? P.weapons[DG_WEAPON[idx]] : idx === 8 ? P.shields : idx === 9 ? P.engine : P.control;
    const set = (v) => { if (idx <= 7) P.weapons[DG_WEAPON[idx]] = v; else if (idx === 8) P.shields = v; else if (idx === 9) P.engine = v; else P.control = v; };
    const orig = get(), min = idx <= 6 ? 0 : 1;
    let take;
    if (idx <= 6) {
      const sh = (3 - rating) & 255;                     // ARM register shift: amount from the low byte, >= 32 gives 0
      take = rng.value(sh >= 32 ? 0 : orig >> sh);
    } else take = rating >> 1;
    ship.events.push({ type: 'downgradeRoll', rating, idx, take });
    if (take <= 0 || orig <= min) return;
    let v = orig - take; if (v < min) v = min;
    set(v);
    if (v === orig) return;
    if (ship.shields > 0) ship.events.push({ type: 'downgrade', text: DG_TEXT[idx] + ' DAMAGED', idx, from: orig, to: v });
    if (ship.shields > (P.shields << 5)) ship.shields = P.shields << 5;
  };

  // The fighter model lives in sf_models_ship.js (from antigravity/src/models_ship.js, scaled to the original's 0.28 cells).
})(typeof window !== 'undefined' ? window : globalThis);
