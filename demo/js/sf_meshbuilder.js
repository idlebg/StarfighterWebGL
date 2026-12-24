// sf_meshbuilder.js — declarative procedural mesh builder (transform stack, boxes, cylinders, lofted hulls...).
// from antigravity/src/mesh_builder.js, copied verbatim (SF.math.mat4 -> SF.ag.mat4) except the addCylinder side-wall
// winding (fixed, see there) and upload(gl), which is
// replaced by toGeometry() -> THREE.BufferGeometry. Vertex = position, normal, uv, aColor (rgba), aMat
// (emissive, roughness, glass, texId: the list is at the head of sf_textures.js) — read by SF.gfx model material.
//
// Ours, on top (all of it optional, `verts` keeps its 16 floats a vertex):
// * LEVELS. `mb.lod`: 0 = ULTRA close, 1 = HIGH close, 2 = middle, 3 = far. SF.MeshBuilder.level is the level new builders start with; whoever
//   draws a model sets it with SF.atLevel(l, fn) and calls the same builder again. From level 2 on, boxes, cylinders and balls smaller than
//   MISS[lod] model units (16 = one cell, 1 = about a metre) are left out by themselves and round things get fewer sides, so an old model has its
//   levels without a line of its own. A builder that wants more asks mb.lod (sf_kit.js does). A lower level never sticks out over a finer one.
//   mb.miss: a number of its own instead of MISS[lod], for a level in between (few sides, but what is needed near: LOW's close level of the big ships).
// * THE FACE. `ext`, 8 floats a vertex beside `verts` (filled with defaults where somebody pushed raw vertices): the distance of the point to the
//   four edges of its flat face in model units (left, right, bottom, top; + 500: an inner corner, 1000 and more: no edge there), then
//   the open sky 0..1 (1 = free, less = in a hollow), the lamp's program (SF.lamp, sf_kit.js), the mover (SF.mover, same file) and
//   the age 0..1 (how much weather and hands have done to it). The surface shader makes worn edges, bevels, rivets, dirt in corners from it. addQuad and the boxes write it by themselves.
(function (SF) {
  'use strict';

  const MISS = [0, 0.25, 0.9, 2.8], FAR_EDGE = 1000, FACE_MAX = 1310.7,      // the largest distance a vertex can carry (steps of 2 cm at its ends)
     NONE = [FAR_EDGE, FAR_EDGE, FAR_EDGE, FAR_EDGE], PLAIN = [FAR_EDGE, FAR_EDGE, FAR_EDGE, FAR_EDGE, 1, 0, 0, 0];

  class MeshBuilder {
    constructor(lod) {
      this.verts = [];
      this.indices = [];
      this.ext = []; this.lod = lod === undefined ? MeshBuilder.level : lod;
      this.edges = null;            // null: addQuad measures; an array: these four numbers for the next quads (see quadEdges)
      this.open = 1; this.lamp = 0; this.mover = 0; this.age = 0;
      this.stack = [SF.ag.mat4.create()];
      this.color = [1, 1, 1, 1];
      this.mat = [0, 0.5, 0, 0];
      this.uvScale = [1, 1];
    }

    push() {
      this.stack.push(new Float32Array(this.stack[this.stack.length - 1]));
      return this;
    }

    pop() {
      if (this.stack.length > 1) this.stack.pop();
      return this;
    }

    _mulLocal(localMat) {
      const top = this.stack[this.stack.length - 1];
      SF.ag.mat4.multiply(top, top, localMat);
      return this;
    }

    translate(x, y, z) {
      const m = SF.ag.mat4.create();
      m[12] = x; m[13] = y; m[14] = z;
      return this._mulLocal(m);
    }

    scale(x, y = x, z = x) {
      const m = SF.ag.mat4.create();
      m[0] = x; m[5] = y; m[10] = z;
      return this._mulLocal(m);
    }

    rotateX(rad) {
      const c = Math.cos(rad), s = Math.sin(rad);
      const m = SF.ag.mat4.create();
      m[5] = c; m[6] = s; m[9] = -s; m[10] = c;
      return this._mulLocal(m);
    }

    rotateY(rad) {
      const c = Math.cos(rad), s = Math.sin(rad);
      const m = SF.ag.mat4.create();
      m[0] = c; m[2] = -s; m[8] = s; m[10] = c;
      return this._mulLocal(m);
    }

    rotateZ(rad) {
      const c = Math.cos(rad), s = Math.sin(rad);
      const m = SF.ag.mat4.create();
      m[0] = c; m[1] = s; m[4] = -s; m[5] = c;
      return this._mulLocal(m);
    }

    setMaterial(r, g, b, a = 1, emissive = 0, roughness = 0.5, glass = 0, texId = 0, uvU = 1, uvV = 1) {
      this.color = [r, g, b, a];
      this.mat = [emissive, roughness, glass, texId];
      this.uvScale = [uvU, uvV];
      return this;
    }

    // the length one model unit has now along the three axes (the transform stack may scale)
    _scale() { const m = this.stack[this.stack.length - 1]; return [Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])]; }
    // a thing of this size cannot be seen at this level any more
    _small(x, y, z) { if (this.lod < 2) return false; const s = this._scale(); return Math.max(Math.abs(x) * s[0], Math.abs(y) * s[1], Math.abs(z) * s[2]) < (this.miss || MISS[this.lod]); }
    // sides of a round thing: more on ULTRA, fewer far away. Up to 8 sides are meant as a shape and stay, unless the thing is thin
    _segs(n, r) {
      const l = this.lod; if (l === 1 || !(n > 2)) return n; const R = r * Math.max(...this._scale());
      if (l === 0) return n < 10 ? n : Math.max(n, Math.min(64, Math.round(n * (R > 0.6 ? 2 : 1.4))));
      const thin = R < MISS[l] * 0.4; if (n <= 8 && !thin) return n; return Math.max(thin ? 3 : 6, Math.ceil(n * (l === 2 ? 0.6 : 0.4)));
    }
    // the last n vertices get these: d = n x 4 distances or null
    _ext(n, d) {
      const E = this.ext, end = this.verts.length / 16, from = end - n; if (!d && this.open === 1 && !this.lamp && !this.mover && !this.age) return;
      while (E.length < from * 8) for (const v of PLAIN) E.push(v);
      for (let i = 0; i < n; i++) { const o = (from + i) * 8; for (let k = 0; k < 4; k++) E[o + k] = d ? d[i * 4 + k] : FAR_EDGE; E[o + 4] = this.open; E[o + 5] = this.lamp; E[o + 6] = this.mover; E[o + 7] = this.age; }
    }
    // a quad's distances from the four vertices just added (p0 bottom left, p1 bottom right, p2 top right, p3 top left); this.edges = [left, right, bottom, top]
    // says what the sides are: 0 an edge, 500 an inner corner, 1000 none (the surface goes on)
    _quadExt() {
      const V = this.verts, o = V.length - 64, L = (a, b) => Math.hypot(V[o + a * 16] - V[o + b * 16], V[o + a * 16 + 1] - V[o + b * 16 + 1], V[o + a * 16 + 2] - V[o + b * 16 + 2]);
      const e = this.edges || [0, 0, 0, 0], w0 = L(0, 1), w1 = L(3, 2), h0 = L(0, 3), h1 = L(1, 2), [l, r, b, t] = e;
      this._ext(4, [l, r + w0, b, t + h0, l + w0, r, b, t + h1, l + w1, r, b + h1, t, l, r + w1, b + h0, t]);
    }

    _addVertex(px, py, pz, nx, ny, nz, u, v) {
      const m = this.stack[this.stack.length - 1];
      const wx = m[0] * px + m[4] * py + m[8] * pz + m[12];
      const wy = m[1] * px + m[5] * py + m[9] * pz + m[13];
      const wz = m[2] * px + m[6] * py + m[10] * pz + m[14];

      let wnx = m[0] * nx + m[4] * ny + m[8] * nz;
      let wny = m[1] * nx + m[5] * ny + m[9] * nz;
      let wnz = m[2] * nx + m[6] * ny + m[10] * nz;
      const nl = Math.hypot(wnx, wny, wnz) || 1;
      wnx /= nl; wny /= nl; wnz /= nl;

      const idx = this.verts.length / 16;
      this.verts.push(
        wx, wy, wz,
        wnx, wny, wnz,
        u * this.uvScale[0], v * this.uvScale[1],
        this.color[0], this.color[1], this.color[2], this.color[3],
        this.mat[0], this.mat[1], this.mat[2], this.mat[3]
      );
      return idx;
    }

    addTriangle(p0, p1, p2, uv0 = [0, 0], uv1 = [1, 0], uv2 = [0.5, 1]) {
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const i0 = this._addVertex(p0[0], p0[1], p0[2], nx, ny, nz, uv0[0], uv0[1]);
      const i1 = this._addVertex(p1[0], p1[1], p1[2], nx, ny, nz, uv1[0], uv1[1]);
      const i2 = this._addVertex(p2[0], p2[1], p2[2], nx, ny, nz, uv2[0], uv2[1]);
      this.indices.push(i0, i1, i2); this._ext(3, null);
      return this;
    }

    addQuad(p0, p1, p2, p3, uMax = 1, vMax = 1) {
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const i0 = this._addVertex(p0[0], p0[1], p0[2], nx, ny, nz, 0, vMax);
      const i1 = this._addVertex(p1[0], p1[1], p1[2], nx, ny, nz, uMax, vMax);
      const i2 = this._addVertex(p2[0], p2[1], p2[2], nx, ny, nz, uMax, 0);
      const i3 = this._addVertex(p3[0], p3[1], p3[2], nx, ny, nz, 0, 0);
      this.indices.push(i0, i1, i2, i0, i2, i3);
      if (this.edges === NONE) this._ext(4, null); else this._quadExt();
      return this;
    }

    // Adds a quad guaranteed to face toward outwardHint (eliminates mirror-winding bugs!)
    addOrientedQuad(p0, p1, p2, p3, outwardHint, uMax = 1, vMax = 1) {
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const dot = nx * outwardHint[0] + ny * outwardHint[1] + nz * outwardHint[2];
      if (dot < 0) {
        return this.addQuad(p0, p3, p2, p1, uMax, vMax);
      }
      return this.addQuad(p0, p1, p2, p3, uMax, vMax);
    }

    // Loft a closed N-sided cross-section ring sequence along an axis
    // Each ring is an array of [x, y, z] points (same vertex count per ring)
    addLoftedRings(rings, capStart = true, capEnd = true) {
      if (rings.length < 2) return this;
      const nPts = rings[0].length, was = this.edges; this.edges = this.edges || NONE;      // a loft's surface goes on over its rings

      for (let r = 0; r < rings.length - 1; r++) {
        const ringA = rings[r];
        const ringB = rings[r + 1];

        // Compute combined centroid of this segment for outward normal verification
        let cx = 0, cy = 0, cz = 0;
        for (let i = 0; i < nPts; i++) {
          cx += ringA[i][0] + ringB[i][0];
          cy += ringA[i][1] + ringB[i][1];
          cz += ringA[i][2] + ringB[i][2];
        }
        const inv = 1 / (2 * nPts);
        cx *= inv; cy *= inv; cz *= inv;

        for (let i = 0; i < nPts; i++) {
          const next = (i + 1) % nPts;
          const a0 = ringA[i], a1 = ringA[next];
          const b1 = ringB[next], b0 = ringB[i];
          const mx = (a0[0] + a1[0] + b0[0] + b1[0]) * 0.25 - cx;
          const my = (a0[1] + a1[1] + b0[1] + b1[1]) * 0.25 - cy;
          const mz = (a0[2] + a1[2] + b0[2] + b1[2]) * 0.25 - cz;
          this.addOrientedQuad(a0, a1, b1, b0, [mx, my, mz]);
        }
      }

      const capRing = (ring, outwardDir) => {
        let cx = 0, cy = 0, cz = 0;
        for (let i = 0; i < nPts; i++) {
          cx += ring[i][0]; cy += ring[i][1]; cz += ring[i][2];
        }
        cx /= nPts; cy /= nPts; cz /= nPts;
        const center = [cx, cy, cz];
        for (let i = 0; i < nPts; i++) {
          const a = ring[i], b = ring[(i + 1) % nPts];
          const ux = a[0] - cx, uy = a[1] - cy, uz = a[2] - cz;
          const vx = b[0] - cx, vy = b[1] - cy, vz = b[2] - cz;
          const nx = uy * vz - uz * vy;
          const ny = uz * vx - ux * vz;
          const nz = ux * vy - uy * vx;
          if (nx * outwardDir[0] + ny * outwardDir[1] + nz * outwardDir[2] >= 0) {
            this.addTriangle(center, a, b);
          } else {
            this.addTriangle(center, b, a);
          }
        }
      };

      if (capStart) {
        const dz = rings[0][0][2] - rings[1][0][2];
        const dx = rings[0][0][0] - rings[1][0][0];
        capRing(rings[0], [dx, 0, dz || -1]);
      }
      if (capEnd) {
        const last = rings.length - 1;
        const dz = rings[last][0][2] - rings[last - 1][0][2];
        const dx = rings[last][0][0] - rings[last - 1][0][0];
        capRing(rings[last], [dx, 0, dz || 1]);
      }
      this.edges = was;
      return this;
    }

    addBox(sx, sy, sz, cx = 0, cy = 0, cz = 0) {
      if (this._small(sx, sy, sz)) return this;
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const x0 = cx - hx, x1 = cx + hx;
      const y0 = cy - hy, y1 = cy + hy;
      const z0 = cz - hz, z1 = cz + hz;
      this.addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
      this.addQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
      this.addQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
      this.addQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
      this.addQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
      this.addQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
      return this;
    }

    addTaperedBox(bx, bz, tx, tz, h, cy = 0) {
      if (this._small(Math.max(bx, tx), h, Math.max(bz, tz))) return this;
      const y0 = cy - h * 0.5, y1 = cy + h * 0.5;
      const bx2 = bx * 0.5, bz2 = bz * 0.5, tx2 = tx * 0.5, tz2 = tz * 0.5;
      this.addQuad([-bx2, y0, bz2], [bx2, y0, bz2], [tx2, y1, tz2], [-tx2, y1, tz2]);
      this.addQuad([bx2, y0, -bz2], [-bx2, y0, -bz2], [-tx2, y1, -tz2], [tx2, y1, -tz2]);
      this.addQuad([bx2, y0, bz2], [bx2, y0, -bz2], [tx2, y1, -tz2], [tx2, y1, tz2]);
      this.addQuad([-bx2, y0, -bz2], [-bx2, y0, bz2], [-tx2, y1, tz2], [-tx2, y1, -tz2]);
      this.addQuad([-tx2, y1, tz2], [tx2, y1, tz2], [tx2, y1, -tz2], [-tx2, y1, -tz2]);
      this.addQuad([-bx2, y0, -bz2], [bx2, y0, -bz2], [bx2, y0, bz2], [-bx2, y0, bz2]);
      return this;
    }

    addCylinder(radBottom, radTop, height, segs = 12, axis = 'Y', capEnds = true) {
      const R = Math.max(radBottom, radTop); if (this._small(2 * R, height, 2 * R)) return this; segs = this._segs(segs, R);
      const h2 = height * 0.5, from = this.verts.length / 16, H = height * (this._scale()[axis === 'Z' ? 2 : 1]), D = [];
      const ring0 = [], ring1 = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const u = i / segs;
        let p0, p1, n;
        if (axis === 'Z') {
          p0 = [ca * radBottom, sa * radBottom, -h2];
          p1 = [ca * radTop, sa * radTop, h2];
          n = [ca, sa, 0];
        } else {
          p0 = [ca * radBottom, -h2, sa * radBottom];
          p1 = [ca * radTop, h2, sa * radTop];
          n = [ca, 0, sa];
        }
        ring0.push(this._addVertex(p0[0], p0[1], p0[2], n[0], n[1], n[2], u, 1));
        ring1.push(this._addVertex(p1[0], p1[1], p1[2], n[0], n[1], n[2], u, 0)); D.push(FAR_EDGE, FAR_EDGE, 0, H, FAR_EDGE, FAR_EDGE, H, 0);
      }
      if (capEnds) this._ext(this.verts.length / 16 - from, D); else this._ext(this.verts.length / 16 - from, null);      // the rims are edges, the round is none
      // ours: side walls wound outward. Their order faced inward (geometric normal against the vertex normal),
      // so back-face culling dropped the outside of every cylinder/cone; found while porting the buildings.
      for (let i = 0; i < segs; i++) {
        if (axis === 'Z') {
          this.indices.push(ring0[i], ring1[i + 1], ring1[i], ring0[i], ring0[i + 1], ring1[i + 1]);
        } else {
          this.indices.push(ring0[i], ring1[i + 1], ring0[i + 1], ring0[i], ring1[i], ring1[i + 1]);
        }
      }
      if (capEnds) {
        if (radBottom > 0.001) {
          const c0 = axis === 'Z'
            ? this._addVertex(0, 0, -h2, 0, 0, -1, 0.5, 0.5)
            : this._addVertex(0, -h2, 0, 0, -1, 0, 0.5, 0.5);
          for (let i = 0; i < segs; i++) {
            const a = (i / segs) * Math.PI * 2, b = ((i + 1) / segs) * Math.PI * 2;
            const pA = axis === 'Z' ? [Math.cos(a) * radBottom, Math.sin(a) * radBottom, -h2] : [Math.cos(a) * radBottom, -h2, Math.sin(a) * radBottom];
            const pB = axis === 'Z' ? [Math.cos(b) * radBottom, Math.sin(b) * radBottom, -h2] : [Math.cos(b) * radBottom, -h2, Math.sin(b) * radBottom];
            const n = axis === 'Z' ? [0, 0, -1] : [0, -1, 0];
            const ia = this._addVertex(pA[0], pA[1], pA[2], n[0], n[1], n[2], 0, 0);
            const ib = this._addVertex(pB[0], pB[1], pB[2], n[0], n[1], n[2], 1, 0);
            if (axis === 'Z') this.indices.push(c0, ib, ia);
            else this.indices.push(c0, ia, ib);
          }
        }
        if (radTop > 0.001) {
          const c1 = axis === 'Z'
            ? this._addVertex(0, 0, h2, 0, 0, 1, 0.5, 0.5)
            : this._addVertex(0, h2, 0, 0, 1, 0, 0.5, 0.5);
          for (let i = 0; i < segs; i++) {
            const a = (i / segs) * Math.PI * 2, b = ((i + 1) / segs) * Math.PI * 2;
            const pA = axis === 'Z' ? [Math.cos(a) * radTop, Math.sin(a) * radTop, h2] : [Math.cos(a) * radTop, h2, Math.sin(a) * radTop];
            const pB = axis === 'Z' ? [Math.cos(b) * radTop, Math.sin(b) * radTop, h2] : [Math.cos(b) * radTop, h2, Math.sin(b) * radTop];
            const n = axis === 'Z' ? [0, 0, 1] : [0, 1, 0];
            const ia = this._addVertex(pA[0], pA[1], pA[2], n[0], n[1], n[2], 0, 0);
            const ib = this._addVertex(pB[0], pB[1], pB[2], n[0], n[1], n[2], 1, 0);
            if (axis === 'Z') this.indices.push(c1, ia, ib);
            else this.indices.push(c1, ib, ia);
          }
        }
        // on a cap: the distance to its rim (its centre has the radius, the rim 0)
        const n = this.verts.length / 16 - from - D.length / 4, per = 1 + 2 * segs, d = [], sc = this._scale()[0]; let k = 0;
        for (const r of [radBottom, radTop]) if (r > 0.001) { for (let i = 0; i < per && k < n; i++, k++) d.push(i ? 0 : r * sc, FAR_EDGE, FAR_EDGE, FAR_EDGE); }
        if (k === n && n) this._ext(n, d);
      }
      return this;
    }

    addSphere(radius, latSegs = 8, lonSegs = 12) {
      if (this._small(2 * radius, 2 * radius, 2 * radius)) return this; if (this.lod !== 1) { latSegs = this.lod ? Math.max(4, Math.ceil(latSegs * 0.6)) : this._segs(latSegs, radius); lonSegs = this._segs(lonSegs, radius); }
      const from = this.verts.length / 16, grid = [];
      for (let y = 0; y <= latSegs; y++) {
        const v = y / latSegs;
        const phi = v * Math.PI;
        const sp = Math.sin(phi), cp = Math.cos(phi);
        const row = [];
        for (let x = 0; x <= lonSegs; x++) {
          const u = x / lonSegs;
          const theta = u * Math.PI * 2;
          const nx = Math.cos(theta) * sp;
          const ny = cp;
          const nz = Math.sin(theta) * sp;
          row.push(this._addVertex(nx * radius, ny * radius, nz * radius, nx, ny, nz, u, v));
        }
        grid.push(row);
      }
      for (let y = 0; y < latSegs; y++) {
        for (let x = 0; x < lonSegs; x++) {
          const a = grid[y][x], b = grid[y][x + 1];
          const c = grid[y + 1][x], d = grid[y + 1][x + 1];
          this.indices.push(a, b, d, a, d, c);
        }
      }
      this._ext(this.verts.length / 16 - from, null);
      return this;
    }

    addTorus(majorR, minorR, majorSegs = 16, minorSegs = 8) {
      if (this._small(2 * majorR, 2 * minorR, 2 * majorR)) return this; majorSegs = this._segs(majorSegs, majorR); if (this.lod > 1) minorSegs = Math.max(3, Math.ceil(minorSegs * (this.lod === 2 ? 0.6 : 0.4)));
      const from = this.verts.length / 16, grid = [];
      for (let i = 0; i <= majorSegs; i++) {
        const u = i / majorSegs;
        const phi = u * Math.PI * 2;
        const cp = Math.cos(phi), sp = Math.sin(phi);
        const row = [];
        for (let j = 0; j <= minorSegs; j++) {
          const v = j / minorSegs;
          const theta = v * Math.PI * 2;
          const ct = Math.cos(theta), st = Math.sin(theta);
          const r = majorR + minorR * ct;
          const px = r * cp, py = minorR * st, pz = r * sp;
          const nx = ct * cp, ny = st, nz = ct * sp;
          row.push(this._addVertex(px, py, pz, nx, ny, nz, u, v));
        }
        grid.push(row);
      }
      for (let i = 0; i < majorSegs; i++) {
        for (let j = 0; j < minorSegs; j++) {
          const a = grid[i][j], b = grid[i + 1][j];
          const c = grid[i][j + 1], d = grid[i + 1][j + 1];
          this.indices.push(a, c, d, a, d, b);
        }
      }
      this._ext(this.verts.length / 16 - from, null);
      return this;
    }

    addPyramid(baseW, baseD, height) {
      if (this._small(baseW, height, baseD)) return this;
      const hx = baseW * 0.5, hz = baseD * 0.5;
      const apex = [0, height, 0];
      const fl = [-hx, 0, hz], fr = [hx, 0, hz], br = [hx, 0, -hz], bl = [-hx, 0, -hz];
      this.addTriangle(fl, fr, apex, [0, 1], [1, 1], [0.5, 0]);
      this.addTriangle(fr, br, apex, [0, 1], [1, 1], [0.5, 0]);
      this.addTriangle(br, bl, apex, [0, 1], [1, 1], [0.5, 0]);
      this.addTriangle(bl, fl, apex, [0, 1], [1, 1], [0.5, 0]);
      this.addQuad(bl, br, fr, fl);
      return this;
    }

    // new (ours): build three.js geometry. Triangles whose colour alpha is < 0.995 go to a separate translucent
    // geometry (their renderer draws glass in a second pass the same way). scale: uniform scale of positions.
    // Returns { opaque: BufferGeometry|null, translucent: BufferGeometry|null }.
    toGeometry(scale = 1) { const G = this.geometry(scale); let r = G.next(); while (!r.done) r = G.next(); return r.value; }
    // the same in small steps, for a job of SF.workshop
    *geometry(scale = 1) {
      const V = this.verts, I = this.indices, E = this.ext, nv = V.length / 16, ne = Math.min(nv, E.length / 8 | 0), map = new Int32Array(nv);
      const build = function* (glass) {
        map.fill(-1); let n = 0, m = 0; const out = new Uint32Array(I.length);
        for (let t = 0; t < I.length; t += 3) {
          if (t % 60000 === 59997) yield; if (V[I[t] * 16 + 11] < 0.995 !== glass) continue;
          for (let k = 0; k < 3; k++) { const i = I[t + k]; if (map[i] < 0) map[i] = n++; out[m++] = map[i]; }
        }
        if (!m) return null;
        // colours in bytes, normals in shorts: half the memory for the graphics card to read, the same picture
        const pos = new Float32Array(n * 3), nrm = new Int16Array(n * 4), uv = new Float32Array(n * 2), col = new Uint8Array(n * 4), mat = new Float32Array(n * 4);
        const face = ne ? new Uint16Array(n * 4) : null, ext = ne ? new Uint8Array(n * 4) : null, F = 65535 / FACE_MAX;
        for (let i = 0; i < nv; i++) {
          if ((i & 8191) === 8191) yield; const j = map[i]; if (j < 0) continue; const o = i * 16;
          pos[j * 3] = V[o] * scale; pos[j * 3 + 1] = V[o + 1] * scale; pos[j * 3 + 2] = V[o + 2] * scale;
          nrm[j * 4] = Math.round(V[o + 3] * 32767); nrm[j * 4 + 1] = Math.round(V[o + 4] * 32767); nrm[j * 4 + 2] = Math.round(V[o + 5] * 32767);
          uv[j * 2] = V[o + 6]; uv[j * 2 + 1] = V[o + 7];
          for (let k = 0; k < 4; k++) { const c = V[o + 8 + k]; col[j * 4 + k] = c <= 0 ? 0 : c >= 1 ? 255 : Math.round(c * 255); mat[j * 4 + k] = V[o + 12 + k]; }
          if (glass && col[j * 4 + 3] > 253) col[j * 4 + 3] = 253;
          if (face) {
            for (let k = 0; k < 4; k++) face[j * 4 + k] = Math.min(65535, Math.round((i < ne ? E[i * 8 + k] : PLAIN[k]) * F)); const q = i * 8 + 4, a = i < ne ? E : PLAIN, b = i < ne ? q : 4;
            ext[j * 4] = Math.round(a[b] * 255); ext[j * 4 + 1] = a[b + 1]; ext[j * 4 + 2] = a[b + 2] && SF.moverRow ? SF.moverRow(a[b + 2], scale) : 0; ext[j * 4 + 3] = Math.round(a[b + 3] * 255);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(nrm, 4, true));
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        g.setAttribute('aColor', new THREE.BufferAttribute(col, 4, true));
        g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4));
        if (face) { g.setAttribute('aFace', new THREE.BufferAttribute(face, 4, true)); g.setAttribute('aExt', new THREE.BufferAttribute(ext, 4, true)); }
        g.setIndex(new THREE.BufferAttribute(n > 65535 ? out.slice(0, m) : new Uint16Array(out.subarray(0, m)), 1));
        // its box and the ball round it, as computeBoundingBox and computeBoundingSphere have them, but in small steps too
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let far = 0;
        for (let i = 0; i < n * 3; i += 3) { if (i % 49152 === 49149) yield; for (let k = 0; k < 3; k++) { const v = pos[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } }
        const cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, cz = (lo[2] + hi[2]) / 2;
        for (let i = 0; i < n * 3; i += 3) { if (i % 49152 === 49149) yield; const x = pos[i] - cx, y = pos[i + 1] - cy, z = pos[i + 2] - cz, d = x * x + y * y + z * z; if (d > far) far = d; }
        g.boundingBox = new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...hi)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.sqrt(far));
        return g;
      };
      return { opaque: yield* build(false), translucent: yield* build(true) };
    }
  }

  MeshBuilder.level = 1;            // HIGH close: what every model was before there were levels
  MeshBuilder.MISS = MISS;          // what is left out at a level: things smaller than this, in model units
  MeshBuilder.NO_EDGE = NONE; MeshBuilder.FACE_MAX = FACE_MAX;
  // ---- models built while the game runs. A job is a generator that says yield wherever it may be interrupted; done(value) gets what it returns.
  // SF.workshop.add(key, generator, done, first); run(ms): once a picture, works for so long on the first job of the list; finish(test): those whose key passes, now
  const JOBS = [], step = (j) => { const r = j.gen.next(); if (r.done) { JOBS.splice(JOBS.indexOf(j), 1); j.done(r.value); } return r.done; };
  SF.workshop = {
    add(key, gen, done, first) { if (JOBS.some((j) => j.key === key)) return; const j = { key, gen, done }; if (first) JOBS.unshift(j); else JOBS.push(j); },
    has(key) { return JOBS.some((j) => j.key === key); },
    first(key) { const i = JOBS.findIndex((j) => j.key === key); if (i > 0) JOBS.unshift(JOBS.splice(i, 1)[0]); return i >= 0; },
    run(ms) { const t = performance.now(); while (JOBS.length && performance.now() - t < ms) step(JOBS[0]); return JOBS.length; },
    finish(test) { for (const j of JOBS.filter((q) => !test || test(q.key))) while (!step(j)); return JOBS.length; },
    get length() { return JOBS.length; }, clear() { JOBS.length = 0; },
  };
  // fn() with every builder made inside at this level
  SF.atLevel = function (lod, fn) { const was = MeshBuilder.level; MeshBuilder.level = lod; try { return fn(); } finally { MeshBuilder.level = was; } };
  SF.MeshBuilder = MeshBuilder;
})(window.SF = window.SF || {});
