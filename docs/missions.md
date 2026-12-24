# Mission index

Parsed from `source/3do-star-fighter/SF_Resources/Missions/<set>/MISS_n` (4,924 bytes each, struct `mission_data` in `SF_Mission.h`, big-endian). Field offsets used: `planettype` @808 (16 bytes), `skyfile` @824 (16), `groundcount` @840 (int32 BE), and `title`/`location`/`variation` = the last 72 bytes (32+20+20).

`mission_level`: 0 Training, 1 Easy, 2 Medium, 3 Hard (folders T/E/M/H); D = demo/attract missions. The map for a mission is `Missions/Maps/<Map folder>/<Variant>/` (names are case-insensitive on the original CD). 'Ground targets' is the number of entries in the mission's object list (targets, secret targets, scripted bonuses).

| Set | File | Title | Planet type | Sky | Map folder | Variant | Ground targets |
|---|---|---|---|---|---|---|---|
| Training | T/MISS_1 | Rookies Start Here | Earth | Earth | Academy1 | BlnkBlnk | 4 |
| Training | T/MISS_2 | Aerial Strike Training | Earth | Earth2 | Academy1 | BlnkBlnk | 5 |
| Training | T/MISS_3 | First Wings | Earth | Earth3 | Academy2 | Trning | 12 |
| Training | T/MISS_4 | Ground Combat | Plastic | Death | Plastic | Trning | 13 |
| Training | T/MISS_5 | Stratoliners | Earth | Earth | Academy1 | BlnkBlnk | 4 |
| Training | T/MISS_6 | Academy Exams ! | Earth | Earth | Academy1 | BlnkBlnk | 9 |
| Training | T/MISS_7 | Aerial Combat Training | Earth | Earth | Academy1 | BlnkBlnk | 4 |
| Training | T/MISS_8 | The Space Station | Space | X | Blank | BlnkBlnk | 0 |
| Training | T/MISS_9 | Central Intelligence | Earth2 | Earth | Earth1 | E_11E_11 | 17 |
| Training | T/MISS_10 | Rocket Pad | Death | Death | Death1 | E_12E_12 | 38 |
| Training | T/MISS_11 | Chemical Delivery | Chemical | Chem | Chem1 | BlnkBlnk | 7 |
| Training | T/MISS_12 | The Wastelands | Warrior | Warrior3 | Warrior2 | BlnkBlnk | 18 |
| Training | T/MISS_13 | Sneak Attack | Warrior | Warrior2 | Basic | E_17E_17 | 32 |
| Training | T/MISS_14 | A New Planet | ICE | Ice | Basic | E_18E_18 | 29 |
| Training | T/MISS_15 | Transmission Towers | Earth2 | Earth3 | Sea | E_20E_20 | 4 |
| Easy | E/MISS_1 | Scanners Down | Earth2 | Earth | Earth1 | E_22Blnk | 4 |
| Easy | E/MISS_2 | Outpost | Space | X | Blank | BlnkBlnk | 0 |
| Easy | E/MISS_3 | Down in the Valley | Chemical | Chem | Basic | E_26E_26 | 37 |
| Easy | E/MISS_4 | Blanket Bombing | Chemical | Chem | Chem1 | E_29Blnk | 30 |
| Easy | E/MISS_5 | Command and Control ... | Earth2 | Earth2 | Earth1 | M_07M_07 | 2 |
| Easy | E/MISS_6 | Traitor ! | Death | Death | Death1 | E_31Blnk | 14 |
| Easy | E/MISS_7 | Brainwashed | Warrior | Warrior3 | Warrior2 | E_32Blnk | 15 |
| Easy | E/MISS_8 | Sea Breeze | Earth2 | Earth2 | Earth1 | E_36Blnk | 21 |
| Easy | E/MISS_9 | The Dark Training Camp | Earth2 | Earth3 | Earth3 | BlnkBlnk | 21 |
| Easy | E/MISS_10 | Chemical Weapons Test | Chemical | Chem | Chem1 | BlnkBlnk | 15 |
| Easy | E/MISS_11 | Remote Fuel Depot | Earth2 | Earth | Earth2 | M_03Blnk | 16 |
| Easy | E/MISS_12 | Enemy Attack Platform | Space | X | Blank | M_04Blnk | 0 |
| Easy | E/MISS_13 | Remote Mining Station | Ice | Ice | Ice | MiningSt | 14 |
| Easy | E/MISS_14 | Enemy Arms Meeting | Earth2 | Earth2 | Earth3 | BlnkBlnk | 3 |
| Easy | E/MISS_15 | Damn Rookie Pilots | Earth2 | Earth | Earth1 | BlnkBlnk | 2 |
| Medium | M/MISS_1 | Strategic Bomber Test | Earth | Earth | Academy1 | M_09M_09 | 62 |
| Medium | M/MISS_2 | Tractor Beam Matrix | Space | X | Blank | H_09Blnk | 4 |
| Medium | M/MISS_3 | Enemy Bomber Attack | Earth | Earth | Academy1 | BlnkBlnk | 33 |
| Medium | M/MISS_4 | Death Valley | Warrior | Warrior3 | Basic | M_12M_12 | 11 |
| Medium | M/MISS_5 | Lost in Space | Space | X | Blank | BlnkBlnk | 0 |
| Medium | M/MISS_6 | Misinformation | Space | X | Blank | BlnkBlnk | 0 |
| Medium | M/MISS_7 | Fighter Test Station | Ice | Ice | Ice | FtrTest | 2 |
| Medium | M/MISS_8 | Launch Site | Death | Death | Death1 | M_18M_18 | 17 |
| Medium | M/MISS_9 | Darkworld Shootout | Death | Death | Death1 | BlnkBlnk | 3 |
| Medium | M/MISS_10 | Enemy Gathering | Earth2 | Earth | Earth2 | M_21M_21 | 8 |
| Medium | M/MISS_11 | Trouble Brewing | Space | X | Blank | BlnkBlnk | 0 |
| Medium | M/MISS_12 | Trial and Error | Space | X | Blank | BlnkBlnk | 0 |
| Medium | M/MISS_13 | Surrounded | Warrior | Warrior | Warrior1 | BlnkBlnk | 7 |
| Medium | M/MISS_14 | Taken Over | Earth | Ice | Academy1 | BlnkBlnk | 43 |
| Medium | M/MISS_15 | Bomber Training | Earth2 | Earth3 | Earth1 | M_34Blnk | 39 |
| Hard | H/MISS_1 | Enemy Fleet | Earth2 | Earth2 | Earth2 | M_35Blnk | 10 |
| Hard | H/MISS_2 | Capital Investment | Chemical | Chem | Chem1 | H_01H_01 | 41 |
| Hard | H/MISS_3 | Nerve Gas | Earth | Earth2 | Academy1 | BlnkBlnk | 3 |
| Hard | H/MISS_4 | Follow the Leader | Death | Death | Death1 | H_04Blnk | 46 |
| Hard | H/MISS_5 | Enemy Hangars | Warrior | Warrior | Warrior1 | BlnkBlnk | 24 |
| Hard | H/MISS_6 | Broadcast Towers | Earth2 | Earth3 | Sea | H_07H_07 | 39 |
| Hard | H/MISS_7 | Conglomeration | Earth2 | Earth | Earth1 | H_08H_08 | 40 |
| Hard | H/MISS_8 | Lab Attack | Space | X | Blank | BlnkBlnk | 0 |
| Hard | H/MISS_9 | Rigged | Earth2 | Earth | Earth3 | M_31Blnk | 10 |
| Hard | H/MISS_10 | Military Central | Space | X | Blank | BlnkBlnk | 0 |
| Hard | H/MISS_11 | Potential Hazard | Ice | Ice | Ice | Supplies | 55 |
| Hard | H/MISS_12 | Cloak and Dagger | Space | X | Blank | BlnkBlnk | 0 |
| Hard | H/MISS_13 | Super Fighters | Ice | Earth | Ice | SRZ2000 | 9 |
| Hard | H/MISS_14 | Enemy Cruiser Fleet | Earth2 | Earth2 | Earth1 | H_31Blnk | 31 |
| Hard | H/MISS_15 | Darkworld Meeting | Death | Death | Death1 | BlnkBlnk | 2 |
| Demo | D/MISS_1 | MARGE WAS HERE | Space | X | Space | Blank | 0 |
| Demo | D/MISS_2 | ACADEMY2 DEMO | Earth | Earth | Academy2 | Trning | 0 |

