// node tests/flight_oracle_test.js — our flight against tools/flight_sim.py: 300 flights x 2,000 frames, every frame.
// The oracle is written from the original's C and ARM code (and checked against its compiled objects, tools/arm_referee.py),
// never from demo/js. Unlike tests/flight_baseline_test.js, which only records what our own flight did, this one says
// whether our flight is the original's. Every gameplay option is off.
//
// Fixtures: tests/fixtures/flight_<MAP>_<n>.json (python tools/flight_sim.py --make-fixtures); "format" in the file explains
// them. The inputs drive SF.PlayerControls and SF.Game as the page does. The hash of 26 state words is compared every frame,
// the words themselves in every key row (each 50th frame, every bounce, ram and out-of-table read).
//
// KNOWN lists the divergences that are understood and not fixed, each with the C line that settles it. At such a frame the
// ship is put back on the oracle's state and the flight goes on. The world may have gone another way in that one frame (a
// dent in another cell, a gun's aim): if the flight differs again later it stops there and is counted as cut short.
// A divergence that is not in the list fails, and so does an entry that no longer happens.
//
//   FLIGHT_TRACE=MAP:N:FROM:TO node tests/flight_oracle_test.js      prints our states; the same text as
//   python tools/flight_sim.py --trace MAP:N FROM TO                 so a diff shows the first word that differs
//   FLIGHT_ONLY=MAP[:N] node tests/flight_oracle_test.js             one map, or one flight
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const ROOT = path.join(__dirname, '..');
const FIXDIR = path.join(__dirname, 'fixtures');
const ONE = 16777216;                       // 1 << 24 = a height cell

// id -> { c: the C line, why, at(flags, want, got) -> true when this frame's difference is this divergence }
// (empty since the reads in front of the cosine table give the original's words: sf_fixed.js cosT. Example of an entry:
//  'oot-cosine': { c: 'Ship_Control.c:302', why: '...', at: (flags) => (flags & 8) !== 0 })
const KNOWN = {};

const SIM_JS = ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction', 'sf_crystals',
  'sf_player', 'sf_combat', 'sf_mission', 'sf_game'].map((f) => 'demo/js/' + f + '.js');
const KEYS = [[1, 'ArrowRight'], [2, 'ArrowLeft'], [4, 'ArrowUp'], [8, 'ArrowDown'], [16, 'ShiftLeft']];

// ---------------------------------------------------------------------------------------------------------------
function loadGame(maps) {
  const ctx = { console, Buffer };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  const data = fs.readdirSync(path.join(ROOT, 'demo', 'data')).filter((f) => /^(graphics_|missions|recipes).*\.js$/.test(f)).sort()
    .map((f) => 'demo/data/' + f);
  for (const f of SIM_JS.concat(data, maps.map((m) => 'demo/maps/' + m + '.js'))) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  return ctx;
}

const unz = (s) => zlib.inflateSync(Buffer.from(s, 'base64'));
function readKeys(s, cols) {                // 4 byte planes per column -> rows of int32
  const b = unz(s), n = b.length / 4 / cols, rows = [];
  for (let r = 0; r < n; r++) {
    const row = new Int32Array(cols);
    for (let c = 0; c < cols; c++) {
      const o = c * 4 * n + r;
      row[c] = b[o] | (b[o + n] << 8) | (b[o + 2 * n] << 16) | (b[o + 3 * n] << 24);
    }
    rows.push(row);
  }
  return rows;
}
const BASIS = 0x811C9DC5;
function fnv(words, h) {
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    h = Math.imul(h ^ (w & 255), 0x01000193);
    h = Math.imul(h ^ ((w >>> 8) & 255), 0x01000193);
    h = Math.imul(h ^ ((w >>> 16) & 255), 0x01000193);
    h = Math.imul(h ^ (w >>> 24), 0x01000193);
  }
  return h;
}
const CRC = (() => { const t = new Int32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; t[i] = c; } return t; })();
function crc32(buf, crc) { let c = ~crc; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return ~c; }

