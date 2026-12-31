// sf_menu_news.js — what is new, once (invented; DOM only): a card on the title page for somebody who has played here before. A click on a line goes
// there; GOT IT, or one flight, and it does not come back until there is news again. Who is here for the first time never sees it.
//   SF.NEWS { id, items: [act of the menu, title, sentence], earlier }     a new release: a new id (it is the version's number, tools/set_version.py writes it) and new lines, nothing else
//   earlier: the largest news of the versions before, for somebody who has seen no card at all yet (last here before 1.0.0-rc.1); seven lines at most stand on the card
// Kept in the browser as idleStarF.news: the id of the last news seen. Methods added to SF.FrontEnd.prototype have new names (C66).
(function (root) {
  'use strict';
  const SF = root.SF, KEY = 'idleStarF.news', get = (k) => { try { return root.localStorage.getItem(k); } catch (e) { return null; } };
  SF.NEWS = {
    id: '1.0.0-rc.2',
    items: [
      ['options', 'ABOUT TWICE AS FAST', 'LOW and HIGH draw a picture in about half the time, and LOW starts in half the time.'],
      ['options', 'A RICHER LOW', 'The rock, ice and crusts of HIGH, clouds with form, and your own ship with real flames.'],
      ['setup', 'WHAT THIS DEVICE CAN RUN', 'The game starts on LOW and says which level should run smoothly here. Only you change it.'],
      ['options', 'ULTRA, MADE ANEW', 'Mountains with ravines, clouds to fly through, a sea that mirrors, blasts of gas. It wants a very strong graphics card.'],
      ['help', 'FINGERS FLY TOO', 'On a phone or a tablet: a stick under your left thumb, a lever for the speed, a few buttons.'],
    ],
    earlier: [
      ['missions', 'THE WHOLE GAME', 'All sixty missions of 1995 are here, on six planets and in space. Every one is open.'],
      ['setup', 'THREE WAYS TO PLAY', 'MODERN is easy to fly. CLASSIC is the old game with softer steering. ORIGINAL 1995 is the old game, step by step.'],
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
      const lines = SF.NEWS.items.concat(SF.news.seen == null ? SF.NEWS.earlier : []);
      return '<div class="sf-news"><b class="sf-news-h">NEW SINCE YOUR LAST VISIT<i>' + SF.esc(SF.VERSION.number) + '</i></b>' + god + lines.map((n) => '<div class="sf-news-i" role="button" data-act="news:' + n[0] + '"><b>' + n[1] + '</b><span>' + SF.keyText(n[2]) + '</span></div>').join('') +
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
