// sf_menu_pilot.js — the menu side of the extras (DOM only, invented; block G): the page PILOT (title menu), the page SQUADRON and PHOTO MODE (pause
// menu), and what a flight brought the pilot (debrief, end of a battle). What a career is: sf_pilot.js. The orders: sf_orders.js. The camera: sf_photo.js.
// Methods added to SF.FrontEnd.prototype have new names (C66).
(function (root) {
  'use strict';
  const SF = root.SF, esc = SF.esc, low = (s) => String(s).toLowerCase();
  const page = () => SF.app, P = () => SF.pilot;

  Object.assign(SF.FrontEnd.prototype, {
    // ---- the buttons other pages show
    titlePilot(cls) { if (!P()) return ''; const n = Object.keys(P().d.medals).length; return this.btn('pilot', 'PILOT', low(P().rank().name) + (n ? ' &middot; ' + n + (n === 1 ? ' medal' : ' medals') : ''), cls); },
    pausePilot() {
      const a = page(), O = SF.orders; if (!a) return '';
      return (O && O.any(a) ? this.btn('squad', 'SQUADRON', O.wing.length ? O.wing.length + (O.wing.length === 1 ? ' friend' : ' friends') + ' with you' : 'orders to your friends') : '') +
        (SF.photo ? this.btn('photo', 'PHOTO MODE', 'take a picture of this moment') : '') + (SF.clips ? SF.clips.button(this) : '');
    },
    // r: res.pilot { rank (new, or ''), medals, k, was, name, next }. The bar grows from where it was
    // what a medal is for, said to somebody who has just done it
    pilotNews(r) {
      const done = (t) => t.replace(/^Win /, 'You won ').replace(/^Shoot down /, 'You shot down ').replace(/^Destroy /, 'You destroyed ').replace(' and bring ', ' and brought ');
      if (!r) return ''; const D = SF.Pilot, w = (v) => Math.round(100 * v);
      return '<div class="sf-pl-news' + (r.medals.length > 3 ? ' sf-pl-two' : '') + '">' + (r.rank ? '<div class="sf-pl-up">' + D.badge(D.RANKS.findIndex((q) => q[1] === r.rank)) + '<span>PROMOTED TO</span><b>' + esc(r.rank) + '</b></div>' : '') +
        r.medals.map((m) => '<div class="sf-pl-medal on sf-pl-new">' + D.icon(m.id, true) + '<b>' + esc(m.name) + '</b><span>' + esc(done(m.text)) + '</span></div>').join('') +
        (r.next ? '<div class="sf-pl-way"><span>' + esc(r.name) + '</span><div class="sf-pl-bar"><i style="width:' + w(r.k) + '%;--from:' + w(r.rank ? 0 : Math.min(r.was, r.k)) + '%"></i></div><span>' + esc(r.next) + '</span></div>' : '') + '</div>';
    },

    // ---- PILOT
    h_pilot() {
      return this.frame('<div class="sf-head">PILOT<i>your career in this browser</i></div><div class="sf-list sf-scroll sf-pl-page">' + P().html() + '</div>' +
        '<div class="sf-foot">' + this.btn('back', 'BACK', '', 'sf-small sf-first') + this.btn('pilot:name', 'CHANGE THE NAME', '', 'sf-small') + this.btn('pilot:new', 'NEW CAREER', '', 'sf-small') + '</div>',
      'sf-full sf-pilotp', '<b>&uarr;&darr;</b> scroll &nbsp; <b>&larr;&rarr;</b> choose &nbsp; <b>ENTER</b> select &nbsp; <b>ESC</b> back');
    },
    a_pilot() { P().bind(this.el); const i = this.el.querySelector('.sf-pl-name'); if (i) i.dataset.enter = 'pilot:named'; },
    u_pilot(d) { const b = this.el.querySelector('.sf-scroll'), was = b ? b.scrollTop : 0; if (b) b.scrollTop += d * 130; return true; },
    n_pilot(d) { this.nav2(d); return true; },
    // the row of buttons, whatever up and down do on the page
    nav2(d) { this.setFocus(this.focus + d); },

    // ---- SQUADRON
    h_squad() {
      const O = SF.orders, a = page(), html = O.html(a);
      return this.frame('<div class="sf-head">SQUADRON<i>the same keys work in flight</i></div><div class="sf-list sf-scroll">' + html + '</div><div class="sf-foot">' + this.btn('back', 'BACK', '', 'sf-small') + '</div>',
        'sf-full sf-squadp', '<b>&uarr;&darr;</b> choose &nbsp; <b>ENTER</b> give the order and fly on &nbsp; <b>ESC</b> back');
    },

    morePilot(a) {
      const h = this.h, app = page();
      switch (a) {
        case 'pilot:named': return true;                 // (Enter in the field: it has kept the name when it lost the focus)
        case 'pilot:name': { const i = this.el.querySelector('.sf-pl-name'); if (i) { i.focus(); i.select(); } return true; }
        case 'pilot:new':
          this.question('START A NEW CAREER?', 'The hours, the rank, the medals and the numbers of this pilot go. Your finished missions, your ship and your options stay.', 'NEW CAREER', 'KEEP THIS ONE', () => { const name = P().d.name; P().put({ name }); });
          return true;
        case 'clip': SF.clips.save(app).then(() => { if (this.isOpen && /^(pause|debrief|result)$/.test(this.screen)) this.redraw(); }); return true;      // (the page stays: its button says that it is done)
        case 'photo': this.hide(); if (!SF.photo.enter(app, 'pause')) h.resume(); return true;
        default: if (a.indexOf('order:') === 0) { this.hide(); h.resume(); SF.orders.give(app, a.slice(6)); return true; }
      }
      return false;
    },
  });
})(window);
