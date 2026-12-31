// sf_objects.js — P_MAP objects drawn with the building models (sf_models_buildings.js).
// Faithful: which object sits where (the live poly_map, after Setup_Tables.c added clouds and tall trees and wrote
// collision pointers over neighbours of big objects) and its base height — object cell (ox,oy) sits on height vertex
// (2ox,2oy), z from height_map clamped at the floor (Explosion.c static_explode, World.objectBaseHeight).
// setCell(ox, oy, id) follows the destruction. Clouds (id 60) are soft particles (SF.FX.setClouds), not meshes.
// Drawing. The world wraps, so an object can be seen in several tiles, and the scene is drawn several times a picture (each shadow map, the
// water's mirror, the picture itself). Before EVERY one of these passes (SF.onPass) the layer looks through that pass's own camera: each wrap copy whose
// ball touches its view gets an instance, at the coarsest level whose missing parts are smaller than about one and a half pixels there, so nothing
// pops. A model costs its many triangles only close to the eye. Levels: 0 ULTRA close, 1 HIGH close, 2, 3 (SF.MeshBuilder.level, sf_meshbuilder.js);
// a builder is called once per level, a level that saves nothing uses the finer one. Every pass has lists of its own (PassLists) with all their
// instance values in two buffers, one for what stands and a small one for what turns, each sent once and only from its first to its last change: a buffer
// per mesh filled anew before every pass cost 1.7 ms a picture, and one buffer for both went to the card whole in every picture because the guns turn.
// A part with `aim` turns its +z to the eye (the guns that float in space).
// aInst per instance: x = damage 0..1 (read from the destruction's hit counters, or 0.8 for wrecks), y = seed.
// invented: the models, the animation of the radar dishes / pyramid cores, soot and fire on damaged objects.
(function (root) {
  'use strict';
  const SF = root.SF;
  const ROWS = 'ABCDEFGH', SPAN = 256 * SF.CELL, NOBODY = [];

  // fn(camera, pixels high, target, renderer) before every pass of this scene, after its matrices are ready; returns what takes it off again
  SF.onPass = function (scene, fn) {
    let L = scene.userData.sfPass;
    if (!L) { L = scene.userData.sfPass = new Set(); const was = scene.onBeforeRender; scene.onBeforeRender = function (r, sc, cam, rt) { was.call(this, r, sc, cam, rt); const h = rt ? (rt.viewport && rt.viewport.w) || rt.height : r.domElement.height; for (const f of L) f(cam, h, rt, r); }; }
    L.add(fn); return () => L.delete(fn);
  };

  // what one pass sees: its planes (left, right, bottom, top, near) and how many pixels a unit has. For any view that wants to leave out what nobody sees
  class PassView {
    constructor() { this.pl = new Float64Array(20); this.at = [0, 0, 0]; this.k = 1; this.wide = 1; this.slack = 0; this.persp = true; this.shadow = false; this.tol = 1.5; this.far = 0; this.base = 1; }
    set(cam, height) {
      const p = cam.projectionMatrix.elements, v = cam.matrixWorldInverse.elements, w = cam.matrixWorld.elements, L = this.pl, m = PassView.m;
      const persp = this.persp = !!cam.isPerspectiveCamera, W = persp ? 1 / this.wide : 1;      // wide, slack: a list that is to serve for several pictures takes in what stands a little outside
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) m[c * 4 + r] = p[r] * v[c * 4] + p[r + 4] * v[c * 4 + 1] + p[r + 8] * v[c * 4 + 2] + p[r + 12] * v[c * 4 + 3];
      for (let i = 0; i < 5; i++) {
        const row = i >> 1, s = (i & 1 ? -1 : 1) * (row < 2 ? W : 1), a = m[3] + s * m[row], b = m[7] + s * m[4 + row], c = m[11] + s * m[8 + row], d = m[15] + s * m[12 + row], l = Math.hypot(a, b, c) || 1;
        L[i * 4] = a / l; L[i * 4 + 1] = b / l; L[i * 4 + 2] = c / l; L[i * 4 + 3] = d / l + this.slack;
      }
      const Q = SF.gfx && SF.gfx.quality ? SF.gfx.quality.models : 1; this.shadow = !(cam.layers.mask & 1);
      this.k = p[5] * height * 0.5; this.tol = Q > 1 ? 1.3 : Q > 0 ? 1.7 : 3; this.base = Q > 1 ? 0 : 1; this.ox = w[12]; this.oy = w[13]; this.oz = w[14];
      // the place the wrap copies are counted from: the eye, or where a parallel view meets the ground
      let x = w[12], y = w[13], z = w[14];
      if (!this.persp) { const u = -p[12] / p[0], q = -p[13] / p[5]; x += w[0] * u + w[4] * q; y += w[1] * u + w[5] * q; z += w[2] * u + w[6] * q; const t = Math.abs(w[9]) > 0.02 ? (y - 35) / w[9] : 0; x -= w[8] * t; y -= w[9] * t; z -= w[10] * t; }
      this.at[0] = x; this.at[1] = y; this.at[2] = z; this.far = (this.persp ? SF.ATMOS.FOG_FAR + 60 : this.shadow ? 1400 : 3000) + this.slack;
      return this;
    }
    ball(x, y, z, r) { const L = this.pl; for (let i = 0; i < 20; i += 4) if (L[i] * x + L[i + 1] * y + L[i + 2] * z + L[i + 3] < -r) return false; return true; }
    // 0: outside, 1: an edge of the view goes through it, 2: wholly inside
    ballIn(x, y, z, r) { const L = this.pl; let s = 2; for (let i = 0; i < 20; i += 4) { const d = L[i] * x + L[i + 1] * y + L[i + 2] * z + L[i + 3]; if (d < -r) return 0; if (d < r) s = 1; } return s; }
    // the level for a thing of radius r whose middle is d away: what is missing there is smaller than tol pixels
    level(d, r) {
      const M = SF.MeshBuilder.MISS, px = this.persp ? this.k / Math.max(1, d - r * 0.6) : this.k; let l = this.base;
      while (l < 3 && M[l + 1] * SF.MODEL_SCALE * px < this.tol) l++; return l;
    }
  }
  PassView.m = new Float64Array(16);
  SF.PassView = PassView;

  // the same vertices with instance values of their own (the picture's list and the shadows' list differ)
  function sameGeometry(geo) { const g = new THREE.BufferGeometry(); for (const k in geo.attributes) if (k !== 'aInst') g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); g.boundingBox = geo.boundingBox; g.boundingSphere = geo.boundingSphere; return g; }
  SF.sameGeometry = sameGeometry;

  // The lists of one pass (a shadow map, the mirror, the picture), known by its target, and a shadow map also by its size (several may lie side by side in one target): a mesh for every part of every level
  const FL = 18;                                             // numbers an instance: its matrix, damage, seed
  const SLACK = 5, WIDE = 1.12, TURN = 0.99897, LONGEST = 60;              // a pass makes its lists for a view this much wider, and uses them until the eye has gone SLACK units (LOW: twice as far) or turned 2.6 degrees (TURN: its cosine): nobody sees a difference, and most pictures need no search. LONGEST: so many pictures at most
  const slack = () => (SF.gfx && SF.gfx.quality && SF.gfx.quality.models === 0 ? 2 * SLACK : SLACK);
  // the values of many instances in ONE buffer, and the rows between which something has changed that the card does not have yet
  class Rows {
    constructor() { this.data = new Float32Array(0); this.buf = null; this.stale = true; this.lo = 1e9; this.hi = 0; }
    make(n) { this.data = new Float32Array(n * FL).fill(NaN); this.buf = new THREE.InstancedInterleavedBuffer(this.data, FL, 1); this.buf.setUsage(THREE.DynamicDrawUsage); this.buf.onUpload(() => { this.lo = 1e9; this.hi = 0; }); this.stale = false; this.lo = 0; this.hi = n; }
    note(i) { if (i < this.lo) this.lo = i; if (i >= this.hi) this.hi = i + 1; }
    send() { if (this.hi <= this.lo) return; const r = this.buf.updateRange; r.offset = this.lo * FL; r.count = (this.hi - this.lo) * FL; this.buf.needsUpdate = true; }      // stays noted until the card has it
  }
  class PassLists {
    constructor(layer, shadow) {
      this.layer = layer; this.shadow = shadow; this.key = null; this.used = 0; this.items = []; this.index = new Map(); this.rows = [new Rows(), new Rows()];      // rows: what stands, what turns
      this.was = { p: new Float64Array(3), q: new Float64Array(6), v: -1, n: 0 }; this.spins = []; this.grown = 0; this.tol = 0; this.persp = true;      // the view these lists were made for; the parts that turn: [mesh entry, how many, entries, x, z]; how fine they turn
      this.group = new THREE.Group(); this.glass = new THREE.Group(); layer.group.add(this.group); layer.glass.add(this.glass);
      for (const g of [this.group, this.glass]) { g.visible = false; g.updateMatrixWorld = function () {}; }      // nothing in here ever moves: instances carry their places
    }
    // do the lists made a moment ago still serve? They hold a little more than the view showed (PassView: wide, slack). mark: remember this view
    still(cam, height, version, mark) {
      const W = this.was, p = cam.projectionMatrix.elements, w = cam.matrixWorld.elements, persp = !!cam.isPerspectiveCamera, u = persp ? 0 : -p[12] / p[0], q = persp ? 0 : -p[13] / p[5], x = w[12] + w[0] * u + w[4] * q, y = w[13] + w[1] * u + w[5] * q, z = w[14] + w[2] * u + w[6] * q, P = W.p, Q = W.q;
      if (mark) { P[0] = x; P[1] = y; P[2] = z; Q[0] = w[4]; Q[1] = w[5]; Q[2] = w[6]; Q[3] = w[8]; Q[4] = w[9]; Q[5] = w[10]; W.a = p[0]; W.b = p[5]; W.h = height; W.v = version; W.n = 0; W.g = SF.gfx && SF.gfx.quality; W.s = slack() * slack(); return true; }
      if (W.v !== version || ++W.n > LONGEST || W.h !== height || W.g !== (SF.gfx && SF.gfx.quality) || Math.abs(W.a - p[0]) > 1e-4 * p[0] || Math.abs(W.b - p[5]) > 1e-4 * p[5]) return false;
      const dx = x - P[0], dy = y - P[1], dz = z - P[2]; return dx * dx + dy * dy + dz * dz < W.s && Q[0] * w[4] + Q[1] * w[5] + Q[2] * w[6] > TURN && Q[3] * w[8] + Q[4] * w[9] + Q[5] * w[10] > TURN;
    }
    // the parts that turn, in every picture: guns look at the eye, dishes go round. A step that would move their rim by less than a quarter of a pixel waits: most guns are far away
    turn() {
      const R = this.rows[1], D = R.data, t = this.layer.time, ex = this.layer.eye[0], ez = this.layer.eye[1], persp = this.persp;
      for (const [it, n, E, X, Z] of this.spins) {
        const aim = !!it.part.aim, spin = it.part.spin, tol = this.tol / it.reach;
        for (let i = 0, o = it.base * FL; i < n; i++, o += FL) {
          const dx = ex - X[i], dz = ez - Z[i], d = Math.sqrt(dx * dx + dz * dz); let c = 1, s = 0; if (!aim) { const w = t * spin + E[i].phase; c = Math.cos(w); s = Math.sin(w); } else if (d > 1e-6) { c = dz / d; s = dx / d; }
          const f = Math.min(0.02, persp ? tol * d : tol); if (1 - c * D[o] - s * D[o + 8] < f * f * 0.5) continue; D[o] = D[o + 10] = c; D[o + 2] = -s; D[o + 8] = s; R.note(it.base + i);
        }
      }
      R.send();
    }
    // the mesh of a part; new ones are drawn once as a point, so that the card has them before they are needed in flight
    item(part) {
      let it = this.index.get(part); if (it) return it;
      const m = new THREE.InstancedMesh(sameGeometry(part.geo), part.solid ? this.layer.matOpaque : this.layer.matGlass, 0), rows = this.rows[part.spin || part.aim ? 1 : 0], b = part.geo.boundingBox; m.name = part.name + (this.shadow ? ':shadow' : ''); m.frustumCulled = false; m.matrixAutoUpdate = false; m.count = 0;
      if (this.shadow) m.layers.set(1); else if (!part.solid) m.renderOrder = -1;
      (part.solid ? this.group : this.glass).add(m); it = { part, mesh: m, rows, base: 0, room: Math.max(2, Math.ceil(part.seats * 0.3)), cold: true, reach: Math.max(1, Math.hypot(Math.max(-b.min.x, b.max.x), Math.max(-b.min.z, b.max.z))) }; this.index.set(part, it); this.items.push(it); rows.stale = true; return it;
    }
    // places for everybody: only when a list has outgrown its own or a mesh is new
    layout(R) {
      const L = this.items.filter((it) => it.rows === R); let n = 0; for (const it of L) { it.base = n; n += it.room; } if (!n) { R.stale = false; return; }
      for (const it of L) it.mesh.dispose();          // gives the old buffer back
      R.make(n); for (const it of L) { it.mesh.instanceMatrix = new THREE.InterleavedBufferAttribute(R.buf, 16, it.base * FL); it.mesh.geometry.setAttribute('aInst', new THREE.InterleavedBufferAttribute(R.buf, 2, it.base * FL + 16)); } this.grown++;
    }
    write(parts, lists) {
      const N = parts.length, its = this._its || (this._its = []); for (let k = 0; k < N; k++) { const L = lists[k], it = its[k] = this.item(parts[k]); if (L.n > it.room) { it.room = Math.ceil(L.n * 1.5) + 2; it.rows.stale = true; } } for (const R of this.rows) if (R.stale) this.layout(R);
      const C = SF.CELL, space = this.layer.space; this.spins.length = 0;
      for (let k = 0; k < N; k++) {
        const L = lists[k], it = its[k], m = it.mesh, n = L.n, R = it.rows, D = R.data, X = L.x, Z = L.z, E = L.e, base = it.base; if (n && R === this.rows[1]) this.spins.push([it, n, E.slice(0, n), X.slice(0, n), Z.slice(0, n)]);
        for (let i = 0, o = base * FL; i < n; i++, o += FL) {
          const e = E[i], x = X[i], z = Z[i], y = Math.fround(e.z * C), dmg = Math.fround(space ? e.dmg + 2 * Math.round(e.dmg * 125) : e.dmg);      // (space: the lamps with the program 'life' want to know)
          if (D[o + 12] === x && D[o + 14] === z && D[o + 17] === e.fs && D[o + 13] === y && D[o + 16] === dmg && D[o + 5] === 1) continue;      // (nearly always: it stands where it stood; where a turning one looks is the business of turn())
          D.fill(0, o, o + 16); D[o] = D[o + 5] = D[o + 10] = D[o + 15] = 1; D[o + 12] = x; D[o + 13] = y; D[o + 14] = z; D[o + 16] = dmg; D[o + 17] = e.fs; R.note(base + i);
        }
        const cold = it.cold && !n; if (cold) { D.fill(0, base * FL, (base + 1) * FL); D[base * FL + 15] = 1; R.note(base); }
        it.cold = false; m.count = cold ? 1 : n; m.visible = m.count > 0;
      }
      this.rows[0].send(); this.turn();
    }
    dispose() { this.layer.group.remove(this.group); this.layer.glass.remove(this.glass); for (const it of this.items) { it.mesh.dispose(); it.mesh.geometry.dispose(); } this.items.length = 0; this.index.clear(); }
  }

  class ObjectLayer {
    // slow: only the list is made; the models are built by rest(), a generator that lets go after each (the loading screen stays alive)
    constructor(world, scene, slow) {
      this.scene = scene; this.world = world;
      this.group = new THREE.Group(); this.group.name = 'objects'; this.glass = new THREE.Group(); SF.gfx.fxScene.add(this.glass);      // panes refract the finished scene: particle layer
      this.groups = new Map();   // model key -> { model, entries: [], lv: [levels], topY, midY, r, wreck }; a level: { tris, parts: [{ geo, solid, spin, tris }], n, x, z, e }
      this.cells = new Map();    // grid ref -> { g: group, e: list entry }
      this.space = world.graphics === 'SPACE'; this.eye = [0, 0]; const mats = this.space ? 'matsSpace' : 'mats', shared = ObjectLayer[mats] || (ObjectLayer[mats] = [SF.gfx.early(SF.gfx.modelMaterial({ inst: true, grime: this.space ? 0 : 1 }), { inst: true }), SF.gfx.early(SF.gfx.modelMaterial({ transparent: true, inst: true, refract: true }), { inst: true, fx: true })]);      // (nothing stands on dusty ground in space)
      this.matOpaque = shared[0]; this.matGlass = shared[1];   // one pair for the whole session, no recompiles on a map change
      this.models = (SF.SET_MODEL && SF.SET_MODEL[world.graphics]) || (world.graphics === 'EARTH' || world.graphics === 'ICE' ? SF.EL_MODEL : null);
      this.names = (SF.SET_NAMES && SF.SET_NAMES[world.graphics]) || null;
      // The object enum comes from word 3 of the planet's graphics file (Setup_Tables.c: which_graphics_set =
      // graphics_data[3]): EARTH = 0 (EL_*), ICE = models of its own on EARTH's ids and boxes (its file is a byte copy), EARTH2/SEA = 1 (ES_*),
      // CHEMICAL 2, WARRIOR 3, DEATH and PLASTIC 5 (byte copies). Models per set: SF.SET_MODEL (sf_models_buildings.js
      // for EL_*, sf_models_sets.js for the others, all on their decoded collision boxes); an id without a model (the
      // Space set, until phase 3) is massed from its own boxes (SF.autoModel). OBJECT_CLOUD (60) is the same in every set.
      this.gfx = SF.gfxFor ? SF.gfxFor(world) : null;
      this._dress(); this.list = []; this.skipped = 0; this.scan = 0; this.time = 0; this.drawn = { view: 0, shadow: 0, instances: 0 }; this._view = new PassView(); this._view.wide = WIDE; this.version = 0; this.passes = []; this.clock = 0; this.now = null;
      scene.add(this.group); this._off = SF.onPass(scene, (cam, h, rt) => this.pass(cam, h, rt)); this.count = 0;
      if (!slow) for (const G = this.rest(); !G.next().done;);
    }
    *rest() {
      const world = this.world; let n = 0;
      for (let oy = 0; oy < SF.OMAP; oy++) for (let ox = 0; ox < SF.OMAP; ox++) {
        const id = world.p(ox, oy);
        if (!id) continue;
        if (id >= 64 || this.rock(id)) { this.skipped++; continue; }   // collision pointers (248..255), no map has other ids >= 64
        this._add(this._entry(ox, oy, id)); if (this.groups.size !== n) { n = this.groups.size; yield; }
      }
      this.count = this.list.length;
      for (const m of (this.models || []).filter((q) => q && /RUBBLE/.test(q))) for (const v of (SF.MODEL_VARIANTS || {})[m] || [m]) { this._group(v); yield; }   // ready before the first explosion
    }
    // a kind with several models (SF.MODEL_VARIANTS[key] = [key, ...]) deals them out over the map: everybody takes the one that is rarest and farthest away around him. Worked
    // out once from the whole map, in its order, so a house looks the same at every start
    _dress() {
      const V = SF.MODEL_VARIANTS || {}, D = this.dress = new Map(), M = SF.OMAP, seen = []; this.plain = !!(SF.gfx.quality && SF.gfx.quality.models === 0); if (this.plain) return;      // LOW: one model a kind, forty calls fewer in a town (as the map found the quality; another one shows with the next map)
      for (let oy = 0; oy < M; oy++) for (let ox = 0; ox < M; ox++) {
        const id = this.world.p(ox, oy), m = id && id < 64 && this._modelFor(id), L = m && V[m]; if (!L) continue; let h = (Math.imul(ox, 73856093) ^ Math.imul(oy, 19349663)) >>> 0, best = 1e9, k = 0; h = (h ^ h >>> 13) >>> 0; const cost = L.map(() => 0);
        for (const s of seen) if (s.m === m) { const x = Math.abs(((s.x - ox + M * 1.5) % M) - M / 2), y = Math.abs(((s.y - oy + M * 1.5) % M) - M / 2); cost[s.k] += 1 / (1 + x * x + y * y); }
        for (let i = 0; i < L.length; i++) { const q = (h + i) % L.length; if (cost[q] < best - 1e-9) { best = cost[q]; k = q; } } seen.push({ m, k, x: ox, y: oy }); D.set((oy << 7) | ox, L[k]);
      }
    }
    _modelAt(ox, oy, id) { const m = this._modelFor(id), L = (SF.MODEL_VARIANTS || {})[m], d = L && this.dress.get((oy << 7) | ox); if (L && this.plain) return L[0]; return d && L.includes(d) ? d : L ? L[(ox * 7 + oy * 13) % L.length] : m; }      // (rubble took a house's place: by the cell)
    rock(id) { return this.world.space && id >= 9 && id <= 24 && !!SF.SpaceRocks; }      // space: sf_space_rocks.js draws them
    _modelFor(id) {
      if (id === 60) return 'CLOUD';
      if (this.models && this.models[id]) return this.models[id];
      return 'AUTO' + id;
    }
    _entry(ox, oy, id) {
      return {
        ox, oy, id, name: id === 60 ? 'CLOUD' : (this.names && this.names[id]) || ('#' + id), model: this._modelAt(ox, oy, id), x: ox * 2, y: oy * 2,
        z: this.world.objectBaseHeight(ox, oy) / SF.STEPS_PER_CELL,   // cells above floor (0 on sea: subs float at Y 0)
        top: 0, sector: (1 + Math.floor(ox / 16)) + ROWS[Math.floor(oy / 16)],
        sx: SF.sx(ox * 2), sz: SF.sz(oy * 2), phase: ((ox * 73 + oy * 151) % 360) * Math.PI / 180, seed: ((ox * 31 + oy * 17) % 97) / 97, dmg: 0, sq: 0,
        fs: Math.fround(((ox * 31 + oy * 17) % 97) / 97),      // the seed as the card keeps it
      };
    }
    _add(e) {
      this.list.push(e);
      const g = this._group(e.model); e.top = e.z + g.topY / SF.CELL; if (g.wreck) e.dmg = 0.8;
      g.entries.push(e); this.cells.set((e.oy << 7) | e.ox, { g, e }); this.squares = null; this.version++;
      if (e.id === 60) this.cloudsDirty = true;
    }
    _group(model) {
      let g = this.groups.get(model); if (g) return g;
      g = { model, entries: [], lv: [], topY: 0, midY: 0, r: 0, wreck: false }; this.groups.set(model, g);
      if (model === 'CLOUD') { g.topY = 100; return g; }
      if (!model.startsWith('AUTO')) g.wreck = !!(SF.MODELS[model] || SF.MODELS.BLOCK).wreck;
      const a = g.lv[1] = this._level(g, 1); let lo = 1e9, hi = 0, r = 0;
      for (const p of a.parts) { const b = p.geo.boundingBox; lo = Math.min(lo, b.min.y); hi = Math.max(hi, b.max.y); r = Math.max(r, Math.hypot(Math.max(-b.min.x, b.max.x), Math.max(-b.min.z, b.max.z))); }
      g.topY = Math.max(0, hi); if (a.parts.length) { g.midY = (lo + hi) / 2; g.r = Math.hypot(r, (hi - lo) / 2) * 1.04 + 0.5; }
      if (SF.gfx.quality && SF.gfx.quality.models > 1) this._ultra(g);
      for (const l of [2, 3]) { const b = this._level(g, l, g.lv[l - 1]); g.lv[l] = b; }
      return g;
    }
    // the closest level is built for ULTRA only: at the start, or one model a picture after the quality was switched
    _ultra(g) { g.lv[0] = this._level(g, 0, null, g.lv[1]); this.version++; }
    // one level of a model; one that saves less than a tenth of `finer`, or shows nothing more than `coarser`, is that one
    _level(g, lod, finer, coarser) {
      let builds; const model = g.model;
      if (model.startsWith('AUTO')) {
        const rec = this.gfx && this.gfx.statics[model.slice(4)], mb = SF.atLevel(lod, () => (rec && rec.boxes && rec.boxes.length ? SF.autoModel(rec.boxes) : null) || SF.buildingModels.BLOCK());
        builds = [{ mb, spin: 0 }];
      } else builds = (SF.MODELS[model] || SF.MODELS.BLOCK).parts.map((p) => ({ mb: SF.atLevel(lod, () => SF.buildingModels[p.build](...(p.args || []))), spin: p.spin || 0, aim: p.aim }));
      if (lod === 1 && !g.wreck) g.lamps = [].concat(...builds.map((b) => (b.spin || b.aim ? [] : b.mb.lamps || []))).sort((a, b) => b.power * b.radius - a.power * a.radius).slice(0, 24);
      if (lod === 1 && !g.wreck) { g.plumes = [].concat(...builds.map((b) => b.mb.plumes || [])); g.beams = [].concat(...builds.map((b) => b.mb.beams || [])); }
      const tris = builds.reduce((t, b) => t + b.mb.indices.length / 3, 0); if (finer && tris > finer.tris * 0.9) return finer; if (coarser && tris <= coarser.tris) return coarser;
      const L = { lod, tris, parts: [], n: 0, x: [], z: [], e: [] }, seats = Math.max(4, g.entries.length || this._many(model));
      for (const b of builds) {
        const geoms = b.mb.toGeometry(SF.MODEL_SCALE);
        for (const kind of ['opaque', 'translucent']) { const geo = geoms[kind], solid = kind === 'opaque'; if (geo) L.parts.push({ geo, solid, spin: b.spin, aim: b.aim, tris: geo.index.count / 3, name: model + ':' + lod + (solid ? '' : ':glass'), seats }); }
      }
      return L;
    }
    // how many objects of the map use a model (its first list gets room for a part of them)
    _many(model) { if (!this._count) { this._count = new Map(); for (let oy = 0; oy < SF.OMAP; oy++) for (let ox = 0; ox < SF.OMAP; ox++) { const id = this.world.p(ox, oy); if (id && id < 64) { const m = this._modelAt(ox, oy, id); this._count.set(m, (this._count.get(m) || 0) + 1); } } } return this._count.get(model) || 0; }
    // the lists of the pass that draws into this target; those of a target that is gone (another resolution) go to the next new one
    _lists(shadow, rt, cam) {
      const key = rt || 'page', wide = shadow ? Math.round(Math.log2(Math.abs(cam.projectionMatrix.elements[0]) || 1) * 8) : 0; let S = null; this.clock++;
      for (const q of this.passes) if (q.shadow === shadow && q.key === key && q.wide === wide) S = q;
      if (!S) for (const q of this.passes) if (q.shadow === shadow && this.clock - q.used > 40) { S = q; break; }
      if (!S) this.passes.push(S = new PassLists(this, shadow));
      S.key = key; S.wide = wide; S.used = this.clock; for (const q of this.passes) { q.group.visible = q === S; q.glass.visible = q === S && !shadow; } return this.now = S;
    }
    // the map in squares of 128 units with a ball round everything that stands in one: a square nobody sees needs no look at its houses. Made anew when something was built or fell
    _squares() {
      const Q = this.squares = { n: 0, b: [], num: null, dx: null, dz: null, in: null }, at = new Map(), S = 128;
      for (const g of this.groups.values()) { if (!g.lv.length) continue; const r = Math.max(g.r, g.own || 0);      // (own: a tree the plants of sf_flora.js draw just now)
        for (const e of g.entries) {
          const k = Math.floor(e.sx / S) * 4096 + Math.floor(e.sz / S), y = e.z * SF.CELL + g.midY; let i = at.get(k); if (i === undefined) { i = Q.n++; at.set(k, i); Q.b.push([1e9, -1e9, 1e9, -1e9, 1e9, -1e9]); } const b = Q.b[i]; e.sq = i;
          b[0] = Math.min(b[0], e.sx - r); b[1] = Math.max(b[1], e.sx + r); b[2] = Math.min(b[2], y - r); b[3] = Math.max(b[3], y + r); b[4] = Math.min(b[4], e.sz - r); b[5] = Math.max(b[5], e.sz + r);
        } }
      Q.b = Q.b.map((b) => [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2, (b[4] + b[5]) / 2, Math.hypot(b[1] - b[0], b[3] - b[2], b[5] - b[4]) / 2 + 0.01]); Q.num = new Uint8Array(Q.n); Q.dx = new Float64Array(Q.n * 9); Q.dz = new Float64Array(Q.n * 9); Q.in = new Uint8Array(Q.n * 9); return Q;
    }
    // before every pass: who is in its view, and at which level
    pass(cam, height, rt) {
      if (!this.group.visible) return; if (cam.isPerspectiveCamera && cam.layers.mask & 1) { this.eye[0] = cam.matrixWorld.elements[12]; this.eye[1] = cam.matrixWorld.elements[14]; } const S = this._lists(!(cam.layers.mask & 1), rt, cam); if (S.still(cam, height, this.version)) { if (S.spins.length) S.turn(); return; }
      this._view.slack = slack(); const V = this._view.set(cam, height), cx = V.at[0], cz = V.at[2], far = V.far, C = SF.CELL, tp = this._tp || (this._tp = []), tl = this._tl || (this._tl = []); let tris = 0, count = 0; tp.length = tl.length = 0;
      const Q = this.squares || this._squares(), num = Q.num, dx = Q.dx, dz = Q.dz, inn = Q.in;
      for (let i = 0; i < Q.n; i++) {                        // which copies of a square of the world touch the view (the world wraps): what they are moved by, and whether they lie wholly inside
        const b = Q.b[i], x0 = Math.round((cx - b[0]) / SPAN) * SPAN, z0 = Math.round((cz - b[2]) / SPAN) * SPAN, R = b[3]; let n = i * 9;
        for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const x = b[0] + x0 + p * SPAN, z = b[2] + z0 + q * SPAN, d = Math.sqrt((x - cx) * (x - cx) + (z - cz) * (z - cz)); if (d - R > far + (V.persp ? 0 : R)) continue; const s = V.ballIn(x, b[1], z, R); if (!s) continue; dx[n] = x0 + p * SPAN; dz[n] = z0 + q * SPAN; inn[n++] = s === 2 && d + R < far ? 2 : 1; }
        num[i] = n - i * 9;
      }
      for (const g of this.groups.values()) {
        const G = g.lv; if (!G.length) continue; for (const l of G) if (l) l.n = 0; const r = g.r, max = far + (V.persp ? 0 : r), E = r < 0 ? NOBODY : g.entries, mid = g.midY;      // r < 0: sf_flora.js draws this tree; its own lists have to be written empty, else the last ones stay in the picture

        for (let i = 0; i < E.length; i++) {
          const e = E[i], b = e.sq, n = num[b]; if (n === 0) continue; const y = e.z * C + mid;
          for (let k = b * 9, end = k + n; k < end; k++) {      // places are exact numbers: the same copy keeps the same bytes
            const x = e.sx + dx[k], z = e.sz + dz[k]; if (inn[k] < 2) { const X = x - cx, Z = z - cz; if (X * X + Z * Z > max * max || !V.ball(x, y, z, r)) continue; }
            let l = V.base; if (V.persp) { const X = x - V.ox, Y = y - V.oy, Z = z - V.oz; l = V.level(Math.sqrt(X * X + Y * Y + Z * Z), r); } else l = V.level(0, r); if (!G[l]) l = 1; const L = G[l], m = L.n++; L.x[m] = x; L.z[m] = z; L.e[m] = e;
          }
        }
        for (let i = 0; i < 4; i++) { const L = G[i]; if (!L || (i && L === G[i - 1])) continue; for (const p of L.parts) if (p.solid || !V.shadow) { tp.push(p); tl.push(L); tris += p.tris * L.n; } count += L.n; }
      }
      S.tol = 0.25 / V.k; S.persp = V.persp; S.write(tp, tl); S.still(cam, height, this.version, true); this.drawn[V.shadow ? 'shadow' : 'view'] = tris; if (!V.shadow) this.drawn.instances = count;
    }
    // the object at (ox, oy) was destroyed (id 0) or replaced (rubble id). Keeps this.list in step for the HUD.
    setCell(ox, oy, id) {
      const key = (oy << 7) | ox, cur = this.cells.get(key);
      if (cur) {
        const E = cur.g.entries, j = E.indexOf(cur.e); if (j >= 0) { E[j] = E[E.length - 1]; E.pop(); } this.squares = null; this.version++;
        const i = this.list.indexOf(cur.e); if (i >= 0) this.list.splice(i, 1);
        if (cur.e.id === 60) this.cloudsDirty = true;
        this.cells.delete(key);
      }
      if (!id || id >= 64 || this.rock(id)) return;
      this._add(this._entry(ox, oy, id));
    }
    // per frame: the time of the turning parts; the lists are made in pass()
    update(time) {
      this.time = time; if (SF.textures && SF.textures.follow) SF.textures.follow();
      if (SF.gfx.quality.models > 1) for (const g of this.groups.values()) if (g.lv[1] && !g.lv[0]) { this._ultra(g); break; }
    }
    // the lamps the models have noted (k._note in sf_kit.js) shine on what stands around them: ULTRA only, there the list of lights has room for 250. Every frame, from the hook below
    shine(cam) {
      const G = SF.gfx, L = G && G.lights; if (!L || !L.put || this.space || !(G.quality.light > 1) || !this.group.visible) return; const S = SF.MODEL_SCALE, x0 = cam.position.x, y0 = cam.position.y, z0 = cam.position.z; let n = 220;
      for (const g of this.groups.values()) {
        const Q = g.lamps; if (!Q || !Q.length || !g.entries.length) continue; const reach = 150 + g.r;
        for (const e of g.entries) {
          const x = e.sx - Math.round((e.sx - x0) / SPAN) * SPAN, z = e.sz - Math.round((e.sz - z0) / SPAN) * SPAN, y = e.z * SF.CELL, d = Math.hypot(x - x0, y + g.midY - y0, z - z0); if (d > reach || e.dmg > 0.6) continue; const far = d > g.r + 60;
          for (const b of g.beams || []) for (const q of [1, -1]) { const w = (this.time * b.speed + e.seed) * 6.2831853, u = Math.sin(w) * q * S, v = Math.cos(w) * q * S, h = y + b.at[1] * S; L.put(x + u * 9, h, z + v * 9, b.radius * S, b.color[0], b.color[1], b.color[2], b.power, x + u * b.length, h - b.length * 0.13 * S, z + v * b.length); }      // a lighthouse: two beams that turn with its lens (the mover's own angle)
          for (const l of Q) { if (far && l.radius < 20) break; const p = l.power * 0.8 * SF.lampLevel(l.lamp, this.time); if (p > 0.04) L.put(x + l.at[0] * S, y + l.at[1] * S, z + l.at[2] * S, l.radius * S, l.color[0], l.color[1], l.color[2], p); if (--n <= 0) return; }
        }
      }
    }
    // chimneys that work: light steam that drifts away, one to three puffs a second each, within 45 cells (not on LOW)
    breathe(cam, dt, fx) {
      if (!fx || !fx.add || !(dt > 0) || this.space || !(SF.gfx.quality.models > 0) || !this.group.visible) return; const S = SF.MODEL_SCALE, x0 = cam.position.x, z0 = cam.position.z, R = Math.random;
      for (const g of this.groups.values()) {
        const Q = g.plumes; if (!Q || !Q.length) continue;
        for (const e of g.entries) {
          const x = e.sx - Math.round((e.sx - x0) / SPAN) * SPAN, z = e.sz - Math.round((e.sz - z0) / SPAN) * SPAN; if (e.dmg > 0.6 || Math.hypot(x - x0, z - z0) > 360) continue; if ((e.puff = (e.puff || 0) - dt) > 0) continue;
          const p = Q[Math.floor(R() * Q.length)], s = p.size * S; e.puff = (0.34 + 0.3 * R()) / p.much; const c = 0.50 + 0.12 * R(), q = p.tint || [1, 1, 1.03];
          fx.add(x + p.at[0] * S, e.z * SF.CELL + p.at[1] * S, z + p.at[2] * S, { v: [0.9 + R() * 0.6, 3.6 + R() * 1.6, 0.5 + R() * 0.5], s0: s * 0.55, s1: s * (2.6 + 1.6 * R()), life: 5 + 3 * R(), c: [c * q[0], c * q[1], c * q[2]], a: 0.34 * (0.5 + 0.5 * p.much), grav: -0.15, drag: 0.3, f0: 0.15 });
        }
      }
    }
    // the two beams of a lighthouse, soft light in the air that turns with its lens; only as far as the sky is dark (not on LOW). Drawn anew every frame, for one frame
    sweep(cam, dt, fx) {
      if (!fx || !fx.spawnBeam || !(dt > 0) || this.space || !(SF.gfx.quality.models > 0) || !this.group.visible) return; const H = SF.gfx.look && SF.gfx.look.horizon, dark = H ? Math.min(1, Math.max(0, 1.12 - (0.2126 * H[0] + 0.7152 * H[1] + 0.0722 * H[2]) * 2.6)) : 0; if (dark < 0.03) return; const S = SF.MODEL_SCALE, N = 14;
      for (const g of this.groups.values()) for (const b of g.beams || []) for (const e of g.entries) {
        const x = e.sx - Math.round((e.sx - cam.position.x) / SPAN) * SPAN, z = e.sz - Math.round((e.sz - cam.position.z) / SPAN) * SPAN, y = e.z * SF.CELL + b.at[1] * S, w = (this.time * b.speed + e.seed) * 6.2831853; if (e.dmg > 0.6 || Math.hypot(x - cam.position.x, z - cam.position.z) > 420) continue;
        for (const q of [1, -1]) { const u = Math.sin(w) * q * S, v = Math.cos(w) * q * S; for (let i = 0; i < N; i++) { const a = 3 + b.length * i / N, c = 3 + b.length * (i + 1) / N, k = 1 - i / N; fx.spawnBeam(x + u * a, y - a * 0.02 * S, z + v * a, x + u * c, y - c * 0.02 * S, z + v * c, (3.4 + 13 * (i + 0.5) / N) * S, b.color[0] * 2.6, b.color[1] * 2.6, b.color[2] * 2.6, dt * 0.9, dark * 0.8 * k * (0.35 + 0.65 * k), 1); } }
      }
    }
    // soot and fires from the destruction's hit counters (read only): a slice of the list every call
    scanDamage(destr, fx) {
      const n = Math.min(this.list.length, 60);
      for (let k = 0; k < n; k++) {
        const e = this.list[(this.scan = (this.scan + 1) % this.list.length)]; if (!e || e.id === 60 || e.dmg >= 0.8) continue;
        const grid = (e.oy << 7) | e.ox, rec = destr.rec(e.id), hits = rec ? rec.hits & 255 : 0; if (!hits || hits >= 255 && destr.collision[grid] === 255) continue;
        const d = Math.max(0, Math.min(0.75, 1 - destr.collision[grid] / hits)); if (Math.abs(d - e.dmg) < 0.04) continue;
        e.dmg = d; this.version++;
        if (d > 0.45 && !e.model.includes('TREE')) { const h = (e.top - e.z) * SF.CELL; fx.setFire('d' + grid, { x: e.sx, y: e.z * SF.CELL + h * (0.35 + 0.4 * e.seed), z: e.sz, size: Math.min(7, 1.2 + h * 0.10), fire: (d - 0.4) * 1.6, smoke: 0.5 + d * 0.5, ttl: 1e9 }); }
      }
    }
    get trianglesDrawn() { return this.drawn.view; }
    *meshes() { for (const S of this.passes) for (const it of S.items) yield it.mesh; }
    set visible(v) { this.group.visible = v; this.glass.visible = v; }
    get visible() { return this.group.visible; }
    dispose() {
      this._off(); this.scene.remove(this.group); SF.gfx.fxScene.remove(this.glass);
      for (const S of this.passes) S.dispose(); this.passes.length = 0; this.now = null; this.groups.clear(); this.cells.clear();
    }
  }
  SF.ObjectLayer = ObjectLayer; if (SF.addPart) SF.addPart({ name: 'house lamps', frame(app, cam, dt) { if (app.objects && app.objects.shine && cam) { app.objects.shine(cam); app.objects.breathe(cam, dt, app.fx); app.objects.sweep(cam, dt, app.fx); } } });
})(typeof window !== 'undefined' ? window : globalThis);
