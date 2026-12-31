// sf_space_sky.js — the skies of space (block E, invented look: the original has a black picture with dots). One row per mission in SF.SPACE_SKY:
// a nebula one looks into, stars, a sun, worlds near enough to feel their size, and the light all of them throw on the hulls. Nothing is loaded:
// the card draws every sky once when the map is built (gas into a cube, each world into a picture of its own), a frame only shows them.
//
//   SF.spaceLook('M/2')                 a finished look for gfx.setLook (the row, its light, no haze, no clouds)
//   SF.gfx.space                        SF.SpaceSky: look(L) (from gfx.setLook), mirror(renderer, target) (what hulls reflect), update(camera, time)
//
// Directions in the rows are [compass, height] in degrees: 0 = -Z, 90 = +X, 180 = +Z, as a ship's heading; so a row can be laid out from the
// heading a mission starts with. Sizes of worlds are the radius in degrees. Colours are linear light, as in SF.SKY_LOOK.
(function (root) {
  'use strict';
  const SF = root.SF, RAD = Math.PI / 180;
  const at = (az, el) => [Math.cos(el * RAD) * Math.sin(az * RAD), Math.sin(el * RAD), -Math.cos(el * RAD) * Math.cos(az * RAD)];
  SF.skyDir = at;

  // ---- one row per mission ------------------------------------------------------------------------------------------------
  //   sun      { at, col: its light, face: brightness of the disc, r: radius in degrees, corona, glare }     back: a second, weak light [az, el, r, g, b]
  //   gas      { size: how fine the lumps, warp, thread: 0 clouds .. 1 threads, seed, level, gain, glow: light of its own, thick: how much it hides,
  //              thin, deep: colours of thin and dense gas, dust: what it swallows of red, green, blue, belt: [az, el of the pole, width, level],
  //              spots: [[az, el, width in degrees, level, r, g, b]..], lamps: [[az, el, distance, reach, r, g, b]..] young stars inside,
  //              form: which cloud it is (else seed; the belt goes by seed). Chosen by eye from a dozen: where the holes and arches stand is luck
  //              clump { from, wide, more, dense }: the dust in it: from how thick a cloud on, how soft its edge, how much of it, how black
  //              hollow { r, deep, draw, dark, open, wide }: what a young star has blown free round itself: how wide, how empty, how far its walls are drawn out toward the star, how much
  //              the dust keeps from its light, how clear the window is through which we look in, and its width in degrees
  //              shine { smoke, skin, veil, rim }: what glows: the body of a cloud, lit dust, the thin gas round it, the edge between the two      sheet { n, at, wide, col }: the threads }
  //   milky    { pole, width, core, cool, warm }        the band of far stars; stars: { n, blue: 0 warm .. 1 blue, far: how bright, groups: [[az, el, width, n]..] }
  //   worlds   [{ kind, at, r, ... }]                   see BODY; ring { of: index, tilt: [az, el] of its pole, from, to, col, dense, seed }
  //   mounts   [[az, el, r]..] mountains of the belt, far beyond its rocks: they move against the sky as slowly as their size says
  //   motes    [r, g, b, cover]: the dust near the ship, if not a pale one in the colour of the sun
  //   veil     [cool, warm, cover]: the lights at the edge of the field (sf_space_marks.js), if not the usual blue and violet; cover: they darken what is behind (white sky)
  //   gas.base light that is everywhere behind the gas (a sky without black)     worlds[].dusk 0: no red where its day ends, fill: light on its night side
  //   rock     { a, b: its two colours, glint: of its crystals, vein: light in its cracks, veins: how many, ice: how many of them are ice (0..1), metal, rough }
  //   belt     the shape of the dust and rubble between the rocks: sf_space_belt.js (each of the four maps has its own: thin, thick, torn, islands)
  //   dust     { col, sun, len: how far one sees in the layer of the rocks, y, h }                      shade: strength of the light from the sky; fill
  const SKY = SF.SPACE_SKY = {
    // a calm golden giant; the rocks one flies through are crumbs of its ring, which goes over one's head
    'T/8': { sun: { at: [112, 24], col: [4.3, 3.75, 2.95], face: 60, r: 0.75, corona: 1, glare: 1 }, back: [292, -12, 0.16, 0.22, 0.40],
      gas: { size: 1.25, warp: 0.45, thread: 0.25, seed: 3.1, form: 17.84, level: -0.51, gain: 1.9, glow: 0.06, thick: 1.0, thin: [0.16, 0.26, 0.52], deep: [0.62, 0.36, 0.26], dust: [0.9, 1.2, 1.7],
        belt: [60, 38, 0.42, 0.24], spots: [[300, 12, 34, 0.16, 0.50, 0.55, 1.0], [150, -25, 28, 0.08, 1.0, 0.7, 0.5]], lamps: [[312, 16, 1.2, 9, 0.30, 0.42, 0.85], [285, 2, 1.7, 12, 0.60, 0.40, 0.30], [40, 40, 1.4, 14, 0.22, 0.26, 0.5]] },
      milky: { pole: [60, 38], width: 0.20, core: [330, 12], cool: [0.030, 0.036, 0.055], warm: [0.075, 0.055, 0.036] }, stars: { n: 1, blue: 0.5, far: 1 },
      worlds: [{ kind: 'gas', at: [207, 12], r: 16, pole: [160, 66], seed: 2.0, turb: 1.0, pal: [[0.50, 0.30, 0.15], [0.86, 0.62, 0.36], [0.96, 0.82, 0.58], [0.72, 0.45, 0.24], [0.98, 0.90, 0.72], [0.60, 0.36, 0.20]], air: [0.95, 0.70, 0.42], high: 0.020 },
        { kind: 'moon', at: [150, 26], r: 1.5, pole: [0, 80], seed: 7, pal: [[0.30, 0.27, 0.24], [0.62, 0.58, 0.52]] }],
      ring: { of: 0, pole: [150, 72], from: 1.32, to: 2.95, col: [0.46, 0.39, 0.30], dense: 0.8, seed: 5 },
      mounts: [[148, 3.2, 6.5], [236, -4, 4.6], [171, -2.2, 1.9], [25, 4.5, 9], [318, -3.5, 3.4], [82, 1, 2.6]],
      rock: { a: [0.058, 0.044, 0.034], b: [0.190, 0.148, 0.102], glint: [1.0, 0.95, 0.8], rough: 0.88 },
      belt: { way: [1, 0, 0, 1], lanes: 9, sharp: 1.3, bend: 0.022, thread: 0.95, clump: 0.25, base: 0.16, mid: 34, rough: 0.8, shade: 3, plume: 0.7, stones: 1.3 },      // thin and flat with fine grooves, as the ring it comes from
      dust: { col: [0.026, 0.023, 0.026], sun: [0.600, 0.460, 0.310], len: 820, y: 28, h: 26 }, shade: 1.55, fill: [0.030, 0.034, 0.048], grade: { ex: 1.0, sat: 1.02, lo: [1.0, 1.0, 1.03], hi: [1.02, 1.0, 0.98] } },
    // a nursery of blue stars: pillars of gas with bright rims, young suns everywhere, a blue world
    'E/2': { sun: { at: [246, 30], col: [3.5, 4.0, 4.9], face: 70, r: 0.45, corona: 0.8, glare: 1.2 }, back: [70, 8, 0.30, 0.22, 0.52],
      gas: { size: 1.45, warp: 0.5, thread: 0.30, seed: 11.7, form: 3.1, level: -0.515, gain: 2.2, glow: 0.03, thick: 2.2, thin: [0.16, 0.40, 1.0], deep: [0.46, 0.30, 0.86], dust: [1.3, 1.1, 0.9],
        belt: [120, 55, 0.62, 0.17], spots: [[196, 14, 26, 0.12, 0.7, 0.9, 1.2], [20, -10, 40, 0.10, 0.9, 0.5, 1.1]], lamps: [[192, 17, 1.05, 10, 0.75, 1.05, 1.8], [214, 7, 1.35, 14, 0.55, 0.75, 1.5], [165, 26, 1.6, 12, 0.50, 0.65, 1.3], [236, -8, 1.5, 14, 0.8, 0.45, 1.1], [18, 5, 1.3, 9, 0.75, 0.45, 1.2], [95, 20, 1.7, 9, 0.35, 0.6, 1.2]] },
      milky: { pole: [120, 55], width: 0.26, core: [200, 10], cool: [0.022, 0.034, 0.064], warm: [0.030, 0.034, 0.056] }, stars: { n: 1.3, blue: 0.9, far: 1.3, groups: [[192, 17, 9, 160], [214, 7, 7, 90], [165, 26, 8, 80], [18, 5, 12, 120]] },
      worlds: [{ kind: 'terra', at: [146, -7], r: 11, pole: [130, 62], seed: 4.4, sea: 0.56, cloud: 0.50, size: 1.5, pal: [[0.010, 0.045, 0.16], [0.03, 0.16, 0.34], [0.10, 0.16, 0.20], [0.20, 0.24, 0.28], [0.40, 0.42, 0.46], [0.8, 0.9, 1.0]], air: [0.30, 0.55, 1.2], high: 0.022 }],
      mounts: [[212, 2.6, 5.4], [176, -3.6, 2.4], [246, -5, 7.5], [20, 3.5, 8], [330, -2, 3], [84, 2, 3.6]],
      rock: { a: [0.036, 0.044, 0.062], b: [0.118, 0.146, 0.186], glint: [0.8, 0.95, 1.3], ice: 0.45, rough: 0.72 },
      belt: { way: [1, 2, 0, 1], lanes: 4, sharp: 0.8, bend: 0.10, thread: 0.35, clump: 0.4, base: 0.30, mid: 36, rough: 0.9, plume: 2.2, isle: 0.35, stones: 0.9 },
      dust: { col: [0.020, 0.028, 0.050], sun: [0.220, 0.310, 0.480], len: 480, y: 28, h: 42 }, shade: 1.15, fill: [0.024, 0.034, 0.056], grade: { ex: 1.0, sat: 1.05, lo: [0.98, 1.0, 1.04], hi: [1.0, 1.0, 1.0] } },
    // rust: smoke of a dead world, its sun behind it like a lamp behind a dirty curtain
    'E/12': { sun: { at: [246, 13], col: [4.4, 2.35, 1.05], face: 26, r: 1.3, corona: 0.7, glare: 1.6 }, back: [80, 20, 0.30, 0.10, 0.05],
      gas: { size: 1.15, warp: 0.55, thread: 0.18, seed: 23.5, form: 84.17, level: -0.42, gain: 2.2, glow: 0.09, hollow: { dark: 0.3, open: 0.2 }, shine: { smoke: 0.5, skin: 0.25, veil: 0.9, rim: 6 }, thick: 2.2, thin: [0.95, 0.42, 0.15], deep: [0.52, 0.15, 0.06], dust: [0.75, 1.4, 2.2],
        belt: [200, 70, 0.85, 0.10], spots: [[300, 8, 50, 0.06, 1.0, 0.8, 0.6], [246, 13, 22, 0.02, 1.2, 0.9, 0.6]], lamps: [[246, 13, 1.9, 9, 1.7, 0.72, 0.24], [322, 12, 1.5, 14, 0.55, 0.15, 0.05], [120, -5, 1.4, 9, 0.45, 0.14, 0.06], [30, 30, 1.8, 9, 0.40, 0.18, 0.10]] },
      milky: { pole: [200, 70], width: 0.3, core: [300, 0], cool: [0.020, 0.012, 0.008], warm: [0.040, 0.020, 0.010] }, stars: { n: 0.55, blue: 0.15, far: 0.8 },
      worlds: [{ kind: 'broken', at: [319, 11], r: 14, pole: [300, 60], seed: 8.2, hit: [-0.62, 0.42, 0.72], pal: [[0.10, 0.055, 0.04], [0.34, 0.17, 0.10], [0.50, 0.28, 0.17], [1.7, 0.33, 0.045], [4.2, 1.6, 0.34], [0.2, 0.1, 0.06]], air: [0.9, 0.35, 0.12], high: 0.03 }],
      mounts: [[268, 2.2, 5], [342, -4.5, 6.6], [300, -3, 2], [120, 4, 9], [60, -3, 3.4], [205, 1.5, 3]],
      rock: { a: [0.040, 0.023, 0.017], b: [0.155, 0.080, 0.047], glint: [1.0, 0.6, 0.3], vein: [2.2, 0.50, 0.07], veins: 0.55, rough: 0.90 },
      belt: { way: [1, 1, 0, 1], lanes: 3, sharp: 0.7, bend: 0.13, thread: 0.18, clump: 0.35, base: 0.46, mid: 44, rough: 1.0, far: 1050, high: 1, shade: 5, plume: 1.7, stones: 0.8 },      // thick: smoke that rises in towers
      dust: { col: [0.030, 0.013, 0.008], sun: [0.520, 0.230, 0.095], len: 520, y: 28, h: 58 }, shade: 0.65, fill: [0.044, 0.028, 0.022], grade: { ex: 1.0, sat: 0.98, lo: [1.03, 1.0, 0.97], hi: [1.02, 1.0, 0.96] } },
    // a net of green light, thrown by a star that burst
    'M/2': { sun: { at: [140, 34], col: [3.35, 3.9, 3.35], face: 50, r: 0.55, corona: 0.8, glare: 0.9 }, back: [300, -10, 0.10, 0.34, 0.22],
      gas: { size: 1.55, warp: 0.55, thread: 1.0, seed: 37.9, form: 54.69, level: -0.70, gain: 2.6, glow: 0.05, clump: { dense: 20 }, shine: { smoke: 0.5, skin: 0.1, veil: 0.05, rim: 5 }, sheet: { n: 1.5, at: 0.03, wide: 0.007, col: [0.25, 1.0, 0.65] }, thick: 0.5, thin: [0.10, 0.80, 0.42], deep: [0.32, 0.95, 0.52], dust: [1.6, 0.7, 1.1],
        belt: [310, 30, 0.9, 0.06], spots: [[228, 20, 42, 0.09, 0.8, 1.1, 0.9], [60, -20, 40, 0.05, 0.4, 0.9, 1.3]], lamps: [[228, 20, 1.3, 7, 0.60, 1.10, 0.84], [260, -4, 1.4, 9, 0.18, 0.75, 0.5], [190, 34, 1.5, 9, 0.18, 0.60, 0.7], [60, -18, 1.4, 7, 0.12, 0.45, 0.6], [340, 30, 1.4, 9, 0.35, 0.60, 0.2]] },
      milky: { pole: [310, 30], width: 0.22, core: [228, 20], cool: [0.012, 0.030, 0.026], warm: [0.026, 0.038, 0.024] }, stars: { n: 0.9, blue: 0.6, far: 1, groups: [[228, 20, 5, 60]] },
      worlds: [{ kind: 'pulsar', at: [228, 20], r: 7 }, { kind: 'moon', at: [186, 9], r: 4.2, pole: [170, 70], seed: 19, pal: [[0.10, 0.12, 0.11], [0.30, 0.34, 0.30]] }],
      mounts: [[204, -1.5, 3], [250, 3, 6.4], [160, -4, 5.5], [40, 4, 8.5], [320, -3, 3.2], [95, 1.5, 2.4]],
      rock: { a: [0.026, 0.032, 0.030], b: [0.095, 0.114, 0.104], glint: [0.5, 1.6, 1.0], vein: [0.10, 1.15, 0.62], veins: 0.7, rough: 0.82 },
      belt: { way: [3, 1, 2, 1], lanes: 4, sharp: 1.25, bend: 0.15, thread: 1.7, clump: 0.2, base: 0.06, mid: 62, rough: 1.15, shade: 3, plume: 0.45, stones: 0.9 },      // torn to threads, high and low
      dust: { col: [0.012, 0.034, 0.026], sun: [0.190, 0.360, 0.250], len: 520, y: 28, h: 24 }, shade: 1.9, fill: [0.024, 0.040, 0.036], grade: { ex: 1.0, sat: 1.02, lo: [0.98, 1.02, 1.0], hi: [1.0, 1.0, 1.0] } },
    // nowhere: no star near, the galaxy as the one far light below
    'M/5': { sun: { at: [7, -17], col: [1.75, 1.95, 2.45], face: 0, r: 0.1, corona: 0, glare: 0 }, back: [185, 30, 0.10, 0.05, 0.05],
      gas: { size: 0.9, warp: 0.6, thread: 0.1, seed: 41.3, level: -0.62, gain: 1.0, glow: 0.010, thick: 0.6, thin: [0.18, 0.20, 0.34], deep: [0.22, 0.16, 0.22], dust: [1, 1.1, 1.3], belt: [0, 90, 0.5, 0.0], spots: [[190, 40, 40, 0.22, 0.5, 0.2, 0.25]], lamps: [[190, 40, 1.6, 5, 0.14, 0.04, 0.05]] },
      milky: { pole: [0, 90], width: 0.2, core: [0, 0], cool: [0, 0, 0], warm: [0, 0, 0] }, stars: { n: 0.10, blue: 0.4, far: 0.35 },
      worlds: [{ kind: 'galaxy', at: [7, -17], r: 25, pole: [330, 44], seed: 3, pal: [[1.0, 0.80, 0.55], [0.45, 0.62, 1.1], [1.0, 0.35, 0.45], [0.10, 0.06, 0.05], [0.7, 0.8, 1.2], [0, 0, 0]] },
        { kind: 'galaxy', at: [292, 22], r: 3.2, pole: [250, 20], seed: 9, pal: [[0.9, 0.7, 0.5], [0.5, 0.55, 0.9], [0.8, 0.3, 0.3], [0.1, 0.06, 0.05], [0.6, 0.6, 1.0], [0, 0, 0]] }],
      mounts: [[334, 4, 5.2], [36, 2, 3], [300, -3, 7.5], [180, 4, 8], [120, -3, 3.5], [78, 5, 2.2]],
      rock: { a: [0.036, 0.037, 0.042], b: [0.130, 0.130, 0.142], glint: [0.9, 1.0, 1.2], rough: 0.90 },
      belt: { way: [1, 0, 1, 1], lanes: 2, sharp: 0.5, bend: 0.16, thread: 0.6, clump: 0.3, base: 0.30, mid: 26, rough: 0.8, far: 1300, plume: 0.2, stones: 0.55 },
      dust: { col: [0.010, 0.012, 0.019], sun: [0.085, 0.100, 0.155], len: 620, y: 28, h: 26 }, shade: 2.6, fill: [0.030, 0.033, 0.046], grade: { ex: 1.05, sat: 0.92, lo: [0.98, 1.0, 1.04], hi: [1.0, 1.0, 1.02] } },
    // the friendly place that lies: a lovely world in front, a red dark behind one's back
    'M/6': { sun: { at: [318, 27], col: [4.1, 3.9, 3.45], face: 60, r: 0.6, corona: 0.9, glare: 1 }, back: [150, 12, 0.36, 0.12, 0.12],
      gas: { size: 1.05, warp: 0.45, thread: 0.12, seed: 52.8, form: 25.21, level: -0.48, gain: 1.9, glow: 0.045, thick: 1.7, thin: [0.35, 0.62, 0.72], deep: [0.80, 0.52, 0.62], dust: [1, 1, 1],
        belt: [230, 80, 0.6, 0.05], spots: [[228, 24, 52, 0.12, 0.8, 1.2, 1.15], [45, 2, 46, 0.15, 1.3, 0.14, 0.10]], lamps: [[262, 30, 1.4, 6, 0.55, 0.75, 0.80], [196, 14, 1.5, 7, 0.75, 0.50, 0.62], [45, 0, 1.5, 9, 0.62, 0.07, 0.04], [70, -12, 1.6, 9, 0.5, 0.05, 0.05], [15, 22, 1.7, 9, 0.35, 0.05, 0.07]] },
      milky: { pole: [230, 80], width: 0.24, core: [228, 10], cool: [0.024, 0.034, 0.042], warm: [0.042, 0.032, 0.036] }, stars: { n: 0.85, blue: 0.5, far: 1 },
      worlds: [{ kind: 'terra', at: [238, -6], r: 24, pole: [200, 58], seed: 13.3, sea: 0.50, cloud: 0.52, size: 1.25, pal: [[0.05, 0.26, 0.34], [0.20, 0.58, 0.58], [0.34, 0.58, 0.34], [0.62, 0.72, 0.48], [0.82, 0.72, 0.66], [0.95, 0.97, 1.0]], air: [0.42, 0.95, 1.10], high: 0.022 },
        { kind: 'moon', at: [206, 24], r: 2.2, pole: [90, 60], seed: 5, pal: [[0.46, 0.40, 0.42], [0.80, 0.74, 0.74]] }],
      mounts: [[196, 1.5, 4.2], [280, 3, 6], [165, -3, 7], [45, 3.5, 8.5], [100, -3, 3], [330, 1.5, 2.6]],
      rock: { a: [0.050, 0.043, 0.043], b: [0.155, 0.133, 0.124], glint: [1.0, 1.0, 1.0], rough: 0.88 },
      belt: { way: [1, -1, 0, 1], lanes: 3, sharp: 0.6, bend: 0.05, thread: 0.45, clump: 0.4, base: 0.36, mid: 18, rough: 0.6, far: 1300, plume: 0.3, stones: 0.8 },
      dust: { col: [0.030, 0.035, 0.040], sun: [0.400, 0.380, 0.350], len: 760, y: 28, h: 30 }, shade: 0.92, fill: [0.032, 0.038, 0.044], grade: { ex: 1.0, sat: 1.02, lo: [1.0, 1.0, 1.02], hi: [1.0, 1.0, 1.0] } },
    // home, at night, burning: the lights of its towns, fires where they were hit, the sun about to rise over it
    'M/11': { sun: { at: [22, 19.5], col: [4.6, 3.7, 2.7], face: 70, r: 0.5, corona: 1, glare: 1.5 }, back: [215, 28, 0.30, 0.42, 0.72],
      gas: { size: 1.2, warp: 0.45, thread: 0.25, seed: 64.2, form: 47.32, level: -0.50, gain: 1.8, glow: 0.04, thick: 0.9, thin: [0.14, 0.24, 0.55], deep: [0.44, 0.24, 0.30], dust: [1.0, 1.2, 1.5],
        belt: [290, 40, 0.42, 0.20], spots: [[200, 30, 40, 0.10, 0.6, 0.8, 1.2]], lamps: [[205, 34, 1.4, 8, 0.35, 0.50, 0.95], [150, 20, 1.5, 10, 0.5, 0.35, 0.40], [320, 45, 1.6, 10, 0.25, 0.3, 0.6]] },
      milky: { pole: [290, 40], width: 0.20, core: [210, 20], cool: [0.026, 0.032, 0.050], warm: [0.060, 0.044, 0.034] }, stars: { n: 1, blue: 0.5, far: 1 },
      worlds: [{ kind: 'terra', at: [8, -15], r: 33, pole: [330, 64], seed: 21.6, sea: 0.51, cloud: 0.55, size: 1.7, towns: 1, fires: 1, pal: [[0.012, 0.045, 0.12], [0.03, 0.12, 0.22], [0.08, 0.15, 0.06], [0.22, 0.20, 0.10], [0.34, 0.28, 0.20], [0.85, 0.90, 0.95]], air: [0.28, 0.55, 1.25], high: 0.016 },
        { kind: 'moon', at: [336, 30], r: 2.6, pole: [40, 70], seed: 3, pal: [[0.26, 0.26, 0.27], [0.62, 0.61, 0.60]] }],
      mounts: [[325, 3, 5], [48, 4, 3.2], [286, -3.5, 7], [180, 3, 8.5], [130, -3, 3.5], [90, 2, 2.4]],
      rock: { a: [0.042, 0.042, 0.044], b: [0.145, 0.136, 0.126], glint: [1.0, 0.95, 0.85], rough: 0.90 },
      belt: { way: [1, 3, 0, 1], lanes: 3, sharp: 1.1, bend: 0.04, thread: 0.8, clump: 0.6, base: 0.26, mid: 22, rough: 0.8, plume: 0.2, stones: 1.35 },
      dust: { col: [0.018, 0.024, 0.040], sun: [0.520, 0.390, 0.270], len: 480, y: 28, h: 26 }, shade: 1.7, fill: [0.036, 0.046, 0.070], grade: { ex: 1.0, sat: 1.0, lo: [0.98, 1.0, 1.04], hi: [1.02, 1.0, 0.98] } },
    // white and clean, like a room where something is tried out
    'M/12': { sun: { at: [94, 42], col: [4.3, 4.45, 4.7], face: 60, r: 0.6, corona: 0.5, glare: 1.2 }, back: [270, 10, 0.34, 0.38, 0.46],
      gas: { size: 0.62, warp: 0.34, thread: 0.0, seed: 71.4, form: 69.43, level: -0.42, gain: 1.5, glow: 0.15, thick: 0.30, clump: { dense: 16 }, hollow: { deep: 0.10, open: 0.10, dark: 0.35 }, shine: { smoke: 0.6, skin: 0.30, veil: 0.10, rim: 2.2 }, base: [0.44, 0.475, 0.52], thin: [0.70, 0.80, 0.94], deep: [0.92, 0.95, 1.0], dust: [1.12, 1.0, 0.90],
        belt: [180, 80, 1.1, 0.02], spots: [[184, 8, 60, 0.10, 1, 1.02, 1.05], [0, 30, 50, -0.16, 0.9, 1, 1.1]], lamps: [[188, 16, 1.5, 4, 0.60, 0.68, 0.80], [120, 30, 1.6, 5, 0.45, 0.52, 0.62], [270, 0, 1.5, 5, 0.32, 0.38, 0.50]] },
      milky: { pole: [180, 80], width: 0.4, core: [180, 0], cool: [0, 0, 0], warm: [0, 0, 0] }, stars: { n: 0.10, blue: 0.8, far: 0.8 },
      worlds: [{ kind: 'terra', at: [207, 13], r: 9.5, pole: [240, 50], seed: 33.0, sea: 0.30, cloud: 0.50, size: 1.3, cracks: 1, dusk: 0, fill: [2.6, 2.9, 3.3], pal: [[0.50, 0.66, 0.78], [0.62, 0.76, 0.86], [0.80, 0.87, 0.92], [0.92, 0.95, 0.98], [0.98, 0.99, 1.0], [1, 1, 1]], air: [0.45, 0.60, 0.80], high: 0.008 }],
      mounts: [[156, 2.8, 6], [226, -3, 4], [184, -2.5, 1.8], [30, 4, 9], [300, -3, 3.6], [96, 1.5, 3]],
      rock: { a: [0.030, 0.034, 0.042], b: [0.115, 0.128, 0.150], glint: [1.0, 1.1, 1.3], ice: 0.3, rough: 0.55 },
      belt: { way: [1, 0, 0, 1], lanes: 2, sharp: 0.5, bend: 0.16, thread: 0, clump: 0.2, base: 0.46, mid: 24, rough: 0.7, plume: 0.9, stones: 0.7 },
      veil: [[0.10, 0.26, 0.46], [0.26, 0.18, 0.46], 4.5], motes: [0.055, 0.065, 0.085, 0.62], dust: { col: [0.360, 0.385, 0.425], sun: [0.420, 0.430, 0.450], len: 420, y: 28, h: 36 }, shade: 1.25, fill: [0.03, 0.034, 0.04], grade: { ex: 1.40, sat: 0.86, lo: [1.0, 1.0, 1.02], hi: [1.0, 1.0, 1.01] } },
    // the place of E/2, later: the young stars have gone out, a black world stands before the sun
    'H/8': { sun: { at: [181.5, 21.5], col: [2.9, 2.75, 3.1], face: 60, r: 0.5, corona: 1.6, glare: 1.0 }, back: [30, 30, 0.26, 0.22, 0.60],
      gas: { size: 1.45, warp: 0.5, thread: 0.35, seed: 11.7, form: 32.58, level: -0.525, gain: 2.0, glow: 0.03, shine: { smoke: 0.32, skin: 0.11, veil: 0.32, rim: 3.4 }, thick: 2.3, thin: [0.13, 0.15, 0.62], deep: [0.30, 0.16, 0.52], dust: [1.2, 1.2, 1.0],
        belt: [120, 55, 0.62, 0.15], spots: [[196, 14, 34, 0.05, 0.8, 0.7, 1.2]], lamps: [[214, 7, 1.35, 9, 0.30, 0.30, 0.95], [18, 5, 1.3, 7, 0.40, 0.24, 0.85], [95, 20, 1.7, 9, 0.16, 0.22, 0.70], [270, 40, 1.6, 9, 0.20, 0.16, 0.6]] },
      milky: { pole: [120, 55], width: 0.24, core: [200, 10], cool: [0.014, 0.016, 0.042], warm: [0.018, 0.016, 0.036] }, stars: { n: 0.7, blue: 0.7, far: 0.7, groups: [[18, 5, 12, 50]] },
      worlds: [{ kind: 'terra', at: [189, 13], r: 12, pole: [130, 62], seed: 4.4, sea: 0.56, cloud: 0.50, size: 1.5, pal: [[0.010, 0.03, 0.10], [0.02, 0.08, 0.20], [0.05, 0.07, 0.10], [0.10, 0.11, 0.14], [0.2, 0.2, 0.24], [0.5, 0.6, 0.8]], air: [0.55, 0.60, 1.40], high: 0.030 }],
      mounts: [[152, -2.5, 4.6], [222, 3, 6.8], [172, -4, 1.8], [20, 4, 8], [320, -3, 3.2], [84, 2, 2.6]],
      rock: { a: [0.028, 0.028, 0.046], b: [0.100, 0.097, 0.145], glint: [0.8, 0.8, 1.5], ice: 0.25, rough: 0.72 },
      belt: { way: [1, 2, 0, 1], lanes: 4, sharp: 1.0, bend: 0.14, thread: 0.5, clump: 0.5, base: 0.32, mid: 40, plume: 1.0, isle: 0.6, stones: 0.9 },
      dust: { col: [0.014, 0.014, 0.040], sun: [0.300, 0.280, 0.400], len: 480, y: 28, h: 38 }, shade: 1.6, fill: [0.036, 0.036, 0.070], grade: { ex: 1.05, sat: 1.0, lo: [0.98, 0.98, 1.05], hi: [1.0, 1.0, 1.0] } },
    // their heart: a red giant that fills half of the sky
    'H/10': { sun: { at: [204, 15], col: [4.6, 1.95, 0.80], face: 0, r: 5, corona: 0, glare: 0 }, back: [60, 26, 0.34, 0.42, 0.66],
      gas: { size: 1.1, warp: 0.55, thread: 0.30, seed: 83.6, form: 32.58, level: -0.48, gain: 1.9, glow: 0.05, thick: 1.6, thin: [0.95, 0.26, 0.09], deep: [0.55, 0.10, 0.06], dust: [0.6, 1.4, 2.0],
        belt: [90, 65, 0.7, 0.12], spots: [[60, 20, 40, 0.08, 0.35, 0.55, 1.3]], lamps: [[204, 15, 1.7, 4, 1.5, 0.42, 0.12], [140, 10, 1.4, 8, 0.6, 0.16, 0.06], [60, 24, 1.4, 8, 0.18, 0.30, 0.70], [300, 0, 1.5, 8, 0.55, 0.13, 0.07]] },
      milky: { pole: [90, 65], width: 0.26, core: [60, 10], cool: [0.022, 0.016, 0.020], warm: [0.040, 0.018, 0.012] }, stars: { n: 0.6, blue: 0.3, far: 0.9 },
      worlds: [{ kind: 'giant', at: [204, 15], r: 27, seed: 6, pal: [[0.045, 0.004, 0.001], [0.26, 0.022, 0.004], [0.80, 0.095, 0.014], [1.65, 0.33, 0.045], [2.9, 0.95, 0.17], [0.55, 0.055, 0.010]] },
        { kind: 'moon', at: [170, 9], r: 2.0, pole: [0, 80], seed: 14, pal: [[0.20, 0.17, 0.16], [0.40, 0.34, 0.30]] }],
      mounts: [[141, 2.5, 5.6], [248, -3, 4.2], [182, -3.4, 2.4], [20, 4, 8.5], [300, -2, 3], [90, 2, 3.6]],
      rock: { a: [0.034, 0.024, 0.022], b: [0.125, 0.072, 0.054], glint: [1.0, 0.6, 0.4], vein: [1.9, 0.30, 0.04], veins: 0.35, rough: 0.90 },
      belt: { way: [1, 0, 0, 1], lanes: 6, sharp: 1.2, bend: 0.05, thread: 1.2, clump: 0.3, base: 0.22, mid: 40, rough: 0.9, plume: 0.9 },
      dust: { col: [0.060, 0.018, 0.010], sun: [0.440, 0.145, 0.055], len: 420, y: 28, h: 36 }, shade: 1.13, fill: [0.036, 0.030, 0.040], grade: { ex: 0.98, sat: 1.0, lo: [1.02, 1.0, 1.0], hi: [1.02, 1.0, 0.97] } },
    // everything at once, round a hole that bends the light: the place their cloak comes from
    'H/12': { sun: { at: [282, 26], col: [3.6, 3.9, 4.5], face: 60, r: 0.5, corona: 0.9, glare: 1.1 }, back: [10, 14, 0.62, 0.40, 0.20],
      gas: { size: 1.35, warp: 0.6, thread: 0.45, seed: 97.1, form: 54.69, level: -0.475, gain: 2.2, glow: 0.05, thick: 1.4, thin: [0.24, 0.50, 0.95], deep: [0.85, 0.32, 0.42], dust: [1.0, 1.2, 1.4],
        belt: [100, 40, 0.65, 0.14], spots: [[60, 10, 34, 0.10, 0.4, 1.2, 0.8], [330, -10, 34, 0.10, 1.4, 0.6, 0.7], [180, 20, 50, 0.08, 0.8, 0.5, 1.4]], lamps: [[8, 18, 1.8, 5, 1.0, 0.60, 0.25], [330, -6, 1.3, 9, 0.9, 0.28, 0.38], [58, 14, 1.4, 9, 0.18, 0.80, 0.55], [282, 26, 1.6, 9, 0.35, 0.55, 1.1], [180, 20, 1.4, 8, 0.45, 0.25, 0.95], [120, -15, 1.5, 9, 0.7, 0.3, 0.2]] },
      milky: { pole: [100, 40], width: 0.24, core: [8, 18], cool: [0.022, 0.030, 0.048], warm: [0.062, 0.042, 0.034] }, stars: { n: 1.3, blue: 0.55, far: 1.2, groups: [[330, -6, 9, 80], [58, 14, 9, 80]] },
      worlds: [{ kind: 'hole', at: [8, 18], r: 5.4, pole: [352, 78], out: 22 }, { kind: 'gas', at: [312, -2], r: 7.5, pole: [330, 50], seed: 31, turb: 1.6, pal: [[0.14, 0.06, 0.20], [0.40, 0.20, 0.50], [0.75, 0.45, 0.70], [0.28, 0.14, 0.42], [0.90, 0.65, 0.75], [0.2, 0.1, 0.3]], air: [0.70, 0.45, 1.0], high: 0.02 },
        { kind: 'galaxy', at: [70, 40], r: 6, pole: [40, 10], seed: 5, pal: [[1.0, 0.8, 0.6], [0.5, 0.6, 1.1], [1.0, 0.4, 0.5], [0.1, 0.06, 0.05], [0.7, 0.8, 1.2], [0, 0, 0]] }],
      mounts: [[340, -3, 3.2], [36, 2.4, 5.4], [282, 3, 6.6], [180, 4, 9], [120, -3, 3.4], [78, -1, 2.2]],
      rock: { a: [0.032, 0.027, 0.038], b: [0.115, 0.094, 0.122], glint: [0.9, 0.8, 1.4], vein: [0.55, 0.22, 1.35], veins: 0.6, metal: 0.15, rough: 0.74 },
      belt: { way: [1, 0, 0, 1], lanes: 4, sharp: 1.0, bend: 0.05, thread: 1.0, clump: 0.4, base: 0.26, mid: 34, plume: 0.6, swirl: [[0.53, 0.45, 0.48, 0.85]] },
      dust: { col: [0.026, 0.026, 0.038], sun: [0.300, 0.320, 0.380], len: 460, y: 28, h: 34 }, shade: 1.24, fill: [0.032, 0.034, 0.048], grade: { ex: 1.0, sat: 1.05, lo: [1.0, 1.0, 1.02], hi: [1.0, 1.0, 1.0] } },
    // the battle: a clear cold night with a comet
    'D/1': { sun: { at: [286, 8], col: [4.2, 4.1, 3.9], face: 60, r: 0.6, corona: 0.9, glare: 1 }, back: [90, 10, 0.20, 0.26, 0.44],
      gas: { size: 1.2, warp: 0.45, thread: 0.3, seed: 108.4, form: 17.84, level: -0.585, gain: 1.6, glow: 0.04, shine: { veil: 0.6, rim: 7 }, thick: 0.9, thin: [0.10, 0.28, 0.42], deep: [0.30, 0.30, 0.50], dust: [1, 1.1, 1.3],
        belt: [30, 25, 0.40, 0.22], spots: [], lamps: [[330, 40, 1.4, 9, 0.20, 0.40, 0.55], [160, 10, 1.5, 9, 0.35, 0.28, 0.5], [90, 60, 1.6, 9, 0.2, 0.3, 0.5]] },
      milky: { pole: [30, 25], width: 0.20, core: [100, 30], cool: [0.036, 0.044, 0.066], warm: [0.080, 0.062, 0.046] }, stars: { n: 1.5, blue: 0.5, far: 1.2 },
      worlds: [{ kind: 'comet', at: [12, 21], r: 30, pal: [[0.55, 0.85, 1.25], [1.0, 0.86, 0.62], [0.35, 0.9, 0.75], [0, 0, 0], [0, 0, 0], [0, 0, 0]] }, { kind: 'moon', at: [334, 6], r: 5.5, pole: [300, 65], seed: 27, pal: [[0.24, 0.25, 0.28], [0.60, 0.61, 0.64]] }],
      mounts: [[24, 2, 4.2], [308, -3, 6], [352, -2.4, 1.8], [180, 4, 9], [120, -3, 3.4], [78, 1, 5]],
      rock: { a: [0.022, 0.026, 0.034], b: [0.078, 0.090, 0.110], glint: [0.9, 1.0, 1.2], ice: 0.34, rough: 0.68 },
      belt: { way: [1, 0, 1, 1], lanes: 2, sharp: 0.35, bend: 0.10, thread: 0.25, clump: 0.9, base: 0.40, mid: 30, rough: 0.9, plume: 0.5, isle: 1, stones: 1.15 },      // islands round the heaps of rocks, nothing between them
      dust: { col: [0.014, 0.019, 0.030], sun: [0.170, 0.190, 0.230], len: 430, y: 28, h: 32 }, shade: 1.63, fill: [0.030, 0.036, 0.050], grade: { ex: 1.0, sat: 0.98, lo: [0.99, 1.0, 1.03], hi: [1.0, 1.0, 1.0] } },
  };
  SF.spaceRow = (id) => SKY[id] || SKY['T/8'];

  // ---- noise ----------------------------------------------------------------------------------------------------------------
  // N: three smooth noises at once, read from a cube of whole-number hashes the card fills once (64 a side: it repeats, nobody sees it on a ball)
  const HASH = /* glsl */`precision highp float; precision highp int; uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }`;
  const CELLS_FS = HASH + /* glsl */`uniform int uZ; void main() { gl_FragColor = vec4(vec3(pcg(uvec3(uvec2(gl_FragCoord.xy), uint(uZ)) + 77u) >> 8u) / 16777216.0, 1.0); }`;
  const NOISE = /* glsl */`
    precision highp float; precision highp int; precision highp sampler3D; uniform sampler3D uN3;
    vec3 H(ivec3 p) { return texelFetch(uN3, p & 63, 0).xyz; }
    vec3 N(vec3 p) { vec3 g = floor(p), f = p - g; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return textureLod(uN3, (g + f + 0.5) / 64.0, 0.0).xyz; }
    // the same without the card's own blending (it knows 256 steps between two texels: a fine edge would show them), made of slopes instead of heights: crisper. For ULTRA's fine sizes
    #if SF_TIER > 1
    vec3 FINE(vec3 p) { vec3 g = floor(p), f = p - g, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), r = vec3(0.5); ivec3 i = ivec3(g); for (int k = 0; k < 8; k++) { ivec3 o = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 h = H(i + o) * 2.0 - 1.0, d = f - vec3(o), w = mix(1.0 - u, u, vec3(o)); r += vec3(dot(h, d), dot(h.yzx * vec3(1.0, -1.0, 1.0), d), dot(h.zxy * vec3(-1.0, 1.0, 1.0), d)) * (w.x * w.y * w.z * 1.25); } return r; }
    #else
    #define FINE N
    #endif
    const mat3 TURN = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
    vec3 fbm(vec3 p, int oct) { vec3 s = vec3(0.0); float a = 0.5, n = 0.0; for (int k = 0; k < oct; k++) { s += a * N(p); n += a; a *= 0.5; p = TURN * p * 2.03 + 7.13; } return s / n; }`;
  const VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

  // ---- the gas: one march through a cloud for every direction -----------------------------------------------------------------
  // What a cloud is made of follows from how thick it is. Its thin outside glows where the young stars in it shine; inside is dust, which hides what is behind it, is lit on its skin
  // and dark within; and between the clouds hang sheets as thin as the skin of a bubble: seen from the front hardly there, seen along their folds the fine bright threads of every nebula.
  // Every young star has blown itself a hollow (uHol), and what stands at its wall is drawn out toward it.
  // uShade: how much light of each lamp gets to every place, past the dust that stands between (a block of texels, painted first; lamps 0..3 below, 4 and 5 above)
  const GASWHERE = /* glsl */`
    #if SF_TIER > 1
    #define ROUGH 0.62
    #else
    #define ROUGH 0.68
    #endif
    uniform int uOct, uLamps; uniform vec4 uA, uB, uBand, uSpot[4], uSpotC[4], uLamp[6], uCore, uD, uHol; uniform vec3 uLampC[6], uDust; uniform float uThick; uniform vec2 uOpen;
    // how much gas there is that way, and its tint
    float level(vec3 d, out vec3 tint) {
      float lev = uB.x + (uBand.w > 0.0 ? uCore.w * exp(-pow(dot(d, uBand.xyz) / uBand.w, 2.0)) : 0.0); tint = vec3(1.0);
      for (int k = 0; k < 4; k++) { float q = uSpotC[k].w == 0.0 ? 0.0 : exp((dot(d, uSpot[k].xyz) - 1.0) * uSpot[k].w); lev += uSpotC[k].w * q; tint = mix(tint, uSpotC[k].rgb, q); } return lev;
    }
    // and on the way to each young star it is thinner (uOpen), so that one looks into its hollow through a hole with dark edges
    float window(vec3 d, float r) { float o = 0.0; for (int k = 0; k < uLamps; k++) { float L = length(uLamp[k].xyz); o += exp((dot(d, uLamp[k].xyz / L) - 1.0) * uOpen.y) * smoothstep(L + 0.12, L - 0.18, r); } return min(o, 1.0) * uOpen.x; }
    // x how thick (0.5 on the average, before the level), y and z two other patterns of the same place; f: the same three with their coarse half only: the sheets lie where they pass a number
    vec3 gas(vec3 p, int oct, out vec3 f) {
      float gone = 0.0; vec3 q = p; for (int k = 0; k < uLamps; k++) { vec3 v = p - uLamp[k].xyz; float R = uHol.x / sqrt(uLamp[k].w), l = length(v) + 1e-4; gone += exp(-l * l / (R * R)); q -= v / l * uHol.z * (clamp(l, 0.7 * R, 1.9 * R) - 0.7 * R); }
      q = TURN * q;      // (askew: the noise has its planes, and an upright one stood in the sky like an edge)
      vec3 w = N(q * uA.x * 0.8 + uA.w) * 2.0 - 1.0; w += N(q * uA.x * 1.9 - uA.w) - 0.5; w += (N(q * uA.x * 4.7 + w * 0.5 + 2.7) - 0.5) * 0.6; w += (FINE(q * uA.x * 11.0 + w * 0.8) - 0.5) * 0.25;
      vec3 s = (q * uA.x + w * uA.y) * 1.9 + uA.w, o = vec3(0.0); float a = 0.5, n = 0.0; f = vec3(0.5);
      for (int k = 0; k < oct; k++) { vec3 v = k < 3 ? N(s) : FINE(s); float r = 1.0 - abs(v.y * 2.0 - 1.0); o += a * vec3(mix(v.x, r * r * 0.92, uA.z), v.z, v.y); n += a; if (k == 4) f = o / n; a *= k < 3 ? mix(0.55, 0.62, uA.z) : ROUGH; s = TURN * s * 2.03 + 3.7; }
      o /= n; o.x -= uHol.y * gone; return o;
    }
    float dusty(float s, float y) { return smoothstep(uD.x, uD.x + uD.y, s) * smoothstep(0.40, 0.56, y + uD.z); }`;
  const SHADE_FS = /* glsl */`
    varying vec2 vUv; uniform float uZ; uniform int uWalk;
    void main() {
      float z = uZ * 2.0, hi = step(1.0, z); vec3 p = (vec3(vUv, z - hi) * 2.0 - 1.0) * 2.4, f, tint; vec4 T = vec4(1.0); int from = hi > 0.5 ? 4 : 0;
      for (int k = 0; k < 4; k++) {
        if (from + k >= uLamps) break; vec3 v = uLamp[from + k].xyz - p; float q = length(v), od = 0.0, ds = q / float(uWalk); v /= max(q, 1e-3);
        for (int i = 0; i < uWalk; i++) { vec3 x = p + v * ((float(i) + 0.5) * ds); float r = length(x), u = (r - 0.55) / 1.75, e = pow(abs(u * 2.0 - 1.0), 3.0); if (u < 0.0 || u > 1.0) continue; vec3 g = gas(x, 4, f); float s = g.x + level(x / r, tint) - window(x / r, r) - e * 0.30, d = max(s, 0.0); od += (d * (0.30 + 7.0 * d) * uB.y * 4.0 + dusty(s, g.y) * uD.w * 0.5) * ds; }
        T[k] = exp(-od * uThick * uHol.w);
      }
      gl_FragColor = T;
    }`;
  // one picture is a side of the cube (rgb: its light and the band of far stars behind it), another one has a point for every star: how much of its light comes through (uRow: how many in a line)
  const GAS_VS = /* glsl */`
    varying vec3 vDir; uniform vec3 uFx, uFy, uFz; uniform vec2 uRow;
    void main() { if (uRow.x > 0.0) { int w = int(uRow.x); gl_Position = vec4((vec2(ivec2(gl_VertexID % w, gl_VertexID / w)) + 0.5) / uRow * 2.0 - 1.0, 0.0, 1.0); gl_PointSize = 1.0; vDir = position; } else { gl_Position = vec4(position.xy, 0.0, 1.0); vDir = uFz + uFx * position.x + uFy * position.y; } }`;
  const GAS_FS = /* glsl */`
    varying vec3 vDir; uniform vec2 uRow; uniform int uSteps; uniform float uLeast; uniform vec3 uPart;      // uPart: from where to where, z: 1 = with what lies behind it all
    uniform vec4 uMilky, uSheet, uSheetC, uE; uniform vec3 uThin, uDeep, uCool, uWarm, uBase; uniform float uFar; uniform highp sampler3D uShade;
    // a sheet crossed between two steps: its light is taken as a sum over the way, so no step shows
    float sheet(float a, float b, float w) { float d = b - a; if (abs(d) < w * 0.05) { float c = 1.0 / cosh(a / w); return c * c; } return w * (tanh(b / w) - tanh(a / w)) / d; }
    #if SF_TIER > 1
    const int PARTS = 4;
    #else
    const int PARTS = 3;
    #endif
    void main() {
      vec3 d = normalize(vDir), tint, f, f0 = vec3(0.0); float lev = level(d, tint), least = 1.75 / float(uSteps), star = uRow.x > 0.0 ? length(vDir) : 9.0, stop = min(star, uPart.y), t = star < 2.5 ? 0.55 : uPart.x - (uPart.x < 0.6 ? least * 0.6 * H(ivec3(d * 4096.0)).x : 0.0), was = 0.0, s0 = -1.0, y0 = 0.5; vec3 T = vec3(1.0), C = vec3(0.0);
      for (int i = 0; i < uSteps * 2; i++) {
        float u = (t - 0.55) / 1.75, e = pow(abs(u * 2.0 - 1.0), 3.0); vec3 p = d * t, g = gas(p, uOct, f); float s = g.x + lev - window(d, t) - e * 0.30, top = max(s, s0);
        if (i > 0 && top > -0.24) {
          vec3 l = vec3(uB.z), dir = vec3(0.0), q3 = p / 4.8 + 0.5; float all = 1e-5; vec4 S0 = textureLod(uShade, vec3(q3.xy, clamp(q3.z, 0.01, 0.99) * 0.5), 0.0), S1 = uLamps > 4 ? textureLod(uShade, vec3(q3.xy, clamp(q3.z, 0.01, 0.99) * 0.5 + 0.5), 0.0) : vec4(1.0);
          for (int k = 0; k < uLamps; k++) { vec3 v = uLamp[k].xyz - p; float q = dot(v, v), w = 1.0 / (0.012 + q * uLamp[k].w), sh = k < 4 ? S0[k] : S1[k - 4]; vec3 li = uLampC[k] * pow(vec3(sh), uDust) * w * 0.30; float m = dot(li, vec3(0.33)); l += li; all += m; dir += v * m / sqrt(q + 1e-4); }
          float re = 1.0, one = length(dir) / all;      // (one: how much of the light comes from one side)
          if (top > 0.0 && one > 0.02) {      // less gas toward the light: this side is lit, the other one lies in the shade (ULTRA asks on two scales: hills, and the folds on them)
            vec3 ff, n = dir / (one * all);
          #if SF_TIER > 1
            float up = (g.x - gas(p + n * 0.035, uOct - 2, ff).x) * 9.0 + (g.x - gas(p + n * 0.010, uOct, ff).x) * 16.0;
          #else
            float up = (g.x - gas(p + n * 0.028, uOct - 1, ff).x) * 15.0;
          #endif
            re = clamp(1.0 + smoothstep(0.0, 0.5, one) * up, 0.08, 4.0);
          }
          float hot = smoothstep(0.10, 1.2, dot(l, vec3(0.33))), h = was / float(PARTS); vec3 c = l * (0.55 + 0.9 * g.z) * tint;      // (hot: near a star the gas is torn into its atoms: the colour of the thin gas; farther off the other one)
          // between the last place and this one everything is taken as changing evenly: so an edge lies where it is, however long the step
          for (int j = 0; j < PARTS; j++) {
            float x = (float(j) + 0.5) / float(PARTS), a = mix(s0, s, x), y = mix(y0, g.y, x), m = max(a, 0.0), den = m * (0.30 + 7.0 * m) * uB.y, du = dusty(a, y) * uD.w, rim = (a - uD.x * 0.6) / (uD.y * 0.8);
            vec3 k = uDust * (den * 9.0 * uE.x + du) * uThick, em = c * mix(uThin, uDeep, smoothstep(0.05, 0.60, den * 0.7 + (y - 0.5) * 0.8 + 0.25 - 0.4 * hot)) * (re * (den * 5.0 + du * uE.y + exp(-rim * rim) * uE.w) + smoothstep(-0.20, 0.06, a) * (1.0 - e) * uE.z), thru = exp(-k * h);
            C += T * em * (1.0 - thru) / max(k, 1e-4); T *= thru;
          }
          if (uSheet.x > 0.0) { float a = sheet(f0.y, f.y - uSheet.y, uSheet.z) * smoothstep(0.42, 0.60, g.z) + 0.7 * sheet(f0.z, f.z - uSheet.y, uSheet.z) * smoothstep(0.45, 0.62, f.x); C += T * l * uSheetC.rgb * tint * (a * was * uSheet.x * (1.0 - e) * (0.5 + 1.0 * g.x)); }
        }
        if (t >= stop || max(T.r, max(T.g, T.b)) < uLeast) break; was = min(least * clamp(abs(s - uD.x) * uSheetC.w, 0.35, 1.6), stop - t + 1e-5); s0 = s; y0 = g.y; f0 = f - uSheet.y; t += was;
      }
      if (uRow.x > 0.0) { gl_FragColor = vec4(T, 1.0); return; }
      if (uPart.z < 0.5) { gl_FragColor = vec4(C, dot(T, vec3(0.3334))); return; }      // (the near half: its light, and how much comes through)
      C += T * uBase;      // (a sky that is light all over)
      // far behind: the band of stars too many to count, with its own dark lanes
      if (uMilky.w > 0.0) {
        vec3 w = fbm(d * 2.6 + uA.w, 4) - 0.5; float h = dot(d, uMilky.xyz) / uMilky.w + w.x * 1.1, b = exp(-h * h), core = exp((dot(d, uCore.xyz) - 1.0) * 5.0); vec3 f = fbm(d * 7.0 + w * 1.5, uOct + 1);
        float lane = smoothstep(0.44, 0.68, f.y + 0.16 * exp(-h * h * 7.0)) * exp(-h * h * 2.2), dots = 0.90 + 4.2 * pow(N(d * uFar).x, 7.0) * b;
        C += T * mix(uCool, uWarm, clamp(core * 1.2 + (f.z - 0.5), 0.0, 1.0)) * (b * (0.35 + 1.5 * f.x * f.x * 2.0) * (1.0 + 1.6 * core) * dots + 0.05) * mix(vec3(1.0), vec3(0.22, 0.12, 0.07), lane);
      }
      gl_FragColor = vec4(C * (1.0 + (H(ivec3(d * 8192.0) + 9) - 0.5) * vec3(0.016, 0.016, 0.032)), 1.0);      // (the picture has 6 digits for red and green and 5 for blue: a soft blue would show steps)
    }`;

  // ---- the worlds: each a picture of its own, drawn once from where we stand -----------------------------------------------------
  // rgb is already multiplied by a (how much it hides). uC the way to it, uDist how many of its own radii away, uRot its axis
  // ULTRA draws some of them anew in every frame instead (LIVE), with the same shader: uLive: the time, how far the world has turned, how far its clouds, how strong its northern lights
  const BODY = /* glsl */`
    varying vec2 vUv; uniform vec3 uC, uT, uB, uSun, uSunC, uSky, uAir, uPal[6]; uniform float uHalf, uDist, uPx, uHigh, uSeed; uniform mat3 uRot; uniform vec4 uK, uK2, uLive; uniform int uOct;
    vec3 spun(vec3 s, float a) { float c = cos(a), n = sin(a); return vec3(s.x * c + s.z * n, s.y, s.z * c - s.x * n); }
   
    vec3 ramp(float t) { t = clamp(t, 0.0, 0.9999) * 5.0; int i = int(t); return mix(uPal[i], uPal[i + 1], smoothstep(0.0, 1.0, t - float(i))); }`;
  // a ball: surface(place on the ball, normal, way of the eye, light on it, facing) and its air
  const BALL = /* glsl */`
    void main() {
      vec2 q = vUv * 2.0 - 1.0; vec3 rd = normalize(uC + (uT * q.x + uB * q.y) * uHalf), c = uC * uDist; float b = dot(c, rd); vec3 m = rd * b - c; float h = length(m), cov = smoothstep(1.0 + uPx, 1.0 - uPx, h); vec3 col = vec3(0.0);
      if (h < 1.0 + uPx * 2.0) { vec3 n = normalize(rd * (b - sqrt(max(1.0 - h * h, 0.0))) - c); col = surface(n * uRot, n, rd, dot(n, uSun), max(-dot(n, rd), 0.0)) * cov; }
      float o = max(h - 1.0, 0.0), nl = dot(m / max(h, 1e-4), uSun), day = smoothstep(-0.30, 0.35, nl), fw = pow(max(dot(rd, uSun), 0.0), 7.0);      // air beyond the edge: lit by day, and all round when the sun stands behind
      col += (uAir * day * 0.55 + mix(uAir, vec3(1.0, 0.62, 0.35) * dot(uAir, vec3(0.5)), 0.35) * fw * 1.9) * uSunC * (exp(-o / (uHigh * 0.7)) * 1.15 + exp(-o / (uHigh * 2.6)) * 0.13) * (1.0 - cov) * smoothstep(uHigh * 9.0, uHigh * 5.0, o); col += uAir * exp(-o / (uHigh * 0.35)) * 0.045 * (1.0 - cov) * step(0.0001, uAir.g);
      gl_FragColor = vec4(max(col, 0.0), cov);
    }`;
  const AIR = /* glsl */`
    vec3 veil(vec3 col, vec3 rd, float nl, float nv) {      // the air over the disc: blue to the edge, red where the day ends
      float rim = pow(1.0 - nv, 3.2), day = smoothstep(-0.16, 0.34, nl), fw = pow(max(dot(rd, uSun), 0.0), 7.0);
      col = mix(col, uAir * uSunC * (0.30 * day + 0.9 * fw * smoothstep(-0.6, 0.2, nl)), clamp(rim * (0.25 + 0.75 * day) + 0.10 * day, 0.0, 0.9) * uK2.w); col += uAir * pow(1.0 - nv, 7.0) * 0.045 * uK2.w;
      return col + mix(vec3(1.0, 0.30, 0.10), vec3(1.0, 0.62, 0.34), smoothstep(-0.10, 0.10, nl)) * uSunC * exp(-pow((nl + 0.005) / 0.085, 2.0)) * (0.007 + rim * 0.24) * uK2.w * (1.0 - uK2.z);
    }`;
  const KIND = {
    // bands that flow past each other, and storms that turn in them
    gas: AIR + /* glsl */`
    uniform vec4 uStorm[5]; uniform vec3 uRingN; uniform vec2 uRingR; uniform sampler2D uProf;
    vec3 surface(vec3 s, vec3 n, vec3 rd, float nl, float nv) {
      s = spun(s, uLive.y); float eye = 0.0; vec3 s0 = s;
      for (int i = 0; i < 5; i++) { vec3 a = uStorm[i].xyz, d = s - a; float e = dot(d, d) + 2.6 * d.y * d.y; e /= uStorm[i].w * uStorm[i].w; float an = (i % 2 == 0 ? 5.0 : -4.2) * exp(-e * 1.3), c = cos(an); s = s * c + cross(a, s) * sin(an) + a * dot(a, s) * (1.0 - c); eye += exp(-e * 2.8) * (i == 0 ? 1.0 : 0.5); }
      vec3 w = N(s * vec3(2.4, 8.0, 2.4) + uSeed) - 0.5; w += (N(s * vec3(6.0, 19.0, 6.0) + w * 1.6 + uSeed) - 0.5) * 0.55; w += (N(s * vec3(15.0, 40.0, 15.0) + w * 2.2 + uLive.x * 0.004) - 0.5) * 0.30; w += (N(s * vec3(38.0, 90.0, 38.0) + w * 3.0 - uLive.x * 0.007) - 0.5) * 0.16;
      float lat = s.y + w.x * 0.050 * uK.x; vec3 b1 = N(vec3(lat * 6.5, uSeed, 0.5)), b2 = N(vec3(lat * 17.0, 3.5, uSeed)), b3 = N(vec3(lat * 46.0, uSeed + 9.0, 1.5));
      vec3 st = fbm(vec3(s.x * 3.0, lat * 34.0, s.z * 3.0) + w * vec3(1.6, 3.0, 1.6) * uK.x + uSeed, uOct); float v = b1.x * 0.62 + b2.x * 0.32 + b3.x * 0.14 + (st.x - 0.5) * 0.42 - 0.04;
      vec3 a = ramp(v); a = mix(a, uPal[4] * vec3(1.05, 0.9, 0.8), eye * 0.55) * (0.80 + 0.45 * st.y); a = mix(a, vec3(dot(a, vec3(0.3, 0.6, 0.1))) * vec3(0.72, 0.78, 0.90), smoothstep(0.62, 0.95, abs(s0.y)) * 0.55);
      float l = max(nl, 0.0); l = mix(l, smoothstep(-0.10, 1.0, nl), 0.45);
      if (uRingR.y > 0.0) { float q = dot(uSun, uRingN), t = -dot(n, uRingN) / (abs(q) < 1e-3 ? 1e-3 : q); if (t > 0.0) { float r = length(n + uSun * t), x = (r - uRingR.x) / (uRingR.y - uRingR.x); if (x > 0.0 && x < 1.0) l *= 1.0 - 0.80 * textureLod(uProf, vec2(x, 0.5), 2.5).a; } }      // the ring throws its shadow on it, groove by groove
      return veil(a * (uSunC * l + uSky) * (0.62 + 0.38 * pow(nv, 0.45)), rd, nl, nv);
    }` + BALL,
    // land, sea, clouds; by night its towns, and what burns there. uK: how fine, level of the sea, clouds, cracks in the ice; uK2: towns, fires
    terra: AIR + /* glsl */`
    uniform vec4 uStorm[5];
    // where clouds stand and how thick: wide fields and a belt round the middle, whirls that wind them up (an eye in each), cells and torn edges on top
    float cloud(vec3 s, int oct) {
      float arm = 0.0; for (int i = 0; i < 5; i++) { vec3 a = uStorm[i].xyz, d = s - a; float w = uStorm[i].w * 1.9, e = dot(d, d) / (w * w); if (e > 5.0) continue; float an = (i % 2 == 0 ? 4.6 : -4.2) * exp(-e * 1.2), c = cos(an); s = s * c + cross(a, s) * sin(an) + a * dot(a, s) * (1.0 - c); arm += exp(-e * 1.6) * (1.0 - 1.4 * exp(-e * 90.0)); }
      vec3 w = N(s * 2.1 + uSeed + 31.0) - 0.5; w += (N(s * 4.7 + w * 1.4) - 0.5) * 0.6; vec3 big = fbm(s * vec3(2.3, 3.6, 2.3) + w * 1.35 + uSeed, 3), f = fbm(s * vec3(7.0, 9.5, 7.0) + w * 2.4 + uSeed, oct); float fold = 1.0 - abs(f.y * 2.0 - 1.0);
      return smoothstep(1.02 - uK.z, 1.24 - uK.z, big.x * 0.60 + f.x * 0.40 + 0.06 * cos(s.y * 9.0 + w.x * 4.0) + arm * 0.15 + (fold - 0.62) * 0.20);
    }
    // height of the land at a place: x over (or under) the sea's level as the coast sees it, y with the mountains on it
    vec2 land(vec3 s, out vec3 w, out vec3 e3) { w = N(s * 1.6 + uSeed) - 0.5; vec3 p = s * uK.x + w * 0.85 + uSeed; e3 = fbm(p, uOct + 2); float e = e3.x + (N(p * 0.7 + 4.0).x - 0.5) * 0.35 - uK.y; vec3 r = fbm(p * 2.7 + w * 1.5, 4); return vec2(e, max(e, 0.0) + smoothstep(0.0, 0.10, e) * pow(1.0 - abs(r.y * 2.0 - 1.0), 2.0) * 0.14); }
    vec3 surface(vec3 s, vec3 n, vec3 rd, float nl, float nv) {
      vec3 s0 = s, sc = spun(s, uLive.z), w, e3, x1, x2; s = spun(s, uLive.y); vec2 h = land(s, w, e3); vec3 p = s * uK.x + w * 0.85 + uSeed, m3 = fbm(p * 2.2 + 9.0, uOct); float up = h.x, lnd = smoothstep(-0.006, 0.010, up);
      // the mountains stand out where the sun is low: the slope of the land toward it
      float hill = 0.0; if (lnd > 0.0) { vec3 q = spun(uSun * uRot, uLive.y); q -= s * dot(q, s); float k = length(q); q /= max(k, 1e-3); hill = clamp((h.y - land(normalize(s + q * 0.020), x1, x2).y) / 0.020 * k, -1.2, 1.2); }
      vec3 sea = mix(uPal[0], uPal[1], smoothstep(-0.13, 0.0, up)), g = mix(uPal[2], uPal[3], smoothstep(0.42, 0.60, m3.x + abs(s.y) * 0.10)); g = mix(g, uPal[4], smoothstep(0.07, 0.19, h.y + (m3.y - 0.5) * 0.10)) * (0.72 + 0.56 * m3.z);
      vec3 a = mix(sea, g, lnd); float ice = smoothstep(0.80, 0.88, abs(s.y) + (m3.y - 0.5) * 0.28 + max(h.y - 0.12, 0.0) * 1.2); a = mix(a, uPal[5] * 0.9, ice);
      if (uK.w > 0.0) { vec3 f = fbm(s * 2.4 + w * 1.6 + uSeed, uOct + 1), k = fbm(s * 7.0 + w * 3.0, uOct); float cr = pow(1.0 - abs(2.0 * f.x - 1.0), 26.0) + 0.6 * pow(1.0 - abs(2.0 * k.y - 1.0), 18.0); a *= 1.0 - clamp(cr, 0.0, 1.0) * vec3(0.62, 0.42, 0.30) * uK.w; }
      vec3 to = spun(uSun * uRot, uLive.z); float c = cloud(sc, uOct + 1), c2 = cloud(normalize(sc + to * 0.024), uOct), c3 = cloud(normalize(sc + to * 0.007), uOct + 1), l = max(nl, 0.0), re = clamp(1.0 + (c - c2) * 0.9 + (c - c3) * 1.5, 0.28, 1.6);
      vec3 col = a * (uSunC * max(l + hill * 0.13 * lnd * smoothstep(-0.05, 0.10, nl), 0.0) * (1.0 - 0.62 * c2) + uSky);
      // the sun on the water: a wide sheen broken by the wind, a small hard heart
      { float nh = max(dot(n, normalize(uSun - rd)), 0.0); vec3 v = N(s * 34.0) * 0.6 + N(s * 90.0) * 0.4; col += uSunC * (pow(nh, 22.0) * 0.055 + pow(nh, 110.0) * 0.30 * (0.35 + 1.3 * v.x * v.x * 2.0) + pow(nh, 1100.0) * 1.1) * (1.0 - lnd) * (1.0 - c) * (1.0 - 0.7 * c2) * (1.0 - ice) * smoothstep(-0.02, 0.12, nl); }
      col = mix(col, vec3(0.90, 0.92, 0.95) * (uSunC * (0.08 * smoothstep(-0.12, 0.2, nl) + 0.92 * l) * re + uSky), c * 0.95);
      float ni = smoothstep(0.03, -0.12, nl);
      if (uK2.x > 0.0) {                                    // towns: near the coast and on low land, in clusters, with roads between them
        vec3 t = fbm(s * 13.0 + 3.0, 5), a1 = N(s * 150.0 + w * 3.0), a2 = N(s * 310.0), r1 = N(s * 34.0 + w * 2.0), r2 = N(s * 61.0 - w), low = vec3(lnd * smoothstep(0.17, 0.02, up) * (1.0 - ice)); float cl = smoothstep(0.52, 0.74, t.x + 0.10 * smoothstep(0.05, 0.0, up));
        float pt = pow(a1.x * a2.y * 1.5, 3.0) * 2.6 + pow(a2.x, 9.0) * 3.0 + pow(a1.z, 11.0) * 4.0, way = (pow(1.0 - abs(2.0 * r1.x - 1.0), 30.0) + 0.6 * pow(1.0 - abs(2.0 * r2.y - 1.0), 26.0)) * a2.z * a1.y * 3.0;
        col += uK2.x * ni * low * mix(vec3(1.0, 0.52, 0.18), vec3(1.0, 0.80, 0.50), a1.y) * (pt * (0.03 + 1.25 * cl) + way * (0.05 + 0.6 * cl) + cl * cl * 0.05) * (1.0 - c * 0.85);
      }
      if (uLive.x > 0.0 && ni > 0.0) for (int i = 0; i < 4; i++) {      // lightning in the clouds of the night
        float q = uLive.x * (0.30 + 0.13 * float(i)) + float(i) * 0.37, t = fract(q); if (t > 0.22) continue; vec3 r = H(ivec3(int(floor(q)), i, 9)), d = sc - normalize(r * 2.0 - 1.0 + 1e-3); col += vec3(0.55, 0.66, 1.0) * c * ni * exp(-dot(d, d) * 420.0) * (0.35 + 0.65 * step(0.4, fract(t * 23.0 + r.x))) * 1.1;
      }
      if (uLive.w > 0.0) {                                  // northern lights: a crown round each pole, curtains that wander in it
        float t = acos(clamp(abs(s0.y), 0.0, 1.0)), k = N(s0 * 3.0 + uLive.x * 0.03).x - 0.5, q = (t - 0.36 - k * 0.16) / 0.030; vec3 v = N(vec3(normalize(s0.xz + 1e-4) * 16.0, uLive.x * 0.10 + s0.y)); float a0 = exp(-q * q * (q > 0.0 ? 0.35 : 3.0)) * (0.25 + 1.5 * v.x * v.x * v.y * 2.0);
        col += mix(vec3(0.10, 1.0, 0.42), vec3(0.50, 0.22, 1.0), smoothstep(0.2, 2.2, q)) * a0 * uLive.w * smoothstep(0.10, -0.10, nl) * 0.30;
      }
      col = veil(col, rd, nl, nv);
      if (uK2.y > 0.0) {                                    // what burns: seams of fire that eat their way, smoke over them
        vec3 f = fbm(s * 4.2 + 17.0, 6), g2 = fbm(s * 23.0 + f * 2.0, 5), sw = fbm(s * 9.0 + vec3(f.y * 2.0) + 5.0, 6); float in1 = smoothstep(0.585, 0.66, f.x), edge = in1 * smoothstep(0.74, 0.63, f.x), hot = edge * smoothstep(0.50, 0.68, g2.x), sm = smoothstep(0.56, 0.70, f.x + (sw.x - 0.5) * 0.35);
        col *= 1.0 - 0.75 * sm; col += uK2.y * ni * (vec3(1.0, 0.24, 0.035) * (hot * 1.1 + pow(hot, 3.0) * 4.0 + edge * 0.05) + vec3(0.55, 0.09, 0.02) * sm * sw.y * 0.12) * (0.35 + 0.65 * nv);
      }
      return col;
    }` + BALL,
    // a dead moon: craters of all sizes
    moon: /* glsl */`
    vec4 pits(vec3 p, float big) {      // a slope and a brightness from the hollows of one size
      vec3 g = floor(p), sl = vec3(0.0); float br = 0.0;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
        vec3 c = g + vec3(x, y, z), h = H(ivec3(c)), v = p - c - h; float r = 0.16 + 0.34 * h.x * h.y, d = length(v) / r; if (d < 1.9) { float e = d < 1.0 ? d * d * 1.4 : -exp(-(d - 1.0) * 4.5) * 1.1; sl += v / (d * r + 1e-4) * e * smoothstep(1.9, 1.3, d); br += (d < 1.0 ? -0.10 : 0.16 * exp(-(d - 1.0) * 3.0)) * smoothstep(1.9, 1.5, d) * h.z; }
      }
      return vec4(sl, br);
    }
    vec3 surface(vec3 s, vec3 n, vec3 rd, float nl, float nv) {
      vec3 f = fbm(s * 2.2 + uSeed, uOct + 2), f2 = fbm(s * 13.0 + uSeed, uOct), sl = (f2 - 0.5) * 0.30; float br = 0.0, k = 1.0, z = 2.3;
      for (int i = 0; i < uOct - 1; i++) { vec4 p = pits(s * z + uSeed, z); sl -= p.xyz * k * 0.42; br += p.w * k; z *= 2.13; k *= 0.80; }
      vec3 g = normalize(n + uRot * sl); float l = max(dot(g, uSun), 0.0) * smoothstep(-0.02, 0.10, nl); vec3 a = mix(uPal[0], uPal[1], smoothstep(0.38, 0.64, f.x) * 0.8 + 0.2 * f2.y) * (1.0 + br);
      return a * (uSunC * l * 0.95 + uSky);
    }` + BALL,
    // a world that was hit: a third of it gone, the inside still melting, the pieces on their way
    broken: /* glsl */`
    uniform vec3 uHit; uniform vec4 uBit[26];
    float rough(vec3 p) { return fbm(p * 3.1 + uSeed, 3).x - 0.5; }
    float map(vec3 p, out float in_) {
      vec3 v = p - uHit * 1.02; float w = rough(p * 1.7), w2 = rough(p * 0.9 + 5.0), hole = length(v) - 0.74 - w * 0.34 - w2 * 0.30, d = max(length(p) - 1.0 - w * 0.012, -hole); in_ = smoothstep(0.10, -0.02, hole);
      for (int i = 0; i < 26; i++) { vec4 b = uBit[i]; vec3 q = p - b.xyz; float l = length(q); if (l > b.w * 2.4) { d = min(d, l - b.w * 1.7); continue; } vec3 h = H(ivec3(i, 7, 3)) - 0.5; float e = max(l - b.w, max(abs(dot(q, normalize(h))) - b.w * 0.52, dot(q, normalize(h.zxy + 0.2)) - b.w * 0.44)) + rough(q / b.w * 0.8 + float(i)) * b.w * 0.36; if (e < d) { d = e; in_ = 0.45; } }
      return d;
    }
    void main() {
      vec2 q = vUv * 2.0 - 1.0; vec3 rd = normalize(uC + (uT * q.x + uB * q.y) * uHalf), c = uC * uDist, col = vec3(0.0); float b = dot(c, rd), h = length(rd * b - c), al = 0.0, t = b - 2.3, in_ = 0.0, near = 9.0; vec3 p = vec3(0.0);
      for (int i = 0; i < 90; i++) { p = rd * t - c; float d = map(p, in_); near = min(near, d); if (d < 0.0012) { al = 1.0; break; } t += d * 0.72; if (t > b + 2.3) break; }
      float air = exp(-max(h - 1.0, 0.0) / 0.05), gl = 0.0; vec3 g0 = rd * dot(c + uHit * 0.55, rd) - c - uHit * 0.55; gl = exp(-dot(g0, g0) * 2.6);
      if (al > 0.5) {
        float x; vec3 n = vec3(0.0); for (int i = 0; i < 4; i++) { vec3 e = 0.5773 * (2.0 * vec3(ivec3((i + 3) >> 1, i >> 1, i) & 1) - 1.0); n += e * map(p + e * 0.004, x); } n = normalize(n);
        float sh = 1.0, st = 0.03; for (int i = 0; i < 24; i++) { float d = map(p + uSun * st, x); sh = min(sh, 9.0 * d / st); if (sh < 0.01) break; st += clamp(d, 0.02, 0.2); if (st > 2.2) break; } sh = clamp(sh, 0.0, 1.0);
        vec3 f = fbm(p * 3.4 + uSeed, uOct + 2), f2 = fbm(p * 15.0, uOct); vec3 a = mix(uPal[0], uPal[1], smoothstep(0.36, 0.62, f.x)); a = mix(a, uPal[2], smoothstep(0.55, 0.75, f2.y) * 0.6) * (0.7 + 0.6 * f2.x);
        n = normalize(n + (f2 - 0.5) * 0.55); float l = max(dot(n, uSun), 0.0) * sh, r = length(p), away = length(p - uHit * 1.02); col = a * (uSunC * l * 0.95 + uSky);
        float ck = pow(1.0 - abs(2.0 * fbm(p * 2.7 + f * 0.9, uOct + 1).y - 1.0), 17.0), heat = in_ > 0.6 ? smoothstep(1.0, 0.28, r) * (0.35 + 1.1 * f.y) + ck * 0.7 : ck * smoothstep(1.75, 0.80, away) * 1.15; if (in_ > 0.3 && in_ < 0.6) heat = ck * 0.8 * smoothstep(1.9, 0.6, away) + 0.05;
        col += uPal[3] * heat * heat * 0.75 + uPal[4] * pow(heat, 5.0) * 0.8; col += uPal[3] * 0.13 * max(dot(n, normalize(uHit * 0.4 - p)), 0.0) * exp(-dot(p - uHit * 0.4, p - uHit * 0.4) * 1.8);
        col += uAir * uSunC * pow(1.0 - max(-dot(n, rd), 0.0), 3.0) * 0.07 * smoothstep(-0.2, 0.4, dot(n, uSun));
      }
      vec3 dq = N(vec3(q * 5.0, uSeed)) ; col += (uPal[3] * 0.055 * gl * (0.4 + 1.2 * dq.x) + uAir * uSunC * 0.030 * air * (1.0 - al)); gl_FragColor = vec4(col, al);
    }`,
    // a mountain of the belt, far beyond the rocks one can reach: a cut and bitten stone, lit from one side, the rest of it nearly black
    // uK: how long, high and deep; uCut: what was knocked off, uBite: what was scooped out
    mount: /* glsl */`
    uniform vec4 uCut[8], uBite[5];
    float smax(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }
    float map(vec3 p) {
      vec3 w = N(p * 1.5 + uSeed) - 0.5, q = p / uK.xyz; float l = length(q), d = l * (l - 1.0) / max(length(q / uK.xyz), 1e-3);
      for (int i = 0; i < 8; i++) d = smax(d, dot(p + w * 0.10, uCut[i].xyz) - uCut[i].w, 0.05);
      for (int i = 0; i < 5; i++) d = smax(d, uBite[i].w - length(p + w * 0.08 - uBite[i].xyz), 0.035);
      vec3 a = N(p * 3.1 + uSeed) - 0.5, b = N(p * 6.7 - uSeed); return d + w.x * 0.13 + a.y * 0.085 + (abs(b.x - 0.5) - 0.25) * 0.075;
    }
    float fine(vec3 p) { vec3 f = fbm(p * 10.0 + uSeed, uOct); return map(p) + (abs(f.x - 0.5) - 0.15) * 0.10 + (N(p * 61.0).x - 0.5) * 0.008; }
    void main() {
      vec2 q = vUv * 2.0 - 1.0; vec3 rd = normalize(uC + (uT * q.x + uB * q.y) * uHalf), c = uC * uDist, ro = -c * uRot, r = rd * uRot, L = uSun * uRot, col = vec3(0.0); float t = dot(c, rd) - 1.25, end = t + 2.5, al = 0.0, near = 9.0; vec3 p = vec3(0.0);
      for (int i = 0; i < 130; i++) { p = ro + r * t; float d = map(p); near = min(near, d); if (d < 0.0009) { al = 1.0; break; } t += d * 0.62; if (t > end) break; }
      if (al > 0.5) {
        vec3 n = vec3(0.0); for (int i = 0; i < 4; i++) { vec3 e = 0.5773 * (2.0 * vec3(ivec3((i + 3) >> 1, i >> 1, i) & 1) - 1.0); n += e * fine(p + e * 0.0045); } n = normalize(n);
        float sh = 1.0, st = 0.02, ao = 0.0; for (int i = 0; i < 44; i++) { float d = map(p + n * 0.012 + L * st); sh = min(sh, 14.0 * d / st); if (sh < 0.01 || st > 1.8) break; st += clamp(d * 0.8, 0.012, 0.12); } sh = clamp(sh, 0.0, 1.0);
        for (int i = 1; i < 6; i++) { float h = 0.035 * float(i); ao += (h - map(p + n * h)) / h; } ao = clamp(1.0 - ao * 0.16, 0.12, 1.0);
        vec3 f = fbm(p * 2.6 + uSeed, uOct), g = fbm(p * 13.0, uOct); vec3 a = mix(uPal[0], uPal[1], smoothstep(0.34, 0.66, f.x)) * (0.55 + 0.9 * g.y); float nl = dot(n, L), nv = max(-dot(n, r), 0.0);
        col = a * (uSunC * max(nl, 0.0) * sh + uSky * ao * 14.0) + uSunC * uPal[1] * pow(1.0 - nv, 3.0) * smoothstep(-0.4, 0.3, nl) * (0.05 + 1.2 * pow(max(dot(rd, uSun), 0.0), 4.0)) * ao;
      }
      gl_FragColor = vec4(col, al);
    }`,
    // a star so near that one sees it boil
    giant: /* glsl */`
    void main() {
      vec2 q = vUv * 2.0 - 1.0; vec3 rd = normalize(uC + (uT * q.x + uB * q.y) * uHalf), c = uC * uDist; float b = dot(c, rd); vec3 m = rd * b - c; float h = length(m), cov = smoothstep(1.0 + uPx, 1.0 - uPx, h); vec3 col = vec3(0.0), lim = m / max(h, 1e-4);
      if (h < 1.0 + uPx * 2.0) {
        vec3 n = normalize(rd * (b - sqrt(max(1.0 - h * h, 0.0))) - c), s = n * uRot; float nv = max(-dot(n, rd), 0.0);
        float t0 = uLive.x; vec3 w = fbm(s * 2.1 + uSeed + t0 * 0.002, 3) - 0.5, w2 = N(s * 9.0 + w * 3.0 + t0 * 0.012) - 0.5, g = fbm(s * 7.0 + w * 3.2 + w2 * 0.7 - t0 * 0.010, uOct + 2), g2 = fbm(s * 26.0 + w2 * 2.2 + w * 6.0 + t0 * 0.035, uOct); float cell = 1.0 - abs(2.0 * g.x - 1.0), fine = 1.0 - abs(2.0 * g2.x - 1.0);
        float t = 0.30 + 0.42 * w.x + 0.50 * (g.y - 0.5) + 0.26 * (cell * cell - 0.35) + 0.16 * (fine * fine - 0.35), spot = smoothstep(0.60, 0.70, fbm(s * 2.6 - 4.0, 4).z); t = mix(t, 0.02, spot * 0.75) * (0.45 + 0.65 * pow(nv, 0.55)) + 0.05 * pow(nv, 2.0);
        col = ramp(t) * (0.32 + 0.68 * pow(nv, 0.6)); col += uPal[5] * pow(1.0 - nv, 4.0) * 0.55;
      }
      // flames that stand on the edge, and the red glow round it
      float o = max(h - 1.0, 0.0); vec3 lq = lim * 5.0; float t1 = uLive.x * 0.02; vec3 f = fbm(lq + vec3(o * 9.0, -o * 5.0, uSeed) - t1 * 0.6, uOct + 1); float arch = pow(1.0 - abs(2.0 * fbm(lq * 1.4 + vec3(0.0, o * 16.0 - t1, 3.0), uOct).y - 1.0), 7.0);
      vec3 out_ = uPal[1] * 1.3 * exp(-o * 60.0 / (0.3 + 2.2 * f.x * f.x * 2.0)) + uPal[2] * arch * exp(-o * 26.0) * smoothstep(0.50, 0.66, f.y) * 1.1 + uPal[1] * 0.34 * exp(-o * 9.0) + uPal[0] * 0.30 * exp(-o * 3.2);
      gl_FragColor = vec4(col * cov + out_ * (1.0 - cov) * smoothstep(1.0, 0.8, length(q)), cov);
    }`,
    // another island of stars, seen from outside. uK: how open the arms, how thick
    galaxy: /* glsl */`
    #if SF_TIER > 1
    const int WALK = 90;
    #else
    const int WALK = 44;
    #endif
    void main() {
      vec2 q = vUv * 2.0 - 1.0; vec3 rd = normalize(uC + (uT * q.x + uB * q.y) * uHalf), c = uC * uDist, o = -c * uRot, d = rd * uRot, C = vec3(0.0); float T = 1.0, dy = abs(d.y) < 1e-3 ? 1e-3 : d.y, ta = (0.10 - o.y) / dy, tb = (-0.10 - o.y) / dy, t0 = min(ta, tb), t1 = max(ta, tb), mid = -dot(o, d); t0 = max(t0, mid - 1.3); t1 = min(t1, mid + 1.3);
      if (t1 > t0) {
        float ds = (t1 - t0) / float(WALK), jit = H(ivec3(gl_FragCoord.xy, 5)).x;
        for (int i = 0; i < WALK; i++) {
          vec3 p = o + d * (t0 + (float(i) + jit) * ds); float r = length(p.xz), an = atan(p.z, p.x), z = abs(p.y) / (0.016 + 0.026 * exp(-r * 6.0)); if (r > 1.05) continue;
          vec3 w = fbm(p * vec3(4.0, 9.0, 4.0) + uSeed, 4) - 0.5, w2 = N(p * 13.0 + uSeed) - 0.5; float ph = an * 2.0 - log(r + 0.02) * 5.2 + w.x * 2.0 + w2.x * 0.7, arm = 0.5 + 0.5 * cos(ph), a4 = 0.5 + 0.5 * cos(ph * 2.0 + 1.1 + w.y * 3.0), fall = exp(-r * 2.9) * smoothstep(1.05, 0.62, r), out_ = smoothstep(0.05, 0.20, r);
          vec3 f = fbm(p * vec3(24.0, 40.0, 24.0) + w * 3.0, uOct), g = N(p * 95.0), g2 = N(p * 260.0), g3 = N(p * 640.0); float thin = exp(-z * z), body = fall * (0.16 + 1.9 * pow(arm, 3.4) * out_ + 0.55 * pow(a4, 5.0) * smoothstep(0.2, 0.5, r)), clump = 0.30 + 1.7 * f.x * f.x * 1.6;
          float star = 0.62 + 2.2 * pow(g.x, 7.0) + 4.0 * pow(g2.y, 9.0) + 7.0 * pow(g3.x, 13.0); vec3 e = mix(uPal[0], uPal[1], smoothstep(0.07, 0.36, r + w.z * 0.2 + 0.10 * arm)) * body * clump * star;
          e += uPal[2] * pow(arm, 6.0) * fall * pow(smoothstep(0.52, 0.80, f.y), 2.0) * smoothstep(0.10, 0.26, r) * (1.0 + 5.0 * pow(g.z, 5.0)) * 5.0; e += uPal[4] * pow(arm, 4.0) * fall * smoothstep(0.64, 0.80, f.z) * 3.2 * smoothstep(0.12, 0.3, r) * star;
          // the dust lies on the inner side of every arm, in one long lane with feathers
          float fold = 1.0 - abs(f.z * 2.0 - 1.0), dark = (pow(0.5 + 0.5 * cos(ph + 1.05), 7.0) * smoothstep(0.55, 0.95, fold + 0.12) + 0.45 * pow(fold, 9.0) * arm) * exp(-z * z * 6.0) * smoothstep(0.03, 0.10, r) * smoothstep(0.98, 0.35, r), bu = exp(-length(p * vec3(1.0, 1.9, 1.0)) * 15.0);
          C += T * (e * thin * 13.0 + uPal[0] * bu * 34.0) * ds; T *= exp(-(dark * 62.0 + body * 1.2 * thin) * ds);
        }
      }
      vec3 m = rd * dot(c, rd) - c; float far = length(m); C += (uPal[1] * 0.014 * exp(-far * 2.6) + uPal[0] * 0.04 * exp(-far * 6.0)); gl_FragColor = vec4(C * uK.x, (1.0 - T) * 0.9) * smoothstep(1.0, 0.75, length(q));
    }`,
    // the dead heart of a star that burst: a white point, its two beams, rings it blew off
    pulsar: /* glsl */`
    void main() {
      vec2 q = (vUv * 2.0 - 1.0) * 1.0; float r = length(q) + 1e-4, a = atan(q.y, q.x); vec3 w = fbm(vec3(q * 3.0, uSeed), 4) - 0.5; float ph = uLive.x * 1.15, an = 0.607 + 0.30 * sin(ph), near = uLive.x > 0.0 ? 0.45 + 0.55 * abs(cos(ph * 0.5)) : 1.0, hit = uLive.x > 0.0 ? pow(max(cos(ph), 0.0), 40.0) : 0.0; vec2 p = mat2(cos(an), sin(an), -sin(an), cos(an)) * q; vec3 C = vec3(0.55, 1.1, 0.9) * hit * (0.0012 / (r * r + 0.0004) + 0.30 * exp(-r * 9.0));
      C += vec3(0.75, 1.25, 1.0) * (0.0016 / (r * r + 0.00008)) * 0.55; vec3 beamN = N(vec3(p.x * 9.0, p.y * 60.0, 2.0));
      float bw = 0.010 + abs(p.x) * 0.055, beam = exp(-pow(p.y / bw, 2.0)) * exp(-abs(p.x) * 3.4 / near) * (0.55 + 0.9 * beamN.x); C += vec3(0.35, 1.0, 0.72) * beam * 0.62;
      for (int i = 0; i < 5; i++) { float k = float(i), R = 0.13 + 0.135 * k + 0.02 * k * k; vec2 e = vec2(p.x * (1.9 - k * 0.12), p.y) + w.xy * 0.10; float d = length(e) - R, f = N(vec3(normalize(e + 1e-5) * (4.0 + k * 2.0), k * 5.0)).x; C += vec3(0.16, 0.85, 0.55) * exp(-pow(d / (0.006 + 0.004 * k), 2.0)) * (0.25 + 1.5 * f * f) * 0.42 / (1.0 + 0.55 * k) + vec3(0.06, 0.40, 0.30) * exp(-abs(d) * 26.0) * 0.18 * f; }
      gl_FragColor = vec4(C * smoothstep(1.0, 0.55, r), 0.0);
    }`,
    // a comet: ice that boils off. The tail of dust bends, the tail of gas points straight away from the sun (uT)
    comet: /* glsl */`
    void main() {
      vec2 q = vUv * 2.0 - 1.0, p = q - vec2(-0.66, -0.10); float r = length(p); vec3 C = uPal[2] * 0.0016 / (r * r + 0.0006) * 0.42 + vec3(1.3, 1.35, 1.3) * 0.00016 / (r * r + 0.00004) + uPal[2] * exp(-r * 13.0) * 0.20;
      float x = max(p.x, 0.0), on = smoothstep(-0.015, 0.05, p.x), fin = smoothstep(1.62, 0.5, p.x);
      vec3 s1 = fbm(vec3(p.y / (0.03 + x * 0.16) * 2.6 + 40.0, x * 1.4 - uLive.x * 0.045, uSeed), uOct), kn = fbm(vec3(x * 5.0 - uLive.x * 0.09, p.y * 9.0, 4.0), 4); float wi = 0.010 + x * 0.075, ion = exp(-pow((p.y + (kn.x - 0.5) * 0.05 * x) / wi, 2.0)); C += uPal[0] * ion * on * fin * (0.10 + 0.95 * pow(s1.x, 3.0) * 2.2) * exp(-x * 1.05) * 0.95;
      float cy = 0.20 * x * x + 0.05 * x, w2 = 0.014 + x * 0.24, yy = (p.y - cy - w2 * 0.35) / w2; vec3 s2 = fbm(vec3(yy * 5.0 + 9.0, x * 0.8 - uLive.x * 0.012, uSeed + 3.0), uOct); float du = exp(-pow(yy, 2.0) * (yy < 0.0 ? 2.6 : 1.0)); C += uPal[1] * du * on * fin * (0.35 + 1.2 * s2.x * s2.x * 1.6) * exp(-x * 1.9) * 0.36;
      vec2 b = smoothstep(vec2(1.0), vec2(0.82), abs(q)); gl_FragColor = vec4(C * b.x * b.y, 0.0);
    }`,
  };
  // the hole: light bent round a mass (rays marched through its field once). uMode 0: where a ray crosses the plane of the disc, first and second
  // time (x, z, x, z in its radii); 1: where it ends up (direction, 0 = it fell in)
  const HOLE_FS = /* glsl */`
    varying vec2 vUv; uniform vec3 uC, uT, uB; uniform float uHalf, uDist; uniform mat3 uRot; uniform int uMode;
    void main() {
      vec2 q = vUv * 2.0 - 1.0; vec3 v = normalize(uC + (uT * q.x + uB * q.y) * uHalf) * uRot, p = -(uC * uDist) * uRot; vec3 cr = cross(p, v); float h2 = dot(cr, cr), alive = 1.0; vec4 hit = vec4(40.0, 0.0, 40.0, 0.0); int n = 0;
      for (int i = 0; i < 420; i++) {
        float r2 = dot(p, p), r = sqrt(r2); if (r < 1.0) { alive = 0.0; break; } if (r > uDist * 1.6 && dot(p, v) > 0.0) break;
        float dt = clamp(0.045 * r, 0.02, 1.4); vec3 a = -1.5 * h2 * p / (r2 * r2 * r), v1 = v + a * dt * 0.5, p1 = p + v1 * dt; float r1 = length(p1); v = v1 - 1.5 * h2 * p1 / (r1 * r1 * r1 * r1 * r1) * dt * 0.5;
        if (p.y * p1.y < 0.0) { vec2 x = mix(p.xz, p1.xz, p.y / (p.y - p1.y)); if (n == 0) hit.xy = x; else if (n == 1) hit.zw = x; n++; }
        p = p1;
      }
      gl_FragColor = uMode == 0 ? hit : vec4(uRot * normalize(v), alive);
    }`;

  // ---- what a frame draws ------------------------------------------------------------------------------------------------------
  // all of it is endlessly far: only the turn of the camera moves it. It comes last (ORDER) and lies on the far plane: where a rock or a ship stands before it, it costs nothing.
  // DIR_VS: the way through a point of the picture
  const DIR_VS = /* glsl */`varying vec3 vDir; void main() { vec3 v = projectionMatrix[3][3] > 0.5 ? vec3(0.0, 0.0, -1.0) : vec3((position.xy + vec2(projectionMatrix[2][0], projectionMatrix[2][1])) / vec2(projectionMatrix[0][0], projectionMatrix[1][1]), -1.0); vDir = v * mat3(viewMatrix); gl_Position = vec4(position.xy, 1.0, 1.0); }`;
  const FAR = /* glsl */`vec4 far(vec3 d) { if (projectionMatrix[3][3] > 0.5) return vec4(9.0, 9.0, 0.0, 1.0); vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * d, 0.0); return vec4(p.xy, p.w, p.w); }`;
  const BEND = /* glsl */`
    uniform vec4 uHole; uniform vec3 uHoleT, uHoleB; uniform float uHoleHalf; uniform sampler2D uBent;
    vec3 bent(vec3 d) {      // the way light from this side really came: bent round the hole (uHole: its direction, square of the ring's radius)
      float c = dot(d, uHole.xyz); if (uHole.w <= 0.0 || c < 0.2) return d; vec3 s = d - uHole.xyz * c; float l = length(s), th = atan(l, c), a = uHole.w / max(th, 0.03) * smoothstep(1.25, 0.45, th); s /= max(l, 1e-4); float t = th - a; vec3 o = uHole.xyz * cos(t) + s * sin(t);
      vec2 q = vec2(dot(d, uHoleT), dot(d, uHoleB)) / (c * uHoleHalf); float e = max(abs(q.x), abs(q.y)); if (e < 1.0) { vec4 b = textureLod(uBent, q * 0.5 + 0.5, 0.0); o = mix(normalize(b.xyz) * b.w, o, smoothstep(0.75, 1.0, e)); } return o;
    }`;
  const DOME_FS = /* glsl */`
    varying vec3 vDir; uniform samplerCube uGas; ${BEND}
    #if SF_TIER > 1
      // two halves: the near one lies before the far one and has moved a little against it (uShift; w: how far the fine pictures have come in)
      uniform samplerCube uNear, uGas2, uNear2; uniform vec4 uShift;
      vec3 sky(vec3 o) { vec3 n = normalize(o) + uShift.xyz; vec4 a = texture(uNear, n); vec3 c = a.rgb + texture(uGas, o).rgb * a.a; if (uShift.w > 0.0) { a = texture(uNear2, n); c = mix(c, a.rgb + texture(uGas2, o).rgb * a.a, uShift.w); } return c; }
    #else
      vec3 sky(vec3 o) { return texture(uGas, o).rgb; }
    #endif
    void main() { vec3 d = normalize(vDir), o = bent(d); gl_FragColor = vec4(dot(o, o) < 0.01 ? vec3(0.0) : sky(o), 1.0); }`;
  // stars: round spots a little wider than a point of the screen, so they never flicker; brightness, not size, makes a faint one
  const STAR_VS = /* glsl */`
    attribute vec4 aStar; varying vec3 vCol; varying vec3 vK; uniform float uPx; uniform highp sampler2D uDim; uniform vec4 uHole; ${FAR}
    #if SF_TIER > 1
    uniform samplerCube uNear; uniform vec4 uShift;
    #endif
   
    void main() {
      vec3 d = normalize(position), t = texelFetch(uDim, ivec2(gl_VertexID & 255, gl_VertexID >> 8), 0).rgb;
    #if SF_TIER > 1
      if (length(position) > 2.5) t *= textureLod(uNear, d + uShift.xyz, 0.0).a;      // (what the near clouds hide changes as one flies)
    #endif
      float dim = dot(t, vec3(0.3334));
      if (uHole.w > 0.0) { float c = dot(d, uHole.xyz), be = acos(clamp(c, -1.0, 1.0)); if (be < 1.4) { vec3 s = normalize(d - uHole.xyz * c); float th = 0.5 * (be + sqrt(be * be + 4.0 * uHole.w * smoothstep(1.25, 0.45, be))); d = uHole.xyz * cos(th) + s * sin(th); } }
      float f = aStar.w * dim, big = clamp(log2(1.0 + f * 0.10), 0.0, 4.0), s = uPx * (0.62 + 0.20 * big); gl_Position = far(d); gl_PointSize = ceil(s * (6.0 + big * 7.0)) + 1.0; vK = vec3(gl_PointSize, 0.5 / (s * s), big); vCol = aStar.rgb * t * (aStar.w / (s * s) * uPx * uPx);
    }`;
  const STAR_FS = /* glsl */`
    varying vec3 vCol; varying vec3 vK;
    void main() {
      vec2 p = (gl_PointCoord - 0.5) * vK.x; float r2 = dot(p, p), g = exp(-r2 * vK.y), e = smoothstep(0.25, 0.10, dot(gl_PointCoord - 0.5, gl_PointCoord - 0.5));
      if (vK.z > 0.9) { vec2 a = abs(p) * sqrt(vK.y); g += e * (vK.z - 0.9) * (0.016 / (0.15 + r2 * vK.y * 0.35) + 0.05 * (exp(-a.x * 3.2 - a.y * 0.42) + exp(-a.y * 3.2 - a.x * 0.42))); }
      gl_FragColor = vec4(vCol * g, 0.0);
    }`;
  const CARD_VS = /* glsl */`varying vec2 vUv; uniform vec3 uC, uT, uB; uniform float uHalf; ${FAR} void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = far(uC + (uT * position.x + uB * position.y) * uHalf); }`;
  // the sun: a disc, the crown of fire round it that one sees best in space, and the light it makes in the eye. ULTRA: the crown streams outwards in threads, arches of fire stand on
  // the edge, and what the eye makes of a light too strong for it is a picture of its own (GLARE), laid over everything and gone when a rock or a ship stands before the sun
  const SUN_FS = /* glsl */`
    varying vec2 vUv; uniform vec3 uFace; uniform vec4 uSunK; uniform float uHalf, uTime;
    #if SF_TIER > 1
    float crownOf(vec2 e, float x) {
      float t = uTime * 0.02, r = log(x), a = N(vec3(e * 1.9, 3.0 + t * 0.3)).x, b = N(vec3(e * 4.6, r * 0.9 - t * 0.6)).y, c = N(vec3(e * 12.0, r * 1.3 - t)).z, f = N(vec3(e * 36.0, r * 0.7 - t * 0.5)).x, d = a * 0.52 + b * 0.30 + c * 0.18;
      return pow(x, -3.6) * 1.5 + pow(x, -1.25 - 2.3 * (1.0 - d)) * (0.05 + 3.4 * d * d * d) * (0.72 + 0.9 * f * f);
    }
    #else
    float wav(float a) { return 0.5 + 0.5 * (sin(a * 3.0 + 1.0) * 0.34 + sin(a * 5.0 - 0.6 + uTime * 0.011) * 0.26 + sin(a * 11.0 + 2.2) * 0.20 + sin(a * 19.0 - uTime * 0.017) * 0.12 + sin(a * 37.0 + 0.7) * 0.08); }
    float crownOf(vec2 e, float x) { float w = wav(atan(e.y, e.x)); return pow(x, -3.4) * 1.5 + pow(x, -1.9 - 1.5 * (1.0 - w)) * (0.10 + 0.95 * w * w); }
    #endif
    void main() {
      vec2 p = vUv * 2.0 - 1.0; float th = atan(length(p) * uHalf), x = th / uSunK.x, px = fwidth(x), rim = smoothstep(1.0, 0.72, length(p)), o = max(x, 1.0);
      vec3 hue = uFace / max(max(uFace.r, uFace.g), uFace.b); float disc = 1.0 - smoothstep(1.0 - px, 1.0 + px, x), glare = 0.085 * exp(-th * 17.0) + 0.030 * exp(-th * 6.0);
      vec3 c = uFace * disc * (0.62 + 0.38 * sqrt(max(1.0 - x * x, 0.0))) + mix(hue, vec3(1.0), 0.35) * crownOf(normalize(p + 1e-6), o) * 1.15 * uSunK.y * (1.0 - disc) + mix(hue, hue * hue, 0.6) * glare * uSunK.z;
    #if SF_TIER > 1
      for (int i = 0; i < 7; i++) {      // arches of fire, a few of the sun's radii high at most
        vec3 h = H(ivec3(i, 5, 11)); float a = h.x * 6.2831853 + uTime * 0.0006, w = 0.05 + 0.13 * h.y * h.y, up = w * (0.9 + 1.5 * h.z), d = a - atan(p.y, p.x); d = atan(sin(d), cos(d)); vec2 q = vec2(d / w, (x - 1.0) / up);
        float l = length(q), thick = (0.10 + 0.07 * h.z) + px / up, n = N(vec3(q * 3.0 + float(i) * 7.0, uTime * 0.05)).x; c += mix(vec3(1.0, 0.24, 0.13), hue, 0.35) * exp(-pow((l - 0.95) / thick, 2.0)) * (0.4 + 1.5 * n) * step(0.0, x - 1.0 + px) * 2.6 * uSunK.y;
      }
    #endif
      gl_FragColor = vec4(c * rim, 0.0);
    }`;
  const GLARE_VS = /* glsl */`
    varying vec2 vUv; flat varying float vSee; uniform vec3 uC, uT, uB; uniform float uHalf; uniform vec4 uSunK, uPrevK; uniform sampler2D uPrev; ${FAR}
    void main() {
      vUv = position.xy * 0.5 + 0.5; gl_Position = far(uC + (uT * position.x + uB * position.y) * uHalf); vec4 s = far(uC); vec2 n = s.xy / max(s.w, 1e-3); float deep = projectionMatrix[3][2] / (projectionMatrix[2][2] + 1.0) * 0.97, see = 0.0;
      for (int i = 0; i < 24; i++) { float r = sqrt((float(i) + 0.5) / 24.0) * uSunK.x * 1.25, a = float(i) * 2.39996323; vec2 u = (n + vec2(cos(a) * projectionMatrix[0][0], sin(a) * projectionMatrix[1][1]) * r) * 0.5 + 0.5; see += abs(textureLod(uPrev, clamp(u, 0.002, 0.998), 0.0).a) > deep ? 1.0 : 0.0; }
      vSee = (uPrevK.z > 0.5 ? smoothstep(0.0, 0.8, see / 24.0) : 1.0) * smoothstep(1.35, 0.95, max(abs(n.x), abs(n.y))) * step(0.0, s.w); if (vSee < 0.004) gl_Position = vec4(9.0, 9.0, 0.0, 1.0);
    }`;
  const GLARE_FS = /* glsl */`
    varying vec2 vUv; flat varying float vSee; uniform vec3 uFace; uniform vec4 uSunK; uniform float uHalf, uTime;
    void main() {
      vec2 p = (vUv * 2.0 - 1.0) * uHalf, e = normalize(p + 1e-6); float l = length(p), th = atan(l), t = uTime * 0.10; vec3 hue = uFace / max(max(uFace.r, uFace.g), uFace.b), deep = pow(hue, vec3(2.4)), hot = mix(hue, vec3(1.0), 0.45);
      vec3 n = N(vec3(e * 9.0, t * 0.5)), m = N(vec3(e * 27.0, t)), k = N(vec3(e * 70.0, 4.0 + t)); float needle = pow(n.x, 3.0) * 1.1 + pow(m.y, 5.0) * 2.2 + pow(k.z, 6.0) * 2.4, len = 0.012 + 0.16 * n.y * n.y * m.x, spike = pow(abs(cos(atan(e.y, e.x) * 3.0 + 0.35)), 130.0);
      vec3 c = hot * 1.25 * exp(-th * 34.0) + hue * 0.27 * exp(-th * 11.0) + deep * 0.060 * exp(-th * 3.2) + hot * needle * 0.36 * exp(-th / len) * smoothstep(0.0, uSunK.x * 1.6, th) + hot * spike * 0.22 * exp(-th * 8.0);
      vec3 ring = (th - vec3(0.150, 0.141, 0.132)) / 0.011; c += exp(-ring * ring) * 0.016 * (0.4 + 1.2 * n.z);      // a ring of colours, as thin as in a wet eye
      gl_FragColor = vec4(c * vSee * uSunK.z * uSunK.w * smoothstep(1.0, 0.70, length(vUv * 2.0 - 1.0)), 0.0);
    }`;
  const CARD_FS = /* glsl */`varying vec2 vUv; uniform sampler2D uTex; void main() { gl_FragColor = texture2D(uTex, vUv); }`;
  // the disc of the hole turns; near its edge gas runs at a third of the speed of light: the side that comes toward us shines, the other one fades
  const DISC_FS = /* glsl */`
    varying vec2 vUv; uniform sampler2D uTex, uBent, uNoise; uniform vec4 uDisc3; uniform float uTime;
    vec4 disc(vec2 p) {
      float r = length(p), k = smoothstep(2.7, 3.5, r) * smoothstep(uDisc3.x, uDisc3.x * 0.55, r); if (k < 0.002) return vec4(0.0); float a = atan(p.y, p.x), om = 1.9 / pow(r, 1.5), n = 0.0;
      for (int i = 0; i < 2; i++) { float ph = fract(uTime * 0.02 + float(i) * 0.5), an = a + om * (ph - 0.5) * 50.0, wt = 1.0 - abs(ph * 2.0 - 1.0), tu = fract(an / 6.2831853); vec2 u = vec2(cos(an), sin(an)) * (0.10 + 0.032 * r); n += wt * (textureLod(uNoise, u * 1.7 + 0.31 * float(i), 1.0).r * 0.60 + mix(textureLod(uNoise, vec2(r * 0.23, tu * 0.2 + 0.17 * float(i)), 0.0).b, textureLod(uNoise, vec2(r * 0.23, (tu - 1.0) * 0.2 + 0.17 * float(i)), 0.0).b, smoothstep(0.72, 1.0, tu)) * 0.75); }
      float be = 0.62 / sqrt(max(r - 1.0, 0.4)), ct = dot(normalize(vec2(-p.y, p.x)), uDisc3.yz), dop = pow(1.0 / (1.0 - be * ct), 3.0) * 0.8, te = pow(3.2 / r, 0.9); n = smoothstep(0.38, 0.98, n);
      vec3 c = mix(vec3(1.0, 0.30, 0.07), vec3(1.0, 0.86, 0.66), clamp(te * 0.9 + (dop - 0.9) * 0.35, 0.0, 1.0)); c = mix(c, vec3(0.75, 0.88, 1.15), clamp((dop - 1.5) * 0.5, 0.0, 0.7)); float d = k * (0.16 + 0.95 * n); return vec4(c * d * te * te * dop * 3.6, min(d * 1.15, 0.96));
    }
    void main() {
      vec4 h = texture2D(uTex, vUv), b = texture2D(uBent, vUv); vec2 w = vec2(max(fwidth(h.x), fwidth(h.y)), max(fwidth(h.z), fwidth(h.w))); vec4 a = disc(h.xy) * smoothstep(3.0, 0.6, w.x), c = disc(h.zw) * smoothstep(2.0, 0.5, w.y);      // (where a point of the screen holds the whole disc there is nothing to see)
      vec2 e = smoothstep(vec2(1.0), vec2(0.9), abs(vUv * 2.0 - 1.0)); vec3 col = a.rgb + (1.0 - a.a) * c.rgb; float al = 1.0 - (1.0 - a.a) * (1.0 - c.a); al = max(al, 1.0 - b.w); gl_FragColor = vec4(col, al) * e.x * e.y; }`;
  // the ring of a world: a flat sheet of crumbs, in true perspective, so it can pass over one's head. uProf: how dense and which colour at each radius
  const RING_VS = /* glsl */`varying vec3 vP; uniform vec3 uC, uX, uZ; uniform float uDist; ${FAR} void main() { vP = uC * uDist + uX * position.x + uZ * position.z; gl_Position = far(vP); }`;
  const RING_FS = /* glsl */`
    varying vec3 vP; uniform vec3 uC, uX, uZ, uN, uSunD, uSunC; uniform float uDist, uPx; uniform vec2 uR; uniform sampler2D uProf, uNoise;
    void main() {
      vec3 q = vP - uC * uDist, rd = normalize(vP); float r = length(q), b = dot(uC * uDist, rd), h = length(rd * b - uC * uDist), hide = length(vP) > b ? smoothstep(1.0 - uPx, 1.0 + uPx, h) : 1.0; vec4 c = texture2D(uProf, vec2((r - uR.x) / (uR.y - uR.x), 0.5));
      vec2 g = vec2(dot(q, uX), dot(q, uZ)); float fine = max(length(dFdx(g)), length(dFdy(g))), near = smoothstep(0.012, 0.0015, fine); if (near > 0.0) { float a = atan(g.y, g.x), n = texture2D(uNoise, vec2(r * 7.0, a * 1.9099)).a * 0.6 + texture2D(uNoise, g * 5.3).a * 0.55; c *= 1.0 + (n - 0.55) * 1.1 * near; }
      float s = dot(q, uSunD), sh = s < 0.0 ? smoothstep(0.96, 1.04, length(q - uSunD * s)) : 1.0, side = dot(uSunD, uN) * dot(-vP, uN) > 0.0 ? 1.0 : 0.0, up = abs(dot(uSunD, uN)), gz = abs(dot(rd, uN)); float al = 1.0 - pow(1.0 - min(c.a, 0.98), 0.35 / max(gz, 0.05)), fw = pow(max(dot(rd, uSunD), 0.0), 6.0);
      vec3 col = c.rgb * uSunC * ((0.22 + 0.6 * up) * mix(1.0 - 0.75 * c.a, 1.0, side) + fw * 1.1 * (1.0 - c.a * 0.6)) * sh + c.rgb * 0.004; gl_FragColor = vec4(col * al, al) * hide;
    }`;
  // the finished sky once more, small: what hulls mirror (uSkyTex, layout in sf_light.js: SKYTEX_FS) and what falls on them (read back, 64 x 32)
  const MIRROR_FS = /* glsl */`
    varying vec2 vUv; uniform samplerCube uCube; uniform int uMode;
    void main() {
      if (uMode == 1) { float y = vUv.y * 2.0 - 1.0, r = sqrt(max(1.0 - y * y, 0.0)), a = (vUv.x - 0.5) * 6.2831853; vec3 c = textureLod(uCube, vec3(cos(a) * r, y, sin(a) * r), 3.5).rgb; float m = max(max(c.r, c.g), max(c.b, 1e-6)), e = ceil(log2(m)); gl_FragColor = vec4(c * exp2(-e), (e + 128.0) / 255.0); return; }
      vec2 p = floor(vUv * vec2(2048.0, 320.0));
      if (p.y > 63.5) { float y = (p.y - 64.0) / 255.0 * 2.0 - 1.0, r = sqrt(max(1.0 - y * y, 0.0)), a = ((p.x + 0.5) / 2048.0 - 0.5) * 6.2831853; gl_FragColor = vec4(textureLod(uCube, vec3(cos(a) * r, y, sin(a) * r), 0.5).rgb, 1.0); return; }
      float lev = floor(p.x / 256.0), a = (mod(p.x, 256.0) / 255.0 - 0.5) * 6.2831853, y = p.y / 63.0 * 2.0 - 1.0, r = sqrt(max(1.0 - y * y, 0.0)), ro = (lev + 1.0) / 8.0, a2 = pow(ro, 4.0), w = 0.0;
      vec3 n = vec3(cos(a) * r, y, sin(a) * r), T = normalize(cross(abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), n)), B = cross(n, T), s = vec3(0.0);
      for (int i = 0; i < 64; i++) { float u = (float(i) + 0.5) / 64.0, f = float(i) * 2.39996323, ct = sqrt((1.0 - u) / (1.0 + (a2 - 1.0) * u)), st = sqrt(1.0 - ct * ct); vec3 hv = (T * cos(f) + B * sin(f)) * st + n * ct, l = 2.0 * dot(n, hv) * hv - n; float nl = dot(n, l); if (nl > 0.0) { s += min(textureLod(uCube, l, 1.5 + 4.5 * ro).rgb, vec3(12.0)) * nl; w += nl; } }
      gl_FragColor = vec4(s / max(w, 1e-3), 1.0);
    }`;

  // ---- putting a sky together ----------------------------------------------------------------------------------------------------
  // level of quality. gas: a side of the gas in points of its picture (on a screen of fewer than 700, or more than 1200 lines another one), steps through it, octaves; shade, walk: the block of light in
  // it and the steps to each lamp; tile: so much of a side is painted in one go (a weak card that gets too much at once is taken away from the page); dots a degree of the pictures of the worlds and their largest size
  const HALF = 1.22, CLOUDS = 8500;      // ULTRA: where the near gas ends, and how far away (units) it is taken to be when one flies
  const LEVEL = {
    low: { gas: 768, few: 512, steps: 38, oct: 6, shade: 32, walk: 8, tile: 256, dots: 14, max: 1024, stars: 5000, env: 128 },
    high: { gas: 1024, much: 1536, steps: 46, oct: 7, shade: 48, walk: 12, tile: 256, dots: 26, max: 2048, stars: 14000, env: 256 },
    ultra: { gas: 1024, near: 2048, far: 2048, steps: 160, oct: 9, shade: 96, walk: 24, tile: 512, dots: 48, max: 4096, stars: 30000, env: 512 },
  };
  const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]), V4 = (a) => new THREE.Vector4(a[0], a[1], a[2], a[3]), u = (value) => ({ value });
  const FACES = [[[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]], [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]]];      // way through the middle of a side, to its right, up
  // a small generator of its own: the same stars every time, and nothing drawn from the game's dice
  const dice = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const ORDER = { stars: 1002, sun: 1004, world: 1006, ring: 1015, mount: 1016 };      // (the dome itself: 1000, drawFrame in sf_gfx.js)
  const PRE = { side: 2 /* both */, transparent: false, depthTest: true, depthWrite: false, blending: 5 /* THREE.CustomBlending */, blendEquation: 100, blendSrc: 201 /* One */, blendDst: 205 /* OneMinusSrcAlpha */, blendSrcAlpha: 200, blendDstAlpha: 201 };      // colour already times cover; the picture's own alpha stays 1

  // every shader of the skies: [fragment, vertex, state]. Each gets one material that stays (SpaceSky.keep): gfx.handOver finds it and gives it to the browser with all others,
  // which translates them side by side; as long as it lives, all others of its text share that translation. One after the other, each when it was first drawn with, they cost seconds
  const SHADERS = { cells: [CELLS_FS], shade: [NOISE + GASWHERE + SHADE_FS], gas: [NOISE + GASWHERE + GAS_FS, GAS_VS], dome: [DOME_FS, DIR_VS, { depthTest: true }], stars: [STAR_FS, STAR_VS, PRE], sun: [NOISE + SUN_FS, CARD_VS, PRE], glare: [NOISE + GLARE_FS, GLARE_VS, Object.assign({}, PRE, { transparent: true, depthTest: false })], card: [CARD_FS, CARD_VS, PRE], hole: [NOISE + HOLE_FS], disc: [DISC_FS, CARD_VS, PRE], ring: [RING_FS, RING_VS, PRE], mirror: [MIRROR_FS] };
  const LIVE = ['gas', 'terra', 'giant', 'comet', 'pulsar'];      // (ULTRA: drawn anew in every frame, they turn and change)
  for (const k in KIND) SHADERS['k_' + k] = [NOISE + BODY + KIND[k]]; for (const k of LIVE) SHADERS['l_' + k] = [NOISE + BODY + KIND[k], CARD_VS, PRE];

  class SpaceSky {
    constructor(gfx) {
      this.gfx = gfx; this.U = gfx.U; this.on = false; this.row = null; this.level = null; this.group = new THREE.Group(); this.group.name = 'objects';      // (the name: sf_taa.js looks for things that move, nothing here does)
      this.own = []; this.keep = {}; this.live = []; this.prof = null; this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
      const g = this.tri = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
      this.card = new THREE.PlaneGeometry(2, 2); this.hole = { uHole: u(new THREE.Vector4()), uHoleT: u(new THREE.Vector3(1, 0, 0)), uHoleB: u(new THREE.Vector3(0, 1, 0)), uHoleHalf: u(1), uBent: u(null) }; this.uPx = u(1); this.uGas = u(null); this.uNear = u(null); this.uGas2 = u(null); this.uNear2 = u(null); this.shift = new THREE.Vector4(); this.fine = null; this.uTime = this.U.uTime; this.ms = 0; this.later = false; this.due = false; this.keepOf = SHADERS;
    }
    // the names of the shaders a row draws with
    wants(row) { const w = ['cells', 'shade', 'gas', 'dome', 'stars', 'card', 'mirror']; if (row.sun.face) { w.push('sun'); if (this.gfx.quality.taa) w.push('glare'); } if (row.ring) w.push('ring'); if ((row.mounts || []).length) w.push('k_mount'); for (const x of row.worlds) for (const n of x.kind === 'hole' ? ['hole', 'disc'] : [(this.gfx.quality.taa && LIVE.includes(x.kind) ? 'l_' : 'k_') + x.kind]) if (!w.includes(n)) w.push(n); return w; }
    // their materials, made and not yet drawn with. true: all of them are translated, a sky can be drawn without waiting
    prepare(row) {
      const r = this.gfx.renderer, gl = r.getContext(), x = gl.getExtension('KHR_parallel_shader_compile'); let ok = true;
      for (const n of this.wants(row)) { const m = this.keep[n] || (this.keep[n] = this.material(SHADERS[n][0], SHADERS[n][1], SHADERS[n][2], n === 'dome' ? Object.assign({ uGas: this.uGas, uNear: this.uNear, uGas2: this.uGas2, uNear2: this.uNear2, uShift: { value: this.shift } }, this.hole) : {})), P = r.properties.get(m).currentProgram; if (!P || (x && !P._ready && !gl.getProgramParameter(P.program, x.COMPLETION_STATUS_KHR))) ok = false; } return ok;
    }
    // from gfx.setLook: a look with a row of ours -> its light (built, or as it stands); any other -> the sky of a planet again
    look(L) {
      const U = this.U, gfx = this.gfx;
      if (!L.space) { if (this.on) { this.on = false; U.uSlab.value.w = 0; gfx.sky.material = gfx.skyMat; gfx.sky.remove(this.group); this.free(); } return null; }
      const row = L.space; if (row !== this.row || this.level !== gfx.quality.id || this.due) {
        // while a map is loaded (later: sf_space.js): the shaders go to the browser with all others, the sky is drawn right before the first picture; until then a plain light in its place
        this.due = !this.prepare(row) && this.later; if (!this.due) this.build(row, gfx.quality.id); else { this.free(); const f = new Float32Array(27); SF.shAdd(f, 0, 1, 0, row.fill, 4 * Math.PI); this.dome = this.keep.dome; this.light = { sh: f, up: row.fill, dn: row.fill, suns: [at(...row.sun.at), at(row.back[0], row.back[1])], land: [0, 0, 0], waterSky: row.fill, waterSun: [0, 0, 0] }; this.mean = null; }
      }
      if (!this.on) { this.on = true; gfx.sky.material = this.dome; gfx.sky.add(this.group); }
      const d = row.dust; U.uSlab.value.set(d.y, d.h, 0, 1); U.uSlabCol.value.fromArray(d.col); U.uSlabSun.value.fromArray(d.sun); return this.light;
    }
    material(fs, vs, extra, un) { const m = new THREE.ShaderMaterial(Object.assign({ uniforms: un, vertexShader: vs || VS, fragmentShader: fs, depthTest: false, depthWrite: false, blending: 0 }, extra)); m.toneMapped = false; return m; }
    // a material of that shader with these numbers in it
    mat(name, un) { const S = SHADERS[name]; if (S[0].indexOf('uN3') >= 0) un.uN3 = this.cells(); return this.material(S[0], S[1], S[2], un); }
    cells() {
      if (this._n3) return this._n3; const r = this.gfx.renderer, n = 64, t = new THREE.WebGL3DRenderTarget(n, n, n), T = t.texture; t.depthBuffer = false; T.type = THREE.HalfFloatType; T.format = THREE.RGBAFormat; T.wrapS = T.wrapT = T.wrapR = THREE.RepeatWrapping; T.minFilter = T.magFilter = THREE.LinearFilter; T.generateMipmaps = false;
      const m = this.mat('cells', { uZ: u(0) }), prev = r.getRenderTarget(); for (let z = 0; z < n; z++) { m.uniforms.uZ.value = z; this.pass(m, t, z); } m.dispose(); r.setRenderTarget(prev); return this._n3 = u(T);
    }
    pass(m, target, face) { const r = this.gfx.renderer; this.quad.material = m; r.setRenderTarget(target, face || 0); r.render(this.scene, this.cam); }
    target(w, h, extra) { const t = new THREE.WebGLRenderTarget(w, h, Object.assign({ type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, extra)); this.own.push(t); return t; }
    // is the sun behind one of the worlds (H/8), or no star at all (the galaxy of M/5, the giant of H/10): then nothing glares
    hidden(row) { return !row.sun.face || (row.worlds || []).some((w) => { const a = at(...row.sun.at), b = at(...w.at); return !/galaxy|comet|pulsar/.test(w.kind) && Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) / RAD < w.r * 0.97; }); }
    free() { if (this.glare) { this.gfx.fxScene.remove(this.glare); this.glare.material.dispose(); this.glare = null; } if (this.fine) { this.fine.mat.dispose(); this.fine.block.dispose(); this.fine = null; } for (const o of this.own) o.dispose(); this.own.length = 0; this.live.length = 0; this.prof = null; for (const c of this.group.children.slice()) { this.group.remove(c); c.material.dispose(); if (c.geometry !== this.card && c.geometry !== this.tri) c.geometry.dispose(); } this.row = null; }
    add(geo, mat, order, points) { const m = points ? new THREE.Points(geo, mat) : new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; m.matrixAutoUpdate = false; this.group.add(m); return m; }

    build(row, level) {
      const t0 = performance.now(), gfx = this.gfx, r = gfx.renderer, L = LEVEL[level] || LEVEL.high, h = gfx.post.h || 1080, Q = this.Q = Object.assign({}, L, { gas: h < 700 && L.few || h > 1200 && L.much || L.gas }, L.far ? { far: h > 1700 ? 4096 : h > 1200 ? 3072 : 2048, near: h > 1700 ? 3072 : 2048 } : {}), prev = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; this.free(); this.row = row; this.level = level;
      const sunD = this.sunD = at(...row.sun.at), H = this.hole; H.uHole.value.set(0, 0, 1, 0);
      this.bakeGas(row); this.prepare(row); this.dome = this.keep.dome;
      if (row.sun.face) { const f = row.sun.r * RAD, half = Math.tan(38 * RAD), c = row.sun.col, m = Math.max(...c); this.add(this.card, this.mat('sun', Object.assign(this.frame(sunD, half), { uFace: u(V3(c.map((v) => v / m * row.sun.face))), uSunK: u(new THREE.Vector4(f, row.sun.corona, row.sun.glare, 0)), uTime: this.uTime })), ORDER.sun);
        // the light in the eye: over everything, but not where a world of this sky stands before the sun
        if (gfx.quality.taa && !this.hidden(row)) { const wide = Math.tan(50 * RAD); this.glare = new THREE.Mesh(this.card, this.mat('glare', Object.assign(this.frame(sunD, wide), { uFace: u(V3(c.map((v) => v / m * row.sun.face))), uSunK: u(new THREE.Vector4(f, row.sun.corona, row.sun.glare, 1)), uTime: this.uTime, uPrev: this.U.uPrev, uPrevK: this.U.uPrevK }))); this.glare.frustumCulled = false; this.glare.matrixAutoUpdate = false; this.glare.renderOrder = 8; gfx.fxScene.add(this.glare); } }
      const order = row.worlds.map((w, i) => i).sort((a, b) => (row.worlds[b].kind === 'galaxy') - (row.worlds[a].kind === 'galaxy')); order.forEach((i, n) => this.world(row, row.worlds[i], i, ORDER.world + n));
      if (row.ring) this.ring(row, row.ring);
      this.mounts = []; this.way = new THREE.Vector3(); (row.mounts || []).forEach((m, i) => this.world(row, { kind: 'mount', at: m, r: m[2], seed: row.gas.seed * 0.37 + i * 5.3, pole: [row.gas.seed * 17 + i * 97, 20 + (i * 37) % 60], pal: [row.rock.a, row.rock.b] }, 100 + i, ORDER.mount + i));
      this.gather(row, r); r.setRenderTarget(prev); r.autoClear = ac; this.ms = performance.now() - t0;
    }
    // a picture that stands at a place in the sky: the two ways along it, half its size (as a tangent)
    frame(c, half, along) { const C = V3(c), t = along ? V3(along) : new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), C); t.addScaledVector(C, -t.dot(C)); if (t.lengthSq() < 1e-6) t.set(1, 0, 0); t.normalize(); return { uC: u(C), uT: u(t), uB: u(new THREE.Vector3().crossVectors(C, t)), uHalf: u(half) }; }
    axes(pole, spin) { const y = V3(pole).normalize(), x = new THREE.Vector3().crossVectors(y, Math.abs(y.y) < 0.95 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize().applyAxisAngle(y, spin || 0), z = new THREE.Vector3().crossVectors(x, y); return new THREE.Matrix3().set(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z); }
    // the gas of a row, painted into cubes. ULTRA has it in two halves, a near one that hides and a far one: flying on, the near clouds move before the far ones (update). There a coarse
    // picture is there at once and a fine one comes in while one flies, tile by tile (refine)
    bakeGas(row) {
      const Q = this.Q, g = row.gas, mi = row.milky, spot = (i) => g.spots[i], k = (deg) => 1 / (1 - Math.cos(deg * RAD));
      const arr = (n, f) => Array.from({ length: n }, (_, i) => f(i)), zero = [0, 0, 0, 0];
      const U = { uFx: u(new THREE.Vector3()), uFy: u(new THREE.Vector3()), uFz: u(new THREE.Vector3()), uRow: u(new THREE.Vector2()), uSteps: u(Q.steps), uPart: u(new THREE.Vector3(0.55, 2.3, 1)), uLeast: u(Q.steps > 100 ? 0.004 : 0.015), uOct: u(Q.oct), uLamps: u(g.lamps.length), uA: u(new THREE.Vector4(g.size, g.warp, g.thread, g.form || g.seed)), uB: u(new THREE.Vector4(g.level, g.gain, g.glow, 0)), uThick: u(g.thick), uFar: u(Q.gas * 0.42), uBase: u(new THREE.Vector3().fromArray(g.base || [0, 0, 0])),
        uBand: u(V4([...at(g.belt[0], g.belt[1]), g.belt[3] ? g.belt[2] : 0])), uSpot: u(arr(4, (i) => V4(spot(i) ? [...at(spot(i)[0], spot(i)[1]), k(spot(i)[2])] : zero))), uSpotC: u(arr(4, (i) => V4(spot(i) ? [spot(i)[4], spot(i)[5], spot(i)[6], spot(i)[3]] : zero))),
        uLamp: u(arr(6, (i) => { const l = g.lamps[i]; return V4(l ? [...at(l[0], l[1]).map((v) => v * l[2]), l[3]] : zero); })), uLampC: u(arr(6, (i) => V3(g.lamps[i] ? g.lamps[i].slice(4) : zero))), uThin: u(V3(g.thin)), uDeep: u(V3(g.deep)), uDust: u(V3(g.dust)),
        uMilky: u(V4([...at(...mi.pole), mi.warm[0] + mi.cool[0] > 0 ? mi.width : 0])), uCore: u(V4([...at(...mi.core), g.belt[3]])), uCool: u(V3(mi.cool)), uWarm: u(V3(mi.warm)) };
      const D = Object.assign({ from: 0.045, wide: 0.035, more: -0.01, dense: 70 }, g.clump), W = Object.assign({ n: 0.5, at: 0.02, wide: 0.012, col: g.thin }, g.sheet), O = Object.assign({ r: 1.3, deep: 0.16, draw: 0.35, dark: 0.8, open: 0.16, wide: 15 }, g.hollow), E = Object.assign({ smoke: 0.45, skin: 0.16, veil: 0.5, rim: 5.0 }, g.shine);
      U.uD = u(new THREE.Vector4(D.from, D.wide, D.more, D.dense)); U.uSheet = u(new THREE.Vector4(W.n, 0.5 + W.at, W.wide, 0)); U.uSheetC = u(new THREE.Vector4(W.col[0], W.col[1], W.col[2], 9)); U.uHol = u(new THREE.Vector4(O.r, O.deep, O.draw, O.dark)); U.uOpen = u(new THREE.Vector2(O.open, 1 / (1 - Math.cos(O.wide * RAD)))); U.uE = u(new THREE.Vector4(E.smoke, E.skin, E.veil, E.rim));
      // how much light gets where: a block of texels, each slice a picture
      const n = Q.shade, L = this.block(n, n * 2), ms = this.mat('shade', Object.assign({}, U, { uZ: u(0), uWalk: u(Q.walk) })); for (let z = 0; z < n * 2; z++) { if (z >= n && g.lamps.length <= 4) break; ms.uniforms.uZ.value = (z + 0.5) / (n * 2); this.pass(ms, L, z); } ms.dispose(); U.uShade = u(L.texture);
      const mat = this.mat('gas', U), two = !!Q.near; this.shift.set(0, 0, 0, 0);
      const now = two ? [this.side(Q.gas, [0.55, HALF, 0]), this.side(Q.gas, [HALF, 2.3, 1])] : [this.side(Q.gas, [0.55, 2.3, 1])]; for (const c of now) while (!this.tile(mat, c, Q.tile)); this.uGas.value = now[now.length - 1].cube.texture; this.uNear.value = two ? now[0].cube.texture : null;
      if (two) mat.uniforms.uPart.value.set(HALF, 2.3, 1); this.stars(row, mat); this.uGas2.value = this.uGas.value; this.uNear2.value = this.uNear.value;
      if (two) this.fine = { mat, block: L, was: now, now: [this.side(Q.near, [0.55, HALF, 0]), this.side(Q.far, [HALF, 2.3, 1])], come: 0 }; else { mat.dispose(); L.dispose(); }
    }
    // a cube to paint, and one tile of it. true: it was the last one
    side(size, part) { const slim = part[2] && this.gfx.post.thin && this.gfx.post.thin(), cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, format: slim ? 'RGB' : THREE.RGBAFormat, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); if (slim) cube.texture.internalFormat = 'R11F_G11F_B10F'; cube.scissorTest = true; this.own.push(cube); return { cube, size, part, at: 0 }; }
    tile(mat, c, tile) {
      const m = Math.ceil(c.size / tile), all = 6 * m * m, i = c.at % (m * m), f = Math.floor(c.at / (m * m)), F = FACES[f], U = mat.uniforms; U.uFz.value.fromArray(F[0]); U.uFx.value.fromArray(F[1]); U.uFy.value.fromArray(F[2]); U.uPart.value.fromArray(c.part); U.uFar.value = c.size * 0.42;
      c.cube.scissor.set((i % m) * tile, Math.floor(i / m) * tile, tile, tile); c.cube.texture.generateMipmaps = c.at === all - 1; this.pass(mat, c.cube, f); this.gfx.renderer.getContext().flush(); return ++c.at >= all;
    }
    // the fine picture: so many tiles for this frame, as the card has time (all at once while nothing moves), then it fades in over the coarse one
    refine(dt) {
      const F = this.fine, r = this.gfx.renderer; if (!F) return; if (F.come > 0) {
        F.come += Math.max(dt, 0.004) / 0.8; this.shift.w = Math.min(1, F.come); if (F.come < 1) return;
        this.uGas.value = this.uGas2.value; this.uNear.value = this.uNear2.value; this.shift.w = 0; for (const c of F.was) { this.own.splice(this.own.indexOf(c.cube), 1); c.cube.dispose(); } this.fine = null; return;
      }
      const ms = this.gfx.timer.ms, prev = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; let n = !(dt > 0) ? 12 : ms && ms < 7 ? 3 : ms && ms < 12 ? 2 : 1;
      while (n-- > 0) { const c = F.now.find((q) => !q.done); if (!c) { F.mat.dispose(); F.block.dispose(); this.uNear2.value = F.now[0].cube.texture; this.uGas2.value = F.now[1].cube.texture; F.come = 1e-3; break; } c.done = this.tile(F.mat, c, 256); }
      r.setRenderTarget(prev); r.autoClear = ac;
    }
    block(n, m) { const t = new THREE.WebGL3DRenderTarget(n, n, m), T = t.texture; t.depthBuffer = false; T.type = THREE.UnsignedByteType; T.format = THREE.RGBAFormat; T.minFilter = T.magFilter = THREE.LinearFilter; T.generateMipmaps = false; return t; }
    // the stars, and how much of the light of each comes through the gas: the painter of the gas goes its way once more, a point for every star
    stars(row, gas) {
      const S = row.stars, R = dice(Math.round(row.gas.seed * 977)), n = Math.round(this.Q.stars * S.n), lamps = row.gas.lamps, near = S.lamps === 0 ? 0 : 7, extra = (S.groups || []).reduce((a, g) => a + g[3], 0), N = n + extra + lamps.length * near, P = new Float32Array(N * 3), A = new Float32Array(N * 4), pole = at(...row.milky.pole), w = row.milky.width;
      // colour of a star by how hot it is, 0 red .. 1 blue
      const hue = (t) => t < 0.35 ? [1.25, 0.62 + t * 0.6, 0.30 + t * 0.9] : t < 0.65 ? [1.12, 0.98, 0.80 + (t - 0.35)] : [0.72 - (t - 0.65) * 0.5, 0.88, 1.35];
      let i = 0; const put = (x, y, z, f, t, far) => { const l = (Math.hypot(x, y, z) || 1) / (far || 3), c = t.length ? t : hue(t);      // (far: a star in the gas; all others stand behind it)
        P[i * 3] = x / l; P[i * 3 + 1] = y / l; P[i * 3 + 2] = z / l; A[i * 4] = c[0]; A[i * 4 + 1] = c[1]; A[i * 4 + 2] = c[2]; A[i * 4 + 3] = f; i++; };
      const flux = () => Math.min(0.020 * Math.pow(1 - R() * 0.99990, -0.86), 60) * S.far;      // many faint, few bright, as in a real sky
      while (i < n) { const y = R() * 2 - 1, a = R() * 2 * Math.PI, r = Math.sqrt(1 - y * y), x = Math.cos(a) * r, z = Math.sin(a) * r, h = (x * pole[0] + y * pole[1] + z * pole[2]) / w; if (R() > 0.34 + 0.66 * Math.exp(-h * h)) continue; put(x, y, z, flux(), Math.min(1, Math.max(0, S.blue + (R() + R() - 1) * 0.75))); }
      for (const g of S.groups || []) { const c = at(g[0], g[1]), k = g[2] * RAD; for (let q = 0; q < g[3]; q++) { const s = () => (R() + R() + R() - 1.5) * k * 0.9; put(c[0] + s(), c[1] + s(), c[2] + s(), flux() * 1.6 + 0.05, 0.75 + R() * 0.25); } }
      for (const l of lamps) { const c = at(l[0], l[1]), m = Math.max(l[4], l[5], l[6]), t = [4, 5, 6].map((q) => 0.35 + 0.75 * l[q] / m); for (let q = 0; q < near; q++) { const s = () => (q ? (R() + R() + R() - 1.5) * 0.055 : 0); put(c[0] + s(), c[1] + s(), c[2] + s(), (q ? 0.25 + 1.3 * R() * R() : 6) * Math.min(2, 0.4 + m), t, l[2]); } }      // the young stars themselves, each with a few smaller ones
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aStar', new THREE.BufferAttribute(A, 4));
      const w0 = 256, h0 = Math.ceil(N / w0), dim = this.target(w0, h0, { type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), pts = new THREE.Points(g, gas), r = this.gfx.renderer; gas.uniforms.uRow.value.set(w0, h0); pts.frustumCulled = false; this.quad.visible = false; this.scene.add(pts); r.setRenderTarget(dim); r.render(this.scene, this.cam); this.scene.remove(pts); this.quad.visible = true; gas.uniforms.uRow.value.set(0, 0);
      this.starMesh = this.add(g, this.mat('stars', { uPx: this.uPx, uDim: u(dim.texture), uHole: this.hole.uHole, uNear: this.uNear, uShift: { value: this.shift } }), ORDER.stars, true);
    }
    world(row, w, i, order) {
      const Q = this.Q, C = at(...w.at), sun = this.sunD, a = w.r * RAD, ball = w.kind === 'gas' || w.kind === 'terra' || w.kind === 'moon', high = w.high || 0.004, R = dice(1 + Math.round((w.seed || 1) * 131));
      const half = ball ? Math.tan(a) * (1 + high * 9) + 0.004 : w.kind === 'giant' ? Math.tan(a * 1.55) : w.kind === 'broken' ? Math.tan(a) * 2.1 : w.kind === 'mount' ? Math.tan(a) * 1.16 : w.kind === 'hole' ? Math.tan(w.out * RAD) : Math.tan(a) * (w.kind === 'galaxy' ? 1.12 : 1), dist = w.kind === 'galaxy' ? 1 / Math.tan(a) : w.kind === 'hole' ? 2.598 / Math.sin(a) : 1 / Math.sin(a);
      const level2 = this.gfx.quality.taa && LIVE.includes(w.kind), size = level2 ? 4 : Math.max(256, Math.min(Q.max, 2 ** Math.round(Math.log2(2 * Math.atan(half) / RAD * Q.dots)))), F = this.frame(C, half, w.kind === 'comet' ? sun.map((v) => -v) : null), pic = level2 ? null : this.target(size, size, w.kind === 'hole' ? {} : { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
      const rot = this.axes(w.pole ? at(...w.pole) : [0, 1, 0], (w.seed || 0) * 2.1), c = row.sun.col, pal = w.pal || [];
      if (w.kind === 'hole') {
        const b = this.target(size, size), U = Object.assign({ uDist: u(dist), uRot: u(rot), uMode: u(0) }, F), m = this.mat('hole', U); this.pass(m, pic); U.uMode.value = 1; this.pass(m, b); m.dispose();
        const H = this.hole; H.uHole.value.set(C[0], C[1], C[2], 2 / dist); H.uHoleT.value.copy(F.uT.value); H.uHoleB.value.copy(F.uB.value); H.uHoleHalf.value = half; H.uBent.value = b.texture;
        const e = rot.elements, to = [-(C[0] * e[0] + C[1] * e[1] + C[2] * e[2]), -(C[0] * e[6] + C[1] * e[7] + C[2] * e[8])];      // toward us, in the plane of the disc
        this.add(this.card, this.mat('disc', Object.assign({ uTex: u(pic.texture), uBent: H.uBent, uNoise: u(this.gfx.tex.macro), uDisc3: u(new THREE.Vector4(Math.tan(w.out * RAD) * dist * 0.90, to[0], to[1], 0)), uTime: this.uTime }, F)), order); return;
      }
      const k = w.kind === 'giant' || w.kind === 'galaxy' ? 1 : w.kind === 'mount' ? 0.62 : 0.27, U = Object.assign({ uSun: u(V3(sun)), uSunC: u(V3(c.map((v) => v * k))), uSky: u(V3((w.fill || row.fill).map((v) => v * 0.16))), uAir: u(V3(w.air || [0, 0, 0])), uPal: u(Array.from({ length: 6 }, (_, q) => V3(pal[q] || pal[pal.length - 1] || [0, 0, 0]))), uDist: u(dist), uPx: u(level2 ? 0.002 * dist : 2 * half / size * dist * 1.2), uHigh: u(high), uSeed: u(w.seed || 0), uRot: u(rot), uOct: u(Math.min(Q.oct, 8)), uLive: u(new THREE.Vector4()),
        uK: u(new THREE.Vector4()), uK2: u(new THREE.Vector4(w.towns || 0, w.fires || 0, w.dusk === undefined ? 0 : 1 - w.dusk, w.kind === 'moon' ? 0 : 1)) }, F);
      if (w.kind === 'gas') { const g = row.ring && row.ring.of === row.worlds.indexOf(w) ? row.ring : null; U.uK.value.set(w.turb || 1, 0, 0, 0); U.uRingN = u(g ? V3(at(...g.pole)) : new THREE.Vector3(0, 1, 0)); U.uRingR = u(g ? new THREE.Vector2(g.from, g.to) : new THREE.Vector2()); U.uProf = u(g ? this.profile(g) : null); }
      if (w.kind === 'gas' || w.kind === 'terra') { U.uStorm = u(Array.from({ length: 5 }, (_, q) => { const la = (R() - 0.5) * 1.1, lo = R() * 6.283, s = V3([Math.cos(lo) * Math.cos(la), Math.sin(la), Math.sin(lo) * Math.cos(la)]); if (!q) { s.copy(V3(C).negate().applyMatrix3(rot.clone().transpose())); s.y -= 0.30; s.x += 0.32; s.normalize(); } return new THREE.Vector4(s.x, s.y, s.z, q ? 0.07 + R() * 0.10 : 0.20); })); }
      if (w.kind === 'terra') U.uK.value.set(w.size || 1.4, w.sea, w.cloud, w.cracks || 0);
      if (w.kind === 'galaxy') U.uK.value.set(w.bright || 0.34, 0, 0, 0);
      if (w.kind === 'broken') { const h = F.uT.value.clone().multiplyScalar(-w.hit[0]).addScaledVector(F.uB.value, w.hit[1]).addScaledVector(F.uC.value, -w.hit[2]).normalize(); U.uHit = u(h); U.uBit = u(Array.from({ length: 26 }, () => { const v = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(1.5), q = 0.72 + Math.pow(R(), 0.8) * 1.05; v.addScaledVector(h, 1).normalize().multiplyScalar(q); return new THREE.Vector4(v.x, v.y, v.z, (0.035 + 0.16 * Math.pow(R(), 2.2)) * (1.25 - 0.45 * q)); })); }
      if (w.kind === 'mount') {
        const way = () => { const y = R() * 2 - 1, q = R() * 6.2832, e = Math.sqrt(1 - y * y); return [Math.cos(q) * e, y, Math.sin(q) * e]; }, L = [1, 0.50 + R() * 0.26, 0.44 + R() * 0.24]; U.uK.value.set(L[0] * 0.98, L[1], L[2], 0);
        const far = (v) => Math.hypot(v[0] * L[0], v[1] * L[1], v[2] * L[2]); U.uCut = u(Array.from({ length: 8 }, () => { const v = way(); return new THREE.Vector4(v[0], v[1], v[2], far(v) * (0.66 + R() * 0.24)); })); U.uBite = u(Array.from({ length: 5 }, () => { const v = way(), e = 1 / Math.hypot(v[0] / L[0], v[1] / L[1], v[2] / L[2]), b = 0.18 + R() * R() * 0.5, z = e + b * (0.45 + R() * 0.3); return new THREE.Vector4(v[0] * z, v[1] * z, v[2] * z, b); }));
      }
      if (level2) { const m = this.mat('l_' + w.kind, U); this.add(this.card, m, order); this.live.push({ U, dist, day: w.day || 1500, polar: w.aurora || 0 }); return; }
      const m = this.mat('k_' + w.kind, U); this.pass(m, pic); m.dispose();
      const card = this.add(this.card, this.mat('card', Object.assign({ uTex: u(pic.texture) }, F)), order); if (w.kind === 'mount') this.mounts.push({ F, C: F.uC.value.clone(), T: F.uT.value.clone(), far: 1050 / Math.tan(a), card });
    }
    // how dense at each radius and which colour: broad belts, fine grooves, a few clean gaps (one line of texels; for the ring and for its shadow)
    profile(g) {
      if (this.prof && this.prof.of === g) return this.prof.t; const R = dice(g.seed * 7919), n = 2048, D = new Uint8Array(n * 4);
      const noise = (f) => { const v = Array.from({ length: f + 2 }, () => R()); return (x) => { const q = x * f, i = Math.min(f, q | 0), t = q - i, s = t * t * (3 - 2 * t); return v[i] * (1 - s) + v[i + 1] * s; }; }, o = [5, 13, 37, 120, 420, 1100].map(noise), gaps = Array.from({ length: 5 }, () => [0.12 + R() * 0.8, 0.003 + R() * 0.012]); gaps.push([0.56, 0.026]);
      for (let i = 0; i < n; i++) { const x = i / (n - 1); let d = o[0](x) * 0.42 + o[1](x) * 0.34 + o[2](x) * 0.22 + (o[3](x) - 0.5) * 0.34 + (o[4](x) - 0.5) * 0.26 + (o[5](x) - 0.5) * 0.14; d = Math.max(0, Math.min(1, (d - 0.20) * 1.9)); for (const q of gaps) d *= 1 - Math.exp(-(((x - q[0]) / q[1]) ** 4)) * 0.94; d *= Math.min(1, x / 0.10) * Math.min(1, (1 - x) / 0.05) * g.dense; const c = 0.72 + 0.34 * o[2](x) + (o[1](x) - 0.5) * 0.3; D[i * 4] = Math.min(255, g.col[0] * c * 255); D[i * 4 + 1] = Math.min(255, g.col[1] * c * (0.94 + 0.1 * o[0](x)) * 255); D[i * 4 + 2] = Math.min(255, g.col[2] * c * (0.86 + 0.24 * o[0](x)) * 255); D[i * 4 + 3] = d * 255; }
      const t = new THREE.DataTexture(D, n, 1); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; this.own.push(t); this.prof = { of: g, t }; return t;
    }
    ring(row, g) {
      const w = row.worlds[g.of], C = at(...w.at), dist = 1 / Math.sin(w.r * RAD), rot = this.axes(at(...g.pole)), e = rot.elements, P = [], I = [], N = 360, t = this.profile(g);
      for (let i = 0; i <= N; i++) { const a = i / N * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), k = 1 / Math.cos(Math.PI / N); P.push(c * g.from, 0, s * g.from, c * g.to * k, 0, s * g.to * k); if (i < N) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I); const X = new THREE.Vector3(e[0], e[1], e[2]), Y = new THREE.Vector3(e[3], e[4], e[5]), Z = new THREE.Vector3(e[6], e[7], e[8]);
      this.add(geo, this.mat('ring', { uC: u(V3(C)), uX: u(X), uZ: u(Z), uN: u(Y), uDist: u(dist), uPx: u(0.004), uR: u(new THREE.Vector2(g.from, g.to)), uProf: u(t), uNoise: u(this.gfx.tex.macro), uSunD: u(V3(this.sunD)), uSunC: u(V3(row.sun.col.map((v) => v * 0.27))) }), ORDER.ring);
    }
    // the whole sky into a small cube (without stars, sun and dust): what hulls mirror, and as nine numbers the soft light it throws
    gather(row, r) {
      const env = this.env = new THREE.WebGLCubeRenderTarget(this.Q.env, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); this.own.push(env);
      const s = new THREE.Scene(), dome = new THREE.Mesh(this.tri, this.dome), hide = this.group.children.filter((c) => c.renderOrder === ORDER.stars || c.renderOrder === ORDER.sun), home = this.group.parent; dome.frustumCulled = false; dome.renderOrder = -1000; for (const c of hide) c.visible = false;
      s.add(dome); s.add(this.group); const cam = new THREE.CubeCamera(0.1, 10, env); cam.update(r, s); for (const c of hide) c.visible = true; s.remove(this.group); if (home) home.add(this.group);
      const m = this.mir || (this.mir = this.mat('mirror', { uCube: u(null), uMode: u(1) })), W = 64, Hh = 32, t = new THREE.WebGLRenderTarget(W, Hh, { depthBuffer: false }), px = new Uint8Array(W * Hh * 4); m.uniforms.uCube.value = env.texture; m.uniforms.uMode.value = 1; this.pass(m, t); r.readRenderTargetPixels(t, 0, 0, W, Hh, px); t.dispose();
      const sh = new Float32Array(27), dA = 4 * Math.PI / (W * Hh), mean = [0, 0, 0];
      for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) { const q = (j * W + i) * 4, e = Math.pow(2, px[q + 3] - 128) / 255, y = (j + 0.5) / Hh * 2 - 1, k = Math.sqrt(1 - y * y), a = ((i + 0.5) / W - 0.5) * 2 * Math.PI, c = [0, 1, 2].map((n) => px[q + n] * e); for (let n = 0; n < 3; n++) mean[n] += c[n] / (W * Hh); SF.shAdd(sh, Math.cos(a) * k, y, Math.sin(a) * k, c.map((v, n) => v * row.shade + row.fill[n]), dA); }
      const b = row.back, bd = at(b[0], b[1]), up = SF.shEval(sh, 0, 1, 0), dn = SF.shEval(sh, 0, -1, 0); this.mean = mean; this.light = { sh, up, dn, suns: [this.sunD, bd], land: [0, 0, 0], waterSky: up, waterSun: [0, 0, 0] };
    }
    mirror(r, target) { const m = this.mir; m.uniforms.uCube.value = this.env.texture; m.uniforms.uMode.value = 0; const ac = r.autoClear; r.autoClear = false; this.pass(m, target); r.autoClear = ac; }
    // before a picture is drawn: how large a point of the screen is
    // x, y, z: how far the eye has gone since the last picture (units). The mountains are some 1000 units large, so it says how far away they are: that is how slowly they
    // move against the sky. After a long way they stand still in the end (eight degrees): the field is a ring, and one never comes to them
    update(h, x, y, z) {
      this.uPx.value = Math.max(0.9, h / 1080); { const t = this.uTime.value + 40; for (const l of this.live) { l.U.uLive.value.set(t, t / l.day * 6.2832, t / l.day * 8.6, l.polar); l.U.uPx.value = 1.7 / h * l.dist; } } const W = this.way, go = Math.hypot(x || 0, y || 0, z || 0); if (!(go > 1e-4) || go > 60 || !this.mounts) return;
      W.x += x; W.y += y; W.z += z; { const k = 1 / (CLOUDS * (1 + W.length() / (CLOUDS * 0.14))); this.shift.x = W.x * k; this.shift.y = W.y * k; this.shift.z = W.z * k; }      // (the near half of the gas, on ULTRA)
      for (const m of this.mounts) { const d = this._d || (this._d = new THREE.Vector3()), k = 1 / (m.far * (1 + W.length() / (m.far * 0.14))), C = m.F.uC.value; d.copy(m.C).addScaledVector(W, -k).normalize(); C.copy(d); const T = m.F.uT.value.copy(m.T); T.addScaledVector(C, -T.dot(C)).normalize(); m.F.uB.value.crossVectors(C, T); }
    }
  }
  SF.SpaceSky = SpaceSky;

  // a finished look for gfx.setLook: everything a planet's sky needs is still there (nobody has to ask where he is), only no air
  SF.spaceLook = function (id) {
    const R = SF.spaceRow(id), L = SF.lookFor('SPACE', 'Death'), z = [0, 0, 0];
    return Object.assign(L, { space: R, sky: 'space', zenith: z, mid: z, low: z, horizon: z, horizonSun: z, glow: z, cloud: z, sun1: R.sun.col, sun2: R.back.slice(2), sun2on: 0, disc1: z, disc2: z, disc: [R.sun.r * RAD, 0, 0, 0], soft: 0.010, ground: z, lamps: [], haze: 0, clouds: 0, stars: 0, starLow: 0, moon: [0, 0, 1, 0], moonCol: z, grade: R.grade, airless: 1 });
  };
})(typeof window !== 'undefined' ? window : globalThis);
