// sf_lockon.js — the player's ATG / ATA lock (no DOM; loads in node). In the original the target is decided while
// the frame is DRAWN: draw_land (Draw_Land.c ~91-414, ~611-654) z-sorts the ground objects, ships and bits in front
// of the camera, decides players_ship->target from the candidates the PREVIOUS draw collected, resets them, then the
// plot routines (Plot_Graphic.s plot_ship_graphic ~1295, plot_bit ~1600, plot_static_from_grid ~1770) collect the
// next candidates in plot order: the object nearest to the screen's vertical centre line (smallest camera-space |x|)
// inside a cone (ships: y >= 4|x|, y >= 4|z|; ground: y >= 4|x|, y >= 2|z|). The demo runs the same pass once per
// tick after the sim (SF.LockOn.drawLand) with the camera the tick ends with; no rng anywhere. It also writes the
// ships' can_see flags (the player's gates its thruster rolls in the next ship_control).
// Below it, invented: SF.Aim, the one thing the pilot means. With STEADY TARGET LOCK the lock takes that and decides nothing itself.
(function (root) {
  'use strict';
  const SF = root.SF;
  SF.lockOptions = Object.assign({ stickyLock: false }, SF.lockOptions);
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
      this.outline = null; this.held = 0;               // what draw_collision_boxes outlines this frame (HUD); the ground lock of STEADY TARGET LOCK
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
        if (cls === CLASS.BIG_SHIP || cls === CLASS.SMALL_SHIP) T = SF.isCloaked(s) ? 0 : 1 << 30;       // cloaked: not in the list, can_see stays on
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
      const rows = SF.cameraRows(view.cx & 1023, view.cy & 1023, view.cz & 1023), p = this._p;
      if (ata || atg) {
        this.gScan = this.gTemp; this.aScan = this.aTemp;
        let target;
        if (flags.lastFire === SF.WEAPON.BEAM_LASER || atg || (space && ata)) {
          if (this.aX < this.gX) { target = this.aScan; this.gScan = 0; }
          else { target = this.gScan; this.aScan = null; }
        } else { target = this.aScan; this.gScan = 0; }
        target = target || null;                        // grid ref 0 = NULL (sic)
        // invented (stickyLock): there is one target. The lock takes what the pilot means while that stands in a cone twice as wide as the original's
        const A = SF.lockOptions && SF.lockOptions.stickyLock && g.combat ? g.combat.aim : null;
        this.held = 0; if (A) { const t = A.lock(); target = t && this.inCone(t, rows, vx, vy, vz, H, g.proxy.target === t) ? t : null; const land = typeof target === 'number'; this.held = this.gScan = land ? target : 0; this.aScan = land ? null : target; }
        g.proxy.target = target;
      }
      this.gTemp = 0; this.aTemp = null; this.gX = 1 << 30; this.aX = 1 << 30;

      // ---- the plot, in z-sort order: descending size, equal sizes in reverse add order
      for (let i = 0; i < items.length; i++) items[i].n = i;
      items.sort(BY_PLOT_ORDER);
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

    // invented (stickyLock): stands t before the draw camera: within 27 degrees to be locked, 31 to stay so (up and down 45 and 37)
    inCone(t, rows, vx, vy, vz, H, has) {
      const q = this._q || (this._q = [0, 0, 0]); let x, y, z;
      if (typeof t === 'number') { x = (t & 127) << 25; y = (t >> 7) << 25; z = Math.max(0, H[((t >> 7) << 9) | ((t & 127) << 1)] - 17) << 21; } else { x = t.x; y = t.y; z = t.z; }
      SF.camRot(rows, ((x - vx) | 0) >> 12, ((y - vy) | 0) >> 12, ((vz - z) | 0) >> 12, q); const ax = Math.abs(q[0]), ay = q[1], az = Math.abs(q[2]);
      return ay > 0 && (has ? ay * 3 >= ax * 5 && ay * 3 >= az * 4 : ay >= ax * 2 && ay >= az);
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
        if (ref === this.gScan && this.gScan !== 0 && (ref === this.gTemp || ref === this.held) && type < 60) this.outline = { ref, ground: true, colour: space ? 'green' : 'cyan' };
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

  // =============================================================================================================
  // invented (block A): what the pilot means. One target for everything: the lead mark and the soft pull of the lasers, the missile lock
  // (STEADY TARGET LOCK), the eyes key, the wing's order. Chosen by the nose, or by hand (key cycleTarget); once a tick, at the end of the frame
  // (SF.Combat.statusUpdate). It draws no SF.rng and writes nothing of the simulation: the lock asks it for its target and a salvo for its pull.
  // A target is a ship's entry or a grid ref, as in players_ship->target. Lengths in cells, times in ticks.
  const P24 = 16777216, LIFE = 40, MUZZLE = 3135488 / P24, DEG = 180 / Math.PI, REACH = 60, GROUND = 30, SEEN = 100;
  // how far a change of speed of 1 a tick carries in n ticks when it dies away: a fighter flies a curve, but not for long. Measured on
  // recorded fighters: 20 ticks ahead the middle error is 0.42 cells, on a straight line 0.87; it takes the change of the last ticks, smoothed, so that the mark is calm
  const TURN = 24, carry = (n) => TURN * TURN * (n / TURN - 1 + Math.exp(-n / TURN));
  // the soft pull: full for a shot that passes within `near` cells of the thing's body and less than `deg` degrees off, nothing from `far` and `most` on
  const PULL = SF.AIM_PULL = { near: 0.8, far: 1.6, deg: 2.2, most: 4 };
  const fall = (x, a, b) => { if (x <= a) return 1; if (x >= b) return 0; const k = (b - x) / (b - a); return k * k * (3 - 2 * k); };
  // trees and loose rocks are never meant (their numbers in each graphics set)
  const GREEN = { EARTH: [23, 25, 34], ICE: [23, 25, 34], EARTH2: [24, 25], WARRIOR: [19], SPACE: [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24] };
  const cube = (r) => ({ boxes: [[-r, -r, -r, r, r, r]], at: [0, 0, 0], r }), CUBE = cube(0.5), SHAPES = new WeakMap();
  // the boxes of a record in cells, the middle of the biggest one (there one shoots at) and how far it reaches
  function shapeOf(rec) {
    if (!rec || !rec.boxes || !rec.boxes.length) return CUBE;
    let s = SHAPES.get(rec); if (s) return s;
    const B = rec.boxes.map((b) => [0, 1, 2, 3, 4, 5].map((i) => (i < 3 ? Math.min(b[4 + i], b[7 + i]) : Math.max(b[1 + i], b[4 + i])) / P24)); let most = -1, r = 0; s = { boxes: B, at: [0, 0, 0], r: 0.5 };
    for (const b of B) {
      const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2], a = x * y + y * z + x * z; if (a > most) { most = a; s.at = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]; }
      r = Math.max(r, Math.hypot(Math.max(-b[0], b[3]), Math.max(-b[1], b[4]), Math.max(-b[2], b[5])));
    }
    s.r = r || 0.5; SHAPES.set(rec, s); return s;
  }
  // world -> the frame of a ship's boxes, as big_ship_collision_check turns it (9 numbers, row by row)
  function frameOf(e, m) {
    const K = Math.PI * 2 / SF.ROT, ca = Math.cos(e.xr * K), sa = Math.sin(e.xr * K), cb = Math.cos(e.yr * K), sb = -Math.sin(e.yr * K), cc = Math.cos(e.zr * K), sc = -Math.sin(e.zr * K);
    for (let i = 0; i < 3; i++) {
      const v0 = i === 0 ? -1 : 0, v1 = i === 1 ? -1 : 0, v2 = i === 2 ? 1 : 0, x1 = v0 * ca - v1 * sa, y1 = v0 * sa + v1 * ca, y2 = y1 * cb - v2 * sb, z2 = y1 * sb + v2 * cb;
      m[i] = x1 * cc - z2 * sc; m[3 + i] = -y2; m[6 + i] = x1 * sc + z2 * cc;
    }
    return m;
  }

  class Aim {
    constructor(game) {
      this.g = game; this.wide = 1;                                // wide: over 1 while a gamepad's stick flies (sf_aim.js)
      this.list = []; this._pool = []; this.trail = []; this.now = 0; this._found = []; this.angry = new Map(); this.calm = 0; this.warned = 0; this.heard = -999;      // angry: the guns that shot at him, and when; the rest: foes()
      this.nose = [0, -1, 0]; this.bore = [0, -1, 0]; this.S = [0, 0, 0]; this.V = null; this.A = [0, 0, 0]; this._m = new Float64Array(9); this._u = [0, 0, 0];
      this.lead = { on: false, x: 0, y: -1, z: 0, off: 0, n: 0, good: false };      // where the nose must point; good: a shot fired on the next tick hits
      this.drop();
    }
    drop() { this.t = null; this.c = null; this.byHand = false; this.pin = null; this.rest = 0; this.swap = 0; this.away = 0; this.V = null; this.lead.on = this.lead.good = false; }

    // ---- once a tick, after the frame
    tick() {
      const g = this.g, P = g.proxy, sh = g.ship, M = g.mm; this.now++;
      if (!P || P.suspended || sh.shields <= 0 || (M && M.dock && M.dock.status !== 0) || (g.battle && !g.battle.joined)) { this.drop(); return; }
      this.pose(sh); this.look(); this.choose(); this.path(); this.foes();
    }
    pose(sh) {
      const K = Math.PI * 2 / SF.ROT, S = this.S, dir = (h, p, n) => { const c = Math.cos(p); n[0] = -Math.sin(h) * c; n[1] = -Math.cos(h) * c; n[2] = Math.sin(p); };
      dir(sh.x_rot * K, sh.y_rot * K, this.nose); dir((sh.x_rot & ~1023) * K, (sh.y_rot & ~1023) * K, this.bore);      // (bore: where a shot leaves, the original's angles are rounded down)
      S[0] = sh.x_vel / P24; S[1] = sh.y_vel / P24; S[2] = sh.z_vel / P24;
      this.speed = Math.max(0, sh.speed) / 4096;
    }

    // ---- everything he can mean, each with its cost: the degrees off his nose, some for the way there, less for what is after him and for
    // what must die, more for what stands behind a hill and for plain houses (only an ATG can mean them). On the ground he means what he flies at:
    // GROUND degrees and cells, sooner what has just shot at him; and while an enemy flies in front of him the ground waits
    fired(r) { this.angry.set(r, this.now); }
    look() {
      const g = this.g, w = g.world, P = w.poly, sh = g.ship, C = this.list, D = g.destr, space = D.setId === SF.GRAPHICS_SET.SPACE; C.length = 0; this.n = 0;
      this.locks = !!(g.ataSelected || g.atgSelected); const land = space ? g.ataSelected : g.atgSelected, busted = !!(g.mm && g.mm.scannerBust === 1);
      for (const e of g.ships.items) if (this.enemy(e)) this.put(e, e.kind, !!(g.mm && (e.sdb.kill === 1 || e.sdb.kill === 4)), !this.locks || ((e.type >> 4) === CLASS.CAR ? g.atgSelected : g.ataSelected));
      this.air = C.some((c) => c.fits && c.kind !== 'car' && c.a < 40 && c.d < 45);
      const ok = (r) => { const q = P[r]; if (!q || q >= 60) return false; const c = D.recipe(q); return !(c && c[3]); }, done = this._done || (this._done = new Set()); done.clear();
      if (g.groundList) for (const q of g.groundList) if (q[2] === 0) { const r = ((q[1] >> 1) & 127) << 7 | ((q[0] >> 1) & 127); if (r && !done.has(r) && ok(r)) { done.add(r); this.put(r, 'ground', true, !this.locks || land); } }
      const gx = (Math.floor(sh.x) >> 1) - 16 & 127, gy = (Math.floor(sh.y) >> 1) - 16 & 127, rubble = D.replacementIds(), green = GREEN[space ? 'SPACE' : w.graphics] || [];
      for (const r of land ? SF.scanPolyMap2(P, gx, gy, this._found) : SF.scanPolyMap(P, gx, gy, this._found)) if (r && !done.has(r) && ok(r) && !rubble.has(P[r]) && green.indexOf(P[r]) < 0) this.put(r, P[r] <= 8 ? 'ground' : 'house', false, !this.locks || land);
      if (busted) for (let i = C.length - 1; i >= 0; i--) if (C[i].a > 40 || C[i].d > 40) C.splice(i, 1);      // (the jammer: only what he sees himself)
      C.sort((a, b) => a.cost - b.cost); let again = false;
      for (let i = 0; i < C.length && i < 3; i++) if (this.behind(C[i])) { C[i].hid = true; C[i].cost += 9; again = true; }
      if (again) C.sort((a, b) => a.cost - b.cost);
    }
    enemy(e) { return e.alive && !SF.isCloaked(e) && !!e.sdb && e.sdb.alive === 1 && e.sdb.side !== 1 && e !== this.g.proxy && (e.kind === 'fighter' || e.kind === 'big' || e.kind === 'sat' || e.kind === 'car') && !(e.shields <= 0); }
    put(t, kind, must, fits) {
      const c = this._pool[this.n] || (this._pool[this.n] = { t: null, kind: '', o: [0, 0, 0], v: [0, 0, 0], p: [0, 0, 0] }); c.t = t; c.kind = kind; c.must = must; c.fits = fits; c.hid = false; this.place(c);
      if (c.d > REACH && t !== this.pin) return; if (kind === 'ground' && !must && (c.a > GROUND || c.d > GROUND) && t !== this.pin) return; if (kind === 'house' && c.a > 32) return; if (kind === 'ground' && c.a > 80 && c.d > 30 && t !== this.pin) return;      // (far away and out of sight: he has flown past it, or not seen it yet)
      const e = typeof t === 'number' ? null : t, P = this.g.proxy; c.hunts = e ? (e.target === P || e.sdb.command === P) && e.sdb.mode === 0 : this.now - (this.angry.has(t) ? this.angry.get(t) : -999) < 75;
      const out = c.a > 40;      // (outside the picture the angle says little: there the near one that is after him comes first)
      c.cost = (out ? 40 + (c.a - 40) * 0.4 : c.a) + 0.3 * Math.max(0, c.d - 6) + 0.4 * Math.max(0, c.d - 30) - (c.hunts ? out ? 12 : e ? 4 : 5 : 0) - (must ? 8 : 0) + (kind === 'house' ? 10 : 0) + (!e && !must && this.air ? 9 : 0) + (fits ? 0 : 400) + (this.locks && c.a > 30 ? 40 : 0);
      this.n++; this.list.push(c);
    }
    // where it is, seen from the ship: o its own middle, p the place to shoot at, v its way in the last tick; d the distance, a the degrees off the nose
    place(c) {
      const g = this.g, sh = g.ship, t = c.t, o = c.o, v = c.v, p = c.p; let s;
      if (typeof t === 'number') {
        const x = (t & 127) * 2, y = (t >> 7) * 2, type = g.world.poly[t], z = Math.max(0, g.world.height[(y << 8) | x] - 17) / 8, up = g.destr.missileAim[type & 63] / P24; s = c.shape = shapeOf(g.destr.rec(type));
        o[0] = SF.wrapDelta(x - sh.x); o[1] = SF.wrapDelta(y - sh.y); o[2] = z - sh.z; v[0] = v[1] = v[2] = 0; p[0] = o[0]; p[1] = o[1]; p[2] = o[2] + up;      // (the middle of the object at the height the missiles aim at)
      } else {
        const one = t.kind === 'fighter' ? CUBE : t.kind === 'sat' && !(SF.combatOptions.seenHits && g.mm) ? CUBE : shapeOf(t.rec); s = c.shape = one;
        o[0] = SF.wrapDelta((t.x >>> 0) / P24 - sh.x); o[1] = SF.wrapDelta((t.y >>> 0) / P24 - sh.y); o[2] = t.z / P24 - sh.z;
        const dx = ((t.x - t.px) | 0) / P24, dy = ((t.y - t.py) | 0) / P24, dz = ((t.z - t.pz) | 0) / P24, jump = t.born || Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 3; v[0] = jump ? 0 : dx; v[1] = jump ? 0 : dy; v[2] = jump ? 0 : dz;
        const q = s.at; p[0] = o[0]; p[1] = o[1]; p[2] = o[2]; if (s !== CUBE) { const m = frameOf(t, this._m); for (let i = 0; i < 3; i++) p[i] += m[i] * q[0] + m[3 + i] * q[1] + m[6 + i] * q[2]; }
      }
      const d = c.d = Math.hypot(p[0], p[1], p[2]) || 0.01, n = this.nose, cos = SF.clamp((p[0] * n[0] + p[1] * n[1] + p[2] * n[2]) / d, -1, 1); let a = Math.acos(cos) * DEG;
      if (v[0] || v[1] || v[2]) { const u = this._u; if (this.meet(p, v, null, u) > 0) a = Math.min(a, Math.acos(SF.clamp(u[0] * n[0] + u[1] * n[1] + u[2] * n[2], -1, 1)) * DEG); }      // (aiming ahead of it means it just as well)
      c.a = Math.max(0, a - Math.atan2(s.r * 0.7, d) * DEG); return c;
    }
    // something stands in between: on land a hill. In space there are none, and a height there means nothing: a rock or a gun, if the way to it really meets one
    behind(c) {
      const sh = this.g.ship, w = this.g.world, p = c.p;
      if (!w.space) { for (let i = 1; i < 10; i++) { const k = i / 10; if (w.findHeight(sh.x + p[0] * k, sh.y + p[1] * k) / SF.STEPS_PER_CELL > sh.z + p[2] * k + 0.1) return true; } return false; }
      const n = Math.ceil(c.d / 10); let x = SF.toFixed24(sh.x), y = SF.toFixed24(sh.y), z = Math.round(sh.z * P24);      // (checkSegment looks at 16 cells at the most)
      for (let i = 1; i <= n; i++) { const k = i / n, X = SF.toFixed24(sh.x + p[0] * k), Y = SF.toFixed24(sh.y + p[1] * k), Z = Math.round((sh.z + p[2] * k) * P24), h = w.checkSegment(x, y, z, X, Y, Z, null, true); if (h > 0) return h !== c.t; x = X; y = Y; z = Z; }
      return false;
    }

    // ---- which one: the pinned one while it lasts, else the cheapest. The one he has stays until another is clearly better for a moment
    choose() {
      const C = this.list, best = C.length && C[0].cost < 300 ? C[0] : null; let cur = null, pin = null;
      for (const c of C) { if (c.t === this.t) cur = c; if (c.t === this.pin) pin = c; }
      if (this.pin != null) {
        const gone = !pin || pin.d > REACH * 1.5; this.rest = pin && !pin.fits ? this.rest + 1 : 0;
        // he turned away from it for good, or shoots at another one: that is meant now
        const other = best && best.t !== this.pin && best.a < 9 && pin && pin.a > 30; this.away = other ? this.away + (this.g.ship.last_fire_request === 0 ? 3 : 1) : 0;
        if (gone || this.rest > 500 || this.away > 100) { this.pin = null; this.rest = this.away = 0; } else if (pin.fits) { this.set(pin, true); return; }
      }
      if (!best) { this.set(null, false); return; }
      if (cur && cur !== best && cur.cost < 300) {
        const gain = cur.cost - best.cost; this.swap = gain > Math.max(2.5, 0.2 * Math.abs(cur.cost)) ? this.swap + 1 : 0;
        if (gain < 14 && this.swap < 4) { this.set(cur, false); return; }
      }
      this.swap = 0; this.set(best, false);
    }
    set(c, byHand) {
      const t = c ? c.t : null; if (t !== this.t) { this.V = null; this.swap = 0; } this.t = t; this.c = c; this.byHand = byHand; const A = this.A;
      if (!c) { this.lead.on = this.lead.good = false; return; }
      if (this.V) for (let i = 0; i < 3; i++) A[i] += (SF.clamp(c.v[i] - this.V[i], -0.05, 0.05) - A[i]) * 0.2; else { this.V = [0, 0, 0]; A[0] = A[1] = A[2] = 0; }
      for (let i = 0; i < 3; i++) this.V[i] = c.v[i];
    }
    // by hand (key cycleTarget): the one nearest to the nose that he was not shown a moment ago, else the one shown longest ago, so it goes round
    // all of them; back: the one before. trail: what he was shown, [target, tick], the latest last
    cycle(back) {
      const C = this.list.filter((c) => c.fits || !this.locks), S = this.trail, was = this.t, has = (t) => S.findIndex((q) => q[0] === t);
      for (let i = S.length - 1; i >= 0; i--) if (this.now - S[i][1] > SEEN || !C.some((c) => c.t === S[i][0])) S.splice(i, 1);
      if (!C.length) return null; let next = null;
      if (C.some((c) => c.t === was)) { const i = has(was); if (i >= 0) S.splice(i, 1); S.push([was, this.now]); }
      if (back && S.length > 1) { S.pop(); const t = S[S.length - 1][0]; next = C.find((c) => c.t === t); } else { const L = C.filter((c) => has(c.t) < 0); next = L.length ? L[back ? L.length - 1 : 0] : C.find((c) => c.t === S[0][0]); }
      this.pin = next.t; this.rest = this.away = 0; this.set(next, true); this.path(); return next.t;
    }
    // the missile lock: what is meant, if the selected weapon can lock it and it stands in the cone (rows: the original's draw camera)
    lock() { return this.locks && this.c && this.c.fits ? this.t : null; }

    // ---- the lead. A shot flies 1 cell a tick along the nose besides the ship's own way; the ship goes where its nose points, so aimed at u the
    // shot is (1 + speed) n cells along u. It leaves after the ship's next move, and the target has moved n + 1 times when it has moved n times:
    // |p + v T + A carry(T)| = (1 + speed) T - (1 - MUZZLE), T = n + 1. Writes the direction, returns n (over LIFE: out of range)
    meet(p, v, A, u) {
      const k = 1 + this.speed, c = 1 - MUZZLE, a = Math.max(1e-6, k * k - v[0] * v[0] - v[1] * v[1] - v[2] * v[2]); let T = 0, f = 0, x = 0, y = 0, z = 0;
      for (let i = 0; i < (A ? 4 : 1); i++) {
        x = p[0] + (A ? A[0] * f : 0); y = p[1] + (A ? A[1] * f : 0); z = p[2] + (A ? A[2] * f : 0); const b = x * v[0] + y * v[1] + z * v[2] + k * c, q = x * x + y * y + z * z - c * c;
        T = (b + Math.sqrt(Math.max(0, b * b + a * q))) / a; if (A) f = carry(Math.min(T, LIFE + 1));
      }
      x += v[0] * T; y += v[1] * T; z += v[2] * T; const l = Math.hypot(x, y, z) || 1; u[0] = x / l; u[1] = y / l; u[2] = z / l; return T - 1;
    }
    path() {
      const c = this.c, L = this.lead, u = this._u, n = this.nose; L.on = L.good = false; if (!c) return;
      const k = L.n = this.meet(c.p, c.v, this.A, u); L.x = u[0]; L.y = u[1]; L.z = u[2]; L.on = k <= LIFE; L.off = Math.acos(SF.clamp(u[0] * n[0] + u[1] * n[1] + u[2] * n[2], -1, 1)) * DEG;
      if (L.on && L.off < 24) { const b = SF.aimOptions && SF.aimOptions.softAim ? this.bend(c, n, 1) : null; L.good = this.hits(c, b || this.bore, 1); }
    }
    // where a shot along u is after n moves, seen from a thing at o that goes v a tick (and bends by A). later: 1 = the ship moves once more before it fires
    shot(o, v, A, u, n, later, out) { const S = this.S, f = A ? carry(n + 1) : 0; for (let i = 0; i < 3; i++) out[i] = u[i] * (n + MUZZLE) + S[i] * (n + later) - v[i] * (n + 1) - (A ? A[i] * f : 0) - o[i]; return out; }
    // the move with which a shot along u touches the thing's boxes (each `fat` cells bigger), 0 = never
    touch(t, s, o, v, A, u, later, most, fat) {
      const a = this._a || (this._a = [0, 0, 0]), b = this._b || (this._b = [0, 0, 0]), m = s === CUBE || typeof t === 'number' ? null : frameOf(t, this._m2 || (this._m2 = new Float64Array(9))), r = s.r + fat + 0.1; this.shot(o, v, A, u, 0, later, a);
      for (let n = 1; n <= most; n++) {
        this.shot(o, v, A, u, n, later, b); const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = dx * dx + dy * dy + dz * dz || 1e-9, k = SF.clamp(-(a[0] * dx + a[1] * dy + a[2] * dz) / l, 0, 1);
        if (Math.hypot(a[0] + dx * k, a[1] + dy * k, a[2] + dz * k) < r) {
          const x = m ? m[0] * a[0] + m[1] * a[1] + m[2] * a[2] : a[0], y = m ? m[3] * a[0] + m[4] * a[1] + m[5] * a[2] : a[1], z = m ? m[6] * a[0] + m[7] * a[1] + m[8] * a[2] : a[2], ex = m ? m[0] * dx + m[1] * dy + m[2] * dz : dx, ey = m ? m[3] * dx + m[4] * dy + m[5] * dz : dy, ez = m ? m[6] * dx + m[7] * dy + m[8] * dz : dz;
          for (const q of s.boxes) if (SF.segmentBoxT(x, y, z, ex, ey, ez, q[0] - fat, q[1] - fat, q[2] - fat, q[3] + fat, q[4] + fat, q[5] + fat, true) >= 0) return n;
        }
        a[0] = b[0]; a[1] = b[1]; a[2] = b[2];
      }
      return 0;
    }
    // does it get there: boxes, then the land, the houses and the friends in between
    hits(c, u, later) {
      const g = this.g, w = g.world, sh = g.ship, land = typeof c.t === 'number', fat = land && SF.combatOptions.sweptHits && SF.combatOptions.seenHits ? SF.SEEN_WIDE / P24 : 0, n = this.touch(c.t, c.shape, c.o, c.v, this.A, u, later, LIFE, fat); if (!n) return false;
      const S = this.S, seg = this._seg || (this._seg = { x: 0, y: 0, z: 0, t: 0 }); if (this.friend(u, n, later)) return false; if (!w.checkSegment) return true;
      const at = (k, i) => (i === 0 ? sh.x : i === 1 ? sh.y : sh.z) + u[i] * (k + MUZZLE) + S[i] * (k + later); let x = SF.toFixed24(at(0, 0)), y = SF.toFixed24(at(0, 1)), z = Math.round(at(0, 2) * P24);
      for (let k = 0; k < n;) { const q = Math.min(n, k + 6), X = SF.toFixed24(at(q, 0)), Y = SF.toFixed24(at(q, 1)), Z = Math.round(at(q, 2) * P24), h = w.checkSegment(x, y, z, X, Y, Z, seg, true, fat ? SF.SEEN_WIDE : 0); if (h !== 0) return land && h === c.t; x = X; y = Y; z = Z; k = q; }
      return !land;
    }
    // is a friend in the way of a shot along u (or closer to it than a third of a cell) before the n-th move
    friend(u, n, later) {
      const g = this.g, sh = g.ship, o = this._o || (this._o = [0, 0, 0]), v = this._v || (this._v = [0, 0, 0]);
      for (const e of g.ships.items) {
        if (!e.alive || e === g.proxy || !e.sdb || e.sdb.side !== 1 || e.kind === 'pod') continue;
        o[0] = SF.wrapDelta((e.x >>> 0) / P24 - sh.x); o[1] = SF.wrapDelta((e.y >>> 0) / P24 - sh.y); o[2] = e.z / P24 - sh.z; if (Math.abs(o[0]) + Math.abs(o[1]) + Math.abs(o[2]) > 120) continue; v[0] = (e.xv | 0) / P24; v[1] = (e.yv | 0) / P24; v[2] = (e.zv | 0) / P24;
        if (this.touch(e, e.kind === 'fighter' ? CUBE : shapeOf(e.rec), o, v, null, u, later, Math.ceil(n), 0.35)) return true;
      }
      return false;
    }

    // ---- the soft pull: the direction (one for the whole salvo) in which a shot along u really leaves, or null for as it is. It turns just so far
    // that it meets the nearest part of the thing's body; less and less for a shot that was further off; never when it would come near a friend then
    bend(c, u, later) {
      const s = c.shape, k = this._k || (this._k = [0, 0, 0]), n = this.meet(c.p, c.v, this.A, k); if (n > LIFE || n < 1 || c.kind === 'house' || c.kind === 'ground' && s.r > 2.2) return null;
      const q = this.shot(c.o, c.v, this.A, u, n, later, this._q || (this._q = [0, 0, 0])), S = this.S, A = this.A, f = 1 - Math.exp(-(n + 1) / TURN); let rx = u[0] + S[0] - c.v[0] - A[0] * TURN * f, ry = u[1] + S[1] - c.v[1] - A[1] * TURN * f, rz = u[2] + S[2] - c.v[2] - A[2] * TURN * f; const l = Math.hypot(rx, ry, rz) || 1; rx /= l; ry /= l; rz /= l;
      const m = s === CUBE || typeof c.t === 'number' ? null : frameOf(c.t, this._m), W = PULL, g = (x, y, z, i) => (m ? m[i * 3] * x + m[i * 3 + 1] * y + m[i * 3 + 2] * z : i === 0 ? x : i === 1 ? y : z);
      const X = g(q[0], q[1], q[2], 0), Y = g(q[0], q[1], q[2], 1), Z = g(q[0], q[1], q[2], 2), DX = g(rx, ry, rz, 0), DY = g(rx, ry, rz, 1), DZ = g(rx, ry, rz, 2); let best = 1e9, bx = 0, by = 0, bz = 0;
      for (const b of s.boxes) {
        // the point of the box (a bit inside it) next to the shot's line: from the box's middle to the line and back, twice
        let px = (b[0] + b[3]) / 2, py = (b[1] + b[4]) / 2, pz = (b[2] + b[5]) / 2, lx = 0, ly = 0, lz = 0; const ix = Math.min(0.3, (b[3] - b[0]) * 0.3), iy = Math.min(0.3, (b[4] - b[1]) * 0.3), iz = Math.min(0.3, (b[5] - b[2]) * 0.3);
        for (let i = 0; i < 3; i++) { const t = (px - X) * DX + (py - Y) * DY + (pz - Z) * DZ; lx = X + DX * t; ly = Y + DY * t; lz = Z + DZ * t; px = SF.clamp(lx, b[0] + ix, b[3] - ix); py = SF.clamp(ly, b[1] + iy, b[4] - iy); pz = SF.clamp(lz, b[2] + iz, b[5] - iz); }
        const e = Math.hypot(px - lx, py - ly, pz - lz); if (e < best) { best = e; bx = px - lx; by = py - ly; bz = pz - lz; }
      }
      if (best < 0.02) return null; const deg = best / (n + MUZZLE) * DEG, w = this.wide, K = fall(best, W.near * w, W.far * w) * fall(deg, W.deg * w, W.most * w); if (K <= 0) return null;
      const h = K / (n + MUZZLE), out = [0, 0, 0]; for (let i = 0; i < 3; i++) out[i] = u[i] + (m ? m[i] * bx + m[3 + i] * by + m[6 + i] * bz : i === 0 ? bx : i === 1 ? by : bz) * h; const L = Math.hypot(out[0], out[1], out[2]); out[0] /= L; out[1] /= L; out[2] /= L;
      return this.friend(out, n + 1, later) ? null : out;
    }
    // asked by the player's fire (sf_combat.js): the direction of the salvo that leaves now, or null
    pull() {
      if (!SF.aimOptions || !SF.aimOptions.softAim || !this.c || this.t == null) return null; const c = this.c; if (typeof c.t !== 'number' && !this.enemy(c.t)) return null;
      this.pose(this.g.ship); this.place(c); return this.bend(c, this.nose, 0);
    }

    // ---- the other side of softAim. MODERN's small hit box had made the enemy's fighters harmless: who flew straight on with four of them behind him was hit
    // once in two minutes. So now and then one salvo that would pass him closely anyway is aimed at the place where he will be if he flies straight on.
    // Who turns, escapes. The first shots only warn, and of all enemies together never more than one salvo in FOES.gap ticks is aimed. No SF.rng
    foes() {
      const F = SF.AIM_FOES; if (this.calm > 0) this.calm--; if (!F || !SF.aimOptions || !SF.aimOptions.softAim) return; const g = this.g, sh = g.ship, S = this.S, k = this._f || (this._f = [0, 0, 0]); let o = null;
      for (const L of g.lasers.items) {
        const e = L.owner; if (!L.born || L.beam || !e || typeof e === 'number' || e.kind !== 'fighter' || !e.sdb || e.sdb.side === 1 || (e.target !== g.proxy && e.sdb.command !== g.proxy) || (o && e !== o)) continue;
        if (!o) {
          const px = SF.wrapDelta(sh.x - (L.x >>> 0) / P24), py = SF.wrapDelta(sh.y - (L.y >>> 0) / P24), pz = sh.z - L.z / P24, d = Math.hypot(px, py, pz); if (d > F.far || d < 1.5) continue;
          const wx = L.xv / P24 - S[0], wy = L.yv / P24 - S[1], wz = L.zv / P24 - S[2], n = (px * wx + py * wy + pz * wz) / (wx * wx + wy * wy + wz * wz); if (!(n > 1 && n < LIFE - 1)) continue;
          const mx = px - wx * n, my = py - wy * n, mz = pz - wz * n, miss = Math.hypot(mx, my, mz); if (miss > F.near || miss / n * DEG > F.deg) continue;
          if (this.now - this.heard > 75) this.warned = 0; this.heard = this.now; if (this.warned++ < F.warn || this.calm > 0) return; this.calm = F.gap; o = e; k[0] = mx / n; k[1] = my / n; k[2] = mz / n;
        }
        const x = (L.xv - o.xv) / P24 + k[0], y = (L.yv - o.yv) / P24 + k[1], z = (L.zv - o.zv) / P24 + k[2], l = Math.hypot(x, y, z); SF.turnLaser(L, o.xv, o.yv, o.zv, [x / l, y / l, z / l]);
      }
    }
  }
  SF.AIM_FOES = { near: 1.4, deg: 3, gap: 22, far: 26, warn: 2 };      // cells, degrees, ticks, cells, salvos. null: the enemy shoots as before
  SF.Aim = Aim;
})(typeof window !== 'undefined' ? window : globalThis);
