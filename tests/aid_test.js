// node tests/aid_test.js — help after two failed tries (sf_aid.js): what each step promises and does, who earns it and when it is offered, the
// HELP mark, the save code, the switch, and that nothing of it stays behind after the flight. One hard mission is flown with and without it
// by the pilot of tests/pilot.js; the whole table is tools/aid_metrics.js.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { boot, Flight, Pilot } = require('./pilot.js');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8'), J = (v) => JSON.stringify(v);
let passes = 0, fails = 0; const ok = (c, m) => { if (c) passes++; else { fails++; console.log('FAIL ' + m); } };

// ---- the steps: every mission has two, the second holds the first, every sentence can be read
const c = boot(['T/1', 'M/3', 'M/9', 'H/6', 'H/14']), SF = c.SF, A = SF.aid, READY = c.SF_MISSIONS.missions.filter((m) => !SF.missionNeeds(m).length && m.id[0] !== 'D');
const harder = { soft: -1, hull: -1, ward: 1, base: 1, time: 1, prey: -1, guns: -1, launch: -1, lives: 1 };      // in which direction a number helps
for (const m of READY) {
  const one = A.plan(m, 1), two = A.plan(m, 2); ok(Object.keys(A.plan(m, 0)).length === 0, m.id + ': step 0 is nothing'); ok(Object.keys(one).length >= 2 && Object.keys(two).length > Object.keys(one).length, m.id + ': two steps that differ');
  for (const k in one) ok(k in two && (two[k] - one[k]) * harder[k] >= 0, m.id + ': step 2 holds step 1 (' + k + ')'); for (const k in two) ok(k in A.MEASURES, m.id + ': a known measure, ' + k);
  for (const s of [1, 2]) for (const l of A.lines(m, s)) ok(/^[A-Z].*\.$/.test(l.text) && l.text.length < 92 && !/undefined|NaN|\d\.\d/.test(l.text), m.id + ' says: ' + l.text);
  ok(A.lines(m, 2).some((l) => l.more) && A.lines(m, 1).every((l) => l.more), m.id + ': what is new in a step is marked');
  if (/^space$/i.test(m.planet)) ok(![1, 2].some((s) => A.lines(m, s).some((l) => /ground|building|tank/i.test(l.text))), m.id + ': no word of a ground in space');
}
{
  const say = (id, s) => A.lines(SF.missionById(id), s).map((l) => l.text).join(' | ');
  ok(/You have \d:\d\d instead of \d:\d\d\./.test(say('T/5', 1)), 'a clock: ' + say('T/5', 1)); ok(/You can lose 20 buildings instead of 10\./.test(say('M/3', 1)), 'M/3: ' + say('M/3', 1));
  ok(/The fighters you protect|and the fighters you protect/.test(say('E/15', 1)), 'E/15 protects fighters: ' + say('E/15', 1)); ok(!/mothership/i.test(say('H/14', 2)), 'no mothership in H/14, none in the text'); ok(!/countdown|instead of \d:/.test(say('T/2', 2)), 'no clock, no word of it');
  ok(/The labs have four times/.test(say('E/2', 1)) && /The station and satellites have half/.test(say('T/8', 2)) && /The motherships have twice/.test(say('H/12', 1)), 'labs, a station and several motherships by their names');
}

