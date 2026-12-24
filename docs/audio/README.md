# Sound

Every sound of the game is our own procedural work: one seeded generator per sound, mastered to fixed loudness
targets, encoded to Ogg Opus and embedded in the page. The game plays them through its own mixer (the "studio"
sound); the old Web Audio synth is still there as "classic" (SYNTH in the options). With pictures, before and after, and a page to listen: `workshop/sounds/`.

| file | what |
|---|---|
| `SOUND_INVENTORY.md` | every game event with or without a sound, and what the original did (its table is generated) |
| `SOUND_CATALOG.json` | every sound: event, trigger, description, design notes, quality bar, original, targets, per-variant measurements and hashes, licence |
| `sound_catalog.js` | the same catalog as a script, for pages opened by double-click |
| `../../workshop/sounds/listen.html` | the page to listen to everything: the game set through the game's own mixer (distance, angle, repeats, layers, loop rate), before and after, the old synth |
| `DELIVERY.md` | how to make a better sound, and what gets it accepted |
| `platinum_notes/*.pntemplate` | the two Platinum Notes 4 presets for the mastering round trip |
| `replacements/` | accepted replacements from other tools (with `REPLACEMENTS.json`: who, licence, date) |
| `masters/`, `spectrograms/`, `masters_pn/`, `pn_in/`, `pn_out/` | generated or from Platinum Notes, git-ignored (see below) |

## Commands

```
python tools/make_sounds.py                 # render, master, measure and encode every sound (about 15 seconds; --jobs N)
python tools/make_sounds.py --no-pn         # the same from the code's own masters, without Platinum Notes
python tools/make_sounds.py --only exp.m    # just these ids; the rest of the web set and catalog is kept
python tools/make_sounds.py --check         # re-decode the web set: hashes, loudness, peaks, seams, onsets vs the targets
python tools/make_sounds.py --list          # the ids with category, channels, variants, loop length
python tools/make_sounds.py --docs          # rewrite the inventory table and sound_catalog.js only
python tools/make_sounds.py --audit F.wav   # measure a delivered replacement against its sound's targets (--as ID)
python tools/make_sounds.py --pn-prepare    # Platinum Notes: presets, the 96 kHz input set, the pn_out/ folders
python tools/make_sounds.py --import-pn     # Platinum Notes' output (pn_out/, or a folder you name) back in -> masters_pn/
node tests/sound_test.js                    # the web set vs the catalog, Ogg headers, targets, the page and the players
```

Generators: `tools/sound_recipes.py` (one `@snd` function per id: registry fields, design notes, quality bar) on top
of `tools/sound_dsp.py` (oscillators, noise, filters, modal and granular layers, generated rooms, saturation, the
true-peak limiter, loudness per BS.1770-4, loop tools, measurements). Seeds: `crc32(id) & 0x7fffffff + 1000 * variant`,
so a render is the same every time. Masters are 48 kHz / 24-bit WAV; loops are made seamless (render past the end,
cross-fade the tail onto the start, or fold reverb tails circularly).

## Targets

Loudness per category, written in `SOUND_CATALOG.json` → `spec`: momentary max (400 ms) for one-shots, integrated
for loops and beds; true peak at or under -1 dBTP; tolerances ±1 LU (master vs target, web vs master), onset under
5 ms (except swells), DC under 0.001, loop seam jump under 4 sigma and no level step rougher than the loop itself.
Short transients are driven into the limiter (at most `max_limiter_drive_db` per category) to reach their target.

## The web set

`demo/data/sfx_<group>.js` (wpn, exp, ship, ui, amb): Ogg Opus at 48 kHz in base64, about 44 kbps mono / 64 kbps
stereo (short one-shots 1.5x, beds 56 kbps). Each clip carries 20 ms of context on both sides (silence around a
one-shot, its own wrap around a loop) so the codec never cuts into the part that plays; `SF.SoundBank` crops it after
decoding and stitches each loop's seam. The encoder re-gains and, if needed, re-limits a clip until the decoded copy
matches the master within 0.3 LU and stays under the ceiling + 0.5 dB. About 3.5 MB of Opus, 4.7 MB as base64.

## In the game

`demo/js/sf_audio.js` keeps `SF.AudioEngine` (the names sf_main calls) and switches between:

- **studio** (default): `sf_sound_bank.js` (decode on first use, background preload, round robin), `sf_mixer.js`
  (buses sfx / hi / ui / amb / eng, a master limiter, 40 voices with priorities, distance gain and air absorption,
  HRTF panning, a shared generated room, ducking), `sf_audio_director.js` (which sound, where: the game's event lists
  before sf_main drains them, its state every frame, the menus from `#sf-front`);
