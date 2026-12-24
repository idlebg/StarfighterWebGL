// tools/exact_flights.js — the game flies a recorded flight again: the path, frame by frame, as JSON. And once more with one number of its code changed a little
// (the butterfly of workshop/exact/README.md). tools/exact_figures.py draws from it. Nothing is written into the game: the change is made in the text on its way in.
//
//   node tools/exact_flights.js MAP:N                                         flight N of tests/fixtures/flight_MAP_1.json, as the game flies it
//   node tools/exact_flights.js MAP:N --change "1024 - (this.speed >> 2)" "1025 - (this.speed >> 2)"
//   node tools/exact_flights.js --list                                        flights that suit a picture: one start, no jump to another place
//   node tools/exact_flights.js --trench MAP DEGREES                          a trench through the highest mountain, dug by the rules of 1995: the land one sees and the land those rules feel
//
// Out: { map, flight, perf, frames, names: the 26 words of state, words: all of them for every frame, 0 = the start (int32, base64), same: frames in which they equal the recording,
//        first: the first frame that differs (0: none), hit: frames with a bounce, ground: height of the land below (cells), height: the map after the last frame (base64, 256 x 256) }
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const S = require('../tests/sim_state.js'), ROOT = path.join(__dirname, '..'), ONE = S.ONE, KEYS = [[1, 'ArrowRight'], [2, 'ArrowLeft'], [4, 'ArrowUp'], [8, 'ArrowDown'], [16, 'ShiftLeft']];

