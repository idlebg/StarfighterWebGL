# 04 — Crystal ("geometric shapes") power-up system

Sources (`source/final_code/`):
- `SF_Bonus.c` — recipe table `crystal_awards[]` (~56), matcher `bonus_addpickup()` (~124), award functions, parachute, megaship, ship downgrade.
- `Bonus_Control.c` — crystal object physics `bonus_control()`, spawning `add_bonus()`, crystal fountain, hidden collision-box crystals.
- `Explosion.c` — crystals released when objects/ships explode (~1819, ~2004, ~2076).
- `Collision_Update.c` — pickup (`bonus_collision`), parachute pickup.
- `SF_Status.c` — fast-crystal feeder, megaship timer, random parachute drops.
- `Star3000.c` (~838) — HUD drawing of the 4 collected crystals.
- Reference port + tests: `tools/rack_sim.py`.

On the Acorn original you bought upgrades with money; the crystal rack is a 3DO-version design.

## 1. Crystal types

8 types, each a coloured spinning 3D shape. Object `type = (BONUS<<4) + n`, n = 0..7; picking it up feeds id `n+1` to the rack.

| id | Code name | Common name (PS1 guides) |
|---|---|---|
| 1 | `C_RED` | red |
| 2 | `C_GREEN` | "green square" |
| 3 | `C_YELLOW` | yellow |
| 4 | `C_BLUE` | blue |
| 5 | `C_MAGENTA` | "purple" |
| 6 | `C_CYAN` | "light blue" |
| 7 | `C_ORANGE` | orange |
| 8 | `C_DARK` | "green star" |

## 2. Where crystals come from

| Source | Rule | Where |
|---|---|---|
| Destroyed object / ship (every ship class except weapons: big ships, small fighters, cars, satellites, parachutes; the player's record has no nodes) | For **every** explosion node of the model (`explode_static_from_collision_box`, always run for statics): `colour2 == 8` → a **1/8** chance (`(arm_random() & 7) == 0`) of a crystal of random colour; **any other `colour2` → a guaranteed crystal of colour `colour2 & 7`** (rack id `(colour2 & 7) + 1`). So most Earth buildings drop fixed crystals every time — a HANGER always gives 5, a DOME 5, a TALL_HANG 6, guns 1 — and only links, big/tall trees, pipes 30 and 33 and most rubble use the 1/8 roll (numbers: `demo/data/graphics_EARTH.js`, M2.5). The crystal starts at the node's *first* point (`(x + x) >> 1`, sic) with velocity `x >> 4`, `z >> 6`. Ships (`explode_ship_from_collision_box`, `Explosion.c:2074-2140`): only on the first pass (`bonus_counter` = 0) and never for weapons; small fighter records carry 2–3 nodes with `colour2 ≠ 8` on the Earth, Ice, Chemical and Warrior data (on Earth2 only types 2–3; none on Death, Plastic and Space), so a fighter kill drops 2–3 guaranteed crystals; big ships start the crystal at `x + node` with velocity `ship velocity + node >> 3` (x, z), other ships at `x + 2·node` with velocity `ship velocity + node` (x, z); y velocity is the ship's | `Explosion.c` |
| Flying debris sections | Per **grid cell** of an exploding section's boxes: **1/16** chance (`(arm_random() & 15) == 0`), random colour, velocity `ship + 1/4 cell up` | `Explosion.c` (`section_randy_crystals`) |
| Hidden collision boxes | Any laser owned by the player's ship (fighter lasers, the beam laser, the wing pods' lasers) hits a collision box with ref ≥ 2 → crystal pops out of that box; throttled to 1 per 32 frames; colour alternates via a 7/0 toggle | `Laser_Control.c:50-54` → `add_bonus_from_collision_box()` |
| Crystal fountain | Counter 1024 → 0, one random crystal whenever `counter & 31 == 0`: **33 crystals over 1,025 frames**. The map cell (`OBJECT_BONUS_CRYSTAL_ADDER`) is cleared when the counter reaches 0, so the last crystal comes one frame after the fountain object is gone. Crystals start at the object cell's corner `(ox << 25, oy << 25)`, at `z = (h << 21) + 1 cell` with `h` the corner height — no −17, so 3.125 cells above the ground formula `(h − 17) << 21` (2.125 from the missing −17, plus the 1 cell) — with velocity `(0, 0, 1 << 22)` | `Bonus_Control.c:199-240` (`start/update_bonus_crystal_adder`, one global fountain); triggered by mission objects tagged `GROUND_RANDOMAWARD` when `(ox + oy)` is even (odd gives a weapon award fixed by position, see 03) |
| Supply parachute | On planet missions, **1/2048 per frame** a parachute drops from altitude 90; fly into it → random award from the first 18 recipes (never a trap). A parachute collected while it touches the ground or an object still explodes (the award is given first): `parachute_control` sets `shields = 0` after `parachute_collision` set `PARACHUTE_NO_EXPLODE` (`Ship_Control.c:873-882`) | `SF_Status.c`, `bonus_parachute()` |
| Per-type "crystal chance" table | `STATIC_CRYSTAL_CHANCE_*` (very poor … very very good) with 1–5 crystals and colour ranges | **Commented out in the final build** — design intent only (see 07) |