// ---- in the running game: exactly these numbers move, and the mission's file, the options and the pilot's ship stay
{
  const file = J(c.SF_MISSIONS), m = SF.missionById('M/9'), plain = new Flight(SF, 'M/9', {}), base = SF.combatOptions.playerDamageScale, F = new Flight(SF, 'M/9', { help: 2 }), a = F.aid, mother = (q) => q.M.entries.find((e) => e && e.type === 33), foe = (q) => q.M.entries.find((e) => e && e.type >> 4 === 2 && e.sdb.side === 0);
  ok(mother(F).shields === mother(plain).shields * 2 && mother(F).perf.shields * 32 === mother(F).shields, 'the mothership has twice the shields'); ok(foe(F).perf.laserRate === Math.round(foe(plain).perf.laserRate / 2), 'cruisers fire half as often'); ok(foe(F).shields === foe(plain).shields / 2, 'and have half their shields');
  ok(F.g.combat.groundLaserRate === Math.round(plain.g.combat.groundLaserRate / 2) && F.g.combat.groundShipRate === Math.round(plain.g.combat.groundShipRate / 2), 'the guns and hangars on the ground too'); const near = (v) => Math.abs(SF.combatOptions.playerDamageScale - v) < 1e-6; ok(near(base / 2) && F.g.combat.lives === 5, 'half the damage, five lives');
  ok(J(F.sh.perf) === J(plain.sh.perf), 'the pilot\'s own ship is as it was'); ok(J(c.SF_MISSIONS) === file, 'the mission\'s file is as it was'); ok(a.names.length === Object.keys(A.plan(m, 2)).length && a.names.every((n) => n && n.length < 28), 'names for the HUD: ' + a.names.join(', '));
  SF.combatOptions.playerDamageScale = 1; A.tick(a); ok(near(0.5), 'HALF DAMAGE switched off in the pause menu counts with the help'); SF.combatOptions.playerDamageScale = 0.5; A.tick(a); ok(near(0.25), 'and on again'); F.g.combat.lives = 4; A.stop(a); ok(SF.combatOptions.playerDamageScale === 0.5 && F.g.combat.lives === 2, 'over: the option as it was, the two extra lives are gone'); SF.combatOptions.playerDamageScale = base;
}
{ // a clock that something on the ground starts later (H/6), the one of the mission (T/5) and the base of M/3
  const F = new Flight(SF, 'H/6', { help: 1 }), M = F.M; ok(M.timer <= 0, 'H/6 starts without a clock'); M.timer = 1000; A.tick(F.aid); ok(M.timer === 2000, 'the countdown gives twice the time'); M.timer = 1999; A.tick(F.aid); ok(M.timer === 1999, 'once'); A.stop(F.aid);
  const B = new Flight(SF, 'M/3', { help: 1 }); ok(B.M.hitsAllowed === 20 && SF.missionById('M/3').hitsAllowed === 10, 'M/3: twenty buildings instead of ten'); A.stop(B.aid);
}
{ // the ground: one crash takes its part and no more; without help it takes all
  const drop = (help) => { const F = new Flight(SF, 'H/14', { help, ship: Object.assign(SF.hangar.bare(), { shields: 3 }) }); for (let i = 0; i < 60; i++) F.tick(); const s = F.sh; s.safe = 0; const full = s.shields, w = s.perf.weapons.slice(); s.y_rot = (1 << 20) - 200000; s.y_dir = s.y_rot; s.speed = 2400; s.z = F.w.findHeight(s.x, s.y) / 8 + 1; for (let i = 0; i < 20; i++) F.tick(); if (F.aid) A.stop(F.aid); return { left: s.shields, full, same: J(w) === J(s.perf.weapons) }; };
  const no = drop(0), one = drop(1), two = drop(2); ok(no.left <= 0, 'a steep crash without help is the end: ' + J(no)); ok(one.left >= one.full * 0.4 && one.left < one.full && one.same, 'step 1: half of the shields at the most, nothing breaks: ' + J(one)); ok(two.left >= two.full * 0.6 && two.left < two.full, 'step 2: a third: ' + J(two));
}
{ // without help every tick is the mission's file, also after a flight with help in the same page
  const after = (help) => { const S = boot(['M/9']).SF, G = new Flight(S, 'M/9', { help }); for (let i = 0; i < 200; i++) G.tick(); if (G.aid) S.aid.stop(G.aid); return J([S.combatOptions, S.aidOptions, S.destructionOptions, S.missionById('M/9')]); };
  ok(after(0) === after(2), 'after a flight with help the page is as after one without');
}

// ---- who earns it and when it is offered
{
  const B = A.book, id = 'H/14'; B.put({}); ok(B.failed(id) === 0, 'one failed try: nothing'); ok(B.failed(id) === 1, 'two: step 1 is offered'); B.refuse(id); ok(B.at(id).e === 1 && B.at(id).on === 0, 'refused: earned, not in use'); ok(B.failed(id) === 0, 'never twice in a row after a refusal'); ok(B.failed(id) === 1, 'then again');
  B.use(id, 1); ok(B.at(id).on === 1 && B.failed(id) === 0 && B.failed(id) === 2, 'two failed tries with step 1: step 2 is offered'); B.use(id, 2); ok(B.at(id).on === 2 && B.failed(id) === 0 && B.failed(id) === 0 && B.failed(id) === 0, 'there is no step 3'); B.use(id, 9); ok(B.at(id).on === 2, 'and none can be switched on');
  B.won(id, 2); ok(B.at(id).on === 0 && B.at(id).e === 2, 'won with help: the next flight is without, the help stays earned'); B.won(id, 0); ok(J(B.all) === '{}', 'won without: a clean page'); ok(B.failed('T/1') === 0 && B.failed('T/2') === 0 && B.failed('T/1') === 1, 'every mission counts for itself'); B.put({});
}

