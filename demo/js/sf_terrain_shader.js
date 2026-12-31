// sf_terrain_shader.js — terrain + water materials and the burn map (heat + scorch) for the original-map terrain. The ground's own shaders: sf_ground.js (HIGH, ULTRA), sf_lowland.js (LOW).
// The burn map and the idea of mixing grass / rock / lava by slope and heat come from antigravity/src/shaders.js
// (TERRAIN_FS / WATER_FS); the polish run rewrote the shading: GPU material layers (sf_matgen.js), world fields
// (sf_fields.js: smooth shore, terrain shadow planes, sky visibility, lava glow), strata on carved walls, beaches,
// roads and pad markings, lava that cools back into its cracks, and water with a planar reflection.
// Every world-space UV / wave frequency is k / 2048, so the pattern is identical in every wrap tile (no pop at the
// seam). All of it is invented look; nothing here writes simulation state.
(function (root) {
  'use strict';
  const SF = root.SF;

  // ---------------------------------------------------------------------------------------------------------
  // Burn map (docs/ART_DIRECTION.md): one texel per height cell. R = heat (molten glow), G = scorch (char).
  // dent_ground (M2) calls SF.burn.addHeat(cell, amount) for every dug cell; heat cools every 25 Hz tick and
  // turns into scorch, which stays (the original overwrites S_MAP with burn sprites, SF_ARMBurn.s).
  // invented: the heat scale and cooling rates.
  const HEAT_PER_STEP = 0.075;   // heat added per height step dug (laser 1..7, missile 12, bomb/mine 20 -> 1.0)
  const COOL_MUL = 0.986, COOL_SUB = 0.0015, SCORCH_GAIN = 0.85;
  const burn = SF.burn = {
    heat: new Float32Array(65536), scorch: new Float32Array(65536),
    data: new Uint8Array(65536 * 4), active: new Set(), dirty: false, tex: null,
    cell(x, y) { return ((y & 255) << 8) | (x & 255); },
    // cell: (y << 8) | x like the original's height_map index, or [x, y]
    addHeat(cell, amount) {
      if (Array.isArray(cell)) cell = burn.cell(cell[0], cell[1]);
      burn.heat[cell] = Math.min(1, burn.heat[cell] + amount * HEAT_PER_STEP);
      burn.active.add(cell); burn._write(cell);
    },
    // a wall that slid after a hit: lukewarm at the most, or a gorge would glow from top to bottom
    warm(cell, h) { if (burn.heat[cell] < h) { burn.heat[cell] = h; burn.active.add(cell); burn._write(cell); } },
    addScorch(cell, amount) {
      if (Array.isArray(cell)) cell = burn.cell(cell[0], cell[1]);
      burn.scorch[cell] = Math.min(1, burn.scorch[cell] + amount); burn._write(cell);
    },
    _write(c) {
      const i = c * 4;
      burn.data[i] = Math.round(burn.heat[c] * 255); burn.data[i + 1] = Math.round(burn.scorch[c] * 255);
      burn.dirty = burn.marked = true;      // marked: something of this map is hot or charred (LOW asks for the picture only then)
    },
    // one 25 Hz tick: cool, char, upload
    tick() {
      for (const c of burn.active) {
        const h0 = burn.heat[c];
        let h = h0 * COOL_MUL - COOL_SUB;
        if (h <= 0) { h = 0; burn.active.delete(c); }
        burn.heat[c] = h;
        burn.scorch[c] = Math.min(1, burn.scorch[c] + (h0 - h) * SCORCH_GAIN);
        burn._write(c);
      }
      if (burn.dirty && burn.tex) { burn.tex.needsUpdate = true; burn.dirty = false; }
    },
    reset() {
      burn.heat.fill(0); burn.scorch.fill(0); burn.data.fill(0); burn.active.clear(); burn.marked = false;
      for (let i = 3; i < burn.data.length; i += 4) burn.data[i] = 255;
      if (burn.tex) burn.tex.needsUpdate = true;
    },
  };
  burn.tex = new THREE.DataTexture(burn.data, 256, 256, THREE.RGBAFormat, THREE.UnsignedByteType);
  burn.tex.wrapS = burn.tex.wrapT = THREE.RepeatWrapping;
  burn.tex.magFilter = burn.tex.minFilter = THREE.LinearFilter;
  burn.reset();

  const GLSL_K = /* glsl */`
    const float KU = 1.0 / 2048.0;            // periodic UV unit: k * KU repeats exactly once per wrap tile
    const float KW = 6.28318530718 / 2048.0;  // periodic angular frequency unit for sin()/cos() of a world coordinate
    const float WATER_Y = ${SF.WATER_Y === undefined ? '-0.42' : SF.WATER_Y.toFixed(2)};
    vec2 rotI(vec2 p, float a, float b) { return vec2(a * p.x + b * p.y, a * p.y - b * p.x) * KU; }   // integer a, b: still periodic
    // the drawn shore: smooth profile + a little noise, so the water line wanders inside a cell (terrain and water share it)
    float shoreLine(vec4 sh, sampler2D mac, vec2 xz) { return sh.a + (texture(mac, rotI(xz, 31.0, 12.0)).a - 0.5) * 0.95 + (texture(mac, rotI(xz, 14.0, -9.0)).g - 0.5) * 0.9; }
    float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  `; SF.GLSL_K = GLSL_K;

  // ---------------------------------------------------------------------------------------------------------
  const TERRAIN_VS = /* glsl */`
    attribute vec3 aMask;     // (pad, rock, sea)
    attribute float aOrig;    // original Y (before digging)
    varying vec3 vWorldPos, vNormal, vMask;
    varying float vOrig;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz; vNormal = normal; vMask = aMask; vOrig = aOrig;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  // the ground itself: SF.LOWLAND_FS on LOW (sf_lowland.js), SF.GROUND_FS on HIGH and ULTRA (sf_ground.js)

  // One material each for the whole session (a map change only updates the planet's colours): no shader recompiles
  let terrainMat = null, waterMat = null, patchMat = null; const low = (a, b) => '\n#if SF_TIER < 2\n' + a + '\n#else\n' + b + '\n#endif\n'; let ringMats = null;
  const PATCH = { uPatchC: { value: new THREE.Vector2() }, uPatchR: { value: 0 }, uRingC: { value: new THREE.Vector2() }, uRingK: { value: new THREE.Vector3(80, 32, 0) }, uNearC: { value: new THREE.Vector2() }, uNearK: { value: new THREE.Vector3(64, 2, 1) } }, PLANTS = SF.plantR = { value: 430 };      // uPlantR: how far away plants are drawn one by one
  function setLook(m, L) {
    const u = m.uniforms, set = (k, a) => { if (u[k]) u[k].value.fromArray(a); };
    set('uGrassT', L.grass); set('uSoilT', L.soil); set('uRockT', L.rock); set('uDeep', L.water); set('uShallow', L.shallow);
    set('uBed0', L.bed0); set('uBed1', L.bed1); set('uBed2', L.bed2); set('uBed3', L.bed3); set('uDry0', L.dry0); set('uDry1', L.dry1);
    if (u.uLush) { u.uLush.value = L.lush; u.uMono.value = L.mono; u.uRockAt.value = L.rockAt || 0; u.uGlint.value = L.glint || 0; u.uFarRough.value = L.farRough || 0; u.uDeckLit.value = L.deckLit || 0; }
    set('uHot0', L.hot0); set('uHot1', L.hot1); set('uHot2', L.hot2); set('uNeon', L.neon);
    return m;
  }
  SF.terrainMaterial = function () {
    const T = SF.gfx.tex, L = SF.gfx.look || SF.PLANET_LOOK.EARTH, v = (a) => ({ value: new THREE.Vector3().fromArray(a) }), style = (SF.GEOLOGY[L.graphics] || SF.GEOLOGY.EARTH).style, G = SF.geology();
    for (const m of [terrainMat, patchMat, ...(ringMats || [])]) if (m && m.defines.STYLE !== style) { m.defines.STYLE = style; m.needsUpdate = true; }
    if (terrainMat) return setLook(terrainMat, L);
    return terrainMat = new THREE.ShaderMaterial({ defines: { STYLE: style, LANDPIC: 1 },
      uniforms: SF.gfx.sharedUniforms({
        uMats: { value: T.mats }, uMacro: { value: T.macro }, uWaves: { value: T.waves }, uGeoA: G.uA, uGeoB: G.uB, uBeds: { value: G.beds }, uPond: SF.sea().uPond, uPondK: SF.sea().pondK, ...G.paint, uPlantR: PLANTS,
        uBurn: { value: burn.tex }, uCellTex: { value: SF.gfx.fields.cellTex }, ...PATCH,
        uGrassT: v(L.grass), uSoilT: v(L.soil), uRockT: v(L.rock), uDeep: v(L.water), uShallow: v(L.shallow), uLush: { value: L.lush }, uMono: { value: L.mono }, uRockAt: { value: L.rockAt || 0 }, uGlint: { value: L.glint || 0 },
        uFarRough: { value: L.farRough || 0 }, uDeckLit: { value: L.deckLit || 0 }, uHot0: v(L.hot0), uHot1: v(L.hot1), uHot2: v(L.hot2), uNeon: v(L.neon),
        uBed0: v(L.bed0), uBed1: v(L.bed1), uBed2: v(L.bed2), uBed3: v(L.bed3), uDry0: v(L.dry0), uDry1: v(L.dry1), ...SF.lowland().U,
      }),
      vertexShader: low(SF.GLSL_SKY + SF.LOW_TILE_VS, TERRAIN_VS),
      fragmentShader: SF.gfx.GLSL_COMMON + SF.GLSL_CELL + GLSL_K + low(SF.LOWLAND_FS, SF.GROUND_FS),
    });
  };

  // the land round the camera: one for the session, shares the ground's uniforms. LOW: the rings of sf_lowland.js alone. HIGH: the near mesh of sf_ground.js in the middle, the rings round it. ULTRA: the near
  // mesh, and the whole map as sf_terrain.js has it (its tiles rest on LOW and HIGH)
  class TerrainPatch {
    constructor(scene) {
      const base = SF.terrainMaterial(), u = base.uniforms, style = base.defines.STYLE, add = (m, name) => { m.frustumCulled = false; m.name = name; scene.add(m); return m; };
      patchMat = patchMat || new THREE.ShaderMaterial({ uniforms: u, defines: { PATCH: 1, STYLE: style }, vertexShader: SF.GLSL_CELL + SF.NEAR_VS, fragmentShader: SF.gfx.GLSL_COMMON + SF.GLSL_CELL + GLSL_K + SF.GROUND_FS });
      const ring = (o) => new THREE.ShaderMaterial({ uniforms: u, defines: Object.assign({ STYLE: style, LANDPIC: 2 }, o), vertexShader: SF.GLSL_CELL + SF.GLSL_SKY + SF.LOW_VS, fragmentShader: SF.gfx.GLSL_COMMON + SF.GLSL_CELL + GLSL_K + SF.LOWLAND_FS }); ringMats = ringMats || [ring({ HOLE: 1 }), ring({}), new THREE.ShaderMaterial({ uniforms: u, defines: { STYLE: style, HAZED: 1, LANDPIC: 2 }, vertexShader: SF.GLSL_CELL + SF.GLSL_SKY + SF.GLSL_HAZEFOR + SF.NEAR_VS, fragmentShader: SF.gfx.GLSL_COMMON + SF.GLSL_CELL + GLSL_K + SF.LOWLAND_FS })];
      const R = SF.lowRings(), g = new THREE.BufferGeometry(), n = SF.lowRingsHole(200); g.setAttribute('aGrid', new THREE.BufferAttribute(R.pos, 3)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(R.pos.length), 3)); g.setIndex(new THREE.BufferAttribute(R.idx, 1)); g.addGroup(0, n, 0); g.addGroup(n, R.idx.length - n, 1); PATCH.uRingK.value.set(R.half, R.top, 0);
      this.rings = add(new THREE.Mesh(g, ringMats.slice(0, 2)), 'rings'); this.mesh = add(new THREE.Mesh(new THREE.BufferGeometry(), patchMat), 'patch'); this.rings.visible = this.mesh.visible = false; SF.gfx.patchR = PATCH.uPatchR; SF.gfx.noReflect.push(this.mesh); this.on = true; this.step = -1; this.setStep(1);
    }
    // the near mesh of a quality (0: LOW has none)
    setStep(q) {
      const step = !q ? 0 : SF.gfx.quality.ground > 1 ? 0.25 : 1; if (this.step === step) return; this.step = step; this.known = false; if (!step) { this.mesh.visible = false; PATCH.uPatchR.value = 0; return; }
      const N = step < 1 ? SF.nearGrid(0.25, 5, 512) : SF.nearGrid(1, 2, 128), g = new THREE.BufferGeometry(); this.R = N.R; PATCH.uNearK.value.set(N.half, N.top, step < 1 ? 0.5 : 1);
      g.setAttribute('aGrid', new THREE.BufferAttribute(N.pos, 3)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N.pos.length), 3)); g.setIndex(new THREE.BufferAttribute(N.idx, 1)); this.mesh.geometry.dispose(); this.mesh.geometry = g;
      // HIGH: every pixel reckoned in the inner ring only, 64 units each way; the outer one looks its ground up
      const inner = N.half * N.half * 4 * 6; if (step === 1) { g.addGroup(0, inner, 0); g.addGroup(inner, N.idx.length - inner, 1); this.mesh.material = [patchMat, ringMats[2]]; } else this.mesh.material = patchMat;
    }
    // tiles: the whole map as sf_terrain.js draws it (the view from above, ULTRA, and where a card does not take the rings); null where there is no land at all
    update(cam, show, tiles) {
      const rings = SF.gfx.quality.ground < 2; if (rings && this.rings.visible && !this.known) { this.known = true; if (SF.gfx.refused(ringMats[1])) { this.plain = true; if (tiles) for (const m of tiles.children) m.material = SF.Terrain.flat; } }      // (a card that does not take this ground gets the map in its plain colours)
      const near = !!this.step && show && cam.y < 260, far = show && rings && !this.plain; this.mesh.visible = near; this.rings.visible = far; if (tiles) tiles.visible = !far; PATCH.uPatchR.value = near ? this.R : 0; PATCH.uNearC.value.set(cam.x, cam.z);
      if (near) PATCH.uPatchC.value.set(Math.round(cam.x / 8) * 8, Math.round(cam.z / 8) * 8); if (far) PATCH.uRingC.value.set(Math.round(cam.x / 64) * 64, Math.round(cam.z / 64) * 64);
    }
  }
  SF.TerrainPatch = TerrainPatch;

  // ---------------------------------------------------------------------------------------------------------
  // Water: one plane at SF.WATER_Y. The shore is where the smooth ground (B-spline of the cells) and the drawn mesh
  // both lie under it, so there is no cell staircase and no rim: everything fades in with depth. The sea bed below is
  // already tinted by the terrain shader; this pass adds the mirror, the sun's glitter and foam (premultiplied).
  const WATER_VS = /* glsl */`
    varying vec3 vWorldPos; varying vec4 vRefl; uniform mat4 uReflMat;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0); vWorldPos = wp.xyz; vRefl = uReflMat * wp;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  const WATER_FS = /* glsl */`
    varying vec3 vWorldPos; varying vec4 vRefl;
    uniform sampler2D uRefl, uWaves, uMacro; uniform float uReflOn; uniform vec3 uDeep, uShallow; uniform vec4 uWake[28]; uniform int uWakeN;
    void main() {
      vec3 wp = vWorldPos; vec2 wuv = cellUv(wp); vec4 sh = texture(uShoreTex, wuv);
      float depth = min(WATER_Y - meshY(wuv * 256.0 - 0.5), mix(WATER_Y - shoreLine(sh, uMacro, wp.xz), 9.0, smoothstep(0.02, 0.4, sh.b)));
      if (depth <= 0.0) discard;
      vec3 to = uCamPos - wp; float dist = length(to); vec3 V = to / dist;
      float open = smoothstep(0.02, 0.45, sh.g), calm = mix(0.34, 1.0, open);          // rivers and bays are calmer
      // three drifting layers; the mips flatten what is too far to resolve, the glitter gets wider instead
      vec2 a = texture(uWaves, rotI(wp.xz, 17.0, 6.0) + uTime * vec2(0.0075, 0.0045)).xy * 2.0 - 1.0;
      vec2 b = texture(uWaves, rotI(wp.xz, 41.0, -27.0) + uTime * vec2(-0.011, 0.016)).xy * 2.0 - 1.0;
      vec4 hi = texture(uWaves, rotI(wp.xz, 163.0, 88.0) + uTime * vec2(0.038, -0.027)); vec2 c = hi.xy * 2.0 - 1.0;
      vec2 d4 = texture(uWaves, rotI(wp.xz, 421.0, -190.0) + uTime * vec2(-0.06, 0.07)).xy * 2.0 - 1.0;
      vec2 sl = (a * 0.115 + b * 0.085 + c * 0.075 + d4 * 0.055) * calm;
      // swell on the open sea (look 3): three long trains, whole numbers of waves per world (33, 48 and 66 units long),
      // gone in bays and far away where they would shimmer
      { float o = open * open * (1.0 - smoothstep(380.0, 950.0, dist)); vec2 k1 = vec2(29.0, 11.0), k2 = vec2(-13.0, 41.0), k3 = vec2(53.0, -31.0);
        sl += (normalize(k1) * cos(dot(wp.xz, k1) * KW + uTime * 0.55) * 0.036 + normalize(k2) * cos(dot(wp.xz, k2) * KW - uTime * 0.71) * 0.027 + normalize(k3) * cos(dot(wp.xz, k3) * KW + uTime * 0.93) * 0.018) * o; }
      vec3 N = normalize(vec3(sl.x, 1.0, sl.y));
      float far = smoothstep(30.0, 900.0, dist), nv = max(dot(N, V), 0.0);
      float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0) / (1.0 + (0.45 + 1.5 * far) * calm);

      // mirror: the reflection image, pushed around by the ripples and smeared downwards like real water
      vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.02; vec3 refl;
      if (uReflOn > 0.5) {
        vec2 uv = vRefl.xy / vRefl.w, k = vec2(0.34, 0.85) * clamp(26.0 / (dist + 12.0), 0.035, 1.0); uv += sl * k * vec2(1.0, 1.0);
        float st = (0.006 + 0.030 * calm) * mix(0.55, 1.0, far), lod = 0.4 + 2.0 * calm * smoothstep(0.0, 500.0, dist); refl = vec3(0.0); float wt = 0.0;
        for (int i = 0; i < 5; i++) { float q = float(i) / 4.0, w = 1.0 - 0.62 * q; vec2 u2 = uv - vec2((c.x + d4.x) * 0.010 * q * calm, st * q * q * 1.8); refl += textureLod(uRefl, clamp(u2, 0.002, 0.998), lod).rgb * w; wt += w; }
        refl = min(refl / wt, vec3(9.0));
      } else refl = skyRefl(R);

      vec2 vis = sunVis(vec3(wp.x, wp.y + 0.2, wp.z), vec3(0.0, 1.0, 0.0));
      // sun glitter: GGX on the ripples; sharp sparkles near, a wider path far away. The magenta sun adds its own
      float al = mix(0.035, 0.17, far) * mix(0.6, 1.0, calm); vec3 H = normalize(uSun1Dir + V), H2 = normalize(uSun2Dir + V);
      float sp = min(ggx(max(dot(N, H), 0.0), al), 90.0) * (0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0));
      float spark = mix(smoothstep(0.35, 0.95, hi.b + (c.x + d4.y) * 0.35) * 2.2, 1.0, smoothstep(60.0, 420.0, dist));
      vec3 glit = uSunCol * vis.x * min(sp * spark * 0.55, 7.0) + uSun2Col * vis.y * min(ggx(max(dot(N, H2), 0.0), al * 1.2), 30.0) * 0.09;

      // body: light scattered back out of the water, brighter through the crests toward the sun
      float crest = clamp(0.5 + dot(sl, normalize(uSun1Dir.xz)) * 3.0, 0.0, 1.0), thru = pow(max(dot(-V.xz, normalize(uSun1Dir.xz)), 0.0), 2.0);
      vec3 body = mix(uShallow, uDeep, 1.0 - exp(-depth * 0.24)) * (uWaterSky + uWaterSun * vis.x * (1.0 + crest * (0.78 + 2.4 * thru))) + uShallow * pointLights(wp, N) * 0.5;
      float bodyA = (1.0 - exp(-depth * 0.42)) * 0.97;

      // foam: a torn lace on the shore, two slow lines rolling in, sparse whitecaps on the open sea
      float n1 = texture(uWaves, rotI(wp.xz, 73.0, 31.0) + uTime * 0.004).a, n2 = texture(uWaves, rotI(wp.xz, 233.0, -97.0) - uTime * 0.009).a, wide = texture(uMacro, rotI(wp.xz, 9.0, 4.0)).g;
      float lace = mix(0.35, 1.0, open) * smoothstep(0.34, 0.06, depth * 0.9 + (0.5 - n1) * 0.9 + (0.5 - n2) * 0.8) * 0.9;
      float ph = depth * 0.80 - uTime * 0.14 + n1 * 1.2, roll = pow(0.5 + 0.5 * sin(ph * 6.28318), 14.0) * smoothstep(1.9, 0.4, depth) * smoothstep(0.50, 0.72, n2 + n1 * 0.25) * 0.65 * mix(0.2, 1.0, open);
      float cap = smoothstep(0.70, 0.86, texture(uWaves, rotI(wp.xz, 23.0, -11.0) + uTime * vec2(0.010, 0.013)).b + (n2 - 0.5) * 0.45) * smoothstep(0.52, 0.66, wide) * open * smoothstep(0.35, 0.65, n2);
      // the fighter's wake: two spreading arms and a churned middle along its last two seconds over the water (xy = place, z = age, w = strength)
      float wake = 0.0;
      if (uWakeN > 1) for (int i = 0; i < 27; i++) {
        if (i + 1 >= uWakeN) break; vec4 A = uWake[i], B = uWake[i + 1]; if (A.w <= 0.0 || B.w <= 0.0) continue; vec2 ab = B.xy - A.xy, ap = wp.xz - A.xy; float h = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0), dw = length(ap - ab * h), age = mix(A.z, B.z, h), wd2 = 0.7 + age * 5.5, life = max(0.0, 1.0 - age / 2.1) * mix(A.w, B.w, h);
        wake = max(wake, life * (exp(-pow((dw - wd2) / (0.22 * wd2 + 0.12), 2.0)) + 0.75 * exp(-pow(dw / (0.45 + age * 1.3), 2.0))));
      }
      wake = clamp(wake * 1.7, 0.0, 1.0) * (0.45 + 0.75 * smoothstep(0.35, 0.62, n2 * 0.6 + n1 * 0.5));
      float foam = clamp((max(lace, roll) * smoothstep(0.0, 0.05, depth) + cap * 0.75) * (1.0 - 0.75 * smoothstep(250.0, 900.0, dist)) + wake, 0.0, 1.0);
      vec3 fc = (uSunCol * max(uSun1Dir.y, 0.15) * 0.66 * vis.x + uAmbUp + pointLights(wp, N)) * 0.80;

      float edge = smoothstep(0.0, 0.10, depth);
      float alpha = 1.0 - (1.0 - F) * (1.0 - bodyA); vec3 col = refl * F + body * bodyA * (1.0 - F) + glit;
      col = mix(col, fc, foam * 0.85); alpha = mix(alpha, 1.0, foam * 0.85); col *= edge; alpha = clamp(alpha * edge, 0.0, 1.0);
      if (alpha < 0.003) discard;
      gl_FragColor = vec4(applyAtmosphereFog(col / alpha, wp) * alpha, alpha);
    }`;

  SF.waterMaterial = function () {
    const T = SF.gfx.tex, L = SF.gfx.look || SF.PLANET_LOOK.EARTH, v = (a) => ({ value: new THREE.Vector3().fromArray(a) });
    if (waterMat) return setLook(waterMat, L);
    return waterMat = new THREE.ShaderMaterial({
      uniforms: SF.gfx.sharedUniforms({ uCellTex: { value: SF.gfx.fields.cellTex }, uWaves: { value: T.waves }, uMacro: { value: T.macro },
        uRefl: { value: null }, uReflOn: { value: 0 }, uWake: { value: new Float32Array(28 * 4) }, uWakeN: { value: 0 }, uReflMat: { value: new THREE.Matrix4() }, uDeep: v(L.water), uShallow: v(L.shallow) }),
      vertexShader: WATER_VS,
      fragmentShader: SF.gfx.GLSL_COMMON + SF.GLSL_CELL + GLSL_K + WATER_FS,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
  };
})(window);
