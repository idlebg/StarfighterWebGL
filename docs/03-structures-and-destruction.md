# 03 — Structures and destruction

Sources: `Explosion.c` (`static_explode` ~23, `explode_next_frame` ~58, `explosion_update`, `explode_ship`), `Graphics_Set.c` (per-type explosion recipes, `explosion_check_*_graphics`), `Bit_Control.c` (debris), `SF_Status.c` (mission object tags ~330–445), `Laser_Control.c`.

## Hit points

- Every object cell has a hit counter in `collision_map` (byte, initialised from the model's `hits_counter`; comment in `Laser_Control.c`: max 254, average ~100). The real values are in the graphics files (decoded in M2.5, `demo/data/graphics_*.js`): Earth land e.g. GUN1 50, GUN2 75, SAM_BASE1–3 90/100/120, HANGER 255, TALL_HANG 250, B_OFFICE 255, PYRAMID 180, DOME 125, T_OFFICE 100, links/pipes/small trees 15, big/tall trees 100. Rubble placed by `STATIC_REPLACE_WITH` always starts at **50** hits, whatever its own record says.
- `static_explode(cell, damage)`: `hits -= damage`; if ≤ 0 the object explodes (`explosion_check_this_graphic`), else the counter is stored.
- Damage sources: player/wingman laser = the beam's power (2–6, see 05 *Laser details*); wing pod lasers 2 or 4; beam laser 7 at each of its 32 segment start points, every frame (up to 32 hits a frame); enemy ship lasers at their power (small fighters 2–6; `aim_laser` shots: big ships `ground_lasertype` + laser point, capped at 6, `Ship_Control.c:1405-1407`, satellites and cars their performance's laser level, a requested 7 stored as 8, `Laser_Control.c:178`); ATG, ATA and SAM missiles 64; mega bomb and mine 255 (`Weapons.c:225, 373, 472`); debris chunk = `32 + 4*size`; ramming = `|speed >> 3|`; wing pod ram = `pod.speed >> 2`, no `abs` (`Weapons.c:656`, 07 quirk 35); terrain dig under an object = 255 (instant); scheduled chain explosion = 256 (instant).
- **Lasers fired by ground guns never damage an object they hit** (`who_owns_me > 16384` is false for a gun's grid ref, `Laser_Control.c:64`; the laser still stops there). Every ship-fired laser does: yours, your pods', enemy fighters' and the `aim_laser` shots of big ships, satellites and cars. Gun lasers still dig (`dent_ground`, :73), and a dig on an object cell above floor level blows that object up with 255 (`Explosion.c:725-726`), so ground fire can wreck the landscape too. SAMs hit objects for 64 and dig 12 (`Weapons.c:221-229`).

## What happens when an object dies

Per-type recipe in `Graphics_Set.c`, e.g. for `EL_GUN1`:

```
case EL_GUN1:
    EARTH_LAND_HIDDEN_BONUS          // destroy-order tracker (see 04 §8)
    STATIC_CRYSTAL_CHANCE_AVERAGE    // empty macro in final build
    STATIC_EXPLODE_SMALL             // explosion style
    STATIC_REPLACE_WITH EL_DESTROYED_SMALL   // rubble model
```

1. **Explosion style** — small / medium / big, "fast", "mushroom", multi-group towers (`REF_STATIC_EXPLODE_*`): the style sets the explosion velocity (`base + (arm_random() & 3)`), a mushroom cloud, and for towers flying **sections** (`add_explosion_section`). Then `explode_static_from_collision_box` lays **debris bits and smoke on a grid over the model's collision boxes** (grid step by box size, a `too_many` throttle, the x loop steps by the z step — sic); the explosion nodes only give the crystals.
2. **Rubble** — the cell is replaced by `DESTROYED_SMALL/MEDIUM/BIG/LONG`, or cleared (trees, pipes).
3. **Crystals** — from every explosion node of the model: `colour2 == 8` → 1/8 chance of a random colour, any other `colour2` → a guaranteed crystal of colour `colour2 & 7`; plus 1/16 per grid cell of an exploding section. See 04 §2.
4. **Chain reaction to neighbours** — `explosion_check_*` first looks at the 4 orthogonal neighbour cells; connected types (pipes, links, walls…) are queued with `explode_next_frame()` to blow up **2–9 frames later**, so explosions travel along pipelines and walls cell by cell.
5. **Mission tag effects** — if the cell is in the mission's ground list, its tag fires (below).
6. **Score** — from the model's `score` field.

## The port (M3, `demo/js/sf_destruction.js`)

Ported 1:1 and checked tick by tick against an independent Python port (`tools/destr_sim.py`, `tests/destr_test.js`):
`setup_tables` (collision map, pointers, clouds, tall trees, load-time draws), the object part of `check_collision`,
`static_explode`, the chain queue (31 pending, 2–9 frames), the recipes of **all six graphics sets**
(`tools/export_recipes.py` → `demo/data/recipes.js`; the Death Star towers and links use `STATIC_EXPLODE_NOT` = back to
255 hits, never die; the space set has no neighbour checks), `explode_static_graphic`, the collision-box explosion,
debris bits (63), sections, ramming. Only the Earth land recipes call the destroy-order tracker.

## Debris (`Bit_Control.c`)

Physical chunks with velocity and gravity. On landing: burn mark + `dent_ground(1 + (type>>1))` + smoke, then bounce (z velocity flipped). On hitting another object: `static_explode(other, 32 + (type<<2))` — debris can knock down neighbours.

## Mission object tags (`SF_Status.c`)

| Tag | Effect |
|---|---|
| `GROUND_DESTROY` | Mission target ("Mission target destroyed") |
| `GROUND_HIDDENDESTROY` | Secret target |
| `GROUND_SWEAPONBONUS1..4` | Weapon cache: + mega bombs / beam laser / multi-missiles / mines (amount = var) |
| `GROUND_ADDTODEFENCETIME` | Enemy defences down for var×10 (255 = defences back on) |
| `GROUND_SETSHIPSHIELD` | Refill shields of a given ship type |
| `GROUND_TOGGLETIMER` | Start/stop the mission timer |
| `GROUND_OBJECTJAMSCANNER` | Destroying it un-jams your scanner/map |
| `GROUND_BLOWUPPREVIOUS` | Scripted domino: after var×2 frames, the previous object in the list explodes |
| `GROUND_RANDOMAWARD` | Decided by the object cell (ox, oy): `(ox + oy)` odd → `bonus_weapon(random_awards[(ox + oy) & 7])`, fixed by position, not random. Since the index is odd, only ATG +5, mega bomb +5, multi-missile +5 or ECM +5 can come out; the table's laser +1, ATA +5, beam +25 and mines +5 entries are unreachable. `(ox + oy)` even → crystal fountain (04 §2). `SF_Status.c:325-336, 427-432` (`status_groundhit` gets `2·ox, 2·oy`, `Explosion.c:562`) |
| `GROUND_FEDNETHIT` | Friendly strategic site: each loss uses one of `hits_allowed`; past that, "strategic command overrun" = game over |

## Ships

Small fighters, big ships (motherships, carriers — with docking bays you can fly into), satellites, ground vehicles ("cars"), parachutes and crystals all live in one linked list (`ships`). Big ships have multi-box collision (`big_ship_collision_check`). Every destroyed ship except weapons releases crystals from its explosion nodes on the first box pass (`Explosion.c:2074-2140`), small fighters included: their records carry 2–3 nodes with `colour2 ≠ 8` on the Earth, Ice, Chemical and Warrior data (on Earth2 only types 2–3; none on Death, Plastic and Space), so each such kill drops 2–3 guaranteed crystals; the player's record has no nodes. Weapon-class objects **not** owned by the player (enemy missiles, SAMs) take double damage, `(1 + type) << 1`, from the player's and its pods' lasers (`Collision_Update.c:128-138`; the comment says "expect the players"). The player's own weapons are never hit by the player's lasers at all (armcol owner rule, `SF_ARMLink.s:919-921`).
