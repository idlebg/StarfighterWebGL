# ART_DIRECTION — the look bible

How idleStarF looks, which values make it look that way, and which concept image each choice serves. Written at the end
of the look polish run (2026-12-15, `docs/ai/reports/RUN_LOOK.md`). Change the look here first, then in the code.

The references in `docs/art/` are offline AI renders, not game captures. We match their **palette, light and signature
effects**, not their photoreal detail. Everything is procedural: no image, model or sound files.

| Reference | What we take from it | Bench scene (`?scene=`) |
|---|---|---|
| `concept_general_view.jpeg` | teal-navy sea, sand and foam lines, platforms, violet distance | `look-islands`, `look-water-*` |
| `concept_lava_carving.jpg` | black crust with orange cracks, block-sized heat, violet plumes, two suns | `look-lava` |
| `concept_base_strike.jpg` | magenta beams, burning towers, smoke columns, warm ground, craters of soil | `look-base`, `look-chain` |
| `concept_pyramid_strike.jpg` | lattice glass pyramid, plasma orb, fireballs, amber HUD frames | `look-pyramid` |
| `concept_fortress_mission.jpg` | calm mirrors of water, night-side indigo | `look-sunset`, `look-water-away` |
| `concept_mountains.jpeg` | strata and ledges on cliffs and cut walls, grass only on top (materials only, not its grey sky) | `look-crater`, `look-canyon` |

Capture: `python tools/screens.py --gpu --to docs/screens/polish/NN_ --look` (real GPU, frozen last frame). Before / after
of the polish run: `docs/screens/polish/before_after.jpg`.

## Rules of the look

1. **Linear light, HDR, one tone curve.** Colours written by hand are sRGB (`aColor`) or linear (`SF.PLANET_LOOK`, FX);
   shaders work in linear; only the composite pass (ACES + grade) writes sRGB. Never tone-map in a material.
2. **Nothing near is hazy.** Haze is distance only. If the ground at 100 units looks violet, something is wrong.
3. **Ground keeps its own colour**: grass green, soil brown, rock tan to red, concrete grey. The sky colours the *shade*.
4. **Black is reserved** for lava crust and soot. Carved walls are strata; shaded slopes stay readable.
5. **Only these glow**: suns, lava, fire, beams, plumes, crystals, plasma, lamps. White cores are small.
6. **Everything wraps**: world frequencies are multiples of 1/2048 (`KU`, `KW`, `rotI` with integers).
7. **The look reads the simulation and never writes it** (CONTRACTS C23, C29).

## Light and sky (`sf_gfx.js`: `SF.ATMOS`, `SF.PLANET_LOOK`)

| | Value (linear) | Note |
|---|---|---|
| Sun 1 | 19.5° up, colour 4.00 / 2.95 / 2.05, disc radius 0.044 rad at 15 / 13.2 / 10.8 | crisp edge, short rays; the halo is small on purpose (T-001) |
| Sun 2 | lower, left; 0.62 / 0.13 / 0.42, radius 0.024 | soft pink disc; its own water path |
| Sky zenith → mid → low | 0.022 0.020 0.115 → 0.064 0.036 0.195 → 0.345 0.082 0.270 | indigo → violet → magenta |
| Horizon away / toward the sun | 0.235 0.105 0.245 / 1.12 0.31 0.24 | the orange band only burns on the sun's side |
| Ambient up / down | 0.450 0.390 0.600 / 0.270 0.200 0.180 | violet shade, soil bounce |
| Haze | `1 - exp(-(d / 1250)^1.55)`, all sky by 1,900 units | thinner with altitude |

Clouds are baked into a 4096 × 512 panorama (u azimuth, v √height), refreshed every ~25 frames, lit from the sun's side.
Cloud **objects** (id 60) are soft particles. Terrain shadows are exact: `SF.Fields` stores, for both suns, the height of
the shadow plane over every point (doubling, ten passes, only when the ground changed). Object shadows: two cascades
(±46 units around the ship, ±430 for the base).

**Exposure** adapts: 1.0 in the open, up to ~1.9 deep in a canyon, down to 0.6 beside fresh lava (`adapt` in `sf_main.js`).

**Grade:** ACES (Hill) × 1.35, shadows × (0.955, 0.965, 1.10), highlights × (1.035, 1.0, 0.955), saturation 1.14,
vignette 0.42 r², 16 % S-curve, dither. Bloom 0.17 from luminance 0.55–2.6.

## Planets

`SF.PLANET_LOOK[graphics]` shifts the same scene: EARTH / EARTH2 dusk; ICE snow (ground tinted by luminance, `mono`) under
blue; CHEMICAL amber smog and green water; WARRIOR red earth, crimson sky; DEATH grey-violet night. `lush` (0..1) controls
woodland, bushes and grass tufts.

## Ground (`sf_matgen.js`, `sf_terrain_shader.js`)

