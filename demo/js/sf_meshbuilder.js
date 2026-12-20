// sf_meshbuilder.js — declarative procedural mesh builder (transform stack, boxes, cylinders, lofted hulls...).
// from antigravity/src/mesh_builder.js, copied verbatim (SF.math.mat4 -> SF.ag.mat4) except the addCylinder side-wall
// winding (fixed, see there) and upload(gl), which is
// replaced by toGeometry() -> THREE.BufferGeometry. Vertex = position, normal, uv, aColor (rgba), aMat
// (emissive, roughness, glass, texId: 0 none, 1 concrete, 2 glass, 3 metal, 4 ship hull) — read by SF.gfx model material.
(function (SF) {
  'use strict';

  class MeshBuilder {
    constructor() {
      this.verts = [];
      this.indices = [];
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
      this.indices.push(i0, i1, i2);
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
      const nPts = rings[0].length;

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
      return this;
    }

    addBox(sx, sy, sz, cx = 0, cy = 0, cz = 0) {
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
      const h2 = height * 0.5;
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
        ring1.push(this._addVertex(p1[0], p1[1], p1[2], n[0], n[1], n[2], u, 0));
      }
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
      }
      return this;
    }

    addSphere(radius, latSegs = 8, lonSegs = 12) {
      const grid = [];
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
      return this;
    }

    addTorus(majorR, minorR, majorSegs = 16, minorSegs = 8) {
      const grid = [];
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
      return this;
    }

    addPyramid(baseW, baseD, height) {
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
    toGeometry(scale = 1) {
      const V = this.verts, I = this.indices;
      const opaque = [], translucent = [];
      for (let t = 0; t < I.length; t += 3) {
        (V[I[t] * 16 + 11] < 0.995 ? translucent : opaque).push(I[t], I[t + 1], I[t + 2]);
      }
      const build = (idx) => {
        if (!idx.length) return null;
        const map = new Map(), pos = [], nrm = [], uv = [], col = [], mat = [], out = new Array(idx.length);
        for (let k = 0; k < idx.length; k++) {
          const i = idx[k];
          let j = map.get(i);
          if (j === undefined) {
            j = map.size; map.set(i, j);
            const o = i * 16;
            pos.push(V[o] * scale, V[o + 1] * scale, V[o + 2] * scale);
            nrm.push(V[o + 3], V[o + 4], V[o + 5]);
            uv.push(V[o + 6], V[o + 7]);
            col.push(V[o + 8], V[o + 9], V[o + 10], V[o + 11]);
            mat.push(V[o + 12], V[o + 13], V[o + 14], V[o + 15]);
          }
          out[k] = j;
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 4));
        g.setAttribute('aMat', new THREE.Float32BufferAttribute(mat, 4));
        g.setIndex(out);
        g.computeBoundingBox(); g.computeBoundingSphere();
        return g;
      };
      return { opaque: build(opaque), translucent: build(translucent) };
    }
  }

  SF.MeshBuilder = MeshBuilder;
})(window.SF = window.SF || {});
