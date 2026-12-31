# AGENTS.md: Starfighter WebGL, for every AI agent and everybody who reads code

A remake of **Star Fighter** (3DO, 1995) as a web page. The rules of the game are ported from the original's source code, which was released
in 2024, and equal it frame by frame; pictures, sounds, menus and texts are made for this project. Plain HTML and JavaScript on three.js, no
build step, no packages, no network: `demo/index.html` opens by double-click.

You are probably in a fork. Everything needed to change the game, prove the change and publish it is here.

## Start

```
node tests/run_all.js        # every test, one total at the end, a minute or two
python tools/serve.py        # the game: http://localhost:8770/demo/index.html
node tools/page_driver.js "?mission=T/1" shot.png 4000     # a picture of the real page, and its errors
```

Node 22 or newer runs the tests, Python 3 the small web server and the reference programs. `?mission=T/1`, `?map=NAME` or `?scene=NAME` behind
the address skip the menu. `page_driver.js` opens the page in a hidden Chrome or Edge; used as a module it presses keys, moves the mouse and
runs JavaScript in the page.

Without the original's files some tests say `skipped`; that is fine for nearly every change (*The original's files*, below).

## What to read

Read this page, then only what your task touches:

| The task touches | Open |
|---|---|
| any script in `demo/js/` | `docs/dev/ARCHITECTURE.md`: search it for the file's name. Then the block of its subject in `docs/dev/CONTRACTS.md`: what must not break, and the test for it |
| a rule of the old game | `docs/BUILD_DEMO.md` (what "faithful" means), `docs/06-source-map.md` (which C file), and one of `docs/01` world and maps, `02` digging, `03` destruction, `04` crystals, `05` flight and weapons, `07` quirks, `08` missions, big ships, docking; `docs/dev/specs/` battles, space, wingmen |
| the picture | `docs/ART_DIRECTION.md` (it names the script for each part), `workshop/picture/` |
| models | `workshop/models/`, the head of `demo/js/sf_kit.js` |
| sound | `workshop/sounds/`, `docs/audio/README.md` |
| missions | `docs/missions.md`, `demo/js/sf_briefs.js` (our own briefings) |
| help texts, keys, options | `demo/js/sf_help.js`, `sf_keys.js`, `sf_options.js`; the guide in `guide/` is partly written from them (`node tools/make_guide.js`) |
| fingers on phones and tablets | `demo/js/sf_touch.js`, the table `TOUCH` in `sf_keys.js`, contract C108; `node tools/touch_try.js`, `node tools/touch_flight.js` |
| how fast it is, and on what | `workshop/picture/README.md` (*What it costs*), contracts C32 and C109; `node tools/frame_times.js` |
| what is worth doing | `docs/dev/TASKS.md` |
| a command that is not on this page | `docs/dev/COMMANDS.md` |

## Rules

- **Ported systems stay exact**: the original's constants and order of operations, with a comment that names the C function. What is not in
  the original is marked `// invented:`. When a note and the original's code disagree, the code is right: fix the note.
- **All options off is the original**, frame by frame (the mode ORIGINAL 1995). Something that plays differently becomes an option, which changes
  nothing while it is off. The modes are lists of switches: `SF.GAMEPLAY_PRESETS` in `demo/js/sf_core.js`.
- **The reference programs** (`tools/*_sim.py`) are written from the original's code, never from our JavaScript, and the files in
  `tests/fixtures/` come from them only. Never edit a fixture to make a test pass.
- **Randomness:** game logic draws from `SF.rng`, on the tick of 25 a second, in the original's order. Looks and sound use `Math.random`. One
  extra draw in the logic changes every flight after it.
- **The page works by double-click and offline:** classic scripts on `window.SF`, no modules, no `fetch()`, no CDN, no downloaded fonts. A new
  script gets a line in `demo/index.html` and in the table of `docs/dev/ARCHITECTURE.md` section 2.
- **The picture only looks:** drawing, sound, display and menu read the simulation and never write to it.
- **Units:** a map cell (x, y) with height h is drawn at `X = -8x`, `Z = 8y`, `Y = h - 17`. The world wraps every 256 cells: use `SF.wrapDelta`
  for distances.
