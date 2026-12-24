<!-- Written by tools/make_sound_pages.py from docs/audio/SOUND_CATALOG.json and tools/sound_recipes.py. Do not edit: change those, then run it again. -->

# Before and after

[The sound library](README.md) · [How they were remastered](remaster.md) · [hear the pairs](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#pairs)

Ten sounds as the scripts made them and as they came back from the remaster, each as a pair of WAV files (48 kHz, 24 bit) with a picture. They lie in `workshop/sounds/pairs/`. On the listening page one can switch between the two while they play.

**Both of a pair are equally loud.** The louder one was turned down until the two measure the same, by 0.3 dB at most. Otherwise the louder one would always seem to be the better one.

In the pictures grey is before and orange is after. The blue line shows what changed, by pitch. All blue lines have the same scale, so one can compare them. Crest says how far the highest peak stands above the average: a sharp attack has a large one. The spectra and the numbers come from `tools/sound_compare.py`; it takes any two sound files:

```
python tools/sound_compare.py BEFORE.wav AFTER.wav -o compare.png
```

## The small laser

`wpn.laser.1`, variant 1. More body, less edge: two to three decibels more below 1 kHz, about one less above 5 kHz. The attack stands a decibel higher above the average.

![The small laser: both waveforms, both spectra, the difference, and loudness, true peak, crest and centre of the spectrum before and after](pairs/wpn.laser.1__v1.png)

[before.wav](pairs/wpn.laser.1__v1_generated.wav) · [after.wav](pairs/wpn.laser.1__v1_remastered.wav) · [all about this sound](weapons.md#wpnlaser1)

## A gun on the ground

`enm.gun`, variant 1. One to three decibels more between 50 and 300 Hz, one to two less above 5 kHz. The shape of the shot is the same.

![A gun on the ground: both waveforms, both spectra, the difference, and loudness, true peak, crest and centre of the spectrum before and after](pairs/enm.gun__v1.png)

[before.wav](pairs/enm.gun__v1_generated.wav) · [after.wav](pairs/enm.gun__v1_remastered.wav) · [all about this sound](enemies.md#enmgun)

## A laser hits the sea

`imp.water`, variant 3. The splash gained one to two decibels up to 2 kHz, the hiss above 5 kHz lost one. The centre of the spectrum sank by a fifth.

![A laser hits the sea: both waveforms, both spectra, the difference, and loudness, true peak, crest and centre of the spectrum before and after](pairs/imp.water__v3.png)

[before.wav](pairs/imp.water__v3_generated.wav) · [after.wav](pairs/imp.water__v3_remastered.wav) · [all about this sound](impacts.md#impwater)

## A small explosion

`exp.s`, variant 3. The spectrum is nearly the same, the shape is not: the wide, slow swings in the first 0.15 seconds are smaller, and the peaks stand a decibel higher above the average.

![A small explosion: both waveforms, both spectra, the difference, and loudness, true peak, crest and centre of the spectrum before and after](pairs/exp.s__v3.png)

[before.wav](pairs/exp.s__v3_generated.wav) · [after.wav](pairs/exp.s__v3_remastered.wav) · [all about this sound](impacts.md#exps)

## A building explodes

`exp.m`, variant 4. Look at the first 0.3 seconds: the wide, flat waves have broken up into finer ones. The rumble under 40 Hz lost up to a decibel, the middle gained half a one.

![A building explodes: both waveforms, both spectra, the difference, and loudness, true peak, crest and centre of the spectrum before and after](pairs/exp.m__v4.png)

[before.wav](pairs/exp.m__v4_generated.wav) · [after.wav](pairs/exp.m__v4_remastered.wav) · [all about this sound](impacts.md#expm)

## A tower comes down

`deb.collapse`, variant 1. The strongest change of the ten. A decibel less at the very bottom, one more everywhere above 200 Hz, and the single blows stand 1.6 dB higher above the average.

![A tower comes down: both waveforms, both spectra, the difference, and loudness, true peak, crest and centre of the spectrum before and after](pairs/deb.collapse__v1.png)

[before.wav](pairs/deb.collapse__v1_generated.wav) · [after.wav](pairs/deb.collapse__v1_remastered.wav) · [all about this sound](impacts.md#debcollapse)

## The burner of the engine

`eng.burner`, variant 1. A loop is meant to stay as it is, and it nearly does. Only the crackle above 5 kHz got a decibel brighter.

![The burner of the engine: both waveforms, both spectra, the difference, and loudness, true peak, crest and centre of the spectrum before and after](pairs/eng.burner__v1.png)

[before.wav](pairs/eng.burner__v1_generated.wav) · [after.wav](pairs/eng.burner__v1_remastered.wav) · [all about this sound](ship.md#engburner)

## The chemical planet

`amb.chem`, variant 1. Four seconds of a bed that lasts twelve. Wind and small bubbles are the same, but the one big bubble does not stick out as far any more: its peak is two decibels lower.

![The chemical planet: both waveforms, both spectra, the difference, and loudness, true peak, crest and centre of the spectrum before and after](pairs/amb.chem__v1.png)

[before.wav](pairs/amb.chem__v1_generated.wav) · [after.wav](pairs/amb.chem__v1_remastered.wav) · [all about this sound](ambience.md#ambchem)

## A crystal fountain

`pick.fountain`, variant 1. The highest peaks of the glass notes were held down by a good decibel, and the shimmer above 10 kHz is a little softer.

![A crystal fountain: both waveforms, both spectra, the difference, and loudness, true peak, crest and centre of the spectrum before and after](pairs/pick.fountain__v1.png)

[before.wav](pairs/pick.fountain__v1_generated.wav) · [after.wav](pairs/pick.fountain__v1_remastered.wav) · [all about this sound](signals.md#pickfountain)

## Mission completed

`ui.complete`, variant 1. One to one and a half decibels more between 80 and 250 Hz, under the chord. Everything else is within half a decibel of what it was.

![Mission completed: both waveforms, both spectra, the difference, and loudness, true peak, crest and centre of the spectrum before and after](pairs/ui.complete__v1.png)

[before.wav](pairs/ui.complete__v1_generated.wav) · [after.wav](pairs/ui.complete__v1_remastered.wav) · [all about this sound](interface.md#uicomplete)

---

[The sound library](README.md) · [How they were remastered](remaster.md)
