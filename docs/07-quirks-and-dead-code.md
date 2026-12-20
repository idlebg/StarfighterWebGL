# 07 — Quirks, bugs and dead code

Things found while reading the final build. Keep the bugs in a faithful port (toggle-able), enable the dead features as "director's cut" options.

## Bugs / quirks

1. **4-crystal recipe leftover** (`SF_Bonus.c`, `bonus_addpickup`). After a 4-crystal recipe the first crystal of that recipe remains in slot 3, so repeating a 4-recipe needs only 3 crystals. Verified with `tools/rack_sim.py`.
2. **Refused awards still eat crystals.** The rack is shifted before the award function runs; if it returns 0 (laser at 7, stat at limit, 4 pods) you lose the crystals for nothing.
3. **Downgrade table off by one** (`bonus_downgrade_ship`). `arm_randomvalue(10)` picks 0..10; case 7 uses `damage_variables[7][0] = 0` = the *laser* level but prints "Shields damaged"; case 8 lowers shields but prints "Engine damaged"; case 9 engine → "Control damaged"; case 10 control → "ECM damaged". ECM ammo is never downgraded. Laser level (case 0) can be reduced to 0 by a rating-3 downgrade.
4. **Pickup sound spam.** In the matcher loop the "no match" branch plays the pickup sample once per recipe checked (up to 21 times in a frame) — harmless on the 3DO mixer.
5. **Fast crystals can trigger traps.** They go through the normal matcher, so a fast-crystal burst can give you shield/engine/control damage.

6. **Ground sampler counts the cross term twice** (`Collision.s`, `find_height`, used via `find_ground_height` by ship/crystal/debris/camera collisions). With corner heights a (x,y), b (x+1,y), c (x+1,y+1), d (x,y+1) — each taken as `max(0, h-17)` — and cell fractions u, v, it adds the y-interpolated left/right edge deltas *and* the x-interpolated top/bottom edge deltas: `h = a + (b-a)u + (d-a)v + 2(a-b+c-d)uv` instead of bilinear `... + (a-b+c-d)uv`. Exact on corners and on planar cells, but over/undershoots inside twisted cells and is **not continuous across cell edges** (e.g. a=b=d=0, c=8 gives 4 in the cell centre, not 2, and almost 16 just before the raised corner). Ported as-is in `World.findHeight` (`demo/js/sf_world.js`); the rendered mesh uses true triangles (`World.meshHeight`).
7. **Three roundings for "which object cell".** Object (ox,oy) is drawn/exploded at height vertex (2·ox, 2·oy) (`static_explode`, `Draw_Land.c`); `check_collision` rounds `(x + half an object cell) >> 25`, so the cell spans height cells 2·ox−1 … 2·ox+1; `dent_ground` uses `cx >> 1`, so it spans 2·ox … 2·ox+1. Ports should keep each caller's own rule.
8. **Hill-bounce bit is never cleared "at half value"** (`Ship_Command.c`, `small_ship_damaged`). The test `(damage_counter >> 1) == (COUNTER >> 1)` is only true at the very start of a state (counter 30/31 for SLIGHT), but the counter has already been decremented by then. So the rebound bit (sluggish nose/direction coupling) stays for the whole damage period: 29 frames for a slight scrape, up to ~90 for very bad.
9. **"Head down" test can't be true** (`small_ship_damaged`, DAMAGE_VERY_BAD): `if (y_dir < 256*1024 && y_dir > 3*256*1024)` — always the else branch, `y_dir -= 128·rand(1024)`, unmasked.
10. **Unmasked `y_rot` after damage wobble** (`small_fighter_damage_wobble`: `y_rot += how_bad·(rand(1024) − 512)`). Near level flight it can go slightly negative for one frame, and `rotate_coords_y` then indexes up to 4 words *before* `cosine_table`. The demo wraps the index instead.
11. **Trig table edge values** (`SF_Resources/Data/Cosine`): `cos[0] = 4095` but `cos[1024] = 4096`. `rotate_node_from_c` rotates roll by `1024 − roll`, so zero roll hits the exact 4096 entry while zero pitch/heading truncate (a forward vector of 1024 comes out as 1022).
12. **Laser survival roll compares the wrong thing** (`Collision_Update.c` ~147): `ship->damage <= DAMAGE_MEDIUM_COUNTER` compares the damage *state* (0–4, +256 with the hill-bounce bit) with 50, so it only blocks the 1/4 "survive at 10 shields" roll while the hill-bounce bit is set, not when "already badly damaged". The same comparison guards the missile survival roll (`missile_collision`, `Collision_Update.c:312`).

