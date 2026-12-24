// node tests/hints_test.js — the hints for a new pilot (sf_hints.js): each at its moment, one at a time, never twice when it was done, quiet on
// the way into the bay and in a fight; what the game says about the moment, from real flights; and every key they name exists.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { boot, Flight, Pilot } = require('./pilot.js');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passes = 0, fails = 0; const ok = (c, m) => { if (c) passes++; else { fails++; console.log('FAIL ' + m); } };
const c = boot(['T/1', 'T/2', 'T/4']), SF = c.SF; vm.runInContext(read('demo/js/sf_hints.js'), c, { filename: 'sf_hints.js' }); const S = 25;

// ---- the texts: short, plain, with keys that exist
for (const h of SF.HINTS) { const keys = h.text.match(/\{(\w+)\}/g) || []; ok(keys.every((k) => SF.keymap.actions.some((a) => a.id === k.slice(1, -1))), h.id + ': its keys exist'); ok(h.text.length < 110 && !/[!]/.test(h.text), h.id + ': short'); ok(h.most > 0 && h.after >= S, h.id + ': comes after a moment'); }

// ---- one at a time, a pause, never twice when done
{
  const H = new SF.Hints(), log = [], run = (n, s) => { for (let i = 0; i < n; i++) { const a = H.now; H.tick(Object.assign({}, s)); if (H.now !== a) log.push([H.t, H.now]); } };
  run(3 * S, { slow: true, calm: true }); ok(H.now === 'thrust', 'a slow start: the engine'); run(2 * S, { thrust: true, calm: true, targets: 3, crystal: true }); ok(H.now === null && H.seen.thrust === true, 'gone when he found it'); const t = H.t;
  run(14 * S, { thrust: true, calm: true, targets: 3 }); ok(log.some((q) => q[1] === 'target' && q[0] - t > 3 * S), 'the next one after a pause'); run(2, { thrust: true, calm: true, targets: 2 }); ok(H.now === null && H.seen.target === true, 'one target down: he knows');
  H.start(); run(20 * S, { thrust: true, calm: true, targets: 2 }); ok(H.now === null, 'and never again'); run(5 * S, { calm: true, crystal: true }); ok(H.now === 'crystal', 'a crystal near him'); run(1, { calm: true, took: true }); ok(H.seen.crystal === true && H.now === null, 'taken');
  H.start(); run(10 * S, { calm: true, way: true, crystal: true, targets: 1, slow: true }); ok(H.now === 'dock', 'on the way in only the frames'); run(2, { calm: true, slow: false }); ok(H.now === null, 'and gone with them'); run(300 * S, { calm: false, inside: false, mission: true }); ok(H.now === null && !H.shown.view && !H.shown.map, 'in a fight nobody is told about the map');
  H.start(); run(4 * S, { quiet: true, bay: true }); ok(H.now === 'launch', 'in the bay: how to get out, although all else is quiet'); run(1, { quiet: false, bay: false }); ok(H.now === null && H.seen.launch === true, 'out: he knows'); H.start(); run(60, { quiet: true, slow: true }); ok(H.now === null && H.t === 0, 'quiet means quiet');
  for (let i = 0; i < 9; i++) { H.start(); H.seen.view = i === 0 ? undefined : H.seen.view; run(120 * S, { calm: true, slow: false }); } ok(H.seen.view === 3, 'a hint nobody wants comes three times at the most (' + H.seen.view + ')'); H.start(); run(20 * S, { slow: true, prompt: true }); ok(H.now === null, 'not while the first prompt is still there');
  ok(JSON.stringify(SF.cleanHints({ dock: true, view: 99, evil: 1, map: -4, target: 'x' })) === JSON.stringify({ dock: true, map: 0, view: 3 }), 'junk of a save code is cleaned');
}
// ---- wingmen who only fly beside him while he is at a big ship: the order that sends them, until he has given it once
{
  const H = new SF.Hints(), run = (n, s) => { for (let i = 0; i < n; i++) H.tick(Object.assign({}, s)); }; H.seen = {}; run(9 * S, { thrust: true, idle: 4, big: true }); ok(H.now === null, 'not in the first seconds'); run(3 * S, { thrust: true, idle: 4, big: true }); ok(H.now === 'order', 'then the order'); run(1, { idle: 0, big: true, ordered: true }); ok(H.now === null && H.seen.order === true, 'given: he knows it');
  const c2 = boot(['M/6']), S2 = c2.SF; vm.runInContext(read('demo/js/sf_hints.js'), c2, { filename: 'sf_hints.js' }); const F = new Flight(S2, 'M/6', { mode: 'modern', supply: false }), big = F.M.entries.find((e) => e && e.type === 32), app = { game: F.g, ship: F.sh, dock: F.dockHelp, mark: { e: big, dist: 40 } }; for (let i = 0; i < 30; i++) F.tick();
  S2.giveOrder(F.g, 'regroup'); F.tick(); let s = S2.Hints.look(app, {}); ok(s.big && s.idle > 0 && !s.ordered, 'M/6: beside him ' + s.idle); app.mark.dist = 90; ok(!S2.Hints.look(app, {}).big, 'too far to attack it'); app.mark.dist = 40; ok(S2.giveOrder(F.g, 'mine', big).ok, 'the order'); F.tick(); s = S2.Hints.look(app, {}); ok(s.ordered, 'is seen');
  S2.applyGameplayPreset('original'); ok(S2.Hints.look(app, {}).idle === 0, 'ORIGINAL 1995 has no such order: no hint');
}
// ---- what the game says: from the bay out, targets, the way in
{
  const F = new Flight(SF, 'T/4', { seed: 1, supply: false }), app = { game: F.g, ship: F.sh, dock: F.dockHelp, scripted: false }; let bay = 0, out = 0; for (let i = 0; i < 200; i++) { F.held.clear(); if (F.M.dock.status === 3 && F.status === 'continue' && i > 60 && i % 10 === 0) { F.held.add('Space'); F.weapon = 0; } F.tick(); const s = SF.Hints.look(app, {}); if (s.bay) bay++; else if (bay) out++; }
  ok(bay > 20 && out > 50, 'T/4 begins in the bay and leaves it: ' + bay + ', ' + out); const s = SF.Hints.look(app, {}); ok(s.mission === true && s.targets > 0 && s.missiles === 0 && s.rack === 0, 'its targets are counted: ' + s.targets);
  const G = new Flight(SF, 'T/1', { seed: 0, supply: false }), a2 = { game: G.g, ship: G.sh, dock: G.dockHelp }, P = new Pilot(G, { hand: 'mouse', skill: 1, seed: 2 }); let way = 0; for (let i = 0; i < 4000 && !G.over && G.M.dock.status === 0; i++) { P.think(); G.tick(); if (SF.Hints.look(a2, {}).way) way++; } ok(way > 40, 'on T/1 the way in is seen (' + way + ' ticks)');
}
console.log(passes + ' passed, ' + fails + ' failed'); process.exitCode = fails ? 1 : 0;
