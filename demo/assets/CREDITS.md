# CREDITS — where the demo's look comes from

idleStarF is a non-commercial study demo of Star Fighter (3DO, 1995). The game logic is ported from the original
source (trapexit/3do-star-fighter); everything listed here is **invented look**, not original game data.

## Antigravity build (M1.5 "Art")

Source: `source/antigravity/` — a separate WebGL2 take on the same idea, made in Google Antigravity for this
project (zero dependencies, all assets procedural). Reused under the project's own terms. What came from it, and
what changed (details: `docs/ANTIGRAVITY_ANALYSIS.md`):

| Demo file | From | How |
|---|---|---|
| `js/sf_ag.js` | `src/math.js` (clamp, lerp, smoothstep, mulberry32, mat4 create/multiply) | copied |
| `js/sf_textures.js` | `src/textures.js` (9 procedural 512² materials + Sobel normal/roughness maps) | generators copied; upload rewritten for three.js; `genPad` added |
| `js/sf_meshbuilder.js` | `src/mesh_builder.js` | copied; `upload(gl)` → `toGeometry()` |
| `js/sf_gfx.js` | `src/shaders.js` (common light/fog/PCF chunk, sky, model), `src/postfx.js` (bloom + ACES), `src/main.js` (texel-snapped shadow pass), `src/config.js` (`ATMOS`, `SHADOWS`) | ported to three.js `ShaderMaterial`s / render targets; heights shifted to our floor; suns turned to the spawn view |
| `js/sf_terrain_shader.js` | `src/shaders.js` (terrain, water) | ported; periodic UVs for the wrap; magma from the burn map; S_MAP pads instead of roads |
| `js/sf_models_ship.js` | `src/models_ship.js` (fighter, exhaust plume, missile, hardpoints) | copied; scaled to the M1 ship size |
| `js/sf_models_buildings.js`, `js/sf_objects.js` | `src/models_buildings.js` (pyramid dome, highrise, radar bunker, power core, rubble, apron) | copied + procedural stand-ins in the same style for the other `EL_*` types; placed from `P_MAP` |
| `js/sf_fx.js` | `src/particles.js`, `src/shaders.js` (billboard, beam), `src/weapons.js` (laser look), `src/ship.js` (contrails) | ported to three.js |
| `js/sf_audio.js` | `src/audio.js` (Web Audio synth) | copied |
| `js/sf_ui.js`, `css/sf_ui.css` | `src/ui.js`, `src/styles.css`, `index.html` (HUD, compass, tactical map) | look ported, fed with our data |
| `js/sf_game.js` `undermine()` (M6 director's cut, off by default) | `src/buildings.js` `onTerrainCarved`, `src/config.js` `UNDERMINE_THRESHOLD` 6 | the rule and threshold only, re-implemented on the original map heights |

### After the look polish run (2026-12-15)

Most of the M1.5 look was rewritten for the project (no new assets, nothing downloaded). Still from Antigravity: `sf_ag.js`,
`sf_meshbuilder.js`, the fighter's geometry, the audio synth, the HUD and tactical-map layout, the burn map idea, and the
structure of the model material, light camera and particle pools. New and made here: `sf_matgen.js`, `sf_fields.js`,
`sf_post.js`, `sf_scatter.js`, the sky, water, terrain and model shading, `sf_fx.js`, `sf_textures.js` and every building
model (built on the collision boxes decoded from the original's data files).

Published formulas used (look 3 added AgX by Troy Sobotka in the short fit by Benjamin Wrensch, for the optional
"cinematic" grade, and interior mapping after Joost van Dongen, 2008, for the lit rooms): the ACES fit by Stephen Hill (RRT + ODT approximation), the oblique near plane by Eric Lengyel,
GGX, interleaved gradient noise (Jorge Jimenez), the 13-tap bloom downsample (Jimenez, 2014), "Hash without Sine"
(David Hoskins, 2014, MIT licence: the hashes in the model and scatter shaders).

### After the phase 2 run (2026-12-20): the menu, the mothership

Our own, nothing reused or downloaded: the front end (`js/sf_frontend.js`, `css/sf_menu.css`: layout, wording and the
briefing texts are written for this demo; the mission titles and the menu's flow are the original game's), the
briefing map (drawn at runtime from the height map), and the mothership's model (`js/sf_bigship_view.js`, built on
the collision boxes of the original's ships record 33, like the buildings; shapes, colours and lights invented). The
fonts are the system's (Bahnschrift / Segoe UI / the browser's sans-serif fallback): no font file is shipped.

## Third-party

| Asset | Author | Licence | Notes |
|---|---|---|---|
| three.js r158 (`vendor/three.min.js`) | three.js authors | MIT (`vendor/three.LICENSE.txt`) | UMD build, unchanged |

No image, model, font or sound files are used: every texture, model and sound is generated at runtime.
