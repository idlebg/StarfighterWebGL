// sf_fixed.js — integer port of the original orientation maths (Maths_Stuff.s), using the real trig tables
// from sf_tables.js. Angles are 20-bit (ROT_LIMIT = 1024*1024-1 = one turn); tables are indexed by angle >> 10.
// Coordinates follow the original: x, y horizontal, z up, 1 << 24 = one height cell.
(function (root) {
  'use strict';
  const SF = root.SF;
  const ROT = 1 << 20, ROT_LIMIT = ROT - 1;
  SF.ROT = ROT; SF.ROT_LIMIT = ROT_LIMIT;

  // Table reads. The original indexes cosine_table[i] and sine_table[i] = cosine_table[i + 768] raw (the table
  // covers two turns). An index outside the table only happens in original bugs: a damage wobble pushes a level nose just
  // below 0 (Ship_Command.c:270 does not mask y_rot) and Ship_Control.c:302 then reads cosine_table[-4..-1]. There the
  // original has the end marker of the explosions list, 0, 2, 0, 0 (its object files, tools/arm_referee.py): the nose drops
  // towards straight down for that frame. flightOptions.steadyNose (invented) reads the same angle one turn on instead.
  const BEFORE = [0, 2, 0, 0];
  function cosT(i) {
    if (i >= 0 && i < 2048) return SF.COS[i];
    return i < 0 && i >= -4 && !(SF.flightOptions && SF.flightOptions.steadyNose) ? BEFORE[i + 4] : SF.COS[i & 1023];
  }
  function sinT(i) { const j = i + 768; return (j >= 0 && j < 2048) ? SF.COS[j] : SF.COS[(i & 1023) + 768]; }
  SF.cosT = cosT; SF.sinT = sinT;

  // signed shortest difference of two 20-bit angles, as the original does it (+-512*1024)
  SF.rotDelta = function (d) {
    if (d > 512 * 1024) d -= ROT;
    if (d < -512 * 1024) d += ROT;
    return d;
  };
  SF.rotToRad = function (r) { return r * (Math.PI * 2 / ROT); };

  // rotate_coords_x / _y / _z (Maths_Stuff.s): each product is exact, then asr #12 (floor) per term.
  const fl = Math.floor;
  function rotX(v, a) { const c = cosT(a), s = sinT(a), x = v[0], y = v[1];
    v[0] = fl(x * c / 4096) - fl(y * s / 4096); v[1] = fl(x * s / 4096) + fl(y * c / 4096); }
  function rotY(v, a) { const c = cosT(a), s = sinT(a), y = v[1], z = v[2];
    v[1] = fl(y * c / 4096) - fl(z * s / 4096); v[2] = fl(y * s / 4096) + fl(z * c / 4096); }
  function rotZ(v, a) { const c = cosT(a), s = sinT(a), x = v[0], z = v[2];
    v[0] = fl(x * c / 4096) - fl(z * s / 4096); v[2] = fl(x * s / 4096) + fl(z * c / 4096); }
  SF.rotX = rotX; SF.rotY = rotY; SF.rotZ = rotZ;           // rotate_coords_x/_y/_z (10-bit table index)

  // rotate_node_from_c: v = [x, y, z] in ship-local units (x = left, y = forward, z = up), rotated by
  // roll (z_rot, applied as 1024 - z), pitch (y_rot), heading (x_rot); then y is flipped. Returns world offset.
  SF.rotateNode = function (x, y, z, xr, yr, zr, out) {
    const v = out || [0, 0, 0];
    v[0] = x >> 12; v[1] = y >> 12; v[2] = z >> 12;          // scale down coords
    rotZ(v, 1024 - (zr >> 10));                               // flip the z rot
    rotY(v, yr >> 10);
    rotX(v, xr >> 10);
    v[0] = v[0] * 4096; v[1] = -(v[1] * 4096); v[2] = v[2] * 4096;   // scale up, flip the y
    return v;
  };

  // oppo_rotate_node_from_c (Maths_Stuff.s:381-413): the same three turns in the opposite order (world -> ship frame)
  SF.oppoRotateNode = function (x, y, z, xr, yr, zr, out) {
    const v = out || [0, 0, 0];
    v[0] = x >> 12; v[1] = y >> 12; v[2] = z >> 12;
    rotX(v, xr >> 10);
    rotY(v, yr >> 10);
    rotZ(v, 1024 - (zr >> 10));
    v[0] = v[0] * 4096; v[1] = -(v[1] * 4096); v[2] = v[2] * 4096;
    return v;
  };

  // find_rotation(a, b): angle with sin = -a, cos = b (atan2(-a, b)) from the 1025-entry tangent table,
  // ratio = (small << 10) / big. (0, 0) returns 0.
  SF.findRotation = function (a, b) {
    if (a === 0 && b === 0) return 0;
    const A = Math.abs(a), B = Math.abs(b);
    if (A > B) {                                              // East_West_find
      const t = SF.TAN[fl(B * 1024 / A)];
      if (a < 0) return b < 0 ? t + 256 * 1024 : 256 * 1024 - t;          // East
      return b >= 0 ? t + 768 * 1024 : 768 * 1024 - t;                    // West
    }
    const t = SF.TAN[fl(A * 1024 / B)];
    if (b > 0) { const r = a < 0 ? t : -t; return r < 0 ? r + ROT : r; }   // North
    return a >= 0 ? t + 512 * 1024 : 512 * 1024 - t;                       // South
  };

  // target_finder (Maths_Stuff.s ~460-559) in full: aim from (fx, fy, fz) at (ax, ay, az), all fixed point; the 32-bit
  // subtractions wrap like the original (x/y across the map edge). Returns [x_rot, y_rot, distance]; distance =
  // (|cos(y_rot)| * xy + |sin(y_rot)| * |dz|) << 2 (~ the 3D length in 1 << 24-per-cell units, int32).
  SF.targetFinderFull = function (fx, fy, fz, ax, ay, az, out) {
    const dx = ((ax - fx) | 0) >> 14, dy = ((fy - ay) | 0) >> 14, dz = ((fz - az) | 0) >> 14;
    const xr = SF.findRotation(dx, dy);
    const i = xr >> 10;
    const xy = (Math.abs(dy) * Math.abs(cosT(i)) + Math.abs(dx) * Math.abs(sinT(i))) >> 12;
    const yr = SF.findRotation(dz, xy);
    const j = yr >> 10;
    const o = out || [0, 0, 0];
    o[0] = xr; o[1] = yr;
    o[2] = ((Math.imul(Math.abs(cosT(j)), xy) + Math.imul(Math.abs(sinT(j)), Math.abs(dz))) << 2) | 0;
    return o;
  };

  // target_finder with "aim from" = 0: returns [x_rot, y_rot] that point along world vector (ax, ay, az)
  SF.targetFinder = function (ax, ay, az, out) {
    const dx = fl(ax / 16384), dy = fl(-ay / 16384), dz = fl(-az / 16384);   // flip x, asr #14
    const xr = SF.findRotation(dx, dy);
    const i = xr >> 10;
    const xy = fl((Math.abs(dy) * Math.abs(cosT(i)) + Math.abs(dx) * Math.abs(sinT(i))) / 4096);
    const yr = SF.findRotation(dz, xy);
    const o = out || [0, 0];
    o[0] = xr; o[1] = yr;
    return o;
  };
})(typeof window !== 'undefined' ? window : globalThis);
