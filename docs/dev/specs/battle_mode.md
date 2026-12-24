# Battle mode: the original's demo battles in the game

The plan of 2026-12-22, built the same day.

A player asked for a "battle mode", like the battle the 1995 game plays by itself when it is left alone. This file is what holds after
reading `source/final_code/` and running the original's compiled code (`tools/arm_referee.py`).

**It exists in the original.** `game_demo()` (`Star3000.c:1222`) flies one of two missions, D/1 or D/2, without a player,
with a camera that changes by itself. Both are already in `demo/data/missions.js`. Nothing about the battle has to be invented.

## 1. What the original does (checked)

| What | Where |
|---|---|
| Left alone, the menu switches to the high scores and back (`MENUSWITCH_TIMEOUT` 2048 counts). Every 4th time it shows the credits or a battle in turn, **credits first**. A key resets the count | `Star3000.c:356-426`, `:123` |
| Pilot name for the demo cheat: battles in a loop | `SF_Menu.c:2484` |
| D/1 or D/2 at random, friendlies on AGGRESSIVE. No `update_frame` before the first picture, unlike a mission | `Star3000.c:1236-1249`, `:589` |
| The player is taken out of the ships list after his `add_ship`, before the others are added. `ship_control(players_ship)` still runs every frame: an invisible ship flies along and can hit hills | `SF_War.c:146`, `Update_Frame.c:559` |
| A dead **small** ship comes back: shields full, damage cleared, x and y anywhere, z 50 to 65 cells. The function returns there: no `enemy_aircount`, no message, the list slot stays taken | `SF_Control.c:229-241` |
| A dead **big** ship is gone for good | same function, below |
| It ends with a key or after 240 × 32 frames (5 min 7 s) | `SF_Status.c:105`, `Star3000.c:1353` |
| Every 128 frames: friend or enemy at random, next ship of that side; not while the watched ship has 32 shields or fewer. Every 128 frames a camera: tracking 3/8, fly-by 3/8, chase 1/8 (1 in 4 of those turns around the ship), cockpit 1/8 | `Star3000.c:1276-1330`, `Draw_Frame.c:29-391`, `SF_Control.c:431` |

| | D/1 "MARGE WAS HERE" | D/2 "ACADEMY2 DEMO" |
|---|---|---|
| Where | Space, `SPACE_BLANK` (no map exported) | Earth, `ACADEMY2_TRNING` (T/3's map, ready) |
| Enemies | big ship type 32 on a path; 4 fighters attack, 6 in formation behind two of them | the same |
| Friends | 3 big ships type 34, still and turning; 6 fighters attack | 1 big ship type 34 on a path; 6 fighters attack |

## 2. Where the web chat's spec is wrong or out of date

1. **Two random draws it wants kept are never made.** `if (arm_random()&3 == 0)` (`test_prog.c:113`) and
   `if (arm_random () & 3 != 3)` (`SF_War.c:839`) are `& 0`. The compiler dropped the calls: `arm_referee.py calls` shows
   no `arm_random` in `war_update_defend_leader`. The effect it gives is right (wingmen always defend), but drawing a number
   there would shift every later one. Our oracle already does it right.
2. **"Run A" is mostly built.** `demo/js/sf_fighters.js` (`dc8ebc9`) equals the fighters' oracle in every frame. The
   reference being written in phase 3a (`MissionFighters` in `tools/fighter_sim.py`) also covers fighters a mission file places:
   attack, flight path, formation behind another enemy, defending the leader, big ships on a flight path. See section 3 for
   what a battle needs on top.
3. **No new Python program.** Extend `MissionFighters`, and check it with `arm_referee.py` against the machine code. The
   spec's "rough figures" are from an unchecked prototype: ignore them.
4. **Its "Run C" (hunters, hangars) is phase 3a**, and big-ship launches belong to T-014. Wingmen are the rest of T-015. None
   of it is needed for a battle.
5. **The big ships need models.** The sim can fly types 32 and 34, but `sf_bigship_view.js` has a real model for the
   mothership (33) only; any other is drawn as its plain collision boxes. In a battle they are the stars.
6. **It says nothing about sound.** Section 4 does.
7. **A camera is not free of the sim.** Thrusters draw random numbers while `can_see`, so even with `SF.fxRng` for the
   camera's choices, the picture still steers the battle a little, as in the original. Tests take `can_see` from a stored
   camera, as the fighter fixtures do.
8. Process: we work on master in small commits, not on a branch.

## 3. What is missing for a battle

**Reference and simulation**
- Friends that attack (`war_updateship_attack`, friend side): a near search (40 cells), then a wide one unless the formation mode
  is NORMAL, else join the player's formation. In a battle the mode is AGGRESSIVE. The fall-back to the player's formation can
  be reached when no enemy is left: settle from the C what happens with a suspended player.
- The suspended player, the return of dead small ships, no frame before the start.
- Fighters against big ships on both sides for the whole battle, and the full list: 63 slots were reached in the web
  chat's prototype. `ships.add` can return nothing; the slot-reuse guard of the oracle matters here.
- Two traps from its list to test: a fighter must never trigger the player's downgrades (the performance block is shared by all
  fighters of a type), and a fighter that returns must not be interpolated across the map (`born`, `px/py/pz`).

