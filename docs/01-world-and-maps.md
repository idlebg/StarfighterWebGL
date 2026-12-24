# 01 — World model and map data

Sources: `SF_Access.c` (map loading, ~58–121), `Setup_Tables.c` (object/hit setup), `Graphics_Set.h` (object ids, graphics sets), `SF_Mission.h` (`mission_data`, `planet_data`).

## Three layers per map

Every mission loads `SF_Resources/Missions/Maps/<location>/<variation>/`:

| File | Size | Meaning |
|---|---|---|
| `H_MAP` | 256 × 256 bytes | `height_map[y][x]`, 0..255. **17 = floor** (sea surface or flat base pads). < 17 = sea bed |
| `P_MAP` | 128 × 128 bytes | `poly_map[y][x]`: object type in that cell (0 = empty). One object cell = 2 × 2 height cells. 60 = `OBJECT_CLOUD`, 61 = `OBJECT_BONUS_CRYSTAL_ADDER` (crystal fountain) in every set (`Graphics_Set.h`); 248..255 = collision pointers written at load (below) |
| `S_MAP` | 256 × 256 bytes | `sprite_map[y][x]`: ground texture tile index into the planet's sprite sheet (also what burn marks overwrite) |

Plus, at runtime, `collision_map[128][128]`: hit counter per object cell, initialised from the model's `hits_counter` (`Setup_Tables.c` ~486); hangars store their ship capacity in the cell next to them.

**What `setup_tables` changes at load** (`Setup_Tables.c` ~455–640, right after `arm_randominit`; ported in `demo/js/sf_destruction.js` `setup`):
- **Collision pointers.** Objects bigger than one object cell (`(size + half a cell) >> 25` > 0) get pointer values 248..255 (`COLL_UP_RIGHT` … `COLL_RIGHT`) written into the neighbouring `poly_map` cells, pointing back at the object; `check_collision` follows them. They overwrite whatever was there (x outer loop, y inner, on the live map).
- **Clouds.** Every empty cell has a 1/2048 chance, and every cell over sea (`height < 17`) a 1/128 chance (even if occupied), of becoming `OBJECT_CLOUD` (not on the Space and Darkworld sets). Their collision box is empty, so nothing hits them.
- **Tall trees.** On the Earth land set each `EL_BIG_TREE` becomes `EL_TALL_TREE` with chance 1/2 — which is why no map file contains id 34.
- **Scores.** Any graphic with `score <= 0` gets `25 * (arm_random() & 255)`; the star field and the two planets take 516 more draws.

Raw, row-major, no header — `tools/export_maps.py` turns them into JS for the demo. Preview PNGs of all 38 maps are in `docs/maps/` (green = land by height, blue = height ≤ 17, red = objects).

## Coordinates

- Positions are 32-bit fixed point. `x_pos >> 24` = height cell (0..255), `x_pos >> 25` = object cell (0..127).
- **The world wraps on both axes** because coordinates are unsigned 32-bit and grid lookups use `& 255` / `& 127`: fly straight and you come back round. Flat torus, not a sphere.
- Vertical: world z = `(height - 17) << 21`, i.e. one height step = 1/8 of a cell width. The tallest possible mountain (255) is ~30 cells high.
- Rotations are 20-bit (`ROT_LIMIT = 1024*1024 - 1` = full turn); trig tables use `rot >> 10` (1,024 steps).

## Texture tile classes (S_MAP), axes, draw distance