// ---- the switch: MODERN only
ok(SF.GAMEPLAY_PRESETS.modern.failHelp === true && SF.GAMEPLAY_PRESETS.classic.failHelp === false && SF.GAMEPLAY_PRESETS.original.failHelp === false, 'MODERN has it, CLASSIC and ORIGINAL do not');
{ SF.applyGameplayPreset('classic'); ok(!A.usable('H/14'), 'off: no offer, no help'); SF.applyGameplayPreset('modern'); ok(A.usable('H/14') && !A.usable('X/1') && !A.usable(null), 'on, for a mission that is known'); }

// ---- the part of the page: a flight with help from map to end, the mark in the result, d.aid for the HUD
{
  const part = SF.parts.find((p) => p.id === 'aid'); ok(!!part, 'the part is registered'); const B = A.book, id = 'M/9'; B.put({});
  const app = (F) => ({ game: F.g, ship: F.sh, scripted: false }), begin = () => { const F = new Flight(SF, id, {}), a = app(F); part.map(a, F.g, {}); return { F, a }; }, d = {};
  let q = begin(); part.data(q.a, d); ok(d.aid === null && A.now === null, 'nobody asked: no help, d.aid is null'); part.stop(q.a); let res = { id, won: false }; part.end(q.a, res); ok(res.help === 0 && !res.offer && res.all === SF.missionById(id).ships.filter((s) => s.side === 0 && (s.kill === 1 || s.kill === 4)).length + SF.missionById(id).ground.filter((g) => g[2] === 0).length, 'failed once: no offer; ' + res.left + ' of ' + res.all + ' targets left');
  q = begin(); part.stop(q.a); res = { id, won: false }; part.end(q.a, res); ok(res.offer === 1, 'failed twice: the offer'); B.use(id, res.offer);
  q = begin(); part.data(q.a, d); ok(d.aid && d.aid.step === 1 && d.aid.on.length === Object.keys(A.plan(SF.missionById(id), 1)).length, 'with help: d.aid = ' + J(d.aid)); const base = SF.combatOptions.playerDamageScale; part.stop(q.a); ok(SF.combatOptions.playerDamageScale === 0.5 && base < 0.3, 'the damage option is back when the flight ends'); part.data(q.a, d); ok(d.aid === null, 'and d.aid is null'); res = { id, won: true }; part.end(q.a, res); ok(res.help === 1 && B.at(id).on === 0, 'won: the result knows the step');
  // a flight that is left counts when it had cost a ship; a scripted scene and the menu's backdrop never do
  B.put({}); q = begin(); part.stop(q.a); q = begin(); ok(B.at(id).f === 0, 'left without a loss: no failed try'); q.F.g.combat.lives = 2; part.stop(q.a); q = begin(); ok(B.at(id).f === 1, 'left with a ship lost: it counts'); q.F.g.combat.lives = 1; q.a.scripted = true; part.stop(q.a); q = begin(); ok(B.at(id).f === 1, 'a scripted scene does not');
  const G = new Flight(SF, id, {}); G.g.combat.lives = 1; part.map(app(G), G.g, {}); ok(G.g.combat.lives === 3, 'MODERN: every mission starts with three lives'); SF.applyGameplayPreset('classic'); const H = new Flight(SF, id, { mode: 'classic' }); H.g.combat.lives = 1; part.map(app(H), H.g, {}); ok(H.g.combat.lives === 1, 'CLASSIC: with what is left, as in 1995'); SF.applyGameplayPreset('modern'); part.stop(app(H)); part.map(app(H), H.g, { quiet: true }); B.put({});
}
{ // how a ship was lost, in words, and one sentence for the next try
  ok(A.lostText(['ground', 'cruiser', 'ground']) === '2 hit the ground, 1 shot down by a cruiser' && A.lostText(['gun']) === 'shot down from the ground' && A.lostText([]) === '', 'lost: ' + A.lostText(['ground', 'cruiser', 'ground']));
  { const m = SF.missionById('T/8'); ok(A.lostText(['wall', 'station', 'ground', 'gun'], m) === '2 hit a rock, 1 shot down by a station, 1 shot down by a gun', 'lost in space: ' + A.lostText(['wall', 'station', 'ground', 'gun'], m)); }
  for (const m of READY) for (const res of [{ why: 'MOTHERSHIP DESTROYED' }, { why: 'YOU HAVE RUN OUT OF TIME' }, { why: 'ENEMY VESSEL HAS LANDED' }, { why: 'DEFENCE TARGET DESTROYED' }, { why: 'STRATEGIC COMMAND OVERRUN' }].concat(['ground', 'wall', 'gun', 'hull', 'cruiser', 'station', 'fighter', 'satellite', 'tank'].map((k) => ({ why: '', lost: [k] })))) { const t = A.tip(res, m); if (!/^[A-Z].*\.$/.test(t) || t.length > 150 || /undefined/.test(t) || (/^space$/i.test(m.planet) && /ground|building|tank|cells/i.test(t) && !/MOTHERSHIP|TIME|LANDED|COMMAND/.test(res.why) && !/satellite|tank/.test(res.lost))) ok(false, m.id + ' ' + J(res) + ': ' + t); }
  ok(A.tip({ why: '', lost: [] }, SF.missionById('T/2')) === '', 'nothing to say: nothing is said'); for (const t of [A.tip({ why: '', lost: ['ground'] }, SF.missionById('T/2')), A.tip({ why: 'YOU HAVE RUN OUT OF TIME' }, SF.missionById('T/5'))]) for (const k of t.matchAll(/\{(\w+)\}/g)) ok(SF.keymap.get(k[1]), 'names a key that exists: ' + k[1]);
}

