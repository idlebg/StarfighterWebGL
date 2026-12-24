// sf_weapon_view.js — draws the weapons that fly (sf_weapons.js Arsenal): ATG and ATA missiles, the missiles of the sites, mega bombs, mines and wing pods. Places and
// attitudes are the simulation's, between two ticks; the models are those that hang under the player's wings (sf_ship_parts.js; the original plots models of its own from the
// ships records 96 .. 101). What the player lets go starts where it hung (SF.shipView.left), slides off its rail and takes the simulation's way in the first half second;
// then its motor lights. It has the size it had on the wing while it is near and grows with the distance up to the size of the original's record (0.47 cells for a missile,
// longer than the ship itself), so that it covers the same piece of the picture and can still be seen far away.
// Whose it is one sees from any side: ours burn blue-white and leave a pale thread, theirs burn orange and drag dark smoke. invented look.
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, MAX = 64, PT = SF.shipParts, SLIDE = 12, LIGHT = 3;      // ticks until a missile is on its way; until its motor burns
  // key, how many, how much larger than on the wing (scene units of the record / of the model), length of the tail behind its middle (model units)
  const KINDS = { missile: ['atg', MAX, 7.5, 1.06], ata: ['ata', MAX, 7.5, 1.02], sam: ['sam', MAX, 8.4, 1.06], foe: ['foe', MAX, 7.0, 1.06], bomb: ['bomb', 16, 9.0, 0.80], mine: ['mine', 32, 15.0, 0], pod: ['pod', 4, 1, 2.62] };

  class WeaponView {
    constructor(scene) {
      this.scene = scene; this.mat = SF.gfx.modelMaterial({ emissive: [1.15, 1.05, 0.95] }); if (SF.shipSkin) SF.shipSkin.material(this.mat, true); this.lod = -1;
      for (const k in KINDS) { const m = this[k] = new THREE.InstancedMesh(new THREE.BufferGeometry(), this.mat, KINDS[k][1]); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.name = 'weapon:' + k; SF.gfx.castShadow(m); scene.add(m); }
      this.level(); this._a = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._r = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._v = new THREE.Vector3(); this.seed = new WeakMap(); this._n = { missile: 0, ata: 0, sam: 0, foe: 0, bomb: 0, mine: 0, pod: 0 }; this.fire = null; if (SF.CraftFire && SF.gfx.fxScene) { this.fire = new SF.CraftFire(); SF.gfx.fxScene.add(this.fire.mesh); }
    }
    level() { const lod = SF.gfx.quality && SF.gfx.quality.models > 1 ? 0 : 1, gilt = !!(SF.shipMega && SF.shipMega.gilt); if (gilt !== this.gilt) { this.gilt = gilt; this.pod.geometry = PT.geometry(gilt ? 'podGilt' : 'pod', lod); } if (lod === this.lod) return; this.lod = lod; for (const k in KINDS) this[k].geometry = PT.geometry(k === 'pod' && gilt ? 'podGilt' : KINDS[k][0], lod); }      // (the pods wear the colours of the ship they follow)
    // from the wing to its own way: k 0 .. 1, or -1: not one of those that hung there
    slide(e, alpha, p, q) {
      const L = SF.shipView && SF.shipView.left.get(e), app = SF.app, g = app && app.game; if (!L || !g) return -1; const t = Math.max(0, g.ticks - L.tick + alpha); if (t >= SLIDE) return -1; const sm = app.shipMesh, s = sm.userData.scale; let k = t / SLIDE; k = k * k * (3 - 2 * k);
      const v = this._v.set(L.at[0] * s, (L.at[1] - 0.05 * t) * s, L.at[2] * s); v.multiplyScalar(sm.scale.x || 1).applyQuaternion(sm.quaternion).add(sm.position); v.x += p.x - v.x > 1024 ? 2048 : p.x - v.x < -1024 ? -2048 : 0; v.z += p.z - v.z > 1024 ? 2048 : p.z - v.z < -1024 ? -2048 : 0;
      p.lerp(v, 1 - k); this._r.copy(sm.quaternion); q.slerp(this._r, 1 - k); return t;
    }
    update(ships, alpha, refX, refY, time, fx) {
      this.level(); const n = this._n, m = this._m, p = this._p, q = this._q, WT = SF.WEAPON_TYPE, G = SF.SHIP_MODEL_SCALE(), cx = fx ? fx.cx : 0, cy = fx ? fx.cy : 0, cz = fx ? fx.cz : 0; for (const k in n) n[k] = 0; const Q = SF.gfx.quality || {}, fire = fx && this.fire && Q.models ? this.fire : null; if (fire) { const A = SF.gfx.U.uAmbUp.value; fire.begin(fx.tex, 1 - Math.min(1, (0.30 * A.x + 0.59 * A.y + 0.11 * A.z) / 0.20)); } else if (this.fire) this.fire.n = 0;      // close by the motor burns as the fighters' do
      for (const e of ships.items) {
        if (!e.alive || (e.kind !== 'weapon' && e.kind !== 'pod')) continue;
        const a = e.born ? 0 : alpha, ix = (e.px + ((e.x - e.px) | 0) * a) / P24, iy = (e.py + ((e.y - e.py) | 0) * a) / P24, iz = (e.pz + (e.z - e.pz) * a) / P24;
        p.set(SF.sx(SF.unwrapNear(ix, refX)), SF.sy(iz), SF.sz(SF.unwrapNear(iy, refY)));
        q.setFromEuler(this._e.set(SF.rotToRad(e.yr), -SF.rotToRad(e.xr), SF.rotToRad(e.zr)));      // heading h -> yaw -h, pitch -> x, roll -> z (as SF.applyPose)
        const own = e.owner, mine = !!(own && typeof own === 'object' && own.isPlayer), friend = mine || !!(own && typeof own === 'object' && own.sdb && own.sdb.side === 1);
        const k = e.type === WT.SAM_TO_AIR ? 'sam' : !friend && (e.type === WT.AIR_TO_AIR || e.type === WT.AIR_TO_GROUND) ? 'foe' : e.type === WT.MEGA_BOMB ? 'bomb' : e.type === WT.MINE ? 'mine' : e.type === WT.WING_POD ? 'pod' : e.type === WT.AIR_TO_AIR ? 'ata' : 'missile', K = KINDS[k], mesh = this[k]; if (n[k] >= K[1]) continue;
        const t = mine && k !== 'pod' ? this.slide(e, a, p, q) : -1; let s = K[2]; if (k === 'pod') s = this.podScale || 1; else if (mine && fx) { let d = (Math.hypot(p.x - cx, p.y - cy, p.z - cz) - 5) / 58; d = Math.max(0, Math.min(1, d)); s = 1 + (s - 1) * d * d * (3 - 2 * d); }
        if (k === 'mine') { let u = this.seed.get(e); if (u === undefined) this.seed.set(e, u = Math.random() * 6); q.multiply(this._r.setFromEuler(this._e.set(time * 0.9 + u, time * 1.3 + u * 3, 0))); s *= 1 + 0.05 * Math.sin(time * 9); }
        m.compose(p, q, this._s.set(s, s, s)); mesh.setMatrixAt(n[k]++, m); if (!fx) continue; const g = G * s, tail = (d) => this._a.set(0, 0, (K[3] + d) * G).applyMatrix4(m);      // a point on the long axis, d behind the tail
        if (k === 'missile' || k === 'ata' || k === 'sam' || k === 'foe') {
          if (t >= 0 && t < LIGHT) continue; const ours = friend, F = ours ? [0.42, 0.62, 1.0] : [1.0, 0.36, 0.06], big = k === 'sam' ? 1.3 : 1, w = s / K[2], kick = t >= 0 ? 1.6 : 1, o = tail(0), x = o.x, y = o.y, z = o.z, r = tail((ours ? 1.5 : 2.0) * kick * (0.9 + 0.2 * Math.random())), d = Math.hypot(x - cx, y - cy, z - cz);
          if (!(fire && d < 150 && fire.put(m, 0, 0, (K[3] - 0.03) * G, (k === 'ata' ? 0.055 : 0.085) * G, (ours ? 15 : 17) * kick * (0.94 + 0.12 * Math.random()), 0.8, ours ? 0.75 : 0.95, ours ? 1 : 0))) fx.spawnBeam(x, y, z, r.x, r.y, r.z, (ours ? 0.36 : 0.50) * g, F[0], F[1], F[2], 1e-4, ours ? 0.9 : 1.15, 3); fx.glow(x, y, z, 8 + 18 * big * w, F[0], F[1], F[2], 0.7 + 0.9 * w);
          fx.add(x, y, z, { s0: Math.max((ours ? 0.9 : 1.6) * g * (fire && d < 150 ? 0.45 : 1), d * (ours ? 0.017 : 0.028)), life: 1e-4, c: ours ? [0.8, 1.2, 2.2] : [2.8, 0.75, 0.12], type: 2, seed: 0 });      // a lamp of a few pixels at any distance
          fx.trail(e, x, y, z, ours ? { w0: 0.16, w1: 1.15, life: 2.2, c: [0.62, 0.66, 0.78], a: 0.72, hot: 0.55, cool: 0.10, step: 2.2, must: 1 } : { w0: 0.24 * big, w1: 1.75 * big, life: 3.0, c: [0.20, 0.165, 0.155], a: 0.88, hot: 1.0, cool: 0.22, step: 2.2, must: 1 });
        } else if (k === 'mine') { const b = Math.pow(0.5 + 0.5 * Math.sin(time * 9 + e.x), 4); fx.add(p.x, p.y, p.z, { s0: (1.05 + 0.8 * b) * g, life: 1e-4, c: [2.2 * b + 0.3, 0.18 * b, 0.06 * b], type: 2, seed: 0 }); fx.glow(p.x, p.y, p.z, 6 + 16 * s / K[2], 1, 0.12, 0.05, 1.4 * b); }
        else if (k === 'bomb') { const b = Math.sin(time * 22) > 0.3 ? 1 : 0.15, o = tail(0.02); fx.add(o.x, o.y, o.z, { s0: 1.5 * g, life: 1e-4, c: [1.9 * b, 0.42 * b, 0.10], type: 2, seed: 0 }); if (t < 0 && Math.random() < 0.5) fx.spawnTrail(o.x, o.y, o.z, 0.8 * s / K[2]); }
        else { const o = tail(0), x = o.x, y = o.y, z = o.z, r = tail(2.4 + 0.3 * Math.random()); fx.spawnBeam(x, y, z, r.x, r.y, r.z, 1.05 * g, 0.42, 0.55, 1.0, 1e-4, 0.75, 3); }
      }
      if (this.fire) this.fire.end(); for (const k in n) { const mesh = this[k]; mesh.count = n[k]; mesh.instanceMatrix.needsUpdate = n[k] > 0; }
    }
    set visible(v) { for (const k in KINDS) this[k].visible = v; }
    dispose() { if (this.fire) SF.gfx.fxScene.remove(this.fire.mesh); for (const k in KINDS) { this.scene.remove(this[k]); this[k].dispose(); } this.mat.dispose(); }
  }
  SF.WeaponView = WeaponView;
})(window);
