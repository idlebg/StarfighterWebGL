# ARCHITECTURE — how the demo is put together

**Look up the section you need; nobody has to read all of it.** 1 shape of the demo · 2 script load order · 3 which file owns
what, and the switches · 4 the tick order, 4b the render passes · 5 the player in the ships list · 6 map change · 7 units ·
8 wrap · 9 data flow · 11 mission mode and the front end · 12 the enemy fighters. If the code disagrees with this file, the
code wins: fix this file.

## 1. Shape of the demo

- Plain HTML + classic `<script>` files, one global `window.SF`. No modules, no build, no `fetch()` of local files, so it
  runs from `file://`. Maps are `.js` files that register themselves on `window.SF_MAPS` and are loaded by injecting a
  `<script>` tag (`SF.loadMap` in `sf_world.js`); decoded data (`demo/data/*.js`) loads as plain scripts.
- Renderer: three.js r158 UMD (`demo/vendor/three.min.js`) used as a thin WebGL layer; the look is our own
  `ShaderMaterial`s and render targets (`sf_gfx.js`, `sf_terrain_shader.js`).
- **One mission = one `SF.Game`** (`sf_game.js`, M5): the whole original frame without DOM or rendering. `sf_main.js`
  builds one per map, drives it on the 25 Hz tick and turns its events into FX / audio / HUD.
- **Two ways to fly**: a *free flight* (`new SF.Game(world, {…})`: the frame as it was, what the oracle
  tests replay) and *mission mode* (`opts.mission` = a record of `data/missions.js`: `SF.Mission` adds the mission's
  ships, flags, status and docking). The page opens on the front end (`sf_frontend.js`), which starts one or the other.
- The logic modules load in node (`vm` contexts in `tests/`) and must not touch `window`/DOM at load time beyond what
  the tests stub. Node load order used by `tests/combat_test.js`: `sf_core, sf_tables, sf_fixed, sf_world, sf_weapons,
  sf_ships, sf_destruction, sf_crystals, sf_player, sf_combat, sf_game` (+ `sf_lockon` in `tests/lock_test.js`), then
  `data/graphics_<SET>.js`, `data/missions.js`, `maps/<MAP>.js`. `tests/mission_test.js` adds `sf_mission` between
  `sf_combat` and `sf_game` (without it `SF.Game` ignores `opts.mission`), the fighter tests `sf_fighters` after it
  (without it there are no enemy fighters).

## 2. Script load order (`demo/index.html`)

| # | Script | Needs / gives |
|---|---|---|
| 1 | `vendor/three.min.js`, `maps/index.js` | – (`SF_MAP_INDEX`) |
| 2 | `sf_core.js`, `sf_version.js` (the number of this version, `tools/set_version.py`) | – (creates `SF`, constants, wrap helpers, `SF.rng`, smoke list, `SF.Loop`, `SF.Input`) |
| 3 | `sf_tables.js`, `sf_fixed.js` | core (trig tables, fixed-point maths) |
| 4 | `sf_keys.js`, `sf_options.js` right after `sf_core.js`; `sf_world.js` | core |
| 5 | `sf_weapons.js`, `sf_ships.js`, `sf_destruction.js`, `sf_crystals.js`, `sf_hangar.js`, `sf_battle_cfg.js` | core, fixed, world (sim logic; the last two are plain data and rules) |
| 6 | `data/graphics_EARTH.js`, `_EARTH2`, `_CHEMICAL`, `_WARRIOR`, `_DEATH`, `_SPACE` | – (`window.SF_GFXDATA`, M2.5) |
| 7 | `data/missions.js`, `data/recipes.js`, `data/sfx_wpn.js`, `_exp`, `_ship`, `_ui`, `_amb` | – (`window.SF_MISSIONS`, M5; `window.SF_RECIPES`, M3, in the page since the M6 audit; `window.SF_SFX`, phase 4) |
| 8 | `sf_ag.js`, `sf_model_mats.js`, `sf_textures.js`, `sf_meshbuilder.js`, `sf_kit.js` | three (look helpers); the kit before every file with models |
| 9 | `sf_matgen.js`, `sf_fields.js`, `sf_geology.js`, `sf_ground.js`, `sf_lowland.js`, `sf_sky.js`, `sf_light.js`, `sf_space_sky.js`, `sf_gfx.js`, `sf_switch.js`, `sf_model_shader.js`, `sf_taa.js`, `sf_air.js`, `sf_weather.js`, `sf_post.js`, `sf_guard.js`, `sf_terrain_shader.js`, `sf_terrain.js`, `sf_water.js`, `sf_plants.js`, `sf_flora.js`, `sf_grass.js`, `sf_scatter.js` | textures, three; in this order |
| 10 | `sf_models_ship.js`, `sf_ship_model.js`, `sf_ship_parts.js`, `sf_models_buildings.js`, `sf_models_earth.js`, `sf_models_sets.js`, `sf_models_sea.js`, `sf_models_city.js`, `sf_models_worldkit.js`, `sf_models_ice.js`, `sf_models_chem.js`, `sf_models_warrior.js`, `sf_models_death.js`, `sf_craft_kit.js`, `sf_models_fighters.js`, `sf_models_bigships.js`, `sf_models_mother.js`, `sf_models_cruisers.js`, `sf_models_craft.js`, `sf_models_space.js`, `sf_models_rocks.js`, `sf_objects.js` | meshbuilder, gfx, kit; `sf_models_sets` uses `SF.modelKit` of `sf_models_buildings` |
| 11 | `sf_fire.js`, `sf_beams.js`, `sf_marks.js`, `sf_fx.js`, `sf_blasts.js`, `sf_shots.js`, `sf_wrecks.js`, `sf_rush.js`, `sf_effects.js`, `sf_debris_view.js`, `sf_crystal_view.js`, `sf_weapon_view.js`, `sf_ship_skin.js`, `sf_ship_wreck.js`, `sf_ship_view.js`, `sf_ship_mega.js`, `sf_ship_garage.js`, `sf_mother_view.js`, `sf_cruiser_skin.js`, `sf_cruiser_view.js`, `sf_station_end.js`, `sf_station_life.js`, `sf_station_view.js`, `sf_bigship_view.js`, `sf_craft_skin.js`, `sf_craft_fire.js`, `sf_fighter_view.js`, `sf_craft_view.js`, `sf_cloak.js`, `sf_net.js` | gfx, models (`sf_craft_kit` uses the surface tools of `sf_ship_model`; `sf_craft_view` extends `SF.FighterView`) |
| 12 | `sf_sound_bank.js`, `sf_mixer.js`, `sf_audio_director.js`, `sf_audio.js` | – (the director reads the game at run time only) |
| 13 | `sf_player.js`, `sf_combat.js`, `sf_mission.js`, `sf_wing.js`, `sf_fighters.js`, `sf_battle.js`, `sf_game.js`, `sf_lockon.js` | 2–7 (sim: player, combat, mission mode, our own orders to the wingmen (without it the five of 1995), the enemy fighters, the frame, the lock) |
| 14 | `sf_camera.js`, `sf_freecam.js`, `sf_controls.js`, `sf_steer.js`, `sf_view.js`, `sf_hints.js`, `sf_assist.js`, `sf_cockpit.js` | fixed, world |
| 15 | `sf_hud.js`, `sf_ui.js`, `sf_letters.js`, `sf_pen.js`, `sf_glass.js`, `sf_labels.js`, `sf_visor_draw.js`, `sf_visor.js`, `sf_visor_show.js`, `sf_map.js`, `sf_minimap.js`, `sf_panels.js`, `sf_battle_view.js`, `sf_calm_cam.js`, `sf_battle_marks.js`, `sf_observer.js`, `sf_battle_page.js`, `sf_briefs.js`, `sf_help.js`, `sf_frontend.js`, `sf_menu_title.js`, `sf_menu_stage.js`, `sf_menu_options.js`, `sf_menu_battle.js`, `sf_menu_ship.js`, `sf_menu_pilot.js`, `sf_save.js` | DOM (`sf_panels.js` installs on load; the front end is built by `sf_main.js`; the `sf_menu_*` files and `sf_save.js` add pages to `SF.FrontEnd.prototype`: a method name must be new there, C66) |
| 16 | `sf_goal.js`, `sf_aim.js`, `sf_docking.js`, `sf_aid.js`, `sf_rumble.js`, `sf_orders.js`, `sf_space_rocks.js`, `sf_space_belt.js`, `sf_space_marks.js`, `sf_space.js`, `sf_pilot.js`, `sf_photo.js`, `sf_killcam.js`, `sf_clips.js`, `sf_touch.js` | core (`SF.addPart`); what they use of the rest they ask for at run time |
| 17 | `sf_main.js` | everything; boots on the page's own signal `sf-ready`, the last line of `index.html` (C106) |

A new script goes in at the right spot in this table **and** in `index.html`; nothing may depend on a later script at
load time (constructors may: `SF.Game` builds `SF.Ship`, `SF.Combat`, `SF.LockOn` when a map loads).
`data/recipes.js` (`window.SF_RECIPES`) gives every non-Earth set its `Graphics_Set.c` cases (the Earth-land table is in
`sf_destruction.js`). Without it the other sets have no chains,
no rubble and no `STATIC_EXPLODE_NOT`. `tests/page_test.js` now checks that the page loads every
`demo/js` and `demo/data` file.

## 3. Modules and what they own

**Parts of the page (`SF.addPart`, `sf_core.js`):** a module that takes part in the page's work registers itself; `sf_main.js` calls its hooks at fixed places (boot, map,
start, stop, end, steer, tick, view, frame, data, keys, pad; the list with their order is above `SF.parts`). A new feature needs no new lines in `sf_main.js`. An error in a hook is
printed once (`SF.partErrors`) and the game goes on. What a part may use of the page is `app.api`.

### Logic (faithful ports; no THREE; node-loadable)

