// node tests/touch_test.js — flying with fingers (T-075; demo/js/sf_touch.js) without a browser: where the controls stand on real phones and tablets in every look of the
// display, what each finger does, that the glass is a gamepad like any other (the same ship, tick by tick, in all three modes), that a computer without fingers gets
// nothing of it, and that no text for fingers names a key. In a real Chrome with real touches: tools/touch_try.js (every button), tools/touch_flight.js (T/1 won).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passes = 0, fails = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL ' + msg); } };

// a page without a picture: elements that only remember what they are told
const ctx2d = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? (s) => ({ width: String(s).length * 7 }) : /^create/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
function boot(coarse) {
  const made = [], heard = [], cls = new Set(), store = {};
  const el = (tag) => { const e = { tagName: String(tag || 'div').toUpperCase(), style: { setProperty() {}, removeProperty() {} }, dataset: {}, hidden: false, id: '', className: '', innerHTML: '', textContent: '', width: 0, height: 0, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild(k) { return k; }, remove() {}, addEventListener(n) { heard.push(n); }, setAttribute() {}, querySelector: () => el(), querySelectorAll: () => [], getContext: (t) => (t === '2d' ? ctx2d : null), getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) }; made.push(e); return e; };
  const body = el('body'); body.classList = { add: (n) => cls.add(n), remove: (n) => cls.delete(n), toggle: (n, on) => (on ? cls.add(n) : cls.delete(n)), contains: (n) => cls.has(n) };
  const c = { console, Math, Buffer, performance, setTimeout, clearTimeout, setInterval: () => 0, URLSearchParams, innerWidth: 844, innerHeight: 390, devicePixelRatio: 3, Path2D: function () {}, matchMedia: (q) => ({ matches: !!coarse && /pointer: coarse/.test(q) }), addEventListener(n) { heard.push(n); }, requestAnimationFrame: () => 0, location: { href: 'http://x/' }, navigator: {},
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } }, document: { body, documentElement: el('html'), createElement: el, getElementById: () => null, addEventListener(n) { heard.push(n); }, hidden: false, querySelector: () => null, querySelectorAll: () => [] } };
  c.globalThis = c; c.window = c; c.self = c; vm.createContext(c);
  const srcs = [...read('demo/index.html').matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]);
  const NEED = /^(maps\/index|data\/(missions|menu_pictures)|js\/sf_(core|version|keys|options|tables|fixed|world|weapons|ships|crystals|hangar|battle_cfg|player|mission|controls|steer|hints|letters|pen|glass|labels|visor_draw|visor|panels|briefs|briefs_space|help|frontend|menu_title|menu_options|menu_battle|menu_ship|menu_free|aid|touch))\.js$/;
  for (const f of srcs) if (NEED.test(f)) vm.runInContext(read('demo/' + f), c, { filename: f });
  c.SF.crystalSvg = () => '<svg></svg>'; c.SF.UI = { sectorOf: () => '4D' }; return { c, SF: c.SF, made, heard, cls };
}
const P = boot(true), { SF } = P, T = SF.touch, { layout, corners, Hand } = SF.Touch, hyp = Math.hypot;

