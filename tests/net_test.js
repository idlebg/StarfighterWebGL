// node tests/net_test.js — the tractor beam matrix of M/2 (demo/js/sf_net.js, view only): whose neighbour is who, no beam crosses another, what goes when a satellite dies, who holds the six
// pilots and when they are free; no other mission has a net; nothing of the simulation is written.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..'), P24 = 16777216;
let passes = 0, fails = 0; const ok = (c, what) => { if (c) passes++; else { fails++; console.log('FAIL', what); } };
const c = { console: { log() {}, warn() {}, error: console.error }, performance, Math }; c.window = c.self = c.globalThis = c; vm.createContext(c);
const load = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f }), v = (value) => ({ value });
load('demo/vendor/three.min.js'); load('demo/js/sf_core.js'); load('demo/data/missions.js'); const SF = c.SF, THREE = c.THREE, early = [];
SF.gfx = { fxScene: new THREE.Scene(), fxDepth: v(null), fxInvProj: v(new THREE.Matrix4()), fxRes: v(new THREE.Vector2()), fxSoft: v(1), sharedUniforms: (x) => Object.assign({ uTime: v(0) }, x), early: (m, o) => { early.push(o); return m; } }; load('demo/js/sf_net.js');

const M = c.SF_MISSIONS.missions, m2 = M.find((m) => m.id === 'M/2'), sats = m2.ships.filter((s) => s.type === 80), S = sats.map((s) => s.start), F = SF.netFields(S);
ok(sats.length === 8 && F.T.length === 10 && F.E.length === 17, 'eight satellites, ten fields, seventeen beams ' + [F.T.length, F.E.length]);
{
  const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]); let cross = 0, area = 0; for (let i = 0; i < F.E.length; i++) for (let j = i + 1; j < F.E.length; j++) { const [a, b] = F.E[i].map((k) => S[k]), [p, q] = F.E[j].map((k) => S[k]); if (F.E[i].some((k) => F.E[j].includes(k))) continue; if (side(a, b, p) * side(a, b, q) < 0 && side(p, q, a) * side(p, q, b) < 0) cross++; }
  for (const t of F.T) area += Math.abs(side(S[t[0]], S[t[1]], S[t[2]])) / 2; ok(cross === 0, 'no beam crosses another'); ok(Math.abs(area - 1935) < 1 || area > 1800, 'the fields cover the net: ' + area + ' square cells'); ok(new Set(F.E.flat()).size === 8, 'every satellite holds a part of it');
}
{
  const ent = (s, i) => ({ id: i, kind: s.type === 80 ? 'sat' : s.type === 33 ? 'big' : 'fighter', type: s.type, alive: true, sdb: { side: s.side, kill: s.kill, alive: 1 }, x: s.start[0] * P24, y: s.start[1] * P24, z: s.start[2] * P24 }), world = (id) => { const m = M.find((q) => q.id === id); return { mission: m, mm: {}, ships: { items: m.ships.map(ent) } }; };
  const at = (e) => [SF.sx(SF.unwrapNear(e.x / P24, 128)), SF.sy(e.z / P24), SF.sz(SF.unwrapNear(e.y / P24, 128))], fx = { sparks() {}, glow() {} }, app = { refX: 128, refY: 128, _alpha: 0.5, time: 1, mode: 'flight', fx, crafts: { pose(e, a, x, y, o) { o.pos.set(...at(e)); return o; } }, fighterView: { pose(e, a, x, y, pos) { pos.set(...at(e)); return pos; } }, pose: { pos: new THREE.Vector3(9999, 0, 0) } };
  SF.callParts('boot', app); const N = app.net; ok(early.length === 3 && early.every((o) => o.fx), 'its three materials are translated before the first picture');
  for (const id of ['T/8', 'E/12', 'H/12']) { SF.callParts('map', app, world(id), {}); if (N.on || N.group.visible) ok(false, id + ' has a net'); } const g = world('M/2'); SF.callParts('map', app, g, {}); ok(N.on && N.held.length === 6 && N.sats.length === 8, 'only M/2 has one; six pilots hang in it');
  const before = JSON.stringify(g.ships.items), step = (n, dt) => { for (let i = 0; i < n; i++) SF.callParts('frame', app, null, dt); }; step(40, 0.05);
  ok(JSON.stringify(g.ships.items) === before, 'nothing of the simulation is written'); ok(N.beams.n === 17 + 8 + 6 && N.cages.n === 6 && N.web.g.drawRange.count === 30, 'seventeen beams, eight knots, six pulls, six cages, ten fields ' + [N.beams.n, N.cages.n, N.web.g.drawRange.count]);
  const near = (h) => N.sats.filter((s) => s.alive).sort((a, b) => { const d = (s) => Math.hypot(SF.wrapDelta((s.e.x - h.e.x) / P24), SF.wrapDelta((s.e.y - h.e.y) / P24), (s.e.z - h.e.z) / P24); return d(a) - d(b); })[0]; ok(N.held.every((h) => h.by === near(h) && h.grip === 1), 'every pilot is held by the satellite next to him');
  const first = N.held[0].by, its = F.E.filter((e) => e.includes(first.i)).length, fields = F.T.filter((t) => t.includes(first.i)).length; first.e.alive = false; step(1, 0.05); ok(N.held[0].by !== first && N.held[0].grip < 1 && N.held[0].by === near(N.held[0]), 'its satellite is gone: the next one takes him'); step(60, 0.05);
  ok(N.beams.n === 17 - its + 7 + 6 && N.web.g.drawRange.count === 30 - fields * 3 && fields > 0, 'its beams and its fields are gone: the net is open there ' + [its, fields]);
  for (const s of N.sats) s.e.alive = false; step(2, 0.05); ok(N.held.every((h) => h.by === null) && N.cages.n === 6, 'with the last one nobody pulls'); step(60, 0.05); ok(N.beams.n === 0 && N.cages.n === 0 && N.web.g.drawRange.count === 0, 'and all is dark'); ok(!Object.keys(SF.partErrors).length, 'no error in the part ' + JSON.stringify(SF.partErrors));
}
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