### Found while porting M2–M4 (all kept in the port)

13. **Laser collision at the tail** (`laser_update`): the segment is tested at `x_pos`, its rear end, not its head. The segment is 1.5 cells for ship lasers and 3 cells for `aim_laser` shots (ground guns, big ships, satellites, cars: `LASER_TYPE_GUN_BASE`, `Laser_Control.c:186-213`); the beam laser's 2-cell segments are tested at each segment's start, the end nearer the player (`Laser_Control.c:372-386`).
14. **Debris grid steps x by the z step** (`explode_static_from_collision_box`, `explode_ship_from_collision_box`: `x_pos_exp += z_vel`), so bits are laid out wrongly along x for boxes whose x and z sizes differ.
15. **Crystals start at the node's first point** (`(x + x) >> 1` instead of `(x + x2) >> 1`).
16. **Section corner 5 explodes twice** (`explosion_section_control`): `static_explode(…, 256)` is called twice for the (x1, y1, z2) corner, so it also flattens the rubble the first call left. Static sections only: ship sections (`ship_explosion_section_control`, `Explosion.c:1458-1556`) test each corner once, and only corner 1 zeroes the section's shields (the others take 50 off each).
17. **Object at cell (0, 0) is invisible to collisions**: `check_static_object_collision` returns the grid ref, and 0 means "nothing" — the hills test is skipped too.
18. **Collision pointers overwrite neighbours at load** (`setup_tables`); on the shipped maps no object is lost to this.
19. **Clouds have an empty collision box** (all zero), so nothing ever hits one; `static_explode` on a cloud still queues linked neighbours.
20. **`MEDIUM_MUSHROOM_CLOUD` has no case in `add_smoke`**: its counter is uninitialised (whatever is on the stack) and it never emits mushroom smoke.
21. **Score fix-up only on the first load of a planet type** (`cache_planet` in `SF_Access.c`): later missions on the same planet keep the scores rolled then.
22. **Stat awards during the megaship cut its shields**: `bonus_performance` / `bonus_downgrade_ship` clamp the ship's shields to `player_performance.shields << 5` even while it flies on the mega block (224).
23. **Smoke draws come before the slot**: `add_smoke` draws its lifetime/colour even when the 127-slot list is full and it then reuses the lowest-counter smoke — which can cut a mushroom cloud short and change the rng stream.
24. **`arm_randomvalue(n)` is not uniform** (bits built greedily from bit 15): parachutes give #17 (20 fast crystals) and #18 (megaship) a quarter of the time each.

### Found while porting M5

Ground fire (`ground_update`):

