// node tools/gameplay_metrics.js — repeatable gameplay benchmark suite for the gameplay options.
// Runs deterministic seeded measurements before and after each gameplay option / fix.
// Usage: node tools/gameplay_metrics.js [--god | --all]; --feel: how the steering feels, for all three modes (feel_metrics.js)
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');

const SIM_JS = [
  'sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships',
  'sf_destruction', 'sf_crystals', 'sf_player', 'sf_combat', 'sf_mission',
  'sf_game', 'sf_lockon', 'sf_camera', 'sf_controls', 'sf_steer', 'sf_assist',
].map((f) => 'demo/js/' + f + '.js');
const DATA_JS = fs.readdirSync(path.join(ROOT, 'demo', 'data'))
  .filter((f) => /\.js$/.test(f)).sort().map((f) => 'demo/data/' + f);

function bootSim(maps) {
  const ctx = {
    console, Buffer, Math, Uint8Array, Uint16Array, Uint32Array,
    Int8Array, Int16Array, Int32Array, Float32Array, Float64Array,
    Promise, Map, Set, Array, Object, JSON,
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of SIM_JS.concat(DATA_JS, ['demo/maps/index.js'])) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  ctx.SF_MAPS = {};
  for (const m of (maps || ['ACADEMY1_M_09M_09', 'EARTH1_E_11E_11'])) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'maps', m + '.js'), 'utf8'), ctx, { filename: m + '.js' });
  }
  ctx.SF.flightOptions.steadyNose = true;       // as the page flies (docs/07 quirk 10)
  return ctx;
}

// ---- Benchmark A: God Mode under 10 minutes (15,000 ticks at 25 Hz) of heavy fire + hill scrapes ----
function benchGodMode(godEnabled) {
  const ctx = bootSim(['ACADEMY1_M_09M_09']);
  const SF = ctx.SF;
  SF.powerOn = true;
  SF.podShieldAdder = 7;
  SF.groundState.laserCounter = 0;
  SF.groundState.missileCounter = 0;
  SF.groundState.hangarCounter = 0;
  SF.groundState.podCounter = 0;
  SF.Destruction.cache = null;

  // Build a high-intensity SYNTH-style combat arena on ACADEMY1: a 10x10 ring of guns (types 2-3) and SAMs (type 6)
  // around (128, 128) at max shipped difficulty (700) and groundLaserType 6, with player stats raised so downgrades show clearly.
  const rec = Object.assign({}, ctx.SF_MAPS.ACADEMY1_M_09M_09);
  const world = new SF.World(rec);
  for (let oy = 59; oy <= 69; oy++) {
    for (let ox = 59; ox <= 69; ox++) {
      if (ox >= 63 && ox <= 65 && oy >= 63 && oy <= 65) continue;
      world.poly[(oy << 7) | ox] = ((ox + oy) % 4 === 0) ? 6 : 3; // SAM_BASE3 and GUN3
      // Set a ridge along oy == 62 so periodic low passes also test hill bounce protection
      if (oy === 62) {
        world.height[((oy << 1) << 8) | (ox << 1)] = 65;
        world.height[((oy << 1) << 8) | ((ox << 1) + 1)] = 65;
      } else {
        world.height[((oy << 1) << 8) | (ox << 1)] = 17;
      }
    }
  }
  const mission = {
    id: 'SYNTH/GOD', title: 'God Mode Stress Gauntlet',
    difficulty: 700, groundLaserType: 6, hangarCapacity: 0, shipLaunchGround: 1, defenceTimer: 0,
    start: [128, 134, 2.5, 0], ground: [],
  };
  const perf = {
    engine: 5, control: 5, shields: 2, // 64 shields (new-game shield cap), upgraded stats/ammo to detect any downgrade
    weapons: [5, 40, 40, 20, 200, 20, 20, 10, 0, 0, 0, 0, 0],
  };
  const startPerf = JSON.stringify(perf);
  const game = new SF.Game(world, { perf, god: godEnabled, mission: null });
  // Override combat rates to the 700-difficulty gauntlet (without activating mission mode)
  game.combat.groundLaserRate = (700 * 800) >> 10;
  game.combat.groundSamRate = (700 * 650) >> 12;
  game.combat.groundLaserType = 6;
  game.combat.defenceTimer = 0;

  const ship = game.ship;
  ship.god = godEnabled;
  const ctrl = new SF.PlayerControls();
  const TICKS = 15000; // 10 minutes at 25 Hz

  let deaths = 0, gameOvers = 0, downgrades = 0, downgradeRolls = 0;
  let laserHits = 0, missileHits = 0, hillBounces = 0, minShields = ship.shields;

  const down = new Set(['ShiftLeft']);
  const fakeInput = { isDown: (c) => down.has(c) };
  for (let t = 0; t < TICKS; t++) {
    // Fly real ship_control passes back and forth across the gun/SAM battery at low altitude
    down.clear();
    down.add('ShiftLeft');
    if (ship.shields > 0) {
      const dx = SF.wrapDelta(128 - ship.x), dy = SF.wrapDelta(128 - ship.y);
      const dist = Math.hypot(dx, dy);
      if (dist > 14) {
        // Turn smoothly back toward the battery centre using rudder + bank
        const want = SF.findRotation(Math.round(dx * 1024), Math.round(-dy * 1024));
        const err = SF.rotDelta(want - ship.x_rot);
        if (err > 8000) { down.add('ArrowRight'); down.add('KeyE'); }
        else if (err < -8000) { down.add('ArrowLeft'); down.add('KeyQ'); }
      }
      const gh = world.findHeight(ship.x, ship.y) / 8;
      const targetZ = (t % 400 < 25) ? gh + 0.1 : gh + 1.6; // periodic low dive to test hill scrapes too
      if (ship.z > targetZ + 0.4) down.add('ArrowUp');
      else if (ship.z < targetZ - 0.2) down.add('ArrowDown');
    }
    ctrl.update(fakeInput);
    game.tick(ctrl, {});
    if (ship.shields < minShields) minShields = ship.shields;

    for (const e of ship.events) {
      if (e.type === 'downgrade') downgrades++;
      else if (e.type === 'downgradeRoll') downgradeRolls++;
      else if (e.type === 'dent') hillBounces++;
    }
    for (const e of game.combat.events) {
      if (e.type === 'playerDestroyed') deaths++;
      else if (e.type === 'newGame' || e.type === 'gameOver') gameOvers++;
      else if (e.type === 'laserHit' && e.player) laserHits++;
      else if (e.type === 'missileHit' && e.o && e.o.isPlayer) missileHits++;
    }
    // Re-equip upgraded stats after free-roam gameOver reset ONLY when god=false so we measure continuous rate,
    // while for god=true we leave perf untouched so startPerf comparison detects any stat loss.
    ship.events.length = 0;
    game.lasers.events.length = 0;
    game.destr.events.length = 0;
    game.bonus.events.length = 0;
    game.arsenal.events.length = 0;
    game.combat.events.length = 0;
  }

  const endPerf = JSON.stringify(ship.perf);
  return {
    god: godEnabled,
    ticks: TICKS,
    minutes: TICKS / (25 * 60),
    laserHits,
    missileHits,
    hillBounces,
    deaths,
    gameOvers,
    downgrades,
    downgradeRolls,
    minShields,
    perfIntact: startPerf === endPerf,
    endShieldLv: ship.perf.shields,
    endLaserLv: ship.perf.weapons[0],
  };
}