**On screen**
- Models for types 32 and 34 on their collision boxes, at the mothership's level. Friend and enemy easy to tell apart far away.
- The camera director, with our own fly-by, tracking, chase and cockpit cameras; terrain clearance as the original. When the
  watched big ship dies the original keeps pointing at freed memory: stay on the wreck, then pick another (`invented:`).
- No HUD; one small line "press any key", our own words.
- In CALM the director of 1995 still runs and draws its numbers, but the picture does not follow it, and picks by hand leave it alone (C67).

**Settled while building the reference (B1)**
- `DemoBattle` in `tools/fighter_sim.py` equals the original's own `game_demo()` in machine code for 3 seeds x 7,745 frames
  (`python tools/arm_referee.py battles`, 90 s). Fixture `tests/fixtures/battle_D2.json`, 1.4 MB.
- The original always plays the same battle (seeds 1023, 1023); other seeds are our own. Laser level by slot, reused slots:
  `docs/07-quirks-and-dead-code.md` 56 to 58.
- The ships list is full at times (62 entries and the suspended player; 36 refused entries in the original's battle).
- "Join the player's formation" is never reached: no friend is without an enemy within 127 cells in 119 whole battles
  with other seeds.

**Settled while building the simulation (B2, B5)**, `demo/js/sf_battle.js`
- The original's battle is equal in every frame, whatever the page's options say, until somebody joins.
- The biggest battle (12 + 3 a side) fits: every ship flies and comes back. The list is full in 5 % of its frames (the original's:
  0.1 %); what is refused then is debris, crystals and one missile in twenty, a pilot's among them. The limits stay.
- An hour of endless battle: 0.2 ms a frame, no growth. The ground does wear down, by one cell on average.
- Own battles: the enemy's big ship has fewer guns and the friend's shields refill, so with D/2's settings the friend nearly always won.
  Now a type 32 has shields 60 for 35, the fighters of both sides refill and no big ship does: 9 to 11 (6 + 1 a side), 12 to 7 (12 + 2),
  9 to 11 (4 + 3) in 20 battles each. Between fighters alone half the battles of 12 a side are draws: the last two ram each other.
  Fighters start staggered: placed opposite each other they rammed each other in the first seconds.
- Last side standing: after the last ship of a side the battle waits 64 frames (two that fall together are a draw); three minutes without a
  loss or a hit on a big ship end it too (two cruisers need longer than that for each other): the side with more ships wins, with as many the one with more shields left (5 % of its full ones at least). A pilot is one of the friend's fighters, in the count and in the losses.
- D/2 as last side standing has the same two rules. Its big ships fly the same path 83 cells apart and never meet, so when they are
  alone the enemy's turns round, 9 cells higher. 20 battles: 11 to 9, 2 to 6 minutes (before: 17 draws after 11 minutes).

## 4. Sound

- The listener is the camera (`setListener` already takes it). `sf_audio_director.js` takes `app.ship` as the pilot: in a battle
  no `eng.*` of the own ship, no shield alarm, no lock or missile warnings, no `imp.hull`.
- Fighters' engines and fly-bys (made in phase 3a) carry the scene: at most 2 or 3, nearest to the camera. Fly-by cameras are
  what `enm.fighter.flyby` is for.
- Big guns, missiles, `exp.xl` for a big ship, `exp.far` for the distance; `big.engine` for both. Check the voice limit with
  100 lasers in the air. `?sound=classic` stays usable.
- Browsers play nothing before the first key or click: a battle that starts by itself on a fresh page is silent.

## 5. Tasks

Battles run with the original's rules: every gameplay option off, whatever preset the page has. Free roam and missions do not change.

| # | Task | Done when | Needs |
|---|---|---|---|
| **B1** | Reference: D/2 as a whole in `tools/fighter_sim.py` | 7,680 frames from 3 seeds, camera included, equal to the machine code; fixtures under 3 MB; every old fixture byte-identical | phase 3a |
| **B2** | The same in the game's simulation (`SF.Game` with a demo mission) | equal to B1 in every frame; tests for a full list, a returning fighter and the shared performance block; all old tests equal | B1 |
| **B3** | The picture: two big ship models, camera director, no HUD | a screenshot per camera type; the battle runs three times in a row without left-over meshes or errors; frame time on Low and High measured with the most ships | B2 |
| **B4** | The way in and the sound | the BATTLE page, `?battle=D/2`, the idle count and the automatic start (section 6; not in a hidden tab, not with reduced motion); any key, click or pad button returns, mouse movement does not; section 4 | B3 |
| **B5a** | **Endless battle**: big ships come back, no time limit | it runs for an hour of game time without errors, a full list or slowing down; both sides always have a big ship again; with it off, B2 is still equal in every frame | B4 |
| **B5b** | **Join the battle**: a key puts you in the middle of it as a pilot | join, fight, die, come back and leave, by keyboard, mouse and gamepad; fighters of the other side attack you; with CLASSIC and MODERN, god mode on and off | B5a |
| **B5c** | **Your own battle**: map, fleets and rules of your choice, saved and shared | ten random set-ups on ten maps run to their end without errors; a link gives the same battle; a broken link gives a sensible one | B5a |
| **B5d** | **Last side standing**: nobody returns, a side wins | both sides can win, a draw and the time limit work, the result page is right | B5a |
| **B6** | The space battle, D/1 | with the Space set, its map and the space rules of the flight model | T-014 |

All of B1 to B5d is one run; B1 to B4 are committed first. B6 belongs to the space work.

### B5a. Endless battle, in detail

All of it is `invented:` and sits behind its own switch; the 5 minute battle stays exactly the original's.

- **Big ships return.** About 20 seconds after one is destroyed (its wreck is gone by then), a new one of the same type and
  side enters at the first point of its own flight path, shields full, facing along it. Not in front of the camera: wait until
  that point is out of the picture. If the ships list is full, try again next second.
- **No end.** The mission timer does not run. Leaving ends it.
- Fighters return by the original's own rule already.
- Ships that lost everyone to follow or attack need no new rule: the search range of 127 cells covers nearly the whole map, and
  the other side never dies out.
- Small counter in the corner, optional: ships lost per side.

### B5b. Join the battle, in detail

- **How.** While watching, one line at the bottom: a join key (ENTER, pad A) and "any other key: menu". Also JOIN on the
  battle page of the menu and `?battle=D/2&join=1`. Joining switches the endless battle on.
- **It is little new simulation.** The player's ship is already there, suspended. `SF.ShipList` `release` puts it back into the
  list; `player_special_data` is a living friend, so `ship_setmultipletargets` finds it by itself and enemies start to hunt you
  as they need new targets. Your missiles, lock, multi-missiles and mines see the battle's ships the same way.
- **Start.** Near the friendly big ship, at flying height, nose towards the fight, a second of no damage. The invisible ship may
  have been anywhere until then, so place it (`born`, no streak across the map).
- **Side.** Friends only: with the player as an enemy the AI, the messages and the friendly-fire rule would all need changes.
- **Dying.** The crash camera, then back in at the start point, no lives, no game over: the same rule the other fighters live by.
- **Options.** From here on it is a flight like a mission: the page's CLASSIC / MODERN and armour apply. God mode is off, with its own
  switch on the battle page (section 6).
- **HUD.** The normal one, with your kills and the two big ships' shields. No docking: only type 33 has a bay.
- **Sound.** The own ship's sounds and warnings come back in, the listener follows as in flight.
- **Leaving.** Pause menu: back to watching, or to the menu.
- Friends that find no enemy ask to join the player's formation, which is wingmen code we do not have (T-015). In an endless
  battle there is always an enemy; make sure of it with a test instead of a silent gap.

### B5c. Your own battle, in detail

- Per side 0 to 12 fighters (one type or mixed) and 0 to 3 big ships; at least one ship in total per side. Fleets can be swapped, so
  the friendly side can fly any mix. The ships list holds 64 with missiles and wing pods in it: measure the biggest battle, and lower the
  limits rather than let `ships.add` fail silently.
- **Any planet map.** Only D/2 has positions. For the others make them (`invented:`): two groups on opposite sides of a centre, big ships on
  a closed flight path well above the highest ground on it, fighters around their big ship, all from the battle's seed.
- Rules: ships return or not, time limit or none. Without big ships a side is its fighters. RANDOM fills everything in.
- Saved battles: a name and the settings, in the browser. The link holds the settings and the seed, so the same link starts the same battle.

### B5d. Last side standing, in detail

Nobody returns. A side without ships has lost; with a time limit the side with more ships left wins, equal is a draw. A pilot who
joined and is shot down watches the rest. Result page: winner, time, losses per side, your kills, AGAIN and BACK.

## 6. Decisions (2026-12-22)

| Question | Decision |
|---|---|
| When does a battle start by itself? | **40 seconds** without input on a menu page, with the line `idle for: 5` counting from second 5 (before: 60 and 20). Never while flying, on the pause menu, in the options, the help, a briefing, the SHIP page, the first screen and SAVE / LOAD (`SF.NO_IDLE`). Afterwards the same page and focus. An easter egg: the menu does not mention it |
| Which one? | the original's 5 minutes, then back to the same page |
| The way in | BATTLE on the title menu: original, endless, join, last side standing, your own |
| God mode when you join | off, with a switch on the battle page; the page's setting stays as it is |
| Side | friendly only |
| Your own battle | the full set, plus saving and sharing as a link |
| Camera | automatic, CALM by default, AS IN 1995 as an option; next / previous ship, view, free camera (OBSERVER, with marks), a key for the marks and one that hides everything |
| D/1, the space battle | later, with the space missions |
| A battle behind the title menu | no; a slow camera flight over the map |
