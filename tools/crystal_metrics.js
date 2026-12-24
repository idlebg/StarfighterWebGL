// tools/crystal_metrics.js — are crystals caught? (T-051) The whole simulation (SF.Game): an enemy fighter is shot down ahead of the ship, its
// crystals and the parts of it fly on, and the ship passes the crystals at a given distance and speed. Printed: how many of those it touched were
// taken, how many of all it passed; why one was missed; how long crystals live; how full the ships list gets.
//
//   node tools/crystal_metrics.js            ORIGINAL, CLASSIC and MODERN (about 20 s)
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), P24 = 16777216;
const JS = ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction', 'sf_crystals', 'sf_hangar', 'sf_player', 'sf_combat', 'sf_mission', 'sf_fighters', 'sf_game', 'sf_lockon', 'sf_camera'].map((f) => 'demo/js/' + f + '.js').filter((f) => fs.existsSync(path.join(ROOT, f)));
const DATA = fs.readdirSync(path.join(ROOT, 'demo/data')).filter((f) => /^(graphics_|missions|recipes).*\.js$/.test(f)).sort().map((f) => 'demo/data/' + f);
function boot(map) { const c = { console, Buffer }; c.window = c; c.globalThis = c; vm.createContext(c); for (const f of JS.concat(DATA, ['demo/maps/' + map + '.js'])) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f }); return c; }
const wrap = (d) => ((d + 128) % 256 + 256) % 256 - 128;

