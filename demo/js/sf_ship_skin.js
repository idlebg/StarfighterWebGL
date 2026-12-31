// sf_ship_skin.js — what only the player's own ship has. On top of the surface of all models (sf_model_shader.js): nozzles as hot as the engines are now, the light of the
// flames on the tail, a green that stays green in the shade, scars that stay until it is repaired. And in the effects' layer (SF.gfx.fxScene): the fire behind the engines, a
// cone of gas followed step by step along the eye's ray, so that one can look at it from any side and into it, and the shimmer of the shields where something strikes them.
//   SF.shipSkin.dress(group)    gives the meshes of a ship this surface (before it is drawn for the first time); material(m, true): one material, without the scars
//   SF.shipSkin.HEAT + depth    the lamp byte of a hot part, depth 0 (the rim) .. 15 (the heart): its colour is scorched metal when it is cold, its light comes from uShipHeat
//   SF.shipSkin.U               the numbers of now: uShipHeat (heat 0..1.1, burner 0..1, engine 0..1, how much light the flames throw), uShipFill, uShipHall (the lamps of a hall above it), uShipSky (how much of the sky gets
//                               there, 1 outside), uShipNight (how dark it is: strips on fins and wings light up), uShipPick (the page SHIP: which part, how bright, only shown 0..1), uScar[8] (place and size in the
//                               mesh's own units), uScarK[8] (how hot it still is, a number of its own), uFlameAt[2] (scene)
//   new SF.ShipFire()           .group; .gain (how bright the shell may be: little in the dark); .set(matrix of the ship, scale) once a frame; .fire (length, burner, strength, engine 0..1, up to 2: the megaship's fire); .upper.visible: its second pair of flames
// sf_ship_view.js writes all of it every frame; nothing here knows the simulation. Units: the ship's model units (nose to -Z). invented look.
(function (SF) {
  'use strict';
  const v4 = (n) => ({ value: Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, 0)) }), SCARS = 8, HITS = 4;
  const U = { uOwn: { value: 1 }, uShipHeat: { value: new THREE.Vector4(0.30, 0, 0.4, 0) }, uShipFill: { value: 0.66 }, uShipHall: { value: new THREE.Vector3(0, 0, 0) }, uShipSky: { value: 1 }, uShipNight: { value: 0.1 }, uShipPick: { value: new THREE.Vector4(0, 0, 0, 0) }, uScar: v4(SCARS), uScarK: { value: Array.from({ length: SCARS }, () => new THREE.Vector2(0, 0)) }, uFlameAt: { value: [new THREE.Vector3(0, -1e4, 0), new THREE.Vector3(0, -1e4, 0)] } };
  const HEAT = SF.shipModel ? SF.shipModel.HEAT : 144;

  // ---- the surface: a few lines more in the shader of the models. Every anchor must be there (tests/ship_model_test.js looks)
  const HOT = /* glsl */`
    vec3 hotCol(float t, float lv) {                               // glowing metal and gas (sRGB): dark red, orange, yellow, nearly white; a stronger engine burns whiter; from 1 to 2 the blue-white of the megaship
      float mg = clamp(lv - 1.0, 0.0, 1.0); lv = min(lv, 1.0);
      vec3 c = mix(vec3(0.26, 0.015, 0.0), vec3(0.88, 0.20, 0.025), smoothstep(0.08, 0.42, t)); c = mix(c, vec3(1.0, 0.54, 0.12), smoothstep(0.38, 0.70, t));
      c = mix(c, mix(vec3(1.0, 0.86, 0.56), vec3(0.98, 0.95, 0.90), lv), smoothstep(0.66, 1.05, t)); if (mg <= 0.0) return c;
      return mix(c, mix(mix(vec3(0.05, 0.05, 0.34), vec3(0.16, 0.42, 1.0), smoothstep(0.10, 0.50, t)), vec3(0.80, 0.92, 1.0), smoothstep(0.52, 1.0, t)), mg);
    }
    float hotLight(float t) { return t * t * (0.70 + 0.95 * t); }`;
  const VERT = [
    ['uniform float uTime;', 'uniform float uTime, uShipNight; uniform vec4 uShipHeat; varying vec3 vOwnN;' + HOT],
    ['if (lamp > 127.5) {', /* glsl */`vOwnN = n; if (lamp > 159.5) vMore.z = uShipNight; else if (lamp > 143.5) { float dp = fract(lamp / 16.0), T = uShipHeat.x * (0.26 + 0.90 * dp) + uShipHeat.y * 0.20 * (1.0 - dp), k = smoothstep(0.10, 0.34, T); vColor.rgb = mix(aColor.rgb, hotCol(T, uShipHeat.z), k); vMore.z = hotLight(T) * k; } else if (lamp > 127.5) {`],
  ];
  const FRAG = [
    ['uniform vec3 uEmissiveTint;', /* glsl */`uniform vec3 uEmissiveTint;
      varying vec3 vOwnN; uniform float uOwn; uniform vec4 uShipHeat, uScar[${SCARS}]; uniform vec2 uScarK[${SCARS}]; uniform float uShipFill, uShipSky, uShipNight; uniform vec4 uShipPick; uniform vec3 uShipHall, uFlameAt[2]; float scarFire = 0.0;
      float shipPick(vec3 p) {                                     // is this place on the part that the page SHIP shows (model units)? 1 guns, 2 engines, 3 what steers, 4 all of it a little, 5 the whole mesh
        float k = uShipPick.x, a = abs(p.x); if (k < 0.5 || k > 5.5) return 0.0; if (k > 4.5) return 1.0; if (k > 3.5) return 0.45;
        if (k < 1.5) return max(step(abs(a - 4.52), 0.20) * step(p.z, 1.22), step(a, 0.27) * step(p.y, -0.13) * step(p.z, -3.15) * step(-5.2, p.z)); if (k < 2.5) return step(0.66, a) * step(a, 1.80) * step(-1.52, p.z) * step(p.y, 0.64);
        return max(step(1.26, p.z) * step(1.80, a) * step(a, 5.03) * step(abs(p.y), 0.17), step(0.46, p.y) * step(1.22, a) * step(0.7, p.z));
      }`],
    // his own ship is a few thousand points of the picture: LOW gives it the worn edges and the dirt of the other levels too
    ['bool fine = uDetail > 0.5;', 'bool fine = true;'],
    ['if (relSh > 0.0) N = ', /* glsl */`
      #if SF_TIER == 0
      { // LOW: no plate is cut out of the hull, its joints are paint, as wide as the gaps of the other levels. The line is the share of the point that it covers: far away it grows pale, it never crawls
        float w = max(fE, 1e-4), q = clamp((0.017 - dE) / w + 0.5, 0.0, 1.0) - clamp((-0.017 - dE) / w + 0.5, 0.0, 1.0); alb *= 1.0 - 0.80 * q; rough = mix(rough, 0.8, q); }
      #endif
      vec3 mP = vLocal * ${(1 / SF.SHIP_MODEL_SCALE()).toFixed(5)}, oN = normalize(vOwnN + vec3(0.0, 1e-5, 0.0)); bool painted = id == 12 && em < 0.35;      // mP: where on the ship (model units)
      #if SF_TIER > 0
      if (painted) { rough = clamp(0.17 + (rough - 0.34) * 0.75, 0.13, 0.62); N = normalize(mix(N, gN, 0.45)); }      // lacquer over the paint: it fills the small bumps and mirrors the sky
      #endif
      #if SF_TIER > 1
      if (uOwn > 0.5) { // ULTRA: what the air, the engines and the hands of the crew have left on it (not on what hangs under it). Streaks run aft from every joint, soot lies where the fire licks, the paint is gone where the wind meets it
        float a = abs(mP.x), wind = smoothstep(0.55, 0.96, -oN.z), ex = length(vec2(a - 1.18, mP.y - 0.06)), across = mP.x * 1.3 + mP.y, n0 = mac(vec2(across * 0.9, mP.z * 0.10) + 3.7, 0.55).a, n1 = mac(vec2(across, mP.z * 0.55), 0.17).r, fine_ = mac(mP.xz + mP.y * 0.8, 0.43).g;
        float soot = smoothstep(1.30, 2.70, mP.z + (n1 - 0.5) * 1.5) * smoothstep(0.95, 0.52, ex) * 0.85 + smoothstep(2.1, 2.85, mP.z + (n0 - 0.5) * 0.7) * 0.35 + smoothstep(0.35, 0.95, mP.z) * smoothstep(0.16, 0.05, abs(a - 4.52)) * 0.45 * n0, streak = smoothstep(0.52, 0.80, n0 * 0.72 + n1 * 0.34) * (0.35 + 0.65 * abs(oN.y));
        if (painted) {
          alb *= 1.0 - 0.34 * streak; alb = mix(alb, vec3(0.030, 0.026, 0.022), clamp(soot, 0.0, 0.88)); rough = clamp(rough + 0.30 * soot + 0.16 * streak + 0.10 * (fine_ - 0.5), 0.12, 0.8);
          float chip = smoothstep(0.62, 0.70, wind * 0.55 + fine_ * 0.62 - 0.10); alb = mix(alb, vec3(0.44, 0.435, 0.42), chip * 0.85); metal = mix(metal, 0.9, chip); rough = mix(rough, 0.34, chip);
          vec4 pr = shipPrint(mP, oN); alb = mix(alb, pr.rgb, pr.a * (0.90 - 0.45 * smoothstep(0.45, 0.8, fine_)));
        } else if (id == 19) { // the petals: steel that has been hot, straw, purple, blue, burnt at the rim
          float h = clamp((mP.z - 2.34) / 0.62 + (n1 - 0.5) * 0.35, 0.0, 1.0); vec3 tint = mix(mix(vec3(0.80, 0.76, 0.70), vec3(0.86, 0.58, 0.24), smoothstep(0.05, 0.35, h)), mix(vec3(0.42, 0.24, 0.46), vec3(0.16, 0.24, 0.52), smoothstep(0.50, 0.75, h)), smoothstep(0.34, 0.58, h)); alb = mix(alb * tint * 1.6, vec3(0.035, 0.030, 0.030), smoothstep(0.80, 1.0, h) * 0.8); metal = 0.85; rough = 0.30 + 0.25 * smoothstep(0.7, 1.0, h) + 0.12 * (fine_ - 0.5);
        }
        if (uWet > 0.0) { vec2 q = vec2(across * 2.2, mP.z * 0.75 - uTime * 0.9); vec3 d = vec3(mac(q, 0.60).r - 0.5, 0.0, mac(q + 5.3, 0.60).a - 0.5); N = normalize(N + d * 0.55 * uWet * (0.4 + 0.6 * abs(oN.y))); rough = mix(rough, 0.10, 0.6 * uWet); }      // rain runs aft over it
      }
      #endif
      for (int i = 0; i < ${SCARS}; i++) {                                                     // where something struck: soot, in the middle the bare torn metal, for a while its rim still glows
        vec4 s = uScar[i]; if (s.w <= 0.0) continue; vec3 q = (vLocal - s.xyz) / s.w; float d = length(q); if (d > 2.3) continue;
        vec2 w = vec2(q.x + q.y * 0.6, q.z - q.y * 0.7) + uScarK[i].y; float n0 = mac(w, 0.013).g, n1 = mac(w, 0.05).a, r = d + (n0 - 0.5) * 1.7 + (n1 - 0.5) * 0.55;      // (coarse: with a finer grain its rim was everywhere, an orange sponge)
        float soot = smoothstep(1.38, 0.45, r), bare = smoothstep(0.47, 0.38, r), rim = smoothstep(0.17, 0.0, abs(r - 0.46));
        alb = mix(alb, vec3(0.014, 0.012, 0.011), soot * 0.93); rough = mix(rough, 0.92, soot); alb = mix(alb, vec3(0.13, 0.115, 0.10) * (0.4 + 1.2 * n1), bare); metal = mix(metal * (1.0 - soot), 0.75, bare); rough = mix(rough, 0.55, bare);
        N = normalize(N + q * bare * 0.55); em *= 1.0 - max(soot, bare); scarFire += rim * uScarK[i].x + bare * uScarK[i].x * uScarK[i].x * 0.5;
      }
      if (relSh > 0.0) N = `],
    ['vec3 col = shade(alb, rough, metal, N, gN, V, vWorldPos, ao) + glow;', /* glsl */`float open_ = ao; ao *= uShipSky;
      vec3 col = shade(alb, rough, metal, N, gN, V, vWorldPos, ao) + glow;
      { // a part of the sky's light without its colour, or the green is slate wherever the sun does not shine; and the light of the ship's own flames
        vec3 own = vec3(dot(ambient(N), vec3(0.30, 0.55, 0.15)) * uShipFill * ao); own *= 0.75 + 0.5 * max(dot(N, V), 0.0); own += uShipHall * (0.42 + 0.40 * N.y + 0.18 * dot(N, V)) * open_;
        for (int i = 0; i < 2; i++) { vec3 d = uFlameAt[i] - vWorldPos; float r2 = dot(d, d) + 0.02; own += mix(mix(vec3(1.0, 0.36, 0.09), vec3(1.0, 0.76, 0.62), uShipHeat.y), vec3(0.34, 0.60, 1.0), clamp(uShipHeat.z - 1.0, 0.0, 1.0)) * uShipHeat.w * max(dot(N, d) / sqrt(r2), 0.0) * 0.05 / r2; }
        col += alb * (1.0 - metal * 0.7) * own + mix(vec3(1.7, 0.13, 0.008), vec3(5.4, 1.75, 0.24), smoothstep(0.30, 0.95, scarFire)) * min(scarFire, 1.5) * (1.1 - 1.35 * uShipNight) * (0.72 + 0.28 * sin(uTime * 11.0 + vLocal.x * 9.0));
        float pk = uShipPick.x < 0.5 || em > 0.9 ? 0.0 : shipPick(vLocal * ${(1 / SF.SHIP_MODEL_SCALE()).toFixed(5)});
        if (pk > 0.0) { vec3 pc = mix(vec3(0.13, 0.60, 1.0), vec3(1.0, 0.62, 0.20), uShipPick.w); float f = 1.0 - clamp(dot(N, V), 0.0, 1.0), net = 0.62 + 0.38 * sin(vLocal.y * 210.0 + vLocal.z * 40.0 - uTime * 7.0); if (uShipPick.x < 3.5 || uShipPick.x > 4.5) col = mix(col, pc * (0.16 + 1.5 * dot(alb, vec3(0.3, 0.6, 0.1)) + 0.9 * f * f) * net, 0.86 * uShipPick.z * pk); col += pc * pk * uShipPick.y * (0.10 + 1.5 * f * f * f); }
      }`],
  ];
  FRAG.push(['clamp(f + 0.10, 0.0, 1.0) * glass); alpha = clamp(alpha + f * 0.8, 0.0, 1.0);', /* glsl */`clamp(f + 0.10, 0.0, 1.0) * glass); 
        #if SF_TIER > 1
        { float t = 1.0 - (1.0 - f) * (1.0 - vColor.a * 0.8); col = (refl * f * 1.25 + toLin(vColor.rgb) * ambient(N) * 0.5 * vColor.a) / max(t, 0.02); alpha = t; }
        #else
        alpha = clamp(alpha + f * 0.8, 0.0, 1.0);
        #endif`]);
  // ---- ULTRA: the small print. One sheet of our own words, drawn when somebody first flies there: white on nothing. DECAL: middle and half size on the ship (side: seen from the side, else from above), field of the sheet
  const PRINT = /* glsl */`
    #if SF_TIER > 1
      uniform sampler2D uPrint;
      vec4 print1(vec2 p, vec2 at, vec2 h, vec4 f, vec3 c) { vec2 q = (p - at) / h; if (max(abs(q.x), abs(q.y)) > 1.0) return vec4(0.0); vec2 uv = f.xy + (q * 0.5 + 0.5) * f.zw; return vec4(c, textureLod(uPrint, uv, clamp(log2(max(gPx * ${(1 / SF.SHIP_MODEL_SCALE()).toFixed(3)} / (2.0 * h.x) * f.z * 1024.0, 1.0)) - 0.4, 0.0, 6.0)).r); }
      vec4 shipPrint(vec3 p, vec3 n) {                             // from behind and above, letters stand upright for whoever looks along the ship
        const vec3 W = vec3(0.86, 0.87, 0.82), D = vec3(0.030, 0.034, 0.034), Y = vec3(0.90, 0.62, 0.05); vec4 r = vec4(0.0); float s = p.x < 0.0 ? -1.0 : 1.0; vec2 t = vec2(p.x, p.z);
        #define PUT(e) { vec4 o = e; if (o.a > r.a) r = o; }
        if (n.y > 0.45) {
          PUT(print1(t, vec2(s * 4.52, 1.12), vec2(0.36, 0.080), vec4(0.0, 0.0, 0.5, 0.25), W)) PUT(print1(t, vec2(s * 2.80, 0.86), vec2(0.22, 0.24), vec4(0.5, 0.0, 0.25, 0.5), W))
          PUT(print1(t, vec2(s * 2.11, 1.62), vec2(0.24, 0.036), vec4(0.0, 0.375, 0.5, 0.125), W)) PUT(print1(t, vec2(0.0, 0.74), vec2(0.34, 0.050), vec4(0.0, 0.5, 0.5, 0.125), W)) PUT(print1(t, vec2(0.0, -3.50), vec2(0.20, 0.032), vec4(0.0, 0.625, 0.5, 0.125), W))
        } else if (abs(n.x) > 0.55) {
          float f = n.x > 0.0 ? 1.0 : -1.0; vec2 q = vec2(-p.z * f, -p.y); bool finn = p.y > 0.55 && p.z > 0.8;
          if (finn) { PUT(print1(q, vec2(-1.98 * f, -1.255), vec2(0.30, 0.125), vec4(0.5, 0.5, 0.5, 0.25), W)) PUT(print1(q, vec2(-1.86 * f, -0.80), vec2(0.30, 0.045), vec4(0.0, 0.625, 0.5, 0.125), W)) }
          else { PUT(print1(q, vec2(3.46 * f, -0.10), vec2(0.42, 0.105), vec4(0.0, 0.0, 0.5, 0.25), W)) PUT(print1(q, vec2(-1.02 * f, -0.10), vec2(0.42, 0.060), vec4(0.0, 0.25, 0.5, 0.125), Y)) PUT(print1(q, vec2(0.40 * f, 0.22), vec2(0.30, 0.045), vec4(0.0, 0.5, 0.5, 0.125), D)) }
        }
        return r;
      }
    #endif`;
  FRAG.push(['// is the lamp of this room on:', PRINT + '\n    // is the lamp of this room on:']);
  const print = { value: null };
  function sheet() {
    if (print.value || typeof document === 'undefined') return; const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'), T = (t, px, X, Y, w, bold) => { x.font = (bold || 700) + ' ' + px + 'px "Arial Narrow", "Roboto Condensed", Arial, sans-serif'; x.fillText(t, X, Y, w); }; x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 1024); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'center';
    T('IDLE 07', 190, 256, 134, 490, 900); T('DANGER  JET BLAST', 62, 256, 320, 480); T('NO STEP     NO STEP', 58, 256, 448, 480); T('LIFT HERE  \u25B2  2 POINTS', 54, 256, 576, 480); T('CUT HERE FOR RESCUE  \u25BA', 50, 256, 704, 480); T('07', 330, 640, 270, 240, 900); T('SF 07', 176, 768, 640, 490, 900);
    x.lineWidth = 9; x.strokeStyle = '#fff'; x.strokeRect(14, 268, 484, 104); const t = print.value = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 8; t.needsUpdate = true;
  }
  const swap = (src, list) => { for (const [a, b] of list) { if (!src.includes(a)) { console.error('sf_ship_skin: not in the shader of the models: ' + a); continue; } src = src.replace(a, () => b); } return src; };
  const NONE = { uOwn: { value: 0 }, uShipPick: { value: new THREE.Vector4(0, 0, 0, 0) }, uScar: v4(SCARS), uScarK: { value: Array.from({ length: SCARS }, () => new THREE.Vector2(0, 0)) } };
  // bare: without the scars (what hangs on the ship has a frame of its own, the places would be wrong there)
  function material(m, bare) { if (!m || !m.isShaderMaterial || m.userData.ship) return m; m.userData.ship = true; m.vertexShader = swap(m.vertexShader, VERT); m.fragmentShader = swap(m.fragmentShader, FRAG); Object.assign(m.uniforms, U, { uPrint: print }, bare ? NONE : null); if (SF.gfx.quality && SF.gfx.quality.models > 1) sheet(); m.needsUpdate = true; return m; }
  const dress = (group) => { group.traverse((o) => { if (o.isMesh) material(o.material); }); return group; };

  // ---- the fire. One draw for both engines: a shut prism round each axis, its far side drawn, the ray followed through the gas in it. Nothing sticks out where the ship is in
  // front of it, because the ray ends at the scene (depth of the finished picture)
  const FIRE_VS = /* glsl */`
    attribute float aSide; uniform vec4 uFire, uPipe; varying vec3 vP; flat varying vec3 vCam, vRow; flat varying float vSide;
    void main() {
      vec3 p = vec3(aSide * uPipe.x, uPipe.yz) + vec3(position.xy * 0.84, position.z * uFire.x) * uPipe.w; mat4 mv = viewMatrix * modelMatrix; vP = p; vSide = aSide;
      vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz; vRow = -vec3(mv[0][2], mv[1][2], mv[2][2]); gl_Position = projectionMatrix * mv * vec4(p, 1.0);
    }`;
  const FIRE_FS = /* glsl */`
    precision highp sampler3D; varying vec3 vP; flat varying vec3 vCam, vRow; flat varying float vSide; uniform vec4 uFire, uPipe; uniform float uTime; uniform sampler3D uNoise;
    uniform sampler2D uDepth; uniform mat4 uInvProj; uniform vec2 uRes; uniform float uSoft;
    void main() {
      vec3 ro = (vCam - vec3(vSide * uPipe.x, uPipe.yz)) / uPipe.w, rd = normalize(vP - vCam); float L = uFire.x, burn = uFire.y, lv = min(uFire.w, 1.0), mg = clamp(uFire.w - 1.0, 0.0, 1.0),      // (all of it in the pipe's own size)
        a = max(dot(rd.xy, rd.xy), 1e-7), b = dot(ro.xy, rd.xy), h = b * b - a * (dot(ro.xy, ro.xy) - 0.62); if (h <= 0.0) discard;
      h = sqrt(h); float iz = 1.0 / (abs(rd.z) < 1e-5 ? 1e-5 : rd.z), z0 = -ro.z * iz, z1 = (L - ro.z) * iz, t0 = max(max((-b - h) / a, min(z0, z1)), 0.0), t1 = min((-b + h) / a, max(z0, z1)), way = dot(vRow, rd) * uPipe.w;
      if (uSoft > 0.5) { vec2 uv = gl_FragCoord.xy * uRes; vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, texture(uDepth, uv).r * 2.0 - 1.0, 1.0); t1 = min(t1, -p.z / p.w / max(way, 1e-4)); }
      if (t1 <= t0) discard;
      float dt = (t1 - t0) / float(STEPS), jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5; vec3 sum = vec3(0.0);
      const float CELL = 1.02; vec3 gold = mix(vec3(1.0, 0.56, 0.20), vec3(1.0, 0.86, 0.66), lv), blue = mix(vec3(0.13, 0.22, 1.0), vec3(0.10, 0.38, 1.0), lv) * 0.72, tail = vec3(1.0, 0.27, 0.045); blue *= 0.05 + 0.95 * burn * sqrt(burn); if (mg > 0.0) { gold = mix(gold, vec3(0.62, 0.82, 1.0), mg); blue = mix(blue, vec3(0.05, 0.26, 1.0) * (0.12 + 1.18 * burn), mg); tail = mix(tail, vec3(0.24, 0.16, 1.0), mg); }
      for (int i = 0; i < STEPS; i++) {
        vec3 p = ro + rd * (t0 + (float(i) + 0.5 + jit * 0.8) * dt); float z = p.z, u = z / L, r = length(p.xy), out_ = smoothstep(0.30, 0.72, z);
        vec3 n = texture(uNoise, vec3(p.xy * 0.55 + vSide * 0.31, z * 0.20 - uTime * 2.6)).rgb; float wild = smoothstep(0.02, 0.75, u);
        float w = 0.365 * mix(1.0, 0.50, smoothstep(0.0, 1.0, u)) * (1.0 + 0.15 * burn * cos((z - 0.62) / CELL * 6.2831853) * exp(-z * 0.30)), q = r / w + (n.r - 0.5) * 1.5 * wild;
        float body = exp(-q * q * 1.7), hull_ = exp(-pow((q - 0.86) / 0.30, 2.0)), fade = pow(max(1.0 - u, 0.0), 1.55), heart = exp(-q * q * 4.2) * exp(-z * mix(2.2, 0.85, burn));
        float f = (z - 0.60) / CELL, k = fract(f) - 0.40, kk = k < 0.0 ? k * 2.9 : k * 1.75, rk = r / (0.80 * w * sqrt(max(1.0 - kk * kk, 0.0)) + 0.03), knot = exp(-rk * rk * 2.2) * smoothstep(1.0, 0.25, abs(kk)) * step(0.0, f) * exp(-z * 0.24) * fade;
        sum += (mix(blue, tail, smoothstep(0.30, 0.85, u + (n.g - 0.5) * 0.35)) * (hull_ * 0.95 + body * 0.22) * fade * out_ * (0.55 + 0.9 * n.b) + gold * (heart * mix(1.2, 3.6, burn) + knot * mix(0.35, 12.0, burn))) * dt;
      }
      sum *= uFire.z; if (max(sum.r, max(sum.g, sum.b)) < 0.002) discard; gl_FragColor = vec4(min(sum, vec3(60.0)), 0.0);
    }`;

  // ---- the shields: a shell round the ship that is not there until something strikes it. Then a few of its cells show round that place, only their thin edges, running outward,
  // and a third of a second later they are gone: the ship is seen all the time
  const SHELL_VS = /* glsl */`
    varying vec3 vP, vD; flat varying vec3 vCam; varying float vZ; const vec3 MID = vec3(0.0, 0.30, -1.35), HALF = vec3(6.30, 1.85, 5.70);
    void main() { vD = position; vP = MID + position * HALF; vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz; vec4 v = viewMatrix * modelMatrix * vec4(vP, 1.0); vZ = -v.z; gl_Position = projectionMatrix * v; }`;
  const SHELL_FS = /* glsl */`
    varying vec3 vP, vD; flat varying vec3 vCam; varying float vZ; uniform vec4 uHit[${HITS}], uHitK[${HITS}]; uniform float uTime, uGain;
    ${SF.GLSL_SOFT || ''}
    float cells(vec2 p, out float id) { const vec2 s = vec2(1.0, 1.7320508); vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5, h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s); vec3 q = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec3(h.xy, dot(c.xy, vec2(7.1, 3.3))) : vec3(h.zw, dot(c.zw, vec2(5.3, 9.1)) + 4.0); id = fract(sin(q.z) * 43.7); q.xy = abs(q.xy); return max(dot(q.xy, s * 0.5), q.x); }
    void main() {
      const vec3 HALF = vec3(6.30, 1.85, 5.70); vec3 D = normalize(vD), c = vec3(0.0);
      for (int i = 0; i < ${HITS}; i++) {
        vec4 H = uHit[i], K = uHitK[i]; if (H.w <= 0.0) continue;      // H: where, how strong · K: colour, age 0..1
        float ang = acos(clamp(dot(D, H.xyz), -1.0, 1.0)), age = K.w, R = 0.30 + 0.32 * H.w; if (ang > R) continue; float run = R * (0.35 + 1.3 * age), die = (1.0 - age) * (1.0 - age);
        vec3 t = normalize(cross(H.xyz, abs(H.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), b = cross(t, H.xyz); vec2 p = vec2(dot(D, t), dot(D, b)); p *= ang / max(length(p), 1e-4) * 10.0; float id, e = cells(p, id), fw = fwidth(e) + 0.004;
        float net = mix(0.30, smoothstep(0.5 - 0.030 - fw * 1.6, 0.5 - fw * 0.5, e), smoothstep(0.35, 0.10, fw)), lit = smoothstep(run + 0.10, run - 0.04, ang) * smoothstep(R, R * 0.30, ang);
        c += K.rgb * H.w * die * (net * lit * (1.1 + 1.1 * exp(-pow((ang - run) * 9.0, 2.0))) + 0.75 * exp(-ang * ang * 90.0) * (1.0 - age));
      }
      c *= uGain * (gl_FrontFacing ? 1.0 : 0.35) * softFade(vZ, 0.4) * smoothstep(0.4, 2.0, vZ); float m = max(c.r, max(c.g, c.b)); if (m < 0.002) discard; gl_FragColor = vec4(c, min(0.62, m * 0.6));      // (it takes a part of what is behind it away: light alone cannot be seen on snow. Where the shell is seen edge-on its cells run together into a line of light)
    }`;

  class ShipFire {
    constructor() {
      const gfx = SF.gfx, soft = { uDepth: gfx.fxDepth, uInvProj: gfx.fxInvProj, uRes: gfx.fxRes, uSoft: gfx.fxSoft }, add = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
      this.fire = new THREE.Vector4(1, 0, 0, 0.4); this.noise = { value: null }; this.gain = { value: 1.6 }; this.hit = Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 1, 0)); this.hitK = Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 0, 1)); this.next = 0;
      const P = [], S = [], I = [], n = 12; for (const s of [-1, 1]) { const o = P.length / 3; for (const z of [0, 1]) { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; P.push(Math.cos(a), Math.sin(a), z); S.push(s); } P.push(0, 0, z); S.push(s); } for (let i = 0; i < n; i++) { const j = (i + 1) % n, q = n + 1; I.push(o + i, o + j, o + q + j, o + i, o + q + j, o + q + i, o + n, o + j, o + i, o + q + n, o + q + i, o + q + j); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I);
      const mat = (vs, fs, u, side, defines) => new THREE.ShaderMaterial(Object.assign({ uniforms: gfx.sharedUniforms(Object.assign(u, soft)), vertexShader: vs, fragmentShader: fs, side, defines: defines || {} }, add));
      const pipe = (x, y, z, q) => { const m = new THREE.Mesh(g, mat(FIRE_VS, FIRE_FS, { uFire: { value: this.fire }, uPipe: { value: new THREE.Vector4(x, y, z, q) }, uNoise: this.noise }, THREE.BackSide, { STEPS: 16 })); m.renderOrder = 3; return m; }; this.flame = pipe(1.18, 0.06, 2.40, 1); this.upper = pipe(0.70, 0.71, 2.38, 0.5); this.upper.visible = false;      // (upper: the megaship's second pair)
      this.shell = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), mat(SHELL_VS, SHELL_FS, { uHit: { value: this.hit }, uHitK: { value: this.hitK }, uGain: this.gain }, THREE.DoubleSide)); this.shell.renderOrder = 4;
      this.group = new THREE.Group(); this.group.matrixAutoUpdate = false; for (const m of [this.flame, this.upper, this.shell]) { m.frustumCulled = false; m.matrixAutoUpdate = false; this.group.add(m); } this.shell.visible = false; this._s = new THREE.Matrix4();
    }
    steps(n) { for (const f of [this.flame, this.upper]) { const d = f.material.defines; if (d.STEPS !== n) { d.STEPS = n; f.material.needsUpdate = true; } } }
    // the ship's place of this frame; scale: model units -> its mesh
    set(m, scale) { this.group.matrix.copy(m).multiply(this._s.makeScale(scale, scale, scale)); this.group.matrixWorldNeedsUpdate = true; }
    // something struck from the direction d (model frame): color rgb, power 0..1
    strike(d, color, power) { const i = this.next; this.next = (i + 1) % HITS; const l = Math.hypot(d[0] / 6.30, d[1] / 1.85, d[2] / 5.70) || 1; this.hit[i].set(d[0] / 6.30 / l, d[1] / 1.85 / l, d[2] / 5.70 / l, power); this.hitK[i].set(color[0], color[1], color[2], 0); this.shell.visible = true; }
    step(dt) { let on = false; for (let i = 0; i < HITS; i++) { const h = this.hit[i], k = this.hitK[i]; if (h.w <= 0) continue; k.w += dt / 0.34; if (k.w >= 1) h.w = 0; else on = true; } this.shell.visible = on; }
  }
  SF.shipSkin = { U, HEAT, SCARS, dress, material, anchors: [VERT.map((a) => a[0]), FRAG.map((a) => a[0])] }; SF.ShipFire = ShipFire;
})(window.SF = window.SF || {});
