// sf_camera.js — player cameras from Draw_Frame.c: CAMERA_NORMAL (chase) and CAMERA_INTERNAL (cockpit).
// Both run on the 25 Hz tick and are interpolated for rendering. Output pose: map position in cells
// (x, y wrapping, z above floor) + heading / pitch / roll as 20-bit angles in the ship convention.
(function (root) {
  'use strict';
  const SF = root.SF;
  const P24 = 16777216;
  // clip_size of the player's record (ships['0'], the same in every graphics file): camera ~0.57 cells behind and ~0.14
  // above, as Draw_Frame.c. Since T-023 the rendered chase camera uses it too (before: an invented 0.09 for a smaller
  // model); only its ground clamp is ours (the drawn mesh, no re-aim).
  const RECORD_CLIP_SIZE = 4710400;

  class ChaseCam {
    // opts: { clip (the ship record's clip_size), originalClamp (Draw_Frame.c's ground clamp + re-aim) }
    constructor(opts) {
      opts = opts || {};
      this.clip = opts.clip != null ? opts.clip : RECORD_CLIP_SIZE;
      this.originalClamp = !!opts.originalClamp;
      // camera[0] defaults (SF_Control.c): x_rot 0, y_rot 0, zoom 1100, CAMERA_NORMAL
      this.camXRot = 0; this.camYRot = 0; this.zoom = 1100;
      this.engineZoom = 0; this.lastXRot = null;
      this.pose = { x: 0, y: 0, z: 0, h: 0, pi: 0, r: 0 }; this.prev = null;
    }
    reset() { this.lastXRot = null; this.prev = Object.assign({}, this.pose); }   // next tick snaps, no blend

    tick(ship) {
      const RL = SF.ROT_LIMIT, sinT = SF.sinT, cosT = SF.cosT;
      this.prev = this.lastXRot === null ? null : Object.assign({}, this.pose);
      // pitch of the view follows the ship, scaled by cos(camera x rot) to keep side views level
      let cy = (ship.y_rot + this.camYRot) & RL;
      if (cy > 512 * 1024) cy -= SF.ROT;
      cy = Math.floor(cy * cosT((this.camXRot & RL) >> 10) / 4096) & RL;
      const shipSize = ((1 << 22) + this.clip) >> 12;      // Draw_Frame.c ~43: ((1 << 22) + clip_size) >> 12
      const back = (this.zoom * shipSize) >> 10;
      // left/right with climb/dive when banked, back by zoom + engine zoom, up by zoom/4 + climb/dive when flat
      const nx = (ship.y_control * sinT(ship.z_rot >> 10)) >> 1;
      const ny = -((back + this.engineZoom) * 4096);
      const nz = (back >> 2) * cosT((this.camYRot & RL) >> 10) + ((ship.y_control * cosT(ship.z_rot >> 10)) >> 3);
      let cxr = (512 + (this.camXRot >> 10) + (ship.x_rot >> 10)) & 1023;
      // limit the rate of change of heading on the external cam "to avoid captain flipper"
      if (this.lastXRot !== null) {
        let d = cxr - this.lastXRot;
        if (d > 512) d -= 1024;
        if (d < -512) d += 1024;
        if (d > 32) { d -= (d - 32) >> 1; if (d > 48) d -= (d - 48) >> 1; if (d > 64) d = 64; }
        if (d < -32) { d -= (d + 32) >> 1; if (d < -48) d -= (d + 48) >> 1; if (d < -64) d = -64; }
        cxr = (this.lastXRot + d) & 1023;
      }
      this.lastXRot = cxr;
      const cyr = cy >> 10;
      const h = ((cxr - 512) << 10) & RL, pi = cyr << 10;
      const n = SF.rotateNode(nx, ny, nz, h, pi, 0);
      const p = this.pose;
      p.x = SF.wrap(ship.x + n[0] / P24); p.y = SF.wrap(ship.y + n[1] / P24); p.z = ship.z + n[2] / P24;
      p.h = h; p.pi = pi;
      // "nice rolly horizon": only a hint of the ship's roll (max 32/1024 of a turn)
      p.r = (((sinT(ship.z_rot >> 10) * cosT((this.camXRot & RL) >> 10)) >> 19) & 1023) << 10;
      p.cx = cxr; p.cy = cyr; p.cz = p.r >> 10;           // camera_x/y/z_rotation (10-bit) for the lock pass
      if (this.originalClamp) {
        // Draw_Frame.c ~337-359 (not on space missions): below find_ground_height + 1/8 cell the camera is raised
        // to it and re-aimed at the ship with target_finder (fields swapped as in the original); z rotation kept
        if (!this.space) {
          const cx = SF.toFixed24(p.x), cy = SF.toFixed24(p.y), cz = Math.round(p.z * P24);
          const g = ship.world.findHeightFixed(cx, cy);
          if (cz < g + (1 << 21)) {
            const z = (g + (1 << 21)) | 0;
            p.z = z / P24;
            const t = SF.targetFinderFull(SF.toFixed24(ship.x), SF.toFixed24(ship.y), z, cx, cy, Math.round(ship.z * P24), this._tf || (this._tf = [0, 0, 0]));
            p.cx = t[0] >> 10; p.cy = t[1] >> 10;
            p.h = ((p.cx - 512) << 10) & RL; p.pi = p.cy << 10;
          }
        }
      } else {
        // invented: keep the rendered camera above the drawn terrain (mesh height + 0.08 cell, no re-aim)
        const g = Math.max(0, ship.world.meshHeight(p.x, p.y)) / SF.STEPS_PER_CELL + 0.08;
        if (p.z < g) p.z = g;
      }
      // engine zoom: thrust pulls the camera back
      this.engineZoom += ship.thrust_control >> 6;
      this.engineZoom -= this.engineZoom >> 4;
      if (!this.prev) this.prev = Object.assign({}, p);         // first frame: nothing to interpolate from
    }
  }
  SF.ChaseCam = ChaseCam;

  // ---- the original's draw camera as the SIM sees it (the lock pass and the comets read it): fixed point position,
  // 10-bit rotations. CAMERA_NORMAL = a ChaseCam with the record's clip_size and the original clamp; CAMERA_INTERNAL;
  // and while crashed / game over (Star3000.c ~650: camera 0, CAMERA_TRACKING on the wreck, Draw_Frame.c ~206-262):
  // the position snapped to the centre of its 16-cell block, at least 1 cell over the ground, aimed at the ship.
  class DrawCamera {
    constructor(clip) {
      this.chase = new ChaseCam({ clip, originalClamp: true });
      this.view = { x: 0, y: 0, z: 0, cx: 0, cy: 0, cz: 0, internal: false };
      this._c = { x: 0, y: 0, z: 0 };
    }
    // mode: 'chase' | 'cockpit' | 'tracking' | 'docked' (mission mode, with the mother ship's entry); space: no ground clamps
    // swoop: the count of STATUS_ZOOMIN (256 down to 0) while a mission's first camera comes down, else -1 (SF_Status.c 138-153: camera[0].y_rot = -(count << 10), zoom = 1100 + (count << 6))
    tick(ship, mode, space, mother, swoop) {
      const v = this.view, RL = SF.ROT_LIMIT, high = swoop >= 0;
      this.chase.space = !!space; this.chase.camYRot = high ? -(swoop << 10) : 0; this.chase.zoom = 1100 + (high ? swoop << 6 : 0);
      this.chase.tick(ship);                           // keeps its rate-limited heading in step every frame
      if (mode === 'tracking') {
        const sx = SF.toFixed24(ship.x), sy = SF.toFixed24(ship.y), sz = Math.round(ship.z * P24);
        v.x = (((sx >>> 28) << 28) + (1 << 27)) >>> 0; v.y = (((sy >>> 28) << 28) + (1 << 27)) >>> 0;
        v.z = (((sz >> 28) << 28) + (1 << 27)) | 0;
        if (!space) { const g = ship.world.findHeightFixed(v.x, v.y); if (v.z < g + (1 << 24)) v.z = (g + (1 << 24)) | 0; }
        const t = SF.targetFinderFull(sx, sy, v.z, v.x, v.y, sz, [0, 0, 0]);
        v.cx = t[0] >> 10; v.cy = t[1] >> 10; v.cz = 0; v.internal = false;
      } else if (mode === 'docked' && mother) {
        // Draw_Frame.c ~269-285 (the player in a docking bay or docked, camera type NORMAL or INTERNAL): "internal
        // docking bay view", 7/8 cell ahead of and 5/16 above the mother ship's centre, at least 1 cell over the
        // ground, aimed at the player's ship with target_finder (fields swapped as for the tracking camera)
        const n = SF.rotateNode(0, (1 << 23) + (1 << 22) + (1 << 21), (1 << 22) + (1 << 20), mother.xr, mother.yr, mother.zr, [0, 0, 0]);
        const sx = SF.toFixed24(ship.x), sy = SF.toFixed24(ship.y), sz = Math.round(ship.z * P24);
        v.x = (mother.x + n[0]) >>> 0; v.y = (mother.y + n[1]) >>> 0; v.z = (mother.z + n[2]) | 0;
        if (!space) { const g = ship.world.findHeightFixed(v.x, v.y); if (v.z < g + (1 << 24)) v.z = (g + (1 << 24)) | 0; }
        const t = SF.targetFinderFull(sx, sy, v.z, v.x, v.y, sz, [0, 0, 0]);
        v.cx = t[0] >> 10; v.cy = t[1] >> 10; v.cz = 0; v.internal = false;
      } else if (mode === 'cockpit') {
        SF.cockpitPose({ x: ship.x, y: ship.y, z: ship.z, h: ship.x_rot, pi: ship.y_rot, r: ship.z_rot }, this._c);
        v.x = SF.toFixed24(this._c.x); v.y = SF.toFixed24(this._c.y); v.z = Math.round(this._c.z * P24);
        v.cx = ((ship.x_rot + 512 * 1024) & RL) >> 10; v.cy = ship.y_rot >> 10; v.cz = ship.z_rot >> 10; v.internal = true;
      } else {
        const c = this.chase.pose;
        v.x = SF.toFixed24(c.x); v.y = SF.toFixed24(c.y); v.z = Math.round(c.z * P24);
        v.cx = c.cx | 0; v.cy = c.cy | 0; v.cz = c.cz | 0; v.internal = false;
      }
      return v;
    }
    reset() { this.chase.reset(); }
  }
  SF.DrawCamera = DrawCamera;

  // CAMERA_INTERNAL: 1/16 cell above the ship centre along its up axis, full ship orientation incl. roll
  SF.cockpitPose = function (s, out) {
    const n = SF.rotateNode(0, 0, 1 << 20, Math.round(s.h) & SF.ROT_LIMIT, Math.round(s.pi) & SF.ROT_LIMIT, Math.round(s.r) & SF.ROT_LIMIT);
    out.x = SF.wrap(s.x + n[0] / P24); out.y = SF.wrap(s.y + n[1] / P24); out.z = s.z + n[2] / P24;
    out.h = s.h; out.pi = s.pi; out.r = s.r;
    return out;
  };

  // ---- smooth rendered motion (invented, view only) -------------------------------------------------------------
  // The simulation steps at 25 Hz; the picture must not. Two ways to draw the ship:
  //   ORIGINAL 1995 (and whenever nobody steers: docking, a wreck): a quadratic B-spline through the last three ticks (position, quaternion): no corners
  //   at the ticks, the rounding of the angles averages out, a tick and a half late.
  //   With the smooth steering (sf_steer.js): the attitude is the steering's own path at the very moment of the picture, no delay at all; the place
  //   runs through the ticks on a curve without corners, one tick late like everything else that flies, so shots and enemies stand right beside it.
  // What knocks the ship off its path between two ticks (a hit, the ground) is not drawn as a jump: the difference melts within a quarter of a second.
  const P = Math.PI, E2 = (x) => Math.exp(-x), clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  // a turn as a vector (axis x angle) and back
  const toTurn = (q, v) => { const n = Math.hypot(q.x, q.y, q.z), s = q.w < 0 ? -1 : 1, k = n < 1e-9 ? 2 : 2 * Math.atan2(n, q.w * s) / n; return v.set(q.x * s * k, q.y * s * k, q.z * s * k); };
  const fromTurn = (v, q) => { const a = v.length(), k = a < 1e-9 ? 0.5 : Math.sin(a / 2) / a; return q.set(v.x * k, v.y * k, v.z * k, Math.cos(a / 2)); };
  // a value and its speed go home to 0, critically damped, exact for any length of a picture
  const home = (x, v, k, dt) => { const e = E2(k * dt), j = (i) => { const a = v[i] + k * x[i]; const y = (x[i] + a * dt) * e; v[i] = (v[i] - k * a * dt) * e; x[i] = y; }; j('x'); j('y'); j('z'); };

  // space is round in height too (z is an int32: 256 cells, sf_player.js): the copy of v that lies next to b
  const nextTo = (v, b) => (v - b > 128 ? v - 256 : b - v > 128 ? v + 256 : v);

  class RenderPose {
    constructor() {
      const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
      this.s = [0, 1, 2].map(() => ({ x: 0, y: 0, z: 0, q: Q() })); this.n = 0; this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this.x = 0; this.y = 0; this.z = 0; this.q = Q();
      this.steer = null; this.loop = null; this.mirror = null;        // the page gives them (sf_view.js)
      this.path = false; this.fresh = false; this.h = this.p = this.r = 0;      // the attitude as drawn, radians (heading, climb, lean + left)
      this.m0 = V(); this.m1 = V(); this.v1 = V(); this.off = V(); this.offV = V(); this.lag = V(); this.lagV = V(); this.t = 0; this.at = 0; this._q = Q(); this._r = Q(); this._m = new THREE.Matrix4(); this._a = V(); this._b = V(); this._c = V(); this.dead = false; this.jumps = 0; this.ahead = V();      // ahead: cells from the drawn ship to the simulation's (a shot that is just born starts there)
    }
    reset() { this.n = 0; }
    turnOf(d, q) { const f = this._a.set(d.fx, d.fy, d.fz), u = this._b.set(d.ux, d.uy, d.uz), r = this._c.crossVectors(f, u); return q.setFromRotationMatrix(this._m.makeBasis(r, u, f.negate())); }
    push(ship) {                                     // after every tick
      const S = this.s, t = S[0], T = this.steer, d = SF.wrapDelta, dead = !!(ship.dead || ship.shields <= 0); S[0] = S[1]; S[1] = S[2]; S[2] = t;
      t.x = ship.x; t.y = ship.y; t.z = ship.z; t.q.setFromEuler(this._e.set(SF.rotToRad(ship.y_rot), -SF.rotToRad(ship.x_rot), SF.rotToRad(ship.z_rot)));
      const far = (a, b) => Math.abs(d(a.x - b.x)) + Math.abs(d(a.y - b.y)) + Math.abs(nextTo(a.z, b.z) - b.z) > 3.5;
      if (!this.n || far(S[1], t) || (this.dead && !dead)) {      // spawn, map change, scripted jump, a new ship after a wreck
        for (const k of [0, 1]) { S[k].x = t.x; S[k].y = t.y; S[k].z = t.z; S[k].q.copy(t.q); } this.m0.set(0, 0, 0); this.m1.set(ship.x_vel / P24 || 0, ship.y_vel / P24 || 0, ship.z_vel / P24 || 0); this.v1.copy(this.m1); this.off.set(0, 0, 0); this.offV.set(0, 0, 0); this.lag.set(0, 0, 0); this.lagV.set(0, 0, 0); this.path = null; this.jumps++; if (T && T.on) { if (T.mouse && T.mouse.on) T.mouse.align(ship); T.reset(ship); }      // (and the aim and the path of the steering begin where the ship is now: it had shown the way of the last flight for two pictures when somebody joined a battle twice)
      } else {
        // where the curve passes a tick it goes on in the direction it came with: the speed of the last step and half of what it has just gained
        const b = S[1], V = this._a.set(d(t.x - b.x), d(t.y - b.y), nextTo(t.z, b.z) - b.z), g = this._b.subVectors(V, this.v1).multiplyScalar(0.5), top = 0.03 + 0.25 * V.length(); if (g.length() > top) g.setLength(top);
        this.m0.copy(this.m1); this.m1.copy(V).add(g); this.v1.copy(V);
      }
      this.n = 1; this.dead = dead; this.t++; this.settle(0);
      if (T && T.on) { this.turnOf(T.s, this._r); if (T.sync(ship)) this.kick(this.turnOf(T.s, this._q)); }
    }
    // the drawn attitude stays where it was (_r, with what is still melting) while the path goes on from q
    kick(q) { const o = this._r.multiply(fromTurn(this.off, this._x || (this._x = new THREE.Quaternion()))); toTurn(q.invert().multiply(o), this.off); if (this.off.length() > 2) { this.off.set(0, 0, 0); this.offV.set(0, 0, 0); } }
    settle(a) { const t = this.t + a, dt = Math.max(0, t - this.at) / 25; this.at = Math.max(this.at, t); if (dt > 0) { if (dt > 1) { this.off.set(0, 0, 0); this.lag.set(0, 0, 0); } home(this.off, this.offV, 17, dt); home(this.lag, this.lagV, 12, dt); } }
    sample(a) {
      const [A, B, C] = this.s, d = (i, j) => SF.wrapDelta(i - j), O = SF.steerOptions, T = this.steer, fresh = !!(T && O && (O.smoothSteer || O.softMouse)), x0 = this.x, y0 = this.y, z0 = this.z, zA = nextTo(A.z, B.z), zC = nextTo(C.z, B.z); this.settle(a);
      if (fresh) {
        const b = a * a, c = b * a, k0 = c - 2 * b + a, k1 = c - b, h1 = 3 * b - 2 * c, m = this.m0, n = this.m1; this.x = B.x + d(C.x, B.x) * h1 + m.x * k0 + n.x * k1; this.y = B.y + d(C.y, B.y) * h1 + m.y * k0 + n.y * k1; this.z = B.z + (zC - B.z) * h1 + m.z * k0 + n.z * k1;
      } else { const u = 0.5 * (1 - a) * (1 - a), w = 0.5 * a * a, v = 1 - u - w; this.x = B.x + d(A.x, B.x) * u + d(C.x, B.x) * w; this.y = B.y + d(A.y, B.y) * u + d(C.y, B.y) * w; this.z = zA * u + B.z * v + zC * w; }
      const D = fresh && T.on ? T.at(a, this.loop ? this.loop.last : 0) : null, q = this._q;
      if (D) this.turnOf(D, q); else { const u = 0.5 * (1 - a) * (1 - a), w = 0.5 * a * a, v = 1 - u - w, qa = A.q, qb = B.q, qc = C.q, sa = qa.dot(qb) < 0 ? -u : u, sc = qc.dot(qb) < 0 ? -w : w; q.set(qa.x * sa + qb.x * v + qc.x * sc, qa.y * sa + qb.y * v + qc.y * sc, qa.z * sa + qb.z * v + qc.z * sc, qa.w * sa + qb.w * v + qc.w * sc).normalize(); }
      if (this.path === null) { this.path = !!D; this.fresh = fresh; }      // (after a jump there is nothing to melt)
      if (fresh !== this.fresh) { this.lag.set(d(x0, this.x), d(y0, this.y), nextTo(z0, this.z) - this.z); this.lagV.set(0, 0, 0); if (this.lag.length() > 2) this.lag.set(0, 0, 0); this.fresh = fresh; }
      if (!!D !== this.path) { this.path = !!D; toTurn(this._r.copy(q).invert().multiply(this.q), this.off); this.offV.set(0, 0, 0); if (this.off.length() > 2) this.off.set(0, 0, 0); }
      if (this.off.lengthSq() > 1e-14) q.multiply(fromTurn(this.off, this._r)); this.q.copy(q); this.x = SF.wrap(this.x + this.lag.x); this.y = SF.wrap(this.y + this.lag.y); this.z += this.lag.z; this.ahead.set(d(C.x, this.x), d(C.y, this.y), nextTo(C.z, this.z) - this.z);
      const f = this._a.set(0, 0, -1).applyQuaternion(q), u = this._b.set(0, 1, 0).applyQuaternion(q), r = this._c.crossVectors(f, u); this.h = Math.atan2(f.x, -f.z); this.p = Math.atan2(f.y, Math.hypot(f.x, f.z)); this.r = Math.atan2(r.y, u.y);
      const M = this.mirror; if (M && fresh) { const k = SF.ROT / (2 * P), c = (v) => (v < 0 ? v * k + SF.ROT : v * k); M.h = c(this.h); M.pi = c(this.p); M.r = c(this.r); }      // (the instruments read the attitude that is drawn)
      return this;
    }
  }
  SF.RenderPose = RenderPose;

  // SmoothCam: the rendered chase and cockpit cameras, updated every displayed frame. ORIGINAL 1995 (first): the distance and height of
  // the original's CAMERA_NORMAL (clip_size, zoom 1100, the engine zoom), only a hint of the ship's roll ("nice rolly
  // horizon"), eased so the nose leads the view; FOV opens with speed. Cockpit: CAMERA_INTERNAL, 1/16 cell above the
  // centre, full roll, with a little head inertia. shake(): trauma, decays in under a second.
  // With the smooth steering (led): the same places, led by the steering. Every part of it is exact for any length of a picture:
  //   lag    behind, the view comes after the ship: a share of its turn at once, the rest within `tau` seconds, so one sees the ship turn first
  //   aim    the view turns towards the aim of the mouse at once, by a share of the way; the nose comes after. The hand is answered in the next picture
  //   keys   the view is ahead of the ship in a turn by the keys, by most of what the ship still turns when the key is let go (seconds of its rate):
  //          the picture starts and stops with the key, not a moment later
  //   lift   near the ground the camera climbs round the ship, before it gets there and without a jump; the ship keeps its place in the picture
  //   eyes   the view goes to a target and stays with it while the ship flies on (sf_view.js says to what)
  const FEEL = {
    // tau, now: seconds of lag and the share that comes at once, for climb, turn, lean. hint: how much of the ship's lean the view takes
    behind: { tau: [0.11, 0.115, 0.15], now: [0.55, 0.42, 0.3], hint: 0.16, aim: 0.42, keys: 0.04, soft: 0.2, dist: 1, zoom: 0.16, surge: 0.10, high: 0.25, fov: 69, fast: 13, push: 4 },
    inside: { tau: [0, 0, 0.06], now: [1, 1, 0.4], hint: 1, aim: 0.36, keys: 0, soft: 0.2, dist: 0, zoom: 0, surge: 0, high: 0, fov: 74, fast: 12, push: 4 },
  };
  SF.CAM_FEEL = FEEL;
  const SEE = { v: 4.9, a: 40, k: 13 }, wrap = (a) => a - 2 * P * Math.floor((a + P) / (2 * P));      // the eyes that follow a target: radians a second, a second squared, 1 / s
  // how long the eyes take for a way of d radians: 0.37 s for 30 degrees, 0.51 for 90, 0.72 for half a turn (nearer than 3 degrees they are a little before that). v: how fast they go
  // there already (they stop in time, and do not go past it), or away from it (below 0: turning round takes a little longer)
  const WAY = (d, v) => { const T = Math.min(0.72, 0.30 + 0.134 * d); return v > 0 ? clamp(3 * d / v, 0.25, T) : Math.min(0.72, T * Math.min(1.4, 1 - 0.2 * v * T / Math.max(d, 0.2))); };
  // a number on its way to another one in T seconds, softly in and out (a cubic), from whatever speed it has; exact at every picture rate
  class Way {
    constructor() { this.set(0, 0); }
    set(x, v) { this.x = this.to = x; this.v = v; this.d = this.b = this.t = this.T = 0; return this; }
    go(to, T) { this.d = to - this.x; this.b = this.v; this.to = to; this.t = 0; this.T = T; return this; }
    step(dt) {
      if (this.t >= this.T) return; this.t += dt; const s = this.t / this.T, k = 1 - s; if (s >= 1) { this.x = this.to; this.v = 0; return; }
      this.x = this.to - this.d * (1 + 2 * s) * k * k + this.b * this.T * s * k * k; this.v = 6 * this.d * s * k / this.T + this.b * k * (1 - 3 * s);
    }
  }
  const REAR = { rest: 0.30, k: 12, wide: 6 };      // looking behind: how much of the turn is still seen after the cut (radians), how fast it ends (1 / s), a wider picture (degrees)
  const BETA = Math.atan(0.25), REACH = Math.hypot(1, 0.25);           // where the camera stands behind the ship: 1 back, 1/4 up

  // CALM HORIZON: the share of the lean that is taken out of the picture from inside, half up to 60 degrees, none upside down or near the vertical;
  // it changes slowly enough that a roll by hand looks like one
  const calmed = (r, p) => 0.5 * (1 - smooth((Math.abs(r) - 1.05) / 1.9)) * smooth((Math.cos(p) - 0.12) / 0.45);

  class SmoothCam {
    constructor() {
      const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
      this.q = Q(); this.t = Q(); this.fwd = V(); this.up = V(); this.right = V(); this.v = V(); this.m = new THREE.Matrix4(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.lq = Q(); this.sq = Q();
      this.size = 1; this.snap = true; this.zoom = 0; this.fov = 70; this.trauma = this.blow = 0; this.head = V(); this.lastQ = Q(); this.gy = 0;
      this.BASE = ((1100 * (((1 << 22) + RECORD_CLIP_SIZE) >> 12)) >> 10) * 4096 / P24 * SF.CELL;      // Draw_Frame.c: ~0.57 cells
      this.rho = V(); this.lead = V(); this.leadTo = V(); this.headTo = V(); this.headV = V(); this.look = { x: 0, y: 0, z: 0, w: 0 }; this.hand = { x: 0, y: 0 }; this.pad = null; this.lift = 0; this.liftV = 0; this.lastPos = V(); this.vel = V(); this.sp = 0; this.surge = 0; this.eye = null; this.eyes = 0; this.eyeQ = Q(); this.gaze = { id: null, gone: false, w: new Way(), a: new Way(), b: new Way(), h: 0, p: 0, vh: 0, vp: 0, th: 0, tp: 0, d: 0, hb: 0, turn: 0 }; this.freeView = false; this.was = null; this.quiet = false; this.low = 0; this.calm = 0.5; this.ref = -1; this.mel = V(); this.melV = V(); this.pq = Q(); this.g0 = V(); this.g1 = V(); this.L0 = this.L1 = 0;
    }
    reset() { this.snap = true; }
    shake(k) { this.trauma = Math.min(1, this.trauma + k); }
    // pose: RenderPose sample; pos: its scene position; o: { cockpit, thrust 0..1, speed cells / tick, lookX, lookY, time, ground(x, z) }
    update(cam, pose, pos, dt, o) {
      // (whoever is shot down in the cockpit sees his wreck from outside: from behind her, not from a place in the middle of her, where no direction leads away)
      if (pose.fresh && pose.steer) { const c = o.cockpit; if (pose.dead) o.cockpit = false; this.led(cam, pose, pos, dt, o); o.cockpit = c; } else this.plain(cam, pose, pos, dt, o);
      const F = this.fov + (this.rear ? REAR.wide : 0); if (Math.abs(cam.fov - F) > 0.003) { cam.fov = F; cam.updateProjectionMatrix(); }
      this.snap = false;
    }
    led(cam, pose, pos, dt, o) {
      const C = o.cockpit ? FEEL.inside : FEEL.behind, T = pose.steer, S = T.on ? T.d : null; this.freeView = !!(T.free && S); const snap = this.snap || this.was !== !!o.cockpit, V3 = this.v, near = (x, to, tau) => (snap ? to : to + (x - to) * E2(dt / tau)); this.was = !!o.cockpit;
      const f = this.fwd.set(0, 0, -1).applyQuaternion(pose.q), su = this.up.set(0, 1, 0).applyQuaternion(pose.q), t = this.t;
      this.zoom = near(this.zoom, o.thrust, 0.4); this.trauma = Math.max(0, this.trauma - dt * 1.6);
      if (snap) { this.lastPos.copy(pos); this.vel.set(0, 0, 0); this.sp = o.speed; this.surge = 0; } else if (dt > 0) { V3.subVectors(pos, this.lastPos); if (V3.length() < 40) this.vel.lerp(V3.divideScalar(dt), 1 - E2(dt / 0.08)); this.lastPos.copy(pos); }
      { const w = near(this.sp, o.speed, 0.3); if (dt > 0) this.surge = near(this.surge, clamp((w - this.sp) / dt * 2.2, -1, 1), 0.2); this.sp = w; }

      // where the view would look with no lag: along the nose; its up is the horizon's (upside down in a loop; in FREE flight the ship's own without its lean)
      if (o.cockpit) {
        // CALM HORIZON: the picture leans half as much as the ship, and in a hard turn on the side (CLASSIC, 80 degrees) hardly more than in a plain one, 32
        // degrees and not 54; near the vertical and upside down it leans as much as the ship
        // A roll by hand is a roll in the picture too: the calm goes for it and comes back after it. A ram that tips the ship over is not one
        t.copy(pose.q); const roll = S ? Math.abs(S.ov) * S.sp : 0; this.calm = near(this.calm, o.calm ? (0.5 + 0.12 * smooth((Math.abs(pose.r) - 0.9) / 0.6)) * (1 - smooth((roll - 0.9) / 1.2)) * (1 - smooth((Math.abs(pose.r) - 1.92) / 1.05)) : 0, 0.17);
        const lean = T.free && S ? S.L : pose.r * (1 - smooth((Math.abs(pose.r) - 1.7) / 1.1)) * smooth((Math.cos(pose.p) - 0.12) / 0.45); this.L1 = lean; if (this.calm > 1e-4) t.multiply(this.sq.setFromAxisAngle(V3.set(0, 0, 1), -lean * this.calm));
      } else {
        // (FREE: from the ship as it is drawn, not from the path: a ram that spins the ship puts the path anew with every tick)
        const g = !S ? null : this.freeView ? this.right.set(1, 0, 0).applyQuaternion(pose.q).multiplyScalar(Math.sin(S.L)).addScaledVector(su, Math.cos(S.L)) : T.level(S, this.right); if (g) this.g1.copy(g); else this.g1.set(0, 1, 0); if (g) { su.multiplyScalar(C.hint).addScaledVector(g, 1 - C.hint); }
        else { const vert = clamp((Math.abs(f.y) - 0.80) / 0.18, 0, 1), w = C.hint + (1 - C.hint) * vert * vert * (3 - 2 * vert); su.multiplyScalar(w); su.y += 1 - w; }
        if (su.lengthSq() < 1e-4) su.set(0, 1, 0).applyQuaternion(this.q); this.m.lookAt(V3.set(0, 0, 0), f, su.normalize()); t.setFromRotationMatrix(this.m);
      }
      // what is level may change in flight (the bay takes a ship out of FREE flight, another way to steer): m, what the old horizon would make of this very picture, melts softly
      { const ref = !S ? 3 : T.free ? 2 : T.easy ? 1 : 0, m = this.mel; if (snap) { m.set(0, 0, 0); this.melV.set(0, 0, 0); } else if (dt > 0) {
        if (ref !== this.ref) { if (o.cockpit) m.z += (this.L1 - this.L0) * this.calm; else { V3.set(0, 1, 0).applyQuaternion(pose.q).multiplyScalar(C.hint).addScaledVector(this.g0, 1 - C.hint); if (V3.lengthSq() > 1e-3) { this.m.lookAt(this.right.set(0, 0, 0), f, V3.normalize()); toTurn(this.lq.copy(t).invert().multiply(this.sq.setFromRotationMatrix(this.m)).multiply(fromTurn(m, this.pq)), m); } } }
        else if (m.lengthSq() > 1e-12) home(m, this.melV, 7, dt);
        if (m.lengthSq() > 1e-12) t.multiply(fromTurn(m, this.sq)); } this.ref = ref; this.g0.copy(this.g1); this.L0 = this.L1; }
      // the lag
      const rho = this.rho; if (snap || dt <= 0) { if (snap) rho.set(0, 0, 0); } else { toTurn(this.lq.copy(this.lastQ).invert().multiply(t), V3); const j = (i, n) => { const tau = C.tau[n]; if (!tau) { rho[i] = 0; return; } const e = E2(dt / tau); rho[i] = rho[i] * e - (1 - C.now[n]) * V3[i] / dt * tau * (1 - e); }; j('x', 0); j('y', 1); j('z', 2); }
      this.lastQ.copy(t);
      // towards the aim, and into a turn by the keys
      { let x = 0, y = 0; if (S && T.mouse) { V3.set(0, 0, 0); SF.aimVector(S.ah, S.ap, V3).applyQuaternion(this.lq.copy(t).invert()); x = clamp(Math.atan2(V3.y, Math.hypot(V3.x, V3.z)), -0.7, 0.7) * C.aim; y = -clamp(Math.atan2(V3.x, -V3.z), -0.7, 0.7) * C.aim; }
        const L = this.lead, to = this.leadTo, H = this.headTo, hx = S ? S.kb * C.keys : 0, hy = S ? -S.ka * C.keys : 0; if (snap) { L.set(x, y, 0); H.set(hx, hy, 0); this.headV.set(0, 0, 0); } else if (dt > 0) {
          if (S && T.mouse) { const tau = 0.03, e = E2(dt / tau), g = (i, v) => { const r = (v - to[i]) / dt * tau; L[i] = v - r + (L[i] - to[i] + r) * e; }; g('x', x); g('y', y); } else { const e = E2(dt / 0.12); L.x *= e; L.y *= e; }
          { const k = 2 / C.soft, e = E2(k * dt), W = this.headV, g = (i, v) => { const a = H[i] - v, b = W[i] + k * a; H[i] = v + (a + b * dt) * e; W[i] = (W[i] - k * b * dt) * e; }; g('x', hx); g('y', hy); } } to.set(x, y, 0); }
      const q = this.q.copy(t).multiply(fromTurn(rho, this.sq)).multiply(fromTurn(V3.addVectors(this.lead, this.headTo), this.sq));
      // looking round by hand, and the eyes on a target
      // (the pad's look comes 25 times a second, through this.pad: it is made smooth here)
      { const P = this.pad, px = P ? P.lookX || 0 : 0, py = P ? P.lookY || 0 : 0, l = this.look; if (snap) l.x = l.y = l.z = l.w = 0; else if (dt > 0) { const k = 16, e = E2(k * dt), j = (i, v, to) => { const x = l[i] - to, a = l[v] + k * x; l[i] = to + (x + a * dt) * e; l[v] = (l[v] - k * a * dt) * e; }; j('x', 'z', px); j('y', 'w', py); } const c = snap ? 1 : 1 - E2(dt / 0.022), H = this.hand; H.x += (o.lookX - px - H.x) * c; H.y += (o.lookY - py - H.y) * c; const lx = H.x + l.x, ly = H.y + l.y; if (Math.abs(lx) + Math.abs(ly) > 1e-6) q.multiply(this.sq.setFromEuler(this.e.set(ly, -lx, 0))); }
      this.see(cam, pos, dt, o, q, C, snap); const cut = this.behind(dt); if (this.rearA) q.multiply(this.sq.setFromAxisAngle(V3.set(0, 1, 0), this.rearA));

      if (o.cockpit) {
        // the head: pressed outwards by a turn, down by a pull, back by thrust
        const w = this.lq, g = this.head; void w; const rx = S ? S.wr : 0, ry = S ? S.wu : 0; g.x = near(g.x, clamp(-rx * 0.014, -0.03, 0.03), 0.16); g.y = near(g.y, clamp(-ry * 0.012, -0.02, 0.02), 0.16); g.z = near(g.z, this.zoom * 0.018 + this.surge * 0.012, 0.2);
        su.set(0, 1, 0).applyQuaternion(pose.q); cam.position.copy(pos).addScaledVector(su, SF.CELL / 16).add(V3.copy(g).applyQuaternion(pose.q)); this.low = 0;
      } else {
        const D = this.BASE * this.size * C.dist * (1 + C.zoom * this.zoom + C.surge * this.surge); this.over(cam, pos, dt, o, q, D, snap || cut);
      }
      cam.quaternion.copy(q); this.tremor(cam, dt, o);
      const want = C.fov + C.fast * smooth(o.speed / 0.85) + C.push * this.zoom * Math.min(1, o.speed / 0.3); this.fov = near(this.fov, want, 0.35);
    }
    // the camera behind the ship at the distance D, looking along q, never in the ground: it climbs round the ship, in time and softly
    over(cam, pos, dt, o, q, D, snap) {
      const f = this.fwd.set(0, 0, -1).applyQuaternion(q), u = this.up.set(0, 1, 0).applyQuaternion(q), at = (k) => { cam.position.copy(pos).addScaledVector(f, -D).addScaledVector(u, D * 0.25); void k; }; at();
      const c = cam.position, v = this.vel, G = o.ground, CLEAR = 0.85;
      // how far over the ship the camera must stand, now and in the next third of a second. The ship is over the ground then too: a dive that ends on it is no reason to climb
      let Y = G((c.x + pos.x) / 2, (c.z + pos.z) / 2) - pos.y; for (const s of [0, 0.05, 0.11, 0.19, 0.30]) Y = Math.max(Y, G(c.x + v.x * s, c.z + v.z * s) - (s ? Math.max(pos.y + v.y * s, G(pos.x + v.x * s, pos.z + v.z * s) + 0.5) : pos.y)); Y += CLEAR;
      const pitch = Math.asin(clamp(f.y, -1, 1)), want = u.y > 0.2 ? clamp(pitch - BETA + Math.asin(clamp(Y / (D * REACH), -1, 1)), 0, 1.3) : 0;
      if (snap) { this.lift = want; this.liftV = 0; } else if (dt > 0) { const k = want > this.lift ? 13 : 3.6, x = this.lift - want, j = this.liftV + k * x, e = E2(k * dt); this.lift = want + (x + j * dt) * e; this.liftV = (this.liftV - k * j * dt) * e; if (this.lift < 0) { this.lift = 0; this.liftV = 0; } }
      if (this.lift > 1e-5) { q.multiply(this.sq.setFromAxisAngle(this.v.set(1, 0, 0), -this.lift)); f.set(0, 0, -1).applyQuaternion(q); u.set(0, 1, 0).applyQuaternion(q); at(); }
      const g = G(c.x, c.z) + 0.3; if (c.y < g) c.y = g; this.low = clamp(1 - (pos.y - G(pos.x, pos.z)) / 7, 0, 1);
    }
    // the eyes: this.eye = { id, x, y, z } in the scene, or null (the page: eyeOf(pos, dt)). They turn like a head: heading and climb each for itself, so the horizon stays level
    // (FREE flight: in the axes of the view). The view is the ship's own, turned by w (0..1) of the way to the target, and by a and b, what the eyes are beside that when the goal changes
    // (another target, let go, looks again). All three go on one way (Way), so every change is one soft movement from where they are, any direction in 0.7 s by the shorter side.
    // Once there they follow the target never faster than SEE.v: one that rushes past does not whip the picture round, one that moves evenly stands still in the picture
    see(cam, pos, dt, o, q, C, snap) {
      const E = this.eyeOf ? this.eyeOf(pos, dt) : this.eye, S = this.gaze, W = S.w, A = S.a, B = S.b, free = this.freeView; if (snap) S.id = null; if (!E && S.id === null) { this.eyes = 0; return; }
      const f = this.fwd, hold = this.eyeQ.copy(q), n = Math.max(1, Math.ceil(dt / 0.005)), h = dt / n, TURN = 2 * P; let Hb = 0, Pb = 0, Lb = 0, H = 0, K = 0;
      if (!free) { f.set(0, 0, -1).applyQuaternion(q); const r = this.right.set(1, 0, 0).applyQuaternion(q), u = this.up.set(0, 1, 0).applyQuaternion(q); Hb = Math.atan2(f.x, -f.z); Pb = Math.atan2(f.y, Math.hypot(f.x, f.z)); Lb = Math.atan2(r.y, u.y); }
      if (E) {
        const up = free ? this.up.set(0, 1, 0).applyQuaternion(q) : this.up.set(0, 1, 0); f.set(E.x - pos.x, E.y - pos.y, E.z - pos.z).addScaledVector(up, o.cockpit ? -SF.CELL / 16 : -this.BASE * this.size * 0.25); if (free) f.applyQuaternion(this.lq.copy(q).invert());
        H = Math.atan2(f.x, -f.z); K = Math.atan2(f.y, Math.hypot(f.x, f.z));
        if (S.id === null) { S.h = H; S.p = K; S.vh = S.vp = 0; W.set(0, 0); A.set(0, 0); B.set(0, 0); S.d = wrap(H - Hb); S.hb = Hb; S.turn = 0; }
      }
      const other = E && S.id !== null && (S.id !== E.id || S.gone), first = E && S.id === null, off = !E && !S.gone;
      if (E && !first && !other && dt > 0) {      // the same target: after it
        const go = (v, to, i, j) => { const dv = clamp(v / dt, -SEE.v, SEE.v); for (let c = 1; c <= n; c++) { const e = wrap(to - v * (1 - c / n) - S[i]); S[j] = clamp(S[j] + clamp(SEE.k * SEE.k * e + 2 * SEE.k * (dv - S[j]), -SEE.a, SEE.a) * h, -SEE.v, SEE.v); S[i] = wrap(S[i] + S[j] * h); } };
        go(wrap(H - S.th), H, 'h', 'vh'); go(wrap(K - S.tp), K, 'p', 'vp');
      } else if (!E && dt > 0) { const e = E2(dt / 0.1); S.h = wrap(S.h + S.vh * 0.1 * (1 - e)); S.p += S.vp * 0.1 * (1 - e); S.vh *= e; S.vp *= e; }      // let go: the head swings out, it does not stop dead
      // d: from the ship's view to the target. On the way there and back the head stays on its side, however far the ship turns meanwhile: right behind, the other side is a full turn away
      { const d = wrap(S.h - Hb); S.d = W.x === 1 ? d : d + TURN * Math.round((S.d - d) / TURN); }
      // how fast the ship's own view goes round (radians a second; in FREE flight, in the axes of the view, what turns the other way is the target)
      if (dt > 0) { if (!free || E) S.turn += ((free ? -S.vh : clamp(wrap(Hb - S.hb) / dt, -4, 4)) - S.turn) * (1 - E2(dt / 0.08)); S.hb = Hb; }
      if (first) { const T = WAY(Math.hypot(S.d * Math.cos(Pb), K - Pb), 0); W.go(1, T); A.go(0, T); B.go(0, T); }
      else if (other || off) {      // x, y: where the eyes are beside the ship's view, vx, vy: how fast they go
        const w = W.x, c = Math.cos(Pb), y0 = S.p - Pb, x = S.d * w + A.x, y = y0 * w + B.x, vx = S.d * W.v + A.v + (other ? S.vh * w : 0), vy = y0 * W.v + B.v + (other ? S.vp * w : 0); let gx = 0, gy = 0, D = S.d, Y = y0, on = x;
        // to the other target by the shorter side from here, or home, to where the ship's nose will be then: she goes on turning
        if (other) { S.h = H; S.p = K; S.vh = S.vp = 0; Y = gy = K - Pb; const d = wrap(H - Hb); D = gx = d + TURN * Math.round((x + 0.12 * vx - d) / TURN); } else { gx = S.turn * 0.6; const k = TURN * Math.round((x + 0.12 * vx - gx) / TURN); D -= k; on -= k; }
        const dx = (gx - on) * c, dy = gy - y, far = Math.hypot(dx, dy), T = WAY(far, far > 1e-6 ? (vx * c * dx + vy * dy) / far : 0); S.d = D; A.set(on - D * w, vx - D * W.v).go(0, T); B.set(y - Y * w, vy - Y * W.v).go(0, T); W.go(other ? 1 : 0, T);
      }
      if (E) { S.th = H; S.tp = K; S.id = E.id; } S.gone = !E; if (dt > 0) { W.step(dt); A.step(dt); B.step(dt); } if (!E && W.t >= W.T) { S.id = null; this.eyes = 0; return; }
      const w = W.x; this.eyes = clamp(w, 0, 1); this.e.set(Pb + (S.p - Pb) * w + B.x, -(Hb + S.d * w + A.x), Lb * (1 - this.eyes)); if (free) q.copy(hold).multiply(this.sq.setFromEuler(this.e)); else q.setFromEuler(this.e);
    }
    // looking behind (this.back; the page: the key LOOK BEHIND): a cut, because half a turn in a quarter of a second is only a smear. The last bit of the
    // turn is still seen, so the eye knows which way it went; the way back the same. this.side: 1 over the left shoulder, -1 over the right
    behind(dt) {
      const on = !!this.back, cut = dt > 0 && on !== !!this.rear; if (cut) { this.rear = on; this.rest = REAR.rest; if (on) this.side = this.backSide || 1; } else if (dt > 0) this.rest = this.rest > 1e-4 ? this.rest * E2(REAR.k * dt) : 0;
      this.rearA = (this.side || 1) * (this.rear ? P - this.rest : this.rest || 0); return cut;
    }
    // a hit shakes the picture; close over the ground and at full thrust it lives, by a breath
    // (a blow swells within two pictures, so it is a shake and not a step)
    tremor(cam, dt, o) {
      const s = this.blow += (this.trauma * this.trauma * (o.cockpit && o.calm ? 0.45 : 1) - this.blow) * (1 - Math.exp(-dt / 0.022)), b = this.quiet ? 0 : (this.low * this.low * smooth(o.speed / 0.7) * 0.9 + this.zoom * smooth(o.speed / 0.9) * 0.45) * (o.cockpit ? 0.7 : 1), n = (a, c) => Math.sin(o.time * a + c) * 0.6 + Math.sin(o.time * a * 1.73 + c * 2.1) * 0.4;
      if (s > 1e-6) cam.quaternion.multiply(this.sq.setFromEuler(this.e.set(n(37, 1) * 0.030 * s, n(41, 2) * 0.030 * s, n(29, 3) * 0.045 * s)));
      if (b > 1e-4) cam.quaternion.multiply(this.sq.setFromEuler(this.e.set(n(43, 4) * 0.0011 * b, n(38, 5) * 0.0007 * b, n(26, 6) * 0.0010 * b)));
    }
    // ORIGINAL 1995's options: as it always was
    plain(cam, pose, pos, dt, o) {
      const f = this.fwd.set(0, 0, -1).applyQuaternion(pose.q), su = this.up.set(0, 1, 0).applyQuaternion(pose.q), k = (tau) => (this.snap ? 1 : 1 - Math.exp(-dt / tau));
      this.zoom += (o.thrust - this.zoom) * k(0.45); this.trauma = Math.max(0, this.trauma - dt * 1.5);
      if (o.cockpit) {
        this.q.copy(pose.q); if (o.calm) { const a = this.e.setFromQuaternion(pose.q, 'YXZ'), k = calmed(a.z, a.x); this.q.setFromEuler(this.e.set(a.x, a.y, a.z * (1 - k))); this.e.set(0, 0, 0); }
        // head inertia: the view trails quick turns by a few millimetres
        const rx = this.lq.copy(this.lastQ).invert().multiply(pose.q), g = this.head, tx = Math.max(-0.03, Math.min(0.03, rx.y * 1.4)), ty = Math.max(-0.02, Math.min(0.02, -rx.x * 1.2)); if (this.snap) g.set(0, 0, 0); g.x += (tx - g.x) * k(0.16); g.y += (ty - g.y) * k(0.16); g.z += (this.zoom * 0.018 - g.z) * k(0.2); this.lastQ.copy(pose.q);
        cam.position.copy(pos).addScaledVector(su, SF.CELL / 16).add(this.v.set(g.x, g.y, g.z).applyQuaternion(pose.q));
      } else {
        // up: the world's, with a hint of the ship's roll; near the vertical the ship's own, so loops do not spin the view
        const vert = Math.min(1, Math.max(0, (Math.abs(f.y) - 0.80) / 0.18)), w = 0.16 + 0.84 * vert * vert * (3 - 2 * vert); su.multiplyScalar(w); su.y += 1 - w; if (su.lengthSq() < 1e-4) su.set(0, 1, 0).applyQuaternion(this.q);
        this.m.lookAt(this.v.set(0, 0, 0), f, su.normalize()); this.t.setFromRotationMatrix(this.m); if (this.snap) this.q.copy(this.t); else this.q.slerp(this.t, k(0.095));
        const D = this.BASE * this.size * (1 + 0.16 * this.zoom); f.set(0, 0, -1).applyQuaternion(this.q); su.set(0, 1, 0).applyQuaternion(this.q);
        if (o.lookX || o.lookY) { this.sq.setFromEuler(this.e.set(o.lookY, -o.lookX, 0)); this.q0 = (this.q0 || new THREE.Quaternion()).copy(this.q).multiply(this.sq); f.set(0, 0, -1).applyQuaternion(this.q0); su.set(0, 1, 0).applyQuaternion(this.q0); }
        cam.position.copy(pos).addScaledVector(f, -D).addScaledVector(su, D * 0.25);
        const g = o.ground(cam.position.x, cam.position.z) + 0.75; this.gy = this.snap ? g : this.gy + (g - this.gy) * k(0.05); const lift = Math.max(g, this.gy) - cam.position.y; if (lift > 0) cam.position.y += lift;
      }
      cam.quaternion.copy(this.q); if (o.lookX || o.lookY) cam.quaternion.multiply(this.sq.setFromEuler(this.e.set(o.lookY, -o.lookX, 0)));
      if (this.trauma > 0.001) { const s = this.trauma * this.trauma * (o.cockpit && o.calm ? 0.45 : 1), n = (a, b) => Math.sin(o.time * a + b) * 0.6 + Math.sin(o.time * a * 1.73 + b * 2.1) * 0.4; cam.quaternion.multiply(this.sq.setFromEuler(this.e.set(n(37, 1) * 0.030 * s, n(41, 2) * 0.030 * s, n(29, 3) * 0.045 * s))); }
      const want = (o.cockpit ? 74 : 70) + 11 * this.zoom * Math.min(1, o.speed / 0.6) + Math.min(4, o.speed * 4); this.fov += (want - this.fov) * k(0.35);
      this.was = null; this.eyes = 0; this.gaze.id = null; this.rear = false; this.rest = 0;
    }
  }
  SF.SmoothCam = SmoothCam;

  // interpolate two poses (angles by shortest way)
  SF.lerpPose = function (a, b, t, out) {
    const d = (u, v) => SF.rotDelta((((v - u) % SF.ROT) + SF.ROT) % SF.ROT);
    out.x = SF.wrap(a.x + SF.wrapDelta(b.x - a.x) * t);
    out.y = SF.wrap(a.y + SF.wrapDelta(b.y - a.y) * t);
    out.z = a.z + (b.z - a.z) * t;
    out.h = a.h + d(a.h, b.h) * t; out.pi = a.pi + d(a.pi, b.pi) * t; out.r = a.r + d(a.r, b.r) * t;
    return out;
  };

  // apply a pose to a three.js camera / object. Heading h -> yaw -h, pitch -> x, roll -> z (order YXZ).
  // refX/refY: the render origin in map cells (positions are unwrapped next to it).
  SF.applyPose = function (obj, pose, refX, refY) {
    obj.position.set(SF.sx(SF.unwrapNear(pose.x, refX)), SF.sy(pose.z), SF.sz(SF.unwrapNear(pose.y, refY)));
    obj.rotation.order = 'YXZ';
    obj.rotation.set(SF.rotToRad(pose.pi), -SF.rotToRad(pose.h), SF.rotToRad(pose.r));
  };
})(typeof window !== 'undefined' ? window : globalThis);
