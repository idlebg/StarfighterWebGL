# How the game is built, and what "faithful" means

The game recreates Star Fighter (3DO, 1995) in a browser: the rules are ported from the original's code, everything one sees and hears is
made anew. This page holds the few decisions everything else rests on. Which file does what: `docs/dev/ARCHITECTURE.md`. What must never
break, and the test for it: `docs/dev/CONTRACTS.md`.

## Hard constraints

- **No build step.** Plain HTML and classic `<script>` files on one global, `window.SF`. The page runs by double-click on
  `demo/index.html` (file://) and from any web server. A file:// page may not import modules or `fetch()` its neighbours, so neither is used:
  maps and data are `.js` files that register themselves.
- **Offline.** three.js lies in the repository as a classic UMD build (`demo/vendor/three.min.js`, r158, one of the last releases that has
  it; it logs one deprecation notice when it loads, which is expected). No CDN, no font from the network, no request to anywhere.
- **The original's maps and data are converted, never drawn by hand:** `tools/export_*.py` write `demo/maps/`, `demo/data/` and
  `demo/js/sf_tables.js` from the original's release. Fix the exporter, not its output.
- `source/` (the original's release, not in the repository) is read-only reference.

## Faithfulness rules

These systems are ported **exactly**: the same constants, the same order of operations, with a comment that names the original's file and
function.

| System | Original |
|---|---|
| Digging, the collapse of slopes, the floor at 17, objects on dug cells | `Explosion.c` `dent_ground` |
| The crystal rack: shift, match, consume (with the bug that leaves one crystal after a recipe of four; the fix is an option) | `SF_Bonus.c` `bonus_addpickup` |
| The 21 recipes (their order matters), awards and limits | `SF_Bonus.c` `crystal_awards[]`, `bonus_*` |
| Crystals as things in the world | `Bonus_Control.c` `bonus_control`, `add_bonus` |
| Fast crystals, megaship, parachutes | `SF_Status.c`, `SF_Bonus.c` |
| Hit counters, chain explosions 2 to 9 frames later, debris that digs and knocks | `Explosion.c`, `Bit_Control.c`, `Graphics_Set.c` |
| Flight: turn, drag, gravity, thrust, ceiling, hill bounce | `Ship_Control.c` |
| Weapons, ground fire, hits, lock, death | `Weapons.c`, `Laser_Control.c`, `Ground_Control.c`, `Collision_Update.c`, `Draw_Land.c`, `Explosion.c` |
| Enemy fighters and wingmen | `Ship_Command.c`, `test_prog.c`, `SF_War.c` |
| Missions, big ships, docking, space | `SF_Control.c`, `SF_Status.c`, `SF_War.c`, `Ship_Control.c` |

- What is not in the original (models, colours, the display, the menu, the modes CLASSIC and MODERN) is marked `// invented:` where it
  touches the rules, so that nobody takes it for the old game.
- **All options off is the original**, frame by frame. A departure becomes an option that changes nothing while it is off: no extra random
  number, no other order.
- **A new system that exists in the original gets its reference first:** a small Python program (`tools/*_sim.py`) written from the C and the
  assembler code, never from our JavaScript. Recorded runs of it lie in `tests/fixtures/`, and the game has to give the same numbers.
  `tools/arm_referee.py` compares the references with the original's own compiled code.
- When a note and the original's code disagree, the code is right: fix the note.

## The clock

The game's logic runs on a **fixed tick of 25 a second**. One tick is one frame of the original, so that every constant counted in frames holds
one to one (life times, timers, a chance of 1 in 2048). How long a frame lasts is our choice: the 3DO made at most 20 a second, 15 in space. Pictures are drawn as fast as the screen shows them, between the last two ticks; on glass never more than sixty a second, and on a device that is too slow every second one (`sf_ladder.js`).

## Randomness

`SF.rng` is the original's `arm_random` with its seeds. Game logic draws from it, on the tick, in the original's order; looks and sound use
`Math.random`. One extra draw in the logic and every flight after it is another one: the tests see it at once.

## Units

- Positions are in cells of the height map, 0 to 256, and wrap. An object cell is 2 x 2 height cells.
- Height `h` in the map stands `(h - 17) / 8` cells over the floor; 17 is the floor and the sea. A slope may not be steeper than 16 steps
  after a dig.
- One cell is 8 units of the scene (`SF.CELL`). A map cell (x, y) with height h is drawn at `X = -8x`, `Z = 8y`, `Y = h - 17`.
- `SF.wrap`, `SF.wrapDelta`: distances across the seam.

## How it grew

World and flight, digging, destruction, crystals, combat (December 14 and 15, 2026) · a look of its own, all planets, the first missions
(December 20) · a set of studio sounds, options for the way it plays, enemy fighters, wingmen, big ships, battles (December 21 and 22) ·
steering, cockpits, a new renderer, new models, space, orders, career (December 22 and 23) · digging without dead spots, the menu
(December 24) · fingers on phones and tablets, a start on LOW with a recommendation, a faster LOW and HIGH, a new ULTRA (December 30 and 31). What each public
version brought stands in the changelog.

## Controls

One table knows every key, mouse button and pad button, and what a finger does on a phone: `demo/js/sf_keys.js`. The page CONTROLS shows it, and every player can change it.
