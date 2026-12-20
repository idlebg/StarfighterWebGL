# NOTICE — rights and licences

Starfighter WebGL is a non-commercial fan project made to study how Star Fighter (3DO, 1995) works. It is not affiliated
with, sponsored by or endorsed by the authors, publishers or rights holders of Star Fighter or Star Fighter 3000.

## What comes from the original game

- `demo/maps/` — the 38 maps (height, object and ground-tile layers), converted byte for byte from
  `SF_Resources/Missions/Maps` of the source release.
- `demo/data/` — object data (hit counts, scores, collision boxes, explosion nodes), mission data (start positions,
  difficulty, defences, titles, flags and timers, scripted ships and flight paths) and destruction recipes, converted from `SF_Resources/Graphics`,
  `SF_Resources/Missions` and `Graphics_Set.c`.
- `demo/js/sf_tables.js` — the trigonometry tables from `SF_Resources/Data`.
- The game rules in `demo/js/` (flight, carving, destruction, crystals, weapons, combat, mission rules, the mothership and
  docking) are re-implementations in
  JavaScript of the original C and ARM assembly. The comments name the original function each part follows.
- `docs/` describes the original code and quotes short pieces of it.

The original source code and resources were made public on 2024-04-24 by Nathan Atkinson with the permission of Andrew
Hutchings, at https://github.com/trapexit/3do-star-fighter. That release carries **no licence text**. All rights in the
original game, its code, data and names stay with their owners. The converted data and the ported rules are included
here for study and preservation, with credit, in the spirit of that release.

If you hold rights in any of this material and want something changed or removed, please open an issue at
https://github.com/idlebg/StarfighterWebGL/issues and it will be dealt with promptly.

No original graphics, models, textures, music, sound or video are included. The original's mission briefing texts are
not included either: the briefings in the menu are written for this remake. The mission titles are the original's.

## What is new

Everything else is made for this remake: the renderer, shaders, procedural materials and models, effects, the sound
synthesiser, the HUD, the menu and its briefing texts, the cockpit and the controls. © 2026 idlebg.com.

The new code is released under the MIT licence in [LICENSE](LICENSE). That licence covers only what is new here. It does not cover the material from the original game listed above: the converted maps and data, and the original rules that the ports follow.

## Third-party software

- **three.js** r158, © 2010–2023 three.js authors, MIT licence. Its licence text is in `demo/vendor/three.LICENSE.txt`.
- **Hash without Sine**, © 2014 David Hoskins, MIT licence (https://www.shadertoy.com/view/4djSRW): the small hash
  functions in the building and ground-cover shaders follow it.

The published formulas used by the shaders are listed in [CREDITS.md](CREDITS.md).
