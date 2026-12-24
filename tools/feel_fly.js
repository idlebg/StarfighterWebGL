// tools/feel_fly.js — somebody flies the real page and the tool looks at how it went: free flight through gates, low over the ground, a dogfight,
// a base, docking; with keys, with the mouse, with both; from behind and in the cockpit; CLASSIC and MODERN. What he wants is the head of
// tests/pilot.js, the hands are here: he sees 0.17 s late, his hand is quick but not at once, it shakes, a key is never shorter than a tap, and
// everything goes through the page's own key and mouse events.
//
//   node tools/feel_fly.js                          the whole list in node (feel_frames.js: the page's loop, steering and camera; a minute)
//   node tools/feel_fly.js --page ...               the same in the real page in made-up time (feel_page.js; slow, two pages at a time)
//   node tools/feel_fly.js --what fight,base --hand mouse --view cockpit --mode modern --seeds 3
//   node tools/feel_fly.js --root DIR               another copy of the game (before / after)
//   node tools/feel_fly.js --real [--film DIR]      the real page in real time on the graphics card, one after the other: real pictures, real delays, the page's own
//                                                   errors; --film: a picture every two seconds; --alone: nobody else draws meanwhile; --quality ultra, --size 1920x1080
//   node tools/feel_fly.js --json FILE
//
// The columns: gates: how far he passed them (cells); on: how far the nose was off the point it had to lie on, while he shot, degrees, and the
// share of that time within 2.5; hits / shots; touch: how often the ship touched the ground or a hull; view: how fast the picture turns
// (95 of 100 pictures, the fastest), tremble (the part of it that is no smooth turn, degrees / s, mean square), off: how far the nose stands from
// the middle of the picture (mean, most), lean: how much the horizon leans in the picture (mean, most).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { rig, seat } = require('./feel_page.js'), V = require('./feel_frames.js'), { rates, tremble, nose } = V, { open } = require('./page_driver.js');
const ROOT = path.join(__dirname, '..'), WHAT = ['free', 'low', 'fight', 'base', 'dock'], SPACE = ['level', 'loose', 'levelfight', 'spacefight'], HANDS = ['keys', 'mouse', 'both'], VIEWS = ['chase', 'cockpit'], MODES = ['classic', 'modern'];
const PLACE = { free: { map: 'EARTH1_E_11E_11' }, low: { map: 'EARTH1_E_11E_11' }, fight: { mission: 'E/1' }, base: { mission: 'T/2' }, dock: { mission: 'T/2' }, level: { map: 'BLANK_BLNKBLNK' }, loose: { map: 'BLANK_BLNKBLNK' }, levelfight: { mission: 'E/2' }, spacefight: { mission: 'E/2' } };
const TIME = { free: 45, low: 45, fight: 60, base: 90, dock: 60, level: 45, loose: 45, levelfight: 60, spacefight: 60 };

