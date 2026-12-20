// sf_matgen.js — terrain materials made on the GPU at boot: tileable 1024² layers (albedo + height, normal + rough +
// AO) in two texture arrays, a world-sized macro noise map, a wave normal map and a smoke puff atlas. No image files,
// so nothing to load from file://. invented look (polish run, docs/ART_DIRECTION.md "look bible").
// Every noise uses an integer lattice with a period, so a layer repeats exactly; the terrain shader samples them at
// multiples of 1/2048, so nothing pops at the wrap seam.
(function (root) {
  'use strict';
  const SF = root.SF;
  const VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

  // tileable noise: uv in [0,1), per = lattice cells per repeat
  const NOISE = /* glsl */`
    uvec3 pcg(uvec3 v) {
      v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
      v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v;
    }
    vec3 h3(ivec2 p, int per, int seed) {
      p = ((p % per) + per) % per;
      return vec3(pcg(uvec3(uint(p.x), uint(p.y), uint(seed))) >> 8u) / 16777216.0;
    }
    float vn(vec2 uv, int per, int seed) {
      vec2 p = uv * float(per); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i);
      f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
      return mix(mix(h3(i, per, seed).x, h3(i + ivec2(1, 0), per, seed).x, f.x),
                 mix(h3(i + ivec2(0, 1), per, seed).x, h3(i + ivec2(1, 1), per, seed).x, f.x), f.y);
    }
    float fbm(vec2 uv, int per, int oct, int seed) {
      float s = 0.0, a = 0.5, n = 0.0;
      for (int k = 0; k < 8; k++) { if (k >= oct) break; s += vn(uv, per, seed + k) * a; n += a; a *= 0.5; per *= 2; }
      return s / n;
    }
    float fbA(vec2 uv, ivec2 per, int oct, int seed) {                // different period per axis: stretched grain
      float s = 0.0, a = 0.5, n = 0.0;
      for (int k = 0; k < 6; k++) {
        if (k >= oct) break;
        vec2 p = uv * vec2(per); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i); f = f * f * (3.0 - 2.0 * f);
        ivec2 A = ((i % per) + per) % per, B = (A + 1) % per; int sd = seed + k * 13;
        s += a * mix(mix(h3(A, 65536, sd).x, h3(ivec2(B.x, A.y), 65536, sd).x, f.x), mix(h3(ivec2(A.x, B.y), 65536, sd).x, h3(B, 65536, sd).x, f.x), f.y);
        n += a; a *= 0.5; per *= 2;
      }
      return s / n;
    }
    // x = F1, y = F2 - F1 (0 on the cell border), zw = cell random; off = vector to the cell point
    vec4 voro(vec2 uv, int per, int seed, out vec2 off) {
      vec2 p = uv * float(per); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i);
      float d1 = 9.0, d2 = 9.0; vec2 id = vec2(0.0); off = vec2(0.0);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec3 r = h3(i + ivec2(x, y), per, seed);
        vec2 v = vec2(float(x), float(y)) + 0.12 + r.xy * 0.76 - f;
        float d = dot(v, v);
        if (d < d1) { d2 = d1; d1 = d; id = r.yz; off = v; } else if (d < d2) d2 = d;
      }
      d1 = sqrt(d1); d2 = sqrt(d2);
      return vec4(d1, d2 - d1, id);
    }`;

  // each body writes col (sRGB albedo) and h (height 0..1)
  const MATS = {
    grass: { rough: 0.86, strength: 5.0, body: /* glsl */`
      float a = fbm(uv, 6, 5, 11), b = fbm(uv + a * 0.03, 48, 4, 23);
      float blade = fbm(vec2(uv.x + b * 0.012, uv.y * 0.5), 256, 2, 31) * 0.6 + fbm(vec2(uv.x * 0.5, uv.y + b * 0.012), 256, 2, 37) * 0.6;
      float clump = smoothstep(0.35, 0.72, b);
      h = clamp(a * 0.30 + clump * 0.40 + blade * 0.36 - 0.1, 0.0, 1.0);
      vec3 dark = vec3(0.17, 0.235, 0.09), mid = vec3(0.335, 0.425, 0.165), tip = vec3(0.56, 0.60, 0.29);
      col = mix(dark, mid, smoothstep(0.18, 0.55, h)); col = mix(col, tip, smoothstep(0.55, 0.95, h) * 0.75);
      col = mix(col, vec3(0.42, 0.35, 0.19), smoothstep(0.62, 0.85, fbm(uv, 20, 4, 41)) * 0.45);` },
    soil: { rough: 0.90, strength: 5.5, body: /* glsl */`
      float a = fbm(uv, 8, 6, 51); vec2 o; vec4 v = voro(uv + a * 0.02, 34, 61, o), w = voro(uv, 90, 67, o);
      float peb = smoothstep(0.42, 0.12, v.x) * step(0.62, v.z), grit = smoothstep(0.5, 0.1, w.x) * step(0.45, w.z);
      h = clamp(a * 0.5 + peb * 0.42 + grit * 0.16, 0.0, 1.0);
      col = mix(vec3(0.23, 0.15, 0.095), vec3(0.45, 0.32, 0.21), smoothstep(0.25, 0.7, a));
      col = mix(col, mix(vec3(0.42, 0.35, 0.28), vec3(0.56, 0.47, 0.38), v.w), peb * 0.75);
      col *= 0.82 + 0.3 * vn(uv, 256, 71);` },
    rock: { rough: 0.84, strength: 8.5, body: /* glsl */`
      // v runs up the cliff: warped ledges, upright fissures and loose blocks whose cracks come and go
      vec2 w = vec2(fbm(uv, 5, 5, 81), fbm(uv, 5, 5, 87)) - 0.5; vec2 q = uv + w * 0.16, o;
      float led = fract(q.y * 7.0 + fbA(uv, ivec2(3, 8), 4, 89) * 1.6), led2 = fract(q.y * 19.0 + fbA(uv, ivec2(7, 18), 3, 93) * 1.4);
      float shelf = smoothstep(0.0, 0.75, led) * (1.0 - smoothstep(0.90, 1.0, led)), sh2 = smoothstep(0.0, 0.7, led2) * (1.0 - smoothstep(0.86, 1.0, led2));
      float fis = 1.0 - abs(2.0 * fbA(q, ivec2(14, 4), 4, 95) - 1.0); fis = smoothstep(0.90, 0.995, fis);
      vec4 A = voro(q + w * 0.10, 8, 91, o); float fac = clamp(0.5 + dot(o, A.zw * 2.0 - 1.0) * 1.15, 0.0, 1.0); vec2 o5; vec4 A5 = voro(q * 1.0 + w * 0.06, 21, 107, o5); fac = fac * 0.68 + clamp(0.5 + dot(o5, A5.zw * 2.0 - 1.0) * 1.2, 0.0, 1.0) * 0.32; float net = (1.0 - smoothstep(0.0, 0.09, A.y)) * smoothstep(0.48, 0.62, fbm(uv, 9, 4, 97));
      float f = fbm(uv, 20, 6, 101), g = fbm(uv, 110, 3, 103);
      h = clamp(shelf * 0.26 + sh2 * 0.10 + fac * 0.50 + f * 0.28 + g * 0.08 - 0.10, 0.0, 1.0) * (1.0 - 0.36 * fis) * (1.0 - 0.30 * net);
      col = mix(vec3(0.36, 0.31, 0.27), vec3(0.66, 0.585, 0.50), clamp(h * 0.95 + f * 0.35 - 0.12, 0.0, 1.0));
      col = mix(col, vec3(0.55, 0.40, 0.30), smoothstep(0.48, 0.78, fbm(uv, 8, 5, 105)) * 0.5);
      col *= (1.0 - 0.22 * fis) * (1.0 - 0.20 * net) * (0.82 + 0.34 * g);` },
    sand: { rough: 0.92, strength: 2.6, body: /* glsl */`
      float a = fbm(uv, 6, 5, 111), g = vn(uv, 512, 113);
      float rip = 0.5 + 0.5 * sin((uv.y * 22.0 + fbm(uv, 7, 4, 117) * 2.2) * 6.2831853);
      h = clamp(a * 0.4 + rip * 0.35 + g * 0.2, 0.0, 1.0);
      col = mix(vec3(0.60, 0.50, 0.36), vec3(0.82, 0.73, 0.56), a * 0.8 + rip * 0.2) * (0.88 + 0.2 * g);` },
    pad: { rough: 0.78, strength: 4.0, body: /* glsl */`
      vec2 s = uv * 4.0; ivec2 si = ivec2(floor(s)); vec2 f = fract(s); vec3 r = h3(si, 4, 121);
      float seam = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
      float joint = smoothstep(0.004, 0.014, seam), a = fbm(uv, 10, 6, 123), st = fbm(uv, 5, 5, 127);
      vec2 o; vec4 v = voro(uv + a * 0.06, 7, 131, o);
      float crack = 1.0 - (1.0 - smoothstep(0.0, 0.016, v.y)) * smoothstep(0.60, 0.70, st + r.x * 0.2);
      float bolt = 1.0 - smoothstep(0.010, 0.018, length(abs(f - 0.5) - 0.44));
      float sub = min(abs(f.x - 0.5), abs(f.y - 0.5)); float score = mix(1.0, smoothstep(0.0, 0.007, sub), step(0.5, r.y));
      h = clamp(0.55 + r.z * 0.1 + a * 0.2, 0.0, 1.0) * (0.45 + 0.55 * joint) * (0.6 + 0.4 * crack) * (0.75 + 0.25 * score) + bolt * 0.12;
      col = mix(vec3(0.36, 0.355, 0.345), vec3(0.55, 0.54, 0.515), a * 0.7 + r.x * 0.35);
      col *= 1.0 - 0.30 * smoothstep(0.48, 0.80, st);                       // oil and water stains
      col = mix(col, vec3(0.40, 0.30, 0.21), smoothstep(0.62, 0.86, fbm(uv, 12, 4, 137)) * 0.35);   // rust wash
      col *= (0.66 + 0.34 * joint) * (0.62 + 0.38 * crack) * (0.82 + 0.18 * score);` },
    crust: { rough: 0.84, strength: 7.0, body: /* glsl */`
      vec2 w2 = vec2(fbm(uv, 8, 4, 141), fbm(uv, 8, 4, 147)) * 0.07; vec2 o;
      vec4 A = voro(uv + w2, 7, 151, o), B = voro(uv + w2 * 1.4, 19, 157, o); float f = fbm(uv, 32, 5, 161);
      float pa = smoothstep(0.02, 0.30, A.y), pb = smoothstep(0.0, 0.26, B.y);
      h = clamp(pa * 0.56 + pb * 0.24 + f * 0.20 - (1.0 - pa) * 0.05, 0.0, 1.0);      // 0 in the cracks, 1 on the plates
      col = mix(vec3(0.085, 0.07, 0.065), vec3(0.23, 0.195, 0.18), h * 0.6 + f * 0.45) * (0.75 + 0.4 * A.z);` },
  };
  const ORDER = ['grass', 'soil', 'rock', 'sand', 'pad', 'crust'];

  function pass(renderer, quad, scene, cam, mat, target, layer) {
    quad.material = mat;
    renderer.setRenderTarget(target, layer || 0);
    renderer.render(scene, cam);
  }
  // three r158 only builds 2D / cube mips for render targets: finish the array textures by hand
  function arrayMips(renderer, tex) {
    const gl = renderer.getContext(), h = renderer.properties.get(tex).__webglTexture;
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, h);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    renderer.state.unbindTexture();
  }

  SF.matgen = {
    LAYER: { grass: 0, soil: 1, rock: 2, sand: 3, pad: 4, crust: 5 },
    build(renderer, size) {
      const t0 = performance.now();
      size = size || 1024;
      const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
      const prevTarget = renderer.getRenderTarget(), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      const mk = (body, uniforms, pre) => new THREE.ShaderMaterial({ vertexShader: VS, uniforms: uniforms || {}, depthTest: false, depthWrite: false,
        fragmentShader: 'precision highp int; varying vec2 vUv;\n' + NOISE + (pre || '') + '\nvoid main() { vec2 uv = vUv;\n' + body + '\n}' });
      const tmp = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      const mkArr = () => {
        const a = new THREE.WebGLArrayRenderTarget(size, size, ORDER.length);
        const t = a.texture; t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
        t.anisotropy = aniso; t.generateMipmaps = false; a.depthBuffer = false;
        return a;
      };
      const albedo = mkArr(), normal = mkArr();
      const copy = mk('gl_FragColor = texture(uT, uv);', { uT: { value: tmp.texture } }, 'uniform sampler2D uT;');
      const nrm = mk(/* glsl */`
        float e = 1.0 / uSize, c = texture(uT, uv).a;
        float l = texture(uT, uv - vec2(e, 0.0)).a, r = texture(uT, uv + vec2(e, 0.0)).a, d = texture(uT, uv - vec2(0.0, e)).a, u = texture(uT, uv + vec2(0.0, e)).a;
        vec3 n = normalize(vec3((l - r) * uStr * 4.0, (d - u) * uStr * 4.0, 1.0));
        float occ = 0.0;
        for (int k = 0; k < 12; k++) { float a = float(k) * 2.39996, q = (2.0 + float(k) * 1.6) * e; occ += max(0.0, texture(uT, uv + vec2(cos(a), sin(a)) * q).a - c); }
        gl_FragColor = vec4(n.xy * 0.5 + 0.5, clamp(uRough + (0.5 - c) * 0.22, 0.05, 1.0), clamp(1.0 - occ * 0.30, 0.0, 1.0));`,
        { uT: { value: tmp.texture }, uSize: { value: size }, uStr: { value: 1 }, uRough: { value: 0.8 } },
        'uniform sampler2D uT; uniform float uSize, uStr, uRough;');
      ORDER.forEach((name, i) => {
        const M = MATS[name], m = mk('vec3 col = vec3(0.5); float h = 0.5;\n' + M.body + '\ngl_FragColor = vec4(col, h);');
        pass(renderer, quad, scene, cam, m, tmp);
        pass(renderer, quad, scene, cam, copy, albedo, i);
        nrm.uniforms.uStr.value = M.strength * size / 1024; nrm.uniforms.uRough.value = M.rough;
        pass(renderer, quad, scene, cam, nrm, normal, i);
        m.dispose();
      });
      renderer.setRenderTarget(null);
      arrayMips(renderer, albedo.texture); arrayMips(renderer, normal.texture);

      const rt2d = (s, type) => new THREE.WebGLRenderTarget(s, s, { type: type || THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso });
      // macro noise over the whole 256-cell world: R dry / lush, G woodland, B bare soil, A breakup
      const macro = rt2d(1024);
      const mm = mk(`float w = fbm(uv, 5, 4, 201) * 0.08;
        gl_FragColor = vec4(fbm(uv + w, 9, 7, 211), fbm(uv - w, 14, 6, 223), fbm(uv + w, 26, 6, 227), fbm(uv, 120, 3, 229));`);
      pass(renderer, quad, scene, cam, mm, macro); mm.dispose();

      // waves: normal.xy (signed, * 0.5 + 0.5), height, foam streaks. Sum of directional waves with integer frequencies
      const waves = rt2d(1024);
      const wtmp = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      const wm = mk(/* glsl */`
        float s = 0.0; vec2 q = uv + vec2(fbm(uv, 4, 4, 301), fbm(uv, 4, 4, 307)) * 0.045;
        for (int k = 0; k < 26; k++) {
          vec3 r = h3(ivec2(k, 3), 64, 311); float m = 3.0 + pow(float(k) / 25.0, 1.6) * 44.0, a = (r.x - 0.5) * 2.5 + 0.6;
          vec2 d = floor(vec2(cos(a), sin(a)) * m + 0.5);
          float w = sin(dot(q, d) * 6.2831853 + r.y * 6.2831853); s += (1.0 - pow(abs(w), 0.75)) * 1.5 / (2.0 + length(d) * 0.55);
        }
        s = s * 0.19 + fbm(uv, 40, 4, 317) * 0.09;
        gl_FragColor = vec4(s, fbm(uv + s * 0.05, 18, 6, 331), 0.0, 1.0);`);
      pass(renderer, quad, scene, cam, wm, wtmp); wm.dispose();
      const wn = mk(/* glsl */`
        const float e = 1.0 / 1024.0; vec2 c = texture(uT, uv).xy;
        float l = texture(uT, uv - vec2(e, 0.0)).r, r = texture(uT, uv + vec2(e, 0.0)).r, d = texture(uT, uv - vec2(0.0, e)).r, u = texture(uT, uv + vec2(0.0, e)).r;
        gl_FragColor = vec4(clamp(vec2(l - r, d - u) * 26.0, -1.0, 1.0) * 0.5 + 0.5, clamp(c.x, 0.0, 1.0), c.y);`, { uT: { value: wtmp.texture } }, 'uniform sampler2D uT;');
      pass(renderer, quad, scene, cam, wn, waves); wn.dispose();

      // smoke puffs: 4 x 4 atlas, RG = billow normal, B = density, A = detail (erosion threshold)
      const puffs = rt2d(1024); puffs.texture.wrapS = puffs.texture.wrapT = THREE.ClampToEdgeWrapping;
      const pt = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, depthBuffer: false });
      const pm = mk(/* glsl */`
        vec2 g = uv * 4.0, f = fract(g); ivec2 ci = ivec2(floor(g)); int seed = 401 + ci.x * 7 + ci.y * 31;
        vec2 p = f * 2.0 - 1.0; float hh = 0.0;
        for (int k = 0; k < 24; k++) {                                    // a cauliflower of small spheres
          vec3 r = h3(ivec2(k, 5), 64, seed); float a = r.x * 6.2831853, rad = sqrt(r.y) * 0.58; float s = 0.15 + r.z * 0.20 * (1.0 - rad * 0.6);
          vec2 d = p - vec2(cos(a), sin(a)) * rad; float q = s * s - dot(d, d); if (q > 0.0) hh = max(hh, sqrt(q) + (1.0 - rad) * 0.18);
        }
        float n = fbm(f, 5, 6, seed + 3), n2 = fbm(f, 16, 4, seed + 5); hh += ((n - 0.5) * 0.46 + (n2 - 0.5) * 0.22) * smoothstep(0.0, 0.25, hh);
        float edge = 1.0 - smoothstep(0.30, 0.95, length(p) + (n - 0.5) * 0.75 + (n2 - 0.5) * 0.3);
        gl_FragColor = vec4(hh, smoothstep(0.0, 0.42, hh) * edge, fbm(f, 7, 5, seed + 9), 1.0);`);
      pass(renderer, quad, scene, cam, pm, pt); pm.dispose();
      const pn = mk(/* glsl */`
        const float e = 1.5 / 1024.0; vec4 c = texture(uT, uv);
        float l = texture(uT, uv - vec2(e, 0.0)).r, r = texture(uT, uv + vec2(e, 0.0)).r, d = texture(uT, uv - vec2(0.0, e)).r, u = texture(uT, uv + vec2(0.0, e)).r;
        vec3 n = normalize(vec3((l - r) * 20.0, (d - u) * 20.0, 1.0));
        gl_FragColor = vec4(n.xy * 0.5 + 0.5, c.g, c.b);`, { uT: { value: pt.texture } }, 'uniform sampler2D uT;');
      pass(renderer, quad, scene, cam, pn, puffs); pn.dispose();

      renderer.setRenderTarget(prevTarget);
      tmp.dispose(); wtmp.dispose(); pt.dispose(); copy.dispose(); nrm.dispose(); quad.geometry.dispose();
      SF.matgen.buildMs = performance.now() - t0;
      return { albedo: albedo.texture, normal: normal.texture, macro: macro.texture, waves: waves.texture, puffs: puffs.texture };
    },
  };
})(window);
