// sf_world.js — the three map layers (H_MAP / P_MAP / S_MAP) and height sampling.
// Terrain digging (dent_ground / undent_ground) lands here in M2.
(function (root) {
  'use strict';
  const SF = root.SF;

  // invented: S_MAP tile classes, read off tile statistics of the EARTH maps (no sprite sheet decoded yet):
  //   0..7 only ever sit at height <= 17 -> sea tiles (7 = deep ... 1 = shallow)
  //   8..10 grass on land, 153..158 hill/rock, 11..152 floor-level pads, roads and coast pieces.
  // The original game logic itself only uses "height < 17 = sea" (Explosion.c, Bonus_Control.c, SF_ARMBurn.s).
  SF.TILE_SEA = 0, SF.TILE_GRASS = 1, SF.TILE_ROCK = 2, SF.TILE_PAD = 3;
  SF.tileClass = function (s) {
    if (s <= 7) return SF.TILE_SEA;
    if (s <= 10) return SF.TILE_GRASS;
    if (s >= 153 && s <= 158) return SF.TILE_ROCK;
    return SF.TILE_PAD;
  };

  class World {
    constructor(rec) {
      this.name = rec.name; this.planet = rec.planet; this.variant = rec.variant;
      this.graphics = rec.graphics;
      this.height = SF.decodeB64(rec.H_MAP);   // height_map[y][x]  -> height[(y<<8)|x]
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
      this.onBurn = null;                         // (cx, cy, stepsDug, bx, by, frame) cosmetic hook (burn map, FX)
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
    findHeight(x, y) {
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
        if (!up && this.onBurn) this.onBurn(cx, cy, old - nh, xpos >>> 24, ypos >>> 24, frame, false);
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

    // Finding A (docs/ai/REVIEWS.md): what dent_ground guarantees. Every cell it assigned ends with all 8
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
    // Space missions (no hills) are not part of the demo.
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
      const g = this.findHeightFixed(xp, yp);
      return g > zp ? ~g : 0;
    }
    // find_height (Collision.s) on raw fixed-point input: ground height in z_pos units (1 << 21 per step)
    findHeightFixed(xp, yp) {
      xp >>>= 0; yp >>>= 0;
      const cx = xp >>> 24, cy = yp >>> 24, u = (xp >>> 14) & 1023, v = (yp >>> 14) & 1023;
      const a = Math.max(0, this.h(cx, cy) - 17), b = Math.max(0, this.h(cx + 1, cy) - 17);
      const c = Math.max(0, this.h(cx + 1, cy + 1) - 17), d = Math.max(0, this.h(cx, cy + 1) - 17);
      let r = (d - a) * v * (1024 - u) + (c - b) * v * u + (b - a) * u * (1024 - v) + (c - d) * u * v;
      r = r * 2 + a * 2097152;
      return r < 0 ? 0 : r;
    }
  }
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
