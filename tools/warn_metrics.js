// tools/warn_metrics.js — how often the game warns of a missile, and whether it did before every one that hit: missions flown by the pilot of tests/pilot.js,
// with the page's own sound director (demo/js/sf_audio_director.js) listening in every tick on a mixer that only writes down. Worker threads.
//
//   node tools/warn_metrics.js                        H/14 (eight cruisers), E/5 (a normal one), 6 flights each, MODERN
//   node tools/warn_metrics.js H/14 M/6 --n=12        other missions, more flights
//   --skill=0|1|2     --mode=modern|classic     --max=9000 ticks a flight     --lanes=12     --level=0..8 the ship     --root=DIR another copy of the game
//
// close: warn.close (the blip of a missile that comes near), high: its second, higher call; incoming: warn.incoming (somebody fires at him). Per minute of flight.
// worst 10 s: the most of all these in any ten seconds. dangerous: missiles that came nearer than 20 cells while they could reach him, per minute.
// hits: missiles fired at him that hit him (one meant for a friend beside him cannot be announced: counted apart); warned: how many of them after a warning in the four seconds before, while that missile was on its way; own: how many had spoken themselves; before: the
// median time from the last call to the hit, and from the first call of this missile to its hit.
'use strict';
const { Worker, isMainThread, parentPort } = require('worker_threads'), fs = require('fs'), path = require('path'), vm = require('vm');
const { boot, Flight, Pilot } = require(path.join(__dirname, '..', 'tests', 'pilot.js')), ROOT = path.join(__dirname, '..');
const shipOf = (SF, n) => (n ? Object.assign(SF.hangar.bare(), { laser: n, shields: n, engine: n, control: n, stock: { atg: 10 * n, ata: 10 * n, bomb: 0, beam: 0, multi: 0, mine: 0, ecm: 3 } }) : SF.hangar.bare());

// a sound director beside a flight of tests/pilot.js: it reads every tick before the flight empties its lists. -> { calls: [{ id, t, rate, m }], d }
function listen(c, F, root) {
  const SF = c.SF; if (!SF.AudioDirector) vm.runInContext(fs.readFileSync(path.join(root || ROOT, 'demo/js/sf_audio_director.js'), 'utf8'), c, { filename: 'sf_audio_director' });
  const calls = [], last = new Map(), L = { x: 0, y: 0, z: 0 }, voice = { stop() {}, set() {}, done: true }; let said = null, n = 0;
  const mix = { bank: { preload() {}, ids: () => [], info: () => ({}) }, voices: [], listener: L, dist: (p) => Math.hypot(p.x - L.x, p.y - L.y, p.z - L.z), duck() {}, setListener() {},
    play(id, o) { const was = last.get(id); if (o && o.minGap && was !== undefined && n - was < o.minGap * 25) return null; last.set(id, n); if (id.startsWith('warn.') && was !== n) calls.push({ id, t: n, rate: (o && o.rate) || 1, m: id === 'warn.close' ? said : null }); return voice; } };      // (two quick ones are one call)
  const d = new SF.AudioDirector(mix), at = d.at; d.at = function (e, app) { said = e; return at.call(this, e, app); };
  const app = { ship: F.sh, proxy: F.P, game: F.g, world: F.w, lasers: F.g.lasers, destr: F.g.destr, bonus: F.g.bonus, refX: 0, refY: 0, events: null, hits: null, pullUp: null, watching: false, cam: 'chase' };
  const tick = F.g.tick, R = { calls, d, app, each: null };
  F.g.tick = function (...a) { const r = tick.apply(this, a); n = F.t; app.refX = F.sh.x; app.refY = F.sh.y; Object.assign(L, d.scene(F.P.x >>> 0, F.P.y >>> 0, F.P.z | 0, app)); d.tick(app); if (R.each) R.each(F.t); return r; };
  return R;
}

