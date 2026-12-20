# CREDITS

## The original game

| | |
|---|---|
| **Star Fighter 3000** (Acorn Archimedes, 1994) | developed and published by Fednet Software |
| **Star Fighter** (3DO, 1995), the version this remake follows | developed by Tim Parry and Andrew Hutchings |

## The source release that made this possible

**[trapexit/3do-star-fighter](https://github.com/trapexit/3do-star-fighter)** — the complete source code and resources
of the 3DO game.

- Made available by **Nathan Atkinson** with permission by **Andrew Hutchings** on 2024-04-24.
- Requested by the 3DO community member **shaun_3dohd**.
- Hosted and prepared (line endings converted, history kept) by **trapexit** (Antonio SJ Musumeci), who also maintains
  the [3do-devkit](https://github.com/trapexit/3do-devkit).

What this project took from it:

| Here | From the release |
|---|---|
| The 38 maps in `demo/maps/` | `SF_Resources/Missions/Maps/<planet>/<variant>/{H_MAP, P_MAP, S_MAP}` |
| Object data in `demo/data/graphics_*.js` | `SF_Resources/Graphics/<planet>` |
| Mission data in `demo/data/missions.js` (start, flags, timers, ground tags, scripted ships, flight paths) | `SF_Resources/Missions/<set>/MISS_n` |
| Destruction recipes in `demo/data/recipes.js` | `Graphics_Set.c` |
| Trigonometry tables in `demo/js/sf_tables.js` | `SF_Resources/Data/Cosine`, `Tangent` |
| The game rules in `demo/js/` | the C and ARM assembly sources (each port names its original function) |
| The notes in `docs/` | read from the code |

## Software

| | | |
|---|---|---|
| [three.js](https://github.com/mrdoob/three.js) r158 | three.js authors | MIT licence (`demo/vendor/three.LICENSE.txt`), unchanged UMD build |

## Published methods used in the shaders

- ACES tone-mapping fit (RRT + ODT approximation) by Stephen Hill
- AgX tone mapping by Troy Sobotka, in the short fit by Benjamin Wrensch (the optional "cinematic" colour grade)
- Interior mapping by Joost van Dongen (the rooms behind lit windows)
- Oblique near-plane clipping for the water mirror by Eric Lengyel
- GGX specular highlights
- Interleaved gradient noise and the 13-tap bloom downsample by Jorge Jimenez
- "Hash without Sine" by David Hoskins (MIT licence)

## The remake

Made by **idlebg.com**.

It was written with AI coding tools, directed and tested by a person: **Claude Code** (Anthropic; Claude Opus 5.5 and
Claude Fable 5.2) for the research, the ports, the reference programs, the tests and the final look, and **Google
Antigravity** for a first art build whose fighter model, mesh builder, sound synthesiser and HUD layout are still in use.

No image, model, font or sound files are used: every texture, model and sound is generated when the page loads.

Thank you to everyone who kept the original alive and chose to share its source.
