# Notes on the original game

These notes were written while reading the released source of Star Fighter (3DO, 1995). They describe how the original
works; the remake in `demo/` follows them.

| File | Subject |
|---|---|
| `01-world-and-maps.md` | Map layers, coordinates, the wrap-around world, planets, object ids |
| `02-terrain-deformation.md` | How terrain carving works (`dent_ground`) |
| `03-structures-and-destruction.md` | Hit points, chain explosions, debris, mission object tags |
| `04-crystal-powerups.md` | The crystal rack: drops, physics, matching, the full recipe table |
| `05-flight-weapons-damage.md` | Flight model, weapons, collisions, damage and downgrades |
| `06-source-map.md` | Which original file does what |
| `07-quirks-and-dead-code.md` | Bugs, disabled features, cheat words |
| `08-missions-ships-docking.md` | How a mission starts and ends, its flags and ground tags, scripted ships, big ships, docking |
| `missions.md` | All 62 missions with planet and map |
| `maps/` | Preview images of the 38 maps (green = land by height, blue = floor or sea, red = objects) |
| `ART_DIRECTION.md` | The look of the remake: light, ground, water, effects, presets |

Paths in these notes:

- `source/final_code/...` and `SF_Resources/...` are files of the original release
  ([trapexit/3do-star-fighter](https://github.com/trapexit/3do-star-fighter)); it is not copied here.
- `demo/...` is in this repository.
- `tools/...`, `tests/...` and `docs/ai/...` belong to the private development workspace this repository is generated
  from (reference programs, converters, the test suite and work records) and are not included.
