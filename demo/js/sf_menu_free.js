// sf_menu_free.js — FREE ROAM: the page that picks a world (invented; block G). Every map of the disc by world, the four of space too, with its
// picture, what stands there and which missions fly there; the hour of the day (SF.lookAtHour, sf_sky.js); whether somebody attacks.
//   SF.free.pick { map, hour, weather }     the last choice, kept in the browser (idleStarF.free)      SF.free.light(app)  hour and weather on the world that is loaded
// Methods added to SF.FrontEnd.prototype have new names (C66). Looks and menus only: nothing here writes the simulation.
(function (root) {
  'use strict';
  const SF = root.SF, esc = SF.esc, F = SF.FrontEnd, KEY = 'idleStarF.free', starts = (re) => (m) => re.test(m.name), of = (g) => (m) => m.graphics === g;
  const WORLDS = [
    ['academy', 'ACADEMY', starts(/^ACADEMY/), 'Green hills round the flight school. The best place to learn a ship.'],
    ['earth', 'EARTH', starts(/^(EARTH|SEA)/), 'Mountains, lakes and islands, towns, factories and bridges.'],
    ['ice', 'ICE', of('ICE'), 'Snow, frozen lakes and mines under a pale sun.'],
    ['warrior', 'WARRIOR', of('WARRIOR'), 'The red home world of the enemy: rock, dust and lava.'],
    ['chem', 'CHEMICAL', of('CHEMICAL'), 'Yellow haze over pipes, tanks and acid.'],
    ['death', 'DARKWORLD', of('DEATH'), 'A world built of metal. No air, no weather, no mercy.'],
    ['plastic', 'TRAINING FIELD', of('PLASTIC'), 'Everything here is made to be shot at.'],
    ['space', 'SPACE', of('SPACE'), 'No ground, no weight, no up and down. Rocks everywhere.'],
  ];
  const HOURS = SF.HOURS, WEATHERS = ['clear', 'clouds', 'haze', 'shower', 'rain', 'storm'];      // SF.weathersOf (sf_weather.js); null: the world's own

  const maps = (w) => { const q = WORLDS.find((x) => x[0] === w); return SF.allMaps().filter(q[2]).sort((a, b) => (SF.mapTitle(a.name) < SF.mapTitle(b.name) ? -1 : 1)); };
  const worldOf = (name) => { const m = SF.allMaps().find((x) => x.name === name), w = m && WORLDS.find((x) => x[2](m)); return w ? w[0] : 'academy'; };
  const missionsOn = (name) => ((root.SF_MISSIONS && root.SF_MISSIONS.byMap[name]) || []).map((id) => SF.missionById(id)).filter((m) => m && !/^D/.test(m.id));

  // anything in, a choice that can be flown out
  SF.cleanFree = (v) => { const o = v && typeof v === 'object' ? v : {}; return { map: SF.allMaps().some((m) => m.name === o.map) ? o.map : 'ACADEMY1_BLNKBLNK', hour: SF.cleanHour(o.hour), weather: WEATHERS.includes(o.weather) ? o.weather : null }; };
  const free = SF.free = {
    HOURS, WORLDS, _pick: null,
    get pick() { if (!this._pick) { let v = null; try { v = JSON.parse(root.localStorage.getItem(KEY) || 'null'); } catch (e) { v = null; } this._pick = SF.cleanFree(v); } return this._pick; },
    set(x) { this._pick = SF.cleanFree(Object.assign({}, this.pick, x)); try { root.localStorage.setItem(KEY, JSON.stringify(this._pick)); } catch (e) { /* file:// may refuse */ } },
    light(app) { const s = app.session || app.backdrop, g = SF.gfx, hour = !s ? null : s.kind === 'free' ? s.hour : s.kind === 'battle' && s.cfg ? s.cfg.hour : null, w = s && s.kind === 'free' && SF.lookInWeather ? s.weather : null; if ((hour == null && !w) || app.world.space || !SF.lookAtHour) return;
      let L = hour == null ? g.look : SF.lookAtHour(g.look, hour, 1); if (w) L = SF.lookInWeather(L, w); g.setLook(L); g.cut = true;
    },
    // the weathers a map can have, and the word for one of them
    skies(name) { const m = SF.allMaps().find((x) => x.name === name), L = m && SF.lookFor && SF.weathersOf ? SF.lookFor(m.graphics, SF.skyFor ? SF.skyFor(name) : null) : null; return { look: L, ids: L ? SF.weathersOf(L) : [] }; },
    word(name, id) { return id ? SF.weatherName(this.skies(name).look, id) : 'OF ITS OWN'; },
    // what a map holds, from its file: a line of facts
    facts(w) {
      if (w.space) { let n = 0; for (let g = 0; g < 16384; g++) if (w.poly[g] > 0) n++; return (n ? n + ' guns and missile sites' : 'no guns') + ' \u00b7 about 2,000 rocks'; }
      let water = 0, top = 0, n = 0; for (let i = 0; i < 65536; i++) { const v = w.height[i]; if (v < 17) water++; else if (v > top) top = v; }
      for (let g = 0; g < 16384; g++) { const t = w.poly[g]; if (t > 0 && t < 60) n++; }
      const p = Math.round(water / 655.36); return n + ' things that can break \u00b7 highest hill ' + Math.round((top - 17) / 8) + ' cells' + (p ? ' \u00b7 water ' + p + ' %' : '');
    },
  };
  // space on the briefing's kind of map: a dark plate with stars, guns as marks (sf_frontend.js draws the maps that have a ground)
  function plate(canvas, w) {
    const c = canvas.getContext('2d'), N = canvas.width, S = N / 256, r = c.createRadialGradient(N * 0.62, N * 0.34, 0, N * 0.62, N * 0.34, N * 0.75); let q = 7; const R = () => (q = (q * 16807) % 2147483647) / 2147483647;
    r.addColorStop(0, '#1b2c4a'); r.addColorStop(0.5, '#0c1526'); r.addColorStop(1, '#05080f'); c.fillStyle = r; c.fillRect(0, 0, N, N);
    for (let i = 0; i < 420; i++) { const s = R(); c.fillStyle = 'rgba(' + (s > 0.8 ? '255, 226, 190' : '200, 222, 255') + ', ' + (0.12 + 0.6 * s * s * s).toFixed(2) + ')'; const z = S * (0.4 + s * s); c.fillRect(R() * N, R() * N, z, z); }
    for (let i = 0; i < 150; i++) { const x = R() * N, y = R() * N, z = S * (0.8 + 1.5 * R()); c.fillStyle = 'rgba(150, 158, 172, 0.35)'; c.beginPath(); c.arc(x, y, z, 0, 7); c.fill(); }
    c.fillStyle = '#ff8a5c'; for (let g = 0; g < 16384; g++) if (w.poly[g] > 0) c.fillRect(((g & 127) * 2) * S - S, (256 - (g >> 7) * 2) * S - S, S * 2, S * 2);
  }

  Object.assign(F.prototype, {
    h_free() {
      const d = this.data, P = free.pick; if (!d.world) d.world = worldOf(P.map); const list = maps(d.world), W = WORLDS.find((x) => x[0] === d.world), o = this.h.options(), hour = HOURS.find((h) => h[0] === P.hour), space = d.world === 'space';
      const tabs = '<div class="sf-tabs2 sf-worlds">' + WORLDS.map((w) => '<div class="sf-tab2 sf-w-' + w[0] + (w[0] === d.world ? ' sf-on' : '') + '" role="button" data-act="f:world:' + w[0] + '"><b>' + w[1] + '</b><i>' + maps(w[0]).length + '</i></div>').join('') + '</div>';
      const rows = '<div class="sf-freelist' + (list.length > 6 ? ' sf-two' : '') + '">' + list.map((m) => { const M = missionsOn(m.name), n = M.length; return '<div class="sf-row sf-freerow' + (m.name === P.map ? ' sf-first sf-here' : '') + '" role="button" data-act="f:map:' + m.name + '"><span class="sf-t">' + esc(SF.mapTitle(m.name)) + '</span><span class="sf-p">' + (n === 1 ? esc(M[0].title) : n ? n + ' missions' : '') + '</span></div>'; }).join('') + '</div>';
      return this.frame('<div class="sf-head">FREE ROAM<i>' + esc(W[3]) + '</i></div>' + tabs + '<div class="sf-cols"><div class="sf-list sf-scroll">' + rows + '<div class="sf-freeset">' +
        (space ? '' : this.row('f:hour', 'HOUR OF THE DAY', hour[1]) + (free.skies(P.map).ids.length ? this.row('f:weather', 'WEATHER', free.word(P.map, P.weather)) : '')) + this.row('opt:fighters', 'ENEMY FIGHTERS', SF.optionLabel('fighters', o.fighters)) + this.row('opt:god', 'GOD MODE', SF.optionLabel('god', o.god)) + '</div></div>' +
        '<div class="sf-side sf-infobox"><canvas id="sf-map" class="sf-bmap" width="512" height="512"></canvas><div id="sf-info"></div></div></div>' +
        '<div class="sf-foot">' + this.btn('f:go', 'FLY', '', 'sf-go') + this.btn('f:any', 'SURPRISE ME', '', 'sf-small') + this.btn('back', 'BACK', '', 'sf-small') + '</div>',
      'sf-full sf-freep', '<b>&larr;&rarr;</b> world &nbsp; <b>&uarr;&darr;</b> map &nbsp; <b>ENTER</b> fly there &nbsp; <b>ESC</b> back');
    },
    // the picture and the words of the map under the hand; loaded when the choice has rested for a moment
    a_free() { this.freeInfo(free.pick.map); },
    i_free(a) { this.freeInfo(a && a.indexOf('f:map:') === 0 ? a.slice(6) : free.pick.map); return null; },
    freeInfo(name) {
      const box = document.getElementById('sf-info'), M = missionsOn(name); if (!box) return;
      const words = (w) => { if (this.screen !== 'free' || this.freeAt !== name) return; const c = document.getElementById('sf-map'), b = document.getElementById('sf-info'); if (!c || !b) return; if (w.space) plate(c, w); else F.drawMap(c, w, null); const p = b.querySelector('.sf-ff'); if (p) p.textContent = free.facts(w); };
      this.freeAt = name; box.innerHTML = '<div class="sf-side-t">' + esc(SF.mapTitle(name)) + '</div><p class="sf-ff"></p>' + (M.length ? '<p class="sf-fm">' + M.slice(0, 6).map((m) => '<b>' + m.id + '</b> ' + esc(m.title)).join('<br>') + (M.length > 6 ? '<br>and ' + (M.length - 6) + ' more' : '') + '</p>' : '<p class="sf-fm">No mission flies here.</p>') +
        (!/^(BLANK|SPACE)_/.test(name) && SF.MAPS_WITHOUT_HANGARS[name] ? '<p>There is no hangar, so nobody takes off to attack you.</p>' : '');
      if (this.mapWorld && this.mapWorld.name === name) { words(this.mapWorld); return; }
      root.clearTimeout(this.mapT); this.mapT = root.setTimeout(() => this.h.world(name).then((w) => { this.mapWorld = w; words(w); }).catch(() => {}), 120);
    },
    n_free(d, a) {
      if (a === 'f:hour') { this.freeHour(d); return true; } if (a === 'f:weather') { this.freeWeather(d); return true; }
      if (a.indexOf('opt:') === 0) return false;
      if (a.indexOf('f:map:') !== 0) { this.nav2(d); return true; }
      this.freeWorld(d); return true;
    },
    p_free(d) { this.freeWorld(d); },
    freeWorld(d) { const i = WORLDS.findIndex((w) => w[0] === this.data.world), w = WORLDS[(i + d + WORLDS.length) % WORLDS.length][0]; this.freeTo(w); },
    freeTo(w) { const P = free.pick, L = maps(w); this.data.world = w; if (!L.some((m) => m.name === P.map)) free.set({ map: L[0].name }); this.redraw(); const at = this.items().findIndex((q) => q.dataset.act === 'f:map:' + free.pick.map); if (at >= 0) this.setFocus(at, true); this.a_free(); },
    freeHour(d) { const i = HOURS.findIndex((h) => h[0] === free.pick.hour); free.set({ hour: HOURS[(i + (d < 0 ? -1 : 1) + HOURS.length) % HOURS.length][0] }); this.redraw(); },
    freeWeather(d) { const L = [null].concat(free.skies(free.pick.map).ids), i = Math.max(0, L.indexOf(free.pick.weather)); free.set({ weather: L[(i + (d < 0 ? -1 : 1) + L.length) % L.length] }); this.redraw(); },
    moreFree(a, d) {
      if (a.indexOf('f:') !== 0) return false; const k = a.slice(2), go = () => this.h.startFree(free.pick.map, { hour: free.pick.hour, weather: free.pick.weather });
      if (k.indexOf('world:') === 0) this.freeTo(k.slice(6)); else if (k.indexOf('map:') === 0) { free.set({ map: k.slice(4) }); go(); } else if (k === 'hour') this.freeHour(d || 1); else if (k === 'weather') this.freeWeather(d || 1); else if (k === 'go') go();
      else if (k === 'any') { const all = SF.allMaps().filter((m) => m.name !== free.pick.map); free.set({ map: all[Math.floor(Math.random() * all.length)].name }); go(); } else return false;
      return true;
    },
  });
  // rain one hears, thunder that comes as late as it is far (a cell is 8 units, sound goes about 43 cells a second here)
  let late = [];
  if (SF.addPart) SF.addPart({
    name: 'free',
    map(app) { free.light(app); late = []; const W = SF.gfx && SF.gfx.weather; if (W) W.onBolt = (d, k) => { late.push([(app.time || 0) + d / 340, d, k]); }; },
    view(app) {
      const W = SF.gfx && SF.gfx.weather, A = app.audio; if (!W || !A || !A.loop) return; const on = app.mode === 'flight' && !app.attract && !app.paused && !app.loading; A.loop('rain', 'wx.rain', on && W.kind === 'rain', { db: -6 });
      if (late.length) late = late.filter(([t, d, k]) => { if ((app.time || 0) < t) return true; if (on) A.play('wx.thunder', { db: -3 - Math.min(16, d / 60) + 4 * (k - 1), rate: 1.05 - Math.min(0.35, d / 2600), minGap: 0.4 }); return false; });
    },
  });
})(window);
