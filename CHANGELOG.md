# Changelog

What changed in each public version of Starfighter WebGL. The number stands on the title page, under HELP → ABOUT and in the first line of the
debug panel (`F3`), so that you can name it when you report something.

**How the numbers work.** A release candidate (`rc`) is complete, but still waiting for more hands and other machines. Each one is a step on the way: it
mends faults and brings what was made since the one before. `1.0.0` comes when it is good. After that the last number is for repairs and the middle one for new things.

## 1.0.0-rc.2 — 2026-12-31

A step on the way to version 1, not the finished one. It brings what was made in the week since rc.1, so that the public game is the game of today:
LOW and HIGH run about twice as fast, phones and tablets fly with fingers, and ULTRA is made anew. Missions, rules and sounds are those of rc.1.

### LOW and HIGH: about twice as fast

- **LOW and HIGH draw a picture in about half the time.** On the graphics chip of an office computer, with the page slowed down to stand for an old desktop, a picture of
  1920 × 1080 points takes 19 thousandths of a second on LOW instead of 44, and 46 on HIGH instead of 100.
- **LOW has the rock, the ice and the ship of HIGH.** The same crusts and layers in the ground, clouds with form, and your own ship in its new shape, with real flames. Its sea
  is still flat, and its buildings are simpler. It starts in half the time and asks the graphics card for 40 % less memory.
- **The game starts on LOW and says what your device can run.** While the menu stands, it measures. Then it names the level that should run smoothly: on the first screen, on
  the main menu if you went on before it had finished, and in the options. The choice stays yours, and whoever has chosen a level before keeps it.
- **A device that is still too slow** loses first what one sees least, like the plants far away, then some sharpness, and at the very end every second picture. When there is
  room again, it all comes back. This holds for LOW and HIGH; ULTRA gives nothing away.
- **The first start** no longer stands still for seconds: the longest pause went from 2.6 seconds to 0.4 on that office computer.
- On many Android phones enemy fighters, satellites and tanks would not have been drawn at all: they asked for more than those graphics chips give. Mended.

| LOW in 1.0.0-rc.1 | LOW in 1.0.0-rc.2 |
|---|---|
| ![LOW in rc.1: the deck of Darkworld, a dull grey floor with a few lights](screenshots/rc2/low-deck-then.jpg) | ![LOW in rc.2: the same deck with plates, grids, round hatches and lines of light](screenshots/rc2/low-deck-now.jpg) |
| ![LOW in rc.1: a canyon with smooth brown walls; the fighter is a simple shape with two lilac discs for engines](screenshots/rc2/low-canyon-then.jpg) | ![LOW in rc.2: the same canyon with beds and cracks in the rock; the fighter has its real hull and dark nozzles](screenshots/rc2/low-canyon-now.jpg) |
| ![LOW in rc.1: the fighter digs into a mountain, a plain green hull with lilac discs](screenshots/rc2/low-dig-then.jpg) | ![LOW in rc.2: the same moment: the fighter with nozzles, lamps and missiles under its wings, more glowing cracks in the rock](screenshots/rc2/low-dig-now.jpg) |

### Phones and tablets: fly with your fingers

![A flight on a phone: the ship low over the sea, a brick tower on the coast. A round stick lies under the left thumb; at the right the lever for the speed and the buttons TARGET, the weapon and FIRE](screenshots/rc2/fingers.jpg)

- **A stick appears where your left thumb lands**, wherever that is. Push it a little for a small correction, all the way for a hard turn.
- **A lever at the right edge is your speed.** It starts high, so nobody has to touch it, and stays where you leave it. At the very bottom it brakes.
- **Few buttons:** FIRE, WEAPON and TARGET under the right thumb, the camera and the pause at the top. ECM comes when a missile comes. A tap on the round map opens the big one.
- **On glass the ship flies where your thumb points:** up is nose up. Keys and gamepad stay as they were. PITCH turns it round.
- **DRAG TO AIM** is the other way to steer: your finger slides the aim, as a mouse does.
- **A tablet** has the same controls a little further up, where the hands hold it, and ECM, MAP and BEHIND always have a button.
- The menu, HELP and CONTROLS fit a phone and speak of fingers, not of keys. A phone held upright is asked to turn, and the flight waits.
- On a computer without a touch screen nothing has changed.

