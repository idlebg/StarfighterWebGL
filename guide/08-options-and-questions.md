# Options, questions and answers

<!-- made: way -->
[← Free roam, your ship, photos](07-free-roam-ship-photos.md) · [Contents](README.md) · [Phones and tablets →](09-phones-and-tablets.md)
<!-- /made -->

## The options

**OPTIONS** is on the main menu, in every briefing and in the pause menu, and <kbd>H</kbd> opens it in flight. Everything works at once, and everything has a sentence beside it that explains it. You cannot break anything: **RESET THIS PAGE** and **RESET ALL** bring the settings back, and your ship and your missions stay.

![The page GRAPHICS of the options: QUALITY, COLOUR GRADE, BLOOM, SHADOWS and the others, with an explanation at the right](pictures/08-graphics.jpg)

| Page | What is worth knowing there |
|---|---|
| **GAME** | GAMEPLAY FEEL: MODERN, CLASSIC, ORIGINAL 1995. GOD MODE, one switch each for free roam, missions and battles. ARMOUR OF OBJECTS: how many hits a building takes. It begins with a third of 1995 |
| **GRAPHICS** | QUALITY. FEWER FLASHES, if explosions are too bright for you. FULL SCREEN. FRAME RATE COUNTER. CLIPS |
| **COCKPIT** | the five looks, CALM HORIZON, the colours of friend and enemy |
| **SOUND** | six volumes. SOUND SET: STUDIO is the full set, SYNTH a small synthesizer |
| **CONTROLS** | MOUSE SPEED, STEERING SOFTNESS, all keys |
| **ADVANCED** | every small difference from 1995 as a switch of its own |

## It is not smooth

The game starts on **LOW**, its fastest level, on every device. While the menu stands, it measures yours and names the level that should run smoothly: on the first screen, on the main menu if you went on before it had finished, and in the options beside QUALITY. It does not change the level by itself, unless the graphics card stops or refuses it.

<kbd>O</kbd> steps through LOW, HIGH and ULTRA while you fly. The flight waits until the new picture is ready.

| | |
|---|---|
| ![A lake, a hangar and hills on LOW: rock with layers, the same ship, simpler buildings](pictures/08-low.jpg)<br>**LOW**, how the game begins | ![The same moment on HIGH: finer rock near by, all details on ship and hangar, plants and grass](pictures/08-high.jpg)<br>**HIGH** |

![The same moment on ULTRA: the far mountains have ravines and spurs, smoke rises from a fire in the woods, finer plants and softer shade](pictures/08-ultra.jpg)

**ULTRA** has no limit. It is for a very strong graphics card: a picture costs ten to fourteen times as much as on HIGH, and it needs 3.4 GB of the card's memory.

Before you give up on a quality:

1. **Is the right graphics card at work?** Many laptops have two. In the settings of Windows, under *System, Display, Graphics*, you can give your browser the strong one.
2. **Is hardware acceleration on?** In Chrome and Edge it is in the settings, under *System*. Without it the game is very slow or does not start.
3. **Close other tabs** with videos or games.
4. **Make the window smaller.** Fewer pixels, less work.
5. **CLIPS** off, if you do not need it.

If a flight is too much for your device, LOW and HIGH give way in small steps by themselves: first what you see least, like the plants far away, then some sharpness, and at the very end the game draws only every second picture. When there is room again, it takes them back. ULTRA gives nothing away. The number of pictures a second stands at the upper right; 60 is smooth.