- **classic**: the Antigravity synth, verbatim.

`?sound=studio|classic|off` or `SF.sound.setMode('classic')` in the console (remembered); `SF.sound.volume(-5)`,
`SF.sound.stats()`. The page SOUND of the options sets the volume of each group (`SF.sound.setVolumes`, percent). The one line in `sf_main.js` that feeds the director: `if (app.audio.tick) app.audio.tick(app);`
in `tick()`, before the event drains. Cosmetic code only: `Math.random`, never `SF.rng`; the sim does not change.

## Platinum Notes round trip (a mastering program)

**Done once, on 2026-12-21**, for the 146 files there were then: 145 came back and are in the game (`source: platinum-notes` in the catalog),
`ui.objective__v1` did not and plays its unprocessed master. Every sound made after that day (56 sounds: hits and kills, PULL UP, the
enemy fighters, radio, space, weather, the bay and others) plays the master of our own code. To send one through later: run it through its preset into
`pn_out/`, then steps 4 and 5.

| run | preset (`docs/audio/platinum_notes/`) | from | to |
|---|---|---|---|
| 1 | **idleStarF SFX one-shots v2** (`idleStarF_sfx_oneshot_v2.pntemplate`) | `docs/audio/pn_in/oneshots/` (126 files) | `docs/audio/pn_out/oneshots/` |
| 2 | **idleStarF SFX loops and beds v2** (`idleStarF_sfx_loop_v2.pntemplate`) | `docs/audio/pn_in/loops/` (20 files) | `docs/audio/pn_out/loops/` |

1. `python tools/make_sounds.py --pn-prepare` writes the presets, the input set (96 kHz / 24-bit WAV) and the empty
   `pn_out/` folders. Run it again after any change to the sounds. It never deletes a file PN wrote.
2. Open the preset in Platinum Notes 4 (it copies it into `%LOCALAPPDATA%\Platinum Notes\`; if a preset of the same
   file name is already there it fails, which is why each version has a new name).
3. Output format **WAV**. PN writes next to its input by default: set the output folder to the one in the table. (If
   the files do end up in `pn_in/`, import with `--import-pn docs/audio/pn_in`: the input files are recognised and
   skipped.) Any prefix or suffix PN adds is fine as long as `<id>__v<k>` stays in the name; 44.1, 48 or 96 kHz and
   16 or 24 bit are all read.
4. `python tools/make_sounds.py --import-pn` matches each file to its master, aligns it, takes the clean copy, crops it
   (loops: the seam stitched), re-levels it to its target -> `docs/audio/masters_pn/`. It lists what is missing and
   holds back what is silent, trimmed or no longer resembles its master.
5. `python tools/make_sounds.py`, then `--check`: the web set takes the PN versions (`source: platinum-notes` in the
   catalog). Pairs before and after play in `workshop/sounds/listen.html`.
   `python tools/make_sounds.py --no-pn` goes back to the set without it, byte for byte.

**The input files are not one clean sound each, on purpose.** Loops are tiled three times so PN's detectors settle;
one-shots repeat with 0.25 s of silence around each copy until the file is 4 s long, because some last 0.04 s and a
loudness meter needs 0.4 s. The import takes the middle copy.

**Why the presets aim at -20 dB** and not music's -9 to -12: a one-shot has 10 to 20 dB between its attack and its
average. At -12, PN's limiter would take more than 3 dB off 70 of the 126 one-shots (11.7 dB at worst); at -20 it is 7
files, 3.7 dB at worst. The final level comes from the import. Pitch correction and clipped-peak repair are off.

A PN version is only used while the code master it came from is unchanged (`masters_pn/SOURCES.json`): after a
sound's recipe changes, the build says so and uses the new code master until that file goes through PN again. On a
machine without `masters_pn/` (a fresh clone) a rebuild keeps the committed web copies of unchanged sounds.
**`masters_pn/` and `pn_out/` are not in the repository** (about 70 and 310 MB): code cannot make them again. The remastered files lie as
a ZIP on the release page, and so do the generated masters.

## What is committed

Committed: the generators and tools, the web set (`demo/data/sfx_*.js`), the catalog (JSON and JS), the docs, the
page to listen, the PN templates, accepted replacements. Regenerated and git-ignored: `masters/` (about 100 MB),
`spectrograms/` (about 12 MB), `masters_pn/`, `pn_in/` (about 465 MB), `pn_out/`.
