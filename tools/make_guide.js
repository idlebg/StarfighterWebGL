// tools/make_guide.js — writes the tables of the player guide (guide/*.md) out of the game itself: keys, mouse and gamepad (demo/js/sf_keys.js), the recipes and
// colours of the crystals (sf_crystals.js, sf_hangar.js), the sixty missions (demo/data/missions.js and what the menu makes of them), the orders to the wingmen
// (sf_orders.js), worlds, medals, the switches of the three ways to play, the version, and the line that leads from page to page. So none of them can grow old.
//
//   node tools/make_guide.js            writes every table between its marks  <!-- made: NAME -->  and  <!-- /made -->
//   node tools/make_guide.js --check    changes nothing, ends with 1 when a page is not up to date (tests/guide_test.js runs it)
//   node tools/make_guide.js --list     the names of the tables, and which page holds them
//
// The text around the tables is written by hand. The signs of the crystals (guide/pictures/crystals/*.svg) are the ones of the display (sf_ui.js) and are
// written here too. No browser is needed: the game's files run in a small room of their own, as in tests/menu_test.js.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), GUIDE = path.join(ROOT, 'guide'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ---- the game without its page
function load() {
  const node = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, setAttribute() {}, innerHTML: '', textContent: '', className: '' });
  const c = { console, Math, performance, setTimeout, clearTimeout, setInterval: () => 0, URLSearchParams, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: Object.assign(node(), { createElement: node, getElementById: () => null, body: node(), documentElement: node(), hidden: false }), navigator: {}, addEventListener() {}, requestAnimationFrame: () => 0, location: { href: 'http://x/' } };
  c.globalThis = c; c.window = c; c.self = c; vm.createContext(c);
  const NEED = /^(maps\/index|data\/(missions|menu_pictures)|js\/sf_(core|version|tables|fixed|keys|options|world|weapons|ships|player|crystals|hangar|mission|panels|briefs|briefs_space|battle_cfg|goal|help|frontend|menu_title|menu_options|menu_battle|menu_ship|menu_free|aid|orders|pilot|save))\.js$/;
  const srcs = [...read('demo/index.html').matchAll(/<script\s+src="([^"?]+)(?:\?[^"]*)?"/g)].map((m) => m[1]); for (const f of srcs.filter((s) => NEED.test(s))) vm.runInContext(read('demo/' + f), c, { filename: f });
  // (these two draw: only their lists are taken)
  const paths = /const CRYSTAL_PATHS = (\[[\s\S]*?\n {2}\]);/.exec(read('demo/js/sf_ui.js')), colours = /SF\.CRYSTAL_COLOURS = (\[[^\]]*\]);/.exec(read('demo/js/sf_crystal_view.js')); if (!paths || !colours) throw new Error('the signs of the crystals are not where they were (sf_ui.js, sf_crystal_view.js)');
  c.SF.GUIDE = { paths: vm.runInContext(paths[1], c), colours: vm.runInContext(colours[1], c) }; c.SF.crystalSvg = () => ''; return c;
}
const C = load(), SF = C.SF, M = SF.keymap;
SF.applyGameplayPreset('modern');

// ---- small helpers for Markdown
const cell = (s) => String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim();
const table = (head, rows) => ['| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|', ...rows.map((r) => '| ' + r.map(cell).join(' | ') + ' |')].join('\n');
const kbd = (id) => { const a = M.get(id); return a.keys.length || a.show ? M.labels(id, '\u0000').split('\u0000').map((k) => '<kbd>' + k.replace(/</g, '&lt;') + '</kbd>').join(' ') : ''; };
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1), low = (s) => String(s).toLowerCase(), many = (n, a, b) => n + ' ' + (n === 1 ? a : b || a + 's');
const keys = (ids, head) => table(head || ['', 'Key', 'Mouse', 'Gamepad'], ids.map((id) => [M.get(id).name, kbd(id), M.mouseLabel(id), M.padLabel(id)]));
const fingers = (which) => table(['', 'With your fingers'], M.actions.filter((a) => which(a) && M.touchLabel(a.id)).map((a) => [a.name, upper(M.touchLabel(a.id))]));
const group = (g, not) => M.actions.filter((a) => a.group === g && !(not || []).includes(a.id)).map((a) => a.id);
const COLOUR = SF.CRYSTAL_NAMES.map((n) => (n ? low(n) : null)), gem = (c) => '<img src="pictures/crystals/' + COLOUR[c] + '.svg" width="20" alt="' + COLOUR[c] + ' crystal">';

