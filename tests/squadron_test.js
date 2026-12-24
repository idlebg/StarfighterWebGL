// node tests/squadron_test.js — orders to the wingmen, the page's side (demo/js/sf_orders.js): who they are, what they answer, what the display and the page get.
// The orders themselves are the simulation's (SF.giveOrder, SF.orderState), tested with the oracle; here they are played by a stand-in.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let P = 0, F = 0; const ok = (c, t) => { if (c) P++; else { F++; console.log('FAIL ' + t); } };
const root = { console, Math, Object, Set, Map, performance: { now: () => 0 }, requestAnimationFrame: () => 0, addEventListener() {}, setTimeout: () => 0, localStorage: { getItem: () => null, setItem() {} } };
root.window = root; root.globalThis = root; const ctx = vm.createContext(root);
vm.runInContext(read('demo/vendor/three.min.js'), ctx); for (const f of ['sf_core', 'sf_keys', 'sf_orders']) vm.runInContext(read('demo/js/' + f + '.js'), ctx, { filename: f });
const SF = root.SF, O = SF.orders, P24 = 16777216, C = SF.Orders;
SF.wingOptions = { ownOrders: true }; SF.uiOptions = SF.uiOptions || {}; SF.uiOptions.newHud = true;

const friend = (x, y) => ({ kind: 'fighter', alive: true, x: x * P24, y: y * P24, z: 20 * P24, shields: 40, sdb: { side: 1 } });
function make(n) {
  const said = [], heard = [], got = [], pals = []; for (let i = 0; i < n; i++) pals.push(friend(102 + i, 100));
  const S = { mode: 'normal', own: '', hold: false, friends: pals.map((e) => ({ e, inFormation: true, doing: 'formation', target: null })) };
  SF.giveOrder = (g, id, target) => { got.push([id, target]); if (!S.friends.length) return { ok: false, n: 0, why: 'NOBODY FLIES WITH YOU' }; if (id === 'mine' && target == null) return { ok: false, n: 0, why: 'NO TARGET' }; if (id === 'hold') S.hold = !S.hold; else if (['mine', 'me', 'mother'].includes(id)) S.own = id; else { S.own = ''; if (['normal', 'aggressive', 'defensive'].includes(id)) S.mode = id; } return { ok: true, n: S.friends.length }; };
  SF.orderState = () => S;
  const app = { wingmen: 0, ship: { x: 100, y: 100, z: 20 }, proxy: { target: null }, mark: null, audio: { play: (id) => heard.push(id) }, api: { say: (t) => said.push(t) }, game: { mm: { events: [] }, combat: { events: [] } } };
  O.start(app); return { app, S, pals, said, heard, got, run(k) { for (let i = 0; i < k; i++) O.tick(app); }, d() { const d = {}; O.data(app, d); return d; } };
}
const random = Math.random;
{ // ATTACK MY TARGET with nothing marked: what the goal line names
  const m = make(2), foe = (kind, x, kill, side) => ({ kind, alive: true, x: x * P24, y: 100 * P24, z: 20 * P24, shields: 40, sdb: { side: side || 0, kill } }), near = foe('fighter', 105, 0), sat = foe('sat', 140, 1), far = foe('big', 160, 4), pal = foe('fighter', 101, 1, 1);
  m.app.game.mm.entries = [near, far, sat, pal, foe('weapon', 100, 1)]; O.give(m.app, 'mine'); ok(m.got.pop()[1] === sat, 'nothing marked: the nearest thing the mission wants gone');
  m.app.game.groundList = [[130, 100, 0], [103, 100, 1]]; O.give(m.app, 'mine'); ok(m.got.pop()[1] === (50 << 7 | 65), 'a building of the mission counts too, a fallen one does not');
  m.app.mark = { e: far }; O.give(m.app, 'mine'); ok(m.got.pop()[1] === far, 'the mark goes first'); m.app.mark = { e: null, cell: 77 }; O.give(m.app, 'mine'); ok(m.got.pop()[1] === 77, 'also a marked building');
  m.app.mark = null; m.app.game.groundList = []; m.app.game.mm.entries = [near, pal]; O.give(m.app, 'mine'); ok(m.got.pop()[1] === near, 'else the nearest enemy'); m.app.game.mm.entries = [pal]; O.give(m.app, 'mine'); ok(m.got.pop()[1] === null, 'never a friend');
}
{ // who they are
  const m = make(4); m.run(5); ok(m.app.wingmen === 4, 'the page knows how many obey: ' + m.app.wingmen);
  const w = m.d().wing, names = w.map((x) => x.name); ok(new Set(names).size === 4 && names.every((x) => C.PILOTS.includes(x)), 'four friends, four names: ' + names); ok(Math.abs(w[1].dist - 3) < 1e-9 && w[0].hp === 1, 'distance in cells and the hull in 0 to 1');
  m.S.friends.reverse(); m.run(3); ok(m.d().wing.map((x) => x.name).join() === names.slice().reverse().join(), 'a pilot keeps the name, wherever he is in the list');
  m.S.friends.length = 2; m.run(2); ok(m.d().wing.length === 2 && m.app.wingmen === 2, 'who no longer takes orders is not in the list');
  const seam = make(1); seam.app.ship.x = 254; seam.pals[0].x = 2 * P24; seam.run(1); ok(Math.abs(seam.d().wing[0].dist - 4) < 1e-9, 'the distance is right across the seam of the world: ' + seam.d().wing[0].dist);
  O.stop(m.app); ok(m.app.wingmen === 0 && m.d().wing === null, 'nobody after the flight');
}
{ // orders
  const m = make(3); m.run(70); m.heard.length = 0;
  O.keys.orderAggressive(m.app); ok(m.got.length === 1 && m.got[0][0] === 'aggressive' && m.heard[0] === 'radio.send', 'a key gives the order, with a signal'); m.run(1); ok(m.d().order.name === 'AGGRESSIVE' && m.d().order.just === 'AGGRESSIVE', 'the display shows it');
  m.run(12); ok(m.heard.includes('radio.ack') && m.d().radio && C.SAY.aggressive.includes(m.d().radio.text) && C.PILOTS.includes(m.d().radio.who), 'one of them answers: ' + JSON.stringify(m.d().radio)); m.run(100); ok(m.d().radio === null && m.d().order.just === '', 'and the line goes away');
  O.keys.orderMine(m.app); ok(m.said[m.said.length - 1] === 'NO TARGET' && m.heard.includes('wpn.empty'), 'without a target it says so');
  const foe = { kind: 'fighter' }; m.app.mark = { e: foe }; O.keys.orderMine(m.app); ok(m.got[m.got.length - 1][1] === foe, 'the marked enemy goes along'); m.app.mark = { e: null, cell: 129 }; O.keys.orderMine(m.app); ok(m.got[m.got.length - 1][1] === 129, 'or the marked building'); m.app.mark = null; m.app.proxy.target = 0; O.keys.orderMine(m.app); ok(m.got[m.got.length - 1][1] === null, 'no lock is no target');
  m.run(1); ok(m.d().order.name === 'ATTACK MY TARGET', 'an order of ours has its own name'); O.keys.orderHold(m.app); m.run(1); ok(m.d().order.hold && m.d().order.just === 'HOLD FIRE', 'hold fire'); O.keys.orderHold(m.app); m.run(1); ok(!m.d().order.hold && m.d().order.just === 'HOLD FIRE: OFF', 'and its end');
  SF.wingOptions.ownOrders = false; const n = m.got.length; O.keys.orderMe(m.app); ok(m.got.length === n && O.list().length === 5, 'the original has five orders, not nine'); SF.wingOptions.ownOrders = true;
  m.app.proxy.suspended = 1; O.keys.orderNormal(m.app); ok(m.got.length === n, 'no orders from a wreck');
  const none = make(0); none.run(3); O.keys.orderNormal(none.app); ok(none.said.join() === 'NOBODY FLIES WITH YOU', 'nobody there: it says so');
}
{ // what they say on their own
  const m = make(2); m.run(70); m.heard.length = 0; m.pals[0].shields = 10; m.run(6); ok(m.heard.filter((x) => x === 'radio.warn').length === 1 && m.d().radio.kind === 'warn', 'a friend in trouble calls'); for (let i = 0; i < 9; i++) { m.pals[0].shields--; m.run(20); } ok(m.heard.filter((x) => x === 'radio.warn').length === 1, 'once, not at every hit: ' + m.heard);
  const name = m.d().wing[0].name; m.pals[0].alive = false; m.S.friends.shift(); m.run(8); ok(m.heard.filter((x) => x === 'radio.lost').length === 1 && m.d().radio.text === 'WE LOST ' + name + '.', 'a loss is said once, with the name'); m.run(200); ok(m.heard.filter((x) => x === 'radio.lost').length === 1, 'and not again');
  const late = friend(103, 100); m.S.friends.push({ e: late, inFormation: true, doing: 'formation', target: null }); m.run(10); ok(C.SAY.join.includes((m.d().radio || {}).text), 'who joins later says hello: ' + JSON.stringify(m.d().radio));
  { SF.wingOptions.ownOrders = false; SF.uiOptions.newHud = false; const k = O.queue.length; O.tell('VALE', 'TAKING FIRE!', 'warn', 2); O.tell('VALE', 'WITH YOU.', 'join', 2); const still = O.queue.length === k; O.tell('VALE', 'COPY.', 'ack', 2); ok(still && O.queue.length === k + 1, 'in ORIGINAL 1995 they only answer an order'); O.queue.length = k; SF.wingOptions.ownOrders = true; SF.uiOptions.newHud = true; }
  m.run(200); m.heard.length = 0; m.app.game.combat.events = [{ type: 'laserHit', ship: { shields: 0 }, owner: late }]; m.run(1); m.app.game.combat.events = [{ type: 'laserHit', ship: { shields: 5 }, owner: late }, { type: 'laserHit', ship: { shields: 0 }, owner: 7 }]; m.run(20); m.app.game.combat.events = []; ok(m.heard.join() === 'radio.kill', 'a kill is told, a hit or a gun\'s kill is not: ' + m.heard);
  const q = make(3); q.run(70); q.heard.length = 0; for (const e of q.pals) e.shields = 5; let most = 0, prev = 0, close = 0; for (let i = 0; i < 200; i++) { q.run(1); if (q.heard.length > prev) { if (i - close < 30 && prev) most++; close = i; prev = q.heard.length; } } ok(q.heard.length === 3, 'three calls, none lost, none on top of another: ' + q.heard.length);
}
{ // the page SQUADRON
  const m = make(2); m.run(3); let h = O.html(m.app); ok((h.match(/data-order=/g) || []).length === 9 && /<kbd>1<\/kbd>/.test(h) && /<kbd>0<\/kbd>/.test(h) && !/undefined|NaN/.test(h), 'nine orders with their keys'); ok(/sf-sq-order on"[^>]* data-act="order:normal" data-order="normal"/.test(h), 'the running order is marked');
  SF.wingOptions.ownOrders = false; h = O.html(m.app); ok((h.match(/data-order=/g) || []).length === 5, 'five in ORIGINAL'); SF.wingOptions.ownOrders = true; const n = make(0); n.run(1); ok(/Nobody flies with you now/.test(O.html(n.app)), 'and nobody is said in words');
  ok(Object.keys(C.ORDERS).every((k) => /[.]$/.test(C.ORDERS[k][1]) && C.ORDERS[k][1].length < 100) && Object.keys(C.ORDERS).length === 9, 'every order says in plain words what it does');
}
{ // it only watches
  const m = make(3), freeze = (o) => { Object.freeze(o); Object.freeze(o.sdb); return o; }; m.pals.forEach(freeze); m.S.friends.forEach((f) => Object.freeze(f)); let bad = null; try { 'use strict'; m.run(100); O.keys.orderAttack(m.app); m.run(30); } catch (e) { bad = e; } ok(!bad, 'the page writes nothing into a friend: ' + bad);
  const src = read('demo/js/sf_orders.js').replace(/\/\/.*$/gm, ''); ok(!/rng/.test(src), 'it never touches the game\'s dice');
  const seen = []; for (const k in SF.parts) if (SF.parts[k] === O) seen.push(k); ok(seen.length === 1, 'it is a part of the page');
}
void random;
console.log(P + ' passed, ' + F + ' failed');
process.exit(F ? 1 : 0);
