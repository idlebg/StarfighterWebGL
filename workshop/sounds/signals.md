<!-- Written by tools/make_sound_pages.py from docs/audio/SOUND_CATALOG.json and tools/sound_recipes.py. Do not edit: change those, then run it again. -->

# Warnings, pickups, radio

[The sound library](README.md) · 23 sounds, 34 files · [listen to them](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#signals)

What the ship tells its pilot. Each of these has to be told from the others at once, also in the middle of a fight. The radio of the wingmen has no voices: a few tones through a narrow band, opened and closed by a hiss.

| Sound | When it plays | Length × variants |
|---|---|---|
| [`warn.incoming`](#warnincoming) | Incoming SAM / missile, enemy fighter launched | 1.01 s |
| [`warn.lock`](#warnlock) | Lock-on acquired | 0.39 s |
| [`warn.close`](#warnclose) | A missile is near; two higher calls: it hits within a second | 0.09 s |
| [`warn.shields`](#warnshields) | Shields low or ship damaged (loop) | 1.20 s, loop |
| [`warn.alert`](#warnalert) | Defences active, flashing mission messages | 0.50 s |
| [`warn.pullup`](#warnpullup) | Ground ahead: PULL UP | 0.41 s |
| [`cue.hit`](#cuehit) | The player's shot hits | 0.06 s × 3 |
| [`cue.kill`](#cuekill) | The player destroys something | 0.31 s |
| [`pick.crystal`](#pickcrystal) | Crystal picked up | 1.31–1.41 s × 4 |
| [`pick.award`](#pickaward) | A recipe completed, power-up awarded | 2.09–2.21 s × 2 |
| [`pick.trap`](#picktrap) | A trap recipe (downgrade) | 1.09 s |
| [`pick.chute`](#pickchute) | A parachute crate dropped | 1.20 s |
| [`pick.fountain`](#pickfountain) | Crystal fountain | 2.64 s |
| [`pick.life`](#picklife) | Extra life | 1.75 s |
| [`cue.evade`](#cueevade) | A missile has lost you | 0.49 s |
| [`cue.target`](#cuetarget) | A target chosen by hand | 0.10 s |
| [`pick.level`](#picklevel) | A system goes up a level | 1.66 s |
| [`radio.send`](#radiosend) | An order goes out to the wingmen | 0.15 s |
| [`radio.ack`](#radioack) | A wingman answers | 0.26–0.30 s × 4 |
| [`radio.warn`](#radiowarn) | A wingman is in trouble | 0.43 s × 2 |
| [`radio.kill`](#radiokill) | A wingman destroys an enemy | 0.35 s × 2 |
| [`radio.lost`](#radiolost) | A wingman is shot down | 0.58 s |
| [`radio.msg`](#radiomsg) | A message comes in | 0.28 s |

[How to read the pictures](README.md#how-to-read-the-pictures) · [the words used here](README.md#words-used-here)

### warn.incoming

![Waveform and spectrogram of warn.incoming: Incoming SAM / missile, enemy fighter launched](spectrograms/warn.incoming.png)

**Incoming SAM / missile, enemy fighter launched.** Radar warning: three fast falling chirps then a two-tone warble.

*Built from:* FM chirps 1.8 → 1.3 kHz (ratio 1), warble 1400/1050 Hz every 60 ms, light drive, short room.

1.01 s · mono · one variant · −17.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#warn.incoming) · made by [`incoming`](../../tools/sound_recipes.py#L681-L697) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### warn.lock

![Waveform and spectrogram of warn.lock: Lock-on acquired](spectrograms/warn.lock.png)

**Lock-on acquired.** Lock tone: a double tick, a quick rising chirp and a steady pure tone.

*Built from:* Ticks, sine chirp 900 → 1400 Hz in 40 ms, then 1400 Hz with a weak 3rd harmonic, soft release.

0.39 s · mono · one variant · −17.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#warn.lock) · made by [`lock`](../../tools/sound_recipes.py#L700-L711) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### warn.close

![Waveform and spectrogram of warn.close: A missile is near; two higher calls: it hits within a second](spectrograms/warn.close.png)

**A missile is near; two higher calls: it hits within a second.** A dry, soft blip above the lock tone.

*Built from:* FM sine 1950 → 1720 Hz, ratio 2 with a small index, 62 ms, soft on and off, no room.

0.09 s · mono · one variant · −17.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#warn.close) · made by [`missile_close`](../../tools/sound_recipes.py#L714-L723) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### warn.shields

![Waveform and spectrogram of warn.shields: Shields low or ship damaged (loop)](spectrograms/warn.shields.png)

**Shields low or ship damaged (loop).** Cockpit alarm: two soft square pulses, F#5 then D#5, every 1.2 s.

*Built from:* Square tones low-passed at 3 kHz, short cockpit reflections folded circularly into the loop.

1.20 s · mono · loop without a seam · −20.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#warn.shields) · made by [`shields`](../../tools/sound_recipes.py#L726-L738) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### warn.alert

![Waveform and spectrogram of warn.alert: Defences active, flashing mission messages](spectrograms/warn.alert.png)

**Defences active, flashing mission messages.** A two-note descending alert, E6 → B5, with a low pulse.

*Built from:* FM bells (ratio 2) and a 110 Hz pulse.

0.50 s · mono · one variant · −17.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#warn.alert) · made by [`alert`](../../tools/sound_recipes.py#L741-L750) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### warn.pullup

![Waveform and spectrogram of warn.pullup: Ground ahead: PULL UP](spectrograms/warn.pullup.png)

**Ground ahead: PULL UP.** A rising whoop, 430 to 1150 Hz in a third of a second, cut short.

*Built from:* FM chirp (ratio 1) low-passed at 3.8 kHz over a saw an octave down, short cockpit reflections.

*In the game:* Rate 1.12 when the ground is under 0.6 s ahead.

0.41 s · mono · one variant · −17.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#warn.pullup) · made by [`pullup`](../../tools/sound_recipes.py#L753-L764) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### cue.hit

![Waveform and spectrogram of cue.hit: The player's shot hits](spectrograms/cue.hit.png)

**The player's shot hits.** A dry, bright tick.

*Built from:* Modal tick at 2.6 / 4.7 / 7.1 kHz and a 34 ms sine at 1.9 kHz, light drive.

0.06 s · mono · three variants · −24.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#cue.hit) · made by [`cue_hit`](../../tools/sound_recipes.py#L770-L778) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### cue.kill

![Waveform and spectrogram of cue.kill: The player destroys something](spectrograms/cue.kill.png)

**The player destroys something.** Two metal notes up, E6 to B6, on a short knock.

*Built from:* FM bells with a metallic ratio (1.41), 55 ms apart, a sine thump 150 to 80 Hz.

0.31 s · mono · one variant · −22.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#cue.kill) · made by [`cue_kill`](../../tools/sound_recipes.py#L781-L790) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### pick.crystal

![Waveform and spectrogram of pick.crystal: Crystal picked up](spectrograms/pick.crystal.png)

**Crystal picked up.** A crystalline chime with a sparkle: glass, not coins.

*Built from:* FM bell on A5 (ratio 3.5 = glassy), soft octave, high sparkle grains spread in stereo, a tiny low pop, small hall.

*In the game:* Colour 0..7 → D major pentatonic steps from A5.

1.31–1.41 s · stereo · four variants · −18.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#pick.crystal) · made by [`crystal`](../../tools/sound_recipes.py#L1271-L1287) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### pick.award

![Waveform and spectrogram of pick.award: A recipe completed, power-up awarded](spectrograms/pick.award.png)

**A recipe completed, power-up awarded.** A rising arpeggio of glass bells over a sub swell.

*Built from:* FM bells D6 F#6 A6 D7 at 70 ms steps, D3 sub swell, high shimmer, hall.

2.09–2.21 s · stereo · two variants · −18.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#pick.award) · made by [`award`](../../tools/sound_recipes.py#L1290-L1301) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### pick.trap

![Waveform and spectrogram of pick.trap: A trap recipe (downgrade)](spectrograms/pick.trap.png)

**A trap recipe (downgrade).** A sour descending tritone of glass and a low buzz.

*Built from:* FM bells B5 → F5 (ratio 1.414), square 73 Hz low-passed with wobble.

1.09 s · stereo · one variant · −18.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#pick.trap) · made by [`trap`](../../tools/sound_recipes.py#L1304-L1313) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### pick.chute

![Waveform and spectrogram of pick.chute: A parachute crate dropped](spectrograms/pick.chute.png)

**A parachute crate dropped.** Cloth flapping open and a soft beacon blip.

*Built from:* Band-passed noise with an 18 Hz flutter, two E6 blips.

1.20 s · mono · one variant · −18.0 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#pick.chute) · made by [`chute`](../../tools/sound_recipes.py#L1316-L1325) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### pick.fountain

![Waveform and spectrogram of pick.fountain: Crystal fountain](spectrograms/pick.fountain.png)

**Crystal fountain.** A cascade of glass sparkles climbing the scale.

*Built from:* Grains of pentatonic glass pings rising over 1.6 s, noise shimmer.

2.64 s · stereo · one variant · −18.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#pick.fountain) · made by [`fountain`](../../tools/sound_recipes.py#L1328-L1341) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### pick.life

![Waveform and spectrogram of pick.life: Extra life](spectrograms/pick.life.png)

**Extra life.** A warm major chord blooming with a bell on top.

*Built from:* D5 F#5 A5 D6 sines detuned in pairs, 80 ms attack, D7 bell, sub.

1.75 s · stereo · one variant · −18.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#pick.life) · made by [`life`](../../tools/sound_recipes.py#L1344-L1354) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### cue.evade

![Waveform and spectrogram of cue.evade: A missile has lost you](spectrograms/cue.evade.png)

**A missile has lost you.** The warning lets go: three soft notes stepping down, a breath out.

*Built from:* Sine-like bells E6 C#6 A5, 75 ms apart, a falling air sweep.

0.49 s · mono · one variant · −22.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#cue.evade) · made by [`cue_evade`](../../tools/sound_recipes.py#L1582-L1591) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### cue.target

![Waveform and spectrogram of cue.target: A target chosen by hand](spectrograms/cue.target.png)

**A target chosen by hand.** A small precise double tick with a tone.

*Built from:* Modal ticks at 3.1 / 5.2 kHz, sines G6 then C7, 30 ms each.

0.10 s · mono · one variant · −24.2 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#cue.target) · made by [`cue_target`](../../tools/sound_recipes.py#L1594-L1601) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### pick.level

![Waveform and spectrogram of pick.level: A system goes up a level](spectrograms/pick.level.png)

**A system goes up a level.** Power flowing in: a charge that climbs, locks with a glass note.

*Built from:* Saw pair A2 → A4 through a rising band-pass, crackle, then bells A5 + E6 over a D3 sub, hall.

1.66 s · stereo · one variant · −18.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#pick.level) · made by [`pick_level`](../../tools/sound_recipes.py#L1604-L1619) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### radio.send

![Waveform and spectrogram of radio.send: An order goes out to the wingmen](spectrograms/radio.send.png)

**An order goes out to the wingmen.** The transmit key: a click, one short chirp, the squelch.

*Built from:* Modal click, FM chirp 900 → 1250 Hz in a 420–3100 Hz band, 50 ms of hiss.

0.15 s · mono · one variant · −22.2 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#radio.send) · made by [`radio_send`](../../tools/sound_recipes.py#L1645-L1652) · played by [`sf_orders.js`](../../demo/js/sf_orders.js)

### radio.ack

![Waveform and spectrogram of radio.ack: A wingman answers](spectrograms/radio.ack.png)

**A wingman answers.** Squelch, two or three quick tones that rise, squelch: "understood".

*Built from:* FM tones in a radio band, each variant its own rhythm.

0.26–0.30 s · mono · four variants · −22.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#radio.ack) · made by [`radio_ack`](../../tools/sound_recipes.py#L1655-L1662) · played by [`sf_orders.js`](../../demo/js/sf_orders.js)

### radio.warn

![Waveform and spectrogram of radio.warn: A wingman is in trouble](spectrograms/radio.warn.png)

**A wingman is in trouble.** Hurried tones that fall, torn by static.

*Built from:* Four FM chirps 1500 → 1000 Hz, crackle over the band.

0.43 s · mono · two variants · −22.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#radio.warn) · made by [`radio_warn`](../../tools/sound_recipes.py#L1665-L1673) · played by [`sf_orders.js`](../../demo/js/sf_orders.js)

### radio.kill

![Waveform and spectrogram of radio.kill: A wingman destroys an enemy](spectrograms/radio.kill.png)

**A wingman destroys an enemy.** Three quick tones upwards: "got him".

*Built from:* FM tones on a major triad in the radio band.

0.35 s · mono · two variants · −22.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#radio.kill) · made by [`radio_kill`](../../tools/sound_recipes.py#L1676-L1680) · played by [`sf_orders.js`](../../demo/js/sf_orders.js)

### radio.lost

![Waveform and spectrogram of radio.lost: A wingman is shot down](spectrograms/radio.lost.png)

**A wingman is shot down.** A transmission that starts and tears into noise, then nothing.

*Built from:* Two tones, ring-modulated and bit-torn, a burst of static, a dead click.

0.58 s · mono · one variant · −18.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#radio.lost) · made by [`radio_lost`](../../tools/sound_recipes.py#L1683-L1696) · played by [`sf_orders.js`](../../demo/js/sf_orders.js)

### radio.msg

![Waveform and spectrogram of radio.msg: A message comes in](spectrograms/radio.msg.png)

**A message comes in.** A calm call sign: squelch, two even tones.

*Built from:* FM tones A5 and E5 in the radio band.

0.28 s · mono · one variant · −22.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#radio.msg) · made by [`radio_msg`](../../tools/sound_recipes.py#L1699-L1702) · played by [`sf_orders.js`](../../demo/js/sf_orders.js)

---

[← Big ships and stations](big-ships.md) · [The sound library](README.md) · [Menus and cockpit →](interface.md)
