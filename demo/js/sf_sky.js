// sf_sky.js — the sky of every world and the light that comes from it (run "everything finer").
// One table row per world (SF.SKY_LOOK) holds what belongs together: sun, sky, haze, clouds, water light and grade. The
// shade is not in the table: SF.skyLight() gathers it from the row's own sky (all directions, plus the light the ground
// throws back), so a shadow always has the colour of the sky above it. Nothing here needs WebGL; sf_gfx.js puts it into
// the shared uniforms. invented look (the original's four sky gradients are the family likeness, docs/01).
//
// FOR OTHER SHADERS (all of it comes with SF.gfx.GLSL_SKY, and with SF.gfx.GLSL_COMMON, which contains it):
//   vec3  skyBase(dir)                 the sky in a direction, without clouds, stars and discs
//   float hazeAmount(wp, dist)         0..1: how much haze lies between the camera and a point (thins with height)
//   vec3  hazeColor(dir)               the colour of that haze
//   vec3  applyAtmosphereFog(col, wp)  the last line of every surface shader; for premultiplied colours divide by alpha first
// with GLSL_COMMON also (sf_light.js, sf_gfx.js):
//   vec3  ambient(N)                   light from the sky and the ground on a surface facing N (multiply by its colour)
//   vec2  sunVis(wp, N)                0..1: how much of sun 1 / sun 2 reaches the point (land, objects, clouds)
//   vec3  pointLights(wp, N)           the light of engines, shots, fires, lamps (multiply by the surface colour)
//   vec3  shade(...)                   everything together
// Uniforms anybody may read: uSun1Dir, uSunCol (light of the sun on a surface facing it; a white wall is then uSunCol),
// uAmbUp / uAmbDn (ambient() straight up and straight down, for sprites that cannot afford the function).
(function (root) {
  'use strict';
  const SF = root.SF;

  // both sun directions turned 0.46 rad about Y (Antigravity's SPAWN_YAW), so from the spawn heading the suns sit
  // forward-right, like their opening frame. Every world has the sun on this heading, at its own height
  const rotY = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
  SF.ATMOS = {
    SUN1_DIR: rotY([-0.14, 0.335, -0.933], -0.46),  // ~19.5 deg up
    SUN2_DIR: rotY([-0.345, 0.205, -0.918], -0.46), // the small companion star, lower and to the left
    HAZE_DENSITY: 1 / 1250,
    FOG_FAR: 1900,                     // everything has faded into the sky colour by here (wrap tiles never show)
  };

  // ---- one row per world, linear light -----------------------------------------------------------------------
  //   zenith, mid, low, horizon   the sky from above down to the horizon; horizonSun, glow: its side toward the sun
  //   cloud, clouds               sunlit cloud colour and cover (0 none, 1 fair, 1.7 overcast)
  //   sun1, sunUp                 light of the sun and its height in degrees; disc1: the disc's own brightness;
  //   disc                        [radius rad, star rays, ice halo, glare round the disc]; face 1: the disc is a moon
  //                               the radius also says how soft shadows get with distance (soft: another number for that)
  //   sun2, sun2on, disc2         a small companion star: hardly any light, a second faint path on the water
  //   ground                      mean colour of the land: what it throws back up
  //   lamps                       [[x, y, z, r, g, b]..]: light that comes from the side of the works themselves (Darkworld)
  //   amb, ambSat, fill           strength and colour of the shade (1 = as the sky gives it), an even light on top
  //   haze, hazeH                 density per unit and the height at which the air is thinner by a factor of e
  //   moonK                       how bright its moonlight is (1: as over the Earth); snow needs less
  //   aurora                      northern lights (0..1): the nights of the cold world
  //   bow                         a rainbow opposite the sun (0..1): SF.lookInWeather, sun and rain
  //   mist                        how thick it lies in the valleys (0..1): SF.lookAtHour adds it at dawn, SF.lookInWeather in haze and rain
  //   grade                       the world's own last step on top of the COLOUR GRADE the player chose
  //   stars, starLow, moon, moonCol   stars, stars down to the horizon, a planet or moon: [dir x, y, z, radius rad]
  //   bank                        far banks of cloud beyond the edge of the world: [how much of the horizon they take 0..1, height in degrees, which ones (0..1)]
  //   cold, fair                  its rain is snow; a world of storms: the row it has when it clears up (SF.lookInWeather)
  //   hue, am, day, night, airless    for SF.lookAtHour: how far its colours follow the hours of the Earth (1 wholly), its own
  //                               hour is a morning, the rows that are its day and its night, no air (nothing takes a colour)
  const BASE = {
    zenith: [0.020, 0.043, 0.145], mid: [0.062, 0.110, 0.262], low: [0.345, 0.285, 0.350], horizon: [0.600, 0.420, 0.370],
    horizonSun: [1.750, 0.880, 0.360], glow: [1.250, 0.600, 0.250], cloud: [1.450, 0.840, 0.640],
    sun1: [4.300, 3.180, 2.020], sun2: [0.090, 0.045, 0.060], sunUp: 17, disc1: [16.0, 13.4, 9.6], disc2: [1.9, 0.85, 1.05], sun2on: 1, disc: [0.040, 0.8, 0, 1], face: 0, hue: 1,
    ground: [0.085, 0.080, 0.050], amb: 2.55, ambSat: 0.62, fill: [0.010, 0.012, 0.014],
    haze: 1 / 1250, hazeH: 150, clouds: 1, bank: [0.7, 13, 0.1], mist: 0, stars: 0.8, starLow: 0, moon: [0, 0, 0, 0], moonCol: [0, 0, 0],
    grade: { ex: 1.0, sat: 1.0, lo: [1, 1, 1], hi: [1, 1, 1] },
  };
  const sky = (o) => Object.assign({}, BASE, o);
  SF.SKY_LOOK = {
    // dusk: a low warm sun, cool shade, violet high up in the sky only
    Earth: BASE,
    // its morning: rose and gold on the horizon, a light blue sky, long soft light
    Earth2: sky({ zenith: [0.036, 0.095, 0.290], mid: [0.115, 0.205, 0.440], low: [0.450, 0.455, 0.560], horizon: [0.840, 0.690, 0.610],
      horizonSun: [1.650, 1.220, 0.740], glow: [1.050, 0.740, 0.420], cloud: [1.700, 1.450, 1.280], sun1: [4.000, 3.420, 2.560], sun2: [0, 0, 0], sun2on: 0, sunUp: 27,
      disc1: [17.0, 15.6, 12.6], disc: [0.030, 0.6, 0, 1], amb: 1.75, ambSat: 0.62, haze: 1 / 1400, stars: 0, clouds: 0.9, am: 1, mist: 0.30 }),
    // its sunset: the sun on the edge of the world, orange below, teal and blue above, very long shadows
    Earth3: sky({ zenith: [0.016, 0.046, 0.128], mid: [0.052, 0.140, 0.210], low: [0.410, 0.315, 0.225], horizon: [0.860, 0.460, 0.230],
      horizonSun: [2.500, 1.050, 0.270], glow: [1.900, 0.720, 0.200], cloud: [1.950, 0.860, 0.400], sun1: [4.900, 2.700, 1.150], sun2: [0, 0, 0], sun2on: 0, sunUp: 9,
      disc1: [18.0, 10.5, 4.2], disc: [0.050, 0.7, 0, 1.2], amb: 2.40, ambSat: 0.60, haze: 1 / 1150, stars: 0.4, clouds: 0.85 }),
    // clear cold air: deep blue above, a pale horizon, a low white sun inside its halo of ice crystals, blue shade, clean snow
    Ice: sky({ zenith: [0.008, 0.044, 0.185], mid: [0.034, 0.132, 0.380], low: [0.215, 0.415, 0.690], horizon: [0.620, 0.760, 0.910],
      horizonSun: [1.180, 1.130, 1.040], glow: [0.620, 0.680, 0.740], cloud: [1.500, 1.520, 1.560], sun1: [2.950, 2.800, 2.560], sun2: [0, 0, 0], sun2on: 0, sunUp: 16,
      disc1: [17.0, 17.0, 16.6], disc: [0.024, 0.5, 1, 0.8], ground: [0.62, 0.68, 0.76], amb: 1.85, ambSat: 0.62, haze: 1 / 1500, hazeH: 90, clouds: 0.45, stars: 0, hue: 0.45, cold: 1, moonK: 0.5,
      grade: { ex: 1.0, sat: 1.0, lo: [0.98, 0.995, 1.02], hi: [1, 1, 1] } }),
    // poison: a hot sulphur sun in a petrol sky. Yellow is only what the sun reaches; the shade is teal, away from the sun the air is green, far off it swallows everything
    Chem: sky({ zenith: [0.010, 0.046, 0.066], mid: [0.036, 0.108, 0.112], low: [0.200, 0.256, 0.150], horizon: [0.330, 0.352, 0.160],
      horizonSun: [1.620, 1.120, 0.290], glow: [1.150, 0.740, 0.170], cloud: [1.240, 1.000, 0.480], sun1: [3.300, 2.700, 1.560], sun2: [0, 0, 0], sun2on: 0, sunUp: 24,
      disc1: [15.0, 12.0, 5.6], disc: [0.040, 0.35, 0, 1.3], ground: [0.11, 0.12, 0.10], amb: 2.60, ambSat: 1.05, fill: [0.008, 0.014, 0.052], haze: 1 / 860, hazeH: 125, clouds: 0.9, stars: 0, hue: 0.35, soft: 0.045, bank: [0.5, 11, 0.6], moonK: 0.6,
      grade: { ex: 1.0, sat: 1.04, lo: [0.96, 1.0, 1.04], hi: [1.02, 1.0, 0.95] } }),
    // no air: a black sky full of stars, one hard white light, black shadows that only the station's own lamps open
    Death: sky({ zenith: [0.0004, 0.0005, 0.0009], mid: [0.0005, 0.0006, 0.0011], low: [0.0007, 0.0008, 0.0014], horizon: [0.0014, 0.0016, 0.0026],
      horizonSun: [0.0030, 0.0030, 0.0034], glow: [0.0, 0.0, 0.0], cloud: [0, 0, 0], sun1: [4.700, 4.520, 4.200], sun2: [0, 0, 0], sun2on: 0, sunUp: 27,
      disc1: [34.0, 33.0, 31.0], disc: [0.017, 1.3, 0, 0.55], ground: [0.12, 0.12, 0.13], amb: 1.0, ambSat: 1.0, fill: [0.090, 0.108, 0.150], lamps: [[-1, 0.45, 0.35, 0.180, 0.560, 0.740], [0.8, 0.40, -0.6, 0.720, 0.390, 0.150], [0.1, -1, 0.2, 0.120, 0.150, 0.190]], haze: 1 / 9000, hazeH: 60, clouds: 0, stars: 2.4, starLow: 1, airless: 1, bank: [0, 5, 1],
      moon: [0.55, 0.30, 0.72, 0.20], moonCol: [0.95, 0.46, 0.20], grade: { ex: 1.0, sat: 0.95, lo: [1, 1, 1.03], hi: [1, 1, 1] } }),
    // the Plastic world: the yellow and red sky of a toy box, a white lamp for a sun, everything well lit
    Plastic: sky({ zenith: [0.150, 0.028, 0.036], mid: [0.480, 0.120, 0.045], low: [0.950, 0.400, 0.085], horizon: [1.150, 0.760, 0.230],
      horizonSun: [1.700, 1.150, 0.380], glow: [0.900, 0.560, 0.180], cloud: [1.900, 1.560, 1.160], sun1: [3.900, 3.740, 3.350], sun2: [0, 0, 0], sun2on: 0, sunUp: 36,
      disc1: [18.0, 17.0, 14.5], disc: [0.034, 0.9, 0, 0.9], ground: [0.05, 0.10, 0.05], amb: 1.15, ambSat: 0.28, haze: 1 / 1500, clouds: 0, stars: 0, hue: 0.4, bank: [0.6, 13, 0.35] }),
    // broad daylight: blue sky, white clouds, warm stone, green that is green
    Warrior: sky({ zenith: [0.026, 0.105, 0.390], mid: [0.080, 0.240, 0.640], low: [0.300, 0.510, 0.860], horizon: [0.620, 0.760, 0.900],
      horizonSun: [0.900, 0.930, 0.930], glow: [0.420, 0.420, 0.380], cloud: [1.900, 1.880, 1.840], sun1: [3.700, 3.420, 2.920], sun2: [0, 0, 0], sun2on: 0, sunUp: 46,
      disc1: [22.0, 21.4, 20.0], disc: [0.022, 0.6, 0, 1], ground: [0.10, 0.11, 0.06], amb: 1.55, ambSat: 0.50, haze: 1 / 1650, clouds: 0.95, stars: 0, night: 'Warrior3',
      grade: { ex: 0.92, sat: 1.04, lo: [1.01, 1.0, 0.97], hi: [1.01, 1.0, 0.985] } }),
    // its storm: a lid of dark cloud, a pale strip below it, light without shadows, rain
    Warrior2: sky({ zenith: [0.030, 0.038, 0.046], mid: [0.052, 0.066, 0.078], low: [0.115, 0.142, 0.152], horizon: [0.255, 0.298, 0.296],
      horizonSun: [0.360, 0.400, 0.370], glow: [0.080, 0.086, 0.080], cloud: [0.330, 0.365, 0.380], sun1: [0.780, 0.820, 0.820], sun2: [0, 0, 0], sun2on: 0, sunUp: 38,
      disc1: [0.9, 0.95, 0.95], disc: [0.030, 0, 0, 0.2], ground: [0.08, 0.09, 0.05], amb: 3.7, ambSat: 0.75, haze: 1 / 700, hazeH: 260, clouds: 1.75, stars: 0, hue: 0.35, soft: 0.09, fair: 'Warrior',
      grade: { ex: 1.12, sat: 0.92, lo: [0.98, 1.0, 1.02], hi: [1, 1, 1] } }),
    // its night: the moon is the light, blue and low, the torches and windows are the warm spots
    Warrior3: sky({ zenith: [0.0012, 0.0026, 0.0095], mid: [0.0030, 0.0066, 0.0200], low: [0.0085, 0.0165, 0.0400], horizon: [0.0180, 0.0300, 0.0600],
      horizonSun: [0.0420, 0.0580, 0.0950], glow: [0.0300, 0.0420, 0.0700], cloud: [0.150, 0.190, 0.270], sun1: [0.760, 0.980, 1.420], sun2: [0, 0, 0], sun2on: 0, sunUp: 33,
      disc1: [2.8, 3.1, 3.6], disc: [0.046, 0, 0, 0.5], face: 1, ground: [0.07, 0.08, 0.06], amb: 4.2, ambSat: 0.75, fill: [0.0060, 0.0085, 0.0150], haze: 1 / 1300, hazeH: 90, clouds: 0.8, stars: 1.7, starLow: 0.5, day: 'Warrior',
      grade: { ex: 1.25, sat: 0.96, lo: [0.97, 1.0, 1.05], hi: [1, 1, 1] } }),
  };

  // ---- clouds with a volume, a row for a sky that has them (sf_air.js; no row: none). Units: scene units, 8 to a cell
  //   base, high     height of the flat bases and of the layer over them: low enough that the player gets there
  //   kinds          up to three sizes: [clouds a side of the world, how many of them are there 0..1, radius in shares of their field, height / radius]
  //   lid, lidHigh   a cover over everything (above 1: without a hole) and how thick it is, its base over the highest land (238) or one flies blind; hang: how far its underside sags
  //   dense, rough, edge, torn   how much light a unit takes, how rough the outline is, how soft its edge, how deep it is torn
  //   long, wind     stretched into streets; how fast it moves [x, z]; shade: how dark the sun is under them (0..1)
  //   fall           what comes down there (sf_weather.js)
  const CLOUDS = { base: 150, high: 170, kinds: [], lid: 0, lidHigh: 0, hang: 8, dense: 0.080, rough: 30, edge: 4.5, torn: 11, long: 1, wind: [2.4, -1.0], shade: 0.8, seed: 1 }, air = (o) => Object.assign({}, CLOUDS, o);
  SF.AIR_LOOK = {
    Earth: air({ high: 190, kinds: [[3, 0.52, 0.41, 0.72], [7, 0.36, 0.39, 0.85], [19, 0.09, 0.36, 0.85]] }),
    Earth2: air({ base: 165, high: 150, kinds: [[3, 0.24, 0.38, 0.60], [8, 0.42, 0.37, 0.75], [19, 0.16, 0.34, 0.80]], seed: 5 }),
    Earth3: air({ base: 150, high: 135, kinds: [[3, 0.55, 0.40, 0.42], [8, 0.46, 0.38, 0.52], [17, 0.14, 0.36, 0.60]], long: 2.2, seed: 9 }),
    Ice: air({ base: 185, high: 85, kinds: [[4, 0.26, 0.38, 0.30], [9, 0.20, 0.36, 0.45], [23, 0.07, 0.34, 0.60]], dense: 0.040, edge: 7, torn: 14, long: 1.8, seed: 3, fall: { kind: 'snow', much: 0.22 } }),
    Chem: air({ base: 240, high: 120, kinds: [[4, 0.42, 0.38, 0.46], [9, 0.24, 0.38, 0.55]], lid: 0.40, lidHigh: 62, hang: 20, dense: 0.050, edge: 7, torn: 14, shade: 0.55, seed: 7, fall: { kind: 'motes', much: 0.45, tint: [1.0, 0.92, 0.35] } }),
    Plastic: air({ base: 175, high: 130, kinds: [[11, 0.32, 0.30, 1.25], [17, 0.10, 0.30, 1.30]], dense: 0.150, rough: 8, edge: 2.4, torn: 0.8, wind: [3, 0.6], shade: 0.6, seed: 8 }),      // toys: smooth, round, as from a mould
    Warrior: air({ base: 150, high: 205, kinds: [[3, 0.62, 0.42, 0.75], [7, 0.36, 0.40, 0.92], [19, 0.10, 0.36, 0.90]], seed: 2 }),
    Warrior2: air({ base: 245, high: 140, kinds: [[5, 0.50, 0.38, 0.80]], lid: 1.15, lidHigh: 105, hang: 30, dense: 0.070, rough: 36, edge: 7, torn: 14, wind: [9, -4], shade: 0.35, seed: 4, fall: { kind: 'rain', much: 0.75, wet: 0.9, bolts: 9 } }),
    Warrior3: air({ base: 150, high: 180, kinds: [[3, 0.46, 0.40, 0.72], [7, 0.34, 0.38, 0.85], [19, 0.09, 0.34, 0.90]], seed: 6 }),
  };

  // ---- the sky formula, once in GLSL and once in JavaScript: keep the two alike --------------------------------
  SF.GLSL_SKY = /* glsl */`
    #ifndef SF_TIER
    #define SF_TIER 1
    #endif
    #ifdef SF_FARLAND
    vec3 farLand(vec3 dir);      // the land beyond the last tile (SF.GLSL_FARLAND)
    #define SKY_OR_LAND farLand
    #else
    #define SKY_OR_LAND skyBase
    #endif
    uniform vec3 uSun1Dir, uSun2Dir, uSunCol, uSun2Col, uSkyZ, uSkyM, uSkyL, uSkyH, uSkyS, uSkyG;
    uniform float uHaze, uHazeH, uFogFar, uFogOn, uTime;
    // space (uSlab.w = 1, sf_space_sky.js): no air, and the sky is a picture of all directions in uSkyTex. Between the rocks of a field hangs thin
    // dust: a flat layer round the height uSlab.x, uSlab.y thick, uSlab.z dense a unit; uSlabCol its colour in the shade, uSlabSun what the sun adds
    uniform sampler2D uSkyTex; uniform vec4 uSlab; uniform vec3 uSlabCol, uSlabSun;
    vec3 spaceSky(vec3 d) { return textureLod(uSkyTex, vec2(fract(atan(d.z, d.x) / 6.2831853 + 0.5), (64.5 + (d.y * 0.5 + 0.5) * 255.0) / 320.0), 0.0).rgb; }
    vec3 slabColor(vec3 d) {                                    // its own shade, what shines behind it (the sky of that side, blurred), and the sun, strongest against the light
      float c = dot(d, uSun1Dir), m = max(c, 0.0); vec3 behind = textureLod(uSkyTex, vec2((fract(atan(d.z, d.x) / 6.2831853 + 0.5) * 255.0 + 1536.5) / 2048.0, ((d.y * 0.5 + 0.5) * 63.0 + 0.5) / 320.0), 0.0).rgb;
      return uSlabCol + behind * 0.85 + uSlabSun * (0.22 + 0.28 * c * c + 0.9 * pow(m, 10.0) + 2.2 * pow(m, 90.0));
    }
    float slabDepth(float a, float b, float len) {                // how much dust lies on a way of that length from height a to height b; the field thins out with the distance (e-fold 1500), so its far edge is soft
      a = clamp((a - uSlab.x) / uSlab.y, -18.0, 18.0); b = clamp((b - uSlab.x) / uSlab.y, -18.0, 18.0); float d = b - a, c = 1.0 / cosh(a); return uSlab.z * 1500.0 * (1.0 - exp(-len / 1500.0)) * (abs(d) < 0.01 ? c * c : (tanh(b) - tanh(a)) / d);
    }
    vec3 airSky(vec3 dir) {
      float h = 0.5 * (dir.y + sqrt(dir.y * dir.y + 0.0004));      // (the horizon is no line: the sky bends round it)
      vec2 az = normalize(dir.xz + vec2(1e-5)), s = normalize(uSun1Dir.xz);
      float a = dot(az, s) * 0.5 + 0.5, toSun = a * a * a;
      vec3 hor = mix(uSkyH, uSkyS, pow(a, 5.0) * 0.82 + toSun * 0.10);
      vec3 low = mix(mix(uSkyM, uSkyL, 0.42), uSkyL * 1.12, toSun);
      vec3 col = mix(hor, low, 1.0 - exp(-h * mix(13.0, 8.5, toSun)));
      col = mix(col, uSkyM, smoothstep(0.08, 0.44, h));
      col = mix(col, uSkyZ, smoothstep(0.30, 0.95, h));
      float d1 = max(dot(dir, uSun1Dir), 0.0), d2 = max(dot(dir, uSun2Dir), 0.0);
      col += uSkyG * (pow(d1, 9.0) * 0.16 + pow(d1, 64.0) * 0.30);
      col += uSun2Col * (pow(d2, 24.0) * 0.16);
      if (dir.y < 0.0) col = mix(col, uSkyH * 0.45, smoothstep(0.0, -0.4, dir.y));
      return col;
    }
    vec3 skyBase(vec3 dir) { vec3 c; if (uSlab.w > 0.5) c = spaceSky(dir); else c = airSky(dir); return c; }
    // the rainbow, opposite the sun: red outside at 42.4 degrees, a second one farther out the other way round, darker sky between them. Light to add, 1 = as bright as it gets
    uniform vec2 uRainbow;
    vec3 rainbow(vec3 dir) {
      float a = acos(clamp(-dot(dir, uSun1Dir), -1.0, 1.0)) * 57.2958, t = (a - 40.1) / 2.5, u = (a - 50.3) / 3.4; if (a > 56.0) return vec3(0.0); vec3 p = (vec3(t) - vec3(0.86, 0.54, 0.20)) * vec3(3.5, 3.6, 3.3), s = (vec3(u) - vec3(0.12, 0.46, 0.82)) * 3.2;
      return exp(-p * p) + exp(-s * s) * 0.30 + vec3(0.13 * smoothstep(42.0, 34.0, a));
    }
    // aerial perspective: the air is densest at the ground (e-fold height uHazeH), the ray is summed over its height
    float hazeAmount(vec3 wp, float dist) {
      float a = max(cameraPosition.y, 0.0) / uHazeH, b = max(wp.y, 0.0) / uHazeH, d = b - a;
      float m = abs(d) < 0.02 ? exp(-0.5 * (a + b)) : (exp(-a) - exp(-b)) / d;
      return 1.0 - exp(uSlab.w > 0.5 ? -slabDepth(cameraPosition.y, wp.y, dist) : -pow(dist * uHaze * mix(0.35, 1.0, m), 1.55));
    }
    vec3 hazeOf(vec3 dir) { return airSky(normalize(vec3(dir.x, max(dir.y, 0.0) * 0.6 + 0.018, dir.z))); }
    #if SF_TIER < 2
    // every surface asks for this colour, and on a weak card the formula cost it 0.7 ms a screen: LOW and HIGH look it up in a small picture of all sides (sf_air.js paints it when the look changes).
    // Across: sine of half the angle between this side and the sun's, up: root of the height
    uniform sampler2D uHazeTex;
    vec3 hazeColor(vec3 dir) { vec3 c; if (uSlab.w > 0.5) c = slabColor(dir); else { float a = dot(dir.xz, uSun1Dir.xz) * inversesqrt(max(dot(dir.xz, dir.xz) * dot(uSun1Dir.xz, uSun1Dir.xz), 1e-9)); c = textureLod(uHazeTex, sqrt(clamp(vec2(0.5 - 0.5 * a, dir.y), 0.0, 1.0)) * vec2(127.0 / 128.0, 31.0 / 32.0) + vec2(0.5 / 128.0, 0.5 / 32.0), 0.0).rgb; } return c; }
    #else
    vec3 hazeColor(vec3 dir) { vec3 c; if (uSlab.w > 0.5) c = slabColor(dir); else c = hazeOf(dir); return c; }
    #endif
    vec3 applyAtmosphereFog(vec3 color, vec3 wp) {
      if (uFogOn < 0.5) return color;
      vec3 to = wp - cameraPosition; float dist = length(to); vec3 dir = to / max(dist, 0.001);
      float f = hazeAmount(wp, dist), e = smoothstep(uFogFar * 0.72, uFogFar, dist); if (f + e < 0.002) return color;
      if (uSlab.w > 0.5) return mix(e > 0.0 ? mix(color, spaceSky(dir), e) : color, slabColor(dir), f);
      vec3 c = mix(color, hazeColor(dir) * 0.90, f); if (e > 0.0) c = mix(c, SKY_OR_LAND(dir), e); return c;
    }`;
  // the world goes on behind its last tile, 1900 units away: from high up one sees land and sea lie there in plain colours, with the shade of the hills, until the haze has them. Without it a bare
  // strip lay under the horizon. In low flight there is nothing to see of it. (What the tiles fade into; the dome paints the rest.)
  SF.GLSL_FARLAND = /* glsl */`
    uniform vec3 uLandCol, uSeaCol;
    #ifndef LANDPIC
    #define LANDPIC 0
    #endif
    #if LANDPIC > 1 || (LANDPIC > 0 && SF_TIER < 2)      // the ground of LOW and HIGH (sf_lowland.js): how much sun and sky a place has stands in its own pictures, and some phones read 13 in a shader and no more
      uniform sampler2D uLandC, uLandS;
      #define SUNSKY(uv, y) vec2(textureLod(uLandS, uv, 0.0).r, textureLod(uLandC, uv, 1.0).a)
    #else
      vec2 SUNSKY(vec2 uv, float y) { vec4 l = textureLod(uLightTex, uv, 0.0); return vec2(smoothstep(-3.0, 1.0, y - l.r), l.b); }
    #endif
    vec3 farLand(vec3 dir) {
      vec3 sky = skyBase(dir); if (dir.y > -0.010 || uSlab.w > 0.5 || uFogOn < 0.5) return sky;
      float d = cameraPosition.y / -dir.y; if (d > 7000.0 || d < 0.0) return sky; vec3 p = cameraPosition + dir * d, land = vec3(0.0); p.y = 0.0; vec2 fw = dir.xz * min(d * 0.0009 / -dir.y, 120.0); float sea = 0.0;
      for (int i = 0; i < 5; i++) {      // a pixel is long and thin out there
        vec2 q = p.xz + fw * (float(i) - 2.0) * 0.4, uv = (vec2(-q.x, q.y) / 8.0 + 0.5) / 256.0; vec4 g = textureLod(uShoreTex, uv, 0.0); vec2 l = SUNSKY(uv, g.r); float s = 1.0 - smoothstep(-0.9, 0.1, g.r), up = smoothstep(18.0, 90.0, g.r); sea += s * 0.2;
        land += uLandCol * mix(vec3(0.92, 1.04, 0.86), vec3(1.30, 1.16, 1.02), up) * mix(0.42, 1.12, l.x) * (0.55 + 0.45 * l.y) * (1.0 - s) * 0.2;
      }
      float F = pow(1.0 + dir.y, 5.0) * 0.72; vec3 c = land + mix(uSeaCol, skyBase(normalize(vec3(dir.x, 0.10 - dir.y, dir.z))), F) * sea;
      c = mix(c, hazeColor(dir) * 0.90, hazeAmount(p, d)); return mix(c, sky, max(smoothstep(2600.0, 6800.0, d), smoothstep(-0.028, -0.010, dir.y)));
    }`;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mixA = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  // the directions of a world's suns: sun 1 at sunUp degrees on the spawn heading (or where sunAt says: SF.lookAtHour), sun 2
  // a little to its left at 0.6 of its height
  const AZ = Math.atan2(SF.ATMOS.SUN1_DIR[2], SF.ATMOS.SUN1_DIR[0]), AZ2 = Math.atan2(SF.ATMOS.SUN2_DIR[2], SF.ATMOS.SUN2_DIR[0]) - AZ, onSky = (a, e) => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
  SF.sunDirs = function (L) {
    if (L.sunAt) { const d = L.sunAt; return [d, onSky(Math.atan2(d[2], d[0]) + AZ2, Math.asin(d[1]) * 0.6)]; }
    const el = (L.sunUp || 19.5) * Math.PI / 180; return [onSky(AZ, el), onSky(AZ + AZ2, el * 0.6)];
  };
  SF.skyAt = function (L, x, y, z, suns) {
    const S = suns || SF.sunDirs(L), s1 = S[0], s2 = S[1], h = 0.5 * (y + Math.sqrt(y * y + 0.0004)), l = Math.hypot(x, z) || 1, sl = Math.hypot(s1[0], s1[2]) || 1;
    const a = (x * s1[0] + z * s1[2]) / (l * sl) * 0.5 + 0.5, t = a * a * a;
    const hor = mixA(L.horizon, L.horizonSun, Math.pow(a, 5) * 0.82 + t * 0.10), low = mixA(mixA(L.mid, L.low, 0.42), [L.low[0] * 1.12, L.low[1] * 1.12, L.low[2] * 1.12], t);
    let c = mixA(hor, low, 1 - Math.exp(-h * (13 + (8.5 - 13) * t))); c = mixA(c, L.mid, ss(0.08, 0.44, h)); c = mixA(c, L.zenith, ss(0.30, 0.95, h));
    const d1 = Math.max(x * s1[0] + y * s1[1] + z * s1[2], 0), d2 = Math.max(x * s2[0] + y * s2[1] + z * s2[2], 0), g = Math.pow(d1, 9) * 0.16 + Math.pow(d1, 64) * 0.30, k2 = L.sun2on ? Math.pow(d2, 24) * 0.16 : 0;
    for (let i = 0; i < 3; i++) c[i] += L.glow[i] * g + L.sun2[i] * k2;
    return c;
  };

  // ---- the shade of a world: its sky (with an average of its clouds) and the light the land throws back, as spherical
  // harmonics of the second order. sh: 9 x rgb with every constant already multiplied in, so that
  //   ambient(N) = sh0 + sh1 y + sh2 z + sh3 x + sh4 xy + sh5 yz + sh6 (3zz - 1) + sh7 xz + sh8 (xx - yy)
  // is the light on a white surface (E / pi). up, dn: that light straight up and down. water: what lights the sea's body
  // env: the same nine for the sky as it is, before the shade is made as strong and as grey as we want it: what rough surfaces mirror
  const COS = [1, 2 / 3, 2 / 3, 2 / 3, 1 / 4, 1 / 4, 1 / 4, 1 / 4, 1 / 4], KY = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274];
  const basis = (x, y, z) => [1, y, z, x, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y];
  SF.shEval = function (sh, x, y, z) { const b = basis(x, y, z), o = [0, 0, 0]; for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) o[k] += sh[i * 3 + k] * b[i]; return o.map((v) => Math.max(v, 0)); };
  SF.shAdd = function (sh, x, y, z, c, w) { const b = basis(x, y, z); for (let i = 0; i < 9; i++) { const k = b[i] * KY[i] * KY[i] * COS[i] * w; for (let q = 0; q < 3; q++) sh[i * 3 + q] += c[q] * k; } };      // light c from a side of w steradians
  SF.skyLight = function (L) {
    const suns = SF.sunDirs(L), S = Object.assign({}, L, { glow: [0, 0, 0] })      /* the glare round the sun belongs to the sun: what stands in the shade does not see it */, sh = new Float32Array(27), env = new Float32Array(27), N = 700, G = Math.PI * (3 - Math.sqrt(5)), cover = 0.28 * Math.min(1.6, L.clouds || 0), dA = 4 * Math.PI / N;
    const add = (x, y, z, c, w) => SF.shAdd(sh, x, y, z, c, w);
    const each = (f) => { for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), a = i * G; f(Math.cos(a) * r, y, Math.sin(a) * r); } };
    const grey = (c, k) => { const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722; return [l + (c[0] - l) * k, l + (c[1] - l) * k, l + (c[2] - l) * k]; };
    let up = [0, 0, 0];
    each((x, y, z) => {
      if (y <= 0) return; let c = SF.skyAt(S, x, y, z, suns); const k = cover * ss(0.05, 0.25, y);      // from below a cloud is mostly its shaded side
      for (let q = 0; q < 3; q++) c[q] = c[q] * (1 - k) + L.cloud[q] * 0.07 * k; SF.shAdd(env, x, y, z, c, dA); c = grey(c, L.ambSat); for (let q = 0; q < 3; q++) { c[q] = c[q] * L.amb + L.fill[q]; up[q] += c[q] * y * dA / Math.PI; }
      add(x, y, z, c, dA);
    });
    const e = [0, 0, 0]; for (let q = 0; q < 3; q++) e[q] = L.ground[q] * (up[q] + L.sun1[q] * Math.max(suns[0][1], 0.05) * 0.8) + L.fill[q] * 0.35;
    each((x, y, z) => { if (y < 0) { add(x, y, z, e, dA); SF.shAdd(env, x, y, z, e, dA); } });
    for (const l of L.lamps || []) { const q = Math.hypot(l[0], l[1], l[2]); each((x, y, z) => { const d = (x * l[0] + y * l[1] + z * l[2]) / q; if (d > 0) { const k = d * d * d; add(x, y, z, [l[3] * k, l[4] * k, l[5] * k], dA); } }); }
    const top = SF.shEval(sh, 0, 1, 0), s = Math.max(suns[0][1], 0.22);
    return { sh, env, up: top, dn: SF.shEval(sh, 0, -1, 0), suns, land: e,
      waterSky: top.map((v) => v * 1.25), waterSun: L.sun1.map((v) => v * s * 0.46) };      // what lights the body of the sea: 1 = the old fixed light of the dusk
  };

  // ---- the hour of the day (photo mode) ----------------------------------------------------------------------
  // SF.lookAtHour(look, hour, strength) -> a changed copy of a look (SF.lookFor), for gfx.setLook. hour 0..24, or null for the
  // hour the world has anyway; strength 0.3..2 scales the direct light. SF.hourOf(look): the world's own hour. The sun runs
  // a tilted circle: up at 6, highest at 12, down at 18, laid so that it passes through the world's own sun at the world's own
  // hour: there nothing changes. A full moon stands opposite; it takes over as the light (and as the caster of shadows)
  // when both hang on the horizon and neither has any light. The colours follow a day on Earth (DAY, by the height of the
  // sun); a world takes the change, not the colours: poison stays poison at noon and at midnight.
  const C8 = ['zenith', 'mid', 'low', 'horizon', 'horizonSun', 'glow', 'cloud', 'sun1'], K = SF.SKY_LOOK, lumOf = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  const DAY = [
    [-14, K.Warrior3], [-5, { zenith: [0.006, 0.014, 0.055], mid: [0.018, 0.038, 0.100], low: [0.105, 0.095, 0.135], horizon: [0.330, 0.180, 0.135], horizonSun: [1.000, 0.370, 0.120], glow: [0.350, 0.120, 0.050], cloud: [0.400, 0.210, 0.180], sun1: [2.6, 0.9, 0.22], amb: 3.4, ambSat: 0.62, grade: { ex: 1.15 } }],
    [1, { zenith: [0.012, 0.034, 0.100], mid: [0.036, 0.090, 0.155], low: [0.280, 0.205, 0.180], horizon: [0.700, 0.340, 0.170], horizonSun: [2.200, 0.740, 0.150], glow: [1.600, 0.500, 0.120], cloud: [1.450, 0.520, 0.230], sun1: [3.6, 1.45, 0.42], amb: 2.7, ambSat: 0.60, grade: { ex: 1.05 } }],
    [9, K.Earth3], [17, K.Earth], [27, K.Earth2], [46, K.Warrior], [78, Object.assign({}, K.Warrior, { zenith: [0.022, 0.092, 0.350], sun1: [3.900, 3.700, 3.300] })],
  ];
  const mixLog = (a, b, k) => a.map((v, i) => Math.exp(Math.log(v + 1e-5) * (1 - k) + Math.log(b[i] + 1e-5) * k)), mixN = (a, b, k) => a + (b - a) * k;
  const dayAt = (e) => {
    let i = 0; while (i < DAY.length - 2 && e > DAY[i + 1][0]) i++; const A = DAY[i][1], B = DAY[i + 1][1], k = clamp((e - DAY[i][0]) / (DAY[i + 1][0] - DAY[i][0]), 0, 1), o = {};
    for (const n of C8) o[n] = mixLog(A[n], B[n], k); o.amb = mixN(A.amb, B.amb, k); o.ambSat = mixN(A.ambSat, B.ambSat, k); o.ex = mixN(A.grade.ex, B.grade.ex, k); return o;
  };
  // the circle of the sun over a world: w = 0 rising, pi / 2 noon, pi setting; laid through the world's own light
  const RAD = Math.PI / 180, circle = (L) => {
    const e0 = (L.sunUp || 19.5) * RAD, top = Math.max(58 * RAD, Math.min(82 * RAD, e0 + 6 * RAD)), q = Math.asin(clamp(Math.sin(e0) / Math.sin(top), 0, 1)), w0 = L.am || L.face ? q : Math.PI - q;
    const p = (w) => [Math.cos(w), Math.sin(w) * Math.sin(top), Math.sin(w) * Math.cos(top)], o = p(w0), turn = AZ - Math.atan2(o[2], o[0]), c = Math.cos(turn), s = Math.sin(turn);
    return { own: L.face ? w0 + Math.PI : w0, at: (w) => { const v = p(L.face ? w - Math.PI : w); return [c * v[0] - s * v[2], v[1], s * v[0] + c * v[2]]; } };      // a night's own light is the moon, half a circle away
  };
  SF.hourOf = (look) => (6 + circle(look).own * 12 / Math.PI) % 24;
  SF.lookAtHour = function (look, hour, strength) {
    const k = strength === undefined || strength === null ? 1 : strength, lit = (c) => c.map((v) => v * k);
    if (hour === null || hour === undefined) return Object.assign({}, look, { sun1: lit(look.sun1), sun2: lit(look.sun2) });
    const P = circle(look), d = P.at((hour - 6) * Math.PI / 12), sun = look.face ? d.map((v) => -v) : d, e = Math.asin(clamp(sun[1], -1, 1)) / RAD, moon = e < -1.5, dir = moon ? sun.map((v) => -v) : sun;
    const D = look.day ? Object.assign({}, look, K[look.day], { am: 0 }) : look, N = look.face ? look : D.night ? K[D.night] : null, e0 = D.sunUp, g0 = dayAt(e0), g1 = dayAt(e), hue = D.hue === undefined ? 1 : D.hue, dark = ss(-3, -11, e), out = Object.assign({}, D, { sunAt: dir });
    if (D.airless) { out.sun1 = lit(D.sun1.map((v) => v * ss(-1, 0.6, e))); out.disc1 = D.disc1; if (moon) { out.sunAt = dir; out.sun1 = lit([0.10, 0.12, 0.17].map((v) => v * ss(1.5, 14, -e))); out.disc = [0.001, 0, 0, 0]; out.disc1 = [0, 0, 0]; } return out; }      // no air: a hard day or a black night with a little light of the stars
    for (const n of C8) {
      const c = D[n], l1 = lumOf(g1[n]), l0 = Math.max(lumOf(g0[n]), 1e-5), q = l1 / l0, f = q > 1 ? Math.pow(q, 0.5 + 0.5 * (hue === 1 ? 1 : 0)) : q;
      out[n] = c.map((v, i) => v * f * Math.pow((g1[n][i] / l1) / (g0[n][i] / l0), hue)); if (N && n !== 'sun1') out[n] = mixLog(out[n], N[n], dark);
    }
    out.amb = D.amb * g1.amb / g0.amb; out.ambSat = clamp(D.ambSat * g1.ambSat / g0.ambSat, 0, 1); out.grade = Object.assign({}, D.grade, { ex: D.grade.ex * g1.ex / g0.ex });
    const clear = (D.clouds > 1.4 ? 0.12 : 1) * (D.haze > 1 / 600 ? 0.15 : 1), night = (N || K.Warrior3); out.stars = Math.max((D.stars || 0) * ss(e0 + 14, e0, e), night.stars * dark * clear); out.starLow = mixN(D.starLow || 0, night.starLow, dark);
    out.mist = Math.max((D.mist || 0) * (hour > 9.4 && hour < 18 ? 0.3 : 1), ss(4.2, 5.6, hour) * ss(9.4, 7.0, hour) * 0.70, ss(18.2, 19.6, hour) * ss(23.0, 20.5, hour) * 0.35) * (D.haze > 1 / 900 ? 0.6 : 1);
    out.fill = D.fill.map((v, i) => mixN(v, K.Warrior3.fill[i], dark)); if (D.cold) { out.aurora = dark; out.fill = out.fill.map((v, i) => v + [0.003, 0.016, 0.011][i] * dark); } out.sun2on = moon ? 0 : D.sun2on; out.sun2 = D.sun2.map((v) => v * k * ss(-1.2, 1.5, e));
    if (moon) {
      const m = (D.moonK || 1) * ss(1.5, 14, -e) * Math.min(1, Math.pow(lumOf(D.sun1) / Math.max(lumOf(g0.sun1), 1e-5), 0.7)); out.sun1 = lit(K.Warrior3.sun1.map((v) => v * m)); out.face = 1; out.disc = K.Warrior3.disc; out.disc1 = K.Warrior3.disc1.map((v) => v * (clear < 1 ? 0.35 : 1)); out.glow = mixLog(out.glow, K.Warrior3.glow, 1);
    } else { out.sun1 = lit(out.sun1.map((v) => v * ss(-1.2, 1.5, e))); const w = lumOf(g1.sun1) / Math.max(lumOf(g0.sun1), 1e-5); out.disc1 = D.disc1.map((v, i) => v * Math.pow((g1.sun1[i] / g1.sun1[0]) / (g0.sun1[i] / g0.sun1[0]), hue) * Math.min(1.2, w)); }
    return out;
  };

  // ---- the dome: stars, a planet or moon, the disc with its rays, halo or craters, and the baked clouds over it
  SF.GLSL_HASH = /* glsl */`
    float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise2(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0)), f.x), f.y);
    }
    float fbm2(vec2 p, int oct) {
      float s = 0.0, a = 0.5; mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
      for (int i = 0; i < 7; i++) { if (i >= oct) break; s += noise2(p) * a; p = r * p * 2.03 + 7.1; a *= 0.5; } return s;
    }`;
  // (one text for the picture LOW and HIGH look up, CLOUD_FS, and for ULTRA's dome)
  // ice crystals in the air: the 22 degree ring, red inside, two bright spots level with the sun, a pillar. rgb: light to add, a: how much darker it is inside the ring
  const HALO = /* glsl */`
    vec4 halo(vec3 dir, float a1) {
      vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), uSun1Dir)), b = cross(uSun1Dir, t); vec2 sq = vec2(dot(dir, t), dot(dir, b));
      float q22 = a1 - 0.384, ring = exp(-pow(q22 / (q22 < 0.0 ? 0.006 : 0.030), 2.0)), lev = abs(dir.y - uSun1Dir.y), dog = exp(-pow(lev / 0.022, 2.0)) * exp(-pow((q22 - 0.012) / (q22 < 0.012 ? 0.012 : 0.060), 2.0)) * step(0.02, a1);
      vec3 hue = mix(vec3(1.0, 0.72, 0.50), vec3(0.80, 0.93, 1.10), smoothstep(-0.006, 0.028, q22)), hor = vec3(smoothstep(-0.02, 0.05, dir.y));
      float pil = exp(-abs(sq.x) * 55.0) * exp(-abs(sq.y) * 5.0) * 0.22, par = exp(-pow(lev / 0.010, 2.0)) * 0.05;
      return vec4((hue * (ring * 0.26 + dog * 0.95) + vec3(pil + par)) * hor, 0.10 * smoothstep(0.384, 0.340, a1) * smoothstep(0.02, 0.2, a1));
    }`;
  SF.CLOUD_FS = /* glsl */`
    varying vec2 vUv; uniform vec3 uCloudCol, uAmbUp; uniform float uCloudAmt; uniform vec4 uCloudVol, uBank, uDisc; uniform sampler2D uBankTex;
    ${SF.GLSL_HASH}
    #if SF_TIER < 2
    ${HALO}
    #endif
    float deck(vec2 p) {                                           // long torn bands + a few puffs, wind along x
      vec2 w = vec2(fbm2(p * 0.55 + 3.0, 4), fbm2(p * 0.55 + 11.0, 4)) * 1.5;
      float bands = fbm2(vec2(p.x * 0.34, p.y * 1.35) + w, 7), puffs = fbm2(p * 1.15 + w * 1.4 + 23.0, 7), gate = fbm2(p * 0.16 + 5.0, 3);
      return smoothstep(0.50, 0.84, bands + (gate - 0.5) * 0.55) * 0.75 + smoothstep(0.56, 0.86, puffs + (gate - 0.5) * 0.7) * (uCloudVol.y > 0.0 ? 0.0 : 0.75);      // the puffs are real ones where the world has them (sf_air.js)
    }
    void main() {
      float y = vUv.y * vUv.y, az = (vUv.x - 0.5) * 6.2831853, r = sqrt(max(1.0 - y * y, 0.0));
      vec3 dir = vec3(cos(az) * r, y, sin(az) * r);
      vec2 p = dir.xz / (y + 0.11) * 1.25 + vec2(uTime * 0.0035, -uTime * 0.0016), s = normalize(uSun1Dir.xz);
      float d = deck(p), fade = smoothstep(0.012, 0.10, y);
      float occ = deck(p + s * 0.10) * 0.55 + deck(p + s * 0.26) * 0.45;                  // thickness toward the sun
      float lit = exp(-occ * 1.9), d1 = max(dot(dir, uSun1Dir), 0.0);
      float a = dot(normalize(dir.xz + 1e-5), s) * 0.5 + 0.5;
      vec3 belly = mix(uAmbUp * 0.75, uSkyM * 0.7 + uSkyL * 0.15, 0.45);                   // the shaded side has the colour of the sky's own light
      vec3 rim = uCloudCol * mix(0.42, 0.85, a * a) + uSkyG * (pow(d1, 5.0) * 0.8 + pow(d1, 40.0) * 2.2);
      vec3 c = mix(belly, rim, lit * (0.35 + 0.65 * (1.0 - smoothstep(0.5, 1.4, d))));
      c = mix(skyBase(dir), c, smoothstep(0.0, 0.22, y));                                // low clouds sink into the haze
      float k = clamp(d * uCloudAmt + (uCloudAmt - 1.0) * 0.25, 0.0, 1.0) * fade * min(0.88, 0.88 * uCloudAmt); vec4 o = vec4(c * k, k);
      float up = asin(y) / uBank.y; if (uBank.x > 0.0 && up < 1.0) o += textureLod(uBankTex, vec2(vUv.x, up), 0.0) * (1.0 - o.a);      // the far banks stand behind all that (sf_air.js)
    #if SF_TIER < 2
      // LOW and HIGH look their whole upper sky up in here instead of reckoning it for every point of the screen (DOME_FS): nothing of it moves there but stars and northern lights. a: how much cloud hides what stands behind it
      vec3 sky = skyBase(dir); if (uDisc.z > 0.0) { vec4 h = halo(dir, acos(clamp(dot(dir, uSun1Dir), -1.0, 1.0))) * uDisc.z; sky = (sky + h.rgb) * (1.0 - h.a); } if (uRainbow.y > 0.0) sky += rainbow(dir) * uSunCol * uRainbow.y;
      o.rgb += sky * (1.0 - o.a);
    #endif
      gl_FragColor = o;
    }`;
  // the sky and the land as surfaces mirror them (uSkyTex, layout: sf_light.js): the clouds' panorama over the sky, and eight balls
  // blurred by roughness (64 looks each, spread like the highlight of such a surface). uLand: what the land throws back up
  SF.SKYTEX_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uClouds, uCloudPan; uniform vec3 uLand;
    vec3 around(vec3 d, float lod) {
      vec3 c = skyBase(vec3(d.x, max(d.y, 0.0), d.z)); if (d.y > 0.0) { vec4 k = textureLod(uClouds, vec2(atan(d.z, d.x) / 6.2831853 + 0.5, sqrt(d.y)), lod);
      #if SF_TIER < 2
        c = k.rgb;
      #else
        c = c * (1.0 - k.a) + k.rgb;
      #endif
        k = textureLod(uCloudPan, vec2(atan(d.z, d.x) / 6.2831853 + 0.5, sqrt(d.y)), 0.0); c = c * k.a + k.rgb; }
      return min(mix(c, uLand, smoothstep(0.01, -0.10, d.y)), vec3(12.0));
    }
    void main() {
      vec2 p = floor(vUv * vec2(2048.0, 320.0));
      if (p.y > 63.5) { float v = (p.y - 64.0) / 255.0, y = v * v, r = sqrt(max(1.0 - y * y, 0.0)), a = ((p.x + 0.5) / 2048.0 - 0.5) * 6.2831853; gl_FragColor = vec4(around(vec3(cos(a) * r, y, sin(a) * r), 1.0), 1.0); return; }
      float lev = floor(p.x / 256.0), a = (mod(p.x, 256.0) / 255.0 - 0.5) * 6.2831853, y = p.y / 63.0 * 2.0 - 1.0, r = sqrt(max(1.0 - y * y, 0.0)), ro = (lev + 1.0) / 8.0, a2 = pow(ro, 4.0), w = 0.0;
      vec3 N = vec3(cos(a) * r, y, sin(a) * r), T = normalize(cross(abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), N)), B = cross(N, T), s = vec3(0.0);
      for (int i = 0; i < 64; i++) {
        float u = (float(i) + 0.5) / 64.0, f = float(i) * 2.39996323, ct = sqrt((1.0 - u) / (1.0 + (a2 - 1.0) * u)), st = sqrt(1.0 - ct * ct); vec3 H = (T * cos(f) + B * sin(f)) * st + N * ct, L = 2.0 * dot(N, H) * H - N; float nl = dot(N, L);
        if (nl > 0.0) { s += around(L, 2.0 + 4.0 * ro) * nl; w += nl; }
      }
      gl_FragColor = vec4(s / max(w, 1e-3), 1.0);
    }`;
  // northern lights: curtains that hang in folds along a wavering line, green below, violet where they end; a look through CURTAIN heights. n: noise 0..1
  SF.GLSL_AURORA = /* glsl */`
    #ifndef CURTAIN
    #define CURTAIN 18
    #endif
    uniform highp sampler3D uNoise3;
    vec3 aurora(vec3 d, float n) {
      vec3 c = vec3(0.0); float t = uTime * 0.010; if (d.y < 0.015) return c;
      for (int i = 0; i < CURTAIN; i++) {
        float f = (float(i) + n) / float(CURTAIN); vec2 p = d.xz / (d.y + 0.10) * (1.0 + 0.85 * f); vec3 q = vec3(p.x * 0.050 + t * 0.30, p.y * 0.030, t * 0.22); float w = textureLod(uNoise3, q, 0.0).g, v = textureLod(uNoise3, q * 2.7 + 0.31, 0.0).g;
        float x = p.y * 0.42 + p.x * 0.10 + (w - 0.5) * 7.5 + (v - 0.5) * 2.2, l = abs(fract(x * 0.36) - 0.5) * 2.0 / 0.36, ray = textureLod(uNoise3, vec3(p.x * 0.42 + w, t * 1.4, 0.7), 0.0).g;
        c += mix(vec3(0.08, 1.00, 0.46), vec3(0.42, 0.20, 0.95), f * f) * exp(-l * l * 5.0) * exp(-f * 2.2) * (0.25 + 1.5 * smoothstep(0.32, 0.72, ray)) * smoothstep(0.30, 0.55, textureLod(uNoise3, vec3(p * 0.021, 0.2 + t * 0.1), 0.0).g);
      }
      return c * (smoothstep(0.015, 0.16, d.y) * 1.71 / float(CURTAIN));
    }`;
  SF.DOME_FS = /* glsl */`
    varying vec2 vNdc; uniform mat4 uInvViewProj; uniform sampler2D uClouds, uCloudPan; uniform float uMirror, uSunDisc, uSkyPx, uStars, uStarLow, uSun2On, uSunFace, uAurora; uniform vec3 uDisc1, uDisc2, uMoonCol; uniform vec4 uMoon, uDisc;
    ${SF.GLSL_HASH}
    #if SF_TIER > 1
    ${HALO}
    #endif
    #if SF_TIER > 1
    ${SF.GLSL_AURORA}
    #else
    uniform sampler2D uAuroraTex;      // LOW and HIGH look them up in a small picture that sf_air.js renews strip by strip
    #endif
    // is this side nearer than r (radians) to that one? The dear parts (discs, rays, a planet) are reckoned only where they are
    bool by(vec3 d, vec3 to, float r) { return 2.0 - 2.0 * dot(d, to) < r * r; }
    void main() {
      vec4 fw = uInvViewProj * vec4(vNdc, 1.0, 1.0);
      vec3 dir = normalize(fw.xyz / fw.w - cameraPosition), col = vec3(0.0); vec4 c = vec4(0.0); vec2 at = vec2(0.0); if (dir.y > 0.0) at = vec2(atan(dir.z, dir.x) / 6.2831853 + 0.5, sqrt(dir.y));
      float glare = mix(0.36, 0.54, uStarLow); bool sun = by(dir, uSun1Dir, uDisc.x + glare), moon = uMoon.w > 0.0 && by(dir, uMoon.xyz, uMoon.w * 2.6 + 0.02), two = uSun2On > 0.0 && by(dir, uSun2Dir, 0.12);
      // c: the clouds with what they let through; col: what stands behind them
    #if SF_TIER < 2
      if (dir.y > 0.0) { c = textureLod(uClouds, at, 0.0); if (sun || moon || two) { col = airSky(dir); c.rgb = max(c.rgb - col * (1.0 - c.a), 0.0); } } else col = SKY_OR_LAND(dir);      // (the whole sky is in that picture: CLOUD_FS)
    #else
      col = SKY_OR_LAND(dir); if (dir.y > 0.0) c = textureLod(uClouds, at, 0.0);
    #endif
      float lowS = mix(0.10, -0.02, uStarLow);
      if (dir.y > lowS && uStars > 0.0) {                                                  // stars, high up only (Death: down to the horizon)
        vec2 sp = dir.xz / (dir.y + 0.55) * 150.0, si = floor(sp), sf = fract(sp) - 0.5; float sv = hash21(si);
        if (sv > 1.0 - 0.018 * min(uStars, 2.5)) {
          vec2 o = (vec2(hash21(si + 7.0), hash21(si + 13.0)) - 0.5) * 0.7; float mag = pow(fract(sv * 91.7), 5.0);
          float tw = 0.7 + 0.3 * sin(uTime * (1.5 + 3.0 * mag) + sv * 900.0);
          col += mix(vec3(0.75, 0.85, 1.1), vec3(1.15, 0.9, 0.75), fract(sv * 37.0)) * exp(-dot(sf - o, sf - o) * 130.0) * (0.10 + 1.6 * mag) * tw * smoothstep(lowS, mix(0.62, 0.12, uStarLow), dir.y) * min(uStars, 1.6);
        }
      }
    #if SF_TIER > 1
      if (uAurora > 0.0) col += aurora(dir, fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) * uAurora;
    #else
      if (uAurora > 0.0 && dir.y > 0.0) col += textureLod(uAuroraTex, at, 0.0).rgb * uAurora;
    #endif
      float hide = 0.0;      // how much of the sun's own disc is here: a cloud before it hides it less than the sky
      // a planet or moon in the sky (Death): lit from sun 1, a thin bright limb of air, a ring on the big one
      if (moon) {
        float am = acos(clamp(dot(dir, uMoon.xyz), -1.0, 1.0)), dm = 1.0 - smoothstep(uMoon.w - uSkyPx * 1.5, uMoon.w + uSkyPx * 1.5, am);
        vec3 mt = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon.xyz)), mb = cross(uMoon.xyz, mt); vec2 q = vec2(dot(dir - uMoon.xyz, mt), dot(dir - uMoon.xyz, mb)) / uMoon.w;
        vec3 sn = normalize(mt * q.x + mb * q.y - uMoon.xyz * sqrt(max(1.0 - dot(q, q), 0.0)));      // the side that looks at us
        float ln = dot(sn, uSun1Dir), lit = smoothstep(-0.10, 0.9, ln), lat = q.y + q.x * 0.22, w1 = fbm2(vec2(lat * 9.0, q.x * 1.6 + 4.0), 5);
        float band = 0.55 + 0.45 * sin(lat * 21.0 + w1 * 5.0) * (0.6 + 0.4 * w1); vec3 mc = mix(uMoonCol * 0.42, uMoonCol * vec3(1.05, 1.25, 1.5), band * 0.8) * (0.004 + 1.15 * lit);
        float edge = sqrt(max(1.0 - dot(q, q), 0.0)); mc += vec3(1.0, 0.55, 0.28) * pow(1.0 - edge, 4.0) * smoothstep(-0.25, 0.5, ln) * 1.1;
        col = mix(col, mc, dm); col += vec3(1.0, 0.45, 0.20) * exp(-max(am - uMoon.w, 0.0) * 95.0) * (1.0 - dm) * smoothstep(-0.3, 0.6, dot(normalize(mt * q.x + mb * q.y), uSun1Dir)) * 0.30;      // its thin air
        float rr = length(vec2(q.x * 0.96 + q.y * 0.28, (q.y * 0.96 - q.x * 0.28) * 4.2)), ring = smoothstep(1.32, 1.40, rr) * (1.0 - smoothstep(2.02, 2.12, rr)) * step(0.12, uMoon.w) * (0.45 + 0.55 * noise2(vec2(rr * 26.0, 3.0))) * (1.0 - 0.85 * smoothstep(0.03, 0.01, abs(rr - 1.74)));
        float front = step(0.0, -(q.y * 0.96 - q.x * 0.28)), shad = 1.0 - 0.92 * smoothstep(1.02, 0.94, length(vec2(q.x, q.y) - vec2(dot(uSun1Dir, mt), dot(uSun1Dir, mb)) * -0.9)) * (1.0 - front);
        col = mix(col, uMoonCol * vec3(0.75, 0.95, 1.15) * 0.62 * shad, ring * 0.62 * (1.0 - dm * (1.0 - front)));
      }
      if (two) { const float R2 = 0.013; float a2 = acos(clamp(dot(dir, uSun2Dir), -1.0, 1.0)); col = mix(col, uDisc2, (1.0 - smoothstep(R2 - uSkyPx, R2 + uSkyPx, a2)) * 0.94 * uSunDisc); col += uDisc2 * exp(-max(a2 - R2, 0.0) * 60.0) * 0.10 * uSunDisc; }
    #if SF_TIER > 1
      if (uDisc.z > 0.0 && dir.y > -0.02) { vec4 h = halo(dir, acos(clamp(dot(dir, uSun1Dir), -1.0, 1.0))); col = (col + h.rgb * uDisc.z * uSunDisc) * (1.0 - h.a * uDisc.z); }
    #endif
      if (sun) {
        float a1 = acos(clamp(dot(dir, uSun1Dir), -1.0, 1.0)), R1 = uDisc.x, disc1 = 1.0 - smoothstep(R1 - uSkyPx, R1 + uSkyPx, a1), e = max(a1 - R1, 0.0);
        vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), uSun1Dir)), b = cross(uSun1Dir, t); vec2 sq = vec2(dot(dir, t), dot(dir, b)); float an = atan(sq.y, sq.x);
        float rays = pow(abs(cos(an * 4.0 + 0.4)), 60.0) * 0.9 + pow(abs(cos(an * 7.0 - 0.9)), 34.0) * 0.45 + pow(abs(sin(an * 12.0 + 2.0)), 16.0) * 0.16;
        col += max(uSkyG, uDisc1 * 0.035) * (exp(-e * 26.0) * 0.95 * uDisc.w + rays * exp(-e * 17.0) * 1.05 * uDisc.y) * uSunDisc * smoothstep(glare - 0.005, glare * 0.7, e);
        vec3 face = uDisc1 * (1.0 - 0.28 * pow(min(a1 / R1, 1.0), 6.0));
        if (uSunFace > 0.5 && disc1 > 0.0) {                                               // the full moon: dark seas, bright rays, a soft edge
          vec2 q = sq / R1; float sea = smoothstep(0.42, 0.62, fbm2(q * 1.7 + 9.3, 5)), cr = fbm2(q * 7.0 + 2.0, 4), ray = pow(noise2(vec2(atan(q.y + 0.42, q.x + 0.12) * 5.0, 2.0)), 3.0) * exp(-length(q + vec2(0.12, 0.42)) * 1.8);
          face = uDisc1 * (0.52 - 0.27 * sea + 0.16 * (cr - 0.5) + 0.45 * ray) * mix(1.0, 0.75, pow(min(a1 / R1, 1.0), 4.0));
        }
        col = mix(col, face, disc1 * uSunDisc); hide = disc1 * (1.0 - uSunFace);
      }
      col = col * (1.0 - c.a * mix(1.0, 0.45, hide)) + c.rgb;
    #if SF_TIER > 0
      if (uMirror > 0.5 && dir.y > 0.0) { c = textureLod(uCloudPan, at, 0.0); col = col * c.a + c.rgb; }      // the picture in the water has no clouds of its own
    #endif
      gl_FragColor = vec4(col, 1.0);
    }`;
})(typeof window !== 'undefined' ? window : globalThis);
