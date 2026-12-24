// sf_craft_kit.js — SF.craftKit: the pieces a fighter is made of: smooth skins over a few real joints, wings with flaps that move, nozzles and intakes one can look into, a
// pilot under glass. The surface tools are those of the player's ship (SF.shipModel.tools), materials and small things come from SF.kit. invented look, nothing of the original's.
//   const C = new SF.craftKit({ look, seed, age, side, parts: ['hull', ...] })       one builder per part (what flies off when it breaks); C.to('wingL') draws into that part
//   C.shell(f, A, Z, o)      a skin over f(angle, z) -> point. A angles in degrees (0 the spine, 90 the right side), Z stations; a number is there at every level of detail, a text
//                            only close by. o: paint(angle, z) -> [material, shade], edges [angles], joints [['z', z, a0, a1] | ['a', angle, z0, z1]], sky, inside, shut
//   C.body(K, o)             K: [z, half width, top, height of the widest line, bottom]; o.up, o.down: [ex, ey] how full the section is (1 1 = round, 0.6 = boxy, 1.6 = sharp).
//                            -> { at(angle, z), deck(x, z) -> height, w(z) }
//   C.wing(S, Q, o)          S(q) -> { a: front edge, b: back edge, t: half thickness, up }; o: paint(q, c) (c 0 front .. 1 back, minus: lower side), flaps [{ q: [q0, q1], h }], sharp, tip, root
//   C.pod(x, y, K, o)        round or square tubes along z, K: [z, half width, half height, power (2 round, 4 square)]; o.mouth: depth of the hole in front, o.back: closes the end
//   C.nozzle(x, y, z, r, o)  C.canopy(K, deck, o)   C.gun(x, y, z, l, r)   C.strip(f, up, u0, v0, u1, v1)   C.lamp(x, y, z, r)   C.lost(f, up, u0, v0, u1, v1, n)
//   C.hinge(name, S, q0, q1, kind)   kinds: roll, pitch, both, yaw, bloom, spin: what the part answers to. Of ground vehicles and satellites (at, axis, length): aim (looks at the pilot, round x = z = 0),
//                            barrel (the same after it was lifted round `at`), slide (a belt: runs along the axis, over and over, one length), wheel (rolls; its radius)
// LAMP BYTES of these meshes, read by sf_craft_skin.js only: HEAT + depth 0..15 as hot as the engine of this very ship is now, DUSK a strip that lights up in the dark, HINGE + n a part that
// moves (n: its place in C.hinges), HINGE + 14, + 15: a plate that is lost at a third, at two thirds of the damage.
// Units: 16 = one cell, nose to -Z, up +Y. No Math.random, no time: the same bytes every time.
(function (SF) {
  'use strict';
  const { face, skin, lid, patch, ringMark, normalOf, track, lines, step } = SF.shipModel.tools, HEAT = SF.shipModel.HEAT, DUSK = SF.shipModel.DUSK, HINGE = 176, RAD = Math.PI / 180, UP = [0, 1, 0], DOWN = [0, -1, 0];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], go = (p, d, l) => [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l];
  const pow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e), KINDS = { roll: 0, pitch: 1, both: 2, yaw: 3, bloom: 4, spin: 5, aim: 6, slide: 7, barrel: 8, wheel: 9 }, code = (n) => (n < 14 ? HINGE + n : HINGE + 2 + n);      // (190, 191 are the lost plates)
  const SEG = [20, 12, 8, 5], round = (n, a0) => Array.from({ length: n }, (_, i) => (a0 || 0) + i * 360 / n);
  const thin = (L, l) => { const v = L.filter((q) => typeof q === 'number' || l < 2).map(Number); return l === 0 ? lines(v, 2) : v; };      // the stations of this level
  const FOIL = track([[0, 0], [0.035, 0.44], [0.13, 0.82], [0.32, 1], [0.52, 0.93], [0.70, 0.70], [0.85, 0.42], [1, 0.06]]);
  const on = (S, q, c) => { const p = S(q), a = Math.abs(c); return go(lerp(p.a, p.b, a), p.up, p.t * FOIL(a)[0] * (c < 0 ? -0.9 : 1)); };      // a place on a wing, minus: its lower side
  const PETAL = [0.150, 0.135, 0.130], DUCT = [0.165, 0.135, 0.115], CORE = [0.120, 0.105, 0.100], hot = (c, d) => [c[0], c[1], c[2], 1, HEAT + d];

  class CraftKit {
    constructor(o) {
      this.side = o.side === 1 ? 1 : 0; this.kits = {}; this.hinges = []; this._h = {}; this.lamps = [];
      for (const p of o.parts) { this.kits[p] = SF.kit(new SF.MeshBuilder(), { look: o.look, seed: o.seed || 1, age: o.age === undefined ? 0.4 : o.age }); }
      this.look = o.look; this.torn = !!o.torn; this.to(o.parts[0]);
    }
    to(p) { this.part = p; this.k = this.kits[p]; this.mb = this.k.mb; return this; }
    get lod() { return this.k.lod; }
    get near() { return this.k.lod < 2; }
    glow(c, e) { this.mb.setMaterial(c[0], c[1], c[2], 1, e, 0.2, 0, 0); return this; }
    ember(c, d) { this.mb.setMaterial(c[0], c[1], c[2], 1, 1, 0.55, 0, 0); this.mb.lamp = d === undefined ? 0 : HEAT + d; return this; }

    shell(f, A, Z, o) {
      const l = this.lod, shut = o.shut !== false; let a = thin(shut ? A.concat(A[0] + 360) : A, l); if (l === 3) a = a.filter((v, i) => i === 0 || i === a.length - 1 || v % 90 === 0 || (o.edges || []).includes(v));
      const z = thin(Z, l), n = shut ? a.length - 1 : a.length, near = (L, v) => L.reduce((b, q, i) => (Math.abs(q - v) < Math.abs(L[b] - v) ? i : b), 0), R = z.map((q) => a.slice(0, n).map((w) => f(w, q)));
      const seams = l > 1 ? [] : (o.joints || []).map(([t, v, p, q]) => (t === 'z' ? ['z', near(z, v), p === undefined ? 0 : near(a, p), q === undefined ? a.length - 1 : near(a, q)] : ['i', near(a, v) % n, near(z, p), near(z, q)]));
      skin(this.k, R, { shut, edges: (o.edges || []).map((v) => near(a, v) % n), seams, paint: (i, j) => o.paint((a[i] + a[i + 1]) / 2, (z[j] + z[j + 1]) / 2), sky: o.sky, heart: o.heart, ends: o.ends, inside: o.inside, gap: o.gap || 0.05 }); this.R = R; if (this.torn && shut && !o.inside) { if (this.part !== 'nose') this.tear(R[0], [0, 0, -1]); if (this.part !== 'tail') this.tear(R[R.length - 1], [0, 0, 1]); } return this;
    }
    body(K, o) {
      const T = track(K), [ux, uy] = (o && o.up) || [1, 1], [dx, dy] = (o && o.down) || [0.8, 0.8];
      const at = (a, z) => { const [w, t, c, b] = T(z), s = Math.sin(a * RAD), q = Math.cos(a * RAD); return q > -1e-9 ? [w * pow(s, ux), c + (t - c) * Math.pow(Math.max(q, 0), uy), z] : [w * pow(s, dx), c - (c - b) * Math.pow(-q, dy), z]; };
      const deck = (x, z) => { const [w, t, c] = T(z), s = Math.pow(Math.min(1, Math.abs(x) / w), 1 / ux); return c + (t - c) * Math.pow(Math.sqrt(Math.max(0, 1 - s * s)), uy); };
      return { at, deck, w: (z) => T(z)[0], top: (z) => T(z)[1], bottom: (z) => T(z)[3], face: (x, z) => [x, deck(x, z), z] };
    }

    // where a part broke off (o.torn): machinery behind a ragged rim that still glows, as hot as aFly.x says
    tear(ring, N) {
      const mb = this.mb, k = this.k, c = [0, 1, 2].map((a) => ring.reduce((s, p) => s + p[a], 0) / ring.length), size = ring.reduce((s, p) => s + len(sub(p, c)), 0) / ring.length, n = ring.length; if (size < 0.22) return this;
      const R = SF.ag.mulberry32((Math.round((c[0] * 7 + c[2] * 13 + N[0] * 3 + N[2]) * 97) >>> 0) + 5), into = ring.map((p) => go(lerp(p, c, 0.10), N, -0.22 * Math.min(size, 1))); mb.open = 0.5; k.mat('machine', 0.7); const u = unit(sub(ring[0], c)), v = cross(N, u); for (let i = 0; i < n; i++) { const P = [c, c, into[(i + 1) % n], into[i]]; face(mb, P, [N, N, N, N], null, 0.5, P.map((p) => { const d = sub(p, c); return [d[0] * u[0] + d[1] * u[1] + d[2] * u[2], d[0] * v[0] + d[1] * v[1] + d[2] * v[2]]; })); } k.mat('dark', 0.5); for (let i = 0; i < n; i++) { const j = (i + 1) % n, w = unit(sub(c, lerp(ring[i], ring[j], 0.5))); face(mb, [ring[i], ring[j], into[j], into[i]], [w, w, w, w], null, 0.5); } mb.open = 1;
      for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n], o = unit(sub(lerp(a, b, 0.5), c)), m = go(go(lerp(a, b, 0.25 + 0.5 * R()), N, (0.12 + 0.55 * R() * R()) * Math.min(size, 1.4)), o, (R() - 0.65) * 0.3 * size); for (const s of [1, -1]) { const W = o.map((x) => x * s); this.ember([0.17, 0.14, 0.125], 3); face(mb, [a, b, m, m], [W, W, W, W], null, 0.4, null, [hot([0.17, 0.14, 0.125], 4), hot([0.17, 0.14, 0.125], 4), hot([0.17, 0.14, 0.125], 13), hot([0.17, 0.14, 0.125], 13)]); } }
      mb.lamp = 0; return this;
    }
    // the last ring of the shell drawn last (or its first one) gets a wall
    close(m, shade, front) { const r = front ? this.R[0] : this.R[this.R.length - 1]; lid(this.k, r, [0, 0, front ? -1 : 1], m || 'dark', shade || 0.6, 0.5); return this; }

    // ---- wings and fins
    hinge(name, S, q0, q1, kind) {
      let n = this._h[name]; if (n !== undefined) return code(n); let a, x;
      if (typeof S === 'function') { const m = (v) => { const p = S(v); return lerp(p.a, p.b, 0.72); }; a = m(q0); x = sub(m(q1), a); if (a[0] < -1e-6 && KINDS[kind] < 3) { a = [-a[0], a[1], a[2]]; x = [-x[0], x[1], x[2]]; } } else { a = S; x = q0; }
      n = this.hinges.length; if (n > 25) throw new Error('too many hinges'); this.hinges.push({ at: a, axis: unit(x), kind: KINDS[kind], r: typeof S === 'function' ? 0 : q1 || 0 }); this._h[name] = n; return code(n);
    }
    wing(S, Q, o) {
      const k = this.k, l = this.lod, q = thin(Q, l), F = l < 2 ? (o.flaps || []).slice().sort((a, b) => a.q[0] - b.q[0]) : [], cuts = [q[0]], E = q[q.length - 1]; for (const f of F) cuts.push(f.q[0], f.q[1]); cuts.push(E); const g = 0.05; this.Q = Array.from(new Set(q.concat(cuts))).sort((a, b) => a - b);
      for (let s = 0; s + 1 < cuts.length; s++) {
        const a = cuts[s], b = cuts[s + 1]; if (Math.abs(b - a) < 1e-4) continue; const f = s & 1 ? F[(s - 1) / 2] : null, st = [a, ...q.filter((v) => v > a + 1e-4 && v < b - 1e-4), b];
        const c0 = l === 3 ? [1, 0.3, 0, -0.3] : l === 2 ? [1, 0.6, 0.2, 0, -0.2, -0.6] : f ? [0.72, 0.42, 0.13, 0.03, 0, -0.06, -0.36, -0.72] : [1, 0.72, 0.42, 0.13, 0.03, 0, -0.06, -0.36, -0.72], c = l === 0 ? lines(c0, 2) : c0, n = c.length;
        const nose = c.indexOf(0), mid = (i) => (i === n - 1 ? (f ? 0 : -0.86) : (c[i] + c[i + 1]) / 2);
        skin(k, st.map((v) => c.map((w) => on(S, v, w))), { ends: false, edges: (f ? [0, n - 1] : [0]).concat(o.sharp ? [nose] : []), sky: o.sky, paint: (i, j) => (f && i === n - 1 ? ['dark', 0.6] : o.paint((st[j] + st[j + 1]) / 2, mid(i))) });
        if (!f) { for (const [v, u, e] of [[a, s - 1, -1], [b, s + 1, 1]]) if (u >= 0 && u + 1 < cuts.length && Math.abs(cuts[u + 1] - cuts[u]) > 1e-4 && F.length) { const N = unit(sub(on(S, b, 0.72), on(S, a, 0.72))).map((x) => x * e); k.mat('dark', 0.7); face(this.mb, [on(S, v, 0.70), on(S, v, 1), on(S, v, -0.98), on(S, v, -0.70)], [N, N, N, N], null, 0.4); } continue; }
        const d = unit(sub(on(S, b, 0.72), on(S, a, 0.72))), w = Math.sign(b - a) * g / Math.max(len(sub(S(b).b, S(a).b)) / Math.abs(b - a), 0.2), C = [0.735, 0.87, 1, -0.87, -0.735], R = [a + w, b - w].map((v) => C.map((x) => on(S, v, x)).concat([lerp(on(S, v, 0.712), on(S, v, -0.712), 0.5)])), m = (u) => o.paint((a + b) / 2, u), P = m(0.86), N = m(-0.86);
        this.mb.lamp = f.h || 0; skin(k, R, { edges: [0, 2, 4], paint: (i) => (i > 3 ? ['dark', 0.7] : i < 2 ? [f.m || P[0], (P[1] || 1) * 0.94] : [N[0], (N[1] || 1) * 0.94]) }); lid(k, R[0], [-d[0], -d[1], -d[2]], f.m || P[0], 0.6); lid(k, R[1], d, f.m || P[0], 0.6); this.mb.lamp = 0;
      }
      const end = (v, d) => { const c = l === 3 ? [1, 0.3, 0, -0.3] : [1, 0.6, 0.13, 0, -0.13, -0.6], m = o.paint(v, 0.4); lid(k, c.map((w) => on(S, v, w)), d, m[0], (m[1] || 1) * 0.85); }, D = unit(sub(lerp(S(E).a, S(E).b, 0.5), lerp(S(q[0]).a, S(q[0]).b, 0.5)));
      if (o.tip !== false) end(E, D); if (o.root) end(q[0], [-D[0], -D[1], -D[2]]); if (this.torn && /^wing/.test(this.part) && len(sub(S(q[0]).b, S(q[0]).a)) > 1.2) this.tear([1, 0.72, 0.42, 0.13, 0, -0.13, -0.42, -0.72].map((w) => on(S, q[0], w)), [-D[0], -D[1], -D[2]]); return this;
    }
    // a strip that lights up by itself when it gets dark: it draws the outline at night and in space
    strip(f, up, u0, v0, u1, v1, nu, nv) { const k = this.k, l = this.lod; if (l < 2) { k.mat('dark', 0.6); patch(k, f, up, u0 - (u1 - u0) * 0.12, v0 - (v1 - v0) * 0.02, u1 + (u1 - u0) * 0.12, v1 + (v1 - v0) * 0.02, 0.010, nu || 1, nv || 1); } this.glow(this.side ? [0.42, 0.80, 1.0] : [1.0, 0.24, 0.08], 1.0); this.mb.lamp = DUSK; patch(k, f, up, u0, v0, u1, v1, 0.020, l > 1 ? 1 : nu || 1, l > 2 ? 1 : nv || 1); this.mb.lamp = 0; return this; }
    // the same along the front edge of a wing, on both sides of it, on the very stations the wing was built with (call it after C.wing)
    edgeLight(S, q0, q1, w) {
      const k = this.k, Q = this.Q.filter((v) => v > q0 - 1e-3 && v < q1 + 1e-3), l = this.lod, c = (v) => (w || 0.17) / Math.max(len(sub(S(v).b, S(v).a)), 0.4), col = this.side ? [0.42, 0.80, 1.0] : [1.0, 0.24, 0.08];
      for (const s of [1, -1]) for (const near of l < 2 ? [0, 1] : [1]) {
        const e = near ? 0 : 0.18, P = (v, u, h) => { const p = on(S, v, s * u), n = unit(S(v).up); return go(p, n, s * h); }; if (near) { this.glow(col, 1.0); this.mb.lamp = DUSK; } else k.mat('dark', 0.6);
        for (let i = 0; i + 1 < Q.length; i++) { const u = Q[i], v = Q[i + 1], a = c(u), b = c(v), h = near ? 0.026 : 0.014, F = [P(u, 0.045 - e * a, h), P(v, 0.045 - e * b, h), P(v, 0.045 + b * (1 + e), h), P(u, 0.045 + a * (1 + e), h)], N = unit(S((u + v) / 2).up).map((x) => x * s); face(this.mb, F, [N, N, N, N], null, 0); }
        this.mb.lamp = 0;
      }
      return this;
    }
    mark(f, up, u0, v0, u1, v1, m, shade, nu, nv, lift) { this.k.mat(m, shade); patch(this.k, f, up, u0, v0, u1, v1, lift || 0.012, nu || 1, nv || 1); return this; }
    ring(f, up, u, v, r, w, seg, m) { if (m) this.k.mat(m); ringMark(this.k, f, up, u, v, r, w, this.lod < 2 ? seg : 8, 0.014); return this; }
    // a plate over machinery; the plate is lost when the ship is hurt (n 0: early, 1: late)
    lost(f, up, u0, v0, u1, v1, n, m, shade) { if (this.lod > 1) return this; const k = this.k; k.mat('machine', 0.8); patch(k, f, up, u0, v0, u1, v1, 0.006, 2, 2, false, 0.4); this.mb.lamp = HINGE + 14 + n; k.mat(m || 'hull', (shade || 1) * 0.96); patch(k, f, up, u0, v0, u1, v1, 0.030, 2, 2, true); this.mb.lamp = 0; return this; }

    // ---- tubes along the ship
    pod(x, y, K, o) {
      o = o || {}; const T = track(K), sx = (o.flip ? -1 : 1), at = (q, dz) => (a, z) => { const [w, h, e] = T(z), s = Math.sin(a * RAD), c = Math.cos(a * RAD); return [x + sx * w * q * pow(s, 2 / (e || 2)), y + h * q * pow(c, 2 / (e || 2)), z + (dz || 0)]; }, l = this.lod, A = round(o.seg ? [o.seg * 2, o.seg, Math.min(o.seg, 8), 5][l] : SEG[l], o.turn || 0), Z = K.map((v) => (o.thin && o.thin.includes(v[0]) ? String(v[0]) : v[0])), z0 = K[0][0], z1 = K[K.length - 1][0], f = at(1), k = this.k;
      const z = thin(Z, l), n = A.length, R = z.map((q) => A.map((w) => f(w, q)));
      skin(k, R, { sky: o.sky, ends: o.ends, seams: l > 1 ? [] : (o.joints || []).map((v) => ['z', z.indexOf(v), 0, n]).filter((s) => s[1] > 0), gap: 0.05, paint: (i, j) => o.paint((A[i] + 180 / n) % 360, (z[j] + z[j + 1]) / 2) });
      if (o.mouth) {
        const I = (q, dz) => A.map((w) => at(q, dz)(w, z0)); if (l < 3) skin(k, [I(1, 0), I(0.93, -0.07), I(0.84, 0)], { heart: [x, y, z0 + 1], ends: false, paint: () => [o.lip || 'steel', 0.95] });
        const q = l < 3 ? 0.84 : 1; if (l < 2) { skin(k, [I(q, 0), I(0.74, o.mouth)], { inside: true, sky: (p) => 0.6 - 0.45 * step(z0, z0 + o.mouth, p[2]), paint: () => ['dark', 0.8] }); this.mb.open = 0.25; lid(k, I(0.74, o.mouth), [0, 0, -1], 'dark', 0.30, 0.25); this.mb.open = 1; if (o.fan) this.fan(x, y, z0 + o.mouth - 0.05, T(z0)[0] * 0.70, o.fan); } else { this.mb.open = 0.5; lid(k, I(q, l < 3 ? 0.02 : 0), [0, 0, -1], 'dark', 0.45, 0.4); this.mb.open = 1; }
      } else if (o.front) lid(k, R[0], [0, 0, -1], o.front, 0.85);
      if (o.back) lid(k, R[R.length - 1], [0, 0, 1], o.back, 0.8, o.backSky || 0); return this;
    }
    fan(x, y, z, r, name) {
      const k = this.k, mb = this.mb, n = this.lod === 0 ? 14 : 7, h = this.hinge(name, [x, y, z], [0, 0, 1], 0.9, 'spin'); this.hinges[h - HINGE].kind = KINDS.spin; mb.lamp = h; mb.open = 0.5; k.mat('steel', 0.7);
      for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = a + 5.2 / n, P = (q, w, d) => [x + Math.cos(w) * q, y + Math.sin(w) * q, z + d], N = unit([Math.cos(a) * 0.3, Math.sin(a) * 0.3, -1]); face(mb, [P(r * 0.22, a, 0), P(r, a, 0), P(r, b, 0.06), P(r * 0.22, b, 0.06)], [N, N, N, N], null, 0.5); }
      mb.lamp = 0; mb.open = 1; k.on([x, y, z], '-z', () => k.lathe([[r * 0.30, -0.05], [r * 0.18, r * 0.35], [0, r * 0.5]], { seg: 8, smooth: true }, 'iron'));
    }
    // a nozzle whose rim ends at z: scorched petals (ULTRA: each its own, they open with the thrust), a duct one can look into, what glows in it is as hot as this ship's engine is now
    nozzle(x, y, z, r, o) {
      o = o || {}; this.rim = r; const mb = this.mb, k = this.k, l = this.lod, S = SEG[l], L = o.l || r * 1.5, fat = o.fat || 1.22, sy = o.sy || 1, P = (q, w, d) => [x + q * Math.cos(w), y + q * sy * Math.sin(w), z + d], W = (i) => i / S * 2 * Math.PI;
      const turn = (A, B, V, tint, sky) => { for (let i = 0; i < S; i++) { const a = W(i), b = W(i + 1), nn = (w) => unit([V[0] * Math.cos(w), V[0] * Math.sin(w), V[1]]); face(mb, [P(A[0], a, A[1]), P(A[0], b, A[1]), P(B[0], b, B[1]), P(B[0], a, B[1])], [nn(a), nn(b), nn(b), nn(a)], null, sky || 0, null, tint && [tint[0], tint[0], tint[1], tint[1]]); } };
      if (l > 0) { k.mat(o.m || 'heat', 0.8); turn([r * fat, -L], [r * 1.10, -L * 0.30], [1, 0.15]); turn([r * 1.10, -L * 0.30], [r, 0], [1, 0.25]); }
      else {
        const n = o.petals || 14, h = this.hinge(o.name || 'nozzle' + (x > 0.01 ? '' : x < -0.01 ? 'L' : ''), [x, y, z - L * 0.62], [0, 0, 1], r * 1.08, 'bloom'); this.hinges[h - HINGE].kind = KINDS.bloom; k.mat(o.m || 'heat', 0.72); turn([r * fat, -L], [r * 1.12, -L * 0.62], [1, 0.1]); k.mat('dark', 0.5); turn([r * 1.10, -L * 0.62], [r * 0.9, -L * 0.60], [0, 1], null, 0.4);
        for (let i = 0; i < n; i++) {
          const g0 = i / n * 2 * Math.PI, g1 = (i + 1) / n * 2 * Math.PI, w0 = g0 + 0.03, w1 = g1 - 0.03, m = (w0 + w1) / 2, N = unit([Math.cos(m), Math.sin(m), 0.14]), M = [g0, g1].map((w) => [-Math.cos(w), -Math.sin(w), 0.12]);
          mb.lamp = h; k.mat(o.m || 'heat', 0.85 + 0.2 * (i % 2)); face(mb, [P(r * 1.13, w0, -L * 0.62), P(r * 1.13, w1, -L * 0.62), P(r, w1, 0), P(r, w0, 0)], [N, N, N, N], [1000, 0, 0, 0], 0);
          k.mat(PETAL, 0.8); face(mb, [P(r * 0.95, g0, 0), P(r * 0.95, g1, 0), P(r * 0.98, g1, -L * 0.6), P(r * 0.98, g0, -L * 0.6)], [M[0], M[1], M[1], M[0]], null, 0.8); face(mb, [P(r, g0, 0), P(r, g1, 0), P(r * 0.95, g1, 0.004), P(r * 0.95, g0, 0.004)], [[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]], null, 0); mb.lamp = 0;
        }
      }
      if (l === 3) { this.ember(CORE); turn([r, 0], [0, -r * 0.3], [0, 1], [hot(CORE, 6), hot(CORE, 14)], 0.5); mb.lamp = 0; return this; }
      if (l > 0) { this.ember(PETAL); turn([r, 0], [r * 0.90, 0.004], [0, 1], [hot(PETAL, 1), hot(PETAL, 3)]); }
      const D = -Math.max(L * 0.62, r * 0.8); this.ember(DUCT); turn([r * 0.90, 0.004], [r * 0.80, D], [-1, 0.2], [hot(DUCT, 3), hot(DUCT, 10)], 0.5);
      turn([r * 0.80, D], [r * 0.45, D], [0, 1], [hot(CORE, 10), hot(CORE, 15)], 0.4); turn([r * 0.45, D], [0, D + r * 0.35], [0.5, 1], [hot(CORE, 14), hot(CORE, 7)], 0.4); mb.lamp = 0; return this;
    }

    // ---- the cockpit. K: [z, half width at the sill, top]; deck(x, z): the height of the body there. o.hood: from this z on it is a fairing of the hull's colour
    canopy(K, deck, o) {
      o = o || {}; const T = track(K), k = this.k, mb = this.mb, l = this.lod, p = o.p || 0.92, f = (a, z) => { const [w, t] = T(z), y = deck(w, z) - 0.03; return [w * Math.sin(a * RAD), y + (Math.max(t, y + 0.02) - y) * Math.pow(Math.max(0, Math.cos(a * RAD)), p), z]; }, z0 = K[0][0], z1 = K[K.length - 1][0], hood = o.hood === undefined ? z1 : o.hood, A = ['-90', '-60', '-30', '0', '30', '60', '90'], F = this.side, zs = K.map((q) => q[0]);
      const mid = [0, deck(0, (z0 + z1) / 2) - 1, (z0 + z1) / 2], tint = F ? [0.05, 0.13, 0.20] : [0.17, 0.030, 0.022], X = (L) => (l > 1 ? [-90, -35, 35, 90] : thin(L, l));
      if (hood < z1) this.shell(f, X(A), [hood, ...zs.filter((v) => v > hood)], { shut: false, heart: mid, paint: () => o.fairing || ['hull', 0.95] });
      const G = [...zs.filter((v) => v < hood - 1e-3), hood];
      if (l > 1) { mb.setMaterial(tint[0] * 1.3, tint[1] * 1.3, tint[2] * 1.3, 1, F ? 0 : 0.6, 0.08, 1, 0); const a = X(A), R = G.map((z) => a.map((w) => f(w, z))); skin(k, R, { shut: false, heart: mid, paint: () => ['pane', 1, null] }); if (!F) { this.glow([1.0, 0.13, 0.05], 0.7); patch(k, f, UP, -24, z0 + (hood - z0) * 0.12, 24, z0 + (hood - z0) * 0.34, 0.012, 1, 1); } return this; }
      const a = X(A), zP = o.pilot === undefined ? z0 + (hood - z0) * 0.62 : o.pilot, yP = o.head || T(zP)[1] - 0.24, w = T(zP)[0];
      k.mat('dark', 0.35); patch(k, (x, z) => [x, deck(x, z), z], UP, -w * 0.8, z0 + 0.2, w * 0.8, hood - 0.02, 0.006, 2, 2, false, 0.5); lid(k, a.map((v) => f(v, hood)), [0, 0, -1], 'dark', 0.5, 0.5);
      k.slab(-0.22, yP - 0.85, zP + 0.10, 0.22, yP + 0.08, zP + 0.26, 0.04, 'rubber'); k.slab(-0.30, yP - 0.62, zP - 0.16, 0.30, yP - 0.20, zP + 0.12, 0.06, F ? [0.20, 0.27, 0.34] : [0.20, 0.07, 0.06]);
      mb.push().translate(0, yP, zP); k.mat(F ? [0.86, 0.87, 0.88] : [0.13, 0.12, 0.13]); mb.addSphere(0.185, 6, 9); k.mat(F ? [0.06, 0.30, 0.66] : [0.62, 0.05, 0.04]); mb.push().translate(0, 0.02, 0.006).addBox(0.07, 0.355, 0.31).pop(); if (F) k.mat('pane'); else this.glow([1.0, 0.16, 0.06], 0.9); mb.push().translate(0, -0.015, -0.055); mb.addSphere(0.158, 5, 7); mb.pop(); mb.pop();
      this.glow(F ? [0.28, 0.92, 1.0] : [1.0, 0.30, 0.10], 0.9); mb.push().translate(0, yP - 0.42, z0 + (zP - z0) * 0.45).rotateX(-0.4).addBox(w * 1.0, 0.10, 0.02).pop();
      // the frame: bows over the glass, a sill along it
      const bow = (za, zb) => { for (const inside of [false, true]) skin(k, [za, zb].map((z) => a.map((v) => { const q = f(v, z), N = unit([Math.sin(v * RAD), Math.cos(v * RAD) + 0.2, 0]); return go(q, N, inside ? 0.004 : 0.03); })), { shut: false, heart: mid, inside, paint: () => (inside ? ['dark', 0.8] : o.frame || ['hull2', 0.9]) }); };
      for (const q of o.bows || [0.30, 0.97]) bow(z0 + (hood - z0) * q - 0.05, z0 + (hood - z0) * q + 0.05);
      for (const s of [-1, 1]) skin(k, G.map((z) => [76, 97].map((v) => { const q = f(s * Math.min(v, 90), z); return go(q, [s, 0, 0], v > 90 ? 0.06 : 0.02); })), { shut: false, heart: mid, paint: () => o.frame || ['hull2', 0.9] });
      mb.setMaterial(tint[0], tint[1], tint[2], F ? 0.40 : 0.55, 0, 0.05, 1, 0); const z = l === 0 ? lines(G, 2) : G, C = z.map((v) => a.map((q) => f(q, v)));
      for (let j = 0; j + 1 < z.length; j++) for (let i = 0; i + 1 < a.length; i++) { const P = [C[j][i], C[j][i + 1], C[j + 1][i + 1], C[j + 1][i]], N = [[a[i], z[j]], [a[i + 1], z[j]], [a[i + 1], z[j + 1]], [a[i], z[j + 1]]].map(([u, v]) => normalOf((x, y) => f(Math.max(-89.9, Math.min(89.9, x)), Math.max(z0 + 0.005, y)), u * 0.995, v, [Math.sin(u * RAD), Math.cos(u * RAD) + 0.05, -0.2])); face(mb, P, N, null, 0); }
      return this;
    }

    // ---- guns: a barrel whose mouth is the point where the shots start
    gun(x, y, z, l, r, m) {
      const k = this.k, n = this.lod; if (n === 3) { this.box(x - r, y - r, z, x + r, y + r, z + l, m || 'iron'); return this; }
      k.tube([x, y, z + l], [x, y, z + 0.02], r, r * 0.82, n === 2 ? 5 : 8, m || 'iron'); if (n < 2) { k.tube([x, y, z + l * 0.62], [x, y, z + l * 0.42], r * 1.45, r * 1.45, 8, 'dark'); k.tube([x, y, z + Math.min(0.42, l * 0.35)], [x, y, z], r * 1.35, r * 1.25, 8, 'steel'); }
      this.glow(SF.FIGHTER_LIGHT[this.side], 1.1); k.on([x, y, z - 0.002], '-z', () => k.lathe([[r * 0.75, 0], [0, 0.012]], { seg: 6 })); return this;
    }
    gunNose(N, z, r) { return this.gun(N[0], N[1], N[2], z - N[2] + 0.4, r); }      // the one in the nose, whose tip is at z
    box(x0, y0, z0, x1, y1, z1, m, shade) { this.k.mat(m, shade); this.mb.push().translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).addBox(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).pop(); return this; }
    lamp(x, y, z, r, c) { this.glow(c || (this.side ? [0.45, 0.90, 1.0] : [1.0, 0.10, 0.06]), 2.4); this.mb.push().translate(x, y, z).scale(0.9, 0.9, 1.8); if (this.lod < 2) this.mb.addSphere(r, 4, 6); else this.mb.addBox(r * 1.7, r * 1.7, r * 1.7); this.mb.pop(); return this; }
    hatch(f, up, u0, v0, u1, v1, m, shade, e) { if (this.lod > 1) return this; e = e || 0.03; const k = this.k; k.mat('dark', 0.45); patch(k, f, up, u0 - e, v0 - e, u1 + e, v1 + e, 0.006, 1, 1, false, 0.5); k.mat(m || 'hull', shade); patch(k, f, up, u0, v0, u1, v1, 0.016, 1, 1, true, 0); return this; }
    lid(ring, N, m, shade, sky) { lid(this.k, ring, N, m, shade, sky); return this; }

    // all parts in one builder
    whole() { return CraftKit.join(Object.values(this.kits).map((k) => k.mb)); }
    static join(list) {
      const o = new SF.MeshBuilder(); for (const mb of list) { const base = o.verts.length / 16, V = mb.verts, X = mb.ext, need = V.length / 2; for (let i = 0; i < V.length; i++) o.verts.push(V[i]); for (let i = 0; i < need; i++) o.ext.push(i < X.length ? X[i] : [1000, 1000, 1000, 1000, 1, 0, 0, 0][i & 7]); for (const i of mb.indices) o.indices.push(i + base); } return o;
    }
  }
  CraftKit.HINGE = HINGE; CraftKit.on = on; CraftKit.v = { sub, cross, len, unit, lerp, go, step, track, lines }; SF.craftKit = CraftKit;
})(window.SF = window.SF || {});
