// sf_model_shader.js — the surface of every model (buildings, ships, craft): the material that draws MeshBuilder geometry, its lamps and its moving parts.
// Vertex: aColor (sRGB), aMat = emissive, rough, glass, material id; aFace = metres to the four edges of its flat face; aExt = open sky, lamp, mover, age
// (sf_meshbuilder.js). The light comes from SF.gfx.GLSL_COMMON (sf_gfx.js), the pictures from sf_textures.js (the list of materials is at its head).
//
// WHAT IT MAKES OF THEM
//   edges      a rounded edge that catches the light, bare metal where paint has gone (more with age), dirt and shade in inner corners, rain marks from the top edge
//   window 20  a room behind the pane: uv = rooms across, storeys. Colour = its lamp. Some rooms switch their light, some have the blind down
//   sign 21    paint (colour) on a plate; the plate's colour is packed into the emissive number (SF.packColor, negative); uv = the field of the sheet
//   machine 17 depth behind the plates (on ULTRA the eye's ray is followed into it), small lamps
//   emissive < 0.35 is lit by the lamps of its room; >= 0.35 glows; lamps have a program (SF.lamp): blinking, flashing, a chain that leads somewhere
//   damage     soot, then blast holes with the machinery showing and fire deep inside
// Patterns per instance come from whole numbers (C37). Everything inside an `if` reads its pictures at a chosen size: then it is really skipped elsewhere.
//
// LAMPS   mb.lamp = SF.lamp('chase', 0.25)          program and phase 0..1; SF.lampLevel(lamp, time) is the same brightness on this side, for the light it throws
// MOVERS  mb.mover = SF.mover({ kind: 'turn', at: [x, y, z], axis: [0, 1, 0], speed: 0.1 })    everything added until mb.mover = 0 turns about that point (model
//         units, in the frame of mb's stack if you pass mb: SF.mover(o, mb)). kinds: turn (speed = turns a second), swing (amp radians each way), hinge (0 .. amp and
//         back, wait 0..0.45 at both ends), slide (amp metres and back, wait). phase 0..1; own: 1 = every instance its own phase. Shadows move along. At most 63.
(function (root) {
  'use strict';
  const SF = root.SF, gfx = SF.gfx;
  const V3 = (a) => new THREE.Vector3().fromArray(a);

  const LAMP_GLSL = SF.LAMP_GLSL + SF.LIFE_GLSL, MOVE_GLSL = SF.MOVE_GLSL;
  const MODEL_VS = MOVE_GLSL + LAMP_GLSL + /* glsl */`
    attribute vec4 aColor, aMat, aFace, aExt;
    #ifdef SF_INST
      attribute vec2 aInst;
    #endif
    varying vec3 vWorldPos, vNormal, vLocal; centroid varying vec3 vMore;      // vMore: open sky, age, brightness of the lamp. centroid: on a ledge seen edge-on the middle of the pixel lies far outside the face, there the shade of the corners became a glaring line
    varying vec2 vUv;
    flat varying vec2 vInst;      // per instance: never interpolated (a varying is not bit-exact, and the hashes below would flicker)
    centroid varying vec4 vColor; varying vec4 vMat, vFace;
    uniform float uTime;
    void main() {
      mat4 m = modelMatrix;
      #ifdef USE_INSTANCING
        m = modelMatrix * instanceMatrix;
      #endif
      float lost = 0.0;                                            // the share of its shields a big thing has lost: percent * 2 on top of its damage
      #ifdef SF_INST
        lost = floor(aInst.x * 0.5); vInst = vec2(aInst.x - lost * 2.0, aInst.y);
      #else
        vInst = vec2(0.0);
      #endif
      vec3 p = position, n = normal; int mv = int(aExt.z * 255.0 + 0.5); if (mv > 0) sfMove(mv, vInst.y, uTime, p, n);
      { float b = floor(aExt.y * 255.0 + 0.5); if (b > 207.5 && b < 223.5) { float w = 0.25 * exp2((b - 208.0) / 16.0 * 5.0), a = position.y / w, t = uTime * 7.0 + vInst.y * 50.0, up = smoothstep(-0.25, 0.30, n.y); p += w * up * vec3(0.20 * sin(t + a * 1.7) + 0.12 * sin(t * 2.3 - a * 2.9), 0.30 * sin(t * 1.4 + a), 0.20 * sin(t * 0.83 + a * 1.9 + 2.0)); } }      // a flame ('flame') dances: the whole tongue leans, the higher the more
      vec4 wp = m * vec4(p, 1.0);
      if (aMat.w > 5.5 && aMat.w < 6.5) {                          // foliage sways in the wind
        float k = min(position.y * position.y, 90.0) * 0.0011; wp.x += sin(uTime * 1.3 + position.x + position.z) * k; wp.z += cos(uTime * 1.1 + position.z) * k;
      }
      vWorldPos = wp.xyz; vLocal = position;
      vNormal = mat3(m) * n; vNormal /= max(length(vNormal), 1e-6);      // (a model's zero normal must not become a NaN: a white square in the water's mirror)
      vUv = uv; vColor = aColor; vMat = aMat; vFace = aFace * ${SF.MeshBuilder.FACE_MAX.toFixed(1)};
      float lamp = floor(aExt.y * 255.0 + 0.5); vMore = vec3(aExt.x, aExt.w, lamp > 0.5 && lamp < 127.5 ? lampLevel(lamp, uTime) : 1.0);
      if (lamp > 127.5) { vec4 l = lifeLamp(step(aColor.b * 1.5, aColor.r), lost * 0.01, uTime, fract(lamp / 16.0)); vColor.rgb = pow(l.rgb, vec3(0.45455)); vMore.z = l.a; }      // the program 'life'
      if (lamp > 191.5 && lamp < 223.5) { vColor = aColor; vMore.z = -(lamp - 192.0) / 16.0 - 1.02; }      // 'hearth' and 'flame': fire, drawn below
      if (lost > 100.5) { float q = clamp((125.0 - lost) * 0.04, 0.0, 1.0) * step(0.35, fract(uTime * 7.3 + vInst.y * 5.0 + sin(uTime * 3.1))); vMore.z *= q; if (aMat.x > 0.05) vColor.rgb *= 0.18 + 0.82 * q; }      // more than all of it: a dead thing, its lamps stutter and go out, their glass is dark
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  const MODEL_FS = /* glsl */`
    #if SF_TIER > 1
    #define GK 0.6      // sixteen frames look at different places of a pixel: together they see finer than one
    #else
    #define GK 1.0
    #endif
    varying vec3 vWorldPos, vNormal, vLocal; centroid varying vec3 vMore;
    varying vec2 vUv;
    flat varying vec2 vInst;
    centroid varying vec4 vColor; varying vec4 vMat, vFace;
    uniform highp sampler2DArray uMTex;
    uniform highp sampler2DArray uMNrm;
    uniform sampler2D uMacro;
    uniform float uDamage, uAlphaScale, uGrime;
    uniform vec3 uEmissiveTint;
    #ifdef REFRACT
      uniform sampler2D uSceneTex, uDepth; uniform mat4 uInvProj; uniform vec2 uRes; uniform float uSoft;
      float sceneZ(vec2 uv) { vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, textureLod(uDepth, uv, 0.0).r * 2.0 - 1.0, 1.0); return -p.z / p.w; }
    #endif
    // hashes of whole numbers without sin(): the same on every pixel, frame and GPU (Hoskins)
    float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
    vec4 hash34(vec3 p) { vec4 q = fract(p.xyzx * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
    float gPx = 0.01;                                             // scene units a pixel covers here
    vec4 mac(vec2 q, float f) { return textureLod(uMacro, q * f, log2(max(gPx * f * 1024.0, 1e-4))); }      // the world's noise at a chosen size: may stand inside an if

    // A room behind a pane. cf: the place in its opening 0..1 (y up), rd: the eye's ray counted in rooms (x, y: openings, z: depths), r: the room's own number,
    // px: rooms a pixel covers. A wall from the sheet, somebody or something half way, a lamp under the ceiling, perhaps a blind. For a lamp of brightness 1
    vec3 roomLook(vec2 cf, vec3 rd, float r, float px, float on, vec3 lampCol, out float blind) {
      rd.xy += vec2(rd.x < 0.0 ? -1e-5 : 1e-5, rd.y < 0.0 ? -1e-5 : 1e-5);
      vec3 ro = vec3(cf, 0.0), tt = (step(0.0, rd) - ro) / rd; float th = min(min(tt.x, tt.y), tt.z); vec3 hp = ro + rd * th;
      float lod = log2(max(px * 0.25 * float(textureSize(uMTex, 0).x), 1.0)), i = floor(fract(r * 7.31) * 7.999), self = 0.0, lamp = 0.0; vec3 c;
      if (tt.z <= min(tt.x, tt.y)) { vec4 w = textureLod(uMTex, vec3((vec2(mod(i, 4.0), floor(i * 0.25)) + clamp(vec2(hp.x, 1.0 - hp.y), 0.012, 0.988)) * 0.25, 19.0), lod); c = toLin(w.rgb); self = w.a; }
      else if (tt.y < tt.x) { c = rd.y > 0.0 ? vec3(0.50) : vec3(0.15, 0.14, 0.13); lamp = rd.y > 0.0 ? step(abs(hp.x - 0.5), 0.34) * step(abs(fract(hp.z * 2.0) - 0.5), 0.14) : 0.0; }
      else c = vec3(0.40, 0.385, 0.36) * (0.86 + 0.14 * step(0.06, fract(hp.z * 3.0)));
      float light = 0.30 + 1.05 * max(0.0, 1.0 - 0.80 * length((hp - vec3(0.5, 0.92, 0.5)) * vec3(0.8, 0.9, 0.7)));
      float tz = 0.52 / max(rd.z, 1e-4); vec2 q = cf + rd.xy * tz;
      if (tz < th && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
        float j = floor(fract(r * 13.7) * 7.999); vec4 w = textureLod(uMTex, vec3((vec2(mod(j, 4.0), 2.0 + floor(j * 0.25)) + clamp(vec2(q.x, 1.0 - q.y), 0.012, 0.988)) * 0.25, 19.0), lod);
        float m = smoothstep(0.35, 0.65, w.a); c = mix(c, toLin(w.rgb) * 0.85, m); self *= 1.0 - m; lamp *= 1.0 - m; light = mix(light, 0.80, m);
      }
      vec3 col = lampCol * on * (c * light * 1.9 + lamp * 1.7) + c * self * (0.5 + 0.7 * on);
      blind = step(0.68, fract(r * 29.0)) * step(1.0 - 0.75 * fract(r * 53.0), cf.y); return mix(col, lampCol * on * (0.20 + 0.10 * step(0.5, fract(cf.y * 16.0))), blind);
    }
    // is the lamp of this room on: p = share of lit rooms; every fourth room changes its mind now and then
    float roomOn(vec2 room, float seed, float p, out float r) { r = hash3(vec3(room, seed)); float t = floor(uTime / 19.0 + r * 11.0), s = fract(r * 41.0) < 0.25 ? hash3(vec3(room + 17.0, seed + mod(t, 512.0))) : r; return step(1.0 - p, s); }

    void main() {
      vec3 gN = normalize(vNormal + vec3(0.0, 1e-5, 0.0)); if (!gl_FrontFacing) gN = -gN;
      vec3 V = normalize(uCamPos - vWorldPos), alb = toLin(vColor.rgb), N = gN, glowTex = vec3(0.0);
      float rough = clamp(vMat.y, 0.05, 1.0), metal = 0.0, glass = vMat.z, em = vMat.x, dmg = clamp(max(uDamage, vInst.x), 0.0, 1.0), ao = 1.0, seed = floor(vInst.y * 97.0 + 0.5);
      int id = int(vMat.w + 0.5); bool fine = uDetail > 0.5;
      // the surface under this pixel: r1, r2 turn screen differences into directions along it
      vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos), r1 = cross(dpy, gN), r2 = cross(gN, dpx); float det = dot(dpx, r1); det = abs(det) < 1e-12 ? 1e-12 : det; gPx = max(length(dpx), length(dpy));
      vec2 uv = vUv, ux = dFdx(vUv), uy = dFdy(vUv);

      // ---- the face: the nearest edge (dE) and the nearest inner corner (dC), in metres. Never below 0: on a ledge seen edge-on the middle of the pixel lies far outside the face, and what grows
      // toward an edge grew without end (a glaring white line)
      vec4 F = vFace, E4 = mix(F, vec4(1e3), step(400.0, F)), C4 = mix(vec4(1e3), F - 500.0, step(400.0, F) * step(F, vec4(990.0)));
      float dE = max(min(min(E4.x, E4.y), min(E4.z, E4.w)), 0.0), dC = max(min(min(C4.x, C4.y), min(C4.z, C4.w)), 0.0); float ex = dFdx(dE), ey = dFdy(dE), fE = max(abs(ex) + abs(ey), 1e-5);
      vec3 gE = (r1 * ex + r2 * ey) / det; gE /= max(length(gE), 1e-6);      // away from the edge

      // ---- the picture of the material
      vec3 T0 = (r1 * ux.x + r2 * uy.x) / det, B0 = (r1 * ux.y + r2 * uy.y) / det; float relSh = 0.0;      // T0, B0: how fast the picture runs along the surface
      #if SF_TIER > 1
      { // the eye's ray goes down into the picture's height until it meets something, then a second ray looks for the sun
        float D = id == 17 ? 0.13 : id == 18 ? 0.040 : id == 10 ? 0.045 : id == 3 || id == 4 || id == 9 ? 0.020 : id == 19 ? 0.018 : id == 23 || id == 5 ? 0.012 : id == 16 ? 0.0055 : id == 12 || id == 22 || id == 13 ? 0.004 : 0.0, pxm = max(length(ux), length(uy)) * float(textureSize(uMNrm, 0).x), deep_ = D * length(T0) * float(textureSize(uMNrm, 0).x);      // deep_: texels from top to bottom
        if (D > 0.0 && pxm < 5.0 && deep_ > pxm * 0.7) {
          float la = float(id - 1), nv = max(dot(V, gN), 0.22), d = 0.0, h = 0.0, last = 0.0, k = 1.0 - smoothstep(3.0, 5.0, pxm); int K = id == 17 ? 20 : 12; float st = 1.0 / float(K); vec2 slope = vec2(dot(V, T0), dot(V, B0)) * D * k / nv;
          for (int i = 0; i <= K * uOne; i++) { h = 1.0 - textureGrad(uMNrm, vec3(uv - slope * d, la), ux * GK, uy * GK).a; if (h <= d) break; last = h - d; d += st; } float over = max(d - h, 0.0); d = max(d - st * over / max(over + last, 1e-4), 0.0); uv -= slope * d;
          float nl = dot(uSun1Dir, gN); if (nl > 0.05) { vec2 sl = vec2(dot(uSun1Dir, T0), dot(uSun1Dir, B0)) * D / max(nl, 0.18); float h0 = 1.0 - textureGrad(uMNrm, vec3(uv, la), ux * GK, uy * GK).a; for (int i = 1; i <= 7 * uOne; i++) { float t = float(i) / 7.0; float hh = 1.0 - textureGrad(uMNrm, vec3(uv + sl * h0 * t, la), ux * GK, uy * GK).a; relSh = max(relSh, (h0 * (1.0 - t) - hh - 0.015) * 14.0 * (1.0 - t * 0.6)); } relSh = clamp(relSh, 0.0, 1.0) * k; }
        }
      }
      #else
      if (id == 17 && fine) {                                      // HIGH: one step into the machinery, that lies deep behind the plates
        float nv = max(dot(V, gN), 0.25), pxm = max(length(ux), length(uy)) * 1024.0; if (pxm < 6.0) uv -= vec2(dot(V, T0), dot(V, B0)) * 0.13 / nv * (1.0 - textureGrad(uMNrm, vec3(uv, 16.0), ux * GK, uy * GK).a) * 0.7;
      }
      #endif
      float layer = float(max(id - 1, 0)), sign_ = 0.0; if (id == 21) { layer = 11.0; uv = F.xw * 0.2; if (F.x > 400.0 || F.w > 400.0) uv = vUv; ux = dFdx(uv); uy = dFdy(uv); dE = 1e3; fE = 0.01; }      // (a sign is painted on: no edges of its own)
      vec4 t = textureGrad(uMTex, vec3(uv, layer), ux * GK, uy * GK), n = textureGrad(uMNrm, vec3(uv, layer), ux * GK, uy * GK);
      if (id > 0 && id != 6) {
        if (id == 21) { sign_ = texture(uMTex, vec3(vUv, 20.0)).a; float k = -em - 1.0; vec3 pl = vec3(floor(k / 2048.0 + 0.0002), mod(floor(k / 32.0 + 0.01), 64.0), mod(floor(k + 0.3), 32.0)) / vec3(31.0, 63.0, 31.0); em = max(vMat.y - 1.0, 0.0); if (em > 0.0) rough = 0.5; alb = mix(toLin(pl), alb, sign_ * smoothstep(0.72, 0.62, t.a)); }      // (roughness over 1: a sign in a room full of lamps, the rest is its light)
        if (id == 22) { alb = mix(alb, vec3(0.018), t.a); }
        if (id != 20) {
          alb *= toLin(t.rgb) * 2.0; vec2 xy = n.xy * 2.0 - 1.0; vec3 dp2 = r1, dp1 = r2;      // the picture's bumps
          vec3 T = dp2 * ux.x + dp1 * uy.x, B = dp2 * ux.y + dp1 * uy.y; float im = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-20) * sign(det); N = normalize(mat3(T * im, B * im, gN) * vec3(xy, sqrt(max(1.0 - dot(xy, xy), 0.05))));
          rough = clamp(mix(rough, n.b, 0.6), 0.05, 1.0);
        }
        metal = id == 3 ? 0.35 : id == 4 ? 0.25 : id == 13 || id == 19 ? 0.90 : id == 16 ? 0.25 + 0.60 * t.a : id == 17 || id == 18 ? 0.45 : 0.0;
      }

      // ---- age: what weather and hands do to it
      if (fine) {
        float near = clamp(1.6 - fE * 1.2, 0.0, 1.0), age = vMore.y;
        if (dE < 1.0 || fE > 0.3) {                                // the rounded edge: at least a pixel and a half wide, so that it does not sparkle
          float w = max(0.055, fE * 1.5), k = 1.0 - smoothstep(0.0, w, dE); N = normalize(N - gE * k * clamp(0.30 / w, 0.0, 0.9));
        }
        if (id == 12 || id == 21 || id == 22 || id == 3 || id == 4 || id == 10) {             // paint: gone first at the edges
          float mk = id == 22 ? 0.5 + 0.5 * n.b : t.a, cl = smoothstep(0.40, 0.66, mac(vLocal.xy + vLocal.zz * vec2(0.7, 0.4) + seed * 3.0, 0.043).r);      // cl: where hands and tools go
          float wE = max(fE, 0.014), rub = exp(-dE / wE) * 0.014 / wE, wide = exp(-dE * 8.0), co = exp(-(min(F.x, F.y) + min(F.z, F.w)) * 4.5), g = mk + near * (rub * (0.10 + (0.10 + 0.30 * age) * cl + 0.22 * age * co) + wide * (0.16 * age * age * cl + 0.20 * age * co)) + age * 0.08 - 0.84,      // co: the corners, that knock against everything, first
            k = smoothstep(0.0, 0.05, g), k2 = smoothstep(0.05, 0.13, g);
          alb = mix(alb, mix(vec3(0.115, 0.105, 0.092), vec3(0.46, 0.455, 0.45), k2) * (0.7 + 0.6 * t.g), k); metal = mix(metal, 0.85, k2); rough = mix(rough, mix(0.75, 0.36, k2), k);      // primer, then bare metal
          #if SF_TIER > 1
          { vec3 gk = (r1 * dFdx(k) + r2 * dFdy(k)) / det; float lk = length(gk); if (lk > 1e-3) N = normalize(N + gk / lk * min(lk * 0.0016, 0.35)); }      // the paint has a thickness: its rim catches the light
          vec2 S = vec2(F.x + F.y, F.z + F.w);                        // bolts along the edges of a plate, the same number on both sides
          if (id != 21 && id != 22 && fE < 0.05 && max(S.x, S.y) < 60.0 && min(S.x, S.y) > 0.9) {
            vec2 P = F.xz, m = vec2(0.095), nb = max(floor((S - 2.0 * m) / 0.46 + 0.5), 1.0), sb = (S - 2.0 * m) / nb, g0 = clamp(floor((P - m) / sb + 0.5), vec2(0.0), nb) * sb + m, far_ = step(S * 0.5, P) * (S - 2.0 * m) + m, d1 = P - vec2(g0.x, far_.y), d2 = P - vec2(far_.x, g0.y), db = dot(d1, d1) < dot(d2, d2) ? d1 : d2; float rb = length(db), R0 = 0.021;
            if (rb < 0.10) {
              vec3 bx = (r1 * dFdx(F.x) + r2 * dFdy(F.x)) / det, by = (r1 * dFdx(F.z) + r2 * dFdy(F.z)) / det; bx /= max(length(bx), 1e-6); by /= max(length(by), 1e-6); float soft = max(fE * 0.8, 0.0015), vis_ = 1.0 - smoothstep(0.025, 0.05, fE);
              float head = smoothstep(R0 + soft, R0 - soft, rb) * vis_, rim_ = head * smoothstep(R0 * 0.45, R0 * 0.95, rb), slot = head * smoothstep(0.0045 + soft, 0.0045 - soft, abs(db.x * 0.8 + db.y * 0.6)) * step(rb, R0 * 0.7);
              vec2 ls = vec2(dot(uSun1Dir, bx), dot(uSun1Dir, by)) / max(dot(uSun1Dir, gN), 0.25) * 0.011; float sh_ = smoothstep(R0 + 0.006 + soft, R0 - 0.004, length(db + ls)) * (1.0 - head) * vis_; relSh = max(relSh * (1.0 - head), sh_ * 0.9);
              N = normalize(mix(N, gN, head) + (bx * db.x + by * db.y) / max(rb, 1e-4) * rim_ * 0.9); alb *= 1.0 - 0.5 * slot - 0.28 * smoothstep(0.050, R0, rb) * (1.0 - head) * vis_ * (0.4 + age); rough = mix(rough, 0.42, head * 0.7); alb = mix(alb, alb * 0.75 + 0.05, head * 0.6);
              alb *= 1.0 - 0.30 * age * vis_ * smoothstep(0.018, 0.004, abs(db.x)) * step(db.y, 0.0) * smoothstep(-0.10, -0.02, db.y);      // a drop of rust below it
            }
          }
          #endif
        } else if (id == 5 || id == 7 || id == 23) alb *= 1.0 + 0.24 * exp(-dE * 9.0) * near;                                                       // stone and concrete: paler where it is chipped
        if (id > 2 && id != 6) { float deep = clamp((textureGrad(uMNrm, vec3(uv, layer), ux * 14.0, uy * 14.0).a - n.a) * 3.0, 0.0, 1.0); ao *= 1.0 - 0.45 * deep; alb *= 1.0 - (0.18 + 0.25 * age) * deep; }      // dirt in what lies deeper than its surroundings
        float in_ = exp(-dC * 0.9); ao *= 1.0 - 0.42 * in_; alb *= 1.0 - (0.10 + 0.30 * age) * exp(-dC * 2.2);
        if (uGrime == 0.0 && id != 20 && id != 0 && age > 0.0) {   // rain and oil from the top edge down, and a cloudiness of the whole paint (the buildings have theirs below)
          float top = min(F.w, abs(F.w - 500.0)), run = 0.0; if (top < 60.0 && F.x < 990.0) { float along = F.x < 400.0 ? F.x : F.x - 500.0, a = mac(vec2(along + top * 0.004, top * 0.035 + seed), 0.055).a, b = mac(vec2(along * 1.7 + 9.0, top * 0.02), 0.13).r; run = smoothstep(0.56, 0.80, a * 0.6 + b * 0.5) * exp(-top * 0.22); }
          float soil = mac(vLocal.xz + vLocal.y * 0.7, 0.019).r * 0.6 + mac(vLocal.xy + vLocal.z * 0.6, 0.057).a * 0.4; alb *= 1.0 - age * (0.75 * run + 0.40 * smoothstep(0.35, 0.80, soil)); rough = clamp(rough + age * 0.25 * run, 0.05, 1.0);
        }
      }

      if (relSh > 0.0) N = normalize(N - uSun1Dir * dot(N, uSun1Dir) * relSh);      // in a small shadow: the sun passes by, the sky does not

      // ---- windows with rooms
      if ((id == 1 && t.a > 0.02) || id == 20) {
        bool wall = id == 1; vec2 cs = wall ? vUv * vec2(8.0, 16.0) : vUv, room = floor(cs + 0.001), cx = wall ? ux * vec2(8.0, 16.0) : ux, cy = wall ? uy * vec2(8.0, 16.0) : uy; float r, on = roomOn(room, seed, wall ? 0.32 : 0.62, r) * (1.0 - smoothstep(0.25, 0.6, dmg));
        vec3 lampCol = wall ? mix(vec3(2.3, 1.25, 0.42), vec3(0.75, 1.5, 2.1), step(0.90, r)) * (0.25 + 0.55 * fract(r * 17.0)) : mix(alb, alb.bgr, step(0.80, fract(r * 43.0)) * step(0.25, alb.b)) * (0.55 + 0.75 * fract(r * 17.0));      // (every fifth room has cold light)
        if (!wall) lampCol *= mix(1.15, 0.26, vMore.x * clamp(dot(uSunCol, vec3(0.15, 0.27, 0.08)), 0.0, 1.0));      // by day a lit room is darker than the wall round its window
        float bl = 0.0, px = abs(cx.x) + abs(cx.y) + abs(cy.x) + abs(cy.y), kI = (1.0 - smoothstep(0.05, 0.14, px)) * step(0.5, uDetail), frame = 1.0; glowTex = lampCol * on; float dt = cx.x * cy.y - cy.x * cx.y;
        if (kI > 0.0 && abs(dt) > 1e-10) {
          vec3 T = (dpx * cy.y - dpy * cx.y) / dt, B = (dpy * cx.x - dpx * cy.x) / dt; vec2 cf = fract(cs);                 // world vector per room and per storey
          vec3 rd = vec3(dot(-V, T) / dot(T, T), dot(-V, B) / dot(B, B), max(dot(V, gN), 0.02) / (wall ? length(T) * 0.9 : max(1.7, length(B) * 1.2)));
          cf.y = 1.0 - cf.y; rd.y = -rd.y;                                                                                 // v runs down the wall, y up in the room
          vec3 lc = mix(lampCol, vec3(dot(lampCol, vec3(0.3, 0.6, 0.1))), 0.45); glowTex = mix(glowTex, roomLook(cf, rd, r, px, on, lc, bl), kI); bl *= kI * (0.72 + 0.28 * step(0.5, fract(cf.y * 16.0)));      // close by the things in the room keep their colours
        }
        if (wall) { glowTex *= t.a; rough = mix(rough, 0.10, t.a); alb = mix(alb * mix(1.0, 0.35, t.a), vec3(0.30, 0.29, 0.26), bl * t.a); }
        else {                                                     // a pane of its own: the seal round it, a bar between two rooms
          vec2 cf = fract(cs), bar = min(cf, 1.0 - cf); float len = length(cx) + length(cy), w = 0.035; frame = smoothstep(w - len, w + len, bar.x); frame *= smoothstep(0.03, 0.05 + fE, dE);
          glowTex *= frame; alb = mix(vec3(0.035), mix(vec3(0.012, 0.014, 0.016), vec3(0.30, 0.29, 0.26), bl), frame);      // (a blind hangs in the daylight)
          rough = mix(0.55, mix(0.9, 0.06, vMat.z), frame); glass = frame * vMat.z; metal = 0.0; N = normalize(gN + (vec3(fract(r * 71.0), fract(r * 193.0), fract(r * 389.0)) - 0.5) * 0.03 * vMat.z);      // (glass 0: an opening without a pane. No pane hangs quite straight)
        }
      }
      if (id == 17 && t.a > 0.3) { float h = hash3(vec3(floor(vUv * 24.0), seed)); glowTex = mix(vec3(0.15, 1.6, 0.5), h > 0.6 ? vec3(1.9, 0.7, 0.1) : vec3(0.2, 0.9, 2.0), step(0.35, h)) * (0.4 + 0.6 * step(0.35, fract(uTime * (0.3 + h) + h * 9.0))) * t.a * (1.0 - smoothstep(0.2, 0.4, dmg)); }

      // weathering in world space: dust at the foot, rain streaks, a darker underside of everything near the ground
      if (uGrime > 0.0) {
        vec3 w = vWorldPos; vec2 q = abs(gN.x) > abs(gN.z) ? w.zy : w.xy; if (abs(gN.y) > 0.7) q = w.xz;
        float n1 = textureGrad(uMacro, q * vec2(0.021, 0.006), vec2(gPx * 0.012, 0.0), vec2(0.0, gPx * 0.004)).r, n2 = mac(w.xz * 0.011 + w.y * 0.003, 1.0).g;
        float grime = mix(1.0, 0.62 + 0.62 * n1, uGrime * 0.85) * mix(1.0, 0.80 + 0.36 * n2, uGrime);
        ao *= mix(0.50, 1.0, smoothstep(-0.2, 3.6, vLocal.y)) * (0.78 + 0.22 * gN.y);
        alb = mix(alb * grime, vec3(0.075, 0.052, 0.034), uGrime * 0.5 * (1.0 - smoothstep(0.0, 2.6, vLocal.y)) * n2);
      }
      { vec2 cu = cellUv(vWorldPos); ao *= vMore.x * mix(max(texture(uLightTex, cu).b, 0.15), 1.0, clamp((vWorldPos.y - texture(uShoreTex, cu).r) / 60.0, 0.0, 1.0)); }   // in a hall or deep in a canyon little sky arrives

      vec3 glow = glowTex;
      if (vMore.z < -0.5) {                                        // fire (SF.lamp): 'hearth' behind a slit, 'flame' in the open. By day a slit is dark, embers in some
        float ph = fract(-vMore.z), day = clamp(1.7 * vMore.x * dot(uSunCol, vec3(0.15, 0.27, 0.08)), 0.0, 1.0), near = clamp(1.5 - fE * 1.5, 0.0, 1.0); vec3 fc = toLin(vColor.rgb) * uEmissiveTint; vec2 q = vec2(dot(vWorldPos.xz, vMore.z > -2.0 ? normalize(vec2(-gN.z, gN.x) + 1e-5) : vec2(0.8, 0.6)), vWorldPos.y);
        if (vMore.z > -2.0) {
          float n = mac(vec2(q.x * 1.5, q.y * 0.8 - uTime * 0.9) + ph * 40.0, 0.040).r, m = mac(vec2(q.x * 1.8, q.y - uTime * 2.3) + ph * 17.0, 0.085).a, k = smoothstep(0.30, 0.72, n * 0.6 + m * 0.4), beat = 0.90 + 0.10 * sin(uTime * (5.0 + ph * 4.0) + ph * 40.0);
          glow = fc * em * 2.2 * beat * mix(vec3(1.0), mix(vec3(0.42, 0.22, 0.12), vec3(1.35, 1.9, 2.4), k), near); glow *= mix(1.0, step(0.62, ph) * 0.16 * k, day); alb = mix(alb, vec3(0.016, 0.013, 0.011), max(day, 0.6)); rough = 0.95;
        } else {
          float size = 0.25 * exp2(ph * 5.0), n = mac(vec2(q.x, q.y - uTime * 9.0 * sqrt(size)) / size, 0.055).a, m = mac(vec2(q.x * 1.6, q.y * 0.8 - uTime * 14.0 * sqrt(size)) / size + 7.0, 0.11).r, th = max(dot(N, V), 0.0), f = th + (n - 0.5) * 1.1 + (m - 0.5) * 0.5;
          float t = smoothstep(0.15, 1.25, f); alb = vec3(0.0); glow = mix(vec3(1.5, 0.17, 0.012), mix(vec3(3.6, 1.05, 0.09), vec3(5.2, 3.4, 1.1), smoothstep(0.45, 1.0, t)), smoothstep(0.0, 0.5, t));
        }
        em = 0.0;
      }
      if (em >= 0.35) {                                            // a lamp: bright in the middle of its lens, off it is coloured glass
        float c = 1.0; if (F.x < 400.0 && F.z < 400.0) { vec2 a = vec2(F.x / max(F.x + F.y, 1e-4), F.z / max(F.z + F.w, 1e-4)); a = 4.0 * a * (1.0 - a); c = mix(1.0, 0.45 + 0.75 * sqrt(max(a.x * a.y, 0.0)), clamp(1.5 - fE * 4.0, 0.0, 1.0)); }
        glow += toLin(vColor.rgb) * uEmissiveTint * em * 2.2 * vMore.z * c;
      }

      else if (em > 0.0) glow += alb * toLin(uEmissiveTint) * em * 2.6 * vMore.z;      // a thing in a lit room: the lamps in there are not counted one by one

      if (dmg > 0.01) {                                            // soot spreading from noise, embers in its cracks
        float s = mac(vLocal.xz * 0.013 + vLocal.y * 0.017 + vInst.y, 1.0).g * 0.55 + mac(vLocal.xy * 0.05 + vLocal.z * 0.04, 1.0).a * 0.45;
        float k = 0.92 * smoothstep(0.84 - dmg * 0.38, 1.04 - dmg * 0.38, s + 0.10);
        alb = mix(alb, vec3(0.011, 0.010, 0.010), k * 0.94); rough = mix(rough, 0.95, k); metal *= 1.0 - k; glow *= 1.0 - k * 0.8;
        if (dmg > 0.28 && id > 0 && id != 4) {                     // blast holes: torn edges, the machinery behind, fire deep inside
          vec3 an = abs(gN); bvec2 ax = bvec2(an.y > 0.7, an.x > an.z); vec2 q = ax.x ? vLocal.xz : ax.y ? vLocal.zy : vLocal.xy; float face = ax.x ? 1.7 : ax.y ? 3.1 + step(0.0, gN.x) * 2.3 : 7.9 + step(0.0, gN.z) * 2.9;
          const float HC = 11.0; vec2 hi = floor(q / HC); float hd = 9.0, nz = mac(q + vInst.y * 290.0, 0.0034).g * 1.2 + mac(q, 0.0090).g * 0.7;
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {                     // one possible hit per 11 x 11 units of wall
            vec2 cc = hi + vec2(i, j); vec4 hr = hash34(vec3(cc + 64.0, floor(face * 10.0 + 0.5) + seed * 131.0));
            float grow = clamp((dmg - 0.28 - hr.z * 0.62) * 4.0, 0.0, 1.0); if (grow <= 0.0) continue; vec2 dv = (q - (cc + 0.2 + 0.6 * hr.xy) * HC) * vec2(1.0, 0.8 + 0.4 * hr.w); hd = min(hd, length(dv) / ((1.5 + 3.1 * hr.w * hr.w) * grow));
          }
          hd += (nz - 0.95) * 1.1 + (mac(q, 0.031).g - 0.5) * 0.9 + (mac(q + 3.6, 0.083).g - 0.5) * 0.45; float hole = smoothstep(1.0, 0.94, hd), rim = smoothstep(1.32, 1.06, hd) * (1.0 - hole), deep = smoothstep(0.90, 0.10, hd);
          alb = mix(alb, vec3(0.17, 0.15, 0.13) * (0.35 + mac(q, 0.31).a), rim * 0.8);
          if (hole > 0.0) {
            vec3 v2 = V - gN * dot(V, gN); vec2 qs = (ax.x ? v2.xz : ax.y ? v2.zy : v2.xy) * 1.4 / max(dot(V, gN), 0.3); vec4 in4 = textureLod(uMTex, vec3((q - qs) * 0.19, 16.0), log2(max(gPx * 0.19 * float(textureSize(uMTex, 0).x), 1.0)));
            alb = mix(alb, toLin(in4.rgb) * vec3(0.16, 0.12, 0.09) * (1.0 - 0.8 * deep), hole); ao *= 1.0 - 0.7 * hole;
          }
          float fire = mac(q * 1.0 - vec2(0.0, uTime * 0.95), 0.0042).g, beat = 0.75 + 0.25 * sin(uTime * 9.0 + hi.x * 5.0);
          glow = mix(glow * (1.0 - rim), vec3(1.9, 0.40, 0.035) * deep * smoothstep(0.42, 0.62, fire) * beat, hole); glow += vec3(3.0, 0.62, 0.05) * smoothstep(0.10, 0.0, abs(hd - 1.0)) * smoothstep(0.5, 0.75, mac(q, 0.09).a) * 0.7 * beat;
          rough = mix(rough, 1.0, hole); metal *= 1.0 - hole; N = normalize(mix(N, gN, hole)); glass *= 1.0 - hole;
        }
      }
      if (id == 6) {                                               // foliage: rounded light, light through the leaves
        float n0 = mac(vLocal.xz * 0.11 + vLocal.y * 0.07, 1.0).a, n3 = mac(vLocal.xy * 0.27 + vLocal.z * 0.19, 1.0).a;
        alb *= 0.45 + 0.6 * n0 + 0.5 * n3; N = normalize(N + vec3(n0 - 0.5, n3 - 0.5, 0.5 - n0) * 1.6); ao *= 0.55 + 0.45 * n3;
        glow += alb * uSunCol * pow(max(dot(-V, uSun1Dir), 0.0), 3.0) * 0.16 * sunVis(vWorldPos, gN).x;
      }
      else if (fine) { vec3 dn = dFdx(N), dm = dFdy(N); rough = sqrt(sqrt(min(1.0, rough * rough * rough * rough + min(0.5 * (dot(dn, dn) + dot(dm, dm)), 0.18)))); }      // bumps smaller than a pixel make a surface rougher, not sparkling
      vec3 col = shade(alb, rough, metal, N, gN, V, vWorldPos, ao) + glow;
      float alpha = clamp(vColor.a * uAlphaScale, 0.0, 1.0);
      if (glass > 0.3 && rough < 0.3) {                            // glass: a dark body under a Fresnel mirror of the sky
        float f = 0.05 + 0.95 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0); vec3 R = reflect(-V, N); R.y = abs(R.y);
        vec3 refl = skyRefl(R) * 1.15 + uSunCol * 2.2 * smoothstep(0.9965, 0.9993, dot(R, uSun1Dir)) * sunVis(vWorldPos, gN).x;
        #if SF_TIER > 1
        { vec4 s = sceneRefl(vWorldPos + gN * 0.02, reflect(-V, N), 0.0, dither()); refl = mix(refl, s.rgb, s.a); }
        #endif
        col = mix(col, refl * mix(0.35, 1.0, vMore.x), clamp(f + 0.10, 0.0, 1.0) * glass); alpha = clamp(alpha + f * 0.8, 0.0, 1.0);
      }
      #ifdef REFRACT                                               // glass on the particle layer: the finished scene bent through the pane
        float a2 = clamp(alpha, 0.0, 1.0);
        if (uSoft > 0.5) {
          vec2 suv = gl_FragCoord.xy * uRes; float z = -(viewMatrix * vec4(vWorldPos, 1.0)).z; if (sceneZ(suv) < z - 0.02 * z - 0.3) discard;
          #if SF_TIER == 0
          {      // LOW: no second picture of the scene to look into. A clear pane, a little dark, and the sky in it
            float f = clamp(0.05 + 0.95 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0) + 0.07, 0.0, 1.0), k = step(0.5, dmg) * 0.35; vec3 R = reflect(-V, N); R.y = abs(R.y); vec3 rf = skyRefl(R) * 1.2 + uSunCol * 2.6 * smoothstep(0.9965, 0.9993, dot(R, uSun1Dir)) * sunVis(vWorldPos, gN).x;
            gl_FragColor = vec4(rf * f * (1.0 - k) + uAmbUp * vec3(0.030, 0.035, 0.040) * k, 1.0 - (1.0 - f) * 0.76 * (1.0 - k)); return;
          }
          #endif
          vec2 b = (viewMatrix * vec4(normalize(mix(gN, N, 0.12)), 0.0)).xy * vec2(uRes.x / uRes.y, 1.0) * min(0.020, 1.6 / z); if (sceneZ(suv + b) < z) b *= 0.0;
          vec3 bg = vec3(textureLod(uSceneTex, suv + b * 0.97, 0.0).r, textureLod(uSceneTex, suv + b, 0.0).g, textureLod(uSceneTex, suv + b * 1.03, 0.0).b) * vec3(0.62, 0.80, 0.88);
          float f = clamp(0.05 + 0.95 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0), 0.0, 1.0); vec3 R = reflect(-V, N); R.y = abs(R.y); vec3 rf = skyRefl(R) * 1.2 + uSunCol * 2.6 * smoothstep(0.9965, 0.9993, dot(R, uSun1Dir)) * sunVis(vWorldPos, gN).x;
          col = mix(mix(bg, rf, clamp(f + 0.07, 0.0, 1.0)), applyAtmosphereFog(shade(vec3(0.22, 0.24, 0.26), 0.4, 0.4, gN, gN, V, vWorldPos, 1.0), vWorldPos), step(0.5, dmg) * 0.35); gl_FragColor = vec4(col, 1.0); return;
        }
        gl_FragColor = vec4(applyAtmosphereFog(col, vWorldPos) * a2, a2); return;
      #endif
      gl_FragColor = vec4(applyAtmosphereFog(col, vWorldPos), alpha);
    }`;

  // the shadow maps draw everything with one material of three.js: moving parts throw moving shadows
  const uMovers = { value: SF.MOVE_TABLE };
  function moveShadows() {
    const m = gfx.shadows && gfx.shadows.depthMat; if (!m || m.userData.sfMoves || !m.isMeshDepthMaterial) return; m.userData.sfMoves = true; m.defines = Object.assign({}, m.defines, SF.moveDefine); const was = m.onBeforeCompile;
    m.onBeforeCompile = function (sh, r) {
      if (was) was.call(this, sh, r); sh.uniforms.uMovers = uMovers; sh.uniforms.uTimeM = gfx.sharedUniforms({}).uTime;
      sh.vertexShader = MOVE_GLSL + 'uniform float uTimeM; attribute vec4 aExt; attribute vec2 aInst;\n' + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position; { vec3 nn = vec3(0.0); int mv = int(aExt.z * 255.0 + 0.5); if (mv > 0) sfMove(mv, aInst.y, uTimeM, transformed, nn); }');
    };
    m.needsUpdate = true;
  }

  // opts: { damage, alphaScale, emissive: [r,g,b], transparent, additive, side, inst (aInst attribute), grime 0..1 }
  gfx.modelMaterial = function (opts) {
    opts = opts || {}; moveShadows();
    const T = gfx.tex;
    const m = new THREE.ShaderMaterial({
      uniforms: gfx.sharedUniforms({
        uMTex: SF.textures.U.uMTex, uMNrm: SF.textures.U.uMNrm, uMacro: { value: T.macro }, uMovers,
        uDamage: { value: opts.damage || 0 }, uAlphaScale: { value: opts.alphaScale === undefined ? 1 : opts.alphaScale },
        uEmissiveTint: { value: V3(opts.emissive || [1.15, 1.05, 0.85]) }, uGrime: { value: opts.grime || 0 },
      }),
      defines: Object.assign({}, SF.moveDefine, opts.inst ? { SF_INST: 1 } : {}, opts.refract ? { REFRACT: 1 } : {}),
      vertexShader: MODEL_VS, fragmentShader: gfx.GLSL_COMMON + MODEL_FS, side: opts.side || THREE.FrontSide,
    });
    m.defaultAttributeValues = Object.assign({}, m.defaultAttributeValues, { aFace: [1, 1, 1, 1], aExt: [1, 0, 0, 0] });      // a geometry of somebody else's making: no edges
    if (opts.refract) Object.assign(m.uniforms, { uSceneTex: gfx.fxScene3, uDepth: gfx.fxDepth, uInvProj: gfx.fxInvProj, uRes: gfx.fxRes, uSoft: gfx.fxSoft });
    if (opts.transparent || opts.additive) {
      m.transparent = true; m.depthWrite = false; if (opts.refract) { m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; }
      if (opts.additive) m.blending = THREE.AdditiveBlending;
    }
    return m;
  };

  // Mesh(es) for a MeshBuilder: opaque + translucent parts in one Group. opts as modelMaterial.
  gfx.buildModel = function (mb, scale, opts) {
    const g = mb.toGeometry(scale || 1), group = new THREE.Group();
    if (g.opaque) group.add(new THREE.Mesh(g.opaque, gfx.modelMaterial(opts)));
    if (g.translucent) {
      const tm = new THREE.Mesh(g.translucent, gfx.modelMaterial(Object.assign({}, opts, { transparent: true })));
      tm.renderOrder = 2; group.add(tm);
    }
    return group;
  };

})(window);
