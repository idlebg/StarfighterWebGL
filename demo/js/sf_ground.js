// sf_ground.js — the ground as HIGH and ULTRA see it (LOW keeps the shader in sf_terrain_shader.js): the fine mesh round the camera and
// the picture of the ground, both drawn from the relief that sf_geology.js bakes for each world.
//   near mesh   one still grid of nested rings (ULTRA 0.25 .. 2 units between vertices, HIGH 1 and 2) that follows the camera in steps of a cell.
//               Every vertex lies on the simulation's surface or up to 0.8 units under it, never above it: what you see is what is hit.
//               Toward the edge of its ring a vertex slides onto the next coarser grid, so nothing cracks and nothing jumps when the ship moves
//   far         the 257 x 257 mesh of sf_terrain.js with the same shading: the relief then lives in the light on it
// What lies where comes from uGeoB (rock, rubble or cracks, plants, the relief's own shadow), what it looks like from the layers of sf_matgen.js.
// One look per kind of world: STYLE is a define (sf_geology.js), so a world pays only for its own. invented.
(function (root) {
  'use strict';
  const SF = root.SF;
  const L = SF.matgen.LAYER, f1 = (x) => x.toFixed(1);

  // ULTRA: stone that fills space. Every cell is a block whose face stands a little out or in and leans its own way, cut from its neighbours by a joint. Worked out where it is
  // looked at, so a wall as steep as one likes shows it as wide as high and never blurred (a picture of the world from above cannot). q: units (x, z wrap with the world), n: blocks
  // round the world, low: how much lower than wide. xyz: how much the face rises a unit of way, w: how far it stands out (units); gStone: x 1 = in a gaping joint, y the block's own number, z 1 = where two blocks meet
  SF.GLSL_STONE = /* glsl */`
    #define KQ 0.0030679616      /* one wave round the world */
    #ifndef UONE
    #define UONE
    uniform int uOne;
    #endif
    vec3 gStone = vec3(0.0);
    vec3 stoneHash(ivec3 p) { uvec3 q = uvec3(p) * 1664525u + 1013904223u; q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y; q ^= q >> 16u; q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y; return vec3(q) * (1.0 / 4294967295.0); }
    vec4 slabs(vec3 q, float n, float low, int seed) {
      q += vec3(sin((q.z * 53.0 + q.y * 61.0) * KQ) * 1.1 + sin((q.x * 131.0 - q.z * 97.0) * KQ) * 0.6, sin((q.x * 71.0 + q.z * 43.0) * KQ) * 0.9 + sin((q.x * 29.0 - q.z * 167.0) * KQ) * 0.5, sin((q.x * 59.0 - q.y * 67.0) * KQ) * 1.1);      // (nature lays no pavement)
      float u = n / 2048.0; vec3 p = vec3(q.x, q.y * low, q.z) * u, f = fract(p), a = vec3(0.0), b = vec3(1.0), k = vec3(0.0), kb = vec3(0.0); ivec3 i = ivec3(floor(p)); int N = int(n); float d1 = 9.0, d2 = 9.0;
      for (int z = -uOne; z <= uOne; z++) for (int y = -uOne; y <= uOne; y++) for (int x = -uOne; x <= uOne; x++) {      // (uOne is 1. The compiler must not know, or it writes all these rounds out one by one for a quarter of a minute)
        ivec3 c = i + ivec3(x, y, z); c.xz = (c.xz % N + N) % N; c.y += 512 + seed; vec3 h = stoneHash(c), v = vec3(float(x), float(y), float(z)) + 0.06 + h * 0.88 - f; float d = dot(v, v);
        if (d < d1) { d2 = d1; b = a; kb = k; d1 = d; a = v; k = h; } else if (d < d2) { d2 = d; b = v; kb = h; }
      }
      float cut = fract((k.x + kb.x) * 7.7), wide = mix(0.07, 0.20, fract((k.z + kb.z) * 5.3)); cut = 0.12 + 0.88 * cut * cut;      // some joints gape, most are only lines
      k = fract(k * vec3(17.3, 41.7, 29.9)); vec3 t = (k * 2.0 - 1.0) * 0.32, m = b - a; m /= max(length(m), 1e-4); float e = clamp(dot(0.5 * (a + b), m) / wide, 0.0, 1.0), j = 1.0 - e * e * (3.0 - 2.0 * e), dj = 6.0 * e * (1.0 - e) / wide; gStone = vec3(j * cut, k.y, j);
      return vec4((t - m * (0.24 * cut * j * dj)) * vec3(1.0, low, 1.0), ((k.x - 0.5) * 0.36 - dot(a, t) - 0.12 * cut * j * j) / u);
    }`;

  // ULTRA: how much deeper than baked the relief is drawn that far away (units), where nobody can touch it. Close by a gully may be 0.8 units deep and no more, or one would hit what one does not see; a
  // mountain half a kilometre off with gullies like that is a smooth cone. Shape, slope, shade and what grows on it (sf_flora.js) take the same numbers: ravines and spurs (the relief's blurred level DEEPLOD)
  // grow to three and a half times their depth, ledges and stones hardly: all of it alike gave a mountain the stripes of a zebra
  SF.GLSL_RAISE = /* glsl */`
    #define DEEPLOD 3.6
    float deeper(float d) { return 1.0 + 2.6 * smoothstep(150.0, 560.0, d); }
    float drawnRelief(highp sampler2D t, vec2 uv, float lod, float k) { float lo = textureLod(t, uv, max(lod, DEEPLOD)).b; return 1.35 * (lo * k + (textureLod(t, uv, lod).b - lo) * (0.8 + 0.2 * k)); }`;

  // aGrid: place in units from the middle, step of its ring
  SF.NEAR_VS = /* glsl */`
    attribute vec3 aGrid; uniform vec2 uPatchC, uNearC; uniform float uPatchR; uniform vec3 uNearK;      // uNearC: the camera; uNearK: half a ring in steps, coarsest step, units per texel of the relief
    uniform highp sampler2D uGeoA;
    #define STONELOW 2.1
    varying vec3 vWorldPos, vNormal, vMask; varying float vOrig;
    #if SF_TIER > 1
    uniform sampler2D uShoreTex, uGeoB; varying vec3 vBase;      // vBase: the simulation's own surface at this place
    ${SF.GLSL_LAND}${SF.GLSL_RAISE}
    #if STYLE < 3
    ${SF.GLSL_STONE}
    #endif
    #endif
    void main() {
      float s = aGrid.z; vec2 xz = uPatchC + aGrid.xy, d = abs(xz - uNearC); float k = smoothstep(0.60, 0.84, max(d.x, d.y) / (s * uNearK.x)) * step(s + 0.01, uNearK.y);
      xz -= fract(aGrid.xy / (2.0 * s)) * 2.0 * s * k;
      vec2 cp = vec2(-xz.x, xz.y) / 8.0, i = floor(cp), f = cp - i; ivec2 c = ivec2(i); vec4 qa = cellAt(c), qb = cellAt(c + ivec2(1, 0)), qd = cellAt(c + ivec2(0, 1)), qe = cellAt(c + ivec2(1, 1));
      vec4 y = vec4(cellY(qa), cellY(qb), cellY(qd), cellY(qe)), g = vec4(qa.a, qb.a, qd.a, qe.a) * 255.0 * step(0.5, abs(vec4(qa.b, qb.b, qd.b, qe.b) * 40.0 - 3.0)); bool lo = f.x + f.y <= 1.0;      // dug steps; pads hold their road code there
      float Y = lo ? y.x + (y.y - y.x) * f.x + (y.z - y.x) * f.y : y.w + (y.z - y.w) * (1.0 - f.x) + (y.y - y.w) * (1.0 - f.y), dug = lo ? g.x + (g.y - g.x) * f.x + (g.z - g.x) * f.y : g.w + (g.z - g.w) * (1.0 - f.x) + (g.y - g.w) * (1.0 - f.y);
      vec2 e = abs(aGrid.xy) / uPatchR; float D = textureLod(uGeoA, (cp + 0.5) / 256.0, max(0.0, log2(s / uNearK.z) + k)).a * (1.0 - smoothstep(0.80, 0.97, max(e.x, e.y)));
      vec3 push = vec3(0.0);
      #if SF_TIER > 1
      vBase = vec3(xz.x, Y, xz.y);
      #if STYLE < 3
      if (s * (1.0 + k) < 1.2) {      // steep rock near by: its blocks stand in and out of the wall itself, up to 0.8 units deep
        vec2 dY = lo ? vec2(y.y - y.x, y.z - y.x) : vec2(y.w - y.z, y.w - y.y); vec3 nT = normalize(vec3(dY.x / 8.0, 1.0, -dY.y / 8.0)); float st = smoothstep(0.24, 0.46, 1.0 - nT.y);
        if (st > 0.0) {
          float rk = max(smoothstep(0.56, 0.80, textureLod(uGeoB, (cp + 0.5) / 256.0, 1.0).r), smoothstep(0.3, 1.0, dug)) * st * (1.0 - smoothstep(0.5, 1.2, s * (1.0 + k)));
          if (rk > 0.0) { float o = slabs(vBase, 300.0, STONELOW, 0).w; o *= 1.0 - gStone.z; if (s * (1.0 + k) < 0.6) { float o2 = slabs(vBase, 740.0, STONELOW, 97).w; o += o2 * (1.0 - gStone.z) * (1.0 - smoothstep(0.3, 0.6, s * (1.0 + k))); } push = -nT * (clamp(0.42 - o * 0.42, 0.0, 0.8) * rk);      // (two blocks meet at one depth, or the mesh would show teeth there)
          D = mix(D, 0.0, rk); }
        }
      }
      #endif
      #endif
      Y += min(D, 0.0);
      #if SF_TIER > 1
      { // away from the ship, where nobody can touch it, the ground takes the whole shape the light shows: gullies, ledges and blocks stand out of the slopes and against the sky
        vec2 wuv = (cp + 0.5) / 256.0; float w = smoothstep(70.0, 190.0, length(vec3(xz.x, Y, xz.y) - cameraPosition)) * (1.0 - smoothstep(0.86, 0.98, max(e.x, e.y))) * smoothstep(0.8, 5.0, Y) * (1.0 - smoothstep(0.02, 0.6, dug));
        if (w > 0.0) { w *= 1.0 - smoothstep(0.02, 0.25, textureLod(uShoreTex, wuv, 0.0).b); Y = mix(Y, land(cp).x + drawnRelief(uGeoA, wuv, max(0.0, log2(s / uNearK.z) + k), deeper(length(xz - cameraPosition.xz))), w); }
      }
      #endif
      vWorldPos = vec3(xz.x, Y, xz.y) + push; vNormal = vec3(0.0, 1.0, 0.0); vMask = vec3(0.0); vOrig = vWorldPos.y + dug; gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
      #ifdef HAZED      // the outer ring of HIGH: the finer mesh, but its ground looked up (sf_lowland.js), which wants the land's own slope and the haze
        { ivec2 q = ivec2(floor(cp + 0.5)); vNormal = normalize(vec3((cellY(cellAt(q + ivec2(1, 0))) - cellY(cellAt(q - ivec2(1, 0)))) / 16.0, 1.0, (cellY(cellAt(q - ivec2(0, 1))) - cellY(cellAt(q + ivec2(0, 1)))) / 16.0)); hazeFor(vWorldPos); }
      #endif
    }`;

  // the skin of Darkworld, for every level (LOW looks at it from straight above: no depth in it, all its lines and lamps). Asks for Mat, macro(), FINER
  SF.GLSL_DECK = /* glsl */`
    float gPol = 0.0;      // how polished this plate is (ULTRA)
    // ---- the skin of Darkworld: tiles of 64 units, each one of the three designs of sf_matgen.js, turned and mirrored by its place, seen in relief (as deep as
    // the mesh of a world may lie under the simulation's ground, 0.8 units); joints between them, some with a line of light; every 256 units a channel
    struct Tile { mat2 T; vec2 o; float l, id; };
    Tile tileAt(vec2 w) {      // the same designs like to lie together: quarters, not a quilt
      vec2 t = floor(w / 64.0), m = mod(t, 32.0); float r = hash12(m + 7.0) * 4.0, q = hash12(m + 137.0) < 0.62 ? hash12(floor(m / 3.0) + 61.0) : hash12(m + 61.0), k = floor(r); Tile a; a.o = t; a.id = hash12(m + 23.0); a.l = q < 0.44 ? ${f1(L.sand)} : q < 0.76 ? ${f1(L.scree)} : ${f1(L.canopy)};
      a.T = k < 0.5 ? mat2(1.0, 0.0, 0.0, 1.0) : k < 1.5 ? mat2(0.0, 1.0, -1.0, 0.0) : k < 2.5 ? mat2(-1.0, 0.0, 0.0, -1.0) : mat2(0.0, -1.0, 1.0, 0.0); if (r - k > 0.5) a.T = a.T * mat2(-1.0, 0.0, 0.0, 1.0); return a;
    }
    vec2 inTile(Tile a, vec2 w) { return a.T * (w / 64.0 - a.o - 0.5) + 0.5; }
    // the nearest channel: distance from its middle, place along it, 1 = it runs along z, which one
    vec4 chan(vec2 w) { vec2 q = w / 256.0 + 0.25, c = abs(fract(q) - 0.5) * 256.0; return c.x < c.y ? vec4(c.x, w.y, 1.0, floor(q.x)) : vec4(c.y, w.x, 0.0, floor(q.y) + 40.0); }
    // how deep the skin lies, units
    float deckD(vec2 w, vec2 gx, vec2 gy) {
      Tile a = tileAt(w); float d = (1.0 - textureGrad(uMats, vec3(inTile(a, w), a.l), a.T * gx, a.T * gy).a) * 0.72; vec2 j = 32.0 - abs(fract(w / 64.0) - 0.5) * 64.0; d = max(d, 0.42 * (1.0 - smoothstep(0.30, 0.38, min(j.x, j.y))));
      vec4 c = chan(w); if (c.x < 3.5) { float rib = 1.0 - smoothstep(0.30, 0.36, abs(fract(c.y / 8.0) - 0.5) * 8.0), duct = sqrt(max(0.0, 1.0 - c.x * c.x * 2.2)), side = smoothstep(2.35, 2.45, c.x); d = mix(max(0.80 - 0.42 * duct - 0.16 * rib, 0.0), 0.50, side); d = c.x > 3.3 ? 0.0 : d; }
      return d;
    }
    // how much of a pixel (px wide) a line of half width h covers at distance a from its middle: thin lines far away grow dim, they do not flicker
    float cover(float a, float h, float px) { px = max(px, 1e-4); return clamp((min(h, a + 0.5 * px) - max(-h, a - 0.5 * px)) / px, 0.0, 1.0); }
    // the skin where this ray meets it. em: its own light, sun: 0 where a neighbour stands in the light
    Mat deck(vec3 wp, vec3 V, float dist, vec3 dx, vec3 dy, out vec3 em, out float sun) {
      vec2 w = wp.xz, gx = dx.xz / 64.0 * FINER, gy = dy.xz / 64.0 * FINER, s = -V.xz / max(V.y, 0.17), px = max(abs(dx.xz) + abs(dy.xz), 1e-3); float near = SF_TIER > 0 ? (1.0 - smoothstep(70.0, 190.0, dist)) * step(0.0, V.y) : 0.0, d = 0.0; sun = 1.0;
      if (near > 0.0) {
        float n = SF_TIER > 1 ? mix(26.0, 9.0, min(dist / 150.0, 1.0)) : 8.0, st = 0.8 / floor(n), f0 = deckD(w, gx, gy);
        if (f0 > 0.012) for (int i = 0; i < 26; i++) { float q = d + st, g = deckD(w + s * q * near, gx, gy) - q; if (g <= 0.0) { d += st * f0 / max(f0 - g, 1e-3); break; } d = q; f0 = g; }
      }
      w += s * d * near; Tile a = tileAt(w); vec2 u = inTile(a, w), tx = a.T * gx, ty = a.T * gy; vec4 c = textureGrad(uMats, vec3(u, a.l), tx, ty), b = textureGrad(uMats, vec3(u, a.l + ${f1(L.normals)}), tx, ty); vec2 nn = (b.xy * 2.0 - 1.0) * a.T;
      if (near > 0.0 && d > 0.03) { vec2 ls = uSun1Dir.xz / max(uSun1Dir.y, 0.22); const int NS = SF_TIER > 1 ? 9 : 4; for (int i = 1; i <= NS; i++) { float q = d * (1.0 - (float(i) - 0.35) / float(NS)); sun = min(sun, 1.0 - clamp((q - deckD(w + ls * (d - q), gx, gy) - 0.015) * 14.0, 0.0, 1.0)); } sun = mix(1.0, sun, near); }
      // the metal is grey, what has colour is a light (also in the small levels of the picture)
      float g = min(c.r, min(c.g, c.b)), tone = 0.62 + 0.62 * a.id, rgh = b.z + (0.5 - a.id) * 0.16; vec4 wr = vec4(0.5), wq = wr; if (near > 0.0) { wr = macro(vec2(w.x * 2816.0, w.y * 192.0) * KU); wq = macro(vec2(w.x * 224.0, w.y * 2432.0) * KU); } Mat m = Mat(toLin(vec3(g)) * (tone * (0.38 + 0.25 * mix(1.0, a.id > 0.5 ? wr.a * 2.0 : wq.a * 2.0, near * 0.8))) * vec3(0.90, 0.97, 1.10), c.a, vec3(nn.x, 0.0, nn.y), rgh, b.w);
      #if SF_TIER > 1 && !defined(BAKE)
        // ULTRA: one plate in two is polished, dark and smooth: there stand the pillars, the ships and the lines of light once more, upside down (sceneRefl, sf_light.js). The pattern steps back a little, or it would drown every shadow
        { float pol = smoothstep(0.42, 0.58, hash12(mod(a.o, 32.0) + 311.0) + (macro(w * (24.0 * KU)).g - 0.5) * 0.5) * (1.0 - 0.75 * smoothstep(0.02, 0.30, d)); pol *= smoothstep(0.75, 0.40, m.r); gPol = pol; m.r = mix(max(m.r, 0.34), 0.07 + 0.20 * m.r, pol); m.c = mix(m.c * 0.92, vec3(0.17, 0.19, 0.225) * (0.40 + 1.1 * min(dot(m.c, vec3(0.33)) * 5.0, 1.0)), pol); m.n *= mix(1.0, 0.35, pol); }
      #endif
      vec3 lm = c.rgb - g; float top = max(lm.r, max(lm.g, lm.b)); em = (lm * (0.55 + 0.45 * c.a) + top * top * 0.28) * (a.l > 6.5 ? 2.4 : 4.6);      // a lamp's heart is nearly white
      // joints, a third of them with a line of light at the bottom
      vec2 jt = floor(w / 64.0 + 0.5), jo = floor(w / 64.0), ja = abs(w / 64.0 - jt) * 64.0; vec2 jr = vec2(hash12(mod(vec2(jt.x, jo.y), 32.0) + 3.0), hash12(mod(vec2(jo.x, jt.y), 32.0) + 97.0)); vec4 ch = chan(w); float out4 = smoothstep(3.3, 3.5, ch.x);
      vec3 amber = vec3(1.0, 0.42, 0.06), cyan = vec3(0.10, 0.78, 1.0), rose = vec3(1.0, 0.08, 0.42); vec3 jx = jr.x < 0.19 ? cyan : jr.x < 0.29 ? amber : jr.x < 0.31 ? rose : vec3(0.0), jz = jr.y < 0.19 ? cyan : jr.y < 0.29 ? amber : jr.y < 0.31 ? rose : vec3(0.0);
      float jl = (1.0 - smoothstep(0.30, 0.38, min(ja.x, ja.y))) * out4; m.c = mix(m.c, vec3(0.045), jl); m.n *= 1.0 - jl; em *= 1.0 - jl * 0.999;
      em += (jx * (cover(ja.x, 0.085, px.x) * 7.0) + jz * (cover(ja.y, 0.085, px.y) * 7.0)) * out4 + (jx * exp(-ja.x * 0.75) + jz * exp(-ja.y * 0.75)) * (m.c * 1.5 * out4);
      // the channels: a duct with ribs, a walk on both sides, two lines of light, and lights that run along them
      float cp4 = ch.z > 0.5 ? px.x : px.y, al4 = ch.z > 0.5 ? px.y : px.x, hc = hash12(vec2(mod(ch.w, 40.0), step(39.5, ch.w)) + 11.0); vec3 cc = hc < 0.58 ? cyan : hc < 0.88 ? amber : rose; float in4 = 1.0 - out4;
      if (ch.x < 24.0) {
        float duct = sqrt(max(0.0, 1.0 - ch.x * ch.x * 2.2)), rib = 1.0 - smoothstep(0.30, 0.36, abs(fract(ch.y / 8.0) - 0.5) * 8.0), pl = smoothstep(0.03, 0.06, abs(fract(ch.y / 2.0) - 0.5)); m.c = mix(m.c, vec3(mix(0.050, 0.17, max(duct, max(rib * 0.8, smoothstep(2.35, 2.45, ch.x) * 0.9)))) * (0.6 + 0.4 * pl), in4); m.n = mix(m.n, vec3(0.0), in4); m.ao = mix(m.ao, 1.0, in4); em *= out4;
        float line = cover(ch.x - 2.28, 0.075, cp4), run = 0.0; for (int i = 0; i < 2; i++) { float dir = i == 0 ? 1.0 : -1.0, f = fract(ch.y / 128.0 + dir * uTime * (0.22 + 0.1 * hc) + 0.37 * float(i)) * 128.0; run += cover(ch.x - (i == 0 ? 0.95 : 1.55), 0.13, cp4) * smoothstep(0.0, 0.3, f) * smoothstep(9.0, 1.0, f) * min(1.0, 5.0 / al4); }
        em += cc * (line * 9.0 + exp(-abs(ch.x - 2.28) * 1.1) * mix(m.c * 5.0, m.c * 3.0, out4)) + mix(cc, vec3(1.0), 0.6) * (run * 14.0);
      }
      return m;
    }
`;
  SF.GROUND_FS = SF.BEDWARP + /* glsl */`
    #if STYLE == 1
      #define NEARLAY 0.0      // the layer that gives the ground its grain right in front of the ship: snow for snow, plates for plates
    #elif STYLE == 4
      #define NEARLAY 0.0
    #else
      #define NEARLAY 1.0
    #endif
    #if STYLE == 3
      #define NEARAMT 0.22      // a shell is smooth
    #else
      #define NEARAMT 1.0
    #endif
    #define STONELOW 2.1
    #if STYLE == 2
      #define BEDSHOW 0.48      // how clearly the beds show their colours: Chemical's were a layer cake
    #else
      #define BEDSHOW 1.0
    #endif
    #if STYLE == 4
      #define METAL mix(0.35, 1.0, gPol) * (1.0 - pad) * (1.0 - dug)
      #define NEARTURN vec2(512.0, 0.0), vec2(0.0, 1536.0)
    #else
      #define METAL 0.0
      #define NEARTURN vec2(287.0, 435.0), vec2(-1471.0, 846.0)
    #endif
    // BAKE: not a picture of the ground but the ground itself, every texel a place of the world seen from right above: what LOW looks up (sf_lowland.js). Where the relief of this piece lies: uGeoT
    #ifdef BAKE
      vec3 vWorldPos = vec3(0.0); float vOrig = 0.0; uniform vec4 uGeoT; uniform float uBakeN; uniform sampler2D uMacro; layout(location = 1) out highp vec4 outB;
      #define GEOUV(q) (((q) * uBakeN - uGeoT.xy) * uGeoT.zw)
    #else
    varying vec3 vWorldPos, vNormal, vMask; varying float vOrig;
      #define GEOUV(q) (q)
    #endif
    uniform vec2 uPatchC; uniform float uPatchR;
    #if SF_TIER > 1 && !defined(BAKE)
      #ifdef PATCH
        varying vec3 vBase;
      #else
        #define vBase vWorldPos
      #endif
      #if STYLE < 3
        ${SF.GLSL_STONE}
      #endif
      ${SF.GLSL_LAND}${SF.GLSL_RAISE}
    #else
      #define vBase vWorldPos
    #endif
    uniform highp sampler2DArray uMats; uniform highp sampler2D uGeoA; uniform sampler2D uGeoB, uBeds, uBurn, uPond; uniform vec4 uPondK;      // uPond: what sf_water.js remembers round the camera (foam, wet sand)
    uniform vec3 uGrassT, uSoilT, uRockT, uDeep, uShallow, uLushC, uDryC, uWoodC, uHot0, uHot1, uHot2, uNeon;
    uniform vec4 uBloom; uniform float uLush, uMono, uRockAt, uGlint, uFarRough, uDeckLit, uPlantR;
    struct Mat { vec3 c; float h; vec3 n; float r; float ao; };     // n = world-space offset added to the normal
    
    #if SF_TIER > 1 && !defined(BAKE)
      #define FINER 0.6      // sixteen frames look at different places of a pixel: together they see finer than one
      #define LODB , -0.7
    #else
      #define FINER 1.0
      #define LODB
    #endif
    vec4 lay(vec2 uv, float l) { return texture(uMats, vec3(uv, l) LODB); }
    #ifdef BAKE
    vec4 macro(vec2 uv) { return texture(uMacro, uv); }
    #else
    vec4 macro(vec2 uv) { return texture(uMats, vec3(uv, ${f1(L.macro)})); }
    #endif
    Mat flatMat(vec2 uv, float l) { vec4 a = lay(uv, l), b = lay(uv, l + ${f1(L.normals)}); vec2 n = b.xy * 2.0 - 1.0; return Mat(toLin(a.rgb), a.a, vec3(n.x, 0.0, n.y), b.z, b.w); }
    Mat blendMat(Mat a, Mat b, float k) { return Mat(mix(a.c, b.c, k), mix(a.h, b.h, k), mix(a.n, b.n, k), mix(a.r, b.r, k), mix(a.ao, b.ao, k)); }
    // how much of b covers a: w = how much there should be, the higher of the two stands out at the border. far: a softer border
    float over(float w, float hb, float ha, float far) { return clamp((w - 0.5 + (hb - ha) * 0.36 * (1.0 - far)) * mix(4.5, 1.8, far) + 0.5, 0.0, 1.0) * smoothstep(0.0, 0.08, w); }
    // the two sides of space that face the surface best (after Inigo Quilez' biplanar mapping): 4 reads where three sides took 6
    Mat biMat(vec3 p, vec3 dx, vec3 dy, vec3 N, float f, float l) {
      vec3 a = abs(N); int i = a.x > a.y && a.x > a.z ? 0 : a.y > a.z ? 1 : 2, j = i == 0 ? (a.y > a.z ? 1 : 2) : i == 1 ? (a.x > a.z ? 0 : 2) : (a.x > a.y ? 0 : 1);
      vec2 w = clamp((vec2(a[i], a[j]) - 0.45) / 0.55, 0.0, 1.0); w = w * w; w /= max(w.x + w.y, 1e-4); Mat m = Mat(vec3(0.0), 0.0, vec3(0.0), 0.0, 0.0); p *= f; dx *= f * FINER; dy *= f * FINER;
      for (int q = 0; q < 2; q++) {
        int s = q == 0 ? i : j; float k = q == 0 ? w.x : w.y; if (k < 0.02) continue;
        vec2 u = s == 0 ? p.zy : s == 1 ? p.xz : p.xy, ux = s == 0 ? dx.zy : s == 1 ? dx.xz : dx.xy, uy = s == 0 ? dy.zy : s == 1 ? dy.xz : dy.xy;
        vec4 c = textureGrad(uMats, vec3(u, l), ux, uy), b = textureGrad(uMats, vec3(u, l + ${f1(L.normals)}), ux, uy); vec2 n = b.xy * 2.0 - 1.0;
        m.c += toLin(c.rgb) * k; m.h += c.a * k; m.n += (s == 0 ? vec3(0.0, n.y, n.x) : s == 1 ? vec3(n.x, 0.0, n.y) : vec3(n.x, n.y, 0.0)) * k; m.r += b.z * k; m.ao += b.w * k;
      }
      return m;
    }
    // the same turned by a whole-number pair (a, b: about sqrt(a*a + b*b) repeats round the world), so that the grain of one size never runs along that of the next
    Mat biRot(vec3 p, vec3 dx, vec3 dy, vec3 N, vec2 ab, float l) {
      vec3 a = abs(N); int i = a.x > a.y && a.x > a.z ? 0 : a.y > a.z ? 1 : 2, j = i == 0 ? (a.y > a.z ? 1 : 2) : i == 1 ? (a.x > a.z ? 0 : 2) : (a.x > a.y ? 0 : 1);
      vec2 w = clamp((vec2(a[i], a[j]) - 0.45) / 0.55, 0.0, 1.0); w = w * w; w /= max(w.x + w.y, 1e-4); Mat m = Mat(vec3(0.0), 0.0, vec3(0.0), 0.0, 0.0); dx *= FINER; dy *= FINER; mat2 T = mat2(ab.x, ab.y, -ab.y, ab.x) * KU; float q0 = 1.0 / length(ab * KU);
      for (int q = 0; q < 2; q++) {
        int s = q == 0 ? i : j; float k = q == 0 ? w.x : w.y; if (k < 0.02) continue;
        vec2 u = T * (s == 0 ? p.zy : s == 1 ? p.xz : p.xy), ux = T * (s == 0 ? dx.zy : s == 1 ? dx.xz : dx.xy), uy = T * (s == 0 ? dy.zy : s == 1 ? dy.xz : dy.xy);
        vec4 c = textureGrad(uMats, vec3(u, l), ux, uy), b = textureGrad(uMats, vec3(u, l + ${f1(L.normals)}), ux, uy); vec2 n = ((b.xy * 2.0 - 1.0) * T) * q0;
        m.c += toLin(c.rgb) * k; m.h += c.a * k; m.n += (s == 0 ? vec3(0.0, n.y, n.x) : s == 1 ? vec3(n.x, 0.0, n.y) : vec3(n.x, n.y, 0.0)) * k; m.r += b.z * k; m.ao += b.w * k;
      }
      return m;
    }
    #if STYLE == 4
    ${SF.GLSL_DECK}
    #endif
    // how far inside a pad or road a place lies (units, outside < 0): its cells are squares round the points of the map, so its edge is a straight line, not a blur
    bool isPad(ivec2 c) { return abs(cellAt(c).b * 40.0 - 3.0) < 0.5; }
    float padEdge(vec2 cp) {
      ivec2 c = ivec2(floor(cp + 0.5)); vec2 f = cp - vec2(c); bool in0 = isPad(c); float d = 1.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { if ((x == 0 && y == 0) || isPad(c + ivec2(x, y)) == in0) continue; vec2 q = max(abs(f - vec2(float(x), float(y))) - 0.5, 0.0); d = min(d, length(q)); }
      return (in0 ? d : -d) * 8.0;
    }
    float shoreAt(vec4 sh, vec2 xz) { return sh.a + (macro(rotI(xz, 31.0, 12.0)).a - 0.5) * 0.95 + (macro(rotI(xz, 14.0, -9.0)).g - 0.5) * 0.9; }      // shoreLine() of sf_terrain_shader.js
    void main() {
      #ifdef BAKE
      { vec2 q = gl_FragCoord.xy / uBakeN * 256.0 - 0.5; vWorldPos = vec3(-q.x * 8.0, meshY(q), q.y * 8.0); vOrig = vWorldPos.y + dugAt(q); }
      vec3 wp = vWorldPos, V = vec3(0.0, 1.0, 0.0); float dist = 150.0;
      #else
      vec3 wp = vWorldPos, V = uCamPos - wp; float dist = length(V); V /= dist;
      if (wp.y < WATER_Y - 0.1) wp.xz += vec2(sin(dot(vWorldPos.xz, vec2(1190.0, 610.0)) * KW + uTime * 1.9) + sin(dot(vWorldPos.xz, vec2(-420.0, 1730.0)) * KW - uTime * 2.6), sin(dot(vWorldPos.xz, vec2(730.0, -1370.0)) * KW - uTime * 2.2) + sin(dot(vWorldPos.xz, vec2(1510.0, 380.0)) * KW + uTime * 1.6)) * (0.055 * min(WATER_Y - 0.1 - wp.y, 2.5) * (1.0 - smoothstep(60.0, 200.0, dist)));      // seen through moving water
      #ifndef PATCH
        vec2 pq = abs(wp.xz - uPatchC); float pe = max(pq.x, pq.y); if (pe < uPatchR - min(fwidth(pe) * 1.5, 4.0)) discard;      // the near mesh draws this; they overlap by a pixel and a half (C47)
      #endif
      #endif
      vec2 wuv = cellUv(wp), cp = wuv * 256.0 - 0.5; vec3 dx = dFdx(wp), dy = dFdy(wp);
      vec4 A = texture(uGeoA, GEOUV(wuv) LODB), W = texture(uGeoA, GEOUV(wuv), 3.0), B = texture(uGeoB, GEOUV(wuv) LODB), sh = texture(uShoreTex, wuv), li = texture(uLightTex, wuv), mac = macro(wuv);
      #ifdef BAKE
      float heat = 0.0, scorch = 0.0;      // (what glows and what is charred changes from tick to tick: LOW lays it on when it draws)
      #else
      vec2 burn = texture(uBurn, wuv).rg; float heat = burn.r, scorch = burn.g;
      #endif
      float farK = 1.0, farSun = 1.0;
      #if SF_TIER > 1 && !defined(BAKE) && STYLE != 4
      farK = 1.0 + (deeper(length(wp.xz - uCamPos.xz)) - 1.0) * smoothstep(0.8, 5.0, wp.y) * (1.0 - smoothstep(0.02, 0.25, sh.b));      // the deeper relief of what is far: its slopes, and what it hides from the sun
      if (farK > 1.02) {
        vec3 L = land(cp); vec2 g0 = vec2(-L.y, L.z); vec4 lo = textureLod(uGeoA, wuv, DEEPLOD); vec3 d = vec3(lo.rg - g0, lo.b) * (farK - 1.0), h1 = (A.rgb - lo.rgb) * ((farK - 1.0) * 0.2); A.rgb += d + h1; W.rgb += d;
        float h = length(uSun1Dir.xz), rise = uSun1Dir.y / max(h, 0.05), H = sh.r + A.b * 1.35, s = 2.4 * (0.7 + 0.6 * dither()); vec2 to = vec2(-uSun1Dir.x, uSun1Dir.z) / max(h, 0.05) / 2048.0;
        for (int i = 0; i < 14 * uOne; i++) { vec2 q = wuv + to * s; float y = textureLod(uShoreTex, q, 0.0).r + textureLod(uGeoA, q, max(log2(s * 0.30), 2.6)).b * (1.35 * farK); farSun = min(farSun, 1.0 - clamp((y - H - s * rise) / (0.5 + s * 0.12), 0.0, 1.0)); s *= 1.30; }
        farSun = mix(1.0, farSun, smoothstep(1.02, 1.30, farK));
      }
      #endif
      vec3 gN = normalize(vec3(-A.r, 1.0, -A.g)), sN = normalize(vec3(-W.r, 1.0, -W.g));      // with the relief, and the land it lies on
      float dive = smoothstep(0.2, 1.4, WATER_Y - wp.y) * 0.9; { gN = normalize(mix(gN, vec3(0.0, 1.0, 0.0), dive)); sN = normalize(mix(sN, vec3(0.0, 1.0, 0.0), dive)); B.a = mix(B.a, 1.0, dive); }      // the sea has worn its bed smooth: no edges of cells down there
      float out1 = A.b - W.b, rockB = clamp(B.r * 2.04 - 1.03, 0.0, 1.0), stands = max(1.0 - B.r * 2.0, 0.0), loose = max(B.g * 2.0 - 1.0, 0.0), crack = max(1.0 - B.g * 2.0 - 0.01, 0.0), veg = B.b, slope = 1.0 - sN.y;
      float fine = macro(rotI(wp.xz, 11.0, 6.0)).a, fine2 = macro(rotI(wp.xz, 37.0, -23.0)).g, near = 1.0 - smoothstep(60.0, 420.0, dist), far = smoothstep(90.0, 700.0, dist);
      #ifdef BAKE
        near = 0.25; far = 0.12; float kind = 0.4;      // kind: 0 a pad or road, 0.4 what grows (or the skin of that world), 0.6 sand and what stands, 0.8 loose earth, 1 rock: neighbours in this order look like neighbours in nature too
      #endif
      float shoreY = shoreAt(sh, wp.xz), padD = sh.b < 0.004 ? -8.0 : sh.b > 0.998 ? 8.0 : padEdge(cp), pad = smoothstep(-0.5, 0.5, (padD + (fine - 0.5) * 0.16) / max(length(vec2(length(dx.xz), length(dy.xz))) * 0.7, 0.03));
      float depthDelta = max(0.0, vOrig - wp.y), dug = smoothstep(0.12, 0.85, depthDelta + (fine - 0.5) * 0.5);

      // ---- what grows or lies on the flat: two scales, dry on the crowns, lush in the hollows
      #if STYLE == 4
      vec3 lampD; float ownSun; Mat m = deck(wp, V, dist, dx, dy, lampD, ownSun); float dry = 0.0;
      #else
      #if STYLE == 1
        float ownSun = 1.0; Mat m = flatMat(rotI(wp.xz, 74.0, 55.0), 0.0); m.n = vec3(74.0 * m.n.x - 55.0 * m.n.z, 0.0, 55.0 * m.n.x + 74.0 * m.n.z) / 92.2;      // the small ridges of the snow run with the wind too
      #else
        float ownSun = 1.0; Mat m = flatMat(wp.xz * (92.0 * KU), 0.0);
      #endif
      vec3 mg = max(toLin(textureLod(uMats, vec3(0.5, 0.5, 0.0), 10.0).rgb), 0.004), g2 = toLin(lay(rotI(wp.xz, 21.0, 13.0), 0.0).rgb), g3 = toLin(lay(rotI(wp.xz, 5.0, -4.0), 0.0).rgb);
      m.c = mix(m.c, g2, mix(0.35, 0.75, 1.0 - near)) / mg * (0.72 + 0.28 * g3 / mg);      // the layer gives the pattern, the world's paint the colour
      #if STYLE == 1
        m.c = mix(m.c, vec3(1.0), 0.93 * smoothstep(0.012, 0.075, slope));      // (the ridges' own colours stay on level ground with them)
      #endif
      float dry = smoothstep(0.30, 0.68, mac.r + (fine - 0.5) * 0.30 + clamp(out1 * 0.10, -0.12, 0.12) - (veg - 0.3) * 0.25);
      m.c = mix(m.c, vec3(1.0), 0.30); m.n *= 0.62; m.c = mix(m.c, vec3(dot(m.c, vec3(0.33))), 0.35) * mix(uLushC, uDryC, dry) * (0.92 + 0.30 * clamp(li.a, -0.5, 0.5));
      #endif
      #if STYLE == 0
        // woods and thickets: litter and shade near by, their crowns from afar
        float wood = smoothstep(0.56, 0.74, veg + (fine2 - 0.5) * 0.12) * uLush, bloom = uBloom.a * (1.0 - wood) * smoothstep(0.54, 0.66, macro(rotI(wp.xz, 26.0, -15.0)).r + (fine - 0.5) * 0.35);
        m.c = mix(m.c, uBloom.rgb * (0.30 + 4.0 * dot(m.c, vec3(0.30, 0.59, 0.11))), bloom * 0.62);      // heather and flowers in drifts (sf_grass.js knows the same places)
        if (wood > 0.0) {
          #ifdef BAKE
          float off = 0.8;      // (undergrowth near by, crowns far away: one paint for both)
          #else
          float off = smoothstep(uPlantR * 0.55, uPlantR * 0.95, dist);
          #endif
          m.c = mix(m.c, m.c * vec3(0.52, 0.50, 0.46), wood * (1.0 - off) * 0.8);
          if (off > 0.0) { Mat cn = flatMat(rotI(wp.xz, 58.0, 24.0), 7.0); cn.c *= uWoodC * (0.8 + 0.5 * fine) / toLin(vec3(0.150, 0.185, 0.080)); cn.n *= mix(1.0, 0.45, far); m = blendMat(m, cn, over(wood, cn.h, 0.45, far) * off); }
        }
      #endif

      // ---- the planet's second ground (cell kind 5, Chemical's sludge): sand layer, edges cut like the pads
      float alt = 0.0;
      #if STYLE == 2
        ivec2 i0 = ivec2(floor(cp)); vec2 f0 = smoothstep(0.0, 1.0, cp - vec2(i0)); vec4 am = 1.0 - step(0.5, abs(vec4(cellAt(i0).b, cellAt(i0 + ivec2(1, 0)).b, cellAt(i0 + ivec2(0, 1)).b, cellAt(i0 + ivec2(1, 1)).b) * 40.0 - 5.0));
        if (am.x + am.y + am.z + am.w > 0.0) { alt = mix(mix(am.x, am.y, f0.x), mix(am.z, am.w, f0.x), f0.y); Mat al = flatMat(wp.xz * (64.0 * KU), 3.0); al.c = mix(vec3(dot(al.c, vec3(0.30, 0.59, 0.11))), al.c, 0.62) * vec3(0.70, 0.85, 0.85); alt = smoothstep(0.42, 0.58, alt + (al.h - m.h) * 0.2 + (fine - 0.5) * 0.35); m = blendMat(m, al, alt); }
      #ifdef BAKE
        kind = mix(kind, 0.6, alt);
      #endif
      #endif

      float wall = 0.0, bare1 = 0.0; vec3 pN = sN, bN = sN;
      #if SF_TIER > 0 || defined(BAKE)
        bN = cross(dFdy(vBase), dFdx(vBase)); bN *= bN.y < 0.0 ? -1.0 : 1.0; bN = normalize(bN + vec3(0.0, 1e-9, 0.0)); wall = smoothstep(0.20, 0.42, 1.0 - bN.y); pN = normalize(mix(sN, bN, wall));      // on a wall the picture of the stone is laid on from the side the wall really shows
      #endif
      // ---- loose stuff: earth on the flat, rubble on the slopes. Both take the colour of the rock above them
      float by = mix(sh.r + A.b * 0.7, vBase.y, wall) + BEDWARP(mac); vec4 bed = texture(uBeds, vec2((by - ${f1(SF.BEDS.Y0)}) / ${f1(SF.BEDS.H)}, 0.5)); vec3 mean = textureLod(uBeds, vec2(0.5), 10.0).rgb, stone = max(mix(mean, bed.rgb, BEDSHOW + 0.7 * dug), 0.004);
      #if STYLE == 2
        { // wind, acid and rain have washed the beds: dust of one colour lies over most of them, sulphur and rust run down the walls in tongues
          float up1 = by * 0.9, k = macro(vec2(wp.x * 23.0 + wp.z * 17.0 + up1 * 3.0, wp.z * 23.0 - wp.x * 17.0) * KU).r, tong = smoothstep(0.50, 0.74, macro(vec2((wp.x + wp.z * 0.7) * 160.0, wp.y * 14.0 + (wp.x - wp.z) * 9.0) * KU).a * 0.62 + k * 0.45);
          stone = mix(stone, mix(vec3(0.42, 0.335, 0.115), vec3(0.200, 0.085, 0.045), smoothstep(0.42, 0.62, fine2)) * (0.75 + 0.5 * fine), tong * 0.62 * (1.0 - dug)); }
      #endif
      // a fresh cut shows the beds more clearly than a weathered face
      Mat soil = flatMat(wp.xz * (118.0 * KU), 1.0); soil.n *= 0.60; soil.c = mix(soil.c, m.c * 0.9, 0.20) * uSoilT * (0.7 + 0.7 * fine2);
      float hang = smoothstep(0.025, 0.09, slope);
      if (loose > 0.0) {
        Mat ls = soil; if (hang > 0.0) { Mat sc = flatMat(rotI(wp.xz, 131.0, 47.0), 6.0); sc.c *= mix(mean, stone, 0.35) * 3.4; ls = blendMat(soil, sc, over(hang, sc.h, soil.h, far)); }
        float lw = over(loose, ls.h, m.h, far * 0.6); m = blendMat(m, ls, lw);
        #ifdef BAKE
          kind = mix(kind, 0.8, lw);
        #endif
      }

      // ---- rock: the beds give the colour, the layer cracks and grain. Its shape is the relief's
      float rockW = 0.0, depth = 0.0;
      if (rockB > 0.02 || dug > 0.0) {
        Mat rk = biMat(wp, dx, dy, pN, 44.0 * KU, 2.0);
        if (dist < 260.0) { Mat rd = biMat(wp, dx, dy, pN, 171.0 * KU, 2.0); float k = 1.0 - smoothstep(120.0, 260.0, dist); rk.n += rd.n * 0.8 * k; rk.c *= mix(1.0, 0.55 + rd.h * 0.9, k * 0.8); rk.ao *= mix(1.0, rd.ao, k); }
        #if SF_TIER > 1 && STYLE < 3 && !defined(BAKE)
        float px = max(length(dx), length(dy)); vec3 slab = vec3(0.0); float stones = wall * (1.0 - smoothstep(150.0, 330.0, dist)), old = mix(0.55, 1.0, dug);
        if (stones > 0.0) {      // blocks of four sizes, each as long as a pixel can show it
          vec3 q = vBase; vec4 S = vec4(0.0); vec2 id = vec2(0.0); float tint = 0.0;
          { S = slabs(q, 300.0, STONELOW, 0); id.x = gStone.x; tint = (gStone.y - 0.5) * 0.22; } float k1 = 1.0 - smoothstep(0.5, 1.3, px), k2 = 1.0 - smoothstep(0.2, 0.5, px), k3 = 1.0 - smoothstep(0.07, 0.18, px);
          if (k1 > 0.0) { S += slabs(q, 740.0, STONELOW, 97) * k1; id.x = max(id.x, gStone.x * 0.8 * k1); tint += (gStone.y - 0.5) * 0.24 * k1; } if (k2 > 0.0) { S.xyz += slabs(q, 1900.0, 1.1, 211).xyz * (0.75 * k2); id.x = max(id.x, gStone.x * 0.55 * k2); tint += (gStone.y - 0.5) * 0.16 * k2; }
          if (k3 > 0.0) { S.xyz += slabs(q, 5200.0, 1.0, 307).xyz * (0.6 * k3); id.x = max(id.x, gStone.x * 0.4 * k3); }
          { float eb = max(px, 0.28), l0 = log2(max(eb * 3.55, 1.0)); S.y += (textureLod(uBeds, vec2((by + eb - ${f1(SF.BEDS.Y0)}) / ${f1(SF.BEDS.H)}, 0.5), l0).a - textureLod(uBeds, vec2((by - eb - ${f1(SF.BEDS.Y0)}) / ${f1(SF.BEDS.H)}, 0.5), l0).a) / (2.0 * eb) * 0.55; }      // hard beds stand out, soft ones lie back
          slab = -(S.xyz - pN * dot(S.xyz, pN)) * stones; rk.ao *= 1.0 - 0.62 * id.x * stones * old; rk.c *= 1.0 + tint * stones; rk.n = rk.n * (1.0 - 0.7 * stones * old) + slab * (1.35 * mix(0.72, 1.0, dug));      // old: on a slope the weather has seen, joints are filled and edges round bare1 = stones;
          float nl = dot(uSun1Dir, pN); if (nl > 0.03 && dist < 200.0) { vec3 lt = uSun1Dir - pN * nl; float t = 0.35, sh_ = 0.0; for (int i = 0; i < 5 * uOne; i++) { vec3 p2 = q + lt * t; float o = slabs(p2, 300.0, STONELOW, 0).w; if (k1 > 0.0) o += slabs(p2, 740.0, STONELOW, 97).w * k1; sh_ = max(sh_, (o - S.w - nl * t) / (0.10 + 0.12 * t)); t *= 1.75; } ownSun *= 1.0 - clamp(sh_, 0.0, 1.0) * stones * (1.0 - smoothstep(120.0, 200.0, dist)); }
        }
        #endif
        float lum = dot(rk.c, vec3(0.30, 0.59, 0.11)); rk.c = mix(rk.c * uRockT, stone * (0.30 + lum * 2.9), mix(0.72, 0.92, dug)); rk.n *= 0.7;
        rockW = over(rockB, rk.h, m.h, far) * (1.0 - dug); m = blendMat(m, rk, rockW);
        // ---- carved ground: soil and rubble on the floor, beds on the walls
        if (dug > 0.0) {
          Mat fl = flatMat(wp.xz * (71.0 * KU), 1.0), rb = flatMat(rotI(wp.xz, 131.0, 47.0), 6.0);
          fl.c *= uSoilT * vec3(1.12, 1.0, 0.9); rb.c *= mix(mean, stone, 0.5) * 3.2; fl = blendMat(fl, rb, smoothstep(0.46, 0.60, fine2 + rb.h * 0.25 - 0.1));
          fl = blendMat(fl, rk, max(smoothstep(0.10, 0.24, slope + (fine - 0.5) * 0.12), smoothstep(0.3, 0.7, rockB))); m = blendMat(m, fl, dug);
        }
        #ifdef BAKE
          kind = mix(mix(kind, 1.0, rockW), mix(0.8, 1.0, max(smoothstep(0.10, 0.24, slope), smoothstep(0.3, 0.7, rockB))), dug);
        #endif
      }
      #if STYLE == 1
        // the hard beds of a cliff are old ice: blue, smooth, cracked, lit a little from within. (iceDay: cracks are white because the sun gets into them; in the dark they were lightning in the rock)
        float iceDay = 0.30 + 0.70 * smoothstep(0.10, 0.90, dot(uSunCol, vec3(0.21, 0.72, 0.07)) * max(uSun1Dir.y, 0.0) * 2.0);
        if (rockW > 0.02) { float bl = smoothstep(1.18, 1.45, stone.b / max(stone.r, 0.01)) * rockW; if (bl > 0.0) { Mat ic = biMat(wp, dx, dy, sN, 53.0 * KU, 3.0); m.c = mix(m.c, mix(stone * vec3(0.42, 0.72, 0.86) * (0.55 + 0.9 * m.h), vec3(0.42, 0.55, 0.63), ic.h * 0.62 * iceDay), bl); m.r = mix(m.r, 0.20 + 0.35 * ic.h, bl); } }
        // deep in a crevasse the ice is blue and lit from within
        { float cv = smoothstep(0.02, 0.6, crack); m.c = mix(m.c, vec3(0.035, 0.19, 0.42) * (0.7 + 0.6 * fine), cv * 0.9); m.r = mix(m.r, 0.25, cv); }
      #endif
      #if STYLE == 3
        { float cv = smoothstep(0.05, 0.6, crack); m.c = mix(m.c, vec3(0.16, 0.012, 0.010), cv * 0.85); }
      #endif
      // scorched ring round fresh hits, ash in the hollows; keeps the soil readable
      float ash = scorch * (0.45 + 0.75 * fine2); m.c = mix(m.c, m.c * vec3(0.30, 0.26, 0.25) + 0.002, clamp(ash, 0.0, 0.80) * mix(1.0, 0.26, dug));

      // ---- beaches: coast tiles and everything just under the water line
      float beach = (1.0 - smoothstep(0.05, 0.42, shoreY)) * (1.0 - smoothstep(0.6, 2.6, wp.y + (fine2 - 0.5) * 1.6));
      float bed2 = smoothstep(WATER_Y + 0.10, WATER_Y - 0.5, shoreY), sandW = max(beach, bed2 * (1.0 - smoothstep(0.45, 0.55, sh.b)));
      if (sandW > 0.0) {
        Mat sd = flatMat(wp.xz * (230.0 * KU), 3.0); { float rip = 0.10 + 0.45 * smoothstep(0.52, 0.72, fine2) * smoothstep(0.5, 0.2, abs(shoreY - 0.35)); sd.n *= rip; vec3 sm = toLin(textureLod(uMats, vec3(0.5, 0.5, 3.0), 9.0).rgb); sd.c = mix(sm, sd.c, 0.25 + rip); sd.ao = mix(1.0, sd.ao, rip); } sd.c *= mix(vec3(1.0), uSoilT, 0.6) * (0.75 + 0.4 * mac.r); sd.c = mix(sd.c, soil.c * 0.9, smoothstep(0.55, 0.75, fine2) * 0.5);
        float sw = smoothstep(0.1, 0.6, sandW + (sd.h - m.h) * 0.25); m = blendMat(m, sd, sw);
        #ifdef BAKE
          kind = mix(kind, 0.6, sw);
        #endif
      }

      // where a road or a pad ends: trodden earth and grit along it
      #if STYLE == 0
      if (padD < 0.0 && padD > -3.0 && wp.y > -0.3) { float vg = smoothstep(-2.4, -0.3, padD + (fine - 0.5) * 2.6 + (fine2 - 0.5) * 1.6) * (1.0 - sandW) * (1.0 - dug); Mat gr = soil; gr.c = mix(gr.c, vec3(0.20, 0.185, 0.165) * (0.5 + gr.h), 0.45); m = blendMat(m, gr, vg * 0.85); }
      #endif

      // ---- pads, quays and roads (kind 3 cells; A of the cell texture: 1 = road along x, 2 = along y + offset)
      vec3 lamps = vec3(0.0);
      if (pad > 0.0) {
        Mat pd = flatMat(wp.xz * (96.0 * KU), 4.0); ivec2 ci = ivec2(floor(cp + 0.5)); vec4 ce = cellAt(ci); float code = floor(ce.a * 255.0 + 0.5);
        #if STYLE == 4
          pd.c *= 0.55;      // steel, not concrete: the lines of light on it are what one sees
          vec3 conc = vec3(0.085, 0.088, 0.100);
        #else
          vec3 conc = vec3(0.215, 0.21, 0.195);
        #endif
        pd.c = mix(vec3(dot(pd.c, vec3(0.33))), pd.c, 0.8); pd.c = mix(pd.c, conc, 0.25 + 0.45 * smoothstep(80.0, 600.0, dist)); pd.c *= 0.80 + 0.45 * mac.r; pd.c = mix(pd.c, pd.c * (0.75 + 0.5 * hash12(vec2((ci / 2) & 127))), 0.35);
        vec3 paint = vec3(0.0); float pk = 0.0, aa = clamp(fwidth(cp.x) + fwidth(cp.y), 0.002, 0.5);
        if (code > 0.5 && code < 250.0) {                                         // road: asphalt, dashed centre line, edge lines
          bool alongX = code < 100.0; float w = floor(mod(code, 100.0) / 20.0), off = mod(mod(code, 100.0), 20.0) * 0.5 - 4.5;   // w cells wide, off = cell - centre
          float lat = (alongX ? cp.y - float(ci.y) : cp.x - float(ci.x)) + off, lon = alongX ? cp.x : cp.y, hw = w * 0.5;
          pd.c = mix(pd.c, vec3(0.052, 0.052, 0.056) * (0.6 + 0.9 * fine2) * (0.7 + pd.h * 0.5), smoothstep(hw - 0.12, hw - 0.18, abs(lat)));
          float c1 = (1.0 - smoothstep(0.025, 0.025 + aa, abs(lat))) * step(fract(lon * 0.5), 0.55), e1 = 1.0 - smoothstep(0.018, 0.018 + aa, abs(abs(lat) - (hw - 0.28)));
          paint = mix(vec3(0.55, 0.55, 0.50), vec3(0.62, 0.40, 0.06), step(e1, c1)); pk = max(c1, e1) * 0.75;
        } else {                                                                  // open pad: landing circles, hatched boxes, taxi lines
          vec2 bl = floor(cp / 8.0), f = cp - (bl + 0.5) * 8.0; float r = hash12(mod(bl, 32.0) + 3.0), d = length(f);
          float line = 0.0;
          if (r > 0.62) { line = 1.0 - smoothstep(0.035, 0.035 + aa, abs(d - 2.3)); line = max(line, (1.0 - smoothstep(0.03, 0.03 + aa, abs(abs(f.x) - 0.45))) * step(abs(f.y), 0.9)); line = max(line, (1.0 - smoothstep(0.03, 0.03 + aa, abs(f.y))) * step(abs(f.x), 0.45)); }
          else if (r > 0.34) { vec2 q = abs(f); float b = max(q.x, q.y); line = 1.0 - smoothstep(0.03, 0.03 + aa, abs(b - 2.6)); line = max(line, step(b, 2.6) * step(2.2, b) * smoothstep(0.4, 0.5, abs(fract((f.x + f.y) * 1.6) - 0.5) * 2.0 - 0.1) * 0.7); }
          else line = (1.0 - smoothstep(0.03, 0.03 + aa, abs(f.x))) * step(fract(cp.y), 0.6);
          paint = r > 0.62 ? vec3(0.60, 0.40, 0.06) : vec3(0.50, 0.36, 0.08); pk = line * 0.6;
        }
        pk *= smoothstep(0.30, 0.55, fine2 + pd.h * 0.3) * smoothstep(0.55, 0.75, padD) * (1.0 - smoothstep(350.0, 900.0, dist));
        #ifdef BAKE
          pk = 0.0; kind = mix(kind, 0.0, pad);      // (its lines are thinner than a texel: LOW draws them itself)
        #endif
        pd.c = mix(pd.c, paint, pk);
        { float px = max(length(vec2(length(dx.xz), length(dy.xz))), 0.02), kr = clamp((0.42 - padD) / px + 0.5, 0.0, 1.0), gapK = 1.0 - clamp((abs(padD - 0.46) - 0.035) / px + 0.5, 0.0, 1.0); pd.c = mix(pd.c, pd.c * 1.45 + 0.012, kr * 0.75); pd.c *= 1.0 - 0.55 * gapK; pd.n *= 1.0 - 0.6 * kr; }   // kerb stones, a joint behind them
        float wall = smoothstep(-0.08, -0.22, wp.y); pd.c = mix(pd.c, pd.c * vec3(0.30, 0.36, 0.28), wall * 0.85);      // quay wall, weed at the water
        float broken = smoothstep(0.30, 0.75, scorch + (fine2 - 0.5) * 0.5); pd = blendMat(pd, soil, broken * 0.75); pd.c *= 1.0 - 0.72 * clamp(ash * 1.2, 0.0, 1.0);      // blasted pads: broken slabs over soil
        lamps = (paint.b < paint.r * 0.5 ? uNeon.zyx : uNeon) * (pk * pad * (1.0 - broken) * 3.2);      // uNeon: the markings are light strips (Darkworld, Plastic); amber lines take the mirrored colour
        m = blendMat(m, pd, pad);
      }
      #if STYLE == 4
        lamps += lampD * ((1.0 - pad) * (1.0 - dug) * (1.0 - 0.8 * clamp(ash * 1.4, 0.0, 1.0))); ownSun = mix(ownSun, 1.0, max(pad, dug));
      #endif

      #ifndef BAKE
      // close range: two finer octaves of the same stuff, so nothing near the ship is a magnified texture (concrete: the grain of sand, faint; with the pebbles of the scree a runway was crazy paving)
      if (dist < 70.0 && (STYLE < 4 || pad + dug > 0.05)) {      // (the deck brings its own)
        float l = max(rockW, dug * smoothstep(0.08, 0.2, slope)) > 0.4 ? 2.0 : pad > 0.5 ? (STYLE == 4 ? 1.0 : 3.0) : sandW > 0.5 ? 3.0 : loose * hang > 0.5 ? 6.0 : veg > 0.16 && loose < 0.4 ? 0.0 : NEARLAY, soft = mix(NEARAMT, 1.0, max(pad, dug)) * (1.0 - (STYLE == 4 ? 0.45 : 0.62) * pad), q1 = (1.0 - smoothstep(34.0, 70.0, dist)) * soft, q2 = (1.0 - smoothstep(9.0, 24.0, dist)) * soft;
        const vec2 TURN[2] = vec2[2](NEARTURN); Mat d1 = biRot(wp, dx, dy, pN, TURN[0], l), d2 = d1; if (q2 > 0.0) d2 = biRot(wp, dx, dy, pN, TURN[1], l); float ref = dot(toLin(textureLod(uMats, vec3(0.5, 0.5, l), 9.0).rgb), vec3(0.33)), l1 = dot(d1.c, vec3(0.33)) / ref, l2 = dot(d2.c, vec3(0.33)) / ref;
        
        #if STYLE == 1
          if (l < 0.5) { float k = mix(1.0, 0.30, smoothstep(0.012, 0.075, slope)); q1 *= k; q2 *= k; }      // powder on a slope: hardly any grain
        #endif
        m.c *= mix(1.0, clamp(0.22 + 0.80 * l1, 0.35, 1.9), q1 * 0.75) * mix(1.0, clamp(0.25 + 0.78 * l2, 0.4, 1.8), q2 * 0.7); m.n += (d1.n * q1 * 0.75 + d2.n * q2 * 0.6) * (1.0 - 0.45 * bare1) * (STYLE == 4 ? 1.0 : 1.0 - 0.62 * pad); m.ao *= mix(1.0, d1.ao, q1 * 0.8);
      }
      #endif

      // wet sand and rock at the water line
      float wet = smoothstep(WATER_Y + 0.34, WATER_Y - 0.02, shoreY) * (1.0 - pad) * (1.0 - smoothstep(0.02, 0.15, depthDelta));
      #ifndef BAKE
      { vec2 q = abs(wp.xz - uPondK.xy); float pk = 1.0 - smoothstep(uPondK.z * 0.82, uPondK.z, max(q.x, q.y)); if (pk > 0.0 && shoreY < 1.2 && pad < 0.5) { vec4 pn = texture(uPond, wp.xz * uPondK.w); wet = mix(wet, max(wet * 0.45, pn.a), pk); float ln = lay(rotI(wp.xz, 197.0, 61.0), ${f1(L.water)}).b; m.c = mix(m.c, vec3(0.62, 0.62, 0.60), smoothstep(1.0 - pn.b, 1.35 - pn.b, ln + 0.05) * smoothstep(0.05, 0.2, pn.b) * pk * 0.75 * step(WATER_Y - 0.05, shoreY)); } }      // near the camera the sand remembers how far the last wave ran, and its foam lies there a while
      #endif
      m.c *= 1.0 - 0.52 * wet; m.r = mix(m.r, 0.20, wet * 0.85); m.n *= 1.0 - 0.7 * wet;

      // ---- what stands in the hollows: puddles, brine, bare ice. Its edge is as sharp as the screen
      float pool = 0.0; vec3 film = vec3(0.0);
      #if STYLE < 3
      if (stands > 0.03 && wp.y > WATER_Y - 0.15 && shoreY > WATER_Y - 0.25) {
        float free = (1.0 - pad) * (1.0 - dug), w1 = max(fwidth(stands), 0.008); vec2 rip = (macro(rotI(wp.xz, 131.0, 47.0) + uTime * 0.0040).rg + macro(rotI(wp.xz, -89.0, 157.0) - uTime * 0.0031).gb - 1.0) * 0.10 * near;
        #if STYLE == 0
          // puddles: a dark wet rim, then water that shows the sky. Rain fills them
          float e = stands - mix(0.36, 0.17, uWet) + (fine - 0.5) * 0.12, dmp = smoothstep(-0.15, 0.01, e) * free; pool = smoothstep(0.0, w1, e) * free;
          m = blendMat(m, soil, smoothstep(0.20, 0.34, stands + (fine - 0.5) * 0.12) * free * (1.0 - rockW)); m.c *= 1.0 - 0.42 * dmp; m.r = mix(m.r, 0.42, dmp * 0.8); m.n *= 1.0 - 0.6 * dmp; m.c = mix(m.c, m.c * 0.42 + vec3(0.003, 0.004, 0.003), pool); m.r = mix(m.r, 0.045, pool); m.n = mix(m.n, vec3(rip.x, 0.0, rip.y) * 0.5, pool); gN = normalize(mix(gN, vec3(0.0, 1.0, 0.0), pool));
        #elif STYLE == 1
          // bare ice: one looks into it. Cracks and bubbles in three depths, a skin of frost, blown snow at its edge
          float e = stands - 0.21 + (fine - 0.5) * 0.16 - (m.h - 0.5) * 0.14; pool = smoothstep(0.0, w1 + 0.012, e) * free;
          if (pool > 0.0) {
            vec3 rf = refract(-V, sN, 0.76); vec2 o = rf.xz / max(-rf.y, 0.35); float h0 = lay(wp.xz * (61.0 * KU), 3.0).a, h1 = lay(rotI(wp.xz + o * 0.45, 43.0, 29.0), 3.0).a, h2 = lay(rotI(wp.xz + o * 1.5, -17.0, 31.0), 3.0).a, h3 = near > 0.0 ? lay(rotI(wp.xz + o * 0.10, 151.0, -207.0), 3.0).a * near : 0.0;
            vec3 deep = mix(vec3(0.012, 0.085, 0.165), vec3(0.050, 0.235, 0.350), smoothstep(0.30, 0.75, fine2 + (mac.a - 0.5) * 0.5)); float white = clamp(h0 * 0.85 + h1 * 0.42 + h2 * 0.24 + h3 * 0.30, 0.0, 1.0) * iceDay;
            m.c = mix(m.c, mix(deep, vec3(0.50, 0.66, 0.76), white), pool); m.r = mix(m.r, 0.10 + 0.30 * h0, pool); m.n = mix(m.n, vec3(rip.x, 0.0, rip.y) * 0.0 + vec3(fine - 0.5, 0.0, fine2 - 0.5) * 0.10, pool);
          }
        #elif STYLE == 2
          // brine: dark and calm, every spring a shade of its own; a film like oil on it that takes colour only where one looks along the surface. A thin crust round it
          float e = stands - 0.2 + (fine - 0.5) * 0.05, rimW = smoothstep(-0.18, -0.07, e) * free * (1.0 - alt), hue = textureLod(uMats, vec3(rotI(wp.xz, 2.0, 1.0), ${f1(L.macro)}), 3.0).g + (textureLod(uMats, vec3(rotI(wp.xz, 17.0, -11.0), ${f1(L.macro)}), 3.0).r - 0.5) * 0.10; pool = smoothstep(0.0, w1, e) * free * (1.0 - alt);
          float grn = smoothstep(0.44, 0.48, hue), rst = smoothstep(0.54, 0.58, hue); vec3 sint = mix(vec3(0.150, 0.140, 0.105), mix(vec3(0.160, 0.130, 0.058), vec3(0.132, 0.074, 0.044), rst), smoothstep(0.35, 0.62, fine2) * (0.35 + 0.65 * grn)); m.c = mix(m.c, sint * (0.40 + 0.95 * m.h), rimW * 0.92);
          if (pool > 0.0) {      // from the sinter at the edge through the light shallows to the dark middle
            float dp = max(e, 0.0) * 10.0, in3 = 1.0 - exp(-dp * 0.95), in4 = 1.0 - exp(-dp * 0.30); vec3 lo = mix(mix(vec3(0.070, 0.118, 0.105), vec3(0.108, 0.122, 0.046), grn), vec3(0.135, 0.078, 0.036), rst), liq = mix(mix(vec3(0.014, 0.034, 0.036), vec3(0.028, 0.040, 0.012), grn), vec3(0.042, 0.018, 0.010), rst);
            float flat1 = pow(1.0 - clamp(V.y, 0.0, 1.0), 7.0), ph = hue * 5.0 + (fine2 - 0.5) * 0.9 + V.y * 2.6; vec3 oil = 0.5 + 0.5 * cos(6.2831853 * (ph + vec3(0.0, 0.33, 0.67))); film = mix(vec3(dot(oil, vec3(0.333))), oil, 0.55) * ambient(vec3(0.0, 1.0, 0.0)) * (flat1 * pool * in3 * 0.15);
            m.c = mix(m.c, mix(sint, mix(lo, liq, in4) * (0.88 + 0.24 * fine), in3), pool); m.r = mix(m.r, 0.050, pool); m.n = mix(m.n, vec3(rip.x, 0.0, rip.y) * 0.6, pool); gN = normalize(mix(gN, vec3(0.0, 1.0, 0.0), pool));
          }
        #endif
        #ifdef BAKE
          kind = mix(kind, 0.6, pool);
        #endif
      }
      #endif

      #if SF_TIER > 1
        { gN = normalize(mix(gN, bN, wall * max(rockW, dug) * mix(0.22, 0.85, dug)));      // (a natural slope keeps its gullies and ledges under the stone, in a trench the picture from above knows nothing of the wall)
          gLift = max(vBase.y - wp.y, 0.0); }
      #endif
      // cracks lie dark, edges catch the light of the sky; where the sun is out the rock round about lights them
      // in the shade the relief has to show by the sky alone: the brighter half of it stands over the sun, so faces that look there are lighter, and every crack counts for more
      float lit = smoothstep(-3.4, -0.75, wp.y + gLift - li.r) * max(dot(sN, uSun1Dir), 0.0), shady = (1.0 - smoothstep(0.02, 0.28, lit)) * (1.0 - pool), cav = clamp(1.0 + out1 * mix(0.34, 0.80, shady), mix(0.25, 0.16, shady), mix(1.22, 1.55, shady)) * (1.0 - 0.45 * smoothstep(0.1, 0.8, crack)); cav = mix(cav, 1.0, pool);
      #if STYLE == 1
        shady *= 0.35;      // snow is bright enough by itself, and light goes into it and comes out beside: small ridges blur where the sun only grazes them
        { float snow = (1.0 - rockW) * (1.0 - pool) * (1.0 - dug) * (1.0 - pad) * (1.0 - smoothstep(0.05, 0.4, crack)), level = smoothstep(0.075, 0.012, slope) * smoothstep(0.40, 0.62, macro(rotI(wp.xz, 9.0, 4.0)).b);
          // the ridges the wind cuts lie on open level ground, in fields. On a slope they would run down it like the grain of a plank: there the snow is soft, its low waves are the relief's (sf_geology.js)
          m.n *= mix(1.0, mix(0.07, 0.6, level), snow);
          gN = normalize(mix(gN, sN, 0.25 * snow)); B.a = mix(B.a, 1.0, snow * 0.5); }
      #endif
      gN = normalize(gN + vec3(W.r - A.r, 0.0, W.g - A.g) * (0.7 * shady)); vec3 N = normalize(gN + m.n * mix(0.35, 1.0, near) * (1.0 + 0.6 * shady)); cav *= mix(1.0, 0.42 + 0.98 * clamp(dot(N, normalize(vec3(uSun1Dir.x, 0.75, uSun1Dir.z))), 0.0, 1.0), shady * 0.85 * (1.0 - pad)) * (1.0 + 0.22 * shady); float ao = min(pow(max(li.b, 0.12), mix(0.80, 0.42, dug)) * mix(1.0, m.ao, 0.35 + 0.45 * near) * (1.0 + 0.75 * dug) * cav, 1.0);      // carved walls keep some sky light, or one sees only the haze before them
      // the relief's own shadow (uGeoB.a) goes in through the normal that decides whether a face sees the sun: shade() closes the sun between -0.05 and 0.12
      B.a *= ownSun * farSun; float sx = 1.0 - 2.0 * B.a, gd = dot(gN, uSun1Dir), sd2 = -0.05 + 0.17 * (0.5 - sin(asin(clamp(sx, -1.0, 1.0)) / 3.0)); vec3 sunN = gN + uSun1Dir * (min(gd, B.a > 0.98 ? 1.0 : sd2) - gd);

      #ifdef BAKE
        // two pictures: colour (its root) and how open the place is; slope, gloss, kind. The relief's own shadow goes in through the slope, turned from the sun as far as it takes of its light. Under
        // water nothing is hidden from the sky: there the fourth number says how deep it stands (exp(-0.24 depth), reckoned as below)
        if (wp.y < WATER_Y) {
          float wd = min(mix(WATER_Y - wp.y, WATER_Y - sh.r, smoothstep(0.4, 2.0, WATER_Y - wp.y)), mix(WATER_Y - shoreY, 9.0, smoothstep(0.02, 0.4, sh.b))); ao = 1.0;
          if (wd > 0.0) ao = exp(-0.24 * mix(wd, -log(max(stands, 0.012)) / 0.24, max(smoothstep(0.45, 0.9, WATER_Y - wp.y), smoothstep(0.30, 1.0, WATER_Y - shoreY) * (1.0 - smoothstep(0.02, 0.4, sh.b)))));
        }
        { float g = dot(N, uSun1Dir); if (g > 0.0) N = normalize(N + uSun1Dir * (g * B.a - g)); }
        gl_FragColor = vec4(sqrt(clamp(m.c, 0.0, 1.0)), ao); outB = vec4(N.xz * 0.5 + 0.5, clamp(m.r, 0.0, 1.0), kind);
      #else
      // ---- lava: the crust layer's cracks stay hot longest; cell-sized blocks of temperature suit the grid
      vec3 emis = vec3(0.0);
      // it glows at the height of what melted: one cell of a steep wall is two cells high, and its whole face would turn red
      if (heat > 0.012) heat *= 1.0 - smoothstep(3.0, 14.0, wp.y - texture(uDynTex, cellUv(wp)).a);
      if (heat > 0.012) {
        vec3 fl = vec3(uTime * 0.05, 0.0, uTime * 0.035) * heat; Mat cr = biMat(wp + fl, dx, dy, sN, 58.0 * KU, 5.0);
        if (dist < 240.0) { Mat c2 = biMat(wp, dx, dy, sN, 203.0 * KU, 5.0); float q = 1.0 - smoothstep(110.0, 240.0, dist); cr.h = mix(cr.h, clamp(cr.h * 0.66 + c2.h * 0.50, 0.0, 1.0), q); cr.n += c2.n * 0.7 * q; cr.c *= mix(1.0, 0.6 + c2.h * 0.7, q); }
        vec3 bc = floor(wp * 0.62 + 0.37); float block = hash12(mod(bc.xz, 1270.0) + bc.y * 17.0);
        float hot = heat * 0.90 + (block - 0.5) * 0.20 * smoothstep(0.02, 0.2, heat) - cr.h * (1.10 - 0.06 * heat);
        float k = smoothstep(0.02, 0.16, heat); m.c = mix(m.c, cr.c * 0.75, k); N = normalize(mix(N, gN + cr.n, k)); m.r = mix(m.r, 0.8, k);
        float t = clamp(hot * 1.75 + 0.10 * sin(uTime * 2.3 + wp.x * (90.0 * KW) + wp.z * (70.0 * KW)) * heat, 0.0, 1.0);
        emis = mix(uHot0, uHot1, smoothstep(0.10, 0.55, t)); emis = mix(emis, uHot2, smoothstep(0.60, 1.05, t));      // Earth: red, orange, white-yellow
        emis = emis * smoothstep(0.0, 0.20, t) + uHot0 * 0.13 * heat * k * max(1.25 - cr.h * 1.5, 0.0);
      }

      // gloss seen from afar is spread by the bumps the eye no longer resolves: a wide sheen, not a lost pin-point (uFarRough)
      float rr = clamp(m.r, 0.05, 1.0); rr = min(1.0, sqrt(rr * rr + uFarRough * (1.0 - near)));
      ao = mix(ao, 1.0, dive); vec3 Vs = V;
      #if STYLE == 4
        // a deck full of machines is no mirror: from far away one sees the sides of things, not a sheet that throws the sun back
        rr = mix(rr, 0.78, far * (1.0 - 0.3 * pad)); Vs = normalize(vec3(V.x, V.y + 0.55 * smoothstep(40.0, 400.0, dist), V.z));
      #endif
      vec3 col = shade(m.c, rr, METAL * (1.0 - far), N, sunN, Vs, vec3(wp.x, wp.y < WATER_Y ? WATER_Y : wp.y, wp.z), ao) + emis + lamps * (1.0 - smoothstep(0.02, 0.2, heat)) + m.c * uSunCol * (lit * (1.0 - dive) * 0.11 * (0.4 + 0.6 * ao)) + film;
      // snow and frost sparkle (uGlint, per planet): grains that catch the sun, each for a narrow range of eye directions
      if (uGlint > 0.0 && dist < 150.0) {
        vec2 gq = wp.xz * (18432.0 * KU) + 3.0 * wp.y, gi = mod(floor(gq), 18432.0); float gr = hash12(gi)     /* 9 grains a unit, the same in every wrap tile */, gd2 = length(fract(gq) - 0.5 - (vec2(hash12(gi + 17.0), hash12(gi + 41.0)) - 0.5) * 0.6);
        float flash = pow(max(1.0 - abs(fract(gr * 13.0 + dot(V, vec3(3.1, 1.7, 2.3)) * 2.2) - 0.5) * 2.0, 0.0), 9.0);
        col += uSunCol * (uGlint * 0.55 * flash * step(0.80, gr) * (1.0 - smoothstep(0.05, 0.16, gd2)) * (1.0 - smoothstep(50.0, 150.0, dist)) * (1.0 - dug) * (1.0 - pad)
          * smoothstep(-3.4, -0.75, wp.y - li.r) * max(gd, 0.0) * B.a * (1.0 - smoothstep(0.02, 0.2, heat)));
      }

      // ---- under water: light nets on the bottom, then absorption along the way down and up (red goes first)
      float wd = min(mix(WATER_Y - wp.y, WATER_Y - sh.r, smoothstep(0.4, 2.0, WATER_Y - wp.y)), mix(WATER_Y - shoreY, 9.0, smoothstep(0.02, 0.4, sh.b)));
      if (wd > 0.0) {
        // how dark it is counts where the eye's ray goes into the water, not where it meets the bed: a step in the bed hides a piece of it, and its rim was a straight cut in the colour
        float seen = max(1.0 - texture(uGeoB, cellUv(wp + V * (max(WATER_Y - wp.y, 0.0) / max(V.y, 0.06)))).r * 2.0, 0.0);
        wd = mix(wd, -log(max(seen, 0.012)) / 0.24, max(smoothstep(0.45, 0.9, WATER_Y - wp.y), smoothstep(0.30, 1.0, WATER_Y - shoreY) * (1.0 - smoothstep(0.02, 0.4, sh.b))));      // (uGeoB holds seaBed() down here)
        #if SF_TIER < 2      // (on ULTRA the waves themselves throw them: sf_water.js)
        float ca = min(lay(rotI(wp.xz, 150.0, 41.0) + uTime * 0.021, ${f1(L.water)}).r, lay(rotI(wp.xz, 121.0, -77.0) - uTime * 0.017, ${f1(L.water)}).g); col *= 0.80 + 3.2 * ca * exp(-wd * 0.55) * near;
        #endif
        float path = wd * (1.0 + 1.0 / max(V.y, 0.22)); vec3 T = exp(-path * vec3(0.52, 0.135, 0.105));
        vec3 body = mix(uShallow, uDeep, 1.0 - exp(-wd * 0.24)) * (uWaterSky + uWaterSun); col = col * T + body * (1.0 - T);      // lit by the world's own sky and sun: dark at night
      }
      #ifdef DBG
        col = DBG;
      #endif
      gl_FragColor = vec4(applyAtmosphereFog(col, wp), 1.0);
      #endif
    }`;

  // the grid of the near mesh: rings of n x n steps, each twice as coarse as the one inside it
  SF.nearGrid = function (step, rings, n) {
    const P = [], I = [], h = n / 2;
    for (let r = 0; r < rings; r++) {
      const s = step * 2 ** r, at = P.length / 3, id = new Int32Array((n + 1) * (n + 1)).fill(-1), q = n / 4, hole = (i, j) => r && i >= q && i < n - q && j >= q && j < n - q; let c = 0;
      const v = (i, j) => { const k = j * (n + 1) + i; if (id[k] < 0) { id[k] = at + c++; P.push((i - h) * s, (j - h) * s, s); } return id[k]; };
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!hole(i, j)) { const p = v(i, j), a = v(i + 1, j), b = v(i, j + 1), d = v(i + 1, j + 1); I.push(p, b, d, p, d, a); }      // split like the cells
    }
    return { pos: new Float32Array(P), idx: new Uint32Array(I), R: h * step * 2 ** (rings - 1), top: step * 2 ** (rings - 1), half: h };
  };
})(typeof window !== 'undefined' ? window : globalThis);
