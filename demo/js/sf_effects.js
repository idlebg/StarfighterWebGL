// sf_effects.js — what the events of the simulation look like: the player's ship, the lasers, destruction, weapons, combat, the fighters,
// the missions; the lasers in flight, the air round the ship, the wake, fresh lava. sf_main.js calls these functions (tick: the events,
// render: drawLasers, lavaFx, airFx, contrails, burning). All of it is look: Math.random, never SF.rng, nothing writes the simulation (C23).
// Moved out of sf_main.js in the run "everything finer, then space"; sounds, messages and the shake of the camera went with the events.
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216;
  // app: SF.app; o: { say(text, ticks), endMission(won, why) } of sf_main.js
  SF.Effects = function (app, o) {
    const say = o.say, endMission = o.endMission, Q = { x: 0, y: 0, z: 0 };
    // the ships whose last hit was the player's (the simulation clears who_hit_me before it looks at who is dead)
    const MINE = new WeakSet(), SHOTS = SF.Shots(app, sceneOf), WRECKS = SF.Wrecks(app, sceneOf), RUSH = SF.Rush(app, sceneOf), up = (z) => (app.world.space ? z : Math.max(0, z)); let frame = 0;      // up: nothing lies below the floor, except in space. SHOTS: the look of the lasers (sf_shots.js), WRECKS: what dies slowly (sf_wrecks.js), RUSH: speed, ground, water, lava (sf_rush.js)

    // ---- the events of the player's own ship (sf_player.js, sf_ships.js)
    function shipEvents() {
      for (const ev of app.ship.events) {
        if (ev.type === 'thud') app.audio.playScrape();
        else if (ev.type === 'dent') {
          // invented FX: sparks where the ship hit the hill (the dent itself is check_shippy_collision's dent_ground)
          const g = app.world.findHeight(app.ship.x, app.ship.y) / SF.STEPS_PER_CELL;
          app.fx.spawnImpactSparks(SF.sx(app.ship.x), SF.sy(g), SF.sz(app.ship.y), 1.0, 0.62, 0.25, 6 + (ev.impact >> 3), ev.impact > 16, 0.22);
          app.chase.shake(0.25 + ev.impact / 120); if (ev.damage > 0) say('HILL IMPACT  -' + ev.damage + ' SHIELDS', 30); if (ev.impact > 0) app.audio.playExplosion(0, Math.min(1, 0.25 + ev.impact / 64));
        } else if (ev.type === 'smoke') {
          app.fx.spawnSmoke(SF.sx(ev.x), SF.sy(ev.z), SF.sz(ev.y), ev.kind, 0.35);
        } else if (ev.type === 'fire') fireFx(ev);
        else if (ev.type === 'downgrade') say(ev.text, 64);           // bonus_downgrade_ship message (MESSAGE_BIG)
      }
      app.ship.events.length = 0;
    }

    // ---- the enemy fighters' events (sf_fighters.js) -> FX, messages, the classic synth's sounds (the studio set has its
    // own ears, sf_audio_director.js). Cosmetic: Math.random
    function fighterEvents() {
      const F = app.game.fighters; if (!F) return;
      const P = app.proxy, UO = SF.uiOptions || {};
      for (const e of F.events) {
        const s = e.ship;
        switch (e.type) {
          case 'launch': case 'takeoff': {               // the burners light: heat and dust over the deck
            const p = sceneOf(s.x, s.y, s.z, Q);
            for (let i = 0; i < (e.type === 'launch' ? 4 : 9); i++) app.fx.add(p.x + (Math.random() - 0.5) * 4, p.y, p.z + (Math.random() - 0.5) * 4, { v: [(Math.random() - 0.5) * 9, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 9], s0: 1.4, s1: 7, life: 0.9 + Math.random() * 0.6, c: [0.30, 0.27, 0.25], a: 0.32, drag: 1.4, grav: -1 });
            if (e.type === 'takeoff' && distTo(s) < 40) app.audio.playLaser(3);
            break;
          }
          case 'fire': {
            if (e.shots) for (const sh of e.shots) {
              if (sh.laser) SHOTS.other(sh.laser, 0.8);
            }
            if (UO.firingMarkers && app.ui && app.ui.markFiring && s.target === P) app.ui.markFiring('f' + s.id, s.x / P24, s.y / P24, s.z / P24, e.shots ? 'FIGHTER' : 'MISSILE', s);
            if (e.shots ? Math.random() < 0.5 && distTo(s) < 40 : true) app.audio.playLaser(e.shots ? 1 : 2);
            break;
          }
          case 'smoke': WRECKS.smoking(s); if (e.kind === 'explosion' && Math.random() < 0.4) { const p = sceneOf(e.x, e.y, e.z, Q); app.fx.spawnSmoke(p.x, p.y, p.z, e.kind, 0.45); } break;
          case 'ram': case 'bounce': {                   // it hit a building or a hill
            const p = sceneOf(e.x, e.y, e.z, Q); app.fx.spawnImpactSparks(p.x, p.y, p.z, 1.1, 0.6, 0.25, 7, e.impact > 24, 0.4);
            if (distTo(s) < 30) app.audio.playScrape();
            break;
          }
          case 'patrol': say('ENEMY PATROL COMING', 75); break;       // (free roam in space, SF.Fighters.patrol)
          case 'death': {
            const p = sceneOf(e.x, e.y, e.z, Q), d = distTo(e);
            app.fx.spawnFighterEnd(p.x, p.y, p.z, wayOf(s));
            app.audio.playExplosion(d * 4, 1.0); if (d < 10) app.chase.shake((1 - d / 10) * 0.45);
            const mine = MINE.has(s);
            if (mine) { app.kills++; say((s.sdb && s.sdb.side === 1 ? 'YOU SHOT DOWN A FRIEND' : 'ENEMY FIGHTER DESTROYED') + (e.score > 0 ? '  +' + e.score : ''), 40); }       // invented message
            break;
          }
        }
      }
      F.events.length = 0;
    }

    // ---- mission mode events (sf_mission.js) -> messages, FX, audio. The original shows up to three lines at once
    // (big, top, bottom); here the messages of one frame share the toast.
    function missionEvents() {
      const M = app.game.mm; if (!M) return;
      const texts = [];
      for (const e of M.events) {
        switch (e.type) {
          case 'message': if (texts.indexOf(e.text) < 0 && (!SF.isNews || SF.isNews(e.text, app.game.ticks))) texts.push(e.text); if (e.kind === 'done' || e.kind === 'award') app.audio.playChime(true); break;
          case 'bigFire': {                              // make_sound(LASER_SOUND) at the big ship's guns
            for (const s of e.shots) SHOTS.other(s.laser, e.ship && e.ship.kind !== 'big' ? 0.9 : 1.9);      // (the shot, not the gun's place: that has no end, and a light without a height makes the world black)
            if (app.ui && app.ui.markFiring && e.ship && e.ship.target === app.proxy) {
              app.ui.markFiring(e.ship.kind === 'big' ? 'big' : 'c' + e.ship.id, e.ship.x / P24, e.ship.y / P24, e.ship.z / P24, 'GUN');
            }
            if (distTo(e.ship) < 48) app.audio.playLaser(2);
            break;
          }
          case 'bigBump':
            app.chase.shake(0.5); app.audio.playScrape();
            if (app.ui && app.ui.hit && e.ship) app.ui.hit(e.ship.x / P24, e.ship.y / P24, 6);
            if (e.damage > 0) texts.push('COLLISION  -' + e.damage + ' SHIELDS');
            break;
          case 'dock':
            if (e.state === 'enter') { app.audio.playChime(false); if (!M.flagWaitingToDock) texts.push('DOCKING'); }
            else if (e.state === 'exit') { texts.push('LAUNCH'); app.audio.playLaser(3); }
            break;
          case 'craftDestroyed': {                       // a satellite, a vehicle
            const p = sceneOf(e.x, e.y, e.z, Q), d = distTo(e), s = e.ship, sat = s.kind === 'sat', mine = MINE.has(s);
            app.fx.spawnExplosion(p.x, p.y, p.z, sat ? 0.95 : 0.8, true); app.fx.spawnFlashLight(p.x, p.y, p.z, 70, 1.0, 0.6, 0.25, 2.0, 0.45); app.audio.playExplosion(d * 4, 1.1); if (d < 12) app.chase.shake((1 - d / 12) * 0.5);
            if (mine) { app.kills++; texts.push(SF.craftName({ kind: s.kind, e: s }) + ' DESTROYED' + (e.score > 0 ? '  +' + e.score : '')); }      // invented message
            break;
          }
          case 'bigShipDestroyed': {
            WRECKS.dead(e); app.audio.playExplosion(distTo(e) * 2, 1.8); app.chase.shake(Math.max(0.2, 1 - distTo(e) / 60));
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
            const p = sceneOf(e.e.x, e.e.y, up(e.e.z), Q), big = e.e.type === SF.WEAPON_TYPE.MEGA_BOMB || e.e.type === SF.WEAPON_TYPE.MINE;
            app.fx.spawnExplosion(p.x, p.y + 1, p.z, big ? 1.3 : 0.5, true);
            app.fx.spawnImpactSparks(p.x, p.y, p.z, 1.2, 0.6, 0.2, big ? 24 : 12, true, big ? 1.0 : 0.6);
            app.audio.playExplosion(distTo(e.e) * 4, big ? 1.3 : 0.7);
            break;
          }
          case 'podFire': {
            SHOTS.other(e.laser, 0.5, 'pod');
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
        if (app.game.battle && /^(gameOver|missionCompleted|missionFailed|newGame)$/.test(e.type)) continue;       // (a battle ends by its own rules)
        if (app.watching && (e.player || e.type === 'playerDestroyed' || e.type === 'wreckBurst')) continue;     // (the original's ghost ship)
        switch (e.type) {
          case 'gunFire': {                              // make_sound(LASER_SOUND) at the gun
            if (!e.laser) break;
            SHOTS.other(e.laser, 1.2);
            if (app.ui && app.ui.markFiring) app.ui.markFiring('g' + e.grid, e.x / P24, e.y / P24, up(e.z) / P24 + 0.35, 'GUN');
            if (Math.random() < 0.35) app.audio.playLaser(1);
            break;
          }
          case 'samWarning': {
            say('WARNING ! INCOMING S.A.M.', 24);
            if (app.ui && app.ui.markFiring && typeof e.grid === 'number') {
              const ox = e.grid & 127, oy = e.grid >> 7, hz = Math.max(0, app.world.h(ox << 1, oy << 1) - 17) / 8 + 0.5;
              app.ui.markFiring('s' + e.grid, ox * 2, oy * 2, hz, 'SAM');
            }
            break;
          }
          case 'launchWarning': if (!SF.isNews || SF.isNews('ENEMY FIGHTER LAUNCHED', app.game.ticks)) say('ENEMY FIGHTER LAUNCHED', 24); break;
          case 'defencesActive': say('DEFENCES ACTIVE !', 32); break;
          case 'laserHit': {
            SHOTS.struck(e, wayOf(e.ship)); WRECKS.hit(e);
            if (e.player) {
              app.chase.shake(0.22); app.audio.playScrape();
              const at = SF.attackerAt(e.owner) || { x: e.x / P24, y: e.y / P24 };
              if (app.ui && app.ui.hit) app.ui.hit(at.x, at.y, e.power);
            }
            break;
          }
          case 'missileHit': {
            const p = sceneOf(e.o.x, e.o.y, e.o.z, Q);
            app.fx.spawnExplosion(p.x, p.y, p.z, e.o.isPlayer ? 0.16 : 0.4, true, { dir: wayOf(e.o), iron: true });
            app.audio.playExplosion(e.o.isPlayer ? 0 : distTo(e.o) * 4, 0.9);
            if (e.o.isPlayer) {
              app.chase.shake(0.7); say('MISSILE HIT', 24);
              const at = SF.attackerAt(e.m.owner) || { x: e.m.px / P24, y: e.m.py / P24 };
              if (app.ui && app.ui.hit) app.ui.hit(at.x, at.y, 8);
            }
            break;
          }
          case 'missileMiss': if (e.m.owner === app.proxy) say('MISSILE MISSED', 20); break;
          case 'survived': if (e.o === app.proxy) say('SHIELDS CRITICAL', 40); break;
          case 'weaponDie': {
            const p = sceneOf(e.e.x, e.e.y, up(e.e.z), Q);
            if (!e.mega) app.fx.spawnExplosion(p.x, p.y, p.z, 0.34, true);
            else { const d = distTo(e.e); app.fx.spawnMegaBomb(p.x, p.y, p.z); app.chase.shake(Math.max(0, 0.45 - d / 60)); app.fx.later(app.world.space ? 0 : d / 21, () => app.chase.shake(Math.max(0, 1 - d / 40))); }      // the wave takes its time over the land
            app.audio.playExplosion(distTo(e.e) * 4, e.mega ? 1.6 : 0.5);
            break;
          }
          // invented messages: the original shows nothing for the player's death or a new ship, only the lives blink
          case 'playerDestroyed': {
            const p = sceneOf(e.x, e.y, e.z, Q);
            app.fx.spawnOwnEnd(p.x, p.y, p.z, wayOf(app.proxy));
            app.audio.playExplosion(0, 1.6);
            app.chase.shake(1);
            { const B = app.game.battle, how = SF.uiOptions.newHud && (B || app.game.mm) && SF.aid && SF.aid.lastLost ? SF.aid.lastLost(B ? null : app.game.mm.data, !!app.world.space) : ''; say((how || 'SHIP DESTROYED') + (e.lives > 0 && !app.game.battle ? '  ·  LIVES ' + e.lives : ''), how ? 70 : 50); }      // (who or what it was: one learns from it)
            break;
          }
          case 'wreckBurst': if (e.n > 3 && Math.random() < 0.3) { const p = sceneOf(e.x, e.y, e.z, Q); app.fx.spawnExplosion(p.x, p.y, p.z, 0.16 + 0.08 * Math.random(), false); } break;      // (its last blast: sf_wrecks.js)
          case 'respawn': if (app.game.battle) { app.battle.placed('A NEW SHIP'); break; } if (app.ui.blinkLives) app.ui.blinkLives(); say('NEW SHIP  ·  LIVES ' + e.lives + (SF.combatOptions.safeStart ? '  ·  SAFE FOR 3 SECONDS' : ''), 60); if (app.audio) app.audio.playChime(true); break;
          case 'gameOver': say('YOU HAVE FAILED YOUR MISSION  ·  GAME OVER', 64); break;
          case 'zoomDone': if (app.ui.blinkLives) app.ui.blinkLives(); break;      // status.display_lives = 32
          case 'missionCompleted': endMission(true); break;
          case 'missionFailed': endMission(false, e.why); break;
          case 'newGame': app.ctrl.weapon = SF.WEAPON.LASER; say('NEW GAME (invented restart)', 64); break;
          case 'extraLife': if (app.ui.blinkLives) app.ui.blinkLives(); say('EXTRA LIFE', 32); break;
          case 'weaponSelected': say('>' + names[e.weapon], 32); break;
          case 'click': if (e.weapon === W.ECM) say('NO ECMS', 24); break;
          case 'beamStart': app.audio.playLaser(3); break;
          case 'thud': if (e.ship === app.proxy || e.o === app.proxy || distTo(e.ship) < 24) app.audio.playScrape(); break;
        }
      }
      evs.length = 0;
    }
    // how a thing of the simulation moves: scene units a second
    function wayOf(e) { const k = SF.CELL * SF.TICK_HZ / P24; return [-(e.xv | 0) * k, (e.zv | 0) * k, (e.yv | 0) * k]; }
    function distTo(e) {
      const P = app.watching ? app.battleCam : app.ship;   // (a battle that is watched: from the ship in the picture)
      return Math.hypot(SF.wrapDelta(e.x / P24 - P.x), SF.wrapDelta(e.y / P24 - P.y));
    }

    // ---- M3 destruction events -> renderer, FX, audio (cosmetic: Math.random) ----
    function destrEvents() {
      const d = app.destr, evs = d.events, C = SF.CELL;
      for (const e of evs) {
        if (SF.space && SF.space.on && SF.space.broke(app, e)) continue;      // a rock of space breaks in its own way (sf_space.js)
        switch (e.type) {
          case 'replace': {
            const g = (e.oy << 7) | e.ox, was = app.objects.cells.get(g); app.objects.setCell(e.ox, e.oy, e.id); if (was) WRECKS.collapse(was.e, d.rec(was.e.id));
            const c = app.objects.cells.get(g); app.fx.setFire('d' + g, null);   // wrecks burn for a while, then smoulder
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
          case 'bitGround': { const p = sceneOf(e.x, e.y, up(e.z), Q); app.fx.spawnImpactSparks(p.x, p.y, p.z, 1.1, 0.5, 0.15, 3 + (e.size >> 2), false, 0.3); break; }
          case 'knock': { const p = sceneOf(e.x, e.y, e.z, Q); app.fx.spawnImpactSparks(p.x, p.y, p.z, 1.2, 0.7, 0.3, 6, true, 0.5); break; }
          case 'sectionDie': {
            const p = sceneOf(e.x, e.y, e.z, Q), small = e.sec.kind === 'shipSection' && (e.sec.stype >> 4) < 2;      // a piece of a fighter
            app.fx.spawnExplosion(p.x, p.y, p.z, small ? 0.3 : 0.75, true); app.audio.playExplosion(small ? distTo(e) * 4 + 10 : 30, small ? 0.4 : 0.8);
            break;
          }
          // the final build's tracker is silent (its printfs are commented out): a message only with the switch on
          case 'jackpot': if (e.step && SF.destructionOptions.jackpot) say('HIDDEN BONUS ' + e.step + ' / 4', 40); break;
          case 'undermined': say('FOUNDATION COLLAPSED', 30); break;   // director's cut (Antigravity's wording)
        }
      }
      evs.length = 0;
      app.objects.scanDamage(d, app.fx);
    }

    // ---- M2 laser look (all cosmetic: SF.fx, SF.audio, Math.random) ----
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
      SHOTS.fired(ev);
      app.audio.playLaser(lv <= 2 ? 1 : lv <= 4 ? 2 : 3);
    }
    // dent_ground's burn anim (armburn_addexplosion) -> burn map heat on the dug cell. invented amounts: the
    // original draws a burn sprite at (x_pos >> 24, y_pos >> 24) (one cell off for recursive calls); we heat the
    // cell that was actually dug, by the steps dug; floor pads (nothing dug) only scorch.
    // Only the cell that was hit melts. The walls that give way after it (slid) are fresh rock and dust.
    function onBurn(cx, cy, steps, bx, by, frame, sea, slid) {
      if (sea) return;
      const c = SF.burn.cell(cx, cy);
      if (slid && steps > 0) { SF.burn.warm(c, Math.min(0.05, steps * 0.010)); RUSH.slide(cx, cy, steps); }
      else if (steps > 0) { SF.burn.addHeat(c, steps); RUSH.dig(cx, cy, steps); } else SF.burn.addScorch(c, 0.12);
    }
    function laserEvents() {
      const evs = app.lasers.events;
      for (const e of evs) if (e.type === 'ground' || e.type === 'object') SHOTS.hit(e);
      if (evs.length) {
        const near = evs.find(e => e.type === 'ground');
        if (near && Math.random() < 0.5) {
          const d = Math.hypot(SF.wrapDelta(near.x / P24 - app.ship.x), SF.wrapDelta(near.y / P24 - app.ship.y));
          app.audio.playExplosion(d * 4, 0.18);
        }
      }
      evs.length = 0;
    }
    function drawLasers(alpha) { frame = alpha; SHOTS.draw(alpha); }
    // speed, ground, water, fresh lava: sf_rush.js
    function lavaFx(dt) { RUSH.lava(dt); }
    function airFx(dt) { RUSH.air(dt); RUSH.others(dt); }
    function contrails(s) { RUSH.wings(s); }

    // what dies slowly: hurt cruisers, pieces in flight, fighters that smoke (sf_wrecks.js)
    function burning(dt, vfx) { if (vfx) WRECKS.draw(dt, frame); }

    return { MINE, sceneOf, distTo, shipEvents, onBurn, laserEvents, destrEvents, arsenalEvents, combatEvents, fighterEvents, missionEvents, drawLasers, lavaFx, airFx, burning, contrails };
  };
})(window);
