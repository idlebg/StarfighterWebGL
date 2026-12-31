// sf_panels.js — small panels over the flight (DOM only, invented): the recipe book (R), the debug refill (Y), and the map
// selector, which lists the maps with the mission that uses them (demo/data/missions.js), Earth maps first. The settings and
// the help texts that were in the H drawer are in sf_options.js and sf_help.js now. What stays here too: the option objects
// the simulation reads, with the original's behaviour as their default, for a page that loads no other file of ours.
(function (root) {
  'use strict';
  const SF = root.SF;
  SF.uiOptions = SF.uiOptions || {};
  for (const k of ['showMe', 'hitDirection', 'pullUpWarn', 'firingMarkers', 'targetInfo', 'impactPipper']) {
    if (SF.uiOptions[k] === undefined) SF.uiOptions[k] = false;
  }
  SF.destructionOptions = SF.destructionOptions || {};
  SF.combatOptions = SF.combatOptions || { fighters: false, sweptHits: false, fittedHitbox: false, hitboxScale: 1, playerDamageScale: 1, shieldRegenScale: 1, fixSurvivalBug: false, missileGuidance: false, hangarRefill: 0, seaTakeoff: false };
  for (const k of ['sweptHits', 'fittedHitbox', 'fixSurvivalBug', 'missileGuidance']) if (SF.combatOptions[k] === undefined) SF.combatOptions[k] = false;
  if (SF.combatOptions.hitboxScale === undefined) SF.combatOptions.hitboxScale = 1;
  if (SF.combatOptions.playerDamageScale === undefined) SF.combatOptions.playerDamageScale = 1;
  if (SF.combatOptions.shieldRegenScale === undefined) SF.combatOptions.shieldRegenScale = 1;
  SF.flightOptions = SF.flightOptions || {};
  for (const k of ['fineControl', 'agileTurn', 'highGrip', 'softBounce']) if (SF.flightOptions[k] === undefined) SF.flightOptions[k] = false;
  SF.assistOptions = SF.assistOptions || {};
  if (SF.assistOptions.autoLevel === undefined) SF.assistOptions.autoLevel = false;
  SF.controlOptions = SF.controlOptions || {};
  for (const k of ['predictiveMouse', 'proStickPad']) if (SF.controlOptions[k] === undefined) SF.controlOptions[k] = false;
  SF.lockOptions = SF.lockOptions || {};
  if (SF.lockOptions.stickyLock === undefined) SF.lockOptions.stickyLock = false;
  for (const k of ['jackpot', 'terraform', 'undermine']) if (SF.destructionOptions[k] === undefined) SF.destructionOptions[k] = false;

  // SF_Mission.h GROUND_* tags (what each object of a mission's ground list does when it is destroyed)
  SF.GROUND_TAGS = ['TARGET', 'MEGA BOMBS', 'BEAM LASER', 'MULTI MISSILES', 'MINES', 'DEFENCE TIMER', 'BLOW UP PREVIOUS',
    'NULL', 'SHIP SHIELD', 'RANDOM AWARD', 'TOGGLE TIMER', 'FEDNET', 'HIDDEN TARGET', 'JAMS SCANNER'];
  SF.missionGround = function (mapName) {
    const D = root.SF_MISSIONS, ids = D && D.byMap[mapName];
    const m = ids && D.missions.find((x) => x.id === ids[0]);
    return m ? m.ground : null;
  };

  // what a recipe brings, in words a player knows
  const BRINGS = [[/^wingpod \+1$/, 'ONE WING POD'], [/^wingpod \+2$/, 'TWO WING PODS'], [/^laser.*/, 'LASER +1'], [/^ATG \+(\d+)$/, '$1 ATG MISSILES'], [/^ATA \+(\d+)$/, '$1 ATA MISSILES'], [/^mega bomb \+(\d+)$/, '$1 MEGA BOMBS'],
    [/^beam laser \+(\d+)$/, 'BEAM LASER +$1'], [/^multi-missile \+(\d+)$/, '$1 MULTI MISSILES'], [/^mines \+(\d+)$/, '$1 MINES'], [/^ECM \+(\d+)$/, '$1 ECM'], [/^(shields|engine|control) \+1$/, (t) => t.toUpperCase()], [/^fast crystals x(\d+)$/, '$1 QUICK CRYSTALS'],
    [/^MEGASHIP.*/, 'THE MEGASHIP, 51 SECONDS'], [/^(shields|engine|control) -1.*$/, (t, w) => w.toUpperCase() + ' -1']];
  const brings = (a) => { for (const [re, by] of BRINGS) if (re.test(a.name)) return a.name.replace(re, by); return a.name.toUpperCase(); };
  SF.recipeWords = brings;
  const NOTES = { wingpod: 'four at the most', performance: '7 is the most', megasetup: 'not while you are the megaship', fastcrystal: 'they come one after the other' };

  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  // ---- R: what crystals make. In flight a short page for the pilot (the flight waits meanwhile): what the next crystal would bring, what every part
  // needs; the whole list of the 21 recipes (SF.CRYSTAL_AWARDS in table order = the order bonus_addpickup tries them) is the page CRYSTALS of the help
  let book = null;
  const headText = () => 'The four places at the bottom of the screen hold your last crystals, the newest on the right. When they match a row, you get what it says and those crystals are used up. ' +
    'An empty place can be any crystal. When two rows match, the upper one counts.';
  function recipeRows() {
    return SF.CRYSTAL_AWARDS.map((a, k) => {
      const icons = a.seq.map((c) => '<i class="sf-gem">' + (c ? SF.crystalSvg(c) : '') + '</i>').join('');
      const nice = k < SF.MAX_NICEAWARDS ? '' : '<span class="sf-tag sf-trap">trap</span>';
      const note = a.fn === 'weapon' && a.p[0] === 0 ? '7 is the most' : a.fn === 'performance' && a.p[0] < 0 ? 'takes a level away' : NOTES[a.fn] || '';
      return '<div class="sf-book-row" data-k="' + k + '"><span class="sf-num">' + (k + 1) + '</span><span class="sf-seq">' + icons + '</span><span class="sf-name" title="' + a.name + '">' + brings(a) + '</span><span class="sf-note">' + note + '</span>' + nice + '</div>';
    }).join('');
  }
  const bugText = () => (SF.crystalOptions.fixBug ? 'A row of four uses all four crystals (page ADVANCED of the options).' : 'As in 1995 a row of four leaves its first crystal in the rack.');
  const gem = (c, cls) => '<i class="sf-gem' + (cls || '') + '">' + (c ? SF.crystalSvg(c) : '') + '</i>';
  // what the next crystal of a colour would do to this rack: the recipe that fires, or null
  function next(rack, c) { const k = SF.rackAddPickup(rack.slice(), c, false); return k >= 0 ? SF.CRYSTAL_AWARDS[k] : null; }
  SF.nextCrystal = next;
  function bookHtml() {
    const app = SF.app, H = SF.hangar, R = SF.shipRecipes, b = app && app.game && app.game.bonus, P = app && app.ship && app.ship.perf, rack = b ? b.pickups.slice() : [0, 0, 0, 0], W = (P && P.weapons) || [], fill = {}, xp = !!(b && b.xp && SF.hangarOptions && SF.hangarOptions.crystalXp && H);
    if (xp) for (const q of H.bars(b.home || app.ship.normalPerf || P, b.xp)) if (q.need > 0) fill[H.FILLS[q.crystal]] = q.need - q.have + ' more ' + SF.CRYSTAL_NAMES[q.crystal].toLowerCase();
    const now = [1, 2, 3, 4, 5, 6, 7, 8].map((c) => { const a = next(rack, c), bad = !!a && /trap/.test(a.name); return '<div class="sf-nx' + (a ? bad ? ' sf-bad' : ' sf-good' : '') + '">' + gem(c) + '<span>' + (a ? brings(a) : '\u2013') + '</span></div>'; }).join('');
    const row = (k, name, v) => { const r = R.recipes(k)[0], n = r ? R.lit(r.seq, rack) : 0; return '<div class="sf-nr"><b>' + name + '</b><i class="sf-lv">' + v + '</i><small>' + (fill[k] || '') + '</small><span class="sf-gems">' + (r ? r.seq.filter(Boolean).map((c, i) => gem(c, i < n ? ' sf-lit' : '')).join('') : '') + '</span></div>'; };
    const L = (n) => (n | 0), left = row('laser', 'LASER', L(W[0])) + row('shields', 'SHIELDS', L(P && P.shields)) + row('engine', 'ENGINE', L(P && P.engine)) + row('control', 'CONTROL', L(P && P.control)) + row('pods', 'WING PODS', L(app && app.ship && app.ship.pods)) + row('ecm', 'ECM', L(W[7]));
    const right = row('atg', 'ATG  against the ground', L(W[1])) + row('ata', 'ATA  against fighters', L(W[2])) + row('bomb', 'MEGA BOMBS', L(W[3])) + row('beam', 'BEAM LASER', L(W[4])) + row('multi', 'MULTI MISSILES', L(W[5])) + row('mine', 'MINES', L(W[6])), D = SF.CRYSTAL_AWARDS, line = (k) => '<span class="sf-gems">' + D[k].seq.filter(Boolean).map((c) => gem(c)).join('') + '</span>';
    return '<div class="sf-book-head"><b>CRYSTALS</b><span class="sf-book-close"><kbd>' + (SF.keymap.fingers ? 'TAP' : SF.keymap.label('recipes')) + '</kbd> back to the flight</span></div>' +
      '<div class="sf-book-rack"><span>YOUR LAST FOUR</span>' + rack.map((c) => gem(c, c ? ' sf-lit' : '')).join('') + '<small>the newest on the right</small></div>' +
      '<h4>IF YOU CATCH THIS ONE NEXT</h4><div class="sf-nxt">' + now + '</div>' +
      '<h4>WHAT CRYSTALS MAKE <small>catch them in this order, one after the other</small></h4><div class="sf-two"><div>' + left + '</div><div>' + right + '</div></div>' +
      '<div class="sf-two sf-odd"><div><div class="sf-nr"><b>THE MEGASHIP</b><i class="sf-lv"></i><small>51 seconds</small>' + line(17) + '</div></div><div class="sf-traps">' + [18, 19, 20].map((k) => '<span>' + line(k) + brings(D[k]) + ' \u00b7 A TRAP</span>').join('') + '</div></div>' + (xp ? '<p>Every crystal also counts by its colour, in any order: \u201c2 more red\u201d brings the next level. A dark one helps the weakest part.</p>' : '');
  }
  // the page is up: the flight stands still behind it, like behind the map
  function toggleBook(on) {
    const app = SF.app; if (!book) { book = el('div'); book.id = 'sf-recipes'; document.body.appendChild(book); }
    on = typeof on === 'boolean' ? on : !book.classList.contains('sf-on'); if (on) book.innerHTML = bookHtml(); book.classList.toggle('sf-on', on); if (app) { app.still = on; if (!on && app.input && app.input.release) app.input.release(); if (!on && app.retake) app.retake(); }
  }

  function say(t) { const app = SF.app; if (app && app.ui) app.ui.toast(t, 1.6); }

  // invented debug (Y): shields to the maximum and every ammo pool to at least a working amount
  function refill() {
    const app = SF.app, sh = app && app.ship;
    if (!sh || sh.shields <= 0) return;
    sh.shields = sh.maxShields;
    const W = sh.perf.weapons, MIN = { 1: 20, 2: 20, 3: 10, 4: 500, 5: 10, 6: 10, 7: 10 };
    for (const k in MIN) if (W[k] < MIN[k]) W[k] = MIN[k];
    say('REFILL (debug)');
  }

  // ---- map selector: Earth maps first (the demo's models are the Earth set), each with its mission
  function relabelMaps() {
    const sel = document.getElementById('mapsel'), D = root.SF_MISSIONS;
    if (!sel || !D || !root.SF_MAP_INDEX) return;
    const cur = sel.value, info = (n) => SF.allMaps().find((m) => m.name === n) || {};
    const first = ['ACADEMY1_BLNKBLNK', 'EARTH1_E_11E_11', 'ACADEMY1_M_09M_09'];      // the default map (sf_main.js DEFAULT_MAP) leads
    const rank = (n) => (first.includes(n) ? first.indexOf(n) : info(n).graphics === 'EARTH' ? 3 : info(n).graphics === 'EARTH2' ? 4 : 5);
    const opts = Array.prototype.slice.call(sel.options);
    opts.sort((a, b) => (rank(a.value) - rank(b.value)) || (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
    for (const o of opts) {
      const ids = D.byMap[o.value], m = ids && D.missions.find((x) => x.id === ids[0]);
      // the map name first (type-ahead in the focused select finds a map by name)
      o.textContent = o.value + ' [' + (info(o.value).graphics || '?') + ']' + (m ? ' — ' + m.id + ' ' + m.title : '');
      sel.appendChild(o);
    }
    sel.value = cur;
  }

  function init() {
    relabelMaps();
  }
  SF.panels = { toggleBook, bookOn: () => !!(book && book.classList.contains('sf-on')), refill, recipeRows, headText, bugText };
  root.addEventListener('sf-ready', () => setTimeout(init, 0));
})(window);