// ---- Benchmark B: Swept Hit Detection vs Tunnelling on Thin Static Boxes & Fast Crossing Craft ----
function benchSweptHits(sweptEnabled) {
  const ctx = bootSim(['ACADEMY1_M_09M_09']);
  const SF = ctx.SF;
  SF.combatOptions.sweptHits = !!sweptEnabled;
  const P24 = 16777216;

  // 1) 200 shots at thin static structures (EL_LINK1 id 20: 0.25-cell thin wall; EL_PIPE1 id 32; EL_GUN1 id 1)
  //    from a boosting fighter (speed 5200 -> laser steps ~2.27 cells/frame) across 200 sub-cell phase offsets.
  let staticHits = 0, staticTunnelled = 0;
  const types = [20, 32, 1, 4]; // LINK1, PIPE1, GUN1, SAM_BASE1
  for (let i = 0; i < 200; i++) {
    const rec = {
      name: 'THIN', graphics: 'EARTH',
      H_MAP: Buffer.alloc(65536, 17).toString('base64'),
      P_MAP: Buffer.alloc(16384, 0).toString('base64'),
      S_MAP: Buffer.alloc(65536, 8).toString('base64'),
    };
    const world = new SF.World(rec);
    const ox = 64, oy = 60, grid = (oy << 7) | ox;
    const objType = types[i % types.length];
    world.poly[grid] = objType;
    const game = new SF.Game(world, { turret: true });
    // Re-ensure our target cell wasn't overwritten by random cloud and reset high HP
    world.poly[grid] = objType;
    game.destr.collision[grid] = 200;
    const r = game.destr.rec(objType);
    const box = r.boxes[0];
    // Aim straight through the centre of box[0] along -y at 200 evenly-spaced phase distances
    const cx = (ox * 33554432 + ((box[4] + box[7]) >> 1)) >>> 0;
    const cy = (oy * 33554432 + ((box[5] + box[8]) >> 1)) >>> 0;
    const cz = ((box[6] + box[9]) >> 1) | 0;
    const shipYv = -Math.round(1.25 * P24); // speed ~5120 heading 0 (-y) -> total laser step 2.25 cells/tick
    const phase = Math.round(((i / 200) * 2.25 + 1.1) * P24);
    game.lasers.clear();
    game.lasers.add(cx, (cy + phase) >>> 0, cz, 0, shipYv, 0, 0, 0, 4, SF.PLAYER_REF, 0);
    let hitObj = false;
    for (let f = 0; f < 6 && !hitObj; f++) {
      game.lasers.events.length = 0;
      game.lasers.update(world, game.laserHooks);
      if (game.lasers.events.some((e) => e.type === 'object' && e.obj === grid)) hitObj = true;
    }
    if (hitObj) staticHits++; else staticTunnelled++;
  }

  // 2) 100 ATG missiles diving at high speed (1.5 cells/tick) onto thin structures (EL_LINK1 & EL_PIPE1) across 100 phases
  let missileHits = 0, missileTunnelled = 0;
  for (let i = 0; i < 100; i++) {
    const rec = {
      name: 'THIN_M', graphics: 'EARTH',
      H_MAP: Buffer.alloc(65536, 17).toString('base64'),
      P_MAP: Buffer.alloc(16384, 0).toString('base64'),
      S_MAP: Buffer.alloc(65536, 8).toString('base64'),
    };
    const world = new SF.World(rec);
    const ox = 64, oy = 60, grid = (oy << 7) | ox;
    const objType = (i & 1) ? 20 : 32;
    world.poly[grid] = objType;
    const game = new SF.Game(world, { turret: true });
    world.poly[grid] = objType;
    game.destr.collision[grid] = 200;
    const box = game.destr.rec(objType).boxes[0];
    const cx = (ox * 33554432 + ((box[4] + box[7]) >> 1)) >>> 0;
    const cy = (oy * 33554432 + ((box[5] + box[8]) >> 1)) >>> 0;
    const cz = ((box[6] + box[9]) >> 1) | 0;
    const phase = Math.round(((i / 100) * 1.5 + 0.8) * P24);
    const m = SF.blankEntry(SF.WEAPON_TYPE.AIR_TO_GROUND);
    m.x = cx; m.y = (cy + phase) >>> 0; m.z = cz;
    m.px = m.x; m.py = m.y; m.pz = m.z;
    m.xr = 0; m.yr = 0; m.speed = 6000;
    m.gx = cx; m.gy = cy; m.gz = cz;
    m.shields = 20; m.owner = game.proxy; m.collisionSize = 1 << 22;
    game.ships.add(m, m.x | 0);
    let hitObj = false;
    for (let f = 0; f < 6 && !hitObj; f++) {
      game.arsenal.events.length = 0;
      game.arsenal.airToAirControl(m);
      if (game.arsenal.events.some((e) => e.type === 'impact' && e.obj === grid)) hitObj = true;
      if (m.shields <= 0) break;
    }
    if (hitObj) missileHits++; else missileTunnelled++;
  }

  // 3) 100 head-on laser-vs-incoming-SAM intercept shots (closing speed 3.5 cells/tick vs 0.5-cell SAM catchment)
  let airIntercepts = 0, airTunnelled = 0;
  {
    const rec = {
      name: 'AIR', graphics: 'EARTH',
      H_MAP: Buffer.alloc(65536, 17).toString('base64'),
      P_MAP: Buffer.alloc(16384, 0).toString('base64'),
      S_MAP: Buffer.alloc(65536, 8).toString('base64'),
    };
    const world = new SF.World(rec);
    const game = new SF.Game(world, { turret: true });
    for (let i = 0; i < 100; i++) {
      game.lasers.clear();
      const sam = SF.blankEntry(SF.WEAPON_TYPE.SAM_TO_AIR);
      sam.alive = true; sam.collisionSize = 1 << 22; sam.owner = 10;
      const baseX = 128 * P24, baseZ = 10 * P24;
      const phase = Math.round((i / 100) * 3.5 * P24);
      // SAM moved +1.5 cells in y this tick; laser moved -2.0 cells in y on exact same x/z line, crossing paths!
      sam.x = baseX; sam.px = baseX;
      sam.z = baseZ; sam.pz = baseZ;
      sam.py = (128 * P24 - Math.round(0.75 * P24)) >>> 0;
      sam.y = (sam.py + Math.round(1.5 * P24)) >>> 0;
      const L = {
        x: baseX, px: baseX, z: baseZ, pz: baseZ,
        py: (sam.py + phase) >>> 0,
        y: (sam.py + phase - Math.round(2.0 * P24)) >>> 0,
        type: 4, counter: 20, owner: SF.PLAYER_REF, beam: false,
      };
      // Only count cases where their relative segment actually crossed y_sam(t) == y_laser(t) during t in [0, 1]
      const r0 = (L.py - sam.py) | 0, r1 = (L.y - sam.y) | 0;
      if (!((r0 >= -(1 << 22) && r1 <= (1 << 22)) || (r1 >= -(1 << 22) && r0 <= (1 << 22)))) continue;
      game.lasers.items.push(L);
      const hits = game.combat.armcol([sam]);
      if (hits.length > 0) airIntercepts++; else airTunnelled++;
    }
  }

  SF.combatOptions.sweptHits = false;
  return {
    sweptHits: sweptEnabled,
    thinStatic200: { hits: staticHits, tunnelled: staticTunnelled, tunnelPct: +(staticTunnelled / 2).toFixed(1) },
    atgThin100: { hits: missileHits, tunnelled: missileTunnelled, tunnelPct: missileTunnelled },
    samIntercept100: { hits: airIntercepts, tunnelled: airTunnelled, tunnelPct: airTunnelled },
  };
}

