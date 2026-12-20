// sf_debris_view.js — draws the destruction sim entities (sf_destruction.js): debris bits (Bit_Control.c) and flying
// explosion sections (Explosion.c). Their positions and rotations are the sim's (interpolated between ticks); the
// look is invented (the original plots polygons from the model data): bits are broken slabs sized by bit type, sections
// are burning pieces of facade over the section's collision boxes (the part of the building that flies off).
(function (root) {
  'use strict';
  const SF = root.SF;
  const P24 = 16777216, MAX_BITS = 64, MAX_BOXES = 256;
  const RL = (1 << 20) - 1;

  class DebrisView {
    constructor(scene) {
      this.scene = scene;
      const shard = SF.buildingModels.DEBRIS_SHARD().toGeometry(1).opaque;
      this.bitMesh = new THREE.InstancedMesh(shard, SF.gfx.modelMaterial({ damage: 0.45 }), MAX_BITS);
      this.bitMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.bitMesh.count = 0; this.bitMesh.frustumCulled = false;
      SF.gfx.castShadow(this.bitMesh);
      const mb = new SF.MeshBuilder();
      mb.setMaterial(0.50, 0.49, 0.47, 1, 0, 0.85, 0, 1);
      mb.push().addBox(1, 1, 1).pop();
      this.boxMesh = new THREE.InstancedMesh(mb.toGeometry(1).opaque, SF.gfx.modelMaterial({ damage: 0.55 }), MAX_BOXES);
      this.boxMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.boxMesh.count = 0; this.boxMesh.frustumCulled = false;
      SF.gfx.castShadow(this.boxMesh);
      scene.add(this.bitMesh); scene.add(this.boxMesh);
      this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
      this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
      this._ax = new THREE.Vector3(); this._ay = new THREE.Vector3(); this._az = new THREE.Vector3();
      this._n = [0, 0, 0]; this.fires = [];
    }
    // fixed-point position, interpolated, unwrapped next to (refX, refY) -> scene
    _scene(px, py, pz, x, y, z, a, refX, refY, out) {
      const ix = (px + ((x - px) | 0) * a) / P24, iy = (py + ((y - py) | 0) * a) / P24, iz = (pz + (z - pz) * a) / P24;
      out.set(SF.sx(SF.unwrapNear(ix, refX)), SF.sy(iz), SF.sz(SF.unwrapNear(iy, refY)));
      return out;
    }
    // map-space vector (original units) rotated by (xr, yr, zr) -> scene vector per cell
    _axis(x, y, z, xr, yr, zr, out) {
      const n = SF.rotateNode(x, y, z, xr, yr, zr, this._n);
      return out.set(-n[0] / P24 * SF.CELL, n[2] / P24 * SF.CELL, n[1] / P24 * SF.CELL);
    }
    update(destr, alpha, refX, refY) {
      const m = this._m, p = this._p;
      let nb = 0;
      if (destr) for (const b of destr.bits) {
        if (nb >= MAX_BITS) break;
        const a = b.born ? 0 : alpha;
        this._scene(b.px, b.py, b.pz, b.x, b.y, b.z, a, refX, refY, p);
        this._q.setFromEuler(this._e.set(SF.rotToRad(b.yr), SF.rotToRad(b.xr), SF.rotToRad(b.zr)));
        const s = 0.3 + 0.08 * b.type;                       // invented: shard size by bit type 0..15
        m.compose(p, this._q, this._s.set(s, s, s));
        this.bitMesh.setMatrixAt(nb++, m);
      }
      this.bitMesh.count = nb; this.bitMesh.instanceMatrix.needsUpdate = true;
      let nx = 0; this.fires.length = 0;                       // centres of the burning pieces, for the FX trails
      if (destr) for (const sec of destr.ships.items) {
        if (!sec.alive || (sec.kind !== 'section' && sec.kind !== 'shipSection')) continue;
        // static sections: the building's record; ship sections (M5, the player's death): the ships record
        const r = sec.kind === 'section' ? destr.rec(sec.gtype) : sec.rec, boxes = (r && r.boxes) || [];
        const a = sec.born ? 0 : alpha, xr = sec.xr || 0;
        // rotation about the group centre (goto point); xr is 0 for static sections, the ship's heading for ship ones
        const yr = (sec.pyr + SF.rotDelta((sec.yr - sec.pyr) & RL) * a) & RL, zr = (sec.pzr + SF.rotDelta((sec.zr - sec.pzr) & RL) * a) & RL;
        this._scene(sec.pgx, sec.pgy, sec.pgz, sec.gx, sec.gy, sec.gz, a, refX, refY, p);   // goto = group centre
        for (const b of boxes) {
          if ((sec.groupMask & (1 << b[2])) !== 0) continue;
          if (nx >= MAX_BOXES) break;
          const sx = Math.abs(b[7] - b[4]) / P24, sy = Math.abs(b[8] - b[5]) / P24, sz = Math.abs(b[9] - b[6]) / P24;
          const cx = ((b[4] + b[7]) >> 1) + sec.ax, cy = ((b[5] + b[8]) >> 1) + sec.ay, cz = ((b[6] + b[9]) >> 1) + sec.az;
          this._axis(P24, 0, 0, xr, yr, zr, this._ax).multiplyScalar(sx);
          this._axis(0, P24, 0, xr, yr, zr, this._ay).multiplyScalar(sy);
          this._axis(0, 0, P24, xr, yr, zr, this._az).multiplyScalar(sz);
          m.makeBasis(this._ax, this._ay, this._az);
          const c = SF.rotateNode(cx, cy, cz, xr, yr, zr, this._n);
          m.setPosition(p.x - c[0] / P24 * SF.CELL, p.y + c[2] / P24 * SF.CELL, p.z + c[1] / P24 * SF.CELL);
          this.boxMesh.setMatrixAt(nx++, m); this.fires.push(m.elements[12], m.elements[13], m.elements[14], Math.max(sx, sy, sz) * SF.CELL);
        }
      }
      this.boxMesh.count = nx; this.boxMesh.instanceMatrix.needsUpdate = true;
    }
    set visible(v) { this.bitMesh.visible = v; this.boxMesh.visible = v; }
    dispose() {
      for (const mesh of [this.bitMesh, this.boxMesh]) { this.scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); }
    }
  }
  SF.DebrisView = DebrisView;
})(window);