// ---- the sixty missions: what there is to do, out of the same facts the briefing shows, in as few words as possible
const F = Object.create(SF.FrontEnd.prototype), bare = { ship: SF.hangar.bare(), flying: false, on: true }; F.h = { ship: () => bare }; F.progress = { done: {} }; F.data = {};
function task(m) {
  const facts = SF.frontFacts(m), out = [], of = (k) => facts.filter((f) => f[0] === k).map((f) => f[1]);
  for (const t of of('OBJECTIVE')) {
    let q; if ((q = /^Destroy the (\d+) mission targets?/.exec(t))) out.push(many(+q[1], 'target'));
    else if ((q = /^(\d+) secret targets?/.exec(t))) out.push(many(+q[1], 'hidden target')); else if ((q = /^(?:Destroy|Shoot down) the (?:(\d+) )?(.+?)( before .*)?$/.exec(t))) out.push((q[1] || '1') + ' ' + q[2].replace(/(^| )enemy /, '$1') + (q[3] || '')); else if (/^Fly, then dock/.test(t)) out.push('fly and dock'); else out.push(t);
  }
  const save = of('PROTECT').map((t) => { let q; if ((q = /^All (\d+) (labs|motherships)/.exec(t))) return q[1] + ' ' + q[2]; if ((q = /^The (\d+) friendly fighters/.exec(t))) return q[1] + ' pilots'; if (/friendly fighter/.test(t)) return 'a pilot'; if (/lab/.test(t)) return 'a lab'; return 'the mothership'; });
  // (the mothership has to live wherever there is one: said only where that is what the mission is about)
  const ward = save.filter((s) => s !== 'the mothership'); if (save.includes('the mothership') && (ward.length || /^(guard|cruiser)$/.test(SF.MISSION_KINDS[m.id]))) ward.push('the mothership'); if (m.hitsAllowed > 0) ward.push('the base');
  const time = of('TIME LIMIT')[0]; let s = upper(out.join(', ')) + (ward.length ? '. Protect ' + ward.join(' and ') : '') + (time ? '. Time: ' + time : '') + (m.specialSetup === 1 ? '. You get a ship' : ''); if (m.dockToFinish && !/dock/.test(s)) s += '. Then dock'; return s + '.';
}
const DOTS = { ok: '\u25cf\u25cb\u25cb', mid: '\u25cf\u25cf\u25cb', hard: '\u25cf\u25cf\u25cf' };
const hard = (m) => { const h = F.hard(m); return DOTS[h.k] + (h.k === 'ok' ? '' : h.level ? ' level ' + h.level : ' any ship'); };
const world = (m) => SF.missionPlace(m).replace(/ PLANET$/, '');
const missions = (set) => table(['', 'Mission', 'What to do', 'How hard'], C.SF_MISSIONS.missions.filter((m) => m.set === set).map((m) => [m.id, '**' + m.title + '**<br>' + world(m) + ' \u00b7 ' + F.kind(m).name, task(m), hard(m)]));

// ---- what stands where. A table is a function without arguments; the line of a page gets its name
const PAGES = [['README.md', 'Contents'], ['01-first-five-minutes.md', 'The first five minutes'], ['02-flying.md', 'Flying'], ['03-reading-the-screen.md', 'Reading the screen'], ['04-weapons-and-crystals.md', 'Weapons and crystals'], ['05-missions-docking-help.md', 'Missions, docking, help'],
  ['06-wingmen-battles-observer.md', 'Wingmen, battles, observer'], ['07-free-roam-ship-photos.md', 'Free roam, your ship, photos'], ['08-options-and-questions.md', 'Options, questions and answers'], ['09-phones-and-tablets.md', 'Phones and tablets']];