- **S_MAP tiles per planet** (phase 1a, T-011). An S_MAP byte indexes the planet's ground cels, `SF_Resources/Cels/<Planet>.16` (the 16-pixel sheet: a u32 offset table, then one 172-byte cel each: 4-byte header, a 16-colour PLUT of 15-bit RGB, 8-byte preamble, 16 rows of 4-bit pixels; `.32` holds the near textures with a size code per cel, `.4` the far cels in 6-bit codes into `Palettes/<Planet>.pal`). They belong to the original's owners: they were looked at for reference and are not part of this project. The classes below come from them plus how each tile is used on the planet's maps (height above floor, neighbours; `--classes` prints them) and live in `SF.TILE_SETS` (`sf_world.js`): `s` liquid, `g` ground, `h` alternative ground, `r` rock, `c` coast piece, `p` pad / road / building plot.

  | Planet (sheet) | Tiles | Liquid | Ground | Rock | Coast | What the sheet shows |
  |---|---|---|---|---|---|---|
  | Earth, Earth2 | 198 | 0–7 (7 deep … 1 shallow) | 8–10 | 153–158 | 15–22, 65–68, 70–87 | grass, sea, sand rims, roads, concrete plots |
  | Warrior | 202 | 0–7, 178 | 8–10, 13–14, 64–65, 75, 126–127, 175 | 153–158 | 30 pieces from 15 to 125 | green grassland, sea, cobbles, mud (not a red desert) |
  | Chemical | 159 | none (no CHEM map has sea) | 34 crust tiles (2–16, 60, 67–81, 151–158) | — | — | grey crust islands (`g`) in maroon sludge (`h`: 0–1, 61–66, 73–78), pipes, plates |
  | Death (also Space) | 124 | none (every DEATH map is at floor level) | 26 deck tiles | — | — | grey metal plating, neon pipes, hatches |
  | Ice | 78 | none | 0–4 | — | — | snow, ice sheets, panels |
  | Plastic | 128 | none | 47 goo tiles (17–94) | — | — | dark green goo on the hills, grey plating below |

  Game logic only ever tests `height < 17` for "sea" (`Explosion.c`, `Bonus_Control.c`, `SF_ARMBurn.s`); the demo uses the classes for the look only: which material a floor cell gets, where a beach is drawn, where alternative ground (Chemical sludge) goes (`SF.cellKind`, `sf_fields.js`).