// ---- Benchmark C: Fitted Player Hitbox (gun-line strafe hits, vertical phantom hits, wingtip rams & knife-edge gap) ----
function benchHitbox(fittedEnabled, scale) {
  const ctx = bootSim(['ACADEMY1_M_09M_09']);
  const SF = ctx.SF;
  SF.powerOn = true;
  SF.podShieldAdder = 7;
  SF.groundState.laserCounter = 0;
  SF.groundState.missileCounter = 0;
  SF.groundState.hangarCounter = 0;
  SF.groundState.podCounter = 0;
  SF.Destruction.cache = null;

  SF.combatOptions.fittedHitbox = !!fittedEnabled;
  SF.combatOptions.hitboxScale = scale || 1;
  const P24 = 16777216;

  // 1) Live gun-alley strafe: 3,000 frames (2 min) flying repeated low passes down a dense 20-gun corridor
  //    at difficulty 650 (god mode on so the trajectory is identical and every laser hit on the player is counted).
  const world = new SF.World(ctx.SF_MAPS.ACADEMY1_M_09M_09);
  for (let oy = 56; oy <= 65; oy++) {
    world.poly[(oy << 7) | 62] = 3; // left gun row (x = 124)
    world.poly[(oy << 7) | 66] = 3; // right gun row (x = 132)
    world.height[((oy << 1) << 8) | 124] = 17;
    world.height[((oy << 1) << 8) | 132] = 17;
  }
  const perf = { engine: 4, control: 4, shields: 7, weapons: [4, 20, 20, 10, 100, 10, 10, 5, 0, 0, 0, 0, 0] };
  const game = new SF.Game(world, { perf, god: true });
  game.combat.groundLaserRate = (650 * 800) >> 10;
  game.combat.groundLaserType = 5;
  game.combat.defenceTimer = 0;
  const ship = game.ship;
  const ctrl = new SF.PlayerControls();
  let strafeLaserHits = 0;
  for (let t = 0; t < 3000; t++) {
    const phase = (t % 200) / 200;
    ship.x = 128 + Math.sin(t * 0.09) * 1.4;
    ship.y = 134 - phase * 24;
    ship.z = Math.max(world.findHeight(ship.x, ship.y) / 8 + 1.1, 1.6) + Math.sin(t * 0.21) * 0.28;
    ship.x_rot = 0;
    ship.y_rot = 0;
    ship.z_rot = Math.round(Math.sin(t * 0.11) * 28000) & SF.ROT_LIMIT;
    ship.x_dir = 0; ship.y_dir = 0;
    ship.speed = 2400;
    ship.calcVelocity();
    game.tick(ctrl, {});
    for (const e of game.combat.events) if (e.type === 'laserHit' && e.player) strafeLaserHits++;
    ship.events.length = 0;
    game.combat.events.length = 0;
    game.lasers.events.length = 0;
  }

  // 2) Vertical silhouette grid test: 100 laser shots passing at dz in [-0.245, +0.245] cells above/below level fighter
  //    (true model height is +-0.050 cells; shots outside +-0.050 visually miss the canopy and belly).
  let verticalGridHits = 0, phantomVerticalHits = 0;
  for (let i = 0; i < 100; i++) {
    const dz = -0.245 + (i / 99) * 0.49;
    game.lasers.clear();
    ship.x = 128; ship.y = 128; ship.z = 10;
    ship.x_rot = 0; ship.y_rot = 0; ship.z_rot = 0;
    ship.savePrev();
    const L = {
      x: game.proxy.x, y: game.proxy.y, z: (game.proxy.z + Math.round(dz * P24)) | 0,
      px: game.proxy.x, py: game.proxy.y, pz: (game.proxy.z + Math.round(dz * P24)) | 0,
      type: 3, counter: 10, owner: 1, beam: false,
    };
    game.lasers.items.push(L);
    const hits = game.combat.armcol([game.proxy]);
    if (hits.length > 0) {
      verticalGridHits++;
      if (Math.abs(dz) > 0.055 * (scale || 1)) phantomVerticalHits++;
    }
  }

  // 3) Wingtip building clip vs 90-deg knife-edge bank past T_OFFICE's upper spire (boxes[1], half-width 0.499 cells, z 8..9 cells):
  //    Centre flies parallel to the spire's X face with 0.115 cells clearance (wingtip span = 0.166 cells at scale 1,
  //    0.107 cells at SMALL scale 0.642).
  const testWingPass = (roll90) => {
    const flatRec = {
      name: 'WING', graphics: 'EARTH',
      H_MAP: Buffer.alloc(65536, 17).toString('base64'),
      P_MAP: Buffer.alloc(16384, 0).toString('base64'),
      S_MAP: Buffer.alloc(65536, 8).toString('base64'),
    };
    const w2 = new SF.World(flatRec);
    const ox = 64, oy = 64, g2 = (oy << 7) | ox;
    w2.poly[g2] = 13; // T_OFFICE tall tower
    const gm = new SF.Game(w2, { turret: false, god: true });
    w2.poly[g2] = 13; gm.destr.collision[g2] = 250;
    const spire = gm.destr.rec(13).boxes[1]; // upper spire: x in [-0.499, +0.499] cells, z in [7.98, 9.04] cells
    const edgeX = (ox * 33554432 + spire[7]) / P24;
    const sh2 = gm.ship;
    sh2.events.length = 0;
    sh2.x = edgeX + 0.115;
    sh2.y = 128.05;
    sh2.z = 8.5;
    sh2.x_rot = roll90 ? 4096 : 0;
    sh2.y_rot = 0;
    sh2.z_rot = roll90 ? 256 * 1024 : 0;
    sh2.x_dir = 0; sh2.y_dir = 0; sh2.speed = 256;
    sh2.savePrev();
    sh2.shipControl(new SF.PlayerControls());
    return sh2.events.some((e) => e.type === 'ram');
  };
  const wingLevelRam = testWingPass(false);
  const wingKnifeEdgeRam = testWingPass(true);

  SF.combatOptions.fittedHitbox = false;
  SF.combatOptions.hitboxScale = 1;
  return {
    fittedHitbox: fittedEnabled,
    scale: scale || 1,
    strafeLaserHits,
    verticalGrid100Hits: verticalGridHits,
    phantomVerticalHits,
    wingLevelRam,
    wingKnifeEdgeRam,
  };
}

// ---- Benchmark D: Flight-Feel Options inside ship_control (fineControl, agileTurn, highGrip, softBounce) ----
function benchFlight(opts) {
  const ctx = bootSim(['EARTH1_E_11E_11']);
  const SF = ctx.SF;
  Object.assign(SF.flightOptions, { fineControl: false, agileTurn: false, highGrip: false, softBounce: false }, opts || {});
  const DEG = (1 << 20) / 360;
  const flatRec = {
    name: 'FLAT', graphics: 'EARTH',
    H_MAP: Buffer.alloc(65536, 17).toString('base64'),
    P_MAP: Buffer.alloc(16384, 0).toString('base64'),
    S_MAP: Buffer.alloc(65536, 8).toString('base64'),
  };
  const flat = new SF.World(flatRec);

  // 1) Micro-aim test: tiny pitch input (ctrl.y = 8 out of 1024) for 50 frames at speed 3200, control 3
  let microPitchDeg = 0, idleSnapDeg = 0;
  {
    const s = new SF.Ship(flat, { engine: 3, control: 3, shields: 3 });
    s.spawn(128, 128, 30); s.speed = 3200;
    const c = new SF.PlayerControls();
    for (let f = 0; f < 50; f++) { c.y = 8; s.speed = 3200; s.tick(c); }
    microPitchDeg = +(SF.rotDelta(s.y_rot) / DEG).toFixed(3);

    const s2 = new SF.Ship(flat, { engine: 3, control: 3, shields: 3 });
    s2.spawn(128, 128, 30); s2.x_rot = 500; s2.x_dir = 500;
    s2.tick(new SF.PlayerControls());
    idleSnapDeg = +(Math.abs(SF.rotDelta(s2.x_rot - 500)) / DEG).toFixed(3);
  }

  // 2) Turn radius (cells) and frames for a 180-deg coordinated turn (full bank + pitch/rudder) at 3 speeds (1024, 2400, 4800)
  const turnAtSpeed = (spd, ctlLv) => {
    const s = new SF.Ship(flat, { engine: 5, control: ctlLv, shields: 3 });
    s.spawn(128, 128, 40); s.speed = spd;
    // Pre-establish 45-deg right bank + rudder turn
    s.z_rot = (-128 * 1024) & SF.ROT_LIMIT;
    const c = new SF.PlayerControls();
    let turned = 0, prevH = s.x_rot, frames = 0, maxDx = 0;
    while (turned < 512 * 1024 && frames < 600) {
      c.x = 0; c.y = 512; c.z = -512; // coordinated banked turn
      s.speed = spd; // hold test speed constant to measure pure geometric turn radius at `spd`
      s.z_rot = (-128 * 1024) & SF.ROT_LIMIT;
      s.tick(c);
      turned += Math.abs(SF.rotDelta(s.x_rot - prevH));
      prevH = s.x_rot;
      maxDx = Math.max(maxDx, Math.abs(SF.wrapDelta(s.x - 128)));
      frames++;
    }
    return { frames180: frames, radiusCells: +(maxDx * 0.5).toFixed(2) };
  };
  const turn1024 = turnAtSpeed(1024, 0); // start-of-game control=0
  const turn2400 = turnAtSpeed(2400, 3);
  const turn4800 = turnAtSpeed(4800, 3);

  // 3) Sideslip lag (deg between nose y_rot and velocity y_dir during a sharp pitch pull-up) & speed retained in a hard climbing turn
  let peakSlipDeg = 0, climbTurnEndSpeed = 0;
  {
    const s = new SF.Ship(flat, { engine: 3, control: 3, shields: 3 });
    s.spawn(128, 128, 25); s.speed = 4096;
    const c = new SF.PlayerControls();
    for (let f = 0; f < 40; f++) {
      c.x = -900; c.y = 900; c.thrust = 1024;
      s.tick(c);
      const slip = Math.abs(SF.rotDelta(s.y_rot - s.y_dir)) / DEG;
      if (slip > peakSlipDeg) peakSlipDeg = slip;
    }
    climbTurnEndSpeed = s.speed;
  }

  // 4) Hill-bounce recovery frames (SLIGHT and VERY_BAD) & ground-hit damage parity (Correction 3: original ground damage kept)
  let slightLockFrames = 0, veryBadLockFrames = 0, steepSurvived = 0, mediumHillDamage = 0;
  {
    const countLock = (lvl, cnt) => {
      SF.rng.init();
      const s = new SF.Ship(flat, { engine: 3, control: 3, shields: 3 });
      s.spawn(128, 128, 40);
      s.damage = 256 + lvl; s.damage_counter = cnt;
      let locked = 0;
      const c = new SF.PlayerControls();
      for (let f = 0; f < 260; f++) { s.tick(c); if (s.damage & 256) locked++; }
      return locked;
    };
    slightLockFrames = countLock(SF.DAMAGE.SLIGHT, 30);
    veryBadLockFrames = countLock(SF.DAMAGE.VERY_BAD, 90);

    // 63-deg steep wall (from flight_test.js), 10 impacts at speeds 1600..4300 with new-game shields=2 (64 energy)
    const wallH = new Uint8Array(65536);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      wallH[y * 256 + x] = (y > 60 && y < 90) ? 17 + Math.min(200, Math.min(y - 60, 90 - y) * 16) : 17;
    }
    const wallB64 = Buffer.from(wallH).toString('base64');
    const wall = new SF.World({ name: 'WALL', graphics: 'EARTH', H_MAP: wallB64, P_MAP: flatRec.P_MAP, S_MAP: flatRec.S_MAP });
    for (let k = 0; k < 10; k++) {
      const s = new SF.Ship(wall, { engine: 4, control: 3, shields: 2 });
      s.spawn(100, 95, 1.2);
      s.z = 1.5; s.speed = 1600 + k * 300;
      const c = new SF.PlayerControls();
      let hit = false, dead = false;
      for (let f = 0; f < 80; f++) {
        c.thrust = 1024;
        s.tick(c);
        const dent = s.events.find((e) => e.type === 'dent');
        if (dent) { hit = true; if (k === 2 && mediumHillDamage === 0) mediumHillDamage = dent.damage; }
        s.events.length = 0;
        if (s.shields <= 0) { dead = true; break; }
      }
      if (hit && !dead) steepSurvived++;
    }
  }

  Object.assign(SF.flightOptions, { fineControl: false, agileTurn: false, highGrip: false, softBounce: false });
  return {
    opts: opts || {},
    microPitchDeg,
    idleSnapDeg,
    turn1024_ctl0: turn1024,
    turn2400_ctl3: turn2400,
    turn4800_ctl3: turn4800,
    peakSlipDeg: +peakSlipDeg.toFixed(2),
    climbTurnEndSpeed,
    slightLockFrames,
    veryBadLockFrames,
    steepSurvivedOf10: steepSurvived,
    wallImpactDmgAt2200: mediumHillDamage,
  };
}

