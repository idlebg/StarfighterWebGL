[![Starfighter WebGL. The green fighter flies along a trench that its lasers have just cut through a mountain; the rock still glows](screenshots/head.jpg)](https://idlebg.com/StarfighterWebGL/)

# All 60 missions of the 1995 3DO game Star Fighter, rebuilt for your browser

**Free, nothing to install.** Six planets and space. Open the page and fly.

[<img src="screenshots/btn-play.png" alt="Play now, at idlebg.com/StarfighterWebGL" width="477">](https://idlebg.com/StarfighterWebGL/)

[<img src="screenshots/btn-guide.png" alt="The guide" width="118">](guide/README.md) [<img src="screenshots/btn-new.png" alt="What is new" width="191">](CHANGELOG.md) [<img src="screenshots/btn-file.png" alt="The whole game in one file" width="149">](https://github.com/idlebg/StarfighterWebGL/releases/download/v1.0.0-rc.1/StarfighterWebGL.html) [<img src="screenshots/btn-film.png" alt="The film" width="149">](https://github.com/idlebg/StarfighterWebGL/releases/download/v1.0.0-rc.1/StarfighterWebGL-1.0.0-rc.1-film.mp4)

You need a computer with mouse and keyboard and a browser of today. The same game stands at [a second address](https://idlebg.github.io/StarfighterWebGL/). **One file** is the
whole game in 18 MB: save it, double-click it, play without the internet. New here? [The first five minutes](guide/01-first-five-minutes.md)
have a picture for every step.

Starfighter WebGL is my remake of the old game and a study of how it works, a fan project without profit. The rules are rebuilt from the source
code that was released in 2024. Everything you see and hear is new.

## What you can do

<img src="screenshots/loop-dig-720.webp" alt="In motion: the fighter shoots its way right through a mountain, flies out over a base on the other side, and goes into the next one" width="100%">

**Dig right through a mountain.** Every shot takes something off the land. Cut a canyon, take away the ground under a base, or make a short
way of your own.

[<img src="screenshots/card-missions.jpg" alt="The whole campaign. With the display: the fighter turns away from an exploding harbour base, pink crystals fall out of it" width="49%">](guide/05-missions-docking-help.md#all-sixty-missions) [<img src="screenshots/card-worlds.jpg" alt="Six planets and space. Five views side by side: Earth at sunset, Ice, the coast of Warrior, Darkworld, a ringed planet" width="49%">](guide/05-missions-docking-help.md#in-space) [<img src="screenshots/card-ship.jpg" alt="A ship that grows. The megaship over the sea: the fighter with a second pair of wings and four more engines" width="49%">](guide/04-weapons-and-crystals.md#every-crystal-makes-you-stronger) [<img src="screenshots/card-fleets.jpg" alt="Wingmen and fleets. A white and blue fighter dives under a large black and red cruiser, trails of smoke hang in the air" width="49%">](guide/06-wingmen-battles-observer.md) [<img src="screenshots/card-cockpit.jpg" alt="Five cockpits. Seen from inside: thin lines of light show speed, shields, radar and the marked enemy, a huge cruiser passes on the left" width="49%">](guide/02-flying.md#the-cockpit) [<img src="screenshots/card-home.jpg" alt="Come home. Golden frames of light lead the fighter to the open gate between her engines, a burning planet behind her" width="49%">](guide/05-missions-docking-help.md#into-the-bay)

- **Fly the whole campaign.** Sixty missions, from the first training flight to a fleet of eight cruisers, all open from the start.
- **Visit six planets and space.** Each world has its own light, ground, plants and buildings. Eleven missions leave the ground behind.
- **Make your ship grow.** Crystals fall out of what you destroy. In the right order they are recipes: 21 to find, from missiles to the megaship.
- **Lead friends, or watch two fleets.** Wingmen take nine orders. In BATTLE two fleets fight over any map: watch, join, or set up your own.
- **Sit inside.** Five cockpits, four of them drawn with thin lines of light, so that you see the fight through them.
- **Come home.** The mothership flies on while you dock. Frames of light lead you into the bay between her engines.
- **Just fly.** Free roam has every map, any hour and any weather. Stop time for a photo of up to 8K, or keep the last seconds as a film.

[![The film. One of its pictures: the fighter over a field of rocks, a space station and a black hole with a bright ring ahead](screenshots/film.jpg)](https://github.com/idlebg/StarfighterWebGL/releases/download/v1.0.0-rc.1/StarfighterWebGL-1.0.0-rc.1-film.mp4)

The film: 42 seconds out of the real game, with its own sounds. A click loads it from the release page (MP4, 52 MB).

## Three ways to play

| MODERN | CLASSIC | ORIGINAL 1995 |
|---|---|---|
| Easy to fly, with help for aiming and docking. You start here. | The old game with softer steering. | The 3DO game, step by step: every hit counts and nothing helps you. |

You choose on the first screen and can change it in the middle of a flight.

## The keys you need

- **Mouse:** click the picture, then move to aim · left button fires · wheel takes the next weapon
- **Keyboard:** <kbd>W</kbd> <kbd>S</kbd> nose down and up · <kbd>A</kbd> <kbd>D</kbd> turn · <kbd>Shift</kbd> faster · <kbd>X</kbd> brake · <kbd>Space</kbd> fire
- **Look:** <kbd>C</kbd> cockpit · <kbd>M</kbd> map · <kbd>R</kbd> crystals · <kbd>O</kbd> graphics · <kbd>Esc</kbd> menu

Every key can be changed. A gamepad works too, but nobody has tried a real one yet. Not smooth? Press <kbd>O</kbd> for LOW. All of it:
[the guide](guide/README.md).

## What is new

This is version **1.0.0-rc.1**, the release candidate for a finished version 1. Since the last build:

- all 60 missions and both battles of 1995; the last build had two missions
- space, enemy fighters, wingmen, cruisers and stations
- a new picture and nearly every model made anew
- 135 studio sounds, generated by our own scripts
- three ways to play, new cockpits, a ship that grows, a career, a photo mode

With pictures, before and after: [CHANGELOG](CHANGELOG.md).

## How it is made

[![The workshop in four leaning bands: a wall of spectrograms, a flight path on a map, the mothership as a model, one landscape taken apart into its steps](screenshots/workshop.jpg)](workshop/README.md)

No picture, model or sound of the old game is in it. Models, ground, sky and sounds are grown by code. The rules are held to the original:
reference programs replay 386 flights, fights and whole missions, 708,744 frames of the game, and get the same numbers as the original's own
compiled code.

The [workshop](workshop/README.md) shows how:

- [The sounds](workshop/sounds/README.md): all 135, each with its spectrogram, and a page to listen
- [How exact it is](workshop/exact/README.md): the rules of 1995, checked frame by frame
- [Ships and buildings](workshop/models/README.md): how a model grows out of code
- [The picture](workshop/picture/README.md): light, land, sea, clouds, and what each quality costs

## Make it better, or make it yours

Everything is here: the full source, its tests (more than 18,000 checks in a minute), the tools and the notes. Fork it and start the same day,
alone or with an AI tool.

- **Where things are, and how to prove a change:** [AGENTS.md](AGENTS.md)
- **Found a fault, or want to send a change:** [CONTRIBUTING.md](CONTRIBUTING.md)
- **Looking for something to do:** [open tasks](docs/dev/TASKS.md)

## Not tried yet

It was made and measured on one computer, with Chrome and an RTX 4090, and opened in Edge. Firefox, Safari, other graphics cards and a real
gamepad have not been tried. Test programs have flown every mission; I have not flown all of them by hand in this version. Phones are not
supported. If something is wrong on your machine, [tell me](https://github.com/idlebg/StarfighterWebGL/issues/new/choose).

## Credits and rights

Star Fighter 3000 (1994) was developed and published by **Fednet Software**, the 3DO version of 1995 by **Tim Parry and Andrew Hutchings**. Its
source was released by Nathan Atkinson with Andrew Hutchings' permission and is hosted by [trapexit](https://github.com/trapexit/3do-star-fighter);
maps, mission data and rules come from there.

This is a fan project without profit. It is not connected with the authors or owners of Star Fighter, and the original game itself is not
included. What belongs to whom: [NOTICE](NOTICE.md). Everybody and everything it stands on: [CREDITS](CREDITS.md).

I direct and test it, AI coding tools write it with me: Claude Code, and Google Antigravity at the start. The new code, pictures and sounds are
under the [MIT licence](LICENSE).

---

made with ❤ by [idlebg.com](https://idlebg.com) · [X](https://x.com/idlebg) · [GitHub](https://github.com/idlebg) · [Hugging Face](https://huggingface.co/FFusion) · [Civitai](https://civitai.com/user/idle)
