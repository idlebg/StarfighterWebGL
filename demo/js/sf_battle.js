// sf_battle.js — battle mode on the 25 Hz tick (no DOM; loads in node). docs/dev/specs/battle_mode.md B2 and B5, simulation part.
//   Star3000.c     game_demo (~1222-1340): the battles the original plays by itself, missions D/2 and (in space) D/1 without a
//                  player: which ship the camera watches, how, for how long (SF.BattleDirector.choose)
//   SF_Control.c   control_searchcamera (~431-528), control_registerdeath (~199-241): a lost fighter comes back somewhere else
//   Draw_Frame.c   draw_frame (~29-391) for any ship: tracking, fly-by, chase and cockpit camera; Draw_Land.c (~144-290) can_see
// The fight itself is sf_mission.js and sf_fighters.js. The original's battles equal tools/fighter_sim.py (DemoBattle) in every
// frame, and that the original's machine code: tests/battle_test.js (D/2), tests/space_test.js (D/1).
//
// invented (2026-12-22): everything beyond those 5 minutes. Big ships that return and no end (endless), a pilot who joins,
// a battle of one's own on any map, last side standing. Each sits behind the settings (sf_battle_cfg.js) and leaves the
// original's battle alone.
//
//   const g = new SF.Game(world, { battle: SF.battleConfig(raw), perf });  the world: SF.battleMap(cfg). perf: what a pilot flies
//   g.tick(ctrl, env);                                                       ctrl and env count only while a pilot is in it
//   g.battle  .cfg .ticks .ticksLeft .count(side) .losses .kills .events .over  .join({ god, perf }) .leave() .joined .canJoin
//             .director { entry, type, swivel, cutTick, auto, next(), setType(), x, y, z }
// Rules: while nobody has joined, the original's, whatever the page's options say; a pilot flies with the page's options.
// Without a pilot the page's lock pass is not run (the director writes can_see).
(function (root) {
  'use strict';
  const SF = root.SF;
  const CLASS = SF.SHIP_CLASS, RL = SF.ROT_LIMIT, FULL = 1 << 20, HALF = 1 << 19, P24 = 16777216, imul = Math.imul;
  const MISSION = 'D/2', FIGHTER = 'fighters', BIG = 'big';                 // MISSION: whose ships' settings a battle of one's own has
  const DEMO_FRAMES = 240 * 32;                        // mission.mission_timer of D/2 and D/1, in frames
  const GAMEOVER_WAIT = 64;                            // control_gameover: STATUS_GAMEOVERWAIT
  const BIG_RETURN = 500;                              // invented: ticks until a new big ship enters (20 s)
  const SAFE = 25;                                     // invented: ticks without damage for a pilot who comes in
  const STALEMATE = 4500;                              // invented: last side standing, for 3 minutes no loss and no hit on a big ship: ships, then shields decide
  const sideName = (sdb) => (sdb.side === 1 ? 'friend' : 'enemy');
  const isBig = (e) => (e.type >> 4) === CLASS.BIG_SHIP;
  const absd = (d) => { d |= 0; return d < 0 ? (-d) | 0 : d; };
  const far = (a, b) => Math.max(absd(a.x - b.x), absd(a.y - b.y), absd(a.z - b.z));

  // ---- the original's rules for the time of a call: every gameplay option that the simulation reads, put back afterwards
  const ORIGINAL = {
    combatOptions: { sweptHits: false, fittedHitbox: false, hitboxScale: 1, playerDamageScale: 1, shieldRegenScale: 1, fixSurvivalBug: false,
      missileGuidance: false, hangarRefill: 0, seaTakeoff: false, seenHits: false, softRams: false, safeStart: false, weakShields: false },
    flightOptions: { fineControl: false, agileTurn: false, highGrip: false, softBounce: false, steadyNose: false },
    destructionOptions: { jackpot: false, damageScale: 1, undermine: false },
    crystalOptions: { fixBug: false, longCrystals: false, easyCrystals: false }, hangarOptions: { crystalXp: false }, groundOptions: { seenGround: false },
  };
  SF.withOriginalRules = function (fn) {
    const keep = [];
    for (const name in ORIGINAL) {
      const o = SF[name]; if (!o) continue;
      for (const k in ORIGINAL[name]) if (k in o && o[k] !== ORIGINAL[name][k]) { keep.push(o, k, o[k]); o[k] = ORIGINAL[name][k]; }
    }
    try { return fn(); } finally { for (let i = 0; i < keep.length; i += 3) keep[i][keep[i + 1]] = keep[i + 2]; }
  };

  // =====================================================================================================================
  // the camera of game_demo. It is part of the battle: its choices and the fly-by's place draw arm_random, and can_see (which
  // ships burn thruster smoke) follows from where it is. x, y, z is that camera, fixed point; the picture has its own (sf_battle_view.js)
  //
  // Where the original puts it (Draw_Frame.c), in cells:
  //   track    the middle of the block of 16 cells (a big ship: 64) that the ship is in; at least 1 over the ground
  //   flyby    16 frames ahead of the ship (a big ship: 64) and 1/2 to 1 (big: 2 to 4) off on every axis, for 32 frames (big: 128)
  //   chase    1100/1024 x (clip size + 1/4) behind and a quarter of that above, further back with the engine on; the turn
  //            rate limited; `swivel` frames of a full turn around the ship; at least 1/8 over the ground
  //   cockpit  1/16 above the ship's centre, turned with it
  const TYPES = ['chase', 'cockpit', 'track', 'flyby'];         // CAMERA_NORMAL, _INTERNAL, _TRACKING, _FLYBY (Camera_Struct.h)
  class BattleDirector {
    constructor(battle) {
      this.b = battle; this.g = battle.g;
      this.entry = null; this.type = 'track'; this.swivel = 0; this.cutTick = 0; this.auto = true;
      this.x = 0; this.y = 0; this.z = 0;
      this.view = 1; this.instance = 0;                // camera.view (1 friends, 2 enemies), camera.instance
      this.cutView = 128; this.cutType = 128;          // timeout_cameraview, timeout_cameratype
      this.xRot = 0; this.counter = 0;                 // camera.x_rot, camera.counter
      this.lastType = 'chase'; this.lastShip = null; this.lastXRot = 0; this.zoom = 0;     // the statics of Draw_Frame.c:33-41
      this.wreck = 0; this.leaveWreck = 100;           // invented: ticks on a destroyed ship, and after how many it goes on (0 = never)
      this._n = [0, 0, 0];
    }
    show(e) { if (e !== this.entry) { this.entry = e; this.cutTick = this.b.ticks; } this.wreck = 0; }
    // ---- control_searchcamera: ship number n of the side in view, in list order; past the end: the first. invented: a side
    // without ships (last side standing) hands over to the other
    search(n) {
      const of = (side) => this.g.ships.items.filter((e) => e.alive && e.sdb && !e.isPlayer && e.sdb.side === side);
      let a = of(this.view === 1 ? 1 : 0);
      if (!a.length) { a = of(this.view === 1 ? 0 : 1); if (!a.length) return; this.view = 3 - this.view; }
      this.instance = n >= 0 && n < a.length ? n : 0;
      this.show(a[this.instance]);
    }
    // ---- Star3000.c:1276-1330, before update_frame
    choose() {
      const e = this.entry, v = e && this.g.deref(e), rng = SF.rng;
      if (!v) return;
      if (e.alive) this.wreck = 0;
      else if (++this.wreck > this.leaveWreck && this.leaveWreck) {      // invented: the original stays until the slot is somebody else's
        if (this.auto) { this.view = 1 + (rng.next() & 1); this.cutView = 128; this.search(this.instance + 1); } else this.step(1);
        return;
      }
      if (!this.auto) return;
      if (--this.cutView < 0 && v.shields > 32 && (rng.next() & 63)) {   // not while the ship is in trouble
        this.cutView = 128;
        this.view = 1 + (rng.next() & 1);
        this.search(this.instance + 1);
      }
      if (--this.cutType < 0 && (rng.next() & 63)) {
        this.cutType = 128;
        const r = rng.next() & 7, was = this.type;
        if (r >= 5) this.type = 'track';
        else if (r >= 2) this.type = 'flyby';
        else if (r === 1) { this.xRot = (rng.next() & 1) === 0 ? 0 : HALF; this.type = 'chase'; this.swivel = (rng.next() & 3) === 3 ? 64 : 0; } else this.type = 'cockpit';
        if (this.type !== was || r === 1) this.cutTick = this.b.ticks;
      }
      if (this.swivel > 0) { this.swivel -= 1; this.xRot += 16 << 10; }
    }
    // ---- invented: a person at the camera. Next / previous ship in the order of the fleets, and the camera; no arm_random. auto = true
    // gives it back
    next(d) { this.auto = false; this.step(d < 0 ? -1 : 1); }
    step(d) {
      const all = this.g.mm.entries, n = all.length, at = this.entry && this.entry.sdb ? this.entry.sdb.index : 0;
      for (let k = 1; k <= n; k++) {
        const e = all[(((at + d * k) % n) + n) % n];
        if (e && e.alive && e.sdb.alive === 1) { this.view = e.sdb.side === 1 ? 1 : 2; this.show(e); return; }
      }
    }
    setType(type) {
      if (TYPES.indexOf(type) < 0) return;
      this.auto = false; this.type = type; this.swivel = 0; this.xRot = 0; this.counter = 0; this.cutTick = this.b.ticks;
    }

    // ---- draw_frame, after update_frame and status_updatestatus: where the camera is, then can_see for the next frame
    draw() {
      const g = this.g, v = this.entry && g.deref(this.entry), w = g.world, ground = g.destr.setId !== SF.GRAPHICS_SET.SPACE;
      if (!v) return;
      const big = isBig(v), over = (up) => { const h = ((w.findHeightFixed(this.x >>> 0, this.y >>> 0) | 0) + up) | 0; if (this.z < h) this.z = h; };
      if (this.type === 'track' || this.type === 'flyby') {
        this.lastShip = null;
        if (this.type === 'track') {                   // 207-223
          const b = big ? 30 : 28, mid = (q) => (((q >> b) << b) + (1 << (b - 1))) | 0;
          this.x = mid(v.x | 0); this.y = mid(v.y | 0); this.z = mid(v.z | 0);
        } else if (this.type !== this.lastType || this.counter < 0) {      // 228-281
          const rng = this.auto ? SF.rng : SF.fxRng;
          const at = (q, vel) => { let t = ((rng.next() & 127) + 128) << (big ? 18 : 16); if ((rng.next() & 1) === 0) t = -t; return (q + ((vel | 0) << (big ? 6 : 4)) + t) | 0; };
          this.x = at(v.x | 0, v.xv); this.y = at(v.y | 0, v.yv); this.z = at(v.z | 0, v.zv);
          this.counter = big ? 128 : 32;
        }
        if (ground) over(P24);                         // 319-325
      } else {
        if (this.type === 'chase') this.chase(v, big);
        if (ground) over(1 << 21);                     // 337-361
      }
      if (this.type === 'cockpit') {                   // 363-383
        SF.rotateNode(0, 0, 1 << 20, v.xr, v.yr, v.zr, this._n); this.place(v);
        this.lastShip = null;
      }
      this.zoom += (v.thrustControl | 0) >> 6;         // 389-391
      this.zoom -= this.zoom >> 4;
      this.canSee(this.type === 'cockpit' ? v : null);
      this.lastType = this.type;
      this.counter -= 1;
    }
    place(v) { const n = this._n; this.x = (v.x + n[0]) | 0; this.y = (v.y + n[1]) | 0; this.z = (v.z + n[2]) | 0; }
    // 69-192, CAMERA_NORMAL
    chase(v, big) {
      const sinT = SF.sinT, cosT = SF.cosT, weapon = (v.type >> 4) === CLASS.WEAPON, rec = v.rec || (this.g.gfx && this.g.gfx.ships[String(v.type)]);
      let cy = v.yr & RL;                              // 78-85
      if (cy > HALF) cy -= FULL;
      cy = ((imul(cy, cosT((this.xRot & RL) >> 10)) >> 12) & RL) >> 10;
      const zr = v.zr >> 10, yc = v.yc | 0, back = imul(1100, ((1 << 22) + ((rec && rec.clip) | 0)) >> 12) >> 10;
      let x = imul(yc, sinT(zr)) >> (big ? 2 : 1), z = (imul(back >> 2, cosT(0)) + (imul(yc, cosT(zr)) >> (big ? 4 : 3))) | 0;      // 91-116
      if (weapon) { x = 0; z = imul(back >> 2, cosT(0)); }                                                                          // 118-130
      let cx = (512 + (this.xRot >> 10) + (v.xr >> 10)) & 1023;                                                                    // 131-132
      if (this.lastShip === this.entry) {              // 134-160: at most 64 steps of 1024 a frame
        let t = cx - this.lastXRot;
        if (t > 512) t -= 1024;
        if (t < -512) t += 1024;
        if (t > 32) { t -= (t - 32) >> 1; if (t > 48) t -= (t - 48) >> 1; if (t > 64) t = 64; }
        if (t < -32) { t -= (t + 32) >> 1; if (t < -48) t -= (t + 48) >> 1; if (t < -64) t = -64; }
        cx = (this.lastXRot + t) & 1023;
      }
      this.lastXRot = cx;
      SF.rotateNode(x, -(back + this.zoom) << 12, z, ((cx - 512) << 10) & RL, cy << 10, 0, this._n); this.place(v);                 // 166-176
      this.lastShip = this.entry;
    }
    // Draw_Land.c:144-290: a small ship within 32 cells on every axis, a big one within 64 (a cloaked one that nobody has hit always);
    // the ship whose cockpit it is keeps its flag
    canSee(cockpit) {
      const F = 1 << 30, H = 1 << 29;
      for (const e of this.g.ships.items) {
        if (!e.alive || e === cockpit || (e.kind !== 'fighter' && e.kind !== 'big')) continue;
        if (SF.isCloaked(e)) { e.canSee = true; continue; }
        const x = (e.x - this.x) | 0, y = (e.y - this.y) | 0, z = (e.z - this.z) | 0, r = e.kind === 'big' ? F - 1 : H;
        e.canSee = x >= -r && x <= r && y >= -r && y <= r && z >= -r && z <= r;
      }
    }
  }
  SF.BattleDirector = BattleDirector;

  // =====================================================================================================================
  class Battle {
    // made at the very start of SF.Game's constructor; start() runs at its end. opts: the game's (battle, perf); opts.seeds: [s1, s2]
    // for arm_random instead of the settings' seed (tests)
    constructor(game, world, opts) {
      const cfg = this.cfg = SF.battleConfig(opts.battle);
      this.g = game; this.perf = opts.perf || null; this.seeds = opts.seeds || SF.battleSeeds(cfg.seed);
      this.mission = cfg.preset ? SF.missionById(cfg.preset) : SF.battleMission(cfg, world);
      if (cfg.preset && cfg.rule === 'last') this.mission = Object.assign({}, this.mission, { performances: evenBig(this.mission.performances) });
      this.original = !!cfg.preset && cfg.rule === 'time';                // the 5 minutes of game_demo, nothing invented
      this.limit = this.original ? DEMO_FRAMES : cfg.minutes * 1500;      // ticks, 0 = none
      this.formationMode = 1;                          // status.formation_mode: SDB_FORMATION_AGGRESSIVE (Star3000.c:1249)
      this.ghost = !!cfg.preset;                       // the suspended player's ship flies along (Update_Frame.c:559)
      this.losses = { friend: { fighters: 0, big: 0 }, enemy: { fighters: 0, big: 0 } };
      this.kills = 0; this.events = []; this.over = null; this.ticks = 0;
      this.joined = false; this.out = false;           // out: shot down in a battle without returns
      this.god = false; this.safe = 0; this.wait = -1; this.lastLoss = 0;
      this.turned = false; this.hull = 0;
      this.gone = [];                                  // big ships that were destroyed: { ship, due }
      this.idle = new SF.PlayerControls();
    }
    // control_startmission: arm_randominit, everything the original has at power-on, so the same settings give the same battle
    begin() {
      SF.rng.seed(this.seeds[0], this.seeds[1]);
      SF.powerOn = true; SF.podShieldAdder = 7; SF.Destruction.cache = null;
      for (const k in SF.groundState) SF.groundState[k] = 0;
    }
    // game_demo before its loop (Star3000.c:1240-1249)
    start() {
      const g = this.g;
      g.raw = this.ghost;                              // the C's raw pointers (SF.ShipList.now): only D/2, until somebody joins
      if (!this.original) g.mm.timer = 0;
      this.director = new BattleDirector(this);
      this.director.search(0);
      if (this.cfg.mode === 'join') this.join({ god: this.cfg.god, perf: this.perf });
    }
    get returns() { return this.cfg.rule !== 'last'; }
    get bigReturns() { return this.returns && !this.original; }
    get ticksLeft() { return this.limit ? Math.max(0, this.limit - this.ticks) : null; }
    // the ships of a side that fly now; a pilot is one of the friend's fighters
    count(side) {
      const s = side === 'friend' ? 1 : 0, out = { fighters: 0, big: 0 };
      for (const e of this.g.mm.entries) if (e && e.alive && e.sdb.alive === 1 && e.sdb.side === s) out[isBig(e) ? BIG : FIGHTER] += 1;
      if (s === 1 && this.joined && this.g.ship.shields > 0) out.fighters += 1;
      return out;
    }
    // as many ships on both sides: the one with more shields left, as a share of its living ships' full ones, 5 % at least; else null
    stronger() {
      const part = (s) => {
        let now = 0, full = 0; const sh = this.g.ship;
        for (const e of this.g.mm.entries) if (e && e.alive && e.sdb.alive === 1 && e.sdb.side === s) { now += Math.max(0, e.shields); full += e.perf.shields << 5; }
        if (s === 1 && this.joined && sh.shields > 0) { now += sh.shields; full += sh.maxShields; }
        return full ? now / full : 0;
      };
      const d = part(1) - part(0);
      return d >= 0.05 ? 'friend' : d <= -0.05 ? 'enemy' : null;
    }
    total(side) { const c = this.count(side); return c.fighters + c.big; }

    // ---- one frame. game_demo's loop: the camera's choices, update_frame, status_updatestatus, draw_frame
    tick(ctrl, env) {
      const g = this.g, D = this.director;
      if (this.joined) {
        g.combat.lives = 3;                            // no lives, no game over, and no mutiny after friendly fire
        g.frame(ctrl, env);
        g.mm.friendlyFire = 0;
        if (this.safe > 0 && --this.safe === 0) g.ship.god = this.god;
      } else SF.withOriginalRules(() => { D.choose(); g.frame(this.idle, { camera: { x: (D.x >>> 0) / P24, y: (D.y >>> 0) / P24, z: D.z / P24 } }); D.draw(); });
      this.ticks++;
      if (!this.over) this.rule();
    }
    // when it is over, and who comes back. All but the first line invented
    rule() {
      if (this.original) { if (this.g.combat.status.status === 'gameover') this.end('time', null); return; }
      if (this.bigReturns) this.returnBigShips();
      const f = this.total('friend'), e = this.total('enemy'), more = f > e ? 'friend' : e > f ? 'enemy' : null;
      if (this.cfg.rule === 'last') {
        // a side is gone: the frames of STATUS_GAMEOVERWAIT, in which what is in the air can still take the last ones with it
        if ((!f || !e) && this.wait < 0) this.wait = GAMEOVER_WAIT;
        if (this.wait >= 0) { if (this.wait-- === 0) this.end(more ? 'won' : 'draw', more); return; }
        if (!this.turned) this.turnBack();
        // two cruisers need longer than 3 minutes for each other: a hit on a big ship counts like a loss (their shields never refill
        // here, so this has an end)
        let hull = 0; for (const s of this.g.mm.entries) if (s && s.alive && isBig(s)) hull += s.shields;
        if (hull < this.hull) this.lastLoss = this.ticks;
        this.hull = hull;
        if ((this.limit && this.ticks >= this.limit) || this.ticks - this.lastLoss > STALEMATE) {
          const w = more || this.stronger(); this.end(w ? 'time' : 'draw', w);
        }
      } else if (this.limit && this.ticks >= this.limit) this.end('time', null);
    }
    // D/2's two big ships fly the same path the same way round, 83 cells apart: once they are alone nothing would ever happen. The
    // enemy's turns round then, 9 cells higher (those of one's own battles meet anyway)
    turnBack() {
      const live = this.g.mm.entries.filter((e) => e && e.alive && e.sdb.alive === 1);
      if (this.joined || live.some((e) => !isBig(e) || e.sdb.own)) return;
      this.turned = true;
      for (const e of live) if (e.sdb.side === 0) {
        const path = e.sdb.command, n = path.length; if (!Array.isArray(path)) continue;
        e.sdb.command = path.map((_, i) => { const p = path[n - 1 - i].slice(); p[2] += 9; return p; });
        e.sdb.point = (n - e.sdb.point) % n;           // back to the point it comes from
        this.g.mm.setToFlightPoint(e, e.sdb);
      }
    }
    end(reason, winner) { this.over = { reason, winner, ticks: this.ticks }; this.events.push({ type: 'over', side: winner, entry: null }); }

    // ---- control_registerdeath (SF_Control.c:199-241) for mission 16. A small ship: shields full, damage cleared, x and y
    // anywhere, z 50 to 65 cells; it keeps its slot, its data block and its orders, nothing but the score counts. True: it is back
    lost(ship) {
      const side = sideName(ship.sdb), big = isBig(ship), byPlayer = ship.killer === 'player';
      this.losses[side][big ? BIG : FIGHTER] += 1; this.lastLoss = this.ticks;
      if (byPlayer && side === 'enemy') this.kills += 1;
      this.events.push({ type: 'shipLost', side, entry: ship, big, byPlayer, x: ship.x, y: ship.y, z: ship.z });
      ship.killer = null;
      if (big) { this.gone.push({ ship, due: this.ticks + BIG_RETURN }); return false; }
      if (!this.returns) return false;
      const rng = SF.rng;
      ship.shields = ship.perf.shields << 5; ship.damage = 0; ship.damageCounter = 0;
      ship.x = rng.next() >>> 0; ship.y = rng.next() >>> 0; ship.z = (50 + (rng.next() & 15)) << 24;
      ship.px = ship.x; ship.py = ship.y; ship.pz = ship.z; ship.born = true;       // render: no streak across the map
      return true;
    }
    // the pilot went down (SF.Combat.playerDeath): one of the friend's fighters like the others
    pilotLost() {
      const P = this.g.proxy;
      this.losses.friend.fighters += 1; this.lastLoss = this.ticks;
      this.events.push({ type: 'shipLost', side: 'friend', entry: P, big: false, byPlayer: false, x: P.x, y: P.y, z: P.z });
    }
    // who brought a ship down, for the pilot's kills (called by the hits; the first one that empties the shields)
    fatal(ship, by) { if (ship.shields <= 0 && !ship.killer) ship.killer = by === SF.PLAYER_REF || by === this.g.proxy ? 'player' : 'other'; }

    // ---- invented: a new big ship of the same type and side 20 s after the old one was destroyed, at the first point of its
    // flight path that is out of the picture and free of other big ships (after 20 s more: at the first one). A station has no path (D/1): it
    // comes back where it stood, against the nearest enemy
    returnBigShips() {
      const g = this.g, M = g.mm;
      for (let i = 0; i < this.gone.length; i++) {
        const w = this.gone[i], old = w.ship.sdb, flies = Array.isArray(old.command), path = flies ? old.command : [M.data.ships[old.index].start];
        if (this.ticks < w.due || (this.ticks - w.due) % 25) continue;               // tried once a second
        const D = this.director, eye = this.joined ? g.proxy : D, late = this.ticks - w.due > BIG_RETURN;
        const cell = (p) => ({ x: (p[0] << 24) >>> 0, y: (p[1] << 24) >>> 0, z: p[2] << 24 });
        const free = (p) => { const c = cell(p); return far(c, eye) >= 1 << 30 && !g.ships.items.some((e) => e.alive && isBig(e) && far(c, e) < 24 << 24); };
        let k = path.findIndex(free);
        if (k < 0) { if (!late) continue; k = 0; }
        if (g.ships.count >= SF.MAX_SHIPS - 1) continue;                             // the list is full: next second
        const foe = flies ? null : M.entries.filter((e) => e && e.alive && e.sdb.side !== old.side).sort((p, q) => far(p, cell(path[0])) - far(q, cell(path[0])))[0]; if (!flies && !foe) continue;
        const next = (k + 1) % path.length, a = cell(path[k]), b = cell(path[next]), t = flies ? SF.targetFinderFull(a.x, a.y, a.z, b.x, b.y, b.z, [0, 0, 0]) : [w.ship.xr];
        const sdb = Object.assign({}, old, { mode: flies ? 1 : 0, alive: 1, point: next, override: 0, bombs: 0, bombTimer: 0, targetCounter: 0, ship: null });
        const e = M.addShip(a.x, a.y, a.z, t[0], w.ship.type, sdb, w.ship.perf);
        sdb.ship = e; if (flies) M.setToFlightPoint(e, sdb); else M.setToAttack(e, foe); g.ships.add(e, e.x | 0); M.entries[sdb.index] = e;
        this.gone.splice(i--, 1);
        this.events.push({ type: 'bigReturned', side: sideName(sdb), entry: e });
      }
    }

    // =================================================================================================================
    // invented: a pilot. The player's ship is there already, suspended: it is put near the friendly big ship and released into the
    // list; its data block is a living friend, so the enemies find it by themselves when they look for a target
    get canJoin() { return !this.joined && !this.over && !this.out; }
    // o: { god, perf (a performance block to fly with; without it the original's new game) }. The original's 5 minutes become endless
    join(o) {
      if (!this.canJoin) return false;
      o = o || {};
      const g = this.g, sh = g.ship, p = o.perf || SF.resetPerformance();
      if (this.original) { this.original = false; this.limit = 0; this.cfg = Object.assign({}, this.cfg, { rule: 'endless', minutes: 0 }); g.mm.timer = 0; }
      g.raw = false; this.ghost = false; this.joined = true; this.god = !!o.god;
      sh.perf = Object.assign({}, p, { weapons: p.weapons.slice() }); sh.normalPerf = null;
      this.enter();
      this.events.push({ type: 'joined', side: 'friend', entry: g.proxy });
      return true;
    }
    // into the battle: near the friendly big ship (without one: near any friend), beside it, nose towards the fight, a second
    // without damage
    enter() {
      const g = this.g, P = g.proxy, sh = g.ship, S = this.mission.start, live = g.ships.items.filter((e) => e.alive && e.sdb && !e.isPlayer);
      const home = live.find((e) => e.sdb.side === 1 && isBig(e)) || live.find((e) => e.sdb.side === 1) || { x: (S[0] << 24) >>> 0, y: (S[1] << 24) >>> 0, z: S[2] << 24 };
      const foe = live.filter((e) => e.sdb.side === 0).sort((a, b) => far(a, home) - far(b, home))[0], t = [0, 0, 0];
      const to = (x, y) => (foe ? SF.targetFinderFull(x, y, 0, foe.x, foe.y, 0, t)[0] : S[3] << 17) & RL;
      const xr = to(home.x, home.y), size = home.rec && isBig(home) ? home.rec.clip : 0, off = size + (4 << 24);
      const spot = [1, -1].map((s) => {                // left or right of it, where the ground is lower
        const n = SF.rotateNode(s * off, 0, 0, xr, 0, 0, [0, 0, 0]), x = (home.x + n[0]) >>> 0, y = (home.y + n[1]) >>> 0;
        return { x, y, top: SF.battleTop(g.world, x / P24, y / P24, 10) };
      }).sort((a, b) => a.top - b.top)[0];
      sh.x = spot.x / P24; sh.y = spot.y / P24; sh.z = Math.min(90, Math.max(home.z / P24 + 1, spot.top + 4));
      sh.x_rot = sh.x_dir = to(spot.x, spot.y); sh.y_rot = sh.y_dir = sh.z_rot = 0; sh.speed = 1024;
      sh.x_vel = sh.y_vel = sh.z_vel = 0; sh.x_control = sh.y_control = sh.z_control = sh.thrust_control = 0;
      sh.z_roller = 0; sh.damage = 0; sh.damage_counter = 0; sh.counter = 0; sh.deadPlayerCounter = 0;
      sh.shields = sh.maxShields; sh.fire_request = SF.WEAPON.NOTHING;
      sh.savePrev();
      P.hitBy = 0; P.whoHit = -1; P.target = P.target2 = P.target3 = null;
      if (P.suspended) g.ships.release(P);
      g.combat.status = { status: 'continue', count: 32, dec: 1 };
      this.safe = SF.combatOptions.safeStart ? SF.SAFE_TICKS : SAFE; sh.god = true;
    }
    // STATUS_CRASHED has run out (SF.Combat.respawn): back at the start point, or, when nobody returns, among the spectators
    respawn() {
      const g = this.g;
      this.forget();
      if (!this.returns) { this.out = true; this.watch(true); return; }
      this.enter();
      g.combat.events.push({ type: 'respawn', lives: g.combat.lives });
    }
    // back to watching; the battle goes on without the pilot
    leave() { if (!this.joined) return false; this.watch(false); return true; }
    watch(shotDown) {
      const g = this.g, P = g.proxy, b = g.bonus;
      this.joined = false;
      if (g.combat.beamOn()) g.combat.stopBeam();
      if (b.megaShip > 0) { b.megaShip = 0; b.megaCancel(); }
      g.deleteWingPods();
      if (!P.suspended) g.ships.suspend(P);
      g.ship.god = false; g.ship.fire_request = SF.WEAPON.NOTHING;
      g.combat.status = { status: 'continue', count: 32, dec: 1 };
      this.forget();
      this.director.search(this.director.instance); this.director.cutTick = this.ticks;
      this.events.push({ type: 'left', side: 'friend', entry: P, shotDown });
    }
    // whoever was after the pilot is after a wreck now, and looks for somebody else at its next turn
    forget() {
      if (this.g.mm.wing) this.g.mm.wing.disband();
      const P = this.g.proxy, sdb = null, dead = { type: 0, x: P.x, y: P.y, z: P.z, xr: 0, yr: 0, zr: 0, xDir: 0, yDir: 0, xv: 0, yv: 0, zv: 0, speed: 0, shields: 0, alive: false, sdb };
      for (const e of this.g.ships.items) {
        if (e === P) continue;
        if (e.sdb && e.sdb.command === P) e.sdb.command = dead;
        for (const k of ['target', 'target2', 'target3']) if (e[k] === P) e[k] = dead;
        if (e.whoHit === P || e.whoHit === SF.PLAYER_REF) e.whoHit = -1;
      }
    }
  }
  SF.Battle = Battle;

  // arm_random's two words for a seed of the settings; 0 = the original's own start (arm_randominit)
  SF.battleSeeds = function (seed) {
    if (!seed) return [1023, 1023];
    const R = new SF.rng.constructor(); R.seed(seed, seed ^ 0x5bd1e995); for (let i = 0; i < 24; i++) R.next();
    return [R.s1, R.s2];
  };
  SF.battleMap = (cfg) => (cfg.preset ? SF.missionById(cfg.preset).map : cfg.map);
  // the highest ground within r cells of a place, in cells above the floor
  SF.battleTop = function (world, x, y, r) {
    let top = 0;
    for (let dy = -r; dy <= r; dy += 2) for (let dx = -r; dx <= r; dx += 2) top = Math.max(top, world.height[((Math.floor(y + dy) & 255) << 8) | (Math.floor(x + dx) & 255)] - 17);
    return top / 8;
  };

  // =====================================================================================================================
  // ---- invented: a battle of one's own, as a mission file would describe it. A centre and an axis from the seed, the sides at its
  // two ends; every big ship on an oval around the centre, the two sides in opposite directions and at different heights, so
  // that they pass each other twice a round; the fighters in rows of six between their big ship and the centre. The ships' settings
  // are those of D/2, the same for every type of fighter
  // the enemy's big ship (32) has two guns to three and twice the hull: with 60 for its shields' 35 equal fleets win about equally often
  const evenBig = (list) => list.map((p, i) => (i === 5 ? Object.assign({}, p, { shields: 60 }) : p));
  const OVAL = 12, LONG = 60, SHORT = 26, FRONT = 42;                      // points of a path, its half axes, the fighters' distance (cells)
  SF.battleMission = function (cfg, world) {
    const src = SF.missionById(MISSION), R = new SF.rng.constructor(), sinT = SF.sinT, cosT = SF.cosT, wrap = (v) => Math.round(v) & 255;
    const seeds = SF.battleSeeds(cfg.seed); R.seed(seeds[1], seeds[0]); for (let i = 0; i < 8; i++) R.next();
    const cx = R.next() & 255, cy = R.next() & 255, turn = (R.next() & 15) * 64;
    // (u along the axis, v across, in cells) -> map cells; the tables are integers: the same on every machine
    const at = (u, v) => [cx + (u * cosT(turn) - v * sinT(turn)) / 4096, cy + (u * sinT(turn) + v * cosT(turn)) / 4096];
    const point = (side, k) => { const a = (((side * k + (side < 0 ? OVAL / 2 : 0)) % OVAL + OVAL) % OVAL) * 1024 / OVAL; return at(LONG * cosT(Math.round(a) & 1023) / 4096, SHORT * sinT(Math.round(a) & 1023) / 4096); };
    let top = 0;
    for (let k = 0; k < OVAL; k++) {
      const p = point(1, k), q = point(1, k + 1);
      for (let i = 0; i < 4; i++) top = Math.max(top, SF.battleTop(world, p[0] + (q[0] - p[0]) * i / 4, p[1] + (q[1] - p[1]) * i / 4, 8));
    }
    const heading = (dx, dy) => { let best = 0, bd = -Infinity; for (let d = 0; d < 8; d++) { const v = -dx * sinT(d * 128) - dy * cosT(d * 128); if (v > bd) { bd = v; best = d; } } return best; };
    const paths = [1, -1].map((side, i) => Array.from({ length: OVAL }, (_, k) => { const p = point(side, k); return [wrap(p[0]), wrap(p[1]), Math.ceil(top) + 8 + i * 9, 0]; }));
    const ships = [], fleets = [cfg.friend, cfg.enemy], big = [34, 32], first = [0, cfg.friend.big + cfg.friend.fighters];
    fleets.forEach((f, i) => {
      const s = i ? -1 : 1, foe = fleets[1 - i], face = at(-s, 0), dir = heading(face[0] - cx, face[1] - cy);
      const ship = (o) => ships.push(Object.assign({ side: i ? 0 : 1, kill: 0, point: 0, override: 0, dist: 0, pilot: 0, cloak: 0, bombs: 0, bombTimer: 0,
        sdbType: 0, targetType: 0, targetCounter: 0, offset: [0, 0, 0], own: true }, o));
      for (let k = 0; k < f.big; k++) {                // one behind the other, a twelfth of the oval apart
        const j = (OVAL - k) % OVAL, p = paths[i][j], q = paths[i][(j + 1) % OVAL], d = (v) => (((v % 256) + 384) % 256) - 128;
        ship({ mode: 1, init: i, point: (j + 1) % OVAL, type: big[i], fire: 2, start: p.slice(0, 3), dir: heading(d(q[0] - p[0]), d(q[1] - p[1])) });
      }
      for (let k = 0; k < f.fighters; k++) {
        // (not opposite each other, and nobody goes for the one who comes for him: two that meet head on ram each other)
        const row = (k / 6) | 0, inRow = Math.min(6, f.fighters - row * 6), p = at(s * (FRONT + row * 6), ((k % 6) - (inRow - 1) / 2) * 4 + s * 7);
        const type = f.type === 'mixed' ? 16 + (R.next() & 3) : f.type;
        const target = first[1 - i] + (foe.fighters ? foe.big + (k + i * ((foe.fighters + 1) >> 1)) % foe.fighters : k % foe.big);
        ship({ mode: 0, init: target, type, fire: 0, start: [wrap(p[0]), wrap(p[1]), Math.ceil(SF.battleTop(world, p[0], p[1], 12)) + 8 + i * 3 + (k % 3) * 6], dir });
      }
    });
    const home = at(LONG + 8, 0);
    const performances = evenBig(src.performances);
    return {
      id: 'BATTLE', title: 'BATTLE', planet: src.planet, sky: src.sky, map: cfg.map, start: [wrap(home[0]), wrap(home[1]), Math.ceil(SF.battleTop(world, home[0], home[1], 10)) + 8, heading(cx - home[0], cy - home[1])],
      startingDocked: 0, dockToFinish: 1, specialSetup: 0, scannerBust: 0, missionTimer: 0, defenceTimer: 0, difficulty: 0, hangarCapacity: 0, groundLaserType: 0,
      hitsAllowed: 0, shipLaunchGround: 0, shipLaunchAir: 0, shipFlying: 0, performances, groundCount: 0, ground: [], paths, ships,
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
