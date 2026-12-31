# ART_DIRECTION — the look bible

How the game looks and which script makes it look that way. Rewritten on 2026-12-23, when the renderer, the light and every model were made anew, and brought up to date for 1.0.0-rc.2 (2026-12-31).
Change the look here first, then in the code. With pictures: `workshop/picture/`, `workshop/models/`.

Everything on the screen is made by our own code when the page starts: no picture, model or font file of anybody else is loaded. The look began with a handful of concept
pictures; what we took from them is their **palette, light and signature effects**: a teal and navy sea with sand and foam lines · black crust with orange cracks where the
laser digs · burning towers and smoke columns over warm ground · a lattice pyramid of glass · calm mirrors of water at dusk · strata and ledges on cliffs and cut walls, with grass only on top.

Capture: `python tools/screens.py --gpu --to DIR/NN_ --look` (the look bench on the real graphics card, frozen last frame; `look-lava`, `look-base`, `look-canyon` and so on);
`node tools/look_pairs.js` sets two copies of the game side by side.

## Rules of the look

1. **Linear light, HDR, one tone curve.** Colours written by hand are sRGB (`aColor`) or linear (`SF.SKY_LOOK`, `SF.PLANET_LOOK`, effects); shaders
   work in linear; only the last pass (`sf_post.js`) writes sRGB. Never tone-map in a material.
2. **Every world has its own light.** One look must tell which world it is, also in black and white. Shade takes the colour of its own sky.
3. **Nothing near is hazy.** Haze is distance and low valleys. If the ground at 100 units is coloured by the air, something is wrong.
4. **Ground keeps its own colour**: grass green, soil brown, rock tan to red, concrete grey.
5. **Black is reserved** for lava crust, soot and a sky without air. Shaded slopes stay readable.
6. **Only these glow**: suns, lava, fire, shots, engines, crystals, lamps. White cores are small. Darkworld and Plastic may have strips of light.
7. **Everything wraps**: world frequencies are multiples of 1/2048; what is chosen per building or plant comes from whole numbers, never `sin` (C31, C37).
8. **The look reads the simulation and never writes it** (C23, C29).
9. **LOW is the first impression**: everybody starts there (C109), so it must be a good-looking game, not a last resort. What is cheap enough goes into LOW and HIGH too; ULTRA may cost what it wants (C32).

## Light and sky (`sf_sky.js`, `sf_light.js`)

`SF.SKY_LOOK` has one row per sky: colours of the sky, sun, haze, clouds, its own last grade. `SF.skyLight` gathers the shade from that sky.

| Sky | Look |
|---|---|
| Earth | violet dusk: a low warm sun, cool shade, violet only high up |
| Earth2 | morning: rose and gold at the horizon, light blue above, sun 27° |
| Earth3 | sunset: the sun on the edge of the world, orange below, teal above, long shadows, sun 9° |
| Ice | clear cold air: deep blue above, a white sun in a halo of ice crystals, blue shade; northern lights at night |
| Chem | poison: a sulphur sun in a petrol sky, teal shade, short haze, low lids of smoke |
| Death | no air: black, dense stars, hard white light, a ringed planet |
| Warrior, 2, 3 | bright day · storm with rain and lightning · night with a moon and fire in the slits |

- **Hours and weather** (`SF.lookAtHour`, `SF.lookInWeather` in `sf_weather.js`; page FREE ROAM, photo mode): hour first, then weather, then `gfx.setLook`.
  Clear, clouds, haze, sun and rain (with a rainbow), rain, storm; on Ice snow. Wet ground mirrors, rings on the water, lightning.
- **Clouds** (`sf_air.js`, a row per sky in `SF.AIR_LOOK`) are volumes on all levels: three sizes with flat bases at Y 150 to 185, tops to 320, far banks to the horizon;
  one flies through them; their shade lies on land and sea. The maps' own cloud objects are part of them.
- **Shadows:** one map on LOW, two on HIGH, three on ULTRA, soft with the distance; the land's own shadow comes from planes (`sf_fields.js`).
- **Small lights** (`SF.gfx.lights`): engines, shots, fires, lava, lamps. LOW the 4 strongest, HIGH 12, ULTRA 250 in a grid. The head of `sf_light.js` is the manual.
- **ULTRA besides** (`sf_taa.js`): the picture over time instead of plain edges, bounce light, contact shadows, mirrors of the scene, halos of small lights, shafts behind towers.
- **Exposure** adapts (deep canyons brighter, beside lava darker); in dark places the eye opens a little by the region of the picture.
- **Grades** (`SF.GRADES`, options, `?grade=`): classic (default), natural, cinematic, each times the world's own grade.

## Ground (`sf_geology.js`, `sf_ground.js`, `sf_matgen.js`, `sf_terrain_shader.js`)

