# Space: what the original does, and what our game needed for it

Research of 2026-12-22, before space was built; everything here is in the game since then. C files are in `source/final_code/`, data files in `source/3do-star-fighter/SF_Resources/`.
**Read from the code and the data, nothing was run**; what is only a conclusion says so. When this file and the code disagree, the code is right.

## 1. The twelve

"12 space missions" are **11 playable missions and the space battle D/1**. Counted from `demo/data/missions.js`. E = enemy, F = friend, `16` to `19` fighters, `32` cruiser,
`33` mothership, `34` station, `80` satellite. "Must die / live" are the kill flags.

| Id | Title | Ships | Must die / live | Start and end | Special |
|---|---|---|---|---|---|
| T/8 | The Space Station | E 1×34 (launches 6), 8×80 · F 2 wingmen, mothership | 9 / mothership | ends with docking | the easiest: build this one first |
| E/2 | Outpost | E 4×16, 6×17, on the stations · F mothership, 3×34, 5 wingmen | 10 / 3 stations | no docking | |
| E/12 | Enemy Attack Platform | E 2×34 (launch 3 each), 4×80 · F 2 wingmen, mothership | 6 / – | starts docked | 31 guns and SAMs on the map |
| M/2 | Tractor Beam Matrix | E 8×80 · F 6×18 on a path, mothership at z 50 | 8 / 6 fighters + mothership | starts docked, ends with docking | 256 guns; lent ship |
| M/5 | Lost in Space | E 4×16, 11×17 · F mothership | 0 / mothership | docking counts from the start | scanner jammed without a jammer; mothership at z −43 to −23 |
| M/6 | Misinformation | E 3×16, 5×17, 6×32 (2 "in formation"), 1×34, 8×80 · F 4 fighters | 10 / – | no docking | no mothership |
| M/11 | Trouble Brewing | E 2×32, behind each 1×17 + 5×16 · F mothership, 5 wingmen | 2 / mothership | starts docked, ends with docking | |
| M/12 | Trial and Error | E 5×16, 20×17, all after the player · F 7 wingmen | 25 / – | no docking | lent ship, no mothership |
| H/8 | Lab Attack | as E/2 with 8×16 + 10×17 | 18 / 3 stations | no docking | |
| H/10 | Military Central | as M/6 with 3×34 (launch 4 each), 9×80 | 21 / – | no docking | no mothership |
| H/12 | Cloak and Dagger | E 6×32 cloaked (launch 3 each), 12×16, 3×17 cloaked · F 4 motherships, 7 wingmen (3 cloaked) | 21 / 4 motherships | starts docked, ends with docking | the only mission with cloaks |
| D/1 | MARGE WAS HERE | E 1×32, 10×16 · F 3×34, 6×17 | none | 240 s | a demo battle like D/2; dead fighters return at z 50 to 65 (SF_Control.c:229-238) |

There are no labs, platforms, tractor beams or walls as objects. The "platform" of E/12 is 31 guns and SAMs with 2 stations, the "matrix" of M/2 is 256 heavy guns with 8
satellites, the "labs" and the "outpost" are friendly stations of type 34.

## 2. Rules that change in space

Two flags: `which_graphics_set == SPACE_GRAPHICS` (4) and `planet_info.space_mission`.