// the game's own scripts in a context of their own, one text changed on the way in
function load(map, change) {
  if (!change) return S.loadGame([map]);
  const run = vm.runInContext; let done = 0;
  vm.runInContext = (code, ctx, o) => { if (o && /demo\/js\//.test(o.filename) && code.includes(change[0])) { done += code.split(change[0]).length - 1; code = code.split(change[0]).join(change[1]); } return run(code, ctx, o); };
  try { const ctx = S.loadGame([map]); if (done !== 1) throw new Error('"' + change[0] + '" stands ' + done + ' times in the scripts, not once'); return ctx; } finally { vm.runInContext = run; }
}
const readFixture = (map) => JSON.parse(fs.readFileSync(path.join(S.FIXDIR, 'flight_' + map + '_1.json'), 'utf8'));

function fly(ctx, fx, n) {
  const SF = ctx.SF, F = fx.flights[n], cols = fx.words.length, [, family, engine, control, shields, laser, canSee, inputs, keysZ, hashes] = F;
  SF.powerOn = true; SF.podShieldAdder = 7; SF.Destruction.cache = null; for (const k in SF.groundState) SF.groundState[k] = 0;
  const ops = new Map(JSON.parse(S.unz(inputs).toString()).map((r) => [r[0], r.slice(1)])), rows = S.readRows(keysZ, cols + 2), H = Buffer.from(hashes, 'base64');
  const world = new SF.World(ctx.SF_MAPS[fx.map]), game = new SF.Game(world, { perf: { engine, control, shields, weapons: [laser, 10, 10, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0] }, god: false }), s = game.ship, ctrl = new SF.PlayerControls();
  const out = { map: fx.map, flight: n, family, perf: { engine, control, shields, laser }, frames: fx.frames, names: fx.words, same: 0, first: 0, ground: [], hit: [] }, all = new Int32Array((fx.frames + 1) * cols);
  let keys = 0, stick = null, fire = null, ki = 1, h = S.fnvWords(rows[0].subarray(2), S.BASIS); const input = { isDown: (c) => KEYS.some(([b, k]) => k === c && (keys & b)) };
  const note = (f) => { const w = Int32Array.from(S.flightWords(ctx, s)); all.set(w, f * cols); out.ground.push(Math.round(world.findHeight(s.x, s.y) / SF.STEPS_PER_CELL * 1e4) / 1e4); return w; };
  note(0);
  for (let f = 1; f <= fx.frames; f++) {
    for (const op of ops.get(f) || []) {
      if (op[0] === 'pose') { s.x = (op[1] >>> 0) / ONE; s.y = (op[2] >>> 0) / ONE; s.z = op[3] / ONE; [s.x_rot, s.y_rot, s.z_rot, s.x_dir, s.y_dir, s.speed] = op.slice(4); } else if (op[0] === 'keys') { keys = op[1]; stick = null; } else if (op[0] === 'stick') stick = op.slice(1); else if (op[0] === 'fire') fire = op[1]; else if (op[0] === 'shields') s.shields = op[1];
    }
    if (s.shields > 0) { if (stick) [ctrl.x, ctrl.y, ctrl.z, ctrl.thrust] = stick; else ctrl.update(input); }
    ctrl.fire = fire; ctrl.brake = false; game.tick(ctrl, { camera: null, canSee: !!canSee });
    if (s.events.some((e) => e.type === 'dent')) out.hit.push(f);
    for (const o of [s, game.lasers, game.destr, game.bonus, game.arsenal, game.combat]) o.events.length = 0;
    // equal to the recording? The sum over all 26 words of all frames so far, as tests/flight_oracle_test.js builds it
    const w = note(f), row = ki < rows.length && rows[ki][0] === f ? rows[ki++] : null; h = S.fnvWords(w, h);
    if (((h >>> 16) ^ (h & 65535)) === H.readUInt16LE(2 * f - 2) && !out.first) out.same++; else if (!out.first) out.first = f; if (row) h = S.fnvWords(row.subarray(2), S.BASIS);
  }
  out.words = Buffer.from(all.buffer).toString('base64'); out.height = Buffer.from(world.height).toString('base64'); return out;
}

// the highest mountain of a map, cut through at an angle by dent_ground, until the sampler of 1995 (find_height) calls the way open. -> along its middle, every 1/32 cell: place, seen, felt (cells)
function trench(map, degrees) {
  const ctx = load(map), SF = ctx.SF, w = new SF.World(ctx.SF_MAPS[map]), up = SF.STEPS_PER_CELL, a = degrees * Math.PI / 180, HALF = 14; w.poly.fill(0);      // (no buildings: this is about the land)
  const off = (x, y) => Math.abs(w.findHeight(x, y) - Math.max(0, w.meshHeight(x, y))) / up; let n = 0, bad = 0, sum = -1, at = null;
  for (let y = 0; y < 256; y += 0.37) for (let x = 0; x < 256; x += 0.41) if (w.meshHeight(x, y) > 0.01) { n++; if (off(x, y) > 0.25) bad++; }      // the land as it came, before anybody shot at it
  for (let y = 0; y < 256; y += 4) for (let x = 0; x < 256; x += 4) { let q = 0; for (let j = -8; j <= 8; j += 2) for (let i = -8; i <= 8; i += 2) q += Math.min(140, w.h(x + i, y + j)); if (q > sum) { sum = q; at = [x, y]; } }
  const place = (k) => [at[0] + Math.cos(a) * k, at[1] + Math.sin(a) * k], out = { map, degrees, at, shots: 0, wild: bad / n, k: [], seen: [], felt: [] };
  for (let k = -HALF; k <= HALF; k += 0.25) for (;;) { const [x, y] = place(k), i = (Math.round(y) & 255) << 8 | Math.round(x) & 255, was = w.height[i]; if (w.findHeight(x, y) / up < 0.05) break; w.dentGround(x, y, 5); out.shots++; if (w.height[i] === was) break; }
  for (let k = 2 - HALF; k <= HALF - 2; k += 1 / 32) { const [x, y] = place(k); out.k.push(k); out.seen.push(Math.max(0, w.meshHeight(x, y)) / up); out.felt.push(w.findHeight(x, y) / up); }
  return out;
}

if (require.main === module) {
  const A = process.argv.slice(2), c = A.indexOf('--change'), change = c < 0 ? null : A.splice(c, 3).slice(1);
  if (A[0] === '--list') {
    for (const f of fs.readdirSync(S.FIXDIR).filter((n) => /^flight_.*\.json$/.test(n))) { const fx = JSON.parse(fs.readFileSync(path.join(S.FIXDIR, f), 'utf8')); fx.flights.forEach((F, i) => { const jumps = JSON.parse(S.unz(F[7]).toString()).filter((r) => r.slice(1).some((o) => o[0] === 'pose')).length; if (jumps < 2) console.log(fx.map + ':' + i, F[1]); }); }
  } else if (A[0] === '--trench') console.log(JSON.stringify(trench(A[1], +A[2])));
  else if (A[0]) { const [map, n] = A[0].split(':'); console.log(JSON.stringify(fly(load(map, change), readFixture(map), +n))); } else console.log(fs.readFileSync(__filename, 'utf8').split("'use strict'")[0]);
}
module.exports = { load, fly, trench, readFixture };
// made with ❤ by idlebg.com
