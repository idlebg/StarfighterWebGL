# Open tasks

Things worth doing, for anybody. Take one, open an issue if you want to say that you are on it, and send a pull request
([how that works](../../CONTRIBUTING.md)). In a fork you need to ask nobody. Every task says when it is done.

## Only a machine I do not have can tell

Everything so far was made and measured on one computer: Windows 11 and Chrome. Its graphics card was an RTX 4090 for 1.0.0-rc.1 and is a GeForce GTX 1070
since; this version was also measured on the graphics chip inside its processor (Intel UHD 770), with a page slowed down four times to stand for an old desktop,
and in the window of a phone. Your report is worth a lot, also if all is well.

### T-034 · A real gamepad, other browsers, other graphics cards, real phones
The gamepad was only ever simulated by a program. Edge on Windows opens and runs the game (it has the same engine as Chrome). Firefox, Safari,
Linux, macOS, AMD graphics and laptops were never tried. Fingers were flown by a person on one phone, on one evening, before the picture of this version;
every other phone and every tablet was a window on a computer. The RTX 4090 has not been measured since 1.0.0-rc.1.
- **Try:** T/1 and T/7 in MODERN with a pad; the mouse in the middle of a flight, after `Esc`, after changing the window; LOW, HIGH and ULTRA. On a phone or
  a tablet: what the first screen recommends and whether that is true, T/1 with the stick and with DRAG TO AIM, a long flight.
- **Files:** `demo/js/sf_controls.js`, `sf_keys.js` (all buttons), `sf_touch.js` (fingers), `sf_fit.js` (the recommendation), `sf_ladder.js` (what gives way
  on a slow device), `sf_guard.js` (what the page does when a card refuses something), `sf_audio.js`.
- **Done when:** somebody has flown each of them, the faults are mended or stand in an issue, and the frame times of other cards stand beside ours in
  `workshop/picture/README.md`. `F3` shows the frame rate; `node tools/frame_times.js` prints the table for your computer; `SF.debug.bench(200, true)` in the
  browser's console measures one picture.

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
What one sees most comes first.
- **Buildings** are the one large thing the new picture of 1.0.0-rc.2 did not touch: facades without depth, the same room behind many
  windows (`sf_objects.js`, `sf_model_mats.js`, `sf_matgen.js`, `sf_models_*.js`).
- **Meadows from a height** are still a carpet: no thickets, no groups of boulders far away, no worn paths (`sf_flora.js`, `sf_ground.js`).
- **Enemies and wingmen in a fight**, also on LOW: no lit rims, pale nozzles, hulls that do not open when hit (`sf_craft_skin.js`, `sf_fighter_view.js`).
- **Cruisers and motherships** on ULTRA: windows without depth, engines that light nothing (`sf_cruiser_skin.js`, `sf_models_cruisers.js`).
- **Mirrors know only what is in the picture:** window fronts, wet ground and the ship's lacquer fall back to the sky at its edge (`sf_light.js`, `sf_gfx.js`).
- Smoke right before the camera leaves a grey film over half the picture, and the last puffs of a burst end as thin rings (`sf_fire.js`, `sf_fx.js`).
- In low, fast flight on ULTRA the water right below the ship is blurred (`sf_water.js`, `sf_taa.js`). LOW's sea is a plane (`sf_terrain_shader.js`).
- The night sky has stars of one size and no moon with seas (`sf_sky.js`). Pads and roads end like cut paper (`sf_ground.js`, `sf_geology.js`).
- HIGH's canyon walls still show some streaks · dotted noise at far ridges in fast flight · no wider colour range (display-p3).
- Nobody has looked at these in motion: blasts on Chemical and Warrior, lightning inside the new clouds, the photo mode with the new clouds.
- **Files:** `docs/ART_DIRECTION.md`, contracts C31, C32, C78, C91, C96. After every change of a shader: `node tools/quality_try.js`.
- **Done when:** the pictures of these places are clearly better, and LOW and HIGH cost what they cost now (`workshop/picture/README.md`, *What it costs*).

### T-061 · The models, what is weakest
Shots at the box of the lattice radio tower hit air in half of the cases, a satellite's box is half empty; pipes let some shots through · damaged
buildings of the four other worlds have been looked at little · guns and SAM sites have one look each · a few roofs show small holes from near by
(IC_SKYSCRAPER, CON_TOWER_2 and PALACE_R first: `node tools/model_soft.js` counts them).
- **Files:** `demo/js/sf_models_*.js` on `sf_kit.js`, contracts C30 and C87, `node tools/hit_shapes.js --sum`.
- **Done when:** what one sees is what one hits, and the models named here stand beside the best ones without shame.

### T-064 · ULTRA: what it costs
Since 1.0.0-rc.2 ULTRA is free to cost what it wants: it is the level without a limit, for a very strong card. A picture takes ten to fourteen times as
long as on HIGH (66 to 107 thousandths of a second on a GTX 1070 at 1920 x 1080), and it asks for 3.4 GB on the card (HIGH 1.1, LOW 0.4). A change to
ULTRA in the middle of a flight takes about 11 seconds on that card. What would help without taking anything away:
- The gas of blasts at half the size when it fills the picture: in the biggest fight it is 52 of 130 thousandths of a second, and its seven takes fill 416 MB.
- A smaller set for cards with 8 GB.
- **Files:** `demo/js/sf_fire.js`, `sf_fx.js`, `sf_post.js`, `sf_gfx.js`, `sf_textures.js`; `tools/frame_times.js`, `tools/start_line.js`, `tools/shader_times.js`, `tools/card_memory.js`.
- **Done when:** the biggest fight costs clearly less on the same card, and nobody can point at what was taken away.

### T-076 · Fingers: what is left
The photo mode opens, takes its picture and closes by finger, but its camera only knows mouse and keys · there is no arrangement for a left hand (one
number in `SF.Touch.layout` mirrors it, and the display's corners) · no short vibration at a hit (`navigator.vibrate`, Android only).
- **Files:** `demo/js/sf_touch.js`, `sf_photo.js`, `sf_rumble.js`, contract C108, `node tools/touch_try.js`, `node tools/touch_flight.js`.
- **Done when:** somebody who flies with fingers has what of it they want, and `tests/touch_test.js` knows it.

## Ideas nobody works on

Texts in other languages (they stand in `sf_help.js`, `sf_options.js`, `sf_briefs*.js`, `sf_keys.js`) · missions of your own as a file · two players
on one computer.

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
- On a phone or a tablet the camera of the photo mode does not move by finger, and an iPhone gives a page no whole screen.
- On phones, in Firefox and in Safari the game finds its recommendation of a level without the graphics card's own clock. Nobody has watched that on a real
  device yet.
