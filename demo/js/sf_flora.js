// sf_flora.js — where plants and stones stand, and how they are drawn on every level (sf_scatter.js owns it).
//   places    once a map the relief's answer (uGeoB: what grows, rubble, bare rock, and how far the ground lies under the simulation's) comes back
//             from the graphics card, 1024 x 1024. From it every square of 32 x 32 units gets its lists on first sight: woods that close their crowns in
//             the middle, bushes at the edge, single ones, a floor under the trees, low things in the open, reeds at the shore, stones at the foot of
//             the cliffs, sinter at springs. Whole-number hashes of the place, so a square looks the same whenever it is made (C37). Digging clears its square
//   map trees the trees that are objects of the map (they can be hit) stand where sf_objects.js has them, drawn from the same species inside their
//             collision boxes
//   levels    near: branches and leaves; middle: fewer, larger cards; far: one card with 16 baked views (ULTRA 32). Which of them a plant shows depends on
//             its distance alone, one fades into the next by a pattern of dots that fit into each other, nothing jumps. Near ones go on lists made for
//             the view; everything else is drawn from one list of the whole world that is sent once (keep()), the vertex shader throws away who is out of sight
//   shadows   every plant throws its own far picture from the side of the sun (SHADE_VS), ULTRA three behind each other, so a crown shades itself in spots
//   light     LOW, and HIGH from the second level on, work it out at the corners (LIT); near leaves and all of ULTRA for every point
//   wind      the wind bends stems and lets leaves flutter; ships that pass low and explosions push them away (uBow, filled here every frame)
//   ladder    when a picture takes too long, fewer plants stand less far (uSlim, sf_ladder.js)
// Look only: nothing here can be hit or touches the simulation (C29); Math.random is not used, SF.rng never. invented.
(function (root) {
  'use strict';
  const SF = root.SF, P = SF.PLANTS, TS = 32, NT = 64, F = 1024, WORLD = 2048;      // side of a square, squares round the world, texels of the field
  const SLACK = 2.5;                              // so many units the eye may go before the lists are made anew
  // how far each level of a kind shows (units): near, middle, far picture, shadow (plants: of their pictures, SHADE_VS; stones and machines: of their bodies). By quality (0 LOW, 1 HIGH, 2 ULTRA)
  // LOW (0) draws them as pictures, and as a few large cards right in front of the ship: hardly any triangles, where its old bushes took two million
  const REACH = [
    { tree: [0, 30, 330, 200], bush: [0, 24, 240, 110], low: [0, 0, 0, 0], floor: [0, 0, 0, 0], shore: [0, 0, 0, 0], stone: [0, 90, 0, 0], solid: [0, 110, 0, 0], deck: [0, 150, 0, 0], map: [0, 110, 1900, 430] },
    { tree: [15, 62, 470, 330], bush: [13, 48, 330, 180], low: [46, 0, 0, 0], floor: [0, 0, 0, 0], shore: [80, 0, 0, 0], stone: [20, 120, 0, 46], solid: [26, 190, 0, 90], deck: [40, 230, 0, 80], map: [64, 210, 1900, 430] },
    { tree: [66, 180, 1450, 800], bush: [54, 140, 760, 420], low: [120, 0, 0, 0], floor: [45, 130, 0, 0], shore: [170, 0, 0, 0], stone: [46, 240, 0, 130], solid: [80, 420, 0, 240], deck: [90, 520, 0, 170], map: [150, 480, 1900, 1100] }];
  // side of the square one tree at most stands in (units), how many plants the list of the whole world has room for
  const CLOSE = [3.2, 2.67, 2], ROOM = [90000, 140000, 330000];

  // ---- shaders. Instances: iA = place (0..2048 in x and z, any copy of the world), size; iB = turn (cos, sin), tint 0..1, kind
  const HEAD_VS = SF.GLSL_CELL + /* glsl */`
    #ifdef SHADE
      uniform vec3 uEye;      // the shadow maps are drawn by the sun's camera: which copy of the world, how high the ground, how far away is asked of the eye's
      #define EYE uEye
    #else
      #define EYE cameraPosition
    #endif
    attribute vec4 iA, iB; uniform vec4 uBow[8], uWindV, uFade;      // uBow: x, z, reach, strength; uWindV: direction, strength, how fast the gusts run; uFade: comes in from .. to, goes out from .. to (units)
    uniform sampler2D uMacro, uGeoB; uniform highp sampler2D uGeoA;
    #ifndef LIT
      uniform float uTime; uniform sampler2D uShoreTex;      // (GLSL_COMMON brings them along)
    #endif
    #if SF_TIER > 1
      // from 70 to 190 units away the ground takes on its whole relief, gullies and ledges stand out of the slopes (sf_ground.js, the end of NEAR_VS: the same numbers from the same pictures).
      // How much higher it lies there than the land near the ship: what grows and lies on it goes up with it, or far trees stood up to their crowns in the hills
      uniform vec2 uPatchC; uniform float uPatchR; uniform vec3 uNearK;${SF.GLSL_RAISE}
      float raised(vec3 p) {
        vec2 e = abs(p.xz - uPatchC), d = abs(p.xz - EYE.xz); float w = uPatchR > 0.0 ? smoothstep(70.0, 190.0, distance(p, EYE)) * (1.0 - smoothstep(0.86, 0.98, max(e.x, e.y) / uPatchR)) : 0.0; if (w <= 0.0) return 0.0;
        vec2 cp = vec2(-p.x, p.z) / 8.0, uv = (cp + 0.5) / 256.0, i = floor(cp), f = cp - i; ivec2 c = ivec2(i); vec4 sh = textureLod(uShoreTex, uv, 0.0), qa = cellAt(c), qb = cellAt(c + ivec2(1, 0)), qd = cellAt(c + ivec2(0, 1)), qe = cellAt(c + ivec2(1, 1));
        vec4 y = vec4(cellY(qa), cellY(qb), cellY(qd), cellY(qe)), g = vec4(qa.a, qb.a, qd.a, qe.a) * 255.0 * step(0.5, abs(vec4(qa.b, qb.b, qd.b, qe.b) * 40.0 - 3.0)); bool lo = f.x + f.y <= 1.0;
        float Y = lo ? y.x + (y.y - y.x) * f.x + (y.z - y.x) * f.y : y.w + (y.z - y.w) * (1.0 - f.x) + (y.y - y.w) * (1.0 - f.y), dug = lo ? g.x + (g.y - g.x) * f.x + (g.z - g.x) * f.y : g.w + (g.z - g.w) * (1.0 - f.x) + (g.y - g.w) * (1.0 - f.y);
        float s = clamp(exp2(ceil(log2(max(max(d.x, d.y), 1.0) / uNearK.x))), 0.25, uNearK.y), k = smoothstep(0.60, 0.84, max(d.x, d.y) / (s * uNearK.x)) * step(s + 0.01, uNearK.y); vec4 a = textureLod(uGeoA, uv, max(0.0, log2(s / uNearK.z) + k)); Y += min(a.a, 0.0);      // (the ring of the mesh it stands on: how fine the relief is there)
        return (sh.r + drawnRelief(uGeoA, uv, max(0.0, log2(s / uNearK.z) + k), deeper(length(p.xz - EYE.xz))) - Y) * w * smoothstep(0.8, 5.0, Y) * (1.0 - smoothstep(0.02, 0.6, dug)) * (1.0 - smoothstep(0.02, 0.25, sh.b));
      }
    #else
      float raised(vec3 p) { return 0.0; }
    #endif
    // when a picture takes too long plants give way (sf_ladder.js): x: everything counts as so many times as far away, y: so many of them are left. The others sink into the ground
    uniform vec2 uSlim; float stays(float r) { return clamp((uSlim.y * 1.08 - fract(r * 7.77)) * 12.5, 0.0, 1.0); }
    vec3 nearCopy() { vec3 p = iA.xyz; p.xz += floor((EYE.xz - p.xz) / 2048.0 + 0.5) * 2048.0; return p; }
    vec3 herePos() { vec3 p = nearCopy(); p.y += raised(p); return p; }
    vec2 fadeOf(vec3 p, vec4 f) { float d = distance(p, EYE) * uSlim.x; return vec2(smoothstep(f.x, f.y, d), 1.0 - smoothstep(f.z, f.w, d)); }      // how much of it has come in, how much has not yet gone
    // the wind over the land: gusts that travel, and what pushes a plant away. h: height over the foot, b: how far it gives
    vec2 bend(vec2 xz, float h, float b, float ph) {
      vec2 w = uWindV.xy; float g = textureLod(uMacro, (xz * 7.0 - floor(w * 64.0 + 0.5) / 64.0 * uTime * uWindV.w) / 2048.0, 0.0).r, g2 = sin(uTime * 1.9 + ph * 6.28 + dot(xz, vec2(0.21, 0.17))); vec2 o = w * (uWindV.z * (smoothstep(0.32, 0.72, g) * 1.3 + 0.10 * g2)) * b;
      for (int i = 0; i < 8; i++) { vec4 q = uBow[i]; if (q.w == 0.0) continue; vec2 d = xz - q.xy; d -= floor(d / 2048.0 + 0.5) * 2048.0; float l = length(d); if (l < q.z) { float k = 1.0 - l / q.z; o += d / max(l, 0.3) * (q.w * k * k * b * (1.0 + 0.35 * sin(uTime * 17.0 + ph * 6.28 + l))); } }
      float m = length(o); return m > 0.9 ? o * (0.9 / m) : o;
    }`;
  // LIT: the light is worked out at the corners of a leaf, a stone or a picture and not for every point of it. LOW does so everywhere, HIGH from the second level on. A pixel then has two to
  // four looks at pictures to do instead of twenty. (GLSL_COMMON stands before it, in the vertex shader)
  const LIT_VS = /* glsl */`
    #ifdef LIT
      varying vec4 vAir;      // what the air before it adds, how much of its own colour is left
      vec4 airHere(vec3 p) { vec3 a = applyAtmosphereFog(vec3(0.0), p); return vec4(a, applyAtmosphereFog(vec3(1.0), p).g - a.g); }
      // the sun over the land, under the clouds, and one look into the wide shadow map
      float sunHere(vec3 p) {
        if (uShadowsEnabled == 0) return 1.0; float v = landSun(p); if (v < 0.01) return v; vec3 q = (uShadowVP1 * vec4(p, 1.0)).xyz * 0.5 + 0.5; vec2 e = abs(q.xy - 0.5);
        return max(e.x, e.y) < 0.48 && q.z < 0.999 ? v * (0.22 + 0.78 * texture(uShadowMap, vec3(uShadowR1.xy + q.xy * uShadowR1.zw, q.z - 0.0006))) : v;      // (leaves let some light through: a tree in the shade of another is dark, not black)
      }
    #endif`;
  const PLANT_VS = HEAD_VS + LIT_VS + /* glsl */`
    #ifdef LIT
      varying vec3 vLit, vThru; uniform vec4 uKind; varying float vSnow; uniform float uThin;      // uThin: how much light goes through a leaf (needles: half as much)
    #endif
    attribute vec4 aP; uniform float uStiff, uTall; varying vec3 vWorldPos, vN; varying vec2 vUv; varying vec4 vX; varying vec3 vF;
    void main() {      // (vX.y: 1 = a leaf, up to 1.5 in a gust: it turns up its light side, and one sees the wind run over the wood. vF.x: what brushes against the lens dissolves)
      vec3 b = herePos(), p = position; float s = iA.w * stays(iB.z); vec2 f = fadeOf(b, uFade); p.xz = vec2(p.x * iB.x + p.z * iB.y, p.z * iB.x - p.x * iB.y); vN = vec3(normal.x * iB.x + normal.z * iB.y, normal.y, normal.z * iB.x - normal.x * iB.y);
      vec2 o = bend(b.xz, p.y, aP.z * uStiff, aP.y) * uTall; p.xz += o; p.y -= dot(o, o) / max(uTall, 0.1) * 0.45;
      p += vN * (aP.w * min(uStiff, 0.4) * 0.030 * sqrt(uTall) * sin(uTime * (6.0 + 3.0 * aP.y) + aP.y * 43.0) * (0.4 + uWindV.z * 2.0));
      vUv = uv; vX = vec4(aP.x, aP.w * (1.0 + 0.5 * smoothstep(0.07, 0.22, length(o) / (uTall * max(aP.z * uStiff, 0.05)))), p.y * s, iB.z); vWorldPos = b + p * s; vF = vec3(f.x * smoothstep(0.4, 2.6, distance(vWorldPos, cameraPosition)), f.y, textureLod(uGeoB, (vec2(-b.x, b.z) / 8.0 + 0.5) / 256.0, 1.0).a); gl_Position = f.x * f.y <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
      #ifdef LIT      // (leafLight() below, and snowOn(), for a corner)
        vec3 N = normalize(vN), V = normalize(cameraPosition - vWorldPos); float nl = dot(N, uSun1Dir), ao = aP.x * mix(0.55, 1.0, smoothstep(0.0, 0.35, vX.z)) * (0.55 + 0.45 * textureLod(uLightTex, cellUv(b), 0.0).b), sun = sunHere(vWorldPos + uSun1Dir * 0.5) * vF.z;
        vLit = uSunCol * (sun * max(0.0, (nl + 0.30) / 1.30) * mix(0.45, 1.0, ao)) + uSun2Col * (max(dot(N, uSun2Dir), 0.0) * ao * (0.3 + 0.7 * sun)) + ambient(normalize(N + vec3(0.0, 0.45, 0.0))) * (1.0 + vec3(0.85, 0.95, 0.45) * (aP.w * uThin)) * (0.30 + 0.70 * ao) + pointLights(vWorldPos, N) + lavaLight(vWorldPos, N);
        vThru = uSunCol * vec3(1.35, 1.40, 0.70) * (sun * aP.w * uThin * 0.75 * ao * (max(0.0, 0.35 - nl * 0.5) * 0.45 + pow(max(dot(-V, uSun1Dir), 0.0), 3.0) * 1.1)); vAir = airHere(vWorldPos);
        vSnow = uKind.y * 0.62 * max(smoothstep(0.25, 0.65, N.y * 0.6 + aP.x * 0.55), 0.50 * smoothstep(24.0, 150.0, distance(vWorldPos, cameraPosition)));
      #endif
    }`;
  // the light on leaves: soft round the edge of the shade, bright where the sun comes through. sun: the relief's own shade over the place
  const LEAF_LIGHT = /* glsl */`
    #ifndef SKY_THRU
      #define SKY_THRU 1.0      // a leaf lets as much of the sky's light through as it throws back: without that a tree in the shade of a hill was a black hole in the meadow
    #endif
    vec3 leafLight(vec3 alb, vec3 N, vec3 V, vec3 wp, float ao, float thru, float gloss, float sun) {
      #if SF_TIER > 1
        gloss = mix(gloss, max(gloss, 0.62), uWet); alb *= 1.0 - 0.22 * uWet;      // leaves in the rain shine
      #endif
      vec2 vis = sunVis(wp, vec3(0.0, 1.0, 0.0)); vis.x *= sun; vec4 li = texture(uLightTex, cellUv(wp)); float nl = dot(N, uSun1Dir), w = max(0.0, (nl + 0.30) / 1.30), bk = pow(max(dot(-V, uSun1Dir), 0.0), 3.0); ao *= 0.55 + 0.45 * li.b;
      vec3 c = uSunCol * vis.x * (alb * (w * mix(0.45, 1.0, ao)) + alb * vec3(1.35, 1.40, 0.70) * (thru * ao * (max(0.0, 0.35 - nl * 0.5) * 0.45 + bk * 1.1))); float in1 = 0.30 + 0.70 * ao; vec3 Na = normalize(N + vec3(0.0, 0.45, 0.0));      // (the sky's light goes from leaf to leaf into the crown: its inside is dark, never black)
      c += alb * uSun2Col * vis.y * max(dot(N, uSun2Dir), 0.0) * ao;
      #if SF_TIER > 1
        vec4 gi = bounce(wp); c += alb * (ambient(Na) * (1.0 + vec3(1.10, 1.25, 0.60) * (min(thru, 1.0) * SKY_THRU)) * in1 * mix(1.0, gi.a, 0.35) + gi.rgb * 0.8);
      #else
        c += alb * ambient(Na) * (1.0 + vec3(1.10, 1.25, 0.60) * (min(thru, 1.0) * SKY_THRU)) * in1;
      #endif
      vec3 H = normalize(uSun1Dir + V); float nv = max(dot(N, V), 0.05); c += uSunCol * vis.x * w * min(ggx(max(dot(N, H), 0.0), mix(0.30, 0.03, gloss)), 12.0) * mix(0.010, 0.05, gloss); if (gloss > 0.3) c += envPart(vec3(0.04), 0.2, nv) * envRefl(reflect(-V, N), 0.2) * gloss * ao;
      return c + alb * (pointLights(wp, N) + lavaLight(wp, N));
    }`;
  // two levels stand in for each other by a pattern of dots: what one leaves out the other draws
  // snow on a tree: near by it lies on what looks up; from afar, where a branch is less than a pixel, the whole tree is a mixture of snow and needles, or it stood there like a black peg
  const SNOW = /* glsl */`
    float snowOn(float much, float up, float open, vec3 p) { float k = smoothstep(24.0, 150.0, distance(p, uCamPos)); return much * mix(0.90, 0.56, k) * max(smoothstep(mix(0.25, -0.05, k), mix(0.65, 0.45, k), up * 0.6 + open * 0.55), 0.50 * k); }`;      // (never all white: on snow one would see its shadow and no tree)
  const DOTS = /* glsl */`
    #if SF_TIER > 0
      #define CUT 0.10
    #else
      #define CUT 0.5      // LOW has no samples to spread an edge over
    #endif
    bool gone(vec2 f) {
      if (f.x > 0.999 && f.y > 0.999) return false; vec2 q = gl_FragCoord.xy;
      #if SF_TIER > 1
        q += 5.588238 * uShadowE.w;
      #endif
      float d = fract(52.9829189 * fract(dot(q, vec2(0.06711056, 0.00583715)))); return d >= f.y || d < 1.0 - f.x;
    }`;
  const PLANT_FS = LEAF_LIGHT + SNOW + DOTS + /* glsl */`
    varying vec3 vWorldPos, vN, vF; varying vec2 vUv; varying vec4 vX; uniform sampler2D uLeafC, uLeafN; uniform vec3 uTint, uTint2; uniform vec4 uKind;      // uKind: gloss, snow, how pale the bark is, moss on it
    void main() {
      vec4 t = texture(uLeafC, vUv); float a = t.a; vec3 wp = vWorldPos, V = uCamPos - wp, dx = dFdx(wp), dy = dFdy(wp); float dist = length(V); V /= dist;
      if (vX.y > 0.5) a = clamp((a - 0.40) / max(fwidth(a), 0.08) + 0.5, 0.0, 1.0) * smoothstep(0.02, 0.22, abs(dot(normalize(cross(dx, dy)), V))); else a = 1.0; if (a < CUT || gone(vF.xy)) discard;      // (a twig seen along its card would be a blade)
      vec4 n4 = texture(uLeafN, vUv); vec2 nt = n4.xy / max(t.a, 0.05) * 2.0 - 1.0; vec2 ux = dFdx(vUv), uy = dFdy(vUv); vec3 T = dx * uy.y - dy * ux.y, B = dy * ux.x - dx * uy.x; float k = 1.0 / max(sqrt(max(dot(T, T), dot(B, B))), 1e-6); vec3 N = normalize(normalize(vN) + (T * nt.x + B * nt.y) * k * mix(0.75, 0.30, smoothstep(20.0, 120.0, dist)) * min(vX.y, 1.0) + max(1.0 - vX.y, 0.0) * (T * nt.x) * k * 0.5);
      vec3 alb = toLin(t.rgb / max(t.a, 0.05)); if (vX.y > 0.5) { alb *= mix(uTint, uTint2, vX.w) * (0.66 + 0.40 * (vX.y - 1.0)); alb = mix(vec3(dot(alb, vec3(0.30, 0.59, 0.11))), alb, 0.86); }
      else { float lum = dot(alb, vec3(0.30, 0.59, 0.11)); alb = mix(alb, vec3(0.50, 0.485, 0.45) * (0.16 + 0.84 * smoothstep(0.020, 0.060, lum)), uKind.z * 0.85); alb = mix(alb, vec3(0.050, 0.082, 0.020) * (0.55 + 9.0 * lum), uKind.w * smoothstep(0.25, 0.85, N.y * 0.55 + 0.75 * (1.0 - smoothstep(0.0, 1.1, vX.z)) + (lum - 0.05) * 3.0)); }      // (the bark of a birch is white with black scars; moss lies on what looks up and round the foot)
      alb *= 0.82 + 0.36 * fract(vX.w * 7.31);
      vec3 Ng = normalize(cross(dx, dy)); Ng *= sign(Ng.y); float sn = snowOn(uKind.y, mix(N.y, Ng.y * smoothstep(-0.15, 0.25, dot(Ng, V)) * 1.25, 0.65), vX.x, wp) * (0.55 + 0.45 * step(0.5, vX.y + smoothstep(0.35, 0.8, Ng.y))); alb = mix(alb, vec3(0.62, 0.68, 0.76), sn);      // (it lies on the upper side of a bough, from below one sees the needles)
      gl_FragColor = vec4(applyAtmosphereFog(leafLight(alb, N, V, wp, vX.x * mix(0.55, 1.0, smoothstep(0.0, 0.35, vX.z)), min(vX.y, 1.0) * n4.z / max(t.a, 0.05) * (1.0 - sn), uKind.x, vF.z), wp), RESTLESS(a, wp));
    }`;
  // LOW: a few large cards with the light of their corners
  const PLANT_LIT_FS = DOTS + /* glsl */`
    varying vec2 vUv; varying vec4 vX, vAir; varying vec3 vF, vLit, vThru; varying float vSnow; uniform sampler2D uLeafC; uniform vec3 uTint, uTint2; uniform vec4 uKind;
    void main() {
      vec4 t = texture(uLeafC, vUv); float a = vX.y > 0.5 ? clamp((t.a - 0.40) / max(fwidth(t.a), 0.08) + 0.5, 0.0, 1.0) : 1.0; if (a < CUT || gone(vF.xy)) discard; vec3 c = t.rgb / max(t.a, 0.05), alb = c * c * (0.7 + 0.3 * c);      // (near enough to the power of 2.2)
      if (vX.y > 0.5) { alb *= mix(uTint, uTint2, vX.w) * (0.66 + 0.40 * (vX.y - 1.0)); alb = mix(vec3(dot(alb, vec3(0.30, 0.59, 0.11))), alb, 0.86); } else alb = mix(alb, vec3(0.50, 0.485, 0.45) * (0.16 + 0.84 * smoothstep(0.020, 0.060, alb.g)), uKind.z * 0.85); alb = mix(alb * (0.82 + 0.36 * fract(vX.w * 7.31)), vec3(0.62, 0.68, 0.76), vSnow);
      gl_FragColor = vec4(alb * (vLit + vThru * (1.0 - vSnow)) * vAir.a + vAir.rgb, a);
    }`;
  // the far picture: a card toward the camera. uKinds: a row for each kind: radius of its picture, height of its middle, row in the atlas, how far it gives · where it comes and goes · two tints
  // with gloss and snow · how wide the picture is (share of its radius: a slim tree needs no square), how far its shadow is drawn from .. to
  // All plants of the world that have a picture stand in one list that is sent once (Flora.keep); who is out of reach or out of sight is thrown away here, before anything is worked out.
  // position.z: 1, 2 = the next copy of the world to the west or east, to the north or south, for whoever sees farther than half a world (ULTRA)
  const FAR_VS = HEAD_VS + LIT_VS + /* glsl */`
    uniform highp sampler2D uKinds; uniform float uRows, uViews; varying vec3 vTint, vF; varying vec4 vUv, vX, vK;
    #ifdef LIT
      varying vec3 vSunC, vDir, vLamp;
    #else
      varying vec3 vWorldPos; varying vec2 vTurn;
    #endif
    void main() {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vec3 b = nearCopy(); int v = int(iB.w + 0.5); if (position.z > 0.5) { vec2 w = position.z < 1.5 ? vec2(1.0, 0.0) : vec2(0.0, 1.0); b.xz -= (step(cameraPosition.xz, b.xz) * 2.0 - 1.0) * 2048.0 * w; }
      float s = iA.w * stays(iB.z); vec4 q = texelFetch(uKinds, ivec2(0, v), 0); vec2 f = fadeOf(b, texelFetch(uKinds, ivec2(1, v), 0)); if (f.x * f.y <= 0.0 || q.x * s == 0.0) return; b.y += raised(b); vec3 c = b + vec3(0.0, q.y * s, 0.0);
      vec4 m = projectionMatrix * viewMatrix * vec4(c, 1.0); if (m.w < -q.x || max(abs(m.x) - projectionMatrix[0][0] * q.x * 1.3, abs(m.y) - projectionMatrix[1][1] * q.x * 1.3) > m.w) return;
      vec4 tA = texelFetch(uKinds, ivec2(2, v), 0), tB = texelFetch(uKinds, ivec2(3, v), 0); vec3 D = normalize(cameraPosition - c), R = normalize(vec3(D.z, 0.0, -D.x)), Up = cross(D, R);
      vec2 e = position.xy * vec2(texelFetch(uKinds, ivec2(4, v), 0).x, 1.0); vec3 p = R * (e.x * q.x * s) + Up * (e.y * q.x * s); vec2 o = bend(b.xz, 1.0, q.w * max(0.0, 0.5 + 0.5 * e.y), iB.z) * q.y * 2.0; p.xz += o * s;
      vec2 l = vec2(D.x * iB.x - D.z * iB.y, D.x * iB.y + D.z * iB.x); float th = atan(l.y, l.x) / 6.2831853 * uViews, k0 = floor(th), w = th - k0, el = D.y > 0.40 ? 1.0 : 0.0; vec2 cell = vec2(1.0 / uViews, 1.0 / uRows), u = vec2(e.x * 0.48 + 0.5, e.y * 0.48 + 0.5); float row = q.z * 2.0 + el;
      vUv = vec4((vec2(mod(k0, uViews), row) + u) * cell, (vec2(mod(k0 + 1.0, uViews), row) + u) * cell); vX = vec4(w, iB.z, u.y, 0.0); vF = vec3(f, textureLod(uGeoB, (vec2(-b.x, b.z) / 8.0 + 0.5) / 256.0, 2.0).a); vTint = mix(tA.rgb, tB.rgb, iB.z) * ((0.82 + 0.36 * fract(iB.z * 7.31)) * (1.0 + 0.30 * smoothstep(0.07, 0.22, length(o) / (q.y * 2.0 * max(q.w, 0.05) * max(0.05, 0.5 + 0.5 * e.y))))); vK = vec4(tA.a, tB.a, 0.0, 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(c + p, 1.0);
      #ifdef LIT      // the sun as the plant sees it, turned with it; the lamps and the second sun round it. (The look for the sun starts in front of the crown, or it stood in its own shade)
        vec4 li = textureLod(uLightTex, cellUv(b), 0.0); float sun = sunHere(c + p * 0.8 + uSun1Dir * (q.x * s * 0.9)) * vF.z; vSunC = uSunCol * sun; vDir = vec3(iB.x * uSun1Dir.x - iB.y * uSun1Dir.z, uSun1Dir.y, iB.y * uSun1Dir.x + iB.x * uSun1Dir.z); vK.zw = vec2(0.35 + 0.65 * li.b, smoothstep(24.0, 150.0, distance(c, cameraPosition)));
        vX.w = pow(max(dot(-D, uSun1Dir), 0.0), 3.0); vLamp = pointLights(c, vec3(0.0, 1.0, 0.0)) + lavaLight(c, vec3(0.0, 1.0, 0.0)) + uSun2Col * (0.25 * (0.3 + 0.7 * sun)); vAir = airHere(c + p);
      #else
        vTurn = iB.xy; vWorldPos = c + p; vX.w = q.x * s * texelFetch(uKinds, ivec2(4, v), 0).x;
      #endif
    }`;
  // the shadow of a plant: its picture from the side of the sun, on a card that faces the sun. ULTRA hangs three of them behind each other: the first lets half of the light through, the last none.
  // So a crown shades itself from front to back, the wood its floor, in spots
  const SHADE_VS = '#define SHADE\n' + HEAD_VS + /* glsl */`
    uniform highp sampler2D uKinds; uniform float uRows, uViews; uniform vec3 uSun1Dir; varying vec2 vUv; flat varying float vThin;
    void main() {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vec3 b = nearCopy(), D = uSun1Dir; int v = int(iB.w + 0.5); float s = iA.w * stays(iB.z); vec4 q = texelFetch(uKinds, ivec2(0, v), 0), w = texelFetch(uKinds, ivec2(4, v), 0); float d = distance(b, EYE) * uSlim.x; if (d > w.z || q.x * s == 0.0) return;
      vec3 c = b + vec3(0.0, q.y * s, 0.0), R = normalize(vec3(D.z, 0.0, -D.x)), Up = cross(D, R); vec4 m = projectionMatrix * viewMatrix * vec4(c, 1.0); if (max(abs(m.x), abs(m.y)) > 1.0 + (q.x + 4.0) * projectionMatrix[0][0]) return; c.y += raised(b);
      float el = D.y > 0.40 ? 1.0 : 0.0, k = sqrt(1.0 - D.y * D.y) / (el > 0.5 ? 0.752 : 0.990), z = position.z; vec2 e = position.xy * vec2(w.x, 1.0); vec3 p = R * (e.x * q.x * s) + Up * (e.y * q.x * s * k) + D * (z * 0.42 * q.x * w.x * s); vec2 o = bend(b.xz, 1.0, q.w * max(0.0, 0.5 + 0.5 * e.y), iB.z) * q.y * 2.0; p.xz += o * s;
      vec2 l = vec2(D.x * iB.x - D.z * iB.y, D.x * iB.y + D.z * iB.x), cell = vec2(1.0 / uViews, 1.0 / uRows); vUv = (vec2(mod(floor(atan(l.y, l.x) / 6.2831853 * uViews + 0.5), uViews), q.z * 2.0 + el) + vec2(e.x * 0.48 + 0.5, e.y * 0.48 + 0.5)) * cell; vThin = (z > 0.5 ? 0.42 : z > -0.5 ? 0.78 : 1.0) * (1.0 - smoothstep(w.y, w.z, d)); gl_Position = projectionMatrix * viewMatrix * vec4(c + p, 1.0);
    }`;
  const SHADE_FS = /* glsl */`
    varying vec2 vUv; flat varying float vThin; uniform sampler2D uImpC;
    void main() {
      float a = texture(uImpC, vUv).a;
      #if SF_TIER > 1
        vec2 q = floor(vUv * vec2(textureSize(uImpC, 0)) * 0.5); if (a * vThin < 0.25 + 0.5 * fract(52.9829189 * fract(dot(q, vec2(0.06711056, 0.00583715))))) discard;      // (holes in the picture, not on the map: they stay where they are when the map moves)
      #else
        if (a * vThin < 0.42) discard;
      #endif
      gl_FragColor = vec4(1.0);
    }`;
  const FAR_LIT_FS = DOTS + /* glsl */`
    varying vec3 vTint, vF, vSunC, vDir, vLamp; varying vec4 vUv, vX, vK, vAir; uniform sampler2D uImpC, uImpN; uniform vec3 uAmbUp, uAmbDn;
    void main() {
      float w = smoothstep(0.2, 0.8, vX.x); vec4 t = mix(texture(uImpC, vUv.xy), texture(uImpC, vUv.zw), w); float a = clamp((t.a - 0.30) / max(fwidth(t.a), 0.12) + 0.5, 0.0, 1.0); if (a < CUT || gone(vF.xy)) discard;
      vec4 n = mix(texture(uImpN, vUv.xy), texture(uImpN, vUv.zw), w) / max(t.a, 0.05); vec3 N = normalize(n.xyz * 2.0 - 1.0), c = t.rgb / max(t.a, 0.05), alb = c * c * (0.7 + 0.3 * c); alb = mix(alb, mix(vec3(dot(alb, vec3(0.30, 0.59, 0.11))), alb, 0.86) * vTint * 0.66, smoothstep(-0.06, 0.03, c.g - c.r));
      float sn = vK.y * mix(0.90, 0.56, vK.w) * max(smoothstep(mix(0.25, -0.05, vK.w), mix(0.65, 0.45, vK.w), N.y * 0.6 + n.a * 0.55), 0.50 * vK.w), ao = mix(n.a, max(n.a, 0.80), sn) * vK.z, nl = dot(N, vDir); alb = mix(alb, vec3(0.62, 0.68, 0.76), sn);
      vec3 light = vSunC * (max(0.0, (nl + 0.30) / 1.30) * mix(0.45, 1.0, ao) + vec3(1.35, 1.40, 0.70) * (0.7 * (1.0 - sn) * ao * (max(0.0, 0.35 - nl * 0.5) * 0.45 + vX.w * 1.1))) + mix(uAmbDn, uAmbUp, min(1.0, N.y * 0.5 + 0.68)) * (1.0 + vec3(0.80, 0.90, 0.42) * (1.0 - sn)) * (0.30 + 0.70 * ao) + vLamp; gl_FragColor = vec4(alb * light * vAir.a + vAir.rgb, a);
    }`;
  const FAR_FS = LEAF_LIGHT + SNOW + DOTS + /* glsl */`
    varying vec3 vWorldPos, vTint, vF; varying vec4 vUv, vX; varying vec2 vTurn; varying vec4 vK; uniform sampler2D uImpC, uImpN;
    void main() {
      float w = smoothstep(0.2, 0.8, vX.x); vec4 t = mix(texture(uImpC, vUv.xy), texture(uImpC, vUv.zw), w); float a = t.a; a = clamp((a - 0.30) / max(fwidth(a), 0.12) + 0.5, 0.0, 1.0); if (a < CUT || gone(vF.xy)) discard;
      vec4 n = mix(texture(uImpN, vUv.xy), texture(uImpN, vUv.zw), w) / max(t.a, 0.05); vec3 N = n.xyz * 2.0 - 1.0; N = normalize(vec3(N.x * vTurn.x + N.z * vTurn.y, N.y, N.z * vTurn.x - N.x * vTurn.y));
      vec3 wp = vWorldPos, V = normalize(uCamPos - wp), c0 = t.rgb / max(t.a, 0.05), alb = toLin(c0); float leaf = smoothstep(-0.06, 0.03, c0.g - c0.r); alb = mix(alb, mix(vec3(dot(alb, vec3(0.30, 0.59, 0.11))), alb, 0.86) * vTint * 0.66, leaf); float sn = snowOn(vK.y, N.y, n.a, wp); n.a = mix(n.a, max(n.a, 0.80), sn); alb = mix(alb, vec3(0.62, 0.68, 0.76), sn);
      gl_FragColor = vec4(applyAtmosphereFog(leafLight(alb, N, V, wp + V * (max(dot(N, V), 0.0) * vX.w * 0.75), n.a, 0.7 * (1.0 - sn), vK.x, vF.z), wp), RESTLESS(a, wp));      // (a crown is round: its light is asked for where the leaf really is, not on the flat card)
    }`;
  // stones take the colour of the beds of rock above them; moss, snow or crust lies on top, earth at the foot
  const STONE_VS = SF.BEDWARP + HEAD_VS + LIT_VS + /* glsl */`
    attribute vec4 aP; uniform sampler2D uBeds; uniform vec4 uKind; varying vec3 vN, vF, vBed, vP; varying vec4 vX; flat varying float vDug;
    #ifdef LIT
      varying vec4 vLit; uniform sampler2D uBurn;
      #define vWorldPos wp
    #else
      varying vec3 vWorldPos;
    #endif
    void main() {      // iB.z: tint, + 1 where the ground was dug
      vec3 b = herePos(), p = position; float tint = fract(iB.z), s = iA.w * stays(tint); vDug = step(1.0, iB.z); vec2 f = fadeOf(b, uFade), wuv = (vec2(-b.x, b.z) / 8.0 + 0.5) / 256.0; vP = p * s + vec3(tint * 37.0, tint * 11.0, 0.0); p.xz = vec2(p.x * iB.x + p.z * iB.y, p.z * iB.x - p.x * iB.y); vN = vec3(normal.x * iB.x + normal.z * iB.y, normal.y, normal.z * iB.x - normal.x * iB.y);
      vec2 lie = textureLod(uGeoA, wuv, 3.0).rg * 0.9; p.y += dot(p.xz, lie); vN = vec3(vN.x - lie.x * vN.y, vN.y, vN.z - lie.y * vN.y);      // it lies as the slope lies
      float by = b.y + BEDWARP(textureLod(uMacro, wuv, 0.0)) + 2.0 + 9.0 * tint; vBed = uKind.x > 2.5 ? vec3(aP.y) : mix(textureLod(uBeds, vec2(0.5), 10.0).rgb, textureLod(uBeds, vec2((by - (Y0)) / HH, 0.5), 3.0).rgb, 0.55);      // (the scree they lie in is a mixture of all beds too)
      vX = vec4(aP.x, tint, position.y, s); vF = vec3(f, textureLod(uGeoB, wuv, 0.0).a);
      #ifdef LIT
        vec3 wp = b + p * s, N = normalize(vN); vec4 li = textureLod(uLightTex, wuv, 0.0); float ao = aP.x * (0.45 + 0.55 * smoothstep(0.0, 0.4, position.y)) * (0.35 + 0.65 * li.b); vAir = airHere(wp);
        vLit = vec4(uSunCol * (sunHere(wp + uSun1Dir * 0.3) * vF.z * max(dot(N, uSun1Dir), 0.0) + 0.10 * smoothstep(-3.4, -0.75, wp.y - li.r)) + ambient(N) * ao + pointLights(wp, N) + lavaLight(wp, N), 1.0 - mix(0.66, 0.26, vDug) * textureLod(uBurn, wuv, 0.0).g);
      #else
        vWorldPos = b + p * s;
      #endif
      gl_Position = f.x * f.y <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
    }`.replace('Y0', SF.BEDS.Y0.toFixed(1)).replace('HH', SF.BEDS.H.toFixed(1));
  // what grows out of springs (4: sinter, rust below, sulphur, white where it is wet) and out of a shell (5: a skin, one in four red). p: its own number, height (units), 1 = inside a mouth
  const GROWN = /* glsl */`
    vec3 grown(float look, vec3 p, float h, float lum, float up) {
      if (look > 4.5) { vec3 c = fract(p.x * 5.3) < 0.25 ? vec3(0.26, 0.018, 0.014) : uTopC * (0.7 + 0.7 * fract(p.x * 3.1)); return mix(c * (0.75 + 0.5 * h), c * 1.8 + 0.03, 0.45 * smoothstep(0.7, 1.0, up)) * mix(1.0, 0.18, p.z); }
      float ring = 0.5 + 0.5 * sin((p.y * 1.9 + h * 0.55 + p.x * 3.0) * 6.2832); vec3 rust = uTopC * vec3(0.52, 0.26, 0.22); return mix(mix(mix(rust, uTopC, smoothstep(0.30, 0.62, h + 0.22 * ring + 0.12 * p.y)), vec3(0.56, 0.53, 0.44), 0.62 * smoothstep(0.42, 0.95, up + (h - 0.5) * 0.5)) * (0.45 + 2.6 * lum), vec3(0.012, 0.010, 0.006), p.z);
    }`;
  const STONE_FS = DOTS + /* glsl */`
    varying vec3 vWorldPos, vN, vF, vBed, vP; varying vec4 vX; flat varying float vDug; uniform highp sampler2DArray uMats; uniform sampler2D uBurn; uniform vec3 uRockT, uSoilT, uTopC; uniform vec4 uKind;      // uKind: 0 rock 1 ice 2 shell 3 machine 4 sinter 5 skin, how much lies on top, its roughness, -
    ${GROWN}
    void main() {
      if (gone(vF.xy)) discard; vec3 wp = vWorldPos, V = uCamPos - wp; float dist = length(V); V /= dist; vec3 N = normalize(vN), w = pow(abs(N), vec3(4.0)); w /= w.x + w.y + w.z; vec3 q = vP * 0.55; vec4 c = vec4(0.0); vec3 n = vec3(0.0); float ao = 1.0;
      c = texture(uMats, vec3(q.zy, 2.0)) * w.x + texture(uMats, vec3(q.xz, 2.0)) * w.y + texture(uMats, vec3(q.xy, 2.0)) * w.z;
      #if SF_TIER > 1
        // near by two finer sizes of the same rock lie over it, turned against each other: a boulder beside the ship is no magnified picture
        float n1 = 1.0 - smoothstep(26.0, 60.0, dist), fineL = 1.0; if (n1 > 0.0) {
          vec3 r = vec3(q.x * 0.8 - q.z * 0.6, q.y, q.x * 0.6 + q.z * 0.8) * 2.7, u = vec3(r.z, r.y, -r.x) * 2.6; vec3 rn = vec3(0.0); vec4 c1 = texture(uMats, vec3(r.zy, 2.0)) * w.x + texture(uMats, vec3(r.xz, 2.0)) * w.y + texture(uMats, vec3(r.xy, 2.0)) * w.z, c2 = texture(uMats, vec3(u.zy, 2.0)) * w.x + texture(uMats, vec3(u.xz, 2.0)) * w.y + texture(uMats, vec3(u.xy, 2.0)) * w.z;
          vec4 a1 = texture(uMats, vec3(r.zy, 10.0)), b1 = texture(uMats, vec3(r.xz, 10.0)), d1 = texture(uMats, vec3(r.xy, 10.0)); rn = vec3(0.0, a1.y * 2.0 - 1.0, a1.x * 2.0 - 1.0) * w.x + vec3(b1.x * 2.0 - 1.0, 0.0, b1.y * 2.0 - 1.0) * w.y + vec3(d1.x * 2.0 - 1.0, d1.y * 2.0 - 1.0, 0.0) * w.z;
          float m1 = dot(toLin(textureLod(uMats, vec3(0.5, 0.5, 2.0), 9.0).rgb), vec3(0.33)); fineL = mix(1.0, clamp(0.30 + 0.70 * dot(toLin(c1.rgb), vec3(0.33)) / m1, 0.45, 1.7) * clamp(0.45 + 0.55 * dot(toLin(c2.rgb), vec3(0.33)) / m1, 0.55, 1.5), n1); N = normalize(N + rn * 0.55 * n1); c.a = mix(c.a, c1.a * 0.6 + c2.a * 0.4, 0.6 * n1);
        }
      #endif
      if (dist < 60.0) { vec4 a = texture(uMats, vec3(q.zy, 10.0)), b = texture(uMats, vec3(q.xz, 10.0)), d = texture(uMats, vec3(q.xy, 10.0)); n = vec3(0.0, a.y * 2.0 - 1.0, a.x * 2.0 - 1.0) * w.x + vec3(b.x * 2.0 - 1.0, 0.0, b.y * 2.0 - 1.0) * w.y + vec3(d.x * 2.0 - 1.0, d.y * 2.0 - 1.0, 0.0) * w.z; ao = a.w * w.x + b.w * w.y + d.w * w.z; N = normalize(N + n * 0.7 * (1.0 - smoothstep(30.0, 60.0, dist))); }
      vec3 col = toLin(c.rgb); float lum = dot(col, vec3(0.30, 0.59, 0.11)), rough = 0.86; col = mix(col * uRockT, vBed * (0.30 + lum * 2.9), 0.80) * (0.75 + 0.5 * vX.y);
      #if SF_TIER > 1
        col *= fineL;
      #endif
      if (uKind.x > 0.5 && uKind.x < 1.5) { col = mix(vec3(0.16, 0.36, 0.52), vec3(0.62, 0.74, 0.82), smoothstep(0.25, 0.75, c.a + (vX.y - 0.5) * 0.3)); rough = 0.22; }
      if (uKind.x > 1.5) rough = 0.30; float metal = 0.0; vec3 lamp = vec3(0.0);
      if (uKind.x > 3.5) { col = grown(uKind.x, vec3(vX.yz, vBed.x), c.a, lum, N.y); rough = uKind.z; }
      else if (uKind.x > 2.5) {      // a machine: painted steel, worn at its edges, small lamps
        col = vec3(0.088, 0.092, 0.106) * (0.55 + 0.9 * vX.y) * (0.75 + 0.5 * lum * 3.0); rough = 0.42; metal = 0.35; float k = floor(vBed.x + 0.5);
        lamp = k < 0.5 ? vec3(0.0) : k < 1.5 ? vec3(0.10, 0.78, 1.0) * 6.0 : k < 2.5 ? vec3(1.0, 0.42, 0.06) * 3.4 : vec3(1.0, 0.05, 0.04) * (9.0 * smoothstep(0.55, 0.75, sin(uTime * 2.4 + vX.y * 40.0) * 0.5 + 0.5)); if (k > 0.5) col = vec3(0.02);
      }
      float top = uKind.y * smoothstep(0.40, 0.78, N.y + (c.a - 0.5) * 0.5); col = mix(col, uTopC * (0.75 + 0.5 * c.a), top); rough = mix(rough, uKind.z, top);
      float foot = 1.0 - smoothstep(0.02, 0.30, vX.z); col = mix(col, uSoilT * vec3(0.105, 0.075, 0.050), foot * 0.55 * max(1.0 - uKind.x, 0.0)); vec2 burn = texture(uBurn, cellUv(wp)).rg; col *= 1.0 - mix(0.66, 0.26, vDug) * burn.g;      // as sooty as the ground it lies on (sf_ground.js: ash)
      vec4 li = texture(uLightTex, cellUv(wp)); vec3 fill = col * uSunCol * (smoothstep(-3.4, -0.75, wp.y - li.r) * 0.10); col = fill + lamp + shade(col, rough, metal, N, N * 0.35 + vec3(0.0, 0.65, 0.0) + uSun1Dir * (vF.z - 1.0), V, wp, vX.x * mix(0.6, 1.0, ao) * (0.45 + 0.55 * smoothstep(0.0, 0.4, vX.z)));
      gl_FragColor = vec4(applyAtmosphereFog(col, wp), 1.0);
    }`;
  const STONE_LIT_FS = DOTS + /* glsl */`
    varying vec3 vN, vF, vBed, vP; varying vec4 vX, vAir, vLit; flat varying float vDug; uniform highp sampler2DArray uMats; uniform vec3 uRockT, uSoilT, uTopC; uniform vec4 uKind; uniform float uTime, uWet;
    ${GROWN}
    void main() {      // (what STONE_FS does, without the finer grain and the gloss)
      if (gone(vF.xy)) discard; vec3 N = normalize(vN), w = pow(abs(N), vec3(4.0)), q = vP * 0.55; w /= w.x + w.y + w.z; vec4 c = texture(uMats, vec3(q.zy, 2.0)) * w.x + texture(uMats, vec3(q.xz, 2.0)) * w.y + texture(uMats, vec3(q.xy, 2.0)) * w.z;
      vec3 col = c.rgb * c.rgb * (0.7 + 0.3 * c.rgb), lamp = vec3(0.0); float lum = dot(col, vec3(0.30, 0.59, 0.11)); col = mix(col * uRockT, vBed * (0.30 + lum * 2.9), 0.80) * (0.75 + 0.5 * vX.y);
      if (uKind.x > 0.5 && uKind.x < 1.5) col = mix(vec3(0.16, 0.36, 0.52), vec3(0.62, 0.74, 0.82), smoothstep(0.25, 0.75, c.a + (vX.y - 0.5) * 0.3));
      if (uKind.x > 3.5) col = grown(uKind.x, vec3(vX.yz, vBed.x), c.a, lum, N.y); else if (uKind.x > 2.5) { col = vec3(0.088, 0.092, 0.106) * (0.55 + 0.9 * vX.y) * (0.75 + 0.5 * lum * 3.0); float k = floor(vBed.x + 0.5); if (k > 0.5) { col = vec3(0.02); lamp = k < 1.5 ? vec3(0.10, 0.78, 1.0) * 6.0 : k < 2.5 ? vec3(1.0, 0.42, 0.06) * 3.4 : vec3(1.0, 0.05, 0.04) * (9.0 * smoothstep(0.55, 0.75, sin(uTime * 2.4 + vX.y * 40.0) * 0.5 + 0.5)); } }
      col = mix(col, uTopC * (0.75 + 0.5 * c.a), uKind.y * smoothstep(0.40, 0.78, N.y + (c.a - 0.5) * 0.5)); col = mix(col, uSoilT * vec3(0.105, 0.075, 0.050), (1.0 - smoothstep(0.02, 0.30, vX.z)) * 0.55 * max(1.0 - uKind.x, 0.0)) * vLit.a * (1.0 - 0.3 * uWet);
      gl_FragColor = vec4((col * vLit.rgb + lamp) * vAir.a + vAir.rgb, 1.0);
    }`;
  // baking a far picture: the plant from one side, into its field of the atlas
  const BAKE_VS = /* glsl */`
    attribute vec4 aP; uniform vec4 uView, uAt; uniform vec2 uR; varying vec3 vN; varying vec2 vUv; varying vec2 vX;      // uView: cos, sin of the side, cos, sin of the height; uAt: field (0..1), uR: radius, middle
    void main() { vec3 p = position - vec3(0.0, uR.y, 0.0), D = vec3(uView.x * uView.z, uView.w, uView.y * uView.z), R = vec3(uView.y, 0.0, -uView.x), U = cross(D, R); vN = normal; vUv = uv; vX = aP.xw; vec2 q = vec2(dot(p, R), dot(p, U)) / uR.x * 0.96 * 0.5 + 0.5; gl_Position = vec4((uAt.xy + q * uAt.zw) * 2.0 - 1.0, -dot(p, D) / (uR.x * 4.0), 1.0); }`;
  const BAKE_FS = /* glsl */`
    layout(location = 1) out highp vec4 outN; varying vec3 vN; varying vec2 vUv, vX; uniform sampler2D uLeafC; uniform float uPale;
    void main() { vec4 t = texture(uLeafC, vUv); if (vX.y > 0.5 && t.a < 0.45) discard; vec3 c = t.rgb / max(t.a, 0.05); if (vX.y < 0.5) c = mix(c, vec3(0.73, 0.72, 0.69) * (0.42 + 0.58 * smoothstep(0.16, 0.28, c.g)), uPale * 0.85); gl_FragColor = vec4(c, 1.0); outN = vec4(normalize(vN) * 0.5 + 0.5, vX.x); }`;
  // the field: what the relief says about growth, bare rock (0.5 .. 1; below: what stands there, C91), loose stuff, and how far the drawn ground lies under the simulation's
  const FIELD_FS = /* glsl */`varying vec2 vUv; uniform highp sampler2D uGeoA; uniform sampler2D uGeoB; uniform float uLod; void main() { vec4 b = textureLod(uGeoB, vUv, uLod); gl_FragColor = vec4(b.b, b.r, b.g, -textureLod(uGeoA, vUv, uLod).a / 0.8); }`;

  const hash = (x, y, k) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 2654435761); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  const st = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // slow noise over the land, whole cells round the world: which kind rules here
  const slow = (x, z, per, k) => { const u = x / WORLD * per, v = z / WORLD * per, i = Math.floor(u), j = Math.floor(v), a = st(0, 1, u - i), b = st(0, 1, v - j), h = (p, q) => hash(((p % per) + per) % per, ((q % per) + per) % per, k); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };

  // the drawn ground on the processor's side: the bytes of the cell texture, exactly meshY() of sf_fields.js
  function groundY(C, x, y) { const cx = Math.floor(x), cy = Math.floor(y), u = x - cx, v = y - cy, at = (i, j) => { const k = (((cy + j & 255) << 8) | (cx + i & 255)) * 4; return C[k] - 17 - C[k + 1] / 15; }; return u + v <= 1 ? at(0, 0) + (at(1, 0) - at(0, 0)) * u + (at(0, 1) - at(0, 0)) * v : at(1, 1) + (at(0, 1) - at(1, 1)) * (1 - u) + (at(1, 0) - at(1, 1)) * (1 - v); }

  // what the vertex shaders have to know of the ground (HEAD_VS): the cells, the relief, and where the near mesh lies (sf_terrain_shader.js)
  const onGround = () => { const M = SF.terrainMaterial().uniforms; return { uCellTex: { value: SF.gfx.fields.cellTex }, uGeoA: SF.geology().uA, uPatchC: M.uPatchC, uPatchR: M.uPatchR, uNearK: M.uNearK }; };

  class Flora {
    constructor(scene) {
      this.group = new THREE.Group(); this.group.name = 'flora'; this.group.visible = false; scene.add(this.group); this.scene = scene; this.kinds = []; this.tiles = new Map(); this.later = new Map(); this.seen = -1; this.world = null; this.tier = -1; this.bows = []; this.far = null;
      this.U = { uBow: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uWindV: SF.gfx.U.uWindV || { value: new THREE.Vector4(0.8, 0.6, 0.16, 60) }, uEye: { value: new THREE.Vector3() }, uSlim: { value: new THREE.Vector2(1, 1) } }; this.slim = 1; this.frustum = new THREE.Frustum(); this._m = new THREE.Matrix4(); this._s = new THREE.Sphere();
      this.casters = new THREE.Group(); this.casters.name = 'objects'; this.casters.visible = false; scene.add(this.casters);      // the name keeps sf_taa.js from taking them for things that move
    }
    // the quality changed: other distances
    setTier(t) { if (t === this.tier) return; this.tier = t; SF.plantR.value = REACH[t].tree[2] * this.slim; if (this.world) this.build(); this.wipe(); }
    setWorld(world, look) { this.tier = SF.gfx.quality.ground; SF.plantR.value = REACH[this.tier].tree[2] * this.slim; this.world = world; this.look = look; this.seen = -1; this.layer = null; this.warm = false; this.build(); this.wipe(); this.homes = null; }

    // ---- a world: its kinds as triangles, their far pictures
    build() {
      const r = SF.gfx.renderer, name = (this.look && this.look.graphics) || 'EARTH'; if (this.made === name + this.tier) return; this.clear(); this.made = name + this.tier;
      const W = P.FLORA[name] || P.FLORA.EARTH, G = SF.gfx.sharedUniforms, atlas = this.atlas || (this.atlas = P.makeAtlas(r)), T = SF.gfx.tex, geoB = SF.geology().uB, near = SF.gfx.noReflect, tier = this.tier;
      const geo = (m) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(m.U, 2)); g.setAttribute('aP', new THREE.BufferAttribute(m.X, 4)); g.setIndex(new THREE.BufferAttribute(m.I, 1)); return g; };
      const inst = (g, cap) => { const a = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 8), 8); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(a, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(a, 4, 4)); g.instanceCount = 0; return a; };
      this.dense = W.dense || 1; const G0 = SF.gfx.GLSL_COMMON + '\n', shaded = (vs, fs, fl, l) => (tier === 0 || (tier === 1 && l) ? { vertexShader: G0 + vs, fragmentShader: fl, defines: { LIT: 1 } } : { vertexShader: vs, fragmentShader: G0 + fs });
      this.kinds = W.list.concat(W.map || [], W.stones || [], W.solids || [], W.deck || []).filter((K) => !K.u || tier > 1).map((K, i) => {
        const re = REACH[tier][K.where], stone = K.where === 'stone' || K.where === 'solid' || K.where === 'deck', sk = stone ? null : P.skeleton(K.k, K.seed, K.h, { wide: K.wide, leaf: K.leaf, fine: (K.fine || 1) * (tier > 1 || !K.fine ? 1 : 0.55) }), M = [0, 1, 2].map((l) => (K.where === 'deck' ? P.gadget(K.k, l) : K.where === 'solid' ? P.solid(K.k, K.seed, K.h, l) : stone ? P.stone(K.seed, [tier > 1 ? 7 : 3, tier > 1 ? 2 : 1, 0][l], K.flat, K.cuts) : P.mesh(sk, l))), t = K.tint || [1, 1, 1], t2 = K.tint2 || t.map((v, j) => v * [1.32, 1.12, 0.80][j]), stiff = K.stiff === undefined ? 1 : K.stiff;
        const u = stone ? { uKind: { value: new THREE.Vector4(K.look || 0, K.top ? K.top[3] : 0, K.top ? K.top[4] : 0.9, 0) }, uTopC: { value: new THREE.Vector3(...(K.top || [0, 0, 0])) }, uRockT: this.tint.uRockT, uSoilT: this.tint.uSoilT, uMats: { value: T.mats }, uBeds: { value: SF.geology().beds }, uBurn: { value: SF.burn.tex } }
          : { uTint: { value: new THREE.Vector3(...t) }, uTint2: { value: new THREE.Vector3(...t2) }, uKind: { value: new THREE.Vector4(K.gloss || 0, K.snow || 0, K.pale || 0, K.moss || 0) }, uThin: { value: /spruce|firs|pine|juniper|dragon/.test(K.k) ? 0.45 : 1 }, uStiff: { value: stiff }, uTall: { value: K.h }, uLeafC: { value: atlas.texture[0] }, uLeafN: { value: atlas.texture[1] } }; Object.assign(u, onGround());
        const lv = [0, 1].filter((l) => re[l] > 0).map((l) => {
          const g = geo(M[l]), cap = K.where === 'low' || K.where === 'shore' || K.where === 'floor' ? 7000 : stone && l ? 6000 : K.where === 'map' ? 500 : tier > 1 ? 7000 : 2600, buf = inst(g, cap), end = re[l], from = l ? re[0] : 0, soft = re[1] ? 0.86 : 0.62;
          const mat = new THREE.ShaderMaterial({ ...(stone ? shaded(STONE_VS, STONE_FS, STONE_LIT_FS, l) : shaded(PLANT_VS, PLANT_FS, PLANT_LIT_FS, l)), side: stone ? THREE.FrontSide : THREE.DoubleSide, alphaToCoverage: !stone, uniforms: G({ ...u, ...this.U, uMacro: { value: T.macro }, uGeoB: geoB, uFade: { value: new THREE.Vector4(from ? from * 0.86 : -2, from || -1, end * soft, end) } }) });
          const me = new THREE.Mesh(g, mat); me.frustumCulled = false; me.name = 'flora ' + K.k + l; this.group.add(me); if (tier < 2 || !l) near.push(me); return { me, buf, l, from: from * 0.86, to: end };      // the mirror goes without what is small in it
        });
        // the body of a stone for the shadow maps: only the sun's camera sees it (layer 1)
        let cast = null; if (re[3] && stone) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(M[2].P, 3)); g.setIndex(new THREE.BufferAttribute(M[2].I, 1)); cast = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), tier > 1 ? 800 : 300); cast.layers.set(1); cast.frustumCulled = false; cast.count = 0; this.casters.add(cast); }
        return { K, i, lv, a: lv.find((v) => !v.l), b: lv.find((v) => v.l), cast, re, m0: M[0], far: !!re[2], rad: Math.max(M[0].rad, M[0].top * 0.56) * 1.04, mid: M[0].top * 0.5, stiff, t, t2, ent: null };
      });
      if (this.kinds.some((k) => k.far)) this.farPictures(r, atlas);
    }
    clear() {
      this.made = ''; const near = SF.gfx.noReflect; for (const k of this.kinds) { for (const l of k.lv) { this.group.remove(l.me); l.me.geometry.dispose(); l.me.material.dispose(); const i = near.indexOf(l.me); if (i >= 0) near.splice(i, 1); } if (k.cast) { this.casters.remove(k.cast); k.cast.geometry.dispose(); k.cast.material.dispose(); k.cast.dispose(); } }
      if (this.far) { this.group.remove(this.far); this.casters.remove(this.shade); for (const m of [this.far, this.shade]) { m.geometry.dispose(); m.material.dispose(); } this.shadeMat.dispose(); this.imp.dispose(); this.table.dispose(); this.far = this.shade = null; } this.kinds = [];
    }
    farPictures(r, atlas) {
      const V = this.kinds.filter((k) => k.far), rows = Math.max(2, V.length * 2), S = 128, NV = this.tier > 1 ? 16 : 8, rt = this.imp = new THREE.WebGLMultipleRenderTargets(S * NV, S * rows, 2, { samples: 4, depthBuffer: true }); V.forEach((k, i) => { k.row = i; });
      rt.texture.forEach((t) => { t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; });
      const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), u = { uView: { value: new THREE.Vector4() }, uAt: { value: new THREE.Vector4() }, uR: { value: new THREE.Vector2() }, uPale: { value: 0 }, uLeafC: { value: atlas.texture[0] } }, m = new THREE.ShaderMaterial({ vertexShader: BAKE_VS, fragmentShader: BAKE_FS, uniforms: u, side: THREE.DoubleSide });
      const prev = r.getRenderTarget(), ac = r.autoClear, cc = new THREE.Color(), ca = r.getClearAlpha(); r.getClearColor(cc); r.setClearColor(0, 0); r.setRenderTarget(rt); r.clear(); r.autoClear = false; rt.scissorTest = true;
      V.forEach((k, vi) => {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(k.m0.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(k.m0.N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(k.m0.U, 2)); g.setAttribute('aP', new THREE.BufferAttribute(k.m0.X, 4)); g.setIndex(new THREE.BufferAttribute(k.m0.I, 1)); const me = new THREE.Mesh(g, m); me.frustumCulled = false; sc.add(me); u.uR.value.set(k.rad, k.mid); u.uPale.value = k.K.pale || 0;
        for (let e = 0; e < 2; e++) for (let a = 0; a < NV; a++) { const q = a / NV * Math.PI * 2, h = e ? 0.72 : 0.14; u.uView.value.set(Math.cos(q), Math.sin(q), Math.cos(h), Math.sin(h)); u.uAt.value.set(a / NV, (vi * 2 + e) / rows, 1 / NV, 1 / rows); rt.scissor.set(a * S, (vi * 2 + e) * S, S, S); rt.samples = 4; r.setRenderTarget(rt); rt.samples = 0; r.render(sc, cam); }
        sc.remove(me); g.dispose();
      });
      // (three.js smooths the whole target after every drawing with more than one sample, 170 times: 1.4 s of an old card's time. So it is told of none, and does it once, for all of them, in a last drawing of nothing)
      rt.samples = 4; rt.scissorTest = false; rt.texture.forEach((t) => { t.generateMipmaps = true; }); r.setRenderTarget(rt); r.render(sc, cam); m.dispose(); r.setRenderTarget(prev); r.autoClear = ac; r.setClearColor(cc, ca); SF.gfx.onlyPicture(rt);
      // one list for the whole world, sent once (keep()): the pictures draw from it and the shadows. cards: position.z of each
      const cap = ROOM[this.tier], buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 8), 8), iA = new THREE.InterleavedBufferAttribute(buf, 4, 0), iB = new THREE.InterleavedBufferAttribute(buf, 4, 4), S0 = this.store = { buf, cap, n: 0, at: new Map(), lo: 1e9, hi: 0 }; buf.setUsage(THREE.DynamicDrawUsage); buf.onUpload(() => { S0.lo = 1e9; S0.hi = 0; });
      const cards = (Z) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Z.flatMap((z) => [-1, -1, z, 1, -1, z, 1, 1, z, -1, 1, z]), 3)); g.setIndex(Z.flatMap((z, i) => [0, 1, 2, 0, 2, 3].map((v) => v + i * 4))); g.setAttribute('iA', iA); g.setAttribute('iB', iB); g.instanceCount = 0; return g; }, g = cards(this.tier > 1 ? [0, 1, 2] : [0]);
      const K = this.kinds, T = new Float32Array(K.length * 20), tab = this.table = new THREE.DataTexture(T, 5, K.length, THREE.RGBAFormat, THREE.FloatType), lit = this.tier < 2; tab.needsUpdate = true;      // (what FAR_VS wants to know of each kind)
      K.forEach((k, i) => { if (!k.far) return; let wide = 0; for (let p = 0; p < k.m0.P.length; p += 3) wide = Math.max(wide, Math.hypot(k.m0.P[p], k.m0.P[p + 2])); T.set([k.rad, k.mid, k.row, k.stiff * 0.7, k.re[1] * 0.86, k.re[1], k.re[2] * 0.80, k.re[2], ...k.t, k.K.gloss || 0, ...k.t2, k.K.snow || 0, Math.min(1, wide * 1.03 / k.rad), k.re[3] * 0.8, k.re[3], 0], i * 20); });
      const mat = new THREE.ShaderMaterial({ ...(lit ? { vertexShader: SF.gfx.GLSL_COMMON + FAR_VS, fragmentShader: FAR_LIT_FS, defines: { LIT: 1 } } : { vertexShader: FAR_VS, fragmentShader: SF.gfx.GLSL_COMMON + FAR_FS }), side: THREE.DoubleSide, alphaToCoverage: true,
        uniforms: SF.gfx.sharedUniforms({ ...this.U, ...onGround(), uMacro: { value: SF.gfx.tex.macro }, uGeoB: SF.geology().uB, uImpC: { value: rt.texture[0] }, uImpN: { value: rt.texture[1] }, uRows: { value: rows }, uViews: { value: NV }, uFade: { value: new THREE.Vector4() }, uKinds: { value: tab } }) });
      this.far = new THREE.Mesh(g, mat); this.far.frustumCulled = false; this.far.name = 'flora far'; this.group.add(this.far);
      // the shadows. In the shadow maps every object is drawn with one plain material (scene.overrideMaterial, sf_gfx.js), which knows nothing of pictures with holes: so this one draws itself, right
      // before its turn, and has nothing left to draw when its turn comes
      const sm = this.shadeMat = new THREE.ShaderMaterial({ vertexShader: SHADE_VS, fragmentShader: SHADE_FS, side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 2.5, uniforms: { ...this.U, ...onGround(), uTime: SF.gfx.U.uTime, uSun1Dir: SF.gfx.U.uSun1Dir, uShoreTex: SF.gfx.U.uShoreTex, uMacro: { value: SF.gfx.tex.macro }, uGeoB: SF.geology().uB, uImpC: { value: rt.texture[0] }, uRows: { value: rows }, uViews: { value: NV }, uFade: { value: new THREE.Vector4() }, uKinds: { value: tab } } });
      const sg = cards(this.tier > 1 ? [1, 0, -1] : [0]), sh = this.shade = new THREE.Mesh(sg, new THREE.MeshBasicMaterial()); sh.frustumCulled = false; sh.name = 'flora shade'; sh.layers.set(1); this.casters.add(sh); SF.gfx.early(sm);
      sh.onBeforeRender = (rr, scene, camera, geo, m) => { if (m === sm || !S0.n) return; sg.instanceCount = S0.n; rr.renderBufferDirect(camera, scene, sg, SF.gfx.setTier(sm), sh, null); sg.instanceCount = 0; };
    }
    // the plants of a square (or of a kind of map tree) take their place in the list of the world. A square planted anew after a hit has fewer of them, never many more: what does not fit into its place is left out
    keep(id, A) {
      const S = this.store; if (!S || !this.far) return; const D = S.buf.array; let q = S.at.get(id), n = A.length / 8; if (!q) { if (!n) return; n = Math.min(n, S.cap - S.n); if (n <= 0) return; q = { at: S.n, room: n }; S.at.set(id, q); S.n += n; }
      n = Math.min(n, q.room); D.set(n * 8 === A.length ? A : A.subarray(0, n * 8), q.at * 8); D.fill(0, (q.at + n) * 8, (q.at + q.room) * 8); S.lo = Math.min(S.lo, q.at); S.hi = Math.max(S.hi, q.at + q.room);
    }
    wipe() { this.tiles.clear(); this.later.clear(); const S = this.store; if (S) { S.at.clear(); S.n = 0; S.lo = 1e9; S.hi = 0; } for (const k of this.kinds) k.src = null; }

    // ---- where things stand
    readField() {
      const g = SF.geology(), r = SF.gfx.renderer; if (!g.res || !g.version) return false; if (this.seen === g.version) return !!this.field; this.seen = g.version;
      if (!this.fMat) { this.fMat = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FIELD_FS, uniforms: { uGeoA: g.uA, uGeoB: g.uB, uLod: { value: 1 } }, depthTest: false, depthWrite: false }); this.fRt = new THREE.WebGLRenderTarget(F, F, { depthBuffer: false }); this.fS = new THREE.Scene(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.fMat); q.frustumCulled = false; this.fS.add(q); this.fC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.field = new Uint8Array(F * F * 4); g.onDirty = (x, y, w, h) => this.dug(x, y, w, h); }
      this.fMat.uniforms.uLod.value = Math.log2(g.res / F); const prev = r.getRenderTarget(); r.setRenderTarget(this.fRt); r.render(this.fS, this.fC); r.readRenderTargetPixels(this.fRt, 0, 0, F, F, this.field); r.setRenderTarget(prev); this.wipe(); return true;
    }
    // how far it is to the next house, wall or gun: 0 at it .. 255 = three cells and more. The woods keep their distance: what one shoots at, and the crystals that fall out of it, stand in the open
    houses() {
      const D = this.free = new Uint8Array(65536).fill(255), p = this.world.poly, L = SF.app && SF.app.objects && SF.app.objects.models; if (!p) return;
      for (let i = 0; i < 16384; i++) { const id = p[i]; if (!id || id === 60 || (L && /TREE|PALM/.test(L[id] || ''))) continue; const x = (i & 127) * 2, y = (i >> 7) * 2; for (let b = -4; b <= 5; b++) for (let a = -4; a <= 5; a++) { const d = Math.hypot(Math.max(0, -a, a - 1), Math.max(0, -b, b - 1)), k = ((y + b & 255) << 8) | (x + a & 255); D[k] = Math.min(D[k], Math.min(255, d / 3 * 255)); } }
    }
    // the lists of one square: eight numbers a plant (iA, iB). all: trees and bushes, low: what is seen near by only, st: stones
    tile(tx, tz) {
      const W = this.world, Q = this.field, under = this.tier ? 0.8 : 0, FA = SF.gfx.fields, C = FA.cellTex.image.data, KD = SF.CELLKIND, all = [], low = [], st1 = [], X0 = tx * TS, Z0 = tz * TS, cells = this.kinds; let lo = 1e9, hi = -1e9;
      const of = (w) => cells.filter((k) => k.K.where === w), sum = (L) => L.reduce((a, k) => a + k.K.n, 0), pick = (L, S, u) => { let t = u * S; for (const k of L) { t -= k.K.n; if (t <= 0) return k; } return L[L.length - 1]; }, cell = (x, z) => ((Math.round(z / 8) & 255) << 8) | (Math.round(-x / 8) & 255);
      const at = (x, z, c) => { const fx = (((-x / 8 + 0.5) / 256 % 1 + 1) % 1) * F | 0, fy = (((z / 8 + 0.5) / 256 % 1 + 1) % 1) * F | 0; return Q[(fy * F + fx) * 4 + c] / 255; }, dug = (x, z) => { const i = cell(x, z); return W.orig[i] - W.height[i] > 0.5 && FA.kinds[i] !== KD.SEA; };
      const steep = (x, z) => Math.hypot(groundY(C, -(x + 1.5) / 8, z / 8) - groundY(C, -(x - 1.5) / 8, z / 8), groundY(C, -x / 8, (z + 1.5) / 8) - groundY(C, -x / 8, (z - 1.5) / 8)) / 3;
      const put = (L, S, list, x, z, s, u, r, min, sink, dug1) => { const k = pick(L, S, u), y = groundY(C, -x / 8, z / 8) - at(x, z, 3) * under - 0.02 - (sink || 0) * s; if (y < SF.WATER_Y + min) return; const a = k.K.where === 'deck' ? Math.floor(r * 4) * 1.5707963 : r * 6.2832 * 7; if (y < lo) lo = y; if (y > hi) hi = y; list.push(x, y, z, Math.min(s, 3.05 / k.K.h), Math.cos(a), Math.sin(a), Math.min(0.999, (r * 13.7) % 1) + (dug1 || 0), k.i); };
      let gx = 0, gz = 0, gk = 0; const H = (q) => hash(gx, gz, gk + q), few = (f) => (x, z) => f(x, z, H(2), H(3), H(4)), grid = (step, k, f) => { const n = Math.round(TS / step), d = TS / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { gx = tx * n + i; gz = tz * n + j; gk = k; f((gx + 0.08 + 0.84 * hash(gx, gz, k)) * d, (gz + 0.08 + 0.84 * hash(gx, gz, k + 1)) * d); } };      // (H: the chances of a place, asked for only where something may grow)
      const tree = of('tree'), bush = of('bush'), lowK = of('low'), shore = of('shore'), floor = of('floor'), stone = of('stone'), sT = sum(tree), sB = sum(bush), sL = sum(lowK), sS = sum(shore), sR = sum(stone), zone = (x, z, k) => st(0.25, 0.75, slow(x, z, 48, k));
      // on a crest the wind keeps trees small and few: full-grown ones stood there against the sky like chess pieces
      const crest = (x, z) => st(1.5, 7, groundY(C, -x / 8, z / 8) - (groundY(C, -(x + 14) / 8, z / 8) + groundY(C, -(x - 14) / 8, z / 8) + groundY(C, -x / 8, (z + 14) / 8) + groundY(C, -x / 8, (z - 14) / 8)) / 4);
      // a wood closes its crowns in the middle, thins out to its edge and keeps away from houses
      const free = this.free, tier = this.tier, full = [0.72, 0.80, 0.86][tier] * this.dense;
      if (tree.length) grid(CLOSE[tier], 11, (x, z) => { const v = at(x, z, 0); if (v < 0.60) return; const core = st(0.60, 0.88, v); if (H(2) > (0.10 + full * core * st(0.22, 0.48, slow(x, z, 150, 5))) * (0.08 + 0.92 * st(0.35, 1, free[cell(x, z)] / 255)) || dug(x, z)) return; const b = H(3), top = crest(x, z); if (H(6) < 0.5 * top) return; put(tree, sT, all, x, z, (0.46 + 0.40 * core + 0.30 * b) * (1 - 0.5 * top), zone(x, z, 7) * 0.7 + 0.3 * H(5), H(4), 0.14); });
      if (bush.length) grid(8 / 3, 31, (x, z) => { const v = at(x, z, 0); if (v < 0.10) return; const edge = st(0.52, 0.64, v) * (1 - (tier > 1 ? 0.70 : 0.85) * st(0.75, 0.95, v)); if (H(2) > edge * 0.55 + (v > 0.2 ? 0.05 * st(0.45, 0.65, slow(x, z, 70, 9)) + 0.006 : 0) || dug(x, z)) return; const b = H(3), c = H(4); put(bush, sB, all, x, z, 0.45 + 0.75 * b * b + 0.15 * edge, zone(x, z, 17) * 0.6 + 0.4 * c, c, 0.14); });
      // under the trees: ferns, brambles, now and then a trunk a storm has laid down
      if (floor.length) grid(2, 151, (x, z) => { const v = at(x, z, 0); if (v < 0.62 || H(2) > 0.34 * st(0.62, 0.80, v) * st(0.30, 0.55, slow(x, z, 130, 23)) || dug(x, z)) return; put(floor, sum(floor), low, x, z, 0.7 + 0.5 * H(3), H(5), H(4), 0.06); });
      if (lowK.length) grid(1.6, 51, (x, z) => { if (at(x, z, 0) < 0.12) return; const a = H(2), b = H(3), c = H(4); const v = at(x, z, 0); if (v < 0.12 || a > 0.08 + 0.55 * st(0.42, 0.66, slow(x, z, 190, 19)) || dug(x, z)) return; put(lowK, sL, low, x, z, 0.6 + 0.7 * b, zone(x, z, 27) * 0.75 + 0.25 * c, c, 0.14); });
      // ULTRA: in the cracks and on the ledges of the rock something small holds on, and rushes stand round the puddles
      if (tier > 1 && lowK.length) grid(2.2, 191, (x, z) => { if (at(x, z, 1) < 0.68 || H(2) > 0.20 * st(0.42, 0.62, slow(x, z, 100, 53)) || dug(x, z) || steep(x, z) > 1.15) return; put(lowK, sL, low, x, z, 0.5 + 0.6 * H(3), H(5), H(4), 0.4, 0.06); });
      if (tier > 1 && shore.length) grid(1.4, 211, (x, z) => { const pool = 1 - at(x, z, 1) * 2; if (pool < 0.10 || pool > 0.24 || H(2) > 0.60 * st(0.46, 0.62, slow(x, z, 80, 59)) || FA.kinds[cell(x, z)] === KD.PAD || dug(x, z)) return; put(shore, sS, low, x, z, 0.45 + 0.5 * H(3), H(5), H(4), 0.1, 0.05); });
      if (shore.length && FA.hasSea) grid(1.6, 71, (x, z) => { const y = groundY(C, -x / 8, z / 8), i = cell(x, z); if (y > 0.9) return; const a = H(2), b = H(3), c = H(4); if ( a > 0.75 * st(0.52, 0.68, slow(x, z, 90, 29)) || FA.kinds[i] === KD.PAD || dug(x, z)) return; let sea = false; for (let q = -1; q <= 1 && !sea; q++) for (let p = -1; p <= 1; p++) if (FA.kinds[((i >> 8) + q & 255) << 8 | ((i & 255) + p & 255)] === KD.SEA) sea = true; if (sea) put(shore, sS, low, x, z, 0.6 + 0.6 * b, b, c, -0.45); });      // (none on a quay)
      if (stone.length) grid(2, 91, few((x, z, a, b, c) => { const i = cell(x, z), kd = FA.kinds[i]; if (kd === KD.PAD) return; const loose = Math.max(0, at(x, z, 2) * 2 - 1), rock = at(x, z, 1) * 2 - 1.01, d = dug(x, z), wet = groundY(C, -x / 8, z / 8) < 0.8 && FA.hasSea && rock > 0.25; if (a > (d ? 0.5 : loose * loose * 0.50 + (kd === KD.SEA ? 0 : 0.004 + 0.05 * st(0.60, 0.75, slow(x, z, 110, 39))) + (wet ? 0.25 : 0))) return; const sl = steep(x, z); if (sl > 0.95 || (sl > 0.6 && c > 0.3)) return;      // nothing lies on a wall
        const size = 0.09 * Math.pow(d ? 5 : loose > 0.4 ? 13 : 9, Math.pow(b, 2.3)); put(stone, sR, st1, x, z, size, c, (a * 977) % 1, -1.2, 0.10 + 0.25 * sl, d ? 1 : 0);
        if (tier > 1 && size > 0.36) for (let q = 0; q < 6; q++) { const w = H(6 + q) * 6.2832, l = size * (0.95 + 0.9 * H(12 + q)), X = x + Math.sin(w) * l, Z = z + Math.cos(w) * l; if (FA.kinds[cell(X, Z)] !== KD.PAD) put(stone, sR, st1, X, Z, size * (0.10 + 0.26 * H(18 + q)), H(24 + q), H(30 + q), -1.2, 0.18 + 0.25 * sl, d ? 1 : 0); } }));      // (what has broken off lies round it)
      // sinter at the rim of a spring, arms out of a seam: in groups
      const solid = of('solid'), sG = sum(solid);
      if (solid.length) grid(2.4, 171, (x, z) => { const i = cell(x, z); if (FA.kinds[i] === KD.PAD || FA.kinds[i] === KD.SEA) return; const pool = 1 - at(x, z, 1) * 2, crack = 1 - at(x, z, 2) * 2; if (pool > 0.19 || H(2) > ((pool > 0.05 ? 0.20 : 0) + (crack > 0.35 ? 0.09 : 0) + 0.005) * st(0.44, 0.64, slow(x, z, 70, 47)) || free[i] < 90 || dug(x, z) || steep(x, z) > 0.45) return; put(solid, sG, st1, x, z, 0.45 + 0.60 * H(3), H(5), H(4), 0, 0.03); });
      // the machines of Darkworld's deck: in groups on the solid parts, never in a channel (sf_ground.js: chan()) or on a road
      const deck = of('deck'), sD = sum(deck), ch = (v) => { const q = v / 256 + 0.25; return Math.abs(q - Math.floor(q) - 0.5) * 256; };
      if (deck.length) grid(4, 121, few((x, z, a, b, c) => { if (a > 0.02 + 0.30 * st(0.50, 0.72, slow(x, z, 64, 43)) || FA.kinds[cell(x, z)] === KD.PAD || dug(x, z) || Math.min(ch(x), ch(z)) < 5) return; put(deck, sD, st1, x, z, 0.75 + 0.45 * b, c, (a * 977) % 1, -9); }));
      const y = hi < lo ? 0 : (lo + hi) / 2, t = { all: new Float32Array(all), low: new Float32Array(low), st: new Float32Array(st1), y, r: hi < lo ? 0 : TS * 0.72 + (hi - lo) / 2 + 3 }; this.tiles.set(tz * NT + tx, t); this.keep(tz * NT + tx, t.all); return t;
    }
    // squares nobody has planted yet, the nearest first, a few milliseconds of work a picture: all at once, after a new map or a change of quality, was a jolt of half a second. A scripted
    // scene, a frozen picture: at once. Gives 0 when nothing is missing
    plant(tx, tz, R, c, reach) {
      if (this.later.size) { const now = root.performance.now(); for (const [id, due] of this.later) if (now > due) { this.later.delete(id); this.tiles.delete(id); } }
      if (this.tiles.size >= NT * NT) { this.warm = true; return 0; } const L = this._need || (this._need = []); L.length = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = Math.hypot((tx + i + 0.5) * TS - c.x, (tz + j + 0.5) * TS - c.z); if (d - TS * 0.71 > reach) continue; const wx = ((tx + i) % NT + NT) % NT, wz = ((tz + j) % NT + NT) % NT; if (!this.tiles.has(wz * NT + wx)) L.push([d, wx, wz]); }
      if (!L.length) { this.warm = true; return 0; } L.sort((a, b) => a[0] - b[0]); const A = SF.app, all = A && (A.sceneRunning || A.freeze || A.scripted), t0 = root.performance.now(), ms = all ? 1e9 : this.warm ? 3 : 10;
      for (const q of L) { if (!this.tiles.has(q[2] * NT + q[1])) this.tile(q[1], q[2]); if (root.performance.now() - t0 > ms) break; } return L.length;
    }
    // cells x0 .. x0 + w - 1 were dug. What the ground has sunk away from goes at once; the square is planted anew, with stones in the cut, when the
    // digging there has rested for half a second (planting after every shot cost up to 3 ms a picture). A scripted scene: at once
    dug(x0, y0, w, h) {
      if (w > 200 || h > 200) { this.wipe(); return; } const A = SF.app, all = A && (A.sceneRunning || A.freeze || A.scripted), T = this.tiles, due = root.performance.now() + 500, C = SF.gfx.fields.cellTex.image.data;
      const mow = (L) => { let n = 0; for (let p = 0; p < L.length; p += 8) { if (L[p + 1] > groundY(C, -L[p] / 8, L[p + 2] / 8) + 0.3) continue; if (n !== p) for (let k = 0; k < 8; k++) L[n + k] = L[p + k]; n += 8; } return n === L.length ? L : L.slice(0, n); };
      for (let z = Math.floor((y0 * 8 - 12) / TS); z <= Math.floor(((y0 + h) * 8 + 12) / TS); z++) for (let x = Math.floor((-(x0 + w) * 8 - 12) / TS); x <= Math.floor((-x0 * 8 + 12) / TS); x++) {
        const id = ((z % NT + NT) % NT) * NT + ((x % NT + NT) % NT), t = T.get(id); if (!t) continue; if (all) { T.delete(id); continue; } const n0 = t.all.length; t.all = mow(t.all); if (t.all.length !== n0) this.keep(id, t.all); t.low = mow(t.low); t.st = mow(t.st); this.later.set(id, due); if (this._at) this._at.n = 99;
      }
    }
    // the map's own trees: their simple models step back while ours stand there (a ball far smaller than nothing: sf_objects.js finds it in no view)
    oldTrees(ours) {
      const O = SF.app && SF.app.objects; if (!O || !O.groups) return null; const W = P.FLORA[(this.look && this.look.graphics) || 'EARTH'] || P.FLORA.EARTH; for (const g of O.groups.values()) { const mine = ours && (W.map || []).some((K) => K.model === g.model); if (mine && g.r > 0) { g.own = g.r; g.r = -1e9; O.version++; } else if (!mine && g.own) { g.r = g.own; g.own = 0; O.version++; } } return O;
    }

    // ---- every picture: what stands in view, at which level
    update(camera, show) {
      this.setTier(SF.gfx.quality.ground); const on = show && this.kinds.length > 0 && this.readField(); this.group.visible = this.casters.visible = on; if (!on) return;
      // the ladder has taken a part of the plants away, or gives it back: that takes two seconds, and nobody sees one come or go
      const now = root.performance.now(), A = SF.app, want = SF.gfx.ease ? SF.gfx.ease.plants : 1, quick = !A || A.sceneRunning || A.freeze || A.holdRes; if (this.slim !== want) { this.slim += (want - this.slim) * (quick ? 1 : 1 - Math.exp(-Math.min(0.1, (now - (this._then || now)) / 1000) * 1.6)); if (Math.abs(this.slim - want) < 0.004) this.slim = want; this.U.uSlim.value.set(1 / this.slim, this.slim); SF.plantR.value = REACH[this.tier].tree[2] * this.slim; } this._then = now;
      const O = this.oldTrees(true), c = camera.position, S = this.store; this.U.uEye.value.copy(c); this.bowing(); const w = this._at, moved = !this.still(camera, O); if (this.far && S.hi > S.lo) { S.buf.updateRange.offset = S.lo * 8; S.buf.updateRange.count = (S.hi - S.lo) * 8; S.buf.needsUpdate = true; } if (!moved && w) return;
      const RT = REACH[this.tier], dTree = RT.tree[2], dMid = RT.tree[1], dLow = Math.max(RT.low[0], RT.shore[0], RT.floor[1]), dSt = Math.max(RT.stone[1], RT.deck[1], RT.solid[1]), dAll = Math.max(dMid, dLow, dSt), dCast = Math.max(RT.stone[3], RT.solid[3]), f = this.frustum.setFromProjectionMatrix(this._m.multiplyMatrices(this._wide, camera.matrixWorldInverse)), s = this._s, R = Math.ceil(dAll / TS), tx = Math.floor(c.x / TS), tz = Math.floor(c.z / TS), K = this.kinds, slim = 1 / this.slim;
      for (const k of K) { k.n0 = k.n1 = k.nc = 0; } const cp = (B, o, L, p) => { for (let z = 0; z < 8; z++) B[o + z] = L[p + z]; };
      // near by every plant goes on the list of its kind and level (what stands farther away, and all shadows, come from the list of the world: keep())
      const one = (L, p, seen) => {
        let dx = L[p] - c.x, dz = L[p + 2] - c.z; dx -= Math.round(dx / WORLD) * WORLD; dz -= Math.round(dz / WORLD) * WORLD; const y = L[p + 1] - c.y, e = Math.sqrt(dx * dx + dz * dz + y * y) * slim, k = K[L[p + 7]], a = k.a, b = k.b;
        if (seen) { if (a && e < a.to + SLACK && k.n0 < a.buf.count) cp(a.buf.array, k.n0++ * 8, L, p); if (b && e > b.from - SLACK && e < b.to + SLACK && k.n1 < b.buf.count) cp(b.buf.array, k.n1++ * 8, L, p); }
        if (k.cast && e < k.re[3] && k.nc < k.cast.instanceMatrix.count && L[p + 3] > 0.3) { const M = k.cast.instanceMatrix.array, o = k.nc++ * 16, sc = L[p + 3], co = L[p + 4] * sc, si = L[p + 5] * sc; M[o] = co; M[o + 1] = 0; M[o + 2] = -si; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = sc; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = si; M[o + 9] = 0; M[o + 10] = co; M[o + 11] = 0; M[o + 12] = c.x + dx; M[o + 13] = L[p + 1]; M[o + 14] = c.z + dz; M[o + 15] = 1; }
      };
      if (this.homes !== (O || this)) { this.homes = O || this; this.houses(); } const made = this.plant(tx, tz, Math.ceil(Math.min(dTree, WORLD * 0.72) / TS), c, dTree);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const dd = Math.hypot((tx + i + 0.5) * TS - c.x, (tz + j + 0.5) * TS - c.z) - TS * 0.71; if (dd > dAll + SLACK) continue; const wx = ((tx + i) % NT + NT) % NT, wz = ((tz + j) % NT + NT) % NT, t = this.tiles.get(wz * NT + wx);
        if (!t || !t.r) continue; s.center.set((tx + i + 0.5) * TS, t.y, (tz + j + 0.5) * TS); s.radius = t.r + SLACK; const seen = f.intersectsSphere(s); if (seen && dd < dMid + SLACK) for (let p = 0, L = t.all; p < L.length; p += 8) one(L, p, true);
        if (dd < dLow + SLACK && seen) for (let p = 0, L = t.low; p < L.length; p += 8) one(L, p, true); if (dd < dSt && (seen || dd < dCast)) for (let p = 0, L = t.st; p < L.length; p += 8) one(L, p, seen);
      }
      if (O) for (const k of K) if (k.K.where === 'map') {
        const g = O.groups.get(k.K.model), E = g && g.entries; if (!E) continue; const all = E.length; if (k.src !== E || k.cnt !== all) { k.src = E; k.cnt = all; const L = k.ent = new Float32Array(all * 8); E.forEach((e, i) => { const a = e.seed * 44, v = (e.seed * 7.31) % 1; L.set([e.sx, e.z * SF.CELL, e.sz, 0.94 + 0.10 * v, Math.cos(a), Math.sin(a), (e.seed * 17.7) % 1, k.i], i * 8); }); this.keep('map' + k.i, L); }
        const L = k.ent, far = (k.b ? k.b.to : k.a ? k.a.to : 0) + SLACK; for (let p = 0; p < L.length; p += 8) { let x = L[p], z = L[p + 2]; x -= Math.round((x - c.x) / WORLD) * WORLD; z -= Math.round((z - c.z) / WORLD) * WORLD; if (Math.abs(x - c.x) > far || Math.abs(z - c.z) > far) continue; s.center.set(x, L[p + 1] + k.mid, z); s.radius = k.rad * 1.1 + SLACK; one(L, p, f.intersectsSphere(s)); }
      }
      if (made) this._at.n = 99; const send = (b, n) => { b.updateRange.offset = 0; b.updateRange.count = n * 8; if (n) b.needsUpdate = true; };
      for (const k of K) { k.lv.forEach((l) => { const n = l.l ? k.n1 : k.n0; l.me.geometry.instanceCount = n; l.me.visible = n > 0; send(l.buf, n); }); if (k.cast) { k.cast.count = k.nc; k.cast.visible = k.nc > 0; k.cast.instanceMatrix.updateRange.count = k.nc * 16; if (k.nc) k.cast.instanceMatrix.needsUpdate = true; } }
      if (this.far) { this.far.geometry.instanceCount = S.n; this.far.visible = this.shade.visible = S.n > 0; if (S.hi > S.lo) { S.buf.updateRange.offset = S.lo * 8; S.buf.updateRange.count = (S.hi - S.lo) * 8; S.buf.needsUpdate = true; } }
      this.count = { far: this.far ? S.n : 0, near: K.reduce((a, k) => a + k.n0, 0), mid: K.reduce((a, k) => a + k.n1, 0), cast: K.reduce((a, k) => a + k.nc, 0), tiles: this.tiles.size }; this._at.size = this.tiles.size;
    }
    // the lists hold a little more than the view shows: they serve for the next pictures too, until the eye has turned a degree and a half, gone SLACK units or something else has changed
    still(camera, O) {
      const w = this._at || (this._at = { p: new THREE.Vector3(1e9, 0, 0), q: new THREE.Quaternion(), m: new THREE.Matrix4(), key: '', n: 0 }), P = camera.projectionMatrix, key = this.tier + ' ' + this.made + ' ' + (O ? O.count + O.list.length * 1e4 : 0);
      if (++w.n < 7 && w.key === key && w.size === this.tiles.size && w.map === O && w.m.equals(P) && w.p.distanceToSquared(camera.position) < SLACK * SLACK && Math.abs(w.q.dot(camera.quaternion)) > 0.999915) return true;
      w.n = 0; w.key = key; w.map = O; w.m.copy(P); w.p.copy(camera.position); w.q.copy(camera.quaternion); this._wide = (this._wide || new THREE.Matrix4()).copy(P); this._wide.elements[0] /= 1.075; this._wide.elements[5] /= 1.075; return false;
    }
    // what pushes the plants: the ship when it flies low, blasts (each as a gust that runs outward and dies)
    bowing() {
      { const w = SF.gfx.weather && SF.gfx.weather.wind, v = this.U.uWindV.value; if (w && (w[0] || w[1])) { const l = Math.hypot(w[0], w[1]), z = Math.min(0.40, 0.095 + 0.031 * l); v.x = w[0] / l; v.y = w[1] / l; v.w = 40 + 9 * l; v.z += (z - v.z) * (Math.abs(z - v.z) < 0.001 ? 1 : 0.03); } }      // the wind of the clouds and of the rain (sf_weather.js): in a storm the woods lie over
      const B = this.U.uBow.value, app = SF.app, t = root.performance.now() / 1000, s = app && app.ship, v = app && app._v; let n = 0;
      if (s && !s.dead && v && v.pos && app.mode === 'flight') { const up = v.pos.y - this.world.meshHeight(-v.pos.x / 8, v.pos.z / 8); if (up < 14) B[n++].set(v.pos.x, v.pos.z, 5 + up * 0.8, (1 - Math.max(0, up) / 14) * (0.30 + 0.9 * Math.min(1, Math.max(0, s.thrust_control || 0) / 1024))); }
      this.bows = this.bows.filter((b) => t - b.t < b.life); for (const b of this.bows) { if (n > 7) break; const a = (t - b.t) / b.life; B[n++].set(b.x, b.z, b.r * (0.35 + 0.65 * Math.sqrt(a)), b.k * (1 - a) * (1 - a)); } for (; n < 8; n++) B[n].set(0, 0, 0, 0);
    }
    gust(x, z, r, k, life) { this.bows.unshift({ x, z, r, k, life: life || 1.2, t: root.performance.now() / 1000 }); if (this.bows.length > 12) this.bows.length = 12; }
  }
  SF.Flora = Flora; SF.PLANT_GLSL = { HEAD_VS, LEAF_LIGHT, DOTS, onGround };
})(typeof window !== 'undefined' ? window : globalThis);
