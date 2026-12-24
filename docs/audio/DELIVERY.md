# A better sound

## What this is

Starfighter WebGL is a remake of *Star Fighter* (3DO, 1995). Every sound in it is our own procedural work:
one seeded generator per sound (`tools/sound_recipes.py`), mastered to fixed loudness targets, played by the
game's own mixer. **You may make any of them better.** This file says what to deliver and how it is judged.

Listen first: `workshop/sounds/listen.html` plays each sound as the game plays it (Opus, through the game's mixer), with
context controls (distance, angle, repeats, layers, loop rate), and the old synth it replaced. Each sound's entry in `SOUND_CATALOG.json` holds its event, trigger, description, design notes, the
**quality bar a replacement must beat**, the original game sound it stands for, its targets and its measurements.

## Hard rules

1. **Rights.** Your own work (synthesis, your own recordings, your own processing), or CC0 / CC-BY material with the
   attribution in your manifest. Never: audio from the original game or its 3DO files, ripped game or film audio,
   sample packs or AI generators whose licence does not allow use in a free, open-source game, anything of unknown origin.
   Say which tools made the sound.
2. **Files.** WAV, 48 kHz (44.1 or 96 kHz are resampled), 24-bit (16-bit accepted), mono or stereo exactly as the
   sound's `channels`. Name them `<id>__v<k>.wav` (`wpn.laser.1__v1.wav` ... `__v4.wav`).
3. **Variants.** Deliver the sound's `variants` count: different takes of the same sound (not one file re-pitched),
   level-matched within 1 LU. The game picks one at random without repeating the last.
4. **Loudness and peaks.** The sound's category target (table below) within ±1 LU, true peak at or under -1 dBTP,
   no clipped samples, no DC offset.
5. **One-shots** start at once (onset under 5 ms, no leading silence; only sounds marked `swell` may rise slowly), end
   in silence (the last 10 ms under -50 dBFS) and stay short: at most about 1.5 times the current length. Games need
   short sounds; long tails mask the next event.
6. **Loops** are exactly `loop` seconds long (the sample count is `loop` x 48000), seamless (no click, no level
   step at the wrap), with no fade-in or fade-out. The game re-pitches some loops (`pitch` field: the engine runs at
   0.6x to 1.7x): content that sounds wrong when re-pitched fails.
7. **Mono stays mono.** The game places mono sounds in 3D (distance, air absorption, HRTF). Do not bake distance,
   panning or long reverb into them; the mixer adds a shared room.

## How the game plays them

- 25 Hz game events trigger one-shots; loops follow the game's state (thrust, speed, shields, beam, missiles in
  flight, the nearest big ship, wreck fires, the planet). The catalog's `trigger` field names the event.
- Every one-shot gets ±3 % pitch and up to -1.5 dB of random level; lasers are re-pitched one semitone per laser
  level inside their tier; crystals by colour.
- Buses: sfx, hi (big events, not ducked), ui, amb, eng, into a master limiter. Big explosions duck the rest for a moment.
- The web copy is Ogg Opus (about 44-96 kbps); the gate checks your file survives that encode within 1 LU.

## How to deliver

Best: change the recipe in `tools/sound_recipes.py`, run `python tools/make_sounds.py --only <id>`, listen, and open a pull request. The
sound then stays something everybody can change again.

With files of your own: make a folder `docs/audio/replacements/` and put them in, named `<id>__v<k>.wav` (`exp.m__v2.wav` is the second variant of
`exp.m`). Beside them a file `REPLACEMENTS.json` says who made each and under which licence:

```json
{ "exp.m__v2": { "by": "your name", "licence": "MIT", "date": "2027-01-31" } }
```

Run `python tools/make_sounds.py --only <id>` and open a pull request with a line for each sound: what is better than the present one, which tools
made it.

## What gets a replacement accepted

1. **The measured gate.** The project runs `python tools/make_sounds.py --audit <file>.wav`: sample rate, format,
   channels, loudness, true peak, clipping, DC, length, onset, the silent end or the loop seam, and the Opus encode.
   Every check must pass.
2. **Ears.** Somebody listens, against the current version, in context (repeats, distance,
   layering, in the game). Better means: clearer at game volume, more weight or detail where the quality bar asks for
   it, no fatigue at the event's real rate. The author has the last word in this repository; in a fork, you have.
3. **A clear licence.** Accepted files go to `docs/audio/replacements/` with who made them and their licence
   (`REPLACEMENTS.json`), are re-levelled to their category target, rebuilt into the web set, and credited in
   `demo/assets/CREDITS.md`.

## Tips per family

- **Lasers** (`wpn.laser.*`) are fired up to 6 times a second for minutes: a sub-2 ms attack, a clear pitch fall, a
  body under 120 ms, and a step up in weight from tier 1 to 3.
- **Explosions** come in size classes (`exp.s`, `m`, `l`, `xl`, the player's own) plus a far layer (`exp.far`) the
  game adds past about 45 cells: keep the classes clearly apart, and the far layer dark and soft.
- **Impacts and debris** repeat in bursts: short, varied, never louder than the explosion they belong to.
- **Engine layers** (`eng.*`) are mixed live by thrust and speed and re-pitched; each layer must sound right alone
  and under the others.
- **Ambience beds** (`amb.*`, 12 s stereo, -27 LUFS integrated) loop for minutes: no event that you notice repeating
  every 12 s, nothing in the 1-4 kHz band that competes with weapons and messages.
- **Interface** sounds are heard hundreds of times: soft, short, pleasant, consistent with each other.
