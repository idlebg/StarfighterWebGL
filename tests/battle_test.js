// node tests/battle_test.js — battle mode (demo/js/sf_battle.js).
//   1. The battle that the original plays by itself, D/2: every frame of tests/fixtures/battle_D2.json, whose oracle
//      (tools/fighter_sim.py DemoBattle) equals the original's own game_demo() in machine code. "format" in the file explains it.
//   2. The same battle as the page plays it, every option of MODERN and WEAK armour on: the same end; the ships list full, lost
//      fighters come back without a streak across the map, the shared performance blocks stay as they are.
//   3. What is invented (B5a to B5d): the endless battle, one's own on ten maps with the largest fleets, last side standing, a
//      pilot who joins, dies and leaves, a person at the camera.
//
//   BATTLE_TRACE=N:FROM:TO node tests/battle_test.js      battle N of the fixture: our frame vector and rows of those frames
'use strict';
const fs = require('fs'), path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const S = require('./sim_state.js'), { s32, KEY_LIST, KEY_GONE, ONE } = S;
const T0 = Date.now(), TYPES = ['chase', 'cockpit', 'track', 'flyby'];

const readFixture = () => JSON.parse(fs.readFileSync(path.join(S.FIXDIR, 'battle_D2.json'), 'utf8'));
const newBattle = (ctx, cfg, o) => new ctx.SF.Game(new ctx.SF.World(ctx.SF_MAPS[ctx.SF.battleMap(ctx.SF.battleConfig(cfg))]), Object.assign({ battle: cfg }, o));
const drain = (g) => { for (const o of [g.ship, g.lasers, g.destr, g.bonus, g.arsenal, g.combat, g.fighters, g.mm]) o.events.length = 0; };

// ---- 1. a battle of the fixture: BATTLE_FIELDS of tools/fighter_sim.py, the ships' rows in every frame by their checksum
function replay(ctx, fx, n, trace, mock) {
  const b = fx.battles[n], SF = ctx.SF, words = fx.fighter_words, F = fx.vec_fields, out = { name: 'D/2 ' + b.seeds, frames: 0, most: 0, bad: null };
  const vecs = S.readRows(b.vec, F.length), kept = new Map();
  for (const r of S.readRows(b.rows, words.length + 1)) { if (!kept.has(r[0])) kept.set(r[0], []); kept.get(r[0]).push(r.subarray(1)); }
  const g = newBattle(ctx, { preset: 'D/2' }, { seeds: b.seeds }), B = g.battle, D = B.director;
  D.leaveWreck = 0;                                    // (invented, and never reached with the original's seeds)
  const check = (f, d) => {
    const theirs = kept.get(f), mine = S.fighterRows(ctx, g, words, [], true);
    const { sm, br, ex } = S.effectRows(ctx, g), lr = S.laserRows(g), sr = S.shipRows(g), st = g.combat.status, W = g.world;
    const at = g.ships.items.filter((e) => e.alive).indexOf(g.ships.now(D.entry));
    const maps = f % 32 === 0 ? S.fnvBytes(Buffer.concat([W.height, W.poly, g.destr.collision].map((a) => Buffer.from(a)))) : 0;
    const v = [SF.rng.s1, SF.rng.s2, d, S.STATUS[st.status], st.count, g.bonus.clock2, g.mm.timer, g.destr.score, sr.length, S.rowsFnv(sr), 0, lr.length, S.rowsFnv(lr),
      S.rowsFnv(sm.concat(br, ex)), S.fnvWords(S.flightWords(ctx, g.ship), S.BASIS), maps, D.x, D.y, D.z, TYPES.indexOf(D.type), at < 0 ? KEY_GONE : KEY_LIST + at, D.view, D.instance].map(s32);
    const want = vecs[f], diff = [], k = F.indexOf('rows_fnv');
    v[k] = theirs ? S.rowsFnv(fill(mine, theirs, words)) : want[k];
    if (theirs) {
      if (mine.length !== theirs.length) diff.push(mine.length + ' ships (oracle ' + theirs.length + ')');
      else mine.forEach((r, i) => { const q = S.byName(words, r, theirs[i]); if (q.length) diff.push('ship ' + i + ': ' + q.join(', ')); });
    }
    diff.push(...S.byName(F, v, want));
    if (trace && f >= trace[0] && f <= trace[1]) {
      console.log('F' + f + '  ' + F.map((q, i) => q + '=' + v[i]).join(' '));
      mine.forEach((r) => console.log('  ' + words.map((q, j) => q + '=' + r[j]).join(' ')));
    }
    if (diff.length) { out.bad = { f, diff }; return false; }
    return true;
  };
  if (!check(0, vecs[0][F.indexOf('draws')])) return out;
  for (let f = 1; f <= b.frames; f++) {
    ctx.draws = 0;
    if (B.over) { out.bad = { f, diff: ['over too early'] }; return out; }
    g.tick();
    if (mock === f) g.lasers.items[0].zv += 1;
    drain(g);
    out.most = Math.max(out.most, g.ships.count - 1);
    if (!check(f, ctx.draws)) return out;
    out.frames++;
  }
  if (!B.over || B.over.reason !== 'time' || B.over.ticks !== b.frames) out.bad = { f: b.frames, diff: ['not over: ' + JSON.stringify(B.over)] };
  return out;
}
// (the words that our big ships do not have, nothing reads them there, are the oracle's)
function fill(mine, theirs, words) {
  mine.forEach((r, i) => { if (theirs[i] && (r[1] >> 4) === 2) words.forEach((w, k) => { if (S.NOT_BIG.has(w)) r[k] = theirs[i][k]; }); });
  return mine;
}

