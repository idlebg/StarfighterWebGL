# Orders to the wingmen: what the original does, and what our game has

Research of 2026-12-22, before the orders were built. C files are in `source/final_code/`. **Read from the code, nothing was run.** When this file and the code disagree, the code is right.

## 1. The 1995 orders

They exist only on the formation page of the pause menu, and only when a friendly small ship is there (SF_Menu.c:677). No button in flight. **No target can be chosen**: marking something on the map
only sets `status.track_*` (SF_Map.c:172-199).

| Item | What it does | SF_Menu.c |
|---|---|---|
| Mode | `status.formation_mode`: 0 NORMAL, 1 AGGRESSIVE (also gives the attack order), 2 DEFENSIVE (also regroups). One button steps 0 → 1 → 2 and acts at once, so the way to DEFENSIVE leads through AGGRESSIVE | 1402-1424, 1007-1018 |
| REGROUP | closes the gaps (`war_squashformationup`, SF_War.c:1140), then takes in every living friend who is attacking, from any distance, while there are places. Friends on a flight path stay on it | 1527-1552 |
| ATTACK, ALL ATTACK | the same thing (the `all` flag is unused): each wingman looks 127 cells around; with a target he leaves and attacks, without one he stays | 1556-1581 |

The three orders can be chosen in NORMAL only (687-700). There is no message, only the menu's click. The mode is reset when a mission starts (SF_Control.c:112), the places too (SF_War.c:128-129); docking, a lost life
or a dead target reset nothing. A dead wingman frees his place (SF_Control.c:278-279).

**The target is not the nearest one.** The search never updates its distance (SF_War.c:999-1059), so the last match in the list wins: the wingmen mostly pick the same enemy, and it may be a cruiser, a satellite or a truck.

| What happens | NORMAL | AGGRESSIVE | DEFENSIVE |
|---|---|---|---|
| A wingman is hit by an enemy (SF_War.c:752-770) | leaves and attacks, "breaking formation" | the same | stays, "formation under fire" |
| The player is hit by an enemy (813-857) | all leave and attack (the 1-in-4 test is dead code) | the same | stay |
| A wingman's target dies (441-468) | a new one within 40 cells, else he comes back | 40, then 127 cells, else back | as AGGRESSIVE |

In formation they fire the laser when the player does, on every other frame, never while docked (548-551); not when their aim is off by more than 16 << 10 or when they are more than 5 cells from their
place (test_prog.c:1017, 1040-1046). At high speed they hang back and so never fire (docs/07, quirk 62).

**Places** (SF_War.c:25-34, unit 1/4 cell), in cells sideways / behind / above: 1 and 2 ∓2 / 0.5 / 0 · 3 and 4 ∓4 / 1 / 0 · 5 0 / 1 / 1 · 6 and 7 ∓2 / 1.5 / 1.25. The first free place is taken
(1121-1136), the places turn with the player. They aim one cell ahead of the place, or two behind it while the player is docked (test_prog.c:833-841).

## 2. Our code

**There:** `sf_mission.js` `formationMode` 94, `updateFormation` 343, `defendLeader` 357 (DEFENSIVE 360), `addToFormation` 367, `leaveFormation` 375, `attackedFriend` 395 (DEFENSIVE 411) · `sf_fighters.js`
`updateAttack` 130, `setMultipleTargets` 153 (with the original's list order), `formationControl` 361 · `tools/fighter_sim.py` the same branches (1157-1258) · `tools/arm_referee.py` compares the seven places (752-756).

**Missing:** anything that sets `formationMode` · regroup, closing the gaps and the attack order, in the JS and in the oracle · an order in the oracle's scenarios, and the referee calling
`menu_changeformmode`, `menu_formationgroup`, `menu_formationattack` (the linker finds them, nobody has run them) · the message of DEFENSIVE · keys, gamepad, HUD, HELP.

**Tests:** none runs DEFENSIVE. AGGRESSIVE runs only in the battle D/2 and in one self-test of the oracle. Every mission scenario is NORMAL.

## 3. Keys that are free

- **No letter is free in flight.** Free: `0 - = , / ; ' \`, Enter, Backspace, Home, End, PgUp, PgDn, Insert, Delete, the number pad, F2. The digits 1 to 8 (a crystal each), Y, T, P, `[`, `]` belong to the DEBUG keys, which are live
  in every normal flight; 9 is the cockpit look.
- **Gamepad, free in flight:** the whole cross (12 to 15) and both stick buttons (10, 11). `SF.pollGamepad` (`sf_controls.js` 164) and `padKeys` (`sf_main.js` 797) handle fixed lists: a new action needs code in both.
- The browser or the page keeps Ctrl, Alt, Meta, F1, F5 to F7, F10 to F12 and the lock keys.

## 4. Missions with friends who fly fighters

| How they start | Open today | Space |
|---|---|---|
| in the player's formation | T/7 3 · E/4 2 · M/10 5 · H/2 3 · H/5 2 · H/7 4 | T/8 2 · E/2 5 · E/12 2 · M/11 5 · M/12 7 · H/8 5 · H/12 7 |
| join when the player comes within 4 cells | T/6 3 · E/5 12 (7 places) | M/2 6 |
| attack first, join when no enemy is within 40 cells | E/15 2 · H/3 3 · H/14 7 | M/6 4 · H/10 4 |
| else | T/1: two follow the mothership | M/5 none, D/1 is a battle |