// ---- where everything stands. Real windows: phones with and without the bars of their browser, small ones, tablets lying and standing
const PHONES = [[568, 320], [640, 300], [640, 360], [667, 331], [667, 375], [740, 360], [780, 360], [812, 375], [844, 334], [844, 390], [896, 414], [915, 412], [932, 430]], TABLETS = [[1024, 700], [1024, 768], [1080, 810], [1133, 744], [1180, 820], [1280, 800], [1366, 1024], [768, 1024], [820, 1180]];
const LOOKS = ['behind', ...SF.Visor.LOOKS]; T.on = true;
const inside = (L, x, y, r) => x - r >= 0 && y - r >= 0 && x + r <= L.w + 0.01 && y + r <= L.h + 0.01, boxGap = (b, k, x, y) => hyp(Math.max(b[0] * k - x, 0, x - (b[0] + b[2]) * k), Math.max(b[1] * k - y, 0, y - (b[1] + b[3]) * k));
for (const [w, h] of [...PHONES, ...TABLETS]) for (const look of [...LOOKS, 'old']) {
  const V = look === 'old' ? null : SF.Visor.layout(look, w, h), L = layout(w, h, V ? corners(V) : {}), B = L.B, ids = Object.keys(B), at = look + ' ' + w + 'x' + h, H = new Hand(() => 0); H.L = L;
  ok(ids.every((i) => inside(L, B[i].x, B[i].y, B[i].r)) && inside(L, L.stick.x, L.stick.y, L.stick.r), at + ': on the glass');
  const near = []; for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const a = B[ids[i]], b = B[ids[j]]; if (hyp(a.x - b.x, a.y - b.y) < a.r + b.r + 5) near.push(ids[i] + '/' + ids[j]); } ok(!near.length, at + ': no two buttons touch: ' + near);
  const V1 = L.lever, on = ids.filter((i) => { const b = B[i], dy = Math.max(V1.y0 - 8 - b.y, 0, b.y - V1.y1 - 8); return hyp(Math.max(Math.abs(b.x - V1.x) - V1.w, 0), dy) < b.r + 3; }); ok(!on.length && V1.y1 - V1.y0 >= 50 && V1.y0 > 40, at + ': the lever is long enough and free: ' + on + ' ' + (V1.y1 - V1.y0).toFixed(0));
  ok(ids.every((i) => B[i].r + 11 * L.u >= 22), at + ': a finger hits every button (44 points or more)'); ok(ids.every((i) => H.at(B[i].x, B[i].y) === i && H.at(B[i].x - B[i].r * 0.9, B[i].y) === i), at + ': and it means that one'); ok(ids.every((i) => i === 'fire' || B[i].r < B.fire.r), at + ': FIRE is the largest');
  ok(H.at(V1.x, V1.y0) === 'lever' && H.at(V1.x, V1.y1 + 14 * L.u) === 'lever' && H.at(L.stick.x, L.stick.y) === '', at + ': the lever from end to end, the stick is free');
  ok(ids.every((i) => hyp(B[i].x - L.stick.x, B[i].y - L.stick.y) > B[i].r + L.stick.r + 40) && L.stick.x + L.stick.r < L.zone.x && B.fire.x - B.fire.r > L.zone.x, at + ': one thumb left, one thumb right');
  if (V) {      // the instruments one has to read all the time are not under a button
    const under = []; for (const n in V.B) { if (/^(warn|toast|radio|sub|tip|gain|hunt|wing|fps|nav)$/.test(n) || (n === 'arms' && /^(slim|behind)$/.test(look)) || V.B[n][0] >= V.W) continue; for (const i of ids) if (boxGap(V.B[n], V.k, B[i].x, B[i].y) < B[i].r - 6) under.push(i + ' on ' + n); } ok(!under.length, at + ': the display stays readable: ' + under);
  }
  ok(L.tablet === (Math.min(w, h) >= 560) && !!B.map === L.tablet && !!B.behind === L.tablet, at + ': MAP and BEHIND have a button of their own where there is room');
  {      // the way back to the whole screen: only where it is asked for, beside the others, and nothing moves for it but the frame counter
    const Lw = layout(w, h, Object.assign(V ? corners(V) : {}, { whole: true })), W = Lw.whole, lv = Lw.lever, far = ids.filter((i) => Lw.B[i].x !== B[i].x || Lw.B[i].y !== B[i].y || hyp(B[i].x - W.x, B[i].y - W.y) < B[i].r + W.r + 5);
    ok(!L.whole && !!W && inside(Lw, W.x, W.y, W.r) && !far.length && W.r + 11 * Lw.u >= 22 && Math.abs(Lw.fps - L.fps - (L.tablet && h > w ? 0 : 52 * L.u)) < 1e-6 && (W.y === B.pause.y) === !(L.tablet && h > w), at + ': the whole screen has a button of its own when it is asked for, in the row or, on a tablet that stands, under it: ' + far);
    ok(hyp(Math.max(Math.abs(W.x - lv.x) - lv.w, 0), Math.max(lv.y0 - 8 - W.y, 0, W.y - lv.y1 - 8)) >= W.r + 3 && hyp(W.x - Lw.stick.x, W.y - Lw.stick.y) > W.r + Lw.stick.r + 40, at + ': it is away from lever and stick');
    if (V) { const under = []; for (const n in V.B) { if (/^(warn|toast|radio|sub|tip|gain|hunt|wing|fps|nav)$/.test(n) || (n === 'arms' && /^(slim|behind)$/.test(look)) || V.B[n][0] >= V.W) continue; if (boxGap(V.B[n], V.k, W.x, W.y) < W.r - 6) under.push(n); } ok(!under.length, at + ': and it covers nothing of the display: ' + under); }
  }
  if (look === 'behind') { const t = L.taps.find((q) => q.id === 'map'), low = t.y > h * 0.5; ok(low === L.tablet, at + ': the round map is not under the thumb'); ok(L.tablet ? h - B.fire.y > 170 : h - B.fire.y < 110, at + ': as high as the hands are'); }
}
{ const a = layout(844, 390), b = layout(1180, 820), c = layout(1366, 1024); ok(b.B.fire.r / a.B.fire.r < 1.16 && c.B.fire.r / a.B.fire.r < 1.16, 'thumbs do not grow with the screen'); ok(layout(390, 844).tall && !layout(844, 390).tall && !layout(820, 1180).tall, 'a phone is turned, a tablet may stand'); }
for (const look of LOOKS) for (const [w, h] of PHONES) {      // the display of a phone: larger, and still nothing meets
  const L = SF.Visor.layout(look, w, h), n = Object.keys(L.B).filter((i) => L.B[i][0] < L.W), B = L.B, at = look + ' ' + w + 'x' + h, meet = []; for (let i = 0; i < n.length; i++) for (let j = i + 1; j < n.length; j++) { const a = B[n[i]], b = B[n[j]]; if (a[0] < b[0] + b[2] - 0.01 && b[0] < a[0] + a[2] - 0.01 && a[1] < b[1] + b[3] - 0.01 && b[1] < a[1] + a[3] - 0.01) meet.push(n[i] + '/' + n[j]); }
  ok(!meet.length, at + ': nothing of the display meets: ' + meet); ok(n.every((i) => B[i][0] >= 0 && B[i][1] >= 0 && B[i][0] + B[i][2] <= L.W + 0.01 && B[i][1] + B[i][3] <= L.H + 0.01), at + ': all of it is in the picture'); T.on = false; const k = SF.Visor.layout(look, w, h).k; T.on = true; ok(L.k > k * 1.1 || (L.k > k * 0.99 && (look === 'tactical' || w / h < 1.96)), at + ': its letters are larger than a computer would draw them (' + (L.k / k).toFixed(2) + ')');
}

