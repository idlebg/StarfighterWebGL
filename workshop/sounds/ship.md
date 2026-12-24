<!-- Written by tools/make_sound_pages.py from docs/audio/SOUND_CATALOG.json and tools/sound_recipes.py. Do not edit: change those, then run it again. -->

# The ship

[The sound library](README.md) · 19 sounds, 19 files · [listen to them](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ship)

The engine is not one sound but several loops at once: turbine, exhaust, burner, wind. The game changes their level and their speed all the time with the thrust and the speed of the ship. Beside them: the legs, docking, the launch and the megaship.

| Sound | When it plays | Length × variants |
|---|---|---|
| [`eng.whine`](#engwhine) | The engine turbine, with thrust | 4.00 s, loop |
| [`eng.roar`](#engroar) | The engine exhaust, with thrust | 4.00 s, loop |
| [`eng.burner`](#engburner) | Full thrust: the burner | 3.00 s, loop |
| [`eng.air`](#engair) | Air over the hull, always; the only engine sound without thrust | 6.00 s, loop |
| [`eng.cabin`](#engcabin) | Cockpit view: cabin and avionics hum | 4.00 s, loop |
| [`eng.spray`](#engspray) | Skimming low over the sea | 3.00 s, loop |
| [`ship.respawn`](#shiprespawn) | A new ship | 2.87 s |
| [`ship.dock`](#shipdock) | Docking: pull-in and clamps | 2.82 s |
| [`ship.launch`](#shiplaunch) | Launch out of the bay | 2.62 s |
| [`dock.gate`](#dockgate) | A frame of light passed on the way into the bay | 1.66 s |
| [`dock.pull`](#dockpull) | The mothership holds the ship and brings it in | 3.00 s, loop |
| [`gear.down`](#geardown) | The legs fold out for the deck | 2.06 s |
| [`gear.up`](#gearup) | The legs fold in at the launch | 1.71 s |
| [`gear.settle`](#gearsettle) | The weight of the ship comes down on its legs | 1.65 s |
| [`mega.on`](#megaon) | The megaship comes together | 3.48 s |
| [`mega.low`](#megalow) | The megaship ends in a moment | 0.42 s |
| [`mega.off`](#megaoff) | The megaship breaks away | 1.92 s |
| [`eng.buffet`](#engbuffet) | Air tears at the wings in a hard turn | 3.00 s, loop |
| [`eng.skim`](#engskim) | Low over the land at speed | 3.00 s, loop |

[How to read the pictures](README.md#how-to-read-the-pictures) · [the words used here](README.md#words-used-here)

### eng.whine

![Waveform and spectrogram of eng.whine: The engine turbine, with thrust](spectrograms/eng.whine.png)

**The engine turbine, with thrust.** The turbine: a tonal whine with blade-pass sidebands over a shaft hum.

*Built from:* 1250 Hz turbine partials (1, 2, 3) with sidebands at ±62.5 Hz (shaft rate), shaft hum 62.5 Hz and 125 Hz, a little band-passed hiss; every tone completes whole cycles in 4 s.

*In the game:* Rate = 0.72 + 0.55 * thrust + 0.25 * speed (clamped 0.6..1.7).

4.00 s · mono · loop without a seam · −20.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#eng.whine) · made by [`whine`](../../tools/sound_recipes.py#L1091-L1107) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### eng.roar

![Waveform and spectrogram of eng.roar: The engine exhaust, with thrust](spectrograms/eng.roar.png)

**The engine exhaust, with thrust.** Exhaust: a broad, turbulent roar with low rumble.

*Built from:* Pink + brown noise band-passed 60 Hz - 1.8 kHz with combustion turbulence (random AM 18 Hz and 1.5 Hz), cross-faded seam.

*In the game:* Rate = 0.85 + 0.3 * thrust.

4.00 s · mono · loop without a seam · −20.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#eng.roar) · made by [`roar`](../../tools/sound_recipes.py#L1110-L1121) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### eng.burner

![Waveform and spectrogram of eng.burner: Full thrust: the burner](spectrograms/eng.burner.png)

**Full thrust: the burner.** Afterburner: a thick crackling rumble that sits under the roar.

*Built from:* Brown noise low-passed 400 Hz, a 200 Hz - 2 kHz band with a fast 40 Hz tremolo, Poisson crackle pops placed circularly.

3.00 s · mono · loop without a seam · −20.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#eng.burner) · made by [`burner`](../../tools/sound_recipes.py#L1124-L1139) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### eng.air

![Waveform and spectrogram of eng.air: Air over the hull, always; the only engine sound without thrust](spectrograms/eng.air.png)

**Air over the hull, always; the only engine sound without thrust.** Wind: gusting air with a faint whistle, wide in stereo.

*Built from:* Pink noise band-passed 250 Hz - 4 kHz with slow gusts (0.5 Hz), a narrow resonant whistle around 950 Hz drifting, partly independent left/right, cross-faded seam.

*In the game:* Rate = 0.8 + 0.5 * speed.

6.00 s · stereo · loop without a seam · −20.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#eng.air) · made by [`air`](../../tools/sound_recipes.py#L1142-L1158) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### eng.cabin

![Waveform and spectrogram of eng.cabin: Cockpit view: cabin and avionics hum](spectrograms/eng.cabin.png)

**Cockpit view: cabin and avionics hum.** Inside the cockpit: a 60 Hz electrical hum, a fan and a faint avionics whine.

*Built from:* 60 Hz with harmonics to 240 Hz, pink fan noise 150 Hz - 1.8 kHz, 3.9 kHz whine, 0.5 Hz breathing.

4.00 s · mono · loop without a seam · −20.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#eng.cabin) · made by [`cabin`](../../tools/sound_recipes.py#L1161-L1172) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### eng.spray

![Waveform and spectrogram of eng.spray: Skimming low over the sea](spectrograms/eng.spray.png)

**Skimming low over the sea.** Sea spray: hiss, droplet patter and a low wash.

*Built from:* High-passed noise with an 8 Hz tremolo, circular plip grains, low pink wash.

3.00 s · mono · loop without a seam · −20.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#eng.spray) · made by [`spray`](../../tools/sound_recipes.py#L1175-L1189) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ship.respawn

![Waveform and spectrogram of ship.respawn: A new ship](spectrograms/ship.respawn.png)

**A new ship.** Materialising: a rising shimmer and whoosh that lock into a bright dyad.

*Built from:* Six partials gliding up two octaves, noise band-pass rising 400 Hz → 6 kHz, sparkle grains, D5 + A5 bloom with a soft thump.

2.87 s · stereo · one variant · −16.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ship.respawn) · made by [`respawn`](../../tools/sound_recipes.py#L1212-L1230) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ship.dock

![Waveform and spectrogram of ship.dock: Docking: pull-in and clamps](spectrograms/ship.dock.png)

**Docking: pull-in and clamps.** Into the bay: a tractor hum rising, a servo, two heavy clamps, a pressure hiss, in a metal hangar.

*Built from:* Saw 55 → 70 Hz tractor, saw servo, modal clamps 95/240/515/1080 Hz with thumps, band-passed hiss, hangar IR.

2.82 s · stereo · one variant · −16.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ship.dock) · made by [`dock`](../../tools/sound_recipes.py#L1233-L1247) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ship.launch

![Waveform and spectrogram of ship.launch: Launch out of the bay](spectrograms/ship.launch.png)

**Launch out of the bay.** Catapult launch: a charging whine, a release bang, a roaring whoosh out of the hangar.

*Built from:* Rising sine + saw 300 Hz → 1.6 kHz, release thump and clunk, noise band-pass sweeping up and down (pass-by), hangar IR.

2.62 s · stereo · one variant · −16.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ship.launch) · made by [`launch`](../../tools/sound_recipes.py#L1250-L1265) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### dock.gate

![Waveform and spectrogram of dock.gate: A frame of light passed on the way into the bay](spectrograms/dock.gate.png)

**A frame of light passed on the way into the bay.** A soft glass note, each frame a step higher.

*Built from:* FM bell A4 with its octave, 6 ms attack, small hall.

*In the game:* One step of A major pentatonic per frame.

1.66 s · stereo · one variant · −22.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#dock.gate) · made by [`dock_gate`](../../tools/sound_recipes.py#L1708-L1715) · played by [`sf_docking.js`](../../demo/js/sf_docking.js)

### dock.pull

![Waveform and spectrogram of dock.pull: The mothership holds the ship and brings it in](spectrograms/dock.pull.png)

**The mothership holds the ship and brings it in.** A strong, calm hum around the ship, breathing slowly.

*Built from:* Sines 55/110/165 Hz with 1/3 Hz beats, a 660 Hz shimmer, air 200–900 Hz at 1.33 Hz.

3.00 s · stereo · loop without a seam · −20.0 LUFS on average · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#dock.pull) · made by [`dock_pull`](../../tools/sound_recipes.py#L1718-L1731) · played by [`sf_docking.js`](../../demo/js/sf_docking.js)

### gear.down

![Waveform and spectrogram of gear.down: The legs fold out for the deck](spectrograms/gear.down.png)

**The legs fold out for the deck.** Two door flaps clack open, a hydraulic motor winds the legs down, each leg locks.

*Built from:* Flap ticks 520/1240 Hz, a buzzing pump (saw 92 → 128 Hz with its third tone, band 260–2100 Hz), three locks 165/420/930 Hz 60 ms apart, hangar IR.

2.06 s · stereo · one variant · −16.1 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#gear.down) · made by [`gear_down`](../../tools/sound_recipes.py#L1735-L1749) · played by [`sf_ship_view.js`](../../demo/js/sf_ship_view.js)

### gear.up

![Waveform and spectrogram of gear.up: The legs fold in at the launch](spectrograms/gear.up.png)

**The legs fold in at the launch.** The locks let go, the motor pulls the legs in, the flaps shut with a dull thud.

*Built from:* Release ticks, pump 124 → 158 Hz for 0.55 s, two closing thuds 95/230 Hz, hangar IR.

1.71 s · stereo · one variant · −16.2 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#gear.up) · made by [`gear_up`](../../tools/sound_recipes.py#L1752-L1766) · played by [`sf_ship_view.js`](../../demo/js/sf_ship_view.js)

### gear.settle

![Waveform and spectrogram of gear.settle: The weight of the ship comes down on its legs](spectrograms/gear.settle.png)

**The weight of the ship comes down on its legs.** A soft heavy touch, the dampers breathe out, the deck answers with one low tone.

*Built from:* Three thumps 74 → 42 Hz within 50 ms, damper hiss 700–4200 Hz falling, a creak 210–330 Hz, deck modes 58/87/131 Hz, hangar IR.

1.65 s · stereo · one variant · −16.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#gear.settle) · made by [`gear_settle`](../../tools/sound_recipes.py#L1769-L1782) · played by [`sf_ship_view.js`](../../demo/js/sf_ship_view.js)

### mega.on

![Waveform and spectrogram of mega.on: The megaship comes together](spectrograms/mega.on.png)

**The megaship comes together.** Light draws in and rises for half a second, one deep blow, and eight heavy pieces lock one after the other while a bright chord opens and stays.

*Built from:* Charge: noise sweep 260 → 7000 Hz and a saw 110 → 440 Hz to 0.55 s; blow 96 → 36 Hz; chord D3 A3 D4 F#4 A4 D5 (detuned saws, low-pass 700 → 5200 → 1500 Hz, bells on top); locks at 0.85, 0.99, 1.11, 1.17, 1.27, 1.37, 1.47, 1.59 s, left and right; outdoor IR.

3.48 s · stereo · one variant · −16.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#mega.on) · made by [`mega_on`](../../tools/sound_recipes.py#L1854-L1881) · played by [`sf_ship_mega.js`](../../demo/js/sf_ship_mega.js)

### mega.low

![Waveform and spectrogram of mega.low: The megaship ends in a moment](spectrograms/mega.low.png)

**The megaship ends in a moment.** Two soft falling notes, like a lamp that is switched low.

*Built from:* FM bells 740 → 554 Hz, 90 ms apart, t60 0.30 s; the game lowers the rate step by step.

*In the game:* Rate 1.0 down to 0.82.

0.42 s · mono · one variant · −22.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#mega.low) · made by [`mega_low`](../../tools/sound_recipes.py#L1884-L1891) · played by [`sf_ship_mega.js`](../../demo/js/sf_ship_mega.js)

### mega.off

![Waveform and spectrogram of mega.off: The megaship breaks away](spectrograms/mega.off.png)

**The megaship breaks away.** The bolts let go all at once, pressure blows off, and the great engine sinks away under the small one.

*Built from:* Six releases within 0.14 s, burst of air 900–9000 Hz (0.6 s), chord A2 D3 A3 sliding down two octaves in 1.3 s through a closing low-pass, a last soft thud; outdoor IR.

1.92 s · stereo · one variant · −16.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#mega.off) · made by [`mega_off`](../../tools/sound_recipes.py#L1894-L1909) · played by [`sf_ship_mega.js`](../../demo/js/sf_ship_mega.js)

### eng.buffet

![Waveform and spectrogram of eng.buffet: Air tears at the wings in a hard turn](spectrograms/eng.buffet.png)

**Air tears at the wings in a hard turn.** A deep flutter of torn air that grows with the turn.

*Built from:* Noise 55–480 Hz broken by random 13–24 Hz gusts, a hiss 1.5–5 kHz following it, wide.

*In the game:* Rate = 0.9 + 0.25 * load.

3.00 s · stereo · loop without a seam · −20.0 LUFS on average · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#eng.buffet) · made by [`buffet`](../../tools/sound_recipes.py#L2224-L2238) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### eng.skim

![Waveform and spectrogram of eng.skim: Low over the land at speed](spectrograms/eng.skim.png)

**Low over the land at speed.** The ground rushing by just below: a torn rush with things whipping past, grit.

*Built from:* Noise 280 Hz - 5 kHz with 9–15 Hz tremolo per side, passing swishes, rock patter.

*In the game:* Rate = 0.75 + 0.5 * speed.

3.00 s · stereo · loop without a seam · −20.0 LUFS on average · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#eng.skim) · made by [`skim`](../../tools/sound_recipes.py#L2241-L2263) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

---

[← Hits and explosions](impacts.md) · [The sound library](README.md) · [Big ships and stations →](big-ships.md)
