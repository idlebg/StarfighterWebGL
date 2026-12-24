// sf_ship_garage.js — the page SHIP: the pilot's own ship stands on a turntable in a hangar and turns slowly. The part whose row one stands on comes round to the front, gets
// closer and lights up; by turns one sees it as it is and as it will be one level further (blue light: not yet his), and a weapon he has none of is shown the same way.
//   SF.garage.part                 the row of the page (sf_menu_ship.js sets it): laser shields engine control atg ata bomb beam multi mine ecm pods, or ''
//   SF.garage.show(app, camera, ship, dt, x, y)      once a frame while the page is open (sf_main.js, in place of its own showroom); it places ship and camera
//   SF.garage.perf                 the levels and stocks to draw (sf_ship_view.js), null while the page is shut
// The hall is built out of the kit when the page opens, in small steps; it hangs high over the land, where there is neither cloud nor hill, and shuts out the sun.
// Looks only: no simulation, no saved ship is written here. invented.
(function (root) {
  'use strict';
  const SF = root.SF, PI = Math.PI, METRE = 0.62, TOP = 1.05, HIGH = 620, RAD = PI / 180;      // METRE: one metre of the hall in model units of the ship; TOP: height of the turntable (metres)
  // part -> [where the ship turns to (degrees, 0 = nose away; null: it turns on), height of the eye (radians), how much closer, what is in the middle (model units), code of the light]
  const VIEW = {
    '': [null, 0.21, 1, [0, 0.1, -0.7], 0], laser: [146, 0.17, 1.34, [-2.0, -0.05, -1.2], 1], shields: [null, 0.24, 0.98, [0, 0.1, -0.7], 4], engine: [27, 0.17, 1.50, [0, 0.15, 1.4], 2], control: [40, 0.40, 1.22, [0.4, 0.2, 0.9], 3], atg: [118, 0.050, 1.80, [-2.0, -0.35, 0.5], 5], ata: [122, 0.070, 1.55, [-2.9, -0.25, 0.4], 5],
    bomb: [97, 0.045, 1.95, [0, -0.55, 0], 5], beam: [142, 0.045, 2.3, [0, -0.35, -2.0], 5], multi: [142, 0.055, 2.1, [-1.6, -0.25, 0], 5], mine: [16, 0.065, 2.3, [0, -0.25, 2.3], 5], ecm: [52, 0.42, 2.0, [0, 0.55, 0.5], 5], pods: [205, 0.25, 0.70, [0, 0.6, 0.4], 6],
  };
  const WEAPON = { atg: [1, 10], ata: [2, 10], bomb: [3, 5], beam: [4, 100], multi: [5, 12], mine: [6, 5], ecm: [7, 5] }, LEVEL = { laser: 1, engine: 1, control: 1, shields: 1 };
  const POD = [[-4.6, 3.1, 4.2], [4.6, 3.1, 4.2], [-6.3, 0.5, -3.6], [6.3, 0.5, -3.6]];      // (close by: the page has not more room)

  // ---- the hall. x right, y up, z towards the eye, the turntable at 0
  function* hall(k) {
    const lamp = (o) => Object.assign({ power: 0, radius: 1 }, o);
    k.with({ open: 0.16, age: 0.5, lit: 0.028 }, () => { k.on([0, 0, 0], '+y', () => { for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) { const x = -62 + i * 12, y = -36 + j * 12; k.mat('floor', 0.92 + 0.06 * ((i * 7 + j * 3) % 3)); k._q([x, y, 0], [x + 12, y, 0], [x + 12, y + 12, 0], [x, y + 12, 0]); } }); }); yield;
    k.with({ open: 0.2, age: 0.75, lit: 0.05 }, () => k.on([0, 0, 0], '+y', () => { k.lathe([[13.6, 0.03], [13.0, 0.03]], { seg: 56 }, 'line', 0.9); k.mat('line', 0.9); for (const [x0, y0, x1, y1] of [[-0.16, -30, 0.16, -13.6], [-62, -0.16, -13.6, 0.16], [13.6, -0.16, 46, 0.16]]) k._q([x0, y0, 0.03], [x1, y0, 0.03], [x1, y1, 0.03], [x0, y1, 0.03]); })); yield;
    // the wall behind: plates, girders with lamps, two gates, a gallery with the crew's windows
    for (let i = 0; i < 9; i++) { const x = -62 + i * 12; k.with({ open: 0.16, age: 0.45, lit: 0.03 }, () => k.on([x, 0, -22], '+z', () => { const gate = i === 3 || i === 6; k.panels(0.5, 0, 11, 25, { size: 4.2, mix: { vent: 0.10, hatch: 0.10, bay: 0.06 }, holes: gate ? [[0.5, 0, 10.5, 9.5]] : [] }); })); yield; }
    for (let i = 0; i <= 9; i++) k.with({ open: 0.26, age: 0.4, lit: 0.07 }, () => { const x = -62 + i * 12; k.slab(x - 0.55, 0, -22.2, x + 0.55, 25, -20.8, 0.10, 'hull2', 0.8); k.slab(x - 0.9, 0, -22.2, x + 0.9, 0.7, -20.3, 0.06, 'dark'); if (i % 2) k.on([x, 0, -20.8], '+z', () => k.strip(0, 9.5, 0.34, 12, 'light', lamp())); }); yield;
    k.with({ open: 0.24, age: 0.4, lit: 0.09 }, () => { k.on([-20, 0, -22], '+z', () => k.gate(0, 0, 10, 9, { mat: 'line' }).number(0, 12.2, 2.2, '02', { plate: null })); k.on([16, 0, -22], '+z', () => k.gate(0, 0, 10, 9, { mat: 'line', open: 0.34, light: 'light' }).number(0, 12.2, 2.2, '03', { plate: null })); }); yield;
    k.with({ open: 0.3, age: 0.35, lit: 0.12 }, () => { k.slab(-62, 14.0, -22, 46, 14.35, -18.6, 0.05, 'deck'); k.rail([[-62, 14.35, -18.7], [46, 14.35, -18.7]]); k.on([0, 14.35, -22], '+z', () => k.windows(-6, 2.6, 5, { w: 4.2, h: 2.6, gap: 0.7, light: 'light' })); }); yield;
    k.with({ open: 0.3, age: 0.4, lit: 0.06 }, () => { k.pipe([[-62, 11.4, -21.2], [-27, 11.4, -21.2], [-27, 0.4, -21.2]], 0.32); k.pipe([[24.5, 0.4, -21.2], [24.5, 12.4, -21.2], [46, 12.4, -21.2]], 0.36, { mat: 'line' }); k.pipe([[25.6, 0.4, -21.2], [25.6, 11.4, -21.2], [46, 11.4, -21.2]], 0.24); k.cables([-9, 11.6, -21.5], [9, 11.6, -21.5], 5, 0.5); k.on([6, 0, -22], '+z', () => k.ladder(0, 0, 14.3).door(-7, 0, 1.3, 2.3)); }); yield;
    // under the roof: girders with rows of lamps
    for (const z of [-15, -4]) { k.with({ open: 0.3, age: 0.4, lit: 0.05 }, () => { k.truss([-62, 21.5, z], [46, 21.5, z], 1.8); for (let x = -50; x <= 40; x += 15) { k.slab(x - 3.2, 19.9, z - 0.7, x + 3.2, 20.3, z + 0.7, 0.05, 'dark'); k.on([x, 19.9, z], '-y', () => { k.mat('light', 1); k._q([-3.0, -0.5, 0.02], [3.0, -0.5, 0.02], [3.0, 0.5, 0.02], [-3.0, 0.5, 0.02]); }); } }); yield; }
    k.with({ open: 0.2, age: 0.5, lit: 0.02 }, () => { k.mat('hull2', 0.45); k.on([0, 25, 0], '-y', () => k._q([-62, -23, 0], [46, -23, 0], [46, 40, 0], [-62, 40, 0])); for (const [x, f] of [[-62, '+x'], [46, '-x']]) k.on([x, 0, 0], f, () => k._q([-40, 0, 0], [40, 0, 0], [40, 25, 0], [-40, 25, 0])); }); yield;
    // what stands about: weapons on their carts, an engine on a stand, chests, a tractor, the crew
    k.with({ open: 0.55, age: 0.5, lit: 0.10 }, () => { k.at(17.5, 0, -11.5, -0.5, () => { k.crate(0, 0, 0, 2.2).crate(2.6, 0, 0.3, 1.6).crate(0.2, 1.77, 0, 1.4).barrel(-2.0, 0, 0.6).barrel(-2.7, 0, 0.1).barrel(-2.3, 0, -0.7); }); k.tug(-15.5, 0, -11.0, { yaw: 0.7 }); }); yield;
    k.with({ open: 0.6, age: 0.4, lit: 0.10 }, () => { k.at(-19.5, 0, -7, 0.9, () => { k.slab(-1.2, 0.55, -2.6, 1.2, 0.75, 2.6, 0.04, 'line'); for (const x of [-1, 1]) for (const z of [-1.9, 1.9]) k.on([x * 1.0, 0.34, z], x > 0 ? '+x' : '-x', () => k.lathe([[0, 0], [0.34, 0], [0.34, 0.2], [0, 0.2]], { seg: 12 }, 'rubber')); for (const x of [-0.55, 0.55]) { k.tube([x, 1.05, 2.1], [x, 1.05, -1.6], 0.26, 0.26, 14, 'hull'); k.tube([x, 1.05, -1.6], [x, 1.05, -2.3], 0.26, 0.06, 14, 'red'); k.tube([x, 1.05, 1.0], [x, 1.05, 0.7], 0.27, 0.27, 14, 'line'); } }); }); yield;
    k.with({ open: 0.6, age: 0.4, lit: 0.10 }, () => k.at(24, 0, -4.5, 0.4, () => { for (const z of [-1.4, 1.4]) { k.slab(-1.1, 0, z - 0.12, 1.1, 0.16, z + 0.12, 0.02, 'line'); for (const x of [-0.9, 0.9]) k.tube([x, 0.1, z], [x * 0.55, 1.1, z], 0.07, 0.07, 6, 'iron'); } k.tube([0, 1.8, 2.4], [0, 1.8, -1.7], 0.92, 0.86, 22, 'heat'); k.tube([0, 1.8, -1.7], [0, 1.8, -2.6], 0.86, 0.60, 22, 'iron'); k.on([0, 1.8, 2.4], '+z', () => k.fan(0, 0, 0.8)); })); yield;
    k.with({ open: 0.8, age: 0.2, lit: 0.12 }, () => { k.person(-12.6, 0, -8.6, { suit: 'line', yaw: 0.9 }); k.person(-13.6, 0, -7.6, { suit: 'hull', yaw: 1.9 }); k.person(14.4, 0, -7.4, { suit: 'line', yaw: -0.8 }); k.person(20.6, 0, -3.4, { suit: 'line', yaw: 1.7 }); k.person(2.6, 14.35, -20.2, { suit: 'hull', yaw: 0.1 }); }); yield;
    // two lamps on tripods
    k.with({ open: 0.8, age: 0.3, lit: 0.08 }, () => { for (const s of [-1, 1]) k.at(s * 15.8, 0, 5.5, -s * 1.15, () => { for (let i = 0; i < 3; i++) { const a = i * 2.094; k.tube([0, 2.6, 0], [Math.sin(a) * 1.0, 0, Math.cos(a) * 1.0], 0.045, 0.045, 6, 'iron'); } k.tube([0, 2.5, 0], [0, 4.6, 0], 0.05, 0.05, 7, 'steel'); k.at(0, 4.9, 0, PI, () => { k.slab(-0.85, -0.45, -0.20, 0.85, 0.45, 0.12, 0.04, 'dark'); k.on([0, 0, -0.20], '-z', () => { k.mat('light', 1); k._q([-0.75, -0.36, 0.01], [0.75, -0.36, 0.01], [0.75, 0.36, 0.01], [-0.75, 0.36, 0.01]); }); }); }); });
    return k.mb;
  }
  // a flat ring seen from z: the picture of its material lies straight on it (a lathe would bend it round the middle)
  function flat(k, r1, r0, z, n, m, shade) {
    k.mat(m, shade); const mb = k.mb, T = k.T, i0 = mb.verts.length / 16; for (let i = 0; i <= n; i++) { const a = i / n * 2 * PI; for (const r of [r0, r1]) { const x = Math.cos(a) * r, y = Math.sin(a) * r; mb._addVertex(x, y, z, 0, 0, 1, x / T[0], y / T[1]); } }
    for (let i = 0; i < n; i++) { const q = i0 + i * 2; mb.indices.push(q, q + 1, q + 3); if (r0 > 1e-4) mb.indices.push(q, q + 3, q + 2); } mb._ext((n + 1) * 2, null);
  }
  // the turntable turns with the ship
  function* table(k) {
    k.with({ open: 0.8, age: 0.45, lit: 0.05 }, () => k.on([0, 0, 0], '+y', () => {
      const S = { seg: 72 }; k.lathe([[11.4, 0], [11.4, 0.22], [11.0, 0.46]], S, 'dark'); k.lathe([[11.0, 0.46], [10.9, TOP - 0.12]], S, 'hull2'); k.lathe([[10.9, TOP - 0.12], [10.7, TOP]], S, 'steel', 0.9); k.lathe([[10.7, TOP], [9.7, TOP]], S, 'stripe'); flat(k, 9.7, 6.3, TOP, 72, 'deck'); flat(k, 6.3, 5.5, TOP, 72, 'line', 0.95); flat(k, 5.5, 0, TOP, 72, 'deck', 0.92);
      k.mat('line', 0.95); for (const [x, y] of [[1.9, 0.62], [0.62, 1.9]]) k._q([-x, -y, TOP + 0.01], [x, -y, TOP + 0.01], [x, y, TOP + 0.01], [-x, y, TOP + 0.01]); for (let i = 0; i < 24; i++) { const a = i / 24 * 2 * PI; k.mb.lamp = SF.lamp('chase', i / 8); k.mb.push().translate(Math.cos(a) * 10.2, Math.sin(a) * 10.2, TOP); k.lathe([[0.17, 0], [0.14, 0.05], [0, 0.07]], { seg: 10 }, 'light'); k.mb.pop(); } k.mb.lamp = 0;
    })); return k.mb;
  }

  const ease = (v, w, k) => v + (w - v) * k, turnTo = (a, b) => ((b - a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI;
  const G = SF.garage = {
    sets: { hall, table }, views: VIEW, part: '', perf: null, on: false, next: false, t: 0, a: 205 * RAD, el: 0.21, zoom: 1, look: [0, 0.1, -0.7], lit: 0, built: -1,
    // a ship of the menu (sf_hangar.js) as it is drawn now: with the next level, or with a weapon it does not have yet
    fit(app) {
      const f = app.front, S = f && f.h && f.h.ship ? f.h.ship().ship : null; if (!S) return null; const P = SF.hangar.perf(S), k = this.part, W = WEAPON[k]; this.now = LEVEL[k] ? (k === 'laser' ? P.weapons[0] : P[k]) : W ? P.weapons[W[0]] : k === 'pods' ? S.pods : 0; this.pods = S.pods; this.more = LEVEL[k] ? this.now < 7 : W || k === 'pods' ? !this.now : false;
      this.next = this.more && (this.t % 4.4) > 2.2; if (this.next) { if (k === 'laser') P.weapons[0]++; else if (LEVEL[k]) P[k]++; else if (W) P.weapons[W[0]] = W[1]; else this.pods = 4; } return P;
    },
    build(quality) {
      const lod = quality > 1 ? 0 : quality ? 1 : 2, W = SF.workshop, M = SF.SHIP_MODEL_SCALE() * METRE; if (this.built === lod) return; if (this.group) this.drop(); this.built = lod; this.group = new THREE.Group(); this.group.name = 'garage'; this.turn = new THREE.Group(); this.group.add(this.turn); SF.gfx.scene.add(this.group);
      const o = { emissive: [1.05, 1.03, 1.0] }, mats = this.mats || (this.mats = [SF.gfx.modelMaterial(o), SF.gfx.modelMaterial(Object.assign({ transparent: true }, o))]), put = (to) => (mb) => { const g = mb.toGeometry(M); if (this.built !== lod) return; for (const [q, m] of [[g.opaque, mats[0]], [g.translucent, mats[1]]]) if (q) { const h = new THREE.Mesh(q, m); h.frustumCulled = false; h.matrixAutoUpdate = true; if (m === mats[1]) h.renderOrder = 1; SF.gfx.castShadow(h); to.add(h); } };
      const kit = (seed) => SF.atLevel(lod, () => SF.kit(new SF.MeshBuilder(), { look: { base: 'friend', line: [0.88, 0.36, 0.07] }, seed, age: 0.4 })); W.add('garage:table' + lod, table(kit(3)), put(this.turn), true); W.add('garage:hall' + lod, hall(kit(11)), put(this.group));
      // the sun stays outside
      const hood = new THREE.Mesh(new THREE.BoxGeometry(112 * M, 27 * M, 84 * M), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); hood.position.set(-8 * M, 13.3 * M, 18 * M); hood.layers.set(1); hood.frustumCulled = false; this.group.add(hood);
      // the pods beside it
      const pm = SF.shipSkin.material(SF.gfx.modelMaterial({ emissive: [1.15, 1.05, 0.95] }), true); this.podMesh = new THREE.InstancedMesh(SF.shipParts.geometry('pod', lod ? 1 : 0), pm, 4); this.podMesh.frustumCulled = false; this.podMesh.count = 0; pm.uniforms.uShipPick = { value: new THREE.Vector4(0, 0, 0, 0) }; this.podMat = pm; this.group.add(this.podMesh);
    },
    drop() { SF.gfx.scene.remove(this.group); this.group.traverse((o) => { if (o.isMesh && o !== this.podMesh) o.geometry.dispose(); }); this.podMat.dispose(); this.group = null; this.built = -1; },
    show(app, cam, sm, dt, x, y) {
      const C = SF.CELL, s = sm.userData.scale, M = s * METRE, Q = SF.gfx.quality.models || 0, V = VIEW[this.part] || VIEW[''], calm = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches; if (!this.on) { this.on = true; this.t = 0; this.lit = 0; this.a = 205 * RAD; } this.build(Q); if (SF.workshop.has('garage:hall' + this.built) || SF.workshop.has('garage:table' + this.built)) SF.workshop.run(7);
      this.t += dt; if (this.part !== this.was) { this.was = this.part; this.t = 0; } this.perf = this.fit(app); const k = 1 - Math.exp(-dt * 2.6);
      if (V[0] === null) this.a += calm ? 0 : dt * 0.32; else this.a += turnTo(this.a, V[0] * RAD + (calm ? 0 : 0.16 * Math.sin(this.t * 0.55))) * k; this.el = ease(this.el, V[1], k); this.zoom = ease(this.zoom, V[2], k); this.look = this.look.map((v, i) => ease(v, V[3][i], k)); this.lit = Math.min(1, this.lit + dt / 0.6);
      const X = SF.sx(x), Z = SF.sz(y), Y = HIGH, ship = Y + TOP * M + SF.shipParts.DECK * s, e = this._e || (this._e = new THREE.Euler()), v = this._v || (this._v = new THREE.Vector3()); sm.position.set(X, ship, Z); sm.quaternion.setFromEuler(e.set(0, this.a, 0)); const G_ = this.group; G_.visible = true; G_.position.set(X, Y, Z); this.turn.rotation.y = this.a;
      if (cam.fov !== 34) { cam.fov = 34; cam.updateProjectionMatrix(); }
      // the free part of the page: from the box of the ship to the right edge of the window
      const w = root.innerWidth, h = root.innerHeight, box = document.querySelector('.sf-shipview'), b = box ? box.getBoundingClientRect() : null, T = Math.tan(cam.fov * PI / 360), left = b && b.width ? b.left : w * 0.55, right = b && b.width ? Math.min(w, b.right + (w - b.right) * 0.85) : w, top = b && b.height ? b.top : 0, low = b && b.height ? b.bottom : h, nx = (left + right) / w - 1, ny = 1 - (top + low) / h;
      const D = Math.max(10.6 * s / ((right - left) / w * 2 * T * w / h), 5.4 * s / ((low - top) / h * 2 * T)) / this.zoom, L = v.set(...this.look).multiplyScalar(s).applyQuaternion(sm.quaternion).add(sm.position), lx = L.x, ly = L.y, lz = L.z, el = this.el + (V[0] === null && !calm ? 0.05 * Math.sin(this.t * 0.31) : 0);
      cam.position.set(lx, Math.max(ly + Math.sin(el) * D, Y + 0.6 * M), lz + Math.cos(el) * D); cam.up.set(0, 1, 0); cam.lookAt(lx, ly, lz); cam.quaternion.multiply((this._q || (this._q = new THREE.Quaternion())).setFromUnitVectors(v.set(nx * T * w / h, ny * T, -1).normalize(), this._f || (this._f = new THREE.Vector3(0, 0, -1)))); cam.updateMatrixWorld();
      // the lamps of the hall
      const P = SF.gfx.lights, m = (a, q, c) => [X + a * M, Y + q * M, Z + c * M], put = (p, r, c, pw) => P && P.put && P.put(p[0], p[1], p[2], r * M, c[0], c[1], c[2], pw * this.lit); put(m(-15.2, 5.0, 5.2), 34, [1.0, 0.93, 0.82], 2.6); put(m(15.2, 5.0, 5.2), 34, [0.80, 0.90, 1.0], 2.0); put(m(2, 17, -6), 40, [1.0, 0.98, 0.94], 2.4); put(m(-14, 9.5, -19.5), 24, [0.85, 0.93, 1.0], 0.8); put(m(10, 9.5, -19.5), 24, [0.85, 0.93, 1.0], 0.8); put(m(16, 3, -20), 18, [1.0, 0.62, 0.28], 1.2);
      this.pick(V, sm); this.caption();
    },
    // which part of the ship is lit: uShipPick = code, how bright, is it only shown (0..1), the band of light that runs along
    pick(V, sm) {
      const U = SF.shipSkin.U.uShipPick.value, on = this.part && V[4] ? 1 : 0, beat = 0.55 + 0.45 * Math.cos(Math.min(this.t % (this.more ? 2.2 : 4.4), 2.2) / 2.2 * PI); U.set(V[4] < 5 ? V[4] : 0, on * (0.30 + 0.70 * beat) * Math.min(1, this.t / 0.25), this.next ? 1 : 0, (this.t % 2.2) / 2.2);
      const st = SF.shipView.stores; if (st) for (const k in st.mesh) st.pick(k, V[4] === 5 && (k === this.part || (k === 'tip' && this.part === 'multi')) ? 5 : 0);
      const pm = this.podMesh, s = sm.userData.scale, n = this.part === 'pods' ? this.pods : 0; pm.count = n; const q = this._pq || (this._pq = new THREE.Quaternion()), M4 = this._m4 || (this._m4 = new THREE.Matrix4()), p = this._pp || (this._pp = new THREE.Vector3()), one = this._one || (this._one = new THREE.Vector3(1, 1, 1));
      for (let i = 0; i < n; i++) { p.set(POD[i][0], POD[i][1] + 0.18 * Math.sin(this.t * 1.7 + i * 1.9), POD[i][2]).multiplyScalar(s).applyQuaternion(sm.quaternion); p.y += sm.position.y - HIGH; pm.setMatrixAt(i, M4.compose(p, q.copy(sm.quaternion), one)); } pm.instanceMatrix.needsUpdate = n > 0; if (n) { this.podMat.uniforms.uShipPick.value.set(5, U.y, U.z, U.w); }
    },
    caption() {
      const e = document.getElementById('sf-shipcap'); if (!e) return; const k = this.part, t = !k || !VIEW[k] ? '' : LEVEL[k] ? (this.next ? 'NEXT: LEVEL ' + (this.now + 1) : 'NOW: LEVEL ' + this.now) : this.next ? 'NOT YET ON BOARD: THIS IS HOW IT LOOKS' : this.now ? '' : 'NONE ON BOARD'; if (e.textContent !== t) e.textContent = t; const c = 'sf-shipcap' + (this.next ? ' sf-next' : ''); if (e.className !== c) e.className = c;
    },
    hide() { if (!this.on) return; this.on = false; this.perf = null; this.was = null; if (this.group) this.group.visible = false; SF.shipSkin.U.uShipPick.value.set(0, 0, 0, 0); const st = SF.shipView.stores; if (st) for (const k in st.mesh) st.pick(k, 0); },
  };
})(window);
