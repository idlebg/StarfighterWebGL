// node tests/controls_test.js — second look run: mouse flight (demo/js/sf_controls.js) and the smooth rendered pose
// (SF.RenderPose, sf_camera.js). Both are invented and view / input side only: the mouse may write nothing but the pad
// inputs, the pose may read the ship but never write it, neither draws SF.rng.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
let passes = 0, fails = 0;
function ok(c, what) { if (c) passes++; else { fails++; console.log('FAIL', what); } }

const ctx = { console: { log: console.log, warn() {}, error: console.error }, Math, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float32Array, Map, Set, performance, Buffer, atob: (b) => Buffer.from(b, 'base64').toString('binary') };
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
for (const f of ['vendor/three.min.js'].concat(['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction', 'sf_crystals', 'sf_player', 'sf_camera', 'sf_controls', 'sf_assist'].map((x) => 'js/' + x + '.js')))
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', f), 'utf8'), ctx, { filename: f });
const SF = ctx.SF, DEG = 180 / Math.PI, idle = { isDown: () => false, down: new Set() };
const flat = new SF.World({ name: 'flat', graphics: 'EARTH', H_MAP: Buffer.alloc(65536, 17).toString('base64'), P_MAP: Buffer.alloc(16384).toString('base64'), S_MAP: Buffer.alloc(65536, 8).toString('base64') });
const norm = (v) => v - Math.PI * 2 * Math.floor((v + Math.PI) / (Math.PI * 2));

// ---- the autopilot turns the ship to the aim through ship_control, whatever the speed
for (const [speed, h, p] of [[256, 60, 15], [2000, -40, -10], [3500, 25, 30]]) {
  const s = new SF.Ship(flat); s.spawn(100, 100, 40); s.speed = speed;
  const m = new SF.MouseFlight(), ctl = new SF.PlayerControls(); m.engage(s, true); const h0 = m.h, p0 = m.p;
  let bad = 0;
  for (let i = 0; i < 160; i++) {
    if (i < 20) { m.h += h / DEG / 20; m.p += p / DEG / 20; }
    ctl.update(idle); const before = [s.x, s.y, s.z, s.x_rot, s.y_rot, s.z_rot, s.speed].join(); m.update(ctl, idle, s);
    if ([s.x, s.y, s.z, s.x_rot, s.y_rot, s.z_rot, s.speed].join() !== before) bad++;
    s.tick(ctl);
  }
  const v = SF.aimVector(m.h, m.p, {}), b = SF.shipBasis(SF.rotToRad(s.x_rot), SF.rotToRad(s.y_rot), SF.rotToRad(s.z_rot), {});
  const dot = b.fx * v.x + b.fy * v.y + b.fz * v.z;
  ok(dot > Math.cos(3 / DEG), 'speed ' + speed + ': the nose is within 3 degrees of the aim (' + (Math.acos(Math.min(1, dot)) * DEG).toFixed(2) + ')');
}
{ const m = new SF.MouseFlight(), s = new SF.Ship(flat); s.spawn(10, 10, 5); m.engage(s, false); ok(m.on, 'engage'); m.release(); ok(!m.on, 'release'); }

