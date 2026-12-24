// sf_killcam.js — a look at the big explosions (invented; block G). A part of the page: SF.addPart, sf_core.js.
// A cruiser or a station dies, or the last target of a mission: time runs at a fifth, the view turns to it with a longer lens and
// comes back, two seconds at most. It slows the PAGE's clock (app.loop.rate): between two of the simulation's steps more time passes, no step
// is changed, left out or added, so a replay is the same with and without it.
// Only when nothing threatens the pilot; a new key, a mouse button, a pad button or a danger ends it at once. SF.uiOptions.killCam.
(function (root) {
  'use strict';
  const SF = root.SF, THREE = root.THREE, P24 = 16777216;
  const T = { in: 0.34, hold: 1.08, out: 0.5 };        // real seconds: 1.9 together
  const SLOW = 0.2, GAP = 12000, FAR = 70, WIDE = 105;      // the clock's rate; real ms between two; cells; degrees off the nose
  const now = () => root.performance.now();
  const smooth = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * x * (x * (x * 6 - 15) + 10); };      // (starts and ends without a corner: the view had begun to turn by 80 degrees a second from one picture to the next)

  class KillCam {
    constructor() {
      this.id = 'killcam'; this.on = false; this.k = 0; this.t = 0; this.last = -1e9; this.at = { x: 0, y: 0, z: 0, r: 1 }; this.why = ''; this.shields = 0; this.hurt = 0; this.count = 0; this.side = 1; this.fell = null;
      if (THREE) { this.q = new THREE.Quaternion(); this.m = new THREE.Matrix4(); this.v = new THREE.Vector3(); this.u = new THREE.Vector3(); this.f = new THREE.Vector3(); }
    }
    boot(app) {
      const end = (e) => { if (this.on && !(e && e.repeat)) this.end(app, true); };
      root.addEventListener('keydown', end, true); root.addEventListener('mousedown', end, true); root.addEventListener('blur', end);
    }
    // may there be one now? (a flight of one's own, in the air, nobody after the pilot, no ground ahead)
    quiet(app) {
      const g = app.game, s = app.ship, S = app.session;
      if (!SF.uiOptions.killCam || !S || S.kind === 'scene' || app.attract || app.watching || app._look || app._pin || app.mode !== 'flight' || app.paused || app.ended || !s || s.dead || s.shields < 12) return false;
      if (app.proxy.suspended || (g.mm && g.mm.dock.status !== 0) || (app.ui && app.ui.mapOpen) || now() - this.last < GAP) return false;
      return !this.danger(app);
    }
    danger(app) {
      const g = app.game, s = app.ship, P = app.proxy, vx = s.x_vel / P24, vy = s.y_vel / P24, vz = s.z_vel / P24;
      if (this.hurt > 0) return true;
      if (app.world.space) { if (SF.space && SF.space.danger) return true; }      // (a rock or a hull ahead)
      else for (let f = 4; f <= 30; f += 2) if (s.z + vz * f <= app.world.findHeight(s.x + vx * f, s.y + vy * f) / SF.STEPS_PER_CELL + 0.2) return true;      // the way of the next 1.2 s
      for (const e of g.ships.items) {
        if (!e || !e.alive || e === P) continue;
        const dx = SF.wrapDelta(s.x - e.x / P24), dy = SF.wrapDelta(s.y - e.y / P24), d = Math.hypot(dx, dy, s.z - e.z / P24);
        if (e.kind === 'weapon' && e.target === P && d < 40 || e.kind === 'fighter' && e.sdb && e.sdb.side !== 1 && (d < 7 || d < 18 && e.sdb.command === P && e.sdb.mode === 0)) return true;      // a missile or a fighter that wants him
      }
      return false;
    }
    // is the place in view of the pilot: near enough, not behind him, no hill between
    seen(app, x, y, z) {
      const s = app.ship, dx = SF.wrapDelta(x - s.x), dy = SF.wrapDelta(y - s.y), dz = z - s.z, d = Math.hypot(dx, dy, dz);
      if (d > FAR || d < 1.5) return false;
      const f = this.f.set(0, 0, -1).applyQuaternion(app.persp.quaternion), v = this.v.set(SF.sx(dx), SF.sy(dz) - SF.sy(0), SF.sz(dy)).normalize();
      if (f.dot(v) < Math.cos(WIDE * Math.PI / 180)) return false;
      if (!app.world.space) for (let i = 1; i < 12; i++) { const k = i / 12; if (s.z + dz * k < app.world.findHeight(s.x + dx * k, s.y + dy * k) / SF.STEPS_PER_CELL - 0.2) return false; }
      return true;
    }
    tick(app) {
      const s = app.ship, g = app.game; if (!s || !g) return;
      if (s.shields < this.shields) this.hurt = 50; else if (this.hurt > 0) this.hurt--;
      this.shields = s.shields;
      if (this.on) { if (this.hurt === 50 || s.dead || app.paused || app.proxy.suspended) this.end(app, true); return; }
      if (!SF.uiOptions.killCam || !g.mm && !g.battle) return;
      let hit = null;
      const add = (e, r, why) => { const x = e.x / P24, y = e.y / P24, z = e.z / P24; if (!hit && this.seen(app, x, y, z)) hit = { x, y, z, r, why }; };
      const st = g.combat.status ? g.combat.status.status : '', last = st === 'missioncompletedwait' && this.st !== st;      // this tick decided the mission
      this.st = st;
      const foe = (e) => !!e && !(e.sdb && e.sdb.side === 1);
      if (g.mm) for (const e of g.mm.events) {
        if (e.type === 'bigShipDestroyed' && foe(e.ship)) add(e, 5, 'big'); else if (e.type === 'craftDestroyed' && (last || e.ship && e.ship.kind === 'sat') && foe(e.ship)) add(e, 2, 'sat');
      }
      // the last target of a mission: the mission knows it a tick after it fell, so what fell a moment ago is kept
      if (g.fighters) for (const e of g.fighters.events) if (e.type === 'death' && foe(e.ship)) this.keep(g, e.ship, 2);
      if (g.mm) for (const e of g.mm.events) if (e.type === 'craftDestroyed' && foe(e.ship)) this.keep(g, e.ship, 2);
      for (const e of g.destr.events) if (e.type === 'explode') { this.keep(g, e, 3); if (last && !hit) add(e, 3, 'last'); }
      if (last && !hit && this.fell && g.ticks - this.fell.at < 12) add(this.fell, this.fell.r, 'last');
      if (hit && this.quiet(app)) this.begin(app, hit);
    }
    keep(g, e, r) { this.fell = { x: e.x, y: e.y, z: e.z, r, at: g.ticks }; }
    begin(app, at) {
      this.at = at; this.why = at.why; this.on = true; this.t = 0; this.last = now(); this.count++; this.side = Math.random() < 0.5 ? 1 : -1;
      app.audio.play('kill.in'); if (root.document && document.body) document.body.classList.add('sf-cine');
    }
    // cut: a key or a danger ended it: the way back is quick, the clock runs at once
    end(app, cut) {
      if (!this.on) return;
      this.on = false; this.outK = this.k; this.t = 0; this.outT = cut ? 0.22 : T.out; if (cut) app.loop.rate = 1;
      this.last = now(); app.audio.play('kill.out', cut ? { db: -8 } : undefined); if (root.document && document.body) document.body.classList.remove('sf-cine');
    }
    stop(app) { this.on = false; this.k = 0; app.loop.rate = 1; this.st = ''; this.fell = null; this.shields = 0; if (root.document && document.body) document.body.classList.remove('sf-cine'); }
    view(app, cam, dt, real) {
      const s = Math.min(0.1, real || 0.016);
      if (this.on) {
        this.t += s; this.k = smooth(this.t / T.in); app.loop.rate = 1 + (SLOW - 1) * this.k;
        const p = app.pad && app.pad.hits; if (p && p.size) this.end(app, true);
        else if (this.t > T.in + T.hold) this.end(app, false);
      } else if (this.k > 0) {
        this.t += s; this.k = this.outK * (1 - smooth(this.t / this.outT)); app.loop.rate = Math.max(app.loop.rate, 1 + (SLOW - 1) * this.k); if (this.k < 0.002) { this.k = 0; app.loop.rate = 1; }
      }
      if (!(this.k > 0) || app.mode !== 'flight') return;
      // turn the rendered camera to the place and close the lens until it fills a good part of the picture
      const at = this.at, c = cam.position, x = SF.sx(SF.unwrapNear(at.x, -c.x / SF.CELL)), z = SF.sz(SF.unwrapNear(at.y, c.z / SF.CELL)), y = SF.sy(at.z);
      const d = Math.hypot(x - c.x, y - c.y, z - c.z); if (d < 4) return;
      if (!app._inside) {                                                // from behind the own ship stands in the way: step up and aside, it stays in the corner of the picture
        const b = Math.min(12, app.chase && app.chase.dist ? app.chase.dist : 6) * this.k;
        c.add(this.f.set(0, 1, 0).applyQuaternion(cam.quaternion).multiplyScalar(0.34 * b)).add(this.f.set(1, 0, 0).applyQuaternion(cam.quaternion).multiplyScalar(0.42 * b * this.side));
      }
      this.u.set(0, 1, 0).applyQuaternion(cam.quaternion).lerp(this.v.set(0, 1, 0), 0.6 * this.k).normalize();
      this.m.lookAt(c, this.v.set(x, y, z), this.u); this.q.setFromRotationMatrix(this.m); cam.quaternion.slerp(this.q, this.k);
      const want = Math.max(20, Math.min(cam.fov, 2 * Math.atan(at.r * SF.CELL * 1.9 / d) * 180 / Math.PI)), fov = cam.fov + (want - cam.fov) * this.k;
      if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
      cam.updateMatrixWorld();
    }
  }
  SF.KillCam = KillCam;
  SF.killcam = SF.addPart(new KillCam());
})(typeof window !== 'undefined' ? window : globalThis);
