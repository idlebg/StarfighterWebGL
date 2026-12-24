// sf_flora.js — where plants and stones stand, and how they are drawn on HIGH and ULTRA (sf_scatter.js owns it; LOW keeps the old bushes).
//   places    once a map the relief's answer (uGeoB: what grows, rubble, bare rock, and how far the ground lies under the simulation's) comes back
//             from the graphics card, 1024 x 1024. From it every square of 32 x 32 units gets its lists on first sight: woods with their
//             big trees in the middle and bushes at the edge, single bushes, low things in the open, reeds at the shore, stones at the foot of
//             the cliffs. Whole-number hashes of the place, so a square looks the same whenever it is made (C37). Digging clears its square
//   map trees the trees that are objects of the map (they can be hit) stand where sf_objects.js has them, drawn from the same species inside their
//             collision boxes; on LOW its own simple trees come back
//   levels    near: branches and leaves; middle: fewer, larger cards; far: one card with 16 baked views. Which of them a plant shows depends on
//             its distance alone, one fades into the next by a pattern of dots that fit into each other, nothing jumps
//   wind      the wind bends stems and lets leaves flutter; ships that pass low and explosions push them away (uBow, filled here every frame)
// Look only: nothing here can be hit or touches the simulation (C29); Math.random is not used, SF.rng never. invented.
(function (root) {
  'use strict';
  const SF = root.SF, P = SF.PLANTS, TS = 32, NT = 64, F = 1024, WORLD = 2048;      // side of a square, squares round the world, texels of the field
  const SLACK = 2.5;                              // so many units the eye may go before the lists are made anew
  // how far each level of a kind shows (units): near, middle, far picture, shadow. By quality (0 LOW, 1 HIGH, 2 ULTRA)
  // LOW (0) draws them as pictures, and as a few large cards right in front of the ship: hardly any triangles, where its old bushes took two million
  const REACH = [
    { tree: [0, 34, 330, 0], bush: [0, 26, 240, 0], low: [0, 0, 0, 0], shore: [0, 0, 0, 0], stone: [0, 90, 0, 0], deck: [0, 150, 0, 0], map: [0, 110, 1900, 0] },
    { tree: [27, 82, 470, 95], bush: [22, 62, 330, 62], low: [46, 0, 0, 0], shore: [80, 0, 0, 0], stone: [20, 120, 0, 46], deck: [40, 230, 0, 80], map: [64, 210, 1900, 430] },
    { tree: [66, 180, 900, 240], bush: [54, 140, 620, 150], low: [120, 0, 0, 0], shore: [170, 0, 0, 0], stone: [46, 240, 0, 130], deck: [90, 520, 0, 170], map: [150, 480, 1900, 800] }];

  // ---- shaders. Instances: iA = place (0..2048 in x and z, any copy of the world), size; iB = turn (cos, sin), tint 0..1, kind
  const HEAD_VS = /* glsl */`
    attribute vec4 iA, iB; uniform float uTime; uniform vec4 uBow[8], uWindV, uFade;      // uBow: x, z, reach, strength; uWindV: direction, strength; uFade: comes in from .. to, goes out from .. to (units)
    uniform sampler2D uMacro, uGeoB;
    vec3 herePos() { vec3 p = iA.xyz; p.xz += floor((cameraPosition.xz - p.xz) / 2048.0 + 0.5) * 2048.0; return p; }
    vec2 fadeOf(vec3 p, vec4 f) { float d = distance(p, cameraPosition); return vec2(smoothstep(f.x, f.y, d), 1.0 - smoothstep(f.z, f.w, d)); }      // how much of it has come in, how much has not yet gone
    // the wind over the land: gusts that travel, and what pushes a plant away. h: height over the foot, b: how far it gives
    vec2 bend(vec2 xz, float h, float b, float ph) {
      vec2 w = uWindV.xy; float g = textureLod(uMacro, (xz * 7.0 - floor(w * 64.0 + 0.5) / 64.0 * uTime * 60.0) / 2048.0, 0.0).r, g2 = sin(uTime * 1.9 + ph * 6.28 + dot(xz, vec2(0.21, 0.17))); vec2 o = w * (uWindV.z * (smoothstep(0.32, 0.72, g) * 1.3 + 0.10 * g2)) * b;
      for (int i = 0; i < 8; i++) { vec4 q = uBow[i]; if (q.w == 0.0) continue; vec2 d = xz - q.xy; d -= floor(d / 2048.0 + 0.5) * 2048.0; float l = length(d); if (l < q.z) { float k = 1.0 - l / q.z; o += d / max(l, 0.3) * (q.w * k * k * b * (1.0 + 0.35 * sin(uTime * 17.0 + ph * 6.28 + l))); } }
      float m = length(o); return m > 0.9 ? o * (0.9 / m) : o;
    }`;
  const PLANT_VS = HEAD_VS + /* glsl */`
    attribute vec4 aP; uniform float uStiff, uTall; varying vec3 vWorldPos, vN; varying vec2 vUv; varying vec4 vX; varying vec3 vF;
    void main() {
      vec3 b = herePos(), p = position; float s = iA.w; vec2 f = fadeOf(b, uFade); p.xz = vec2(p.x * iB.x + p.z * iB.y, p.z * iB.x - p.x * iB.y); vN = vec3(normal.x * iB.x + normal.z * iB.y, normal.y, normal.z * iB.x - normal.x * iB.y);
      vec2 o = bend(b.xz, p.y, aP.z * uStiff, aP.y) * uTall; p.xz += o; p.y -= dot(o, o) / max(uTall, 0.1) * 0.45;
      p += vN * (aP.w * min(uStiff, 0.4) * 0.030 * sqrt(uTall) * sin(uTime * (6.0 + 3.0 * aP.y) + aP.y * 43.0) * (0.4 + uWindV.z * 2.0));
      vUv = uv; vX = vec4(aP.x, aP.w, p.y * s, iB.z); vF = vec3(f, textureLod(uGeoB, (vec2(-b.x, b.z) / 8.0 + 0.5) / 256.0, 1.0).a); vWorldPos = b + p * s; gl_Position = f.x * f.y <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
    }`;
  // the light on leaves: soft round the edge of the shade, bright where the sun comes through. sun: the relief's own shade over the place
  const LEAF_LIGHT = /* glsl */`
    vec3 leafLight(vec3 alb, vec3 N, vec3 V, vec3 wp, float ao, float thru, float gloss, float sun) {
      vec2 vis = sunVis(wp, vec3(0.0, 1.0, 0.0)); vis.x *= sun; vec4 li = texture(uLightTex, cellUv(wp)); float nl = dot(N, uSun1Dir), w = max(0.0, (nl + 0.30) / 1.30), bk = pow(max(dot(-V, uSun1Dir), 0.0), 3.0); ao *= 0.35 + 0.65 * li.b;
      vec3 c = uSunCol * vis.x * (alb * (w * mix(0.45, 1.0, ao)) + alb * vec3(1.35, 1.40, 0.70) * (thru * ao * (max(0.0, 0.35 - nl * 0.5) * 0.45 + bk * 1.1)));
      c += alb * uSun2Col * vis.y * max(dot(N, uSun2Dir), 0.0) * ao;
      #if SF_TIER > 1
        vec4 gi = bounce(wp); c += alb * (ambient(N) * min(ao, mix(1.0, gi.a, 0.6)) + gi.rgb * 0.8);
      #else
        c += alb * ambient(N) * ao;
      #endif
      vec3 H = normalize(uSun1Dir + V); float nv = max(dot(N, V), 0.05); c += uSunCol * vis.x * w * min(ggx(max(dot(N, H), 0.0), mix(0.30, 0.03, gloss)), 12.0) * mix(0.010, 0.05, gloss); if (gloss > 0.3) c += envPart(vec3(0.04), 0.2, nv) * envRefl(reflect(-V, N), 0.2) * gloss * ao;
      return c + alb * (pointLights(wp, N) + lavaLight(wp, N));
    }`;
  // two levels stand in for each other by a pattern of dots: what one leaves out the other draws
  const DOTS = /* glsl */`
    // snow on a tree: near by it lies on what looks up; from afar, where a branch is less than a pixel, the whole tree is a mixture of snow and needles, or it stood there like a black peg
    float snowOn(float much, float up, float open, vec3 p) { float k = smoothstep(24.0, 150.0, distance(p, uCamPos)); return much * max(smoothstep(mix(0.25, -0.05, k), mix(0.65, 0.45, k), up * 0.6 + open * 0.55), 0.50 * k); }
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
  const PLANT_FS = LEAF_LIGHT + DOTS + /* glsl */`
    varying vec3 vWorldPos, vN, vF; varying vec2 vUv; varying vec4 vX; uniform sampler2D uLeafC, uLeafN; uniform vec3 uTint, uTint2; uniform vec4 uKind;      // uKind: gloss, snow, bark tint, height of a map tree
    void main() {
      vec4 t = texture(uLeafC, vUv); float a = t.a; if (vX.y > 0.5) a = clamp((a - 0.40) / max(fwidth(a), 0.08) + 0.5, 0.0, 1.0); else a = 1.0; if (a < CUT || gone(vF.xy)) discard;
      vec3 wp = vWorldPos, V = uCamPos - wp; float dist = length(V); V /= dist; vec4 n4 = texture(uLeafN, vUv); vec2 nt = n4.xy / max(t.a, 0.05) * 2.0 - 1.0;
      vec3 dx = dFdx(wp), dy = dFdy(wp); vec2 ux = dFdx(vUv), uy = dFdy(vUv); vec3 T = dx * uy.y - dy * ux.y, B = dy * ux.x - dx * uy.x; float k = 1.0 / max(sqrt(max(dot(T, T), dot(B, B))), 1e-6); vec3 N = normalize(normalize(vN) + (T * nt.x + B * nt.y) * k * mix(0.75, 0.30, smoothstep(20.0, 120.0, dist)) * vX.y + (1.0 - vX.y) * (T * nt.x) * k * 0.5);
      vec3 alb = toLin(t.rgb / max(t.a, 0.05)); if (vX.y > 0.5) { alb *= mix(uTint, uTint2, vX.w) * 0.66; alb = mix(vec3(dot(alb, vec3(0.30, 0.59, 0.11))), alb, 0.86); } else alb *= mix(vec3(1.0), vec3(1.9, 1.95, 2.0), uKind.z); alb *= 0.82 + 0.36 * fract(vX.w * 7.31);
      float sn = snowOn(uKind.y, N.y, vX.x, wp); alb = mix(alb, vec3(0.62, 0.68, 0.76), sn);
      gl_FragColor = vec4(applyAtmosphereFog(leafLight(alb, N, V, wp, vX.x * mix(0.55, 1.0, smoothstep(0.0, 0.35, vX.z)), vX.y * n4.z / max(t.a, 0.05) * (1.0 - sn), uKind.x, vF.z), wp), RESTLESS(a, wp));
    }`;
  // the far picture: a card toward the camera. uVar: for each kind the radius of its picture, height of its middle, row, how far it gives
  const FAR_VS = HEAD_VS + /* glsl */`
    uniform vec4 uVar[16]; uniform float uRows; uniform vec3 uTintA[16], uTintB[16]; uniform vec4 uKindA[16], uFadeA[16]; varying vec3 vWorldPos, vTint, vF; varying vec4 vUv, vX; varying vec2 vTurn; varying vec4 vK;
    void main() {
      vec3 b = herePos(); int v = int(iB.w + 0.5); vec4 q = uVar[v]; float s = iA.w; vec2 f = fadeOf(b, uFadeA[v]); vec3 c = b + vec3(0.0, q.y * s, 0.0), D = normalize(cameraPosition - c), R = normalize(vec3(D.z, 0.0, -D.x)), Up = cross(D, R);
      vec2 e = position.xy; vec3 p = R * (e.x * q.x * s) + Up * (e.y * q.x * s); vec2 o = bend(b.xz, 1.0, q.w * max(0.0, 0.5 + 0.5 * e.y), iB.z) * q.y * 2.0; p.xz += o * s;
      vec2 l = vec2(D.x * iB.x - D.z * iB.y, D.x * iB.y + D.z * iB.x); float th = atan(l.y, l.x) / 6.2831853 * 8.0, k0 = floor(th), w = th - k0, el = D.y > 0.40 ? 1.0 : 0.0; vec2 cell = vec2(1.0 / 8.0, 1.0 / uRows), u = vec2(e.x * 0.48 + 0.5, e.y * 0.48 + 0.5); float row = q.z * 2.0 + el;
      vUv = vec4((vec2(mod(k0, 8.0), row) + u) * cell, (vec2(mod(k0 + 1.0, 8.0), row) + u) * cell); vX = vec4(w, iB.z, u.y, 0.0); vF = vec3(f, textureLod(uGeoB, (vec2(-b.x, b.z) / 8.0 + 0.5) / 256.0, 2.0).a); vTurn = iB.xy; vTint = mix(uTintA[v], uTintB[v], iB.z) * (0.82 + 0.36 * fract(iB.z * 7.31)); vK = uKindA[v]; vWorldPos = c + p; gl_Position = f.x * f.y <= 0.0 || q.x == 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
    }`;
  const FAR_FS = LEAF_LIGHT + DOTS + /* glsl */`
    varying vec3 vWorldPos, vTint, vF; varying vec4 vUv, vX; varying vec2 vTurn; varying vec4 vK; uniform sampler2D uImpC, uImpN;
    void main() {
      float w = smoothstep(0.2, 0.8, vX.x); vec4 t = mix(texture(uImpC, vUv.xy), texture(uImpC, vUv.zw), w); float a = t.a; a = clamp((a - 0.30) / max(fwidth(a), 0.12) + 0.5, 0.0, 1.0); if (a < CUT || gone(vF.xy)) discard;
      vec4 n = mix(texture(uImpN, vUv.xy), texture(uImpN, vUv.zw), w) / max(t.a, 0.05); vec3 N = n.xyz * 2.0 - 1.0; N = normalize(vec3(N.x * vTurn.x + N.z * vTurn.y, N.y, N.z * vTurn.x - N.x * vTurn.y));
      vec3 wp = vWorldPos, V = normalize(uCamPos - wp), c0 = t.rgb / max(t.a, 0.05), alb = toLin(c0); float leaf = smoothstep(-0.06, 0.03, c0.g - c0.r); alb = mix(alb, mix(vec3(dot(alb, vec3(0.30, 0.59, 0.11))), alb, 0.86) * vTint * 0.66, leaf); float sn = snowOn(vK.y, N.y, n.a, wp); n.a = mix(n.a, max(n.a, 0.80), sn); alb = mix(alb, vec3(0.62, 0.68, 0.76), sn);
      gl_FragColor = vec4(applyAtmosphereFog(leafLight(alb, N, V, wp, n.a, 0.7 * (1.0 - sn), vK.x, vF.z), wp), RESTLESS(a, wp));
    }`;
  // stones take the colour of the beds of rock above them; moss, snow or crust lies on top, earth at the foot
  const STONE_VS = SF.BEDWARP + HEAD_VS + /* glsl */`
    attribute vec4 aP; uniform sampler2D uBeds; uniform highp sampler2D uGeoA; uniform vec4 uKind; varying vec3 vWorldPos, vN, vF, vBed, vP; varying vec4 vX; flat varying float vDug;
    void main() {      // iB.z: tint, + 1 where the ground was dug
      vec3 b = herePos(), p = position; float s = iA.w, tint = fract(iB.z); vDug = step(1.0, iB.z); vec2 f = fadeOf(b, uFade), wuv = (vec2(-b.x, b.z) / 8.0 + 0.5) / 256.0; vP = p * s + vec3(tint * 37.0, tint * 11.0, 0.0); p.xz = vec2(p.x * iB.x + p.z * iB.y, p.z * iB.x - p.x * iB.y); vN = vec3(normal.x * iB.x + normal.z * iB.y, normal.y, normal.z * iB.x - normal.x * iB.y);
      vec2 lie = textureLod(uGeoA, wuv, 3.0).rg * 0.9; p.y += dot(p.xz, lie); vN = vec3(vN.x - lie.x * vN.y, vN.y, vN.z - lie.y * vN.y);      // it lies as the slope lies
      float by = b.y + BEDWARP(textureLod(uMacro, wuv, 0.0)) + 2.0 + 9.0 * tint; vBed = uKind.x > 2.5 ? vec3(aP.y) : textureLod(uBeds, vec2((by - (Y0)) / HH, 0.5), 3.0).rgb; vX = vec4(aP.x, tint, position.y, s); vF = vec3(f, textureLod(uGeoB, wuv, 0.0).a); vWorldPos = b + p * s; gl_Position = f.x * f.y <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
    }`.replace('Y0', SF.BEDS.Y0.toFixed(1)).replace('HH', SF.BEDS.H.toFixed(1));
  const STONE_FS = DOTS + /* glsl */`
    varying vec3 vWorldPos, vN, vF, vBed, vP; varying vec4 vX; flat varying float vDug; uniform highp sampler2DArray uMats; uniform sampler2D uBurn; uniform vec3 uRockT, uSoilT, uTopC; uniform vec4 uKind;      // uKind: 0 rock 1 ice 2 shell, how much lies on top, its roughness, -
    void main() {
      if (gone(vF.xy)) discard; vec3 wp = vWorldPos, V = uCamPos - wp; float dist = length(V); V /= dist; vec3 N = normalize(vN), w = pow(abs(N), vec3(4.0)); w /= w.x + w.y + w.z; vec3 q = vP * 0.55; vec4 c = vec4(0.0); vec3 n = vec3(0.0); float ao = 1.0;
      c = texture(uMats, vec3(q.zy, 2.0)) * w.x + texture(uMats, vec3(q.xz, 2.0)) * w.y + texture(uMats, vec3(q.xy, 2.0)) * w.z;
      if (dist < 60.0) { vec4 a = texture(uMats, vec3(q.zy, 10.0)), b = texture(uMats, vec3(q.xz, 10.0)), d = texture(uMats, vec3(q.xy, 10.0)); n = vec3(0.0, a.y * 2.0 - 1.0, a.x * 2.0 - 1.0) * w.x + vec3(b.x * 2.0 - 1.0, 0.0, b.y * 2.0 - 1.0) * w.y + vec3(d.x * 2.0 - 1.0, d.y * 2.0 - 1.0, 0.0) * w.z; ao = a.w * w.x + b.w * w.y + d.w * w.z; N = normalize(N + n * 0.7 * (1.0 - smoothstep(30.0, 60.0, dist))); }
      vec3 col = toLin(c.rgb); float lum = dot(col, vec3(0.30, 0.59, 0.11)), rough = 0.86; col = mix(col * uRockT, vBed * (0.30 + lum * 2.9), 0.80) * (0.75 + 0.5 * vX.y);
      if (uKind.x > 0.5 && uKind.x < 1.5) { col = mix(vec3(0.16, 0.36, 0.52), vec3(0.62, 0.74, 0.82), smoothstep(0.25, 0.75, c.a + (vX.y - 0.5) * 0.3)); rough = 0.22; }
      if (uKind.x > 1.5) rough = 0.30; float metal = 0.0; vec3 lamp = vec3(0.0);
      if (uKind.x > 2.5) {      // a machine: painted steel, worn at its edges, small lamps
        col = vec3(0.088, 0.092, 0.106) * (0.55 + 0.9 * vX.y) * (0.75 + 0.5 * lum * 3.0); rough = 0.42; metal = 0.35; float k = floor(vBed.x + 0.5);
        lamp = k < 0.5 ? vec3(0.0) : k < 1.5 ? vec3(0.10, 0.78, 1.0) * 6.0 : k < 2.5 ? vec3(1.0, 0.42, 0.06) * 3.4 : vec3(1.0, 0.05, 0.04) * (9.0 * smoothstep(0.55, 0.75, sin(uTime * 2.4 + vX.y * 40.0) * 0.5 + 0.5)); if (k > 0.5) col = vec3(0.02);
      }
      float top = uKind.y * smoothstep(0.40, 0.78, N.y + (c.a - 0.5) * 0.5); col = mix(col, uTopC * (0.75 + 0.5 * c.a), top); rough = mix(rough, uKind.z, top);
      float foot = 1.0 - smoothstep(0.02, 0.30, vX.z); col = mix(col, uSoilT * vec3(0.105, 0.075, 0.050), foot * 0.55 * max(1.0 - uKind.x, 0.0)); vec2 burn = texture(uBurn, cellUv(wp)).rg; col *= 1.0 - mix(0.66, 0.26, vDug) * burn.g;      // as sooty as the ground it lies on (sf_ground.js: ash)
      vec4 li = texture(uLightTex, cellUv(wp)); vec3 fill = col * uSunCol * (smoothstep(-3.4, -0.75, wp.y - li.r) * 0.10); col = fill + lamp + shade(col, rough, metal, N, N * 0.35 + vec3(0.0, 0.65, 0.0) + uSun1Dir * (vF.z - 1.0), V, wp, vX.x * mix(0.6, 1.0, ao) * (0.45 + 0.55 * smoothstep(0.0, 0.4, vX.z)));
      gl_FragColor = vec4(applyAtmosphereFog(col, wp), 1.0);
    }`;
  // baking a far picture: the plant from one side, into its field of the atlas
  const BAKE_VS = /* glsl */`
    attribute vec4 aP; uniform vec4 uView, uAt; uniform vec2 uR; varying vec3 vN; varying vec2 vUv; varying vec2 vX;      // uView: cos, sin of the side, cos, sin of the height; uAt: field (0..1), uR: radius, middle
    void main() { vec3 p = position - vec3(0.0, uR.y, 0.0), D = vec3(uView.x * uView.z, uView.w, uView.y * uView.z), R = vec3(uView.y, 0.0, -uView.x), U = cross(D, R); vN = normal; vUv = uv; vX = aP.xw; vec2 q = vec2(dot(p, R), dot(p, U)) / uR.x * 0.96 * 0.5 + 0.5; gl_Position = vec4((uAt.xy + q * uAt.zw) * 2.0 - 1.0, -dot(p, D) / (uR.x * 4.0), 1.0); }`;
  const BAKE_FS = /* glsl */`
    layout(location = 1) out highp vec4 outN; varying vec3 vN; varying vec2 vUv, vX; uniform sampler2D uLeafC;
    void main() { vec4 t = texture(uLeafC, vUv); if (vX.y > 0.5 && t.a < 0.45) discard; vec3 c = t.rgb / max(t.a, 0.05); gl_FragColor = vec4(c, 1.0); outN = vec4(normalize(vN) * 0.5 + 0.5, vX.x); }`;
  // the field: what the relief says about growth, bare rock, loose stuff, and how far the drawn ground lies under the simulation's
  const FIELD_FS = /* glsl */`varying vec2 vUv; uniform highp sampler2D uGeoA; uniform sampler2D uGeoB; uniform float uLod; void main() { vec4 b = textureLod(uGeoB, vUv, uLod); gl_FragColor = vec4(b.b, max(b.r * 2.0 - 1.01, 0.0), b.g, -textureLod(uGeoA, vUv, uLod).a / 0.8); }`;

  const hash = (x, y, k) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 2654435761); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  const st = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // slow noise over the land, whole cells round the world: which kind rules here
  const slow = (x, z, per, k) => { const u = x / WORLD * per, v = z / WORLD * per, i = Math.floor(u), j = Math.floor(v), a = st(0, 1, u - i), b = st(0, 1, v - j), h = (p, q) => hash(((p % per) + per) % per, ((q % per) + per) % per, k); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };

  // the drawn ground on the processor's side: the bytes of the cell texture, exactly meshY() of sf_fields.js
  function groundY(C, x, y) { const cx = Math.floor(x), cy = Math.floor(y), u = x - cx, v = y - cy, at = (i, j) => { const k = (((cy + j & 255) << 8) | (cx + i & 255)) * 4; return C[k] - 17 - C[k + 1] / 15; }; return u + v <= 1 ? at(0, 0) + (at(1, 0) - at(0, 0)) * u + (at(0, 1) - at(0, 0)) * v : at(1, 1) + (at(0, 1) - at(1, 1)) * (1 - u) + (at(1, 0) - at(1, 1)) * (1 - v); }

  class Flora {
    constructor(scene) {
      this.group = new THREE.Group(); this.group.name = 'flora'; this.group.visible = false; scene.add(this.group); this.scene = scene; this.kinds = []; this.tiles = new Map(); this.later = new Map(); this.seen = -1; this.world = null; this.tier = -1; this.bows = []; this.far = null;
      this.U = { uBow: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uWindV: { value: new THREE.Vector4(0.8, 0.6, 0.16, 0) } }; this.frustum = new THREE.Frustum(); this._m = new THREE.Matrix4(); this._s = new THREE.Sphere();
      this.casters = new THREE.Group(); this.casters.name = 'objects'; this.casters.visible = false; scene.add(this.casters);      // the name keeps sf_taa.js from taking them for things that move
    }
    // the quality changed: other distances
    setTier(t) { if (t === this.tier) return; this.tier = t; this.tiles.clear(); SF.plantR.value = REACH[t].tree[2]; if (this.world) this.build(); }
    setWorld(world, look) { this.tier = SF.gfx.quality.ground; SF.plantR.value = REACH[this.tier].tree[2]; this.world = world; this.look = look; this.tiles.clear(); this.seen = -1; this.layer = null; this.warm = false; this.build(); }

    // ---- a world: its kinds as triangles, their far pictures
    build() {
      const r = SF.gfx.renderer, name = (this.look && this.look.graphics) || 'EARTH'; if (this.made === name + this.tier) return; this.clear(); this.made = name + this.tier;
      const W = P.FLORA[name] || P.FLORA.EARTH, G = SF.gfx.sharedUniforms, atlas = this.atlas || (this.atlas = P.makeAtlas(r)), T = SF.gfx.tex, geoB = SF.geology().uB, near = SF.gfx.noReflect, tier = this.tier;
      const geo = (m) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(m.U, 2)); g.setAttribute('aP', new THREE.BufferAttribute(m.X, 4)); g.setIndex(new THREE.BufferAttribute(m.I, 1)); return g; };
      const inst = (g, cap) => { const a = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 8), 8); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(a, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(a, 4, 4)); g.instanceCount = 0; return a; };
      this.kinds = W.list.concat(W.stones || [], W.deck || [], W.map || []).map((K, i) => {
        const re = REACH[tier][K.where], stone = K.where === 'stone' || K.where === 'deck', sk = stone ? null : P.skeleton(K.k, K.seed, K.h, { wide: K.wide, fine: (K.fine || 1) * (tier > 1 || !K.fine ? 1 : 0.55) }), M = [0, 1, 2].map((l) => (K.where === 'deck' ? P.gadget(K.k, l) : stone ? P.stone(K.seed, [3, 1, 0][l], K.flat, K.cuts) : P.mesh(sk, l))), t = K.tint || [1, 1, 1], t2 = K.tint2 || t.map((v, j) => v * [1.18, 1.08, 0.92][j]), stiff = K.stiff === undefined ? 1 : K.stiff;
        const u = stone ? { uKind: { value: new THREE.Vector4(K.look || 0, K.top ? K.top[3] : 0, K.top ? K.top[4] : 0.9, 0) }, uTopC: { value: new THREE.Vector3(...(K.top || [0, 0, 0])) }, uRockT: this.tint.uRockT, uSoilT: this.tint.uSoilT, uMats: { value: T.mats }, uBeds: { value: SF.geology().beds }, uBurn: { value: SF.burn.tex }, uGeoA: SF.geology().uA }
          : { uTint: { value: new THREE.Vector3(...t) }, uTint2: { value: new THREE.Vector3(...t2) }, uKind: { value: new THREE.Vector4(K.gloss || 0, K.snow || 0, K.pale || 0, 0) }, uStiff: { value: stiff }, uTall: { value: K.h }, uLeafC: { value: atlas.texture[0] }, uLeafN: { value: atlas.texture[1] } };
        const lv = [0, 1].filter((l) => re[l] > 0).map((l) => {
          const g = geo(M[l]), cap = K.where === 'low' || K.where === 'shore' ? 7000 : stone && l ? 6000 : K.where === 'map' ? 500 : 1800, buf = inst(g, cap), end = re[l], from = l ? re[0] : 0, soft = re[1] ? 0.86 : 0.62;
          const mat = new THREE.ShaderMaterial({ vertexShader: stone ? STONE_VS : PLANT_VS, fragmentShader: SF.gfx.GLSL_COMMON + (stone ? STONE_FS : PLANT_FS), side: stone ? THREE.FrontSide : THREE.DoubleSide, alphaToCoverage: !stone, uniforms: G({ ...u, ...this.U, uMacro: { value: T.macro }, uGeoB: geoB, uFade: { value: new THREE.Vector4(from ? from * 0.86 : -2, from || -1, end * soft, end) } }) });
          const me = new THREE.Mesh(g, mat); me.frustumCulled = false; me.name = 'flora ' + K.k + l; this.group.add(me); if (tier < 2 || !l) near.push(me); return { me, buf, l, from: from * 0.86, to: end };      // the mirror goes without what is small in it
        });
        // the body for the shadow maps: only the sun's camera sees it (layer 1)
        let cast = null; if (re[3]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(M[2].P, 3)); g.setIndex(new THREE.BufferAttribute(M[2].I, 1)); cast = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), tier > 1 ? 800 : 300); cast.layers.set(1); cast.frustumCulled = false; cast.count = 0; this.casters.add(cast); }
        return { K, i, lv, a: lv.find((v) => !v.l), b: lv.find((v) => v.l), cast, re, m0: M[0], far: !!re[2], rad: Math.max(M[0].rad, M[0].top * 0.56) * 1.04, mid: M[0].top * 0.5, stiff, t, t2, ent: null };
      });
      if (this.kinds.some((k) => k.far)) this.farPictures(r, atlas);
    }
    clear() {
      this.made = ''; const near = SF.gfx.noReflect; for (const k of this.kinds) { for (const l of k.lv) { this.group.remove(l.me); l.me.geometry.dispose(); l.me.material.dispose(); const i = near.indexOf(l.me); if (i >= 0) near.splice(i, 1); } if (k.cast) { this.casters.remove(k.cast); k.cast.geometry.dispose(); k.cast.material.dispose(); k.cast.dispose(); } }
      if (this.far) { this.group.remove(this.far); this.far.geometry.dispose(); this.far.material.dispose(); this.imp.dispose(); this.far = null; } this.kinds = [];
    }
    farPictures(r, atlas) {
      const V = this.kinds.filter((k) => k.far), rows = Math.max(2, V.length * 2), S = 128, rt = this.imp = new THREE.WebGLMultipleRenderTargets(S * 8, S * rows, 2, { samples: 4, depthBuffer: true }); V.forEach((k, i) => { k.row = i; });
      rt.texture.forEach((t) => { t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; });
      const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), u = { uView: { value: new THREE.Vector4() }, uAt: { value: new THREE.Vector4() }, uR: { value: new THREE.Vector2() }, uLeafC: { value: atlas.texture[0] } }, m = new THREE.ShaderMaterial({ vertexShader: BAKE_VS, fragmentShader: BAKE_FS, uniforms: u, side: THREE.DoubleSide });
      const prev = r.getRenderTarget(), ac = r.autoClear, cc = new THREE.Color(), ca = r.getClearAlpha(); r.getClearColor(cc); r.setClearColor(0, 0); r.setRenderTarget(rt); r.clear(); r.autoClear = false; rt.scissorTest = true;
      V.forEach((k, vi) => {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(k.m0.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(k.m0.N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(k.m0.U, 2)); g.setAttribute('aP', new THREE.BufferAttribute(k.m0.X, 4)); g.setIndex(new THREE.BufferAttribute(k.m0.I, 1)); const me = new THREE.Mesh(g, m); me.frustumCulled = false; sc.add(me); u.uR.value.set(k.rad, k.mid);
        for (let e = 0; e < 2; e++) for (let a = 0; a < 8; a++) { if (vi === V.length - 1 && e === 1 && a === 7) rt.texture.forEach((t) => { t.generateMipmaps = true; }); const q = a / 8 * Math.PI * 2, h = e ? 0.72 : 0.14; u.uView.value.set(Math.cos(q), Math.sin(q), Math.cos(h), Math.sin(h)); u.uAt.value.set(a / 8, (vi * 2 + e) / rows, 1 / 8, 1 / rows); rt.scissor.set(a * S, (vi * 2 + e) * S, S, S); r.setRenderTarget(rt); r.render(sc, cam); }
        sc.remove(me); g.dispose();
      });
      rt.scissorTest = false; m.dispose(); r.setRenderTarget(prev); r.autoClear = ac; r.setClearColor(cc, ca); SF.gfx.onlyPicture(rt);
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      const cap = this.cap = this.tier > 1 ? 70000 : 24000, buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 8), 8); buf.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4)); g.instanceCount = 0;
      const A = (f) => ({ value: Array.from({ length: 16 }, (_, i) => f(this.kinds[i])) }), V4 = (...a) => new THREE.Vector4(...a), V3 = (a) => new THREE.Vector3(...a), mat = new THREE.ShaderMaterial({ vertexShader: FAR_VS, fragmentShader: SF.gfx.GLSL_COMMON + FAR_FS, side: THREE.DoubleSide, alphaToCoverage: true, uniforms: SF.gfx.sharedUniforms({ ...this.U, uMacro: { value: SF.gfx.tex.macro }, uGeoB: SF.geology().uB, uImpC: { value: rt.texture[0] }, uImpN: { value: rt.texture[1] }, uRows: { value: rows }, uFade: { value: V4() },
        uVar: A((k) => (k && k.far ? V4(k.rad, k.mid, k.row, k.stiff * 0.7) : V4())), uFadeA: A((k) => (k && k.far ? V4(k.re[1] * 0.86, k.re[1], k.re[2] * 0.80, k.re[2]) : V4())), uTintA: A((k) => V3(k ? k.t : [1, 1, 1])), uTintB: A((k) => V3(k ? k.t2 : [1, 1, 1])), uKindA: A((k) => V4(k ? k.K.gloss || 0 : 0, k ? k.K.snow || 0 : 0, 0, 0)) }) });
      this.far = new THREE.Mesh(g, mat); this.far.frustumCulled = false; this.far.name = 'flora far'; this.farBuf = buf; this.group.add(this.far);
    }

    // ---- where things stand
    readField() {
      const g = SF.geology(), r = SF.gfx.renderer; if (!g.res || !g.version) return false; if (this.seen === g.version) return !!this.field; this.seen = g.version;
      if (!this.fMat) { this.fMat = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FIELD_FS, uniforms: { uGeoA: g.uA, uGeoB: g.uB, uLod: { value: 1 } }, depthTest: false, depthWrite: false }); this.fRt = new THREE.WebGLRenderTarget(F, F, { depthBuffer: false }); this.fS = new THREE.Scene(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.fMat); q.frustumCulled = false; this.fS.add(q); this.fC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.field = new Uint8Array(F * F * 4); g.onDirty = (x, y, w, h) => this.dug(x, y, w, h); }
      this.fMat.uniforms.uLod.value = Math.log2(g.res / F); const prev = r.getRenderTarget(); r.setRenderTarget(this.fRt); r.render(this.fS, this.fC); r.readRenderTargetPixels(this.fRt, 0, 0, F, F, this.field); r.setRenderTarget(prev); this.tiles.clear(); return true;
    }
    // the lists of one square: eight numbers a plant (iA, iB). all: trees and bushes, low: what is seen near by only, st: stones
    tile(tx, tz) {
      const W = this.world, Q = this.field, under = this.tier ? 0.8 : 0, FA = SF.gfx.fields, C = FA.cellTex.image.data, KD = SF.CELLKIND, all = [], low = [], st1 = [], X0 = tx * TS, Z0 = tz * TS, cells = this.kinds; let lo = 1e9, hi = -1e9;
      const of = (w) => cells.filter((k) => k.K.where === w), sum = (L) => L.reduce((a, k) => a + k.K.n, 0), pick = (L, S, u) => { let t = u * S; for (const k of L) { t -= k.K.n; if (t <= 0) return k; } return L[L.length - 1]; }, cell = (x, z) => ((Math.round(z / 8) & 255) << 8) | (Math.round(-x / 8) & 255);
      const at = (x, z, c) => { const fx = (((-x / 8 + 0.5) / 256 % 1 + 1) % 1) * F | 0, fy = (((z / 8 + 0.5) / 256 % 1 + 1) % 1) * F | 0; return Q[(fy * F + fx) * 4 + c] / 255; }, dug = (x, z) => { const i = cell(x, z); return W.orig[i] - W.height[i] > 0.5 && FA.kinds[i] !== KD.SEA; };
      const steep = (x, z) => Math.hypot(groundY(C, -(x + 1.5) / 8, z / 8) - groundY(C, -(x - 1.5) / 8, z / 8), groundY(C, -x / 8, (z + 1.5) / 8) - groundY(C, -x / 8, (z - 1.5) / 8)) / 3;
      const put = (L, S, list, x, z, s, u, r, min, sink, dug1) => { const k = pick(L, S, u), y = groundY(C, -x / 8, z / 8) - at(x, z, 3) * under - 0.02 - (sink || 0) * s; if (y < SF.WATER_Y + min) return; const a = k.K.where === 'deck' ? Math.floor(r * 4) * 1.5707963 : r * 6.2832 * 7; if (y < lo) lo = y; if (y > hi) hi = y; list.push(x, y, z, Math.min(s, 3.05 / k.K.h), Math.cos(a), Math.sin(a), Math.min(0.999, (r * 13.7) % 1) + (dug1 || 0), k.i); };
      const grid = (step, k, f) => { const n = Math.round(TS / step), d = TS / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const gx = tx * n + i, gz = tz * n + j; f((gx + 0.08 + 0.84 * hash(gx, gz, k)) * d, (gz + 0.08 + 0.84 * hash(gx, gz, k + 1)) * d, hash(gx, gz, k + 2), hash(gx, gz, k + 3), hash(gx, gz, k + 4)); } };
      const tree = of('tree'), bush = of('bush'), lowK = of('low'), shore = of('shore'), stone = of('stone'), sT = sum(tree), sB = sum(bush), sL = sum(lowK), sS = sum(shore), sR = sum(stone), zone = (x, z, k) => st(0.25, 0.75, slow(x, z, 48, k));
      if (tree.length) grid(4, 11, (x, z, a, b, c) => { const v = at(x, z, 0), core = st(0.60, 0.92, v); if (v < 0.60 || a > 0.10 + 0.72 * core * st(0.25, 0.55, slow(x, z, 150, 5)) || dug(x, z)) return; put(tree, sT, all, x, z, 0.50 + 0.38 * core + 0.24 * b, zone(x, z, 7) * 0.7 + 0.3 * b, c, 0.14); });
      if (bush.length) grid(8 / 3, 31, (x, z, a, b, c) => { const v = at(x, z, 0), edge = st(0.52, 0.64, v) * (1 - 0.55 * st(0.75, 0.95, v)); if (v < 0.10 || a > edge * 0.55 + (v > 0.2 ? 0.05 * st(0.45, 0.65, slow(x, z, 70, 9)) + 0.006 : 0) || dug(x, z)) return; put(bush, sB, all, x, z, 0.45 + 0.75 * b * b + 0.15 * edge, zone(x, z, 17) * 0.6 + 0.4 * c, c, 0.14); });
      if (lowK.length) grid(1.6, 51, (x, z, a, b, c) => { const v = at(x, z, 0); if (v < 0.12 || a > 0.08 + 0.55 * st(0.42, 0.66, slow(x, z, 190, 19)) || dug(x, z)) return; put(lowK, sL, low, x, z, 0.6 + 0.7 * b, zone(x, z, 27) * 0.75 + 0.25 * c, c, 0.14); });
      if (shore.length && FA.hasSea) grid(1.6, 71, (x, z, a, b, c) => { const y = groundY(C, -x / 8, z / 8); if (y > 0.9 || a > 0.75 * st(0.52, 0.68, slow(x, z, 90, 29)) || dug(x, z)) return; let sea = false; const i = cell(x, z); for (let q = -1; q <= 1 && !sea; q++) for (let p = -1; p <= 1; p++) if (FA.kinds[((i >> 8) + q & 255) << 8 | ((i & 255) + p & 255)] === KD.SEA) sea = true; if (sea) put(shore, sS, low, x, z, 0.6 + 0.6 * b, b, c, -0.45); });
      if (stone.length) grid(2, 91, (x, z, a, b, c) => { const i = cell(x, z), kd = FA.kinds[i]; if (kd === KD.PAD) return; const loose = Math.max(0, at(x, z, 2) * 2 - 1), rock = at(x, z, 1), d = dug(x, z), wet = groundY(C, -x / 8, z / 8) < 0.8 && FA.hasSea && rock > 0.25; if (a > (d ? 0.5 : loose * loose * 0.50 + (kd === KD.SEA ? 0 : 0.004 + 0.05 * st(0.60, 0.75, slow(x, z, 110, 39))) + (wet ? 0.25 : 0))) return; const sl = steep(x, z); if (sl > 0.95 || (sl > 0.6 && c > 0.3)) return;      // nothing lies on a wall
        put(stone, sR, st1, x, z, 0.09 * Math.pow(d ? 5 : loose > 0.4 ? 13 : 9, Math.pow(b, 2.3)), c, (a * 977) % 1, -1.2, 0.10 + 0.25 * sl, d ? 1 : 0); });
      // the machines of Darkworld's deck: in groups on the solid parts, never in a channel (sf_ground.js: chan()) or on a road
      const deck = of('deck'), sD = sum(deck), ch = (v) => { const q = v / 256 + 0.25; return Math.abs(q - Math.floor(q) - 0.5) * 256; };
      if (deck.length) grid(4, 121, (x, z, a, b, c) => { if (a > 0.02 + 0.30 * st(0.50, 0.72, slow(x, z, 64, 43)) || FA.kinds[cell(x, z)] === KD.PAD || dug(x, z) || Math.min(ch(x), ch(z)) < 5) return; put(deck, sD, st1, x, z, 0.75 + 0.45 * b, c, (a * 977) % 1, -9); });
      const y = hi < lo ? 0 : (lo + hi) / 2, t = { all: new Float32Array(all), low: new Float32Array(low), st: new Float32Array(st1), y, r: hi < lo ? 0 : TS * 0.72 + (hi - lo) / 2 + 3 }; this.tiles.set(tz * NT + tx, t); return t;
    }
    // squares nobody has planted yet, the nearest first, a few milliseconds of work a picture: all at once, after a new map or a change of quality, was a jolt of half a second. A scripted
    // scene, a frozen picture: at once. Gives 0 when nothing is missing
    plant(tx, tz, R, c, reach) {
      if (this.later.size) { const now = root.performance.now(); for (const [id, due] of this.later) if (now > due) { this.later.delete(id); this.tiles.delete(id); } }
      const L = this._need || (this._need = []); L.length = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = Math.hypot((tx + i + 0.5) * TS - c.x, (tz + j + 0.5) * TS - c.z); if (d - TS * 0.71 > reach) continue; const wx = ((tx + i) % NT + NT) % NT, wz = ((tz + j) % NT + NT) % NT; if (!this.tiles.has(wz * NT + wx)) L.push([d, wx, wz]); }
      if (!L.length) { this.warm = true; return 0; } L.sort((a, b) => a[0] - b[0]); const A = SF.app, all = A && (A.sceneRunning || A.freeze || A.scripted), t0 = root.performance.now(), ms = all ? 1e9 : this.warm ? 3 : 10;
      for (const q of L) { if (!this.tiles.has(q[2] * NT + q[1])) this.tile(q[1], q[2]); if (root.performance.now() - t0 > ms) break; } return L.length;
    }
    // cells x0 .. x0 + w - 1 were dug. What the ground has sunk away from goes at once; the square is planted anew, with stones in the cut, when the
    // digging there has rested for half a second (planting after every shot cost up to 3 ms a picture). A scripted scene: at once
    dug(x0, y0, w, h) {
      if (w > 200 || h > 200) { this.tiles.clear(); return; } const A = SF.app, all = A && (A.sceneRunning || A.freeze || A.scripted), T = this.tiles, due = root.performance.now() + 500, C = SF.gfx.fields.cellTex.image.data;
      const mow = (L) => { let n = 0; for (let p = 0; p < L.length; p += 8) { if (L[p + 1] > groundY(C, -L[p] / 8, L[p + 2] / 8) + 0.3) continue; if (n !== p) for (let k = 0; k < 8; k++) L[n + k] = L[p + k]; n += 8; } return n === L.length ? L : L.slice(0, n); };
      for (let z = Math.floor((y0 * 8 - 12) / TS); z <= Math.floor(((y0 + h) * 8 + 12) / TS); z++) for (let x = Math.floor((-(x0 + w) * 8 - 12) / TS); x <= Math.floor((-x0 * 8 + 12) / TS); x++) {
        const id = ((z % NT + NT) % NT) * NT + ((x % NT + NT) % NT), t = T.get(id); if (!t) continue; if (all) { T.delete(id); continue; } t.all = mow(t.all); t.low = mow(t.low); t.st = mow(t.st); this.later.set(id, due); if (this._at) this._at.n = 99;
      }
    }
    // the map's own trees: their simple models step back while ours stand there (a ball far smaller than nothing: sf_objects.js finds it in no view)
    oldTrees(ours) {
      const O = SF.app && SF.app.objects; if (!O || !O.groups) return null; const W = P.FLORA[(this.look && this.look.graphics) || 'EARTH'] || P.FLORA.EARTH; for (const g of O.groups.values()) { const mine = ours && (W.map || []).some((K) => K.model === g.model); if (mine && g.r > 0) { g.own = g.r; g.r = -1e9; O.version++; } else if (!mine && g.own) { g.r = g.own; g.own = 0; O.version++; } } return O;
    }

    // ---- every picture: what stands in view, at which level
    update(camera, show) {
      this.setTier(SF.gfx.quality.ground); const on = show && this.kinds.length > 0 && this.readField(); this.group.visible = this.casters.visible = on; if (!on) return;
      const O = this.oldTrees(true); this.bowing(); if (this.still(camera, O)) return; const c = camera.position, RT = REACH[this.tier], dTree = RT.tree[2], dMid = RT.tree[1], dLow = Math.max(RT.low[0], RT.shore[0]), dSt = Math.max(RT.stone[1], RT.deck[1]), dCast = RT.tree[3], f = this.frustum.setFromProjectionMatrix(this._m.multiplyMatrices(this._wide, camera.matrixWorldInverse)), s = this._s, R = Math.ceil(dTree / TS), tx = Math.floor(c.x / TS), tz = Math.floor(c.z / TS), far = this.far ? this.farBuf.array : null, K = this.kinds, cap = this.far ? this.cap : 0; let nf = 0;
      for (const k of K) { k.n0 = k.n1 = k.nc = 0; } const cp = (B, o, L, p) => { for (let z = 0; z < 8; z++) B[o + z] = L[p + z]; };
      const one = (L, p, seen) => {
        let dx = L[p] - c.x, dz = L[p + 2] - c.z; dx -= Math.round(dx / WORLD) * WORLD; dz -= Math.round(dz / WORLD) * WORLD; const y = L[p + 1] - c.y, e = Math.sqrt(dx * dx + dz * dz + y * y), k = K[L[p + 7]], a = k.a, b = k.b, re = k.re;
        if (seen) { if (a && e < a.to + SLACK && k.n0 < a.buf.count) cp(a.buf.array, k.n0++ * 8, L, p); if (b && e > b.from - SLACK && e < b.to + SLACK && k.n1 < b.buf.count) cp(b.buf.array, k.n1++ * 8, L, p); if (k.far && e > re[1] * 0.84 - SLACK && e < re[2] + SLACK && nf < cap) cp(far, nf++ * 8, L, p); }
        if (k.cast && e < re[3] && k.nc < k.cast.instanceMatrix.count && (k.K.where !== 'stone' || L[p + 3] > 0.3)) { const M = k.cast.instanceMatrix.array, o = k.nc++ * 16, sc = L[p + 3], co = L[p + 4] * sc, si = L[p + 5] * sc; M[o] = co; M[o + 1] = 0; M[o + 2] = -si; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = sc; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = si; M[o + 9] = 0; M[o + 10] = co; M[o + 11] = 0; M[o + 12] = c.x + dx; M[o + 13] = L[p + 1]; M[o + 14] = c.z + dz; M[o + 15] = 1; }
      };
      const made = this.plant(tx, tz, R, c, dTree);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const dd = Math.hypot((tx + i + 0.5) * TS - c.x, (tz + j + 0.5) * TS - c.z) - TS * 0.71; if (dd > dTree) continue; const wx = ((tx + i) % NT + NT) % NT, wz = ((tz + j) % NT + NT) % NT; let t = this.tiles.get(wz * NT + wx);
        if (!t || !t.r) continue; s.center.set((tx + i + 0.5) * TS, t.y, (tz + j + 0.5) * TS); s.radius = t.r + SLACK; const seen = f.intersectsSphere(s); if (!seen && dd > dCast * 0.5) continue; const A = t.all, n = A.length;
        if (dd > dMid + SLACK) { if (seen && nf + n / 8 < cap) { far.set(A, nf * 8); nf += n / 8; } } else for (let p = 0; p < n; p += 8) one(A, p, seen);      // squares far away go as they are
        if (dd < dLow + SLACK && seen) for (let p = 0, L = t.low; p < L.length; p += 8) one(L, p, true); if (dd < dSt) for (let p = 0, L = t.st; p < L.length; p += 8) one(L, p, seen);
      }
      if (O) for (const k of K) if (k.K.where === 'map') {
        const g = O.groups.get(k.K.model), E = g && g.entries; if (!E) continue; const all = E.length; if (k.src !== E || k.cnt !== all) { k.src = E; k.cnt = all; const L = k.ent = new Float32Array(all * 8); E.forEach((e, i) => { const a = e.seed * 44, v = (e.seed * 7.31) % 1; L.set([e.sx, e.z * SF.CELL, e.sz, 0.94 + 0.10 * v, Math.cos(a), Math.sin(a), (e.seed * 17.7) % 1, k.i], i * 8); }); }
        const L = k.ent; for (let p = 0; p < L.length; p += 8) { let x = L[p], z = L[p + 2]; x -= Math.round((x - c.x) / WORLD) * WORLD; z -= Math.round((z - c.z) / WORLD) * WORLD; s.center.set(x, L[p + 1] + k.mid, z); s.radius = k.rad * 1.1 + SLACK; one(L, p, f.intersectsSphere(s)); }
      }
      if (made) this._at.n = 99; const send = (b, n) => { b.updateRange.offset = 0; b.updateRange.count = n * 8; if (n) b.needsUpdate = true; };
      for (const k of K) { k.lv.forEach((l) => { const n = l.l ? k.n1 : k.n0; l.me.geometry.instanceCount = n; l.me.visible = n > 0; send(l.buf, n); }); if (k.cast) { k.cast.count = k.nc; k.cast.visible = k.nc > 0; k.cast.instanceMatrix.updateRange.count = k.nc * 16; if (k.nc) k.cast.instanceMatrix.needsUpdate = true; } }
      if (this.far) { this.far.geometry.instanceCount = nf; this.far.visible = nf > 0; send(this.farBuf, nf); } this.count = { far: nf, near: K.reduce((a, k) => a + k.n0, 0), mid: K.reduce((a, k) => a + k.n1, 0), cast: K.reduce((a, k) => a + k.nc, 0), tiles: this.tiles.size }; this._at.size = this.tiles.size;
    }
    // the lists hold a little more than the view shows: they serve for the next pictures too, until the eye has turned a degree and a half, gone SLACK units or something else has changed
    still(camera, O) {
      const w = this._at || (this._at = { p: new THREE.Vector3(1e9, 0, 0), q: new THREE.Quaternion(), m: new THREE.Matrix4(), key: '', n: 0 }), P = camera.projectionMatrix, key = this.tier + ' ' + this.made + ' ' + (O ? O.count + O.list.length * 1e4 : 0);
      if (++w.n < 7 && w.key === key && w.size === this.tiles.size && w.map === O && w.m.equals(P) && w.p.distanceToSquared(camera.position) < SLACK * SLACK && Math.abs(w.q.dot(camera.quaternion)) > 0.999915) return true;
      w.n = 0; w.key = key; w.map = O; w.m.copy(P); w.p.copy(camera.position); w.q.copy(camera.quaternion); this._wide = (this._wide || new THREE.Matrix4()).copy(P); this._wide.elements[0] /= 1.075; this._wide.elements[5] /= 1.075; return false;
    }
    // what pushes the plants: the ship when it flies low, blasts (each as a gust that runs outward and dies)
    bowing() {
      const B = this.U.uBow.value, app = SF.app, t = root.performance.now() / 1000, s = app && app.ship, v = app && app._v; let n = 0;
      if (s && !s.dead && v && v.pos && app.mode === 'flight') { const up = v.pos.y - this.world.meshHeight(-v.pos.x / 8, v.pos.z / 8); if (up < 14) B[n++].set(v.pos.x, v.pos.z, 5 + up * 0.8, (1 - Math.max(0, up) / 14) * (0.30 + 0.9 * Math.min(1, Math.max(0, s.thrust_control || 0) / 1024))); }
      this.bows = this.bows.filter((b) => t - b.t < b.life); for (const b of this.bows) { if (n > 7) break; const a = (t - b.t) / b.life; B[n++].set(b.x, b.z, b.r * (0.35 + 0.65 * Math.sqrt(a)), b.k * (1 - a) * (1 - a)); } for (; n < 8; n++) B[n].set(0, 0, 0, 0);
    }
    gust(x, z, r, k, life) { this.bows.unshift({ x, z, r, k, life: life || 1.2, t: root.performance.now() / 1000 }); if (this.bows.length > 12) this.bows.length = 12; }
  }
  SF.Flora = Flora; SF.PLANT_GLSL = { HEAD_VS, LEAF_LIGHT, DOTS };
})(typeof window !== 'undefined' ? window : globalThis);
