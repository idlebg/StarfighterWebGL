# Notice: rights and licences

Starfighter WebGL is a remake and a non-commercial fan project, made for fun and to learn how Star Fighter (3DO, 1995) works. It is not
affiliated with, sponsored by or endorsed by the authors, publishers or rights holders of Star Fighter or Star Fighter 3000. The original game
itself is not part of this repository and cannot be played with it.

## What comes from the original game

- `demo/maps/`: the maps (heights, objects, kinds of ground), converted byte for byte from `SF_Resources/Missions/Maps` of the source release;
  the four maps of space have no heights in the original and are laid out from its mission data.
- `demo/data/`: object data (hit counts, scores, collision boxes, points where things explode), mission data (start positions, difficulty, defences,
  **titles**, flags and timers, scripted ships and their paths) and destruction recipes, converted from `SF_Resources/Graphics`,
  `SF_Resources/Missions` and `Graphics_Set.c`.
- `demo/js/sf_tables.js`: the trigonometry tables from `SF_Resources/Data`.
- The rules of the game in `demo/js/` (flight, digging, destruction, crystals, weapons, combat, fighters, wingmen, missions, big ships, docking,
  space) are written anew in JavaScript after the original C and ARM assembly. The comments name the original function each part follows.
- The reference programs `tools/*_sim.py` are written after the same code in Python, and the recorded runs in `tests/fixtures/` come from them.
- `docs/` and `workshop/exact/` describe the original's code and quote short pieces of it.

The original source code and resources were made public on 2024-04-24 by Nathan Atkinson with the permission of Andrew Hutchings, at
https://github.com/trapexit/3do-star-fighter. That release carries **no licence text**. All rights in the original game, its code, data and names
stay with their owners. The converted data and the ported rules are included here for study and preservation, with credit, in the spirit of that
release.

If you hold rights in any of this material and want something changed or removed, please open an issue at https://github.com/idlebg/StarfighterWebGL/issues and it will
be dealt with promptly.

**Not included:** any picture, texture, 3D model, music, sound, voice or video of the original, and its briefing texts. The briefings here are
written for this remake; the mission titles are the original's.

## What is new

Everything else is made for this project: the renderer, shaders, materials and models, effects, **all sounds** (`demo/data/sfx_*.js`, the WAV files in
`workshop/sounds/` and on the release page), the display, the menu and its texts, the cockpits, the controls, the modes CLASSIC and MODERN,
the guide and the workshop pages, the tests and tools. © 2026 idlebg.com.

The new code, the sounds, the pictures and the texts are released under the MIT licence in [LICENSE](LICENSE). That licence covers only what is
new here. It does not cover the material from the original game listed above: the converted maps and data, and the original rules that the
ports follow.

## Third-party software

- **three.js** r158, © 2010–2023 three.js authors, MIT licence. Its licence text is in `demo/vendor/three.LICENSE.txt`.
- **Hash without Sine**, © 2014 David Hoskins, MIT licence (https://www.shadertoy.com/view/4djSRW): the small hash functions in the building and
  ground shaders follow it.

The published formulas used by the shaders are listed in [CREDITS.md](CREDITS.md). Platinum Notes, the program that remastered part of the
sounds, is a product of Mixed In Key; two preset files for it are in `docs/audio/platinum_notes/`, the program is not.