// ---- the menus and the save code, without a browser
{
  const store = {}, node = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, setAttribute() {}, innerHTML: '', textContent: '', className: '' });
  const p = { console, performance, setTimeout, clearTimeout, setInterval: () => 0, URLSearchParams, TextEncoder, TextDecoder, btoa, atob, localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } }, document: Object.assign(node(), { createElement: node, getElementById: () => null, body: node(), documentElement: node(), hidden: false }), navigator: {}, addEventListener() {}, requestAnimationFrame: () => 0, location: { href: 'http://x/', search: '' } };
  p.globalThis = p; p.window = p; p.self = p; vm.createContext(p); const NEED = ['maps/index.js', 'data/missions.js'].concat('core keys options tables fixed world weapons ships crystals hangar battle_cfg hints player mission panels briefs help frontend menu_title menu_options menu_battle menu_ship menu_free save aid'.split(' ').map((n) => 'js/sf_' + n + '.js'));
  for (const f of [...read('demo/index.html').matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]).filter((s) => NEED.includes(s))) vm.runInContext(read('demo/' + f), p, { filename: f }); p.SF.crystalSvg = () => '';
  const S = p.SF, B = S.aid.book, text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&middot;/g, '·').replace(/\s+/g, ' '); S.applyGameplayPreset('modern'); const calls = [], g = new S.FrontEnd({ startMission: (id, carry) => calls.push([id, carry]), quit: () => calls.push(['quit']), options: () => Object.assign({}, S.OPTION_DEFAULTS, { quality: 'high' }), ship: () => ({ ship: S.hangar.bare(), flying: false, on: true }), world: () => new Promise(() => {}) });
  // the mark: a clean result replaces a marked one, never the other way round; help is better than a cheat ship
  const rec = (score, cheat, help) => { g.record('T/2', score, 9, cheat, { help }); return g.progress.done['T/2']; };
  ok(J(rec(50, false, 1)) === J({ score: 50, ticks: 9, help: true }), 'won with help: the mark'); ok(rec(70, false, 2).score === 70 && g.progress.done['T/2'].help, 'a better score with help'); ok(rec(999, true, 0).score === 70, 'a cheat ship does not replace it'); ok(rec(3, false, 0).score === 3 && !g.progress.done['T/2'].help, 'a clean result does, with any score'); ok(rec(9999, false, 1).score === 3 && rec(9999, true, 1).score === 3, 'never the other way round'); ok(rec(5, false, 0).score === 5, 'clean: the higher score');
  g.progress.done = {}; rec(80, true, 1); ok(rec(10, true, 0).score === 10 && !g.progress.done['T/2'].help && rec(4, false, 1).score === 4 && g.progress.done['T/2'].help && !g.progress.done['T/2'].cheat, 'both marks, then one, then the lighter one');
  ok(/HELP<\/b> \u2713/.test(g.state(S.missionById('T/2')).label), 'the mission list shows HELP: ' + text(g.state(S.missionById('T/2')).label)); ok(J(S.cleanProgress({ done: { 'T/2': { score: 4, ticks: 9, help: true }, 'T/3': { score: 4, ticks: 9, help: 'yes' } } }).done) === J({ 'T/2': { score: 4, ticks: 9, help: true }, 'T/3': { score: 4, ticks: 9 } }), 'read back from the browser, true and nothing else');
  // the debrief
  const base = { id: 'H/14', title: 'x', won: false, why: '', score: 1, gained: 1, ticks: 100, hits: 1, ground: 0, air: 0, lives: 0, all: 48, left: 40, lost: ['cruiser'], news: [] }, page = (o) => { g.screen = 'debrief'; g.data = Object.assign({}, base, o); return g.h_debrief(); }; let h = page({});
  ok(!/aid:/.test(h) && /TRY AGAIN/.test(h) && /BRIEFING/.test(h) && /8 of 48/.test(h) && /shot down by a cruiser/.test(h) && !/undefined/.test(h), 'failed once: ' + text(h)); B.put({ 'H/14': { e: 1, on: 0 } }); h = page({ offer: 1 }); ok(/data-act="aid:take"/.test(h) && S.aid.lines(S.missionById('H/14'), 1).every((l) => h.includes(S.esc(l.text))) && /HELP mark/.test(h), 'the offer says exactly what it does: ' + text(h)); ok(/sf-first" role="button" data-act="retry"/.test(h) && !/sf-first" role="button" data-act="aid/.test(h), 'the focus is on TRY AGAIN');
  g.act('retry'); ok(B.at('H/14').no === 1 && J(calls.pop()) === J(['H/14', false]), 'TRY AGAIN refuses the offer'); h = page({ offer: 0 }); ok(/The briefing can switch on help/.test(h) && !/aid:take/.test(h), 'then only a quiet line'); page({ offer: 1 }); g.act('aid:take'); ok(B.at('H/14').on === 1 && J(calls.pop()) === J(['H/14', false]), 'TRY WITH HELP: on, and off one goes'); h = page({ help: 1 }); ok(/with help/.test(h) && /aid:off/.test(h), 'with help: the way back to without'); g.act('aid:off'); ok(B.at('H/14').on === 0 && calls.pop()[0] === 'H/14', 'WITHOUT HELP');
  B.put({ 'H/14': { e: 2, on: 1 } }); h = page({ help: 1, offer: 2 }); ok(/more help/i.test(h) && S.aid.lines(S.missionById('H/14'), 2).every((l) => h.includes(S.esc(l.text)) === l.more), 'step 2 says only what is new'); h = page({ won: true, help: 1, next: 'H/15', nextTitle: 'y' }); ok(/sf-helped">HELP/.test(h) && /it counts/.test(h), 'won with help: the mark in the debrief'); ok(!/sf-helped/.test(page({ help: 1 })), 'lost: no mark'); S.applyGameplayPreset('classic'); h = page({ offer: 1 }); ok(!/aid:|help/i.test(h.replace(/sf-\w+/g, '')), 'CLASSIC: not a word of help'); S.applyGameplayPreset('modern');
  // the briefing: only when it was earned; left and right switch it
  const brief = (id) => { g.screen = 'brief'; g.data = { id }; return g.h_brief(); }; g.redraw = () => {}; ok(!/aid:step/.test(brief('T/4')), 'not earned: no word in the briefing'); B.put({ 'H/14': { e: 2, on: 0 }, 'T/5': { e: 1, on: 1 } }); h = brief('H/14'); ok(/data-act="aid:step"/.test(h) && /OFF/.test(h) && /Very hard|Hard/.test(h), 'earned: HELP OFF'); g.n_brief(1, 'aid:step'); g.n_brief(1, 'aid:step'); ok(B.at('H/14').on === 2 && /STEP 2/.test(brief('H/14')), 'right, right: STEP 2'); g.n_brief(1, 'aid:step'); ok(B.at('H/14').on === 0, 'and round to OFF'); g.n_brief(-1, 'aid:step'); ok(B.at('H/14').on === 2, 'left: STEP 2');
  h = text(brief('T/5')); ok(/HELP ON/.test(h) && /with help/.test(h) && /TIME LIMIT \d:\d\d with help/.test(h), 'the briefing shows the longer time: ' + (/TIME LIMIT [^A-Z]*/.exec(h) || [])[0]); g.act('launch'); ok(J(calls.pop()) === J(['T/5', false]), 'LAUNCH'); page({ won: true, next: 'H/15' }); g.show = function (n, q) { this.screen = n; this.data = q || {}; }; g.act('next'); ok(g.screen === 'brief' && g.data.id === 'H/15' && g.data.carry, 'NEXT MISSION shows its briefing first'); g.act('launch'); ok(J(calls.pop()) === J(['H/15', true]), 'and the score goes on');
  // the save code: what was earned goes along; a code from before has no such part and changes nothing; nonsense is thrown away
  B.put({ 'H/14': { e: 1, on: 1, f: 1, no: 0 } }); const st = S.STORES.find((q) => q.id === 'aid'), parts = S.saves.now({ quality: 'high' }); ok(!!st && J(parts.aid) === J({ 'H/14': { e: 1, on: 1, f: 1, no: 0 } }) && store['idleStarF.aid'] === J(parts.aid), 'kept in the browser and in the code'); const back = S.saves.read(S.saves.write(parts)); B.put({}); S.saves.put(back.parts); ok(back.ok && J(B.all) === J(parts.aid), 'and comes back'); const old = S.saves.read(S.saves.write({ quality: 'high' })); S.saves.put(old.parts); ok(old.ok && !('aid' in old.parts) && J(B.all) === J(parts.aid), 'an older code still works and changes nothing here');
  const bad = S.saves.read(S.saves.write({ aid: { 'H/14': { e: 9, on: 7, f: -3, no: 'x', evil: '<b>' }, 'T/1': 'x', 'T/2': { e: 0, f: 0 }, '__x': { e: 1 }, 'H/7': { e: NaN, f: 1e9 } } })).parts.aid; ok(J(bad) === J({ 'H/7': { e: 0, on: 0, f: 99, no: 0 }, 'H/14': { e: 2, on: 2, f: 0, no: 1 } }) || J(bad) === J({ 'H/14': { e: 2, on: 2, f: 0, no: 1 }, 'H/7': { e: 0, on: 0, f: 99, no: 0 } }), 'nonsense is cut to size: ' + J(bad));
  g.progress.done = { 'T/2': { score: 1000, ticks: 1, help: true } }; ok(/1 with a HELP mark/.test(S.saves.list({ progress: g.progress })[0].text), 'the page SAVE names the mark: ' + S.saves.list({ progress: g.progress })[0].text);
}

// ---- flown: M/9 with the bare ship. Without help the mothership is gone after half a minute; with step 1 it is won
{
  const fly = (help, k) => { const F = new Flight(boot(['M/9']).SF, 'M/9', { seed: k * 17, help }), P = new Pilot(F, { hand: 'mouse', skill: 1, seed: k + 1 }); while (!F.over && F.t < 12000) { P.think(); F.tick(); } return F; };
  const no = [0, 1].map((k) => fly(0, k)), yes = [0, 1].map((k) => fly(1, k)); ok(no.every((F) => !F.won), 'without help: lost after ' + no.map((F) => Math.round(F.t / 25) + ' s').join(', ')); ok(yes.every((F) => F.won), 'step 1: won after ' + yes.map((F) => Math.round(F.t / 25) + ' s, ' + F.status).join(', ')); console.log('M/9: lost after ' + no.map((F) => Math.round(F.t / 25) + ' s').join(', ') + ' without help, won after ' + yes.map((F) => Math.round(F.t / 25) + ' s').join(', ') + ' with step 1');
}
console.log(passes + ' passed, ' + fails + ' failed'); if (fails) process.exit(1);
