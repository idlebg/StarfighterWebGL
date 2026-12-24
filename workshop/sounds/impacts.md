<!-- Written by tools/make_sound_pages.py from docs/audio/SOUND_CATALOG.json and tools/sound_recipes.py. Do not edit: change those, then run it again. -->

# Hits and explosions

[The sound library](README.md) · 20 sounds, 58 files · [listen to them](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#impacts)

What a shot does where it lands, and what falls down afterwards. An explosion is built from five parts: a crack, a deep thump, a body of noise that gets darker, a rumble, and falling pieces.

| Sound | When it plays | Length × variants |
|---|---|---|
| [`imp.ground`](#impground) | Laser hits the ground | 0.65–0.69 s × 4 |
| [`imp.water`](#impwater) | Laser hits the sea | 0.76–0.79 s × 3 |
| [`imp.object`](#impobject) | Laser hits a structure | 0.59–0.63 s × 4 |
| [`imp.hull`](#imphull) | The player is hit by a laser | 0.35–0.36 s × 4 |
| [`imp.missile`](#impmissile) | The player is hit by a missile | 1.62–1.80 s × 2 |
| [`imp.thud`](#impthud) | Bounce off a hill top or the ceiling, big ship bump | 0.47–0.50 s × 3 |
| [`imp.scrape`](#impscrape) | Hill impact that digs (dent) | 1.23–1.25 s × 3 |
| [`dmg.system`](#dmgsystem) | A system downgraded | 0.81 s × 2 |
| [`exp.s`](#exps) | A small explosion: a missile, a bomb or a small thing on the ground | 0.96–1.05 s × 4 |
| [`exp.m`](#expm) | A medium explosion: a building, a missile that hits | 1.90–1.96 s × 4 |
| [`exp.l`](#expl) | A large explosion: a big building, a mine | 3.19–3.81 s × 3 |
| [`exp.xl`](#expxl) | A huge explosion: a big ship, a mega bomb | 5.41–5.50 s × 2 |
| [`exp.player`](#expplayer) | The player's ship destroyed | 3.52–3.58 s × 2 |
| [`exp.far`](#expfar) | Any explosion far away | 3.30–3.61 s × 3 |
| [`deb.bits`](#debbits) | Debris lands | 0.36–0.45 s × 4 |
| [`deb.collapse`](#debcollapse) | A section dies in a chain, a foundation collapses | 3.72–3.86 s × 2 |
| [`fire.loop`](#fireloop) | A burning wreck nearby | 4.00 s, loop |
| [`cloak.hit`](#cloakhit) | The skin of light of a cloaked ship breaks | 0.46–0.48 s × 2 |
| [`exp.rock`](#exprock) | A rock breaks apart | 1.25–1.34 s × 3 |
| [`imp.grit`](#impgrit) | Small stones or shards hit the hull | 0.25–0.39 s × 3 |

[How to read the pictures](README.md#how-to-read-the-pictures) · [the words used here](README.md#words-used-here)

### imp.ground

![Waveform and spectrogram of imp.ground: Laser hits the ground](spectrograms/imp.ground.png)

**Laser hits the ground.** A small dirt strike: crack, thump, a spray of soil and a few pebbles.

*Built from:* Crack, thump 130 → 48 Hz, pink noise with a closing low-pass (soil), granular pebble ticks.

0.65–0.69 s · mono · four variants · −16.1 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#imp.ground) · made by [`hit_ground`](../../tools/sound_recipes.py#L796-L807) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### imp.water

![Waveform and spectrogram of imp.water: Laser hits the sea](spectrograms/imp.water.png)

**Laser hits the sea.** Steam and splash: a hiss, a slap of water, droplets falling back.

*Built from:* High-passed noise with a fizz tremolo, band-passed splash, rising-sine droplets (plips), a low plunk.

0.76–0.79 s · mono · three variants · −16.2 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#imp.water) · made by [`hit_water`](../../tools/sound_recipes.py#L810-L824) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### imp.object

![Waveform and spectrogram of imp.object: Laser hits a structure](spectrograms/imp.object.png)

**Laser hits a structure.** A hit on metal or concrete: crack, a ricochet ping, sparks.

*Built from:* Modal ping 1.83/3.12/5.31/7.48 kHz, a falling ricochet whine 3.2 → 1.9 kHz, crackle sparks, a concrete thud.

0.59–0.63 s · mono · four variants · −16.1 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#imp.object) · made by [`hit_object`](../../tools/sound_recipes.py#L827-L839) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### imp.hull

![Waveform and spectrogram of imp.hull: The player is hit by a laser](spectrograms/imp.hull.png)

**The player is hit by a laser.** Shield crackle and a hull impact felt from inside: electric burst, low metal thump, rattle.

*Built from:* Crackle 2500 → 100 /s, a short falling zap, modal hull 85/230/470/910 Hz low-passed, rattle grains.

0.35–0.36 s · stereo · four variants · −14.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#imp.hull) · made by [`hull`](../../tools/sound_recipes.py#L842-L852) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### imp.missile

![Waveform and spectrogram of imp.missile: The player is hit by a missile](spectrograms/imp.missile.png)

**The player is hit by a missile.** A blast right against the hull: heavy thump, a muffled fireball, metal groaning, debris rattling.

*Built from:* Thump 70 → 30 Hz, low-passed explosion body, two beating modes bending 140 → 95 Hz (stress), rattle grains.

1.62–1.80 s · stereo · two variants · −14.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#imp.missile) · made by [`hit_missile`](../../tools/sound_recipes.py#L855-L868) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### imp.thud

![Waveform and spectrogram of imp.thud: Bounce off a hill top or the ceiling, big ship bump](spectrograms/imp.thud.png)

**Bounce off a hill top or the ceiling, big ship bump.** A heavy hull thump with a short scrape.

*Built from:* Modal hull 58/131/297/540/870 Hz, sine thump 75 → 45 Hz, band-passed scrape.

0.47–0.50 s · stereo · three variants · −14.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#imp.thud) · made by [`thud`](../../tools/sound_recipes.py#L871-L881) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### imp.scrape

![Waveform and spectrogram of imp.scrape: Hill impact that digs (dent)](spectrograms/imp.scrape.png)

**Hill impact that digs (dent).** Grinding into rock: a thump, friction noise with jitter, crumbling stones.

*Built from:* Noise through a band-pass whose centre jitters 500–1800 Hz, fast random tremolo, debris grains, thump.

1.23–1.25 s · stereo · three variants · −14.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#imp.scrape) · made by [`scrape`](../../tools/sound_recipes.py#L884-L896) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### dmg.system

![Waveform and spectrogram of dmg.system: A system downgraded](spectrograms/dmg.system.png)

**A system downgraded.** An electrical failure: a crackle, a relay, a power-down whine falling away, a short two-tone blip.

*Built from:* Crackle burst, saw 820 → 110 Hz low-passed and ring-modulated by 60 Hz, relay tick, sine blips 660 / 440 Hz.

0.81 s · stereo · two variants · −14.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#dmg.system) · made by [`system`](../../tools/sound_recipes.py#L899-L912) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### exp.s

![Waveform and spectrogram of exp.s: A small explosion: a missile, a bomb or a small thing on the ground](spectrograms/exp.s.png)

**A small explosion: a missile, a bomb or a small thing on the ground.** Small blast: tight thump, quick fireball, short debris.

*Built from:* Crack 8 ms, sine thump 125 → 48 Hz, STFT-sculpted pink-noise body (brightness 9000 Hz → 520 Hz, bloom at 60–120 ms, turbulence 25 Hz, saturation), brown-noise sub tail, granular debris, a small outdoor echo, glue compressor.

0.96–1.05 s · mono · four variants · −14.0 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#exp.s) · made by [`explosion(size=s)`](../../tools/sound_recipes.py#L918-L971) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### exp.m

![Waveform and spectrogram of exp.m: A medium explosion: a building, a missile that hits](spectrograms/exp.m.png)

**A medium explosion: a building, a missile that hits.** Building blast: deeper thump, a fireball that blooms, debris raining for a second.

*Built from:* Crack 8 ms, sine thump 98 → 38 Hz, STFT-sculpted pink-noise body (brightness 8000 Hz → 360 Hz, bloom at 60–120 ms, turbulence 25 Hz, saturation), brown-noise sub tail, granular debris, an outdoor echo, glue compressor.

1.90–1.96 s · mono · four variants · −12.1 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#exp.m) · made by [`explosion(size=m)`](../../tools/sound_recipes.py#L918-L971) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### exp.l

![Waveform and spectrogram of exp.l: A large explosion: a big building, a mine](spectrograms/exp.l.png)

**A large explosion: a big building, a mine.** Large blast with a secondary burst, long sub tail, terrain echoes.

*Built from:* Crack 8 ms, sine thump 82 → 30 Hz, STFT-sculpted pink-noise body (brightness 7000 Hz → 250 Hz, bloom at 60–120 ms, turbulence 25 Hz, saturation), brown-noise sub tail, granular debris, one secondary blast, a long outdoor echo, glue compressor.

3.19–3.81 s · mono · three variants · −11.2 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#exp.l) · made by [`explosion(size=l)`](../../tools/sound_recipes.py#L918-L971) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js), [`sf_station_end.js`](../../demo/js/sf_station_end.js), [`sf_wrecks.js`](../../demo/js/sf_wrecks.js)

### exp.xl

![Waveform and spectrogram of exp.xl: A huge explosion: a big ship, a mega bomb](spectrograms/exp.xl.png)

**A huge explosion: a big ship, a mega bomb.** A capital ship dying: three chained blasts, a metal structure groaning, a long rolling tail.

*Built from:* Crack 8 ms, sine thump 66 → 24 Hz, STFT-sculpted pink-noise body (brightness 6000 Hz → 180 Hz, bloom at 60–120 ms, turbulence 25 Hz, saturation), brown-noise sub tail, granular debris, three secondary blasts, a long outdoor echo, glue compressor.

5.41–5.50 s · stereo · two variants · −10.0 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#exp.xl) · made by [`explosion(size=xl)`](../../tools/sound_recipes.py#L918-L971) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### exp.player

![Waveform and spectrogram of exp.player: The player's ship destroyed](spectrograms/exp.player.png)

**The player's ship destroyed.** Your ship tearing apart: a close blast, metal tearing, electronics dying, a secondary pop.

*Built from:* A large blast close up, band-passed tearing noise through a comb, a falling FM "power dying" whine 1.5 kHz → 60 Hz, a secondary blast at 0.4 s, glass-like shards.

3.52–3.58 s · stereo · two variants · −10.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#exp.player) · made by [`exp_player`](../../tools/sound_recipes.py#L994-L1014) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### exp.far

![Waveform and spectrogram of exp.far: Any explosion far away](spectrograms/exp.far.png)

**Any explosion far away.** A distant blast: no crack, a dull boom arriving soft, rolling echoes.

*Built from:* The blast without its crack, air absorption (low-pass 800 Hz), a wet outdoor IR, a rolling brown-noise tail.

3.30–3.61 s · mono · three variants · −17.0 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#exp.far) · made by [`exp_far`](../../tools/sound_recipes.py#L1017-L1030) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### deb.bits

![Waveform and spectrogram of deb.bits: Debris lands](spectrograms/deb.bits.png)

**Debris lands.** Chunks landing: two to five knocks and a patter of grit.

*Built from:* Clusters of modal knocks (200–600 Hz bodies) and rock ticks, grit grains.

0.36–0.45 s · mono · four variants · −20.2 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#deb.bits) · made by [`bits`](../../tools/sound_recipes.py#L1033-L1043) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### deb.collapse

![Waveform and spectrogram of deb.collapse: A section dies in a chain, a foundation collapses](spectrograms/deb.collapse.png)

**A section dies in a chain, a foundation collapses.** A structure giving way: crumbling, a groan of bending metal, a final crash.

*Built from:* Dense rock grains, brown-noise rumble with a 6 Hz tremolo, two beating modes bending 210 → 120 Hz, a crash at 2 s.

3.72–3.86 s · mono · two variants · −16.0 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#deb.collapse) · made by [`collapse`](../../tools/sound_recipes.py#L1046-L1062) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### fire.loop

![Waveform and spectrogram of fire.loop: A burning wreck nearby](spectrograms/fire.loop.png)

**A burning wreck nearby.** Fire: a soft roar with flutter and cracking pops.

*Built from:* Brown-noise roar 80–900 Hz with slow tremolo, pink flutter band, Poisson pops through random band-passes placed circularly.

4.00 s · mono · loop without a seam · −20.0 LUFS on average · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#fire.loop) · made by [`fire`](../../tools/sound_recipes.py#L1065-L1085) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### cloak.hit

![Waveform and spectrogram of cloak.hit: The skin of light of a cloaked ship breaks](spectrograms/cloak.hit.png)

**The skin of light of a cloaked ship breaks.** Thin glass gives way in little pieces, with a spark behind it.

*Built from:* Plate 1720/2840/4130/6050 Hz (t60 0.20–0.06 s), 26 to 34 grains 2.4–9 kHz thinning out over 0.45 s, a zap 2600 → 420 Hz under it.

0.46–0.48 s · mono · two variants · −16.2 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#cloak.hit) · made by [`cloak_hit`](../../tools/sound_recipes.py#L1964-L1977) · played by [`sf_cloak.js`](../../demo/js/sf_cloak.js)

### exp.rock

![Waveform and spectrogram of exp.rock: A rock breaks apart](spectrograms/exp.rock.png)

**A rock breaks apart.** Stone bursting: a dry crack, a heavy crumble, pieces knocking away.

*Built from:* Crack, thump 95 → 38 Hz, modal knocks 180–900 Hz, dense rock grains without metal.

1.25–1.34 s · mono · three variants · −14.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#exp.rock) · made by [`rock`](../../tools/sound_recipes.py#L2070-L2083) · played by [`sf_space.js`](../../demo/js/sf_space.js), [`sf_station_end.js`](../../demo/js/sf_station_end.js)

### imp.grit

![Waveform and spectrogram of imp.grit: Small stones or shards hit the hull](spectrograms/imp.grit.png)

**Small stones or shards hit the hull.** A handful of grit rattling along the hull.

*Built from:* Six to twelve modal ticks 700–3200 Hz with short metal bodies, panned along the ship.

0.25–0.39 s · stereo · three variants · −20.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#imp.grit) · made by [`grit`](../../tools/sound_recipes.py#L2086-L2098) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js), [`sf_space.js`](../../demo/js/sf_space.js)

---

[← Enemies](enemies.md) · [The sound library](README.md) · [The ship →](ship.md)