// ---- in the page
const head = () => { const s = fs.readFileSync(path.join(ROOT, 'tests/pilot.js'), 'utf8'), a = s.indexOf('const SKILL = ['), b = s.indexOf('module.exports'); return 'const P24 = 16777216, TAU = Math.PI * 2, D = Math.PI / 180, wrap = (d) => ((d + 128) % 256 + 256) % 256 - 128, wrapPi = (a) => a - TAU * Math.floor((a + Math.PI) / TAU), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);\n' + s.slice(a, b); };
function hands() {
  /* global Pilot, wrapPi, wrap, clamp, D */
  const SF = window.SF; let app = SF.app; const LEARNED = { now: { classic: [[40, 0.20], [60, 0.08], 0.17, 0.35], modern: [[62, 0.10], [50, 0.08]] }, before: { classic: [[31, 0.45], [60, 0.12], 0.5, 0.88], modern: [[52, 0.18], [50, 0.12]] } };
  const at = (L, t) => { let i = L.length - 1; while (i > 0 && L[i].t > t) i--; const a = L[i], b = L[i + 1]; if (!a) return null; if (!b || a.t > t) return a; const k = clamp((t - a.t) / (b.t - a.t || 1), 0, 1); return Object.assign({}, a, { h: a.h + wrapPi(b.h - a.h) * k, p: a.p + (b.p - a.p) * k }); };
  class Person extends Pilot {
    // o: { what, hand, seed, late, mode }
    constructor(o) {
      const F = { SF, held: { add() {}, delete() {} }, mouse: app.mouse, weapon: 0, bumped: false, o: {}, get g() { return app.game; }, get w() { return app.world; }, get sh() { return app.ship; }, get P() { return app.proxy; }, get M() { return app.game.mm || { dock: { status: 0 }, objective: () => ({ targets: 0, hidden: 0 }), entries: [] }; }, get data() { return app.game.mm.data; }, get t() { return app.game.ticks; }, get status() { return app.game.combat.status.status; } };
      super(F, { hand: 'page', skill: 1, seed: o.seed || 1 }); this.w = o; this.late = o.late || 170; this.wish = []; this.seen = []; this.down = {}; this.vx = this.vy = 0; this.cx = this.cy = 0; this.keyT = {}; this.now = 0; this.ready = false;
      // what he has learned about the ship with keys: the turn a key gives (degrees / s) and how slowly it comes and goes (s), for heading and climb
      this.knows = o.know || LEARNED[SF.CAM_FEEL ? 'now' : 'before'][o.mode] || LEARNED.now.classic; this.um = [0, 0]; this.own = []; this.S = { gates: [], nose: 0, on: 0, n: 0, hits: 0, shots: 0, kills: 0, touch: 0, docked: 0, tries: 0, notes: {}, zone: { far: 0, behind: 0, turning: 0, near: 0, on: 0, all: 0, cross: 0 } }; this.dead = new Set();
      const g = app.game, f = g.tick, me = this; g.tick = function () { const r = f.apply(this, arguments); me.count(); return r; };
      if (/^(free|low|level)$/.test(o.what)) this.lay(); else if (o.what === 'loose') this.layLoose();
    }
    // space has no ground to keep away from
    top(x, y, but) { return app.world.space ? -999 : super.top(x, y, but); }
    clear(p, h, low, but) { return app.world.space ? p : super.clear(p, h, low, but); }
    pullUp() { if (!app.world.space) super.pullUp(); }
    count() {
      const S = this.S, g = app.game; this.F.bumped = false; if (!this.ready || this.over) return; for (const e of g.combat.events) if (e.type === 'laserHit' && !e.player && e.owner === SF.PLAYER_REF) { S.hits++; if (e.ship && e.ship.shields <= 0 && !this.dead.has(e.ship)) { this.dead.add(e.ship); S.kills++; } }
      for (const e of g.lasers.events) if (e.type === 'object' && e.owner === SF.PLAYER_REF) S.hits++; for (const e of app.ship.events) { if (e.type === 'fire' && e.weapon === 0) S.shots++; if (e.type === 'dent' || e.type === 'ram' || e.type === 'bounce') S.touch++; } if (g.mm) for (const e of g.mm.events) if (e.type === 'bigBump') { S.touch++; this.F.bumped = true; } else if (e.type === 'dock' && e.state === 'fixed' && !S.docked) S.docked = this.now / 1000;
      if (this.tries) S.tries = this.tries.n; S.notes[this.note] = (S.notes[this.note] || 0) + 1;
    }
    // gates: a course with turns to both sides, up and down; low: just over the ground
    lay() {
      const low = this.w.what === 'low', s = app.ship, G = this.G = [], turn = [20, -45, 60, -30, -70, 40, 85, -25, -60, 30, 50, -80, 35], up = [2, -3, 4, 1, -4, 3, -2, 4, -3, -2, 3, 1, -2]; let x = s.x, y = s.y, z = s.z, h = SF.rotToRad(s.x_rot);
      for (let i = 0; i < 40; i++) { h += turn[i % turn.length] * D * (low ? 0.6 : 1); const l = i ? 17 : 22; x = SF.wrap(x - Math.sin(h) * l); y = SF.wrap(y - Math.cos(h) * l); if (low) { let g = -9; for (const a of [-0.8, 0, 0.8]) for (const b of [-0.8, 0, 0.8]) g = Math.max(g, this.top(x + a, y + b)); z = g + 1.3; } else z = Math.max(z + up[i % up.length], this.top(x, y) + 5); G.push({ x, y, z }); } this.gi = 0; this.gm = 99;
    }
    // a course without a horizon: every gate lies off to a side of the last way that goes round the compass, so it climbs, dives and stands on its head
    layLoose() {
      const s = app.ship, G = this.G = [], a = [25, 50, 35, 70, 30, 55, 80, 40, 60, 35, 75, 45]; let x = s.x, y = s.y, z = s.z, h = SF.rotToRad(s.x_rot), f = [-Math.sin(h), -Math.cos(h), 0], u = [0, 0, 1], turn = 0.4;
      const rot = (v, k, w) => { const c = Math.cos(w), n = Math.sin(w), d = (v[0] * k[0] + v[1] * k[1] + v[2] * k[2]) * (1 - c); return [v[0] * c + (k[1] * v[2] - k[2] * v[1]) * n + k[0] * d, v[1] * c + (k[2] * v[0] - k[0] * v[2]) * n + k[1] * d, v[2] * c + (k[0] * v[1] - k[1] * v[0]) * n + k[2] * d]; };
      for (let i = 0; i < 40; i++) { const k = rot(u, f, turn); f = rot(f, k, a[i % a.length] * D); u = rot(u, k, a[i % a.length] * D); turn += 1.1; const l = i ? 17 : 22; x = SF.wrap(x + f[0] * l); y = SF.wrap(y + f[1] * l); z += f[2] * l; G.push({ x, y, z }); } this.gi = 0; this.gm = 99;
    }
    gate() {
      const g = this.G[this.gi], q = this.to(g.x, g.y, g.z), a = this.at; this.note = 'gate'; this.gas = this.w.what === 'low' ? 0.55 : 0.8; this.stop = false; this.trigger = null; this.gm = Math.min(this.gm, q.d);
      if (this.off(q) > 82 && q.d < 9) { if (this.gi) this.S.gates.push(this.gm); this.gi++; this.gm = 99; return; }
      // close to a gate he already looks at the next one: he cuts the corner as anybody does
      this.h = q.h; this.p = this.w.what === 'low' ? this.clear(q.p, q.h, 0.75) : q.p; void a;
    }
    fight() {
      const E = this.foes().filter((e) => e.s.kind === 'fighter').sort((x, y) => (x.d + (x.onMe ? 0 : 12)) - (y.d + (y.onMe ? 0 : 12))); let e = E[0]; const old = E.find((q) => q.s === this.last); if (old && e && old.d < e.d + 9) e = old; this.last = e && e.s; this.stop = false; this.trigger = null; this.gas = 1;
      if (!e) { this.note = 'nobody'; this.h = this.at.h; this.p = this.clear(0.05, this.h); return; } this.note = 'fighter'; this.away = e.d; this.shoot(e);
    }
    // the head, once a tick
    think() {
      const s = this.F.status, w = this.w.what; if (this.over) return; if (s === 'missioncompleted' || s === 'gameover') { this.over = this.S.over = this.now / 1000; this.wish.push({ t: this.now, h: this.h, p: 0.05, gas: 0, stop: false, trigger: null }); return; } this.trigger = null; this.stop = false; this.gas = 1;
      if (s !== 'continue') { this.gas = 0; } else if (this.G) { this.gate(); if (w === 'low' || w === 'free') this.pullUp(); } else if (/fight/.test(w)) { this.fight(); this.pullUp(); } else if (w === 'dock') { this.dock(); this.pullUp(); } else { this.brain(); this.pullUp(); }
      // how well the nose lies on what he shoots at
      if (this.trigger !== null || this.near) { const o = this.off({ h: this.h, p: this.p }); this.S.n++; this.S.nose += o; if (o < 2.5) this.S.on++; } this.near = this.note === 'fighter' && this.last && this.trigger !== null;
      // what stops him in a fight: where the enemy he wants is, tick by tick (degrees from the nose to the point it has to lie on), and how often the nose runs past it by more than 3 degrees
      if (this.note === 'fighter' && this.last) { const Z = this.S.zone, a = this.at, o = this.off({ h: this.h, p: this.p }), d = this.away || 0, e = wrapPi(this.h - a.h) / D; Z.all++; Z[d > 30 ? 'far' : o > 60 ? 'behind' : o > 15 ? 'turning' : o > Math.atan(0.5 / Math.max(1, d)) / D + 2.7 ? 'near' : 'on']++; const g = Math.sign(e); if (g !== this.eg) { this.eg = g; this.em = false; } if (!this.em && Math.abs(e) > 3 && Math.abs(e) < 30) { this.em = true; Z.cross++; } } else this.eg = 0;
      this.wish.push({ t: this.now, h: this.h, p: this.p, gas: this.gas, stop: this.stop, trigger: this.trigger }); if (this.wish.length > 60) this.wish.shift();
    }
    key(code, on, send) { if (!!this.down[code] === !!on) return; this.down[code] = !!on; this.keyT[code] = this.now; send(on ? 'keydown' : 'keyup', { code }); }
    // the hand, once a picture. send(type, init): the page's own events
    move(t, dt, send) {
      this.now = t; this.ready = true; const q = app.pose.q, fx = -2 * (q.x * q.z + q.w * q.y), fy = -2 * (q.y * q.z - q.w * q.x), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)); this.seen.push({ t, h: Math.atan2(fx, -fz), p: Math.atan2(fy, Math.hypot(fx, fz)), f: [fx, fy, fz], c: app.eyeQ ? app.eyeQ() : null }); if (this.seen.length > 90) this.seen.shift();
      const w = at(this.wish, t - this.late); if (!w || dt <= 0) return; const b = at(this.wish, t - this.late - 80) || w, L = this.late / 1000, fl = (v) => clamp(v, -1.3, 1.3), gh = w.h + fl(wrapPi(w.h - b.h) / 0.08) * L * 0.75, gp = w.p + fl((w.p - b.p) / 0.08) * L * 0.75, c = this.w.hand;
      // FREE flight: right and up are where they are in the picture he sees; nothing is level there
      const loose = !!(app.steer && app.steer.free), old = at(this.seen, t - this.late), inPicture = (h, p, k) => { const d = [Math.sin(h) * Math.cos(p), Math.sin(p), -Math.cos(h) * Math.cos(p)], q = old.c, ax = (i) => { const [X, Y, Z, W] = q; return i === 0 ? [1 - 2 * (Y * Y + Z * Z), 2 * (X * Y + W * Z), 2 * (X * Z - W * Y)] : i === 1 ? [2 * (X * Y - W * Z), 1 - 2 * (X * X + Z * Z), 2 * (Y * Z + W * X)] : [-2 * (X * Z + W * Y), -2 * (Y * Z - W * X), -(1 - 2 * (X * X + Y * Y))]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], o = (v) => [dot(v, ax(0)), dot(v, ax(1)), dot(v, ax(2))], g = o(d), n0 = o(k); return [wrapPi(Math.atan2(g[0], g[2]) - Math.atan2(n0[0], n0[2])), Math.atan2(g[1], Math.hypot(g[0], g[2])) - Math.atan2(n0[1], Math.hypot(n0[0], n0[2])), Math.atan2(g[0], g[1]), Math.acos(clamp(dot(d, k), -1, 1))]; };
      const j = Math.exp(-dt / 0.4), n = 1.0 * D * Math.sqrt(1 - j * j); this.sx = this.sx * j + this.gauss() * n; this.sy = this.sy * j + this.gauss() * n;
      if (c !== 'keys') {
        // his eye is on the ring, and he knows where his hand has put it. Quick on a long way, careful on the last bit
        const M = app.mouse, E = loose ? inPicture(gh + this.sx, gp + this.sy, [Math.sin(M.h) * Math.cos(M.p), Math.sin(M.p), -Math.cos(M.h) * Math.cos(M.p)]) : [wrapPi(gh + this.sx - M.h), gp + this.sy - M.p], eh = E[0], ep = E[1], l = Math.hypot(eh, ep) || 1e-6, v = Math.min(l * 7.5, 200 * D), e = Math.exp(-dt / 0.05); this.vx = this.vx * e + eh / l * v * (1 - e); this.vy = this.vy * e + ep / l * v * (1 - e);
        const k = 0.0019 * (M.sens || 1); this.cx += this.vx * dt * (loose ? 1 : Math.max(0.35, Math.cos(M.p))) / k; this.cy += -this.vy * dt / k; const dx = Math.trunc(this.cx), dy = Math.trunc(this.cy); this.cx -= dx; this.cy -= dy; if (dx || dy) send('mousemove', { movementX: dx, movementY: dy, clientX: 640, clientY: 360 });
      }
      const K = this.knows, sum = [0, 0]; const roll = loose && this.w.mode === 'classic'; const G = SF.STEER_FEEL && SF.STEER_FEEL[this.w.mode], long = (t - Math.max(this.keyT.KeyD || 0, this.keyT.KeyA || 0)) / 1000, sm = clamp((long - 0.16 - (G && G.after || 0)) / (G && G.within || 1), 0, 1), stiff = !G || !G.long || loose && this.w.mode === 'classic' ? 1 : 1 + (G.long - 1) * sm * sm * (3 - 2 * sm); for (const [i, a, b] of [[0, roll ? 'KeyE' : 'KeyD', roll ? 'KeyQ' : 'KeyA'], [1, 'KeyS', 'KeyW']]) this.um[i] += ((this.down[a] ? 1 : this.down[b] ? -1 : 0) * (roll && !i ? 22 : K[i][0] * (i ? 1 : stiff)) - this.um[i]) * (1 - Math.exp(-dt / K[i][1])); const lean = clamp(Math.abs(this.um[0]) / K[0][0], 0, 1), pr = this.w.mode !== 'classic' || roll ? 0 : Math.sign(this.um[0]) * lean * (this.pulling ? K[1][0] * 0.88 : this.um[1] < 0 ? this.um[1] * K[3] : 0); this.own.push([t, (this.um[0] + pr) * dt, this.um[1] * dt * (this.pulling && !roll ? 1 - (1 - K[2]) * lean : 1), (this.ur = roll ? (this.ur || 0) + ((this.down.KeyD ? 150 : this.down.KeyA ? -150 : 0) - (this.ur || 0)) * (1 - Math.exp(-dt / 0.1)) : 0) * dt]); while (this.own[0][0] <= t - this.late) this.own.shift(); sum[2] = 0; for (const q of this.own) { sum[0] += q[1]; sum[1] += q[2]; sum[2] += q[3]; }
      if (c !== 'mouse') {
        // he sees late, but he knows what his fingers have just done and what the ship makes of it
        const a = at(this.seen, t - this.late), go = (e, plus, minus, wide, off) => { const was = this.down[plus] ? 1 : this.down[minus] ? -1 : 0, held = t - Math.max(this.keyT[plus] || 0, this.keyT[minus] || 0); let to = Math.abs(e) > (was && Math.sign(e) === was ? off : wide) ? Math.sign(e) : 0; if (was && to !== was && held < 55) to = was; this.key(plus, to > 0, send); this.key(minus, to < 0, send); };
        const E = loose ? inPicture(gh + this.sx, gp + this.sy, a.f) : [wrapPi(gh + this.sx - a.h), gp + this.sy - a.p], eh = E[0] / D - sum[0] - this.um[0] * K[0][1], ep = E[1] / D - sum[1] - this.um[1] * K[1][1];
        if (roll) {                                       // a goal far off: roll until it stands above, and pull; near it: rudder and nose
          const far = E[3] / D > (this.far ? 9 : 16), er = ((E[2] / D - sum[2] - this.ur * 0.08 + 540) % 360) - 180; this.far = far; if (c === 'both') { go(far && Math.abs(er) > 60 ? er : 0, 'KeyD', 'KeyA', 14, 6); } else if (far) { go(er, 'KeyD', 'KeyA', 14, 5); this.key('KeyE', false, send); this.key('KeyQ', false, send); this.key('KeyW', false, send); this.key('KeyS', Math.abs(er) < 40, send); } else { go(0, 'KeyD', 'KeyA', 1, 0); go(eh, 'KeyE', 'KeyQ', 1.8, 0); go(ep, 'KeyS', 'KeyW', 1.8, 0); }
        } else if (c === 'both') go(eh, 'KeyD', 'KeyA', 16, 6); else {
          // CLASSIC as in 1995: the lean alone turns slowly; whoever wants round fast leans and pulls, and lets the nose down again after it
          go(eh, 'KeyD', 'KeyA', 1.8, 0); const big = this.w.mode === 'classic' && !this.w.flat && Math.abs(eh) > (this.pulling ? 12 : 24) && ep > (this.pulling ? -36 : -26) * (1 - K[2]) + 4 && lean > 0.7 && Math.sign(eh) === Math.sign(this.um[0]); this.pulling = big;
          if (big) { this.key('KeyW', false, send); this.key('KeyS', true, send); } else if (this.w.mode === 'classic' && lean > 0.5 && Math.abs(eh) > 12 && ep < 0 && ep > -20 * K[3]) { this.key('KeyS', false, send); this.key('KeyW', false, send); } else go(ep, 'KeyS', 'KeyW', 1.8, 0);      // (W in a lean pushes out of the turn)
        }
      }
      this.key('ShiftLeft', w.gas > 0.99 || (w.gas > 0 && (t % 700) / 700 < w.gas), send); this.key('KeyX', w.stop, send); if (w.trigger > 0) app.ctrl.weapon = w.trigger; this.key('Space', w.trigger > 0, send); this.key('KeyF', w.trigger === 0, send);
    }
  }
  // made-up time: feel_page.js calls before every tick and after every picture. Real time: a part of the page
  window.__person = function (o, R) {
    app = SF.app; if (!app.eyeQ) app.eyeQ = () => { const c = (app.persp || app.camera).quaternion; return [c.x, c.y, c.z, c.w]; }; const me = window.__me = new Person(o); let last = null;
    if (o.real) {
      const send = (type, init) => (/^key/.test(type) ? window : document).dispatchEvent(new (/^key/.test(type) ? KeyboardEvent : MouseEvent)(type, Object.assign({ bubbles: true, cancelable: true }, init))), rows = window.__rows = []; let page = null;      // (the page's own clock: what the camera reckoned with)
      SF.parts = SF.parts.filter((p) => p.id !== 'person'); SF.addPart({ id: 'person', tick() { me.think(); }, view(a, c, dt) { const t = performance.now(), p = app.pose, X = app._v.pos; if (last !== null) me.move(t, (t - last) / 1000, send); last = t; page = page === null ? t : page + dt * 1000; if (dt > 0) rows.push([page, X.x, X.y, X.z, p.q.x, p.q.y, p.q.z, p.q.w, c.position.x, c.position.y, c.position.z, c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w, c.fov]); void a; void dt; } }); return;
    }
    R = R || window.__rig; R.before = () => me.think(); R.each = (t, T0, ev) => { me.move(t, last === null ? 0 : (t - last) / 1000, (type, init) => ev(type, init, T0 + t + 1, /^key/.test(type) ? window : window.document)); last = t; };
  };
  window.__done = () => { const m = window.__me, S = m.S, o = app.game.mm ? app.game.mm.objective() : null; return Object.assign({ left: o ? o.targets + (o.hidden || 0) : null, status: app.game.combat.status.status, note: m.note, errors: Object.keys(SF.partErrors || {}) }, S); };
}