// ===================================================================================================================
// (e) HUD Gameplay Cues Benchmark:
//     - Laser lead pipper accuracy vs actual laser impact (20 shots across varied headings/pitches/speeds on ACADEMY1)
//     - Mega Bomb ballistic CCIP accuracy vs actual megaBombControl impact (20 drops across varied altitudes/speeds)
//     - Strict sim invariance check (SF.rng, destr.bonusRef, world.digCalls)
// ===================================================================================================================
function benchHud(swept) {
  const ctx = bootSim(['ACADEMY1_M_09M_09']);
  const SF = ctx.SF;
  const P24 = 16777216;
  SF.combatOptions.sweptHits = !!swept;

  let bombDrops = 0, bombMaxErrCells = 0, bombSumErrCells = 0;
  let laserShots = 0, laserMaxErrCells = 0, laserSumErrCells = 0;
  let invariantOk = true;

  for (let i = 0; i < 20; i++) {
    const w = new SF.World(ctx.SF_MAPS.ACADEMY1_M_09M_09);
    const g = new SF.Game(w, { god: true });
    const sh = g.ship;
    sh.x = 60 + i * 6; sh.y = 80 + (i % 5) * 14; sh.z = 4.5 + (i % 4) * 2.2;
    sh.x_rot = (i * 47000) & SF.ROT_LIMIT;
    sh.y_rot = (-28000 - (i % 4) * 9000) & SF.ROT_LIMIT;
    sh.x_dir = sh.x_rot; sh.y_dir = sh.y_rot; sh.z_rot = 0;
    sh.speed = 1400 + (i % 5) * 650;
    // Set velocity consistent with ship_control
    const s = SF.sinT, c = SF.cosT, xr = sh.x_rot >> 10, yr = sh.y_rot >> 10;
    sh.x_vel = -Math.imul((s(xr) * c(yr)) >> 12, sh.speed) | 0;
    sh.y_vel = -Math.imul((c(xr) * c(yr)) >> 12, sh.speed) | 0;
    sh.z_vel = Math.imul(s(yr), sh.speed) | 0;
    sh.savePrev();

    // Verify invariance of probe
    g.destr.bonusRef = 91;
    const rng1 = SF.rng.s1, rng2 = SF.rng.s2, digs0 = w.digCalls;
    const seg = { x: 0, y: 0, z: 0, t: 0 };

    // 1) Mega Bomb CCIP prediction
    let bx = SF.toFixed24(sh.x), by = SF.toFixed24(sh.y), bz = Math.round(sh.z * P24);
    let bvx = (sh.x_vel + (sh.x_vel >> 1)) | 0, bvy = (sh.y_vel + (sh.y_vel >> 1)) | 0, bvz = (sh.z_vel + (sh.z_vel >> 1)) | 0;
    let predB = null;
    for (let f = 0; f < 160; f++) {
      const nx = (bx + bvx) >>> 0, ny = (by + bvy) >>> 0, nz = (bz + bvz) | 0;
      bvx -= bvx >> 7; bvy -= bvy >> 7; bvz -= bvz >> 7; bvz -= 1 << 17;
      if (w.checkSegment(bx, by, bz, nx, ny, nz, seg, true) !== 0) {
        predB = { x: seg.x / P24, y: seg.y / P24 };
        break;
      }
      bx = nx; by = ny; bz = nz;
    }

    // 2) Laser pipper prediction
    const xd = (s(xr) * c(yr)) >> 12, yd = (c(xr) * c(yr)) >> 12, zd = s(yr);
    const lvx = (sh.x_vel - (xd << 12)) | 0, lvy = (sh.y_vel - (yd << 12)) | 0, lvz = (sh.z_vel + (zd << 12)) | 0;
    let lx0 = SF.toFixed24(sh.x), ly0 = SF.toFixed24(sh.y), lz0 = Math.round(sh.z * P24), predL = null;
    for (let step = 0; step < 12; step++) {
      const lx1 = (lx0 + Math.imul(lvx, 3)) >>> 0, ly1 = (ly0 + Math.imul(lvy, 3)) >>> 0, lz1 = (lz0 + Math.imul(lvz, 3)) | 0;
      if (w.checkSegment(lx0, ly0, lz0, lx1, ly1, lz1, seg, true) !== 0) {
        predL = { x: seg.x / P24, y: seg.y / P24 };
        break;
      }
      lx0 = lx1; ly0 = ly1; lz0 = lz1;
    }

    if (SF.rng.s1 !== rng1 || SF.rng.s2 !== rng2 || g.destr.bonusRef !== 91 || w.digCalls !== digs0) invariantOk = false;

    // Actual Mega Bomb drop
    const b = g.arsenal.addMegaBomb(g.proxy);
    g.arsenal.events.length = 0;
    let actB = null;
    for (let f = 0; f < 160 && b.shields > 0; f++) {
      g.arsenal.megaBombControl(b);
      const imp = g.arsenal.events.find((e) => e.type === 'impact');
      if (imp) { actB = { x: imp.e.x / P24, y: imp.e.y / P24 }; break; }
      g.arsenal.events.length = 0;
    }
    if (predB && actB) {
      const err = Math.hypot(SF.wrapDelta(predB.x - actB.x), SF.wrapDelta(predB.y - actB.y));
      bombDrops++;
      bombSumErrCells += err;
      if (err > bombMaxErrCells) bombMaxErrCells = err;
    }

    // Actual nose laser shot from ship origin (matching centreline laser pipper)
    const wL = new SF.World(ctx.SF_MAPS.ACADEMY1_M_09M_09);
    const gL = new SF.Game(wL, { god: true });
    gL.lasers.clear();
    gL.lasers.add(SF.toFixed24(sh.x), SF.toFixed24(sh.y), Math.round(sh.z * P24),
      sh.x_vel, sh.y_vel, sh.z_vel, sh.x_rot, sh.y_rot, 2, SF.PLAYER_REF, 0);
    let actL = null;
    for (let f = 0; f < 36 && gL.lasers.count > 0; f++) {
      gL.lasers.events.length = 0;
      gL.lasers.update(wL, gL.laserHooks);
      const imp = gL.lasers.events.find((e) => e.type === 'ground' || e.type === 'object');
      if (imp) { actL = { x: imp.x / P24, y: imp.y / P24 }; break; }
    }
    if (predL && actL) {
      const err = Math.hypot(SF.wrapDelta(predL.x - actL.x), SF.wrapDelta(predL.y - actL.y));
      laserShots++;
      laserSumErrCells += err;
      if (err > laserMaxErrCells) laserMaxErrCells = err;
    }
  }

  SF.combatOptions.sweptHits = false;
  return {
    sweptHits: !!swept,
    invariantOk,
    bombDrops,
    bombMeanErrCells: +(bombSumErrCells / Math.max(1, bombDrops)).toFixed(4),
    bombMaxErrCells: +bombMaxErrCells.toFixed(4),
    laserShots,
    laserMeanErrCells: +(laserSumErrCells / Math.max(1, laserShots)).toFixed(4),
    laserMaxErrCells: +laserMaxErrCells.toFixed(4),
  };
}

