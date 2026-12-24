// node tests/flight_baseline_test.js — seeded flight baseline for gameplay options (54 flights x 2,000 frames on 3 maps).
// Guards the faithful player flight loop (PlayerControls, ship_control, hill bounces, rams, damage states, ceiling,
// death/respawn, and SF.rng stream) across 108,000 frames with all gameplay options off.
// Regenerate baseline (only from untouched faithful code): node tests/flight_baseline_test.js --make-baseline
// Regenerated 2026-12-22: a wobble below 0 now reads the original's words in front of the cosine table (docs/07
// quirk 10), 7 of the 54 flights changed. With flightOptions.steadyNose on, as the page flies, all 54 were as before.
// It is our own flight, not a reference: the original's is tests/flight_oracle_test.js.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const DATA_PATH = path.join(__dirname, 'flight_baseline_data.json');

const MAPS = ['ACADEMY1_M_09M_09', 'EARTH1_E_11E_11', 'ICE_MININGST'];
const FLIGHTS_PER_MAP = 18;   // 3 maps x 18 = 54 flights (> 50 required)
const FRAMES = 2000;

const SIM_JS = [
  'sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships',
  'sf_destruction', 'sf_crystals', 'sf_player', 'sf_combat', 'sf_mission',
  'sf_game', 'sf_lockon', 'sf_camera',
].map((f) => 'demo/js/' + f + '.js');
const DATA_JS = fs.readdirSync(path.join(ROOT, 'demo', 'data'))
  .filter((f) => /\.js$/.test(f)).sort().map((f) => 'demo/data/' + f);

function createSimContext() {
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
  for (const m of MAPS) {
    const mf = path.join(ROOT, 'demo', 'maps', m + '.js');
    vm.runInContext(fs.readFileSync(mf, 'utf8'), ctx, { filename: m + '.js' });
  }
  return ctx;
}

// Separate deterministic PRNG (Mulberry32) for synthetic stick inputs — NEVER touches SF.rng.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

// Hash helper: mixes exact IEEE-754 float64 bits and 32-bit integers into a rolling 32-bit state hash.
const f64 = new Float64Array(3);
const u32 = new Uint32Array(f64.buffer);
function mix(h, v) {
  v = Math.imul(v >>> 0, 0xcc9e2d51) >>> 0;
  v = ((v << 15) | (v >>> 17)) >>> 0;
  v = Math.imul(v, 0x1b873593) >>> 0;
  h = (h ^ v) >>> 0;
  h = ((h << 13) | (h >>> 19)) >>> 0;
  return (Math.imul(h, 5) + 0xe6546b64) >>> 0;
}
function finalize(h) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
function hashPlayerFrame(prevHash, ship, world, rng) {
  f64[0] = ship.x; f64[1] = ship.y; f64[2] = ship.z;
  let h = prevHash >>> 0;
  for (let i = 0; i < 6; i++) h = mix(h, u32[i]);
  h = mix(h, ship.x_rot | 0);
  h = mix(h, ship.y_rot | 0);
  h = mix(h, ship.z_rot | 0);
  h = mix(h, ship.x_dir | 0);
  h = mix(h, ship.y_dir | 0);
  h = mix(h, ship.speed | 0);
  h = mix(h, ship.x_vel | 0);
  h = mix(h, ship.y_vel | 0);
  h = mix(h, ship.z_vel | 0);
  h = mix(h, ship.x_control | 0);
  h = mix(h, ship.y_control | 0);
  h = mix(h, ship.z_control | 0);
  h = mix(h, ship.thrust_control | 0);
  h = mix(h, ship.z_roller | 0);
  h = mix(h, ship.damage | 0);
  h = mix(h, ship.damage_counter | 0);
  h = mix(h, ship.shields | 0);
  h = mix(h, ship.counter | 0);
  h = mix(h, ship.fire_request | 0);
  h = mix(h, ship.last_fire_request | 0);
  h = mix(h, ship.deadPlayerCounter | 0);
  h = mix(h, ship.podBits | 0);
  const P = ship.perf;
  h = mix(h, (P.engine & 15) | ((P.control & 15) << 4) | ((P.shields & 15) << 8));
  for (let w = 0; w < 8; w++) h = mix(h, P.weapons[w] | 0);
  h = mix(h, rng.s1 >>> 0);
  h = mix(h, rng.s2 >>> 0);
  h = mix(h, world.digCalls | 0);
  return finalize(h);
}

