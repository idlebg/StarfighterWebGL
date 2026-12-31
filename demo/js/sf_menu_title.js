// sf_menu_title.js — the title page (invented; DOM only; T-068): the next mission first, then what one can play, then the pilot's own things; the card at
// the right tells about the entry one stands on. And what the title, the mission list and the briefing say about a mission besides its facts: what kind of
// flight it is, how hard it is for the ship as it is now, its story in a sentence or two.
//   front.kind(m) { id, name, svg }     front.hard(m) { k: 'ok' | 'mid' | 'hard', level, text } or null (ORIGINAL 1995 keeps no ship)     front.story(m, letters)
// Methods added to SF.FrontEnd.prototype have new names (C66).
(function (root) {
  'use strict';
  const SF = root.SF, esc = SF.esc, F = SF.FrontEnd;
  // signs of 24 x 24, strokes only, in the hand of the display
  const G = (d) => '<svg class="sf-sign" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>', R = (x, y, r) => 'M' + (x - r) + ' ' + y + 'a' + r + ' ' + r + ' 0 1 0 ' + 2 * r + ' 0a' + r + ' ' + r + ' 0 1 0 ' + -2 * r + ' 0';
  const KINDS = {
    flight: ['FLIGHT', 'M12 3l6.5 17L12 16.4 5.5 20z'],
    strike: ['GROUND ATTACK', R(12, 9.5, 5) + 'M12 1.8v4M12 13.2v4M4.3 9.5h4M15.7 9.5h4M3 21h18'],
    dogfight: ['DOGFIGHT', 'M4 13L9.5 3 12 14 8.6 11.8zM20 11l-5.5 10L12 10l3.4 2.2z'],
    cruiser: ['BIG SHIPS', 'M2.5 13l4-3.5H19l2.5 3.5-3 3.5H6zM11 9.500V6h4.500v3.500M7 13h2M11.500 13h2M16 13h2'],
    station: ['STATION', R(12, 12, 8.5) + R(12, 12, 2.6) + 'M12 3.500v5.900M12 14.600v5.900M3.500 12h5.900M14.600 12h5.900'],
    satellite: ['SATELLITES', 'M12 8l4 4-4 4-4-4zM2 9.500h5M2 14.500h5M2 9.500v5M17 9.500h5M17 14.500h5M22 9.500v5M12 8V4M10 4h4'],
    guard: ['DEFENCE', 'M12 2.800l7.500 2.700v6c0 5-3.500 8.300-7.500 9.900-4-1.600-7.500-4.900-7.500-9.900v-6z'],
    race: ['AGAINST THE CLOCK', R(12, 13, 8) + 'M12 8v5l3.500 2.200M9.500 2.500h5M12 2.500V5'],
    mixed: ['EVERYTHING AT ONCE', 'M12 2.500l2.300 7.200 7.200 2.300-7.200 2.300L12 21.500l-2.300-7.200L2.500 12l7.200-2.300z'],
  };
  SF.MISSION_KIND_NAMES = Object.keys(KINDS);
  // the page as lines: up and down go from line to line, left and right inside one
  const LINES = [['fly'], ['missions', 'battlemenu'], ['free', 'observer'], ['ship', 'pilot'], ['options', 'help', 'save', 'setup']];
  const PLAIN = {
    battlemenu: ['BATTLE', 'Two fleets fight over one map. Watch it like a film, join the friendly side, or set up a battle of your own.'],
    observer: ['OBSERVER', 'An endless battle and a camera that is yours: fly through it, follow a ship, or let the camera choose the pictures.'],
    options: ['OPTIONS', 'How the game plays, the picture, the cockpit, the sound and every key. All of it can also be changed in the middle of a flight.'],
    help: ['HELP', 'How to fly, what the weapons do, crystals, docking, battles, and how to read the screen.'],
    save: ['SAVE / LOAD', 'Everything you have reached as a short text. Keep it, or take it to another computer.'],
    setup: ['QUICK SETUP', 'The questions of the first start again: how you want to fly, the graphics and the sound.'],
  };
  const bar = (name, n, max, more) => '<div class="sf-gauge"><span>' + name + '</span><u>' + Array.from({ length: max }, (_, i) => '<s class="' + (i < n ? 'sf-on' : more != null && i < more ? 'sf-want' : '') + '"></s>').join('') + '</u><b>' + n + '</b></div>';
  SF.menuGauge = bar;      // (the briefing uses it too: n of max, `more` marks how far it should go)

  Object.assign(F.prototype, {
    kind(m) { const id = SF.MISSION_KINDS[m.id] || 'flight', K = KINDS[id]; return { id, name: K[0], svg: G(K[1]) }; },
    // how it looks for the ship as it is (SF.hangar.ODDS, from test flights): won three times out of four, about every second time, or seldom. level: the one that is enough, 0: none is
    hard(m) {
      const S = this.h.ship(); if (!S || !S.on) return null; const c = SF.hangar.chance(m, S.ship), n = SF.hangar.enough(m), help = SF.aid && SF.aid.usable(m.id); if (c >= 0.75) return { k: 'ok', level: 0, text: 'Your ship is ready for it.' };
      return { k: c >= 0.4 ? 'mid' : 'hard', level: n, text: (c >= 0.4 ? 'Hard' : 'Very hard') + (n ? ' for this ship. Level ' + n + ' is enough.' : ' with any ship.' + (help ? ' HELP makes it fair.' : '')) };
    },
    story(m, max) {
      const t = ((SF.MISSION_BRIEFS[m.id] || {}).text || '').replace(/\n/g, ' ').split(/(?<=[.!?]) /); let s = ''; for (const q of t) { if (s.length > 40 && (s + ' ' + q).length > max) break; s += (s ? ' ' : '') + q; } return SF.briefHtml(s);
    },
    h_title() {
      const n = Object.keys(this.progress.done).length, all = SF.MISSIONS_READY.length, up = this.nextUp(), t = (a, name, note, cls) => this.btn(a, name, note, 'sf-tile' + (cls || ''));
      return this.frame(
        '<div class="sf-logo"><div class="sf-logo-top">STAR<b>FIGHTER</b></div><div class="sf-logo-sub">WEBGL &nbsp;&middot;&nbsp; a remake study of Star Fighter (3DO, 1995)<b class="sf-ver">' + esc(SF.VERSION.number) + '</b></div></div>' +
        (up ? this.btn('fly', n ? 'NEXT MISSION' : 'FIRST FLIGHT', n ? esc(up.title) : 'nobody shoots at you', 'sf-go sf-first sf-fly') : '') +
        '<div class="sf-gh">PLAY</div><div class="sf-tiles">' + t('missions', 'MISSIONS', n ? n + ' of ' + all + ' done' : 'all ' + all + ', in any order', up ? '' : ' sf-first') + t('battlemenu', 'BATTLE', 'watch one, or join it') +
        t('free', 'FREE ROAM', 'any world, any hour') + t('observer', 'OBSERVER', 'a camera of your own') + '</div>' +
        '<div class="sf-gh">YOU</div><div class="sf-tiles">' + t('ship', 'SHIP', this.shipShort()) + (this.titlePilot ? this.titlePilot('sf-tile') : '') + '</div>' +
        '<div class="sf-mini">' + this.btn('options', 'OPTIONS', '', 'sf-small') + this.btn('help', 'HELP', '', 'sf-small') + this.btn('save', 'SAVE / LOAD', '', 'sf-small') + this.btn('setup', 'QUICK SETUP', '', 'sf-small') + '</div>',
      'sf-title', '<b>&uarr;&darr;&larr;&rarr;</b> choose &nbsp; <b>ENTER</b> select &nbsp;&middot;&nbsp; mouse and gamepad work too', (this.newsCard && this.newsCard()) || (this.fitCard && this.fitCard()) || '<div class="sf-side sf-tcard" id="sf-info"></div>');
    },
    shipShort() { const s = this.h.ship().ship; return (s.cheat ? 'CHEAT &middot; ' : '') + 'laser ' + s.laser + ' &middot; shields ' + s.shields; },
    i_title(a) {
      const head = (t, sub) => '<h2>' + t + '</h2>' + (sub ? '<div class="sf-side-m">' + sub + '</div>' : '');
      if (a === 'fly') {
        const m = this.nextUp(); if (!m) return ''; const k = this.kind(m), H = this.hard(m); root.clearTimeout(this._titleT); this._titleT = root.setTimeout(() => this.titleMap(m), 30);
        return '<div class="sf-tmission"><canvas id="sf-tmap" width="384" height="384"></canvas><div>' + head(esc(m.title), m.levelName.toUpperCase() + ' ' + m.number + ' &middot; ' + esc(SF.missionPlace(m))) + '<p>' + this.story(m, 150) + '</p><div class="sf-kindline">' + k.svg + k.name + '</div>' + (H ? '<div class="sf-hardline sf-h-' + H.k + '">' + esc(H.text) + '</div>' : '') + '</div></div>';
      }
      if (a === 'missions') { const D = this.progress.done; return head('MISSIONS') + F.LEVELS.map((L, i) => { const l = this.missions(i), n = l.filter((m) => D[m.id]).length; return bar(L.name, n, l.length); }).join('') + '<p>All sixty of 1995, on six worlds and in space. Every one is open.</p>'; }
      if (a === 'ship') { const s = this.h.ship().ship; return head('YOUR SHIP', s.cheat ? 'CHEAT' : '') + SF.hangar.LEVELS.map((k) => bar(k.toUpperCase(), s[k], 7)).join('') + '<p>It grows with every crystal you fly through, and it stays yours in missions, battles and free roam.</p>'; }
      if (a === 'pilot' && SF.pilot) { const P = SF.pilot, r = P.rank(), i = SF.Pilot.RANKS.findIndex((q) => q[1] === r.name), n = Object.keys(P.d.medals).length; return '<div class="sf-tpilot">' + SF.Pilot.badge(i) + '<div>' + head(esc(r.name), n ? n + (n === 1 ? ' MEDAL' : ' MEDALS') : 'YOUR CAREER') + '<p>Your rank, your medals and the numbers of all your flights.</p></div></div>'; }
      if (a === 'free' && SF.free) { const P = SF.free.pick; return head('FREE ROAM', 'LAST TIME: ' + esc(SF.mapTitle(P.map))) + '<p>No orders and no clock. Choose the world, the hour of the day and the weather, and fly where you like.</p>'; }
      const q = PLAIN[a]; return q ? head(q[0]) + '<p>' + q[1] + '</p>' : null;
    },
    titleMap(m) { this.h.world(m.map).then((w) => { const c = document.getElementById('sf-tmap'); if (c && this.screen === 'title') { F.drawMap(c, w, m); c.classList.add('sf-on'); } }).catch(() => {}); },
    lines() { const it = this.items().map((e) => e.dataset.act), known = LINES.flat(); return LINES.map((l) => l.filter((a) => it.includes(a))).filter((l) => l.length).concat(it.filter((a) => !known.includes(a)).map((a) => [a])); },
    n_title(d, a) { const l = this.lines().find((q) => q.includes(a)); if (l && l.length > 1) this.setFocus(this.items().findIndex((e) => e.dataset.act === l[(l.indexOf(a) + d + l.length) % l.length])); return true; },
    u_title(d, a) {
      const L = this.lines(), i = L.findIndex((q) => q.includes(a)); if (i < 0) return false; const from = L[i], to = L[(i + d + L.length) % L.length], x = from.length > 1 ? (from.indexOf(a) + 0.5) / from.length : this._titleX == null ? 0.1 : this._titleX; this._titleX = x;
      this.setFocus(this.items().findIndex((e) => e.dataset.act === to[Math.min(to.length - 1, Math.floor(x * to.length))])); return true;
    },
  });
})(window);
