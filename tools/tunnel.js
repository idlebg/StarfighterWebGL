// tools/tunnel.js — can one dig right through a mountain? (option GROUND AS YOU SEE IT, World.dig in demo/js/sf_world.js, contract C98)
// A pilot holds the trigger and flies on as long as the way is open for 2.5 cells: 32 directions, three heights, laser 0 and 4, on the greatest
// mountain of every planet, by the game's own code. Beside it: how many shots land on ground above the floor and change nothing.
//
//   node tools/tunnel.js                       the three modes on six planets, 192 flights each (about twenty seconds)
//   node tools/tunnel.js EARTH1_E_11E_11       some maps
//   --mode=modern,classic      --weapon=laser|atg|bomb       --lanes=12
'use strict';
const { Worker, isMainThread, parentPort } = require('worker_threads'), fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), LEN = 40, SECONDS = 90, TAU = Math.PI * 2;
const JS = ['core', 'tables', 'fixed', 'world', 'weapons', 'ships', 'destruction', 'crystals', 'hangar', 'player', 'combat', 'mission', 'fighters', 'game', 'lockon', 'camera'];
const PLANETS = ['EARTH', 'ICE', 'WARRIOR', 'CHEMICAL', 'DEATH', 'PLASTIC'];

function boot() {
  const c = { console, Buffer }; c.window = c; c.globalThis = c; vm.createContext(c); const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
  for (const n of JS) run('demo/js/sf_' + n + '.js');
  for (const f of fs.readdirSync(path.join(ROOT, 'demo/data')).filter((q) => /^(graphics_|missions|recipes).*\.js$/.test(q)).sort()) run('demo/data/' + f);
  c.load = (map) => { if (!c.SF_MAPS || !c.SF_MAPS[map]) run('demo/maps/' + map + '.js'); return c.SF_MAPS[map]; }; return c;
}
// the middle of the greatest mountain: the most ground within eight cells
function mountain(w) {
  let best = -1, at = [128, 128];
  for (let y = 0; y < 256; y += 4) for (let x = 0; x < 256; x += 4) { let q = 0; for (let j = -8; j <= 8; j += 2) for (let i = -8; i <= 8; i += 2) q += Math.min(140, w.h(x + i, y + j)); if (q > best) { best = q; at = [x, y]; } }
  at.sum = best; return at;
}
// one flight. o: { map, mode, head (1/64 turns), z, pitch, speed (cells a second), level, off: [x, y], weapon, options: more switches } -> { done, cells, seconds, shots, vain }
function fly(c, o) {
  const SF = c.SF, w = new SF.World(c.load(o.map)), H = w.height, idx = (x, y) => ((y & 255) << 8) | (x & 255), [mx, my] = mountain(w); SF.applyGameplayPreset(o.mode); if (o.options) SF.applySwitches(o.options); SF.aimOptions.softAim = false;
  const a = o.head / 64 * TAU, ux = -Math.sin(a), uy = -Math.cos(a), sx = mx + o.off[0] - ux * LEN / 2, sy = my + o.off[1] - uy * LEN / 2; w.poly.fill(0);      // no buildings: this is about the ground
  for (let q = -4; q <= 4; q++) for (let p = -4; p <= 4; p++) H[idx(Math.round(sx) + p, Math.round(sy) + q)] = 17;                             // a flat start, the same in every direction
  let shots = 0, vain = 0; const dig = w.dig.bind(w); w.dig = (x, y, d) => { const up = w.findHeight(x, y) > 0.01, took = dig(x, y, d); if (up) { shots++; if (took === 0) vain++; } return took; };
  const gun = { laser: 0, atg: 1, bomb: 3 }[o.weapon || 'laser'], arms = new Array(13).fill(0); arms[0] = o.level; if (gun) arms[gun] = 5000;
  const g = new SF.Game(w, { perf: { engine: 4, control: 4, shields: 6, weapons: arms }, god: true }), ctl = new SF.PlayerControls(), s = g.ship; g.combat.active = false;
  const open = (k) => { for (let q = 0; q <= 2.5; q += 0.25) if (w.findHeight((sx + ux * (k + q) + 256) % 256, (sy + uy * (k + q) + 256) % 256) / 8 > o.z + (o.pitch < 0 ? 0 : 0.13)) return false; return true; };
  let k = 0, t = 0;
  for (; t < SF.TICK_HZ * SECONDS && k < LEN; t++) {
    s.x = (sx + ux * k + 256) % 256; s.y = (sy + uy * k + 256) % 256; s.z = o.z; s.x_rot = o.head << 14; s.y_rot = Math.round(o.pitch / 360 * (1 << 20)) & SF.ROT_LIMIT; s.z_rot = 0; s.x_dir = s.x_rot; s.y_dir = s.y_rot; s.speed = 256; s.shields = 200;
    ctl.fire = gun; ctl.weapon = gun; g.tick(ctl, { camera: null }); for (const q of [g.lasers, g.destr, g.bonus, g.arsenal, g.combat, g.fighters, s]) if (q && q.events) q.events.length = 0;
    if (open(k)) k += o.speed / SF.TICK_HZ;
  }
  return { done: k >= LEN, cells: k, seconds: t / SF.TICK_HZ, shots, vain };
}
// n flights of every kind: heights of 0.8, 2 and 3.5 cells, the two higher ones with the nose a little down
function plan(map, mode, n, levels) {
  const J = []; for (let i = 0; i < n; i++) for (const [z, speed, pitch] of [[0.8, 5, 0], [2, 5, -4], [3.5, 8, -8]]) for (const level of levels || [0, 4]) J.push({ map, mode, head: Math.round(i * 64 / n) + (i >> 3 & 1), z, speed, pitch, level, off: [((i * 37) % 100) / 100 - 0.5, ((i * 61) % 100) / 100 - 0.5] });
  return J;
}
module.exports = { boot, fly, plan, mountain };