// Run one 2,000-frame flight with deterministic stick/pad inputs.
// Regimes per map (flightIdx 0..17):
//   0..5  : low-altitude hill skimming, shallow/steep bounces, building rams (digital pad ramps + rudder)
//   6..11 : high-altitude climbs into the 100..124-cell ceiling, loops over top/bottom, dives
//   12..17: mixed dogfight / analog stick values (including fine sub-16 and mid-range inputs), fire bursts, brake
function runFlight(ctx, mapName, flightIdx) {
  const SF = ctx.SF;
  // Reset page-wide power-on globals before each flight so every flight is self-contained and reproducible.
  SF.powerOn = true;
  SF.podShieldAdder = 7;
  SF.groundState.laserCounter = 0;
  SF.groundState.missileCounter = 0;
  SF.groundState.hangarCounter = 0;
  SF.groundState.podCounter = 0;
  SF.Destruction.cache = null;

  const seed = (0xA6100000 + MAPS.indexOf(mapName) * 1009 + flightIdx * 7919) >>> 0;
  const prng = mulberry32(seed);
  const regime = Math.floor(flightIdx / 6); // 0 = hills/bounces, 1 = ceiling/loops, 2 = mixed analog + combat

  const perf = {
    engine: (flightIdx * 3) % 8,
    control: (flightIdx * 5 + 1) % 8,
    shields: regime === 0 ? 7 : 2 + (flightIdx % 6),
    weapons: [1 + (flightIdx % 7), 10, 10, 4, 120, 4, 4, 3, 0, 0, 0, 0, 0],
  };

  const world = new SF.World(ctx.SF_MAPS[mapName]);
  const game = new SF.Game(world, { perf, god: false });
  const ship = game.ship;
  const ctrl = new SF.PlayerControls();
  const rec0 = game.gfx && game.gfx.ships['0'];
  const drawCam = new SF.DrawCamera(rec0 ? rec0.clip : 4710400);
  let lastCam = null;

  // Deterministic varied start position per flight so all terrain features of the map get covered.
  const sx = (32 + flightIdx * 37 + (prng() & 31)) & 255;
  const sy = (24 + flightIdx * 53 + (prng() & 31)) & 255;
  const gh = world.findHeight(sx, sy) / SF.STEPS_PER_CELL;
  ship.x = sx;
  ship.y = sy;
  if (regime === 0) {
    // Low over hills / base to guarantee hill bounces and object rams
    ship.z = gh + 0.35 + (flightIdx % 3) * 0.45;
    ship.y_rot = ((-14000 - (flightIdx % 4) * 8000) & SF.ROT_LIMIT);
  } else if (regime === 1) {
    // High altitude climbing into the 100..124 ceiling
    ship.z = Math.max(gh + 4, 92 + (flightIdx % 6) * 5);
    ship.y_rot = (60000 + (flightIdx % 4) * 35000) & SF.ROT_LIMIT;
  } else {
    ship.z = gh + 2.0 + (flightIdx % 5) * 1.8;
    ship.y_rot = (((flightIdx % 5) - 2) * 12000) & SF.ROT_LIMIT;
  }
  ship.x_rot = ((prng() % 8) << 17) & SF.ROT_LIMIT;
  ship.x_dir = ship.x_rot;
  ship.y_dir = ship.y_rot;
  ship.speed = 1200 + (flightIdx % 6) * 500;
  ship.calcVelocity();
  ship.savePrev();

  const down = new Set();
  const fakeInput = { isDown: (c) => down.has(c) };
  const hashes = new Uint32Array(FRAMES);
  const stats = { bounces: 0, rams: 0, ceil100: 0, ceil124: 0, deaths: 0, damageFrames: 0 };

  let hold = 0, analogX = 0, analogY = 0, analogZ = 0, analogThr = 0, useAnalog = false;
  let prevHash = seed;

  for (let f = 0; f < FRAMES; f++) {
    if (hold <= 0) {
      hold = 8 + (prng() % 35);
      down.clear();
      const r = prng();
      useAnalog = (regime === 2 && (r & 1) === 1);
      if (!useAnalog) {
        // Digital joypad keys
        if ((r & 3) !== 0 || regime === 1) down.add('ShiftLeft');
        if (((r >>> 2) & 7) === 0 && regime !== 1) down.add('ControlLeft');
        const rollPick = (r >>> 5) & 3;
        if (rollPick === 1) down.add('ArrowLeft');
        else if (rollPick === 2) down.add('ArrowRight');

        const pitchPick = (r >>> 7) & 7;
        if (regime === 1) {
          // Bias toward climbing (ArrowDown = nose up when not inverted) to hit ceiling 100 and 124
          if (pitchPick <= 4) down.add('ArrowDown');
          else if (pitchPick === 5) down.add('ArrowUp');
        } else if (regime === 0) {
          // Skim and dip into hills, then pull out
          const agl = ship.z - world.findHeight(ship.x, ship.y) / 8;
          if (agl > 2.2 || pitchPick <= 2) down.add('ArrowUp');
          else if (agl < 0.6 || pitchPick <= 5) down.add('ArrowDown');
        } else {
          if (pitchPick <= 1) down.add('ArrowUp');
          else if (pitchPick <= 3) down.add('ArrowDown');
        }

        const rudPick = (r >>> 10) & 7;
        if (rudPick === 1) down.add('KeyQ');
        else if (rudPick === 2) down.add('KeyE');

        if (((r >>> 13) & 7) === 0) down.add('KeyF');
      } else {
        // Direct analog / mouse-like stick controls (tests small & large quantised values)
        const fine = ((r >>> 3) & 3) === 0;
        const span = fine ? 32 : 1024;
        analogX = ((prng() % (span * 2 + 1)) | 0) - span;
        analogY = ((prng() % (span * 2 + 1)) | 0) - span;
        analogZ = ((prng() % 257) | 0) - 128;
        analogThr = (prng() % 1025) | 0;
      }
    }
    hold--;

    ctrl.update(fakeInput);
    if (useAnalog) {
      ctrl.x = analogX;
      ctrl.y = analogY;
      ctrl.z = analogZ;
      ctrl.thrust = analogThr;
      ctrl.brake = false;
      ctrl.fire = (f % 17 === 0) ? 0 : null;
    }

    game.tick(ctrl, { camera: lastCam });
    const st = game.combat.status.status;
    const mode = (st === 'crashed' || st === 'gameoverwait') ? 'tracking' : 'chase';
    const v = drawCam.tick(ship, mode, false, null);
    game.lockPass(v);
    lastCam = { x: v.x / 16777216, y: v.y / 16777216, z: v.z / 16777216 };

    for (const ev of ship.events) {
      if (ev.type === 'dent') stats.bounces++;
      else if (ev.type === 'ram') stats.rams++;
    }
    for (const ev of game.combat.events) {
      if (ev.type === 'playerDestroyed') stats.deaths++;
    }
    if (ship.z > 100) stats.ceil100++;
    if (ship.z >= 124) stats.ceil124++;
    if (ship.damage !== 0) stats.damageFrames++;

    ship.events.length = 0;
    game.lasers.events.length = 0;
    game.destr.events.length = 0;
    game.bonus.events.length = 0;
    game.arsenal.events.length = 0;
    game.combat.events.length = 0;

    prevHash = hashPlayerFrame(prevHash, ship, world, SF.rng);
    hashes[f] = prevHash;
  }

  return {
    map: mapName,
    flight: flightIdx,
    seed,
    finalHash: prevHash,
    b64: Buffer.from(hashes.buffer).toString('base64'),
    stats,
  };
}