// the 26 words of the fixture from our game
function stateWords(SF, game, w) {
  const s = game.ship, p = s.perf;
  w[0] = s.x * ONE; w[1] = s.y * ONE; w[2] = s.z * ONE;
  if (s.x >= 128) w[0] = (s.x - 256) * ONE;
  if (s.y >= 128) w[1] = (s.y - 256) * ONE;
  w[3] = s.x_rot; w[4] = s.y_rot; w[5] = s.z_rot; w[6] = s.x_dir; w[7] = s.y_dir;
  w[8] = s.x_vel; w[9] = s.y_vel; w[10] = s.z_vel; w[11] = s.speed;
  w[12] = s.x_control; w[13] = s.y_control; w[14] = s.z_control; w[15] = s.thrust_control; w[16] = s.z_roller;
  w[17] = s.damage; w[18] = s.damage_counter; w[19] = s.shields; w[20] = s.counter;
  w[21] = s.fire_request === null || s.fire_request === undefined ? 255 : s.fire_request;
  w[22] = s.deadPlayerCounter | 0;
  w[23] = p.engine + (p.control << 8) + (p.shields << 16);
  w[24] = SF.rng.s1; w[25] = SF.rng.s2;
  return w;
}
function resync(SF, game, w) {              // put the ship back on the oracle's state after a known divergence
  const s = game.ship;
  s.x = (w[0] >>> 0) / ONE; s.y = (w[1] >>> 0) / ONE; s.z = w[2] / ONE;
  ['x_rot', 'y_rot', 'z_rot', 'x_dir', 'y_dir', 'x_vel', 'y_vel', 'z_vel', 'speed', 'x_control', 'y_control', 'z_control',
    'thrust_control', 'z_roller', 'damage', 'damage_counter', 'shields', 'counter'].forEach((k, i) => { s[k] = w[3 + i]; });
  s.perf.engine = w[23] & 255; s.perf.control = (w[23] >> 8) & 255; s.perf.shields = (w[23] >> 16) & 255;
  SF.rng.s1 = w[24] >>> 0; SF.rng.s2 = w[25] >>> 0;
}

function runFlight(ctx, fx, n, trace) {
  const SF = ctx.SF, F = fx.flights[n], cols = fx.words.length;
  const [, family, engine, control, shields, laser, canSee, inputsZ, keysZ, hashesB, crc, , lives] = F;
  // page-wide power-on globals: every flight starts from the original's reset
  SF.powerOn = true; SF.podShieldAdder = 7; SF.Destruction.cache = null;
  for (const k in SF.groundState) SF.groundState[k] = 0;
  const inputs = new Map(JSON.parse(unz(inputsZ).toString()).map((r) => [r[0], r.slice(1)]));
  const rows = readKeys(keysZ, cols + 2), hashes = Buffer.from(hashesB, 'base64');
  const perf = { engine, control, shields, weapons: [laser, 10, 10, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0] };
  const world = new SF.World(ctx.SF_MAPS[fx.map]);
  const game = new SF.Game(world, { perf, god: false });
  const ctrl = new SF.PlayerControls(), s = game.ship;
  const out = { name: fx.map + ':' + n + ' (' + family + ')', frames: 0, known: {}, bad: null, bounces: 0, rams: 0 };
  let keys = 0, stick = null, fire = null;
  const input = { isDown: (c) => KEYS.some(([b, k]) => k === c && (keys & b)) };
  const w = new Int32Array(cols), want = (row) => row.subarray(2);
  const names = (a, b) => fx.words.filter((_, i) => a[i] !== b[i]).map((k) => { const i = fx.words.indexOf(k); return k + ' ' + a[i] + ' (oracle ' + b[i] + ')'; });
  stateWords(SF, game, w);
  let d = names(w, want(rows[0]));
  if (d.length) { out.bad = { f: 0, diff: d, flags: 0 }; return out; }
  let ki = 1, h = fnv(want(rows[0]), BASIS), lost = 0;
  for (let f = 1; f <= fx.frames; f++) {
    const ops = inputs.get(f) || [];
    for (const op of ops) {
      if (op[0] === 'pose') {
        s.x = (op[1] >>> 0) / ONE; s.y = (op[2] >>> 0) / ONE; s.z = op[3] / ONE;
        s.x_rot = op[4]; s.y_rot = op[5]; s.z_rot = op[6]; s.x_dir = op[7]; s.y_dir = op[8]; s.speed = op[9];
      } else if (op[0] === 'keys') { keys = op[1]; stick = null; } else if (op[0] === 'stick') { stick = op.slice(1); }
      else if (op[0] === 'fire') { fire = op[1]; } else if (op[0] === 'shields') { s.shields = op[1]; }
      else throw new Error('input ' + op[0]);
    }
    if (s.shields > 0) {                    // the original reads the pad only while the player lives (Update_Frame.c:287)
      if (stick) { ctrl.x = stick[0]; ctrl.y = stick[1]; ctrl.z = stick[2]; ctrl.thrust = stick[3]; } else ctrl.update(input);
    }
    ctrl.fire = fire; ctrl.brake = false;
    game.tick(ctrl, { camera: null, canSee: !!canSee });
    s.events.length = game.lasers.events.length = game.destr.events.length = game.bonus.events.length = 0;
    game.arsenal.events.length = game.combat.events.length = 0;
    stateWords(SF, game, w);
    const row = ki < rows.length && rows[ki][0] === f ? rows[ki++] : null, flags = row ? row[1] : 0;
    if (flags & 2) out.bounces++;
    if (flags & 4) out.rams++;
    if (trace && f >= trace[0] && f <= trace[1]) {
      console.log('F' + f + ' in=' + JSON.stringify(ops) + ' flags=' + (flags & 14) + '\n  ' + fx.words.map((k, i) => k + '=' + w[i]).join(' '));
    }
    if (lost) {                             // between a known divergence without its own key row and the next one
      if (row) { resync(SF, game, want(row)); h = fnv(want(row), BASIS); lost = 0; }
      continue;
    }
    h = fnv(w, h);
    const same = ((h >>> 16) ^ (h & 65535)) === hashes.readUInt16LE(2 * f - 2);
    d = row ? names(w, want(row)) : [];
    if (same && !d.length) { out.frames++; if (row) h = fnv(want(row), BASIS); continue; }
    const id = Object.keys(KNOWN).find((k) => KNOWN[k].at(flags, row && want(row), w));
    if (!id && Object.keys(out.known).length) { out.stopped = f; return out; }
    if (!id) { out.bad = { f, flags, diff: d.length ? d : ['(not a key row: compare --trace ' + fx.map + ':' + n + ' ' + (f - 1) + ' ' + f + ')'] }; return out; }
    out.known[id] = (out.known[id] || 0) + 1;
    if (row) { resync(SF, game, want(row)); h = fnv(want(row), BASIS); } else lost = f;
  }
  out.maps = crc32(game.destr.collision, crc32(world.poly, crc32(world.height, 0))) >>> 0 === crc;
  out.lives = game.combat.lives === lives;
  return out;
}

