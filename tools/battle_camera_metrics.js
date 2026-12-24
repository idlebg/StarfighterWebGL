// tools/battle_camera_metrics.js — how calm the camera of a watched battle is: the same battle, flown without a page at 25 ticks and 75
// pictures a second, once with the camera AS IN 1995 and once CALM (sf_battle_view.js, sf_calm_cam.js).
//   node tools/battle_camera_metrics.js [seconds] [--own] [--log]     --own: 12 + 3 a side on another map; --log: every shot
// A shot is what lies between two jumps of the picture (AS IN 1995) or two choices of the calm camera.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..');
const S = require('../tests/sim_state.js'), P24 = 16777216, FPT = 3, DT = 0.04 / FPT;

function boot(cfg) {
  const c0 = { preset: 'D/2' }, ctx = S.loadGame(['ACADEMY2_TRNING', 'WARRIOR1_BLNKBLNK'].filter((m) => fs.existsSync(path.join(ROOT, 'demo/maps', m + '.js')))), SF = ctx.SF;
  ctx.self = ctx; ctx.document = undefined;
  for (const f of ['vendor/three.min.js', 'js/sf_battle_view.js', 'js/sf_calm_cam.js']) if (fs.existsSync(path.join(ROOT, 'demo', f))) vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', f), 'utf8'), ctx, { filename: f });
  const b = SF.battleConfig(cfg || c0), world = new SF.World(ctx.SF_MAPS[SF.battleMap(b)]), game = new SF.Game(world, { battle: b });
  return { ctx, SF, world, game };
}
// flies a battle with a camera on it. calm: which one. each(cam, t, jump): after every picture
function fly(calm, seconds, cfg, each) {
  const { ctx, SF, world, game } = boot(cfg), B = game.battle, THREE = ctx.THREE;
  SF.app = { ships: game.ships, opts: { battleCam: calm ? 'calm' : 'original' }, game, world, pose: null };
  const view = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 6000), cam = new (SF.CalmCam || SF.BattleCam)(world), out = { cuts: [0], jumps: 0, under: 0, turn: [], speed: [], cam };
  let px = null, pq = new THREE.Quaternion(), t = 0;
  for (let k = 0; k < seconds * 25 && !B.over; k++) {
    game.tick(); for (const o of [game.ship, game.lasers, game.destr, game.bonus, game.arsenal, game.combat, game.fighters, game.mm]) if (o) o.events.length = 0;
    if (cam.event) for (const e of B.events) cam.event(e); B.events.length = 0;
    for (let i = 0; i < FPT; i++) {
      cam.update(view, B.director, (i + 1) / FPT, DT); t += DT;
      const x = -view.position.x / SF.CELL, y = view.position.z / SF.CELL, z = view.position.y / SF.CELL;
      if (px) {
        const d = Math.hypot(SF.wrapDelta(x - px.x), SF.wrapDelta(y - px.y), z - px.z), a = 2 * Math.acos(Math.min(1, Math.abs(pq.dot(view.quaternion)))) * 180 / Math.PI, jump = d > 0.8;
        if (jump) { out.jumps++; out.cuts.push(t); } else { out.turn.push(a / DT); out.speed.push(d / DT); }
        if (each) each(cam, t, jump, { d, a, view });
      }
      if (z < Math.max(0, world.meshHeight(SF.wrap(x), SF.wrap(y))) / SF.STEPS_PER_CELL) out.under++;
      px = { x, y, z }; pq.copy(view.quaternion);
    }
  }
  out.seconds = t; return out;
}
const pct = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(b.length * p))] : 0; };
function table(name, times, o) {
  const len = times.map((t, i) => (i + 1 < times.length ? times[i + 1] : o.seconds) - t).slice(0, -1);
  console.log(name.padEnd(14), 'shots', String(len.length + 1).padStart(3), ' a minute', (times.length / o.seconds * 60).toFixed(1), ' shortest', Math.min(...len).toFixed(1), ' middle', pct(len, 0.5).toFixed(1), ' longest', Math.max(...len).toFixed(1),
    ' under 2 s', len.filter((v) => v < 2).length, ' under 6 s', len.filter((v) => v < 5.99).length, ' jumps', o.jumps, ' turn deg/s p50', pct(o.turn, 0.5).toFixed(0), 'p95', pct(o.turn, 0.95).toFixed(0), 'max', Math.max(...o.turn).toFixed(0), ' speed cells/s p95', pct(o.speed, 0.95).toFixed(1), 'max', Math.max(...o.speed).toFixed(1), ' under ground', o.under);
}
module.exports = { boot, fly, table };
if (require.main === module) {
  const a = process.argv.slice(2), sec = +a.find((v) => /^\d+$/.test(v)) || 307, cfg = a.includes('--own') ? { map: 'WARRIOR1_BLNKBLNK', friend: { fighters: 12, type: 'mixed', big: 3 }, enemy: { fighters: 12, type: 'mixed', big: 3 }, rule: 'endless', seed: 7 } : null;
  let o = fly(false, sec, cfg); table('AS IN 1995', o.cuts, o);
  o = fly(true, sec, cfg); if (!o.cam.log) return; table('CALM', o.cam.log.map((s) => s.at), o);
  if (a.includes('--log')) for (const s of o.cam.log) console.log(s.at.toFixed(1).padStart(6), s.how.padEnd(5), s.kind.padEnd(9), s.name.padEnd(24), 'because', s.why);
}
