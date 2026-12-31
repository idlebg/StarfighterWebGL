// sf_frontend.js — the game's front end (DOM only; phase 2, T-036, one menu since T-046): the first start, title menu, level
// and mission list, briefing with the map, loading screen, pause menu, debrief, and the machinery every page uses (focus,
// keys, mouse, gamepad, the question box, the idle count). The flow follows the original's (SF_Menu.c: main menu -> level ->
// mission -> briefing -> game -> pause -> debrief); every screen's look and wording is invented. The original's
// briefing texts are not used (rights, T-021): ours are in sf_briefs.js.
// The title page is in sf_menu_title.js, the options and help pages in sf_menu_options.js, the battle pages in sf_menu_battle.js (all add to FrontEnd).
// Progress is kept in this browser (invented, in place of the 3DO's NVRAM).
// View code: no SF.rng, nothing here touches the simulation. sf_main.js gives the hooks and starts the games.
// A page `name` is h_name() (its HTML), a_name() (after it is shown), n_name(dx) (left / right), i_name(act) (the text of the
// panel at the side, #sf-info). Everything that can be chosen carries data-act; act() does it.
(function (root) {
  'use strict';
  const SF = root.SF;
  // the original's four levels (folders T / E / M / H) and their ranks (Text/English/Menu 045-048)
  const LEVELS = [{ set: 'T', name: 'TRAINING', rank: 'Cadet' }, { set: 'E', name: 'EASY', rank: 'Corporal' },
    { set: 'M', name: 'MEDIUM', rank: 'Captain' }, { set: 'H', name: 'HARD', rank: 'Commander' }];
  // the missions on offer and their briefings: sf_briefs.js
  const READY = SF.MISSIONS_READY, NO_HANGAR = SF.MAPS_WITHOUT_HANGARS, BRIEFS = SF.MISSION_BRIEFS;
  const KEY = 'idleStarF.progress';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[c]);
  // ACADEMY1_BLNKBLNK -> ACADEMY 1, EARTH1_E_11E_11 -> EARTH 1 · E 11 (for the eye only; links and files keep the name)
  const WORDS = { CHEM: 'CHEMICAL', TRNING: 'TRAINING', FTRTEST: 'FIGHTER TEST', MININGST: 'MINING', SRZ2000: 'SRZ 2000' };
  const SPACE = { BLANK_BLNKBLNK: 'ROCK FIELD', BLANK_H_09BLNK: 'GUN MATRIX', BLANK_M_04BLNK: 'GUN PLATFORM', SPACE_BLANK: 'OPEN BATTLE' };
  SF.mapTitle = function (name) {
    if (SPACE[name]) return 'SPACE \u00b7 ' + SPACE[name];
    const i = name.indexOf('_'), a = /^([A-Z]+)(\d*)$/.exec(name.slice(0, i)) || [0, name.slice(0, i), ''], rest = name.slice(i + 1), v = /^([A-Z])_(\d\d)/.exec(rest);
    return (WORDS[a[1]] || a[1]) + (a[2] ? ' ' + a[2] : '') + (rest === 'BLNKBLNK' ? '' : ' \u00b7 ' + (v ? v[1] + ' ' + v[2] : WORDS[rest] || rest));
  };
  // where a mission flies, in words for people: the files say 'Earth2, Earth1' or 'Plastic, Plastic'
  const PLANETS = { EARTH2: 'EARTH', PLASTIC: 'TRAINING FIELD', DEATH: 'DARKWORLD', ICE: 'ICE PLANET', WARRIOR: 'WARRIOR PLANET', CHEMICAL: 'CHEMICAL PLANET' };
  const planet = (m) => { const p = String(m.planet).toUpperCase(); return PLANETS[p] || p; };
  SF.worldName = (graphics) => PLANETS[graphics] || graphics;
  SF.missionPlace = (m) => planet(m) + (/^academy/i.test(m.location) ? ' \u00b7 ACADEMY' : '');
  const mmss = (sec) => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };

  function loadProgress() {
    try { return SF.cleanProgress(JSON.parse(root.localStorage.getItem(KEY) || '{}')); } catch (e) { return { done: {} }; }      // file:// may refuse
  }
  // known missions with a sensible score, whoever wrote it (older versions also kept `unlockAll`; every built mission is open now)
  SF.cleanProgress = function (p) {
    const done = {}, d = (p && p.done) || {}, num = (v, max) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
    for (const id of READY) if (Object.prototype.hasOwnProperty.call(d, id) && d[id] && Number.isFinite(d[id].score)) done[id] = Object.assign({ score: num(d[id].score, 1e9), ticks: num(d[id].ticks, 1e8) }, d[id].cheat === true ? { cheat: true } : null, d[id].help === true ? { help: true } : null);
    return { done };
  };
  // the marks of a result: flown with a ship of the CHEAT mark, won with help (sf_aid.js). Fewer marks count more, then the higher score
  // the medals won in a mission (sf_pilot.js): a star in its row, their names in the card beside the list
  const STAR = '<svg class="sf-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z"/></svg>', medals = (id) => (SF.pilot && SF.pilot.medalsIn ? SF.pilot.medalsIn(id) : []);
  const marks = (q) => (q.cheat ? '<b class="sf-cheat">CHEAT</b> ' : '') + (q.help ? '<b class="sf-helped">HELP</b> ' : ''), rank = (q) => (q.cheat ? 2 : 0) + (q.help ? 1 : 0);
  function saveProgress(p) { try { root.localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* file:// may refuse */ } }

  // ---- what a mission asks for, from its file (shown in the briefing and the list)
  // an enemy cruiser that launches fighters: a launch rate in its performance block, a launch point in its record
  const carrier = (m, s) => s.side === 0 && s.type >> 4 === 2 && s.type !== 33 && !SF.CRUISERS_WITHOUT_BAY[String(m.planet).toUpperCase() + s.type] && ((m.performances[5 + (s.type & 15)] || {}).launchRate | 0) > 0;
  function facts(m, more) {      // more: how much more time help gives (sf_aid.js)
    const out = [], targets = m.ground.filter((g) => g[2] === 0).length, hidden = m.ground.filter((g) => g[2] === 12).length;
    if (targets) out.push(['OBJECTIVE', 'Destroy the ' + targets + ' mission target' + (targets > 1 ? 's' : '') + sectors(m)]);
    if (hidden) out.push(['OBJECTIVE', hidden + ' secret target' + (hidden > 1 ? 's' : '') + ' must go too']);
    const kept = m.ships.filter((s) => SF.missionShipKept(m, s)), space = String(m.planet).toUpperCase() === 'SPACE', station = (s) => space && s.type === 34, kind = (s) => (station(s) ? 3 : s.type >> 4), NAME = { 1: 'enemy fighter', 2: 'cruiser', 3: 'station', 5: 'satellite', 7: 'tank' };
    const goal = kept.filter((s) => s.side === 0 && (s.kill === 1 || s.kill === 4)), must = goal.length, marked = kept.some((s) => s.side === 0 && s.kill === 0 && kind(s) === 1);
    for (const c of [3, 2, 5, 7, 1]) {
      const n = goal.filter((s) => kind(s) === c).length, land = goal.some((s) => kind(s) === c && s.kill === 4), what = (c === 1 && marked ? 'marked ' : '') + NAME[c]; if (!n) continue;
      out.push(['OBJECTIVE', (c === 1 ? 'Shoot down ' : 'Destroy ') + (n > 1 ? 'the ' + n + ' ' + what + 's' : 'the ' + what) + (land ? ' before ' + (n > 1 ? 'they land' : 'it lands') : '')]);
    }
    const wards = kept.filter((s) => s.kill === 2 || s.kill === 3), labs = wards.filter(station).length, escort = wards.filter((s) => s.type !== 33).length - labs;
    if (labs) out.push(['PROTECT', labs > 1 ? 'All ' + labs + ' labs must survive' : 'The lab must survive']);
    if (escort) out.push(['PROTECT', escort > 1 ? 'The ' + escort + ' friendly fighters must survive' : 'The friendly fighter must survive']);
    if (wards.length > escort + labs) out.push(['PROTECT', wards.length - escort - labs > 1 ? 'All ' + (wards.length - escort - labs) + ' motherships must survive' : wards.some((s) => s.type === 33 && s.kill === 3) ? 'The mothership must land safely' : 'The mothership must survive']);
    const wing = kept.filter((s) => s.side === 1 && kind(s) === 1 && s.mode === 2 && s.init === 255).length;
    if (wing) out.push(['WINGMEN', (wing > 1 ? wing + ' fighters fly' : 'One fighter flies') + ' with you and fire' + (wing > 1 ? '' : 's') + ' when you do']);
    if (!targets && !hidden && !must && m.dockToFinish) out.push(['OBJECTIVE', 'Fly, then dock with the mothership']);
    if (m.dockToFinish) out.push(['FINISH', 'Dock with the mothership: fly into her bay from behind']);
    else out.push(['FINISH', !must ? 'The mission ends when the last target is destroyed' : targets || hidden ? 'The mission ends when all of them are destroyed' : 'The mission ends when the last of them is down']);
    if (m.scannerBust) out.push(['SCANNER', m.ground.some((g) => g[2] === 13) ? 'Jammed until the transmitter is destroyed' : 'Dead for the whole mission']);
    if (m.specialSetup === 1) { const p = m.performances[0], w = p.weapons; out.push(['SHIP', 'Lent for this mission: engine ' + p.engine + ', control ' + p.control + ', shields ' + p.shields + (w[3] && !w[0] ? ', no laser upgrades' : ', laser ' + w[0]) + (w[2] ? ', ' + w[2] + ' ATA missiles' : '') + (w[3] ? ', ' + w[3] + ' mega bombs' : '') + '. Your own waits in the hangar']); }
    if (m.startingDocked) out.push(['START', 'In the mothership\'s bay. FIRE launches']);
    if (m.missionTimer > 0) out.push(['TIME LIMIT', mmss(m.missionTimer * 32 / 25 * (more || 1)) + (more > 1 ? ' with help' : '')]);
    out.push(['DEFENCES', space && !SF.SPACE_MAPS_WITH_GUNS[m.map] ? 'No guns on this map' : m.difficulty <= 0 ? 'Off' : (m.difficulty < 64 ? 'Light' : m.difficulty < 200 ? 'Medium' : 'Heavy') + (m.defenceTimer > 0 ? ', asleep for ' + Math.round(m.defenceTimer / 25) + ' s' : '')]);
    const air = m.ships.filter((s) => s.side === 0 && SF.missionShipKept(m, s) && (s.type >> 4) === 1).length;
    out.push(['FIGHTERS', [air ? air + ' in the air' : '', m.hangarCapacity > 0 && !NO_HANGAR[m.map] ? 'hangars launch more' : '',
      [kept.some((s) => station(s) && carrier(m, s)) ? 'stations' : '', kept.some((s) => !station(s) && carrier(m, s)) ? 'cruisers' : ''].filter(Boolean).join(' and ').replace(/$/, (q, i) => (i ? ' launch more' : ''))].filter(Boolean).join(', ').replace(/^[hcs]/, (q) => q.toUpperCase()) || 'None']);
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
    SPACE: [[14, 18, 32], [46, 52, 72], [104, 112, 134], [6, 8, 16]],
  };
  // the ships on it, where they are when the mission starts: { what, x, y, z, h (heading 0..7), foe, must (it has to go, or it has to live), path }. Wingmen start beside you,
  // the mothership has a mark of her own; an enemy fighter that nobody has to shoot down is left out
  const pathOf = (m, s) => { const p = s.mode === 1 && m.paths[s.init], k = s.point | 0; return p && p.length ? p.slice(k).concat(p.slice(0, k)) : null; };      // (from the point it flies to first)
  function mapShips(m) {
    const space = String(m.planet).toUpperCase() === 'SPACE', out = [], z = (v) => (v > 127 ? v - 256 : v);
    for (const s of m.ships) {
      if (!SF.missionShipKept(m, s) || s.type === 33) continue; const c = s.type >> 4, foe = s.side === 0, must = foe ? s.kill === 1 || s.kill === 4 : s.kill === 2 || s.kill === 3;
      const what = c === 2 ? (space && s.type === 34 ? (foe ? 'station' : 'lab') : 'cruiser') : { 1: 'fighter', 5: 'satellite', 7: 'tank' }[c]; if (!what || (!must && (c === 1 || c === 7 || !foe))) continue;
      out.push({ what, x: s.start[0], y: s.start[1], z: space ? z(s.start[2]) : s.start[2], h: s.dir & 7, foe, must, path: what === 'cruiser' ? pathOf(m, s) : null });
    }
    return out;
  }
  // where one starts: in the mothership's bay (the last one of the list: sf_mission.js), or at the mission's own place
  const startOf = (m) => { const l = m.startingDocked ? m.ships.filter((s) => s.type === 33 && SF.missionShipKept(m, s)) : [], s = l[l.length - 1]; return s ? [s.start[0], s.start[1], s.start[2], s.dir & 7] : m.start; };
  const guns = (w) => { for (let i = 0; i < 16384; i++) if (w.poly[i] >= 1 && w.poly[i] <= 6) return true; return false; };
  // what the map shows, in words: only what is on it
  function mapLegend(m, world) {
    const L = mapShips(m), has = (w, foe) => L.some((q) => q.what === w && q.foe === foe), space = String(m.planet).toUpperCase() === 'SPACE', out = [['start', m.startingDocked ? 'start, in the mothership' : 'start']];
    if (m.ground.some((g) => g[2] === 0)) out.push(['tgt', 'target']); if (has('station', true)) out.push(['station', 'station']); if (has('cruiser', true)) out.push(['cruiser', 'cruiser']); if (has('satellite', true)) out.push(['sat', 'satellite']); if (has('tank', true)) out.push(['tank', 'tank']);
    if (has('fighter', true)) out.push(['fighter', L.some((q) => q.what === 'fighter' && q.foe) && m.ships.some((s) => s.side === 0 && s.type >> 4 === 1 && s.kill === 0) ? 'marked fighter' : 'enemy fighter']);
    if (has('lab', false)) out.push(['lab', 'lab']); if (has('fighter', false)) out.push(['friend', 'pilot to protect']); if (m.ships.some((s) => s.type === 33)) out.push(['ms', m.ships.filter((s) => s.type === 33).length > 1 ? 'motherships' : 'mothership and route']);
    if (!world || guns(world)) out.push(['gun', 'guns, missile sites']); if (!space) out.push(['obj', 'buildings']); if (space) out.push(['up', '+ above you, \u2212 below you (cells)']); return out;
  }
  const legend = (m, w) => mapLegend(m, w).map((q) => '<span class="sf-k-' + q[0] + '">' + esc(q[1]) + '</span>').join('');
  function drawMap(canvas, world, m) {      // m: the mission, or null: the bare map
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
    // buildings, guns and missile sites
    for (const gun of [false, true]) { ctx.fillStyle = gun ? 'rgba(255, 132, 48, 0.95)' : 'rgba(255, 214, 110, 0.75)'; const a = gun ? 0.75 : 0.6; for (let g = 0; g < 16384; g++) { const t = world.poly[g]; if (t > 0 && t < 60 && (t <= 6) === gun) ctx.fillRect(X((g & 127) * 2) - S * a, Y((g >> 7) * 2) - S * a, S * a * 2, S * a * 2); } }
    if (!m) return;
    // a flight path, dashed; the world is a ring: what leaves at one side comes in at the other
    const route = (x, y, path, col, w) => {
      ctx.strokeStyle = col; ctx.lineWidth = w * S; ctx.setLineDash([3 * S, 3 * S]); ctx.beginPath(); const pts = [[x, y]].concat(path.map((p) => [p[0], p[1]]), [[path[0][0], path[0][1]]]);
      for (let k = 1; k < pts.length; k++) { const a = pts[k - 1], b = pts[k], dx = SF.wrapDelta(b[0] - a[0]), dy = SF.wrapDelta(b[1] - a[1]); ctx.moveTo(X(a[0]), Y(a[1])); ctx.lineTo(X(a[0] + dx), Y(a[1] + dy)); if (a[0] + dx !== b[0] || a[1] + dy !== b[1]) { ctx.moveTo(X(b[0] - dx), Y(b[1] - dy)); ctx.lineTo(X(b[0]), Y(b[1])); } }
      ctx.stroke(); ctx.setLineDash([]);
    };
    // in space there is no height: how far above (+) or below (-) the start a thing is, beside it
    const space = String(m.planet).toUpperCase() === 'SPACE', st = startOf(m), z0 = st[2] > 127 ? st[2] - 256 : st[2], tagged = [];
    const lift = (x, y, z, col) => { const d = Math.round((z > 127 ? z - 256 : z) - z0); if (!space || Math.abs(d) < 3 || tagged.some((q) => Math.abs(q[0] - x) < 15 && Math.abs(q[1] - y) < 5)) return; tagged.push([x, y]); ctx.font = 'bold ' + 5 * S + 'px Consolas, monospace'; ctx.textAlign = x > 236 ? 'right' : 'left'; ctx.fillStyle = col; ctx.fillText((d > 0 ? '+' : '\u2212') + Math.abs(d), X(x) + (x > 236 ? -5 : 5) * S, Y(y) - 4.5 * S); };
    const L = mapShips(m); for (const q of L) if (q.path) route(q.x, q.y, q.path, 'rgba(255, 96, 84, 0.42)', 0.7);
    // the mothership's route (flight path of the first friendly big ship)
    for (const ms of m.ships) if (ms.type === 33 && pathOf(m, ms)) {
      route(ms.start[0], ms.start[1], pathOf(m, ms), 'rgba(110, 230, 255, 0.9)', 1.2); lift(ms.start[0], ms.start[1], ms.start[2], '#b9f4ff');
      ctx.fillStyle = '#8ff0ff'; ctx.strokeStyle = '#06222c'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X(ms.start[0]), Y(ms.start[1]) - 5 * S); ctx.lineTo(X(ms.start[0]) + 4 * S, Y(ms.start[1])); ctx.lineTo(X(ms.start[0]), Y(ms.start[1]) + 5 * S); ctx.lineTo(X(ms.start[0]) - 4 * S, Y(ms.start[1])); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // targets
    ctx.strokeStyle = '#ff4d4d'; ctx.lineWidth = 1.3 * S;
    for (const g of m.ground) {
      if (g[2] !== 0) continue;
      ctx.beginPath(); ctx.arc(X(g[0]), Y(g[1]), 3.2 * S, 0, 6.2832); ctx.moveTo(X(g[0]) - 5.5 * S, Y(g[1])); ctx.lineTo(X(g[0]) + 5.5 * S, Y(g[1])); ctx.moveTo(X(g[0]), Y(g[1]) - 5.5 * S); ctx.lineTo(X(g[0]), Y(g[1]) + 5.5 * S); ctx.stroke();
    }
    // the ships: a station a square, a cruiser its hull, a satellite a diamond, a tank a bar, a fighter a triangle; red has to go, dim fires but does not count, green is ours
    for (const q of L) {
      const col = !q.foe ? '#6dffa4' : q.must ? '#ff5a4d' : 'rgba(255, 150, 120, 0.6)', big = q.what === 'station' || q.what === 'lab', r = big ? 4.2 * S : q.what === 'cruiser' ? 5 * S : q.what === 'fighter' ? 2.6 * S : 3 * S;
      ctx.save(); ctx.translate(X(q.x), Y(q.y)); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.2 * S; ctx.beginPath();
      if (big) { ctx.rect(-r, -r, 2 * r, 2 * r); ctx.stroke(); ctx.fillRect(-1.3 * S, -1.3 * S, 2.6 * S, 2.6 * S); }
      else if (q.what === 'cruiser') { ctx.rotate(q.h / 8 * 6.2832); ctx.moveTo(0, r); ctx.lineTo(1.9 * S, 0.3 * r); ctx.lineTo(1.5 * S, -r); ctx.lineTo(-1.5 * S, -r); ctx.lineTo(-1.9 * S, 0.3 * r); ctx.closePath(); ctx.fill(); }
      else if (q.what === 'satellite') { ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0); ctx.closePath(); ctx.stroke(); }
      else if (q.what === 'tank') ctx.fillRect(-r * 0.8, -r * 0.5, r * 1.6, r);
      else { ctx.moveTo(0, -r); ctx.lineTo(r * 0.9, r * 0.8); ctx.lineTo(-r * 0.9, r * 0.8); ctx.closePath(); if (q.foe) ctx.fill(); else { ctx.lineWidth = S * 0.9; ctx.stroke(); } }
      ctx.restore(); if (big || q.what === 'cruiser') lift(q.x, q.y, q.z, q.foe ? '#ffb3a6' : '#b9ffd2');
    }
    for (const q of L) if (q.what === 'satellite') lift(q.x, q.y, q.z, 'rgba(255, 190, 170, 0.75)');
    // the start: an arrow along the start heading (heading 0 flies to -y, 2 to -x; 1/8 turns)
    const a = st[3] / 8 * 6.2832;
    ctx.save(); ctx.translate(X(st[0]), Y(st[1])); ctx.rotate(a); ctx.fillStyle = '#58ff8f'; ctx.strokeStyle = '#082414'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, 6 * S); ctx.lineTo(4 * S, -4 * S); ctx.lineTo(0, -1.5 * S); ctx.lineTo(-4 * S, -4 * S); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }

  // the screens on which the idle count never runs: a flight is behind them, or on its way, or one reads, chooses or types there (T-054)
  const NO_IDLE = SF.NO_IDLE = { loading: 1, pause: 1, debrief: 1, options: 1, help: 1, brief: 1, ship: 1, first: 1, save: 1, free: 1 };
  const WAYS = ['classic', 'modern', 'cockpit', 'original'];      // the cards of the first screen
  const IDLE_SHOW = 5, IDLE_GO = 40;
  const STAGES = { 'map data': 'unfolding the map', simulation: 'calling the crews', 'terrain and materials': 'raising the land', objects: 'building towns and bases', shaders: 'lighting the sky', 'first frame': 'looking round', ready: 'go' };

  class FrontEnd {
    // hooks: { startFree(), startMission(id, carry), startBattle(cfg, { idle }), battleJoin(), battleWatch(), battleLeave(),
    //   resume(), restart(), quit(), atMenu() (nothing is being flown), options() -> every value of sf_options.js,
    //   setOption(name, value), resetOptions(page or null), keepOptions(), world(name) -> Promise<SF.World> }
    constructor(hooks) {
      this.h = hooks; this.screen = null; this.data = {}; this.level = 0; this.focus = 0; this.from = null; this.ask = null; this.grab = null;
      this.progress = loadProgress();
      this.el = document.createElement('div'); this.el.id = 'sf-front';
      document.body.appendChild(this.el);
      this.idleEl = document.createElement('div'); this.idleEl.id = 'sf-idle'; document.body.appendChild(this.idleEl); this.lastInput = performance.now();
      root.addEventListener('keydown', (e) => this.onKey(e), true);       // capture: the game never sees a menu key
      root.addEventListener('keyup', (e) => { if (this.screen && this.held) this.held(e.code, false); }, true);
      this.el.addEventListener('click', (e) => this.onClick(e));
      this.el.addEventListener('mousemove', (e) => this.onMove(e));
      for (const n of ['mousedown', 'wheel', 'touchstart']) root.addEventListener(n, () => this.awake(), { capture: true, passive: true });
      root.addEventListener('mousemove', (e) => { if (e.movementX || e.movementY) this.awake(); }, { capture: true, passive: true });
      document.addEventListener('visibilitychange', () => this.awake());
      this._pad = { t: 0, held: '', wait: true };
    }
    get isOpen() { return !!this.screen; }
    // the screens that stop the game's own keys (the loading screen passes nothing either). keep: { focus, scroll }, a page
    // shown again as it was left
    show(name, data, keep) {
      if (!this.screen) this._pad.wait = true;           // a button that opened the menu does nothing in it until it was let go
      const other = this.screen !== name; this.screen = name; this.data = data || {}; this.ask = this.grab = null;
      this.el.className = 'sf-on sf-s-' + name + (other ? ' sf-new' : '');
      this.el.innerHTML = this['h_' + name]();
      document.body.classList.add('sf-menu');
      this.setFocus(keep ? keep.focus : Math.max(0, this.items().findIndex((n) => n.classList.contains('sf-first'))), !!keep);
      if (keep) this.scroll(keep.scroll);
      if (this['a_' + name]) this['a_' + name]();
      if (!this._raf) this._raf = root.requestAnimationFrame(() => this.padLoop());
    }
    // the same page after a change: focus and scrolling stay. (Outside the options the class is set again: the sound of a change)
    redraw() {
      const f = this.focus, s = this.scroll(), n = this.screen; this.el.classList.remove('sf-new');
      if (n !== 'options') this.el.setAttribute('class', this.el.className);
      this.el.innerHTML = this['h_' + n](); this.setFocus(this.ask ? 1 : f, true); this.scroll(s);
      if (this['a_' + n]) this['a_' + n]();
    }
    refresh() { if (this.screen === 'options' && !this.grab && !this.ask) this.redraw(); }
    place() { return { focus: this.focus, scroll: this.scroll() }; }
    scroll(v) { const b = this.el.querySelector('.sf-scroll'); if (!b) return 0; if (v != null) b.scrollTop = v; return b.scrollTop; }
    hide() { this.screen = null; this.ask = this.grab = null; this.el.className = ''; this.el.innerHTML = ''; document.body.classList.remove('sf-menu'); this.awake(); }

    // ------------------------------------------------------------------------------------- focus, keys, mouse, gamepad
    // what the keys and the pad step through (the level tabs are on left / right); a question box takes everything
    items() { return Array.prototype.slice.call(this.el.querySelectorAll(this.ask ? '.sf-ask [data-act]' : '[data-act]:not(.sf-dis):not(.sf-tab2)')); }
    current() { const it = this.items()[this.focus]; return it ? it.dataset.act : ''; }
    setFocus(i, quiet) {
      const it = this.items(); if (!it.length) return;
      this.focus = (i + it.length) % it.length;
      it.forEach((n, k) => n.classList.toggle('sf-focus', k === this.focus));
      if (!quiet && it[this.focus].scrollIntoView) it[this.focus].scrollIntoView({ block: 'nearest' });
      this.tell(it[this.focus].dataset.act);
    }
    // the side panel follows the focus
    tell(act) {
      if (this.ask) return;
      if (this.screen === 'missions') { this.preview(act); return; }
      const box = document.getElementById('sf-info'), f = this['i_' + this.screen]; if (f) { const html = f.call(this, act); if (box && html != null) box.innerHTML = html; }
      if (this.light) this.light();
    }
    nav(d) { const f = this['u_' + this.screen]; if (!this.ask && f && f.call(this, d, this.current())) return; this.setFocus(this.focus + d); }
    side(d) {
      if (this.ask) { this.nav(d); return; }
      if (this.screen === 'missions') { this.level = (this.level + d + LEVELS.length) % LEVELS.length; this.show('missions'); return; }
      const f = this['n_' + this.screen], a = this.current();
      if (f && f.call(this, d, a)) return;
      if (a.indexOf('opt:') === 0) this.act(a, d);
    }
    choose() { const a = this.current(); if (a) this.act(a); }
    onKey(e) {
      if (!this.screen) return;
      this.awake();
      e.stopImmediatePropagation();
      if (this.screen === 'loading') { e.preventDefault(); return; }
      if (this.grab) { if (!e.repeat) this.grabKey(e.code); e.preventDefault(); return; }
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {    // a name is being typed, or a save code pasted
        if (e.code === 'Escape') { e.target.blur(); e.preventDefault(); } else if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); e.target.blur(); this.act(e.target.dataset.enter); }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (this.held && !e.repeat) this.held(e.code, true);
      const fixed = this.fixedKeys && this.fixedKeys();  // the CONTROLS page: the keys of flight only light up there
      switch (e.code) {
        case 'KeyW': if (fixed) { e.preventDefault(); return; } /* falls through */ case 'ArrowUp': this.nav(-1); break;
        case 'KeyS': if (fixed) { e.preventDefault(); return; } /* falls through */ case 'ArrowDown': this.nav(1); break;
        case 'KeyA': if (fixed) { e.preventDefault(); return; } /* falls through */ case 'ArrowLeft': this.side(-1); break;
        case 'KeyD': if (fixed) { e.preventDefault(); return; } /* falls through */ case 'ArrowRight': this.side(1); break;
        case 'Space': if (fixed) { e.preventDefault(); return; } /* falls through */
        case 'Enter': case 'NumpadEnter': if (!e.repeat) this.choose(); break;
        case 'Escape': case 'Backspace': if (!e.repeat) this.goBack(); break;
        case 'Tab': if (!fixed && !this.ask) this.page(e.shiftKey ? -1 : 1); break;
        case 'PageDown': if (!this.ask) this.page(1); break;
        case 'PageUp': if (!this.ask) this.page(-1); break;
        case 'Delete': if (this.clearKey) this.clearKey(); break;
        default:
          if (!e.repeat && this.data.from === 'flight' && SF.keymap && SF.keymap.is('controls', e.code)) { this.goBack(); break; }      // H opened it, H closes it
          return;                                        // F5, F11, F12 ... stay the browser's
      }
      e.preventDefault();
    }
    // the next or the previous page of a set (options, levels)
    page(d) { const f = this['p_' + this.screen]; if (f) f.call(this, d); else if (this.screen === 'missions') this.side(d); }
    onClick(e) {
      const c = (s) => e.target.closest && e.target.closest(s), t = c('[data-act]');
      if (this.grab) { this.grab = null; this.redraw(); return; }
      if (this.ask && !c('.sf-ask')) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') { this.setFocus(this.items().indexOf(t), true); return; }
      if (!t || t.classList.contains('sf-dis')) { const p = c('[data-pad]'), m = c('[data-mouse]'), q = c('[data-touch]'); if (q && this.touchPart) this.touchPart(q.dataset.touch); else if (this.padPart && (p || m)) this.padPart(p ? p.dataset.pad : '', m ? m.dataset.mouse : ''); return; }
      if (t.tagName === 'A') { this.setFocus(this.items().indexOf(t), true); return; }      // the browser opens it
      const i = this.items().indexOf(t), s = c('[data-d]'), r = c('[data-range]'), k = c('[data-slot]'); if (i >= 0) this.setFocus(i, true);
      if (k && this.slotClick) { this.slotClick(t.dataset.act, k.dataset.slot, !!c('[data-clear]')); return; }
      if (r) { const b = r.getBoundingClientRect(); this.act(t.dataset.act, 0, (e.clientX - b.left) / b.width); return; }
      const v = c('[data-pick]'); if (v && this.screen === 'first') { const w = v.dataset.pick; this.pickFirst(t.dataset.act.slice(5), w === 'true' ? true : w === 'false' ? false : w); return; }
      this.act(t.dataset.act, s ? +s.dataset.d : undefined);
    }
    onMove(e) {
      if (e.clientX === this._mx && e.clientY === this._my) return;       // the page scrolled under a mouse that stands still
      this._mx = e.clientX; this._my = e.clientY; if (this.grab) return;
      const c = (s) => e.target.closest && e.target.closest(s), t = c('[data-act]'), p = this.light ? c('[data-pad]') : null, q = this.light ? c('[data-mouse]') : null, over = p ? p.dataset.pad : '', overM = q ? q.dataset.mouse : '';
      if (over !== (this.overPad || '') || overM !== (this.overMouse || '')) { this.overPad = over; this.overMouse = overM; if (this.light) this.light(); }
      if (!t) return;
      const i = this.items().indexOf(t);
      if (i >= 0 && i !== this.focus) this.setFocus(i, true);
      else if (i < 0 && !this.ask && this.screen === 'missions' && t.dataset.act.indexOf('mission:') === 0) this.preview(t.dataset.act);       // a mission that cannot be flown yet
    }
    // gamepad in the menus: d-pad / left stick, A accepts, B goes back, LB / RB change the page, Menu leaves the pause menu
    padLoop() {
      this._raf = 0;
      if (!this.screen) return;
      this._raf = root.requestAnimationFrame(() => this.padLoop());
      this.idle();
      const nav = root.navigator, list = nav && nav.getGamepads ? nav.getGamepads() : null; if (!list) return;
      let g = null; for (const q of list) if (q && q.connected && q.mapping === 'standard') { g = q; break; } if (!g) return;
      const b = (i) => !!(g.buttons[i] && g.buttons[i].pressed), ax = (i) => g.axes[i] || 0;
      if (g.buttons.some((q) => q.pressed) || g.axes.some((v) => Math.abs(v) > 0.4)) this.awake();
      if (this.padHeld) this.padHeld(g);
      const k = b(12) || ax(1) < -0.6 ? 'up' : b(13) || ax(1) > 0.6 ? 'down' : b(14) || ax(0) < -0.6 ? 'left' : b(15) || ax(0) > 0.6 ? 'right' : b(0) ? 'ok' : b(1) ? 'back' : b(4) ? 'prev' : b(5) ? 'next' : b(9) ? 'menu' : '';
      const now = performance.now(), P = this._pad;
      if (P.wait) { if (k) return; P.wait = false; }
      if (k === P.held && (!/^(up|down|left|right)$/.test(k) || now < P.t)) return;
      P.t = now + (k === P.held ? 130 : 380); P.held = k;
      if (!k || this.screen === 'loading') return;
      if (this.grab) { if (k === 'back') { this.grab = null; this.redraw(); } return; }
      if (k === 'up') this.nav(-1); else if (k === 'down') this.nav(1); else if (k === 'left') this.side(-1); else if (k === 'right') this.side(1);
      else if (k === 'ok') this.choose(); else if (k === 'back') this.goBack(); else if (this.ask) return;
      else if (k === 'prev') this.page(-1); else if (k === 'next') this.page(1); else if (k === 'menu' && (this.screen === 'pause' || this.data.from === 'flight')) this.act('resume');
    }
    goBack() {
      if (this.ask) { this.act('no'); return; }
      switch (this.screen) {
        case 'title': break;
        case 'first': if (this.data.again) this.show('title', null, this.titlePlace); else this.act('go'); break;
        case 'missions': case 'battle': this.show('title', null, this.titlePlace); break;
        case 'brief': if (this.data.carry) this.h.quit(); if (this.data.title) { this.show('title', null, this.titlePlace); break; } this.level = Math.max(0, LEVELS.findIndex((L) => L.set === this.data.id[0])); this.show('missions', { at: this.data.id }); break;
        case 'battleown': this.show('battle'); break;
        case 'battlesaved': this.show('battleown'); break;
        case 'result': this.toOrigin(); break;
        case 'options': case 'help': case 'ship': case 'save': case 'pilot': case 'squad': case 'free': {
          const f = this.from; if (this.data.from === 'flight') { this.act('resume'); break; }
          if (f) { this.from = f.from; this.show(f.name, f.data, f.keep); } else this.show('title'); break;
        }
        case 'pause': this.act('resume'); break;
        case 'debrief': this.act('menu'); break;
      }
    }

    // ----------------------------------------------------------------------- the idle count (an easter egg; invented as
    // the original's own demo was: game_demo() starts when nobody touches the menu). No menu text mentions it
    // still: a page on which the count never runs keeps it at nothing; lastHand: when somebody last touched anything (sf_menu_stage.js waits for that)
    awake(still) { this.lastInput = performance.now(); if (!still) this.lastHand = this.lastInput; if (this.idleEl.textContent) this.idleEl.textContent = ''; }
    idle() {
      const m = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null;
      if (NO_IDLE[this.screen] || this.grab || document.hidden || (m && m.matches) || !this.h.startBattle || !SF.battleConfig || !this.h.atMenu || !this.h.atMenu()) { this.awake(true); return; }
      const s = Math.floor((performance.now() - this.lastInput) / 1000), text = s >= IDLE_SHOW ? 'idle for: ' + s : '';
      if (s >= IDLE_GO) { this.awake(); this.battle({ preset: Math.random() < 0.5 ? 'D/2' : 'D/1', rule: 'time', mode: 'watch' }, true); return; }
      if (this.idleEl.textContent !== text) this.idleEl.textContent = text;
    }

    // -------------------------------------------------------------------------------------------------- missions
    missions(level) { const D = root.SF_MISSIONS, set = LEVELS[level].set; return D ? D.missions.filter((m) => m.set === set) : []; }
    // every mission that is built may be flown, in any order (2026-12-22: no unlock chain)
    state(m) {
      const done = this.progress.done[m.id];
      if (READY.indexOf(m.id) < 0) return { key: 'none', label: 'NOT BUILT YET' };
      return done ? { key: 'done', label: marks(done) + '\u2713 ' + done.score.toLocaleString('en-US') } : { key: 'open', label: '' };
    }
    act(a, d, at) {
      const h = this.h, go = (name, data) => { this.from = { name: this.screen, data: this.data, keep: this.place(), from: this.from }; this.show(name, data); };
      if (a.indexOf('level:') === 0) { this.level = +a.slice(6); this.show('missions'); return; }
      if (a.indexOf('mission:') === 0) { this.show('brief', { id: a.slice(8) }); return; }
      if (a.indexOf('opt:') === 0) { this.option(a.slice(4), d, at); return; }
      if (this.screen === 'title') this.titlePlace = this.place();
      switch (a) {
        case 'yes': case 'no': {
          const q = this.ask, f = q ? a === 'yes' ? q.run : q.cancel : null, page = this.screen, back = this.focusBack; this.ask = null; if (f) f();
          if (this.screen === page) { this.redraw(); this.setFocus(back, true); }
          break;
        }
        case 'setup': this.show('first', { again: true }); break;
        case 'save': go('save', {}); break;
        case 'fly': { const m = this.nextUp(); if (m) { this.level = LEVELS.findIndex((L) => L.set === m.set); this.show('brief', { id: m.id, title: true }); } break; }
        case 'missions': if (!this.listed) { const m = this.nextUp(); if (m) this.level = LEVELS.findIndex((L) => L.set === m.set); } this.show('missions'); break;
        case 'free': go('free', {}); break;
        case 'battlemenu': this.show('battle'); break;
        case 'observer': this.observe(); break;
        case 'options': go('options', { tab: this.tab || 'game' }); break;
        case 'controls': go('options', { tab: 'controls' }); break;
        case 'help': go('help', {}); break;
        case 'ship': case 'pilot': case 'squad': go(a, {}); break;
        case 'recipes': go('help', { page: 'crystals' }); break;
        case 'back': this.goBack(); break;
        case 'launch': if (!this.data.carry) this.origin = { page: this.data.title ? 'title' : 'missions' }; h.startMission(this.data.id, !!this.data.carry); break;
        case 'next': this.show('brief', { id: this.data.next, carry: true }); break;      // its briefing first: the score goes on with it
        case 'retry': this.aidLeft(); h.startMission(this.data.id, false); break;
        case 'brief': this.aidLeft(); h.quit(); this.show('brief', { id: this.data.id }); break;
        case 'resume': this.hide(); h.resume(); break;
        case 'join': this.hide(); h.resume(); h.battleJoin(); break;
        case 'watch': this.hide(); h.resume(); h.battleWatch(); break;
        case 'restart': h.restart(); break;
        case 'quit': if (this.data.kind === 'battle') { h.battleLeave(); break; } h.quit(); this.home(this.data.kind, this.data.id); break;
        case 'menu': { const d = this.data; this.aidLeft(); h.quit(); this.home('mission', d.won && d.next ? d.next : d.id); break; }
        default: if (this.moreFirst(a) || (this.moreSave && this.moreSave(a)) || this.moreAid(a, d) || (this.morePilot && this.morePilot(a)) || (this.moreFree && this.moreFree(a, d)) || (this.moreNews && this.moreNews(a)) || (this.moreFit && this.moreFit(a)) || (a.indexOf('link:') === 0 && this.openLink(a))) break; if (this.more) this.more(a, d);         // the pages of sf_menu_options.js and sf_menu_battle.js
      }
    }
    // after a flight one is back where it began: in the list, on this mission (or the next one, when it was won), on FREE ROAM with the same choice, or on the title
    home(kind, id) {
      if (kind === 'free') { this.from = { name: 'title', data: {}, keep: this.titlePlace, from: null }; this.show('free', {}); return; }
      if (kind === 'mission' && id && this.origin && this.origin.page === 'missions') { this.level = Math.max(0, LEVELS.findIndex((L) => L.set === id[0])); this.show('missions', { at: id }); return; }
      this.show('title');
    }
    // a question before something that cannot be undone, or a key that is taken
    question(title, text, yes, no, run, cancel) { this.focusBack = this.focus; this.ask = { title, text, labels: [yes, no], run, cancel }; this.redraw(); }
    askHtml() {
      const q = this.ask; if (!q) return '';
      return '<div class="sf-askback"></div><div class="sf-ask" role="alertdialog"><b>' + esc(q.title) + '</b><p>' + esc(q.text) + '</p><div class="sf-foot">' + this.btn('yes', esc(q.labels[0]), '', 'sf-small') + this.btn('no', esc(q.labels[1]), '', 'sf-small') + '</div></div>';
    }
    // a finished mission: remember it (the best score stays)
    // cheat: flown with a marked ship; res.help: with help after failing. A clean result replaces a marked one, never the other way round
    record(id, score, ticks, cheat, res) {
      const old = this.progress.done[id], q = Object.assign({ score, ticks }, cheat ? { cheat: true } : null, res && res.help ? { help: true } : null);
      if (!old || rank(q) < rank(old) || (rank(q) === rank(old) && score > old.score)) this.progress.done[id] = q;
      saveProgress(this.progress);
    }
    wipe() { this.putProgress({ done: {} }); }
    putProgress(p) { this.progress = SF.cleanProgress(p); saveProgress(this.progress); }
    // the next crafted mission after `id` in its level
    nextOf(id) {
      const D = root.SF_MISSIONS, m = D && D.missions.find((x) => x.id === id); if (!m) return null;
      const list = D.missions.filter((x) => x.set === m.set), n = list.slice(list.indexOf(m) + 1).find((x) => READY.indexOf(x.id) >= 0);
      return n ? n.id : null;
    }

    // ------------------------------------------------------------------------------------------------- screens
    // cls: the page's own class; `sf-full` pages fill the window between the head and the line of keys
    // extra: what stands beside the page
    frame(inner, cls, keys, extra) {
      return '<div class="sf-shade"></div><div class="sf-page ' + (cls || '') + '">' + inner + '</div>' + (extra || '') +
        '<div class="sf-keys">' + (keys || '<b>&uarr;&darr;</b> choose &nbsp; <b>ENTER</b> select &nbsp; <b>ESC</b> back &nbsp;&middot;&nbsp; mouse and gamepad work too') + '</div>' + this.askHtml();
    }
    btn(act, label, note, cls) { return '<div class="sf-btn ' + (cls || '') + '" role="button" data-act="' + esc(act) + '"><span>' + label + '</span>' + (note ? '<i>' + note + '</i>' : '') + '</div>'; }
    // a setting: name, value between two arrows, or a bar. dot: it is not at its default
    row(act, name, value, o) {
      o = o || {};
      const v = o.bar == null ? '<i>' + esc(value) + '</i>' : '<span class="sf-bar2" data-range="1"><b style="width:' + Math.round(o.bar * 100) + '%"></b></span><i class="sf-num2">' + esc(value) + '</i>';
      return '<div class="sf-set' + (o.first ? ' sf-first' : '') + (o.changed ? ' sf-chg' : '') + (o.cls ? ' ' + o.cls : '') + '" role="button" data-act="' + esc(act) + '"><span>' + esc(name) + '</span>' +
        (o.plain ? v : '<em data-d="-1">&#8249;</em>' + v + '<em data-d="1">&#8250;</em>') + '</div>';
    }
    // the first screen: four ways to fly, the graphics and the sound. The choices are kept in data.pick until GO; QUICK SETUP of the
    // title menu shows it again with what counts now (data.again: Esc goes back and changes nothing)
    firstNow() {
      const o = this.h.options(), sound = !o.sound || (SF.sound && SF.sound.mode === 'off') ? 'off' : o.soundSet;
      return { card: o.gameplay === 'classic' || o.gameplay === 'original' ? o.gameplay : o.gameplay === 'modern' ? (o.view === 'cockpit' ? 'cockpit' : 'modern') : '', quality: o.quality, sound };
    }
    h_first() {
      const d = this.data, P = d.pick = d.pick || this.firstNow(), o = this.h.options(); d.was = d.was || Object.assign({}, P);
      const card = (id, name, tag, text) => '<div class="sf-card' + (P.card === id ? ' sf-on sf-first' : '') + '" role="button" data-act="first:' + id + '"><img class="sf-art" alt="" src="' + ((SF.MENU_PICTURES || {})[id] || 'data:,') + '"><b>' + name + '</b>' + (tag ? '<i>' + tag + '</i>' : '') + '<p>' + text + '</p></div>';
      const row = (id, name, list, text) => '<div class="sf-pick" role="button" data-act="pick:' + id + '"><span>' + name + '</span><em>' + list.map(([v, s]) => '<u data-pick="' + v + '" class="' + (String(P[id]) === String(v) ? 'sf-on' : '') + (id === 'quality' && SF.fit && SF.fit.level === v ? ' sf-fit' : '') + '">' + s + '</u>').join('') + '</em><p>' + text + '</p></div>';
      return this.frame('<div class="sf-logo sf-logo-s"><div class="sf-logo-top">STAR<b>FIGHTER</b></div></div><div class="sf-head">HOW DO YOU WANT TO FLY?</div><div class="sf-cards">' +
        card('classic', 'CLASSIC', '', 'Fights like the 3DO game, with softer steering. You lean the ship, and the lean turns it.') +
        card('modern', 'MODERN', 'recommended', 'Easy to fly: point left or right and the ship turns there. It forgives more and shows more help.') +
        card('cockpit', 'MODERN COCKPIT', 'try this next', 'MODERN, seen from inside the ship. The display is made of light: you see the fight through it.') +
        card('original', 'ORIGINAL 1995', '', 'The game of the 3DO step by step, with its habits: every hit counts, and nothing helps you.') + '</div>' +
        '<div class="sf-picks">' + row('quality', 'GRAPHICS', [['low', 'LOW'], ['high', 'HIGH'], ['ultra', 'ULTRA']], this.fitLine ? this.fitLine() : 'LOW is the fastest, ULTRA is for a strong graphics card.') +
        row('sound', 'SOUND', [['studio', 'STUDIO'], ['classic', 'SYNTH'], ['off', 'OFF']], 'STUDIO is the full set. SYNTH is made by a small synthesizer.') + '</div>' +
        '<div class="sf-foot sf-center">' + this.btn('go', d.again ? 'DONE' : 'LET\'S GO', '', 'sf-small sf-go' + (P.card ? '' : ' sf-first')) + '</div>' +
        '<div class="sf-note">' + (P.card ? '' : 'You fly your own mix now. ') + 'You can change all of this at any time, also in the middle of a flight.</div>',
      'sf-firstp', '<b>&larr;&rarr;</b> choose &nbsp; <b>&uarr;&darr;</b> next line &nbsp; <b>ENTER</b> select &nbsp;&middot;&nbsp; mouse and gamepad work too');
    }
    // the quality that fits this device, once it has been measured (sf_fit.js, which also redraws the page then)
    fits() { const f = SF.cardFit ? SF.cardFit() : ''; return f ? ' <b class="sf-fits">' + f.toUpperCase() + ' should run smoothly here.</b>' : ''; }
    pickFirst(id, v) { this.data.pick[id] = v; this.redraw(); }
    // left and right: another card, or another value of the line
    n_first(d, a) {
      const C = WAYS, P = this.data.pick;
      if (a.indexOf('first:') === 0) { const c = C[(C.indexOf(a.slice(6)) + d + C.length) % C.length]; this.pickFirst('card', c); this.setFocus(C.indexOf(c)); return true; }
      if (a.indexOf('pick:') === 0) { const id = a.slice(5), V = { quality: ['low', 'high', 'ultra'], sound: ['studio', 'classic', 'off'] }[id]; this.pickFirst(id, V[(V.indexOf(P[id]) + d + V.length) % V.length]); }
      return true;
    }
    // up and down: the cards are one line
    u_first(d, a) {
      const card = Math.max(0, WAYS.indexOf(this.data.pick.card));
      if (a.indexOf('first:') === 0) { this.setFocus(d > 0 ? 4 : 6); return true; }
      if ((a === 'pick:quality' && d < 0) || (a === 'go' && d > 0)) { this.setFocus(card); return true; }
      return false;
    }
    moreFirst(a) {
      if (a.indexOf('first:') === 0) { this.pickFirst('card', a.slice(6)); this.setFocus(6); return true; }      // Enter again goes on
      if (a.indexOf('pick:') === 0) { this.n_first(1, a); return true; }
      if (a !== 'go' || this.screen !== 'first') return false;
      const h = this.h, P = this.data.pick, was = this.data.was, again = this.data.again;
      if (P.card && (P.card !== was.card || !again)) { h.setOption('gameplay', P.card === 'cockpit' ? 'modern' : P.card); h.setOption('view', P.card === 'cockpit' ? 'cockpit' : 'chase'); }
      if (P.quality !== was.quality) h.setOption('quality', P.quality); else if (!again && SF.fit && SF.fit.level) SF.fit.keep(P.quality);      // (he has seen what is recommended and stays: nobody asks again)
      if (P.sound !== was.sound) { if (P.sound !== 'off') h.setOption('soundSet', P.sound); h.setOption('sound', P.sound !== 'off'); }
      h.keepOptions(); this.show('title', null, again ? this.titlePlace : null); return true;
    }
    // the next mission that is not done yet (the title: sf_menu_title.js)
    nextUp() { for (let k = 0; k < LEVELS.length; k++) { const m = this.missions(k).find((x) => READY.indexOf(x.id) >= 0 && !this.progress.done[x.id]); if (m) return m; } return null; }
    // the ship in one line
    shipNote() { const s = this.h.ship().ship; return (s.cheat ? 'CHEAT &middot; ' : '') + 'laser ' + s.laser + ' &middot; shields ' + s.shields + ' &middot; engine ' + s.engine + ' &middot; control ' + s.control; }
    h_missions() {
      const list = this.missions(this.level), at = this.data.at && list.some((m) => m.id === this.data.at) ? this.data.at : (list.find((m) => this.state(m).key === 'open') || list.find((m) => this.state(m).key !== 'none') || {}).id; this.listed = true; const up = this.nextUp();
      let tabs = '<div class="sf-tabs2">';
      LEVELS.forEach((L, k) => { const all = this.missions(k), done = all.filter((m) => this.progress.done[m.id]).length; tabs += '<div class="sf-tab2' + (k === this.level ? ' sf-on' : '') + '" role="button" data-act="level:' + k + '"><b>' + L.name + '</b><i>' + L.rank + (done ? ' &middot; ' + done + ' done' : '') + '</i></div>'; });
      tabs += '</div>';
      let rows = '';
      list.forEach((m) => {
        const st = this.state(m), ok = st.key !== 'none', K = this.kind(m), H = ok ? this.hard(m) : null, G = medals(m.id);
        rows += '<div class="sf-row sf-st-' + st.key + (ok ? '' : ' sf-dis') + (m.id === at ? ' sf-first' : '') + '" role="button" data-act="mission:' + m.id + '">' +
          '<span class="sf-n">' + String(m.number).padStart(2, '0') + '</span><span class="sf-ki" title="' + K.name + '">' + K.svg + '</span><span class="sf-t">' + esc(m.title) + '</span>' +
          '<span class="sf-p">' + esc(planet(m)) + '</span><span class="sf-med"' + (G.length ? ' title="' + esc(G.join(', ')) + '">' + STAR : '>') + '</span><span class="sf-s">' + (up && up.id === m.id ? '<em class="sf-nexttag">NEXT</em>' : st.label) + '</span>' +
          (H ? '<span class="sf-dots sf-h-' + H.k + '" title="' + esc(H.text) + '"><s></s><s></s><s></s></span>' : '') + '</div>';
      });
      return this.frame('<div class="sf-head">SELECT MISSION<i>&larr; &rarr; change level</i></div>' + tabs +
        '<div class="sf-cols"><div class="sf-list sf-scroll">' + rows + '</div><div class="sf-side" id="sf-prev"></div></div>' +
        '<div class="sf-foot">' + this.btn('back', 'BACK', '', 'sf-small') + '</div>', 'sf-full sf-missions', '<b>&uarr;&darr;</b> choose &nbsp; <b>&larr;&rarr;</b> level &nbsp; <b>ENTER</b> briefing &nbsp; <b>ESC</b> back');
    }
    // the right-hand card of the mission list
    preview(act) {
      const box = document.getElementById('sf-prev'); if (!box) return;
      const id = act && act.indexOf('mission:') === 0 ? act.slice(8) : null, m = id && SF.missionById(id);
      if (!m) { box.innerHTML = ''; return; }
      const needs = SF.missionNeeds(m), K = this.kind(m), H = this.hard(m), D = this.progress.done[id], G = medals(id);
      box.innerHTML = '<div class="sf-side-t">' + esc(m.title) + '</div><div class="sf-side-m">' + m.levelName.toUpperCase() + ' ' + m.number + ' &middot; ' + esc(SF.missionPlace(m)) + '</div>' +
        '<div class="sf-kindline">' + K.svg + K.name + (D ? '<span class="sf-best">' + marks(D) + 'BEST ' + D.score.toLocaleString('en-US') + ' &middot; ' + mmss(D.ticks / 25) + '</span>' : '') + '</div>' + (G.length ? '<div class="sf-medline">' + STAR + '<span>' + G.map(esc).join(' &middot; ') + '</span></div>' : '') + '<p class="sf-story">' + this.story(m, 210) + '</p>' +
        (H && H.k !== 'ok' ? '<div class="sf-hardline sf-h-' + H.k + '">' + esc(H.text) + '</div>' : '') +
        '<table class="sf-facts">' + facts(m).map((f) => '<tr><td>' + f[0] + '</td><td>' + esc(f[1]) + '</td></tr>').join('') + '</table>' +
        (needs.length ? '<div class="sf-side-n">Not built yet: ' + esc(needs.join(', ')) + '</div>' : '<canvas id="sf-pmap" class="sf-prevmap" width="640" height="640"></canvas>');
      // its map, once the choice has rested for a moment (every map is a file of its own)
      root.clearTimeout(this._mapT); if (!needs.length && this.h.world) this._mapT = root.setTimeout(() => this.h.world(m.map).then((w) => { const c = document.getElementById('sf-pmap'), cur = this.current(); if (c && this.screen === 'missions' && cur === 'mission:' + id) { drawMap(c, w, m); c.classList.add('sf-on'); } }).catch(() => {}), 160);
    }
    h_brief() {
      const m = SF.missionById(this.data.id), B = BRIEFS[m.id] || { text: 'No briefing written yet for this mission.', tips: [] }, o = this.h.options(), L = SF.optionLabel, html = SF.briefHtml;
      const K = this.kind(m), H = this.hard(m), S = this.h.ship().ship;
      return this.frame('<div class="sf-head">BRIEFING<i>' + m.levelName.toUpperCase() + ' &middot; MISSION ' + m.number + '</i></div>' +
        '<div class="sf-cols sf-brief"><div class="sf-mapbox"><canvas id="sf-map" width="800" height="800"></canvas>' +
        '<div class="sf-legend" id="sf-legend">' + legend(m, String(m.planet).toUpperCase() === 'SPACE' ? { poly: SF.SPACE_MAPS_WITH_GUNS[m.map] ? new Uint8Array(16384).fill(1) : new Uint8Array(16384) } : null) + '</div>' +
        (H ? '<div class="sf-shipnow"><header><b>YOUR SHIP</b><i class="sf-h-' + H.k + '">' + esc(H.text) + '</i></header><div>' + SF.hangar.LEVELS.map((k) => SF.menuGauge(k.toUpperCase(), S[k], 7, H.level)).join('') + '</div>' + (H.k === 'ok' || !H.level ? '' : '<p>Crystals make it stronger: in earlier missions, free roam and battles. A few supplies float ahead of you at the start.</p>') + '</div>' : '') + '</div>' +
        '<div class="sf-btext sf-scroll"><div class="sf-side-t">' + esc(m.title) + '</div><div class="sf-side-m">' + esc(SF.missionPlace(m)) + '</div><div class="sf-kindline">' + K.svg + K.name + '</div>' +
        this.aidBrief(m) + B.text.split('\n').map((p) => '<p>' + html(p) + '</p>').join('') +
        '<table class="sf-facts">' + facts(m, this.aidTime(m)).map((f) => '<tr><td>' + f[0] + '</td><td>' + esc(f[1]) + '</td></tr>').join('') + '</table>' +
        (B.tips.length ? '<ul class="sf-tips">' + SF.briefTips(m.id, o.ownOrders).map((t) => '<li>' + html(t) + '</li>').join('') + '</ul>' : '') +
        '</div></div><div class="sf-foot">' + this.btn('launch', 'LAUNCH', '', 'sf-go sf-first') +
        this.btn('opt:gameplay', 'GAMEPLAY', L('gameplay', o.gameplay), 'sf-small sf-opt') + this.btn('opt:godMission', 'GOD MODE', L('godMission', o.godMission), 'sf-small sf-opt') + this.btn('opt:armour', 'ARMOUR', L('armour', o.armour), 'sf-small sf-opt') +
        this.btn('ship', 'SHIP', '', 'sf-small') + this.btn('options', 'OPTIONS', '', 'sf-small') + this.btn('back', 'BACK', '', 'sf-small') + '</div>', 'sf-full sf-briefing', '<b>&uarr;&darr;</b> choose &nbsp; <b>&larr;&rarr;</b> change &nbsp; <b>ENTER</b> select &nbsp; <b>ESC</b> back');
    }
    a_brief() {
      const m = SF.missionById(this.data.id), id = this.data.id;
      this.h.world(m.map).then((w) => { const c = document.getElementById('sf-map'); if (!c || this.screen !== 'brief' || this.data.id !== id) return; drawMap(c, w, m); const l = document.getElementById('sf-legend'); if (l) l.innerHTML = legend(m, w); }).catch(() => {});
    }
    // left / right in the row of buttons: a switch changes, the others pass the focus on
    n_brief(d, a) { if (a.indexOf('opt:') === 0) return false; if (a === 'aid:step') this.act(a, d); else this.nav(d); return true; }
    h_loading() {
      const d = this.data;
      return '<div class="sf-shade sf-solid"></div><div class="sf-page sf-loading"><div class="sf-load-k">' + esc(d.kicker || '') + '</div><div class="sf-load-t">' + esc(d.title || '') + '</div>' +
        '<div class="sf-load-s">' + esc(d.sub || '') + '</div>' + (d.map ? '<canvas id="sf-lmap" width="448" height="448"></canvas>' : '') + '<div class="sf-bar"><div class="sf-bar-f" id="sf-bar-f"></div></div><div class="sf-load-l" id="sf-load-l">&nbsp;</div>' +
        '<div class="sf-load-tip">' + esc(d.tip || '') + '</div></div>';
    }
    a_loading() {
      const d = this.data; if (d.map) this.h.world(d.map).then((w) => { const c = document.getElementById('sf-lmap'); if (c && this.screen === 'loading' && this.data === d) { drawMap(c, w, d.id ? SF.missionById(d.id) : null); c.classList.add('sf-on'); } }).catch(() => {});
    }
    // real progress: sf_main.js reports every stage of the map change (f 0..1, label), told in words of the game
    setProgress(f, label) {
      const b = document.getElementById('sf-bar-f'), l = document.getElementById('sf-load-l');
      if (b) b.style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + '%';
      if (l) l.textContent = STAGES[label] || label || '';
    }
    // data: { title, kind: 'free' | 'mission' | 'battle', joined, objective }
    h_pause() {
      const d = this.data, battle = d.kind === 'battle';
      return this.frame('<div class="sf-head">PAUSED<i>' + esc(d.title || '') + '</i></div>' + (d.objective ? '<div class="sf-pobj">' + esc(d.objective) + '</div>' : '') +
        '<div class="sf-menu-list">' + this.btn('resume', 'RESUME', '', 'sf-first') + (battle ? d.joined ? this.btn('watch', 'BACK TO WATCHING') : this.btn('join', 'JOIN', 'on the friendly side') : '') +
        this.btn('restart', battle ? 'RESTART THE BATTLE' : d.kind === 'mission' ? 'RESTART THE MISSION' : 'START AGAIN') + (d.kind === 'free' ? this.btn('free', 'ANOTHER WORLD', 'map, hour of the day') : '') +
        (battle && !d.joined ? '' : this.btn('ship', 'SHIP', this.shipNote())) + (this.pausePilot ? this.pausePilot() : '') + this.btn('options', 'OPTIONS') + this.btn('controls', 'CONTROLS') + this.btn('help', 'HELP') + this.btn('quit', 'QUIT', battle ? 'to the battle page' : d.kind === 'free' ? 'to FREE ROAM' : this.origin && this.origin.page === 'missions' ? 'to the missions' : 'to the main menu') + '</div>', 'sf-pause');
    }
    // won: what it brought and the way on. Lost: how far one came, what ended it, one sentence for the next try, and help when it was earned
    h_debrief() {
      const d = this.data, num = (v) => v.toLocaleString('en-US'), lost = d.lost || [], rows = [];
      if (!d.won && d.all) rows.push(['TARGETS DESTROYED', (d.all - d.left) + ' of ' + d.all]);
      if (lost.length) rows.push([lost.length > 1 ? 'SHIPS LOST' : 'SHIP LOST', SF.aid.lostText(lost, SF.missionById(d.id))]);
      rows.push(['SCORE', num(d.score) + (d.gained !== d.score ? ' (+' + num(d.gained) + ')' : '')], ['TIME', mmss(d.ticks / 25)]);
      if (d.won) { rows.push(['HITS TAKEN', d.hits], ['LIVES LEFT', d.lives]); if (d.ground) rows.push(['OBJECTS DESTROYED', d.ground]); if (d.air) rows.push(['ENEMY CRAFT DESTROYED', d.air]); }
      const up = (d.news || []).filter((n) => n[2] > n[1]); if (up.length === 1) rows.push(['YOUR ' + up[0][0], 'level ' + up[0][1] + ' \u2192 ' + up[0][2]]); else if (up.length) rows.push(['YOUR SHIP', up.map((n) => n[0] + ' ' + n[1] + '\u2192' + n[2]).join(' \u00b7 ')]);
      return this.frame('<div class="sf-result ' + (d.won ? 'sf-won' : 'sf-lost') + '">' + (d.won ? 'MISSION COMPLETED' : 'MISSION FAILED') + '</div>' +
        '<div class="sf-side-m sf-c">' + esc(d.title) + (d.why ? ' &middot; ' + esc(d.why) : '') + (d.cheat || (d.won && d.help) ? ' &middot; ' + marks({ cheat: d.cheat, help: d.won && d.help }) : '') + '</div>' +
        (d.won ? d.help ? '<p class="sf-next">Won with help, and it counts. The HELP mark goes when you win it without.</p>' : '' : this.aidNext(d)) +
        '<table class="sf-facts sf-stats">' + rows.map((r) => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('') + '</table>' + (this.pilotNews ? this.pilotNews(d.pilot) : '') + (d.won ? '' : this.aidOffer(d)) +
        '<div class="sf-menu-list sf-rowbtns">' + (d.won ? (d.next ? this.btn('next', 'NEXT MISSION', esc(d.nextTitle || ''), 'sf-go sf-first') : '') + this.btn('retry', 'FLY IT AGAIN', d.help ? 'without help' : '', d.next ? '' : 'sf-first') :
          this.btn('retry', 'TRY AGAIN', d.help ? 'with help' : '', 'sf-first') + (d.help ? this.btn('aid:off', 'WITHOUT HELP') : '') + this.btn('brief', 'BRIEFING')) + (SF.clips ? SF.clips.button(this) : '') + this.btn('menu', 'MENU') + '</div>', 'sf-debrief');
    }
  }
  FrontEnd.LEVELS = LEVELS; FrontEnd.drawMap = drawMap; FrontEnd.mapShips = mapShips; FrontEnd.mapLegend = mapLegend; FrontEnd.mapStart = startOf; FrontEnd.mmss = mmss;
  SF.FrontEnd = FrontEnd;
  SF.frontFacts = facts;
})(window);
