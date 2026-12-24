// sf_docking.js — the way into the mothership's bay, and out of it again (invented; MODERN: SF.aidOptions.dockHelp). The docking itself
// is the original's and stays untouched (sf_mission.js: the box of the bay, 16 ticks in, any shot launches, 16 ticks out). Around it:
//   - she holds her course while somebody comes in, instead of turning away at the next point of her route
//   - a model pilot flies the way in ahead of time: from where the ship is, round her if need be, onto her line, in. Frames of light stand
//     along that way (in her frame of reference: they travel with her), so whoever flies from frame to frame arrives
//   - on this way the engine keeps pace with her, and in the last cells she draws the ship in. The hand can always break away from it
//   - after a launch the ship climbs over her by itself for a moment; without that a newcomer flies straight back into the bay
// SF.Docking is the part that acts: steer(g, ctl, o) once a tick, before the game's. It writes the pad's inputs (thrust, brake, a second
// hand on the stick: SF.Steer guide) and holds the point the mothership flies for; it draws no SF.rng. What is seen and heard is the part
// of the page at the end. With the switch off nothing here runs.
//
// Her frame: s cells behind the mouth of the bay, t to the side, u above it. d: heading against hers (0 = into the bay), p: climb.
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, TAU = Math.PI * 2, CS = 25 / 4096;      // CS: speed units -> cells a second
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrapPi = (a) => a - TAU * Math.floor((a + Math.PI) / TAU), dead = (v, w) => Math.sign(v) * Math.max(0, Math.abs(v) - w);
  const SEE = 46, LOSE = 60;                            // from how far she leads in, and when she stops
  const GATES = [1.3, 3, 5, 7.4, 10.2, 13.5, 17.4, 21.8, 26.8, 32.4, 38.6, 45.4, 52.8, 60.8];      // cells of the way before the bay
  const PULL = 5.6, TURN = 0.74, RIDE = 0.1;            // where she takes over; the model's rate of turn (rad / s); its step (s)

  // the mouth of the bay and how the ship stands to it (all in cells; the angles in radians). course: the heading she is told to hold; while she
  // is still turning onto it the frames must not swing round with her nose
  function door(m, sh, o, course) {
    const r = m.rec || {}, B = r.boxes || [], b = r._bay || (r._bay = B.find((q) => q[0] === 1)); if (!b) return null;
    const a = SF.rotToRad(m.xr), out = r._out || (r._out = Math.min(Math.max(b[5], b[8]), Math.max(...B.map((q) => (q[0] ? 0 : Math.max(q[5], q[8]))))) / P24), up = (b[6] + b[9]) / 2 / P24, z = SF.rotToRad(m.zr), bx = Math.sin(a), by = Math.cos(a);
    o.x = m.x / P24 + bx * out + by * up * Math.sin(z); o.y = m.y / P24 + by * out - bx * up * Math.sin(z); o.z = m.z / P24 + up * Math.cos(z) + Math.sin(wrapPi(SF.rotToRad(m.yr))) * -out;
    const c = o.a = course == null ? a : course, cx = o.bx = Math.sin(c), cy = o.by = Math.cos(c); o.v = Math.abs(m.speed) * CS; const dx = SF.wrapDelta(sh.x - o.x), dy = SF.wrapDelta(sh.y - o.y);
    o.s = dx * cx + dy * cy; o.t = dx * cy - dy * cx; o.u = sh.z - o.z; o.d = wrapPi(SF.rotToRad(sh.x_rot) - c); o.p = wrapPi(SF.rotToRad(sh.y_rot)); o.far = Math.hypot(o.s, o.t, o.u); return o;
  }
  // how fast one should be, that far before the bay: a little faster than she is
  const pace = (left, v) => v + 1.5 + Math.min(6.2, left * 0.27);
  // the heading that brings a ship onto her line: the course goes for a point of the line ahead, and she flies on meanwhile
  const course = (chi, v, V) => chi - Math.asin(clamp(V * Math.sin(chi) / Math.max(v, V * 1.02 + 0.1), -0.95, 0.95));
  const inLine = (s, t, v, V) => course(Math.atan2(t, clamp(s * 0.55, 1.4, 11)), v, V);

  // ---- the model pilot. From the ship's place D: straight for her line (T = 0), or first out to the side, T cells beside her and S behind the bay.
  // Returns the way as points { s t u d p r l v } (l: cells flown so far, in her frame) with its cost in seconds
  const near = (s, t, u) => s > -9.5 && s < 1.2 && Math.abs(t) < 4.4 && u > -2.6 && u < 4.4;      // too near to her hull
  function ride(D, speed, T, S, ground, limit) {
    const V = D.v, P = []; let s = D.s, t = D.t, u = D.u, d = D.d, p = clamp(D.p, -0.7, 0.7), v = Math.max(1.7, speed), l = 0, w = 0, cost = 0, out = T !== 0, bad = 0, lift = 0;
    for (let i = 0; i < 520 && cost < limit; i++) {
      if (i % 2 === 0) P.push({ s, t, u, d, p, r: -w * 0.75, l, v });
      const left = Math.hypot(s, t), want = out ? 7.5 : pace(left, V); let D1;
      if (out && s > S - 1.5) out = false;
      if (out) D1 = course(Math.atan2(t - T, s - S), v, V); else D1 = inLine(Math.max(s, 0.5), t, v, V);
      const e = wrapPi(D1 - d), sharp = Math.abs(e) > 1 ? Math.min(want, 6.4) : want;
      v += clamp(sharp - v, -6.5 * RIDE, 2.6 * RIDE); w += (clamp(e * 2.4, -TURN, TURN) - w) * 0.35; d = wrapPi(d + w * RIDE);
      let up = clamp(-u / clamp(left * 0.5, 2.2, 14), -0.55, 0.55); if (out && Math.abs(t) < 9 && s < 2 && s > -14) up = Math.max(up, u < 5 ? 0.3 : 0);
      if (ground && u + D.z < 34) { if (i % 3 === 0) { const x = D.x + D.bx * s + D.by * t, y = D.y + D.by * s - D.bx * t, g = Math.max(ground(x, y), ground(x - Math.sin(D.a + d) * 4, y - Math.cos(D.a + d) * 4)) + 1.8 - D.z; lift = g > u ? clamp((g - u) * 0.5, 0.1, 0.6) : -1; } if (lift > 0) up = Math.max(up, lift); }      // (no hill is higher than 30)
      p += clamp((up - p) * 2.6, -0.8, 0.8) * RIDE;
      const ds = (-v * Math.cos(d) * Math.cos(p) + V) * RIDE, dt = -v * Math.sin(d) * Math.cos(p) * RIDE, du = v * Math.sin(p) * RIDE; s += ds; t += dt; u += du; l += Math.hypot(ds, dt, du); cost += RIDE;
      if (near(s, t, u) && !(s > -0.3 && Math.abs(t) < 0.45)) { bad++; cost += 1.5; }
      if (!out && s < 0.12 && Math.abs(t) < 6) { P.push({ s, t, u, d, p, r: 0, l, v }); const off = Math.hypot(t, u * 1.4); return { P, l, cost: cost + off * 30 + Math.abs(d) * 4, ok: off < 0.34 && Math.abs(d) < 0.4 && bad < 9 }; }
    }
    return { P, l, cost: 999, ok: false };
  }
  function plan(D, speed, ground) {
    let best = null; const take = (T, S) => { const r = ride(D, speed, T, S, ground, best ? best.cost : 60); if (r.ok && (!best || r.cost < best.cost)) best = r; };
    take(0, 0); if (best && best.cost < 14) return best;
    for (const side of Math.abs(D.t) > 7 ? [Math.sign(D.t)] : [1, -1]) for (const T of [15, 11, 19]) for (const S of [8, 2, 16]) take(side * T, S);
    return best;
  }

  class Docking {
    constructor() { this.D = {}; this.guide = { x: 0, y: 0, k: 0 }; this.events = []; this.reset(); }
    // state: '' nothing to do, 'far' too far, 'wait' beside or before her, 'way' on the frames, 'pull' she draws the ship in, 'in' the original's docking, 'out' the climb after a launch
    reset() { this.state = ''; this.m = null; this.way = null; this.gates = []; this.i = 0; this.left = 0; this.off = 0; this.next = 0; this.lost = 0; this.t = 0; this.free = 0; this.F = { x: 0, y: 0 }; this.held = null; this.holding = 0; this.climb = 0; this.over = 0; this.took = 0; this.passed = 0; this.guide.x = this.guide.y = this.guide.k = 0; this.events.length = 0; this.was = 0; this.bump = 0; this.shut = 0; }
    say(type, more) { this.events.push(Object.assign({ type, t: this.t }, more)); }

    // ---- she holds her course: the point she flies for lies straight ahead of her for as long as somebody is on the way in
    hold(g, on) {
      g.leadsIn = !!on;      // (sf_combat.js: her escort is no obstacle on this way)
      const m = this.m, H = this.held; if (H && (!on || H.m !== m)) { if (H.m.alive && H.m.gotoX === H.x && H.m.gotoY === H.y && H.m.gotoZ === H.z) { H.m.gotoX = H.X; H.m.gotoY = H.Y; H.m.gotoZ = H.Z; } this.held = null; }
      if (!on || !m || !m.sdb || m.sdb.mode !== 1 || m.sdb.override) return;
      const h = this.held || (this.held = { m, X: m.gotoX, Y: m.gotoY, Z: m.gotoZ, z0: m.z, a: m.xr, x: 0, y: 0, z: 0 });
      const a = SF.rotToRad(h.a), W = g.world, sx = -Math.sin(a), sy = -Math.cos(a), mx = m.x / P24, my = m.y / P24; let top = h.z0 / P24;
      if (W && !W.space) for (let q = 2; q < 44; q += 3) top = Math.max(top, floor(W, mx + sx * q, my + sy * q) + 5 - q * 0.05);      // (over a hill, not through it)
      h.x = (Math.round(SF.wrap(mx + sx * 60) * P24)) >>> 0; h.y = (Math.round(SF.wrap(my + sy * 60) * P24)) >>> 0; h.z = Math.round(Math.min(top, 60) * P24) | 0; m.gotoX = h.x; m.gotoY = h.y; m.gotoZ = h.z;
    }

    // ---- once a tick, after the steering and before SF.Game.tick. o: { mouse, steer: SF.Steer, input }
    steer(g, ctl, o) {
      const M = g.mm, sh = g.ship, G = this.guide; o = o || {}; this.t++; G.x = G.y = G.k = 0; if (o.steer) o.steer.guide = null; if (this.free > 0) this.free--;
      if (!M || sh.dead || sh.shields <= 0 || g.combat.status.status !== 'continue') { if (this.state && this.state !== 'in') { this.hold(g, false); this.clear(''); } return; }
      const st = M.dock.status; if (st !== 0) { this.docked(g, st, ctl); this.was = st; return; }
      if (this.was) { this.was = 0; this.climb = 1; this.over = this.took = 0; this.free = 150; this.state = 'out'; this.m = M.dock.ship || this.m; this.say('out'); this.shut = 1; }
      if (this.shut) { if (ctl.fire == null || this.shut++ > 50) this.shut = 0; else ctl.fire = null; }      // (the key that launched him does not shoot at her: not before he let go of it, or two seconds later)
      if (this.climb > 0) { this.away(sh, ctl, o); return; }
      const m = this.mother(g, M, sh); if (!m) { if (this.state) { this.hold(g, false); this.clear(''); } return; }
      if (m !== this.m) { this.hold(g, false); this.m = m; this.way = null; this.gates.length = 0; }
      const D = door(m, sh, this.D, this.held ? SF.rotToRad(this.held.a) : null); if (!D) return; const v = sh.speed * CS;
      if (v < 0) this.bump = 40; else if (this.bump > 0) this.bump--;                          // (she was hit: the ship flies backwards for a moment)
      if (this.way) this.follow(g, D, sh, v); else this.look(g, D, sh, v);
      const S = this.state, on = S === 'way' || S === 'pull' || S === 'wait'; this.holding = on ? this.holding + 1 : Math.max(0, this.holding - 3); this.hold(g, on && this.holding < 1500);
      if (this.free > 0) return; const hand = this.hand(ctl, o, sh);
      if (S === 'pull') this.draw(D, sh, v, ctl, o, hand); else if (S === 'way') this.lead(D, sh, v, ctl, o, hand); else if (S === 'wait') { if (!hand.gas || (D.s > -1 && D.s < 5 && Math.abs(D.t) < 6)) this.throttle(sh, v, 1.7, ctl, true); }      // (right behind her the engine waits even with the key held)
    }
    mother(g, M, sh) {
      if (!M.objective().waitingToDock) return null; const ms = M.mother(); if (!ms) return null; let best = null, far = 1e9;
      for (const e of M.entries) { if (!e || !e.alive || e.type !== ms.type || !e.sdb || e.sdb.side !== 1 || e.shields <= 0) continue; const d = Math.hypot(SF.wrapDelta(e.x / P24 - sh.x), SF.wrapDelta(e.y / P24 - sh.y)) * (e === this.m ? 0.7 : 1); if (d < far) { far = d; best = e; } }
      return best;
    }
    clear(state) { this.state = state; this.way = null; this.gates.length = 0; this.off = 0; this.lost = 0; }

    // no way yet: is she near enough, and is there one from here?
    look(g, D, sh, v) {
      if (D.far > SEE || this.bump) { this.state = this.bump && D.far < SEE ? 'wait' : 'far'; return; } if (this.t < this.next) { if (this.state !== 'wait') this.state = 'far'; return; } this.next = this.t + 8;
      const r = this.find(g, D, v); if (!r) { if (this.state !== 'wait' && this.beside) this.say('wait'); this.state = this.beside ? 'wait' : 'far'; return; }
      this.stand(r, v); this.state = 'way'; this.say('way', { n: this.gates.length, l: r.l });
    }
    // the way from here; none when it is quicker to let her go ahead (beside her or before her, and flying the way she flies)
    find(g, D, v) {
      const W = g.world, need = 4 + 1.5 * Math.abs(D.t), beside = this.beside = D.s < need && D.s > -13 && Math.abs(D.d) < 1.6 && Math.abs(D.t) < 15 && !(D.s < 0.3 && Math.abs(D.t) < 4.6 && D.u > -3 && D.u < 4.6);
      const r = plan(D, v, W && !W.space ? (x, y) => floor(W, x, y) : null); return r && beside && (D.s < 3.5 || (need - D.s) / Math.max(0.5, D.v - 1.7) + need / 2.6 < r.cost * 1.2) ? null : r;
    }
    // its frames: always the same distances before the bay, so that a way that bends keeps them; the first one far enough ahead to be flown through
    stand(r, v) {
      this.way = r; this.i = 0; this.off = 0; this.lost = 0; this.left = r.l; this.gates.length = 0; const P = r.P, first = Math.max(4.5, v * 1.15); let j = 0;
      for (let k = GATES.length - 1; k >= 0; k--) { const l = r.l - GATES[k]; if (l < first && k > 2 || l < 0.8) continue; while (j < P.length - 2 && P[j + 1].l < l) j++; const a = P[j], b = P[j + 1], f = clamp((l - a.l) / Math.max(1e-6, b.l - a.l), 0, 1), q = (n) => a[n] + (b[n] - a[n]) * f, e = Math.min(1, GATES[k] / 6);
        this.gates.push({ s: q('s'), t: q('t') * e, u: q('u') * e, d: a.d + wrapPi(b.d - a.d) * f, p: q('p') * e, r: q('r') * e, w: 0.5 + Math.min(1.75, GATES[k] * 0.056), h: 0.27 + Math.min(1.15, GATES[k] * 0.043), left: GATES[k], done: 0, at: 0 }); }
    }
    // on the way: how far along, how far off it; which frames are behind the ship. Whoever drifts off or misses a frame is not told so: the way bends to where he is
    follow(g, D, sh, v) {
      const P = this.way.P; let bi = this.i, bd = 1e9, missed = false; for (let i = Math.max(0, this.i - 6); i < Math.min(P.length, this.i + 46); i++) { const q = P[i], e = Math.hypot(q.s - D.s, q.t - D.t, (q.u - D.u) * 1.2); if (e < bd) { bd = e; bi = i; } }
      this.i = bi; this.off = bd; this.left = Math.max(0, this.way.l - P[bi].l);
      for (const q of this.gates) {
        if (q.done) continue; const fs = -Math.cos(q.d) * Math.cos(q.p), ft = -Math.sin(q.d) * Math.cos(q.p), fu = Math.sin(q.p), a = D.s - q.s, b = D.t - q.t, c = D.u - q.u, along = a * fs + b * ft + c * fu; if (along < 0 || q.left < this.left - 9) continue;
        const e = Math.hypot(a - along * fs, b - along * ft), hit = along < 3 && e < q.w * 1.25 + 0.15 && Math.abs(c - along * fu) < q.h * 1.45 + 0.15; q.done = hit ? 1 : 2; q.at = this.t; if (hit) { this.passed++; this.say('gate', { n: this.gates.filter((e) => e.done === 1).length }); } else { missed = true; this.say('miss'); }
      }
      const tol = 1.1 + Math.min(4.5, this.left * 0.16), away = Math.abs(wrapPi(P[bi].d - D.d)) > 1.5; this.lost = this.off > tol || away ? this.lost + 1 : Math.max(0, this.lost - 2);
      const lose = (why) => { const near = D.far < 9; this.clear(D.far > LOSE ? 'far' : 'wait'); this.next = this.t + (this.bump ? 30 : 6); this.say('stray', { near, why }); };
      if (D.far > LOSE) return lose('far'); if (D.s < -0.8 && this.left < 8) return lose('past the door');
      // too near and not in line: this door cannot be reached any more; let her go ahead
      if (D.s < 4.2 && (this.left < 9 || this.state === 'pull') && (Math.abs(D.t) > 0.5 + D.s * 0.42 || Math.abs(D.u) > 0.42 + D.s * 0.36 || Math.abs(D.d) > 1.15)) return lose('crooked');
      if (this.state === 'way' && (missed || this.lost > 7) && this.t >= this.next && !this.bump) { this.next = this.t + 14; const r = this.find(g, D, v); if (r && r.cost < (P.length - bi) * 2 * RIDE * 1.3 + 2.5) { this.stand(r, v); this.say('bend', { n: this.gates.length, l: r.l }); return; } }
      if (this.lost > 24) return lose('lost');
      if (this.state === 'way' && !this.free && this.left < 9 && D.s < PULL && D.s > 0 && Math.abs(D.t) < 0.5 + D.s * 0.36 && Math.abs(D.u) < 0.4 + D.s * 0.3 && Math.abs(D.d) < 0.9) { this.state = 'pull'; this.F.x = this.F.y = 0; this.say('pull'); }
    }

    // ---- the hands. What the pilot does with his own: x right, y up (-1..1), gas, stop
    hand(ctl, o, sh) {
      const H = this.H || (this.H = {}), S = o.steer, W = S && S.on ? S.W : null, m = o.mouse && o.mouse.on ? o.mouse : null; H.x = H.y = 0; H.stop = !!ctl.brake; H.gas = ctl.thrust > 200;
      if (W) { H.x = clamp(W.sx - W.bank - 0.7 * W.rud, -1, 1); H.y = clamp(W.nose + W.sy, -1, 1) * (S.flip || 1); } else { H.x = clamp(-ctl.x / 1024, -1, 1); H.y = clamp(ctl.y / 1024, -1, 1); }
      if (m) { const h = SF.rotToRad(sh.x_rot), p = wrapPi(SF.rotToRad(sh.y_rot)); H.x = clamp(H.x + wrapPi(m.h - h) * 2.2, -1, 1); H.y = clamp(H.y + (m.p - p) * 2.2, -1, 1); }
      return H;
    }
    // a second hand on the stick. k: how much of the pilot's own is taken off
    push(o, ctl, x, y, k) {
      const G = this.guide; G.x = x; G.y = y; G.k = k; if (o.steer && o.steer.on) { o.steer.guide = G; return; }
      ctl.x = Math.round(ctl.x * (1 - k)); ctl.y = clamp(Math.round(ctl.y * (1 - k) + y * 700), -1024, 1024); ctl.z = clamp(Math.round(ctl.z * (1 - k) - x * 700), -1024, 1024);      // (ORIGINAL's steering: rudder and pitch)
    }
    // the engine keeps to a speed: just the thrust that holds it, the air brake when far too fast
    throttle(sh, v, want, ctl, brake) {
      const s = sh.speed, e = want / CS - s, full = 20 + (sh.perf.engine << 2), t = Math.abs(sh.x_control) + Math.abs(sh.y_control) + Math.abs(sh.z_control), drag = (s >> 7) + ((s * t) >> 16) + (sh.world && sh.world.space ? 0 : Math.sin(wrapPi(SF.rotToRad(sh.y_rot))) * 16);
      ctl.thrust = clamp(Math.round((drag + e * 0.12) / full * 1024), 0, 1024); if (e < -90 && brake) ctl.brake = true;
    }
    // on the frames: the engine keeps pace, and near the bay the stick leans a little towards the line
    lead(D, sh, v, ctl, o, H) {
      if (H.stop) return; const top = pace(this.left, D.v) * (H.gas && this.left > 9 ? 1.25 : 1), turn = this.way.P[Math.min(this.way.P.length - 1, this.i + 8)], bend = Math.abs(wrapPi(turn.d - D.d)); let want = bend > 1 ? Math.min(top, 6.6) : top; if (this.left > 24 && H.gas) want = Math.max(want, 15);
      this.throttle(sh, v, want, ctl, true); if (this.left > 15) return;
      const [x, y] = this.aim(D, v, 0.5), k = clamp((15 - this.left) / 7, 0, 1) * 0.55; this.push(o, ctl, H.x * x < -0.02 ? 0 : x * k, H.y * y < -0.02 ? 0 : y * k, 0);
    }
    // the stick that brings the ship onto her line, from where it is now
    aim(D, v, top) {
      const V = D.v, s = Math.max(0.6, D.s), d = inLine(s, D.t, Math.max(v, V + 1), V), p = Math.atan2(-D.u, clamp(s * 0.6, 1.1, 8)); const e = wrapPi(d - D.d), f = clamp(p, -0.6, 0.6) - D.p;
      return [clamp(e * 2.6, -top, top), clamp(f * 2.6, -top, top)];
    }
    // she draws the ship in: all of it by itself. The pull is elastic: a hand that keeps steering gets the stick back bit by bit, and out of the
    // line the pull ends (follow). The brake lets go at once
    draw(D, sh, v, ctl, o, H) {
      const [x, y] = this.aim(D, v, 1), F = this.F; F.x += (H.x - F.x) * 0.045; F.y += (H.y - F.y) * 0.045; if (H.stop) { this.clear('far'); this.free = 60; this.next = this.t + 60; this.say('free'); return; }
      const w = clamp((Math.max(Math.abs(F.x), Math.abs(F.y)) - 0.5) / 0.4, 0, 1); this.throttle(sh, v, D.v + 1.35 + Math.min(1.6, D.s * 0.3), ctl, true); this.push(o, ctl, x * (1 - 0.4 * w), y * (1 - 0.4 * w), 0.88 - 0.5 * w);
    }
    // the original has the ship: in the bay, fixed, or on the way out
    docked(g, st, ctl) { if (this.state !== 'in') { this.hold(g, false); this.m = g.mm.dock.ship || this.m; this.clear('in'); this.say('in'); } this.holding = 0; }
    // after a launch: up steeply behind her until the way over her is free, then level and off. It ends when the pilot takes the stick; the
    // engine still does not push him into her hull. (In the bay the original turns the speed about every tick: that is no crash)
    away(sh, ctl, o) {
      const m = this.m, D = m && m.alive ? door(m, sh, this.D) : null, n = ++this.climb, v = sh.speed * CS, H = this.hand(ctl, o, sh); if (!D || n > 260 || (v < 0 && n > 14) || D.far > 26) { this.climb = 0; this.state = ''; return; }
      const free = this.over || D.u + v * Math.sin(D.p) * 0.35 > 3.7 || D.s < -9, block = !free && D.s > -0.5 && Math.abs(D.t) < 4.8 && D.u > -3 && Math.abs(D.d) < 0.9; if (free && !this.over) this.over = n;
      if (Math.abs(H.x) > 0.5 || Math.abs(H.y) > 0.5) this.took = (this.took || 0) + 1; if (this.took > 5) { if (block && !ctl.brake) this.throttle(sh, v, Math.min(v, D.v * 0.9), ctl, false); else { this.climb = 0; this.state = ''; } return; }
      this.push(o, ctl, 0, clamp(((free ? 0.08 : 0.98) - D.p) * 2.4, -0.8, 1), 0.3); if (!ctl.brake) this.throttle(sh, v, n < 9 ? 2.6 : block ? D.v / Math.max(0.5, Math.cos(D.p)) * (D.s < 2.4 ? 0.8 : 1) : 12, ctl, false);
      if (free && (n - this.over > 34 || D.s < -3)) { this.climb = 0; this.state = ''; }
    }

    // ---- for whoever looks: where a frame is in the world now (cells), and which way it faces
    place(q, out, D) {
      D = D || this.D; out.x = D.x + D.bx * q.s + D.by * q.t; out.y = D.y + D.by * q.s - D.bx * q.t; out.z = D.z + q.u; out.h = D.a + q.d; out.p = q.p; out.r = q.r; return out;
    }
    // the next frame ahead, or the bay itself
    ahead(out) { const q = this.gates.find((e) => !e.done); return this.way ? this.place(q || { s: 0.2, t: 0, u: 0, d: 0, p: 0, r: 0 }, out) : null; }
  }
  const floor = (W, x, y) => W.meshHeight(x, y) / SF.STEPS_PER_CELL;
  Docking.door = door; Docking.plan = plan; Docking.pace = pace; Docking.GATES = GATES;
  SF.Docking = Docking;

  // ================================================================================================================
  // ---- the part of the page: frames of light in the world, lights that run towards the bay, notes, her voice, the words of the goal line
  if (!SF.addPart || !root.document) return;
  const MAX = 220, U = SF.CELL, FAR = [0.06, 0.50, 1.0], NEAR = [1.0, 0.46, 0.05], NOTE = [12, 9, 7, 4, 2, 0, -3, -5, -8, -10, -12];      // (A major pentatonic, down from the door)
  const mix = (a, b, k) => a + (b - a) * k, gold = (left) => { const k = clamp((9.6 - left) / 1.6, 0, 1); return k * k * (3 - 2 * k); }, pick = (a) => a[(Math.random() * a.length) | 0];
  const SAY = {
    way: ['COME IN. FLY THROUGH THE FRAMES.', 'WE SEE YOU. THE FRAMES LEAD YOU IN.', 'YOUR WAY IS LIT. COME HOME.'], wait: ['TOO CLOSE. LET US GO AHEAD, THEN FOLLOW.'], stray: ['NO HURRY. HERE IS A NEW WAY IN.', 'TRY AGAIN. THE FRAMES START WHERE YOU ARE.'],
    pull: ['WE HAVE YOU. YOU CAN LET GO.', 'WE HAVE YOU.'], free: ['AS YOU WISH. COME BACK WHEN YOU ARE READY.'], in: ['WELCOME BACK.', 'GOOD FLYING. WELCOME BACK.', 'WE ARE GLAD TO HAVE YOU BACK.'], start: ['YOUR SHIP IS READY.', 'READY WHEN YOU ARE.'],      // (a mission that begins in the bay)
    out: ['YOU ARE CLEAR. GOOD LUCK.', 'CLEAR OF THE BAY. FLY WELL.'],
  };
  const VS = /* glsl */`
    attribute vec2 aQuad; attribute vec4 aPos, aRight, aUp, aCol;      // middle + kind (0 a frame, 1 a dash of light); right x half width (a dash: along it x half length); up x half height (a dash: half thickness in x); colour + strength
    flat varying vec4 vCol; flat varying vec3 vSize; varying vec2 vP; varying float vZ;
    void main() {
      vec3 p; vCol = aCol;
      if (aPos.w < 0.5) { float w = length(aRight.xyz), h = length(aUp.xyz), pad = 1.6 + w * 0.16; vSize = vec3(w, h, 0.0); vP = aQuad * (vec2(w, h) + pad); p = aPos.xyz + aRight.xyz / w * vP.x + aUp.xyz / h * vP.y; }
      else { vec3 to = cameraPosition - aPos.xyz, s = normalize(cross(aRight.xyz, to)); float l = length(aRight.xyz), w = max(aUp.x, length(to) * 0.0014); vSize = vec3(l, w, 1.0); vP = aQuad * vec2(l + w * 5.0, w * 5.0); p = aPos.xyz + aRight.xyz / l * vP.x + s * vP.y; }
      vec4 v = viewMatrix * vec4(p, 1.0); vZ = -v.z; gl_Position = projectionMatrix * v;
    }`;
  const FS = /* glsl */`
    flat varying vec4 vCol; flat varying vec3 vSize; varying vec2 vP; varying float vZ;
    SOFT
    float box(vec2 p, vec2 s, float r) { vec2 q = abs(p) - s + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
    void main() {
      vec3 c; float a;
      if (vSize.z < 0.5) {                                             // a frame: one thin line, clean brackets round its corners, a breath of light inside
        float px = length(vec2(length(dFdx(vP)), length(dFdy(vP)))) * 0.7, m = min(vSize.x, vSize.y), r = m * 0.24, e = box(vP, vSize.xy, r), g = 0.15 + m * 0.03, o = box(vP, vSize.xy + g, r + g);
        vec2 q = abs(vP) - (vSize.xy + g - r - m * 0.42 - g); float k = smoothstep(-px, px, q.x) * smoothstep(-px, px, q.y), t = 0.055 + m * 0.017, l = 0.022 + m * 0.004;
        float line = smoothstep(l + px, l - px * 0.4, abs(e)) * min(1.0, (l + px * 0.3) / px * 0.9 + 0.35), corner = smoothstep(t + px, t - px * 0.4, abs(o)) * k, soft = smoothstep(-m * 0.5, m * 0.35, q.x) * smoothstep(-m * 0.5, m * 0.35, q.y), glow = exp(-abs(o) * 1.3) * soft * 0.34 + (e < 0.0 ? exp(e * 0.9) * 0.13 : exp(-e * 2.0) * 0.13);
        vec2 rim = 1.0 - (abs(vP) - vSize.xy) / (1.6 + vSize.x * 0.16); glow *= smoothstep(0.0, 0.9, min(rim.x, rim.y));      // it fades out before the card ends, or a straight edge stands in dark space
        c = vCol.rgb * (line * 1.25 + glow) + (vCol.rgb * 1.7 + 0.14) * corner; a = max(line * 0.6, corner * 0.92) + glow * 0.15;
      } else {                                                         // a dash
        float d = length(vec2(max(abs(vP.x) - vSize.x, 0.0), vP.y)) / vSize.y, q = smoothstep(1.35, 0.55, d), h = exp(-d * 0.9) * 0.45; c = vCol.rgb * (q * 1.9 + h) + q * 0.12; a = q * 0.9; }
      float s = vCol.a * softFade(vZ, 1.2) * smoothstep(2.5, 11.0, vZ); if (s * max(a, max(c.r, c.b)) < 0.003) discard; gl_FragColor = vec4(c * s, a * min(1.0, s));
    }`;

  class DockPart {
    constructor() { this.id = 'dock'; this.dock = new Docking(); this.list = []; this.lights = []; this.I = {}; this.E = {}; this.O = {}; this.B = {}; this.told = {}; this.time = 0; }
    on(app) { return !!(SF.aidOptions.dockHelp && app.game && app.game.mm && !app.game.battle && !app.watching && !app.attract && app.mode === 'flight'); }
    boot(app) { this.app = app; app.dock = this.dock; }
    map() { this.end0(); }
    start() { this.end0(); this.told = {}; }
    stop(app) { this.end0(); if (app.steer) app.steer.guide = null; }
    end0() { const K = this.dock, a = this.app; if (a && a.game) K.hold(a.game, false); K.reset(); this.list.length = this.lights.length = 0; if (a && a.audio) a.audio.loop('dockpull', 'dock.pull', false); if (this.mesh) this.mesh.visible = false; }
    steer(app, ctl) {
      if (!this.on(app)) { if (this.was) { this.was = false; this.end0(); app.steer.guide = null; } return; } this.was = true;
      this.dock.steer(app.game, ctl, { mouse: app.mouse, steer: app.steer, input: app.input, pad: app.pad });
    }
    // her voice: not the same thing twice in a row, and not after every small thing
    voice(kind, wait, gap) { const t = this.dock.t, w = this.told[kind]; if (w != null && t - w < gap) return; this.told[kind] = t; if (SF.orders && SF.orders.tell) SF.orders.tell('MOTHERSHIP', w == null ? SAY[kind][0] : pick(SAY[kind]), 'msg', wait); }
    tick(app) {
      const K = this.dock, A = app.audio; if (!this.was) return;
      for (const e of K.events) {
        if (e.type === 'gate') { const left = K.gates.filter((q) => !q.done).length; A.play('dock.gate', { rate: Math.pow(2, NOTE[Math.min(NOTE.length - 1, left)] / 12), db: -2 }); }
        else if (e.type === 'bend') this.lay(K, true); else if (e.type === 'way') { this.lay(K); if (!this.told.way) this.voice('way', 4, 900); else if (this.told.stray0) this.voice('stray', 4, 400); this.told.stray0 = 0; }
        else if (e.type === 'stray') { this.drop(); this.told.stray0 = 1; } else if (e.type === 'wait') this.voice('wait', 2, 500); else if (e.type === 'pull') this.voice('pull', 0, 300); else if (e.type === 'free') { this.drop(); this.voice('free', 2, 300); }
        else if (e.type === 'in') { this.drop(); this.voice(app.game.ticks < 100 ? 'start' : 'in', 12, 100); if (app.hints) app.hints.done('dock'); } else if (e.type === 'out') this.voice('out', 8, 100);
      }
      K.events.length = 0; if (!K.way && this.list.some((x) => !x.end)) this.drop();
      const M = app.game.mm; A.loop('dockpull', 'dock.pull', K.state === 'pull' || (M && M.dock.status === 1), { db: -3 });
    }
    // a way: its frames, and two rows of lights along its lower edges. When it bends, frames and lights with the same distance to the bay glide to
    // their new places
    lay(K, bend) {
      if (!bend) this.drop(); const old = this.list.filter((x) => !x.end), P = K.way.P, L = K.way.l, n = K.gates.length; let j = 0;
      K.gates.forEach((q, i) => { const x = old.find((e) => e.q.left === q.left && !e.q.done); if (x) { x.q = q; x.i = i; } else this.list.push({ q, i, c: Object.assign({}, q), t: -0.05 * (bend ? 0 : i), end: 0 }); }); for (const x of old) if (K.gates.indexOf(x.q) < 0 && !x.q.done) x.end = 1e-3;
      this.list.sort((a, b) => b.q.left - a.q.left);
      const at = (left, k) => { const l = L - left; while (j > 0 && P[j].l > l) j--; while (j < P.length - 2 && P[j + 1].l < l) j++; const a = P[j], b = P[j + 1], f = clamp((l - a.l) / Math.max(1e-6, b.l - a.l), 0, 1), w = 0.5 + Math.min(1.75, left * 0.056), h = 0.27 + Math.min(1.15, left * 0.043), e = Math.min(1, left / 6), d = a.d + wrapPi(b.d - a.d) * f; return { s: mix(a.s, b.s, f) + k * w * Math.sin(d), t: mix(a.t, b.t, f) * e - k * w * Math.cos(d), u: mix(a.u, b.u, f) * e - h, d: 0, p: 0, r: 0 }; };
      const N = Math.max(0, Math.floor((L - 1.5) / 0.8)), Q = this.lights; if (!bend) Q.length = 0; Q.length = Math.min(Q.length, N * 2);
      for (let i = 0; i < N; i++) for (let o = 0; o < 2; o++) { const left = 0.5 + i * 0.8, A = at(left, o * 2 - 1), B = at(left - 0.42, o * 2 - 1), q = Q[i * 2 + o]; if (q) { q.A = A; q.B = B; } else Q[i * 2 + o] = { left, a: Object.assign({}, A), b: Object.assign({}, B), A, B, t: -0.012 * i }; }
    }
    drop() { for (const x of this.list) if (!x.end) x.end = 1e-3; this.lights.length = 0; }

    // ---- the picture
    build() {
      const gfx = SF.gfx, g = this.geo = new THREE.InstancedBufferGeometry(), soft = { uDepth: gfx.fxDepth, uInvProj: gfx.fxInvProj, uRes: gfx.fxRes, uSoft: gfx.fxSoft }; g.setAttribute('aQuad', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1], 2)); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3));
      const at = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.at = [at('aPos'), at('aRight'), at('aUp'), at('aCol')]; g.instanceCount = 0;
      this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: gfx.sharedUniforms(soft), vertexShader: VS, fragmentShader: FS.replace('SOFT', SF.GLSL_SOFT), side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
      this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; gfx.fxScene.add(this.mesh);
    }
    frame(app, cam, dt) {
      const K = this.dock, m = K.m, run = this.list.length && m && m.alive && !(app.ui && app.ui.mapOpen) && !app.attract; if (!run) { if (this.mesh) this.mesh.visible = false; return; } if (!this.mesh) this.build();
      dt = Math.min(0.1, dt || 0); this.time += dt; const glide = 1 - Math.exp(-dt * 5), near = (c, q, keys) => { for (const n of keys) c[n] += (n === 'd' || n === 'p' || n === 'r' ? wrapPi(q[n] - c[n]) : q[n] - c[n]) * glide; }; const k = app._alpha == null ? 1 : clamp(app._alpha, 0, 1), I = this.I, E = this.E, O = this.O, B = this.B, [P, R, Up, C] = this.at.map((a) => a.array); let n = 0;
      // where she is in this picture, between two ticks
      I.rec = m.rec; I.speed = m.speed; for (const a of ['x', 'y', 'z']) I[a] = m['p' + a] == null ? m[a] : m['p' + a] + ((m[a] - m['p' + a]) | 0) * k; for (const a of ['xr', 'yr', 'zr']) I[a] = m['p' + a] == null ? m[a] : m['p' + a] + SF.rotDelta(m[a] - m['p' + a]) * k; if (!door(I, app.ship, E, K.held ? SF.rotToRad(K.held.a) : null)) return;
      const X = (x) => SF.sx(SF.unwrapNear(x, app.refX)), Y = (y) => SF.sz(SF.unwrapNear(y, app.refY)), col = (o, r, g, b, a) => { C[o] = r; C[o + 1] = g; C[o + 2] = b; C[o + 3] = a; };
      const next = this.list.find((x) => !x.end && !x.q.done), pull = K.state === 'pull'; let live = 0;
      for (const x of this.list) {
        const q = x.q, warm = gold(q.left); x.t += dt; near(x.c, q, 'studpr'); let a = clamp(x.t / 0.35, 0, 1), z = 1, hot = 0; if (x.end) x.end += dt; if (q.done && !x.gone) x.gone = 1e-3; if (x.gone) x.gone += dt;
        if (x.gone && q.done === 1) { const u = x.gone / 0.5; a *= Math.max(0, 1 - u) * 1.5; z = 1 + 0.30 * u; hot = 1 - u; } else if (x.gone) a *= Math.max(0, 1 - x.gone / 0.4) * 0.5; else if (x === next) a *= 1.0 + 0.30 * (0.5 + 0.5 * Math.sin(this.time * 7)); else a *= Math.max(0.34, 0.74 - 0.08 * Math.max(0, x.i - (next ? next.i : 0)));
        if (x.end) a *= Math.max(0, 1 - x.end / 0.35); if (a <= 0.004 || n >= MAX) continue; live++; const c = (i) => mix(mix(FAR[i], NEAR[i], warm), 1, hot * 0.7);
        K.place(x.c, O, E); SF.shipBasis(O.h, O.p, O.r, B); const o = 4 * n++, w = q.w * z * U, h = q.h * z * U; P[o] = X(O.x); P[o + 1] = SF.sy(O.z); P[o + 2] = Y(O.y); P[o + 3] = 0; R[o] = B.rx * w; R[o + 1] = B.ry * w; R[o + 2] = B.rz * w; Up[o] = B.ux * h; Up[o + 1] = B.uy * h; Up[o + 2] = B.uz * h; col(o, c(0), c(1), c(2), a);
      }
      if (!live) this.list.length = 0;
      for (const q of this.lights) {      // (a wave of light runs along them, into the bay)
        q.t += dt; near(q.a, q.A, 'stu'); near(q.b, q.B, 'stu'); const d = K.left - q.left, on = clamp(q.t / 0.5, 0, 1); if (d < 0.6 || d > 26 || n >= MAX) continue; const w = 0.5 + 0.5 * Math.cos(TAU * (q.left / 8 + this.time * 1.1)), b = (0.24 + 0.95 * Math.pow(w, 5)) * on * clamp((26 - d) / 10, 0, 1) * clamp((d - 0.6) / 1.5, 0, 1); if (b < 0.01) continue; const f = 1 - gold(q.left), o = 4 * n++;
        K.place(q.a, O, E); const x = X(O.x), y = SF.sy(O.z), z = Y(O.y); K.place(q.b, O, E); const x2 = X(O.x), y2 = SF.sy(O.z), z2 = Y(O.y); P[o] = (x + x2) / 2; P[o + 1] = (y + y2) / 2; P[o + 2] = (z + z2) / 2; P[o + 3] = 1; R[o] = (x2 - x) / 2; R[o + 1] = (y2 - y) / 2; R[o + 2] = (z2 - z) / 2; Up[o] = 0.075; Up[o + 1] = Up[o + 2] = 0;
        col(o, mix(NEAR[0], FAR[0], f), mix(NEAR[1], FAR[1], f), mix(NEAR[2], FAR[2], f), b); }
      this.geo.instanceCount = n; this.mesh.visible = n > 0; for (const a of this.at) { a.updateRange.count = n * 4; a.needsUpdate = true; }
    }

    // ---- the words. The display's own flat frames are off while these stand in the world (d.mission.approach.done)
    data(app, d) {
      const M = d.mission, K = this.dock, S = K.state, A = M && M.approach; if (A) A.next = null; if (!this.was || !M || !M.mother || !S) return;
      if (!A || S === 'in' || S === 'out') return; A.done = true; if (S === 'way') A.next = K.ahead(this.nx || (this.nx = {})); const far = Math.round(S === 'way' ? K.left : M.mother.dist) + ' CELLS';
      A.text = S === 'pull' ? 'SHE HAS YOU' : S === 'wait' ? 'WAIT' : far; M.sub = S === 'pull' ? 'SHE DRAWS YOU IN  \u00b7  LET GO' : S === 'wait' ? 'LET HER GO AHEAD  \u00b7  YOUR ENGINE WAITS' : S === 'way' ? far + '  \u00b7  ' + 'FLY THROUGH THE FRAMES' : far + '  \u00b7  FLY TO HER';
    }
  }
  SF.dockPart = SF.addPart(new DockPart());
})(typeof window !== 'undefined' ? window : globalThis);
