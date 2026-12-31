// sf_scatter.js — what stands on the ground round the camera: trees, bushes, stones and the map's own trees (sf_flora.js), blades of grass (sf_grass.js, from HIGH on).
// invented, look only: nothing here collides, is in P_MAP or touches the simulation, and everything stays low. They are drawn right before the picture, when the camera is
// final (the part 'flora' below).
(function (root) {
  'use strict';
  const SF = root.SF;

  class Scatter {
    constructor(scene) {
      const v = () => ({ value: new THREE.Vector3(1, 1, 1) }); this.scene = scene; this.tint = { uSoilT: v(), uRockT: v() };
      this.flora = new SF.Flora(scene); this.flora.tint = this.tint; this.grass = null; this.meshes = [this.flora.group, this.flora.casters];
    }
    // the world is built: what grows here
    setWorld(world, look) { if (!this.grass) { this.grass = new SF.Grass(this.scene, this.flora.U, this.flora); this.meshes.push(this.grass.group); } this.flora.setWorld(world, look); this.grass.setWorld(world, look); }
    setLook(L) { const st = L.stone || [1, 1, 1]; this.tint.uSoilT.value.fromArray(L.soil); this.tint.uRockT.value.fromArray(L.rock).multiply(new THREE.Vector3().fromArray(st)); const w = SF.app && SF.app.world; if (w && w.height) this.setWorld(w, L); }   // per planet: lush 0 = no plants, stone tints the rocks
    update(show) { this.show = show; }
  }
  SF.Scatter = Scatter;
  SF.addPart({
    id: 'flora',
    boot(app) { const f = app.fx, was = f.spawnExplosion; f.spawnExplosion = function (x, y, z, s) { was.apply(this, arguments); const g = app.scatter.flora; if (g.world && y - g.world.meshHeight(-x / 8, z / 8) < 30) g.gust(x, z, 14 + 26 * Math.sqrt(s || 1), 1.5 * Math.min(1.4, 0.5 + (s || 1) * 0.6), 0.9 + 0.5 * (s || 1)); }; },
    frame(app, camera) { const s = app.scatter; if (!s || !s.grass) return; s.flora.update(camera, s.show); s.grass.update(camera, s.show, s.flora.frustum.setFromProjectionMatrix(s.flora._m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))); },
  });
})(window);
