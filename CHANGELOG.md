# Changelog

What changed in each public version of Starfighter WebGL. The number stands on the title page, under HELP → ABOUT and in the first line of the
debug panel (`F3`), so that you can name it when you report something.

**How the numbers work.** `1.0.0-rc.1` is a release candidate: complete, but still waiting for more hands and other machines. `rc.2` and so on mend
faults. `1.0.0` comes when it is good. After that the last number is for repairs and the middle one for new things.

## 1.0.0-rc.1 — 2026-12-24

The first complete version. The last public build had two missions, no enemies in the air and sounds from a small synthesiser. This one has the whole
game of 1995: sixty missions on six planets and in space, both of its battles, fighters, friends and fleets. And it has what a game needs today:
steering that is easy to learn, help when you want it, a ship that you keep.

![The fighter over a field of rocks, a ringed planet fills half of the sky](screenshots/space.jpg)

### All sixty missions, and space

- **60 of 60 missions** can be flown from briefing to debrief, all open from the start: 49 on planets, 11 in space. Each has a briefing in my own
  words, a map, tips, a sign for its kind and marks that say how hard it is for *your* ship.
- **Space is new:** a sky of its own for every mission, fields of rock that really stand in the way, friendly and enemy stations, floating guns,
  a net of beams that holds six pilots, cloaked cruisers that show only when they are hit.
- **Docking** no longer takes luck. In MODERN frames of light lead you round behind the mothership and into her bay.
- **Help, when you want it.** After two failed tries MODERN offers to make a mission easier, in two steps. It never does so by itself, and a clean
  win later replaces the mark.

![A station in space breaks apart: burning pieces drift between rocks, missiles leave white trails](screenshots/station.jpg)

### Fighters, friends, cruisers, battles

<img src="screenshots/loop-fight-720.webp" alt="In motion, a fight above the clouds: the green fighter shoots, an enemy blows up in front of a cruiser, trails of smoke hang in the air" width="100%">

- **Enemies in the air:** eleven kinds of fighters that take off from runways, chase you and your friends, and trail smoke when they are hurt; cruisers that
  attack and launch fighters; satellites, tanks and convoys.
- **Wingmen** fly in formation, help you and look after themselves. They take nine orders: the five of 1995 and four new ones, such as *attack my
  target* and *protect me*.
- **BATTLE:** two fleets fight over one map. The five minutes the 3DO game played when nobody touched it, the same without an end, last side standing,
  or your own on any map, saved or sent to a friend as a link. Watch it with a calm film camera, or join.
- **OBSERVER:** a camera of your own in an endless battle.

| | |
|---|---|
| ![Seen from behind: the fighter shoots at enemy fighters, a black and red cruiser is close on the right, a list shows what the three wingmen do](screenshots/wingmen.jpg) | ![A white and blue fighter of our side dives under a large black and red cruiser, high over a base in the evening sun; a green crystal and trails of smoke hang in the air](screenshots/battle.jpg) |
| A mission with friends | A battle of two fleets |

### Three ways to play

- **MODERN** (you start here): the keys turn the ship, it levels itself, a small mark shows where to shoot at something that moves, shots bend a little,
  crashes cost less.
