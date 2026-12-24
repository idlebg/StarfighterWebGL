# Starfighter WebGL

**All 60 missions of the 1995 3DO game Star Fighter, rebuilt for your browser. Free, nothing to install.**

[![The fighter digs right through a mountain with its lasers and flies out on the other side](screenshots/loop-dig.webp)](https://idlebg.com/StarfighterWebGL/)

## ▶ [Play it now](https://idlebg.com/StarfighterWebGL/)

One click at **[idlebg.com](https://idlebg.com/StarfighterWebGL/)**, and you fly. The same game stands at [a second address](https://idlebg.github.io/StarfighterWebGL/). Or [take it with
you](https://github.com/idlebg/StarfighterWebGL/releases/download/v1.0.0-rc.1/StarfighterWebGL.html): the whole game is one file of 18 MB. Save it, double-click it, play without the internet.

Want to look first? [The film](https://github.com/idlebg/StarfighterWebGL/releases/download/v1.0.0-rc.1/StarfighterWebGL-1.0.0-rc.1-film.mp4): 40 seconds out of the real game, with its own sounds.

You need a computer with mouse and keyboard and a browser of today. **New here?** [The first five minutes](guide/01-first-five-minutes.md), with
a picture for every step.

This is my remake of the old game and a study of how it works, a fan project without profit: the rules are rebuilt from the source code that was
released in 2024, everything you see and hear is new.

## What you can do

**Fly the whole campaign.** Sixty missions from the first training flight to a fleet of eight cruisers, all open from the start: bases to flatten, convoys,
dogfights, races against the clock, and a mothership to come home to.

![Over a harbour, seen from behind: the fighter turns away from an exploding base, pink crystals fall out of it, frames mark the next targets](screenshots/mission.jpg)

**Visit six planets and space.** Each world has its own light, ground, plants and buildings. Eleven missions leave the ground behind for stations, fields of rock
and a black hole.

![Nine views: Earth at sunset and at sea, the coast of Warrior, Ice, Chemical, Darkworld, Plastic, a storm, and a ringed planet in space](screenshots/worlds.jpg)

**Come home.** The mothership flies on while you dock. Frames of light lead you round behind her and into the bay between her engines.

![In motion: the ship flies through blue and golden frames of light towards the mothership before a burning planet, in through her open gate, and sets down in the bay](guide/pictures/05-docking-in.webp)

**Dig right through a mountain.** Every shot takes something off the land. Cut a canyon, take away the ground under a base, or make a short way of your own.

![The fighter cuts its way into a mountain of ice: blue light of the lasers in the gap, snow on both sides](guide/pictures/07-digging.jpg)

**Make your ship grow.** Crystals fall out of what you destroy. In the right order they are recipes: 21 to find, from missiles to the megaship. The ship
you build stays yours.

![The hangar: the fighter on a turntable, with bars for laser, shields, engine and control](guide/pictures/07-ship.jpg)

**Lead friends, or watch two fleets.** Wingmen take nine orders. In BATTLE two fleets fight over any map: look on as at a film, fly along, or set up your own and
send it to a friend as a link.

![In motion, a fight above the clouds: the green fighter shoots, an enemy blows up in front of a cruiser, trails of smoke hang in the air](screenshots/loop-fight.webp)

**Sit inside.** Five cockpits, four of them drawn with thin lines of light, so that you see the fight through them. A small mark shows where to shoot to hit
an enemy that moves.

![The view from the cockpit: thin lines of light show speed, shields, radar and the marked enemy ahead, a huge cruiser passes on the left](screenshots/cockpit.jpg)

**Just fly.** Free roam has every map, any hour of the day and the weather. Stop time for a photo of up to 8K, or save the last seconds of a flight as a film.

![Rain in the evening sun: the fighter flies low over the sea past a stone tower on the coast](screenshots/free.jpg)

## Three ways to play

| MODERN | CLASSIC | ORIGINAL 1995 |
|---|---|---|
| Easy to fly, with help for aiming and docking. You start here. | The old game with softer steering. | The 3DO game, step by step: every hit counts and nothing helps you. |

You choose on the first screen and can change it in the middle of a flight.

## The keys you need

| | |
|---|---|
| **Mouse** | click the picture, then move to aim · left button fires · wheel takes the next weapon |
| **Keyboard** | <kbd>W</kbd> <kbd>S</kbd> nose down and up · <kbd>A</kbd> <kbd>D</kbd> turn · <kbd>Shift</kbd> faster · <kbd>X</kbd> brake · <kbd>Space</kbd> fire |
| **Look** | <kbd>C</kbd> cockpit · <kbd>M</kbd> map · <kbd>R</kbd> crystals · <kbd>O</kbd> graphics · <kbd>Esc</kbd> menu |

Every key can be changed. A gamepad works too, but nobody has tried a real one yet. All of it: [the guide](guide/README.md).

## What is new

This is version **1.0.0-rc.1**, the release candidate for a finished version 1. Since the last build:

- all 60 missions and both battles of 1995; the last build had two missions
- space, enemy fighters, wingmen, cruisers and stations
- a new picture and nearly every model made anew
- 135 studio sounds, generated by our own scripts
- three ways to play, new cockpits, a ship that grows, a career, a photo mode

With pictures, before and after: [CHANGELOG](CHANGELOG.md).

## How it is made

No picture, model or sound of the old game is in it. Models, ground, sky and sounds are grown by code. The rules are held to the original:
reference programs replay 386 flights, fights and whole missions, 708,744 frames of the game, and get the same numbers as the original's own
compiled code.

The [workshop](workshop/README.md) shows how: [the sound library](workshop/sounds/README.md) with every sound, its spectrogram and a page to
listen · [how exact it is](workshop/exact/README.md) · [ships and buildings](workshop/models/README.md) · [the picture](workshop/picture/README.md).

## Make it better, or make it yours

Everything is here: the full source, its tests (more than 15,000 checks in a minute), the tools and the notes. Fork it and start the same day, alone or with an AI tool:
[AGENTS.md](AGENTS.md) tells both where things are and how to prove a change. Found a fault, or want to send a change?
[CONTRIBUTING.md](CONTRIBUTING.md). Looking for something to do? [Open tasks](docs/dev/TASKS.md).

## Not tried yet

It was made and measured on one computer, with Chrome and an RTX 4090, and opened in Edge. Firefox, Safari, other graphics cards and a real gamepad
have not been tried. Test programs have flown every mission; I have not flown all of them by hand in this version. Phones are not supported. If
something is wrong on your machine, [tell me](https://github.com/idlebg/StarfighterWebGL/issues/new/choose).

Not smooth? Press <kbd>O</kbd> for LOW.

## Credits and rights

Star Fighter 3000 (1994) was developed and published by **Fednet Software**, the 3DO version of 1995 by **Tim Parry and Andrew Hutchings**. Its source was
released by Nathan Atkinson with Andrew Hutchings' permission and is hosted by [trapexit](https://github.com/trapexit/3do-star-fighter); maps,
mission data and rules come from there. This is a fan project without profit. It is not connected with the authors or owners of Star Fighter, and
the original game itself is not included. What belongs to whom: [NOTICE](NOTICE.md). Everybody and everything it stands on: [CREDITS](CREDITS.md).

I direct and test it, AI coding tools write it with me: Claude Code, and Google Antigravity at the start. The new code, pictures and sounds are under
the [MIT licence](LICENSE).

---

made with ❤ by [idlebg.com](https://idlebg.com) · [X](https://x.com/idlebg) · [GitHub](https://github.com/idlebg) · [Hugging Face](https://huggingface.co/FFusion) · [Civitai](https://civitai.com/user/idle)
