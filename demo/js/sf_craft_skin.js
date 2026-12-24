// sf_craft_skin.js — what the fighters (and other craft drawn in many copies) have on top of the surface of all models (sf_model_shader.js): every copy carries its own state in aFly =
// (heat of its engines 0..1.15, roll -1..1, pitch -1..1, how fresh a hit is 0..1): its nozzles glow with its own thrust, its flaps move, plates are missing when it is hurt, scars glow. And what
// makes a ship found by the eye: the air takes less from it, against a white sky it has a dark rim, against space and night a thin light one in the colour of its side, strips light up in the dark.
//   SF.craftSkin.material({ hinges, engines, side, glass })     a material for one design (they all share one program)
//   SF.craftSkin.U      uCraftNight 0..1 how bright the strips are · uStand (haze kept off 0..1, dark rim, light rim, fill light)
//   SF.craftSkin.update(app)     once a picture: how dark it is
// Lamp bytes: sf_craft_kit.js. sf_fighter_view.js writes the numbers; nothing here knows the simulation. invented look.
(function (SF) {
  'use strict';
  const HINGES = 26, U = { uCraftNight: { value: 0.1 }, uStand: { value: new THREE.Vector4(0.42, 0.75, 0.115, 0.42) } };
  const HOT = /* glsl */`
    vec3 craftHot(float t, float side) {                           // glowing metal and gas (sRGB). The enemy: dark red, orange, nearly white; ours: deep blue, azure, white
      vec3 a = mix(vec3(0.26, 0.015, 0.0), vec3(0.90, 0.20, 0.025), smoothstep(0.08, 0.42, t)); a = mix(a, vec3(1.0, 0.54, 0.12), smoothstep(0.38, 0.70, t)); a = mix(a, vec3(1.0, 0.86, 0.60), smoothstep(0.66, 1.05, t));
      vec3 b = mix(vec3(0.02, 0.03, 0.22), vec3(0.03, 0.20, 0.92), smoothstep(0.08, 0.42, t)); b = mix(b, vec3(0.16, 0.62, 1.0), smoothstep(0.38, 0.70, t)); b = mix(b, vec3(0.80, 0.94, 1.0), smoothstep(0.66, 1.05, t));
      return mix(a, b, side);
    }
    float craftLight(float t) { return t * t * (0.70 + 0.95 * t); }`;
  const VERT = [
    ['uniform float uTime;', /* glsl */`uniform float uTime, uCraftNight, uCraftSide; uniform vec4 uHinge[${HINGES * 2}], uEng[2]; attribute vec4 aFly; flat varying vec4 vFly; centroid varying float vEng;${HOT}
      void craftMove(int h, inout vec3 p, inout vec3 n) {          // a part on its hinge. a.w: 0 roll, 1 pitch, 2 both (each side its own), 3 yaw, 4 petals, 5 spins
        vec4 a = uHinge[h * 2], k = uHinge[h * 2 + 1]; vec3 o = a.xyz, ax = k.xyz; float m = 1.0, g;
        if (a.w < 2.5) { m = p.x < 0.0 ? -1.0 : 1.0; p.x *= m; n.x *= m; g = a.w < 0.5 ? aFly.y * m : a.w < 1.5 ? aFly.z : clamp(aFly.z * 0.8 + aFly.y * m, -1.0, 1.0); g *= 0.42; }
        else if (a.w < 3.5) g = aFly.y * 0.35; else if (a.w < 4.5) { vec3 r = p - o; r -= ax * dot(r, ax); r /= max(length(r), 1e-5); o += r * k.w; ax = cross(ax, r); g = 0.20 - 0.34 * smoothstep(0.25, 1.05, aFly.x); } else if (a.w < 5.5) g = uTime * (9.0 + 16.0 * aFly.x) + aInst.y * 6.0;
        else if (a.w < 6.5) { o = vec3(0.0); ax = vec3(0.0, 1.0, 0.0); g = aFly.y * 3.14159265; } else if (a.w < 7.5) { p += ax * (fract(aFly.x / k.w) * k.w); return; }      // satellites and vehicles: aFly.x the way a vehicle has gone, y and z where the pilot is (half turns)
        else if (a.w < 8.5) { g = aFly.z * 3.14159265; p = sfTurn(p - o, ax, g) + o; n = sfTurn(n, ax, g); o = vec3(0.0); ax = vec3(0.0, 1.0, 0.0); g = aFly.y * 3.14159265; } else g = -aFly.x / k.w;
        p = sfTurn(p - o, ax, g) + o; n = sfTurn(n, ax, g); p.x *= m; n.x *= m;
      }`],
    ['if (mv > 0) sfMove(mv, vInst.y, uTime, p, n);', /* glsl */`if (mv > 0) sfMove(mv, vInst.y, uTime, p, n);
      vFly = aFly; float cl = floor(aExt.y * 255.0 + 0.5); if (cl > 191.5) craftMove(int(cl - 177.5), p, n); else if (cl > 189.5) { if (vInst.x > (cl < 190.5 ? 0.30 : 0.56) + 0.16 * fract(vInst.y * 7.7)) p = vec3(0.0); } else if (cl > 175.5) craftMove(int(cl - 175.5), p, n);      // (190, 191: a plate that is gone)
      vEng = 0.0; for (int i = 0; i < 2; i++) { if (uEng[i].w <= 0.0) continue; vec3 d = uEng[i].xyz - p; float r2 = dot(d, d) / (uEng[i].w * uEng[i].w) + 0.05; vEng += max(dot(n, normalize(d)), 0.0) / r2; }`],
    ['if (lamp > 127.5) {', /* glsl */`if (lamp > 175.5) vMore.z = 1.0; else if (lamp > 159.5) vMore.z = uCraftNight; else if (lamp > 143.5) { float dp = fract(lamp / 16.0), T = aFly.x * (0.30 + 0.86 * dp), k = smoothstep(0.10, 0.34, T); vColor.rgb = mix(aColor.rgb, craftHot(T, uCraftSide), k); vMore.z = craftLight(T) * k * 1.5; } else if (lamp > 127.5) {`],
  ];
  const FRAG = [
    ['uniform vec3 uEmissiveTint;', /* glsl */`uniform vec3 uEmissiveTint; uniform vec4 uStand; uniform float uCraftSide, uCraftNight; flat varying vec4 vFly; centroid varying float vEng;`],
    // soot and holes as large as a fighter needs them
    ['float s = mac(vLocal.xz * 0.013 + vLocal.y * 0.017 + vInst.y, 1.0).g * 0.55 + mac(vLocal.xy * 0.05 + vLocal.z * 0.04, 1.0).a * 0.45;', 'float s = mac(vLocal.xz * 0.075 + vLocal.y * 0.09 + vInst.y, 1.0).g * 0.55 + mac(vLocal.xz * 0.21 + vLocal.y * 0.17, 1.0).a * 0.45;'],
    ['float k = 0.92 * smoothstep(0.84 - dmg * 0.38, 1.04 - dmg * 0.38, s + 0.10);', 'float k = 0.94 * smoothstep(0.80 - dmg * 0.52, 0.98 - dmg * 0.52, s + 0.10);'],
    ['vec2 q = ax.x ? vLocal.xz : ax.y ? vLocal.zy : vLocal.xy; float face', 'vec2 q = (ax.x ? vLocal.xz : ax.y ? vLocal.zy : vLocal.xy) * 8.0; float face'],
    ['vec3 col = shade(alb, rough, metal, N, gN, V, vWorldPos, ao) + glow;', /* glsl */`vec3 col = shade(alb, rough, metal, N, gN, V, vWorldPos, ao) + glow; float pale = 0.0;
      {
        vec3 light = uCraftSide > 0.5 ? vec3(0.10, 0.42, 1.0) : vec3(1.0, 0.24, 0.05); float nv = clamp(dot(gN, V), 0.0, 1.0), rim = smoothstep(0.62, 0.08, nv);
        col += alb * (1.0 - metal * 0.7) * (dot(ambient(N), vec3(0.30, 0.55, 0.15)) * uStand.w * ao + light * vEng * 0.55 * craftGlow(vFly.x));      // the sky's light without its colour, or red is grey in the shade; and the light of its own flame
        bool space = uSlab.w > 0.5; vec3 back = skyRefl(normalize(vec3(-V.x, space ? -V.y : max(-V.y, 0.03), -V.z))); float L = dot(back, vec3(0.25, 0.6, 0.15)), w = space ? 1.0 : smoothstep(-0.30, 0.04, -V.y);      // how bright the sky is behind it
        float gloom = mix(smoothstep(0.35, 0.05, dot(uSunCol, vec3(0.1, 0.25, 0.1))), smoothstep(0.16, 0.01, L), w);      // ... and how dark
        pale = space ? smoothstep(0.16, 0.36, L) : w * smoothstep(0.30, 0.64, L); col *= mix(vec3(1.0), vec3(0.24, 0.37, 0.62), pale * smoothstep(0.25, 0.70, min(alb.r, min(alb.g, alb.b)))) * (1.0 - uStand.y * pale * (0.25 + 0.75 * rim)); col += light * uStand.z * gloom * rim * rim;      // (white paint before a white sky: in its own shadow, blue)
        col += light * vFly.w * (0.25 + 3.0 * rim) * step(0.0, vFly.w);
      }`],
    ['gl_FragColor = vec4(applyAtmosphereFog(col, vWorldPos), alpha);', 'gl_FragColor = vec4(mix(applyAtmosphereFog(col, vWorldPos), col, mix(uStand.x, 0.78, pale)), alpha);'],
  ];
  const swap = (src, list) => { for (const [a, b] of list) { if (!src.includes(a)) { console.error('sf_craft_skin: not in the shader of the models: ' + a); continue; } src = src.replace(a, () => b); } return src; };
  const GLOW = 'float craftGlow(float t) { return t * t * (0.5 + 0.9 * t); }\n';
  function material(o) {
    o = o || {}; const m = SF.gfx.modelMaterial({ inst: true, emissive: [1.15, 1.0, 0.9], transparent: !!o.glass }), S = o.scale || 0.5, H = Array.from({ length: HINGES * 2 }, () => new THREE.Vector4(0, 0, 0, 0)), E = [0, 1].map(() => new THREE.Vector4(0, 0, 0, 0));
    (o.hinges || []).slice(0, HINGES).forEach((h, i) => { H[i * 2].set(h.at[0] * S, h.at[1] * S, h.at[2] * S, h.kind); H[i * 2 + 1].set(h.axis[0], h.axis[1], h.axis[2], (h.r || 0) * S); }); (o.engines || []).slice(0, 2).forEach((e, i) => E[i].set(e[0] * S, e[1] * S, (e[2] + 0.5) * S, (e[3] || 0.6) * S));
    m.vertexShader = swap(m.vertexShader, VERT); m.fragmentShader = swap(m.fragmentShader, FRAG).replace('void main() {', () => GLOW + 'void main() {'); Object.assign(m.uniforms, U, { uHinge: { value: H }, uEng: { value: E }, uCraftSide: { value: o.side === 1 ? 1 : 0 } });
    m.defaultAttributeValues = Object.assign({}, m.defaultAttributeValues, { aFly: [0.4, 0, 0, 0] }); return m;
  }
  // how dark it is: as the player's ship measures it (sf_ship_view.js), also where that one does not (LOW)
  function update(dark) { U.uCraftNight.value = 0.30 + 1.35 * dark * dark; }
  // one opaque and one of glass for the browser to translate before the first picture (every design has a material of its own, all with the same program)
  let warmed = false; function warm() { if (warmed || !SF.gfx.early) return; warmed = true; for (const glass of [false, true]) SF.gfx.early(material({ glass }), { inst: true }); }
  SF.craftSkin = { U, HINGES, material, update, warm, anchors: [VERT.map((a) => a[0]), FRAG.map((a) => a[0])] };
})(window.SF = window.SF || {});
