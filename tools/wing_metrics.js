// tools/wing_metrics.js — what the wingmen are worth (demo/js/sf_wing.js): missions x switches x orders, flown by the pilot of
// tests/pilot.js, who steers with the page's own controls, sees late and shakes. Every variant flies the same seeds. Worker threads.
//
//   node tools/wing_metrics.js                         every mission with wingmen: without and with our switches, 24 flights each
//   node tools/wing_metrics.js H/8 E/2 --n=48          some missions, more flights
//   --sets=off,on,sense,speed,care,on-care             which switches of SF.wingOptions are on (off: the wingmen of 1995; on: all; on-X: all but X)
//   --orders=none,me,mother,mine,aggressive,attack,hold    a standing order, given again whenever it has ended (needs no switch here); a+b: a, then b
//   --level=4          the ship all bars at 4 (else the bare ship and the crystals the hangar puts there: SF.hangar.advice)
//   --skill=0|1|2      how good the pilot is (1)       --mode=modern|classic       --god=1       --max=15000 ticks a flight       --lanes=12
//   --tune=stick:600,burst:4    other numbers for SF.WING_SKILL (sf_wing.js)       --raw=FILE    every flight as a line of JSON
'use strict';
const { Worker, isMainThread, parentPort } = require('worker_threads'), path = require('path'), fs = require('fs');
const { boot, Flight, Pilot } = require(path.join(__dirname, '..', 'tests', 'pilot.js'));
const NAMES = ['wingSense', 'wingSpeed', 'wingCare'], P24 = 16777216, MODES = ['normal', 'aggressive', 'defensive'];
const isFriend = (e) => e && e.sdb.side === 1 && (e.type >> 4) === 1, big = (e) => (e.type >> 4) === 2, far = (a, b) => Math.max(Math.abs((a.x - b.x) | 0), Math.abs((a.y - b.y) | 0), Math.abs((a.z - b.z) | 0)) / P24;
const shipOf = (SF, n) => (n ? Object.assign(SF.hangar.bare(), { laser: n, shields: n, engine: n, control: n, stock: { atg: 10 * n, ata: 10 * n, bomb: 0, beam: 0, multi: 0, mine: 0, ecm: 3 } }) : SF.hangar.bare());
function switches(set) { const o = { ownOrders: true }; for (const k of NAMES) { const q = k.slice(4).toLowerCase(); o[k] = set === 'on' || (set.startsWith('on-') ? !set.slice(3).split('-').includes(q) : set.split('+').includes(q)); } return o; }

