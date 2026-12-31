# Ships and buildings

[Workshop](../README.md) · [The sounds](../sounds/README.md) · [How exact it is](../exact/README.md) · **Ships and buildings** · [The picture](../picture/README.md)

There is no model file in this game. Every tower, fighter, cruiser and station is made by code while the page loads, and so is every picture on them. All of it together is 29 scripts and 1.2 MB of text. The shapes and colours are my own. What comes from the data of 1995 is where a thing can be hit, and how large it is.

<img src="steps.jpg" alt="Six times the same tower in a row, from three plain orange boxes on the left to the finished tower with windows, floors, roofs and a mast on the right" width="100%">

**On this page:** [From a box to a tower](#from-a-box-to-a-tower) · [The kit](#the-kit) · [The surface](#the-surface) · [What you see and what is hit](#what-you-see-and-what-is-hit) · [Four levels of detail](#four-levels-of-detail) · [The player's ship](#the-players-ship) · [Fighters](#fighters) · [Cruisers](#cruisers) · [The mothership](#the-mothership) · [Stations](#stations) · [The buildings of the worlds](#the-buildings-of-the-worlds) · [Make your own](#make-your-own) · [What is weak](#what-is-weak)

## From a box to a tower

The picture above is one tower, taken apart.

1. **The boxes of 1995.** The original's data lists, for every kind of building, the boxes that a shot or a ship can hit. This kind has three. They say how wide and how high the tower may be.
2. **Rooms.** Six blocks of glass, each with its own grid. Behind every pane is a room: a floor, a back wall, a blind that is up or down.
3. **Floors.** Edges between the storeys, a base, an entrance with a yellow roof.
4. **Blades.** Thin walls of concrete in front of the glass. They throw shadows into the windows.
5. **Roofs.** Terraces with plants and machines, and a mast.
6. **Small things.** Frames, lamps, people. Nearly half of all triangles, and they are only there when you are close.

Nothing was drawn for this row. [tools/model_sheets.js](../../tools/model_sheets.js) lets the real builder run and notes for every point which function made it. The tower is `buildStackTower` in [sf_models_earth.js](../../demo/js/sf_models_earth.js).

## The kit

Everything should look as if one hand had made it. So there is one box of pieces for all of it, [sf_kit.js](../../demo/js/sf_kit.js): panels with real gaps, doors, windows, ladders, pipes, cables, lamps, engines, dishes that turn, people, a small car.

<img src="kit.jpg" alt="Sixteen pieces of the kit, each on a small stage: panels and a gate, a door, vents, lamps, signs, machinery, engines of both sides, pipes, stairs with people, a tank, a dish, a car, a crane, a bridge and a mast" width="100%">

A piece is one line. This is a hall with a gate, a door and two windows:

```js
const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: 'city', seed: 4, age: 0.4 });
k.block(-8, 0, -5, 8, 5, 5, { size: 2.4 });        // 16 x 5 x 10 metres, every wall panelled
k.on([0, 0, 5], '+z', () => {                      // on its front: x right, y up, z out of the wall
  k.gate(-3, 0, 5, 3.8).door(3, 0).windows(5.6, 1.3, 2);
});
```

The full example is twenty lines long and stands at the head of the script, with a list of all pieces. It builds this:

<img src="workshop.jpg" alt="A small workshop made with twenty lines of code, once from above with a dish, a tank and a mast on its roof, once from the front with gate, door, crates and pipes" width="100%">

Three rules keep it together:

- **One unit is about one metre.** A person is 1.8 high, a door 2.1, a storey 3.6. That is why a tower looks tall.
- **No chance and no clock.** The same call gives the same bytes every time. What differs from house to house comes from a seed number.
- **Every piece knows its levels of detail.** Whoever builds a house does not have to think about them.

Fighters are smooth, not made of panels. They have a second box of pieces on top of the first: skins over a few curves, wings with flaps that move, nozzles one can look into, a pilot under glass. It is [sf_craft_kit.js](../../demo/js/sf_craft_kit.js).

## The surface

A corner point carries more than its place and its colour. It also knows how far it is from the four edges of its wall, how much sky it sees, which lamp it belongs to, what moves it, and how old it is. The shader makes the rest out of that: rounded edges that catch the light, bare metal where paint has gone, dirt in corners, marks of rain.

<img src="skin.jpg" alt="The same small house three times: new and clean, used with the first bare edges, old with much paint gone at every edge" width="100%">

Only the number `age` differs between these three. The shader is [sf_model_shader.js](../../demo/js/sf_model_shader.js), the points come from [sf_meshbuilder.js](../../demo/js/sf_meshbuilder.js).

The materials are pictures, but there is no image file: the page paints them at the start, 1024 pixels wide, 512 on LOW and 2048 on ULTRA. There are 23 of them: paint, steel, rubber, tread plate, cast concrete, signs, and so on. The list is at the head of [sf_model_mats.js](../../demo/js/sf_model_mats.js).

Lamps have small programs: they blink, flash, or run in a chain toward a landing place. They also throw light on what stands beside them.

## What you see and what is hit

The game still tests a shot against the boxes of 1995, because that is part of its rules. So every model has to stand on them. Here they are, drawn over three finished models:

<img src="hits.jpg" alt="Orange outlines of the original's collision boxes over a palace, a tower with a round top and the mothership: the models fill them closely" width="100%">

A test holds this: no model may stand out more than 0.62 of a cell at the side, and its top must be near the top of its boxes ([tests/art_test.js](../../tests/art_test.js)). A cell is 16 metres wide.

But a box is a box, and a mast is not. [tools/hit_shapes.js](../../tools/hit_shapes.js) shoots rays at every model from all sides and counts two mistakes:

| Kind | Slips through | Hits air |
|---|---:|---:|
| cruisers | 7 % | 6 % |
| the mothership | 2 % | 6 % |
| stations | 5 % | 12 % |
| buildings | 15 % | 18 % |
| guns and missile sites | 19 % | 26 % |
| fighters | 1 % | 82 % |

*Slips through*: the ray meets the picture, but the game counts nothing. *Hits air*: the game counts a hit where nothing is to be seen. For a shot, a fighter of 1995 is a cube of one cell, and that is far larger than the fighter. It made them easier to hit.

ORIGINAL 1995 keeps all of this. In MODERN two options bring picture and hit closer together: SHOTS HIT WHAT YOU SEE gives your lasers a small margin on thin things, and with EXACT SHAPE OF YOUR SHIP you are only hit where your ship really is.

## Four levels of detail

<img src="levels.png" alt="A tower and a cruiser drawn as wires at four levels of detail, from 11,041 and 98,265 triangles down to 198 and 1,106" width="100%">

The same builder is called four times, and each time it leaves out what is too small: at level 1 what is smaller than 25 centimetres, at level 2 than 90 centimetres, at level 3 than 2.8 metres. The outline stays.

The game takes the coarsest level whose missing parts would be smaller than a pixel or two: 1.3 pixels on ULTRA, 1.7 on HIGH, 3 on LOW. Level 0 is only used on ULTRA. This is `PassView.level` in [sf_objects.js](../../demo/js/sf_objects.js).

<!-- made: models-table -->
| Triangles | Level 0 | Level 1 | Level 2<br>level 3 |
|---|---:|---:|---:|
| the tower of the pictures | 11,041 | 1,448 | 818<br>198 |
| an enemy fighter (11 designs) | 4,409 to 7,815 | 1,829 to 3,005 | 534 to 956<br>304 to 531 |
| a fighter of our side | 5,269 | 2,285 | 756<br>405 |
| the player's ship, bare to full | 12,298 to 14,887 | 4,845 to 6,390 | 4,265 to 5,386<br>4,149 to 5,065 |
| a cruiser (11 designs) | 36,621 to 126,746 | 8,970 to 30,210 | 1,196 to 3,418<br>698 to 2,342 |
| the mothership | 564,934 | 201,969 | 23,651<br>8,043 |
| a station (3 designs) | 416,902 to 713,308 | 106,561 to 311,542 | 20,380 to 40,202<br>9,708 to 20,184 |

167 kinds of buildings, guns, walls and pipes stand on the maps, in 404 dresses.
<!-- /made -->

## The player's ship

The ship you start with is almost empty. What you win with your crystals can be seen on it: more barrels on the laser, more missiles under the wings, larger engines.

<img src="ship.jpg" alt="The green ship of the player four times over an academy map: new and bare, half equipped, full of weapons, and as the large white and green megaship with pods beside it" width="100%">

`SF.shipModel.build({ laser, engine, control, shields })` in [sf_ship_model.js](../../demo/js/sf_ship_model.js) makes the hull, [sf_ship_parts.js](../../demo/js/sf_ship_parts.js) what hangs on it, [sf_ship_mega.js](../../demo/js/sf_ship_mega.js) the megaship. The megaship lasts 51 seconds, as in 1995.

## Fighters

Eleven kinds of enemies. They are dark, red and pointed; friends are white, blue and round, so that a look is enough. The names are mine.

<img src="fighters.jpg" alt="Twelve fighters over blue ice: eleven dark red and orange enemies with names like DART, HAMMER, WASP and BAT, and one white and blue friend, SWIFT" width="100%">

The flaps answer to the stick, the nozzles glow as hot as the engine runs, and plates fly off when one is hit. All of them are in [sf_models_fighters.js](../../demo/js/sf_models_fighters.js). Which map has which fighter comes from the original.

## Cruisers

Eleven designs that both sides use, with the colours and the light of their side. The last picture is the first design in white.

<img src="cruisers.jpg" alt="Twelve cruisers over the sea: dark red ones with pointed bows, white and blue ones with round shapes, among them a wheel, a catamaran and a flying citadel" width="100%">

Their guns turn, and there is light in their rooms. When one is hurt, its lamps go out and its engines cough; at the end it breaks into parts. The designs are in [sf_models_cruisers.js](../../demo/js/sf_models_cruisers.js), how they break is in [sf_cruiser_view.js](../../demo/js/sf_cruiser_view.js).

## The mothership

<img src="mother.jpg" alt="The mothership over an island, her open bay with its lights as one sees it when flying in, a flight deck with two fighters and people, and the ship at night with blue engines" width="100%">

The largest thing one lands on: 565,000 triangles close by, 8,000 from afar. The bay is a real room, and the lights in it lead you to your place. She is made in [sf_models_mother.js](../../demo/js/sf_models_mother.js).

## Stations

<img src="stations.jpg" alt="Three space stations: a white harbour with a garden under a dome, a laboratory in green and blue, and a black enemy station with thorns and a red core" width="100%">

Two for our side and one for the enemy, put together from pieces every frame, so that rings turn and a station can come apart piece by piece. The light in the core tells how it is doing. Scripts: [sf_models_space.js](../../demo/js/sf_models_space.js) and [sf_station_view.js](../../demo/js/sf_station_view.js).

## The buildings of the worlds

Each world has its own shapes. This is how they stand on the maps:

<img src="worlds.jpg" alt="Six places: towers on Earth, a harbour town on islands, red and blue houses in the snow, a yellow chemical plant, castles by the sea, and the steel deck of Darkworld under a ringed planet" width="100%">

And these are the kinds, on a plain floor. Most of them have two or more dresses, some up to seven, so that neighbours differ.

**Earth**, glass and white concrete: [sf_models_earth.js](../../demo/js/sf_models_earth.js), [sf_models_city.js](../../demo/js/sf_models_city.js)

<img src="sets_earth.jpg" alt="Buildings of Earth on a grey floor: towers, an arch, a glass dome, a pyramid, a factory, pipes and missile sites" width="100%">

**The islands**, a harbour: [sf_models_sea.js](../../demo/js/sf_models_sea.js)

<img src="sets_sea.jpg" alt="Buildings of the islands: an oil rig with a flame, a submarine, a lighthouse, a red factory, a pier with a clock, twin towers" width="100%">

**Ice**, red and blue houses on legs, with snow on every roof: [sf_models_ice.js](../../demo/js/sf_models_ice.js)

<img src="sets_ice.jpg" alt="Buildings of the Ice world: red, blue and white houses with snow and icicles, domes, radio towers, rockets, in front of white mountains" width="100%">

**Chemical**, tanks, pipes, rust and flames: [sf_models_chem.js](../../demo/js/sf_models_chem.js)

<img src="sets_chemical.jpg" alt="Buildings of the Chemical world: yellow, red and green tanks, chimneys with smoke and flames, a rocket, pipes" width="100%">

**Warrior**, castles, helmets and torches: [sf_models_warrior.js](../../demo/js/sf_models_warrior.js)

<img src="sets_warrior.jpg" alt="Buildings of the Warrior world: stone castles with red roofs, a house shaped like a horned helmet, a palace with a golden dome, gun sites with horns" width="100%">

**Darkworld**, steel and neon: [sf_models_death.js](../../demo/js/sf_models_death.js). The Plastic world uses the same buildings.

<img src="sets_death.jpg" alt="Buildings of Darkworld: grey steel towers with red, violet and white lights, a needle, domes and guns under the stars" width="100%">

## Make your own

**Look at a model.** This takes two seconds and needs no graphics card, only Node.js:

```
node tools/model_soft.js tower.png "SKYSCRAPER_3:0" "30,12,0"
```

`SKYSCRAPER_3` is the tower of this page, `:0` the level of detail, `30,12,0` the direction, the height and the distance (0: it fills the picture).

**Repaint the ship.** Its colours are one line near the top of [sf_ship_model.js](../../demo/js/sf_ship_model.js):

```js
const LOOK = { base: 'friend', hull: [0.255, 0.445, 0.335], hull2: [0.185, 0.335, 0.255],
  band: [0.62, 0.085, 0.065], line: [0.93, 0.74, 0.10], … };
```

Red, green and blue go from 0 to 1. Change `hull`, save, open `demo/index.html`. There is no build step.

**Add a building.** Here are three snowmen for the Ice world. They stand on the box of its igloo, 32 by 32 metres and 24 high:

<img src="snowmen.jpg" alt="Three snowmen with black hats and red scarves, as tall as a house, between the red and blue buildings of the Ice world" width="100%">

The file is [snowman.js](snowman.js), 24 lines. This is its frame:

```js
SF.buildingModels.SNOWMEN = () => {                          // the builder: gives back a mesh
  const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: 'city', seed: 24, age: 0.1 });
  // … balls, buttons, hats …
  return mb;
};
SF.MODELS.SNOWMEN = { parts: [{ build: 'SNOWMEN' }] };       // the model: one part
SF.MODEL_VARIANTS.IC_DOME_S.push('SNOWMEN');                 // one more dress for the igloo
```

1. Look at it at its four levels: `node tools/model_soft.js snowmen.png "SNOWMEN:0 SNOWMEN:1 SNOWMEN:2 SNOWMEN:3" "205,12,0" --use workshop/models/snowman.js`
2. Put the script into `demo/index.html`, right after `sf_models_ice.js`. The line to copy stands at the head of the file.
3. Open `demo/index.html?map=ICE_MININGST`. The game deals out the dresses by itself; on this map the snowmen stand at 154, 198.
4. A model that is to stay belongs into `demo/js/`. Then run `node tests/art_test.js`: it says when something stands out too far from its boxes.

For the true light instead of a sketch there is [tools/model_stage.js](../../tools/model_stage.js), and for ships [tools/craft_stage.js](../../tools/craft_stage.js). Every picture of this page comes from `node tools/model_sheets.js`.

## What is weak

- **Thin things.** A radio tower is a lattice, but its box is full: about half of all hits go through air. Some pipes have a third of their picture, or more, outside the box. A better shape of the hit is possible in MODERN, never in ORIGINAL 1995.
- **Damage.** Half-broken buildings got much less care than whole ones.
- **Holes.** At level 0 a few models still show a gap of some pixels.
- **From afar** the enemy station turns pale, and a friend can be a light spot before a light sky.

The open points have numbers: [T-061 in the list of tasks](../../docs/dev/TASKS.md). If you mend one, I will gladly take it over.

---

[Workshop](../README.md) · [The sounds](../sounds/README.md) · [How exact it is](../exact/README.md) · **Ships and buildings** · [The picture](../picture/README.md)
