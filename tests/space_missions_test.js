// node tests/space_missions_test.js — the eleven missions in space as a player meets them (block E): the briefing and its tips, the facts and the map
// under it, the goal line at the start, the names of what flies there. What the robot does with them: tests/missions_play_test.js.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { boot } = require('./pilot.js');
const ROOT = path.join(__dirname, '..'), J = (v) => JSON.stringify(v), P24 = 16777216;
let passes = 0, fails = 0; const ok = (c, m) => { if (c) passes++; else { fails++; console.log('FAIL ' + m); } };
const IDS = ['T/8', 'E/2', 'E/12', 'M/2', 'M/5', 'M/6', 'M/11', 'M/12', 'H/8', 'H/10', 'H/12'];
const c = boot(IDS.concat(['T/7', 'E/1', 'E/15', 'H/7'])), SF = c.SF;
for (const f of ['sf_keys', 'sf_goal', 'sf_briefs', 'sf_briefs_space', 'sf_help', 'sf_frontend']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo/js/' + f + '.js'), 'utf8'), c, { filename: f });
const M = (id) => SF.missionById(id), game = (id) => new SF.Game(new SF.World(c.SF_MAPS[M(id).map]), { mission: M(id), god: true });

// ---- the briefing: what happens, the goal, then tips that name only keys that do something
for (const id of IDS) {
  const B = SF.MISSION_BRIEFS[id], p = B.text.split('\n'); ok(p.length === 2 && p.every((q) => /^[A-Z].*\.$/.test(q)) && B.text.length > 200 && B.text.length < 460, id + ': a story and a goal, ' + B.text.length + ' characters');
  for (const own of [true, false]) {
    const t = SF.briefTips(id, own); ok(t.length === 3 && t.every((q) => typeof q === 'string' && /^(\{\w+\}|[A-Z]).*\.$/.test(q) && q.length <= 120), id + ': three tips of one line ' + J(t.map((q) => q.length)));
    for (const q of t) for (const k of q.matchAll(/\{(\w+)\}/g)) ok(SF.keymap.get(k[1]) && (own || !/^order(Mine|Me|Mother|Hold)$/.test(k[1])), id + (own ? '' : ' in ORIGINAL 1995') + ': names a key that does something, ' + k[1]);
  }
}
ok(/ATTACK|sends all/.test(SF.briefTips('M/11', true)[2]) && SF.briefTips('M/11', true)[2] !== SF.briefTips('M/11', false)[2], 'M/11: the order of our own only where it exists');

// ---- the line on the loading screen fits the place: no ground, no digging and no height limit in space, no bay where no mothership is, keys that exist
{ const ready = SF.MISSIONS_READY, all = new Set(), WORDS = { ground: /\bdig|ground|speeds a dive/i, space: /rocks? |space|Nothing pulls|gravity a bomb|platforms|station throws/ }, look = (m, map, set, at, space) => {
    const t = SF.loadTips(m, map, set), bad = space ? WORDS.ground : WORDS.space; t.forEach((q) => all.add(q)); ok(t.length >= 11 && t.every((q) => /^(\{\w+\}|[A-Z]).*\.$/.test(q) && q.length <= 100 && !bad.test(q)), at + ': tips that fit, ' + t.length + ' ' + J(t.filter((q) => bad.test(q) || q.length > 100)));
    for (const q of t) for (const k of q.matchAll(/\{(\w+)\}/g)) ok(SF.keymap.get(k[1]), at + ': a key that exists, ' + k[1]); return t.join(' '); };
  SF.applyGameplayPreset('modern'); for (const id of ready) { const m = M(id), t = look(m, m.map, '', id, IDS.includes(id)), her = m.ships.some((q) => q.type === 33 && q.side === 1 && SF.missionShipKept(m, q)); ok(/bay/.test(t) === her, id + ': the bay is named only where a mothership flies'); }
  const free = look(null, 'SPACE_BLANK', 'SPACE', 'free roam in space', true); look(null, 'BASIC_BLANK', 'EARTH', 'free roam', false); ok(/OPTIONS, SPACE FLIGHT/.test(free) && !/fails twice/.test(free), 'space flight is named, help only in missions'); ok(all.size === 23, 'every tip has its place, ' + all.size);
  ok(/guns on the platforms/.test(SF.loadTips(M('E/12'), M('E/12').map).join()) && !/guns on the platforms/.test(SF.loadTips(M('T/8'), M('T/8').map).join()), 'the platforms only where they are'); SF.applyGameplayPreset('original'); ok(!/sends your wingmen|fails twice|rights itself/.test(SF.loadTips(M('T/8'), M('T/8').map).join()), 'ORIGINAL 1995: nothing that is switched off');
  let was = '', twice = 0, own = 0; for (let i = 0; i < 400; i++) { const t = SF.loadTip(M('M/5'), M('M/5').map); if (!t || t === was) twice++; if (SF.briefTips('M/5', false).includes(t)) own++; was = t; } ok(!twice && own > 60 && own < 220, 'never the same twice in a row, and now and then a word about this mission, ' + own + ' of 400'); }

// ---- the facts say what the file says
const facts = (id) => SF.frontFacts(M(id)).map((q) => q.join(': ')).join(' | '), says = (id, re) => ok(re.test(facts(id)), id + ' says ' + re + ': ' + facts(id));
says('T/8', /Destroy the station \| OBJECTIVE: Destroy the 8 satellites/); says('E/2', /All 3 labs must survive/); says('H/8', /All 3 labs must survive/); says('M/2', /The 6 friendly fighters must survive/); says('M/5', /SCANNER: Dead for the whole mission/); says('E/1', /Jammed until the transmitter is destroyed/);
says('M/2', /laser 7, 6 ATA missiles/); says('M/12', /laser 6, 20 mega bombs/); says('H/12', /All 4 motherships must survive/); says('H/10', /stations launch more/);
for (const id of IDS) ok(/DEFENCES: No guns on this map/.test(facts(id)) === !/^(E\/12|M\/2)$/.test(id) && !/building|convoy/i.test(facts(id)), id + ': guns only where there are some');

// ---- the names, and the goal line in the first second
const GOAL = {
  'T/8': 'DESTROY THE STATION AND 8 SATELLITES', 'E/2': 'DESTROY THE ENEMY FIGHTERS', 'E/12': 'DESTROY 2 STATIONS AND 4 SATELLITES', 'M/2': 'DESTROY THE SATELLITES', 'M/6': 'DESTROY THE MARKED SHIPS', 'M/11': 'DESTROY THE CRUISERS',
  'M/12': 'DESTROY THE ENEMY FIGHTERS', 'H/8': 'DESTROY THE ENEMY FIGHTERS', 'H/10': 'DESTROY THE MARKED SHIPS', 'H/12': 'DESTROY 6 CRUISERS AND 15 FIGHTERS' };
const WARDS = { 'E/2': 'PROTECT THE LABS', 'H/8': 'PROTECT THE LABS', 'M/2': 'PROTECT OUR PILOTS', 'M/5': 'PROTECT THE MOTHERSHIP' };
for (const id of IDS) {
  const g = game(id), o = g.mm.objective(), q = SF.goalShips(g.ships.items), big = g.ships.items.filter((e) => e.kind === 'big'); if (GOAL[id]) ok(o.ships > 0 && q.text === GOAL[id], id + ': the goal line, ' + q.text); else ok(id === 'M/5' && o.ships === 0 && o.waitingToDock, id + ': only docking counts');
  ok(SF.goalWards(g.mm) === (WARDS[id] || ''), id + ': who must live, "' + SF.goalWards(g.mm) + '"'); ok(big.every((e) => SF.bigName(e) === (e.type === 33 ? 'MOTHERSHIP' : e.type === 32 ? 'CRUISER' : e.sdb.side === 1 ? 'LAB' : 'STATION')), id + ': the names of the big ones, ' + [...new Set(big.map(SF.bigName))].join(', '));
}
{ const g = game('H/10'); ok(SF.goalShips(g.ships.items).more === '3 STATIONS  \u00b7  6 CRUISERS  \u00b7  9 SATELLITES  \u00b7  3 MARKED FIGHTERS', 'H/10: what is marked, ' + SF.goalShips(g.ships.items).more); }
for (const [id, w] of [['H/8', 'THE LABS'], ['E/2', 'THE LABS'], ['T/8', 'THE MOTHERSHIP'], ['H/12', 'THE MOTHERSHIPS'], ['M/2', 'THE MOTHERSHIP']]) ok(SF.goalWhom(game(id).mm) === w, id + ': whom the order to protect means, ' + SF.goalWhom(game(id).mm));
{ // the last of a kind, and nobody left; a lab that is hurt; a jammer that exists and one that does not
  const g = game('T/8'), sat = g.ships.items.filter((e) => e.kind === 'sat'); sat.slice(1).forEach((e) => { e.alive = false; }); ok(SF.goalShips(g.ships.items).text === 'DESTROY THE STATION AND THE SATELLITE', 'one satellite left'); sat[0].alive = false; ok(SF.goalShips(g.ships.items).text === 'DESTROY THE STATION', 'only the station left');
  const e = game('E/2'), labs = e.mm.entries.filter((q) => q && q.type === 34); labs[1].shields = Math.round((labs[1].perf.shields << 5) * 0.42); ok(SF.goalWards(e.mm) === 'LABS  100%  42%  100%', 'a lab is hurt: ' + SF.goalWards(e.mm)); ok(SF.wardText(labs[0]) === 'LAB' && SF.wardText(labs[1]) === 'LAB  42%', 'and what stands over it');
  ok(SF.goalScanner(game('M/5').mm) === 'SCANNER DEAD' && SF.goalScanner(game('E/1').mm) === 'SCANNER JAMMED: FIND THE JAMMER', 'a scanner without a jammer on the map'); { const was = SF.UI; SF.UI = { sectorOf: (x, y) => (x >> 5) + 1 + 'ABCDEFGH'[y >> 5] }; ok(SF.goalJammer(game('E/1').mm) === '6A' && SF.goalJammer(game('M/5').mm) === '', 'the field of the jammer, as the briefing of E/1 names it: ' + SF.goalJammer(game('E/1').mm)); SF.UI = was; } const t = game('H/7'); ok(t.ships.items.filter((q) => q.type === 34).length > 0 && t.ships.items.every((q) => q.kind !== 'big' || SF.bigName(q) !== 'STATION'), 'on a planet type 34 is a cruiser');
}

// ---- the ship a mission asks for: in MODERN the bare one, with the full damage of CLASSIC a better one in five of them; never for a ship that is lent
{ const all = (mode) => { SF.applyGameplayPreset(mode); return IDS.map((id) => SF.hangar.advice(M(id))).join(''); }; ok(all('modern') === '00000000000', 'MODERN: any ship will do, ' + all('modern')); ok(all('classic') === '20400400056', 'CLASSIC: ' + all('classic')); ok(SF.hangar.advice(M('M/9')) === 5 && SF.hangar.advice(null) === 0, 'on a planet as it was'); }

// ---- a mission that was lost: one sentence for the next try that fits space, for every way to lose it
{ SF.applyGameplayPreset('modern'); const WAYS = { labs: 'DEFENCE TARGET DESTROYED', pilots: 'DEFENCE TARGET DESTROYED', mother: 'MOTHERSHIP DESTROYED' }, bad = /ground|building|land /i, told = {};
  for (const id of IDS) {
    const m = M(id), q = SF.aid.about(m), why = [q.labs ? WAYS.labs : '', id === 'M/2' ? WAYS.pilots : '', q.mother ? WAYS.mother : ''].filter(Boolean), t = why.map((w) => SF.aid.tip({ why: w, lost: [] }, m)).concat(['ground', 'wall', 'hull', 'gun', 'cruiser', 'station', 'fighter', 'satellite'].map((k) => SF.aid.tip({ why: 'NO SHIPS LEFT', lost: [k, k, 'fighter'] }, m)));
    ok(t.every((s) => /^[A-Z].*\.$/.test(s) && !bad.test(s) && s.length < 190), id + ': what to do better, ' + J(t.filter((s) => !/^[A-Z].*\.$/.test(s) || bad.test(s) || s.length >= 190))); for (const s of t) for (const k of s.matchAll(/\{(\w+)\}/g)) ok(SF.keymap.get(k[1]), id + ': a key that exists, ' + k[1]); told[id] = t[0];
    ok(!/ground|building/.test(SF.aid.lostText(['ground', 'wall', 'gun', 'station'], m)), id + ': how the ships were lost, ' + SF.aid.lostText(['ground', 'wall', 'gun', 'station'], m)); for (const step of [1, 2]) ok(SF.aid.lines(m, step).every((l) => !bad.test(l.text)), id + ': the help of step ' + step + ' speaks of space, ' + J(SF.aid.lines(m, step).map((l) => l.text).filter((l) => bad.test(l))));
  }
  ok(/lab that is hurt most/.test(told['H/8']) && /net/.test(told['M/2']) && /cruisers/.test(told['H/12']), 'labs, net, cruisers: each its own'); ok(/orderMine/.test(told['H/8'])); SF.applyGameplayPreset('original'); ok(/orderAttack/.test(SF.aid.tip({ why: WAYS.labs, lost: [] }, M('H/8'))), 'ORIGINAL 1995: an order that is there'); }

// ---- stray shots at friends are forgiven in MODERN (wingCare; sf_mission.js): in the fight round the labs one of them changed sides in every fifth flight
{ const fire = (mode, every, n, quiet) => { SF.applyGameplayPreset(mode); SF.rng.init(); const g = game('H/8'), Q = g.mm, lab = Q.entries.find((e) => e && e.type === 34); let mutiny = -1; for (let i = 0; i < n; i++) { g.ticks += every; Q.attackedFriend(lab, lab.sdb, g.proxy); if (lab.sdb.side !== 1) { mutiny = i; break; } } if (quiet) { g.ticks += quiet; Q.attackedFriend(lab, lab.sdb, g.proxy); } return [Q.friendlyFire, mutiny]; };
  ok(fire('original', 1, 15)[0] === 15 && fire('original', 1, 200)[1] >= 15, 'ORIGINAL 1995: every shot counts, and a lab turns against him after ' + (fire('original', 1, 200)[1] + 1)); ok(J(fire('modern', 2, 12)) === '[1,-1]', 'MODERN: a burst is one mistake, ' + J(fire('modern', 2, 12)));
  ok(fire('modern', 25, 10, 25 * 60)[0] === 5, 'and one is forgotten every ten seconds, ' + fire('modern', 25, 10, 25 * 60)[0]); ok(fire('modern', 5, 900)[1] > 75, 'who keeps firing at his own still finds them against him, after ' + (fire('modern', 5, 900)[1] / 5 | 0) + ' s'); SF.applyGameplayPreset('original'); }

// ---- the map under the briefing: what is there, where it is, which way it looks
const F = SF.FrontEnd, words = (id) => F.mapLegend(M(id), { poly: new SF.World(c.SF_MAPS[M(id).map]).poly }).map((q) => q[1]).join(', ');
for (const [id, w] of [['T/8', 'start, station, satellite, mothership and route'], ['E/12', 'start, in the mothership, station, satellite, mothership and route, guns, missile sites'], ['M/2', 'start, in the mothership, satellite, pilot to protect, mothership and route, guns, missile sites'], ['E/2', 'start, enemy fighter, lab, mothership and route'], ['H/10', 'start, station, cruiser, satellite, marked fighter'], ['H/12', 'start, in the mothership, cruiser, enemy fighter, motherships']])
  ok(words(id) === w + ', + above you, \u2212 below you (cells)', id + ': the legend says what is on the map: ' + words(id));
ok(/buildings/.test(words('H/7')) && /cruiser/.test(words('H/7')) && !/above you/.test(words('H/7')), 'on a planet: buildings, no heights: ' + words('H/7'));
for (const id of IDS) { const g = game(id), L = F.mapShips(M(id)); for (const q of L) ok(g.ships.items.some((e) => Math.abs(SF.wrapDelta(e.x / P24 - q.x)) < 1 && Math.abs(SF.wrapDelta(e.y / P24 - q.y)) < 1), id + ': a ' + q.what + ' stands where the map shows it, ' + [q.x, q.y]); }

// the arrow of the start and the hulls look the way they fly: a start heading, a mothership on her path
for (const id of ['T/8', 'M/6', 'H/10', 'M/11', 'E/12', 'T/7']) {
  const g = game(id), s = F.mapStart(M(id)), sh = g.ship, a = s[3] / 8 * Math.PI * 2, ctl = new SF.PlayerControls(), x0 = g.mm.docked ? g.mm.docked.x / P24 : sh.x, y0 = g.mm.docked ? g.mm.docked.y / P24 : sh.y, x = sh.x, y = sh.y; for (let i = 0; i < (g.mm.docked ? 16 : 60); i++) g.tick(ctl, {});
 
  const dx = SF.wrapDelta(sh.x - x), dy = SF.wrapDelta(sh.y - y), l = Math.hypot(dx, dy); ok(Math.abs(SF.wrapDelta(s[0] - x0)) < 1.5 && Math.abs(SF.wrapDelta(s[1] - y0)) < 1.5, id + ': one starts where the arrow is'); ok(l > 0.5 && (-Math.sin(a) * dx - Math.cos(a) * dy) / l > 0.75, id + ': and flies the way it points, ' + ((-Math.sin(a) * dx - Math.cos(a) * dy) / l).toFixed(2));
}
console.log(passes + ' passed, ' + fails + ' failed'); if (fails) process.exit(1);