// ---- the rendered pose: a quadratic B-spline, continuous in place and speed, across the wrap
{
  const P = new SF.RenderPose(), s = new SF.Ship(flat); s.spawn(250, 100, 20); const X = []; let moved = 0;
  for (let i = 0; i < 40; i++) {
    s.x = SF.wrap(250 + i * 0.5); s.y = 100; s.x_rot = (i * 4096) & SF.ROT_LIMIT; const k = [s.x, s.y, s.z, s.x_rot].join();
    P.push(s); for (let a = 0; a < 1; a += 0.25) { P.sample(a); if (i > 3) X.push(P.x); } if ([s.x, s.y, s.z, s.x_rot].join() !== k) moved++;
  }
  let worst = 0; for (let i = 1; i < X.length; i++) worst = Math.max(worst, Math.abs(SF.wrapDelta(X[i] - X[i - 1]) - 0.125));
  ok(worst < 1e-6, 'steady flight gives equal steps on every frame, also over the seam (' + worst + ')');
  ok(moved === 0, 'the pose never writes the ship');
  ok(Math.abs(P.q.length() - 1) < 1e-6, 'unit quaternion');
  s.x = 20; s.y = 200; P.push(s); P.sample(0.3); ok(Math.abs(P.x - 20) < 1e-6 && Math.abs(P.y - 200) < 1e-6, 'a jump (respawn, map change) snaps');
}
// ---- control levels under agileTurn: every award turns better than the one before, the mouse uses the same rule
{
  const FO = SF.flightOptions, keep = Object.assign({}, FO);
  const turned = (lv, speed) => {
    const s = new SF.Ship(flat, { engine: 3, control: lv, shields: 3 }), c = new SF.PlayerControls(); s.spawn(128, 128, 40); let sum = 0, a = null;
    const nose = () => { const b = SF.shipBasis(SF.rotToRad(s.x_rot), SF.rotToRad(s.y_rot), SF.rotToRad(s.z_rot), {}); return [b.fx, b.fy, b.fz]; };
    for (let i = 0; i < 25; i++) { s.speed = speed; c.y = 1024; a = nose(); s.tick(c); const b = nose(); sum += Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])); }
    return sum * DEG;                                    // the angle the nose travels in a second of full pitch
  };
  for (const fine of [false, true]) for (const speed of [600, 2400, 4200]) {
    Object.assign(FO, { fineControl: fine, agileTurn: false }); const old = [0, 1, 2, 3, 4, 5, 6, 7].map((l) => turned(l, speed));
    Object.assign(FO, { fineControl: fine, agileTurn: true }); const now = [0, 1, 2, 3, 4, 5, 6, 7].map((l) => turned(l, speed));
    ok(now.every((v, i) => i === 0 || v > now[i - 1] + 1), 'agileTurn, speed ' + speed + (fine ? ', fine' : '') + ': every control level turns better than the one before (' + now.map((v) => v.toFixed(0)).join(' ') + ')');
    ok(now.every((v, i) => v >= old[i]), 'and never worse than the original at the same level');
  }
  Object.assign(FO, keep);
  ok([0, 3, 7].every((l) => SF.controlLevel(l, false) === l) && SF.controlLevel(0, true) === 2 && SF.controlLevel(7, true) === 7, 'controlLevel: the original without agileTurn, 2 to 7 with it');
}
// ---- the gamepad: a full stick reaches full deflection, an idle pad leaves the keys alone (both pad modes)
{
  const pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: [] }; ctx.navigator = { getGamepads: () => [pad] };
  const left = { isDown: (k) => k === 'ArrowLeft' };
  for (const pro of [false, true]) {
    SF.controlOptions.proStickPad = pro; const name = pro ? 'proStickPad' : 'classic pad';
    const run = (c, st, keys, n) => { for (let i = 0; i < n; i++) { c.update(keys); SF.pollGamepad(c, st); } return c; };
    const c = new SF.PlayerControls(), st = {}; pad.axes = [-1, 1, 0, 0]; run(c, st, idle, 12);
    ok(c.x === 1024 && c.y === 1024 && st.stick === true, name + ': a full stick gives a full input (' + c.x + ', ' + c.y + ')');
    pad.axes = [0, 0, 0, 0]; run(c, st, idle, 60); ok(Math.abs(c.x) < 8 && Math.abs(c.y) < 8 && st.stick === false, name + ': a released stick centres (' + c.x + ', ' + c.y + ')');
    const a = run(new SF.PlayerControls(), {}, left, 30), b = new SF.PlayerControls(); for (let i = 0; i < 30; i++) b.update(left);
    ok(a.x === b.x && a.x > 900, name + ': an idle pad changes nothing about the keys (' + a.x + ')');
  }
  SF.controlOptions.proStickPad = true; const c = new SF.PlayerControls(), st = {}, seen = []; pad.axes = [1, 0, 0, 0];
  for (let i = 0; i < 8; i++) { c.update(idle); SF.pollGamepad(c, st); seen.push(c.x); }
  ok(seen.join() === '-160,-320,-480,-640,-800,-960,-1024,-1024', 'proStickPad: the ramp is the original\'s 160 a frame (' + seen.join() + ')');
  SF.controlOptions.proStickPad = false; ctx.navigator = undefined; const s2 = { stick: true, x: 5, y: 5 };
  ok(SF.pollGamepad(new SF.PlayerControls(), s2) === false && s2.stick === false, 'an unplugged pad no longer counts as flying');
}
// ---- flight assist (sf_assist.js): wings-only roll auto-level; never alters pitch, thrust, mouse aim, or prevents ground impact
{
  const AO = SF.assistOptions;
  ok(AO && !AO.autoLevel && AO.speedHold === undefined && AO.terrainPullUp === undefined,
    'assistOptions has only autoLevel=false (no speedHold or terrainPullUp)');
  // Build a sloped hill ahead so a diving ship hits the ground on both keyboard and mouse
  const hillH = new Uint8Array(65536).fill(17);
  for (let y = 60; y <= 98; y++) for (let x = 80; x <= 120; x++) hillH[y * 256 + x] = 17 + Math.min(180, (99 - y) * 8);
  const hill = new SF.World({ name: 'hill', graphics: 'EARTH', H_MAP: Buffer.from(hillH).toString('base64'),
    P_MAP: Buffer.alloc(16384).toString('base64'), S_MAP: Buffer.alloc(65536, 8).toString('base64') });

  SF.applyGameplayPreset('modern'); SF.steerOptions.smoothSteer = SF.steerOptions.softMouse = false;      // (the old leveller: sf_steer.js has its own, steer_test.js)
  { // from 60 degrees of roll: level, and smoothly (the input falls away without a ripple)
    const s = new SF.Ship(flat), c = new SF.PlayerControls(), as = new SF.FlightAssist(), xs = []; s.spawn(128, 128, 40); s.z_rot = Math.round(60 / 360 * SF.ROT); s.speed = 2000;
    for (let i = 0; i < 50; i++) { c.update(idle); as.update(c, idle, s, flat, {}); xs.push(-c.x); s.tick(c); }
    const top = xs.indexOf(Math.max(...xs)); let up = 0; for (let i = top + 1; i < xs.length; i++) up = Math.max(up, xs[i] - xs[i - 1]);
    ok(Math.abs(norm(SF.rotToRad(s.z_rot))) * DEG < 0.3 && up < 12, 'auto-level settles within 0.3 degrees without a ripple (' + (norm(SF.rotToRad(s.z_rot)) * DEG).toFixed(2) + ', worst rise ' + up + ': ' + xs.slice(0, 24).join(' ') + ')');
    s.z_rot = 90000; c.x = 0; as.update(c, idle, s, flat, { pad: { stick: true } }); ok(c.x === 0, 'the auto-level keeps off while the gamepad flies');
  }
  const a = new SF.FlightAssist();

  // 1) Keyboard dive at hill with no pitch key held
  const sk = new SF.Ship(hill); sk.spawn(100, 102, 0); sk.z = 2.2;
  sk.y_rot = (-28000) & SF.ROT_LIMIT; sk.y_dir = sk.y_rot; sk.z_rot = 45000; sk.speed = 2400; sk.calcVelocity();
  const ctlK = new SF.PlayerControls();
  const before = [sk.x, sk.y, sk.z, sk.x_rot, sk.y_rot, sk.z_rot, sk.speed, SF.rng.s1, SF.rng.s2].join();
  a.update(ctlK, idle, sk, hill, {});
  const after = [sk.x, sk.y, sk.z, sk.x_rot, sk.y_rot, sk.z_rot, sk.speed, SF.rng.s1, SF.rng.s2].join();
  ok(before === after, 'FlightAssist never mutates Ship or SF.rng directly');
  ok(ctlK.x < 0 && ctlK.y === 0 && ctlK.thrust === 0, 'keyboard dive: FlightAssist levels wings only and leaves ctrl.y and ctrl.thrust at 0');
  let hitGroundK = false;
  for (let f = 0; f < 60; f++) {
    ctlK.update(idle); a.update(ctlK, idle, sk, hill, {});
    if (ctlK.y !== 0 || ctlK.thrust !== 0) { hitGroundK = false; break; }
    sk.tick(ctlK);
    if (sk.events.some((e) => e.type === 'dent')) { hitGroundK = true; break; }
  }
  ok(hitGroundK, 'keyboard dive: ship flies straight into the hill with MODERN on');

  // 2) Mouse dive at hill with mouse held still
  const sm = new SF.Ship(hill); sm.spawn(100, 102, 0); sm.z = 2.2;
  sm.y_rot = (-28000) & SF.ROT_LIMIT; sm.y_dir = sm.y_rot; sm.z_rot = 30000; sm.speed = 2400; sm.calcVelocity();
  const mf = new SF.MouseFlight(), ctlM = new SF.PlayerControls();
  mf.engage(sm, true);
  const aimH0 = mf.h, aimP0 = mf.p;
  let hitGroundM = false, aimMoved = false;
  for (let f = 0; f < 60; f++) {
    ctlM.update(idle); mf.update(ctlM, idle, sm);
    const cyBefore = ctlM.y, ctBefore = ctlM.thrust;
    a.update(ctlM, idle, sm, hill, { mouse: mf });
    if (ctlM.y !== cyBefore || ctlM.thrust !== ctBefore || mf.p !== aimP0 || mf.h !== aimH0) aimMoved = true;
    sm.tick(ctlM);
    if (sm.events.some((e) => e.type === 'dent')) { hitGroundM = true; break; }
  }
  SF.applyGameplayPreset('original');
  ok(!aimMoved && hitGroundM, 'mouse dive: FlightAssist never alters ctrl.y, ctrl.thrust, or mouse aim, and ship hits the hill');
}
// ---- SF.controlOptions: predictiveMouse settles faster than classic, proStickPad zeros cleanly
{
  const CO = SF.controlOptions;
  ok(CO && !CO.predictiveMouse && !CO.proStickPad, 'controlOptions default to false');
  const measureSettle = (pred, fine) => {
    CO.predictiveMouse = pred;
    SF.flightOptions.fineControl = fine;
    const s = new SF.Ship(flat); s.spawn(100, 100, 40); s.speed = 2400;
    const m = new SF.MouseFlight(), ctl = new SF.PlayerControls();
    m.engage(s, true);
    m.h += 22 / DEG; m.p += 12 / DEG;
    let settle = 120;
    for (let i = 1; i <= 120; i++) {
      ctl.update(idle); m.update(ctl, idle, s); s.tick(ctl);
      const v = SF.aimVector(m.h, m.p, {}), b = SF.shipBasis(SF.rotToRad(s.x_rot), SF.rotToRad(s.y_rot), SF.rotToRad(s.z_rot), {});
      const err = Math.acos(Math.min(1, Math.max(-1, b.fx * v.x + b.fy * v.y + b.fz * v.z))) * DEG;
      if (err < 0.5 && settle === 120) settle = i;
    }
    CO.predictiveMouse = false;
    SF.flightOptions.fineControl = false;
    return settle;
  };
  const classicSettle = measureSettle(false, false);
  const predSettle = measureSettle(true, true);
  ok(predSettle < classicSettle, 'predictiveMouse settles inside 0.5 deg faster (' + predSettle + 'f vs ' + classicSettle + 'f)');

  const c0 = new SF.PlayerControls(); c0.x = 1024;
  let f0 = 0; while (c0.x !== 0 && f0 < 60) { c0.update(idle); f0++; }
  CO.proStickPad = true;
  const c1 = new SF.PlayerControls(); c1.x = 1024;
  let f1 = 0; while (c1.x !== 0 && f1 < 60) { c1.update(idle); f1++; }
  CO.proStickPad = false;
  ok(f1 <= 8 && f1 < f0, 'proStickPad centers stick cleanly (' + f1 + 'f vs ' + f0 + 'f)');
}
// ---- the action table (sf_keys.js, T-047): the same inputs with and without it, brake off Ctrl, changed keys, refused keys
{
  const load = (store, page) => {
    const c = { console: ctx.console, Math, Object, JSON, Map, Set, localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } } };
    c.window = c; c.globalThis = c; if (page) c.document = {}; vm.createContext(c);
    for (const f of ['sf_core', 'sf_player', 'sf_keys', 'sf_controls']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo/js', f + '.js'), 'utf8'), c, { filename: f });
    return c.SF;
  };
  const held = (...k) => ({ isDown: (c) => k.includes(c) });
  const K = load({}, true), KM = K.keymap;
  const codes = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight', 'KeyX', 'Space', 'KeyF', 'KeyB'];
  let same = 0;
  for (const pro of [false, true]) for (const code of codes) {
    SF.controlOptions.proStickPad = K.controlOptions.proStickPad = pro;
    const a = new SF.PlayerControls(), b = new K.PlayerControls(); a.weapon = b.weapon = 3;
    for (let i = 0; i < 9; i++) { a.update(held(code)); b.update(held(code)); }
    if (JSON.stringify(a) === JSON.stringify(b) && (a.x || a.y || a.z || a.thrust || a.brake || a.fire != null)) same++;
  }
  SF.controlOptions.proStickPad = false;
  ok(same === codes.length * 2, 'every default key does the same with and without sf_keys.js (' + same + ')');
  const brakes = (S, ...k) => { const c = new S.PlayerControls(); c.update(held(...k)); return c.brake; };
  ok(brakes(K, 'KeyX') && !brakes(K, 'ControlLeft') && brakes(SF, 'ControlLeft'), 'on the page X brakes and Ctrl does not (Ctrl + W closes the tab)');
  KM.locked = true; ok(brakes(K, 'ControlLeft'), 'Ctrl brakes too where the browser hands Ctrl + W to the page'); KM.locked = false;
  const clash = []; for (const a of KM.actions) for (const c of a.keys) if (KM.taken(a.id, c).length) clash.push(a.id + ' ' + c);
  ok(!clash.length, 'no key does two things at once' + (clash.length ? ': ' + clash.join(', ') : ''));
  ok(KM.actions.every((a) => a.fixed || a.keys.length && a.keys.every((c) => !KM.why(c))) && KM.actions.every((a) => a.note && /[.]$/.test(a.note)), 'every default key is allowed and every action has a text');
  for (const c of ['ControlLeft', 'AltLeft', 'MetaLeft', 'Escape', 'F5', 'F11', 'F12', 'CapsLock', 'NoSuchKey', 'constructor']) ok(typeof KM.why(c) === 'string' && !KM.set('brake', c).ok, c + ' is refused with a reason');
  const store = {}, S2 = load(store, true), M2 = S2.keymap; let told = 0; M2.onChange(() => told++);
  ok(M2.set('map', 'KeyG', 0).taken.join() === 'bloom' && M2.is('map', 'KeyM'), 'a taken key says by what and changes nothing');
  ok(M2.swap('map', 'KeyG', 0).ok && M2.label('map') === 'G' && M2.label('bloom') === 'M', 'swap: the two change places');
  ok(M2.set('thrust', 'KeyP', 0).taken.join() === 'photoMode' && M2.set('thrust', 'Home', 0).ok && brakes(S2, 'Home') === false && told > 0, 'a free key is taken over');
  { const c = new S2.PlayerControls(); c.update(held('Home')); ok(c.thrust === 256, 'and flies the ship'); }
  const again = load(store, true).keymap;
  ok(again.label('map') === 'G' && again.is('thrust', 'Home') && !again.is('thrust', 'ShiftLeft'), 'changed keys are kept in the browser');
  again.reset(); ok(again.isDefault() && !Object.keys(store).length, 'reset brings all keys back and forgets the saved ones');
  for (const bad of ['{"map":["KeyG"]}', '{"map":"x","fire":[1,{}],"nope":["KeyA"],"thrust":["ControlLeft","<b>"]}', '[]', '7', '{', '{"__proto__":["KeyG"]}']) {
    const B = load({ 'idleStarF.keys': bad }, true).keymap;
    ok(B.actions.every((a) => a.keys.every((c) => !B.taken(a.id, c).length && (a.fixed || !B.why(c)))), 'broken saved keys give a usable table: ' + bad);
  }
  M2.reset(); M2.set('rollLeft', 'KeyP', 1); M2.swap('pitchDown', 'KeyP', 0);
  const D = M2.asDefaults(held('KeyP')); ok(D.isDown('KeyW') && !D.isDown('KeyA'), 'asDefaults: code that asks for W gets the key that flies nose down');

  // the buttons of the gamepad stand in the same table: whatever is live at the same time never shares one; and who watches a battle can do everything with it
  { const A = KM.actions, watch = (x) => x.ctx === 'battle' || x.ctx === 'observer', groups = { flying: A.filter((x) => /^(flight|wing|any)$/.test(x.ctx)), watching: A.filter((x) => watch(x) || x.ctx === 'any') }; let twice = '';
    for (const n in groups) { const at = {}; for (const x of groups[n]) for (const b of x.pad) { if (at[b]) twice += ' ' + n + ': ' + at[b] + '/' + x.id; at[b] = x.id; } } ok(!twice, 'gamepad: no button does two things at once' + twice);
    const none = A.filter((x) => watch(x) && !KM.padLabel(x.id)).map((x) => x.id); ok(!none.length, 'gamepad: every action of WATCHING A BATTLE and OBSERVER has a button or a stick, and help names it' + none.map((i) => ' ' + i)); ok(KM.padLabel('battleFree') === 'Y' && KM.padLabel('battleMarks') === 'X' && KM.padLabel('obsUp') === 'RT' && KM.padLabel('obsForward') === 'left stick', 'free camera Y, marks X, up RT, the left stick flies'); }
  // the gamepad: map and menu fire once a press, the camera button when it is let go (held it looks behind); a button still held from a menu does nothing until it is let go
  const pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ value: 0 })) };
  ctx.navigator = { getGamepads: () => [pad] };
  const poll = (st) => { const c = new SF.PlayerControls(); SF.pollGamepad(c, st); return c; }, st = {};
  poll(st); const hits = [];
  for (const [i, id] of [[8, 'map'], [9, 'pause']]) { pad.buttons[i].value = 1; poll(st); const first = st[id]; poll(st); hits.push(first && !st[id]); pad.buttons[i].value = 0; poll(st); }
  ok(hits.every(Boolean), 'gamepad: View map, Menu game menu, once a press');
  { const run = (n) => { const r = [0, 0]; pad.buttons[4].value = 1; for (let i = 0; i < n; i++) { poll(st); r[0] += st.camera ? 1 : 0; r[1] += st.held.rearView ? 1 : 0; } pad.buttons[4].value = 0; for (let i = 0; i < 3; i++) { poll(st); r[0] += st.camera ? 1 : 0; r[1] += st.held.rearView ? 1 : 0; } return r.join(' '); };
    ok(run(3) === '1 0' && run(20) === '0 14' && run(5) === '1 0', 'gamepad: a tap on LB changes the camera once, LB held looks behind and changes nothing'); }
  st.mute = true; pad.buttons[0].value = 1; pad.buttons[9].value = 1; let c = poll(st); const quiet = c.fire === null && !st.pause; poll(st);
  pad.buttons[0].value = pad.buttons[9].value = 0; poll(st); pad.buttons[0].value = 1; c = poll(st);
  ok(quiet && c.fire === c.weapon, 'a button held while the menu closes counts only after it was let go');
  delete ctx.navigator;
}
// ---- no rng in the new modules
for (const f of ['sf_controls.js', 'sf_assist.js', 'sf_cockpit.js', 'sf_keys.js']) ok(!/SF\.rng|arm_random/.test(fs.readFileSync(path.join(ROOT, 'demo', 'js', f), 'utf8').replace(/\/\/.*$/gm, '')), f + ' draws no SF.rng');

console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