Six GPU-made 1024² layers: grass, soil, rock, sand, pad, crust (albedo + height, normal + roughness + AO).

| Where | Material |
|---|---|
| flat land | grass at three scales, dry / lush / woodland patches from a world-sized noise map |
| slope > ~0.15 | cliff rock, 42 % strata tint, moss on ledges |
| dug ground | 90 % strata on the walls (brown, tan, red, grey beds), soil + rubble on the floor, soot capped at 30 % |
| coast tiles (`S_MAP` 16–22, 70–87) | beach sand, wet at the line. These are the original's grass ↔ water tiles |
| pads (`S_MAP` pad tiles) | worn slabs with a kerb; per 8 × 8 cells a landing circle, hatched box or taxi line |
| pad strips 2–4 cells wide | asphalt road, dashed centre line, edge lines |

**Lava:** temperature = heat × 0.90 − crust height × 1.04 ± block noise: plates stay dark even at full heat, cracks run
white-yellow → orange → red and close as the cell cools; then scorch. It lights walls, buildings and the ship's belly.
**Scatter** (`sf_scatter.js`): bushes < 2.6 units, rocks (dense in craters), grass tufts near the ship. No collision.

## Water (`SF.WATER_Y` = −0.42)

The shore is the B-spline of the cells plus a little noise, never the cell grid. Sea bed tinted by absorption (red first),
body 0.0035 0.024 0.046, shallows 0.028 0.205 0.215. Planar reflection of the real scene (half size on High), Fresnel
F0 = 0.02, smeared downward. Sun glitter is GGX on the ripples. Foam: thin lace at the line, two rolling lines, sparse caps;
bays and rivers are calm (a third of the waves).

## Effects (`sf_fx.js`)

One sorted, depth-aware particle layer (premultiplied: fire adds, smoke covers), also visible in the water.

| Effect | Recipe |
|---|---|
| Explosion | star 0.13 s, glow 0.4 s, 17 fire puffs that cool into lit smoke, 9 column puffs, 5 dust puffs, 30 streak sparks, ground ring, rubble (a third trails fire), light 0.75 s |
| Laser | capsule, half-width 0.40–0.61 units: white core, saturated glow; colours by power (red, magenta, green, cyan, gold) |
| Beam laser | one mitred violet ribbon through the 32 joints (the corkscrew stays) |
| Plumes | tapering violet-white beams with shock diamonds, length follows the thrust |
| Wrecks | burn 45–80 s, then smoulder; damaged buildings soot over and smoke from 45 % of their hit points |
| Crystals | sky-mirroring facets, bright heart, halo, light on the ground, burst on pickup |

## Models (`sf_models_buildings.js`, `sf_models_ship.js`)

Every `EL_*` model is built on the original's decoded collision boxes (a test guards it). Concrete ribs + recessed windows
(a third of the rooms lit, per building), plating, lattice steel, glass. The other sets get massing from their own boxes
(`SF.autoModel`). Ship: the original's length (0.28 cells, 2.24 units); teal-green hull, red bands, yellow roundels; emissive below 0.65 so they read as paint.

## HUD

Dark glass behind chamfered **amber** frames (ship state, weapons), **cyan** for systems and the selected weapon. Weapon
tiles, lives as small fighters (blink 32 frames like `status.display_lives`), red chevrons point at homing missiles.

## Second look run (`look-2`)

Relief only close to the camera, and only where the material has some. Damage reads as a few large holes, never as glitter:
smooth noise for fire inside, embers on torn edges. Air distortion and motion blur never touch the fighter or the cockpit.
Lit rooms and blast holes come from whole-number hashes of a `flat` per-building seed, so they hold still.
Clouds are lit through, without hard shading. Bushes show leaves and a ragged outline. The cockpit stays dark so the
screens and the view carry the picture.

## Presets (key `O`, the `H` drawer, `?quality=`)

| | Low | High (default) | Ultra |
|---|---|---|---|
| Pixel ratio / MSAA | 1 / none | ≤ 2 / 4× | ≤ 2 / 8× |
| Shadow cascades | – / 2048 | 2048 / 4096 | 4096 / 8192 |
| Water mirror | sky only | scene, half size | scene, full size |
| AO / haze steps | – / – | 5 × 4 / 16 | 8 × 6 / 40 |
| Scatter | 35 % | 100 % | 170 % |
| Relief patch / motion blur | – / – | 1 unit / 8 | 0.5 unit / 14 |
| RTX 4090, heavy load | 3.0 ms (1280 × 720, look 1) | 4.0 ms, p99 4.8 (2560 × 1440) | 4.5 ms, p99 5.5 (2560 × 1440) |

Measured with `SF.debug.bench(200)`: the GPU is drained before and after every frame, so the numbers include the CPU side.

## Out of reach, or not done

Real-time global illumination, volumetric clouds and smoke, film-grade micro detail. Not done: swell on the sea, a path-traced photo mode (`J` saves an Ultra-quality PNG).
