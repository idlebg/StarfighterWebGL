# The picture

[Workshop](../README.md) · [The sounds](../sounds/README.md) · [How exact it is](../exact/README.md) · [Ships and buildings](../models/README.md) · **The picture**

How a picture of the game is made: light, land, sea, clouds, weather, fire, the lines of the display and space. The page draws with [three.js](https://github.com/mrdoob/three.js) in WebGL 2. There is no image file behind it: sky, rock, clouds and smoke are computed on your graphics card.

<img src="bands.jpg" alt="One landscape in five leaning bands: wires, coloured directions, plain colours, light on grey, and the finished picture with rock, a tree and water" width="100%">

**On this page:** [One picture in fifteen steps](#one-picture-in-fifteen-steps) · [The order of the work](#the-order-of-the-work) · [Light](#light) · [Land](#land) · [Fresh rock](#fresh-rock) · [Sea](#sea) · [Plants](#plants) · [Clouds](#clouds) · [Weather](#weather) · [Fire and smoke](#fire-and-smoke) · [The lens](#the-lens) · [The lines of the display](#the-lines-of-the-display) · [Space](#space) · [0.2.0 and now](#020-and-now) · [1.0.0-rc.1 and 1.0.0-rc.2](#100-rc1-and-100-rc2) · [LOW, HIGH and ULTRA](#low-high-and-ultra) · [What it costs](#what-it-costs) · [Try it, change it](#try-it-change-it) · [What is weak](#what-is-weak)

## One picture in fifteen steps

<img src="steps.jpg" alt="Fifteen small pictures of the same bay with a submarine and a ship that shoots: triangles, colours, directions, distances, the shadow map, sunlight, skylight, glowing rock, all light on grey, the mirror, clouds, haze, glow, the scene before the tones, and the finished picture" width="100%">

These are not drawings. They are what the graphics card works with on its way to one picture, taken out in the middle. Some of them exist only for a moment inside one step; there the tool lets the shader stop early.

- **1 to 4** are the bare facts: the shape, the colour of every thing, which way it looks, how far away it is.
- **5 to 9** are the light. The sun looks at the scene first and notes what it sees (5); what it does not see lies in shadow (6). To that comes the light of the sky (7) and of everything that glows (8).
- **10 to 13** are made beside the scene and laid over it: the mirror for the water, the clouds, light and mist in the air, the glow round bright things.
- **14 and 15**: all of it together, first as the card computes it, then as an eye would see it.

[tools/picture_steps.js](../../tools/picture_steps.js) takes them for any place on any map, without a change to the game.

## The order of the work

<img src="order.png" alt="A list of thirteen steps from the land and the far sky over shadows, mirror, scene, clouds and haze to glow, tones and display, with what LOW, HIGH and ULTRA do in each" width="100%">

The steps stand in `drawFrame` in [sf_gfx.js](../../demo/js/sf_gfx.js) and in `render` in [sf_post.js](../../demo/js/sf_post.js). Much of the speed comes from what is *not* done. The shade of the hills is only computed again when the ground was dug or the sun has moved. The mirror rests while no water is in sight. The far sky is painted in strips, one in every third picture.

## Light

One function lights land, buildings and ships alike: `shade()` in [sf_light.js](../../demo/js/sf_light.js). So a wall and the ground under it always fit together. Leaves and water have smaller ones, made of the same parts. It adds up three things:

- **The sun.** Three kinds of shade can stand in its way: the hills, the things on them, and the clouds.
- **The sky.** Its light is gathered from the very sky you see. That is why a shadow is blue on Ice and reddish on Plastic.
- **Small lights.** Engines, shots, fires, lamps, hot rock. LOW takes the 4 strongest, HIGH 12, ULTRA 250.

ULTRA also knows the picture before this one. From it comes the light that a sunny wall throws on its neighbour, and what smooth hulls mirror ([sf_taa.js](../../demo/js/sf_taa.js)).

<img src="hours.jpg" alt="The same bay of the Warrior world at six hours: mist at 6:20, a clear morning, bright noon, a golden evening, blue dusk and night with lit windows" width="100%">

Every world has one row in a table with its sun, sky, haze and clouds: `SF.SKY_LOOK` in [sf_sky.js](../../demo/js/sf_sky.js). The hour turns the sun along its path and mixes the colours again. The bay above is one row of that table at six hours.

## Land

The land of 1995 is a map of 256 by 256 heights, one every 16 metres. That is what the rules know: where a ship hits the ground, and what a laser takes away. It must stay as it is. So everything finer is laid over it for the eye only.

<img src="land.jpg" alt="One mountain four times: the plain heights of 1995, the relief laid over them, the colours of rock and grass, and the finished picture in the light with plants" width="100%">

1. The heights, as the rules know them.
2. Each world has its own geology: gullies that run together, hard and soft beds, cracks, drifts of snow, plates of steel. The graphics card bakes it into two large pictures of the whole world, with a point for every metre on ULTRA and for every two on HIGH. Where you dig, that piece is baked again. ([sf_geology.js](../../demo/js/sf_geology.js))
3. From the relief follows what lies where: rock on steep walls, rubble at their foot, soil and grass where it is flat. ([sf_ground.js](../../demo/js/sf_ground.js))
4. Light, haze and plants.

One rule holds all of this in check: the ground you see lies on the ground that counts, or up to 1.6 metres under it, never above it. You cannot hit what is not there. Only far away, where nobody can touch it, ULTRA lets ravines and spurs grow to three and a half times their depth. Without that a mountain a kilometre off was a smooth cone.

LOW and HIGH do not work all of this out in every picture. The shader of HIGH paints the whole world once, from above, into large pictures of colour, slope and gloss. LOW looks its whole ground up there, with fine grain added near the ship; HIGH only what is farther away, and near the ship it still works out every pixel, as ULTRA does everywhere. That is why LOW has the same rock, ice and crusts as HIGH, and its ground takes an eighth of the time it took before. ([sf_lowland.js](../../demo/js/sf_lowland.js))

## Fresh rock

Where a laser digs, the rock is hot. It glows in the colours of its world, throws light on the walls beside it, and cools within seconds.

<img src="rock.jpg" alt="The ship digs into mountains of five worlds: orange rock on Earth and Warrior, blue on Ice, yellow-green on Chemical, green on Plastic; the last picture shows Earth four seconds later, when the rock has cooled and glows no more" width="100%">

The heat is a map of its own, one number for every cell that was hit. The shader opens the cracks of the crust with it ([sf_ground.js](../../demo/js/sf_ground.js)); embers, crumbs and shimmer come from [sf_rush.js](../../demo/js/sf_rush.js).

## Sea

<img src="sea.jpg" alt="Left: waves with white foam run up a beach before a castle. Right: the ship, far ahead and low over the open sea, has left a trail of spray and a wake" width="100%">

The water moves as the sum of many waves, long ones and short ones, each as fast as such a wave is on deep water. Near an open shore the swell comes closer together, rises, breaks and runs up the sand. In a quiet bay it does not. And there is a window of water round the camera that remembers: the wake of your ship, rings of shots, foam that drifts, sand that dries. All of it is in [sf_water.js](../../demo/js/sf_water.js). On ULTRA it is a whole spectrum of waves, and rays look for what each small mirror shows: ships, piers, hills, clouds, lit windows. Its foam lives on a map of the whole world, and in the shallows you see the bed, with weed, stones and the nets of light that the waves throw. LOW has a flat sea with the sky in it.

## Plants

Trees grow from a seed: trunk, boughs, twigs, and cards of leaves on the twigs. The leaves are painted one by one on the graphics card when the first map begins. Far away a whole tree is one card with sixteen baked views of itself, 32 on ULTRA. Which plants a world has, how high and how dense, is one table in [sf_plants.js](../../demo/js/sf_plants.js). Where they stand follows from the relief ([sf_flora.js](../../demo/js/sf_flora.js)), and the blades of grass near you are in [sf_grass.js](../../demo/js/sf_grass.js). Wind bends them, and so does a ship that passes low.

## Clouds

<img src="clouds.jpg" alt="Left: the ship over a field of white clouds above the sea. Right: between large clouds in an orange evening, with rays of the sun" width="100%">

They are not pictures on a dome. They have a volume, and you can fly through them. A map says how high a cloud stands over every place, noise makes its billows and torn edges, and a second volume holds how much light reaches every spot inside. Then every point of the picture is a walk through the air: in up to 72 steps on LOW, 96 on HIGH, 220 on ULTRA. Their shade lies on land and sea, and on ULTRA your engine lights them from inside. ([sf_air.js](../../demo/js/sf_air.js))

## Weather

<img src="weather.jpg" alt="The same place in six kinds of weather: clear, clouds, haze, sun and rain, rain, and a storm with lightning inside the clouds" width="100%">

In free roam you choose the hour and the weather, in your own battles the hour. Rain makes the ground dark and wet, and lightning lights the clouds from inside before it is heard. On Ice it snows instead. The original has no weather. ([sf_weather.js](../../demo/js/sf_weather.js))

## Fire and smoke

<img src="blast.jpg" alt="A mega bomb in five moments: a ball of fire at 0.1 seconds, a larger one with flying pieces over a wall of dust, a rolling cap of fire over dark smoke, a mushroom, and a tall dark cloud over the dust after 3.2 seconds" width="100%">

A mega bomb in five moments. A puff of smoke is a small real cloud: when the game starts, four kinds of puffs are computed at sixteen moments of their life, each lit from six sides ([sf_fire.js](../../demo/js/sf_fire.js)). In the picture those six are mixed by where the light comes from, so smoke has a bright and a dark side under every sun. The recipes, when which puff flies where, are in [sf_blasts.js](../../demo/js/sf_blasts.js). They fit the place: over the sea a blast throws water, and on Darkworld, where there is no air, it flies apart without a cloud.

On ULTRA a blast is more than puffs: a body of gas. After the start the graphics card works out seven of them in small pieces while you fly, a ball of fire, a column of smoke, a wall of dust, water thrown up, and each is lit by the sun and by its own fire and throws a shadow. Until they are ready, far away and for small things, the puffs do the work.

## The lens

The scene is computed in light, not in colours: the disc of the sun is hundreds of times brighter than a dark wall, and no screen can show both. The last steps make a picture of that: an eye that opens and closes slowly, a soft glow round what is bright, a tone curve, and the colours of the world. ([sf_post.js](../../demo/js/sf_post.js)) In the options you choose between three moods of colour: CLASSIC, NATURAL and CINEMATIC.

## The lines of the display

<img src="lines.jpg" alt="Four looks of the display over the same moment of a fight: GLASS, TACTICAL, SLIM and CLEAN, each with thin lines of light" width="100%">

Everything on the display is a stroke of light, letters too, as in the display of a real aircraft. A stroke is *added* to the picture. Over snow or a bright sky, where that would not be seen, the same stroke turns dark. Which of the two is decided for a whole word, never for half a letter. The pen is [sf_pen.js](../../demo/js/sf_pen.js), the instruments are in [sf_visor.js](../../demo/js/sf_visor.js) and [sf_visor_draw.js](../../demo/js/sf_visor_draw.js).

## Space

<img src="space.jpg" alt="Four skies of space with drifting rocks: a violet nebula, green veils, a burning planet, and a black hole with a bright disc" width="100%">

Each of the eleven missions in space has its own sky, and the battle in space another one. Gas, stars, suns and worlds are drawn once when the map begins; a picture only shows them. On ULTRA they move: the near half of the gas drifts before the far one, a sun has a crown that streams, and the worlds turn, with storms, lightning on their night side and a ring that throws its shadow. The light on the hulls comes from the same sky. In 1995 it was black with dots, so all of this is my invention. ([sf_space_sky.js](../../demo/js/sf_space_sky.js); the dust between the rocks: [sf_space_belt.js](../../demo/js/sf_space_belt.js))

## 0.2.0 and now

The same places in the second early build and in this version, on ULTRA.

| 0.2.0 | now |
|---|---|
| <img src="pairs/canyon-020.jpg" alt="A canyon dug with the laser, version 0.2.0: a dark brown gorge seen from behind the ship" width="100%"><br>the canyon, 0.2.0 | <img src="pairs/canyon-now.jpg" alt="A canyon dug with the laser, this version: the same gorge with layers of red and yellow rock in clear light" width="100%"><br>the canyon, now |
| <img src="pairs/warrior-020.jpg" alt="The coast of the Warrior world, version 0.2.0: a violet sky over a flat teal sea and pale towers" width="100%"><br>the coast of the Warrior world, 0.2.0 | <img src="pairs/warrior-now.jpg" alt="The coast of the Warrior world, this version: a blue sky with clouds, bright shallow water and castles with torches" width="100%"><br>the coast of the Warrior world, now |
| <img src="pairs/deck-020.jpg" alt="The deck of Darkworld, version 0.2.0: a dark grey floor with a bright pink rail" width="100%"><br>the deck of Darkworld, 0.2.0 | <img src="pairs/deck-now.jpg" alt="The deck of Darkworld, this version: a deck full of machines and plates under a large ringed planet" width="100%"><br>the deck of Darkworld, now |
| <img src="pairs/snow-020.jpg" alt="A valley on Ice, version 0.2.0: a smooth white valley under a violet sky" width="100%"><br>a valley on Ice, 0.2.0 | <img src="pairs/snow-now.jpg" alt="A valley on Ice, this version: snow with hard beds of blue ice, a frozen lake and deep shadows" width="100%"><br>a valley on Ice, now |
| <img src="pairs/islands-020.jpg" alt="The oil rig and the islands, version 0.2.0: a violet sky, a flat dark sea and simple buildings" width="100%"><br>the oil rig and the islands, 0.2.0 | <img src="pairs/islands-now.jpg" alt="The oil rig and the islands, this version: white clouds, real waves, a detailed rig and a warship that burns" width="100%"><br>the oil rig and the islands, now |
| <img src="pairs/storm-020.jpg" alt="A valley in the hills, version 0.2.0: dry rock under a violet sky" width="100%"><br>a valley in the hills, 0.2.0 | <img src="pairs/storm-now.jpg" alt="The same valley in this version: a storm with grey clouds, rain and wet green hills" width="100%"><br>the same valley, now in a storm |
| <img src="pairs/tower-020.jpg" alt="A tower of the academy, version 0.2.0: a plain grey tower with yellow windows" width="100%"><br>a tower of the academy, 0.2.0 | <img src="pairs/tower-now.jpg" alt="A tower of the academy, this version: a tower of rusty steel and glass with a sky that is mirrored in it" width="100%"><br>a tower of the academy, now |
| <img src="pairs/sunset-020.jpg" alt="The islands in the evening, version 0.2.0: a pink sky with a narrow light on the water" width="100%"><br>the islands in the evening, 0.2.0 | <img src="pairs/sunset-now.jpg" alt="The islands in the evening, this version: a golden evening with clouds and a wide path of light on the water" width="100%"><br>the islands in the evening, now |

## 1.0.0-rc.1 and 1.0.0-rc.2

A week lies between the two release candidates, and in it the picture was worked over once more, for both ends: LOW for weak devices, ULTRA without any limit. The same moments in both versions.

**LOW.** Its ground is no longer worked out in a plain way of its own: the shader of HIGH paints it once, and LOW looks it up (see [Land](#land)). Your own ship has its new hull.

<img src="rc2-low.jpg" alt="Four places on LOW in 1.0.0-rc.1 and in 1.0.0-rc.2. The deck of Darkworld: a dull grey floor, then plates, grids and lines of light. A canyon: smooth walls, then beds and cracks. A valley on Ice: bare snow, then a frozen lake with cracks. A hill on Chemical: flat colours, then crusts and pools" width="100%">

**ULTRA.** A sea with waves that mirrors what stands round it, gas in the sky of space, mountains with ravines, blasts that are bodies of gas with a wall of dust.

<img src="rc2-ultra.jpg" alt="Four moments on ULTRA in 1.0.0-rc.1 and in 1.0.0-rc.2. The coast of Warrior: a smooth sea, then waves and foam. Space: a black sky, then veils of gas. Mountains behind a bay: smooth, then with ravines. A base that blows up: puffs of smoke, then balls of fire and a wall of dust" width="100%">

Where ULTRA hardly differs: over the islands from high up, in a canyon, at the towers, on Darkworld.

## LOW, HIGH and ULTRA

<img src="quality.jpg" alt="The bay of the first picture on LOW, HIGH and ULTRA, and below two parts of it near by: the hill with trees, and the submarine in the water" width="100%">

Everybody starts on LOW. It leaves out what costs most: depth in the ground near the ship, the mirror in the sea, the beams of light in the haze, most of the small lights. While you look at the menu, the page measures your graphics card and says which level should run smoothly on it. The choice stays yours: only a graphics card that stops or refuses a level makes the game go one lower, and it says so. ([sf_fit.js](../../demo/js/sf_fit.js)) ULTRA may cost what it wants.

You can change it in the options at any time. When a computer or a phone is still too slow, LOW and HIGH give way in small steps: first what you see least, like the plants far away, then some sharpness, and at the very end the page draws only every second picture. When there is room again, it takes them back. ULTRA gives nothing away. ([sf_ladder.js](../../demo/js/sf_ladder.js))

## What it costs

<img src="cost.png" alt="Bars with the milliseconds for one picture at 1920 by 1080. On a GeForce GTX 1070: 3 to 4 on LOW, 6 to 7 on HIGH, 66 to 107 on ULTRA. On the slowed-down chip of an office computer: LOW 19 to 26 where the version before needed 40 to 44, HIGH 45 to 56" width="100%">

Sixty pictures a second leave 16.7 milliseconds for each. On the GeForce GTX 1070, LOW and HIGH stay far below that. ULTRA does not: it takes ten to fourteen times as long as HIGH, which is 9 to 15 pictures a second on this card. ULTRA is the level without a limit, for a very strong card.

The right half is the other end: the graphics chip inside the processor of an office computer (Intel UHD 770), with the page slowed down four times, to stand for an old desktop. In 1.0.0-rc.1 LOW needed 40 to 44 milliseconds there, now 19 to 26; HIGH went from 100 to 46 over the academy. In the window of a phone, 844 by 390 points and with the limits of a phone's graphics chip, LOW takes 14 to 18 milliseconds on that chip.

**Please read this with care.** It is one computer and one browser, Chrome. The slowed-down chip is a stand-in, not an old computer, and the window of a phone is not a phone. The RTX 4090 that the first version was measured on has not been measured again. If you try it on your device, tell me: `node tools/frame_times.js` prints the same table for your computer.

Memory and patience: ULTRA asks the graphics card for 3.4 GB, HIGH for 1.1, LOW for 0.4. A change to HIGH in the middle of a flight takes about six seconds the first time on the office chip, a change to ULTRA about eleven on the GTX 1070. And the start: on the stand-in for an old desktop the first mission flies four seconds after the page was opened, on LOW. In 1.0.0-rc.1 it was eight.

## Try it, change it

- **Look at a place.** `demo/index.html?scene=look-canyon` opens one of the test places; `python tools/screens.py --list` names them all, and `python tools/screens.py --gpu --look` takes a picture of each.
- **Look into a picture.** `node tools/picture_steps.js out --map ICE_MININGST --eye 90,34,3 --at 90,20,2` makes the fifteen steps of another place.
- **Change a world.** Its sky is one row in `SF.SKY_LOOK`, its clouds one in `SF.AIR_LOOK` ([sf_sky.js](../../demo/js/sf_sky.js)), its rock one in `SF.GEOLOGY` ([sf_geology.js](../../demo/js/sf_geology.js)), its plants one in `FLORA` ([sf_plants.js](../../demo/js/sf_plants.js)). Save, reload, look.
- **Rules of the look**, and which script makes what: [docs/ART_DIRECTION.md](../../docs/ART_DIRECTION.md). How the scripts hang together: [docs/dev/ARCHITECTURE.md](../../docs/dev/ARCHITECTURE.md).
- After a change of a shader, `node tools/quality_try.js` says whether it still works on all three qualities.

Two promises that every change should keep. The look only reads the rules and never changes them. And the page works from a double-click, without a server and without the net.

## What is weak

This is an invitation. The points stand in the [list of tasks](../../docs/dev/TASKS.md) as T-060 and T-064.

- Buildings are the one large thing the new picture of 1.0.0-rc.2 did not touch: facades without depth, the same room behind many windows.
- A meadow seen from a height is still a carpet.
- Mirrors know only what is in the picture, and fall back to the sky at its edge. Lamps throw shade only on ULTRA, and only from things that are in the picture.
- Smoke right before the camera leaves a grey film. Dotted noise at ridges in fast flight. Streaks in the canyon on HIGH.
- LOW's sea is a plane: no swell, no mirror.
- ULTRA takes a lot of memory and of time: in the biggest fight the gas of the blasts alone is 52 of 130 milliseconds on a GTX 1070.
- Not looked at closely: the photo mode with the new clouds, lightning inside them, blasts on Chemical and Warrior, Darkworld and Plastic at other hours.
- Nobody has flown it by hand on a phone since the new picture, in Firefox or in Safari.

---

[Workshop](../README.md) · [The sounds](../sounds/README.md) · [How exact it is](../exact/README.md) · [Ships and buildings](../models/README.md) · **The picture**