const boots = new Map();
function fly(j) {
  if (!boots.has(j.id)) { boots.clear(); boots.set(j.id, boot([j.id])); }
  const SF = boots.get(j.id).SF, F = new Flight(SF, j.id, { mode: j.mode, seed: j.k * 17, ship: shipOf(SF, j.level), god: j.god }); SF.wingOptions = switches(j.set); if (j.tune) for (const q of j.tune.split(',')) { const [k, v] = q.split(':'); SF.WING_SKILL[k] = +v; }
  const { M, g } = F, P = new Pilot(F, { hand: 'mouse', skill: j.skill, seed: j.k + 1 }), all = M.entries.filter(Boolean), pals = all.filter(isFriend), wards = all.filter((e) => e.sdb.kill === 2 || e.sdb.kill === 3);
  const was = new Map(), last = new Map(), r = { by: { pilot: 0, pals: 0, rest: 0 }, must: { pilot: 0, pals: 0, rest: 0 }, bigs: { pilot: 0, pals: 0, rest: 0 }, last: 0, ours: 0, pilotAt: [], palsAt: [], near: [], rest: {}, dmg: { pilot: 0, pals: 0 }, hurt: { foe: 0, ground: 0, pal: 0, pilot: 0, crash: 0 }, died: { foe: 0, ground: 0, pal: 0, pilot: 0, crash: 0 }, palsOnPilot: 0, palsOnWard: 0, given: 0 };
  const orders = j.order === 'none' ? [] : j.order.split('+'), who = (by) => (by === SF.PLAYER_REF || by === g.proxy ? 'pilot' : by && by.sdb ? (by.sdb.side === 1 ? 'pals' : 'foe') : typeof by === 'number' && by >= 0 ? 'ground' : '');
  // who has hit a ship last: the simulation forgets it within the tick
  // (when: a loss of shields without a hit in the same tick is a crash, and so is a death more than two seconds after the last hit)
  const watch = (e) => { let v = e.whoHit; Object.defineProperty(e, 'whoHit', { configurable: true, enumerable: true, get: () => v, set(x) { v = x; if (x !== -1) { last.set(e, x); when.set(e, F.t); } } }); seen.add(e); }, seen = new Set(), when = new Map(), ago = (e) => F.t - 1 - (when.has(e) ? when.get(e) : -999);
  let sh = F.sh.shields; const t0 = process.hrtime.bigint();
  while (!F.over && F.t < j.max) {
    if (F.t > 30 && F.t % 25 === 0) for (const id of orders) {
      const S = SF.orderState(g); if (!S.friends.length) break;
      if (MODES.includes(id) ? S.mode === id : id === 'attack' ? !S.friends.some((f) => f.inFormation) : id === 'regroup' ? !S.friends.some((f) => !f.inFormation) : id === 'hold' ? S.hold : S.own === id) continue;
      const foes = id === 'mine' ? all.filter((e) => e.alive && e.sdb.side === 0 && (e.sdb.kill === 1 || e.sdb.kill === 4)).sort((a, b) => far(a, g.proxy) - far(b, g.proxy)) : [];
      if (SF.giveOrder(g, id, foes[0] || null).ok) r.given++;
    }
    for (const e of g.ships.items) if (e.sdb && !seen.has(e)) watch(e);
    P.think(); F.tick();
    for (const e of all.concat(g.ships.items.filter((q) => q.sdb && q.sdb.sdbType === 1))) {
      const b = was.has(e) ? was.get(e) : e.shields, now = e.alive ? e.shields : 0; was.set(e, now); if (now >= b) { continue; }
      const by = ago(e) <= (now <= 0 ? 50 : 0) ? who(last.get(e)) : '', foe = e.sdb.side === 0, must = e.sdb.kill === 1 || e.sdb.kill === 4;
      if (foe) { const w = by === 'pilot' || by === 'pals' ? by : 'rest'; if (w !== 'rest') r.dmg[w] += b - now; if (now <= 0 && b > 0) { r.by[w]++; if (w === 'pals' && big(last.get(e))) r.ours++; if (must) r.must[w]++; if (big(e)) r.bigs[w]++; if (w === 'rest') r.rest[by || 'crash'] = (r.rest[by || 'crash'] || 0) + 1; if (F.t > 100) r.last = F.t; if (w === 'pals') { r.palsAt.push(F.t); r.near.push(+far(e, g.proxy).toFixed(0)); } else if (w === 'pilot') r.pilotAt.push(F.t); } }
      else { const k = by === 'pals' ? 'pal' : by || 'crash'; if (isFriend(e)) { r.hurt[k] += b - now; if (now <= 0 && b > 0) r.died[k]++; } else if (by === 'pals') r.palsOnWard += b - now; }
    }
    if (F.sh.shields < sh && who(last.get(g.proxy)) === 'pals') r.palsOnPilot += sh - F.sh.shields; sh = F.sh.shields;
  }
  return Object.assign(r, { won: F.status === 'missioncompleted', over: F.over, why: F.over && F.status !== 'missioncompleted' ? String(F.why || g.combat.failedWhy || 'no ships left').toLowerCase() : '', t: F.t, lost: F.count.deaths,
    pals: pals.length, palsLeft: pals.filter((e) => e.alive).length, wards: wards.length, wardsLeft: wards.filter((e) => e.alive).length, foesLeft: all.filter((e) => e.sdb.side === 0 && e.alive).length, ms: Number(process.hrtime.bigint() - t0) / 1e6 / F.t });
}

