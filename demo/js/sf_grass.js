// sf_grass.js — blades of grass round the camera on HIGH and ULTRA (sf_scatter.js owns it). Farther out the ground's own turf takes over
// (sf_ground.js): it has the same paint and the same gusts run over it, so nobody sees where the blades end.
//   squares  still tiles of blades in three sizes, near ones thick with bent blades, far ones thin with wide ones. A tile is drawn at any place of its
//            grid; the vertex shader asks the ground there: how high (meshY and the relief), whether anything grows, burnt, dug, paved, under water
//   levels   every blade has a rank: the farther away, the fewer ranks still stand, each sinks into the ground by itself, so no ring is seen
//   wind     bend() of sf_flora.js: the same gusts, the same ships and blasts push it
// Look only (C29). The number of blades is in LEVELS. invented.
(function (root) {
  'use strict';
  const SF = root.SF;
  // side of a tile (units), blades in it, bends, where it shows (comes in from .. to, goes out from .. to), width of a blade
  const LEVELS = [null,
    [[4, 900, 2, -2, -1, 6, 11, 1.5], [8, 1300, 1, 6, 11, 20, 36, 2.6]],
    [[4, 2600, 3, -2, -1, 9, 15, 1.15], [8, 4200, 2, 9, 15, 28, 44, 1.8], [16, 5200, 1, 28, 44, 80, 130, 3.4]]];
  // which worlds have it: height, stiffness, how much of it stands
  const WORLDS = { EARTH: [1, 1, 1], EARTH2: [1, 1, 1], WARRIOR: [1.25, 1, 1] };

  const VS = SF.PLANT_GLSL.HEAD_VS + SF.GLSL_CELL + /* glsl */`
    attribute vec4 aB; attribute vec3 aC; attribute vec2 iT; uniform float uSide, uTallG, uPx; uniform vec4 uGF; uniform float uWide; uniform vec3 uLushC, uDryC; uniform vec4 uBloom; uniform sampler2D uBurn, uShoreTex; uniform highp sampler2D uGeoA;
    varying vec3 vWorldPos, vN, vTint; varying vec3 vG;      // aB: place in the tile, rank, along the blade; aC: side, two chances
    vec2 rotI(vec2 p, float a, float b) { return vec2(a * p.x + b * p.y, a * p.y - b * p.x) / 2048.0; }      // as in sf_terrain_shader.js: the blades wear the paint of the ground they stand on
    void main() {
      vec2 xz = iT + aB.xy * uSide, cp = vec2(-xz.x, xz.y) / 8.0, wuv = (cp + 0.5) / 256.0; float d = distance(xz, cameraPosition.xz), t = aB.w; gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      float k = smoothstep(uGF.x, uGF.y, d) * (1.0 - smoothstep(uGF.z, uGF.w, d)); if (k <= 0.0) return;
      vec4 gb = textureLod(uGeoB, wuv, 0.0), ce = cellAt(ivec2(floor(cp + 0.5))), sh = textureLod(uShoreTex, wuv, 0.0), mac = textureLod(uMacro, wuv, 0.0); vec2 burn = textureLod(uBurn, wuv, 0.0).rg;
      float kind = floor(ce.b * 40.0 + 0.5), dug = abs(kind - 3.0) < 0.5 ? 0.0 : ce.a * 255.0, wood = smoothstep(0.56, 0.74, gb.b), patchy = textureLod(uMacro, rotI(xz, 37.0, -23.0), 0.0).g, fine = textureLod(uMacro, rotI(xz, 11.0, 6.0), 0.0).a;
      float grow = smoothstep(0.06, 0.24, gb.b) * smoothstep(0.35, 0.75, sh.a) * step(sh.b, 0.04) * (1.0 - smoothstep(0.08, 0.35, burn.g + burn.r * 3.0)) * step(dug, 0.4) * (1.0 - 0.45 * wood) * (0.45 + 0.75 * smoothstep(0.30, 0.62, patchy));
      float s = clamp((k * grow * 1.35 - aB.z) * 4.0, 0.0, 1.0); if (s <= 0.0) return;
      float L = (0.15 + 0.22 * aC.y * aC.y + 0.13 * smoothstep(0.35, 0.7, patchy)) * s * uTallG * mix(1.0, 0.75, wood), a = aC.z * 43.98, lean = 0.25 + 0.75 * fract(aC.z * 17.3); vec2 dir = vec2(sin(a), cos(a)), o = bend(xz, t, 1.0, aC.y) * 0.85 + dir * lean * 0.45; float ol = min(length(o), 1.0);
      vec4 A = textureLod(uGeoA, wuv, 0.0); vec3 gN = normalize(vec3(-A.r, 1.0, -A.g)), b = vec3(xz.x, meshY(cp) + min(A.a, 0.0) - 0.015, xz.y), p = b; p.xz += o * (L * t * t); p.y += L * t * (1.0 - 0.42 * ol * ol * t);
      float w = max(0.0105 * uWide * (0.8 + 0.5 * aC.y), d * uPx) * (1.0 - t * t * 0.96); p.xz += vec2(dir.y, -dir.x) * (aC.x * w);
      vN = normalize(mix(vec3(dir.x * 0.9 - o.x * 0.6 * t, 0.75, dir.y * 0.9 - o.y * 0.6 * t), gN, 0.62)); float dry = smoothstep(0.30, 0.68, mac.r + (fine - 0.5) * 0.30 - (gb.b - 0.3) * 0.25);
      vTint = mix(uLushC, uDryC, clamp(dry + (aC.y - 0.62) * 0.5, 0.0, 1.0)) * (0.80 + 0.40 * fract(aC.z * 91.7)); float bloom = uBloom.a * (1.0 - wood) * smoothstep(0.54, 0.66, textureLod(uMacro, rotI(xz, 26.0, -15.0), 0.0).r + (fine - 0.5) * 0.35); vTint = mix(vTint, uBloom.rgb * 1.7, bloom * smoothstep(0.40, 0.95, t) * step(0.30, aC.y)); vG = vec3(t, gb.a, 0.55 + 0.45 * smoothstep(0.0, 1.0, k)); vWorldPos = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`;
  const FS = SF.PLANT_GLSL.LEAF_LIGHT + /* glsl */`
    varying vec3 vWorldPos, vN, vTint, vG;
    void main() {
      vec3 V = normalize(uCamPos - vWorldPos), N = normalize(vN); vec3 alb = vTint * mix(0.42, 1.32, vG.x);
      gl_FragColor = vec4(applyAtmosphereFog(leafLight(alb, N, V, vWorldPos, mix(0.42, 1.0, vG.x), 0.75 * vG.x, 0.12, vG.y), vWorldPos), RESTLESS(1.0, vWorldPos));
    }`;

  // a tile: m blades, each a strip of n bends with a point. The strata of the places and of the ranks do not run together
  function tile(m, n, seed) {
    const R = SF.ag.mulberry32(seed), B = [], C = [], I = [], q = Math.ceil(Math.sqrt(m)), order = Array.from({ length: m }, (_, i) => i); for (let i = m - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (let i = 0; i < m; i++) {
      const x = ((i % q) + R()) / q, z = (Math.floor(i / q) + R()) / Math.ceil(m / q), r = (order[i] + 0.5) / m, c1 = R(), c2 = R(), v0 = B.length / 4;
      for (let j = 0; j <= n; j++) { const t = j / n; for (const s of j === n ? [0] : [-1, 1]) { B.push(x, z, r, t); C.push(s, c1, c2); } } for (let j = 0; j < n; j++) { const a = v0 + j * 2; if (j === n - 1) I.push(a, a + 1, a + 2); else I.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 4)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(B.length / 4 * 3), 3)); g.setIndex(B.length / 4 > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1)); return g;
  }

  class Grass {
    // U: the wind and what bends it (sf_flora.js)
    constructor(scene, U) { this.group = new THREE.Group(); this.group.name = 'grass'; this.group.visible = false; scene.add(this.group); this.U = U; this.tier = 0; this.lv = []; this.w = null; this.s = new THREE.Sphere(); this.px = { value: 0.0006 }; this.tall = { value: 1 }; SF.gfx.noReflect.push(this.group); }
    setWorld(world, look) { this.world = world; this.w = WORLDS[look.graphics] || null; if (this.w) { this.tall.value = this.w[0]; if (SF.gfx.quality.ground !== this.tier) this.build(SF.gfx.quality.ground); } }      // (built with the map, not in its first picture: so gfx.handOver finds the shader)
    build(tier) {
      for (const l of this.lv) { this.group.remove(l.me); l.me.geometry.dispose(); l.me.material.dispose(); } this.lv = []; this.tier = tier; if (!tier) return; const geo = SF.geology(), T = SF.gfx.tex;
      this.lv = LEVELS[tier].map(([side, m, n, a, b, c, d, wide], i) => {
        const g = tile(m, n, 40 + i), cap = Math.ceil(Math.pow(2 * d / side + 3, 2)), buf = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); buf.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iT', buf); g.instanceCount = 0;
        const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: SF.gfx.GLSL_COMMON + FS, side: THREE.DoubleSide, uniforms: SF.gfx.sharedUniforms({ ...this.U, ...geo.paint, uFade: { value: new THREE.Vector4() }, uMacro: { value: T.macro }, uGeoA: geo.uA, uGeoB: geo.uB, uBurn: { value: SF.burn.tex }, uCellTex: { value: SF.gfx.fields.cellTex }, uSide: { value: side }, uTallG: this.tall, uPx: this.px, uGF: { value: new THREE.Vector4(a, b, c, d) }, uWide: { value: wide } }) });
        const me = new THREE.Mesh(g, mat); me.frustumCulled = false; me.name = 'grass' + i; this.group.add(me); return { me, buf, side, from: Math.max(0, a), to: d };
      });
    }
    update(camera, show, f) {
      const q = SF.gfx.quality.ground; if (q !== this.tier) this.build(q); const c = camera.position, on = this.group.visible = !!(show && q && this.w && SF.geology().version && this.lv.length); if (!on) return;
      const g0 = this.world.meshHeight(-c.x / 8, c.z / 8), H = SF.gfx.renderer.domElement.height || 1080; this.px.value = 0.42 / (camera.projectionMatrix.elements[5] * H * 0.5); this.count = 0;
      for (const l of this.lv) {
        const A = l.buf.array, s = l.side, R = Math.ceil(l.to / s), tx = Math.floor(c.x / s), tz = Math.floor(c.z / s), half = s * 0.71; let n = 0;
        for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
          const x = (tx + i + 0.5) * s, z = (tz + j + 0.5) * s, d = Math.hypot(x - c.x, z - c.z); if (d - half > l.to || d + half < l.from) continue; const y = this.world.meshHeight(-x / 8, z / 8); if (y < SF.WATER_Y - 2) continue;
          this.s.center.set(x, y, z); this.s.radius = half + s * 0.9 + 0.5; if (!f.intersectsSphere(this.s) || n * 2 + 2 > A.length) continue; A[n * 2] = (tx + i) * s; A[n * 2 + 1] = (tz + j) * s; n++;
        }
        void g0; l.me.geometry.instanceCount = n; l.me.visible = n > 0; l.buf.updateRange.offset = 0; l.buf.updateRange.count = n * 2; if (n) l.buf.needsUpdate = true; this.count += n;
      }
    }
  }
  SF.Grass = Grass; SF.grassTile = tile;
})(typeof window !== 'undefined' ? window : globalThis);
