// sf_fit.js — which quality this device can run (invented; the author's wish of 2026-12-30: always start on LOW, and recommend the level it can run on). Whoever has not chosen a
// quality yet starts on LOW. While the menu stands over its world the page measures, and says which level should run smoothly here: on the first screen, on the title until the
// player has answered, and in the options. It never changes the quality by itself.
// Who comes back with a level that is too much for this device (he chose ULTRA when it was light: since 1.0.0-rc.2 it costs ten to fourteen times HIGH) is told so once on the title,
// and offered the level that should run smoothly (the author's wish of 2026-12-31). A level he chooses in this version, or keeps when asked, is his: nobody asks again.
//   SF.fit.level                          '' (not known yet), 'low', 'high' or 'ultra'
//   SF.fit.due, SF.fit.heavy              the device can do more than it is asked for and he has not chosen; it is asked for more than it can do smoothly and he has not said that he wants that
//   SF.fit.guess(ms, from, dpr, top, js)  pure: a picture of the level `from` took the card ms and the page js; dpr: pixels to a point of this screen, top: how many each level draws at most
//                                         -> { high, ultra, level }: what the card would need for the others, and the highest that runs smoothly
//   SF.cardFit()                          the level, for the menu
// How: with the card's own clock (SF.gfx.timer). A strong card that has little to do runs slowly to save power and would look weaker than it is; so for a second it gets as many pictures at once
// as fit into one frame (timer.load), and is asked again. Without that clock (Safari, Firefox, every phone): some pictures at once, and the page waits until the card is done with them (gfx.probe), a few times,
// a twentieth of a second each. What more pictures take longer is what one costs: never less than the card needs, so nobody is promised too much.
(function (root) {
  'use strict';
  const SF = root.SF, NAME = { low: 'LOW', high: 'HIGH', ultra: 'ULTRA' }, RANK = { low: 0, high: 1, ultra: 2 };
  // what a picture costs the card against HIGH with as many points (tools/frame_times.js, 2026-12-31: LOW 0.43 on an Intel UHD 770, 0.48 to 0.54 on a GTX 1070; ULTRA 10 to 14 times HIGH there). Of each the
  // side that promises less. WHOEVER CHANGES WHAT A LEVEL COSTS measures again and brings these in line, or the game recommends something that does not run
  const COST = { low: 0.43, high: 1, ultra: 14 };
  const SMOOTH = { high: 13, ultra: 24 };      // ms of the card: HIGH keeps its full resolution at 60 pictures a second (sf_ladder.js), ULTRA about 40, the picture goes before the rate
  const HAND = 14, MORE = 1.5;      // the page's own work: HIGH and ULTRA ask up to one and a half times as much of the processor as LOW, and HAND ms of it still fit into a sixtieth of a second
  const CALM = 2000, FEW = 5, WORK = 11, BUSY = 6, TEST = 1300, MOST = 8, HOLD = 48, PROBES = 5, area = (r) => 0.3 + 0.7 * r * r, now = () => root.performance.now(), middle = (l) => l.slice().sort((a, b) => a - b)[l.length >> 1];
  const fit = SF.fit = {
    level: '', ms: 0, COST, SMOOTH,
    guess(ms, from, dpr, top, js) {
      const share = (id) => area(Math.max(0.5, Math.min((top && top[id]) || 1, dpr || 1))), one = ms / (COST[from] * share(from)), high = one * share('high'), ultra = one * COST.ultra * share('ultra');
      return { high, ultra, level: high > SMOOTH.high || (js || 0) * (from === 'low' ? MORE : 1) > HAND ? 'low' : ultra > SMOOTH.ultra ? 'high' : 'ultra' };
    },
    // how many pictures at once keep the card at work without a jolt: gpu, cpu: ms of one
    load: (gpu, cpu) => Math.max(1, Math.min(MOST, Math.floor(WORK / Math.max(gpu, 0.1)), Math.floor(9 / Math.max(cpu, 0.1)))),
    get blind() { const T = SF.gfx && SF.gfx.timer; return !!T && T.ext === false; },      // (a browser without the card's clock)
    // has the player chosen himself? Then nobody asks him again
    get chosen() { try { return this.said || Object.keys(RANK).indexOf(root.localStorage.getItem('idleStarF.quality')) >= 0; } catch (e) { return this.said; } }, said: false,
    keep(q) { this.said = true; try { root.localStorage.setItem('idleStarF.quality', q); } catch (e) { /* file:// may refuse: then it holds for this visit */ } },
    get due() { const q = SF.gfx && SF.gfx.quality && SF.gfx.quality.id; return !!this.level && RANK[this.level] > RANK[q] && !this.chosen; },
    // the level he flies on is more than this device runs smoothly, and he has not said that he wants it all the same
    get heavy() { const q = SF.gfx && SF.gfx.quality && SF.gfx.quality.id; return !!this.level && RANK[this.level] < RANK[q] && !this.bears(q); }, bore: '',
    bears(q) { try { return this.bore === q || root.localStorage.getItem('idleStarF.heavy') === q; } catch (e) { return this.bore === q; } },
    bear(q) { this.bore = q; try { root.localStorage.setItem('idleStarF.heavy', q); } catch (e) { /* then it holds for this visit */ } },
  };
  SF.cardFit = () => fit.level;

  // ---- the measurement, picture by picture, only while the menu stands still over its world
  let step = 0, since = 0, seen = 0, where = '', got = [], first = 0, asked = 0;
  const T = () => SF.gfx.timer, again = () => { step = 0; since = now(); got = []; T().load = 1; SF.gfx.probe = null; };
  const tell = (app, ms, q) => { const Q = SF.gfx.presets, top = {}; for (const id in Q) top[id] = SF.gfx.ratio ? SF.gfx.ratio(id) : Q[id].dpr; T().load = 1; step = 9; fit.ms = ms; fit.level = fit.guess(ms, q, root.devicePixelRatio, top, T().js).level; if (app.front && app.front.fitKnown) app.front.fitKnown(); };
  // the way without the clock: one picture alone, then several at once
  const blindly = (app, q) => {
    if (SF.gfx.probe || now() - since < (step ? 260 : CALM)) return; since = now(); const k = area(app.resScale || 1), n = step === 0 ? 1 : asked, at = where;
    SF.gfx.probe = { n, done(ms) { if (at !== where || step === 9) return; since = now(); if (step === 0) { first = ms; asked = Math.max(2, Math.min(MOST, Math.round(HOLD / Math.max(ms, 1)))); step = 1; got = []; return; } got.push((ms - first) / (n - 1) / k); if (got.length >= PROBES) tell(app, Math.max(0.2, middle(got)), q); } };
  };
  if (SF.addPart) SF.addPart({ id: 'fit', frame(app) {
    if (step === 9) return; const t = T(), q = SF.gfx.quality.id, at = q + (app.world ? app.world.name : '');
    if (!app.attract || app.loading || app.translating || app.scripted || (root.document && root.document.hidden) || at !== where) { where = at; again(); return; }
    if (t.ext === false) { blindly(app, q); return; } if (step === 0) { if (now() - since > CALM) { step = 1; seen = t.seen; got = []; } return; }      // (the first pictures of a world still build things)
    if (t.seen === seen) return; seen = t.seen; const k = app.resScale || 1, ms = t.last / area(k); got.push(ms);
    if (step === 1) { if (got.length < FEW) return; first = middle(got); if (first >= BUSY || q !== 'low') { tell(app, first, q); return; } step = 2; since = now(); got = []; t.load = fit.load(first, t.js); return; }
    t.load = fit.load(ms, t.js); if (now() - since > TEST && got.length > FEW) tell(app, Math.min(first, middle(got.slice(-FEW))), q);
  } });

  // ---- what the menu says (methods with new names, C66)
  const F = SF.FrontEnd; if (!F) return;
  Object.assign(F.prototype, {
    // beside the three levels of the first screen
    fitLine() { const q = this.h && this.h.options ? this.h.options().quality : 'low'; return (fit.chosen && NAME[q] && q !== 'low' ? 'You fly on ' + NAME[q] + '. ' : 'The game starts on LOW, the fastest. ') + (fit.level === 'low' ? '<b class="sf-fits">That is right for this device.</b>' : fit.level ? '<b class="sf-fits">' + NAME[fit.level] + ' should run smoothly here.</b>' : 'What this device can do is being measured.'); },
    // on the title, until he has answered
    fitCard() {
      if (fit.heavy) {      // (the other way round: less is offered, once)
        const q = this.h.options().quality, n = NAME[fit.level];
        return '<div class="sf-news sf-fitcard"><b class="sf-news-h">' + NAME[q] + ' IS HEAVY FOR THIS DEVICE</b><p>' + (q === 'ultra' ? 'ULTRA has no limit and wants a very strong graphics card. ' : '') + n + ' should run smoothly here' + (fit.level === 'low' ? ', and it is the fastest' : '') + '.</p>' +
          '<div class="sf-btn sf-small" role="button" data-act="fit:' + fit.level + '"><span>SWITCH TO ' + n + '</span></div> <div class="sf-btn sf-small" role="button" data-act="fit:stay"><span>STAY ON ' + NAME[q] + '</span></div></div>';
      }
      if (!fit.due) return ''; const n = NAME[fit.level];
      return '<div class="sf-news sf-fitcard"><b class="sf-news-h">THE PICTURE CAN BE BETTER HERE</b><p>The game starts on LOW, the fastest. This device can do more: ' + n + (fit.level === 'ultra' ? ' shows the most' : ' shows much more') + ' and should run smoothly.</p>' +
        '<div class="sf-btn sf-small" role="button" data-act="fit:' + fit.level + '"><span>SWITCH TO ' + n + '</span></div> <div class="sf-btn sf-small" role="button" data-act="fit:stay"><span>STAY ON ' + NAME[this.h.options().quality] + '</span></div></div>';
    },
    moreFit(a) { if (a.indexOf('fit:') !== 0) return false; const q = a.slice(4), was = this.h.options().quality; if (NAME[q] && q !== was) this.h.setOption('quality', q); fit.keep(NAME[q] ? q : was); fit.bear(NAME[q] ? q : was); this.show('title'); return true; },      // (staying is a choice too: nobody asks again)
    fitKnown() { if (this.ask || !this.isOpen) return; if (this.screen === 'first' || (this.screen === 'title' && (fit.due || fit.heavy))) this.redraw(); },
  });
})(window);
