// sf_matgen.js — terrain materials made on the GPU at boot: tileable 1024² layers (albedo + height, normal + rough +
// AO) in one texture array, a world-sized macro noise map and a wave normal map. No image files,
// so nothing to load from file://. invented look (polish run, docs/ART_DIRECTION.md "look bible").
// How large the layers are is a matter of the quality (SF.matgen.sizeOf): 1024² on HIGH and ULTRA, 96 MB of the card; 768² on LOW, 51 MB, which nobody can tell from it at LOW's
// resolution (512² he can: the grass under the ship is soft then); 512², 23 MB, in the small picture of a phone. After a change of quality SF.matgen.follow()
// has them made anew in the same array (SF.textures.follow calls it): whoever holds its texture needs to know nothing of it.
// Every noise uses an integer lattice with a period, so a layer repeats exactly; the terrain shader samples them at
// multiples of 1/2048, so nothing pops at the wrap seam.
(function (root) {
  'use strict';
  const SF = root.SF; let small = null; const SMALL = () => (small === null ? (small = Math.min(root.innerWidth || 1e4, root.innerHeight || 1e4) < 600) : small);      // a phone, as the page found it (a window that is drawn smaller changes nothing any more)
  const VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

  // tileable noise: uv in [0,1), per = lattice cells per repeat
  const NOISE = /* glsl */`
    uvec3 pcg(uvec3 v) {
      v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
      v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v;
    }
    vec3 h3(ivec2 p, int per, int seed) {
      p = ((p % per) + per) % per;
      return vec3(pcg(uvec3(uint(p.x), uint(p.y), uint(seed))) >> 8u) / 16777216.0;
    }
    float vn(vec2 uv, int per, int seed) {
      vec2 p = uv * float(per); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i);
      f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
      return mix(mix(h3(i, per, seed).x, h3(i + ivec2(1, 0), per, seed).x, f.x),
                 mix(h3(i + ivec2(0, 1), per, seed).x, h3(i + ivec2(1, 1), per, seed).x, f.x), f.y);
    }
    float fbm(vec2 uv, int per, int oct, int seed) {
      float s = 0.0, a = 0.5, n = 0.0;
      for (int k = 0; k < 8; k++) { if (k >= oct) break; s += vn(uv, per, seed + k) * a; n += a; a *= 0.5; per *= 2; }
      return s / n;
    }
    float fbA(vec2 uv, ivec2 per, int oct, int seed) {                // different period per axis: stretched grain
      float s = 0.0, a = 0.5, n = 0.0;
      for (int k = 0; k < 6; k++) {
        if (k >= oct) break;
        vec2 p = uv * vec2(per); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i); f = f * f * (3.0 - 2.0 * f);
        ivec2 A = ((i % per) + per) % per, B = (A + 1) % per; int sd = seed + k * 13;
        s += a * mix(mix(h3(A, 65536, sd).x, h3(ivec2(B.x, A.y), 65536, sd).x, f.x), mix(h3(ivec2(A.x, B.y), 65536, sd).x, h3(B, 65536, sd).x, f.x), f.y);
        n += a; a *= 0.5; per *= 2;
      }
      return s / n;
    }
    // x = F1, y = F2 - F1 (0 on the cell border), zw = cell random; off = vector to the cell point
    vec4 voro(vec2 uv, int per, int seed, out vec2 off) {
      vec2 p = uv * float(per); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i);
      float d1 = 9.0, d2 = 9.0; vec2 id = vec2(0.0); off = vec2(0.0);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec3 r = h3(i + ivec2(x, y), per, seed);
        vec2 v = vec2(float(x), float(y)) + 0.12 + r.xy * 0.76 - f;
        float d = dot(v, v);
        if (d < d1) { d2 = d1; d1 = d; id = r.yz; off = v; } else if (d < d2) d2 = d;
      }
      d1 = sqrt(d1); d2 = sqrt(d2);
      return vec4(d1, d2 - d1, id);
    }`;

  // each body writes col (sRGB albedo) and h (height 0..1)
  const MATS = {
    grass: { rough: 0.86, strength: 5.0, body: /* glsl */`
      float a = fbm(uv, 6, 5, 11), b = fbm(uv + a * 0.03, 48, 4, 23);
      float blade = fbm(vec2(uv.x + b * 0.012, uv.y * 0.5), 256, 2, 31) * 0.6 + fbm(vec2(uv.x * 0.5, uv.y + b * 0.012), 256, 2, 37) * 0.6;
      float clump = smoothstep(0.35, 0.72, b);
      h = clamp(a * 0.30 + clump * 0.40 + blade * 0.36 - 0.1, 0.0, 1.0);
      vec3 dark = vec3(0.17, 0.235, 0.09), mid = vec3(0.335, 0.425, 0.165), tip = vec3(0.56, 0.60, 0.29);
      col = mix(dark, mid, smoothstep(0.18, 0.55, h)); col = mix(col, tip, smoothstep(0.55, 0.95, h) * 0.75);
      col = mix(col, vec3(0.42, 0.35, 0.19), smoothstep(0.62, 0.85, fbm(uv, 20, 4, 41)) * 0.45);` },
    soil: { rough: 0.90, strength: 5.5, body: /* glsl */`
      float a = fbm(uv, 8, 6, 51); vec2 o; vec4 v = voro(uv + a * 0.02, 34, 61, o), w = voro(uv, 90, 67, o);
      float peb = smoothstep(0.42, 0.12, v.x) * step(0.62, v.z), grit = smoothstep(0.5, 0.1, w.x) * step(0.45, w.z);
      h = clamp(a * 0.5 + peb * 0.42 + grit * 0.16, 0.0, 1.0);
      col = mix(vec3(0.23, 0.15, 0.095), vec3(0.45, 0.32, 0.21), smoothstep(0.25, 0.7, a));
      col = mix(col, mix(vec3(0.42, 0.35, 0.28), vec3(0.56, 0.47, 0.38), v.w), peb * 0.75);
      col *= 0.82 + 0.3 * vn(uv, 256, 71);` },
    rock: { rough: 0.84, strength: 8.5, body: /* glsl */`
      // v runs up the cliff: warped ledges, upright fissures and loose blocks whose cracks come and go
      vec2 w = vec2(fbm(uv, 5, 5, 81), fbm(uv, 5, 5, 87)) - 0.5; vec2 q = uv + w * 0.060, o;
      float led = fract(q.y * 7.0 + fbA(uv, ivec2(3, 8), 4, 89) * 0.75), led2 = fract(q.y * 19.0 + fbA(uv, ivec2(7, 18), 3, 93) * 0.80);
      float shelf = smoothstep(0.0, 0.75, led) * (1.0 - smoothstep(0.90, 1.0, led)), sh2 = smoothstep(0.0, 0.7, led2) * (1.0 - smoothstep(0.86, 1.0, led2));
      float fis = 1.0 - abs(2.0 * fbA(q, ivec2(14, 4), 4, 95) - 1.0); fis = smoothstep(0.90, 0.995, fis);
      vec2 qb = vec2(q.x, q.y * 2.0); vec4 A = voro(qb + w * 0.03, 8, 91, o); float fac = clamp(0.5 + dot(o, A.zw * 2.0 - 1.0) * 1.15, 0.0, 1.0); vec2 o5; vec4 A5 = voro(qb + w * 0.02, 21, 107, o5); fac = fac * 0.66 + clamp(0.5 + dot(o5, A5.zw * 2.0 - 1.0) * 1.2, 0.0, 1.0) * 0.34; float net = max((1.0 - smoothstep(0.0, 0.06, A.y)) * step(0.35, A.z), (1.0 - smoothstep(0.0, 0.07, A5.y)) * step(0.70, A5.z) * 0.7); fis *= 0.45;
      float f = fbm(uv, 20, 6, 101), g = fbm(uv, 110, 3, 103);
      h = clamp(shelf * 0.26 + sh2 * 0.10 + fac * 0.50 + f * 0.28 + g * 0.08 - 0.10, 0.0, 1.0) * (1.0 - 0.36 * fis) * (1.0 - 0.30 * net);
      col = mix(vec3(0.36, 0.31, 0.27), vec3(0.66, 0.585, 0.50), clamp(h * 0.95 + f * 0.35 - 0.12, 0.0, 1.0));
      col = mix(col, vec3(0.55, 0.40, 0.30), smoothstep(0.48, 0.78, fbm(uv, 8, 5, 105)) * 0.5);
      col *= (1.0 - 0.22 * fis) * (1.0 - 0.20 * net) * (0.82 + 0.34 * g);` },
    sand: { rough: 0.92, strength: 2.6, body: /* glsl */`
      float a = fbm(uv, 6, 5, 111), g = vn(uv, 512, 113);
      float rip = 0.5 + 0.5 * sin((uv.y * 22.0 + fbm(uv, 7, 4, 117) * 2.2) * 6.2831853);
      h = clamp(a * 0.4 + rip * 0.35 + g * 0.2, 0.0, 1.0);
      col = mix(vec3(0.60, 0.50, 0.36), vec3(0.82, 0.73, 0.56), a * 0.8 + rip * 0.2) * (0.88 + 0.2 * g);` },
    pad: { rough: 0.78, strength: 4.0, body: /* glsl */`
      vec2 s = uv * 4.0; ivec2 si = ivec2(floor(s)); vec2 f = fract(s); vec3 r = h3(si, 4, 121);
      float seam = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
      float joint = smoothstep(0.004, 0.014, seam), a = fbm(uv, 10, 6, 123), st = fbm(uv, 5, 5, 127);
      vec2 o; vec4 v = voro(uv + a * 0.06, 7, 131, o);
      float crack = 1.0 - (1.0 - smoothstep(0.0, 0.016, v.y)) * smoothstep(0.60, 0.70, st + r.x * 0.2);
      float bolt = 1.0 - smoothstep(0.010, 0.018, length(abs(f - 0.5) - 0.44));
      float sub = min(abs(f.x - 0.5), abs(f.y - 0.5)); float score = mix(1.0, smoothstep(0.0, 0.007, sub), step(0.5, r.y));
      h = clamp(0.55 + r.z * 0.1 + a * 0.2, 0.0, 1.0) * (0.45 + 0.55 * joint) * (0.6 + 0.4 * crack) * (0.75 + 0.25 * score) + bolt * 0.12;
      col = mix(vec3(0.36, 0.355, 0.345), vec3(0.55, 0.54, 0.515), a * 0.7 + r.x * 0.35);
      col *= 1.0 - 0.30 * smoothstep(0.48, 0.80, st);                       // oil and water stains
      col = mix(col, vec3(0.40, 0.30, 0.21), smoothstep(0.62, 0.86, fbm(uv, 12, 4, 137)) * 0.35);   // rust wash
      col *= (0.66 + 0.34 * joint) * (0.62 + 0.38 * crack) * (0.82 + 0.18 * score);` },
    crust: { rough: 0.84, strength: 7.0, body: /* glsl */`
      vec2 w2 = vec2(fbm(uv, 8, 4, 141), fbm(uv, 8, 4, 147)) * 0.07; vec2 o;
      vec4 A = voro(uv + w2, 7, 151, o), B = voro(uv + w2 * 1.4, 19, 157, o); float f = fbm(uv, 32, 5, 161);
      float pa = smoothstep(0.02, 0.30, A.y), pb = smoothstep(0.0, 0.26, B.y);
      h = clamp(pa * 0.56 + pb * 0.24 + f * 0.20 - (1.0 - pa) * 0.05, 0.0, 1.0);      // 0 in the cracks, 1 on the plates
      col = mix(vec3(0.085, 0.07, 0.065), vec3(0.23, 0.195, 0.18), h * 0.6 + f * 0.45) * (0.75 + 0.4 * A.z);` },
    // rubble under the cliffs (HIGH and ULTRA, sf_ground.js): stones of three sizes, each a facet with its own tilt, grit between.
    // Grey on purpose: the ground shader gives it the colour of the beds above
    scree: { rough: 0.88, strength: 9.0, body: /* glsl */`
      float a = fbm(uv, 9, 5, 171); vec2 w = vec2(a, fbm(uv, 9, 4, 172)) * 0.02, o1, o2, o3; vec4 s1 = voro(uv + w, 13, 173, o1), s2 = voro(uv + w, 34, 177, o2), s3 = voro(uv, 92, 179, o3);
      float e1 = smoothstep(0.05, 0.26, s1.y) * step(0.46, s1.z), e2 = smoothstep(0.05, 0.26, s2.y) * step(0.30, s2.z), e3 = smoothstep(0.04, 0.30, s3.y);
      float h1 = clamp(0.66 + 0.30 * s1.w + dot(o1, vec2(fract(s1.z * 7.0), fract(s1.w * 9.0)) * 2.0 - 1.0) * 0.55, 0.0, 1.0), h2 = clamp(0.40 + 0.28 * s2.w + dot(o2, vec2(fract(s2.z * 7.0), fract(s2.w * 9.0)) * 2.0 - 1.0) * 0.40, 0.0, 1.0);
      h = 0.08 + 0.20 * a + e3 * (0.10 + 0.12 * s3.w); float t = s3.z * e3 + 0.35 * (1.0 - e3); if (e2 * h2 > h) { h = mix(h, h2, e2); t = mix(t, s2.w, e2); } if (e1 * h1 > h) { h = mix(h, h1, e1); t = mix(t, s1.w, e1); }
      h = clamp(h + (fbm(uv, 120, 3, 181) - 0.5) * 0.10, 0.0, 1.0);
      col = vec3(0.52, 0.505, 0.48) * (0.62 + 0.62 * t) * (0.55 + 0.45 * smoothstep(0.05, 0.40, h)) * (0.88 + 0.24 * fbm(uv, 70, 4, 183));` },
    // woods from above, where they stand too far away to be drawn one by one: crowns of many sizes, dark between them
    canopy: { rough: 0.92, strength: 10.0, body: /* glsl */`
      float a = fbm(uv, 7, 5, 191); vec2 w = vec2(a, fbm(uv, 7, 5, 193)) * 0.05, o1, o2; vec4 c1 = voro(uv + w, 15, 195, o1), c2 = voro(uv - w, 33, 197, o2); float leaf = fbm(uv, 90, 4, 199);
      float d1 = sqrt(max(0.0, 1.0 - dot(o1, o1) * (1.7 + 2.0 * c1.w))), d2 = sqrt(max(0.0, 1.0 - dot(o2, o2) * (1.9 + 2.4 * c2.w))); h = clamp(max(d1 * (0.65 + 0.30 * c1.z), d2 * (0.35 + 0.30 * c2.z)) + (leaf - 0.5) * 0.40, 0.0, 1.0); float id = d1 * (0.65 + 0.30 * c1.z) > d2 * (0.35 + 0.30 * c2.z) ? c1.z : c2.z;
      col = mix(vec3(0.045, 0.060, 0.028), mix(vec3(0.17, 0.225, 0.085), vec3(0.28, 0.30, 0.12), id), smoothstep(0.15, 0.95, h)) * (0.75 + 0.5 * leaf);` },
  };

  // for Darkworld's deck: a box, a soft edge, the piece of a split square that holds p (corner, size, three chances)
  const DECK = /* glsl */`
    float bx(vec2 p, vec2 h) { vec2 d = abs(p) - h; return max(d.x, d.y); }
    float on(float d, float w) { return smoothstep(w, -w, d); }
    float edge(vec2 q, vec2 s) { vec2 e = min(q, s - q); return min(e.x, e.y); }
    void piece(vec2 p, float s0, int lv, float ch, int seed, out vec2 c, out vec2 s, out vec3 id) {
      float a = s0; c = floor(p / a) * a; for (int k = 0; k < lv; k++) { if (h3(ivec2(c * 4.0 + 0.5), 1024, seed + k).x > ch) break; a *= 0.5; c = floor(p / a) * a; }
      vec3 h = h3(ivec2(c * 4.0 + 0.5), 1024, seed + 50); s = vec2(a); if (h.x < 0.28) { s.x *= 0.5; c.x += step(c.x + s.x, p.x) * s.x; } else if (h.x < 0.56) { s.y *= 0.5; c.y += step(c.y + s.y, p.y) * s.y; } id = h3(ivec2(c * 4.0 + 0.5), 1024, seed + 60);
    }`;

  // ---- per planet (phase 1b, T-035): the same six roles, the planet's own stuff. Roles: grass = the natural ground,
  // soil = bare and dug floor, rock = cliffs and carved walls, sand = beach or (planets without sea) the second ground,
  // pad = what is built on, crust = lava crust. Missing roles keep the Earth body. Guided by each planet's original
  // ground tiles and palette (a reference only, never copied): our own procedural materials, invented.
  const PLANET_MATS = {
    WARRIOR: {   // Thorg's world: wet meadow, mud, mossy grey rock, cobbled yards (Warrior.16: grass, cobbles, mud, logs)
      rock: { rough: 0.86, strength: 9.0, body: /* glsl */`
        // gneiss: angular blocks of three sizes with straight joints, thin bands bent through every block its own way, rosettes of lichen, moss where it is damp
        vec2 w = vec2(fbm(uv, 7, 4, 81), fbm(uv, 7, 4, 87)) - 0.5, o1, o2, o3, o4; vec4 A = voro(uv + w * 0.040, 6, 91, o1), B = voro(uv + w * 0.022, 15, 107, o2), C = voro(uv + w * 0.012, 43, 109, o3); float f = fbm(uv, 24, 5, 101), g = fbm(uv, 130, 3, 103);
        float fa = clamp(0.5 + dot(o1, A.zw * 2.0 - 1.0) * 1.05, 0.0, 1.0), fb = clamp(0.5 + dot(o2, B.zw * 2.0 - 1.0) * 1.15, 0.0, 1.0), fc = clamp(0.5 + dot(o3, C.zw * 2.0 - 1.0) * 1.2, 0.0, 1.0), j1 = 1.0 - smoothstep(0.0, 0.040, A.y), j2 = (1.0 - smoothstep(0.0, 0.055, B.y)) * step(0.30, B.w);
        float band = 0.5 + 0.5 * sin((uv.y * 17.0 + (A.z * 2.0 - 1.0) * uv.x * 0.0 + dot(o1, vec2(A.w - 0.5, 0.6)) * 1.6 + w.x * 1.6) * 6.2831853);
        h = clamp(0.08 + fa * 0.36 + fb * 0.25 + fc * 0.10 + f * 0.16 + (g - 0.5) * 0.10 + band * 0.03, 0.0, 1.0) * (1.0 - 0.55 * j1) * (1.0 - 0.35 * j2);
        col = mix(vec3(0.33, 0.325, 0.30), vec3(0.63, 0.62, 0.57), clamp(fa * 0.30 + fb * 0.28 + f * 0.40 + band * 0.12 - 0.06, 0.0, 1.0)) * (0.78 + 0.42 * g) * (1.0 - 0.45 * j1) * (1.0 - 0.28 * j2);
        vec4 l = voro(uv + w * 0.03, 21, 113, o4); float li = smoothstep(0.36, 0.27, l.x + (f - 0.5) * 0.35) * step(0.62, l.z) * smoothstep(0.46, 0.58, fbm(uv, 6, 4, 117)) * (0.6 + 0.4 * g); col = mix(col, l.w > 0.45 ? vec3(0.62, 0.62, 0.50) : vec3(0.60, 0.44, 0.15), li * 0.65);
        col = mix(col, vec3(0.19, 0.25, 0.09), smoothstep(0.52, 0.72, fbm(uv, 9, 5, 119) + (j1 + j2) * 0.10) * 0.60);` },
      grass: { rough: 0.88, strength: 5.5, body: /* glsl */`
        float a = fbm(uv, 6, 5, 11), b = fbm(uv + a * 0.04, 40, 4, 23), c = fbm(uv, 14, 4, 29);
        float blade = fbm(vec2(uv.x + b * 0.015, uv.y * 0.45), 256, 2, 31) * 0.6 + fbm(vec2(uv.x * 0.45, uv.y + b * 0.015), 256, 2, 37) * 0.6;
        vec2 o; vec4 cl = voro(uv + a * 0.03, 26, 43, o); float clover = smoothstep(0.30, 0.10, cl.x) * step(0.55, cl.z);
        float mud = smoothstep(0.60, 0.76, c);
        h = clamp(a * 0.25 + smoothstep(0.3, 0.75, b) * 0.35 + blade * 0.40 + clover * 0.12 - mud * 0.25, 0.0, 1.0);
        col = mix(vec3(0.10, 0.20, 0.07), vec3(0.24, 0.40, 0.13), smoothstep(0.15, 0.60, h)); col = mix(col, vec3(0.42, 0.52, 0.22), smoothstep(0.62, 0.95, h) * 0.6);
        col = mix(col, vec3(0.30, 0.47, 0.16), clover * 0.6); col = mix(col, vec3(0.22, 0.17, 0.10), mud * 0.85);` },
      soil: { rough: 0.70, strength: 5.0, body: /* glsl */`
        float a = fbm(uv, 8, 6, 51), r = fbm(uv, 40, 4, 53); vec2 o; vec4 v = voro(uv + a * 0.03, 30, 61, o);
        float stone = smoothstep(0.36, 0.10, v.x) * step(0.70, v.z), rut = smoothstep(0.55, 0.75, fbA(uv, ivec2(4, 22), 4, 57));
        h = clamp(a * 0.45 + stone * 0.45 + r * 0.15 - rut * 0.20, 0.0, 1.0);
        col = mix(vec3(0.13, 0.095, 0.06), vec3(0.30, 0.22, 0.13), smoothstep(0.25, 0.7, a)) * (1.0 - 0.35 * rut);
        col = mix(col, vec3(0.38, 0.37, 0.33) * (0.8 + 0.4 * v.w), stone * 0.8);` },
      pad: { rough: 0.80, strength: 7.5, body: /* glsl */`
        // cobblestones: rounded stones in grout, a few sunk or moss-edged (Warrior.16 tiles 11-12, 32-37)
        float a = fbm(uv, 10, 5, 123); vec2 o; vec4 v = voro(uv + a * 0.015, 22, 131, o);
        float dome = sqrt(clamp(1.0 - v.x * v.x * 2.2, 0.0, 1.0)), edge = smoothstep(0.0, 0.10, v.y);
        float moss = (1.0 - smoothstep(0.02, 0.12, v.y)) * smoothstep(0.45, 0.70, fbm(uv, 12, 4, 139));
        h = clamp(dome * 0.75 * edge + a * 0.2 + (v.z - 0.5) * 0.15, 0.0, 1.0);
        col = mix(vec3(0.26, 0.25, 0.23), vec3(0.52, 0.50, 0.46), v.z * 0.7 + dome * 0.3) * (0.80 + 0.35 * fbm(uv, 64, 3, 141));
        col = mix(col * 0.45, col, edge); col = mix(col, vec3(0.17, 0.25, 0.09), moss * 0.75);` },
    },
    CHEMICAL: {   // grey crust with yellow and rust stains over maroon sludge; vats and slab yards (Chemical.16)
grass: { rough: 0.80, strength: 6.5, body: /* glsl */`
        // slate-grey crust in cracked plates; sulphur gathers along the cracks and in drifts, rust and verdigris stain it,
        // acid stands in the pits (look 3, pass 2: cooler stone and stronger deposits, so the yellow light does not level it)
        float a = fbm(uv, 7, 6, 11), b = fbm(uv, 30, 4, 19); vec2 o; vec4 v = voro(uv + a * 0.04, 12, 23, o), w = voro(uv, 46, 27, o);
        float crack = 1.0 - smoothstep(0.0, 0.035, v.y), pit = smoothstep(0.22, 0.06, w.x) * step(0.78, w.z), rim = 1.0 - smoothstep(0.0, 0.16, v.y);
        float sulf = smoothstep(0.55, 0.74, fbm(uv, 9, 5, 31) + rim * 0.14), rust = smoothstep(0.60, 0.82, fbm(uv, 11, 5, 37)), verd = smoothstep(0.64, 0.80, fbm(uv, 15, 4, 43)) * (0.4 + 0.6 * b);
        h = clamp(0.55 + a * 0.3 + b * 0.15 - crack * 0.35 - pit * 0.45 + sulf * 0.08, 0.0, 1.0);
        col = mix(vec3(0.22, 0.235, 0.26), vec3(0.45, 0.47, 0.49), a * 0.8 + v.w * 0.3);
        col = mix(col, vec3(0.44, 0.20, 0.09), rust * 0.45); col = mix(col, vec3(0.14, 0.40, 0.34), verd * 0.40);
        col = mix(col, vec3(0.70, 0.58, 0.14) * (0.85 + 0.3 * b), sulf * 0.50);
        col = mix(col, vec3(0.20, 0.025, 0.02), crack * 0.8); col = mix(col, vec3(0.30, 0.42, 0.05), pit * 0.85);` },
      sand: { rough: 0.09, strength: 3.0, body: /* glsl */`
        // the maroon sludge (Chemical.16 tiles 0-1): a slick with slow cells, oily rings and a few blisters
        float a = fbm(uv, 6, 5, 111); vec2 o; vec4 v = voro(uv + a * 0.06, 9, 113, o), w = voro(uv, 38, 117, o);
        float blister = smoothstep(0.20, 0.0, w.x) * step(0.82, w.z), ring = sin((a * 3.0 + v.x) * 18.0) * 0.5 + 0.5;
        h = clamp(0.35 + a * 0.25 + smoothstep(0.0, 0.25, v.y) * 0.10 + blister * 0.45, 0.0, 1.0);
        col = mix(vec3(0.17, 0.012, 0.012), vec3(0.34, 0.035, 0.03), a * 0.7 + v.z * 0.3); col = mix(col, vec3(0.28, 0.20, 0.30), ring * smoothstep(0.55, 0.75, fbm(uv, 14, 4, 119)) * 0.25);
        col = mix(col, vec3(0.52, 0.12, 0.08), blister * 0.6);` },
      soil: { rough: 0.55, strength: 5.0, body: /* glsl */`
        float a = fbm(uv, 8, 6, 51); vec2 o; vec4 v = voro(uv + a * 0.02, 34, 61, o);
        float peb = smoothstep(0.42, 0.12, v.x) * step(0.60, v.z), wet = smoothstep(0.55, 0.70, fbm(uv, 10, 4, 63));
        h = clamp(a * 0.5 + peb * 0.42 - wet * 0.2, 0.0, 1.0);
        col = mix(vec3(0.10, 0.075, 0.07), vec3(0.28, 0.23, 0.20), smoothstep(0.25, 0.7, a)); col = mix(col, vec3(0.20, 0.02, 0.02), wet * 0.7);
        col = mix(col, vec3(0.45, 0.43, 0.38), peb * 0.6);` },
      rock: { rough: 0.78, strength: 8.0, body: /* glsl */`
        vec2 w = vec2(fbm(uv, 5, 5, 81), fbm(uv, 5, 5, 87)) - 0.5; vec2 q = uv + w * 0.14, o;
        float led = fract(q.y * 9.0 + fbA(uv, ivec2(3, 8), 4, 89) * 1.4), shelf = smoothstep(0.0, 0.7, led) * (1.0 - smoothstep(0.88, 1.0, led));
        vec4 A = voro(q, 10, 91, o); float fac = clamp(0.5 + dot(o, A.zw * 2.0 - 1.0) * 1.1, 0.0, 1.0), f = fbm(uv, 24, 5, 101);
        float run = smoothstep(0.55, 0.85, fbA(uv, ivec2(18, 3), 4, 103)) * smoothstep(0.3, 0.7, f);
        h = clamp(shelf * 0.3 + fac * 0.45 + f * 0.3 - 0.1, 0.0, 1.0);
        col = mix(vec3(0.24, 0.24, 0.23), vec3(0.52, 0.51, 0.48), clamp(h + f * 0.3 - 0.15, 0.0, 1.0));
        col = mix(col, vec3(0.55, 0.45, 0.10), run * 0.55); col = mix(col, vec3(0.30, 0.06, 0.04), smoothstep(0.62, 0.8, fbm(uv, 8, 5, 105)) * 0.5);` },
      pad: { rough: 0.62, strength: 4.0, body: /* glsl */`
        // square slabs, two by two, bevelled, with drain grooves (Chemical.16 tiles 5-6)
        vec2 s = uv * 8.0; ivec2 si = ivec2(floor(s)); vec2 f = fract(s); vec3 r = h3(si, 8, 121);
        float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)), bev = smoothstep(0.0, 0.07, e), a = fbm(uv, 16, 5, 123);
        float stain = smoothstep(0.55, 0.80, fbm(uv, 6, 5, 127) + r.x * 0.15);
        h = clamp(0.62 + a * 0.15 + r.z * 0.06, 0.0, 1.0) * (0.35 + 0.65 * bev);
        col = mix(vec3(0.33, 0.35, 0.34), vec3(0.50, 0.53, 0.51), a * 0.6 + r.y * 0.4) * (0.55 + 0.45 * bev);
        col = mix(col, vec3(0.40, 0.33, 0.12), stain * 0.35);` },
    },
    DEATH: {   // Darkworld: steel deck plates, seams and bolts; dark regolith under them (Death.16: grey plating)
      // the skin as HIGH and ULTRA see it (sf_ground.js, STYLE 4): three designs of 64 x 64 units, h = 1 the surface .. 0 the bottom of a pit (0.72 units). The metal is
      // grey without any colour; what has colour is a light: the ground shader takes the two apart again, also in the small levels far away
      sand: { rough: 0.42, strength: 2.2, pre: DECK, body: /* glsl */`
        // armour: large plates at three levels, score lines, hatches, a few rows of windows
        vec2 p = uv * 64.0, c, s; vec3 id; piece(p, 32.0, 3, 0.64, 11, c, s, id); vec2 q = p - c; float e = edge(q, s), m = min(s.x, s.y), w1 = fbm(uv, 24, 5, 17), g = mix(0.40, 0.58, id.x) * (id.z > 0.80 ? 0.50 : 1.0); vec3 lamp = vec3(0.0); float on1 = 0.0;
        h = 0.98 - 0.13 * floor(id.y * 3.0) - 0.34 * (1.0 - smoothstep(0.07, 0.17, e)) - 0.05 * (1.0 - smoothstep(0.17, 0.34, e));
        if (m > 7.0) {
          h -= 0.12 * (1.0 - smoothstep(0.03, 0.08, abs(e - 1.0))); vec2 mid = s * 0.5; float r = length(q - mid), R = m * 0.27;
          if (id.z < 0.26) { float b = bx(q - mid, vec2(m * 0.24, m * 0.17)); h -= 0.42 * on(b, 0.06); float bar = on(abs(fract((q.x + q.y * 0.0) * 1.25) - 0.5) - 0.24, 0.05); h += 0.30 * bar * on(b + 0.25, 0.05); g = mix(g, 0.26, on(b, 0.06)); on1 = on(b + 0.25, 0.05) * (1.0 - bar) * step(0.5, fract(id.z * 31.0)); lamp = vec3(1.0, 0.34, 0.0) * 0.8; }
          else if (id.z < 0.44) { h -= 0.30 * on(abs(r - R) - 0.16, 0.05) + 0.16 * on(r - R * 0.62, 0.05); float a = atan(q.y - mid.y, q.x - mid.x) * 0.954930 + 0.5; h += 0.14 * on(abs(fract(a) - 0.5) - 0.12, 0.02) * on(r - R * 0.58, 0.05) * on(R * 0.18 - r, 0.05); on1 = on(abs(r - R) - 0.07, 0.03); lamp = vec3(0.0, 0.80, 1.0); }
          else if (id.z < 0.62) { vec2 u = q - vec2(1.6); float n = on(-min(e - 1.5, 0.0), 0.02), bar = abs(fract((s.x > s.y ? u.y : u.x) / 1.5) - 0.5); h -= 0.16 * n * (1.0 - smoothstep(0.05, 0.09, bar)); }
          else { vec2 u = abs(q - mid) - (mid - 1.9); float b = length(u); h -= 0.22 * on(abs(b - 0.42) - 0.10, 0.04); }
        } else if (m > 3.0) { float b = bx(q - s * 0.5, s * 0.5 - 0.85); h -= 0.14 * on(abs(b) - 0.05, 0.04); if (id.z > 0.55 && id.z < 0.7) { h -= 0.26 * on(b, 0.05); g *= mix(1.0, 0.7, on(b, 0.05)); vec2 t = abs(fract(q * 1.4) - 0.5); h += 0.18 * on(b + 0.1, 0.05) * on(max(t.x, t.y) - 0.34, 0.05); } }
        vec2 rv = fract(q * 1.6) - 0.5; h += 0.07 * on(length(rv) - 0.13, 0.05) * on(abs(e - 0.45) - 0.30, 0.03) * step(id.x, 0.5);
        if (id.y > 0.55 && max(s.x, s.y) > 7.0) { vec2 a = s.x >= s.y ? q : q.yx; float len = max(s.x, s.y), i = floor(a.x * 1.6), b = bx(vec2(fract(a.x * 1.6) / 1.6 - 0.3125, a.y - 0.62), vec2(0.17, 0.09)), lit = step(0.30, h3(ivec2(int(i), int(c.x + c.y * 7.0)), 4096, 23).x) * step(0.9, a.x) * step(a.x, len - 0.9); h -= 0.10 * on(b - 0.05, 0.03); on1 = max(on1, on(b, 0.03) * lit); lamp = id.z < 0.5 ? vec3(1.0, 0.62, 0.05) : vec3(0.05, 0.75, 1.0); }
        g *= (0.86 + 0.26 * w1) * mix(1.0, 0.72, smoothstep(0.50, 0.72, fbm(uv, 9, 5, 19))) * (0.55 + 0.45 * smoothstep(0.04, 0.16, e)); g = mix(g, 0.74, smoothstep(0.10, 0.30, w1 - 0.42) * on(abs(e - 0.20) - 0.06, 0.04) * 0.6);
        col = mix(vec3(g), lamp, on1);` },
      scree: { rough: 0.46, strength: 2.2, pre: DECK, body: /* glsl */`
        // a town of machines: blocks of four sizes close together, light in the streets between them
        vec2 p = uv * 64.0; float w1 = fbm(uv, 30, 5, 31), g = 0.17 + 0.08 * w1, on1 = 0.0; h = 0.06 + 0.05 * w1; vec3 lamp = vec3(1.0, 0.42, 0.0);
        vec2 st = abs(fract(p / 8.0 + 0.5) - 0.5) * 8.0; vec3 sr = h3(ivec2(floor(p / 8.0 + 0.5)), 8, 33); on1 = max(on(abs(st.x) - 0.09, 0.03) * step(0.45, sr.x), on(abs(st.y) - 0.09, 0.03) * step(0.60, sr.y));
        for (int k = 0; k < 4; k++) {
          float a = k == 0 ? 16.0 : k == 1 ? 8.0 : k == 2 ? 4.0 : 2.0; int n = int(64.0 / a); ivec2 i = ivec2(floor(p / a)); vec3 r = h3(i, n, 40 + k * 7), z = h3(i, n, 43 + k * 7); if (r.x > (k == 0 ? 0.70 : k == 1 ? 0.86 : k == 2 ? 0.66 : 0.50)) continue;
          vec2 hs = a * vec2(0.27 + 0.19 * z.x, 0.27 + 0.19 * z.y), ct = (vec2(i) + 0.5) * a + (r.yz - 0.5) * (a * 0.94 - 2.0 * hs), q = p - ct; float d = bx(q, hs), ins = on(d, 0.045), top = (k == 0 ? 0.46 : k == 1 ? 0.62 : k == 2 ? 0.80 : 0.97) * (0.82 + 0.18 * z.z); if (ins <= 0.0) continue;
          float t = top - 0.11 * on(d + a * 0.045 + 0.10, 0.04); if (z.z > 0.66 && k < 3) { float bar = on(abs(fract(q.x * (k == 0 ? 0.75 : 1.5)) - 0.5) - 0.26, 0.05); t -= 0.16 * on(d + a * 0.09, 0.04) * (1.0 - bar); }
          if (t > h) { h = mix(h, t, ins); g = mix(g, mix(0.26, 0.56, z.x * 0.6 + r.y * 0.4), ins); on1 *= 1.0 - ins; float ln = on(bx(q - hs * vec2(z.x > 0.5 ? 0.55 : -0.55, z.y > 0.5 ? 0.6 : -0.6), vec2(0.16, 0.10)), 0.03) * step(0.62, r.z); if (ln > 0.0) { on1 = max(on1, ln); lamp = r.z > 0.86 ? vec3(1.0, 0.05, 0.25) : vec3(0.0, 0.85, 1.0); } }
        }
        g *= (0.84 + 0.30 * w1) * (0.70 + 0.30 * smoothstep(0.0, 0.5, h)); col = mix(vec3(g), lamp, on1);` },
      canopy: { rough: 0.38, strength: 2.2, pre: DECK, body: /* glsl */`
        // machinery: bundles of ducts that cross, a great hatch with a ring of light, tanks, grilles over something hot
        vec2 p = uv * 64.0; float w1 = fbm(uv, 26, 5, 51), g = 0.30, on1 = 0.0; vec3 lamp = vec3(0.0, 0.85, 1.0); vec2 c, s; vec3 id; piece(p, 16.0, 1, 0.45, 53, c, s, id); vec2 q = p - c; float e = edge(q, s); bool ax = id.x > 0.5; vec2 a = ax ? q : q.yx, sa = ax ? s : s.yx;
        if (id.z < 0.52) {      // ducts
          float wd = id.y > 0.5 ? 1.0 : 2.0, x = fract(a.y / wd) - 0.5, tube = sqrt(max(0.0, 1.0 - x * x * 5.2)), cl = on(abs(fract(a.x / 5.333) - 0.5) - 0.045, 0.012); h = 0.20 + tube * (0.42 + 0.12 * cl); g = mix(0.24, 0.50, tube) * (0.85 + 0.3 * h3(ivec2(int(floor(a.y / wd)), int(c.x + c.y * 9.0)), 4096, 57).x);
          float lit = step(0.80, h3(ivec2(int(floor(a.y / wd)), int(c.x + c.y * 9.0)), 4096, 59).x); on1 = lit * cl * on(abs(x) - 0.10, 0.03); lamp = vec3(1.0, 0.55, 0.0);
        } else if (id.z < 0.76) {      // tanks
          float rr = min(s.x, s.y) > 12.0 ? 4.0 : 2.0; vec2 t = fract(q / (2.0 * rr)) * 2.0 * rr - rr; float r = length(t) / rr; h = 0.12 + 0.70 * sqrt(max(0.0, 1.0 - r * r * 1.5)); h = r > 0.80 ? 0.12 : max(h, 0.42); g = mix(0.22, 0.56, smoothstep(0.86, 0.74, r)); h -= 0.10 * on(abs(r - 0.42) - 0.03, 0.02);
        } else {      // grilles
          float bar = on(abs(fract(a.x * 1.0) - 0.5) - 0.22, 0.05), fr = on(0.8 - e, 0.05); h = mix(0.80, 0.12 + 0.52 * bar, fr); g = mix(0.46, 0.20 + 0.18 * bar, fr); on1 = fr * (1.0 - bar) * 0.75 * smoothstep(0.35, 0.65, fbm(uv, 12, 3, 61)); lamp = vec3(1.0, 0.24, 0.0);
        }
        float sm = 1.0 - smoothstep(0.10, 0.22, e); h = mix(h, 0.30, sm); g = mix(g, 0.24, sm);
        for (int k = 0; k < 2; k++) {      // the hatches stand over all of it
          vec2 m = k == 0 ? vec2(20.0, 42.0) : vec2(47.0, 15.0); float R = k == 0 ? 11.0 : 7.0, r = length(p - m); if (r > R + 0.4) continue; float an = atan(p.y - m.y, p.x - m.x) * 0.1591549 * (k == 0 ? 24.0 : 16.0), rib = on(abs(fract(an) - 0.5) - 0.10, 0.03), i = on(r - R, 0.06);
          float t = 0.95 - 0.40 * on(abs(r - R * 0.86) - 0.28, 0.05) - 0.24 * on(r - R * 0.70, 0.05) + 0.16 * rib * on(r - R * 0.66, 0.05) * on(R * 0.30 - r, 0.05) - 0.30 * on(r - R * 0.22, 0.05); h = mix(h, t, i); g = mix(g, 0.44 + 0.08 * rib, i); on1 = mix(on1, on(abs(r - R * 0.86) - 0.12, 0.04), i); if (i > 0.5) lamp = k == 0 ? vec3(0.0, 0.85, 1.0) : vec3(1.0, 0.05, 0.40);
        }
        g *= (0.84 + 0.30 * w1) * (0.62 + 0.38 * smoothstep(0.05, 0.55, h)); col = mix(vec3(g), lamp, on1);` },
      grass: { rough: 0.36, strength: 4.0, body: /* glsl */`
        vec2 s = uv * 4.0; ivec2 si = ivec2(floor(s)); vec2 f = fract(s); vec3 r = h3(si, 4, 11);
        float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)), seam = smoothstep(0.004, 0.012, e);
        vec2 g = abs(f - 0.5); float inset = step(0.30, max(g.x, g.y)) * step(max(g.x, g.y), 0.33);
        float bolt = 1.0 - smoothstep(0.008, 0.016, length(abs(f - 0.5) - 0.455)), a = fbm(uv, 12, 5, 13), wear = smoothstep(0.55, 0.85, fbm(uv, 20, 5, 17));
        float sub = step(0.55, r.x) * (1.0 - step(0.008, min(abs(f.x - 0.5), abs(f.y - 0.5))));
        h = clamp(0.60 + r.z * 0.10 + a * 0.10 - inset * 0.25 - sub * 0.3 + bolt * 0.25, 0.0, 1.0) * (0.4 + 0.6 * seam);
        col = mix(vec3(0.26, 0.27, 0.30), vec3(0.42, 0.43, 0.47), r.y * 0.6 + a * 0.4) * (0.55 + 0.45 * seam) * (1.0 - inset * 0.25);
        col = mix(col, vec3(0.62, 0.63, 0.66), wear * 0.35); col += bolt * 0.12;` },
      soil: { rough: 0.90, strength: 6.0, body: /* glsl */`
        float a = fbm(uv, 8, 6, 51); vec2 o; vec4 v = voro(uv + a * 0.02, 40, 61, o);
        float shard = smoothstep(0.30, 0.05, v.x) * step(0.62, v.z);
        h = clamp(a * 0.5 + shard * 0.5, 0.0, 1.0);
        col = mix(vec3(0.06, 0.06, 0.075), vec3(0.20, 0.19, 0.21), a); col = mix(col, vec3(0.45, 0.45, 0.48), shard * 0.7);` },
      rock: { rough: 0.55, strength: 7.5, body: /* glsl */`
        // the hull in section: decks, ribs and conduit runs
        float a = fbm(uv, 10, 5, 81), y = uv.y * 12.0, deck = fract(y), rib = fract(uv.x * 10.0 + floor(y) * 0.37);
        float slab = smoothstep(0.0, 0.06, deck) * (1.0 - smoothstep(0.80, 0.86, deck)), r = step(0.88, rib);
        float pipe = smoothstep(0.86, 0.90, deck) * (1.0 - smoothstep(0.96, 1.0, deck)), lamp = step(0.93, h3(ivec2(floor(uv.x * 30.0), floor(y)), 512, 85).x) * pipe;
        h = clamp(slab * (0.55 + a * 0.3) + r * 0.35 + pipe * 0.5, 0.0, 1.0);
        col = mix(vec3(0.10, 0.10, 0.12), vec3(0.36, 0.37, 0.41), slab * (0.6 + a * 0.5)); col = mix(col, vec3(0.20, 0.21, 0.24), r * 0.6);
        col = mix(col, vec3(0.30, 0.18, 0.08), pipe * 0.8); col = mix(col, vec3(0.9, 0.85, 0.7), lamp * 0.6);` },
      pad: { rough: 0.30, strength: 4.0, body: /* glsl */`
        vec2 s = uv * 2.0; ivec2 si = ivec2(floor(s)); vec2 f = fract(s); vec3 r = h3(si, 2, 121);
        float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)), seam = smoothstep(0.003, 0.010, e), a = fbm(uv, 16, 5, 123);
        float grid = max(1.0 - smoothstep(0.0, 0.01, abs(fract(f.x * 8.0) - 0.5) - 0.47), 1.0 - smoothstep(0.0, 0.01, abs(fract(f.y * 8.0) - 0.5) - 0.47));
        h = clamp(0.65 + a * 0.12 - grid * 0.12, 0.0, 1.0) * (0.45 + 0.55 * seam);
        col = mix(vec3(0.34, 0.35, 0.38), vec3(0.48, 0.49, 0.53), a * 0.7 + r.x * 0.3) * (0.6 + 0.4 * seam) * (1.0 - grid * 0.15);` },
    },
    ICE: {   // snow fields, blue ice in the cliffs and the cuts, frosted plating (Ice.16: snow, ice sheets, panels)
      // look 3: wind-packed snow (long low ridges, a fine grain, a few glazed patches) in place of the rippled sheet
      grass: { rough: 0.74, strength: 5.0, body: /* glsl */`
        float a = fbm(uv, 5, 5, 11), b = fbm(uv, 28, 4, 19), g = vn(uv, 512, 23), g2 = vn(uv, 300, 27);
        float drift = fbA(uv + vec2(a * 0.05, 0.0), ivec2(5, 26), 5, 29), ridge = smoothstep(0.38, 0.70, drift), lee = smoothstep(0.52, 0.40, drift);
        float glaze = smoothstep(0.66, 0.82, fbm(uv, 9, 4, 31));
        h = clamp(0.30 + a * 0.22 + ridge * 0.34 + b * 0.10 + (g + g2) * 0.035 - glaze * 0.10, 0.0, 1.0);
        col = mix(vec3(0.50, 0.55, 0.64), vec3(0.65, 0.68, 0.73), smoothstep(0.25, 0.80, h)); col = mix(col, vec3(0.47, 0.54, 0.66), lee * 0.42);
        col = mix(col, vec3(0.44, 0.57, 0.70), glaze * 0.55); col *= 0.95 + 0.07 * g;` },
      soil: { rough: 0.30, strength: 4.0, body: /* glsl */`
        // packed snow and blue ice in the floor of a cut
        float a = fbm(uv, 7, 6, 51); vec2 o; vec4 v = voro(uv + a * 0.03, 16, 61, o);
        float ice = smoothstep(0.56, 0.80, a + v.z * 0.2), crack = 1.0 - smoothstep(0.0, 0.03, v.y);
        h = clamp(a * 0.5 + (1.0 - ice) * 0.3 - crack * 0.2, 0.0, 1.0);
        col = mix(vec3(0.58, 0.63, 0.71), vec3(0.40, 0.57, 0.70), ice); col = mix(col, vec3(0.72, 0.77, 0.82), crack * 0.5);` },
      rock: { rough: 0.38, strength: 7.0, body: /* glsl */`
        // ice cliff: pale layered ice, snow caught on the ledges, a few deep blue fractures
        vec2 w = vec2(fbm(uv, 5, 5, 81), fbm(uv, 5, 5, 87)) - 0.5; vec2 q = uv + w * 0.12, o;
        float band = fract(q.y * 6.0 + fbA(uv, ivec2(3, 8), 4, 89) * 1.2), snow = smoothstep(0.74, 0.90, band) * smoothstep(0.35, 0.60, fbm(uv, 12, 4, 99));
        vec4 A = voro(q, 9, 91, o); float fac = clamp(0.5 + dot(o, A.zw * 2.0 - 1.0) * 1.2, 0.0, 1.0), f = fbm(uv, 20, 5, 101);
        float fis = smoothstep(0.93, 0.995, 1.0 - abs(2.0 * fbA(q, ivec2(14, 4), 4, 95) - 1.0));
        h = clamp(fac * 0.55 + f * 0.3 + snow * 0.25 - fis * 0.3, 0.0, 1.0);
        col = mix(vec3(0.31, 0.46, 0.58), vec3(0.56, 0.69, 0.77), clamp(fac * 0.7 + f * 0.4, 0.0, 1.0)); col = mix(col, vec3(0.70, 0.74, 0.79), snow * 0.9);
        col = mix(col, vec3(0.13, 0.32, 0.50), fis * 0.75);` },
      sand: { rough: 0.10, strength: 2.0, body: /* glsl */`
        // bare ice from above. h = how white it is: long cracks that branch, fans of small ones, bubbles in clusters, old frost (sf_ground.js looks into it in three depths)
        vec2 w = vec2(fbm(uv, 6, 5, 111), fbm(uv, 6, 5, 113)) - 0.5, o, o2; float r1 = 1.0 - abs(2.0 * fbm(uv + w * 0.12, 4, 5, 115) - 1.0), r2 = 1.0 - abs(2.0 * fbm(uv - w * 0.10, 11, 4, 117) - 1.0), zone = smoothstep(0.48, 0.62, fbm(uv, 5, 4, 119));
        vec4 v = voro(uv + w * 0.05, 5, 121, o), b = voro(uv, 90, 123, o2); float line = 1.0 - smoothstep(0.0, 0.010, v.y), veil = (1.0 - smoothstep(0.0, 0.10, v.y)) * 0.22;
        float bub = smoothstep(0.34, 0.22, b.x) * step(0.62, b.z) * smoothstep(0.52, 0.64, fbm(uv, 8, 4, 125));
        h = clamp(smoothstep(0.972, 0.998, r1) * 0.85 + smoothstep(0.955, 0.998, r2) * 0.55 * zone + line * 0.95 + veil + bub * 0.65 + 0.16 * smoothstep(0.45, 0.75, fbm(uv, 14, 5, 127)), 0.0, 1.0);
        col = mix(vec3(0.30, 0.56, 0.68), vec3(0.80, 0.90, 0.95), h);` },
      pad: { rough: 0.55, strength: 4.0, body: /* glsl */`
        vec2 s = uv * 4.0; ivec2 si = ivec2(floor(s)); vec2 f = fract(s); vec3 r = h3(si, 4, 121);
        float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)), seam = smoothstep(0.004, 0.014, e), a = fbm(uv, 10, 6, 123);
        float frost = smoothstep(0.40, 0.80, fbm(uv, 14, 5, 127) + (0.5 - e) * 0.4);
        h = clamp(0.58 + r.z * 0.08 + a * 0.15 + frost * 0.1, 0.0, 1.0) * (0.45 + 0.55 * seam);
        col = mix(vec3(0.36, 0.37, 0.40), vec3(0.52, 0.53, 0.56), a * 0.6 + r.x * 0.4) * (0.65 + 0.35 * seam); col = mix(col, vec3(0.86, 0.90, 0.94), frost * 0.55);` },
    },
    PLASTIC: {   // glossy goo, red and green in veins over a dark green bed (Plastic.16), grey stone plating
grass: { rough: 0.15, strength: 5.5, body: /* glsl */`
        // look 3, pass 2: goo in broad cushions with flat glossy tops and deep seams (it read as scales before); each
        // cushion its own green, from teal to yellow-green; red runs in some of the seams
        float a = fbm(uv, 4, 5, 11); vec2 o; vec4 v = voro(uv + a * 0.16, 3, 13, o), w = voro(uv + a * 0.08, 11, 17, o);
        float top = smoothstep(0.0, 0.26, v.y), lobe = top * (0.93 + 0.07 * smoothstep(0.10, 0.0, w.x) * step(0.7, w.z)), seam = 1.0 - smoothstep(0.0, 0.07, v.y);      // a few dimples, no second crackle
        float red = seam * smoothstep(0.52, 0.66, fbm(uv, 5, 4, 21));
        h = clamp(lobe * 0.80 + a * 0.20, 0.0, 1.0);
        col = mix(vec3(0.0, 0.02, 0.012), vec3(0.035, 0.24, 0.12) * mix(vec3(0.70, 1.0, 1.30), vec3(1.35, 1.08, 0.55), v.z), lobe) + vec3(0.06, 0.26, 0.15) * pow(lobe, 5.0) * 0.5;
        col = mix(col, vec3(0.48, 0.03, 0.02), red * 0.85);` },
      rock: { rough: 0.25, strength: 8.0, body: /* glsl */`
        float a = fbm(uv, 4, 5, 81); vec2 o; vec4 v = voro(uv + a * 0.16, 5, 83, o);
        float lobe = smoothstep(0.0, 0.40, v.y), red = step(0.84, v.z);
        h = clamp(lobe * 0.8 + a * 0.2, 0.0, 1.0);
        col = mix(vec3(0.01, 0.01, 0.0), mix(vec3(0.03, 0.18, 0.05), vec3(0.36, 0.03, 0.02), red), lobe) + mix(vec3(0.15, 0.45, 0.15), vec3(0.70, 0.25, 0.18), red) * pow(lobe, 4.0) * 0.3;` },
      soil: { rough: 0.35, strength: 4.0, body: /* glsl */`
        float a = fbm(uv, 8, 6, 51), b = fbm(uv, 40, 4, 53); h = clamp(a * 0.6 + b * 0.3, 0.0, 1.0);
        col = mix(vec3(0.03, 0.06, 0.03), vec3(0.14, 0.20, 0.10), a) * (0.7 + 0.5 * b);` },
      pad: { rough: 0.75, strength: 5.0, body: /* glsl */`
        // dark stone plating with flecks (Plastic.16 tiles 0-15)
        vec2 s = uv * 4.0; ivec2 si = ivec2(floor(s)); vec2 f = fract(s); vec3 r = h3(si, 4, 121);
        float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)), seam = smoothstep(0.004, 0.016, e), a = fbm(uv, 10, 6, 123), fl = step(0.93, vn(uv, 300, 125));
        h = clamp(0.58 + a * 0.2 + r.z * 0.08 + fl * 0.1, 0.0, 1.0) * (0.45 + 0.55 * seam);
        col = mix(vec3(0.17, 0.17, 0.18), vec3(0.30, 0.30, 0.31), a * 0.7 + r.y * 0.3) * (0.6 + 0.4 * seam) + fl * 0.10;` },
    },
  };
  PLANET_MATS.EARTH2 = PLANET_MATS.EARTH = {};
  // space has no ground: its layers are what the rocks are made of (sf_space_rocks.js). Greys, the mission gives the colour. rock: broken faces, soil:
  // dust and small pits, sand: ice with cracks, crust: slag
  PLANET_MATS.SPACE = {
    rock: { rough: 0.86, strength: 9.0, body: /* glsl */`
      float a = fbm(uv, 6, 6, 11); vec2 w = vec2(fbm(uv, 5, 5, 81), fbm(uv, 5, 5, 87)) - 0.5, o, o2, o3; vec4 A = voro(uv + w * 0.14, 7, 13, o), B = voro(uv + w * 0.10, 19, 17, o2), C = voro(uv + w * 0.06, 47, 19, o3);
      float fa = clamp(0.5 + dot(o, A.zw * 2.0 - 1.0) * 1.25, 0.0, 1.0), fb = clamp(0.5 + dot(o2, B.zw * 2.0 - 1.0) * 1.3, 0.0, 1.0), fc = clamp(0.5 + dot(o3, C.zw * 2.0 - 1.0) * 1.3, 0.0, 1.0), g = fbm(uv, 60, 4, 23), cr = smoothstep(0.0, 0.035, A.y + (g - 0.5) * 0.05);
      h = clamp(fa * 0.46 + fb * 0.26 + fc * 0.10 + a * 0.22 + g * 0.12 - 0.06, 0.0, 1.0) * (0.62 + 0.38 * cr); col = vec3(0.60) * (0.50 + 0.75 * h) * (0.84 + 0.32 * g) * (0.86 + 0.28 * A.w); col = mix(col, vec3(0.42, 0.38, 0.35), smoothstep(0.52, 0.76, fbm(uv, 9, 5, 31)) * 0.5);` },
    soil: { rough: 0.94, strength: 6.0, body: /* glsl */`
      float a = fbm(uv, 7, 6, 51), g = fbm(uv, 90, 3, 53); h = 0.50 + (a - 0.5) * 0.42 + (g - 0.5) * 0.12; vec2 o;
      for (int k = 0; k < 3; k++) { int per = k == 0 ? 6 : k == 1 ? 15 : 37; float m = k == 0 ? 1.0 : k == 1 ? 0.62 : 0.36; vec4 v = voro(uv, per, 57 + k * 5, o); float d = v.x / (0.14 + 0.24 * v.z); if (v.w > 0.35) h += m * (d < 1.0 ? -0.22 * (1.0 - d * d) : 0.0) + m * 0.10 * exp(-pow((d - 1.06) * 4.2, 2.0)); }
      h = clamp(h, 0.0, 1.0); col = vec3(0.58) * (0.62 + 0.62 * h) * (0.86 + 0.28 * g);` },
    sand: { rough: 0.46, strength: 5.0, body: /* glsl */`
      vec2 w = vec2(fbm(uv, 5, 5, 111), fbm(uv, 5, 5, 113)) - 0.5, o; float a = fbm(uv + w * 0.10, 9, 6, 115), l1 = pow(1.0 - abs(2.0 * fbm(uv + w * 0.12, 6, 6, 117) - 1.0), 22.0), l2 = pow(1.0 - abs(2.0 * fbm(uv - w * 0.16, 17, 5, 119) - 1.0), 16.0); vec4 v = voro(uv + w * 0.2, 9, 121, o); float fa = clamp(0.5 + dot(o, v.zw * 2.0 - 1.0) * 1.2, 0.0, 1.0);
      h = clamp(0.36 + fa * 0.34 + a * 0.30 - l1 * 0.30 - l2 * 0.14, 0.0, 1.0); col = vec3(0.70, 0.76, 0.82) * (0.62 + 0.46 * h) * (1.0 - 0.40 * l1 - 0.22 * l2); col = mix(col, vec3(0.44, 0.42, 0.42), smoothstep(0.55, 0.74, fbm(uv, 12, 5, 123)) * 0.55);` },
    crust: { rough: 0.70, strength: 8.0, body: /* glsl */`
      vec2 w2 = vec2(fbm(uv, 8, 4, 141), fbm(uv, 8, 4, 147)) * 0.08, o; vec4 A = voro(uv + w2, 8, 151, o); float f = fbm(uv, 32, 5, 161), pa = smoothstep(0.02, 0.26, A.y); h = clamp(pa * 0.7 + f * 0.3, 0.0, 1.0); col = vec3(0.42) * (0.4 + 0.8 * h) * (0.8 + 0.4 * A.z);` },
  };
  SF.PLANET_MATS = PLANET_MATS;
  const ORDER = ['grass', 'soil', 'rock', 'sand', 'pad', 'crust', 'scree', 'canopy'], NL = ORDER.length;

  function pass(renderer, quad, scene, cam, mat, target, layer) {
    quad.material = mat;
    renderer.setRenderTarget(target, layer || 0);
    renderer.render(scene, cam);
  }
  // three r158 only builds 2D / cube mips for render targets: finish the array textures by hand
  function arrayMips(renderer, tex) {
    const gl = renderer.getContext(), h = renderer.properties.get(tex).__webglTexture;
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, h);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    renderer.state.unbindTexture();
  }

  SF.matgen = {
    LAYER: { grass: 0, soil: 1, rock: 2, sand: 3, pad: 4, crust: 5, scree: 6, canopy: 7, normals: NL, macro: 2 * NL, water: 2 * NL + 1 }, NOISE, MATS,
    // pixels a layer at a quality; full: at HIGH
    sizeOf: (Q, full) => (full || 1024) * (Q && Q.ground < 1 ? (SMALL() ? 0.5 : 0.75) : 1),
    // full: the size at HIGH (sizeOf makes the one of the quality from it)
    build(renderer, full) {
      const t0 = performance.now(), low = () => !!(SF.gfx && SF.gfx.quality && SF.gfx.quality.ground < 1), wish = () => SF.matgen.sizeOf(SF.gfx && SF.gfx.quality, full), deep = () => 2 * NL + (low() ? 1 : 2); let size = wish();      // deep: how many layers. The patterns of the water are not for LOW: its water is a plane
      const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
      const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      const mk = (body, uniforms, pre) => new THREE.ShaderMaterial({ vertexShader: VS, uniforms: uniforms || {}, depthTest: false, depthWrite: false,
        fragmentShader: 'precision highp int; varying vec2 vUv;\n' + NOISE + (pre || '') + '\nvoid main() { vec2 uv = vUv;\n' + body + '\n}' });
      const tmp = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      // one array holds everything a ground needs, so that a shader spends one of its 16 texture units on it: the colours, the normals (+ NL), the
      // macro map, patterns for water (R, G light nets on the bottom, B foam in lace, A foam in bubbles)
      const arr = new THREE.WebGLArrayRenderTarget(size, size, deep()), mats = arr.texture; arr.depthBuffer = false;
      mats.format = THREE.RGBAFormat; mats.type = THREE.UnsignedByteType; mats.wrapS = mats.wrapT = THREE.RepeatWrapping; mats.magFilter = THREE.LinearFilter; mats.minFilter = THREE.LinearMipmapLinearFilter; mats.anisotropy = aniso; mats.generateMipmaps = false;
      const copy = mk('gl_FragColor = texture(uT, uv);', { uT: { value: tmp.texture } }, 'uniform sampler2D uT;');
      const nrm = mk(/* glsl */`
        float e = 1.0 / uSize, c = texture(uT, uv).a;
        float l = texture(uT, uv - vec2(e, 0.0)).a, r = texture(uT, uv + vec2(e, 0.0)).a, d = texture(uT, uv - vec2(0.0, e)).a, u = texture(uT, uv + vec2(0.0, e)).a;
        vec3 n = normalize(vec3((l - r) * uStr * 4.0, (d - u) * uStr * 4.0, 1.0));
        float occ = 0.0;
        for (int k = 0; k < 12; k++) { float a = float(k) * 2.39996, q = (2.0 + float(k) * 1.6) / 1024.0; occ += max(0.0, texture(uT, uv + vec2(cos(a), sin(a)) * q).a - c); }
        gl_FragColor = vec4(n.xy * 0.5 + 0.5, clamp(uRough + (0.5 - c) * 0.22, 0.05, 1.0), clamp(1.0 - occ * 0.30, 0.0, 1.0));`,
        { uT: { value: tmp.texture }, uSize: { value: size }, uStr: { value: 1 }, uRough: { value: 0.8 } },
        'uniform sampler2D uT; uniform float uSize, uStr, uRough;');
      // In two steps, as sf_textures.js does it: here every shader is handed to the browser (it translates them side by side as long as nobody asks for one),
      // finish() draws, right before the first picture of the game (sf_gfx.js). Measured with tools/start_line.js: 2.2 s of waiting less
      const todo = [], hand = (list) => SF.shaders.want(list);
      const later = (m, target, layer) => { todo.push([m, target, layer]); };
      // the layers of a planet (PLANET_MATS, Earth's bodies where a planet has none); again on a planet change
      let plan = null, again = true;      // again: the array is new, its copy of the macro map is missing; 2: only its small levels are out of date
      const planned = (planet) => { const P = PLANET_MATS[planet] || {}; return { list: ORDER.map((name) => { const M = P[name] || MATS[name]; return { M, m: mk('vec3 col = vec3(0.5); float h = 0.5;\n' + M.body + '\ngl_FragColor = vec4(col, h);', null, M.pre) }; }) }; };
      // one layer: its picture, its normals
      const lay = ({ M, m }, i) => {
        pass(renderer, quad, scene, cam, m, tmp);
        pass(renderer, quad, scene, cam, copy, arr, i);
        nrm.uniforms.uStr.value = M.strength * size / 1024; nrm.uniforms.uRough.value = M.rough;
        pass(renderer, quad, scene, cam, nrm, arr, i + NL);
        m.dispose();
      };
      SF.matgen.planet = 'EARTH'; plan = planned('EARTH');
      SF.matgen.setPlanet = (planet) => {
        const same = (PLANET_MATS[planet] || {}) === (PLANET_MATS[SF.matgen.planet] || {}); SF.matgen.planet = planet; if (same) return;
        if (plan) for (const l of plan.list) l.m.dispose(); plan = planned(planet); hand(plan.list.map((l) => l.m));
      };
      // another quality: the same array in another size (three.js gives the old memory back and asks for the new one when it is first drawn into)
      SF.matgen.follow = () => {
        const n = wish(), d = deep(), i = todo.findIndex((t) => t[0] === wp); if (n === size && d === arr.depth) return; size = n; arr.setSize(n, n, d); tmp.setSize(n, n); nrm.uniforms.uSize.value = n; again = true;
        if (!plan) plan = planned(SF.matgen.planet); plan.at = 0; if (i >= 0) todo.splice(i, 1); if (!low()) later(wp, arr, 2 * NL + 1); hand([...todo.map((t) => t[0]), ...plan.list.map((l) => l.m)]);
      };

      const rt2d = (s, type) => new THREE.WebGLRenderTarget(s, s, { type: type || THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso });
      // macro noise over the whole 256-cell world: R dry / lush, G woodland, B bare soil, A breakup
      const macro = rt2d(1024);
      const mm = mk(`float w = fbm(uv, 5, 4, 201) * 0.08;
        gl_FragColor = vec4(fbm(uv + w, 9, 7, 211), fbm(uv - w, 14, 6, 223), fbm(uv + w, 26, 6, 227), fbm(uv, 120, 3, 229));`);
      later(mm, macro);

      // waves: normal.xy (signed, * 0.5 + 0.5), height, foam streaks. Sum of directional waves with integer frequencies
      const waves = rt2d(1024);
      const wtmp = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      const wm = mk(/* glsl */`
        float s = 0.0; vec2 q = uv + vec2(fbm(uv, 4, 4, 301), fbm(uv, 4, 4, 307)) * 0.045;
        for (int k = 0; k < 26; k++) {
          vec3 r = h3(ivec2(k, 3), 64, 311); float m = 3.0 + pow(float(k) / 25.0, 1.6) * 44.0, a = (r.x - 0.5) * 2.5 + 0.6;
          vec2 d = floor(vec2(cos(a), sin(a)) * m + 0.5);
          float w = sin(dot(q, d) * 6.2831853 + r.y * 6.2831853); s += (1.0 - pow(abs(w), 0.75)) * 1.5 / (2.0 + length(d) * 0.55);
        }
        s = s * 0.19 + fbm(uv, 40, 4, 317) * 0.09;
        gl_FragColor = vec4(s, fbm(uv + s * 0.05, 18, 6, 331), 0.0, 1.0);`);
      later(wm, wtmp);
      const wn = mk(/* glsl */`
        const float e = 1.0 / 1024.0; vec2 c = texture(uT, uv).xy;
        float l = texture(uT, uv - vec2(e, 0.0)).r, r = texture(uT, uv + vec2(e, 0.0)).r, d = texture(uT, uv - vec2(0.0, e)).r, u = texture(uT, uv + vec2(0.0, e)).r;
        gl_FragColor = vec4(clamp(vec2(l - r, d - u) * 26.0, -1.0, 1.0) * 0.5 + 0.5, clamp(c.x, 0.0, 1.0), c.y);`, { uT: { value: wtmp.texture } }, 'uniform sampler2D uT;');
      later(wn, waves);

      // the last two layers of the array: the macro map once more, and the patterns the water draws with
      const wp = mk(/* glsl */`
        vec4 q; for (int k = 0; k < 2; k++) {                              // light nets: soft cells, bent, their borders bright where three of them meet
          vec2 w = vec2(fbm(uv, 7, 3, 341 + k * 9), fbm(uv, 7, 3, 344 + k * 9)) * 0.075, o; vec4 a = voro(uv + w, 13, 347 + k, o), b = voro(uv + w * 1.6 + 0.37, 21, 351 + k, o); float n = pow(1.0 - clamp(a.y * 1.5, 0.0, 1.0), 5.0) + 0.6 * pow(1.0 - clamp(b.y * 1.4, 0.0, 1.0), 6.0); if (k == 0) q.x = clamp(n, 0.0, 1.0); else q.y = clamp(n, 0.0, 1.0);
        }
        vec2 w = vec2(fbm(uv, 9, 5, 361), fbm(uv, 9, 5, 363)) * 0.10, o; vec4 l1 = voro(uv + w, 11, 365, o), l2 = voro(uv + w * 0.8, 29, 367, o), l3 = voro(uv, 90, 369, o);
        q.z = clamp((1.0 - smoothstep(0.0, 0.30, l1.y)) * 0.75 + (1.0 - smoothstep(0.0, 0.34, l2.y)) * 0.55 + (fbm(uv, 24, 5, 371) - 0.5) * 0.7, 0.0, 1.0); q.w = clamp(smoothstep(0.55, 0.15, l3.x) * (0.5 + 0.5 * l3.z) + smoothstep(0.5, 0.1, l2.x) * 0.4, 0.0, 1.0); gl_FragColor = q;`);
      if (!low()) later(wp, arr, 2 * NL + 1); hand([copy, nrm, ...todo.map((t) => t[0]), ...plan.list.map((l) => l.m)]);
      // ms: so long at most, and a shader that is not translated yet is not waited for; true when everything is drawn. Without ms: all of it, now (before every picture: nearly always nothing)
      SF.matgen.step = (ms) => {
        if (!plan && !todo.length && !again) return true; const t1 = performance.now(), prev = renderer.getRenderTarget(), ac = renderer.autoClear, S = SF.shaders; let left = true; renderer.autoClear = true;
        const can = (m) => { if (ms === undefined) return true; if (performance.now() - t1 > ms) return false; return [m, copy, nrm].every(S.here); };
        if (plan) { const L = plan.list; plan.at = plan.at || 0; while (plan.at < L.length && can(L[plan.at].m)) lay(L[plan.at], plan.at++); if (plan.at >= L.length) { plan = null; again = again || 2; } }
        while (todo.length && can(todo[0][0])) { const [m, target, layer] = todo.shift(); pass(renderer, quad, scene, cam, m, target, layer); m.dispose(); }
        if (!plan && !todo.length) {
          if (again === true) { copy.uniforms.uT.value = macro.texture; pass(renderer, quad, scene, cam, copy, arr, 2 * NL); copy.uniforms.uT.value = tmp.texture; wtmp.dispose(); }
          again = false; left = false; renderer.setRenderTarget(null); arrayMips(renderer, mats); tmp.dispose();      // (tmp, 8 MB: nobody looks at it until the next world. copy, nrm and the quad stay for that)
        }
        renderer.setRenderTarget(prev); renderer.autoClear = ac; SF.matgen.finishMs = performance.now() - t1; return !left;
      };
      SF.matgen.finish = () => { SF.matgen.step(); };
      SF.matgen.whole = () => !plan && !todo.length && !again;      // is every picture of the ground there? Relief and ground of a world are made from them once: from half of them they would stay wrong
      SF.matgen.size = () => size; SF.matgen.buildMs = performance.now() - t0;
      return { mats, macro: macro.texture, waves: waves.texture };
    },
  };
})(window);
