// sf_pilot.js — the pilot's career (invented; block G): name, rank, hours, kills by kind, the best result of each mission, medals.
// Kept in the browser (idleStarF.pilot) and in the save code. A part of the page: SF.addPart, sf_core.js. It only watches: nothing in the
// game asks it anything. The page PILOT is SF.pilot.html(), shown by the menu.
(function (root) {
  'use strict';
  const SF = root.SF, KEY = 'idleStarF.pilot', HZ = 25;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const int = (v, max) => { v = Math.floor(+v); return v > 0 ? Math.min(v, max || 1e9) : 0; };

  // points of service -> rank. A mission counts once; kills and hours add a little, so a rank is mostly missions won
  const RANKS = [[0, 'CADET'], [250, 'PILOT'], [900, 'SENIOR PILOT'], [2000, 'FLIGHT LEADER'], [3800, 'SQUADRON LEADER'], [6500, 'WING COMMANDER'], [9500, 'GROUP CAPTAIN'], [13500, 'COMMODORE'], [18500, 'MARSHAL OF THE FLEET']];
  const LEVEL = { T: 100, E: 200, M: 300, H: 400 }, NAMES = { T: 'TRAINING', E: 'EASY', M: 'MEDIUM', H: 'HARD' };
  const KINDS = ['fighter', 'cruiser', 'satellite', 'vehicle', 'ground'], WORTH = { fighter: 5, cruiser: 40, satellite: 15, vehicle: 3, ground: 1 };

  // medals: what one has to do is said in one plain sentence. f = a mission was won, F = the facts of that flight
  const MEDALS = [
    ['first', 'FIRST FLIGHT HOME', 'Win your first mission.', () => true],
    ['try', 'FIRST TRY', 'Win a MEDIUM or HARD mission at the first try.', (F) => F.try === 1 && /[MH]/.test(F.level) && F.clean],
    ['bare', 'NOTHING BUT A SHIP', 'Win a mission from EASY upwards with the ship as it comes from the factory.', (F) => F.bare && F.level !== 'T' && F.clean],
    ['whole', 'NOT A SCRATCH', 'Win a mission without taking a single hit.', (F) => F.hits === 0 && F.kills > 0 && F.clean],
    ['wing', 'NOBODY LEFT BEHIND', 'Win a mission with wingmen and bring every one of them home.', (F) => F.wing > 0 && F.lost === 0 && F.clean],
    ['ace', 'ACE', 'Shoot down five fighters in one mission.', (F) => F.fighter >= 5],
    ['ace2', 'DOUBLE ACE', 'Shoot down ten fighters in one mission.', (F) => F.fighter >= 10],
    ['giant', 'GIANT KILLER', 'Destroy a cruiser with your own weapons.', (F) => F.cruiser >= 1],
    ['quick', 'LIGHTNING', 'Win a mission from EASY upwards in under two minutes.', (F) => F.ticks < 120 * HZ && F.level !== 'T' && F.clean],
    ['last', 'ON THE LAST SHIP', 'Win a mission with no spare ship left.', (F) => F.lives <= 1 && F.deaths > 0],
    ['alone', 'WITHOUT HELP', 'Win five HARD missions without any help.', (F, d) => count(d, (id, m) => id[0] === 'H' && m.clean) >= 5],
    ['T', 'TRAINING COMPLETE', 'Win every TRAINING mission.', (F, d) => whole(d, 'T')], ['E', 'EASY COMPLETE', 'Win every EASY mission.', (F, d) => whole(d, 'E')],
    ['M', 'MEDIUM COMPLETE', 'Win every MEDIUM mission.', (F, d) => whole(d, 'M')], ['H', 'HARD COMPLETE', 'Win every HARD mission.', (F, d) => whole(d, 'H')],
    ['all', 'THE WAR IS OVER', 'Win every mission there is.', (F, d) => ['T', 'E', 'M', 'H'].every((l) => whole(d, l))],
    ['space', 'ABOVE THE SKY', 'Win a mission in space.', (F) => F.space],
    ['battle', 'LAST ONE FLYING', 'Join a battle with the rule LAST SIDE STANDING and win it.', null],
    ['hours', 'TEN HOURS', 'Spend ten hours in the air.', null],
    ['photo', 'WAR REPORTER', 'Take a picture in the photo mode.', null],
  ];
  const ready = (l) => (SF.MISSIONS_READY || []).filter((id) => id[0] === l);
  const count = (d, f) => Object.keys(d.done).filter((id) => f(id, d.done[id])).length;
  const whole = (d, l) => { const L = ready(l); return L.length > 0 && L.every((id) => d.done[id]); };
  const blank = () => ({ v: 1, name: 'PILOT', since: 0, ticks: 0, flights: 0, deaths: 0, shots: 0, hits: 0, docks: 0, crystals: 0, awards: 0, battles: 0, won: 0, kills: { fighter: 0, cruiser: 0, satellite: 0, vehicle: 0, ground: 0 }, done: {}, tries: {}, medals: {}, rank: 0 });

  // anything from a browser or a save code -> a career that is safe to use (unknown fields fall away)
  function clean(x) {
    const o = blank(); if (!x || typeof x !== 'object') return o;
    o.name = String(x.name == null ? o.name : x.name).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16).toUpperCase() || 'PILOT';
    for (const k of ['since', 'ticks', 'flights', 'deaths', 'shots', 'hits', 'docks', 'crystals', 'awards', 'battles', 'won']) o[k] = int(x[k], k === 'since' ? 1e14 : 1e9);
    for (const k of KINDS) o.kills[k] = int(x.kills && x.kills[k], 1e7);
    const id = (s) => /^[TEMH]\/\d{1,2}$/.test(s);
    for (const k in x.done || {}) if (id(k) && x.done[k] && typeof x.done[k] === 'object') { const m = x.done[k]; o.done[k] = { ticks: int(m.ticks, 1e8), score: int(m.score, 1e9), clean: m.clean ? 1 : 0 }; }
    for (const k in x.tries || {}) if (id(k)) o.tries[k] = int(x.tries[k], 9999);
    for (const m of MEDALS) if (x.medals && x.medals[m[0]]) { const g = x.medals[m[0]]; o.medals[m[0]] = { t: int(g.t, 1e14), id: id(g.id) ? g.id : '' }; }
    o.rank = Math.min(int(x.rank), RANKS.length - 1); return o;
  }

  class Pilot {
    constructor() { this.id = 'pilot'; this.d = blank(); this.F = null; this.news = null; this.dirty = 0; }
    boot(app) {
      let s = null; try { s = JSON.parse(root.localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
      this.d = clean(s); this.app = app; const done = app.front && app.front.progress && app.front.progress.done;
      if (!s && done) this.adopt(done);
      if (root.addEventListener) root.addEventListener('pagehide', () => this.save());
    }
    // the missions that were won before there was a career: they count, their medals are given at once and without a fuss
    adopt(done) {
      for (const id in done) if (/^[TEMH]\/\d{1,2}$/.test(id) && !this.d.done[id]) this.d.done[id] = { ticks: int(done[id].ticks), score: int(done[id].score), clean: done[id].cheat || done[id].help ? 0 : 1 };
      if (Object.keys(this.d.done).length) { this.give('first', ''); for (const l of 'TEMH') if (whole(this.d, l)) this.give(l, ''); this.d.rank = this.rank().i; }
    }
    save() { try { root.localStorage.setItem(KEY, JSON.stringify(this.d)); } catch (e) { /* file:// may refuse */ } this.dirty = 0; }
    put(x) { this.d = clean(x); this.save(); }
    points() {
      const d = this.d; let p = 0;
      for (const id in d.done) p += LEVEL[id[0]] * (d.done[id].clean ? 1.5 : 1);
      for (const k of KINDS) p += Math.min(d.kills[k] * WORTH[k], 2500);
      return Math.round(p + Object.keys(d.medals).length * 60 + d.won * 50 + Math.min(d.ticks / HZ / 3600 * 40, 1500));
    }
    rank(p) { p = p == null ? this.points() : p; let i = 0; while (i + 1 < RANKS.length && p >= RANKS[i + 1][0]) i++; const n = RANKS[i + 1]; return { i, name: RANKS[i][1], points: p, next: n ? n[1] : '', at: n ? n[0] : 0, k: n ? (p - RANKS[i][0]) / (n[0] - RANKS[i][0]) : 1 }; }
    give(m, id) { if (this.d.medals[m]) return false; this.d.medals[m] = { t: Date.now ? Date.now() : 0, id: id || '' }; if (this.news) this.news.medals.push(m); return true; }

    // ---- a flight
    start(app) {
      const S = app.session; if (!S || S.kind === 'scene' || app.scripted || app.watching) { this.F = null; return; }
      const d = this.d; if (!d.since) d.since = Date.now(); d.flights++;
      if (S.kind === 'mission') d.tries[S.id] = (d.tries[S.id] || 0) + 1;
      this.F = { kind: S.kind, id: S.kind === 'mission' ? S.id : '', fighter: 0, cruiser: 0, satellite: 0, vehicle: 0, ground: 0, deaths: 0, wing: 0, lost: 0, pals: new Set(), gone: new Set(), bare: this.bare(app), god: false };
    }
    // the ship as it leaves the factory: nothing kept, or the kept ship has nothing above a bare one
    bare(app) {
      const H = SF.hangar, K = app.keeper; if (H && H.lent && app.game && H.lent(app.game)) return false;       // (M/2 and M/12 lend him one that is far better)
      if (!H || !K || !K.on || !K.begin) return true;
      const b = H.bare(), s = K.begin; return !s.cheat && ['laser', 'shields', 'engine', 'control', 'pods'].every((k) => !(s[k] > b[k])) && !Object.keys(s.stock || {}).some((k) => s.stock[k] > (b.stock[k] || 0));
    }
    tick(app) {
      if (!this.F && !app.watching && !app.ended && app.session && app.session.kind === 'battle') this.start(app);      // (joined after watching)
      const F = this.F, d = this.d, g = app.game; if (!F || !g || app.watching) return;
      const s = app.ship; if (!app.proxy.suspended) d.ticks++;
      if (s.god) F.god = true;
      const H = app.hits; if (H) {
        d.hits += H.hit; let n = 0;
        for (const e of H.ships) { n++; const k = e.kind === 'big' ? 'cruiser' : e.kind === 'sat' ? 'satellite' : e.kind === 'car' ? 'vehicle' : e.kind === 'fighter' ? 'fighter' : ''; if (k && !(e.sdb && e.sdb.side === 1)) { F[k]++; d.kills[k]++; } }
        const gr = Math.max(0, H.kill - n) + (H.chain ? H.chain.length : 0); F.ground += gr; d.kills.ground += gr;      // (what falls because of a blast of his counts too)
      }
      for (const e of s.events) if (e.type === 'fire') d.shots++;
      for (const e of g.combat.events) if (e.type === 'playerDestroyed') { F.deaths++; d.deaths++; }
      if (app.bonus && app.bonus.events) for (const e of app.bonus.events) { if (e.type === 'pickup') d.crystals++; else if (e.type === 'award') d.awards++; }
      if (g.mm) for (const e of g.mm.events) if (e.type === 'dock' && e.state === 'fixed') d.docks++;
      // the friends who fly with you: everybody who was ever beside you, and whoever of them is gone
      for (const e of g.ships.items) if (e && e.kind === 'fighter' && e.alive && e.sdb && e.sdb.side === 1 && e.sdb.command === app.proxy && !F.pals.has(e)) F.pals.add(e);
      for (const e of F.pals) if (!e.alive && !F.gone.has(e)) F.gone.add(e);
      F.wing = F.pals.size; F.lost = F.gone.size;
      if (d.ticks >= 10 * 3600 * HZ) this.give('hours', '');
      if (++this.dirty > 60 * HZ) this.save();
    }
    // the mission is over: the best result, medals, rank. The debrief shows res.pilot
    end(app, res) {
      const F = this.F, d = this.d; this.F = null; if (!F || !res) return;
      const was = this.rank(); this.news = { medals: [], rank: '' };
      if (res.won) {
        const cl = !res.cheat && !res.help && !F.god, old = d.done[res.id];
        Object.assign(F, { level: res.id[0], ticks: res.ticks, hits: res.hits, lives: res.lives, clean: cl, try: d.tries[res.id] || 1, kills: KINDS.reduce((a, k) => a + F[k], 0), space: !!(app.world && app.world.graphics === 'SPACE') });
        if (!old || cl && !old.clean) d.done[res.id] = { ticks: int(res.ticks), score: int(res.score), clean: cl ? 1 : 0 };
        else if (cl || !old.clean) { old.score = Math.max(old.score, int(res.score)); old.ticks = old.ticks ? Math.min(old.ticks, int(res.ticks)) : int(res.ticks); }
        for (const m of MEDALS) if (m[3] && !d.medals[m[0]] && !res.cheat && !F.god && m[3](F, d)) this.give(m[0], res.id);
      }
      this.done(app, was, res);
    }
    done(app, was, res) {
      const now = this.rank(); if (now.i > this.d.rank) { this.d.rank = now.i; this.news.rank = now.name; }
      const N = this.news; this.news = null; this.save(); if (res) res.pilot = { rank: N.rank, medals: N.medals.map((m) => this.medal(m)), k: now.k, was: was.k, name: now.name, next: now.next };
      if ((N.rank || N.medals.length) && app.audio && app.audio.play) root.setTimeout(() => app.audio.play('ui.medal'), 900);
      return N;
    }
    battle(app, won, rule, res) { const was = this.rank(); this.news = { medals: [], rank: '' }; this.d.battles++; if (won) { this.d.won++; if (rule === 'last') this.give('battle', ''); } this.F = null; this.done(app, was, res); }
    stop() { this.F = this.app && this.app.ended ? this.F : null; if (this.dirty) this.save(); }
    // the names of the medals won in this mission
    medalsIn(id) { const g = this.d.medals; return id ? MEDALS.filter((m) => g[m[0]] && g[m[0]].id === id).map((m) => m[1]) : []; }
    medal(m) { const M = MEDALS.find((x) => x[0] === m); return M ? { id: M[0], name: M[1], text: M[2] } : null; }

    // ---- the page
    html() {
      const d = this.d, R = this.rank(), h = d.ticks / HZ / 3600, pct = d.shots ? Math.min(100, Math.round(100 * d.hits / d.shots)) : 0, n = Object.keys(d.done).length, all = (SF.MISSIONS_READY || []).length;
      const row = (a, b) => '<div class="sf-pl-row"><span>' + a + '</span><b>' + b + '</b></div>', time = (t) => Math.floor(t / HZ / 60) + ':' + String(Math.floor(t / HZ) % 60).padStart(2, '0');
      const medal = (m) => { const g = d.medals[m[0]], w = g && g.t ? new Date(g.t).toISOString().slice(0, 10) : ''; return '<div class="sf-pl-medal' + (g ? ' on' : '') + '">' + Pilot.icon(m[0], !!g) + '<b>' + esc(m[1]) + '</b><span>' + esc(m[2]) + (g && (w || g.id) ? ' <i>' + [w, g.id].filter(Boolean).join(' &middot; ') + '</i>' : '') + '</span></div>'; };
      const lv = (l) => { const L = ready(l), k = L.filter((id) => d.done[id]); return '<div class="sf-pl-level"><h4>' + NAMES[l] + ' <i>' + k.length + ' of ' + L.length + '</i></h4>' + L.map((id) => { const m = d.done[id]; return '<span class="' + (m ? m.clean ? 'on' : 'half' : '') + '" title="' + esc(id + (m ? '  best ' + m.score.toLocaleString('en-US') + ', ' + time(m.ticks) : '')) + '">' + id.slice(2) + '</span>'; }).join('') + '</div>'; };
      return '<div class="sf-pilot"><div class="sf-pl-left"><section class="sf-pl-head">' + Pilot.badge(R.i) + '<div><input class="sf-pl-name" maxlength="16" spellcheck="false" aria-label="your name" placeholder="YOUR NAME" value="' + (d.name === 'PILOT' ? '' : esc(d.name)) + '"><h2>' + R.name + '</h2>' +
        '<div class="sf-pl-bar"><i style="width:' + Math.round(100 * R.k) + '%"></i></div><p>' + (R.next ? R.points.toLocaleString('en-US') + ' of ' + R.at.toLocaleString('en-US') + ' points to ' + R.next : R.points.toLocaleString('en-US') + ' points') + '</p></div></section>' +
        '<section class="sf-pl-cols"><div><h3>IN THE AIR</h3>' + row('Hours', h < 10 ? h.toFixed(1) : Math.round(h)) + row('Flights', d.flights) + row('Missions won', n + ' of ' + all) + row('Battles won', d.won + ' of ' + d.battles) + row('Dockings', d.docks) + row('Ships lost', d.deaths) + '</div>' +
        '<div><h3>SHOT DOWN</h3>' + row('Fighters', d.kills.fighter) + row('Cruisers', d.kills.cruiser) + row('Satellites', d.kills.satellite) + row('Vehicles', d.kills.vehicle) + row('On the ground', d.kills.ground) + row('Shots that hit', d.shots ? pct + ' %' : '-') + '</div></section>' +
        '<section><h3>MISSIONS</h3><div class="sf-pl-levels">' + 'TEMH'.split('').map(lv).join('') + '</div></section></div><section class="sf-pl-right"><h3>MEDALS <i>' + Object.keys(d.medals).length + ' of ' + MEDALS.length + '</i></h3><div class="sf-pl-medals">' + MEDALS.map(medal).join('') + '</div></section></div>';
    }
    bind(el) { const i = el.querySelector('.sf-pl-name'); if (i) i.addEventListener('change', () => { this.d.name = clean({ name: i.value }).name; i.value = this.d.name === 'PILOT' ? '' : this.d.name; this.save(); }); }
    // drawn by us, from the id: a disc with rays and a sign of its own
    static icon(id, on) {
      const k = MEDALS.findIndex((m) => m[0] === id), hue = [42, 200, 28, 165, 215, 48, 38, 8, 190, 350, 265, 205, 140, 32, 0, 50, 230, 95, 20, 300][k] || 42, n = 5 + k % 5, c = on ? 'hsl(' + hue + ' 75% 62%)' : 'currentColor', p = [];
      for (let i = 0; i < n * 2; i++) { const a = Math.PI * i / n - Math.PI / 2, r = i % 2 ? 6.2 + k % 3 : 12.5; p.push((20 + Math.cos(a) * r).toFixed(1) + ',' + (20 + Math.sin(a) * r).toFixed(1)); }
      return '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="none" stroke="' + c + '" stroke-width="1.6"/><circle cx="20" cy="20" r="14.4" fill="none" stroke="' + c + '" stroke-width=".6" stroke-dasharray="1.5 1.7"/><polygon points="' + p.join(' ') + '" fill="' + (on ? c : 'none') + '" stroke="' + c + '" stroke-width=".8"/><circle cx="20" cy="20" r="' + (2.4 + k % 4 * 0.5) + '" fill="' + (on ? '#0b1118' : 'none') + '" stroke="' + c + '" stroke-width=".6"/></svg>';
    }
    static badge(i) {
      let s = ''; const c = i >= 6 ? 'hsl(44 85% 64%)' : i >= 3 ? 'hsl(200 30% 82%)' : 'hsl(28 55% 62%)', bars = i % 3 + 1;
      for (let k = 0; k < bars; k++) s += '<path d="M16 ' + (50 - k * 9) + ' L40 ' + (38 - k * 9) + ' L64 ' + (50 - k * 9) + '" fill="none" stroke="' + c + '" stroke-width="4" stroke-linejoin="round"/>';
      if (i >= 3) s += '<path d="M40 56 l3.2 6.6 7.2 1 -5.2 5 1.3 7.2 -6.5 -3.4 -6.5 3.4 1.3 -7.2 -5.2 -5 7.2 -1z" fill="' + c + '"/>';
      return '<svg class="sf-pl-badge" viewBox="0 0 80 84" aria-hidden="true"><path d="M8 6 H72 V56 Q72 74 40 82 Q8 74 8 56 Z" fill="rgba(120,170,210,.10)" stroke="' + c + '" stroke-width="2"/>' + s + '</svg>';
    }
  }
  // one line for the list of what a save code holds
  Pilot.line = (d) => { const n = Object.keys(d.medals).length, h = d.ticks / HZ / 3600; return (d.name === 'PILOT' ? 'rank ' : d.name + ', ') + RANKS[d.rank][1].toLowerCase() + ', ' + (h < 10 ? h.toFixed(1) : Math.round(h)) + ' hours in the air, ' + n + (n === 1 ? ' medal' : ' medals'); };
  Pilot.MEDALS = MEDALS; Pilot.RANKS = RANKS; Pilot.clean = clean; Pilot.blank = blank;
  SF.Pilot = Pilot;
  SF.pilot = SF.addPart(new Pilot());
})(typeof window !== 'undefined' ? window : globalThis);
