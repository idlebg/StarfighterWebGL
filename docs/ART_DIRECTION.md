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

## Light and sky (`sf_gfx.js`: `SF.ATMOS`, `SF.SKY_LOOK`, `SF.PLANET_LOOK`)

The table is the **Earth** sky (EARTH and ACADEMY maps); the other skies are under *Planets*.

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

**Grade (classic, the default):** ACES (Hill) × 1.35, shadows × (0.955, 0.965, 1.10), highlights × (1.035, 1.0, 0.955),
saturation 1.14, vignette 0.42 r², 16 % S-curve, dither. Bloom 0.17 from luminance 0.55–2.6.

**Grades** (look 3, `SF.GRADES` in `sf_post.js`; the H drawer, the menu's options, `?grade=`): the grade is the last step
only, nothing before it changes. Scripted scenes and the bench always use classic.

| Grade | Curve | Gain | Saturation | Vignette | S-curve | Tints |
|---|---|---|---|---|---|---|
| classic | ACES (Hill) | 1.35 | 1.14 | 0.42 | 16 % | violet shadows, warm highlights (above) |
| natural | ACES (Hill) | 1.28 | 1.00 | 0.24 | 8 % | almost none |
| cinematic | AgX (Sobotka; Wrensch's fit) with a power of 1.42 for contrast | 2.2 | 1.30 | 0.50 | 14 % | as classic |

## Planets

Phase 1 (T-035, T-012): each planet has **its own ground** and each mission **its own sky**, all our own procedural
work guided by the original's sheets (`docs/art/original/`, local reference only, `docs/01` → tile classes).

- **Ground** = a material set per planet in `SF.PLANET_MATS` (`sf_matgen.js`, the six layers re-rendered on the GPU when
  the planet changes, ~0.3 s) and its tints in `SF.PLANET_GROUND` (`sf_gfx.js`: grass / soil / rock tints, water and
  shallows, hill strata `bed0..3`, dry tint, stone tint for the scatter rocks, `lush`, minimap colours `map`).
  | Planet | Ground | Liquid | Hills | Scatter |
  |---|---|---|---|---|
  | Earth, Earth2 | grass, soil, rock, sand, concrete (look 1) | sea | warm strata | woods, bushes, tufts, rocks |
  | Warrior | meadow and clover, mud, cobblestone plots | sea | ochre strata | as Earth |
  | Chemical | slate-grey crust in cracked plates with sulphur along the cracks, rust, verdigris and acid pits, in sulphur and slate fields over the world; maroon sludge on the `h` tiles | green-black pools | ochre, slate and grey strata, maroon seams | rocks only |
  | Death (Space) | deck plating with a lamp on one plate corner in five (`deckLit`), dark regolith, hull sections; road and pad markings are light strips (`neon`) | none (black) | dark grey strata | rocks only |
  | Ice | wind-packed snow in long ridges with glazed patches, lying on slopes up to ~0.30 (`rockAt` 0.15); pale layered ice only on cliffs and in cuts; sun sparkle near the camera (`glint` 1); frosted plating | dark blue | blue-grey strata | rocks only |
  | Plastic | glossy goo in broad cushions, each its own green, red in some seams, in teal to olive fields over the world, a light glitter (`glint` 0.35), a wide sheen far away (`farRough`); grey plating with green light strips | none | dark green and brown strata | rocks only |
- **Sky** = one of nine looks in `SF.SKY_LOOK`, chosen by the map's first mission (`sky` field, `SF.skyFor`): colours,
  sun height, second sun on/off, stars (also down to the horizon), clouds amount, haze, a moon or ringed planet.
  | Sky | Look |
  |---|---|
  | Earth, Ice | the look-1 dusk (above); Ice is a cold polar blue with a pale sun (3.3 / 2.95 / 2.6: sunlit snow keeps its relief) and a light shade (ambient 0.47 0.52 0.66 up, 0.40 0.43 0.50 down: snow lights its own shadows) |
  | Earth2 | magenta dusk, sun 16° |
  | Earth3 | golden evening, sun 11° |
  | Chem | yellow-brown smog, thick clouds, short haze; the shade is cool (ambient 0.34 0.385 0.41) against the yellow sun |
  | Death | black sky, dense stars to the horizon, one sun, a ringed violet planet |
  | Warrior | bright noon, sun 32° · Warrior2: storm clouds · Warrior3: night with stars and a moon |
- Bench: `python tools/screens.py --gpu --to <prefix> look-planet-chem look-planet-death …` (nine `look-planet-*` scenes,
  also part of `--look`). First and final shots of phase 1: `docs/screens/planets/`.
- Frame time per planet, High, Browser pane 1076 × 1818, `SF.debug.bench(120)` at the start (2026-12-20): ACADEMY1 3.8 ms,
  EARTH2 3.2, WARRIOR1 3.3, CHEM1 2.8, ICE 2.6, DEATH1 2.5, PLASTIC 2.3. No planet costs more than Earth.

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
bays and rivers are calm (a third of the waves). **Swell** (look 3): three long wave trains on the open sea, 33, 48 and 66
units long (whole numbers of waves per world), fading out in bays and beyond ~950 units. Cloud objects are faint in the
mirror (42 %). Without the mirror (Low) the water reflects the sky with its baked clouds.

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

Every model of every set is built on the original's decoded collision boxes of its own set (`tests/art_test.js`, C30).
Earth land (`EL_*`, `sf_models_buildings.js`): concrete ribs + recessed windows (a third of the rooms lit, per building),
plating, lattice steel, glass. The other sets (`sf_models_sets.js`, phase 1c): **Earth sea** navy hulls, carrier deck,
oil rig, lighthouse, pier, palms; **Chemical** pale plating with yellow bands, tanks, toxic green sight glasses, elevated
yellow pipes on trestles; **Warrior** stone and adobe, red roofs, fire-lit windows, rock mounds under the guns; **Death
Star / Plastic** dark plating with neon trims (green, cyan, magenta, yellow), floating guns on a beam of light. Ids with
the boxes of an Earth object reuse its model; the Space set keeps massing from its boxes (`SF.autoModel`) until phase 3. Ship: the original's length (0.28 cells, 2.24 units); teal-green hull, red bands, yellow roundels; emissive below 0.65 so they read as paint.

## HUD

Dark glass behind chamfered **amber** frames (ship state, weapons), **cyan** for systems and the selected weapon. Weapon
tiles, lives as small fighters (blink 32 frames like `status.display_lives`), red chevrons point at homing missiles.

## Second look run (`look-2`)

Relief only close to the camera, and only where the material has some. Damage reads as a few large holes, never as glitter:
smooth noise for fire inside, embers on torn edges. Air distortion and motion blur never touch the fighter or the cockpit.
Lit rooms and blast holes come from whole-number hashes of a `flat` per-building seed, so they hold still.
Clouds are lit through, without hard shading. Bushes show leaves and a ragged outline. The cockpit stays dark so the
screens and the view carry the picture.

## Third look run (look 3, 2026-12-20)

- **The depth buffer is read by whole texels in the half-size AO pass** (`texelPos`). A lookup by uv from a half-size
  pass lands exactly between two depth rows; on some rows it rounded the wrong way and far flat ground got a dark row
  every few dozen pixels (the "dark lines" on the sea). Never sample depth by uv from a pass of another size.
- **Water is a surface for everything that reads depth** (`uWaterPl`): AO, haze and motion blur lift sea-bed depths onto
  the water plane, so boats and piers darken the water at their foot and the sea bed's shape never shows on the sea.
- **The coarse terrain and the close-up patch overlap** by a pixel and a half (with MSAA a hard cut let the sky through
  as a dashed line along the patch's edge).
- **Cloud shadows follow the sky**: none under a cloudless sky (Death, Plastic), two scales with soft edges elsewhere.
- **Mirrors show the clouds**: glass, wet and polished surfaces (roughness under 0.3) reflect the gradient plus the cloud
  panorama; rougher ones a lobe that widens toward the normal.
- **Lit windows show their room** (interior mapping, High and Ultra, close range): one bay wide, one floor high, 0.9 bay
  deep, a ceiling lamp, desks along the back wall, blinds half down in some. From afar it is the flat lamp as before.
- **A dig has the planet's heat** (`hot0..2`, `lava` in `SF.PLANET_GROUND`): lava red to white-yellow on Earth and
  Warrior, blue-white in the ice, acid yellow-green on Chemical, molten green on Plastic, white-hot metal on the Death
  Star. The cooled crust is the same dark plate everywhere.
- **Lamps are allowed to glow** (rule 5): on the Death Star and Plastic the pad markings are light strips, and the Death
  Star's deck has small lamps. Earth's paint stays paint.
- Bench: `look-sea-low` (the view the lines showed in), `look-towers`, `look-snow`, `look-chem-low`, `look-death-deck`,
  `look-death-high`, `look-plastic-low`, `look-plastic-high`; before / after in `docs/screens/look3/`.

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

Real-time global illumination, volumetric clouds and smoke, film-grade micro detail. Not done: a path-traced photo mode (`J` saves an Ultra-quality PNG), the cooled crust and trench rubble per planet (the heat colours are per planet, the crust is not).
