// node tests/menu_test.js — the menu (T-046, T-047, T-048) without a browser: the option rows, the texts, the help pages, the
// migration of saved options, saved battles, and that no old setting or text got lost with the H drawer. A stub DOM is
// enough: the pages are strings. The table of keys itself is tested by tests/controls_test.js.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passes = 0, fails = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL ' + msg); } };

const store = {}, node = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, setAttribute() {}, innerHTML: '', textContent: '', className: '' });
const c = { console, Math, performance, setTimeout, clearTimeout, setInterval: () => 0, URLSearchParams, localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
  document: Object.assign(node(), { createElement: node, getElementById: () => null, body: node(), documentElement: node(), hidden: false }), navigator: {}, addEventListener() {}, requestAnimationFrame: () => 0, location: { href: 'http://x/?map=1#2' } };
c.globalThis = c; c.window = c; c.self = c; vm.createContext(c);
const html = read('demo/index.html'), srcs = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]);
const NEED = ['maps/index.js', 'js/sf_core.js', 'js/sf_version.js', 'js/sf_keys.js', 'js/sf_options.js', 'js/sf_crystals.js', 'js/sf_hangar.js', 'data/missions.js', 'js/sf_panels.js', 'js/sf_briefs.js', 'js/sf_briefs_space.js', 'js/sf_battle_cfg.js', 'js/sf_help.js', 'data/menu_pictures.js', 'js/sf_frontend.js', 'js/sf_menu_title.js', 'js/sf_menu_options.js', 'js/sf_menu_battle.js', 'js/sf_menu_ship.js', 'js/sf_menu_free.js'];
for (const f of srcs.filter((s) => NEED.includes(s) || /^js\/sf_(tables|fixed|world|weapons|ships|player|mission)\.js$/.test(s))) vm.runInContext(read('demo/' + f), c, { filename: f });
for (const f of NEED) ok(srcs.includes(f), 'index.html loads ' + f);
c.SF.crystalSvg = () => '<svg></svg>';      // (the drawing is in a file that needs three.js)
const SF = c.SF, rows = SF.OPTION_PAGES.flatMap((p) => p.rows);

// ---- every setting: one row, a text, a default, values that go round
ok(SF.OPTION_PAGES.map((p) => p.name).join() === 'GAME,GRAPHICS,COCKPIT,SOUND,CONTROLS,ADVANCED', 'the six pages');
ok(new Set(rows.map((r) => r.id)).size === rows.length, 'no setting stands on two rows');
for (const p of SF.OPTION_PAGES) ok(p.text && p.text.length > 15, 'the page ' + p.name + ' has a text');
for (const r of rows) {
  ok(r.name && r.text && r.text.length > 20 && /[.!]$/.test(r.text), r.id + ' has a text in whole sentences');
  ok(!/\b(SF|opts|tick|ticks|fn|bool|undefined|NaN)\b/.test(r.text + (r.was || '')), r.id + ': no internal words');
  for (const m of (r.text + (r.was || '')).matchAll(/\{(\w+)\}/g)) ok(SF.keymap.get(m[1]), r.id + ' names the action ' + m[1]);
  if (r.act) continue;
  const d = SF.optionDefault(r.id); ok(d !== undefined && SF.optionLabel(r.id, d) && !/undefined/.test(SF.optionLabel(r.id, d)), r.id + ' has a default: ' + SF.optionLabel(r.id, d));
  if (r.values) { let v = d; const seen = []; for (let i = 0; i < 20; i++) { v = SF.optionStep(r.id, v, 1); seen.push(v); } ok(seen.includes(d) && new Set(seen).size >= 2, r.id + ' steps through its values'); }
}
for (const k of Object.keys(SF.OPTION_DEFAULTS)) ok(rows.some((r) => r.id === k), 'the saved setting ' + k + ' can be reached in the menu');
for (const k of Object.keys(SF.GAMEPLAY_PRESETS.modern)) ok(rows.some((r) => r.id === k), 'the switch ' + k + ' of the presets is on a page');