if (!isMainThread) { let c = null; parentPort.on('message', (j) => { let r; try { r = fly(c || (c = boot()), j); } catch (e) { r = { error: String(e.stack).slice(0, 400) }; } parentPort.postMessage(r); }); }
else if (require.main === module) (async () => {
  const a = process.argv.slice(2), opt = (n, d) => { const q = a.find((s) => s.startsWith('--' + n + '=')); return q ? q.slice(n.length + 3) : d; }, t0 = Date.now(), all = fs.readdirSync(path.join(ROOT, 'demo/maps')).map((f) => f.slice(0, -3)), modes = opt('mode', 'original,classic,modern').split(',');
  const named = a.filter((q) => q[0] !== '-'), jobs = [], out = {};
  const c = boot(), greatest = (g) => all.filter((m) => m !== 'index' && c.load(m) && String(c.load(m).graphics).startsWith(g)).map((m) => [m, mountain(new c.SF.World(c.load(m))).sum]).sort((p, q) => q[1] - p[1])[0][0], maps = named.length ? named : PLANETS.map(greatest);
  for (const map of maps) for (const mode of modes) for (const j of plan(map, mode, 32)) jobs.push(Object.assign(j, { weapon: opt('weapon', 'laser') }));
  const total = jobs.length;
  await Promise.all(Array.from({ length: +opt('lanes', 12) }, async () => { const w = new Worker(__filename); while (jobs.length) { const j = jobs.shift(), r = await new Promise((s, e) => { w.removeAllListeners(); w.once('message', s); w.once('error', e); w.postMessage(j); }), id = j.map + ' ' + j.mode; (out[id] = out[id] || []).push(Object.assign(r, { j })); } w.terminate(); }));
  console.log('map'.padEnd(22) + modes.map((m) => m.toUpperCase().padEnd(42)).join('') + '\n' + '-'.repeat(22 + 42 * modes.length));
  for (const map of maps) console.log(map.padEnd(22) + modes.map((m) => { const R = out[map + ' ' + m], bad = R.find((r) => r.error); if (bad) return bad.error; const n = (f) => R.reduce((q, r) => q + f(r), 0); return (R.filter((r) => r.done).length + ' of ' + R.length + ' through in ' + SECONDS + ' s, ' + (100 * n((r) => r.vain) / Math.max(1, n((r) => r.shots))).toFixed(1) + ' % in vain').padEnd(42); }).join(''));
  if (a.includes('--stuck')) for (const id in out) for (const r of out[id]) if (!r.done && !/original/.test(id)) console.log(id, 'heading', (r.j.head * 5.625).toFixed(0), 'height', r.j.z, 'laser', r.j.level, 'at cell', r.cells.toFixed(1), 'of', LEN, 'shots', r.shots, 'in vain', r.vain);
  console.log(total + ' flights in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
})();
