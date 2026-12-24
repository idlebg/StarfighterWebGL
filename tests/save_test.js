// node tests/save_test.js — the save code (sf_save.js, T-055) without a browser: everything comes back as it was, and broken, cut, foreign,
// old, newer and hostile codes change nothing or lose only what is wrong. Also: one list of what is kept, and no name of SF defined twice.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passes = 0, fails = 0; const ok = (c, m) => { if (c) passes++; else { fails++; console.log('FAIL ' + m); } };

function page() {      // an empty browser with the menu's scripts
  const store = {}, node = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, setAttribute() {}, innerHTML: '', textContent: '', className: '' });
  const c = { console, performance, setTimeout, clearTimeout, setInterval: () => 0, URLSearchParams, TextEncoder, TextDecoder, btoa, atob, localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: Object.assign(node(), { createElement: node, getElementById: () => null, body: node(), documentElement: node(), hidden: false }), navigator: {}, addEventListener() {}, requestAnimationFrame: () => 0, location: { href: 'http://x/', search: '' } };
  c.globalThis = c; c.window = c; c.self = c; vm.createContext(c);
  const NEED = ['maps/index.js', 'data/missions.js'].concat('core keys options tables fixed world weapons ships crystals hangar battle_cfg hints player mission panels briefs help frontend menu_options menu_battle menu_ship save aid pilot menu_free'.split(' ').map((n) => 'js/sf_' + n + '.js'));
  for (const f of [...read('demo/index.html').matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]).filter((s) => NEED.includes(s))) vm.runInContext(read('demo/' + f), c, { filename: f });
  c.SF.crystalSvg = () => ''; return { c, SF: c.SF, store };
}
const A = page(), SF = A.SF, S = SF.saves, J = (v) => JSON.stringify(v);

// ---- a full game: what is written comes back, letter by letter
const O = Object.assign({ v: SF.OPTION_VERSION }, SF.OPTION_DEFAULTS, SF.GAMEPLAY_PRESETS.classic, { gameplay: 'classic', god: false, armour: 'original', sens: 1.7, volEngine: 40, cockpit: 'slim', view: 'cockpit', shadows: false, fps: false, fixBug: true });
const ship = Object.assign(SF.hangar.bare(), { laser: 4, shields: 3, engine: 2, control: 1, pods: 2, rack: [0, 1, 3, 3], cheat: true }); ship.stock.ata = 20; ship.stock.beam = 250; ship.xp.laser = 2;
const done = {}; SF.MISSIONS_READY.slice(0, 12).forEach((id, i) => { done[id] = Object.assign({ score: 1000 * i, ticks: 900 + i }, i === 3 ? { cheat: true } : null); });
const FREE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => 'Key' + l).concat(['Numpad1', 'Numpad2', 'Numpad3', 'Numpad5', 'Home', 'End']).filter((k) => !SF.keymap.owns(k) && !SF.keymap.why(k));
SF.keymap.put({ fire: [FREE[0]], brake: [FREE[1], FREE[2]], map: [FREE[3]] });
const game = { options: O, quality: 'ultra', sound: 'classic', keys: SF.keymap.changed(), ship, progress: { done }, pilot: SF.Pilot.clean({ name: 'Rück <b>', ticks: 25 * 3600 * 12, kills: { fighter: 7 }, done: { 'T/1': { ticks: 900, score: 5, clean: 1 } }, tries: { 'T/1': 2 }, medals: { ace: { t: 1.7e12, id: 'T/1' } }, rank: 1 }), battles: [{ name: 'Rückkehr <b>\u{1F680}</b>', cfg: SF.battleConfig({ map: 'CHEM1_BLNKBLNK', friend: { fighters: 6, type: 17, big: 1 }, enemy: { fighters: 10, type: 'mixed', big: 1 }, rule: 'last', minutes: 10, seed: 7 }) }], hints: { thrust: true, view: 2 } };
const code = S.write(game), back = S.read(code);
ok(/^SFSAVE-1-[A-Za-z0-9+/]+-[0-9a-z]{7}$/.test(code), 'one line of letters a chat leaves alone: ' + code.slice(0, 40)); ok(back.ok && J(Object.keys(back.parts).sort()) === J(Object.keys(game).sort()), 'every part is there');
for (const k of Object.keys(game)) ok(J(back.parts[k]) === J(k === 'options' ? Object.assign({ v: O.v }, SF.optionsFrom(O)) : game[k]), 'comes back as it was: ' + k + ' ' + J(back.parts[k]).slice(0, 160));
ok(Object.keys(O).every((k) => J(back.parts.options[k]) === J(O[k])), 'every single option'); ok(S.write(back.parts) === code || S.read(S.write(back.parts)).ok, 'and can be written again');
ok(FREE.length > 3 && back.parts.keys.fire[0] === FREE[0] && SF.keymap.keys('fire')[0] === FREE[0] && J(SF.keymap.clean({})) === '{}' && SF.keymap.keys('fire')[0] === FREE[0], 'looking at a code changes no key');