## 3. Crystal object behaviour (`bonus_control`)

- Spawned with an upward velocity (`z_vel = 1<<22` = ¼ cell/frame) and random spin.
- Velocity damped every frame: `v -= v >> 4`.
- On planets it also **rises slowly** (+`1<<18`/frame) and **bounces** off the terrain (z clamped to ground, z-velocity flipped up).
- Lifetime: `128 + rand(0..127)` frames, then it vanishes.
- Spins around one axis; even types spin one way, odd types the other.
- **Lasers pass through crystals** (`Collision_Update.c` skips `BONUS`).
- **Only the player's ship can collect** them; wingmen and enemies can't. `bonus_collision` only tests the type (`PLAYERS_SHIP`), not the player's shields (`Collision_Update.c:180-200`).
- **Pickup test.** The crystal's catchment (`collision_size`) is `1<<23`, the player's `1<<22`. The pickup is `armcol_collisioncheck`'s ship-v-ship test with no finer check: per axis `|d| <= (1<<23) + (1<<22)` = **0.75 cell**, inclusive, on 32-bit (wrapping) differences (`SF_ARMLink.s:797-821`; `small_ship_collision` hands a BONUS to `bonus_collision` before its own size test, `Collision_Update.c:357-361`). The sweep only stores the pair in `what_hit_me`, one slot per ship, which a later pair in the same sweep overwrites (last pair wins, `SF_ARMLink.s:831-832`). The pickup itself happens in the **next** frame, in the player's `ship_control` (`Ship_Control.c:214`) or the crystal's `bonus_control` (`Bonus_Control.c:51`).

## 4. The rack — `bonus_addpickup(id)`

