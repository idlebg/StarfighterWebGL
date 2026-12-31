// sf_keys.js — the one table of actions (invented; T-047): what can be done, with which key, mouse button, gamepad button and
// which button of the 3DO pad did it in 1995. Flight, menus, the HUD's prompts, the help texts and the drawing of the pad read
// it, so a changed key shows everywhere. The defaults of flight and of the gamepad are SF.FLIGHT_KEYS and SF.PAD_BUTTONS
// (sf_core.js), because sf_player.js runs in the node tests without this file. No DOM here except the listener for Ctrl.
//
//   SF.keymap.is('map', e.code)           is this the key of that action?
//   SF.keymap.down('thrust', input)       is it held? (input.isDown(code), SF.Input)
//   SF.keymap.label('map') -> 'M'         what a prompt prints; labels('map') -> all of its keys
//   SF.keymap.set(id, code, slot)         -> { ok } or { ok: false, why } or { ok: false, taken: [ids] }: then swap() or leave it
//   SF.keymap.reset(id?), clear(id, slot), onChange(fn)
//
// Contexts: flight, wing (flying with wingmen), debug (only while the debug panel is open: then these keys win), battle (watching one),
// observer (its free camera), any (flying and watching), menu (fixed).
(function (root) {
  'use strict';
  const SF = root.SF, FK = SF.FLIGHT_KEYS, PB = SF.PAD_BUTTONS, STORE = 'idleStarF.keys';
  const T = [], BY = Object.create(null);
  // more: mouse / stick (words), pad (buttons), tdo (button of the 3DO pad), note (a sentence for the help panel), fixed. touch: TOUCH below
  const add = (id, group, ctx, name, keys, more) => { const a = Object.assign({ id, group, ctx, name, def: keys.slice(0, 8), keys: keys.slice(0, 8), pad: PB[id] || [], fixed: false }, more); T.push(a); BY[id] = a; };

  add('pitchDown', 'FLY', 'flight', 'Nose down', FK.pitchDown, { tdo: 'up', stick: 'left stick', mouse: 'move', note: 'Push the nose down to dive. On the 3DO pad that was UP on the cross, like the stick of a real aircraft.' });
  add('pitchUp', 'FLY', 'flight', 'Nose up', FK.pitchUp, { tdo: 'down', stick: 'left stick', mouse: 'move', note: 'Pull the nose up to climb. PITCH above turns both directions round.' });
  add('rollLeft', 'FLY', 'flight', 'Bank left', FK.rollLeft, { tdo: 'left', stick: 'left stick', mouse: 'move', note: 'Lean the ship to the left. A leaning ship turns by itself.' });
  add('rollRight', 'FLY', 'flight', 'Bank right', FK.rollRight, { tdo: 'right', stick: 'left stick', mouse: 'move', note: 'Lean the ship to the right. A leaning ship turns by itself.' });
  add('rudderLeft', 'FLY', 'flight', 'Rudder left', FK.rudderLeft, { note: 'Turns the nose left without leaning. Good for the last bit of aiming. The 3DO game had no rudder.' });
  add('rudderRight', 'FLY', 'flight', 'Rudder right', FK.rudderRight, { note: 'Turns the nose right without leaning. The 3DO game had no rudder.' });
  add('thrust', 'FLY', 'flight', 'Thrust', FK.thrust, { tdo: 'A', note: 'Hold it to go faster. Without thrust the ship slows down to a glide.' });
  add('brake', 'FLY', 'flight', 'Brake', FK.brake.slice(0, 1), { note: 'Slows the ship down. It was Ctrl before, but Ctrl and W together close the browser tab. The 3DO game had no brake.' });
  add('thrustLock', 'FLY', 'flight', 'Keep thrust on', ['KeyZ'], { note: 'Press once and the engine stays on. Press again to let go.' });
  add('look', 'FLY', 'flight', 'Look around', [], { fixed: true, mouse: 'right button', stick: 'right stick', note: 'Hold the right mouse button and move the mouse. The ship flies on.' });

  add('fire', 'WEAPONS', 'flight', 'Fire', FK.fire, { tdo: 'R', mouse: 'left button', note: 'Fires the selected weapon. Hold it to keep firing. In the mothership\'s bay it launches you.' });
  add('laser', 'WEAPONS', 'flight', 'Laser', FK.laser, { note: 'Always fires the laser, whatever weapon is selected.' });
  add('nextWeapon', 'WEAPONS', 'flight', 'Next weapon', ['Tab'], { tdo: 'L', mouse: 'wheel', note: 'Steps through the weapons you have ammunition for.' });
  add('ecm', 'WEAPONS', 'flight', 'ECM', FK.ecm, { tdo: 'B', note: 'Destroys every missile and mine in the air, your own too. You carry only a few.' });
  add('cycleTarget', 'WEAPONS', 'flight', 'Next target', ['KeyU', 'Period'], { note: 'Takes the next target near your nose. It stays yours until it is gone, and your missiles lock on to it. Works in MODERN.' });
  add('prevTarget', 'WEAPONS', 'flight', 'Target before', ['Comma'], { note: 'Goes back to the target you had before.' });

  add('orderNormal', 'WINGMEN', 'wing', 'Order: normal', ['Digit1'], { note: 'They fly in formation and fight whoever comes near. Orders work when wingmen fly with you.' });
  add('orderAggressive', 'WINGMEN', 'wing', 'Order: aggressive', ['Digit2'], { note: 'They look for a fight, also far away from you.' });
  add('orderDefensive', 'WINGMEN', 'wing', 'Order: defensive', ['Digit3'], { note: 'They stay close and only defend.' });
  add('orderRegroup', 'WINGMEN', 'wing', 'Order: regroup', ['Digit4'], { pad: PB.orderRegroup, note: 'Everybody comes back to you.' });
  add('orderAttack', 'WINGMEN', 'wing', 'Order: attack', ['Digit5'], { pad: PB.orderAttack, note: 'Everybody leaves the formation and attacks.' });
  add('orderMine', 'WINGMEN', 'wing', 'Attack my target', ['Digit6'], { pad: PB.orderMine, note: 'They attack what you have marked or locked. Needs MORE ORDERS TO WINGMEN (in CLASSIC and MODERN).' });
  add('orderMe', 'WINGMEN', 'wing', 'Protect me', ['Digit7'], { pad: PB.orderMe, note: 'They go for whoever attacks you. Needs MORE ORDERS TO WINGMEN.' });
  add('orderMother', 'WINGMEN', 'wing', 'Protect the mothership', ['Digit8'], { note: 'They guard the ship that must live in this mission. Needs MORE ORDERS TO WINGMEN.' });
  add('orderHold', 'WINGMEN', 'wing', 'Hold fire', ['Digit0'], { note: 'They do not shoot until the next order. Needs MORE ORDERS TO WINGMEN.' });

  add('eyes', 'VIEW', 'flight', 'Eyes on the target', ['KeyT'], { note: 'Hold it: you look at your target while the ship flies on. Let go and you look ahead again.' });
  add('rearView', 'VIEW', 'flight', 'Look behind', ['KeyY'], { mouse: 'middle button', stick: 'LB, held', note: 'Hold it: you see what is behind you, and one line says who sits there. The ship flies on.' });
  add('camera', 'VIEW', 'flight', 'Change camera', ['KeyC'], { tdo: 'C', note: 'From behind the ship, or from the cockpit.' });
  add('cockpitLook', 'VIEW', 'flight', 'Cockpit look', ['Digit9'], { note: 'Steps through the looks of the cockpit. The page COCKPIT of the options shows them all.' });
  add('map', 'VIEW', 'flight', 'Tactical map', ['KeyM'], { tdo: 'P', note: 'The whole planet with targets, fighters and the mothership. The game waits while it is open.' });
  add('minimap', 'VIEW', 'flight', 'Minimap', ['KeyK'], { note: 'Shows or hides the small round map.' });
  add('recipes', 'VIEW', 'flight', 'Recipe book', ['KeyR'], { note: 'Which crystals give which bonus.' });
  add('pause', 'VIEW', 'flight', 'Game menu', ['Escape'], { tdo: 'X', fixed: true, note: 'Stops the game and opens the menu. Esc cannot be changed.' });
  add('controls', 'VIEW', 'any', 'Controls and options', ['KeyH'], { note: 'Opens this page. The game waits.' });
  add('sound', 'VIEW', 'any', 'Sound on / off', ['KeyV'], { note: 'The volumes are on the SOUND page.' });
  add('quality', 'VIEW', 'any', 'Graphics quality', ['KeyO'], { note: 'Low, high, ultra.' });
  add('bloom', 'VIEW', 'any', 'Bloom', ['KeyG'], { note: 'The glow around bright lights.' });
  add('shadows', 'VIEW', 'any', 'Shadows', ['KeyN'], { note: 'Shadows on or off.' });
  add('photo', 'VIEW', 'any', 'Photo', ['KeyJ'], { note: 'Saves the picture without any text as a large PNG file.' });
  add('photoMode', 'VIEW', 'any', 'Photo mode', ['KeyP'], { note: 'Time stands still and you move the camera: lens, light, blur, and a picture in full quality.' });
  add('clip', 'VIEW', 'any', 'Save a clip', ['F8'], { note: 'Saves the last 15 to 30 seconds as a film. First turn CLIPS on (OPTIONS, page GRAPHICS).' });
  add('shipSize', 'VIEW', 'flight', 'Ship size', ['KeyL'], { note: 'The original size, or a smaller ship.' });
  add('invert', 'VIEW', 'flight', 'Turn pitch round', ['KeyI'], { note: 'Swaps nose up and nose down.' });

  add('battleNext', 'WATCHING A BATTLE', 'battle', 'Next ship', ['ArrowRight'], { pad: [15], note: 'The camera follows the next ship.' });
  add('battlePrev', 'WATCHING A BATTLE', 'battle', 'Previous ship', ['ArrowLeft'], { pad: [14], note: 'The camera goes back to the ship before.' });
  add('battleView', 'WATCHING A BATTLE', 'battle', 'Change view', ['KeyC'], { pad: [4], note: 'Another view of the same ship.' });
  add('battleFree', 'WATCHING A BATTLE', 'battle', 'Free camera', ['KeyF'], { pad: [3], note: 'Fly the camera yourself, as in OBSERVER: see the keys below. Press again to go back to the ship.' });
  add('battleAuto', 'WATCHING A BATTLE', 'battle', 'Automatic camera', ['KeyR'], { pad: [5], note: 'The camera chooses its ships by itself again.' });
  add('battleMarks', 'WATCHING A BATTLE', 'battle', 'Marks', ['KeyB'], { pad: [2], note: 'Brackets with name, distance and shields around the ships, and the names of bases and guns.' });
  add('battleHide', 'WATCHING A BATTLE', 'battle', 'Hide all text', ['KeyT'], { pad: [8], note: 'Nothing but the picture, for a film or a photo. Press again to bring the text back.' });
  add('battleJoin', 'WATCHING A BATTLE', 'battle', 'Join the battle', ['Enter'], { pad: [0], note: 'Puts you in a ship on the friendly side.' });
  add('battleMenu', 'WATCHING A BATTLE', 'battle', 'Battle menu', ['Escape'], { pad: [1, 9], fixed: true, note: 'Stops the battle and opens the menu. Esc cannot be changed.' });

  add('obsForward', 'OBSERVER', 'observer', 'Forward', ['KeyW'], { stick: 'left stick', note: 'Flies the camera to where it looks.' });
  add('obsBack', 'OBSERVER', 'observer', 'Back', ['KeyS'], { stick: 'left stick', note: 'Flies the camera backwards.' });
  add('obsLeft', 'OBSERVER', 'observer', 'Left', ['KeyA'], { stick: 'left stick', note: 'Moves the camera to the left.' });
  add('obsRight', 'OBSERVER', 'observer', 'Right', ['KeyD'], { stick: 'left stick', note: 'Moves the camera to the right.' });
  add('obsUp', 'OBSERVER', 'observer', 'Up', ['KeyE'], { pad: [7], note: 'Lifts the camera.' });
  add('obsDown', 'OBSERVER', 'observer', 'Down', ['KeyQ'], { pad: [6], note: 'Lowers the camera. It stops above the ground.' });
  add('obsFast', 'OBSERVER', 'observer', 'Faster', ['ShiftLeft', 'ShiftRight'], { pad: [10], note: 'Hold it to fly four times as fast.' });
  add('obsSpeed', 'OBSERVER', 'observer', 'Speed', [], { fixed: true, mouse: 'wheel', pad: [12, 13], stick: 'cross up, down', note: 'Sets how fast the camera flies. While it follows a ship: how near it is.' });
  add('obsLook', 'OBSERVER', 'observer', 'Look around', [], { fixed: true, mouse: 'move', stick: 'right stick', note: 'The mouse turns the camera. Esc lets the mouse go.' });
  add('obsFollow', 'OBSERVER', 'observer', 'Follow a ship', [], { fixed: true, mouse: 'left button', pad: [11], note: 'A click on a ship: the camera flies behind it. With a gamepad it is the ship in the middle of the picture. Fly on, and it lets go.' });

  add('menuMove', 'MENUS', 'menu', 'Choose, change', ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], { fixed: true, mouse: 'move', stick: 'left stick, cross', note: 'Up and down choose, left and right change a value or a page. These stay as they are.' });
  add('menuOk', 'MENUS', 'menu', 'Select', ['Enter'], { fixed: true, mouse: 'left button', pad: [0], note: 'This stays as it is.' });
  add('menuBack', 'MENUS', 'menu', 'Back', ['Escape'], { fixed: true, pad: [1], note: 'This stays as it is.' });

  add('god', 'DEBUG', 'flight', 'God mode', ['F4'], { note: 'Works always, also without the debug panel. You take no damage. Changes the setting for the kind of flight you are in: free roam, mission or battle.' });
  add('refill', 'DEBUG', 'debug', 'Refill', ['KeyY'], { note: 'Full shields and some of every weapon.' });
  add('crystals', 'DEBUG', 'debug', 'Get a crystal', ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8'], { fixed: true, show: '1 – 8', note: 'Puts a crystal into the rack, one colour per number. These keys stay as they are.' });
  add('overlay', 'DEBUG', 'any', 'Debug panel', ['F3'], { note: 'Position, frame rate and other numbers. The other keys of this group work only while it is open.' });
  add('freeCam', 'DEBUG', 'debug', 'Free camera', ['Backquote'], { note: 'The ship stops and you fly the camera. Press again to go back.' });
  add('topView', 'DEBUG', 'debug', 'View from above', ['KeyT'], { note: 'The whole map from straight above.' });
  add('prevMap', 'DEBUG', 'debug', 'Previous map', ['BracketLeft'], { note: 'Free roam only.' });
  add('nextMap', 'DEBUG', 'debug', 'Next map', ['BracketRight'], { note: 'Free roam only.' });
  add('objects', 'DEBUG', 'debug', 'Hide buildings', ['KeyP'], { note: 'Shows the bare ground.' });
  add('palette', 'DEBUG', 'debug', 'Map colours', ['F8'], { note: 'Paints the ground by its height.' });
  add('testFx', 'DEBUG', 'debug', 'Test explosion', ['F9'], { note: 'An explosion ahead of you that breaks nothing.' });

  // what a finger does for it (sf_touch.js): the word on the glass, or how one says it; a sentence of its own where the key's does not fit; held: a long press.
  // What is not here has no place on the glass: the pause menu and the options have it
  const TOUCH = {
    pitchDown: ['the stick down', 'The ship flies where your thumb points: down is a dive. PITCH above turns it round.'], pitchUp: ['the stick up', 'The ship flies where your thumb points: up is a climb. PITCH above turns it round.'],
    rollLeft: ['the stick left', 'Hold it there and the ship goes on turning. Let go and it flies straight on.'], rollRight: ['the stick right', 'Hold it there and the ship goes on turning. Let go and it flies straight on.'],
    thrust: ['the lever', 'Your speed. The lever stays where you leave it, also when you lift your thumb.'], brake: ['the lever right down', 'Pull the lever to its lowest end: the ship brakes for as long as your thumb stays there.'],
    fire: ['FIRE'], nextWeapon: ['WEAPON', 'Takes the next weapon you have ammunition for. The button shows which one you have now, and how much is left.'], ecm: ['ECM', 'Destroys every missile and mine in the air, your own too. On a phone the button comes when a missile is on its way to you.'],
    cycleTarget: ['TARGET', 'A tap takes the next target near your nose. It stays yours until it is gone, and your missiles lock on to it. Works in MODERN.'], eyes: ['TARGET', 'Keep your thumb on it: you look at your target while the ship flies on. Works in MODERN.', true],
    rearView: ['the eye', 'Keep your thumb on it: you see what is behind you, and the ship flies on. A tablet has a button of its own for it.', true], camera: ['the eye', 'A tap: from behind the ship, or from the cockpit.'],
    map: ['a tap on the round map'], recipes: ['a tap on the crystals', 'Which crystals give which bonus. The four places are at the lower edge of the display.'], pause: ['the two bars', 'Stops the game and opens the menu.'], controls: ['the two bars', 'This page is in the pause menu.'],
    battleNext: ['SHIP \u25b8'], battlePrev: ['\u25c2 SHIP'], battleView: ['VIEW'], battleFree: ['FREE CAMERA', 'Fly the camera yourself: the left thumb flies it, the right one turns it.'], battleAuto: ['AUTOMATIC'], battleMarks: ['MARKS'],
    battleHide: ['HIDE ALL', 'Nothing but the picture, for a film or a photo. A tap brings the text back.'], battleJoin: ['JOIN'], battleMenu: ['MENU', 'Stops the battle and opens the menu.'],
    obsForward: ['the stick'], obsBack: ['the stick'], obsLeft: ['the stick'], obsRight: ['the stick'], obsLook: ['the right thumb', 'Slide it over the picture and the camera turns.'],
  };
  for (const id in TOUCH) { const a = BY[id], t = TOUCH[id]; a.touch = t[0]; a.touchNote = t[1] || ''; a.touchHeld = !!t[2]; }

  // ---- names of keys. The browser knows what is printed on them (QWERTZ, AZERTY ...); without that, the US names
  const NAMES = { Space: 'Space', Tab: 'Tab', Enter: 'Enter', NumpadEnter: 'Num Enter', Escape: 'Esc', Backspace: 'Backspace', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: '\'', Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<',
    Home: 'Home', End: 'End', PageUp: 'Page Up', PageDown: 'Page Down', Insert: 'Insert', Delete: 'Delete', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .' };
  const PRINTED = /^(Key[A-Z]|Backquote|Minus|Equal|Bracket(Left|Right)|Backslash|Semicolon|Quote|Comma|Period|Slash|IntlBackslash)$/;
  let layout = null;
  function codeLabel(code) {
    if (layout && PRINTED.test(code)) { const c = layout.get(code); if (c && c.trim()) return c.toUpperCase(); }
    if (Object.prototype.hasOwnProperty.call(NAMES, code)) return NAMES[code];
    const m = /^(?:Key([A-Z])|Digit(\d)|Numpad(\d)|(F\d{1,2}))$/.exec(code); if (!m) return null;
    return m[1] || m[2] || (m[3] ? 'Num ' + m[3] : m[4]);
  }
  const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'cross up', 'cross down', 'cross left', 'cross right'];

  // ---- keys that are refused, with the reason a player reads
  const KEEP = { Escape: 'Esc always opens and closes the menu.', F1: 'F1 opens the help of the browser.', F5: 'F5 loads the page again.', F6: 'F6 jumps to the address line.', F7: 'F7 belongs to the browser.', F10: 'F10 opens the menu of the browser.',
    F11: 'F11 is the full screen of the browser.', F12: 'F12 opens the tools of the browser.', CapsLock: 'Caps Lock switches on and off and cannot be held.', NumLock: 'Num Lock switches on and off and cannot be held.', ScrollLock: 'This key cannot be held.', Pause: 'This key cannot be held.', PrintScreen: 'This key takes a picture of the screen.' };
  function why(code) {
    if (/^Control/.test(code)) return 'Ctrl and W together close the browser tab.';
    if (/^(Alt|Meta|OS|ContextMenu)/.test(code)) return 'This key belongs to your computer.';
    if (Object.prototype.hasOwnProperty.call(KEEP, code)) return KEEP[code];
    return codeLabel(code) ? null : 'The game does not know this key.';
  }

  // ---- which actions are live at the same time (and so cannot share a key)
  function meet(a, b) {
    if (a === b || a.ctx === 'menu' || b.ctx === 'menu') return false;
    if ((a.ctx === 'debug') !== (b.ctx === 'debug')) return a.id === 'overlay' || b.id === 'overlay';      // (the open panel decides whose key it is; its own key stays its own)
    const w = (x) => x.ctx === 'battle' || x.ctx === 'observer';
    return a.ctx === 'any' || b.ctx === 'any' || w(a) === w(b);
  }
  const taken = (id, code) => T.filter((b) => meet(BY[id], b) && b.keys.indexOf(code) >= 0).map((b) => b.id);

  const subs = [];
  const changed = () => { for (const f of subs) f(); };
  const own = () => { const o = {}; for (const a of T) if (!a.fixed && a.keys.join() !== a.def.join()) o[a.id] = a.keys.slice(); return o; };
  function save() {
    const o = own(), n = Object.keys(o).length;
    try { if (n) root.localStorage.setItem(STORE, JSON.stringify(o)); else root.localStorage.removeItem(STORE); } catch (e) { /* file:// may refuse */ }
    changed();
  }
  // what was saved: only known actions and usable keys; two actions on one key go back to their defaults
  function load(o) {
    if (o && typeof o === 'object') for (const a of T) {
      const v = Object.prototype.hasOwnProperty.call(o, a.id) ? o[a.id] : null; if (a.fixed || !Array.isArray(v)) continue;
      a.keys = v.filter((c, i) => typeof c === 'string' && !why(c) && v.indexOf(c) === i).slice(0, 2);
    }
    for (let round = 0; round < 3; round++) {
      let bad = false;
      for (const a of T) for (const c of a.keys) for (const id of taken(a.id, c)) { bad = true; if (round < 2) { if (!a.fixed) a.keys = a.def.slice(); if (!BY[id].fixed) BY[id].keys = BY[id].def.slice(); } }
      if (!bad) return;
    }
    for (const a of T) a.keys = a.def.slice();
  }

  // Ctrl still brakes where it can do no harm: in the node tests, and in the full screen of a browser that hands Ctrl+W to
  // the page (SF.keymap.locked, set by the page's full screen switch)
  const ctrlBrakes = () => M.locked || typeof document === 'undefined';

  const M = SF.keymap = {
    actions: T, locked: false, panel: false,          // panel: the debug panel is open
    fingers: false,                                   // somebody flies with fingers: the words are those of the glass (sf_touch.js sets it and says told())
    told: changed,
    get: (id) => BY[id] || null,
    keys: (id) => (BY[id] ? BY[id].keys.slice() : []),
    is(id, code) { const a = BY[id]; return !!a && a.keys.indexOf(code) >= 0; },
    down(id, input) {
      const a = BY[id]; if (!a) return false;
      for (const c of a.keys) if (input.isDown(c) && !(M.panel && a.ctx !== 'debug' && T.some((b) => b.ctx === 'debug' && b.keys.indexOf(c) >= 0))) return true;
      return id === 'brake' && ctrlBrakes() && !!(input.isDown('ControlLeft') || input.isDown('ControlRight'));
    },
    codeLabel,
    // for a prompt: the first key, short (either Shift is just Shift)
    label(id) { const a = BY[id]; if (!a) return ''; if (M.fingers && a.touch) return a.touch; if (a.show) return a.show; return a.keys.length ? codeLabel(a.keys[0]).replace(/^(Left|Right) /, '') : 'no key'; },
    labels(id, sep) { const a = BY[id]; if (!a) return ''; if (M.fingers && a.touch) return a.touch; if (a.show) return a.show; const l = a.keys.map((c) => codeLabel(c)); return l.join() === 'Left Shift,Right Shift' ? 'Shift' : l.join(sep || ' / ') || 'no key'; },
    padLabel: (id) => { const a = BY[id]; return a ? a.stick || a.pad.map((b) => PAD_NAMES[b]).join(' / ') : ''; },
    mouseLabel: (id) => (BY[id] && BY[id].mouse) || '',
    touchLabel: (id) => { const a = BY[id]; return a && a.touch ? a.touch + (a.touchHeld ? ', held' : '') : ''; },
    // a text with {actions}, before the words go in, for whoever reads it. Fingers: a sentence about a key that the glass has not goes ('' when nothing is left), the
    // orders to the wingmen are in the pause menu, and a sentence begins with a capital letter
    speak(s) {
      if (!M.fingers || String(s).indexOf('{') < 0) return String(s); let orders = false;
      const fits = (q) => (q.match(/\{\w+\}/g) || []).every((k) => { const a = BY[k.slice(1, -1)]; if (a && a.group === 'WINGMEN') orders = true; return !a || !!a.touch; });
      let r = String(s).split('  \u00b7  ').map((p) => (p.match(/[^.]+(?:\.(?!\s|$)[^.]*)*(?:\.\s*|$)/g) || []).filter(fits).join('').trim()).filter(Boolean).join('  \u00b7  ');
      if (orders) r += (r ? ' ' : '') + 'Orders to your wingmen: the pause menu, SQUADRON.';
      return r.replace(/(^|\. |  \u00b7  )\{(\w+)\}/g, '$1{+$2}');
    },
    word: (id, up) => { const t = M.labels(id); return up ? t.charAt(0).toUpperCase() + t.slice(1) : t; },      // up: {+action}, the first word of a sentence
    padButtons: (id) => (BY[id] ? BY[id].pad : []),
    find: (code) => T.filter((a) => a.keys.indexOf(code) >= 0).map((a) => a.id),
    owns: (code) => T.some((a) => a.ctx !== 'menu' && a.keys.indexOf(code) >= 0),
    why, taken,
    set(id, code, slot) {
      const a = BY[id]; if (!a || a.fixed) return { ok: false, why: 'This key stays as it is.' };
      const w = why(code); if (w) return { ok: false, why: w };
      const t = taken(id, code); if (t.length) { const f = t.find((k) => BY[k].fixed); return f ? { ok: false, why: codeLabel(code) + ' stays with ' + BY[f].name + '.' } : { ok: false, taken: t }; }
      slot = slot === 1 && a.keys.length ? 1 : 0;
      const at = a.keys.indexOf(code), old = a.keys[slot]; if (at >= 0 && at !== slot) { if (old != null) a.keys[at] = old; else a.keys.splice(at, 1); }
      a.keys[slot] = code; save(); return { ok: true };
    },
    // the two change places; an action that cannot take the old key is left without this one
    swap(id, code, slot) {
      const a = BY[id]; if (!a || a.fixed || why(code)) return { ok: false };
      const old = a.keys[slot === 1 && a.keys.length ? 1 : 0], others = taken(id, code).map((k) => BY[k]); if (others.some((b) => b.fixed)) return { ok: false };
      for (const b of others) b.keys.splice(b.keys.indexOf(code), 1);
      const r = M.set(id, code, slot); if (!r.ok) return r;
      if (old) for (const b of others) if (b.keys.indexOf(old) < 0 && !taken(b.id, old).length) b.keys.unshift(old);
      save(); return { ok: true, without: others.filter((b) => !b.keys.length).map((b) => b.id) };
    },
    clear(id, slot) { const a = BY[id]; if (!a || a.fixed || a.keys.length < 2) return false; a.keys.splice(slot === 1 ? 1 : 0, 1); save(); return true; },
    isDefault: (id) => (id ? BY[id].keys.join() === BY[id].def.join() : T.every((a) => a.keys.join() === a.def.join())),
    reset(id) {
      if (id && BY[id]) { const a = BY[id]; for (const c of a.def) for (const k of taken(id, c)) if (!BY[k].fixed) BY[k].keys = BY[k].def.slice(); a.keys = a.def.slice(); load(null); } else for (const a of T) a.keys = a.def.slice();
      save();
    },
    // the changed keys; the same out of somebody's text (nothing changes yet); and all keys as in such a list (a loaded save: sf_save.js)
    changed: own,
    clean(o) { const was = T.map((a) => a.keys); for (const a of T) a.keys = a.def.slice(); load(o); const r = own(); T.forEach((a, i) => { a.keys = was[i]; }); return r; },
    put(o) { for (const a of T) a.keys = a.def.slice(); load(o); save(); },
    load, onChange: (f) => { subs.push(f); },
    // for code that asks for the default keys (sf_freecam.js, sf_assist.js): 'KeyW' answers for whatever flies nose down now
    asDefaults(input) {
      const at = {}; for (const a of T) if (a.ctx === 'flight') a.def.forEach((c, i) => { at[c] = [a, i]; });
      return { isDown: (c) => { const q = at[c]; if (!q) return input.isDown(c); const k = q[0].keys[q[1]]; return !!k && input.isDown(k); } };
    },
  };

  let saved = null; try { saved = JSON.parse(root.localStorage.getItem(STORE) || 'null'); } catch (e) { saved = null; }
  load(saved);
  const kb = root.navigator && root.navigator.keyboard;
  if (kb && kb.getLayoutMap && typeof document !== 'undefined') kb.getLayoutMap().then((m) => { layout = m; changed(); }, () => { /* the US names stay */ });
})(typeof window !== 'undefined' ? window : globalThis);