function asThePagePlaysIt(ok, fx) {
  const c = S.loadGame([fx.map]), SF = c.SF, F = fx.vec_fields;
  SF.applyGameplayPreset('modern'); SF.destructionOptions.damageScale = 2; SF.flightOptions.steadyNose = true;
  const opts = JSON.stringify([SF.combatOptions, SF.flightOptions, SF.destructionOptions]);
  const g = newBattle(c, { preset: 'D/2' }, { perf: { engine: 7, control: 7, shields: 7, weapons: [7, 9, 9, 9, 9, 9, 9, 9, 0, 0, 0, 0, 0] }, god: true }), B = g.battle;
  const blocks = JSON.stringify(g.mission.performances), mine = JSON.stringify(g.ship.perf), e = g.mm.entries, slots = e.map((x) => x.slot);
  let most = 0, refused = 0, back = 0, streak = 0, high = 0, returned = 0;
  const add = g.ships.add; g.ships.add = function () { const r = add.apply(this, arguments); if (!r) refused++; return r; };
  while (!B.over && B.ticks < 9000) {
    g.tick(); most = Math.max(most, g.ships.count);
    for (const q of B.events) if (q.type === 'shipLost' && !q.big) {
      const s = q.entry; returned++;
      if (s.alive && s.shields === 96 && s.damage === 0 && g.ships.items.includes(s)) back++;
      if (!(s.born && s.px === s.x && s.py === s.y && s.pz === s.z)) streak++;
      if (s.z >> 24 < 50 || s.z >> 24 > 65) high++;
    }
    B.events.length = 0; drain(g);
  }
  const last = S.readRows(fx.battles[0].vec, F.length).pop(), at = (k) => last[F.indexOf(k)];
  ok(B.over && B.over.reason === 'time' && B.over.winner === null && B.over.ticks === 7745, 'the original ends by its timer after 5 min 7 s: ' + JSON.stringify(B.over));
  ok((SF.rng.s1 | 0) === at('s1') && (SF.rng.s2 | 0) === at('s2') && g.destr.score === at('score'), 'whatever the options of the page say, it is the same battle');
  ok(JSON.stringify([SF.combatOptions, SF.flightOptions, SF.destructionOptions]) === opts, 'and the options are untouched afterwards');
  ok(most === 63 && refused === fx.battles[0].coverage.ships_list_full, 'the full ships list: ' + most + ' slots, ' + refused + ' entries refused, as in the oracle');
  ok(returned === 180 && back === returned && high === 0, returned + ' fighters lost, all back as new, 50 to 65 cells high');
  ok(streak === 0, 'a fighter that comes back is not drawn between its old and its new place');
  ok(e.every((x, i) => (x.type >> 4) === 2 || (x.alive && x.slot === slots[i])), 'the fighters keep their slots');
  ok(JSON.stringify(g.mission.performances) === blocks && JSON.stringify(g.ship.perf) === mine, 'no hit on a fighter downgrades the shared performance blocks or the player\'s');
  ok(B.losses.friend.fighters + B.losses.enemy.fighters === returned && B.losses.friend.big + B.losses.enemy.big === fx.battles[0].coverage.big_ship_deaths && B.count('friend').fighters === 6 && B.count('enemy').fighters === 10, 'the losses are counted: ' + JSON.stringify(B.losses));
  ok(B.kills === 0, 'nobody flew, so nobody has kills');
}