// ===================================================================================================================
// (f) Wings Auto-Level & Unassisted Terrain Dive Benchmark (Correction 2 — SF.assistOptions.autoLevel):
//     1) Roll recovery frames from a 45-deg bank when stick keys are idle (nose pitch stays untouched).
//     2) 40 seeded dives (20 on EARTH1_E_11E_11, 20 on ICE_MININGST) toward hills/mountains in CLASSIC vs MODERN:
//        verifies nothing steers away from terrain and both presets hit the ground closely.
// ===================================================================================================================
function benchAssist(modernPreset) {
  const ctx = bootSim(['EARTH1_E_11E_11', 'ICE_MININGST']);
  const SF = ctx.SF, DEG = 180 / Math.PI;
  SF.applyGameplayPreset(modernPreset ? 'modern' : 'original');
  const assist = new SF.FlightAssist();
  const idle = { isDown: () => false };
  const shiftHeld = { isDown: (k) => k === 'ShiftLeft' };

  // 1) Wings roll leveling from 45 deg bank while pitched -12 deg down: measure frames to <2 deg roll & pitch drift
  const flat = new SF.World({
    name: 'FLAT_LVL', graphics: 'EARTH',
    H_MAP: Buffer.alloc(65536, 17).toString('base64'),
    P_MAP: Buffer.alloc(16384, 0).toString('base64'),
    S_MAP: Buffer.alloc(65536, 8).toString('base64'),
  });
  const sLvl = new SF.Ship(flat, { engine: 2, control: 3, shields: 2 });
  sLvl.spawn(128, 128, 35);
  sLvl.z_rot = Math.round((45 / 360) * SF.ROT);
  const p0 = (-Math.round((12 / 360) * SF.ROT)) & SF.ROT_LIMIT;
  sLvl.y_rot = p0; sLvl.y_dir = p0; sLvl.speed = 2400;
  const ctlLvl = new SF.PlayerControls();
  let rollLevelFrames = 120;
  for (let f = 1; f <= 120; f++) {
    ctlLvl.update(idle);
    assist.update(ctlLvl, idle, sLvl, flat, {});
    sLvl.tick(ctlLvl);
    const rollDeg = Math.abs(SF.rotDelta(sLvl.z_rot)) * 360 / SF.ROT;
    if (rollDeg < 2.0 && rollLevelFrames === 120) rollLevelFrames = f;
  }
  const endRollDeg = +(Math.abs(SF.rotDelta(sLvl.z_rot)) * 360 / SF.ROT).toFixed(2);
  const pitchChangeDeg = +((SF.rotDelta(sLvl.y_rot - p0)) * 360 / SF.ROT).toFixed(3);

  // 2) 40 seeded dives (20 on EARTH1_E_11E_11, 20 on ICE_MININGST) into terrain (half keyboard, half mouse)
  let rng = 0x51f15e;
  const nextRand = () => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return rng / 4294967296; };
  const maps = ['EARTH1_E_11E_11', 'ICE_MININGST'];
  let groundHits = 0, keyboardHits = 0, mouseHits = 0, ctrlYTouches = 0;
  for (let i = 0; i < 40; i++) {
    const mapName = maps[i < 20 ? 0 : 1];
    const w = new SF.World(ctx.SF_MAPS[mapName]);
    const g = new SF.Game(w, { god: false, perf: SF.resetPerformance() });
    const sh = g.ship;
    const sx = 24 + nextRand() * 208, sy = 24 + nextRand() * 208;
    const gh = w.findHeight(sx, sy) / 8;
    sh.x = sx; sh.y = sy; sh.z = gh + 3.0 + nextRand() * 3.5;
    sh.x_rot = Math.floor(nextRand() * SF.ROT) & SF.ROT_LIMIT;
    const diveDeg = 3 + nextRand() * 19; // -3..-22 deg shallow-to-steep dives across hills and valleys
    sh.y_rot = (-Math.round((diveDeg / 360) * SF.ROT)) & SF.ROT_LIMIT;
    sh.z_rot = Math.round(((nextRand() - 0.5) * 70 / 360) * SF.ROT) & SF.ROT_LIMIT;
    sh.x_dir = sh.x_rot; sh.y_dir = sh.y_rot;
    sh.speed = 2200; sh.calcVelocity(); sh.savePrev();

    const useMouse = (i & 1) === 1;
    const mf = new SF.MouseFlight();
    if (useMouse) mf.engage(sh, true);
    const ctrl = new SF.PlayerControls();
    let hit = false;
    for (let f = 1; f <= 160; f++) {
      ctrl.update(shiftHeld);
      if (useMouse) mf.update(ctrl, shiftHeld, sh);
      const yBefore = ctrl.y, pBefore = mf.p;
      assist.update(ctrl, shiftHeld, sh, w, { mouse: mf });
      if (ctrl.y !== yBefore || mf.p !== pBefore) ctrlYTouches++;
      g.tick(ctrl);
      if (sh.events.some((e) => e.type === 'dent') || sh.shields <= 0 || g.proxy.suspended) { hit = true; break; }
      sh.events.length = 0;
    }
    if (hit) {
      groundHits++;
      if (useMouse) mouseHits++; else keyboardHits++;
    }
  }

  SF.applyGameplayPreset('original');
  return {
    preset: modernPreset ? 'modern' : 'original',
    rollLevelFramesFrom45Deg: rollLevelFrames,
    endRollDeg,
    pitchChangeDeg,
    divesTotal: 40,
    groundHitsOf40: groundHits,
    keyboardHitsOf20: keyboardHits,
    mouseHitsOf20: mouseHits,
    assistPitchOrAimTouches: ctrlYTouches,
  };
}

