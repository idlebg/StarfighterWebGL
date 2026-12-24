<!-- Written by tools/make_sound_pages.py from docs/audio/SOUND_CATALOG.json and tools/sound_recipes.py. Do not edit: change those, then run it again. -->

# Enemies

[The sound library](README.md) · 12 sounds, 32 files · [listen to them](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#enemies)

What is fired at the player, and the enemy fighters. All of them are in mono, because the game puts each one at its place in the world: near or far, left, right or behind.

| Sound | When it plays | Length × variants |
|---|---|---|
| [`enm.gun`](#enmgun) | Ground gun fires | 0.62–0.64 s × 4 |
| [`enm.big`](#enmbig) | Big ship's guns fire | 2.74–2.80 s × 3 |
| [`enm.sam`](#enmsam) | SAM launched | 2.25–2.28 s × 3 |
| [`enm.fly`](#enmfly) | A missile or SAM in flight | 1.60 s, loop |
| [`enm.fighter.laser`](#enmfighterlaser) | An enemy fighter fires its lasers | 0.61–0.63 s × 4 |
| [`enm.fighter.engine`](#enmfighterengine) | An enemy fighter flies near you | 4.00 s, loop |
| [`enm.fighter.flyby`](#enmfighterflyby) | An enemy fighter tears past the camera | 2.01–2.06 s × 4 |
| [`enm.fighter.launch`](#enmfighterlaunch) | An enemy fighter takes off or is thrown from its hangar | 2.85–2.87 s × 3 |
| [`enm.fighter.wreck`](#enmfighterwreck) | A burning piece of a fighter falls | 2.40 s, loop |
| [`enm.near`](#enmnear) | An enemy shot passes close to the ship | 0.69–0.76 s × 4 |
| [`enm.near.missile`](#enmnearmissile) | A missile rushes past without hitting | 1.91–1.96 s × 2 |
| [`tank.gun`](#tankgun) | The heavy gun of a tank | 1.44–1.61 s × 2 |

[How to read the pictures](README.md#how-to-read-the-pictures) · [the words used here](README.md#words-used-here)

### enm.gun

![Waveform and spectrogram of enm.gun: Ground gun fires](spectrograms/enm.gun.png)

**Ground gun fires.** A harsh, buzzing enemy laser with a mechanical clack: lower and dirtier than the player's.

*Built from:* FM 1.1 kHz → 170 Hz with a sub-octave modulator (buzz), square layer, tanh drive 3.5, a modal clack 410/1130/2390/3870 Hz, thump; short outdoor tail. Mono: the game pans and filters it by position.

0.62–0.64 s · mono · four variants · −15.2 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#enm.gun) · made by [`gun`](../../tools/sound_recipes.py#L480-L495) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### enm.big

![Waveform and spectrogram of enm.big: Big ship's guns fire](spectrograms/enm.big.png)

**Big ship's guns fire.** A deep turret cannon: heavy sub thump, a growling falling zap, a long outdoor tail.

*Built from:* Thump 70 → 28 Hz, FM 700 → 110 Hz (ratio 1.33), low-passed noise body, large outdoor IR.

2.74–2.80 s · mono · three variants · −15.0 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#enm.big) · made by [`big_gun`](../../tools/sound_recipes.py#L498-L510) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### enm.sam

![Waveform and spectrogram of enm.sam: SAM launched](spectrograms/enm.sam.png)

**SAM launched.** A ground missile launch: a boom, a rocket roar, and a whistle that rises because it comes at you.

*Built from:* Thump 90 → 35 Hz, crack, band-passed roar with flutter, whistle 1.4 → 1.75 kHz (Doppler of an approaching missile), outdoor IR.

2.25–2.28 s · mono · three variants · −15.0 LUFS in its loudest 0.4 s · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#enm.sam) · made by [`sam`](../../tools/sound_recipes.py#L513-L528) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### enm.fly

![Waveform and spectrogram of enm.fly: A missile or SAM in flight](spectrograms/enm.fly.png)

**A missile or SAM in flight.** Rocket motor in flight: fluttering roar and a whistle, for Doppler and distance at run time.

*Built from:* Band-passed noise 400 Hz - 3.5 kHz with periodic flutter (35 Hz), 1500 Hz whistle with 5 Hz vibrato, low roar; tones complete whole cycles in 1.6 s, noise cross-faded across the seam.

*In the game:* Doppler from the relative velocity.

1.60 s · mono · loop without a seam · −20.0 LUFS on average · has its place in the world · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#enm.fly) · made by [`fly`](../../tools/sound_recipes.py#L531-L544) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### enm.fighter.laser

![Waveform and spectrogram of enm.fighter.laser: An enemy fighter fires its lasers](spectrograms/enm.fighter.laser.png)

**An enemy fighter fires its lasers.** A torn, nasal bark: shorter and higher than the ground gun, without the clean "pew" of the player's laser.

*Built from:* FM 1750 → 420 Hz with ratio 0.71 (inharmonic), a second one 7 % lower for the beating, narrow pulse layer 620 → 190 Hz through a falling band-pass at 2.6 → 0.9 kHz, 74 Hz ring in the tail, crack; dry with a short outdoor tail. Mono.

*In the game:* Rate = 0.94 + 0.035 * laser level, ±3 %.

0.61–0.63 s · mono · four variants · −15.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#enm.fighter.laser) · made by [`fighter_laser`](../../tools/sound_recipes.py#L551-L572) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### enm.fighter.engine

![Waveform and spectrogram of enm.fighter.engine: An enemy fighter flies near you](spectrograms/enm.fighter.engine.png)

**An enemy fighter flies near you.** A hostile jet: a hard, pulsing snarl with a sour turbine whine over a dirty exhaust.

*Built from:* Two detuned saws (92 and 93.5 Hz) and a fifth above (138.25 Hz) through a 420 Hz - 1.5 kHz formant, pulsed at 23 Hz; a turbine pair 1830 / 1864 Hz that beats; pink exhaust 150 Hz - 3 kHz with 31 Hz flutter. Every tone completes whole cycles in 4 s, noise cross-faded.

*In the game:* Rate = 0.8 + 0.3 * thrust + 0.2 * speed, times Doppler from the distance change.

4.00 s · mono · loop without a seam · −20.0 LUFS on average · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#enm.fighter.engine) · made by [`fighter_engine`](../../tools/sound_recipes.py#L575-L597) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### enm.fighter.flyby

![Waveform and spectrogram of enm.fighter.flyby: An enemy fighter tears past the camera](spectrograms/enm.fighter.flyby.png)

**An enemy fighter tears past the camera.** A jet ripping past: a rising snarl, the crack of the pass, the pitch falling away behind you.

*Built from:* Doppler written into the sound: a 1.32 → 0.74 pitch curve (tanh around the pass at 0.32 s) on a detuned saw pair through a formant and a 1.7 kHz turbine pair, pink air band with the same curve, a turbulent low whump at the pass. Mono; the game starts it 0.32 s before the closest point and keeps it on the ship.

2.01–2.06 s · mono · four variants · −15.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#enm.fighter.flyby) · made by [`fighter_flyby`](../../tools/sound_recipes.py#L600-L627) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### enm.fighter.launch

![Waveform and spectrogram of enm.fighter.launch: An enemy fighter takes off or is thrown from its hangar](spectrograms/enm.fighter.launch.png)

**An enemy fighter takes off or is thrown from its hangar.** A catapult and a burner: a steel clank, steam, then the engine lights and tears away upwards.

*Built from:* Modal clank 190 / 430 / 1010 / 2250 Hz, thump 80 → 36 Hz, steam hiss 2–8 kHz, ignition at 0.18 s: roar band 300 → 1500 Hz with flutter, saw pair 58 → 128 Hz through a rising formant, turbine 700 → 1900 Hz; outdoor IR.

2.85–2.87 s · mono · three variants · −15.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#enm.fighter.launch) · made by [`fighter_launch`](../../tools/sound_recipes.py#L630-L649) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### enm.fighter.wreck

![Waveform and spectrogram of enm.fighter.wreck: A burning piece of a fighter falls](spectrograms/enm.fighter.wreck.png)

**A burning piece of a fighter falls.** A piece of hull tumbling down on fire: a wobbling howl and flapping flames.

*Built from:* Howl 540 Hz with a 2.5 Hz tumble (±9 %) and its third partial, air band 500 Hz - 2.4 kHz gated by the same tumble, low flame flutter at 13 Hz, sparse crackle placed circularly; tones complete whole cycles in 2.4 s.

*In the game:* Rate = 1.15 falling to 0.85 near the ground.

2.40 s · mono · loop without a seam · −20.0 LUFS on average · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#enm.fighter.wreck) · made by [`fighter_wreck`](../../tools/sound_recipes.py#L652-L675) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### enm.near

![Waveform and spectrogram of enm.near: An enemy shot passes close to the ship](spectrograms/enm.near.png)

**An enemy shot passes close to the ship.** A shot tearing past: a crack, a zing that falls away behind you.

*Built from:* Pass at 45 ms: noise crack 2–9 kHz, FM zing 2.7 → 0.8 kHz along a tanh, air band with a 1/r envelope, short outdoor tail.

0.69–0.76 s · mono · four variants · −17.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#enm.near) · made by [`near_shot`](../../tools/sound_recipes.py#L1541-L1560) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### enm.near.missile

![Waveform and spectrogram of enm.near.missile: A missile rushes past without hitting](spectrograms/enm.near.missile.png)

**A missile rushes past without hitting.** A rocket motor howling past the canopy.

*Built from:* Fly-by curve (tanh, pass at 0.22 s) on a torn roar 300–2400 Hz and a 520 Hz growl, low whump at the pass, outdoor tail.

1.91–1.96 s · mono · two variants · −17.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#enm.near.missile) · made by [`near_missile`](../../tools/sound_recipes.py#L1563-L1579) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### tank.gun

![Waveform and spectrogram of tank.gun: The heavy gun of a tank](spectrograms/tank.gun.png)

**The heavy gun of a tank.** A blow in the chest, a short dirty roar, and the breech falls shut.

*Built from:* Crack, boom 118 → 34 Hz (0.42 s) driven hard, roar 90–2600 Hz (0.30 s), breech 340/810/1650 Hz after 0.30 s, valley IR.

1.44–1.61 s · mono · two variants · −15.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#tank.gun) · made by [`tank_gun`](../../tools/sound_recipes.py#L1980-L1989) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

---

[← Weapons](weapons.md) · [The sound library](README.md) · [Hits and explosions →](impacts.md)
