// sf_panels.js — M6 panels (DOM only; the whole UI here is invented): the H drawer gets tabs (CONTROLS, DIRECTOR'S
// CUT, HOW IT WORKS), R opens the recipe book, Y refills (debug), and the map selector lists the maps with the
// mission that uses them (demo/data/missions.js), Earth maps first. The director's-cut switches are the options the
// simulation reads: SF.crystalOptions.fixBug, SF.destructionOptions.{jackpot, terraform, undermine},
// SF.uiOptions.showMe. Defaults = the original game.
(function (root) {
  'use strict';
  const SF = root.SF;
  SF.uiOptions = SF.uiOptions || { showMe: false };
  SF.destructionOptions = SF.destructionOptions || {};
  for (const k of ['jackpot', 'terraform', 'undermine']) if (SF.destructionOptions[k] === undefined) SF.destructionOptions[k] = false;

  // SF_Mission.h GROUND_* tags (what each object of a mission's ground list does when it is destroyed)
  SF.GROUND_TAGS = ['TARGET', 'MEGA BOMBS', 'BEAM LASER', 'MULTI MISSILES', 'MINES', 'DEFENCE TIMER', 'BLOW UP PREVIOUS',
    'NULL', 'SHIP SHIELD', 'RANDOM AWARD', 'TOGGLE TIMER', 'FEDNET', 'HIDDEN TARGET', 'JAMS SCANNER'];
  SF.missionGround = function (mapName) {
    const D = root.SF_MISSIONS, ids = D && D.byMap[mapName];
    const m = ids && D.missions.find((x) => x.id === ids[0]);
    return m ? m.ground : null;
  };

  const SWITCHES = [
    { obj: () => SF.crystalOptions, key: 'fixBug', label: 'Fix the 4-crystal bug',
      note: 'Original: after a 4-crystal recipe the first crystal of it stays in the rack (bonus_addpickup), so repeating it costs 3. On: all four are used.' },
    { obj: () => SF.destructionOptions, key: 'jackpot', label: 'Hidden destroy-order jackpot',
      note: 'Inert in the final build (check_bonus_earth_land_graphics is only wired into the gun, arch tower and tree cases, so it can never complete): destroy a gun, a SAM base 3, an office block, then a tower office, in this order with no tree, arch tower or other tracked object destroyed in between (debris counts), for 4 parachute awards and a crystal fountain. Earth land maps.' },
    { obj: () => SF.destructionOptions, key: 'terraform', label: 'Terraform mode',
      note: 'Your lasers raise the ground instead of digging it (undent_ground: in the code, never called).' },
    { obj: () => SF.uiOptions, key: 'showMe', label: 'Show all bonuses (SHOW ME)',
      note: 'The pilot-name cheat: the tactical map (M) always marks the mission\'s targets; with this on it marks every other object of its ground list too (destroyed ones included, as the original does). In a mission their effects run (weapons, timers, chains); in free roam they do nothing.' },
    { obj: () => SF.destructionOptions, key: 'undermine', label: 'Foundation undermining',
      note: 'Antigravity\'s idea, not in the original: a building collapses when the ground around it sinks 6 or more steps.' },
  ];

  const HOW = [
    ['The world', 'The original maps byte for byte (H_MAP heights, P_MAP objects, S_MAP ground texture tiles), wrapping every 256 cells. Heights come from find_height (Collision.s), which counts the cross term twice, as the game did. The sim runs at the original 25 frames a second; drawing interpolates.'],
    ['Flight', 'ship_control (Ship_Control.c): the joypad ramp, bank-to-turn, drag, gravity that slows a climb and speeds a dive, the 256 minimum speed and the 124-cell ceiling. check_shippy_collision reflects you off hills and digs the ground; a steep hit at speed kills.'],
    ['Carving', 'dent_ground (Explosion.c): a dig lowers the cell, then every neighbour more than 16 steps higher collapses by the excess, depth first, down to the floor at 17. Anything standing on a dug cell above the floor blows up (objects on floor-level cells can\'t be dug out). One random draw per call.'],
    ['Destruction', 'static_explode with the hit counters, boxes and nodes of the graphics files and the recipes of Graphics_Set.c: explosion styles, rubble, sections that fly off towers, debris bits that dig and knock (Bit_Control.c), and chain reactions along links and pipes 2 to 9 frames apart (explosion_update).'],
    ['Crystals', 'Dropped from the explosion nodes of a model (guaranteed or 1 in 8) and from section debris. bonus_addpickup shifts each crystal into the 4-slot rack and fires the first of the 21 recipes that matches, right-aligned (R shows the book). Fast crystals (set by a recipe) are fed in, the megaship timer runs and parachutes drop (1 in 2048 a frame, not in space) in status_updatestatus; the megaship itself comes from a recipe or a parachute.'],
    ['Weapons', 'Weapons.c: ATG / ATA missiles steer with target_finder, the mega bomb falls and its blast is 9 passes of bits, mines home on an enemy ship, wing pods fly in formation and fire one at a time, the beam laser is 32 linked laser segments that corkscrew onto the lock. ECM destroys every missile and mine in the air, yours too.'],
    ['Enemy fire', 'ground_update (Ground_Control.c): every gun, SAM site and hangar within 16 object cells rolls each frame against the mission\'s difficulty. Guns fire on alternate frames with aim_laser (it leads you), one SAM per 8 frames, hangars launch fighters (not ported: their hangars are empty here).'],
    ['Hits', 'armcol_collisioncheck (SF_ARMLink.s) pairs lasers and ships along the x-sorted lists. A laser costs type + 1 + type shields; lethal hits get a 1-in-4 survival roll whose test reads the damage state instead of its counter (a bug kept). Missiles do 30, with a 1-in-4 near miss. Downgrades use a table that is one entry off. Shields regenerate 1 every 8 frames (war_updatemissionships).'],
    ['Lock-on', 'Decided while the frame is drawn (draw_land, Plot_Graphic.s): the object nearest the vertical centre line inside a cone in front of the camera, from what the previous frame drew. ATG locks ground objects (even clouds and trees), ATA ships and parachutes, BEAM both. The brackets show the target the game decided; the original drew its outline only on a target drawn as a model that frame, so clouds, the fountain and far ships have brackets here that it never showed.'],
    ['Death', 'explode_ship: up to 5 sections fly off and 5 passes of debris; the wreck keeps bursting for 32 frames (Update_Frame.c). 64 frames later STATUS_CRASHED puts a new ship 2 cells above the crash point. 3 lives, one more every 250,000 points.'],
    ['Randomness', 'arm_random is ported exactly and every function draws it in the original order, so the same inputs give the same game. Looks, sounds and particles use their own random numbers.'],
    ['Invented', 'Everything you see and hear: models, textures, sky, effects, sound, HUD, the key letters (the controls are the original\'s, B for the ECM button included; F, Q/E, Ctrl, Z, 1-8 and Y are extras); the menus, briefings and the mothership\'s look; the game-over restart of free roam; the director\'s cut. Enemy fighters, wingmen, vehicles, satellites and space are later runs.'],
    ['Missions', 'From the menu a mission runs as the original\'s: control_startmission counts what must be destroyed or defended, the camera zooms in (STATUS_ZOOMIN), every object of the mission\'s ground list carries a tag (target, weapon bonus, timer, chain, defences), and status_updatestatus decides when it is completed or failed. The mothership flies her route with big_ship_control at a fixed speed; her collision boxes include a docking bay that is open to the rear. Fly in and update_docking pulls the fighter onto its spot in 16 frames; FIRE launches. Shooting her 16 times and more risks a mutiny. The first two missions are built; free roam flies any map without objectives.'],
  ];

  const NOTES = {
    wingpod: 'refused with 4 pods', weapon: '', performance: 'refused at 7', fastcrystal: 'sets the count (traps can fire)',
    megasetup: 'ignored while the megaship flies',
  };

  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  function installDrawer() {
    const drawer = document.getElementById('ui-drawer');
    if (!drawer || drawer._tabs) return;
    drawer._tabs = true;
    const controls = el('div', 'sf-pane sf-on');
    while (drawer.firstChild) controls.appendChild(drawer.firstChild);
    const bar = el('div', 'sf-tabs');
    const panes = { controls };
    const dc = el('div', 'sf-pane');
    for (const s of SWITCHES) {
      const row = el('label', 'sf-switch');
      const cb = el('input'); cb.type = 'checkbox'; cb.tabIndex = -1;
      cb.checked = !!s.obj()[s.key];
      cb.addEventListener('change', () => { s.obj()[s.key] = cb.checked; cb.blur(); say(s.label.toUpperCase() + ' ' + (cb.checked ? 'ON' : 'OFF')); });
      cb._sync = () => { cb.checked = !!s.obj()[s.key]; };
      row.appendChild(cb);
      row.appendChild(el('span', 'sf-switch-label', s.label));
      row.appendChild(el('div', 'sf-switch-note', s.note));
      dc.appendChild(row);
    }
    dc.appendChild(el('div', 'ui-drawer-title', 'DEBUG'));
    dc.appendChild(el('div', '', '<b>1-8</b> feed a crystal &middot; <b>Y</b> refill shields and ammo &middot; <b>F4</b> god mode &middot; <b>R</b> recipe book'));
    panes.cut = dc;
    const how = el('div', 'sf-pane sf-how');
    for (const [t, p] of HOW) { how.appendChild(el('div', 'ui-drawer-title', t.toUpperCase())); how.appendChild(el('p', '', p)); }
    panes.how = how;
    for (const [k, label] of [['controls', 'CONTROLS'], ['cut', 'DIRECTOR\'S CUT'], ['how', 'HOW IT WORKS']]) {
      const b = el('button', 'sf-tab' + (k === 'controls' ? ' sf-on' : ''), label);
      b.type = 'button'; b.tabIndex = -1;
      b.addEventListener('click', () => {
        for (const x of bar.children) x.classList.toggle('sf-on', x === b);
        for (const pk in panes) panes[pk].classList.toggle('sf-on', pk === k);
        if (k === 'cut') for (const cb of dc.querySelectorAll('input')) cb._sync();
        b.blur();
      });
      bar.appendChild(b);
    }
    drawer.appendChild(bar);
    for (const pk in panes) drawer.appendChild(panes[pk]);
    const st = document.getElementById('ui-drawer-status');   // the status line shows on every tab
    if (st) drawer.appendChild(st);
  }

  // ---- R: the recipe book (SF.CRYSTAL_AWARDS in table order = the order bonus_addpickup tries them)
  let book = null;
  function buildBook() {
    book = el('div', '', '');
    book.id = 'sf-recipes';
    const head = el('div', 'sf-book-head',
      '<b>RECIPE BOOK</b> &middot; the rack holds the crystals not yet used, newest on the right; a blank slot matches anything; the first ' +
      'recipe in this order that matches fires and its crystals are used, even when the award is refused (a 4-crystal recipe leaves its first, see below). ' +
      '<span class="sf-book-close">[R] close</span>');
    book.appendChild(head);
    const rack = el('div', 'sf-book-rack');
    book.appendChild(rack);
    const list = el('div', 'sf-book-list');
    SF.CRYSTAL_AWARDS.forEach((a, k) => {
      const row = el('div', 'sf-book-row');
      row.dataset.k = k;
      const icons = a.seq.map((c) => '<i class="sf-gem">' + (c ? SF.crystalSvg(c) : '') + '</i>').join('');
      const nice = k < SF.MAX_NICEAWARDS ? '<span class="sf-tag">parachute</span>' : '<span class="sf-tag sf-trap">trap</span>';
      const note = a.fn === 'weapon' && a.p[0] === 0 ? 'refused at level 7' : a.fn === 'performance' && a.p[0] < 0 ? 'refused at 1 or less' : NOTES[a.fn] || '';
      row.innerHTML = '<span class="sf-num">' + (k + 1) + '</span><span class="sf-seq">' + icons + '</span><span class="sf-name">' +
        a.name + '</span><span class="sf-note">' + note + '</span>' + nice;
      list.appendChild(row);
    });
    book.appendChild(list);
    book.appendChild(el('div', 'sf-book-foot', ''));
    document.body.appendChild(book);
  }
  function refreshBook() {
    if (!book || !book.classList.contains('sf-on')) return;
    const app = SF.app, b = app && app.bonus;
    const rack = book.querySelector('.sf-book-rack'), foot = book.querySelector('.sf-book-foot');
    const ids = b ? b.pickups : [0, 0, 0, 0];
    rack.innerHTML = 'RACK ' + ids.map((c) => '<i class="sf-gem">' + (c ? SF.crystalSvg(c) : '') + '</i>').join('');
    for (const r of book.querySelectorAll('.sf-book-row')) r.classList.toggle('sf-last', b && +r.dataset.k === b.lastAward);
    foot.innerHTML = 'The 4-crystal leftover bug is <b>' + (SF.crystalOptions.fixBug ? 'FIXED (director\'s cut)' : 'ON (original)') +
      '</b>. Fast crystals: ' + (b ? b.fastCrystals : 0) + ' &middot; megaship: ' + (b ? b.megaShip : 0) + ' x 32 frames.';
  }
  function toggleBook() {
    if (!book) buildBook();
    book.classList.toggle('sf-on');
    refreshBook();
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
    const cur = sel.value, info = (n) => root.SF_MAP_INDEX.find((m) => m.name === n) || {};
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

  function onKey(e) {
    if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) return;
    if (e.repeat) return;
    if (e.code === 'KeyR') toggleBook();
    else if (e.code === 'KeyY') refill();
  }

  function init() {
    installDrawer();
    relabelMaps();
    root.addEventListener('keydown', onKey);
    setInterval(refreshBook, 250);
  }
  SF.panels = { toggleBook, refill };
  root.addEventListener('DOMContentLoaded', () => setTimeout(init, 0));
})(window);