// ---- what a finger does
const L0 = layout(844, 390, corners(SF.Visor.layout('behind', 844, 390))); let clock = 0; const hand = () => { const h = new Hand(() => clock); h.L = L0; h.off = { ecm: false }; return h; }, val = (p, id) => p.buttons[SF.PAD_BUTTONS[id][0]].value, S = L0.stick, B = L0.B, R = L0.reach, V = L0.lever;
{
  const h = hand(); let p = h.pad(true); ok(p.axes[0] === 0 && p.axes[1] === 0 && Math.abs(val(p, 'thrust') - SF.Touch.START) < 1e-9 && val(p, 'brake') === 0 && val(p, 'fire') === 0, 'nobody touches it: she flies straight on at the speed of the lever');
  h.down(1, 90, 300); p = h.pad(); ok(p.axes[0] === 0 && p.axes[1] === 0, 'the stick is where the thumb lands: landing does not steer'); const turn = () => { const st = {}, c = new SF.PlayerControls(), live = T.live, was = T.hand; T.hand = h; T.live = 'fly'; SF.pollGamepad(c, st); T.live = live; T.hand = was; return [st.sx, st.sy]; };      // (what the hand between devices and ship gets of it)
  const part = (k) => { h.move(1, 90 + R * k, 300); return turn()[0]; }, bend = (k) => Math.pow((k - SF.Touch.REST) / (1 - SF.Touch.REST), SF.Touch.BEND);
  for (const mode of ['original', 'classic', 'modern']) { SF.applyGameplayPreset(mode); ok([0.25, 0.5, 0.75, 1].every((k) => Math.abs(part(k) - bend(k)) < 1e-3), mode + ': the thumb feels the same: ' + [0.25, 0.5, 0.75, 1].map((k) => part(k).toFixed(2))); ok(part(0.04) === 0 && part(0.5) < 0.3 && part(1) > 0.999, mode + ': gentle for the first half of the way, all of it at the end'); }
  h.move(1, 90, 300 - R); ok(turn()[1] > 0.999 && turn()[0] === 0, 'up on the glass pulls the nose up: the ship flies where the thumb points'); SF.applyGameplayPreset('original');
  h.move(1, 90 + R * 2, 300); p = h.pad(); ok(p.axes[0] === 1, 'never more than all of it'); h.move(1, 90 + R * 2 - R / 2, 300); ok(Math.abs(turn()[0] - bend(0.5)) < 1e-3, 'the middle has come along: a thumb that turns back is obeyed at once'); h.move(1, 90 + R * 5, 300 + R * 5); ok(Math.abs(hyp(...turn()) - 1) < 1e-3 && turn()[1] < -0.7, 'a slant is not stronger than straight');
  h.down(2, 200, 200); h.move(2, 260, 200); ok(Math.abs(hyp(...turn()) - 1) < 1e-3 && h.stick.id === 1, 'a second finger on the left changes nothing'); h.up(2); h.up(1); p = h.pad(); ok(p.axes[0] === 0 && p.axes[1] === 0, 'let go: straight on');
  h.down(3, 24, 200); h.move(3, 6, 200); ok(h.pad().axes[0] === -1, 'near the edge of the glass a full turn is still possible'); h.up(3);
}
{
  const h = hand(); h.down(1, B.fire.x + 10, B.fire.y); h.move(1, B.fire.x - 200, B.fire.y + 30); ok(val(h.pad(true), 'fire') === 1 && val(h.pad(true), 'fire') === 1, 'FIRE as long as the finger is down, wherever it slides'); h.up(1); ok(val(h.pad(true), 'fire') === 0, 'and not longer');
  h.down(1, B.weapon.x, B.weapon.y); h.up(1); ok(val(h.pad(), 'nextWeapon') === 1 && val(h.pad(true), 'nextWeapon') === 1 && val(h.pad(true), 'nextWeapon') === 0, 'a tap that is shorter than a tick counts exactly once');
  h.down(1, S.x, S.y); h.move(1, S.x + R * 0.9, S.y); h.down(2, B.fire.x, B.fire.y); h.down(3, V.x, V.y0 + 20); const p = h.pad(true); ok(p.axes[0] > 0.5 && val(p, 'fire') === 1 && val(p, 'thrust') > 0.7, 'steer, fire and lever at once'); h.up(2, true); ok(val(h.pad(true), 'fire') === 0 && h.pad().axes[0] > 0.5, 'one is taken away by the browser, the others stay');
  h.drop(); const q = h.pad(true); ok(q.axes[0] === 0 && val(q, 'fire') === 0 && val(q, 'thrust') > 0.7, 'a menu opens: every finger is gone, the lever stays'); h.begin(); ok(h.lever === SF.Touch.START && SF.Touch.START === 0 && val(h.pad(true), 'thrust') === 0 && val(h.pad(true), 'brake') === 0, 'a new flight begins with the lever at its lower end: slowly, and the pilot pushes it up himself (no brake: that wants a thumb)');
}
{
  const h = hand(), mid = (V.y0 + V.y1) / 2; h.down(1, V.x, mid); ok(Math.abs(val(h.pad(), 'thrust') - 0.5) < 0.01, 'the middle of the lever is half the speed'); h.move(1, V.x - 90, V.y0 - 30); ok(val(h.pad(), 'thrust') === 1, 'all the way up, also when the thumb slides off it'); h.move(1, V.x, V.y1 + 14); let p = h.pad(); ok(val(p, 'thrust') === 0 && val(p, 'brake') === 1, 'at the very bottom it brakes');
  h.up(1); p = h.pad(); ok(val(p, 'brake') === 0 && val(p, 'thrust') === 0 && h.lever === 0, 'as long as the thumb is there'); h.down(1, V.x, V.y1 - 2); ok(val(h.pad(), 'brake') === 0, 'the end of the scale alone is no brake'); h.off.lever = true; h.up(1); h.down(1, V.x, mid); ok(h.lever === 0 && h.f.get(1).job === '', 'in the bay there is no lever');
}
{
  const h = hand(); clock = 0; h.down(1, B.target.x, B.target.y); ok(val(h.pad(true), 'cycleTarget') === 0 && val(h.pad(true), 'eyes') === 0, 'TARGET waits for what it is going to be'); clock = 120; h.up(1); ok(val(h.pad(true), 'cycleTarget') === 1 && val(h.pad(true), 'cycleTarget') === 0, 'short: the next target, once');
  clock = 1000; h.down(1, B.target.x, B.target.y); clock = 1000 + SF.Touch.HOLD; ok(val(h.pad(true), 'eyes') === 1, 'held: he looks at it'); clock = 2500; h.up(1); const p = h.pad(true); ok(val(p, 'eyes') === 0 && val(p, 'cycleTarget') === 0, 'and keeps it');
  const m = L0.taps.find((t) => t.id === 'map'), r = L0.taps.find((t) => t.id === 'recipes'); clock = 0; h.down(1, m.x, m.y); clock = 90; h.up(1); ok(val(h.pad(true), 'map') === 1 && val(h.pad(true), 'map') === 0, 'a tap on the round map opens the big one'); h.down(1, r.x, r.y); clock = 150; h.up(1); ok(h.once.recipes === true, 'a tap on the crystals asks for the recipe book'); h.once = {};
  clock = 0; h.down(1, m.x, m.y); h.move(1, m.x + 40, m.y); ok(h.pad().axes[0] > 0.6, 'a thumb that lands there and pushes steers'); clock = 90; h.up(1); ok(!h.once.map, 'and opens nothing'); h.down(1, m.x, m.y); clock = 90 + SF.Touch.TAP + 1; h.up(1); ok(!h.once.map, 'one that rests there neither'); h.down(1, m.x, m.y); h.up(1, true); ok(!h.once.map, 'nor one that the browser took');
  h.off.ecm = true; h.down(1, B.ecm.x, B.ecm.y); ok(h.f.get(1).job === '', 'a button that is not there cannot be hit'); h.up(1); h.off.ecm = false; h.down(1, B.ecm.x, B.ecm.y); ok(val(h.pad(true), 'ecm') === 1, 'ECM'); h.up(1);
}
{ // DRAG TO AIM: no stick anywhere, the way of the finger is handed over once; an idle glass while a battle is watched
  const h = hand(); h.way = 'drag'; h.down(1, 300, 200); h.move(1, 330, 190); h.move(1, 345, 200); ok(h.pad().axes.every((v) => v === 0) && h.slid().join() === '45,0' && h.slid().join() === '0,0', 'the finger slides the aim'); h.down(2, B.fire.x, B.fire.y); h.move(2, B.fire.x - 80, B.fire.y); ok(h.slid().join() === '0,0' && val(h.pad(), 'fire') === 1, 'FIRE does not'); h.up(1); h.up(2);
  const q = L0.taps.find((t) => t.id === 'recipes'); clock = 0; h.once = {}; h.down(1, q.x, q.y); h.move(1, q.x + 5, q.y); clock = 80; h.up(1); ok(!h.once.recipes, 'a small stroke over the crystals is aiming'); clock = 0; h.down(1, q.x, q.y); clock = 80; h.up(1); ok(h.once.recipes === true, 'a tap is a tap'); h.once = {};
  h.way = 'stick'; h.down(1, S.x, S.y); h.move(1, S.x, S.y - R); const p = h.pad(true, true); ok(h.sy === -1 && p.axes.every((v) => v === 0) && p.buttons.every((b) => b.value === 0), 'watching: the free camera asks for the stick itself, and nothing else is pressed, the lever neither'); }