// ---- defaults (2026-12-22) and what a visitor of an older version keeps
const D = SF.OPTION_DEFAULTS;
ok(D.gameplay === 'modern' && D.god === true && D.godMission === false && D.godBattle === false && D.armour === 'weak' && D.fighters === true && D.grade === 'classic' && D.fps === true && D.cockpit === 'glass' && D.battleCam === 'calm' && SF.detectGameplayPreset(D) === 'modern', 'the defaults of the page');
const O = (s) => SF.optionsFrom(s);
ok(O(null).god === true && O(null).godMission === false && O(null).fighters === true, 'nobody was here: the new defaults');
ok(O({ god: true, armour: 'weak' }).godMission === true && O({ armour: 'weak' }).godMission === true && O({ god: false }).godMission === false, 'saved options keep god mode as it was, in missions too');
ok(O({ god: true }).fighters === false && O({ fighters: true }).fighters === true, 'and the fighters of free roam');
ok(O({ god: true, godMission: false }).godMission === false, 'a new saved choice counts');
ok(O({ gameplay: '<b>', sens: 'x', armour: 7, volAll: 1e9, evil: 1 }).gameplay === 'classic' && O({ v: 2, gameplay: '<b>' }).gameplay === 'modern' && O({ sens: 'x' }).sens === 1 && !('evil' in O({ evil: 1 })) && O({ volAll: 1e9 }).volAll <= 100, 'bad values do not get in');

// version 2 (T-050 to T-055): the choice stays, CLASSIC is the smooth one now, a mix stays a mix, the frame rate comes on once
{
  const old = { sweptHits: false, fittedHitbox: false, playerDamageScale: 1, shieldRegenScale: 1, fixSurvivalBug: false, missileGuidance: false, stickyLock: false, seaTakeoff: false, fineControl: false, agileTurn: false, highGrip: false, softBounce: false, autoLevel: false, predictiveMouse: false, proStickPad: false, hitDirection: false, pullUpWarn: false, firingMarkers: false, targetInfo: false, impactPipper: false, god: true, godMission: false, fighters: true, fps: false };
  const c1 = O(Object.assign({}, old, { gameplay: 'classic' })); ok(c1.gameplay === 'classic' && c1.smoothSteer && c1.softMouse && !c1.easyTurn && c1.keepShip && c1.fps, 'a saved CLASSIC is the smooth CLASSIC');
  const m1 = O({ gameplay: 'modern', autoLevel: true, sens: 1.4 }); ok(m1.gameplay === 'modern' && m1.easyTurn && m1.sens === 1.4, 'a saved MODERN is today\'s MODERN');
  const x1 = O(Object.assign({}, old, { gameplay: 'custom', stickyLock: true, targetInfo: true })); ok(x1.gameplay === 'custom' && x1.stickyLock && x1.targetInfo && !x1.sweptHits && x1.smoothSteer && !x1.easyTurn, 'a saved mix keeps its switches and gets the smooth steering');
  ok(O({ v: 2, gameplay: 'original', smoothSteer: false }).gameplay === 'original' && O({ v: 2, gameplay: 'original' }).keepShip === false, 'ORIGINAL 1995 stays'); ok(O({ v: 2, gameplay: 'modern', fps: false }).fps === false, 'after that the player\'s frame rate choice counts');
  ok(SF.cockpitFor('original', 'glass') === 'cabin' && SF.cockpitFor('modern', 'cabin') === 'glass' && SF.cockpitFor('original', 'slim') === 'slim', 'the old cabin goes with ORIGINAL 1995');
}

