# The sound library

[Workshop](../README.md) · **The sounds** · [How exact it is](../exact/README.md) · [Ships and buildings](../models/README.md) · [The picture](../picture/README.md)

![A wall of 135 small spectrograms, one for every sound of the game: at the top left clicks of a few hundredths of a second, at the bottom right the beds of the planets, twelve seconds long](pictures/wall.jpg)

<!-- made: counts -->
**135 sounds in 238 files, and every one of them is generated.** A Python script makes each sound out of sine waves, noise and filters. There is no recording in it, no sample pack, and nothing of the game of 1995.
<!-- /made -->

All of it is free under the [MIT licence](https://github.com/idlebg/StarfighterWebGL/blob/main/LICENSE): take what you like for your own projects, also for ones you sell. The one condition is that the text of the licence goes along. The picture shows every sound once, sorted by length.

| You want to | Go to |
|---|---|
| **hear them** | [The listening page](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html). It plays every sound through the mixer of the game: near and far, left and right, before and after the remaster. In a copy of this repository a double-click on `workshop/sounds/listen.html` opens the same page |
| **have the WAV files** | [The release page](https://github.com/idlebg/StarfighterWebGL/releases/tag/v1.0.0-rc.1): one ZIP with all 238 generated files (94 MB), one with the 145 remastered ones (69 MB) |
| **look one up** | The eight pages below. Every sound has its picture there, what it is for, how it is built and which lines of code make it |
| **see how it is done** | [How a sound is made](#how-a-sound-is-made), [how they were remastered](remaster.md), [ten pairs, before and after](before-after.md) |
| **change one** | [Make your own](#make-your-own) |

[![The listening page: a list of all sounds with small spectrograms, beside it one sound in detail with its picture, its variants and its numbers, at the foot the mixer with volume, distance and direction and a live picture of what comes out](pictures/listen.jpg)](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html)

## The sounds

<!-- made: groups -->
| Page | Sounds | What is on it |
|---|---|---|
| [Weapons](weapons.md) | 16 in 38 files | lasers, the beam, missile, bomb, mine, ECM, wing pods, the pylons |
| [Enemies](enemies.md) | 12 in 32 files | guns, missiles, enemy fighters, a tank, shots that pass close by |
| [Hits and explosions](impacts.md) | 20 in 58 files | shots that land, explosions from small to huge, debris, fire |
| [The ship](ship.md) | 19 in 19 files | engine, wind, landing legs, docking, launch, the megaship |
| [Big ships and stations](big-ships.md) | 10 in 15 files | motherships, breaking hulls, the end of a station, the net of beams |
| [Warnings, pickups, radio](signals.md) | 23 in 34 files | alarms, hit and kill marks, crystals and awards, the wingmen |
| [Menus and cockpit](interface.md) | 23 in 29 files | menus, messages, mission results, the cockpit glass, slow motion |
| [Ambience and weather](ambience.md) | 12 in 13 files | a bed for every kind of world, the menu, the hangar, rain, thunder |
<!-- /made -->

## How to read the pictures

![The shot of the small laser as waveform and as spectrogram, with a word at each thing one can see: a click, a line that falls, a bright spot at the bottom, a cloud of noise](pictures/reading.jpg)

Time runs from left to right. The orange curve is the **waveform**: how far the loudspeaker moves. Under it is the **spectrogram**: low notes at the bottom, high notes at the top, and the brighter a place, the louder.

Every picture has its own length and its own brightness. So the brightness of two pictures says nothing about which sound is louder; the number beside them does.

## How a sound is made

This is the way of one shot from its function to the loudspeaker. The sound is called `wpn.laser.1`: the small laser of the player's ship, the first of its four variants. The pictures were drawn while the real function ran.

### 1. The recipe

Every sound is a function in [`tools/sound_recipes.py`](../../tools/sound_recipes.py). The laser has one function for its three sizes. This is the part for the smallest:

<!-- made: recipe -->
```python
def laser(rng, tier):
    j = J(rng, 0.05)
    if tier == 1:
        m = Mix(0.42, 1)
        m.add(zap(rng, 2700 * j, 540 * j, 0.16, ratio=1.41 * J(rng, .02), i0=3.6, i1=0.3, tau=0.028), 0, 0.9)
        m.add(tv_filter(saw(chirp_exp(1350 * j, 270 * j, ns(0.14), 0.035), ns(0.14)), 'lp',
                        chirp_exp(9000, 900, ns(0.14), 0.04), 1.1) * env_ad(ns(0.14), 0.001, 0.11), 0, 0.32)
        m.add(crack(rng, 0.004, 2200), 0, 0.5)
        m.add(noise_hit(rng, 0.06, 300, 3200, alpha=1), 0, 0.22)
        m.add(thump(rng, 170 * j, 64, 0.09, drive=1.4), 0, 0.32)
        x = sat(m.out(), 1.6)
        return trim(space(haas(x, rng, amount=0.22), rng, 'out_s', -17))
```

The parts it calls stand further up in the same file. This is the zap:

```python
def zap(rng, f0, f1, t60, ratio=1.5, i0=4.0, i1=0.3, tau=None, attack=0.0008):
    n = ns(t60 * 1.1)
    f = chirp_exp(f0, f1, n, tau or t60 / 4.0)
    idx = env_points(n, [(0, i0), (t60, i1)], 'exp')
    return fm(f, ratio, idx, n, rng.random()) * env_ad(n, attack, t60)
```

[The whole function](../../tools/sound_recipes.py#L232-L269) · [the parts](../../tools/sound_recipes.py#L77) · [oscillators, filters, echo](../../tools/sound_dsp.py)
<!-- /made -->

`rng` is the source of everything random. It starts from the name of the sound and the number of the variant, so the same name always gives the same sound, sample by sample. (With another version of numpy a sample may differ in the last of its 24 bits.) `J(rng, 0.05)` is a small accident on purpose: up to five percent higher or lower. That is how one recipe gives four shots that are alike but not the same. The game never plays the same one twice in a row.

### 2. Five layers

`m` is the mix. Each `m.add` puts one layer into it, with its start and its level.

![The five layers of the shot one under the other, each as waveform and spectrogram: zap, saw, crack, breath and thump, and at the bottom the sum of all five](pictures/laser-layers.jpg)

<!-- made: layers -->
| Layer | What it is | What it is for | Energy |
|---|---|---|---|
| **Zap** | a sine that falls from 2,594 to 519 Hz, bent by a second one (FM) | the voice of the shot | −1 dB |
| **Saw** | a buzzing tone, 1,297 to 259 Hz, through a filter that closes | the rasp in it | −13 dB |
| **Crack** | 4 ms of noise above 2,200 Hz | makes it start at once | −16 dB |
| **Breath** | 60 ms of soft noise, 300 to 3,200 Hz | air | −20 dB |
| **Thump** | a sine that falls from 163 to 64 Hz | the recoil | −14 dB |

Energy: each layer against all five together. The recipe says 2,700 Hz; by the accident of its number this variant came out 4 percent lower.
<!-- /made -->

### 3. Saturation, width, a place

![Left: the first six thousandths of a second before and after the saturation, the high peaks are gone. Right: the level over time, the dry shot falls away quickly, with its echoes it lasts three times as long](pictures/laser-place.png)

- **`sat`** bends the sum softly, as an overdriven amplifier does. The peaks get round, and new overtones appear.
- **`haas`** makes left and right out of one: a few very short, delayed copies that are not the same on both sides.
- **`space`** puts the shot outdoors: two echoes, as from the ground and from a hill, and a short room that gets darker while it dies away. The room is no recording either. It is noise in the shape of a room.
- **`trim`** cuts where nothing is left to hear.

<!-- made: place -->
The highest peak went down from 1.77 to 0.68, and the distance from the peak to the average (the crest) from 23.6 to 17.5 dB. The echoes come after 45 and 101 thousandths of a second. Dry, the shot is over after 0.18 seconds; with its place it lasts 0.66.
<!-- /made -->

### 4. The level

An explosion has to be louder than a click in a menu, every time. So each kind of sound has a loudness it must reach. It is measured the way broadcasters do it (LUFS, after ITU-R BS.1770): for a single sound in its loudest 0.4 seconds, for a loop over its whole length. [`tools/make_sounds.py`](../../tools/make_sounds.py) turns each sound up or down until it is there.

<!-- made: level -->
| Target | What | Sounds |
|---|---|---|
| −10 LUFS | a big ship or one's own ship blows up | 3 |
| −11 LUFS | a large explosion | 1 |
| −12 LUFS | a building explodes | 1 |
| −14 LUFS | one's own weapons, hits on one's own hull, small explosions | 16 |
| −15 LUFS | enemy fire | 7 |
| −16 LUFS | shots that land, bombs, docking and launch, the megaship | 20 |
| −17 LUFS | warnings, shots that pass close by, far explosions, thunder | 9 |
| −18 LUFS | crystals and awards, the end of a mission | 13 |
| −20 LUFS | the engine and other loops, small debris | 23 |
| −22 LUFS | menus, radio, the mark for a kill | 22 |
| −24 LUFS | clicks and ticks | 8 |
| −27 LUFS | the beds of the planets, the softest ticks | 10 |
| −31 LUFS | space, the menu | 2 |
<!-- /made -->

A bigger number is louder, and all of them are negative: 0 is the loudest there can be. No peak may stand higher than −1 dB. A **limiter** sees to that: it turns the sound down for a moment, just before a peak that is too high.

![The first quarter of a second of a small explosion before and after the limiter, with the ceiling as a dashed line, and under it how much the limiter takes away](pictures/limiter.png)

<!-- made: limiter -->
This laser never gets there: at its −14 LUFS its highest point stands at −2.4 dB, so the limiter has nothing to do. An explosion is another matter. In `exp.s` the crack at the start would stand 23 dB above the ceiling. The limiter sees it coming, turns the sound down by up to 23 dB, and lets go again within a tenth of a second. 71 of the 238 files need it.
<!-- /made -->

### 5. The remaster

Most of the sounds then went through Platinum Notes 4, a mastering program. This is what it did to the shot: more below 1 kHz, a little less at the top, and an attack that stands higher.

![The shot before and after the remaster: both waveforms, both spectra, the difference and four numbers](pairs/wpn.laser.1__v1.png)

How that works, which settings it had and why, says the page [How they were remastered](remaster.md). Nine more pairs like this one are in [Before and after](before-after.md).

### 6. Into the page

The game has to start with a double-click, without a server and without a network. So its sounds lie in its scripts as text: packed as Ogg Opus, written as base64.

<!-- made: packing -->
| The shot as | Size |
|---|---|
| WAV, 48 kHz, 24 bit, stereo | 188,756 bytes |
| Ogg Opus | 9,380 bytes |
| base64, as it stands in `demo/data/sfx_wpn.js` | 12,508 characters |

All 238 files together: 3.5 MB of Opus, 4.7 MB as text.
<!-- /made -->

![Left: the clip as it is stored, with twenty thousandths of a second of silence before the shot and a small ripple in it just before the attack. Right: the spectrum before and after packing, two lines that lie on each other](pictures/packing.png)

Opus blurs the first and the last moments of a file. So every clip carries 20 thousandths of a second of something else on both sides: silence around a shot, its own other end around a loop. The small ripple before the line in the picture is such a blur. The game cuts it away, and nobody ever hears it.

### 7. In the game

Three scripts play it. [`sf_sound_bank.js`](../../demo/js/sf_sound_bank.js) unpacks a sound when it is needed for the first time, [`sf_audio_director.js`](../../demo/js/sf_audio_director.js) knows which event plays which sound, and [`sf_mixer.js`](../../demo/js/sf_mixer.js) mixes them.

The laser of one's own ship plays in the middle and at full level. The game raises its pitch by a semitone with each level of the laser, and by a little more or less than that from shot to shot. A sound that has a place in the world gets more. The pictures show the same shot as if somebody else had fired it; what they show is what came out of the mixer of the game.

![Above: the shot at 3, 15, 50 and 120 cells, each time darker and with less of its high notes. Below left: a shot from the right reaches the right ear first and louder. Below right: when a big ship blows up, the engine and the wind go down by nine decibels for almost a second and come back slowly](pictures/mixer.jpg)

<!-- made: mixer -->
| Distance | Level | Highs up to | Share of the room |
|---|---|---|---|
| 3 cells | full | 20 kHz | 0.06 |
| 15 cells | −14 dB | 5.5 kHz | 0.30 |
| 50 cells | −24 dB | 2.1 kHz | 0.34 |
| 120 cells | −32 dB | 1.0 kHz | 0.35 |
<!-- /made -->

- **Distance:** within 3 cells a sound has its full level; at twice the distance it has half. Loud things start to fade later: a big ship's end at 12 cells. (The map is 256 cells wide.)
- **Air:** the farther away, the fewer high notes arrive, as with thunder.
- **Room:** a small echo that all sounds with a place share. From far away one hears more of it.
- **Two ears:** the browser computes how a sound from that side reaches the left and the right ear (HRTF). With headphones one can tell where it comes from.
- **Room for the big ones:** a great blast turns down everything but the warnings for a moment.
- **At most 40 at once:** when there are more, the least important one stops. Loops always go on.

## Make your own

With Python 3 and `pip install numpy scipy soundfile matplotlib pillow`:

```
python tools/make_sounds.py --only wpn.laser.1     # make this sound again: WAV, measurements, the copy in the game
python tools/make_sound_pages.py                   # its picture and these pages
node tests/sound_test.js                           # is every sound within its limits?
```

Change a number in the recipe, run the first line, open `workshop/sounds/listen.html`: there is your shot. The first run makes all the WAV files and takes a minute or two, the ones after it a few seconds.

You have a WAV of your own? Drop it on the listening page, and you hear it in place of any sound, through the mixer of the game. How it gets into the game says [`docs/audio/DELIVERY.md`](../../docs/audio/DELIVERY.md). Every measurement of every file is in [`docs/audio/SOUND_CATALOG.json`](../../docs/audio/SOUND_CATALOG.json).

## Words used here

<details>
<summary>What a zap, a band-pass and a crest are</summary>

| Word | What it means |
|---|---|
| Sine, saw, square | The simplest tones: a pure one, a buzzing one, a hollow one |
| FM | One tone shakes another very fast. New overtones come out: metal, glass, lasers |
| Noise | Everything at once. White noise hisses, pink noise is softer, brown noise rumbles |
| Low-pass, high-pass, band-pass | A filter that lets only the low notes through, only the high ones, or a piece in between |
| Modal | A thing that is struck: a few tones that die away, each at its own speed. Steel, stone, a hull |
| Grains | Hundreds of tiny sounds, strewn at random: debris, rain, crackle |
| Thump, crack, sub | A deep tone that falls quickly. A few thousandths of a second of noise. The part one feels more than hears |
| IR (impulse response), hall, hangar, outdoor echo | The answer of a place to a single clap. A sound that is multiplied with it stands in that place |
| Saturation, drive | Peaks are bent instead of cut. It sounds warmer, or dirtier |
| Seam, circular | A loop is seamless when its end runs into its start. Things in it are placed in a circle, so that they may cross the seam |
| Rate | How fast the game plays a sound: 1 is as it was made, 1.2 is a little faster and higher |
| Variant | The same recipe with other random numbers. The game takes one by chance, never the same twice in a row |
| LUFS | Loudness as the ear feels it. −10 is loud, −30 is soft |
| True peak, dBTP | The highest point of the curve, also between two samples |
| Crest | How far the highest peak stands above the average. A sharp attack has a large one |
| dB | A step in level. 6 dB more is twice the height of the wave, 1 dB is hardly to be heard |

</details>

## What is open

These sounds were judged by their measurements and by their pictures. Nobody has gone through all of them by ear yet. The ones that came after the remaster never went through it. If a sound annoys you, or if you make a better one, I want to know: [open an issue](https://github.com/idlebg/StarfighterWebGL/issues) or send a pull request.

---

[Workshop](../README.md) · **The sounds** · [How exact it is](../exact/README.md) · [Ships and buildings](../models/README.md) · [The picture](../picture/README.md)
