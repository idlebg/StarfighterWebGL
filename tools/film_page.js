// tools/film_page.js — what tools/film.js puts into the page of the game: a clock that is moved by hand, a sound card that keeps step with it, a camera
// roll, and a small kit to fly a shot. Nothing of the game is changed: it gets the same calls as from the browser, only the time between two of them is ours.
//
//   before({ sec, seed })   a script that runs before the page's own ones (page_driver.js, { before }): window.FILM
//   kit()                   a script for the page when it is ready: window.KIT, with the pilot of tests/pilot.js in it
//
// FILM.each(t) runs before every step of the game (25 a second), FILM.look(t) before every picture: that is where a shot is flown and the head is turned.
// The clock. requestAnimationFrame and performance.now belong to FILM once FILM.begin() was called: FILM.step(ms) moves the time on and calls everybody who waits
// for a picture, so a picture may take as long as it likes to draw and to save, and the film has no stutter. Math.random is a seeded one: a shot can be taken again.
// The sound. The page asks for an AudioContext and gets an OfflineAudioContext: it renders exactly as far as the film's clock has come, then it waits. What a
// picture shows and what is heard with it belong to the same moment, to 1.3 ms, and the sound is as exact as the file format, whatever the computer does meanwhile.
'use strict';
const fs = require('fs'), path = require('path');

