// sf_ag.js — the few maths helpers the ported Antigravity modules need (textures, mesh builder, fx).
// from antigravity/src/math.js (clamp, lerp, smoothstep, mulberry32, mat4.create/multiply), copied verbatim.
// Visual-only code: nothing here touches game logic (that uses SF.rng, the arm_random port).
(function (SF) {
  'use strict';
  const ag = SF.ag = {};

  ag.clamp = function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };
  ag.lerp = function (a, b, t) { return a + (b - a) * t; };
  ag.smoothstep = function (e0, e1, x) {
    const t = ag.clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  // seeded RNG used by the procedural texture generators (seeds must match theirs for the same look)
  ag.mulberry32 = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // column-major 4x4 matrices (MeshBuilder transform stack)
  ag.mat4 = {
    create() {
      const m = new Float32Array(16);
      m[0] = m[5] = m[10] = m[15] = 1;
      return m;
    },
    multiply(out, a, b) {
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
      const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
      const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
      for (let c = 0; c < 4; c++) {
        const o = c * 4;
        const b0 = b[o], b1 = b[o + 1], b2 = b[o + 2], b3 = b[o + 3];
        out[o]     = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
        out[o + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
        out[o + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
        out[o + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
      }
      return out;
    },
  };
})(window.SF = window.SF || {});
