// sf_cruiser_skin.js — what the cruisers have on top of the surface of all models (sf_model_shader.js). They are drawn in many copies and every copy carries its own state in
// aFly = (heat of its engines 0..1.15, power of its lamps and windows 0..1, alarm 0..1, how fresh a hit is 0..1): nozzles glow with the ship's own thrust and light the hull behind them, lamps
// and windows go out when the power fails, in need they turn red and beat, plates are missing when she is hurt and the wound under them glows. And what makes a ship found by the eye: the air
// takes a little less from her, against a white sky she has a dark rim, against night and space a thin light one in the colour of her side.
//   SF.cruiserSkin.material({ engines: [[x, y, z, r] ...], side, glass })     one for every design and side, all with the same program      warm(): has them translated before the first picture
// Lamp bytes: sf_models_cruisers.js. sf_cruiser_view.js writes the numbers; nothing here knows the simulation. invented look.
(function (SF) {
  'use strict';
  const HOT = /* glsl */`
    vec3 cruiserHot(float t, float side) {                         // glowing metal (sRGB). Theirs: dark red, orange, nearly white; ours: deep blue, azure, white
      vec3 a = mix(vec3(0.24, 0.015, 0.0), vec3(0.90, 0.19, 0.025), smoothstep(0.08, 0.42, t)); a = mix(a, vec3(1.0, 0.52, 0.12), smoothstep(0.38, 0.70, t)); a = mix(a, vec3(1.0, 0.86, 0.60), smoothstep(0.66, 1.05, t));
      vec3 b = mix(vec3(0.02, 0.03, 0.22), vec3(0.03, 0.22, 0.92), smoothstep(0.08, 0.42, t)); b = mix(b, vec3(0.16, 0.62, 1.0), smoothstep(0.38, 0.70, t)); b = mix(b, vec3(0.80, 0.94, 1.0), smoothstep(0.66, 1.05, t));
      return mix(a, b, side);
    }
    float cruiserLight(float t) { return t * t * (0.60 + 0.90 * t); }`;
  const VERT = [
    ['uniform float uTime;', /* glsl */`uniform float uTime, uCrSide; uniform vec4 uCrEng[4]; attribute vec4 aFly; flat varying vec4 vFly; centroid varying float vCrEng;${HOT}`],
    ['if (mv > 0) sfMove(mv, vInst.y, uTime, p, n);', /* glsl */`if (mv > 0) sfMove(mv, vInst.y, uTime, p, n);
      vFly = aFly; float cl = floor(aExt.y * 255.0 + 0.5); if (cl > 189.5 && vInst.x > (cl < 190.5 ? 0.22 : 0.42) + 0.10 * fract(vInst.y * 7.7 + aColor.r * 3.0)) p = vec3(0.0);      // a plate that is gone
      vCrEng = 0.0; for (int i = 0; i < 4; i++) { if (uCrEng[i].w <= 0.0) continue; vec3 d = uCrEng[i].xyz - p; float r2 = dot(d, d) / (uCrEng[i].w * uCrEng[i].w) + 0.05; vCrEng += max(dot(n, normalize(d)), 0.0) / r2; }`],
    ['if (lamp > 127.5) {', /* glsl */`if (lamp < 127.5 && aMat.x >= 0.35 && aMat.w < 19.5) { vMore.z *= aFly.y * (1.0 + aFly.z * (0.9 * sin(uTime * 7.0) - 0.3)); vColor.rgb = mix(vColor.rgb, vec3(1.0, 0.07, 0.02), aFly.z * 0.85); }
      if (lamp > 143.5 && lamp < 159.5) {                          // hot metal; a wound glows by itself, as deep as she is hurt
        float dp = fract(lamp / 16.0) * 1.0667, T = aFly.x * (0.26 + 0.86 * dp), k = smoothstep(0.10, 0.34, T); vColor.rgb = mix(aColor.rgb, cruiserHot(T, uCrSide), k); vMore.z = k * cruiserLight(T);
      } else if (lamp > 159.5 && lamp < 175.5) {                   // embers of a wound: always red to white; behind the torn edges of a wreck they cool down (aFly.x)
        float dp = fract(lamp / 16.0) * 1.0667, T = (0.26 + 0.80 * dp) * (0.90 + 0.10 * sin(uTime * 5.0 + p.x + p.z * 1.7)) * (vInst.x > 0.655 ? 0.15 + 0.9 * aFly.x : 1.0), k = smoothstep(0.10, 0.34, T); vColor.rgb = mix(aColor.rgb, cruiserHot(T, 0.0), k); vMore.z = k * cruiserLight(T);
      } else if (lamp > 127.5 && lamp < 143.5) {`],
  ];
  const FRAG = [
    ['uniform vec3 uEmissiveTint;', /* glsl */`uniform vec3 uEmissiveTint; uniform vec4 uCrStand; uniform float uCrSide; flat varying vec4 vFly; centroid varying float vCrEng;`],
    ['(1.0 - smoothstep(0.25, 0.6, dmg));', '(1.0 - smoothstep(0.25, 0.6, dmg)) * clamp(vFly.y, 0.0, 1.0);'],
    // soot and holes as large as a cruiser needs them (the shader's own are made for the mothership)
    ['float s = mac(vLocal.xz * 0.013 + vLocal.y * 0.017 + vInst.y, 1.0).g * 0.55 + mac(vLocal.xy * 0.05 + vLocal.z * 0.04, 1.0).a * 0.45;', 'float s = mac(vLocal.xz * 0.031 + vLocal.y * 0.038 + vInst.y, 1.0).g * 0.55 + mac(vLocal.xz * 0.11 + vLocal.y * 0.09, 1.0).a * 0.45;'],
    ['float k = 0.92 * smoothstep(0.84 - dmg * 0.38, 1.04 - dmg * 0.38, s + 0.10);', 'float k = 0.94 * smoothstep(0.80 - dmg * 0.60, 1.00 - dmg * 0.60, s + 0.10);'],
    ['vec2 q = ax.x ? vLocal.xz : ax.y ? vLocal.zy : vLocal.xy; float face', 'vec2 q = (ax.x ? vLocal.xz : ax.y ? vLocal.zy : vLocal.xy) * 2.3; float face'],
    ['vec3 col = shade(alb, rough, metal, N, gN, V, vWorldPos, ao) + glow;', /* glsl */`vec3 col = shade(alb, rough, metal, N, gN, V, vWorldPos, ao) + glow;
      {
        vec3 light = uCrSide > 0.5 ? vec3(0.10, 0.42, 1.0) : vec3(1.0, 0.24, 0.05); float nv = clamp(dot(gN, V), 0.0, 1.0), rim = smoothstep(0.55, 0.05, nv);
        col += alb * (1.0 - metal * 0.7) * (dot(ambient(N), vec3(0.30, 0.55, 0.15)) * uCrStand.w * ao + light * vCrEng * 0.5 * vFly.x * vFly.x);      // the sky's light without its colour, or red is grey in the shade; and the light of her own engines
        vec3 back = skyRefl(normalize(vec3(-V.x, max(-V.y, 0.03), -V.z))); float L = dot(back, vec3(0.25, 0.6, 0.15)), w = smoothstep(-0.30, 0.04, -V.y), gloom = mix(smoothstep(0.35, 0.05, dot(uSunCol, vec3(0.1, 0.25, 0.1))), smoothstep(0.16, 0.01, L), w);      // how bright, how dark it is behind her
        col *= 1.0 - uCrStand.y * w * smoothstep(0.42, 1.0, L) * (0.15 + 0.85 * rim); col += light * uCrStand.z * gloom * rim * rim; col += light * vFly.w * (0.10 + 1.8 * rim);
      }`],
    ['gl_FragColor = vec4(applyAtmosphereFog(col, vWorldPos), alpha);', 'gl_FragColor = vec4(mix(applyAtmosphereFog(col, vWorldPos), col, uCrStand.x), alpha);'],
  ];
  const U = { uCrStand: { value: new THREE.Vector4(0.20, 0.60, 0.10, 0.34) } };      // haze kept off, dark rim, light rim, fill
  const swap = (src, list) => { for (const [a, b] of list) { if (!src.includes(a)) { console.error('sf_cruiser_skin: not in the shader of the models: ' + a); continue; } src = src.replace(a, () => b); } return src; };
  function material(o) {
    o = o || {}; const m = SF.gfx.modelMaterial({ inst: true, emissive: [1.12, 1.04, 0.95], transparent: !!o.glass }), S = SF.MODEL_SCALE, E = [0, 1, 2, 3].map((i) => { const e = (o.engines || [])[i]; return e ? new THREE.Vector4(e[0] * S, e[1] * S, (e[2] + 1) * S, e[3] * S * 1.1) : new THREE.Vector4(0, 0, 0, 0); });
    m.vertexShader = swap(m.vertexShader, VERT); m.fragmentShader = swap(m.fragmentShader, FRAG); Object.assign(m.uniforms, U, { uCrEng: { value: E }, uCrSide: { value: o.side === 1 ? 1 : 0 } });
    m.defaultAttributeValues = Object.assign({}, m.defaultAttributeValues, { aFly: [0.6, 1, 0, 0] }); return m;
  }
  let warmed = false; function warm() { if (warmed || !SF.gfx.early) return; warmed = true; for (const glass of [false, true]) SF.gfx.early(material({ glass }), { inst: true }); }
  SF.cruiserSkin = { U, material, warm, anchors: [VERT.map((a) => a[0]), FRAG.map((a) => a[0])] };
})(window.SF = window.SF || {});