// ---- nothing of the old drawer and options page is lost
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ');
const pages = Object.fromEntries(SF.HELP_PAGES.map((p) => [p.id, p.html()])), all = text(Object.values(pages).join(' '));
ok(SF.HELP_PAGES.map((p) => p.id).join() === 'fly,weapons,crystals,missions,battles,hud,how,debug,about', 'the help pages, player first');
for (const h of ['THE WORLD', 'FLIGHT', 'CARVING', 'DESTRUCTION', 'CRYSTALS', 'WEAPONS', 'ENEMY FIRE', 'ENEMY FIGHTERS', 'HITS', 'LOCK-ON', 'DEATH', 'RANDOMNESS', 'INVENTED', 'MISSIONS']) ok(pages.how.includes('<h3>' + h + '</h3>'), 'HOW IT WORKS has ' + h);
ok(SF.CRYSTAL_AWARDS.length === 21 && SF.CRYSTAL_AWARDS.every((a) => pages.crystals.includes(a.name)), 'the recipe book: all 21 recipes');
ok(!/undefined|NaN|\{\w+\}/.test(all), 'no hole in the help texts');
for (const a of SF.keymap.actions.filter((x) => x.group !== 'MENUS')) ok(all.includes(a.name), 'the help lists: ' + a.name);
for (const a of SF.keymap.actions) ok(a.note && a.note.length > 8, 'the action ' + a.id + ' has a text');
ok(['checkTopView', 'seamError', 'slopeCheck'].every((s) => SF.debugKeys().includes(s) && all.includes(s)), 'the console helpers are named');
ok(/docking/i.test(all) && /bay between her engines/.test(all) && /frames of light/.test(all), 'docking is explained');
for (const p of ['up', 'down', 'left', 'right', 'A', 'B', 'C', 'L', 'R', 'P', 'X']) ok(SF.padSvg().includes('data-pad="' + p + '"') && SF.keymap.actions.some((a) => a.tdo === p), 'the 3DO pad: ' + p);
for (const m of ['move', 'left button', 'wheel', 'right button']) ok(SF.mouseSvg().includes('data-mouse="mouse:' + m + '"') && SF.keymap.actions.some((a) => a.mouse === m && a.group !== 'MENUS'), 'the mouse: ' + m);
for (const a of SF.keymap.actions.filter((x) => x.mouse && x.group !== 'MENUS')) ok(new RegExp('data-mouse="[^"]*\\b' + a.id + '\\b').test(SF.mouseSvg()), 'the drawing of the mouse knows ' + a.id);
// ABOUT (T-055): what is ours, what is converted, no connection, and links that open in a new window
ok(/our own work/.test(pages.about) && /No 3D model, picture, sound or briefing of the original/.test(pages.about) && /maps, the object data, the mission data and the mission titles are converted/.test(pages.about) && /no connection with/.test(pages.about), 'ABOUT says what is ours and what is not');
const HERE = ['https://github.com/idlebg/StarfighterWebGL', 'https://github.com/trapexit/3do-star-fighter', 'https://idlebg.com', 'https://x.com/idlebg', 'https://github.com/idlebg', 'https://huggingface.co/FFusion', 'https://civitai.com/user/idle'];
for (const u of HERE) ok(pages.about.includes('<a href="' + u + '" target="_blank" rel="noopener"'), 'ABOUT links to ' + u); ok((pages.about.match(/<a href=/g) || []).length === HERE.length, 'and to nothing else'); ok(pages.about.includes(SF.VERSION.number) && pages.about.includes(SF.VERSION.day), 'ABOUT names the version');
ok(!/ui-drawer|toggleDrawer/.test(['sf_ui', 'sf_main', 'sf_panels'].map((f) => read('demo/js/' + f + '.js')).join('') + read('demo/css/sf_ui.css')), 'the H drawer is gone');

