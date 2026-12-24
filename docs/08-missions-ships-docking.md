# 08 — Missions, mission ships, big ships and docking

How the original runs a mission from start to end, read from `source/final_code/` for phase 2 (2026-12-20). The demo's
port is `demo/js/sf_mission.js`; what is not ported yet is marked **(not ported)**.

## 1. The mission file

`SF_Resources/Missions/<T|E|M|H|D>/MISS_n` is the raw `mission_data` struct (`SF_Mission.h`, 4,924 bytes, big-endian),
loaded straight into the global `mission`. Besides the fields `docs/missions.md` and `tools/export_missions.py` list
(start, flags, timers, difficulty, performances, ground list, titles) it holds:

| Offset | Field | Use |
|---|---|---|
| 1356 | `flightpath_count`, then `flight_paths[8]` (260 bytes each: `flight_points` + 64 × `{x_pos, y_pos, z_pos, command}`) | routes in cells; `command` > 0 = bombs to drop from that point on |
| 3440 | `special_ships`, then `ship_special[32]` (`ship_sdb`, 44 bytes) | the mission's scripted ships |

`ship_sdb` (the "special data block"): `control_mode` (0 attack, 1 flight path, 2 formation), `side` (0 enemy,
1 friend), `killstatus` (0 none, 1 must die, 2 must survive, 3 must survive its flight, 4 must not finish its flight),
`flightpath_point`, `command_override` (big ships: 0 normal, 1 rotate z, 2 rotate x, 3 static, 4 static until fired
on), `fire_instruction` (0 respond, 1 ignore, 2 keep the flight path), `distance_check`, `pilot_name`, `start_direction`
(1/8 turns), `bomb_todrop` / `bomb_timer`, `ship_type` (class << 4 | instance), `init_ref` (the flight path, or the ship
to attack / follow; 255 = the player), `x/y/z_start` (cells), `target_counter`, and `x/y/z_offset` (formation offsets).

Ship classes (`Ship_Struct.h`, `type >> 4`): 0 the player, 1 small ship, 2 big ship (`MOTHER_SHIP` = 33), 3 bonus
crystal, 4 parachute, 5 satellite, 6 weapon, 7 vehicle. `add_ship` forces every friendly small ship to instance 3 and
gives an enemy of instance 3 a random 0–2 (two draws).

