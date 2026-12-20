# Changelog

What changed in each public build of Starfighter WebGL. `build-info.json` names the build that is in front of you.

## Missions and planets — 2026-12-20

The second public build. The page now opens on a game menu, two of the original's missions can be flown from briefing
to debrief, and every planet type has its own ground, sky and buildings.

### Added

- **A game menu.** Title screen with MISSIONS, FREE ROAM, OPTIONS and HOW TO FLY, a mission list in the original's four
  levels (Training, Easy, Medium, Hard), a briefing with a map, a loading screen, pause (`Esc`) and a debrief with the
  score. Keyboard, mouse and gamepad. Finished missions are remembered by the browser.
- **Mission mode**, ported from the original's mission code: the start-up flags of a mission, the swoop-in at the start,
  every kind of ground tag (targets, weapon bonuses, the defence timer, the mission timer, timed chains, FedNet
  hits, the scanner, the random award), mission completed and mission failed.
- **Two missions, crafted end to end:** *T/1 Rookies Start Here* (find the mothership and dock) and *T/2 Aerial Strike
  Training* (three ground targets). The other 60 are listed in the menu as not built yet, each with what it still needs.
- **The mothership.** She flies her 13-point route, banks into turns, fires her three guns and her missile tube at
  enemies in range and repairs herself. Shoot her too often and she may turn on you; destroy her and the mission is lost.
- **Docking.** Fly into the bay from behind and you are pulled in; fire to launch out again.
- **Objectives on the HUD**: what is left to do, the distance to the mothership, the mission clock, and marks on the
  picture and the tactical map for targets and the mothership.
- **Planets with their own ground.** Warrior (meadow, mud, cobbles), Chemical (cracked slate crust with sulphur, rust
  and maroon sludge), the Death Star (deck plating with lamps and light strips), Ice (wind-packed snow, pale ice on the
  cliffs) and Plastic (glossy green goo) each have their own materials, cliffs, liquid and minimap colours.
- **Nine skies.** Each mission names one: dusk, magenta evening, golden evening, polar blue, yellow smog, the black sky
  of the Death Star with a ringed planet, bright noon, storm, and night with a moon.
- **Buildings for four more sets**, each built on the original's collision boxes: the Earth sea set (carrier, oil rig,
  lighthouse, pier, SAM boat), Chemical (tanks, plants, pipes on trestles), Warrior (castle, church, stone head,
  battlements) and the Death Star and Plastic set (towers, dome, floating guns, conduits). The HUD names every object.
- **Look.** A swell on the open sea. Lit windows show a room behind the glass when you fly close. Cloud shadows follow
  how cloudy the sky is. Glass and wet ground mirror the clouds. A fresh laser dig glows in the planet's own colour:
  lava on Earth, blue-white in the ice, acid yellow on Chemical, molten green on Plastic, white-hot metal on the Death
  Star.
- **Colour grade** option: CLASSIC (the look as it was), NATURAL and CINEMATIC, in the `H` drawer and the menu's options.
- **Links that skip the menu:** `?mission=T/1` starts a mission, `?grade=natural` picks a grade.

### Changed

- The page opens on the menu. FREE ROAM is the earlier demo, unchanged: all 38 maps, no objectives. `?map=NAME` and
  `#NAME` still start a free flight directly.
- Every map loads the object set its mission names. Ten Earth maps therefore show the sea set (carriers, oil rigs,
  offices) where they showed land towers before, and four maps moved to the Warrior, Chemical and Ice looks.

### Fixed

- **Dark horizontal lines across the picture**, most visible low over the sea. The shading pass that darkens corners read
  its depth picture between two rows and drew a dark row on far flat ground every few dozen pixels.
- A thin dashed line of sky along the edge of the detailed ground near the camera.
- The shape of the sea bed no longer shows as shade on the water; boats and piers now darken the water at their foot.

### Still missing

- Enemy fighters, friendly wingmen, the other big ships, vehicles, satellites and the 12 space missions. That is why
  only two missions are complete.
- Mission mode is not yet replayed against a reference program frame by frame, unlike flight, carving, destruction,
  crystals and combat. It is covered by its own tests of what the original code says must happen.
- Proper sound.

The development workspace ran 12,568 automated checks for this build.

## First public build — 2026-12-20

- All 38 original maps in free flight, each with the start, difficulty and defences of the mission that uses it.
- Ported from the original source: the flight model, terrain carving, the destruction chain, the crystal rack with its
  21 recipes, every weapon, ground fire, hits and damage, lock-on, death and respawn.
- A new look made in the browser: twin-sun sky, water with a mirror, carved ground that glows and cools, explosions,
  building models for the Earth set, a cockpit, a HUD and a tactical map.
- Mouse flight, keyboard and gamepad; three graphics presets; a photo key.
- `StarfighterWebGL.html`: the whole game in one file for offline play.