// ---- 3. a battle until it is over or `max` ticks have gone. each(g, events of the battle) after every tick
function fly(g, max, each, ctrl) {
  const B = g.battle, end = B.ticks + max;
  while (!B.over && B.ticks < end) { g.tick(ctrl, { canSee: true }); const ev = B.events.splice(0); if (each) each(ev); drain(g); }
  return B;
}
const far = (a, b) => Math.max(Math.abs((a.x - b.x) | 0), Math.abs((a.y - b.y) | 0), Math.abs((a.z - b.z) | 0)) / ONE;

function endless(ok, fx) {
  const c = S.loadGame([fx.map]), SF = c.SF, g = newBattle(c, { preset: 'D/2', rule: 'endless', seed: 11 }), B = g.battle;
  let lost = 0, back = 0, near = 0, soon = 0, crowd = 0, wrong = 0; const at = {};
  fly(g, 25000, (ev) => {
    for (const e of ev) {
      if (e.type === 'shipLost' && e.big) { lost++; (at[e.side] = at[e.side] || []).push(B.ticks); }
      if (e.type !== 'bigReturned') continue;
      const s = e.entry, waited = B.ticks - at[e.side].shift(); back++;
      if (waited < 499 || waited > 1100) soon++;
      if (far(s, B.director) < 64 && waited <= 1000) near++;
      if (g.ships.items.some((q) => q !== s && q.kind === 'big' && q.alive && far(q, s) < 24)) crowd++;
      if (s.shields !== s.perf.shields << 5 || !s.born || !g.ships.items.includes(s) || g.mm.entries[s.sdb.index] !== s || s.sdb.side !== (e.side === 'friend' ? 1 : 0)) wrong++;
    }
  });
  const F = B.count('friend'), E = B.count('enemy'), due = B.gone.length;
  ok(!B.over && B.ticks === 25000 && B.ticksLeft === null, 'an endless battle has no end (' + B.ticks + ' ticks)');
  ok(lost >= 8 && back >= lost - 2 && F.big + E.big === 2 - due, 'big ships come back: ' + lost + ' lost, ' + back + ' returned');
  ok(soon === 0 && near === 0 && crowd === 0 && wrong === 0, 'after 20 s, out of the picture, away from the other one, as new: ' + [soon, near, crowd, wrong]);
  ok(F.fighters === 6 && E.fighters === 10, 'all fighters are still there');
  ok(B.director.entry && B.director.entry.alive, 'the camera has a ship');
}
// D/2 as last side standing: its two big ships would never meet
function lastSide(ok, fx) {
  const c = S.loadGame([fx.map]), ends = [1, 2, 3, 4, 5, 6].map((seed) => fly(newBattle(c, { preset: 'D/2', rule: 'last', seed }), 60000).over), wins = new Set(ends.map((o) => o.winner));
  ok(ends.every((o) => o.reason === 'won' && o.ticks < 12000) && wins.has('friend') && wins.has('enemy'), 'D/2 has a winner in minutes: ' + JSON.stringify(ends));
}

