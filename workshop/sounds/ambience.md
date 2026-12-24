<!-- Written by tools/make_sound_pages.py from docs/audio/SOUND_CATALOG.json and tools/sound_recipes.py. Do not edit: change those, then run it again. -->

# Ambience and weather

[The sound library](README.md) · 12 sounds, 13 files · [listen to them](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#ambience)

What is there all the time: a bed of twelve seconds for every kind of world, one for the menu, one for the hangar, rain and thunder. A bed runs in a circle without a seam and stays far under the action.

| Sound | When it plays | Length × variants |
|---|---|---|
| [`bay.hum`](#bayhum) | The hangar around the ship | 6.00 s, loop |
| [`wx.thunder`](#wxthunder) | Thunder | 5.06–5.36 s × 2 |
| [`wx.rain`](#wxrain) | Rain on the ship | 4.00 s, loop |
| [`amb.earth`](#ambearth) | The Earth: wind over land, birds far off, sea on the coast | 12.0 s, loop |
| [`amb.sea`](#ambsea) | The Earth, maps of the sea: open ocean, surf | 12.0 s, loop |
| [`amb.ice`](#ambice) | The Ice Planet: high cold wind, ice creaks | 12.0 s, loop |
| [`amb.chem`](#ambchem) | The Chemical Planet: bubbling pools, gas vents | 12.0 s, loop |
| [`amb.warrior`](#ambwarrior) | The Warrior Planet: heavy air, distant thunder | 12.0 s, loop |
| [`amb.death`](#ambdeath) | Darkworld: machinery, deck hum, vents | 12.0 s, loop |
| [`amb.plastic`](#ambplastic) | The training field: a synthetic hum, goo | 12.0 s, loop |
| [`amb.space`](#ambspace) | Space: near silence, a low drone | 12.0 s, loop |
| [`amb.menu`](#ambmenu) | The menu backdrop (not music) | 12.0 s, loop |

[How to read the pictures](README.md#how-to-read-the-pictures) · [the words used here](README.md#words-used-here)

### bay.hum

![Waveform and spectrogram of bay.hum: The hangar around the ship](spectrograms/bay.hum.png)

**The hangar around the ship.** Big machines behind walls, air in ducts, now and then something far away that a crew puts down.

*Built from:* Hum 50/100/150/200 Hz with slow beats, duct air 120–1400 Hz, a fan at 7.5 Hz, three soft far clanks through the hangar IR.

6.00 s · stereo · loop without a seam · −27.0 LUFS on average · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#bay.hum) · made by [`bay_hum`](../../tools/sound_recipes.py#L1814-L1832) · played by [`sf_ship_view.js`](../../demo/js/sf_ship_view.js)

### wx.thunder

![Waveform and spectrogram of wx.thunder: Thunder](spectrograms/wx.thunder.png)

**Thunder.** A crack somewhere above, then the sky rolling away.

*Built from:* A torn crack, then six to ten low noise bursts (45–420 Hz) that spread and fade over 5 s, wide open air.

5.06–5.36 s · mono · two variants · −17.0 LUFS in its loudest 0.4 s · has its place in the world · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wx.thunder) · made by [`thunder`](../../tools/sound_recipes.py#L2266-L2284) · played by [`sf_menu_free.js`](../../demo/js/sf_menu_free.js)

### wx.rain

![Waveform and spectrogram of wx.rain: Rain on the ship](spectrograms/wx.rain.png)

**Rain on the ship.** Rain on glass and metal: thousands of small ticks over a soft hiss.

*Built from:* Circular droplet ticks 900–4200 Hz, 150 a second, panned; hiss 1.2–9 kHz.

4.00 s · stereo · loop without a seam · −20.0 LUFS on average · straight from the code

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#wx.rain) · made by [`rain`](../../tools/sound_recipes.py#L2287-L2301) · played by [`sf_menu_free.js`](../../demo/js/sf_menu_free.js)

### amb.earth

![Waveform and spectrogram of amb.earth: The Earth: wind over land, birds far off, sea on the coast](spectrograms/amb.earth.png)

**The Earth: wind over land, birds far off, sea on the coast.** Open country: a gentle gusting wind, leaves, sparse distant birds, a far sea wash.

*Built from:* Pink wind 60 Hz - 1.5 kHz in slow gusts, high rustle, brown-noise wash, FM bird trills placed circularly with reflections.

12.0 s · stereo · loop without a seam · −27.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#amb.earth) · made by [`amb_earth`](../../tools/sound_recipes.py#L2384-L2393) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### amb.sea

![Waveform and spectrogram of amb.sea: The Earth, maps of the sea: open ocean, surf](spectrograms/amb.sea.png)

**The Earth, maps of the sea: open ocean, surf.** Open ocean: rolling surf in long breaths, foam hiss, a low swell and light wind.

*Built from:* Wave events (1.2 s swell, 3 s fall, foam hiss) every ~4 s placed circularly, brown-noise swell, pink wind.

12.0 s · stereo · loop without a seam · −27.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#amb.sea) · made by [`amb_sea`](../../tools/sound_recipes.py#L2403-L2414) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### amb.ice

![Waveform and spectrogram of amb.ice: The Ice Planet: high cold wind, ice creaks](spectrograms/amb.ice.png)

**The Ice Planet: high cold wind, ice creaks.** Arctic: a howling wind with drifting resonances, crisp high air, distant ice groaning.

*Built from:* Pink noise through two drifting resonant band-passes (500–1100 Hz), high hiss, low creak events with reflections.

12.0 s · stereo · loop without a seam · −27.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#amb.ice) · made by [`amb_ice`](../../tools/sound_recipes.py#L2424-L2439) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### amb.chem

![Waveform and spectrogram of amb.chem: The Chemical Planet: bubbling pools, gas vents](spectrograms/amb.chem.png)

**The Chemical Planet: bubbling pools, gas vents.** A toxic plain: pools bubbling, gas hissing from vents, a low chemical drone.

*Built from:* Circular bubble grains (rising sines 150–600 Hz), high-passed vent hiss with slow surges, 55/110 Hz drone, big burps.

12.0 s · stereo · loop without a seam · −27.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#amb.chem) · made by [`amb_chem`](../../tools/sound_recipes.py#L2446-L2457) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### amb.warrior

![Waveform and spectrogram of amb.warrior: The Warrior Planet: heavy air, distant thunder](spectrograms/amb.warrior.png)

**The Warrior Planet: heavy air, distant thunder.** Heavy humid air over a lush world: a dense low wind, insects pulsing, thunder rolling far away.

*Built from:* Brown-noise air, insect band at 4.5 kHz pulsing 30 Hz, thunder events (clusters of low-passed brown bursts) with a large IR.

12.0 s · stereo · loop without a seam · −27.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#amb.warrior) · made by [`amb_warrior`](../../tools/sound_recipes.py#L2470-L2482) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### amb.death

![Waveform and spectrogram of amb.death: Darkworld: machinery, deck hum, vents](spectrograms/amb.death.png)

**Darkworld: machinery, deck hum, vents.** A battle-station deck: a deep electrical hum, distant machinery working in a slow rhythm, vent hiss.

*Built from:* 50 Hz hum with harmonics (whole cycles), clanks every 3 s with a large metallic IR, saw whir 220 Hz with 1 Hz tremolo, vents.

12.0 s · stereo · loop without a seam · −27.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#amb.death) · made by [`amb_death`](../../tools/sound_recipes.py#L2492-L2507) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### amb.plastic

![Waveform and spectrogram of amb.plastic: The training field: a synthetic hum, goo](spectrograms/amb.plastic.png)

**The training field: a synthetic hum, goo.** An artificial world: a slowly beating synthetic hum, soft goo bloops, a plastic sheen of air.

*Built from:* Sine cluster 220 / 220.25 / 330.5 Hz (beats whole in 12 s), low-passed FM bloops falling in pitch, low pink air.

12.0 s · stereo · loop without a seam · −27.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#amb.plastic) · made by [`amb_plastic`](../../tools/sound_recipes.py#L2516-L2527) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### amb.space

![Waveform and spectrogram of amb.space: Space: near silence, a low drone](spectrograms/amb.space.png)

**Space: near silence, a low drone.** The void: a faint low drone and a whisper of high shimmer, almost silence.

*Built from:* Sines 36 / 54 Hz, brown noise low-passed 120 Hz breathing, very soft 2.4–4 kHz partials drifting.

12.0 s · stereo · loop without a seam · −31.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#amb.space) · made by [`amb_space`](../../tools/sound_recipes.py#L2530-L2541) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

### amb.menu

![Waveform and spectrogram of amb.menu: The menu backdrop (not music)](spectrograms/amb.menu.png)

**The menu backdrop (not music).** A command deck at rest: air handling, a mains hum, far-off machinery and the odd distant console beep.

*Built from:* Pink air 80–900 Hz, 60 Hz hum with harmonics, distant clanks with a hangar IR, faint beeps.

12.0 s · stereo · loop without a seam · −31.0 LUFS on average · remastered

[Listen](https://idlebg.github.io/StarfighterWebGL/workshop/sounds/listen.html#amb.menu) · made by [`amb_menu`](../../tools/sound_recipes.py#L2544-L2554) · played by [`sf_audio_director.js`](../../demo/js/sf_audio_director.js)

---

[← Menus and cockpit](interface.md) · [The sound library](README.md)