// ---- one more gamepad: the same ship as with a real pad whose stick and buttons are the same, tick by tick, in every mode. So nothing is wired beside the one hand
const flat = new SF.World({ name: 'flat', graphics: 'EARTH', H_MAP: Buffer.alloc(65536, 17).toString('base64'), P_MAP: Buffer.alloc(16384).toString('base64'), S_MAP: Buffer.alloc(65536, 8).toString('base64') }), idle = { isDown: () => false };
{
  const script = (h, i) => { if (i === 5) h.down(1, S.x, S.y); if (i > 5 && i < 60) h.move(1, S.x + Math.sin(i / 7) * R, S.y + Math.cos(i / 11) * R * 0.8); if (i === 60) h.up(1); if (i === 20) h.down(2, B.fire.x, B.fire.y); if (i === 44) h.up(2); if (i === 50) h.down(3, V.x, V.y1 + 14); if (i === 70) h.up(3); if (i === 74) { h.down(4, B.weapon.x, B.weapon.y); h.up(4); } };
  const fly = (glass) => {
    const h = hand(), ship = new SF.Ship(flat), ctrl = new SF.PlayerControls(), st = { mute: glass }, steer = new SF.Steer(), out = []; ship.spawn(128, 128, 60); ship.speed = 1500; ship.god = true; SF.rng.init(); T.hand = h;
    for (let i = 0; i < 110; i++) {
      script(h, i); const q = h.pad(false), real = { connected: true, mapping: 'standard', axes: q.axes.slice(), buttons: q.buttons.map((b) => ({ value: b.value, pressed: b.pressed })) }; T.live = glass ? 'fly' : ''; P.c.navigator = { getGamepads: () => (glass ? [] : [real]) };
      ctrl.selectWeapon = false; ctrl.update(idle); SF.pollGamepad(ctrl, st); if (!glass) h.pad(true); steer.update(ctrl, idle, ship, { pad: st, mouse: null }); out.push([ctrl.x, ctrl.y, ctrl.z, ctrl.thrust, ctrl.brake, ctrl.fire, ctrl.selectWeapon, st.sx, st.sy]); ship.tick(ctrl); steer.sync(ship); out.push([ship.x, ship.y, ship.z, ship.x_rot, ship.y_rot, ship.z_rot, ship.speed]);
    }
    T.live = ''; P.c.navigator = {}; return out;
  };
  for (const mode of ['original', 'classic', 'modern']) {
    SF.applyGameplayPreset(mode); const a = fly(true), b = fly(false), i = a.findIndex((q, j) => JSON.stringify(q) !== JSON.stringify(b[j])); ok(i < 0, mode + ': the ship under fingers is the ship under a gamepad' + (i < 0 ? '' : ', until step ' + i + ' ' + JSON.stringify(a[i]) + ' ' + JSON.stringify(b[i])));
    const last = a[a.length - 1], turned = Math.abs(SF.rotDelta(a[121][3] - a[11][3])) / SF.ROT * 360; ok(turned > 3 && last[6] < 1500, mode + ': and it did turn (' + turned.toFixed(0) + ' degrees) and brake'); ok(a.some((q) => q.length === 9 && q[5] === 0) && a.filter((q) => q.length === 9 && q[6]).length === 1, mode + ': it fired, and took one other weapon');
  } SF.applyGameplayPreset('original');
  for (const mode of ['original', 'classic', 'modern']) for (const turned of [false, true]) {      // up on the glass: the nose goes up; PITCH turns it round, as it does for every device
    SF.applyGameplayPreset(mode); const h = T.hand = hand(), ship = new SF.Ship(flat), ctrl = new SF.PlayerControls(), st = {}, steer = new SF.Steer(); ship.spawn(128, 128, 60); ship.speed = 1500; ctrl.invertPitch = turned; T.live = 'fly'; h.down(1, S.x, S.y); h.move(1, S.x, S.y - R);
    for (let i = 0; i < 10; i++) { ctrl.update(idle); SF.pollGamepad(ctrl, st); steer.update(ctrl, idle, ship, { pad: st, mouse: null }); ship.tick(ctrl); steer.sync(ship); } T.live = ''; const up = SF.rotDelta(ship.y_rot) / SF.ROT * 360; ok(turned ? up < -3 : up > 3, mode + ': thumb up, ' + (turned ? 'PITCH turned round: nose down' : 'nose up') + ' (' + up.toFixed(0) + ' degrees)');
  } SF.applyGameplayPreset('original');
  const src = read('demo/js/sf_touch.js').replace(/\/\/.*$/gm, ''); ok(!/SF\.rng|ctrl\.(x|y|z|thrust|fire|brake|weapon)\s*=[^=]|ship\.\w+\s*=[^=]|\.game\.\w+\s*=[^=]/.test(src), 'the part itself writes nothing into the game');
  ok(Object.values(SF.Touch.PAD).every((id) => SF.PAD_BUTTONS[id] && SF.keymap.get(id) && SF.keymap.touchLabel(id)), 'every button of the glass stands in the one table, with a word for it');
}
{ // held buttons: a real pad is asked to let go after a menu, the lever of the glass is meant to stay; BEHIND is a button of its own
  const c = new SF.PlayerControls(), st = { mute: true }; T.hand = hand(); T.live = 'fly'; T.hand.lever = 1; SF.pollGamepad(c, st); ok(c.thrust === 1024 && !st.mute, 'back from the menu the engine is on, as the lever says'); T.hand.L = layout(1180, 820); T.hand.down(1, T.hand.L.B.behind.x, T.hand.L.B.behind.y); SF.pollGamepad(c, st); ok(st.held.rearView === true, 'BEHIND: at once'); T.hand.up(1); SF.pollGamepad(c, st); ok(!st.held.rearView, 'and back'); T.live = '';
}

