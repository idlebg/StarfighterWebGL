# 02 — Terrain deformation (carving through mountains)

Source: `source/final_code/Explosion.c` — `dent_ground()` (line ~709), `undent_ground()` (~814, unused).
Burn marks: `SF_ARMBurn.s` (`armburn_addexplosion`).

## Units you need first

| Thing | Value |
|---|---|
| Height grid | 256 × 256 bytes (`height_map[y][x]`), wraps with `& 255` |
| Floor / sea level | **17** (water or flat base pad, decided by the texture map) |
| Height range | 0..255. Cells below 17 are sea bed and are never dug |
| Horizontal | 1 height cell = `1 << 24` world units (`x_pos >> 24` = cell index) |
| Vertical | 1 height step = `1 << 21` units = **1/8 of a cell width**; world z = `(h - 17) << 21` |
| Max slope | **16 height steps between neighbours** = 2 cells up per 1 cell across ≈ 63° |

## Algorithm — `dent_ground(x, y, damage)`

```
dent_ground(x, y, damage):
    armburn_addexplosion(x>>24, y>>24, rand&3)      # scorch sprite anim on the texture map: ONE arm_random()
                                                    # draw per call, recursion included (fixes the rng order)
    cx, cy = round(x), round(y) to height cell      # (+half cell) >> 24
    if poly_map[cy>>1][cx>>1] != 0 and height[cy][cx] > 17:
        static_explode(object at that cell, 255)    # anything standing there dies
    if height[cy][cx] < 17: return                   # sea bed: nothing to dig
    h = max(17, height[cy][cx] - damage)
    height[cy][cx] = h
    for each of the 8 neighbours n (wrapping):
        if height[n] - h > 16:
            dent_ground(n, height[n] - h - 16)       # recursive slope collapse
```

Key properties:

- **Slope-limited ("talus") collapse.** A shot only lowers one cell, but if that leaves a step taller than 16 to any of the 8 neighbours, the neighbour is lowered by the *excess*, and the rule propagates outward. Cliffs fall into slopes of at most 16 per cell, so craters are cone-shaped and repeated fire cuts a V/U-shaped canyon.
- **It is a heightfield**, so there are no real tunnels/overhangs — "carving through a mountain" = cutting a trench down to floor level (17).
- **Floor clamp:** you can never dig below 17, so a fully carved path is a flat road at sea/base level.
- **Every recursive call also kills objects** standing on the affected cell (if above floor), so a big blast on a hillside can topple buildings on the slope.
- **Scorch marks** are queued for every call (including recursion): the texture map gets an animated burn sprite (separate land/sea frames; update 1 fixed sea-by-land tiles turning into land when burnt).
- The recursion has no depth guard; with `damage ≤ 20` and slope 16 it stays shallow in practice. In JS, use an explicit **stack** that replays the recursive call order — a breadth-first queue gives the same final heights but different `arm_random` draws and `static_explode` calls (checked with `tools/dent_sim.py`: EARTH1 16,964 vs 17,301 draws). Keep the depth-first order: left, right, above (y−1), below (y+1), below-left, below-right, above-left, above-right, each test re-reading `height_map` after the previous neighbour's whole subtree ran (`demo/js/sf_world.js` `_carve`, checked byte for byte against `tools/dent_sim.py`).
- **Burn sprite position quirk.** The burn anim goes to `(x_pos >> 24, y_pos >> 24)`, i.e. the cell *before* rounding. Recursive calls pass `(n << 24) − (1 << 23)`, which rounds back to `n` for the dig but puts the burn sprite on `(n − 1, n − 1)`. The demo heats the dug cell itself.
- **What it guarantees (finding A, `docs/ai/REVIEWS.md`).** It is *not* "no neighbours ever differ by more than 16": the original maps already have steeper steps (EARTH1_E_11E_11 max 23, ACADEMY1_M_09M_09 45, ICE_SRZ2000 52). The invariant is: every cell lowered by a `dent_ground` call ends with all 8 neighbours ≤ its new height + 16; cells it never touched keep their height; nothing goes below 17; cells below 17 are never dug (`World.slopeCheck()`, `SF.debug.slopeCheck()`).

- **Zero damage still collapses.** A call with `damage = 0` (e.g. a ram at `abs(speed) >> 3 == 0`) lowers nothing but still runs the neighbour checks, so a neighbour already more than 16 above is cut down.
- **Objects.** The object test runs on each call, so one blast can report the same 2×2 object several times; `static_explode` only acts on ids 1..63 and the first 255 hit destroys it.

## Who calls it (dig depth)

| Caller | Depth (`damage`) | File |
|---|---|---|
| Laser hitting ground | the shot's power (`laser->type`): 2–6 per beam, set by the laser level through `small_fighter_lasers` (table in 05); wing pod lasers 2 or 4; ground guns `ground_lasertype + (laser points − 1) + (type − 1)` (`Ground_Control.c:91`), 0–8 with the shipped missions and data, a requested 7 being stored as 8 by `add_laser` (`Laser_Control.c:178`); power 0 digs nothing but still makes the burn draw, the object test and the collapse checks; beam laser 7 at each of its 32 segment start points, every frame | `Laser_Control.c` `laser_update()` |
| Debris chunk landing | `1 + (bit_type >> 1)` | `Bit_Control.c` |
| Wing pod impact | 8 | `Weapons.c` |
| ATG, ATA or SAM missile hitting ground (all three fly `air_to_air_control`) | 12 | `Weapons.c` (~229) |
| Mega bomb | 20 | `Weapons.c` |
| Mine | 20 | `Weapons.c` |
| Ship collision via `check_collision` (non-player ships, objects/ground) | `abs(speed) >> 3` | `Ship_Control.c` (~410) |
| Ship scraping terrain (`check_shippy_collision`: bounce off hills) | `1 + (damage >> 6)` under the ship | `Ship_Control.c` (~671) |

Ground guns' lasers *do* dig the ground (they go through the same `laser_update`). They never damage an object they hit directly, but a dig on an object cell above floor level still blows that object up with `static_explode(…, 255)` (`Explosion.c:725-726`, see 03).

## `undent_ground()` — exists, never called

Mirror image: raises a cell (cap 255) and pushes neighbours *up* if they are more than 16 lower. No call sites in the shipped code. Nice for a demo "terraform" mode.

## Porting notes for the HTML demo

- Keep heights as `Uint8Array(65536)`; port the function 1:1 with a work stack.
- Track a dirty rectangle per call; rebuild only those vertices/normals (plus a 1-cell border) in the GPU buffer.
- World wraps: render the terrain mesh tiled 3×3 around the camera (shared geometry) and hide seams with fog.
- Scorch: darken/blend vertex colour or a data texture at the cell; animate 4 frames like `SF_ARMBurn`.