// ===================================================================================================================
// (g) Predictive Mouse & Pro-Stick Controls Benchmark (SF.controlOptions):
//     Step-aim settle frames (<0.5 deg), final error, and sinusoidally weaving target RMS tracking error across 3 speeds,
//     plus key-release stick centering frames (digital pad vs proStickPad).
// ===================================================================================================================
function benchControls(predictive, fineAndAgile) {
  const ctx = bootSim(['EARTH1_E_11E_11']);
  const SF = ctx.SF, DEG = 180 / Math.PI;
  SF.controlOptions.predictiveMouse = !!predictive;
  SF.flightOptions.fineControl = !!fineAndAgile;
  SF.flightOptions.agileTurn = !!fineAndAgile;

  const flatRec = {
    name: 'FLAT_CTL', graphics: 'EARTH',
    H_MAP: Buffer.alloc(65536, 17).toString('base64'),
    P_MAP: Buffer.alloc(16384, 0).toString('base64'),
    S_MAP: Buffer.alloc(65536, 8).toString('base64'),
  };
  const flat = new SF.World(flatRec);
  const idle = { isDown: () => false };

  const speeds = [600, 2400, 4200];
  const bySpeed = {};
  for (const spd of speeds) {
    // 1) 24-deg yaw + 12-deg pitch step response
    const s = new SF.Ship(flat, { engine: 3, control: 3, shields: 3 });
    s.spawn(128, 128, 40); s.speed = spd;
    const m = new SF.MouseFlight(), ctl = new SF.PlayerControls();
    m.engage(s, true);
    m.h += 24 / DEG; m.p += 12 / DEG;
    let settleFrame = 120, finalErr = 0;
    for (let f = 1; f <= 120; f++) {
      ctl.update(idle); m.update(ctl, idle, s); s.speed = spd; s.tick(ctl);
      const v = SF.aimVector(m.h, m.p, {}), b = SF.shipBasis(SF.rotToRad(s.x_rot), SF.rotToRad(s.y_rot), SF.rotToRad(s.z_rot), {});
      const err = Math.acos(Math.min(1, Math.max(-1, b.fx * v.x + b.fy * v.y + b.fz * v.z))) * DEG;
      if (err < 0.5 && settleFrame === 120) settleFrame = f;
      else if (err >= 0.5) settleFrame = 120; // must STAY settled inside 0.5 deg
      finalErr = err;
    }

    // 2) Weaving target tracking RMS error over 160 ticks
    const s2 = new SF.Ship(flat, { engine: 3, control: 3, shields: 3 });
    s2.spawn(128, 128, 40); s2.speed = spd;
    const m2 = new SF.MouseFlight(), ctl2 = new SF.PlayerControls();
    m2.engage(s2, true);
    let sqSum = 0;
    for (let f = 1; f <= 160; f++) {
      m2.h = Math.sin(f * 0.055) * (28 / DEG);
      m2.p = Math.sin(f * 0.08 + 0.6) * (14 / DEG);
      ctl2.update(idle); m2.update(ctl2, idle, s2); s2.speed = spd; s2.tick(ctl2);
      const v = SF.aimVector(m2.h, m2.p, {}), b = SF.shipBasis(SF.rotToRad(s2.x_rot), SF.rotToRad(s2.y_rot), SF.rotToRad(s2.z_rot), {});
      const err = Math.acos(Math.min(1, Math.max(-1, b.fx * v.x + b.fy * v.y + b.fz * v.z))) * DEG;
      sqSum += err * err;
    }
    bySpeed['spd' + spd] = {
      settleFrames05Deg: settleFrame,
      finalErrDeg: +finalErr.toFixed(3),
      trackingRmsDeg: +Math.sqrt(sqSum / 160).toFixed(2),
    };
  }

  // Digital pad vs Pro-Stick key-release centering frames from full 1024 roll
  SF.controlOptions.proStickPad = !!predictive;
  const c = new SF.PlayerControls(); c.x = 1024;
  let centerFrames = 0;
  while (c.x !== 0 && centerFrames < 80) { c.update(idle); centerFrames++; }

  SF.controlOptions.predictiveMouse = false;
  SF.controlOptions.proStickPad = false;
  SF.flightOptions.fineControl = false;
  SF.flightOptions.agileTurn = false;
  return { predictive: !!predictive, fineAndAgile: !!fineAndAgile, centerFramesFrom1024: centerFrames, ...bySpeed };
}

// ===================================================================================================================
// (h) Player Survivability Benchmark (god=false, 5-minute = 7,500-tick combat run on ACADEMY1 difficulty 350):
//     Measures deaths per 5 min, game overs, hits survived per death, and mean shields across Classic vs Modern.
// ===================================================================================================================
function benchSurvivability(cfg) {
  const ctx = bootSim(['ACADEMY1_M_09M_09']);
  const SF = ctx.SF;
  SF.powerOn = true;
  SF.podShieldAdder = 7;
  SF.groundState.laserCounter = 0;
  SF.groundState.missileCounter = 0;
  SF.groundState.hangarCounter = 0;
  SF.groundState.podCounter = 0;
  SF.Destruction.cache = null;

  SF.combatOptions.playerDamageScale = cfg.playerDamageScale || 1;
  SF.combatOptions.shieldRegenScale = cfg.shieldRegenScale || 1;
  SF.combatOptions.fixSurvivalBug = !!cfg.fixSurvivalBug;
  SF.combatOptions.fittedHitbox = !!cfg.fittedHitbox;

  const w = new SF.World(ctx.SF_MAPS.ACADEMY1_M_09M_09);
  const g = new SF.Game(w, { god: false, perf: SF.resetPerformance() });
  // Difficulty 350 (~mid-campaign intensity)
  g.combat.groundLaserRate = (350 * 800) >> 10;
  g.combat.groundSamRate = (350 * 650) >> 12;
  g.combat.defenceTimer = 0;

  const sh = g.ship, ctrl = new SF.PlayerControls();
  let deaths = 0, gameOvers = 0, laserHits = 0, missileHits = 0, lastSaves = 0, shieldAcc = 0;
  const TICKS = 7500; // 5 minutes at 25 Hz
  for (let f = 0; f < TICKS; f++) {
    if (!g.proxy.suspended && sh.shields > 0) {
      // Strafe pass in clear airspace along the ACADEMY1 row-27 (y=54) gun & SAM line (x=152..184, y=67..73, z=4.2)
      const ang = f * 0.022;
      sh.x = SF.wrap(168 + Math.sin(ang) * 16);
      sh.y = SF.wrap(70 + Math.cos(ang * 1.7) * 3);
      sh.z = Math.max(w.findHeight(sh.x, sh.y) / 8 + 2.2, 4.2);
      const vx = Math.cos(ang) * 16 * 0.022, vy = -Math.sin(ang * 1.7) * 3 * 0.022 * 1.7;
      sh.x_rot = Math.round(((Math.atan2(-vx, -vy) / (Math.PI * 2)) + 1) * SF.ROT) & SF.ROT_LIMIT;
      sh.y_rot = 0; sh.z_rot = (Math.round(Math.cos(ang) * 45000)) & SF.ROT_LIMIT;
      sh.x_dir = sh.x_rot; sh.y_dir = 0; sh.speed = 1800;
      sh.x_vel = Math.round(vx * 16777216); sh.y_vel = Math.round(vy * 16777216); sh.z_vel = 0;
    }
    g.tick(ctrl, { canSee: true });
    if (!g.proxy.suspended && sh.shields > 0) shieldAcc += sh.shields;
    for (const ev of g.combat.events) {
      if (ev.type === 'playerDestroyed') deaths++;
      else if (ev.type === 'gameOver') gameOvers++;
      else if (ev.type === 'laserHit' && ev.player) laserHits++;
      else if (ev.type === 'missileHit' && ev.o === g.proxy) missileHits++;
      else if (ev.type === 'survived') lastSaves++;
    }
    g.combat.events.length = 0;
    sh.events.length = 0;
    g.arsenal.events.length = 0;
    g.lasers.events.length = 0;
    g.destr.events.length = 0;
    g.bonus.events.length = 0;
  }

  Object.assign(SF.combatOptions, { playerDamageScale: 1, shieldRegenScale: 1, fixSurvivalBug: false, fittedHitbox: false });
  const totalHits = laserHits + missileHits;
  return {
    cfg,
    deathsPer5Min: deaths,
    gameOvers,
    laserHits,
    missileHits,
    lastStandSaves: lastSaves,
    hitsPerDeath: deaths > 0 ? +(totalHits / deaths).toFixed(1) : totalHits,
    meanShields: +(shieldAcc / TICKS).toFixed(1),
  };
}