- **Generated files** (`demo/maps/`, `demo/data/`, `demo/js/sf_tables.js`, tables between `made:` marks) come from tools: change the tool.
- **Rights:** nothing of the original's art, sound or texts goes into this repository: no picture, model, sample or briefing. `NOTICE.md` says
  what is converted from it and what is new.
- **Text files** are UTF-8 with LF. On Windows let Python write with `newline=''`.
- **The mouse belongs to whoever sits at the computer.** Open pages with `tools/page_driver.js`: a page that locks the mouse in a hidden browser
  holds the real cursor.

## When is a change done?

1. `node tests/run_all.js` ends with `0 failed`. One file alone: `node tests/<name>_test.js`; which one guards what: `docs/dev/CONTRACTS.md`,
   *Test inventory*.
2. Look at it. `python tools/screens.py --gpu look-base look-lava` photographs scripted scenes (with the display a player sees: add
   `--extra "&hud=new"`), `node tools/walk.js --out DIR` goes through every page and mode, takes a picture of each and reports errors. Both need
   Chrome or Edge.
3. After a change to a shader: `node tools/quality_try.js`. A shader the card refuses puts the game one level lower, with one sentence on the page that is easy to miss. `--old` behind
   any node tool that opens the page shows it as on an old desktop (the weak one of two graphics cards, the page four times slower), `--phone` in
   the window of a phone with a phone's limits. Scripted scenes are made in one go and hide faults of a real start: look at one of those too.
4. After a change to a reference program: `python tools/arm_referee.py` (needs the original's files).
5. The notes still tell the truth.
6. You give away the one-file version? `python tools/build_single.py` writes it anew; no test notices when it is old.

## Two small changes to warm up

- **A longer trail behind a hard turn:** the threads of vapour are made in `wings()` in `demo/js/sf_rush.js`. `life` is how long a point hangs in
  the air, `step` how far two points lie apart. A trail keeps 64 points, so change both, or nearly nothing happens. Then `python tools/serve.py`, fly
  a hard turn and hold `Y`: you look back at it. `node tests/effects_test.js` knows how long the threads live today and goes red; tell it your
  number (`LIFE`, near its end).
- **Another laser sound:** `laser()` in `tools/sound_recipes.py`. Change a layer, then `python tools/make_sounds.py --only wpn.laser.1` (half a
  minute; needs `pip install numpy scipy soundfile matplotlib`) and `python tools/make_sound_pages.py` (draws its page anew). Listen on
  `workshop/sounds/listen.html`, run `node tests/run_all.js`. Your version plays as the script made it, without the remaster the old one had.

## Where things are

`demo/` the game · `tests/` the tests and their recorded runs · `tools/` reference programs, exporters, sound, measuring, pictures · `docs/` how the
original works, how this game is built · `docs/dev/` architecture, contracts, commands, open tasks · `guide/` for players · `workshop/` how
sounds, models and the picture are made and how exact the rules are · `StarfighterWebGL.html` the whole game in one file (`python
tools/build_single.py` writes it).

`antigravity/src/...` in a comment names a file of a first art build that some pieces came from; it is not part of this repository
([CREDITS](CREDITS.md)). Numbers like `T-034` or `C52` in a comment: C is a row in `docs/dev/CONTRACTS.md`; T is a task, the open ones are in `docs/dev/TASKS.md`, all
others are done.

## The original's files

They are not part of this repository. To compare with them, or to change a reference program:

```
git clone https://github.com/trapexit/3do-star-fighter source/3do-star-fighter
python tools/mkfinal.py source/3do-star-fighter source/final_code
```

Then nothing is skipped any more. `source/` is ignored by git and stays read-only: never commit it, never copy its art, sounds or texts.

## Publishing your fork

Switch on GitHub Pages for the main branch and its root: `index.html` forwards to `demo/`. `python tools/build_single.py` writes the one file for
offline play. Set your own number with `python tools/set_version.py`. Keep `LICENSE`, `NOTICE.md` and `CREDITS.md`, and say that it is a fork.