| Area | In space | Where |
|---|---|---|
| Loading | only P_MAP: no heights, no ground tiles, no sky | SF_Access.c:58, 81-125 |
| Player | no gravity on the speed, no ground hit, no ceiling; objects still collide | Ship_Control.c:279, 409, 461; 413-456 |
| Collision | never returns ground; objects are not tested above z 32 (on any map) | Collision.s:115-117, 84 |
| Fighters | no hill avoidance | test_prog.c:127 |
| Dead player, bits, sections | no gravity, friction stays | Update_Frame.c:572 · Bit_Control.c:50 · Explosion.c:1055, 1371 |
| Smoke, crystals | no ground test; crystals do not rise and are not clamped | Smoke_Control.c:58, 365 · Bonus_Control.c:53 |
| Mega bomb | flies straight | Weapons.c:351 |
| Lock | ATA locks objects, ATG does not; an ATA fired at an object flies as an ATG | Plot_Graphic.s:1849-1863 · Draw_Land.c:619-637 · Ship_Control.c:574 |
| Camera | no ground clamp | Draw_Frame.c:298, 338 |
| Picture | no land, no sky: stars, and the two planets stay | Draw_Frame.c:405 · Draw_Land.c:428, 517, 593-596 · Plot_Land.s:1233-1272 |
| Stars | 128 in a wrapping box moved by the camera's speed; 7 random draws each (900 instead of 516) | Plot_Graphic.s:362-437 · Setup_Tables.c:652-657 |
| Setup | no clouds; **rocks in 1 of 8 empty cells**, a quarter of them the complex kind, z 0 to 7; guns L / M / H at z 0 / 4 / 8 | Setup_Tables.c:566, 590-617, 620-633 |
| Explosions of objects | all small, no chain to the neighbours | Graphics_Set.c:1378-1503 |
| Hidden combos, random parachute | off (the parachute's roll is still drawn) | Graphics_Set.c:1514 · SF_Status.c:123 |
| Map screen | a plain dark plate | SF_Map.c:210 |
| Pace | 4 VBL a frame instead of 3, no burn marks | Star3000.c:893-904, 1336-1344 · SF_Screenutils.c:14-15, 106-110 |

Not branched: ground guns (they shoot only at the player, Ground_Control.c:69-119), docking, the wrap in x and y. The comet rate is 0 in the data.

## 3. Maps and objects

`SF_Resources/Missions/Maps/`, only `P_MAP` exists there. **None is exported**: `tools/export_maps.py` skips a folder without `H_MAP` and does not know `BLANK`.

| Map | Objects | Used by |
|---|---|---|
| BLANK/BLNKBLNK | none | T/8 E/2 M/5 M/6 M/11 M/12 H/8 H/10 H/12 |
| BLANK/M_04BLNK | 31: 7 GUNL, 6 GUNM, 9 GUNH, 9 SAMH | E/12 |
| BLANK/H_09BLNK | 256 GUNH, every 8th object cell | M/2 |
| SPACE/BLANK | none | D/1 |

About 2,048 rocks on an empty map come from the setup alone.

| Ids | Name | Boxes (cells) | Hits, score |
|---|---|---|---|
| 1 to 3 | SPACE_GUNL / M / H | 2 × 2 × 1 | 75, 325 |
| 4 to 6 | SPACE_SAML / M / H (4 and 5 are on no map) | 2 × 2 × 1 | 75, 325 |
| 7, 8 | FREE, FREE2 (on no map) | none | 100, 225 |
| 9 to 16 | AST_2_H0 to H7, the simple rock: two boxes, four directions, then the same again | 2 × 2 × 1 (11 and 15: 1 × 2 × 2) | 44, 75 |
| 17 to 24 | AST_1_H0 to H7, the complex rock: one box, four directions, then the same again | about 2 × 1.5 × 0.95 | 50, 125 |

**Models that are missing: all of these objects** (`SF.SET_MODEL` in `sf_models_sets.js` has no SPACE; `sf_objects.js` falls back to plain boxes). Ships of the set all find a design,
in cells wide × long × high: 16 0.50×0.37×0.06 and 17 0.50×0.50×0.12 (**both the WASP, they look alike**), 18 1.19×1.00×0.19 and 19 1.18×1.25×0.19 (MANTA), 32
5.01×4.49×1.76 (CROSSBOW), 33 5.99×9.14×2.75 (the mothership), 34 8.89×8.85×10.67 without engines (CITADEL), 80 the satellite. Friendly 16 to 18 all become 19 (Ship_Control.c:1626-1631).

## 4. Our code

**Has a branch for space already:** `sf_fighters.js` 219, 389, 403, 430, 443 · `sf_combat.js` 271 · `sf_weapons.js` 453 · `sf_crystals.js` 403 · `sf_destruction.js` 161, 267, 612 ·
`sf_lockon.js` 87, 156, 235, 252 · `sf_camera.js` 62, 97-115 (the simulation's camera) · `sf_battle.js` 126 · `sf_main.js` 884, 1741, 1814 · the sound bed `amb.space`
(`sf_audio_director.js` 14) · the oracles: `tools/flight_sim.py` 292-333, places in `combat_sim.py`, `destr_sim.py`, `fighter_sim.py`.

**Simulation, needs one:** `sf_player.js` 193 gravity, 276 ground hit, 317 ceiling · `sf_world.js` the constructor needs H_MAP; `checkCollision`, `checkSegment` · `sf_destruction.js` 160 rocks
and gun heights, 172 star draws, 461 bits, 529 sections · `sf_crystals.js` 159-161 · `sf_lockon.js` 115 knows no cloak (cloaks count only in battles, `sf_battle.js` 184) · the gates:
`sf_mission.js` 68-80, `READY` in `sf_briefs.js`, `tools/export_missions.py` 107, `tests/mission_test.js` 81-85, `tests/missions_play_test.js` 28.

**Picture, needs one:** `sf_main.js` `setMap`, `missionCamera`, `pullUpProbe`, the ground effects · `sf_gfx.js` and `sf_world.js` 24: SPACE borrows Darkworld's ground and sky today · `sf_matgen.js`
274, `sf_terrain.js` 77-81 (water), `sf_scatter.js` · `sf_camera.js` · `sf_visor.js` 71 (a negative height reads 0), 96 (CEILING) · `sf_cockpit.js` 103 · `sf_minimap.js` 24-49 · `sf_ui.js` 374 ·
ground clamps in `sf_calm_cam.js`, `sf_observer.js`, `sf_freecam.js`, `sf_fighter_view.js` 82, `sf_hangar.js` 94, `sf_fx.js` 227 and 286 · `sf_audio_director.js` 187, 353 take a height under 17 for sea, so
an invented height map must be 17, not 0 · `sf_frontend.js` 61 "Jammed until the transmitter is destroyed" is not true for M/5.

## 5. Traps

- **Big ships never hold a formation in the original.** `Update_Frame.c:652-654` sends every big ship to `big_ship_control`, which steers to `goto_x/y/z` at a fixed speed of 640; only a flight path
  writes these (SF_War.c:906). So the two "formation" cruisers of M/6 and H/10 (ships 17 and 18, leader 15) should fly to (0, 0, 0) and circle there. T-014 and the head of `sf_mission.js` say otherwise and are
  wrong. Let `tools/arm_referee.py` run M/6 before anything is built on it.
- **No oracle** for the rocks (`tools/destr_sim.py` 736 raises NotImplementedError) nor for the mission rules (T-039).
- **The ships list:** 63 places. H/12 starts with 33 and launches up to 18 more: 12 are left for missiles, pods, crystals and wreck parts. H/10 reaches 43.
- **The beam laser** turns a negative height into a positive one (Laser_Control.c:375): wrong below z 0. Our port was not checked for it.
- **Height:** without a ceiling the original's z wraps at ±128 cells, ours is a number without a wrap. M/5 needs negative heights.
- **M/2:** six friends who must live fly through random rocks at z 0 to 13 and do not avoid them.
- **H/12:** the original docks at the last type 33 of the file (SF_War.c:230), our `mother()` returns the first alive. Cloaked means: not drawn and not lockable unless hit (Draw_Land.c:160-167).
- **Many rocks:** the original draws objects only within ±16 object cells and |camera z| < 40 (Draw_Land.c:97-102); ours draws everything within the haze.

Not known: whether the rocks are the same every time (the random seed at the start), what the original's rocks look like, whether any test flies in space, what 2,048 rocks cost per frame.