function ownBattles(ok) {
  const maps = ['ACADEMY1_BLNKBLNK', 'CHEM1_BLNKBLNK', 'DEATH1_M_18M_18', 'EARTH1_M_07M_07', 'ICE_FTRTEST', 'WARRIOR1_BLNKBLNK', 'BASIC_E_18E_18', 'PLASTIC_TRNING', 'SEA_E_20E_20', 'EARTH3_BLNKBLNK'];
  const c = S.loadGame(maps), SF = c.SF, L = SF.BATTLE_LIMITS, side = (f, type, big) => ({ fighters: f, type, big }), won = { friend: 0, enemy: 0, null: 0 }; let low = 1e9, bad = 0, lastBad = '', unplaced = 0;
  maps.forEach((map, i) => {
    const cfg = i === 0 ? { map, rule: 'last', seed: 3, friend: side(L.fighters, 'mixed', L.big), enemy: side(L.fighters, 'mixed', L.big) }
      : { map, rule: 'last', seed: i, friend: side((i * 5) % 9 + 1, 16 + i % 4, i % 3), enemy: side((i * 7) % 11 + 1, 'mixed', (i + 1) % 3) };
    const g = newBattle(c, cfg), B = g.battle, conf = B.cfg;
    unplaced += g.mm.entries.filter((e) => !g.ships.items.includes(e)).length + Math.abs(g.mm.entries.length - conf.friend.fighters - conf.friend.big - conf.enemy.fighters - conf.enemy.big);
    fly(g, 60000, () => { for (const e of g.mm.entries) if (e.alive && e.kind === 'big') low = Math.min(low, (e.z - g.world.findHeightFixed(e.x, e.y)) / ONE); });
    const o = B.over, f = B.count('friend'), e = B.count('enemy'), nf = f.fighters + f.big, ne = e.fighters + e.big;
    const right = o && (o.reason === 'won' ? (o.winner === 'friend' ? nf > 0 && ne === 0 : ne > 0 && nf === 0) : o.reason === 'draw' ? nf === ne && o.winner === null : nf !== ne);
    const all = f.fighters + B.losses.friend.fighters === conf.friend.fighters && e.big + B.losses.enemy.big === conf.enemy.big;
    if (!right || !all) { bad++; lastBad = map + ' ' + JSON.stringify([o, f, e, B.losses]); }
    if (o) won[o.winner] += 1;
  });
  ok(unplaced === 0, 'every ship of a fleet has a place, the largest fleets too (' + L.fighters + ' + ' + L.big + ' a side)');
  ok(bad === 0, 'ten battles on ten maps, nobody returns, the side with ships left has won ' + lastBad);
  ok(won.friend > 0 && won.enemy > 0, 'both sides can win: ' + JSON.stringify(won));
  ok(low > 5, 'the big ships stay clear of the ground: ' + low.toFixed(1) + ' cells');
}
function ownRules(ok) {
  const maps = ['ACADEMY1_BLNKBLNK', 'CHEM1_BLNKBLNK', 'DEATH1_M_18M_18', 'EARTH1_M_07M_07'], c = S.loadGame(maps), SF = c.SF, side = (f, type, big) => ({ fighters: f, type, big });
  // the same settings, straight and through the link, options on and off: the same battle; another seed: another one
  const cfg = SF.battleConfig({ map: maps[3], rule: 'time', minutes: 1, seed: 77, friend: side(5, 'mixed', 1), enemy: side(7, 18, 1) });
  const end = (x) => { const g = newBattle(c, x), B = fly(g, 9999); return JSON.stringify([B.over, B.losses, SF.rng.s1, SF.rng.s2, g.destr.score]); };
  const a = end(cfg); SF.applyGameplayPreset('modern'); const b = end(SF.battleFromQuery('?' + SF.battleLink(cfg))); SF.applyGameplayPreset('original');
  ok(a === b && JSON.parse(a)[0].ticks === 1500 && JSON.parse(a)[0].reason === 'time', 'a link gives the same battle, a time limit ends it: ' + a);
  ok(end(Object.assign({}, cfg, { seed: 78 })) !== a, 'another seed gives another battle');
  // as many ships on both sides when the time is up: the shields decide, 5 % at least. hurt: what each side has left at the end
  const even = (friend, enemy) => {
    const t = newBattle(c, { map: maps[2], rule: 'last', minutes: 1, friend: side(0, 16, 1), enemy: side(0, 16, 1) }), T = t.battle, part = [enemy, friend];
    fly(t, 1499); for (const x of t.mm.entries) x.shields = Math.round((x.perf.shields << 5) * part[x.sdb.side]); fly(t, 1); return T.over;
  };
  const same = even(0.8, 0.78), more = even(0.8, 0.7), less = even(0.5, 0.9);
  ok(same.reason === 'draw' && same.winner === null && same.ticks === 1500, 'as many ships and shields left when the time is up: a draw ' + JSON.stringify(same));
  ok(more.reason === 'time' && more.winner === 'friend' && less.reason === 'time' && less.winner === 'enemy', 'as many ships, more shields: that side ' + JSON.stringify([more, less]));
  const q = newBattle(c, { map: maps[2], rule: 'last', friend: side(0, 16, 1), enemy: side(0, 16, 1) }); q.battle.turned = true;
  q.mm.warUpdateShip = () => {}; fly(q, 9999);
  ok(q.battle.over.ticks === 4501, 'three minutes without a loss end it too: ' + JSON.stringify(q.battle.over));
  const r = newBattle(c, { map: maps[2], rule: 'last', minutes: 1, friend: side(0, 16, 2), enemy: side(0, 16, 1) }), R = fly(r, 9999);
  ok(R.over.reason === 'time' && R.over.winner === 'friend', 'more ships left when the time is up: that side ' + JSON.stringify(R.over));
}