// ---- what one sees in the rows
function look(rows) {
  const v = rates(rows, 'cq').map((q) => Math.hypot(...q)).sort((a, b) => a - b), T = tremble(rows, 'cq'); let off = 0, most = 0, lean = 0, tilt = 0; for (const q of rows) { const a = nose(q.q, q.cq), l = Math.abs(q.cR); off += a; most = Math.max(most, a); lean += l; tilt = Math.max(tilt, l); }
  return { p95: v[Math.floor(v.length * 0.95)], top: v[v.length - 1], rms: T.rms, off: off / rows.length, most, lean: lean / rows.length, tilt };
}
// what he flew himself: until the bay takes him or the mission is over
const flown = (rows, s) => { const t = Math.min(s.docked ? s.docked * 1000 - 700 : 1e9, s.over ? s.over * 1000 : 1e9); return rows.filter((q) => q.t < t); };
const setupOf = (o) => `(SF, app) => { if (SF.spaceOptions) SF.spaceOptions.spaceLevel = ${/^level/.test(o.what)}; ${o.what === 'dock' ? 'for (const e of app.ships.items) if (e.kind === "fighter" && e !== app.proxy) e.alive = false;' : /fight/.test(o.what) ? '(' + alone + ')(app.game);' : ''} SF.rng.seed ? SF.rng.seed(${11 + o.seed * 7}, ${22 + o.seed * 13}) : 0; window.__person(${JSON.stringify(o)}); }`;
function begin(o) { const r = { mode: o.mode, view: o.view, mouse: o.hand !== 'keys', hz: 60, ms: (o.ms || TIME[o.what] * 1000), speed: 1000, guns: /fight|base/.test(o.what), warm: 120, setup: setupOf(o) }; if (/^(free|level|loose)$/.test(o.what)) Object.assign(r, { x: 128, y: 128, h: 90, up: 14 }); else if (o.what === 'low') Object.assign(r, { x: 128, y: 128, h: 90, up: 3 }); else Object.assign(r, { x: null, y: null, stay: true }); return r; }

