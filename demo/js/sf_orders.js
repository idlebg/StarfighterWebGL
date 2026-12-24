// sf_orders.js — orders to the wingmen, the page's side (block F). A part of the page: SF.addPart, sf_core.js.
// The five orders of 1995 (formation page of the original's pause menu, SF_Menu.c) and four of ours are given by key, gamepad cross or on
// the page SQUADRON; the simulation does the work (SF.giveOrder, SF.orderState). Here: who flies with you, what they answer, what the
// display and the ears get. invented: the pilots, their names and their words (no voices: a line of text and a radio signal).
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216;
  const KEYS = { orderNormal: 'normal', orderAggressive: 'aggressive', orderDefensive: 'defensive', orderRegroup: 'regroup', orderAttack: 'attack', orderMine: 'mine', orderMe: 'me', orderMother: 'mother', orderHold: 'hold' };
  // id -> [name on the page and the display, what it does]
  const ORDERS = {
    normal: ['NORMAL', 'They fly with you and fire when you fire. Whoever is hit breaks away and fights back.'],
    aggressive: ['AGGRESSIVE', 'They go for every enemy they can find, however far.'],
    defensive: ['DEFENSIVE', 'They stay with you, even under fire.'],
    regroup: ['REGROUP', 'Everybody comes back into the formation.'],
    attack: ['ATTACK', 'Everybody leaves the formation and looks for an enemy.'],
    mine: ['ATTACK MY TARGET', 'All of them go for the target you have marked.'],
    me: ['PROTECT ME', 'They stay near and go for whoever attacks you.'],
    mother: ['PROTECT THE MOTHERSHIP', 'They fly to her, or to whatever must not be lost, and keep attackers away.'],
    hold: ['HOLD FIRE', 'Nobody shoots until you say so. Press again to end it.'],
  };
  const LIST_1995 = ['normal', 'aggressive', 'defensive', 'regroup', 'attack'], LIST_OWN = ['mine', 'me', 'mother', 'hold'];
  // seven seats, seven pilots: the same friend keeps the name for the whole mission
  const PILOTS = ['REYES', 'HARPER', 'OKORO', 'LIND', 'MORI', 'VALE', 'DUNN', 'SOLO', 'PIKE', 'IVES', 'TARR', 'BRANDT'];
  const SAY = {
    normal: ['BACK TO NORMAL.', 'WITH YOU.'], aggressive: ['FINALLY.', 'GOING HUNTING.', 'WEAPONS FREE.'], defensive: ['STAYING CLOSE.', 'NOT MOVING FROM YOUR SIDE.'], regroup: ['COMING BACK.', 'ON MY WAY.', 'FORMING UP.'],
    attack: ['BREAKING OFF.', 'GOING IN.', 'I SEE THEM.'], mine: ['ON YOUR TARGET.', 'I HAVE IT.', 'GOING FOR IT.'], me: ['WE HAVE YOUR BACK.', 'NOBODY TOUCHES YOU.'], mother: ['HEADING TO HER.', 'WE GUARD HER.'], hold: ['HOLDING FIRE.', 'GUNS COLD.'], free: ['GUNS HOT.', 'FREE TO FIRE.'],
    join: ['WITH YOU.', 'GLAD TO SEE YOU.', 'ON YOUR WING.'], hurt: ['I AM HIT!', 'TAKING FIRE!', 'I NEED HELP!'], kill: ['GOT ONE.', 'ONE LESS.', 'SPLASH ONE.'], back: ['BACK WITH YOU.', 'IN FORMATION.'],
  };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const SHIPS = { fighter: 1, sat: 1, big: 1, car: 1 }, hidden = (e) => !!(SF.isCloaked && SF.isCloaked(e));

  class Orders {
    constructor() { this.id = 'orders'; this.reset(); this.keys = {}; for (const k in KEYS) this.keys[k] = (app) => this.give(app, KEYS[k]); }
    reset() { this.names = new Map(); this.n = 0; this.wing = []; this.last = {}; this.line = null; this.queue = []; this.now = null; this.t = 0; this.shown = ''; this.shownAt = -999; }
    map() { this.reset(); }
    start() { this.reset(); }
    stop(app) { app.wingmen = 0; this.reset(); }
    list() { return SF.wingOptions && SF.wingOptions.ownOrders ? LIST_1995.concat(LIST_OWN) : LIST_1995; }
    nameOf(e) { let x = this.names.get(e); if (!x) { x = { name: PILOTS[this.n++ % PILOTS.length], full: Math.max(1, e.shields), hp: 1, warned: -999, was: '' }; this.names.set(e, x); } return x; }

    // what the pilot means: the mark at his nose, else the lock, else what the goal line names: the nearest thing the mission wants gone, else the nearest enemy
    meant(app) {
      const M = app.mark, s = app.ship, g = app.game; if (M && (M.e || M.cell != null)) return M.e || M.cell; if (app.proxy.target) return app.proxy.target;
      let best = null, bd = 1e9; const take = (t, x, y, z, more) => { const d = Math.hypot(SF.wrapDelta(x - s.x), SF.wrapDelta(y - s.y), z - s.z) + more; if (d < bd) { bd = d; best = t; } };
      for (const e of g.mm.entries || []) if (e && e.alive && e.shields > 0 && e.sdb && e.sdb.side === 0 && SHIPS[e.kind] && !hidden(e)) take(e, e.x / P24, e.y / P24, e.z / P24, e.sdb.kill === 1 || e.sdb.kill === 4 ? 0 : 500);
      for (const c of g.groundList || []) if (c[2] === 0) take(((c[1] & 255) >> 1) << 7 | (c[0] & 255) >> 1, c[0], c[1], s.z, 0);
      return best;
    }
    // the order to protect says whom it means here: PROTECT THE LABS (sf_goal.js)
    whom(id, app) { const w = id === 'mother' && SF.goalWhom && app && app.game && app.game.mm ? SF.goalWhom(app.game.mm) : ''; return w === 'THE MOTHERSHIP' ? '' : w; }
    title(id, app) { const w = this.whom(id, app); return w ? 'PROTECT ' + w : ORDERS[id][0]; }
    // ---- an order
    give(app, id) {
      if (!SF.giveOrder || !SF.orderState || !app.game || !app.game.mm || app.proxy.suspended) return null;
      if (this.list().indexOf(id) < 0) return null;
      const target = id === 'mine' ? this.meant(app) : null, was = SF.orderState(app.game), held = was.hold;
      const r = SF.giveOrder(app.game, id, target);
      if (!r || !r.ok) { app.audio.play('wpn.empty', { minGap: 0.2 }); app.api.say((r && r.why) || 'NOBODY FLIES WITH YOU', 40); return r; }
      app.audio.play('radio.send', { minGap: 0.1 }); this.shown = this.title(id, app) + (id === 'hold' && held ? ': OFF' : ''); this.shownAt = this.t;
      const who = this.wing.length ? this.wing[Math.floor(Math.random() * this.wing.length)] : null;
      const whom = this.whom(id, app); if (who) this.tell(who.name, whom ? pick(['HEADING TO ' + whom + '.', 'WE GUARD ' + whom + '.']) : pick(SAY[id === 'hold' && held ? 'free' : id]), 'ack', 9);
      return r;
    }
    // a line over the radio, after `wait` ticks; an answer waits for the one before it, a warning goes first. In 1995 nobody spoke: with the switches of
    // ORIGINAL only the answer to an order comes
    tell(name, text, kind, wait) { if (kind !== 'ack' && !SF.uiOptions.newHud && !(SF.wingOptions && SF.wingOptions.ownOrders)) return; const x = { name, text, kind, at: this.t + (wait || 0) }; if (kind === 'warn' || kind === 'lost') this.queue.unshift(x); else if (this.queue.length < 3) this.queue.push(x); }
    say(x, app) {
      this.line = { who: x.name, text: x.text, kind: x.kind, t: this.t }; app.audio.play({ ack: 'radio.ack', join: 'radio.ack', back: 'radio.ack', warn: 'radio.warn', kill: 'radio.kill', lost: 'radio.lost' }[x.kind] || 'radio.msg', { minGap: 0.5 });
      if (!SF.uiOptions.newHud) app.api.say(x.name ? x.name + ': ' + x.text : x.text, 60);
    }

    tick(app) {
      this.t++; const g = app.game; if (!g || !g.mm || !SF.orderState) { app.wingmen = 0; this.wing.length = 0; return; }
      const S = this.now = SF.orderState(g), s = app.ship, W = this.wing, seen = new Set(); let n = 0;
      for (const f of S.friends) {
        const e = f.e, fresh = !this.names.has(e), p = this.nameOf(e); seen.add(e);
        const o = W[n] || (W[n] = {}), x = e.x / P24, y = e.y / P24, z = e.z / P24; n++;
        p.full = Math.max(p.full, e.shields); const hp = Math.max(0, Math.min(1, e.shields / p.full));
        if (hp < p.hp - 0.01 && hp < 0.5 && this.t - p.warned > 300) { p.warned = this.t; this.tell(p.name, pick(SAY.hurt), 'warn', 2); }
        p.hp = hp; o.e = e; o.name = p.name; o.x = x; o.y = y; o.z = z; o.hp = hp; o.dist = Math.hypot(SF.wrapDelta(x - s.x), SF.wrapDelta(y - s.y), z - s.z); o.doing = f.doing; o.target = f.target || null;
        if (fresh && this.t > 60) this.tell(p.name, pick(SAY.join), 'join', 6); else if (p.was && p.was !== 'formation' && f.doing === 'formation' && this.t - p.warned > 60 && Math.random() < 0.5) this.tell(p.name, pick(SAY.back), 'back', 4);
        p.was = f.doing;
      }
      W.length = n; app.wingmen = n;
      for (const [e, p] of this.names) if (!seen.has(e) && !p.gone && (!e.alive || e.shields <= 0)) { p.gone = true; this.tell('', 'WE LOST ' + p.name + '.', 'lost', 3); }
      // whoever shot an enemy down says so, not every time
      for (const ev of g.combat.events) if (ev.type === 'laserHit' && ev.ship && ev.ship.shields <= 0 && ev.owner && typeof ev.owner === 'object' && seen.has(ev.owner) && this.t - (this.last.kill || -999) > 100) { this.last.kill = this.t; this.tell(this.nameOf(ev.owner).name, pick(SAY.kill), 'kill', 6); }
      const q = this.queue[0]; if (q && q.at <= this.t && (!this.line || this.t - this.line.t > 30 || q.kind === 'lost' || q.kind === 'warn')) { this.queue.shift(); this.say(q, app); }
      if (this.line && this.t - this.line.t > 90) this.line = null;
    }
    pad(app, id) { if (KEYS[id] && app.wingmen > 0) this.give(app, KEYS[id]); }
    // for the display: d.wing, d.order { name, hold, fresh (0..1, just given), left }, d.radio { who, text, kind, k (0..1, fading) }
    data(app, d) {
      const S = this.now; d.wing = this.wing.length ? this.wing : null; d.radio = null; d.order = null; if (!S) return;
      if (this.wing.length) { const own = S.own && ORDERS[S.own] ? this.title(S.own, app) : ORDERS[S.mode] ? ORDERS[S.mode][0] : ''; d.order = { name: own, hold: !!S.hold, just: this.t - this.shownAt < 50 ? this.shown : '' }; }
      if (this.line) { const a = this.t - this.line.t; d.radio = { who: this.line.who, text: this.line.text, kind: this.line.kind, k: a < 70 ? 1 : 1 - (a - 70) / 20 }; }
    }
    // is there anybody one could give an order to?
    any(app) { const g = app.game; if (!g || !g.mm || g.battle || app.watching) return false; return this.wing.length > 0 || !!(g.ships && g.ships.items.some((e) => e && e.kind === 'fighter' && e.alive && e.sdb && e.sdb.side === 1)); }
    // ---- the page SQUADRON of the pause menu
    html(app) {
      const S = this.now, D = { formation: 'in formation', attack: 'attacking', guard: 'on guard', return: 'coming back', path: 'on its own way', guns: 'shoots at the guns' }, own = this.list();
      const on = (id) => S && (id === S.mode && !S.own || id === S.own || id === 'hold' && S.hold), key = (id) => { const k = Object.keys(KEYS).find((a) => KEYS[a] === id); return SF.keymap ? SF.keymap.label(k) : ''; };
      const btn = (id) => '<button class="sf-sq-order' + (on(id) ? ' on' : '') + '" tabindex="-1" data-act="order:' + id + '" data-order="' + id + '"><kbd>' + key(id) + '</kbd><b>' + this.title(id, app) + '</b><span>' + ORDERS[id][1] + '</span></button>';
      return '<div class="sf-squad"><section><h3>WITH YOU</h3>' + (this.wing.length ? this.wing.map((w) => '<div class="sf-sq-man"><b>' + w.name + '</b><i class="sf-sq-hp"><u style="width:' + Math.round(w.hp * 100) + '%"></u></i><span>' + (D[w.doing] || '') + ', ' + (w.dist < 10 ? w.dist.toFixed(1) : Math.round(w.dist)) + ' cells away</span></div>').join('')
        : '<p>Nobody flies with you now. In some missions friends join when you come close to them.</p>') + '</section><section><h3>ORDERS</h3>' + LIST_1995.map(btn).join('') + '</section>' + (own.length > 5 ? '<section><h3>MORE ORDERS</h3>' + LIST_OWN.map(btn).join('') + '</section>' : '') + '</div>';
    }
  }
  Orders.ORDERS = ORDERS; Orders.PILOTS = PILOTS; Orders.SAY = SAY;
  SF.Orders = Orders;
  SF.orders = SF.addPart(new Orders());
})(typeof window !== 'undefined' ? window : globalThis);
