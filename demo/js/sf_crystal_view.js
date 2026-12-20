// sf_crystal_view.js — draws the bonus crystals and supply parachutes of sf_crystals.js. Positions, spin and
// lifetime are the sim's (interpolated between ticks). Sizes come from the original crystal records (ships table
// entries (BONUS << 4) + n in SF_Resources/Graphics: half extents 0.25 x 0.25 x z cells); the 8 distinct shapes and
// colours are invented (the original draws its own polygon shapes): red tetrahedron, green cube, yellow
// octahedron, blue dodecahedron, magenta icosahedron, cyan hexagonal prism, orange pyramid, dark spiky star.
(function (root) {
  'use strict';
  const SF = root.SF;
  const P24 = 16777216, MAX = 64, RL = (1 << 20) - 1;
  // invented colours (sRGB) + emissive glow, index = rack id 1..8
  SF.CRYSTAL_COLOURS = [null, '#ff3b3b', '#3bff6a', '#ffe23b', '#3b7bff', '#ff3bf0', '#3bf6ff', '#ff9a2b', '#1f6b3a'];

  function star() {
    // stella octangula: two interpenetrating tetrahedra (non-indexed so flat shading works)
    const t = new THREE.TetrahedronGeometry(1, 0), a = t.index ? t.toNonIndexed() : t, b = a.clone();   // r158 polyhedra are already non-indexed
    b.rotateY(Math.PI / 2); b.rotateX(Math.PI / 2);
    const pa = a.getAttribute('position').array, pb = b.getAttribute('position').array;
    const pos = new Float32Array(pa.length + pb.length); pos.set(pa, 0); pos.set(pb, pa.length);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals();
    return g;
  }

  // gem: flat facets that mirror the sky, a bright heart, facets flashing as it turns (polish run, T-025)
  const GEM_VS = /* glsl */`varying vec3 vWorldPos, vLocal, vN; void main() { mat4 m = modelMatrix * instanceMatrix; vec4 p = m * vec4(position, 1.0); vWorldPos = p.xyz; vN = mat3(m) * normal; vLocal = position; gl_Position = projectionMatrix * viewMatrix * p; }`;
  const GEM_FS = /* glsl */`
    varying vec3 vWorldPos, vLocal, vN; uniform vec3 uCol;
    void main() {
      vec3 N = normalize(vN), V = normalize(uCamPos - vWorldPos); if (dot(N, V) < 0.0) N = -N;
      float nv = dot(N, V), f = 0.06 + 0.94 * pow(1.0 - nv, 4.0); vec3 R = reflect(-V, N); R.y = abs(R.y);
      float heart = exp(-dot(vLocal, vLocal) * 0.9) * nv, flash = pow(max(dot(R, uSun1Dir), 0.0), 60.0) + 0.5 * pow(abs(sin(dot(N, vec3(7.1, 5.3, 9.7)) * 3.0 + uTime * 2.4)), 24.0);
      vec3 c = uCol * (0.35 + 1.15 * heart + 0.55 * nv) + mix(uCol, vec3(1.0), 0.45) * skyBase(R) * f * 1.6 + mix(uCol, vec3(1.0), 0.6) * flash * 2.6;
      gl_FragColor = vec4(applyAtmosphereFog(c, vWorldPos), 1.0);
    }`;

  const MATS = [];                                 // shared by every map (no shader recompiles)
  class CrystalView {
    constructor(scene, gfx) {
      this.scene = scene;
      const geos = [null,
        new THREE.TetrahedronGeometry(1, 0), new THREE.BoxGeometry(1.3, 1.3, 1.3), new THREE.OctahedronGeometry(1, 0),
        new THREE.DodecahedronGeometry(1, 0), new THREE.IcosahedronGeometry(1, 0), new THREE.CylinderGeometry(0.75, 0.75, 1.6, 6),
        new THREE.ConeGeometry(0.95, 1.6, 4), star()].map((g) => { if (!g) return g; const f = g.index ? g.toNonIndexed() : g; f.computeVertexNormals(); return f; });   // flat facets
      this.meshes = [null]; this.rgb = [null];
      // per type scale (scene units): x/y half extent 0.25 cell, z half extent from the record, x 8 units a cell
      this.scale = [null];
      for (let t = 1; t <= 8; t++) {
        const rec = gfx && gfx.ships[String(48 + t - 1)];
        const hx = rec ? rec.size[0] / P24 : 0.25, hz = rec ? rec.size[2] / P24 : 0.4;
        this.scale.push([Math.max(1.2, hx * SF.CELL * 1.1), Math.max(1.2, Math.min(hz, 0.7) * SF.CELL * 1.1)]);
        const col = new THREE.Color(SF.CRYSTAL_COLOURS[t]); if (t === 8) col.setRGB(0.10, 0.55, 0.20);   // the dark star still has to read at dusk
        this.rgb.push([col.r, col.g, col.b]);
        const mat = MATS[t] || (MATS[t] = new THREE.ShaderMaterial({ uniforms: SF.gfx.sharedUniforms({ uCol: { value: new THREE.Vector3(col.r, col.g, col.b) } }), vertexShader: GEM_VS, fragmentShader: SF.gfx.GLSL_COMMON + GEM_FS }));
        const m = new THREE.InstancedMesh(geos[t], mat, MAX);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false;
        scene.add(m); this.meshes.push(m);
      }
      // parachute: canopy + crate (invented)
      const mb = new SF.MeshBuilder();
      mb.setMaterial(0.95, 0.55, 0.2, 1, 0.25, 0.7, 0, 0);
      mb.push().translate(0, 9, 0).scale(1, 0.55, 1).addSphere(5, 5, 10).pop();
      mb.setMaterial(0.85, 0.85, 0.8, 1, 0, 0.6, 0, 0);
      for (const [x, z] of [[-3.5, -3.5], [3.5, -3.5], [3.5, 3.5], [-3.5, 3.5]]) mb.push().translate(x * 0.5, 5.5, z * 0.5).addBox(0.15, 6, 0.15).pop();
      mb.setMaterial(0.45, 0.36, 0.22, 1, 0.1, 0.8, 0, 0);
      mb.push().translate(0, 1.6, 0).addBox(3.2, 3.2, 3.2).pop();
      mb.setMaterial(1.0, 0.85, 0.2, 1, 2.0, 0.3, 0, 0);
      mb.push().translate(0, 3.35, 0).addBox(1.0, 0.25, 1.0).pop();
      this.chute = new THREE.InstancedMesh(mb.toGeometry(1).opaque, MATS[0] || (MATS[0] = SF.gfx.modelMaterial()), 8);
      this.chute.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.chute.count = 0; this.chute.frustumCulled = false;
      SF.gfx.castShadow(this.chute);
      scene.add(this.chute);
      this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
      this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
      this._n = new Int32Array(9);
    }
    _pos(o, a, refX, refY, out) {
      const ix = (o.px + ((o.x - o.px) | 0) * a) / P24, iy = (o.py + ((o.y - o.py) | 0) * a) / P24, iz = (o.pz + (o.z - o.pz) * a) / P24;
      return out.set(SF.sx(SF.unwrapNear(ix, refX)), SF.sy(iz), SF.sz(SF.unwrapNear(iy, refY)));
    }
    update(ships, alpha, refX, refY, time, fx) {
      const n = this._n; n.fill(0);
      let nc = 0;
      for (const o of ships.items) {
        if (!o.alive) continue;
        const a = o.born ? 0 : alpha;
        if (o.kind === 'bonus') {
          const t = (o.ctype & 7) + 1, mesh = this.meshes[t];
          if (n[t] >= MAX) continue;
          this._pos(o, a, refX, refY, this._p);
          // spin: x_rot around the vertical axis (even types one way, odd the other), plus a slow invented tumble
          const yaw = SF.rotToRad((o.pxr + SF.rotDelta((o.xr - o.pxr) & RL) * a) & RL);
          this._q.setFromEuler(this._e.set(0.35 * Math.sin(time * 1.7 + t), yaw, 0));
          const sc = this.scale[t], fade = o.shields < 16 ? Math.max(0.15, o.shields / 16) : 1;   // invented fade-out
          this._p.y += sc[1] * 0.5;
          this._m.compose(this._p, this._q, this._s.set(sc[0] * fade, sc[1] * fade, sc[0] * fade));
          mesh.setMatrixAt(n[t]++, this._m);
          if (fx) {                                    // halo, a light on the ground, a few sparkles
            const c = this.rgb[t], p = this._p, k = fade * (0.85 + 0.15 * Math.sin(time * 5 + p.x));
            fx.add(p.x, p.y, p.z, { s0: sc[0] * 6.5, life: 1e-4, c: [c[0] * 1.5 * k, c[1] * 1.5 * k, c[2] * 1.5 * k], type: 2, seed: 0 }); fx.glow(p.x, p.y, p.z, 20, c[0] + 0.05, c[1] + 0.05, c[2] + 0.05, 0.9 * k);
            if (Math.random() < 0.10) fx.add(p.x + (Math.random() - 0.5) * 3, p.y + (Math.random() - 0.5) * 3, p.z + (Math.random() - 0.5) * 3, { v: [0, 1.2, 0], s0: 0.9, s1: 0.2, life: 0.6, c: [c[0] * 4 + 0.6, c[1] * 4 + 0.6, c[2] * 4 + 0.6], type: 3 });
          }
        } else if (o.kind === 'parachute' && nc < 8) {
          this._pos(o, a, refX, refY, this._p);
          this._q.setFromEuler(this._e.set(0, SF.rotToRad(o.xr), 0));
          this._m.compose(this._p, this._q, this._s.set(1, 1, 1));
          this.chute.setMatrixAt(nc++, this._m);
        }
      }
      for (let t = 1; t <= 8; t++) { const m = this.meshes[t]; m.count = n[t]; m.instanceMatrix.needsUpdate = true; }
      this.chute.count = nc; this.chute.instanceMatrix.needsUpdate = true;
    }
    hideAll(v) { for (let t = 1; t <= 8; t++) this.meshes[t].visible = v; this.chute.visible = v; }
    dispose() {
      for (let t = 1; t <= 8; t++) { const m = this.meshes[t]; this.scene.remove(m); m.geometry.dispose(); m.dispose(); }
      this.scene.remove(this.chute); this.chute.geometry.dispose(); this.chute.dispose();
    }
  }
  SF.CrystalView = CrystalView;
})(window);
