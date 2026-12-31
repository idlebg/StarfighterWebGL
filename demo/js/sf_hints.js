// sf_hints.js — the few things a new pilot has to be told, each at the moment he needs it and until it was done once (invented; T-050, T-053).
// One line at a time, low in the picture, never in the way, with a pause between two. What was done is kept in the browser ('idleStarF.hints'):
// nobody reads it twice, and whoever does a thing by himself never reads it at all.
//
//   app.hints = new SF.Hints(); app.hints.tick(state)      once a 25 Hz tick in flight; app.hints.done(id) when it was done
//   state: { slow, thrust, inside, quiet }                 quiet: a scripted scene, a battle that is watched, the ship is lost, a bay
//   Hints.look(app, state) adds what the game itself says:  bay, way, calm, targets, crystal, rack, missiles, mission, prompt, big (he means a big ship
//   within 60 cells), idle (wingmen who only fly beside him, where our own orders are on), ordered
(function (root) {
  'use strict';
  const SF = root.SF, STORE = 'idleStarF.hints', S = 25, PAUSE = 6 * S;
  const load = () => { try { const v = JSON.parse(root.localStorage.getItem(STORE) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } };
  // after: ticks of flight before it comes; stay: ticks it stays (0: until it was done, or its moment is over); most: how many flights it comes in.
  // The first of the list whose moment has come is shown. touch: the sentence for whoever flies with fingers (sf_touch.js); without one the text fits both
  const LIST = [
    { id: 'launch', after: 1.6 * S, stay: 0, most: 5, when: (s) => s.bay && !s.told, text: 'Press {fire} to fly out of the bay' },
    { id: 'thrust', after: 2 * S, stay: 0, most: 99, when: (s) => s.slow && !s.way, text: 'Hold {thrust} to fly faster  \u00b7  {thrustLock} keeps the engine on', touch: 'Push the lever up to fly faster' },
    { id: 'dock', after: 1 * S, stay: 0, most: 6, when: (s) => s.way, text: 'Fly from frame to frame  \u00b7  the engine keeps pace by itself' },
    { id: 'crystal', after: 3 * S, stay: 10 * S, most: 4, when: (s) => s.crystal, text: 'Fly through the crystal to take it' },
    { id: 'target', after: 5 * S, stay: 12 * S, most: 3, when: (s) => s.targets > 0, text: 'Red marks show your targets  \u00b7  fly there and shoot: {fire}' },
    { id: 'missile', after: 5 * S, stay: 12 * S, most: 3, when: (s) => s.missiles > 0, text: 'You carry missiles  \u00b7  {nextWeapon} chooses them, {fire} sends them to the marked target' },
    { id: 'order', after: 10 * S, stay: 10 * S, most: 3, when: (s) => s.idle > 0 && s.big, text: '{orderMine} sends your wingmen against the ship you attack', touch: 'Your wingmen take orders  \u00b7  the pause menu, SQUADRON' },
    { id: 'recipes', after: 5 * S, stay: 10 * S, most: 2, when: (s) => s.rack > 1 && s.calm, text: '{recipes} shows what your crystals can make', touch: 'A tap on the four places below shows what your crystals can make' },
    { id: 'map', after: 45 * S, stay: 9 * S, most: 2, when: (s) => s.mission && s.calm, text: '{map} opens the map', touch: 'A tap on the round map opens the big one' },
    { id: 'view', after: 80 * S, stay: 9 * S, most: 3, when: (s) => !s.inside && s.calm, text: '{camera} puts you into the cockpit  \u00b7  {cockpitLook} changes how it looks', touch: 'The eye at the top puts you into the cockpit  \u00b7  hold it to look behind' },
  ];
  SF.HINTS = LIST;
  const say = (h) => (SF.keymap && SF.keymap.fingers && h.touch ? h.touch : h.text);
  // out of somebody's text (sf_save.js): known hints only, done or how often they came
  SF.cleanHints = (v) => { const o = {}; for (const h of LIST) { const n = Object.prototype.hasOwnProperty.call(v, h.id) ? v[h.id] : null; if (n === true) o[h.id] = true; else if (Number.isFinite(n)) o[h.id] = Math.max(0, Math.min(h.most, Math.floor(n))); } return o; };

  class Hints {
    constructor() {
      this.seen = load(); this.start();
      if (root.document && root.document.body) { this.el = root.document.createElement('div'); this.el.id = 'sf-hint'; this.el.hidden = true; root.document.body.appendChild(this.el); }
    }
    save() { try { root.localStorage.setItem(STORE, JSON.stringify(this.seen)); } catch (e) { /* private window */ } }
    put(o) { this.seen = SF.cleanHints(o); this.save(); }
    start() { this.t = 0; this.held = 0; this.rest = 0; this.now = null; this.was = {}; this.shown = {}; this.show(null); }           // a flight begins
    done(id) { if (this.seen[id] === true) return; this.seen[id] = true; this.save(); if (this.now === id) this.show(null); }
    show(h) {
      if (this.now && !h) this.rest = PAUSE; this.now = h ? h.id : null; this.left = h ? h.stay : 0; if (!this.el) return;
      this.el.hidden = !h; if (h) this.el.innerHTML = SF.keyHtml ? SF.keyHtml(say(h)) : SF.keyText(say(h));
    }
    tick(s) {
      if (SF.app && SF.app.hints === this) Hints.look(SF.app, s);
      // what he has done by himself needs no hint any more
      const w = this.was; if (s.thrust && !s.bay && ++this.held > 20) this.done('thrust'); if (s.inside) this.done('view'); if (w.bay && !s.bay && !s.quiet) this.done('launch'); if (s.targets < w.targets) this.done('target'); if (s.took) this.done('crystal'); if (s.sent) this.done('missile'); if (s.ordered) this.done('order');
      w.bay = s.bay; w.targets = s.targets;
      if (s.quiet && !s.bay) { if (this.now) this.show(null); return; }
      this.t++; if (this.rest > 0) this.rest--;
      if (this.now) { const h = LIST.find((q) => q.id === this.now); if ((this.left && --this.left === 0) || (h.stay === 0 && !h.when(s)) || (s.way && h.id !== 'dock')) this.show(null); return; }
      if (this.rest > 0 || s.prompt) return;
      for (const h of LIST) {
        const n = this.seen[h.id]; if (n === true || n >= h.most || this.shown[h.id] || this.t < h.after || !h.when(s) || (s.bay && h.id !== 'launch') || (s.way && h.id !== 'dock')) continue;
        this.shown[h.id] = true; this.seen[h.id] = (n | 0) + 1; this.save(); this.show(h); return;
      }
    }
    // what the game says about the moment. calm: nobody near who shoots, no missile, not on the way into the bay
    static look(app, s) {
      const g = app.game, M = g && g.mm, sh = app.ship, K = app.dock, P24 = 16777216; if (!g || !sh) return s;
      const o = M ? M.objective() : null; s.bay = !!(o && o.docked && !o.waitingToDock && !sh.dead && !app.scripted); s.mission = !!M; s.targets = o ? (o.targets | 0) + (o.ships | 0) : 0; s.way = !!(K && (K.state === 'way' || K.state === 'pull'));
      const near = (e, r) => Math.abs(SF.wrapDelta(e.x / P24 - sh.x)) < r && Math.abs(SF.wrapDelta(e.y / P24 - sh.y)) < r; let foe = false; s.crystal = false;
      for (const e of g.ships.items) { if (!e.alive) continue; if (e.kind === 'bonus') { if (!s.crystal && near(e, 14)) s.crystal = true; } else if (e.sdb && e.sdb.side !== 1 && (e.kind === 'fighter' || e.kind === 'big') && near(e, 22)) foe = true; }
      s.calm = !foe && !s.way && !(K && K.state === 'out'); const W = sh.perf.weapons || []; s.missiles = (W[1] | 0) + (W[2] | 0); s.rack = g.bonus ? g.bonus.pickups.filter((v) => v > 0).length : 0;
      // (M/6 and H/10 with this order: a quarter less time, a third of the lost ships)
      const R = SF.orderState && SF.wingOptions && SF.wingOptions.ownOrders ? SF.orderState(g) : null, k = app.mark; s.idle = R ? R.friends.filter((f) => f.inFormation).length : 0; s.ordered = !!(R && R.own === 'mine'); s.big = !!(k && k.e && k.e.kind === 'big' && k.e.sdb && k.e.sdb.side !== 1 && k.dist < 60);
      s.took = !!(g.bonus && g.bonus.events.some((e) => e.type === 'pickup')); s.sent = sh.events.some((e) => e.type === 'fire' && e.weapon > 0); s.prompt = !!(app.ui && app.ui._promptT > 0); s.told = !!(app.ui && app.ui.V); return s;      // (told: the new display writes PRESS SPACE TO LAUNCH itself)
    }
  }
  SF.Hints = Hints;
  // the map and the recipe book are opened while the game stands or draws: seen from the picture's side. Who only watches gets no hint of the last flight
  if (SF.addPart && root.document) SF.addPart({ id: 'hints', stop(app) { if (app.hints) app.hints.show(null); }, frame(app) { if (app.watching && app.hints && app.hints.now) app.hints.show(null); }, data(app) { const h = app.hints; if (!h) return; if (app.ui && app.ui.mapOpen) h.done('map'); if (h.seen.recipes !== true) { const b = root.document.getElementById('sf-recipes'); if (b && b.classList.contains('sf-on')) h.done('recipes'); } } });
})(typeof window !== 'undefined' ? window : globalThis);
