// sf_station_life.js — SF.StationLife: what goes on round a station that lives. The simulation turns every station by 70 degrees a second (one turn in five seconds), so
// nothing that flies may hang in its frame: ferries (a friend's) and tenders (the enemy's) fly in a frame that stands still and dock where a turning thing can be docked at,
// on its axis, from below: they come in close under it, take up its turn and hold on. A lane of lamps leads to a friend's berth. Their way is turned round the axis until no
// rock of the simulation stands in it; where there is none, nobody flies. A fighter that comes out of the harbour (the simulation sends it) brings light and vapour in the mouth. A dying station throws lifeboats from its ring. invented: all of it. Nothing here can be hit or hits anybody. Reads the
// game, writes nothing of it (CONTRACTS C23); Math.random only. The models are parts of sf_models_space.js that no plan names: ferry, tender, buoy, pod.
//
// Used by sf_station_view.js: new SF.StationLife(view)   .draw(e, s, p, m, hurt, side, seed, dist, dt) once a frame for every station   .fly(dt) once a frame: the boats
(function (root) {
  'use strict';
  const SF = root.SF, TAU = Math.PI * 2, C = SF.CELL, SC = SF.MODEL_SCALE || 0.5, rnd = Math.random, spread = (k) => (Math.random() - 0.5) * 2 * k, NEAR = 480;
  const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  // the way round a station that stands still (model units, y up, the axis x = z = 0): from the berth below the lowest point once round, wide enough for everything that
  // turns, and in from the side again. REST seconds at the berth; in the first and the last MATCH seconds a craft gives back or takes up the turn of the station
  const REST = 11, MATCH = 4.0, SPEED = 26, WAY = [[0, -77.4, 0], [0, -82, 0], [0, -88, 0], [14, -94, -16], [70, -98, -66], [152, -72, -92], [188, -5, 40], [90, 45, 170], [-70, 60, 180], [-185, 20, 60], [-160, -66, -76], [-78, -97, -66], [-16, -94, -16], [0, -88, 0], [0, -82, 0], [0, -77.4, 0]];
  // a way made of its corners: a table of points at equal steps, its length
  function lay(P) {
    const n = P.length, N = 160, raw = [], at = (i) => P[Math.max(0, Math.min(n - 1, i))]; for (let i = 0; i + 1 < n; i++) for (let j = 0; j < 24; j++) { const t = j / 24, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2); raw.push([0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t))); } raw.push(P[n - 1].slice());
    const L = [0]; for (let i = 1; i < raw.length; i++) L.push(L[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1], raw[i][2] - raw[i - 1][2])); const all = L[L.length - 1], out = []; let k = 0;
    for (let i = 0; i <= N; i++) { const s = all * i / N; while (k + 1 < L.length - 1 && L[k + 1] < s) k++; const f = (s - L[k]) / ((L[k + 1] - L[k]) || 1); out.push([0, 1, 2].map((q) => raw[k][q] + (raw[k + 1][q] - raw[k][q]) * f)); } return { P: out, len: all };
  }
  const W = lay(WAY), SOFT = 9, GO = W.len / SPEED + SOFT, ALL = GO + REST;
  // where a craft is at a time: place p, direction d, fast 0..1 (its engines), held 0..1 (how far it turns with the station)
  function where(t, out) {
    t = ((t % ALL) + ALL) % ALL; const x = Math.min(1, t / GO), e = SOFT / GO / 2, u = x < e ? x * x / (2 * e) / (1 - e) : x > 1 - e ? 1 - (1 - x) * (1 - x) / (2 * e) / (1 - e) : (x - e / 2) / (1 - e), N = W.P.length - 1, q = Math.min(N - 1e-6, u * N), a = Math.floor(q), f = q - a, p = W.P[a], r = W.P[a + 1];      // starts and stops softly
    for (let k = 0; k < 3; k++) { out.p[k] = p[k] + (r[k] - p[k]) * f; out.d[k] = W.P[Math.min(N, a + 2)][k] - W.P[Math.max(0, a - 1)][k]; } out.fast = x >= 1 ? 0 : Math.min(1, x / e, (1 - x) / e); out.held = t > GO ? 1 : Math.max(1 - ss(0, MATCH, t), ss(GO - MATCH, GO, t)); return out;
  }
  // the lamps: pairs beside the last piece of the way, so many units before the berth
  const LANE = [30, 52, 74, 96].map((d) => { const i = Math.max(1, Math.round(160 * (1 - d / W.len))), p = W.P[i], q = W.P[i - 1], x = p[0] - q[0], z = p[2] - q[2], l = Math.hypot(x, z) || 1; return [-1, 1].map((k) => [p[0] + z / l * 11 * k, p[1] - 3, p[2] - x / l * 11 * k]); });
  SF.STATION_WAY = { where, all: ALL, speed: SPEED, points: W.P, lane: LANE };
  // how far the way is turned round the axis of the station at X Y Z, so that no rock and no gun stands in it; null: there is no free way
  function turned(X, Y, Z, seed) {
    const w = SF.app && SF.app.world, R = []; if (!w || !w.p || !w.objectBaseHeight) return seed * TAU; const bx = Math.round(-X / C / 2), by = Math.round(Z / C / 2), g = SF.OMAP;
    for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) { const ox = ((bx + i) % g + g) % g, oy = ((by + j) % g + g) % g, id = w.p(ox, oy); if (!id || id > 24) continue; const x = SF.wrapUnits(SF.sx(ox * 2) - X) / SC, y = (SF.sy(w.objectBaseHeight(ox, oy) / SF.STEPS_PER_CELL) - Y) / SC, z = SF.wrapUnits(SF.sz(oy * 2) - Z) / SC; if (Math.abs(y) < 170) R.push([x, y, z]); }
    if (!R.length) return seed * TAU; for (let k = 0; k < 24; k++) { const a = (seed + k / 24) * TAU, c = Math.cos(a), s = Math.sin(a); let free = true; for (let i = 0; i < W.P.length && free; i += 2) { const p = W.P[i], x = p[0] * c + p[2] * s, z = p[2] * c - p[0] * s; for (const r of R) if (Math.abs(p[1] - r[1]) < 26 && Math.hypot(x - r[0], z - r[2]) < 34) { free = false; break; } } if (free) return a; } return null;
  }
  class StationLife {
    constructor(view) { this.view = view; this._m = new THREE.Matrix4(); this._v = new THREE.Vector3(); this._o = { p: [0, 0, 0], d: [0, 0, 1], fast: 0, held: 0 }; this.boats = []; this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._z = new THREE.Vector3(); }
    // what a design has of it: ready before the first picture
    prepare(p) { const V = this.view, F = p.S.fleet || {}; for (const part in F) { if (!p.S.parts[part]) continue; p.uses[part] = F[part]; for (let l = p.base; l < 4; l++) V._item(p, part, false, l); } }
    // a craft at x y z (scene units) with its nose (-z) along yaw and pitch
    _pose(x, y, z, yaw, pitch) { const c = Math.cos(pitch), s = Math.sin(pitch), a = Math.sin(yaw), b = Math.cos(yaw); this._z.set(-a * c, -s, -b * c); this._x.set(-b, 0, a); this._y.crossVectors(this._z, this._x); return this._m.makeBasis(this._x, this._y, this._z).setPosition(x, y, z); }
    _put(p, part, M, seed, life) { const V = this.view, v = this._v.setFromMatrixPosition(M), d = Math.hypot(v.x - V.cam.x, v.y - V.cam.y, v.z - V.cam.z), l = V.lod(p, d, p.mid[part].r); V._put(V._item(p, part, false, l), M, life || 0, seed); if (d < 160) V._put(V._item(p, part, false, Math.min(3, l + 1)), M, 0, seed, true); return d; }
    draw(e, s, p, m, hurt, side, seed, dist, dt) {
      const F = p.S.fleet, fx = this.view.fx, E = m.elements, X = E[12], Y = E[13], Z = E[14], foe = !side; if (dist > NEAR || !F) return; const L = s.life || (s.life = { salvo: 0, more: 0, start: -9, seen: null, yaw: [], away: [], phi: turned(X, Y, Z, seed) });
      if (fx) { const live = this._launch(e, L); if (live < 0.9 && dt > 0) this._out(m, foe, live, dt); }
      const none = L.phi === null, phi = none ? 0 : L.phi, ca = Math.cos(phi), sa = Math.sin(phi), put = (q, k) => [X + (q[0] * ca + q[2] * sa) * SC, Y + q[1] * SC, Z + (q[2] * ca - q[0] * sa) * SC][k];      // the frame that stands still
      // ---- ferries, tenders; when the station is half gone they leave it for good
      const craft = foe ? 'tender' : 'ferry', n = none ? 0 : F[craft] || 0; for (let i = 0; i < n; i++) {
        let o = L.away[i], yaw = L.yaw[i], fast, pitch, x, y, z; if (!o) { o = where(this.view.time + seed * 97 + ALL * i / n, this._o); const h = Math.hypot(o.d[0], o.d[2]), want = Math.atan2(o.d[0], o.d[2]) + phi; if (yaw === undefined) yaw = h > 0.5 ? want : phi; x = put(o.p, 0); y = put(o.p, 1); z = put(o.p, 2);
          if (dt > 0) { yaw += (s.spin || 0) * o.held * dt; if (h > 0.5 && o.held < 1) yaw += turn(want - yaw) * Math.min(1, dt * 1.6) * (1 - o.held); } pitch = Math.max(-0.5, Math.min(0.5, Math.atan2(o.d[1], Math.max(h, 1.5)))) * (1 - o.held); fast = o.fast;
          if (hurt > 0.5 && fx) { const r = Math.hypot(x - X, z - Z); L.away[i] = { x, y, z, v: [r > 4 ? (x - X) / r : Math.sin(yaw), -0.25, r > 4 ? (z - Z) / r : Math.cos(yaw)], k: 3, t: 0 }; }
        } else { if (dt > 0) { o.t += dt; o.k = Math.min(40, o.k + dt * 9); o.x += o.v[0] * o.k * dt; o.y += o.v[1] * o.k * dt; o.z += o.v[2] * o.k * dt; yaw += turn(Math.atan2(o.v[0], o.v[2]) - yaw) * Math.min(1, dt * 1.5); } if (o.t > 26) continue; x = o.x; y = o.y; z = o.z; pitch = -0.2; fast = 1; }
        L.yaw[i] = yaw; const M = this._pose(x, y, z, yaw, pitch), d = this._put(p, craft, M, (seed + i * 0.31) % 1); if (!fx || fast < 0.05) continue;
        for (const k of foe ? [0] : [-2.65, 2.65]) { const v = this._v.set(k * SC, 1.5 * SC, (foe ? 3.6 : 5.0) * SC).applyMatrix4(M), j = (0.85 + 0.15 * rnd()) * fast; fx.add(v.x, v.y, v.z, { s0: Math.max(1.5, d * 0.010) * j, life: 1e-4, c: foe ? [2.2 * j, 0.6 * j, 0.2 * j] : [1.0 * j, 1.7 * j, 2.2 * j], type: SF.FX.TYPE.GLOW, seed: 0 }); }
      }
      // ---- the lane: pairs of lamps beside the last piece of the way, their light runs to the berth
      if (F.buoy && !none) for (let i = 0; i < LANE.length; i++) for (const q of LANE[i]) {
        const x = put(q, 0), y = put(q, 1), z = put(q, 2), d = this._put(p, 'buoy', this._pose(x, y, z, phi, 0), seed); if (!fx || hurt > 0.9) continue; const run = (this.view.time * 0.8 + i / LANE.length) % 1, g = 0.18 + Math.exp(-run * 5) * (hurt > 0.5 ? 0.3 : 1);
        fx.add(x, y + 1.5 * SC, z, { s0: Math.max(1.6 + 2.2 * g, d * 0.012), life: 1e-4, c: [0.5 * g, 2.4 * g, 1.1 * g], type: SF.FX.TYPE.GLOW, seed: 0 });
      }
      // ---- lifeboats: a salvo of them at every step of its ruin
      if (F.pod && fx && dt > 0 && dist < 400) { const want = hurt < 0.55 ? 0 : hurt < 0.66 ? 1 : hurt < 0.77 ? 2 : hurt < 0.88 ? 3 : 4; if (L.salvo < want) { if (L.salvo + 1 < want && !L.more) L.salvo = want - 1; L.salvo++; L.more += 5; } if (L.more > 0 && (L.wait = (L.wait || 0) - dt) < 0) { L.wait = 0.22 + rnd() * 0.3; L.more--; this._boat(p, X, Y, Z, s.spin || 0); } }
    }
    // seconds since the last fighter left this station (the simulation sends it out: launchFromShip)
    _launch(e, L) { const app = SF.app, now = this.view.time; if (app && app.ships) for (const q of app.ships.items) if (q.alive && q.owner === e && q !== L.seen && q.kind !== 'big') { L.seen = q; L.start = now; } return now - L.start; }
    // a fighter comes out: light and vapour in the mouth
    _out(m, foe, t, dt) {
      const fx = this.view.fx, v = this._v.set(0, -41 * SC, 26 * SC).applyMatrix4(m), x = v.x, y = v.y, z = v.z, n = this._x.set(0, 0, 1).transformDirection(m), k = 1 - t / 0.9, c = foe ? [1, 0.25, 0.08] : [0.5, 0.8, 1]; fx.glow(x + n.x * 5, y + n.y * 5, z + n.z * 5, 44, c[0], c[1], c[2], 2.4 * k);
      for (let i = dt * 26 * k + rnd(); i >= 1; i--) { const u = 16 + rnd() * 26, a = spread(7), b = spread(4); fx.add(x + n.z * a, y + b, z - n.x * a, { v: [n.x * u + spread(3), n.y * u + spread(3), n.z * u + spread(3)], s0: 1.6, s1: 6 + rnd() * 4, life: 0.35 + rnd() * 0.3, c: [0.10, 0.09, 0.09], a: 0.16, drag: 1.2, fin: 0.1, f0: 0.3 }); }
    }
    // a lifeboat leaves the ring, with the swing the ring gives it
    _boat(p, X, Y, Z, spin) {
      const a = rnd() * TAU, x = Math.sin(a), z = Math.cos(a), r = 69 * SC, u = 9 + rnd() * 7, B = { p, x: X + x * r, y: Y + 24 * SC, z: Z + z * r, vx: x * u + z * spin * r * 0.45, vy: spread(4) - 1.5, vz: z * u - x * spin * r * 0.45, t: 0, seed: rnd() }; this.boats.push(B);
      const fx = this.view.fx; fx.spawnFlashLight(B.x, B.y, B.z, 24, 1, 0.8, 0.5, 3, 0.2); for (let i = 0; i < 4; i++) fx.add(B.x, B.y, B.z, { v: [B.vx * 0.4 + spread(3), spread(3), B.vz * 0.4 + spread(3)], s0: 1.2, s1: 5, life: 0.6, c: [0.2, 0.2, 0.2], a: 0.4, drag: 1.5, fin: 0.1, f0: 0.3 });
    }
    // the boats fly on when their station is gone
    fly(dt) {
      const fx = this.view.fx; for (let i = this.boats.length - 1; i >= 0; i--) {
        const b = this.boats[i]; if (dt > 0) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; } if (b.t > 30) { this.boats.splice(i, 1); continue; } const d = this._put(b.p, 'pod', this._pose(b.x, b.y, b.z, Math.atan2(b.vx, b.vz), 0), b.seed), on = (this.view.time * 1.1 + b.seed) % 1 < 0.10 ? 1 : 0.12, l = Math.hypot(b.vx, b.vz) || 1; if (!fx) continue;
        fx.add(b.x, b.y, b.z, { s0: Math.max(1.6, d * 0.014) * (0.5 + 0.8 * on), life: 1e-4, c: [2.6 * on, 2.3 * on, 1.9 * on], type: SF.FX.TYPE.GLOW, seed: 0 }); if (b.t < 2.5) fx.add(b.x - b.vx / l * 1.2, b.y, b.z - b.vz / l * 1.2, { s0: 2.4 * (1 - b.t / 2.5), life: 1e-4, c: [2.6, 1.3, 0.5], type: SF.FX.TYPE.GLOW, seed: 0 });
      }
    }
    clear() { this.boats.length = 0; }
  }
  SF.StationLife = StationLife;
})(window);