// ---- a computer without fingers: no element, no word, no other display, and a touch there wakes it (sf_touch.js boot)
{
  const D = boot(false), n = D.made.length, app = { opts: { touch: 'stick' }, input: {}, api: {} }, before = JSON.stringify(D.SF.Visor.layout('behind', 844, 390)); const part = D.SF.parts.find((p) => p.id === 'touch'); part.boot(app); part.start(app); part.frame(app); part.steer(app, {}); part.data(app, {}); part.stop(app);
  ok(D.made.length === n && !D.cls.has('sf-touch') && D.SF.touch.on === false && D.SF.touch.pad() === null && !D.SF.keymap.fingers, 'nothing is made and nothing is on'); ok(D.SF.touchDisplay(844, 390) === null && JSON.stringify(D.SF.Visor.layout('behind', 844, 390)) === before, 'the display is the display of a computer');
  const N = P.SF.parts.find((p) => p.id === 'touch'); T.on = false; N.boot({ opts: { touch: 'stick' }, input: {}, api: {} }); ok(P.cls.has('sf-touch') && T.on && SF.keymap.fingers, 'on a phone it is there before the first page');
  const O = { stick: SF.OPTION_DEFAULTS.touch, row: SF.optionRow('touch') }; ok(O.stick === 'stick' && O.row.values.map((v) => v[0]).join() === 'stick,drag', 'the stick is what a new visitor gets');
}

