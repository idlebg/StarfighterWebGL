// sf_frontend.js — the game's front end (DOM only; phase 2, T-036): title menu, level and mission list, briefing with
// the map, loading screen, pause menu, debrief. The flow follows the original's (SF_Menu.c: main menu -> level ->
// mission -> briefing -> game -> pause -> debrief); every screen's look and wording is invented. The original's
// briefing texts are not used (rights, T-021): the texts below are our own, written from what each mission file does.
// Progress is kept in this browser (invented, in place of the 3DO's NVRAM).
// View code: no SF.rng, nothing here touches the simulation. sf_main.js gives the hooks and starts the games.
(function (root) {
  'use strict';
  const SF = root.SF;
  // the original's four levels (folders T / E / M / H) and their ranks (Text/English/Menu 045-048)
  const LEVELS = [{ set: 'T', name: 'TRAINING', rank: 'Cadet' }, { set: 'E', name: 'EASY', rank: 'Corporal' },
    { set: 'M', name: 'MEDIUM', rank: 'Captain' }, { set: 'H', name: 'HARD', rank: 'Commander' }];
  // the missions that are crafted and tested in mission mode (this run: the first two, as examples)
  const READY = ['T/1', 'T/2'];
  SF.MISSIONS_READY = READY;
  // our own briefing texts (not the original's)
  const BRIEFS = {
    'T/1': {
      text: 'A quiet first flight over the Academy. No simulated attack: the base guns stay silent.\n' +
        'Get a feel for the fighter, open the tactical map and find the mothership on her patrol route. She cruises ' +
        'high and slow. Come up behind her, line up with the lit bay between the engine pods and fly in: she takes ' +
        'over from there.',
      tips: ['M shows the tactical map: the mothership and her route are marked.', 'Four buildings of the base hide a bonus. Shoot around.',
        'Shooting the mothership is noticed. Keep it up and she stops being a friend.'],
    },
    'T/2': {
      text: 'First strike exercise. Three ground targets stand together on the east side of the Academy.\n' +
        'Find them on the tactical map, fly there and destroy all three. The base defences are live but light, and no ' +
        'fighters are flown against you. The exercise ends when the third target is down.',
      tips: ['Targets are the red marks on the tactical map and on the HUD.', 'Ground guns only fire while you are below 40 cells: climb to rest.',
        'Two more buildings carry a hidden bonus.'],
    },
  };
  const KEY = 'idleStarF.progress';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const mmss = (sec) => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };

  function loadProgress() {
    try { const p = JSON.parse(root.localStorage.getItem(KEY) || '{}'); return { done: p.done || {}, unlockAll: !!p.unlockAll }; } catch (e) { return { done: {}, unlockAll: false }; }
  }
  function saveProgress(p) { try { root.localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* file:// may refuse */ } }

  // ---- what a mission asks for, from its file (shown in the briefing and the list)
  function facts(m) {
    const out = [], targets = m.ground.filter((g) => g[2] === 0).length, hidden = m.ground.filter((g) => g[2] === 12).length;
    if (targets) out.push(['OBJECTIVE', 'Destroy the ' + targets + ' mission target' + (targets > 1 ? 's' : '') + sectors(m)]);
    if (hidden) out.push(['OBJECTIVE', hidden + ' secret target' + (hidden > 1 ? 's' : '') + ' must go too']);
    if (!targets && !hidden && m.dockToFinish) out.push(['OBJECTIVE', 'Fly, then dock with the mothership']);
    if (m.dockToFinish) out.push(['FINISH', 'Dock with the mothership: fly into her bay from behind']);
    else out.push(['FINISH', 'The mission ends when the last target is destroyed']);
    if (m.startingDocked) out.push(['START', 'In the mothership\'s bay. FIRE launches']);
    if (m.missionTimer > 0) out.push(['TIME LIMIT', mmss(m.missionTimer * 32 / 25)]);
    out.push(['DEFENCES', m.difficulty <= 0 ? 'Off' : (m.difficulty < 64 ? 'Light' : m.difficulty < 200 ? 'Medium' : 'Heavy') + (m.defenceTimer > 0 ? ', asleep for ' + Math.round(m.defenceTimer / 25) + ' s' : '')]);
    out.push(['FIGHTERS', m.hangarCapacity > 0 ? 'Hangars launch (not built yet)' : 'None']);
    return out;
  }
  function sectors(m) {
    const set = new Set();
    for (const g of m.ground) if (g[2] === 0 && SF.UI && SF.UI.sectorOf) set.add(SF.UI.sectorOf(g[0], g[1]));
    return set.size ? ' (sector ' + Array.from(set).join(', ') + ')' : '';
  }

  // ---- the briefing map: the height map shaded from the north-west, north up, with the mission's marks
  const PAL = {
    EARTH: [[52, 92, 58], [150, 140, 96], [216, 214, 206], [30, 62, 110]], EARTH2: [[58, 96, 62], [156, 146, 100], [220, 216, 206], [26, 66, 118]],
    ICE: [[150, 172, 190], [206, 218, 228], [246, 250, 255], [40, 84, 130]], CHEMICAL: [[112, 96, 52], [160, 132, 70], [214, 196, 140], [70, 110, 40]],
    WARRIOR: [[120, 62, 40], [168, 104, 62], [222, 180, 140], [60, 40, 46]], DEATH: [[60, 62, 74], [104, 106, 122], [190, 192, 206], [22, 22, 34]],
  };
  function drawMap(canvas, world, m) {
    const N = 256, S = canvas.width / N, ctx = canvas.getContext('2d'), H = world.height;
    const pal = PAL[world.graphics] || PAL.EARTH, off = document.createElement('canvas'); off.width = off.height = N;
    const octx = off.getContext('2d'), img = octx.createImageData(N, N), D = img.data, h = (x, y) => H[((y & 255) << 8) | (x & 255)];
    const mix = (a, b, t) => a + (b - a) * t;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const v = h(x, y), i = ((N - 1 - y) * N + x) * 4;
      let r, g, b;
      if (v < 17) { const k = Math.max(0.55, v / 17); r = pal[3][0] * k; g = pal[3][1] * k; b = pal[3][2] * k; }
      else {
        const t = Math.min(1, (v - 17) / 190), a = t < 0.5 ? pal[0] : pal[1], c = t < 0.5 ? pal[1] : pal[2], u = t < 0.5 ? t * 2 : t * 2 - 1;
        const sh = Math.max(0.55, Math.min(1.5, 1 + (h(x - 1, y + 1) - h(x + 1, y - 1)) * 0.035));
        r = mix(a[0], c[0], u) * sh; g = mix(a[1], c[1], u) * sh; b = mix(a[2], c[2], u) * sh;
      }
      D[i] = r; D[i + 1] = g; D[i + 2] = b; D[i + 3] = 255;
    }
    octx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
    const X = (x) => x * S, Y = (y) => (N - y) * S;
    // sector grid (the HUD's 8 x 8 sectors)
    ctx.strokeStyle = 'rgba(160, 220, 255, 0.16)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let k = 1; k < 8; k++) { ctx.moveTo(X(k * 32), 0); ctx.lineTo(X(k * 32), canvas.height); ctx.moveTo(0, Y(k * 32)); ctx.lineTo(canvas.width, Y(k * 32)); }
    ctx.stroke();
    ctx.font = 'bold ' + Math.round(5.5 * S) + 'px Consolas, monospace'; ctx.fillStyle = 'rgba(200, 235, 255, 0.55)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let k = 0; k < 8; k++) { ctx.fillText(String(k + 1), X(k * 32 + 16), canvas.height - 5 * S); ctx.fillText('ABCDEFGH'[k], 5 * S, Y(k * 32 + 16)); }
    // buildings
    ctx.fillStyle = 'rgba(255, 214, 110, 0.75)';
    for (let g = 0; g < 16384; g++) { const t = world.poly[g]; if (t > 0 && t < 60) ctx.fillRect(X((g & 127) * 2) - S * 0.6, Y((g >> 7) * 2) - S * 0.6, S * 1.2, S * 1.2); }
    // the mothership's route (flight path of the first friendly big ship), dashed; segments across the edge are cut
    const ms = (m.ships || []).find((s) => s.type === 33 && s.mode === 1), path = ms && m.paths[ms.init];
    if (path) {
      ctx.strokeStyle = 'rgba(110, 230, 255, 0.9)'; ctx.lineWidth = 1.2 * S; ctx.setLineDash([3 * S, 3 * S]); ctx.beginPath();
      const pts = [[ms.start[0], ms.start[1]]].concat(path.map((p) => [p[0], p[1]]), [[path[0][0], path[0][1]]]);
      for (let k = 1; k < pts.length; k++) { const a = pts[k - 1], b = pts[k]; if (Math.abs(a[0] - b[0]) > 128 || Math.abs(a[1] - b[1]) > 128) continue; ctx.moveTo(X(a[0]), Y(a[1])); ctx.lineTo(X(b[0]), Y(b[1])); }
      ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#8ff0ff'; ctx.strokeStyle = '#06222c'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X(ms.start[0]), Y(ms.start[1]) - 5 * S); ctx.lineTo(X(ms.start[0]) + 4 * S, Y(ms.start[1])); ctx.lineTo(X(ms.start[0]), Y(ms.start[1]) + 5 * S); ctx.lineTo(X(ms.start[0]) - 4 * S, Y(ms.start[1])); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // targets
    ctx.strokeStyle = '#ff4d4d'; ctx.lineWidth = 1.3 * S;
    for (const g of m.ground) {
      if (g[2] !== 0) continue;
      ctx.beginPath(); ctx.arc(X(g[0]), Y(g[1]), 3.2 * S, 0, 6.2832); ctx.moveTo(X(g[0]) - 5.5 * S, Y(g[1])); ctx.lineTo(X(g[0]) + 5.5 * S, Y(g[1])); ctx.moveTo(X(g[0]), Y(g[1]) - 5.5 * S); ctx.lineTo(X(g[0]), Y(g[1]) + 5.5 * S); ctx.stroke();
    }
    // the start: an arrow along the start heading (heading 0 flies to -y; 1/8 turns)
    const st = m.start, a = st[3] / 8 * 6.2832;
    ctx.save(); ctx.translate(X(st[0]), Y(st[1])); ctx.rotate(-a); ctx.fillStyle = '#58ff8f'; ctx.strokeStyle = '#082414'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, 6 * S); ctx.lineTo(4 * S, -4 * S); ctx.lineTo(0, -1.5 * S); ctx.lineTo(-4 * S, -4 * S); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }

  class FrontEnd {
    // hooks: { startFree(), startMission(id, carry), resume(), restart(), quit(), options() -> { god, armour, size, invert,
    //   quality, muted }, setOption(name, value), setQuality(id), toggleMute(), world(name) -> Promise<SF.World> }
    constructor(hooks) {
      this.h = hooks; this.screen = null; this.data = {}; this.level = 0; this.focus = 0; this.back = null;
      this.progress = loadProgress();
      this.el = document.createElement('div'); this.el.id = 'sf-front';
      document.body.appendChild(this.el);
      root.addEventListener('keydown', (e) => this.onKey(e), true);       // capture: the game never sees a menu key
      this.el.addEventListener('click', (e) => { const t = e.target.closest && e.target.closest('[data-act]'); if (t && !t.classList.contains('sf-dis')) { const i = this.items().indexOf(t); if (i >= 0) this.setFocus(i, true); this.act(t.dataset.act); } });
      this.el.addEventListener('mousemove', (e) => {
        const t = e.target.closest && e.target.closest('[data-act]'); if (!t) return;
        const i = this.items().indexOf(t);
        if (i >= 0 && i !== this.focus) this.setFocus(i, true);
        else if (i < 0 && this.screen === 'missions') this.preview(t.dataset.act);       // a mission that cannot be flown yet
      });
      this._pad = { t: 0, held: '' };
    }
    get isOpen() { return !!this.screen; }
    // the screens that stop the game's own keys (the loading screen passes nothing either)
    show(name, data) {
      this.screen = name; this.data = data || {};
      this.el.className = 'sf-on sf-s-' + name;
      this.el.innerHTML = this['h_' + name]();
      document.body.classList.add('sf-menu');
      this.setFocus(Math.max(0, this.items().findIndex((n) => n.classList.contains('sf-first'))));
      if (this['a_' + name]) this['a_' + name]();
      if (!this._raf) this._raf = root.requestAnimationFrame(() => this.padLoop());
    }
    hide() { this.screen = null; this.el.className = ''; this.el.innerHTML = ''; document.body.classList.remove('sf-menu'); }
    // what the keys and the pad step through (the level tabs are on left / right)
    items() { return Array.prototype.slice.call(this.el.querySelectorAll('[data-act]:not(.sf-dis):not(.sf-tab2)')); }
    setFocus(i, quiet) {
      const it = this.items(); if (!it.length) return;
      this.focus = (i + it.length) % it.length;
      it.forEach((n, k) => n.classList.toggle('sf-focus', k === this.focus));
      if (!quiet && it[this.focus].scrollIntoView) it[this.focus].scrollIntoView({ block: 'nearest' });
      if (this.screen === 'missions') this.preview(it[this.focus].dataset.act);
    }
    nav(d) { this.setFocus(this.focus + d); }
    side(d) {
      if (this.screen === 'missions') { this.level = (this.level + d + LEVELS.length) % LEVELS.length; this.show('missions'); return; }
      const it = this.items()[this.focus], a = it && it.dataset.act;
      if (a && a.indexOf('opt:') === 0) this.act(a, d);
    }
    onKey(e) {
      if (!this.screen) return;
      e.stopImmediatePropagation();
      if (this.screen === 'loading') { e.preventDefault(); return; }
      switch (e.code) {
        case 'ArrowUp': case 'KeyW': this.nav(-1); break;
        case 'ArrowDown': case 'KeyS': this.nav(1); break;
        case 'ArrowLeft': case 'KeyA': this.side(-1); break;
        case 'ArrowRight': case 'KeyD': this.side(1); break;
        case 'Enter': case 'NumpadEnter': case 'Space': if (!e.repeat) { const it = this.items()[this.focus]; if (it) this.act(it.dataset.act); } break;
        case 'Escape': case 'Backspace': if (!e.repeat) this.goBack(); break;
        default: return;                                 // F5, F11, F12 ... stay the browser's
      }
      e.preventDefault();
    }
    // gamepad in the menus: d-pad / left stick, A accepts, B goes back
    padLoop() {
      this._raf = 0;
      if (!this.screen) return;
      this._raf = root.requestAnimationFrame(() => this.padLoop());
      const nav = root.navigator, list = nav && nav.getGamepads ? nav.getGamepads() : null; if (!list) return;
      let g = null; for (const q of list) if (q && q.connected && q.mapping === 'standard') { g = q; break; } if (!g) return;
      const b = (i) => !!(g.buttons[i] && g.buttons[i].pressed), ax = (i) => g.axes[i] || 0;
      const k = b(12) || ax(1) < -0.6 ? 'up' : b(13) || ax(1) > 0.6 ? 'down' : b(14) || ax(0) < -0.6 ? 'left' : b(15) || ax(0) > 0.6 ? 'right' : b(0) ? 'ok' : b(1) ? 'back' : '';
      const now = performance.now(), P = this._pad;
      if (k === P.held && (k === 'ok' || k === 'back' || now < P.t)) return;
      P.t = now + (k === P.held ? 130 : 380); P.held = k;
      if (k === 'up') this.nav(-1); else if (k === 'down') this.nav(1); else if (k === 'left') this.side(-1); else if (k === 'right') this.side(1);
      else if (k === 'ok') { const it = this.items()[this.focus]; if (it) this.act(it.dataset.act); } else if (k === 'back') this.goBack();
    }
    goBack() {
      switch (this.screen) {
        case 'title': break;
        case 'missions': this.show('title'); break;
        case 'brief': this.show('missions'); break;
        case 'options': case 'help': this.show(this.back || 'title', this.backData); break;
        case 'pause': this.act('resume'); break;
        case 'debrief': this.act('menu'); break;
      }
    }
    missions(level) { const D = root.SF_MISSIONS, set = LEVELS[level].set; return D ? D.missions.filter((m) => m.set === set) : []; }
    // open = may be flown: crafted, and the first of its level or the one after a finished mission
    state(m, list, k) {
      const done = this.progress.done[m.id];
      if (READY.indexOf(m.id) < 0) return { key: 'none', label: 'NOT BUILT YET' };
      if (done) return { key: 'done', label: 'DONE  ' + done.score.toLocaleString('en-US') };
      if (k === 0 || this.progress.unlockAll || this.progress.done[list[k - 1].id]) return { key: 'open', label: 'READY' };
      return { key: 'lock', label: 'LOCKED' };
    }
    act(a, d) {
      const h = this.h;
      if (a.indexOf('level:') === 0) { this.level = +a.slice(6); this.show('missions'); return; }
      if (a.indexOf('mission:') === 0) { this.show('brief', { id: a.slice(8) }); return; }
      if (a.indexOf('opt:') === 0) { this.option(a.slice(4), d); return; }
      switch (a) {
        case 'missions': this.show('missions'); break;
        case 'free': h.startFree(); break;
        case 'options': this.back = this.screen; this.backData = this.data; this.show('options'); break;
        case 'help': this.back = this.screen; this.backData = this.data; this.show('help'); break;
        case 'back': this.goBack(); break;
        case 'launch': h.startMission(this.data.id, false); break;
        case 'next': h.startMission(this.data.next, true); break;
        case 'retry': h.startMission(this.data.id, false); break;
        case 'resume': this.hide(); h.resume(); break;
        case 'restart': h.restart(); break;
        case 'menu': case 'quit': h.quit(); this.show('title'); break;
      }
    }
    option(name, d) {
      const h = this.h, o = h.options(), cyc = (list, v) => list[(list.indexOf(v) + (d < 0 ? list.length - 1 : 1)) % list.length];
      switch (name) {
        case 'quality': h.setQuality(cyc(['low', 'high', 'ultra'], o.quality)); break;
        case 'grade': h.setOption('grade', cyc(['classic', 'natural', 'cinematic'], o.grade || 'classic')); break;
        case 'god': h.setOption('god', !o.god); break;
        case 'armour': h.setOption('armour', cyc(['original', 'weak', 'veryweak'], o.armour)); break;
        case 'size': h.setOption('size', o.size === 'small' ? 'original' : 'small'); break;
        case 'invert': h.setOption('invert', !o.invert); break;
        case 'sens': h.setOption('sens', d < 0 ? -0.1 : 0.1); break;
        case 'sound': h.toggleMute(); break;
        case 'unlock': this.progress.unlockAll = !this.progress.unlockAll; saveProgress(this.progress); break;
        case 'wipe': this.progress = { done: {}, unlockAll: false }; saveProgress(this.progress); break;
      }
      const f = this.focus; this.el.innerHTML = this['h_' + this.screen](); this.setFocus(f, true);
      if (this['a_' + this.screen]) this['a_' + this.screen]();
    }
    // a finished mission: remember it (the best score stays)
    record(id, score, ticks) {
      const old = this.progress.done[id];
      if (!old || score > old.score) this.progress.done[id] = { score, ticks };
      saveProgress(this.progress);
    }
    // the mission after `id` in its level, when it is crafted
    nextOf(id) {
      const D = root.SF_MISSIONS, m = D && D.missions.find((x) => x.id === id); if (!m) return null;
      const list = D.missions.filter((x) => x.set === m.set), k = list.indexOf(m), n = list[k + 1];
      return n && READY.indexOf(n.id) >= 0 ? n.id : null;
    }

    // ------------------------------------------------------------------------------------------------- screens
    frame(inner, cls) { return '<div class="sf-shade"></div><div class="sf-page ' + (cls || '') + '">' + inner + '</div>' +
      '<div class="sf-keys"><b>&uarr;&darr;</b> choose &nbsp; <b>ENTER</b> select &nbsp; <b>ESC</b> back &nbsp;&middot;&nbsp; mouse and gamepad work too</div>'; }
    btn(act, label, note, cls) { return '<div class="sf-btn ' + (cls || '') + '" data-act="' + act + '"><span>' + label + '</span>' + (note ? '<i>' + note + '</i>' : '') + '</div>'; }
    h_title() {
      const n = Object.keys(this.progress.done).length;
      return this.frame(
        '<div class="sf-logo"><div class="sf-logo-top">STAR<b>FIGHTER</b></div><div class="sf-logo-sub">WEBGL &nbsp;&middot;&nbsp; a remake study of Star Fighter (3DO, 1995)</div></div>' +
        '<div class="sf-menu-list">' +
        this.btn('missions', 'MISSIONS', n ? n + ' completed' : 'start with the Academy', 'sf-first') +
        this.btn('free', 'FREE ROAM', 'any of the 38 maps, no objectives') +
        this.btn('options', 'OPTIONS', 'graphics, controls, difficulty') +
        this.btn('help', 'HOW TO FLY', 'controls') +
        '</div>', 'sf-title');
    }
    h_missions() {
      const list = this.missions(this.level);
      let tabs = '<div class="sf-tabs2">';
      LEVELS.forEach((L, k) => { tabs += '<div class="sf-tab2' + (k === this.level ? ' sf-on' : '') + '" data-act="level:' + k + '"><b>' + L.name + '</b><i>' + L.rank + '</i></div>'; });
      tabs += '</div>';
      let rows = '';
      list.forEach((m, k) => {
        const st = this.state(m, list, k), ok = st.key === 'open' || st.key === 'done';
        rows += '<div class="sf-row sf-st-' + st.key + (ok ? '' : ' sf-dis') + (ok && !rows.includes('sf-first') && st.key === 'open' ? ' sf-first' : '') + '" data-act="mission:' + m.id + '">' +
          '<span class="sf-n">' + String(m.number).padStart(2, '0') + '</span><span class="sf-t">' + esc(m.title) + '</span>' +
          '<span class="sf-p">' + esc(m.planet) + '</span><span class="sf-s">' + st.label + '</span></div>';
      });
      return this.frame('<div class="sf-head">SELECT MISSION<i>&larr; &rarr; change level</i></div>' + tabs +
        '<div class="sf-cols"><div class="sf-list">' + rows + '</div><div class="sf-side" id="sf-prev"></div></div>' +
        '<div class="sf-foot">' + this.btn('back', 'BACK', '', 'sf-small') + '</div>', 'sf-missions');
    }
    // the right-hand card of the mission list
    preview(act) {
      const box = document.getElementById('sf-prev'); if (!box) return;
      const id = act && act.indexOf('mission:') === 0 ? act.slice(8) : null, m = id && SF.missionById(id);
      if (!m) { box.innerHTML = ''; return; }
      const needs = SF.missionNeeds(m);
      box.innerHTML = '<div class="sf-side-t">' + esc(m.title) + '</div><div class="sf-side-m">' + m.levelName.toUpperCase() + ' ' + m.number + ' &middot; ' + esc(m.planet).toUpperCase() + ' &middot; ' + esc(m.location).toUpperCase() + '</div>' +
        '<table class="sf-facts">' + facts(m).map((f) => '<tr><td>' + f[0] + '</td><td>' + esc(f[1]) + '</td></tr>').join('') + '</table>' +
        (needs.length ? '<div class="sf-side-n">Needs: ' + needs.join(', ') + ' (later runs)</div>' : '');
    }
    h_brief() {
      const m = SF.missionById(this.data.id), B = BRIEFS[m.id] || { text: 'No briefing written yet for this mission.', tips: [] }, o = this.h.options();
      const ARM = { original: 'ORIGINAL', weak: 'WEAK (1/3)', veryweak: 'VERY WEAK (1/6)' };
      return this.frame('<div class="sf-head">BRIEFING<i>' + m.levelName.toUpperCase() + ' &middot; MISSION ' + m.number + '</i></div>' +
        '<div class="sf-cols sf-brief"><div class="sf-mapbox"><canvas id="sf-map" width="512" height="512"></canvas>' +
        '<div class="sf-legend"><span class="sf-k-start">start</span><span class="sf-k-tgt">target</span><span class="sf-k-ms">mothership and route</span><span class="sf-k-obj">buildings</span></div></div>' +
        '<div class="sf-btext"><div class="sf-side-t">' + esc(m.title) + '</div><div class="sf-side-m">' + esc(m.planet).toUpperCase() + ' &middot; ' + esc(m.location).toUpperCase() + '</div>' +
        B.text.split('\n').map((p) => '<p>' + esc(p) + '</p>').join('') +
        '<table class="sf-facts">' + facts(m).map((f) => '<tr><td>' + f[0] + '</td><td>' + esc(f[1]) + '</td></tr>').join('') + '</table>' +
        (B.tips.length ? '<ul class="sf-tips">' + B.tips.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') +
        '<div class="sf-opts">' + this.btn('opt:god', 'GOD MODE', o.god ? 'ON' : 'OFF', 'sf-small sf-opt') + this.btn('opt:armour', 'ARMOUR OF OBJECTS', ARM[o.armour], 'sf-small sf-opt') + '</div>' +
        '</div></div><div class="sf-foot">' + this.btn('launch', 'LAUNCH', '', 'sf-go sf-first') + this.btn('back', 'BACK', '', 'sf-small') + '</div>', 'sf-briefing');
    }
    a_brief() {
      const m = SF.missionById(this.data.id), id = this.data.id;
      this.h.world(m.map).then((w) => { const c = document.getElementById('sf-map'); if (c && this.screen === 'brief' && this.data.id === id) drawMap(c, w, m); }).catch(() => {});
    }
    h_options() {
      const o = this.h.options(), ARM = { original: 'ORIGINAL', weak: 'WEAK (1/3)', veryweak: 'VERY WEAK (1/6)' };
      return this.frame('<div class="sf-head">OPTIONS<i>&larr; &rarr; or ENTER change</i></div><div class="sf-menu-list sf-optlist">' +
        this.btn('opt:quality', 'GRAPHICS', o.quality.toUpperCase(), 'sf-opt sf-first') +
        this.btn('opt:grade', 'COLOUR GRADE', (o.grade || 'classic').toUpperCase(), 'sf-opt') +
        this.btn('opt:god', 'GOD MODE', o.god ? 'ON' : 'OFF', 'sf-opt') +
        this.btn('opt:armour', 'ARMOUR OF OBJECTS', ARM[o.armour], 'sf-opt') +
        this.btn('opt:size', 'SHIP SIZE', o.size === 'small' ? 'SMALL' : 'ORIGINAL', 'sf-opt') +
        this.btn('opt:sens', 'MOUSE SPEED', o.sens.toFixed(1), 'sf-opt') +
        this.btn('opt:invert', 'PITCH', o.invert ? 'INVERTED' : 'NORMAL', 'sf-opt') +
        this.btn('opt:sound', 'SOUND', o.muted ? 'OFF' : 'ON', 'sf-opt') +
        this.btn('opt:unlock', 'UNLOCK ALL BUILT MISSIONS', this.progress.unlockAll ? 'ON' : 'OFF', 'sf-opt') +
        this.btn('opt:wipe', 'CLEAR MISSION PROGRESS', Object.keys(this.progress.done).length + ' done', 'sf-opt') +
        this.btn('back', 'BACK', '', 'sf-small') + '</div>' +
        '<div class="sf-note">God mode and weak armour are this page\'s defaults; ORIGINAL armour and god mode OFF give the 3DO game\'s balance.</div>', 'sf-options');
    }
    h_help() {
      const K = [['MOUSE', 'click the picture to take the stick &middot; left fires &middot; right looks around &middot; wheel next weapon'],
        ['KEYS', 'W/S or &uarr;/&darr; pitch &middot; A/D or &larr;/&rarr; bank &middot; Q/E rudder &middot; Shift thrust &middot; Ctrl brake'],
        ['WEAPONS', 'Space fires the selected weapon &middot; F laser &middot; Tab next weapon &middot; B ECM'],
        ['VIEW', 'C chase / cockpit &middot; M tactical map &middot; K minimap &middot; H all controls and options'],
        ['DOCKING', 'come up behind the mothership, fly into the lit bay between the engine pods &middot; docked: FIRE launches'],
        ['GAME', 'Esc pause menu &middot; R recipe book (crystals) &middot; O graphics &middot; V sound']];
      return this.frame('<div class="sf-head">HOW TO FLY</div><table class="sf-facts sf-help">' + K.map((k) => '<tr><td>' + k[0] + '</td><td>' + k[1] + '</td></tr>').join('') + '</table>' +
        '<div class="sf-foot">' + this.btn('back', 'BACK', '', 'sf-small sf-first') + '</div>', 'sf-helpp');
    }
    h_loading() {
      const d = this.data;
      return '<div class="sf-shade sf-solid"></div><div class="sf-page sf-loading"><div class="sf-load-k">' + esc(d.kicker || '') + '</div><div class="sf-load-t">' + esc(d.title || '') + '</div>' +
        '<div class="sf-load-s">' + esc(d.sub || '') + '</div><div class="sf-bar"><div class="sf-bar-f" id="sf-bar-f"></div></div><div class="sf-load-l" id="sf-load-l">&nbsp;</div>' +
        '<div class="sf-load-tip">' + esc(d.tip || '') + '</div></div>';
    }
    // real progress: sf_main.js reports every stage of the map change (f 0..1, label)
    setProgress(f, label) {
      const b = document.getElementById('sf-bar-f'), l = document.getElementById('sf-load-l');
      if (b) b.style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + '%';
      if (l) l.textContent = label || '';
    }
    h_pause() {
      const d = this.data;
      return this.frame('<div class="sf-head">PAUSED<i>' + esc(d.title || '') + '</i></div>' + (d.objective ? '<div class="sf-pobj">' + esc(d.objective) + '</div>' : '') +
        '<div class="sf-menu-list">' + this.btn('resume', 'RESUME', '', 'sf-first') + (d.mission ? this.btn('restart', 'RESTART MISSION') : '') +
        this.btn('options', 'OPTIONS') + this.btn('help', 'HOW TO FLY') + this.btn('quit', 'QUIT TO MENU') + '</div>', 'sf-pause');
    }
    h_debrief() {
      const d = this.data, rows = [['SCORE', d.score.toLocaleString('en-US')], ['THIS MISSION', '+' + d.gained.toLocaleString('en-US')], ['TIME', mmss(d.ticks / 25)],
        ['HITS TAKEN', d.hits], ['OBJECTS DESTROYED', d.ground], ['ENEMY CRAFT DESTROYED', d.air], ['LIVES LEFT', d.lives]];
      return this.frame('<div class="sf-result ' + (d.won ? 'sf-won' : 'sf-lost') + '">' + (d.won ? 'MISSION COMPLETED' : 'MISSION FAILED') + '</div>' +
        '<div class="sf-side-m sf-c">' + esc(d.title) + (d.why ? ' &middot; ' + esc(d.why) : '') + '</div>' +
        '<table class="sf-facts sf-stats">' + rows.map((r) => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('') + '</table>' +
        '<div class="sf-menu-list sf-rowbtns">' + (d.won && d.next ? this.btn('next', 'NEXT MISSION', esc(d.nextTitle || ''), 'sf-go sf-first') : '') +
        this.btn('retry', d.won ? 'FLY IT AGAIN' : 'TRY AGAIN', '', d.won && d.next ? '' : 'sf-first') + this.btn('menu', 'MENU') + '</div>', 'sf-debrief');
    }
  }
  SF.FrontEnd = FrontEnd;
  SF.frontFacts = facts;
})(window);
