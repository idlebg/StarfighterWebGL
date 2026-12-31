// sf_terrain.js — terrain mesh from H_MAP: one 257x257-vertex tile (vertex 256 repeats vertex 0, so the
// wrap is exact), drawn as 3x3 instances sharing one geometry, plus a water plane at floor level (17).
// fillRect() rebuilds positions/normals/colours for a cell rectangle; the initial build is a full fill and
// M2 (dent_ground) will call it with dirty rectangles.
(function (root) {
  'use strict';
  const SF = root.SF;
  const N = 257;                 // vertices per side

  // invented: palettes. 'natural' = lit, coloured by tile class / height / slope.
  // 'preview' = the legend of docs/maps/*.png (unlit), used to check the map against the previews.
  const C = {
    seaDeep: [0.07, 0.12, 0.17], seaShallow: [0.48, 0.46, 0.33],
    pad: [0.50, 0.50, 0.47],
    grassLow: [0.25, 0.45, 0.17], grassHigh: [0.33, 0.43, 0.20],
    rock: [0.44, 0.38, 0.30], rockHigh: [0.56, 0.53, 0.48], snow: [0.80, 0.82, 0.86],
    // preview PNG legend (docs/maps/README.md): h<17 (20,40,90), h==17 (20,40,158), land (60,110,50)->lighter
    pvDeep: [20 / 255, 40 / 255, 90 / 255], pvFloor: [20 / 255, 40 / 255, 158 / 255],
    pvLandLo: [60 / 255, 110 / 255, 50 / 255], pvLandHi: [142 / 255, 176 / 255, 143 / 255],
  };
  function s2l(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function mix(out, a, b, t) { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; return out; }

  class Terrain {
    constructor(world, scene) {
      this.world = world; this.scene = scene; this.palette = 'natural';
      const CELL = SF.CELL;
      const g = this.geometry = new THREE.BufferGeometry();
      this.pos = new Float32Array(N * N * 3);
      this.nrm = new Float32Array(N * N * 3);
      this.col = new Float32Array(N * N * 3);
      this.mask = new Float32Array(N * N * 3);   // (pad, rock, sea) 0/1 per vertex, for the terrain shader
      this.tile = new Float32Array(N * N);       // SF.TILE_* class per vertex (tactical map)
      this.orig = new Float32Array(N * N);       // original Y before any digging (crater depth in the shader)
      // the shaders' view of the world: cell texture, smooth shore, terrain shadows, sky visibility (sf_fields.js)
      this.fields = SF.gfx.fields; this.fields.setWorld(world);
      SF.gfx.setPlanet(world.graphics, SF.skyFor ? SF.skyFor(world.name) : null);   // the planet's ground under its mission's sky
      const geo = SF.geology(), low = SF.lowland(); geo.setWorld(world, SF.gfx.look); if (!world.space) low.ready(geo.W.style); this.fields.onRect = (x, y, w, h) => { geo.dirty(x, y, w, h); low.dirty(x, y, w, h); }; this.fields.after = () => { SF.matgen.finish(); geo.update(); low.update(); SF.sea().render(); };      // the relief (sf_geology.js), LOW's picture of the ground (sf_lowland.js); both are made from the pictures of the materials, so these come first, whoever asks
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const k = (j * N + i) * 3; this.pos[k] = SF.sx(i); this.pos[k + 2] = SF.sz(j);   // X = -x, Z = y (sf_core.js)
      }
      // two triangles per cell, split on the (x+1,y)-(x,y+1) diagonal (World.meshHeight uses the same split)
      const idx = new Uint32Array(256 * 256 * 6);
      let q = 0;
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const a = y * N + x, b = a + 1, d = a + N, c = d + 1;
        idx[q++] = a; idx[q++] = b; idx[q++] = d;   // counter-clockwise seen from above (X = -x flips the order)
        idx[q++] = b; idx[q++] = c; idx[q++] = d;
      }
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      this.aPos = new THREE.BufferAttribute(this.pos, 3); this.aPos.setUsage(THREE.DynamicDrawUsage);
      this.aNrm = new THREE.BufferAttribute(this.nrm, 3); this.aNrm.setUsage(THREE.DynamicDrawUsage);
      this.aCol = new THREE.BufferAttribute(this.col, 3); this.aCol.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', this.aPos); g.setAttribute('normal', this.aNrm); g.setAttribute('color', this.aCol);
      this.aMask = new THREE.BufferAttribute(this.mask, 3); this.aMask.setUsage(THREE.DynamicDrawUsage);
      this.aTile = new THREE.BufferAttribute(this.tile, 1); this.aTile.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aMask', this.aMask); g.setAttribute('aTile', this.aTile);
      // fixed bounds covering any height 0..255, so digging never invalidates culling
      g.boundingBox = new THREE.Box3(new THREE.Vector3(SF.sx(256), SF.heightToCells(0) * CELL, 0),
        new THREE.Vector3(0, SF.heightToCells(255) * CELL, SF.sz(256)));
      g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());

      this.matLit = SF.terrainMaterial();                         // 'natural': the lit terrain (sf_terrain_shader.js)
      this.matFlat = Terrain.flat || (Terrain.flat = new THREE.MeshBasicMaterial({ vertexColors: true }));   // 'preview': docs/maps PNG legend

      // 3x3 tiles: the camera always lives in tile (0,0) (positions wrap to 0..256), and the visible range is
      // far below one tile, so fixed neighbours at +-256 cells cover every view.
      this.group = new THREE.Group(); this.tiles = [];
      for (let tz = -1; tz <= 1; tz++) for (let tx = -1; tx <= 1; tx++) {
        const m = new THREE.Mesh(g, this.matLit);
        m.position.set(tx * 256 * CELL, 0, tz * 256 * CELL);
        m.matrixAutoUpdate = false; m.updateMatrix();
        m.userData.tile = [tx, tz];
        this.group.add(m); this.tiles.push(m);
      }
      scene.add(this.group);

      // water plane a little under the floor (SF.WATER_Y), spanning all 9 tiles
      const wg = new THREE.PlaneGeometry(768 * CELL, 768 * CELL);
      wg.rotateX(-Math.PI / 2);
      this.water = new THREE.Mesh(wg, SF.waterMaterial());
      this.water.position.set(SF.sx(128), SF.WATER_Y, SF.sz(128));
      this.water.renderOrder = 1;
      scene.add(this.water);
      SF.gfx.water = this.water;

      this.fillRect(0, 0, 255, 255);
      for (let i = 0; i < N * N; i++) this.orig[i] = this.pos[i * 3 + 1];
      g.setAttribute('aOrig', new THREE.BufferAttribute(this.orig, 1));
      if (world.space) this.group.visible = this.water.visible = false;      // no ground in space (sf_space.js draws the world there)
    }

    // render height in steps for vertex (x, y): the true height, except the sea bed, which is drawn deeper the
    // farther it is from the shore (the original's is flat), and coast tiles, which dip to the water line
    rh(x, y) { return this.fields.renderY(x, y) + SF.FLOOR; }

    colour(x, y, out) {
      const w = this.world, h = w.h(x, y);
      if (this.palette === 'preview') {
        if (h < SF.FLOOR) return mix(out, C.pvDeep, C.pvDeep, 0);
        if (h === SF.FLOOR) return mix(out, C.pvFloor, C.pvFloor, 0);
        return mix(out, C.pvLandLo, C.pvLandHi, Math.min(1, (h - 18) / 130));
      }
      const s = w.s(x, y), cls = SF.tileClass(s);
      if (h < SF.FLOOR) return mix(out, C.seaDeep, C.seaShallow, Math.pow(h / 16, 1.6));
      if (h === SF.FLOOR) {
        if (cls === SF.TILE_SEA) return mix(out, C.seaDeep, C.seaShallow, 0.85);
        if (cls === SF.TILE_GRASS) return mix(out, C.grassLow, C.grassLow, 0);
        // pads / roads: one concrete tone, faint per-tile variation hints at the original markings
        mix(out, C.pad, C.pad, 0);
        const pv = 1 + ((s * 13) % 5 - 2) * 0.03;
        out[0] *= pv; out[1] *= pv; out[2] *= pv;
        return out;
      }
      // land: slope = steepest step to the 4 neighbours (max 16 once dent_ground has touched it)
      const sl = Math.max(Math.abs(w.h(x + 1, y) - h), Math.abs(w.h(x - 1, y) - h),
        Math.abs(w.h(x, y + 1) - h), Math.abs(w.h(x, y - 1) - h));
      const t = Math.min(1, (h - 18) / 110);
      if (cls === SF.TILE_ROCK) mix(out, C.rock, C.rockHigh, t);
      else mix(out, C.grassLow, C.grassHigh, t);
      const st = Math.min(1, sl / 14);
      if (st > 0.35) mix(out, out, C.rock, (st - 0.35) * 0.9);
      if (h > 165) mix(out, out, C.snow, Math.min(0.85, (h - 165) / 50));
      // per-tile variant shimmer so the 3 grass / 6 rock tiles read as texture
      const v = 1 + ((s * 37) % 7 - 3) * 0.012;
      out[0] *= v; out[1] *= v; out[2] *= v;
      return out;
    }

    // Rebuild vertices for height cells x0..x1, y0..y1 (inclusive, may wrap past 255), plus a 1-cell border
    // for normals. Vertex 256 on either axis mirrors vertex 0.
    fillRect(x0, y0, x1, y1) {
      const CELL = SF.CELL, k8 = CELL / SF.STEPS_PER_CELL, tmp = [0, 0, 0];
      let w = (x1 - x0) + 3, hgt = (y1 - y0) + 3;
      if (w > 256) w = 256; if (hgt > 256) hgt = 256;
      const full = w >= 256 && hgt >= 256;
      this.fields.setRect(x0 - 1, y0 - 1, w, hgt);
      for (let jj = 0; jj < hgt; jj++) {
        const y = (y0 - 1 + jj) & 255;
        for (let ii = 0; ii < w; ii++) {
          const x = (x0 - 1 + ii) & 255;
          const Y = SF.heightToCells(this.rh(x, y)) * CELL;
          // normal from central differences (wrapping), in scene units
          const dX = (this.rh(x + 1, y) - this.rh(x - 1, y)) * k8 / (2 * CELL);
          const dZ = (this.rh(x, y + 1) - this.rh(x, y - 1)) * k8 / (2 * CELL);
          const il = 1 / Math.sqrt(dX * dX + 1 + dZ * dZ);
          const hh = this.world.h(x, y), cls = SF.tileClass(this.world.s(x, y));
          const mPad = hh === SF.FLOOR && cls === SF.TILE_PAD ? 1 : 0, mRock = cls === SF.TILE_ROCK ? 1 : 0;
          const mSea = hh < SF.FLOOR || (hh === SF.FLOOR && cls === SF.TILE_SEA) ? 1 : 0;
          this.colour(x, y, tmp);
          // palette is authored in sRGB; three r158 works in linear space and converts back on output
          tmp[0] = s2l(tmp[0]); tmp[1] = s2l(tmp[1]); tmp[2] = s2l(tmp[2]);
          for (let rep = 0; rep < 4; rep++) {        // (x,y), (x+256,y), (x,y+256), (x+256,y+256)
            const vi = x + ((rep & 1) ? 256 : 0), vj = y + ((rep & 2) ? 256 : 0);
            if (vi > 256 || vj > 256) continue;
            if ((rep & 1) && x !== 0) continue;
            if ((rep & 2) && y !== 0) continue;
            const k = (vj * N + vi) * 3;
            this.pos[k + 1] = Y;
            this.nrm[k] = dX * il; this.nrm[k + 1] = il; this.nrm[k + 2] = -dZ * il;   // d/dX = -d/dx (X = -x)
            this.col[k] = tmp[0]; this.col[k + 1] = tmp[1]; this.col[k + 2] = tmp[2];
            this.mask[k] = mPad; this.mask[k + 1] = mRock; this.mask[k + 2] = mSea;
            this.tile[k / 3] = cls;
          }
        }
      }
      // upload: whole buffers on a full rebuild, else the vertex rows touched (rows wrap -> just upload all)
      let off = 0, cnt = -1;
      if (!full) {
        const r0 = (y0 - 1) & 255, r1 = r0 + hgt - 1;
        if (r1 <= 255 && ((y0 - 1) & 255) !== 0) { off = r0 * N * 3; cnt = (r1 - r0 + 1) * N * 3; }
      }
      for (const a of [this.aPos, this.aNrm, this.aCol, this.aMask]) {
        a.updateRange.offset = off; a.updateRange.count = cnt; a.needsUpdate = true;
      }
      this.aTile.updateRange.offset = off / 3; this.aTile.updateRange.count = cnt < 0 ? -1 : cnt / 3; this.aTile.needsUpdate = true;
    }

    setPalette(p) {
      this.palette = p;
      const mat = p === 'preview' ? this.matFlat : this.matLit;
      for (const m of this.tiles) m.material = mat;
      this.fillRect(0, 0, 255, 255);
    }

    // debug: the wrap seam is exact when vertex 256 equals vertex 0 on every row/column
    seamError() {
      const span = 256 * SF.CELL;
      let err = 0;
      const cmp = (a, b, axis, sign) => {   // vertex a vs b, b shifted by one tile along scene `axis` (0=X, 2=Z)
        for (let c = 0; c < 3; c++) {
          err = Math.max(err, Math.abs(this.pos[b * 3 + c] - (c === axis ? sign * span : 0) - this.pos[a * 3 + c]),
            Math.abs(this.nrm[a * 3 + c] - this.nrm[b * 3 + c]), Math.abs(this.col[a * 3 + c] - this.col[b * 3 + c]));
        }
      };
      for (let j = 0; j < N; j++) cmp(j * N, j * N + 256, 0, -1);
      for (let i = 0; i < N; i++) cmp(i, 256 * N + i, 2, 1);
      return err;
    }

    dispose() {
      this.scene.remove(this.group); this.scene.remove(this.water);
      this.geometry.dispose();                                   // the materials are shared by every map
      this.water.geometry.dispose(); if (SF.gfx.water === this.water) SF.gfx.water = null;
    }
  }
  SF.Terrain = Terrain;

  // Placeholder markers for P_MAP objects (red boxes, like the preview PNGs) until M3 brings real models.
  // invented: size/colour. Position is faithful: object cell (ox,oy) sits on height vertex (2ox,2oy).
  class ObjectMarkers {
    constructor(world, scene) {
      this.scene = scene;
      const list = [];
      for (let oy = 0; oy < 128; oy++) for (let ox = 0; ox < 128; ox++) {
        const t = world.p(ox, oy);
        if (t) list.push([ox, oy, t]);
      }
      this.count = list.length;
      const CELL = SF.CELL;
      this.geo = new THREE.BoxGeometry(1.2 * CELL, 1.6 * CELL, 1.2 * CELL); this.geo.translate(0, 0.8 * CELL, 0);
      this.mat = new THREE.MeshLambertMaterial({ color: 0xff3c3c });
      this.matSoft = new THREE.MeshLambertMaterial({ color: 0xdddddd, transparent: true, opacity: 0.5 });
      this.group = new THREE.Group();
      const hard = list.filter(e => e[2] < 64), soft = list.filter(e => e[2] >= 64);   // >= 64: clouds etc.
      const m4 = new THREE.Matrix4();
      const build = (arr, mat) => {
        if (!arr.length) return;
        let shared = null;
        for (let tz = -1; tz <= 1; tz++) for (let tx = -1; tx <= 1; tx++) {
          const im = new THREE.InstancedMesh(this.geo, mat, arr.length);
          if (!shared) {
            arr.forEach((e, i) => {
              m4.makeTranslation(SF.sx(e[0] * 2), world.objectBaseHeight(e[0], e[1]) / SF.STEPS_PER_CELL * CELL, SF.sz(e[1] * 2));
              im.setMatrixAt(i, m4);
            });
            shared = im.instanceMatrix;
          } else im.instanceMatrix = shared;
          im.position.set(tx * 256 * CELL, 0, tz * 256 * CELL);
          im.frustumCulled = false;
          this.group.add(im);
        }
      };
      build(hard, this.mat); build(soft, this.matSoft);
      scene.add(this.group);
    }
    set visible(v) { this.group.visible = v; }
    get visible() { return this.group.visible; }
    dispose() { this.scene.remove(this.group); this.geo.dispose(); this.mat.dispose(); this.matSoft.dispose(); }
  }
  SF.ObjectMarkers = ObjectMarkers;
})(typeof window !== 'undefined' ? window : globalThis);