// ---- the words. Fingers: no text names a key, a mouse button or the wheel; a sentence begins with a capital letter; without fingers every text is what it was
{
  const K = SF.keymap, words = new Set(K.actions.filter((a) => a.touch).flatMap((a) => [a.touch, a.touch[0].toUpperCase() + a.touch.slice(1)])), kbds = (h) => [...h.matchAll(/<kbd>([^<]*)<\/kbd>/g)].map((m) => m[1].replace(/&#39;/g, '\'')), KEYISH = /\b(click|clicks|wheel|Esc|ENTER|keyboard|left button|right button|W ?A ?S ?D)\b/i, plain = (h) => h.replace(/<svg[^]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ');
  const texts = [...SF.HINTS.map((h) => h.touch || h.text), ...SF.OPTION_PAGES.flatMap((p) => p.rows.filter((r) => r.fingers !== false).flatMap((r) => [r.touch ? r.touch[1] : r.text, r.was || ''])), ...Object.keys(SF.MISSION_BRIEFS).flatMap((id) => [SF.MISSION_BRIEFS[id].text, ...SF.briefTips(id, true), ...SF.briefTips(id, false)]), ...['T/1', 'M/6', 'H/12', 'T/8'].flatMap((id) => SF.loadTips(SF.missionById(id), SF.missionById(id).map, 'EARTH'))];
  ok(texts.length > 250, 'many texts: ' + texts.length); K.fingers = true;
  const bad = texts.filter((t) => t && (kbds(SF.keyHtml(t)).some((w) => !words.has(w)) || /[{}]/.test(SF.keyText(t)))); ok(!bad.length, 'every word in them is one of the glass: ' + bad.slice(0, 3)); const small = texts.map((t) => SF.keyText(t)).filter((t) => /(^|\. )[a-z]/.test(t.replace(/\.\.\./g, ''))); ok(!small.length, 'sentences begin with a capital letter: ' + small.slice(0, 2));
  const gone = texts.filter((t) => t && !SF.keyText(t).trim()); ok(!gone.length, 'no text is left empty: ' + gone.slice(0, 3)); ok(SF.HINTS.every((h) => !KEYISH.test(SF.keyText(h.touch || h.text)) && !/mouse/i.test(h.touch || h.text)), 'the hints speak of fingers');
  ok(SF.keyText('You can. {quality} changes it while you fly.') === 'You can.' && SF.keyText('{map} opens the map. {fire} shoots.') === 'A tap on the round map opens the map. FIRE shoots.' && SF.keyText('Send them: {orderMine}.') === 'Orders to your wingmen: the pause menu, SQUADRON.' && SF.keyText('The level 2.5 stays.') === 'The level 2.5 stays.' && SF.keyText('Fly slowly ({brake} brakes) and low.') === 'Fly slowly (the lever right down brakes) and low.', 'sentences about keys that fingers do not have are gone, orders are in the pause menu');
  const f = Object.create(SF.FrontEnd.prototype), o = Object.assign({ quality: 'high', soundSet: 'studio', fullscreen: false }, SF.OPTION_DEFAULTS); Object.assign(f, { data: {}, level: 0, from: null, progress: { done: {} }, h: { options: () => o, ship: () => ({ ship: SF.hangar.bare(), on: true }) }, items: () => [], el: { querySelectorAll: () => [] } });
  for (const p of SF.HELP_PAGES) { if (p.id === 'debug') continue; const h = p.html(); ok(kbds(h).every((w) => words.has(w)) && !/undefined|[{}]/.test(plain(h)), 'HELP ' + p.name + ': only the words of the glass: ' + kbds(h).filter((w) => !words.has(w)).slice(0, 4)); if (!/^(how|about|crystals)$/.test(p.id)) ok(!KEYISH.test(plain(h)) && !/\bmouse\b/i.test(plain(h).replace(/as a mouse does/g, '')), 'HELP ' + p.name + ': no mouse and no keys: ' + ((KEYISH.exec(plain(h)) || /.{30}\bmouse\b.{20}/i.exec(plain(h)) || [''])[0])); }
  const fly = SF.HELP_PAGES[0].html(); ok(SF.OPTION_PAGES.find((p) => p.id === 'controls').rows.filter((r) => r.fingers !== false).every((r) => { const t = plain(f.optionInfo(r.id)); return !KEYISH.test(t) && !/\b(mouse|keys)\b/i.test(t.replace(/as a mouse does/, '')); }), 'the options of CONTROLS speak of thumbs'); ok(/LEFT THUMB/.test(fly) && /sf-glassy/.test(fly) && /<th>FINGERS<\/th>/.test(fly) && !/<th>KEY<\/th>/.test(fly), 'HOW TO FLY: thumbs, the drawing, a table'); f.data = {}; ok(!/help:debug/.test(f.h_help()), 'no page about the keys of the debug panel');
  f.data = { tab: 'controls' }; const h = f.h_options(); ok(h.includes('opt:touch"') && !h.includes('opt:rumble"') && /sf-glassy/.test(h) && !/sf-mouse|data-pad=/.test(h) && !/PRESS A KEY|SECOND KEY/.test(h) && !/undefined/.test(h), 'CONTROLS: the choice of the steering, the drawing, no keys'); const acts = [...h.matchAll(/data-act="key:(\w+)"/g)].map((m) => m[1]); ok(acts.length > 20 && acts.every((id) => K.touchLabel(id)) && ['fire', 'thrust', 'brake', 'camera', 'rearView', 'map', 'recipes', 'pause', 'eyes'].every((id) => acts.includes(id)), 'a row for everything fingers can do: ' + acts.length); ok(acts.every((id) => { const t = f.keyInfo(id); return /<h2>/.test(t) && !/undefined|[{}]/.test(t) && !KEYISH.test(plain(t)); }), 'with a sentence for each');
  const d = SF.touchSvg(), parts = [...d.matchAll(/data-touch="([^"]+)"/g)].flatMap((m) => m[1].split(' ')); ok(['fire', 'nextWeapon', 'cycleTarget', 'ecm', 'camera', 'pause', 'thrust', 'brake', 'rollLeft', 'map', 'recipes'].every((id) => parts.includes(id)) && parts.every((id) => K.get(id)) && !/NaN|undefined/.test(d), 'the drawing has every part');
  K.fingers = false; const was = (s) => String(s).replace(/\{(\w+)\}/g, (m, id) => (K.get(id) ? K.labels(id) : m)); ok(texts.every((t) => SF.keyText(t) === was(t)) && kbds(SF.keyHtml('{map} opens it')).join() === 'M', 'without fingers every text is what it was'); f.data = { tab: 'controls' }; const g = f.h_options(); ok(!g.includes('opt:touch"') && /MOUSE SPEED/.test(g) && /when you move the mouse\.<\/p>/.test(f.optionInfo('sens')) && g.includes('opt:rumble"') && /sf-mouse/.test(g) && /SECOND KEY/.test(g) && !/sf-glassy/.test(g) && /<th>KEY<\/th>/.test(SF.HELP_PAGES[0].html()) && /help:debug/.test((f.data = {}, f.h_help())), 'and CONTROLS and HELP are the ones of a computer'); K.fingers = true;
}

// ---- how it is wired in
{
  const html = read('demo/index.html'), css = read('demo/css/sf_touch.css'), at = (s) => html.indexOf('js/' + s + '.js'); ok(at('sf_touch') > at('sf_clips') && at('sf_touch') < at('sf_main') && /css\/sf_touch\.css/.test(html), 'the page loads it, before the game starts'); ok(!/https?:\/\/|@import|url\(/.test(css), 'and nothing from outside');
  const outside = css.replace(/\/\*[^]*?\*\//g, '').replace(/@media[^{]+\{/g, '').replace(/@keyframes[^{]+\{[^}]*\}[^}]*\}[^}]*\}/g, '').split('}').map((r) => r.split('{')[0].trim()).filter(Boolean).flatMap((r) => r.split(',').map((q) => q.trim())).filter((q) => !/sf-touch|\.sft-|#sf-turn|sf-kfing|sf-glassy|\.sf-t[gpi]\b|^:root$/.test(q)); ok(!outside.length, 'every rule waits for fingers: ' + outside.slice(0, 4));
}
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
