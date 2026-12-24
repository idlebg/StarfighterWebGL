// sf_battle_page.js — battle mode on the page (invented flow glue; docs/dev/specs/battle_mode.md B4, B5): starting a battle, watching
// it, joining, leaving, the end. The battle itself is sf_battle.js, its picture sf_battle_view.js, the calm camera sf_calm_cam.js, the marks
// sf_battle_marks.js, the free camera sf_observer.js, its menu pages sf_menu_battle.js.
//
//   app.battle = new SF.BattlePage(app, { setMap, setMode, setTop, say, pause, tip, events });      sf_main.js makes it
//   .start(cfg, { idle, observe })     a battle from the menu, a link or the idle count; observe: OBSERVER, the free camera near the fight, marks on
//   .prepare(game)            from setMap(): the new world is there, nothing is drawn yet
//   .tick()                   the 25 Hz tick while nobody flies; .events() after every tick of a battle
//   .frame(dt)                the texts, every rendered frame
//   .key(id) .join() .watch() .leave() .stop()    .marks: the marks over the picture
// app.watching is true from prepare() until a pilot joins or the menu is back: no ship, no HUD, no lock pass, no own sounds.
// The idle battle (the menu's easter egg) takes no controls: a key, a click or a button of the pad ends it, a mouse move does not.
(function (root) {
  'use strict';
  const SF = root.SF, VIEWS = ['track', 'flyby', 'chase', 'cockpit'];
  const RULES = { endless: 'ENDLESS', last: 'LAST SIDE STANDING', time: 'TIME LIMIT' };
  const mmss = (s) => (s >= 3600 ? ((s / 3600) | 0) + ':' + String(((s / 60) | 0) % 60).padStart(2, '0') : String((s / 60) | 0)) + ':' + String((s | 0) % 60).padStart(2, '0');
  const KEYS = [['battlePrev', ''], ['battleNext', 'SHIP'], ['battleView', 'VIEW'], ['battleAuto', 'AUTOMATIC'], ['battleFree', 'FREE CAMERA'], ['battleMarks', 'MARKS'], ['battleHide', 'HIDE ALL'], ['battleJoin', 'JOIN'], ['battleMenu', 'MENU']];
  const OBS = [['obsForward', ''], ['obsLeft', ''], ['obsBack', ''], ['obsRight', 'FLY'], ['obsUp', ''], ['obsDown', 'UP, DOWN'], ['obsFast', 'FASTER'], ['=WHEEL', 'SPEED'], ['=CLICK', 'FOLLOW A SHIP'], ['battleAuto', 'AUTOMATIC'], ['battleMarks', 'MARKS'], ['battleHide', 'HIDE ALL'], ['battleJoin', 'JOIN'], ['battleMenu', 'MENU']];
  const PAD = ['battleJoin', 'battleMenu', 'battlePrev', 'battleNext', 'battleView', 'battleAuto', 'battleHide', 'battleFree', 'battleMarks'];     // their buttons: sf_keys.js
  const fleet = (f) => (f.fighters ? f.fighters + ' FIGHTER' + (f.fighters > 1 ? 'S' : '') : '') + (f.fighters && f.big ? ' + ' : '') + (f.big ? f.big + ' BIG SHIP' + (f.big > 1 ? 'S' : '') : '');

  class BattlePage {
    constructor(app, hooks) {
      this.a = app; this.h = hooks; this.hud = new SF.BattleHud(); this.marks = new SF.BattleMarks(); this.held = null; this.run = 0; this.lines = {};
      if (SF.keymap) SF.keymap.onChange(() => { this.lines = {}; });
      const f = this.dark = document.createElement('div'); f.id = 'sf-fade'; document.body.appendChild(f); this.darkNow = 0;      // the soft fade of the calm camera
      const end = () => { app.audio.unlock(); this.leave(); };
      root.addEventListener('keydown', (e) => { if (!this.idle()) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) end(); }, true);
      // (after the click itself, or it would land on the menu)
      root.addEventListener('pointerup', () => { if (this.idle()) root.setTimeout(() => { if (this.idle()) end(); }, 60); }, true);
      root.addEventListener('mousemove', () => { if (app.watching && !this.observing()) this.hud.wake(); });
    }
    get b() { return this.a.game && this.a.game.battle; }
    observing() { const o = this.a.observer; return !!(o && o.on); }
    idle() { const a = this.a, s = a.session; return !!(s && s.kind === 'battle' && s.idle && a.watching && !a.loading && !a.attract && !a.ended); }

    async start(cfg, o) {
      const a = this.a, F = a.front, run = ++this.run;
      cfg = Object.assign(SF.battleConfig(cfg), { god: !!a.opts.godBattle });      // (whatever a link says: the player's own switch)
      const name = SF.battleMap(cfg), session = { kind: 'battle', cfg, idle: !!(o && o.idle), observe: !!(o && o.observe && a.observer), joined: false };
      if (F) {
        F.show('loading', { kicker: 'BATTLE', title: cfg.preset ? 'THE ORIGINAL BATTLE' : SF.mapTitle(name), sub: cfg.preset ? 'AS THE GAME OF 1995 PLAYED IT' : fleet(cfg.friend) + '  AGAINST  ' + fleet(cfg.enemy),
          tip: cfg.mode === 'join' ? this.h.tip(null, name, (SF.allMaps().find((q) => q.name === name) || {}).graphics) : session.idle ? '' : SF.keyText('{battleJoin} puts you into the battle, {battleHide} hides every text.') });
      }
      await this.h.settled();                                                      // the world behind the menu may still be loading
      if (run !== this.run) return;
      if (a.ui && a.ui.mapOpen) a.ui.toggleMap();
      if (a.top) this.h.setTop(false);
      a.mode = 'flight'; if (!a.world) a.attract = true; a.backdrop = null; a.session = session; if (F) a.loadScreen = true;
      await this.h.setMap(name, { fresh: true, battle: cfg, progress: F ? (f, l) => F.setProgress(f, l) : null });
      a.loadScreen = false;
      if (!this.b) { a.session = null; a.watching = false; if (F) F.show('title'); return; }                // the map did not load: the message says why
      a.attract = false; a.ended = false; a.paused = false; a.input.release();
      if (F) F.hide();
      if (this.b.joined) this.placed('YOU FLY ON THE FRIENDLY SIDE'); else { this.spectate(true); this.hud.show({ idle: a.session.idle }); if (a.session.observe) this.free(true, true); }
    }
    prepare(game) {
      const a = this.a, B = game.battle;
      a.battleCam = new SF.CalmCam(a.world); if (a.observer) a.observer.on = false; this.spectate(!B.joined);
      if (B.joined) a.session.joined = true;
    }
    spectate(on) {
      const a = this.a;
      a.watching = on; this.held = null; this.clean(false);
      document.body.classList.toggle('sf-watch', on);
      this.marks.on = on && !(a.session && a.session.idle) && !!(a.opts.battleMarks || (a.session && a.session.observe)); this.marks.shown = 0;
      if (!on) { this.hud.hide(); this.marks.clear(); this.shade(0); if (a.observer) a.observer.on = false; return; }
      a.mouse.release(); this.unlock();
    }
    unlock() { if (document.pointerLockElement && document.exitPointerLock) { this.a._noPause = root.performance.now() + 400; document.exitPointerLock(); } }
    clean(on) { this.hud.hidden = on; document.body.classList.toggle('sf-clean', on); }
    // the pilot's ship is somewhere else all of a sudden: no camera flight across the map
    placed(text) {
      const a = this.a;
      a.pose.reset(); a.pose.push(a.ship); a.chase.reset(); a.mouse.align(a.ship); a._v.hasPrev = false; a.pad.mute = true;
      if (text) this.h.say(text, 90);
    }

    // ---- watching: keys (contexts 'battle' of sf_keys.js) and the pad
    key(id) {
      const a = this.a, B = this.b, D = B && B.director; if (!a.watching || !D) return;
      this.hud.wake();
      if (id === 'battleMenu') { this.h.pause(); return; }
      if (id === 'battleJoin') { this.join(); return; }
      if (id === 'battleHide') { this.clean(!this.hud.hidden); return; }
      if (id === 'battleMarks') { this.marks.on = !this.marks.on; if (this.marks.on) this.clean(false); return; }
      const O = a.observer, C = a.battleCam, step = id === 'battleNext' ? 1 : id === 'battlePrev' ? -1 : 0;
      if (id === 'battleFree') { this.free(!this.observing()); return; }
      if (step && this.observing()) { O.next(step); return; }
      if (id === 'battleView' && this.observing()) { const e = O.shot ? O.shot.e : this.marks.looked; if (!e) return; this.free(false); if (C.calm) { C.show(e, 'side'); return; } }
      this.free(false);
      if (C.calm) { if (step) C.pick(step); else if (id === 'battleView') C.turn(); else if (id === 'battleAuto') { D.auto = true; C.auto(); } return; }      // (the director goes on: C59)
      if (id === 'battleNext' || id === 'battlePrev') D.next(id === 'battleNext' ? 1 : -1);
      else if (id === 'battleView') D.setType(VIEWS[(VIEWS.indexOf(D.type) + 1) % VIEWS.length]);
      else if (id === 'battleAuto') D.auto = true;
    }
    // the observer's camera. near: beside the fight; else where the picture is
    free(on, near) {
      const O = this.a.observer; if (!O || on === O.on) return;
      this.shade(0);
      if (on) { O.start({ near }); this.hud.keysUntil = this.hud.t + 14; return; }
      O.stop(); this.unlock();
    }
    shade(k) { if (this.darkNow !== k) { this.darkNow = k; this.dark.style.opacity = k.toFixed(3); this.dark.style.display = k > 0 ? 'block' : 'none'; } }
    pads() {
      const a = this.a, nav = root.navigator, list = nav && nav.getGamepads ? nav.getGamepads() : null; let g = null;
      if (list) for (const q of list) if (q && q.connected && q.mapping === 'standard') { g = q; break; }
      if (!g) return;
      const down = g.buttons.map((q) => q.pressed), was = this.held; this.held = down;
      if (!was) return;                                // (what is held when it starts counts after it was let go)
      const hit = (i) => down[i] && !was[i];
      if (this.idle()) { if (down.some((v, i) => hit(i))) this.leave(); return; }
      for (const id of PAD) if (SF.keymap.padButtons(id).some(hit)) { this.key(id); return; }
    }

    // ---- one tick without a pilot
    tick() {
      const a = this.a, g = a.game;
      this.pads(); if (!a.watching || a.paused || a.attract || a.ended) return;
      g.tick(a.ctrl, {});
      a.world.flushDirty();
      if (a.audio.tick) a.audio.tick(a);
      a.ship.events.length = 0;                        // (the ghost of the original's battle bumps into hills unseen)
      a._mute = true; try { this.h.events(); } finally { a._mute = false; }
      this.events();
    }
    events() {
      const a = this.a, B = this.b, say = (t) => { if (!a.watching) this.h.say(t, 60); };
      for (const e of B.events) {
        const who = e.side === 'friend' ? 'FRIENDLY' : 'ENEMY';
        if (e.type === 'shipLost' && e.big) say(who + ' ' + SF.battleShipName(e.entry) + ' DESTROYED');
        else if (e.type === 'bigReturned') say('NEW ' + who + ' ' + SF.battleShipName(e.entry));
        else if (e.type === 'left' && e.shotDown) { if (a.keeper) a.keeper.stop(); this.spectate(true); this.hud.show({ idle: false }); }
      }
      B.events.length = 0;
      if (B.over && !a.ended) this.finish(B.over.reason, B.over.winner);
    }

    join() {
      const a = this.a, B = this.b; if (!B || B.joined) return;
      if (!B.canJoin) { this.h.say('SHOT DOWN SHIPS STAY AWAY IN THIS BATTLE', 80); return; }
      this.free(false); a.ctrl.x = a.ctrl.y = a.ctrl.z = a.ctrl.thrust = 0; a.ctrl.weapon = SF.WEAPON.LASER; a.ctrl.selectWeapon = false;
      const K = a.keeper, own = !!(K && K.on);         // the pilot's own ship (sf_hangar.js), as in every flight
      B.join({ god: !!a.opts.godBattle, perf: own ? K.perf() : SF.resetPerformance() }); if (own) K.start(a.game);
      a.session.joined = true; a.input.release(); this.spectate(false); this.placed('YOU FLY ON THE FRIENDLY SIDE');
    }
    watch() { const B = this.b; if (!B || !B.joined) return; if (this.a.keeper) this.a.keeper.stop(); if (!B.leave()) return; B.events.length = 0; this.spectate(true); this.hud.show({ idle: false }); if (this.a.session.observe) this.free(true); }

    // ---- the end: the menu's result page, or back where it came from
    leave() { this.finish('left', null); }
    finish(reason, winner) {
      const a = this.a, B = this.b, s = a.session || {}; if (!B) return;
      a.ended = true; a.mouse.release(); this.unlock();
      const r = { reason, winner, seconds: B.ticks / SF.TICK_HZ, left: { friend: B.count('friend'), enemy: B.count('enemy') }, losses: B.losses, kills: B.kills, joined: !!s.joined, cfg: s.cfg || B.cfg, idle: !!s.idle };
      if (r.joined && reason !== 'left' && SF.pilot) SF.pilot.battle(a, winner === 'friend', r.cfg && r.cfg.rule, r);
      a.front.battleOver(r);                           // -> hook quit -> stop()
    }
    stop() { this.a.watching = false; if (this.a.observer) this.a.observer.on = false; this.marks.on = false; this.marks.clear(); this.shade(0); this.clean(false); document.body.classList.remove('sf-watch'); this.hud.hide(); }

    rule() { const c = this.b.cfg; return c.preset && c.rule === 'time' ? 'THE ORIGINAL BATTLE' : RULES[c.rule]; }
    line() {
      const j = this.b.canJoin, o = this.observing(), k = (j ? 'j' : 'n') + (o ? 'o' : ''), L = this.lines; if (L[k]) return L[k];
      return (L[k] = (o ? OBS : KEYS).filter((q) => q[0] !== 'battleJoin' || j).map((q) => '<span' + (q[1] ? '' : ' class="sfb-with"') + '><kbd>' + SF.esc(q[0][0] === '=' ? q[0].slice(1) : SF.keymap.label(q[0])) + '</kbd>' + q[1] + '</span>').join(''));
    }
    frame(dt) {
      const a = this.a, B = this.b; if (!B) return;
      const on = a.watching && !a.attract && !a.ended && !a.paused && !a.loading; if (!on && this.hud.el.hidden) return;
      const O = a.observer, obs = this.observing(), C = a.battleCam, D = B.director; let ship = null;
      if (on) {
        this.shade(obs ? 0 : Math.round(C.dark * 100) / 100);
        if (obs) ship = O.shot && !O.shot.dead ? { e: O.shot.e, note: 'FOLLOWING' } : null; else if (C.calm) { const q = C.subject(); ship = q && { e: q.e, note: q.note + (C.hand ? '' : '  ·  AUTO') }; } else ship = D.entry && { e: D.entry, note: SF.BATTLE_VIEWS[D.type] + (D.auto === false ? '' : '  ·  AUTO') };
        const m = a.mouse, lock = !!document.pointerLockElement;
        if (!this.hud.hidden) this.marks.frame(dt, { camera: a.persp, game: a.game, objects: a.objects.list, alpha: C.alpha == null ? 1 : C.alpha, refX: a.refX, refY: a.refY, aim: obs && !lock && O.told <= 0 ? { x: (m.cx + 1) / 2 * root.innerWidth, y: (m.cy + 1) / 2 * root.innerHeight } : null, dot: obs && lock && !O.shot, follow: ship && ship.e, dark: C.dark });
      }
      if (ship && this.marks.on && this.marks.told) ship.note += '  ·  ' + this.marks.told;
      this.hud.frame(dt, B, on, { ship, told: obs && O.told > 0 && !O.shot ? 'SPEED  ' + O.speed.toFixed(O.speed < 10 ? 1 : 0) : '', time: mmss((B.ticksLeft != null ? B.ticksLeft : B.ticks) / SF.TICK_HZ), rule: this.rule(), keys: this.line() });
    }
  }
  SF.BattlePage = BattlePage;
})(window);