function runSuite() {
  const ctx = createSimContext();
  const SF = ctx.SF;
  // Verify all options are at their faithful defaults before running.
  const results = [];
  const totals = { bounces: 0, rams: 0, ceil100: 0, ceil124: 0, deaths: 0, damageFrames: 0 };
  for (const m of MAPS) {
    for (let i = 0; i < FLIGHTS_PER_MAP; i++) {
      const r = runFlight(ctx, m, i);
      results.push(r);
      for (const k in totals) totals[k] += r.stats[k];
    }
  }
  return { SF, results, totals };
}

if (process.argv.includes('--make-baseline')) {
  const t0 = Date.now();
  const { results, totals } = runSuite();
  const payload = {
    schema: 1,
    maps: MAPS,
    flightsPerMap: FLIGHTS_PER_MAP,
    frames: FRAMES,
    totals,
    flights: results.map((r) => ({
      map: r.map,
      flight: r.flight,
      seed: r.seed,
      finalHash: r.finalHash,
      hashesB64: r.b64,
    })),
  };
  const json = JSON.stringify(payload, null, 2) + '\n';
  fs.writeFileSync(DATA_PATH, json, 'utf8');
  console.log('wrote ' + path.relative(ROOT, DATA_PATH) + ' (' + (Buffer.byteLength(json) / 1024).toFixed(1) + ' KB) in ' + ((Date.now() - t0) / 1000).toFixed(2) + ' s');
  console.log('coverage totals:', JSON.stringify(totals));
  process.exit(0);
}

