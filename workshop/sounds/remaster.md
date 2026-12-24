# How the sounds were remastered

[The sound library](README.md) · [Before and after](before-after.md) · [listen to them](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#pairs)

The scripts make finished sounds: each one has its level, and no peak is too high. After that, most of them went through **Platinum Notes 4**, a mastering program for music by Mixed In Key. It splits a sound into four bands and works on each: it pulls loud and quiet further apart, holds the loudest moments together, and adds a few overtones.

<!-- made: count -->
**145 of the 238 files, or 78 of the 135 sounds, went through it.** Of the other 57, one did not come back from the program (`ui.objective`), and the rest were made later. They play the master of the scripts as it is.
<!-- /made -->

The program cannot be part of this repository. Everything around it is: the two presets, the script that prepares the files and the script that takes them back, [`tools/sound_pn.py`](../../tools/sound_pn.py).

## The way there and back

1. **Out.** `python tools/make_sounds.py --pn-prepare` writes every sound as a WAV with 96 kHz and 24 bit. More samples than the ear needs, so that the distortion of the program stays out of reach.
2. **Through the program**, with one preset for single sounds and one for loops.
3. **Back.** `python tools/make_sounds.py --import-pn` finds the sound in each file, cuts it out, sets its level again and compares it with what went in.
4. **Into the game.** `python tools/make_sounds.py` packs the new files.

## What goes in is not one clean sound

A mastering program is made for songs of a few minutes. Some of these sounds last 0.04 seconds, and a loudness meter needs 0.4 to say anything at all. So a single sound is repeated, with a quarter of a second of silence around each copy, until the file is four seconds long. A loop is laid three times without a break: its first copy gives the program time to settle, its last one gives it something to run into.

![Two input files. A shot stands in it five times with silence between, a loop three times without a break. The copy in the middle is marked: that is the one the import takes](pictures/pn-input.png)

The import takes the copy in the middle. Before that it measures how far the program has moved the sound, by laying both over each other: every shot came back exactly 8 thousandths of a second early, every loop exactly in time. For a loop the seam is stitched again. The last quiet thousandths of a second are faded out once more, because the program had lifted them. A file that no longer looks like its original would be held back; none was.

## The settings

Two presets, one for single sounds and one for loops and beds. Four numbers in a row are the four bands, from the bass to the air.

<!-- made: settings -->
| Setting | Shots and other one-shots | Loops and beds | In plain words |
|---|---|---|---|
| **Four bands**, split at | 120 · 900 · 4,000 Hz | 120 · 900 · 4,000 Hz | Bass, body, presence and air are treated each on its own |
| **Expansion**, ratio | 1.25 · 1.25 · 1.2 · 1.3 | 1.1 · 1.12 · 1.1 · 1.15 | Pulls loud and quiet further apart. It gives a shot back the attack that the limiter took. 1 would be nothing |
| works below | −24 · −24 · −26 · −28 dB | −30 · −30 · −32 · −34 dB | Whatever is softer than this gets softer still |
| attack | 12 · 8 · 5 · 3 ms | 40 · 30 · 25 · 20 ms | How fast it reacts: at once for a shot, slowly for a loop, or the loop would pump |
| release | 120 · 100 · 90 · 80 ms | 300 · 260 · 220 · 200 ms | How slowly it lets go |
| **Compression**, ratio | 1.4 · 1.3 · 1.25 · 1.2 | 1.2 · 1.2 · 1.15 · 1.15 | Holds the loudest moments together, gently |
| works above | −24 · −24 · −25 · −26 dB | −24 · −24 · −25 · −26 dB | Whatever is louder than this is held down a little |
| attack | 20 · 12 · 8 · 5 ms | 40 · 30 · 25 · 20 ms | For a shot slower than the expansion, so the first hit gets through |
| release | 160 · 120 · 100 · 80 ms | 300 · 260 · 220 · 200 ms | How slowly it lets go |
| **Exciter** | on | off | Adds a few overtones. On a bed of wind it would only make hiss |
| **Output level** | −20.0 dB | −20.0 dB | Far lower than for music: see below |
| **Ceiling** | −1.0 dB | −1.0 dB | No peak above this |
| **Character** of the limiter | 4 of 5 | 3 of 5 | 1 is dark, 5 is bright |
| **Pitch correction** | off | off | It is made for singers. A laser has to fall |
| **Repair of clipped peaks** | off | off | Nothing here is clipped |
<!-- /made -->

The presets are in [`docs/audio/platinum_notes/`](../../docs/audio/platinum_notes), as files the program can open. They are written by `tools/sound_pn.py`.

## Why the output stands at −20 dB

Music is usually brought to between −9 and −12 dB. For these sounds that would have been a mistake. A shot has all its force in its first moment and is nearly silent after that: its attack stands 10 to 20 dB above its average. Turned up like a song, the attack would run into the ceiling, and the limiter would cut it off. That is the one thing a shot must not lose.

![How far the attack of 126 single sounds would stand above the ceiling: with an output of −12 dB most of them stand above it, more than half by over 3 dB, with −20 dB nearly all of them stay below](pictures/why-20.png)

<!-- made: ceiling -->
At −12 dB the limiter would have to take more than 3 dB off **70 of the 126** one-shots, 11.7 dB in the worst case. At −20 dB it is **7**, and 3.7 dB at most.
<!-- /made -->

The lower level costs nothing, because the import sets every sound to its own target afterwards. That is also why before and after are equally loud in the game, and why one can compare them at all.

## What it did

![Six small charts, one for each family of sounds: remastered minus generated, by pitch. Weapons gained about two decibels below 1 kHz and lost one at the top, explosions changed little in tone, loops hardly at all](pictures/tone.png)

<!-- made: families -->
| Family | Files | Changed by | Bass, treble |
|---|---|---|---|
| Weapons | 32 | 19 % | +2.1 dB, −1.1 dB |
| Enemy guns and missiles | 10 | 14 % | +0.9 dB, −1.2 dB |
| Hits | 25 | 14 % | +0.7 dB, −0.3 dB |
| Explosions and debris | 24 | 41 % | +0.5 dB, −0.3 dB |
| Warnings, pickups, menus | 34 | 8 % | +0.9 dB, 0.0 dB |
| Loops and beds | 20 | 3 % | +0.1 dB, +0.3 dB |
<!-- /made -->

*Changed by:* what is left when one version is taken away from the other, measured against the sound. *Bass* is 80 to 400 Hz, *treble* 7 to 16 kHz. All of it is the middle value of the family.

- **Weapons** changed most in tone: more body, less edge.
- **Explosions and debris** have a high number because their waves have moved, not because they are other sounds. The tone is nearly the same. In `deb.collapse`, which changed most, the peaks stand 1.6 dB higher above the average than before.
- **Loops and beds** are nearly the same. That was the plan. A loop runs for minutes, and whatever is done to it is heard all the time.

Hear it for yourself: <!-- made: pairs -->
[the small laser](before-after.md#the-small-laser) · [a gun on the ground](before-after.md#a-gun-on-the-ground) · [a laser hits the sea](before-after.md#a-laser-hits-the-sea) · [a small explosion](before-after.md#a-small-explosion) · [a building explodes](before-after.md#a-building-explodes) · [a tower comes down](before-after.md#a-tower-comes-down) · [the burner of the engine](before-after.md#the-burner-of-the-engine) · [the chemical planet](before-after.md#the-chemical-planet) · [a crystal fountain](before-after.md#a-crystal-fountain) · [mission completed](before-after.md#mission-completed)
<!-- /made -->

## Do it again

You need the program. The steps, the folders and the traps are in [`docs/audio/README.md`](../../docs/audio/README.md). The remastered files are on the [release page](https://github.com/idlebg/StarfighterWebGL/releases/tag/v1.0.0-rc.1) as a ZIP, because no script can make them again. As soon as you change a recipe, the game takes the sound straight from the script, until the new one has been through the program too.
