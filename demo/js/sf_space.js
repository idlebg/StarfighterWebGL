// sf_space.js — space (block E): the world without a ground, seen: sky, dust, rocks, warnings.
// SF.spaceOptions.spaceLevel, holdFormation. A part of the page: SF.addPart, sf_core.js.
// Everything here is picture and sound: Math.random, nothing writes the simulation.
//   SF.space.on      a map without a ground is loaded     sky: the id of its row (SF.SPACE_SKY)     rocks, dust, pieces: what flies about (sf_space_rocks.js)
//   ?sky=M/11        another mission's sky (for pictures)
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, C = SF.CELL, SPAN = 256 * C;
  const wrap = (v) => ((((v + SPAN / 2) % SPAN) + SPAN) % SPAN) - SPAN / 2, Q0 = root.THREE ? new THREE.Quaternion() : null, Q1 = root.THREE ? new THREE.Quaternion() : null;
  const Space = { id: 'space', on: false, sky: null, rocks: null, dust: null, pieces: null, marks: null, danger: null, edge: null };
  // which sky: the mission's own; a free flight and one's own battles take the one that belongs to the map (rock field, gun matrix, gun platform, open battle)
  const OF_MAP = { BLANK_BLNKBLNK: 'T/8', BLANK_H_09BLNK: 'M/2', BLANK_M_04BLNK: 'E/12', SPACE_BLANK: 'D/1' };
  Space.pick = (app) => { const q = /[?&]sky=([^&]+)/.exec((root.location && root.location.search) || ''), mm = app.game && app.game.mm, own = q ? decodeURIComponent(q[1]) : mm && mm.data && mm.data.id; return SF.SPACE_SKY[own] ? own : OF_MAP[app.world.name] || 'T/8'; };
  Space.clear = function (app) {
    for (const k of ['belt', 'rocks', 'dust', 'pieces', 'marks']) if (this[k]) { this[k].dispose(); this[k] = null; }
  };
  // ---- the edge ---------------------------------------------------------------------------------------------------------------------
  // the world is a ring in both directions: who flies off comes back on the other side. The line where that is said lies where the least is:
  // in the middle of the widest gap between the things that matter (stations, big ships, satellites, where one starts)
  const gap = (list) => { const a = list.map((v) => SF.wrap(v)).sort((x, y) => x - y); if (!a.length) return 128; let best = -1, at = 0; for (let i = 0; i < a.length; i++) { const n = i + 1 < a.length ? a[i + 1] : a[0] + 256, g = n - a[i]; if (g > best) { best = g; at = a[i] + g / 2; } } return SF.wrap(at); };
  // where the things that matter stand: [x.., y..] in cells
  const places = (app) => { const P = { x: [], y: [] }; for (const e of (app.ships && app.ships.items) || []) if (e.alive && e.sdb && e.kind !== 'fighter') { P.x.push(e.x / P24); P.y.push(e.y / P24); } return P; };
  Space.findEdge = function (app, late) { const P = places(app); if (app.ship && !late) { P.x.push(app.ship.x); P.y.push(app.ship.y); } return { x: gap(P.x), y: gap(P.y) }; };
  // the big ships fly: when one has come close to the line, the line goes to another place, but only while the pilot is too far from both places to see it. true: it went
  Space.moveEdge = function (app) {
    const E = this.edge, sh = app.ship, P = places(app), far = (SF.SPACE_VEIL || 440) / C + 6, room = (k, v) => P[k].reduce((m, q) => Math.min(m, Math.abs(SF.wrapDelta(q - v))), 128); let went = false;
    for (const k of ['x', 'y']) { const r = room(k, E[k]); if (r > 16) continue; const n = gap(P[k]); if (room(k, n) > r + 8 && Math.abs(SF.wrapDelta(E[k] - sh[k])) > far && Math.abs(SF.wrapDelta(n - sh[k])) > far) { E[k] = n; went = true; } } return went;
  };
  // ---- what lies ahead --------------------------------------------------------------------------------------------------------------
  // the way of the next two seconds, bent as the ship turns now, tried against rocks, guns and hulls (all a little larger than they are).
  // Two ticks in a row make a warning, five without end it. { kind: 'rock' | 'gun' | 'hull', t: seconds, x, y, z: cells, r: units, way: [right, up] out }
  const SEG = { x: 0, y: 0, z: 0, t: 0 }, V3 = [0, 0, 0], WIDE = 0.30, STEP = 3, REACH = 51;
  const inHull = (big, x, y, z, m) => {
    V3[0] = Math.round(SF.wrapDelta(big.x / P24 - x) * 4096); V3[1] = Math.round(SF.wrapDelta(big.y / P24 - y) * 4096); V3[2] = Math.round((z - big.z / P24) * 4096); SF.rotX(V3, big.xr >> 10); SF.rotY(V3, ((1 << 20) - big.yr) >> 10); SF.rotZ(V3, 1024 - (big.zr >> 10));
    const a = V3[0] * 4096, b = -V3[1] * 4096, c = V3[2] * 4096, w = m * P24; for (const q of big.rec.boxes) if (a > q[4] - w && b > q[5] - w && c > q[6] - w && a < q[7] + w && b < q[8] + w && c < q[9] + w) return q[0] + 1; return 0;
  };
  Space.look = function (app) {
    const sh = app.ship, M = app.game && app.game.mm, L = this._turn || (this._turn = { a: 0, e: 0, w: 0, q: 0, on: false }); if (!sh || sh.dead || app.proxy.suspended || (M && M.dock.status !== 0)) { L.on = false; return null; }
    const vx = sh.x_vel / P24, vy = sh.y_vel / P24, vz = sh.z_vel / P24, v = Math.hypot(vx, vy, vz); if (v < 0.04) { L.on = false; return null; }
    const a = Math.atan2(vy, vx), e = Math.asin(Math.max(-1, Math.min(1, vz / v))); if (L.on) { let d = a - L.a; d -= Math.round(d / 6.283185) * 6.283185; L.w += (Math.max(-0.2, Math.min(0.2, d)) - L.w) * 0.4; L.q += (Math.max(-0.2, Math.min(0.2, e - L.e)) - L.q) * 0.4; } else L.w = L.q = 0; L.a = a; L.e = e; L.on = true;
    const big = []; for (const s of app.ships.items) if (s.alive && s.kind === 'big' && s.rec && s.rec.boxes && !(SF.isCloaked && SF.isCloaked(s)) && Math.hypot(SF.wrapDelta(s.x / P24 - sh.x), SF.wrapDelta(s.y / P24 - sh.y), s.z / P24 - sh.z) < 14 + v * REACH && !inHull(s, sh.x, sh.y, sh.z, WIDE)) big.push(s);
    let x = sh.x, y = sh.y, z = sh.z, A = a, E = e;
    for (let f = STEP; f <= REACH; f += STEP) {
      A += L.w * STEP; E = Math.max(-1.5, Math.min(1.5, E + L.q * STEP)); const c = Math.cos(E) * v * STEP, nx = x + Math.cos(A) * c, ny = y + Math.sin(A) * c, nz = z + Math.sin(E) * v * STEP; let hit = null;
      const g = app.world.checkSegment(SF.toFixed24(x), SF.toFixed24(y), Math.round(z * P24), SF.toFixed24(nx), SF.toFixed24(ny), Math.round(nz * P24), SEG, true, Math.round(WIDE * P24));
      if (g > 0) { const id = app.world.poly[g], ox = g & 127, oy = g >> 7, rock = id >= 9 && id <= 24; hit = { kind: rock ? 'rock' : 'gun', x: ox * 2, y: oy * 2, z: rock ? app.world.objectBaseHeight(ox, oy) / SF.STEPS_PER_CELL : SEG.z / P24, r: 9, t: (f - STEP + SEG.t * STEP) / SF.TICK_HZ }; }
      if (!hit) for (const s of big) for (let k = 1; k <= 2 && !hit; k++) { const u = k / 2, hx = x + (nx - x) * u, hy = y + (ny - y) * u, hz = z + (nz - z) * u, r = inHull(s, hx, hy, hz, WIDE); if (r === 2 && s.sdb && s.sdb.side !== 0) return null; if (r) hit = { kind: 'hull', ship: s, x: hx, y: hy, z: hz, r: 7, t: (f - STEP + u * STEP) / SF.TICK_HZ }; }      // (r 2: the bay of a friend, that is where one wants to go)
      if (hit) { const cx = hit.ship ? hit.ship.x / P24 : hit.x, cy = hit.ship ? hit.ship.y / P24 : hit.y, cz = hit.ship ? hit.ship.z / P24 : hit.z, side = SF.wrapDelta(nx - cx) * -Math.sin(a) + SF.wrapDelta(ny - cy) * Math.cos(a), up = nz - cz; hit.way = [side < 0 ? 1 : -1, up >= 0 ? 1 : -1]; return hit; }
      x = nx; y = ny; z = nz;
    }
    return null;
  };
  Object.assign(Space, {
    // a start straight into space (?mission=, ?map=): the shaders of its sky go to the browser before the map is made
    boot(app) {
      const q = new URLSearchParams(root.location.search), m = q.get('mission') && SF.missionById && SF.missionById(q.get('mission')), map = m ? m.map : /^D\/?1$/i.test(q.get('battle') || '') ? 'SPACE_BLANK' : q.get('map') || root.location.hash.slice(1); if (!OF_MAP[map] || q.get('scene') || !SF.gfx.space) return;
      SF.gfx.space.prepare(SF.spaceRow(this.pick({ game: { mm: m ? { data: m } : null }, world: { name: map } })));
    },
    map(app, game, o) {
      this.clear(app); const gfx = SF.gfx, was = this.on, wish = gfx.post && gfx.post.mEye.uniforms.uWish.value; this.on = !!app.world.space;
      if (wish && this.on && !was) { this._wish = wish.clone(); wish.set(-2.7, 0.53, 0.35, 1.25); } else if (wish && was && !this.on) wish.copy(this._wish);      // out here most of the picture is black: an eye that follows its light would burn every rock white
      if (!this.on) return;
      this.sky = this.pick(app); gfx.space.later = !!app.loading; const row = this.row = gfx.setLook(SF.spaceLook(this.sky)).space; gfx.space.later = false;      // (loading: its shaders are translated with all others, the sky is drawn in the first frame)
      if (gfx.quality.models > 1 && SF.spaceRocksReady) SF.spaceRocksReady(0);      // (ULTRA: the finest bodies now, not the first time one is near: 50 ms each)
      this.rocks = new SF.SpaceRocks(app.world, gfx.scene, row); this.belt = new SF.SpaceBelt(gfx.scene, row, this.rocks); this.rocks.tones(this.belt.map); this.dust = new SF.SpaceDust(gfx.scene, gfx.fxScene, row, this.rocks); this.pieces = new SF.SpacePieces(gfx.scene, this.rocks.mat);
      this.marks = new SF.SpaceMarks(gfx, row); this.edge = o && o.quiet ? null : this.findEdge(app); this.danger = null; this.home = false; this._seen = 0; this._none = 9; this._said = -1e9;
      // a world that stands before the sun takes the glare away with it (H/8), and a light that is no star has none (the galaxy of M/5, the giant of H/10)
      this.dark = !row.sun.face || (row.worlds || []).some((w) => { const a = SF.skyDir(...row.sun.at), b = SF.skyDir(...w.at); return !/galaxy|comet|pulsar/.test(w.kind) && Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 57.2958 < w.r * 0.97; });
      this.eye = null; this.vel = { x: 0, y: 0, z: 0 }; this.turn = { x: 0, y: 0, z: 0 }; this.boost = 0;
    },
    frame(app, camera, dt) {
      const gfx = SF.gfx, S = gfx.space; if (!this.on || !S || !S.on) return;
      if (S.due || S.level !== gfx.quality.id) gfx.setLook(gfx.look);      // another level of quality: the same sky, finer or coarser
      const h = gfx.post.h || 1080, p = camera.position, V = this.vel, E0 = this.eye; if (E0) S.update(h, wrap(p.x - E0.x), wrap(p.y - E0.y), wrap(p.z - E0.z)); else S.update(h); if (this.dark) gfx.sunClear = false;
      if (dt > 0) {
        const e = this.eye, k = Math.min(1, dt * 14); if (e) { const x = wrap(p.x - e.x) / dt, y = wrap(p.y - e.y) / dt, z = wrap(p.z - e.z) / dt; if (Math.hypot(x, y, z) < 900) { V.x += (x - V.x) * k; V.y += (y - V.y) * k; V.z += (z - V.z) * k; }
          // how it turns: the small rotation between two pictures, as an axis times radians a second (a cut to another camera is none)
          const q = Q1.copy(camera.quaternion).multiply(Q0.copy(e.q).conjugate()), g = (q.w < 0 ? -2 : 2) / dt; if (Math.hypot(q.x, q.y, q.z) * Math.abs(g) < 9) { const T = this.turn; T.x += (q.x * g - T.x) * k; T.y += (q.y * g - T.y) * k; T.z += (q.z * g - T.z) * k; } } this.eye = { x: p.x, y: p.y, z: p.z, q: e ? e.q.copy(camera.quaternion) : camera.quaternion.clone() };
        const on = app.ship && !app.ship.dead && app.ship.thrust_control > 870 ? 1 : 0; this.boost += (on - this.boost) * Math.min(1, dt * 3);
      }
      const see = !app.top, O = SF.uiOptions || {}; let lid = 1 - Math.min(1, Math.max(0, (Math.abs(p.y) - 640) / 340)); lid *= lid * (3 - 2 * lid);      // towards the border of height the field goes out: a moment later it lies on the other side of him
      this.rocks.group.visible = this.pieces.group.visible = see; this.rocks.update(app.time, lid); this.pieces.update(dt || 0, p); this.dust.update(camera, V, this.turn, this.boost, this.row, see, h); this.belt.update(camera, app.mode === 'flight' && app.shipMesh.visible ? app.shipMesh.position : null, V, see, lid);
      this.marks.update(app, camera, dt || 0, { show: see && !app.attract, danger: this.shown(app) ? this.danger : null, edge: O.pullUpWarn ? this.edge : null, edgeA: this.home ? 0 : 1, air: O.targetInfo && (app.watching || this.shown(app)) ? app._air : null, home: O.targetInfo && this.shown(app) ? this.homes(app) : null, pixels: h });      // invented: all three, with the options PULL UP WARNING and TARGET INFO
    },
    // the motherships he may come home to, and whether one of them calls him
    homes(app) {
      const M = app.game && app.game.mm, m = M && M.mother && M.mother(), H = this._homes || (this._homes = { list: [], call: false }); H.list.length = 0; if (!m) return null; for (const e of app.ships.items) if (e.alive && e.kind === 'big' && e.sdb && e.type === m.type && e.sdb.side === 1) H.list.push(e);
      const o = M.objective && M.objective(); H.call = !!(o && o.waitingToDock && !o.docked); return H;
    },
    // the pilot's own view (not a photo, not a film): the marks belong to it
    shown(app) { return app.mode === 'flight' && !app.watching && !app.attract && !app._look && !(app.photo && app.photo.on); },
    tick(app) {
      if (!this.on) return; let hit = SF.uiOptions && SF.uiOptions.pullUpWarn ? this.look(app) : null; if (hit && this.home && hit.kind === 'hull' && hit.t > 0.7 && hit.ship.sdb && hit.ship.sdb.side !== 0) hit = null;      // (coming home one flies at her on purpose)
      if (hit) { this._none = 0; if (++this._seen >= 2) this.danger = Object.assign(hit, { tti: hit.t }); } else { this._seen = 0; if (++this._none > 5) this.danger = null; else if (this.danger) this.danger.t = this.danger.tti = Math.max(0, this.danger.t - 1 / SF.TICK_HZ); }
      // the edge of the field, said before one gets there. The big ships fly: when one has come close to the line, it moves away from them, while the pilot is too far off to see it
      const E = this.edge, sh = app.ship; if (!E || !sh || sh.dead) return; if (app.game.ticks % 50 === 0) this.moveEdge(app);
      // on the last way home nobody needs to hear of it: only the bay counts
      { const M = app.game.mm, o = M && M.objective && M.objective(), m = o && o.waitingToDock && !o.docked && M.mother ? M.mother() : null; this.home = !!m && Math.hypot(SF.wrapDelta(m.x / P24 - sh.x), SF.wrapDelta(m.y / P24 - sh.y)) < 100; }
      const at = (p, e, v) => { const d = SF.wrapDelta(e - p); return d * v > 0 ? { far: Math.abs(d), t: Math.abs(d / v) / SF.TICK_HZ } : null; }, a = at(sh.x, E.x, sh.x_vel / P24), b = at(sh.y, E.y, sh.y_vel / P24), c = at(sh.z, 128, sh.z_vel / P24); let n = a && (!b || a.t < b.t) ? a : b; if (c && (!n || c.t < n.t)) n = c;      // (c: the world is round in height too, 128 cells up and down are the same place)
     
      this.near = n && !this.home && n.t < 3.5 && n.far < 40 && SF.uiOptions && SF.uiOptions.pullUpWarn ? n : null; if (this.near && this.shown(app) && app.game.ticks - this._said > 45 * SF.TICK_HZ && app.api) { this._said = app.game.ticks; app.api.say('THE FIELD ENDS HERE: YOU COME BACK ON THE OTHER SIDE', 110); }
    },
    // for the display: d.space { danger, edge: { far: cells, t: seconds } | null, field: how far above (+) the middle of the rocks one flies, cells, home: the mothership calls and
    // is within 100 cells: nothing is said of the edge, and her hull ahead is no danger }
    data(app, d) {
      if (!this.on) return; app._air = d.air; d.pullUp = null;      // (there is nothing to pull up from: d.space.danger says rock, gun or hull and the way out)
      d.space = { danger: this.danger, edge: this.near || null, field: d.ship.z - this.row.dust.y / C, home: !!this.home };
    },
    // an event of the destruction (sf_effects.js): true = it was a rock and is dealt with here
    broke(app, e) {
      const K = this.rocks; if (!K) return false;
      if (e.type === 'explode' && e.id >= 9 && e.id <= 24) return true;                   // (no fire ball: stone does not burn)
      if (e.type !== 'replace') return false; const i = K.gone(e.ox, e.oy); if (i < 0) return false;
      const x = SF.sx(SF.unwrapNear(e.ox * 2, app.refX || 128)), z = SF.sz(SF.unwrapNear(e.oy * 2, app.refY || 128)), y = K.y[i], r = Math.random, L = this.row, c = L.rock.b.map((v) => 0.10 + v * 0.8), fx = app.fx;
      this.pieces.burst(x, y, z, K.seed[i * 6 + 5], K.seed[i * 6 + 2]);
      // dust that opens like a flower, a hot heart, a short light on the neighbours
      const grp = fx.group(); for (let k = 0; k < 16; k++) { const a = r() * 6.283, u = r() * 2 - 1, s = Math.sqrt(1 - u * u), v = 5 + r() * 13; fx.add(x + Math.cos(a) * s * 3, y + u * 2, z + Math.sin(a) * s * 3, { v: [Math.cos(a) * s * v, u * v, Math.sin(a) * s * v], s0: 3 + r() * 2, s1: 11 + r() * 9, life: 2.2 + r() * 2.6, c, a: 0.42, drag: 1.3, f0: 0.15, heat: k < 5 ? 0.75 : 0.12, cool: 0.35, grp }); }
      fx.sparks(x, y, z, 14, 30, 0.16, [6, 2.6, 0.8], 0.8, 3.0, { grav: 0, drag: 0.4 }); fx.add(x, y, z, { s0: 9, s1: 22, life: 0.16, c: [2.4, 1.5, 0.8], type: 2 }); SF.gfx.lights.add({ x, y, z, radius: 75, color: [1.0, 0.62, 0.34], power: 3.2, life: 0.55, size: 1.2 });
      const d = Math.hypot(SF.wrapDelta(e.ox * 2 - app.ship.x), SF.wrapDelta(e.oy * 2 - app.ship.y), y / C - app.ship.z); app.audio.play('exp.rock', { cell: { x: e.ox * 2, y: e.oy * 2, z: y / C }, rate: 0.92 + r() * 0.16 }); if (d < 6 && !app.watching) app.audio.play('imp.grit', { db: -2 - d, minGap: 0.2 }); if (d < 9) app.chase.shake((1 - d / 9) * 0.5);
      return true;
    },
  });
  SF.space = Space; if (SF.addPart) SF.addPart(Space); void P24;
})(typeof window !== 'undefined' ? window : globalThis);