function run(mode, opt) {
  const map = 'EARTH1_E_11E_11', c = boot(map), SF = c.SF, O = Object.assign({ speed: 1600, off: 0.4, blow: 200, debris: true }, opt);
  SF.applyGameplayPreset(mode); SF.combatOptions.fighters = false;
  const out = { pass: 0, touched: 0, taken: 0, takenAll: 0, section: 0, other: 0, late: 0, most: 0, life: [] };
  const w = new SF.World(c.SF_MAPS[map]), g = new SF.Game(w, { god: true, fighters: false }), sh = g.ship, ctl = new SF.PlayerControls(); g.combat.defenceTimer = 1e9;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, D = g.destr, TYPES = Object.keys(D.gfx.ships).map(Number).filter((t) => t >> 4 === 1 && (D.gfx.ships[t].nodes || []).length);
  for (let n = 0; n < O.blow; n++) {
    const a = rnd() * 6.283, x0 = rnd() * 256, y0 = rnd() * 256, z0 = 32;
    for (const e of g.ships.items) if (e.kind !== 'player') e.shields = 0;
    const v = O.speed / 4096, lead = Math.round((6 + rnd() * 14) / v); let c0 = null, hx = Math.sin(a), hy = -Math.cos(a); const side = O.off * (rnd() * 2 - 1), up = O.off * (rnd() * 2 - 1);
    sh.x = SF.wrap(x0 - hx * v * lead); sh.y = SF.wrap(y0 - hy * v * lead); sh.z = z0; g.tick(ctl, { pin: () => { sh.savePrev(); } }); sh.x = SF.wrap(x0 - hx * v * lead); sh.y = SF.wrap(y0 - hy * v * lead); sh.z = z0; g.bonus.events.length = 0;
    // an enemy fighter ahead is shot down: up to five parts of it fly on, bits, and the crystals it carries (sf_fighters.js explodeShip)
    const near = new Map(), before = new Set(g.ships.items);
    const ty = TYPES[(rnd() * TYPES.length) | 0], rec = D.gfx.ships[ty], fv = 0.3 + rnd() * 0.3, f = { type: ty, rec, x: Math.round(x0 * P24) >>> 0, y: Math.round(y0 * P24) >>> 0, z: z0 * P24, xr: (rnd() * SF.ROT) | 0, yr: 0, zr: 0, xv: hx * fv * P24 | 0, yv: hy * fv * P24 | 0, zv: 0 };
    for (let k = 0; k < 5; k++) if (O.debris && rnd() < 0.5) D.addShipExplosionSection(f, 63 & ~(1 << k), k, rec);
    for (let loop = 0; loop <= 2; loop++) D.explodeShipFromCollisionBox(f, 8, SF.SHIP_PTR, SF.EXPLOSION_STYLE.LOADS_OF_BITS, 255, loop, rec, 0);
    if (!g.ships.items.some((e) => e.kind === 'bonus' && e.alive)) for (let k = 0; k < 2; k++) g.bonus.addBonus(f.x, f.y, f.z, f.xv + (rnd() - 0.5) * 0.3 * P24, f.yv + (rnd() - 0.5) * 0.3 * P24, (rnd() - 0.5) * 0.2 * P24, (rnd() * 8) | 0);
    for (let t = 0; t < lead + 90; t++) {
      const cs = g.ships.items.filter((e) => e.kind === 'bonus' && e.alive && !before.has(e));
      if (!c0 && t > 1 && cs.length) c0 = cs[(rnd() * cs.length) | 0];
      const secs = g.ships.items.filter((e) => /section/i.test(e.kind) && e.alive); out.most = Math.max(out.most, g.ships.count);
      const was = cs.map((e) => [e, e.hitBy]);
      g.tick(ctl, { pin: () => {
        sh.speed = O.speed; sh.y_rot = sh.z_rot = 0; sh.y_dir = 0; sh.x_rot = sh.x_dir = Math.round(a / 6.28318 * SF.ROT * -1 + SF.ROT * 2) & SF.ROT_LIMIT;
        if (c0 && c0.alive) {                               // steer the line sideways so that it passes the crystal at (side, up)
          const dx = wrap(c0.x / P24 - sh.x), dy = wrap(c0.y / P24 - sh.y), along = dx * hx + dy * hy; if (along > v) { const s = -(dx * hy - dy * hx) + side, k = Math.min(1, 1 / Math.max(1, along / v - 3)); sh.x = SF.wrap(sh.x - hy * -s * k * -1); sh.y = SF.wrap(sh.y + hx * s * k); sh.z += (c0.z / P24 + up - sh.z) * k; }
        } sh.savePrev();
      } });
      const pk = new Set(g.bonus.events.filter((e) => e.type === 'pickup').map((e) => e.b));
      for (const e of cs) {
        // the closest pass of this tick, on the axis that is farthest (the original's box)
        const rx0 = wrap((e.px - sh.p.x * P24) / P24), ry0 = wrap((e.py - sh.p.y * P24) / P24), rz0 = e.pz / P24 - sh.p.z, rx1 = wrap(e.x / P24 - sh.x), ry1 = wrap(e.y / P24 - sh.y), rz1 = e.z / P24 - sh.z;
        let d = 1e9; for (let k = 0; k <= 8; k++) { const q = k / 8; d = Math.min(d, Math.max(Math.abs(rx0 + (rx1 - rx0) * q), Math.abs(ry0 + (ry1 - ry0) * q), Math.abs(rz0 + (rz1 - rz0) * q))); }
        const N = near.get(e) || { d: 1e9, at: 1e9, taken: false, sec: false, by: '' }; N.at = Math.min(N.at, Math.max(Math.abs(rx1), Math.abs(ry1), Math.abs(rz1)));
        if (d < N.d) { N.d = d; if (d <= 0.75) { N.sec = N.sec || secs.length > 0; N.deb = N.sec; const W = was.find((q) => q[0] === e); if (W && W[1] && !W[1].isPlayer) N.by = W[1].kind; } }
        if (pk.has(e)) N.taken = true; near.set(e, N);
      }
      for (const q of [g.combat, g.lasers, g.arsenal, g.destr, g.bonus, sh]) if (q.events) q.events.length = 0;
    }
    for (const [, N] of near) { if (N.taken) out.takenAll++; if (N.d < 3) out.pass++; if (N.d <= 0.75) { out.touched++; if (N.sec) out.deb = (out.deb || 0) + 1; if (N.taken) out.taken++; else if (N.at > 0.75) out.late++; else if (N.by) out.other++; else if (N.sec) out.section++; } }
  }
  // how long one lives when nobody comes
  sh.x = 10; sh.y = 10; sh.z = 60; for (const e of g.ships.items) if (e.kind === 'bonus') e.shields = 0; g.tick(ctl, { pin: () => { sh.z = 60; sh.speed = 256; } });
  const L = []; for (let i = 0; i < 12; i++) L.push(g.bonus.addBonus(150 * P24 >>> 0, (100 + i * 3) * P24, 20 * P24, 0, 0, 0, i & 7)); for (let t = 0; t < 1200; t++) { g.tick(ctl, { pin: () => { sh.z = 60; sh.x = 10; sh.y = 10; sh.speed = 256; } }); L.forEach((e, i) => { if (e && !e.alive && !out.life[i]) out.life[i] = t / 25; }); }
  out.life = out.life.filter(Boolean); return out;
}
module.exports = { run };
if (require.main === module) {
  const { Worker, isMainThread, parentPort, workerData } = require('worker_threads'), pc = (a, b) => (b ? Math.round(100 * a / b) + ' %' : '-').padStart(6);
  const JOBS = []; for (const m of ['original', 'classic', 'modern']) for (const [name, o] of [['through it, speed 800', { speed: 800 }], ['through it, speed 1600', {}], ['through it, speed 4000', { speed: 4000 }], ['the same without debris', { debris: false }], ['1.5 cells beside it', { off: 1.5 }]]) JOBS.push([m, name, o]);
  Promise.all(JOBS.map((j) => new Promise((res, rej) => { const w = new Worker('const c=require(' + JSON.stringify(__filename) + '),{parentPort,workerData}=require("worker_threads");parentPort.postMessage(c.run(workerData[0],workerData[2]))', { eval: true, workerData: j }); w.on('message', res); w.on('error', rej); }))).then((R) => {
    console.log('                                       touched  taken       passed < 3 cells: taken   missed: debris in the list / other hit / between two ticks   list   life s');
    JOBS.forEach((j, i) => { const r = R[i]; console.log(j[0].padEnd(9), j[1].padEnd(28), String(r.touched).padStart(6), pc(r.taken, r.touched), String(r.pass).padStart(12), pc(r.takenAll, r.pass), String(r.section).padStart(16), '/', String(r.other).padStart(3), '/', String(r.late).padStart(3), String(r.most).padStart(25), ' with debris', r.deb || 0, '  ', Math.min(...r.life).toFixed(1) + '-' + Math.max(...r.life).toFixed(1)); });
  });
}
