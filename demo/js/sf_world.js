// sf_world.js — the three map layers (H_MAP / P_MAP / S_MAP) and height sampling.
// Digging: dentGround / undentGround are the original's; everything that digs asks `dig` (the option GROUND AS YOU SEE IT).
(function (root) {
  'use strict';
  const SF = root.SF;
  const MIN = Math.min, MAX = Math.max, RND = Math.round, FLR = Math.floor, CEIL = Math.ceil, ABS = Math.abs;       // (local names: these run for every shot)

  // S_MAP tile classes per planet (T-011, phase 1a): one letter per sprite id of the planet's ground sheet
  // (SF_Resources/Cels/<Planet>.16), found by a tool from the original's sheets
  // and maps (which tiles sit on hills, under the sea line). invented: the classes are a look decision;
  // the original game logic itself only uses "height < 17 = sea" (Explosion.c, Bonus_Control.c, SF_ARMBurn.s).
  //   s sea, g the planet's natural ground (grass, snow, crust, plating, goo), h its second natural ground
  //   (Chemical's maroon sludge), r hill rock, c coast (ground and sea in one tile), p pad (slabs, roads, pipes, panels)
  // The mission's graphics set picks the sheet (World.graphics = mission_data.planettype since T-026); SPACE has no ground.
  SF.TILE_SETS = {
    EARTH: 'ssssssssgggppppccccccccppppppppppppppppppppppppppppppppppppppppppccccpccccccccccccccccccppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppprrrrrrppppppppppppppppppppppppppppppppppppppp',
    EARTH2: 'ssssssssgggppppccccccccppppppppppppppppppppppppppppppppppppppppppccccpccccccccccccccccccppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppprrrrrrppppppppppppppppppppppppppppppppppppppp',
    WARRIOR: 'ssssssssgggppggccccccccpcppcccpppppppppppppppppppppppppppccpppppggcccpcccccgccccccccccccppppppppppppppppppppppppppppppppppppccggppppppppppppppppppppppppprrrrrrppppppppppppppppgppsppppppppppppppppppppppp',
    CHEMICAL: 'hhgggppggggggggggpppppppppppppppppppppppppppppppppppppppppppghhphhhgggggghhhgghgggppppppppppppppppppppppppppppppppppppppppppppppppppppgppppppppppppppppgggggggg',
    DEATH: 'ggggpppppppppppppppppppppggppppppppppppppppppppppppppppppppppppppppgggggppppppppppppgggpppppppppppppppppggggppppppppgggggggg',
    ICE: 'gggggppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppp',
    PLASTIC: 'pppppppppppppppppgppgpppppgggggpgggggpppppgggggpgggggpppppgggggpgggggpppppgggggpgggggpppppgggggppppppppppppppppppppppppppppppppp',
  };
  SF.TILE_SETS.SPACE = SF.TILE_SETS.DEATH;
  SF.TILE_SEA = 0, SF.TILE_GRASS = 1, SF.TILE_ROCK = 2, SF.TILE_PAD = 3;
  let tiles = SF.TILE_SETS.EARTH;
  SF.useTileSet = function (graphics) { tiles = SF.TILE_SETS[graphics] || SF.TILE_SETS.EARTH; return tiles; };
  SF.tileCode = function (s) { return tiles[s] || 'p'; };
  // the four classes the terrain mesh, minimap and fields use: coast tiles count as pads (they stand at floor level),
  // the second ground as ground
  SF.tileClass = function (s) {
    const c = tiles[s] || 'p';
    return c === 's' ? SF.TILE_SEA : c === 'g' || c === 'h' ? SF.TILE_GRASS : c === 'r' ? SF.TILE_ROCK : SF.TILE_PAD;
  };

  const DIG_W0 = [0, 0, 0], DIG_W1 = [0, 0, 0];      // World.dig: the weights of the corners
  class World {
    constructor(rec) {
      this.name = rec.name; this.planet = rec.planet; this.variant = rec.variant;
      this.graphics = rec.graphics;
      this.space = rec.graphics === 'SPACE';   // planet_info.space_mission: no ground (Collision.s, collision_height)
      SF.useTileSet(this.graphics);
      // height_map[y][x] -> height[(y<<8)|x]. A map of space has none (SF_Access.c); the setup writes the heights of its rocks and guns
      this.height = rec.H_MAP ? SF.decodeB64(rec.H_MAP) : new Uint8Array(65536).fill(17);
      this.poly = SF.decodeB64(rec.P_MAP);     // poly_map[y][x]    -> poly[(y<<7)|x]
      this.sprite = rec.S_MAP ? SF.decodeB64(rec.S_MAP) : new Uint8Array(65536);
      if (this.height.length !== 65536 || this.poly.length !== 16384 || this.sprite.length !== 65536)
        throw new Error('bad map sizes for ' + rec.name);
      this.listeners = [];   // (x0, y0, x1, y1) dirty-rect callbacks, notified once per tick by flushDirty()
      // M2 carving state
      this.orig = this.height.slice();            // heights at load (slopeCheck, crater depth)
      this.touched = new Uint8Array(65536);       // 1 where dentGround assigned the cell since load
      this.terraformed = false;                   // undentGround ran (slopeCheck's invariant no longer applies)
      this.onObjectDug = null;                    // (ox, oy) hook = static_explode(ox + (oy << 7), 255); M3 fills it
      this.onBurn = null;                         // (cx, cy, stepsDug, bx, by, frame, sea, slid) cosmetic hook (burn map, FX); slid: 0 the hit itself, else a neighbour that gave way
      this.digCalls = 0;                          // dent_ground calls incl. recursion (debug)
      this.dug = [];                              // cells lowered this tick (x, y pairs; M6 undermining)
      this._dirty = null;                         // union of changed cells this tick, unwrapped around the first one
      this._stack = [];                           // explicit work stack for dent/undent (no JS recursion)
    }
    // raw cell reads, wrapping like the original's & 255 / & 127
    h(x, y) { return this.height[((y & 255) << 8) | (x & 255)]; }
    s(x, y) { return this.sprite[((y & 255) << 8) | (x & 255)]; }
    p(ox, oy) { return this.poly[((oy & 127) << 7) | (ox & 127)]; }

    // Exact port of find_height (Collision.s), the ground sampler used for ship/crystal/debris collisions.
    // In: position in height-cell units. Out: ground height above floor in height steps (float).
    // Corners below 17 count as 17. NOTE the original adds BOTH the x- and y-interpolated edge deltas, so the
    // cross term is counted twice: h = a + (b-a)u + (d-a)v + 2(a-b+c-d)uv. Not continuous across cell edges
    // unless the cell is planar (see docs/07-quirks-and-dead-code.md). Kept for faithfulness.
    // The option GROUND AS YOU SEE IT (invented) answers with the drawn triangles instead, water at 0.
    findHeight(x, y) {
      if (SF.groundOptions.seenGround && !this.space) return MAX(0, this.meshHeight(x, y));
      // fixed point like the original: integer cell + 10-bit fraction (x_pos << 8 >> 22)
      const X = Math.floor(SF.wrap(x) * 1024), Y = Math.floor(SF.wrap(y) * 1024);
      const cx = (X >> 10) & 255, cy = (Y >> 10) & 255, u = X & 1023, v = Y & 1023;
      const a = Math.max(0, this.h(cx, cy) - 17);          // top left
      const b = Math.max(0, this.h(cx + 1, cy) - 17);      // top right
      const c = Math.max(0, this.h(cx + 1, cy + 1) - 17);  // bottom right
      const d = Math.max(0, this.h(cx, cy + 1) - 17);      // bottom left
      let r = (d - a) * v * (1024 - u) + (c - b) * v * u   // "vertical height change", scaled by x
            + (b - a) * u * (1024 - v) + (c - d) * u * v;  // "horizontal height change", scaled by y
      r = r * 2 + a * 2097152;                             // << 1, + (a << 21)   (units: 1 step = 1 << 21)
      if (r < 0) r = 0;
      return r / 2097152;
    }

    // invented: surface of the rendered mesh (two triangles per cell, split on the x+y diagonal, true heights)
    // Used for the free camera so it never clips through the drawn terrain.
    meshHeight(x, y) {
      if (this.space) return -1e6;                      // no ground is drawn there: cameras, dust and light ask here
      x = SF.wrap(x); y = SF.wrap(y);
      const cx = Math.floor(x), cy = Math.floor(y), u = x - cx, v = y - cy;
      const a = this.h(cx, cy), b = this.h(cx + 1, cy), c = this.h(cx + 1, cy + 1), d = this.h(cx, cy + 1);
      // triangles (a,b,d) when u+v<=1 else (b,c,d) — must match SF.Terrain's index order
      const hh = (u + v <= 1) ? a + (b - a) * u + (d - a) * v : c + (d - c) * (1 - u) + (b - c) * (1 - v);
      return hh - SF.FLOOR;
    }

    // objects: world position of object cell (ox, oy) = height vertex (2ox, 2oy), z from height_map[2oy][2ox]
    // (Explosion.c static_explode: x_pos = x_grid << 25, z_pos = (height_map[y<<1][x<<1] - 17) << 21, min 0)
    objectBaseHeight(ox, oy) { return Math.max(0, this.h(ox << 1, oy << 1) - SF.FLOOR); }

    onChange(fn) { this.listeners.push(fn); }
    markDirty(x0, y0, x1, y1) { for (const fn of this.listeners) fn(x0, y0, x1, y1); }

    // ---- dirty rect: union of changed cells, wrap-aware (cells are unwrapped next to the first one) ----
    _grow(x, y) {
      const d = this._dirty;
      if (!d) { this._dirty = { x0: x, y0: y, x1: x, y1: y, rx: x, ry: y }; return; }
      const ux = d.rx + SF.wrapDelta(x - d.rx), uy = d.ry + SF.wrapDelta(y - d.ry);
      if (ux < d.x0) d.x0 = ux; if (ux > d.x1) d.x1 = ux;
      if (uy < d.y0) d.y0 = uy; if (uy > d.y1) d.y1 = uy;
    }
    // Once per tick: notify listeners with the union of everything changed since the last flush.
    // x0..x1 / y0..y1 are inclusive and may run below 0 or past 255 (wrap); a span >= 256 means the whole axis.
    flushDirty() {
      const d = this._dirty;
      if (!d) return null;
      this._dirty = null;
      const r = { x0: d.x0, y0: d.y0, x1: d.x1, y1: d.y1 };
      if (r.x1 - r.x0 >= 255) { r.x0 = 0; r.x1 = 255; }
      if (r.y1 - r.y0 >= 255) { r.y0 = 0; r.y1 = 255; }
      for (const fn of this.listeners) fn(r.x0, r.y0, r.x1, r.y1);
      return r;
    }

    // ---- dent_ground (Explosion.c ~709): exact port, recursion replaced by an explicit stack ----
    // x, y: position in height-cell units (= x_pos / 2^24; the original takes 32-bit fixed point).
    // Per call, recursion included, in the original's depth-first order:
    //   armburn_addexplosion(x_pos >> 24, y_pos >> 24, arm_random() & 3)   -> one SF.rng draw (+ onBurn hook)
    //   round to the nearest height cell: (x_pos + (1 << 23)) >> 24
    //   poly_map[cy >> 1][cx >> 1] != 0 && height > 17 -> static_explode(object, 255)   (onObjectDug hook)
    //   height < 17 (sea bed) -> return;  else height = max(17, height - damage)
    //   then the 8 neighbours in the order left, right, above, below, below-left, below-right, above-left,
    //   above-right: if neighbour - new_height > 16 -> dent_ground(neighbour, (neighbour - new_height) - 16).
    //   Each neighbour test re-reads height_map after the previous neighbour's whole subtree has run.
    // Recursive calls pass the neighbour as ((n << 24) - (1 << 23)) unsigned, which rounds back to n, but the
    // burn anim lands on (n - 1, n - 1) — kept: onBurn gets both the dug cell and the original burn cell.
    dentGround(x, y, damage) {
      return this._carve(SF.toFixed24(x), SF.toFixed24(y), damage | 0, false);
    }
    // ---- invented (GROUND AS YOU SEE IT): what a hit does to the ground. All that digs comes through here; with the option off it is
    // dent_ground at the place, as in 1995. There a hit counts for the nearest grid point, and before a dug wall that point is often at the
    // bottom already: nothing happens, however long one shoots. With the option on it counts for the corner, of the three under the place,
    // whose lowering brings the ground there down most. The ground there is the sum of weight * (corner - 17), so as long as it stands above
    // the floor one corner helps: no hit at a slope is lost. -> steps taken from that point; 0: nothing was left to take
    dig(x, y, damage) {
      let px = x, py = y;
      if (SF.groundOptions.seenGround && !this.space && this.meshHeight(x, y) > 0) {
        const fx = SF.wrap(x), fy = SF.wrap(y), i = FLR(fx), j = FLR(fy), u = fx - i, v = fy - j, low = u + v <= 1, d = damage | 0;
        const w = low ? DIG_W0 : DIG_W1; if (low) { w[0] = 1 - u - v; w[1] = u; w[2] = v; } else { w[0] = u + v - 1; w[1] = 1 - v; w[2] = 1 - u; }     // (i + 1, j) and (i, j + 1) belong to both triangles
        let best = 0;
        for (let k = 0; k < 3; k++) {
          const cx = k === 1 || (k === 0 && !low) ? i + 1 : i, cy = k === 2 || (k === 0 && !low) ? j + 1 : j, gain = w[k] * MIN(d, this.h(cx, cy) - 17);
          if (gain > best + 1e-9) { best = gain; px = cx & 255; py = cy & 255; }
        }
      }
      const c = ((((SF.toFixed24(py) + 0x800000) >>> 0) >>> 24) << 8) | (((SF.toFixed24(px) + 0x800000) >>> 0) >>> 24), was = this.height[c];
      this.dentGround(px, py, damage);
      return was - this.height[c];
    }
    // ---- undent_ground (Explosion.c ~814): exists in the original, never called. Mirror image: raises the
    // cell (cap 255) and pushes neighbours more than 16 lower up by the excess. No burn (commented out), no rng
    // draw, and it kills any object on the cell whatever the height. Used by the M6 terraform toggle.
    undentGround(x, y, damage) {
      this.terraformed = true;
      return this._carve(SF.toFixed24(x), SF.toFixed24(y), damage | 0, true);
    }
    _carve(xp, yp, damage, up) {
      const H = this.height, st = this._stack;
      let depth = 0;
      const enter = (xpos, ypos, dmg) => {
        let frame = 0;
        if (!up) {
          frame = SF.rng.next() & 3;                       // armburn_addexplosion(..., arm_random() & 3)
          this.digCalls++;
        }
        const cx = ((xpos + 0x800000) >>> 0) >>> 24, cy = ((ypos + 0x800000) >>> 0) >>> 24;
        const i = (cy << 8) | cx;
        const pi = ((cy >> 1) << 7) | (cx >> 1);
        if (up) {
          if (this.poly[pi] !== 0 && this.onObjectDug) this.onObjectDug(cx >> 1, cy >> 1);
        } else {
          if (this.poly[pi] !== 0 && H[i] > 17 && this.onObjectDug) this.onObjectDug(cx >> 1, cy >> 1);
          if (H[i] < 17) {                                 // sea bed: nothing to dig (the burn was still queued)
            if (this.onBurn) this.onBurn(cx, cy, 0, xpos >>> 24, ypos >>> 24, frame, true);
            return;
          }
        }
        const old = H[i];
        let nh = up ? old + dmg : old - dmg;
        if (up) { if (nh > 255) nh = 255; } else if (nh < 17) nh = 17;   // check max / min height
        H[i] = nh;
        if (!up) {
          this.touched[i] = 1;
          // invented: the dug cells for the undermine switch (M6 director's cut, SF.Game.undermine; Game.tick clears it)
          if (nh !== old && SF.destructionOptions && SF.destructionOptions.undermine) this.dug.push(cx, cy);
        }
        if (nh !== old) this._grow(cx, cy);
        if (!up && this.onBurn) this.onBurn(cx, cy, old - nh, xpos >>> 24, ypos >>> 24, frame, false, depth);
        st.push(cx, cy, nh, 0);
        depth++;
      };
      enter(xp >>> 0, yp >>> 0, damage);
      // depth-first walk over the 8 neighbours, exactly as the recursive C does it
      while (st.length) {
        const top = st.length - 4;
        const k = st[top + 3];
        if (k === 8) { st.length = top; continue; }
        st[top + 3] = k + 1;
        const cx = st[top], cy = st[top + 1], nh = st[top + 2];
        const nx = (cx + NB_DX[k]) & 255, ny = (cy + NB_DY[k]) & 255;
        const hn = H[(ny << 8) | nx];
        const ex = up ? nh - hn : hn - nh;               // dent: neighbour - new_height; undent: new_height - neighbour
        if (ex > 16) {
          enter(((nx << 24) - (1 << 23)) >>> 0, ((ny << 24) - (1 << 23)) >>> 0, ex - 16);
        }
      }
      return depth;
    }

    // Finding A (docs/02-terrain-deformation.md): what dent_ground guarantees. Every cell it assigned ends with all 8
    // neighbours <= its height + 16; untouched cells keep their original height; nothing went below 17 and no
    // cell that started below 17 changed. Returns { bad, checked, first }. Not meaningful after undentGround.
    slopeCheck() {
      const H = this.height, O = this.orig, T = this.touched;
      let bad = 0, checked = 0; const first = [];
      const fail = (x, y, why) => { bad++; if (first.length < 8) first.push({ x, y, why }); };
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const i = (y << 8) | x, h = H[i];
        if (!T[i]) { if (h !== O[i] && !this.terraformed) fail(x, y, 'untouched cell changed ' + O[i] + ' -> ' + h); continue; }
        checked++;
        if (h < 17) fail(x, y, 'below floor ' + h);
        if (O[i] < 17 && h !== O[i]) fail(x, y, 'sea bed dug');
        for (let k = 0; k < 8; k++) {
          const hn = H[(((y + NB_DY[k]) & 255) << 8) | ((x + NB_DX[k]) & 255)];
          if (hn > h + 16 && !this.terraformed) fail(x, y, 'neighbour ' + k + ' at ' + hn + ' > ' + h + ' + 16');
        }
      }
      return { bad, checked, first, terraformed: this.terraformed };
    }

    // ---- check_collision (Collision.s): the ground part. In: x_pos, y_pos (uint32, 1 << 24 per cell),
    // z_pos (int32, 1 << 24 per cell above the floor). Out: 0 = nothing, < 0 = hit the hills (NOT of the ground
    // height in 1 << 21 units, as the original returns it), > 0 = hit the static object with that poly_map index.
    //   above (1 << 29) (32 cells) -> 0 without any test
    //   poly_map at ((x + half an object cell) >> 25, (y + ...) >> 25): an object there -> its collision boxes
    //     (objectHit hook, M3; until then no object test), on a miss fall through to the hills
    //   hills: find_height(x, y) > z -> ~find_height
    // In space there are no hills: 0
    checkCollision(xp, yp, zp) {
      if (zp > (1 << 29)) return 0;
      if (this.objectHit) {
        const ox = ((xp + 0x1000000) >>> 0) >>> 25, oy = ((yp + 0x1000000) >>> 0) >>> 25;
        if (this.poly[(oy << 7) | ox] !== 0) {
          // objectHit (sf_destruction.js): -1 = no object here -> test the hills; else the grid ref of the object
          // hit, returned as is (0 for cell (0, 0) reads as "nothing" to every caller, as in the original)
          const r = this.objectHit(ox, oy, xp, yp, zp);
          if (r >= 0) return r;
        }
      }
      if (this.space) return 0;
      const g = this.findHeightFixed(xp, yp);
      return g > zp ? ~g : 0;
    }
    // find_height (Collision.s) on raw fixed-point input: ground height in z_pos units (1 << 21 per step)
    findHeightFixed(xp, yp) {
      xp >>>= 0; yp >>>= 0;
      if (SF.groundOptions.seenGround && !this.space) return MAX(0, RND(this.meshHeight(xp / 16777216, yp / 16777216) * 2097152));
      const cx = xp >>> 24, cy = yp >>> 24, u = (xp >>> 14) & 1023, v = (yp >>> 14) & 1023;
      const a = MAX(0, this.h(cx, cy) - 17), b = MAX(0, this.h(cx + 1, cy) - 17);
      const c = MAX(0, this.h(cx + 1, cy + 1) - 17), d = MAX(0, this.h(cx, cy + 1) - 17);
      let r = (d - a) * v * (1024 - u) + (c - b) * v * u + (b - a) * u * (1024 - v) + (c - d) * u * v;
      r = r * 2 + a * 2097152;
      return r < 0 ? 0 : r;
    }

    // ---- invented (gameplay options sweptHits / HUD probe): fixed-point 3D segment test from (x0, y0, z0) to (x1, y1, z1).
    // Returns the same encoding as checkCollision (> 0 object grid ref, < 0 ~groundHeight, 0 nothing / cell (0,0)),
    // wide: the boxes of objects grown on all sides by so much (seenHits, the player's shots).
    // writes { x, y, z, t } into `out` when provided, and writes destr.bonusRef ONLY when !probeOnly and an object hit wins.
    checkSegment(x0, y0, z0, x1, y1, z1, out, probeOnly, wide) {
      x0 >>>= 0; y0 >>>= 0; z0 |= 0; x1 >>>= 0; y1 >>>= 0; z1 |= 0;
      if (z0 > (1 << 29) && z1 > (1 << 29)) return 0;
      const dx = (x1 - x0) | 0, dy = (y1 - y0) | 0, dz = (z1 - z0) | 0;
      let bestT = 2.0, bestGrid = -1, bestBonus = 0;

      if (this.objectSegmentHit) {
        const pad = 0x1000000; // 1 height cell (half an object cell) margin for overhanging boxes
        const xa = x0 + MIN(0, dx) - pad, xb = x0 + MAX(0, dx) + pad;
        const ya = y0 + MIN(0, dy) - pad, yb = y0 + MAX(0, dy) + pad;
        const gx0 = FLR((xa + 0x1000000) / 33554432), gx1 = MIN(gx0 + 8, FLR((xb + 0x1000000) / 33554432));
        const gy0 = FLR((ya + 0x1000000) / 33554432), gy1 = MIN(gy0 + 8, FLR((yb + 0x1000000) / 33554432));
        const hitTmp = this._segTmp || (this._segTmp = { grid: -1, t: 2, bonusRef: 0 });
        for (let gy = gy0; gy <= gy1; gy++) {
          const oy = gy & 127;
          for (let gx = gx0; gx <= gx1; gx++) {
            const ox = gx & 127;
            if (this.poly[(oy << 7) | ox] === 0) continue;
            if (this.objectSegmentHit(ox, oy, x0, y0, z0, dx, dy, dz, hitTmp, wide || 0) >= 0 && hitTmp.t < bestT) {
              bestT = hitTmp.t;
              bestGrid = hitTmp.grid;
              bestBonus = hitTmp.bonusRef;
            }
          }
        }
      }

      const ground = this.groundWalk(x0, y0, z0, dx, dy, dz, bestT, out); if (ground !== 0) return ground;

      if (bestGrid >= 0) {
        if (!probeOnly && this.setBonusRef) this.setBonusRef(bestBonus);
        if (out) {
          out.x = (x0 + RND(dx * bestT)) >>> 0;
          out.y = (y0 + RND(dy * bestT)) >>> 0;
          out.z = (z0 + RND(dz * bestT)) | 0;
          out.t = bestT;
        }
        return bestGrid; // 0 for cell (0, 0) reads as "nothing", matching checkCollision (quirk 17)
      }
      if (!probeOnly && this.setBonusRef && this.objectHit) {
        // Endpoint fallback matches checkCollision's bonusRef reset when testing an occupied cell that missed boxes
        const ox = ((x1 + 0x1000000) >>> 0) >>> 25, oy = ((y1 + 0x1000000) >>> 0) >>> 25;
        if (this.poly[(oy << 7) | ox] !== 0) this.setBonusRef(0);
      }
      return 0;
    }
    // the same way, asked for the ground alone. -> 0, or ~height as checkCollision
    checkGround(x0, y0, z0, x1, y1, z1, out) {
      x0 >>>= 0; y0 >>>= 0; z0 |= 0; x1 >>>= 0; y1 >>>= 0; z1 |= 0;
      if (z0 > (1 << 29) && z1 > (1 << 29)) return 0;
      return this.groundWalk(x0, y0, z0, (x1 - x0) | 0, (y1 - y0) | 0, (z1 - z0) | 0, 2.0, out);
    }
    // Terrain walk at <= 0.25-cell intervals up to bestT so hills occlude objects behind them (none in space)
    groundWalk(x0, y0, z0, dx, dy, dz, bestT, out) {
      const span = MAX(ABS(dx), ABS(dy), ABS(dz));
      const steps = this.space ? 0 : MAX(1, MIN(64, CEIL(span / 0x400000)));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        if (t > bestT) break;
        const xt = (x0 + RND(dx * t)) >>> 0, yt = (y0 + RND(dy * t)) >>> 0, zt = (z0 + RND(dz * t)) | 0;
        if (zt > (1 << 29)) continue;
        const g = this.findHeightFixed(xt, yt);
        if (g > zt) {
          // Refine terrain entry with 3 bisections for accurate impact placement and object comparison
          let lo = (s - 1) / steps, hi = t, rg = g, rx = xt, ry = yt, rz = zt;
          for (let b = 0; b < 3; b++) {
            const mid = (lo + hi) * 0.5;
            const mx = (x0 + RND(dx * mid)) >>> 0, my = (y0 + RND(dy * mid)) >>> 0, mz = (z0 + RND(dz * mid)) | 0;
            const mg = mz <= (1 << 29) ? this.findHeightFixed(mx, my) : 0;
            if (mg > mz) { hi = mid; rg = mg; rx = mx; ry = my; rz = mz; } else lo = mid;
          }
          if (hi < bestT) {
            if (out) { out.x = rx; out.y = ry; out.z = rz; out.t = hi; }
            return ~rg;
          }
          break;
        }
      }
      return 0;
    }
  }

  // invented: 3D Liang-Barsky / slab segment-vs-AABB intersection for P(t) = P0 + t * D, t in [0, 1].
  // Returns earliest entry t in [0, 1], or -1 on miss. `closed`: true for <= upper bound (ships), false for < (static boxes).
  SF.segmentBoxT = function (x0, y0, z0, dx, dy, dz, x1, y1, z1, x2, y2, z2, closed) {
    let tmin = 0.0, tmax = 1.0;
    if (dx === 0) { if (x0 < x1 || (closed ? x0 > x2 : x0 >= x2)) return -1; }
    else {
      const inv = 1.0 / dx;
      let t1 = (x1 - x0) * inv, t2 = (x2 - x0) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
    if (dy === 0) { if (y0 < y1 || (closed ? y0 > y2 : y0 >= y2)) return -1; }
    else {
      const inv = 1.0 / dy;
      let t1 = (y1 - y0) * inv, t2 = (y2 - y0) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
    if (dz === 0) { if (z0 < z1 || (closed ? z0 > z2 : z0 >= z2)) return -1; }
    else {
      const inv = 1.0 / dz;
      let t1 = (z1 - z0) * inv, t2 = (z2 - z0) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
    return tmin;
  };
  // dent_ground neighbour order: left, right, above, below, below-left, below-right, above-left, above-right
  const NB_DX = [-1, 1, 0, 0, -1, 1, -1, 1], NB_DY = [0, 0, -1, 1, 1, 1, -1, -1];
  SF.DENT_NB = { dx: NB_DX, dy: NB_DY };
  SF.World = World;

  // Map scripts register themselves on window.SF_MAPS (tools/export_maps.py). Loading by injecting a
  // <script> tag works from file:// where fetch() does not.
  SF.loadMap = function (name) {
    return new Promise((resolve, reject) => {
      const done = () => resolve(new World(root.SF_MAPS[name]));
      if (root.SF_MAPS && root.SF_MAPS[name]) return done();
      const el = document.createElement('script');
      el.src = 'maps/' + name + '.js';
      el.onload = () => (root.SF_MAPS && root.SF_MAPS[name]) ? done() : reject(new Error('map script did not register ' + name));
      el.onerror = () => reject(new Error('cannot load maps/' + name + '.js (run python tools/export_maps.py)'));
      document.head.appendChild(el);
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
