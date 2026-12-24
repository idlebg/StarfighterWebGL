<!-- Written by tools/make_sound_pages.py from docs/audio/SOUND_CATALOG.json and tools/sound_recipes.py. Do not edit: change those, then run it again. -->

# Weapons

[The sound library](README.md) · 16 sounds, 38 files · [listen to them](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#weapons)

What the ship itself fires, drops and switches. These sounds play in the middle and at full level, because they come from one's own ship; only the wing pods have a place of their own. The laser has three sizes, and the game raises the pitch by a semitone for each level of the laser.

| Sound | When it plays | Length × variants |
|---|---|---|
| [`wpn.laser.1`](#wpnlaser1) | Player laser, power 1–2 | 0.60–0.66 s × 4 |
| [`wpn.laser.2`](#wpnlaser2) | Player laser, power 3–4 | 0.73–0.75 s × 4 |
| [`wpn.laser.3`](#wpnlaser3) | Player laser, power 5–8 | 1.39–1.53 s × 4 |
| [`wpn.beam.start`](#wpnbeamstart) | Beam laser switched on | 1.06 s |
| [`wpn.beam.loop`](#wpnbeamloop) | Beam laser firing (held) | 2.00 s, loop |
| [`wpn.beam.stop`](#wpnbeamstop) | Beam laser switched off | 0.70 s |
| [`wpn.missile`](#wpnmissile) | One of the ship's missiles is launched | 2.02–2.09 s × 3 |
| [`wpn.bomb`](#wpnbomb) | Mega bomb released | 1.58–1.61 s × 2 |
| [`wpn.mine`](#wpnmine) | Mine dropped | 0.70–0.71 s × 2 |
| [`wpn.ecm`](#wpnecm) | ECM fired | 1.44–1.50 s × 2 |
| [`wpn.empty`](#wpnempty) | No ammunition left | 0.08 s × 2 |
| [`wpn.select`](#wpnselect) | Weapon selected | 0.09 s × 3 |
| [`wpn.pod.fire`](#wpnpodfire) | Wing pod fires | 0.42–0.46 s × 3 |
| [`wpn.pod.ready`](#wpnpodready) | Wing pod attached | 0.51 s |
| [`rail.off`](#railoff) | A missile leaves its rail | 0.29–0.33 s × 2 |
| [`rack.fill`](#rackfill) | The next store takes its place on the pylon | 0.38–0.41 s × 3 |

[How to read the pictures](README.md#how-to-read-the-pictures) · [the words used here](README.md#words-used-here)

### wpn.laser.1

![Waveform and spectrogram of wpn.laser.1: Player laser, power 1–2](spectrograms/wpn.laser.1.png)

**Player laser, power 1–2.** Light plasma shot: bright FM zap falling fast, a dry crack and a small recoil thump.

*Built from:* FM zap (inharmonic ratio for a metallic edge) with an exponential pitch fall, a band-limited saw through a closing low-pass, a 4 ms noise crack, a pitched-down sine thump, a short outdoor reflection.

*In the game:* +1 semitone per laser level above the tier base.

0.60–0.66 s · stereo · four variants · −14.1 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.laser.1) · made by [`laser(tier=1)`](../../tools/sound_recipes.py#L232-L269) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### wpn.laser.2

![Waveform and spectrogram of wpn.laser.2: Player laser, power 3–4](spectrograms/wpn.laser.2.png)

**Player laser, power 3–4.** Heavier twin-plasma shot: detuned zaps, sizzle band, deeper recoil.

*Built from:* Two FM zaps slightly out of tune with each other, falling from about 2 kHz to 330 Hz, a band-limited saw through a closing low-pass, a sizzle band 3–8 kHz that flutters at 90 Hz, a 5 ms noise crack, a sine thump 135 → 48 Hz, saturation, a short outdoor reflection.

*In the game:* +1 semitone per laser level above the tier base.

0.73–0.75 s · stereo · four variants · −14.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.laser.2) · made by [`laser(tier=2)`](../../tools/sound_recipes.py#L232-L269) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### wpn.laser.3

![Waveform and spectrogram of wpn.laser.3: Player laser, power 5–8](spectrograms/wpn.laser.3.png)

**Player laser, power 5–8.** Heavy plasma cannon: sub punch, growling ring-modulated zap, electric crackle tail and shimmer.

*Built from:* A deep sine thump 96 → 34 Hz, an FM zap falling from about 1550 to 220 Hz, the same zap once more ring-modulated by 57 Hz (the growl), a 7 ms noise crack, electric crackle 2–9 kHz for 0.4 s, three short pings around 4 kHz, noise through a closing low-pass, saturation, an outdoor reflection.

*In the game:* +1 semitone per laser level above the tier base.

1.39–1.53 s · stereo · four variants · −14.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.laser.3) · made by [`laser(tier=3)`](../../tools/sound_recipes.py#L232-L269) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### wpn.beam.start

![Waveform and spectrogram of wpn.beam.start: Beam laser switched on](spectrograms/wpn.beam.start.png)

**Beam laser switched on.** Beam power-up: a rising FM sweep and an air whoosh that land on the beam loop.

*Built from:* FM 180 → 1100 Hz with rising index, low-passed noise opening up, a crackle burst where the beam locks.

1.06 s · stereo · one variant · −14.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.beam.start) · made by [`beam_start`](../../tools/sound_recipes.py#L294-L307) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### wpn.beam.loop

![Waveform and spectrogram of wpn.beam.loop: Beam laser firing (held)](spectrograms/wpn.beam.loop.png)

**Beam laser firing (held).** The beam itself: a humming, phasing plasma column with sizzle and sparks.

*Built from:* 110 Hz saw pair beating at 0.5 Hz, an FM layer at 440 Hz whose index wanders, a 2.5–7 kHz sizzle band with a fast random tremolo, sparse crackle. Every tone completes whole cycles in 2.0 s and the noise is cross-faded across the seam, so the loop is seamless.

2.00 s · stereo · loop without a seam · −20.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.beam.loop) · made by [`beam_loop`](../../tools/sound_recipes.py#L310-L337) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### wpn.beam.stop

![Waveform and spectrogram of wpn.beam.stop: Beam laser switched off](spectrograms/wpn.beam.stop.png)

**Beam laser switched off.** Beam power-down: the hum falls away with a last crackle and a soft thunk.

*Built from:* FM 1100 → 120 Hz falling with the index, crackle, small thump.

0.70 s · stereo · one variant · −14.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.beam.stop) · made by [`beam_stop`](../../tools/sound_recipes.py#L340-L350) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### wpn.missile

![Waveform and spectrogram of wpn.missile: One of the ship's missiles is launched](spectrograms/wpn.missile.png)

**One of the ship's missiles is launched.** Missile off the rail: ignition pop, a fluttering rocket roar that leaves fast, a falling whistle.

*Built from:* Ignition thump + crack + chuff; the motor is noise through a band-pass sweeping 2.2 kHz → 700 Hz with a combustion flutter (random AM 15–40 Hz) and a Doppler whistle 1.9 → 1.25 kHz; outdoor reflections.

2.02–2.09 s · stereo · three variants · −14.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.missile) · made by [`missile`](../../tools/sound_recipes.py#L353-L374) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### wpn.bomb

![Waveform and spectrogram of wpn.bomb: Mega bomb released](spectrograms/wpn.bomb.png)

**Mega bomb released.** Heavy release: a metal clunk and latch, a pneumatic puff, then a falling whistle as the bomb drops away.

*Built from:* Modal clunk (180/460/990/1720 Hz) excited by a short noise pulse, latch click, band-passed hiss, sine whistle 2.4 kHz → 700 Hz with airflow noise following it.

1.58–1.61 s · stereo · two variants · −16.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.bomb) · made by [`bomb`](../../tools/sound_recipes.py#L377-L392) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### wpn.mine

![Waveform and spectrogram of wpn.mine: Mine dropped](spectrograms/wpn.mine.png)

**Mine dropped.** A lighter clunk, a short servo whir and two soft arming beeps.

*Built from:* Modal clunk 240/610/1450 Hz, a saw servo through a band-pass, FM bell beeps on G6 and C7.

0.70–0.71 s · stereo · two variants · −16.1 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.mine) · made by [`mine`](../../tools/sound_recipes.py#L395-L406) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### wpn.ecm

![Waveform and spectrogram of wpn.ecm: ECM fired](spectrograms/wpn.ecm.png)

**ECM fired.** An electronic discharge: dense crackle collapsing, a ring-modulated sweep falling through the band, a low whump and a thin whine releasing.

*Built from:* Velvet crackle 3000 → 50 /s, FM 2.4 kHz → 140 Hz ring-modulated by 37 Hz, sine thump, faint rising whine, crackle grains alternating left/right.

1.44–1.50 s · stereo · two variants · −14.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.ecm) · made by [`ecm`](../../tools/sound_recipes.py#L409-L426) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### wpn.empty

![Waveform and spectrogram of wpn.empty: No ammunition left](spectrograms/wpn.empty.png)

**No ammunition left.** A dry trigger click with a muted denial buzz.

*Built from:* Modal click 2.8/5.1/7.3 kHz, low tick 380 Hz, 110 Hz square buzz.

0.08 s · mono · two variants · −24.3 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.empty) · made by [`empty`](../../tools/sound_recipes.py#L429-L438) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js), [`sf_orders.js`](../../demo/js/sf_orders.js)

### wpn.select

![Waveform and spectrogram of wpn.select: Weapon selected](spectrograms/wpn.select.png)

**Weapon selected.** A servo blip and a latch: the weapon selector turning.

*Built from:* Saw chirp 520 → 780 Hz through a band-pass, modal latch, tiny thump.

0.09 s · mono · three variants · −24.2 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.select) · made by [`select`](../../tools/sound_recipes.py#L441-L450) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### wpn.pod.fire

![Waveform and spectrogram of wpn.pod.fire: Wing pod fires](spectrograms/wpn.pod.fire.png)

**Wing pod fires.** A thin, fast laser tick from a wing pod: lighter than the ship's own laser.

*Built from:* FM zap 3.4 kHz → 1.3 kHz in 20 ms, a small crack and thump.

0.42–0.46 s · mono · three variants · −20.2 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.pod.fire) · made by [`pod_fire`](../../tools/sound_recipes.py#L453-L463) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### wpn.pod.ready

![Waveform and spectrogram of wpn.pod.ready: Wing pod attached](spectrograms/wpn.pod.ready.png)

**Wing pod attached.** A magnetic clamp and a short rising two-tone.

*Built from:* Modal clamp 150/420/880 Hz, FM blips A5 → D6.

0.51 s · stereo · one variant · −22.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wpn.pod.ready) · made by [`pod_ready`](../../tools/sound_recipes.py#L466-L474) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### rail.off

![Waveform and spectrogram of rail.off: A missile leaves its rail](spectrograms/rail.off.png)

**A missile leaves its rail.** A clamp opens, steel slides on steel, gone. It lies under the motor of the missile.

*Built from:* Clamp tick 900/2100/4300 Hz, a scrape 1.8 → 5 kHz of 70 ms, a dull knock of the freed pylon 150 Hz.

0.29–0.33 s · stereo · two variants · −16.2 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#rail.off) · made by [`rail_off`](../../tools/sound_recipes.py#L1785-L1796) · played by [`sf_ship_view.js`](../../demo/js/sf_ship_view.js)

### rack.fill

![Waveform and spectrogram of rack.fill: The next store takes its place on the pylon](spectrograms/rack.fill.png)

**The next store takes its place on the pylon.** A short pull of a hoist inside the wing, a weight finds its hooks, a latch.

*Built from:* Hoist whirr (square 210 → 260 Hz, band 500–3000 Hz) 0.14 s, hook clunk 240/560/1250 Hz with a small thump, latch tick 2.4 kHz, small room.

*In the game:* Rate 0.94–1.06 from store to store.

0.38–0.41 s · stereo · three variants · −20.2 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#rack.fill) · made by [`rack_fill`](../../tools/sound_recipes.py#L1799-L1811) · played by [`sf_ship_view.js`](../../demo/js/sf_ship_view.js)

---

[The sound library](README.md) · [Enemies →](enemies.md)