- `SF.GEOLOGY` has one row per world. The card bakes the relief of the whole map once and again where somebody digs: gullies, ledges, scree, beds of rock.
  Walls show stone in blocks that fill space, tops show what grows there, roads and pads end in straight kerbs with a verge.
- Near the ship a finer mesh follows the relief, never above the height the simulation tests. ULTRA works steep rock out by up to 0.8 units, with its own shadows, and
  gives far hills their real outline.
- **Each world:** Earth grass, soil, warm strata · Warrior gneiss, heather, puddles · Ice drifts, blue ice one looks into, frozen rivers · Chemical cracked crust, brine, sinter
  terraces · Plastic smooth shells · Darkworld a deck in relief with channels and lines of light, no plants.
- **The menu** (`sf_menu_stage.js`): the own ship low over the world of the page, at the right; dark at the left where the text stands, taken from the picture's light (`uShade`), so the sun, lamps and fire still glow. Text over open picture has a panel or a shadow.
- **Digging** (`SF.burn`): crust with hot cracks that cools; heat colours per world (`hot0..2`, `lava` in `SF.PLANET_GROUND`): lava red, blue-white in ice, acid green, molten green, white-hot metal. Only what was hit melts; the walls that slide after it show fresh rock, and the light of the melt comes from below and fades with the height (`uDynTex.a`).
- **Plants** (`sf_plants.js`, `sf_flora.js`, `sf_grass.js`): trees of branches and leaves, bushes, herbs, stones in three levels, `FLORA` says what grows where; blades of grass near the ship;
  wind, gusts and blasts bend them. The map's own trees are stands of slim trees inside their collision boxes. Woods close their crowns and throw shade, on every level; frosted stalks on Ice, chimneys of sinter on Chemical, arms on Plastic.

## Water (`sf_water.js`, HIGH and ULTRA; LOW keeps a plane)

HIGH: two tiles of waves; ULTRA: a whole spectrum in three tiles, a row for every sky (`SEAS2`), and foam that lives on a map of the world. Crests that build and break, foam at shores, hulls and pillars, depth and refraction, a pond round the camera that remembers wakes, splashes and rings, wet sand.
The shore is the smooth line of the cells, never the grid. Every world has its liquid: sea, dark cold water with ice, brine. Pieces of the mesh lie in steps of the next ring's grid.

## Effects (`sf_fire.js`, `sf_fx.js`, `sf_blasts.js`, `sf_marks.js`, `sf_rush.js`, `sf_shots.js`, `sf_beams.js`)

- **Fire and smoke** are puffs marched and lit from six sides when the page starts; they shade themselves under every sun. On ULTRA blasts, fires, dust and thrown-up water are bodies of gas from a solver that works on the card after the start (`SF.Gas`); puffs until those are ready, far away and for small things. A blast has a flash, fire that rolls and cools, smoke, splinters
  of torn plate and stone, one low front of dust, marks on the ground. Where there is no air: no ring, straight sparks, gas that thins out.
- **Sizes tell the story:** a fighter bursts in two beats; a cruiser fails in stages and breaks; a station draws in its light and goes up in a shell of gas; the mega bomb lifts a mushroom and digs a glowing crater.
- **Lasers** have a thin hot core and a glow, one colour and character for each level. The enemy's shots keep their colour by day.
- **Low flight** leaves dust, spray, powder snow, wakes and leaves that bow; hard turns pull thin threads of vapour.
- **Smoke never hides the middle** of the view for more than about half a second.

## Models

Built from the kit (`sf_kit.js`, its head is the manual; `node tools/kit_sheet.js OUT.jpg` shows every piece) on the original's collision boxes (C30), at four or five levels by
distance (`mb.lod`; HIGH shows level 1 up to about 41 cells at 1440p). Outline first, then depth behind every edge, then lamps and wear.

| What | Character | Script |
|---|---|---|
| The player's ship | teal-green hull, red bands, yellow rings; warm flames; its levels show; the megaship is larger with blue-white fire | `sf_ship_model.js`, `sf_ship_parts.js`, `sf_ship_mega.js` |
| Friends | white hull, azure bands, blue-white lamps, one family | `sf_models_fighters.js` |
| Enemies | eleven outlines; red slits and lamps, orange-red flames | the same |
| Cruisers | ours white and blue slabs, theirs black and red knives; guns that turn; hurt ones burn and lose plates | `sf_models_cruisers.js` |
| Mothership | a flying harbour: flight decks, bridge, galleries, a bay with crew and lamps that lead in | `sf_models_mother.js` |
| Stations | ours ivory, teal, orange with gardens; a laboratory with green light; theirs iron and thorns | `sf_models_space.js`, `sf_station_*.js` |
| Earth | towers with rooms, harbour, city, sea works | `sf_models_earth.js`, `_city`, `_sea` |
| Ice | a polar station: pods on legs, snow, icicles, steam, warm windows | `sf_models_ice.js` |
| Chemical | a refinery that rusted for a century: columns, racks, flares, tinted smoke | `sf_models_chem.js` |
| Warrior | rough stone, black iron, fire in the slits | `sf_models_warrior.js` |
| Darkworld, Plastic | leaning plates, trenches of white, red, violet light, guns on beams | `sf_models_death.js` |

