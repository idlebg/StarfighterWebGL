# 06 — Source map (where things live)

Read the merged copy in `source/final_code/` (LF line endings, final versions). The full git repo with history is `source/3do-star-fighter/` (tags `initial_commit` = raw archive incl. executables/object files, which `tools/arm_referee.py` runs to check our oracles, `initial_text_conversion`; `master` = Mac→Unix text conversion). Language: C (ARM C for 3DO) + ARM assembly (`.s`) for the hot paths. Big-endian data files.

## Game logic (C)

| File | Lines | What's in it |
|---|---|---|
| `Star3000.c` | 1391 | Main loop (one `update_frame(0)` before it, ~591), HUD drawing (weapon icon, crystal rack ~838, timer) |
| `Update_Frame.c` | 719 | Per-frame update, player input → controls/throttle, dispatch by object class |
| `Ship_Control.c` | 1773 | Flight model, thrusters, terrain bounce, docking (`update_docking` ~27, the branch in `ship_control` ~216), `big_ship_control` (~1132), the fire block (~486–666: lasers, missiles, multi-missile, mines, mega bomb, beam, ECM), parachutes, satellites, cars, big ships, `add_ship`; hands AI ships to `small_ship_command_update` |
| `Ship_Command.c` | 295 | `small_ship_command_update` (taxi, take-off, climb, big-ship launch, then `new_fighter_control`), `small_ship_damaged`, `small_fighter_damage_wobble` |
| `test_prog.c` | 1053 | Enemy fighter AI: `new_fighter_control` (attack steering, firing), `new_flight_path_control`, `new_formation_control` |
| `SF_War.c` | 1200 | Wingmen/formation orders, war logic; player start and the mission's ships (`war_addmissionships` ~104), per-frame orders and shield regeneration (`war_updatemissionships` ~274), flight paths (~558), friendly fire and the mutiny (`war_update_attacked_friend` ~663), big ships' fire rolls (`war_update_multipleattackrequests` ~921), `ship_setmultipletargets` (~973). See `docs/08` |
| `Weapons.c` | 727 | Add and control functions for missiles (ATG, ATA and SAM all fly `air_to_air_control`), `add_sam`, mega bomb, mine, wing pods. Multi-missile and ECM live in `Ship_Control.c`'s fire block |
| `Laser_Control.c` | 521 | Laser flight, hits → `static_explode` or `dent_ground`, `aim_laser` (ground guns, big ships, satellites, cars), beam laser, `small_fighter_lasers` |
| `Collision_Update.c` | 441 | Dead pass, hit resolution: lasers vs ships, missile hits (`missile_collision`), crystal & parachute pickup, ship-ship |
| `Explosion.c` | 2156 | `static_explode`, chain queue, explosion particles, **`dent_ground`/`undent_ground`**, crystal drops |
| `Graphics_Set.c` | 1846 | Per-planet object recipes (explode style, rubble, neighbours), hidden destroy-order bonus |
| `Bonus_Control.c` | 333 | Crystal objects, crystal fountain, hidden collision-box crystals |
| `SF_Bonus.c` | 500 | **Crystal rack + recipe table**, awards, megaship, downgrades |
| `SF_Status.c` | 457 | Game status counters, fast crystals, megaship timer, random parachute; STATUS_ZOOMIN, mission completed / waiting to dock (~141–212), `status_groundhit` (~272) and the mission tag effects `status_awardmissionbonus` (~316). See `docs/08` |
| `SF_Control.c` | 1029 | Game state (crash, lives, cameras, game over) |
| `Bit_Control.c` | 283 | Debris chunks (bounce, dig, knock objects) |
| `Smoke_Control.c` | 421 | Smoke/fire particles |
| `Setup_Tables.c` | 687 | Table setup: object hit counters, hangar capacities, fire rates |
| `Ground_Control.c` | 189 | Ground guns, SAMs, hangars launching ships (`ground_update`) |
| `Draw_Land.c` | 663 | Draw lists for the landscape, objects and ships (sets `can_see`), the lock-on decision (~611–645) |
| `SF_Map.c` | 1256 | 3D tactical map screen |
| `SF_Menu.c` | 2597 | Menus, pilot entry, **cheat codes** (~2513) |
| `SF_Access.c` | 343 | File loading (maps, graphics, sky) |
| `SF_Message.c` | 553 | On-screen message system, score/extra life |
| `SF_NVRam.c` | 218 | Save games |
| `SF_Sound.c`, `Sound_Control.c`, `SF_Music.c` | | Audio |

