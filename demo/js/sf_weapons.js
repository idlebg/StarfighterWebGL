// sf_weapons.js — weapons on the 25 Hz tick. M2: the laser (Laser_Control.c). Later milestones add the beam laser,
// missiles, mega bombs, mines, ECM and wing pods (Weapons.c).
// All positions are the original's fixed point: x/y uint32 with 1 << 24 per height cell (wrapping), z int32 with
// 1 << 24 per cell above the floor. Velocities are per frame in the same units.
(function (root) {
  'use strict';
  const SF = root.SF;

  // Laser_Control.h
  const LASER = { POWER_1: 1, POWER_2: 2, POWER_3: 3, POWER_4: 4, POWER_5: 5, POWER_6: 6, BEAM: 7 };
  const LASER_TYPE_SMALL_SHIP = 0, LASER_TYPE_GUN_BASE = 1;
  SF.SEEN_WIDE = 1 << 22;              // invented (T-052 seenHits)
  const MAX_LASERS = 256;              // Laser_Struct.h
  // usable: armlink_initialise makes the last of the 256 items the end marker (status 2), and Setup_Tables.c takes
  // 32 more with sorttolist for the beam laser segments (suspended, still allocated): 255 - 32 = 223 for add_laser
  const LASER_SLOTS = MAX_LASERS - 1 - 32;
  SF.LASER = LASER;
  SF.MAX_LASERS = MAX_LASERS;

  // Ship_Struct.h weapon ids (performance->weapons[])
  SF.WEAPON = { NOTHING: 255, LASER: 0, ATG: 1, ATA: 2, MEGA_BOMB: 3, BEAM_LASER: 4, MULTI_MISSILE: 5, MINE: 6, ECM: 7, WING_POD: 11, LAUNCH_SHIP: 12 };

  // Player ship laser fire points (ship-local x = left, y = forward, z = up, 1 << 24 per cell).
  // Decoded from SF_Resources/Graphics/EARTH: ships table entry 0 (the player's fighter), laser_data list
  // (counter 2 = 3 points): centre, left wing, right wing. Same in every planet file that has the player ship.
  SF.PLAYER_LASER_POINTS = [[-5120, 3135488, -135168], [2344960, 261120, -2048], [-2351104, 261120, -2048]];

  // small_fighter_lasers (Laser_Control.c ~402): laser level (performance->weapons[WEAPON_LASER], 0..7) ->
  // which fire points fire and at what power. [point index, power] per shot. NOTE: power is not the level.
  //   level 0: centre 2 · 1: centre 3 · 2: wings 2+2 · 3: wings 3+3 · 4: wings 4+4 · 5: 4 + 3+3 · 6: 5 + 4+4 · 7: 6 + 5+5
  SF.LASER_LEVELS = [
    [[0, 2]], [[0, 3]], [[1, 2], [2, 2]], [[1, 3], [2, 3]], [[1, 4], [2, 4]],
    [[0, 4], [1, 3], [2, 3]], [[0, 5], [1, 4], [2, 4]], [[0, 6], [1, 5], [2, 5]],
  ];

  class LaserList {
    constructor() {
      this.items = [];      // live lasers, in add order
      this.events = [];     // { type: 'ground' | 'sea' | 'object', ... } for FX / sound, drained by sf_main
      this.beamLinked = 0;  // beam laser segments linked into the chain (32 while the beam is on, M5)
    }
    clear() { this.items.length = 0; this.events.length = 0; this.beamLinked = 0; }
    get count() { return this.items.length; }

    // add_laser (Laser_Control.c ~176): position, the firer's velocity, direction (x_rot heading, y_rot pitch),
    // type (= power; a power of 7 is stored as 8 so laser_update deletes it: type 7 is the beam's), owner ref (no
    // collision with it), laser_ref (gun bases: 2 cells a frame, a 3-cell segment; ships: 1 cell, 1.5 cells). It
    // lives 40 + 1 frames.
    add(xp, yp, zp, xv, yv, zv, xr, yr, type, owner, laserRef) {
      // armlink_sorttolist returns NULL when the stack is full: 223 items; the beam's 32 are allocated apart
      if (this.items.length - this.beamLinked >= LASER_SLOTS) return null;
      if (type === LASER.BEAM) type += 1;
      const s = SF.sinT, c = SF.cosT;
      let xd, yd, zd;
      if (laserRef === LASER_TYPE_GUN_BASE) {
        xd = (s(xr >> 10) * c(yr >> 10)) >> 11; yd = (c(xr >> 10) * c(yr >> 10)) >> 11; zd = s(yr >> 10) << 1;
      } else {
        xd = (s(xr >> 10) * c(yr >> 10)) >> 12; yd = (c(xr >> 10) * c(yr >> 10)) >> 12; zd = s(yr >> 10);
      }
      const L = {
        x: xp >>> 0, y: yp >>> 0, z: zp | 0,
        x2: (xp - (xd << 12) - (xd << 11)) >>> 0, y2: (yp - (yd << 12) - (yd << 11)) >>> 0, z2: (zp + (zd << 12) + (zd << 11)) | 0,
        xv: (xv - (xd << 12)) | 0, yv: (yv - (yd << 12)) | 0, zv: (zv + (zd << 12)) | 0,
        type, counter: 40, owner,
        px: 0, py: 0, pz: 0, born: true,       // render: previous tail position (interpolation)
      };
      L.px = L.x; L.py = L.y; L.pz = L.z;
      // armlink_sorttolist (SF_ARMLink.s): inserted after the last item whose current signed x_pos is <= key.
      // collision_update re-sorts the whole list every frame (resort()), so the dig order in laser_update is the
      // signed-x order at the end of the previous frame.
      const items = this.items, key = xp | 0;
      let at = items.length;
      while (at > 0 && (items[at - 1].x | 0) > key) at--;
      items.splice(at, 0, L);
      return L;
    }

    // laser_update (Laser_Control.c ~17), one frame. world.checkCollision is the Collision.s port.
    // Hits: object (> 0) -> static_explode(object, type) unless a ground gun fired it (who_owns_me <= 16384 in
    // the original: gun refs are poly_map indices); ground (< 0) -> dent_ground(x_pos, y_pos, type).
    // add_smoke(LASER_HIT_SMOKE) takes a smoke slot (no draw); a player's laser on a collision box with ref >= 2 can
    // pop a crystal (add_bonus_from_collision_box, hooks.boxBonus: 2 draws + a ships-list slot).
    update(world, hooks) {
      const items = this.items;
      const swept = !!(SF.combatOptions && SF.combatOptions.sweptHits && world.checkSegment);
      // seenHits: guns, pipes and masts are thinner for the game than in the picture, so the player's shots get a quarter of a cell more
      const wide = swept && SF.combatOptions.seenHits ? SF.SEEN_WIDE : 0;
      const seg = swept ? (this._seg || (this._seg = { x: 0, y: 0, z: 0, t: 0 })) : null;
      // GROUND AS YOU SEE IT without that option: the ground counts on the whole way, objects at its end as in 1995. Else a shot ends inside a
      // hill or behind a thin wall, and digs there
      const solid = !swept && SF.groundOptions.seenGround ? (this._seg || (this._seg = { x: 0, y: 0, z: 0, t: 0 })) : null;
      let w = 0;
      for (let i = 0; i < items.length; i++) {
        const L = items[i];
        L.px = L.x; L.py = L.y; L.pz = L.z; L.born = false;
        L.x = (L.x + L.xv) >>> 0; L.y = (L.y + L.yv) >>> 0; L.z = (L.z + L.zv) | 0;
        L.x2 = (L.x2 + L.xv) >>> 0; L.y2 = (L.y2 + L.yv) >>> 0; L.z2 = (L.z2 + L.zv) | 0;
        // default: the collision is tested at the tail point (x_pos), not the head of the segment (quirk 13).
        // sweptHits option: tests the full motion segment (or beam segment joint-to-joint) so thin boxes cannot tunnel.
        let hit, hx = L.x, hy = L.y, hz = L.z;
        if (swept) {
          hit = L.beam
            ? world.checkSegment(L.x, L.y, L.z, L.x2, L.y2, L.z2, seg, false, L.owner === SF.PLAYER_REF ? wide : 0)
            : world.checkSegment(L.px, L.py, L.pz, L.x, L.y, L.z, seg, false, L.owner === SF.PLAYER_REF ? wide : 0);
          if (hit !== 0) { hx = seg.x; hy = seg.y; hz = seg.z; }
        } else {
          hit = solid ? L.beam ? world.checkGround(L.x, L.y, L.z, L.x2, L.y2, L.z2, solid) : world.checkGround(L.px, L.py, L.pz, L.x, L.y, L.z, solid) : 0;
          if (hit !== 0) { hx = solid.x; hy = solid.y; hz = solid.z; } else hit = world.checkCollision(L.x, L.y, L.z);
        }
        if (hit !== 0 && L.owner !== hit) {
          if (SF.addSmoke) SF.addSmoke('LASER_HIT');      // add_smoke(LASER_HIT_SMOKE): no draw, but it takes a slot
          L.counter = 0;
          // bonus_collision_ref >= 2 && who_owns_me == players_ship && an object (0..16383): crystal from the box
          if (hit > 0 && L.owner === SF.PLAYER_REF && hooks && hooks.boxBonus) hooks.boxBonus(hit);
          if (hit > 0) {
            this.events.push({ type: 'object', x: hx, y: hy, z: hz, obj: hit, power: L.type, owner: L.owner });
            // guns never hurt objects; a ship entry as owner (a big ship's gun, mission mode) is a ship pointer
            if ((typeof L.owner !== 'number' || L.owner > 16384) && hooks && hooks.staticExplode) hooks.staticExplode(hit, L.type);
          } else {
            const g = ~hit;   // ground height in 1 << 21 units
            const e = { type: 'ground', x: hx, y: hy, z: hz, ground: g, power: L.type, owner: L.owner, took: 1 };      // took: 0 = nothing was left to take
            this.events.push(e);
            // invented, M6 director's cut (terraform mode): the player's lasers raise the ground (undent_ground)
            if (L.owner === SF.PLAYER_REF && SF.destructionOptions && SF.destructionOptions.terraform) world.undentGround(hx / 16777216, hy / 16777216, L.type);
            else e.took = world.dig(hx / 16777216, hy / 16777216, L.type);
          }
        }
        L.counter -= 1;
        if (L.counter < 0 && L.type !== LASER.BEAM) continue;   // armlink_deleteitem
        items[w++] = L;
      }
      items.length = w;
    }
  }
  // ---- aim_laser (Laser_Control.c ~97-155): a gun-base shot from (x, y, z) at (xa, ya, za), led by the relative
  // velocity times the time of flight (target_finder's distance >> 15 at 2 cells a frame), then add_laser with
  // LASER_TYPE_GUN_BASE. No rng. Returns the laser or null (no slot).
  SF.aimLaser = function (lasers, x, y, z, xa, ya, za, yvx, yvy, yvz, tvx, tvy, tvz, type, ref) {
    const t = SF.targetFinderFull(x, y, z, xa, ya, za, [0, 0, 0]), d = t[2] >> 15;
    xa = (xa + Math.imul((tvx - yvx) >> 10, d)) | 0;
    ya = (ya + Math.imul((tvy - yvy) >> 10, d)) | 0;
    za = (za + Math.imul((tvz - yvz) >> 10, d)) | 0;
    SF.targetFinderFull(x, y, z, xa, ya, za, t);
    return lasers.add(x, y, z, yvx, yvy, yvz, t[0], t[1], type, ref, LASER_TYPE_GUN_BASE);
  };

  // ---- the beam laser (Laser_Control.c start/update/stop_beam_lasers, Setup_Tables.c ~122): 32 laser items of type
  // 7 (BEAM_LASER, not through add_laser), owner the player, allocated at mission start and suspended; start links
  // them at the head of the laser list (released one by one to the front: 31 .. 0), stop unlinks them. While linked
  // they are ordinary lasers: laser_update digs 7 / static_explode 7 at each segment's start point (next frame), armcol
  // hits ships with them (same frame); type 7 is never deleted.
  class BeamLaser {
    constructor(lasers, owner) {
      this.lasers = lasers;
      this.segs = [];
      for (let i = 0; i < 32; i++) {
        // invented: counter 0 (stale memory in the original; nothing reads it for type 7)
        this.segs.push({ x: 0, y: 0, z: 0, x2: 0, y2: 0, z2: 0, xv: 0, yv: 0, zv: 0, type: LASER.BEAM, counter: 0,
          owner, beam: true, seg: i, px: 0, py: 0, pz: 0, born: true });
      }
      this.onLastFrame = 0; this.xBend = 0; this.yBend = 0;
    }
    start() {
      const L = this.lasers;
      for (let i = 0; i < 32; i++) L.items.unshift(this.segs[i]);   // armlink_releaseitem: each to the front
      L.beamLinked = 32;
      this.onLastFrame = 1; this.xBend = 0; this.yBend = 0;
    }
    stop() {
      const L = this.lasers, it = L.items;
      let w = 0; for (let i = 0; i < it.length; i++) if (!it[i].beam) it[w++] = it[i];
      it.length = w; L.beamLinked = 0;
      this.onLastFrame = 0;
      for (const s of this.segs) s.onPrev = false;     // render bookkeeping only
    }
    // update_beam_lasers: from the player's position, home on its target (grid ref: the object's reference vertex
    // at max(0, h - 17) + missile_aim; a ship: its position; none: 64 frames of velocity ahead); each joint re-aims
    // (error clamped to 45 deg, times (loop + 8) / 32), plus the corkscrew bender; 2 cells a segment; stored z is
    // |z|. Then the bends random-walk: 2 draws.
    update(rec, target, world, missileAim) {
      const s = SF.sinT, c = SF.cosT, rng = SF.rng, K = 1024, M = 1024 * 1024;
      let xr = rec.xr, yr = rec.yr, x = rec.x, y = rec.y, z = rec.z;
      let gx, gy, gz;
      if (target == null || (typeof target === 'number' && target < 16384)) {
        if (target) {                                    // grid ref 0 counts as NULL (sic)
          const xg = target & 127, yg = target >> 7, type = world.poly[(yg << 7) | xg];
          let aim = (world.height[((yg << 1) << 8) | (xg << 1)] - 17) << 21;
          if (aim < 0) aim = 0;
          aim += missileAim[type & 63] | 0;               // (invented guard & 63, as in add_air_to_ground)
          gx = (xg << 25) >>> 0; gy = (yg << 25) >>> 0; gz = aim | 0;
        } else {
          gx = (x + (rec.xv << 6)) >>> 0; gy = (y + (rec.yv << 6)) >>> 0; gz = (z + (rec.zv << 6)) | 0;
        }
      } else { gx = target.x >>> 0; gy = target.y >>> 0; gz = target.z | 0; }
      const t = this._t || (this._t = [0, 0, 0]);
      for (let loop = 0; loop < 32; loop++) {
        SF.targetFinderFull(x, y, z, gx, gy, gz, t);
        let dx = t[0] - xr; if (dx > 512 * K) dx -= M; if (dx < -512 * K) dx += M;
        if (dx > 128 * K) dx = 128 * K; if (dx < -128 * K) dx = -128 * K;
        let dy = t[1] - yr; if (dy > 512 * K) dy -= M; if (dy < -512 * K) dy += M;
        if (dy > 128 * K) dy = 128 * K; if (dy < -128 * K) dy = -128 * K;
        xr += (dx * (loop + 8)) >> 5;
        yr += (dy * (loop + 8)) >> 5;
        xr = (xr + (c(((loop << 6) + (this.xBend >> 8)) & 1023) << 3)) & RL;
        yr = (yr + (s(((loop << 6) + (this.yBend >> 8)) & 1023) << 3)) & RL;
        const seg = this.segs[loop];
        seg.px = seg.onPrev ? seg.x : x; seg.py = seg.onPrev ? seg.y : y; seg.pz = seg.onPrev ? seg.z : Math.abs(z);
        seg.x = x >>> 0; seg.y = y >>> 0; seg.z = Math.abs(z) | 0;
        x = (x - ((s(xr >> 10) * c(yr >> 10)) << 1)) >>> 0;
        y = (y - ((c(xr >> 10) * c(yr >> 10)) << 1)) >>> 0;
        z = (z + (s(yr >> 10) << 13)) | 0;
        seg.x2 = x >>> 0; seg.y2 = y >>> 0; seg.z2 = Math.abs(z) | 0;
        seg.onPrev = true; seg.born = false;
      }
      this.xBend += (rng.next() & 16383) - 8192;
      if (this.xBend > 128 * K) this.xBend = 128 * K; if (this.xBend < -128 * K) this.xBend = -128 * K;
      this.yBend += (rng.next() & 16383) - 8192;
      if (this.yBend > 128 * K) this.yBend = 128 * K; if (this.yBend < -128 * K) this.yBend = -128 * K;
    }
  }
  SF.BeamLaser = BeamLaser;

  // armlink_resortlist (SF_ARMLink.s), called from collision_update at the end of every frame for lasers and
  // ships: a stable insertion sort, ascending by the signed x_pos. Equal keys keep their order.
  SF.resortList = function (items) { items.sort((a, b) => (a.x | 0) - (b.x | 0)); };
  LaserList.prototype.resort = function () { SF.resortList(this.items); };
  SF.LaserList = LaserList;

  // invented (softAim): a shot of a ship that flies xv, yv, zv leaves along dir (a unit vector, z up) and not along the nose
  SF.turnLaser = function (L, xv, yv, zv, dir) {
    const x = Math.round(dir[0] * 16777216), y = Math.round(dir[1] * 16777216), z = Math.round(dir[2] * 16777216);
    L.xv = (xv + x) | 0; L.yv = (yv + y) | 0; L.zv = (zv + z) | 0; L.x2 = (L.x + x + (x >> 1)) >>> 0; L.y2 = (L.y + y + (y >> 1)) >>> 0; L.z2 = (L.z + z + (z >> 1)) | 0;
  };

  // small_fighter_lasers + add_small_fighter_laser (Laser_Control.c ~402 / ~503) for the player's ship.
  // ship: SF.Ship (float cells); points: the 3 fire points; ref: owner ref (the player's ship ref, > 16384).
  // Returns the list of shots fired (for muzzle FX). Sets ship.counter = 2 (fire every other frame).
  // dir (invented, softAim): the direction of the whole salvo instead of the nose's (SF.Aim.pull, sf_lockon.js)
  SF.fireSmallFighterLasers = function (lasers, ship, points, ref, dir) {
    let level = ship.perf.weapons[SF.WEAPON.LASER];
    if (level === 255) level = ((ship.ref | 0) >> 5) & 7;   // 255: "per ship" ((long) ship >> 5) & 7; invented: ref for the pointer
    const shots = SF.LASER_LEVELS[level] || [];             // no case outside 0..7: no laser, but the delay is still set
    const P24 = 16777216, out = [];
    const sx = SF.toFixed24(ship.x), sy = SF.toFixed24(ship.y), sz = Math.round(ship.z * P24);
    for (const [pt, power] of shots) {
      const p = points[pt];
      const n = SF.rotateNode(p[0], p[1], p[2], ship.x_rot, ship.y_rot, ship.z_rot, [0, 0, 0]);
      const L = lasers.add(sx + n[0], sy + n[1], sz + n[2], ship.x_vel, ship.y_vel, ship.z_vel,
        ship.x_rot, ship.y_rot, power, ref, LASER_TYPE_SMALL_SHIP);
      if (L && dir) SF.turnLaser(L, ship.x_vel, ship.y_vel, ship.z_vel, dir);
      if (L) out.push({ laser: L, point: pt, power });
    }
    ship.counter = 2;
    return out;
  };

  // =============================================================================================================
  // M5: Weapons.c — missiles, SAMs, mega bombs, mines and wing pods. They are entries of the ships list (class
  // WEAPON), kept in the original fixed point. An entry is the memset-0 ship_stack of armlink_sorttolist: every
  // field starts at 0 and only what the add_* function writes is set.
  // Pointers: the original stores ship_stack pointers in who_owns_me / target / what_hit_me. Here an entry's owner
  // and target are the entry objects themselves (the player's ship = Game.proxy), or a poly_map grid ref
  // 0..16383 (SAM owners, ATG targets). Lasers keep numeric owners (SF.PLAYER_REF for the player and its pods).
  const WT = { AIR_TO_GROUND: 96, AIR_TO_AIR: 97, MINE: 98, MEGA_BOMB: 99, WING_POD: 100, SAM_TO_AIR: 101 };   // Weapons.h
  // invented, read only: can this missile still reach him in the ticks it has left (shields)? It gains 48 a tick and loses 1/128: at most 1.5 cells a
  // tick, 63 cells in a whole life (measured: 65 at one who stands). He may fly towards it, or away: that counts half, he can turn. A cruiser in space fires at him from 170 cells away, and a warning that is always on warns of nothing
  SF.canReach = function (e, P, g) {
    if (g && g.mm && g.mm.dock && g.mm.dock.status !== 0) return false;      // (in the mothership's bay nothing hits him)
    const dx = (P.x - e.x) | 0, dy = (P.y - e.y) | 0, dz = P.z - e.z, d = Math.hypot(dx, dy, dz), n = e.shields; if (d < 12 * 16777216) return true;
    const v = Math.hypot(e.xv, e.yv, e.zv) / 16777216, near = -((P.xv || 0) * dx + (P.yv || 0) * dy + (P.zv || 0) * dz) / d / 16777216;
    return d / 16777216 <= 1.5 * n - 128 * Math.max(0, 1.5 - v) * (1 - Math.exp(-n / 128)) + (near > 0 ? near : near / 2) * n + 3;
  };
  // the missiles that hunt P and can reach him, the nearest first: { e, x, y, z, d } in cells. out: the list to fill
  SF.threats = function (g, P, out) {
    let n = 0; for (const e of g.ships.items) if (e.alive && e.kind === 'weapon' && e.target === P && e.owner !== P && e.shields > 0 && SF.canReach(e, P, g)) { const q = out[n] || (out[n] = {}); n++; q.e = e; q.x = (e.x >>> 0) / 16777216; q.y = (e.y >>> 0) / 16777216; q.z = e.z / 16777216; q.d = Math.hypot((P.x - e.x) | 0, (P.y - e.y) | 0, P.z - e.z) / 16777216; }
    out.length = n; return out.sort((a, b) => a.d - b.d);
  };
  SF.WEAPON_TYPE = WT;
  SF.WEAPON_TYPE_NAMES = { 96: 'ATG', 97: 'ATA', 98: 'MINE', 99: 'MEGA BOMB', 100: 'WING POD', 101: 'SAM' };
  const POD_1 = 1, POD_2 = 2, POD_3 = 4, POD_4 = 8;                                                              // Weapons.h
  SF.POD = { 1: POD_1, 2: POD_2, 3: POD_3, 4: POD_4 };
  const RL = (1 << 20) - 1;
  // Weapons.c wing_pod_control: "static long pod_shield_adder = 7" is shared by every pod and never reset (it lives
  // as long as the program: here the page). One pod call in 7 gives that pod +1 shield.
  SF.podShieldAdder = 7;

  // the memset-0 ship_stack (plus the demo's render bookkeeping: px/py/pz/born for interpolation)
  // invented (GROUND AS YOU SEE IT, asked without NO SHOT SLIPS THROUGH): a missile, bomb or mine that meets the ground on its way from the last place
  // to this one stops where it met it. -> ~height as checkCollision, or 0
  const WAY = { x: 0, y: 0, z: 0, t: 0 };
  function groundFirst(W, e) {
    const g = SF.groundOptions.seenGround ? W.checkGround(e.px, e.py, e.pz, e.x, e.y, e.z, WAY) : 0;
    if (g !== 0) { e.x = WAY.x; e.y = WAY.y; e.z = WAY.z; }
    return g;
  }
  function blankEntry(type) {
    return {
      kind: type === WT.WING_POD ? 'pod' : 'weapon', type, isWeapon: true,
      x: 0, y: 0, z: 0, xr: 0, yr: 0, zr: 0, xv: 0, yv: 0, zv: 0, speed: 0, shields: 0, counter: 0,
      xc: 0, yc: 0, gx: 0, gy: 0, gz: 0, ref: 0, owner: 0, target: null, hitBy: 0, whoHit: 0, zRoller: 0,
      collisionSize: 0, px: 0, py: 0, pz: 0, born: true,
    };
  }
  SF.blankEntry = blankEntry;
  const imul = Math.imul;

  // the original's velocity from heading/pitch and speed (missiles; ship_control has the same lines)
  function velFromRot(e) {
    const s = SF.sinT, c = SF.cosT, xr = e.xr >> 10, yr = e.yr >> 10;
    e.xv = -imul((s(xr) * c(yr)) >> 12, e.speed) | 0;
    e.yv = -imul((c(xr) * c(yr)) >> 12, e.speed) | 0;
    e.zv = imul(s(yr), e.speed) | 0;
  }

  class Arsenal {
    // game: SF.Game (world, destr, ships, lasers, proxy = the player's ship record, ship = SF.Ship,
    // combat.missileCollision; the pod counter is SF.groundState.podCounter)
    constructor(game) { this.g = game; this.events = []; }

    insert(src, type) {
      const e = blankEntry(type);
      return this.g.ships.add(e, src.x | 0) ? e : null;            // armlink_sorttolist(&ships, ship->x_pos)
    }

    // ---- add_air_to_ground (Weapons.c ~65): an ATG missile from `src` at the ground object src.target (grid ref)
    addAirToGround(src) {
      const rng = SF.rng, W = this.g.world;
      src.counter = 8;
      const atg = this.insert(src, WT.AIR_TO_GROUND);
      if (!atg) return null;
      const xg = src.target & 127, yg = src.target >> 7, type = W.poly[(yg << 7) | xg];
      let aim = (W.height[((yg << 1) << 8) | (xg << 1)] - 17) << 21;
      if (aim < 0) aim = 0;
      aim += this.g.destr.missileAim[type & 63] | 0;                // (details + type)->missile_aim, fixed at setup
      // (invented guard & 63: the C would read past the 64 static records for ids >= 64; ATG targets are 0..61)
      atg.x = src.x >>> 0; atg.y = src.y >>> 0; atg.z = src.z | 0;
      atg.xr = (src.xr + 16 * ((rng.next() & 2047) - 1024)) & RL;
      atg.yr = (src.yr + 16 * ((rng.next() & 2047) - 1024)) & RL;
      atg.zr = src.zr;
      atg.xv = src.xv | 0; atg.yv = src.yv | 0; atg.zv = src.zv | 0; atg.speed = src.speed | 0;
      atg.shields = 120;
      atg.owner = src.entry || src;
      atg.gx = (xg << 25) >>> 0; atg.gy = (yg << 25) >>> 0; atg.gz = aim | 0;
      atg.collisionSize = 1 << 22;
      atg.px = atg.x; atg.py = atg.y; atg.pz = atg.z;
      this.events.push({ type: 'launch', e: atg });
      return atg;
    }
    // ---- add_air_to_air (Weapons.c ~251): an ATA missile from `src` at the ship entry `target`
    addAirToAir(src, target) {
      const rng = SF.rng;
      src.counter = 8;
      const ata = this.insert(src, WT.AIR_TO_AIR);
      if (!ata) return null;
      ata.x = src.x >>> 0; ata.y = src.y >>> 0; ata.z = src.z | 0;
      ata.xr = (src.xr + 16 * ((rng.next() & 2047) - 1024)) & RL;
      ata.yr = (src.yr + 16 * ((rng.next() & 2047) - 1024)) & RL;
      ata.zr = src.zr;
      ata.xv = src.xv | 0; ata.yv = src.yv | 0; ata.zv = src.zv | 0; ata.speed = src.speed | 0;
      ata.shields = 120; ata.target = target; ata.owner = src.entry || src;
      ata.collisionSize = 1 << 22;
      ata.px = ata.x; ata.py = ata.y; ata.pz = ata.z;
      this.events.push({ type: 'launch', e: ata });
      return ata;
    }
    // ---- add_sam (Weapons.c ~293): a SAM from a ground site (owner = its grid ref) at `target` (the player)
    addSam(x, y, z, target, gridRef) {
      const sam = blankEntry(WT.SAM_TO_AIR);
      if (!this.g.ships.add(sam, x | 0)) return null;
      sam.x = x >>> 0; sam.y = y >>> 0; sam.z = z | 0;
      sam.yr = 256 * 1024;                                          // pointing straight up
      sam.shields = 120; sam.target = target; sam.owner = gridRef;
      sam.collisionSize = 1 << 22;
      sam.px = sam.x; sam.py = sam.y; sam.pz = sam.z;
      this.events.push({ type: 'launch', e: sam });
      return sam;
    }

    // ---- air_to_air_control (Weapons.c ~126): ATG, ATA and SAM missiles. Steer at the target (turn rate limited
    // to 64 << 10 a frame, rates auto-centre by 1/4, applied >> 4), engine always on (+48, friction 1/128), fly,
    // shields -1 a frame (lifetime), hit an object (64 damage) or the ground (dent 12) unless it is the owner
    // (SAMs never hit their own site), then the air hit (missile_collision) and a MISSILE_SMOKE trail (1 draw).
    airToAirControl(m) {
      const W = this.g.world;
      m.px = m.x; m.py = m.y; m.pz = m.z; m.born = false;
      let ax, ay, az;
      const smart = !!(SF.combatOptions && SF.combatOptions.missileGuidance && m.owner === this.g.proxy && m.target !== this.g.proxy && m.type !== WT.SAM_TO_AIR);      // (a missile that has just missed him changes its owner to him: it must not turn smart and take him after all)
      let deadTarget = false;
      if (m.type === WT.AIR_TO_GROUND) {
        ax = m.gx; ay = m.gy; az = m.gz;
        if (smart) {
          const ox = (m.gx >>> 25) & 127, oy = (m.gy >>> 25) & 127, gIdx = (oy << 7) | ox;
          const pType = W.poly[gIdx];
          if (pType) {
            const rec = this.g.destr && this.g.destr.rec(pType);
            const b = rec && rec.boxes && rec.boxes[0];
            if (b) {
              ax = ((ox << 25) + ((b[4] + b[7]) >> 1)) >>> 0;
              ay = ((oy << 25) + ((b[5] + b[8]) >> 1)) >>> 0;
              const gh = Math.max(0, W.height[((oy << 1) << 8) | (ox << 1)] - 17) << 21;
              az = (gh + ((b[6] + b[9]) >> 1)) | 0;
            }
          }
        }
      } else {
        const t = m.target;                                          // a ship entry (or the player's record)
        if (smart && (!t || !t.alive || (typeof t.shields === 'number' && t.shields <= 0))) {
          deadTarget = true;
          ax = (m.x + m.xv) >>> 0; ay = (m.y + m.yv) >>> 0; az = (m.z + m.zv) | 0;
        } else {
          ax = t.x; ay = t.y;
          az = (t.type >> 4) === 7 ? (t.z + ((1 << 23) + (1 << 22))) | 0 : t.z;   // CAR: aim above it
          if (smart) {
            const dx = ((ax - m.x) | 0) / 16777216, dy = ((ay - m.y) | 0) / 16777216, dz = ((az - m.z) | 0) / 16777216;
            const dist = Math.hypot(dx, dy, dz);
            const mSpdCells = Math.max(0.45, (m.speed + 48) / 4096);
            const tGo = Math.min(28, dist / mSpdCells);
            ax = (ax + Math.round((t.xv || 0) * tGo)) >>> 0;
            ay = (ay + Math.round((t.yv || 0) * tGo)) >>> 0;
            az = (az + Math.round((t.zv || 0) * tGo)) | 0;
          }
        }
      }
      // target_finder: aim from the missile at (ax, ay, az), the 32-bit subtractions in the asm's order
      const r = SF.targetFinderFull(m.x, m.y, m.z, ax, ay, az, this._tf || (this._tf = [0, 0, 0]));
      let xa = deadTarget ? 0 : (r[0] - m.xr), ya = deadTarget ? 0 : (r[1] - m.yr);
      if (xa > 512 * 1024) xa -= 1024 * 1024;
      if (ya > 512 * 1024) ya -= 1024 * 1024;
      if (xa < -512 * 1024) xa += 1024 * 1024;
      if (ya < -512 * 1024) ya += 1024 * 1024;
      const lim = smart ? 96 * 1024 : 64 * 1024;
      if (xa > lim) xa = lim;
      if (ya > lim) ya = lim;
      if (xa < -lim) xa = -lim;
      if (ya < -lim) ya = -lim;
      m.xc += xa; m.yc += ya;
      m.xc -= m.xc >> 2; m.yc -= m.yc >> 2;
      m.xr = (m.xr + (m.xc >> (smart ? 3 : 4))) & RL;
      m.yr = (m.yr + (m.yc >> (smart ? 3 : 4))) & RL;
      m.zr = (m.zr + 32 * 1024) & RL;
      m.speed += smart ? 64 : 48;
      m.speed -= m.speed >> 7;
      velFromRot(m);
      m.x = (m.x + m.xv) >>> 0; m.y = (m.y + m.yv) >>> 0; m.z = (m.z + m.zv) | 0;
      m.shields -= 1;
      // Proximity fuse for smart player ATA missiles against agile targets (0.38-cell swept closest approach)
      if (smart && !deadTarget && m.type === WT.AIR_TO_AIR && !m.hitBy && m.target && m.target.alive) {
        const t = m.target;
        const dx0 = ((m.px - (t.px !== undefined ? t.px : t.x)) | 0) / 16777216;
        const dy0 = ((m.py - (t.py !== undefined ? t.py : t.y)) | 0) / 16777216;
        const dz0 = ((m.pz - (t.pz !== undefined ? t.pz : t.z)) | 0) / 16777216;
        const dx1 = ((m.x - t.x) | 0) / 16777216, dy1 = ((m.y - t.y) | 0) / 16777216, dz1 = ((m.z - t.z) | 0) / 16777216;
        const rvx = dx1 - dx0, rvy = dy1 - dy0, rvz = dz1 - dz0;
        const rr = rvx * rvx + rvy * rvy + rvz * rvz;
        const u = rr > 1e-8 ? Math.max(0, Math.min(1, -(dx0 * rvx + dy0 * rvy + dz0 * rvz) / rr)) : 1;
        const cx = dx0 + rvx * u, cy = dy0 + rvy * u, cz = dz0 + rvz * u;
        const fuse = Math.max(0.38, (t.collisionSize || (1 << 22)) / 16777216);
        if (cx * cx + cy * cy + cz * cz <= fuse * fuse) m.hitBy = t;
      }
      let cc;
      if (SF.combatOptions && SF.combatOptions.sweptHits && W.checkSegment) {
        const seg = this._seg || (this._seg = { x: 0, y: 0, z: 0, t: 0 });
        cc = W.checkSegment(m.px, m.py, m.pz, m.x, m.y, m.z, seg, false);
        if (cc !== 0 && cc !== m.owner) { m.x = seg.x; m.y = seg.y; m.z = seg.z; }
      } else {
        cc = groundFirst(W, m) || W.checkCollision(m.x, m.y, m.z);
      }
      if (cc !== 0 && cc !== m.owner) {
        if (cc > 0) this.g.destr.staticExplode(cc, 64);
        else W.dig(m.x / 16777216, m.y / 16777216, 12);
        m.xv = -m.xv | 0; m.yv = -m.yv | 0; m.zv = -m.zv | 0; m.speed = -m.speed | 0;   // reverse on impact
        m.shields = 0;
        this.events.push({ type: 'impact', e: m, obj: cc > 0 ? cc : 0 });
      }
      if (m.hitBy) this.g.combat.missileCollision(m);
      SF.addSmoke('MISSILE');
      this.events.push({ type: 'trail', e: m });
    }

    // ---- mega_bomb_control (Weapons.c ~338): falls with friction 1/128 and gravity 1 << 17, nose down; an object
    // takes 255, the ground a dent of 20; the blast is its explode_ship (MEGA_BOMB style bits, 9 passes)
    megaBombControl(b) {
      const W = this.g.world;
      b.px = b.x; b.py = b.y; b.pz = b.z; b.born = false;
      b.shields -= 1;
      b.x = (b.x + b.xv) >>> 0; b.y = (b.y + b.yv) >>> 0; b.z = (b.z + b.zv) | 0;
      if (this.g.destr.setId !== SF.GRAPHICS_SET.SPACE) {
        b.xv -= b.xv >> 7; b.yv -= b.yv >> 7; b.zv -= b.zv >> 7;
        b.zv -= 1 << 17;
        b.yr = (b.yr - SF.cosT(b.yr >> 10)) & RL;
      }
      let cc;
      if (SF.combatOptions && SF.combatOptions.sweptHits && W.checkSegment) {
        const seg = this._seg || (this._seg = { x: 0, y: 0, z: 0, t: 0 });
        cc = W.checkSegment(b.px, b.py, b.pz, b.x, b.y, b.z, seg, false);
        if (cc !== 0) { b.x = seg.x; b.y = seg.y; b.z = seg.z; }
      } else {
        cc = groundFirst(W, b) || W.checkCollision(b.x, b.y, b.z);
      }
      if (cc !== 0) {
        if (cc > 0) this.g.destr.staticExplode(cc, 255);
        else W.dig(b.x / 16777216, b.y / 16777216, 20);
        b.shields = 0;
        this.events.push({ type: 'impact', e: b, obj: cc > 0 ? cc : 0 });
      }
      if (b.hitBy) this.g.combat.missileCollision(b);
    }
    // ---- add_mega_bomb (Weapons.c ~389): released at 1.5 x the ship's velocity, 400 frames of life
    addMegaBomb(src) {
      src.counter = 16;
      const b = this.insert(src, WT.MEGA_BOMB);
      if (!b) return null;
      b.x = src.x >>> 0; b.y = src.y >>> 0; b.z = src.z | 0;
      b.xr = src.xr; b.yr = src.yr; b.zr = src.zr;
      b.xv = (src.xv + (src.xv >> 1)) | 0; b.yv = (src.yv + (src.yv >> 1)) | 0; b.zv = (src.zv + (src.zv >> 1)) | 0;
      b.shields = 400; b.owner = src.entry || src;
      b.collisionSize = 1 << 22;
      b.px = b.x; b.py = b.y; b.pz = b.z;
      this.events.push({ type: 'launch', e: b });
      return b;
    }

    // ---- mine_control (Weapons.c ~428): drifts towards its target (distance clamped to +-8 cells, v -= d >> 6,
    // drag 1/16), spins, 50 frames of life; objects take 255, the ground a dent of 20
    mineControl(m) {
      const W = this.g.world, t = m.target, L = 8 * 16777216;
      m.px = m.x; m.py = m.y; m.pz = m.z; m.born = false;
      let xd = (m.x - t.x) | 0; if (xd < -L) xd = -L; if (xd > L) xd = L;
      let yd = (m.y - t.y) | 0; if (yd < -L) yd = -L; if (yd > L) yd = L;
      let zd = (m.z - t.z) | 0; if (zd < -L) zd = -L; if (zd > L) zd = L;
      m.x = (m.x + m.xv) >>> 0; m.y = (m.y + m.yv) >>> 0; m.z = (m.z + m.zv) | 0;
      m.zr = (m.zr + 64 * 1024) & RL;
      m.xv -= xd >> 6; m.yv -= yd >> 6; m.zv -= zd >> 6;
      m.xv -= m.xv >> 4; m.yv -= m.yv >> 4; m.zv -= m.zv >> 4;
      m.shields -= 1;
      let cc;
      if (SF.combatOptions && SF.combatOptions.sweptHits && W.checkSegment) {
        const seg = this._seg || (this._seg = { x: 0, y: 0, z: 0, t: 0 });
        cc = W.checkSegment(m.px, m.py, m.pz, m.x, m.y, m.z, seg, false);
        if (cc !== 0) { m.x = seg.x; m.y = seg.y; m.z = seg.z; }
      } else {
        cc = groundFirst(W, m) || W.checkCollision(m.x, m.y, m.z);
      }
      if (cc !== 0) {
        if (cc > 0) this.g.destr.staticExplode(cc, 255);
        else W.dig(m.x / 16777216, m.y / 16777216, 20);
        m.shields = 0;
        this.events.push({ type: 'impact', e: m, obj: cc > 0 ? cc : 0 });
      }
      if (m.hitBy) this.g.combat.missileCollision(m);
    }
    // ---- add_mine (Weapons.c ~488): dropped at the ship's velocity at ship->target; every missile that was
    // chasing the dropping ship now chases the mine
    addMine(src) {
      src.counter = 12;
      const m = this.insert(src, WT.MINE);
      if (!m) return null;
      m.x = src.x >>> 0; m.y = src.y >>> 0; m.z = src.z | 0;
      m.xr = src.xr; m.yr = src.yr; m.zr = src.zr;
      m.xv = src.xv | 0; m.yv = src.yv | 0; m.zv = src.zv | 0;
      m.shields = 50; m.owner = src.entry || src; m.target = src.target;
      m.collisionSize = 1 << 22;
      const me = src.entry || src;
      for (const s of this.g.ships.items) {
        if (s.alive && (s.type >> 4) === 6 && s.target === me) s.target = m;
      }
      m.px = m.x; m.py = m.y; m.pz = m.z;
      this.events.push({ type: 'launch', e: m });
      return m;
    }

    // ---- wing_pod_control (Weapons.c ~537): a pod flies in formation off its ship (rotate_node_from_c of the slot
    // offset), recoils (goto_y) when it fires, fires a laser (POWER_2 inner pods, POWER_4 outer) on its frame of
    // the 4-frame pod_counter while the ship requests the laser, adds thrust (+16 speed, WING_POD_SMOKE) while the
    // ship's engine is on, digs 8 / rams objects with speed >> 2, and dies with its ship.
    wingPodControl(pod) {
      const g = this.g, ship = pod.owner, W = g.world;              // ship: the owner's record (Game.proxy)
      pod.px = pod.x; pod.py = pod.y; pod.pz = pod.z; pod.born = !pod.placed;   // render: no blend from (0, 0, 0)
      SF.podShieldAdder -= 1;
      if (SF.podShieldAdder <= 0) { if (pod.shields < 120) pod.shields += 1; SF.podShieldAdder = 7; }
      let nx = 0, ny = 0, nz = 0;
      if (pod.ref & POD_1) { nx = 512 * 3 + 256 + 128; ny = -(256 * 4) + pod.gy; nz = 0; }
      if (pod.ref & POD_2) { nx = -512 * 3 - 256 - 128; ny = -(256 * 4) + pod.gy; nz = 0; }
      if (pod.ref & POD_3) { nx = 512 * 4 + 256 + 128; ny = -(256 * 5) + pod.gy; nz = 256; }
      if (pod.ref & POD_4) { nx = -512 * 4 - 256 - 128; ny = -(256 * 5) + pod.gy; nz = 256; }
      const n = SF.rotateNode(nx << 11, ny << 11, nz << 11, ship.xr, ship.yr, ship.zr, this._nd || (this._nd = [0, 0, 0]));
      pod.x = (ship.x + n[0]) >>> 0; pod.y = (ship.y + n[1]) >>> 0; pod.z = (ship.z + n[2]) | 0;
      pod.xr = ship.xr; pod.yr = ship.yr; pod.zr = ship.zr;
      pod.xv = ship.xv; pod.yv = ship.yv; pod.zv = ship.zv;
      pod.speed = ship.speed;
      pod.gy -= pod.gy >> 2;
      if (!pod.placed) { pod.px = pod.x; pod.py = pod.y; pod.pz = pod.z; pod.placed = true; }
      // the pod as a laser: one pod a frame (pod->ref == 1 << pod_counter) while the ship's fire request is the laser
      if (ship.fireRequest === 0 && pod.ref === (1 << SF.groundState.podCounter)) {
        const power = (pod.ref & POD_1 || pod.ref & POD_2) ? LASER.POWER_2 : LASER.POWER_4;
        const L = g.lasers.add(pod.x, pod.y, pod.z, pod.xv, pod.yv, pod.zv, pod.xr, pod.yr, power, ship.laserOwner, LASER_TYPE_SMALL_SHIP);
        const dir = L && g.combat.aim && ship === g.proxy ? g.combat.aim.pull() : null; if (dir) SF.turnLaser(L, pod.xv, pod.yv, pod.zv, dir);      // (invented, softAim: the pods shoot at what the ship shoots at)
        pod.gy -= 256;
        this.events.push({ type: 'podFire', pod, laser: L, power });
      }
      // the pod as an engine
      if (ship.thrustControl !== 0) {
        SF.addSmoke('WING_POD');
        ship.addSpeed(16);                                           // ship->speed += 16
        pod.gy += 32;
        this.events.push({ type: 'podThrust', pod });
      }
      const cc = W.checkCollision(pod.x, pod.y, pod.z);
      if (cc !== 0 && cc !== ship.owner) {
        if (cc > 0) g.destr.staticExplode(cc, pod.speed >> 2);
        else W.dig(pod.x / 16777216, pod.y / 16777216, 8);
        pod.shields -= pod.speed >> 2;
        this.events.push({ type: 'impact', e: pod, obj: cc > 0 ? cc : 0 });
      }
      if (ship.shields <= 0) pod.shields = 0;                        // the pod dies with its ship
      if (pod.shields <= 0) ship.setPodBits(ship.podBits() & ~pod.ref);
      if (pod.hitBy) g.combat.missileCollision(pod);
    }
    // ---- add_wing_pod (Weapons.c ~685): the first free slot of POD_1..POD_4 (checked 4, 3, 2, 1: the last free
    // one wins = the lowest); the pod starts at 0, 0, 0 until its first wing_pod_control
    addWingPod(ship) {
      const bits = ship.podBits();
      let pod = -1;
      if ((bits & POD_4) === 0) pod = POD_4;
      if ((bits & POD_3) === 0) pod = POD_3;
      if ((bits & POD_2) === 0) pod = POD_2;
      if ((bits & POD_1) === 0) pod = POD_1;
      if (pod < 0) return null;
      const e = blankEntry(WT.WING_POD);
      if (!this.g.ships.add(e, ship.x | 0)) return null;
      e.shields = 120; e.owner = ship; e.gy = 0; e.counter = 0; e.ref = pod;
      e.collisionSize = 1 << 22;                                     // (1 << 24 first, then overwritten)
      ship.setPodBits(bits | pod);
      if (this.g.podTrack) this.g.podTrack.R.push(e);   // (re-added during a megaship death: Game.collisionUpdate)
      this.events.push({ type: 'podAdded', e });
      return e;
    }

    // ---- weapon_control (Weapons.c ~19): the ships-list dispatch for class WEAPON
    weaponControl(e) {
      switch (e.type) {
        case WT.AIR_TO_GROUND: case WT.AIR_TO_AIR: case WT.SAM_TO_AIR: this.airToAirControl(e); break;
        case WT.MEGA_BOMB: this.megaBombControl(e); break;
        case WT.MINE: this.mineControl(e); break;
        case WT.WING_POD: this.wingPodControl(e); break;
      }
    }

    // ---- ship_control fire block, WEAPON_ECM (Ship_Control.c ~628): every weapon in the ships list except mega
    // bombs and wing pods dies (the ship's own missiles too), 64 MISSILE_SMOKE flares at the ship's velocity
    // +- half a cell (3 draws + add_smoke's 1 each), fire delay 8
    ecm(src) {
      const rng = SF.rng;
      for (const s of this.g.ships.items) {
        if (s.alive && (s.type >> 4) === 6 && s.type !== WT.MEGA_BOMB && s.type !== WT.WING_POD) s.shields = 0;
      }
      for (let i = 0; i < 64; i++) {
        // argument evaluation order of the three draws is up to the C compiler; the count is what keeps the stream
        const xv = (src.xv + ((rng.next() & ((1 << 22) - 1)) - (1 << 21))) | 0;
        const yv = (src.yv + ((rng.next() & ((1 << 22) - 1)) - (1 << 21))) | 0;
        const zv = (src.zv + ((rng.next() & ((1 << 22) - 1)) - (1 << 21))) | 0;
        SF.addSmoke('MISSILE');
        this.events.push({ type: 'flare', x: src.x, y: src.y, z: src.z, xv, yv, zv });
      }
      src.counter = 8;
    }
  }
  SF.Arsenal = Arsenal;
})(typeof window !== 'undefined' ? window : globalThis);