State: `status.pickups[4]` (slot 3 = newest), shown bottom-centre of the HUD. Pop-in: `bonus_addpickup` sets `pickup_count = 16`, `status_updatestatus` takes 4 off per frame (`SF_Status.c:74-75`), and **all four** rack crystals are drawn at size `64*(16 - pickup_count)` (1024 = full, `Star3000.c:840-848`). A pickup made in `update_frame` is first drawn at 256 (that frame's status update has already taken 4 off). A fast crystal is added inside `status_updatestatus`, after the decrement, so on a fast-crystal frame the whole rack is drawn at size 0.

```
add_pickup(id):
    pickups = pickups[1..3] + [id]                # shift left, oldest falls off
    for recipe in crystal_awards (table order):   # FIRST match wins
        compare recipe right-aligned against pickups (slot 3 = newest)
        recipe slot 0 = don't care (shorter recipe)
        if match:
            remove the matched crystals, shift the older ones right
            call recipe.function(params)          # may return 0 = not applicable
            if it returned 1: flash "crystal award" message + weapon readout
            return
    (no match → pickup sound only)
```

Rules that fall out of this:

1. **Order matters and must be contiguous**: the recipe has to be the *latest* N crystals, oldest→newest.
2. **First match wins** in table order.
3. **Crystals are consumed even if the award is refused** (laser already 7, stat already 7/1, 4 wing pods) — the shift happens before the award function runs.
4. **Dying clears only `status.pickups`** (`control_registerdeath`, `SF_Control.c:341-342`) and cancels a running megaship (§6). `pickup_count` is not reset and `status.fast_crystals` is not cleared, so a running fast-crystal burst keeps feeding the rack during the death sequence and can complete recipes while the player is dead: a wing-pod award adds a pod that dies the next frame, a megaship award brings the dead ship back (07 quirk 37). The rack is cleared inside `update_frame`, before that frame's `status_updatestatus`, so a fast crystal added in the death frame stays.
5. **4-crystal quirk (original bug):** after a 4-crystal recipe the *first* crystal of that recipe stays in the rack (slot 3). Repeating a 4-recipe therefore only needs 3 more crystals (M R M R → R M R → R M R …). 2- and 3-crystal recipes keep the older, unmatched crystal as intended. Verified in `tools/rack_sim.py`.

## 5. Recipe table (final build, in table order)

| # | Sequence (oldest → newest) | Award | Function |
|---|---|---|---|
| 1 | Green, Yellow, Green | +1 wing pod (max 4) | `bonus_wingpod(1)` |
| 2 | Cyan, Red, Cyan, Red | +2 wing pods | `bonus_wingpod(2)` |
| 3 | Red, Red | Laser +1 (max 7; refused at 7) | `bonus_weapon(LASER, 1)` |
| 4 | Blue, Blue | +10 ATG | `bonus_weapon` |
| 5 | Magenta, Magenta | +10 ATA | `bonus_weapon` |
| 6 | Magenta, Red, Magenta, Red | +15 mega bombs | `bonus_weapon` |
| 7 | Magenta, Green, Magenta, Green | +250 beam laser (was 50 until update 2) | `bonus_weapon` |
| 8 | Magenta, Blue, Magenta, Blue | +10 multi-missiles | `bonus_weapon` |
| 9 | Magenta, Orange, Magenta, Orange | +10 mines | `bonus_weapon` |
| 10 | Blue, Green | +5 ECM | `bonus_weapon` |
| 11 | Cyan, Yellow | +3 multi-missiles *(added in update 2)* | `bonus_weapon` |
| 12 | Cyan, Green, Cyan, Blue | +50 ECM *(added in update 2)* | `bonus_weapon` |
| 13 | Yellow, Yellow | Shields +1 (1..7) | `bonus_performance(+1, SHIELDS)` |
| 14 | Blue, Yellow | Engine +1 | `bonus_performance(+1, ENGINE)` |
| 15 | Red, Yellow | Control +1 | `bonus_performance(+1, CONTROL)` |
| 16 | Cyan, Cyan, Dark | 10 fast crystals *(added in update 2)* | `bonus_fastcrystal(10)` |
| 17 | Dark, Dark, Dark, Dark | 20 fast crystals | `bonus_fastcrystal(20)` |
| 18 | Dark, Dark, Dark, Red | **Megaship** | `bonus_megasetup_start(40)` |
| 19 | Magenta, Yellow, Blue | **Trap:** shields −1 | `bonus_performance(-1, SHIELDS)` |
| 20 | Magenta, Red, Blue | **Trap:** engine −1 | `bonus_performance(-1, ENGINE)` |
| 21 | Magenta, Green, Blue | **Trap:** control −1 | `bonus_performance(-1, CONTROL)` |

`MAX_NICEAWARDS = 18`: parachutes call entry `arm_randomvalue(17)` of #1–#18 (so a parachute *can* be a megaship or a fast-crystal burst, never a trap). **Not uniform:** `arm_randomvalue(n)` (SF_ARMUtils.s) builds its result greedily from bits 15..0 and drops any bit that would overshoot, so for n = 17 entries 16 and 17 (#17 *20 fast crystals* and #18 *Megaship*) come up 1/4 of the time each and #1–#16 1/32 each. The downgrade's `arm_randomvalue(10)` likewise gives 0..7 at 1/16 each, 8 and 9 at 1/8 and 10 at 1/4. (Found by the oracle lane, M2.) Update 2 also added "Cyan, Red, Cyan, Red → 2 wing pods".

PS1 FAQs list some different amounts (e.g. 10 mega bombs) — the table above is the 3DO final code.

## 6. Award details

- **Stats** (engine / control / shields): integers clamped to 1..7. Max shield energy = `shields_level << 5` (32 per level); lowering the level also clips current shields.
- **Laser** level 0..7 (`weapons[WEAPON_LASER]`, recipe #3 refuses at 7). The level is *not* the shot power: `small_fighter_lasers` turns it into 1–3 beams of power 2–6 (table in 05); each beam's power is its object damage and its ground dig depth. Other weapons are ammo counts.
- **Wing pods:** up to 4 escort pods tracked as bits `POD_1..POD_4` on the player ship.
- **Fast crystals:** `status.fast_crystals = n` — set, not added, so a new award restarts the count (`SF_Bonus.c:332`); every 4th frame one random crystal (1..8) is fed into the rack through the same matcher — a slot-machine burst that can trigger good combos *and traps*. Death does not stop it (§4 rule 4).
- **Megaship** (`bonus_megasetup_start`, `SF_Bonus.c:338-374`): copies `player_megaperformance` (`Star3000.c`: engine, control, shields 7; laser 7; ATG, ATA, mega bombs, beam laser, multi-missiles, mines 1000; ECM 50) into `mission.performances[0]` and flies on it — the block is in the code, not in the mission file. It **counts** the wing pods in the ships list into `player_performance.weapons[WEAPON_WING_POD]` but does not delete them; the four `add_wing_pod` calls only fill free pod slots, so the player ends with 4 pods. Fills shields (224). Only from the normal setup (it does not stack). Timer `status.mega_ship = 40`, decremented when `status.clock2` wraps to 0 (every 32 frames, the first time 0–31 frames after the award) → the cancel comes **1,248–1,279 frames** after the award (`SF_Status.c:102-118`).
- **Megaship cancel** (`bonus_megasetup_cancel`, `SF_Bonus.c:378-396`, on expiry or death): back to `player_performance`, deletes every pod (no explosion) and re-adds the count saved at the start, then sets shields to the normal maximum (`player_performance.shields << 5`) — a refill, not a clamp. On death this refill gives the dead, suspended ship shields again, so it flies on invisibly until the STATUS_CRASHED respawn and the re-added pods survive with it (07 quirk 37); without a megaship every pod dies with the player (`Weapons.c:669`).
- Quirk: stat awards and downgrades during the megaship change `player_performance` and clamp the ship's shields to *its* maximum, cutting the megaship's 224.

## 7. Downgrades (the stick behind the carrot)

`bonus_downgrade_ship(rating)` (`SF_Bonus.c:430-500`; the comment says rating 0..3) picks one of 11 things at random:
entries 0–6, the weapon pools (laser level, ATG, ATA, mega bomb, beam, multi, mines), lose `rand(0 .. value >> (3 - rating))`, minimum 0; entry 7 (the laser level again, through the table slip in 07 quirk 3) and shields/engine/control lose `rating >> 1` levels, minimum 1 (so ratings 0–1 never cost a level).
Callers also pass ratings outside 0..3: −1 from slow ship collisions (pools lose `rand(0 .. value >> 4)`, levels nothing), and 4 or more from hard rams, hill hits and ship collisions. With rating ≥ 4 the pool shift count `3 − rating` is negative (undefined in C; with the ARM's register shift, which takes the low byte of the count, it shifts by 32 or more and gives 0), so the pools lose nothing and the levels lose `rating >> 1`.

Triggers (`Collision_Update.c`, `Ship_Control.c`):
- Any laser hit on the player (`Collision_Update.c:155-163`): first a 1/16 roll, drawn on every hit, with `shields < 32` tested after the draw, then a 1/32 roll; each gives `downgrade(0)`, which only trims ammo pools of 8 or more.
- Lethal laser hit (:144-153): 1/4 chance to **survive** with shields 10, "bad damage" state and `downgrade(rand 0..3)`. The gate `damage <= DAMAGE_MEDIUM_COUNTER` only blocks it during a hill bounce (07 quirk 12).
- Missile or mega bomb hit on the player (`missile_collision`, :298-319; mines and pods are only ever the player's own, and its own weapons never hit it): 1/8 chance of MEDIUM damage with `downgrade(rand 0..1)`; a lethal hit has its own 1/4 survival roll (same gate): shields 10, "very bad damage", `downgrade(rand 0..3)`.
- Ramming an object or the ground (`check_collision` in `ship_control`, `Ship_Control.c:436-441`): if `t = |speed >> 3| > 16`, 1/4 chance of `downgrade((t - 16) >> 4)`.
- Ship collisions (`small_ship_collision`, `Collision_Update.c:429-432`): 1/4 chance of `downgrade((t - 16) >> 4)` with `t = |speed >> 4|` and no `t > 16` gate, run from both ships' side when the other ship is a small fighter (07 quirk 49).
- Hitting terrain (`check_shippy_collision`, the ship bounces off hills; damage depends on impact angle): if damage > 16, 1/4 chance of `downgrade((damage - 16) >> 4)` (`Ship_Control.c:719-725`).

(There is an index slip in the downgrade table — see 07.)

## 8. Hidden "destroy in order" jackpot (inactive)

`check_bonus_<set>_graphics()` tracks a destroy order: Earth land = gun → SAM base 3 → office block → tower office; Earth sea = sub → SAM boat → control tower → lighthouse. Completing it would give **4 parachute awards + a crystal fountain**. In the final build the macro is only wired into the gun/arch-tower/tree cases, so the chain can never complete — see 07. A fun thing to *enable* in the demo.
