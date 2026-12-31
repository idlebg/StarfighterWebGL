# COMMANDS — every command, looked up when needed

The everyday ones are in `AGENTS.md`. Python scripts are plain Python 3 without dependencies, except the sound tools (numpy,
scipy, soundfile) and the picture tools (Pillow). On Windows use `python` or `py`.

## Run the game

```
python tools/serve.py                    # no-cache dev server -> http://localhost:8770/demo/index.html
python tools/serve.py --lan              # the same for a phone in the same house: prints the address; gives out demo/ and nothing else
```

It also opens by double-click (`demo/index.html`, file://).


| Address | Starts |
|---|---|
| no parameter | the menu (MISSIONS / FREE ROAM) |
| `?map=NAME` or `#NAME` | a free flight on that map |
| `?mission=T/1` | a mission, also one the menu does not offer |
| `?scene=name` | a scripted scene (`python tools/screens.py --list`) |
| `?scene=at&map=NAME&at=x,y,up,h,p[,ticks]` | the bench's fixed camera anywhere: cell, cells over the ground, heading and pitch in degrees |
| `?hud=new`, `?hud=old`, `?hud=0` | the display from behind: the new one, the old one, none |
| `?sound=studio / classic / off`, `?quality=`, `?grade=`, `?hud=0` | sound set, preset, colour grade, no HUD |

Console: `SF.debug.mission('T/2')`, `SF.debug.menu()`, `SF.debug.bench(200, true)` (cost of a frame and its passes).
Checks that expect 0: `SF.debug.checkTopView()` (picture vs height map), `SF.debug.seamError()`, `SF.debug.slopeCheck()`. Keys: `F3`
debug overlay, `O` Low / High / Ultra, `J` saves a photo. The console stays clean apart from three's deprecation notice.

## Tests

```
node tests/run_all.js                    # everything: all node tests and the oracles' self-tests (a minute, on a busy computer three)
node tests/<name>_test.js                # one file; what each guards: docs/dev/CONTRACTS.md -> Test inventory
node tests/missions_play_test.js T/3 --show        # one mission played by the robot, step by step
node tests/missions_play_test.js --bare  # the 60 missions with the bare ship, no god mode, no refills (--levels: ships of level 0 to 6, for SF.hangar.ADVICE; 1 min)
node tests/ship_test.js --table          # what every recipe, level and weapon does in the three modes
node tools/gameplay_metrics.js --speed   # CLASSIC against MODERN in numbers (--flight --assist --survivability --lock --missiles --perf; no flag = all, 5 s)
node tools/gameplay_metrics.js --feel    # the steering in numbers, all three modes: bank, turn, tap, mouse
node tools/combat_metrics.js [E/1 ...]   # what hurts a beginner: deaths a minute and every source (--classic --original --ship 0..7 --sec --seeds --each --set=key:value; --duel: one fighter of each type)
node tools/hit_shapes.js --sum           # what you see against what is hit ([rays] --pad=0.25)
node tools/warn_metrics.js               # how often the game warns of a missile, and whether it did before every hit (H/14, E/5; missions of your own, --n=, --mode=)
node tools/tunnel.js                     # can one dig through a mountain? three modes, six planets, 3,456 flights (10 s; a map, --mode=, --weapon=, --stuck)
node tools/crystal_metrics.js            # crystals caught, missed, and why (20 s)
node tools/battle_camera_metrics.js 300  # shot lengths, jumps and turning speed of both battle cameras over the same battle (--own --log)
node tools/page_driver.js "?map=NAME" out.png 3000      # the real page in a headless Chrome on the GPU; as a module: keys, mouse, JavaScript, errors (head of the file)
node tools/frame_times.js --old --q low --size 1366x768,1920x1080      # as on an old desktop: --old, --phone, --card small and --cpu N work with every node tool that opens a page
node tools/touch_try.js                  # fingers on a phone, in a real Chrome with real touches: every button, short and held, lever, map, book, a turned phone, a battle one watches (40 s; --size 1180x820: a tablet; --out DIR: pictures)
node tools/touch_flight.js               # a mission with touches alone, from the first screen to the debrief: T/1 in MODERN and CLASSIC (a minute; --mission T/2 --mode modern --way drag --out DIR)
```

Never hand-edit `tests/fixtures/`: they come from the oracles (`--make-fixtures`; the rack: `--make-fixture`).

## Oracles (written from the C and the assembler code, never from `demo/js`)

```
python tools/rack_sim.py                 # crystal rack; try a sequence: python tools/rack_sim.py M R M R R M R
python tools/dent_sim.py                 # dent_ground
python tools/destr_sim.py                # the destruction chain
python tools/combat_sim.py               # the whole combat frame
python tools/flight_sim.py               # the player's flight
python tools/fighter_sim.py              # the enemy fighters (--list: the scenarios)
python tools/space_sim.py                # whole missions, in space and on planets, and the orders to the wingmen (--list, --trace M/6:win FROM TO)
python tools/arm_referee.py              # flight, fighters, missions and orders vs the original's compiled code (flights / fighters / battles / missions / calls FUNCTION)
```

A difference: print the same frames from both sides and compare the text.

```
python tools/combat_sim.py --trace MAP:SCENARIO FROM TO      # with COMBAT_TRACE=MAP:SCENARIO:FROM:TO node tests/combat_test.js
python tools/flight_sim.py --trace MAP:N FROM TO             # with FLIGHT_TRACE=MAP:N:FROM:TO node tests/flight_oracle_test.js
python tools/fighter_sim.py --trace MAP:SCENARIO FROM TO
```

## Pictures

Tools that compare two copies take `.claude/worktrees/before` as the old one. Make it with `git worktree add --detach .claude/worktrees/before COMMIT`, take it away with `git worktree remove .claude/worktrees/before`.

```
python tools/screens.py m2-trench        # headless screenshot of a scene -> docs/screens/M2_trench.png
python tools/screens.py --gpu --to docs/screens/NAME/NN_ --look      # the look bench on the real GPU, own folder (before / after); --jobs 8 at once, --root DIR another copy
python tools/look_sheet.py out.jpg --cols 2 --w 960 BEFORE_DIR:AFTER_DIR look-ice look-lava      # before | after as one JPG
node tools/cockpit_shots.js --out DIR     # every cockpit look in every situation; --cost: what the display costs
python tools/visor_sheets.py             # sheets of the looks at three sizes from them (node tools/visor_bench.js: the display alone)
node tools/look_pairs.js OUT_DIR --scenes look-snow,"?mission=T/8"      # the same places from two copies (default: .claude/worktrees/before), one sheet before | after
node tools/look_flight.js OUT.jpg --q ultra --fps 15      # a fast, low flight as pictures at exact moments, side by side: what moves, judged on a card too slow to show it live
node tools/menu_pictures.js               # the four cards of the first screen, taken from the game (demo/data/menu_pictures.js)
node tools/dig_cost.js                    # what a picture costs while one digs (--root DIR, --parts, --q low,high)
node tools/frame_times.js --q low,high,ultra --size 1920x1080,2560x1440      # what a picture costs, alone on the card (tools/gpu_turn.js); --root DIR another copy
node tools/frame_duel.js high academy,battle      # two copies timed in turns: the honest measure of a small difference
node tools/card_memory.js high academy --maps 8      # memory the page asks of the card, against before; and after so many changes of the map
node tools/guard_try.js OUTDIR            # breaks the graphics by force (no WebGL 2, refused shaders, a lost context in flight) and shows what the page does
node tools/load_times.js                 # seconds from opening the page to the first moment of the game, and its slowest pictures
node tools/start_line.js --q high --at "?mission=T/1" --n 3      # the start on a clock, cold browser: shaders, map, menu, first picture
node tools/shader_times.js               # which shader takes how long to compile
node tools/js_times.js battle --q low   # the page's own work for one picture, function by function, before and now
node tools/draw_calls.js battle --q low # what one picture draws, object by object: calls and triangles by pass
node tools/release_shots.js              # the pictures of the README and the changelog, flown again and taken at the same moments (--only dig,battle --size 2560x1440 --out DIR)
node tools/release_shots.js --pairs low-ice,ultra-sea      # the same moment in the version before and now, for an entry of the changelog (--before DIR: the old copy; --stills: clean scenes for the drawn parts)
node tools/release_shots.js --moments mega,dock            # single moments of real play for the cards A SHIP THAT GROWS and COME HOME (they were stills of the film until 1.0.0-rc.1)
SF_GPU_PAGES=1 node tools/release_shots.js --art      # one page at a time on the card: for ULTRA at a large size when other programs hold much of its memory (works with every tool that opens a page)
node tools/guide_shots.js                # the pictures of the guide (--list, --only NAME)
node tools/film.js                       # the film and the short loops, taken picture by picture with their own sound (its parts: film_*.js, film_loops.py)
node tools/picture_shots.js              # the pictures of workshop/picture/ (picture_steps.js, picture_figures.py), node tools/model_sheets.js those of workshop/models/
node tools/kit_sheet.js OUT.jpg          # every piece of the model kit in the game's own light
node tools/model_soft.js OUT.png "HANGAR SUB:2" "30,14,0;-140,25,0"      # models drawn by the processor in two seconds, no queue: outline, holes, triangles
node tools/model_stage.js TAG "HANGAR@0,0 SUB@4,2" "160,12,4,1.4;20,9,2,1.4,0,0,h22" --to DIR      # the same models in the game's light, any hour and quality
node tools/craft_stage.js TAG            # fighters, satellites, tanks in rows, near and far (node tools/craft_keys.js: what a craft weighs at each level)
node tools/hit_shapes.js --sum           # what you see against what a shot counts, for every design
```

## The whole page, and flying it

```
node tools/walk.js --out DIR             # a visitor's way through every page and mode, 50 stops in four browsers, sheet walk.jpg; ends with 1 on an error (a minute)
SF_PAGE=StarfighterWebGL.html SF_BROWSER=edge node tools/walk.js      # the same on another page (the one-file version) and in Edge; both words work with every tool that opens the page
node tools/quality_try.js                # does every quality really run in seven worlds? A refused shader puts the game one level lower, with one sentence that is easy to miss
node tools/monkey.js --seed 5 --sec 60   # somebody who understands nothing plays: random keys, menus, sizes, options, missions in four browsers; any error counts
node tools/mouse_lock.js                 # the locked mouse: map, Esc, menu, another window, a new flight; does the game take it back and does the ship follow (15 s; the lock is played, the computer's own mouse stays free)
node tools/soak.js --battle 60            # does anything grow: 20 map changes and an hour of endless battle in fast motion
node tools/fly_page.js OUT_DIR --mission T/3,E/1 --look glass,behind      # whole missions in the real page, flown by the pilot of tests/pilot.js, with pictures
node tools/feel_fly.js                   # the flying list: gates, low flight, dogfight, base, docking; keys, mouse, both; every mode (--page: in the real page)
node tools/feel_page.js                  # how the ship answers and how evenly the picture moves, with exact times. As a module (rig, film) it flies the same turn again before and after a change: feel_metrics.js (numbers), feel_frames.js and feel_strip.py (films as one still)
node tools/feel_late.js                  # milliseconds from the hand to the picture (GAME=DIR: another copy)
node tools/feel_cuts.js                 # 18 changes on the real page (docking, death, joining, cameras): how far the picture jumps (one name: only that one)
node tools/combat_metrics.js --hands     # three people with and without lead mark and pull; --duel: one fighter of each type
node tools/aid_metrics.js --n=4          # every mission without help, with step 1, with step 2
node tools/wing_metrics.js H/8 E/2 --n=48     # what the wingmen are worth: switches and orders
```

Scene groups: `m2-*` … `m6-*`, `look-*` (incl. `look-planet-*`, `look-fighters*`), `p2-*` (menu, missions, docking), `fight-*`.

## The number, one file, other pictures

```
python tools/set_version.py              # the number of this version: what stands where (NUMBER: write it into all four places)
python tools/build_single.py             # the whole game as one HTML file -> StarfighterWebGL.html (opens by double-click, offline)
node tools/make_guide.js                 # the tables of the guide from the keys, recipes and missions of the game (--check)
python tools/make_sound_pages.py         # the tables of workshop/sounds/ from the catalog (--check)
python tools/make_sound_zips.py          # the two ZIPs of the release page with all WAV files (needs the masters)
python tools/sound_compare.py A.wav B.wav -o OUT.png   # two sounds side by side: waveform, spectrum, loudness
```

## Data from the original (`source/` → `demo/`)

```
python tools/mkfinal.py source/3do-star-fighter source/final_code    # the shipped code, merged
python tools/export_maps.py              # maps -> demo/maps/*.js
python tools/export_tables.py            # sine and tangent tables -> demo/js/sf_tables.js
python tools/export_graphics.py          # object and ship records -> demo/data/graphics_*.js
python tools/export_recipes.py           # destruction recipes -> demo/data/recipes.js
python tools/export_missions.py          # 62 missions -> demo/data/missions.js; --doc: the needs table of docs/missions.md
```

## Sound (`docs/audio/README.md`)

```
python tools/make_sounds.py              # render, master, measure, encode all sounds -> demo/data/sfx_*.js + docs/audio/ (--only ID, --list, --docs, --no-pn)
python tools/make_sounds.py --check      # the web set vs the catalog
python tools/make_sounds.py --audit F.wav --as ID      # the gate for a replacement that somebody delivers; then ears decide
python tools/make_sounds.py --pn-prepare # input for Platinum Notes; --import-pn brings its files back
```