const O = SF.Orders.ORDERS, ORDER = { orderNormal: 'normal', orderAggressive: 'aggressive', orderDefensive: 'defensive', orderRegroup: 'regroup', orderAttack: 'attack', orderMine: 'mine', orderMe: 'me', orderMother: 'mother', orderHold: 'hold' };
const PART = { laser: 'LASER', shields: 'SHIELDS', engine: 'ENGINE', control: 'CONTROL', atg: 'ATG missiles', ata: 'ATA missiles', ecm: 'ECM' };
const RECIPE = (a) => { const t = SF.recipeWords(a); return t === 'THE MEGASHIP, 51 SECONDS' ? '**THE MEGASHIP** for 51 seconds' : / QUICK CRYSTALS$/.test(t) ? upper(low(t)) + ', one after the other' : t; };
const TABLES = {
  // the line at the head and the foot of a page
  way: (file) => { const i = PAGES.findIndex((p) => p[0] === file), l = [], a = (p, s) => '[' + s + '](' + p[0] + ')'; if (i > 1) l.push(a(PAGES[i - 1], '\u2190 ' + PAGES[i - 1][1])); l.push(a(PAGES[0], 'Contents')); if (i + 1 < PAGES.length) l.push(a(PAGES[i + 1], PAGES[i + 1][1] + ' \u2192')); return l.join(' \u00b7 '); },
  version: () => 'This guide is for version ' + SF.VERSION.number + '.',
  'keys-most': () => table(['', 'Key', 'Mouse'], [['Steer', ['pitchDown', 'rollLeft', 'pitchUp', 'rollRight'].map((id) => '<kbd>' + M.label(id) + '</kbd>').join(' '), 'move'], ...['thrust', 'brake', 'fire', 'nextWeapon', 'map', 'camera', 'ecm', 'recipes', 'pause'].map((id) => [{ thrust: 'Fly faster', brake: 'Brake', fire: 'Fire', nextWeapon: 'Next weapon', map: 'Map', camera: 'Into the cockpit and out', ecm: 'Destroy all missiles in the air (ECM)', recipes: 'What your crystals can make', pause: 'Menu' }[id], kbd(id), M.mouseLabel(id)])]),
  'keys-fly': () => keys(group('FLY')), 'keys-weapons': () => keys(group('WEAPONS')), 'keys-view': () => keys(group('VIEW')),
  // what a finger does on a phone or a tablet (the table TOUCH of sf_keys.js): in flight, and while one watches a battle or flies the observer's camera
  'keys-fingers': () => fingers((a) => a.ctx === 'flight' || a.ctx === 'any'), 'keys-fingers-battle': () => fingers((a) => a.ctx === 'battle' || a.ctx === 'observer'),
  // the three ways to play: what is switched on in each, the names of the page ADVANCED
  modes: () => { const P = SF.GAMEPLAY_PRESETS, on = (k, v) => (v === true || (k === 'playerDamageScale' && v < 1) || (k === 'shieldRegenScale' && v > 1) ? '\u2713' : ''); return table(['Switch on the page ADVANCED', 'MODERN', 'CLASSIC', 'ORIGINAL 1995'], SF.OPTION_PAGES.find((p) => p.id === 'advanced').rows.filter((r) => r.preset).map((r) => [r.name, on(r.id, P.modern[r.id]), on(r.id, P.classic[r.id]), on(r.id, P.original[r.id])])); },
  recipes: () => table(['Catch these, one after the other', 'You get', ''], SF.CRYSTAL_AWARDS.map((a) => { const s = a.seq.filter(Boolean), trap = /trap/.test(a.name); return [s.map(gem).join(' ') + ' ' + s.map((c) => COLOUR[c]).join(', '), RECIPE(a), trap ? 'a trap' : a.fn === 'weapon' && a.p[0] === 0 ? '7 is the most' : a.fn === 'performance' ? '7 is the most' : a.fn === 'wingpod' ? 'four at the most' : '']; })),
  colours: () => table(['Crystal', 'It makes this stronger', 'How many you need'], [1, 3, 2, 7, 4, 5, 6, 8].map((c) => { const k = SF.hangar.FILLS[c], B = SF.hangar.BAR[k], L = SF.hangar.COST; return [gem(c) + ' ' + COLOUR[c], k ? PART[k] : 'the weakest of the four parts above', !k ? 'it counts as one' : B ? B.need + ' for ' + B.give + ' more' : L[SF.hangar.LOW[k]] + ' for the next level, more each time']; })),
  // what a level is worth: the bare ship, the middle, the top
  parts: () => { const H = SF.hangar, L = (k) => H.LOW[k], W = H.worth; return table(['Part', 'New ship', 'Level 4', 'Level 7'], ['laser', 'shields', 'engine', 'control'].map((k) => [PART[k], W[k](L(k)), W[k](4), W[k](7)])); },
  'missions-training': () => missions('T'), 'missions-easy': () => missions('E'), 'missions-medium': () => missions('M'), 'missions-hard': () => missions('H'),
  orders: () => table(['Key', 'Gamepad', 'Order', 'What they do'], Object.keys(ORDER).map((id) => [kbd(id), M.padLabel(id), O[ORDER[id]][0], O[ORDER[id]][1]])),
  'keys-battle': () => keys(group('WATCHING A BATTLE'), ['', 'Key', 'Mouse', 'Gamepad']), 'keys-observer': () => keys(group('OBSERVER')),
  worlds: () => table(['World', 'Maps', 'What it is like'], SF.free.WORLDS.map((w) => [w[1], SF.allMaps().filter(w[2]).length, w[3]])),
  medals: () => table(['Medal', 'What you have to do'], SF.Pilot.MEDALS.map((m) => [m[1], m[2]])),
  ranks: () => SF.Pilot.RANKS.map((r) => r[1]).join(' \u00b7 '),
};

