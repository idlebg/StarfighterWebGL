# How exact it is

[Workshop](../README.md) · [The sounds](../sounds/README.md) · **How exact it is** · [Ships and buildings](../models/README.md) · [The picture](../picture/README.md)

The picture, the sounds and the menus of this remake are new. The rules are not. How fast the ship turns, how deep a laser digs, when a missile hits, what the enemy does next: all of that is taken from the source code of
the 1995 game, number by number, and checked against it frame by frame.

![A flight path over islands, drawn twice: a wide grey line from the compiled code of 1995 and a thin orange line from the game in the browser, exactly on top of it. At the right the height of both and a chart of 46,000 numbers, none of which differ](flight.png)

This page shows how that was done and how you can check it yourself. No knowledge of the old game is needed.

**On this page:** [The way from 1995 into the browser](#the-way-from-1995-into-the-browser) · [One function, three times](#one-function-three-times) · [Why nearly right is wrong](#why-nearly-right-is-wrong) · [What is compared](#what-is-compared) · [What is not compared, and what differs on purpose](#what-is-not-compared-and-what-differs-on-purpose) · [Finds from the old code](#finds-from-the-old-code) · [Run it yourself](#run-it-yourself)

## The way from 1995 into the browser

Star Fighter came out in 1995 for the 3DO console. In 2024 its source code was released: C and ARM assembly, the missions and maps, and, in the first commit, also the files the compiler had made from it back then.

![A drawing of the way: the source code is read into seven reference programs in Python, which write recorded runs. The compiled code runs in a small ARM computer. Reference and compiled code are compared over 708,744 frames, recorded runs and the game over 710,529 frames](way.png)

1. **Read.** Each part of the rules is written once more as a small Python program, straight from the old source and without a look at our game. These [reference programs](../../tools) end in `_sim.py`.
2. **Ask the old code.** Reading can go wrong. So [`arm_referee.py`](../../tools/arm_referee.py) links the compiled files of 1995 and runs them in a small ARM interpreter, with the same missions, maps and keys, next to the reference
   program. After every frame it compares all of it: each field of every ship, each shot, the land, the score and both numbers of the random generator. It has found mistakes that reading the C had not shown.
3. **Record.** The reference programs write down whole flights: what was pressed, and what every frame came to. These files lie in [`tests/fixtures`](../../tests/fixtures).
4. **Fly the same in the game.** The tests give our [JavaScript](../../demo/js) the recorded keys and compare every frame. One different number, and the test fails and says where.

The tests are tested as well: in [`space_test.js`](../../tests/space_test.js) one flight gets a wrong number on purpose in frame 200, and the test has to find it in frame 200.

## One function, three times

Every hit, every shot of an enemy and every crystal hangs on one small function: the random number generator. It is seven instructions long. This is the original, from `SF_ARMUtils.s` (the remarks are mine):

```
arm_random
    adr   r2, arm_randomseed1
    ldmia r2, {r0, r1}            ; two numbers, both start at 1023
    eor   r0, r0, r1, ror r1      ; the second, turned by itself, goes into the first
    add   r1, r1, r0
    stmia r2, {r0, r1}            ; kept for the next call
    eor   r0, r0, r1              ; the answer
    movs  pc, r14
```

In Python, from [`dent_sim.py`](../../tools/dent_sim.py):

```python
def next(self):
    s1, s2 = self.s1, self.s2
    n = s2 & 31
    rot = (((s2 >> n) | (s2 << (32 - n))) & M32) if n else s2
    s1 = (s1 ^ rot) & M32
    s2 = (s2 + s1) & M32
    self.s1, self.s2 = s1, s2
    self.draws += 1
    return s1 ^ s2
```

And in the game, from [`sf_core.js`](../../demo/js/sf_core.js):

```js
next() {                                                // arm_random -> uint32
  const r0 = (this.s1 ^ ror32(this.s2, this.s2)) >>> 0;
  const r1 = (this.s2 + r0) >>> 0;
  this.s1 = r0; this.s2 = r1;
  return (r0 ^ r1) >>> 0;
}
```

Nothing in it is random: the same start gives the same numbers for ever. That is what makes a comparison possible, and hard. If one side asks for a number once too often, or two things ask in another order, every number after it is a
different one, and so is the whole flight. For the same reason our picture and our sound never ask this generator; they have dice of their own.

## Why nearly right is wrong

Here is the line that decides how well the ship turns, in the C of 1995 (`Ship_Control.c`):

```c
// Speed based control rate - the faster you go the slower the rate of control
temp_long = 1024 - ((ship->speed)>>2) ;
if (temp_long < 320) temp_long = 320 ;
```

and in the game ([`sf_player.js`](../../demo/js/sf_player.js)). `agile` is an option of MODERN; with it off, the old line is left:

```js
let t = agile ? (1024 - (this.speed >> 3)) : (1024 - (this.speed >> 2));
const minTurn = agile ? 608 : 320;
if (t < minTurn) t = minTurn;
```

What happens if somebody writes 1025 there? One part in a thousand, nobody would feel it. The same flight, the same keys:

![The same flight twice, once with 1025 instead of 1024. Both paths stay together for some seconds; then one ship hits the sea, the other misses it, and they end in different places, one up to 124 cells away from the other. 31,345 of 46,000 numbers differ](butterfly.png)

For three seconds both ships are in the same place. After 23 seconds they are still less than four cells apart, and that decides it: one ship hits the water, the other one misses it by less than a cell. From there on they are two
different flights, with other hills, other shots and other damage. This is why the tests ask for equal and not for close, and why "0 of 46,000" in the first picture says something.

Both pictures are made from a real recording by [`exact_flights.js`](../../tools/exact_flights.js) and [`exact_figures.py`](../../tools/exact_figures.py). The 23 numbers of a frame are the place, where the nose points, the
course, the speed, the stick, damage and shields, and the two numbers of the random generator ("dice").

## What is compared

A frame is one step of the game's clock, 25 of them make a second. "Equal" means every compared number of every frame. The table is counted from the recordings by a script.

<!-- made: exact-table -->
| What | Reference | Our game against it | The compiled code of 1995 against it |
|---|---|---|---|
| Crystals: 21 recipes, the rack | [`rack_sim.py`](../../tools/rack_sim.py) | 10,000 rows of crystals | in part, inside the runs below |
| Digging, slopes that slide | [`dent_sim.py`](../../tools/dent_sim.py) | 32,000 shots into 3 maps | inside the runs below |
| Buildings: damage, chains, debris | [`destr_sim.py`](../../tools/destr_sim.py) | 13 scenes, 2,766 frames | inside the runs below |
| Weapons, ground guns, prizes, lives | [`combat_sim.py`](../../tools/combat_sim.py) | 9 scenes, 6,764 frames; 454 single cases | inside the runs below |
| The player's flight | [`flight_sim.py`](../../tools/flight_sim.py) | 300 flights, 600,000 frames | 300 flights, 600,000 frames |
| Fighters, wingmen, cruisers, satellites, tanks | [`fighter_sim.py`](../../tools/fighter_sim.py) | 23 scenes, 15,106 frames | 23 scenes, 15,106 frames |
| The battle on the title screen (D/2) | [`fighter_sim.py`](../../tools/fighter_sim.py) | 3 battles, 23,235 frames | 3 battles, 23,235 frames |
| The battle in space (D/1) | [`space_sim.py`](../../tools/space_sim.py) | 2 battles, 15,490 frames | 3 battles, 23,235 frames |
| 28 missions, with everything in them | [`space_sim.py`](../../tools/space_sim.py) | 57 flights, 47,168 frames | 57 flights, 47,168 frames |
| **Together** | | **710,529 frames**, besides the shots and the crystals | **386 runs, 708,744 frames** |
<!-- /made -->

- The compiled code is compared in everything: all 54 fields of every ship, every shot, the land, the buildings, the counters of the mission, the random numbers.
- The game is compared in the same things. Only the 300 flights of the player are checked in 26 numbers a frame, and in the whole map at the end. The two numbers of the random generator are among them, so nothing can go another way
  without being seen.
- The 28 missions include all eleven that are flown in space. Each of these is flown to its end twice, once won and once lost.

## What is not compared, and what differs on purpose

**Not compared**

- **The console.** The compiled code runs in an interpreter that knows nothing of the 3DO's screen, sound chip or menus. Nobody has laid the game next to a real 3DO yet.
- **What one sees and hears.** Pictures, models, sounds, menus and texts are new, there is nothing to compare.
- **CLASSIC and MODERN.** These two ways to play change the rules on purpose, each change is an option of its own. The tests make sure that every option that is off changes nothing. For options that are on there is no reference; they
  are measured instead ([`gameplay_metrics.js`](../../tools/gameplay_metrics.js), [`combat_metrics.js`](../../tools/combat_metrics.js), [`tunnel.js`](../../tools/tunnel.js)).

**Different, also in the mode ORIGINAL 1995**

- **The clock.** The 3DO game waited for at least three pictures of the television between two frames, four in space, so it ran at 20 frames a second at most, and slower when a lot was going on. Ours takes 25 a second, always. The rules
  are equal frame by frame; how long a frame lasts is our choice.
- **A place in the list.** When a ship is destroyed and a new one takes its place in the list, a missile of 1995 turns to the newcomer, because it only remembers the place. Ours flies on to where its target died. The tests fly the
  missions the old way, by a switch; the page plays them the new way. The battle D/2, which the game plays by itself, goes the old way in the page too, until you join in.
- **The nose.** One oddity of the original is in the simulation but switched off in the page: the nose that drops for a frame (see the finds).
- **Armour.** The option ARMOUR OF OBJECTS starts at WEAK in every mode. For the balance of 1995 set it to ORIGINAL, and switch god mode off in free roam.

**Decided by hand.** In two places the original reads memory that it never wrote: how long one kind of smoke lives, and how hard the first piece of a broken ship is pushed. There is no right answer to be found in the code, so both sides of the
comparison use the same fixed values. They are named at the top of [`arm_referee.py`](../../tools/arm_referee.py).

## Finds from the old code

Whoever reads a program line by line and then has it proven finds things. All 63 oddities, with file and line, are in [docs/07](../../docs/07-quirks-and-dead-code.md). The simulation keeps them all, unless an option says otherwise.
These are the ones I like best.

**One parachute in four is a megaship.** Now and then a supply parachute comes down with one of eighteen prizes, by the dice. But the dice build their number bit by bit from the top and drop every bit that would be too much, and for
"0 to 17" half of all throws end on the last two.

![One bar for all parachutes: sixteen prizes with one part in 32 each, and two, twenty crystals and the megaship, with a quarter each](dice.png)

**The land that nobody sees.** To know how high the ground is between four points, the original adds the twist of the cell twice (`find_height`). On untouched land that hardly matters: fewer than one place in a hundred is off by more
than a quarter of a cell. But in a trench dug at a slant there stand ridges up to two cells high that the rules do not feel. One flies through them, and shots do too. CLASSIC and MODERN use the land one sees (option GROUND AS YOU SEE IT).

![A cut along the bottom of a trench: blue ridges up to two cells high are the land one sees, an orange line close to the floor is the land the rules of 1995 feel](ground.png)

**One wrong letter.** This is how a satellite measures how far away you are:

```c
x_pos = satellite->x_pos - target->x_pos ;
if ( x_pos < 0 ) x_pos = -x_pos ;

y_pos = satellite->y_pos - target->y_pos ;
if ( y_pos < 0 ) x_pos = -y_pos ;
```

The last line should say `y_pos = -y_pos`. So on one side of the satellite its range of 32 cells does not hold, and it shoots at somebody far away.

**The burst that never came.** "Slight chance of short burst of mega steering", says a remark in the enemy pilots' code, above `if ( arm_random()&3 == 0 )`. In C, `==` goes before `&`, so this asks for `arm_random() & 0`, which is
never true. No enemy ever had that burst. The compiler had noticed: it threw the call away, so no random number is drawn there either. Only the compiled code could tell.

**The three nearest are the last three.** Multi-missiles and mines look for the three nearest enemies. The function compares distances with a list that it never fills in, so everybody seems nearer than nobody, and the last three in
the list win.

**Three for the price of four.** After a recipe of four crystals the first of them stays in the rack. Fly the same recipe again and three more are enough. (Option USE ALL FOUR CRYSTALS.)

**The nose that reads past the end.** A hit shakes the ship. In level flight that can push the angle of the nose just below zero, and the game then reads up to four numbers in front of its cosine table. What lies there is the end of
the list of explosions: 0, 2, 0, 0. So for one frame the ship believes in a cosine of zero and drops its nose towards the ground, by 42 degrees in the middle case. It happened 258 times in the 600,000 frames of the recorded flights.

**A colour made of an address.** In the two battles that the game plays by itself, the fighters have laser level 255. For that value the code takes three bits out of the ship's address in the memory of the console. Which colour a
fighter shoots, and how hard, depends on where it happens to be stored.

**The same battle for ever.** The battle behind the title screen starts with the dice at 1023, 1023, and nobody steers. So all its 7,745 frames were the same in every living room.

**Hangars that lose their own fighters.** Some decks at sea level launch their fighters two cells under water. When the climb is over they are still inside the deck, ram it and explode: 251 of 253 launches ended so in a count over six
maps. The points go to you. MODERN lets them get away.

**Next door, 128 cells away.** The world is 256 cells round, so nobody can be farther away than 128. For exactly 128 cells the usual "if it is negative, turn it round" has no positive answer in 32 bits, the distance stays negative, and
that is less than any limit. Mission H/7 begins with a cruiser and one of your wingmen placed like this: it takes him for a target at once.

**A truck you can dock at.** The cab of a truck is marked as a docking bay. Fly into a friendly one and the game begins to dock, and notices a frame later that this is no mothership.

**Built and never used.** There is a function that raises the ground instead of digging, complete, with no call to it (option LASERS RAISE THE GROUND). And there is a jackpot for destroying four certain objects in the right order: four
parachutes and a fountain of crystals. Three of the four objects never report that they fell, so nobody can have won it (option THE LOST JACKPOT).

## Run it yourself

The comparison of the game with the recordings needs only Node 22 or newer:

```
node tests/flight_oracle_test.js      # 300 flights, 600,000 frames, a few seconds
node tests/fighter_test.js            # enemy fighters, wingmen, cruisers
node tests/space_test.js              # 28 missions and the battle in space
node tests/run_all.js                 # every test there is
```

For the reference programs and the code of 1995 you also need Python 3, git and the original's release beside the game. It is not part of this repository:

```
git clone https://github.com/trapexit/3do-star-fighter source/3do-star-fighter
python tools/mkfinal.py source/3do-star-fighter source/final_code

python tools/flight_sim.py                                 # a reference program tests itself
python tools/arm_referee.py flights ACADEMY2_TRNING:98     # the flight of the pictures, flown by the code of 1995: 3 seconds
python tools/arm_referee.py                                # all 386 runs, some minutes
python tools/exact_figures.py                              # the pictures and the table of this page (needs numpy, matplotlib, Pillow)
```

Clone it with its whole history, without `--depth`: the compiled files are only in the first commit. The second command puts the two updates of October 1995 over the first version, so that `source/final_code` is the code as it shipped.

If you change a rule and a test fails, let both sides print the same frames; the first word that differs is the place to look:

```
python tools/flight_sim.py --trace ACADEMY2_TRNING:98 40 42
FLIGHT_TRACE=ACADEMY2_TRNING:98:40:42 node tests/flight_oracle_test.js
```

**Where to read on:** [which file of the original does what](../../docs/06-source-map.md) · [world and maps](../../docs/01-world-and-maps.md) · [digging](../../docs/02-terrain-deformation.md) ·
[flight, weapons, damage](../../docs/05-flight-weapons-damage.md) · [missions, ships, docking](../../docs/08-missions-ships-docking.md) · [what must never break, and the test for it](../../docs/dev/CONTRACTS.md)

Starfighter WebGL is a remake and a fan project. The lines of the original shown here are short quotes from its released source, [github.com/trapexit/3do-star-fighter](https://github.com/trapexit/3do-star-fighter).

---

[Workshop](../README.md) · [The sounds](../sounds/README.md) · **How exact it is** · [Ships and buildings](../models/README.md) · [The picture](../picture/README.md)
