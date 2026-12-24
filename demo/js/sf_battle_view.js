// sf_battle_view.js — a battle on the screen (docs/dev/specs/battle_mode.md, B3 to B5): the rendered cameras that follow the
// ship the director has picked (sf_battle.js: SF.Battle.director, the original's choices), the few texts over the
// picture, and what the HUD shows a pilot who has joined. Reads the simulation, never writes it; Math.random only.
//
// Cameras (Draw_Frame.c draw_frame, re-made for a big picture: invented). The original's types and their part in the show stay:
//   track    a fixed point near the ship that turns with it (CAMERA_TRACKING); a long lens keeps a small ship readable
//   flyby    a point just ahead on its way, the ship tears past (CAMERA_FLYBY: 16 frames ahead, 64 for a big ship)
//   chase    behind it, at the original's distance; a swivel turns once around it (CAMERA_NORMAL)
//   cockpit  from its nose, or from a big ship's bridge (CAMERA_INTERNAL)
// The original jumps when a ship leaves the 16-cell block of its tracking camera; here a new point is picked when the ship is
// far away or behind a hill. No camera comes closer than half a cell to the ground. This is the camera AS IN 1995; the one a battle
// starts with is the calm one (sf_calm_cam.js), which is built on it.
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216;
  const TYPES = ['track', 'flyby', 'chase', 'cockpit'];
  const NAMES = { track: 'TRACKING', flyby: 'FLY-BY', chase: 'CHASE', cockpit: 'COCKPIT' };
  const FIGHTER = { 16: 'FIGHTER', 17: 'FIGHTER', 18: 'HEAVY FIGHTER', 19: 'HEAVY FIGHTER' };
  const DEG = 180 / Math.PI, rnd = (a, b) => a + Math.random() * (b - a), ease = (dt, tau) => 1 - Math.exp(-dt / tau);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const isBig = (e) => (e.type >> 4) === 2;
  const sideOf = (e) => (e.sdb && e.sdb.side === 1 ? 'friend' : 'enemy');
  SF.battleShipName = (e) => (e.isPlayer ? 'YOU' : isBig(e) ? (SF.isStation && SF.isStation(e) ? 'STATION' : 'CRUISER') : FIGHTER[e.type] || 'SHIP');

  // ---- the rendered camera --------------------------------------------------------------------------------------
  class BattleCam {
    constructor(world) {
      const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
      this.world = world; this.shot = null; this.last = null; this.hold = 0; this.time = 0; this.fov = 60;
      this.x = 128; this.y = 128;                                    // the ship watched, cells (the render origin)
      this.pos = V(); this.q = Q(); this.sq = Q(); this.tq = Q(); this.q0 = Q(); this.q1 = Q(); this.f = V(); this.u = V(); this.r = V(); this.at = V(); this.v = V(); this.m = new THREE.Matrix4(); this.e = new THREE.Euler(0, 0, 0, 'YXZ');
      this.vel = { x: 0, y: 0, z: 0 };                               // of the camera, scene units a second (for the ears)
    }
    ground(x, y) { return this.world.space ? -1e4 : Math.max(0, this.world.meshHeight(SF.wrap(x), SF.wrap(y))) / SF.STEPS_PER_CELL; }     // cells above the floor
    // the size that counts for a camera, cells: the record's clip radius (Draw_Frame.c ship_size), a fighter's 0.28
    radius(e) { const c = e.rec && e.rec.clip ? e.rec.clip / P24 : 0; return c > 0.05 ? c : isBig(e) ? 4.5 : 0.28; }
    // is the ship in sight of a point (cells, unwrapped)?
    sees(cx, cy, cz, x, y, z) {
      for (let i = 1; i < 9; i++) { const t = i / 9; if (this.ground(cx + (x - cx) * t, cy + (y - cy) * t) > cz + (z - cz) * t + 0.02) return false; }
      return true;
    }
    // a place for a fixed camera: the best of some random ones (in front, in sight, not staring into the sun)
    place(type, e, S) {
      const R = this.radius(e), big = isBig(e), sp = Math.hypot(S.vx, S.vy, S.vz), sun = SF.gfx && SF.gfx.U && SF.gfx.U.uSun1Dir ? SF.gfx.U.uSun1Dir.value : null;
      let fx = S.vx, fy = S.vy; const l = Math.hypot(fx, fy); if (l < 1e-5) { fx = 0; fy = -1; } else { fx /= l; fy /= l; }
      let best = null, bs = -1e9;
      for (let i = 0; i < 14; i++) {
        const c = { x: 0, y: 0, z: 0 }, s = Math.random() < 0.5 ? -1 : 1; let score = Math.random() * 0.8;
        if (type === 'flyby') {
          // 16 frames ahead (a big ship: 64) and to one side; the offsets are the original's 0.5 to 1 cell, a big ship's by its size
          const t = big ? 64 : 16, o = big ? R * rnd(0.75, 1.35) : rnd(0.28, 0.75), up = big ? R * rnd(-0.35, 0.5) : rnd(-0.30, 0.42), a = big ? Math.max(sp * t, R * 1.6) : Math.max(sp * t, 1.6);
          c.x = S.x + fx * a - fy * o * s; c.y = S.y + fy * a + fx * o * s; c.z = S.z + S.vz * t + up;
        } else {
          const ang = rnd(0.25, 1.75) * s, d = big ? R * rnd(1.9, 3.1) : rnd(2.0, 4.2), ca = Math.cos(ang), sa = Math.sin(ang), lead = big ? 0 : Math.min(5, sp * 22);
          c.x = S.x + (fx * ca - fy * sa) * d + fx * lead; c.y = S.y + (fy * ca + fx * sa) * d + fy * lead; c.z = S.z + (big ? R * rnd(-0.55, 0.9) : rnd(-0.7, 1.3));
        }
        const g = this.ground(c.x, c.y) + (big ? 1 : 0.5); if (c.z < g) { score -= (g - c.z) * 0.6; c.z = g; }
        if (!this.sees(c.x, c.y, c.z, S.x, S.y, S.z)) score -= 4;
        for (const q of (SF.app && SF.app.ships ? SF.app.ships.items : [])) if (q.alive && q !== e && isBig(q) && Math.hypot(SF.wrapDelta((q.x >>> 0) / P24 - c.x), SF.wrapDelta((q.y >>> 0) / P24 - c.y), q.z / P24 - c.z) < this.radius(q)) score -= 3;
        if (sun) { const dx = -(S.x - c.x), dy = S.z - c.z, dz = S.y - c.y, n = Math.hypot(dx, dy, dz) || 1, k = (dx * sun.x + dy * sun.y + dz * sun.z) / n; if (k > 0.75) score -= (k - 0.75) * 6; }
        if (score > bs) { bs = score; best = c; }
      }
      return best;
    }
    // a new shot. dir: the director (type, swivel)
    cut(e, type, S, swivel) {
      const fixed = type === 'track' || type === 'flyby';
      this.shot = { e, type, t: 0, blind: 0, swivel: swivel || 0, turn: 0, p: fixed ? this.place(type, e, S) : null, snap: true, near: 1e9, drift: isBig(e) ? rnd(-0.05, 0.05) : 0 };
      this.hold = 0;
    }
    // the pose of a ships-list entry between two ticks: cells, cells a tick, quaternion
    pose(e, alpha, S, q) {
      if (e.isPlayer) {                                              // (the player's record has no previous tick of its own)
        const P = SF.app.pose; S.x = P.x; S.y = P.y; S.z = P.z; S.vx = e.xv / P24 || 0; S.vy = e.yv / P24 || 0; S.vz = e.zv / P24 || 0; q.copy(P.q); return S;
      }
      const a = e.born ? 0 : SF.clamp(alpha, 0, 1), dx = ((e.x - e.px) | 0) / P24, dy = ((e.y - e.py) | 0) / P24, dz = (e.z - e.pz) / P24;
      S.x = (e.px >>> 0) / P24 + dx * a; S.y = (e.py >>> 0) / P24 + dy * a; S.z = e.pz / P24 + dz * a; S.vx = dx; S.vy = dy; S.vz = dz;
      if (e.born) { S.x = (e.x >>> 0) / P24; S.y = (e.y >>> 0) / P24; S.z = e.z / P24; S.vx = S.vy = S.vz = 0; }
      this.q0.setFromEuler(this.e.set(SF.rotToRad(e.pyr), -SF.rotToRad(e.pxr), SF.rotToRad(e.pzr))); this.q1.setFromEuler(this.e.set(SF.rotToRad(e.yr), -SF.rotToRad(e.xr), SF.rotToRad(e.zr)));
      q.copy(this.q0).slerp(this.q1, a);
      return S;
    }
    // every frame: puts the camera; this.x / this.y are the render origin afterwards. D: the director
    update(cam, D, alpha, dt) {
      const e = D && D.entry, C = SF.CELL, q = this.sq, S = this._S || (this._S = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }), L = this.last;
      this.time += dt;
      const want = D ? (TYPES.indexOf(D.type) >= 0 ? D.type : 'track') : 'track';
      let gone = !e || !e.alive || (e.shields != null && e.shields <= 0);
      if (!gone) {
        this.pose(e, alpha, S, q);
        // the same list entry far away in no time: it was shot down and has come back somewhere else (SF_Control.c)
        if (L && L.e === e && Math.abs(SF.wrapDelta(S.x - L.x)) + Math.abs(SF.wrapDelta(S.y - L.y)) + Math.abs(S.z - L.z) > 6) { if (L.jump == null) L.jump = this.time; gone = this.time - L.jump < 2.4; if (!gone) { this.shot = null; this.last = null; } }
      }
      if (gone && L) {                                               // stay on the wreck; the camera backs away a little
        this.hold += dt; const s = this.shot; S.x = L.x; S.y = L.y; S.z = L.z; S.vx = S.vy = S.vz = 0;
        if (s && (s.type === 'chase' || s.type === 'cockpit')) { this.v.set(SF.sx(SF.unwrapNear(S.x, this.x)), SF.sy(S.z), SF.sz(SF.unwrapNear(S.y, this.y))); this.f.copy(this.pos).sub(this.v); const d = Math.max(0.5, this.f.length()), k = Math.min(1, dt * 1.6 * (isBig(s.e) ? 4 : 2) * C / 8 / d); this.pos.addScaledVector(this.f, k); this.pos.y += dt * 1.2; this.clear(s.e, dt); this.look(this.v, dt, 0.12); }
        else if (s) this.fixed(s, S, dt);
        this.finish(cam, dt, this.fov); return;
      }
      if (!e) { this.finish(cam, dt, 60); return; }
      if (!this.shot || this.shot.e !== e || this.shot.type !== want || this.shot.tick !== D.cutTick) { this.cut(e, want, S, D.swivel || 0); this.shot.tick = D.cutTick; }
      const s = this.shot, R = this.radius(e), big = isBig(e);
      s.t += dt;
      // the origin moves with the ship: keep the camera's own scene position next to it
      const nx = SF.wrap(S.x), ny = SF.wrap(S.y); this.pos.x += SF.sx(SF.unwrapNear(this.x, nx) - this.x); this.pos.z += SF.sz(SF.unwrapNear(this.y, ny) - this.y); this.x = nx; this.y = ny;
      this.last = { e, x: S.x, y: S.y, z: S.z };
      let fov = 62;
      if (s.type === 'track' || s.type === 'flyby') fov = this.fixed(s, S, dt);
      else {
        const f = this.f, u = this.u; this.at.set(SF.sx(nx), SF.sy(S.z), SF.sz(ny));
        if (s.type === 'cockpit') {
          f.set(0, 0, -1).applyQuaternion(q); u.set(0, 1, 0).applyQuaternion(q);
          if (big) {                                                 // from the bridge: over the hull, looking down the bow
            const b = this.top(e); this.pos.copy(this.at).addScaledVector(u, (b.z + 0.55) * C).addScaledVector(f, -b.y * C); this.tq.copy(q).multiply(this.q1.setFromEuler(this.e.set(-0.11, 0, 0)));
          } else { this.pos.copy(this.at).addScaledVector(f, 0.86 * R * C).addScaledVector(u, 0.05 * C); this.tq.copy(q); }
          if (s.snap) this.q.copy(this.tq); else this.q.slerp(this.tq, ease(dt, 0.05)); fov = 74;
        } else {
          // chase: the original's distance (1100 x (clip_size + 1/4 cell)), the horizon with a hint of the roll. After a cut
          // with a swivel the view turns once around the ship in 64 frames
          const D0 = 1.074 * (0.25 + R) * (big ? 1.25 : 1.12) * C; f.set(0, 0, -1).applyQuaternion(q); u.set(0, 1, 0).applyQuaternion(q);
          const vert = SF.clamp((Math.abs(f.y) - 0.8) / 0.18, 0, 1), w = 0.16 + 0.84 * vert * vert * (3 - 2 * vert); u.multiplyScalar(w); u.y += 1 - w; if (u.lengthSq() < 1e-4) u.set(0, 1, 0); u.normalize();
          this.m.lookAt(this.v.set(0, 0, 0), f, u); this.tq.setFromRotationMatrix(this.m); if (s.snap) this.cq = (this.cq || new THREE.Quaternion()).copy(this.tq); else this.cq.slerp(this.tq, ease(dt, big ? 0.3 : 0.1));
          s.turn = s.swivel ? Math.min(1, s.t / 5.1) : 0; const a = (s.front ? Math.PI : 0) + s.turn * s.turn * (3 - 2 * s.turn) * Math.PI * 2;      // (the original turns in 2.6 s: too fast for a big picture)
          f.set(0, 0, -1).applyQuaternion(this.cq); u.set(0, 1, 0).applyQuaternion(this.cq); f.applyAxisAngle(u, a);
          this.pos.copy(this.at).addScaledVector(f, -D0).addScaledVector(u, D0 * (big ? 0.34 : 0.27));
          const g = this.ground(-this.pos.x / C, this.pos.z / C) * C + (big ? 0.8 : 0.12) * C; if (this.pos.y < g) this.pos.y = g;
          this.v.copy(this.at).addScaledVector(u, D0 * 0.09).addScaledVector(f, D0 * 0.4); this.m.lookAt(this.pos, this.v, u); this.q.setFromRotationMatrix(this.m); fov = big ? 60 : 66;
        }
      }
      s.snap = false;
      this.finish(cam, dt, fov);
    }
    // out of a big ship's hull, if the camera has ended up in one (a fighter that rammed it)
    clear(own, dt) {
      const C = SF.CELL, list = SF.app && SF.app.ships ? SF.app.ships.items : [];
      for (const q of list) {
        if (!q.alive || q === own || !isBig(q)) continue;
        this.f.set(SF.sx(SF.unwrapNear((q.x >>> 0) / P24, this.x)), SF.sy(q.z / P24), SF.sz(SF.unwrapNear((q.y >>> 0) / P24, this.y))).sub(this.pos).negate();
        const d = Math.max(0.01, this.f.length()), in_ = this.radius(q) * C - d; if (in_ > 0) this.pos.addScaledVector(this.f, in_ / d * ease(dt, 0.15));
      }
    }
    // the highest box of a big ship (its bridge): z = top, y = its middle along the hull, + = towards the stern. Box frame: Collision.s
    top(e) {
      let z = 1, y = 0; for (const b of (e.rec && e.rec.boxes) || []) { if (b[0] === 1) continue; const t = Math.max(b[6], b[9]) / P24; if (t > z) { z = t; y = Math.min(b[5], b[8]) / P24 - 0.1; } }
      return { z, y };
    }
    // a camera on a fixed point: turn with the ship, zoom so that it stays readable, look for a new point when it is lost
    fixed(s, S, dt) {
      const C = SF.CELL, e = s.e, R = this.radius(e), big = isBig(e), p = s.p;
      p.x += s.drift * dt; p.y += s.drift * dt;
      this.pos.set(SF.sx(SF.unwrapNear(p.x, this.x)), SF.sy(p.z), SF.sz(SF.unwrapNear(p.y, this.y)));
      this.at.set(SF.sx(SF.unwrapNear(S.x, this.x)), SF.sy(S.z), SF.sz(SF.unwrapNear(S.y, this.y)));
      const d = this.pos.distanceTo(this.at) / C; s.near = Math.min(s.near, d);
      this.look(this.at, dt, s.snap ? 0 : d < 1.2 ? 0.02 : 0.06);
      if (!this.hold) {
        const lost = !this.sees(SF.unwrapNear(p.x, S.x), SF.unwrapNear(p.y, S.y), p.z, S.x, S.y, S.z); s.blind = lost ? s.blind + dt : 0;
        const far = s.type === 'flyby' ? (big ? R * 6 : 7) : big ? R * 7 : 15;
        if ((d > far && d > s.near + 1 && s.t > 1) || s.blind > 0.7 || (s.type === 'flyby' && s.t > (big ? 14 : 4.5))) { const k = s.tick; this.cut(e, s.type, S, 0); this.shot.tick = k; }
      }
      // the long lens: a small ship fills at least a tenth of the picture's height, a big one about half
      const w = 2 * Math.atan((big ? R * 1.05 : R * (s.type === 'flyby' ? 4.6 : 3.4)) / Math.max(0.2, d)) * DEG;
      return SF.clamp(w, big ? 26 : 13, s.type === 'flyby' ? 68 : 60);
    }
    look(at, dt, tau) { this.m.lookAt(this.pos, at, this.v.set(0, 1, 0)); this.tq.setFromRotationMatrix(this.m); if (tau) this.q.slerp(this.tq, ease(dt, tau)); else this.q.copy(this.tq); }
    finish(cam, dt, fov) {
      const s = this.shot, C = SF.CELL, snap = !s || s.t <= dt * 1.5; this.fov += (fov - this.fov) * (snap ? 1 : ease(dt, 0.35));
      if (dt > 0 && this.old && !snap) { this.vel.x = (this.pos.x - this.old.x) / dt; this.vel.y = (this.pos.y - this.old.y) / dt; this.vel.z = (this.pos.z - this.old.z) / dt; const v = Math.hypot(this.vel.x, this.vel.y, this.vel.z); if (v > 60 * C) this.vel.x = this.vel.y = this.vel.z = 0; }
      else this.vel.x = this.vel.y = this.vel.z = 0;
      this.old = (this.old || new THREE.Vector3()).copy(this.pos);
      cam.position.copy(this.pos); cam.quaternion.copy(this.q);
      if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    }
  }
  SF.BattleCam = BattleCam; SF.BATTLE_VIEWS = NAMES;

  // ---- the texts while watching (DOM; css/sf_battle.css). All of it goes with one key; an idle battle has one line -----------
  class BattleHud {
    constructor() {
      const el = this.el = document.createElement('div'); el.id = 'sf-battle'; el.hidden = true;
      el.innerHTML = '<div class="sfb-top"><div class="sfb-side sfb-friend"><b>FRIENDS</b><span></span><i></i></div><div class="sfb-mid"><b></b><i></i></div><div class="sfb-side sfb-enemy"><b>ENEMY</b><span></span><i></i></div></div>' +
        '<div class="sfb-ship"><b></b><i></i><u><s></s></u></div><div class="sfb-told"></div><div class="sfb-keys"></div><div class="sfb-any"></div>';
      document.body.appendChild(el);
      const $ = (s) => el.querySelector(s);
      this.n = { fs: $('.sfb-friend span'), fl: $('.sfb-friend i'), es: $('.sfb-enemy span'), el: $('.sfb-enemy i'), mt: $('.sfb-mid b'), ms: $('.sfb-mid i'), ship: $('.sfb-ship'), sn: $('.sfb-ship b'), si: $('.sfb-ship i'), bar: $('.sfb-ship s'), keys: $('.sfb-keys'), told: $('.sfb-told'), any: $('.sfb-any') };
      this.hidden = false; this.idle = false; this.keysUntil = 0; this.t = 0; this.cache = {};
    }
    show(o) { this.idle = !!o.idle; this.hidden = false; this.t = 0; this.cache = {}; this.el.hidden = false; this.el.classList.toggle('sfb-idle', this.idle); this.wake(); }
    hide() { this.el.hidden = true; }
    toggle() { this.hidden = !this.hidden; return this.hidden; }
    wake(s) { this.keysUntil = Math.max(this.keysUntil, this.t + (s || 9)); }                          // the key line shows for a while after every key or mouse move
    set(k, html) { if (this.cache[k] !== html) { this.cache[k] = html; this.n[k].innerHTML = html; } }
    frame(dt, B, on, o) {
      this.t += dt; const show = on && !this.hidden; if (this.el.hidden === show) this.el.hidden = !show; if (!show) return;
      if (this.idle) { this.set('any', 'PRESS ANY KEY'); return; }
      const pips = (c, l, total) => { let s = ''; for (let i = 0; i < c.big; i++) s += '<em class="sfb-b"></em>'; for (let i = 0; i < Math.min(12, c.fighters); i++) s += '<em></em>'; if (total) for (let i = 0; i < Math.min(12, l.fighters + l.big); i++) s += '<em class="sfb-x"></em>'; return s; };
      const F = B.count('friend'), E = B.count('enemy'), last = B.cfg.rule === 'last', lost = (l) => 'LOST ' + (l.fighters + l.big) + (l.big ? '  ·  ' + l.big + ' BIG SHIP' + (l.big > 1 ? 'S' : '') : '');
      this.set('fs', pips(F, B.losses.friend, last)); this.set('es', pips(E, B.losses.enemy, last)); this.set('fl', lost(B.losses.friend)); this.set('el', lost(B.losses.enemy));
      this.set('mt', esc(o.time)); this.set('ms', esc(o.rule));
      const S = o.ship, e = S && S.e;                                  // whom the picture shows, and how
      if (e && e.alive) {
        const full = Math.max(1, e.perf && e.perf.shields ? e.perf.shields << 5 : e.isPlayer ? 100 : 100), k = SF.clamp((e.shields || 0) / full, 0, 1);
        this.set('sn', (sideOf(e) === 'friend' ? 'FRIENDLY ' : 'ENEMY ') + SF.battleShipName(e)); this.set('si', S.note); this.n.ship.className = 'sfb-ship sfb-' + sideOf(e);
        const w = Math.round(k * 100) + '%'; if (this.cache.bar !== w) { this.cache.bar = w; this.n.bar.style.width = w; }
      } else { this.set('sn', ''); this.set('si', ''); if (this.cache.bar !== '0') { this.cache.bar = '0'; this.n.bar.style.width = '0'; } }
      this.n.ship.style.visibility = e && e.alive ? 'visible' : 'hidden';
      this.set('told', o.told || ''); this.set('keys', o.keys); this.n.keys.classList.toggle('sfb-dim', this.t > this.keysUntil);
    }
  }
  SF.BattleHud = BattleHud;

  // ---- what the flight HUD shows a pilot who has joined, in the form of sf_main.js missionHud() --------------------------
  const BH = { text: '', sub: '', marks: [], mother: null, path: null, scannerBust: false, timer: 0, docked: false };
  SF.battleHudData = function (game, ship) {
    const B = game.battle, out = BH, E = B.count('enemy'), F = B.count('friend'), st = game.combat.status.status; out.marks.length = 0;
    const n = (c) => c.fighters + (c.big ? ' + ' + c.big : '');
    out.text = st === 'crashed' ? 'YOUR SHIP IS LOST' : 'SHOOT DOWN THE ENEMY';
    out.sub = 'KILLS ' + (B.kills | 0) + '  ·  ENEMY ' + n(E) + '  ·  FRIENDS ' + n(F);
    for (const e of game.ships.items) {
      if (!e.alive || !isBig(e) || e.kind !== 'big') continue;
      const x = e.x / P24, y = e.y / P24, z = e.z / P24, full = Math.max(1, e.perf && e.perf.shields ? e.perf.shields << 5 : 1), fr = sideOf(e) === 'friend';
      out.marks.push({ x, y, z: z + 0.6, kind: fr ? 'mother' : 'target', label: (fr ? 'FRIENDLY ' : 'ENEMY ') + SF.battleShipName(e) + '  ' + Math.round(SF.clamp(e.shields / full, 0, 1) * 100) + '%', dist: Math.hypot(SF.wrapDelta(x - ship.x), SF.wrapDelta(y - ship.y), z - ship.z), hot: !fr });
    }
    return out;
  };
})(window);