if (!isMainThread) parentPort.on('message', (j) => { let r; try { r = fly(j); } catch (e) { r = { error: String(e.stack).slice(0, 400) }; } parentPort.postMessage(r); });
else (async () => {
  const a = process.argv.slice(2), opt = (n, d) => { const q = a.find((s) => s.startsWith('--' + n + '=')); return q ? q.slice(n.length + 3) : d; }, t0 = Date.now(), N = +opt('n', 24), jobs = [], out = {};
  let ids = a.filter((q) => q[0] !== '-'); if (!ids.length) { const c = boot([]); ids = c.SF_MISSIONS.missions.filter((m) => m.ships.some((s) => s.side === 1 && (s.type >> 4) === 1) && /^[TEMH]/.test(m.id)).map((m) => m.id); }
  const cols = []; for (const order of opt('orders', 'none').split(',')) for (const set of opt('sets', 'off,on').split(',')) cols.push({ order, set, name: (order === 'none' ? '' : order + ' ') + set });
  for (const id of ids) cols.forEach((c, i) => { for (let k = 0; k < N; k++) jobs.push({ id, i, k, order: c.order, set: c.set, level: +opt('level', 0), skill: +opt('skill', 1), mode: opt('mode', 'modern'), god: !!+opt('god', 0), tune: opt('tune', ''), max: +opt('max', 15000) }); });
  const total = jobs.length, raw = opt('raw', '') ? fs.createWriteStream(opt('raw', '')) : null;
  await Promise.all(Array.from({ length: Math.min(total, +opt('lanes', 12)) }, async () => {
    const w = new Worker(__filename);
    while (jobs.length) { const j = jobs.shift(), r = await new Promise((s, e) => { w.removeAllListeners(); w.once('message', s); w.once('error', e); w.postMessage(j); }), o = out[j.id] = out[j.id] || []; (o[j.i] = o[j.i] || []).push(r); if (raw) raw.write(JSON.stringify(Object.assign({ j }, r)) + '\n'); }
    w.terminate();
  }));
  const pad = (s, n) => String(s).padStart(n), sums = cols.map(() => ({ won: 0, pals: 0, kills: 0, his: 0, left: 0, lost: 0, n: 0 }));
  // (ours: shot by the big ships of our side; his part: he against the wingmen)
  console.log('                                   ------ enemies shot by --------- his  targets by  damage    wingmen                        lost to            wards  pilot   friends\' shots at');
  console.log('mission wingmen              won  time  pilot friends ours others left  part  him them  friends   left    foes guns friends pilot crash        left   lost    pilot wards');
  for (const id of ids) cols.forEach((c, i) => {
    const R = (out[id] || [])[i] || [], bad = R.find((r) => r.error); if (bad) { console.log(id.padEnd(8) + c.name + ' ERROR ' + bad.error); return; }
    const av = (f, d) => (R.reduce((s, r) => s + f(r), 0) / Math.max(1, R.length)).toFixed(d === undefined ? 1 : d), W = R.filter((r) => r.won), s = sums[i];
    s.won += W.length; s.n += R.length; s.pals += +av((r) => r.pals); s.left += +av((r) => r.palsLeft); s.kills += +av((r) => r.by.pals - r.ours); s.his += +av((r) => r.by.pilot); s.lost += +av((r) => r.lost);
    const why = {}; R.filter((r) => !r.won).forEach((r) => { const k = r.over ? r.why : 'time'; why[k] = (why[k] || 0) + 1; });
    console.log((i ? '' : id).padEnd(8) + c.name.padEnd(20) + pad(W.length + '/' + R.length, 6) + pad(W.length ? Math.round(W.reduce((q, r) => q + r.t, 0) / W.length / 25) + 's' : '-', 6) + pad(av((r) => r.by.pilot), 7) + pad(av((r) => r.by.pals - r.ours), 8) + pad(av((r) => r.ours), 5) + pad(av((r) => r.by.rest), 7) + pad(av((r) => r.foesLeft), 5) + pad(Math.round(100 * R.reduce((q, r) => q + r.by.pilot, 0) / Math.max(1, R.reduce((q, r) => q + r.by.pilot + r.by.pals - r.ours, 0))) + '%', 6) + pad(av((r) => r.must.pilot), 5) + pad(av((r) => r.must.pals), 5) + pad(av((r) => r.dmg.pals, 0), 9)
      + pad(av((r) => r.palsLeft) + ' of ' + (R[0] ? R[0].pals : 0), 12) + pad(av((r) => r.died.foe), 6) + pad(av((r) => r.died.ground), 5) + pad(av((r) => r.died.pal), 8) + pad(av((r) => r.died.pilot), 6) + pad(av((r) => r.died.crash), 6) + pad(av((r) => r.wardsLeft) + ' of ' + (R[0] ? R[0].wards : 0), 12) + pad(av((r) => r.lost), 7)
      + pad(av((r) => r.palsOnPilot, 0), 9) + pad(av((r) => r.palsOnWard, 0), 6) + '  ' + Object.entries(why).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([k, n]) => n + ' ' + k).join(', '));
  });
  console.log('\nall missions: ' + cols.map((c, i) => c.name + ' ' + sums[i].won + ' of ' + sums[i].n + ' won, wingmen shot ' + sums[i].kills.toFixed(0) + ', the pilot ' + sums[i].his.toFixed(0) + ', ' + sums[i].left.toFixed(0) + ' of ' + sums[i].pals.toFixed(0) + ' came home, pilot lost ' + sums[i].lost.toFixed(1) + ' ships').join(' | ') + '\n' + total + ' flights in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
})();
