// sf_menu_stage.js — what stands behind the menu (invented; T-068): the pilot's own ship in calm flight over the world that belongs to the page, and
// how much light the picture keeps where text lies over it. View only: no tick runs, nothing here touches a game.
//   SF.stage.perf, thrust             the ship on the stage: its levels (sf_ship_view.js draws them), null while somebody flies
//   SF.stage.look(app, camera, dt)    once a picture while app.attract (sf_main.js): moves the ship and the camera -> { x, y }, the place in cells
//   SF.stage.place(ship)              the ship's mesh at its place
//   SF.stage.light(app, dt)           the menu's darkness (uShade, sf_post.js): it is taken from the light, not laid over the picture, so the sun still glows
//   SF.stage.world(app)               the world of the page: the next mission's behind the title, the mission's own behind its briefing (with its ships, so LAUNCH finds all of it ready),
//                                     the chosen map with its hour and weather behind FREE ROAM. It changes when the hand has rested a moment, under a soft fade
(function (root) {
  'use strict';
  const SF = root.SF, PI = Math.PI, C = SF.CELL, clamp = SF.clamp, TAU = PI * 2;
  const calm = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  // how much light is left: on the right, at the left edge, how far the dark reaches (0..1 of the width), what top and bottom lose
  const LIGHT = { off: [1, 1, 0.6, 0], title: [1, 0.09, 0.64, 0.40], first: [0.36, 0.30, 0.6, 0.45], free: [1, 0.08, 0.60, 0.40], ship: [1, 0.24, 0.55, 0.30], pause: [0.50, 0.10, 0.62, 0.40], debrief: [0.50, 0.50, 0.5, 0.40], page: [0.12, 0.10, 0.7, 0.20] };
  // where the ship stands in the picture (-1..1), how far the camera is (units), by page
  const SPOT = { title: [0.40, 0.20, 7.6], free: [0.34, 0.24, 8.4], first: [0.70, 0.74, 9], page: [0.42, 0.20, 9.5] };
  const REST = 650, STAY = 6000, SLOW = 6000;            // ms without a key before the world changes; how long the title still shows the land one has just flown over; a computer that needs longer than SLOW for a change keeps the title's world
  const V = (x, y, z) => new THREE.Vector3(x, y, z), ease = (v, w, k) => v + (w - v) * k;

  const S = SF.stage = {
    perf: null, thrust: 0.55, LIGHT, track: null, busy: false, flown: false, cost: 0, now: null, pos: V(), quat: new THREE.Quaternion(), spot: SPOT.title.slice(), shade: null,

    // a closed track round and across the busiest part of the map
    lay(W) {
      const n = new Uint16Array(64), P = W.poly; let best = 0; for (let g = 0; g < 16384; g++) if (P[g] > 0 && P[g] < 60) { const k = ((g >> 11) << 3) | ((g & 127) >> 4); if (++n[k] > n[best]) best = k; }
      // the highest point of what stands on every object cell, in cells over the floor (its collision boxes, a little more for masts)
      const D = SF.gfxFor(W), roof = new Float32Array(16384), tall = {}; if (D && !W.space) for (let g = 0; g < 16384; g++) { const t = P[g]; if (!(t > 0 && t < 60)) continue; if (tall[t] === undefined) { const b = (D.statics[t] || {}).boxes || []; tall[t] = b.reduce((m, q) => Math.max(m, q[9]), 0) / 16777216 + 0.4; } roof[g] = Math.max(0, W.h((g & 127) * 2, (g >> 7) * 2) - 17) / 8 + tall[t]; }
      return { world: W, roof, cx: ((best & 7) * 16 + 8) * 2, cy: ((best >> 3) * 16 + 8) * 2, a: 0.6, t: 0, z: null, h: 0, bank: 0, climb: 0 };
    },
    // how high one has to be at (x, y) to be clear of the land and the houses round there, in cells
    clear(A, x, y) { const W = A.world; let z = W.findHeight(x, y) / 8 + 2.4; const X = Math.round(x / 2), Y = Math.round(y / 2); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = A.roof[((Y + j & 127) << 7) | (X + i & 127)]; if (q && q + 1.25 > z) z = q + 1.25; } return z; },
    look(app, cam, dt) {
      const W = app.world, A = this.track && this.track.world === W ? this.track : (this.track = this.lay(W)), F = app.front, first = A.z == null; if (calm.matches) dt = 0; dt = Math.min(dt || 0, 0.1);
      const px = (a) => A.cx + 27 * Math.sin(a) + 7 * Math.sin(2 * a + 0.8), py = (a) => A.cy + 24 * Math.cos(a) + 6 * Math.sin(3 * a), dir = (a) => { const e = 0.01, x = px(a + e) - px(a - e), y = py(a + e) - py(a - e); return [Math.atan2(-x, -y), Math.hypot(x, y) / (2 * e)]; };
      const [h, per] = dir(A.a), v = 3.0, da = v / Math.max(8, per), [h2] = dir(A.a + da * 0.5); A.a += dt * da; A.t += dt;
      // as low as the next twelve cells allow; up in good time, down slowly
      let top = 3.2; for (let k = -1; k < 11; k++) top = Math.max(top, this.clear(A, px(A.a + k * 0.045), py(A.a + k * 0.045)));
      const z = W.space ? 0 : top, was = first ? z : A.z; A.z = first ? z : ease(A.z, z, 1 - Math.exp(-dt / (z > A.z ? 1.3 : 4.5))); const climb = dt > 0 ? Math.atan2((A.z - was) / dt, v) : A.climb, turn = Math.atan2(Math.sin(h2 - h), Math.cos(h2 - h)) / 0.5;
      const k = first ? 1 : 1 - Math.exp(-dt / 1.1), t = A.t; A.climb = ease(A.climb, clamp(climb, -0.3, 0.3), k); A.bank = ease(A.bank, clamp(turn * 2.9, -0.62, 0.62), k);
      const x = px(A.a), y = py(A.a), e = this._e || (this._e = new THREE.Euler()); this.x = SF.wrap(x); this.y = SF.wrap(y);
      this.pos.set(SF.sx(this.x) + 0.05 * Math.sin(t * 0.9), SF.sy(A.z) + 0.09 * Math.sin(t * 1.3), SF.sz(this.y)); this.quat.setFromEuler(e.set(A.climb + 0.012 * Math.sin(t * 1.1), -h, -(A.bank + 0.035 * Math.sin(t * 0.7)), 'YXZ'));
      // the camera goes slowly round the ship: from behind its left wing to beside its nose and back, a minute and a half each way
      const P = SPOT[F && F.screen] || SPOT.page, q = first ? 1 : 1 - Math.exp(-dt * 2.4), s = this.spot; for (let i = 0; i < 3; i++) s[i] = ease(s[i], P[i], q);
      const az = h + (204 + 66 * Math.sin(t * TAU / 104)) * PI / 180, el = 0.17 + 0.11 * Math.sin(t * TAU / 67 + 0.6), size = (app.shipMesh && app.shipMesh.scale.x) || 1, D = s[2] * (0.6 + 0.4 * size) * (1 + 0.10 * Math.sin(t * TAU / 83)), O = this.pos;
      cam.position.set(O.x + Math.sin(az) * Math.cos(el) * D, O.y + Math.sin(el) * D, O.z - Math.cos(az) * Math.cos(el) * D); const low = W.space ? -1e9 : SF.sy(W.findHeight(-cam.position.x / C, cam.position.z / C) / 8 + 0.8); if (cam.position.y < low) cam.position.y = low;
      if (cam.fov !== 46) { cam.fov = 46; cam.updateProjectionMatrix(); }
      cam.up.set(0, 1, 0); cam.lookAt(O.x, O.y, O.z); const w = Math.tan(cam.fov * PI / 360), T = this._t || (this._t = { d: V(), f: V(0, 0, -1), q: new THREE.Quaternion() });
      cam.quaternion.multiply(T.q.setFromUnitVectors(T.d.set(s[0] * w * cam.aspect, s[1] * w, -1).normalize(), T.f));
      if (F && F.h && F.h.ship) { const K = F.h.ship().ship; if (K !== this._ship || K !== null) { this._ship = K; this.perf = SF.hangar.perf(K); } } return this;
    },
    place(sm) { sm.position.copy(this.pos); sm.quaternion.copy(this.quat); },
    leave() { this.perf = null; this.flown = true; },

    // the menu's darkness: it comes and goes within a quarter of a second
    light(app, dt) {
      const F = app.front, U = SF.gfx.post && SF.gfx.post.mComp && SF.gfx.post.mComp.uniforms.uShade; if (!U) return; const to = !F || !F.isOpen ? LIGHT.off : LIGHT[F.screen] || LIGHT.page, now = U.value, k = this.shade ? 1 - Math.exp(-(dt || 0.016) * 9) : 1;
      this.shade = to; now.set(ease(now.x, to[0], k), ease(now.y, to[1], k), ease(now.z, to[2], k), ease(now.w, to[3], k));
    },

    // which world the open page asks for; null: the one that is there
    want(app) {
      const F = app.front, up = () => { const m = F.nextUp(); return m ? { map: m.map, mission: m.id } : null; };
      switch (F.screen) {
        case 'brief': { const m = SF.missionById(F.data.id); return m ? { map: m.map, mission: m.id, all: true } : null; }
        case 'free': { const P = SF.free.pick; return { map: F.freeAt || P.map, hour: P.hour, weather: P.weather }; }
        case 'title': return this.cost > SLOW ? null : up();
        default: return null;
      }
    },
    world(app) {
      if (this.busy || !app.attract || app.loading || app.translating || app.scripted || app.freeze || document.hidden || !app.world || !app.front || !app.front.isOpen) return;
      const w = this.want(app), F = app.front; if (!w) return; const n = this.now, same = n && n.world === app.world, rested = root.performance.now() - (F.lastHand || 0) > (this.flown && F.screen === 'title' ? STAY : REST);
      // (another mission over the same land: its ships are built without a fade, the flight goes on)
      if (w.map !== app.world.name || (w.all && !(app.game.mm && app.game.mm.data.id === w.mission))) { if (rested) this.change(app, w); return; }
      const hour = w.hour == null ? null : w.hour, weather = w.weather || null; if (same ? n.hour === hour && n.weather === weather : hour == null && !weather) { if (!same) this.now = { world: app.world, hour, weather }; return; }
      this.now = { world: app.world, hour, weather }; this.ask(app, w); SF.gfx.setPlanet(app.world.graphics, SF.skyFor ? SF.skyFor(app.world.name) : null); SF.free.light(app); app.scatter.setLook(SF.gfx.look);
    },
    ask(app, w) { app.backdrop = w.hour != null || w.weather ? { kind: 'free', hour: w.hour, weather: w.weather } : null; },
    async change(app, w) {
      this.busy = true; this.flown = false; const c = app.renderer.domElement, same = w.map === app.world.name, wait = (ms) => new Promise((r) => root.setTimeout(r, ms)), t0 = root.performance.now(); if (!same) { c.style.transition = 'opacity .26s ease-in'; c.style.opacity = '0'; }
      try {
        if (!same) await wait(270); if (!app.attract || app.loading) return;
        this.ask(app, w); await app.api.backdrop(w.map, w.mission); if (same && this.track) this.track.world = app.world; this.now = { world: app.world, hour: w.hour == null ? null : w.hour, weather: w.weather || null }; this.cost = root.performance.now() - t0;
      } finally { this.busy = false; c.style.transition = 'opacity .7s ease-out'; c.style.opacity = '1'; }
    },
  };
})(window);