All of it, with pictures: [the guide, page 9](guide/09-phones-and-tablets.md).

### ULTRA, made anew

ULTRA has no limit any more. It costs ten to fourteen times as much as HIGH, and is for a very strong graphics card alone.

![The coast of Warrior on ULTRA, cut in two by a leaning line. Left, as 1.0.0-rc.1 drew it: a smooth sea, the fighter low over it before a brick tower. Right, as 1.0.0-rc.2 draws it: waves and foam under an evening sky](screenshots/rc2/split-ultra.jpg)

- **Mountains with ravines.** Far away, where nobody can touch the ground, ravines and spurs grow to three and a half times their depth, with their light, their shade and
  the trees on them. A mountain on the horizon was a smooth cone before.
- **Clouds, made anew:** light that has gone round inside them many times, fine billows, darker undersides. They hold in fast flight.
- **A sea that mirrors what stands round it:** hulls, towers, hills and lit windows. Foam that lives, a bed you see in the shallows, with weed, stones and the nets of light
  that the waves throw. At night the moon's path, and the fires of a castle in black water.
- **Blasts are bodies of gas** that the graphics card works out while you fly. Columns of smoke with real shadows, a mushroom over the mega bomb, dust that rolls away over
  the ground, water thrown up from the sea.
- **Lamps throw shade.** Fires, engines and shots no longer shine through walls: pillars and ships stand dark in the light of a blast.
- **Woods** with closed crowns, more kinds of trees, a forest floor, flowers with petals. Plants bend with the wind of the weather.
- **Space:** the gas of all twelve skies painted anew, a sun with a streaming crown, worlds that turn, with storms and a ring that throws its shadow, dust and small rocks close by.
- **Your ship** wears lacquer that mirrors sky and land. **Crystals** break the light in three colours and throw coloured rays on land and water.

| ULTRA in 1.0.0-rc.1 | ULTRA in 1.0.0-rc.2 |
|---|---|
| ![ULTRA in rc.1: the fighter over a field of rocks before a ringed planet, the sky behind it black](screenshots/rc2/ultra-space-then.jpg) | ![ULTRA in rc.2: the same moment: veils of gas in the sky and between the rocks, storms on the planet](screenshots/rc2/ultra-space-now.jpg) |
| ![ULTRA in rc.1: eight red enemy fighters over a bay; the mountains behind them are smooth](screenshots/rc2/ultra-fighters-then.jpg) | ![ULTRA in rc.2: the same moment: the mountains have ravines and spurs](screenshots/rc2/ultra-fighters-now.jpg) |
| ![ULTRA in rc.1: a base blows up in puffs of brown smoke, crystals fly out of it](screenshots/rc2/ultra-base-then.jpg) | ![ULTRA in rc.2: the same moment: balls of fire with dark soot, and a wall of dust that rolls over the ground towards the fighter](screenshots/rc2/ultra-base-now.jpg) |
| ![ULTRA in rc.1: a valley on Ice, bare snow round a frozen lake](screenshots/rc2/ultra-ice-then.jpg) | ![ULTRA in rc.2: the same valley: frosted stalks stand on the slopes](screenshots/rc2/ultra-ice-now.jpg) |

Where it shows most: at sea, in a fight, in space and on Ice. Over the islands from high up, in a canyon and on Darkworld you have to look twice.

### Smaller things

