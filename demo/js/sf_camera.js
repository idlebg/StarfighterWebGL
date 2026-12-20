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
    tick(ship, mode, space, mother) {
      const v = this.view, RL = SF.ROT_LIMIT;
      this.chase.space = !!space;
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
  // The simulation steps at 25 Hz and rounds its angles (a turning ship's heading moves by 0.23 .. 0.73 degrees a tick;
  // the original's camera is rounded to 1/1024 of a circle). RenderPose draws the ship on a quadratic B-spline through
  // the last three ticks (position, quaternion): no corners at the ticks, the rounding averages out, half a tick of delay.
  class RenderPose {
    constructor() {
      this.s = [0, 1, 2].map(() => ({ x: 0, y: 0, z: 0, q: new THREE.Quaternion() })); this.n = 0;
      this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this.x = 0; this.y = 0; this.z = 0; this.q = new THREE.Quaternion();
    }
    reset() { this.n = 0; }
    push(ship) {                                     // after every tick
      const S = this.s, t = S[0]; S[0] = S[1]; S[1] = S[2]; S[2] = t;
      t.x = ship.x; t.y = ship.y; t.z = ship.z; t.q.setFromEuler(this._e.set(SF.rotToRad(ship.y_rot), -SF.rotToRad(ship.x_rot), SF.rotToRad(ship.z_rot)));
      const far = (a, b) => Math.abs(SF.wrapDelta(a.x - b.x)) + Math.abs(SF.wrapDelta(a.y - b.y)) + Math.abs(a.z - b.z) > 3.5;
      if (!this.n || far(S[1], t)) for (const k of [0, 1]) { S[k].x = t.x; S[k].y = t.y; S[k].z = t.z; S[k].q.copy(t.q); }      // spawn, map change, scripted jump
      this.n = 1;
    }
    sample(a) {
      const [A, B, C] = this.s, u = 0.5 * (1 - a) * (1 - a), w = 0.5 * a * a, v = 1 - u - w, d = (i, j) => SF.wrapDelta(i - j), qa = A.q, qb = B.q, qc = C.q;
      this.x = SF.wrap(B.x + d(A.x, B.x) * u + d(C.x, B.x) * w); this.y = SF.wrap(B.y + d(A.y, B.y) * u + d(C.y, B.y) * w); this.z = A.z * u + B.z * v + C.z * w;
      const sa = qa.dot(qb) < 0 ? -u : u, sc = qc.dot(qb) < 0 ? -w : w;
      this.q.set(qa.x * sa + qb.x * v + qc.x * sc, qa.y * sa + qb.y * v + qc.y * sc, qa.z * sa + qb.z * v + qc.z * sc, qa.w * sa + qb.w * v + qc.w * sc).normalize();
      return this;
    }
  }
  SF.RenderPose = RenderPose;

  // SmoothCam: the rendered chase and cockpit cameras, updated every displayed frame. Chase: the distance and height of
  // the original's CAMERA_NORMAL (clip_size, zoom 1100, the engine zoom), only a hint of the ship's roll ("nice rolly
  // horizon"), eased so the nose leads the view; FOV opens with speed. Cockpit: CAMERA_INTERNAL, 1/16 cell above the
  // centre, full roll, with a little head inertia. shake(): trauma, decays in under a second.
  class SmoothCam {
    constructor() {
      const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
      this.q = Q(); this.t = Q(); this.fwd = V(); this.up = V(); this.right = V(); this.v = V(); this.m = new THREE.Matrix4(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.lq = Q(); this.sq = Q();
      this.size = 1; this.snap = true; this.zoom = 0; this.fov = 70; this.trauma = 0; this.head = V(); this.lastQ = Q(); this.gy = 0;
      this.BASE = ((1100 * (((1 << 22) + RECORD_CLIP_SIZE) >> 12)) >> 10) * 4096 / P24 * SF.CELL;      // Draw_Frame.c: ~0.57 cells
    }
    reset() { this.snap = true; }
    shake(k) { this.trauma = Math.min(1, this.trauma + k); }
    // pose: RenderPose sample; pos: its scene position; o: { cockpit, thrust 0..1, speed cells / tick, lookX, lookY, time, ground(x, z) }
    update(cam, pose, pos, dt, o) {
      const f = this.fwd.set(0, 0, -1).applyQuaternion(pose.q), su = this.up.set(0, 1, 0).applyQuaternion(pose.q), k = (tau) => (this.snap ? 1 : 1 - Math.exp(-dt / tau));
      this.zoom += (o.thrust - this.zoom) * k(0.45); this.trauma = Math.max(0, this.trauma - dt * 1.5);
      if (o.cockpit) {
        this.q.copy(pose.q);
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
      if (this.trauma > 0.001) { const s = this.trauma * this.trauma, n = (a, b) => Math.sin(o.time * a + b) * 0.6 + Math.sin(o.time * a * 1.73 + b * 2.1) * 0.4; cam.quaternion.multiply(this.sq.setFromEuler(this.e.set(n(37, 1) * 0.030 * s, n(41, 2) * 0.030 * s, n(29, 3) * 0.045 * s))); }
      const want = (o.cockpit ? 74 : 70) + 11 * this.zoom * Math.min(1, o.speed / 0.6) + Math.min(4, o.speed * 4); this.fov += (want - this.fov) * k(0.35);
      if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
      this.snap = false;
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