25. **Every ground site draws every frame** (`Ground_Control.c:70, 97, 122`): each gun, SAM and hangar cell in the window draws one `arm_random` per frame before its other tests (gun parity, cooldowns, hangar capacity), even when it cannot fire, e.g. on difficulty-0 missions. A gun then fires only when `(ref & 1) == laser_counter`, which toggles every frame (`Update_Frame.c:282`): each gun can fire on every other frame, by the parity of its x.
26. **Ground cooldowns are never reset** (`Ground_Control.c:30-31, 59-60`): `missile_counter` (one SAM per 8 frames) and `hangar_counter` (one launch per 64 frames) are function statics shared by the whole map, and `laser_counter` is a global; no new life or mission resets them. The two cooldowns only count down while `ground_update` runs (player alive, below 40 cells, defence timer out, `Update_Frame.c:539-542`). The first SAM site or hangar in scan order that passes its roll wins; the later ones still draw.
27. **Ground sites fire from below the floor** (`FIND_OBJECT_POSITION`, `Ground_Control.c:14-18`: the `z_pos < 0` clamp is commented out): a site on a cell below 17 (a sub or carrier on the sea) adds its fire or launch point to `(h − 17) << 21` instead of 0, up to 2.125 cells lower (height 0), so a low point starts under the sea surface.
28. **Gun power** (`Ground_Control.c:91`): `ground_lasertype + (laser points − 1) + (id − 1)`, so two-point sites shoot one power higher, and a result of 7 is stored as 8 by `add_laser` (`Laser_Control.c:178`). The shipped missions and maps give 0–8. Power 0 digs nothing, but `dent_ground` still makes its burn draw, its object test and its collapse checks. Big ships also use `ground_lasertype` (+ laser point), capped at 6 (`Ship_Control.c:1405-1407`).
29. **Ground fire still wrecks objects** (`Laser_Control.c:64, 73`; `Explosion.c:725-726`): a gun's laser never damages an object it hits, but one that hits the ground calls `dent_ground`, which blows up (`static_explode(…, 255)`) any object on that object cell above floor level, the gun itself included. SAMs hit objects for 64 (`Weapons.c:225`).
30. **Side effects without a slot** (`Ground_Control.c:93, 115-118, 126, 180-183`): a gun plays its laser sound even when `add_laser` found no free laser; a SAM site sets the 8-frame cooldown and shows the warning even when `add_sam` got no slot; a launch takes one from the hangar's capacity, sets the 64-frame cooldown and shows the "enemy fighter launched" warning even when `add_ship` returned NULL or the site's `ship_data` type is neither runway nor south launch.
31. **Hangar capacity lives in the next cell's hit counter** (`Setup_Tables.c:559-561`, `Ground_Control.c:122-126`): at load every cell with poly value 7 or 8, whatever the graphics set, writes `mission.hangar_capacity` into `collision_map` of the cell to its right (x + 1), and each launch decrements that byte.
32. **The first mission frame has no status update** (`Star3000.c:589-591`): before the mission loop the game runs one `update_frame(0)` without `status_updatestatus`. The defence timer only counts down in STATUS_CONTINUE (`SF_Status.c:161-164`).

Weapons and pods:

33. **The "nearest three" targets are the last three** (`ship_setmultipletargets`, `SF_War.c:973-1080`): the distances it compares against are never stored (`target_distances` keep the 40-cell start value), so each qualifying ship is inserted as target 1 and pushes the others down. Multi-missiles and mines get the last three opponents in list order inside the 40-cell box, not the nearest. The call also overwrites the player's lock (`target`, NULL without opponents, :1071).
34. **Missiles and mines chase dead targets** (`Weapons.c:132, 433`): `target` is a plain pointer that nothing clears when the target dies. `armlink_deleteitem` only relinks the slot and clears its status (`SF_ARMLink.s:422-476`), so the missile flies on to the dead ship's last position, and to whatever the slot holds once it is reused (the free list is LIFO).
35. **Pods ram without `abs`** (`wing_pod_control`, `Weapons.c:649-665`): a pod that hits an object does `static_explode(object, pod.speed >> 2)` and loses `pod.speed >> 2` shields. `pod.speed` is the owner's speed (:603), which stays negative for a few frames after a bounce (`Ship_Control.c:445`); then the object's hit counter goes up (stored as a byte, so it can wrap, `Explosion.c:51`) and the pod gains shields. (The skip test compares the grid ref with the owner's `who_owns_me`, :649, which is harmless.)
36. **Pods push whenever `thrust_control ≠ 0`** (`Weapons.c:633-643`): each pod adds +16 to its owner's speed and draws one smoke per frame. `thrust_control` is also non-zero during the throttle decay after the key is released (`Update_Frame.c:306-308`), from the damage wobble's random thrust (`Ship_Command.c:268`) and while docking (it is set at `Update_Frame.c:523`, before `ship_control` returns early, `Ship_Control.c:217-224`). Each pod copies the owner's speed before adding (:603), so later pods carry the earlier pods' +16.
37. **The megaship keeps the pods, and dying on it leaves a ghost** (`SF_Bonus.c:338-396`): `bonus_megasetup_start` only counts the pods and its four `add_wing_pod` calls fill the free slots; `bonus_megasetup_cancel` deletes every pod without an explosion, re-adds the saved count and sets the shields to the normal maximum. On a death during the megaship the cancel runs inside `control_registerdeath` (`SF_Control.c:335-339`) after the player was suspended from the ships list (:246-247), so the dead ship gets shields again. From the next frame `update_frame` treats it as alive (input, `ground_update`, `ship_control`, `Update_Frame.c:284, 539-559`): it flies, fires and can dig, but it is not drawn, cannot be hit and picks nothing up, and the re-added pods fly round it, until the STATUS_CRASHED respawn releases it (`SF_Status.c:217-253`). A fast-crystal burst that completes Dark, Dark, Dark, Red while the player is dead does the same (`bonus_megasetup_start` sets 224 shields, `SF_Bonus.c:369`).
38. **A megaship death can cut the dead pass short** (`Collision_Update.c:52-77`): the cancel (37) runs inside `collision_update`'s dead pass, which has already saved the player's list successor. If that was a pod it is freed (status 0) and the pass ends, so the remaining dead entries explode a frame later, unless a re-added pod reused the slot (LIFO), in which case the pass goes on from that pod's new list position.

Lock-on:

39. **The cockpit view freezes the player's `can_see`** (`Draw_Land.c:150`, `Draw_Frame.c:363-386`): `draw_land` skips the ship being viewed, which is the player in the cockpit view, so the player's `can_see` keeps its last outside-view value (TRUE), and `fighter_thrusters`, with its rng draws, keeps running under thrust (`Ship_Control.c:477`).
40. **ATG locks cars and fires an ATA at them; ATA never locks cars** (`plot_ship_graphic`, `Plot_Graphic.s:1325-1354`): with ATG selected only cars enter the ship lock path, and a ship target launches `add_air_to_air` (`Ship_Control.c:551-558`); ATA skips cars. The beam laser sets both selection flags (`Update_Frame.c:471-488`), so it locks cars, other ships and ground objects.
41. **ATG locks anything on the ground** (`plot_static_from_grid`, `Plot_Graphic.s:1871-1900`): every id that `scan_poly_map_2` returns (1–247, `Maths_Stuff.s:892-976`) is a candidate, so clouds, trees, links, rubble and the crystal fountain can be locked. Ids 60 and up (cloud, fountain) get no target outline (`i_am_a_object = 0`, :1926-1929, 3248-3252).
42. **Grid ref 0 defeats the lock too** (same cause as 17): the object in cell (0, 0) can be the ATG or beam target, but a target of 0 is NULL, so the ATG does not fire (`Ship_Control.c:508-511`) and the beam aims ahead of the player (`Laser_Control.c:294, 313-315`).
43. **Stale `ship_to_plot`** (`Plot_Graphic.s:268-271, 1325-1414`): a far ship drawn as a sprite (`plot_this_distant_ship`) does not update `ship_to_plot` or the stored plot position, so its lock test re-tests the last ship drawn as a model at the last stored position. A ship outside the cone can be locked this way.
44. **Switching to a missile wastes the first shot** (`control_selectweapon` sets the fire delay to 2, `SF_Control.c:590-600`; `Draw_Land.c:611-647`): the lock decision in `draw_land` uses the candidates collected while the previous frame was plotted, under that frame's weapon flags. After switching from a weapon without lock-on to ATA or ATG, the first frame the delay allows still has no target, so that attempt fails silently.
45. **No opponent, no multi-missile or mine; no lock, no click** (`Ship_Control.c:498-526`): MULTI and MINE requests are dropped, without ammo or sound, when `ship_setmultipletargets` finds no alive opponent ship within 40 cells; ATA and ATG requests without a lock are dropped the same way. Only an empty ammo count plays the click.

Enemy fighters and collisions:

46. **Operator precedence slips** (`==` and `!=` bind tighter than `&`): `if (arm_random()&3 == 0)` in `new_fighter_control` (`test_prog.c:113`) is `arm_random() & 0`: one draw, and the short "mega steering" burst never happens. `if (arm_random () & 3 != 3)` in `war_update_defend_leader` (`SF_War.c:839`) is likewise never true: that "not 1 in 4" refusal never happens, but the draw is made.
47. **The fighters' lead aim overflows** (`new_fighter_control`, `test_prog.c:188-195`): the lead is `((dist >> 12) * target.vel) >> 14`, multiplied before the shift. The 32-bit product wraps as soon as distance (cells) × target speed (cells/frame) exceeds 1/32, i.e. almost always against a moving target.
48. **Fighters open fire at 37 cells** (`new_fighter_control`, `test_prog.c:435, 573`): against a target that is not a big ship `dist` is cut by 5 cells before the 32-cell fire limit (big ships: 6 cells before a 48-cell limit).
49. **Ship–ship contacts are applied twice** (`small_ship_collision`, `Collision_Update.c:345-439`): armcol stores the pair in both ships' `what_hit_me` (`SF_ARMLink.s:831-832`) and each ship's own `ship_control` runs the test (`Ship_Control.c:214`; only the player and small fighters run it, so a contact with a big ship, car or satellite counts once), each time taking `|speed >> 4|` of the running ship off both ships' shields and, with the player involved, rolling the 1/4 downgrade. The second test sees the first ship's already-moved position, so it can miss.
50. **A laser kill takes effect a frame late** (`collision_update`, `Collision_Update.c:52-77` before 96-174): the dead pass runs before the laser hits are applied, so a ship killed by a laser flies, steers and fires through the next frame's update and explodes in that frame's dead pass. For the player, `update_frame`'s dead branch (wreck movement, debris) runs once before `explode_ship` (`Update_Frame.c:557-600`).
51. **`shiplaunchtype_air` is never used** (`Setup_Tables.c:88` stores it in `air_ship_type`, nothing reads it): big ships always launch type 3 with `mission.performances[4]` (`Ship_Control.c:1561-1568`), and `add_ship` turns an enemy type 3 into `(rand & 1) + (rand & 1)`, i.e. types 0, 1, 2 at 1 : 2 : 1 (`Ship_Control.c:1625-1638`).

## Dead / disabled code

1. **Hidden destroy-order jackpot** (`check_bonus_earth_land_graphics`, `check_bonus_earth_sea_graphics`, plus chemical/thorg/space variants). Destroy, in order, gun → SAM base 3 → office block → tower office (sea: sub → SAM boat → control tower → lighthouse) to get 4 parachute awards + a crystal fountain. In the final build the tracker macro is only called from `EL_GUN1`, `EL_ARCH_TOWER` and the three tree types; `SAM_BASE3`, `B_OFFICE` and `T_OFFICE` never call it, and the sea macro is never used — so it can't complete.
2. **Per-object crystal chance** (`STATIC_CRYSTAL_CHANCE_*` in `Graphics_Set.h`, `add_crystal_from_static` in `Bonus_Control.c`). The macros are commented out; crystals come from flagged model nodes instead. The unused table:

   | Chance | Probability | Crystals | Colours |
   |---|---|---|---|
   | very poor | 1/8 | 1 | red/green |
   | poor | 1/8 | 1 | first 4 |
   | average | 1/4 | 1 | first 5 (triangular) |
   | good | 1/4 | 2 | any |
   | very good | 1/2 | 4 | mixed |
   | very very good | always | 5 | any |

3. **`undent_ground`** — terrain raising with the same slope rule, never called.
4. **Debug ship cycling** in `Update_Frame.c` (~190–225): a debug path that turns the player into any object class (crystals, parachute, satellite…).

## Cheats (pilot names)

`SF_Menu.c` (~2468–2530) compares the pilot name you enter against strings 138–147 of `SF_Resources/Text/English/Menu`:

| Pilot name | Effect (from code comments) |
|---|---|
| ROGER THE CAT | Pyramid move |
| DANIEL DEFOE | Megaship |
| WAG | Select level |
| PIZZA | 99 lives |
| DEMO | Straight into demo |
| VIDEO SLUG | Play all videos |
| FLOOD | Load deletes NVRAM files |
| SHOW ME | Show all bonuses on the map |
| CREDITS | Display credits |
| COFFEE N PICKLE | Was the default-name cheat activator |
