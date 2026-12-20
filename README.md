# Starfighter WebGL

A browser remake study of **Star Fighter** (3DO, 1995): the free-flight shooter where you cut paths through mountains
with your laser, flatten bases and collect coloured crystals that combine into upgrades.

The game rules are ported from the original C and ARM assembly, which its authors released in 2024. Everything you see
and hear is new and generated in the browser: there are no image, model or sound files.

**Play it:** https://idlebg.com/StarfighterWebGL/ (a desktop browser with WebGL2; click the picture to fly with the mouse)

**Or download one file:** [`StarfighterWebGL.html`](StarfighterWebGL.html) is the whole game in a single page, about
9 MB. Save it, double-click it, play offline. [How](#run-it-yourself)

![The first mission's academy base](screenshots/01-first-mission.jpg)

> This is a fan project for study. It is not affiliated with or endorsed by the authors or owners of Star Fighter.
> See [NOTICE.md](NOTICE.md) for what belongs to whom, and [CREDITS.md](CREDITS.md) for the people and projects this
> stands on.

## What you can do

- Fly over all **38 original maps**, each with the start position, difficulty and defences of the mission that uses it.
  The world wraps: fly straight and you come round again.
- **Carve the terrain.** Laser hits lower the ground and steep walls collapse, so you get craters, canyons and
  tunnels through ridges, exactly as the original computes them.
- **Destroy bases.** Objects have the original hit counters; they explode into rubble, throw debris that digs and
  knocks over neighbours, and set off connected pipes and walls a few frames later.
- **Collect crystals** into the 4-slot rack. 21 order-sensitive recipes turn them into laser levels, shields, engine,
  handling, ammunition, wing pods, a timed Megaship, or one of three traps. Press `R` for the recipe book.
- **Fight.** Lasers, air-to-ground and air-to-air missiles, mega bombs, mines, the beam laser, ECM and up to four wing
  pods. Guns and SAM sites fire back, and their lasers dig too.
- Fly from the **chase view or the cockpit** (`C`), with the mouse or the keyboard. Gamepad support is new and little tested.

| | |
|---|---|
| ![Base strike](screenshots/02-base-strike.jpg) | ![Cockpit](screenshots/03-cockpit.jpg) |
| A base under attack: sections fly off the towers | The cockpit, with live radar, attitude and weapon screens |
| ![Carving](screenshots/04-carving.jpg) | ![Canyon](screenshots/05-canyon.jpg) |
| The laser cuts a glowing trench through a ridge | Inside a carved canyon |
| ![Sea](screenshots/06-sea.jpg) | ![Wake](screenshots/07-wake.jpg) |
| Two suns over the sea | Low over the water |
| ![Damage](screenshots/08-damage.jpg) | ![Pyramid](screenshots/09-pyramid.jpg) |
| Damaged towers before they fall | The glass pyramid |

![Eight planets](screenshots/10-planets.jpg)

Each of the original's planet types has its own palette. Only the Earth set has hand-made building models so far; the
other planets show simple blocks built from the original collision boxes.

## Controls

| | |
|---|---|
| **Mouse** (click the picture first) | move = aim, the ship follows · left button fires · right button looks around · wheel = next weapon · `W` thrust · `S` brake · `A`/`D` roll · `Esc` frees the mouse |
| **Keyboard** | `W`/`S` or `↑`/`↓` pitch (up = dive, `I` inverts) · `A`/`D` or `←`/`→` bank · `Q`/`E` rudder · `Shift` thrust · `Ctrl` brake · `Space` fire · `F` laser · `Tab` next weapon · `B` ECM |
| **View** | `C` chase / cockpit · `M` tactical map · `K` minimap · `O` graphics Low / High / Ultra · `J` save a photo |
| **Panels** | `H` controls, options, the director's cut switches and "how it works" · `R` recipe book |
| **Maps** | the selector at the bottom right, or `[` and `]` |

Options in the `H` drawer are remembered by the browser: ship size, mouse speed, inverted pitch, god mode and the armour
of objects.

## How close is it to the original?

**Ported from the source, function by function:** the flight model, terrain carving, the destruction chain, crystals
and the rack, every weapon, ground fire, hits and damage, lock-on, death and respawn, and the random number generator
they all share. The simulation runs at the original 25 frames a second; drawing is smoothed in between.

These ports are checked against small reference programs written in Python directly from the C and assembly, which
replay the same inputs and compare the results frame by frame. With the checks of the converted data, the development
workspace runs about 12,000 automated checks.

**Not the original:** every model, texture, effect and sound, the HUD, the sky, the mouse and gamepad controls and the
cockpit. They are invented for this remake.

**Two defaults differ from the 1995 game on purpose**, to make a first visit more fun. God mode is on, and objects need
a third of the original hits. Both are switches in the `H` drawer; set the armour to ORIGINAL for the real balance.

**Not built yet:** enemy fighters, mission objectives with win and lose, big ships and docking, and proper sound.
Air-to-air missiles, mines and multi-missiles therefore have little to hit for now.

The notes in [`docs/`](docs/) describe how the original works, read from its code: maps, carving, destruction,
crystals, flight and weapons, and a list of bugs and unused features found on the way.

## Run it yourself

**The quick way: one file.** Open [`StarfighterWebGL.html`](StarfighterWebGL.html) on GitHub and press the download
button above the file view ("Download raw file"). Double-click the saved file. It holds the whole game, all 38 maps
included, needs no installation and no internet connection, and makes no network requests. Your options are remembered by
the browser where it allows that for local files.

**The whole repository.** No build step and no server needed either: download or clone it and open `demo/index.html` in
a desktop browser. This is the same game as separate, readable files.

It was developed and measured on a fast desktop graphics card. On slower machines press `O` for the Low preset; the page
also lowers its resolution by itself when the graphics card falls behind. Phones are not supported.

## What is in this repository

| Path | Contents |
|---|---|
| `StarfighterWebGL.html` | The whole game in one file, generated from `demo/` |
| `demo/` | The game: `index.html`, `js/` (plain scripts), `data/` and `maps/` (converted from the original's data files), `vendor/` (three.js) |
| `docs/` | How the original game works, the look of the remake, all 62 missions, preview images of the 38 maps |
| `screenshots/` | The pictures on this page |
| `CREDITS.md` | Who made the original, who released its source, and what this remake uses |
| `LICENSE`, `NOTICE.md` | The MIT licence for the new code, and what it does and does not cover |

This repository is generated from a private development workspace (build 2026-12-20, source revision
`8e72d66`). The workspace also holds the test suite, the reference programs and the converters, which need a copy of
the original source release to run.

## Credits

Star Fighter 3000 was developed and published by **Fednet Software** for the Acorn Archimedes in 1994. The 3DO version
of 1995, which this remake follows, was developed by **Tim Parry and Andrew Hutchings**. Its source code and resources were made public on 2024-04-24 by **Nathan Atkinson with
Andrew Hutchings' permission**, after a request from the 3DO community member **shaun_3dohd**, and are hosted by
**trapexit** at [github.com/trapexit/3do-star-fighter](https://github.com/trapexit/3do-star-fighter). Without that
release this project could not exist. The maps, object data and mission data here are converted from it.

Rendering uses [three.js](https://github.com/mrdoob/three.js) r158 (MIT licence).

The full list is in [CREDITS.md](CREDITS.md).

## Licence

The code and procedural art made for this remake are under the [MIT licence](LICENSE). The maps and data converted from
the original game, and the original game itself, are not: see [NOTICE.md](NOTICE.md).

---

made with ❤ by [idlebg.com](https://idlebg.com)