function fly(j) {
  const c = boot([j.id], { root: j.root }), SF = c.SF, F = new Flight(SF, j.id, { mode: j.mode, seed: j.k * 17, ship: shipOf(SF, j.level) }), P = new Pilot(F, { hand: 'mouse', skill: j.skill, seed: j.k + 1 }), E = listen(c, F, j.root);
  const born = new Map(), near = new Set(), hits = [], list = []; let up = 0, stray = 0;
  E.each = (t) => {
    if (F.M.dock.status === 0 && !F.sh.dead) up++;
    for (const e of F.g.ships.items) if (e.kind === 'weapon' && e.target === F.P && e.owner !== F.P && !born.has(e)) born.set(e, t);
    for (const q of SF.threats(F.g, F.P, list)) if (q.d < 20) near.add(q.e);
    for (const e of F.g.combat.events) if (e.type === 'missileHit' && e.o === F.P) { if (born.has(e.m)) hits.push({ m: e.m, t }); else stray++; }
  };
  while (!F.over && F.t < j.max) { P.think(); F.tick(); }
  const C = E.calls.filter((q) => q.id === 'warn.close' || q.id === 'warn.incoming'), n = (f) => C.filter(f).length; let worst = 0; for (let i = 0; i < C.length; i++) { let k = i; while (k < C.length && C[k].t < C[i].t + 250) k++; worst = Math.max(worst, k - i); }
  const H = hits.map((h) => { const from = born.has(h.m) ? born.get(h.m) : h.t, own = C.filter((q) => q.m === h.m), any = C.filter((q) => q.t <= h.t && q.t >= Math.max(from, h.t - 100)); return { any: any.length > 0, own: own.length > 0, last: any.length ? h.t - any[any.length - 1].t : null, first: own.length ? h.t - own[0].t : null, life: h.t - from }; });
  return { t: F.t, up, close: n((q) => q.id === 'warn.close'), high: n((q) => q.id === 'warn.close' && q.rate > 1.25), incoming: n((q) => q.id === 'warn.incoming'), worst, near: near.size, hits: H, stray, won: F.won, lost: F.count.deaths };
}

module.exports = { listen };
if (!isMainThread) { if (parentPort) parentPort.on('message', (j) => { let r; try { r = fly(j); } catch (e) { r = { error: String(e.stack).slice(0, 500) }; } parentPort.postMessage(r); }); }
else if (require.main === module) (async () => {
  const a = process.argv.slice(2), opt = (n, d) => { const q = a.find((s) => s.startsWith('--' + n + '=')); return q ? q.slice(n.length + 3) : d; }, t0 = Date.now(), N = +opt('n', 6), out = {}, jobs = [];
  let ids = a.filter((q) => q[0] !== '-'); if (!ids.length) ids = ['H/14', 'E/5'];
  for (const id of ids) for (let k = 0; k < N; k++) jobs.push({ id, k, mode: opt('mode', 'modern'), skill: +opt('skill', 1), level: +opt('level', 0), max: +opt('max', 9000), root: opt('root', '') ? path.resolve(opt('root')) : ROOT });
  const total = jobs.length;
  await Promise.all(Array.from({ length: Math.min(total, +opt('lanes', 12)) }, async () => {
    const w = new Worker(__filename);
    while (jobs.length) { const j = jobs.shift(), r = await new Promise((s, e) => { w.removeAllListeners(); w.once('message', s); w.once('error', e); w.postMessage(j); }); (out[j.id] = out[j.id] || []).push(r); }
    w.terminate();
  }));
  const pad = (s, n) => String(s).padStart(n), med = (l) => { l = l.filter((v) => v != null).sort((x, y) => x - y); return l.length ? (l[l.length >> 1] / 25).toFixed(1) + ' s' : '-'; };
  console.log('mission  minutes  dangerous   close  (high)  incoming   both  worst 10 s |  hits  warned   own  last call before  first of its own');
  for (const id of ids) {
    const R = out[id], bad = R.find((r) => r.error); if (bad) { console.log(id.padEnd(8) + 'ERROR ' + bad.error); continue; }
    const S = (f) => R.reduce((s, r) => s + f(r), 0), min = S((r) => r.up) / 1500, H = [].concat(...R.map((r) => r.hits)), per = (f) => (S(f) / min).toFixed(1);
    console.log(id.padEnd(8) + pad(min.toFixed(1), 8) + pad(per((r) => r.near), 11) + pad(per((r) => r.close), 8) + pad('(' + per((r) => r.high) + ')', 8) + pad(per((r) => r.incoming), 10) + pad(per((r) => r.close + r.incoming), 7) + pad(Math.max(...R.map((r) => r.worst)), 12) + ' |' + pad(H.length, 6) + pad(H.filter((h) => h.any).length, 8) + pad(H.filter((h) => h.own).length, 6) + pad(med(H.map((h) => h.last)), 18) + pad(med(H.map((h) => h.first)), 18));
    const no = H.filter((h) => !h.any), stray = S((r) => r.stray); if (no.length) console.log('         without a warning: flown for ' + no.map((h) => (h.life / 25).toFixed(1) + ' s').join(', ')); if (stray) console.log('         and ' + stray + ' that were meant for somebody else');
  }
  console.log(total + ' flights in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
})();