// ===================================================================================================================
// (i) Player Missile Guidance Benchmark (SF.combatOptions.missileGuidance):
//     200 ATA launches against an evasive crossing/weaving aerial target at ranges 8..24 cells,
//     plus nearest-3 multi-target selection check (quirk #33).
// ===================================================================================================================
function benchMissiles(smart) {
  const ctx = bootSim(['EARTH1_E_11E_11']);
  const SF = ctx.SF, P24 = 16777216;
  const flatRec = {
    name: 'FLAT_MIS', graphics: 'EARTH',
    H_MAP: Buffer.alloc(65536, 17).toString('base64'),
    P_MAP: Buffer.alloc(16384, 0).toString('base64'),
    S_MAP: Buffer.alloc(65536, 8).toString('base64'),
  };
  SF.combatOptions.missileGuidance = !!smart;
  SF.combatOptions.sweptHits = !!smart;

  let hits = 0, totalFramesToHit = 0;
  const TRIALS = 200;
  for (let i = 0; i < TRIALS; i++) {
    const w = new SF.World(flatRec);
    const g = new SF.Game(w, { god: true });
    SF.rng.seed(1000 + i * 37, 2000 + i * 53);
    const sh = g.ship;
    sh.x = 128; sh.y = 140; sh.z = 12;
    sh.x_rot = ((i % 9 - 4) * 14000) & SF.ROT_LIMIT; // up to +-31 deg off-boresight launch
    sh.y_rot = 0; sh.z_rot = 0; sh.speed = 2400; sh.calcVelocity();

    // Crossing & weaving enemy craft 10..24 cells ahead
    const dist = 10 + (i % 8) * 2;
    const lat = ((i % 7) - 3) * 2.2;
    const tgt = SF.blankEntry(0x10);
    tgt.kind = 'enemy'; tgt.alive = true; tgt.shields = 100; tgt.collisionSize = 1 << 21; // 0.125-cell agile craft
    tgt.x = SF.toFixed24(128 + lat); tgt.y = SF.toFixed24(140 - dist); tgt.z = Math.round(12 * P24);
    tgt.px = tgt.x; tgt.py = tgt.y; tgt.pz = tgt.z;
    g.ships.add(tgt, tgt.x | 0);

    const src = g.combat.src(sh);
    const m = g.arsenal.addAirToAir(src, tgt);
    let hitFrame = -1;
    const dirSign = (i & 1) ? 1 : -1;
    for (let f = 1; f <= 125 && m && m.alive && m.shields > 0; f++) {
      // Evasive target crosses at ~0.72 cells/frame and weaves vertically/horizontally
      tgt.px = tgt.x; tgt.py = tgt.y; tgt.pz = tgt.z;
      const vx = Math.round(dirSign * (0.58 + 0.18 * Math.cos(f * 0.16)) * P24);
      const vy = Math.round((-0.22 + 0.25 * Math.sin(f * 0.14)) * P24);
      const vz = Math.round(0.24 * Math.sin(f * 0.19 + i) * P24);
      tgt.xv = vx; tgt.yv = vy; tgt.zv = vz;
      tgt.x = (tgt.x + vx) >>> 0; tgt.y = (tgt.y + vy) >>> 0; tgt.z = (tgt.z + vz) | 0;

      g.arsenal.airToAirControl(m);
      g.ships.resort();
      SF.shipCollisions(g.ships.items);
      if (m.hitBy === tgt || tgt.hitBy === m || tgt.shields < 100) { hitFrame = f; break; }
    }
    if (hitFrame > 0) { hits++; totalFramesToHit += hitFrame; }
  }

  SF.combatOptions.missileGuidance = false;
  SF.combatOptions.sweptHits = false;
  return {
    missileGuidance: !!smart,
    trials: TRIALS,
    hits,
    hitRatePct: +((hits / TRIALS) * 100).toFixed(1),
    meanFramesToHit: hits > 0 ? +(totalFramesToHit / hits).toFixed(1) : null,
  };
}

// ===================================================================================================================
// (j) Sticky Threat Lock-On Benchmark (SF.lockOptions.stickyLock):
//     300-frame banking/evading ATG attack pass over ACADEMY1 base (yaw weaving +-22 deg across clouds, rubble, guns).
//     Measures % of frames with a valid destructible/hostile lock, false cloud/rubble locks, and lock-drop count.
// ===================================================================================================================
function benchLock(sticky) {
  const ctx = bootSim(['ACADEMY1_M_09M_09']);
  const SF = ctx.SF, P24 = 16777216;
  SF.lockOptions.stickyLock = !!sticky;

  const w = new SF.World(ctx.SF_MAPS.ACADEMY1_M_09M_09);
  const g = new SF.Game(w, { god: true });
  // Place a cloud (60) and rubble (59, STATIC_EXPLODE_NOT on EARTH) right in front of the gun row at y=54
  w.poly[(29 << 7) | 84] = 60;
  w.poly[(28 << 7) | 85] = 43; // rubble id in EARTH set if recipe[3], else check via recipe
  for (let id = 1; id < 60; id++) {
    const r = g.destr.recipe(id);
    if (r && r[3]) { w.poly[(28 << 7) | 85] = id; break; }
  }

  const drawCam = new SF.DrawCamera(4710400);
  const ctrl = new SF.PlayerControls();
  ctrl.weapon = SF.WEAPON.ATG;
  let validFrames = 0, clutterFrames = 0, dropCount = 0, hadValid = false;
  const FRAMES = 300;
  for (let f = 0; f < FRAMES; f++) {
    const sh = g.ship;
    sh.x = 168 + Math.sin(f * 0.035) * 4;
    sh.y = 74 - (f % 100) * 0.12;
    sh.z = 4.2;
    // Weave nose +-22 deg (outside original 14 deg cone on half the sweep, inside 31 deg retention cone)
    sh.x_rot = (Math.round(Math.sin(f * 0.09) * 64000)) & SF.ROT_LIMIT;
    sh.y_rot = (-14000) & SF.ROT_LIMIT;
    sh.z_rot = (Math.round(Math.sin(f * 0.09) * 75000)) & SF.ROT_LIMIT;
    sh.x_dir = sh.x_rot; sh.y_dir = sh.y_rot; sh.speed = 1800;
    g.tick(ctrl);
    const v = drawCam.tick(sh, 'chase', false, null);
    g.lockPass(v);
    const t = g.proxy.target;
    if (typeof t === 'number' && t > 0) {
      const type = w.poly[t], rec = g.destr.recipe(type);
      if (type >= 60 || (rec && rec[3])) {
        clutterFrames++;
        if (hadValid) { dropCount++; hadValid = false; }
      } else {
        validFrames++;
        hadValid = true;
      }
    } else if (hadValid) {
      dropCount++;
      hadValid = false;
    }
  }

  SF.lockOptions.stickyLock = false;
  return {
    stickyLock: !!sticky,
    frames: FRAMES,
    validLockFrames: validFrames,
    validLockPct: +((validFrames / FRAMES) * 100).toFixed(1),
    clutterLockFrames: clutterFrames,
    lockDrops: dropCount,
  };
}

// ===================================================================================================================
// (k) 25 Hz Sim Tick CPU Cost Benchmark (Classic vs Full Modern Preset, 5,000 active combat ticks on ACADEMY1):
//     Verifies QUALITY_BAR §10 (< 1.0 ms per tick in Node).
// ===================================================================================================================
function benchTickPerf(modern) {
  const { performance } = require('perf_hooks');
  const ctx = bootSim(['ACADEMY1_M_09M_09']);
  const SF = ctx.SF;
  SF.applyGameplayPreset(modern ? 'modern' : 'original');
  const w = new SF.World(ctx.SF_MAPS.ACADEMY1_M_09M_09);
  const g = new SF.Game(w, { god: true });
  g.combat.groundLaserRate = (450 * 800) >> 10;
  g.combat.groundSamRate = (450 * 650) >> 12;
  g.combat.defenceTimer = 0;
  g.ship.perf.weapons[0] = 5;
  g.ship.perf.weapons[1] = 99;
  const drawCam = new SF.DrawCamera(4710400);
  const assist = new SF.FlightAssist();
  const mouse = new SF.MouseFlight();
  mouse.engage(g.ship, true);
  const ctrl = new SF.PlayerControls();
  ctrl.weapon = SF.WEAPON.ATG;
  const idle = { isDown: (c) => c === 'KeyF' };

  const TICKS = 5000;
  const t0 = performance.now();
  for (let f = 0; f < TICKS; f++) {
    mouse.h = Math.sin(f * 0.02) * 0.8;
    mouse.p = -0.08 + Math.cos(f * 0.03) * 0.12;
    ctrl.update(idle);
    mouse.update(ctrl, idle, g.ship);
    if (modern) assist.update(ctrl, idle, g.ship, w, { mouse });
    if ((f % 35) === 0 && g.proxy.target) ctrl.fire = SF.WEAPON.ATG;
    g.tick(ctrl, { canSee: true });
    const v = drawCam.tick(g.ship, 'chase', false, null);
    g.lockPass(v);
    g.ship.events.length = 0;
    g.combat.events.length = 0;
    g.arsenal.events.length = 0;
    g.lasers.events.length = 0;
    g.destr.events.length = 0;
    g.bonus.events.length = 0;
  }
  const elapsedMs = performance.now() - t0;
  SF.applyGameplayPreset('original');
  return {
    preset: modern ? 'modern' : 'original',
    ticks: TICKS,
    totalMs: +elapsedMs.toFixed(1),
    msPerTick: +(elapsedMs / TICKS).toFixed(4),
  };
}

