// sf_marks.js — what a blast leaves on things: scorches that glow and cool, the small marks of lasers, the front of dust a shock wave drives
// over the ground, foam rings on water, the shadow smoke throws. Every mark is a box that paints whatever the scene shows inside it (the
// place is worked out from the scene's depth), so it lies over hills, walls and roofs alike. invented look, view only: nothing here knows
// the simulation. One instanced draw in SF.gfx.fxScene, under the particles; not in the water's mirror (it has no depth).
(function (root) {
  'use strict';
  const SF = root.SF, MAX = 160;
  const KIND = SF.MARK = { FRONT: 0, BURN: 1, SHADE: 2, FOAM: 3, RIPPLE: 4 };

  const VS = /* glsl */`
    attribute vec4 aBox, aAxis, aLook, aTint;      // place + radius; normal + half depth; kind, age 0..1, seed, heat; colour + cover
    flat varying vec4 vBox, vLook, vTint, vFog; flat varying vec3 vN, vT, vB; flat varying float vDeep; uniform float uSoft;
    void main() {
      vec3 n = aAxis.xyz, t = normalize(abs(n.y) < 0.9 ? cross(vec3(0.0, 1.0, 0.0), n) : cross(vec3(1.0, 0.0, 0.0), n)), b = cross(n, t);
      vBox = aBox; vLook = aLook; vTint = aTint; vN = n; vT = t; vB = b; vDeep = aAxis.w; vec3 to = aBox.xyz - cameraPosition; float dist = length(to);
      vFog = uFogOn > 0.5 ? vec4(hazeColor(to / max(dist, 0.01)) * 0.86, hazeAmount(aBox.xyz, dist)) : vec4(0.0);
      gl_Position = uSoft < 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(aBox.xyz + (t * position.x + b * position.y) * aBox.w + n * position.z * aAxis.w, 1.0);
    }`;
  const FS = /* glsl */`
    precision highp sampler3D; flat varying vec4 vBox, vLook, vTint, vFog; flat varying vec3 vN, vT, vB; flat varying float vDeep;
    uniform sampler2D uDepth; uniform sampler3D uNoise; uniform mat4 uInvProj; uniform vec2 uRes; uniform vec3 uSunCol, uAmbUp;
    void main() {
      vec2 uv = gl_FragCoord.xy * uRes; vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, texture(uDepth, uv).r * 2.0 - 1.0, 1.0);
      vec3 wp = transpose(mat3(viewMatrix)) * (p.xyz / p.w), N = normalize(cross(dFdx(wp), dFdy(wp)) + 1e-9); wp += cameraPosition;
      vec3 d = wp - vBox.xyz; float h = dot(d, vN); vec2 q = vec2(dot(d, vT), dot(d, vB)) / vBox.w; float r = length(q); if (r > 1.0 || abs(h) > vDeep) discard;
      float wet = wp.y < -0.36 ? 1.0 : 0.0, age = vLook.y, a = 0.0, side = smoothstep(vDeep, vDeep * 0.55, abs(h)), face = smoothstep(0.10, 0.45, abs(dot(N, vN))); vec3 c = vec3(0.0);
      if (vLook.x < 0.5) {                                             // the front of a shock wave: a line of dust, whipped up, thin behind
        // broad and torn, lit by the world's own light: a thin line in the ground's brightest colour was a pale ring
        vec3 n = texture(uNoise, wp * 0.021 + vLook.z).rgb, m = texture(uNoise, wp * 0.052 + vLook.z * 2.0).rgb; float n2 = texture(uNoise, wp * 0.13 + vLook.z).r, x = r + (n.r - 0.5) * 0.44 + (m.b - 0.5) * 0.26, w = 0.10 + 0.10 * age, f = 0.80 * exp(-pow((x - 0.80) / w, 2.0)) + 0.46 * smoothstep(0.15, 0.80, x) * smoothstep(0.94, 0.78, x) * n.b;
        a = f * smoothstep(0.34, 0.72, 0.30 * n.g + 0.34 * m.r + 0.36 * n2 + f * 0.10) * vTint.a * side * smoothstep(1.0, 0.90, r) * (1.0 - 0.78 * wet); c = vTint.rgb * (uSunCol * (0.30 + 0.30 * n2) + uAmbUp * 0.8) * a;
      } else if (vLook.x < 1.5) {                                      // soot, and cracks that glow while they cool. A large one has grain of the world's own size: crust that goes dark first, cracks between that stay hot
        vec3 n = texture(uNoise, wp * (0.9 / vBox.w) * 0.16 + vLook.z).rgb; float big = smoothstep(4.0, 14.0, vBox.w); vec3 m = mix(vec3(0.5), texture(uNoise, wp * 0.020 + vLook.z * 3.0).rgb, big), f = mix(vec3(0.5), texture(uNoise, wp * 0.071 + vLook.z).rgb, big);
        float x = 1.0 - r + (n.r - 0.5) * 0.75 + (m.r - 0.5) * 0.9 + (f.r - 0.5) * 0.35; a = smoothstep(0.05, 0.60, x) * vTint.a * side * face * smoothstep(1.0, 0.7, age) * (1.0 - wet) * mix(1.0, 0.55 + 0.75 * f.g, big);
        float t = vLook.w * (1.0 - wet) * clamp(x * 1.2 - 0.05 + (0.5 - n.g) * 1.6, 0.0, 1.2), crust = smoothstep(0.38, 0.60, f.r * 0.6 + m.g * 0.4) * big; t *= 1.0 - crust * mix(0.96, 0.25, smoothstep(0.55, 1.0, vLook.w));
        c = vTint.rgb * a * 0.008 + (vec3(1.0, 0.10, 0.01) * smoothstep(0.08, 0.40, t) + vec3(4.0, 1.5, 0.2) * smoothstep(0.35, 0.80, t) + vec3(6.0, 5.0, 2.4) * smoothstep(0.75, 1.05, t)) * mix(vec3(1.0), vTint.rgb, 0.65) * side * smoothstep(0.02, 0.3, x);      // (soot only takes light away: with a tenth of the fire's colour it lay as a brown film over dark ground)
      } else if (vLook.x < 2.5) { float k = 1.0 - r * r; a = k * k * vTint.a * side; }
      else if (vLook.x > 3.5) {                                        // a ship's shield answers a hit: one thin ripple runs over the hull itself, away from the place (light only, it covers nothing)
        float g = length(d) / vBox.w, f = 1.0 - (1.0 - age) * (1.0 - age), w = (g - f) / (0.045 + 0.05 * age), skin = 0.45 + 1.3 * pow(1.0 - abs(dot(N, normalize(cameraPosition - wp))), 1.5); c = vTint.rgb * vTint.a * skin * (exp(-w * w) + 0.35 * exp(-g * g * 26.0) * (1.0 - age)) * smoothstep(1.0, 0.8, g);
      } else {                                                         // foam: broken rings that run out
        float n = texture(uNoise, vec3(wp.xz * 0.045, vLook.z + age * 0.6)).g, w = 0.05 + 0.12 * age, f = exp(-pow((r - 0.86) / w, 2.0)) + 0.45 * exp(-pow((r - 0.55) / w, 2.0)); a = smoothstep(0.36, 0.72, n + f * 0.42) * f * vTint.a * side; c = vTint.rgb * a;
      }
      if (max(a, c.r) < 0.003) discard; gl_FragColor = min(max(vec4(mix(c, vFog.rgb * a, vFog.a), a), 0.0), vec4(vec3(60.0), 1.0));
    }`;

  SF.Marks = class {
    // soft: the uniforms uDepth, uInvProj, uRes, uSoft; noise: { value: 3D texture }; blend: premultiplied
    constructor(scene, soft, noise, blend) {
      this.scene = scene; this.budget = MAX; this.list = []; const box = new THREE.BoxGeometry(2, 2, 2), g = this.geo = new THREE.InstancedBufferGeometry(); g.index = box.index; g.setAttribute('position', box.attributes.position);
      const at = (name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
      this.at = [at('aBox'), at('aAxis'), at('aLook'), at('aTint')]; g.instanceCount = 0;
      this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial(Object.assign({ uniforms: SF.gfx.sharedUniforms(Object.assign({ uNoise: noise }, soft)), vertexShader: SF.gfx.GLSL_SKY + VS, fragmentShader: FS, side: THREE.BackSide }, blend, { depthTest: false })));
      this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; scene.add(this.mesh);
    }
    clear() { this.list.length = 0; }
    dispose() { this.scene.remove(this.mesh); this.geo.dispose(); this.mesh.material.dispose(); }
    // m: { kind, x, y, z, n: normal, r0, r1 (radius at the end), deep (half depth), life, c, a, heat, cool (seconds), ride(m): sets x, y, z anew in every picture, false when it is gone (what lies on a ship flies with it) }
    // blasts that follow each other in one place drive one front, the widest: rings inside rings look drawn
    // keepOut(m): a place where no mark may lie (the bay, sf_fx.js: a hit on the hull is a box that would paint the hangar behind it)
    add(m) {
      if (this.keepOut && this.keepOut(m)) return;
      if (m.kind === KIND.FRONT) { const L = this.list, near = (q) => q.kind === KIND.FRONT && q.t < q.life * 0.8 && Math.hypot(q.x - m.x, q.z - m.z) < Math.max(q.r1, m.r1) * 0.6; if (L.some((q) => near(q) && q.r1 >= m.r1 * 0.8)) return; this.list = L.filter((q) => !near(q)); }
      if (this.list.length >= this.budget) this.list.shift(); m.t = 0; m.seed = Math.random(); this.list.push(m); }
    update(dt) { const L = this.list; let k = 0; for (const m of L) if ((m.t += dt) < m.life) L[k++] = m; L.length = k; }
    prepare(wx, wz, warm) {
      const [B, X, K, C] = this.at.map((a) => a.array); let n = 0;
      for (const m of this.list) {
        if (m.ride && !m.ride(m)) { m.t = m.life; continue; } const o = n++ * 4, t = m.t / m.life, u = 1 - t, r = m.r1 === undefined ? m.r0 : m.r0 + (m.r1 - m.r0) * (1 - u * u * u), N = m.n || UP;
        B[o] = wx(m.x); B[o + 1] = m.y; B[o + 2] = wz(m.z); B[o + 3] = r; X[o] = N[0]; X[o + 1] = N[1]; X[o + 2] = N[2]; X[o + 3] = m.deep; K[o] = m.kind; K[o + 1] = t; K[o + 2] = m.seed; K[o + 3] = m.heat ? m.heat * Math.exp(-3 * m.t / m.cool) : 0;
        C[o] = m.c ? m.c[0] : 0; C[o + 1] = m.c ? m.c[1] : 0; C[o + 2] = m.c ? m.c[2] : 0; C[o + 3] = m.a * (m.kind === KIND.BURN ? 1 : m.kind === KIND.SHADE ? Math.min(1, t * 8) * u : u * u);
      }
      this.mesh.visible = n > 0 || !!warm; this.geo.instanceCount = n; for (const a of this.at) { a.updateRange.count = n * 4; a.needsUpdate = n > 0; }
    }
  };
  const UP = [0, 1, 0];
})(window);