const PAGE = function (SEC, SEED) {
  const RATE = 48000, BLOCK = 128, real = { raf: window.requestAnimationFrame.bind(window), now: performance.now.bind(performance) };
  const F = window.FILM = { on: false, t: 0, t0: 0, wait: new Map(), id: 1, real, each: null, look: null, log: [], n: 0, jobs: [] };
  try { if (!sessionStorage._film) { sessionStorage._film = 1; localStorage.clear(); } } catch (e) { /* no storage */ }      // (a new visitor: page_driver.js puts in what the shot wants)
  window.requestAnimationFrame = (f) => { const id = F.id++; F.wait.set(id, f); if (!F.on) real.raf((t) => { if (!F.on && F.wait.delete(id)) f(t); }); return id; };
  window.cancelAnimationFrame = (id) => { F.wait.delete(id); };
  performance.now = () => (F.on ? F.t : real.now());
  // three pairs of dice: one for the game, one for what is drawn, one for what is heard. So a flight that is not drawn, or has another mix, is the same flight with the same cameras
  const die = (s) => { let a = s >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  F.seed = (s) => { Math.random = die(s); F.ink = die(s + 1000); F.tone = die(s + 2000); }; F.seed(SEED); F.with = (dice, f) => { const m = Math.random; Math.random = dice; try { return f(); } finally { Math.random = m; } };

  const Off = window.OfflineAudioContext;
  window.AudioContext = window.webkitAudioContext = function () {
    const c = F.ac = new Off(2, Math.ceil(RATE * SEC), RATE); Object.defineProperty(c, 'state', { get: () => 'running' }); c.resume = c.close = () => Promise.resolve(); return c;      // (for the page it runs)
  };
  // the game itself waits for FILM.begin(): a flight that is taken a second time is the same flight from its first tick
  const hold = () => { const A = window.SF && window.SF.app, L = A && A.loop; if (!L) { real.raf(hold); return; } const tick = L.tick; F.tick = tick; L.tick = () => { if (F.on || !A.game || A.loading || A.attract) tick(); }; }; real.raf(hold);

  // the sound of the first s seconds is there when this comes back; what the page starts now begins at this very place
  F.sound = async (s) => {
    const c = F.ac, at = Math.round(s * RATE / BLOCK) * BLOCK / RATE; if (!c || at <= c.currentTime + 1e-6 || at >= SEC - 0.01) return;
    const p = c.suspend(at); if (!F.wave) F.wave = c.startRendering(); else Off.prototype.resume.call(c); await p;
  };
  // the sound card is ready when the measured ears are there (HRTF): the browser reads them when the first sound with a place is made. A sound that is rendered before
  // they have come waits for them, and sometimes for ever: so they are asked for early, and a short trial shows that they are there
  F.ears = async () => {
    const c = F.ac, wait = (ms) => new Promise((r) => setTimeout(r, ms)); if (!c) return false; const early = new PannerNode(c, { panningModel: 'HRTF' }); for (let n = 0; n < 6; n++) {
      await wait(2200 + 1000 * n); const t = new Off(2, 4800, RATE), o = t.createOscillator(), p = new PannerNode(t, { panningModel: 'HRTF', positionX: 3 }); o.connect(p); p.connect(t.destination); o.start(); if (await Promise.race([t.startRendering().then(() => true), wait(4000).then(() => false)])) return early.panningModel === 'HRTF';
    } throw new Error('the browser does not get its ears ready');
  };
  // from here on the time stands still until somebody moves it. (It begins at a round number: the rounding of the clock decides in which picture a step of the game falls)
  F.begin = () => {
    const A = window.SF.app, L = A.loop, tick = F.tick, G = window.SF.gfx, draw = G.render; F.t = F.t0 = 1e5 * Math.ceil(real.now() / 1e5); F.on = true; F.seed(SEED); L.last = F.t; L.acc = 0; A.holdRes = true;
    L.tick = () => { if (F.each) F.each(F.now()); tick(); if (F.after) F.after(F.now()); }; G.render = (...a) => { if (F.draws) F.with(F.ink, () => draw.apply(G, a)); }; F.draws = true; F.listen();
  };
  F.now = () => (F.t - F.t0) / 1000;
  F.step = async (ms) => { F.t += ms; await F.sound(F.now()); if (F.look) F.look(F.now()); const q = [...F.wait.values()]; F.wait.clear(); for (const f of q) try { f(F.t); } catch (e) { console.error(e); } };

  // the mix of the film: some sounds softer than in the game, some not to be heard (a whoop that says PULL UP belongs to somebody who flies). { 'wpn.laser': -3, 'warn.': -99 }: decibels, by the beginning of the name
  F.mix = {}; F.trim = (id) => { for (const k in F.mix) if (id.indexOf(k) === 0) return F.mix[k]; return 0; };
  // what is heard and what bursts, with its time: to find a good moment, and to check that sound and picture belong together
  F.listen = () => {
    const A = window.SF.app, M = A.audio.mixer, X = A.fx, V = new THREE.Vector3();
    if (M && !M._film) { M._film = true; const play = M.play; M.play = function (id, o) { const d = F.trim(id), v = F.with(F.tone, () => play.call(this, id, d ? Object.assign({}, o, { db: ((o && o.db) || 0) + d }) : o)); if (v && d > -60 && !(o && o.loop)) F.log.push({ t: F.now(), s: id, db: Math.round(20 * Math.log10(Math.max(1e-4, v.gain.gain.value || 1e-4))) }); return v; }; }
    if (X && !X._film) { X._film = true; for (const n of ['spawnExplosion', 'spawnFighterEnd', 'spawnShockwave', 'spawnMegaBomb', 'spawnPickup']) { const f = X[n]; X[n] = function (x, y, z, k, ...r) { const c = A.persp; V.set(x, y, z); const d = V.distanceTo(c.position) / 8; V.project(c); F.log.push({ t: F.now(), x: +V.x.toFixed(2), y: +V.y.toFixed(2), in: V.z < 1 && Math.abs(V.x) < 1 && Math.abs(V.y) < 1, d: +d.toFixed(1), k: typeof k === 'number' ? +k.toFixed(2) : 1, f: n.slice(5) }); return f.call(this, x, y, z, k, ...r); }; } }
  };

  // ---- the camera roll. o: { every (keep one picture of so many), w, h, type, q, to (where the pictures go), over (the display as well), near ([times, x, y]: only a part of the picture, which is drawn four times as fine as it is kept), name }
  F.canvases = () => { const W = innerWidth, H = innerHeight, pic = window.SF.app.renderer.domElement; return [...document.querySelectorAll('canvas')].filter((c) => { if (c === pic || !c.width) return false; const r = c.getBoundingClientRect(); return r.width > W * 0.95 && r.height > H * 0.95 && getComputedStyle(c).visibility !== 'hidden' && getComputedStyle(c).display !== 'none'; }); };
  F.keep = (o, n) => {                                  // in the same breath as the picture was drawn: afterwards the canvas of WebGL is empty
    const cv = new OffscreenCanvas(o.w, o.h), x = cv.getContext('2d', { alpha: false }); x.imageSmoothingQuality = 'high'; const P = window.SF.app.renderer.domElement, z = o.near ? 1 / o.near[0] : 1; x.drawImage(P, (P.width - P.width * z) * (o.near ? o.near[1] : 0), (P.height - P.height * z) * (o.near ? o.near[2] : 0), P.width * z, P.height * z, 0, 0, o.w, o.h); if (o.over) for (const c of F.canvases()) x.drawImage(c, 0, 0, o.w, o.h);
    const job = cv.convertToBlob({ type: o.type || 'image/png', quality: o.q }).then((b) => fetch(o.to + '/' + o.name + String(n).padStart(4, '0') + (o.type === 'image/jpeg' ? '.jpg' : '.png'), { method: 'POST', body: b })).then(() => { F.jobs.splice(F.jobs.indexOf(job), 1); }); F.jobs.push(job);
  };
  // n pictures of 1/30 s (o.fps: another rate), each made of `sub` smaller steps (the light of ULTRA gathers over many pictures); keep: null, nothing is saved; draws: false, only the game goes on
  F.roll = async (n, o) => {
    const sub = o.sub || 2, ms = 1000 / (o.fps || 30) / sub; F.draws = o.draws !== false; for (let i = 0; i < n; i++) {
      const kept = o.keep && F.n % (o.keep.every || 1) === 0; for (let s = 0; s < sub; s++) { if (o.draws === 'kept') F.draws = kept && s === sub - 1; await F.step(ms); }
      if (kept) { F.keep(o.keep, F.n / (o.keep.every || 1)); while (F.jobs.length > 5) await Promise.race(F.jobs); } if (o.keep) F.n++;
    } return F.now();
  };
  // the sound rings out for `tail` seconds, then all of it goes to `to`: 32 bit floats, left and right by turns, from second `from`
  F.wrap = async (from, tail, to) => {
    await Promise.all(F.jobs); const end = F.now() + tail; await F.sound(end); Off.prototype.resume.call(F.ac); const b = await F.wave, a = Math.round(from * RATE), z = Math.min(b.length, Math.round(end * RATE)), L = b.getChannelData(0), R = b.getChannelData(1), o = new Float32Array((z - a) * 2);
    for (let i = a, k = 0; i < z; i++) { o[k++] = L[i]; o[k++] = R[i]; } await fetch(to, { method: 'POST', body: o.buffer }); return (z - a) / RATE;
  };
};

// ---- to fly a shot: a ship with some levels, a place to begin at, a hand on the mouse and the throttle, the pilot who flies missions, places to look for
const KIT = function () {
  const SF = window.SF, A = SF.app, F = window.FILM, P24 = 16777216, D = Math.PI / 180, wrap = (d) => ((d + 128) % 256 + 256) % 256 - 128, near = (a) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
  const K = window.KIT = {
    land: (x, y) => Math.max(0, A.world.findHeight(SF.wrap(x), SF.wrap(y))) / 8,
    // the ship at a place: cells, heading and climb in degrees, speed in the game's own numbers (1700: a normal flight)
    put(x, y, z, h, p, v) {
      const s = A.ship, R = SF.ROT / 360; s.x = SF.wrap(x); s.y = SF.wrap(y); s.z = z; s.x_rot = Math.round((h || 0) * R) & SF.ROT_LIMIT; s.y_rot = Math.round((p || 0) * R) & SF.ROT_LIMIT; s.z_rot = 0; s.x_dir = s.x_rot; s.y_dir = s.y_rot; s.speed = v == null ? 1700 : v; s.savePrev();
      A.pose.reset(); A.pose.push(s); A.chase.reset(); A.steer.reset(s); if (A.mouse.on) A.mouse.align(s); A._v.hasPrev = false; SF.gfx.cut = true;
    },
    // out of the mothership's bay at once
    out() { const M = A.game.mm; if (M && M.dock.status !== 0) { M.dock.status = 0; M.dock.ship = null; M.docked = null; } if (A.game.combat.status.status === 'zoomin') A.game.combat.status.count = 0; },
    // the hand: where the nose should go (degrees), how much gas, what is pressed. It moves the aim as a mouse does, no faster than `turn` degrees a second
    h: null, p: null, gas: 1, stop: false, fire: false, weapon: null, turn: 120, keys: new Set(),
    hand() {
      const m = A.mouse, s = A.ship; if (!m.on) m.engage(s, true); const top = K.turn * D / 25, go = (v, w) => v + Math.max(-top, Math.min(top, near(w - v)));
      if (K.h != null) m.h = near(go(m.h, K.h * D)); if (K.p != null) m.p = Math.max(-1.35, Math.min(1.35, go(m.p, K.p * D))); const key = (c, on) => { if (on) K.keys.add(c); else K.keys.delete(c); };
      key('ShiftLeft', K.gas > 0.99 || (K.gas > 0 && (A.game.ticks % 25) / 25 < K.gas)); key('KeyX', K.stop); m.left = !!K.fire; if (K.weapon != null) A.ctrl.weapon = K.weapon;
    },
    // the way to a point: heading, climb (degrees), distance (cells)
    to(x, y, z) { const s = A.ship, dx = wrap(x - s.x), dy = wrap(y - s.y), dz = z - s.z, f = Math.hypot(dx, dy); return { h: Math.atan2(-dx, -dy) / D, p: Math.atan2(dz, f) / D, d: Math.hypot(f, dz), f }; },
    aim(x, y, z) { const q = K.to(x, y, z); K.h = q.h; K.p = q.p; return q; },
    // from point to point: [[x, y, z over the ground], ...]; the next one when it is nearer than r
    way(L, r) { let i = 0; return () => { while (i < L.length - 1 && K.to(L[i][0], L[i][1], K.land(L[i][0], L[i][1]) + L[i][2]).f < (r || 4)) i++; const q = L[i]; K.aim(q[0], q[1], K.land(q[0], q[1]) + q[2]); return i; }; },
    ships: (kind, side) => A.ships.items.filter((e) => e.alive && e.kind === kind && e.sdb && (side == null || e.sdb.side === side)).map((e) => ({ e, x: (e.x >>> 0) / P24, y: (e.y >>> 0) / P24, z: e.z / P24, d: K.to((e.x >>> 0) / P24, (e.y >>> 0) / P24, e.z / P24).d })).sort((a, b) => a.d - b.d),
  };
  const down = A.input.isDown.bind(A.input); A.input.isDown = (c) => K.keys.has(c) || down(c);
  for (const id of ['sf-hint', 'sf-prompt', 'footer', 'sf-fps', 'sf-idle']) { const e = document.getElementById(id); if (e) e.style.visibility = 'hidden'; }
  // the pilot of tests/pilot.js at the page's own controls. skill 0..2
  K.pilot = (skill, o) => {
    for (let i = 0; i < ((o && o.seed) || 0); i++) SF.rng.next();      // (another seed, another flight)
    const held = K.keys, W = K.fly = { SF, held, t: 0, bumped: false, get sh() { return A.ship; }, get P() { return A.proxy; }, get g() { return A.game; }, get M() { return A.game.mm; }, get w() { return A.world; }, get data() { return A.game.mm.data; }, get mouse() { return A.mouse; }, get status() { return A.game.combat.status.status; }, get dockHelp() { return A.dockHelp || null; } };
    const P = W.pilot = K.make(W, Object.assign({ hand: 'mouse', skill, wise: true }, o)); return () => { W.t++; if (W.status !== 'missioncompleted' && W.status !== 'gameover') { P.think(); if (W.weapon !== undefined) A.ctrl.weapon = W.weapon; } W.bumped = false; };
  };
};

// the pilot's class out of the file of the tests, for the page
function pilot() {
  const s = fs.readFileSync(path.join(__dirname, '../tests/pilot.js'), 'utf8'), from = s.indexOf('const SKILL') >= 0 ? s.indexOf('const SKILL') : s.indexOf('class Pilot'), src = s.slice(from, s.indexOf('module.exports'));
  return 'window.KIT.make=(()=>{const P24=16777216,TAU=Math.PI*2,D=Math.PI/180,wrap=(d)=>((d+128)%256+256)%256-128,wrapPi=(a)=>a-TAU*Math.floor((a+Math.PI)/TAU),clamp=(v,a,b)=>(v<a?a:v>b?b:v);' + src + ';return (F,o)=>new Pilot(F,o);})();';
}
const before = (o) => '(' + PAGE + ')(' + (o.sec || 60) + ',' + (o.seed || 1) + ')', kit = () => '(' + KIT + ')();' + pilot() + '1';
module.exports = { before, kit };