## Assembly (`.s`)

| File | What |
|---|---|
| `Plot_Land.s` | Terrain renderer (3230 lines) |
| `Plot_Graphic.s` | 3D object renderer; also the ATA/ATG lock scan (`plot_ship_graphic`, `plot_static_from_grid`) and the target outline (`draw_collision_boxes`) |
| `SF_ARMCell.s` | 3DO cel engine helpers |
| `SF_ARMBurn.s` | Burn-mark sprite animation on the ground map |
| `SF_ARMLink.s` | Linked-list pools (`armlink_*`) used for ships/lasers/smoke |
| `Collision.s` | `check_collision` against ground/objects; `find_height` / `find_ground_height` = ground sampler (see 07, quirk 6) |
| `Maths_Stuff.s` | `rotate_coords_x/y/z`, `rotate_node_from_c` (roll → pitch → heading, y flipped), `find_rotation` (atan2(−a, b) via the Tangent table), `target_finder` — ported in `demo/js/sf_fixed.js` |
| `Draw_Frame.c` | camera placement: CAMERA_NORMAL chase (~65–160), CAMERA_INTERNAL cockpit (~363), engine zoom |
| `SF_Resources/Data/Cosine`, `Tangent` | 2048 × int32 cosine (4096 = 1; `sine_table = &cosine_table[768]`), 1025 × int32 atan — exported by `tools/export_tables.py` |
| `SF_ARMUtils.s` | `arm_random` (seeds 1023,1023; `s1 ^= ror(s2, s2&31); s2 += s1; return s1^s2`), `arm_randomvalue(n)` (returns 0..n inclusive, built from bits 15..0) — ported in `demo/js/sf_core.js` |
| `Laser_Plot.s`, `Smoke_Plot.s`, `SF_ARMSky.s`, `SF_ARMAnim.s` | rendering of lasers, smoke, sky, animations |

## Headers worth reading first

`Graphics_Set.h` (object ids, explosion/crystal macros), `Ship_Struct.h` (ship classes, damage states, weapon ids), `SF_Mission.h` (mission file struct), `Graphic_Struct.h` (3D model record layout), `Laser_Control.h`, `Weapons.h`.

## Data (`source/3do-star-fighter/SF_Resources/`)

`Missions/` (mission files + Maps), `Graphics/` (per planet: object tables + 3D models, **decoded in M2.5**, see below), `Info/` (`planet_data`, 24 bytes: explosion sprite refs, height-check and space flags, `comet_rate` — ICE 800, PLASTIC 200, WARRIOR 128, others 0), `Sky/`, `Cels/`, `Palettes/`, `Samples/`, `Music/`, `Video/`, `Voices/`, `Text/` (all English UI/mission text).

### `Graphics/<PLANET>` (decoded by `tools/export_graphics.py` → `demo/data/graphics_<FILE>.js`, tested by `tests/gfxdata_test.js`)

Big-endian 32-bit words. Header: word 0 = byte offset of the static object table, 1 = ships table, 2 = explosion bits table, 3 = graphics set id (0 Earth land, 1 Earth sea, 2 chemical, 3 Thorg, 4 space, 5 Death Star, called Darkworld in the game's own texts). Tables are arrays of 64-byte `graphics_details` (`Graphic_Struct.h`): 64 statics, 128 ships, 16 bits (`Setup_Tables.c` relocation loops). Every `*_adr` field is a byte offset from the start of **its own table** (0 = none); `extra_data` → `section_groups` (7 offsets, same base). Lists: explosion `{counter, type, free}` + 9-word nodes `{x,y,z, x2,y2,z2, colour1, colour2, bonus}`; collision `{counter, free, free2}` + 28-byte boxes `{ref, colour, group, nowt (bytes), x,y,z, x2,y2,z2}` relative to the object centre in map axes; laser / missile / smoke / thruster `{counter}` + `{x, y, z}`; sections `{counter}` + `{type, x,y,z, x2,y2,z2, xv,yv,zv}`; `ship_data` = one `{type, x, y, z}`. Every `counter` = entries − 1 (−1 = empty). ICE is a byte copy of EARTH, PLASTIC of DEATH. The model geometry at `graphic_adr` (plot style in byte 32, `Plot_Graphic.s`) is not decoded: the models of this project are its own.
