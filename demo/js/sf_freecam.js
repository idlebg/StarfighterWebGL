// sf_freecam.js — free-fly debug camera (M0). Position integrates on the 25 Hz tick and is interpolated for
// rendering; mouse look is applied per frame so it stays responsive. All of it is invented (not in the original).
(function (root) {
  'use strict';
  const SF = root.SF;

  class FreeCam {
    constructor(world) {
      this.world = world;
      this.x = 128; this.y = 128; this.z = 20;     // cells; x,y wrap 0..256, z = cells above floor (h = 17)
      this.px = this.x; this.py = this.y; this.pz = this.z;
      this.yaw = 0; this.pitch = -0.25;            // three yaw; 0 = facing -y (three -Z), the original's heading 0
      this.vx = 0; this.vy = 0; this.vz = 0;
      this.speed = 1.0;                            // cells per tick at full throttle (25 cells/s)
      this.lookSens = 0.0022;
    }
    placeAt(x, y, alt) {
      this.x = this.px = SF.wrap(x); this.y = this.py = SF.wrap(y);
      this.z = this.pz = this.world.space ? alt : this.groundZ(this.x, this.y) + alt;
      this.vx = this.vy = this.vz = 0;
    }
    groundZ(x, y) { return this.world.space ? -120 : Math.max(0, this.world.meshHeight(x, y)) / SF.STEPS_PER_CELL; }

    look(dx, dy) {
      this.yaw -= dx * this.lookSens;
      this.pitch = SF.clamp(this.pitch - dy * this.lookSens, -1.55, 1.55);
    }

    tick(input) {
      this.px = this.x; this.py = this.y; this.pz = this.z;
      const k = (c) => input.isDown(c);
      // arrow keys look as well (no pointer lock needed)
      const turn = 0.06;
      if (k('ArrowLeft')) this.yaw += turn;
      if (k('ArrowRight')) this.yaw -= turn;
      if (k('ArrowUp')) this.pitch = Math.min(1.55, this.pitch + turn * 0.7);
      if (k('ArrowDown')) this.pitch = Math.max(-1.55, this.pitch - turn * 0.7);
      const fwd = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0);
      const str = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0);
      const up = (k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0);
      const sp = this.speed * (k('ShiftLeft') || k('ShiftRight') ? 4 : 1);
      // view direction in map axes (three X = -x, Z = y; yaw is three's rotation.y = -heading)
      const cp = Math.cos(this.pitch), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      const fx = sy * cp, fy = -cy * cp, fz = Math.sin(this.pitch);
      const rx = -cy, ry = -sy;                       // right vector (horizontal)
      const tx = (fx * fwd + rx * str) * sp, ty = (fy * fwd + ry * str) * sp, tz = (fz * fwd + up) * sp;
      // invented: ease towards the target velocity
      this.vx += (tx - this.vx) * 0.35; this.vy += (ty - this.vy) * 0.35; this.vz += (tz - this.vz) * 0.35;
      this.x = SF.wrap(this.x + this.vx); this.y = SF.wrap(this.y + this.vy);
      this.z = SF.clamp(this.z + this.vz, this.groundZ(this.x, this.y) + 0.4, 160);
    }

    // interpolated render position in cells (x, y wrapped into 0..256 so the camera stays in tile 0)
    lerpPos(alpha, out) {
      out.x = SF.wrap(this.px + SF.wrapDelta(this.x - this.px) * alpha);
      out.y = SF.wrap(this.py + SF.wrapDelta(this.y - this.py) * alpha);
      out.z = this.pz + (this.z - this.pz) * alpha;
      return out;
    }
  }
  SF.FreeCam = FreeCam;
})(typeof window !== 'undefined' ? window : globalThis);
