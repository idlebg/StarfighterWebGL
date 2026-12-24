// sf_ship_wreck.js — the end of the player's own ship: the hull he flew, with its level and its scars, breaks into nose, middle, wings, engines and fins. In the original every
// second one of five groups flies off (Explosion.c add_ship_explosion_section), but its record has one box only, so most of them are not to be seen; here those that the
// simulation throws are led by it, and the others fly by themselves (looks only, Math.random). They tumble, fall, bounce once, lie there and burn; in space they drift away.
//   SF.ShipWreck(scene)   .burst(app) when the ship dies, .update(app, dt) once a frame, .clear()       sf_ship_view.js calls it. invented look.
(function (SF) {
  'use strict';
  const P24 = 16777216, C = SF.CELL, rnd = Math.random, spread = (k) => (Math.random() - 0.5) * 2 * k;
  // which part of the ship a point belongs to (model units), and the part that each of the simulation's five groups leads
  const NAMES = ['nose', 'middle', 'wingL', 'wingR', 'engineL', 'engineR', 'finL', 'finR'], LED = ['middle', 'wingL', 'wingR', 'engineL', 'nose'];
  function partOf(x, y, z) { const a = Math.abs(x), r = x < 0 ? 0 : 1; if (z < -2.35 && a < 1) return 0; if (y > 0.60 && a > 1.2 && z > 0.7) return 6 + r; if (a > 1.74) return 2 + r; if (a > 0.66 && z > -1.75) return 4 + r; return 1; }
  // what one sees where it is torn: dark insides, hot at the edges
  function core(k, n) {
    const oval = (x, y, z, a, b, c) => { k.mb.push().translate(x, y, z).scale(a, b, c); k.mat('machine', 0.5); k.mb.addSphere(1, 6, 9); k.mb.pop(); }, ember = (x, y, z, r) => { k.mb.setMaterial(1.0, 0.34, 0.05, 1, 1.5, 0.6, 0, 0); k.mb.lamp = SF.lamp('breathe', 0.2); k.mb.push().translate(x, y, z); k.mb.addSphere(r, 4, 6); k.mb.pop(); k.mb.lamp = 0; }, s = n & 1 ? 1 : -1;
    if (n === 0) { oval(0, -0.02, -3.0, 0.50, 0.22, 1.1); ember(0, -0.02, -2.28, 0.17); } else if (n === 1) { oval(0, 0.05, 0.3, 0.56, 0.34, 2.45); ember(0.42, 0.05, 0.2, 0.22); ember(-0.42, 0.02, 1.4, 0.20); ember(0, 0, -2.15, 0.20); } else if (n < 4) { oval(s * 2.9, -0.03, 0.85, 1.25, 0.065, 0.85); ember(s * 1.80, -0.02, 0.7, 0.10); ember(s * 1.82, -0.02, 1.3, 0.08); } else if (n < 6) { oval(s * 1.18, 0.06, 0.5, 0.42, 0.40, 1.65); ember(s * 0.82, 0.05, 0.6, 0.20); } else ember(s * 1.40, 0.60, 1.6, 0.07);
  }

  class ShipWreck {
    constructor(scene) {
      this.scene = scene; this.mat = SF.gfx.modelMaterial({ damage: 0.50, side: THREE.DoubleSide, emissive: [1.15, 1.05, 0.85] }); if (SF.gfx.early) SF.gfx.early(this.mat); this.pieces = []; this.key = ''; this.on = false; this.t = 0;
      this._a = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4();
    }
    // the hull of now, cut: every triangle goes to the part its middle lies in, so the edges are as torn as the triangles are
    cut(sm) {
      const s = sm.userData.scale, key = sm.userData.built || 'low'; if (this.key === key && this.pieces.length) return; for (const p of this.pieces) { this.scene.remove(p.mesh); for (const q of p.mesh.children) q.geometry.dispose(); } this.key = key;
      const h = sm.children[0].children.find((q) => q.isMesh && !q.material.transparent), G = h.geometry, P = G.getAttribute('position'), I = G.index.array, keep = NAMES.map(() => []);
      for (let i = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], c = I[i + 2]; keep[partOf((P.getX(a) + P.getX(b) + P.getX(c)) / 3 / s, (P.getY(a) + P.getY(b) + P.getY(c)) / 3 / s, (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3 / s)].push(a, b, c); }
      const heat = SF.shipModel ? SF.shipModel.HEAT : 144, X = G.getAttribute('aExt'), M = G.getAttribute('aMat'), ext = X && X.clone(), mat = M.clone(); if (ext) for (let i = 0; i < ext.count; i++) if (Math.round(ext.array[i * ext.itemSize + 1] / (ext.normalized ? 1 : 1 / 255)) >= heat) { ext.array[i * ext.itemSize + 1] = 0; mat.array[i * mat.itemSize] = 0; }      // (the fire is out)
      this.pieces = NAMES.map((name, n) => {
        const mb = new SF.MeshBuilder(); core(SF.kit(mb, { look: { base: 'friend' }, seed: 3, age: 0.8 }), n); const g = new THREE.BufferGeometry(), inner = mb.toGeometry(s).opaque, L = keep[n]; for (const k in G.attributes) g.setAttribute(k, k === 'aExt' ? ext : k === 'aMat' ? mat : G.attributes[k]); g.setIndex(P.count > 65535 ? new THREE.Uint32BufferAttribute(L, 1) : new THREE.Uint16BufferAttribute(L, 1));
        const c = new THREE.Vector3(); let w = 0; for (let i = 0; i < L.length; i += 3) { c.x += P.getX(L[i]); c.y += P.getY(L[i]); c.z += P.getZ(L[i]); w++; } c.multiplyScalar(1 / Math.max(1, w));
        const mesh = new THREE.Group(), a = new THREE.Mesh(g, this.mat), b = new THREE.Mesh(inner, this.mat); for (const q of [a, b]) { q.frustumCulled = false; q.position.copy(c).negate(); mesh.add(q); } mesh.name = 'wreck:' + name; mesh.visible = false; SF.gfx.castShadow(mesh); this.scene.add(mesh);
        return { name, n, mesh, c, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), off: new THREE.Vector3(), sec: null, hits: 0, on: false, big: n === 1 ? 1 : n < 4 ? 0.7 : n < 6 ? 0.8 : 0.4 };
      });
    }
    burst(app) {
      const sm = app.shipMesh, P = app.proxy; if (!sm || !SF.kit) return; this.cut(sm); const secs = app.ships.items.filter((e) => e.alive && e.kind === 'shipSection' && (e.stype >> 4) === 0), V = [-(P.xv | 0), P.zv | 0, P.yv | 0].map((v) => v / P24 * C * 25), k = sm.scale.x || 1; this.on = true; this.t = 0; this.space = !!(app.world && app.world.space);
      for (const p of this.pieces) {
        p.off.copy(p.c).multiplyScalar(k).applyQuaternion(sm.quaternion); p.p.copy(sm.position).add(p.off); p.q.copy(sm.quaternion); p.mesh.scale.setScalar(k); p.mesh.visible = p.on = true; p.hits = 0; p.rest = 0; p.sec = secs.find((e) => LED[e.centre] === p.name) || null; const out = this._a.copy(p.off).normalize(), f = 0.88 + 0.20 * rnd();      // (the camera goes on with the dead ship: what flew slower would be out of the picture at once)
        p.v.set(V[0] * f + out.x * 9 + spread(7), V[1] * f + out.y * 9 + 5 + 7 * rnd(), V[2] * f + out.z * 9 + spread(7)); const r = p.n === 1 ? 1.6 : p.n < 6 ? 4.2 : 9; p.w.set(spread(r), spread(r), spread(r));
      }
    }
    clear() { this.on = false; for (const p of this.pieces) { p.on = false; p.mesh.visible = false; p.sec = null; } }
    update(app, dt) {
      if (!this.on) return; if (app.game.ticks !== this.tick) { this.tick = app.game.ticks; this.f = 0; } const alpha = this.f = Math.min(1, (this.f || 0) + dt * 25);      // how far between two ticks
      const fx = app.fx, W = app.world, ground = (x, z) => W.meshHeight(-x / C, z / C) / SF.STEPS_PER_CELL * C, rx = app.refX, ry = app.refY, span = 256 * C; if (!app.proxy.suspended && !app.ship.dead || app.attract) { this.clear(); return; } this.t += dt; let any = false;
      for (const p of this.pieces) {
        if (!p.on) continue; any = true;
        if (p.sec) {
          const e = p.sec; if (!e.alive) { p.on = p.mesh.visible = false; continue; } const a = e.born ? 0 : alpha, x = SF.sx(SF.unwrapNear((e.pgx + ((e.gx - e.pgx) | 0) * a) / P24, rx)), y = SF.sy((e.pgz + (e.gz - e.pgz) * a) / P24), z = SF.sz(SF.unwrapNear((e.pgy + ((e.gy - e.pgy) | 0) * a) / P24, ry));
          if (dt > 0) p.v.set(-(e.xv | 0), e.zv | 0, e.yv | 0).multiplyScalar(C * 25 / P24); p.p.set(x, y, z).add(p.off);
        } else if (dt > 0 && !p.rest) {
          if (!this.space) p.v.y -= 39 * dt; p.v.multiplyScalar(Math.exp(-dt * 0.39)); p.p.addScaledVector(p.v, dt); const g = this.space ? -1e9 : Math.max(ground(p.p.x, p.p.z), SF.WATER_Y !== undefined ? SF.WATER_Y : -1e9), r = 0.16 * p.big + 0.06;
          if (p.p.y < g + r) { const hard = Math.min(1, p.v.length() / 40); p.p.y = g + r; if (p.hits++ < 1 && hard > 0.2) { fx.spawnExplosion(p.p.x, p.p.y, p.p.z, 0.16 + 0.14 * p.big, true); p.v.y = Math.abs(p.v.y) * 0.30; p.v.x *= 0.5; p.v.z *= 0.5; p.w.multiplyScalar(0.7); } else p.rest = 1; }
        }
        if (!p.rest && dt > 0) { const l = p.w.length(); if (l > 1e-4) p.q.premultiply(this._q.setFromAxisAngle(this._a.copy(p.w).multiplyScalar(1 / l), l * dt)).normalize(); }
        const m = p.mesh; m.position.set(p.p.x + Math.round((SF.sx(rx) - p.p.x) / span) * span, p.p.y, p.p.z + Math.round((SF.sz(ry) - p.p.z) / span) * span); m.quaternion.copy(p.q); if (!(dt > 0)) continue; const x = m.position.x, y = m.position.y, z = m.position.z, old = Math.max(0, 1 - this.t / 7);
        if (!p.rest && this.t < 5 && fx.burnPiece) fx.burnPiece(x, y, z, [p.v.x, p.v.y, p.v.z], 0.42 * p.big * (0.5 + 0.5 * old), dt); if (p.rest) { p.v.set(0, 0, 0); if (rnd() < dt * 5 * old * p.big) fx.burnPiece(x, y + 0.1, z, [0, 3, 0], 0.4 * p.big, dt * 4); if (this.t > 14) p.on = m.visible = false; }
        if (this.t < 6) fx.trail(p, x, y, z, { w0: 0.10 * p.big + 0.05, w1: 0.9 * p.big + 0.4, life: 1.6, c: [0.12, 0.11, 0.105], a: 0.62 * old, hot: 1.0, cool: 0.22, step: 1.4 }); if (p.big > 0.6 && this.t < 4) fx.glow(x, y, z, 9, 1.0, 0.45, 0.12, 0.7 * old);
      }
      if (!any) this.on = false;
    }
  }
  SF.ShipWreck = ShipWreck; SF.shipWreckPart = partOf;
})(window.SF = window.SF || {});
