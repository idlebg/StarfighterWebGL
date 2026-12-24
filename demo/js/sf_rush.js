// sf_rush.js — speed and ground: what low flight tears up (dust, sand, snow, leaves), spray, mist and the wake over water, streaks of air, vapour
// over the wings in hard turns; and fresh lava: what flies when the lasers dig, embers, crumbs that roll
// in, smoke, shimmer. Everything is thrown by the way flown, not by the frame, so it looks the same at any frame rate. In space none of it (no air
// that shimmers either): what flies past there are the motes of sf_space_rocks.js. sf_effects.js calls it once a frame. invented look: reads the simulation, writes nothing of it, Math.random only (CONTRACTS C23).
(function (root) {
  'use strict';
  const SF = root.SF, C = SF.CELL, P24 = 16777216, T = SF.FX.TYPE, rnd = Math.random, spread = (k) => (Math.random() - 0.5) * 2 * k, clamp = (v) => Math.min(1, Math.max(0, v));
  // small things that lie on the ground: their colours
  const LEAF = [[0.07, 0.11, 0.02], [0.13, 0.17, 0.035], [0.24, 0.20, 0.05], [0.30, 0.15, 0.04]], SNOW = [[0.86, 0.92, 1.0], [0.72, 0.82, 0.95]], SAND = [[0.50, 0.41, 0.25], [0.38, 0.30, 0.18]], GRIT = [[0.16, 0.14, 0.12], [0.24, 0.20, 0.16]], CHIPS = [[0.85, 0.10, 0.08], [0.10, 0.28, 0.85], [0.92, 0.66, 0.08], [0.12, 0.62, 0.22]];
  SF.Rush = function (app, sceneOf) {
    const wake = [], H = [], Q = { x: 0, y: 0, z: 0 }, last = { x: 0, y: 0, z: 0, on: false }, R = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0); let wakeT = 0, way = 0, line = 0, thr0 = 0, hotT = 0;
    const litter = (W, kind) => (W.chips ? CHIPS : W.steam ? SNOW : kind === SF.CELLKIND.GRASS && W === SF.FX.EARTH ? LEAF : kind === SF.CELLKIND.COAST ? SAND : GRIT);

    function air(dt) {
      const fx = app.fx, v = app._v, p = v.pos, f = v.fwd, sh = app.ship, P = SF.gfx.post, W = fx.world(), alive = app.mode === 'flight' && !app.proxy.suspended, cells = Math.abs(sh.speed) / 4096, vel = cells * 25 * C, size = app.shipMesh.userData.size || 1, rate = fx.fire ? 1 : 0.4;
      // blast waves, the heat behind the engine and over fresh lava bend the picture
      P.waves.length = 0; for (const w of fx.waves) { const t = w.t / w.life; P.waves.push({ x: p.x + fx.near(w.x - p.x), y: w.y, z: p.z + fx.near(w.z - p.z), r: w.size * (1 - (1 - t) * (1 - t)), k: w.k * (1 - t) * (1 - t) }); }
      const thr = Math.max(0, sh.thrust_control) / 1024, seen = alive && !app._inside; if (seen && thr > 0.05 && !fx.space) P.waves.push({ x: p.x - f.x * 3.3 * size, y: p.y - f.y * 3.3 * size, z: p.z - f.z * 3.3 * size, r: 0.75, k: -0.0006 * thr });
      if (alive) for (const h of H) if (h.near < 130 && P.waves.length < 6) P.waves.push({ x: p.x + fx.near(h.x - p.x), y: h.y + 3, z: p.z + fx.near(h.z - p.z), r: 5, k: -0.0009 * h.h });
      const jump = !last.on || Math.hypot(fx.near(p.x - last.x), p.y - last.y, fx.near(p.z - last.z)) > 60, dx = jump ? 0 : fx.near(p.x - last.x), dy = jump ? 0 : p.y - last.y, dz = jump ? 0 : fx.near(p.z - last.z), step = Math.hypot(dx, dy, dz); last.x = p.x; last.y = p.y; last.z = p.z; last.on = alive;
      const k = ((Math.round(p.z / C) & 255) << 8) | (Math.round(-p.x / C) & 255), kind = SF.gfx.fields.kinds ? SF.gfx.fields.kinds[k] : 1, sea = !fx.space && kind === SF.CELLKIND.SEA, floor = sea ? SF.WATER_Y : fx.ground(p.x, p.z), h = p.y - floor;
      drawWake(dt, p, f, fx, sea && alive ? Math.min(1, Math.max(0, 1.7 - h / 5.3) * Math.min(1, cells * 12)) : 0);
      if (!(dt > 0) || !alive) { thr0 = thr; return; }
      R.crossVectors(f, UP).normalize();

      // ---- low over the ground: two walls of dust, snow or spray stand up beside the ship and open like a V, what is loose flies up, a haze stays behind.
      // The camera hangs half a cell behind the ship and sees no ground below it: so the walls start under the nose, rise to the height of the wings and have
      // most of the ship's own speed, which the air takes from them slowly: the pilot has them beside him for a moment before they fall back
      const q = clamp(1 - (h - 0.8) / 11.5) * clamp(cells / 0.22), s2 = q * q;
      if (W.air && !fx.space && s2 > 0.02 && step > 0) {
        const gap = fx.fire ? 0.62 : 1.5, wide = fx.fire ? 1 : 1.4, high = Math.min(40, 10 + 3.0 * h);
        for (way += step; way > gap; way -= gap) {
          const u = way / step, X = p.x - dx * u, Z = p.z - dz * u, m = vel * (0.95 + 0.04 * rnd());
          for (const a of [-1, 1]) {
            const o = (0.70 + 0.85 * rnd()) * size, ah = 2.6 - 2.6 * rnd(), x = X + R.x * a * o + f.x * ah, z = Z + R.z * a * o + f.z * ah, w = 4 + rnd() * 11, up = high * (0.50 + 0.60 * rnd()) * (0.5 + 0.5 * q);
            const g = fx.ground(x, z), c0 = fx.soil(x, z);
            if (!c0 || g < SF.WATER_Y + 0.05) {                      // (asked for every place: at a shore one wing has water below it, the other sand)
              const F = SF.WATER_Y; fx.add(x, F + 0.1, z, { v: [R.x * a * w + f.x * m, up, R.z * a * w + f.z * m], s0: 0.25, s1: (0.8 + rnd() * 1.2) * wide, life: 0.60 + rnd() * 0.55, c: W.water, a: 0.52 * s2 + 0.04, type: T.SPRAY, grav: 58, drag: 0.42, fin: 0.02 });
              if (rnd() < 0.40) { const m2 = vel * (0.72 + 0.22 * rnd()); fx.add(x + R.x * a, F + 0.5, z + R.z * a, { v: [R.x * a * w * 0.8 + f.x * m2, up * 0.55, R.z * a * w * 0.8 + f.z * m2], s0: 1.6, s1: (3.6 + rnd() * 3.0) * wide, life: 0.8 + rnd() * 0.7, c: W.water, a: 0.17 * s2, drag: 0.9, grav: 26, f0: 0.78, fin: 0.08, type: T.SMOKE }); }      // the mist between the threads
              if (rnd() < 0.7 * q) fx.add(x, F + 0.2, z, { v: [R.x * a * (3 + rnd() * 15) + f.x * m, up * 1.25, R.z * a * (3 + rnd() * 15) + f.z * m], s0: 0.035 + rnd() * 0.05, s1: 0.03, life: 0.5 + rnd() * 0.5, c: [0.80, 0.87, 0.94], type: T.FLAKE, grav: 58, drag: 0.2 });
            } else {
              // dust: threads that are flung up, and billows that roll and stay. Paler than the ground it comes from (light goes round in it), or one does not see it on its own ground
              const hard = kind === SF.CELLKIND.PAD ? 0.45 : 1, snow = W.steam && c0[2] > 0.6, c = snow ? c0 : [c0[0] * 1.15 + 0.17, c0[1] * 1.15 + 0.14, c0[2] * 1.15 + 0.10];
              if (rnd() < 0.65) fx.add(x, g + 0.1, z, { v: [R.x * a * w + f.x * m, up * 0.85, R.z * a * w + f.z * m], s0: 0.3, s1: 1.4 * (0.6 + 0.9 * rnd()) * wide, life: 0.7 + rnd() * 0.8, c, a: (snow ? 0.72 : 0.55) * hard * (0.2 + 0.8 * s2), drag: 0.5, grav: snow ? 38 : 48, fin: 0.03, type: T.SPRAY });
              if (rnd() < 0.60) { const m2 = vel * (0.68 + 0.24 * rnd()), w2 = 4 + rnd() * 9; fx.add(x + R.x * a * 0.6, g + 0.5, z + R.z * a * 0.6, { v: [R.x * a * w2 + f.x * m2, up * 0.60, R.z * a * w2 + f.z * m2], s0: 1.2, s1: (3.6 + 3.4 * rnd()) * wide, life: 0.9 + rnd() * 0.9, c, a: (snow ? 0.36 : 0.34) * hard * (0.25 + 0.75 * s2), drag: 0.9, grav: 22, f0: 0.50, fin: 0.05, type: T.SMOKE }); }
              if (rnd() < 0.7 * s2 * hard) { const L = litter(W, kind), l = L === LEAF, v = 2 + rnd() * 13; fx.add(x, g + 0.2, z, { v: [R.x * a * v + f.x * m + spread(2), up * 1.1, R.z * a * v + f.z * m + spread(2)], s0: l ? 0.07 + rnd() * 0.08 : 0.03 + rnd() * 0.05, s1: l ? 0.07 : 0.03, life: (l ? 1.2 : 0.6) + rnd() * 0.7, c: L[(rnd() * L.length) | 0], type: T.FLAKE, grav: l ? 34 : 52, drag: l ? 0.5 : 0.25 }); }
            }
          }
          // the haze that stays where the ship was: whoever looks back, or flies behind, sees the way it came
          if (rnd() < (sea ? 0.10 : 0.16) * q) { const e = fx.soil(X, Z) || W.dust, c = sea ? W.water : W.steam ? e : [e[0] * 1.1 + 0.10, e[1] * 1.1 + 0.085, e[2] * 1.1 + 0.06], mist = sea || W.steam; fx.add(X + spread(1), Math.max(floor, fx.ground(X, Z)) + 0.8, Z + spread(1), { v: [f.x * vel * 0.2, 1.2 + rnd(), f.z * vel * 0.2], s0: 1.6, s1: 9 + rnd() * 8, life: 2.6 + rnd() * 2.4, c, a: (mist ? 0.26 : 0.20) * q, drag: 1.0, f0: 0.4, fin: 0.35, type: sea ? T.SPRAY : T.SMOKE }); }
        }
      }

      // ---- streaks: thin threads of air round the edge of the view, never in front of what one aims at
      const fast = fx.space ? 0 : clamp((cells - 0.18) / 0.34); line = Math.min(5, line + step * fast * (0.05 + 0.10 * fast) * rate);
      for (; line > 1; line -= 1) {
        const a = rnd() * 6.283, r = 9 + rnd() * 17, d = 34 + rnd() * 46, l = (2.5 + 7 * fast) * (0.6 + 0.8 * rnd()), ux = Math.cos(a) * r, uy = Math.sin(a) * r * 0.8, x = p.x + f.x * d + R.x * ux, y = p.y + f.y * d + uy, z = p.z + f.z * d + R.z * ux;
        if (y > floor + 0.5) fx.spawnBeam(x, y, z, x + f.x * l, y + f.y * l, z + f.z * l, 0.040 + 0.045 * rnd(), 0.80, 0.80, 0.88, 0.45 + 0.35 * rnd(), 0.14 + 0.26 * fast, 1);
      }
      // ---- the burner lights: the air shivers round the hull for a moment
      if (thr > 0.85 && thr0 <= 0.85 && cells > 0.14 && W.air && !fx.space && seen) fx.waves.push({ x: p.x, y: p.y, z: p.z, t: 0, life: 0.30, size: 9, k: 0.010 }); thr0 = thr;
    }

    // the others, when they fly low: a small share of the same dust, snow or spray behind each, so a chase over the ground is seen from far away
    const LOW = new WeakMap();
    function others(dt) {
      const fx = app.fx, W = fx.world(); if (!(dt > 0) || !W.air || fx.space || !app.ships) return; let n = 0;
      for (const e of app.ships.items) {
        if (!e.alive || (e.type >> 4) !== 1 || e.kind === 'shipSection' || n > [2, 6, 12][fx.fire]) continue; const vx = -(e.xv | 0) / P24 * C * 25, vz = (e.yv | 0) / P24 * C * 25, v = Math.hypot(vx, vz); if (v < 40) continue;
        const p = sceneOf(e.x, e.y, e.z, Q), d = fx.far(p.x, p.y, p.z); if (d > 420) continue; const k = ((Math.round(p.z / C) & 255) << 8) | (Math.round(-p.x / C) & 255), sea = SF.gfx.fields.kinds && SF.gfx.fields.kinds[k] === SF.CELLKIND.SEA, g = sea ? SF.WATER_Y : fx.ground(p.x, p.z), q = clamp(1 - (p.y - g - 1) / 10); if (q <= 0) continue; n++;
        const gap = d > 200 ? 9 : 3.2; let w = (LOW.get(e) || 0) + v * dt; for (; w > gap; w -= gap) {
          const u = w / v, x = p.x - vx * u, z = p.z - vz * u, c = sea ? W.water : fx.soil(x, z) || W.dust, wet = sea || W.steam, a = rnd() < 0.5 ? -1 : 1, o = 5 + rnd() * 9;
          fx.add(x, Math.max(g, fx.ground(x, z)) + 0.4, z, { v: [vx * 0.35 - vz / v * a * o, (4 + rnd() * 6) * q, vz * 0.35 + vx / v * a * o], s0: 1.0, s1: 4.5 + rnd() * 5, life: 1.0 + rnd() * 1.5, c, a: (wet ? 0.55 : 0.34) * q, drag: 1.7, grav: wet ? 7 : 2, f0: 0.3, fin: 0.06, type: wet ? T.SPRAY : T.SMOKE });
        }
        LOW.set(e, w);
      }
    }

    // the wake on the water: places the ship passed, for the water shader (uWake: x, z, age, strength)
    function drawWake(dt, P, f, fx, low) {
      const m = SF.gfx.water && SF.gfx.water.material.uniforms; if (!m) return; wakeT += dt; const p = { x: P.x - f.x * 3, z: P.z - f.z * 3 };      // it begins behind the ship: before the nose it was a white disc at the lower edge of the picture
      for (const w of wake) w.t += dt; while (wake.length && wake[0].t > 2.1) wake.shift();
      if (wakeT > 0.075) { wakeT = 0; if (low > 0.02 || (wake.length && wake[wake.length - 1].k > 0)) { wake.push({ x: p.x, z: p.z, t: 0, k: low > 0.02 ? low : 0 }); if (wake.length > 27) wake.shift(); } }
      if (m.uWake) { const W = m.uWake.value; let n = 0; const put = (x, z, t, k) => { W[n * 4] = x; W[n * 4 + 1] = z; W[n * 4 + 2] = t; W[n * 4 + 3] = k; n++; }; for (const w of wake) put(p.x + fx.near(w.x - p.x), p.z + fx.near(w.z - p.z), w.t, w.k); if (low > 0.02 && n < 28) put(p.x, p.z, 0, low); m.uWakeN.value = n; }
    }

    // vapour in turns: a thread from each wing tip, finer and brighter the harder the turn, and in a hard one two thinner threads from the back edge of each wing.
    // Threads only: a sheet that stands on the wings hides the ship from the camera behind it and from the one ahead. from antigravity/src/ship.js
    const EDGE = [[0.46, 0.55, 'a'], [0.74, 0.8, 'b']];
    function wings(s) {
      const v = app._v, sm = app.shipMesh, hp = SF.shipModels.HARDPOINTS, k = sm.userData.scale, fx = app.fx, W = fx.world(), wet = W.air && !fx.space;
      sm.localToWorld(v.wl.set(hp.LEFT_WINGTIP[0] * k, hp.LEFT_WINGTIP[1] * k, hp.LEFT_WINGTIP[2] * k)); sm.localToWorld(v.wr.set(hp.RIGHT_WINGTIP[0] * k, hp.RIGHT_WINGTIP[1] * k, hp.RIGHT_WINGTIP[2] * k));
      const roll = Math.abs(SF.rotToRad(SF.rotDelta(Math.round(s.r) & SF.ROT_LIMIT))), bank = clamp((Math.min(roll, Math.PI - roll) - 0.18) * 1.45), boost = app.ship.thrust_control > 870, k1 = Math.min(1, bank * 0.9 + (boost ? 0.35 : 0)), vel = Math.abs(app.ship.speed) / 4096, hard = clamp((bank - 0.55) / 0.4) * clamp((vel - 0.12) / 0.2);
      if (wet && v.hasPrev && k1 > 0.06) {
        const o = { w0: 0.030 + 0.012 * hard, w1: 0.20 + 0.22 * k1 - 0.10 * hard, life: 0.55 + 0.5 * k1, c: [0.85, 0.80, 0.95].map((c) => c * (1 + 0.35 * hard)), a: 0.85, kind: 1, step: 1.1, k: k1, jump: 22 };
        fx.trail('wingL', v.wl.x, v.wl.y, v.wl.z, o); fx.trail('wingR', v.wr.x, v.wr.y, v.wr.z, o);
        if (hard > 0.05) for (const [at, q, n] of EDGE) for (const e of [v.wl, v.wr]) {
          const p = app._v.tmp.set((e === v.wl ? hp.LEFT_WINGTIP : hp.RIGHT_WINGTIP)[0] * k * at, hp.LEFT_WINGTIP[1] * k * at, (hp.LEFT_WINGTIP[2] + 0.6) * k); sm.localToWorld(p);
          fx.trail('wing' + n + (e === v.wl ? 'L' : 'R'), p.x, p.y, p.z, { w0: 0.014, w1: 0.05, life: 0.20 + 0.12 * q, c: [0.85, 0.82, 0.95], a: 0.55, kind: 1, step: 0.8, k: hard * q, jump: 22 });
        }
      }
      v.pwl.copy(v.wl); v.pwr.copy(v.wr); v.hasPrev = true;
    }

    // ---- fresh lava. dig: a cell was cut `steps` deeper: molten drops, crumbs and dust fly, the cut lights what is near
    function dig(cx, cy, steps) {
      const fx = app.fx; if (rnd() > 0.7) return; const p = sceneOf(cx * P24, cy * P24, 0, Q), y = app.world.h(cx, cy) - SF.FLOOR, d = fx.far(p.x, y, p.z); if (d > 500) return; const x = p.x + spread(3), z = p.z + spread(3), W = fx.world(), n = d > 220 ? 0.5 : 1, m = Math.min(3, steps);
      fx.sparks(x, y + 0.5, z, Math.round((3 + 2 * m) * n), 15 + 4 * m, 0.17, W.ramp[1].map((v) => v * 1.9), 1.0, 1.5, { bounce: 1, grav: 34 });
      for (let i = 0; i < 1 + m * n; i++) if (rnd() < 0.55) fx.crumb(x, y + 0.8, z, spread(9), 9 + rnd() * 14, spread(9), 0.12 + rnd() * rnd() * 0.5, rnd() < 0.6 ? 1 : 0.2);
      if (rnd() < 0.5) fx.add(x, y + 0.6, z, { v: [spread(3), 5 + rnd() * 5, spread(3)], s0: 2.0, s1: 7 + rnd() * 5, life: 1.0 + rnd() * 0.8, c: fx.soil(x, z) || W.dust, a: 0.34, drag: 1.8, grav: 2, f0: 0.55, fin: 0.06 });
      fx.spawnFlashLight(x, y + 3, z, 24, W.light[0], W.light[1] * 0.8, W.light[2] * 0.6, 0.8, 0.30);
    }
    // a wall gives way after the hit: earth and stones run down, now and then a cloud of dust
    function slide(cx, cy, steps) {
      const fx = app.fx; if (rnd() > 0.05 + 0.02 * Math.min(8, steps)) return; const p = sceneOf(cx * P24, cy * P24, 0, Q), x = p.x + spread(3), z = p.z + spread(3), y = app.world.h(cx, cy) - SF.FLOOR, d = fx.far(p.x, y, p.z); if (d > 320) return; const W = fx.world();
      if (rnd() < 0.6) fx.crumb(x, y + 0.8, z, spread(6), 2 + rnd() * 5, spread(6), 0.10 + rnd() * rnd() * 0.45, 0);
      if (rnd() < 0.5) fx.add(x, y + 0.5, z, { v: [spread(2), 1 + rnd() * 2.5, spread(2)], s0: 1.6, s1: 6 + rnd() * 5, life: 1.1 + rnd() * 0.9, c: fx.soil(x, z) || W.dust, a: 0.24, drag: 1.6, grav: 1.5, f0: 0.55, fin: 0.10 });
    }
    // the hottest places near the camera, looked up four times a second
    function lava(dt) {
      const B = SF.burn, fx = app.fx, W = fx.world(), most = [6, 14, 40][fx.fire]; if (!B.active.size) { H.length = 0; return; }
      if ((hotT -= dt) <= 0) {
        hotT = 0.25; H.length = 0; const st = Math.max(1, Math.floor(B.active.size / 240)); let i = (rnd() * st) | 0;
        for (const c of B.active) { if (i++ % st) continue; const h = B.heat[c]; if (h < 0.10) continue; const x = -(c & 255) * C, z = (c >> 8) * C, y = app.world.h(c & 255, c >> 8) - SF.FLOOR, near = Math.hypot(fx.near(x - fx.cx), y - fx.cy, fx.near(z - fx.cz)); if (near < 460) H.push({ x, y, z, h, near, w: h * (rnd() * 0.5 + 0.75) / (30 + near) }); }
        H.sort((a, b) => b.w - a.w); if (H.length > most) H.length = most;
      }
      if (!(dt > 0)) return; let lit = 0;
      for (const p of H) {
        const { x, y, z, h } = p, far = p.near > 220 ? 0.4 : 1; if (h > 0.22 && lit++ < (fx.fire > 1 ? 40 : 6)) fx.glow(x, y + 3, z, 16 + 10 * h, W.light[0], W.light[1] * 0.75, W.light[2] * 0.5, 0.75 * h * (0.88 + 0.12 * Math.sin(app.time * 5 + x)));
        if (rnd() < dt * 2.6 * h * far) fx.add(x + spread(4), y + 0.4, z + spread(4), { v: [spread(1.6), 2.5 + rnd() * 5, spread(1.6)], s0: 0.10 + rnd() * 0.10, s1: 0.05, life: 1.6 + rnd() * 1.8, c: W.ramp[1].map((v) => v * 1.5), type: T.SPARK, grav: W.air ? -1.5 : 0, drag: 0.5 });      // embers
        if (W.air && rnd() < dt * (0.35 + 0.9 * h) * far) fx.add(x + spread(4), y + 0.6, z + spread(4), { v: [spread(0.6), 3 + 3 * h, spread(0.6)], s0: 2.2, s1: 9 + rnd() * 7, life: 2.8 + rnd() * 2, c: W.smoke, a: 0.12 + 0.22 * h, drag: 0.35, grav: -0.4, heat: 0.40 * h, cool: 0.22, f0: 0.35, fin: 0.5 });
        if (h > 0.35 && rnd() < dt * 0.55 * far) { const a = rnd() * 6.283, X = x + Math.cos(a) * 5, Z = z + Math.sin(a) * 5; fx.crumb(X, Math.max(fx.ground(X, Z), y) + 0.6, Z, -Math.cos(a) * 5, 1, -Math.sin(a) * 5, 0.14 + rnd() * 0.34, 0.95); }      // an edge gives way
        if (h > 0.12 && h < 0.5 && rnd() < dt * 0.5 * far) { const X = x + spread(3.5), Z = z + spread(3.5), Y = fx.ground(X, Z) + 0.25; fx.add(X, Y, Z, { s0: 1.1, s1: 0.3, life: 0.09, c: W.ramp[1], type: T.STAR }); fx.sparks(X, Y, Z, 2, 6, 0.09, W.spark, 0.5, 1.6, { bounce: 1, grav: 20 }); }      // the crust cracks
      }
    }
    function clear() { wake.length = H.length = 0; last.on = false; }
    return { air, others, wings, dig, slide, lava, clear };
  };
})(window);
