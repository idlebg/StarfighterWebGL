// sf_objects.js — P_MAP objects drawn with the building models (sf_models_buildings.js).
// Faithful: which object sits where (the live poly_map, after Setup_Tables.c added clouds and tall trees and wrote
// collision pointers over neighbours of big objects) and its base height — object cell (ox,oy) sits on height vertex
// (2ox,2oy), z from height_map clamped at the floor (Explosion.c static_explode, World.objectBaseHeight).
// setCell(ox, oy, id) follows the destruction. Clouds (id 60) are soft particles (SF.FX.setClouds), not meshes.
// Drawing: one InstancedMesh per model part. The world wraps, so an object can be visible in several tiles: every wrap
// copy within the fog distance of the camera gets an instance, and the lists are rebuilt when the camera has moved a
// few cells or something changed (polish run; before, all 9 copies were drawn and whole buffers re-uploaded, T-027).
// aInst per instance: x = damage 0..1 (read from the destruction's hit counters, or 0.8 for wrecks), y = seed.
// invented: the models, the animation of the radar dishes / pyramid cores, soot and fire on damaged objects.
(function (root) {
  'use strict';
  const SF = root.SF;
  const ROWS = 'ABCDEFGH', REBUILD = 40;          // scene units the camera may move before the lists are refreshed

  class ObjectLayer {
    constructor(world, scene) {
      this.scene = scene; this.world = world;
      this.group = new THREE.Group(); this.group.name = 'objects'; this.glass = new THREE.Group(); SF.gfx.fxScene.add(this.glass);      // panes refract the finished scene: particle layer
      this.groups = new Map();   // model key -> { model, entries: [], parts: [{ mesh, spin }], topY, wreck }
      this.cells = new Map();    // grid ref -> { g: group, e: list entry }
      const shared = ObjectLayer.mats || (ObjectLayer.mats = [SF.gfx.modelMaterial({ inst: true, grime: 1 }), SF.gfx.modelMaterial({ transparent: true, inst: true, refract: true })]);
      this.matOpaque = shared[0]; this.matGlass = shared[1];   // one pair for the whole session, no recompiles on a map change
      this.models = (SF.SET_MODEL && SF.SET_MODEL[world.graphics]) || (world.graphics === 'EARTH' || world.graphics === 'ICE' ? SF.EL_MODEL : null);
      this.names = (SF.SET_NAMES && SF.SET_NAMES[world.graphics]) || null;
      // The object enum comes from word 3 of the planet's graphics file (Setup_Tables.c: which_graphics_set =
      // graphics_data[3]): EARTH and ICE = 0 (EL_*, the ICE file is a byte copy of EARTH), EARTH2/SEA = 1 (ES_*),
      // CHEMICAL 2, WARRIOR 3, DEATH and PLASTIC 5 (byte copies). Models per set: SF.SET_MODEL (sf_models_buildings.js
      // for EL_*, sf_models_sets.js for the others, all on their decoded collision boxes); an id without a model (the
      // Space set, until phase 3) is massed from its own boxes (SF.autoModel). OBJECT_CLOUD (60) is the same in every set.
      this.gfx = SF.gfxFor ? SF.gfxFor(world) : null;
      this.list = []; this.skipped = 0; this.dirty = true; this._at = new THREE.Vector3(1e9, 0, 0); this.scan = 0;
      for (let oy = 0; oy < SF.OMAP; oy++) for (let ox = 0; ox < SF.OMAP; ox++) {
        const id = world.p(ox, oy);
        if (!id) continue;
        if (id >= 64) { this.skipped++; continue; }   // collision pointers (248..255), no map has other ids >= 64
        this._add(this._entry(ox, oy, id));
      }
      this.count = this.list.length;
      for (const m of this.models ? ['RUBBLE', 'RUBBLE_M', 'RUBBLE_S', 'RUBBLE_L'] : []) this._group(m);   // ready before the first explosion
      scene.add(this.group);
    }
    _modelFor(id) {
      if (id === 60) return 'CLOUD';
      if (this.models && this.models[id]) return this.models[id];
      return 'AUTO' + id;
    }
    _entry(ox, oy, id) {
      return {
        ox, oy, id, name: id === 60 ? 'CLOUD' : (this.names && this.names[id]) || ('#' + id), model: this._modelFor(id), x: ox * 2, y: oy * 2,
        z: this.world.objectBaseHeight(ox, oy) / SF.STEPS_PER_CELL,   // cells above floor (0 on sea: subs float at Y 0)
        top: 0, sector: (1 + Math.floor(ox / 16)) + ROWS[Math.floor(oy / 16)],
        sx: SF.sx(ox * 2), sz: SF.sz(oy * 2), phase: ((ox * 73 + oy * 151) % 360) * Math.PI / 180, seed: ((ox * 31 + oy * 17) % 97) / 97, dmg: 0,
      };
    }
    _add(e) {
      this.list.push(e);
      const g = this._group(e.model); e.top = e.z + g.topY / SF.CELL; if (g.wreck) e.dmg = 0.8;
      g.entries.push(e); this.cells.set((e.oy << 7) | e.ox, { g, e }); g.dirty = this.dirty = true;
      if (e.id === 60) this.cloudsDirty = true;
    }
    _group(model) {
      let g = this.groups.get(model); if (g) return g;
      g = { model, entries: [], parts: [], topY: 0, wreck: false, dirty: true }; this.groups.set(model, g);
      if (model === 'CLOUD') { g.topY = 100; return g; }
      let builds;
      if (model.startsWith('AUTO')) {
        const rec = this.gfx && this.gfx.statics[model.slice(4)], mb = rec && rec.boxes && rec.boxes.length ? SF.autoModel(rec.boxes) : null;
        builds = [{ mb: mb || SF.buildingModels.BLOCK(), spin: 0 }];
      } else { const def = SF.MODELS[model] || SF.MODELS.BLOCK; g.wreck = !!def.wreck; builds = def.parts.map((p) => ({ mb: SF.buildingModels[p.build](...(p.args || [])), spin: p.spin || 0 })); }
      for (const b of builds) {
        const geoms = b.mb.toGeometry(SF.MODEL_SCALE);
        for (const kind of ['opaque', 'translucent']) {
          const geo = geoms[kind]; if (!geo) continue;
          g.topY = Math.max(g.topY, geo.boundingBox.max.y);
          const mesh = new THREE.InstancedMesh(geo, kind === 'opaque' ? this.matOpaque : this.matGlass, 16);
          mesh.name = model + (kind === 'opaque' ? '' : ':glass'); mesh.frustumCulled = false; mesh.count = 0;
          this._reserve(mesh, 16);
          if (kind === 'opaque') SF.gfx.castShadow(mesh); else mesh.renderOrder = -1;
          mesh.userData.tris = geo.index.count / 3; g.parts.push({ mesh, spin: b.spin }); (kind === 'opaque' ? this.group : this.glass).add(mesh);
        }
      }
      return g;
    }
    _reserve(mesh, n) {
      if (mesh.userData.cap >= n) return; const cap = Math.max(16, Math.ceil(n * 1.4)); mesh.userData.cap = cap;
      mesh.dispose(); mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); a.setUsage(THREE.DynamicDrawUsage); mesh.geometry.setAttribute('aInst', a);
    }
    // instances of one group: every wrap copy the camera could see
    _fill(g, cx, cz, time) {
      const span = 256 * SF.CELL, far = SF.ATMOS.FOG_FAR + 60, L = this._list || (this._list = []); let n = 0;
      for (const e of g.entries) for (let tz = -1; tz <= 1; tz++) for (let tx = -1; tx <= 1; tx++) { const x = e.sx + tx * span, z = e.sz + tz * span, dx = x - cx, dz = z - cz; if (dx * dx + dz * dz > far * far) continue; const q = L[n] || (L[n] = { x: 0, z: 0, e: null }); q.x = x; q.z = z; q.e = e; n++; }
      for (const p of g.parts) {
        const m = p.mesh; this._reserve(m, n); const a = m.instanceMatrix.array, d = m.geometry.getAttribute('aInst').array;
        for (let i = 0; i < n; i++) {
          const q = L[i], e = q.e, o = i * 16, w = p.spin ? time * p.spin + e.phase : 0, c = w ? Math.cos(w) : 1, s = w ? Math.sin(w) : 0;
          a[o] = c; a[o + 1] = 0; a[o + 2] = -s; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = 1; a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = s; a[o + 9] = 0; a[o + 10] = c; a[o + 11] = 0;
          a[o + 12] = q.x; a[o + 13] = e.z * SF.CELL; a[o + 14] = q.z; a[o + 15] = 1; d[i * 2] = e.dmg; d[i * 2 + 1] = e.seed;
        }
        m.count = n; m.instanceMatrix.updateRange.count = n * 16; m.instanceMatrix.needsUpdate = true; const A = m.geometry.getAttribute('aInst'); A.updateRange.count = n * 2; A.needsUpdate = true;
      }
      g.dirty = false;
    }
    // the object at (ox, oy) was destroyed (id 0) or replaced (rubble id). Keeps this.list in step for the HUD.
    setCell(ox, oy, id) {
      const key = (oy << 7) | ox, cur = this.cells.get(key);
      if (cur) {
        const E = cur.g.entries, j = E.indexOf(cur.e); if (j >= 0) { E[j] = E[E.length - 1]; E.pop(); }
        const i = this.list.indexOf(cur.e); if (i >= 0) this.list.splice(i, 1);
        if (cur.e.id === 60) this.cloudsDirty = true;
        this.cells.delete(key); cur.g.dirty = this.dirty = true;
      }
      if (!id || id >= 64) return;
      this._add(this._entry(ox, oy, id));
    }
    // per frame: refresh the instance lists (camera moved, something changed) and turn the animated parts
    update(time, cam) {
      if (!this.group.visible) return;
      const moved = Math.abs(cam.x - this._at.x) > REBUILD || Math.abs(cam.z - this._at.z) > REBUILD;
      if (moved) this._at.set(cam.x, 0, cam.z);
      for (const g of this.groups.values()) if (moved || g.dirty || (g.entries.length && g.parts.some((p) => p.spin))) this._fill(g, this._at.x, this._at.z, time);
      this.dirty = false;
    }
    // soot and fires from the destruction's hit counters (read only): a slice of the list every call
    scanDamage(destr, fx) {
      const n = Math.min(this.list.length, 60);
      for (let k = 0; k < n; k++) {
        const e = this.list[(this.scan = (this.scan + 1) % this.list.length)]; if (!e || e.id === 60 || e.dmg >= 0.8) continue;
        const grid = (e.oy << 7) | e.ox, rec = destr.rec(e.id), hits = rec ? rec.hits & 255 : 0; if (!hits || hits >= 255 && destr.collision[grid] === 255) continue;
        const d = Math.max(0, Math.min(0.75, 1 - destr.collision[grid] / hits)); if (Math.abs(d - e.dmg) < 0.04) continue;
        e.dmg = d; const c = this.cells.get(grid); if (c) c.g.dirty = true;
        if (d > 0.45 && !e.model.includes('TREE')) { const h = (e.top - e.z) * SF.CELL; fx.setFire('d' + grid, { x: e.sx, y: e.z * SF.CELL + h * (0.35 + 0.4 * e.seed), z: e.sz, size: Math.min(7, 1.2 + h * 0.10), fire: (d - 0.4) * 1.6, smoke: 0.5 + d * 0.5, ttl: 1e9 }); }
      }
    }
    get trianglesDrawn() { let t = 0; for (const g of this.groups.values()) for (const p of g.parts) t += p.mesh.userData.tris * p.mesh.count; return t; }
    set visible(v) { this.group.visible = v; this.glass.visible = v; }
    get visible() { return this.group.visible; }
    dispose() {
      this.scene.remove(this.group); SF.gfx.fxScene.remove(this.glass);
      for (const g of this.groups.values()) for (const p of g.parts) { p.mesh.dispose(); p.mesh.geometry.dispose(); }
      this.groups.clear(); this.cells.clear();
    }
  }
  SF.ObjectLayer = ObjectLayer;
})(typeof window !== 'undefined' ? window : globalThis);
