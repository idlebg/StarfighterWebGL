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
    session: null,         // null (menu) | { kind: 'free' } | { kind: 'mission', id }
    attract: false,        // the menu is up over the world: an orbiting camera, no ship, no HUD
    paused: false,         // the pause menu
    ended: false,          // mission completed / failed: the debrief is up
  };

  function $(id) { return document.getElementById(id); }
  function status(text, isError) {
    const el = $('msg'); el.textContent = text || ''; el.style.display = text ? 'block' : 'none';
    el.classList.toggle('error', !!isError);
  }
  function say(text, ticks) {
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
    renderer.setPixelRatio(Math.min(2, root.devicePixelRatio || 1));
    const scene = app.scene = new THREE.Scene();
    // three's own lights only light the debug materials (object markers); the look is in SF.gfx shaders
    scene.add(new THREE.HemisphereLight(0xdcecff, 0x5a4a35, 1.1));
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
    sun.position.set(0.55, 0.75, -0.35);
    scene.add(sun);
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
    SF.gfx.noReflect = [app.scatter.meshes[2], app.scatter.meshes[1]];      // + the cockpit, below
    SF.gfx.onQuality = (Q) => { app.resScale = 1; app.renderer.setPixelRatio(Math.min(Q.dpr, root.devicePixelRatio || 1)); app.scatter.setDensity(Q.scatter); if (app.patch) app.patch.setStep(Q.patch); resize(); };
    app.audio = new SF.AudioEngine();
    app.ui = SF.UI ? new SF.UI() : null;
    app.minimap = SF.Minimap ? new SF.Minimap() : null;
    app.debris = new SF.DebrisView(scene);
    app.weapons = new SF.WeaponView(scene);
    app.bigships = new SF.BigShipView(scene);          // mission mode: the mothership and other big ships
    app.patch = new SF.TerrainPatch(scene); app.patch.setStep(SF.gfx.quality.patch);
    app.cockpit = new SF.Cockpit(scene); SF.gfx.noReflect.push(app.cockpit.group);

    app.input = new SF.Input(root);
    app.ctrl = new SF.PlayerControls();
    app.chase = new SF.SmoothCam(); app.pose = new SF.RenderPose();      // the rendered camera and ship pose (view only)
    app.mouse = new SF.MouseFlight(); app.pad = { next: false, lookX: 0, lookY: 0 };
    // W / S are thrust and brake while the mouse steers, so the joypad ramp must not see them as pitch
    app.padInput = { isDown: (c) => ((c === 'KeyW' || c === 'KeyS') && app.mouse.on ? false : app.input.isDown(c)) };
    app.hud = new SF.Hud($('flight'));
    app.loop = new SF.Loop(() => tick(), (a, ms) => render(a, ms));
    app._s = { x: 0, y: 0, z: 0, h: 0, pi: 0, r: 0 }; app._c = { x: 0, y: 0, z: 0, h: 0, pi: 0, r: 0 }; app._p = { x: 0, y: 0, z: 0 };
    app._v = { pos: new THREE.Vector3(), fwd: new THREE.Vector3(), wl: new THREE.Vector3(), wr: new THREE.Vector3(),
      pwl: new THREE.Vector3(), pwr: new THREE.Vector3(), hasPrev: false, tmp: new THREE.Vector3() };

    // the mouse: a click on the picture takes the stick (pointer lock; where the browser refuses it, the cursor's offset
    // from the centre steers), then left = fire, right = look around, wheel = next weapon; Esc lets go. Free camera: look
    const M = app.mouse, playing = () => app.mode === 'flight' && !app.top && !(app.ui && app.ui.mapOpen) && !app.loading && !app.attract && !app.paused && !app.ended;
    const lock = () => {
      const fall = () => { if (playing() && !M.on) { M.engage(app.ship, false); say('MOUSE FLIGHT (cursor)  ·  ESC RELEASES'); } };
      if (!canvas.requestPointerLock) { fall(); return; }
      let p; try { p = canvas.requestPointerLock({ unadjustedMovement: true }); } catch (e) { p = null; }
      if (p && p.catch) p.catch(() => { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(fall); });
    };
    canvas.addEventListener('mousedown', (e) => {
      if (app.mode === 'free') { if (!app.top) lock(); return; }
      if (!playing()) return;
      if (!M.on) { if (e.button === 0) lock(); return; }
      if (e.button === 0) M.left = true; else if (e.button === 2) M.right = true;
    });
    document.addEventListener('mouseup', (e) => { if (e.button === 0) M.left = false; else if (e.button === 2) M.right = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { if (M.on) { e.preventDefault(); if (Math.abs(e.deltaY) > 2) M.wheel = 1; } }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      const on = document.pointerLockElement === canvas;
      if (on && app.mode === 'flight') { M.engage(app.ship, true); if (app.ui) app.ui._dismissPrompt(); }
      else if (!on && M.locked) {
        M.release();
        // Esc ends the pointer lock without a key event: in a game that is the pause menu
        if (playing() && performance.now() > (app._noPause || 0)) pause();
      }
    });
    document.addEventListener('pointerlockerror', () => { if (playing() && !M.on) M.engage(app.ship, false); });
    document.addEventListener('mousemove', (e) => {
      M.cx = (e.clientX / root.innerWidth) * 2 - 1; M.cy = (e.clientY / root.innerHeight) * 2 - 1;
      if (app.mode === 'free') { if (document.pointerLockElement === canvas && app.free) app.free.look(e.movementX, e.movementY); } else if (M.on && (M.locked || M.right)) M.move(e.movementX, e.movementY, app.ctrl.invertPitch);
    });
    root.addEventListener('blur', () => { M.left = M.right = false; });
    const unlock = () => app.audio.unlock();
    root.addEventListener('mousedown', unlock);
    root.addEventListener('keydown', unlock);
    root.addEventListener('keydown', onKey);
    root.addEventListener('resize', resize);
    loadOptions(); applyOptions(); resize();
    setDebug(false);

    const sel = $('mapsel');
    const names = root.SF_MAP_INDEX.map(m => m.name);
    for (const n of FIRST_MAPS.concat(names.filter(n => !FIRST_MAPS.includes(n)))) {
      const o = document.createElement('option'); o.value = n;
      const info = root.SF_MAP_INDEX.find(m => m.name === n);
      o.textContent = n + (info ? '  [' + info.graphics + ']' : '');
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => { setMap(sel.value); sel.blur(); });
    const qs = new URLSearchParams(root.location.search);
    const q = qs.get('map') || (root.location.hash || '').replace(/^#/, '');
    const sceneName = qs.get('scene'); app.freeze = qs.has('freeze');
    if (qs.get('hud') === '0') document.body.classList.add('sf-photo');      // ?hud=0: the picture alone (captures for banners)
    app.gradeQ = SF.GRADES && SF.GRADES[qs.get('grade')] ? qs.get('grade') : null;                // ?grade=natural|cinematic: for captures
    if (sceneName) app.scripted = true; if (sceneName || app.gradeQ) applyOptions();
    let q0 = qs.get('quality'); if (!q0 && !sceneName) { try { q0 = root.localStorage.getItem('idleStarF.quality'); } catch (e) { q0 = null; } }
    if (q0 && SF.gfx.presets[q0] && q0 !== SF.gfx.quality.id) SF.gfx.applyQuality(q0);
    if (app.ui) { app.ui.onQuality = (id) => setQuality(id); app.ui.onOption = setOption; }
    const sc0 = sceneName && SCENES[sceneName] ? SCENES[sceneName] : null, sceneMap = sc0 ? sc0.map : null;
    app.front = SF.FrontEnd ? new SF.FrontEnd(frontHooks()) : null;
    // ?scene=, ?map= / #MAP and ?mission=T/1 start straight in the air, as before the menu existed (tests,
    // screenshots, shared links); everything else opens on the title menu over the default map
    const mid = qs.get('mission'), mdata = mid && SF.missionById ? SF.missionById(mid) : null;
    if (sc0 || names.includes(q) || mdata || !app.front) {
      const m = sc0 ? (sc0.mission ? SF.missionById(sc0.mission) : null) : mdata;
      app.session = m ? { kind: 'mission', id: m.id } : { kind: 'free' };
      setMap(sceneMap || (m ? m.map : names.includes(q) ? q : DEFAULT_MAP), { mission: m, fresh: true }).then(() => { sessionStarted(); if (sceneName) runScene(sceneName); });
    } else {
      app.attract = true; app.front.show('title');
      setMap(DEFAULT_MAP, { quiet: true, fresh: true });
    }
    app.loop.start();
  }

  // ---- the front end's hooks (sf_frontend.js): start a free flight or a mission, pause, quit. invented flow glue.
  function frontHooks() {
    return {
      startFree: () => begin(null, DEFAULT_MAP, {}),
      startMission: (id, carry) => { const m = SF.missionById(id); if (m) begin(m, m.map, { carry }); },
      resume: () => { app.paused = false; app.input.release(); },
      restart: () => { const s = app.session, m = s && s.kind === 'mission' ? SF.missionById(s.id) : null; if (m) begin(m, m.map, {}); },
      // back to the title: the world stays as the menu's backdrop
      quit: () => {
        app.paused = false; app.ended = false; app.attract = true; app.session = null; app._att = null;
        document.body.classList.remove('sf-mission');
        if (history.replaceState) history.replaceState(null, '', root.location.pathname + root.location.search);
      },
      options: () => Object.assign({ quality: SF.gfx.quality.id, muted: app.audio.muted }, app.opts),
      setOption, setQuality: (id) => setQuality(id, true), toggleMute: () => app.audio.toggleMute(),
      world: (name) => SF.loadMap(name),
    };
  }
  const TIPS = ['Gravity slows a climb and speeds a dive: trade height for speed.', 'Lasers dig the ground. Anything standing on a dug cell falls with it.',
    'Crystals fill the rack; the right order of four is a recipe. R opens the book.', 'Ground guns only fire while you are below 40 cells.',
    'The mothership\'s bay is open to the rear, between the engine pods.', 'M opens the tactical map: targets are red, the mothership cyan.'];
  // a session from the front end: the loading screen with the real stages of the map change, then the game
  async function begin(m, name, o) {
    const F = app.front;
    while (app.loading) await new Promise((r) => root.setTimeout(r, 30));       // the backdrop map is still loading
    if (app.ui && app.ui.mapOpen) app.ui.toggleMap();
    if (app.mode !== 'flight') setMode('flight');
    if (app.top) setTop(false);
    app.session = m ? { kind: 'mission', id: m.id } : { kind: 'free' };
    const info = root.SF_MAP_INDEX.find((x) => x.name === name);
    if (F) {
      F.show('loading', m ? { kicker: m.levelName.toUpperCase() + '  ·  MISSION ' + m.number, title: m.title, sub: m.planet + '  ·  ' + m.location, tip: TIPS[(Math.random() * TIPS.length) | 0] }
        : { kicker: 'FREE ROAM', title: name.replace(/_/g, ' '), sub: info ? info.graphics : '', tip: TIPS[(Math.random() * TIPS.length) | 0] });
      app.loadScreen = true;
    }
    await setMap(name, { fresh: !o.carry, mission: m || null, progress: F ? (f, l) => F.setProgress(f, l) : null });
    app.loadScreen = false; app.attract = false; app.ended = false; app.paused = false;
    if (F) F.hide();
    sessionStarted();
  }
  function sessionStarted() {
    app.input.release(); app.mouse.left = app.mouse.right = false;
    app.startScore = app.destr ? app.destr.score : 0; MC.k = 0;
    const M = app.game && app.game.mm;
    if (M && app.ui) say(M.data.title.toUpperCase(), 70);
  }
  // Esc: the pause menu (the sim and the picture stand still)
  function pause() {
    if (!app.front || app.front.isOpen || app.attract || app.ended || app.loading || app.scripted || !app.session) return;
    app.paused = true; app.mouse.release();
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    const M = app.game.mm, hud = M ? missionHud() : null;
    app.front.show('pause', { title: M ? M.data.title : app.world.name.replace(/_/g, ' '), mission: !!M, objective: hud ? hud.text + (hud.sub ? '  ·  ' + hud.sub : '') : 'FREE ROAM' });
  }
  // STATUS_MISSIONCOMPLETED / STATUS_GAMEOVER leave the game for the menus: the debrief (Menu text 096, 130-134)
  function endMission(won, why) {
    const g = app.game, M = g.mm, m = M.data, F = app.front;
    app.ended = true; app.mouse.release();
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    const res = { id: m.id, title: m.title, won, why: won ? '' : (why || (g.combat.lives < 1 ? 'NO SHIPS LEFT' : '')), score: g.destr.score,
      gained: g.destr.score - (app.startScore || 0), ticks: g.ticks, hits: g.combat.hitsTaken || 0, ground: M.enemyGroundCount, air: M.enemyAirCount, lives: g.combat.lives };
    if (!F) return;
    if (won && !app.scripted) F.record(m.id, res.score, res.ticks);      // (a scripted scene is no flight)
    res.next = won ? F.nextOf(m.id) : null;
    const n = res.next && SF.missionById(res.next); res.nextTitle = n ? n.title : '';
    F.show('debrief', res);
  }

  // o: { mission (a record of demo/data/missions.js: mission mode), fresh (a new game: nothing carries over), quiet
  //   (the menu's backdrop: no message, no address change), progress (f, label) (the loading screen: the stages
  //   yield a frame so the bar is drawn; without it the change runs in one go, as it always did) }
  async function setMap(name, o) {
    o = o || {};
    if (app.loading) return;
    app.loading = true; if (!o.quiet) status('loading ' + name + ' ...');
    // (a frame so the bar is painted; the timer is the way on when the tab is in the background and frames stand still)
    const step = o.progress ? (f, label) => { o.progress(f, label); return new Promise((r) => { root.requestAnimationFrame(() => root.setTimeout(r, 0)); root.setTimeout(r, 120); }); } : null;
    try {
      if (step) await step(0.06, 'map data');
      const world = await SF.loadMap(name);
      if (step) await step(0.2, 'simulation');
      // control_startgame: player_performance = player_resetperformance (engine 0, control 0, shields 2, laser 2,
      // ATG 10, ATA 10, ECM 3). A map change is the next mission of the same game: player_performance (the
      // normal block, also during a megaship), lives and the status block carry over (SF.Game opts.carry)
      // (o.fresh: a session started from the menu is a new game, control_startgame)
      const carry = !o.fresh && app.ship ? app.game : null;
      const perf = carry ? (app.ship.normalPerf || app.ship.perf) : SF.resetPerformance();
      const god = carry ? app.ship.god : app.opts.god;                     // on by default (Idle, 2026-12-15); F4 or the drawer
      // the simulation of this mission (sf_game.js): control_startmission's rng init + setup_tables, the player,
      // lasers, ships list, destruction, crystals, combat, then the pre-loop frame. o.mission: mission mode
      // (the mission's ships, flags and status, sf_mission.js); without it a free flight
      const game = app.game = new SF.Game(world, { perf, god, carry, mission: o.mission || null });
      document.body.classList.toggle('sf-mission', !!game.mm);
      app.lasers = game.lasers; app.ships = game.ships; app.destr = game.destr;
      app.bonus = game.bonus; app.ship = game.ship; app.proxy = game.proxy;
      // control_startmission: status.weapon = WEAPON_LASER; setup_tables: players_x / y / thrust_control = 0
      app.ctrl.x = 0; app.ctrl.y = 0; app.ctrl.thrust = 0; app.ctrl.weapon = SF.WEAPON.LASER; app.ctrl.selectWeapon = false;
      // the sim's draw camera (lock pass, comets): the player's record clip_size (0.28 cells)
      const rec0 = game.gfx && game.gfx.ships['0'];
      app.drawCam = new SF.DrawCamera(rec0 ? rec0.clip : 4710400);
      app.lastCam = null;
      const showObjects = app.objects ? app.objects.visible : true;
      const palette = app.terrain ? app.terrain.palette : 'natural';
      if (step) await step(0.34, 'terrain and materials');
      if (app.terrain) app.terrain.dispose();
      if (app.objects) app.objects.dispose();
      app.world = world;
      SF.burn.reset();
      app.fx.clear();
      app.terrain = new SF.Terrain(world, app.scene);
      app.scatter.setLook(SF.gfx.look);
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
      if (step) await step(0.6, 'objects');
      app.objects = SF.ObjectLayer ? new SF.ObjectLayer(world, app.scene) : new SF.ObjectMarkers(world, app.scene);
      app.objects.visible = showObjects;
      if (app.crystals) app.crystals.dispose();
      app.crystals = new SF.CrystalView(app.scene, SF.gfxFor(world));
      app.pose.reset(); app.pose.push(app.ship); app.chase.reset(); app.mouse.align(app.ship);
      app.free = new SF.FreeCam(world);
      app.free.placeAt(128, 132, 10);
      app._v.hasPrev = false;
      $('mapsel').value = name;
      // the address names the map of a free flight (a shared link starts there); a mission or the menu: no map name
      if (history.replaceState && !o.quiet) history.replaceState(null, '', game.mm ? root.location.pathname + root.location.search : '#' + name);
      if (step) await step(0.78, 'shaders');
      // M6 perf: compile every material now (terrain, objects, weapons, FX, debris, crystals) instead of stalling on
      // the first frames that draw them (shader compiles were the only frame spikes left, ~0.5 s once per page).
      // three r158 compile() prepares every material in the scene, hidden objects included (scene.traverse; only
      // the lights go through traverseVisible). The post-process quad is drawn from the first frame anyway.
      try { app.renderer.compile(app.scene, app.persp); } catch (e) { /* compile is only a warm-up */ }
      if (step) {                                      // the first frames behind the loading screen: textures, the fields
        await step(0.92, 'first frame'); app.loading = false; app.loadScreen = false;
        try { render(1, 0); render(1, 0); } catch (e) { console.error(e); }
        app.loadScreen = true; app.loading = true; await step(1, 'ready'); await new Promise((r) => root.setTimeout(r, 160));
      }
      status('');
      if (app.audio && !o.quiet) app.audio.playChime(false);
    } catch (e) {
      console.error(e); status(String(e.message || e), true);
    }
    app.loading = false;
  }

  // ---- scripted scenes (?scene=name): reproducible screenshots for docs/screens (tools/screens.py). invented.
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
  const SCENES = {
    // ---- look bench (polish run): fixed cameras that frame one concept image or one problem (docs/art/). `_look`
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
    // M6: the H drawer's director's-cut tab
    'm6-cut': { map: 'ACADEMY1_M_09M_09', steps: [
      [5, () => { app.ship.god = true; app._pin = () => pin(106, 150, 8, 0, -15000); app.chase.reset(); }],
      [2, () => { app.ui.toggleDrawer(); const t = document.querySelectorAll('.sf-tab'); if (t[1]) t[1].click(); }],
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
  };
  SF.debug_scenes = SCENES;
  function runScene(name) {
    const sc = SCENES[name]; if (!sc) return;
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
  function onKey(e) {
    if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) return;
    if (['F3', 'F4', 'F8', 'Tab'].includes(e.code)) e.preventDefault();
    if (e.repeat || !app.terrain || app.attract || app.paused || app.ended || app.loading) return;
    switch (e.code) {
      case 'KeyC': app.cam = app.cam === 'chase' ? 'cockpit' : 'chase'; say(app.cam.toUpperCase() + ' VIEW'); break;
      case 'KeyL': setOption('size', app.opts.size === 'small' ? 'original' : 'small'); break;
      case 'Escape': if (app.mouse.on && !app.mouse.locked) { app.mouse.release(); say('MOUSE RELEASED'); } else pause(); break;
      case 'Tab': app.ctrl.selectWeapon = true; break;   // control_selectweapon before the next frame
      case 'Backquote': setMode(app.mode === 'flight' ? 'free' : 'flight'); break;
      case 'KeyT': setTop(!app.top); break;
      case 'KeyZ': app.ctrl.thrustLock = !app.ctrl.thrustLock; say('THRUST LOCK ' + onOff(app.ctrl.thrustLock)); break;
      case 'KeyI': app.ctrl.invertPitch = !app.ctrl.invertPitch; app.opts.invert = app.ctrl.invertPitch; saveOptions(); say('PITCH ' + (app.ctrl.invertPitch ? 'INVERTED (up = climb)' : 'NORMAL (up = dive)')); break;
      case 'KeyG': SF.gfx.post.bloom = !SF.gfx.post.bloom; say('BLOOM ' + onOff(SF.gfx.post.bloom)); break;
      case 'KeyN': SF.gfx.shadows.enabled = !SF.gfx.shadows.enabled; say('SHADOWS ' + onOff(SF.gfx.shadows.enabled)); break;
      case 'KeyV': say(app.audio.toggleMute() ? 'SOUND OFF' : 'SOUND ON'); break;
      case 'KeyH': if (app.ui) app.ui.toggleDrawer(); break;
      case 'KeyM': if (app.ui) { app.ui.toggleMap(); if (app.audio) app.audio.playChime(false); } break;
      case 'KeyP': app.objects.visible = !app.objects.visible; say('OBJECTS ' + onOff(app.objects.visible)); break;
      case 'KeyX': testFx(); break;
      case 'KeyO': { const l = ['low', 'high', 'ultra']; setQuality(l[(l.indexOf(SF.gfx.quality.id) + 1) % 3]); break; }
      case 'KeyJ': photo(); break;
      case 'KeyK': if (app.minimap) say('MINIMAP ' + onOff(app.minimap.toggle())); break;
      // invented debug: 1..8 feed a crystal into the rack (bonus_addpickup) on the next tick
      case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5': case 'Digit6': case 'Digit7': case 'Digit8':
        app.debugFeed.push(+e.code.slice(5)); break;
      case 'F3': setDebug(!app.debug); break;
      case 'F4': setOption('god', !app.ship.god); break;
      case 'F8': setPalette(app.terrain.palette === 'natural' ? 'preview' : 'natural'); break;
      case 'BracketLeft': if (!app.game.mm) cycleMap(-1); break;      // (a mission keeps its map)
      case 'BracketRight': if (!app.game.mm) cycleMap(1); break;
    }
  }
  function setPalette(p) {
    app.terrain.setPalette(p);
    const pv = p === 'preview';
    app.terrain.water.visible = !pv;
    SF.gfx.usePost = !pv;                       // the preview legend is unlit flat colour: no tone mapping
    SF.gfx.sky.visible = !pv;
  }
  function setDebug(v) {
    app.debug = v;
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
    say(m === 'free' ? 'FREE CAMERA (ship paused)' : 'FLIGHT');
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
    SF.gfx.resize(Math.floor(w * pr), Math.floor(h * pr));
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
    if (app.attract || app.paused || app.ended) return;      // a menu is up: the sim stands still
    SF.burn.tick();
    if (app.mode === 'free' || (app.ui && app.ui.mapOpen)) {
      if (app.mode === 'free') app.free.tick(app.input);
      return;
    }
    app.ctrl.update(app.padInput); SF.pollGamepad(app.ctrl, app.pad); app.mouse.update(app.ctrl, app.input, app.ship);
    // the original frame (sf_game.js): update_frame + collision_update + status_updatestatus
    while (app.debugFeed.length) app.game.feed.push(app.debugFeed.shift());    // invented debug keys 1..8
    app.game.tick(app.ctrl, {
      camera: app.lastCam,                             // comets: the draw camera of the last frame (camera_x/y/z_position)
      pin: app._pin || null,                           // scripted scene: hold the ship (invented debug)
    });
    app.pose.push(app.ship);                           // the rendered pose: a spline through the last ticks (sf_camera.js)
    // the draw pass's lock + can_see (Draw_Land.c, sf_lockon.js) from the original's draw camera: tracking on the
    // wreck while crashed / game over, the cockpit, else CAMERA_NORMAL with the record's clip_size and ground clamp.
    // The first pass of a game is a chase view (invented stand-in for the original's STATUS_ZOOMIN camera, so
    // can_see is set from draw 1); the top view uses the chase camera (invented)
    // Mission mode: in a docking bay or docked the view is the bay's (Draw_Frame.c docked_camera).
    const st = app.game.combat.status.status, MM = app.game.mm, bay = MM && MM.dock.status !== 0 && MM.dock.ship ? MM.dock.ship : null;
    const mode = (st === 'crashed' || st === 'gameoverwait') ? 'tracking' : bay ? 'docked'
      : (app.cam === 'cockpit' && !app.top && app.game.ticks > 1) ? 'cockpit' : 'chase';
    const v = app.drawCam.tick(app.ship, mode, app.destr.setId === SF.GRAPHICS_SET.SPACE, bay);
    app.game.lockPass(v);
    app.lastCam = { x: v.x / P24, y: v.y / P24, z: v.z / P24 };
    app.world.flushDirty();                            // terrain + minimap, once per tick
    if (app.minimap) app.minimap.tick();
    laserEvents();
    destrEvents();
    bonusEvents();
    for (const ev of app.ship.events) {
      if (ev.type === 'thud') app.audio.playScrape();
      else if (ev.type === 'dent') {
        // invented FX: sparks where the ship hit the hill (the dent itself is check_shippy_collision's dent_ground)
        const g = app.world.findHeight(app.ship.x, app.ship.y) / SF.STEPS_PER_CELL;
        app.fx.spawnImpactSparks(SF.sx(app.ship.x), SF.sy(g), SF.sz(app.ship.y), 1.0, 0.62, 0.25, 6 + (ev.damage >> 3), ev.damage > 16, 0.22);
        app.chase.shake(0.25 + ev.damage / 120); if (ev.damage > 0) { say('HILL IMPACT  -' + ev.damage + ' SHIELDS', 30); app.audio.playExplosion(0, Math.min(1, 0.25 + ev.damage / 64)); }
      } else if (ev.type === 'smoke') {
        app.fx.spawnSmoke(SF.sx(ev.x), SF.sy(ev.z), SF.sz(ev.y), ev.kind, 0.35);
      } else if (ev.type === 'fire') fireFx(ev);
      else if (ev.type === 'downgrade') say(ev.text, 64);           // bonus_downgrade_ship message (MESSAGE_BIG)
    }
    app.ship.events.length = 0;
    arsenalEvents();
    combatEvents();
    missionEvents();
    app.hud.tick();
  }

  // ---- mission mode events (sf_mission.js) -> messages, FX, audio. The original shows up to three lines at once
  // (big, top, bottom); here the messages of one frame share the toast.
  function missionEvents() {
    const M = app.game.mm; if (!M) return;
    const texts = [];
    for (const e of M.events) {
      switch (e.type) {
        case 'message': if (texts.indexOf(e.text) < 0) texts.push(e.text); if (e.kind === 'done' || e.kind === 'award') app.audio.playChime(true); break;
        case 'bigFire': {                              // make_sound(LASER_SOUND) at the big ship's guns
          for (const s of e.shots) { const p = sceneOf(s.x, s.y, s.z, Q); app.fx.spawnMuzzleFlash(p.x, p.y, p.z, 0, 0, 0, 1.0, 0.35, 0.25, 2.2); }
          if (distTo(e.ship) < 48) app.audio.playLaser(2);
          break;
        }
        case 'bigBump': app.chase.shake(0.5); app.audio.playScrape(); if (e.damage > 0) texts.push('COLLISION  -' + e.damage + ' SHIELDS'); break;
        case 'dock':
          if (e.state === 'enter') { app.audio.playChime(false); if (!M.flagWaitingToDock) texts.push('DOCKING'); }
          else if (e.state === 'exit') { texts.push('LAUNCH'); app.audio.playLaser(3); }
          break;
        case 'bigShipDestroyed': {
          const p = sceneOf(e.x, e.y, e.z, Q);
          app.fx.spawnExplosion(p.x, p.y, p.z, 3.2, true); app.fx.spawnShockwave(p.x, p.y, p.z, 1.6);
          app.fx.spawnFlashLight(p.x, p.y, p.z, 90, 1.0, 0.6, 0.25, 1.6, 0.6);
          app.audio.playExplosion(distTo(e) * 2, 1.8); app.chase.shake(Math.max(0.2, 1 - distTo(e) / 60));
          break;
        }
      }
    }
    M.events.length = 0;
    if (texts.length) say(texts.join('  ·  '), 90);
  }

  // ---- M5 weapon events (sf_weapons.js Arsenal) -> FX, audio (cosmetic: Math.random)
  function arsenalEvents() {
    const evs = app.game.arsenal.events;
    for (const e of evs) {
      switch (e.type) {
        case 'launch': {
          const p = sceneOf(e.e.x, e.e.y, e.e.z, Q);
          app.fx.spawnMuzzleFlash(p.x, p.y, p.z, 0, 0, 0, 1.0, 0.7, 0.4, 1.4);
          if (e.e.type === SF.WEAPON_TYPE.SAM_TO_AIR) app.audio.playExplosion(distTo(e.e) * 4, 0.25);
          break;
        }
        case 'trail': break;                             // drawn by the weapon view (exhaust + trail)
        case 'impact': {
          const p = sceneOf(e.e.x, e.e.y, Math.max(0, e.e.z), Q), big = e.e.type === SF.WEAPON_TYPE.MEGA_BOMB || e.e.type === SF.WEAPON_TYPE.MINE;
          app.fx.spawnExplosion(p.x, p.y + 1, p.z, big ? 1.3 : 0.5, true);
          app.fx.spawnImpactSparks(p.x, p.y, p.z, 1.2, 0.6, 0.2, big ? 24 : 12, true, big ? 1.0 : 0.6);
          app.audio.playExplosion(distTo(e.e) * 4, big ? 1.3 : 0.7);
          break;
        }
        case 'podFire': {
          if (!e.laser) break;
          const p = sceneOf(e.laser.x, e.laser.y, e.laser.z, Q);
          app.fx.spawnMuzzleFlash(p.x, p.y, p.z, 0, 0, 0, 0.6, 1.0, 0.7, 0.8);
          break;
        }
        case 'podThrust': if (Math.random() < 0.3) { const p = sceneOf(e.pod.x, e.pod.y, e.pod.z, Q); app.fx.spawnSmoke(p.x, p.y, p.z, 'damage', 0.25); } break;
        case 'flare': {
          const p = sceneOf(e.x, e.y, e.z, Q);
          app.fx.spawnImpactSparks(p.x + (Math.random() - 0.5) * 6, p.y + (Math.random() - 0.5) * 6, p.z + (Math.random() - 0.5) * 6, 1.4, 1.1, 0.5, 2, false, 0.8);
          break;
        }
        case 'podAdded': say('WING POD READY', 30); break;
      }
    }
    evs.length = 0;
  }
  // ---- M5 combat events (sf_combat.js) -> messages, FX, audio
  function combatEvents() {
    const evs = app.game.combat.events, W = SF.WEAPON, names = ['LASER', 'ATG', 'ATA', 'MEGA BOMB', 'BEAM LASER', 'MULTI MISSILE', 'MINE', 'ECM'];
    for (const e of evs) {
      switch (e.type) {
        case 'gunFire': {                              // make_sound(LASER_SOUND) at the gun
          if (!e.laser) break;
          const p = sceneOf(e.laser.x, e.laser.y, e.laser.z, Q);
          app.fx.spawnMuzzleFlash(p.x, p.y, p.z, 0, 0, 0, 1.0, 0.3, 0.25, 0.9);
          if (Math.random() < 0.35) app.audio.playLaser(1);
          break;
        }
        case 'samWarning': say('WARNING ! INCOMING S.A.M.', 24); break;
        case 'launchWarning': say('ENEMY FIGHTER LAUNCHED', 24); break;
        case 'defencesActive': say('DEFENCES ACTIVE !', 32); break;
        case 'laserHit': {
          const p = sceneOf(e.x, e.y, e.z, Q);
          app.fx.spawnImpactSparks(p.x, p.y, p.z, e.player ? 1.4 : 1.1, e.player ? 0.3 : 0.7, 0.2, e.player ? 10 : 6, e.player, 0.5);
          if (e.player) { app.chase.shake(0.22); app.audio.playScrape(); if (app.ui && app.ui.hit) app.ui.hit(); }
          break;
        }
        case 'missileHit': {
          const p = sceneOf(e.o.x, e.o.y, e.o.z, Q);
          app.fx.spawnExplosion(p.x, p.y, p.z, e.o.isPlayer ? 0.16 : 0.4, true);
          app.audio.playExplosion(e.o.isPlayer ? 0 : distTo(e.o) * 4, 0.9);
          if (e.o.isPlayer) { app.chase.shake(0.7); say('MISSILE HIT', 24); if (app.ui && app.ui.hit) app.ui.hit(); }
          break;
        }
        case 'missileMiss': if (e.m.owner === app.proxy) say('MISSILE MISSED', 20); break;
        case 'survived': say('SHIELDS CRITICAL', 40); break;
        case 'weaponDie': {
          const p = sceneOf(e.e.x, e.e.y, Math.max(0, e.e.z), Q);
          app.fx.spawnExplosion(p.x, p.y, p.z, e.mega ? 2.0 : 0.34, true);
          if (e.mega) { app.fx.spawnShockwave(p.x, p.y, p.z, 1.0); app.chase.shake(Math.max(0, 1 - distTo(e.e) / 40)); }
          app.audio.playExplosion(distTo(e.e) * 4, e.mega ? 1.6 : 0.5);
          break;
        }
        // invented messages: the original shows nothing for the player's death or a new ship, only the lives blink
        case 'playerDestroyed': {
          const p = sceneOf(e.x, e.y, e.z, Q);
          app.fx.spawnExplosion(p.x, p.y, p.z, 0.5, true); app.fx.setFire('wreck', null);
          app.fx.spawnFlashLight(p.x, p.y + 2, p.z, 40, 1.0, 0.55, 0.2, 1.0, 0.35);
          app.audio.playExplosion(0, 1.6);
          app.chase.shake(1);
          say(e.lives > 0 ? 'SHIP DESTROYED  ·  LIVES ' + e.lives : 'SHIP DESTROYED', 50);
          break;
        }
        case 'wreckBurst': if (Math.random() < 0.5) { const p = sceneOf(e.x, e.y, e.z, Q); app.fx.spawnExplosion(p.x, p.y, p.z, 0.2, false); } break;
        case 'respawn': if (app.ui.blinkLives) app.ui.blinkLives(); say('NEW SHIP  ·  LIVES ' + e.lives, 50); if (app.audio) app.audio.playChime(true); break;
        case 'gameOver': say('YOU HAVE FAILED YOUR MISSION  ·  GAME OVER', 64); break;
        case 'zoomDone': if (app.ui.blinkLives) app.ui.blinkLives(); break;      // status.display_lives = 32
        case 'missionCompleted': endMission(true); break;
        case 'missionFailed': endMission(false, e.why); break;
        case 'newGame': app.ctrl.weapon = SF.WEAPON.LASER; say('NEW GAME (invented restart)', 64); break;
        case 'extraLife': if (app.ui.blinkLives) app.ui.blinkLives(); say('EXTRA LIFE', 32); break;
        case 'weaponSelected': say('>' + names[e.weapon], 32); break;
        case 'click': if (e.weapon === W.ECM) say('NO ECMS', 24); break;
        case 'beamStart': app.audio.playLaser(3); break;
        case 'thud': app.audio.playScrape(); break;
      }
    }
    evs.length = 0;
  }
  function distTo(e) {
    return Math.hypot(SF.wrapDelta(e.x / P24 - app.ship.x), SF.wrapDelta(e.y / P24 - app.ship.y));
  }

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
          break;
        }
        case 'rack': if (app.ui && app.ui.rackPop) app.ui.rackPop(e); break;
        case 'parachuteAward': say('PARACHUTE: ' + e.name.toUpperCase(), 70); break;
        case 'parachuteDrop': app.audio.playChime(false); break;
        case 'fountain': say('CRYSTAL FOUNTAIN', 60); break;
        case 'megaEnd': say('MEGASHIP OVER', 60); break;
      }
    }
    evs.length = 0;
  }

  // ---- M3 destruction events -> renderer, FX, audio (cosmetic: Math.random) ----
  function destrEvents() {
    const d = app.destr, evs = d.events, C = SF.CELL;
    for (const e of evs) {
      switch (e.type) {
        case 'replace': {
          app.objects.setCell(e.ox, e.oy, e.id);
          const g = (e.oy << 7) | e.ox, c = app.objects.cells.get(g); app.fx.setFire('d' + g, null);   // wrecks burn for a while, then smoulder
          if (c && c.g.wreck) app.fx.setFire('r' + g, { x: c.e.sx, y: c.e.z * C + 1, z: c.e.sz, size: 3.4 + Math.random() * 2.2, fire: 1, smoke: 1, ttl: 45 + Math.random() * 35 }); else app.fx.setFire('r' + g, null);
          break;
        }
        case 'explode': {
          const p = sceneOf(e.x, e.y, e.z, Q), k = 0.30 + e.size * 0.085;
          app.fx.spawnExplosion(p.x, p.y + 2, p.z, k, true);
          if (e.mush) for (let i = 0; i < 5; i++) app.fx.spawnSmoke(p.x + (Math.random() - 0.5) * 4, p.y + 4 + i * 3, p.z + (Math.random() - 0.5) * 4, 'damage', 1.4 + k);
          const dist = Math.hypot(SF.wrapDelta(e.x / P24 - app.ship.x), SF.wrapDelta(e.y / P24 - app.ship.y));
          app.audio.playExplosion(dist * 4, 0.5 + e.size * 0.12); if (dist < 14) app.chase.shake((1 - dist / 14) * (0.14 + e.size * 0.03));
          break;
        }
        case 'smoke': if (Math.random() < 0.35) { const p = sceneOf(e.x, e.y, e.z, Q); app.fx.spawnSmoke(p.x, p.y, p.z, Math.random() < 0.5 ? 'explosion' : 'damage', e.big ? 1.2 : 0.8); } break;
        case 'bitSmoke': if (Math.random() < 0.25) { const p = sceneOf(e.x, e.y, e.z, Q); app.fx.spawnSmoke(p.x, p.y, p.z, 'damage', 0.5); } break;
        case 'bitGround': { const p = sceneOf(e.x, e.y, Math.max(0, e.z), Q); app.fx.spawnImpactSparks(p.x, p.y, p.z, 1.1, 0.5, 0.15, 3 + (e.size >> 2), false, 0.3); break; }
        case 'knock': { const p = sceneOf(e.x, e.y, e.z, Q); app.fx.spawnImpactSparks(p.x, p.y, p.z, 1.2, 0.7, 0.3, 6, true, 0.5); break; }
        case 'sectionSmoke': if (Math.random() < 0.5) { const s = e.sec, p = sceneOf(s.x, s.y, s.z, Q); app.fx.spawnSmoke(p.x, p.y, p.z, e.kind & 1 ? 'damage' : 'explosion', 1.0); } break;
        case 'sectionDie': { const p = sceneOf(e.x, e.y, e.z, Q); app.fx.spawnExplosion(p.x, p.y, p.z, 0.75, true); app.audio.playExplosion(30, 0.8); break; }
        // the final build's tracker is silent (its printfs are commented out): a message only with the switch on
        case 'jackpot': if (e.step && SF.destructionOptions.jackpot) say('HIDDEN BONUS ' + e.step + ' / 4', 40); break;
        case 'undermined': say('FOUNDATION COLLAPSED', 30); break;   // director's cut (Antigravity's wording)
      }
    }
    evs.length = 0;
    app.objects.scanDamage(d, app.fx);
  }

  // ---- M2 laser look (all cosmetic: SF.fx, SF.audio, Math.random) ----
  const P24 = 16777216, Q = { x: 0, y: 0, z: 0 };
  // fixed-point map position -> scene, unwrapped next to the render origin
  function sceneOf(xp, yp, zp, out) {
    out.x = SF.sx(SF.unwrapNear(xp / P24, app.refX || 128));
    out.y = SF.sy(zp / P24);
    out.z = SF.sz(SF.unwrapNear(yp / P24, app.refY || 128));
    return out;
  }
  function fireFx(ev) {
    if (!ev.shots) {                                   // M5: missiles, bombs, mines, ECM (their FX come from the arsenal)
      if (ev.weapon === SF.WEAPON.ECM) { say('ECM FIRED  ·  ' + ev.left + ' REMAINING', 32); app.audio.playExplosion(0, 0.4); }
      else if (ev.weapon === SF.WEAPON.ATG || ev.weapon === SF.WEAPON.ATA || ev.weapon === SF.WEAPON.MULTI_MISSILE) app.audio.playLaser(2);
      return;
    }
    const lv = app.ship.perf.weapons[0];
    for (const sh of ev.shots) {
      const L = sh.laser, p = sceneOf(L.x, L.y, L.z, Q);
      app.fx.spawnMuzzleFlash(p.x, p.y, p.z, 0, 0, 0, 1.0, 0.5, 0.9, 1.1 + 0.12 * sh.power);
    }
    app.audio.playLaser(lv <= 2 ? 1 : lv <= 4 ? 2 : 3);
  }
  // dent_ground's burn anim (armburn_addexplosion) -> burn map heat on the dug cell. invented amounts: the
  // original draws a burn sprite at (x_pos >> 24, y_pos >> 24) (one cell off for recursive calls); we heat the
  // cell that was actually dug, by the steps dug; floor pads (nothing dug) only scorch.
  function onBurn(cx, cy, steps, bx, by, frame, sea) {
    if (sea) return;
    const c = SF.burn.cell(cx, cy);
    if (steps > 0) SF.burn.addHeat(c, steps); else SF.burn.addScorch(c, 0.12);
  }
  function laserEvents() {
    const evs = app.lasers.events;
    for (const e of evs) {
      if (e.type !== 'ground') continue;
      const p = sceneOf(e.x, e.y, Math.max(e.z, 0), Q);
      const gh = app.world.findHeight(e.x / P24, e.y / P24);
      p.y = SF.sy(gh / SF.STEPS_PER_CELL);
      const sea = app.world.h(((e.x + 0x800000) >>> 0) >>> 24, ((e.y + 0x800000) >>> 0) >>> 24) < 17;
      if (sea) { app.fx.spawnWaterSplash(p.x, 0, p.z, 0.35); continue; }
      app.fx.spawnImpactSparks(p.x, p.y, p.z, 1.15, 0.5, 0.16, 5 + e.power, e.power >= 4, 0.35 + 0.05 * e.power);
      if (Math.random() < 0.35) app.fx.spawnSmoke(p.x, p.y + 0.5, p.z, 'damage', 0.6);
      if (Math.random() < 0.25) app.fx.spawnFlashLight(p.x, p.y + 2, p.z, 26, 1.0, 0.45, 0.12, 1.4, 0.12);
    }
    if (evs.length) {
      const near = evs.find(e => e.type === 'ground');
      if (near && Math.random() < 0.5) {
        const d = Math.hypot(SF.wrapDelta(near.x / P24 - app.ship.x), SF.wrapDelta(near.y / P24 - app.ship.y));
        app.audio.playExplosion(d * 4, 0.18);
      }
    }
    evs.length = 0;
  }
  // live laser segments (tail x_pos .. head x_pos2), interpolated between ticks; drawn as one-frame beams. The beam
  // laser's 32 segments become one ribbon through their joints, so the corkscrew stays (T-029)
  const LP = { x: 0, y: 0, z: 0 }, LH = { x: 0, y: 0, z: 0 };
  // invented colours by laser power (type) 1..8 (linear): red, magenta, magenta, emerald, cyan, gold, white-gold, beam
  const LASER_C = [[1, 0.08, 0.06], [1.0, 0.07, 0.06], [1.0, 0.06, 0.62], [1.0, 0.06, 0.62], [0.06, 1.0, 0.22], [0.08, 0.62, 1.0], [1.0, 0.45, 0.05], [1.0, 0.62, 0.22], [0.4, 0.5, 1.0]];
  function drawLasers(alpha) {
    const fx = app.fx; let beam = false;
    for (const L of app.lasers.items) {
      if (L.beam) { beam = true; continue; }
      const a = L.born ? 0 : alpha;
      const dx = ((L.x - L.px) | 0) * a, dy = ((L.y - L.py) | 0) * a, dz = (L.z - L.pz) * a;
      sceneOf((L.px + dx) >>> 0, (L.py + dy) >>> 0, L.pz + dz, LP);
      // head = tail + (head - tail), the segment never changes length
      LH.x = LP.x + SF.sx(((L.x2 - L.x) | 0) / P24); LH.y = LP.y + SF.sy(((L.z2 - L.z) | 0) / P24); LH.z = LP.z + SF.sz(((L.y2 - L.y) | 0) / P24);
      const t = Math.min(7, L.type), c = LASER_C[t];
      fx.spawnBeam(LP.x, LP.y, LP.z, LH.x, LH.y, LH.z, 0.72 + 0.07 * t, c[0], c[1], c[2], 1e-4, 1.0);
      fx.glow(LH.x, LH.y, LH.z, 24 + 2 * t, c[0] + 0.05, c[1] + 0.05, c[2] + 0.05, 0.9);
    }
    fx.ribbon = null;
    if (beam) {
      const segs = app.game.combat.beam.segs, R = fx.ribbon = [];
      for (const s of segs) R.push(Object.assign({}, sceneOf((s.px + ((s.x - s.px) | 0) * alpha) >>> 0, (s.py + ((s.y - s.py) | 0) * alpha) >>> 0, s.pz + (s.z - s.pz) * alpha, LP)));
      const e = segs[segs.length - 1]; R.push(Object.assign({}, sceneOf(e.x2, e.y2, e.z2, LP)));
      for (const i of [4, 12, 22]) fx.glow(R[i].x, R[i].y, R[i].z, 46, 0.4, 0.5, 1.0, 1.6);
      if (Math.random() < 0.7) { const q = R[(Math.random() * R.length) | 0]; fx.sparks(q.x, q.y, q.z, 1, 9, 0.2, [2, 3, 8], 0.5); }
    }
  }
  // fresh lava: wisps of smoke and embers over a few random hot cells
  function lavaFx(dt) {
    const B = SF.burn, n = B.active.size; if (!n || Math.random() > Math.min(1, n / 60) * dt * 40) return;
    let k = (Math.random() * n) | 0; for (const c of B.active) { if (k-- > 0) continue;
      const h = B.heat[c]; if (h < 0.10) return; const x = c & 255, y = c >> 8, p = sceneOf(x * P24, y * P24, 0, Q); p.y = (app.world.h(x, y) - SF.FLOOR);
      if (Math.hypot(p.x - app.fx.cx, p.z - app.fx.cz) > 420) return;
      app.fx.add(p.x + (Math.random() - 0.5) * 8, p.y + 0.5, p.z + (Math.random() - 0.5) * 8, { v: [1, 5 + 3 * h, 0.5], s0: 3, s1: 15, life: 2.6, c: [0.06, 0.052, 0.05], a: 0.30 + 0.25 * h, drag: 0.4, heat: 0.35 * h, cool: 0.25 });
      if (Math.random() < h) app.fx.sparks(p.x, p.y + 0.5, p.z, 2, 13, 0.22, [7, 1.5, 0.1], 1.3, 2.0);
      return; }
  }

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

  // air and water around the ship (all cosmetic): blast waves and exhaust heat bend the picture, the wake on the water,
  // spray and dust when flying low, streaks of mist at speed
  const wakePts = []; let wakeT = 0, streakT = 0;
  function airFx(dt, s) {
    const C = SF.CELL, fx = app.fx, p = app._v.pos, sh = app.ship, P = SF.gfx.post, alive = app.mode === 'flight' && !app.proxy.suspended, sp = Math.abs(sh.speed) / 4096;
    P.waves.length = 0; for (const w of fx.waves) { const t = w.t / w.life; P.waves.push({ x: p.x + fx.near(w.x - p.x), y: w.y, z: p.z + fx.near(w.z - p.z), r: w.size * (1 - (1 - t) * (1 - t)), k: w.k * (1 - t) * (1 - t) }); }
    const thr = Math.max(0, sh.thrust_control) / 1024; if (alive && !app._inside && thr > 0.05) { const q = app._v.tmp.copy(app._v.fwd).multiplyScalar(-2.1 * (app.shipMesh.userData.size || 1)).add(p); P.waves.push({ x: q.x, y: q.y, z: q.z, r: 1.1, k: -0.0016 * thr }); }
    // wake
    const u = app.terrain.water.material.uniforms, i = ((Math.round(p.z / C) & 255) << 8) | (Math.round(-p.x / C) & 255), sea = SF.gfx.fields.kinds[i] === SF.CELLKIND.SEA, h = p.y - SF.WATER_Y, low = alive && sea ? Math.min(1, Math.max(0, 1.7 - h / 5.3) * Math.min(1, sp * 12)) : 0; wakeT += dt;
    for (const w of wakePts) w.t += dt; while (wakePts.length && wakePts[0].t > 2.1) wakePts.shift();
    if (wakeT > 0.075) { wakeT = 0; if (low > 0.02 || (wakePts.length && wakePts[wakePts.length - 1].k > 0)) { wakePts.push({ x: p.x, z: p.z, t: 0, k: low > 0.02 ? low : 0 }); if (wakePts.length > 27) wakePts.shift(); } }
    const W = u.uWake.value; let n = 0; for (const w of wakePts) { W[n * 4] = p.x + fx.near(w.x - p.x); W[n * 4 + 1] = p.z + fx.near(w.z - p.z); W[n * 4 + 2] = w.t; W[n * 4 + 3] = w.k; n++; } if (low > 0.02 && n < 28) { W[n * 4] = p.x; W[n * 4 + 1] = p.z; W[n * 4 + 2] = 0; W[n * 4 + 3] = low; n++; } u.uWakeN.value = n;
    if (low > 0.25 && Math.random() < dt * 60 * low) { const a = Math.random() < 0.5 ? -1 : 1, f = app._v.fwd; fx.add(p.x - f.x * 1.5 + f.z * a * 0.5, SF.WATER_Y + 0.1, p.z - f.z * 1.5 - f.x * a * 0.5, { v: [f.z * a * (2 + Math.random() * 3) - f.x * 2, 3 + Math.random() * 5 * low, -f.x * a * (2 + Math.random() * 3) - f.z * 2], s0: 0.5, s1: 3.4, life: 0.8, c: [0.55, 0.60, 0.66], a: 0.45 * low, type: 5, grav: 9, drag: 1.2 }); }
    if (alive && !sea && sp > 0.08) { const g = app.world.meshHeight(-p.x / C, p.z / C), q = 1 - (p.y - g) / 5; if (q > 0.1 && Math.random() < dt * 45 * q) fx.add(p.x - app._v.fwd.x * 2 + (Math.random() - 0.5) * 2, g + 0.3, p.z - app._v.fwd.z * 2 + (Math.random() - 0.5) * 2, { v: [(Math.random() - 0.5) * 3, 1.5, (Math.random() - 0.5) * 3], s0: 0.8, s1: 5.5, life: 1.3, c: [0.26, 0.20, 0.15], a: 0.30 * q, drag: 1.5 }); }
    // streaks
    streakT += dt * Math.max(0, sp - 0.16) * 260; const f = app._v.fwd; for (let k = 0; streakT > 1 && k < 6; k++) { streakT -= 1; const a = Math.random() * 6.283, r = 3.5 + Math.random() * 13, d = 26 + Math.random() * 40, v = sp * 25 * C; fx.add(p.x + f.x * d + Math.cos(a) * r * Math.abs(f.z) + Math.cos(a) * r * 0.2, p.y + f.y * d + Math.sin(a) * r * 0.7, p.z + f.z * d + Math.cos(a) * r * -f.x, { v: [-f.x * v * 0.4, -f.y * v * 0.4, -f.z * v * 0.4], s0: 0.045, life: 0.4, c: [0.50, 0.46, 0.58], a: Math.min(0.5, sp), type: 1 }); } if (streakT > 1) streakT = 0;
  }
  // keeps the GPU under 13 ms by lowering the render resolution in steps, and raises it again when there is room
  let resT = 0; app.resScale = 1;
  function autoResolution(dt) {
    const t = SF.gfx.timer; resT += dt; if (!t.ms || resT < 2.5 || app.sceneRunning || app.freeze) return;
    let k = app.resScale; if (t.ms > 13 && k > 0.5) k = Math.max(0.5, k * 0.85); else if (t.ms < 7 && k < 1) k = Math.min(1, k / 0.85); if (Math.abs(k - app.resScale) < 0.01) return;
    resT = 0; t.ms = 0; app.resScale = k; app.renderer.setPixelRatio(Math.min(SF.gfx.quality.dpr, root.devicePixelRatio || 1) * k); resize();
  }

  let hudT = 0, lastFrame = 0;
  function render(alpha, frameMs) {
    if (!app.terrain || !app.ship) return;
    if (app.loading && app.loadScreen) return;         // the loading screen covers a half-built map
    const dt = app.paused || app.ended ? 0 : Math.min(0.1, frameMs / 1000);      // paused: a still picture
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
      } else {
        const P = app.pose.sample(alpha), M = app.mouse, o = app._co || (app._co = { ground: (x, z) => app.world.meshHeight(-x / C, z / C) }); M.frame(dt);
        refX = P.x; refY = P.y; v.pos.set(SF.sx(P.x), SF.sy(P.z), SF.sz(P.y));
        o.cockpit = app.cam === 'cockpit'; o.thrust = Math.max(0, app.ship.thrust_control) / 1024; o.speed = Math.abs(app.ship.speed) / 4096; o.lookX = M.lookX + app.pad.lookX; o.lookY = M.lookY + app.pad.lookY; o.time = app.time;
        app.chase.update(camera, P, v.pos, dt, o);
        missionCamera(camera, alpha, dt, v.pos, P, refX, refY);
      }
      // T-030: while the player is dead the rendered camera backs away from the wreck and rises (the sim's own camera,
      // CAMERA_TRACKING, is SF.DrawCamera and stays as it is)
      if (app.proxy.suspended) {
        const t = app._deadT = (app._deadT || 0) + dt, k = 1 - Math.exp(-t * 0.9), p = camera.position, X = v.pos.x, Y = v.pos.y, Z = v.pos.z;
        const dx = p.x - X, dz = p.z - Z, l = Math.hypot(dx, dz) || 1, a = 0.35 * t, ca = Math.cos(a * 0.35), sa = Math.sin(a * 0.35), nx = (dx * ca - dz * sa) / l, nz = (dx * sa + dz * ca) / l, R = l + 17 * k;
        p.x = X + nx * R; p.z = Z + nz * R; p.y = Math.max(p.y + 7 * k, app.world.meshHeight(-p.x / C, p.z / C) + 1.5); camera.lookAt(X, Y + 1.5 * k, Z);
      } else app._deadT = 0;
      const L = app.attract ? attractLook(dt) : app._look;      // look bench: a fixed rendered camera; the menu's orbit
      if (L && app.mode === 'flight') {
        refX = L.x; refY = L.y;
        camera.position.set(SF.sx(L.x), SF.sy(L.z), SF.sz(L.y));
        camera.rotation.set(L.p * Math.PI / 180, -L.h * Math.PI / 180, 0);
      }
    }
    app.refX = refX; app.refY = refY;
    const sm = app.shipMesh;
    if (app.mode === 'free' || app.top) app.pose.sample(alpha);
    sm.position.set(SF.sx(SF.unwrapNear(app.pose.x, refX)), SF.sy(app.pose.z), SF.sz(SF.unwrapNear(app.pose.y, refY))); sm.quaternion.copy(app.pose.q);
    // the player's ship is drawn while it is in the ships list (suspended = dead; with the megaship-death quirk a
    // suspended ship can even fly on, invisible, until STATUS_CRASHED brings it back)
    sm.visible = !app.proxy.suspended && !app.attract;
    const inside = app.mode === 'flight' && app.cam === 'cockpit' && !app.top && !app.attract && MC.k < 0.5 && app.game.combat.status.status !== 'zoomin';
    if (app._inside !== inside) { app._inside = inside; sm.traverse((q) => { if (inside) { q.layers.disable(0); q.layers.disable(1); } else { q.layers.enable(0); q.layers.enable(1); } q.layers.enable(2); }); SF.gfx.shadows.close = inside; app.chase.reset(); document.body.classList.toggle('sf-cockpit', inside); }   // the hull stays in the water's mirror
    sm.updateMatrixWorld(true);
    v.pos.setFromMatrixPosition(sm.matrixWorld);
    v.fwd.set(0, 0, -1).transformDirection(sm.matrixWorld);
    app.topMarker.visible = app.top;
    if (app.top) { app.topMarker.position.set(SF.sx(s.x), 40 * C, SF.sz(s.y)); app.topMarker.rotation.set(0, -SF.rotToRad(s.h), 0); }

    app.cockpit.visible = inside && !app.proxy.suspended; if (app.cockpit.group.visible) app.cockpit.place(v.pos, app.pose.q);
    const mapOpen = app.ui && app.ui.mapOpen;
    if (!mapOpen) {
      if (app.mode === 'flight' && !app.proxy.suspended && !app.attract) contrails(s);
      else v.hasPrev = false;
      app.fx.update(dt, (x, z) => app.world.meshHeight(-x / C, z / C) / SF.STEPS_PER_CELL * C);
      if (app.objects.cloudsDirty) { app.objects.cloudsDirty = false; app.fx.setClouds(app.objects.list.filter((e) => e.id === 60).map((e) => ({ x: e.sx, y: e.z * C + 95, z: e.sz }))); }
      app.objects.update(app.time, camera.position);
      drawLasers(alpha); lavaFx(dt);
      if (sm.visible && !inside && dt > 0) sm.userData.plumes(app.fx, Math.max(0, app.ship.thrust_control) / 1024, app.time);
    }
    const vfx = mapOpen ? null : app.fx;
    app.debris.update(app.destr, alpha, app.refX, app.refY);
    const DF = app.debris.fires; for (let i = 0; vfx && i < DF.length; i += 4) if (Math.random() < dt * 22) app.fx.add(DF[i] + (Math.random() - 0.5) * DF[i + 3] * 0.6, DF[i + 1], DF[i + 2] + (Math.random() - 0.5) * DF[i + 3] * 0.6, { v: [0, 3, 0], s0: DF[i + 3] * 0.30 + 0.6, s1: DF[i + 3] * 0.8 + 2, life: 1.0, c: [0.05, 0.044, 0.042], a: 0.8, grav: -3, drag: 1, heat: 1, cool: 0.5 });
    app.crystals.update(app.ships, alpha, app.refX, app.refY, app.time, vfx);
    app.weapons.update(app.ships, alpha, app.refX, app.refY, app.time, vfx);
    app.bigships.update(app.ships, alpha, app.refX, app.refY, app.time, dt > 0 ? vfx : null);
    camera.updateMatrixWorld();
    if (!app.top) { const d = SF.gfx.U.uSun1Dir.value, c = camera.position; let clear = true; for (let t = 12; t < 900 && clear; t *= 1.22) if (app.world.meshHeight(-(c.x + d.x * t) / C, (c.z + d.z * t) / C) > c.y + d.y * t) clear = false; SF.gfx.sunClear = clear; adapt(c, dt); }
    app.patch.update(camera.position, !app.top && app.terrain.palette === 'natural'); if (!mapOpen && !app.top) airFx(dt, s); autoResolution(dt); SF.gfx.post.dt = dt || 1 / 60;
    app.scatter.update(camera.position, !app.top && app.terrain.palette === 'natural');
    app.fx.prepare(camera.position.x, camera.position.y, camera.position.z);
    const fo = app.mode === 'free' || app.proxy.suspended || inside ? camera.position : v.pos;
    SF.gfx.update(camera, fo.x, fo.y, fo.z, app.time);
    app.audio.updateEngine(Math.max(0, app.ship.thrust_control) / 1024, app.ship.thrust_control > 870, !!mapOpen || app.mode !== 'flight' || !!app.ship.dead || app.attract || app.paused || app.ended);

    const d = uiData(camera, dt);
    if (app.cockpit.group.visible) app.cockpit.draw(dt, d, s, app.minimap && app.minimap.img);
    if (mapOpen) app.ui.renderMap(app.renderer, d);
    else SF.gfx.render(app.renderer, app.scene, camera);
    if (app.ui) app.ui.frame(dt, d);
    if (app.minimap) { const m = app._mm || (app._mm = {}); m.x = s.x; m.y = s.y; m.x_rot = s.h; app.minimap.frame(m, d.hidden || !!mapOpen); }
    hudT += frameMs;
    if (hudT > 100) { hudT = 0; if (app.debug) updateDebug(); }
    lastFrame = frameMs;
  }

  // wingtip condensation ribbons. from antigravity/src/ship.js (bank/boost intensity, width, life), driven by our
  // roll and thrust_control.
  function contrails(s) {
    const v = app._v, sm = app.shipMesh, hp = SF.shipModels.HARDPOINTS, k = sm.userData.scale;
    sm.localToWorld(v.wl.set(hp.LEFT_WINGTIP[0] * k, hp.LEFT_WINGTIP[1] * k, hp.LEFT_WINGTIP[2] * k));
    sm.localToWorld(v.wr.set(hp.RIGHT_WINGTIP[0] * k, hp.RIGHT_WINGTIP[1] * k, hp.RIGHT_WINGTIP[2] * k));
    const roll = Math.abs(SF.rotToRad(SF.rotDelta(Math.round(s.r) & SF.ROT_LIMIT)));
    const bank = SF.ag.clamp((Math.min(roll, Math.PI - roll) - 0.18) * 1.45, 0, 1);
    const boost = app.ship.thrust_control > 870;
    const alpha = Math.min(0.58, bank * 0.46 + (boost ? 0.34 : 0.05));
    if (v.hasPrev && alpha > 0.07 && v.wl.distanceTo(v.pwl) < 6 * SF.CELL) {
      const width = (boost ? 0.42 : 0.28 + bank * 0.18) * 0.55, life = boost ? 0.36 : 0.26;
      app.fx.spawnBeam(v.pwl.x, v.pwl.y, v.pwl.z, v.wl.x, v.wl.y, v.wl.z, width, 0.85, 0.80, 0.95, life * 2, alpha * 1.4, 1);
      app.fx.spawnBeam(v.pwr.x, v.pwr.y, v.pwr.z, v.wr.x, v.wr.y, v.wr.z, width, 0.85, 0.80, 0.95, life * 2, alpha * 1.4, 1);
    }
    v.pwl.copy(v.wl); v.pwr.copy(v.wr); v.hasPrev = true;
  }

  function uiData(camera, dt) {
    const sh = app.ship;
    return {
      hidden: app.top || app.mode !== 'flight' || app.terrain.palette !== 'natural' || app.attract,
      mission: app.game.mm ? missionHud() : null,     // mission mode: the objective line, the marks, the mothership
      camera, ship: sh, shipPos: app._v.pos, shipForward: app._v.fwd, laserLevel: sh.perf.weapons[0],
      refX: app.refX, refY: app.refY, objects: (app.objects && app.objects.list) || [], world: app.world,
      terrain: app.terrain, burnTex: SF.burn.tex, fps: app.loop.fps, mapName: app.world.name, god: sh.god,
      quality: SF.gfx.quality.id, threats: threats(), opts: app.opts, cockpit: !!app._inside, aim: app.mouse.on && !sh.dead ? aimPoint() : null,
      thrustLock: app.ctrl.thrustLock, invertPitch: app.ctrl.invertPitch, bloom: SF.gfx.post.bloom,
      shadows: SF.gfx.shadows.enabled, muted: app.audio.muted, dt, score: app.destr ? app.destr.score : 0,
      rack: app.bonus ? app.bonus.pickups : null, pickupCount: app.bonus ? app.bonus.pickupCount : 0,
      fastCrystals: app.bonus ? app.bonus.fastCrystals : 0, megaShip: app.bonus ? app.bonus.megaShip : 0,
      weapon: app.ctrl.weapon, pods: sh.pods,
      // M5: lives, the dead state, missiles going for the player, the beam, the real lock (sf_lockon.js)
      ground: app.game.groundList,               // mission.groundlist, destroyed entries GROUND_NULL (tactical map)
      lives: app.game.combat.lives, dead: !!app.proxy.suspended || sh.shields <= 0, status: app.game.combat.status.status,
      incoming: app.game.combat.incoming || 0, beam: app.game.combat.beamOn(), lock: lockTarget(),
    };
  }
  // ---- mission mode, what the HUD and the tactical map show (view only): the objective in words, the marks
  // (targets, the mothership), the mothership's route. Reads SF.Mission.objective(), changes nothing.
  const MH = { text: '', sub: '', marks: [], mother: null, path: null, scannerBust: false, timer: 0 };
  function missionHud() {
    const M = app.game.mm, o = M.objective(), ms = M.mother(), sh = app.ship, out = MH;
    out.marks.length = 0; out.mother = null; out.path = null; out.sub = ''; out.scannerBust = o.scannerBust; out.timer = o.timer;
    const st = o.status;
    if (ms) {
      const mx = ms.x / P24, my = ms.y / P24, mz = ms.z / P24, d = Math.hypot(SF.wrapDelta(mx - sh.x), SF.wrapDelta(my - sh.y), mz - sh.z);
      out.mother = { x: mx, y: my, z: mz, h: ms.xr, dist: d, friend: ms.sdb.side === 1 };
      out.path = ms.sdb.command && ms.sdb.mode === 1 ? ms.sdb.command : null;
      out.marks.push({ x: mx, y: my, z: mz + 0.3, kind: 'mother', label: ms.sdb.side === 1 ? 'MOTHERSHIP' : 'MOTHERSHIP (HOSTILE)', dist: d, hot: o.waitingToDock && !o.docked });
    }
    if (!o.scannerBust) for (const g of app.game.groundList) {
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
    else if (o.ships > 0) { out.text = 'DESTROY THE MISSION SHIPS'; out.sub = o.ships + ' LEFT'; }
    else if (o.defend > 0) out.text = 'DEFEND THE CONVOY';
    else if (o.waitingToDock) { out.text = 'DOCK WITH THE MOTHERSHIP'; out.sub = out.mother ? (out.mother.friend ? out.mother.dist.toFixed(0) + ' CELLS  ·  ENTER THE BAY FROM BEHIND' : 'SHE IS HOSTILE') : 'MOTHERSHIP LOST'; }
    else out.text = '';
    return out;
  }
  // ---- mission mode, the rendered camera (view only). STATUS_ZOOMIN (SF_Status.c ~141: camera[0].y_rot =
  // -(count << 10), zoom = 1100 + (count << 6)): the view starts 16 times as far, straight above, and swoops in behind
  // the ship in 33 frames. In a docking bay or docked (Draw_Frame.c ~269): the bay's camera, 7/8 cell ahead of and
  // 5/16 above the mother ship's centre, looking back at the fighter (eased in and out: invented).
  const MC = { k: 0, ship: null, f: new THREE.Vector3(), p: new THREE.Vector3(), q: new THREE.Quaternion(), m: new THREE.Matrix4(), o: { pos: new THREE.Vector3(), q: new THREE.Quaternion() }, up: new THREE.Vector3(0, 1, 0) };
  function missionCamera(cam, alpha, dt, pos, pose, refX, refY) {
    const g = app.game, M = g.mm, C = SF.CELL;
    if (!M || app._look) { MC.k = 0; return; }
    const S = g.combat.status;
    if (S.status === 'zoomin') {
      const c = Math.max(0, Math.min(256, S.count + 8 * (1 - alpha))), a = c / 256 * Math.PI / 2 * 0.985;
      const D = app.chase.BASE * app.chase.size * (1100 + c * 64) / 1100, f = MC.f.set(0, 0, -1).applyQuaternion(pose.q);
      f.y = 0; if (f.lengthSq() < 1e-6) f.set(0, 0, -1); f.normalize();
      cam.position.copy(pos).addScaledVector(f, -D * Math.cos(a)); cam.position.y += D * (Math.sin(a) + 0.25 * Math.cos(a));
      const gy = app.world.meshHeight(-cam.position.x / C, cam.position.z / C) + 1; if (cam.position.y < gy) cam.position.y = gy;
      cam.up.set(0, 1, 0); cam.lookAt(pos.x, pos.y + D * 0.25 * Math.cos(a) * 0.5, pos.z);
      MC.k = 0; return;
    }
    const d = M.dock, want = d.status !== 0 && d.ship && d.ship.alive ? 1 : 0;
    if (want) MC.ship = d.ship;
    if (dt > 0) MC.k += (want - MC.k) * (1 - Math.exp(-dt / 0.2));
    if (MC.k < 0.003 || !MC.ship || !MC.ship.alive) { MC.k = want ? MC.k : 0; if (!want) return; }
    const o = app.bigships.pose(MC.ship, alpha, refX, refY, MC.o), s = MC.k * MC.k * (3 - 2 * MC.k);
    MC.p.set(0, 0.3125 * C, -0.875 * C).applyQuaternion(o.q).add(o.pos);
    cam.position.lerp(MC.p, s);
    MC.m.lookAt(cam.position, pos, MC.up); MC.q.setFromRotationMatrix(MC.m);
    cam.quaternion.slerp(MC.q, s);
  }
  // ---- the menu's backdrop (invented): a slow orbit over the busiest part of the map
  function attractLook(dt) {
    let A = app._att;
    if (!A || A.world !== app.world) {
      const n = new Uint16Array(64), P = app.world.poly; let best = 0;
      for (let g = 0; g < 16384; g++) if (P[g] > 0 && P[g] < 60) { const k = ((g >> 11) << 3) | ((g & 127) >> 4); if (++n[k] > n[best]) best = k; }
      const cx = ((best & 7) * 16 + 8) * 2, cy = ((best >> 3) * 16 + 8) * 2;
      A = app._att = { world: app.world, cx, cy, a: 0.6, L: { x: 0, y: 0, z: 0, h: 0, p: 0 } };
    }
    A.a += dt * 0.045;
    const R = 23, L = A.L, x = A.cx + Math.sin(A.a) * R, y = A.cy + Math.cos(A.a) * R;
    let top = 0; for (let k = 0; k < 6; k++) top = Math.max(top, app.world.findHeight(A.cx + Math.sin(A.a) * R * k / 5, A.cy + Math.cos(A.a) * R * k / 5));
    L.x = SF.wrap(x); L.y = SF.wrap(y); L.z = Math.max(7.5, top / 8 + 4.5);
    // look at the centre: heading h (degrees, 0 = towards -y), pitch down
    L.h = Math.atan2(-(A.cx - x), -(A.cy - y)) * 180 / Math.PI; L.p = -Math.atan2(L.z - 1.5, R) * 180 / Math.PI;
    return L;
  }
  const AIM = { x: 0, y: 0, z: 0 };
  function aimPoint() { const a = SF.aimVector(app.mouse.h, app.mouse.p, AIM), p = app._v.pos; a.x = p.x + a.x * 320; a.y = p.y + a.y * 320; a.z = p.z + a.z * 320; return a; }
  // weapons homing on the player (view only): the HUD's direction cues
  const THREATS = [];
  function threats() {
    THREATS.length = 0;
    for (const e of app.ships.items) if (e.alive && e.kind === 'weapon' && e.target === app.proxy && THREATS.length < 6) THREATS.push({ x: e.x / P24, y: e.y / P24 });
    return THREATS;
  }
  // ---- options: ship size (key L: the original's 0.28 cells or the small 0.18 variant; view only, the simulation always
  // uses the original's record), mouse sensitivity, pitch, god mode. Remembered in this browser
  const SMALL = 0.18 / SF.SHIP_LENGTH;
  app.opts = { size: 'original', sens: 1, invert: false, god: true, armour: 'weak', grade: 'classic' };      // grade: SF.GRADES (sf_post.js)
  const ARMOUR = { original: 1, weak: 3, veryweak: 6 };      // damage multiplier on objects (SF.destructionOptions.damageScale)
  function loadOptions() { try { const o = JSON.parse(root.localStorage.getItem('idleStarF.options') || '{}'); for (const k in app.opts) if (typeof o[k] === typeof app.opts[k]) app.opts[k] = o[k]; } catch (e) { /* file:// may refuse */ } }
  function saveOptions() { try { root.localStorage.setItem('idleStarF.options', JSON.stringify(app.opts)); } catch (e) { /* ignore */ } }
  function applyOptions() {
    const k = app.opts.size === 'small' ? SMALL : 1; app.shipMesh.scale.setScalar(k); app.shipMesh.userData.size = k; app.chase.size = k; app.weapons.podScale = k;
    app.mouse.sens = app.opts.sens; app.ctrl.invertPitch = app.opts.invert;
    SF.destructionOptions.damageScale = app.scripted ? 1 : ARMOUR[app.opts.armour] || 1;      // scripted scenes (?scene=) keep the original's hit counts
    SF.gfx.post.setGrade(app.scripted && !app.gradeQ ? 'classic' : app.gradeQ || app.opts.grade);                 // and the classic grade, unless ?grade= asks
  }
  function setOption(name, value) {
    if (name === 'sens') value = Math.round(SF.clamp(app.opts.sens + value, 0.3, 3) * 10) / 10;
    app.opts[name] = value; if (name === 'god' && app.ship) app.ship.god = value; if (name === 'grade') app.gradeQ = null; applyOptions(); saveOptions();
    say({ size: 'SHIP SIZE: ' + (value === 'small' ? 'SMALL' : 'ORIGINAL'), sens: 'MOUSE SENSITIVITY ' + value, invert: 'PITCH ' + (value ? 'INVERTED' : 'NORMAL'), god: 'GOD MODE ' + onOff(value), armour: 'ARMOUR OF OBJECTS: ' + ({ original: 'ORIGINAL', weak: 'WEAK (1/3)', veryweak: 'VERY WEAK (1/6)' })[value], grade: 'COLOUR GRADE: ' + String(value).toUpperCase() }[name]);
  }
  // graphics preset: key O, the drawer's buttons, ?quality=; remembered in this browser
  function setQuality(id, quiet) {
    const Q = SF.gfx.applyQuality(id); try { root.localStorage.setItem('idleStarF.quality', Q.id); } catch (e) { /* file:// may refuse */ }
    if (!quiet) say('GRAPHICS ' + Q.id.toUpperCase());
  }
  // J: photo — the frame without the HUD, Ultra quality, at least 3840 wide, saved as a PNG
  function photo() {
    const q = SF.gfx.quality.id, r = app.renderer, w = root.innerWidth, pr = Math.max(2, 3840 / w); document.body.classList.add('sf-photo');
    SF.gfx.applyQuality('ultra'); r.setPixelRatio(pr); resize(); for (let i = 0; i < 3; i++) render(1, 0);
    app.renderer.domElement.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'idleStarF_' + app.world.name + '_' + Date.now() + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png');
    SF.gfx.applyQuality(q); resize(); document.body.classList.remove('sf-photo'); say('PHOTO SAVED');
  }
  // invented: the HUD brackets show the decided players_ship->target while ATA / ATG / BEAM is selected. The
  // original outlines it in the draw pass only when it is drawn as a model this frame (and a static only while it
  // is the running best and its type is below 60): clouds, the fountain and far ships get brackets here that the
  // original did not draw (game.lock.outline holds the original's outline). Colours as the original: cyan ground
  // objects / cars under ATG, green ships, all green in space. A ground lock sits on the object's reference corner
  // (2 ox, 2 oy), where missiles aim; a ship lock on the ship.
  function lockTarget() {
    const g = app.game, t = app.proxy.target;
    if (!t || !(g.ataSelected || g.atgSelected)) return null;
    const space = g.destr.setId === SF.GRAPHICS_SET.SPACE;
    if (typeof t === 'number') {
      const ox = t & 127, oy = t >> 7, cell = app.objects.cells && app.objects.cells.get(t), e = cell && cell.e;
      const z = e ? e.z : Math.max(0, app.world.height[((oy << 1) << 8) | (ox << 1)] - 17) / 8;
      return { id: 'g' + t, x: 2 * ox, y: 2 * oy, z, top: e && e.top > z ? e.top : z + 1.5, hw: 7, outlined: !!(g.lock && g.lock.outline), colour: space ? 'green' : 'cyan' };
    }
    const z = t.z / P24, car = (t.type >> 4) === 7 && g.atgSelected;
    return { id: t, x: t.x / P24, y: t.y / P24, z: z - 0.15, top: z + 0.35, hw: 3, colour: car && !space ? 'cyan' : 'green' };
  }

  function updateDebug() {
    const w = app.world, info = app.renderer.info.render, sh = app.ship;
    const fx = app.mode === 'free' ? app.free : sh;
    const cx = Math.floor(fx.x), cy = Math.floor(fx.y), st = app.fx.stats();
    $('hud').textContent =
      'idleStarF   ' + w.name + '  [' + w.graphics + ']  mission ' + (app.game.mission.id || '-') + '\n' +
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
      const hide = [app.objects, t.water, app.shipMesh, app.topMarker, SF.gfx.sky, app.fx.debrisMesh, ...app.scatter.meshes, ...app.bigships.meshes, app.cockpit.group, app.patch.mesh, app.debris.bitMesh, app.debris.boxMesh, app.crystals.chute,
        app.weapons.missile, app.weapons.sam, app.weapons.bomb, app.weapons.mine, app.weapons.pod].concat(app.crystals.meshes.slice(1));
      const prev = { pal: t.palette, vis: hide.map(o => o.visible) };
      t.setPalette('preview'); for (const o of hide) o.visible = false;
      const rt = new THREE.WebGLRenderTarget(256, 256);
      // camera x = map x (scene -X), camera y = map y (scene +Z); pixel centres on vertices
      const cam = new THREE.OrthographicCamera(-0.5 * C, 255.5 * C, 255.5 * C, -0.5 * C, 1, 4000 * C);
      cam.up.set(0, 0, 1); cam.position.set(0, 1500 * C, 0); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
      r.setRenderTarget(rt); r.render(app.scene, cam); r.setRenderTarget(null);
      const px = new Uint8Array(256 * 256 * 4);
      r.readRenderTargetPixels(rt, 0, 0, 256, 256, px);
      rt.dispose();
      t.setPalette(prev.pal); hide.forEach((o, i) => { o.visible = prev.vis[i]; });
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
    menu() { if (app.front) { frontHooks().quit(); app.front.show('title'); } },
    frameMs() { return lastFrame; },
    // cost of a rendered frame with the GPU drained after every frame (readPixels), and per pass: { avg, p99, max } ms.
    // passes: true also times the stages one by one (each drained, so they add up to a little more than a frame)
    bench(n, passes) {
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
      return out;
    },
  };

  root.addEventListener('DOMContentLoaded', boot);
})(window);