function pilot(ok, fx, modes) {
  const c = S.loadGame([fx.map]), SF = c.SF, ctrl = new SF.PlayerControls(), perf = { engine: 3, control: 3, shields: 4, weapons: [3, 10, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  for (const mode of modes) {
    SF.applyGameplayPreset(mode);
    const g = newBattle(c, { preset: 'D/2' }), B = g.battle, P = g.proxy, sh = g.ship; let hurt = 0, hunters = 0, deaths = 0, over = 0, safe = 0, streak = 0;
    fly(g, 1700);
    ok(B.canJoin && B.count('friend').fighters === 6 && B.join({ perf }) && !B.join({ perf }), mode + ': the pilot joins once');
    ok(B.cfg.rule === 'endless' && !B.over && B.count('friend').fighters === 7 && g.ships.items.includes(P) && sh.shields === 128 && sh.perf !== perf, 'the 5 minutes become endless, he counts as a friend and flies the block he brought');
    ok(sh.z > 1 + SF.battleTop(g.world, sh.x, sh.y, 6) && sh.p.x === sh.x && sh.p.y === sh.y, 'he starts over the ground, without a streak');
    // a pilot who turns to the nearest enemy and fires
    const aim = () => {
      const foe = g.mm.entries.filter((e) => e.alive && e.sdb.side === 0).sort((a, b) => far(a, P) - far(b, P))[0], t = [0, 0, 0], to = (d) => Math.max(-12000, Math.min(12000, SF.rotDelta(d)));
      ctrl.thrust = 1024; ctrl.fire = 0; if (!foe || sh.shields <= 0) return;
      SF.targetFinderFull(P.x, P.y, P.z, foe.x, foe.y, foe.z, t); sh.x_rot = (sh.x_rot + to(t[0] - sh.x_rot)) & SF.ROT_LIMIT; sh.y_rot = (sh.y_rot + to(t[1] - sh.y_rot)) & SF.ROT_LIMIT; sh.z_rot = 0;
    };
    let since = 0; const seen = [];
    // (one flight is luck: of six others he survived three before the wingmen were changed. So he flies on until he has been shot down once)
    for (let more = 0; more < 4 && (!more || !deaths); more++) fly(g, 9000, (ev) => {
      aim(); since++;
      if (since <= 25 && sh.shields < sh.maxShields) hurt++;
      if (g.combat.events.some((q) => q.type === 'respawn')) { since = 0; safe++; if (!P.alive || sh.shields !== sh.maxShields || sh.p.x !== sh.x) streak++; }
      if (g.combat.events.some((q) => q.type === 'playerDestroyed')) deaths++;
      if (g.mm.entries.some((e) => e.alive && e.sdb.command === P)) hunters++;
      if (/gameover/.test(g.combat.status.status) || g.combat.lives < 2) over++;
      for (const e of ev) if (e.byPlayer) seen.push(e);
    }, ctrl);
    ok(hunters > 200, 'enemies go for him: in ' + hunters + ' ticks');
    ok(deaths > 0 && safe >= deaths - 1 && over === 0 && hurt === 0 && streak === 0, deaths + ' times shot down, always back, a second without damage, no game over: ' + [safe, over, hurt, streak]);
    ok(B.kills > 0 && seen.filter((e) => e.side === 'enemy').length === B.kills, 'his kills are counted: ' + B.kills);
    ok(!g.mm.events.some((e) => e.type === 'mutiny') && g.mm.entries.filter((e) => e.sdb.side === 1).length === 7, 'nobody changes sides');
    ok(B.leave() && !B.leave() && P.suspended && !B.joined && !sh.god && B.count('friend').fighters === 6, 'he leaves');
    let after = 0; const s1 = JSON.stringify([sh.x, sh.y, sh.z]);
    fly(g, 1500, () => { if (g.mm.entries.some((e) => e.alive && (e.sdb.command === P || e.target === P))) after++; }, ctrl);
    ok(after === 0 && JSON.stringify([sh.x, sh.y, sh.z]) === s1, 'nobody hunts him any more, his ship rests, the keys do nothing');
    ok(B.join({ god: true }) && B.kills > 0, 'and comes back'); let dead = 0;
    fly(g, 3000, () => { aim(); if (sh.shields < sh.maxShields - 60) dead++; }, ctrl);
    ok(dead === 0 && sh.god && B.joined, 'with god mode nothing hurts him');
  }
}
function joined(ok, fx) {
  const c = S.loadGame([fx.map]), SF = c.SF, ctrl = new SF.PlayerControls();
  SF.applyGameplayPreset('original');
  const g = newBattle(c, { preset: 'D/2', rule: 'last', mode: 'join', seed: 4 }), B = g.battle; let left = null;
  ok(B.joined && B.count('friend').fighters === 7, 'mode join: he is in it from the start');
  fly(g, 40, null, ctrl); g.ship.shields = 0;
  fly(g, 200, (ev) => { for (const e of ev) if (e.type === 'left') left = e; }, ctrl);
  ok(left && left.shotDown && !B.joined && !B.canJoin && !B.join() && B.losses.friend.fighters >= 1 && B.director.entry !== g.proxy, 'last side standing: shot down, he watches the rest');
  fly(g, 60000, null, ctrl);
  ok(B.over && !B.join() && B.ticks === B.over.ticks, 'which has an end: ' + JSON.stringify(B.over));
}

function camera(ok, fx) {
  const c = S.loadGame([fx.map]), SF = c.SF, g = newBattle(c, { preset: 'D/2', rule: 'last', seed: 9 }), B = g.battle, D = B.director, n = g.mm.entries.length, all = new Set();
  fly(g, 10);
  const r = [SF.rng.s1, SF.rng.s2].join(), cut = D.cutTick;
  for (let i = 0; i < n; i++) { D.next(1); all.add(D.entry); }
  const e = D.entry; D.next(1); D.next(-1);
  ok(all.size === n && D.entry === e && D.auto === false && D.cutTick !== cut, 'next goes through all ' + n + ' ships and back');
  for (const t of ['track', 'flyby', 'chase', 'cockpit']) { D.setType(t); if (D.type !== t) ok(false, t); fly(g, 40); if (D.type !== t || D.entry !== e && e.alive) ok(false, t + ' stays'); }
  D.setType('nonsense'); ok(D.type === 'cockpit', 'only the four cameras');
  D.auto = true; const s = [SF.rng.s1, SF.rng.s2].join(); D.auto = false; D.next(1); D.setType('flyby');
  ok(s === [SF.rng.s1, SF.rng.s2].join() && r !== s, 'the person at the camera draws no arm_random');
  // the ship that is watched dies: the camera stays 4 s, then takes another one; by itself and by hand
  for (const auto of [true, false]) {
    D.auto = auto; if (!D.entry.alive) D.next(1); D.auto = auto; const w = D.entry; w.shields = 0; let stay = 0;
    fly(g, 160, () => { if (D.entry === w && !w.alive) stay++; });
    ok(!w.alive && stay >= (auto ? 1 : 100) && stay <= 101 && D.entry !== w && D.entry.alive, 'it leaves the wreck after ' + stay + ' ticks');
  }
}

// ---- in space (invented: everything but D/1's five minutes): one's own battle among 256 guns, the original's one without an end, where its three stations have
// no path to come back on
function inSpace(ok) {
  const c = S.loadGame(['SPACE_BLANK', 'BLANK_H_09BLNK']), SF = c.SF; c.SF_SPACE_MAPS = c.SF_SPACE_MAPS || [{ name: 'SPACE_BLANK', graphics: 'SPACE' }, { name: 'BLANK_H_09BLNK', graphics: 'SPACE' }];
  const L = SF.BATTLE_LIMITS, side = { fighters: L.fighters, type: 'mixed', big: L.big }, cfg = { map: 'BLANK_H_09BLNK', rule: 'last', seed: 5, friend: side, enemy: side }, g = newBattle(c, cfg);
  ok(g.battle.cfg.map === 'BLANK_H_09BLNK' && g.world.space, 'a battle of one\'s own can be in space'); let far = 0; const t = fly(g, 40000, () => { for (const e of g.mm.entries) if (e.alive) far = Math.max(far, Math.abs(e.z / ONE)); });
  ok(g.battle.over && far < 200, 'it comes to an end, and nobody drifts away: ' + JSON.stringify(g.battle.over) + ', ' + far.toFixed(0) + ' cells high at most');
  const e = newBattle(c, { preset: 'D/1', rule: 'endless', seed: 7 }), B = e.battle; const starts = e.mm.data.ships.filter((s) => s.type === 34).map((s) => s.start); let back = 0, right = 0, seen = new Set(e.mm.entries);
  fly(e, 16000, () => { for (const s of e.mm.entries) if (!seen.has(s)) { seen.add(s); if (s.type === 34) { back++; if (starts.some((p) => Math.abs(s.x / ONE - p[0]) < 1 && Math.abs(s.y / ONE - p[1]) < 1)) right++; } } });
  ok(!B.over && B.losses.friend.big > 0 && back > 0 && B.count('enemy').fighters === 10 && B.count('friend').fighters === 6, 'without an end: ' + B.losses.friend.big + ' stations lost, ' + back + ' times one came back');
  ok(right === back, 'each where it stood at the start');
  ok(SF.battleConfig({ map: 'BLANK_H_09BLNK', hour: 23 }).hour === undefined && SF.battleConfig({ map: fxMap(c), hour: 23 }).hour === (fxMap(c) ? 23 : undefined), 'space has no hour of the day');
}
const fxMap = (c) => ((c.SF_MAP_INDEX || [])[0] || {}).name;

const JOBS = { space: inSpace, page: asThePagePlaysIt, endless, last: lastSide, own: ownBattles, rules: ownRules, pilot: (ok, fx) => pilot(ok, fx, ['original']), pilotModern: (ok, fx) => pilot(ok, fx, ['modern']), joined, camera };
if (!isMainThread) {
  const fx = readFixture(), J = workerData; let r;
  const crash = (e) => String(e.stack).split('\n').slice(0, 5).join(' ');
  if (J.job) { r = { oks: [] }; try { JOBS[J.job]((x, msg) => r.oks.push([!!x, J.job + ': ' + msg]), fx); } catch (e) { r.oks.push([false, J.job + ': ' + crash(e)]); } }
  else try { r = replay(S.loadGame([fx.map]), fx, J.n, null, J.mock); } catch (e) { r = { name: 'battle ' + J.n, frames: 0, bad: { f: -1, diff: [crash(e)] } }; }
  r.secs = (Date.now() - T0) / 1000; parentPort.postMessage(r);
} else if (process.env.BATTLE_TRACE) {
  const [n, lo, hi] = process.env.BATTLE_TRACE.split(':').map(Number), fx = readFixture(), r = replay(S.loadGame([fx.map]), fx, n, [lo, hi]);
  console.log(r.bad ? 'first divergence at frame ' + r.bad.f + ':\n  ' + r.bad.diff.join('\n  ') : 'equal, ' + r.frames + ' frames');
} else main();

async function main() {
  const t0 = Date.now(), fx = readFixture();
  let passes = 0, fails = 0, frames = 0;
  const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL ' + msg); } if (process.env.BATTLE_SAY) console.log((c ? '  ok ' : '     ') + msg); return c; };
  const jobs = fx.battles.map((_, n) => ({ n })).concat({ n: 0, mock: 700 }, Object.keys(JOBS).map((job) => ({ job })));
  const results = await Promise.all(jobs.map((job) => new Promise((res, rej) => { const w = new Worker(__filename, { workerData: job }); w.once('message', res); w.once('error', rej); })));
  const m = results[fx.battles.length];
  ok(m.bad && m.bad.f === 700 && /lasers_fnv/.test(m.bad.diff[0]), 'the harness sees one wrong word: ' + JSON.stringify(m.bad));
  results.forEach((r, i) => {
    if (process.env.BATTLE_SAY) console.log((jobs[i].job || 'battle ' + jobs[i].n) + ' ' + r.secs + ' s');
    if (r.oks) for (const [c, msg] of r.oks) ok(c, msg);
    else if (i < fx.battles.length) { frames += r.frames; ok(!r.bad, r.name + (r.bad ? ': diverges at frame ' + r.bad.f + ' — ' + r.bad.diff.join('; ') : '')); }
  });
  console.log(fx.battles.length + ' battles, ' + frames + ' frames equal to the oracle, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  console.log(passes + ' passed, ' + fails + ' failed');
  process.exit(fails ? 1 : 0);
}
