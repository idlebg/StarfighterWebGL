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