Performance blocks (`mission.performances[10]`): 0 the player's special setup (`special_setup`), 1–4 small ships by
instance, 5 + instance for big ships (the mothership is instance 1: block 6; the header's comment calls block 7 the
mothership's, the code gives it to instance 2), 8 satellites, 9 vehicles. For computer ships `weapons[0]` is the laser power and `weapons[12]` the number of fighters a
big ship may launch; `laser_rate`, `missile_rate`, `launch_rate` are per-frame odds.

## 2. Mission start (`control_startmission`, `war_addmissionships`, `setup_tables`)

1. `arm_randominit`, messages reset, the mission flags and counters cleared (`flag_allshipdead`, `flag_defendland`,
   `flag_waitingtodock`, `friendly_fire`, `enemy_aircount`, `enemy_groundcount`, `hits_taken`).
2. `war_addmissionships`: the ships list is rebuilt; the player first (at `x/y/z_startpos`, `x_startrotation << 17`),
   then every `ship_special` in file order. Per ship: `killstatus` 1 or 4 counts into `flag_allshipdead`, 3 into
   `flag_defendland`; big ships and satellites get multiple targeting, big ships are forced to "keep the flight path";
   the performance block is picked by class; `add_ship` (each draws `aim_counter = arm_random() & 7`). With
   `starting_docked` the mothership becomes `status.docked`. A second pass sets each ship up by its control mode:
   attack (`war_settoattack`), formation (with the player or another ship), flight path (`ship_settoflightpoint`).
3. `status_register(STATUS_ZOOMIN, 256, 8)`; `flag_allgrounddead` = the number of `GROUND_DESTROY` and
   `GROUND_HIDDENDESTROY` entries of the ground list.
4. **"Just docking"**: if nothing has to be destroyed or defended, `flag_waitingtodock = 1` at once. T/1 "Rookies Start
   Here" is such a mission: it is completed by docking, whatever else the player does.
5. `setup_tables`: ground fire rates, the lists, and the docking details: `docked = { 0, 0, 0, DOCKING_OUT }`, or with
   `starting_docked` `{ 1, status.docked, 0, DOCKING_FIXED }`.

## 3. Status (`SF_Status.c status_updatestatus`, after every frame)

In this order: `display_lives`, dead cameras, the status counter, the pickup counter, the **chain timer**, the clocks,
fast crystals, on the 32-frame clock the **mission timer** then the megaship timer, the random parachute, then the
switch on the game status:

| Status | What happens |
|---|---|
| `STATUS_ZOOMIN` | camera 0: `y_rot = -(count << 10)`, `zoom = 1100 + (count << 6)`: it starts 16 times as far, straight above, and comes in behind the ship; after 33 frames `STATUS_CONTINUE` (32), lives shown for 32 frames. The defence timer does not run yet |
| `STATUS_CONTINUE` | defence timer; **waiting to dock and docked** → "DOCKING SUCCESSFUL", "MISSION COMPLETED", `STATUS_MISSIONCOMPLETEDWAIT` (64); **all three flags 0 and not yet waiting** → "MISSION COMPLETED", then either "RETURN TO MOTHERSHIP" + `flag_waitingtodock = 1` (`dock_to_finish`) or `STATUS_MISSIONCOMPLETEDWAIT` (64); while docked the mothership's side is set back to friend |
| `STATUS_MISSIONCOMPLETEDWAIT` | counter out → `STATUS_MISSIONCOMPLETED` (the main loop leaves for the debrief) |
| `STATUS_CRASHED` | a new ship 2 cells above the crash point (ported in M5) |
| `STATUS_GAMEOVERWAIT` | counter out → `STATUS_GAMEOVER` |

`status_register` refuses any change away from `MISSIONCOMPLETEDWAIT` except to `MISSIONCOMPLETED`, and away from
`GAMEOVERWAIT` except to `GAMEOVER`. `control_gameover` ("YOU HAVE FAILED YOUR MISSION", `STATUS_GAMEOVERWAIT` 64) does
nothing once the mission is completed.

### Ground tags (`status_groundhit` → `status_awardmissionbonus`)

`explode_static_graphic` calls `status_groundhit(x << 1, y << 1)`. Every entry of the ground list at that position
becomes `GROUND_NULL` and its tag runs (`var` = the entry's fourth byte):

| Tag | Effect |
|---|---|
| 0 `DESTROY` | "MISSION TARGET DESTROYED", `flag_allgrounddead -= 1` |
| 12 `HIDDENDESTROY` | "SECRET MISSION TARGET DESTROYED", `flag_allgrounddead -= 1` |
| 1–4 `SWEAPONBONUS1..4` | mega bombs / beam lasers / multi-missiles / mines `+= var` |
| 5 `ADDTODEFENCETIME` | `var` 255: defences active now; else `defence_timer += var * 10` ("ENEMY DEFENCES DOWN") |
| 6 `BLOWUPPREVIOUS` | `chain_next` = the entry before it, `chain_timer = var << 1`: that entry's object gets `static_explode(256)` when the timer runs out (chains of timed explosions) |
| 8 `SETSHIPSHIELD` | every ship of type `var`: shields 256. **No `break`**: it falls into the next case and toggles the mission timer with the same value (kept) |
| 10 `TOGGLETIMER` | mission timer: 0 → `var`, else → 0 |
| 9 `RANDOMAWARD` | `(gridx + gridy) >> 1` odd: a weapon from an 8-entry table by its low 3 bits (laser +1, ATG +5, ATA +5, mega bomb +5, beam +25, multi-missile +5, mines +5, ECM +5); even: the crystal fountain on that cell |
| 11 `FEDNETHIT` | `hits_allowed > 0`: one less; else "STRATEGIC COMMAND OVERRUN", `STATUS_GAMEOVERWAIT` (32) |
| 13 `OBJECTJAMSCANNER` | frees a bust scanner (`scanner_bust`: the map shows no targets) |

Tags 1–5, 8 and 10 also run for ships (`check_type` 1) **(ship awards: not ported, nothing calls them yet)**.

The mission timer counts once per 32 frames (1.28 s); at 0: "YOU HAVE RUN OUT OF TIME", `control_gameover`.

## 4. The war (`SF_War.c war_updatemissionships`, first thing in `collision_update`)

Walks the ships list. A ship with a data block that is alive: `last_fire_request = fire_request`, `fire_request`
cleared, then for mission ships `war_updatemissionship`, for multiple-target ships
`war_update_multipleattackrequests`, and friends regenerate 1 shield when `(clock2 & 3) == 3`. The player regenerates
on `(clock2 & 7) == 7`, **docked on `(clock2 & 1) == 1`**; `hits_taken` does not count while docked.

- `war_updatemissionship`: if the ship was hit by a ship this frame (`who_hit_me > 16384`) and does not ignore fire:
  `war_update_attacked_friend` or `_enemy`; then the update of its control mode.
- **Friendly fire** (`war_update_attacked_friend`): the player's hit counts `status.friendly_fire`; from the 16th on,
  a 1-in-4 roll makes the ship an **enemy** ("REQUEST TERMINATION OF LEADER") and tries to send it against the
  player; otherwise "WARNING ! FRIENDLY FIRE !". Hit by an enemy: the mothership reports "UNDER ATTACK" /
  "SHIELDS LOW" (≤ 64), anyone "MAYDAY" (≤ 32), and a ship outside the player's formation attacks the firer.
- `war_settoattack` never changes a ship that is on a flight path with "keep the flight path": a mothership that
  turned enemy stays on her route, but now picks the player as a target and no longer lets him dock.
- **Flight path** (`war_updateship_flightpath`): bombs (`bomb_todrop`, one every 16 frames → `WEAPON_MEGA_BOMB`), then
  the point is taken when the ship is within 4 quarter cells of it on x, y and (not for vehicles) z; at the end of
  the path: kill status 4 → "ENEMY VESSEL HAS LANDED" + game over, 3 → "FRIENDLY VESSEL HAS LANDED" and
  `flag_defendland -= 1`; then the path starts again.
- **Multiple targets** (`war_update_multipleattackrequests`): every 24 frames `ship_setmultipletargets` (local range,
  40 cells per axis) picks up to three targets of the other side; with a target one roll (`& 4095`) against
  `laser_rate`, `missile_rate` and, for enemies, `launch_rate`. `ship_setmultipletargets` never updates its distance
  table, so the result is the last three qualifiers in list order (quirk, kept).
- Attack mode, formation mode, the distance check and the wingmen's places behind the player are ported
  (`demo/js/sf_mission.js`, `demo/js/sf_fighters.js`; oracle `tools/fighter_sim.py`). The player's orders to the wingmen are not.

## 5. Big ships (`Ship_Control.c big_ship_control`)

`command_override` 0: `target_finder` to the goto point, the heading and pitch differences clamped to ±64 × 1024,
added (>> 2) to the rates of turn, which lose 1/16 a frame; `x_rot += x_control >> 6`, the roll is
`-x_control >> 2` "just for effect"; **speed is fixed at 640** (0.156 cells a frame); no ground collision. Overrides
1 / 2 spin the ship in place, 3 holds it. While drawn (`can_see`) the thruster points smoke (`BIG_THRUSTER_SMOKE`) and
below 128 shields the smoke points too. Weapons, when the fire delay is 0 and there is a target:

- lasers: every gun point fires `aim_laser` at the **nearest of the three targets** (the third is compared with the
  running distance but does not update it), power `ground_laser_type + gun index` capped at 6, delay 2;
- missiles: an `add_sam` from every launch point at the first target, delay 4;
- a mega bomb when the flight path asked for one;
- `WEAPON_LAUNCH_SHIP`: an enemy big ship launches a fighter from its `ship_data` point with the take-off climb
  command **(not ported: no fighters)**.

Collision size of a big ship or vehicle: `1 << 26` (4 cells on every axis) for the sweep; the real test is

### `big_ship_collision_check` (`Collision.s`)

The small ship's position relative to the big one, rotated by `oppo_rotate_node_from_c` (x rot, `1 << 20 − y rot`,
z rot), is tested with `check_collision_boxes` against the big ship's collision boxes. The result is 0 or the hit
box's first byte + 1: **1 = hull, 2 = the docking bay** (box type 1). Lasers, missiles and the player's ship all use
it (`collision_update`, `missile_collision`, `small_ship_collision`).

The box frame is the model frame turned half round: box (x, y) = model (−x, −y). Fire points, thrusters and the
docking spot are model-frame points (`rotate_node_from_c`). For the mothership (record 33 of every planet's graphics
file, 9.2 × 6 × 2.5 cells): two engine pods at x ±2..3, a tunnel x ±0.5, z 0..0.5 from 2 cells ahead of the centre to
2.68 behind it, closed at the front, **open to the rear**, with floor, walls and roof as hull boxes; a dorsal fin;
a nose boom. So the bay is entered from behind, between the engines.

A big ship that dies (`explode_ship`): each of the 5 box groups flies off as a section on a 1-in-2 roll and is left
out of the debris; one pass of bits at velocity 16; its score; `control_registerdeath`: a ship that had to survive →
"MOTHERSHIP DESTROYED" / "DEFENCE TARGET DESTROYED" and `control_gameover`; one that had to die →
`flag_allshipdead -= 1`.

## 6. Docking (`Ship_Control.c update_docking`, `Collision_Update.c small_ship_collision`)

`docked = { docked_this_frame, ship, counter, status }`.

1. `small_ship_collision` (at the top of the player's `ship_control`, for the pair the sweep found last frame): with
   a big ship, `big_ship_collision_check`. Result 2 and the ship is not an enemy → `docked_this_frame = 1`,
   `docked.ship` = it. Any hit **reverses the player's speed**; damage (`|speed| >> 4` to both, a 1-in-4 downgrade
   roll) only when the big ship is an enemy or the player is neither docking nor in the bay this frame.
2. `ship_control`: while `docked_this_frame` or `docked.status != DOCKING_OUT`, `update_docking` runs **instead of**
   the flight model, and the fire request is cleared. `update_frame` clears `docked_this_frame` after the ships pass.
3. `update_docking`:
   - `DOCKING_OUT` → `DOCKING_ENTER`, counter 16 (this frame the ship does not move).
   - `DOCKING_ENTER`: `status.docked` = the mothership; position and the three rotations are pulled to the docking
     spot (1/8 cell ahead of and above the mothership's centre) by `(16 − counter) / 16` of the difference a frame,
     the old velocity fades by 1/16; after 16 frames `DOCKING_FIXED`.
   - `DOCKING_FIXED`: position, velocity, rotation and speed are the mothership's. **The fire button** →
     `DOCKING_EXIT`.
   - `DOCKING_EXIT`: 17 frames along the mothership's heading with `speed -= 8`, then `DOCKING_OUT`.
   - The mothership gone or dead → `DOCKING_OUT`.
4. **How the launch works.** In the bay the collision reverses the speed every frame, so during `DOCKING_EXIT` the
   fighter flies backwards on every other frame (speed −648 against the mothership's +640): it backs out through the
   rear of the tunnel at 0.31 cells per two frames, is out after the 17 frames, and the minimum-speed rule of
   `ship_control` turns the negative speed round within a dozen frames.
5. Because the player's `ship_control` runs before the ships pass, a docked fighter sits where the mothership was
   **before** this frame's move (one frame behind her).
6. While docking or docked: lasers do not hit the player (`collision_update`), a missile that reaches him just dies
   (`missile_collision`), shields regenerate four times as fast, hits are not counted.
7. Camera (`Draw_Frame.c`): with the player in the bay and the camera type normal or internal, the view is the
   "internal docking bay view": 7/8 cell ahead of and 5/16 above the mothership's centre (inside the tunnel, in front
   of the fighter), at least 1 cell over the ground, aimed at the player's ship with `target_finder`. The cockpit
   graphics are not drawn while docked (`Star3000.c`).

## 7. The first two missions

| | T/1 Rookies Start Here | T/2 Aerial Strike Training |
|---|---|---|
| Map, sky | Academy1 BlnkBlnk, Earth | Academy1 BlnkBlnk, Earth2 |
| Start | (230, 18, 4), heading 4/8 | the same |
| Difficulty | 0: no ground fire | 48: light ground fire |
| Ground list | 4 × `RANDOMAWARD` (ECM +5, the crystal fountain, mega bombs +5 twice) | 3 × `DESTROY` at (224, 128), (228, 136), (220, 138); 2 × `RANDOMAWARD` |
| Ships | the mothership on a 13-point loop at 20 cells (must survive); 3 friendly vehicles on a road loop; 2 friendly fighters in formation with her | the mothership on a 13-point loop that starts low next to the player |
| End | dock (`dock_to_finish`, and "just docking" from the start) | the third target (`dock_to_finish` 0) |

These two were the first missions that the page played. What every other one holds, and which ones are open:
`docs/missions.md` → *What each mission needs*.

## 8. The eleven missions in space

T/8, E/2, E/12, M/2, M/5, M/6, M/11, M/12, H/8, H/10 and H/12 have the planet type `Space`; the demo battle D/1 too.

**What is different there** (`planet_info.space_mission`): no ground and no gravity, so nothing slows a climb and a mega bomb flies straight on
(`Ship_Control.c` 279, 409, 461; `Weapons.c` 351). The empty map gets its rocks from the setup, one in every eighth free cell, about 2,000, all at
heights 0 to 7 (`Setup_Tables.c` 590-617): above 10 cells and below 0 the way is free. Guns and missile sites stand on platforms at heights 0, 4
and 8, only in E/12 (31) and M/2 (256). There are no hangars and no buildings: what is launched comes from stations and cruisers. The world wraps in
the height as well, at 128 and at -128. A big ship of type 34 is a space station here (a "lab" when it is ours and must live) and a cruiser on a planet.

| Mission | To do | Must live | Begins | Ends |
|---|---|---|---|---|
| T/8 The Space Station | the station and 8 satellites | the mothership | in flight, 2 wingmen | in the bay |
| E/2 Outpost | 10 fighters | 3 labs | in flight, 5 wingmen | with the last target |
| E/12 Enemy Attack Platform | 2 stations and 4 satellites | | in the bay, 2 wingmen | with the last target |
| M/2 Tractor Beam Matrix | 8 satellites | 6 pilots and the mothership | in the bay, in a lent ship | in the bay |
| M/5 Lost in Space | nothing: find the mothership, 145 cells away and below the rocks | the mothership | in flight, alone, scanner dead | in the bay |
| M/6 Misinformation | a station, 6 cruisers, 3 marked fighters | | in flight, 4 friends, no mothership | with the last target |
| M/11 Trouble Brewing | 2 cruisers | the mothership | in the bay, 5 wingmen | in the bay |
| M/12 Trial and Error | 25 fighters | | in flight, 7 wingmen, in a lent ship | with the last target |
| H/8 Lab Attack | 18 fighters | 3 labs | in flight, 5 wingmen | with the last target |
| H/10 Military Central | 3 stations, 6 cruisers, 9 satellites, 3 marked fighters | | in flight, 4 friends, no mothership | with the last target |
| H/12 Cloak and Dagger | 6 cruisers and 15 fighters, nine of the 21 cloaked | 4 motherships | in the bay, 7 wingmen | in the bay of any of the four |

A cloaked ship is not drawn and cannot be locked, except in the frame in which it is hit (`Draw_Land.c` 158-167); the scanner shows it all the same.

**How often they are won**, out of 12 flights (and how long a flight takes) of the test's pilot (`tests/pilot.js`: a person's hands on the page's own controls, somebody who has
played for an hour; the bare ship, three lives; `node tools/aid_metrics.js`), 2026-12-23. *Step 1, step 2*: the help the page offers after failing
twice (MODERN only; in CLASSIC the columns say what it would be worth). Counted again with the game of that morning; the three columns on
the right are some hours older. Twelve flights are few: H/8 in MODERN was at 51 of 100 when it was flown 400 times.

| Mission | MODERN | step 1 | step 2 | CLASSIC | step 1 | step 2 | CLASSIC, ship of level 2 | 4 | 6 |
|---|---|---|---|---|---|---|---|---|---|
| T/8 | 12 (127 s) | 12 (124 s) | 12 (70 s) | 6 (212 s) | 7 (207 s) | 12 (86 s) | 10 (245 s) | 12 (168 s) | 12 (162 s) |
| E/2 | 11 (22 s) | 12 (27 s) | 12 (28 s) | 10 (28 s) | 12 (29 s) | 12 (30 s) | 11 (27 s) | 12 (28 s) | 11 (29 s) |
| E/12 | 12 (136 s) | 12 (104 s) | 12 (71 s) | 0 (50 s) | 2 (95 s) | 11 (109 s) | 0 (104 s) | 9 (159 s) | 11 (169 s) |
| M/2 | 12 (45 s) | 12 (45 s) | 12 (46 s) | 12 (44 s) | 12 (44 s) | 12 (47 s) | lent ship |  |  |
| M/5 | 12 (39 s) | 12 (32 s) | 12 (33 s) | 11 (34 s) | 12 (34 s) | 12 (37 s) | 12 (45 s) | 12 (54 s) | 12 (30 s) |
| M/6 | 12 (178 s) | 12 (174 s) | 12 (101 s) | 0 (63 s) | 0 (190 s) | 12 (197 s) | 0 (211 s) | 11 (283 s) | 12 (213 s) |
| M/11 | 12 (98 s) | 12 (110 s) | 12 (76 s) | 11 (139 s) | 12 (143 s) | 12 (102 s) | 12 (134 s) | 12 (89 s) | 12 (82 s) |
| M/12 | 12 (138 s) | 12 (138 s) | 12 (123 s) | 12 (87 s) | 12 (93 s) | 12 (107 s) | lent ship |  |  |
| H/8 | 5 (26 s) | 12 (44 s) | 12 (35 s) | 0 (23 s) | 12 (53 s) | 12 (45 s) | 1 (27 s) | 0 (26 s) | 1 (24 s) |
| H/10 | 12 (370 s) | 12 (449 s) | 12 (189 s) | 0 (68 s) | 0 (153 s) | 7 (373 s) | 0 (205 s) | 7 (690 s) | 12 (592 s) |
| H/12 | 12 (361 s) | 12 (383 s) | 12 (230 s) | 0 (70 s) | 0 (143 s) | 5 (211 s) | 0 (115 s) | 1 (235 s) | 7 (260 s) |
| all | 124 of 132 | 132 | 132 | 62 of 132 | 81 | 119 | 46 of 108 | 76 | 90 |

**H/8 and what decides it.** Eighteen fighters are at three labs of 2,400 shields after five seconds, and one lab falls after 15 to 25 seconds. With the
wingmen of 1995 nothing the player does changes that: hands off 2 to 15 of 100 flights are won, with a ship of level 7 15. Two fifths of what a lab loses are
fighters that fly into it, and in every fifth flight a lab turned against the player, because fifteen of his shots had hit friends. Two things of MODERN
make it a fair fight: WINGMEN CHOOSE WELL sends the five wingmen first at whoever hunts a ship that must live, and with WINGMEN TAKE CARE a burst that hits a
friend counts as one mistake, and one is forgotten every ten seconds (`fireCounts` in `sf_mission.js`). Of 100 flights are won (400 each): hands off 46,
with the bare ship 51, with a ship of level 4 58; no order to the wingmen changes that for certain. In CLASSIC and ORIGINAL 1995 it is as hard as it was: with every option off and a ship of level 7 the pilot
wins 56 of 66 flights in the eleven, and in H/8 none of six.

**The ship.** In MODERN every one of the eleven is won with the bare ship, also by a pilot who flies for the first time (`--skill=0`: 121 of 132). With the full
damage of CLASSIC five of them ask for a better one, and the briefing says so (`SF.hangar.FULL`).