| File | Owns |
|---|---|
| `sf_core.js` | `SF.MAP/OMAP/FLOOR/MAX_SLOPE/STEPS_PER_CELL/CELL`, `SF.TICK_HZ`, wrap helpers (`wrap`, `wrapObj`, `wrapDelta`, `unwrapNear`, `toFixed24`), axis helpers `sx/sy/sz`, `SF.Random` + `SF.rng` (`arm_random`), `SF.fxRng`, the smoke-list rng model (`SF.SMOKE`, `addSmoke`, `smokeTick`, 127 slots), `SF.PLAYER_REF`, `SF.powerOn`, `SF.Loop`, `SF.Input` |
| `sf_tables.js` | Generated `SF.COS` table (by `tools/export_tables.py`). Do not hand-edit. |
| `sf_fixed.js` | Integer ports of `Maths_Stuff.s`: `cosT/sinT`, `rotateNode`, `findRotation`, `targetFinder`, `targetFinderFull` (with distance, asm order), `ROT` (20-bit angles) |
| `sf_world.js` | `SF.World`: `height/poly/sprite` (+ `orig` heights at load, `dug` cells lowered this tick), `findHeight`, `findHeightFixed`, `meshHeight`, `objectBaseHeight`, `dig` (what all shots, bits and wrecks ask; C98) over `dentGround`/`undentGround` (the original's), `checkCollision` (Collision.s), `checkSegment` and `checkGround` (a whole way instead of a point; `groundWalk`), dirty rect `onChange`/`flushDirty`, `slopeCheck`, `SF.loadMap`; S_MAP tile classes per planet `SF.TILE_SETS`, `SF.useTileSet`, `SF.tileCode`, `SF.tileClass` |
| `sf_weapons.js` | `SF.LaserList` (`add_laser`, `laser_update`, 223 slots), `SF.aimLaser` (gun shots), `SF.BeamLaser` (32 type-7 segments, `start/update/stop_beam_lasers`), `SF.fireSmallFighterLasers`, `SF.LASER_LEVELS`, `SF.WEAPON`, `SF.WEAPON_TYPE`, **`SF.Arsenal`** (`Weapons.c`: ATG / ATA / SAM missiles, mega bomb, mines, wing pods, ECM, `weapon_control`); ours: `SF.turnLaser` (a salvo along another line), `SF.canReach`, `SF.threats` (which missiles can still reach him, the nearest first) |
| `sf_ships.js` | `SF.ShipList`: the ships list (sorted insert, 63 entries incl. the player, `suspend`/`release`, `each()` pass, `sweep`, `resort`, `live()`) for the player, sections, crystals, parachutes, weapons, pods |
| `sf_destruction.js` | `SF.Destruction`: `setup` (setup_tables), object boxes, `staticExplode`, chain queue (31), recipes, collision-box explosions, debris bits (63), building and ship sections, `explodeShipFromCollisionBox`, `addScore`; `SF.gfxFor`, `SF.destructionOptions` |
| `sf_crystals.js` | `SF.rackAddPickup`, `SF.CRYSTAL_AWARDS`, `SF.Bonus` (rack, awards, megaship, crystals, fountain, parachutes, status update, `carryFrom`), `SF.shipCollisions` (armcol ship-v-ship), `SF.resetPerformance`, `SF.megaPerformance`, `SF.crystalOptions` |
| `sf_hangar.js` (T-051) | `SF.hangar`, the pilot's own ship (invented): `bare`, `clean`, `load` / `save` (`idleStarF.ship`), `perf` / `fit` / `read` (into and out of a game), `better`, `gain` (one crystal: bar, level, stock), `ADVICE` (missions that are hard for a bare ship), `FULL` (those of space with CLASSIC's full damage). Pure, no DOM, no rng |
| `sf_player.js` | `SF.Ship` (`ship_control`, hill bounce, damage states, the dead branch via `deadHook`, turret test mode), `SF.PlayerControls` (joypad ramp, fire, Tab weapon select), `SF.downgradeShip` |
| `sf_combat.js` (M5) | `SF.Combat`: fire block, `control_selectweapon`, `ship_setmultipletargets`, `missile_collision`, `small_ship_collision`, `ground_update` (+ `SF.scanPolyMap`), `war_updatemissionships`, armcol laser half (`SF.laserShipCollisions`) + laser hits, `explode_ship` (weapons, player), dead branch, STATUS_CRASHED / game over / lives / extra life; `SF.missionFor`, `SF.groundState` (power-on counters), `SF.combatOptions`; ours, read only: `SF.playerHits` (what the player did this tick: hits, kills, rammed ones, the chain of houses), `SF.attackerAt` |
| `sf_game.js` (M5) | `SF.Game` (one mission: setup, the frame, `collisionUpdate`, pre-loop frame, carry-over, `undermine`, comets, `lockPass`), `SF.PlayerRecord`, `SF.COMET_RATE`, `SF.SHIP_PTR` |
| `sf_mission.js` | `SF.Mission` (mission mode: `control_startmission` flags, `status_groundhit` + the `GROUND_*` tags, chain and mission timers, the STATUS_CONTINUE mission checks, `war_addmissionships` / `war_updatemissionships` for big ships, satellites and vehicles, the player's formation (`war_addshiptoformation`), `big_ship_control`, `satellite_control`, `car_control`, `big_ship_collision_check`, `update_docking`, `explode_ship` and `control_registerdeath` for them, `objective()` for the HUD), `SF.missionById`, `SF.missionNeeds`, `SF.missionPerformance`, `SF.GROUND`, `SF.SDB`, `SF.DOCKING`, `SF.MOTHER_SHIP` |
| `sf_fighters.js` | `SF.Fighters`: the small ships on the tick, launched from a hangar or placed by a mission, friends included: `launchFromHangar`, `addShip`, `commandUpdate` (taxi, take-off, climb), `fighterControl` (the attack AI), `flightPathControl`, `formationControl` (behind another ship or the player), `shipControl` (the flight model of a list entry), `fire` / `lasers`, `damaged` / `wobble`, `explodeShip`; `SF.FIGHTER_COMMAND` (§12) |
| `sf_battle.js` | `SF.Battle` (the original's demo battle; endless, last side standing, one's own, a pilot who joins: invented), `SF.BattleDirector` (whom the camera shows and how, the sim camera, `can_see`), `SF.battleMission`, `SF.battleMap`, `SF.withOriginalRules`: §13 |
| `sf_lockon.js` (M5) | `SF.LockOn.drawLand` (the draw-pass ATG / ATA lock: decision from the previous pass, candidates in plot order, `can_see`), `SF.cameraRows`, `SF.camRot`, `SF.scanPolyMap2`. Ours: **`SF.Aim`** (`game.combat.aim`): the one target he means (by the nose or by hand), what hides it, where the nose must point, the soft pull, and the enemy's own aimed salvo (`SF.AIM_FOES`). No rng |
| `sf_camera.js` | `SF.DrawCamera` (the original's draw camera for the sim: CAMERA_NORMAL with the record's clip_size and ground clamp, CAMERA_INTERNAL, CAMERA_TRACKING on the wreck, the docking bay view `docked`), `SF.ChaseCam` (also the rendered chase camera, invented clip), `cockpitPose`, `lerpPose`, `applyPose` |
| `sf_freecam.js` | Debug free-fly camera (invented) |

### Look and presentation (invented or ported from Antigravity; cosmetic randomness uses `Math.random`)

| File | Owns |
|---|---|
| `sf_ag.js` | Small maths helpers used by ported Antigravity code (`SF.ag`) |
| `sf_textures.js`, `sf_model_mats.js` | The pictures of the 22 model materials in two texture arrays (tint + mask, normal + roughness + height), packed on the card at the start: 1024², on LOW 512², on ULTRA 2048²; the list and `SF.TEX`, `SF.TEX_TILE`, `SF.SIGNS` |
| `sf_matgen.js` | `SF.matgen`: terrain material arrays (grass, soil, rock, sand, pad, crust), world noise map, wave map, smoke atlas, all rendered on the GPU at boot; `SF.PLANET_MATS` and `SF.matgen.setPlanet` re-render the six layers for a planet |
| `sf_fields.js` | `SF.Fields`: cell texture, smooth shore, terrain shadow planes of both suns, sky visibility, lava glow; `SF.cellKind` (`SF.CELLKIND`: sea, grass, rock, pad, coast, alt ground), `SF.WATER_Y`, the drawn sea bed (`renderY`), road detection |
| `sf_geology.js` | `SF.geology()` (HIGH, ULTRA): the relief of a world baked on the card once per map and again where the ground is dug: slope and depth (`uGeoA`), rock / loose / plants / own shadow (`uGeoB`), the beds of rock (`SF.BEDS`); `SF.GEOLOGY` = one row per world |
| `sf_ground.js` | `SF.GROUND_FS`, `SF.NEAR_VS`: the ground as HIGH and ULTRA see it (a style per world), `SF.nearGrid` = rings of a finer mesh round the camera, never above the height the simulation tests. With `BAKE` the same shader writes the ground of a whole world into two pictures (for LOW, and for the far ground of HIGH); `SF.GLSL_DECK` = Darkworld's skin, for every level |
| `sf_lowland.js` | The ground of LOW and the far ground of HIGH (C110): `SF.lowland()` bakes colour, openness, slope, gloss and kind of every place once per map and again where somebody digs, `SF.LOWLAND_FS` looks them up and adds grain, beds of rock and road lines near the ship, `SF.lowRings` = the whole land as rings round the camera (the tiles of `sf_terrain.js` rest then; `SF.debug.checkRings()`) |
| `sf_water.js` | `SF.sea()` (HIGH, ULTRA): coast map, two tiles of waves, surf, the pond round the camera that remembers rings, foam and wet sand, the surface; LOW keeps the plane of `sf_terrain_shader.js` |
| `sf_plants.js` | `SF.PLANTS`: the atlas of twigs, skeletons and meshes of trees, bushes, herbs and stones in three levels; `FLORA` = what grows and lies on each world, `STANDS` = the groups that stand for the map's own trees |
| `sf_flora.js` | `SF.Flora`: where they stand, culling, levels, far pictures, wind, bowing and gusts; stands in for the map's own trees inside their collision boxes The lists hold a little more than the view and serve for up to seven pictures (`still`). Where somebody digs, plants without ground go at once and the square is planted anew half a second after the last hit. |
| `sf_grass.js` | `SF.Grass`: blades round the camera, placed in the vertex shader from the live ground |
| `sf_scatter.js` | `SF.Scatter`: owns flora and grass, says when they are shown |
| `sf_post.js` | `SF.Post`: AO (whole depth texels, `texelPos`), sunlit haze, particle layer, merge, bloom pyramid, tone curve + grade (`SF.GRADES`: classic / natural / cinematic, times the world's own; `post.setGrade`), `SF.gfx.lum` (16 x 9 brightness of the picture, read back without waiting), the eye that opens in dark places (`EYE_FS`, one texel on the card, all levels); depth readers lift the sea bed onto the water plane (`uWaterPl`) Haze pass: shafts of sun between mountains and under gaps in the clouds, valley mist (`uMist`), rainbow. Local exposure from the 16 x 9 grid (`uLoc`, `uLocK`): shaded slopes a little lighter, bright sky a little darker, no glow at ridges; the eye and the grid look every third frame, the frames between go there step by step. |
| `sf_taa.js` | `SF.Taa` (ULTRA): the picture over time with motion vectors of the camera and of everything that moves by itself, the last picture with depth (`uPrev`), bounce light and openness from it (`uGI`); `gfx.cut = true` after a jump of the camera |
| `sf_meshbuilder.js` | `SF.MeshBuilder` (transform stack, primitives, lofted rings), levels of detail (`mb.lod`, `SF.atLevel`), distances to a face's edges, `toGeometry(scale)` -> `{opaque, translucent}` |
| `sf_kit.js` | The kit of all models: lamps with programs (`SF.lamp`), moving parts (`SF.mover`), the pieces (`SF.kit`: panels, doors, windows, lamps, signs, pipes, engines, dishes, cranes, bridges, people), each at four levels of detail; the page at its head is the manual, `node tools/kit_sheet.js OUT.jpg` shows them all (exhibits: `tools/kit_show.js`) |
| `sf_sky.js` | `SF.ATMOS`, `SF.SKY_LOOK` (one row per world: sun, sky, haze, clouds, grade), `SF.skyAt`, `SF.skyLight` (the shade of a world gathered from its own sky, spherical harmonics), `SF.GLSL_SKY` (`skyBase`, haze), the dome (stars, planet, disc, halo, moon) and the cloud panorama; runs without WebGL `SF.GLSL_FARLAND`: from high up the world goes on behind its last tile (`farLand`, the target of the distance fade in every shader with `GLSL_COMMON`); `mist` and `bow` of a look: valley mist and rainbow (drawn by `sf_post.js`). |
| `sf_light.js` | `SF.GLSL_LIGHT` (`ambient`, `sunVis`, `pointLights`, `shade`; ULTRA also `softShadow`, `contact`, `bounce`, `sceneRefl`; `envRefl` = the surroundings by roughness), `SF.Lights` = `SF.gfx.lights` (`put` for one frame, `add` for longer; ULTRA: 250 lights in a grid round the camera, HIGH 12, LOW 4); its head is the interface for every module that wants light |
| `sf_gfx.js` | `SF.PLANET_GROUND`, `SF.PLANET_LOOK` / `SF.lookFor` / `SF.skyFor`, `gfx.setPlanet(graphics, sky)` (colours, sun, stars, moon, materials), presets (`applyQuality`), `gfx.setTier` (the define `SF_TIER` = what a quality compiles), `SF.gfx.U`, `GLSL_SKY` / `GLSL_COMMON`, object shadow cascades, water reflection, the pass order `gfx.leanLists`: three.js sends lists of numbers only when they changed. The far sky is painted in strips. |
| `sf_switch.js` | `SF.QualitySwitch`: another quality in the middle of a flight. The shaders go to the browser together (`gfx.handOver`), the last picture stays over the canvas, the game waits, the menu answers, the last choice wins; hooked up in `setQuality` (`sf_main.js`), its line stands on the picture and beside the option. `SF.shaders`: which shader is translated when (C89) |
| `sf_terrain_shader.js` | `SF.burn` (256² heat/scorch map, 25 Hz cooling), `SF.terrainMaterial`, `SF.waterMaterial` |
| `sf_terrain.js` | `SF.Terrain` (257×257-vertex tile, 3×3 instances, `fillRect`, water plane, palettes), debug `SF.ObjectMarkers` |
| `sf_models_ship.js` | Fighter, exhaust plumes, missile, hardpoints (`SF.buildFighter`, `SF.shipModels`) |
| `sf_ship_model.js` | The player's fighter (`SF.shipModel.build(levels)`, `job` for `SF.workshop`): smooth skins with a few real joints (`skin`: edges, seams, paint by cell), every step of laser, engine, control and shields seen from behind and from the side. Flaps, ailerons, rudders and nozzle petals are one mesh with the hull and turn on the graphics card: `pose()` writes their angles into the mover table (kinds `pair`, `twin`, `bloom` of `sf_kit.js`). LOW is level 2: joints are paint (`sf_ship_skin.js`) |
| `sf_ship_parts.js` | What hangs on the fighter and what it stands on: missiles, mega bomb, mine, the box of the multi missiles, beam eye, ECM dome, pylons, legs, wing pod; the same models on the wing and in the air. `SLOTS`: where they hang |
| `sf_ship_skin.js` | What only the player's ship has: a few lines more in the shader of the models (`SF.shipSkin.dress`: nozzles as hot as the thrust makes them, the light of the flames on the tail, a green that holds in the shade, scars), and in the effects' layer `SF.ShipFire`: the flames as a cone of gas followed along the eye's ray, the shimmer of the shields |
| `sf_ship_view.js` | What the fighter shows of the game: the hull of the levels of now (built in small steps during the flight), surfaces that follow the stick, heat and flames that follow the thrust (long while it gains speed, short when it has it), stores by the real stock (`Stores`; what is launched starts where it hung: `left`), legs in the mothership's bay (`Gear`: only the picture sinks onto the deck), shimmer, scars and smoke. Reads `app.ship`, writes nothing |
| `sf_ship_mega.js` | The megaship: what is added to the player's fighter in its other paint while he flies on `player_megaperformance` (D D D R) and in the five missions that lend him a ship (`SF.shipMega`): larger intakes, two engines on the shoulders, a second pair of wings with guns, armour; `due(app)` says who wears which piece, the part `megaship` lets them draw in, lock and break away again. `tests/ship_mega_test.js` |
| `sf_models_buildings.js` | `SF.MODELS` (model key to parts), `SF.EL_NAMES`, `SF.EL_MODEL`, `SF.MODEL_SCALE`; of the first set only the arch, the trees, the plain block and `SF.autoModel` are left; `SF.modelKit` (its boxes, for `sf_models_sets.js`) |
| `sf_models_earth.js` | Earth's buildings on the kit (`SF.kit`), on the same collision boxes; takes over their keys in `SF.MODELS`, the old builders stay for the other planets; `SF.earthKit`: a house in few faces (floors, storeys whose lamps come in groups, machines for a roof) |
| `sf_models_sea.js` | The Earth sea set on the kit: harbour houses, towers and the flood barrier of the islands, the ships (`hull`: a body over frames), lighthouses, the oil rig, the pier. `SF.MODEL_VARIANTS`: several models for one kind, `sf_objects.js` deals them out so that neighbours differ (`_dress`), `sf_debris_view.js` lets the very one fall |
| `sf_models_city.js` | Earth's big single buildings on both sets (giants of the islands, control and radio towers, hangar, factories, arch, office, radar, pyramid, domes, saucer, needle, high deck) and the rubble of every world |
| `sf_models_worldkit.js` | What the four other worlds share on top of `SF.kit` and `SF.earthKit` (`SF.worldKit`): long modules with cut edges, fat pipes, lattice masts, gun barrels, snow, icicles, the rubble of a world in its own colours (`ruins`) |
| `sf_models_ice.js`, `sf_models_chem.js`, `sf_models_warrior.js`, `sf_models_death.js` | The buildings of Ice, Chemical, Warrior and Darkworld / Plastic on the kit, each world with a language of its own (at the head of each file); they take over their keys in `SF.MODELS` and enter their variants |
| `sf_models_sets.js` | `SF.SET_NAMES` and `SF.SET_MODEL` per graphics set (`sf_objects.js` picks from them; an id without a model gets massing from its boxes); of its first models the space wall, the palm and the arch in three dresses are left |
| `sf_models_bigships.js` | Which big ship is which: `SF.bigShipDesign(rec)` finds the design by the size of the record's boxes, `SF.bigShipShape(rec)` gives boxes, guns, engines, launchers in cells. The older yard `SF.BigShipYard` for `sf_models_craft.js`, and HULK for a record nobody has drawn; `SF.BIGSHIP_LIGHT`: the colour of each side's engines |
| `sf_craft_kit.js` | `SF.craftKit`: the pieces fighters and small craft are made of (`shell`, `body`, `wing` with flaps, `pod`, `nozzle`, `canopy` with a pilot, `gun`, `strip`, `lost` plates, `hinge`), on the smooth skins of `sf_ship_model.js`. One builder per part that flies off; `torn` ends where parts break. Its lamp bytes (heat, dusk strips, hinges, lost plates) are read by `sf_craft_skin.js` only |
| `sf_models_fighters.js` | Eleven enemy designs, one per shape of collision box, told apart by their outline (`SF.fighterDesign(rec, side)`; table at the top), and one white and blue aeroplane for every friend; in the parts of `SF.FIGHTER_PARTS` (`SF.buildFighterParts(rec, side, { torn })` at the level of now, `SF.atLevel`), each filling its box to the hair, guns and nozzles on the record's points; `SF.FIGHTER_LIGHT` |
| `sf_models_mother.js` | The mothership, built from the kit on her own collision boxes: five parts (one for each collision group) and the inside of the bay, at five levels, ours and a hostile one: `SF.buildMothership(rec, { side, lod, only })`, the same in small steps `SF.motherSteps`; the light of her own lamps is laid down in the vertices |
| `sf_models_cruisers.js` | The eleven cruisers (types 32 and 34 of every world but the stations of space), built from the kit with the mothership's tools (`SF.shipyard`), in the paint and with the edges of either side, on the boxes of their records: `SF.buildCruiser(rec, { side, lod, miss, torn })`, `SF.cruiserSteps` for the workshop, `SF.cruiserDesign`, `SF.buildCruiserGun` (head and barrels that turn). A `Dock` holds one ship: `body`, `wing`, `sail`, `engine`, `turret`, `wound`, `tear`, `bridge`; the designs are lists of these |
| `sf_mother_view.js` | Draws the motherships for `SF.BigShipView`: a level for every part by its distance, close levels built while the game runs (`SF.workshop` in `sf_meshbuilder.js`), her lamps as real lights near the eye, flames, wounds, power failing (`fx.power`), alarm light in the bay, her five parts flying apart, torn open |
| `sf_cruiser_skin.js` | `SF.cruiserSkin`: what the cruisers have on top of the surface shader: every copy carries the heat of its engines, power, need and a fresh hit in `aFly`; hot metal, lost plates over glowing wounds, soot of a cruiser's size, dark and light rim against the sky (anchors in `sf_model_shader.js`) |
| `sf_cruiser_view.js` | `SF.CruiserView`: draws the cruisers for `SF.BigShipView`: instanced per design and side at five levels, shadows from a coarser one, guns that turn (theirs to the pilot, ours to the nearest enemy), flames, lamps, the parts of a broken one |
| `sf_models_craft.js` | Satellite (type 80), missile carrier (112), tank (113), of our own, by side, on `SF.craftKit`: `SF.buildCraftParts(rec, side, { torn })` at the level of now, in the five parts of `SF.FIGHTER_PARTS` (which is what: head of the file); `SF.buildCraft(rec, side, far)` for tests and tools |
| `sf_models_space.js` | What people built in space, out of `SF.kit`: `SF.STATIONS` (HAVEN of the friends, THORN of the enemy: pieces, torn pieces, the plan that puts them together, the core), `SF.stationDesign(side)`, `SF.buildStationPart`, `SF.buildStation`; the six floating guns (`SF.SET_MODEL.SPACE`, parts with `aim` follow the eye) |
| `sf_objects.js` | `SF.ObjectLayer`: before every pass (`SF.onPass`) the wrap copies its camera sees, each at the level of detail its distance allows (`SF.PassView`), one instance buffer a pass; `setCell` follows destruction Houses are found by squares of 128 units; a pass uses its lists again until the eye has gone 5 units or turned 2.6 degrees (`PassLists.still`); who changes an entry by hand raises `layer.version`. |
| `sf_ship_wreck.js` | The end of the player's ship: the hull of now cut into nose, middle, wings, engines, fins; those the simulation throws are led by its sections, the others fly by themselves (looks only) |
| `sf_ship_garage.js` | The page SHIP: a hangar built out of the kit when the page opens, the ship on a turntable; the part of the chosen row comes to the front and lights up, by turns as it is and one level further. `sf_main.js` calls `show()` in place of its own showroom |
| `sf_debris_view.js` | `SF.DebrisView`: debris bits, building sections, the player's ship sections |
| `sf_crystal_view.js` | `SF.CrystalView`: the eight crystals as cut gems (the eye's ray broken at the skin and followed from wall to wall), each with its colour, outline and beat; on ULTRA three colours, fire inside and light on the land (`crystal:spill`); the supplies on their parachute |
| `sf_weapon_view.js` (M5) | `SF.WeaponView`: ATG / ATA missiles, SAMs, mega bombs, mines, wing pods in the air (instanced, models of `sf_ship_parts.js`); the player's grow from their size on the wing to that of the original's record with the distance. What enemy fighters let go is the model `foe`, `sam` is the ground's; close by (HIGH, ULTRA) their motors burn with an `SF.CraftFire` of its own |
| `sf_station_end.js` | `SF.StationWreck`: how a station comes apart. `off()`: one piece leaves a living station; `die()`: the end as a row of jobs (blasts round the ring, the heart draws in its light, at 1.9 s it goes up with a shell of torn gas, hub, mast, keep and towers part); `draw()`: the loose pieces drift, their torn edges glow and burn; `hides()`: the simulation's own five sections of such a station are not drawn. Called by `sf_station_view.js` (`die` from `sf_wrecks.js`) |
| `sf_station_life.js` | `SF.StationLife`: what goes on round a living station. The simulation turns every station by 70 degrees a second, so ferries and the enemy's tenders fly in a frame that stands still and dock on its axis, from below (`SF.STATION_WAY`), a friend's up a lane of lamps; light and vapour in the mouth when a fighter comes out; lifeboats. View only, nothing of it can be hit |
| `sf_station_view.js` | `SF.StationView`: draws the two stations (record 34 of the SPACE set) piece by piece: a level of detail for each, the ring turns, guns aim, pieces tear off at their share of lost shields, the core and the lines of light tell how it stands (lamp program `life`, `SF.lifeLight`), five flying sections. Asked by `sf_bigship_view.js` (`takes`, `draw`, `section`) |
| `sf_models_rocks.js` | The bodies of the rocks in space: `SF.spaceRock(kind, body, level)` -> geometry with `aRock` (open to the sky, edge, way to the vein, dust), eight bodies a kind (`SF.ROCK_TYPES`), five levels, all on the boxes of ids 9 and 17; `SF.spaceRocksReady(from)` builds them all; drawn by `sf_space_rocks.js` |
| `sf_bigship_view.js` | `SF.BigShipView`: the big ships (entries of kind `'big'`): their poses (`pose`, also for the docked camera), whom each is handed to: `SF.CruiserView`, `SF.StationView`, `SF.MotherView`; `prepare(game)` builds what a mission can meet; burning decks (`_burn`); the base of `SF.CraftView`; draws itself only records without a design |
| `sf_craft_skin.js` | `SF.craftSkin.material({ hinges, engines, side, glass })`: the models' surface for craft drawn in many copies; every copy carries its state in `aFly` (heat, roll, pitch, a fresh hit): nozzles glow, flaps move, plates are gone when hurt; a dark rim against a white sky, a light one at night and in space |
| `sf_craft_fire.js` | `SF.CraftFire`: the flames of fighters close by (HIGH, ULTRA), one draw for all; far away and on LOW a flame is a beam |
| `sf_fighter_view.js` | `SF.FighterView`: the entries of kind `'fighter'` (instanced per side, design and planet box, four levels of detail by pixels; paint and flames by `sdb.side`), landing gear, and the five torn parts of a wreck on the sim's sections |
| `sf_craft_view.js` | `SF.CraftView` (on `SF.FighterView`): the entries of kind `'sat'` and `'car'` (satellites, vehicles), their flying sections, and what stays of a vehicle; the eye of a satellite and the gun of a tank follow the pilot; `update(ships, alpha, refX, refY, time, fx)`, `prepare(game)`, `pose(e, alpha, refX, refY, { pos, q })` |
| `sf_cloak.js` | `SF.CloakView` (`app.cloak`, part `cloak`): the ships of H/12 whose cloaking device is on. It takes them out of the lists the views of fighters and big ships get and draws them itself, first in the effects' layer, as the finished picture put back shifted: a thin film of colour, six-sided tiles that go out where it is hit, a wake that lets the stars swim. A cruiser is hidden in her hull of now (`SF.buildCruiser`), her guns turn by `_aim` of `SF.CruiserView`, which also learns of her so her parts fly when she dies. `struck(e, x, y, z)`, `fired(e)`; `SF.isCloaked` (what may be locked) is not touched |
| `sf_net.js` | `SF.TractorNet` (`app.net`, part `net`): the tractor beam matrix of M/2 (`NETS` names the missions): beams between neighbouring satellites, a lattice in the fields, a cone of rings and a cage round each of the six caught pilots; with a satellite its beams and fields go, the ships pass to the next one. View only, it asks the poses of `app.crafts` and `app.fighterView` |
| `sf_battle_view.js` | `SF.BattleCam`: the camera of a watched battle (chase, fly-by, tracking, cockpit; the director in `sf_battle.js` picks ship and view, this one only places the camera: clear of hills and cruisers, over a wreck for a moment); `SF.BattleHud`: the texts over the picture (`sf_battle.css`); `SF.battleHudData`: the HUD's lines for a pilot who joined |
| `sf_calm_cam.js` (T-054) | `SF.CalmCam extends SF.BattleCam`: chooses ship, shot and way (flight or fade) for a watched battle; `SF.BattleCam` is the camera AS IN 1995 |
| `sf_battle_marks.js` (T-054) | `SF.BattleMarks`: the canvas `#sf-marks` with brackets, names and edge arrows; `SF.battleSites`: names of bases, guns and hangars |
| `sf_observer.js` (T-054) | `SF.Observer`: the free camera of a watched battle, with keys, mouse and pad; following a ship uses the calm camera's follow shot |
| `sf_battle_page.js` | `SF.BattlePage(app, hooks)`: a battle on the page: start, watch, join, come back, leave, idle battle, result; its keys (table in `sf_keys.js`) and pad, the observer (`start(cfg, { observe: true })`), the marks and the fade `#sf-fade`. `sf_main.js` asks it on the tick and on the frame while `app.watching` |
| `sf_fire.js` | fire and smoke made on the graphics card at start: `SF.makeFire` (tiling 3D noise, an atlas of rolling puffs lit from six sides), the colours of fire `SF.GLSL_FIRE` |
| `sf_beams.js` | `SF.Beams`: laser bolts, engine flames, trails of smoke and vapour (`fx.trail`), the beam laser's braid; `SF.GLSL_SOFT` |
| `sf_marks.js` | `SF.Marks`: marks projected onto the scene (scorches, laser marks, dust fronts, foam rings, shadows of smoke) |
| `sf_fx.js` | `SF.FX`: the pools (particles with a budget per `quality.fire`, rubble, lights, jobs); all lights of the effects leave in `_lights()` |
| `sf_blasts.js` | the recipes of `SF.FX`: explosions in four sizes and by world, dust, embers, fires, rubble, splashes |
| `sf_shots.js` | `SF.Shots`: the look of the lasers (`SF.LASER_LOOK`, one per level; enemy, friend, pod), muzzle, hits by material, the beam laser |
| `sf_wrecks.js` | `SF.Wrecks`: what dies slowly: hurt cruisers (wounds, blasts along the hull, lamps and engines that fail, the last one), pieces in flight, houses that come down in dust, smoking fighters |
| `sf_rush.js` | `SF.Rush`: speed and ground: dust, snow, leaves and spray torn up by low flight, the wake, streaks, vapour in turns, the burner's cone of mist; fresh lava: what flies when the lasers dig (`dig`) and when a wall slides after it (`slide`), embers, crumbs, smoke, shimmer |
| `sf_air.js` | Clouds with a volume, the same on every level (steps and picture size differ): a height map of the world's clouds, two volumes made on the card (shape, light), their shade on land and sea; the map's own cloud objects (id 60) join them. those that stand near each other become one. They go on behind the land to the horizon; behind them stand far banks (the same clouds six times as large, a picture made once for a look, `uBankTex`). Every frame looks through another place of its coarse texels, over time they make a picture twice as fine (`LEVELS.up`). One row per sky: `SF.AIR_LOOK` in `sf_sky.js` |
| `sf_weather.js` | What falls and floats: rain, snow, sun and rain with a rainbow, motes of sulphur, embers over lava; wet ground, lightning (`calmFx`: a slow glow). `SF.lookInWeather`, `SF.weathersOf`, `SF.weatherName` |
| `sf_guard.js` | (A script that did not arrive is the business of a few lines at the top of `index.html`: load again once, then say what is missing.) Never a black page: no WebGL 2 or no float pictures (a sentence instead of a black page), a shader the card refuses (one quality lower in flight), a card that stops (the page starts anew one quality lower and goes back to the flight). `SF.guard`; `?break=shader`, `lost`, `float`, `webgl` for tests |
| `sf_effects.js` | `SF.Effects(app, { say, endMission })`: what the events look like (ship, lasers, destruction, weapons, combat, fighters, missions) and what is drawn between them (lasers in flight, air and wake, burning pieces, fresh lava); called by `sf_main.js`, moved out of it |
| `sf_controls.js` (look 2) | `SF.MouseFlight` (aim + autopilot over the pad inputs), `SF.pollGamepad`; `SF.controlOptions`. Keys and buttons come from the table of `sf_keys.js` |
| `sf_touch.js` (T-075) | Flying with fingers, on phones and tablets: `SF.Touch.layout(w, h, o)` (pure: where stick, lever and buttons stand, clear of what `SF.Touch.corners` finds of the display there), `SF.Touch.Hand` (fingers -> the axes and buttons of a gamepad: `SF.touch.pad()`, read by `SF.pollGamepad` and `SF.peekSticks` like a real one), the part `touch` (what is shown when; DRAG TO AIM through `SF.MouseFlight.move`; the card TURN YOUR PHONE; the whole screen and lying down when a flight begins; the back gesture as Esc; the buttons of a watched battle, the observer's stick), `SF.touchDisplay` (asked by `SF.Visor.layout`: larger letters on a phone, the round map under the score), `SF.touchSvg` (the glass as a drawing for HELP and CONTROLS). `body.sf-touch` and `SF.keymap.fingers` say that fingers are used; styles, also of the menu's pages on a phone, `css/sf_touch.css` |
| `sf_goal.js` | The words of a mission on the display: `SF.bigName(e)` (MOTHERSHIP, CRUISER, STATION, LAB), `SF.isStation(e)`, `SF.goalShips(items)`, `SF.goalWards(M)` and `SF.wardText(e)` (how the ships stand that must live), `SF.goalScanner(M)`. No DOM, changes nothing |
| `sf_aim.js` | `SF.Answers`: what the game answers to him in a tick (`app.events`, `d.events`), from the event lists and a look at the shots that pass. The part: `app.mark` / `d.mark` (target, lead mark, which way to turn), the keys for the target, why a weapon does not fire, back to the laser. `SF.thingName`, `SF.shipName` |
| `sf_rumble.js` | `SF.Rumble`: the pad's two motors, small patterns mixed to one; what makes it shake (the same list of answers, his shots, blasts near him, the docking bay) |
| `sf_clips.js` | CLIPS, the last 15 to 30 seconds of a flight as a film (`SF.clips`, off at first): two `MediaRecorder`s that overlap (`SF.ClipTwin`) on a canvas of its own, never larger than 1920 x 1080, 30 pictures a second, with the sound behind the mixer; the key `clip` (F8), the pause menu and the ends of missions and battles save it. Off = no recorder, no canvas, no timer. `tests/clips_test.js` |
| `sf_docking.js` | `SF.Docking` (MODERN, `SF.aidOptions.dockHelp`): she holds her course while somebody comes in, a model pilot flies the way in ahead of time, frames of light stand along it, the engine keeps pace, the last cells are drawn in; after a launch the ship climbs clear. Acts through the pad's inputs and `SF.Steer.guide` only; the original's docking underneath is untouched. The way bends to where the pilot is (event `bend`), and stands on the course she holds |
| `sf_steer.js` (T-050) | `SF.Steer`: the one hand between keys, mouse, gamepad and the pad's inputs. From the wishes it draws a path (attitude at every moment, 16 steps a tick, keys counted from their own time stamp), the pad's inputs bring the ship onto it, `SF.RenderPose` draws it without delay; SPACE FLIGHT: FREE; `SF.steerOptions`, values in `SF.STEER_FEEL` |
| `sf_view.js` | the player's eye, a part of the page: ties path, drawn ship and camera together; eyes on the target (`app.eyes`, one planned way there and back: `Way` in `sf_camera.js`), glides from one view to the next; camera values in `SF.CAM_FEEL` (`sf_camera.js`) |
| `sf_hints.js` (T-050, T-053) | `SF.Hints`: one line for a new pilot, at the moment he needs it and until it was done once (`idleStarF.hints`): launch, thrust, dock, crystal, target, missile, order (wingmen who only fly beside him while he is at a big ship), recipes, map, view. `Hints.look(app, s)` reads the moment from the game; quiet in a fight and on the way into the bay |
| `sf_assist.js` | `SF.FlightAssist`: the auto-level, writes `ctrl.x` only; `SF.assistOptions` |
| `sf_cockpit.js` (look 2) | `SF.Cockpit`: interior model and its live screens |
| `sf_letters.js` | `SF.letters`: our own letters as strokes (fixed-width figures, signs of the weapons), the same as a font in memory for the page (`idleStar`) |
| `sf_pen.js` | `SF.Ink` (a list of strokes, letters and shapes in units), `SF.Pen` (WebGL 2 on a canvas of its own: light added to the picture, ink over bright ground, switch-on, tearing at a hit; `paint2d` = the same lists on a 2D canvas) |
| `sf_glass.js` | `SF.Glass`: how bright the picture is behind the display (`lum`, or `SF.gfx.lum`), and the panes of real glass in the scene's own context (LOW plain, HIGH, ULTRA with reflections) |
| `sf_labels.js` | `SF.Labels`: places names and distances by importance; nothing lies on anything, nothing hops (pure) |
| `sf_visor_draw.js` | `SF.VisorDraw`: the instruments, one family of forms, for the four looks and the display from behind |
| `sf_visor.js` (T-053) | `SF.Visor`: the display. `layout` (pure) says where things stand, `feed` smooths the values, `way` and `where` say for every arrow which way to turn; three lists: `still` once per window size, `panel` when a shown value changed, `live2` every picture. `sf_ui.js` keeps the state of the flight (nose mark, hits, flying gems) and calls `overlay`; the display draws all of it. `behind` is used when `SF.uiOptions.newHud` is on. `SF.Visor.preview(canvas, look, t)`: the menu's small pictures; `css/sf_visor.css` hides the old HUD |
| `sf_visor_show.js` | `SF.Visor.preview`, `SF.Visor.take`: the looks as live pictures on the page COCKPIT, over the game's own picture (copied right after it was drawn, only while somebody looks), with the same pen as in flight and made-up values |
| `sf_map.js` | `SF.TacMap`: the tactical map (key M) written with the display's pen: signs, colours and letters of the radar, ships on stems with their height against ours, several ships on one spot as one sign with words, the way to the goal (over the edge when that is shorter), what the signs mean. In space `scene()` draws the layer of rocks instead of a land. `sf_ui.js` keeps the camera, the land and the old writing for ORIGINAL 1995 |
| `sf_audio.js` | `SF.AudioEngine` (studio / classic / off, `tick`, `cue`), `SF.ClassicSynth` (the old synth) |
| `sf_sound_bank.js`, `sf_mixer.js`, `sf_audio_director.js` | Decoding; buses, voices, 3D, ducking, limiter; which event plays which sound, the warnings' turns, when a missile may speak (`closing`, `hitsIn`), the cues of the gameplay options |
| `sf_hud.js` | `SF.Hud`: the F3 flight-numbers panel (`#flight`) and the message fallback |
| `sf_ui.js` | `SF.UI`: flight HUD (rack, weapons / ammo / pods / lives line, INCOMING, BEAM, lock brackets on the sim's target, hit flash, DESTROYED / GAME OVER), toasts, `M` tactical map (the mission's targets; SHOW ME marks the rest); styles `css/sf_ui.css` |
| `sf_space_sky.js` | the twelve skies of space: `SF.SPACE_SKY` (one row per mission), `SF.spaceLook(id)` (what `gfx.setLook` takes), `SF.SpaceSky` (gas baked into a cube, stars, worlds, their light). Every shader has one material that stays (`keep`; `wants(row)`, `prepare(row)`), so `gfx.handOver` finds them; while a map is loaded (`later`) the sky is drawn in the first frame (`due`) |
| `sf_space_rocks.js` | `SF.SpaceRocks` (all rocks of the field: by squares, a level of detail is one draw because all bodies lie in one picture, `SF.rockSkin`; `SF.HeldView`: a list made for one view holds for four frames), `SF.SpacePieces` (what is left of a rock), `SF.SpaceDust` (motes and pebbles that fly past; `SF.dustFilm(v, turn, boost)`: how long their threads are) |
| `sf_space_belt.js` | What hangs between the rocks: `SF.beltMap(row, rocks)` (a picture that repeats with the world: how much dust, where, how thick, how much rubble; every sky has its own `belt` row), `SF.SpaceBelt`: the dust, marched in the place of the clouds (`gfx.air.other`) and lit by blasts, and the rubble, stones that give way to a ship |
| `sf_space_marks.js` | `SF.SpaceMarks`: the ring round what one is about to hit, northern lights at the edge of the field and at the border of height, sparks of far ships, the mothership's beacon |
| `sf_space.js` | the part `SF.space`: puts them together, breaks rocks, looks two seconds ahead (`danger`), finds the edge of the field and keeps it away from ships that fly (`edge`, `moveEdge`), fills `d.space` |
| `sf_minimap.js` | `SF.Minimap` (`K`), redrawn from dirty rects and hot burn cells, also while hidden: the radars of the cockpit read it |
| `sf_keys.js` (T-047) | `SF.keymap`: the one table of actions (keys, mouse, gamepad, fingers, the 3DO pad's button, a text; `speak` = a text with {actions} for whoever reads it), its contexts, refused and taken keys, `localStorage` `idleStarF.keys`. API in the file's head |
| `sf_options.js` (T-046) | The option pages as data: `SF.OPTION_PAGES` (rows with name, values, text, what 1995 did), `SF.OPTION_DEFAULTS`, `optionStep` / `optionLabel`, `SF.optionsFrom(saved)` (what an older version saved stays) |
| `sf_briefs_space.js` | Briefings and tips of the eleven missions in space, added to `SF.MISSION_BRIEFS` of `sf_briefs.js` (which has the list `SF.MISSIONS_READY`, the maps without hangars, the space maps with guns, and the line of the loading screen: `SF.loadTip(m, map, set)` picks one of `SF.loadTips`, which fit the place) |
| `sf_help.js` | The help pages (`SF.HELP_PAGES`, HOW IT WORKS among them), the debug panel's keys, the drawing of the 3DO pad, `SF.esc`, `SF.keyHtml` ({action} -> today's key), `SF.briefHtml` |
| `sf_menu_title.js` | The title page: the next mission first, tiles for what one can play and for the pilot's own things, the card about the entry one stands on (`i_title`); lines for the keys (`lines`, `u_title`, `n_title`). What the menu says about a mission: `kind` (`SF.MISSION_KINDS` in `sf_briefs.js`, signs drawn as SVG), `hard` (`SF.hangar.chance`, `enough` from the test flights in `ODDS`), `story`; `SF.menuGauge` |
| `sf_menu_stage.js` | `SF.stage`: what stands behind the menu while `app.attract`: the pilot's ship in calm flight low over land and roofs, the camera round it (`look`, `place`), the world of the page (`want`, `change`: a soft fade, `app.api.backdrop`; the briefing's mission is built with its ships, so LAUNCH takes a third of a second), and the menu's darkness (`light`, `uShade` in `sf_post.js`) |
| `sf_frontend.js` | `SF.FrontEnd`: the shell (focus, keys, mouse, gamepad, question box, idle count), first start, title, mission list, briefing, loading screen, pause, debrief; progress in `localStorage` (`idleStarF.progress`). Styles `css/sf_menu.css` |
| `sf_menu_options.js`, `sf_menu_battle.js` | Pages of `SF.FrontEnd`: OPTIONS with CONTROLS (new keys, the pad lights up), HELP; BATTLE, your own battle, saved battles (`idleStarF.battles`), the result (`front.battleOver`) |
| `sf_menu_ship.js` (T-051) | The page SHIP: parts, bars, recipes as gems, cheat mode, RESET SHIP; `sf_main.js` draws the real ship behind it (showroom) |
| `sf_menu_news.js` | The card on the title that says what is new, once, to somebody who was here before (`SF.NEWS`: a new release gets a new id and new lines) |
| `sf_ladder.js` | `SF.Ladder` = `gfx.ladder`: what a slow card may leave out, step by step (`STEPS`, C111), judged by the card's clock or the pace of the pictures; `gfx.ease` is what the modules read, `gfx.ratio(id)` how many points a level draws on this screen |
| `sf_fit.js` | `SF.fit`: which quality this device can run, measured while the menu stands (`SF.gfx.timer`, `load` = pictures in the place of one), the sentence on the first screen, the card on the title that asks once (C109); `SF.cardFit()` |
| `sf_menu_free.js` | FREE ROAM, the page that picks a world: every map by world, the four of space too, its picture and facts, the missions that fly there, the hour of the day |
| `sf_menu_pilot.js` | The menu side of the extras: the page PILOT, SQUADRON and PHOTO MODE in the pause menu, rank and medals after a mission or a battle (`pilotNews`) |
| `sf_save.js` (T-055) | `SF.STORES` (what the browser keeps, one list), `SF.saves` (`write`, `read`, `list`, `fresh`), the page SAVE / LOAD |
| `sf_panels.js` (M6) | `R` recipe book, `Y` refill, map selector with mission titles; `SF.GROUND_TAGS`, `SF.missionGround`, `SF.uiOptions`, `SF.panels` |
| `sf_main.js` | Boot (menu, or straight in with `?map=` / `#MAP` / `?scene=` / `?mission=`), sessions (`begin`: free flight or mission, the loading stages), `setMap` (new `SF.Game`, views, shader warm-up), pause, the debrief (`endMission`), `tick`, `render` (+ the zoom-in, the bay camera, the menu's orbit), scripted scenes (`?scene=`), sim events -> FX / audio / HUD, keys, `SF.debug`, `SF.app` |

### Director's-cut and port switches (all default to the original, except the page's armour)

| Switch | Default | When on |
|---|---|---|
| `SF.crystalOptions.fixBug` | `false` | 4-crystal recipes use all four crystals (`bonus_addpickup` bug fixed) |
| `SF.destructionOptions.jackpot` | `false` | the inert `check_bonus_earth_land_graphics` destroy-order jackpot can complete (Earth land; the added cases check after the explosion, invented order, so the fountain replaces the tower's rubble) |
| `SF.destructionOptions.terraform` | `false` | the player's lasers call `undent_ground` (in the code, never called) instead of `dent_ground` |
| `SF.destructionOptions.undermine` | `false` | `Game.undermine` (Antigravity's rule, invented): objects collapse when their ground sinks 6+ steps (rubble and `STATIC_EXPLODE_NOT` skipped; `World.dug` only fills while on) |
| `SF.destructionOptions.damageScale` | `1`; the page sets `3` (ARMOUR option: 1 / 3 / 6) | invented: `static_explode` multiplies the damage, so objects need fewer hits. Scripted scenes force 1 |
| `SF.uiOptions.showMe` | `false` | the tactical map marks the rest of the mission's ground list too, destroyed entries included (the SHOW ME cheat; view only). The targets are always marked |
| `SF.combatOptions.fighters` | `false` | enemy fighters in a free flight; a mission always has them, `SF.Game` `opts.fighters` overrides both. The page's switch ENEMY FIGHTERS IN FREE ROAM (`app.opts.fighters`, on by default since T-048) goes through `game.setFighters`: 3 a hangar or more, a launch rate at least that of difficulty 200 (invented) |
| `SF.combatOptions.hangarRefill` | `0`; the page sets it in free flights | invented: ticks until an empty hangar gets a new fighter, never more in the air than it holds; a destroyed one stays gone |
| `SF.combatOptions.seaTakeoff` | `false` | fighters launched from a deck at sea level start at the floor, not 2 cells under it, and get away (docs/07 quirks 52, 53) |
| `SF.combatOptions.sweptHits`, `fittedHitbox` (+ `hitboxScale`), `playerDamageScale`, `shieldRegenScale`, `fixSurvivalBug`, `missileGuidance` | off, 1 | hits along the whole path, the fitted hitbox, survival, missile lead |
| `SF.flightOptions.fineControl`, `agileTurn`, `highGrip`, `softBounce` | `false` | turning without a dead zone, better turns at speed (`SF.controlLevel`), less sideslip, the stick back sooner after a hill hit. Speed and ground damage stay the original's |
| `SF.flightOptions.steadyNose` | `false`; the page sets `true` in every preset, not in `?scene=` runs | no nose drop when a damage wobble reads in front of the cosine table (docs/07 quirk 10). Not an option of the page yet |
| `SF.combatOptions.hangarRefill`, `seaTakeoff` | `0`, `false`; the page sets 1125 ticks (45 s) in free roam with fighters, `seaTakeoff` with MODERN | invented (T-048): a hangar gets a new fighter after so many ticks; a take-off at sea level is safe |
| `SF.assistOptions.autoLevel`, `SF.controlOptions.predictiveMouse`, `proStickPad`, `SF.lockOptions.stickyLock` | `false` | wings level, mouse, pad, the lock and `U` |
| `SF.uiOptions.hitDirection`, `pullUpWarn`, `firingMarkers`, `targetInfo`, `impactPipper` | `false` | HUD cues (view only); the first two also have sounds |
| `SF.steerOptions.smoothSteer`, `easyTurn`, `softMouse`, `steerSoft` | `false`, 50 | T-050: smooth steering (CLASSIC, MODERN), bank keys that turn the ship (MODERN), soft mouse, how soft |
| `SF.crystalOptions.longCrystals`, `easyCrystals`; crystal levels and the kept ship (`crystalXp`, `keepShip`) | `false` | T-051: CLASSIC and MODERN |
| `SF.combatOptions.seenHits`, `softRams`, `safeStart`, `weakShields` | `false` | T-052, MODERN: shots hit what you see, a ram costs a limited part, 75 ticks without damage after a start, less damage below 64 points |
| `SF.GAMEPLAY_PRESETS` | `original` | the three modes: every switch above at once (`SF.applyGameplayPreset`, `detectGameplayPreset`, `syncGameplayPreset`; `SF.SWITCH_HOME`: which object holds which). The page starts with `modern` |
| `SF.Game` `opts.mission` | none | **mission mode** (not a director's-cut switch: the original's own rules): the mission's ships, flags, status and docking. Without it, a free flight |

## 4. Sim / render boundary and the tick order

**Sim:** `tick()` in `sf_main.js` runs at 25 Hz (`SF.TICK_HZ`) via `SF.Loop`; a stall catches up at most 8 ticks.

1. `input.beginTick()`; nothing while a map loads or a menu is up (`app.attract`, `app.paused`, `app.ended`).
   `SF.burn.tick()` (cosmetic cooling). Free camera or tactical map open: stop here (the sim pauses).
2. `ctrl.update(input)` (joypad ramp, fire, Tab), debug crystals 1..8 -> `game.feed`.
3. **`SF.Game.tick(ctrl, { camera: lastCam, pin })`** = `update_frame` + `collision_update` + `status_updatestatus`:
   1. `combat.selectWeapon` when Tab was pressed (`control_selectweapon`, before `update_frame` as in `Star3000.c`);
   2. lock flags `atgSelected` / `ataSelected` from the selected weapon (ATG or BEAM / ATA or BEAM; off while dead);
   3. `combat.frameStart()` (`laser_counter` toggle); `world.dug` cleared;
   4. `bonus.frameStart()` (box-crystal throttle, crystal fountain); `SF.smokeTick()` (mushroom-cloud draws);
   5. `lasers.update` (`laser_update`: digs, `static_explode`, box crystals) -> `destr.bitUpdate()` ->
      `destr.explosionUpdate()` (chain queue) -> `combat.groundUpdate()` (`ground_update`, gated);
   6. (`env.pin`: a scripted scene holds the ship, invented) the player: `ship.tick(ctrl)`: alive -> `ship_control` (`collisionHook` = `small_ship_collision` first; mission mode: then `dockHook` = `update_docking`, which replaces the rest of the frame while docking; the fire
      block via `fireHook` last) or `turretControl` (oracle tests); dead -> controls reset, `fire_request` NOTHING,
      `deadHook` = `combat.deadFrame` (the wreck drifts and keeps exploding);
   7. `pod_counter = (pod_counter + 1) & 3`;
   8. ships pass, front to back: player nothing; weapon / pod -> `arsenal.weaponControl`; `'big'` (mission mode) ->
      `mm.bigShipControl`; `'fighter'` -> `fighters.shipControl`; else `destr.shipControl` + `bonus.shipControl` (sections, crystals, parachutes); then
      mission mode clears `docked_this_frame`;
   9. `collisionUpdate()`: `combat.warUpdate()` (incoming count, mission mode: `mm.warUpdate()` for the mission's
      ships; `fire_request` cleared, hits taken, shield regeneration) -> the dead pass (`'big'` -> `mm.explodeShip`, `'fighter'` -> `fighters.explodeShip`), walked like the C (next entry saved first; player -> `playerDeath`, pod -> owner
      loses the bit -> `explodeWeapon`, weapon -> `explodeWeapon`, sections -> `destr.deadShip`, crystals / parachutes
      -> `bonus.deadShip`; the megaship-death slot reuse, quirk 38) -> `ships.sweep()` -> `lasers.resort()` ->
      `ships.resort()` -> `combat.armcol(ships.live())` (both halves: `SF.shipCollisions`, `SF.laserShipCollisions`)
      -> `combat.laserHits`;
   10. `undermine()` (director's cut, only when on; no rng);
   11. `comets(camera)`: the `arm_random() & 1023` roll is always drawn; a comet only with a camera above 64 cells;
   12. not on the pre-loop frame: `bonus.statusUpdate()` (mission mode hooks: `mm.chainUpdate` before the clocks,
       `mm.clock2Update` on the 32-frame clock) then `combat.statusUpdate()` (ZOOMIN, defence timer, mission mode:
       `mm.continueUpdate`, MISSIONCOMPLETEDWAIT, CRASHED respawn, GAMEOVERWAIT); debug feed -> `bonus.addPickup`;
       `ticks++`.
4. `chase.tick(ship)` (the rendered chase camera, invented distance).
5. `drawCam.tick(ship, mode, space, mother)` (`tracking` while crashed / game over, `docked` in a docking bay,
   `cockpit` from the 2nd tick in the cockpit view, else `chase` with the record's clip_size) -> **`game.lockPass(view)`** (`LockOn.drawLand`) -> `lastCam` (the
   comets of the next tick).
6. `world.flushDirty()` (terrain + minimap, once per tick), `minimap.tick()`; `app.hits = SF.playerHits(game)` and
   `app.pullUp` (for the HUD and the sound); `audio.tick(app)` reads the event lists before they are drained.
7. Events -> FX / audio / HUD: lasers, destruction, bonus, ship, arsenal, combat, mission (`missionEvents`: the
   messages of one frame share a toast; `missionCompleted` / `missionFailed` open the debrief); `hud.tick()`.

**Pre-loop frame:** the `SF.Game` constructor ends with one `tick(new PlayerControls(), { first: true })`
(`Star3000.c` ~591: `update_frame(0)` without `status_updatestatus`, no camera), then `ticks = 0`.
Before it (`control_startmission`): `SF.rng.init()`, one draw (`add_ship(player)` aim_counter), lists, mission,
`Destruction.setup()` (setup_tables), smoke reset, `SF.Ship`, `Arsenal`, `Combat` (32 beam segments, ground rates),
`LockOn`, `Bonus`, the start position, the player's record into the ships list, carry-over.

**Render:** `render(alpha, frameMs)` every animation frame; `alpha` in [0,1) interpolates the previous and current
tick (`ship.lerp`, `SF.lerpPose`, the views' `px/py/pz`). Render never changes game state and never calls `SF.rng`.
The views (`sf_objects.js` `setCell`, `sf_debris_view.js`, `sf_crystal_view.js`, `sf_weapon_view.js`, lasers in
`drawLasers`) read sim state with the same interpolation; the HUD brackets read `game.proxy.target`.

**The lock pass sits between the two:** it runs on the tick after the sim, draws no rng and writes only `can_see`
(ships, the player) and `players_ship->target` (`game.proxy.target`) besides its own `LockOn` state. Game logic and
every `SF.rng` call live inside `SF.Game.tick`, in the original's order. Events flow sim -> FX / audio / HUD; nothing
flows back.

## 4b. Render passes

`SF.gfx.render` once per frame, from sim state already interpolated by `render()`. The order stands in `drawFrame()` (`sf_gfx.js`) and `render()` (`sf_post.js`);
what each quality does in every step is drawn in `workshop/picture/order.png`, with pictures of the steps beside it.

1. **Fields** (`sf_fields.js`), only when the ground changed or the sun moved: smooth shore 1024², terrain shadow planes (10 doubling passes),
   sky visibility; the 128² lava glow while something is hot.
2. **Far sky** (`farSky()`): cirrus and far banks as one long picture, and the one that surfaces mirror. High and Ultra paint a strip in every third frame, Low only when the look has changed.
3. **Object shadows**: cascades round the ship, one on Low, two on High, three on Ultra (layer 1; terrain is not a caster).
4. **Reflection**: scene + particle layer from the camera mirrored in `SF.WATER_Y`, oblique near plane (High: half size, every second frame; Ultra). It rests while no water is in the picture (`SF.gfx.sight`).
5. **Scene** into a half-float target with a depth texture (High, Ultra: 4 samples): sky, terrain, objects, scatter, water (premultiplied).
6. **Clouds** (`gfx.air`, `sf_air.js`): a walk through their volume, in a small picture; in space the dust of the field.
7. Half-res haze and, on High, AO, blurred.
8. Ultra only (`sf_taa.js`): the frames before are laid over this one, and the last one gives the light that surfaces throw on each other.
9. **Particle layer** (`SF.gfx.fxScene`): refracting glass, particles, beams, plumes; reads the scene and its depth.
10. Merge (bends the air round blast waves and exhaust) → motion blur → bloom pyramid → composite (how bright the eye finds it, lens ghosts, ACES, grade, sRGB, dither).

The rendered ship is `SF.RenderPose` (spline over three ticks), the camera `SF.SmoothCam`; neither feeds back into the sim.

The F8 preview palette skips the post chain (`usePost = false`). Materials live for the whole session; a map change only
updates uniforms (`SF.gfx.setPlanet`). Object instances: only wrap copies within the fog distance, rebuilt when the
camera has moved 40 units or an object changed. `SF.debug.bench(n, passes)` times a frame and each pass.

## 5. The player as a ships-list entry (M5)

- `SF.PlayerRecord` (`sf_game.js`) is the player's `ship_stack`: class PLAYERS_SHIP, type 0, `collisionSize` 1 << 22,
  `owner` = itself, lasers owned by `SF.PLAYER_REF`. Its `x/y/z`, rotations, velocities, speed, shields, damage are
  live fixed-point getters / setters over `SF.Ship` (float cells there, exact as dyadic values).
- `war_addmissionships` -> `ships.addPlayer(rec)`: it is sorted, resorted and collided like any entry.
- Death: `combat.playerDeath` suspends it (`armlink_suspenditem`: no pass, sort or collision sees it, the slot stays);
  `respawn` (STATUS_CRASHED, 64 frames later) releases it at the front of the list, 2 cells above the crash point.

## 6. Map change = the next mission

`setMap` builds a new `SF.Game(world, { perf, god, carry: previous game })` (`control_startmission`).

| Carries over | Starts fresh |
|---|---|
| `player_performance` (the normal block, also during a megaship), god mode, lives, score | rng (`arm_randominit`), lasers, ships list (wing pods lost; a running megaship gives its saved count back when it ends) |
| bonus status: rack, pickup count, fast crystals, megaship timer, clock1 / clock2 (clock3 restarts), box-crystal throttle, toggle, fountain | destruction state, smoke list, chain queue, bits (from the new map) |
| `SF.groundState` (laser / missile / hangar / pod counters: power-on, page-wide) | `status.weapon` = LASER, ramps and thrust 0, ship at the mission's start at rest |
| director's-cut switches | draw camera, burn map, FX, views |

`SF.powerOn`: only the first game of the page gets the zeroed fountain counter (one crystal at (0, 0, 0)).

## 7. Units and conversions

| Quantity | Original | Demo |
|---|---|---|
| Height map | `H_MAP` byte 0–255, floor/sea 17 | `World.height`; 1 step = 1 scene unit |
| Cell | 1 height cell = `1 << 24` in x/y/z fixed point | `SF.CELL = 8` scene units |
| Vertical | `z_pos = (h − 17) << 21` per height step (8 steps = 1 cell) | cells above floor; `SF.STEPS_PER_CELL = 8` |
| Position | `x_pos, y_pos` uint32, `z_pos` int32 | `SF.Ship`: float cells (0..256, wrapping); every other sim entity: the original fixed point |
| Angle | 20-bit, `1 << 20` = turn (`SF.ROT`); tables indexed by `angle >> 10` | `SF.rotToRad` for rendering; camera rotations 10-bit (`DrawCamera` view) |
| Speed | 4096 = 1 cell per frame | per tick |
| Object grid | `P_MAP` 128×128; 1 object cell = 2×2 height cells | `World.p(ox, oy)`, base on vertex `(2ox, 2oy)`; grid ref = `(oy << 7) \| ox` |
| Owner refs | grid ref (ground guns), ship pointer | 0..16383 guns, `SF.PLAYER_REF` (1 << 20) the player and its pods, `SF.SHIP_PTR` (1 << 21) `explode_ship` bits |
| Mission start | `x/y/z_startpos` cells, `x_startrotation` 1/8 turns | `ship.x/y/z`, `x_rot = start << 17` |

Map -> scene (`sf_core.js`): **X = −8·x**, **Z = 8·y**, **Y = h − 17** (= `8 ×` cells above floor). It is a proper
rotation: heading 0 flies to −y = three's −Z. Use `SF.sx/sy/sz`, never hand-roll it.
Object size: footprint 16 units (one object cell), `SF.MODEL_SCALE = 0.5` on Antigravity-sized builders. Fighter model
2.24 units long (0.28 cells, the original's; T-023); both chase cameras use the record's clip_size 4,710,400 (0.281 cells, the bounding radius).

## 8. Wrap scheme

The world wraps every 256 cells (`& 255`, objects `& 127`).
- **Camera** is always kept in tile (0,0): positions are wrapped to 0..256 before rendering.
- **Terrain:** one 257×257-vertex tile (vertex 256 = vertex 0, so the seam is exact), drawn as **3×3 instances** at ±256 cells.
- **Objects:** one `InstancedMesh` per model part; every wrap copy inside the fog distance is an instance (`ObjectLayer._fill`).
- **FX and views:** positions are scene units, re-wrapped next to the camera every frame (`SF.unwrapNear`, `refX/refY`).
- **Sim distances:** fixed-point deltas wrap in 32 bits like the original; float-cell code uses `SF.wrapDelta`.
- **Burn map / minimap textures:** `RepeatWrapping`, 256².

## 9. Data flow

```
tools/export_maps.py     -> demo/maps/<MAP>.js        (H_MAP/P_MAP/S_MAP, byte-identical)  -> SF.loadMap -> SF.World
tools/export_tables.py   -> demo/js/sf_tables.js      (Cosine/Tangent)                     -> sf_fixed.js
tools/export_graphics.py -> demo/data/graphics_*.js   (window.SF_GFXDATA[set])  -> SF.gfxFor(world): hits, scores, boxes,
                                                       explosion nodes, sections (Destruction), sizes (LockOn), gun / SAM
                                                       fire points (Combat), clip_size (DrawCamera), crystal sizes (views)
tools/export_recipes.py  -> demo/data/recipes.js      (window.SF_RECIPES) -> Destruction.recipe(type), replacementIds()
tools/export_missions.py -> demo/data/missions.js     (window.SF_MISSIONS {missions, byMap}, 62 missions)
                              -> SF.missionFor(map) -> Game.mission: start, difficulty (ground rates), ground laser
                                 type, hangar capacity (forced 0), defence timer
                              -> Game.groundList (a copy; status_groundhit -> GROUND_NULL) -> tactical map targets + SHOW ME marks;  titles -> map selector (sf_panels.js)
tools/*_sim.py --make-fixture(s) -> tests/fixtures/*.json -> tests/*_test.js (oracle replays)

SF.World --findHeight--> Ship / bits / crystals;  --objectBaseHeight--> ObjectLayer (P_MAP -> EL_MODEL -> SF.MODELS)
        |--> Terrain.fillRect (mesh, normals, colours) --> terrain shader (+ SF.burn)
        |--> UI tactical map, minimap, HUD (read SF.Game state)
```

### Dirty-rect path (M2)

1. `World.dentGround(x, y, depth)` (port of `dent_ground`) lowers `height` bytes, records the cells in `dug`, and grows a
   per-tick dirty rectangle (a span of 256 = whole axis).
2. `World.flushDirty()` (end of `tick()`) notifies `onChange` listeners once with that rectangle, then clears it.
3. `Terrain.fillRect` with a 1-cell border (normals and colours of neighbours), incl. the seam row/column; the tactical
   map and minimap redraw from the same notification; `SF.burn.addHeat` marks dug cells.
4. Debug checks: `SF.debug.checkTopView()` = 0, `seamError()` = 0, `slopeCheck()` = 0 after digging.

## 11. Mission mode and the front end

**Sessions** (`sf_main.js`). `app.session` is `null` (the menu), `{ kind: 'free' }` or `{ kind: 'mission', id }`.
`begin(mission, map, { carry })` shows the loading screen, calls `setMap(map, { mission, fresh, progress })` and then
`sessionStarted()`. `fresh` = a new game (`control_startgame`: nothing carries over); NEXT MISSION from the debrief
carries performance, lives and score like any map change (§6). The sim stands still while `app.attract` (a menu over
the world), `app.paused` (pause menu) or `app.ended` (debrief) is set; the picture freezes with `dt = 0` for the last
two.

| Entry | What starts |
|---|---|
| no parameter | the title menu (the very first time: the first screen) over `DEFAULT_MAP` (backdrop: `setMap(…, { quiet: true })`, `attractLook`) |
| `?battle=...` | looked at first: `SF.startBattle(cfg, { link: true })`; the format is `sf_battle_cfg.js`'s |
| `?map=NAME` or `#NAME` | a free flight on that map, no menu (as before phase 2) |
| `?scene=name` | a scripted scene; a scene with `mission: 'T/1'` runs in mission mode |
| `?mission=T/1` | that mission, no menu (any mission of `data/missions.js`, also the ones the menu does not offer) |
| menu → FREE ROAM | a free flight on `DEFAULT_MAP`, a new game |
| menu → MISSIONS → briefing → LAUNCH | mission mode; only `SF.MISSIONS_READY` are offered |
| menu → OBSERVER | the endless battle with the free camera |
| menu → BATTLE, or 40 s without input in the menu | `SF.startBattle(cfg, { idle })`; it answers with `front.battleOver(result)` (head of `sf_menu_battle.js`) |

**`setMap` with a loading screen.** With `o.progress` the stages (map data, simulation, terrain and materials,
objects, shaders, first frame, ready) each yield a frame (with a timer as fallback for a background tab) and
`render()` is skipped (`app.loadScreen`) because the scene is half built. Without it (URL entries, the map selector,
tests, screenshots) the change runs in one go, as it always did.

**Mission mode in the sim** (`SF.Game` with `opts.mission`, `game.mm = new SF.Mission(game, data)`):

| When | What (original function) |
|---|---|
| constructor, after the player's `add_ship` draw, before `setup_tables` | `mm.createShips()`: `war_addmissionships` for big ships that attack or keep to a path, satellites (kind `'sat'`), vehicles (`'car'`) and every fighter (`fighters.addShip`); big ships in formation (space) are left out (`mm.skipped`) |
| after the player's record is in the list | `mm.link()`: entries into the ships list, the player's data block, `flag_allgrounddead`, "just docking", the docking details; `ship.dockHook`, the two status hooks; status = STATUS_ZOOMIN (256, 8) |
| `explode_static_graphic` | `mm.groundHit` = `status_groundhit` + `status_awardmissionbonus` (free flight: only the `GROUND_NULL` mark) |
| the frame | see §4 steps 6, 8, 9, 12 |
| `SF.Combat` | `smallShipCollision` → `mm.playerHitsBig`; `missileCollision` and `laserHits` use `mm.bigShipCollisionCheck` and spare a docking player; `gameOver(why)` does nothing once completed; in mission mode STATUS_GAMEOVER raises `missionFailed` instead of the invented restart |

A big ship is a ships-list entry `{ kind: 'big', type, x, y, z, xr, yr, zr, xv, yv, zv, speed, xc, yc, shields,
counter, fireRequest, target / target2 / target3, gotoX / Y / Z, sdb, perf, rec, owner (itself), collisionSize 1 << 26,
canSee, px … pzr (previous tick, for drawing) }`. Its lasers carry the entry as owner (`SF.aimLaser(…, ship)`): a
ship pointer in the original, so `LaserList.update` lets them hurt objects, unlike a gun's.

**Front end** (`sf_frontend.js`, `sf_menu_options.js`, `sf_menu_battle.js`, `sf_menu_ship.js`, `sf_save.js`): one `<div id="sf-front">` whose content is rebuilt
per screen. A page `name` is `h_name()` (its HTML), `a_name()` (after it is shown), `n_name(d, act)` (left / right),
`i_name(act)` (the text at the side, `#sf-info`), `p_name(d)` (next page); `data-act` stands on what can be chosen and
`act()` does it. A capture `keydown` listener stops every key while a screen is up; a gamepad poll runs on
`requestAnimationFrame`. It knows the game only through the hooks `sf_main.js` passes (`startFree`, `startMission`,
`startBattle`, `battleJoin`, `battleWatch`, `battleLeave`, `resume`, `restart`, `quit`, `atMenu`, `options`, `setOption(name,
value)`, `resetOptions(page)`, `keepOptions`, `world`, `kept()` and `restore(parts)` for the save code). Body classes: `sf-menu` (hides the HUD), `sf-mission` (hides the map
selector). The menu's sounds hang on the class of `#sf-front` and on `sf-focus` (`sf_audio_director.js`).

**A new setting** is a row in `sf_options.js` with a text and a default, and its effect in `applyOptions` of `sf_main.js`. **A new
key** is an action in `sf_keys.js`; the page asks `SF.keymap.is(id, code)`, every prompt prints `SF.keymap.label(id)`.

**Views.** `SF.BigShipView.update` draws every `'big'` entry (pose from `px …` / current by `alpha`). `render()` calls
`missionCamera()` after the chase camera: the STATUS_ZOOMIN swoop, and the bay camera blended in while
`mm.dock.status != DOCKING_OUT`. `uiData().mission` = `missionHud()` (objective text, marks, the mothership, her
route): read-only.

## 12. The enemy fighters

`game.fighters` is an `SF.Fighters` when the flight has them (every mission; a free flight by option), else `null`: every use of
it is behind that check, so a flight without fighters is the frame it always was (C40, C56).

| Step | Where |
|---|---|
| Launch | `combat.groundUpdate` rolls for every hangar in range (`ground_update`); `destr.hangarCapacity` is the mission's, 0 without fighters; `launchFromHangar` adds the entry, taxiing from a runway, climbing at once from a south deck |
| Launch from a big ship | the end of `mm.bigShipControl` → `launchFromShip`: an enemy with targets near (`multipleAttackRequests`), a launch point in its record and a launch rate; `performances[4]`, no limit but the ships list |
| Placed by a mission | `mm.createShips` → `fighters.addShip`: attacking, on a flight path, or in formation behind another ship or the player |
| Wingmen | `mm.formation[1..7]`: the places behind the player (`addToFormation` gives the first free one, `sdb.formation` is its number). They fire on every other frame while the player fires the laser (`updateFormation`), leave when somebody hits the player (`defendLeader`) or them (`attackedFriend`), and come back when nobody is left within 40 cells (`updateAttack`). A friend with `sdb.dist` joins within 4 cells (`distanceCheck`). At full speed they hold their fire, as in the original. Coming and going: events `wingman` |
| Each frame | the ships pass (§4 step 8): `shipControl` = command or AI, flight model, ground bounce, thrusters, fire block |
| Targets | once a frame: `mm.warUpdateShip` for a ship of the mission file, `fighters.warUpdate` for a hangar's → `updateAttack`, `setMultipleTargets` (`SF_War.c`) |
| Death | shields gone → the dead pass → `explodeShip`: score, crystals, up to five sections |
| Drawn, heard | `SF.FighterView`, `airContacts()` in `sf_main.js` (minimap, map, HUD), `fighterVoices` in `sf_audio_director.js` |

An entry: `{ kind: 'fighter', type 16..19, x, y, z, xr, yr, zr, speed, shields, sdb (its orders), perf (shared by all fighters of a
type), target, px … pzr (previous tick, for drawing), born }`. None of the gameplay options touches a fighter's own flight.

## 13. A battle

`new SF.Game(world, { battle })` gives `game.battle`, an `SF.Battle` (`sf_battle.js`, its interface is in the file's head), on top of
mission mode: D/2's file or one that `SF.battleMission` makes. While nobody has joined, `game.tick` goes through `battle.tick`:
the camera's choices (`SF.BattleDirector.choose`), the frame with the player suspended, the camera's place (`draw`), which gives every
ship its `canSee`. All of that runs inside `SF.withOriginalRules`, so the page's options do not count, and with `game.raw`: a dead ship's
pointer reads whoever has its list slot now, as in the C (`SF.ShipList.now`). `join` ends both and flies like a mission; `leave` goes
back to watching. The parts of `sf_mission.js`, `sf_fighters.js` and `sf_combat.js` that ask for `g.battle` do nothing in other flights.
