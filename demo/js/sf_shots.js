// sf_shots.js — what the lasers look like: a bolt with a character of its own for each level of the player's laser, red-orange ones for the
// enemy, blue-white ones for friends; the flash at the muzzle, the light on what is near, and what a shot does where it hits (earth, rock,
// sand, snow, water, concrete and metal). Called by sf_effects.js. invented look, view only: it reads the shots of the simulation and
// keeps its own notes about them in a WeakMap (CONTRACTS C23).
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, C = SF.CELL, rnd = Math.random, spread = (k) => (Math.random() - 0.5) * 2 * k, TAU = Math.PI * 2;
  // c: colour (linear); w: width with its glow; len: how much of the segment is drawn, from its tail on (the gaps give the rhythm);
  // par: pulses along the bolt, twist of the strands wound round it, bright head, glow; hit: what it does to things (0 needle, 1 splash of
  // light, 2 crackle, 3 small blast)
  const LOOK = SF.LASER_LOOK = [
    { c: [1.0, 0.10, 0.30], w: 0.46, len: 0.26, par: [0, 0, 0.8, 0.34], hit: 0 },      // 0 a short ruby needle
    { c: [1.0, 0.06, 0.60], w: 0.54, len: 0.40, par: [0, 0, 0.9, 0.36], hit: 0 },      // 1 magenta
    { c: [0.80, 0.10, 1.0], w: 0.52, len: 0.42, par: [2, 0, 1.0, 0.36], hit: 0 },      // 2 a violet pair in two beats
    { c: [0.05, 1.0, 0.36], w: 0.56, len: 0.38, par: [0, 0, 1.2, 0.34], hit: 1 },      // 3 an emerald pair, short and dense
    { c: [0.22, 1.0, 0.12], w: 0.62, len: 0.54, par: [3, 0, 1.2, 0.34], hit: 1 },      // 4 a lime pair in three beats
    { c: [0.06, 0.55, 1.0], w: 0.62, len: 0.52, par: [0, 0.62, 1.0, 0.30], hit: 2 },   // 5 three azure bolts with strands of current
    { c: [0.16, 0.86, 1.0], w: 0.68, len: 0.62, par: [4, 0.62, 1.1, 0.30], hit: 2 },   // 6 ice-blue, beats and current
    { c: [1.0, 0.52, 0.06], w: 0.80, len: 0.60, par: [0, 0.44, 1.7, 0.34], hit: 3 },   // 7 molten gold with a heavy head
  ];
  const FOE = { c: [1.0, 0.13, 0.03], w: 0.80, len: 0.46, par: [0, 0, 2.4, 0.50], hit: 0, foe: 1 }, GUN = { c: [1.0, 0.27, 0.04], w: 0.95, len: 0.30, par: [2, 0, 2.6, 0.50], hit: 1, foe: 1 }, FRIEND = { c: [0.42, 0.70, 1.0], w: 0.80, len: 0.46, par: [0, 0, 1.4, 0.40], hit: 0 }, POD = { c: [0.55, 1.0, 0.78], w: 0.46, len: 0.34, par: [0, 0, 0.8, 0.32], hit: 0 };

  SF.Shots = function (app, sceneOf) {
    const NOTE = new WeakMap(), LP = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0 };
    const sideOf = (o) => (o && (o.sdb && o.sdb.side !== undefined ? o.sdb.side : o.side) === 1 ? 1 : 0), level = () => Math.max(0, Math.min(7, app.ship.perf.weapons[0] | 0));
    function byOwner(o) { return o === SF.PLAYER_REF || (o && o === app.proxy) ? LOOK[level()] : typeof o === 'number' && o <= 16384 ? GUN : sideOf(o) ? FRIEND : FOE; }
    function lookOf(L) { let k = NOTE.get(L); if (!k) NOTE.set(L, k = byOwner(L.owner)); return k; }

    // a flash where a shot leaves its gun: small, over in two pictures, and light on what stands near
    function muzzle(L, size, k, v, light) {
      const p = sceneOf(L.x, L.y, L.z, Q), fx = app.fx, c = k.c; let dx = -((L.x2 - L.x) | 0), dy = L.z2 - L.z, dz = (L.y2 - L.y) | 0; const l = 1 / (Math.hypot(dx, dy, dz) || 1); dx *= l; dy *= l; dz *= l;
      fx.spawnBeam(p.x, p.y, p.z, p.x + dx * size * 1.5, p.y + dy * size * 1.5, p.z + dz * size * 1.5, size * 0.40, c[0], c[1], c[2], 0.05, 0.55, 3); fx.add(p.x + dx * 0.2, p.y + dy * 0.2, p.z + dz * 0.2, { v, s0: size * 1.15, s1: size * 0.4, life: 0.045, c: c.map((v) => v * 0.9), type: 3 });
      fx.glow(p.x + dx, p.y + dy, p.z + dz, 9 + size * 5, c[0], c[1], c[2], light || 1.1);
    }
    // the player's ship fired: which level each shot has is only known now
    function fired(ev) {
      const k = LOOK[level()], inside = app._inside, u = C * SF.TICK_HZ / P24, o = app.proxy, v = [-(o.xv | 0) * u, (o.zv | 0) * u, (o.yv | 0) * u]; for (const s of ev.shots) { NOTE.set(s.laser, k); if (inside) { const p = sceneOf(s.laser.x, s.laser.y, s.laser.z, Q); app.fx.glow(p.x, p.y, p.z, 6, k.c[0], k.c[1], k.c[2], 0.16); } else muzzle(s.laser, 0.55 + 0.07 * s.power, k, v, 0.22); }      // (one's own shots: a glint on ship and cabin)
     
    }

    // live shots (tail x .. head x2), interpolated between ticks; drawn as one-frame bolts. The beam laser's 32 segments become one braid
    // through their joints, so the corkscrew stays (T-029)
    function draw(alpha) {
      const fx = app.fx; let beam = false;
      for (const L of app.lasers.items) {
        if (L.beam) { beam = true; continue; }
        const k = lookOf(L), a = L.born ? 0 : alpha, f = k.len * (L.born ? 0.12 + 0.88 * alpha : 1), c = k.c;      // a new one grows out of its muzzle
        sceneOf((L.px + ((L.x - L.px) | 0) * a) >>> 0, (L.py + ((L.y - L.py) | 0) * a) >>> 0, L.pz + (L.z - L.pz) * a, LP);
        const hx = LP.x + SF.sx(((L.x2 - L.x) | 0) / P24) * f, hy = LP.y + SF.sy(((L.z2 - L.z) | 0) / P24) * f, hz = LP.z + SF.sz(((L.y2 - L.y) | 0) / P24) * f, d = Math.hypot(hx - fx.cx, hy - fx.cy, hz - fx.cz);
        fx.spawnBeam(LP.x, LP.y, LP.z, hx, hy, hz, k.w * (0.76 + 0.06 * L.type), c[0], c[1], c[2], 1e-4, 1.0, 0, k.par);
        if (k.foe && d < 900) fx.add(hx, hy, hz, { s0: Math.max(1.5 + 0.12 * L.type, d * 0.021), life: 1e-4, c: [1.9, 0.34, 0.06], type: 2, seed: 0 });      // theirs carry a lamp one sees coming
        const own = L.owner === SF.PLAYER_REF || (L.owner && L.owner === app.proxy) ? Math.max(0.05, Math.min(1, (d - 26) / 60)) : 1;      // one's own salvo lights what it flies past, not the ship it has just left: that turned cyan or yellow with every shot
        if (d < 300) fx.glow(LP.x, LP.y, LP.z, 17 + 1.6 * L.type, c[0] + 0.05, c[1] + 0.05, c[2] + 0.05, (1.5 + 0.12 * L.type) * own, hx, hy, hz);
      }
      fx.ribbon = null; if (!beam) return;
      const segs = app.game.combat.beam.segs, R = fx.ribbon = [];
      for (const s of segs) R.push(Object.assign({}, sceneOf((s.px + ((s.x - s.px) | 0) * alpha) >>> 0, (s.py + ((s.y - s.py) | 0) * alpha) >>> 0, s.pz + (s.z - s.pz) * alpha, LP)));
      const e = segs[segs.length - 1]; R.push(Object.assign({}, sceneOf(e.x2, e.y2, e.z2, LP)));
      const st = fx.fire > 1 ? 2 : 8; for (let i = 0; i + st < R.length; i += st) { const a = R[i], b = R[i + st], x = fx.near(b.x - a.x), z = fx.near(b.z - a.z); fx.glow(a.x, a.y, a.z, 34, 0.42, 0.40, 1.0, 2.6 + 0.6 * rnd(), a.x + x, b.y, a.z + z); }
      for (let i = 0; i < 2; i++) { const q = R[1 + (rnd() * 30) | 0]; if (rnd() < 0.6) fx.sparks(q.x, q.y, q.z, 1, 12, 0.18, [2.4, 2.6, 9], 0.45, 2, { grav: 0 }); }
      // where it goes into the ground: a burning point
      for (let i = 1; i < R.length; i++) { const g = fx.ground(R[i].x, R[i].z); if (R[i].y > g + 0.4) continue; if (rnd() < 0.5) { fx.add(R[i].x, g + 0.5, R[i].z, { s0: 7, s1: 3, life: 0.06, c: [2.4, 2.2, 6], type: 3 }); fx.sparks(R[i].x, g + 0.5, R[i].z, 3, 30, 0.25, [4, 4, 9], 0.6, 1.2, { bounce: 1 }); } break; }
    }

    // ---- where a shot ends. e: { type 'ground' | 'object', x, y, z (fixed point), power, owner, took: steps the ground lost }
    function hit(e) {
      const fx = app.fx, W = fx.world(), k = byOwner(e.owner), c = k.c, w = Math.min(8, e.power), s = 0.55 + 0.085 * w, p = sceneOf(e.x, e.y, app.world.space ? e.z : Math.max(e.z, 0), Q), wall = e.type === 'object'; let x = p.x, y = p.y, z = p.z, n = [0, 1, 0], soil = null;
      if (wall || app.world.space) {                                    // against a wall, a rock in space: the mark faces the way the shot came
        const f = e.owner === SF.PLAYER_REF ? app.ship : SF.attackerAt(e.owner); if (f) { const a = SF.wrapDelta(f.x - e.x / P24), b = SF.wrapDelta(f.y - e.y / P24), h = (e.owner === SF.PLAYER_REF ? app.ship.z : e.z / P24) - e.z / P24, l = 1 / (Math.hypot(a, b, h) || 1); n = [-a * l, h * l, b * l]; }
      } else {
        const g = app.world.findHeight(e.x / P24, e.y / P24); y = SF.sy(g / SF.STEPS_PER_CELL);
        if (g <= 0 && app.world.h(((e.x + 0x800000) >>> 0) >>> 24, ((e.y + 0x800000) >>> 0) >>> 24) < 17) { splash(x, z, s, c); return; }
        soil = fx.soil(x, z) || W.dust;
      }
      if (app.world.space) y = SF.sy(e.z / P24); const d = fx.far(x, y, z), q = d > 500 ? 0.35 : d > 220 ? 0.65 : 1, bright = wall ? 1 : 0.75, X = x + n[0] * 0.5, Y = y + n[1] * 0.5, Z = z + n[2] * 0.5;
      fx.add(X, Y, Z, { s0: (2.6 + 0.4 * w) * (k.hit === 3 ? 1.3 : 1), s1: 0.8, life: 0.06, c: c.map((v) => (v * 2.2 + 0.25) * bright), type: 3 }); fx.spawnFlashLight(x + n[0] * 2, y + n[1] * 2, z + n[2] * 2, 20 + 2 * w, c[0], c[1], c[2], 1.7, 0.10);
      fx.marks.add({ kind: SF.MARK.BURN, x, y, z, n, r0: (0.8 + 0.13 * w) * (0.8 + 0.4 * rnd()), deep: 2.2, life: wall ? 5 : W.air || app.world.space ? 2.5 : 9, c: c.map((v) => v * 0.7 + 0.3), a: wall ? 0.7 : W.air || app.world.space ? 0.35 : 0.8, heat: 1.05, cool: 1.1 + 0.14 * w });
      // sparks fly off along the surface and back towards the gun; what the ground is made of follows
      const bare = !wall && e.took === 0, m = Math.max(2, Math.round((wall || bare ? 5 + w : 3 + w * 0.5) * q)), hot = c.map((v) => v * 6 + 1.2);
      for (let i = 0; i < m; i++) { const v = (12 + rnd() * 30) * s, a = rnd() * TAU, t = [Math.cos(a), Math.abs(n[1]) > 0.7 ? 0.25 : Math.sin(a) + 0.35, Math.sin(a * 1.7)]; fx.add(X, Y, Z, { v: [(n[0] * 0.8 + t[0]) * v, (n[1] * 0.8 + t[1]) * v, (n[2] * 0.8 + t[2]) * v], s0: 0.13 + 0.10 * rnd() * s, s1: 0.05, life: 0.22 + rnd() * 0.5, c: rnd() < 0.55 ? hot : W.spark, type: 1, grav: k.hit === 2 ? 4 : 40, drag: 1.2, bounce: 1 }); }
      if (k.hit === 2 && q > 0.6) for (let i = 0; i < 2; i++) { const a = rnd() * TAU, l = 1.5 + rnd() * 2.4; fx.spawnBeam(X, Y, Z, X + Math.cos(a) * l + n[0], Y + spread(1.4) + n[1], Z + Math.sin(a) * l + n[2], 0.30, c[0], c[1], c[2], 0.08 + rnd() * 0.06, 0.8, 2); }      // a crackle of current
      if (k.hit === 1) fx.add(X, Y, Z, { s0: 0.8, s1: 4.5 * s + 1, life: 0.16, c: c.map((v) => v * 1.3), a: 0.7, type: 4 });      // a splash of light
      if (k.hit === 3) for (let i = 0; i < 2; i++) fx.add(X + spread(0.4), Y, Z + spread(0.4), { v: [n[0] * 5 + spread(5), n[1] * 5 + 3, n[2] * 5 + spread(5)], s0: 1.4, s1: 5.2, life: 0.7, c: W.smoke, a: 0.8, drag: 3, grav: -4, heat: 1.1, cool: 0.30 });      // gold bursts
      if (wall) { if (rnd() < 0.5 * q) fx.add(X, Y, Z, { v: [n[0] * 3, 2 + n[1] * 3, n[2] * 3], s0: 0.9, s1: 4.2, life: 0.9 + rnd() * 0.6, c: [0.20, 0.19, 0.18], a: 0.34, drag: 1.6, grav: -1 }); if (rnd() < 0.16 * q) fx.spawnDebrisBurst(x, y - 1, z, 1, 0.16, 0.6); }
      else if (bare) {                                                 // the floor, nothing is left to take: bare rock, sparks skip along it over a flat breath of dust
        if (rnd() < 0.5 * q) fx.sparks(X, Y, Z, 3, 24, 0.10, W.spark, 0.55, 1.6, { bounce: 1, grav: 26 });
        if (rnd() < 0.4 * q) fx.add(X, Y, Z, { v: [spread(10), 0.8, spread(10)], s0: 0.9 * s, s1: (3.2 + rnd() * 1.6) * s, life: 0.45 + rnd() * 0.3, c: soil, a: 0.26, drag: 3.2, grav: 1, f0: 0.2 });
      }
      else if (rnd() < 0.8 * q) {                                      // earth, sand, snow thrown up in a short jet, a few clods
        const snow = soil[2] > 0.6; fx.add(X, Y, Z, { v: [spread(3), (9 + rnd() * 9) * s, spread(3)], s0: 1.0 * s, s1: (4.4 + rnd() * 2.4) * s, life: 0.7 + rnd() * 0.6, c: soil, a: snow ? 0.62 : 0.5, drag: 2.0, grav: 7, f0: 0.15, type: snow ? 5 : 0 });
        if (rnd() < 0.5) fx.spawnDebrisBurst(x, y - 1, z, 1, 0.13 + 0.02 * w, 0.8);
      }
      if (rnd() < 0.10) fx.spawnSmoke(X, Y, Z, 'damage', 0.30);
    }
    // the shield of a fighter answers a hit: a thin ripple on the hull itself, from the place that was hit, gone in a third of a second (sf_marks.js). It flies and turns with the ship; two at a time are
    // enough on one ship. Not round cruisers, and not for whoever sits inside. (a ball round the ship stood before the pilot's eyes as long as somebody hit him)
    const RIPPLES = new WeakMap(), AT = new THREE.Vector3(), O = new THREE.Vector3(), TURN = new THREE.Quaternion();
    function ripple(S, player, x, y, z, c) {
      const fx = app.fx, view = app.fighterView, mesh = app.shipMesh; if (!S || S.x === undefined || (!player && S.kind !== 'fighter') || (player && app._inside)) return; const pose = () => view.pose(S, S.born ? 0 : Math.min(1, Math.max(0, app._alpha || 0)), app.refX || 128, app.refY || 128, O, TURN);
      const size = player ? mesh.userData.size || 1 : 1, o = sceneOf(S.x, S.y, S.z, Q); if (player) TURN.copy(mesh.quaternion); else pose(); AT.set(fx.near(x - o.x), y - o.y, fx.near(z - o.z)).divideScalar(size).applyQuaternion(TURN.invert());      // (from the ship to the hit at the same tick: the drawn ship is up to three units behind)
      const r = Math.hypot(AT.x / 1.15, AT.y / 0.30, AT.z / 1.15); if (r > 1) AT.multiplyScalar(1 / r); const at = AT.clone(), L = (RIPPLES.get(S) || []).filter((m) => m.t < m.life); while (L.length > 1) L.shift().t = 1e9;      // (the hit is on the box the simulation tests, a little outside the hull: drawn in to it)
      const m = { kind: SF.MARK.RIPPLE, x, y, z, r0: 1.9 * size, deep: 1.9 * size, life: 0.35, c, a: 1, ride(q) { if (player) { if (app._inside || !mesh.visible) return false; mesh.localToWorld(AT.copy(at)); } else { if (!S.alive) return false; pose(); AT.copy(at).applyQuaternion(TURN).add(O); } q.x = AT.x; q.y = AT.y; q.z = AT.z; return true; } }; fx.marks.add(m); L.push(m); RIPPLES.set(S, L);
    }
    // a shot met a ship in flight: everything goes along with the ship (v, units a second), or the flash would hang where the ship was. A bright point in the
    // colour of the laser, sparks torn off its skin, now and then a splinter with a wisp of smoke. e: { x, y, z, power, owner, player }
    function struck(e, v) {
      const fx = app.fx, W = fx.world(), k = byOwner(e.owner), c = k.c, w = Math.min(8, e.power || 1), p = sceneOf(e.x, e.y, e.z, Q), x = p.x, y = p.y, z = p.z, d = fx.far(x, y, z), q = d > 420 ? 0.4 : 1, s = e.player ? 0.42 : 1, l = fx.calm() ? 0.45 : 1, pale = c.map((u) => (u * 2.4 + 0.7) * l), go = (u) => [v[0] * u, v[1] * u, v[2] * u];
      const far = Math.max(1, d / 130);      // (a hit far away is still a point one sees)
      fx.add(x, y, z, { v, s0: (3.0 + 0.45 * w) * s * far, s1: 1.0 * s * far, life: 0.075, c: pale, type: 3 }); fx.add(x, y, z, { v: go(0.98), s0: (3.4 + 0.4 * w) * s * far, s1: (6.5 + 0.7 * w) * s * far, life: 0.17, c: c.map((u) => (u * 0.95 + 0.08) * l), type: 2 }); fx.spawnFlashLight(x, y + 1, z, 22 + 2 * w, c[0], c[1], c[2], 1.3, 0.12);
      if (d < 420) ripple(e.ship, e.player, x, y, z, c.map((u, i) => (u * 0.8 + [0.10, 0.22, 0.40][i]) * 2.6 * l));
      for (let i = 0, m = Math.round((6 + 0.8 * w) * q); i < m; i++) { const a = rnd() * TAU, b = Math.asin(spread(1)), u = (16 + rnd() * 34) * (0.8 + 0.05 * w) * (e.player ? 0.6 : 1); fx.add(x, y, z, { v: [v[0] * 0.92 + Math.cos(a) * Math.cos(b) * u, v[1] * 0.92 + Math.sin(b) * u, v[2] * 0.92 + Math.sin(a) * Math.cos(b) * u], s0: (0.10 + rnd() * 0.16) * s, s1: 0.04, life: 0.20 + rnd() * 0.42, c: rnd() < 0.5 ? c.map((u) => u * 6 + 1.4) : W.spark, type: 1, grav: 14, drag: 1.0, ride: 1 }); }
      if (W.air && !fx.space && rnd() < 0.7 * q) fx.add(x, y, z, { v: go(0.55), s0: 0.6, s1: 3.2 + rnd() * 2.2, life: 0.55 + rnd() * 0.5, c: W.smoke, a: 0.55, drag: 2.2, heat: 0.7, cool: 0.2, f0: 0.2 });
      if (rnd() < 0.22 * q) { const u = fx.crumb(x, y, z, v[0] * 0.8 + spread(16), v[1] * 0.8 + spread(12) + 5, v[2] * 0.8 + spread(16), 0.13 + rnd() * 0.16, 1); u.iron = true; }
    }
    function splash(x, z, s, c) {
      const fx = app.fx; fx.spawnWaterSplash(x, 0, z, 0.22 + 0.18 * s); fx.add(x, 0.6, z, { v: [spread(1), 13 * s, spread(1)], s0: 0.9 * s, s1: 3.6 * s, life: 0.5, c: [0.62, 0.68, 0.74], a: 0.75, type: 5, grav: 26, drag: 0.6, f0: 0.1 });
      fx.add(x, 0.5, z, { s0: 4.5 * s, s1: 2, life: 0.07, c: c.map((v) => v * 1.5), type: 2 }); if (rnd() < 0.5) fx.add(x, 0.4, z, { v: [spread(1), 2.5, spread(1)], s0: 1.6 * s, s1: 7 * s, life: 1.4, c: [0.60, 0.64, 0.68], a: 0.22, drag: 0.8, grav: -1.2, f0: 0.4, fin: 0.2 });      // steam
    }
    // a pod's shot, a gun's, a fighter's, a cruiser's: note the look, flash at the muzzle
    function other(L, size, kind) {
      if (!L) return; if (kind === 'pod') NOTE.set(L, POD); muzzle(L, size, lookOf(L)); const fx = app.fx, W = fx.world(); if (size < 1 || !fx.fire || !W.air || fx.space) return;
      // powder smoke: a gun on the ground and a cruiser's breathe out after a shot
      const p = sceneOf(L.x, L.y, L.z, Q); if (fx.far(p.x, p.y, p.z) > 420) return; let dx = -((L.x2 - L.x) | 0), dy = L.z2 - L.z, dz = (L.y2 - L.y) | 0; const l = 1 / (Math.hypot(dx, dy, dz) || 1); dx *= l; dy *= l; dz *= l;
      for (let i = 0; i < 2 * fx.fire; i++) { const u = 4 + 11 * rnd(); fx.add(p.x + dx * i * 0.5, p.y + dy * i * 0.5, p.z + dz * i * 0.5, { v: [dx * u + spread(1.2), dy * u + 0.8 + spread(0.6), dz * u + spread(1.2)], s0: 0.5 * size, s1: (1.8 + 1.4 * rnd()) * size, life: 0.7 + rnd() * 0.7, c: [0.36, 0.34, 0.33], a: 0.30, drag: 3.4, grav: -0.6, f0: 0.35, fin: 0.05 }); }
    }
    return { draw, fired, hit, struck, other, lookOf };
  };
})(window);