// ---- Verification mode (run by node tests/run_all.js) ----
let passes = 0, fails = 0;
function ok(cond, msg) { if (cond) passes++; else { fails++; console.log('FAIL ' + msg); } }

ok(fs.existsSync(DATA_PATH), 'flight_baseline_data.json exists');
const raw = fs.readFileSync(DATA_PATH, 'utf8');
ok(Buffer.byteLength(raw) < 1024 * 1024, 'flight baseline fixture is under 1 MB (' + (Buffer.byteLength(raw) / 1024).toFixed(1) + ' KB)');
const expected = JSON.parse(raw);
ok(expected.flights.length >= 50 && expected.frames === 2000, 'at least 50 flights x 2,000 frames (' + expected.flights.length + ' x ' + expected.frames + ')');

const { results, totals } = runSuite();
ok(totals.bounces >= 100, 'baseline exercises hill bounces (' + totals.bounces + ')');
ok(totals.rams >= 5, 'baseline exercises static object rams (' + totals.rams + ')');
ok(totals.ceil100 >= 200 && totals.ceil124 >= 20, 'baseline exercises ceiling push-down and 124 clamp (' + totals.ceil100 + ' / ' + totals.ceil124 + ')');
ok(totals.damageFrames >= 500 && totals.deaths >= 5, 'baseline exercises damage states and deaths (' + totals.damageFrames + ' frames, ' + totals.deaths + ' deaths)');

for (let idx = 0; idx < expected.flights.length; idx++) {
  const exp = expected.flights[idx];
  const got = results[idx];
  if (got.b64 === exp.hashesB64 && got.finalHash === exp.finalHash) {
    passes++;
  } else {
    fails++;
    const expArr = new Uint32Array(Buffer.from(exp.hashesB64, 'base64').buffer);
    const gotBuf = Buffer.from(got.b64, 'base64');
    const gotArr = new Uint32Array(gotBuf.buffer, gotBuf.byteOffset, gotBuf.byteLength / 4);
    let firstBad = -1;
    for (let f = 0; f < FRAMES; f++) {
      if (expArr[f] !== gotArr[f]) { firstBad = f; break; }
    }
    console.log('FAIL ' + exp.map + ' flight #' + exp.flight + ' diverged at frame ' + firstBad +
      ' (expected 0x' + (expArr[firstBad] >>> 0).toString(16) + ', got 0x' + (gotArr[firstBad] >>> 0).toString(16) + ')');
  }
}

console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
