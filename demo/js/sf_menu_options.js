// sf_menu_options.js — the pages OPTIONS and HELP of the front end (DOM only, invented; T-046, T-047). OPTIONS is one page
// with six tabs, the same wherever it is opened: title, briefing, pause menu, or H in flight. The settings, their texts and
// defaults are in sf_options.js, the keys in sf_keys.js, the help texts and the drawing of the 3DO pad in sf_help.js.
// The panel at the side always tells about what has the focus. The CONTROLS page lights up what belongs together: a key held
// down, a gamepad or mouse button, the row under the mouse and the part of the 3DO pad.
(function (root) {
  'use strict';
  const SF = root.SF, esc = SF.esc, keyHtml = SF.keyHtml, K = SF.keymap, PAGES = SF.OPTION_PAGES;
  const GROUPS = []; for (const a of K.actions) if (GROUPS.indexOf(a.group) < 0) GROUPS.push(a.group);
  const fits = (r) => r.fingers === undefined || r.fingers === K.fingers, about = (p) => (K.fingers && p.fingers) || p.text, own = (r, i) => (K.fingers && r.touch ? r.touch[i] : i ? r.text : r.name), helps = () => SF.HELP_PAGES.filter((x) => !(K.fingers && x.id === 'debug'));      // (fingers: sf_touch.js)
  const pageOf = (id) => PAGES.find((p) => p.id === id) || PAGES[0];
  const KEYS = '<b>&uarr;&darr;</b> choose &nbsp; <b>&larr;&rarr;</b> change &nbsp; <b>TAB</b> next page &nbsp; <b>ESC</b> back';
  const KEYS_C = '<b>&uarr;&darr;</b> choose &nbsp; <b>&larr;&rarr;</b> first / second key &nbsp; <b>ENTER</b> new key &nbsp; <b>DEL</b> remove &nbsp; <b>PAGE &uarr;&darr;</b> other page &nbsp; <b>ESC</b> back';

  // the looks of the cockpit, each with a live picture (SF.Visor.preview, sf_visor_show.js): five small ones in a row, one of them a frame, and the one under the
  // cursor large, over the game's own picture
  const LOOKS = [
    ['glass', 'A thin glass panel along the bottom: radar, crystals, weapon and shields. The rest is free view. A good one to begin with.'],
    ['clean', 'No frame at all. Big numbers beside an open ring, the map as a round radar, all weapons in a row.'],
    ['tactical', 'Shows the most: a large ring with the horizon, and boxes for the mission, the scanner, the route and the ship.'],
    ['slim', 'Almost nothing: thin arcs, a small radar, one line of numbers. For pilots who know their ship.'],
    ['cabin', 'The cabin with its dashboard and side windows. It covers more of the view, and belongs to ORIGINAL 1995.'],
  ];

  Object.assign(SF.FrontEnd.prototype, {
    // ------------------------------------------------------------------------------------------------- the page COCKPIT
    lookCards(o, name) {
      return '<div class="sf-looks">' + LOOKS.map(([id], i) => '<div class="sf-look' + (o.cockpit === id ? ' sf-on' : '') + (i === 0 ? ' sf-first' : '') + '" role="button" data-act="look:' + id + '"><canvas width="320" height="180" data-look="' + id + '"></canvas><b>' + esc(name(id)) + '</b></div>').join('') + '</div>';
    },
    lookInfo(id) {
      const l = LOOKS.find((q) => q[0] === id), on = this.h.options().cockpit === id;
      return '<h2>' + esc(SF.optionLabel('cockpit', id)) + '</h2><p>' + esc(l[1]) + '</p><p>' + (on ? '<b>This is your look.</b> ' : K.fingers ? 'A tap takes it. ' : 'ENTER or a click takes it. ') + keyHtml('{camera} goes into the cockpit and out again, {cockpitLook} changes the look while you fly.') + '</p>';
    },
    lookLoop() {
      if (this._lookRaf || !SF.Visor || !SF.Visor.preview) return; let k = 0;
      const step = (ms) => {
        this._lookRaf = 0; const on = this.screen === 'options' && this.tab === 'cockpit', L = on ? this.el.querySelectorAll('.sf-look canvas') : [], big = on && this.el.querySelector('.sf-lookbig'); if (!L.length) return; const dpr = Math.min(2, root.devicePixelRatio || 1);
        const show = (c, top) => { if (c.offsetParent === null || !c.clientWidth) return; const w = Math.min(top, Math.round(Math.min(c.clientWidth, c.clientHeight * 16 / 9 || 1e9) * dpr)), h = Math.round(w * 9 / 16); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } SF.Visor.preview(c, c.dataset.look, ms / 1000); };
        if (big) show(big, 1920); show(L[k++ % L.length], 640); this._lookRaf = root.requestAnimationFrame(step);
      };
      this._lookRaf = root.requestAnimationFrame(step);
    },
    // ------------------------------------------------------------------------------------------------- options
    h_options() {
      const p = pageOf(this.data.tab), o = this.h.options(); this.tab = p.id;
      if (this.slotOf !== this.data) { this.slotOf = this.data; this.slot = 0; }
      const tabs = '<div class="sf-tabs2 sf-tabs3" role="button" data-act="tabs">' + PAGES.map((q) => '<div class="sf-tab2' + (q === p ? ' sf-on' : '') + '" role="button" data-act="tab:' + q.id + '"><b>' + q.name + '</b></div>').join('') + '</div>';
      let rows = p.rows.filter(fits).map((r, i) => {
        const v = o[r.id], first = i === 0; if (r.id === 'cockpit') return '';      // (the row of pictures over both columns)
        if (r.act) return this.row('opt:' + r.id, r.name, Object.keys(this.progress.done).length + ' done', { plain: true, first });
        const bar = r.range ? (v - r.range[0]) / (r.range[1] - r.range[0]) : null;
        return this.row('opt:' + r.id, own(r, 0), SF.optionLabel(r.id, v), { first, bar, changed: v !== SF.optionDefault(r.id) });
      }).join('');
      if (p.id === 'controls') rows += this.keyRows();
      return this.frame('<div class="sf-head">OPTIONS<i>' + (this.data.from === 'flight' ? 'the game waits' : 'every change works at once') + '</i></div>' + tabs + (p.id === 'cockpit' ? this.lookCards(o, (id) => SF.optionLabel('cockpit', id)) + '<div class="sf-cols"><div class="sf-list sf-scroll">' + rows + '<div id="sf-info" class="sf-infobox sf-lookinfo"></div></div><div class="sf-lookside"><canvas class="sf-lookbig" width="960" height="540" data-look="' + o.cockpit + '"></canvas></div></div>' :
        '<div class="sf-cols"><div class="sf-list sf-scroll">' + rows + '</div><div class="sf-side sf-infobox">' + (p.id !== 'controls' ? '' : K.fingers ? SF.touchSvg() : SF.padSvg() + SF.mouseSvg()) + '<div id="sf-info"></div></div></div>') +
        '<div class="sf-foot">' + this.btn('back', this.data.from === 'flight' ? 'BACK TO THE FLIGHT' : 'BACK', '', 'sf-small') + this.btn('resetpage', 'RESET THIS PAGE', '', 'sf-small') + this.btn('resetall', 'RESET ALL', '', 'sf-small') + '</div>',
      'sf-full sf-options sf-o-' + p.id, p.id === 'controls' ? KEYS_C : KEYS);
    },
    a_options() { this.heldCodes = this.heldCodes || new Set(); this.light(); if (this.tab === 'cockpit') this.lookLoop(); },
    p_options(d) { const i = PAGES.indexOf(pageOf(this.data.tab)); this.toTab(PAGES[(i + d + PAGES.length) % PAGES.length].id); },
    toTab(id, stay) { this.show('options', { tab: id, from: this.data.from }, stay ? { focus: 0, scroll: 0 } : null); },
    n_options(d, a) {
      if (a === 'tabs') { const i = PAGES.indexOf(pageOf(this.data.tab)); this.toTab(PAGES[(i + d + PAGES.length) % PAGES.length].id, true); return true; }
      if (a.indexOf('key:') === 0) { this.slot = d > 0 ? 1 : 0; this.light(); this.tell(a); return true; }
      if (a === 'back' || a === 'resetpage' || a === 'resetall' || a.indexOf('look:') === 0) { this.nav(d); return true; }
      return false;
    },
    // d: a step to the left or the right (none: Enter, to the right); at: 0..1, a click on a bar. The briefing and the battle page use it too
    option(id, d, at) {
      const r = SF.optionRow(id), h = this.h; if (!r) return;
      if (id === 'wipe') {
        const n = Object.keys(this.progress.done).length; if (!n) return;
        this.question('CLEAR MISSION PROGRESS?', 'This forgets ' + (n === 1 ? 'the finished mission and its score' : 'all ' + n + ' finished missions and their scores') + '. It cannot be undone.', 'CLEAR', 'KEEP IT', () => this.wipe());
        return;
      }
      const v = h.options()[id];
      let w = SF.optionStep(id, v, d); if (r.range && at != null) w = Math.round(Math.max(0, Math.min(1, at)) * (r.range[1] - r.range[0]) / r.range[2]) * r.range[2] + r.range[0];
      if (r.range) w = Math.round(w * 10) / 10;
      if (w !== v) h.setOption(id, w);
      this.redraw();
    },
    // the panel at the side: name, text, what 1995 did, the default
    i_options(a) {
      const p = pageOf(this.data.tab), big = this.el.querySelector && this.el.querySelector('.sf-lookbig'); if (big) big.dataset.look = a.indexOf('look:') === 0 ? a.slice(5) : this.h.options().cockpit;      // (an option is judged in one's own look)
      if (a === 'tabs') return '<h2>' + p.name + '</h2><p>' + esc(about(p)) + '</p><p class="sf-dim">Left and right change the page.</p>';
      if (a.indexOf('opt:') === 0) return this.optionInfo(a.slice(4));
      if (a.indexOf('look:') === 0) return this.lookInfo(a.slice(5));
      if (a.indexOf('key:') === 0) return this.keyInfo(a.slice(4));
      if (a === 'resetpage') return '<h2>RESET THIS PAGE</h2><p>Sets everything on the page ' + p.name + ' back to the default' + (p.id === 'controls' ? ', all keys too' : '') + '.</p>';
      if (a === 'resetall') return '<h2>RESET ALL</h2><p>Sets all six pages back to the defaults, all keys too. Your ship, your finished missions and your own battles stay. SAVE / LOAD on the main menu gives you a copy first.</p>';
      if (a === 'back') return '<h2>' + p.name + '</h2><p>' + esc(about(p)) + '</p>';
      return null;
    },
    optionInfo(id) {
      const r = SF.optionRow(id), o = this.h.options(), v = o[id]; if (!r) return '';
      let s = '<h2>' + esc(own(r, 0)) + '</h2><p>' + keyHtml(own(r, 1)) + '</p>';
      if (id === 'quality') s += (this.fits() ? '<p>' + this.fits() + '</p>' : '') + '<p id="sf-getready" class="sf-dim"></p>';      // (sf_switch.js says there how far the new picture is)
      if (id === 'soundSet' && o.soundFailed) s += '<p class="sf-warn">This browser cannot play STUDIO, so you hear SYNTH.</p>';
      if (id === 'fullscreen' && !document.documentElement.requestFullscreen) s += '<p class="sf-warn">This browser has no full screen for pages.</p>';
      if (r.was) s += '<p><b class="sf-1995">1995</b> ' + keyHtml(r.was) + '</p>';
      if (!r.act) s += '<p class="sf-dim">Default: ' + esc(SF.optionLabel(id, SF.optionDefault(id))) + (v === SF.optionDefault(id) ? '' : ' &middot; now ' + esc(SF.optionLabel(id, v))) + '</p>';
      return s;
    },

    // ------------------------------------------------------------------------------------------------- controls
    keyRows() {
      if (K.fingers) return '<div class="sf-khead sf-kfing"><span></span><i>FINGERS</i><i>GAMEPAD</i></div>' + GROUPS.map((g) => [g, K.actions.filter((a) => a.group === g && a.touch)]).filter((q) => q[1].length).map(([g, L]) => '<div class="sf-kgroup">' + esc(g) + '</div>' + L.map((a) =>
        '<div class="sf-set sf-keyrow sf-kfing sf-fixed" role="button" data-act="key:' + a.id + '"><span>' + esc(a.name) + '</span><i>' + esc(K.touchLabel(a.id)) + '</i><i>' + esc(K.padLabel(a.id)) + '</i></div>').join('')).join('');
      const chip = (a, i) => {
        const g = this.grab && this.grab.id === a.id && this.grab.slot === i, c = a.keys[i];
        if (g) return '<kbd class="sf-grab" data-slot="' + i + '">PRESS A KEY</kbd>';
        if (a.show || a.keys.length > 2) return i ? '' : '<kbd class="sf-wide">' + esc(K.labels(a.id, ' ')) + '</kbd>';
        return '<kbd class="' + (c ? '' : 'sf-nokey') + '" data-slot="' + i + '">' + (c ? esc(K.codeLabel(c)) : a.fixed ? '' : '+') + (c && !a.fixed && a.keys.length > 1 ? '<u data-clear="1" title="remove this key">&times;</u>' : '') + '</kbd>';
      };
      return '<div class="sf-khead"><span></span><i>KEY</i><i>SECOND KEY</i><i>MOUSE</i><i>GAMEPAD</i></div>' + GROUPS.map((g) => '<div class="sf-kgroup">' + esc(g) + '</div>' + K.actions.filter((a) => a.group === g).map((a) =>
        '<div class="sf-set sf-keyrow' + (a.fixed ? ' sf-fixed' : '') + (K.isDefault(a.id) ? '' : ' sf-chg') + '" role="button" data-act="key:' + a.id + '"><span>' + esc(a.name) + '</span>' + chip(a, 0) + chip(a, 1) +
        '<i>' + esc(K.mouseLabel(a.id)) + '</i><i>' + esc(K.padLabel(a.id)) + '</i></div>').join('')).join('');
    },
    keyInfo(id) {
      const a = K.get(id), g = this.grab; if (!a) return '';
      if (K.fingers) { const t = K.touchLabel(id); return '<h2>' + esc(a.name.toUpperCase()) + '</h2><p><b>' + esc(t.charAt(0).toUpperCase() + t.slice(1)) + '.</b> ' + (a.touchNote ? esc(a.touchNote) : keyHtml(a.note)) + '</p>'; }
      if (g && g.id === id) {
        return '<h2>' + esc(a.name.toUpperCase()) + '</h2><p class="sf-hot">Press the new key now.</p>' + (g.why ? '<p class="sf-warn">' + esc(g.why) + ' Try another one.</p>' : '') + '<p class="sf-dim">Esc keeps the old one.</p>';
      }
      let s = '<h2>' + esc(a.name.toUpperCase()) + '</h2><p>' + keyHtml(a.note) + '</p>';
      if (!a.fixed) s += '<p>Enter or a click on a key changes ' + (this.slot === 1 && a.keys.length ? 'the second key' : 'the first key') + '.</p>';
      if (id === 'brake' && K.locked) s += '<p>Ctrl brakes too now, because this browser gives the game Ctrl and W in full screen.</p>';
      if (a.tdo) s += '<p><b class="sf-1995">1995</b> ' + ({ up: 'Up on the cross', down: 'Down on the cross', left: 'Left on the cross', right: 'Right on the cross', L: 'The left shoulder button', R: 'The right shoulder button', X: 'The X button (stop)', P: 'The P button (play)' }[a.tdo] || 'Button ' + a.tdo) + ' on the 3DO pad.</p>';
      s += '<p class="sf-dim">Default: ' + esc(a.show || a.def.map((c) => K.codeLabel(c)).join(' / ') || 'no key') + '</p>';
      return s;
    },
    // Enter or a click on a key: wait for the new one
    more(a, d) {
      if (a.indexOf('look:') === 0) { this.h.setOption('cockpit', a.slice(5)); this.redraw(); return true; }
      if (a.indexOf('tab:') === 0) { this.toTab(a.slice(4)); return; }
      if (a === 'tabs') { this.nav(1); return; }
      if (a.indexOf('key:') === 0) { if (!K.fingers) this.grabStart(a.slice(4), this.slot || 0); return; }
      if (a.indexOf('help:') === 0) { this.setHelp(a.slice(5)); return; }
      if (a === 'resetpage') { this.h.resetOptions(this.tab); this.redraw(); return; }
      if (a === 'resetall') { this.question('RESET EVERYTHING?', 'All settings and all keys go back to the defaults. Your mission progress and your saved battles stay.', 'RESET ALL', 'LEAVE IT', () => this.h.resetOptions(null)); return; }
      if (this.moreShip && this.moreShip(a, d)) return;
      if (this.moreBattle) this.moreBattle(a, d);
    },
    slotClick(act, slot, clear) {
      const id = act.slice(4); this.slot = +slot;
      if (clear) { K.clear(id, this.slot); this.redraw(); } else this.grabStart(id, this.slot);
    },
    grabStart(id, slot) {
      const a = K.get(id); if (!a || a.fixed) return;
      this.grab = { id, slot: slot === 1 && a.keys.length ? 1 : 0, why: '' }; this.redraw();
    },
    grabKey(code) {
      const g = this.grab, done = () => { this.grab = null; this.slot = g.slot; this.redraw(); };
      if (code === 'Escape') { done(); return; }
      const a = K.get(g.id); if (a.keys[g.slot] === code) { done(); return; }
      const r = K.set(g.id, code, g.slot); if (r.ok) { done(); return; }
      if (r.why) { g.why = r.why; this.tell('key:' + g.id); return; }
      const names = r.taken.map((id) => K.get(id).name).join(', '), old = a.keys[g.slot], bare = r.taken.filter((id) => K.get(id).keys.length < 2).map((id) => K.get(id).name).join(', ');
      this.grab = null; this.slot = g.slot;
      this.question(K.codeLabel(code) + ' IS TAKEN', K.codeLabel(code) + ' already does this: ' + names + '. ' + (old ? 'Shall the two change places? ' + names + ' gets ' + K.codeLabel(old) + ' then.' : 'Take it away there?' + (bare ? ' Then this has no key any more: ' + bare + '.' : '')), old ? 'SWAP' : 'TAKE IT', 'LEAVE IT', () => { K.swap(g.id, code, g.slot); });
    },
    clearKey() { const a = this.current(); if (this.screen === 'options' && a.indexOf('key:') === 0 && K.clear(a.slice(4), this.slot || 0)) { this.slot = 0; this.redraw(); } },
    // on the CONTROLS page W, A, S, D and Space do not move the focus: they light up
    fixedKeys() { return this.screen === 'options' && this.tab === 'controls' && !this.ask; },

    // what belongs together lights up: the row with the focus, keys and buttons held down, the part of the pad under the mouse
    held(code, on) { if (this.screen !== 'options' || this.tab !== 'controls') { if (this.heldCodes) this.heldCodes.clear(); return; } if (on) this.heldCodes.add(code); else this.heldCodes.delete(code); this.light(); },
    padHeld(g) {
      const now = this.screen === 'options' && this.tab === 'controls' ? g.buttons.map((b, i) => (b.pressed || b.value > 0.3 ? i : -1)).filter((i) => i >= 0) : [], ax = g.axes || [];
      if (now.length || this.screen === 'options') { if (ax[0] < -0.4) now.push('rollLeft'); if (ax[0] > 0.4) now.push('rollRight'); if (ax[1] < -0.4) now.push('pitchDown'); if (ax[1] > 0.4) now.push('pitchUp'); if (Math.abs(ax[2]) > 0.4 || Math.abs(ax[3]) > 0.4) now.push('look'); }
      const key = now.join(); if (key === (this.padNow || []).join()) return; this.padNow = now; this.light();
    },
    light() {
      if (this.screen !== 'options' || this.tab !== 'controls') return;
      const on = new Set(), cur = this.current(), held = this.heldCodes || new Set(), pad = this.padNow || [];
      if (cur.indexOf('key:') === 0) on.add(cur.slice(4));
      for (const a of K.actions) {
        if (a.keys.some((c) => held.has(c)) || (a.mouse === 'left button' && a.group !== 'MENUS' && held.has('Mouse0')) || (a.mouse === 'right button' && held.has('Mouse2')) || (a.mouse === 'wheel' && held.has('Wheel'))) on.add(a.id);
        if (a.pad.some((b) => pad.indexOf(b) >= 0) || pad.indexOf(a.id) >= 0) on.add(a.id);
        if (this.overPad && a.tdo && this.overPad.split(' ').indexOf(a.tdo) >= 0) on.add(a.id);
        if (this.overMouse && (this.overMouse === 'mouse:' + a.mouse && a.group !== 'MENUS' || this.overMouse.split(' ').indexOf(a.id) >= 0)) on.add(a.id);
      }
      const parts = new Set(), mice = new Set(this.mouseMoves ? ['move'] : []); for (const id of on) { const a = K.get(id); if (a && a.tdo) parts.add(a.tdo); if (a && a.mouse && a.group !== 'MENUS') mice.add(a.mouse); }
      for (const n of this.el.querySelectorAll('.sf-keyrow')) { const id = n.dataset.act.slice(4); n.classList.toggle('sf-lit', on.has(id)); for (const s of n.querySelectorAll('[data-slot]')) s.classList.toggle('sf-slot', cur === 'key:' + id && !K.get(id).fixed && +s.dataset.slot === (this.slot || 0)); }
      for (const n of this.el.querySelectorAll('[data-touch]')) n.classList.toggle('sf-lit', n.dataset.touch.split(' ').some((id) => on.has(id)));
      for (const n of this.el.querySelectorAll('[data-pad]')) n.classList.toggle('sf-lit', n.dataset.pad.split(' ').some((p) => parts.has(p)));
      for (const n of this.el.querySelectorAll('[data-mouse]')) { const m = n.dataset.mouse; n.classList.toggle('sf-lit', m.indexOf('mouse:') === 0 ? mice.has(m.slice(6)) : m.split(' ').some((id) => on.has(id))); }
    },
    // a click on a part of the pad: to its row. The same for the drawing of the glass
    touchPart(t) { const i = this.items().findIndex((n) => n.dataset.act === 'key:' + t.split(' ')[0]); if (i >= 0) this.setFocus(i); },
    padPart(p, m) {
      const a = K.actions.find((x) => (m ? (m === 'mouse:' + x.mouse && x.group !== 'MENUS') || m.split(' ').indexOf(x.id) >= 0 : x.tdo && p.split(' ').indexOf(x.tdo) >= 0)); if (!a) return;
      const i = this.items().findIndex((n) => n.dataset.act === 'key:' + a.id); if (i >= 0) this.setFocus(i);
    },

    // ------------------------------------------------------------------------------------------------- help
    h_help() {
      const p = helps().find((x) => x.id === this.data.page) || SF.HELP_PAGES[0];
      return this.frame('<div class="sf-head">HELP<i id="sf-helpname">' + esc(p.name) + '</i></div><div class="sf-cols sf-helpcols"><div class="sf-menu-list sf-helplist">' +
        helps().map((x) => this.btn('help:' + x.id, esc(x.name), '', 'sf-small' + (x === p ? ' sf-first sf-cur' : ''))).join('') + this.btn('back', 'BACK', '', 'sf-small sf-backgap') +
        '</div><div class="sf-side sf-scroll sf-helptext" id="sf-helptext">' + p.html() + '</div></div>', 'sf-full sf-helpp', '<b>&uarr;&darr;</b> choose &nbsp; <b>&larr;&rarr;</b> scroll the text &nbsp; <b>ESC</b> back');
    },
    setHelp(id) {
      const p = SF.HELP_PAGES.find((x) => x.id === id), box = document.getElementById('sf-helptext'); if (!p || !box || this.data.page === id) return;
      this.data.page = id; box.innerHTML = p.html(); box.scrollTop = 0; document.getElementById('sf-helpname').textContent = p.name;
      for (const n of this.el.querySelectorAll('.sf-helplist [data-act]')) n.classList.toggle('sf-cur', n.dataset.act === 'help:' + id);
    },
    i_help(a) { if (a.indexOf('help:') === 0) this.setHelp(a.slice(5)); return null; },
    openLink(a) { const l = SF.LINKS.concat(SF.SOCIAL).find((x) => 'link:' + x.url === a); if (l) root.open(l.url, '_blank', 'noopener'); return !!l; },
    n_help(d) { const b = document.getElementById('sf-helptext'); if (b) b.scrollBy({ top: d * b.clientHeight * 0.4, behavior: 'smooth' }); return true; },
    p_help(d) { this.n_help(d * 2); },
  });

  // mouse buttons and the wheel light up on the CONTROLS page too
  root.addEventListener('sf-ready', () => {
    const F = () => SF.app && SF.app.front, press = (c, on) => { const f = F(); if (f && f.screen === 'options' && f.heldCodes) f.held(c, on); };
    document.addEventListener('mousedown', (e) => press('Mouse' + e.button, true)); document.addEventListener('mouseup', (e) => press('Mouse' + e.button, false));
    document.addEventListener('contextmenu', (e) => { const f = F(); if (f && f.screen === 'options') e.preventDefault(); });
    let t = 0; document.addEventListener('wheel', () => { const f = F(); if (!f || f.screen !== 'options' || f.tab !== 'controls') return; press('Wheel', true); root.clearTimeout(t); t = root.setTimeout(() => press('Wheel', false), 250); }, { passive: true });
    // a moving mouse lights only the arrows of the drawing: the rows and the pad would flicker all the time
    let mt = 0; document.addEventListener('mousemove', (e) => { const f = F(); if (!f || f.screen !== 'options' || f.tab !== 'controls' || !(e.movementX || e.movementY)) return; if (!f.mouseMoves) { f.mouseMoves = true; f.light(); } root.clearTimeout(mt); mt = root.setTimeout(() => { f.mouseMoves = false; f.light(); }, 180); }, { passive: true });
    root.addEventListener('blur', () => { const f = F(); if (f && f.heldCodes) { f.heldCodes.clear(); f.light(); } });
  });
})(typeof window !== 'undefined' ? window : globalThis);
