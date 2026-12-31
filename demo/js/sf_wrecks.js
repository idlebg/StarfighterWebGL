// sf_wrecks.js — things that die slowly. Cruisers and stations: a hit leaves a wound that glows and smokes; past half of the damage fire flickers
// inside, blasts run along the hull, the lamps fail and the engines stutter, then the hull groans; the break is the simulation's (it takes the
// ship and throws its pieces): blasts over the whole length hide it, and a second later the reactor goes, the last one. Pieces in flight (of
// cruisers, fighters, craft, houses) drag fire and smoke, crumble and burst; a house comes down in its own dust; a hurt fighter drags black smoke.
// The pilot's own wreck burns and falls until it meets the ground or its last blast, 1.8 seconds later; from there the camera flies no further.
// sf_effects.js hands over the events and calls draw() once a frame. invented look: reads the ships list and sf_debris_view.js, writes nothing of
// the simulation, Math.random only (CONTRACTS C23).
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, C = SF.CELL, TPS = 25, T = SF.FX.TYPE, rnd = Math.random, spread = (k) => (Math.random() - 0.5) * 2 * k, GREY = [0.21, 0.195, 0.18], OK = { lamps: 1, thrust: 1 };
  // the camera of the dead (sf_main.js) circles the place where the simulation has the ship; the heart of the wreck flies a little aside of it, so the view goes
  // over to that; and after the last blast it comes to rest and looks at the place, instead of following a wreck that is no more
  const HOLD = { on: false, heart: null, k: 0, t: 0, b: 1, seen: false, p: null };
  SF.addPart({
    id: 'wreck',
    view(app, cam, dt) {
      if (!app.proxy.suspended || app.watching || app.attract || app._look || app.mode !== 'flight') { HOLD.on = HOLD.seen = false; HOLD.heart = null; HOLD.k = 0; return; } if (!HOLD.p) { for (const k of ['p', 'v', 'at', 'last', 'd']) HOLD[k] = new THREE.Vector3(); HOLD.q = new THREE.Quaternion(); HOLD.q1 = new THREE.Quaternion(); }
      const floor = () => { const g = Math.max(app.fx.ground(cam.position.x, cam.position.z), SF.WATER_Y) + 1.6; if (!app.world.space && cam.position.y < g) cam.position.y = g; };
      if (!HOLD.on) {
        const h = HOLD.heart, o = app._v.pos; if (h && h.on) {
          HOLD.k = Math.min(1, HOLD.k + dt / 0.7); const k = HOLD.k * HOLD.k * (3 - 2 * HOLD.k), d = HOLD.d.copy(h.mesh.position).addScaledVector(h.v, dt).sub(o); d.x = app.fx.near(d.x); d.z = app.fx.near(d.z); if (d.length() < 90) { d.multiplyScalar(k); cam.position.add(d); floor(); cam.lookAt(o.x + d.x, o.y + d.y + 1.5 * (1 - Math.exp(-0.9 * (app._deadT || 0))), o.z + d.z); }
        }
        if (HOLD.seen && dt > 0) { HOLD.v.copy(cam.position).sub(HOLD.last).divideScalar(dt); if (HOLD.v.length() > 260) HOLD.v.setLength(0); } HOLD.last.copy(cam.position); HOLD.q.copy(cam.quaternion); HOLD.seen = true; return;
      }
      if (HOLD.t < 0) { HOLD.t = 0; HOLD.p.copy(HOLD.last); HOLD.b = Math.max(3.2, HOLD.v.length() / (0.35 * HOLD.p.distanceTo(HOLD.at) + 1)); } HOLD.t += dt; const t = HOLD.t; cam.position.copy(HOLD.p).addScaledVector(HOLD.v, (1 - Math.exp(-HOLD.b * t)) / HOLD.b); cam.position.y += 5 * (1 - Math.exp(-1.4 * t)); floor();
      cam.lookAt(HOLD.at.x, HOLD.at.y + 1.2 + 2.2 * t, HOLD.at.z);
      if (t < 0.6) { const k = t / 0.6; HOLD.q1.copy(cam.quaternion); cam.quaternion.copy(HOLD.q).slerp(HOLD.q1, k * k * (3 - 2 * k)); }      // from where he looked last, not at once
      return { x: SF.wrap(-HOLD.at.x / C), y: SF.wrap(HOLD.at.z / C) };
    }
  });
  SF.Wrecks = function (app, sceneOf) {
    const BIG = new Map(), SPOTS = new WeakMap(), SIZE = new WeakMap(), PIECE = new WeakMap(), HURT = new Map(), V = () => new THREE.Vector3(), a = V(), b = V(), pose = { pos: V(), q: new THREE.Quaternion() }, one = new THREE.Vector3(1, 1, 1), inv = new THREE.Matrix4(), Q = { x: 0, y: 0, z: 0 };
    const sound = (id, x, y, z, o) => { if (app.audio && app.audio.play) app.audio.play(id, Object.assign({ cell: { x: SF.wrap(-x / C), y: SF.wrap(z / C), z: y / C } }, o)); };

    // places on the skin of a ship, from bow to stern: x, y, z in its own frame (scene units, nose -Z), n: outwards
    function spots(rec) {
      let L = SPOTS.get(rec); if (L) return L; L = []; SPOTS.set(rec, L);
      const B = (rec.boxes || []).filter((q) => q[0] !== 1).map((q) => { const o = { lo: [], d: [] }; for (const [i, k] of [[4, 7], [6, 9], [5, 8]]) { o.lo.push(Math.min(q[i], q[k]) / P24 * C); o.d.push(Math.abs(q[k] - q[i]) / P24 * C); } o.a = o.d[0] * o.d[1] + o.d[1] * o.d[2] + o.d[0] * o.d[2]; return o; }), all = B.reduce((s, q) => s + q.a, 0);
      for (let n = 0; n < 500 && L.length < 72 && all > 0; n++) {
        let r = rnd() * all, o = B[0]; for (const q of B) { o = q; if ((r -= q.a) <= 0) break; }
        const [dx, dy, dz] = o.d, f = [dy * dz * 1.8, dx * dz, dx * dy]; let k = rnd() * (f[0] + f[1] + f[2]), ax = 0; while (ax < 2 && (k -= f[ax]) > 0) ax++; const s = ax === 1 ? (rnd() < 0.55 ? 1 : 0) : rnd() < 0.5 ? 1 : 0, p = [0, 1, 2].map((i) => o.lo[i] + o.d[i] * (i === ax ? s : 0.12 + 0.76 * rnd()));
        if (B.some((q) => q !== o && [0, 1, 2].every((i) => p[i] > q.lo[i] - 0.05 && p[i] < q.lo[i] + q.d[i] + 0.05))) continue;      // inside another block
        L.push({ x: p[0], y: p[1], z: p[2], n: [0, 1, 2].map((i) => (i === ax ? s * 2 - 1 : 0)) });
      }
      if (!L.length) L.push({ x: 0, y: 1, z: 0, n: [0, 1, 0] }); return L.sort((p, q) => p.z - q.z);
    }
    const state = (e) => { let s = BIG.get(e); if (!s) BIG.set(e, s = { m: new THREE.Matrix4(), v: V(), spots: spots(e.rec || {}), hits: [], wounds: [], t: 0.4 + rnd(), flick: 0, lamps: 1, thrust: 1, groan: false }); return s; };
    function place(e, s, alpha) { app.bigships.pose(e, alpha, app.refX || 128, app.refY || 128, pose); s.m.compose(pose.pos, pose.q, one); s.v.set(-(e.xv | 0), e.zv | 0, e.yv | 0).multiplyScalar(C * TPS / P24); }
    // is this ship's power still there? For the lamps and the flames of sf_bigship_view.js
    const power = (e) => BIG.get(e) || OK;

    // a shot met a cruiser: { x, y, z fixed point, ship, power }
    function hit(e) { if (!e.ship || e.ship.kind !== 'big' || !e.ship.rec) return; const s = state(e.ship), p = sceneOf(e.x, e.y, e.z, Q); if (s.hits.length < 6) s.hits.push({ x: p.x, y: p.y, z: p.z, k: 0.35 + 0.09 * (e.power || 1) }); }

    // one blast on the skin at a spot; d: seconds since the ship itself is gone (then it drifts on)
    function burst(s, q, size, debris, d = 0) {
      const fx = app.fx; a.set(q.x, q.y, q.z).applyMatrix4(s.m); b.set(q.n[0], q.n[1], q.n[2]).transformDirection(s.m); const x = a.x + b.x * 2 * size + s.v.x * d, y = a.y + b.y * 2 * size + s.v.y * d, z = a.z + b.z * 2 * size + s.v.z * d, W = fx.world(), n = [b.x, b.y, b.z];
      if (fx.far(x, y, z) > 1300) return; fx.spawnExplosion(x, y, z, size, debris, { dir: [n[0] * 30 * size + s.v.x, n[1] * 30 * size + s.v.y, n[2] * 30 * size + s.v.z], iron: true }); sound('big.inner', x, y, z, { near: 3, minGap: 0.08, maxSame: 3, rate: 0.92 + rnd() * 0.16 });
      // gas on fire blows out of the hole for a moment
      if (fx.far(x, y, z) < 420) { let j = 0; const L = W.light; fx.emit(0.45 + 0.5 * rnd(), 26, (t) => { const k = 1 - t * 0.7; d += 1 / 26; a.set(q.x, q.y, q.z).applyMatrix4(s.m); const X = a.x + s.v.x * d * (s.gone ? 1 : 0), Y = a.y + s.v.y * d * (s.gone ? 1 : 0), Z = a.z + s.v.z * d * (s.gone ? 1 : 0); fx.add(X, Y, Z, { v: [n[0] * 26 * k + s.v.x + spread(3), n[1] * 26 * k + s.v.y + 2, n[2] * 26 * k + s.v.z + spread(3)], s0: 1.6 * k + 0.6, s1: 6.5 * k, life: 0.45 + 0.3 * rnd(), c: W.smoke, a: 0.9, drag: 1.6, heat: 1.15, cool: 0.55 }); if (j++ % 3 === 0) fx.glow(X + n[0] * 3, Y + n[1] * 3, Z + n[2] * 3, 26, L[0], L[1], L[2], 3 * k); }); }
    }
    // blasts that run along the hull, one after the other
    function run(s, n, size) { const S = s.spots, d = (rnd() < 0.5 ? 1 : -1) * (3 + (rnd() * 4 | 0)); let i = (rnd() * S.length) | 0; for (let k = 0; k < n; k++, i = (i + d + S.length * 9) % S.length) { const q = S[i]; app.fx.later(0.02 + k * (0.09 + rnd() * 0.08), () => { if (!s.gone) burst(s, q, size * (0.7 + 0.6 * rnd()), k === 0); }); } }

    function ship(e, dt, alpha, W) {
      const fx = app.fx, s = state(e), L = W.light; place(e, s, alpha);
      const full = Math.max(1, e.perf && e.perf.shields ? e.perf.shields << 5 : 100), hurt = SF.clamp(1 - e.shields / full, 0, 1), D = fx.far(pose.pos.x, pose.pos.y, pose.pos.z);
      if (s.hits.length) { inv.copy(s.m).invert(); for (const h of s.hits) { a.set(h.x, h.y, h.z).applyMatrix4(inv); s.wounds.push({ x: a.x, y: a.y, z: a.z, k: Math.min(1, h.k) }); if (s.wounds.length > 10) s.wounds.shift(); } s.hits.length = 0; }
      for (let i = s.wounds.length - 1; i >= 0; i--) {
        const w = s.wounds[i]; w.k *= Math.exp(-dt * (hurt > 0.4 ? 0.22 : 0.75)); if (w.k < 0.07) { s.wounds.splice(i, 1); continue; } if (D > 700) continue;
        a.set(w.x, w.y, w.z).applyMatrix4(s.m); const f = (0.6 + 0.4 * Math.sin(app.time * 31 + w.x * 7) * Math.sin(app.time * 13.7 + w.z * 3)) * w.k, x = a.x, y = a.y, z = a.z;
        fx.add(x, y, z, { s0: 4 + 7 * w.k, life: 1e-4, c: L.map((v) => v * 2.6 * f), type: T.GLOW, seed: 0 }); if (D < 400) fx.glow(x, y, z, 12 + 10 * w.k, L[0], L[1], L[2], 2.0 * f);
if (D < 520 && w.k > 0.15) fx.trail(w, x, y, z, { w0: 0.5 + 0.4 * w.k, w1: 1.6 + 2.4 * w.k, life: W.air ? 2.0 : 0.7, c: W.smoke, a: 0.80 * Math.min(1, w.k * 1.6), hot: 1.0, cool: 0.25, step: 1.6 }); if (rnd() < dt * 8 * w.k) fx.sparks(x, y, z, 1, 14, 0.16, W.spark, 0.7);
      }
      // past half: h grows from 0 to 1
      const h = (hurt - 0.52) / 0.48; if (h <= 0) { s.lamps = s.thrust = 1; return; }
      if ((s.flick -= dt) < 0) { s.lamps = s.lamps ? 0 : 1; s.flick = s.lamps ? 0.04 + rnd() * 1.4 * (1 - h) : 0.04 + rnd() * 0.8 * h; } s.thrust = s.lamps ? 1 - 0.35 * h : 1 - 0.8 * h;
      if (D > 1300) return;
      if (rnd() < dt * (1.5 + 9 * h)) { const q = s.spots[(rnd() * s.spots.length) | 0]; a.set(q.x + q.n[0], q.y + q.n[1], q.z + q.n[2]).applyMatrix4(s.m); fx.spawnFlashLight(a.x, a.y, a.z, 24 + 14 * rnd(), L[0], L[1], L[2], 3 + 4 * h, 0.07 + 0.12 * rnd()); fx.add(a.x, a.y, a.z, { s0: 5 + 5 * h, s1: 2, life: 0.09, c: L.map((v) => v * 2.4), type: T.GLOW }); }      // fire behind the windows
      if ((s.t -= dt * (0.30 + h)) < 0) { s.t = 0.9 + rnd() * 1.1; run(s, 1 + Math.round(h * (1.5 + 3.5 * rnd())), 0.26 + 0.24 * h); }
      if (h > 0.62 && !s.groan) { s.groan = true; sound('big.groan', pose.pos.x, pose.pos.y, pose.pos.z, { near: 5, maxSame: 1 }); run(s, 5, 0.42); }
    }

    // the break: { ship, x, y, z } of 'bigShipDestroyed'
    function dead(e) {
      const fx = app.fx, s = state(e.ship); if (e.ship.rec) place(e.ship, s, 1); BIG.delete(e.ship); s.gone = true; if (app.bigships.stations && app.bigships.stations.takes(e.ship)) { app.bigships.stations.die(e.ship, s.m, s.v); return; }      // (a station has an end of its own: sf_station_end.js)
      const p = sceneOf(e.x, e.y, e.z, Q), x = p.x, y = p.y, z = p.z, W = fx.world(), S = s.spots, v = s.v, mother = e.ship.type === SF.MOTHER_SHIP, L = (e.ship.rec && e.ship.rec.boxes || []).reduce((m, b) => [4, 5, 6].reduce((q, i) => Math.max(q, Math.abs(b[i]), Math.abs(b[i + 3])), m), 0) / P24, big = SF.clamp(L / 3.2, 0.8, 1.45), n = Math.round([4, 8, 11][fx.fire] * big);      // big: 1 for a cruiser of the usual size
      fx.spawnExplosion(x, y, z, 1.5, true, { dir: [v.x, v.y, v.z], iron: true }); fx.spawnFlashLight(x, y + 4, z, 210, W.flash[0], W.flash[1], W.flash[2], 5, 0.5);
      for (let k = 0; k < n; k++) { const q = S[Math.round((0.5 + (k & 1 ? 0.5 : -0.5) * (k + 1) / n) * (S.length - 1))], t = 0.04 + k * 0.062 + rnd() * 0.03; fx.later(t, () => burst(s, q, 0.55 + 0.5 * rnd(), (k & 1) === 0, t)); }
      fx.spawnDebrisBurst(x, y, z, fx.fire ? 26 : 10, 1.7, 1, true);
      // the reactor: what is left of the middle glows for a moment, then goes
      fx.emit(0.95, 34, (t) => { const d = t * 0.95, r = 5 * (1 - t); fx.add(x + v.x * d + spread(r), y + v.y * d + spread(r), z + v.z * d + spread(r), { v: [v.x, v.y, v.z], s0: 5 + 3 * t, s1: 11, life: 0.35, c: W.smoke, a: 0.95, heat: 1.2, cool: 0.7 }); fx.glow(x + v.x * d, y + v.y * d, z + v.z * d, 60, W.light[0], W.light[1], W.light[2], 2 + 8 * t * t); });
      fx.later(1.0, () => {
        const X = x + v.x, Y = y + v.y, Z = z + v.z, d = fx.far(X, Y, Z) / C; fx.spawnExplosion(X, Y, Z, 3.2 * big, true, { iron: true }); fx.spawnShockwave(X, Y, Z, 1.6 * big); streamers(X, Y, Z, v, [3, 8, 13][fx.fire]); app.chase.shake(Math.max(0.15, 0.9 - d / 60)); sound('exp.l', X, Y, Z, { near: 9, maxSame: 2, rate: 0.82 }); if (app.audio) app.audio.playExplosion(d * 2, 1.8);
      });
      if (mother) for (const [t, o, k] of [[1.62, -0.36, 2.3], [2.35, 0.34, 2.7]]) fx.later(t, () => {      // her two other holds, one after the other
        a.set(0, 0, o * L * 2 * C).transformDirection(s.m).multiplyScalar(Math.abs(o) * 1.4 * L * C); const q = t * (W.air && !fx.space ? 0.7 : 1), X = x + v.x * q + a.x, Y = Math.max(y + v.y * q + a.y - (fx.space ? 0 : 9 * t * t), fx.ground(x, z) + 6), Z = z + v.z * q + a.z, d = fx.far(X, Y, Z) / C;
        fx.spawnExplosion(X, Y, Z, k, true, { iron: true }); streamers(X, Y, Z, v, [2, 5, 8][fx.fire]); app.chase.shake(Math.max(0.1, 0.7 - d / 60)); sound('exp.l', X, Y, Z, { near: 9, maxSame: 2, rate: 0.9 + 0.1 * rnd() });
      });
    }
    // burning pieces that leave a blast in wide arcs, each with its streamer
    function streamers(x, y, z, v, n) { const fx = app.fx; for (let i = 0; i < n; i++) { const w = (i + rnd()) / n * 6.283, u = 34 + rnd() * 48, d = fx.crumb(x, y, z, v.x * 0.6 + Math.cos(w) * u, v.y * 0.6 + (fx.space ? spread(60) : 14 + rnd() * 50), v.z * 0.6 + Math.sin(w) * u, 0.9 + rnd() * 1.2, 1); d.iron = true; d.trail = 1; d.life = 3.4 + rnd(); } }

    // a piece of a ship on its way: size (half, scene units) of the groups that fly
    function size(e) { let r = SIZE.get(e); if (r === undefined) { r = 0.4; for (const q of e.rec && e.rec.boxes || []) if (q[2] === e.centre) r = Math.max(r, Math.max(Math.abs(q[7] - q[4]), Math.abs(q[8] - q[5]), Math.abs(q[9] - q[6])) / P24 * C / 2); SIZE.set(e, r); } return r; }
    function drag(key, x, y, z, r, W, k = 1) {
      app.fx.trail(key, x, y, z, W.air ? { w0: 0.24 + r * 0.20, w1: 1.1 + r * 0.72, life: 1.9 + Math.min(3, r * 0.22), c: W.smoke, a: 0.92 * k, hot: 1.05, cool: 0.20 + Math.min(0.4, r * 0.035), step: 0.9 + r * 0.22 } : { w0: 0.15 + r * 0.14, w1: 0.3 + r * 0.25, life: 0.8, c: W.smoke, a: 0.55 * k, hot: 1.0, cool: 0.6, step: 0.9 + r * 0.22 });
    }
    // it bursts now and then while it flies
    function pops(key, x, y, z, r, dt, inner) { let q = PIECE.get(key); if (!q) PIECE.set(key, q = { t: 0.25 + rnd() * 0.7 }); if ((q.t -= dt) > 0) return; q.t = 0.5 + rnd() * 1.3; const X = x + spread(r * 0.7), Y = y + spread(r * 0.7), Z = z + spread(r * 0.7); app.fx.spawnExplosion(X, Y, Z, Math.min(0.44, 0.14 + r * 0.025), r > 3); if (inner) sound('big.inner', X, Y, Z, { near: 3, minGap: 0.12, maxSame: 3 }); }
    function piece(e, dt, alpha, W) {
      const g = e.stype >> 4, f = e.born ? 0 : alpha; if (g === 2 && app.bigships.stations && app.bigships.stations.takes(e)) return; const p = sceneOf((e.pgx + ((e.gx - e.pgx) | 0) * f) >>> 0, (e.pgy + ((e.gy - e.pgy) | 0) * f) >>> 0, e.pgz + (e.gz - e.pgz) * f, Q); if (app.fx.far(p.x, p.y, p.z) > 1000) return;
      const r = g === 1 ? 0.55 : g === 2 ? size(e) : 0.9; drag(e, p.x, p.y, p.z, g === 1 && e.centre !== 0 ? r * 0.6 : r, W); if (g === 2) pops(e, p.x, p.y, p.z, r, dt, true);
    }
    // a falling star (Update_Frame.c 694-717): on Ice and Warrior they come down round a pilot who flies above 64 cells, on Plastic round everybody.
    // A white head, a tail that glows and cools; most of them are gone before they reach the ground
    function comet(q) {
      const fx = app.fx, b = q.key, far = fx.far(q.x, q.y, q.z); if (far > 1500) return; const k = 8 / 16777216, dx = b.xv * k, dy = -b.zv * k, dz = -b.yv * k, n = Math.hypot(dx, dy, dz) || 1, l = Math.min(7, 1.5 + n * 1.2) / n, w = 0.20 + Math.min(0.5, far / 1800), fade = Math.min(1, Math.max(0, b.counter / 40));
      fx.spawnBeam(q.x, q.y, q.z, q.x + dx * l, q.y + dy * l, q.z + dz * l, w, 5.2 * fade, 4.4 * fade, 3.4 * fade, 0.03);
      fx.trail(b, q.x, q.y, q.z, { w0: 0.35 + w, w1: 0.9 + w, life: 1.7, c: [0.30, 0.26, 0.24], a: 0.55 * fade, hot: 1.5, cool: 0.30, step: 2.4, must: 1 }); fx.glow(q.x, q.y, q.z, 26, 1.0, 0.74, 0.46, 1.6 * fade);
    }
    // the pieces of houses, and the player's: fire where they are torn, crumbs and dust that fall out of them
    function tops(dt, W) {
      const fx = app.fx;
      for (const F of app.debris.flying) {
        if (fx.far(F.x, F.y, F.z) > 900) continue; const L = F.at, i = ((rnd() * L.length / 4) | 0) * 4, x = L[i], y = L[i + 1], z = L[i + 2], r = L[i + 3] / 2, big = !F.ship || F.r > 1.6; drag(F.key, F.x, F.y - F.r * 0.3, F.z, big ? F.r * 0.55 : 0.5, W, 0.8); if (big) pops(F.key, F.x, F.y, F.z, F.r, dt, F.ship);      // (the mothership's pieces and a station's are big ones)
        if (rnd() < dt * 20) fx.add(x + spread(r * 0.8), y - r * 0.4, z + spread(r * 0.8), { v: [spread(1.5), 2.5, spread(1.5)], s0: r * 0.45 + 0.4, s1: r * 1.2 + 1, life: 0.8 + rnd() * 0.5, c: W.smoke, a: 0.85, grav: -3 * W.air, drag: 1, heat: 1.05, cool: 0.55 });
        if (!F.ship && rnd() < dt * 16) fx.add(x + spread(r), y - r * 0.8, z + spread(r), { v: [spread(3), -5 - rnd() * 6, spread(3)], s0: r * 0.35 + 0.3, s1: r * 1.3 + 1, life: 1.1 + rnd() * 0.8, c: GREY, a: 0.42, grav: 7, drag: 0.8, f0: 0.3 }); if (!F.ship && rnd() < dt * 9) fx.crumb(x + spread(r), y - r * 0.8, z + spread(r), spread(4), fx.space ? spread(2) : -2, spread(4), 0.15 + rnd() * 0.5, rnd() < 0.3 ? 0.9 : 0);
      }
      for (const q of app.debris.hot) if (q.comet) { comet(q); } else if (fx.far(q.x, q.y, q.z) < 500) fx.trail(q.key, q.x, q.y, q.z, { w0: 0.12 + q.s * 0.10, w1: 0.6 + q.s * 0.9, life: W.air ? 1.3 : 0.4, c: W.smoke, a: 0.75, hot: 0.95, cool: 0.24, step: 1.4 });
    }
    // the pilot's own ship is in pieces (sf_ship_wreck.js: eight parts that fall and burn). Its heart, the middle part, burns like a torch and goes last: when it
    // meets the ground, or 1.8 seconds after the hit; there the camera comes to rest
    let heart = null;
    function own(dt, W) {
      const P = app.proxy, fx = app.fx; if (!P.suspended || app.watching) { heart = null; return; } if (heart && heart.done) return;
      const w = SF.shipView && SF.shipView.wreck, q = w && w.on ? w.pieces.find((e) => e.n === 1 && e.on) : null, k = C * TPS / P24, p = q ? q.mesh.position : app.shipMesh.position, v = q ? [q.v.x, q.v.y, q.v.z] : [-(P.xv | 0) * k, (P.zv | 0) * k, (P.yv | 0) * k]; if (!heart) heart = { done: false }; HOLD.heart = q;
      const g = Math.max(fx.ground(p.x, p.z), fx.sea), h = p.y - g, n = app.ship.deadPlayerCounter, L = W.light;
      fx.glow(p.x, p.y, p.z, 26, L[0], L[1], L[2], 1.6 + 0.5 * rnd()); fx.trail(heart, p.x, p.y, p.z, { w0: 0.5, w1: 2.2, life: W.air ? 2.2 : 0.6, c: W.smoke, a: 0.9, hot: 1.05, cool: 0.3, step: 1.2 });
      for (let i = dt * 26 + rnd(); i >= 1; i--) fx.add(p.x + spread(0.7), p.y + spread(0.4), p.z + spread(0.7), { v: [v[0] * 0.55 + spread(2), v[1] * 0.55 + 3 + rnd() * 3, v[2] * 0.55 + spread(2)], s0: 0.9, s1: 3.0 + rnd() * 2.4, life: 0.9 + rnd(), c: W.smoke, a: 0.80, drag: W.air ? 1.2 : 0.3, grav: -2 * W.air, heat: 1.15, cool: 0.34 + rnd() * 0.2 });
      if (n < 44 && (n < 4 || h > 1.1)) return;
      heart.done = true; if (q) q.on = q.mesh.visible = false; const low = h < 3, sea = low && g <= fx.sea, e = low ? 0 : 0.25; fx.spawnExplosion(p.x, p.y + 0.4, p.z, low ? 0.85 : 0.74, true, { iron: true, dir: low ? [v[0] * 0.22, 3, v[2] * 0.22] : v.map((u) => u * 0.72) });
      if (low && !sea) fx.setFire(heart, { x: p.x, y: g + 0.5, z: p.z, size: 2.4, fire: 1, smoke: 1, ttl: 12 }); app.chase.shake(0.6); if (app.audio) app.audio.playExplosion(6, 1.1);
      if (HOLD.p) { HOLD.on = true; HOLD.t = -1; HOLD.at.set(p.x + v[0] * e, p.y + v[1] * e, p.z + v[2] * e); }
    }
    // a hurt fighter drags black smoke as long as the simulation lets it smoke
    function smoking(e) { const s = HURT.get(e); if (s) s.t = app.time; else HURT.set(e, { t: app.time, key: {} }); }
    function smokers(alpha, W) {
      for (const [e, s] of HURT) { if (!e.alive || app.time - s.t > 0.45) { HURT.delete(e); continue; } const f = e.born ? 0 : alpha, p = sceneOf((e.px + ((e.x - e.px) | 0) * f) >>> 0, (e.py + ((e.y - e.py) | 0) * f) >>> 0, e.pz + (e.z - e.pz) * f, Q); if (app.fx.far(p.x, p.y, p.z) < 900) app.fx.trail(s.key, p.x, p.y, p.z, { w0: 0.26, w1: W.air ? 1.9 : 0.8, life: W.air ? 2.6 : 0.8, c: W.smoke.map((v) => v * 0.55), a: 0.85, hot: 0.9, cool: 0.12, step: 1.6 }); }
    }

    // a house comes down: old = its entry in the object layer before the rubble took its place, rec = its record
    function collapse(old, rec) {
      const fx = app.fx, W = fx.world(), h = (old.top - old.z) * C, y = old.z * C; if (h < 4 || !old.model || /TREE|CLOUD|RUBBLE/.test(old.model)) return; let r = 1.5; for (const q of rec && rec.boxes || []) r = Math.max(r, Math.abs(q[4]) / P24 * C, Math.abs(q[7]) / P24 * C, Math.abs(q[5]) / P24 * C, Math.abs(q[8]) / P24 * C); r = Math.min(r, 9);
      const x = old.sx, z = old.sz, D = fx.far(x, y, z); if (D > 900) return; const far = (D > 380 ? 0.5 : 1) * (fx.fire ? 1 : 0.5), g = fx.group(), g2 = fx.group(), c = GREY.map((v, i) => v * 0.65 + W.dust[i] * 0.35), tall = Math.min(1, h / 40);
      // the walls turn to dust where they stood and rain down
      for (let i = 0, n = Math.round((5 + h * 0.45) * far); i < n; i++) { const t = (i + rnd()) / n; fx.add(x + spread(r * 0.8), y + t * h, z + spread(r * 0.8), { v: [spread(3), -(3 + 14 * t * (0.6 + 0.4 * rnd())), spread(3)], s0: r * 1.1, s1: r * (2.2 + rnd()), life: 1.3 + rnd() * 1.4 + t, c, a: 0.80, grav: W.air ? 3 : 30, drag: W.air ? 0.7 : 0, fin: 0.04, f0: 0.1, grp: g }); }
      // and the dust rolls away over the ground (ULTRA: as a body of gas)
      const roll = fx.rollDust(x, y, z, (r * 5 + h * 0.8 + 12) * 1.1, 1.1 + 0.5 * tall, c, 3 + 1.5 * tall, 0.42, 0.9); if (roll) fx.later(0.40 + 0.4 * tall, () => fx.rollDust(x, y, z, (r * 5 + h * 0.8 + 12) * 1.45, 1.7 + 0.6 * tall, c, 3.5 + 2 * tall, 0.26, 0.8));
      if (W.air && !roll) for (const [t, m, v] of [[0.06, 10, 1], [0.45 + 0.5 * tall, 12, 1.25]]) fx.later(t, () => { for (let i = 0, n = Math.round(m * far * (0.6 + 0.6 * tall)); i < n; i++) { const w = (i + rnd()) / n * 6.283, k = (13 + rnd() * 15) * v * (0.55 + 0.65 * tall); fx.add(x + Math.cos(w) * r, y + 1, z + Math.sin(w) * r, { v: [Math.cos(w) * k, 1.5 + rnd() * 3, Math.sin(w) * k], s0: r * 0.9 + 1, s1: r * 1.7 + 5 + rnd() * 5, life: 2.4 + rnd() * 2.4 + tall * 1.5, c, a: 0.62, drag: 1.15, hug: 1, fin: 0.1, f0: 0.2, grp: g2 }); } });
      for (let i = 0, n = Math.round((3 + h * 0.3) * far); i < n; i++) fx.crumb(x + spread(r), y + rnd() * h, z + spread(r), spread(13), 2 + rnd() * 10, spread(13), 0.25 + rnd() * rnd() * 1.4, 0);
    }

    // once a frame, after sf_debris_view.js has placed the pieces
    function draw(dt, alpha) {
      const fx = app.fx; fx.power = power; if (!(dt > 0) || app.attract) return; const W = fx.world();
      for (const e of app.ships.items) { if (!e.alive) continue; if (e.kind === 'big' && e.rec) ship(e, dt, alpha, W); else if (e.kind === 'shipSection' && (e.stype >> 4) > 0 && e.stype !== SF.MOTHER_SHIP) piece(e, dt, alpha, W); }
      for (const e of BIG.keys()) if (!e.alive) BIG.delete(e);
      tops(dt, W); smokers(alpha, W); own(dt, W);
    }
    function clear() { BIG.clear(); HURT.clear(); heart = null; }
    return { hit, dead, smoking, collapse, draw, power, clear };
  };
})(window);