I have measured this version on two graphics cards. On a GeForce GTX 1070, LOW and HIGH are smooth, and ULTRA draws 9 to 15 pictures a second. On the small graphics chip of an office computer, with the page slowed down to stand for an old desktop, LOW draws 40 to 50 pictures a second in a window of 1920 × 1080 points. How it runs on your device, I do not know. If you do, [tell me](https://github.com/idlebg/StarfighterWebGL/issues).

## Questions and answers

**The mouse is gone.**
It belongs to the game while you fly. <kbd>Esc</kbd> gives it back.

**The mouse is there, but the ship does not follow.**
Click into the middle of the picture.

**How do I get out of the cockpit?**
<kbd>C</kbd>. The same key takes you in.

**Why can nothing hurt me?**
God mode is on. In free roam it is on from the start, so that you can look around in peace, and GOD stands at the upper left then. <kbd>F4</kbd> switches it. In missions it is off, unless you have switched it on.

**I hear nothing.**
A browser plays no sound before you have clicked or pressed a key. Then look at <kbd>V</kbd> (sound on and off), at the volumes on the page **SOUND**, and at the tab of the browser: a right click on it can mute it. If your browser cannot play the sounds of STUDIO, the game takes SYNTH by itself.

**The ship turns by itself, or keeps turning.**
In CLASSIC a leaning ship turns: let go, and it comes back. In ORIGINAL 1995 you have to level it yourself. MODERN does it for you.

**<kbd>W</kbd> goes down!**
Yes, like the stick of an aircraft. <kbd>I</kbd> turns it round, or **PITCH** on the page **CONTROLS**.

**What is a cell?**
The measure of this world. The whole map is 256 cells wide, and one field of the map is 32.

**Why did my picture stop for a moment when a cruiser exploded?**
You are meant to see it. A LOOK AT BIG EXPLOSIONS on the page **ADVANCED** switches it off.

**What is kept, and where?**
Your progress, your ship, your career, your settings, keys and battles stay in the browser on your computer. The game sends none of it anywhere, and there is no account. When you clear the browser's data for the page, they are gone. A private window forgets them when you close it. The addresses do not know of each other: what you win on idlebg.com is not there in the file on your disk. **SAVE / LOAD** carries it over; the page [Free roam, your ship, photos](07-free-roam-ship-photos.md) tells how.

**Can I play without the internet?**
Yes. Download [StarfighterWebGL.html](../StarfighterWebGL.html), the whole game in one file, and open it with a double click. It needs nothing else.

**On a phone or a tablet?**
Yes, with your fingers: a stick under the left thumb, a lever for the speed, a few buttons. [Phones and tablets](09-phones-and-tablets.md) has all of it. I have flown it on one phone; a tablet in the hand and an iPhone: not tried yet.

**Why does it start on LOW?**
So that the first picture comes quickly on every device, a phone as well as a large computer. LOW is not the plain picture it once was: it has the same rock and ice as HIGH, and clouds with form. If your device can do more, the game says so, and one press takes the better picture.

**Which browsers?**
Chrome and Edge on Windows are the ones I have tried, and the browser of one phone. Firefox, Safari, Mac and Linux: not tried yet. The browser must be able to draw with WebGL 2; all new ones can.

**THE GAME CANNOT START.**
The browser cannot draw 3D pictures here. Switch on hardware acceleration (see above), install a newer driver for your graphics card, or try another browser.

**THE GRAPHICS CARD HAS STOPPED.**
It was too much for the card, or its driver was changed just then. The game starts again by itself, one quality lower if need be.

**Is this the game from 1995?**
No. It is a remake, written anew for the browser. The rules, the maps and the mission data come from the original's source code, which was released in 2024. All pictures, models, sounds and briefings are new. It is a fan project without profit and has no connection with the makers or owners of Star Fighter.

## Something is broken

Please [report it](https://github.com/idlebg/StarfighterWebGL/issues). Three things help me find it:

* the **version**: **HELP**, page **ABOUT**, or the first line of the panel that <kbd>F3</kbd> opens;
* where you were: which mission or map, and MODERN, CLASSIC or ORIGINAL 1995;
* your browser and your graphics card. A picture (<kbd>J</kbd>) says more than a paragraph.

![HELP, page ABOUT: the version number, what is made by us, what comes from the old game, the links](pictures/08-about.jpg)

<!-- made: way -->
[← Free roam, your ship, photos](07-free-roam-ship-photos.md) · [Contents](README.md) · [Phones and tablets →](09-phones-and-tablets.md)
<!-- /made -->
