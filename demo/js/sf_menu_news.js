// sf_menu_news.js — what is new, once (invented; DOM only): a card on the title page for somebody who has played here before. A click on a line goes
// there; GOT IT, or one flight, and it does not come back until there is news again. Who is here for the first time never sees it.
//   SF.NEWS { id, items: [act of the menu, title, sentence] }     a new release: a new id (it is the version's number, tools/set_version.py writes it) and new lines, nothing else
// Kept in the browser as idleStarF.news: the id of the last news seen. Methods added to SF.FrontEnd.prototype have new names (C66).
(function (root) {
  'use strict';
  const SF = root.SF, KEY = 'idleStarF.news', get = (k) => { try { return root.localStorage.getItem(k); } catch (e) { return null; } };
  SF.NEWS = {
    id: '1.0.0-rc.1',
    items: [
      ['missions', 'THE WHOLE GAME', 'All sixty missions of 1995 are here, on six planets and in space. Every one is open.'],
      ['setup', 'THREE WAYS TO PLAY', 'MODERN is easy to fly. CLASSIC is the old game with softer steering. ORIGINAL 1995 is the old game, step by step.'],
      ['battlemenu', 'BATTLES', 'Two fleets fight over one map. Watch it like a film, fly along, or set up a battle of your own.'],
      ['ship', 'A SHIP THAT GROWS', 'Every crystal makes one part of your ship stronger, and you keep it from flight to flight.'],
      ['help', 'FRIENDS WHO LISTEN', 'Wingmen fly with you and take orders: attack my target, protect me, hold fire. The help shows the keys.'],
      ['cockpit', 'NEW COCKPITS', 'Four looks with thin lines of light: you see the fight through them. {camera} takes you inside.'],
      ['free', 'MOUNTAINS GIVE WAY', 'Hold the trigger and fly right through. FREE ROAM has every world, any hour of the day and the weather.'],
    ],
  };
  // was somebody here before? Asked once, before the page saves anything of its own
  const before = (SF.STORES || []).some((s) => s.key !== KEY && get(s.key) != null);
  SF.news = {
    seen: get(KEY),
    get due() { return before && this.seen !== SF.NEWS.id; },
    done() { if (this.seen === SF.NEWS.id) return; this.seen = SF.NEWS.id; try { root.localStorage.setItem(KEY, SF.NEWS.id); } catch (e) { /* file:// may refuse */ } },
  };
  Object.assign(SF.FrontEnd.prototype, {
    newsCard() {
      if (!SF.news.due) return '';
      // settings of a version that had one god mode for everything keep it in missions too (SF.optionsFrom, C62): said once, with the way out
      const god = this.h.options().godMission ? '<div class="sf-news-i sf-news-god" role="button" data-act="news:god"><b>NOTHING CAN HURT YOU IN MISSIONS</b><span>God mode is still on there, from your old settings. Click here to switch it off.</span></div>' : '';
      return '<div class="sf-news"><b class="sf-news-h">NEW SINCE YOUR LAST VISIT<i>' + SF.esc(SF.VERSION.number) + '</i></b>' + god + SF.NEWS.items.map((n) => '<div class="sf-news-i" role="button" data-act="news:' + n[0] + '"><b>' + n[1] + '</b><span>' + SF.keyText(n[2]) + '</span></div>').join('') +
        '<div class="sf-btn sf-small" role="button" data-act="news:ok"><span>GOT IT</span></div></div>';
    },
    moreNews(a) {
      if (a.indexOf('news:') !== 0) return false; const k = a.slice(5); if (k === 'god') { this.h.setOption('godMission', false); this.show('title'); return true; } SF.news.done();
      if (k === 'ok') { this.show('title'); return true; }
      if (k === 'cockpit' || k === 'options') { this.tab = k === 'cockpit' ? k : 'graphics'; this.act('options'); } else this.act(k);
      return true;
    },
  });
  if (SF.addPart) SF.addPart({ name: 'news', start(app) { if (app.session) SF.news.done(); } });
  if (!before) SF.news.done();
})(window);
