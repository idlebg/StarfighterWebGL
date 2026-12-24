// sf_destruction.js — destructible ground objects on the 25 Hz tick (M3). Exact ports, in the original's fixed
// point and arm_random order:
//   Setup_Tables.c   setup_tables (relocation score fix, collision_map, collision pointers, hangars, clouds, tall
//                    trees, star/planet draws)
//   Collision.s      check_static_object_collision + check_collision_boxes (World.objectHit hook)
//   Explosion.c      static_explode, explode_next_frame, explosion_update, explode_static_graphic,
//                    explode_static_from_collision_box, add_explosion_section, explosion_section_control,
//                    find_group_centre_point, add_section_smoke, explode_ship + explode_ship_from_collision_box
//                    (section case)
//   Graphics_Set.c   explosion_check_earth_land_graphics, explosion_next_frame_earth_land_graphics,
//                    check_bonus_earth_land_graphics (the inert destroy-order jackpot)
//   Bit_Control.c    add_bit, bit_update (debris that digs and knocks)
// Object data (hits, scores, collision boxes, explosion nodes, section groups) comes from the original graphics
// files (demo/data/graphics_*.js, tools/export_graphics.py). Everything visible (fire, smoke, sounds) is emitted as
// events for SF.fx / SF.audio; smoke's own arm_random draws are burnt with SF.addSmoke so the stream stays in step.
(function (root) {
  'use strict';
  const SF = root.SF;
  const RL = (1 << 20) - 1;
  const STYLE = { NORMAL: 0, MEGA_BOMB: 1, COMET: 2, LOADS_OF_BITS: 3 };   // Explosion.h
  SF.EXPLOSION_STYLE = STYLE;
  const MAX_EXPLOSIONS = 32, MAX_BITS = 64;                                  // Explosion_Struct.h, Bit_Struct.h
  const OBJECT_CLOUD = 60, OBJECT_BONUS_CRYSTAL_ADDER = 61;                  // Graphics_Set.h
  const GRAPHICS = { EARTH_LAND: 0, EARTH_SEA: 1, CHEMICAL: 2, THORG: 3, SPACE: 4, DEATH_STAR: 5 };
  SF.GRAPHICS_SET = GRAPHICS;
  // mission.hangar_capacity (Setup_Tables.c ~83), written next to every hangar in setup. The game sets
  // Destruction.hangarCapacity: 0 in a free flight without enemy fighters (SF.combatOptions.fighters, sf_game.js), else
  // the map's mission value; invented default 4 for the M3 oracle tests (tools/destr_sim.py uses the same). Only
  // ground_update (hangars launching ships) reads it.
  const HANGAR_CAPACITY = 4;
  // Collision.s collision pointers (Setup_Tables.c writes them around big objects): step towards the object
  const PTR = { 248: [1, 1], 249: [0, 1], 250: [-1, 1], 251: [-1, 0], 252: [-1, -1], 253: [0, -1], 254: [1, -1], 255: [1, 0] };
  const COLL = { UP_RIGHT: 248, UP: 249, UP_LEFT: 250, LEFT: 251, DOWN_LEFT: 252, DOWN: 253, DOWN_RIGHT: 254, RIGHT: 255 };

  // ---- Graphics_Set.c explosion_check_earth_land_graphics: per type [hidden bonus macro, explosion style,
  // STATIC_REPLACE_WITH id or 0]. Styles: 0 small, 1 small mushroom, 2 small fast, 3 small fast mushroom,
  // 4 medium, 5 medium mushroom, 6 medium fast, 7 medium fast mushroom, 8 big, 9 big mushroom, 10 big fast,
  // 11 big fast mushroom, 12 megatower 2 groups, 13 tower 1 group, 14 star tower 4 groups, 15 palace 3 groups.
  // The STATIC_CRYSTAL_CHANCE_* macros are empty in the final build.
  const EL = [null,
    [1, 0, 38], [0, 1, 38], [0, 3, 0], [0, 2, 38], [0, 3, 38], [0, 7, 38], [0, 11, 36], [0, 11, 35],   // 1 GUN1 .. 8 TALL_HANG
    [1, 8, 0], [0, 8, 36], [0, 10, 35], [0, 12, 38], [0, 13, 35], [0, 12, 38], [0, 8, 35], [0, 13, 35], // 9 ARCH_TOWER .. 16 FACTORY2
    [0, 8, 35], [0, 13, 38], [0, 8, 38], [0, 6, 0], [0, 6, 0], [0, 10, 37], [1, 0, 0], [0, 4, 38],     // 17 L_TOWER2 .. 24 DOME_S
    [1, 4, 0], [0, 6, 38], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], // 25 BIG_TREE .. 33 PIPE2
    [1, 4, 0], [0, 4, 38], [0, 4, 35], [0, 4, 35], [0, 0, 0],                                          // 34 TALL_TREE .. 38 DESTROYED_SMALL
  ];
  // explosion_next_frame_earth_land_graphics: "these all set to die if left alone" (links and pipes)
  const EL_LINKED = new Set([20, 21, 27, 28, 29, 30, 31, 32, 33]);
  // check_bonus_earth_land_graphics order: GUN1 -> SAM_BASE3 -> B_OFFICE -> T_OFFICE. In the final build the
  // EARTH_LAND_HIDDEN_BONUS macro is only in the GUN1, ARCH_TOWER and tree cases (column 0 above), so it can never
  // complete. SF.destructionOptions.jackpot (M6 director's cut) also wires it into SAM_BASE3, B_OFFICE, T_OFFICE.
  const JACKPOT_EXTRA = new Set([6, 10, 13]);
  // damageScale: invented (2026-12-20). 1 = the original; the page's ARMOUR option sets 3 or 6 so that objects need
  // a third / a sixth of the hits. Node tests and the oracles run with 1.
  SF.destructionOptions = { jackpot: false, damageScale: 1 };
  SF.EL_RECIPES = EL;

  // explode_static_graphic: [size, base explosion velocity, sound, mushroom cloud, section groups]
  // sections: list of [group mask (don't plot / don't explode now), centre group]; finalMask = the bit_mask used
  // for the collision-box explosion afterwards.
  const STYLES = [
    { size: 2, vel: 9, sound: 'small' }, { size: 2, vel: 11, sound: 'medium', mush: 'SMALL_MUSHROOM_CLOUD' },
    { size: 2, vel: 13, sound: 'small' }, { size: 2, vel: 15, sound: 'medium', mush: 'SMALL_MUSHROOM_CLOUD' },
    { size: 6, vel: 17, sound: 'medium' }, { size: 6, vel: 19, sound: 'big', mush: 'MEDIUM_MUSHROOM_CLOUD' },
    { size: 6, vel: 21, sound: 'medium' }, { size: 6, vel: 23, sound: 'big', mush: 'MEDIUM_MUSHROOM_CLOUD' },
    { size: 8, vel: 25, sound: 'big' }, { size: 8, vel: 27, sound: 'very big', mush: 'BIG_MUSHROOM_CLOUD' },
    { size: 8, vel: 29, sound: 'big' }, { size: 8, vel: 29, sound: 'very big', mush: 'BIG_MUSHROOM_CLOUD' },
    { size: 6, vel: 21, sound: 'big', sections: [[2, 0]], mask: 2 },                       // megatower: GROUP_1
    { size: 8, vel: 21, sound: 'big', sections: [[1, 1]], mask: 1 },                       // tower: GROUP_0
    { size: 6, vel: 21, sound: 'big', sections: [[2, 0]], mask: 2 },                       // star tower
    { size: 6, vel: 21, sound: 'big', sections: [[1 + 4 + 8, 1], [1 + 2 + 8, 2], [1 + 2 + 4, 0]], mask: 1 },   // palace
  ];

  // C integer division truncates towards zero
  const idiv = (a, b) => Math.trunc(a / b);
  const P24 = 16777216;

  class Destruction {
    // world: SF.World; gfx: SF_GFXDATA entry for world.graphics; ships: SF.ShipList (sections join it)
    constructor(world, gfx, ships) {
      this.world = world; this.gfx = gfx; this.ships = ships;
      this.setId = gfx ? gfx.setId : -1;
      this.hangarCapacity = HANGAR_CAPACITY;    // mission.hangar_capacity, written into collision_map at setup
      this.collision = new Uint8Array(16384);   // collision_map[128][128] (char: unsigned on ARM)
      this.explosions = [];                     // explode_next_frame queue { grid, counter, dead }
      this.bits = [];                           // debris bits
      this.events = [];                         // for FX / audio / renderer, drained by sf_main
      this.score = 0;
      this.scores = new Int32Array(64); this.shipScores = new Int32Array(128);
      this.bonusRef = 0;                        // bonus_collision_ref (Collision.s): box ref of the last object hit
      this.jackpot = [0, 0, 0, 0];              // bonus_crystal_object.object_1..4
      this.onAddBonus = null;                   // (x, y, z, xv, yv, zv, colour) add_bonus (M4)
      this.onJackpot = null;                    // (ox, oy) 4 parachutes + crystal adder (M4)
      this.onGroundHit = null;                  // (xpos, ypos in height cells) status_groundhit (M6)
      this._secRef = 0x400000;                  // invented: positive owner refs for sections (> any grid ref)
      this.destroyed = 0;
      world.onObjectDug = (ox, oy) => this.staticExplode(ox + (oy << 7), 255);
      world.staticExplode = (grid, damage) => this.staticExplode(grid, damage);   // player rams (Ship_Control.c)
      world.objectHit = (ox, oy, xp, yp, zp) => this.objectHit(ox, oy, xp, yp, zp);
      world.objectSegmentHit = (ox, oy, x0, y0, z0, dx, dy, dz, out, wide) => this.objectSegmentHit(ox, oy, x0, y0, z0, dx, dy, dz, out, wide);
      world.setBonusRef = (r) => { this.bonusRef = r; };
    }
    rec(type) { return (this.gfx && this.gfx.statics[type]) || null; }
    // message_addscore (SF_Message.c ~295): the score, and the extra-life check at that moment (onScore, M5)
    addScore(n) {
      const old = this.score;
      this.score += n;
      if (this.onScore) this.onScore(old, this.score);
    }

    // ---- Setup_Tables.c setup_tables, the parts that touch the map and the rng (called right after
    // arm_randominit, control_startmission). The graphics file is relocated on every load in the demo.
    setup() {
      const rng = SF.rng, W = this.world, P = W.poly, H = W.height, C = this.collision, g = this.gfx;
      // relocation: missile_aim >= 1 << 22; score <= 0 -> 25 * (arm_random() & 255). Empty records count too
      // (their score is 0), statics 0..63 then ships 0..127 (the bits table has no score fix). SF_Access.c reloads
      // (and Setup_Tables.c relocates) the graphics file only when the planet type changes (cache_planet): a map
      // on the same planet as the previous one keeps the scores rolled then and draws nothing here.
      // the cache lives as long as the page (a fresh page = the first mission after power-on)
      const cache = Destruction.cache;
      if (cache && cache.name === (W.graphics) && cache.scores) {
        this.scores.set(cache.scores); this.shipScores.set(cache.shipScores);
      } else for (let i = 0; i < 64; i++) {
        const r = g && g.statics[i];
        let s = r ? r.score : 0;
        if (s <= 0) s = 25 * (rng.next() & 255);
        this.scores[i] = s;
      }
      if (!(cache && cache.name === W.graphics && cache.scores)) {
        for (let i = 0; i < 128; i++) {
          const r = g && g.ships[i];
          let s = r ? r.score : 0;
          if (s <= 0) s = 25 * (rng.next() & 255);
          this.shipScores[i] = s;
        }
        Destruction.cache = { name: W.graphics, scores: this.scores.slice(), shipScores: this.shipScores.slice() };
      }
      this.missileAim = new Int32Array(64);
      for (let i = 0; i < 64; i++) { const r = g && g.statics[i]; this.missileAim[i] = Math.max(1 << 22, r ? r.missileAim : 0); }
      C.fill(0);
      // hit counters + collision pointers around big objects (x outer, y inner; the live map is read, so a
      // pointer written over a not-yet-visited object hides it, as in the original)
      for (let x = 0; x < 128; x++) for (let y = 0; y < 128; y++) {
        const type = P[(y << 7) | x];
        if (type === 0 || type >= 64) continue;
        const r = this.rec(type);
        C[(y << 7) | x] = r ? r.hits & 255 : 0;
        const xs = r ? (r.size[0] + (1 << 23)) >> 25 : 0, ys = r ? (r.size[1] + (1 << 23)) >> 25 : 0;
        const put = (px, py, v) => { P[((py & 127) << 7) | (px & 127)] = v; };
        for (let k = 1; k <= xs; k++) { put(x - k, y, COLL.RIGHT); put(x + k, y, COLL.LEFT); }
        for (let k = 1; k <= ys; k++) {
          put(x, y + k, COLL.DOWN); put(x, y - k, COLL.UP);
          for (let d = 1; d <= 4; d++) {
            if (xs < d) break;
            put(x - d, y + k, COLL.DOWN_RIGHT); put(x - d, y - k, COLL.UP_RIGHT);
            put(x + d, y + k, COLL.DOWN_LEFT); put(x + d, y - k, COLL.UP_LEFT);
          }
        }
      }
      // hangars, random clouds, last-minute tall trees (x outer, y inner)
      const space = this.setId === GRAPHICS.SPACE, sky = this.setId !== GRAPHICS.DEATH_STAR && !space;
      for (let x = 0; x < 128; x++) for (let y = 0; y < 128; y++) {
        const i = (y << 7) | x;
        if (P[i] === 7 || P[i] === 8) C[(y << 7) | ((x + 1) & 127)] = this.hangarCapacity;
        if (sky) {
          if (P[i] === 0 && (rng.next() & 2047) === 0) P[i] = OBJECT_CLOUD;
          if (H[((y << 1) << 8) | (x << 1)] < 17 && (rng.next() & 127) === 0) P[i] = OBJECT_CLOUD;
        }
        if (this.setId === GRAPHICS.EARTH_LAND && P[i] === 25 && (rng.next() & 1) === 0) P[i] = 34;   // BIG -> TALL tree
        // space: about every eighth empty cell gets a rock at one of eight heights, one in four a big one (17..24, else 9..16); the hit
        // counters are done, so a rock's stays 0 and any hit destroys it. The guns stand at three heights
        if (space) {
          const at = ((y << 1) << 8) | (x << 1);
          if (P[i] !== 0) { if (P[i] <= 6) H[at] = 17 + ((P[i] - 1) % 3) * 32; }           // SP_SPACE_GUNL .. SP_SPACE_SAMH
          else if ((rng.next() & 7) === 1) {
            const h = rng.next() & 7;
            P[i] = ((rng.next() & 3) === 1 ? 17 : 9) + h;
            H[at] = 17 + (h << 3);
          }
        }
      }
      // star_coords (128 x 4 draws on planets, 128 x 7 in space) and the two planets (4 draws): only the rng count matters here
      for (let i = 0; i < 128 * (space ? 7 : 4) + 4; i++) rng.next();
    }

    // ---- Collision.s check_static_object_collision / check_collision_boxes. Returns -1 = no object (the caller
    // tests the hills), else the poly_map grid ref of the object hit (0 for cell (0, 0) — the original then
    // reports "no collision" and skips the hills, kept).
    objectHit(ox, oy, xp, yp, zp) {
      const P = this.world.poly;
      let type = P[(oy << 7) | ox], guard = 0;
      while (type >= 248 && guard++ < 256) {               // found_collision_pointer: follow to the object
        const d = PTR[type]; ox = (ox + d[0]) & 127; oy = (oy + d[1]) & 127; type = P[(oy << 7) | ox];
      }
      if (type >= 64 || type === 0) return -1;              // cloud range / pointer to a blown-up object
      const grid = (oy << 7) | ox;
      let base = this.world.height[((oy << 1) << 8) | (ox << 1)] - 17;
      base = base < 0 ? 0 : base * 2097152;
      const rx = (xp - ox * 33554432) | 0, ry = (yp - oy * 33554432) | 0, rz = (zp - base) | 0;
      const r = this.rec(type), boxes = r && r.boxes;
      if (boxes) {
        for (const b of boxes) {
          const x1 = b[4], y1 = b[5], z1 = b[6], x2 = b[7], y2 = b[8], z2 = b[9];
          // cmp x,x1 / cmpgt y,y1 / cmpgt z,z1 / blt fail: an equal earlier coordinate skips the later tests
          const lower = rx === x1 || (rx > x1 && (ry === y1 || (ry > y1 && rz >= z1)));
          if (lower && rx < x2 && ry < y2 && rz < z2) { this.bonusRef = b[0]; return grid; }
        }
      }
      this.bonusRef = 0;
      return -1;
    }

    // invented (gameplay options sweptHits): pure segment-vs-static-boxes test without mutating this.bonusRef.
    objectSegmentHit(ox, oy, x0, y0, z0, dx, dy, dz, out, wide) {
      const w = wide || 0;
      const P = this.world.poly;
      let type = P[(oy << 7) | ox], guard = 0;
      while (type >= 248 && guard++ < 256) {
        const d = PTR[type]; ox = (ox + d[0]) & 127; oy = (oy + d[1]) & 127; type = P[(oy << 7) | ox];
      }
      if (type >= 64 || type === 0) return -1;
      const grid = (oy << 7) | ox;
      let base = this.world.height[((oy << 1) << 8) | (ox << 1)] - 17;
      base = base < 0 ? 0 : base * 2097152;
      const rx0 = (x0 - ox * 33554432) | 0, ry0 = (y0 - oy * 33554432) | 0, rz0 = (z0 - base) | 0;
      const r = this.rec(type), boxes = r && r.boxes;
      let bestT = 2.0, bestBonus = 0;
      if (boxes && SF.segmentBoxT) {
        for (const b of boxes) {
          const t = SF.segmentBoxT(rx0, ry0, rz0, dx, dy, dz, b[4] - w, b[5] - w, b[6] - w, b[7] + w, b[8] + w, b[9] + w, false);
          if (t >= 0 && t < bestT) { bestT = t; bestBonus = b[0]; }
        }
      }
      if (bestT <= 1.0) {
        if (out) { out.grid = grid; out.t = bestT; out.bonusRef = bestBonus; }
        return grid;
      }
      return -1;
    }

    // ---- Explosion.c static_explode
    staticExplode(grid, damage) {
      const x = grid & 127, y = grid >> 7;
      const k = SF.destructionOptions.damageScale || 1;          // invented: weaker armour (1 = the original)
      const hits = this.collision[grid] - (k === 1 ? damage : damage * k);
      const type = this.world.poly[grid];
      if (type >= 1 && type <= 63) {
        if (hits <= 0) this.explosionCheck(x, y);
        else this.collision[grid] = hits;
      }
    }

    // ---- explode_next_frame: queue a connected graphic to blow up 2..9 frames later (32 at most)
    explodeNextFrame(grid) {
      const t = this.world.poly[grid];
      if (t === 0 || t >= 64) return;
      let live = 0;
      for (const e of this.explosions) if (!e.dead) live++;
      if (live >= MAX_EXPLOSIONS - 1) return;             // 32 items, one is the end marker: 31 pending
      this.explosions.push({ grid, counter: 2 + (SF.rng.next() & 7), dead: false });
    }
    // ---- explosion_update: counters down; < 0 -> static_explode(grid, 256). Entries added during the pass are
    // visited in the same pass (appended to the list), as in the original.
    explosionUpdate() {
      const E = this.explosions;
      for (let i = 0; i < E.length; i++) {
        const e = E[i];
        if (e.dead) continue;
        e.counter -= 1;
        // static_explode runs BEFORE armlink_deleteitem: the entry still holds its slot while it queues neighbours
        if (e.counter < 0) { this.staticExplode(e.grid, 256); e.dead = true; }
      }
      let w = 0; for (let i = 0; i < E.length; i++) if (!E[i].dead) E[w++] = E[i]; E.length = w;
    }

    // ---- Graphics_Set.c explosion_check_this_graphic -> explosion_check_<set>_graphics. Earth land: the table above
    // (audited); every set: demo/data/recipes.js (tools/export_recipes.py parses Graphics_Set.c; its Earth table
    // equals EL). Neighbours y-1, y+1, x-1, x+1 first (not in the space set), then the type's case:
    // [hidden bonus, style, replacement, STATIC_EXPLODE_NOT].
    explosionCheck(x, y) {
      const P = this.world.poly, RS = root.SF_RECIPES && root.SF_RECIPES[this.setId];
      const linked = this.setId === GRAPHICS.EARTH_LAND ? EL_LINKED : (RS ? (RS._set || (RS._set = new Set(RS.linked))) : null);
      if (!linked) return;                                 // unknown set: nothing
      if (this.setId === GRAPHICS.EARTH_LAND || (RS && RS.neighbours)) {
        const nf = (nx, ny) => { if (linked.has(P[(ny << 7) | nx])) this.explodeNextFrame(nx + (ny << 7)); };
        nf(x, (y - 1) & 127); nf(x, (y + 1) & 127); nf((x - 1) & 127, y); nf((x + 1) & 127, y);
      }
      const type = P[(y << 7) | x];
      const r = this.recipe(type);
      if (!r) return;                                      // clouds, crystal adder: no case
      if (r[3]) { this.collision[(y << 7) | x] = 255; return; }   // STATIC_EXPLODE_NOT: back to 255 hits, never dies
      if (r[0]) this.checkBonus(x, y);                     // EARTH_LAND_HIDDEN_BONUS: the macro comes first in a case
      if (r[1] >= 0) this.explodeStaticGraphic(x, y, r[1]);
      if (r[2]) { this.collision[(y << 7) | x] = 50; P[(y << 7) | x] = r[2]; this.events.push({ type: 'replace', ox: x, oy: y, id: r[2] }); }
      // invented: order. The director's-cut cases check the tracker after the explosion and the rubble, so the
      // T_OFFICE explodes as itself and the fountain (61) replaces its rubble. Macro-first, start_bonus_crystal_adder
      // would write 61 first: the tower would explode with the fountain's record and the rubble would cover it.
      if (this.setId === GRAPHICS.EARTH_LAND && SF.destructionOptions.jackpot && JACKPOT_EXTRA.has(type)) this.checkBonus(x, y, type);
    }
    // the set's case for a poly id: [hidden bonus, style (-1 none), replacement (0 none), STATIC_EXPLODE_NOT], or null
    recipe(type) {
      if (this.setId === GRAPHICS.EARTH_LAND) return EL[type] || null;
      const RS = root.SF_RECIPES && root.SF_RECIPES[this.setId];
      return (RS && RS.recipes[type]) || null;
    }
    // poly ids that some case of this set writes as its replacement (rubble, stumps): left after a destruction
    replacementIds() {
      if (this._repl && this._repl.set === this.setId) return this._repl.ids;
      const ids = new Set();
      if (this.setId === GRAPHICS.EARTH_LAND) { for (const r of EL) if (r && r[2]) ids.add(r[2]); }
      else {
        const RS = root.SF_RECIPES && root.SF_RECIPES[this.setId];
        if (RS) for (const k in RS.recipes) if (RS.recipes[k][2]) ids.add(RS.recipes[k][2]);
      }
      this._repl = { set: this.setId, ids };
      return ids;
    }
    // check_bonus_earth_land_graphics: the destroy-order tracker (GUN1 -> SAM_BASE3 -> B_OFFICE -> T_OFFICE).
    // t: the type (the director's-cut cases pass it, the cell already holds the replacement then)
    checkBonus(x, y, t = this.world.poly[(y << 7) | x]) {
      const J = this.jackpot;
      if (t === 1 && J[0] === 0) { J[0] = t; this.events.push({ type: 'jackpot', step: 1 }); return; }
      if (t === 6 && J[1] === 0 && J[0] === 1) { J[1] = t; this.events.push({ type: 'jackpot', step: 2 }); return; }
      if (t === 10 && J[2] === 0 && J[0] === 1 && J[1] === 6) { J[2] = t; this.events.push({ type: 'jackpot', step: 3 }); return; }
      if (t === 13 && J[3] === 0 && J[0] === 1 && J[1] === 6 && J[2] === 10) {
        J[3] = t; this.events.push({ type: 'jackpot', step: 4 });
        if (this.onJackpot) this.onJackpot(x, y);            // bonus_parachute(0) x4 + start_bonus_crystal_adder
        return;
      }
      J[0] = J[1] = J[2] = J[3] = 0;
      this.events.push({ type: 'jackpot', step: 0 });
    }

    // ---- Explosion.c explode_static_graphic
    explodeStaticGraphic(x, y, style) {
      const W = this.world, P = W.poly, type = P[(y << 7) | x];
      const xp = (x * 33554432) >>> 0, yp = (y * 33554432) >>> 0;
      let zp = (W.height[((y << 1) << 8) | (x << 1)] - 17) * 2097152;
      if (zp < 0) zp = 0;
      const st = STYLES[style] || STYLES[0];
      const vel = st.vel + (SF.rng.next() & 3);
      // add_smoke(mushroom cloud): BIG/SMALL draw nothing now but emit MUSHROOM_SMOKE for 8 frames (SF.smokeTick);
      // MEDIUM_MUSHROOM_CLOUD (10) has no case in add_smoke and is not a mushroom in smoke_update: no draws at all
      if (st.mush) SF.addSmoke(st.mush);
      if (st.sections) for (const [mask, centre] of st.sections) this.addExplosionSection(xp, yp, zp, 0, 0, 1 << 22, type, mask, centre);
      this.events.push({ type: 'explode', ox: x, oy: y, id: type, style, size: st.size, sound: st.sound, mush: st.mush || null, x: xp, y: yp, z: zp });
      this.explodeStaticFromCollisionBox(x + (y << 7), vel, x + (y << 7), STYLE.NORMAL, st.sections ? st.mask : 255);
      if (P[(y << 7) | x] !== OBJECT_BONUS_CRYSTAL_ADDER) {
        P[(y << 7) | x] = 0; this.collision[(y << 7) | x] = 0;
        this.events.push({ type: 'replace', ox: x, oy: y, id: 0 });
      }
      // status_groundhit (only its GROUND_NULL marking, SF.Game.onGroundHit) + message_addscore
      if (this.onGroundHit) this.onGroundHit(x << 1, y << 1);
      this.addScore(this.scores[type] || 0);
      this.destroyed++;
    }

    // ---- Explosion.c explode_static_from_collision_box: debris bits on a grid over every collision box of the
    // groups in bit_mask, explosion smoke, then the crystals of the explosion nodes (colour2 == 8: 1/8 chance of a
    // random colour; anything else: a guaranteed crystal of colour colour2 & 7).
    explodeStaticFromCollisionBox(grid, vel, owner, style, mask) {
      const rng = SF.rng, W = this.world;
      let xr = rng.next() & 1023, yr = rng.next() & 1023;
      const ox = grid & 127, oy = grid >> 7;
      let zp = (W.height[((oy << 1) << 8) | (ox << 1)] - 17) * 2097152;
      if (zp < 0) zp = 0;
      const type = W.poly[grid];
      const xp = (ox * 33554432) >>> 0, yp = (oy * 33554432) >>> 0;
      const r = this.rec(type), boxes = (r && r.boxes) || [];
      const counter = boxes.length - 1;
      for (const b of boxes) {
        if ((mask & (1 << b[2])) === 0) continue;
        const xs = b[7] - b[4], ys = b[8] - b[5], zs = b[9] - b[6];
        const size = Math.abs(xs) + Math.abs(ys) + Math.abs(zs);
        let bitSize = 12, line = idiv(8 * P24, 9);
        if (size < 8 * P24) { bitSize = 8; line = idiv(6 * P24, 9); }
        if (size < 4 * P24) { bitSize = 4; line = idiv(4 * P24, 9); }
        if (size < 2 * P24) { bitSize = 0; line = idiv(3 * P24, 9); }
        let xc = Math.abs(idiv(xs, line)); if (xc === 0) xc = 1;
        const xStart = b[4] + (idiv(xs, xc) >> 1), xv = idiv(xs, xc);
        let yc = Math.abs(idiv(ys, line)); if (yc === 0) yc = 1;
        const yStart = b[5] + (idiv(ys, yc) >> 1), yv = idiv(ys, yc);
        let zc = Math.abs(idiv(zs, line)); if (zc === 0) zc = 1;
        const zStart = b[6] + (idiv(zs, zc) >> 1), zv = idiv(zs, zc);
        let tooMany = zc * xc * yc + (counter << 2);
        if (tooMany > 48) tooMany = 48;
        let xe = xStart;
        for (let xl = 1; xl <= xc; xl++) {
          let ye = yStart;
          for (let yl = 1; yl <= yc; yl++) {
            let ze = zStart;
            for (let zl = 1; zl <= zc; zl++) {
              if ((rng.next() & 63) > tooMany) {
                const t = bitSize + (rng.next() & 3);
                this.addBit((xp + xe) >>> 0, (yp + ye) >>> 0, (zp + ze) | 0, xe >> 4, ye >> 4, ze >> 4, b[1], 0, t, vel >> 1, owner, style);
              }
              if ((rng.next() & 63) > tooMany) {
                for (let k = 0; k < 2; k++) {
                  SF.addSmoke(size === 0 ? 'SMALL_EXPLOSION' : bitSize >= 6 ? 'BIG_EXPLOSION' : 'EXPLOSION');
                  this.events.push({ type: 'smoke', x: (xp + xe) >>> 0, y: (yp + ye) >>> 0, z: (zp + ze) | 0, big: bitSize >= 6 });
                  xr = (xr + 64 + (rng.next() & 63)) & 1023;
                  yr = (yr + 128 + (rng.next() & 127)) & 1023;
                }
              }
              ze += zv;
            }
            ye += yv;
          }
          xe += zv;                                        // sic: the original steps x by the z step
        }
      }
      // bonus crystals from the explosion nodes. The original adds (x + x) >> 1 = the node's FIRST point (sic)
      const nodes = (r && r.nodes) || [];
      for (const n of nodes) {
        let colour;
        if (n[7] === 8) { if ((rng.next() & 7) !== 0) continue; colour = rng.next() & 7; }
        else colour = n[7] & 7;
        this.events.push({ type: 'crystal', x: (xp + n[0]) >>> 0, y: (yp + n[1]) >>> 0, z: (zp + n[2]) | 0, colour });
        if (this.onAddBonus) this.onAddBonus((xp + n[0]) >>> 0, (yp + n[1]) >>> 0, (zp + n[2]) | 0, n[0] >> 4, n[1] >> 4, n[2] >> 6, colour);
      }
    }

    // ---- Bit_Control.c add_bit
    addBit(x, y, z, xv, yv, zv, c1, c2, type, vel, owner, style) {
      const rng = SF.rng, B = this.bits;
      let bit, live = 0;
      for (const t of B) if (!t.dead) live++;
      // 64 items, the last is the list's end marker (armlink_initialise): 63 bits. A bit deleted earlier in this
      // bit_update pass has already freed its slot; a new bit goes to the end of the chain (and is updated in the
      // same pass). Full: reuse the live bit with the lowest counter + type * 2 (first found), in place.
      if (live < MAX_BITS - 1) { bit = {}; B.push(bit); }
      else {
        let best = 1 << 20; bit = null;
        for (const t of B) { if (t.dead) continue; const v = t.counter + (t.type << 1); if (v < best) { best = v; bit = t; } }
        if (!bit) return null;
      }
      const velocity = (vel >> 1) + ((vel * (rng.next() & 15)) >> 4);
      const xr = rng.next() & 1023, yr = rng.next() & 1023;
      const xd = (SF.cosT(xr) * SF.cosT(yr) * velocity) >> 5;
      const yd = (SF.sinT(xr) * SF.cosT(yr) * velocity) >> 5;
      let zd = (SF.sinT(yr) * velocity) << 7;
      rng.next();                                          // pointer = arm_random() & (MAX_BITS - 1), unused
      bit.x = (x + (xd >> 1)) >>> 0; bit.y = (y + (yd >> 1)) >>> 0; bit.z = (z + (zd >> 1)) | 0;
      const cc = this.world.checkCollision(bit.x, bit.y, bit.z);
      if (cc < 0) { bit.z = -cc; if (zd < 0) zd = -zd; }
      bit.xv = (xv + xd) | 0; bit.yv = (yv + yd) | 0; bit.zv = (zv + zd) | 0;
      bit.xr = rng.next() & RL; bit.yr = rng.next() & RL; bit.zr = rng.next() & RL;
      bit.xrv = (rng.next() & 131071) - 65536; bit.yrv = (rng.next() & 131071) - 65536; bit.zrv = (rng.next() & 131071) - 65536;
      bit.type = type; bit.colour = c1; bit.owner = owner; bit.dead = false; bit.comet = style === STYLE.COMET;      // (comet: only for the picture)
      switch (style) {
        case STYLE.MEGA_BOMB: bit.counter = 64 + (rng.next() & 63); break;
        case STYLE.COMET: bit.counter = 128 + (rng.next() & 63); break;
        case STYLE.LOADS_OF_BITS: bit.counter = 40 + (rng.next() & 31); break;
        default: bit.counter = 31 + (rng.next() & 31);
      }
      bit.px = bit.x; bit.py = bit.y; bit.pz = bit.z; bit.born = true;
      return bit;
    }

    // ---- Bit_Control.c bit_update: fly, drag, gravity by size, smoke, hit objects (knock 32 + 4 * type) or the
    // ground (burn, dent 1 + type / 2, smoke, bounce off the slope)
    bitUpdate() {
      const rng = SF.rng, W = this.world, B = this.bits;
      for (let i = 0; i < B.length; i++) {
        const b = B[i];
        if (b.dead) continue;
        b.px = b.x; b.py = b.y; b.pz = b.z; b.born = false;
        b.x = (b.x + b.xv) >>> 0; b.y = (b.y + b.yv) >>> 0; b.z = (b.z + b.zv) | 0;
        b.xr = (b.xr + b.xrv) & RL; b.yr = (b.yr + b.yrv) & RL; b.zr = (b.zr + b.zrv) & RL;
        b.xv -= b.xv >> 6; b.yv -= b.yv >> 6; b.zv -= b.zv >> 6;
        b.xrv -= b.xrv >> 6; b.yrv -= b.yrv >> 6; b.zrv -= b.zrv >> 6;
        if (!W.space) b.zv -= (1 << 19) + ((b.type >> 2) << 18);
        if ((b.type & 3) === 1) { SF.addSmoke('EXPLOSION'); this.events.push({ type: 'bitSmoke', x: b.x, y: b.y, z: b.z }); }
        const cc = W.checkCollision(b.x, b.y, b.z);
        if (cc !== 0) {
          if (cc > 0) {
            if (b.owner >= 0 && b.owner !== cc) {
              this.events.push({ type: 'knock', x: b.x, y: b.y, z: b.z, grid: cc, damage: 32 + (b.type << 2) });
              this.staticExplode(cc, 32 + (b.type << 2));
            }
            b.counter = 0;
          } else {
            // armburn_addexplosion(x >> 24, y >> 24, (x >> 14) & 3): cosmetic, no rng
            this.events.push({ type: 'bitGround', x: b.x, y: b.y, z: b.z, size: b.type });
            W.dig(b.x / P24, b.y / P24, 1 + (b.type >> 1));
            SF.addSmoke('EXPLOSION');
            b.zv = -b.zv;
            b.counter -= 16;
            b.xrv = (rng.next() & 131071) - 65536; b.yrv = (rng.next() & 131071) - 65536; b.zrv = (rng.next() & 131071) - 65536;
            const g = -cc;
            let g2 = W.findHeightFixed((b.x + P24) >>> 0, b.y);
            b.xv = (b.xv + ((g - g2) >> 14) * (b.zv >> 14)) | 0;
            g2 = W.findHeightFixed(b.x, (b.y + P24) >>> 0);
            b.yv = (b.yv + ((g - g2) >> 14) * (b.zv >> 14)) | 0;
          }
        }
        b.counter -= 3;
        if (b.counter < 0) b.dead = true;
      }
      let w = 0; for (let i = 0; i < B.length; i++) if (!B[i].dead) B[w++] = B[i]; B.length = w;
    }

    // ---- Explosion.c add_explosion_section: a group of a tower flies off as its own body (a ship entry)
    addExplosionSection(xp, yp, zp, xv, yv, zv, type, groupMask, centre) {
      const rng = SF.rng, r = this.rec(type), boxes = (r && r.boxes) || [];
      const sec = { kind: 'section', type: SF.SECTION + type, gtype: type, x: 0, y: 0, z: 0 };
      if (!this.ships.add(sec, xp | 0)) return null;      // armlink_sorttolist: no slot -> no rng draws
      // find_group_centre_point
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const b of boxes) if (b[2] === centre) { n += 2; sx += b[4] + b[7]; sy += b[5] + b[8]; sz += b[6] + b[9]; }
      sec.ax = n ? -idiv(sx, n) : 0; sec.ay = n ? -idiv(sy, n) : 0; sec.az = n ? -idiv(sz, n) : 0;
      sec.xr = 0; sec.yr = 0; sec.zr = 0;
      let nd = SF.rotateNode(-sec.ax, -sec.ay, -sec.az, 0, 0, 0, [0, 0, 0]);
      sec.gx = (xp + nd[0]) >>> 0; sec.gy = (yp + nd[1]) >>> 0; sec.gz = (zp + nd[2]) | 0;
      nd = SF.rotateNode(sec.ax, sec.ay, sec.az, 0, 0, 0, nd);
      sec.x = (sec.gx + nd[0]) >>> 0; sec.y = (sec.gy + nd[1]) >>> 0; sec.z = (sec.gz + nd[2]) | 0;
      sec.xv = (xv + (rng.next() & 255) * (1 << 14) - (1 << 21)) | 0;
      sec.yv = (yv + (rng.next() & 255) * (1 << 14) - (1 << 21)) | 0;
      sec.zv = (zv + (rng.next() & 255) * (1 << 13)) | 0;
      sec.ref = this._secRef++;
      sec.groupMask = groupMask; sec.centre = centre;
      sec.xc = 32 * ((rng.next() & 1023) - 512);
      sec.yc = 32 * ((rng.next() & 1023) - 512);
      sec.shields = 40;
      sec.collisionSize = -(1 << 26); sec.owner = sec; sec.hitBy = 0;   // collision_size, who_owns_me = section
      sec.px = sec.x; sec.py = sec.y; sec.pz = sec.z; sec.pyr = 0; sec.pzr = 0; sec.born = true;
      sec.pgx = sec.gx; sec.pgy = sec.gy; sec.pgz = sec.gz;
      this.events.push({ type: 'section', sec });
      return sec;
    }

    // ---- Explosion.c explosion_section_control (static sections)
    sectionControl(sec) {
      const W = this.world, r = this.rec(sec.gtype), boxes = (r && r.boxes) || [];
      sec.px = sec.x; sec.py = sec.y; sec.pz = sec.z; sec.pyr = sec.yr; sec.pzr = sec.zr; sec.born = false;
      sec.pgx = sec.gx; sec.pgy = sec.gy; sec.pgz = sec.gz;
      sec.gx = (sec.gx + sec.xv) >>> 0; sec.gy = (sec.gy + sec.yv) >>> 0; sec.gz = (sec.gz + sec.zv) | 0;
      const nd = SF.rotateNode(sec.ax, sec.ay, sec.az, sec.xr, sec.yr, sec.zr, this._nd || (this._nd = [0, 0, 0]));
      sec.x = (sec.gx + nd[0]) >>> 0; sec.y = (sec.gy + nd[1]) >>> 0; sec.z = (sec.gz + nd[2]) | 0;
      if (!W.space) sec.zv -= 1 << 19;
      sec.xv -= sec.xv >> 6; sec.yv -= sec.yv >> 6; sec.zv -= sec.zv >> 6;
      sec.yr = (sec.yr + sec.xc) & RL;
      sec.zr = (sec.zr + sec.yc) & RL;
      sec.shields -= 1;
      // section smoke trails (section groups of the graphic): add_section_smoke = 1 draw + add_smoke draws
      const groups = r && r.sections;
      if (groups) {
        const list = groups[sec.centre];
        if (list) for (const sd of list) {
          SF.rng.next();                                    // r = arm_random() & 31 (position along the line)
          // add_smoke(SECTION_SMOKE + type): types 0..3 are SECTION_SMOKE..SECTION_SMOKE4; others have no case
          const st = ['SECTION', 'SECTION2', 'SECTION3', 'SECTION4'][sd[0]];
          if (st) SF.addSmoke(st); else SF.addSmoke('NONE');
          this.events.push({ type: 'sectionSmoke', sec, kind: sd[0] });
        }
      }
      // the 8 corners of every box not in group_mask: anything solid kills the section; objects take 256
      // (corner 5, x1 y1 z2, calls static_explode twice — sic, it also flattens the rubble left behind)
      const C8 = [[4, 5, 6], [7, 5, 6], [7, 8, 6], [4, 8, 6], [4, 5, 9], [7, 5, 9], [7, 8, 9], [4, 8, 9]];
      for (const b of boxes) {
        if ((sec.groupMask & (1 << b[2])) !== 0) continue;
        for (let c = 0; c < 8; c++) {
          const k = C8[c];
          const p = SF.rotateNode(b[k[0]], b[k[1]], b[k[2]], sec.xr, sec.yr, sec.zr, nd);
          const cc = W.checkCollision((sec.x + p[0]) >>> 0, (sec.y + p[1]) >>> 0, (sec.z + p[2]) | 0);
          if (cc !== 0) sec.shields = 0;
          if (cc > 0) this.staticExplode(cc, 256);
          if (c === 4 && cc > 0) this.staticExplode(cc, 256);
        }
      }
    }

    // ---- collision_update: ships with shields <= 0 explode (explode_ship, static section case)
    // explode_ship: group_mask = ~section mask, size 8, velocity 22, one explode_ship_from_collision_box pass,
    // no score for sections; control_registerdeath deletes it.
    explodeSection(sec) {
      this.explodeShipFromCollisionBox(sec, 22, sec.ref, STYLE.NORMAL, ~sec.groupMask, 0);
      this.events.push({ type: 'sectionDie', sec, x: sec.x, y: sec.y, z: sec.z });
      this.ships.remove(sec);
    }
    // ---- Explosion.c add_ship_explosion_section (~1245): one collision group of a dying ship flies off as its own
    // body (type SHIP_SECTION + ship type). Like the static sections but with the ship's orientation, all three
    // velocities centred (+-1/8 cell a frame), 300 frames of life, then 2 spin draws: 5 draws, none without a slot.
    addShipExplosionSection(ship, groupMask, centre, rec) {
      const rng = SF.rng, boxes = (rec && rec.boxes) || [];
      const sec = { kind: 'shipSection', type: SF.SHIP_SECTION + ship.type, stype: ship.type, rec, x: 0, y: 0, z: 0 };
      if (!this.ships.add(sec, ship.x | 0)) return null;   // armlink_sorttolist(&ships, ship->x_pos)
      let sx = 0, sy = 0, sz = 0, n = 0;                    // find_group_centre_point
      for (const b of boxes) if (b[2] === centre) { n += 2; sx += b[4] + b[7]; sy += b[5] + b[8]; sz += b[6] + b[9]; }
      sec.ax = n ? -idiv(sx, n) : 0; sec.ay = n ? -idiv(sy, n) : 0; sec.az = n ? -idiv(sz, n) : 0;
      sec.xr = ship.xr; sec.yr = ship.yr; sec.zr = ship.zr;
      let nd = SF.rotateNode(-sec.ax, -sec.ay, -sec.az, sec.xr, sec.yr, sec.zr, [0, 0, 0]);
      sec.gx = (ship.x + nd[0]) >>> 0; sec.gy = (ship.y + nd[1]) >>> 0; sec.gz = (ship.z + nd[2]) | 0;
      nd = SF.rotateNode(sec.ax, sec.ay, sec.az, sec.xr, sec.yr, sec.zr, nd);
      sec.x = (sec.gx + nd[0]) >>> 0; sec.y = (sec.gy + nd[1]) >>> 0; sec.z = (sec.gz + nd[2]) | 0;
      sec.xv = (ship.xv + (rng.next() & 255) * (1 << 14) - (1 << 21)) | 0;
      sec.yv = (ship.yv + (rng.next() & 255) * (1 << 14) - (1 << 21)) | 0;
      sec.zv = (ship.zv + (rng.next() & 255) * (1 << 14) - (1 << 21)) | 0;
      sec.shields = 300;
      sec.ref = this._secRef++;
      sec.owner = sec;                                       // who_owns_me = the section
      sec.centre = centre;                                   // misc_counter
      sec.groupMask = groupMask;
      sec.collisionSize = -(1 << 26);
      sec.xc = 32 * ((rng.next() & 1023) - 512);
      sec.yc = 32 * ((rng.next() & 1023) - 512);
      sec.hitBy = 0;
      sec.px = sec.x; sec.py = sec.y; sec.pz = sec.z; sec.pyr = sec.yr; sec.pzr = sec.zr; sec.born = true;
      sec.pgx = sec.gx; sec.pgy = sec.gy; sec.pgz = sec.gz;
      this.events.push({ type: 'section', sec });
      return sec;
    }
    // ---- Explosion.c ship_explosion_section_control (~1333): fly (gravity 1 << 17, drag 1/64), tumble, the
    // record's section-group smoke trails, then the 8 corners of every box (all of them unless it is a big ship's
    // and the group is masked): the first corner kills the section, the others take 50 each; objects take 256
    shipSectionControl(sec) {
      const W = this.world, r = sec.rec, boxes = (r && r.boxes) || [];
      sec.px = sec.x; sec.py = sec.y; sec.pz = sec.z; sec.pyr = sec.yr; sec.pzr = sec.zr; sec.born = false;
      sec.pgx = sec.gx; sec.pgy = sec.gy; sec.pgz = sec.gz;
      sec.gx = (sec.gx + sec.xv) >>> 0; sec.gy = (sec.gy + sec.yv) >>> 0; sec.gz = (sec.gz + sec.zv) | 0;
      const nd = SF.rotateNode(sec.ax, sec.ay, sec.az, sec.xr, sec.yr, sec.zr, this._nd || (this._nd = [0, 0, 0]));
      sec.x = (sec.gx + nd[0]) >>> 0; sec.y = (sec.gy + nd[1]) >>> 0; sec.z = (sec.gz + nd[2]) | 0;
      if (this.setId !== GRAPHICS.SPACE) sec.zv -= 1 << 17;
      sec.xv -= sec.xv >> 6; sec.yv -= sec.yv >> 6; sec.zv -= sec.zv >> 6;
      sec.yr = (sec.yr + sec.xc) & RL;
      sec.zr = (sec.zr + sec.yc) & RL;
      sec.shields -= 1;
      const groups = r && r.sections, list = groups && sec.centre <= 6 ? groups[sec.centre] : null;
      if (list) for (const sd of list) {
        SF.rng.next();                                       // add_section_smoke: position along the line
        const st = ['SECTION', 'SECTION2', 'SECTION3', 'SECTION4'][sd[0]];
        if (st) SF.addSmoke(st); else SF.addSmoke('NONE');
        this.events.push({ type: 'sectionSmoke', sec, kind: sd[0] });
      }
      // corners: (x,y,z) kills, then (x2,y,z) (x2,y2,z) (x,y2,z) (x,y,z2) (x2,y,z2) (x2,y2,z2) (x,y2,z2) cost 50
      const C8 = [[4, 5, 6], [7, 5, 6], [7, 8, 6], [4, 8, 6], [4, 5, 9], [7, 5, 9], [7, 8, 9], [4, 8, 9]];
      const big = (sec.stype >> 4) === 2;
      for (const b of boxes) {
        if (!((sec.groupMask & (1 << b[2])) === 0 || !big)) continue;
        for (let c = 0; c < 8; c++) {
          const k = C8[c];
          const p = SF.rotateNode(b[k[0]], b[k[1]], b[k[2]], sec.xr, sec.yr, sec.zr, nd);
          const cc = W.checkCollision((sec.x + p[0]) >>> 0, (sec.y + p[1]) >>> 0, (sec.z + p[2]) | 0);
          if (cc !== 0) { if (c === 0) sec.shields = 0; else sec.shields -= 50; }
          if (cc > 0) this.staticExplode(cc, 256);
        }
      }
    }
    // ---- collision_update: a ship section with shields <= 0 -> explode_ship: ~group_mask, velocity 8,
    // LOADS_OF_BITS (big ships': size 6, velocity 16, NORMAL), one pass, 1/16 crystals per grid cell, no score
    explodeShipSection(sec) {
      const big = (sec.stype >> 4) === 2;
      this.explodeShipFromCollisionBox(sec, big ? 16 : 8, sec.ref, big ? STYLE.NORMAL : STYLE.LOADS_OF_BITS, ~sec.groupMask, 0, sec.rec, 1);
      this.events.push({ type: 'sectionDie', sec, x: sec.x, y: sec.y, z: sec.z });
      this.ships.remove(sec);
    }

    // explode_ship_from_collision_box, section case (section_randy_crystals = 1: 1/16 crystal per grid cell)
    // rec / randy: the record to explode (default: the section's static record) and section_randy_crystals (sections
    // 1; ships 0 = the explosion-node crystals afterwards, ship rules: x + 2 * node, velocity ship + node).
    explodeShipFromCollisionBox(ship, vel, owner, style, mask, bonusCounter, rec, randy) {
      const rng = SF.rng;
      let xr = rng.next() & 1023, yr = rng.next() & 1023;
      const r = rec || this.rec(ship.gtype), boxes = (r && r.boxes) || [];
      if (randy === undefined) randy = 1;
      const xp = ship.x, yp = ship.y, zp = ship.z;
      const nd = [0, 0, 0];                               // node_data persists between iterations (sic)
      for (const b of boxes) {
        if ((mask & (1 << b[2])) === 0) continue;
        const xs = b[7] - b[4], ys = b[8] - b[5], zs = b[9] - b[6];
        const size = Math.abs(xs) + Math.abs(ys) + Math.abs(zs);
        let bitSize = 12, line = idiv(8 * P24, 9);
        if (size < 8 * P24) { bitSize = 8; line = idiv(6 * P24, 9); }
        if (size < 4 * P24) { bitSize = 4; line = idiv(4 * P24, 9); }
        if (size < 2 * P24) { bitSize = 0; line = idiv(2 * P24, 9); }   // ships: (2 << 24) / 9 (was 3)
        let xc = Math.abs(idiv(xs, line)); if (xc === 0) xc = 1;
        const xStart = b[4] + (idiv(xs, xc) >> 1), xv = idiv(xs, xc);
        let yc = Math.abs(idiv(ys, line)); if (yc === 0) yc = 1;
        const yStart = b[5] + (idiv(ys, yc) >> 1), yv = idiv(ys, yc);
        let zc = Math.abs(idiv(zs, line)); if (zc === 0) zc = 1;
        const zStart = b[6] + (idiv(zs, zc) >> 1), zv = idiv(zs, zc);
        let tooMany = zc * xc * yc;
        if (tooMany > 48) tooMany = 48;
        let xe = xStart;
        for (let xl = 1; xl <= xc; xl++) {
          let ye = yStart;
          for (let yl = 1; yl <= yc; yl++) {
            let ze = zStart;
            for (let zl = 1; zl <= zc; zl++) {
              if ((rng.next() & 63) > tooMany) {
                SF.rotateNode(xe, ye, ze, ship.xr, ship.yr, ship.zr, nd);
                const t = bitSize + (rng.next() & 3);
                this.addBit((xp + nd[0]) >>> 0, (yp + nd[1]) >>> 0, (zp + nd[2]) | 0,
                  ((ship.xv || 0) + (nd[0] >> 4)) | 0, ((ship.yv || 0) + (nd[1] >> 4)) | 0, ((ship.zv || 0) + (nd[2] >> 4)) | 0,
                  b[1], 0, t, vel >> 1, owner, style);
              }
              if (randy && (rng.next() & 15) === 0) {    // section_randy_crystals
                const colour = rng.next() & 7;
                const cx = (xp + nd[0]) >>> 0, cy = (yp + nd[1]) >>> 0, cz = (zp + nd[2]) | 0;
                this.events.push({ type: 'crystal', x: cx, y: cy, z: cz, colour });
                if (this.onAddBonus) this.onAddBonus(cx, cy, cz, ship.xv || 0, ship.yv || 0, ((ship.zv || 0) + (1 << 22)) | 0, colour);
              }
              if ((rng.next() & 63) > tooMany) {
                for (let k = 0; k < 2; k++) {
                  SF.addSmoke(size === 0 ? 'SMALL_EXPLOSION' : 'BIG_EXPLOSION');
                  this.events.push({ type: 'smoke', x: (xp + nd[0]) >>> 0, y: (yp + nd[1]) >>> 0, z: (zp + nd[2]) | 0, big: true });
                  xr = (xr + 64 + (rng.next() & 63)) & 1023;
                  yr = (yr + 128 + (rng.next() & 127)) & 1023;
                }
              }
              ze += zv;
            }
            ye += yv;
          }
          xe += zv;                                        // sic
        }
      }
      // explosion-node crystals for ships (not sections, not weapons, only on the first pass of a multi-pass
      // explosion): small ships x + 2 * node, velocity ship + node (y velocity unchanged); big ships differ
      if (!randy && bonusCounter === 0 && !ship.isWeapon) {
        for (const n of (r && r.nodes) || []) {
          let colour;
          if (n[7] === 8) { if ((rng.next() & 7) !== 0) continue; colour = rng.next() & 7; }
          else colour = n[7] & 7;
          // big ships: at the node, velocity ship + node >> 3; the others: at twice the node, velocity ship + node
          const big = ship.type < 256 && (ship.type >> 4) === 2, k = big ? 1 : 2, sh = big ? 3 : 0;
          const cx = (xp + n[0] * k) >>> 0, cy = (yp + n[1] * k) >>> 0, cz = (zp + n[2] * k) | 0;
          this.events.push({ type: 'crystal', x: cx, y: cy, z: cz, colour });
          if (this.onAddBonus) this.onAddBonus(cx, cy, cz, ((ship.xv || 0) + (n[0] >> sh)) | 0, ship.yv || 0, ((ship.zv || 0) + (n[2] >> sh)) | 0, colour);
        }
      }
    }

    // ---- per frame, in Update_Frame.c order: bit_update, explosion_update (laser_update runs before, the ships
    // list after the player). shipsUpdate() dispatches the section entries; collision() is collision_update's
    // "shields <= 0 -> explode_ship" pass.
    bitAndExplosionUpdate() { this.bitUpdate(); this.explosionUpdate(); }
    // explosion_section_control for the section entries (called from the ships loop dispatcher in sf_main)
    shipControl(s) { if (s.kind === 'section') this.sectionControl(s); else if (s.kind === 'shipSection') this.shipSectionControl(s); }
    // collision_update's first pass, sections: shields <= 0 -> explode_ship (called per entry, in list order, by
    // sf_main's single pass over the ships list together with the crystals and parachutes)
    collisionPass() {
      const it = this.ships.items;
      for (let i = 0; i < it.length; i++) { const s = it[i]; if (s.alive && s.kind === 'section' && s.shields <= 0) this.explodeSection(s); }
    }
    deadShip(s) { if (s.kind === 'section') this.explodeSection(s); else if (s.kind === 'shipSection') this.explodeShipSection(s); }
  }
  SF.Destruction = Destruction;
  SF.gfxFor = function (world) { return (root.SF_GFXDATA && root.SF_GFXDATA[world.graphics]) || null; };
})(typeof window !== 'undefined' ? window : globalThis);
