// sf_weapon_view.js — draws the M5 weapon entries of the ships list (sf_weapons.js Arsenal): ATG / ATA missiles,
// SAMs, mega bombs, mines and wing pods. Positions and orientations are the sim's (interpolated between ticks); the
// looks are invented (the original plots its own models from the ships records 96..101): the Antigravity missile
// for missiles (white: the player's, red-tipped dark: SAMs), a finned black bomb, a spiked mine, and a small copy of
// the fighter for the pods. Sizes follow the records (missile 0.47 cells long, pod like a small fighter).
(function (root) {
  'use strict';
  const SF = root.SF;
  const P24 = 16777216, MAX = 64;

  function instanced(geo, mat, n, scene) {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false;
    SF.gfx.castShadow(m);
    scene.add(m);
    return m;
  }

  class WeaponView {
    constructor(scene) {
      this.scene = scene;
      const missile = SF.shipModels.buildMissileMesh().toGeometry(1).opaque;
      this.missile = instanced(missile, SF.gfx.modelMaterial(), MAX, scene);
      // SAM: same body, a fatter olive body with a red nose and two sets of fins (invented)
      const ms = new SF.MeshBuilder();
      ms.setMaterial(0.24, 0.26, 0.20, 1, 0, 0.5, 0, 3); ms.push().addCylinder(0.36, 0.36, 3.0, 12, 'Z').pop();
      ms.setMaterial(0.62, 0.10, 0.08, 1, 0, 0.45, 0, 0); ms.push().translate(0, 0, -1.95).addCylinder(0.02, 0.36, 0.9, 12, 'Z').pop(); ms.push().translate(0, 0, -0.6).addCylinder(0.37, 0.37, 0.16, 12, 'Z').pop();
      ms.setMaterial(0.30, 0.31, 0.30, 1, 0, 0.5, 0, 3); for (const z of [-0.2, 1.2]) { const w = z > 0 ? 1.9 : 1.3; ms.push().translate(0, 0, z).addBox(w, 0.07, 0.55).pop(); ms.push().translate(0, 0, z).addBox(0.07, w, 0.55).pop(); }
      this.sam = instanced(ms.toGeometry(1).opaque, SF.gfx.modelMaterial(), MAX, scene);
      this._a = new THREE.Vector3();
      // mega bomb: fat finned body (invented)
      const mb = new SF.MeshBuilder();
      mb.setMaterial(0.12, 0.12, 0.13, 1, 0, 0.45, 0.4, 0);
      mb.push().addCylinder(0.62, 0.62, 2.4, 12, 'Z').pop();
      mb.push().translate(0, 0, -1.2).addSphere(0.62, 8, 10).pop();
      mb.setMaterial(0.95, 0.75, 0.15, 1, 0.4, 0.4, 0, 0);
      mb.push().translate(0, 0, 0.2).addCylinder(0.64, 0.64, 0.18, 12, 'Z').pop();
      mb.setMaterial(0.2, 0.2, 0.22, 1, 0, 0.5, 0.3, 0);
      mb.push().translate(0, 0, 1.35).addBox(1.7, 0.08, 0.6).pop();
      mb.push().translate(0, 0, 1.35).addBox(0.08, 1.7, 0.6).pop();
      this.bomb = instanced(mb.toGeometry(1).opaque, SF.gfx.modelMaterial(), 16, scene);
      // mine: a ball with spikes, glowing core (invented)
      const mm = new SF.MeshBuilder();
      mm.setMaterial(0.25, 0.22, 0.2, 1, 0, 0.6, 0.5, 0);
      mm.push().addSphere(0.7, 8, 10).pop();
      mm.setMaterial(1.0, 0.25, 0.1, 1, 2.2, 0.3, 0, 0);
      for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        mm.push().translate(x * 0.85, y * 0.85, z * 0.85).addBox(0.22, 0.22, 0.22).pop();
      }
      this.mine = instanced(mm.toGeometry(1).opaque, SF.gfx.modelMaterial(), 32, scene);
      // wing pod: the fighter at half size (invented)
      const pod = SF.shipModels.buildFighterMesh().toGeometry(SF.SHIP_MODEL_SCALE() * 0.55);
      this.pod = instanced(pod.opaque, SF.gfx.modelMaterial(), 4, scene);
      this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
      this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
    }
    update(ships, alpha, refX, refY, time, fx) {
      const n = { missile: 0, sam: 0, bomb: 0, mine: 0, pod: 0 }, m = this._m, p = this._p, WT = SF.WEAPON_TYPE;
      for (const e of ships.items) {
        if (!e.alive || (e.kind !== 'weapon' && e.kind !== 'pod')) continue;
        const a = e.born ? 0 : alpha;
        const ix = (e.px + ((e.x - e.px) | 0) * a) / P24, iy = (e.py + ((e.y - e.py) | 0) * a) / P24, iz = (e.pz + (e.z - e.pz) * a) / P24;
        p.set(SF.sx(SF.unwrapNear(ix, refX)), SF.sy(iz), SF.sz(SF.unwrapNear(iy, refY)));
        // heading h -> yaw -h, pitch -> x, roll -> z (as SF.applyPose)
        this._q.setFromEuler(this._e.set(SF.rotToRad(e.yr), -SF.rotToRad(e.xr), SF.rotToRad(e.zr)));
        let mesh, k, s = 1.15;
        switch (e.type) {
          case WT.SAM_TO_AIR: mesh = this.sam; k = 'sam'; break;
          case WT.MEGA_BOMB: mesh = this.bomb; k = 'bomb'; s = 1.1; break;
          case WT.MINE: mesh = this.mine; k = 'mine'; s = 1.0 + 0.08 * Math.sin(time * 9); break;
          case WT.WING_POD: mesh = this.pod; k = 'pod'; s = this.podScale || 1; break;
          default: mesh = this.missile; k = 'missile';
        }
        if (n[k] >= mesh.instanceMatrix.count) continue;
        m.compose(p, this._q, this._s.set(s, s, s));
        mesh.setMatrixAt(n[k]++, m);
        if (!fx) continue;
        const b = (d) => this._a.set(0, 0, d * s).applyMatrix4(m);           // point on the long axis, tail = +Z
        if (k === 'missile' || k === 'sam') {
          const q = b(1.4), x = q.x, y = q.y, z = q.z, r = b(k === 'sam' ? 5.2 : 4.2); fx.spawnBeam(x, y, z, r.x, r.y, r.z, k === 'sam' ? 1.25 : 0.95, 1.0, 0.42, 0.10, 1e-4, 1.1, 3);
          fx.glow(x, y, z, 24, 1.0, 0.5, 0.18, 1.5); if (Math.random() < 0.8) fx.spawnTrail(r.x, r.y, r.z, k === 'sam' ? 1.25 : 0.9);
        } else if (k === 'mine') { const g = Math.pow(0.5 + 0.5 * Math.sin(time * 9 + e.x), 4); fx.add(p.x, p.y, p.z, { s0: 4 + 3 * g, life: 1e-4, c: [2.2 * g + 0.3, 0.18 * g, 0.06 * g], type: 2, seed: 0 }); fx.glow(p.x, p.y, p.z, 22, 1, 0.12, 0.05, 1.4 * g); }
        else if (k === 'bomb') { const g = Math.sin(time * 22) > 0.3 ? 1 : 0.15; fx.add(p.x, p.y, p.z, { s0: 4.5, life: 1e-4, c: [1.5 * g, 0.7 * g, 0.1], type: 2, seed: 0 }); if (Math.random() < 0.5) fx.spawnTrail(p.x, p.y, p.z, 0.8); }
        else if (k === 'pod') { const h = SF.SHIP_MODEL_SCALE() * 0.55; for (const i of [-1.18, 1.18]) { const q = this._a.set(i * h, 0.06 * h, 2.9 * h).applyMatrix4(m), x = q.x, y = q.y, z = q.z, r = this._a.set(i * h, 0.06 * h, 7.5 * h).applyMatrix4(m); fx.spawnBeam(x, y, z, r.x, r.y, r.z, 1.35 * h * s, 0.35, 0.65, 1.0, 1e-4, 1.0, 3); } }
      }
      for (const k of Object.keys(n)) { const mesh = this[k]; mesh.count = n[k]; mesh.instanceMatrix.needsUpdate = true; }
    }
    set visible(v) { for (const k of ['missile', 'sam', 'bomb', 'mine', 'pod']) this[k].visible = v; }
    dispose() {
      for (const k of ['missile', 'sam', 'bomb', 'mine', 'pod']) {
        const mesh = this[k]; this.scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose();
      }
    }
  }
  SF.WeaponView = WeaponView;
})(window);
