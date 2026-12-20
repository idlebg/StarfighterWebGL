// sf_lockon.js — the player's ATG / ATA lock (no DOM; loads in node). In the original the target is decided while
// the frame is DRAWN: draw_land (Draw_Land.c ~91-414, ~611-654) z-sorts the ground objects, ships and bits in front
// of the camera, decides players_ship->target from the candidates the PREVIOUS draw collected, resets them, then the
// plot routines (Plot_Graphic.s plot_ship_graphic ~1295, plot_bit ~1600, plot_static_from_grid ~1770) collect the
// next candidates in plot order: the object nearest to the screen's vertical centre line (smallest camera-space |x|)
// inside a cone (ships: y >= 4|x|, y >= 4|z|; ground: y >= 4|x|, y >= 2|z|). The demo runs the same pass once per
// tick after the sim (SF.LockOn.drawLand) with the camera the tick ends with; no rng anywhere. It also writes the
// ships' can_see flags (the player's gates its thruster rolls in the next ship_control).
(function (root) {
  'use strict';
  const SF = root.SF;
  const CLASS = SF.SHIP_CLASS;
  const absd = (d) => { d |= 0; return d < 0 ? (-d) | 0 : d; };
  // Draw_Land.c's range tests are two-sided (d < T && d > -T), so -2^31 is out (absd keeps it negative)
  const within = (d, T) => { d |= 0; return d < T && d > -T; };
  const MAX_GRAPHICPLOT = 1024;                         // SF_Allocation.h: the z-sort list drops adds past 1024
  const BY_PLOT_ORDER = (a, b) => (b.size - a.size) || (b.n - a.n);

  // setup_camera_rotations (Maths_Stuff.s ~203-264): the 3 rows = the unit axes rotated by rotate_coords_x, _y, _z
  // with the camera's 10-bit rotations
  SF.cameraRows = function (cx, cy, cz) {
    const rows = [];
    for (const e of [[4096, 0, 0], [0, 4096, 0], [0, 0, 4096]]) {
      const v = e.slice();
      SF.rotX(v, cx); SF.rotY(v, cy); SF.rotZ(v, cz);
      rows.push(v);
    }
    return rows;
  };
  // rotate_node_x_y_z_camera (Maths_Stuff.s ~269-330): 32-bit wrapping sums of products, then asr #12.
  // In: (dx >> 12, dy >> 12, (camera z - z) >> 12). Out: [lateral, depth (in front > 0), vertical]
  SF.camRot = function (rows, x, y, z, out) {
    const o = out || [0, 0, 0], r0 = rows[0], r1 = rows[1], r2 = rows[2];
    for (let k = 0; k < 3; k++) o[k] = ((Math.imul(x, r0[k]) + Math.imul(y, r1[k]) + Math.imul(z, r2[k])) | 0) >> 12;
    return o;
  };
  // scan_poly_map_2 (Maths_Stuff.s ~892-976): the 32 x 32 window like scan_poly_map, every object id 1..247
  SF.scanPolyMap2 = function (poly, xg, yg, out) {
    out = out || []; out.length = 0;
    const x0 = xg & ~3;
    let y = yg;
    for (let r = 0; r < 32; r++) {
      let x = x0;
      for (let w = 0; w < 8; w++) {
        const i = x + (y << 7);
        for (let k = 0; k < 4; k++) { const v = poly[i + k]; if (v > 0 && v < 248) out.push(i + k); }
        x = (x + 4) & 127;
      }
      y = (y + 1) & 127;
    }
    return out;
  };

  class LockOn {
    constructor() {
      // Plot_Graphic.s globals: the running best of this draw (*_temp, *_x) and the decided scans (outline)
      this.gTemp = 0; this.gX = 1 << 30; this.aTemp = null; this.aX = 1 << 30;
      this.gScan = 0; this.aScan = null;
      // ship_to_plot / plot_graphic_x_pos: written by plot_ship / plot_bit / plot_static_graphic, never reset, read
      // by plot_ship_graphic even after a sprite (stale: the previous item's)
      this.S = null; this.P = [0, 0, 0];
      this.outline = null;                              // what draw_collision_boxes outlines this frame (HUD)
      this._found = []; this._p = [0, 0, 0];
    }

    // view: { x, y, z (fixed point camera position), cx, cy, cz (10-bit camera rotations), internal (cockpit: the
    // player's ship is not drawn and keeps its can_see) }; flags: { ata, atg, lastFire }
    drawLand(game, view, flags) {
      const g = game, W = g.world, P = W.poly, H = W.height, statics = (g.gfx && g.gfx.statics) || {};
      const vx = view.x | 0, vy = view.y | 0, vz = view.z | 0;
      const ata = !!flags.ata, atg = !!flags.atg;
      const space = g.destr.setId === SF.GRAPHICS_SET.SPACE;
      // (M6 perf: the item records are pooled across ticks; no per-tick allocation)
      const items = this._items || (this._items = []), pool = this._pool || (this._pool = []);
      items.length = 0;
      let np = 0;
      const item = (size, kind, ref, ship, bit) => {
        const it = pool[np] || (pool[np] = { size: 0, kind: 0, ref: 0, ship: null, bit: null, n: 0 });
        np++; it.size = size; it.kind = kind; it.ref = ref; it.ship = ship; it.bit = bit;
        return it;
      };
      // ---- ground objects, only while the camera is below 40 cells (Draw_Land.c ~95-142)
      if (vz < (40 << 24) && vz > -(40 << 24)) {
        const lso = Math.abs(vz >> 24) + 4;             // land_sort_offset
        const found = SF.scanPolyMap2(P, ((view.x >>> 25) - 16) & 127, ((view.y >>> 25) - 16) & 127, this._found);
        for (const ref of found) {
          const gx = ref & 127, gy = ref >> 7, d = statics[P[ref]], sz = d ? d.size : [0, 0, 0];
          const sx = absd(((gx << 25) - vx) | 0) - sz[0], sy = absd(((gy << 25) - vy) | 0) - sz[1];
          let size = (Math.max(sx, sy) + (lso << 24) - (4 << 24)) | 0;
          if (size < 0) size = 0;
          items.push(item(size, 0, ref, null, null));
        }
      }
      // ---- ships, in list order (the viewed ship is skipped in the cockpit view: its can_see is untouched)
      for (const s of g.ships.items) {
        if (!s.alive) continue;
        if (view.internal && s === g.proxy) continue;
        const cls = s.type >> 4;
        let px = s.x, py = s.y, pz = s.z, T;
        if (cls === CLASS.BIG_SHIP || cls === CLASS.SMALL_SHIP) T = 1 << 30;               // (no cloaking device)
        else if (s.type >= SF.SECTION) { px = s.gx; py = s.gy; pz = s.gz; T = 1 << 30; }
        else T = (cls === CLASS.PARACHUTE || cls === CLASS.SATELLITE) ? 1 << 30 : 1 << 29;
        const dx = absd(px - vx), dy = absd(py - vy), dz = absd(pz - vz);
        let see;
        if (within(px - vx, T) && within(py - vy, T) && within(pz - vz, T)) {
          let size = Math.max(dx, dy, dz);
          see = true;
          if ((cls === CLASS.SMALL_SHIP || cls === CLASS.WEAPON || cls === CLASS.PARACHUTE) && size > (T >> 1)) see = false;
          if (size < 0) size = 0;
          items.push(item(size, 1, 0, s, null));
        } else see = (T === 0);
        if (s === g.proxy) g.ship.canSee = see; else s.canSee = see;
      }
      // ---- smokes and lasers take z-sort slots too (they never write ship_to_plot / plot_graphic_x_pos). invented:
      // the demo keeps no smoke positions, so every live smoke counts against the 1024 cap
      let others = 0;
      for (const sm of SF.smokeList) if (!sm.dead) others++;
      for (const L of g.lasers.items) {                 // a laser counts when its x_pos (the tail) is within 64 cells
        if (within(L.x - vx, 1 << 30) && within(L.y - vy, 1 << 30) && within(L.z - vz, 1 << 30)) others++;
      }
      // ---- debris bits
      const bits = this._bits || (this._bits = []);
      bits.length = 0;
      for (const b of g.destr.bits) {
        if (b.dead) continue;
        if (within(b.x - vx, 1 << 30) && within(b.y - vy, 1 << 30) && within(b.z - vz, 1 << 30)) {
          bits.push(item(Math.max(absd(b.x - vx), absd(b.y - vy), absd(b.z - vz)), 2, 0, null, b));
        }
      }
      // armzsort_add drops everything past MAX_GRAPHICPLOT, in add order: ground, ships, smokes, lasers, bits
      if (items.length > MAX_GRAPHICPLOT) items.length = MAX_GRAPHICPLOT;
      const room = MAX_GRAPHICPLOT - items.length - others;
      for (let i = 0; i < bits.length && i < room; i++) items.push(bits[i]);

      // ---- the decision from the previous draw's candidates (Draw_Land.c ~611-643), then the reset
      if (ata || atg) {
        this.gScan = this.gTemp; this.aScan = this.aTemp;
        let target;
        if (flags.lastFire === SF.WEAPON.BEAM_LASER || atg || (space && ata)) {
          if (this.aX < this.gX) { target = this.aScan; this.gScan = 0; }
          else { target = this.gScan; this.aScan = null; }
        } else { target = this.aScan; this.gScan = 0; }
        g.proxy.target = target || null;               // grid ref 0 = NULL (sic)
      }
      this.gTemp = 0; this.aTemp = null; this.gX = 1 << 30; this.aX = 1 << 30;

      // ---- the plot, in z-sort order: descending size, equal sizes in reverse add order
      for (let i = 0; i < items.length; i++) items[i].n = i;
      items.sort(BY_PLOT_ORDER);
      const rows = SF.cameraRows(view.cx & 1023, view.cy & 1023, view.cz & 1023), p = this._p;
      this.outline = null;
      for (const it of items) {
        if (it.kind === 0) this.plotStatic(it.ref, rows, vx, vy, vz, statics, P, H, ata, atg, space, p);
        else if (it.kind === 1) this.plotShip(it.ship, rows, vx, vy, vz, ata, atg, p);
        else {                                           // plot_bit: ship_to_plot = the bit; P only when on screen
          const b = it.bit;
          this.S = b;
          SF.camRot(rows, ((b.x - vx) | 0) >> 12, ((b.y - vy) | 0) >> 12, ((vz - b.z) | 0) >> 12, p);
          if (!(p[1] < 0 || Math.abs(p[0]) > p[1] || Math.abs(p[2]) > p[1])) { this.P[0] = p[0]; this.P[1] = p[1]; this.P[2] = p[2]; }
        }
      }
    }

    // plot_static_from_grid (Plot_Graphic.s ~1770-1935)
    plotStatic(ref, rows, vx, vy, vz, statics, P, H, ata, atg, space, p) {
      const gx = ref & 127, gy = ref >> 7, type = P[ref], rec = statics[type];
      const clip = rec ? rec.clip | 0 : 0;
      let h = H[((gy << 1) << 8) | (gx << 1)] - 17; if (h < 0) h = 0;
      if (type === 60) h += 64;                         // OBJECT_CLOUD drawn 8 cells up
      const z = h << 21;
      SF.camRot(rows, ((gx << 25) - vx | 0) >> 12, ((gy << 25) - vy | 0) >> 12, ((vz - z) | 0) >> 12, p);
      const lim = (p[1] + (clip >> 12)) | 0;
      if (lim < 0 || Math.abs(p[0]) > lim || Math.abs(p[2]) > lim) return;        // not drawn: P untouched
      if (space ? ata : atg) {
        const ax = Math.abs(p[0]);
        if (p[1] >= ((ax << 2) | 0) && p[1] >= ((Math.abs(p[2]) << 1) | 0) && ax <= this.gX) { this.gX = ax; this.gTemp = ref; }
        if (ref === this.gScan && this.gScan !== 0 && ref === this.gTemp && type < 60) this.outline = { ref, ground: true, colour: space ? 'green' : 'cyan' };
      }
      this.P[0] = p[0]; this.P[1] = p[1]; this.P[2] = p[2];       // plot_static_graphic
    }
    // plot_ship_graphic (Plot_Graphic.s ~1295-1416) with plot_ship's prefix (~1438-1505)
    plotShip(ship, rows, vx, vy, vz, ata, atg, p) {
      const see = ship.isPlayer ? ship.ship.canSee : ship.canSee;
      if (see) {
        this.S = ship;
        SF.camRot(rows, ((ship.x - vx) | 0) >> 12, ((ship.y - vy) | 0) >> 12, ((vz - ship.z) | 0) >> 12, p);
        this.P[0] = p[0]; this.P[1] = p[1]; this.P[2] = p[2];   // stored before the behind / off-screen culls
      }
      // (a sprite: plot_this_distant_ship writes neither; what follows reads the previous item's S and P, sic)
      const S = this.S;
      if (!S) return;                                   // (initial ship_to_plot = 0: undefined memory in the original)
      const cls = S.type >> 4;
      let car = false;
      if (atg && cls === CLASS.CAR) car = true;
      else {
        if (!ata) return;
        if (cls === CLASS.CAR) return;                  // "ata don't like trucks"
      }
      const ax = Math.abs(this.P[0]), ay = this.P[1], az = Math.abs(this.P[2]);
      if (ax <= this.aX && ay >= ((ax << 2) | 0) && ay >= ((az << 2) | 0) && S.type < 256 &&
          cls !== CLASS.PLAYERS_SHIP && cls !== CLASS.BONUS && cls !== CLASS.WEAPON) {
        this.aTemp = S; this.aX = ax;
      }
      if (S === this.aScan && S.type < 255 && see) this.outline = { ship: S, ground: false, colour: car ? 'cyan' : 'green' };
    }
  }
  SF.LockOn = LockOn;
})(typeof window !== 'undefined' ? window : globalThis);