## How often they are won (counted 2026-12-23)

`node tools/aid_metrics.js --n=4` and the same with `--mode=classic`: the test's pilot (`tests/pilot.js`), the bare ship, three lives, four flights for every
mission and column, 60 for every level. *Step 1, step 2*: the help MODERN offers after two failed tries; CLASSIC does not offer it, its columns say what it
would be worth. Four flights show which missions are hard, not how hard one is; a program flies them, no person.

| Level | MODERN | step 1 | step 2 | CLASSIC | step 1 | step 2 |
|---|---|---|---|---|---|---|
| Training | 57 | 59 | 60 | 22 | 36 | 53 |
| Easy | 51 | 60 | 60 | 11 | 25 | 43 |
| Medium | 44 | 60 | 60 | 15 | 26 | 48 |
| Hard | 41 | 60 | 59 | 7 | 13 | 29 |
| all, of 240 | 193 | 239 | 239 | 55 | 100 | 173 |

In MODERN and without help 42 of the 60 were won in all four flights, T/14, E/3, E/4, E/10, E/14, M/3, M/14, M/15, H/2, H/4, H/8, H/13 in some, and
M/1, M/9, M/13, H/6, H/11, H/14 in none: M/9 and M/13 lose the mothership after half a minute, and their briefings say so. With step 1 every
mission was won at least three times. In CLASSIC 38 missions were never won with the bare ship: there the ship has to grow first.

