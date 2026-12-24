<!-- Written by tools/make_sound_pages.py from docs/audio/SOUND_CATALOG.json and tools/sound_recipes.py. Do not edit: change those, then run it again. -->

# Menus and cockpit

[The sound library](README.md) · 23 sounds, 29 files · [listen to them](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#interface)

Menus, messages, the end of a mission, the glass of the cockpit, the camera and slow motion. Most of them are soft, because one hears them very often.

| Sound | When it plays | Length × variants |
|---|---|---|
| [`ui.msg`](#uimsg) | Message types out | 0.04 s × 3 |
| [`ui.objective`](#uiobjective) | Objective done | 1.87 s |
| [`ui.timer`](#uitimer) | Mission timer, last seconds | 0.09 s |
| [`ui.complete`](#uicomplete) | Mission completed | 2.97 s |
| [`ui.failed`](#uifailed) | Mission failed, game over | 2.59 s |
| [`ui.map.open`](#uimapopen) | Tactical map opened | 0.24 s |
| [`ui.map.close`](#uimapclose) | Tactical map closed | 0.22 s |
| [`ui.move`](#uimove) | Menu focus moves | 0.07 s × 3 |
| [`ui.ok`](#uiok) | Menu accept | 0.35 s |
| [`ui.back`](#uiback) | Menu back | 0.34 s |
| [`ui.toggle`](#uitoggle) | Option changed | 0.07 s |
| [`ui.pause.in`](#uipausein) | Pause on | 0.47 s |
| [`ui.pause.out`](#uipauseout) | Pause off | 0.47 s |
| [`ui.ready`](#uiready) | Map loaded | 1.96 s |
| [`ui.launch`](#uilaunch) | Mission launched from the briefing | 3.32 s |
| [`glass.on`](#glasson) | The cockpit display comes up | 0.57 s |
| [`glass.off`](#glassoff) | The cockpit display goes out | 0.27 s |
| [`glass.hit`](#glasshit) | A hit makes the display flicker | 0.25–0.26 s × 3 |
| [`photo.shot`](#photoshot) | A picture is taken | 0.26 s |
| [`kill.in`](#killin) | Time slows down for a big explosion | 2.00 s |
| [`kill.out`](#killout) | Time runs normally again | 0.52 s |
| [`ui.medal`](#uimedal) | A rank or an award for the pilot | 3.40 s |
| [`ui.help`](#uihelp) | Help for a hard mission is taken | 2.37 s |

[How to read the pictures](README.md#how-to-read-the-pictures) · [the words used here](README.md#words-used-here)

### ui.msg

![Waveform and spectrogram of ui.msg: Message types out](spectrograms/ui.msg.png)

**Message types out.** A teletype tick: a tiny click and a short soft blip.

*Built from:* High-passed click and a 15 ms sine blip near D7.

0.04 s · mono · three variants · −27.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.msg) · made by [`msg`](../../tools/sound_recipes.py#L1360-L1368) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.objective

![Waveform and spectrogram of ui.objective: Objective done](spectrograms/ui.objective.png)

**Objective done.** A clean rising confirmation, A5 → D6.

*Built from:* FM bells (ratio 2) and a soft sub, small hall.

1.87 s · stereo · one variant · −22.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.objective) · made by [`objective`](../../tools/sound_recipes.py#L1371-L1379) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.timer

![Waveform and spectrogram of ui.timer: Mission timer, last seconds](spectrograms/ui.timer.png)

**Mission timer, last seconds.** A dry woodblock tick.

*Built from:* Modal 1.15/2.9/4.3 kHz with a low tick.

0.09 s · mono · one variant · −24.2 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.timer) · made by [`timer`](../../tools/sound_recipes.py#L1382-L1388) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.complete

![Waveform and spectrogram of ui.complete: Mission completed](spectrograms/ui.complete.png)

**Mission completed.** A short victory sting (not music): a low boom, bright bells and a D major swell that rings out.

*Built from:* Thump 60 → 40 Hz, detuned saw pad D4 F#4 A4 E5 low-passed at 2.5 kHz with 0.3 s attack, bells D6 + A6, hall 3 s.

2.97 s · stereo · one variant · −18.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.complete) · made by [`complete`](../../tools/sound_recipes.py#L1391-L1404) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.failed

![Waveform and spectrogram of ui.failed: Mission failed, game over](spectrograms/ui.failed.png)

**Mission failed, game over.** A dark sting: a low hit, a metallic ring and a minor drone sinking.

*Built from:* Thump 55 → 30 Hz, modal ring, saws D2 + A#2 low-passed at 400 Hz gliding down 2 semitones, low FM bell D3.

2.59 s · stereo · one variant · −18.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.failed) · made by [`failed`](../../tools/sound_recipes.py#L1407-L1420) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.map.open

![Waveform and spectrogram of ui.map.open: Tactical map opened](spectrograms/ui.map.open.png)

**Tactical map opened.** A digital panel opening: a quick rising sweep and two blips.

*Built from:* Noise band-pass 800 Hz → 5 kHz, blips D6 then A6, click.

0.24 s · mono · one variant · −22.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.map.open) · made by [`map_open`](../../tools/sound_recipes.py#L1423-L1433) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.map.close

![Waveform and spectrogram of ui.map.close: Tactical map closed](spectrograms/ui.map.close.png)

**Tactical map closed.** The panel closing: a falling sweep and two blips down.

*Built from:* Noise band-pass 5 kHz → 800 Hz, blips A6 then D6.

0.22 s · mono · one variant · −22.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.map.close) · made by [`map_close`](../../tools/sound_recipes.py#L1436-L1445) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.move

![Waveform and spectrogram of ui.move: Menu focus moves](spectrograms/ui.move.png)

**Menu focus moves.** A soft glass tick.

*Built from:* A6 sine with a 50 ms decay and a tiny click.

0.07 s · mono · three variants · −27.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.move) · made by [`ui_move`](../../tools/sound_recipes.py#L1448-L1455) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.ok

![Waveform and spectrogram of ui.ok: Menu accept](spectrograms/ui.ok.png)

**Menu accept.** A confident confirm: a D6 + A6 glass dyad, a soft low thump, a breath of air.

*Built from:* FM bells 40 ms apart, sine thump 180 → 120 Hz, band-passed air.

0.35 s · mono · one variant · −22.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.ok) · made by [`ui_ok`](../../tools/sound_recipes.py#L1458-L1468) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.back

![Waveform and spectrogram of ui.back: Menu back](spectrograms/ui.back.png)

**Menu back.** A softer step down: A6 → D6 with a low thump.

*Built from:* FM bells and a sine thump.

0.34 s · mono · one variant · −22.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.back) · made by [`ui_back`](../../tools/sound_recipes.py#L1471-L1478) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.toggle

![Waveform and spectrogram of ui.toggle: Option changed](spectrograms/ui.toggle.png)

**Option changed.** A switch: a click and a short E6 tone.

*Built from:* Modal click 2.2/4.1 kHz and a 40 ms tone.

0.07 s · mono · one variant · −24.1 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.toggle) · made by [`ui_toggle`](../../tools/sound_recipes.py#L1481-L1488) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.pause.in

![Waveform and spectrogram of ui.pause.in: Pause on](spectrograms/ui.pause.in.png)

**Pause on.** The world dropping away: a falling filtered whoosh and a low tone.

*Built from:* Noise band-pass 3 kHz → 300 Hz, D4 swell.

0.47 s · mono · one variant · −22.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.pause.in) · made by [`pause_in`](../../tools/sound_recipes.py#L1491-L1499) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.pause.out

![Waveform and spectrogram of ui.pause.out: Pause off](spectrograms/ui.pause.out.png)

**Pause off.** The world coming back: a rising whoosh.

*Built from:* Noise band-pass 300 Hz → 3 kHz, A4 swell.

0.47 s · mono · one variant · −22.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.pause.out) · made by [`pause_out`](../../tools/sound_recipes.py#L1502-L1509) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.ready

![Waveform and spectrogram of ui.ready: Map loaded](spectrograms/ui.ready.png)

**Map loaded.** Ready: a soft rising glide, a shimmer and a bell.

*Built from:* Sine glide D5 → A5, high shimmer, A6 bell, hall.

1.96 s · stereo · one variant · −22.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.ready) · made by [`ready`](../../tools/sound_recipes.py#L1512-L1522) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### ui.launch

![Waveform and spectrogram of ui.launch: Mission launched from the briefing](spectrograms/ui.launch.png)

**Mission launched from the briefing.** Go: a deep whoosh building, a rising tone and a boom.

*Built from:* Noise band-pass 150 Hz → 2.5 kHz with crescendo, rising sine, thump 70 → 35 Hz at 1.3 s, hall.

3.32 s · stereo · one variant · −16.0 LUFS in its loudest 0.4 s · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.launch) · made by [`ui_launch`](../../tools/sound_recipes.py#L1525-L1535) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### glass.on

![Waveform and spectrogram of glass.on: The cockpit display comes up](spectrograms/glass.on.png)

**The cockpit display comes up.** Glass waking: three ticks running outwards, a thin rising tone, a settle.

*Built from:* Modal ticks, sine 420 → 1760 Hz, high shimmer, room.

0.57 s · stereo · one variant · −22.1 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#glass.on) · made by [`glass_on`](../../tools/sound_recipes.py#L1992-L2004) · played by [`sf_visor.js`](../../demo/js/sf_visor.js)

### glass.off

![Waveform and spectrogram of glass.off: The cockpit display goes out](spectrograms/glass.off.png)

**The cockpit display goes out.** A falling thin tone and a tick.

*Built from:* Sine 1500 → 380 Hz, tick.

0.27 s · mono · one variant · −22.1 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#glass.off) · made by [`glass_off`](../../tools/sound_recipes.py#L2007-L2014) · played by [`sf_visor.js`](../../demo/js/sf_visor.js)

### glass.hit

![Waveform and spectrogram of glass.hit: A hit makes the display flicker](spectrograms/glass.hit.png)

**A hit makes the display flicker.** A short tear of static across the glass.

*Built from:* Crackle and gated 2–9 kHz noise at 30–60 Hz, a 100 Hz buzz, spread in stereo.

0.25–0.26 s · stereo · three variants · −24.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#glass.hit) · made by [`glass_hit`](../../tools/sound_recipes.py#L2017-L2029) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### photo.shot

![Waveform and spectrogram of photo.shot: A picture is taken](spectrograms/photo.shot.png)

**A picture is taken.** A camera: mirror and curtain, two soft mechanical clicks.

*Built from:* Modal clicks 700 / 1900 / 3600 Hz 70 ms apart, a little air.

0.26 s · mono · one variant · −24.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#photo.shot) · made by [`photo_shot`](../../tools/sound_recipes.py#L2032-L2039) · played by [`sf_clips.js`](../../demo/js/sf_clips.js), [`sf_photo.js`](../../demo/js/sf_photo.js)

### kill.in

![Waveform and spectrogram of kill.in: Time slows down for a big explosion](spectrograms/kill.in.png)

**Time slows down for a big explosion.** The world is pulled down: everything sinks into a deep note.

*Built from:* Sines 330 → 41 Hz, noise low-pass 6 kHz → 180 Hz, a sub hit, hall.

2.00 s · stereo · one variant · −18.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#kill.in) · made by [`kill_in`](../../tools/sound_recipes.py#L2042-L2053) · played by [`sf_killcam.js`](../../demo/js/sf_killcam.js)

### kill.out

![Waveform and spectrogram of kill.out: Time runs normally again](spectrograms/kill.out.png)

**Time runs normally again.** The world comes back up: a short rise that opens.

*Built from:* Sine 60 → 300 Hz, noise band-pass 250 Hz → 4 kHz, cut clean.

0.52 s · stereo · one variant · −22.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#kill.out) · made by [`kill_out`](../../tools/sound_recipes.py#L2056-L2064) · played by [`sf_killcam.js`](../../demo/js/sf_killcam.js)

### ui.medal

![Waveform and spectrogram of ui.medal: A rank or an award for the pilot](spectrograms/ui.medal.png)

**A rank or an award for the pilot.** A short salute: three warm chords climbing, bells on the last.

*Built from:* Detuned low-passed saws D - G - A with a brass-like swell, bells D6 F#6 A6, snare-like brush, hall.

3.40 s · stereo · one variant · −18.0 LUFS on average · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.medal) · made by [`medal`](../../tools/sound_recipes.py#L2307-L2325) · played by [`sf_photo.js`](../../demo/js/sf_photo.js), [`sf_pilot.js`](../../demo/js/sf_pilot.js)

### ui.help

![Waveform and spectrogram of ui.help: Help for a hard mission is taken](spectrograms/ui.help.png)

**Help for a hard mission is taken.** A warm hand: a soft open chord.

*Built from:* Bells D5 A5 F#6 with slow attacks, a D3 swell.

2.37 s · stereo · one variant · −22.0 LUFS in its loudest 0.4 s · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ui.help) · made by [`ui_help`](../../tools/sound_recipes.py#L2328-L2336) · played by [`sf_aid.js`](../../demo/js/sf_aid.js)

---

[← Warnings, pickups, radio](signals.md) · [The sound library](README.md) · [Ambience and weather →](ambience.md)
