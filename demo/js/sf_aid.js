// sf_aid.js — easier after failing (invented; block A): two failed tries of the same mission earn it help. The debrief offers it and says
// exactly what it does; the player decides, and the briefing keeps it. Two steps. SF.aidOptions.failHelp, MODERN only: with the switch off
// nothing here runs, and a mission is the file's.
//   SF.aid.plan(m, step)      what a mission gets: { soft: 0.5, hull: 0.5, ward: 2, .. } (MEASURES below; numbers from tools/aid_metrics.js)
//   SF.aid.lines(m, step)     the same in plain sentences [{ id, text, more }]        more: new in this step
//   SF.aid.begin(game, plan) -> a, tick(a), stop(a)      help in a running game. The mission's file, the kept ship and the options stay as they are
//   SF.aid.book               who failed what: { e: steps earned, on: step in use, f: failed tries with it, no: 1 refused last time, g: 1 given: a mission that is seldom won with
//                             the ship as it is (SF.hangar.ODDS) offers its first step in the briefing from the first try } a mission
// A mission won with help counts and keeps its score; `help: true` marks it until it is won without (sf_frontend.js, record).
// A part of the page: SF.addPart, sf_core.js. The menu's side of it is at the end.
(function (root) {
  'use strict';
  const SF = root.SF, STEPS = 2, TRIES = 2, STORE = 'idleStarF.aid';
  const FTR = 1, BIG = 2, SAT = 5, CAR = 7, cls = (s) => s.type >> 4, MOTHER = 33;      // SF.SHIP_CLASS
  const NAMES = { [FTR]: ['fighter', 'fighters'], [BIG]: ['cruiser', 'cruisers'], [SAT]: ['satellite', 'satellites'], [CAR]: ['tank', 'tanks'], station: ['station', 'stations'] };
  const mmss = (t) => { t = Math.round(t * 32 / SF.TICK_HZ); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  const and = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

  // what a mission is made of, as far as help goes. m: a record of demo/data/missions.js
  function about(m) {
    const kept = m.ships.filter((s) => SF.missionShipKept(m, s)), perf = (s) => m.performances[cls(s) === SAT ? 8 : cls(s) === CAR ? 9 : (cls(s) === FTR ? 1 : 5) + (s.type & 15)] || {};
    const space = String(m.planet).toUpperCase() === 'SPACE', station = (s) => space && s.type === 34;      // (on a planet 34 is a cruiser: sf_goal.js)
    const enemy = kept.filter((s) => s.side === 0), prey = enemy.filter((s) => s.kill === 1 || s.kill === 4), ward = kept.filter((s) => s.side === 1 && (s.kill === 2 || s.kill === 3));
    return { space, station, prey, mother: ward.some((s) => s.type === MOTHER), mothers: ward.filter((s) => s.type === MOTHER).length, others: ward.some((s) => s.type !== MOTHER), labs: ward.some(station), race: prey.some((s) => s.kill === 4), hard: prey.some((s) => perf(s).shields >= 7),
      launch: m.hangarCapacity > 0 || enemy.some((s) => cls(s) === BIG && perf(s).launchRate > 0), guns: m.difficulty >= 48 || enemy.some((s) => perf(s).laserRate > 0),
      fleet: enemy.filter((s) => cls(s) === BIG && perf(s).laserRate > 0).length > 1, base: m.hitsAllowed > 0, long: m.ground.filter((g) => g[2] === SF.GROUND.DESTROY).length + prey.length >= 60,
      clock: m.missionTimer > 0 ? 1 : m.ground.some((g) => g[2] === SF.GROUND.TOGGLETIMER || g[2] === SF.GROUND.SETSHIPSHIELD) ? 2 : 0 };
  }

  // ---- what can be made easier. name: for the HUD; say(v, m, q): the sentence of the offer; act(a, v): in the running game
  const MEASURES = {
    // the ground: one crash, with its bumps of the next second, takes this part of the shields at the most, and no equipment. It is what costs
    // new pilots most of their ships
    soft: { name: 'softer ground', inSpace: 'softer rocks', say: (v, m, q) => 'Flying into ' + (q.space ? 'a rock' : 'the ground') + ' takes ' + (v > 0.4 ? 'half' : 'a third') + ' of your shields at most.', act(a, v) {
      const g = a.g, sh = g.ship, hit = sh.checkShippyCollision; let until = -1, left = 0;
      sh.checkShippyCollision = function () {
        const was = this.shields, P = this.perf, e = P.engine, c = P.control, s = P.shields, w = P.weapons.slice(); hit.call(this); const lost = was - this.shields; if (lost <= 0) return;
        if (g.ticks > until) { until = g.ticks + SF.TICK_HZ; left = Math.max(1, Math.round((s << 5) * v)); }
        const pay = Math.min(lost, left); left -= pay; if (pay < lost) { this.shields = was - pay; P.engine = e; P.control = c; P.shields = s; w.forEach((n, i) => { P.weapons[i] = n; }); }
      };
    } },
    hull: { name: 'half damage', say: () => 'Every hit costs you half as much.', act(a, v) { a.hurt = v; } },
    ward: { name: 'more shields for your ships', say: (v, m, q) => (q.mother ? 'The mothership' + (q.mothers > 1 ? 's' : '') + (q.others ? ' and the fighters you protect have' : q.mothers > 1 ? ' have' : ' has') : q.labs ? 'The labs have' : 'The fighters you protect have') + (v < 3 ? ' twice' : ' four times') + ' the shields.',
      act(a, v) { for (const e of a.g.mm.entries) if (e && e.sdb.side === 1 && (e.sdb.kill === 2 || e.sdb.kill === 3)) a.shields(e, v); } },
    base: { name: 'a stronger base', say: (v, m) => 'You can lose ' + Math.round(m.hitsAllowed * v) + ' buildings instead of ' + m.hitsAllowed + '.', act(a, v) { a.g.mm.hitsAllowed = Math.round(a.g.mm.hitsAllowed * v); } },
    time: { name: 'more time', say: (v, m, q) => (q.clock === 1 ? 'You have ' + mmss(m.missionTimer * v) + ' instead of ' + mmss(m.missionTimer) + '.' : 'Every countdown gives you twice the time.'),
      act(a, v) { a.time = v; a.clock = 0; } },
    prey: { name: 'weaker targets', say: (v, m, q) => { const of = (s) => (q.station(s) ? 'station' : cls(s)), k = ['station', BIG, SAT, CAR, FTR].filter((c) => q.prey.some((s) => of(s) === c)), one = q.prey.length < 2; return 'The ' + (k.indexOf(FTR) >= 0 ? 'marked ' : '') + and(k.map((c) => NAMES[c][q.prey.filter((s) => of(s) === c).length < 2 ? 0 : 1])) + (one ? ' has half its' : ' have half their') + ' shields.'; },
      act(a, v) { for (const e of a.g.mm.entries) if (e && e.sdb.side === 0 && (e.sdb.kill === 1 || e.sdb.kill === 4)) a.shields(e, v); } },
    guns: { name: 'slower guns', say: () => 'Enemy guns fire half as often.', act(a, v) {
      const C = a.g.combat; C.groundLaserRate = Math.round(C.groundLaserRate * v); C.groundSamRate = Math.round(C.groundSamRate * v);
      a.enemies((p) => { p.laserRate = Math.round(p.laserRate * v); p.missileRate = Math.round(p.missileRate * v); });
    } },
    launch: { name: 'fewer fighters', say: () => 'Half as many enemy fighters take off.', act(a, v) {
      const g = a.g, D = g.destr, P = g.world.poly, cap = D.hangarCapacity > 0 ? Math.max(1, Math.round(D.hangarCapacity * v)) : 0; g.combat.groundShipRate = Math.round(g.combat.groundShipRate * v);
      for (let i = 0; i < P.length; i++) if (P[i] === 7 || P[i] === 8) D.collision[(i & ~127) | ((i + 1) & 127)] = cap; D.hangarCapacity = cap;
      a.enemies((p) => { p.launchRate = Math.round((p.launchRate || 0) * v); });
    } },
    lives: { name: 'five lives', say: () => 'You have five lives instead of three.', act(a, v) { a.g.combat.lives += v; a.extra = v; } },
  };
  const ORDER = Object.keys(MEASURES);

  function plan(m, step) {
    const q = about(m), L = {}; if (!(step > 0)) return L;
    L.soft = 0.5; L.hull = 0.5; if (q.mother || q.others) L.ward = q.others ? 4 : 2; if (q.base) L.base = 2; if (q.clock) L.time = 2; if (q.fleet) L.guns = 0.5; if (q.race || (q.long && q.hard)) L.prey = 0.5; if (q.long) L.lives = 2;
    if (step < 2) return L;
    L.soft = 0.33; if (q.hard) L.prey = 0.5; if (q.guns) L.guns = 0.5; if (q.launch) L.launch = 0.5; L.lives = 2; return L;
  }
  function lines(m, step) {
    const now = plan(m, step), was = plan(m, step - 1), q = about(m);
    return ORDER.filter((id) => now[id] !== undefined).map((id) => ({ id, text: MEASURES[id].say(now[id], m, q), more: was[id] !== now[id] }));
  }

  // help in a game that was just built. Everything it changes belongs to this game: the blocks of the mission's file are copied before they are
  // changed, the damage option is put back by stop(), the pilot's own ship gets nothing it would keep
  function begin(game, list) {
    const M = game.mm, own = new Map(), copy = (p) => { let q = own.get(p); if (!q) { q = Object.assign({}, p); own.set(p, q); own.set(q, q); } return q; };
    const a = { g: game, plan: list, names: ORDER.filter((id) => list[id] !== undefined).map((id) => (game.world.space && MEASURES[id].inSpace) || MEASURES[id].name), hurt: 1, time: 0, clock: 0, extra: 0,
      enemies(f) {      // the performance blocks of the other side, each once: those in the air and those that are launched later (block 0 is a lent ship of the player's)
        for (const e of M.entries) if (e && e.sdb.side === 0 && e.perf) e.perf = copy(e.perf);
        game.mission = Object.assign({}, game.mission, { performances: game.mission.performances.map((p, i) => (i && p ? copy(p) : p)) }); for (const p of new Set(own.values())) f(p);
      },
      shields(e, k) { e.perf = Object.assign({}, e.perf, { shields: Math.max(1, Math.round(e.perf.shields * k)) }); e.shields = e.perf.shields << 5; } };
    for (const id of ['guns', 'launch', 'ward', 'prey', 'base', 'hull', 'soft', 'lives', 'time']) if (list[id] !== undefined) MEASURES[id].act(a, list[id]);
    a.base = SF.combatOptions.playerDamageScale; a.set = SF.combatOptions.playerDamageScale = mine(a.base * a.hurt); tick(a); return a;
  }
  const mine = (v) => v * (1 + 1e-9);      // a number that no option has: so it shows when the player has changed the option in the pause menu
  function tick(a) {
    const CO = SF.combatOptions, M = a.g.mm;
    if (CO.playerDamageScale !== a.set) { a.base = CO.playerDamageScale; a.set = CO.playerDamageScale = mine(a.base * a.hurt); }      // (the options were changed in the pause menu)
    if (a.time) { if (M.timer > a.clock) M.timer = Math.round(M.timer * a.time); a.clock = M.timer; }                            // the clock of the mission, or one that something on the ground has started
  }
  // over: the option as it was; the ships it gave do not go on into the next mission
  function stop(a) { if (SF.combatOptions.playerDamageScale === a.set) SF.combatOptions.playerDamageScale = a.base; a.g.combat.lives = Math.max(1, a.g.combat.lives - a.extra); a.over = true; }

  // ---- who failed what, kept in this browser
  const int = (v, hi) => (Number.isFinite(v) ? Math.max(0, Math.min(hi, Math.floor(v))) : 0);
  SF.cleanAid = function (v) {
    const o = {}, all = SF.MISSIONS_READY || Object.keys(v || {}); if (v && typeof v === 'object' && !Array.isArray(v)) for (const id of all) if (Object.prototype.hasOwnProperty.call(v, id) && v[id] && typeof v[id] === 'object') {
      const q = v[id], e = int(q.e, STEPS), r = { e, on: Math.min(e, int(q.on, STEPS)), f: int(q.f, 99), no: q.no ? 1 : 0 }; if (q.g && e) r.g = 1; if (r.e || r.f) o[id] = r;
    } return o;
  };
  const book = {
    all: null,
    load() { try { this.all = SF.cleanAid(JSON.parse(root.localStorage.getItem(STORE) || '{}')); } catch (e) { this.all = {}; } return this.all; },
    put(v) { this.all = SF.cleanAid(v); this.keep(); },
    keep() { try { root.localStorage.setItem(STORE, JSON.stringify(this.all)); } catch (e) { /* file:// may refuse */ } },
    at(id) { const all = this.all || this.load(); return all[id] || { e: 0, on: 0, f: 0, no: 0 }; },
    // a failed try. -> the step to offer now, or 0: after two tries without a new step, and again after every other failure as long as it is not used
    failed(id) {
      const r = Object.assign({}, this.at(id)); let offer = 0; r.f = Math.min(99, r.f + 1);
      if (r.on === r.e) { if (r.f >= TRIES && r.e < STEPS) { offer = r.e += 1; r.f = 0; r.no = 0; } } else if (r.no) r.no = 0; else offer = r.e;
      this.all[id] = r; this.keep(); return offer;
    },
    give(id) { const r = Object.assign({}, this.at(id)); if (r.e) return; r.e = 1; r.g = 1; this.all[id] = r; this.keep(); },
    use(id, step) { const r = Object.assign({}, this.at(id)); r.on = Math.max(0, Math.min(r.e, step)); r.f = 0; r.no = 0; this.all[id] = r; this.keep(); },
    refuse(id) { const r = this.at(id); if (r.on < r.e) { this.all[id] = Object.assign({}, r, { no: 1 }); this.keep(); } },
    // won: without help the page is clean again; with it the next flight is without, and the help stays earned
    won(id, step) { const r = this.at(id); if (step) this.all[id] = Object.assign({}, r, { on: 0, f: 0, no: 0 }); else delete this.all[id]; this.keep(); },
  };
  const usable = (id) => !!(SF.aidOptions.failHelp && id && SF.missionById(id));

  // ---- how the ships of this flight were lost, for the debrief (it only reads the events of a tick, before sf_main.js has used them up)
  const whose = (o) => (typeof o === 'number' || !o ? 'gun' : { big: SF.isStation && SF.isStation(o) ? 'station' : 'cruiser', fighter: 'fighter', sat: 'satellite', car: 'tank' }[o.kind] || 'gun');
  const log = { t: 0, pain: {}, lost: [], start() { this.t = 0; this.pain = {}; this.lost = []; } };
  function watch(app) {
    const P = log.pain, hurt = (k, n) => { if (n > 0) P[k] = (P[k] || 0) + n; };
    if (++log.t % SF.TICK_HZ === 0) for (const k in P) P[k] *= 0.5;                       // what hurt last counts most
    for (const e of app.ship.events) if (e.type === 'dent') hurt('ground', e.damage); else if (e.type === 'ram') hurt('wall', e.damage);
    for (const e of app.game.combat.events) {
      if (e.type === 'thud' && (e.ship === app.proxy || e.o === app.proxy)) { const o = e.ship === app.proxy ? e.o : e.ship; if (o && o.kind === 'big') hurt('hull', 12); }
      if (e.type === 'laserHit' && e.player) hurt(whose(e.owner), 1 + 2 * e.power); else if (e.type === 'missileHit' && e.o.isPlayer) hurt(whose(e.m.owner), 50);
      else if (e.type === 'playerDestroyed') { log.lost.push(Object.keys(P).sort((a, b) => P[b] - P[a])[0] || 'gun'); log.pain = {}; }
    }
  }
  const LOST = { ground: 'hit the ground', wall: 'hit a building', hull: 'flew into a big ship', gun: 'shot down from the ground', cruiser: 'shot down by a cruiser', station: 'shot down by a station', fighter: 'shot down by a fighter', satellite: 'shot down by a satellite', tank: 'shot down by a tank' };
  const LOST_SPACE = Object.assign({}, LOST, { ground: 'hit a rock', wall: 'hit a rock', gun: 'shot down by a gun' });
  const lostText = (list, m, space) => { const L = (m ? about(m).space : space) ? LOST_SPACE : LOST, n = {}; for (const k of list) n[L[k]] = (n[L[k]] || 0) + 1; return Object.keys(n).sort((a, b) => n[b] - n[a]).map((w) => (list.length > 1 ? n[w] + ' ' : '') + w).join(', '); };
  // the ship that was lost just now, for the message in flight: 'SHOT DOWN BY A FIGHTER', 'YOU HIT THE GROUND'
  const lastLost = (m, space) => { const t = log.lost.length ? lostText(log.lost.slice(-1), m, space).toUpperCase() : ''; return /^(HIT|FLEW)/.test(t) ? 'YOU ' + t : t; };
  // one sentence for the next try: what ended this one. m: the mission
  const TIPS = {
    ground: 'The ground was your worst enemy. Come down on a target slowly ({brake} brakes) and pull up early.',
    wall: 'Buildings are hard. Fire from far off and pull up before you reach them.',
    gun: 'Guns on the ground only fire while you are below 40 cells. Attack, climb out of their reach, then come again.',
    cruiser: 'Do not stay close to a cruiser. Fire from far off, turn away when the shields are low, and come back when they are full.',
    fighter: 'Do not fly straight on with a fighter behind you. Turn hard: it flies past, and you are behind it.',
    satellite: 'A satellite fires within 32 cells. Come in fast, fire, and be gone.',
    tank: 'Tanks fire upwards. Hit them from far off, one after the other.',
    hull: 'Big ships are hard. Fire from far off and turn away before you reach the hull.',
    station: 'A station fires in every direction. Come in fast, fire, fly past, and turn where it cannot reach you.',
  };
  const ROCKS = 'The rocks lie in one layer. Fly above it when you are in a hurry, and slowly ({brake} brakes) when you have to go through it.';
  const TIPS_SPACE = Object.assign({}, TIPS, { ground: ROCKS, wall: ROCKS, gun: 'The guns only fire at what flies low. Climb well above them, then dive at your target and climb again.' });
  function tip(res, m) {
    const why = res.why || '', q = about(m);
    if (/MOTHERSHIP/.test(why)) return (m.startingDocked ? 'She is under fire from the first second. Launch at once' : 'She cannot defend herself for long. Fly to her at once') + (q.fleet || m.ships.some((s) => s.side === 0 && cls(s) === BIG) ? ' and go for the cruisers that fire at her.' : ' and draw the fire away from her.');
    if (/TIME/.test(why)) return 'Fly straight to the nearest target and leave the fighters alone. {thrustLock} keeps the engine on.';
    if (/LANDED/.test(why)) return 'Go for the ships that want to land first. Everything else can wait.';
    if (/DEFENCE TARGET/.test(why) && q.labs) return 'Look after the lab that is hurt most' + (SF.wingOptions.ownOrders ? ', and send your wingmen with you: {orderMine}.' : '. {orderAttack} sends your wingmen into the fight.');
    if (/DEFENCE TARGET/.test(why) && q.space) return 'Stay well above the net. Its guns shoot at you, and what they hit are the pilots in between.';
    if (/DEFENCE TARGET/.test(why)) return 'Stay close to your friends and shoot at whoever hunts them.';
    if (/COMMAND/.test(why)) return 'Leave the fighters alone. Every second on a bomber saves a building.';
    const n = {}; for (const k of res.lost || []) n[k] = (n[k] || 0) + 1; const k = Object.keys(n).sort((a, b) => n[b] - n[a])[0]; return k ? (q.space ? TIPS_SPACE : TIPS)[k] : '';
  }

  // ---- the part of the page. now: the help of the flight that runs. last: the flight that has just ended, until it is known how
  let now = null, last = null;
  // a flight that was left or started again counts as a failed try when it had cost a ship
  const settle = () => { const q = last; last = null; if (q && q.lost && usable(q.id)) book.failed(q.id); };
  let page = null;
  const part = {
    id: 'aid',
    boot(app) { page = app; },
    map(app, game, o) {
      if (now && !now.over) stop(now); now = null; log.start(); settle(); if (o.quiet || app.scripted || !game.mm || game.battle || !usable(game.mm.data.id)) return;
      if (game.combat.lives < 3) game.combat.lives = 3;                       // NEXT MISSION goes on with the score of the last one, not with what it left of three ships
      const m = game.mm.data, step = book.at(m.id).on; if (step) { now = begin(game, plan(m, step)); now.step = step; }
    },
    tick(app) {
      const g = app.game, C = g.combat; if (now) tick(now); if (g.battle) { watch(app); return; } if (!g.mm) return; watch(app);
      // a ship lost while the picture still zooms in (the first 33 ticks): the original counts no life, and no new ship ever comes
      if (SF.aidOptions.failHelp && app.ship.dead && C.status.status === 'continue' && app.ship.deadPlayerCounter > 40) { if (--C.lives < 1) C.gameOver(); else C.register('crashed', 0, 1); }
    },
    stop(app) {
      const g = app.game, M = g && g.mm; if (now) stop(now); last = M && !g.battle && !app.scripted ? { id: M.data.id, step: now ? now.step : 0, lost: g.combat.lives < 3 } : null;
    },
    end(app, res) {
      const q = last, M = app.game.mm, o = M.objective(), all = () => M.data.ships.filter((s) => SF.missionShipKept(M.data, s) && s.side === 0 && (s.kill === 1 || s.kill === 4)).length + M.data.ground.filter((g) => g[2] === SF.GROUND.DESTROY).length;
      last = null; res.help = q ? q.step : 0; res.lost = log.lost.slice(); res.all = all(); res.left = o.targets + o.ships; if (!usable(res.id) || app.scripted) return;
      if (res.won) book.won(res.id, res.help); else res.offer = book.failed(res.id);
    },
    data(app, d) { d.aid = now && !now.over ? { on: now.names, step: now.step } : null; },
  };
  SF.addPart(part);


  // ---- the menu's side: the offer in the debrief, the switch in the briefing
  const li = (list) => '<ul>' + list.map((l) => '<li>' + SF.esc(l.text) + '</li>').join('') + '</ul>', MARK = 'The mission counts and keeps its score. It gets a small HELP mark until you win it without.';
  if (SF.FrontEnd) Object.assign(SF.FrontEnd.prototype, {
    // under MISSION FAILED: one sentence for the next try
    aidNext(d) { const m = SF.missionById(d.id), t = m ? tip(d, m) : ''; return t ? '<p class="sf-next">' + SF.keyHtml(t) + '</p>' : ''; },
    // and the offer, when it was earned. The focus stays on TRY AGAIN: nobody gets help by pressing Enter too fast
    aidOffer(d) {
      const m = SF.missionById(d.id), r = book.at(d.id), step = d.offer | 0, more = d.help > 0; if (!m || !usable(d.id)) return '';
      if (!step) return r.e > r.on ? '<p class="sf-next sf-dim">' + (r.on ? 'The briefing has more help for this mission.' : 'The briefing can switch on help for this mission.') + '</p>' : '';
      const l = lines(m, step); return '<div class="sf-offer"><b>' + (more ? 'Would you like more help?' : 'Would you like some help?') + '</b><p>' + (more ? 'The next try can have this as well:' : 'This one is hard. The next try can go like this:') + '</p>' + li(more ? l.filter((q) => q.more) : l) + '<p class="sf-dim">' + MARK + '</p>' + this.btn('aid:take', more ? 'TRY WITH MORE HELP' : 'TRY WITH HELP', '', 'sf-small sf-aidgo') + '</div>';
    },
    aidBrief(m) {
      if (!usable(m.id)) return ''; const H = this.hard ? this.hard(m) : null; if (H && H.k === 'hard') book.give(m.id); const r = book.at(m.id), on = r.on > 0; if (!r.e) return '';
      return '<div class="sf-offer sf-offer-b">' + this.btn('aid:step', 'HELP', on ? r.e > 1 ? 'STEP ' + r.on : 'ON' : 'OFF', 'sf-small sf-opt') + '<div>' + (on ? li(lines(m, r.on)) : r.g && !r.f ? '<b>This one is seldom won the first time.</b><p>You can have help from the start. Switch it on, and this page says what it does.</p>' : '<b>There is help for this mission.</b><p>You have earned it by trying. Switch it on, and this page says what it does.</p>') + '</div></div>';
    },
    aidOn(m) { return usable(m.id) && book.at(m.id).on > 0; },
    // the time a mission gives, with the help that is switched on
    aidTime(m) { const r = usable(m.id) ? book.at(m.id) : { on: 0 }, p = plan(m, r.on); return p.time && m.missionTimer > 0 ? p.time : 1; },
    moreAid(a, d) {
      const id = this.data.id, ring = () => { if (page && page.audio && page.audio.play) page.audio.play('ui.help'); };
      if (a === 'aid:take') { book.use(id, this.data.offer); ring(); this.h.startMission(id, false); return true; }
      if (a === 'aid:off') { book.use(id, 0); this.h.startMission(id, false); return true; }
      if (a !== 'aid:step') return false;
      const r = book.at(id), n = r.e + 1, to = (r.on + (d || 1) + n) % n; book.use(id, to); if (to > r.on) ring(); this.redraw(); return true;
    },
    // what was offered and not taken is not offered again at the next failure; the briefing keeps it
    aidLeft() { const d = this.data; if (d.offer && !d.won) book.refuse(d.id); },
  });

  SF.aid = { STEPS, MEASURES, about, plan, lines, begin, tick, stop, book, usable, settle, tip, lostText, lastLost, get now() { return now; } };
})(typeof window !== 'undefined' ? window : globalThis);
