// sf_bigship_view.js — draws the big ships of mission mode (sf_mission.js entries of kind 'big'): the mothership and
// any other big ship of a mission. Positions and orientations are the sim's, interpolated between ticks. The look is
// invented; like the buildings, every model is built on the original's decoded collision boxes of its ships record
// (demo/data/graphics_<SET>.js ships[type].boxes): what you see is what a laser hits, and the mothership's docking
// bay (the box of type 1) is the hollow you fly into.
//
// Frames. Collision boxes are in the ship's box frame (Collision.s big_ship_collision_check: x and y reversed
// against the model frame of the fire / thruster points, which rotate_node_from_c turns). Box frame (bx, by, bz) in
// cells -> this file's kit coordinates (x = -bx, y = by, z = bz) -> three.js local (bx, bz, by) * 8: +Z is the
// ship's rear, -Z its nose, as the fighter. A model-frame point (lx, ly, lz) is box-frame (-lx, -ly, lz).
(function (root) {
  'use strict';
  const SF = root.SF;
  const P24 = 16777216;
  const { K, P, M, mat, box, bar, tube, ball, ring, New } = SF.modelKit;

  // hull palette (invented): pale plated hull, dark trim, the academy's orange bands
  Object.assign(M, {
    msHull: [0.62, 0.64, 0.66, 1, 0, 0.42, 0, 3], msHullD: [0.30, 0.32, 0.35, 1, 0, 0.5, 0, 3], msDeck: [0.20, 0.21, 0.23, 1, 0, 0.65, 0, 5],
    msBand: [0.86, 0.42, 0.10, 1, 0, 0.5, 0, 3], msDark: [0.09, 0.10, 0.12, 1, 0, 0.5, 0, 3], msGlow: [0.35, 0.75, 1.0, 1, 3.2, 0.2, 0, 0],
    msWin: [1.0, 0.86, 0.55, 1, 1.9, 0.3, 0, 0], msGuide: [0.25, 1.0, 0.45, 1, 2.6, 0.3, 0, 0], msHaz: [0.92, 0.74, 0.10, 1, 0.25, 0.5, 0, 0],
    msBay: [0.34, 0.36, 0.40, 1, 0, 0.6, 0, 5],
  });
  // a box with all six faces (the kit's leaves out the underside of anything that starts at the ground)
  function sbox(mb, m, x0, y0, z0, x1, y1, z1, t, ty) {
    box(mb, m, x0, y0, z0, x1, y1, z1, t, ty);
    if (!(z0 > 0.02)) { mat(mb, m); mb.addOrientedQuad(P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), [0, -1, 0], (x1 - x0) / 3, (y1 - y0) / 3); }
    return mb;
  }
  const cells = (b) => ({ x0: Math.min(-b[4], -b[7]) / P24, x1: Math.max(-b[4], -b[7]) / P24, y0: Math.min(b[5], b[8]) / P24, y1: Math.max(b[5], b[8]) / P24,
    z0: Math.min(b[6], b[9]) / P24, z1: Math.max(b[6], b[9]) / P24 });

  // ---- any big ship: its boxes as plated hull blocks (the docking-bay box is air)
  function buildHull(rec, pick) {
    const mb = New();
    for (const b of (rec && rec.boxes) || []) {
      if (b[0] === 1) continue;                         // the docking bay: hollow
      const c = cells(b), w = c.x1 - c.x0, d = c.y1 - c.y0, h = c.z1 - c.z0;
      if (w < 0.02 || d < 0.02 || h < 0.02) continue;
      const m = pick ? pick(c, b) : (b[1] % 3 === 0 ? 'msHullD' : 'msHull');
      sbox(mb, m, c.x0, c.y0, c.z0, c.x1, c.y1, c.z1, Math.min(0.05, w * 0.06, d * 0.06));
    }
    return mb;
  }

  // ---- 33, the mothership (9.2 cells long, 6 wide): two engine pods on stub wings, a hull with the docking
  // tunnel open to the rear (x ±0.5, z 0..0.5, 4.7 cells deep), a dorsal fin that carries the bridge, a long nose
  function buildMothership(rec) {
    const tunnel = (c) => Math.abs(c.x0) <= 1.01 && Math.abs(c.x1) <= 1.01 && c.y0 > -3 && c.z1 <= 0.76 && c.z0 >= -0.26;
    const mb = buildHull(rec, (c) => (tunnel(c) ? 'msBay' : Math.abs(c.x0 + c.x1) > 3 ? 'msHull' : c.z0 > 0.7 ? 'msHullD' : 'msHull'));
    // engine pods (x ±2..3, y -3..2): orange bands, intakes at the front, nozzles at the rear (thrusters at ±2.5, 2, 0.25)
    for (const s of [-1, 1]) {
      const x = 2.5 * s;
      sbox(mb, 'msBand', x - 0.515, -1.2, -0.262, x + 0.515, -0.9, 0.762); sbox(mb, 'msBand', x - 0.515, 0.9, -0.262, x + 0.515, 1.2, 0.762);
      sbox(mb, 'msDark', x - 0.36, -3.04, -0.02, x + 0.36, -2.98, 0.52);                      // intake
      tube(mb, 'msHullD', [x, 1.98, 0.25], [x, 2.42, 0.25], 0.44, 0.36, 16); tube(mb, 'msDark', [x, 2.38, 0.25], [x, 2.44, 0.25], 0.33, 0.33, 16);
      tube(mb, 'msGlow', [x, 2.40, 0.25], [x, 2.445, 0.25], 0.27, 0.27, 16);
      // gun blisters on the pods (laser points at ±2.5, 2, 0.75) and running lights
      ball(mb, 'msHullD', x, 1.75, 0.76, 0.16, 6, 10); tube(mb, 'msDark', [x, 1.75, 0.80], [x, 2.05, 0.82], 0.035, 0.03, 6);
      sbox(mb, s < 0 ? 'lampR' : 'msGuide', x + 0.5 * s, -0.2, 0.2, x + 0.53 * s, 0.2, 0.3);
      // stub wing bands and underside ribs
      sbox(mb, 'msHullD', 1.02 * s < 0 ? -1.98 : 1.02, -1.5, -0.01, 1.02 * s < 0 ? -1.02 : 1.98, -1.3, 0.51);
    }
    // the docking tunnel: a deck with guide lights, a lit ceiling strip, the end wall, a hazard frame round the mouth
    sbox(mb, 'msDeck', -0.5, -2.0, 0.0, 0.5, 2.0, 0.012);
    for (let y = -1.75; y <= 1.9; y += 0.5) for (const s of [-1, 1]) sbox(mb, 'msGuide', 0.42 * s - 0.03, y - 0.05, 0.012, 0.42 * s + 0.03, y + 0.05, 0.03);
    for (let y = -1.6; y <= 1.7; y += 0.8) sbox(mb, 'lampW', -0.10, y - 0.22, 0.485, 0.10, y + 0.22, 0.499);
    sbox(mb, 'msHullD', -0.5, -2.03, 0.0, 0.5, -1.99, 0.5); sbox(mb, 'lampC', -0.22, -1.99, 0.18, 0.22, -1.975, 0.32);
    for (const s of [-1, 1]) { sbox(mb, 'msHaz', 0.5 * s - 0.045, 2.0, 0.0, 0.5 * s + 0.045, 2.03, 0.5); sbox(mb, 'lampA', 0.62 * s - 0.03, 2.0, 0.2, 0.62 * s + 0.03, 2.02, 0.3); }
    sbox(mb, 'msHaz', -0.545, 2.0, 0.5, 0.545, 2.03, 0.56); sbox(mb, 'msHaz', -0.545, 2.0, -0.06, 0.545, 2.03, 0.0);
    // the dorsal fin: steps up to the rear, the bridge on top (x ±0.5, y -1..2, z 1.75..2.25) with lit windows
    sbox(mb, 'msWin', -0.515, -0.8, 1.94, 0.515, 1.8, 2.06); sbox(mb, 'msWin', -0.4, -1.015, 1.94, 0.4, -0.99, 2.06); sbox(mb, 'msWin', -0.4, 1.99, 1.94, 0.4, 2.015, 2.06);
    sbox(mb, 'msBand', -0.265, -1.6, 0.9, 0.265, -1.3, 1.1);
    tube(mb, 'msHullD', [0, 0.3, 2.25], [0, 0.3, 3.0], 0.05, 0.02, 6); sbox(mb, 'lampR', -0.03, 0.27, 3.0, 0.03, 0.33, 3.06);
    ring(mb, 'msHullD', 0, 1.2, 2.42, 0.22, 0.02, 14); tube(mb, 'msHullD', [0, 1.2, 2.25], [0, 1.2, 2.42], 0.03, 0.03, 6);
    ball(mb, 'msHullD', 0, 1.9, 2.3, 0.14, 6, 10); tube(mb, 'msDark', [0, 1.9, 2.32], [0, 2.25, 2.34], 0.035, 0.03, 6);         // the tail gun (0, 2, 2.24)
    // the nose: collar, head with a sensor band, the boom with its missile tube (launch point 5.5 ahead)
    sbox(mb, 'msBand', -0.635, -3.1, -0.135, 0.635, -2.9, 0.635);
    sbox(mb, 'msWin', -0.765, -4.7, 0.42, 0.765, -4.3, 0.52); sbox(mb, 'msDark', -0.5, -5.02, 0.1, 0.5, -4.99, 0.6);
    tube(mb, 'msHullD', [0, -6.46, 0.25], [0, -6.6, 0.25], 0.12, 0.05, 8); sbox(mb, 'lampR', -0.04, -6.64, 0.21, 0.04, -6.6, 0.29);
    return mb;
  }
  SF.buildMothership = buildMothership;

  class BigShipView {
    constructor(scene) {
      this.scene = scene; this.items = new Map();       // entry -> { group }
      this._q0 = new THREE.Quaternion(); this._q1 = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
      this._a = new THREE.Vector3(); this._b = new THREE.Vector3();
    }
    _make(e) {
      const mb = e.type === SF.MOTHER_SHIP ? buildMothership(e.rec) : buildHull(e.rec);
      const group = SF.gfx.buildModel(mb, 0.5, { emissive: [1.1, 1.05, 0.95] });      // 16 kit units per cell -> 8 scene units
      SF.gfx.castShadow(group);
      group.traverse((o) => { o.frustumCulled = false; });
      this.scene.add(group);
      return { group };
    }
    // the rendered pose of a big ship (scene position + quaternion), also for the docked camera: out { pos, q }
    pose(e, alpha, refX, refY, out) {
      const a = e.born ? 0 : alpha;
      const ix = (e.px + ((e.x - e.px) | 0) * a) / P24, iy = (e.py + ((e.y - e.py) | 0) * a) / P24, iz = (e.pz + (e.z - e.pz) * a) / P24;
      out.pos.set(SF.sx(SF.unwrapNear(ix, refX)), SF.sy(iz), SF.sz(SF.unwrapNear(iy, refY)));
      this._q0.setFromEuler(this._e.set(SF.rotToRad(e.pyr), -SF.rotToRad(e.pxr), SF.rotToRad(e.pzr)));
      this._q1.setFromEuler(this._e.set(SF.rotToRad(e.yr), -SF.rotToRad(e.xr), SF.rotToRad(e.zr)));
      out.q.copy(this._q0).slerp(this._q1, a);
      return out;
    }
    // ships: SF.ShipList; fx: SF.FX or null (map open: no particles)
    update(ships, alpha, refX, refY, time, fx) {
      const seen = new Set();
      for (const e of ships.items) {
        if (!e.alive || e.kind !== 'big') continue;
        let it = this.items.get(e);
        if (!it) { it = this._make(e); this.items.set(e, it); }
        seen.add(e);
        const g = it.group;
        this.pose(e, alpha, refX, refY, { pos: g.position, q: g.quaternion });
        g.updateMatrixWorld(true);
        if (!fx) continue;
        // engine plumes from the record's thruster points (model frame -> local (-lx, lz, -ly) * 8), running lights
        const C = SF.CELL / P24, flick = 0.94 + 0.08 * Math.sin(time * 41.0);
        for (const t of (e.rec && e.rec.thrusters) || []) {
          const a = this._a.set(-t[0] * C, t[2] * C, -t[1] * C + 3.6).applyMatrix4(g.matrixWorld), ax = a.x, ay = a.y, az = a.z;
          const b = this._b.set(-t[0] * C, t[2] * C, -t[1] * C + 3.6 + 15 * flick).applyMatrix4(g.matrixWorld);
          fx.spawnBeam(ax, ay, az, b.x, b.y, b.z, 5.4, 0.30, 0.62, 1.0, 1e-4, 1.0, 3);
          fx.glow(ax, ay, az, 46, 0.3, 0.6, 1.0, 1.3);
        }
        if (e.type === SF.MOTHER_SHIP) {
          const blink = Math.sin(time * 5.0) > 0.4 ? 1 : 0.08, m = this._a.set(0, 2, 16.4).applyMatrix4(g.matrixWorld);
          fx.glow(m.x, m.y, m.z, 30, 0.25, 1.0, 0.45, 0.9 * blink);           // the bay mouth beacon
        }
      }
      for (const [e, it] of this.items) if (!seen.has(e)) { this._drop(it); this.items.delete(e); }
    }
    _drop(it) { this.scene.remove(it.group); it.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
    get meshes() { const out = []; for (const it of this.items.values()) out.push(it.group); return out; }
    dispose() { for (const it of this.items.values()) this._drop(it); this.items.clear(); }
  }
  SF.BigShipView = BigShipView;
})(window);