// ===================================================================================================================
// (l) Speed & Thrust Parity Benchmark (Correction 1):
//     Level flight, no steering, 500 ticks, engine 0..5, {idle, Shift, brake}: Classic vs Modern tick-by-tick check.
// ===================================================================================================================
function benchSpeedParity() {
  const ctx = bootSim(['EARTH1_E_11E_11']);
  const SF = ctx.SF;
  const flat = new SF.World({
    name: 'FLAT_SPD', graphics: 'EARTH',
    H_MAP: Buffer.alloc(65536, 17).toString('base64'),
    P_MAP: Buffer.alloc(16384, 0).toString('base64'),
    S_MAP: Buffer.alloc(65536, 8).toString('base64'),
  });
  const assist = new SF.FlightAssist();
  let mismatches = 0;
  const terminal = {};
  for (let eng = 0; eng <= 5; eng++) {
    terminal['eng' + eng] = {};
    for (const mode of ['idle', 'shift', 'brake']) {
      const inp = { isDown: (k) => (mode === 'shift' && k === 'ShiftLeft') || (mode === 'brake' && k === 'ControlLeft') };
      const run = (preset) => {
        SF.applyGameplayPreset(preset);
        const s = new SF.Ship(flat, { engine: eng, control: 0, shields: 2 });
        s.spawn(128, 128, 30);
        const ctl = new SF.PlayerControls(), arr = new Int32Array(500);
        for (let t = 0; t < 500; t++) {
          ctl.update(inp); assist.update(ctl, inp, s, flat, {}); s.tick(ctl); arr[t] = s.speed;
        }
        return arr;
      };
      const c = run('original'), m = run('modern');
      for (let t = 0; t < 500; t++) if (c[t] !== m[t]) mismatches++;
      terminal['eng' + eng][mode] = { classic: c[499], modern: m[499] };
    }
  }
  SF.applyGameplayPreset('original');
  return { totalTickComparisons: 18 * 500, mismatches, terminal };
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--feel')) { require('./feel_metrics.js').report(); return; }
  const all = args.length === 0 || args.includes('--all');
  if (all || args.includes('--god')) {
    console.log('=== [A] God Mode 10-Minute Heavy-Fire & Hill-Impact Gauntlet (15,000 ticks) ===');
    const off = benchGodMode(false);
    const on = benchGodMode(true);
    console.log('  god=false :', JSON.stringify(off));
    console.log('  god=true  :', JSON.stringify(on));
  }
  if (all || args.includes('--swept')) {
    console.log('=== [B] Swept Hit Detection vs Tunnelling ===');
    console.log('  sweptHits=false :', JSON.stringify(benchSweptHits(false)));
    console.log('  sweptHits=true  :', JSON.stringify(benchSweptHits(true)));
  }
  if (all || args.includes('--hitbox')) {
    console.log('=== [C] Fitted Player Hitbox & Wingtip Probes ===');
    console.log('  fittedHitbox=false (cube 0.50^3)    :', JSON.stringify(benchHitbox(false, 1)));
    console.log('  fittedHitbox=true  (original 0.28c) :', JSON.stringify(benchHitbox(true, 1)));
    console.log('  fittedHitbox=true  (small 0.18c)    :', JSON.stringify(benchHitbox(true, 0.18 / 0.2804)));
  }
  if (all || args.includes('--flight')) {
    console.log('=== [D] Flight-Feel Options (SF.flightOptions) ===');
    console.log('  classic (all false) :', JSON.stringify(benchFlight({})));
    console.log('  fineControl only    :', JSON.stringify(benchFlight({ fineControl: true })));
    console.log('  agileTurn only      :', JSON.stringify(benchFlight({ agileTurn: true })));
    console.log('  highGrip only       :', JSON.stringify(benchFlight({ highGrip: true })));
    console.log('  softBounce only     :', JSON.stringify(benchFlight({ softBounce: true })));
    console.log('  all 4 flight opts   :', JSON.stringify(benchFlight({ fineControl: true, agileTurn: true, highGrip: true, softBounce: true })));
  }
  if (all || args.includes('--hud')) {
    console.log('=== [E] HUD Trajectory Probes & Sim Invariance ===');
    console.log('  sweptHits=false :', JSON.stringify(benchHud(false)));
    console.log('  sweptHits=true  :', JSON.stringify(benchHud(true)));
  }
  if (all || args.includes('--assist') || args.includes('--dives')) {
    console.log('=== [F] Wings Auto-Level & 40 Seeded Terrain Dives (EARTH1 + ICE_MININGST) ===');
    console.log('  classic :', JSON.stringify(benchAssist(false)));
    console.log('  modern  :', JSON.stringify(benchAssist(true)));
  }
  if (all || args.includes('--controls')) {
    console.log('=== [G] Mouse Aim Settle & Weaving-Target Tracking + Stick Centering ===');
    console.log('  classic mouse + classic flight     :', JSON.stringify(benchControls(false, false)));
    console.log('  predictive mouse + classic flight  :', JSON.stringify(benchControls(true, false)));
    console.log('  predictive mouse + fine/agile turn :', JSON.stringify(benchControls(true, true)));
  }
  if (all || args.includes('--survivability')) {
    console.log('=== [H] Non-God Survivability Over Gun/SAM Belt (5 min = 7,500 ticks, diff 350) ===');
    console.log('  classic (1x dmg, 1x regen, cube)         :', JSON.stringify(benchSurvivability({})));
    console.log('  survivability opts only (0.5x dmg, 2x r) :', JSON.stringify(benchSurvivability({ playerDamageScale: 0.5, shieldRegenScale: 2, fixSurvivalBug: true })));
    console.log('  survivability + fittedHitbox             :', JSON.stringify(benchSurvivability({ playerDamageScale: 0.5, shieldRegenScale: 2, fixSurvivalBug: true, fittedHitbox: true })));
  }
  if (all || args.includes('--missiles')) {
    console.log('=== [I] Player ATA Missile Hit Rate vs Evasive Crossing Target (200 launches) ===');
    console.log('  missileGuidance=false :', JSON.stringify(benchMissiles(false)));
    console.log('  missileGuidance=true  :', JSON.stringify(benchMissiles(true)));
  }
  if (all || args.includes('--lock')) {
    console.log('=== [J] Banking Attack-Pass Lock Retention & Clutter Rejection (300 frames) ===');
    console.log('  stickyLock=false :', JSON.stringify(benchLock(false)));
    console.log('  stickyLock=true  :', JSON.stringify(benchLock(true)));
  }
  if (all || args.includes('--perf')) {
    console.log('=== [K] 25 Hz Sim Tick CPU Cost (5,000 Heavy Combat Ticks on ACADEMY1) ===');
    console.log('  classic preset :', JSON.stringify(benchTickPerf(false)));
    console.log('  modern preset  :', JSON.stringify(benchTickPerf(true)));
  }
  if (all || args.includes('--speed')) {
    console.log('=== [L] Speed & Thrust Parity (500 Ticks x Engine 0..5 x Idle/Shift/Brake) ===');
    console.log('  parity :', JSON.stringify(benchSpeedParity()));
  }
}

if (require.main === module) main();
module.exports = { bootSim, benchGodMode, benchSweptHits, benchHitbox, benchFlight, benchHud, benchAssist, benchControls, benchSurvivability, benchMissiles, benchLock, benchTickPerf, benchSpeedParity };
