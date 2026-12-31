// sf_gfx.js — the look, put together: shared uniforms, planet grounds, quality presets, object shadow cascades, the planar
// water mirror and the order of the passes. The parts:
//   sf_sky.js     one row per world: sun, sky, haze, clouds, grade; the shade gathered from that sky; the dome
//   sf_light.js   how a surface is lit, the list of small lights and its grid (read its head to add a light)
//   sf_fields.js  exact shadows of the land, shores, sky visibility      sf_model_shader.js  the material of all models
//   sf_post.js    haze, occlusion, bloom, tone curve, grade; SF.gfx.lum, the brightness of the picture
// All of it is invented (not in the original game). The structure (pass order, texel-snapped light camera, model attributes
// aColor / aMat) comes from antigravity/src/shaders.js and main.js; the shading is new.
// Units: 1 scene unit = 1 height step (SF.CELL = 8), floor at Y = 0, water drawn at SF.WATER_Y.
// Look code only reads the simulation and never draws from SF.rng (CONTRACTS C23).
(function (root) {
  'use strict';
  const SF = root.SF;
  SF.SHADOWS = { NEAR_HALF: 46, FAR_HALF: 430, DEPTH_HALF: 900, ULTRA: [46, 190, 800], ULTRA_DEPTH: 1500 };

  // ---- ground per planet (phase 1b, T-035): the planet's own materials come from sf_matgen.js PLANET_MATS; these
  // are the shader's tints (grass, soil, rock: multipliers; mono: toward grey), woodland (lush: bushes, tufts, dark
  // woods), the water, the strata of carved walls (beds), the dry / lush shift (dry0 -> dry1) and scatter rocks (stone).
  // invented look, guided by each planet's original ground tiles and palette (looked at as a reference only, never copied).
  const ground = (o) => Object.assign({}, GROUND, o);
  const GROUND = {
    grass: [1, 1, 1], soil: [1, 1, 1], rock: [1, 1, 1], water: [0.0035, 0.024, 0.046], shallow: [0.028, 0.205, 0.215], lush: 1, mono: 0,
    bed0: [0.30, 0.205, 0.145], bed1: [0.60, 0.455, 0.325], bed2: [0.44, 0.215, 0.145], bed3: [0.43, 0.405, 0.38],
    dry0: [0.82, 0.98, 0.70], dry1: [1.30, 1.10, 0.74], stone: [1, 1, 1], sky: 'Earth', bounce: [0.085, 0.080, 0.050], gain: 1,      // bounce: mean colour of the land, the light it throws back up; gain: exposure over this ground (snow is bright)
    rockAt: 0, glint: 0,          // look 3: extra slope before cliffs show (snow lies steeper than grass); sun sparkle on the ground
    // look 3, second pass: the colours of a fresh dig from cool to hot and the light it throws (Earth: lava), gloss
    // spread with distance, glowing pad markings (neon, linear colour; 0 = paint), lamps on the deck plates
    hot0: [0.75, 0.030, 0.0], hot1: [4.6, 0.72, 0.035], hot2: [9.5, 3.9, 0.55], lava: [1.0, 0.24, 0.035], farRough: 0, neon: [0, 0, 0], deckLit: 0,
  };
  SF.PLANET_GROUND = {
    EARTH: GROUND, EARTH2: ground({ sky: 'Earth2' }),
    WARRIOR: ground({ rock: [0.92, 0.97, 0.92], lush: 0.85, water: [0.0035, 0.040, 0.078], shallow: [0.030, 0.270, 0.265], sky: 'Warrior', bounce: [0.10, 0.11, 0.06],
      bed0: [0.26, 0.27, 0.24], bed1: [0.48, 0.47, 0.42], bed2: [0.36, 0.30, 0.22], bed3: [0.40, 0.42, 0.40], dry0: [0.85, 1.0, 0.80], dry1: [1.15, 1.05, 0.80], stone: [0.95, 1.0, 0.95] }),
    CHEMICAL: ground({ lush: 0, map: [[92, 86, 76], [176, 166, 148]], water: [0.020, 0.050, 0.005], shallow: [0.200, 0.280, 0.030], sky: 'Chem', bounce: [0.15, 0.13, 0.08],
      bed0: [0.21, 0.22, 0.25], bed1: [0.62, 0.50, 0.15], bed2: [0.36, 0.07, 0.05], bed3: [0.50, 0.52, 0.52], dry0: [0.84, 0.92, 1.02], dry1: [1.20, 1.06, 0.70], stone: [0.85, 0.85, 0.82],
      hot0: [0.45, 0.10, 0.0], hot1: [3.2, 2.3, 0.05], hot2: [7.5, 8.8, 1.3], lava: [0.80, 0.62, 0.05], farRough: 0.05 }),      // look 3, pass 2: sulphur and slate fields, ochre beds; a dig burns acid yellow
    DEATH: ground({ lush: 0, map: [[58, 60, 68], [150, 152, 166]], water: [0.002, 0.004, 0.010], shallow: [0.02, 0.05, 0.08], sky: 'Death', bounce: [0.052, 0.055, 0.065],
      bed0: [0.14, 0.14, 0.16], bed1: [0.36, 0.37, 0.40], bed2: [0.25, 0.20, 0.16], bed3: [0.45, 0.46, 0.50], dry0: [0.90, 0.94, 1.04], dry1: [1.08, 1.04, 1.0], stone: [0.70, 0.72, 0.80],
      hot0: [0.8, 0.05, 0.0], hot1: [4.8, 1.0, 0.1], hot2: [9.5, 6.2, 2.6], farRough: 0.08, neon: [0.22, 1.0, 1.3], deckLit: 1 }),      // look 3, pass 2: lamps on the deck, light strips for markings; a dig is white-hot metal
    ICE: ground({ lush: 0, map: [[140, 158, 182], [232, 238, 248]], water: [0.010, 0.040, 0.070], shallow: [0.080, 0.300, 0.380], sky: 'Ice', bounce: [0.62, 0.68, 0.76], gain: 0.86, rockAt: 0.15, glint: 1,
      hot0: [0.02, 0.10, 0.55], hot1: [0.35, 1.9, 4.2], hot2: [5.5, 8.5, 9.5], lava: [0.25, 0.60, 1.0],      // a dig in the ice glows blue-white, not lava orange
      bed0: [0.30, 0.44, 0.56], bed1: [0.66, 0.72, 0.78], bed2: [0.44, 0.58, 0.68], bed3: [0.40, 0.43, 0.48], dry0: [0.93, 0.95, 0.98], dry1: [0.98, 0.98, 1.0], stone: [1.0, 1.08, 1.2] }),
    PLASTIC: ground({ lush: 0, map: [[18, 62, 30], [104, 140, 104]], sky: 'Plastic', skyAs: { Death: 'Plastic' }, bounce: [0.05, 0.10, 0.05], glint: 0.35,
      hot0: [0.0, 0.35, 0.10], hot1: [0.4, 3.6, 0.9], hot2: [5.0, 9.5, 5.0], lava: [0.15, 1.0, 0.35], farRough: 0.22, neon: [0.18, 0.9, 0.32],      // pass 2: molten green, a wide sheen on far hills, green light strips
      bed0: [0.02, 0.10, 0.05], bed1: [0.22, 0.06, 0.04], bed2: [0.06, 0.26, 0.08], bed3: [0.02, 0.02, 0.02], dry0: [0.72, 0.95, 1.18], dry1: [1.30, 1.08, 0.72], stone: [0.5, 0.65, 0.55] }),      // look 3: teal to olive fields over the world, a glitter on the gloss
  };
  SF.PLANET_GROUND.SPACE = SF.PLANET_GROUND.DEATH;

  // the look of a map: its planet's ground under the sky its mission names (SF.SKY_LOOK, sf_sky.js). PLANET_LOOK: the
  // merged object under the planet's usual sky (scatter and terrain use it)
  SF.lookFor = function (graphics, skyName) {
    const G = SF.PLANET_GROUND[graphics] || GROUND, own = (G.skyAs && G.skyAs[skyName]) || skyName, name = SF.SKY_LOOK[own] ? own : G.sky;
    return Object.assign({}, SF.SKY_LOOK[name] || SF.SKY_LOOK.Earth, G, { sky: name, graphics: graphics || 'EARTH', air: SF.AIR_LOOK[name] || null });
  };
  SF.PLANET_LOOK = {};
  for (const g in SF.PLANET_GROUND) SF.PLANET_LOOK[g] = SF.lookFor(g, null);
  // the sky of the mission a map is flown with (SF.missionFor's mission: the first that uses the map)
  SF.skyFor = function (mapName) {
    const D = root.SF_MISSIONS, ids = D && D.byMap && D.byMap[mapName], m = ids && D.missions.find((x) => x.id === ids[0]);
    return m && m.sky && SF.SKY_LOOK[m.sky] ? m.sky : null;
  };

  // ---- presets: key O and the H drawer. Budgets and costs in docs/ART_DIRECTION.md ----
  // level fields of the run "everything finer" (0 low, 1 high, 2 ultra): light (bounce, soft shadows, lights), air (volume clouds, shafts, weather),
  // ground, water, fire (volume explosions), models (detail of the models), taa (accumulation over time). Each module reads its own
  const PRESETS = {
    low: { id: 'low', dpr: 1, msaa: 0, shadow: [0, 2048], reflect: 0, ao: 0, haze: 0, scatter: 0.35, detail: 0, patch: 0, blur: 0, cloudW: 2048,
      light: 0, air: 0, ground: 0, water: 0, fire: 0, models: 0, taa: 0 },
    high: { id: 'high', dpr: 2, msaa: 4, shadow: [2048, 4096], reflect: 0.5, ao: 1, haze: 16, scatter: 1, detail: 1, patch: 1, blur: 8, cloudW: 4096,
      light: 1, air: 1, ground: 1, water: 1, fire: 1, models: 1, taa: 0 },
    ultra: { id: 'ultra', dpr: 2, msaa: 4, shadow: [4096, 4096, 4096], reflect: 1, ao: 2, haze: 64, scatter: 1.7, detail: 2, patch: 0.5, blur: 14, cloudW: 4096,
      light: 2, air: 2, ground: 2, water: 2, fire: 2, models: 2, taa: 1 },
  };
  const gfx = SF.gfx = { presets: PRESETS, quality: PRESETS.high, ease: { scale: 1, clouds: 1, shadow: 1, plants: 1, haze: 1, ao: 1, blur: 1, mirror: 1, msaa: 1 } };      // ease: what the ladder has taken away for now (sf_ladder.js)
  const V3 = (a) => new THREE.Vector3().fromArray(a);

  // ---- shared uniforms: one object per uniform, referenced by every material, updated once per frame ----
  const EARTH = SF.SKY_LOOK.Earth, MAX_L = SF.LIGHTS.TOP;
  const U = gfx.U = {
    uSun1Dir: { value: V3(SF.ATMOS.SUN1_DIR).normalize() }, uSun2Dir: { value: V3(SF.ATMOS.SUN2_DIR).normalize() },
    uSunCol: { value: V3(EARTH.sun1) }, uSun2Col: { value: V3(EARTH.sun2) },
    uSkyZ: { value: V3(EARTH.zenith) }, uSkyM: { value: V3(EARTH.mid) }, uSkyL: { value: V3(EARTH.low) },
    uSkyH: { value: V3(EARTH.horizon) }, uSkyS: { value: V3(EARTH.horizonSun) }, uSkyG: { value: V3(EARTH.glow) }, uCloudCol: { value: V3(EARTH.cloud) },
    uSH: { value: new Float32Array(27) }, uSE: { value: new Float32Array(27) }, uAmbUp: { value: V3([0.3, 0.3, 0.4]) }, uAmbDn: { value: V3([0.2, 0.2, 0.2]) }, uWaterSky: { value: V3([0.3, 0.3, 0.3]) }, uWaterSun: { value: V3([0.45, 0.45, 0.45]) }, uLandCol: { value: V3([0.1, 0.1, 0.08]) }, uRainbow: { value: new THREE.Vector2() }, uAurora: { value: 0 }, uSeaCol: { value: V3([0.02, 0.05, 0.08]) },
    uHaze: { value: SF.ATMOS.HAZE_DENSITY }, uHazeH: { value: EARTH.hazeH }, uFogFar: { value: SF.ATMOS.FOG_FAR }, uFogOn: { value: 1 },
    uSlab: { value: new THREE.Vector4(28, 40, 0, 0) }, uSlabCol: { value: V3([0, 0, 0]) }, uSlabSun: { value: V3([0, 0, 0]) },      // space: its dust (sf_sky.js), w 1 = we are there
    uTime: { value: 0 }, uDetail: { value: 1 }, uOne: { value: 1 },
    uStars: { value: 1 }, uStarLow: { value: 0 }, uCloudAmt: { value: 1 }, uBank: { value: new THREE.Vector4(0, 0.2, 0, 0) }, uBankTex: { value: null }, uSun2On: { value: 1 }, uDisc1: { value: V3(EARTH.disc1) }, uDisc2: { value: V3(EARTH.disc2) }, uDisc: { value: new THREE.Vector4(0.04, 1, 0, 1) }, uSunFace: { value: 0 },
    uMoon: { value: new THREE.Vector4(0, 0, 0, 0) }, uMoonCol: { value: V3([0, 0, 0]) },
    uShadowVP0: { value: new THREE.Matrix4() }, uShadowVP1: { value: new THREE.Matrix4() },
    uShadowVP2: { value: new THREE.Matrix4() }, uShadowMap: { value: null }, uShadowBlk: { value: null }, uShadowTexel: { value: new THREE.Vector4(1 / 2048, 1 / 4096, 1, 1) },
    uShadowR0: { value: new THREE.Vector4() }, uShadowR1: { value: new THREE.Vector4() }, uShadowR2: { value: new THREE.Vector4() }, uShadowE: { value: new THREE.Vector4(46, 190, 800, 0) }, uSunX: { value: V3([1, 0, 0]) }, uSunY: { value: V3([0, 1, 0]) }, uSunSoft: { value: 0.03 },
    uShadowsEnabled: { value: 1 },
    uLightTex: { value: null }, uShoreTex: { value: null }, uDynTex: { value: null }, uSkyTex: { value: null }, uLavaCol: { value: V3(GROUND.lava) },
    uLightCount: { value: 0 }, uLightsPosRad: { value: new Float32Array(MAX_L * 4) }, uLightsColor: { value: new Float32Array(MAX_L * 4) },
  };
  gfx.MAX_LIGHTS = MAX_L; gfx.lights = new SF.Lights(U);
  gfx.sharedUniforms = function (extra) { return Object.assign({}, U, extra || {}); };
  gfx.GLSL_SKY = SF.GLSL_SKY; gfx.GLSL_COMMON = '#define SF_FARLAND\n' + SF.GLSL_SKY + SF.GLSL_LIGHT + SF.GLSL_FARLAND;

  // ---- what each quality compiles: every ShaderMaterial whose text names SF_TIER gets it as a define (0 low, 1 high, 2 ultra),
  // whoever made it and whenever; after a change of quality it is compiled again on its next use
  const names = (m) => (m._tiered === undefined ? (m._tiered = m.isShaderMaterial && (m.fragmentShader.indexOf('SF_TIER') >= 0 || m.vertexShader.indexOf('SF_TIER') >= 0)) : m._tiered);
  gfx.setTier = function (m) { const t = gfx.quality.light; if (m && names(m) && m.defines.SF_TIER !== t) { m.defines.SF_TIER = t; m.needsUpdate = true; } return m; };

  // ---- sky: fullscreen triangle at the far plane; clouds are baked into a panorama (u = azimuth, v = sqrt(dir.y)). It is drawn after everything solid and tested against its depth, on every level:
  // half of a picture is land, and nobody has to pay for the sky behind it
  const SKY_VS = /* glsl */`varying vec2 vNdc; void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }`;
  const FS_VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

  // what changes over the world from frame to frame (uDynTex, sf_light.js): light of fresh lava, shade of the clouds: two scales
  // that slide over each other, soft edges, as much as the sky has cloud
  const DYN_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uGlow; uniform highp sampler3D uCloudLight; uniform vec4 uCloudVol, uCloudK; uniform vec3 uSun1Dir; uniform float uShade;
    void main() {
      float b = 1.0;
      if (uCloudVol.y > 0.0) {      // from here toward the sun to the base of the clouds: how much gets through there
        vec2 p = vec2(0.5 - vUv.x * 256.0, vUv.y * 256.0 - 0.5) * 8.0 + uSun1Dir.xz * (uCloudVol.x / max(uSun1Dir.y, 0.06));
        b = 1.0 - uShade * (1.0 - pow(textureLod(uCloudLight, vec3((p - uCloudVol.zw) / 2048.0, 0.03), 0.0).r, 60.0 * uCloudK.x * 0.45));
      }
      vec3 g = texture(uGlow, vUv).rgb; gl_FragColor = vec4(g.rg, b, g.b);
    }`;


  // ---- model material: sf_model_shader.js (gfx.modelMaterial, gfx.buildModel)
  // ---------------------------------------------------------------------------------------------------------
  // Object shadows: orthographic cascades along sun 1 (near: crisp, around the ship; far: the base; ULTRA has three), each
  // snapped to whole shadow texels so nothing shimmers (from antigravity/src/main.js _updateLightSpaceMatrix), side by side in
  // one depth picture. Casters are objects with layer 1 (SF.gfx.castShadow); the terrain's own shadows come from SF.Fields.
  const BLK_FS = /* glsl */`uniform highp sampler2D uD; void main() { ivec2 c = ivec2(gl_FragCoord.xy) * 4; float z = 1.0; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) z = min(z, texelFetch(uD, c + ivec2(x, y), 0).r); gl_FragColor = vec4(z, 0.0, 0.0, 1.0); }`;
  class Shadows {
    constructor() {
      this.enabled = true; this.rt = this.blk = null; this.old = false; this.skip = false;      // old: the far cascade holds a picture that may be used again, skip: this frame does so
      this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2); this.cam.layers.set(1); this.view = new THREE.Matrix4(); this.aim();
      this.depthMat = new THREE.MeshDepthMaterial(); this.depthMat.colorWrite = false;          // handles instancing; nobody looks at a colour: depth alone
      this.depthMat.polygonOffset = true; this.depthMat.polygonOffsetFactor = 1.6; this.depthMat.polygonOffsetUnits = 2.5; gfx.early(this.depthMat); gfx.early(this.depthMat, { inst: true });
      this.proj = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()]; this._v = new THREE.Vector3(); this.R = [U.uShadowR0, U.uShadowR1, U.uShadowR2]; this.VP = [U.uShadowVP0, U.uShadowVP1, U.uShadowVP2];
      this.mBlk = new THREE.ShaderMaterial({ uniforms: { uD: { value: null } }, vertexShader: FS_VS, fragmentShader: BLK_FS, depthTest: false, depthWrite: false });
    }
    // look along the world's own sun (gfx.setLook: every world has another height)
    aim() { this.old = false; const sun = U.uSun1Dir.value, cam = this.cam; cam.position.set(sun.x * 800, sun.y * 800, sun.z * 800); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true); this.view.copy(cam.matrixWorldInverse); U.uSunX.value.setFromMatrixColumn(cam.matrixWorld, 0); U.uSunY.value.setFromMatrixColumn(cam.matrixWorld, 1); }
    // sizes of the cascades in texels, near to far (0: there is none). LOW: sixteen bits, half the traffic; and an iPhone before the 15 Pro smooths no finer ones
    setSizes(sizes) {
      this.old = false;
      if (this.rt) { this.rt.depthTexture.dispose(); this.rt.dispose(); } if (this.blk) { this.blk.dispose(); this.blk = null; }
      const w = sizes.reduce((a, b) => a + b, 0), h = Math.max(...sizes), deep = this.deep = sizes.length > 2; let x = 0;
      const rt = this.rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, format: THREE.RedFormat }), dt = rt.depthTexture = new THREE.DepthTexture(w, h);
      dt.format = THREE.DepthFormat; dt.type = gfx.quality.light ? THREE.UnsignedIntType : THREE.UnsignedShortType; dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter; U.uShadowMap.value = dt;
      this.at = sizes.map((s) => { const q = [x, 0, s, s]; x += s; return q; }); this.at.forEach((q, i) => this.R[i].value.set(q[0] / w, 0, q[2] / w, q[3] / h)); this.sizes = sizes;
      if (deep) { this.blk = new THREE.WebGLRenderTarget(w / 4, h / 4, { depthBuffer: false, format: THREE.RedFormat, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); U.uShadowBlk.value = this.blk.texture; }
      // clear it now: a depth texture that was never a target is not a shadow texture yet, and drawing with it fails
      const r = gfx.renderer, prev = r.getRenderTarget(); r.setRenderTarget(rt); r.clear(true, true, false); r.setRenderTarget(prev);
      this.half = deep ? SF.SHADOWS.ULTRA : [SF.SHADOWS.NEAR_HALF, SF.SHADOWS.FAR_HALF]; this.depth = [260, deep ? SF.SHADOWS.ULTRA_DEPTH : SF.SHADOWS.DEPTH_HALF];
      U.uShadowTexel.value.set(1.1 / (sizes[0] || 16), deep ? 2 * this.depth[1] : 1.1 / sizes[1], sizes[0] ? 1 : 0, 1);
    }
    // rest: HIGH draws the far cascade every second frame only: there a shadow that is a sixtieth of a second old is nothing one sees
    update(fx, fy, fz, rest) {
      this.skip = !!rest && this.old && this.sizes.length === 2 && this.sizes[0] > 0;
      const close = this.close ? 0.05 : 1, E4 = U.uShadowE.value; U.uShadowTexel.value.w = this.close ? 0.07 : 1;      // close: the cockpit's own shadows (2.3 units around the eye)
      for (let i = 0; i < this.sizes.length; i++) {
        if (i && this.skip) break;
        const E = this.half[i] * (i ? 1 : close), texel = 2 * E / (this.sizes[i] || 16), v = this._v.set(fx, i && !U.uSlab.value.w ? 35 : fy, fz).applyMatrix4(this.view), c = this.cam;
        const x = Math.floor(v.x / texel) * texel, y = Math.floor(v.y / texel) * texel, D = this.depth[i ? 1 : 0]; E4.setComponent(i, E);
        c.left = x - E; c.right = x + E; c.bottom = y - E; c.top = y + E; c.near = -v.z - D; c.far = -v.z + D;
        c.updateProjectionMatrix();
        this.proj[i].copy(c.projectionMatrix); this.VP[i].value.multiplyMatrices(c.projectionMatrix, this.view);
      }
    }
    render(renderer, scene) {
      U.uShadowsEnabled.value = this.enabled ? 1 : 0;
      if (!this.enabled) { this.old = false; return; }
      const po = scene.overrideMaterial, pb = scene.background, ac = renderer.autoClear, rt = this.rt;
      scene.overrideMaterial = this.depthMat; scene.background = null; rt.scissorTest = this.skip; if (this.skip) rt.scissor.set(...this.at[0]); renderer.setRenderTarget(rt); renderer.clear(false, true, false); renderer.autoClear = false;
      for (let i = 0; i < this.sizes.length; i++) {
        if (!this.sizes[i] || (i && this.skip)) continue;
        this.cam.projectionMatrix.copy(this.proj[i]); this.cam.projectionMatrixInverse.copy(this.proj[i]).invert(); rt.viewport.set(...this.at[i]); renderer.setRenderTarget(rt); renderer.render(scene, this.cam);
      }
      scene.overrideMaterial = po; scene.background = pb; renderer.autoClear = ac; rt.scissorTest = false; this.old = true;
      if (this.blk) {                                    // the nearest depths: read the depth picture for once without its comparison
        const gl = renderer.getContext(), st = renderer.state, t = renderer.properties.get(rt.depthTexture).__webglTexture, G = gl.TEXTURE_2D, set = (m, f) => { st.activeTexture(gl.TEXTURE0); st.bindTexture(G, t); gl.texParameteri(G, gl.TEXTURE_COMPARE_MODE, m); gl.texParameteri(G, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(G, gl.TEXTURE_MAG_FILTER, f); };
        set(gl.NONE, gl.NEAREST); this.mBlk.uniforms.uD.value = rt.depthTexture; gfx.post.pass(renderer, this.mBlk, this.blk); set(gl.COMPARE_REF_TO_TEXTURE, gl.LINEAR);
      }
      renderer.setRenderTarget(null);
    }
  }
  gfx.castShadow = function (obj) { obj.traverse((o) => o.layers.enable(1)); return obj; };

  // ---------------------------------------------------------------------------------------------------------
  // Planar water reflection: the scene from the camera mirrored in the water plane (three's Reflector recipe: a
  // proper virtual camera + oblique near plane), so the real sky, terrain, buildings and fires are in the water.
  class Reflection {
    constructor() {
      this.cam = new THREE.PerspectiveCamera(); this.rt = null; this.cam.layers.enable(2);      // layer 2: the player's hull, mirrored even in the cockpit view
      this.matrix = new THREE.Matrix4(); this.on = false; this.rendering = false; this.old = false; this.skim = false;      // old: there is a picture that may be used once more; skim: too fast and too low for that, what stands on the shore would shake
      this._n = new THREE.Vector3(0, 1, 0); this._p = new THREE.Vector3(); this._t = new THREE.Vector3(); this._u = new THREE.Vector3();
      this._half = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1); this._flat = new THREE.Matrix4(); this._pl = new THREE.Plane(); this._c4 = new THREE.Vector4(); this._q = new THREE.Vector4();
    }
    resize(w, h) {
      this.old = false; if (this.rt) this.rt.dispose();
      this.rt = new THREE.WebGLRenderTarget(Math.max(4, w), Math.max(4, h), { type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    }
    // the frame that uses the last picture once more reads it as if it had been taken from where the camera is now: hills, sky, clouds and the own ship then stand still
    again(camera) { const c = this.cam, p = camera.position; c.position.set(p.x, 2 * SF.WATER_Y - p.y, p.z); c.updateMatrixWorld(); this.matrix.copy(this._half).multiply(this._flat).multiply(c.matrixWorldInverse); }
    // wide: how much more than the picture it shows (HIGH uses one mirror picture for two frames: the edge must hold while the view turns)
    render(renderer, scene, fxScene, camera, wide) {
      const Y = SF.WATER_Y, c = this.cam, p = camera.position;
      this._u.set(0, 1, 0).transformDirection(camera.matrixWorld); camera.getWorldDirection(this._t);
      c.position.set(p.x, 2 * Y - p.y, p.z);
      c.up.set(this._u.x, -this._u.y, this._u.z);
      this._t.y = -this._t.y; c.lookAt(this._p.copy(c.position).add(this._t));
      c.far = camera.far; c.near = camera.near; c.projectionMatrix.copy(camera.projectionMatrix); if (wide) { c.projectionMatrix.elements[0] /= wide; c.projectionMatrix.elements[5] /= wide; }
      c.updateMatrixWorld();
      this._flat.copy(c.projectionMatrix); this.matrix.copy(this._half).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
      // oblique near plane at the water (Lengyel)
      const pl = this._pl.setFromNormalAndCoplanarPoint(this._n, this._p.set(0, Y - 0.12, 0)).applyMatrix4(c.matrixWorldInverse), k = this._c4.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
      const m = c.projectionMatrix, e = m.elements, q = this._q;
      q.x = (Math.sign(k.x) + e[8]) / e[0]; q.y = (Math.sign(k.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14];
      k.multiplyScalar(2 / k.dot(q)); e[2] = k.x; e[6] = k.y; e[10] = k.z + 1; e[14] = k.w;
      c.projectionMatrixInverse.copy(m).invert();
      const prev = renderer.getRenderTarget(), ac = renderer.autoClear;
      this.rendering = true; const pk = U.uPrevK.value.z; U.uPrevK.value.z = 0;      // the mirror's camera has no last picture
      renderer.setRenderTarget(this.rt); renderer.render(scene, c);
      if (fxScene) { renderer.autoClear = false; gfx.fxSoft.value = 0; renderer.render(fxScene, c); gfx.fxSoft.value = 1; renderer.autoClear = ac; }
      this.rendering = false; U.uPrevK.value.z = pk;
      renderer.setRenderTarget(prev);
    }
  }
  // soft particles read these (sf_fx.js); sf_post.js fills them
  gfx.fxDepth = { value: null }; gfx.fxInvProj = { value: new THREE.Matrix4() }; gfx.fxRes = { value: new THREE.Vector2() }; gfx.fxSoft = { value: 1 }; gfx.fxScene3 = { value: null };

  // ---------------------------------------------------------------------------------------------------------
  // three.js keeps back a single number the card has already, but lists of numbers (the lamps, the nine of the shade, the moving parts of the models: 900 numbers)
  // it sends for every material of every pass, 60 to 90 lists a picture. Here a list goes only when it is another one than this shader program had last (0.2 to 0.3 ms a picture)
  gfx.leanLists = function (renderer) {
    const L = renderer.info.programs; if (!L || L === gfx._lean) return; gfx._lean = L; const tmp = new Float32Array(1024);
    const lean = (u) => {
      const send = u.setValue; let was = null, n = 0, big = null, at = -1; if (!(u.size > 1) || typeof send !== 'function') return;
      u.setValue = function (gl, v, t) {
        if (v === big && at === gfx.turn) return; const a = v && v[0]; let k = 0, f = v; if (v && v.length > 256) { big = v; at = gfx.turn; }      // (a long table is looked through once a picture)
        if (typeof a === 'number') { k = v.length; if (k > 1024) return send.call(u, gl, v, t); if (!(v instanceof Float32Array)) { for (let i = 0; i < k; i++) tmp[i] = v[i]; f = tmp; } }
        else if (a && a.toArray && !a.isTexture && !a.isMatrix4 && !a.isMatrix3) { for (const x of v) { x.toArray(tmp, k); k += a.isVector4 ? 4 : a.isVector2 ? 2 : 3; } f = tmp; } else return send.call(u, gl, v, t);
        if (was && n === k) { let i = 0; while (i < k && f[i] === was[i]) i++; if (i === k) return; } else was = new Float32Array(k);
        for (let i = 0; i < k; i++) was[i] = f[i]; n = k; send.call(u, gl, v, t);
      };
    }, wrap = (p) => { const get = p.getUniforms; if (get) p.getUniforms = function () { const q = get.call(p); if (q && !q._lean) { q._lean = true; for (const u of q.seq || []) lean(u); } return q; }; };
    L.forEach(wrap); L.push = function (...p) { p.forEach(wrap); return Array.prototype.push.apply(this, p); };
  };
  // a target that was painted once and is only looked at from now on: its samples and its depth go (the plants' far pictures alone held 200 MB)
  gfx.onlyPicture = function (rt) {
    const r = gfx.renderer, gl = r && r.getContext(), p = r && r.properties && r.properties.get(rt); if (!p || !gl) return;
    for (const b of [].concat(p.__webglColorRenderbuffer || [], p.__webglDepthRenderbuffer || [], p.__webglDepthbuffer || [])) if (b) gl.deleteRenderbuffer(b);
  };
  gfx.init = function (renderer, scene) {
    gfx.renderer = renderer; gfx.scene = scene; gfx.fxScene = new THREE.Scene(); gfx.leanLists(renderer); if (SF.guard) SF.guard.check(renderer);      // (stops here, with a sentence on the page, where nothing can be drawn)
    renderer.info.autoReset = false;                               // F3 counts every pass of a frame
    if (SF.moveLimit) SF.moveLimit(renderer.getContext());
    THREE.ShaderMaterial.prototype.onBeforeRender = function () { gfx.setTier(this); };
    const compile = renderer.compile; renderer.compile = function (s, cam, target) { s.traverse((o) => { if (Array.isArray(o.material)) o.material.forEach(gfx.setTier); else gfx.setTier(o.material); }); return compile.call(renderer, s, cam, target); };
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    gfx.skyMat = new THREE.ShaderMaterial({
      uniforms: gfx.sharedUniforms({ uInvViewProj: { value: new THREE.Matrix4() }, uClouds: { value: null }, uCloudPan: { value: null }, uMirror: { value: 0 }, uSunDisc: { value: 1 }, uSkyPx: { value: 0.001 } }),
      vertexShader: SKY_VS, fragmentShader: '#define SF_FARLAND\n' + gfx.GLSL_SKY + 'uniform sampler2D uShoreTex, uLightTex;\n' + SF.GLSL_FARLAND + SF.DOME_FS, depthTest: true, depthWrite: false,
    });
    gfx.sky = new THREE.Mesh(sg, gfx.skyMat);
    gfx.sky.frustumCulled = false; gfx.sky.renderOrder = 1000;
    gfx._ivp = new THREE.Matrix4();
    gfx.sky.onBeforeRender = (r, s, cam) => {
      const u = gfx.skyMat.uniforms;
      u.uInvViewProj.value.multiplyMatrices(cam.matrixWorld, gfx._ivp.copy(cam.projectionMatrix).invert());
      u.uSunDisc.value = gfx.reflection.rendering ? 0.3 : 1; u.uMirror.value = gfx.reflection.rendering ? 1 : 0;      // the water adds its own sharp glitter
      u.uSkyPx.value = 1.3 / Math.max(200, gfx.post.h || 900); gfx.sky.material.uniformsNeedUpdate = true;      // (space has a dome of its own that shares these)
    };
    scene.add(gfx.sky);
    gfx.tex = SF.textures.create(renderer);
    Object.assign(gfx.tex, SF.matgen.build(renderer, 1024));
    gfx.cloudMat = new THREE.ShaderMaterial({ uniforms: gfx.sharedUniforms({ uTime: { value: 0 } }), vertexShader: FS_VS, fragmentShader: gfx.GLSL_SKY + SF.CLOUD_FS, depthTest: false, depthWrite: false });
    const flat = (fs, u, extra) => new THREE.ShaderMaterial(Object.assign({ uniforms: u, vertexShader: FS_VS, fragmentShader: fs, depthTest: false, depthWrite: false }, extra)), half = { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    gfx.skyTexMat = flat(gfx.GLSL_SKY + SF.SKYTEX_FS, gfx.sharedUniforms({ uClouds: { value: null }, uCloudPan: { value: null }, uLand: { value: new THREE.Vector3() }, uSkyTex: { value: null } })); gfx.skyTex = new THREE.WebGLRenderTarget(2048, 320, half); U.uSkyTex.value = gfx.skyTex.texture;
    gfx.dynMat = flat(DYN_FS, { uGlow: { value: null }, uCloudLight: U.uCloudLight, uCloudVol: U.uCloudVol, uCloudK: U.uCloudK, uSun1Dir: U.uSun1Dir, uShade: { value: 0.8 } }); gfx.dyn = new THREE.WebGLRenderTarget(512, 512, Object.assign({ wrapT: THREE.RepeatWrapping }, half)); U.uDynTex.value = gfx.dyn.texture;
    gfx.shadows = new Shadows(); gfx.reflection = new Reflection(); gfx.post = new SF.Post(); gfx.air = new SF.Air(gfx.post); gfx.skyMat.uniforms.uCloudPan = gfx.skyTexMat.uniforms.uCloudPan = gfx.air.pan; gfx.weather = new SF.Weather();
    gfx.fields = new SF.Fields(renderer);
    gfx.space = SF.SpaceSky ? new SF.SpaceSky(gfx) : null;
    U.uLightTex.value = gfx.fields.light.texture; U.uShoreTex.value = gfx.fields.shore.texture; gfx.dynMat.uniforms.uGlow.value = gfx.fields.glow.texture;
    gfx.usePost = true; gfx._cloudAge = 0;
    gfx.applyQuality(gfx.quality.id);
  };
  // ---- the start. The browser translates shaders on many threads at once, as long as nobody asks for one: whoever draws with it waits, and the rest waits behind
  // him. So everything the first pictures need is handed over first (handOver), and the loading screen looks how far it is (translated). tools/start_line.js
  // What the picture of now does not show goes to the browser while the game runs (SF.shaders in sf_switch.js); in a scripted scene everything goes at once
  // roots: objects to look through for materials no scene shows (the passes); the two scenes come by themselves. What is handed over already costs nothing
  // soon(object): true for things that are not in the picture yet but will be in the first one
  // (nothing is translated yet when this returns: SF.shaders.step hands them over, as many at a time as the browser can work on)
  // gfx.early(material, { inst, fx }): a material whose meshes are only made when somebody sees the first one (inst: instanced, fx: in the scene of glass and
  // fire); a stand-in goes to the browser in its place
  const early = []; gfx.early = (m, o) => { early.push(Object.assign({ m }, o)); return m; };
  gfx.handOver = function (roots, soon) {
    const r = gfx.renderer, S = SF.shaders, Q = gfx.quality, P = gfx.post || {}, A = gfx.air || {}, own = new Set(), seen = new Set([gfx, r, gfx.scene, gfx.fxScene]), list = [], first = [], later = [], t0 = performance.now();
    const sky = !gfx.air || !S.on || gfx.air.level === (Q.air | 0) || S.here(gfx.air.mNoise); if (!sky) seen.add(gfx.air); else if (gfx.air) gfx.air.quality(r);      // (it draws with the noise of the clouds: before that shader is there the sky waits for the next call. It writes the steps of this quality into its shaders: done in the first picture they would all be translated a second time, and waited for)
    for (const s of [gfx.scene, gfx.fxScene]) s.traverse((o) => { for (const m of [].concat(o.material || [])) own.add(m); });
    // passes this quality never draws with
    if (S.on) for (const [used, ...L] of [[Q.ao || Q.haze, P.mAO], [Q.haze, P.mHaze, P.mBlur], [Q.blur, P.mBlurM], [Q.taa, P.taa, A.mOver], [P.lean, P.mQuart, P.mLean, P.mOver], [!P.lean, P.mMerge, P.mComp], [Q.shadow.length > 2, gfx.shadows && gfx.shadows.mBlk]]) if (!used) for (const o of L) if (o) seen.add(o);
    const walk = (o, d) => {
      if (!o || typeof o !== 'object' || seen.has(o)) return; seen.add(o); if (o.isMaterial) { if (o.isShaderMaterial && !own.has(o)) list.push(o); return; }
      if (d > 3 || ArrayBuffer.isView(o) || o.isTexture || o.isBufferGeometry || o.isObject3D || o.isWebGLRenderTarget || o.isCamera || (Array.isArray(o) && o.length > 64) || (root.Node && o instanceof root.Node)) return;
      if (o instanceof Map) { if (o.size <= 64) for (const x of o.values()) walk(x, d + 1); return; } for (const k of Object.keys(o)) if (k !== 'world' && k !== 'game' && k !== 'app') walk(o[k], d + 1);
    };
    for (const k of ['cloudMat', 'skyTexMat', 'dynMat', 'post', 'air', 'fields', 'shadows', 'lights', 'weather', 'space']) walk(gfx[k], 0); for (const o of roots || []) walk(o, 0);
    for (const m of list) first.push([S.like(m), S.dark]);
    for (const s of [gfx.scene, gfx.fxScene]) s.traverse((o) => { if (o.material) (S.shown(o) || (soon && soon(o)) ? first : later).push([o, s]); });
    // (the shadow maps are drawn without any lamp of three.js: translated with them, both were translated again in the first picture)
    for (const e of early) { const o = S.like(e.m, e.inst), map = e.m === gfx.shadows.depthMat; (map || (soon && soon(o)) ? first : later).push([o, map ? S.dark : e.fx ? gfx.fxScene : gfx.scene]); }
    S.plan(first, later); gfx.handMs = performance.now() - t0; return list.length;
  };
  // how far the shaders of the first pictures are, 0..1; 1: all are translated and met. Works on them for so many ms: hands the next ones over and meets the finished ones (the first use of a program
  // asks the card for its names and waits for the answer; all of them in the first picture held the page for 1.6 s). Without ms it only looks
  gfx.translated = function (budget) {
    const S = SF.shaders; if (S.on) { if (budget) S.step(budget, true); return S.first.length || S.open.size ? Math.min(0.999, S.share) : 1; }
    const P = gfx.renderer.info.programs; if (!P || !P.length) return 1; let n = 0, m = 0; for (const p of P) if (S.ready(p)) n++;
    if (!budget) return n / P.length; const t0 = performance.now(); for (const p of P) { if (p._ready && !p._met && performance.now() - t0 < budget) S.meet(p); if (p._met) m++; } return (n + m) / (2 * P.length);
  };
  const eased = () => gfx.quality.shadow.map((s) => Math.round(s * gfx.ease.shadow));
  // another step of the ladder: only what differs is made anew
  gfx.setEase = function (e) {
    const was = gfx.ease; gfx.ease = Object.assign({}, was, e); const E = gfx.ease; if (!gfx.shadows || !gfx.shadows.rt) return; if (E.shadow !== was.shadow) gfx.shadows.setSizes(eased());
    if (gfx.post.w && (E.msaa !== was.msaa || E.mirror !== was.mirror) && E.scale === was.scale) gfx.resize(gfx.post.w, gfx.post.h, true); if (gfx.onEase) gfx.onEase(E, was);
  };
  // did the card refuse this shader? Below LOW there is no other level (sf_guard.js): the passes then take the long way of HIGH, the ground its plain colours, and nobody ends in black (C90)
  gfx.refused = (m) => { const P = m && gfx.renderer.properties.get(m).currentProgram; return !!(P && P.diagnostics && P.diagnostics.runnable === false); };
  gfx.applyQuality = function (id) {
    const Q = gfx.quality = PRESETS[id] || PRESETS.high;
    gfx.shadows.setSizes(eased());
    if (gfx.clouds) gfx.clouds.dispose();
    gfx.clouds = new THREE.WebGLRenderTarget(Q.cloudW, Q.cloudW / 8, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
    gfx.skyMat.uniforms.uClouds.value = gfx.skyTexMat.uniforms.uClouds.value = gfx.clouds.texture; gfx._cloudAge = 1e9;
    U.uDetail.value = Q.detail;
    if (gfx.post.w) gfx.resize(gfx.post.w, gfx.post.h, true);
    if (gfx.weather && gfx.look) gfx.weather.setLook(gfx.look); gfx.bow();
    if (gfx.onQuality) gfx.onQuality(Q);
    return Q;
  };
  // the map's look: its planet's ground (PLANET_GROUND, materials rebuilt on a planet change) under its mission's sky
  gfx.setPlanet = function (graphics, skyName) {
    const L = gfx.setLook(SF.lookFor(graphics, skyName)); gfx.lights.clear(); gfx.post._see = gfx.cut = true;
    if (SF.matgen.setPlanet) SF.matgen.setPlanet(graphics);
    return L;
  };
  // a finished look (SF.lookFor, SF.lookAtHour): colours, shade, suns, haze, clouds, grade, the direction of all shadows. Cheap
  // enough for every frame while a slider moves (0.3 ms here; the card bakes the clouds and, if a sun moved, the land's shadows again)
  gfx.setLook = function (L) {
    const X = gfx.space && gfx.space.look(L), I = gfx.skyLight = X || SF.skyLight(L), d = U.uSun1Dir.value, moved = !gfx.look || Math.abs(d.x - I.suns[0][0]) + Math.abs(d.y - I.suns[0][1]) + Math.abs(d.z - I.suns[0][2]) > 1e-5; gfx.look = L;
    const m = { uSunCol: 'sun1', uSun2Col: 'sun2', uSkyZ: 'zenith', uSkyM: 'mid', uSkyL: 'low', uSkyH: 'horizon', uSkyS: 'horizonSun', uSkyG: 'glow', uCloudCol: 'cloud', uDisc1: 'disc1', uDisc2: 'disc2', uMoonCol: 'moonCol' };
    for (const k in m) U[k].value.fromArray(L[m[k]]);
    U.uSH.value.set(I.sh); U.uSE.value.set(I.env || I.sh.map((v, i) => v * (I.sh[i % 3] > 1e-6 && gfx.space && gfx.space.mean ? gfx.space.mean[i % 3] / I.sh[i % 3] : 1))); U.uAmbUp.value.fromArray(I.up); U.uAmbDn.value.fromArray(I.dn); U.uWaterSky.value.fromArray(I.waterSky); U.uWaterSun.value.fromArray(I.waterSun);
    U.uLavaCol.value.fromArray(L.lava); U.uStars.value = L.stars; U.uAurora.value = L.aurora || 0; U.uStarLow.value = L.starLow; U.uCloudAmt.value = L.clouds; { const b = L.bank || [0, 5, 1]; U.uBank.value.set(b[0], b[1] * Math.PI / 180, b[2], 0); } U.uSun2On.value = L.sun2on; U.uHaze.value = L.haze; U.uHazeH.value = L.hazeH; U.uDisc.value.fromArray(L.disc); U.uSunFace.value = L.face; U.uSunSoft.value = L.soft || Math.max(0.006, Math.min(0.05, L.disc[0])); gfx.skyTexMat.uniforms.uLand.value.fromArray(I.land); U.uLandCol.value.fromArray(L.deckLit ? I.land.map((v, i) => v * [0.27, 0.235, 0.30][i]) : I.land); gfx.bow(); U.uSeaCol.value.fromArray(L.water.map((v, i) => (v * 0.75 + (L.shallow ? L.shallow[i] : v) * 0.10) * (I.waterSky[i] + I.waterSun[i])));
    U.uSun1Dir.value.fromArray(I.suns[0]); U.uSun2Dir.value.fromArray(I.suns[1]);
    const mo = L.moon, ml = Math.hypot(mo[0], mo[1], mo[2]) || 1; U.uMoon.value.set(mo[0] / ml, mo[1] / ml, mo[2] / ml, mo[3]);
    if (moved) { gfx.shadows.aim(); if (gfx.fields) gfx.fields.dirty = true; }
    if (gfx.air) { gfx.air.setLook(L, I); gfx.dynMat.uniforms.uShade.value = L.air ? L.air.shade : 0; gfx.weather.setLook(L); }
    gfx.post.setGrade(gfx.post.grade); gfx._cloudAge = 1e9;
    return L;
  };

  gfx.bow = () => { const k = ((gfx.look && gfx.look.bow) || 0) * 0.055, inAir = gfx.quality.haze > 0; U.uRainbow.value.set(inAir ? k : 0, inAir ? 0 : k); };
  const _was = { p: new THREE.Vector3(1e9, 0, 0), q: new THREE.Quaternion() }; gfx.turn = 0; gfx.jump = true; const rest = (low, high) => { const k = gfx.quality.light, n = k > 1 ? 1 : k ? high : low; return !gfx.jump && gfx.turn % n !== 0; };      // is this a frame that leaves it out? low, high: drawn once in so many frames
  // focus: scene position the shadow cascades centre on (the ship). time: seconds.
  gfx.update = function (camera, fx, fy, fz, time) {
    const dt = Math.max(0, Math.min(0.1, time - U.uTime.value)); U.uTime.value = time;
    camera.updateMatrixWorld(); const n = gfx.turn = (gfx.turn + 1) % 64, W = _was, p = camera.position, q = camera.quaternion;      // LOW and HIGH do not draw everything in every frame; after a cut or a quick look aside they do
    gfx.jump = gfx.cut || W.p.distanceToSquared(p) > 400 || Math.abs(W.q.dot(q)) < 0.9985 || !!gfx.post.film; gfx.reflection.skim = W.p.distanceTo(p) > 0.12 * (p.y - SF.WATER_Y); W.p.copy(p); W.q.copy(q);
    gfx.shadows.update(fx, fy, fz, gfx.quality.light === 1 && !gfx.jump && (n & 1)); gfx.lights.update(camera.position, dt, gfx.quality.light, time); gfx.weather.update(camera, dt, time);
  };
  // GPU time of the whole frame (EXT_disjoint_timer_query_webgl2, where the browser has it), every 8th frame, smoothed
  // load: pictures drawn in the place of one (sf_fit.js gives a strong card more work than the menu has, for a second); last, seen: the newest answer for one picture, and how many there were; js: the page's own ms
  const timer = gfx.timer = { ext: null, q: null, wait: false, ms: 0, n: 0, load: 1, of: 1, last: 0, seen: 0, js: 0 };
  function timerBegin(r) {
    const gl = r.getContext(); if (timer.ext === null) timer.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') || false; if (!timer.ext) return false;
    if (timer.wait) { if (gl.getQueryParameter(timer.q, gl.QUERY_RESULT_AVAILABLE)) { const ms = gl.getQueryParameter(timer.q, gl.QUERY_RESULT) / 1e6 / timer.of; if (!gl.getParameter(timer.ext.GPU_DISJOINT_EXT)) { timer.ms = timer.ms ? timer.ms + (ms - timer.ms) * 0.12 : ms; timer.last = ms; timer.seen++; } timer.wait = false; } return false; }
    if (timer.n++ % (timer.load > 1 ? 2 : 8)) return false; timer.q = timer.q || gl.createQuery(); gl.beginQuery(timer.ext.TIME_ELAPSED_EXT, timer.q); return true;
  }
  // without the card's clock (Safari, Firefox, every phone): gfx.probe = { n, done(ms) } draws n pictures at once and waits until the card has finished them, once. Only while the menu stands (sf_fit.js): waiting holds the page
  const px1 = new Uint8Array(4), drained = (r) => { const gl = r.getContext(); r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1); return performance.now(); }; gfx.probe = null;
  gfx.render = function (renderer, scene, camera) {
    if (gfx.probe) { const p = gfx.probe, a = drained(renderer); gfx.probe = null; for (let i = 0; i < p.n; i++) drawFrame(renderer, scene, camera); p.done(drained(renderer) - a); return; }
    const timed = timerBegin(renderer), n = timer.load, a = performance.now(); for (let i = 0; i < n; i++) drawFrame(renderer, scene, camera); timer.js += ((performance.now() - a) / n - timer.js) * 0.1;
    if (timed) { timer.of = n; renderer.getContext().endQuery(timer.ext.TIME_ELAPSED_EXT); timer.wait = true; }
  };
  // the far sky (cirrus, far banks) and the picture of it that surfaces mirror. Its clouds drift slowly: HIGH and ULTRA paint it anew all the time, a strip in every
  // third frame (all at once was a jolt of a millisecond every 25 frames), LOW only when the look has changed; then it is made at once
  function farSky(r, camera) {
    const P = gfx.post, C = gfx.clouds, S = gfx.skyTex, all = gfx._cloudAge > 1e8, n = all ? 0 : gfx._strip | 0, space = U.uSlab.value.w; if (!all && (space || !gfx.quality.detail || gfx.turn % 3)) return; gfx._cloudAge = 0; if (space) { gfx.space.mirror(r, S); r.setRenderTarget(null); return; }
    const part = (mat, t, i, m) => { const a = Math.floor(t.width * i / m); t.scissorTest = true; t.scissor.set(a, 0, Math.floor(t.width * (i + 1) / m) - a, t.height); P.pass(r, mat, t); t.scissorTest = false; }; if (n === 0) gfx.cloudMat.uniforms.uTime.value = U.uTime.value;
    if (all) { C.texture.generateMipmaps = true; P.pass(r, gfx.cloudMat, C); gfx.air.panorama(r, camera.position); P.pass(r, gfx.skyTexMat, S); }
    else if (n < 6) { C.texture.generateMipmaps = n === 5; part(gfx.cloudMat, C, n, 6); } else if (n === 6) gfx.air.panorama(r, camera.position); else part(gfx.skyTexMat, S, n - 7, 3);
    gfx._strip = all ? 0 : (n + 1) % 10; r.setRenderTarget(null);
  }
  // is any water in the picture? The card counts the pixels of the sea's surface that were drawn (an occlusion query, the answer comes two or three pictures later).
  // After a dozen pictures without one the waves and the mirror picture rest: half a millisecond on HIGH. The first pixel brings them back
  const sight = gfx.sight = { free: [], out: [], none: 0, hold: 40, on: true, open: null, cam: null,
    begin(r, cam) { if (cam !== this.cam || gfx.reflection.rendering || this.open || this.out.length > 5) return; const gl = r.getContext(), q = this.free.pop() || gl.createQuery(); gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, q); this.open = q; },
    end(r) { if (!this.open) return; r.getContext().endQuery(r.getContext().ANY_SAMPLES_PASSED_CONSERVATIVE); this.out.push(this.open); this.open = null; },
    look(r, camera, w) {
      if (w && !w.userData.sight) { w.userData.sight = true; w.onBeforeRender = (rr, s, c) => this.begin(rr, c); w.onAfterRender = (rr) => this.end(rr); }
      const gl = r.getContext(), A = SF.app; this.cam = camera; while (this.out.length && gl.getQueryParameter(this.out[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.out.shift(); if (gl.getQueryParameter(q, gl.QUERY_RESULT)) this.none = 0; else this.none++; this.free.push(q); }
      if (gfx.jump || gfx.cut || (A && (A.photo || A.freeze))) this.hold = 20; else if (this.hold > 0) this.hold--; if (this.hold) this.none = 0; this.on = this.none < 12;
    } };
  function drawFrame(renderer, scene, camera) {
    sight.look(renderer, camera, gfx.water); SF.textures.finish(); SF.matgen.finish(); renderer.info.reset();      // (the pictures of the materials, drawn when the first one is needed)
    gfx.sky.renderOrder = gfx.sky.material.depthTest ? 1000 : -1000;      // (a dome of space that paints over everything has to come first: sf_space_sky.js)
    const A = SF.app; gfx.fields.update(U.uSun1Dir.value, SF.burn); gfx.air.update(renderer, U.uTime.value, gfx.cut || (A && (A.sceneRunning || A.freeze))); if (!rest(4, 3) || gfx._cloudAge > 1e8) gfx.post.pass(renderer, gfx.dynMat, gfx.dyn);
    farSky(renderer, camera);
    gfx.shadows.render(renderer, scene);
    if (!gfx.usePost) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
    const R = gfx.reflection, w = gfx.water;
    R.on = !!(gfx.quality.reflect && w && w.visible && gfx.fields.hasSea && camera.isPerspectiveCamera && camera.position.y > SF.WATER_Y + 0.02 && sight.on);
    if (!R.on) R.old = false; else if (gfx.quality.light !== 1 || gfx.jump || !R.old || R.skim || (gfx.turn & 1)) {
      const hide = gfx.noReflect || [], vis = hide.map((o) => o.visible); const pr = gfx.patchR, pr0 = pr ? pr.value : 0; if (pr) pr.value = 0;      // the mirror shows the coarse ground
      w.visible = false; for (const o of hide) o.visible = false;
      R.render(renderer, scene, gfx.fxScene, camera, gfx.quality.light === 1 ? 1.07 : 1.16); R.old = true;
      w.visible = true; hide.forEach((o, i) => { o.visible = vis[i]; }); if (pr) pr.value = pr0;
    } else R.again(camera);
    if (w) { w.material.uniforms.uReflOn.value = R.on ? 1 : 0; w.material.uniforms.uRefl.value = R.on ? R.rt.texture : null; w.material.uniforms.uReflMat.value.copy(R.matrix); }
    gfx.post.render(renderer, scene, gfx.fxScene, camera); if (!gfx.quality.taa) gfx.cut = false;
  }
  gfx.resize = function (w, h, force) {
    gfx.post.resize(w, h, force);
    const k = (gfx.quality.reflect || 0.02) * gfx.ease.mirror; gfx.reflection.resize(Math.round(w * k), Math.round(h * k));
  };
})(window);