- **CLASSIC:** the old game with softer steering, a soft mouse, crystals that can be caught, and the ship that grows.
- **ORIGINAL 1995:** every change switched off. These are the rules of the 3DO game, frame by frame, with all their habits. The few places where the page still goes its own way are
  [written down](workshop/exact/README.md#what-is-not-compared-and-what-differs-on-purpose).

The ship answers the mouse within 8 thousandths of a second and a key within 75, from behind and inside. Every single change has its own switch in the options,
with a sentence that says what it does and what the game of 1995 did.

### New cockpits

Four displays drawn with thin lines of light, so that you see the fight through them: GLASS DASHBOARD, TACTICAL, SLIM VISOR and CLEAN VISOR. The OLD CABIN is still
there. `C` takes you in and out, `9` steps through the looks. Hold `T` to keep your eyes on the target while the ship flies on.

| 0.2.0 | 1.0.0-rc.1 |
|---|---|
| ![The old cockpit: a dark cabin with three small screens under a violet sky](screenshots/early/then-cockpit.jpg) | ![The new glass cockpit: lines of light with radar, speed, shields and the marked enemy ahead](screenshots/cockpit.jpg) |

### A ship that grows

- Every crystal you catch makes one part of your ship stronger, by its colour: laser, shields, engine or control, up to level 7. You see it on the ship:
  more barrels, larger engines, other fins, the missiles you really carry.
- **One ship is kept** for missions, free roam and battles. The page SHIP is a hangar where you can look at it.
- All 21 recipes work, the three traps too. Three dark crystals and a red one still make the **megaship**, for 51 seconds.

![The hangar: the fighter on a turntable, with bars for laser, shields, engine and control](guide/pictures/07-ship.jpg)

### Dig right through a mountain

The game of 1995 has dead spots: hold the trigger at a slope, and sooner or later a wall is left that no shot takes away. In CLASSIC and MODERN every shot
takes something off now. Of 192 test flights into the highest mountain of a planet 40 to 45 get through with the rules of 1995, and all 192 with the new ones, on
all six planets. ORIGINAL 1995 keeps its dead spots.

![A deep trench glows where the lasers have just cut through a mountain](screenshots/dig.jpg)

### A new picture

- Every world has a light of its own: violet dusk on Earth, clear cold air on Ice, a sulphur sun in a petrol sky on Chemical, a black sky without air over
  Darkworld.
- Clouds you can fly through, rain, storm, snow and haze, day and night, a sea with foam and wakes, rock in layers, plants of leaves and blades, new fire and smoke.
- Three qualities. LOW and HIGH are made to be quick. ULTRA has no limits but thirty pictures a second, and wants a strong graphics card.
- The page never stays black: when a card refuses something, the game goes one quality lower, says so and plays on.

| 0.2.0 | 1.0.0-rc.1 |
|---|---|
| ![0.2.0: a dark, smeared canyon](screenshots/early/then-canyon.jpg) | ![Now: the same canyon with layered red and yellow rock](screenshots/now-canyon.jpg) |
| ![0.2.0: the storm world, a brown valley under a violet sky](screenshots/early/then-storm.jpg) | ![Now: the same valley in heavy rain, green and grey](screenshots/now-storm.jpg) |
| ![0.2.0: a plain white snow slope](screenshots/early/then-ice.jpg) | ![Now: the same slope with drifts, blue ice and a frozen river](screenshots/now-ice.jpg) |
| ![0.2.0: the deck of Darkworld, flat and dim](screenshots/early/then-deck.jpg) | ![Now: the same deck in relief, with plates, channels and lines of light](screenshots/now-deck.jpg) |

More pairs, and how it is done: [workshop/picture](workshop/picture/README.md).

### Nearly every model made anew

Your ship, the mothership with a bay full of lamps and people, eleven enemy fighters, eleven cruisers for two sides, three stations, about 150 kinds of buildings
on six worlds. They stand on the old game's collision boxes, so what you see is nearly always what you hit. How a model grows out of code:
[workshop/models](workshop/models/README.md).

![Twelve fighters over snow, each with its name: eleven enemies in red, orange and black, and a blue and white friend](workshop/models/fighters.jpg)

### Studio sound

![A wall of 135 small spectrograms, blue and orange, one for every sound](workshop/sounds/pictures/wall.jpg)

135 sounds in 238 files, every one generated by a script of this project and mastered to fixed loudness: engines in layers, explosions by size, six warnings
that take turns, a radio, weather, an ambience for every world. No sample of the old game or of a sound library. You can look at every one of them, listen to it and
change it: [workshop/sounds](workshop/sounds/README.md).

### The menu

Your own ship flies behind it, over the world of your next mission. The first screen asks how you want to fly. Every setting has a text, every key can be changed, on
keyboard, mouse and gamepad. HELP has nine pages. SAVE / LOAD puts everything you have reached into a line of text that you can take to another computer.

<img src="screenshots/loop-menu.webp" alt="The main menu in motion: your own ship flies over the world of the next mission, and with another mission the world changes" width="100%">

| 0.2.0 | 1.0.0-rc.1 |
|---|---|
| ![The old title page: four plain buttons over a dark base](screenshots/early/then-menu.jpg) | ![The new title page: the next mission first, tiles for everything else, a card about the mission](guide/pictures/01-title.jpg) |

### Career, photos, films, free roam

- **PILOT:** nine ranks, twenty medals, best times, the numbers of all your flights.
- **Photo mode** (`P`): stop time, move the camera, choose lens, focus, hour and light, save up to 8K. `J` saves a quick picture.
- **CLIPS** (`F8`, switch it on first): the last 15 to 30 seconds of a flight as a film with sound.
- **FREE ROAM** has every world and map, the hour of the day and the weather.

### How it is checked

The rules are held to the old game by numbers, not by feeling. Reference programs written from the original's code replay 386 flights, fights and whole missions, and all
708,744 frames equal what the original's own compiled code computes. The game in the browser has to give the same numbers. All in all 30,235 checks run before a version goes
out. How: [workshop/exact](workshop/exact/README.md).

### For everybody who wants to build on it

The repository now holds everything: tests, reference programs, tools, notes on the architecture and a list of open tasks ([AGENTS.md](AGENTS.md),
[CONTRIBUTING.md](CONTRIBUTING.md)); a [guide for players](guide/README.md); and a [workshop](workshop/README.md) that shows how it is made. All sounds come as
two ZIPs with this release.

### Good to know if you played an earlier build

- Your settings and finished missions are still there. MODERN is new: QUICK SETUP on the title page takes you to it.
- Earlier builds had one god mode for everything. If yours was on, nothing can hurt you in missions either. The title page says so once and switches it off with one click.
- The brake is on `X` now. It was on `Ctrl`, and `Ctrl` + `W` closes the browser's tab.

### Mended the same evening

The server of idlebg.com adds a script of its own to the page, and the site's security rules refuse it. The game took that for a missing part of itself: it loaded twice and said "A part of the game did not
arrive", though everything was there. Now it looks only at its own parts and waits for nobody else's. The tag and the files on the release page are from an hour before; the fault shows only on such a server, not in the file on your disk.

### Not tried yet

A real gamepad, Firefox, Safari, any graphics card but one RTX 4090. No person has judged all the sounds one by one, or flown all sixty missions by hand in this version; test programs
have. The known issues stand in [docs/dev/TASKS.md](docs/dev/TASKS.md#known-issues).

## 0.2.0 — 2026-12-20

Early build `20261220-771cd62`: *Missions and planets*.

![The mothership over the academy, at violet dusk](screenshots/early/14-mothership.jpg)

- **A menu** with missions, free roam, options and how to fly; a briefing with a map, pause and a debrief.
- **Two missions from start to end:** *Rookies Start Here* (find the mothership and dock) and *Aerial Strike Training* (three targets on the ground).
- **The mothership**, who flies her route, defends herself and may turn on you if you shoot at her too often. **Docking.**
- **Every planet its own ground**, nine skies, buildings for four more worlds, lit rooms behind windows.
- **Links that skip the menu:** `?mission=T/1`, `?map=NAME`.
- Mended: dark lines across the picture low over the sea.

## 0.1.0 — 2026-12-20

Early build `20261220-4399d92`: the first one.

![A base under attack: a piece of a tower tumbles away burning](screenshots/early/02-base-strike.jpg)

- **All 38 maps of the planets in free flight**, with the start, the difficulty and the defences of the mission that uses them.
- **The heart of the old game**, ported from its source: flight, digging, chain explosions, the crystal rack with its 21 recipes, every weapon, ground fire, damage.
- A look of its own, made in the browser; a cockpit, a tactical map; mouse, keyboard and gamepad.
- The whole game in one file.

---

[Play it](https://idlebg.com/StarfighterWebGL/) · [The front page](README.md) · [The player's guide](guide/README.md) · [How it is made](workshop/README.md)
