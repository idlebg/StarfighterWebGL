// tests/battle_cfg_test.js — the settings of a battle (demo/js/sf_battle_cfg.js): one function checks the limits, a link
// carries a battle there and back, and whatever a link holds, a battle that can be flown comes out.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
let passes = 0, fails = 0; const ok = (v, m) => { if (v) passes++; else { fails++; console.log('FAIL', m); } };
const c = { console, Math, JSON, Object, Array, String, Number, decodeURIComponent }; c.window = c; vm.createContext(c);
for (const f of ['demo/js/sf_core.js', 'demo/maps/index.js', 'demo/js/sf_battle_cfg.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
const SF = c.SF, names = SF.allMaps().map((m) => m.name), L = SF.BATTLE_LIMITS, eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const valid = (b) => (b.preset === null || b.preset === 'D/2' || b.preset === 'D/1') && names.includes(b.map) && SF.BATTLE_RULES.includes(b.rule) && ['watch', 'join'].includes(b.mode) && typeof b.god === 'boolean' &&
  Number.isInteger(b.seed) && b.seed >= 0 && Number.isInteger(b.minutes) && b.minutes >= 0 && b.minutes <= L.minutes && (b.rule !== 'time' || b.minutes > 0) && (b.rule !== 'endless' || b.minutes === 0) &&
  [b.friend, b.enemy].every((f) => Number.isInteger(f.fighters) && f.fighters >= 0 && f.fighters <= L.fighters && Number.isInteger(f.big) && f.big >= 0 && f.big <= L.big && f.fighters + f.big > 0 && SF.BATTLE_FIGHTERS.includes(f.type)) &&
  /^preset,map,friend,enemy,rule,minutes,mode,god,seed(,hour)?$/.test(Object.keys(b).join()) && (b.hour === undefined || (SF.HOURS.some((h) => h[0] === b.hour) && b.hour !== null && !/^(BLANK|SPACE)_/.test(b.map)));

for (const junk of [null, undefined, 5, 'x', [], {}, { friend: null, enemy: 7, map: '__proto__', rule: 'constructor', minutes: NaN }, { friend: { fighters: 1e9, big: -4, type: '16;17' }, enemy: { fighters: 0, big: 0 }, minutes: 1e9, seed: -3, rule: 'time', god: 'yes' }])
  ok(valid(SF.battleConfig(junk)), 'junk gives a battle that can be flown: ' + JSON.stringify(junk));
ok(SF.battleConfig({ map: 'ACADEMY1_BLNKBLNK', hour: '23' }).hour === 23 && SF.battleConfig({ hour: 7 }).hour === undefined && SF.battleConfig({ map: 'BLANK_BLNKBLNK', hour: 23 }).hour === undefined, 'the hour of the day: one of the list, never in space');
ok(SF.battleConfig({ friend: { fighters: 99, big: 9 } }).friend.fighters === 12 && SF.battleConfig({ friend: { fighters: 99, big: 9 } }).friend.big === 3, 'numbers are clamped');
ok(SF.battleConfig({ enemy: { fighters: 0, big: 0 } }).enemy.fighters === 1, 'a side has at least one ship');
{ const d = SF.battleConfig({ preset: 'D/2' }); ok(d.rule === 'time' && d.map === 'ACADEMY2_TRNING' && d.seed === 0 && d.mode === 'watch' && !d.god, 'the original battle: its own time, watched'); }
ok(SF.battleConfig({ preset: 'D/2', mode: 'join' }).rule === 'endless' && SF.battleConfig({ preset: 'D/2', mode: 'join', rule: 'last' }).rule === 'last', 'joining the original battle makes it endless');
ok(SF.battleLink({ preset: 'D/2' }) === 'battle=D/2' && SF.battleLink({ preset: 'D/2', mode: 'join' }) === 'battle=D/2&rule=endless&join=1', 'its links are short');
for (let i = 0; i < 300; i++) { const b = SF.battleRandom({ mode: i & 1 ? 'join' : 'watch', god: !!(i & 2) }); if (!valid(b) || !eq(SF.battleFromQuery('?' + SF.battleLink(b)), b)) { ok(false, 'link there and back: ' + JSON.stringify(b)); break; } if (i === 299) ok(true, ''); }
ok(SF.battleFromQuery('?map=CHEM1_BLNKBLNK') === null && SF.battleFromQuery('') === null && eq(SF.battleFromQuery('battle=D%2F2'), SF.battleConfig({ preset: 'D/2' })), 'only ?battle= asks for a battle');
for (const q of ['battle=own&map=<img src=x onerror=alert(1)>&f=%%%&e=,,,,&seed=1e99&min=-5&rule=time', 'battle=%E0%A4%A', 'battle=own&f=NaN,Infinity,null&__proto__=1', 'battle=own&f=0,0,0&e=0,0,0', 'battle'])
  { const b = SF.battleFromQuery(q); ok(valid(b) && !/[<>]/.test(JSON.stringify(b)), 'a broken link gives a sensible battle: ' + q); }
{ const b = SF.battleRandom(), s = SF.battleSwap(b); ok(eq(s.friend, b.enemy) && eq(s.enemy, b.friend) && s.map === b.map, 'fleets can be swapped'); }
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
