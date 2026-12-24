// sf_view.js — the eye of the player (invented; block A): what ties the steering's path (sf_steer.js) to the drawn ship and the camera
// (sf_camera.js) on the page. A part of the page (SF.addPart, sf_core.js): it reads the simulation and writes only what is drawn.
//   eyes    hold the key EYES ON THE TARGET (sf_keys.js; pad: button 11): the view turns to what the pilot means and stays with it, the ship flies
//           on; let go and it comes back. app.eyes says how far it has turned (0..1). What he means: app.mark (sf_aim.js), else the game's own
//           target, else the nearest enemy
//   behind  hold the key LOOK BEHIND (or the middle mouse button, or the camera button of the pad): the picture shows what is behind the ship, and one line
//           says who sits there. app.rear = { e, name, dist, hunts, n } while it is held, else null
//   glides  from one view to the next without a cut: shot down, a new ship, out of a menu or from watching into the flight. The camera's place
//           and direction are melted from where they were; the steering never waits for it
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, FAR = 110, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ---- the eyes: a place to look at, in cells as it is drawn, or null
  const E = { id: null, x: 0, y: 0, z: 0 }, AT = { id: null, x: 0, y: 0, z: 0 }; let near = null, search = 0, lost = 9, told = false;
  const lives = (e) => !!e && e.alive && !(e.shields != null && e.shields <= 0) && e.x != null;
  const foe = (app, e) => lives(e) && e !== app.proxy && e.kind !== 'weapon' && (e.type >> 4) !== 6 && !(e.sdb && e.sdb.side === 1);
  function craft(e, a) { const k = e.born ? 1 : a; E.id = e; E.x = SF.wrap((e.px >>> 0) / P24 + ((e.x - e.px) | 0) / P24 * k); E.y = SF.wrap((e.py >>> 0) / P24 + ((e.y - e.py) | 0) / P24 * k); E.z = (e.pz + (e.z - e.pz) * k) / P24; return E; }
  function cell(app, g) { const x = (g & 127) * 2, y = (g >> 7) * 2; E.id = 'c' + g; E.x = x; E.y = y; E.z = Math.max(0, app.world.height[(y << 8) | x] - SF.FLOOR) / 8 + 0.4; return E; }
  const away = (app, x, y, z) => { const p = app.pose; return Math.hypot(SF.wrapDelta(x - p.x), SF.wrapDelta(y - p.y), z - p.z); };
  function meant(app, a) {
    const m = app.mark, t = app.proxy.target;
    if (m && m.e && m.e.px != null && lives(m.e)) return craft(m.e, a); if (m && m.x != null) { E.id = m.e || 'c' + m.cell; E.x = m.x; E.y = m.y; E.z = m.z; return E; }
    if (typeof t === 'number' && t > 0) { if (app.world.poly[t] > 0) return cell(app, t); } else if (t && typeof t === 'object' && lives(t) && t !== app.proxy) return craft(t, a);
    if (!lives(near) || --search < 0) { near = null; search = 40; let best = FAR; for (const e of app.ships.items) if (foe(app, e)) { const d = away(app, (e.x >>> 0) / P24, (e.y >>> 0) / P24, e.z / P24); if (d < best) { best = d; near = e; } } }
    return near ? craft(near, a) : null;
  }
  const held = (app) => (SF.keyDown && SF.keyDown('eyes', app.input)) || !!(app.pad.held && app.pad.held.eyes);
  const flies = (app) => app.mode === 'flight' && !app.top && !app.watching && !app.attract && !app.proxy.suspended && !app._look && !(app.game.combat && app.game.combat.status.status === 'zoomin');
  // asked by the camera in every picture, with the ship's place in the scene (so the target stands still in the picture, however uneven the pictures come)
  function eye(app, pos, dt) {
    if (!flies(app) || !held(app) || app.chase.back) { lost = 9; near = null; told = false; return null; }
    const m = meant(app, clamp(app.loop.acc / SF.TICK_MS, 0, 1));
    // what he looked at is gone: the eyes rest on the place for a moment before they come back or go to the next one
    if (m && (lost >= 9 || m.id === AT.id || lost > 0.55)) { AT.id = m.id; AT.x = m.x; AT.y = m.y; AT.z = m.z; lost = 0; }
    else { lost += lost >= 9 ? 0 : dt; if (lost >= 9) { if (!told) { told = true; app.api.say('NOTHING TO LOOK AT', 40); } return null; } if (!m && lost > 0.8) { lost = 9; told = true; return null; } }
    const C = SF.CELL, p = app.pose, o = app._eye || (app._eye = { id: null, x: 0, y: 0, z: 0 }); o.id = AT.id; o.x = pos.x - SF.wrapDelta(AT.x - p.x) * C; o.y = pos.y + (AT.z - p.z) * C; o.z = pos.z + SF.wrapDelta(AT.y - p.y) * C; return o;
  }

  // ---- looking behind. Who sits there: a missile that comes for him first, then who hunts him, then the nearest; within 60 degrees of the tail
  const R = { e: null, name: '', dist: 0, hunts: false, n: 0 }; let F = null;
  const back = (app) => flies(app) && !(app.game.mm && app.game.mm.dock.status !== 0) && !!((SF.keyDown && SF.keyDown('rearView', app.input)) || (app.pad.held && app.pad.held.rearView) || (app.mouse.on && app.mouse.middle));
  function tail(app) {
    if (!F) F = new THREE.Vector3(); const f = F.set(0, 0, -1).applyQuaternion(app.pose.q), p = app.pose; let best = 1e9, turn = 0; R.e = null; R.n = 0;
    for (const e of app.ships.items) {
      const rocket = e.kind === 'weapon' && e.target === app.proxy; if (!lives(e) || !(rocket || foe(app, e))) continue;
      const x = -SF.wrapDelta((e.x >>> 0) / P24 - p.x), y = e.z / P24 - p.z, z = SF.wrapDelta((e.y >>> 0) / P24 - p.y), d = Math.hypot(x, y, z) || 0.01; if (d > 60 || (x * f.x + y * f.y + z * f.z) / d > -0.5) continue;
      const hunts = rocket || !!(e.sdb && e.sdb.command === app.proxy && e.sdb.mode === 0), far = d + (rocket ? -200 : hunts ? -100 : 0); R.n++;
      if (far < best) { best = far; R.e = e; R.dist = d; R.hunts = hunts; R.name = SF.shipName ? SF.shipName(e) : 'ENEMY'; turn = f.z * x - f.x * z; }
    }
    return turn;      // > 0: he sits to the left of the tail as one looks ahead
  }
  function behind(app) {
    const on = back(app); if (on) { const t = tail(app); if (!app.chase.back) app.chase.backSide = t < 0 ? -1 : 1; } app.chase.back = on; app.rear = on ? R : null;
  }
  // the line that says it stands where the radio speaks (d.radio), so no other message pushes it away
  const LINE = { who: '', text: '', kind: 'warn', k: 1 };
  function words(app, d) {
    d.rear = app.rear || null; if (!app.rear) return;      // (d.rear: for the display, who sits there: e, name, dist, hunts, n)
    LINE.who = R.e ? 'BEHIND YOU' : 'LOOKING BEHIND'; LINE.kind = R.e ? (R.hunts ? 'lost' : 'warn') : 'say';
    LINE.text = R.e ? R.name + '  ' + Math.max(1, Math.round(R.dist)) + (R.hunts ? '  \u00b7  HUNTS YOU' : '') + (R.n > 1 ? '  \u00b7  ' + (R.n - 1) + ' MORE' : '') : 'NOBODY THERE'; d.radio = LINE;
  }

  // ---- the glides
  const soft = (t) => { t = clamp(t, 0, 1); return 1 - t * t * t * (t * (t * 6 - 15) + 10); }, S = { fly: false, dead: false, ok: false, kind: 0, t: 0, T: 1, reach: 0 }; let L = null;
  // a cut that is meant (from watching into the flight and back, a new ship in the cockpit, out of the bay): the picture opens like an eye, in a quarter of a second
  const LID = { el: null, t: 0, k: 0 }; function blink() { LID.t = 0.26; }
  function lid(dt) {      // (real time: it opens in a pause too)
    if (LID.t <= 0 && !LID.k) return; if (!LID.el) { if (!root.document || !root.document.body) return; const d = LID.el = root.document.createElement('div'); d.id = 'sf-lid'; d.style.cssText = 'position:fixed;inset:0;z-index:1;pointer-events:none;background:#02050a;opacity:0;display:none'; root.document.body.appendChild(d); }
    LID.t = Math.max(0, LID.t - dt); const x = LID.t / 0.26, k = x * x * (3 - 2 * x) * 0.96; if (k !== LID.k) { LID.k = k; LID.el.style.opacity = k.toFixed(3); LID.el.style.display = k > 0.004 ? 'block' : 'none'; if (k <= 0.004) LID.k = 0; }
  }
  function glide(app, cam, dt) {
    if (!root.THREE || !cam.isPerspectiveCamera) { S.fly = false; return; }
    if (!L) { const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(); L = { p: V(), q: Q(), dp: V(), dq: Q(), v: V(), i: Q(), r: Q(), go: V(), turn: V(), g0: V(), t0: V(), fov: 0, df: 0 }; }
    const on = app.mode === 'flight' && !app.top && !app.watching && !app.attract && !app._look, dead = on && !!app.proxy.suspended, W = 256 * SF.CELL, pos = app._v.pos, inside = app.cam === 'cockpit', zoom = !!app.game.mm && app.game.combat.status.status === 'zoomin';
    const how = (SF.steerOptions.smoothSteer ? 1 : 0) + (app.steer.free ? 2 : 0) + (app.opts && app.opts.calmHorizon ? 4 : 0) + (inside ? 8 : 0), turned = S.how !== how && S.ok && S.fly && ((S.how ^ how) & 8) === 0; S.how = how;      // (the pilot chose another way to steer: the picture leans differently)
    if (!on) { if (S.fly && app.watching && !app.attract) blink(); S.fly = S.dead = S.ok = false; S.kind = 0; S.from = (app.watching || app.mode === 'free') && !app.attract; return; } if (app.chase.rear) S.ok = false;      // (no glide out of the view behind: that would be half a turn)
    if (!S.fly || dead !== S.dead || turned) {
      const d = L.v.copy(L.p).sub(cam.position); d.x -= Math.round(d.x / W) * W; d.z -= Math.round(d.z / W) * W; S.kind = 0;
      if (S.fly && S.ok && d.length() < 260 && (turned || !inside || dead)) { S.kind = 1; S.t = 0; S.T = turned ? 0.6 : dead ? 0.75 : 0.9; L.df = L.fov - cam.fov; if (dead) { L.g0.copy(L.go).multiplyScalar(0.45); L.t0.copy(L.turn).multiplyScalar(inside ? 1 : 0.4); } else { L.g0.set(0, 0, 0); L.t0.set(0, 0, 0); } L.dp.copy(d); L.dq.copy(cam.quaternion).invert().multiply(L.q); if (L.dq.w < 0) { L.dq.x *= -1; L.dq.y *= -1; L.dq.z *= -1; L.dq.w *= -1; } }
      else { if (S.from || S.dead) blink(); if (!inside && !dead && !zoom) { S.kind = 2; S.t = 0; S.T = 1.15; } }      // from further off: the camera comes in behind the ship
    }
    S.fly = true; S.dead = dead; S.from = false;
    if (S.kind) {
      S.t += dt / S.T; if (S.t >= 1) S.kind = 0;
      // (shot down: the camera goes on turning as it did and a little of its way, and comes to rest; it does not stop dead with the ship, and it does not leave the fire behind it. From behind, the lag of the view turns on by itself)
      else if (S.kind === 1) { const k = soft(S.t), j = S.t * Math.pow(1 - S.t, 3) * S.T, a = L.t0.length() * j; cam.position.addScaledVector(L.dp, k).addScaledVector(L.g0, j); cam.quaternion.multiply(L.r.slerpQuaternions(L.i, L.dq, k)); if (a > 1e-6) cam.quaternion.multiply(L.r.setFromAxisAngle(L.v.copy(L.t0).normalize(), a)); if (Math.abs(L.df) > 0.01) { cam.fov += L.df * k; cam.updateProjectionMatrix(); } }
      else { const k = Math.pow(1 - S.t, 3); cam.position.addScaledVector(L.v.copy(cam.position).sub(pos), 2.4 * k); }
      const g = app._co ? app._co.ground(cam.position.x, cam.position.z) + 0.8 : -1e9; if (cam.position.y < g) cam.position.y = g;
    }
    if (dt > 0) {      // how the camera moves and turns, for the moment something ends
      const v = L.v.copy(cam.position).sub(L.p), q = L.r.copy(L.q).invert().multiply(cam.quaternion), s = q.w < 0 ? -2 : 2; v.x -= Math.round(v.x / W) * W; v.z -= Math.round(v.z / W) * W;
      if (S.ok && v.length() < 200 * dt + 0.5) { L.go.copy(v).divideScalar(dt); L.turn.set(q.x * s, q.y * s, q.z * s).divideScalar(dt); if (L.turn.length() > 4) L.turn.setLength(4); } else { L.go.set(0, 0, 0); L.turn.set(0, 0, 0); }
    }
    L.p.copy(cam.position); L.q.copy(cam.quaternion); L.fov = cam.fov; S.ok = true;
  }

  // ---- the bay. The original cuts to the camera at the front end of the hangar and back (Draw_Frame.c docked_camera), and so does ORIGINAL 1995. With the smooth
  // steering (invented): from behind, the camera follows the ship in, swings round her as soon as she is inside and ends in that place, in even motion and between
  // the walls (ROOM units to either side of her). On the way out it watches her go, and as soon as she is free it is behind her again: a cut, there are walls in
  // between, and it comes in from a little further off. Who sits in the cockpit stays there; the key for the view shows her from the bay's camera.
  // d: the docking (null: none), at: the bay's camera, axis: the way the hangar runs. Returns 1 while the picture is the bay's, 0 while it is the flight's
  const BAY = { on: false, t: 0, side: 1, game: null }, SWING = 1.5, WAIT = 0.34, ROOM = 2.7, UP = { x: 0, y: 1, z: 0 }; let B = null;
  SF.bayView = function (app, cam, dt, pos, d, at, axis) {
    const smooth = !!(SF.steerOptions && SF.steerOptions.smoothSteer), inside = app.cam === 'cockpit';
    if (BAY.game !== app.game) { BAY.game = app.game; BAY.on = false; }      // (the last mission ended in a bay: the next one does not begin with the way out of it)
    if (!d) { if (BAY.on && smooth && !inside) { S.kind = 2; S.t = 0; S.T = 1.0; blink(); } BAY.on = false; return 0; }
    if (!BAY.on) { BAY.on = true; BAY.t = d.status === 1 ? -WAIT : 0; BAY.side = 0; } BAY.t = Math.min(SWING, BAY.t + dt); if (smooth && inside) { BAY.t = SWING; return 0; }
    if (!B) B = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), i: new THREE.Quaternion(), r: new THREE.Quaternion(), p: new THREE.Vector3() };
    const look = (p, q) => q.setFromRotationMatrix(B.m.lookAt(p, pos, UP)), t = smooth ? clamp(BAY.t / SWING, 0, 1) : 1; if (t >= 1) { cam.position.copy(at); look(at, cam.quaternion); return 1; } if (t <= 0) return 0;
    // round the ship: the way from behind her to the place in front of her, by angle, height and distance. What the flight's camera looks beside her melts on the way
    const a = B.p.copy(cam.position).sub(pos), ha = Math.atan2(a.x, a.z), la = a.length(), ea = Math.asin(clamp(a.y / la, -1, 1)), X = at.x - pos.x, Y = at.y - pos.y, Z = at.z - pos.z, lb = Math.hypot(X, Y, Z) || 1, eb = Math.asin(clamp(Y / lb, -1, 1)); let dh = Math.atan2(X, Z) - ha; dh -= 2 * Math.PI * Math.round(dh / (2 * Math.PI));
    if (!BAY.side) BAY.side = Math.abs(dh) > 3.05 ? 1 : Math.sign(dh); if (dh * BAY.side < 0 && Math.abs(dh) > 2) dh += 2 * Math.PI * BAY.side;
    const s = 1 - soft(t), h = ha + dh * s, e = ea + (eb - ea) * s, free = la + (lb - la) * s, wide = Math.abs(Math.sin(h) * axis.z - Math.cos(h) * axis.x) * Math.cos(e) / ROOM, r = Math.pow(Math.pow(free, -4) + Math.pow(wide, 4), -0.25);
    look(cam.position, B.q); B.r.copy(B.q).invert().multiply(cam.quaternion); B.r.slerp(B.i, clamp(s * 2.2, 0, 1)); cam.position.set(pos.x + Math.sin(h) * Math.cos(e) * r, pos.y + Math.sin(e) * r, pos.z + Math.cos(h) * Math.cos(e) * r); look(cam.position, cam.quaternion).multiply(B.r); return 1;
  };

  SF.addPart({
    id: 'view',
    boot(app) {
      app.eyes = 0; app.pose.steer = app.steer; app.pose.loop = app.loop; app.pose.mirror = app._s; app.steer.listen(root, app.input, app.loop); app.chase.pad = app.pad; app.chase.eyeOf = (pos, dt) => { behind(app); return eye(app, pos, dt); };
      SF.addPart({ id: 'behind', data: words });      // (last of all, so nobody's radio lies over it)
      const M = app.mouse, c = app.renderer.domElement; M.middle = false; app.rear = null; root.addEventListener('blur', () => { M.middle = false; });
      c.addEventListener('mousedown', (e) => { if (e.button === 1) { e.preventDefault(); M.middle = M.on; } }); document.addEventListener('mouseup', (e) => { if (e.button === 1) M.middle = false; });
    },
    view(app, cam, dt, real) { app.steer.inside = app.cam === 'cockpit'; app.chase.quiet = !!(SF.uiOptions && SF.uiOptions.calmFx); app.eyes = flies(app) ? app.chase.eyes : 0; glide(app, cam, dt); lid(real == null ? dt : real); },
  });
  SF.viewEyes = { meant, foe };
})(typeof window !== 'undefined' ? window : globalThis);