// ---- the pages themselves: made of strings, whatever is in the browser's storage or in a link
const f = Object.create(SF.FrontEnd.prototype), EVIL = '<img src=x onerror=alert(1)>"\'';
f.progress = { done: {} }; f.level = 0; f.data = {}; f.ask = null; f.items = () => []; f.el = c.document.createElement('div');
f.h = { options: () => Object.assign({}, SF.OPTION_DEFAULTS, { quality: 'high', fullscreen: false, soundSet: 'studio' }), ship: () => ({ ship: SF.hangar.bare(), flying: false, on: true }) };
for (const s of ['first', 'title', 'missions', 'battle', 'battleown']) ok(/data-act/.test(f['h_' + s]()) && !/undefined|NaN/.test(f['h_' + s]()), 'the page ' + s);
// the first screen (T-055, T-068): four ways to fly with a picture of the game each, MODERN chosen, graphics and sound, a button; again with what counts now
{
  const f1 = Object.create(SF.FrontEnd.prototype), set = []; let o = Object.assign({}, SF.OPTION_DEFAULTS, { quality: 'high', soundSet: 'studio' }); f1.ask = null; f1.items = () => []; f1.el = c.document.createElement('div'); f1.screen = 'first'; f1.redraw = () => {}; f1.setFocus = () => {}; f1.show = (n) => { f1.shown = n; };
  f1.h = { options: () => o, setOption: (k, v) => { set.push(k + '=' + v); }, keepOptions: () => set.push('keep') }; f1.data = {}; let h = f1.h_first(); const on = (x) => [...x.matchAll(/data-pick="(\w+)" class="sf-on"/g)].map((m) => m[1]).join();
  ok(/sf-card sf-on sf-first" role="button" data-act="first:modern"/.test(h) && ['classic', 'cockpit', 'original'].every((k) => h.includes('data-act="first:' + k + '"')) && (h.match(/<img class="sf-art" alt="" src="data:image\/jpeg;base64,/g) || []).length === 4 && !/pick:god/.test(h) && /recommended/.test(h) && /try this next/.test(h) && /ORIGINAL 1995/.test(h) && on(h) === 'high,studio' && /data-act="go"/.test(h), 'the first screen: ' + on(h));
  f1.moreFirst('go'); ok(set.join() === 'gameplay=modern,view=chase,keep' && f1.shown === 'title', 'straight on: MODERN from behind: ' + set); set.length = 0;
  f1.data = {}; f1.h_first(); f1.n_first(1, 'first:modern'); f1.n_first(-1, 'pick:quality'); f1.n_first(-1, 'pick:sound'); h = f1.h_first(); ok(f1.data.pick.card === 'cockpit' && on(h) === 'low,off', 'left and right change what is chosen: ' + on(h)); ok(!set.length, 'nothing happens before the button');
  f1.moreFirst('go'); ok(set.join() === 'gameplay=modern,view=cockpit,quality=low,sound=false,keep', 'MODERN COCKPIT starts inside: ' + set); set.length = 0;
  o = Object.assign({}, o, { gameplay: 'custom', sound: false }); f1.data = { again: true }; h = f1.h_first(); ok(!/sf-card sf-on/.test(h) && /You fly your own mix now/.test(h) && /DONE/.test(h) && on(h) === 'high,off', 'again: what counts now'); f1.moreFirst('go'); ok(set.join() === 'keep', 'and DONE without a change changes nothing: ' + set); set.length = 0;
  o = Object.assign({}, o, { gameplay: 'classic', view: 'cockpit' }); f1.data = { again: true }; h = f1.h_first(); ok(f1.data.pick.card === 'classic', 'CLASSIC'); f1.moreFirst('go'); ok(set.join() === 'keep', 'CLASSIC keeps its view'); set.length = 0;
  o = Object.assign({}, o, { gameplay: 'original', view: 'chase' }); f1.data = { again: true }; f1.h_first(); ok(f1.data.pick.card === 'original', 'ORIGINAL 1995 is a card of its own'); o = Object.assign({}, o, { gameplay: 'modern' }); f1.data = {}; f1.h_first(); f1.n_first(-1, 'first:classic'); f1.moreFirst('go'); ok(set.join() === 'gameplay=original,view=chase,keep', 'and can be chosen, left of the first is the last: ' + set);
}
ok(/data-act="save"/.test(f.h_title()) && /data-act="setup"/.test(f.h_title()) && ['missions', 'battlemenu', 'observer', 'free', 'ship', 'options', 'help'].every((a) => f.h_title().includes('data-act="' + a + '"')), 'the title menu has them all');
{ // the way from the title into the next flight, and the list that comes back to where one was
  const T = Object.create(SF.FrontEnd.prototype), READY = SF.MISSIONS_READY, shown = []; let done = {}; const ids = () => (T.h_title().match(/data-act="([\w:]+)"/g) || []).map((x) => x.slice(10, -1));
  Object.assign(T, { screen: 'title', data: {}, level: 0, focus: 0, h: f.h, show(name, data) { shown.push([name, data]); }, items() { return ids().map((a) => ({ dataset: { act: a } })); }, setFocus(i) { this.focus = (i + ids().length) % ids().length; }, place: () => ({}) }); Object.defineProperty(T, 'progress', { get: () => ({ done }) });
  let h = T.h_title(); ok(/sf-go sf-first sf-fly" role="button" data-act="fly"><span>FIRST FLIGHT/.test(h) && !/sf-first[^>]*data-act="missions"/.test(h), 'a newcomer finds FIRST FLIGHT under his hand'); T.act('fly'); ok(shown[0][0] === 'brief' && shown[0][1].id === 'T/1' && shown[0][1].title === true, 'which shows the briefing of T/1');
  done = { 'T/1': { score: 1, ticks: 1 }, 'T/2': { score: 1, ticks: 1 }, 'H/3': { score: 1, ticks: 1 } }; h = T.h_title(); ok(/NEXT MISSION/.test(h) && h.includes('3 of ' + READY.length + ' done') && T.nextUp().id === 'T/3', 'later the first one that is not done'); T.act('missions'); ok(T.level === 0 && shown[1][0] === 'missions', 'MISSIONS opens its level');
  T.screen = 'brief'; T.data = { id: 'T/3', title: true }; T.goBack(); ok(shown[2][0] === 'title', 'Esc in that briefing goes back to the title'); T.data = { id: 'M/9' }; T.goBack(); ok(shown[3][0] === 'missions' && shown[3][1].at === 'M/9' && T.level === 2, 'and from the list back to the list');
  T.data = { at: 'M/9' }; ok(/sf-first" role="button" data-act="mission:M\/9"/.test(T.h_missions()) && (T.h_missions().match(/sf-first/g) || []).length === 1, 'with the hand on that mission'); T.level = 0; T.data = {}; ok(/sf-first" role="button" data-act="mission:T\/3"/.test(T.h_missions()), 'otherwise on the first open one');
  done = {}; for (const id of READY) done[id] = { score: 1, ticks: 1 }; ok(!/data-act="fly"/.test(T.h_title()) && /sf-first" role="button" data-act="missions"/.test(T.h_title()), 'all done: MISSIONS is the first'); T.level = 1; T.data = {}; ok((T.h_missions().match(/sf-first/g) || []).length === 1, 'and the list still has a place for the hand'); done = {};
  // the title as lines: up and down go from line to line and keep the side one is on, left and right stay inside a line
  const on = (a) => { T.screen = 'title'; T._titleX = undefined; T.focus = ids().indexOf(a); }, at = () => ids()[T.focus], go = (a, d) => { on(a); if (!T.u_title(d, a)) T.setFocus(T.focus + d); return at(); }, side = (a, d) => { on(a); T.n_title(d, a); return at(); };
  ok(go('fly', 1) === 'missions' && go('missions', 1) === 'free' && go('battlemenu', 1) === 'observer' && go('observer', 1) === 'pilot' || !ids().includes('pilot'), 'down through the tiles, on the same side'); ok(go('missions', -1) === 'fly' && go('ship', -1) === 'free' && go('options', 1) === 'fly' && ['save', 'setup', 'options', 'help'].includes(go('fly', -1)), 'up again, and round at the ends');
  ok(side('missions', 1) === 'battlemenu' && side('battlemenu', 1) === 'missions' && side('options', 1) === 'help' && side('options', -1) === 'setup' && side('fly', 1) === 'fly', 'left and right inside a line');
  ok(ids().every((a) => { let x = a; for (let i = 0; i < 12; i++) x = go(x, 1); return ids().indexOf(x) >= 0; }), 'and one never gets lost');
}
{ // what kind of flight, how hard for this ship, the story: in the list, on the title's card, in the briefing
  ok(SF.MISSIONS_READY.every((id) => SF.MISSION_KIND_NAMES.includes(SF.MISSION_KINDS[id])) && Object.keys(SF.MISSION_KINDS).length === 60, 'every mission has a kind with a sign'); const M = (id) => SF.missionById(id), H = SF.hangar, O = H.ODDS.modern, was = f.h.ship; SF.applyGameplayPreset('modern');
  ok(Object.keys(O).length > 8 && [H.ODDS.modern, H.ODDS.classic].every((T) => Object.values(T).every((t) => t.length === 5 && t.every((v, i) => v >= 0 && v <= 100 && (!i || v >= t[i - 1])))), 'the odds rise with the level of the ship'); const ship = (n) => () => ({ ship: Object.assign(H.bare(), { laser: n, shields: Math.max(1, n), engine: n, control: n }), on: true });
  f.h.ship = ship(0); ok(f.hard(M('T/1')).k === 'ok' && f.hard(M('M/9')).k === 'hard' && f.hard(M('M/1')).k === 'hard' && f.hard(M('E/14')).k === 'mid' && /Level 2 is enough/.test(f.hard(M('E/14')).text), 'for a new ship: ' + ['T/1', 'E/14', 'M/1', 'M/9'].map((id) => f.hard(M(id)).k)); f.h.ship = ship(5); ok(f.hard(M('E/14')).k === 'ok' && f.hard(M('M/1')).k === 'hard', 'a strong ship makes most of them easier; where the ship is lent it changes nothing'); f.h.ship = () => ({ ship: H.bare(), on: false }); ok(f.hard(M('M/9')) === null, 'ORIGINAL 1995 keeps no ship: no word about it'); f.h.ship = was;
  f.level = 2; f.data = {}; const l = f.h_missions(); ok((l.match(/sf-dots sf-h-hard/g) || []).length >= 3 && (l.match(/<svg class="sf-sign"/g) || []).length === 15 && !/READY/.test(l), 'the list shows sign and difficulty, and no word that says nothing');
  { const P0 = SF.pilot; SF.pilot = { medalsIn: (id) => (id === 'M/2' ? ['ACE', 'FIRST TRY'] : []) }; const q = f.h_missions(); SF.pilot = P0; ok((q.match(/class="sf-star"/g) || []).length === 1 && /data-act="mission:M\/2"[^]*?sf-med" title="ACE, FIRST TRY"/.test(q) && (q.match(/class="sf-med"/g) || []).length === 15, 'a star in the row of the mission where a medal was won'); }
  f.level = 0; { const bad = SF.MISSIONS_READY.filter((id) => { const t = f.story(M(id), 150).replace(/<[^>]+>/g, ''); return t.length < 25 || t.length > 260 || /undefined/.test(t); }); ok(!bad.length, 'every mission has a story of a sentence or two: ' + bad.map((id) => id + ' ' + f.story(M(id), 150).length)); }
  f.aidBrief = () => ''; f.aidTime = () => 1; f.data = { id: 'M/9' }; const b = f.h_brief(); ok(/sf-shipnow/.test(b) && (b.match(/sf-gauge/g) || []).length === 4 && /Very hard/.test(b) && !/undefined|NaN/.test(b), 'the briefing shows the ship beside it'); SF.applyGameplayPreset('original');
}
for (const p of SF.OPTION_PAGES) { f.data = { tab: p.id }; const h = f.h_options(); ok(p.rows.every((r) => (r.fingers === true && !h.includes('opt:' + r.id + '"')) || h.includes('opt:' + r.id + '"') || (r.id === 'cockpit' && r.values.every((v) => h.includes('data-act="look:' + v[0] + '"') && /<h2>/.test(f.i_options('look:' + v[0]))))) && !/undefined|NaN/.test(h), 'the options page ' + p.name); for (const r of p.rows) ok(!/undefined/.test(f.i_options('opt:' + r.id)), 'the text beside ' + r.id); }
f.data = { tab: EVIL }; ok(!f.h_options().includes('<img'), 'an unknown options page is the first one');
store['idleStarF.battles'] = JSON.stringify([{ name: EVIL, cfg: { map: EVIL, friend: { fighters: EVIL, type: EVIL } } }, 7, null, { name: 5 }]);
f.data = {}; const saved = f.h_battlesaved(); ok(SF.savedBattles().length === 1 && !saved.includes('<img') && saved.includes('&lt;img'), 'a saved name is shown as text');
f.typed = EVIL; ok(!f.h_battlesaved().includes('<img'), 'the name in the box too'); store['idleStarF.battles'] = '{"a":1}'; ok(SF.savedBattles().length === 0, 'a broken list is an empty one');
f.data = { winner: 'enemy', reason: 'time', seconds: 61, kills: EVIL, joined: true, left: { friend: { fighters: EVIL, big: 1 } } }; ok(!f.h_result().includes('<img') && f.h_result().includes('ENEMY SIDE WINS') && f.h_result().includes('1:01'), 'the result page');
f.data = { title: EVIL, kind: 'battle', joined: false, objective: EVIL }; ok(!f.h_pause().includes('<img') && f.h_pause().includes('data-act="join"'), 'the pause menu of a battle offers to join');
f.data.joined = true; ok(f.h_pause().includes('data-act="watch"'), 'or to watch again'); f.data = { title: '', kind: 'free' }; ok(!/data-act="(join|watch)"/.test(f.h_pause()), 'the pause menu of a flight does not');
ok(SF.briefHtml('M shows it <b>').startsWith('<kbd>M</kbd> shows it &lt;b&gt;'), 'the briefings print the key of today');
{ const map = SF.battleRandom({}), own = SF.battleConfig(map), q = SF.battleFromQuery('?' + SF.battleLink(own)); ok(JSON.stringify(q) === JSON.stringify(own), 'the link of a battle gives the same battle'); }

// ---- the SHIP page (T-051): twelve parts, a recipe each, the gems of the rack lit, cheat mode by a question, its mark
{
  const H = SF.hangar, g = Object.create(SF.FrontEnd.prototype); let ship = H.bare(), on = true; ship.rack = [0, 5, 1, 5]; ship.laser = 6; ship.xp.shields = 1;
  Object.assign(g, { ask: null, data: {}, screen: 'ship', focus: 0, redraw() {}, act(a) { this.last = a; }, h: { ship: () => ({ ship: H.copy(ship), flying: false, on }), setShip: (s) => { ship = H.clean(s); } }, progress: { done: { 'T/1': { score: 5, ticks: 1, cheat: true } } } });
  const html = () => g.h_ship(), n = (r) => (html().match(r) || []).length;
  ok(n(/data-act="part:/g) === 12 && n(/sf-gems/g) === 12 && n(/data-d=/g) === 0, 'SHIP: twelve parts with a recipe each, no - and + without cheat mode');
  ok(html().includes('3 more yellow crystals') && n(/sf-lit/g) > 0, 'what is missing, and what the rack holds already');
  ok(SF.shipRecipes.lit([5, 1, 5, 1], [0, 5, 1, 5]) === 3 && SF.shipRecipes.lit([5, 1, 5, 1], [5, 1, 5, 2]) === 0 && SF.shipRecipes.lit([0, 0, 1, 1], [3, 3, 3, 1]) === 1, 'the gems of a recipe that are in the rack, from its start');
  const all = ['laser', 'shields', 'engine', 'control', 'atg', 'ata', 'bomb', 'beam', 'multi', 'mine', 'ecm', 'pods']; ok(all.reduce((k, p) => k + SF.shipRecipes.recipes(p).length + SF.shipRecipes.recipes(p, true).length, 0) === 18, 'every recipe of a part is told: 15 and the 3 traps');
  for (const p of all) { const t = g.i_ship('part:' + p); ok(t.includes('<h2>') && !/undefined|NaN/.test(t), 'the text of ' + p); }
  ok(g.part('laser', 1) === false && ship.laser === 6, 'without cheat mode nothing changes'); g.moreShip('shipcheat'); ok(g.ask && ship.cheat === false, 'CHEAT MODE asks first'); g.ask.run(); g.ask = null; ok(ship.cheat === true && n(/data-d=/g) === 24 && html().includes('CHEAT'), 'then - and + on every part, and the mark');
  g.part('laser', 1); g.part('laser', 1); g.part('bomb', 1); g.part('pods', -1); ok(ship.laser === 7 && ship.stock.bomb === 5 && ship.pods === 0, 'one step a time, within the limits'); g.moreShip('shipfull'); ok(ship.pods === 4 && ship.control === 7 && ship.cheat, 'ALL FULL');
  g.moreShip('shipreset'); g.ask.run(); ok(JSON.stringify(ship) === JSON.stringify(H.bare()), 'RESET SHIP after a question: the basic ship, no mark'); on = false; ok(html().includes('waits for') && g.i_ship('part:laser').includes('ORIGINAL 1995'), 'ORIGINAL 1995 does not use it, and the page says so');
  on = true; ok(g.state(SF.missionById('T/1')).label.includes('CHEAT') && !g.state(SF.missionById('T/2')).label.includes('CHEAT'), 'the mission list shows the mark');
  g.record('T/1', 3, 9, false); ok(g.progress.done['T/1'].score === 3 && !g.progress.done['T/1'].cheat, 'a clean result replaces a marked one'); g.record('T/1', 99, 9, true); ok(g.progress.done['T/1'].score === 3, 'never the other way round');
  ok(SF.hangar.advice(SF.missionById('T/1')) === 0 && SF.hangar.advice(SF.missionById('M/9')) === SF.hangar.ADVICE['M/9'], 'a hard mission puts better supplies ahead');
}

// ---- the footer: the author's line, then the two sources, each once, in a new window
const foot = (/<div id="footer">[\s\S]*?<\/div>/.exec(html) || [''])[0];
ok(/^<div id="footer">made with ❤ by <a href="https:\/\/idlebg\.com" target="_blank" rel="noopener">idlebg\.com<\/a>/.test(foot), 'the footer starts as ever');
for (const u of ['https://github.com/trapexit/3do-star-fighter', 'https://github.com/idlebg/StarfighterWebGL/']) ok(foot.split('href="' + u + '" target="_blank" rel="noopener"').length === 2 && html.split(u).length === 2, 'the footer links to ' + u);
ok((foot.match(/<svg /g) || []).length === 2, 'both with the GitHub mark');

// ---- FREE ROAM: every map has its world and a name, a choice is kept clean, the hour reaches the light and never space
{
  const all = SF.allMaps(), worlds = SF.free.WORLDS; ok(all.length === 42 && all.every((m) => worlds.filter((w) => w[2](m)).length === 1), '42 maps, each in one world');
  ok(new Set(all.map((m) => SF.mapTitle(m.name))).size === 42, 'and each with a name of its own'); const C = SF.cleanFree;
  ok(C(null).map === 'ACADEMY1_BLNKBLNK' && C({ map: 'X', hour: 'soon' }).hour === null && C({ map: 'SPACE_BLANK', hour: 23 }).map === 'SPACE_BLANK' && C({ hour: 18.6 }).hour === 18.6, 'nonsense in the browser does no harm');
  const g = SF.gfx = SF.gfx || {}, was = [g.setLook, g.look, SF.lookAtHour]; let set = null; g.setLook = (l) => { set = l; }; g.look = { id: 1 }; SF.lookAtHour = (l, h) => ({ of: l.id, h });
  ok(C({ weather: 'rain' }).weather === 'rain' && C({ weather: 'frogs' }).weather === null && C({}).weather === null, 'the weather of a free flight: one of ours or the world\'s own');
  SF.free.light({ session: { kind: 'free', hour: 23 }, world: {} }); ok(set && set.h === 23 && set.of === 1, 'the hour of a free flight'); set = null; SF.free.light({ session: { kind: 'battle', cfg: { hour: 9 } }, world: {} }); ok(set && set.h === 9, 'and of a battle');
  set = null; for (const s of [null, { kind: 'mission', id: 'T/1' }, { kind: 'free', hour: null }]) SF.free.light({ session: s, world: {} }); SF.free.light({ session: { kind: 'free', hour: 23 }, world: { space: true } }); ok(set === null, 'a mission keeps the light of its world, space has no hour');
  [g.setLook, g.look, SF.lookAtHour] = was;
  f.data = {}; const free = f.h_free(); ok(SF.free.WORLDS.every((w) => free.includes('data-act="f:world:' + w[0] + '"')) && /data-act="f:hour"/.test(free) && /data-act="f:go"/.test(free) && !/undefined|NaN/.test(free), 'the page shows every world, the maps of one, the hour'); f.data = { world: 'space' }; ok(!/f:hour/.test(f.h_free()) && (f.h_free().match(/f:map:/g) || []).length === 4, 'space: four maps, no hour');
  const src = read('demo/js/sf_menu_free.js'), base = read('demo/js/sf_frontend.js') + read('demo/js/sf_menu_pilot.js') + read('demo/js/sf_menu_battle.js'), names = [...src.matchAll(/^ {4}(\w+)\([^)]*\) \{/gm)].map((m) => m[1]);
  ok(names.length > 7 && !names.some((n) => new RegExp('^ {4}' + n + '\\(', 'm').test(base)), 'its method names are new (C66): ' + names.join(' '));
}

// ---- what is new: once, only for somebody who was here before; every line leads somewhere
{
  const src = read('demo/js/sf_menu_news.js'), run = (st) => { const k = { console, localStorage: { getItem: (q) => (q in st ? st[q] : null), setItem: (q, v) => { st[q] = v; } } }; k.window = k; k.SF = { FrontEnd: class {}, keyText: SF.keyText, esc: SF.esc, VERSION: SF.VERSION, keymap: SF.keymap, STORES: [{ key: 'idleStarF.options' }, { key: 'idleStarF.news' }] }; vm.createContext(k); vm.runInContext(src, k); return k; };
  const a = {}, n = run(a); ok(!n.SF.news.due && a['idleStarF.news'] === n.SF.NEWS.id && new n.SF.FrontEnd().newsCard() === '', 'the first visit: nothing is new, and that is kept'); const b = { 'idleStarF.options': '{}' }, o = run(b), F1 = new o.SF.FrontEnd(), went = []; F1.act = (x) => went.push(x); F1.show = (x) => went.push(x);
  F1.h = { options: () => ({ godMission: true }), setOption: (k, v) => { F1.set = k + '=' + v; } }; ok(/data-act="news:god"/.test(F1.newsCard()), 'old settings with god mode in missions: the card says so'); F1.moreNews('news:god'); ok(F1.set === 'godMission=false' && went.pop() === 'title' && o.SF.news.due, 'one click switches it off, the news stay'); F1.h.options = () => ({ godMission: false });
  const card = F1.newsCard(); ok(!/news:god/.test(card), 'without it: no word'); ok(o.SF.news.due && o.SF.NEWS.items.every((q) => card.includes('news:' + q[0])) && !/\{\w+\}|undefined/.test(card), 'a returning player sees the card, with real keys in its texts');
  F1.moreNews('news:free'); ok(went.join() === 'free' && F1.newsCard() === '' && b['idleStarF.news'] === o.SF.NEWS.id && !run(b).SF.news.due, 'a click goes there, and the card is gone for good'); F1.moreNews('news:ok'); ok(went[1] === 'title', 'GOT IT closes it');
  const every = o.SF.NEWS.items.concat(o.SF.NEWS.earlier); ok(every.every((q) => q[0] === 'cockpit' || f['h_' + q[0]] || new RegExp("case '" + q[0] + "'").test(read('demo/js/sf_frontend.js'))), 'every line leads to a page that exists');
  // somebody who has seen no card at all was last here before 1.0.0-rc.1: he reads the new lines and the largest of the older ones; who saw that version's card reads the new ones alone
  ok(o.SF.NEWS.earlier.every((q) => card.includes('<b>' + q[1] + '</b>')) && every.length <= 7 && new Set(every.map((q) => q[1])).size === every.length, 'a visitor from before the first card also reads the older news, seven lines at most');
  const c2 = { 'idleStarF.options': '{}', 'idleStarF.news': '1.0.0-rc.1' }, o2 = run(c2), F2 = new o2.SF.FrontEnd(); F2.h = { options: () => ({ godMission: false }) }; const card2 = F2.newsCard();
  ok(o2.SF.news.due && o2.SF.NEWS.items.every((q) => card2.includes('<b>' + q[1] + '</b>')) && !o2.SF.NEWS.earlier.some((q) => card2.includes('<b>' + q[1] + '</b>')), 'a visitor who saw the card of the version before reads only what is new since');
}

console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
