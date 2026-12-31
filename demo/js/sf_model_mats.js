// sf_model_mats.js — the pictures of the model materials 12 to 23 (paint, steel, composite, rubber, tread plate, machinery, grille, heat-stained steel,
// rooms behind windows, signs, warning stripes, cast concrete) and the list of all of them. sf_textures.js packs them with its own 1 to 11 into two
// arrays on the graphics card: 1024 pixels a layer, 512 on LOW, 2048 on ULTRA. No image files, nothing from outside: noise with whole-number lattices (every
// layer repeats without a seam) and two sheets drawn on a canvas. What the shader makes of them: sf_model_shader.js. invented look.
(function (SF) {
  'use strict';
  // name -> id (aMat's fourth number); TILE: metres (model units) one repeat of the picture covers, across and up
  SF.TEX = { none: 0, facade: 1, panes: 2, plating: 3, hull: 4, concrete: 5, foliage: 6, stone: 7, tiles: 8, decks: 9, cladding: 10, rubble: 11,
    paint: 12, steel: 13, composite: 14, rubber: 15, tread: 16, machine: 17, grille: 18, heat: 19, window: 20, sign: 21, stripes: 22, cast: 23 };
  SF.TEX_TILE = { 1: [32, 64], 2: [24, 24], 3: [24, 24], 4: [24, 24], 5: [48, 48], 7: [32, 32], 8: [26, 26], 9: [32, 32], 10: [32, 32], 11: [32, 32], 12: [5, 5], 13: [3, 3], 14: [1.5, 1.5], 15: [2, 2], 16: [2.4, 2.4], 17: [5, 5], 18: [1.6, 1.6], 19: [4, 1], 20: [1, 1], 21: [1, 1], 22: [2, 2], 23: [4, 4] };

  const NOISE = /* glsl */`
    uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
    vec3 h3(ivec2 p, ivec2 per, int seed) { p = ((p % per) + per) % per; return vec3(pcg(uvec3(uint(p.x), uint(p.y), uint(seed))) >> 8u) / 16777216.0; }
    float vn2(vec2 uv, ivec2 per, int seed) {
      vec2 p = uv * vec2(per); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
      return mix(mix(h3(i, per, seed).x, h3(i + ivec2(1, 0), per, seed).x, f.x), mix(h3(i + ivec2(0, 1), per, seed).x, h3(i + ivec2(1, 1), per, seed).x, f.x), f.y);
    }
    float fb2(vec2 uv, ivec2 per, int oct, int seed) { float s = 0.0, a = 0.5, n = 0.0; for (int k = 0; k < 7; k++) { if (k >= oct) break; s += vn2(uv, per, seed + k * 7) * a; n += a; a *= 0.5; per *= 2; } return s / n; }
    float fbm(vec2 uv, int per, int oct, int seed) { return fb2(uv, ivec2(per), oct, seed); }
    float scratch(vec2 uv, int seed) {                                 // fine lines that start and end, in two directions and their slants
      vec2 w = vec2(fbm(uv, 3, 2, seed + 90), fbm(uv, 3, 2, seed + 91)) * 0.05; float on = smoothstep(0.52, 0.66, fbm(uv, 7, 3, seed + 92));
      return on * max(smoothstep(0.76, 0.84, fb2(uv + w, ivec2(3, 260), 2, seed)), smoothstep(0.78, 0.86, fb2(uv - w.yx, ivec2(240, 4), 2, seed + 5)));
    }
    float rbox(vec2 p, vec2 b) { vec2 d = abs(p) - b; return -max(d.x, d.y); }      // inside > 0: distance to the nearest side`;

  // every body writes col (a tint round 0.73, the colour of the model multiplies it), h (height 0..1), r (roughness), m (mask, see the shader)
  const BODY = {
    // 12 painted metal, 5 m: hardly a pattern, what one sees is the light on it. m: where paint goes first
    12: { strength: 1.1, body: /* glsl */`
      float a = fbm(uv, 4, 5, 11), b = fbm(uv + a * 0.03, 19, 5, 17), g = vn2(uv, ivec2(512), 19), s = scratch(uv, 23), dent = fbm(uv, 8, 3, 29), st = fb2(uv, ivec2(90, 4), 4, 83);
      col = vec3(0.73) * (0.965 + 0.07 * a) * (0.985 + 0.03 * g) * (1.0 - 0.055 * smoothstep(0.48, 0.80, st)) * (1.0 - 0.025 * smoothstep(0.55, 0.80, b)); col += s * 0.035;
      h = 0.45 + dent * 0.16 + b * 0.05 + g * 0.012 - s * 0.04; r = 0.42 + (b - 0.5) * 0.28 + (a - 0.5) * 0.20 + (st - 0.5) * 0.16 + s * 0.10; m = clamp(b * 0.55 + fbm(uv, 72, 4, 41) * 0.50, 0.0, 1.0);` },
    // 13 bare steel, 3 m: drawn in one direction, oil and first rust. m: rust
    13: { strength: 1.0, body: /* glsl */`
      float g = fb2(uv, ivec2(5, 380), 4, 51), a = fbm(uv, 5, 5, 53), b = fbm(uv, 24, 5, 57), s = scratch(uv, 61);
      col = vec3(0.71, 0.725, 0.74) * (0.84 + 0.30 * g) * (0.90 + 0.18 * a); m = smoothstep(0.58, 0.82, b); col = mix(col, vec3(0.60, 0.47, 0.37), m * 0.35); col += s * 0.10;
      h = 0.5 + g * 0.06 + a * 0.06 - s * 0.05; r = 0.30 + 0.34 * b + (g - 0.5) * 0.24;` },
    // 14 dark composite, 1.5 m: a twill that only shows in the light
    14: { strength: 0.9, body: /* glsl */`
      vec2 p = uv * 72.0; float warp = step(mod(floor(p.x) + floor(p.y), 4.0), 1.5), w = 0.5 + 0.5 * cos((fract(warp > 0.5 ? p.x : p.y) - 0.5) * 6.2831853), a = fbm(uv, 6, 5, 71);
      col = vec3(0.73) * (0.86 + 0.10 * w + 0.10 * warp) * (0.90 + 0.18 * a); h = 0.45 + 0.07 * w + 0.03 * warp; r = 0.40 + 0.10 * warp + (a - 0.5) * 0.35; m = 0.0;` },
    // 15 rubber, 2 m
    15: { strength: 1.0, body: /* glsl */`
      float n = vn2(uv, ivec2(400), 81), a = fbm(uv, 9, 5, 83); col = vec3(0.73) * (0.80 + 0.12 * n + 0.25 * a); h = 0.5 + n * 0.05 + a * 0.05; r = 0.86 + (a - 0.5) * 0.2; m = 0.0;` },
    // 16 tread plate, 2.4 m: lozenges crosswise, bright where boots have been. m: bare metal
    16: { strength: 2.2, body: /* glsl */`
      vec2 q = uv * 24.0, f = fract(q) - 0.5; ivec2 c = ivec2(floor(q)); float s = ((c.x + c.y) & 1) == 0 ? 1.0 : -1.0;
      vec2 d = vec2(f.x + s * f.y, f.y - s * f.x) * 0.70710678; float up = smoothstep(1.0, 0.62, length(d / vec2(0.43, 0.13))), a = fbm(uv, 5, 5, 91), worn = 0.12 + 0.55 * smoothstep(0.34, 0.86, fbm(uv, 3, 4, 97));
      h = 0.30 + up * 0.42 + a * 0.05; m = up * worn; col = vec3(0.73) * (0.90 + 0.12 * a) * mix(0.74, 1.0, max(up, worn * 0.7)); col = mix(col, vec3(0.90, 0.90, 0.88), m * 0.55); r = mix(0.72, 0.36, m) + (a - 0.5) * 0.2;` },
    // 17 machinery, 5 m: boxes, louvres, pipes, caps and cables behind the plates. m = 1: a lamp the size of a thumb
    17: { strength: 5.0, body: /* glsl */`
      vec2 p = uv * 6.0; ivec2 c = ivec2(floor(p)); vec2 f = p - vec2(c), sz = vec2(1.0), o = vec2(0.0); vec3 k = h3(c, ivec2(6), 101); ivec2 id = c * 4;
      if (k.x < 0.34) { sz.x = 0.5; o.x = floor(f.x * 2.0); } else if (k.x < 0.68) { sz.y = 0.5; o.y = floor(f.y * 2.0); } else if (k.x < 0.86) { sz = vec2(0.5); o = floor(f * 2.0); }
      vec2 l = f - (o + 0.5) * sz, b = sz * 0.5; k = h3(id + ivec2(o), ivec2(24), 103); vec3 k2 = h3(id + ivec2(o), ivec2(24), 107);
      float e = rbox(l, b - 0.030), base = 0.20 + 0.34 * k.y; h = base * smoothstep(0.0, 0.035, e); m = 0.0; float dark = 1.0, side = b.x > b.y ? l.y : l.x, along = b.x > b.y ? l.x : l.y, wide = min(b.x, b.y);
      if (k.z < 0.22) { float t = fract(along * 14.0 + 0.5); h += (0.16 * smoothstep(0.1, 0.5, t) * smoothstep(1.0, 0.86, t) - 0.10) * step(0.09, e); dark = mix(1.0, 0.45, step(0.09, e) * step(0.8, t)); }                  // louvres
      else if (k.z < 0.44) { float t = side / wide * 2.2, i = fract(t + 0.5) - 0.5; h += 0.30 * sqrt(max(0.0, 1.0 - i * i * 5.0)) * step(0.05, e); h += 0.06 * step(0.78, fract(along * 3.0 + k2.x)) * step(0.05, e); }               // a bundle of pipes with clamps
      else if (k.z < 0.62) { float q = length(l) / (wide * 0.78); h += 0.22 * smoothstep(1.0, 0.90, q) - 0.12 * smoothstep(0.72, 0.62, q) + 0.14 * smoothstep(0.30, 0.22, q); }                                                       // a cap
      else if (k.z < 0.84) { float i = rbox(l - (k2.xy - 0.5) * b * 0.4, b * (0.35 + 0.25 * k2.z)); h += 0.24 * smoothstep(0.0, 0.03, i); vec2 z = abs(l) - b + 0.075; h += 0.05 * smoothstep(0.022, 0.012, length(z)); }              // a box, four screws
      else { vec2 g = abs(fract(l * 9.0) - 0.5); h += 0.10 * smoothstep(0.20, 0.30, max(g.x, g.y)) * step(0.07, e); dark = mix(1.0, 0.5, step(max(g.x, g.y), 0.25) * step(0.07, e)); }                                                     // a mesh
      for (int i = 0; i < 4; i++) {                                                                                      // long pipes and cables over all of it
        vec3 t = h3(ivec2(i, 7), ivec2(64), 109); float x = i < 2 ? uv.y : uv.x, y = (i < 2 ? uv.x : uv.y) - t.x - (i == 3 ? 0.012 * sin(x * 6.2831853 * 2.0) : 0.0); y -= floor(y + 0.5); float R = 0.006 + 0.010 * t.y, q = abs(y) / R;
        if (q < 1.0) { h = max(h, 0.62 + 0.34 * sqrt(1.0 - q * q)); dark = 0.9; } h += 0.05 * step(q, 1.3) * step(0.93, fract(x * 8.0 + t.z));
      }
      float n = fbm(uv, 20, 5, 113); float led = step(0.86, k2.x) * step(length(l - b * vec2(0.55, -0.55)), 0.030) * step(0.62, k.z); m = led; col = vec3(0.73) * (0.62 + 0.50 * k.x) * dark * (0.35 + 0.95 * h) * (0.78 + 0.40 * n);
      col = mix(col, col * vec3(1.10, 0.90, 0.66), step(0.93, k2.y)); col = mix(col, col * vec3(0.86, 0.96, 1.06), step(k2.y, 0.10)); r = 0.44 + 0.34 * n; h = clamp(h, 0.0, 1.0);` },
    // 18 grille, 1.6 m: eight slats that lean, dark between them
    18: { strength: 3.2, body: /* glsl */`
      float y = fract(uv.y * 8.0), a = fbm(uv, 7, 5, 121), slat = smoothstep(0.0, 0.05, y) * smoothstep(0.70, 0.62, y); h = slat * (0.35 + 0.62 * y); col = vec3(0.73) * mix(0.10, 0.80 + 0.30 * a, slat) * (0.8 + 0.3 * y); r = mix(0.95, 0.46, slat); m = 0.0;` },
    // 19 heat-stained steel: v = 0 cold end, 1 the hot rim; u four petals a repeat
    19: { strength: 2.0, body: /* glsl */`
      float k = fract(uv.x * 4.0), seam = smoothstep(0.0, 0.035, min(k, 1.0 - k)), y = uv.y * 7.0, ring = smoothstep(0.0, 0.07, fract(y)) * smoothstep(1.0, 0.95, fract(y)), g = fb2(uv, ivec2(260, 6), 4, 131), n = fbm(uv, 8, 5, 133), t = uv.y + (n - 0.5) * 0.24 + (g - 0.5) * 0.10;
      col = mix(vec3(0.72, 0.73, 0.75), vec3(0.74, 0.67, 0.55), smoothstep(0.12, 0.30, t)); col = mix(col, vec3(0.55, 0.48, 0.54), smoothstep(0.34, 0.46, t)); col = mix(col, vec3(0.44, 0.48, 0.57), smoothstep(0.50, 0.62, t)); col = mix(col, vec3(0.30, 0.29, 0.29), smoothstep(0.74, 0.98, t));
      col *= (0.80 + 0.35 * g) * mix(0.45, 1.0, seam * ring); h = 0.25 + 0.5 * seam * ring + g * 0.04; r = 0.30 + 0.30 * n + 0.25 * smoothstep(0.7, 1.0, t); m = 0.0;` },
    // 22 warning stripes, 2 m: m = the dark stripe, worn away in places
    22: { strength: 0.9, body: /* glsl */`
      float d = fract(uv.x * 2.0 + uv.y * 2.0), e = 0.012, a = fbm(uv, 6, 5, 141), b = fbm(uv, 44, 4, 143), s = scratch(uv, 147); m = smoothstep(0.0, e, d) * smoothstep(0.5 + e, 0.5, d) * (1.0 - smoothstep(0.60, 0.72, b * 0.7 + a * 0.4));
      col = vec3(0.73) * (0.86 + 0.24 * a) + s * 0.05; h = 0.5 + a * 0.06 - s * 0.05; r = 0.50 + (b - 0.5) * 0.4;` },
    // 23 cast concrete seen from near, 4 m: boards of 2 x 1 m with their seams, four tie holes each, pores, stains that ran down
    23: { strength: 1.6, body: /* glsl */`
      vec2 p = uv * vec2(2.0, 4.0); ivec2 c = ivec2(floor(p)); vec2 l = (p - vec2(c) - 0.5) * vec2(2.0, 1.0), d = vec2(1.0, 0.5) - abs(l); vec3 k = h3(c, ivec2(2, 4), 151);
      float seam = smoothstep(0.013, 0.004, min(d.x, d.y)), a = fbm(uv, 3, 6, 153), b = fbm(uv, 34, 4, 155), st = fb2(uv, ivec2(44, 2), 4, 157), q = length(abs(l) - vec2(0.64, 0.24)), tie = smoothstep(0.024, 0.017, q), cone = smoothstep(0.036, 0.029, q);
      vec2 g = uv * 72.0; ivec2 gi = ivec2(floor(g)); vec3 h1 = h3(gi, ivec2(72), 159); float pore = step(0.80, h1.z) * smoothstep(0.05 + 0.9 * (h1.z - 0.8), 0.0, length(g - vec2(gi) - 0.25 - 0.5 * h1.xy) - 0.05);
      col = vec3(0.73) * (0.80 + 0.12 * (k.x - 0.5) + 0.28 * a) * (0.91 + 0.18 * b) * (1.0 - 0.11 * smoothstep(0.52, 0.80, st)); col = mix(col, col * vec3(1.03, 0.99, 0.93), 0.7 * smoothstep(0.45, 0.80, fbm(uv, 5, 4, 161)));
      col *= (1.0 - 0.26 * seam) * (1.0 - 0.60 * tie) * (1.0 - 0.16 * cone) * (1.0 - 0.45 * pore); h = 0.50 + (a - 0.5) * 0.10 + (b - 0.5) * 0.05 + 0.10 * seam - 0.30 * tie - 0.10 * cone - 0.16 * pore + (k.y - 0.5) * 0.03; r = 0.86 - 0.10 * smoothstep(0.52, 0.8, st) + (b - 0.5) * 0.12; m = 0.0;` },
  };

  // ---- 20: what one sees in a window. Upper half: eight back walls (picture; mask = what glows); lower half: eight things standing in the room (mask = where they are).
  // The shader puts wall, thing, ceiling with its lamp and floor together (4 x 4 fields of 256)
  function rooms(kit) {
    const [c, x] = kit.canvas(), [h, y] = kit.canvas(), [m, z] = kit.canvas(), R = SF.ag.mulberry32(2020), F = 256, rect = (q, col, a, b, w, t) => { q.fillStyle = col; q.fillRect(a, b, w, t); };
    x.fillStyle = 'rgb(150,150,150)'; x.fillRect(0, 0, 1024, 1024); y.fillStyle = 'rgb(128,128,128)'; y.fillRect(0, 0, 1024, 1024); z.fillStyle = '#000'; z.fillRect(0, 0, 1024, 1024);
    const wall = (i, col, fn) => { const X = i % 4 * F, Y = (i >> 2) * F; for (const q of [x, z]) { q.save(); q.beginPath(); q.rect(X, Y, F, F); q.clip(); q.translate(X, Y); } rect(x, col, 0, 0, F, F); rect(x, 'rgba(0,0,0,0.30)', 0, 232, F, 24); rect(x, 'rgba(0,0,0,0.18)', 0, 0, F, 10); fn(); x.restore(); z.restore(); };
    const books = (X, Y, w, t) => { let q = X; while (q < X + w - 6) { const b = 4 + R() * 9; rect(x, 'hsl(' + (R() * 360 | 0) + ',' + (18 + R() * 30 | 0) + '%,' + (28 + R() * 36 | 0) + '%)', q, Y + R() * 7, b - 1, t); q += b; } };
    const screen = (X, Y, w, t, hue) => { rect(x, '#0c0e12', X - 3, Y - 3, w + 6, t + 6); rect(x, 'hsl(' + hue + ',62%,42%)', X, Y, w, t); rect(z, 'rgb(150,150,150)', X, Y, w, t); for (let k = 0; k < 6; k++) { const q = R() * w * 0.6; rect(x, 'hsla(' + hue + ',80%,78%,0.8)', X + 3 + q * 0.4, Y + 4 + k * (t - 6) / 6, 4 + R() * (w - 12) * 0.6, 2); } };
    const door = (X, col) => { rect(x, 'rgba(0,0,0,0.45)', X - 4, 66, 78, 170); rect(x, col, X, 70, 70, 162); rect(x, 'rgba(255,255,255,0.35)', X + 12, 88, 18, 40); rect(x, '#222', X + 56, 150, 7, 12); };
    wall(0, 'rgb(176,164,146)', () => { for (let k = 0; k < 4; k++) { rect(x, 'rgb(96,72,50)', 20, 60 + k * 42, 120, 5); books(22, 34 + k * 42, 114, 26); } rect(x, 'rgb(90,110,124)', 164, 60, 70, 88); rect(x, 'rgb(196,150,92)', 170, 66, 58, 40); });
    wall(1, 'rgb(150,160,168)', () => { door(168, 'rgb(112,122,132)'); rect(x, 'rgb(226,230,232)', 22, 58, 122, 78); for (let k = 0; k < 9; k++) rect(x, ['#c33', '#36c', '#393'][k % 3], 30 + R() * 90, 66 + R() * 58, 8 + R() * 30, 3); });
    wall(2, 'rgb(128,134,144)', () => { for (let k = 0; k < 3; k++) screen(18 + k * 78, 74, 64, 46, [190, 210, 150][k]); rect(x, 'rgb(74,78,86)', 0, 150, F, 14); });
    wall(3, 'rgb(140,150,140)', () => { for (let k = 0; k < 6; k++) { rect(x, 'rgb(' + (96 + k * 6) + ',' + (112 + k * 5) + ',118)', 10 + k * 40, 70, 37, 164); rect(x, 'rgba(0,0,0,0.5)', 18 + k * 40, 84, 20, 3); rect(x, 'rgba(0,0,0,0.5)', 18 + k * 40, 91, 20, 3); } });
    wall(4, 'rgb(98,102,108)', () => { for (let k = 0; k < 7; k++) { const g = x.createLinearGradient(0, 40 + k * 28, 0, 60 + k * 28); g.addColorStop(0, 'rgb(70,72,78)'); g.addColorStop(0.35, 'rgb(170,172,176)'); g.addColorStop(1, 'rgb(48,50,54)'); x.fillStyle = g; x.fillRect(0, 40 + k * 28, F, 18); } rect(x, 'rgb(190,120,40)', 96, 30, 26, 200); rect(z, '#fff', 200, 52, 8, 8); rect(x, '#f64', 200, 52, 8, 8); });
    wall(5, 'rgb(164,150,150)', () => { for (let k = 0; k < 2; k++) { rect(x, 'rgb(86,90,98)', 16, 96 + k * 74, 224, 8); rect(x, k ? 'rgb(120,60,48)' : 'rgb(62,82,112)', 20, 76 + k * 74, 214, 20); rect(x, 'rgb(220,220,214)', 24, 72 + k * 74, 40, 22); } });
    wall(6, 'rgb(74,82,94)', () => { screen(14, 40, 100, 70, 196); screen(126, 40, 116, 70, 186); for (let k = 0; k < 40; k++) { const X = 14 + (k % 20) * 11.5, Y = 134 + (k / 20 | 0) * 20; rect(x, ['#5f8', '#fa4', '#4cf', '#f55'][k * 7 % 4], X, Y, 6, 6); rect(z, k * 13 % 5 ? 'rgb(200,200,200)' : '#000', X, Y, 6, 6); } rect(x, 'rgb(48,54,62)', 0, 176, F, 80); });
    wall(7, 'rgb(156,158,160)', () => { rect(x, 'rgb(60,64,70)', 78, 50, 100, 190); rect(x, 'rgb(210,206,190)', 86, 58, 84, 176); rect(z, 'rgb(120,120,120)', 86, 58, 84, 176); rect(x, 'rgb(130,128,120)', 104, 90, 48, 144); });
    const thing = (i, fn) => { const X = i % 4 * F, Y = 512 + (i >> 2) * F; for (const q of [x, z]) { q.save(); q.beginPath(); q.rect(X, Y, F, F); q.clip(); q.translate(X, Y); } rect(x, 'rgb(40,42,48)', 0, 0, F, F); fn((col, f) => { x.fillStyle = col; z.fillStyle = '#fff'; for (const q of [x, z]) { q.beginPath(); f(q); q.fill(); } }); x.restore(); z.restore(); };
    const man = (put, X, s, col, sit) => { const q = (v) => 250 - v * s; put('rgb(150,112,90)', (g) => g.arc(X, q(170), 13 * s, 0, 7)); put(col, (g) => { g.moveTo(X - 27 * s, q(sit ? 60 : 78)); g.lineTo(X - 24 * s, q(140)); g.quadraticCurveTo(X, q(162), X + 24 * s, q(140)); g.lineTo(X + 27 * s, q(sit ? 60 : 78)); }); if (!sit) put('rgb(44,48,60)', (g) => { g.rect(X - 17 * s, q(80), 15 * s, 80 * s); g.rect(X + 2 * s, q(80), 15 * s, 80 * s); }); };
    const desk = (put, X, w) => { put('rgb(104,82,60)', (g) => g.rect(X, 176, w, 9)); put('rgb(58,50,46)', (g) => { g.rect(X + 4, 185, 8, 71); g.rect(X + w - 12, 185, 8, 71); }); };
    thing(0, (p) => man(p, 128, 1.0, 'rgb(64,84,120)')); thing(1, (p) => { man(p, 92, 0.95, 'rgb(150,150,156)', true); desk(p, 40, 180); p('rgb(24,26,30)', (g) => { g.rect(140, 126, 64, 44); g.rect(168, 170, 8, 8); }); });
    thing(2, (p) => { desk(p, 24, 208); p('rgb(24,26,30)', (g) => { g.rect(56, 124, 66, 46); g.rect(86, 170, 8, 8); }); p('rgb(200,170,90)', (g) => { g.moveTo(170, 140); g.lineTo(200, 140); g.lineTo(194, 124); g.lineTo(176, 124); g.rect(184, 140, 3, 36); }); });
    thing(3, (p) => { p('rgb(130,76,50)', (g) => g.rect(104, 216, 46, 40)); p('rgb(52,92,46)', (g) => { for (let k = 0; k < 13; k++) { const t = -2.7 + k * 0.19; g.moveTo(127, 216); g.lineTo(127 + Math.cos(t) * 74 - 6, 216 + Math.sin(t) * 104); g.lineTo(127 + Math.cos(t + 0.10) * 66, 216 + Math.sin(t + 0.10) * 92); } }); });
    thing(4, (p) => { man(p, 82, 1.0, 'rgb(170,90,50)'); man(p, 176, 0.94, 'rgb(70,104,92)'); }); thing(5, (p) => { p('rgb(70,74,82)', (g) => { g.rect(36, 60, 10, 196); g.rect(206, 60, 10, 196); for (let k = 0; k < 4; k++) g.rect(36, 70 + k * 48, 180, 7); }); for (let k = 0; k < 9; k++) p('hsl(' + (R() * 360 | 0) + ',16%,' + (34 + R() * 26 | 0) + '%)', (g) => g.rect(52 + (k % 3) * 52, 40 + (k / 3 | 0) * 48 + 10, 40, 20)); });
    thing(6, () => {}); thing(7, (p) => { p('rgb(60,66,76)', (g) => { g.moveTo(20, 256); g.lineTo(36, 168); g.lineTo(220, 168); g.lineTo(236, 256); }); man(p, 128, 0.9, 'rgb(52,70,104)', true); });
    return { c, h, m, strength: 0, rough: [0.8, 0, 0, 0] };
  }

  // ---- 21: signs of our own, 8 x 8 fields of 128, mask = where the paint is. Digits and pictures only, drawn as strokes. The kit's list: SF.SIGNS
  SF.SIGNS = { 0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, arrow: 10, arrows: 11, chevron: 12, danger: 13, bolt: 14, flame: 15, exit: 16, nostep: 17, hook: 18, drop: 19, ring: 20, target: 21, bars: 22, cross: 23, corner: 24, ladder: 25, fan: 26, wings: 27, star: 28, hex: 29, dash: 30, solid: 31,
    code0: 32, code1: 33, code2: 34, code3: 35, note0: 36, note1: 37, note2: 38, note3: 39 };
  function signs(kit) {
    const [c, x] = kit.canvas(), [h, y] = kit.canvas(), [m, z] = kit.canvas(), F = 128, R = SF.ag.mulberry32(2121);
    x.fillStyle = 'rgb(186,186,186)'; x.fillRect(0, 0, 1024, 1024); y.fillStyle = 'rgb(128,128,128)'; y.fillRect(0, 0, 1024, 1024); z.fillStyle = '#000'; z.fillRect(0, 0, 1024, 1024);
    const at = (i, fn) => { z.save(); z.beginPath(); z.rect(i % 8 * F, (i >> 3) * F, F, F); z.clip(); z.translate(i % 8 * F + 64, (i >> 3) * F + 64); z.fillStyle = z.strokeStyle = '#fff'; z.lineWidth = 13; z.lineCap = 'butt'; fn(); z.restore(); };
    const poly = (...p) => { z.beginPath(); z.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) z.lineTo(p[i], p[i + 1]); z.closePath(); z.fill(); }, line = (...p) => { z.beginPath(); z.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) z.lineTo(p[i], p[i + 1]); z.stroke(); }, disc = (a, b, r) => { z.beginPath(); z.arc(a, b, r, 0, 7); z.fill(); }, circ = (a, b, r) => { z.beginPath(); z.arc(a, b, r, 0, 7); z.stroke(); }, cut = (fn) => { z.fillStyle = z.strokeStyle = '#000'; fn(); z.fillStyle = z.strokeStyle = '#fff'; };
    // digits as stencils: seven slanted bars with a gap at every joint
    const seg = { a: [-24, -46, 24, -46], b: [28, -42, 28, -5], c: [28, 5, 28, 42], d: [-24, 46, 24, 46], e: [-28, 5, -28, 42], f: [-28, -42, -28, -5], g: [-22, 0, 22, 0] };
    ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'].forEach((s, i) => at(i, () => { z.lineWidth = 15; for (const k of s) line(...seg[k]); }));
    at(10, () => poly(0, -52, 40, 0, 16, 0, 16, 52, -16, 52, -16, 0, -40, 0)); at(11, () => { for (const k of [-1, 1]) poly(k * 58, 0, k * 26, -28, k * 26, -10, 0, -10, 0, 10, k * 26, 10, k * 26, 28); }); at(12, () => { for (const k of [-34, 0, 34]) line(-44, k + 22, 0, k - 14, 44, k + 22); });
    at(13, () => { z.lineWidth = 11; z.beginPath(); z.moveTo(0, -48); z.lineTo(50, 42); z.lineTo(-50, 42); z.closePath(); z.stroke(); poly(-6, -16, 6, -16, 4, 14, -4, 14); disc(0, 26, 6); }); at(14, () => poly(12, -54, -30, 8, -4, 8, -14, 54, 32, -12, 4, -12)); at(15, () => { z.beginPath(); z.moveTo(0, -54); z.bezierCurveTo(8, -24, 42, -10, 36, 20); z.bezierCurveTo(32, 48, -32, 48, -36, 20); z.bezierCurveTo(-38, 0, -18, -6, -16, -24); z.bezierCurveTo(-8, -18, -4, -10, -4, -2); z.bezierCurveTo(8, -14, 6, -38, 0, -54); z.fill(); });
    at(16, () => { z.lineWidth = 9; z.strokeRect(-50, -50, 100, 100); disc(8, -28, 8); line(4, -18, -4, 8, 14, 22, 6, 42); line(-4, 8, -14, 26, -34, 28); line(-20, -8, 2, -14, 20, -2, 32, -8); }); at(17, () => { z.lineWidth = 9; circ(0, 0, 50); poly(-18, -26, 6, -26, 8, 6, 30, 18, 30, 26, -18, 26); line(-36, -36, 36, 36); }); at(18, () => { z.lineWidth = 11; line(0, -52, 0, -20); z.beginPath(); z.arc(0, 10, 28, -1.57, 2.6); z.stroke(); circ(0, -38, 9); }); at(19, () => { z.beginPath(); z.moveTo(0, -50); z.bezierCurveTo(20, -14, 34, 0, 34, 20); z.arc(0, 20, 34, 0, Math.PI); z.bezierCurveTo(-34, 0, -20, -14, 0, -50); z.fill(); });
    at(20, () => circ(0, 0, 46)); at(21, () => { z.lineWidth = 7; circ(0, 0, 44); circ(0, 0, 22); line(-60, 0, 60, 0); line(0, -60, 0, 60); }); at(22, () => { for (let k = 0; k < 4; k++) poly(-52, -48 + k * 28, 52, -48 + k * 28, 52, -34 + k * 28, -52, -34 + k * 28); }); at(23, () => { poly(-15, -46, 15, -46, 15, 46, -15, 46); poly(-46, -15, 46, -15, 46, 15, -46, 15); }); at(24, () => { z.lineWidth = 16; line(-50, 50, -50, -50, 50, -50); }); at(25, () => { z.lineWidth = 9; line(-20, -54, -20, 54); line(20, -54, 20, 54); for (let k = -2; k < 3; k++) line(-20, k * 21, 20, k * 21); });
    at(26, () => { for (let k = 0; k < 3; k++) { z.save(); z.rotate(k * 2.094); z.beginPath(); z.moveTo(0, 0); z.bezierCurveTo(-34, -14, -30, -54, 6, -52); z.bezierCurveTo(18, -34, 6, -16, 0, 0); z.fill(); z.restore(); } cut(() => disc(0, 0, 9)); disc(0, 0, 5); });
    at(27, () => { circ(0, 0, 17); for (const s of [-1, 1]) for (let k = 0; k < 3; k++) poly(s * 22, -14 + k * 11, s * (60 - k * 9), -26 + k * 13, s * (54 - k * 9), -15 + k * 13, s * 22, -6 + k * 11); disc(0, 0, 6); }); at(28, () => { const p = []; for (let k = 0; k < 10; k++) { const r = k & 1 ? 21 : 52, a = -Math.PI / 2 + k * Math.PI / 5; p.push(Math.cos(a) * r, Math.sin(a) * r); } poly(...p); }); at(29, () => { const p = (r) => { const q = []; for (let k = 0; k < 6; k++) q.push(Math.cos(k * 1.0472) * r, Math.sin(k * 1.0472) * r); return q; }; poly(...p(54)); cut(() => poly(...p(38))); poly(-30, -8, 30, -8, 0, 32); });
    at(30, () => poly(-52, -9, 52, -9, 52, 9, -52, 9)); at(31, () => z.fillRect(-64, -64, 128, 128));
    for (let i = 32; i < 36; i++) at(i, () => { let q = -54; while (q < 52) { const w = 2 + R() * 7; z.fillRect(q, -30, w, 60); q += w + 2 + R() * 5; } });                                     // bar codes
    for (let i = 36; i < 40; i++) at(i, () => { for (let k = 0; k < 7; k++) { let q = -54; const Y = -46 + k * 14, end = 30 + R() * 24; while (q < end) { const w = 4 + R() * 16; z.fillRect(q, Y, w, 5); q += w + 4; } } });      // a plate with something written, too small to read
    return { c, h, m, strength: 0, rough: [0.5, 0, 0, 0] };
  }

  SF.modelMats = { NOISE, BODY, SHEETS: { 20: rooms, 21: signs }, LAYERS: 23 };
})(window.SF = window.SF || {});