// ---- an empty browser gets the same keys, ship and battles
{ const B = page(), r = B.SF.saves.read(code); B.SF.keymap.put(r.parts.keys); ok(J(B.SF.keymap.changed()) === J(game.keys) && J(JSON.parse(B.store['idleStarF.keys'])) === J(game.keys), 'the keys in an empty browser'); B.SF.keymap.put({}); ok(B.SF.keymap.isDefault() && !('idleStarF.keys' in B.store), 'and back'); }

// ---- the list in plain words
{
  const l = Object.fromEntries(S.list(game).map((r) => [r.name, r.text])), t = Object.values(l).join(' | ');
  ok(l.MISSIONS === '12 of ' + SF.MISSIONS_READY.length + ' missions done, 66,000 points, 1 with a CHEAT mark', 'missions: ' + l.MISSIONS); ok(/^laser 4, shields 3, engine 2, control 1; 20 ATA MISSILES, 250 BEAM LASER, 2 WING PODS \(CHEAT\)$/.test(l.SHIP), 'ship: ' + l.SHIP);
  ok(/^3 changed keys: /.test(l.KEYS) && /Fire/.test(l.KEYS) && /Brake/.test(l.KEYS), 'keys: ' + l.KEYS); ok(l['HOW YOU FLY'] === 'CLASSIC, from the cockpit; cockpit: SLIM VISOR', 'feel: ' + l['HOW YOU FLY']); ok(l.SOUND === 'SYNTH, 1 volume changed' && l.GRAPHICS === 'quality ULTRA', l.SOUND + ' / ' + l.GRAPHICS);
  ok(l['ALL OTHER OPTIONS'] === '4 changed: armour of objects, shadows, frame rate counter, use all four crystals', 'others: ' + l['ALL OTHER OPTIONS']); ok(/^free roam off, missions off, battles off$/.test(l['GOD MODE']), l['GOD MODE']); ok(!/undefined|NaN|null|\[object/.test(t), 'no hole: ' + t);
  const e = Object.fromEntries(S.list({ options: S.fresh().options, quality: 'high', sound: 'studio', keys: {}, ship: SF.hangar.bare(), progress: { done: {} }, pilot: SF.Pilot.clean({}), battles: [] }).map((r) => [r.name, r.text]));
  ok(e.MISSIONS === 'none done yet' && e.KEYS === 'the usual ones' && e['ALL OTHER OPTIONS'] === 'as they came' && e['YOUR OWN BATTLES'] === 'none saved' && e['HOW YOU FLY'] === 'MODERN, from behind; cockpit: GLASS DASHBOARD', 'a new visitor: ' + J(e));
  for (const g of ['original', 'classic', 'modern']) ok(S.list({ options: Object.assign({}, SF.OPTION_DEFAULTS, SF.GAMEPLAY_PRESETS[g], { gameplay: g }) }).find((r) => r.name === 'ALL OTHER OPTIONS').text === 'as they came', 'what ' + g + ' brings along is not called a change');
}

// ---- what a mail or a chat does to a code
ok(S.read('  My save:\n> ' + code.replace(/(.{60})/g, '$1\n> ') + '\n\nHave fun!').ok, 'broken into lines, quoted, with words around it'); ok(S.read('"' + code + '"').ok && S.read('`' + code + '`').ok && S.read('\ufeff' + code.slice(0, 50) + '\u200b' + code.slice(50)).ok, 'quotes and invisible letters');
// ---- broken ones: a sentence, and nothing else
const why = (s) => { const r = S.read(s); return r.ok ? 'OK' : r.id; };
for (const s of ['', '   \n', null, undefined]) ok(why(s) === 'empty', 'empty: ' + J(s));
for (const s of ['hello', '{"options":{}}', 'https://idlebg.com/?battle=own', code.slice(12), '<script>alert(1)</script>', 'eyJhIjoxfQ==']) ok(why(s) === 'foreign', 'foreign: ' + s.slice(0, 20) + ' -> ' + why(s));
{ let bad = 0, n = 0; for (let i = 1; i < code.length; i += 13) { n++; if (S.read(code.slice(0, i)).ok) bad++; } ok(!bad && n > 100, n + ' cut codes, none gets in'); ok(why(code.slice(0, -1)) === 'cut' && why(code.slice(0, -8)) === 'cut' && why(code.slice(0, 500)) === 'cut' && why(code.slice(0, 7)) === 'cut', 'and it says that the end is missing'); }
{ let bad = 0, n = 0; for (let i = 9; i < code.length; i += 11) { const ch = code[i]; if (ch === '-') continue; n++; if (S.read(code.slice(0, i) + (ch === 'a' ? 'b' : 'a') + code.slice(i + 1)).ok) bad++; if (S.read(code.slice(0, i) + code.slice(i + 1)).ok) bad++; } ok(!bad && n > 100, n + ' codes with one letter changed or missing: none gets in'); ok(why(code.slice(0, 300) + code.slice(420)) === 'broken', 'a hole in the middle'); }
ok(why(code.replace('SFSAVE-1-', 'SFSAVE-2-')) === 'newer' && why('x'.repeat(300000)) === 'long', 'a newer one, an endless one'); for (const k in S.WHY) ok(/^[A-Z].*\.$/.test(S.WHY[k]), 'a whole sentence: ' + S.WHY[k]);

// ---- a stranger who knows how it is made: the checksum is right, the content is not
const forge = (o) => { const real = { write: S.write }; return real.write(o); }, evil = '<img src=x onerror=alert(1)>';
ok(why(forge({})) === 'nothing' && why(forge({ options: [1], ship: 'x', keys: 7, progress: [], pilot: 'x', battles: {}, quality: evil, sound: 5, hints: 1 })) === 'nothing', 'junk in every part');
{
  const r = S.read(forge({ options: { v: 2, gameplay: evil, sens: 1e9, volAll: -5, god: 'yes', cockpit: { a: 1 }, view: 7, evil: 1, constructor: 1 }, quality: 'ultra', keys: { fire: [evil, 'KeyW'], evil: ['KeyA'], constructor: ['KeyA'], pause: ['KeyA'] },
    ship: { laser: 999, shields: -3, engine: 'x', control: 2.9, stock: { atg: 1e12, evil: 5 }, pods: 50, rack: [99, -1, 'a', 2, 5, 5], xp: { laser: 1e9 }, cheat: 'yes', evil },
    progress: { done: { 'T/1': { score: 1e300, ticks: -4 }, 'T/2': { score: 'x' }, 'X/99': { score: 1 }, [evil]: { score: 1 }, 'E/1': null } }, battles: Array.from({ length: 90 }, () => ({ name: evil + 'n'.repeat(900), cfg: { map: evil, friend: { fighters: 1e9 } } })), hints: { thrust: evil, view: 1e9, evil: 1 } })), p = r.parts || {};
  ok(r.ok && J(Object.keys(p.options).sort()) === J(Object.keys(Object.assign({ v: 1 }, SF.OPTION_DEFAULTS)).sort()), 'only the options there are'); ok(p.options.gameplay === 'modern' && p.options.sens === 1 && p.options.volAll === 100 && p.options.god === true && p.options.cockpit === 'glass' && p.options.view === 'chase', 'with values there are');
  ok(!('evil' in p.keys) && !('pause' in p.keys) && !Object.prototype.hasOwnProperty.call(p.keys, 'constructor') && J(p.keys).indexOf('<') < 0, 'known actions and keys: ' + J(p.keys)); ok(p.ship.laser === 7 && p.ship.shields === 1 && p.ship.control === 2 && p.ship.stock.atg === 999 && p.ship.pods === 4 && p.ship.rack.length === 4 && p.ship.rack.every((c) => c >= 0 && c <= 8) && p.ship.cheat === false && !('evil' in p.ship), 'a ship within its limits');
  ok(J(p.progress.done) === J({ 'T/1': { score: 1e9, ticks: 0 } }), 'known missions, sane scores: ' + J(p.progress)); ok(p.battles.length === 24 && p.battles.every((b) => b.name.length <= 40 && b.cfg.map !== evil && b.cfg.friend.fighters <= 12), 'battles that can be flown'); ok(!('evil' in p.hints) && !('thrust' in p.hints) && p.hints.view <= 99, 'hints');
  const f = Object.create(SF.FrontEnd.prototype), boxes = {}; f.data = { text: forge({ battles: [{ name: evil, cfg: {} }] }) }; f.ask = null; f.items = () => []; f.el = { querySelector: () => null }; f.h = { kept: () => Object.assign({}, game, p) }; A.c.document.getElementById = (id) => (boxes[id] = boxes[id] || { classList: { toggle() {} } });
  const h = f.h_save(); f.saveLook(); ok(boxes['sf-savelist'].innerHTML.includes('&lt;img') && !(h + boxes['sf-savelist'].innerHTML).includes('<img'), 'names are never HTML'); f.data = { text: '</textarea>' + evil }; ok(!/<img|<\/textarea><img/.test(f.h_save()), 'nor what stands in the field'); f.saveLook(); ok(boxes['sf-loaded'].textContent === S.WHY.foreign, 'and the sentence is shown'); A.c.document.getElementById = () => null;
}
// ---- older saves
{
  const r = S.read(S.write({ options: { gameplay: 'classic', god: true, sens: 1.4 }, progress: { done: { 'T/1': { score: 5 } }, unlockAll: true } })); ok(r.ok && !('ship' in r.parts) && r.parts.options.gameplay === 'classic' && r.parts.options.smoothSteer === true && r.parts.options.godMission === true && r.parts.options.sens === 1.4, 'options of an older version take the same way as in the browser');
  ok(S.list(r.parts).find((x) => x.name === 'SHIP').text === null, 'a part that is not in it is named as such');
}
// ---- one list of what is kept, and RESET ALL
{
  const files = fs.readdirSync(path.join(ROOT, 'demo/js')).filter((f) => f.endsWith('.js')), all = files.map((f) => [f, read('demo/js/' + f)]), keys = new Set(SF.STORES.map((s) => s.key));
  const used = new Set(all.flatMap(([, s]) => [...s.matchAll(/'((?:idleStarF|sf)\.[a-z]+)'/g)].map((m) => m[1]))); used.delete('idleStarF.test'); used.delete('idleStarF.again');      // (a note for one minute in this tab only, sf_guard.js: sessionStorage)
  ok([...used].every((k) => keys.has(k)) && [...keys].every((k) => used.has(k)), 'whatever the page keeps is in STORES: ' + [...used].filter((k) => !keys.has(k)));
  const f = S.fresh(); ok(J(Object.keys(f)) === J(['options', 'quality', 'sound', 'keys']) && SF.OPTION_PAGES.every((p) => p.rows.every((r) => r.act || r.live || r.id in f.options)), 'RESET ALL: the settings, not the ship, the missions or the battles');
  // a name of SF that two scripts give to two different things (the cockpit look once came from the planets' colours that way)
  const by = Object.create(null); for (const [file, s] of all) for (const m of s.matchAll(/(?<![\w.])SF\.(\w+) = (?!Object\.assign\()(?=function|\(|[a-z]+ =>)/g)) (by[m[1]] = by[m[1]] || new Set()).add(file);
  const twice = Object.keys(by).filter((k) => by[k].size > 1); ok(!twice.length, 'no function of SF is defined in two files: ' + twice.map((k) => k + ' in ' + [...by[k]].join(', ')));
  // and the same for the methods of the front end, which five files share (a second setProgress once swallowed the loaded missions)
  const at = Object.create(null); for (const n of ['frontend', 'menu_options', 'menu_battle', 'menu_ship', 'save']) { const s = read('demo/js/sf_' + n + '.js'); for (const m of s.matchAll(/^    (?:get )?([A-Za-z_]\w*)\([^)]*\) \{/gm)) (at[m[1]] = at[m[1]] || []).push(n); }
  const two = Object.keys(at).filter((k) => at[k].length > 1 && !/^(if|for|while|switch)$/.test(k)); ok(Object.keys(at).length > 60 && !two.length, 'no method of the menu is defined twice: ' + two);
  const g = Object.create(SF.FrontEnd.prototype); g.putProgress(game.progress); ok(J(g.progress) === J(game.progress) && J(JSON.parse(A.store['idleStarF.progress'])) === J(game.progress), 'loaded missions are there and kept'); g.wipe(); ok(J(g.progress) === '{"done":{}}', 'and can be cleared');
}
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
