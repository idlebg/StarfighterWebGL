// sf_grass.js — blades of grass round the camera on HIGH and ULTRA (sf_scatter.js owns it). Farther out the ground's own turf takes over
// (sf_ground.js): it has the same paint and the same gusts run over it, so nobody sees where the blades end.
//   squares  still tiles of blades in two to four sizes, near ones thick with bent blades, far ones thin with wide ones. A tile is drawn at any place of its
//            grid; the vertex shader asks the ground there: how high (meshY and the relief), whether anything grows, burnt, dug, paved, under water
//   levels   every blade has a rank: the farther away, the fewer ranks still stand, each sinks into the ground by itself, so no ring is seen
//   tufts    ULTRA: every blade belongs to a tuft, leans out of its middle and shares its height and its shade; between them stand dry stalks with seeds and flowers
//   wind     bend() of sf_flora.js: the same gusts, the same ships and blasts push it, and one sees them run: bent blades show their light side
// Look only (C29). The number of blades is in LEVELS. invented.
(function (root) {
  'use strict';
  const SF = root.SF;
  // side of a tile (units), blades in it, bends, where it shows (comes in from .. to, goes out from .. to), width of a blade
  const LEVELS = [null,
    [[4, 900, 2, -2, -1, 6, 11, 1.5], [8, 1300, 1, 6, 11, 20, 36, 2.6]],
    [[4, 4400, 4, -2, -1, 8, 13, 0.80], [8, 7600, 3, 8, 13, 25, 42, 1.15], [16, 9500, 1, 25, 42, 78, 125, 2.4], [32, 9500, 1, 78, 125, 240, 340, 5.6]]];
  // which worlds have it: how tall, how much of it stands; own: a colour of its own and its share (else the paint of the ground); frost: how white the tips are; end: they are gone this far away (dark specks on snow else); u: 1 = on ULTRA only
  const WORLDS = { EARTH: { tall: 1, much: 1 }, EARTH2: { tall: 1, much: 1 }, WARRIOR: { tall: 1.25, much: 1 }, ICE: { tall: 0.95, much: 0.25, own: [0.40, 0.325, 0.20, 0.94], frost: 0.88, end: 95, u: 1 }, PLASTIC: { tall: 0.62, much: 0.55, own: [0.045, 0.260, 0.085, 0.75], frost: 0, u: 1 } };

  const VS = SF.PLANT_GLSL.HEAD_VS + /* glsl */`
    attribute vec4 aB; attribute vec3 aC; attribute vec2 iT; uniform float uSide, uTallG, uPx; uniform vec4 uGF; uniform float uWide; uniform vec3 uLushC, uDryC; uniform vec4 uBloom, uOwn; uniform vec3 uMuch; uniform sampler2D uBurn;      // uOwn: a colour of its own, its share; uMuch: how much stands, frost, how far it is seen
    varying vec3 vWorldPos, vN, vTint; varying vec3 vG;      // aB: place in the tile, rank, along the blade; aC: side, two chances
    #if SF_TIER > 1
      varying vec3 vFl;      // a flower: place on its open face (1 = as far as the longest petal), which one (below 0.5: no flower)
    #endif
    vec2 rotI(vec2 p, float a, float b) { return vec2(a * p.x + b * p.y, a * p.y - b * p.x) / 2048.0; }      // as in sf_terrain_shader.js: the blades wear the paint of the ground they stand on
    #if SF_TIER > 1
      // the tuft a blade belongs to: 2560 squares round the world, a middle in each, the nearest of four. xy: from its middle to here (units), z, w: its own two numbers
      vec4 tuft(vec2 xz) {
        vec2 g = xz * (2560.0 / 2048.0), o = vec2(0.0); ivec2 i = ivec2(floor(g - 0.5)); float d1 = 9.0; vec2 id = vec2(0.0);
        for (int k = 0; k < 4; k++) { ivec2 c = i + ivec2(k & 1, k >> 1); uvec2 q = uvec2(((c % 2560) + 2560) % 2560) * uvec2(1597334673u, 3812015801u); uint n = (q.x ^ q.y) * 1597334673u; n ^= n >> 15u; n *= 2246822519u; n ^= n >> 13u; vec4 h = vec4(float(n & 255u), float((n >> 8u) & 255u), float((n >> 16u) & 255u), float(n >> 24u)) / 255.0; vec2 d = g - vec2(c) - 0.12 - 0.76 * h.xy; float l = dot(d, d); if (l < d1) { d1 = l; o = d; id = h.zw; } }
        return vec4(o * (2048.0 / 2560.0), id);
      }
    #endif
    void main() {
      vec2 xz = iT + aB.xy * uSide, cp = vec2(-xz.x, xz.y) / 8.0, wuv = (cp + 0.5) / 256.0; float d = distance(xz, cameraPosition.xz), t = aB.w, ds = d * uSlim.x; gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      float k = smoothstep(uGF.x, uGF.y, ds) * (1.0 - smoothstep(uGF.z, uGF.w, ds)) * uSlim.y * uMuch.x * (1.0 - smoothstep(uMuch.z * 0.45, uMuch.z, ds)); if (k <= 0.0 || aB.z > k * 1.62) return;
      vec4 gb = textureLod(uGeoB, wuv, 0.0), ce = cellAt(ivec2(floor(cp + 0.5))), sh = textureLod(uShoreTex, wuv, 0.0), mac = textureLod(uMacro, wuv, 0.0); vec2 burn = textureLod(uBurn, wuv, 0.0).rg;
      float kind = floor(ce.b * 40.0 + 0.5), dug = abs(kind - 3.0) < 0.5 ? 0.0 : ce.a * 255.0, wood = smoothstep(0.56, 0.74, gb.b), patchy = textureLod(uMacro, rotI(xz, 37.0, -23.0), 0.0).g, fine = textureLod(uMacro, rotI(xz, 11.0, 6.0), 0.0).a;
      float grow = smoothstep(0.06, 0.24, gb.b) * smoothstep(0.35, 0.75, sh.a) * step(sh.b, 0.04) * (1.0 - smoothstep(0.08, 0.35, burn.g + burn.r * 3.0)) * step(dug, 0.4) * (1.0 - 0.45 * wood) * (0.45 + 0.75 * smoothstep(0.30, 0.62, patchy));
      float s = clamp((k * grow * 1.35 - aB.z) * 4.0, 0.0, 1.0); if (s <= 0.0) return;
      float dry = smoothstep(0.30, 0.68, mac.r + (fine - 0.5) * 0.30 - (gb.b - 0.3) * 0.25), a = aC.z * 43.98, lean = 0.25 + 0.75 * fract(aC.z * 17.3), L = (0.15 + 0.22 * aC.y * aC.y + 0.13 * smoothstep(0.35, 0.7, patchy)) * s * uTallG * mix(1.0, 0.75, wood), wide = 0.0105 * uWide * (0.8 + 0.5 * aC.y), thin = 1.0 - t * t * 0.96; vec2 dir = vec2(sin(a), cos(a)), w0 = bend(xz, t, 1.0, aC.y), o;
      vec3 seed = vec3(0.0), fN = seed; float head = 0.0, shine = 1.0, face = 0.0;
      #if SF_TIER > 1
        vec4 tf = tuft(xz); float far1 = smoothstep(60.0, 160.0, d), out1 = clamp(length(tf.xy) * 1.7, 0.0, 1.0), kd = fract(aC.z * 57.31), stalks = 0.03 + 0.12 * dry, buds = 0.055 * smoothstep(0.44, 0.66, textureLod(uMacro, rotI(xz, 53.0, 29.0), 0.0).b) * (1.0 - wood) * (1.0 - dry * 0.6) * (1.0 - uOwn.a); vFl = vec3(0.0, 0.0, -1.0);
        xz -= tf.xy * (0.30 * (1.0 - far1)); dir = normalize(dir + tf.xy * (3.2 * (1.0 - far1)) + 1e-4); lean = mix(lean, 0.20 + 1.05 * out1, 0.65); L *= mix(0.62 + 0.75 * tf.z, 1.0, far1 * 0.6) * (1.10 - 0.30 * out1);
        if (kd < stalks) { L = (0.36 + 0.26 * aC.y) * s * uTallG; lean *= 0.45; thin = t < 0.70 ? 0.42 : t < 0.95 ? 1.15 : 0.0; head = smoothstep(0.45, 0.75, t) * 0.85 + 0.15; seed = vec3(0.30, 0.215, 0.095) * (0.75 + 0.5 * aC.y); }      // a dry stalk, its seeds on top
        else if (kd < stalks + buds) {      // a flower: a stem as far as the first bend, the rest is a triangle that lies open to the sky; its petals are cut out of it below. Whole patches of one kind, a few others among them
          L = (0.20 + 0.20 * aC.y) * s * uTallG; lean *= 0.5; float sort = clamp((textureLod(uMacro, rotI(xz, 19.0, 9.0), 0.0).g - 0.28) * 2.1 + (tf.w - 0.5) * 0.45, 0.0, 0.99); face = uWide < 2.0 ? 1.0 : 0.0; float which = 1.0 + floor(sort * 4.0);
          if (face > 0.5) { vFl = t < 0.1 ? vec3(0.0, 0.0, -30.0) : t < 0.4 ? vec3(0.0, 0.0, which) : t < 0.7 ? vec3(aC.x * 1.732, -1.0, which) : t < 0.9 ? vec3(aC.x * 0.866, 0.5, which) : vec3(0.0, 2.0, which); thin = 0.40; if (t > 0.1) t = 1.0; w0 = bend(xz, t, 1.0, aC.y); }
          else { head = smoothstep(0.55, 1.0, t); seed = which < 1.5 ? vec3(0.72, 0.70, 0.62) : which < 2.5 ? vec3(0.74, 0.47, 0.030) : which < 3.5 ? vec3(0.34, 0.16, 0.50) : vec3(0.62, 0.045, 0.020); }
        }
        shine = 1.0 + 0.55 * t * smoothstep(0.10, 0.42, length(w0));
      #endif
      o = w0 * 0.85 + dir * lean * 0.45; float ol = min(length(o), 1.0);
      cp = vec2(-xz.x, xz.y) / 8.0; vec4 A = textureLod(uGeoA, wuv, 0.0); vec3 gN = normalize(vec3(-A.r, 1.0, -A.g)), b = vec3(xz.x, meshY(cp) + min(A.a, 0.0) - 0.015, xz.y), p; b.y += raised(b); p = b; p.xz += o * (L * t * t); p.y += L * t * (1.0 - 0.42 * ol * ol * t);
      float w = max(wide, d * uPx) * thin;
      #if SF_TIER > 1
        if (face > 0.5 && vFl.z > 0.0) { fN = normalize(vec3(dir.x * 0.55 + o.x, 1.0, dir.y * 0.55 + o.y)); vec3 fS = normalize(cross(fN, vec3(dir.y, 0.0, -dir.x))); p += (cross(fS, fN) * vFl.x + fS * vFl.y) * ((0.020 + 0.016 * aC.y) * min(1.0, s * 1.5) + d * uPx * 0.7); } else
      #endif
      p.xz += vec2(dir.y, -dir.x) * (aC.x * w);
      vN = normalize(mix(vec3(dir.x * 0.9 - o.x * 0.6 * t, 0.75, dir.y * 0.9 - o.y * 0.6 * t), gN, 0.62));
      vTint = mix(uLushC, uDryC, clamp(dry + (aC.y - 0.62) * 0.5, 0.0, 1.0)) * (0.80 + 0.40 * fract(aC.z * 91.7)); float bloom = uBloom.a * (1.0 - wood) * smoothstep(0.54, 0.66, textureLod(uMacro, rotI(xz, 26.0, -15.0), 0.0).r + (fine - 0.5) * 0.35); vTint = mix(vTint, uBloom.rgb * 1.7, bloom * smoothstep(0.40, 0.95, t) * step(0.30, aC.y)); vTint = mix(vTint, uOwn.rgb * (0.70 + 0.60 * fract(aC.z * 91.7)), uOwn.a);
      #if SF_TIER > 1
        vN = normalize(vN + vec3(dir.y, 0.0, -dir.x) * (aC.x * 0.45 * (1.0 - far1))); vTint *= mix(vec3(0.86, 0.90, 0.80) + vec3(0.30, 0.22, 0.24) * tf.w, vec3(1.0), 0.4 * far1) * shine; if (fN.y > 0.0) vN = fN; vTint = mix(vTint, seed, head * (1.0 - uOwn.a * 0.6)); vTint = mix(vTint, vec3(0.56, 0.62, 0.70), uMuch.y * smoothstep(0.30, 0.90, t) * (0.35 + 0.65 * fract(aC.z * 13.7)));      // (a blade is a half pipe: it has a light and a dark side)
      #endif
      vG = vec3(t, gb.a, 0.55 + 0.45 * smoothstep(0.0, 1.0, k)); vWorldPos = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`;
  const FS = '\n#define SKY_THRU 0.30\n' + SF.PLANT_GLSL.LEAF_LIGHT + /* glsl */`
    varying vec3 vWorldPos, vN, vTint, vG;
    #if SF_TIER > 1
      varying vec3 vFl;
    #endif
    void main() {
      vec3 V = normalize(uCamPos - vWorldPos), N = normalize(vN); vec3 alb = vTint * mix(0.42, 1.32, vG.x);
      #if SF_TIER > 1
        if (vFl.z > 0.5) {      // daisies, buttercups, bellflowers, poppies: so many petals, so deep the cuts between them
          float r = length(vFl.xy), n = vFl.z < 1.5 ? 11.0 : vFl.z < 2.5 ? 5.0 : vFl.z < 3.5 ? 6.0 : 4.0, deep = vFl.z < 1.5 ? 0.30 : vFl.z < 3.5 ? 0.24 : 0.10; if (r > 1.0 - deep * (0.5 - 0.5 * cos(atan(vFl.y, vFl.x) * n))) discard;
          vec3 petal = vFl.z < 1.5 ? vec3(0.72, 0.70, 0.64) : vFl.z < 2.5 ? vec3(0.74, 0.47, 0.030) : vFl.z < 3.5 ? vec3(0.30, 0.15, 0.50) : vec3(0.62, 0.045, 0.020), heart = vFl.z < 3.5 ? vec3(0.62, 0.36, 0.02) : vec3(0.020, 0.014, 0.018); alb = mix(heart, petal * (0.70 + 0.35 * r), smoothstep(0.26, 0.36, r));
        }
      #endif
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
    // U: the wind and what bends it, flora: where anything grows (sf_flora.js)
    constructor(scene, U, flora) { this.flora = flora || null; this.own = { value: new THREE.Vector4() }; this.much = { value: new THREE.Vector3(1, 0, 1e4) }; this.bare = new Map(); this.seen = -1; this.group = new THREE.Group(); this.group.name = 'grass'; this.group.visible = false; scene.add(this.group); this.U = U; this.tier = 0; this.lv = []; this.w = null; this.s = new THREE.Sphere(); this.px = { value: 0.0006 }; this.tall = { value: 1 }; SF.gfx.noReflect.push(this.group); }
    setWorld(world, look) { this.world = world; const w = this.w = WORLDS[look.graphics] || null; this.seen = -1; if (w) { this.tall.value = w.tall; this.much.value.set(w.much, w.frost || 0, w.end || 1e4); this.own.value.set(...(w.own || [0, 0, 0, 0])); if (SF.gfx.quality.ground !== this.tier) this.build(SF.gfx.quality.ground); } }      // (built with the map, not in its first picture: so gfx.handOver finds the shader)
    // is there anything in this square that grows? Asked once for each: rock, sand and roads cost nothing then
    grows(x, z, s) {
      const F = this.flora, Q = F && F.field, n = 1024; if (!Q) return true; if (this.seen !== F.seen) { this.seen = F.seen; this.bare.clear(); } const k = s * 16777216 + (((z / s) | 0) & 4095) * 4096 + (((x / s) | 0) & 4095); let v = this.bare.get(k); if (v !== undefined) return v; v = false;
      for (let b = 0; b <= s && !v; b += 2) for (let a = 0; a <= s; a += 2) { const X = Math.floor(((-(x + a) / 8 + 0.5) / 256) * n) & (n - 1), Y = Math.floor((((z + b) / 8 + 0.5) / 256) * n) & (n - 1); if (Q[(Y * n + X) * 4] > 14) { v = true; break; } } this.bare.set(k, v); return v;
    }
    build(tier) {
      for (const l of this.lv) { this.group.remove(l.me); l.me.geometry.dispose(); l.me.material.dispose(); } this.lv = []; this.tier = tier; if (!tier) return; const geo = SF.geology(), T = SF.gfx.tex;
      this.lv = LEVELS[tier].map(([side, m, n, a, b, c, d, wide], i) => {
        const g = tile(m, n, 40 + i), cap = Math.ceil(Math.pow(2 * d / side + 3, 2)), buf = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); buf.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iT', buf); g.instanceCount = 0;
        const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: SF.gfx.GLSL_COMMON + FS, side: THREE.DoubleSide, uniforms: SF.gfx.sharedUniforms({ ...this.U, ...geo.paint, uFade: { value: new THREE.Vector4() }, ...SF.PLANT_GLSL.onGround(), uMacro: { value: T.macro }, uGeoB: geo.uB, uBurn: { value: SF.burn.tex }, uOwn: this.own, uMuch: this.much, uSide: { value: side }, uTallG: this.tall, uPx: this.px, uGF: { value: new THREE.Vector4(a, b, c, d) }, uWide: { value: wide } }) });
        const me = new THREE.Mesh(g, mat); me.frustumCulled = false; me.name = 'grass' + i; this.group.add(me); return { me, buf, side, from: Math.max(0, a), to: d };
      });
    }
    update(camera, show, f) {
      const q = SF.gfx.quality.ground; if (q !== this.tier) this.build(q); const c = camera.position, on = this.group.visible = !!(show && q && this.w && (!this.w.u || q > 1) && SF.geology().version && this.lv.length); if (!on) return;
      const H = SF.gfx.renderer.domElement.height || 1080; this.px.value = 0.42 / (camera.projectionMatrix.elements[5] * H * 0.5); this.count = 0;
      for (const l of this.lv) {
        const A = l.buf.array, s = l.side, R = Math.ceil(l.to / s), tx = Math.floor(c.x / s), tz = Math.floor(c.z / s), half = s * 0.71; let n = 0;
        for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
          const x = (tx + i + 0.5) * s, z = (tz + j + 0.5) * s, d = Math.hypot(x - c.x, z - c.z); if (d - half > l.to || d + half < l.from) continue; const y = this.world.meshHeight(-x / 8, z / 8); if (y < SF.WATER_Y - 2) continue;
          this.s.center.set(x, y, z); this.s.radius = half + s * 0.9 + 0.5; if (!f.intersectsSphere(this.s) || n * 2 + 2 > A.length || !this.grows((tx + i) * s, (tz + j) * s, s)) continue; A[n * 2] = (tx + i) * s; A[n * 2 + 1] = (tz + j) * s; n++;
        }
        l.me.geometry.instanceCount = n; l.me.visible = n > 0; l.buf.updateRange.offset = 0; l.buf.updateRange.count = n * 2; if (n) l.buf.needsUpdate = true; this.count += n;
      }
    }
  }
  SF.Grass = Grass; SF.grassTile = tile;
})(typeof window !== 'undefined' ? window : globalThis);
