# Open tasks

Things worth doing, for anybody. Take one, open an issue if you want to say that you are on it, and send a pull request
([how that works](../../CONTRIBUTING.md)). In a fork you need to ask nobody. Every task says when it is done.

## Only a machine I do not have can tell

Everything so far was made and measured on one computer: Windows 11, Chrome, an RTX 4090. Your report is worth a lot, also if all is well.

### T-034 · A real gamepad, other browsers, other graphics cards
The gamepad was only ever simulated by a program. Edge on Windows opens and runs the game (it has the same engine as Chrome). Firefox, Safari,
Linux, macOS, AMD and Intel graphics and laptops were never tried.
- **Try:** T/1 and T/7 in MODERN with a pad; the mouse in the middle of a flight, after `Esc`, after changing the window; LOW, HIGH and ULTRA.
- **Files:** `demo/js/sf_controls.js`, `sf_keys.js` (all buttons), `sf_guard.js` (what the page does when a card refuses something), `sf_audio.js`.
- **Done when:** somebody has flown each of them, the faults are mended or stand in an issue, and frame times of two slower cards are in
  `docs/ART_DIRECTION.md`. `F3` shows the frame rate; `SF.debug.bench(200, true)` in the browser's console measures a picture.

### T-020 · Ears
All 135 sounds meet their measured targets, but nobody has judged them by ear one after the other. Listen on `workshop/sounds/listen.html`.
- **Done when:** every sound has been listened to in the game and by itself, and those that annoy, mask others or do not fit are made anew in
  `tools/sound_recipes.py`.

## The game

### T-062 · H/8 and H/12: the player should decide
In *Lab Attack* (H/8) and *Cloak and Dagger* (H/12) the friends win or lose the mission more than the player does. H/8 is won in 37 of 96 test
flights without help, and flying well hardly changes it: after three seconds twelve fighters are at the labs, and the bare ship cannot do
enough damage in time. Making the friends smarter was tried; it makes the mission easier for everybody alike.
- **Lever that is left:** what the player can do in the first ten seconds.
- **Files:** `demo/js/sf_wing.js`, `tools/wing_metrics.js`, contract C92.
- **Done when:** a good pilot wins clearly more often than a bad one, measured with `tests/pilot.js`, and ORIGINAL 1995 is unchanged.

### T-065 · CLASSIC with keys in a dogfight
The test pilot shoots down 1.3 fighters a minute with keys in CLASSIC, 3.5 in MODERN. What stops him is the turn: pulling costs all his speed.
- **Files:** `demo/js/sf_steer.js`, contract C33, `node tools/gameplay_metrics.js --feel`.
- **Done when:** a person who knows the old game says it is right as it is, or it is better and still feels like CLASSIC.

## The picture

### T-060 · The look, what is weakest
HIGH's canyon walls still show some streaks · dotted noise at far ridges in fast flight and small dark teeth on steep rock · far plants do not
follow ULTRA's raised hills · small lamps throw no shadows · no wider colour range (display-p3) · on LOW the clouds are soft · at noon on Ice
some black dots beside dark twigs on bright snow (ULTRA).
- **Files:** `docs/ART_DIRECTION.md`, contracts C31, C32, C78, C91, C96. After every change of a shader: `node tools/quality_try.js`.
- **Done when:** the pictures of these places are clearly better and HIGH costs what it costs now.

### T-061 · The models, what is weakest
Shots at the box of the lattice radio tower hit air in half of the cases, a satellite's box is half empty; pipes let some shots through · damaged
buildings of the four other worlds have been looked at little · guns and SAM sites have one look each · a few roofs show small holes from near by
(IC_SKYSCRAPER, CON_TOWER_2 and PALACE_R first: `node tools/model_soft.js` counts them).
- **Files:** `demo/js/sf_models_*.js` on `sf_kit.js`, contracts C30 and C87, `node tools/hit_shapes.js --sum`.
- **Done when:** what one sees is what one hits, and the models named here stand beside the best ones without shame.

### T-064 · ULTRA: time to start, memory on the card
The very first start on ULTRA takes about 15 seconds here (HIGH about 6), from the second on 1.3: the browser keeps the translated shaders. It asks
for about 2.7 GB on the card at 2560 x 1440 (HIGH 0.7).
- **Files:** `demo/js/sf_gfx.js`, `sf_textures.js`, `tools/start_line.js`, `tools/shader_times.js`, `tools/card_memory.js`.
- **Done when:** a cold start takes under 10 seconds and less than 2 GB on the same card.

## Ideas nobody works on

Touch controls for tablets · texts in other languages (they stand in `sf_help.js`, `sf_options.js`, `sf_briefs*.js`, `sf_keys.js`) · missions of
your own as a file · two players on one computer.

## Known issues

- Without help and with a new ship the test pilot never won M/1, M/9, M/13, H/6, H/11 and H/14 in MODERN (four flights each). With the help the
  game offers after two failed tries all of them were won.
- One cannot dock at a station: the original's simulation knows only the mothership's bay.
- Fighters that start from decks at sea level crash into their own deck in ORIGINAL 1995 and CLASSIC, as in 1995 (`docs/07-quirks-and-dead-code.md`,
  quirk 52). MODERN lets them get away.
- In ORIGINAL 1995 digging has the dead spots of 1995, and the game's ground is up to two cells away from the drawn one in steep trenches
  (`docs/07-quirks-and-dead-code.md`, quirk 6).
- The page leaves out one oddity of the original, a sudden drop of the nose after a hit (`docs/07-quirks-and-dead-code.md`, quirk 10).
- When something new takes a destroyed ship's place in the game's list, the original's fighters go on with the new thing, ours with the dead
  ship's last position. Crowded missions can run differently from there; the battles follow the original here too.
- The line of keys under a watched battle names the keyboard only. HELP and CONTROLS show the gamepad's buttons.
- Phones are not supported: there are no touch controls, and the picture is too much for them.