// ---- the signs of the crystals, as the display draws them
const SIGNS = () => Object.fromEntries(COLOUR.map((n, i) => [n, i]).filter((q) => q[0]).map(([n, i]) => ['pictures/crystals/' + n + '.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" role="img" aria-label="' + n + ' crystal"><path d="' + SF.GUIDE.paths[i] + '" fill="' + SF.GUIDE.colours[i] + '" stroke="#24313f" stroke-width="1.4" stroke-linejoin="round"/></svg>\n']));

const MARK = /<!-- made: ([\w-]+) -->[\s\S]*?<!-- \/made -->/g;
function build(file, text) { return text.replace(MARK, (m, name) => { if (!TABLES[name]) throw new Error(file + ': there is no table called ' + name); const s = TABLES[name](file), wide = /\n|^\|/.test(s); return '<!-- made: ' + name + ' -->' + (wide ? '\n\n' : '\n') + s + (wide ? '\n\n' : '\n') + '<!-- /made -->'; }); }
function main(args) {
  const check = args.includes('--check'), files = fs.readdirSync(GUIDE).filter((f) => /\.md$/.test(f)).sort(), old = [], used = {};
  for (const f of files) { const p = path.join(GUIDE, f), was = fs.readFileSync(p, 'utf8'), now = build(f, was); for (const m of was.matchAll(MARK)) (used[m[1]] = used[m[1]] || []).push(f); if (was !== now) { old.push(f); if (!check) fs.writeFileSync(p, now); } }
  const signs = SIGNS(); for (const f in signs) { const p = path.join(GUIDE, f), was = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; if (was !== signs[f]) { old.push(f); if (!check) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, signs[f]); } } }
  if (args.includes('--list')) for (const n in TABLES) console.log(n.padEnd(20) + (used[n] ? [...new Set(used[n])].join(', ') : 'nowhere'));
  console.log(check ? (old.length ? 'not up to date: ' + old.join(', ') + ' (node tools/make_guide.js writes them)' : 'the guide is up to date: ' + files.length + ' pages') : old.length ? 'written: ' + old.join(', ') : 'nothing to change'); return check && old.length ? 1 : 0;
}
module.exports = { SF, C, TABLES, PAGES, build, MARK };
if (require.main === module) process.exit(main(process.argv.slice(2)));
