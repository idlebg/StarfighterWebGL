// sf_help.js — the texts of the HELP pages, the keys of the debug panel (F3) and the drawing of the 3DO pad (invented; T-046,
// T-047). Strings and data only: sf_menu_options.js shows them. The player comes first, how the remake works comes last.
// {action} in a text is the key of that action today, <kbd>. Everything here is our own wording, the drawing too.
(function (root) {
  'use strict';
  const SF = root.SF;
  const esc = SF.esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[c]);
  const kbd = (s) => '<kbd>' + esc(s) + '</kbd>';
  // text -> HTML: escaped first, then the keys
  const keyHtml = SF.keyHtml = (s) => esc(SF.keymap.speak(s)).replace(/\{(\+?)(\w+)\}/g, (m, up, id) => (SF.keymap.get(id) ? kbd(SF.keymap.word(id, up)) : m));
  // the briefings (sf_briefs.js) name two keys by their old letters
  const OLD = { 'M shows': '{map} shows', 'U steps': '{cycleTarget} steps' };
  SF.briefHtml = (s) => keyHtml(String(s).replace(/^(M shows|U steps)\b/, (m) => OLD[m]));

  const HOW = [
    ['The world', 'The original maps byte for byte (H_MAP heights, P_MAP objects, S_MAP ground texture tiles), wrapping every 256 cells. Heights come from find_height (Collision.s), which counts the cross term twice, as the game did: in steep, dug places that ground is not where you see it, so CLASSIC and MODERN use the drawn one. The sim runs at the original 25 frames a second; drawing interpolates.'],
    ['Flight', 'ship_control (Ship_Control.c): the joypad ramp, bank-to-turn, drag, gravity that slows a climb and speeds a dive, the 256 minimum speed and the 124-cell ceiling. check_shippy_collision reflects you off hills and digs the ground; a steep hit at speed kills.'],
    ['Carving', 'dent_ground (Explosion.c): a dig lowers the cell, then every neighbour more than 16 steps higher collapses by the excess, depth first, down to the floor at 17. In the original a hit counts for the nearest point of the grid, and before a dug wall that point is often at the bottom already; in CLASSIC and MODERN it counts for the point that brings the ground down most. Anything standing on a dug cell above the floor blows up (objects on floor-level cells can\'t be dug out). One random draw per call.'],
    ['Destruction', 'static_explode with the hit counters, boxes and nodes of the graphics files and the recipes of Graphics_Set.c: explosion styles, rubble, sections that fly off towers, debris bits that dig and knock (Bit_Control.c), and chain reactions along links and pipes 2 to 9 frames apart (explosion_update).'],
    ['Crystals', 'Dropped from the explosion nodes of a model (guaranteed or 1 in 8) and from section debris. bonus_addpickup shifts each crystal into the 4-slot rack and fires the first of the 21 recipes that matches, right-aligned ({recipes} shows the book). Fast crystals (set by a recipe) are fed in, the megaship timer runs and parachutes drop (1 in 2048 a frame, not in space) in status_updatestatus; the megaship itself comes from a recipe or a parachute.'],
    ['Weapons', 'Weapons.c: ATG / ATA missiles steer with target_finder, the mega bomb falls and its blast is 9 passes of bits, mines home on an enemy ship, wing pods fly in formation and fire one at a time, the beam laser is 32 linked laser segments that corkscrew onto the lock. ECM destroys every missile and mine in the air, yours too.'],
    ['Enemy fire', 'ground_update (Ground_Control.c): every gun, SAM site and hangar within 16 object cells rolls each frame against the mission\'s difficulty. Guns fire on alternate frames with aim_laser (it leads you), one SAM per 8 frames, hangars launch fighters, at most 16 in the air. In a mission they are there as in the original; in free roam they come too, unless you switch ENEMY FIGHTERS off; a hangar then gets a new fighter every 45 seconds, which is invented.'],
    ['Enemy fighters', 'ship_control and the war functions (Ship_Control.c, SF_War.c): a fighter looks for a target every 24 frames, closes in with target_finder, breaks off when it is too near and fires with aim_laser or a missile when you are in its cone. Damage slows its controls and leaves smoke. From a runway hangar it taxis, rolls and climbs; a south deck throws it straight out (into its own wall: the original does that too). Checked frame by frame against the original code.'],
    ['Hits', 'armcol_collisioncheck (SF_ARMLink.s) pairs lasers and ships along the x-sorted lists. A laser costs type + 1 + type shields; lethal hits get a 1-in-4 survival roll whose test reads the damage state instead of its counter (a bug kept). Missiles do 30, with a 1-in-4 near miss. Downgrades use a table that is one entry off. Shields regenerate 1 every 8 frames (war_updatemissionships).'],
    ['Lock-on', 'Decided while the frame is drawn (draw_land, Plot_Graphic.s): the object nearest the vertical centre line inside a cone in front of the camera, from what the previous frame drew. ATG locks ground objects (even clouds and trees), ATA ships and parachutes, BEAM both. The brackets show the target the game decided; the original drew its outline only on a target drawn as a model that frame, so clouds, the fountain and far ships have brackets here that it never showed.'],
    ['Death', 'explode_ship: up to 5 sections fly off and 5 passes of debris; the wreck keeps bursting for 32 frames (Update_Frame.c). 64 frames later STATUS_CRASHED puts a new ship 2 cells above the crash point. 3 lives, one more every 250,000 points.'],
    ['Randomness', 'arm_random is ported exactly and every function draws it in the original order, so the same inputs give the same game. Looks, sounds and particles use their own random numbers.'],
    ['Invented', 'Everything you see and hear: models, textures, sky, effects, sound, HUD, the keys (what they do is the original\'s, the ECM button included; the rudder, the brake, the key for the laser alone, the thrust that stays on, and the debug keys are extras); the menus, briefings and the mothership\'s look; the game-over restart of free roam; the switches on the page ADVANCED, and joining or setting up a battle.'],
    ['Missions', 'From the menu a mission runs as the original\'s: control_startmission counts what must be destroyed or defended, the camera zooms in (STATUS_ZOOMIN), every object of the mission\'s ground list carries a tag (target, weapon bonus, timer, chain, defences), and status_updatestatus decides when it is completed or failed. The mothership flies her route with big_ship_control at a fixed speed; her collision boxes include a docking bay that is open to the rear. Fly in and update_docking pulls the fighter onto its spot in 16 frames; FIRE launches. Shooting her 16 times and more risks a mutiny. All sixty missions are open; free roam flies any map without objectives.'],
  ];


  const P = (...t) => t.map((s) => '<p>' + keyHtml(s) + '</p>').join('');
  const H = (s) => '<h3>' + esc(s) + '</h3>';
  const T = (rows) => '<table class="sf-facts sf-help">' + rows.map((r) => '<tr><td>' + keyHtml(r[0]) + '</td><td>' + keyHtml(r[1]) + '</td></tr>').join('') + '</table>';
  // the five things of the first minute, big, before everything else
  const FIVE = (rows) => '<div class="sf-five">' + rows.map((r) => '<div><b>' + keyHtml(r[0]) + '</b><strong>' + esc(r[1]) + '</strong><span>' + keyHtml(r[2]) + '</span></div>').join('') + '</div>';
  // a table of actions: what, key, mouse, gamepad; for whoever flies with fingers what they do, and the gamepad
  const fingers = () => SF.keymap.fingers, up1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const KT = (ids) => '<table class="sf-facts sf-help sf-keytab"><tr><th></th><th>FINGERS</th><th>GAMEPAD</th></tr>' + ids.filter((id) => SF.keymap.touchLabel(id)).map((id) => '<tr><td>' + esc(SF.keymap.get(id).name) + '</td><td>' + esc(up1(SF.keymap.touchLabel(id))) + '</td><td>' + esc(SF.keymap.padLabel(id)) + '</td></tr>').join('') + '</table>';
  const K = (ids) => (fingers() ? KT(ids) : '<table class="sf-facts sf-help sf-keytab"><tr><th></th><th>KEY</th><th>MOUSE</th><th>GAMEPAD</th></tr>' + ids.map((id) => {
    const M = SF.keymap, a = M.get(id); return '<tr><td>' + esc(a.name) + '</td><td>' + (a.keys.length || a.show ? kbd(M.labels(id)) : '') + '</td><td>' + esc(M.mouseLabel(id)) + '</td><td>' + esc(M.padLabel(id)) + '</td></tr>';
  }).join('') + '</table>');

  // the links of the page ABOUT: this game and the release it stands on, then idlebg's own places (these five and no others)
  SF.LINKS = [
    { name: 'Starfighter WebGL', text: 'this game: guide, source code, report a fault', url: 'https://github.com/idlebg/StarfighterWebGL' },
    { name: '3do-star-fighter', text: 'the source code of the original', url: 'https://github.com/trapexit/3do-star-fighter' },
  ];
  SF.SOCIAL = [
    { name: 'idlebg.com', text: 'our site', url: 'https://idlebg.com' },
    { name: 'X', text: 'idlebg on X', url: 'https://x.com/idlebg' },
    { name: 'GitHub', text: 'idlebg on GitHub', url: 'https://github.com/idlebg' },
    { name: 'Hugging Face', text: 'FFusion on Hugging Face', url: 'https://huggingface.co/FFusion' },
    { name: 'Civitai', text: 'idle on Civitai', url: 'https://civitai.com/user/idle' },
  ];

  const LINK = (l) => '<a href="' + esc(l.url) + '" target="_blank" rel="noopener" role="button" data-act="link:' + esc(l.url) + '"><b>' + esc(l.name) + '</b><span>' + esc(l.text) + '</span><i>' + esc(l.url.replace(/^https:\/\/(www\.)?|\/$/g, '')) + '</i></a>';
  // the first page for a phone or a tablet (sf_touch.js)
  const FINGERS = () => {
    const drag = !!(SF.app && SF.app.opts && SF.app.opts.touch === 'drag');
    return FIVE([drag ? ['A FINGER', 'AIM', 'Slide it over the picture. The aim goes with it, and the ship follows.'] : ['LEFT THUMB', 'STEER', 'Put it down anywhere on the left and push.'], ['FIRE', 'SHOOT', 'Keep your thumb on it. WEAPON takes the next weapon.'], ['LEVER', 'SPEED', 'It stays where you leave it. Right down it brakes.'],
      ['ROUND MAP', 'MAP', 'A tap opens the big one: targets are red.'], ['THE EYE', 'COCKPIT', 'A tap: into the ship and out again.']]) + SF.touchSvg() +
      P('Your left thumb steers, your right thumb has everything else. The stick has no fixed place: it is there wherever your thumb lands. A gamepad works too. The first button you press on it takes the ship, and the next touch gives it back to your fingers.') +
      T([['THE STICK', 'Push it a little for a small correction, all the way for a hard turn. Hold it there and the ship goes on turning. Let go and it flies straight on.'],
        ['DRAG TO AIM', 'The other way to steer: your finger slides the aim, as a mouse does. OPTIONS, page CONTROLS.'],
        ['THE LEVER', 'Up is fast. At the very bottom it brakes for as long as your thumb stays there.'],
        ['TARGET', 'A tap takes the next target near your nose. Keep your thumb on it and you look at your target.'],
        ['ECM', 'Destroys every missile in the air. The button comes when a missile is on its way to you.'],
        ['THE EYE', 'A tap changes between the cockpit and the view from behind. Keep your thumb on it and you look behind.'],
        ['CRYSTALS', 'A tap on the four places at the lower edge opens the recipe book.'],
        ['TWO BARS', 'The pause menu: orders to your wingmen, your ship, photo mode, options, and the way out.']]) +
      H('THREE WAYS TO PLAY') +
      T([['MODERN', 'Push the stick to a side and the ship turns there. It leans by itself, comes level when you let go, and climbs or dives as before.'],
        ['CLASSIC', 'The stick leans the ship, and the lean turns it. Let go and it comes back calmly. Push the stick up as well while it leans to turn tighter, or hold it up for a loop.'],
        ['ORIGINAL 1995', 'The stick of the 3DO game: quick, and the ship keeps leaning until you level it.']]) +
      P('You change it on the page GAME of the options. FINGER STEERING and STEERING SOFTNESS are on the page CONTROLS, the five looks of the cockpit on the page COCKPIT.') +
      H('GOOD TO KNOW') +
      P('The ship flies where your thumb points: the stick up means nose up. A real aircraft has it the other way round, and so do keys and gamepad here. PITCH on the page CONTROLS turns it round.',
        'A climb costs speed and a dive gives it back.',
        'A light touch of a hill throws you back and costs shields. A hard one destroys the ship. Nothing steers for you.',
        'The map has no edge: whoever flies out on one side comes in on the other.',
        'Is the picture not smooth? QUALITY on the page GRAPHICS of the options: LOW is the lightest.') +
      H('EVERYTHING FINGERS CAN DO IN FLIGHT') + KT(SF.keymap.actions.filter((a) => a.ctx === 'flight' || a.ctx === 'any').map((a) => a.id));
  };
  SF.HELP_PAGES = [
    { id: 'fly', name: 'HOW TO FLY', html: () => (fingers() ? FINGERS() :
      FIVE([['MOUSE', 'AIM', 'Click the picture, then move the mouse. The ship follows your aim.'], ['LEFT BUTTON {fire}', 'FIRE', 'Hold it. The wheel takes the next weapon.'], ['{thrust}', 'FASTER', 'Hold it down. {brake} brakes.'],
        ['{map}', 'MAP', 'Targets are red, friends are blue and green.'], ['{camera}', 'COCKPIT', 'Into the ship and out again.']]) +
      P('Click the picture and fly with the mouse: you move the aim, and the ship follows it softly. Or fly with the keyboard or a gamepad. All of them work at the same time.') +
      T([['MOUSE', 'Move: aim. Left button: fire. Right button: look around. Wheel: next weapon; pressed: look behind. Esc lets the mouse go and opens the menu.'],
        ['KEYBOARD', '{pitchDown} nose down, {pitchUp} nose up, {rollLeft} left, {rollRight} right. Hold {thrust} to fly faster, or press {thrustLock} once and the engine stays on. {brake} brakes, {fire} fires.'],
        ['GAMEPAD', 'Left stick: fly. RT thrust, LT brake, A fire, Y next weapon, LB camera, Menu button: the game menu.']]) +
      H('THREE WAYS TO PLAY') +
      T([['MODERN', '{rollLeft} and {rollRight} turn the ship. It leans by itself, comes level when you let go, and climbs or dives as before.'],
        ['CLASSIC', '{rollLeft} and {rollRight} lean the ship, and the lean turns it. Let go and it comes back calmly. Pull {pitchUp} while it leans to turn tighter, or hold it for a loop.'],
        ['ORIGINAL 1995', 'The stick of the 3DO game: quick, and the ship keeps leaning until you level it.']]) +
      P('You change it on the page GAME of the options. STEERING SOFTNESS and MOUSE SPEED are on the page CONTROLS.') +
      H('THE COCKPIT') +
      P('{camera} takes you into the cockpit and out again. {cockpitLook} steps through its five looks; the page COCKPIT of the options shows them all. There you also choose where a flight starts, and how strong the lines in the middle are.',
        'Hold {eyes} to look at your target while the ship flies on. Hold {rearView} to look behind.') +
      H('GOOD TO KNOW') +
      P('{pitchDown} means nose down, like the stick of a real aircraft. PITCH on the CONTROLS page turns it round.',
        'Bank and rudder to the same side together, {rollLeft} and {rudderLeft}, roll the ship right over.',
        'A climb costs speed and a dive gives it back.',
        'A light touch of a hill throws you back and costs shields. A hard one destroys the ship. Nothing steers for you.',
        'The map has no edge: whoever flies out on one side comes in on the other.',
        'Is the picture not smooth? {quality} steps through LOW, HIGH and ULTRA while you fly. The flight waits until the new picture is ready.') +
      H('ALL KEYS OF FLIGHT') + K(SF.keymap.actions.filter((a) => a.group === 'FLY' || a.group === 'VIEW').map((a) => a.id)) +
      P('The page CONTROLS of the options changes them, and shows the pad of the 3DO.')) },
    { id: 'weapons', name: 'WEAPONS', html: () =>
      K(['fire', 'laser', 'nextWeapon', 'ecm', 'cycleTarget', 'prevTarget']) +
      P('You start with the laser alone. Crystals and some buildings bring you missiles, mines and more.') +
      T([['LASER', 'Never runs out. It digs the ground too, and whatever stands on a dug piece of ground falls with it.'],
        ['ATG', 'A missile against things on the ground. It flies to the target that is locked.'],
        ['ATA', 'A missile against ships in the air. It needs the lock too.'],
        ['MEGA BOMB', 'Falls down ahead of you and destroys everything around. Fly high enough.'],
        ['BEAM LASER', 'A strong beam that winds its way to the locked target.'],
        ['MULTI MISSILE', 'Three missiles at once, for three enemies.'],
        ['MINES', 'Stay behind you and fly at an enemy ship that comes near. Every missile that hunts you turns to the mine: drop it before the missile is close.'],
        ['ECM', 'Destroys every missile and mine in the air. Yours too.'],
        ['WING PODS', 'Up to four small helpers that fly beside you and fire with you, one after the other.']]) +
      H('YOUR TARGET') + P('Missiles and the beam need a lock. Choose the weapon and keep the target near the middle of the picture until a yellow frame closes around it.') +
      H('MODERN HELPS YOU TO AIM') + P('The enemy near your nose has a white frame: this is the one you mean. {cycleTarget} takes the next one, {prevTarget} goes back. The frame turns yellow when your missiles have it.',
        'An enemy flies on while your shot is on its way. The small yellow cross shows where to shoot: put your nose on it, and when it turns green, fire. A shot that would just miss bends a little towards the enemy.') },
    { id: 'crystals', name: 'CRYSTALS', html: () =>
      P('Some things leave crystals when they explode. Fly through a crystal to take it. The rack at the bottom of the screen has four places.',
        'The right crystals in the right order are a recipe: weapons, a stronger ship, more crystals, even the megaship. A few recipes are traps and take something away.',
        'In MODERN and CLASSIC every crystal also makes one part of your ship stronger, by its colour, and you keep that ship for the next flight. The page SHIP shows it.',
        '{recipes} shows while you fly what your crystals can make. The flight waits.') +
      H('RECIPE BOOK') + '<p>' + esc(SF.panels.headText()) + '</p><div class="sf-book-list">' + SF.panels.recipeRows() + '</div><p>' + SF.panels.bugText() + '</p>' +
      P('PARACHUTE: this award can also come down on a parachute. Shoot nothing, just fly through it.') +
      H('THE MEGASHIP') + P('Three dark crystals, then a red one: for 51 seconds you fly the megaship. A second pair of wings, engines and guns closes on your ship, everything stands at level 7, four wing pods fly with you, and there are missiles and bombs of every kind. The display counts the seconds. When its lights begin to flicker, it is nearly over.',
        'In a few missions you fly a ship that is lent to you. It is stronger than any ship of your own, and it wears what makes it strong.') },
    { id: 'missions', name: 'MISSIONS, DOCKING', html: () =>
      P('MISSIONS in the main menu has four levels. All sixty are open, in any order. Each has a sign for its kind, and one to three marks say how hard it is for your ship as it is now. A finished one has a \u2713 and keeps your best score.',
        'The briefing shows the map, what you have to do and a few tips. In flight the line under the compass says what is left. Targets are red on the tactical map: {map}.',
        'You have three lives, and one more for every 250,000 points, up to seven.',
        'Is a mission too hard? In MODERN, after two failed tries, the game offers to make it easier. You decide.') +
      H('IN SPACE') + P('Eleven missions have no ground. The ship levels itself as over a planet, so you fly as you know it. (ORIGINAL 1995 has no up and down there.) Rocks, guns and big ships stand in the way: when the display warns you, fly where its arrows run.',
        'Instead of your height you read whether your goal is HIGHER or LOWER than you. FIELD ENDS IN means that you will soon come back on the other side.') +
      H('DOCKING') + P('Some missions end in the mothership. Fly to her. When you are near, frames of light show the way round behind her and into the lit bay between her engines. Fly from frame to frame: your engine keeps pace with her by itself. At the end she draws you in, and you can let go. If you want to get away from her, brake: {brake}.',
        'CLASSIC and ORIGINAL have no frames of light. Come up behind her, line up with the bay and fly in slowly. The switch is HELP WITH DOCKING, page ADVANCED of the options.',
        'To leave the bay, press fire: {fire}.',
        'Do not shoot at her. If you keep doing it, she is no longer your friend.') +
      H('WINGMEN') + (fingers() ? P('In some missions friends fly with you. They fight by themselves. You can also give them orders: the page SQUADRON of the pause menu.') : P('In some missions friends fly with you. They fight by themselves. You can also give them orders with these keys, or on the page SQUADRON of the pause menu.') + K(SF.keymap.actions.filter((a) => a.group === 'WINGMEN').map((a) => a.id))) +
      H('FREE ROAM') + P('Any world and any map, on the ground or in space, without a task. Choose the world, the map, the hour of the day and the weather on the page FREE ROAM. Hangars send enemy fighters after you; the same page switches them off. God mode is on here from the start: nothing can hurt you until you switch it off.') },
    { id: 'battles', name: 'BATTLES', html: () =>
      P('Two fleets fight and you watch. The 3DO game did this when nobody touched it; here you can also fly along.') +
      T([['ORIGINAL', 'The battle of 1995: five minutes, and destroyed ships come back.'], ['ENDLESS', 'The same battle without an end.'],
        ['JOIN', 'You fly on the friendly side. If you are shot down you start again.'], ['LAST SIDE STANDING', 'Nobody comes back. The side with the last ship wins.'],
        ['YOUR OWN', 'Any map and any fleets. Save it in this browser, or send it to a friend as a link.']]) +
      H('WHILE YOU WATCH') + K(SF.keymap.actions.filter((a) => a.ctx === 'battle').map((a) => a.id)) +
      H('OBSERVER') + P('OBSERVER in the main menu goes straight into the endless battle, by turns on a planet and in space, with a camera that you fly yourself. The marks show who is where.' + (fingers() ? ' Your left thumb flies it, your right thumb turns it. AUTOMATIC gives it back to the ships.' : '')) + (fingers() ? '' : K(SF.keymap.actions.filter((a) => a.ctx === 'observer').map((a) => a.id))) },
    { id: 'hud', name: 'READING THE SCREEN', html: () =>
      P('Every cockpit look puts some of it in another place, but the signs and the colours are the same everywhere.') +
      T([['TOP', 'The compass. Under it stands what is left to do, and how far the next goal is. The letters in the small frame, like 4A, are the field of the map where it lies. Below that: warnings and messages.'],
        ['MIDDLE', 'The cross is your nose: shots go there. ' + (fingers() ? 'With DRAG TO AIM a small ring is the aim under your finger, and the nose follows it.' : 'The small ring is your mouse, and the nose follows it.')],
        ['FRAMES', 'White: the target you mean now, with its name, how far it is, and a bar for what it can still take. Yellow: your missiles have it.'],
        ['YELLOW CROSS', 'In MODERN: shoot there to hit an enemy that moves. Green: a shot would hit now.'],
        ['RED SIGNS', 'Enemies, and the targets of the mission. A full red sign over a fighter: he hunts you.'],
        ['GREEN, LIGHT BLUE', 'Green are friends. Light blue are the mothership and supplies.'],
        ['ARROWS', 'Something important is outside of the picture. Turn where the arrow points, and you see it. BEHIND means behind you.'],
        ['INCOMING', 'A missile is on its way to you. The small arrow near the middle shows where it is, and how many cells away. It calls once when it is near. Two higher calls mean: it hits you within a second if you fly on like this. Turn hard to shake it off, or destroy it with {ecm}. A mine stops it too.'],
        ['BOTTOM', 'Speed, shields, your height over the ground, and the four places for crystals.'],
        ['SCANNER', 'The round map: you are in the middle, and up is ahead. The small signs over it count who is after you: yellow for missiles, red for fighters. {minimap} hides it.'],
        ['WEAPON', fingers() ? 'The button beside FIRE shows what you fire now, with its level or its ammunition.' : 'On the right: what you fire now, with its level or its ammunition.']]) +
      P('ORIGINAL 1995 keeps an older display.') +
      H('THE TACTICAL MAP') + P('{map} opens it, and the game waits. Red: targets. Light blue: the mothership and her route. Buttons at the top left make it larger; then you can move it with ' + (fingers() ? 'a finger.' : 'the mouse.')) },
    { id: 'how', name: 'HOW IT WORKS', html: () =>
      P('This is a remake study: the rules are read from the original\'s source code and checked against it picture by picture. The texts below are for curious people and name the original\'s functions. The settings that leave the original are on the page ADVANCED of the options.') +
      HOW.map((h) => H(h[0].toUpperCase()) + '<p>' + keyHtml(h[1]) + '</p>').join('') },
    { id: 'debug', name: 'DEBUG KEYS', html: () =>
      P('For testing and for playing around. They work while the debug panel is open: {overlay}. Only {god} works always.') + K(SF.keymap.actions.filter((a) => a.group === 'DEBUG').map((a) => a.id)) +
      P('In the free camera the keys of flight move the camera, thrust makes it faster, and a click lets the mouse look around.',
        'For the console of the browser: SF.debug.checkTopView(), SF.debug.seamError(), SF.debug.slopeCheck().') },
    { id: 'about', name: 'ABOUT', html: () =>
      P('Starfighter WebGL is a remake of Star Fighter (3DO, 1995) that runs in a browser. It is made for fun, and to learn how the old game works.') +
      H('VERSION') + P(SF.VERSION.number + ', ' + (SF.VERSION.stage === 'release' ? '' : 'a ' + SF.VERSION.stage + ', ') + SF.VERSION.day + (SF.VERSION.build ? '. Build ' + SF.VERSION.build : '') + '.') +
      H('MADE BY US') + P('Every ship, building, texture, effect and sound, the menu, the cockpit and the briefings are our own work. No 3D model, picture, sound or briefing of the original is used.') +
      H('THE OLD GAME INSIDE') + P('The source code of the original was released in 2024. We used it to rebuild the logic as closely as possible: flight, weapons, crystals, damage, missions. Flight, fighters and whole missions are also checked against its compiled code, step by step.',
        'The maps, the object data, the mission data and the mission titles are converted from that release.') +
      H('RIGHTS') + P('A fan project, without profit. It has no connection with the authors, publishers or owners of Star Fighter and Star Fighter 3000. All rights in the original stay with them.') +
      H('LINKS') + '<div class="sf-links">' + SF.LINKS.map(LINK).join('') + '</div><div class="sf-links sf-links5">' + SF.SOCIAL.map(LINK).join('') + '</div>' },
  ];

  // the debug panel (F3): every key in one block of text
  SF.debugKeys = function () {
    const M = SF.keymap, by = {}; for (const a of M.actions) (by[a.group] = by[a.group] || []).push(a.name + ' ' + M.labels(a.id));
    const wrap = (s, n) => { const out = ['']; for (const w of s) { if (out[out.length - 1] && (out[out.length - 1] + w).length > n) out.push(''); out[out.length - 1] += (out[out.length - 1] ? '   ' : '') + w; } return out.join('\n     '); };
    return M.label('overlay') + ' DEBUG PANEL   Starfighter WebGL ' + SF.VERSION.full + '\n' + ['FLY', 'WEAPONS', 'WINGMEN', 'VIEW', 'DEBUG'].map((g) => g + '\n     ' + wrap(by[g], 112)).join('\n') +
      '\nMOUSE click to fly: aim with the mouse, left button fires, right button looks around, wheel next weapon\nconsole: SF.debug.checkTopView()  SF.debug.seamError()  SF.debug.slopeCheck()';
  };

  // ---- the mouse, beside the pad and in its style: what moving, the buttons and the wheel do in flight and for the observer. data-mouse
  // is 'mouse:<part>' (a part of the drawing) or the ids of the actions of a text; both light up like the pad
  SF.mouseSvg = function () {
    const part = (id, shape) => '<g class="sf-pk" data-mouse="mouse:' + id + '">' + shape + '</g>', cell = (x, y, ids, s) => '<g class="sf-pl" data-mouse="' + ids + '"><text class="sf-pl2" x="' + x + '" y="' + y + '">' + s + '</text></g>';
    const row = (y, id, name, fly, flyIds, obs, obsIds) => '<g class="sf-pl" data-mouse="mouse:' + id + '"><text x="146" y="' + y + '">' + name + '</text></g>' + cell(286, y, flyIds, fly) + (obs ? cell(392, y, obsIds, obs) : '');
    return '<svg class="sf-pad sf-mouse" viewBox="0 0 460 118" role="img" aria-label="What the mouse does">' +
      '<g class="sf-pl sf-phead"><text x="286" y="16">WHILE YOU FLY</text><text x="392" y="16">OBSERVER</text></g>' +
      part('move', '<path d="M8 62 l11 -8 v5 h9 v6 h-9 v5 Z"/><path d="M132 62 l-11 -8 v5 h-9 v6 h9 v5 Z"/><path d="M70 0 l8 9 h-5 v5 h-6 v-5 h-5 Z"/><path d="M70 118 l8 -9 h-5 v-5 h-6 v5 h-5 Z"/>') +
      '<path class="sf-pbody" fill="url(#sf-pg)" d="M70 18 C92 18 102 30 102 50 L102 72 C102 92 90 101 70 101 C50 101 38 92 38 72 L38 50 C38 30 48 18 70 18 Z"/>' +
      part('left button', '<path d="M66 20.5 C49 21.5 40.5 32 40.5 50 L40.5 54 L66 54 Z"/>') + part('right button', '<path d="M74 20.5 C91 21.5 99.5 32 99.5 50 L99.5 54 L74 54 Z"/>') + part('wheel', '<rect x="65" y="28" width="10" height="20" rx="5"/>') + part('middle button', '<circle cx="70" cy="38" r="2.6"/>') +
      row(34, 'move', 'MOVE', 'Aim', 'pitchDown pitchUp rollLeft rollRight', 'Look around', 'obsLook') + row(53, 'left button', 'LEFT BUTTON', 'Fire', 'fire', 'Follow a ship', 'obsFollow') +
      row(72, 'wheel', 'WHEEL', 'Next weapon', 'nextWeapon', 'Speed', 'obsSpeed') + row(91, 'right button', 'RIGHT BUTTON', 'Look around', 'look', '', '') + row(110, 'middle button', 'PRESS THE WHEEL', 'Look behind', 'rearView', '', '') + '</svg>';
  };

  // ---- the pad of the 3DO, drawn from memory of its layout (our own drawing: no original picture, no logo). Every part with
  // data-pad lights up with the actions of sf_keys.js that carry its name (tdo)
  SF.padSvg = function () {
    const M = SF.keymap, k = (id) => esc(M.label(id)), part = (id, shape) => '<g class="sf-pk" data-pad="' + id + '">' + shape + '</g>';
    const lab = (id, x, y, a, b, anchor) => '<g class="sf-pl" data-pad="' + id + '" text-anchor="' + (anchor || 'middle') + '"><text x="' + x + '" y="' + y + '">' + a + '</text><text class="sf-pl2" x="' + x + '" y="' + (y + 13) + '">' + b + '</text></g>';
    const round = (id, x, y) => part(id, '<circle cx="' + x + '" cy="' + y + '" r="14"/><text x="' + x + '" y="' + (y + 4.5) + '" text-anchor="middle">' + id + '</text>');
    return '<svg class="sf-pad" viewBox="0 0 460 252" role="img" aria-label="The pad of the 3DO and the keys that do the same here">' +
      '<defs><linearGradient id="sf-pg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4654"/><stop offset="0.55" stop-color="#232c37"/><stop offset="1" stop-color="#151b23"/></linearGradient></defs>' +
      part('L', '<path d="M70 62 Q76 40 104 38 L160 40 Q170 41 170 52 L170 60 Z"/><text x="124" y="54" text-anchor="middle">L</text>') +
      part('R', '<path d="M390 62 Q384 40 356 38 L300 40 Q290 41 290 52 L290 60 Z"/><text x="336" y="54" text-anchor="middle">R</text>') +
      '<path class="sf-pbody" fill="url(#sf-pg)" d="M66 64 C96 50 150 56 190 58 L270 58 C310 56 364 50 394 64 C432 82 446 138 432 176 C424 200 392 198 372 178 C356 162 334 156 304 156 L156 156 C126 156 104 162 88 178 C68 198 36 200 28 176 C14 138 28 82 66 64 Z"/>' +
      '<circle class="sf-pwell" cx="112" cy="110" r="40"/>' +
      part('up', '<path d="M100 98 L100 78 Q100 74 104 74 L120 74 Q124 74 124 78 L124 98 L112 109 Z"/>') + part('down', '<path d="M100 122 L100 142 Q100 146 104 146 L120 146 Q124 146 124 142 L124 122 L112 111 Z"/>') +
      part('left', '<path d="M100 98 L80 98 Q76 98 76 102 L76 118 Q76 122 80 122 L100 122 L111 110 Z"/>') + part('right', '<path d="M124 98 L144 98 Q148 98 148 102 L148 118 Q148 122 144 122 L124 122 L113 110 Z"/>') +
      round('A', 312, 126) + round('B', 350, 108) + round('C', 388, 98) +
      part('X', '<rect x="196" y="118" width="26" height="14" rx="5"/><path class="sf-pi" d="M206 121 h6 v8 h-6 Z"/>') + part('P', '<rect x="238" y="118" width="26" height="14" rx="5"/><path class="sf-pi" d="M247 121 l8 4 l-8 4 Z"/>') +
      '<g class="sf-plines"><path d="M112 150 L112 206"/><path d="M312 140 L312 206"/><path d="M350 122 L350 206"/><path d="M388 112 L404 206"/><path d="M209 132 L205 206"/><path d="M251 132 L256 206"/></g>' +
      lab('L', 124, 14, 'NEXT WEAPON', k('nextWeapon')) + lab('R', 336, 14, 'FIRE', k('fire')) + lab('up down left right', 112, 221, 'FLY', [k('pitchDown'), k('rollLeft'), k('pitchUp'), k('rollRight')].join(' ')) +
      lab('X', 201, 221, 'MENU', k('pause')) + lab('P', 257, 221, 'MAP', k('map')) + lab('A', 309, 221, 'THRUST', k('thrust')) + lab('B', 357, 221, 'ECM', k('ecm')) + lab('C', 412, 221, 'CAMERA', k('camera')) + '</svg>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
