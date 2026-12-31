// sf_menu_battle.js — the battle pages of the front end (DOM only, invented; docs/dev/specs/battle_mode.md B5): BATTLE, set up
// your own, saved battles, and the result. They only build a battle's settings (SF.battleConfig, sf_battle_cfg.js) and hand
// them to the hook startBattle(cfg, { idle, observe }); battle mode answers with front.battleOver(result):
//   { reason: 'left' | 'time' | 'won' | 'draw', winner: 'friend' | 'enemy' | null, seconds, left: { friend: { fighters, big },
//     enemy }, losses (same shape), kills, joined, cfg, idle }
// idle or 'left' goes back to the page the battle was started from, everything else shows the result.
// Saved battles: localStorage idleStarF.battles = [{ name, cfg }]. A name is what somebody typed: it is always escaped.
(function (root) {
  'use strict';
  const SF = root.SF, esc = SF.esc, F = SF.FrontEnd, STORE = 'idleStarF.battles', MAX = 24, NAME = 40;
  const D2 = (rule, mode) => ({ preset: 'D/2', rule, mode });
  const START = { original: D2('time', 'watch'), endless: D2('endless', 'watch'), join: D2('endless', 'join'), last: D2('last', 'watch'), space: { preset: 'D/1', rule: 'time', mode: 'watch' } };
  const INFO = {
    'b:original': ['THE ORIGINAL BATTLE', 'Five minutes over the Academy, as the 3DO game showed it when nobody touched it. A destroyed ship comes back after a moment.'],
    'b:space': ['THE BATTLE IN SPACE', 'The other battle the 3DO game showed by itself, with no ground below: a cruiser and ten fighters attack three stations, six friends hold them. Five minutes.'],
    'b:endless': ['ENDLESS BATTLE', 'The same fight without an end. You can join it at any time: {battleJoin}.'],
    'b:join': ['JOIN THE BATTLE', 'You fly on the friendly side of the endless battle. If you are shot down, you start again next to your big ship.'],
    'b:last': ['LAST SIDE STANDING', 'Nobody comes back. The battle ends when one side has no ship left.'],
    'b:own': ['SET UP YOUR OWN', 'Any map, up to 12 fighters and 3 big ships on each side. Save it, or send it to a friend as a link.'],
    'opt:godBattle': null,
    'b:map': ['MAP', 'Where they fight: any map of the game, the four in space too.'],
    'b:hour': ['HOUR OF THE DAY', 'The light of the battle, from sunrise to a clear night. AS IT IS keeps the light the world has in the missions.'],
    fighters: ['FIGHTERS', 'How many fighters this side has, 0 to 12.'], type: ['KIND OF FIGHTER', 'Four kinds, each flies and looks a little different. The ships depend on the planet. MIXED takes some of every kind.'],
    big: ['BIG SHIPS', 'How many cruisers this side has, 0 to 3. They are slow and strong, and they shoot back.'],
    'b:swap': ['SWAP SIDES', 'The two fleets change places. You always fly on the friendly side.'],
    'b:back2': ['DESTROYED SHIPS', 'COME BACK: they return after a moment and the battle goes on. STAY AWAY: the last side with a ship wins.'],
    'b:min': ['TIME LIMIT', 'The battle ends after this time. Then the side with more ships left wins.'],
    'b:mode': ['YOU', 'WATCH the battle with an automatic camera, or FLY on the friendly side. You can change between the two during the battle.'],
    'b:random': ['RANDOM', 'Fills in a map, two fleets and the rules by chance.'],
    'b:saved': ['SAVED BATTLES', 'Save this battle under a name, or load one you saved.'],
    'b:link': ['COPY LINK', 'Copies a link to this battle. Whoever opens it gets the same map, the same fleets and the same start.'],
    'b:start': ['START', 'Starts this battle.'], back: ['BATTLE', 'Watch a battle, or fly in one.'],
  };
  const graphics = (map) => (SF.allMaps().find((m) => m.name === map) || {}).graphics;
  // the fighter types 16..19 look different on every planet
  function typeName(type, map, side) {
    if (type === 'mixed') return 'MIXED';
    const set = (root.SF_GFXDATA || {})[graphics(map)], rec = set && set.ships && set.ships[String(type)];
    return (type - 15) + (rec && SF.fighterDesign ? ' \u00b7 ' + SF.fighterDesign(rec, side) : '');
  }
  const fleetText = (f, map, side) => [f.fighters ? f.fighters + ' fighter' + (f.fighters > 1 ? 's' : '') + (f.type === 'mixed' ? '' : ' (' + typeName(f.type, map, side).replace(/^\d \u00b7 /, '') + ')') : '', f.big ? f.big + ' big ship' + (f.big > 1 ? 's' : '') : ''].filter(Boolean).join(', ');
  const ruleText = (c) => (c.rule === 'last' ? 'last side standing' : c.rule === 'endless' ? 'endless' : 'ships come back') + (c.minutes ? ', ' + c.minutes + ' min' : '') + (c.mode === 'join' ? ', you fly' : '');
  const summary = (c) => (c.preset ? 'the original fleets' : SF.mapTitle(c.map) + ' \u00b7 ' + fleetText(c.friend, c.map, 1) + ' against ' + fleetText(c.enemy, c.map)) + ' \u00b7 ' + ruleText(c);

  // whatever the browser kept: only names and battles that can be flown come out
  SF.savedBattles = function () {
    let a = null; try { a = JSON.parse(root.localStorage.getItem(STORE) || '[]'); } catch (e) { a = null; }
    return SF.cleanBattles(a);
  };
  SF.cleanBattles = function (a) {
    if (!Array.isArray(a)) return [];
    return a.filter((b) => b && typeof b === 'object' && typeof b.name === 'string' && b.name.trim()).slice(0, MAX).map((b) => ({ name: b.name.trim().slice(0, NAME), cfg: SF.battleConfig(b.cfg) }));
  };
  const store = SF.storeBattles = (a) => { try { root.localStorage.setItem(STORE, JSON.stringify(a)); return true; } catch (e) { return false; } };

  Object.assign(F.prototype, {
    // start a battle and remember the page it came from, exactly
    battle(cfg, idle, observe) {
      this.origin = { name: this.screen, data: this.data, keep: this.place(), from: this.from };
      this.h.startBattle(SF.battleConfig(cfg), { idle: !!idle, observe: !!observe });
    },
    // OBSERVER of the title menu: straight into the endless battle, with the free camera and the marks
    // over the land and in space by turns
    observe() { this.obsAt = !this.obsAt; this.battle({ preset: this.obsAt ? 'D/2' : 'D/1', rule: 'endless' }, false, true); },
    toOrigin(cfg) {
      const o = this.origin; this.origin = null;
      if (o) { this.from = o.from; this.show(o.name, o.data, o.keep); return; }
      if (cfg && !cfg.preset) { this.own = cfg; this.show('battleown'); } else this.show('battle');       // it came from a link
    },
    battleOver(r) {
      this.h.quit();                                     // the world stays as the menu's backdrop
      this.awake();
      if (r.idle || r.reason === 'left') { this.toOrigin(r.cfg); return; }
      this.show('result', r);
    },

    // ------------------------------------------------------------------------------------------------- BATTLE
    h_battle() {
      const o = this.h.options();
      return this.frame('<div class="sf-head">BATTLE</div><div class="sf-cols"><div class="sf-list sf-scroll"><div class="sf-menu-list sf-roomy">' +
        this.btn('b:original', 'WATCH THE ORIGINAL BATTLE', '5 minutes', 'sf-first') + this.btn('b:space', 'WATCH THE BATTLE IN SPACE', '5 minutes') + this.btn('b:endless', 'ENDLESS BATTLE', 'watch') + this.btn('b:join', 'JOIN THE BATTLE', 'fly along') +
        this.btn('b:last', 'LAST SIDE STANDING', 'watch') + this.btn('b:own', 'SET UP YOUR OWN', 'any map, any fleet') + '</div>' +
        this.row('opt:godBattle', 'GOD MODE WHEN YOU JOIN', SF.optionLabel('godBattle', o.godBattle), {}) +
        '</div><div class="sf-side sf-infobox"><div id="sf-info"></div></div></div><div class="sf-foot">' + this.btn('back', 'BACK', '', 'sf-small') + '</div>', 'sf-full sf-battle');
    },
    i_battle(a) { return this.battleInfo(a); },
    battleInfo(a) {
      if (a === 'opt:godBattle') return this.optionInfo('godBattle');
      const m = /^b:([fe])(fighters|type|big)$/.exec(a), t = m ? INFO[m[2]] : INFO[a]; if (!t) return null;
      return '<h2>' + (m ? (m[1] === 'f' ? 'FRIENDLY SIDE: ' : 'ENEMY SIDE: ') : '') + t[0] + '</h2><p>' + SF.keyHtml(t[1]) + '</p>' +
        (a === 'back' || m || SF.keymap.fingers || !/^b:(original|space|endless|join|last)$/.test(a) ? '' : '<p class="sf-dim">While you watch: ' + ['battlePrev', 'battleNext'].map((id) => '<kbd>' + esc(SF.keymap.label(id)) + '</kbd>').join(' ') + ' other ship, <kbd>' + esc(SF.keymap.label('battleView')) + '</kbd> view, <kbd>' + esc(SF.keymap.label('battleHide')) + '</kbd> hide all text, <kbd>Esc</kbd> menu.</p>');
    },

    // ------------------------------------------------------------------------------------------------- set up your own
    cfg() { return this.own || (this.own = SF.battleConfig({ rule: 'last', minutes: 10 })); },
    h_battleown() {
      const c = this.cfg(), L = SF.BATTLE_LIMITS, o = this.h.options();
      const side = (k, name) => { const f = c[k === 'f' ? 'friend' : 'enemy']; return '<div class="sf-fleet sf-fleet-' + k + '"><b>' + name + '</b>' + this.row('b:' + k + 'fighters', 'FIGHTERS', String(f.fighters), { first: k === 'f' }) + this.row('b:' + k + 'type', 'KIND', typeName(f.type, c.map, k === 'f' ? 1 : 0), { cls: f.fighters ? '' : 'sf-off' }) + this.row('b:' + k + 'big', 'BIG SHIPS', String(f.big)) + '</div>'; };
      return this.frame('<div class="sf-head">SET UP YOUR OWN BATTLE</div><div class="sf-cols"><div class="sf-list sf-scroll">' +
        '<div class="sf-fleets">' + side('f', 'FRIENDLY SIDE') + side('e', 'ENEMY SIDE') + '</div>' +
        this.row('b:swap', 'SWAP SIDES', '', { plain: true }) + this.row('b:map', 'MAP', SF.mapTitle(c.map)) + (graphics(c.map) === 'SPACE' ? '' : this.row('b:hour', 'HOUR OF THE DAY', SF.HOURS.find((h) => h[0] === (c.hour == null ? null : c.hour))[1])) +
        this.row('b:back2', 'DESTROYED SHIPS', c.rule === 'last' ? 'STAY AWAY' : 'COME BACK') + this.row('b:min', 'TIME LIMIT', c.minutes ? c.minutes + ' MIN' : 'NONE', { bar: c.minutes / L.minutes }) +
        this.row('b:mode', 'YOU', c.mode === 'join' ? 'FLY' : 'WATCH') + this.row('opt:godBattle', 'GOD MODE WHEN YOU FLY', SF.optionLabel('godBattle', o.godBattle)) +
        '</div><div class="sf-side sf-infobox"><canvas id="sf-map" class="sf-bmap" width="256" height="256"></canvas><div id="sf-info"></div></div></div>' +
        '<div class="sf-foot">' + this.btn('b:start', 'START', '', 'sf-go') + this.btn('b:random', 'RANDOM', '', 'sf-small') + this.btn('b:saved', 'SAVED BATTLES', '', 'sf-small') + this.btn('b:link', 'COPY LINK', '', 'sf-small') + this.btn('back', 'BACK', '', 'sf-small') + '</div>',
      'sf-full sf-battleown', '<b>&uarr;&darr;</b> choose &nbsp; <b>&larr;&rarr;</b> change &nbsp; <b>ENTER</b> select &nbsp; <b>ESC</b> back');
    },
    // the map's picture: loaded when the choice has rested for a moment
    a_battleown() {
      const name = this.cfg().map, draw = (w) => { const c = document.getElementById('sf-map'); if (c && w && this.screen === 'battleown' && this.cfg().map === w.name) F.drawMap(c, w, null); };
      if (this.mapWorld && this.mapWorld.name === name) { draw(this.mapWorld); return; }
      root.clearTimeout(this.mapT); this.mapT = root.setTimeout(() => this.h.world(name).then((w) => { this.mapWorld = w; draw(w); }).catch(() => {}), 180);
    },
    i_battleown(a) { return this.battleInfo(a); },
    n_battleown(d, a) {
      if (/^b:(start|random|saved|link)$/.test(a) || a === 'back') { this.nav(d); return true; }
      if (a === 'b:swap') return true;
      if (a.indexOf('b:') === 0) { this.act(a, d); return true; }
      return false;
    },
    setOwn(x) { this.own = SF.battleConfig(Object.assign({}, this.cfg(), { preset: null }, x)); },
    change(k, d) {
      const c = this.cfg(), L = SF.BATTLE_LIMITS, s = d < 0 ? -1 : 1, m = /^([fe])(fighters|type|big)$/.exec(k);
      if (m) {
        const key = m[1] === 'f' ? 'friend' : 'enemy', f = Object.assign({}, c[key]), T = SF.BATTLE_FIGHTERS;
        if (m[2] === 'type') f.type = T[(T.indexOf(f.type) + s + T.length) % T.length]; else f[m[2]] = (f[m[2]] + s + L[m[2]] + 1) % (L[m[2]] + 1);
        this.setOwn({ [key]: f });
      } else if (k === 'map') { const N = SF.allMaps().map((x) => x.name).sort((a, b) => (SF.mapTitle(a) < SF.mapTitle(b) ? -1 : 1)); this.setOwn({ map: N[(N.indexOf(c.map) + s + N.length) % N.length] }); }
      else if (k === 'hour') { const H = SF.HOURS, i = H.findIndex((h) => h[0] === (c.hour == null ? null : c.hour)); this.setOwn({ hour: H[(i + s + H.length) % H.length][0] }); }
      else if (k === 'back2') this.setRule(c.rule !== 'last', c.minutes); else if (k === 'mode') this.setOwn({ mode: c.mode === 'join' ? 'watch' : 'join' });
      else if (k === 'min') { const S = [0, 1, 2, 3, 5, 10, 15, 20, 30, 45, 60], i = S.findIndex((v) => v >= c.minutes); this.setRule(c.rule === 'last', S[Math.max(0, Math.min(S.length - 1, (i < 0 ? 0 : i) + s))]); }
      this.redraw();
    },
    setRule(last, minutes) { this.setOwn({ rule: last ? 'last' : minutes ? 'time' : 'endless', minutes }); },
    moreBattle(a, d) {
      if (a.indexOf('b:') !== 0) return;
      const k = a.slice(2), god = !!this.h.options().godBattle;       // the player's own setting, whatever a battle was saved with
      if (START[k]) { this.battle(Object.assign({ god }, START[k])); return; }
      switch (k) {
        case 'own': this.show('battleown'); break;
        case 'start': this.battle(Object.assign({}, this.cfg(), { god })); break;
        case 'swap': this.own = SF.battleSwap(this.cfg()); this.redraw(); break;
        case 'random': this.own = SF.battleRandom({ mode: this.cfg().mode }); this.redraw(); break;
        case 'saved': this.typed = null; this.show('battlesaved'); break;
        case 'link': this.copyLink(); break;
        case 'again': this.h.startBattle(SF.battleConfig(this.data.cfg), {}); break;
        case 'save': this.saveBattle(); break;
        case 'name': { const n = document.getElementById('sf-name'); if (n) { n.focus(); n.select(); } break; }
        default:
          if (k.indexOf('load:') === 0) { const b = SF.savedBattles()[+k.slice(5)]; if (b) { this.own = SF.battleConfig(Object.assign({}, b.cfg, { preset: null })); this.show('battleown'); } } else if (k.indexOf('del:') === 0) {
            const L = SF.savedBattles(), b = L[+k.slice(4)]; if (b) this.question('DELETE THIS BATTLE?', b.name, 'DELETE', 'KEEP IT', () => { L.splice(L.indexOf(b), 1); store(L); });
          } else this.change(k, d);
      }
    },
    copyLink() {
      const url = root.location.href.split(/[?#]/)[0] + '?' + SF.battleLink(this.cfg()), box = () => document.getElementById('sf-info');
      const told = (ok) => { const b = box(); if (b) b.innerHTML = '<h2>' + (ok ? 'LINK COPIED' : 'THE LINK') + '</h2><p>' + (ok ? 'Paste it anywhere. Whoever opens it gets this battle.' : 'Copy it by hand:') + '</p><p class="sf-link">' + esc(url) + '</p>'; };
      if (root.navigator.clipboard && root.navigator.clipboard.writeText) root.navigator.clipboard.writeText(url).then(() => told(true), () => told(false)); else told(false);
    },

    // ------------------------------------------------------------------------------------------------- saved battles
    h_battlesaved() {
      const L = SF.savedBattles(), c = this.cfg(), name = this.typed != null ? this.typed : SF.mapTitle(c.map) + ' ' + c.friend.fighters + ' : ' + c.enemy.fighters;
      return this.frame('<div class="sf-head">SAVED BATTLES<i>kept in this browser</i></div><div class="sf-savebox"><label for="sf-name">NAME</label><div class="sf-namebox" data-act="b:name"><input id="sf-name" type="text" maxlength="' + NAME + '" autocomplete="off" spellcheck="false" data-enter="b:save" value="' + esc(name.slice(0, NAME)) + '"></div>' +
        this.btn('b:save', 'SAVE THIS BATTLE', '', 'sf-small sf-first') + '</div><div class="sf-dim sf-savesum">' + esc(summary(c)) + '</div><div class="sf-list sf-scroll">' +
        (L.length ? L.map((b, i) => '<div class="sf-saverow"><div class="sf-row" role="button" data-act="b:load:' + i + '"><span class="sf-t">' + esc(b.name) + '</span><span class="sf-s2">' + esc(summary(b.cfg)) + '</span></div>' + this.btn('b:del:' + i, 'DELETE', '', 'sf-small') + '</div>').join('') : '<div class="sf-note">Nothing saved yet.</div>') +
        '</div><div class="sf-foot">' + this.btn('back', 'BACK', '', 'sf-small') + '</div>', 'sf-full sf-battlesaved', '<b>&uarr;&darr;</b> choose &nbsp; <b>ENTER</b> load, save &nbsp; <b>ESC</b> back');
    },
    n_battlesaved(d) { this.nav(d); return true; },
    saveBattle() {
      const n = document.getElementById('sf-name'), name = (n ? n.value : '').trim().slice(0, NAME), L = SF.savedBattles(), i = L.findIndex((b) => b.name === name), rec = { name, cfg: this.cfg() };
      if (!name) return;
      const put = () => { if (i >= 0) L[i] = rec; else L.unshift(rec); store(L.slice(0, MAX)); this.typed = name; };
      if (i >= 0) { this.typed = name; this.question('REPLACE IT?', 'There is already a battle called ' + name + '.', 'REPLACE', 'KEEP THE OLD ONE', put); return; }
      if (L.length >= MAX) { this.question('THE LIST IS FULL', 'There is room for ' + MAX + ' battles. Delete one first.', 'OK', 'BACK', () => {}); return; }
      put(); this.redraw();
    },

    // ------------------------------------------------------------------------------------------------- the result
    h_result() {
      const r = this.data, n = (x, k) => (x && x[k] ? x[k] : { fighters: 0, big: 0 }), f = (x) => esc(x.fighters) + ' fighter' + (x.fighters === 1 ? '' : 's') + ', ' + esc(x.big) + ' big ship' + (x.big === 1 ? '' : 's');
      const won = r.winner === 'friend', lost = r.winner === 'enemy';
      return this.frame('<div class="sf-result ' + (won ? 'sf-won' : lost ? 'sf-lost' : 'sf-drawn') + '">' + (won ? 'FRIENDLY SIDE WINS' : lost ? 'ENEMY SIDE WINS' : r.reason === 'time' ? 'THE BATTLE IS OVER' : 'DRAW') + '</div>' +
        '<div class="sf-side-m sf-c">' + (r.reason === 'time' ? (r.cfg && r.cfg.rule === 'last' ? 'NO SHIP LOST FOR 3 MINUTES, MORE SHIELDS LEFT' : 'TIME IS UP') : r.reason === 'won' ? 'LAST SIDE STANDING' : 'NOBODY IS LEFT AHEAD') + ' &middot; ' + esc(F.mmss(r.seconds || 0)) + '</div>' +
        '<table class="sf-facts sf-stats sf-sides"><tr><th></th><th>FRIENDLY</th><th>ENEMY</th></tr><tr><td>STILL FLYING</td><td>' + f(n(r.left, 'friend')) + '</td><td>' + f(n(r.left, 'enemy')) + '</td></tr>' +
        '<tr><td>LOST</td><td>' + f(n(r.losses, 'friend')) + '</td><td>' + f(n(r.losses, 'enemy')) + '</td></tr>' + (r.joined ? '<tr><td>SHOT DOWN BY YOU</td><td colspan="2">' + esc(r.kills || 0) + '</td></tr>' : '') + '</table>' + (this.pilotNews ? this.pilotNews(r.pilot) : '') +
        '<div class="sf-menu-list sf-rowbtns">' + this.btn('b:again', 'AGAIN', '', 'sf-first') + (SF.clips ? SF.clips.button(this) : '') + this.btn('back', 'BACK') + '</div>', 'sf-debrief');
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
