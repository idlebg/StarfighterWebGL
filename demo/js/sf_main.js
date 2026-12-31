// sf_main.js — boot, map loading/switching, game loop wiring, cameras/views, HUD, audio, FX, debug keys.
(function (root) {
  'use strict';
  const SF = root.SF;
  const DEFAULT_MAP = 'ACADEMY1_BLNKBLNK';       // T/1 Rookies Start Here: the original's first mission
  const FIRST_MAPS = ['ACADEMY1_BLNKBLNK', 'EARTH1_E_11E_11', 'ACADEMY1_M_09M_09'];

  const app = SF.app = {
    world: null, terrain: null, objects: null, ship: null, ctrl: null, chase: null, free: null,
    mode: 'flight',        // 'flight' | 'free' (debug free-fly camera)
    cam: 'chase',          // 'chase' | 'cockpit'
    top: false,            // top-down map view
    loading: false, debug: false, time: 0,
    lasers: null,          // SF.LaserList (sf_weapons.js), sim state on the 25 Hz tick
    debugFeed: [],         // crystals queued by the debug keys 1..8
    terrainMs: 0, terrainRect: null,   // cost / size of the last terrain update (F3)
    // phase 2, the front end (sf_frontend.js): what is being flown, and the states in which the sim stands still
    session: null,         // null (menu) | { kind: 'free' } | { kind: 'mission', id } | { kind: 'battle', cfg }
    watching: false,       // a battle without a player: the keys of the 'battle' context go to sf_battle_page.js
    attract: false,        // the menu is up over the world: a slow camera flight, no ship, no HUD
    paused: false,         // the pause menu
    ended: false,          // mission completed / failed: the debrief is up
    still: false,          // a part of the page holds the time (the photo mode)
    wingmen: 0,            // friends who take orders now (sf_orders.js): the keys of the 'wing' context are live
  };
  // what the events look like: blasts, lasers, trails, the air, lava (sf_effects.js)
  const { MINE, sceneOf, shipEvents, onBurn, laserEvents, destrEvents, arsenalEvents, combatEvents, fighterEvents, missionEvents, drawLasers, lavaFx, airFx, burning, contrails } = app.effects = SF.Effects(app, { say, endMission });

  function $(id) { return document.getElementById(id); }
  function status(text, isError) {
    const el = $('msg'); el.textContent = text || ''; el.style.display = text ? 'block' : 'none';
    el.classList.toggle('error', !!isError);
  }
  function say(text, ticks) {
    if (app._mute) return;                             // a battle is being watched: nobody is told what a pilot would want to know
    if (app.ui) app.ui.toast(text, (ticks || 40) / SF.TICK_HZ);
    else app.hud.message(text, ticks || 40);
  }

  function boot() {
    if (!root.THREE) { status('three.js failed to load (demo/vendor/three.min.js)', true); return; }
    if (!root.SF_MAP_INDEX) { status('maps/index.js missing - run: python tools/export_maps.py', true); return; }
    if (!SF.COS) { status('js/sf_tables.js missing - run: python tools/export_tables.py', true); return; }
    const CELL = SF.CELL;
    const canvas = $('view');
    const renderer = app.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    // every picture is made in linear light and turned into the screen's own by the last pass (sf_post.js): with three's default each shader is built twice,
    // once for the screen (never used) and once for our own picture
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setPixelRatio(SF.gfx.ratio(SF.gfx.quality.id));
    const scene = app.scene = new THREE.Scene();
    // three's own lights only light the debug materials (object markers); the look is in SF.gfx shaders
    scene.add(new THREE.HemisphereLight(0xdcecff, 0x5a4a35, 1.1));
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
    sun.position.set(0.55, 0.75, -0.35);
    scene.add(sun);
    // the quality is known before anything is made. (Everything used to be made for HIGH first and for LOW a moment later: the smoke was marched twice, shadow maps and pictures were asked for twice)
    SF.gfx.quality = SF.gfx.presets[firstQuality(new URLSearchParams(root.location.search))] || SF.gfx.quality;
    SF.gfx.init(renderer, scene);

    app.persp = new THREE.PerspectiveCamera(70, 1, 0.02 * CELL, SF.ATMOS.FOG_FAR + 40);
    app.persp.rotation.order = 'YXZ';
    app.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000 * CELL);
    app.ortho.up.set(0, 0, 1);                      // north (+y = scene +Z) up, east (+x = scene -X) right

    app.shipMesh = SF.buildFighter();
    scene.add(app.shipMesh);
    // top view marker for the ship (invented)
    const mg = new THREE.ConeGeometry(2.2 * CELL, 6 * CELL, 3); mg.rotateX(-Math.PI / 2);
    app.topMarker = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ color: 0xffe14a }));
    app.topMarker.rotation.order = 'YXZ'; app.topMarker.visible = false;
    scene.add(app.topMarker);
    app.fx = new SF.FX(scene);
    app.scatter = new SF.Scatter(scene);
    SF.gfx.noReflect = [];      // the cockpit, below; what grows close by (sf_flora.js)
    SF.gfx.onQuality = (Q) => { app.resScale = 1; app.renderer.setPixelRatio(SF.gfx.ratio(Q.id)); SF.gfx.ladder.reset(Q.id, app.sceneRunning || app.freeze); if (app.patch) app.patch.setStep(Q.patch); resize(); };
    app.audio = new SF.AudioEngine();
    app.ui = SF.UI ? new SF.UI() : null;
    app.minimap = SF.Minimap ? new SF.Minimap() : null;
    app.debris = new SF.DebrisView(scene);
    app.weapons = new SF.WeaponView(scene);
    app.bigships = new SF.BigShipView(scene);          // mission mode: the mothership and other big ships
    app.crafts = new SF.CraftView(scene);              // satellites, trucks and tanks
    app.fighterView = new SF.FighterView(scene);       // the enemy fighters and their wreckage (phase 3a)
    app.patch = new SF.TerrainPatch(scene); app.patch.setStep(SF.gfx.quality.patch);
    app.cockpit = new SF.Cockpit(scene); SF.gfx.noReflect.push(app.cockpit.group);
    app.visor = SF.Visor ? new SF.Visor() : null;      // the other looks of the view from inside (T-053)

    app.input = new SF.Input(root);
    app.ctrl = new SF.PlayerControls();
    app.chase = new SF.SmoothCam(); app.pose = new SF.RenderPose();      // the rendered camera and ship pose (view only)
    app.mouse = new SF.MouseFlight(); app.assist = SF.FlightAssist ? new SF.FlightAssist() : null; app.pad = { next: false, lookX: 0, lookY: 0, stick: false, x: null, y: null, mute: true };
    app.steer = new SF.Steer();
    const learn = () => { app.oldKeys = SF.keymap ? SF.keymap.asDefaults(app.input) : app.input; if (app.ui) app.ui.refreshKeys(); };
    learn(); if (SF.keymap) SF.keymap.onChange(learn);
    app.hud = new SF.Hud($('flight'));
    app.loop = new SF.Loop(() => tick(), (a, ms, real) => render(a, ms, real));
    app._s = { x: 0, y: 0, z: 0, h: 0, pi: 0, r: 0 }; app._c = { x: 0, y: 0, z: 0, h: 0, pi: 0, r: 0 }; app._p = { x: 0, y: 0, z: 0 };
    app._v = { pos: new THREE.Vector3(), fwd: new THREE.Vector3(), wl: new THREE.Vector3(), wr: new THREE.Vector3(),
      pwl: new THREE.Vector3(), pwr: new THREE.Vector3(), hasPrev: false, tmp: new THREE.Vector3() };

    // the mouse: a click on the picture takes the stick (pointer lock; where the browser refuses it, the cursor's offset
    // from the centre steers), then left = fire, right = look around, wheel = next weapon; Esc lets go. Free camera: look
    const M = app.mouse, playing = () => app.mode === 'flight' && !app.watching && !app.top && !(app.ui && app.ui.mapOpen) && !app.loading && !app.attract && !app.paused && !app.ended;
    const lock = () => {
      const fall = () => { if (observing()) return; if (playing() && !M.on) { M.engage(app.ship, false); if (app.ui) app.ui._dismissPrompt(); say('THE MOUSE STEERS  ·  ESC LETS IT GO'); } };
      if (!canvas.requestPointerLock) { fall(); return; }
      let p; try { p = canvas.requestPointerLock({ unadjustedMovement: true }); } catch (e) { p = null; }
      if (p && p.catch) p.catch(() => { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(fall); });
    };
    // the mouse flew before the map, the menu or a loading screen came: it flies on by itself, without another click on the picture. After Esc a browser
    // refuses the lock for a good second, so it is asked for a few times; if it stays with no, one line says what to do (app._hand: how he flew last)
    app.retake = () => {
      const how = app._hand; if (!how || M.on || app._retaking || !playing()) return; if (how === 'free' || !canvas.requestPointerLock) { M.engage(app.ship, false); return; }
      let n = 0; const end = () => { app._retaking = false; }, again = () => { if (++n < 8) root.setTimeout(go, n % 2 ? 0 : 450); else { end(); if (playing() && !M.on) say('CLICK TO FLY WITH THE MOUSE', 60); } };
      const go = () => { if (!playing() || M.on) { end(); return; } app._retaking = true; let p; try { p = n % 2 ? canvas.requestPointerLock() : canvas.requestPointerLock({ unadjustedMovement: true }); } catch (e) { p = null; } if (p && p.then) p.then(end, again); else root.setTimeout(end, 600); }; go();
    };
    const observing = () => !!(app.observer && app.observer.on && app.watching && !app.paused && !app.attract && !app.ended && !app.loading);
    canvas.addEventListener('mousedown', (e) => {
      if (observing()) { if (document.pointerLockElement !== canvas) lock(); app.observer.click(e.button, document.pointerLockElement === canvas); return; }
      if (app.mode === 'free') { if (!app.top) lock(); return; }
      if (!playing()) return;
      if (!M.on) { if (e.button === 0) lock(); return; }
      if (e.button === 0) M.left = true; else if (e.button === 2) M.right = true;
    });
    document.addEventListener('mouseup', (e) => { if (e.button === 0) M.left = false; else if (e.button === 2) M.right = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { if (observing()) { e.preventDefault(); app.observer.wheel(e.deltaY); } else if (M.on) { e.preventDefault(); if (Math.abs(e.deltaY) > 2) M.wheel = 1; } }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      const on = document.pointerLockElement === canvas;
      if (observing()) { if (!on && performance.now() > (app._noPause || 0)) pause(); return; }      // (the observer's mouse: Esc lets it go and opens the menu, as in flight)
      if (on && app.mode === 'flight') { M.engage(app.ship, true); if (app.ui) app.ui._dismissPrompt(); }
      else if (!on && M.locked) {
        M.release();
        // Esc ends the pointer lock without a key event: in a game that is the pause menu
        if (performance.now() > (app._noPause || 0) && !closeTop() && playing()) pause();
      }
    });
    document.addEventListener('pointerlockerror', () => { if (playing() && !M.on && !app._retaking) M.engage(app.ship, false); });
    document.addEventListener('mousemove', (e) => {
      M.cx = (e.clientX / root.innerWidth) * 2 - 1; M.cy = (e.clientY / root.innerHeight) * 2 - 1;
      if (observing()) app.observer.look(e.movementX, e.movementY, document.pointerLockElement === canvas, e.buttons);
      else if (app.mode === 'free') { if (document.pointerLockElement === canvas && app.free) app.free.look(e.movementX, e.movementY); } else if (M.on && (M.locked || M.right)) M.move(e.movementX, e.movementY, app.ctrl.invertPitch);
    });
    root.addEventListener('blur', () => { M.left = M.right = false; if (playing() && performance.now() > (app._noPause || 0)) root.setTimeout(() => { if (playing() && document.hasFocus && !document.hasFocus()) pause(); }, 120); });      // (Alt+Tab in a fight: the game waits)
    const unlock = () => app.audio.unlock();
    root.addEventListener('mousedown', unlock);
    root.addEventListener('keydown', unlock);
    root.addEventListener('keydown', onKey);
    root.addEventListener('resize', resize);
    loadOptions(); applyOptions(); resize();
    setDebug(false);

    const sel = $('mapsel');
    const names = SF.allMaps().map(m => m.name);
    for (const n of FIRST_MAPS.concat(names.filter(n => !FIRST_MAPS.includes(n)))) {
      const o = document.createElement('option'); o.value = n;
      const info = SF.allMaps().find(m => m.name === n);
      o.textContent = n + (info ? '  [' + info.graphics + ']' : '');
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => { setMap(sel.value); sel.blur(); });
    const qs = new URLSearchParams(root.location.search);
    const q = qs.get('map') || (root.location.hash || '').replace(/^#/, '');
    const sceneName = qs.get('scene'); app.freeze = qs.has('freeze');
    app.hudQ = qs.get('hud'); app.atQ = qs.get('at');      // ?hud=new / old: the display from behind, for captures
    if (qs.get('hud') === '0') document.body.classList.add('sf-photo');      // ?hud=0: the picture alone (captures for banners)
    app.lookQ = qs.get('look'); if (qs.get('cam') === 'cockpit') app.cam = app.camQ = 'cockpit';                      // ?look=glass|clean|tactical|slim|cabin&cam=cockpit: for captures
    app.gradeQ = SF.GRADES && SF.GRADES[qs.get('grade')] ? qs.get('grade') : null;                // ?grade=natural|cinematic: for captures
    if (sceneName) app.scripted = true; if (sceneName || app.gradeQ) applyOptions();
    SF.gfx.onQuality(SF.gfx.quality);
    if (app.ui) { app.ui.onControls = openControls; app.ui.onFullscreen = fullscreen; }
    document.addEventListener('fullscreenchange', fullscreenKeys);
    const sc0 = sceneName && SCENES[sceneName] ? SCENES[sceneName] : null, sceneMap = sc0 ? sc0.map : null;
    app.front = SF.FrontEnd ? new SF.FrontEnd(frontHooks()) : null;
    app.battle = new SF.BattlePage(app, { setMap, setMode, setTop, say, pause, tip, events, settled });
    app.keeper = new SF.ShipKeeper();                  // the pilot's own ship (sf_hangar.js)
    root.addEventListener('pagehide', () => app.keeper.sync());
    app.hints = new SF.Hints();                        // what a new pilot has to be told once (sf_hints.js)
    app.api = { say, pause, halt, setView, setOption, begin, endMission, resize, render: (a, ms) => render(a, ms), tick: () => tick(), endFlight, missionHud, photo, keepPicture, prepare: (name) => switchOver.go(name), backdrop: (name, id) => setMap(name, { quiet: true, fresh: true, soft: true, mission: id ? SF.missionById(id) : null }) };      // what the parts of the page may use
    SF.callParts('boot', app);
    app.observer = SF.Observer ? new SF.Observer(app, { say, pause }) : null;      // the free camera of a watched battle (T-054)
    // ?scene=, ?map= / #MAP and ?mission=T/1 start straight in the air, as before the menu existed (tests,
    // screenshots, shared links); everything else opens on the title menu over the default map
    // (?battle= is looked at first: its map= is the battle's)
    const mid = qs.get('mission'), mdata = mid && SF.missionById ? SF.missionById(mid) : null, battle = !sceneName && app.front && SF.battleFromQuery ? SF.battleFromQuery(root.location.search) : null;
    if (app.scripted) SF.gfx.handOver([app.scatter, app.visor, app.ui, app.minimap]); else SF.shaders.want([SF.gfx.air.mNoise]);      // (the noise of the clouds: whoever hands the rest over draws with it at once)
    // the picture that stood there before the scripts (index.html, sf_splash.css): its words go now, the picture when the first world is up
    const splash = $('sf-splash'), away = () => { if (splash) splash.remove(); }; if (splash) splash.classList.add('sf-quiet'); if (battle) away();
    if (battle) SF.startBattle(battle, { link: true });
    else if (sc0 || names.includes(q) || mdata || !app.front) {
      const m = sc0 ? (sc0.mission ? SF.missionById(sc0.mission) : null) : mdata;
      app.session = m ? { kind: 'mission', id: m.id } : { kind: 'free' };
      setMap(sceneMap || (m ? m.map : names.includes(q) ? q : DEFAULT_MAP), { mission: m, fresh: true, fighters: !!(sc0 && sc0.fighters) }).then(() => { away(); sessionStarted(); if (sceneName) runScene(sceneName); });
    } else {
      app.attract = true;
      if (app.firstVisit) app.front.show('first'); else app.front.show('title');      // the first start asks CLASSIC or MODERN once
      const up = app.front.nextUp(); canvas.style.opacity = '0'; setMap(up ? up.map : DEFAULT_MAP, { quiet: true, fresh: true, mission: up }).then(() => { canvas.style.transition = 'opacity 1.1s ease'; canvas.style.opacity = '1'; root.setTimeout(away, 1300); });      // the menu is there at once, the world comes up behind it
    }
    app.loop.start();
  }

  // the quality a visit begins with: the address, what was chosen last, else LOW (what this device could do says sf_fit.js); a scripted scene without a word about it: null, the pictures' own default
  function firstQuality(qs) {
    let q = qs.get('quality'); if (qs.get('scene')) return SF.gfx.presets[q] ? q : null; if (!q) { try { q = root.localStorage.getItem('idleStarF.quality'); } catch (e) { q = null; } } return SF.gfx.presets[q] ? q : SF.optionDefault('quality');
  }

  // ---- battles (sf_battle_page.js). cfg: SF.battleConfig, o: { idle (started by the menu's idle count), link (from the address) }
  SF.startBattle = (cfg, o) => app.battle.start(cfg, o);
  function endFlight() { if (app._inFlight) { app._inFlight = false; SF.callParts('stop', app); } }
  function toMenu() {
    endFlight(); app.still = false; app.keeper.stop(); app.paused = false; app.ended = false; app.attract = true; app.session = null; if (app.battle) app.battle.stop();
    if (app.ui && app.ui.mapOpen) app.ui.toggleMap();
    app.mode = 'flight'; if (app.top) setTop(false);
    document.body.classList.remove('sf-mission');
    if (history.replaceState) history.replaceState(null, '', root.location.pathname + root.location.search);
  }

  // ---- the front end's hooks (sf_frontend.js): start a free flight or a mission, pause, quit. invented flow glue.
  function frontHooks() {
    return {
      startFree: (map, o) => begin(null, map || DEFAULT_MAP, o || {}),       // o.hour, o.weather: sf_menu_free.js
      startMission: (id, carry) => { const m = SF.missionById(id); if (m) begin(m, m.map, { carry }); },
      startBattle: (cfg, o) => SF.startBattle(cfg, o || {}),      // o.observe: with the free camera and the marks
      startObserver: () => SF.startBattle(SF.battleConfig({ preset: 'D/2', rule: 'endless' }), { observe: true }),
      battleJoin: () => app.battle.join(), battleWatch: () => app.battle.watch(), battleLeave: () => app.battle.leave(),
      resume: () => { app.paused = false; app.input.release(); app.pad.mute = true; app.retake(); },
      restart: () => {
        const s = app.session, m = s && s.kind === 'mission' ? SF.missionById(s.id) : null;
        if (m) begin(m, m.map, {}); else if (s && s.kind === 'battle') SF.startBattle(s.cfg, { observe: s.observe }); else begin(null, app.world.name, { hour: s && s.hour, weather: s && s.weather });
      },
      ship: () => ({ ship: app.keeper.now(), flying: app.keeper.flying && !!app.session, on: app.keeper.on }), setShip: (s) => app.keeper.set(s),
      quit: toMenu,                                            // the world stays as the menu's backdrop
      atMenu: () => app.attract && !app.paused && !app.ended && !app.loading,
      options: () => Object.assign({}, app.opts, { quality: SF.gfx.quality.id, fullscreen: !!document.fullscreenElement, soundSet: SF.sound && SF.sound.mode === 'classic' ? 'classic' : 'studio', soundFailed: !!app.audio.studioFailed }),
      setOption, resetOptions, world: (name) => SF.loadMap(name),
      keepOptions: () => { app.firstVisit = false; saveOptions(); },
      kept: () => ({ options: Object.assign({ v: SF.OPTION_VERSION }, app.opts), quality: SF.gfx.quality.id, sound: SF.sound.mode, keys: SF.keymap.changed(), ship: app.keeper.now(), progress: app.front.progress, pilot: SF.pilot.d, battles: SF.savedBattles(), hints: SF.cleanHints(app.hints.seen) }),
      restore,
    };
  }
  const tip = (m, map, set) => SF.keyText(SF.loadTip(m, map, set));       // one line that fits the place (sf_briefs.js)
  // the world behind the page may still be in the making when a flight is asked for: the loading page is there at once, and its bar follows what the browser has done
  const settled = async () => { while (app.loading) { if (app.front && app.front.screen === 'loading') app.front.setProgress(0.04 + 0.4 * SF.gfx.translated(), 'shaders'); await new Promise((r) => root.setTimeout(r, 30)); } };
  // a session from the front end: the loading screen with the real stages of the map change, then the game
  async function begin(m, name, o) {
    const F = app.front, info = SF.allMaps().find((x) => x.name === name), line = tip(m, name, info && info.graphics);
    if (F) {
      F.show('loading', m ? { kicker: m.levelName.toUpperCase() + '  ·  MISSION ' + m.number, title: m.title, sub: SF.missionPlace(m), tip: line, map: name, id: m.id }
        : { kicker: 'FREE ROAM', title: SF.mapTitle(name), sub: info ? SF.worldName(info.graphics) : '', tip: line, map: name });
    }
    await settled();
    app.backdrop = null;
    if (app.ui && app.ui.mapOpen) app.ui.toggleMap();
    if (app.mode !== 'flight') setMode('flight');
    if (app.top) setTop(false);
    app.session = m ? { kind: 'mission', id: m.id } : { kind: 'free', hour: o.hour, weather: o.weather };
    if (F) app.loadScreen = true;
    await setMap(name, { fresh: !o.carry, mission: m || null, progress: F ? (f, l) => F.setProgress(f, l) : null });
    app.loadScreen = false; app.attract = false; app.ended = false; app.paused = false;
    if (F) F.hide();
    sessionStarted();
  }
  function sessionStarted() {
    app.input.release(); app.mouse.left = app.mouse.right = false;
    app.startScore = app.destr ? app.destr.score : 0; MC.k = 0;
    if (app.hints && !app.scripted && !app.watching) app.hints.start();
    app._inFlight = true; SF.callParts('start', app);
    app.retake();
    const M = app.game && app.game.mm;
    if (M && app.ui) say(M.data.title.toUpperCase(), 70);
  }
  // the sim and the picture stand still
  function halt() {
    if (!app.front || app.front.isOpen || app.attract || app.ended || app.loading || app.scripted || !app.session) return false;
    app.paused = true; app.mouse.release();
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    return true;
  }
  // Esc and the pad's menu button close what lies on top first: the crystal page, then the map
  function closeTop() {
    if (SF.panels && SF.panels.bookOn()) { SF.panels.toggleBook(false); return true; }
    if (app.ui && app.ui.mapOpen && !app.watching && !app.paused) { ACT.map(); return true; } return false;
  }
  // Esc: the pause menu
  function pause() {
    if (!halt()) return;
    const M = app.game.mm, hud = app.game.battle ? app.watching ? null : SF.battleHudData(app.game, app.ship) : M ? missionHud() : null, kind = app.session.kind;
    app.front.show('pause', { title: kind === 'battle' ? app.battle.rule() : M ? M.data.title : SF.mapTitle(app.world.name), kind, id: M ? M.data.id : null, joined: kind === 'battle' && !app.watching,
      objective: hud ? hud.text + (hud.sub ? '  ·  ' + hud.sub : '') : kind === 'free' ? 'FREE ROAM' : '' });
  }
  // H: the options on their CONTROLS page; closing them goes straight back to the flight
  function openControls() { if (halt()) app.front.show('options', { tab: 'controls', from: 'flight' }); }
  // STATUS_MISSIONCOMPLETED / STATUS_GAMEOVER leave the game for the menus: the debrief (Menu text 096, 130-134)
  function endMission(won, why) {
    const g = app.game, M = g.mm, m = M.data, F = app.front;
    app.ended = true; app.mouse.release();
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    const res = { id: m.id, title: m.title, won, why: won ? '' : (why || (g.combat.lives < 1 ? 'NO SHIPS LEFT' : '')), score: g.destr.score,
      gained: g.destr.score - (app.startScore || 0), ticks: g.ticks, hits: g.combat.hitsTaken || 0, ground: M.enemyGroundCount, air: M.enemyAirCount, lives: g.combat.lives };
    if (!F) return;
    res.cheat = app.keeper.marked && app.keeper.flying; res.news = app.keeper.news(); app.keeper.stop(won); endFlight(); SF.callParts('end', app, res);
    if (won && !app.scripted) F.record(m.id, res.score, res.ticks, res.cheat, res);      // (a scripted scene is no flight)
    res.next = won ? F.nextOf(m.id) : null;
    const n = res.next && SF.missionById(res.next); res.nextTitle = n ? n.title : '';
    F.show('debrief', res);
  }

  // o: { mission (a record of demo/data/missions.js: mission mode), battle (SF.battleConfig: battle mode), fresh (a new game: nothing carries over), quiet
  //   (the menu's backdrop: no message, no address change), progress (f, label) (the loading screen: the stages
  //   yield a frame so the bar is drawn) }
  // The page stays awake while a world is made: after every dozen ms of work the browser gets its turn (breathe). In one go, as it used to be, an old desktop stood still for two and
  // a half seconds behind the menu. What brings shaders is made first, and the models are built while the browser translates them. A scripted scene is still made in one go
  async function setMap(name, o) {
    o = o || {}; const began = performance.now();
    if (app.loading) return;
    endFlight(); app.still = false; app.wingmen = 0; app.keeper.stop(); app.loading = true; if (!o.quiet) status('loading ' + name + ' ...');
    const covered = app.loadScreen, awake = !app.scripted; let last = began; const breathe = (ms) => { if (!awake || performance.now() - last < (ms === undefined ? 12 : ms)) return null; SF.shaders.step(2, true); ground(); paint(); return new Promise((r) => turn(() => { last = performance.now(); r(); })); };
    // the pictures of the materials between the pieces of the models: painting asks the card questions, building does not
    // (those of the ground first: relief and ground wait for them)
    const paint = () => { const S = SF.shaders, I = app.renderer.info.render, f = I.frame; if (!S.idle) return false; const all = SF.matgen.step(6) && SF.textures.step(6); if (I.frame !== f) S.busy(); return all; };
    // relief and ground of the whole world: a second of work for a small card. It gets it as soon as those shaders and the pictures of the ground's materials are there, while others are still translated and the
    // models are built. (Without the pictures an old desktop and every phone baked their only ground from half of them: dark rock, snow in the meadows, no grass)
    let land = null; const ground = () => { if (!land || !SF.matgen.whole() || !land.every(SF.shaders.here)) return; land = null; SF.gfx.fields.update(SF.gfx.U.uSun1Dir.value, SF.burn); SF.shaders.busy(); }; if (awake) app.loadScreen = true;      // (no picture of half a world)
    // (a frame so the bar is painted; the timer is the way on when the tab is in the background and frames stand still)
    const step = o.progress ? (f, label) => { o.progress(f, label); return new Promise((r) => { root.requestAnimationFrame(() => root.setTimeout(r, 0)); root.setTimeout(r, 120); }); } : () => breathe(0);
    try {
      await step(0.06, 'map data');
      const world = await SF.loadMap(name);
      await step(0.2, 'simulation');
      // control_startgame: player_performance = player_resetperformance (engine 0, control 0, shields 2, laser 2,
      // ATG 10, ATA 10, ECM 3). A map change is the next mission of the same game: player_performance (the
      // normal block, also during a megaship), lives and the status block carry over (SF.Game opts.carry)
      // (o.fresh: a session started from the menu is a new game, control_startgame)
      const carry = !o.fresh && app.ship ? app.game : null;
      // invented (keepShip, T-051): the pilot's own ship instead, whatever way the flight starts; never for a scripted scene, the menu's
      // backdrop or a battle nobody flies in
      const own = app.keeper.on && !app.scripted && !o.quiet && (!o.battle || o.battle.mode === 'join');
      const perf = own ? app.keeper.perf() : carry ? (app.ship.normalPerf || app.ship.perf) : SF.resetPerformance();
      const god = carry ? app.ship.god : app.opts[godKey()];               // free roam on, missions and battles off (2026-12-22); F4 or the options
      // a free flight's hangars get a new fighter after a while (invented); a mission, a battle and a scripted scene never do
      if (SF.combatOptions) SF.combatOptions.hangarRefill = refillTicks();
      // the simulation of this mission (sf_game.js): control_startmission's rng init + setup_tables, the player,
      // lasers, ships list, destruction, crystals, combat, then the pre-loop frame. o.mission: mission mode
      // (the mission's ships, flags and status, sf_mission.js); without it a free flight
      // (fighters: always in a mission; a free flight asks SF.combatOptions.fighters, a scripted scene its own entry)
      const game = app.game = o.battle ? new SF.Game(world, { battle: o.battle, perf }) : new SF.Game(world, { perf, god, carry, mission: o.mission || null, fighters: o.fighters ? true : undefined });
      app.kills = 0; app._freeFighters = false; if (!app.scripted && app.opts.fighters) freeFighters();
      document.body.classList.toggle('sf-mission', !!game.mm);
      app.lasers = game.lasers; app.ships = game.ships; app.destr = game.destr;
      app.bonus = game.bonus; app.ship = game.ship; app.proxy = game.proxy; if (own) app.keeper.start(game);
      // control_startmission: status.weapon = WEAPON_LASER; setup_tables: players_x / y / thrust_control = 0
      app.ctrl.x = 0; app.ctrl.y = 0; app.ctrl.thrust = 0; app.ctrl.weapon = SF.WEAPON.LASER; app.ctrl.selectWeapon = false;
      // the sim's draw camera (lock pass, comets): the player's record clip_size (0.28 cells)
      const rec0 = game.gfx && game.gfx.ships['0'];
      app.drawCam = new SF.DrawCamera(rec0 ? rec0.clip : 4710400);
      app.lastCam = null;
      const showObjects = app.objects ? app.objects.visible : true;
      const palette = app.terrain ? app.terrain.palette : 'natural';
      await step(0.34, 'terrain and materials');
      if (app.terrain) app.terrain.dispose();
      if (app.objects) app.objects.dispose();
      app.world = world; app.watching = false;
      if (o.battle) app.battle.prepare(game);
      SF.burn.reset();
      app.fx.clear();
      app.terrain = new SF.Terrain(world, app.scene); await breathe();
      { const F = app.scatter.flora; if (awake && F && !F.atlas && SF.PLANTS && SF.PLANTS.makeAtlas) { F.atlas = SF.PLANTS.makeAtlas(app.renderer); await breathe(); } }      // (the leaves of all plants, once a visit. Before the others go: whoever draws at once waits for his small shader behind every large one that is under way)
      app.scatter.setLook(SF.gfx.look);
      // every shader of the first pictures goes to the browser as early as it is known, the ones that make the ground before all others; then the models are built, then the page looks how far it is, and stays
      // awake meanwhile: the bar moves, the menu answers. (One after the other, each when it was first drawn with, they cost 8.7 of 12.5 s on HIGH)
      app.objects = SF.ObjectLayer ? new SF.ObjectLayer(world, app.scene, true) : new SF.ObjectMarkers(world, app.scene); app.objects.visible = showObjects;
      if (awake) { const S = SF.shaders, L = [SF.gfx.fields, SF.geology(), SF.lowland && SF.lowland()]; for (const m of S.under(L, true)) m._soonest = true; if (SF.sea && app.terrain.water && !world.space) SF.sea().ready(app.terrain.water); shaders(); land = S.under(L); for (let t = performance.now(); S.first.length && performance.now() - t < 3000;) { S.step(10, true); await breathe(0); if (S.full) break; } }
      // M2: dug ground -> terrain vertices (1-cell border inside fillRect), minimap; once per tick (flushDirty)
      world.onChange((x0, y0, x1, y1) => {
        const t0 = performance.now();
        app.terrain.fillRect(x0, y0, x1, y1);
        if (app.minimap) app.minimap.redraw(x0, y0, x1, y1);
        app.terrainMs = performance.now() - t0; app.terrainRect = [x0, y0, x1, y1];
      });
      world.onBurn = onBurn;
      if (app.minimap) app.minimap.setWorld(world);
      if (palette !== 'natural') setPalette(palette);
      if (app.crystals) app.crystals.dispose();
      app.crystals = new SF.CrystalView(app.scene, SF.gfxFor(world));
      app.pose.reset(); app.pose.push(app.ship); app.chase.reset(); app.mouse.align(app.ship); app.steer.reset(app.ship);
      app.free = new SF.FreeCam(world);
      app.free.placeAt(128, 132, 10);
      app._v.hasPrev = false;
      $('mapsel').value = name;
      // the address names the map of a free flight (a shared link starts there); a mission or the menu: no map name
      if (history.replaceState && !o.quiet) history.replaceState(null, '', game.mm ? root.location.pathname + root.location.search : '#' + name);
      if (SF.sea && app.terrain.water && !world.space) SF.sea().ready(app.terrain.water);
      await step(0.6, 'objects');
      if (app.objects.rest) for (const G = app.objects.rest(); !G.next().done;) await breathe();
      await fleet(game, breathe);
      SF.callParts('map', app, game, o); await step(0.78, 'shaders'); shaders();
      if (awake) {
        app.translating = true; const t0 = performance.now(); if (!SF.shaders.can) SF.shaders.all();      // (a browser that translates only when somebody waits, on every phone: then everything now, not in the flight)
        for (;;) {      // meanwhile the pictures of the materials are drawn, each as soon as its own small shader is there
          const k = SF.gfx.translated(8); ground(); if ((paint() && k >= 1 && !land) || performance.now() - t0 > 60000) break;
          if (o.progress) await step(0.78 + 0.14 * k, 'shaders'); else await new Promise((r) => root.setTimeout(r, 8)); last = performance.now();
        }
        await drained();
        { const V = app.visor; if (V && V.cv && !V.pen && !o.quiet && SF.Pen && SF.uiOptions && SF.uiOptions.newHud) { V.pen = new SF.Pen(V.cv); const g = SF.Visor.gemRow && SF.Visor.gemRow(); if (g) V.pen.setGems(g); await breathe(0); } }      // (the display has a card's context of its own: a fifth of a second)
        app.translating = false; await step(0.92, 'first frame'); for (const t1 = performance.now(); !whole() && performance.now() - t1 < 20000;) await new Promise((r) => root.setTimeout(r, 8)); if (o.progress) { await step(1, 'ready'); if (performance.now() - began > 900) await new Promise((r) => root.setTimeout(r, 160)); }      // (a bar that was seen is seen full)
      }
      status('');
      if (app.audio && !o.quiet) app.audio.playChime(false);
    } catch (e) {
      console.error(e); status(String(e.message || e), true);
    }
    app.loadScreen = covered; app.loading = app.translating = false; letGo();
  }
  // the browser's turn, without the four ms a timer waits
  const turn = (f) => { if (!root.MessageChannel) { root.setTimeout(f, 0); return; } const c = new root.MessageChannel(); c.port1.onmessage = () => { c.port1.close(); f(); }; c.port2.postMessage(0); };
  // until the card has done what it was given. Whoever reads a picture back (where plants may stand) stands still for as long as the card has work, and a small card that gets everything at once may give up
  async function drained() {
    const gl = app.renderer.getContext(), s = gl.fenceSync && gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!s) return; gl.flush();
    for (const t = performance.now(); performance.now() - t < 8000 && gl.getSyncParameter(s, gl.SYNC_STATUS) === gl.UNSIGNALED;) await new Promise((r) => root.setTimeout(r, 8)); gl.deleteSync(s);
  }
  // the ships this game can meet, one model after the other: fighters that are in the mission's list, and all of the enemy's where a hangar or a large ship can send some (the view builds one at once if it
  // meets it all the same). The big ships' own prepare() finds hers built
  async function fleet(game, breathe) {
    const V = app.fighterView, B = app.bigships, G = game.gfx && game.gfx.ships, items = (game.ships && game.ships.items) || [], list = ((game.mission && game.mission.ships) || []).concat(items), side = (q) => ((q.sdb && q.sdb.side !== undefined ? q.sdb.side : q.side) === 1 ? 1 : 0), foes = app.hangars > 0 || !!(game.mission && game.mission.hangarCapacity > 0) || items.some((q) => q.kind === 'big' && !B._side(q)), wanted = (t, s) => !!game.battle || (!s && foes) || list.some((q) => q.type === t && side(q) === s);
    if (app.scripted) V.prepare(game); else { V.bySection.clear(); V.state.clear(); if (game.fighters && G) for (const t of [16, 17, 18, 19]) { const r = G[String(t)]; if (r && r.boxes && r.boxes.length) for (const s of [0, 1]) if (wanted(t, s)) { V._set(r, s); await breathe(); } } }
    const e = game.ships && game.ships.items.find((x) => x.kind === 'big' && x.type === SF.MOTHER_SHIP && x.rec); if (e) { const M = B._mothers(), side = B._side(e); for (const l of [3, 4]) for (let g = 0; g < 6; g++) { M.part(e.rec, side, g, l); await breathe(); } }      // (her two far levels: sf_mother_view.js)
    B.prepare(game); await breathe(); app.crafts.prepare(game); await breathe();
  }
  // one picture that nobody sees yet, behind the loading screen or the last picture: is everything in it there? It may ask for a shader nobody foresaw: that one is waited for now and not in the flight
  function whole() {
    const S = SF.shaders; if (S.strange.size || S.open.size) S.step(8, true); if (S.strange.size || S.open.size) return false; const was = [app.loading, app.loadScreen, app.translating];
    app.loading = app.loadScreen = app.translating = false; try { render(1, 0); } catch (e) { console.error(e); } [app.loading, app.loadScreen, app.translating] = was; return !S.wanted.size;
  }

  // ---- scripted scenes (?scene=name): reproducible screenshots (tools/screens.py). invented.
  // Each step: [ticks, fn]: run fn, then fast-forward that many 25 Hz ticks synchronously (headless Chrome's
  // virtual time barely runs requestAnimationFrame), then render a few frames so FX and the HUD catch up.
  // app._pin (optional) re-places the ship before every tick.
  function pin(x, y, z, hdg, pitch) {
    const sh = app.ship;
    sh.x = x; sh.y = y; sh.z = z; sh.x_rot = hdg & SF.ROT_LIMIT; sh.y_rot = pitch & SF.ROT_LIMIT;
    sh.x_dir = sh.x_rot; sh.y_dir = sh.y_rot; sh.z_rot = 0; sh.speed = 256; sh.savePrev();
  }
  // bench helper: a height (cells) that clears the ground round (x, y) by `up` cells, so a pinned ship does not bounce
  const clearZ = (x, y, up) => { let h = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) h = Math.max(h, app.world.findHeight(x + i, y + j)); return h / 8 + up; };
  // bench view: the rendered camera `up` cells over the ground at (x, y), heading h, pitch p; the ship parked clear of it
  const benchAt = (x, y, up, h, p) => [
    [5, () => { app.ship.god = true; const z = () => Math.max(1, app.world.findHeight(x, y) / 8 + up); app._pin = () => pin(x, y + 3, Math.max(z() + 3, clearZ(x, y + 3, 3)), 0, 0); app._look = { x, y, z: z(), h, p }; }],
    [3, () => {}],
  ];
  const ridgePin = () => pin(202, 96, Math.max(1, app.world.findHeight(202, 96) / 8 + 0.6), 0, -3000);
  const WING = [['EARTH:16:1', -1.2, -0.6, 0, 0], ['EARTH2:17:1', 0, -0.6, 0, 0], ['EARTH:18:1', 1.2, -0.6, 0, 0], ['CHEMICAL:17:1', -1.35, 0.8, -0.3, 0], ['CHEMICAL:16:1', 0, 0.8, -0.3, 0], ['WARRIOR:16:1', 1.4, 0.8, -0.3, 0]];      // the six fighter designs as friends
  const SCENES = {
    // ---- look bench (polish run): fixed cameras that frame one concept picture or one problem. `_look`
    // overrides the rendered camera only: { x, y, z cells, h deg, p deg, fov }; the sim runs as usual.
    // phase 1 bench: one view per planet and sky, near the mission's start (map, cell x, y, height above ground, h, p)
    ...Object.fromEntries([
      ['chem', 'CHEM1_BLNKBLNK', 87, 40, 6, 180, -12], ['death', 'DEATH1_BLNKBLNK', 15, 112, 5, 180, -10], ['ice', 'ICE_MININGST', 87, 38, 6, 180, -12],
      ['plastic', 'PLASTIC_TRNING', 230, 110, 6, 0, -12], ['warrior', 'WARRIOR1_BLNKBLNK', 69, 61, 6, 0, -12], ['warrior-night', 'WARRIOR2_BLNKBLNK', 230, 25, 5, 180, -8],
      ['earth2', 'EARTH2_M_35BLNK', 87, 38, 6, 180, -10], ['earth3', 'SEA_E_20E_20', 230, 25, 5, 180, -8], ['storm', 'BASIC_E_17E_17', 230, 25, 6, 180, -8],
    ].map(([k, map, x, y, up, h, p]) => ['look-planet-' + k, { map, steps: [
      [5, () => { app.ship.god = true; const z = () => Math.max(1, app.world.findHeight(x, y) / 8 + up), zs = () => Math.max(z(), clearZ(x, y + 3, 2.5)); app._pin = () => pin(x, y + 3, zs(), 0, 0); app._look = { x, y, z: z(), h, p }; }],      // the ship clears the ground where it is pinned
      [3, () => {}],
    ] }])),
    // look 3: the view the dark lines showed in (far flat sea at a grazing angle, T-042), the lit rooms, the snow close up
    'look-sea-low': { map: 'EARTH3_BLNKBLNK', steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(40, 21, 3.2, 0, 0); app._look = { x: 40, y: 24, z: 4.4, h: 103, p: -18 }; }],
      [3, () => {}],
    ] },
    'look-towers': { map: 'ACADEMY1_BLNKBLNK', steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(230, 31, 4, 0, 0); app._look = { x: 227.5, y: 22.3, z: 2.6, h: 34, p: 12 }; }],
      [3, () => {}],
    ] },
    // look 3, second pass: the three other new worlds from attack height and close to the ground
    'look-chem-low': { map: 'CHEM1_BLNKBLNK', steps: benchAt(80, 52, 1.2, 150, -6) },
    'look-death-deck': { map: 'DEATH1_BLNKBLNK', steps: benchAt(40, 100, 3, 135, -10) },
    'look-death-high': { map: 'DEATH1_BLNKBLNK', steps: benchAt(40, 100, 9, 135, -18) },
    'look-plastic-low': { map: 'PLASTIC_TRNING', steps: benchAt(226, 104, 1.5, 20, -6) },
    'look-plastic-high': { map: 'PLASTIC_TRNING', steps: benchAt(230, 118, 10, 0, -16) },
    'look-snow': { map: 'ICE_MININGST', steps: [
      [5, () => { app.ship.god = true; const z = () => Math.max(1, app.world.findHeight(90, 30) / 8 + 0.7); app._pin = () => pin(90, 34, Math.max(z() + 4, clearZ(90, 34, 3)), 0, 0); app._look = { x: 90, y: 30, z: z(), h: 200, p: -8 }; }],
      [3, () => {}],
    ] },
    'look-water-sun': { map: 'EARTH1_E_11E_11', steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(34, 168, 1.6, 0, -2000); app._look = { x: 33.6, y: 169.4, z: 1.9, h: 22, p: -5 }; }],
      [3, () => {}],
    ] },
    'look-water-away': { map: 'EARTH1_E_11E_11', steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(22, 176, 1.6, 1 << 19, -2000); app._look = { x: 22.3, y: 174.7, z: 2.0, h: 200, p: -7 }; }],
      [3, () => {}],
    ] },
    'look-islands': { map: 'EARTH1_E_11E_11', steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(112, 248, 13, 0, -20000); app._look = { x: 112, y: 249.2, z: 13.5, h: 8, p: -17 }; }],
      [3, () => {}],
    ] },
    'look-sunset': { map: 'EARTH1_E_11E_11', steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(120, 160, 9, 70000, 0); app._look = { x: 119.6, y: 161.3, z: 9.2, h: 24, p: 3 }; }],
      [3, () => {}],
    ] },
    'look-lava': { map: 'EARTH1_E_11E_11', live: true, steps: [
      [150, () => { app.ship.god = true; app.ship.perf.weapons[0] = 7; app._pin = ridgePin; app.input.down.add('KeyF'); }],
      [70, () => { app._pin = () => pin(204, 90, Math.max(1, app.world.findHeight(204, 90) / 8 + 1.2), 6000, 8000); app.chase.reset(); }],
    ] },
    'look-cockpit': { map: 'ACADEMY1_M_09M_09', live: true, steps: [    // the internal view over the base, firing
      [40, () => { app.ship.god = true; app.cam = 'cockpit'; app.ship.perf.weapons[0] = 5; app._pin = () => pin(107.5, 50, 2.4, 0, 2000); app.input.down.add('KeyF'); }],
      [9, () => { app.destr.staticExplode(55 + (18 << 7), 255); }],
    ] },
    'look-cockpit-turn': { map: 'EARTH1_E_11E_11', live: true, steps: [
      [30, () => { app.ship.god = true; app.cam = 'cockpit'; app._pin = () => { pin(112, 236, 4.2, 30000, 0); app.ship.z_rot = 90000; app.ship.savePrev(); }; }],
    ] },
    'look-canyon': { map: 'EARTH1_E_11E_11', live: true, steps: [      // carved walls close up (concept_mountains.jpeg)
      [230, () => { app.ship.god = true; app.ship.perf.weapons[0] = 7; app._pin = ridgePin; app.input.down.add('KeyF'); }],
      [400, () => { app.input.down.delete('KeyF'); app._pin = () => pin(202.2, 77, Math.max(1, app.world.findHeight(202, 77) / 8 + 1.1), 3000, 8000); app.chase.reset(); }],
    ] },
    'look-base': { map: 'ACADEMY1_M_09M_09', live: true, steps: [
      [40, () => { app.ship.god = true; app.ship.perf.weapons[0] = 5; app._pin = () => pin(107.5, 47, 2.6, 0, -4000); app.chase.reset(); app.input.down.add('KeyF'); }],
      [9, () => { app.destr.staticExplode(55 + (18 << 7), 255); }],
    ] },
    'look-pyramid': { map: 'ACADEMY1_M_09M_09', live: true, steps: [
      [5, () => { app.ship.god = true; app.ship.perf.weapons[0] = 4; app._pin = () => pin(148.6, 134, 1.5, 30000, -2000); app.chase.reset(); }],
      [9, () => { app.destr.staticExplode(76 + (65 << 7), 255); }],
    ] },
    'look-chain': { map: 'ACADEMY1_M_09M_09', live: true, steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(166, 124, 3, 0, -18000); app.chase.reset(); }],
      [26, () => { app.destr.staticExplode(79 + (54 << 7), 255); }],
    ] },
    'look-crater': { map: 'EARTH1_E_11E_11', live: true, steps: [
      [160, () => { app.ship.god = true; app.ship.perf.weapons[0] = 7; app._pin = ridgePin; app.input.down.add('KeyF'); }],
      [60, () => { app._pin = () => pin(206, 92, Math.max(1, app.world.findHeight(206, 92) / 8 + 0.5), 0, 4000); }],
      [420, () => { app.input.down.delete('KeyF'); app._pin = () => pin(203, 94, 8.5, -6000, -22000); app.chase.reset(); }],
    ] },
    'look-wake': { map: 'EARTH1_E_11E_11', live: true, steps: [          // a fast circle low over the sea, seen from its middle
      [70, () => { let n = 0; app.ship.god = true; app._look = { x: 6, y: 0, z: 2.6, h: 75, p: -14 }; app._pin = () => { const t = n++ * 0.045; pin(Math.cos(t) * 9, Math.sin(t) * 9, 0.45, Math.round((Math.atan2(-Math.sin(t), -Math.cos(t)) / (2 * Math.PI) + 1) * SF.ROT), 0); app.ship.speed = 1600; }; }],
    ] },
    'look-damage': { map: 'ACADEMY1_M_09M_09', live: true, steps: [      // half-destroyed towers close up
      [5, () => { app.ship.god = true; app._pin = () => pin(107.5, 57, 2.9, 0, 1500); app.chase.reset(); for (let g = 0; g < 16384; g++) { const c = app.destr.collision[g]; if (app.world.poly[g] && c > 4 && c < 255) app.destr.collision[g] = Math.max(2, c * 0.3 | 0); } }],
      [25, () => {}],
    ] },
    // M2: carve a trench through the EARTH1 peak ridge (202, 68) with laser level 7, then look along it
    'm2-trench': { map: 'EARTH1_E_11E_11', steps: [
      [200, () => { app.ship.god = true; app.ship.perf.weapons[0] = 7; app._pin = ridgePin; app.input.down.add('KeyF'); }],
      [20, () => { app.input.down.delete('KeyF'); app._pin = () => pin(203, 100, 14, 0, -60000); app.chase.reset(); }],
    ] },
    // M2: fresh cuts glow as magma (finding C), fired at the trench wall
    'm2-burn': { map: 'EARTH1_E_11E_11', steps: [
      [150, () => { app.ship.god = true; app.ship.perf.weapons[0] = 7; app._pin = ridgePin; app.input.down.add('KeyF'); }],
      [40, () => { app._pin = () => pin(203, 98, 9, -14000, -25000); app.chase.reset(); }],
    ] },
    // M3: a fence of LINK1 segments on ACADEMY1 (ox 77..86, oy 54) burns down cell by cell, 2..9 frames apart
    'm3-chain': { map: 'ACADEMY1_M_09M_09', steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(166, 126, 4, 0, -30000); }],
      [34, () => { app.destr.staticExplode(77 + (54 << 7), 255); }],
    ] },
    // M3: laser level 7 into the hangar block at (53, 61) and its neighbours, from low level
    'm3-base': { map: 'ACADEMY1_M_09M_09', steps: [
      [5, () => { app.ship.god = true; app.ship.perf.weapons[0] = 7; app._pin = () => pin(106, 129, 0.5, 0, 0); app.input.down.add('KeyF'); }],
      [70, () => { app._pin = () => pin(106, 129, 0.5, 12000, 0); }],
      [40, () => { app._pin = () => pin(108, 140, 6, -10000, -45000); app.chase.reset(); }],
      [6, () => { app.input.down.delete('KeyF'); }],
    ] },
    // M3: everything within 12 object cells of (54, 60) shot to rubble and then to nothing (static_explode 255)
    'm3-flat': { map: 'ACADEMY1_M_09M_09', steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(108, 150, 10, 0, -70000); }],
      ...Array.from({ length: 6 }, () => [40, () => {
        const P = app.world.poly;
        for (let oy = 48; oy <= 72; oy++) for (let ox = 42; ox <= 66; ox++) { const g = (oy << 7) | ox; if (P[g] && P[g] < 60) app.destr.staticExplode(g, 255); }
      }]),
      [60, () => {}],
    ] },
    // M4: the hangar at (53, 61) always drops its 5 fixed crystals (explosion nodes, colour2 != 8)
    'm4-crystals': { map: 'ACADEMY1_M_09M_09', steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(106, 133, 2.2, 0, -12000); app.chase.reset(); }],
      [2, () => { app.destr.staticExplode(53 + (61 << 7), 255); }],
      [30, () => { app.debugFeed.push(5, 1, 5); }],
      [4, () => {}],
    ] },
    // M4: M R M R in the rack -> mega bomb +15 (the 4-crystal leftover keeps the first M), then a trap
    'm4-rack': { map: 'EARTH1_E_11E_11', steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(128, 150, 10, 0, -15000); app.chase.reset(); }],
      [3, () => { app.debugFeed.push(5, 1, 5, 1); }],
      [2, () => {}],
    ] },
    // M5: the gun line at object row 27 (height y 54) of ACADEMY1 fires back (M/1: difficulty 200, laser type 3);
    // god mode keeps the ship flying; their lasers dig and hit the ship
    'm5-guns': { map: 'ACADEMY1_M_09M_09', steps: [
      [100, () => { app.ship.god = true; app._pin = () => pin(170, 66, 3, 0, -3000); }],
      [6, () => { app._pin = () => pin(170, 70, 5, -5000, -9000); app.chase.reset(); }],
    ] },
    // M5: ATG selected, the draw-pass lock takes the hangar at (53, 61), two missiles fly into it
    'm5-atg': { map: 'ACADEMY1_M_09M_09', steps: [
      [60, () => { app.ship.god = true; app.ship.perf.weapons[1] = 10; app.ctrl.weapon = 1; app._pin = () => pin(106, 140, 3, 0, -5000); }],
      [12, () => { app.input.down.add('Space'); }],
      [9, () => { app.input.down.delete('Space'); }],
    ] },
    // M5: a mega bomb dropped onto the hangar block: 9 passes of MEGA_BOMB bits (the blast)
    'm5-bomb': { map: 'ACADEMY1_M_09M_09', steps: [
      [55, () => { app.ship.god = true; app.ship.perf.weapons[3] = 5; app.ctrl.weapon = 3; app._pin = () => pin(106, 127, 5, 0, 0); }],
      [1, () => { app.input.down.add('Space'); }],
      [44, () => { app.input.down.delete('Space'); app._pin = () => pin(106, 146, 8, 0, -30000); app.chase.reset(); }],
    ] },
    // M5: four wing pods in formation, firing their lasers one a frame with the player's
    'm5-pods': { map: 'EARTH1_E_11E_11', steps: [
      [5, () => { app.ship.god = true; for (let i = 0; i < 4; i++) app.ship.addWingPod(); app._pin = () => pin(128, 150, 10, 0, -15000); app.chase.reset(); }],
      [10, () => { app.input.down.add('KeyF'); }],
      [1, () => {}],
    ] },
    // M5: the beam laser locked on the gun line: 32 segments, digging and blowing up guns
    'm5-beam': { map: 'ACADEMY1_M_09M_09', steps: [
      [60, () => { app.ship.god = true; app.ship.perf.weapons[4] = 400; app.ctrl.weapon = 4; app._pin = () => pin(170, 70, 4, 0, -4000); }],
      [24, () => { app.input.down.add('Space'); }],
    ] },
    // M5: the player's death: shields to 0 -> explode_ship (sections, bits), the wreck keeps bursting
    'm5-death': { map: 'ACADEMY1_M_09M_09', steps: [
      [60, () => { app.ship.god = false; app._pin = () => { if (app.ship.shields > 0) pin(106, 140, 6, 0, -9000); }; }],
      [10, () => { app.ship.shields = 0; }],
    ] },
    // M6: the recipe book (R) over the rack after M R M R (mega bomb +15, the leftover M)
    'm6-book': { map: 'EARTH1_E_11E_11', steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(128, 150, 10, 0, -15000); app.chase.reset(); }],
      [3, () => { app.debugFeed.push(5, 1, 5, 1); }],
      [2, () => { if (SF.panels) SF.panels.toggleBook(); }],
    ] },
    // the ADVANCED page of the options (M6: the H drawer's director's-cut tab)
    'm6-cut': { map: 'ACADEMY1_M_09M_09', steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(106, 150, 8, 0, -15000); app.chase.reset(); }],
      [2, () => { app.attract = true; app.front.show('options', { tab: 'advanced' }); }],
    ] },
    // M6: SHOW ME on the tactical map: the mission's ground list (M/1, 62 objects)
    'm6-showme': { map: 'ACADEMY1_M_09M_09', steps: [
      [5, () => { app.ship.god = true; SF.uiOptions.showMe = true; app._pin = () => pin(106, 150, 8, 0, -15000); }],
      [2, () => { app.ui.toggleMap(); }],
    ] },
    // ---- phase 2: the front end (the menu over the orbiting backdrop) and mission mode (`mission`: flown in mission mode)
    'p2-title': { map: 'ACADEMY1_BLNKBLNK', steps: [[3, () => { app.attract = true; app.front.show('title'); }]] },
    'p2-missions': { map: 'ACADEMY1_BLNKBLNK', steps: [[3, () => { app.attract = true; app.front.show('missions'); }]] },
    'p2-brief': { map: 'ACADEMY1_BLNKBLNK', steps: [[3, () => { app.attract = true; app.front.show('brief', { id: 'T/1' }); }]] },
    'p2-brief2': { map: 'ACADEMY1_BLNKBLNK', steps: [[3, () => { app.attract = true; app.front.show('brief', { id: 'T/2' }); }]] },
    'p2-debrief': { map: 'ACADEMY1_BLNKBLNK', steps: [[3, () => { app.attract = true; app.front.show('debrief', { id: 'T/1', title: 'Rookies Start Here', won: true, why: '', score: 12450, gained: 12450, ticks: 4210, hits: 3, ground: 9, air: 0, lives: 3, next: 'T/2', nextTitle: 'Aerial Strike Training' }); }]] },
    // T/1: the mothership on her route, seen from behind and above her
    'p2-mothership': { map: 'ACADEMY1_BLNKBLNK', mission: 'T/1', steps: [
      [60, () => { app.ship.god = true; app._pin = () => { const m = app.game.mm.mother(), n = SF.rotateNode(5 << 24, -(13 << 24), 4 << 24, m.xr, 0, 0, [0, 0, 0]); pin(SF.wrap(((m.x + n[0]) >>> 0) / P24), SF.wrap(((m.y + n[1]) >>> 0) / P24), (m.z + n[2]) / P24, m.xr + 14000, -14000); app.ship.speed = 640; }; }],
      [8, () => { app.chase.reset(); }],
    ] },
    // T/1: fly into the bay from behind (teleported along the centre line until she takes over), the bay's camera
    'p2-dock': { map: 'ACADEMY1_BLNKBLNK', mission: 'T/1', steps: [
      [70, () => { let back = 3.2; app.ship.god = true; app._pin = () => { const M = app.game.mm, m = M.mother(); if (M.dock.status !== 0) return; const n = SF.rotateNode(0, Math.round(-back * P24), 1 << 21, m.xr, m.yr, m.zr, [0, 0, 0]), sh = app.ship; sh.x = SF.wrap(((m.x + m.xv + n[0]) >>> 0) / P24); sh.y = SF.wrap(((m.y + m.yv + n[1]) >>> 0) / P24); sh.z = (m.z + m.zv + n[2]) / P24; sh.x_rot = sh.x_dir = m.xr; sh.y_rot = sh.y_dir = m.yr; sh.z_rot = m.zr; sh.speed = 900; back -= 0.05; }; }],
      [12, () => {}],
    ] },
    // T/2: over the three targets with the objective line and the marks
    // T/1: the tactical map with the mothership and her route
    'p2-map': { map: 'ACADEMY1_BLNKBLNK', mission: 'T/1', steps: [
      [60, () => { app.ship.god = true; app._pin = () => pin(150, 60, 9, 0, -9000); }],
      [2, () => { app.ui.toggleMap(); }],
    ] },
    'p2-targets': { map: 'ACADEMY1_BLNKBLNK', mission: 'T/2', steps: [
      [50, () => { app.ship.god = true; app._pin = () => pin(224, 150, 7, 0, -16000); }],
      [6, () => { app.chase.reset(); }],
    ] },
    // ---- phase 3a: the enemy fighters. The bench holds them in place (scripted scenes only; the sim still ticks them)
    'look-fighters': { map: 'ACADEMY1_BLNKBLNK', fighters: true, live: true, steps: fighterBench(0) },
    'look-fighters-rear': { map: 'ACADEMY1_BLNKBLNK', fighters: true, live: true, steps: fighterBench(1) },
    'look-fighters-top': { map: 'ACADEMY1_BLNKBLNK', fighters: true, live: true, steps: fighterBench(2) },
    'look-fighters-damage': { map: 'ACADEMY1_BLNKBLNK', fighters: true, live: true, steps: fighterBench(3) },
    'look-fighters-wreck': { map: 'ACADEMY1_BLNKBLNK', fighters: true, live: true, steps: fighterBench(5).concat([[16, () => {
      app._pin = app._pinShip; for (const a of app._actors) a.e.shields = -40; }]]) },
    // a launch seen from beside the hangar: the runway (taxi), the runway a little later (burners), the south deck
    // the robot's dogfights: E/7 (nine fighters after you) in CLASSIC with lasers, H/9 in MODERN with the ATA lock, and the map
    'fight-classic': { map: 'WARRIOR2_E_32BLNK', mission: 'E/7', live: true, steps: fightScene(0, false, 130) },
    'fight-modern': { map: 'EARTH3_M_31BLNK', mission: 'H/9', live: true, steps: fightScene(2, true, 150) },
    'fight-map': { map: 'EARTH3_M_31BLNK', mission: 'H/9', live: true, steps: fightScene(0, false, 40).concat([[2, () => { app.ui.toggleMap(); }]]) },
    'look-fighters-taxi': { map: 'ACADEMY1_BLNKBLNK', fighters: true, live: true, steps: launchBench(53, 61, 7, 17, [3.0, 5.4, 0.75, 42, -9]) },
    'look-fighters-takeoff': { map: 'ACADEMY1_BLNKBLNK', fighters: true, live: true, steps: launchBench(53, 61, 7, 50, [12.6, 7.9, 0.7, 48, 1]) },
    'look-fighters-deck': { map: 'ACADEMY1_BLNKBLNK', fighters: true, live: true, steps: launchBench(86, 76, 8, 13, [2.6, -7.6, 6.6, 160, -4]) },
    'look-fighters-far': { map: 'EARTH1_E_11E_11', fighters: true, live: true, steps: fighterBench(4) },
    // ---- battle run: warships (sf_models_bigships.js), satellites and vehicles (sf_craft_view.js), friendly wingmen. View
    // only: the entries never enter the ships list. ?craft=SET:type:side,... &cam=dx,dy,dz shows any of them (look-bigship-any)
    'look-bigship-any': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench(null, null) },
    'look-bigship-earth': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench([['EARTH:32:0', -3.6, 0, 0, 0], ['EARTH:34:1', 2.6, -0.6, 0.6, 0]], [2.6, -7.2, 2.0]) },
    'look-bigship-earth2': { map: 'EARTH2_M_35BLNK', live: true, steps: craftBench([['EARTH2:32:0', -2.4, 0, 0, 20], ['EARTH2:34:1', 2.6, 1.2, 0.4, -20]], [1.8, -5.4, 1.6]) },
    'look-bigship-chem': { map: 'CHEM1_BLNKBLNK', live: true, steps: craftBench([['CHEMICAL:32:0', -3.4, -5.0, 0.6, 20], ['CHEMICAL:34:1', 2.0, 2.4, 0, 0]], [3.0, -10.5, 2.4, 0, 0, 1.2]) },
    'look-bigship-warrior': { map: 'WARRIOR1_BLNKBLNK', live: true, steps: craftBench([['WARRIOR:32:0', -3.0, -0.6, 0.2, 10], ['WARRIOR:34:1', 2.4, 0, 0, -10]], [1.0, -5.6, 1.9]) },
    'look-bigship-death': { map: 'DEATH1_BLNKBLNK', live: true, steps: craftBench([['DEATH:32:0', -3.4, 0, 0, 14], ['DEATH:34:1', 2.6, -0.4, 0.2, -14]], [1.0, -6.4, 2.0, 0, 0, 0.4]) },
    'look-bigship-rear': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench([['EARTH:32:0', -3.4, 0, 0, 0], ['EARTH:34:1', 2.4, 0.6, 0.6, 0]], [-1.6, 6.6, 1.8]) },
    'look-bigship-far': { map: 'EARTH1_E_11E_11', live: true, steps: craftBench([['EARTH:32:0', -16, -44, 0, 60], ['EARTH:34:1', 0, -36, 1.4, 200], ['EARTH:32:0', 14, -62, 3, 300], ['EARTH:34:1', 34, -70, 4, 100], ['WARRIOR:34:1', -46, -80, 5, 30], ['WARRIOR:32:0', 0, -100, 6, 150]], [0, 0, 0.6, 0, -40, 1.6]) },
    'look-bigship-damage': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench([['EARTH:32:0', -3.6, 0, 0, 0, 0, 0.16], ['EARTH:34:1', 2.6, -0.6, 0.6, 0, 0, 0.4]], [2.6, -7.2, 2.0], 45) },
    'look-sat': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench([['EARTH:80:0', -1.3, 0, 0, 35], ['EARTH:80:1', 1.6, -0.3, 0.4, 320]], [0.5, -3.6, 0.9, 0.1, 0, 0]) },
    'look-sat-low': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench([['EARTH:80:0', 0, 0, 0, 60]], [1.6, 1.9, -0.8, 0, 0, 0]) },
    'look-sat-far': { map: 'EARTH1_E_11E_11', live: true, steps: craftBench([['EARTH:80:0', -6, -14, 0, 60], ['EARTH:80:0', 0, -24, 1, 200], ['EARTH:80:0', 9, -34, 2, 300], ['EARTH:80:1', 3, -16, 2, 100]], [0, 0, 0.6, 0, -40, 1.6]) },
    'look-sat-wreck': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench([['EARTH:80:0', 0, 0, 0, 40]], [1.4, -4.4, 0.8], 4).concat(breakUp(14)) },
    'look-car-truck': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench([['EARTH:112:1', 0, 0, 0, 0], ['EARTH:112:0', 2.4, 1.6, 0, 0]], [-3.4, -3.8, 1.9, 0.6, 0, 0.4], 0, [241, 31]) },
    'look-car-tank': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench([['EARTH:113:0', 0, 0, 0, 0], ['EARTH:113:1', 1.9, 0.8, 0, 20]], [-1.5, -2.7, 1.4, 0.7, 0, 0.5], 0, [241, 31]) },
    'look-car-wreck': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench([['EARTH:113:0', 0, 0, 1.2, 0]], [-2.2, -4.6, 1.7, 0, 0, 1.0], 4, [241, 31]).concat(breakUp(10)) },
    'look-wing': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench(WING, [0.95, -2.5, 0.95, 0, 0, -0.1]) },
    'look-wing-rear': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench(WING, [-0.95, 2.6, 0.85, 0, 0, -0.1]) },
    'look-wing-mixed': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench([['EARTH:16:1', -1.1, -0.5, 0, 0], ['EARTH:16:0', -0.2, -0.5, 0, 0], ['EARTH:18:1', 0.9, 0, 0, 0], ['EARTH:18:0', 2.0, 0, 0, 0], ['CHEMICAL:17:1', -2.0, 0.9, 0.2, 0], ['CHEMICAL:17:0', -0.5, 0.9, 0.2, 0]], [0.5, -3.0, 1.0]) },
    'look-wing-far': { map: 'EARTH1_E_11E_11', live: true, steps: craftBench(Array.from({ length: 24 }, (_, i) => [['EARTH:16:', 'EARTH:17:', 'EARTH:18:', 'EARTH:19:'][i % 4] + (i & 1 ^ (i >> 2 & 1)), (i % 6 - 2.5) * 3.2, -9 - (i / 6 | 0) * 5, 1 + (i * 7 % 5) * 0.7, i * 77 % 360, (i * 53 % 120) - 60]), [0, 0, 0.6, 0, -40, 6]) },
    'look-wing-wreck': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench([['EARTH:18:1', 0, 0, 0, 0]], [0.9, -2.6, 0.6], 4).concat(breakUp(9)) },
    'look-bigship-wreck': { map: 'ACADEMY1_BLNKBLNK', live: true, steps: craftBench([['EARTH:32:0', 0, 0, 1, 0]], [4.6, -10, 1.6], 4).concat(breakUp(26)) },
    // T-041 5c: the buildings of the other planets. look-set-<planet>: a base where it stands; -a (small and common) and -b (big):
    // the models of the set in rows on a slab over the map, drawn only (setShow below)
    'look-set-ice': { map: 'ICE_MININGST', steps: benchAt(164, 184, 4.2, 180, -14) },
    'look-set-ice-a': { map: 'ICE_MININGST', steps: setShow([[1, 2, 4, 5, 26, 24, 19, 18, 12], [20, 21, 30, 29, 10, 17, 6, 13]], 'snowS', 8.6, 3.4, -9) },
    'look-set-ice-b': { map: 'ICE_MININGST', steps: setShow([[7, 15, 11, 22], [8, 14, 9, 16, 27]], 'snowS', 11.5, 5.0, -8) },
    'look-set-chem': { map: 'CHEM1_BLNKBLNK', steps: benchAt(132, 40, 4.2, 180, -14) },
    'look-set-chem-a': { map: 'CHEM1_BLNKBLNK', steps: setShow([[3, 2, 1, 9, 11, 10, 32, 35, 30, 29], [6, 5, 4, 13, 16, 25, 26, 20, 12]], 'slabC', 8.6, 3.4, -9) },
    'look-set-chem-b': { map: 'CHEM1_BLNKBLNK', steps: setShow([[17, 14, 22, 23, 18], [7, 8, 15, 24, 19, 21]], 'slabC', 11.5, 5.0, -8) },
    'look-set-warrior': { map: 'WARRIOR1_BLNKBLNK', steps: benchAt(92, 38, 4.2, 180, -14) },
    'look-set-warrior-a': { map: 'WARRIOR1_BLNKBLNK', steps: setShow([[20, 17, 18, 1, 2, 3, 6, 25], [27, 21, 23, 28, 22, 24, 5, 16, 9, 26]], 'slabW', 8.6, 3.4, -9) },
    'look-set-warrior-b': { map: 'WARRIOR1_BLNKBLNK', steps: setShow([[12, 14, 10, 7], [11, 13, 15, 8]], 'slabW', 11.5, 5.0, -8) },
    'look-set-death': { map: 'DEATH1_BLNKBLNK', steps: benchAt(116, 96, 5.2, 180, -12) },
    'look-set-death-a': { map: 'DEATH1_BLNKBLNK', steps: setShow([[1, 2, 3, 4, 5, 6, 20, 24], [27, 28, 29, 30, 9, 10, 11, 12, 19]], 'slabD', 8.6, 3.4, -9) },
    'look-set-death-b': { map: 'DEATH1_BLNKBLNK', steps: setShow([[13, 14, 15, 16, 31], [7, 17, 18, 22, 23]], 'slabD', 11.5, 5.0, -8) },
    'look-set-plastic': { map: 'PLASTIC_TRNING', steps: benchAt(154, 66, 3.2, 180, -12) },
  };
  // the buildings of the map's graphics set by object id, in rows 6 cells apart on a slab of model material `m`, one cell over the
  // highest ground; the camera `back` cells before the first row, `up` cells over the slab, pitch p. Only the object layer's
  // lists change: the map, the collision and the simulation do not know of it
  function setShow(rows, m, back, up, p) {
    return [[5, () => {
      const O = app.objects, kit = SF.modelKit, X = 128, Y = 128, R = 26, P = 16777216; let top = 0;
      for (let y = Y - 24; y <= Y + 24; y += 2) for (let x = X - R; x <= X + R; x += 2) { top = Math.max(top, app.world.findHeight(x, y) / 8); O.setCell((x >> 1) & 127, (y >> 1) & 127, 0); }
      const Z = top + 1; app.ship.god = true; document.body.classList.add('sf-photo'); O.scanDamage = () => {};      // (no hit counters where nothing stands)
      rows.forEach((ids, r) => {
        const ext = ids.map((id) => { let a = 9, b = -9; for (const q of O.gfx.statics[id].boxes) { a = Math.min(a, q[4] / P, q[7] / P); b = Math.max(b, q[4] / P, q[7] / P); } return [a, b]; }), gap = 0.9, w = ext.reduce((t, e) => t + e[1] - e[0] + gap, -gap);
        let x = X - w / 2; ids.forEach((id, i) => { const e = O._entry((X >> 1) - 12 + i, (Y >> 1) + r * 3, id); e.z = Z; e.sx = SF.sx(x - ext[i][0]); e.sz = SF.sz(Y + r * 6); O._add(e); x += ext[i][1] - ext[i][0] + gap; });
      });
      const mb = kit.New(); kit.box(mb, m, -R, -24, -0.6, R, 24, 0); const slab = new THREE.Mesh(mb.toGeometry(SF.MODEL_SCALE).opaque, SF.gfx.modelMaterial()); slab.position.set(SF.sx(X), Z * SF.CELL, SF.sz(Y)); slab.frustumCulled = false; SF.gfx.castShadow(slab); app.scene.add(slab);
      app._pin = () => pin(X, Y - back - 6, Z + up + 3, 0, 0); app._look = { x: X, y: Y - back, z: Z + up, h: 180, p };
    }], [3, () => {}]];
  }
  // one fighter out of the hangar at object cell (ox, oy); the picture after `n` ticks from [dx, dy, up, h, p]
  function launchBench(ox, oy, type, n, v) {
    return [[2, () => {
      app.ship.god = true; app.game.setFighters(true); app.fighterView.prepare(app.game); app.game.combat.groundShipRate = 0;      // (only the one below)
      const X = ox * 2, Y = oy * 2, g = Math.max(0, app.world.findHeight(X + v[0], Y + v[1])) / 8, h = Math.max(0, app.world.findHeight(X, Y)) / 8;
      app._pin = () => pin(X + 6, Y + 14, clearZ(X + 6, Y + 14, 6), 0, 0); app._look = { x: X + v[0], y: Y + v[1], z: Math.max(g + 0.5, h + v[2]), h: v[3], p: v[4] };
    }], [n, () => { app.game.fighters.launchFromHangar(ox + (oy << 7), type); }]];
  }
  // six designs, two rows of three, 9 cells up over the coast; view 0 front, 1 rear, 2 above, 3 front and damaged, 4 far
  // away in the dusk, 5 two of them for the break-up. The records come from the planets that use each design
  // a dogfight flown by a robot (scripted scenes and checks only): the nose goes to the nearest enemy fighter at a limited rate,
  // the fire key follows; everything else is the game's own. after: a last step once the fight is on
  function robotPin(weapon, keep) {
    const ROT = SF.ROT, T = Math.PI * 2, turn = (a, w, m) => { let d = ((w - a) % ROT + ROT * 1.5) % ROT - ROT / 2; d = Math.max(-m, Math.min(m, d)); return Math.round(a + d) & SF.ROT_LIMIT; };
    return () => {
      const sh = app.ship; let b = null, bd = 1e9; if (sh.shields <= 0) return;
      if (app.game.mm && app.game.mm.dock.status !== 0) { app.ctrl.fire = 0; app._robotOut = 25; return; }          // docked: FIRE launches
      if (app._robotOut-- > 0) { app.ctrl.fire = null; return; }     // she throws the ship out backwards: hands off until clear
      for (const e of app.ships.items) if (e.alive && e.kind === 'fighter' && e.sdb.side === 0) { const d = Math.hypot(SF.wrapDelta(e.x / P24 - sh.x), SF.wrapDelta(e.y / P24 - sh.y), e.z / P24 - sh.z) + (e === app._robotOn ? -4 : 0); if (d < bd) { bd = d; b = e; } }
      app._robotOn = b; app.ctrl.weapon = weapon; if (weapon) sh.perf.weapons[weapon] = 50; if (!b) { app.ctrl.fire = null; return; }
      const k = weapon ? 0 : bd / 1.4, dx = SF.wrapDelta(b.x / P24 + b.xv / P24 * k - sh.x), dy = SF.wrapDelta(b.y / P24 + b.yv / P24 * k - sh.y), dz = b.z / P24 + b.zv / P24 * k - sh.z, h = Math.atan2(-dx, -dy) / T * ROT, p = Math.atan2(dz, Math.hypot(dx, dy)) / T * ROT;
      const a = ((h - sh.x_rot) % ROT + ROT * 1.5) % ROT - ROT / 2; sh.x_rot = turn(sh.x_rot, h, 10000); sh.y_rot = turn(sh.y_rot, p, 8000); sh.z_rot = turn(sh.z_rot, a * 2.2, 26000); sh.speed = bd > (keep || 7) ? 2100 : 700;
      const g = app.world.findHeight(sh.x, sh.y) / 8 + 2.5; if (sh.z < g) sh.z += Math.min(0.4, g - sh.z);
      app.ctrl.fire = Math.abs(a) < 16000 && bd < 26 ? weapon : null;
    };
  }
  function fightScene(weapon, modern, n, keep) { return [[60, () => { app.ship.god = true; if (modern) SF.applyGameplayPreset('modern'); }], [n, () => { app._pin = robotPin(weapon, keep); }], [1, () => { app.chase.reset(); }]]; }
  function fighterBench(view) {
    const LIST = view === 5 ? [['EARTH', 18], ['CHEMICAL', 17]] : [['EARTH', 16], ['EARTH2', 17], ['EARTH', 18], ['CHEMICAL', 17], ['CHEMICAL', 16], ['WARRIOR', 16]];
    return [[60, () => {
      const F = app.game.fighters, X = 150, Y = 60, Z = 9, m = app.game.mission; app.ship.god = true; app.fighterView.prepare(app.game);
      app._actors = LIST.map(([gs, t], i) => {
        const e = F.addShip(0, 0, 0, 0, t, { mode: 0, alive: 1, side: 0, kill: 0, fire: 0, sdbType: 1, command: app.proxy }, Object.assign({ control: 4, speed: 4, shields: 4, laserType: 0 }, m.performances && m.performances[1], { laserRate: 0, missileRate: 0 }));
        e.rec = root.SF_GFXDATA[gs].ships[String(t)];
        const far = view === 4, c = i % 3, r = (i / 3) | 0;
        return { e, x: far ? X + (i - 2.5) * 2.6 : X + (c - 1) * 1.35, y: far ? Y - 14 - i * 5 : Y + (r ? 0.72 : -0.72), z: Z + (far ? (i % 2) * 1.5 : r * -0.35), h: far ? 30000 * (i - 2) : 0, r: far ? 60000 * ((i % 3) - 1) : 0 };
      });
      app._pinShip = () => pin(X, Y + (view === 4 ? 1.2 : 12), Z + (view === 4 ? -0.3 : 6), 0, 0);
      app._pin = () => { app._pinShip(); for (const a of app._actors) { const e = a.e; e.x = Math.round(a.x * P24) >>> 0; e.y = Math.round(a.y * P24) >>> 0; e.z = Math.round(a.z * P24); e.xr = a.h & SF.ROT_LIMIT; e.yr = 0; e.zr = a.r & SF.ROT_LIMIT; e.xv = e.yv = e.zv = 0; e.speed = 0; e.thrustControl = 900; e.zRoller = 0; e.xc = e.yc = e.zc = 0; e.command = 0; e.attackerRating = 0; e.shields = Math.max(1, Math.round((e.perf.shields << 5) * (view === 3 ? 0.22 : 1))); } };
      app._look = [{ x: X + 1.0, y: Y - 2.7, z: Z + 0.75, h: 160, p: -17 }, { x: X - 1.0, y: Y + 2.7, z: Z + 0.75, h: -20, p: -17 }, { x: X, y: Y + 0.1, z: Z + 2.6, h: 0, p: -88 }, { x: X - 0.9, y: Y - 2.5, z: Z + 0.6, h: 200, p: -15 }, { x: X, y: Y + 2.4, z: Z + 0.5, h: 0, p: 0 }, { x: X - 0.7, y: Y + 6.5, z: Z + 1.3, h: 0, p: -12 }][view];
    }]];
  }
  // the craft bench: list of [ 'SET:type:side', dx, dy, dz cells, heading, roll degrees, shields 0..1 ] round (150, 60), camera at
  // cam = [dx, dy, dz] looking at the middle (or at cam[3..5]); no HUD. at: another middle [x, y], on the ground (vehicles). The entries are the views' only, the sim never sees them
  function breakUp(n) { return [[n, () => { const e = app._bench.pop(); for (let k = 0; k < 5; k++) app.destr.addShipExplosionSection(Object.assign({}, e, { xv: 0, yv: 0, zv: 1 << 20 }), 63 & ~(1 << k), k, e.rec); }]]; }
  function craftBench(list, cam, n, at) {
    return [[n || 12, () => {
      const q = new URLSearchParams(root.location.search), P = at || (q.get('at') ? q.get('at').split(',').map(Number) : null), X = P ? P[0] : 150, Y = P ? P[1] : 60, land = (x, y) => app.world.findHeight(SF.wrap(x), SF.wrap(y)) / SF.STEPS_PER_CELL, Z = P ? land(X, Y) : Math.max(13, clearZ(150, 60, 8)), D = SF.ROT / 360; app.ship.god = true;
      const L = list || (q.get('craft') || 'EARTH:32:0').split(',').map((t, i, a) => [t, (i - (a.length - 1) / 2) * 7, 0, 0, 0]), V = cam || (q.get('cam') || '3,-7,2').split(',').map(Number);
      const items = L.map(([t, dx, dy, dz, h, r, k], i) => {
        const [gs, ty, sd] = t.split(':'), type = +ty, x = Math.round((X + dx) * P24) >>> 0, y = Math.round((Y + dy) * P24) >>> 0, z = Math.round(((P ? land(X + dx, Y + dy) : Z) + dz) * P24), xr = Math.round((h || 0) * D) & SF.ROT_LIMIT, zr = Math.round((r || 0) * D) & SF.ROT_LIMIT;
        return { kind: { 1: 'fighter', 2: 'big', 5: 'sat', 7: 'car' }[type >> 4], type, id: i + 1, alive: true, rec: root.SF_GFXDATA[gs].ships[ty], sdb: { side: +sd, start: [i, i * 3] }, side: +sd, perf: { shields: 4 }, shields: Math.round(128 * (k === undefined ? 1 : k)), thrustControl: 900, command: 0,
          x, y, z, xr, yr: 0, zr, px: x, py: y, pz: z, pxr: xr, pyr: 0, pzr: zr, born: false, canSee: true, zRoller: 0, speed: 0 };
      });
      if (!app._bench) {
        if (!app.crafts) { const c = app.crafts = new SF.CraftView(app.scene), up = app.bigships.update.bind(app.bigships); app.bigships.update = (...a) => { up(...a); c.update(...a); }; }      // (a page that does not draw them itself yet)
        for (const v of [app.bigships, app.fighterView, app.crafts]) { const up = v.update.bind(v); v.update = (ships, ...a) => up({ items: ships.items.concat(ships.bench ? [] : app._bench), bench: true }, ...a); }
      }
      app._bench = items; app._pin = () => pin(X, Y + 26, clearZ(X, Y + 26, 6), 0, 0);
      const T = [V[3] || 0, V[4] || 0, V[5] || 0], a = T[0] - V[0], b = T[1] - V[1], c = T[2] - V[2]; app._look = { x: X + V[0], y: Y + V[1], z: Z + V[2], h: Math.atan2(-a, -b) * 180 / Math.PI, p: Math.atan2(c, Math.hypot(a, b)) * 180 / Math.PI };
      const css = document.createElement('style'); css.textContent = 'body > :not(#view), body > :not(#view) * { visibility: hidden !important; }'; document.head.appendChild(css);
    }], [3, () => {}]];
  }
  SF.debug_scenes = SCENES;
  // ?scene=at&map=EARTH1_E_11E_11&at=100,60,1.5,180,-5: the bench's fixed camera anywhere (cell x, y, cells over the ground, heading, pitch;
  // a sixth number: that many ticks later)
  function sceneAt() { const v = String(app.atQ || '128,128,4,180,-10,3').split(',').map(Number), s = benchAt(v[0] || 0, v[1] || 0, v[2] || 1, v[3] || 0, v[4] || 0); s[1][0] = Math.max(3, v[5] | 0); return { live: (v[5] | 0) > 3, steps: s }; }
  function runScene(name) {
    const sc = name === 'at' ? sceneAt() : SCENES[name]; if (!sc) return;
    app.sceneRunning = true;
    let i = 0;
    const next = () => {
      if (i >= sc.steps.length) {
        app.sceneRunning = false; if (app.freeze) { tick = () => {}; render(1, 0); const r = render; render = () => r(1, 0); }   // screens.py: hold the last frame
        document.title = 'SCENE DONE ticks ' + app.loop.ticks + ' digs ' + app.world.digCalls;
        return;
      }
      const [n, fn] = sc.steps[i++];
      try { fn(); } catch (e) { console.error(e); }
      // live scenes render the last 2 s of every step tick by tick, so FX, smoke and cooling look as in play
      for (let k = 0; k < n; k++) { tick(); app.loop.ticks++; if (sc.live && k > n - 50) render(1, 40); }
      for (let f = 0; f < 6; f++) render(1, 1000 / 60);
      setTimeout(next, 50);
    };
    next();
  }

  function onOff(v) { return v ? 'ON' : 'OFF'; }
  // what the keys of sf_keys.js do (flying, SF.PlayerControls and SF.MouseFlight read theirs by themselves)
  const setView = (v) => { app.cam = v; app.camQ = null; if (!app.scripted && app.opts.view !== v) { app.opts.view = v; saveOptions(); } };      // the next flight starts there
  const flip = (id) => setOption(id, !app.opts[id]);
  const ACT = {
    camera() { setView(app.cam === 'chase' ? 'cockpit' : 'chase'); say(app.cam === 'cockpit' ? 'COCKPIT  ·  ' + SF.optionLabel('cockpit', app.opts.cockpit) : 'FROM BEHIND'); },
    cockpitLook() { setView('cockpit'); setOption('cockpit', SF.optionStep('cockpit', app.opts.cockpit, 1)); },
    shipSize() { setOption('size', app.opts.size === 'small' ? 'original' : 'small'); },
    pause() { if (closeTop()) return; if (app.mouse.on && !app.mouse.locked) { app.mouse.release(); app._hand = null; say('MOUSE RELEASED'); } else pause(); },
    controls: () => openControls(),
    nextWeapon() { app.ctrl.selectWeapon = true; },              // control_selectweapon before the next frame
    thrustLock() { app.ctrl.thrustLock = !app.ctrl.thrustLock; say('THRUST LOCK ' + onOff(app.ctrl.thrustLock)); },
    invert: () => flip('invert'), bloom: () => flip('bloom'), shadows: () => flip('shadows'), minimap: () => flip('minimap'), sound: () => flip('sound'),
    map() { if (app.ui) { app.ui.toggleMap(); if (app.audio) app.audio.playChime(false); } },
    recipes() { if (SF.panels) SF.panels.toggleBook(); },
    quality() { setOption('quality', SF.optionStep('quality', SF.gfx.quality.id, 1)); },
    photo: () => photo(),
    // debug
    god: () => setOption(godKey(), !app.ship.god),
    refill() { if (SF.panels) SF.panels.refill(); },
    crystals: (e) => app.debugFeed.push(+e.code.slice(5)),       // bonus_addpickup on the next tick
    overlay: () => setDebug(!app.debug),
    freeCam: () => setMode(app.mode === 'flight' ? 'free' : 'flight'),
    topView: () => setTop(!app.top),
    prevMap() { if (!app.game.mm) cycleMap(-1); }, nextMap() { if (!app.game.mm) cycleMap(1); },      // (a mission keeps its map)
    objects() { app.objects.visible = !app.objects.visible; say('OBJECTS ' + onOff(app.objects.visible)); },
    palette: () => setPalette(app.terrain.palette === 'natural' ? 'preview' : 'natural'),
    testFx: () => testFx(),
  };
  const partKey = (id) => { for (const p of SF.parts) if (p.keys && p.keys[id]) return (e) => p.keys[id](app, e); return null; };
  function onKey(e) {
    if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) return;
    const K = SF.keymap; if ((e.ctrlKey && !K.locked) || e.metaKey || e.altKey) return;                // the browser's own
    if (K.owns(e.code)) e.preventDefault();
    if (e.repeat || !app.terrain || app.attract || app.paused || app.ended || app.loading) return;
    let ids = K.find(e.code); if (!app.watching) {        // the debug panel decides whose key it is; orders need wingmen
      const D = ids.filter((id) => K.get(id).ctx === 'debug'), W = ids.filter((id) => K.get(id).ctx === 'wing'), rest = ids.filter((id) => D.indexOf(id) < 0 && W.indexOf(id) < 0);
      if (app.debug && D.length) ids = D; else { ids = app.wingmen ? rest.concat(W) : rest; if (!ids.length && D.length) say(W.length ? 'NO WINGMEN WITH YOU' : 'A DEBUG KEY: OPEN THE PANEL FIRST (' + K.label('overlay') + ')'); }
    }
    for (const id of ids) {
      const c = K.get(id).ctx, act = ACT[id] || partKey(id);
      if (c === 'battle' || c === 'observer') { if (app.watching && c === 'battle') app.battle.key(id); } else if (!app.watching) { if (act) act(e); } else if (c === 'any' && act) act(e);
    }
  }
  // the gamepad's camera, map and menu buttons, once a tick (SF.pollGamepad)
  function padKeys() {
    const P = app.pad;
    if (P.camera) ACT.camera(); if (P.map) ACT.map(); if (P.pause && !closeTop()) pause();
    if (P.hits) for (const id of P.hits) { if (id === 'cycleTarget' || /^order/.test(id)) { const f = id === 'cycleTarget' || app.wingmen ? partKey(id) : null; if (f) f({}); } else SF.callParts('pad', app, id); }
  }
  function setPalette(p) {
    app.terrain.setPalette(p);
    const pv = p === 'preview';
    app.terrain.water.visible = !pv;
    app.renderer.outputColorSpace = pv ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace; SF.gfx.usePost = !pv;                       // the preview legend is unlit flat colour: no tone mapping
    SF.gfx.sky.visible = !pv;
  }
  function setDebug(v) {
    app.debug = v; if (SF.keymap) SF.keymap.panel = v;
    for (const id of ['hud', 'help', 'flight']) $(id).style.display = v ? 'block' : 'none';
  }
  function cycleMap(d) {
    const sel = $('mapsel'); const n = sel.options.length;
    sel.selectedIndex = (sel.selectedIndex + d + n) % n; setMap(sel.value);
  }
  function setMode(m) {
    if (m === 'free' && app.mode !== 'free') {         // start the free camera where the view is now
      const c = app.persp.position, f = new THREE.Vector3(0, 0, -1).applyQuaternion(app.persp.quaternion);
      app.free.x = app.free.px = SF.wrap(-c.x / SF.CELL); app.free.y = app.free.py = SF.wrap(c.z / SF.CELL); app.free.z = app.free.pz = c.y / SF.CELL;
      app.free.yaw = Math.atan2(-f.x, -f.z); app.free.pitch = SF.clamp(Math.asin(SF.clamp(f.y, -1, 1)), -1.5, 1.5); app.mouse.release();
    }
    if (m === 'flight' && document.pointerLockElement) { app._noPause = performance.now() + 400; document.exitPointerLock(); }
    app.mode = m;
    say(m === 'free' ? app.watching ? 'FREE CAMERA' : 'FREE CAMERA (ship paused)' : 'FLIGHT');
  }
  function setTop(v) {
    app.top = v;
    if (v && document.pointerLockElement) document.exitPointerLock();
    SF.gfx.U.uFogOn.value = v ? 0 : 1;
    resize();
  }

  function resize() {
    const w = root.innerWidth, h = root.innerHeight;
    app.renderer.setSize(w, h, false);
    const pr = app.renderer.getPixelRatio();
    const k = app.resScale = SF.gfx.ease.scale; SF.gfx.resize(Math.floor(w * pr * k), Math.floor(h * pr * k));      // (a smaller picture is enlarged by the last pass; the canvas and the display over it keep their size)
    if (app.ui) app.ui.resize(w, h);
    app.persp.aspect = w / h; app.persp.updateProjectionMatrix();
    // top view: whole 256x256 tile, square, centred on tile (0,0), north up
    const half = 128 * SF.CELL * 1.03, a = w / h;
    const hx = a >= 1 ? half * a : half, hy = a >= 1 ? half : half / a;
    const o = app.ortho; o.left = -hx; o.right = hx; o.top = hy; o.bottom = -hy;
    o.position.set(SF.sx(128), 1500 * SF.CELL, SF.sz(128));
    o.lookAt(SF.sx(128), 0, SF.sz(128));
    o.updateProjectionMatrix();
  }

  // ---- 25 Hz game tick ----
  function tick() {
    app.input.beginTick();
    if (app.loading || !app.ship) return;
    if (app.attract || app.paused || app.ended || app.still || app.photo || app.translating) return;      // a menu is up (or the photo mode): the sim stands still
    SF.burn.tick();
    if (app.mode === 'free' || (app.ui && app.ui.mapOpen)) {
      if (app.mode === 'free') app.free.tick(app.oldKeys);
      if (app.watching) { app.battle.tick(); return; }                       // (a battle goes on without a pilot)
      SF.pollGamepad(app._spare || (app._spare = new SF.PlayerControls()), app.pad); if (app.pad.map || app.pad.pause) padKeys();
      return;
    }
    if (app.watching) { app.battle.tick(); return; }
    if (app.mouse.on) app._hand = app.mouse.locked ? 'lock' : 'free';
    app.ctrl.update(app.input); SF.pollGamepad(app.ctrl, app.pad); padKeys(); if (app.paused || (app.ui && app.ui.mapOpen)) return;
    app.mouse.update(app.ctrl, app.input, app.ship);
    app.steer.update(app.ctrl, app.input, app.ship, { mouse: app.mouse, pad: app.pad, docking: !!(app.game.mm && app.game.mm.dock.status !== 0) });
    if (app.assist && !app.scripted) app.assist.update(app.ctrl, app.oldKeys, app.ship, app.world, { mouse: app.mouse, pad: app.pad, docking: !!(app.game.mm && app.game.mm.dock.status !== 0) });
    if (!app.scripted) SF.callParts('steer', app, app.ctrl);
    // the original frame (sf_game.js): update_frame + collision_update + status_updatestatus
    while (app.debugFeed.length) app.game.feed.push(app.debugFeed.shift());    // invented debug keys 1..8
    app.game.tick(app.ctrl, {
      camera: app.lastCam,                             // comets: the draw camera of the last frame (camera_x/y/z_position)
      pin: app._pin || null,                           // scripted scene: hold the ship (invented debug)
    });
    if (app.game.ticks % 25 === 0) app.keeper.sync();
    if (app.keeper.supply(Math.max(app.game.battle ? 2 : 1, SF.hangar.advice(app.game.mm && app.game.mm.data)))) say('SUPPLIES AHEAD', 60);
    if (app.hints) app.hints.tick({ quiet: app.scripted || !!app.ship.dead || app.top || (app.game.mm && app.game.mm.dock.status !== 0), slow: app.ship.speed < 1100, thrust: app.ctrl.thrustLock || app.ctrl.thrust > 0, inside: !!app._inside });
    app.pose.push(app.ship);                           // the rendered pose: a spline through the last ticks (sf_camera.js)
    // the draw pass's lock + can_see (Draw_Land.c, sf_lockon.js) from the original's draw camera: tracking on the
    // wreck while crashed / game over, the cockpit, else CAMERA_NORMAL with the record's clip_size and ground clamp.
    // While a mission's first camera comes in (STATUS_ZOOMIN) it is that one; the first pass of a free flight is a chase view
    // (invented, so can_see is set from draw 1); the top view uses the chase camera (invented)
    // Mission mode: in a docking bay or docked the view is the bay's (Draw_Frame.c docked_camera).
    const st = app.game.combat.status.status, MM = app.game.mm, bay = MM && MM.dock.status !== 0 && MM.dock.ship ? MM.dock.ship : null;
    const mode = (st === 'crashed' || st === 'gameoverwait') ? 'tracking' : bay ? 'docked'
      : (app.cam === 'cockpit' && !app.top && app.game.ticks > 1) ? 'cockpit' : 'chase';
    if (app.fx) app.fx.shelter = bay ? Object.assign(sceneOf(bay.x, bay.y, bay.z, app._shelter || (app._shelter = { x: 0, y: 0, z: 0 })), { r2: 900 }) : null;      // (in the bay nothing bursts: sf_fx.js)
    const v = app.drawCam.tick(app.ship, st === 'zoomin' && !bay ? 'chase' : mode, app.destr.setId === SF.GRAPHICS_SET.SPACE, bay, MM && st === 'zoomin' ? app.game.combat.status.count : -1);
    app.game.lockPass(v);
    app.lastCam = { x: v.x / P24, y: v.y / P24, z: v.z / P24 };
    app.world.flushDirty();                            // terrain + minimap, once per tick
    if (app.minimap) app.minimap.tick();
    // gameplay options cues, once a tick, for the HUD and the sound alike: what the player's shots hit, and the ground ahead
    app.hits = SF.playerHits(app.game, app.hits); for (const s of app.hits.ships) MINE.add(s);
    if (app.hits.hit && app.ui && app.ui.confirmHit) app.ui.confirmHit(app.hits.kill > 0);
    app.pullUp = SF.uiOptions && SF.uiOptions.pullUpWarn ? pullUpProbe() : null;
    SF.callParts('tick', app);
    if (app.audio.tick) app.audio.tick(app);           // phase 4 studio sound: every event of this tick, with its place
    laserEvents(); destrEvents(); bonusEvents();
    shipEvents();
    arsenalEvents(); combatEvents(); fighterEvents(); missionEvents();
    if (app.game.battle) app.battle.events();
    app.hud.tick();
  }
  // (all of them, for a battle that is watched)
  function events() { laserEvents(); destrEvents(); bonusEvents(); arsenalEvents(); combatEvents(); fighterEvents(); missionEvents(); }

  // ---- M4 bonus events -> HUD, FX, audio (cosmetic)
  function bonusEvents() {
    const evs = app.bonus.events;
    for (const e of evs) {
      switch (e.type) {
        case 'message': say(e.text, e.kind === 'trap' ? 70 : 60); break;
        case 'pickup': {
          const p = sceneOf(e.b.x, e.b.y, e.b.z, Q), c = new THREE.Color(SF.CRYSTAL_COLOURS[e.id]);
          app.fx.spawnPickup(p.x, p.y + 1, p.z, [c.r, c.g, c.b]);
          app.audio.playChime(true);
          if (app.ui && app.ui.fly && SF.crystalOptions.easyCrystals) { const q = app._v.tmp.copy(p).project(app.persp), out = q.z > 1 || Math.abs(q.x) > 1 || Math.abs(q.y) > 1; app.ui.fly(e.id, (out ? 0.5 : q.x * 0.5 + 0.5) * root.innerWidth, (out ? 0.55 : 0.5 - q.y * 0.5) * root.innerHeight); }
          if (e.xp && app.ui && app.ui.gain) app.ui.gain(e.xp); else if (e.xp) say(e.xp.name + (e.xp.up ? e.xp.level != null ? ' LEVEL ' + e.xp.level : ' ' + e.xp.text : '  ' + e.xp.have + ' / ' + e.xp.need), e.xp.up ? 60 : 30);
          break;
        }
        case 'levelUp': app.audio.playChime(false); break;      // (pick.level: sf_audio_director.js)
        case 'rack': if (app.ui && app.ui.rackPop) app.ui.rackPop(e); break;
        case 'parachuteAward': say('PARACHUTE: ' + e.name.toUpperCase(), 70); break;
        case 'parachuteDrop': app.audio.playChime(false); break;
        case 'fountain': say('CRYSTAL FOUNTAIN', 60); break;
        case 'megaEnd': say('MEGASHIP OVER', 60); break;
      }
    }
    evs.length = 0;
  }

  const P24 = 16777216, Q = { x: 0, y: 0, z: 0 };

  // invented debug (X): fire a test laser pair at the boresight ground point, light the burn map there and
  // blow up a test explosion. FX only: it never digs and draws nothing from SF.rng, by design.
  function testFx() {
    if (app.mode !== 'flight' || !app.ship || app.ship.dead) return;
    const v = app._v, C = SF.CELL, w = app.world;
    const p = v.tmp.copy(v.pos), dir = v.wr.copy(v.fwd);
    dir.y -= 0.3; dir.normalize();                     // aim a little under the nose so level flight hits ground
    let hit = null;
    for (let d = 4; d < 1200; d += 2) {
      p.copy(dir).multiplyScalar(d).add(v.pos);
      const gx = -p.x / C, gy = p.z / C, ground = Math.max(0, w.meshHeight(gx, gy)) / SF.STEPS_PER_CELL * C;
      if (p.y <= ground) { p.y = ground; hit = { x: gx, y: gy, sea: w.meshHeight(gx, gy) < 0 }; break; }
    }
    if (!hit) { say('X: NO GROUND IN SIGHT'); return; }
    const hp = SF.shipModels.HARDPOINTS, s = app.shipMesh.userData.scale;
    for (const h of [hp.LEFT_LASER, hp.RIGHT_LASER]) {
      const m = app.shipMesh.localToWorld(v.wl.set(h[0] * s, h[1] * s, h[2] * s));
      app.fx.laser(m.x, m.y, m.z, p.x, p.y, p.z, app.laserLevel, 0.2);
    }
    app.audio.playLaser(1);
    if (hit.sea) { app.fx.spawnWaterSplash(p.x, 0, p.z, 0.8); return; }
    const cx = Math.round(hit.x), cy = Math.round(hit.y);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const r = Math.hypot(dx, dy);
      if (r <= 2.3) SF.burn.addHeat(SF.burn.cell(cx + dx, cy + dy), 14 * (1 - r / 3));
    }
    app.fx.spawnExplosion(p.x, p.y, p.z, 0.6, true);
    app.fx.spawnImpactSparks(p.x, p.y, p.z, 1.1, 0.48, 0.14, 8, true, 0.6);
    app.audio.playExplosion(v.pos.distanceTo(p) / C * 4, 0.9);
  }

  // eye adaptation: the deeper the camera sits in a canyon, the less sky it sees, the more the exposure opens (a
  // horizon test on the height map in 10 directions; no GPU readback). Slow, like an eye; bench scenes jump
  function adapt(c, dt) {
    const C = SF.CELL; let open = 0;
    for (let k = 0; k < 10; k++) {
      const a = k * 0.6283, dx = Math.cos(a), dz = Math.sin(a); let h = 0;
      for (let r = 5; r < 130; r *= 1.7) h = Math.max(h, (app.world.meshHeight(-(c.x + dx * r) / C, (c.z + dz * r) / C) - c.y) / r);
      open += 1 - h / Math.sqrt(1 + h * h);
    }
    // lava around the camera closes it again: a canyon of fresh rock must not burn the picture out
    let heat = 0; const bx = Math.round(-c.x / C), by = Math.round(c.z / C); for (let j = -4; j <= 4; j += 2) for (let i = -4; i <= 4; i += 2) heat += SF.burn.heat[SF.burn.cell(bx + i, by + j)];
    heat = Math.min(1, heat / 25 * 1.6);
    const want = (1 + 0.95 * Math.pow(Math.max(0, 1 - open / 10), 1.2)) * (1 - heat) + 0.60 * heat, P = SF.gfx.post;
    P.exposure += (want - P.exposure) * (app.sceneRunning || app.freeze ? 1 : 1 - Math.exp(-dt * 1.4));
  }

  // when a picture takes too long the quality gives way step by step, and comes back when there is room: sf_ladder.js (which quality fits this card: sf_fit.js)
  app.resScale = 1;

  let hudT = 0, lastFrame = 0; const NO_SHIPS = { items: [] };
  const camGround = (x, z) => (app.world.space ? -1e9 : app.world.meshHeight(-x / SF.CELL, z / SF.CELL));      // what a camera must stay above; space has none
  function render(alpha, frameMs, realMs) {
    if (!app.terrain || !app.ship) return;
    if (app.translating || (app.loading && app.loadScreen)) return;         // the loading screen covers a half-built map; a picture now would wait for its shaders
    { const E = SF.gfx.ladder, go = app.holdRes || app.sceneRunning ? [frameMs, realMs == null ? frameMs : realMs] : E.skip(frameMs, realMs == null ? frameMs : realMs); if (!go) return; frameMs = go[0]; realMs = go[1]; if (E.step(app, realMs)) resize(); }      // (a card that cannot hold sixty draws every second picture: sf_ladder.js)
    // nothing flies on between two ticks (pause, end, photo mode), and it goes on from this very moment
    const stands = !!(app.paused || app.ended || app.still || app.photo); if (stands) { alpha = (app.photo ? app.photo.alpha : app._alpha) || 0; app.loop.acc = alpha * SF.TICK_MS; } else app._alpha = alpha;
    const dt = stands ? 0 : Math.min(0.1, frameMs / 1000), real = Math.min(0.1, (realMs == null ? frameMs : realMs) / 1000);      // paused: a still picture
    app.time += dt;
    const C = SF.CELL, s = app.ship.lerp(alpha, app._s), v = app._v;
    let camera = app.ortho, refX = 128, refY = 128;
    if (!app.top) {
      camera = app.persp;
      if (app.mode === 'free') {
        const p = app.free.lerpPos(alpha, app._p);
        refX = p.x; refY = p.y;
        camera.position.set(SF.sx(p.x), SF.sy(p.z), SF.sz(p.y));
        camera.rotation.set(app.free.pitch, app.free.yaw, 0);
      } else if (app.watching && !app.attract && app.observer && app.observer.on) {      // nobody flies: a camera of one's own (sf_observer.js)
        app.observer.update(camera, alpha, dt); refX = app.observer.x; refY = app.observer.y;
      } else if (app.watching && !app.attract) {       // nobody flies: the cameras of sf_battle_view.js
        app.battleCam.update(camera, app.game.battle.director, alpha, dt); refX = app.battleCam.x; refY = app.battleCam.y;
      } else {
        const P = app.pose.sample(alpha), M = app.mouse, o = app._co || (app._co = { ground: camGround }); M.frame(dt);
        refX = P.x; refY = P.y; v.pos.set(SF.sx(P.x), SF.sy(P.z), SF.sz(P.y));
        o.cockpit = app.cam === 'cockpit'; o.thrust = Math.max(0, app.ship.thrust_control) / 1024; o.speed = Math.abs(app.ship.speed) / 4096; o.lookX = M.lookX + app.pad.lookX; o.lookY = M.lookY + app.pad.lookY; o.time = app.time; o.calm = app.opts.calmHorizon && lookNow() !== 'cabin';
        app.chase.update(camera, P, v.pos, dt, o);
        missionCamera(camera, alpha, dt, v.pos, P, refX, refY);
      }
      // T-030: while the player is dead the rendered camera backs away from the wreck and rises (the sim's own camera,
      // CAMERA_TRACKING, is SF.DrawCamera and stays as it is)
      if (app.proxy.suspended && !app.watching && !app.attract) {
        const t = app._deadT = (app._deadT || 0) + dt, k = 1 - Math.exp(-t * 0.9), p = camera.position, X = v.pos.x, Y = v.pos.y, Z = v.pos.z;
        const dx = p.x - X, dz = p.z - Z, l = Math.hypot(dx, dz) || 1, a = 0.35 * t, ca = Math.cos(a * 0.35), sa = Math.sin(a * 0.35), nx = (dx * ca - dz * sa) / l, nz = (dx * sa + dz * ca) / l, R = l + 17 * k;
        p.x = X + nx * R; p.z = Z + nz * R; p.y = Math.max(p.y + 7 * k, camGround(p.x, p.z) + 1.5); camera.lookAt(X, Y + 1.5 * k, Z);
      } else app._deadT = 0;
      if (app.attract && app.mode === 'flight') { const at = SF.stage.look(app, camera, dt); refX = at.x; refY = at.y; } else if (SF.stage.perf) SF.stage.leave();      // the menu: the own ship in calm flight (sf_menu_stage.js)
      const L = app.attract ? null : app._look;      // look bench: a fixed rendered camera
      if (L && app.mode === 'flight') {
        refX = L.x; refY = L.y;
        camera.position.set(SF.sx(L.x), SF.sy(L.z), SF.sz(L.y));
        camera.rotation.set(L.p * Math.PI / 180, -L.h * Math.PI / 180, (L.r || 0) * Math.PI / 180);
      }
    }
    { const at = SF.callParts('view', app, camera, dt, real); if (at) { refX = at.x; refY = at.y; } }
    app.refX = refX; app.refY = refY;
    const sm = app.shipMesh, room = !app.top && app.mode === 'flight' && app.front && app.front.screen === 'ship';      // the SHIP page: the ship on show
    if (app.mode === 'free' || app.top) app.pose.sample(alpha);
    sm.position.set(SF.sx(SF.unwrapNear(app.pose.x, refX)), SF.sy(app.pose.z), SF.sz(SF.unwrapNear(app.pose.y, refY))); sm.quaternion.copy(app.pose.q); if (app.attract) SF.stage.place(sm);
    // the player's ship is drawn while it is in the ships list (suspended = dead; with the megaship-death quirk a
    // suspended ship can even fly on, invisible, until STATUS_CRASHED brings it back)
    sm.visible = room || app.attract || !app.proxy.suspended;
    if (room) { if (SF.garage) SF.garage.show(app, camera, sm, Math.min(0.1, frameMs / 1000), refX, refY); else showroom(camera, sm, Math.min(0.1, frameMs / 1000), refX, refY); } else if (app._room) app._room = null;
    const inside = app.mode === 'flight' && app.cam === 'cockpit' && !app.photo && !app.top && !app.attract && !room && !app.watching && MC.k < 0.5 && app.game.combat.status.status !== 'zoomin';
    if (app._inside !== inside) { app._inside = inside; sm.traverse((q) => { if (inside) { q.layers.disable(0); q.layers.disable(1); } else { q.layers.enable(0); q.layers.enable(1); } q.layers.enable(2); }); SF.gfx.shadows.close = inside; app.chase.reset(); document.body.classList.toggle('sf-cockpit', inside); }   // the hull stays in the water's mirror
    sm.updateMatrixWorld(true);
    v.pos.setFromMatrixPosition(sm.matrixWorld);
    v.fwd.set(0, 0, -1).transformDirection(sm.matrixWorld);
    if (app.watching) v.pos.copy(camera.position);     // (what is measured from the pilot's ship is measured from the camera)
    app.topMarker.visible = app.top;
    if (app.top) { app.topMarker.position.set(SF.sx(s.x), 40 * C, SF.sz(s.y)); app.topMarker.rotation.set(0, -SF.rotToRad(s.h), 0); }

    const look = lookNow(); app.cockpit.visible = inside && look === 'cabin' && !app.proxy.suspended && !app.chase.rear; if (app.cockpit.group.visible) app.cockpit.place(v.pos, app.pose.q);
    const mapOpen = app.ui && app.ui.mapOpen;
    if (!mapOpen) {
      if (app.mode === 'flight' && !app.proxy.suspended && !app.attract) contrails(s);
      else v.hasPrev = false;
      app.fx.update(dt, (x, z) => app.world.meshHeight(-x / C, z / C) / SF.STEPS_PER_CELL * C);
      if (app.objects.cloudsDirty) { app.objects.cloudsDirty = false; SF.gfx.air.setClouds(app.objects.list.filter((e) => e.id === 60).map((e) => ({ x: e.sx, y: e.z * C + 95, z: e.sz }))); }
      app.objects.update(app.time, camera.position);
      if (!app.attract) drawLasers(alpha); else app.fx.ribbon = null; lavaFx(dt);
      if (sm.visible && !inside && dt > 0) sm.userData.plumes(app.fx, app.attract ? SF.stage.thrust : Math.max(0, app.ship.thrust_control) / 1024, app.time);
    }
    const vfx = mapOpen ? null : app.fx;
    app.debris.update(app.destr, alpha, app.refX, app.refY);
    burning(dt, vfx);
    // the menu's backdrop: the world without the ships that stopped in the air when the flight ended
    const ships = app.attract ? NO_SHIPS : app.ships;
    app.crystals.update(ships, alpha, app.refX, app.refY, app.time, vfx);
    app.weapons.update(ships, alpha, app.refX, app.refY, app.time, vfx);
    app.bigships.update(ships, alpha, app.refX, app.refY, app.time, dt > 0 ? vfx : null);
    app.crafts.update(ships, alpha, app.refX, app.refY, app.time, dt > 0 ? vfx : null);
    app.fighterView.update(ships, alpha, app.refX, app.refY, app.time, dt, dt > 0 ? vfx : null, app.world, camera.position);
    camera.updateMatrixWorld();
    if (!app.top) { const d = SF.gfx.U.uSun1Dir.value, c = camera.position; let clear = true; for (let t = 12; t < 900 && clear; t *= 1.22) if (app.world.meshHeight(-(c.x + d.x * t) / C, (c.z + d.z * t) / C) > c.y + d.y * t) clear = false; SF.gfx.sunClear = clear; adapt(c, dt); }
    const land = !app.top && app.terrain.palette === 'natural' && !app.world.space; app.patch.update(camera.position, land, app.world.space ? null : app.terrain.group); if (!mapOpen && !app.top) airFx(dt, s); SF.gfx.post.dt = dt || 1 / 60;
    app.scatter.update(land);
    app.fx.prepare(camera.position.x, camera.position.y, camera.position.z);
    const fo = app.watching && app.mode !== 'free' && !app.attract ? app.battleCam.at : app.mode === 'free' || app.proxy.suspended || inside ? camera.position : v.pos;
    SF.callParts('frame', app, camera, dt); SF.stage.light(app, dt); SF.stage.world(app);
    SF.gfx.update(camera, fo.x, fo.y, fo.z, app.time);
    app.audio.updateEngine(Math.max(0, app.ship.thrust_control) / 1024, app.ship.thrust_control > 870, !!mapOpen || app.mode !== 'flight' || !!app.ship.dead || app.watching || app.attract || app.paused || app.ended || app.still || !!app.photo);

    const d = uiData(camera, dt);
    if (app.cockpit.group.visible) app.cockpit.draw(dt, d, s, app.minimap && app.minimap.img);
    if (mapOpen) app.ui.renderMap(app.renderer, d);
    else SF.gfx.render(app.renderer, app.scene, camera);
    if (app.visor) app.visor.frame(dt, d, s, app.minimap && app.minimap.img);      // draws nothing while d.look is null
    if (app.ui) app.ui.frame(dt, d);
    if (app.game.battle) app.battle.frame(dt);
    if (app.minimap) { const m = app._mm || (app._mm = {}); m.x = s.x; m.y = s.y; m.x_rot = s.h; app.minimap.frame(m, d.hidden || !!mapOpen, d.air, !!(app.game.mm && app.game.mm.scannerBust === 1)); }
    hudT += frameMs;
    if (hudT > 100) { hudT = 0; if (app.debug) updateDebug(); if (app.opts.fps) $('sf-fps').textContent = Math.round(app.loop.fps) + ' FPS'; }
    lastFrame = frameMs;
  }

  // the look of the view from inside: the option; a scripted scene keeps the old cabin unless ?look= asks
  const lookNow = () => (app.visor && app.visor.has(app.lookQ) ? app.lookQ : app.lookQ === 'cabin' || app.scripted || !app.visor || !app.visor.has(app.opts.cockpit) ? 'cabin' : app.opts.cockpit);

  function uiData(camera, dt) {
    const sh = app.ship, d = {
      hidden: app.top || app.mode !== 'flight' || app.terrain.palette !== 'natural' || app.attract || app.watching,
      mission: app.game.battle ? app.watching ? null : SF.battleHudData(app.game, sh) : app.game.mm ? missionHud() : null,     // mission mode: the objective line, the marks, the mothership
      camera, ship: sh, shipPos: app._v.pos, shipForward: app._v.fwd, laserLevel: sh.perf.weapons[0],
      refX: app.refX, refY: app.refY, objects: (app.objects && app.objects.list) || [], world: app.world,
      terrain: app.terrain, burnTex: SF.burn.tex, fps: app.loop.fps, mapName: app.world.name, god: sh.god,
      air: airContacts(), attackers: app.game.fighters ? app.game.fighters.cockpitEnemySmall : 0, quality: SF.gfx.quality.id, threats: threats(), opts: app.opts, cockpit: !!app._inside, look: app._inside && !app.proxy.suspended && !(app.ui && app.ui.mapOpen) && lookNow() !== 'cabin' ? lookNow() : null, aim: app.mouse.on && !sh.dead ? aimPoint() : null,
      thrustLock: app.ctrl.thrustLock, invertPitch: app.ctrl.invertPitch, bloom: SF.gfx.post.bloom,
      shadows: SF.gfx.shadows.enabled, muted: app.audio.muted, dt, score: app.game.battle ? null : app.destr ? app.destr.score : 0,      // (in a battle everybody's hits count for it)
     
      xp: app.bonus && app.bonus.xp && SF.hangarOptions.crystalXp ? SF.hangar.bars(app.bonus.home || sh.normalPerf || sh.perf, app.bonus.xp) : null,
      rack: app.bonus ? app.bonus.pickups : null, pickupCount: app.bonus ? app.bonus.pickupCount : 0,
      fastCrystals: app.bonus ? app.bonus.fastCrystals : 0, megaShip: app.bonus ? app.bonus.megaShip : 0,
      weapon: app.ctrl.weapon, pods: sh.pods,
      // M5: lives, the dead state, missiles going for the player, the beam, the real lock (sf_lockon.js)
      ground: app.game.groundList,               // mission.groundlist, destroyed entries GROUND_NULL (tactical map)
      lives: app.game.battle ? null : app.game.combat.lives, dead: !!app.proxy.suspended || sh.shields <= 0, status: app.game.combat.status.status,
      incoming: SF.uiOptions && SF.uiOptions.newHud ? HUNT.length : app.game.combat.incoming || 0, beam: app.game.combat.beamOn(), lock: lockTarget(),
      title: app.game.battle ? 'BATTLE' : app.game.mm ? app.game.mm.data.title : SF.mapTitle ? SF.mapTitle(app.world.name) : '', place: app.game.battle ? '' : app.game.mm ? app.game.mm.data.levelName.toUpperCase() + ' ' + app.game.mm.data.number : 'FREE ROAM',      // (sf_visor.js; a battle has a mission record too, SF.battleMission, but no level)
      pullUp: SF.uiOptions && SF.uiOptions.pullUpWarn ? app.pullUp : null,
      impact: SF.uiOptions && SF.uiOptions.impactPipper ? impactProbe() : null,
    };
    SF.callParts('data', app, d, camera, dt);
    return d;
  }
  // ---- what the scanner shows (view only): the fighters of both sides, air-to-air missiles, parachutes. Empty while a
  // jammer keeps the scanner bust (SF_Map.c map_drawships: `if (mission.scanner_bust == 0)`)
  const AIR = [];
  function airContacts() {
    AIR.length = 0;
    const M = app.game.mm, P = app.proxy, sh = app.ship, S = SF.SDB, mother = M && M.mother ? M.mother() : null; if (M && M.scannerBust === 1) return AIR;
    for (const e of app.ships.items) {
      if (!e.alive) continue;
      const k = e.kind === 'fighter' || e.kind === 'sat' || e.kind === 'car' || (e.kind === 'big' && e.sdb && !(mother && e.type === mother.type)) ? e.kind : e.kind === 'parachute' ? 'chute' : e.kind === 'weapon' && e.type === SF.WEAPON_TYPE.AIR_TO_AIR ? 'missile' : null; if (!k) continue;
      const x = e.x / P24, y = e.y / P24, z = e.z / P24, b = e.sdb, kill = b ? b.kill : 0;
      AIR.push({ kind: k, e, x, y, z, h: e.xr || 0, friend: k === 'missile' ? e.owner === P : !!b && b.side === 1, mode: b ? b.mode : 0, dist: Math.hypot(SF.wrapDelta(x - sh.x), SF.wrapDelta(y - sh.y), z - sh.z),
        must: kill === S.KILL_MUSTDIE || kill === S.KILL_MUSTSTOPFLIGHT, save: kill === S.KILL_MUSTSURVIVE || kill === S.KILL_MUSTSURVIVEFLIGHT, onMe: k === 'fighter' ? !!b && b.command === P && b.mode === 0 : k === 'missile' && e.target === P,
        wing: k === 'fighter' && !!b && b.side === 1 && b.mode === S.MODE_FORMATION && b.command === P });
    }
    return AIR;
  }
  // ---- mission mode, what the HUD and the tactical map show (view only): the objective in words, the marks
  // (targets, the mothership), the mothership's route. Reads SF.Mission.objective(), changes nothing.
  // the way into the mothership's bay (the box of type 1 of her record, open to the rear): the middle of its mouth, the direction out of
  // it, and how the player stands to it. View only; the cockpit draws the frames of light that lead in (sf_visor.js)
  const AP = { x: 0, y: 0, z: 0, bx: 0, by: 0, roll: 0, along: 0, side: 0, up: 0, good: false, done: false, text: '' };
  function approach(e, sh) {
    const b = ((e.rec && e.rec.boxes) || []).find((q) => q[0] === 1); if (!b) return null;
    const a = SF.rotToRad(e.xr), bx = Math.sin(a), by = Math.cos(a), out = Math.min(Math.max(b[5], b[8]), Math.max(...e.rec.boxes.map((q) => (q[0] ? 0 : Math.max(q[5], q[8]))))) / P24, up = (b[6] + b[9]) / 2 / P24, z = SF.rotToRad(e.zr); AP.bx = bx; AP.by = by; AP.roll = z > Math.PI ? z - 2 * Math.PI : z; AP.x = e.x / P24 + bx * out + by * up * Math.sin(z); AP.y = e.y / P24 + by * out - bx * up * Math.sin(z); AP.z = e.z / P24 + up * Math.cos(z);
    const dx = SF.wrapDelta(sh.x - AP.x), dy = SF.wrapDelta(sh.y - AP.y); AP.along = dx * bx + dy * by; AP.side = dx * by - dy * bx; AP.up = sh.z - AP.z; AP.done = app.game.mm.dock.status !== 0;
    const c = 0.4 + Math.max(0, AP.along) * 0.12; AP.good = AP.along > 0 && Math.abs(AP.side) < c && Math.abs(AP.up) < c * 0.7;
    AP.text = AP.done ? 'DOCKING' : Math.hypot(dx, dy, AP.up) > 40 ? 'FLY TO HER' : AP.along < 0 ? 'FLY ROUND BEHIND HER' : AP.good ? 'IN LINE  \u00b7  ' + AP.along.toFixed(0) + ' CELLS' : Math.abs(AP.up) >= c * 0.7 ? (AP.up > 0 ? 'GO LOWER' : 'GO HIGHER') : 'LINE UP WITH THE FRAMES';
    return AP;
  }
  const MH = { text: '', sub: '', marks: [], mother: null, path: null, scannerBust: false, timer: 0 };
  function missionHud() {
    const M = app.game.mm, o = M.objective(), ms = M.mother(), sh = app.ship, out = MH;
    out.marks.length = 0; out.mother = null; out.approach = null; out.path = null; out.sub = ''; out.scannerBust = o.scannerBust; out.timer = o.timer; out.docked = o.dockStatus === 3;
    const st = o.status;
    if (ms) for (const e of M.entries) {               // (T/6 has three: the map and the distance take the nearest)
      if (!e || !e.alive || e.type !== ms.type) continue;
      const mx = e.x / P24, my = e.y / P24, mz = e.z / P24, d = Math.hypot(SF.wrapDelta(mx - sh.x), SF.wrapDelta(my - sh.y), mz - sh.z);
      if (!out.mother || d < out.mother.dist) { out.mother = { x: mx, y: my, z: mz, h: e.xr, dist: d, friend: e.sdb.side === 1 }; out.path = e.sdb.command && e.sdb.mode === 1 ? e.sdb.command : null; }
      if (out.mother.x === mx && out.mother.y === my) out.approach = o.waitingToDock && !o.docked && e.sdb.side === 1 ? approach(e, sh) : null;
      out.marks.push({ x: mx, y: my, z: mz + 0.3, kind: 'mother', label: e.sdb.side === 1 ? 'MOTHERSHIP' : 'MOTHERSHIP (HOSTILE)', dist: d, hot: o.waitingToDock && !o.docked, e });
    }
    if (!o.scannerBust && o.dockStatus !== 3) for (const g of app.game.groundList) {     // (none through the walls of the bay)
      if (g[2] !== 0) continue;
      const z = Math.max(0, app.world.height[((g[1] & 255) << 8) | (g[0] & 255)] - 17) / 8 + 0.6;
      out.marks.push({ x: g[0], y: g[1], z, kind: 'target', label: 'TARGET', dist: Math.hypot(SF.wrapDelta(g[0] - sh.x), SF.wrapDelta(g[1] - sh.y), z - sh.z), hot: true });
    }
    if (st === 'zoomin') out.text = M.data.title.toUpperCase();
    else if (st === 'missioncompletedwait' || st === 'missioncompleted') out.text = 'MISSION COMPLETED';
    else if (st === 'gameoverwait' || st === 'gameover') out.text = 'MISSION FAILED';
    else if (o.dockStatus === 3 && !o.waitingToDock) { out.text = 'DOCKED'; out.sub = 'FIRE TO LAUNCH'; }
    else if (o.targets > 0) { out.text = 'DESTROY THE TARGETS'; out.sub = o.targets + ' LEFT'; }
    else if (o.hidden > 0) { out.text = 'FIND THE SECRET TARGETS'; out.sub = o.hidden + ' LEFT'; }
    else if (o.ships > 0) { const q = SF.goalShips(app.ships.items); out.text = q.text; out.sub = o.ships + ' LEFT' + (q.more ? '  ·  ' + q.more : ''); }
    else if (o.defend > 0) out.text = 'DEFEND THE CONVOY';
    else if (o.waitingToDock) { out.text = 'DOCK WITH THE MOTHERSHIP'; out.sub = out.mother ? (out.mother.friend ? out.mother.dist.toFixed(0) + ' CELLS  ·  ENTER THE BAY FROM BEHIND' : 'SHE IS HOSTILE') : 'MOTHERSHIP LOST'; }
    else out.text = '';
    if (st === 'continue' && o.dockStatus !== 3) for (const q of [SF.goalWards(M), o.scannerBust ? SF.goalScanner(M) : '']) if (q) out.sub += (out.sub ? '  ·  ' : '') + q;      // (sf_goal.js)
    return out;
  }
  // ---- mission mode, the rendered camera (view only). STATUS_ZOOMIN (SF_Status.c ~141: camera[0].y_rot =
  // -(count << 10), zoom = 1100 + (count << 6)): the view starts 16 times as far, straight above, and swoops in behind
  // the ship in 33 frames. In a docking bay or docked (Draw_Frame.c ~269): the bay's camera, 7/8 cell ahead of and
  // 5/16 above the mother ship's centre, looking back at the fighter.
  const MC = { k: 0, f: new THREE.Vector3(), p: new THREE.Vector3(), q: new THREE.Quaternion(), m: new THREE.Matrix4(), o: { pos: new THREE.Vector3(), q: new THREE.Quaternion() }, up: new THREE.Vector3(0, 1, 0) };
  function missionCamera(cam, alpha, dt, pos, pose, refX, refY) {
    const g = app.game, M = g.mm, C = SF.CELL;
    if (!M || app._look) { MC.k = 0; return; }
    const S = g.combat.status;
    if (S.status === 'zoomin') {
      const n = Math.max(0, Math.min(256, S.count + 8 * (1 - alpha))), soft = !!(SF.steerOptions && SF.steerOptions.smoothSteer), x = 1 - n / 256, c = soft ? 256 * (1 - x * x * x * (x * (x * 6 - 15) + 10)) : n, a = c / 256 * Math.PI / 2 * 0.985;      // (the swoop begins and ends softly; it had begun at its fastest)
      const D = app.chase.BASE * app.chase.size * (1100 + c * 64) / 1100, f = MC.f.set(0, 0, -1).applyQuaternion(pose.q);
      f.y = 0; if (f.lengthSq() < 1e-6) f.set(0, 0, -1); f.normalize(); if (soft) { MC.p.copy(cam.position); MC.q.copy(cam.quaternion); }      // (where the flight's own camera is: the swoop ends there, without a jump)
      cam.position.copy(pos).addScaledVector(f, -D * Math.cos(a)); cam.position.y += D * (Math.sin(a) + 0.25 * Math.cos(a));
      const gy = camGround(cam.position.x, cam.position.z) + 1; if (cam.position.y < gy) cam.position.y = gy;
      cam.up.set(0, 1, 0); cam.lookAt(pos.x, pos.y + D * 0.25 * Math.cos(a) * 0.5, pos.z);
      if (soft) { const k = 1 - n / 150, w = k > 0 ? k * k * (3 - 2 * k) : 0; cam.position.lerp(MC.p, w); cam.quaternion.slerp(MC.q, w); }
      MC.k = 0; return;
    }
    const d = M.dock, want = d.status !== 0 && d.ship && d.ship.alive; if (!want) { MC.k = SF.bayView(app, cam, dt, pos, null); return; }
    const o = app.bigships.pose(d.ship, alpha, refX, refY, MC.o); MC.p.set(0, 0.3125 * C, -0.875 * C).applyQuaternion(o.q).add(o.pos);
    MC.k = SF.bayView(app, cam, dt, pos, d, MC.p, MC.f.set(0, 0, -1).applyQuaternion(o.q));      // (sf_view.js: how one gets to that place and away from it)
  }
  // ---- the SHIP page (sf_menu_ship.js, invented): the real ship high over the land, turning slowly. The camera is turned so that the ship stands in
  // the free part of the page, at the right above the middle. It uses the time of the frame, so it turns in the pause too
  function showroom(cam, sm, dt, x, y) {
    const C = SF.CELL, R = app._room || (app._room = { a: 0.7, q: new THREE.Quaternion(), e: new THREE.Euler(), d: new THREE.Vector3(), f: new THREE.Vector3(0, 0, -1) }); if (!calm.matches) R.a += dt * 0.35;
    const X = SF.sx(x), Z = SF.sz(y), Y = Math.max(app.world.meshHeight(-X / C, Z / C) + 60, 90), D = SF.SHIP_LENGTH * C * (sm.userData.size || 1) * 2.9, el = 0.36;
    sm.position.set(X, Y, Z); sm.quaternion.setFromEuler(R.e.set(0.04, 0, 0.10 * Math.sin(R.a * 0.8)));
    if (cam.fov !== 40) { cam.fov = 40; cam.updateProjectionMatrix(); }
    cam.position.set(X + Math.sin(R.a) * Math.cos(el) * D, Y + Math.sin(el) * D, Z + Math.cos(R.a) * Math.cos(el) * D); cam.up.set(0, 1, 0); cam.lookAt(X, Y, Z);
    const w = root.innerWidth, h = root.innerHeight, box = document.querySelector('.sf-shipview'), b = box ? box.getBoundingClientRect() : null, k = Math.tan(cam.fov * Math.PI / 360);
    const nx = b && b.width ? (b.left + b.width / 2) / w * 2 - 1 : 0.5, ny = b && b.height ? 1 - (b.top + b.height / 2) / h * 2 : 0.3;
    cam.quaternion.multiply(R.q.setFromUnitVectors(R.d.set(nx * k * w / h, ny * k, -1).normalize(), R.f));
  }
  const calm = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const AIM = { x: 0, y: 0, z: 0 };
  function aimPoint() { const a = SF.aimVector(app.mouse.h, app.mouse.p, AIM), p = app._v.pos; a.x = p.x + a.x * 320; a.y = p.y + a.y * 320; a.z = p.z + a.z * 320; return a; }
  // weapons homing on the player (view only): the HUD's direction cues
  // (invented, not in ORIGINAL: only those that can still reach him, the nearest first. SF.threats, sf_weapons.js)
  const THREATS = [], HUNT = [];
  function threats() {
    THREATS.length = 0; const own = SF.uiOptions && SF.uiOptions.newHud; if (own) { SF.threats(app.game, app.proxy, HUNT); for (const q of HUNT) if (THREATS.length < 6) THREATS.push(q); return THREATS; }
    for (const e of app.ships.items) if (e.alive && e.kind === 'weapon' && e.target === app.proxy && THREATS.length < 6) THREATS.push({ e, x: e.x / P24, y: e.y / P24, z: e.z / P24 });
    return THREATS;
  }
  // ---- options: the list, the texts and the defaults are in sf_options.js; what they switch is here. Remembered in this
  // browser. (Ship size: the original's 0.28 cells or the small 0.18 variant; view only, the simulation always uses the
  // original's record)
  const SMALL = 0.18 / SF.SHIP_LENGTH;
  app.opts = Object.assign({}, SF.OPTION_DEFAULTS);
  const ARMOUR = { original: 1, weak: 3, veryweak: 6 };      // damage multiplier on objects (SF.destructionOptions.damageScale)
  // which of the three god mode settings counts now: free roam, missions, battles
  const godKey = () => { const k = app.session && app.session.kind; return k === 'mission' ? 'godMission' : k === 'battle' ? 'godBattle' : 'god'; };
  const REFILL = 45 * SF.TICK_HZ;                            // invented: a hangar's next fighter in free roam
  const refillTicks = () => (!app.scripted && app.opts.fighters && app.session && app.session.kind === 'free' ? REFILL : 0);
  function loadOptions() {
    let saved = null; try { saved = JSON.parse(root.localStorage.getItem('idleStarF.options') || 'null'); } catch (e) { saved = null; }      // file:// may refuse
    app.firstVisit = !saved || typeof saved !== 'object'; Object.assign(app.opts, SF.optionsFrom(saved));
  }
  function saveOptions() { try { root.localStorage.setItem('idleStarF.options', JSON.stringify(Object.assign({ v: SF.OPTION_VERSION }, app.opts))); } catch (e) { /* ignore */ } }
  // the free-roam switch: fills or empties the hangars of a free flight (SF.Game.setFighters); a mission has its own
  function freeFighters() {
    const on = !!app.opts.fighters; app._freeFighters = on; app.hangars = app.game.setFighters(on); if (!app.loading) app.fighterView.prepare(app.game);      // (while a map is made: fleet() does it)
  }
  function applyOptions() {
    const k = app.opts.size === 'small' ? SMALL : 1; app.shipMesh.scale.setScalar(k); app.shipMesh.userData.size = k; app.chase.size = k; app.weapons.podScale = k;
    if (!app.scripted) app.cam = app.camQ || app.opts.view;
    app.mouse.sens = app.opts.sens; app.ctrl.invertPitch = app.opts.invert;
    SF.destructionOptions.damageScale = app.scripted ? 1 : ARMOUR[app.opts.armour] || 1;      // scripted scenes (?scene=) keep the original's hit counts
    SF.applySwitches(app.scripted ? SF.GAMEPLAY_PRESETS.original : app.opts);                  // scripted scenes fly the original
    SF.combatOptions.hitboxScale = app.scripted ? 1 : k; SF.combatOptions.hangarRefill = refillTicks();
    if (app.game && !app.scripted && !!app.opts.fighters !== !!app._freeFighters) freeFighters();
    SF.flightOptions.steadyNose = !app.scripted;        // the page's flight as it always was (docs/07 quirk 10); not an option yet
    SF.steerOptions.steerSoft = app.opts.steerSoft;
    SF.uiOptions.lines = app.opts.lines / 100; SF.uiOptions.calmFx = !!app.opts.calmFx; SF.uiOptions.sides = !!app.opts.sides; SF.controlOptions.rumble = !!app.opts.rumble && !app.scripted;
    if (app.hudQ === 'new' || app.hudQ === 'old') SF.uiOptions.newHud = app.hudQ === 'new';
    // the switches that belong to no preset (a scripted scene sets its own)
    if (!app.scripted) for (const k in SF.EXTRA_SWITCHES) { const o = SF[SF.EXTRA_SWITCHES[k]]; if (o) o[k] = !!app.opts[k]; }
    SF.gfx.post.setGrade(app.scripted && !app.gradeQ ? 'classic' : app.gradeQ || app.opts.grade);                 // and the classic grade, unless ?grade= asks
    const look = app.scripted ? SF.OPTION_DEFAULTS : app.opts;
    SF.gfx.post.bloom = look.bloom; SF.gfx.shadows.enabled = look.shadows; if (app.minimap) app.minimap.show(look.minimap);
    app.audio.setMuted(!app.opts.sound); app.audio.setVolumes({ all: app.opts.volAll, effects: app.opts.volEffects, warnings: app.opts.volWarnings, engine: app.opts.volEngine, ambience: app.opts.volAmbience, menu: app.opts.volMenu });
    $('sf-fps').style.display = look.fps ? 'block' : 'none';
  }
  // one setting: from the menu, or from a key while flying (then a short message says so)
  function setOption(name, value) {
    const row = SF.optionRow(name); if (!row) return;
    if (name === 'quality') { setQuality(value); if (SF.fit && SF.fit.bear) SF.fit.bear(value); }      // (his own choice, made now: nobody tells him afterwards that it is heavy for this device, sf_fit.js)
    else if (name === 'fullscreen') { fullscreen(); return; }
    else if (name === 'soundSet') { SF.sound.setMode(value); return; }
    else {
      app.opts[name] = value;
      if (name === 'gameplay') { Object.assign(app.opts, SF.GAMEPLAY_PRESETS[value]); app.opts.cockpit = SF.cockpitFor(value, app.opts.cockpit); } else if (row.preset) app.opts.gameplay = SF.detectGameplayPreset(app.opts);
      if (name === godKey() && app.session && app.ship) app.ship.god = value;
      if (name === 'grade') app.gradeQ = null;
      if (name === 'sound' && value && SF.sound.mode === 'off') SF.sound.setMode('studio');      // (?sound=off, or the console)
      applyOptions(); saveOptions();
    }
    if (app.front && app.front.isOpen) return;
    const hangars = name === 'fighters' && value && app.game && !app.game.mm ? app.hangars ? '  ·  ' + app.hangars + ' HANGARS ON THIS MAP' : '  ·  NO HANGARS ON THIS MAP' : '';
    say((name === godKey() ? 'GOD MODE' : row.name) + ': ' + SF.optionLabel(name, value) + hangars);
  }
  // a page of the options, or all of them, back to what a new visitor gets
  function resetOptions(page) {
    if (!page) { restore(SF.saves.fresh()); return; }
    const D = SF.OPTION_DEFAULTS;
    for (const p of SF.OPTION_PAGES) if (p.id === page) for (const r of p.rows) if (r.id in D) app.opts[r.id] = D[r.id];
    if (page === 'game') Object.assign(app.opts, SF.GAMEPLAY_PRESETS[D.gameplay]);
    app.opts.gameplay = SF.detectGameplayPreset(app.opts);
    if (page === 'graphics') { app.gradeQ = null; setQuality(SF.optionDefault('quality')); }
    if (page === 'sound') SF.sound.setMode(SF.optionDefault('soundSet'));
    if (page === 'controls') SF.keymap.reset();
    if (app.session && app.ship) app.ship.god = app.opts[godKey()];
    applyOptions(); saveOptions();
  }
  // the parts of a save (sf_save.js, cleaned there) into the running page and the browser; what is not in it stays
  function restore(p) {
    if (p.options) { for (const k in SF.OPTION_DEFAULTS) app.opts[k] = p.options[k]; app.gradeQ = null; app.firstVisit = false; }
    if (p.quality) setQuality(p.quality);
    if (p.sound) SF.sound.setMode(p.sound);
    if (p.keys) SF.keymap.put(p.keys);
    if (app.session && app.ship) app.ship.god = app.opts[godKey()];
    applyOptions(); saveOptions();
    if (p.ship) app.keeper.set(p.ship);
    if (p.progress) app.front.putProgress(p.progress);
    if (p.pilot) SF.pilot.put(p.pilot); else if (p.progress) { SF.pilot.adopt(p.progress.done); SF.pilot.save(); }      // (an older code: its missions count)
    if (p.battles) SF.storeBattles(p.battles);
    if (p.hints) app.hints.put(p.hints);
  }
  // graphics preset: key O, the options, ?quality=; remembered in this browser
  function setQuality(id) {
    const was = SF.gfx.quality && SF.gfx.quality.id, flying = !!(app.terrain && app.scatter && app.persp && !app.loading && !app.scripted); if (flying && was !== id) keepPicture(); const Q = SF.gfx.applyQuality(id); try { root.localStorage.setItem('idleStarF.quality', Q.id); } catch (e) { /* file:// may refuse */ }
    if (Q.id !== was && flying) switchOver.go(Q.id.toUpperCase()).catch((e) => console.error(e));
  }
  // the last picture stays over the canvas until the new one is there: another number of pixels wipes the canvas (seen at 150 % scaling: 18 s of darkness)
  let kept = null; const letGo = () => { if (kept) { kept.remove(); kept = null; } };
  function keepPicture() {
    const c = app.renderer.domElement; if (kept || app.translating || !c.width || !c.parentNode) return; render(app._alpha || 0, 0);
    kept = document.createElement('canvas'); kept.width = c.width; kept.height = c.height; kept.getContext('2d').drawImage(c, 0, 0); kept.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none'; c.after(kept);
  }
  // the shaders of the first pictures, all together (setMap and a change of quality). soon: what will be in the first picture though nothing shows it yet: houses, crystals, stones and far
  // trees, what stands on wheels or flies when the game begins
  const soon = (o) => {
    const A = app.objects, C = app.crystals, at = (g) => { for (let q = o; q; q = q.parent) if (q === g) return true; return false; }, is = (...k) => !!app.ships && app.ships.items.some((e) => e.alive && k.includes(e.kind));
    return !!(A && o.material === A.matOpaque) || !!(C && C.meshes && C.meshes.includes(o)) || /^flora (stone|far)/.test(o.name) || (at(app.crafts.group) && is('car', 'sat')) || (at(app.fighterView.group) && is('fighter')) || (!!o.material.uniforms && !!o.material.uniforms.uHinge && is('fighter', 'car', 'sat'));      // (the last: the skin of all ships, known before the first of them is built)
  };
  const shaders = () => { const W = app.world, T = app.terrain; app.patch.update(app.persp.position, T.palette === 'natural' && !W.space, W.space ? null : T.group);      // (which of the ground's meshes this quality shows)
    SF.gfx.handOver([SF.geology && SF.geology(), SF.lowland && SF.lowland(), SF.sea && SF.sea(), app.terrain, app.scatter, app.visor, app.ui, app.minimap], soon); if (!app.scripted) SF.shaders.busy(); };      // (the mark: handOver has let the card draw the noise of the clouds)
  // what else is made anew at the first picture after a change of quality is made now: handOver looks for materials that are there
  function makeNow() {
    const Q = SF.gfx.quality, G = SF.geology && SF.geology(), W = app.world, F = app.scatter.flora; if (SF.textures && SF.textures.follow) SF.textures.follow(); if (F && F.setTier) F.setTier(Q.ground);
    if (SF.sea && app.terrain.water && !W.space) SF.sea().ready(app.terrain.water); if (G && G.W && G.mat) G.mat(G.W.style, Q.ground > 1 ? 5 : 4); if (SF.lowland && G && G.W && !W.space) SF.lowland().ready(G.W.style); if (SF.gfx.air && SF.gfx.air.quality) SF.gfx.air.quality(app.renderer); shaders();
  }
  const switchOver = new SF.QualitySwitch({ make: makeNow, ready: () => { const k = SF.gfx.translated(8); return k < 1 ? k : whole() ? 1 : 0.995; }, busy: () => !!app.loading, show: (t) => { status(t); const e = $('sf-getready'); if (e) e.textContent = t; }, hold: (on) => { app.translating = on; if (!on) root.requestAnimationFrame(() => root.requestAnimationFrame(letGo)); } });      // (sf_switch.js)
  // the whole screen (the browser wants a key or a click for it). There some browsers hand Ctrl + W to the page: only then
  // is Ctrl a second brake (SF.keymap.locked)
  function fullscreen() {
    const d = document, e = d.documentElement;
    if (d.fullscreenElement) { if (d.exitFullscreen) Promise.resolve(d.exitFullscreen()).catch(() => {}); } else if (e.requestFullscreen) Promise.resolve(e.requestFullscreen()).catch(() => {});
  }
  function fullscreenKeys() {
    const on = !!document.fullscreenElement, kb = root.navigator.keyboard; SF.keymap.locked = false;
    if (on && kb && kb.lock) kb.lock(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyF', 'KeyN', 'KeyT', 'KeyR', 'KeyO', 'KeyP', 'KeyJ', 'KeyH', 'KeyG', 'KeyU', 'KeyL']).then(() => { SF.keymap.locked = !!document.fullscreenElement; }, () => {});
    else if (!on && kb && kb.unlock) kb.unlock();
    if (app.front && app.front.refresh) app.front.refresh();
  }
  // J: photo — the frame without the HUD, at least 3840 wide, saved as a PNG: in ULTRA when its shaders are there within four seconds, else in the quality of now (half a minute is no quick photo;
  // the browser goes on translating, the next one is in ULTRA; the photo mode waits for its picture as long as it takes)
  async function photo() {
    if (app.translating || app.loading) return;
    const q = SF.gfx.quality.id, r = app.renderer, w = root.innerWidth, pr = Math.max(2, 3840 / w);
    if (q !== 'ultra') keepPicture(); SF.gfx.applyQuality('ultra'); r.setPixelRatio(pr); resize(); const fine = q === 'ultra' || await switchOver.go('THE FINE PICTURE', 4000); if (!fine) { SF.gfx.applyQuality(q); r.setPixelRatio(pr); resize(); } document.body.classList.add('sf-photo'); for (let i = 0; i < 3; i++) render(1, 0);      // (until then the display stays: it says how far it is)
    app.renderer.domElement.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'StarfighterWebGL_' + app.world.name + '_' + Date.now() + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png');
    SF.gfx.applyQuality(q); resize(); document.body.classList.remove('sf-photo'); say(fine ? 'PHOTO SAVED' : 'PHOTO SAVED IN QUALITY ' + q.toUpperCase());
  }
  // invented: the HUD brackets show the decided players_ship->target while ATA / ATG / BEAM is selected. The
  // original outlines it in the draw pass only when it is drawn as a model this frame (and a static only while it
  // is the running best and its type is below 60): clouds, the fountain and far ships get brackets here that the
  // original did not draw (game.lock.outline holds the original's outline). Colours as the original: cyan ground
  // objects / cars under ATG, green ships, all green in space. A ground lock sits on the object's reference corner
  // (2 ox, 2 oy), where missiles aim; a ship lock on the ship.
  function lockTarget() {
    const g = app.game, t = app.proxy.target, sh = app.ship;
    if (!t || !(g.ataSelected || g.atgSelected)) return null;
    const space = g.destr.setId === SF.GRAPHICS_SET.SPACE;
    const scale = SF.destructionOptions.damageScale || 1;
    const wDmg = app.ctrl.weapon === SF.WEAPON.MEGA_BOMB || app.ctrl.weapon === SF.WEAPON.MINE ? 255
      : (app.ctrl.weapon === SF.WEAPON.ATG || app.ctrl.weapon === SF.WEAPON.ATA) ? 64
      : app.ctrl.weapon === SF.WEAPON.BEAM_LASER ? 7 : 4;
    if (typeof t === 'number') {
      const ox = t & 127, oy = t >> 7, cell = app.objects.cells && app.objects.cells.get(t), e = cell && cell.e;
      const z = e ? e.z : Math.max(0, app.world.height[((oy << 1) << 8) | (ox << 1)] - 17) / 8;
      const type = app.world.poly[t], rec = g.destr.rec(type), recipe = g.destr.recipe(type);
      const indestructible = !!(recipe && recipe[3]);
      const hp = app.destr.collision[t] | 0, maxHp = Math.max(hp, rec ? (rec.hits & 255) : 50);
      const setNames = (SF.SET_NAMES && SF.SET_NAMES[app.world.graphics]) || SF.EL_NAMES || {};
      const rawName = setNames[type] || ('TYPE ' + type);
      const cleanName = String(rawName).replace(/^(EL|ES|CM|TH|DS|SP)_/, '').replace(/_/g, ' ');
      const dist = Math.hypot(SF.wrapDelta(2 * ox - sh.x), SF.wrapDelta(2 * oy - sh.y), z - sh.z);
      const eff = Math.max(1, wDmg * scale);
      return {
        id: 'g' + t, name: cleanName, x: 2 * ox, y: 2 * oy, z, top: e && e.top > z ? e.top : z + 1.5, hw: 7,
        outlined: !!(g.lock && g.lock.outline), colour: space ? 'green' : 'cyan',
        dist, hp, maxHp, indestructible, hitsLeft: indestructible ? 0 : Math.ceil(hp / eff),
      };
    }
    const tx = t.x / P24, ty = t.y / P24, z = t.z / P24, car = (t.type >> 4) === 7 && g.atgSelected;
    const dist = Math.hypot(SF.wrapDelta(tx - sh.x), SF.wrapDelta(ty - sh.y), z - sh.z);
    const hp = Math.max(0, t.shields | 0), maxHp = Math.max(hp, t.perf ? (t.perf.shields << 5) : 100);
    const sName = (t.type >> 4) === 2 ? SF.bigName(t) : (t.type >> 4) === 7 ? 'VEHICLE' : (t.type >> 4) === 4 ? 'PARACHUTE' : t.kind === 'fighter' ? SF.shipName(t) : 'CRAFT';
    return {
      id: t, name: sName, x: tx, y: ty, z: z - (t.kind === 'fighter' ? 0.35 : 0.15), top: z + 0.35, hw: 3, colour: car && !space ? 'cyan' : 'green',
      // against a ship a missile takes 50, a laser 1 + twice its type, the beam's is 7 (sf_combat.js missileCollision, laserHits)
      dist, hp, maxHp, indestructible: false, hitsLeft: Math.ceil(hp / (app.ctrl.weapon === SF.WEAPON.BEAM_LASER ? 15 : 50)),
    };
  }

  // ---- gameplay options view-only probes (never mutate sim state, never touch destr.bonusRef, never draw SF.rng) ----
  const PU_OUT = { tti: 0 }, IMP_SEG = { x: 0, y: 0, z: 0, t: 0 }, IMP_OUT = { laser: null, bomb: null };
  const IMP_L = { x: 0, y: 0, z: 0, kind: 'ground' }, IMP_B = { x: 0, y: 0, z: 0, kind: 'ground' };
  function pullUpProbe() {
    const sh = app.ship, w = app.world;
    if (w.space) return SF.space ? SF.space.danger : null;      // no ground: rocks and hulls (sf_space.js)
    if (!sh || sh.dead || app.proxy.suspended || (app.game.mm && app.game.mm.dock.status !== 0)) return null;
    const vx = sh.x_vel / P24, vy = sh.y_vel / P24, vz = sh.z_vel / P24;
    const spd = Math.hypot(vx, vy, vz);
    if (spd < 0.04) return null;
    for (let f = 2; f <= 32; f += 2) {
      const px = sh.x + vx * f, py = sh.y + vy * f, pz = sh.z + vz * f;
      const gh = w.findHeight(px, py) / SF.STEPS_PER_CELL;
      if (pz <= gh + 0.12) {
        PU_OUT.tti = f / SF.TICK_HZ;
        return PU_OUT;
      }
    }
    return null;
  }
  function impactProbe() {
    const sh = app.ship, w = app.world;
    if (!sh || sh.dead || app.proxy.suspended || !w.checkSegment) return null;
    IMP_OUT.laser = null; IMP_OUT.bomb = null;
    // 1) Laser trajectory probe: ship velocity + 1 cell/frame along ship nose, up to 36 frames (probeOnly = true)
    const s = SF.sinT, c = SF.cosT, xd = (s(sh.x_rot >> 10) * c(sh.y_rot >> 10)) >> 12, yd = (c(sh.x_rot >> 10) * c(sh.y_rot >> 10)) >> 12, zd = s(sh.y_rot >> 10);
    const lvx = (sh.x_vel - (xd << 12)) | 0, lvy = (sh.y_vel - (yd << 12)) | 0, lvz = (sh.z_vel + (zd << 12)) | 0;
    let x0 = SF.toFixed24(sh.x), y0 = SF.toFixed24(sh.y), z0 = Math.round(sh.z * P24);
    for (let step = 0; step < 12; step++) {
      const x1 = (x0 + Math.imul(lvx, 3)) >>> 0, y1 = (y0 + Math.imul(lvy, 3)) >>> 0, z1 = (z0 + Math.imul(lvz, 3)) | 0;
      const hit = w.checkSegment(x0, y0, z0, x1, y1, z1, IMP_SEG, true, SF.combatOptions.seenHits ? SF.SEEN_WIDE : 0);
      if (hit !== 0) {
        IMP_L.x = IMP_SEG.x / P24; IMP_L.y = IMP_SEG.y / P24;
        IMP_L.z = hit < 0 ? (~hit) / 2097152 / 8 : Math.max(0, IMP_SEG.z / P24);
        IMP_L.kind = hit > 0 ? 'object' : 'ground';
        IMP_OUT.laser = IMP_L;
        break;
      }
      x0 = x1; y0 = y1; z0 = z1;
    }
    // 2) Mega Bomb ballistic CCIP probe when MEGA_BOMB is selected
    if (app.ctrl.weapon === SF.WEAPON.MEGA_BOMB && app.destr.setId !== SF.GRAPHICS_SET.SPACE) {
      let bx = SF.toFixed24(sh.x), by = SF.toFixed24(sh.y), bz = Math.round(sh.z * P24);
      let bvx = (sh.x_vel + (sh.x_vel >> 1)) | 0, bvy = (sh.y_vel + (sh.y_vel >> 1)) | 0, bvz = (sh.z_vel + (sh.z_vel >> 1)) | 0;
      for (let f = 0; f < 160; f++) {
        const nx = (bx + bvx) >>> 0, ny = (by + bvy) >>> 0, nz = (bz + bvz) | 0;
        bvx -= bvx >> 7; bvy -= bvy >> 7; bvz -= bvz >> 7; bvz -= 1 << 17;
        const hit = w.checkSegment(bx, by, bz, nx, ny, nz, IMP_SEG, true);
        if (hit !== 0) {
          IMP_B.x = IMP_SEG.x / P24; IMP_B.y = IMP_SEG.y / P24;
          IMP_B.z = hit < 0 ? (~hit) / 2097152 / 8 : Math.max(0, IMP_SEG.z / P24);
          IMP_B.kind = hit > 0 ? 'object' : 'ground';
          IMP_OUT.bomb = IMP_B;
          break;
        }
        bx = nx; by = ny; bz = nz;
      }
    }
    return (IMP_OUT.laser || IMP_OUT.bomb) ? IMP_OUT : null;
  }

  function updateDebug() {
    const w = app.world, info = app.renderer.info.render, sh = app.ship;
    const fx = app.mode === 'free' ? app.free : sh;
    const cx = Math.floor(fx.x), cy = Math.floor(fx.y), st = app.fx.stats();
    $('hud').textContent =
      'Starfighter WebGL ' + SF.VERSION.full + '   ' + w.name + '  [' + w.graphics + ']  mission ' + (app.game.mission.id || '-') + '\n' +
      (app.mode === 'free' ? 'FREE CAM' : 'ship') + '  x ' + fx.x.toFixed(2) + '  y ' + fx.y.toFixed(2) + '  z ' + fx.z.toFixed(2) + ' cells\n' +
      'cell (' + cx + ',' + cy + ')  H ' + w.h(cx, cy) + '  S ' + w.s(cx, cy) + '  P ' + w.p(cx >> 1, cy >> 1) +
      '   find_height ' + w.findHeight(fx.x, fx.y).toFixed(2) + ' steps\n' +
      'view ' + (app.top ? 'top' : app.mode === 'free' ? 'free' : app.cam) + '  palette ' + app.terrain.palette + '  objects ' + app.objects.count + (app.objects.visible ? '' : ' (hidden)') + '\n' +
      'bloom ' + onOff(SF.gfx.post.bloom) + '  shadows ' + onOff(SF.gfx.shadows.enabled) + '  fx ' + st.billboards + ' bb ' + st.beams + ' beams ' + st.debris + ' debris ' + st.lights + ' lights  burn ' + SF.burn.active.size + '\n' +
      app.loop.fps.toFixed(0) + ' fps   gpu ' + SF.gfx.timer.ms.toFixed(1) + ' ms   ' + SF.gfx.quality.id + ' ' + SF.gfx.post.w + 'x' + SF.gfx.post.h + '   exposure ' + SF.gfx.post.exposure.toFixed(2) + '   ' + info.calls + ' calls  ' + (info.triangles / 1000).toFixed(0) + 'k tris (all passes)   tick ' + app.loop.ticks + '\n' +
      'score ' + app.destr.score + '  destroyed ' + app.destr.destroyed + '  bits ' + app.destr.bits.length + '  ships list ' + app.ships.count + '  chain queue ' + app.destr.explosions.length + '\n' +
      'rack ' + app.bonus.pickups.join('') + '  fast ' + app.bonus.fastCrystals + '  mega ' + app.bonus.megaShip + '  pods ' + sh.pods + '  rng ' + SF.rng.s1.toString(16) + '\n' +
      'status ' + app.game.combat.status.status + ' ' + app.game.combat.status.count + '  lives ' + app.game.combat.lives +
      '  defence ' + app.game.combat.defenceTimer + '  ground ' + JSON.stringify(SF.groundState) + '  target ' +
      (app.proxy.target == null ? '-' : typeof app.proxy.target === 'number' ? 'grid ' + app.proxy.target : 'ship ' + app.proxy.target.type) +
      '  beam ' + app.game.combat.beam.onLastFrame + '\n' +
      'lasers ' + app.lasers.count + '  laser lv ' + sh.perf.weapons[0] + '  dent calls ' + w.digCalls +
      '  terrain update ' + app.terrainMs.toFixed(2) + ' ms' + (app.terrainRect ? ' [' + app.terrainRect.join(',') + ']' : '');
    if (app.mode === 'flight') app.hud.update(sh, app.ctrl);
  }

  // ---- debug / verification helpers (console) ----
  SF.debug = {
    // Renders the top view in the preview palette into a 256x256 target with pixel centres on height
    // vertices, then classifies every pixel (sea bed / floor / land) and compares with H_MAP.
    checkTopView() {
      const t = app.terrain, w = app.world, r = app.renderer, C = SF.CELL;
      const hide = [app.objects, t.water, app.shipMesh, app.topMarker, SF.gfx.sky, app.fx.debrisMesh, ...app.scatter.meshes, ...app.bigships.meshes, ...app.crafts.meshes, app.fighterView.group, app.cockpit.group, app.patch.mesh, app.patch.rings, app.debris.bitMesh, app.debris.boxMesh, app.crystals.chute,
        app.weapons.missile, app.weapons.sam, app.weapons.bomb, app.weapons.mine, app.weapons.pod].concat(app.crystals.meshes.slice(1));
      const prev = { pal: t.palette, vis: hide.map(o => o.visible), tiles: t.group.visible };
      t.setPalette('preview'); for (const o of hide) o.visible = false; t.group.visible = true;      // (LOW draws its rings instead: checkRings)
      const rt = new THREE.WebGLRenderTarget(256, 256);
      // camera x = map x (scene -X), camera y = map y (scene +Z); pixel centres on vertices
      const cam = new THREE.OrthographicCamera(-0.5 * C, 255.5 * C, 255.5 * C, -0.5 * C, 1, 4000 * C);
      cam.up.set(0, 0, 1); cam.position.set(0, 1500 * C, 0); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
      r.setRenderTarget(rt); r.render(app.scene, cam); r.setRenderTarget(null);
      const px = new Uint8Array(256 * 256 * 4);
      r.readRenderTargetPixels(rt, 0, 0, 256, 256, px);
      rt.dispose();
      t.setPalette(prev.pal); hide.forEach((o, i) => { o.visible = prev.vis[i]; }); t.group.visible = prev.tiles;
      // render targets hold linear values (only the canvas gets the sRGB output transform): convert back
      const l2s = (v) => { v /= 255; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); };
      let bad = 0; const firstBad = [];
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const i = (y * 256 + x) * 4;                     // readPixels row 0 = bottom = map y 0
        const R = l2s(px[i]), G = l2s(px[i + 1]), B = l2s(px[i + 2]);
        const got = (G > R + 20 && G > B) ? 2 : (B > 124 ? 1 : 0);   // 2 land, 1 floor (B 158), 0 sea bed (B 90)
        const h = w.h(x, y), want = h > 17 ? 2 : h === 17 ? 1 : 0;
        if (got !== want) { bad++; if (firstBad.length < 5) firstBad.push({ x, y, h, rgb: [R, G, B] }); }
      }
      return { map: w.name, mismatches: bad, total: 65536, firstBad };
    },
    // the rings of LOW and HIGH (sf_lowland.js), looked at from right above with the depth written out: every corner of the map within 380 units of the camera must stand where H_MAP has it (the sea bed: where sf_fields.js draws it)
    checkRings() {
      const P = app.patch, w = app.world, r = app.renderer, F = SF.gfx.fields, C = SF.CELL; if (SF.gfx.quality.ground > 1 || w.space) return 'only on LOW and HIGH, over land'; const n = 95, m = P.rings, all = m.material, was = all[1], vis = m.visible, c = app.persp.position, x0 = Math.round(-c.x / C), y0 = Math.round(c.z / C); app.patch.update(c, true, null);
      const mat = new THREE.ShaderMaterial({ uniforms: was.uniforms, defines: was.defines, vertexShader: was.vertexShader, fragmentShader: 'varying vec3 vWorldPos; void main() { gl_FragColor = vec4(vWorldPos.y, 0.0, 0.0, 1.0); }' }), rt = new THREE.WebGLRenderTarget(n, n, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), h = n / 2 * C, cam = new THREE.OrthographicCamera(-h, h, h, -h, 1, 4000), s = new THREE.Scene(), at = m.parent;
      cam.up.set(0, 0, 1); cam.position.set(-x0 * C, 2000, y0 * C); cam.lookAt(-x0 * C, 0, y0 * C); m.visible = true; m.material = [mat, mat]; s.add(m); r.setRenderTarget(rt); r.clear(); r.render(s, cam); const px = new Float32Array(n * n * 4); r.readRenderTargetPixels(rt, 0, 0, n, n, px); r.setRenderTarget(null); at.add(m); m.material = all; m.visible = vis; mat.dispose(); rt.dispose();
      let bad = 0, worst = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const e = Math.abs(px[(j * n + i) * 4] - F.renderY(x0 + i - 47, y0 + j - 47)); if (e > 0.02) bad++; worst = Math.max(worst, e); } return { corners: n * n, wrong: bad, worst: +worst.toFixed(3) };
    },
    // relief and ground of a world are painted once, at its start, from the pictures of the materials (sf_matgen.js). Painted again now they must be the same: off is how far the worst of them was away, on
    // average over the world, 0..1. (A slow start once painted them before the materials were whole: dark rock, snow in the meadows; no scripted scene shows that, they are made in one go)
    checkBake() {
      const L = SF.lowland(), G = SF.geology(), F = SF.gfx.fields, r = app.renderer, n = 64; if (app.world.space) return { pictures: 0, off: 0 };
      const rt = new THREE.WebGLRenderTarget(n, n, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }), u = { uT: { value: null } }, m = new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform sampler2D uT; void main() { gl_FragColor = textureLod(uT, vUv, log2(float(textureSize(uT, 0).x) / ' + n + '.0)); }' }), s = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), cam = new THREE.Camera(); q.frustumCulled = false; s.add(q);
      const look = () => [L.on && L.rt, G.rt].flatMap((x) => (x ? [].concat(x.texture) : [])).map((t) => { u.uT.value = t; r.setRenderTarget(rt); r.render(s, cam); const px = new Float32Array(n * n * 4); r.readRenderTargetPixels(rt, 0, 0, n, n, px); r.setRenderTarget(null); return px; });
      const was = look(); F.onRect(0, 0, 256, 256); F.after(); const now = look(); let off = 0; was.forEach((a, k) => { let d = 0, size = 0; for (let i = 0; i < a.length; i++) { d += Math.abs(a[i] - now[k][i]); size += Math.abs(now[k][i]); } off = Math.max(off, d / Math.max(size, 1)); }); rt.dispose(); m.dispose(); q.geometry.dispose(); return { pictures: was.length, off: +off.toFixed(4) };
    },
    seamError() { return app.terrain.seamError(); },
    // finding A: every cell dent_ground assigned has all 8 neighbours <= its height + 16, untouched cells kept
    // their height, nothing below 17. Expect bad 0.
    slopeCheck() { return app.world.slopeCheck(); },
    // free camera just before the x / y seam, heading across it
    toSeam(axis) {
      setMode('free'); setTop(false);
      const c = app.free;
      if (axis === 'y') { c.placeAt(100, 6, 6); c.yaw = 0; } else { c.placeAt(250, 100, 6); c.yaw = Math.PI / 2; }
      c.pitch = -0.2;
    },
    testFx, setMap, setMode, setTop, setPalette, setDebug,
    // phase 2: start any mission of demo/data/missions.js in mission mode (also the ones the menu does not offer yet)
    mission(id) { const m = SF.missionById(id); if (!m) return 'no mission ' + id; begin(m, m.map, {}); return m.title; },
    menu() { if (app.front) { toMenu(); app.front.show('title'); } },
    frameMs() { return lastFrame; },
    // cost of a rendered frame with the GPU drained after every frame (readPixels), and per pass: { avg, p99, max } ms.
    // passes: true also times the stages one by one (each drained, so they add up to a little more than a frame)
    bench(n, passes) {
      app.holdRes = true; SF.gfx.ladder.reset(SF.gfx.quality.id, true); app.renderer.setPixelRatio(SF.gfx.ratio(SF.gfx.quality.id)); resize();
      const gl = app.renderer.getContext(), px = new Uint8Array(4), G = SF.gfx, drain = () => { app.renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }, t = [], out = {};
      for (let i = 0; i < (n || 120) + 5; i++) { drain(); const a = performance.now(); render(1, 1000 / 60); drain(); if (i >= 5) t.push(performance.now() - a); }
      t.sort((a, b) => a - b); out.avg = +(t.reduce((a, b) => a + b, 0) / t.length).toFixed(2); out.p99 = +t[Math.floor(t.length * 0.99)].toFixed(2); out.max = +t[t.length - 1].toFixed(2);
      out.size = [G.post.w, G.post.h]; out.quality = G.quality.id; out.calls = app.renderer.info.render.calls; out.ktris = Math.round(app.renderer.info.render.triangles / 1000);
      if (passes) {
        const stages = [[G.fields, 'update', 'fields'], [G.shadows, 'render', 'shadows'], [G.reflection, 'render', 'reflection'], [app.fx, 'prepare', 'fxPrepare'], [G.post, 'render', 'sceneAndPost']], sum = {}, old = stages.map(([o, k]) => o[k]);
        const r0 = app.renderer.render.bind(app.renderer);
        stages.forEach(([o, k, name]) => { const f = o[k]; o[k] = function () { drain(); const a = performance.now(), v = f.apply(this, arguments); drain(); sum[name] = (sum[name] || 0) + performance.now() - a; return v; }; });
        app.renderer.render = function (s, c) { const main = G.scene === s && c === app.persp, rt = app.renderer.getRenderTarget(); if (!main) return r0(s, c); drain(); app.renderer.setRenderTarget(rt); const a = performance.now(); r0(s, c); drain(); sum.mainScene = (sum.mainScene || 0) + performance.now() - a; app.renderer.setRenderTarget(rt); };
        for (let i = 0; i < 40; i++) render(1, 1000 / 60);
        stages.forEach(([o, k], i) => { if (Object.prototype.hasOwnProperty.call(o, k)) delete o[k]; if (o[k] !== old[i]) o[k] = old[i]; }); delete app.renderer.render; if (!app.renderer.render) app.renderer.render = r0;
        out.passes = {}; for (const k in sum) out.passes[k] = +(sum[k] / 40).toFixed(2);
      }
      app.holdRes = false; return out;
    },
  };

  root.addEventListener('sf-ready', boot);      // the last line of index.html says it
})(window);
