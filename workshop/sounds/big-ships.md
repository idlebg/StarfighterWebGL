<!-- Written by tools/make_sound_pages.py from docs/audio/SOUND_CATALOG.json and tools/sound_recipes.py. Do not edit: change those, then run it again. -->

# Big ships and stations

[The sound library](README.md) · 10 sounds, 15 files · [listen to them](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#big-ships)

Everything that is much larger than the player: the engines of a mothership, a hull that breaks, the end of a station, the net of beams in space.

| Sound | When it plays | Length × variants |
|---|---|---|
| [`big.engine`](#bigengine) | The mothership's engines | 6.00 s, loop |
| [`net.hum`](#nethum) | A tractor beam close by | 4.00 s, loop |
| [`net.snap`](#netsnap) | The beams of a dead satellite whip back | 1.30–1.37 s × 2 |
| [`net.free`](#netfree) | A caught pilot is free | 1.77 s |
| [`big.groan`](#biggroan) | A big ship's hull gives way | 4.58–4.65 s × 2 |
| [`big.inner`](#biginner) | An explosion inside a big hull | 1.89–1.91 s × 3 |
| [`big.heart`](#bigheart) | The heart of a station charges before it goes up | 1.90 s |
| [`big.nova`](#bignova) | The heart of a station goes up | 5.72 s |
| [`big.tear`](#bigtear) | A big piece tears off a hull | 1.76–1.88 s × 2 |
| [`big.station`](#bigstation) | A station or platform close by | 6.00 s, loop |

[How to read the pictures](README.md#how-to-read-the-pictures) · [the words used here](README.md#words-used-here)

### big.engine

![Waveform and spectrogram of big.engine: The mothership's engines](spectrograms/big.engine.png)

**The mothership's engines.** A capital ship passing: a massive throbbing drone with a high hum.

*Built from:* 41 Hz with 8 harmonics against a partner 1/6 Hz higher (one slow beat per loop), 0.5 Hz throb, low-passed rumble, 330 Hz hum, vent hiss; whole cycles in 6 s.

*In the game:* Doppler from the relative velocity (the original bent it by the distance change).

6.00 s · mono · loop without a seam · −20.0 LUFS on average · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#big.engine) · made by [`big_engine`](../../tools/sound_recipes.py#L1192-L1209) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### net.hum

![Waveform and spectrogram of net.hum: A tractor beam close by](spectrograms/net.hum.png)

**A tractor beam close by.** Something enormous is under tension: a deep hum with slow beats and a thin electric grain on top.

*Built from:* Tones 46/92/138/184/276 Hz with beats of 0.5 and 0.75 Hz, a hollow band 380–760 Hz moving at 0.25 Hz, fine sparks from 2 kHz up, all of it on whole cycles of 4 s.

4.00 s · mono · loop without a seam · −20.0 LUFS on average · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#net.hum) · made by [`net_hum`](../../tools/sound_recipes.py#L1915-L1930) · played by [`sf_net.js`](../../demo/js/sf_net.js)

### net.snap

![Waveform and spectrogram of net.snap: The beams of a dead satellite whip back](spectrograms/net.snap.png)

**The beams of a dead satellite whip back.** A cable under huge tension parts: a dry crack, then the long falling twang running away.

*Built from:* Crack 4 ms, zap 5200 → 240 Hz, FM string 980 → 74 Hz with a wobble (1 s), low blow 88 → 34 Hz, nine small cracks behind it, hall IR.

1.30–1.37 s · mono · two variants · −16.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#net.snap) · made by [`net_snap`](../../tools/sound_recipes.py#L1933-L1947) · played by [`sf_net.js`](../../demo/js/sf_net.js)

### net.free

![Waveform and spectrogram of net.free: A caught pilot is free](spectrograms/net.free.png)

**A caught pilot is free.** The hum lets go with a breath, and three open notes rise.

*Built from:* Falling hum 138 → 46 Hz (0.38 s), air 500 → 5200 Hz, bells G4 D5 G5 90 ms apart, a hall with a long soft tail.

1.77 s · stereo · one variant · −18.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#net.free) · made by [`net_free`](../../tools/sound_recipes.py#L1950-L1961) · played by [`sf_net.js`](../../demo/js/sf_net.js)

### big.groan

![Waveform and spectrogram of big.groan: A big ship's hull gives way](spectrograms/big.groan.png)

**A big ship's hull gives way.** Steel under far too much load: long groans that bend, slip and moan.

*Built from:* Stick-slip pulses 14–45 Hz into hull modes 74–690 Hz that bend, a low rumble, plates knocking, hangar and open air.

4.58–4.65 s · mono · two variants · −16.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#big.groan) · made by [`groan`](../../tools/sound_recipes.py#L2101-L2123) · played by [`sf_station_end.js`](../../demo/js/sf_station_end.js), [`sf_wrecks.js`](../../demo/js/sf_wrecks.js)

### big.inner

![Waveform and spectrogram of big.inner: An explosion inside a big hull](spectrograms/big.inner.png)

**An explosion inside a big hull.** A blast behind armour: a dull double thump, the hull ringing, things falling inside.

*Built from:* Thumps 62 → 28 Hz 90 ms apart, noise low-passed at 700 Hz, hull modes 96–410 Hz, rattle, hangar.

1.89–1.91 s · mono · three variants · −14.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#big.inner) · made by [`inner`](../../tools/sound_recipes.py#L2126-L2137) · played by [`sf_station_end.js`](../../demo/js/sf_station_end.js), [`sf_wrecks.js`](../../demo/js/sf_wrecks.js)

### big.heart

![Waveform and spectrogram of big.heart: The heart of a station charges before it goes up](spectrograms/big.heart.png)

**The heart of a station charges before it goes up.** A hum from inside that climbs and gets tight, beats faster and faster, sucks the air in, and holds its breath.

*Built from:* Saws 46 → 197 Hz, a narrow band 180 Hz → 3.1 kHz over their upper tones, a tremolo 3.5 → 42 Hz, air 0.5 → 6 kHz with the square of the time; the last 40 ms are silent.

1.90 s · mono · one variant · −16.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#big.heart) · made by [`big_heart`](../../tools/sound_recipes.py#L2141-L2158) · played by [`sf_station_end.js`](../../demo/js/sf_station_end.js)

### big.nova

![Waveform and spectrogram of big.nova: The heart of a station goes up](spectrograms/big.nova.png)

**The heart of a station goes up.** One stroke that splits everything, a second wave behind it, then a long deep roll in which the whole wreck rings and falls apart.

*Built from:* Crack, thump 86 → 22 Hz, body 8 kHz → 120 Hz over 3.6 s; a second thump 70 → 24 Hz at 0.17 s, a split FM fall 2.4 kHz → 90 Hz, sines 27.5/41 Hz, torn gas 3.8 kHz → 140 Hz, hull modes 61–455 Hz, debris for 5 s, far slaps.

5.72 s · mono · one variant · −10.2 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#big.nova) · made by [`big_nova`](../../tools/sound_recipes.py#L2161-L2177) · played by [`sf_station_end.js`](../../demo/js/sf_station_end.js)

### big.tear

![Waveform and spectrogram of big.tear: A big piece tears off a hull](spectrograms/big.tear.png)

**A big piece tears off a hull.** Metal under load: a rasping groan that climbs, then it snaps and rings.

*Built from:* Stick-slip pulses 26 → 150 Hz into hull modes 132–1480 Hz that bend upwards, torn noise 0.9 → 3.6 kHz in shreds, at 0.6 s a snap: crack, thump 120 → 48 Hz, plates 180–1900 Hz, a few splinters.

1.76–1.88 s · mono · two variants · −14.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#big.tear) · made by [`big_tear`](../../tools/sound_recipes.py#L2180-L2205) · played by [`sf_station_end.js`](../../demo/js/sf_station_end.js)

### big.station

![Waveform and spectrogram of big.station: A station or platform close by](spectrograms/big.station.png)

**A station or platform close by.** A place where people work: deep machinery, a slow turning weight, far clanks.

*Built from:* Hum 48 / 96 / 144 Hz, a rotor swell at 0.5 Hz, air 120–700 Hz, circular clanks through a hangar.

6.00 s · mono · loop without a seam · −20.0 LUFS on average · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#big.station) · made by [`station`](../../tools/sound_recipes.py#L2208-L2221) · played by [`sf_station_view.js`](../../demo/js/sf_station_view.js)

---

[← The ship](ship.md) · [The sound library](README.md) · [Warnings, pickups, radio →](signals.md)
