# 05 — Flight model, weapons and damage

Sources: `Ship_Control.c` (`ship_control` ~200–480, fire block ~486–666, `check_shippy_collision` ~671), `Update_Frame.c` (player input → controls), `Weapons.c`, `Laser_Control.c`, `Ground_Control.c`, `Collision_Update.c`, `SF_War.c` (shield regeneration, multi-targets), `SF_Bonus.c` (downgrades).

All numbers are per game frame, in original fixed-point units. The 3DO waits for three pictures of the television between two frames, four in space (`SF_Screenutils.c`): 20 frames a second at most, 15 in space, and fewer when much goes on. Our page takes a fixed 25 a second.

## Player stats (`performance_data`)

A **new game** starts from `player_resetperformance` (`Star3000.c`, copied in `SF_Control.c` `control_startgame`): engine **0**, control **0**, shields **2** (64 energy), laser level **2**, ATG 10, ATA 10, ECM 3, nothing else. Crystals raise engine/control/shields to 7 (a trap can't take them below 1, but they start at 0). The demo uses this block since M4.

| Stat | Range | Effect |
|---|---|---|
| engine | 0..7 (starts at 0) | thrust |
| control | 0..7 (starts at 0) | turn rate |
| shields | 1..7 | max shield energy = level × 32 |
| weapons[] | counts | laser level 0..7, ATG, ATA, mega bomb, beam laser, multi-missile, mines, ECM, wing pods |

## Flight model (`ship_control`)

```
turn_scale = max(320, 1024 - speed/4)                 # faster = slower turning
ctrl_eff   = (stick + stick*control/8) * turn_scale >> 11   # control 7 = +87.5% turn rate

speed -= speed/128 + speed*(|x|+|y|+|z| stick)/65536  # drag + extra drag while turning
speed -= sin(pitch) >> 8            # planets only: climbing slows, diving speeds up
if speed < 256: speed = min(256, speed - speed/8 + 64)  # can't stop: settles to 256
if thrust: speed += (20 + 4*engine) * throttle / 1024   # throttle 0..1024
```

Orientation: the stick rotates the nose (pitch/yaw via a target vector), roll is coupled — horizontal stick adds roll (`x_control << 6`), and roll feeds back into heading (`x_rot -= sin(roll)*cos(pitch) >> 12`), i.e. **bank-to-turn**. When the heading flips over the top/bottom, roll is corrected by `Δheading * sin(pitch)`. Laser and missile hits **set** a random roll jolt, `z_roller = 32·((rand & 2047) − 1024)` (laser) or `64·(…)` (missile) (`Collision_Update.c:125, 295`); it decays by 1/4 per frame (`Ship_Control.c:347`). Only `small_fighter_damage_wobble` adds to it.

Ceiling: above z = 100 cells the nose is pushed down (`y_rot -= 8192`/frame), hard clamp 124 (planets only).

Player throttle is `players_thrust_control` 0..1024 (`Update_Frame.c` ~300/400). Reviews describe it as effectively fixed on the joypad with a boost button, and variable on a CH Pro analogue stick.

### Exact details (ported in `demo/js/sf_player.js`, M1; checked every frame against `tools/flight_sim.py`)

- **Units.** Speed 4096 = 1 height cell per frame; velocities `x_vel = -(sin(x_dir)·cos(y_dir) >> 12)·speed` in `1 << 24`-per-cell units. Terminal speed with full thrust and no steering: `speed/128 = 20 + 4·engine` → 3072 (engine 1) … 6144 (engine 7), i.e. 0.75–1.5 cells a frame.
- **Joypad ramp** (`Update_Frame.c` ~296–383, digital pad). Thrust key: `+256` a frame up to 1024, released: `t -= t/4 + 128`. Each direction key: `±64` plus `±x/4` (or `-x/2` when pushing against the current value, which recentres faster); then everything auto-centres by `x/8` and clamps to ±1024. **ControlRight lowers `x_control`** (right = negative) and **ControlUp lowers `y_control` = nose down** (unless FLIGHT_FLIP). The pad never sets `z_control` (rudder): only the pro stick path could; the demo adds Q/E as an invented rudder.
- **Steering node.** Each frame `rotate_node_from_c((z_ctl<<10, 1<<22, y_ctl<<10), ship rot)` → `target_finder` gives the new heading/pitch. Both work on coarse integers (coords `>> 12`, then `>> 14` in `target_finder`), so the aim vector is only ~256 long: headings snap within ~0.8° and stick values under ~16 do nothing.
- **Orientation conventions.** Ship-local x = left, y = forward, z = up. Positive roll lowers the left wing; positive heading change is a right turn (heading 90° flies to −x).
- **Direction lag.** The travel direction (`x_dir`, `y_dir`) moves half the way to the nose each frame (1/64 while the hill-bounce bit is set, when the nose also drifts 1/16 back towards the direction).
- **Ground sampler.** `find_ground_height` (`Collision.s`) — see quirk 6 in 07.
- **Chase camera** (`Draw_Frame.c`, CAMERA_NORMAL, zoom 1100): offset `(y_ctl·sin(roll) >> 1, -((zoom·ship_size >> 10) + engine_zoom) << 12, (zoom·ship_size >> 12)·cos(cam pitch) + y_ctl·cos(roll) >> 3)` with `ship_size = (1<<22 + clip_size) >> 12`, rotated by the camera heading/pitch. Camera heading = ship heading, rate-limited to 32..64 (of 1024) a frame ("captain flipper"); pitch follows the ship; roll is only `sin(ship roll)·4096 >> 19` = at most 32/1024 (11°). `engine_zoom += thrust >> 6; -= engine_zoom/16` pulls the camera back under thrust.
- **Cockpit camera** (CAMERA_INTERNAL): `rotate_node((0, 0, 1<<20))` above the ship centre, full ship orientation including roll.

## Collisions

- **Terrain** (`check_shippy_collision`): the ship is put back `1 << 18` (1/64 cell) above `find_ground_height`. The slope is measured half a cell ahead along the nose (`find_rotation(-Δh, 1 << 13)`), and the travel pitch is **reflected** off it: `y_dir = 2·slope − y_dir`. Damage = `|(4096 − cos(reflection))·speed| >> 14`, i.e. `(1 − cos Δ)·speed/4`: a shallow scrape costs a few points, but a level, head-on hit into a 63° slope at speed ~2400 does ~1000 — **a steep hill hit at speed kills** (there is no survival roll for terrain, rams or ship collisions; only laser and missile hits have one, see *Damage to the player*). Damage > 16 → 1/4 chance of a stat downgrade; the ground is dented by `1 + damage>>6`; damage state `1 + damage>>7` (slight/medium/bad/very bad, 30/50/70/90 frames) with the hill-bounce bit; nose swings 1/4 towards the new direction; speed −1/8. `check_collision`'s own hill test never fires for the player because the ship is already lifted.
- **Objects** (`check_collision`): damage `|speed >> 3|` to both the ship's shields and the object's hit counter (or a dig of that depth); speed reverses (bounce). For the player, damage > 16 → 1/4 chance of `downgrade((damage − 16) >> 4)` (`Ship_Control.c:415-441`).
- **Docking:** flying into a friendly big ship's bay docks you (`update_docking`); some missions require docking to finish.

## Weapons

| Weapon | Notes | Ground dig |
|---|---|---|
| Laser | 1–3 beams by laser level (below), each of power 2–6; travels as a segment; hits object → damage, hits ground → dig | = power of the beam |
| Beam laser | 32 linked laser segments of 2 cells (64 cells), reserved at load as type 7 (`Setup_Tables.c:122-137`; not the `add_laser` 7 → 8 bump) and laid out again every frame from the player's position and heading, bending towards the lock (a ground target's aim point or a ship's position), else towards 64 frames of the player's velocity ahead (`update_beam_lasers`, `Laser_Control.c:267-399`). 1 ammo per frame. Hits are tested at the 32 segment start points: dig 7 / `static_explode` 7 per point per frame, ships −15 (7 + 8) per hit segment; segments are never deleted (`Laser_Control.c:85`) | 7 per segment start |
| ATG | Needs a lock: with no target nothing is fired and no ammo is used (`Ship_Control.c:508-511`). Flies `air_to_air_control` like the ATA (`Weapons.c:29-31`) towards an aim point fixed at launch: the object cell's corner `(x << 25, y << 25)` at `max(0, (h − 17) << 21) + missile_aim` (`add_air_to_ground`, `Weapons.c:85-110`); objects hit take 64. Cars (trucks, tanks) can be ATG-locked (`Plot_Graphic.s:1325-1341`), and a ship target launches an ATA missile instead (`Ship_Control.c:551-558`) | 12 |
| ATA | Needs a lock (`Ship_Control.c:508-511`). Candidates: any ship in view except the player's, crystals, weapons and sections, with no side test, so parachutes, satellites and friendly ships can be locked; never cars (`Plot_Graphic.s:1343-1401`). Homes on the target's current position for up to 120 frames (`Weapons.c:126-249`); objects hit take 64. In space ATA also locks ground objects and then launches an ATG missile (`Plot_Graphic.s:1849-1871`, `Ship_Control.c:574-580`) | 12 |
| Mega bomb | Dropped at 1.5× the ship's velocity, lives 400 frames; on planets it falls (gravity `1 << 17`, drag `v >> 7`), in space it flies straight (`Weapons.c:338-424`). Impact: `static_explode(object, 255)` on the one object hit, or a dig of 20 (`:365-381`). The "area" is only its explosion: `explode_ship` makes 9 debris passes of MEGA_BOMB-style bits, thrown along the bomb's x/y velocity (doubled), that live 64–127 frames and dig and knock like any debris (`Explosion.c:161-172, 300-318`; `Bit_Control.c:262-264`; 03 *Debris*) | 20 |
| Multi-missile | Exactly 3 ATA missiles for 1 ammo, at `target`, `target2` (or `target` again) and `target3` (or `target` again), with no launch sound (`Ship_Control.c:600-626`). The targets come from `ship_setmultipletargets`: alive opponent ships with a special data block inside a 40-cell box, meant as the nearest three but in fact the last three in list order (07 quirk 33). With none, nothing is fired and no ammo is used (`Ship_Control.c:515-526`) | 12 (as ATA) |
| Mine | Same target rule as the multi-missile (`Ship_Control.c:515-526`). Dropped at the ship's position and velocity, it homes on `target` (spring: distance clamped to ±8 cells, `v −= d >> 6`, damping `v >> 4`) and lives 50 frames (`Weapons.c:428-535`); objects hit take 255. On launch every weapon aimed at the dropping ship is retargeted onto the mine (`Weapons.c:521-530`): the mine is the decoy | 20 |
| ECM | No decoy: sets `shields = 0` on every WEAPON-class entry in the ships list except mega bombs and wing pods — every missile, SAM and mine, the player's own included — then adds 64 cosmetic MISSILE smokes (3 velocity draws each) and a fire delay of 8 (`Ship_Control.c:628-658`) | — |
| Wing pods | Up to 4 escort pods in formation round the owner (`Weapons.c:537-726`). While the owner's `fire_request` is LASER, one pod a frame (`pod_counter`, cycling) fires a laser of power 2 (pods 1–2) or 4 (pods 3–4). Whenever the owner's `thrust_control ≠ 0` each pod adds +16 to the owner's speed (07 quirk 36). A pod hitting an object does `static_explode(object, pod.speed >> 2)` (no `abs`, 07 quirk 35) or digs 8, and loses `speed >> 2` shields. Pods die with their owner (`:669`) | 8 if they crash |

### Laser details (`Laser_Control.c`, ported in `demo/js/sf_weapons.js`, M2)

- **Laser level → beams** (`small_fighter_lasers`, fire points = the ship model's `laser_data`: centre nose, left wing, right wing):

  | Level | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
  |---|---|---|---|---|---|---|---|---|
  | Beams (power) | centre 2 | centre 3 | wings 2+2 | wings 3+3 | wings 4+4 | 4 + 3+3 | 5 + 4+4 | 6 + 5+5 |

- **Fire rate:** firing sets `ship->counter = 2`; the counter counts down before the fire test, so a held button fires every other frame (12.5 shots/s at 25 Hz).
- **Flight** (`add_laser`): velocity = firer's velocity + 1 cell/frame along the nose; the segment is 1.5 cells long and points the way it flies; `counter = 40`, so it lives 41 updates. Every `aim_laser` shot — ground guns, big ships, satellites and cars — is a `LASER_TYPE_GUN_BASE` laser: 2 cells/frame and a **3-cell** segment (`Laser_Control.c:150-153, 186-213`). `laser_update` moves it first, then tests `check_collision` at the **tail** point (`x_pos`), not the head. A ground or object hit sets the counter to 0, so the laser dies that same frame. A ship hit (`collision_update`) also sets 0, but the laser still moves and runs `check_collision` once more in the next frame (it can still dig) before it is deleted. Beam segments (type 7) are never deleted (`Laser_Control.c:85`).
- **Hits:** objects → `static_explode(object, power)` unless a ground gun fired it (`who_owns_me > 16384` = a ship; a gun's laser still stops there); ground → `dent_ground(x_pos, y_pos, power)`. Above `1 << 29` (32 cells) `check_collision` reports nothing.
- **List order:** `add_laser` inserts with `armlink_sorttolist` (after the last laser whose current **signed** `x_pos` is ≤ the new one, searching from the tail), and `collision_update` re-sorts the lasers (and the ships) every frame with `armlink_resortlist`, a stable insertion sort on the signed `x_pos`. So the order of digs (and of their `arm_random` draws) inside `laser_update` is the signed-x order at the end of the previous frame — cells 128..255 come before 0..127. `dent_ground` does not commute, so the order matters.
- **Capacity:** 256 laser items, one of them the list's end marker, and 32 taken at load for the beam laser: `add_laser` gets NULL once 223 lasers are alive. The ships list (64) likewise holds 62 entries next to the player.
- The player's fighter (ships table entry 0 in `SF_Resources/Graphics/EARTH`) also gives `clip_size` 4,710,400 (0.28 cells) and half extents 0.20 × 0.19 × 0.05 cells. Its mesh (67 nodes at `graphic_adr`, each node a chain of moves by 2^-n per axis, `Plot_Graphic.s` `node_loop`) is **0.280 cells long** (nose 0.187 ahead of the centre, tail 0.094 behind), **0.405 wide**, 0.094 high; `clip_size` 0.281 = √(0.203² + 0.187² + 0.054²), the bounding radius. Wing guns at x ±0.140, nose gun at 0.187. The demo's model has had this length since T-023 (2026-12-15).

### Enemy ground fire (`ground_update`, `Ground_Control.c`)

It runs only while the defence timer is out, the player is alive and below 40 cells (`Update_Frame.c:539-542`), over a 32 × 32 object-cell window round the player (x start aligned down to 4 cells; `scan_poly_map`, `Maths_Stuff.s:802-850`, returns the cells with ids 1–8). Each site draws one roll `(arm_random() & 1023) < rate` per frame, before its other tests (07 quirks 25, 26). Rates from the mission's `difficulty` (`Setup_Tables.c:68-87`):

- **Guns** (ids 1–3): `ground_laser_rate = difficulty · LASER_FIRE_RATE (800) >> 10`; only refs with `(ref & 1) == laser_counter` fire, so each gun can fire on every other frame. Power `ground_lasertype + (laser points − 1) + (id − 1)` (`Ground_Control.c:91`, 07 quirk 28); the shot is an `aim_laser` with a lead on the player's velocity.
- **SAM sites** (ids 4–6): `ground_sam_rate = difficulty · SAM_FIRE_RATE (650) >> 12`; at most one SAM per 8 frames on the whole map (`missile_counter`).
- **Hangars** (ids 7–8): `ground_ship_rate = difficulty >> 4`; at most one launch per 64 frames on the whole map (`hangar_counter`), each hangar holding `mission.hangar_capacity` fighters (07 quirk 31). Fighters from south launch decks (id 8) at sea level crash into their own deck (07 quirks 52, 53).

`SF_Mission.h:173` gives `difficulty` as 0–1023; the shipped missions use 0–700.

## Damage to the player

- **Laser hit** (`Collision_Update.c:121-169`): `shields -= type`, then `shields -= 1 + type`; `z_roller` is set to a random roll jolt. Lasers pass through the player while it is docking (`docked.status != DOCKING_OUT`, :121).
- Then, in this order: a lethal hit gets a 1/4 chance to survive at shields 10 in the BAD damage state with a downgrade of rating `rand & 3` (:144-153). The guard meant as "not if already badly damaged" actually compares the damage state with 50, so it only blocks the roll while the hill-bounce bit is set (07, quirk 12). Next a 1/16 roll, drawn on every hit with `shields < 32` tested after the draw, then a 1/32 roll, each giving `downgrade(0)` (:155-163). `downgrade(0)` only trims ammo pools of 8 or more; laser level, shields, engine and control are never lowered by it (04 §7).
- **Missile, mine, mega bomb or pod hit** (`missile_collision`, `Collision_Update.c:228-341`): the player loses 30 (other ships 50). For the player a 1/4 near miss comes first: the missile becomes the player's and dies 4–7 frames later (:253-260). Then `z_roller` is set (64×), a 1/8 chance of MEDIUM damage, with `downgrade(rand & 1)` for the player (:298-307), and for a lethal hit its own 1/4 survival roll behind the same `damage <= 50` gate: shields 10, VERY_BAD, `downgrade(rand & 3)` (:310-319). While the player is docking a missile that reaches it just dies (:237-243).
- **Ship collisions** (`small_ship_collision`, `Collision_Update.c:345-439`): both ships lose `|speed >> 4|` of the ship whose `ship_control` runs the test, and both ships run it when both are small fighters or the player (07 quirk 49). With the player involved: 1/4 chance of `downgrade((t − 16) >> 4)`, no `t > 16` gate. No survival roll.
- **Shield regeneration** (`war_updatemissionships`, `SF_War.c:339-344`): +1 when `(status.clock2 & 7) == 7`, i.e. every 8 frames (every other frame while docked), only if `0 < shields < shields level << 5` of the block being flown. Friendly ships: +1 every 4 frames (:333-337).
- Damage states (slight / medium / bad / very bad) drive smoke trails and control wobble (`small_ship_damaged`).
- **Lives.** A game starts with 3 lives (99 with the PIZZA cheat, `SF_Control.c:79`). A death costs a life only in STATUS_CONTINUE, and losing the last life is game over (`control_registerdeath`, `SF_Control.c:327-333`). Extra life when `(old_score % 250000) > (new_score % 250000)` (`message_addscore`, `SF_Message.c:308-312`), so one add gives at most one life and an add of 250,000 or more can miss it; `control_newlife` caps lives at 7 (`SF_Control.c:1015-1027`). The rule is already in the base code, identical in update 1; an older `SF3000/SFlib copy` had fixed thresholds (50k, 100k, 250k, 500k, 1M).