The side decides the paint, never the type. Friends are round and light, enemies have corners: form says it too, not only colour. **Teal and yellow rings belong to the player.**
Damage shows as soot, holes and fire; a kill throws the model's own parts. Crystals are cut gems, each with its colour, outline and beat: the most tempting thing on the screen.

## Space (`sf_space*.js`)

Not black emptiness: a sky for every mission (`SF.SPACE_SKY`: a nebula with depth, a sun with its corona, worlds near enough to feel their size), a belt of rock and dust with
lanes and far mountains, threads of dust that make speed felt, a curtain of light where the field ends. Rocks stand exactly on their boxes; rubble is smaller, gives way and hurts nobody.
Enemies are dark against bright gas and carry red light, friends are light and turn blue before a white sky.

## The display (`sf_visor.js`, `sf_visor_draw.js`, `sf_pen.js`, `sf_letters.js`)

- **Strokes of light** added to the picture, about half strength (option LINES), brighter when they matter: a target near the nose, a lock, a warning, docking. Over bright things a sign in the
  world turns dark as a whole; instruments stay light on their own soft dark field.
- **One family:** thin lines with square ends, own letters, figures of equal width, four sizes. White = what is, cyan = ours and what can be done, amber = what we point at, red = against
  us (or orange / blue). Colour never says anything alone.
- **GLASS** a bent pane along the lower edge · **TACTICAL** a full ring, orders, a scanner, one rail · **SLIM** almost nothing · **CLEAN** big numbers at the ring · from behind the same
  family with what one needs outside. OLD CABIN is the 3D cabin of `sf_cockpit.js`. ORIGINAL 1995 keeps the amber HUD.
- **The middle stays free** (480 × 400 units round the nose mark, C69). No name lies on a name or an instrument, the nearest first. One thing is said once.
- Units, not pixels: 1280 × 720 at the smallest.

## Presets (key `O`, the menu's options, `?quality=`; `PRESETS` in `sf_gfx.js`)

| | LOW (the start) | HIGH | ULTRA |
|---|---|---|---|
| Pixel ratio / edges | 1, on phones more / smoothed in the last pass | up to 2 / MSAA 4 | up to 2 / MSAA 4 and over time |
| Shadow maps | one, 2048 | 2048, 4096 | three, 4096; lamps throw shade too |
| Water | plane, sky in it | waves, scene mirrored at half size | a whole spectrum, rays for what it mirrors |
| Clouds, steps at what size | up to 72 at 1/2.5 | up to 96 at 1/2 | up to 220 at 2/3 |
| Ground | HIGH's, baked once and looked up, grain near the ship | every pixel reckoned near the ship, looked up from 64 units on | rock worked out in space, ravines that grow with the distance |
| Small lights | 4 | 12 | 250 |
| Models | one of each kind, coarse; the own ship as on HIGH, its joints painted | levels 1 to 4 | level 0 close by |
| When the card is too slow | seven steps (`sf_ladder.js`) | eight steps | nothing gives way |

GeForce GTX 1070 at 1920 × 1080: LOW 3 to 4 ms, HIGH 6 to 7, ULTRA 66 to 107. Intel UHD 770 with the page four times slower: LOW 19 to 26, HIGH 45 to 56. The table: `workshop/picture/` (the RTX 4090 of 1.0.0-rc.1 was not measured again). ULTRA always keeps its full resolution, whatever it costs. A card that refuses a shader, runs out of memory or loses its context puts
the game one level down with a sentence (`sf_guard.js`). **After every change of a shader:** `node tools/quality_try.js`.

## Traps (each cost somebody an hour)

- Depth is read by whole texels in passes of another size, never by uv: dark rows over flat ground otherwise.
- Water is a surface for everything that reads depth (`uWaterPl`).
- 16 pictures a shader is the limit of most cards; loops on ULTRA end at `n * uOne`, or compiling takes half a minute (C96).
- A shader made late must be announced (`gfx.early`), or the first blast stands still while it compiles (C89).
- Particle cards need both sides. Brightness on edges seen edge-on can become infinite: clamp the Fresnel term.
- Render targets inside a 3D texture need `depthBuffer = false`.

## Not done

Path tracing; a wider colour range (display-p3); shade of lamps from what is not in the picture; bounced light at full size. What is weakest today: `docs/dev/TASKS.md`.
