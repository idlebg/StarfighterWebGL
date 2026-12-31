// sf_options.js — every setting of the page with its text (T-046): what the OPTIONS pages show, what a new visitor starts with
// and what is kept in the browser. Data and small helpers only: no DOM, nothing here touches the simulation. sf_main.js applies
// the values (applyOptions), sf_menu_options.js draws the pages. A setting without a text does not exist (tests/page_test.js).
//
// A row: { id, name, values: [[value, label], ...] or range: [from, to, step], text, was, preset? }
//   text  what it does, one to three plain sentences        was  what the 3DO game did, where it differs
//   act   a button instead of a value        live  a value that is not saved (full screen, the sound set)
//   fingers  true: only there while somebody flies with fingers (sf_touch.js), false: only while nobody does. Of a page: its text for them
//   touch    [name, text] for them, where the mouse has another
// {action} in a text is the key of that action today (SF.keyText).
(function (root) {
  'use strict';
  const SF = root.SF;
  const ONOFF = [[true, 'ON'], [false, 'OFF']];

  // what a new visitor gets: MODERN, the recommended card of the first screen. The simulation's own defaults stay the
  // original's (sf_core.js, SF.GAMEPLAY_PRESETS.original)
  SF.OPTION_VERSION = 2;                               // 2: three ways to play, the smooth steering, the frame rate on (T-050 to T-055)
  SF.OPTION_DEFAULTS = Object.assign({
    gameplay: 'modern', god: true, godMission: false, godBattle: false, armour: 'weak', fighters: true, size: 'original', battleCam: 'calm', battleMarks: false,
    grade: 'classic', bloom: true, shadows: true, minimap: true, fps: true, clips: false,
    cockpit: 'glass', view: 'chase', calmHorizon: true, lines: 50, sides: false, calmFx: false, rumble: true,
    sound: true, volAll: 100, volEffects: 100, volWarnings: 100, volEngine: 100, volAmbience: 100, volMenu: 100,
    sens: 1, steerSoft: 50, invert: false, touch: 'stick',
    // the switches that belong to no preset; those of the presets follow (page ADVANCED)
    fixBug: false, jackpot: false, terraform: false, showMe: false, undermine: false,
  }, SF.GAMEPLAY_PRESETS.modern);

  const PAGES = SF.OPTION_PAGES = [
    { id: 'game', name: 'GAME', text: 'How the game plays: its feel, god mode, how strong things are.', rows: [
      { id: 'gameplay', name: 'GAMEPLAY FEEL', values: [['modern', 'MODERN'], ['classic', 'CLASSIC'], ['original', 'ORIGINAL 1995']], text: 'MODERN is easy to fly, forgives more and shows more help on the screen. CLASSIC is the game of 1995 with calmer steering, and your ship grows. ORIGINAL 1995 is the 3DO game with all its habits. The single switches are on the ADVANCED page. Your own mix of them is called CUSTOM.', was: 'ORIGINAL 1995 is the 3DO game, step by step.' },
      { id: 'god', name: 'GOD MODE IN FREE ROAM', values: ONOFF, text: 'You take no damage, so you can look around in peace. {god} switches it while you fly.', was: 'You could always be hit.' },
      { id: 'godMission', name: 'GOD MODE IN MISSIONS', values: ONOFF, text: 'You take no damage in missions. The briefing has the same switch, and {god} switches it while you fly.', was: 'You could always be hit.' },
      { id: 'godBattle', name: 'GOD MODE IN BATTLES', values: ONOFF, text: 'You take no damage when you join a battle. The BATTLE page has the same switch.', was: 'You could only watch a battle, not join it.' },
      { id: 'armour', name: 'ARMOUR OF OBJECTS', values: [['original', 'ORIGINAL'], ['weak', 'WEAK (1/3)'], ['veryweak', 'VERY WEAK (1/6)']], text: 'How many hits buildings, trees and guns on the ground can take. WEAK is a third of the original, VERY WEAK a sixth.', was: 'ORIGINAL. With god mode off this is the balance of 1995.' },
      { id: 'fighters', name: 'ENEMY FIGHTERS IN FREE ROAM', values: ONOFF, text: 'Fighters take off from the hangars of the map and attack you. An empty hangar gets a new fighter after a while. In space there are no hangars: patrols come from far away. Missions have their own fighters.', was: 'There was no free roam, only missions.' },
      { id: 'size', name: 'SHIP SIZE', values: [['original', 'ORIGINAL'], ['small', 'SMALL']], text: 'How big your ship is drawn. SMALL shows more of the world. It flies the same.', was: 'ORIGINAL.' },
      { id: 'battleCam', name: 'BATTLE CAMERA', values: [['calm', 'CALM'], ['original', 'AS IN 1995']], text: 'For the battles you watch. CALM stays with a ship for a while and moves softly to the next one.', was: 'AS IN 1995 cuts to another ship about 18 times a minute.' },
      { id: 'battleMarks', name: 'MARKS IN BATTLES', values: ONOFF, text: 'Brackets with name, distance and shields around the ships of a battle you watch. OBSERVER always has them. {battleMarks} switches them while you watch.' },
      { id: 'wipe', name: 'CLEAR MISSION PROGRESS', act: true, text: 'Forgets which missions you have finished, and your scores. This cannot be undone.' },
    ] },
    { id: 'graphics', name: 'GRAPHICS', text: 'How it looks, and how much work the computer has.', rows: [
      { id: 'quality', name: 'QUALITY', live: true, def: 'low', values: [['low', 'LOW'], ['high', 'HIGH'], ['ultra', 'ULTRA']], text: 'The game starts on LOW, the fastest. HIGH shows much more, ULTRA is for a strong graphics card. {quality} changes it while you fly.' },
      { id: 'grade', name: 'COLOUR GRADE', values: [['classic', 'CLASSIC'], ['natural', 'NATURAL'], ['cinematic', 'CINEMATIC']], text: 'The mood of the colours. CLASSIC is warm, NATURAL is calm, CINEMATIC is strong like in a film.' },
      { id: 'bloom', name: 'BLOOM', values: ONOFF, text: 'Bright lights, flames and explosions glow.' },
      { id: 'shadows', name: 'SHADOWS', values: ONOFF, text: 'Hills, buildings and ships throw shadows. OFF is faster.' },
      { id: 'calmFx', name: 'FEWER FLASHES', values: ONOFF, text: 'Explosions and lasers flash less, and the picture shakes less.' },
      { id: 'minimap', name: 'MINIMAP', values: ONOFF, text: 'The small round map in the corner. The big map is always there: {map}.', was: 'There was only the big map.' },
      { id: 'fullscreen', name: 'FULL SCREEN', live: true, def: false, values: ONOFF, text: 'The game fills the whole screen. Esc leaves it. In some browsers Ctrl brakes too while it is on.' },
      { id: 'fps', name: 'FRAME RATE COUNTER', values: ONOFF, text: 'Shows how many pictures a second your computer draws. 60 or more is smooth.' },
      { id: 'clips', name: 'CLIPS', values: [[false, 'OFF'], ['hud', 'ON'], ['clean', 'ON, NO DISPLAY']], text: 'Keeps the last 15 to 30 seconds of your flight as a film with sound. {clip} saves it as a file, and so do the pause menu and the end of a mission. Nothing leaves your computer. It costs a little speed.' },
    ] },
    { id: 'cockpit', name: 'COCKPIT', text: 'How it looks when you fly from inside the ship. {camera} goes in and out, {cockpitLook} changes the look while you fly.', rows: [
      { id: 'cockpit', name: 'LOOK', values: [['glass', 'GLASS DASHBOARD'], ['clean', 'CLEAN VISOR'], ['tactical', 'TACTICAL'], ['slim', 'SLIM VISOR'], ['cabin', 'OLD CABIN']], text: 'What you see around the view from inside. {cockpitLook} steps through them while you fly.', was: 'The view from inside showed no cockpit at all. OLD CABIN is the first one we built.' },
      { id: 'view', name: 'A FLIGHT STARTS', values: [['chase', 'FROM BEHIND'], ['cockpit', 'IN THE COCKPIT']], text: 'Where you sit when a flight begins. The game remembers it when you change the view with {camera} while you fly.', was: 'It started from behind.' },
      { id: 'calmHorizon', name: 'CALM HORIZON', values: ONOFF, text: 'From inside, the picture leans only half as much as the ship, and shakes less. That is easier on the eyes. The ship flies the same.', was: 'The picture leaned as much as the ship.' },
      { id: 'lines', name: 'LINES IN THE MIDDLE', range: [20, 100, 10], text: 'How strong the thin lines in the middle are drawn: the ring, the ladder, the marks of your nose and your aim. Warnings, your target and the way into the bay always stay strong.' },
      { id: 'sides', name: 'FRIEND AND ENEMY', values: [[false, 'GREEN AND RED'], [true, 'BLUE AND ORANGE']], text: 'The colours of friends and enemies on the display. BLUE AND ORANGE is for eyes that mix up green and red. The forms say it too: a friend is round, an enemy is pointed.' },
    ] },
    { id: 'sound', name: 'SOUND', text: 'What you hear, and how loud.', rows: [
      { id: 'sound', name: 'SOUND', values: ONOFF, text: 'All sound on or off. {sound} does it while you fly.' },
      { id: 'soundSet', name: 'SOUND SET', live: true, def: 'studio', values: [['studio', 'STUDIO'], ['classic', 'SYNTH']], text: 'STUDIO is the full set, and you hear where things happen. SYNTH is made by a small synthesizer in the page: fewer and simpler sounds. A browser that cannot play STUDIO uses SYNTH by itself.', was: 'It had 14 recorded sounds. Both sets are new.' },
      { id: 'volAll', name: 'VOLUME: ALL', range: [0, 100, 10], text: 'How loud the game is as a whole.' },
      { id: 'volEffects', name: 'VOLUME: EFFECTS', range: [0, 100, 10], text: 'Weapons, hits, explosions and the ships around you. SYNTH only knows the volume of ALL.' },
      { id: 'volWarnings', name: 'VOLUME: WARNINGS', range: [0, 100, 10], text: 'Missile warnings, low shields, PULL UP. Better not too low. SYNTH only knows the volume of ALL.' },
      { id: 'volEngine', name: 'VOLUME: ENGINE', range: [0, 100, 10], text: 'The engine of your own ship and the wind. SYNTH only knows the volume of ALL.' },
      { id: 'volAmbience', name: 'VOLUME: SURROUNDINGS', range: [0, 100, 10], text: 'The sea, the wind and the planets around you. SYNTH only knows the volume of ALL.' },
      { id: 'volMenu', name: 'VOLUME: MENU', range: [0, 100, 10], text: 'The menu, messages and the sounds of crystals. SYNTH only knows the volume of ALL.' },
    ] },
    { id: 'controls', name: 'CONTROLS', text: 'All keys, the mouse, the gamepad and the pad of the 3DO. Choose a key to change it.', fingers: 'What the stick, the lever and the buttons on the glass do, and how the ship follows your thumb.', rows: [
      { id: 'touch', name: 'FINGER STEERING', fingers: true, values: [['stick', 'STICK'], ['drag', 'DRAG TO AIM']], text: 'STICK: it is there wherever your left thumb lands. Push it to a side and hold it, and the ship goes on turning. DRAG TO AIM: your finger slides the aim, as a mouse does. That is very exact, but a long turn takes several strokes.' },
      { id: 'sens', name: 'MOUSE SPEED', range: [0.3, 3, 0.1], text: 'How far the aim moves when you move the mouse.', touch: ['AIM SPEED', 'How far the aim goes when your finger slides. Counts with DRAG TO AIM.'] },
      { id: 'steerSoft', name: 'STEERING SOFTNESS', range: [0, 100, 10], text: 'How gently the ship follows your keys and your mouse. Less is quicker, more is calmer. Works with SMOOTH STEERING and SOFT MOUSE on the page ADVANCED.', was: 'There was no such setting.', touch: ['STEERING SOFTNESS', 'How gently the ship follows your thumb. Less is quicker, more is calmer. Works with SMOOTH STEERING on the page ADVANCED.'] },
      { id: 'rumble', name: 'GAMEPAD VIBRATION', fingers: false, values: ONOFF, text: 'A gamepad that can do it shakes a little when you fire, when you are hit and when something big explodes.', was: 'The pad of the 3DO could not do it.' },
      { id: 'invert', name: 'PITCH', values: [[false, 'NORMAL'], [true, 'TURNED ROUND']], text: 'NORMAL: up means nose down, like the stick of a real aircraft; with the mouse you simply point. TURNED ROUND swaps up and down. {invert} does it while you fly.', was: 'NORMAL.', touch: ['PITCH', 'NORMAL: the ship flies where your thumb points, up is up. TURNED ROUND swaps up and down, like the stick of a real aircraft.'] },
    ] },
    { id: 'advanced', name: 'ADVANCED', text: 'Every small difference from the 3DO game, one by one. CLASSIC and MODERN on the GAME page switch many of them on, ORIGINAL 1995 none.', rows: [
      { id: 'smoothSteer', preset: true, name: 'SMOOTH STEERING', values: ONOFF, text: 'Keys and gamepad steer evenly: a soft start, a limit to the lean, a calm way back to level. Hold a turn, and it gets tighter. Bank and rudder to the same side together ({rollLeft} and {rudderLeft}) roll the ship right over.', was: 'The stick jumped, the ship rolled over, and it kept leaning until you levelled it.' },
      { id: 'easyTurn', preset: true, name: 'BANK KEYS TURN THE SHIP', values: ONOFF, text: '{rollLeft} and {rollRight} turn the ship to that side. It leans by itself, never too far, and climbs or dives as before. {pitchDown} and {pitchUp} change only the climb. Needs SMOOTH STEERING.', was: 'You leaned the ship, and the lean turned it slowly.' },
      { id: 'softMouse', preset: true, name: 'SOFT MOUSE', values: ONOFF, text: 'Your aim moves at once, and the nose follows it softly. Keys and mouse work together.', was: 'There was no mouse flight.' },
      { id: 'longCrystals', preset: true, name: 'CRYSTALS LAST LONGER', values: ONOFF, text: 'Crystals stay three times as long and blink before they go. When there are very many, the oldest go first.', was: 'They were gone after 5 to 10 seconds.' },
      { id: 'easyCrystals', preset: true, name: 'CRYSTALS EASY TO CATCH', values: ONOFF, text: 'Crystals are bigger, you catch them from further away, and near your ship they come to you.', was: 'You had to hit them almost exactly.' },
      { id: 'crystalXp', preset: true, name: 'CRYSTALS BUILD YOUR SHIP', values: ONOFF, text: 'Every crystal also fills a bar for one part of the ship, by its colour. A full bar gives a level. The page SHIP shows them.', was: 'Only the recipes gave something. A crystal without a recipe was lost.' },
      { id: 'keepShip', preset: true, name: 'KEEP YOUR SHIP', values: ONOFF, text: 'You start with a simple ship and keep what you win, in missions, free roam and battles. With this off every flight starts with the ship of 1995.', was: 'Every new game started with the same ship.' },
      { id: 'sweptHits', preset: true, name: 'NO SHOT SLIPS THROUGH', values: ONOFF, text: 'The whole path of a shot counts, so it cannot pass through a thin building or a fast ship.', was: 'Only one point of the shot was checked, and some shots passed through.' },
      { id: 'seenHits', preset: true, name: 'SHOTS HIT WHAT YOU SEE', values: ONOFF, text: 'Your lasers get a small margin on guns, pipes and masts, and a satellite counts over its whole length. Works together with NO SHOT SLIPS THROUGH.', was: 'Of a satellite only the middle counted. Every second shot at a gun passed through its picture.' },
      { id: 'seenGround', preset: true, name: 'GROUND AS YOU SEE IT', values: ONOFF, text: 'Shots and ships touch the ground exactly where you see it. Every shot at a slope takes something off, so you can dig right through a mountain.', was: 'In steep, dug places the ground of the game was up to two cells away from the picture, and many shots at a wall changed nothing.' },
      { id: 'fittedHitbox', preset: true, name: 'EXACT SHAPE OF YOUR SHIP', values: ONOFF, text: 'You are hit only where your ship really is. Its nose and wing tips now touch buildings too.', was: 'For a shot your ship was a cube, five times taller than the ship. Only its middle touched buildings.' },
      { id: 'missileGuidance', preset: true, name: 'SMARTER MISSILES', values: ONOFF, text: 'Your missiles aim ahead of moving targets and at the middle of buildings. Multi missiles go for the three nearest enemies. Enemy missiles stay as they were.', was: 'Missiles flew to where the target was, and multi missiles took the last three ships of a list.' },
      { id: 'stickyLock', preset: true, name: 'STEADY TARGET LOCK', values: ONOFF, text: 'Your missiles lock on to the target you mean, and hold it while you turn. {cycleTarget} goes to the next one.', was: 'The lock took whatever was nearest to the middle, clouds and trees too.' },
      { id: 'playerDamageScale', preset: true, name: 'HALF DAMAGE', values: [[0.5, 'ON'], [1, 'OFF']], text: 'Lasers, missiles and collisions take half as much from your shields. Hitting the ground hurts as before.', was: 'Full damage: a missile took 30 of your first 64 shields.' },
      { id: 'weakShields', preset: true, name: 'GENTLE WITH WEAK SHIELDS', values: ONOFF, text: 'While your shields are below 64 points, lasers, missiles and collisions take less still. It ends as soon as your ship is stronger.', was: 'A hit took the same from every ship, strong or weak.' },
      { id: 'softRams', preset: true, name: 'SURVIVE A CRASH', values: ONOFF, text: 'Flying into a building or a ship costs at most half of your shields, and less of a strong ship, so the first crash does not kill you. A friend you touch lives too. Hitting the ground hurts as before.', was: 'Flying into a building at normal speed was the end of a new ship.' },
      { id: 'safeStart', preset: true, name: 'SAFE START', values: ONOFF, text: 'Nothing can hurt a new ship for the first three seconds, only the ground.', was: 'The next shot could hit you at once.' },
      { id: 'shieldRegenScale', preset: true, name: 'QUICKER SHIELDS', values: [[2, 'ON'], [1, 'OFF']], text: 'Your shields come back twice as fast, about 6 points a second.', was: 'About 3 points a second.' },
      { id: 'fixSurvivalBug', preset: true, name: 'FAIR LAST CHANCE', values: ONOFF, text: 'A deadly hit sometimes leaves you alive with a badly damaged ship. This makes that chance work as it was meant.', was: 'By mistake, touching a hill could take the chance away, and a wreck could be saved again and again.' },
      { id: 'seaTakeoff', preset: true, name: 'SAFE TAKE-OFF AT SEA LEVEL', values: ONOFF, text: 'Enemy fighters get away from hangar decks at sea level. More of them reach you.', was: 'They hit their own deck and exploded, and you got the score. 251 of 253 ended like that in our test.' },
      { id: 'fineControl', preset: true, name: 'FINE STEERING', values: ONOFF, text: 'Very small movements of the stick or the mouse count too.', was: 'The ship turned in small steps, and very small movements did nothing.' },
      { id: 'agileTurn', preset: true, name: 'QUICKER TURNS AT SPEED', values: ONOFF, text: 'A fast ship turns better, and every control bonus still helps. Speed and thrust stay the same.', was: 'At full speed the ship turned with only a third of its strength.' },
      { id: 'highGrip', preset: true, name: 'LESS SLIDING', values: ONOFF, text: 'The ship flies where its nose points.', was: 'In every turn the ship slid sideways for a moment.' },
      { id: 'softBounce', preset: true, name: 'QUICK RECOVERY FROM A HILL', values: ONOFF, text: 'After touching a hill you can steer again in less than a second. The damage stays the same.', was: 'Your steering could be weak for up to ten seconds.' },
      { id: 'autoLevel', preset: true, name: 'WINGS LEVEL THEMSELVES', values: ONOFF, text: 'Let go of the bank keys and the ship rolls back to level. The nose stays where you left it. SMOOTH STEERING does this by itself; this one counts when it is off.', was: 'The ship kept leaning until you levelled it.' },
      { id: 'predictiveMouse', preset: true, name: 'PRECISE MOUSE', values: ONOFF, text: 'The nose jumps to your aim and stops there. Counts only while SOFT MOUSE is off.', was: 'There was no mouse flight.' },
      { id: 'proStickPad', preset: true, name: 'SMOOTH STICK', values: ONOFF, text: 'Keys and gamepad move the stick evenly, and it returns to the middle cleanly. Counts only while SMOOTH STEERING is off.', was: 'The cross of the pad worked in jumps. Only the big flight stick was read like this.' },
      { id: 'hitDirection', preset: true, name: 'SHOW HITS', values: ONOFF, text: 'An arc points to the enemy that hit you. A mark shows when your own shot hits or destroys something. With the STUDIO sound you hear it too.', was: 'Nothing told you where a shot came from.' },
      { id: 'pullUpWarn', preset: true, name: 'PULL UP WARNING', values: ONOFF, text: 'Warns you before you fly into the ground, in space into a rock or a hull. Nothing steers for you.', was: 'No warning.' },
      { id: 'firingMarkers', preset: true, name: 'MARK ENEMIES THAT FIRE', values: ONOFF, text: 'Guns, missile sites and fighters are marked while they shoot at you.', was: 'No marks.' },
      { id: 'targetInfo', preset: true, name: 'TARGET DETAILS', values: ONOFF, text: 'Name, distance and armour of the locked target, and how many hits it still takes.', was: 'Only a frame around the target.' },
      { id: 'impactPipper', preset: true, name: 'SHOW WHERE SHOTS LAND', values: ONOFF, text: 'A mark where your laser will hit, and one for the mega bomb while it is selected.', was: 'No marks.' },
      { id: 'leadMark', preset: true, name: 'SHOW WHERE TO AIM', values: ONOFF, text: 'A small mark flies ahead of the enemy nearest to your nose. Put your nose on the mark and your lasers meet him.', was: 'You had to guess how far ahead to shoot.' },
      { id: 'softAim', preset: true, name: 'SHOTS BEND A LITTLE', values: ONOFF, text: 'A laser shot that would just miss an enemy bends a little towards him. You still have to aim. Enemy fighters aim better too, so do not fly straight on.', was: 'A shot flew straight on.' },
      { id: 'autoLaser', preset: true, name: 'BACK TO THE LASER', values: ONOFF, text: 'When you have fired your last missile, bomb or mine, the laser is in your hand again.', was: 'The empty weapon stayed selected and only clicked.' },
      { id: 'failHelp', preset: true, name: 'HELP AFTER FAILING', values: ONOFF, text: 'When you have failed a mission twice, the game offers to make it easier. You decide. A mission won with help counts and gets a small HELP mark, until you win it without. And every mission starts with at least three lives.', was: 'There was no help, only the next try.' },
      { id: 'dockHelp', preset: true, name: 'HELP WITH DOCKING', values: ONOFF, text: 'Frames of light lead you into the bay. The mothership flies straight on until you are in, your engine keeps pace with her, and at the end she draws you in. After a launch your ship climbs clear of her by itself.', was: 'You had to find the way in yourself, while she flew on along her route.' },
      { id: 'ownOrders', preset: true, name: 'MORE ORDERS TO WINGMEN', values: ONOFF, text: 'Four more orders: attack my target, protect me, protect the mothership, hold fire. The five of 1995 are always there.', was: 'Five orders, on a page of the pause menu.' },
      { id: 'wingSense', preset: true, name: 'WINGMEN CHOOSE WELL', values: ONOFF, text: 'Your wingmen go for whoever hunts you or a ship that must live, and for guns that fire at you. What you aim at they leave to you, and often the last shots too.', was: 'They took the last enemy of a list, however far away it was.' },
      { id: 'wingSpeed', preset: true, name: 'WINGMEN KEEP UP', values: ONOFF, text: 'Your wingmen stay beside you and fire with you at any speed. When guns on the ground shoot at you, they spread out.', was: 'They fell behind, and only fired while they flew slowly.' },
      { id: 'wingCare', preset: true, name: 'WINGMEN TAKE CARE', values: ONOFF, text: 'Your wingmen hold their fire while you, a friend or a ship that must live is in their line. And your friends forgive a stray shot of yours.', was: 'They shot right through you, and it hurt. After fifteen of your shots a friend could turn against you.' },
      { id: 'spaceLevel', preset: true, name: 'SPACE FLIGHT', values: [[true, 'LEVEL'], [false, 'FREE']], text: 'LEVEL: in space the ship rights itself, as over a planet. FREE: there is no up and down, and the ship stays as you turn it.', was: 'FREE.' },
      { id: 'holdFormation', preset: true, name: 'CRUISERS KEEP FORMATION', values: ONOFF, text: 'In two missions in space big ships fly together. They keep their place beside the leader.', was: 'By mistake each of them flew off on its own way.' },
      { id: 'newHud', preset: true, name: 'NEW DISPLAY FROM BEHIND', values: ONOFF, text: 'The display from behind the ship looks like the one in the cockpit, and shows less.', was: 'ORIGINAL 1995 keeps the first display of this remake.' },
      { id: 'killCam', preset: true, name: 'A LOOK AT BIG EXPLOSIONS', values: ONOFF, text: 'When a cruiser, a station or the last target goes, the picture slows down for a moment. Only when nothing threatens you. Any key ends it.', was: 'The game went on.' },
      { id: 'fixBug', name: 'USE ALL FOUR CRYSTALS', values: ONOFF, text: 'A recipe of four crystals uses all four.', was: 'By mistake the first of the four stayed in the rack, so the same recipe cost only three the next time.' },
      { id: 'showMe', name: 'SHOW ALL BONUSES', values: ONOFF, text: 'The tactical map also marks every object with a hidden effect: weapons, timers, chains. In free roam these objects do nothing special.', was: 'You got this with a secret pilot name.' },
      { id: 'jackpot', name: 'THE LOST JACKPOT', values: ONOFF, text: 'On Earth land maps: destroy a gun, a big missile site, an office block and a tower office, in this order and with no tree or tower between them. The reward is four parachutes and a fountain of crystals.', was: 'It is in the code of the game, but nobody could ever finish it.' },
      { id: 'terraform', name: 'LASERS RAISE THE GROUND', values: ONOFF, text: 'Your lasers build hills instead of digging holes.', was: 'It is in the code, but the game never used it.' },
      { id: 'undermine', name: 'UNDERMINED BUILDINGS FALL', values: ONOFF, text: 'Dig away the ground around a building and it falls down.', was: 'A building only fell when you dug right under it.' },
    ] },
  ];
  // the five switches outside the presets: which object of the simulation reads them
  SF.EXTRA_SWITCHES = { fixBug: 'crystalOptions', jackpot: 'destructionOptions', terraform: 'destructionOptions', undermine: 'destructionOptions', showMe: 'uiOptions' };

  const ROW = Object.create(null);
  for (const p of PAGES) for (const r of p.rows) { r.page = p.id; ROW[r.id] = r; }
  SF.optionRow = (id) => ROW[id] || null;
  SF.optionDefault = (id) => (ROW[id] && ROW[id].def !== undefined ? ROW[id].def : SF.OPTION_DEFAULTS[id]);
  const fmt = (r, v) => (r.id === 'sens' ? Number(v).toFixed(1) : v + ' %');
  SF.optionLabel = function (id, v) {
    const r = ROW[id]; if (!r) return '';
    if (r.range) return fmt(r, v);
    const hit = (r.values || []).find((q) => q[0] === v); return hit ? hit[1] : id === 'gameplay' ? 'CUSTOM' : '';
  };
  // one step to the right (d > 0) or left; values go round, a range stops at its ends
  SF.optionStep = function (id, v, d) {
    const r = ROW[id]; if (!r || r.act) return v;
    if (r.range) return Math.round(Math.max(r.range[0], Math.min(r.range[1], Number(v) + (d < 0 ? -1 : 1) * r.range[2])) * 10) / 10;
    const n = r.values.length, i = r.values.findIndex((q) => q[0] === v);
    return r.values[i < 0 ? 0 : (i + (d < 0 ? n - 1 : 1)) % n][0];
  };
  const usable = (id, v) => {
    const r = ROW[id]; if (!r) return typeof v === typeof SF.OPTION_DEFAULTS[id];
    if (r.range) return typeof v === 'number' && v >= r.range[0] && v <= r.range[1];
    return r.values.some((q) => q[0] === v) || (id === 'gameplay' && v === 'custom');
  };

  // what the browser kept (any age, any content) -> a full set. v: the version it was saved with (none: before 2).
  // Whoever saved options before god mode was split into three had it in missions too and keeps that; free roam had no enemy
  // fighters then. Version 2: the choice CLASSIC, MODERN or an own mix stays (CLASSIC is the smooth one now, a mix gets the smooth
  // steering and its other switches stay), and the frame rate is switched on once
  SF.optionsFrom = function (saved) {
    const o = Object.assign({}, SF.OPTION_DEFAULTS);
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      const has = (k) => Object.prototype.hasOwnProperty.call(saved, k), v = has('v') && typeof saved.v === 'number' ? saved.v : 1;
      if (v < 2) Object.assign(o, SF.GAMEPLAY_PRESETS.classic, { gameplay: 'classic', easyTurn: saved.autoLevel === true });
      for (const k in o) if (has(k) && usable(k, saved[k])) o[k] = saved[k];
      if (!has('godMission')) o.godMission = has('god') && typeof saved.god === 'boolean' ? saved.god : true;
      if (!has('fighters')) o.fighters = false;
      if (v < 2) { o.fps = true; if (o.gameplay === 'custom') o.fineControl = true; }
    }
    SF.syncGameplayPreset(o);
    return o;
  };
  // the old cabin belongs to ORIGINAL 1995, the glass to the others: a change of the feel takes the look along, a look of one's own stays
  SF.cockpitFor = (gameplay, look) => (gameplay === 'original' && look === 'glass' ? 'cabin' : gameplay !== 'original' && look === 'cabin' ? 'glass' : look);

  // {map} -> M: the key of an action, as it is today
  SF.keyText = (s) => (SF.keymap ? SF.keymap.speak(s) : String(s)).replace(/\{(\+?)(\w+)\}/g, (m, up, id) => (SF.keymap && SF.keymap.get(id) ? SF.keymap.word(id, up) : m));
})(typeof window !== 'undefined' ? window : globalThis);