- On every level: stands of slim trees where single giants stood, firs that are dark against the sun, dry grass on Earth less yellow.
- The ground of LOW, the far ground of HIGH and the sky of both are painted once and looked up afterwards. That is where most of the speed comes from; how: [workshop/picture](workshop/picture/README.md#land).
- A fighter's shield answers a hit: a thin ripple of light runs over the hull, yours too.

### How it was measured

One computer again, with another graphics card than for rc.1. The numbers of this version come from a GeForce GTX 1070 and from the graphics chip inside the processor (Intel UHD 770) with a page
that was slowed down four times; a phone's numbers from that chip in the window of a phone, with a phone's limits (LOW: 14 to 18 thousandths of a second). On the GTX 1070, at 1920 × 1080, a picture takes
3 to 4 thousandths of a second on LOW, 6 to 7 on HIGH and 66 to 107 on ULTRA: that is 9 to 15 pictures a second, and 3.4 GB of the card's memory. The table:
[workshop/picture](workshop/picture/README.md#what-it-costs).

### Not tried yet

- **Fingers:** I have flown it on one phone, on one evening, before the new picture was in. A tablet in the hand, other phones, a long flight: not tried. An iPhone gives a page no whole screen.
- **The RTX 4090** that rc.1 was made on has not been measured with this version.
- **Firefox, Safari, a real gamepad:** still not tried. There, and on every phone, the game finds its recommendation in another way than in Chrome and Edge on a computer, and
  nobody has watched it do so on a real device.
- No person has flown all sixty missions by hand in this version; test programs have. More than 32,000 checks run before a version goes out, with the original's files beside them.

This version has no film of its own. The film and the short loops on these pages were taken with 1.0.0-rc.1, before the new picture.

The known issues stand in [docs/dev/TASKS.md](docs/dev/TASKS.md#known-issues). If something is wrong on your device, [tell me](https://github.com/idlebg/StarfighterWebGL/issues/new/choose).

## 1.0.0-rc.1 — 2026-12-24

The first complete version. The last public build had two missions, no enemies in the air and sounds from a small synthesiser. This one has the whole
game of 1995: sixty missions on six planets and in space, both of its battles, fighters, friends and fleets. And it has what a game needs today:
steering that is easy to learn, help when you want it, a ship that you keep.

![The fighter over a field of rocks, a ringed planet fills half of the sky](screenshots/rc1/space.jpg)

### All sixty missions, and space

- **60 of 60 missions** can be flown from briefing to debrief, all open from the start: 49 on planets, 11 in space. Each has a briefing in my own
  words, a map, tips, a sign for its kind and marks that say how hard it is for *your* ship.
- **Space is new:** a sky of its own for every mission, fields of rock that really stand in the way, friendly and enemy stations, floating guns,
  a net of beams that holds six pilots, cloaked cruisers that show only when they are hit.
- **Docking** no longer takes luck. In MODERN frames of light lead you round behind the mothership and into her bay.
- **Help, when you want it.** After two failed tries MODERN offers to make a mission easier, in two steps. It never does so by itself, and a clean
  win later replaces the mark.

![A station in space breaks apart: burning pieces drift between rocks, missiles leave white trails](screenshots/rc1/station.jpg)

### Fighters, friends, cruisers, battles

<img src="screenshots/rc1/loop-fight-720.webp" alt="In motion, a fight above the clouds: the green fighter shoots, an enemy blows up in front of a cruiser, trails of smoke hang in the air" width="100%">

- **Enemies in the air:** eleven kinds of fighters that take off from runways, chase you and your friends, and trail smoke when they are hurt; cruisers that
  attack and launch fighters; satellites, tanks and convoys.
- **Wingmen** fly in formation, help you and look after themselves. They take nine orders: the five of 1995 and four new ones, such as *attack my
  target* and *protect me*.
- **BATTLE:** two fleets fight over one map. The five minutes the 3DO game played when nobody touched it, the same without an end, last side standing,
  or your own on any map, saved or sent to a friend as a link. Watch it with a calm film camera, or join.
- **OBSERVER:** a camera of your own in an endless battle.

| | |
|---|---|
| ![Seen from behind: the fighter shoots at enemy fighters, a black and red cruiser is close on the right, a list shows what the three wingmen do](screenshots/rc1/wingmen.jpg) | ![A white and blue fighter of our side dives under a large black and red cruiser, high over a base in the evening sun; a green crystal and trails of smoke hang in the air](screenshots/rc1/battle.jpg) |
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
| ![The old cockpit: a dark cabin with three small screens under a violet sky](screenshots/early/then-cockpit.jpg) | ![The new glass cockpit: lines of light with radar, speed, shields and the marked enemy ahead](screenshots/rc1/cockpit.jpg) |

### A ship that grows

- Every crystal you catch makes one part of your ship stronger, by its colour: laser, shields, engine or control, up to level 7. You see it on the ship:
  more barrels, larger engines, other fins, the missiles you really carry.
- **One ship is kept** for missions, free roam and battles. The page SHIP is a hangar where you can look at it.
- All 21 recipes work, the three traps too. Three dark crystals and a red one still make the **megaship**, for 51 seconds.

![The hangar: the fighter on a turntable, with bars for laser, shields, engine and control](screenshots/rc1/07-ship.jpg)

### Dig right through a mountain

The game of 1995 has dead spots: hold the trigger at a slope, and sooner or later a wall is left that no shot takes away. In CLASSIC and MODERN every shot
takes something off now. Of 192 test flights into the highest mountain of a planet 40 to 45 get through with the rules of 1995, and all 192 with the new ones, on
all six planets. ORIGINAL 1995 keeps its dead spots.

![A deep trench glows where the lasers have just cut through a mountain](screenshots/rc1/dig.jpg)

### A new picture

- Every world has a light of its own: violet dusk on Earth, clear cold air on Ice, a sulphur sun in a petrol sky on Chemical, a black sky without air over
  Darkworld.
- Clouds you can fly through, rain, storm, snow and haze, day and night, a sea with foam and wakes, rock in layers, plants of leaves and blades, new fire and smoke.
- Three qualities. LOW and HIGH are made to be quick. ULTRA has no limits but thirty pictures a second, and wants a strong graphics card.
- The page never stays black: when a card refuses something, the game goes one quality lower, says so and plays on.

| 0.2.0 | 1.0.0-rc.1 |
|---|---|
| ![0.2.0: a dark, smeared canyon](screenshots/early/then-canyon.jpg) | ![Now: the same canyon with layered red and yellow rock](screenshots/rc1/now-canyon.jpg) |
| ![0.2.0: the storm world, a brown valley under a violet sky](screenshots/early/then-storm.jpg) | ![Now: the same valley in heavy rain, green and grey](screenshots/rc1/now-storm.jpg) |
| ![0.2.0: a plain white snow slope](screenshots/early/then-ice.jpg) | ![Now: the same slope with drifts, blue ice and a frozen river](screenshots/rc1/now-ice.jpg) |
| ![0.2.0: the deck of Darkworld, flat and dim](screenshots/early/then-deck.jpg) | ![Now: the same deck in relief, with plates, channels and lines of light](screenshots/rc1/now-deck.jpg) |

More pairs, and how it is done: [workshop/picture](workshop/picture/README.md).

### Nearly every model made anew

Your ship, the mothership with a bay full of lamps and people, eleven enemy fighters, eleven cruisers for two sides, three stations, about 150 kinds of buildings
on six worlds. They stand on the old game's collision boxes, so what you see is nearly always what you hit. How a model grows out of code:
[workshop/models](workshop/models/README.md).

![Twelve fighters over snow, each with its name: eleven enemies in red, orange and black, and a blue and white friend](screenshots/rc1/fighters.jpg)

### Studio sound

![A wall of 135 small spectrograms, blue and orange, one for every sound](screenshots/rc1/wall.jpg)

135 sounds in 238 files, every one generated by a script of this project and mastered to fixed loudness: engines in layers, explosions by size, six warnings
that take turns, a radio, weather, an ambience for every world. No sample of the old game or of a sound library. You can look at every one of them, listen to it and
change it: [workshop/sounds](workshop/sounds/README.md).

### The menu

Your own ship flies behind it, over the world of your next mission. The first screen asks how you want to fly. Every setting has a text, every key can be changed, on
keyboard, mouse and gamepad. HELP has nine pages. SAVE / LOAD puts everything you have reached into a line of text that you can take to another computer.

<img src="screenshots/rc1/loop-menu.webp" alt="The main menu in motion: your own ship flies over the world of the next mission, and with another mission the world changes" width="100%">

| 0.2.0 | 1.0.0-rc.1 |
|---|---|
| ![The old title page: four plain buttons over a dark base](screenshots/early/then-menu.jpg) | ![The new title page: the next mission first, tiles for everything else, a card about the mission](screenshots/rc1/01-title.jpg) |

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
