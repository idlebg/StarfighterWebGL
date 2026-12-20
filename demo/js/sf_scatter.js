// sf_scatter.js — ground cover around the camera: bushes, rocks, grass tufts (polish run). invented, look only: nothing
// here collides, is in P_MAP or touches the simulation, and everything stays low (< 0.35 cell).
// One instanced mesh per kind. An instance is a slot of a grid that follows the camera; the vertex shader turns it into
// a world cell, hashes its position, size and colour from that cell (mod the 2048-unit world, so it is the same plant
// in every wrap tile), puts it on the drawn mesh (sf_fields.js meshY) and scales it away on pads, beaches, cliffs,
// burnt or dug ground. Carving therefore clears plants and leaves rubble with no CPU work.
(function (root) {
  'use strict';
  const SF = root.SF;

  const VS = /* glsl */`
    attribute vec2 aGrid; attribute float aShade;
    varying vec3 vWorldPos, vNormal, vTint; varying float vH;
    uniform vec2 uOrigin; uniform float uStep, uRadius; uniform sampler2D uMacro, uBurn; uniform float uLush; uniform vec3 uGrassT, uSoilT, uRockT;
    vec3 h3(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
    void main() {
      vec2 cell = uOrigin + aGrid, id = mod(cell, 2048.0 / uStep); vec3 r = h3(id + SEED), r2 = h3(id + SEED + 71.7);
      vec2 xz = (cell + r.xy) * uStep; vec3 base = vec3(xz.x, 0.0, xz.y); vec2 cp = vec2(-xz.x, xz.y) / 8.0, wuv = (cp + 0.5) / 256.0;
      float d = distance(xz, cameraPosition.xz), s = 1.0 - smoothstep(uRadius * 0.72, uRadius, d);
      vec4 sh = textureLod(uShoreTex, wuv, 0.0), mac = textureLod(uMacro, wuv, 0.0); vec2 burn = textureLod(uBurn, wuv, 0.0).rg;
      float y = meshY(cp), e = 0.25, gx = meshY(cp + vec2(e, 0.0)) - meshY(cp - vec2(e, 0.0)), gy = meshY(cp + vec2(0.0, e)) - meshY(cp - vec2(0.0, e));
      vec3 gN = normalize(vec3(gx / (16.0 * e), 1.0, -gy / (16.0 * e)));
      vec4 ce = cellAt(ivec2(floor(cp + 0.5))); float kind = floor(ce.b * 40.0 + 0.5), dug = kind > 2.5 && kind < 3.5 ? 0.0 : ce.a * 255.0;
      float land = step(0.25, sh.a) * step(sh.b, 0.04), green = land * (1.0 - smoothstep(0.10, 0.45, burn.y + burn.x * 3.0)) * (1.0 - smoothstep(0.3, 1.5, dug));
      float wood = smoothstep(0.50, 0.64, mac.g) * uLush; vec3 p = position; vec3 n = normal;
      #if KIND == 0                                                  // bushes: thick in the woodland patches, a few elsewhere
        s *= green * smoothstep(0.76, 0.86, gN.y) * step(r.z, 0.045 + 0.80 * wood) * step(0.5, uLush + r2.x * 0.5);
        s *= 0.55 + 0.95 * r2.y * r2.y + wood * 0.35; p.y *= 0.75 + 0.5 * r2.z;
        vTint = mix(vec3(0.055, 0.098, 0.030), vec3(0.125, 0.155, 0.045), r2.x) * mix(1.0, 0.72, wood) * uGrassT;
        float sw = p.y * p.y * 0.030; p.x += sin(uTime * 1.6 + cell.x * 1.7 + cell.y) * sw; p.z += cos(uTime * 1.3 + cell.y * 2.1) * sw;
      #elif KIND == 1                                                // rocks: cliffs, worn soil, rubble in craters
        float rub = smoothstep(0.8, 4.0, dug), cliff = smoothstep(0.96, 0.78, gN.y), soil = smoothstep(0.58, 0.68, mac.b);
        s *= step(0.1, sh.a) * step(sh.b, 0.04) * step(r.z, 0.015 + 0.10 * cliff + 0.12 * soil + 0.42 * rub);
        s *= 0.30 + 1.25 * pow(r2.y, 4.0) + rub * 0.35 * r2.x; p *= vec3(0.8 + 0.5 * r2.z, 0.65 + 0.5 * r2.x, 1.0);
        vTint = mix(vec3(0.155, 0.118, 0.090), vec3(0.245, 0.205, 0.170), r2.x) * uRockT; y -= 0.22 * s; vTint *= 1.0 - 0.6 * burn.y;
      #else                                                          // grass tufts right in front of the ship
        s *= green * smoothstep(0.72, 0.85, gN.y) * (1.0 - 0.75 * smoothstep(0.60, 0.68, mac.b)) * step(0.5, uLush + r2.x * 0.6); s *= 0.55 + 0.6 * r2.y;
        float w = p.y * p.y; p.x += (0.35 + 0.35 * sin(uTime * 2.2 + xz.x * 0.35 + xz.y * 0.22)) * w; p.z += 0.25 * cos(uTime * 1.9 + xz.y * 0.4) * w; n = mix(n, gN, 0.75);
        vTint = mix(vec3(0.075, 0.115, 0.030), vec3(0.235, 0.225, 0.075), smoothstep(0.40, 0.68, mac.r) * 0.8 + 0.2 * r2.x) * uGrassT;
      #endif
      float a = r.z * 211.0 + r2.x * 6.28, c = cos(a), q = sin(a);
      p.xz = mat2(c, q, -q, c) * p.xz; n.xz = mat2(c, q, -q, c) * n.xz;
      #if KIND == 1
        p += gN * 0.0;
      #endif
      vNormal = normalize(n); vH = aShade; vWorldPos = vec3(xz.x, y, xz.y) + p * s;
      gl_Position = s < 0.03 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
    }`;
  const FS = /* glsl */`
    varying vec3 vWorldPos, vNormal, vTint; varying float vH; uniform sampler2D uMacro;
    void main() {
      vec3 N = normalize(vNormal), V = normalize(uCamPos - vWorldPos); float ao = mix(0.30, 1.0, vH);
      #if KIND == 1
        N = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos))); if (dot(N, V) < 0.0) N = -N;
        float n = texture(uMacro, vWorldPos.xz * (60.0 / 2048.0) + vWorldPos.y * 0.03).a; vec3 alb = vTint * (0.55 + 0.9 * n);
      #else
        if (dot(N, V) < 0.0) N = normalize(N - 2.0 * dot(N, V) * V);
        float n = texture(uMacro, vWorldPos.xz * (90.0 / 2048.0) + vWorldPos.y * 0.05).a; vec3 alb = vTint * (0.50 + 1.0 * n) * mix(0.55, 1.15, vH);
      #endif
      #if KIND == 0                                                  // leaves: clumps on three planes, their own little normals, a ragged outline
        float ld = length(uCamPos - vWorldPos), lk = 1.0 - smoothstep(60.0, 230.0, ld); vec3 lw = pow(abs(N), vec3(3.0)); lw /= lw.x + lw.y + lw.z;
        #define LEAF(f) (texture(uMacro, vWorldPos.zy * (f / 2048.0)).a * lw.x + texture(uMacro, vWorldPos.xz * (f / 2048.0)).a * lw.y + texture(uMacro, vWorldPos.xy * (f / 2048.0)).a * lw.z)
        float l1 = LEAF(410.0), l2 = LEAF(1130.0), lf = l1 * 0.6 + l2 * 0.4, rimv = dot(N, V);
        if (lk > 0.05 && rimv < 0.42 * lk && lf < 0.60 - rimv * 1.1) discard;
        alb = mix(alb, vTint * mix(0.30, 1.9, smoothstep(0.30, 0.72, lf)) * mix(0.55, 1.15, vH), lk); ao *= mix(1.0, smoothstep(0.22, 0.58, lf), lk * 0.75);
        N = normalize(N + (vec3(l1, l2, LEAF(730.0)) - 0.5) * 2.2 * lk);
      #endif
      vec3 col = shade(alb, 0.88, 0.0, N, vec3(0.0, 1.0, 0.0), V, vWorldPos, ao);
      #if KIND != 1
        col += alb * uSunCol * pow(max(dot(-V, uSun1Dir), 0.0), 4.0) * 0.55 * vH * sunVis(vWorldPos, vec3(0.0, 1.0, 0.0)).x;   // light through the leaves
      #endif
      gl_FragColor = vec4(applyAtmosphereFog(col, vWorldPos), 1.0);
    }`;

  function rnd(seed) { const r = SF.ag.mulberry32(seed); return () => r(); }
  function finish(pos, nrm, sh) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('aShade', new THREE.Float32BufferAttribute(sh, 1));
    return g;
  }
  // detail: 2 close up, 1 in the middle, 0 far away; the bumps come from a function of the place, so the levels share one shape
  function bushGeo(detail) {
    const pos = [], nrm = [], sh = [], bump = (x, y, z) => 0.5 + 0.30 * Math.sin(x * 3.1 + 1.7 * Math.sin(y * 2.3 + z)) * Math.cos(z * 2.9 + y * 1.3) + 0.22 * Math.sin(x * 5.7 + y * 6.1 + 2.0) * Math.sin(z * 6.3 - y * 3.1);
    for (const [cx, cy, cz, r] of [[0, 0.95, 0, 1.05], [0.95, 0.62, 0.25, 0.78], [-0.7, 0.66, 0.65, 0.82], [-0.35, 0.55, -0.9, 0.74], [0.3, 1.55, -0.15, 0.62]]) {
      const s = new THREE.IcosahedronGeometry(detail ? 1 : 1.10, detail).getAttribute('position').array;
      for (let i = 0; i < s.length; i += 3) {
        const j = 0.74 + 0.5 * bump(s[i] + cx * 2, s[i + 1] + cy, s[i + 2] + cz * 2);
        const x = cx + s[i] * r * j, y = Math.max(0, cy + s[i + 1] * r * j * 0.85), z = cz + s[i + 2] * r * j;
        pos.push(x, y, z); nrm.push(s[i], s[i + 1] + 0.35, s[i + 2]); sh.push(Math.min(1, 0.12 + y * 0.52) * (0.8 + 0.2 * j));
      }
    }
    return finish(pos, nrm, sh);
  }
  function rockGeo() {
    const R = rnd(17), s = new THREE.IcosahedronGeometry(1, 1).getAttribute('position').array, pos = [], nrm = [], sh = [], jit = {};
    for (let i = 0; i < s.length; i += 3) { const k = [s[i], s[i + 1], s[i + 2]].map((v) => v.toFixed(2)).join(); const j = jit[k] || (jit[k] = 0.62 + R() * 0.62); pos.push(s[i] * j, s[i + 1] * j, s[i + 2] * j); nrm.push(s[i], s[i + 1], s[i + 2]); sh.push(Math.min(1, 0.55 + s[i + 1] * 0.6)); }
    return finish(pos, nrm, sh);
  }
  function grassGeo() {
    const R = rnd(5), pos = [], nrm = [], sh = [];
    for (let b = 0; b < 9; b++) {
      const a = R() * 6.283, d = R() * 0.42, x = Math.cos(a) * d, z = Math.sin(a) * d, f = R() * 6.283, w = 0.026 + R() * 0.022, h = 0.28 + R() * 0.34, l = (R() - 0.3) * 0.3, dx = Math.cos(f) * w, dz = Math.sin(f) * w, nx = -Math.sin(f), nz = Math.cos(f);
      const p = [[x - dx, 0, z - dz, 0], [x + dx, 0, z + dz, 0], [x - dx * 0.7 + nx * l * 0.3, h * 0.55, z - dz * 0.7 + nz * l * 0.3, 0.55], [x + dx * 0.7 + nx * l * 0.3, h * 0.55, z + dz * 0.7 + nz * l * 0.3, 0.55], [x + nx * l, h, z + nz * l, 1]];
      for (const t of [0, 1, 2, 2, 1, 3, 2, 3, 4]) { pos.push(p[t][0], p[t][1], p[t][2]); nrm.push(nx, 0.6, nz); sh.push(p[t][3]); }
    }
    return finish(pos, nrm, sh);
  }

  // kind: which branch of the shaders; from / to: the part of the disc this mesh draws (units from the camera)
  const KINDS = [{ kind: 0, step: 8, radius: 430, geo: () => bushGeo(0), seed: 11.3, from: 208, to: 1e9 }, { kind: 1, step: 4, radius: 190, geo: rockGeo, seed: 47.9 }, { kind: 2, step: 0.5, radius: 26, geo: grassGeo, seed: 83.1 },
    { kind: 0, step: 8, radius: 430, geo: () => bushGeo(1), seed: 11.3, from: 88, to: 208 }, { kind: 0, step: 8, radius: 430, geo: () => bushGeo(2), seed: 11.3, from: 0, to: 88 }];
  class Scatter {
    constructor(scene) {
      this.scene = scene; this.meshes = [];
      const T = SF.gfx.tex, v = () => ({ value: new THREE.Vector3(1, 1, 1) });
      this.tint = { uGrassT: v(), uSoilT: v(), uRockT: v(), uLush: { value: 1 } };
      KINDS.forEach((K, k) => {
        const m = new THREE.ShaderMaterial({ defines: { KIND: K.kind, SEED: K.seed.toFixed(1) }, side: k === 2 ? THREE.DoubleSide : THREE.FrontSide,
          uniforms: SF.gfx.sharedUniforms(Object.assign({ uOrigin: { value: new THREE.Vector2() }, uStep: { value: K.step }, uRadius: { value: K.radius }, uMacro: { value: T.macro }, uBurn: { value: SF.burn.tex }, uCellTex: { value: SF.gfx.fields.cellTex } }, this.tint)),
          vertexShader: 'uniform float uTime; uniform sampler2D uShoreTex;\n' + SF.GLSL_CELL + VS, fragmentShader: SF.gfx.GLSL_COMMON + FS });
        const mesh = new THREE.Mesh(K.geo(), m); mesh.frustumCulled = false; mesh.name = 'scatter' + k; scene.add(mesh); this.meshes.push(mesh);
      });
      this.setDensity(SF.gfx.quality.scatter);
    }
    setDensity(q) {
      KINDS.forEach((K, k) => {
        const R = K.radius * Math.min(1.35, 0.55 + 0.45 * q), n = Math.ceil(R / K.step), a = [];
        for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) { const d = Math.hypot(x, y), u = d * K.step; if (d <= n && u >= (K.from || 0) && u < (K.to || 1e9)) a.push(x, y); }
        const g = this.meshes[k].geometry; g.setAttribute('aGrid', new THREE.InstancedBufferAttribute(new Float32Array(a), 2)); g.instanceCount = a.length / 2;
        this.meshes[k].material.uniforms.uRadius.value = R; this.meshes[k].visible = !(k === 2 && q < 0.5); this.meshes[k].userData.on = this.meshes[k].visible;
      });
    }
    setLook(L) { const st = L.stone || [1, 1, 1]; this.tint.uGrassT.value.fromArray(L.grass); this.tint.uSoilT.value.fromArray(L.soil); this.tint.uRockT.value.fromArray(L.rock).multiply(new THREE.Vector3().fromArray(st)); this.tint.uLush.value = L.lush; }   // per planet: lush 0 = no plants, stone tints the rocks
    update(cam, show) {
      KINDS.forEach((K, k) => { const m = this.meshes[k]; m.visible = show && m.userData.on; m.material.uniforms.uOrigin.value.set(Math.floor(cam.x / K.step), Math.floor(cam.z / K.step)); });
    }
  }
  SF.Scatter = Scatter;
})(window);
