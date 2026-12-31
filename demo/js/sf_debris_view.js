// sf_debris_view.js — draws what the destruction throws (sf_destruction.js): debris bits (Bit_Control.c) and flying explosion sections
// (Explosion.c). Their positions and rotations are the sim's (interpolated between ticks); the look is invented: bits are broken slabs
// sized by bit type, a section is the very part of the building that stood on the section's collision boxes: the model's own triangles, each
// given to the box it is nearest to, over a dark core that closes the torn side. The player's ship has one box only: its five parts (hull, wings, tail,
// nose) are cut out of the model as it flies now. Those the simulation does not throw stay together as the wreck that falls until the last blast.
// flying, hot: where every section and every smoking bit is in this frame, for the smoke and the fire around them (sf_wrecks.js).
(function (root) {
  'use strict';
  const SF = root.SF;
  const P24 = 16777216, MAX_BITS = 64, MAX_BOXES = 256, MAX_SAME = 24, C = SF.CELL;
  const RL = (1 << 20) - 1;

  class DebrisView {
    constructor(scene) {
      this.scene = scene;
      // bits of houses: broken stone; bits of ships: torn sheets of the hull (SF.FX.SCRAP, sf_blasts.js)
      const mat = SF.gfx.modelMaterial({ damage: 0.45 }), mk = (g) => { const h = new THREE.InstancedMesh(g, mat, MAX_BITS); h.instanceMatrix.setUsage(THREE.DynamicDrawUsage); h.count = 0; h.frustumCulled = false; SF.gfx.castShadow(h); return h; };
      this.bitMesh = mk(SF.FX.SCRAP.stone()); this.ironMesh = mk(SF.FX.SCRAP.iron());
      const mb = new SF.MeshBuilder();
      mb.setMaterial(0.15, 0.135, 0.125, 1, 0, 0.92, 0, 2);
      mb.push().addBox(1, 1, 1).pop();
      this.boxMesh = new THREE.InstancedMesh(mb.toGeometry(1).opaque, SF.gfx.modelMaterial({ damage: 0.55 }), MAX_BOXES);
      this.boxMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.boxMesh.count = 0; this.boxMesh.frustumCulled = false;
      SF.gfx.castShadow(this.boxMesh);
      for (const h of [this.bitMesh, this.ironMesh, this.boxMesh]) scene.add(h);
      // what flies off a ship is a torn piece of its skin, not a block of stone: the bits born beside a ship that dies in this tick
      if (SF.shipParts) { this.scrap = new THREE.InstancedMesh(SF.shipParts.geometry('scrap', 1), SF.gfx.modelMaterial({ damage: 0.30 }), MAX_BITS); this.scrap.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.scrap.count = 0; this.scrap.frustumCulled = false; SF.gfx.castShadow(this.scrap); scene.add(this.scrap); this.skin = new WeakSet(); }
      this.shells = new Map(); this.objects = null; this.mat = null;      // model + groups -> { meshes: [], solid: boxes that are full, n }
      this._m = new THREE.Matrix4(); this._mm = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
      this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
      this._ax = new THREE.Vector3(); this._ay = new THREE.Vector3(); this._az = new THREE.Vector3();
      this._n = [0, 0, 0]; this.flying = []; this.hot = []; this._pool = []; this.from = new WeakMap();
    }
    // n of them are there now: only their places go to the card, not the whole buffer
    _send(h, n) { h.count = n; if (!n) return; h.instanceMatrix.updateRange.count = n * 16; h.instanceMatrix.needsUpdate = true; }
    // fixed-point position, interpolated, unwrapped next to (refX, refY) -> scene
    _scene(px, py, pz, x, y, z, a, refX, refY, out) {
      const ix = (px + ((x - px) | 0) * a) / P24, iy = (py + ((y - py) | 0) * a) / P24, iz = (pz + (z - pz) * a) / P24;
      out.set(SF.sx(SF.unwrapNear(ix, refX)), SF.sy(iz), SF.sz(SF.unwrapNear(iy, refY)));
      return out;
    }
    // map-space vector (original units) rotated by (xr, yr, zr) -> scene vector per cell
    _axis(x, y, z, xr, yr, zr, out) {
      const n = SF.rotateNode(x, y, z, xr, yr, zr, this._n);
      return out.set(-n[0] / P24 * C, n[2] / P24 * C, n[1] / P24 * C);
    }
    // the triangles of a model that stand on the boxes of `bits` (one bit per collision group). geos: [{ geo, m: null or a matrix into the
    // model's frame }] in scene units; solid: per box, is it a full block (then a dark core goes inside)?
    _cut(geos, boxes, bits, solid) {
      const B = boxes.map((b) => ({ x0: Math.min(b[4], b[7]) / P24, x1: Math.max(b[4], b[7]) / P24, y0: Math.min(b[5], b[8]) / P24, y1: Math.max(b[5], b[8]) / P24, z0: Math.min(b[6], b[9]) / P24, z1: Math.max(b[6], b[9]) / P24, on: (bits >> b[2]) & 1, skin: 0 })), out = [];
      for (const b of B) b.v = (b.x1 - b.x0) * (b.y1 - b.y0) * (b.z1 - b.z0) * 1e-5;
      const p = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3();
      for (const { geo, m } of geos) {
        const P = geo.getAttribute('position'), I = geo.index ? geo.index.array : null, n = I ? I.length : P.count, keep = [];
        for (let i = 0; i < n; i += 3) {
          const a = I ? I[i] : i, b = I ? I[i + 1] : i + 1, c = I ? I[i + 2] : i + 2; p.fromBufferAttribute(P, a); q.fromBufferAttribute(P, b); r.fromBufferAttribute(P, c); if (m) { p.applyMatrix4(m); q.applyMatrix4(m); r.applyMatrix4(m); }
          const x = -(p.x + q.x + r.x) / 3 / C, y = (p.z + q.z + r.z) / 3 / C, z = (p.y + q.y + r.y) / 3 / C; let best = 1e9, h = null;
          for (const k of B) { const dx = Math.max(k.x0 - x, 0, x - k.x1), dy = Math.max(k.y0 - y, 0, y - k.y1), dz = Math.max(k.z0 - z, 0, z - k.z1), d = dx * dx + dy * dy + dz * dz + k.v; if (d < best) { best = d; h = k; } }
          if (!h || !h.on) continue; keep.push(a, b, c);
          if (Math.min(Math.abs(x - h.x0), Math.abs(x - h.x1), Math.abs(y - h.y0), Math.abs(y - h.y1)) < 0.07) h.skin += q.sub(p).cross(r.sub(p)).length() / 2 / C / C;
        }
        if (!keep.length) continue; const g = new THREE.BufferGeometry(); for (const k in geo.attributes) if (k !== 'aInst') g.setAttribute(k, geo.attributes[k]);
        g.setIndex(P.count > 65535 ? new THREE.Uint32BufferAttribute(keep, 1) : new THREE.Uint16BufferAttribute(keep, 1)); out.push({ geo: g, m });
      }
      B.forEach((b, i) => { solid[i] = b.skin > 0.5 * 2 * ((b.x1 - b.x0) + (b.y1 - b.y0)) * (b.z1 - b.z0); });
      return out;
    }
    // the model that stood there: a kind may have several (SF.MODEL_VARIANTS). Known by the cell the section comes from, noted when it is seen for the first time
    _stood(sec, O) {
      let m = this.from.get(sec); if (m) return m; const cell = (g, a) => Math.round((g + a) / P24 / 2) & (SF.OMAP - 1);
      m = O._modelAt(cell(sec.gx, sec.ax), cell(sec.gy, sec.ay), sec.gtype); this.from.set(sec, m); return m;
    }
    // the shell of one section: built when the first one of its kind flies. sec: a static section or the player's
    _shell(sec, boxes) {
      const O = SF.app && SF.app.objects, ship = sec.kind === 'shipSection'; if (O !== this.objects) { this._drop(); this.objects = O; }
      let bits = 0; for (const b of boxes) if ((sec.groupMask & (1 << b[2])) === 0) bits |= 1 << b[2];
      const model = ship || !O ? null : this._stood(sec, O), key = (ship ? 's' + sec.stype : 'b' + (model || sec.gtype)) + ':' + bits; let s = this.shells.get(key); if (s) return s;
      s = { meshes: [], solid: [], n: 0 }; this.shells.set(key, s); let geos = [];
      if (!ship && O) { const g = O._group(model); geos = (g.lv[1] || { parts: [] }).parts.filter((p) => p.solid).map((p) => ({ geo: p.geo, m: null })); }      // (the level of HIGH)
      else if (ship && (sec.stype >> 4) === 0 && SF.app && SF.app.shipMesh) {
        const S = SF.app.shipMesh; S.updateMatrixWorld(true); const inv = S.matrixWorld.clone().invert(); S.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.getAttribute('aColor') && !o.material.transparent) geos.push({ geo: o.geometry, m: inv.clone().multiply(o.matrixWorld) }); });
      }
      if (!geos.length) return s; if (!this.mat) this.mat = SF.ObjectLayer && SF.ObjectLayer.mats ? SF.ObjectLayer.mats[0] : SF.gfx.modelMaterial({ inst: true });
      for (const { geo, m } of this._cut(geos, boxes, bits, s.solid)) {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SAME * 2), 2); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aInst', a);
        const h = new THREE.InstancedMesh(geo, this.mat, MAX_SAME); h.instanceMatrix.setUsage(THREE.DynamicDrawUsage); h.count = 0; h.frustumCulled = false; h.name = 'section:' + key; h.userData.m = m; SF.gfx.castShadow(h); this.scene.add(h); s.meshes.push(h);
      }
      return s;
    }
    _drop() { for (const s of this.shells.values()) for (const h of s.meshes) { this.scene.remove(h); h.geometry.dispose(); h.dispose(); } this.shells.clear(); }
    update(destr, alpha, refX, refY) {
      const m = this._m, p = this._p;
      let nb = 0, ni = 0, nh = 0, ns = 0; const G = SF.app && SF.app.game, dying = !this.scrap || !G ? [] : G.combat.events.concat((G.fighters && G.fighters.events) || []).filter((e) => e.type === 'playerDestroyed' || e.type === 'death' || e.type === 'wreckBurst');
      if (destr) for (const b of destr.bits) {
        if (b.born && this.skin) { if (dying.some((e) => Math.abs((e.x - b.x) | 0) + Math.abs((e.y - b.y) | 0) + Math.abs((e.z - b.z) | 0) < 1.6 * P24)) this.skin.add(b); else this.skin.delete(b); }
        const a = b.born ? 0 : alpha;
        this._scene(b.px, b.py, b.pz, b.x, b.y, b.z, a, refX, refY, p);
        this._q.setFromEuler(this._e.set(SF.rotToRad(b.yr), SF.rotToRad(b.xr), SF.rotToRad(b.zr)));
        const s = 0.3 + 0.08 * b.type;                       // invented: shard size by bit type 0..15
        if (this.skin && this.skin.has(b)) { const k = (0.55 + 0.12 * b.type) / SF.SHIP_MODEL_SCALE() * 0.55; m.compose(p, this._q, this._s.set(k, k, k)); if (ns < MAX_BITS) this.scrap.setMatrixAt(ns++, m); } else {      // a hit on a ship throws dark metal, one on a house stone
          m.compose(p, this._q, this._s.set(s, s, s)); const iron = b.type < 4 || b.owner === SF.PLAYER_REF || b.owner === SF.SHIP_PTR; if ((iron ? ni : nb) >= MAX_BITS) continue; if (iron) this.ironMesh.setMatrixAt(ni++, m); else this.bitMesh.setMatrixAt(nb++, m);
        }
        if ((b.type & 3) === 1) { const h = this.hot[nh] || (this.hot[nh] = {}); nh++; h.key = b; h.x = p.x; h.y = p.y; h.z = p.z; h.s = s; h.comet = !!b.comet; }
      }
      if (this.scrap) this._send(this.scrap, ns); this.hot.length = nh; this._send(this.bitMesh, nb); this._send(this.ironMesh, ni);
      let nx = 0, nf = 0; for (const s of this.shells.values()) s.n = 0;
      if (destr) for (const sec of destr.ships.items) {
        if (!sec.alive || (sec.kind !== 'section' && sec.kind !== 'shipSection')) continue;
        if (sec.kind === 'shipSection' && (sec.stype >> 4) === 0 && SF.ShipWreck) continue;      // the player's: sf_ship_wreck.js
        if (sec.kind === 'shipSection' && (sec.stype >> 4) === 1) continue;      // a fighter's: sf_fighter_view.js
        if (sec.kind === 'shipSection' && (sec.stype >> 4) === 2) continue;      // a big ship's: sf_bigship_view.js, sf_mother_view.js
        if (sec.kind === 'shipSection' && SF.CraftView && ((sec.stype >> 4) === 5 || (sec.stype >> 4) === 7)) continue;      // a satellite's, a vehicle's: sf_craft_view.js
        // static sections: the building's record; ship sections (M5, the player's death): the ships record
        const r = sec.kind === 'section' ? destr.rec(sec.gtype) : sec.rec, boxes = (r && r.boxes) || [];
        const a = sec.born ? 0 : alpha, xr = sec.xr || 0;
        // rotation about the group centre (goto point); xr is 0 for static sections, the ship's heading for ship ones
        const yr = (sec.pyr + SF.rotDelta((sec.yr - sec.pyr) & RL) * a) & RL, zr = (sec.pzr + SF.rotDelta((sec.zr - sec.pzr) & RL) * a) & RL;
        this._scene(sec.pgx, sec.pgy, sec.pgz, sec.gx, sec.gy, sec.gz, a, refX, refY, p);   // goto = group centre
        const F = this.flying[nf] || (this.flying[nf] = { key: null, x: 0, y: 0, z: 0, r: 0, ship: false, at: [] }); F.at.length = 0; F.ship = sec.kind === 'shipSection';
        const s = this._shell(sec, boxes), own = s.meshes.length > 0, k = own && F.ship && (sec.stype >> 4) === 0 ? SF.app.shipMesh.userData.size || 1 : 1; let x = 0, y = 0, z = 0, w = 0, big = 0;
        const ex = this._axis(P24, 0, 0, xr, yr, zr, this._ax).clone(), ey = this._axis(0, P24, 0, xr, yr, zr, this._ay).clone(), ez = this._axis(0, 0, P24, xr, yr, zr, this._az).clone();
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i]; if ((sec.groupMask & (1 << b[2])) !== 0) continue;
          const sx = Math.abs(b[7] - b[4]) / P24, sy = Math.abs(b[8] - b[5]) / P24, sz = Math.abs(b[9] - b[6]) / P24, v = sx * sy * sz + 1e-4;
          const c = SF.rotateNode(((b[4] + b[7]) >> 1) + sec.ax, ((b[5] + b[8]) >> 1) + sec.ay, ((b[6] + b[9]) >> 1) + sec.az, xr, yr, zr, this._n), qx = p.x - c[0] / P24 * C * k, qy = p.y + c[2] / P24 * C * k, qz = p.z + c[1] / P24 * C * k;
          x += qx * v; y += qy * v; z += qz * v; w += v; big = Math.max(big, sx, sy, sz); F.at.push(qx, qy, qz, Math.max(sx, sy, sz) * C * k);
          if (own && (!s.solid[i] || F.ship) || nx >= MAX_BOXES) continue; const f = own ? 0.95 * k : k;
          m.makeBasis(this._ax.copy(ex).multiplyScalar(sx * f), this._ay.copy(ey).multiplyScalar(sy * f), this._az.copy(ez).multiplyScalar(sz * f)); m.setPosition(qx, qy, qz); this.boxMesh.setMatrixAt(nx++, m);
        }
        if (w) { F.key = sec; F.x = x / w; F.y = y / w; F.z = z / w; F.r = big * C * 0.5 * k; nf++; }
        if (!own || s.n >= MAX_SAME) continue;
        // the model's own frame: X = -x, Y = z, Z = y of the map, its origin at (ax, ay, az) from the group's centre
        const o = SF.rotateNode(sec.ax, sec.ay, sec.az, xr, yr, zr, this._n), h = k / C; m.makeBasis(this._ax.copy(ex).multiplyScalar(-h), this._ay.copy(ez).multiplyScalar(h), this._az.copy(ey).multiplyScalar(h)); m.setPosition(p.x - o[0] / P24 * C * k, p.y + o[2] / P24 * C * k, p.z + o[1] / P24 * C * k);
        for (const g of s.meshes) { g.setMatrixAt(s.n, g.userData.m ? this._mm.multiplyMatrices(m, g.userData.m) : m); const d = g.geometry.getAttribute('aInst').array; d[s.n * 2] = 0.62; d[s.n * 2 + 1] = ((sec.ref | 0) * 0.137) % 1; }
        s.n++;
      }
      this.flying.length = nf; this._send(this.boxMesh, nx);
      for (const s of this.shells.values()) for (const g of s.meshes) { this._send(g, s.n); if (s.n) { const a = g.geometry.getAttribute('aInst'); a.updateRange.count = s.n * 2; a.needsUpdate = true; } }
    }
    set visible(v) { this.bitMesh.visible = this.ironMesh.visible = v; if (this.scrap) this.scrap.visible = v; this.boxMesh.visible = v; for (const s of this.shells.values()) for (const h of s.meshes) h.visible = v; }
    dispose() {
      if (this.scrap) { this.scene.remove(this.scrap); this.scrap.material.dispose(); this.scrap.dispose(); } this._drop(); for (const mesh of [this.bitMesh, this.ironMesh, this.boxMesh]) { this.scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); }
    }
  }
  SF.DebrisView = DebrisView;
})(window);
