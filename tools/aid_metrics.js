// tools/aid_metrics.js — what the help after two failed tries is worth (demo/js/sf_aid.js): a table mission x (without help, step 1, step 2),
// flown by the pilot of tests/pilot.js, who steers with the page's own controls, sees late and shakes. Worker processes side by side.
//
//   node tools/aid_metrics.js                          every mission, 4 flights each, the bare ship, MODERN (about two minutes)
//   node tools/aid_metrics.js H/7 H/13 H/14 --n=8      some missions, more flights
//   --level=0,2,4      the same without help, with ships of these levels (what SF.hangar.ADVICE is made from)
//   --odds             with --level=0,2,3,4,5: the lines for SF.hangar.ODDS (what the mission list calls hard)
//   --plan=soft:0.5,hull:0.5     another plan beside the two steps (names: MEASURES in sf_aid.js)
//   --skill=0|1|2      how good the pilot is (1)       --hand=mouse|keys       --mode=modern|classic       --max=30000 ticks a flight       --lanes=24
'use strict';
const { Worker, isMainThread, parentPort } = require('worker_threads'), path = require('path');
const { boot, Flight, Pilot } = require(path.join(__dirname, '..', 'tests', 'pilot.js'));

const shipOf = (SF, n) => (n ? Object.assign(SF.hangar.bare(), { laser: n, shields: n, engine: n, control: n, stock: { atg: 10 * n, ata: 10 * n, bomb: 0, beam: 0, multi: 0, mine: 0, ecm: 3 } }) : SF.hangar.bare());
function fly(j) {
  const c = boot([j.id]), F = new Flight(c.SF, j.id, { mode: j.mode, seed: j.k * 17, ship: shipOf(c.SF, j.level), help: j.help }), P = new Pilot(F, { hand: j.hand, skill: j.skill, seed: j.k + 1 });
  while (!F.over && F.t < j.max) { P.think(); F.tick(); }
  const won = F.status === 'missioncompleted'; return { won, s: Math.round(F.t / 25), lost: F.count.deaths, why: won ? '' : F.over ? String(F.why || F.g.combat.failedWhy || 'no ships left').toLowerCase() : 'time of the test' };
}

if (!isMainThread) parentPort.on('message', (j) => { let r; try { r = fly(j); } catch (e) { r = { error: String(e.stack).slice(0, 300) }; } parentPort.postMessage(r); });
else (async () => {
  const a = process.argv.slice(2), opt = (n, d) => { const q = a.find((s) => s.startsWith('--' + n + '=')); return q ? q.slice(n.length + 3) : d; }, t0 = Date.now(), N = +opt('n', 4), out = {}, jobs = [];
  let ids = a.filter((q) => q[0] !== '-'); if (!ids.length) { const c = boot([]); ids = c.SF_MISSIONS.missions.filter((m) => 'TEMH'.indexOf(m.id[0]) >= 0 && !c.SF.missionNeeds(m).length).map((m) => m.id); }
  const parse = (t) => Object.fromEntries(t.split(',').map((q) => { const [k, v] = q.split(':'); return [k, +v]; })), levels = opt('level', ''), plan = opt('plan', '');
  const cols = levels ? levels.split(',').map((n) => ({ name: 'level ' + n, level: +n, help: 0 })) : [{ name: 'without', level: 0, help: 0 }, { name: 'step 1', level: 0, help: 1 }, { name: 'step 2', level: 0, help: 2 }].concat(plan ? [{ name: plan.slice(0, 20), level: 0, help: parse(plan) }] : []);
  cols.forEach((c, i) => { for (const id of ids) for (let k = 0; k < N; k++) jobs.push({ id, k, i, level: c.level, help: c.help, mode: opt('mode', 'modern'), hand: opt('hand', 'mouse'), skill: +opt('skill', 1), max: +opt('max', 30000) }); });
  const total = jobs.length;
  await Promise.all(Array.from({ length: Math.min(total, +opt('lanes', 24)) }, async () => {
    const w = new Worker(__filename);
    while (jobs.length) { const j = jobs.shift(), r = await new Promise((s, e) => { w.removeAllListeners(); w.once('message', s); w.once('error', e); w.postMessage(j); }), o = out[j.id] = out[j.id] || []; (o[j.i] = o[j.i] || []).push(r); }
    w.terminate();
  }));
  const sum = cols.map(() => 0), W = 30; console.log('mission ' + cols.map((c) => c.name.padEnd(W)).join('') + '\n' + '-'.repeat(8 + W * cols.length));
  for (const id of ids) console.log(id.padEnd(8) + cols.map((c, i) => { const R = out[id][i], bad = R.find((r) => r.error); if (bad) return ('ERROR ' + bad.error).padEnd(W); const won = R.filter((r) => r.won).length, no = R.find((r) => !r.won); sum[i] += won; return (won + '/' + N + ' ' + Math.round(R.reduce((s, r) => s + r.s, 0) / N) + ' s' + (no ? ' ' + no.why.slice(0, 16) : '')).padEnd(W); }).join(''));
  // the table of sf_hangar.js: percent won at every level, made to rise with the level (six flights are few: neighbours that fall are averaged), without the missions that are won nearly always
  if (a.includes('--odds')) for (const id of ids) {
    const B = []; cols.forEach((c, i) => { B.push([out[id][i].filter((r) => r.won).length / out[id][i].length, 1]); while (B.length > 1 && B[B.length - 2][0] > B[B.length - 1][0]) { const q = B.pop(), p = B.pop(); B.push([(p[0] * p[1] + q[0] * q[1]) / (p[1] + q[1]), p[1] + q[1]]); } });
    const T = B.flatMap(([v, n]) => Array(n).fill(Math.round(v * 100))); if (T[0] < 80) console.log("'" + id + "': [" + T.join(', ') + '],');
  }
  console.log('all     ' + sum.map((n) => (n + ' of ' + ids.length * N).padEnd(W)).join('') + '\n' + total + ' flights in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
})();