- **Skies** (`SF_Resources/Sky/<Name>`: u32 minimum sky height, u32 height where the stars start, then pairs of 15-bit colours from the horizon up). The nine names the missions use hold only four gradients: Earth = Ice (grey → lilac → blue), Earth2 = Warrior = Warrior2 = Warrior3 (white → pink → magenta → violet → blue), Earth3 = Chem (yellow → orange → coral → purple), Death (yellow → red → black, stars from height 0). The demo's skies are our own, one per name (`SF.SKY_LOOK`, `sf_gfx.js`), picked by the map's first mission.
- **Axes — the world is right-handed (x east, y north, z up), so the preview PNGs are mirror images of it.** Heading 0 moves towards −y (`x_vel = -sin(x_dir)·cos(y_dir)·speed`, `y_vel = -cos(x_dir)·…`). Two independent checks put −x on the pilot's right when facing −y: the joypad (`ControlRight` lowers `x_control` → roll → `x_rot` grows → flies towards −x), and `Draw_Frame.c` (camera heading = ship heading + 180°, so `Rotate_Land`'s rotated x is −dx at heading 0 and the perspective keeps the sign). Seen from above with north up the map is the PNG (row 0 at the top) **flipped top-to-bottom**. The demo maps x → three.js −X, y → +Z, height → Y (a proper rotation; heading 0 = three's default −Z forward, heading h = three yaw −h).
- **Draw distance in the original.** Ground objects are only drawn while the camera is below 40 cells, and only within ±16 object cells (= ±32 height cells) of it (`Draw_Land.c`, `scan_poly_map_2`). The demo shows more (since M1.5 the fog fades into the sky by ~212 cells, `SF.ATMOS.FOG_FAR` 1700 units).

## Altitude and space

- On planet maps the ship has a soft ceiling: above z = `100 << 24` the nose is pushed down every frame, hard clamp at `124 << 24` (`Ship_Control.c` ~460). You cannot fly out to space from a planet in this version (the Acorn original allowed it).
- Space missions use the `SPACE_GRAPHICS` set: no gravity, no terrain collision, ATA missiles also act as ATG (ATA locks ground objects there, and ATG then only locks cars, `Plot_Graphic.s:1849-1871`; see 05).

## Graphics sets / planets

`which_graphics_set`: `EARTH_LAND_BASED (0)`, `EARTH_SEA_BASED (1)`, `CHEMICAL (2)`, `THORG (3)`, `SPACE (4)`, `DEATH_STAR (5)`. That last name stands only in the code: the texts a player reads call the world Darkworld, and so do we.
Each set has its own object-id enum (`EL_*` Earth land, `ES_*` Earth sea, `CM_*` chemical, …) and its own `check/explode` functions in `Graphics_Set.c`.
The set is not chosen by the map folder. A mission loads `Graphics/<planettype>` (and the `.info`, cels, palette of the same name), where `planettype` is a field of the mission file (`SF_Access.c:63-76`); `Setup_Tables.c` then reads the set from word 3 of that file (`which_graphics_set = graphics_data[3]`, :150). Big-endian word 3 of `SF_Resources/Graphics/<PLANET>`: EARTH 0, **ICE 0**, EARTH2 1 (sea set), CHEMICAL 2, WARRIOR 3, SPACE 4, DEATH 5, **PLASTIC 5**. The ICE file is a byte-identical copy of EARTH, and PLASTIC of DEATH.

Planet type per map folder in the shipped missions (`docs/missions.md`): ACADEMY1/2 → Earth; **EARTH1, EARTH2, EARTH3 and SEA → Earth2**, so every one of those maps is played with the sea set (`ES_*`), not the land set; ICE → Ice (land set); PLASTIC → Plastic (Darkworld set); DEATH1 → Death; CHEM1 → Chemical; WARRIOR1/2 → Warrior; BLANK/SPACE → Space; BASIC → Warrior (E_17E_17, M_12M_12), Ice (E_18E_18) or Chemical (E_26E_26). The demo does the same since 2026-12-20 (T-026): `tools/export_maps.py` gives each map the `planettype` of the first mission that flies it (`graphics`; the folder's old set stays as `folderGraphics`), and the oracles pick the set the same way (`graphics_for` in `tools/destr_sim.py`). Every map's missions agree on one planet type. So 13 maps changed object set (8 EARTH1, 2 EARTH3 → Earth sea; BASIC E_17E_17, M_12M_12 → Warrior, E_26E_26 → Chemical) and BASIC E_18E_18 changed file only (ICE, the land set's copy).

Object directions read off `P_MAP` neighbours on the Earth maps (the models carry no yaw): `EL_LINK1` and `EL_PIPE1` run along map x (all 303 LINK1 neighbours are in x), `EL_LINK2` and `EL_PIPE2` along map y. Links connect the towers (`EL_L_TOWER2`, `EL_TOWER1`, `EL_TOWER3`) like fence segments. The four `EL_B_PIPE*` pieces are the ends of pipe runs, not bends: `B_PIPE1_1` is fed from −x, `B_PIPE1_2` from +x, `B_PIPE2_1` from −y, `B_PIPE2_2` from +y. `Graphics_Set.h` notes that `EL_B_OFFICE` is a long shape in x (hence `EL_DESTROYED_LONG`).

Data folders: `Graphics/` (3D models per planet: CHEMICAL, DEATH, EARTH, EARTH2, ICE, PLASTIC, SPACE, WARRIOR), `Info/*.info` (per-planet explosion/burn sprite data, `planet_data`), `Sky/` (sky gradients), `Cels/` (the planets' ground sheets `<Planet>.4/.16/.32`, plus HUD/menu images), `Palettes/` (32 colours per planet for the far cels).

Object names of every set (`ES_*`, `CM_*`, `TH_*`, `SP_*`, `DS_*`) are in `SF.SET_NAMES` (`demo/js/sf_models_sets.js`, checked against `Graphics_Set.h` by `tests/art_test.js`); the HUD names objects with them. Many ids of the other sets have exactly the boxes of an Earth land object (guns, SAM sites, links, rubble, several towers) and reuse its model (`SF.SET_MODEL`).

Map folders: ACADEMY1, ACADEMY2, BASIC, BLANK, CHEM1, DEATH1, EARTH1, EARTH2, EARTH3, ICE, PLASTIC, SEA, SPACE, WARRIOR1, WARRIOR2 (38 map variants with height data).

## Earth land object ids (`EL_*`, planet types Earth and Ice: the ACADEMY and ICE maps, BASIC E_18E_18)

| id | name | id | name | id | name |
|---|---|---|---|---|---|
| 1 | GUN1 | 14 | MEGATOWER | 27 | X_PIPE |
| 2 | GUN2 | 15 | FACTORY1 | 28 | B_PIPE1_1 |
| 3 | SUB | 16 | FACTORY2 | 29 | B_PIPE1_2 |
| 4 | SAM_BASE1 | 17 | L_TOWER2 | 30 | PIPE1 |
| 5 | SAM_BASE2 | 18 | TOWER1 | 31 | B_PIPE2_1 |
| 6 | SAM_BASE3 | 19 | TOWER3 | 32 | B_PIPE2_2 |
| 7 | HANGER | 20 | LINK1 | 33 | PIPE2 |
| 8 | TALL_HANG | 21 | LINK2 | 34 | TALL_TREE |
| 9 | ARCH_TOWER | 22 | DOME | 35 | DESTROYED_MEDIUM |
| 10 | B_OFFICE | 23 | TREE | 36 | DESTROYED_LONG |
| 11 | PYRAMID | 24 | DOME_S | 37 | DESTROYED_BIG |
| 12 | MEGATOWER2 | 25 | BIG_TREE | 38 | DESTROYED_SMALL |
| 13 | T_OFFICE | 26 | RADAR_BASE | | |

Sea set (`ES_*`, planet type Earth2: the EARTH1/2/3 and SEA maps) adds carrier, oil rig, lighthouse, pier, control tower, space walls etc. — see `Graphics_Set.h`.

## Missions

62 missions: 15 each in Training / Easy / Medium / Hard + 2 demo. Each mission file (`mission_data`) holds start position, timers, difficulty, ship performance setups (slot 0 is the player's special setup; the megaship overwrites it with `player_megaperformance` from `Star3000.c`, `SF_Bonus.c:355-356`), up to 128 tagged ground objects, 8 flight paths, 32 scripted ships, planet type, title, map location/variation. Full list: `docs/missions.md`.

**Mission start.** The player's ship is added at `(x_startpos, y_startpos, z_startpos) << 24` (bytes, so whole cells; z counts up from the floor level) with heading `x_startrotation << 17` (`war_addmissionships`, `SF_War.c:135-141`). `add_ship` masks the heading to 20 bits (`Ship_Control.c:1652`), so only the low 3 bits of `x_startrotation` count: steps of 45°. Before the mission loop the game runs one `update_frame(0)` (no keys, no `status_updatestatus`, `Star3000.c:589-591`); each loop frame is then `update_frame` followed by `status_updatestatus` (:642-643).

## Wingmen and map screen (3DO additions)

The 3DO version adds a 3D tactical map screen (`SF_Map.c`) and wingmen you can order into formations or onto targets (`SF_War.c`, `Ship_Command.c`): `docs/08-missions-ships-docking.md`,
`docs/dev/specs/wingmen_orders.md`.

**The original has no names for places.** Its map (`map_show`, `map_drawtargets`, `map_statustext`) shows icons, a title and a status line for a ship, no grid and no letters, and none of the 62 mission
files speaks of a sector. Our fields (rows A to H with map y, columns 1 to 8 with x, 32 × 32 cells each, `SF.UI.sectorOf`) are invented and stay (T-005, 2026-12-23).