// a fight is his alone for the whole minute: friends shoot E/2 empty in half of it, and one crash ends the mission. So they stay away, and he cannot be shot down
const alone = (g) => { g.ship.god = true; for (const e of g.ships.items) if (e !== g.proxy && e.sdb && e.sdb.side === 1) e.alive = false; };
// in node: his ship, the mission, the enemies and the page's loop up to the camera (feel_frames.js). A flight costs a second or two
const games = new Map();
function flyNode(o, root) {
  const P = PLACE[o.what], key = root || ''; let SF = games.get(key);
  if (!SF) { SF = V.boot(root, { missions: Object.values(PLACE).map((q) => q.mission).filter((id) => id && fs.existsSync(path.join(root || ROOT, 'demo/maps')) && (id !== 'E/2' || fs.existsSync(path.join(root || ROOT, 'demo/maps/BLANK_BLNKBLNK.js')))), maps: Object.values(PLACE).map((q) => q.map).filter((m) => m && fs.existsSync(path.join(root || ROOT, 'demo/maps/' + m + '.js'))) }); games.set(key, SF); SF.app = {}; for (const k in o.set || {}) { const [m, w] = k.split('.'); SF.STEER_FEEL[m][w] = /^(k|on|off|inner|lead)/.test(w) ? o.set[k] : o.set[k] * Math.PI / 180; } vm.runInContext('(function(){' + head() + '\n(' + hands + ')(); })()', SF.ctx); }
  const b = begin(o), R = {}, f = V.flight(SF, { mode: o.mode, view: o.view, mouse: b.mouse, mission: P.mission, map: P.map, seed: o.seed, speed: b.speed, x: b.x, y: b.y, h: b.h, up: b.up, before: () => R.before && R.before() }); SF.app = f.app;
  if (SF.spaceOptions) SF.spaceOptions.spaceLevel = /^level/.test(o.what);
  if (o.what === 'dock') for (const e of f.game.ships.items) if (e.kind === 'fighter' && e !== f.game.proxy) e.alive = false; if (/fight/.test(o.what)) alone(f.game); SF.ctx.__person(o, R);
  f.each = (g, t) => { if (t >= 0) R.each(t, 0, (type, i, T) => (type === 'mousemove' ? f.mouse.move(i.movementX, i.movementY, f.ctrl.invertPitch) : f.send(type, i.code, T))); };
  const rows = f.run({ hz: 60, ms: b.ms, warm: 120 }), s = JSON.parse(JSON.stringify(SF.ctx.__done())); return Object.assign({ o }, s, look(flown(rows, s)), { page: [] });
}
// in the page, in made-up time
async function flyPage(list, a) {
  const out = [], jobs = list.slice(), done = async () => {
    const pages = {}; for (;;) { const o = jobs.shift(); if (!o) break; const where = PLACE[o.what], k = JSON.stringify(where), again = !!where.mission && !!pages[k]; let R = pages[k];
      try { if (again) await R.page.eval('__rig.again(' + JSON.stringify(where.mission) + ')'); if (!R) { for (const q in pages) { await pages[q].close(); delete pages[q]; } R = pages[k] = await rig(Object.assign({ root: a.root || ROOT, fighters: false }, where)); await R.page.eval('(function(){' + head() + '\n(' + hands + ')(); })()'); }
        const rows = await R.run(begin(o)), s = await R.page.eval('__done()'), r = Object.assign({ o }, s, look(flown(rows, s)), { page: R.errors.slice() }); out.push(r); if (a.tell) a.tell(r); } catch (e) { const r = { o, error: String(e && e.stack || e).slice(0, 400) }; out.push(r); if (a.tell) a.tell(r); } }
    for (const k in pages) await pages[k].close();
  };
  await Promise.all(Array.from({ length: Math.min(2, a.pages || 2) }, done)); return out;
}
// the real page in real time, on the graphics card: the proof that all the others are right, and the only one that knows how evenly the pictures come. Every flight is a page of its own.
// pictures: how many, the middle distance, 99 of 100, the longest (ms), how many came more than half a picture late, and when the longest came (seconds into the flight). tremble is what
// is uneven beside that: every picture taken at its own moment
async function flyReal(o, a) {
  const P = PLACE[o.what], up = await seat(), p = await open((P.mission ? '?mission=' + P.mission : '?map=' + P.map) + '&quality=' + (a.quality || 'high'), { file: true, root: a.root || ROOT, size: a.size || [1280, 720], alone: !!a.alone, storage: { 'idleStarF.options': JSON.stringify({ v: 2, gameplay: o.mode, fighters: false, god: true, godMission: true, sound: false }), 'idleStarF.hints': '{"thrust":true,"view":true}' } }), shots = [];
  try {
    await p.until('!!(window.SF && SF.app && SF.app.ship && !SF.app.loading && SF.app.loop.ticks > 4)', 180000); const b = begin(o), s0 = b.stay ? '' : `s.x = ${b.x}; s.y = ${b.y}; s.z = app.world.space ? 10 : app.world.findHeight(s.x, s.y) / 8 + ${b.up}; s.x_rot = s.x_dir = SF.ROT / 4; s.speed = ${b.speed}; s.calcVelocity(); s.savePrev(); app.pose.reset(); app.steer.reset(s); app.chase.reset();`;
    if (P.mission) await p.until('SF.app.game.combat.status.status === "continue"', 20000);
    await p.eval('(function(){' + head() + '\n(' + hands + ')(); })(); (() => { const SF = window.SF, app = SF.app, s = app.ship; app.api.setView(' + JSON.stringify(o.view) + '); ' + s0 + (o.hand === 'keys' ? ' app.mouse.release();' : ' app.mouse.engage(s, true);') + ' (' + setupOf(Object.assign({ real: true }, o)) + ')(SF, app); })()');
    const T = b.ms, t0 = Date.now(); while (Date.now() - t0 < T) { await p.wait(Math.min(a.film ? 2000 : 5000, T - (Date.now() - t0))); if (a.film) shots.push(await p.shot(path.join(a.film, [o.what, o.mode, o.hand, o.view, String(Math.round((Date.now() - t0) / 1000)).padStart(3, '0')].join('_') + '.jpg'))); if (await p.eval('!!(window.__me && (__me.over || __me.S.docked && __me.now / 1000 > __me.S.docked + 4))')) break; }
    const rows = (await p.eval('__rows')).map((r) => { const q = [r[4], r[5], r[6], r[7]], cq = [r[11], r[12], r[13], r[14]], f = V.Q.fwd(cq), g = V.Q.right(cq); return { t: r[0], q, cq, cR: -Math.asin(Math.max(-1, Math.min(1, g[1] / Math.max(1e-6, Math.sqrt(1 - f[1] * f[1]))))) * V.DEG }; }).slice(30), s = await p.eval('__done()'), own = flown(rows, s), gap = rows.slice(1).map((r, i) => r.t - rows[i].t), l = gap.slice().sort((x, y) => x - y), mid = l[l.length >> 1];
    const slow = gap.map((g, i) => [g, (rows[i + 1].t - rows[0].t) / 1000]).filter((q) => q[0] > mid * 1.5).sort((x, y) => y[0] - x[0]).slice(0, 5).map((q) => q[0].toFixed(0) + ' at ' + q[1].toFixed(1));
    return Object.assign({ o }, s, look(own.length > 60 ? own : rows), { page: p.errors.slice(), pictures: rows.length, gap: mid, late: l[Math.floor(l.length * 0.99)], longest: l[l.length - 1], missed: gap.filter((g) => g > mid * 1.5).length, slow, films: shots });
  } finally { await Promise.race([p.close(), new Promise((r) => setTimeout(r, 5000))]); up(); }
}
const n = (v, d) => (v == null || !isFinite(v) ? '-' : v.toFixed(d == null ? 1 : d));
function line(r) {
  const o = r.o, id = [o.what.padEnd(10), o.mode.padEnd(7), o.hand.padEnd(5), o.view.padEnd(7)].join(' '); if (r.error) return id + ' ' + r.error;
  const g = r.gates.slice().sort((a, b) => a - b), how = /^(free|low|level|loose)$/.test(o.what) ? 'gates ' + g.length + ', ' + n(g[g.length >> 1], 2) + ' (worst ' + n(g[g.length - 1], 1) + ')' : o.what === 'dock' ? (r.docked ? 'in the bay after ' + n(r.docked, 0) + ' s' : 'not docked (' + r.note + ')') + ', try ' + r.tries : (/fight/.test(o.what) ? r.kills + ' down, ' : (r.over ? 'done after ' + n(r.over, 0) + ' s, ' : 'left ' + r.left + ' (' + r.note + '), ')) + 'hits ' + r.hits + ' / ' + r.shots + ', nose ' + n(r.n ? r.nose / r.n : null) + ', on it ' + n(100 * r.on / Math.max(1, r.n), 0) + ' %';
  return id + ' ' + how.padEnd(52) + ' touch ' + r.touch + ' | view ' + n(r.p95, 0) + ' (' + n(r.top, 0) + ') tremble ' + n(r.rms, 2) + ' off ' + n(r.off) + ' (' + n(r.most, 0) + ') lean ' + n(r.lean, 0) + ' (' + n(r.tilt, 0) + ')' + (r.pictures ? ' | ' + r.pictures + ' pictures, ' + n(r.gap) + ' ms, 99 % ' + n(r.late) + ', longest ' + n(r.longest, 0) + ', late ' + r.missed + (r.slow && r.slow.length ? ' (' + r.slow.join(', ') + ')' : '') : '') + (r.errors.length || r.page.length ? ' ERRORS ' + r.errors.concat(r.page).join(' | ').slice(0, 300) : '');
}
module.exports = { flyNode, flyPage, flyReal, line, look, head, hands, begin, setupOf, PLACE, TIME, WHAT, HANDS, VIEWS, MODES };

