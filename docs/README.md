# docs: how the original works, and how this game is built

**How the original works.** Written while reading the released source of Star Fighter (3DO, 1995); the remake in `demo/` follows it.

| File | Subject |
|---|---|
| [01-world-and-maps.md](01-world-and-maps.md) | Map layers, coordinates, the world that wraps, planets, object ids |
| [02-terrain-deformation.md](02-terrain-deformation.md) | How digging works (`dent_ground`) |
| [03-structures-and-destruction.md](03-structures-and-destruction.md) | Hit points, chain explosions, debris, mission tags |
| [04-crystal-powerups.md](04-crystal-powerups.md) | Crystals: drops, physics, matching, the whole recipe table |
| [05-flight-weapons-damage.md](05-flight-weapons-damage.md) | Flight model, weapons, collisions, damage |
| [06-source-map.md](06-source-map.md) | Which original file does what |
| [07-quirks-and-dead-code.md](07-quirks-and-dead-code.md) | Bugs, disabled features, cheat words. The nicest ones: [workshop/exact](../workshop/exact/README.md) |
| [08-missions-ships-docking.md](08-missions-ships-docking.md) | How a mission starts and ends, flags and tags, big ships, docking |
| [missions.md](missions.md) | All 62 missions with planet and map |
| [maps/](maps/) | Small pictures of the maps (green: land by height, blue: floor or sea, red: objects) |

**How this game is built.**

| File | Subject |
|---|---|
| [BUILD_DEMO.md](BUILD_DEMO.md) | The few decisions everything rests on, and what "faithful" means |
| [ART_DIRECTION.md](ART_DIRECTION.md) | The look: light, ground, water, effects, models, display, qualities |
| [audio/README.md](audio/README.md) | How the sounds are made and checked, with every command |
| [dev/](dev/README.md) | Architecture, contracts, commands, open tasks |

Names like `Explosion.c` or `SF_Resources/...` are files of the original's release,
[trapexit/3do-star-fighter](https://github.com/trapexit/3do-star-fighter). It is not copied here; `source/final_code/` is what
`tools/mkfinal.py` makes from it.

---

[The front page](../README.md) · [The player's guide](../guide/README.md) · [The workshop](../workshop/README.md) · [For whoever builds on it](../AGENTS.md)