const fixtures = () => fs.readdirSync(FIXDIR).filter((f) => /^flight_.*\.json$/.test(f)).sort();
const readFx = (f) => JSON.parse(fs.readFileSync(path.join(FIXDIR, f), 'utf8'));

// ---------------------------------------------------------------------------------------------------------------
if (!isMainThread) {
  const fx = readFx(workerData.file), ctx = loadGame([fx.map]);
  parentPort.postMessage(workerData.flights.map((n) => {
    try { return runFlight(ctx, fx, n); } catch (e) { return { name: fx.map + ':' + n, bad: { f: -1, flags: 0, diff: [String(e.stack).split('\n').slice(0, 3).join(' ')] }, known: {}, frames: 0, bounces: 0, rams: 0 }; }
  }));
} else if (process.env.FLIGHT_TRACE) {
  const [map, n, lo, hi] = process.env.FLIGHT_TRACE.split(':');
  const fx = fixtures().map(readFx).find((x) => x.map === map);
  const r = runFlight(loadGame([map]), fx, +n, [+lo, +hi]);
  console.log(r.bad ? 'first divergence at frame ' + r.bad.f + ': ' + r.bad.diff.join(', ') : 'no unknown divergence');
} else main();

async function main() {
  const t0 = Date.now();
  let passes = 0, fails = 0;
  const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL ' + msg); } return c; };
  const only = (process.env.FLIGHT_ONLY || '').split(':');
  const jobs = [];
  for (const file of fixtures()) {
    const fx = readFx(file);
    if (only[0] && only[0] !== fx.map) continue;
    ok(fx.flights.length >= 100 && fx.frames === 2000, file + ': 100 flights of 2,000 frames');
    ok(fx.bounces > 1000 && fx.rams > 100 && fx.oot_frames > 20, file + ': bounces, rams, wobbles past the table');
    const list = only[1] ? [+only[1]] : fx.flights.map((_, i) => i);
    for (let i = 0; i < list.length; i += 25) jobs.push({ file, flights: list.slice(i, i + 25) });
  }
  ok(jobs.length > 0, 'flight fixtures found (python tools/flight_sim.py --make-fixtures)');
  const results = [];
  const next = async () => {
    for (let j; (j = jobs.shift());) {
      results.push(...await new Promise((res, rej) => {
        const wk = new Worker(__filename, { workerData: j });
        wk.once('message', res); wk.once('error', rej);
      }));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(8, os.cpus().length >> 2)) }, next));
  results.sort((a, b) => (a.name < b.name ? -1 : 1));
  let frames = 0, bounces = 0, rams = 0, cut = 0; const known = {};
  for (const r of results) {
    frames += r.frames; bounces += r.bounces; rams += r.rams;
    for (const k in r.known) known[k] = (known[k] || 0) + r.known[k];
    const clean = !Object.keys(r.known).length;
    if (r.stopped) cut++;
    ok(!r.bad, r.name + (r.bad ? ': diverges at frame ' + r.bad.f + ' (flags ' + r.bad.flags + ') — ' + r.bad.diff.join(', ') : ''));
    if (!r.bad && clean) ok(r.maps && r.lives, r.name + ': the maps after the last frame (height, poly, collision) and the lives');
  }
  for (const id in KNOWN) {
    console.log('known divergence ' + id + ': ' + (known[id] || 0) + ' frames — ' + KNOWN[id].c + ' — ' + KNOWN[id].why);
    if (!only[0]) ok(known[id] > 0, 'known divergence ' + id + ' no longer happens: take it out of KNOWN');
  }
  console.log(results.length + ' flights, ' + frames + ' frames equal to the oracle, ' + bounces + ' bounces, ' + rams + ' rams, ' +
    (cut ? cut + ' flights cut short after a known divergence, ' : '') +
    ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  console.log(passes + ' passed, ' + fails + ' failed');
  process.exit(fails ? 1 : 0);
}