if (require.main === module) (async () => {
  const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : A[i + 1]; }, pick = (k, all) => (opt(k) ? opt(k).split(',') : all), seeds = +opt('seeds', 1), list = [];
  for (const what of pick('what', A.includes('--space') ? SPACE : WHAT)) for (const mode of pick('mode', MODES)) for (const hand of pick('hand', HANDS)) for (const view of pick('view', VIEWS)) for (let seed = 1; seed <= seeds; seed++) list.push({ what, mode, hand, view, seed, ms: opt('ms') ? +opt('ms') : undefined });
  let out = []; const tell = (r) => { console.log(line(r)); };
  if (A.includes('--page')) out = await flyPage(list, { root: opt('root'), pages: +opt('pages', 2), tell }); else if (A.includes('--real')) for (const o of list) { let r; try { r = await flyReal(o, { root: opt('root'), film: opt('film'), alone: A.includes('--alone'), quality: opt('quality'), size: opt('size') ? opt('size').split('x').map(Number) : null }); } catch (e) { r = { o, error: String(e && e.stack || e).slice(0, 500) }; } out.push(r); tell(r); } else for (const o of list) { let r; try { r = flyNode(o, opt('root')); } catch (e) { r = { o, error: String(e && e.stack || e).slice(0, 500) }; } out.push(r); tell(r); }
  if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(out)); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