## What each mission needs (phase 2, T-037)

Generated by `python tools/export_missions.py --doc` from the mission files (`mission_data` in `SF_Mission.h`: the 32
scripted ships `ship_special[]` and the 8 flight paths, now in `demo/data/missions.js` as `ships` and `paths`).
*Scripted ships* is what the file holds; every one of them flies. *Still needs* lists what mission mode cannot fly
yet (`SF.missionNeeds`): nothing since the eleven missions in space are in (2026-12-22). What is special there:
[08, section 8](08-missions-ships-docking.md#8-the-eleven-missions-in-space).
*Mission mode*: **crafted** = offered by the menu with its own briefing and played to its end by
`tests/missions_play_test.js`; "flies with what is built" = no missing part, startable with `?mission=<id>` or
`SF.debug.mission('<id>')`, not crafted or tested yet.

A hangar capacity counts for every hangar of the map. DEATH1_E_12E_12, DEATH1_E_31BLNK, DEATH1_H_04BLNK and
BASIC_M_12M_12 have no hangar at all, so nothing launches in T/10, E/6, H/4 and M/4 whatever their files say.

<!-- needs:begin (python tools/export_missions.py --doc) -->
| Mission | Title | Starts docked | Dock to finish | Timer | Hangars | Scripted ships (file) | Still needs | Mission mode |
|---|---|---|---|---|---|---|---|---|
| T/1 | Rookies Start Here | - | yes | - | - | 1 mothership, 3 vehicle (friend), 2 fighter (friend) | - | **crafted** |
| T/2 | Aerial Strike Training | - | - | - | - | 1 mothership | - | **crafted** |
| T/3 | First Wings | - | yes | - | - | 1 mothership, 4 fighter (enemy) | - | **crafted** |
| T/4 | Ground Combat | yes | yes | - | - | 1 mothership, 6 vehicle (enemy), 1 fighter (enemy) | - | **crafted** |
| T/5 | Stratoliners | - | - | 80 | - | 2 big ship (enemy) | - | **crafted** |
| T/6 | Academy Exams ! | yes | yes | 600 | 1 | 3 fighter (friend), 3 fighter (enemy), 3 mothership, 8 satellite (enemy) | - | **crafted** |
| T/7 | Aerial Combat Training | - | yes | - | 2 | 3 fighter (friend), 2 big ship (enemy), 6 fighter (enemy), 1 mothership | - | **crafted** |
| T/8 | The Space Station | - | yes | - | - | 1 big ship (enemy), 8 satellite (enemy), 2 fighter (friend), 1 mothership | - | **crafted** |
| T/9 | Central Intelligence | yes | yes | - | 2 | 4 fighter (enemy), 1 mothership, 4 satellite (enemy) | - | **crafted** |
| T/10 | Rocket Pad | yes | yes | - | 2 | 1 mothership, 4 fighter (enemy) | - | **crafted** |
| T/11 | Chemical Delivery | yes | yes | - | 2 | 1 mothership, 1 big ship (enemy) | - | **crafted** |
| T/12 | The Wastelands | yes | yes | - | 5 | 1 mothership | - | **crafted** |
| T/13 | Sneak Attack | yes | yes | - | 2 | 1 mothership, 22 fighter (enemy) | - | **crafted** |
| T/14 | A New Planet | yes | yes | - | - | 1 mothership, 6 big ship (enemy) | - | **crafted** |
| T/15 | Transmission Towers | yes | yes | - | - | 1 mothership, 6 fighter (enemy) | - | **crafted** |
| E/1 | Scanners Down | - | - | - | 4 | 10 fighter (enemy) | - | **crafted** |
| E/2 | Outpost | - | - | - | 3 | 1 mothership, 3 big ship (friend), 5 fighter (friend), 10 fighter (enemy) | - | **crafted** |
| E/3 | Down in the Valley | yes | yes | - | 3 | 1 mothership | - | **crafted** |
| E/4 | Blanket Bombing | yes | yes | - | 1 | 1 mothership, 2 big ship (enemy), 2 fighter (friend) | - | **crafted** |
| E/5 | Command and Control ... | yes | yes | - | - | 1 mothership, 12 fighter (friend), 4 big ship (enemy), 8 satellite (enemy) | - | **crafted** |
| E/6 | Traitor ! | yes | yes | - | 2 | 1 mothership, 4 fighter (enemy) | - | **crafted** |
| E/7 | Brainwashed | yes | yes | - | 5 | 1 mothership, 9 fighter (enemy) | - | **crafted** |
| E/8 | Sea Breeze | - | - | - | 4 | - | - | **crafted** |
| E/9 | The Dark Training Camp | yes | yes | - | 2 | 1 mothership | - | **crafted** |
| E/10 | Chemical Weapons Test | yes | yes | - | 1 | 1 mothership, 6 fighter (enemy) | - | **crafted** |
| E/11 | Remote Fuel Depot | yes | yes | - | 1 | 1 mothership | - | **crafted** |
| E/12 | Enemy Attack Platform | yes | - | - | - | 2 fighter (friend), 2 big ship (enemy), 1 mothership, 4 satellite (enemy) | - | **crafted** |
| E/13 | Remote Mining Station | yes | yes | - | - | 1 mothership, 3 big ship (enemy) | - | **crafted** |
| E/14 | Enemy Arms Meeting | yes | yes | - | 2 | 1 mothership, 5 big ship (enemy), 8 fighter (enemy) | - | **crafted** |
| E/15 | Damn Rookie Pilots | - | yes | - | 3 | 2 fighter (friend), 6 fighter (enemy), 1 mothership | - | **crafted** |
| M/1 | Strategic Bomber Test | yes | yes | 240 | - | 14 satellite (enemy), 1 mothership | - | **crafted** |
| M/2 | Tractor Beam Matrix | yes | yes | - | - | 8 satellite (enemy), 6 fighter (friend), 1 mothership | - | **crafted** |
| M/3 | Enemy Bomber Attack | yes | yes | - | 2 | 3 big ship (enemy), 1 mothership | - | **crafted** |
| M/4 | Death Valley | yes | yes | - | 5 | 1 mothership | - | **crafted** |
| M/5 | Lost in Space | - | yes | - | 3 | 1 mothership, 15 fighter (enemy) | - | **crafted** |
| M/6 | Misinformation | - | - | - | - | 4 fighter (friend), 8 fighter (enemy), 7 big ship (enemy), 8 satellite (enemy) | - | **crafted** |
| M/7 | Fighter Test Station | - | - | - | - | 1 fighter (enemy) | - | **crafted** |
| M/8 | Launch Site | yes | yes | - | 3 | 1 mothership, 7 satellite (enemy) | - | **crafted** |
| M/9 | Darkworld Shootout | yes | yes | - | 2 | 2 big ship (enemy), 8 fighter (enemy), 1 mothership | - | **crafted** |
| M/10 | Enemy Gathering | yes | yes | - | 4 | 1 mothership, 3 big ship (enemy), 5 fighter (friend), 6 fighter (enemy) | - | **crafted** |
| M/11 | Trouble Brewing | yes | yes | - | - | 1 mothership, 12 fighter (enemy), 2 big ship (enemy), 5 fighter (friend) | - | **crafted** |
| M/12 | Trial and Error | - | - | - | - | 25 fighter (enemy), 7 fighter (friend) | - | **crafted** |
| M/13 | Surrounded | yes | yes | - | 3 | 1 mothership, 4 big ship (enemy), 7 fighter (enemy) | - | **crafted** |
| M/14 | Taken Over | yes | yes | - | 3 | 1 mothership, 6 fighter (enemy) | - | **crafted** |
| M/15 | Bomber Training | - | yes | - | 4 | 1 mothership, 2 fighter (friend), 5 fighter (enemy) | - | **crafted** |
| H/1 | Enemy Fleet | yes | yes | - | 2 | 1 mothership, 4 fighter (enemy) | - | **crafted** |
| H/2 | Capital Investment | yes | yes | - | 1 | 1 mothership, 1 big ship (enemy), 11 satellite (enemy), 3 fighter (friend), 9 fighter (enemy) | - | **crafted** |
| H/3 | Nerve Gas | - | - | 225 | - | 28 satellite (enemy), 3 fighter (friend) | - | **crafted** |
| H/4 | Follow the Leader | yes | yes | - | 2 | 1 mothership, 5 fighter (enemy) | - | **crafted** |
| H/5 | Enemy Hangars | - | - | - | 3 | 1 mothership, 10 fighter (enemy), 2 fighter (friend) | - | **crafted** |
| H/6 | Broadcast Towers | yes | yes | - | - | 1 mothership, 14 fighter (enemy), 8 satellite (enemy) | - | **crafted** |
| H/7 | Conglomeration | yes | yes | - | 3 | 1 mothership, 6 satellite (enemy), 2 big ship (enemy), 4 fighter (friend) | - | **crafted** |
| H/8 | Lab Attack | - | - | - | 3 | 1 mothership, 3 big ship (friend), 5 fighter (friend), 18 fighter (enemy) | - | **crafted** |
| H/9 | Rigged | yes | yes | - | 4 | 1 mothership, 8 fighter (enemy) | - | **crafted** |
| H/10 | Military Central | - | - | - | - | 4 fighter (friend), 8 fighter (enemy), 9 big ship (enemy), 9 satellite (enemy) | - | **crafted** |
| H/11 | Potential Hazard | yes | yes | - | 2 | 1 mothership, 3 big ship (enemy), 11 satellite (enemy) | - | **crafted** |
| H/12 | Cloak and Dagger | yes | yes | - | - | 6 big ship (enemy), 4 mothership, 7 fighter (friend), 15 fighter (enemy) | - | **crafted** |
| H/13 | Super Fighters | - | - | - | 6 | 4 fighter (enemy) | - | **crafted** |
| H/14 | Enemy Cruiser Fleet | - | - | - | 1 | 6 satellite (enemy), 8 big ship (enemy), 7 fighter (friend), 10 fighter (enemy) | - | **crafted** |
| H/15 | Darkworld Meeting | yes | yes | - | 1 | 2 big ship (enemy), 2 fighter (enemy), 1 mothership | - | **crafted** |
| D/1 | MARGE WAS HERE | - | yes | 240 | - | 1 big ship (enemy), 3 big ship (friend), 10 fighter (enemy), 6 fighter (friend) | - | flies with what is built, not crafted |
| D/2 | ACADEMY2 DEMO | - | yes | 240 | - | 1 big ship (enemy), 1 big ship (friend), 10 fighter (enemy), 6 fighter (friend) | - | flies with what is built, not crafted |
<!-- needs:end -->
