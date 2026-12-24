// sf_crystals.js — the crystal ("geometric shapes") power-up system (M4). Exact ports, original fixed point and
// arm_random order:
//   SF_Bonus.c        crystal_awards[] (21 recipes, order matters), bonus_addpickup (the rack incl. the 4-crystal
//                     leftover bug, behind SF.crystalOptions.fixBug), bonus_weapon, bonus_wingpod,
//                     bonus_performance, bonus_fastcrystal, bonus_megasetup_start / _cancel, bonus_parachute
//   Bonus_Control.c   add_bonus, bonus_control (physics, lifetime), start/update_bonus_crystal_adder (fountain),
//                     add_bonus_from_collision_box (laser on a box with ref >= 2)
//   Collision_Update.c bonus_collision, parachute_collision (player only)
//   Ship_Control.c    add_ship (parachute), parachute_control
//   SF_Status.c       status_updatestatus: pickup_count pop-in, fast crystals (1 every 4 frames), megaship timer
//                     (every 32 frames), random parachute (1/2048 per frame from 90 cells up)
//   SF_Control.c      death: cancel the megaship, clear the rack
//   Star3000.c        player_resetperformance (new game) and player_megaperformance (the megaship block)
// The rack matcher is a pure function (SF.rackAddPickup) so tests/rack_test.js can replay tools/rack_sim.py.
(function (root) {
  'use strict';
  const SF = root.SF;
  const MIN = Math.min, MAX = Math.max;              // (local names: these run for every shot and ship)
  const RL = (1 << 20) - 1;

  // SF_Bonus.h crystal ids (0 = empty slot / "don't care" in a recipe)
  const R = 1, G = 2, Y = 3, B = 4, M = 5, C = 6, O = 7, D = 8;
  SF.CRYSTAL_NAMES = [null, 'RED', 'GREEN', 'YELLOW', 'BLUE', 'MAGENTA', 'CYAN', 'ORANGE', 'DARK'];
  const W = { LASER: 0, ATG: 1, ATA: 2, MEGA_BOMB: 3, BEAM_LASER: 4, MULTI_MISSILE: 5, MINE: 6, ECM: 7, WING_POD: 11 };

  // ---- SF_Bonus.c crystal_awards[] (final build, update 2), in table order. fn/p1/p2/p3 as in the C table.
  SF.CRYSTAL_AWARDS = [
    { seq: [0, G, Y, G], name: 'wingpod +1', fn: 'wingpod', p: [1] },
    { seq: [C, R, C, R], name: 'wingpod +2', fn: 'wingpod', p: [2] },
    { seq: [0, 0, R, R], name: 'laser +1 (max 7)', fn: 'weapon', p: [W.LASER, 'LASER', 1] },
    { seq: [0, 0, B, B], name: 'ATG +10', fn: 'weapon', p: [W.ATG, 'ATG', 10] },
    { seq: [0, 0, M, M], name: 'ATA +10', fn: 'weapon', p: [W.ATA, 'ATA', 10] },
    { seq: [M, R, M, R], name: 'mega bomb +15', fn: 'weapon', p: [W.MEGA_BOMB, 'MEGA BOMB', 15] },
    { seq: [M, G, M, G], name: 'beam laser +250', fn: 'weapon', p: [W.BEAM_LASER, 'BEAM LASER', 250] },
    { seq: [M, B, M, B], name: 'multi-missile +10', fn: 'weapon', p: [W.MULTI_MISSILE, 'MULTI MISSILE', 10] },
    { seq: [M, O, M, O], name: 'mines +10', fn: 'weapon', p: [W.MINE, 'MINES', 10] },
    { seq: [0, 0, B, G], name: 'ECM +5', fn: 'weapon', p: [W.ECM, 'ECM', 5] },
    { seq: [0, 0, C, Y], name: 'multi-missile +3', fn: 'weapon', p: [W.MULTI_MISSILE, 'MULTI MISSILE', 3] },
    { seq: [C, G, C, B], name: 'ECM +50', fn: 'weapon', p: [W.ECM, 'ECM', 50] },
    { seq: [0, 0, Y, Y], name: 'shields +1', fn: 'performance', p: [1, 'SHIELDS'] },
    { seq: [0, 0, B, Y], name: 'engine +1', fn: 'performance', p: [1, 'ENGINE'] },
    { seq: [0, 0, R, Y], name: 'control +1', fn: 'performance', p: [1, 'CONTROL'] },
    { seq: [0, C, C, D], name: 'fast crystals x10', fn: 'fastcrystal', p: [10] },
    { seq: [D, D, D, D], name: 'fast crystals x20', fn: 'fastcrystal', p: [20] },
    { seq: [D, D, D, R], name: 'MEGASHIP (40 x 32 frames)', fn: 'megasetup', p: [40] },
    { seq: [0, M, Y, B], name: 'shields -1 (trap)', fn: 'performance', p: [-1, 'SHIELDS'] },
    { seq: [0, M, R, B], name: 'engine -1 (trap)', fn: 'performance', p: [-1, 'ENGINE'] },
    { seq: [0, M, G, B], name: 'control -1 (trap)', fn: 'performance', p: [-1, 'CONTROL'] },
  ];
  SF.MAX_NICEAWARDS = 18;   // parachutes: arm_randomvalue(17) -> one of the first 18 (no traps; not uniform)
  // fixBug: director's cut (M6): 4-crystal recipes consume all 4. The other two are T-051 (CLASSIC and MODERN)
  SF.crystalOptions = Object.assign({ fixBug: false, longCrystals: false, easyCrystals: false }, SF.crystalOptions);
  // invented (T-051). longCrystals: three times the life; a crystal past its first life counts as extra: at most EXTRA of them, and the
  // oldest go at once when the ships list needs the place. easyCrystals: taken within REACH cells of the path of the tick, pulled within PULL
  const LONG = 3, EXTRA = 14, FREE = 10, REACH = 1.7, PULL = 6.5, P24F = 16777216;
  SF.CRYSTAL_LONG = LONG; SF.CRYSTAL_BLINK = 42;     // sf_crystal_view.js: it blinks while so little of its life counter is left

  // ---- bonus_addpickup's matcher. slots: array of 4 crystal ids (slot 3 = newest). Returns the recipe index
  // (0..20) or -1, mutating slots exactly like the C: shift in, first match in table order, consume the matched
  // crystals and shift the older ones up. Original bug: after a 4-crystal recipe the loop ends with pl == -1 too,
  // so the FIRST crystal of that recipe survives into slot 3. fixBug clears it (director's cut).
  SF.rackAddPickup = function (slots, id, fixBug) {
    slots[0] = slots[1]; slots[1] = slots[2]; slots[2] = slots[3]; slots[3] = id;
    const A = SF.CRYSTAL_AWARDS;
    for (let k = 0; k < A.length; k++) {
      const seq = A[k].seq;
      let pl = 3, st = 0;
      do {
        if (seq[pl] === 0) st = 1;
        else if (seq[pl] !== slots[pl]) st = 2;
        if (--pl < 0 && st === 0) st = 1;
      } while (st === 0);
      if (st !== 2) {
        for (let cs = 3; cs >= 3 - (pl + 1); cs--) slots[cs] = slots[cs - (2 - pl)];
        for (let cs = 0; cs < 2 - pl; cs++) slots[cs] = 0;
        if (fixBug && seq[0] !== 0) slots[3] = 0;           // invented fix: a 4-crystal recipe takes all four
        return k;
      }
    }
    return -1;
  };

  // ---- Star3000.c performance blocks
  SF.resetPerformance = function () {            // player_resetperformance: what a new game starts with
    return { engine: 0, control: 0, shields: 2, weapons: [2, 10, 10, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0] };
  };
  SF.megaPerformance = function () {             // player_megaperformance (copied into mission.performances[0])
    return { engine: 7, control: 7, shields: 7, weapons: [7, 1000, 1000, 1000, 1000, 1000, 1000, 50, 0, 0, 0, 0, 0] };
  };

  // ---- the whole bonus system for one game (rack status, crystals, parachutes, fountain)
  class Bonus {
    constructor(world, ships, destr) {
      this.world = world; this.ships = ships; this.destr = destr;
      this.pickups = [0, 0, 0, 0];              // status.pickups
      this.pickupCount = 0;                     // status.pickup_count (16 -> 0 by 4: the HUD pop-in)
      this.fastCrystals = 0; this.megaShip = 0;
      this.clock1 = 0; this.clock2 = 0; this.clock3 = 0;
      this.collisionThisFrame = 0;              // bonus_collision_this_frame (collision-box crystals throttle)
      this.toggle = 7;                          // add_bonus_from_collision_box's static toggle
      // bonus_crystal_adder (fountain), counter < 0 = off. A zeroed global: at power-on its counter is 0, so the very
      // first frame after boot drops one crystal at (0, 0, 0) (3 draws) and stops (sic). The first game of the page
      // gets that counter (SF.powerOn); later maps carry the previous state over (carryFrom).
      this.adder = { x: 0, y: 0, z: 0, counter: SF.powerOn ? 0 : -1 };
      SF.powerOn = false;
      this.events = [];
      this.ship = null;                         // the player's SF.Ship
      this.lastAward = -1;
      this.xp = SF.hangar ? SF.hangar.noXp() : null; this.cheat = false; this.home = null;      // invented: the bars of sf_hangar.js
      if (ships) ships.spare = (e) => (SF.crystalOptions.longCrystals ? this.makeRoom(e) : false);
    }
    // invented (longCrystals): the ships list is full: the oldest extra crystal goes. -> true when there is a place now
    makeRoom() {
      let old = null; for (const s of this.ships.items) if (s.alive && s.kind === 'bonus' && s.extra && (!old || s.age > old.age)) old = s;
      if (!old) return false;
      this.ships.remove(old); this.events.push({ type: 'expire', b: old }); return true;
    }
    // ---- control_startmission keeps the status block (rack, fast crystals, megaship timer, pop-in, clock1 / clock2;
    // clock3 restarts) and the bonus globals (collision-box throttle, toggle, fountain) from the previous mission.
    // The fountain's end then clears its cell in the new map (sic).
    carryFrom(prev) {
      if (!prev) return;
      this.pickups = prev.pickups.slice(); this.pickupCount = prev.pickupCount;
      this.fastCrystals = prev.fastCrystals; this.megaShip = prev.megaShip;
      this.clock1 = prev.clock1; this.clock2 = prev.clock2; this.clock3 = 0;
      this.collisionThisFrame = prev.collisionThisFrame; this.toggle = prev.toggle;
      this.adder = Object.assign({}, prev.adder);
      if (prev.xp) { this.xp = Object.assign({}, prev.xp); this.cheat = prev.cheat; }
    }

    // ---- Bonus_Control.c add_bonus: a crystal of type 0..7 (rack id type + 1) joins the ships list
    addBonus(x, y, z, xv, yv, zv, type) {
      const b = { kind: 'bonus', x: x >>> 0, y: y >>> 0, z: z | 0 };
      if (!this.ships.add(b, x | 0)) return null;
      b.xv = xv | 0; b.yv = yv | 0; b.zv = zv | 0;
      b.xr = SF.rng.next() & RL;
      b.ctype = type & 15;                     // (BONUS << 4) + type
      b.type = (3 << 4) + b.ctype;             // ship_stack type: class BONUS (3)
      b.shields = 128 + (SF.rng.next() & 127); // life counter
      b.life = b.shields;                      // (invented: what the original gives it, keepExtra)
      b.counter = 0;                           // memset 0 (spin uses it)
      b.collisionSize = 1 << 23; b.owner = 0; b.hitBy = 0;
      b.px = b.x; b.py = b.y; b.pz = b.z; b.pxr = b.xr; b.born = true;
      this.events.push({ type: 'spawn', b });
      return b;
    }
    // ---- bonus_control: spin, fly, drag v -= v >> 4, lifetime, pickup check, rise and bounce on planets
    bonusControl(b) {
      b.px = b.x; b.py = b.y; b.pz = b.z; b.pxr = b.xr; b.born = false;
      let spin = 128 - b.counter; if (spin < 16) spin = 16; spin <<= 9;
      b.xr = (b.ctype & 1) === 0 ? (b.xr - spin) & RL : (b.xr + spin) & RL;
      b.x = (b.x + b.xv) >>> 0; b.y = (b.y + b.yv) >>> 0; b.z = (b.z + b.zv) | 0;
      b.xv -= b.xv >> 4; b.yv -= b.yv >> 4; b.zv -= b.zv >> 4;
      const X = SF.crystalOptions; b.age = (b.age | 0) + 1;
      if (!X.longCrystals || b.age % LONG === 0) b.shields -= 1;
      if (b.hitBy) this.bonusCollision(b, b.hitBy);
      if (X.easyCrystals && b.shields > 0 && b.alive) this.easyCrystal(b);
      if (X.longCrystals && !b.extra && b.age > b.life) this.keepExtra(b);
      if (this.world.space) return;
      if (!X.longCrystals || b.age < 160) b.z = (b.z + (1 << 18)) | 0;   // planets: rise slowly, bounce off the ground (a long one stops rising)
      const g = this.world.findHeightFixed(b.x, b.y);
      if (g > b.z) { b.z = g; if (b.zv < 0) b.zv = -b.zv; }
    }
    // invented (longCrystals): it has outlived what the original gives. Too many of those, or a list that runs full: the oldest goes
    keepExtra(b) {
      b.extra = true; let n = 0; for (const s of this.ships.items) if (s.alive && s.kind === 'bonus' && s.extra) n++;
      if (n > EXTRA || this.ships.count > SF.MAX_SHIPS - 1 - FREE) this.makeRoom();
    }
    // invented (easyCrystals): the pull, then the reach, measured along the paths of the ship and the crystal in this tick, so neither speed
    // nor what else is near (one what_hit_me a frame) can come between them
    easyCrystal(b) {
      const sh = this.ship; if (!sh || sh.shields <= 0 || !sh.p || (sh.game && (sh.game.proxy.suspended || (sh.game.mm && sh.game.mm.dock.status !== 0)))) return;
      const w = SF.wrapDelta; let dx = w(sh.x - b.x / P24F), dy = w(sh.y - b.y / P24F), dz = sh.z - b.z / P24F; const d = Math.hypot(dx, dy, dz);
      if (d < PULL) {
        b.pull = Math.min(1, (b.pull || 0) + 0.12); const v = Math.min(d, b.pull * (0.14 + 0.5 * (1 - d / PULL))) / (d || 1) * P24F;
        b.x = (b.x + Math.round(dx * v)) >>> 0; b.y = (b.y + Math.round(dy * v)) >>> 0; b.z = (b.z + Math.round(dz * v)) | 0;
      } else if (b.pull) b.pull = Math.max(0, b.pull - 0.2);
      dx = w(b.px / P24F - sh.p.x); dy = w(b.py / P24F - sh.p.y); dz = b.pz / P24F - sh.p.z;
      const ex = w(b.x / P24F - sh.x) - dx, ey = w(b.y / P24F - sh.y) - dy, ez = b.z / P24F - sh.z - dz, l = ex * ex + ey * ey + ez * ez;
      if (Math.abs(ex) > 20 || Math.abs(ey) > 20) return;                                  // (the ship was put somewhere else)
      const t = l > 0 ? Math.max(0, Math.min(1, -(dx * ex + dy * ey + dz * ez) / l)) : 0;
      if (Math.hypot(dx + ex * t, dy + ey * t, dz + ez * t) <= REACH) this.take(b);
    }
    // the player has it: the rack, and the bar of its colour
    take(b) {
      b.shields = 0; const id = b.ctype + 1;
      const xp = SF.hangarOptions && SF.hangarOptions.crystalXp && SF.hangar && this.ship ? SF.hangar.gain(this.home || this.ship.normalPerf || this.ship.perf, this.xp, id) : null;
      this.events.push({ type: 'pickup', id, b, xp });
      this.addPickup(id);
      if (xp && xp.up) this.events.push({ type: 'levelUp', xp });
    }
    // ---- Collision_Update.c bonus_collision: only the player's ship collects
    bonusCollision(b, other) {
      if (other && other.isPlayer && b.alive) {
        this.take(b);
      }
      if (other.hitBy === b) other.hitBy = 0;
      b.hitBy = 0;
    }

    // ---- SF_Bonus.c bonus_addpickup + the award functions
    addPickup(id) {
      const before = this.pickups.slice();
      this.pickupCount = 16;
      const k = SF.rackAddPickup(this.pickups, id, SF.crystalOptions.fixBug);
      this.lastAward = k;
      if (k < 0) { this.events.push({ type: 'rack', id, before, after: this.pickups.slice(), award: -1 }); return -1; }
      const a = SF.CRYSTAL_AWARDS[k];
      const ok = this.award(a);
      this.events.push({ type: 'rack', id, before, after: this.pickups.slice(), award: k, name: a.name, given: ok });
      return k;
    }
    award(a) {
      switch (a.fn) {
        case 'weapon': return this.bonusWeapon(a.p[0], a.p[1], a.p[2]);
        case 'wingpod': return this.bonusWingpod(a.p[0]);
        case 'performance': return this.bonusPerformance(a.p[0], a.p[1]);
        // bonus_fastcrystal sets (not adds) the counter; invented message text (the original flashes only the
        // generic MTXT__CRYSTAL_AWARD, as for every award: the composed award texts here are invented too)
        case 'fastcrystal': this.fastCrystals = a.p[0]; this.msg('FAST CRYSTALS x' + a.p[0], 'award'); return 1;
        case 'megasetup': return this.megaStart(a.p[0]);
      }
      return 0;
    }
    msg(text, kind) { this.events.push({ type: 'message', text, kind: kind || 'big' }); }
    // bonus_weapon: the laser is refused at 7 (crystals still gone), capped at 7; ammo just adds
    bonusWeapon(type, name, value) {
      const P = this.ship.normalPerf || this.ship.perf, wps = P.weapons;
      if (type === W.LASER && wps[type] >= 7) return 0;
      this.msg(name + ' UPGRADE : ' + value);
      wps[type] += value;
      if (type === W.LASER && wps[type] > 7) wps[type] = 7;
      return 1;
    }
    // bonus_wingpod: up to 4 pods (bits POD_1..POD_4 on the player's ship). Pods fly from M5; here they count.
    bonusWingpod(value) {
      const sh = this.ship;
      let n = sh.podCount();
      if (n >= 4) return 0;
      this.msg('WINGPOD ADDED');
      while (value-- > 0 && n < 4) { sh.addWingPod(); n++; }
      return 1;
    }
    // bonus_performance: engine / control / shields 1..7; refused at the limit; traps use -1
    bonusPerformance(value, which) {
      const P = this.ship.normalPerf || this.ship.perf, key = which.toLowerCase();
      if (P[key] <= 1 && value < 0) return 0;
      if (P[key] >= 7 && value > 0) return 0;
      this.msg(which + (value < 0 ? ' DAMAGED' : ' UPGRADE'), value < 0 ? 'trap' : 'big');
      P[key] += value;
      if (P[key] < 1) P[key] = 1;
      if (P[key] > 7) P[key] = 7;
      // sic: the clamp uses player_performance even while the megaship flies on the mega block, so a stat award
      // during the megaship cuts its 224 shields down to the normal maximum
      if (this.ship.shields > (P.shields << 5)) this.ship.shields = P.shields << 5;
      return 1;
    }
    // bonus_megasetup_start: only from the normal setup: the ship flies on player_megaperformance (all 7, 1000
    // ammo), the number of WING_POD entries in the ships list is saved, add_wing_pod x 4 (it only fills free
    // slots: the pods already flying stay), full shields, timer 40 (x 32 frames)
    megaStart(value) {
      const sh = this.ship;
      this.msg('MEGASHIP AWARDED');
      if (!sh.normalPerf) {
        sh.normalPerf = sh.perf;
        sh.perf = SF.megaPerformance();
        sh.normalPerf.weapons[W.WING_POD] = sh.game ? sh.game.countWingPods() : sh.podCount();
        for (let i = 0; i < 4; i++) sh.addWingPod();
        sh.shields = sh.perf.shields << 5;
        this.megaShip = value;
      }
      return 1;
    }
    // bonus_megasetup_cancel: back to the normal block, the saved number of pods, full shields
    // (no guard: after a map change during the megaship the ship already flies the normal block; the timer still
    // runs out and this still deletes and restores the pods and refills the shields)
    megaCancel() {
      const sh = this.ship;
      if (sh.normalPerf) { sh.perf = sh.normalPerf; sh.normalPerf = null; }
      sh.deleteWingPods();
      for (let i = 0; i < sh.perf.weapons[W.WING_POD]; i++) sh.addWingPod();
      sh.shields = sh.perf.shields << 5;
      this.events.push({ type: 'megaEnd' });
    }
    // bonus_parachute: a random "nice" award (arm_randomvalue(17): not uniform, #17/#18 25 % each)
    bonusParachute(showMessage) {
      const k = SF.rng.value(SF.MAX_NICEAWARDS - 1), a = SF.CRYSTAL_AWARDS[k];
      this.award(a);
      if (showMessage) this.msg('PARACHUTE COLLECTED', 'parachute');
      this.events.push({ type: 'parachuteAward', award: k, name: a.name });
      return k;
    }

    // ---- Bonus_Control.c start/update_bonus_crystal_adder: the crystal fountain (32 crystals over 1,024 frames)
    startCrystalAdder(ox, oy) {
      const A = this.adder;
      A.x = (ox * 33554432) >>> 0; A.y = (oy * 33554432) >>> 0;
      A.z = (this.world.height[((oy << 1) << 8) | (ox << 1)] * 2097152 + (1 << 24)) | 0;   // sic: no "- 17"
      A.counter = 1024;
      this.world.poly[(oy << 7) | ox] = 61;    // OBJECT_BONUS_CRYSTAL_ADDER
      this.events.push({ type: 'fountain', ox, oy });
      if (this.destr) this.destr.events.push({ type: 'replace', ox, oy, id: 61 });
    }
    updateCrystalAdder() {
      const A = this.adder;
      if (A.counter < 0) return;
      if ((A.counter & 31) === 0) this.addBonus(A.x, A.y, A.z, 0, 0, 1 << 22, SF.rng.next() & 7);
      A.counter -= 1;
      if (A.counter === 0) {
        const ox = A.x >>> 25, oy = A.y >>> 25;
        this.world.poly[(oy << 7) | ox] = 0;
        this.events.push({ type: 'fountainEnd' });
        if (this.destr) this.destr.events.push({ type: 'replace', ox, oy, id: 0 });
      }
    }
    // ---- add_bonus_from_collision_box: the player's laser on a collision box with ref >= 2; 1 per 32 frames;
    // the colour walks with a 7 / 0 toggle
    addBonusFromCollisionBox(ref, grid) {
      if (this.collisionThisFrame > 0) return;
      this.collisionThisFrame = 32;
      const ox = grid & 127, oy = grid >> 7, W0 = this.world;
      let z = (W0.height[((oy << 1) << 8) | (ox << 1)] - 17) * 2097152; if (z < 0) z = 0;
      const type = W0.poly[grid], r = this.destr && this.destr.rec(type), boxes = (r && r.boxes) || [];
      let x = (ox * 33554432) >>> 0, y = (oy * 33554432) >>> 0;
      for (const bx of boxes) {
        if (bx[0] === ref) { x = (x + ((bx[4] + bx[7]) >> 1)) >>> 0; y = (y + ((bx[5] + bx[8]) >> 1)) >>> 0; z = (z + ((bx[6] + bx[9]) >> 1)) | 0; break; }
      }
      this.addBonus(x, y, z, 0, 0, 1 << 22, (this.toggle - (ref - 2)) & 7);
      this.toggle = 7 - this.toggle;
    }

    // ---- parachutes: add_ship(arm_random(), arm_random(), 90 << 24, 0, PARACHUTE << 4) + parachute_control
    addParachute(x, y) {
      const p = { kind: 'parachute', x: x >>> 0, y: y >>> 0, z: 90 * 16777216 };
      if (!this.ships.add(p, x | 0)) return null;
      p.xr = 0; p.yr = 0; p.zr = 0; p.shields = 100; p.collisionSize = 1 << 23; p.owner = p; p.hitBy = 0;
      p.type = 4 << 4;                         // PARACHUTE << 4
      p.xv = 0; p.yv = 0; p.zv = 0;
      SF.rng.next();                           // add_ship: ship->aim_counter = arm_random() & 7
      p.px = p.x; p.py = p.y; p.pz = p.z; p.pxr = 0; p.born = true;
      return p;
    }
    parachuteControl(p) {
      p.px = p.x; p.py = p.y; p.pz = p.z; p.pxr = p.xr; p.born = false;
      p.xr = (p.xr - 16 * 1024) & RL;          // spin on the x
      p.z = (p.z - (1 << 21)) | 0;             // fall slowly
      p.zv = -(1 << 21);
      if (p.hitBy) this.parachuteCollision(p, p.hitBy);
      const cc = this.world.checkCollision(p.x, p.y, p.z);
      if (cc !== 0) p.shields = 0;
      if (p.z < 0) p.shields = 0;
    }
    parachuteCollision(p, other) {
      if (other && other.isPlayer && p.alive) {
        p.shields = -32768;                    // PARACHUTE_NO_EXPLODE
        this.bonusParachute(1);
      }
      if (other.hitBy === p) other.hitBy = 0;
      p.hitBy = 0;
    }

    // ---- Update_Frame.c, start of the frame: the throttle counter and the fountain
    frameStart() {
      if (this.collisionThisFrame > 0) this.collisionThisFrame -= 1;
      this.updateCrystalAdder();
    }
    // ---- ships loop dispatch (Update_Frame.c): BONUS -> bonus_control, PARACHUTE -> parachute_control
    shipControl(s) {
      if (s.kind === 'bonus') this.bonusControl(s);
      else if (s.kind === 'parachute') this.parachuteControl(s);
    }
    // ---- collision_update, first pass (called per dead entry, in list order, by sf_main): crystals and collected
    // parachutes just go (explode_ship skips BONUS and PARACHUTE_NO_EXPLODE); a parachute that hit the ground or
    // landed explodes: explode_ship, PARACHUTE path = explode_ship_from_collision_box(ship, 8, -1, NORMAL, 255, 0)
    // on its ships-table record ((PARACHUTE << 4) = 64), then control_registerdeath
    deadShip(s) {
      if (s.kind === 'bonus') { this.ships.remove(s); this.events.push({ type: 'expire', b: s }); return; }
      if (s.kind !== 'parachute') return;
      const saved = s.shields === -32768;
      if (!saved && this.destr) {
        const rec = this.destr.gfx && this.destr.gfx.ships['64'];
        this.destr.explodeShipFromCollisionBox(s, 8, -1, 0, 255, 0, rec, 0);
      }
      this.ships.remove(s);
      this.events.push({ type: 'parachuteGone', p: s, saved });
    }
    // ---- SF_Status.c status_updatestatus (after update_frame): pop-in counter, clocks, fast crystals every
    // 4th frame, megaship timer every 32nd, then the random parachute (1/2048, planets)
    statusUpdate() {
      if (this.pickupCount > 0) this.pickupCount -= 4;
      if (this.onChain) this.onChain();              // mission mode: "CHAIN REACTION ?" (SF.Mission.chainUpdate)
      this.clock1 = (this.clock1 + 1) & 3;
      this.clock2 = (this.clock2 + 1) & 31;
      if (this.clock3 < 1023) this.clock3 += 1;
      if (this.clock1 === 0 && this.fastCrystals > 0) {
        this.fastCrystals -= 1;
        const id = 1 + (SF.rng.next() & 7);
        this.events.push({ type: 'fast', id });
        this.addPickup(id);
      }
      if (this.clock2 === 0 && this.onClock2) this.onClock2();   // mission mode: the mission timer (SF.Mission.clock2Update)
      if (this.clock2 === 0 && this.megaShip > 0) { if (--this.megaShip <= 0) this.megaCancel(); }
      // (the roll is always drawn; space missions get no parachute: planet_info.space_mission, SF_Status.c ~123)
      if ((SF.rng.next() & 2047) === 2047 && !(this.destr && this.destr.setId === SF.GRAPHICS_SET.SPACE)) {
        this.msg('PARACHUTE DROP DETECTED', 'parachute');
        // add_ship(arm_random(), arm_random(), 90 << 24, ...): the compiler evaluates the arguments right to left
        // (SF_Status.c.o ~0x24c): y_pos is the first draw, x_pos the second
        const y = SF.rng.next(), x = SF.rng.next();
        const p = this.addParachute(x, y);
        if (p) this.events.push({ type: 'parachuteDrop', p });
      }
    }
    // ---- SF_Control.c, the player died: cancel the megaship, clear the rack
    playerDied() {
      if (this.megaShip > 0) { this.megaShip = 0; this.megaCancel(); }
      if (!(SF.hangarOptions && SF.hangarOptions.keepShip)) this.pickups[0] = this.pickups[1] = this.pickups[2] = this.pickups[3] = 0;      // (keepShip: the rack stays)
    }
  }
  SF.Bonus = Bonus;

  // ---- armcol_collisioncheck (SF_ARMLink.s), the ship-v-ship half: walk the x-sorted ships list (the player's
  // ship is one of its entries in the original); each ship is checked against the following ones while their x
  // distance is within the summed catchment (collision_size), y and z likewise (<=). Unless one owns the other or
  // both have the same owner, both get what_hit_me (here hitBy) = the other. Distances are 32-bit (subs + rsbmi),
  // so x = 255.9 and x = 0.1 are neighbours in the signed-sorted list and do collide; the break in the sort is at
  // cell 128 instead. Sections have collision_size -(1 << 26): any sum with them is negative, which ends a sweep.
  // (Laser-v-ship: M5.)
  const absd = (d) => { d |= 0; return d < 0 ? (-d) | 0 : d; };
  SF.shipCollisions = function (list) {
    const swept = !!(SF.combatOptions && SF.combatOptions.sweptHits && SF.segmentBoxT);
    const fitted = !!(SF.combatOptions && SF.combatOptions.fittedHitbox);
    const keepCube = (e) => { const c = e.type >> 4; return c === 3 || c === 4 || c === 2; }; // BONUS, PARACHUTE, BIG_SHIP
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.alive === false) continue;
      const ca = a.collisionSize;
      if ((swept || fitted) && ca <= 0) continue;
      const ea = fitted && typeof a.catchment === 'function' ? a.catchment() : null;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.alive === false) continue;
        const useExt = fitted && !keepCube(a) && !keepCube(b);
        const eb = useExt && typeof b.catchment === 'function' ? b.catchment() : null;
        const hasExt = useExt && !!(ea || eb);
        if (!swept && !hasExt) {
          const sum = (ca + b.collisionSize) | 0;
          if (absd(b.x - a.x) > sum) break;
          if (absd(b.y - a.y) > sum) continue;
          if (absd(b.z - a.z) > sum) continue;
        } else if (!swept) {
          const cb = b.collisionSize;
          if (cb <= 0) continue;
          const sumMax = (ca + cb) | 0;
          if (absd(b.x - a.x) > sumMax) break;
          const sx = (((useExt && ea) ? ea[0] : ca) + (eb ? eb[0] : cb)) | 0;
          const sy = (((useExt && ea) ? ea[1] : ca) + (eb ? eb[1] : cb)) | 0;
          const sz = (((useExt && ea) ? ea[2] : ca) + (eb ? eb[2] : cb)) | 0;
          if (absd(b.x - a.x) > sx || absd(b.y - a.y) > sy || absd(b.z - a.z) > sz) continue;
        } else {
          const cb = b.collisionSize;
          if (cb <= 0) continue;
          const sx = (((useExt && ea) ? ea[0] : ca) + (eb ? eb[0] : cb)) | 0;
          const sy = (((useExt && ea) ? ea[1] : ca) + (eb ? eb[1] : cb)) | 0;
          const sz = (((useExt && ea) ? ea[2] : ca) + (eb ? eb[2] : cb)) | 0;
          const rx0 = (((b.px !== undefined ? b.px : b.x) | 0) - ((a.px !== undefined ? a.px : a.x) | 0)) | 0;
          const ry0 = (((b.py !== undefined ? b.py : b.y) | 0) - ((a.py !== undefined ? a.py : a.y) | 0)) | 0;
          const rz0 = (((b.pz !== undefined ? b.pz : b.z) | 0) - ((a.pz !== undefined ? a.pz : a.z) | 0)) | 0;
          const rx1 = ((b.x | 0) - (a.x | 0)) | 0, ry1 = ((b.y | 0) - (a.y | 0)) | 0, rz1 = ((b.z | 0) - (a.z | 0)) | 0;
          if (MIN(rx0, rx1) > sx || MAX(rx0, rx1) < -sx) continue;
          if (MIN(ry0, ry1) > sy || MAX(ry0, ry1) < -sy) continue;
          if (MIN(rz0, rz1) > sz || MAX(rz0, rz1) < -sz) continue;
          if (SF.segmentBoxT(rx0, ry0, rz0, (rx1 - rx0) | 0, (ry1 - ry0) | 0, (rz1 - rz0) | 0, -sx, -sy, -sz, sx, sy, sz, true) < 0) continue;
        }
        const oa = a.owner, ob = b.owner;
        if (oa === ob || ob === a || oa === b) continue;
        b.hitBy = a; a.hitBy = b;
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
