// sf_photo.js — the photo mode (invented; block G): time stands still and the camera is yours. A part of the page: SF.addPart, sf_core.js.
// Because nothing moves, a picture is not one frame but many: every exposure looks through another point of the lens and another point of
// the pixel, and the average of them is what a real lens draws: distance blur, round lights and smooth edges, nothing is guessed (Film,
// hooked into SF.Post.render before the bloom and the tone curve). Nothing here touches the simulation: it simply is not stepped.
//   SF.photo.enter(app, 'pause')   from the pause menu (leaving goes back there); the key photoMode from a flight or a battle
(function (root) {
  'use strict';
  const SF = root.SF, THREE = root.THREE, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), RAD = Math.PI / 180;
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  const FAR = 2500;                                       // "sharp at" beyond this is the horizon

  // ---------------------------------------------------------------------------------------------- many exposures, one picture
  const ADD_FS = `
    uniform sampler2D uNew, uOld, uDepth; uniform mat4 uInvProj; uniform vec2 uPx; uniform float uK, uR, uFocus; varying vec2 vUv;
    float away(vec2 u) { float d = texture2D(uDepth, u).x; vec4 p = uInvProj * vec4(u * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return -p.z / p.w; }
    float disc(vec2 u) { return min(abs(1.0 / max(away(u), 0.05) - 1.0 / uFocus) * uR, 16.0); }
    void main() {
      vec3 c = texture2D(uNew, vUv).rgb;
      if (uR > 0.0) {                                     // the gaps between the exposures of a wide lens: a few pixels of blur where the picture is out of focus
        float r = disc(vUv), w = 1.0;
        if (r > 0.6) for (int i = 0; i < 8; i++) {
          float a = float(i) * 0.785398 + 0.3; vec2 u = vUv + vec2(cos(a), sin(a)) * r * (mod(float(i), 2.0) > 0.5 ? 1.0 : 0.55) * uPx;
          float q = smoothstep(0.25, 0.9, disc(u) / r); c += texture2D(uNew, u).rgb * q; w += q;
        }
        c /= w;
      }
      // the mean of all exposures, taken as film would: a single glaring one among two hundred (a spark on an edge) does not burn a hole into the picture
      vec3 a = texture2D(uOld, vUv).rgb, b = min(c, vec3(60.0)); a /= 1.0 + max(a.r, max(a.g, a.b)) / 24.0; b /= 1.0 + max(b.r, max(b.g, b.b)) / 24.0; a = mix(a, b, uK); gl_FragColor = vec4(a / max(1.0 - max(a.r, max(a.g, a.b)) / 24.0, 0.02), 1.0);
    }`;
  const PROBE_FS = 'uniform sampler2D uDepth; uniform mat4 uInvProj; uniform vec2 uAt; void main() { float d = texture2D(uDepth, uAt).x; vec4 p = uInvProj * vec4(uAt * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); gl_FragColor = vec4(-p.z / p.w, d, 0.0, 1.0); }';
  const VS = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  class Film {
    constructor() {
      this.n = 0; this.max = 64; this.A = 0; this.D = 40; this.w = this.h = 0; this.rt = null; this.i = 0;
      const v = (x) => ({ value: x }), mk = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
      this.mAdd = mk(ADD_FS, { uNew: v(null), uOld: v(null), uDepth: v(null), uInvProj: v(new THREE.Matrix4()), uPx: v(new THREE.Vector2()), uK: v(1), uR: v(0), uFocus: v(40) });
      this.mProbe = mk(PROBE_FS, { uDepth: v(null), uInvProj: v(new THREE.Matrix4()), uAt: v(new THREE.Vector2()) });
      this.one = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.buf = new Float32Array(4);
      this.p0 = new THREE.Vector3(); this.m0 = new THREE.Matrix4(); this.v = new THREE.Vector3(); this.inv = new THREE.Matrix4();
    }
    restart() { this.n = 0; }
    dispose() { if (this.rt) for (const t of this.rt) t.dispose(); this.rt = null; this.w = this.h = 0; this.n = 0; }
    // where this exposure stands: a point of the lens (the plane at distance D stays where it is) and a part of a pixel
    static at(n, A, D, w, h, e0, e5) {
      if (!n) return { dx: 0, dy: 0, e8: 0, e9: 0 };
      const r = A * Math.sqrt(halton(n, 2)), t = 2 * Math.PI * halton(n, 3), dx = r * Math.cos(t), dy = r * Math.sin(t);
      return { dx, dy, e8: -e0 * dx / D + (halton(n, 5) - 0.5) * 2 / w, e9: -e5 * dy / D + (halton(n, 7) - 0.5) * 2 / h };
    }
    aim(camera, post) {
      const e = camera.projectionMatrix.elements, s = Film.at(this.n, this.A, this.D, post.w, post.h, e[0], e[5]);
      this.p0.copy(camera.position); this.m0.copy(camera.projectionMatrix); this.moved = this.n > 0; if (!this.moved) return;
      camera.position.add(this.v.set(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(s.dx)).add(this.v.set(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(s.dy));
      e[8] += s.e8; e[9] += s.e9; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); camera.updateMatrixWorld();
    }
    // the exposure joins the others -> what the bloom and the tone curve get
    add(post, r, hdr) {
      if (!this.rt || this.w !== post.w || this.h !== post.h) {
        this.dispose(); this.w = post.w; this.h = post.h; const mk = () => new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, depthBuffer: false }); this.rt = [mk(), mk()];
      }
      const u = this.mAdd.uniforms, to = this.rt[this.i], old = this.rt[1 - this.i]; this.inv.copy(post.dep.uInvProj.value);
      u.uNew.value = hdr.texture; u.uOld.value = old.texture; u.uDepth.value = post.dep.uDepth.value; u.uInvProj.value.copy(this.inv); u.uPx.value.set(1 / this.w, 1 / this.h);
      u.uFocus.value = this.D; u.uR.value = this.n && this.A > 0 ? this.A * this.m0.elements[5] * this.h * 0.5 * 1.15 / Math.sqrt(this.n + 10) : 0; u.uK.value = 1 / (this.n + 1);
      post.pass(r, this.mAdd, to); this.i = 1 - this.i; this.n++; return to;
    }
    done(camera) { if (!this.moved) return; camera.position.copy(this.p0); camera.projectionMatrix.copy(this.m0); camera.projectionMatrixInverse.copy(this.m0).invert(); camera.updateMatrixWorld(); this.moved = false; }
    // how far away is what stands at this place of the picture (0..1, from the lower left)
    probe(post, r, x, y) {
      const u = this.mProbe.uniforms; u.uDepth.value = post.dep.uDepth.value; u.uInvProj.value.copy(post.dep.uInvProj.value); u.uAt.value.set(x, y);
      post.pass(r, this.mProbe, this.one); r.readRenderTargetPixels(this.one, 0, 0, 1, 1, this.buf); r.setRenderTarget(null); return this.buf[1] >= 0.999999 || !(this.buf[0] > 0) ? FAR : Math.min(FAR, this.buf[0]);
    }
  }

  // ---------------------------------------------------------------------------------------------- the looks of the picture
  const G = (sat, vig, s, tone, ex, lo, hi) => ({ sat, vig, s, tone, ex, lo, hi });
  const LOOKS = {
    '': 'AS IN THE GAME', classic: 'CLASSIC', natural: 'NATURAL', cinematic: 'CINEMA', noir: 'BLACK AND WHITE', faded: 'OLD PHOTO', cold: 'COLD', warm: 'WARM', poster: 'POSTER',
  };
  const OWN = {
    noir: G(0, 0.55, 0.26, 0, 1.42, [1, 1, 1.01], [1, 1, 0.99]), faded: G(0.62, 0.36, 0.02, 0, 1.38, [1.05, 1.0, 0.94], [1.05, 1.0, 0.84]), cold: G(0.92, 0.38, 0.16, 0, 1.34, [0.90, 0.98, 1.16], [0.95, 1.0, 1.07]),
    warm: G(1.14, 0.38, 0.14, 0, 1.36, [1.02, 0.96, 0.96], [1.09, 1.0, 0.86]), poster: G(1.55, 0.30, 0.30, 0, 1.30, [0.95, 0.96, 1.08], [1.04, 1.01, 0.95]),
  };
  const SIZES = { screen: ['LIKE THE SCREEN', 0], k4: ['4K', 3840], k8: ['8K', 7680] }, FORMS = { window: ['WHOLE WINDOW', 0], wide: ['21 : 9', 21 / 9], tv: ['16 : 9', 16 / 9], photo: ['3 : 2', 1.5], square: ['1 : 1', 1], tall: ['4 : 5', 0.8] };
  const mm = (fov) => 12 / Math.tan(fov * RAD / 2), fovOf = (m) => 2 * Math.atan(12 / m) / RAD;
  // places round a ship: [ahead, right, up in ship lengths, lens in mm]
  const PLACES = [[1.35, 0.8, 0.2, 34], [-1.25, 0.75, 0.5, 30], [0.2, 2.5, 0.12, 70], [0.95, -0.62, -0.3, 24], [3.2, 0.36, 0.05, 110], [-0.4, -1.3, 1.0, 28], [0.15, 0.4, 2.1, 40], [-2.4, -0.3, -0.25, 60]];
  // the slice of the picture a format keeps, 0..1 of width and height
  const slice = (form, a) => { const f = FORMS[form] ? FORMS[form][1] : 0; return !f ? { w: 1, h: 1 } : f >= a ? { w: 1, h: a / f } : { w: f / a, h: 1 }; };

  class Photo {
    constructor() {
      this.id = 'photo'; this.on = false; this.film = null; this.keys = { photoMode: (app) => this.enter(app) }; this.held = new Set(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.f = new THREE.Vector3(); this.g = new THREE.Vector3(); this.q = new THREE.Quaternion();
      this.set = { blur: 0, look: '', size: 'k4', form: 'window', ev: 0, light: 1, hour: null, ship: true, grid: false }; this.place = -1; this.busy = false;
    }
    boot(app) {
      this.app = app; if (!root.addEventListener) return; const c = app.renderer && app.renderer.domElement, on = (k, f) => root.addEventListener(k, (e) => { if (this.on) f(e); }, true), stop = (e) => { e.stopImmediatePropagation(); };
      on('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; const t = e.target && e.target.tagName; if (t === 'SELECT' && !/^(Escape|Enter)$/.test(e.code)) { stop(e); return; } stop(e); if (/^(Arrow|Space|Tab|Page|Enter|Escape)/.test(e.code) || t === 'INPUT') e.preventDefault(); if (e.repeat) return; this.held.add(e.code); this.key(e.code); });
      root.addEventListener('keyup', (e) => { this.held.delete(e.code); }, true); root.addEventListener('blur', () => { this.held.clear(); this.drag = null; });
      on('mousedown', (e) => { if (e.target !== c) return; stop(e); e.preventDefault(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); this.drag = { x: e.clientX, y: e.clientY, far: 0, b: e.button }; });
      on('mousemove', (e) => { const d = this.drag; if (e.target === c || d) stop(e); if (!d || this.busy) return; d.far += Math.abs(e.movementX) + Math.abs(e.movementY); if (d.far > 4) { const k = 0.0034 * Math.min(1, this.fov / 60); this.yaw += e.movementX * k; this.pitch = clamp(this.pitch + e.movementY * k, -1.5, 1.5); this.dirty(); } });
      on('mouseup', (e) => { const d = this.drag; this.drag = null; if (!d) return; stop(e); if (d.far <= 4 && !this.busy) this.focusAt(e.clientX / root.innerWidth, 1 - e.clientY / root.innerHeight); });
      on('wheel', (e) => { if (e.target !== c || this.busy) return; stop(e); if (Math.abs(e.deltaY) > 2) { this.lens(mm(this.fov) * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); } });
      on('contextmenu', (e) => { if (e.target === c) e.preventDefault(); });
    }
    may(app) { return !this.on && !!app.terrain && app.mode === 'flight' && !app.loading && !app.attract && !app.ended && !app.top && !(app.ui && app.ui.mapOpen) && !app.scripted && !!app.persp; }

    // ---- in and out
    enter(app, from) {
      app = app || this.app; if (!this.may(app)) return false; const cam = app.persp, P = SF.gfx.post, s = this.set;
      this.app = app; this.from = from || ''; this.on = true; this.busy = false; this.held.clear(); this.drag = null; this.place = -1; app.photo = this; app.paused = false;
      this.alpha = app._alpha == null ? 1 : app._alpha; app._noPause = root.performance.now() + 1500; if (app.mouse) app.mouse.release(); if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
      if (!this.film) this.film = new Film(); this.film.restart(); this.was = { motion: P.motion, grade: P.grade, look: SF.gfx.look }; P.motion = false; P.film = this.film;
      s.ev = 0; s.light = 1; s.hour = null; s.ship = true; s.blur = 0; s.look = ''; this.speed = 0;
      this.x = SF.wrap(-cam.position.x / SF.CELL); this.y = SF.wrap(cam.position.z / SF.CELL); this.z = cam.position.y / SF.CELL; const e = this.e.setFromQuaternion(cam.quaternion, 'YXZ'); this.yaw = e.y; this.pitch = clamp(e.x, -1.5, 1.5); this.roll = e.z; this.fov = clamp(cam.fov, 4, 100);
      this.fov0 = cam.fov; if (app._inside && !app.watching) this.view1(0); this.sharp = 0; this.auto = 3; document.body.classList.add('sf-photo', 'sf-photo-on'); this.bar(); return true;
    }
    leave() {
      if (!this.on || this.busy) return; const app = this.app, P = SF.gfx.post; this.on = false; app.photo = null; P.film = null; P.motion = this.was.motion; if (P.exposure === this.ex1) P.exposure = this.ex0; this.ex0 = null; this.film.dispose(); this.grade(this.was.grade, true); this.world(true); this.held.clear();
      app.persp.fov = this.fov0; app.persp.updateProjectionMatrix(); if (app.chase && app.chase.reset) app.chase.reset(); document.body.classList.remove('sf-photo', 'sf-photo-on'); if (this.el) this.el.remove(); this.el = null;
      if (app.input) app.input.release(); if (app.pad) app.pad.mute = true; app._noPause = root.performance.now() + 300; if (this.from === 'pause' && app.api && app.api.pause) app.api.pause();
    }
    stop() { if (this.on) { this.busy = false; this.from = ''; this.leave(); } }
    dirty() { if (this.film) this.film.restart(); }

    // ---- the camera
    key(k) {
      if (this.busy) return; const s = this.set;
      if (k === 'Escape' || (SF.keymap && SF.keymap.find(k).indexOf('photoMode') >= 0)) this.leave(); else if (k === 'Enter' || k === 'Space') this.shoot(); else if (k === 'KeyV') this.view1(this.place + 1); else if (k === 'KeyL') { this.roll = 0; this.dirty(); } else if (k === 'KeyH' && this.el) this.el.classList.toggle('sf-ph-hide');
      else if (k === 'KeyG') { s.grid = !s.grid; this.frame1(); } else if (k === 'KeyN') { s.ship = !s.ship; this.dirty(); } else if (k === 'KeyC') this.focusAt(0.5, 0.5); this.show();
    }
    lens(m) { this.fov = clamp(fovOf(m), 4, 100); this.dirty(); this.show(); }
    // the ship the ready-made places stand round: one's own, in a battle one watches the ship nearest to the middle of the picture
    subject() {
      const app = this.app, P24 = 16777216; if (!app.watching && !app.proxy.suspended) return { x: app.pose.x, y: app.pose.y, z: app.pose.z, q: app.pose.q, len: 0.62 };
      let best = null; const f = this.f.set(0, 0, -1).applyQuaternion(app.persp.quaternion);
      for (const e of app.game.ships.items) if (e.alive && (e.kind === 'fighter' || e.kind === 'big')) { const dx = SF.wrapDelta(e.x / P24 - this.x), dy = SF.wrapDelta(e.y / P24 - this.y), dz = e.z / P24 - this.z, l = Math.hypot(dx, dy, dz) || 1, c = (-dx * f.x + dy * f.z + dz * f.y) / l - l * 0.004; if (!best || c > best.c) best = { c, e }; }
      if (!best) return null; const e = best.e; this.q.setFromEuler(new THREE.Euler(0, -SF.rotToRad(e.xr || 0), 0)); return { x: e.x / P24, y: e.y / P24, z: e.z / P24, q: this.q, len: e.kind === 'big' ? 6 : 0.62 };
    }
    ground(x, y) { return this.app.world.space ? -400 : Math.max(0, this.app.world.meshHeight(SF.wrap(x), SF.wrap(y))) / SF.STEPS_PER_CELL; }
    view1(n) {
      const S = this.subject(); if (!S) return; const N = PLACES.length;
      for (let k = 0; k < N; k++) {
        const i = (n + k) % N, p = PLACES[i], v = this.f.set(p[1], p[2], -p[0]).applyQuaternion(S.q).multiplyScalar(S.len), x = SF.wrap(S.x - v.x), y = SF.wrap(S.y + v.z), z = S.z + v.y;
        if (z < this.ground(x, y) + 0.06 && k < N - 1) continue;                    // (below the ground: the next place)
        this.place = i; this.x = x; this.y = y; this.z = Math.max(z, this.ground(x, y) + 0.06); this.fov = fovOf(p[3]); this.roll = 0;
        const X = SF.wrapDelta(S.x - x), Y = SF.wrapDelta(S.y - y), Z = S.z - this.z; this.yaw = Math.atan2(X, -Y); this.pitch = Math.atan2(Z, Math.hypot(X, Y)); this.sharp = Math.hypot(X, Y, Z) * SF.CELL; this.auto = 0; this.dirty(); return;
      }
    }
    pad(dt) {
      const P = root.navigator && root.navigator.getGamepads ? Array.prototype.find.call(root.navigator.getGamepads() || [], (p) => p && p.connected) : null; if (!P) return null; const a = (i) => { const v = P.axes[i] || 0; return Math.abs(v) < 0.14 ? 0 : v; }, b = (i) => !!(P.buttons[i] && P.buttons[i].pressed), B = this.pb || (this.pb = {}), hit = (i) => { const v = b(i), h = v && !B[i]; B[i] = v; return h; };
      if (hit(0)) this.shoot(); if (hit(1)) { this.leave(); return null; } if (hit(3)) this.view1(this.place + 1); if (hit(2)) this.focusAt(0.5, 0.5); const k = 1.7 * dt * Math.min(1, this.fov / 60); if (a(2) || a(3)) { this.yaw -= a(2) * k; this.pitch = clamp(this.pitch - a(3) * k, -1.5, 1.5); this.dirty(); }
      if (b(4) || b(5)) this.lens(mm(this.fov) * (1 + (b(5) ? 1 : -1) * dt)); return { r: a(0), f: -a(1), u: ((P.buttons[7] || {}).value || 0) - ((P.buttons[6] || {}).value || 0) };
    }
    view(app, camera, dt, real) {
      if (!this.on || camera !== app.persp) return undefined; real = Math.min(0.1, real || 0.016); this.real = real;
      if (!this.busy) {
        const H = this.held, has = (a, b) => (H.has(a) || H.has(b) ? 1 : 0), p = this.pad(real) || { r: 0, f: 0, u: 0 }; if (!this.on) return undefined;
        const f = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown') + p.f, r = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft') + p.r, u = has('KeyE', 'PageUp') - has('KeyQ', 'PageDown') + p.u, t = has('KeyX') - has('KeyZ'), going = f || r || u;
        this.speed = going ? Math.min(1, this.speed + real * 0.45) : 0;
        if (going) {
          const v = (0.16 + 5 * this.speed * this.speed) * (has('ShiftLeft', 'ShiftRight') ? 4 : 1) * real, d = this.f.set(r, u, -f).applyQuaternion(this.q.setFromEuler(this.e.set(this.pitch, this.yaw, 0)));
          this.x = SF.wrap(this.x - d.x * v); this.y = SF.wrap(this.y + d.z * v); this.z += d.y * v; this.dirty();
        }
        if (t) { this.roll = clamp(this.roll - t * real * 0.7, -Math.PI, Math.PI); this.dirty(); this.show(); }
      }
      this.z = clamp(this.z, this.space() ? -400 : this.ground(this.x, this.y) + 0.05, 400);
      camera.position.set(SF.sx(this.x), SF.sy(this.z), SF.sz(this.y)); camera.quaternion.setFromEuler(this.e.set(this.pitch, this.yaw, this.roll)); if (camera.fov !== this.fov) { camera.fov = this.fov; camera.updateProjectionMatrix(); }
      return { x: this.x, y: this.y };
    }
    space() { const w = this.app.world; return !!w && w.graphics === 'SPACE'; }
    // the last word before the picture is drawn: brightness (after the page's own), the look, the lens
    frame(app, camera) {
      if (!this.on) return; const P = SF.gfx.post, F = this.film, s = this.set; if (this.ex0 == null || P.exposure !== this.ex1) this.ex0 = P.exposure; P.exposure = this.ex1 = this.ex0 * Math.pow(2, s.ev);
      if (app.shipMesh && !s.ship) app.shipMesh.visible = false;
      if (this.auto > 0 && --this.auto === 0 && F.n) this.focusAt(0.5, 0.45);
      const e5 = camera.projectionMatrix.elements[5], D = F.D = Math.max(0.5, this.sharp || 40), k = Math.pow(s.blur / 10, 1.6) * 0.035; F.A = Math.min(2 * k * D / e5, D * 0.2); F.max = this.busy ? this.want : 48 + s.blur * 24;
    }
    // more than one exposure for each picture on the screen, as many as the card carries
    data(app, d, camera) { if (!this.on || this.busy || !SF.gfx.usePost || SF.gfx.quality.id === 'low' && !this.set.blur) return; const F = this.film; this.k = clamp((this.k || 1) + (this.real < 0.0125 ? 1 : this.real > 0.022 ? -1 : 0), 1, 6); if (F.n > 0 && F.n < F.max) for (let i = 1; i < this.k; i++) SF.gfx.render(app.renderer, app.scene, camera); }
    focusAt(x, y) { if (!this.film || !this.film.n) return; this.sharp = this.film.probe(SF.gfx.post, this.app.renderer, x, y); this.mark(x, y); this.dirty(); this.show(); }

    // ---- light and look
    grade(id, back) {
      const P = SF.gfx.post, g = OWN[id], u = P.mComp && P.mComp.uniforms; if (!u) return; if (!g) { P.setGrade(back || LOOKS[id] && id ? id : this.was.grade); return; }
      u.uGrade.value.set(g.sat, g.vig, g.s, g.tone); u.uGradeLo.value.fromArray(g.lo); u.uGradeHi.value.fromArray(g.hi); u.uGradeEx.value = g.ex;
    }
    world(back) { const gfx = SF.gfx, s = this.set; if (!gfx.setLook || !SF.lookAtHour || !this.was.look) return; if (back) { if (gfx.look !== this.was.look) gfx.setLook(this.was.look); } else gfx.setLook(s.hour == null && s.light === 1 ? this.was.look : SF.lookAtHour(this.was.look, s.hour, s.light)); this.grade(s.look); this.dirty(); }

    // ---- the picture
    wait() { return new Promise((ok) => root.requestAnimationFrame(() => ok())); }
    async shoot() {
      if (!this.on || this.busy || !SF.gfx.usePost) return null; const app = this.app, r = app.renderer, gfx = SF.gfx, s = this.set, W = root.innerWidth, H = root.innerHeight, q = gfx.quality.id, held = app.holdRes, gl = r.getContext();
      this.busy = true; app.holdRes = true; this.want = s.blur ? 120 + 36 * s.blur : 48; if (app.audio) app.audio.play('photo.shot'); if (this.el) this.el.classList.add('sf-ph-busy'); this.told('DEVELOPING', 0);
      let blob = null; const cut = slice(s.form, W / H), side = SIZES[s.size][1] || Math.max(W * cut.w, H * cut.h) * (root.devicePixelRatio || 1), lim = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)), pr = Math.min(side / Math.max(W * cut.w, H * cut.h), lim / W, lim / H);
      try {
        await this.wait(); const ready = q !== 'ultra' && app.api.prepare; if (ready) app.api.keepPicture(); gfx.applyQuality('ultra'); if (side > 5000) gfx.quality = Object.assign({}, gfx.quality, { msaa: 0 }); r.setPixelRatio(pr); app.api.resize(); if (s.look) this.grade(s.look);
        if (ready) await app.api.prepare('THE FINE PICTURE');      // (sf_switch.js; in a fresh browser the page stood still here for most of a minute)
        for (let i = 0; i < 10; i++) { await this.wait(); this.film.restart(); }                                  // (the fine ground, the shadows and the clouds of ULTRA come in)
        const F = this.film, t0 = root.performance.now(); let n = 1, end = t0 + 15000;
        while (F.n < this.want && root.performance.now() < end) {
          const t = root.performance.now(); for (let i = 0; i < n && F.n < this.want - 1; i++) gfx.render(r, app.scene, app.persp);
          F.probe(gfx.post, r, 0.5, 0.5); const ms = root.performance.now() - t; n = clamp(Math.round(n * clamp(70 / Math.max(ms, 1), 0.5, 2)), 1, 24); this.told('DEVELOPING', F.n / this.want); await this.wait();
        }
        gfx.render(r, app.scene, app.persp); blob = await this.cut(r.domElement, cut); this.shots = (this.shots || 0) + 1; this.last = { w: this.outW, h: this.outH, n: F.n, ms: Math.round(root.performance.now() - t0) };
      } catch (e) { this.err = String(e); }
      gfx.applyQuality(q); app.holdRes = held; app.api.resize(); if (s.look) this.grade(s.look); this.film.dispose(); this.busy = false; if (this.el) this.el.classList.remove('sf-ph-busy');
      if (blob) { this.save(blob); this.told('SAVED  ' + this.outW + ' x ' + this.outH, 1); this.medal(); } else this.told('THIS CARD CANNOT MAKE SUCH A LARGE PICTURE: CHOOSE A SMALLER SIZE', 0); this.show(); return blob;
    }
    // must be called in the same breath as the last render: the canvas forgets its picture afterwards
    cut(c, k) {
      const w = Math.round(c.width * k.w), h = Math.round(c.height * k.h); this.outW = w; this.outH = h; let from = c;
      if (k.w < 1 || k.h < 1) { from = document.createElement('canvas'); from.width = w; from.height = h; from.getContext('2d').drawImage(c, (c.width - w) >> 1, (c.height - h) >> 1, w, h, 0, 0, w, h); }
      return new Promise((ok) => from.toBlob((b) => ok(b), 'image/png'));
    }
    save(blob) { const a = document.createElement('a'), d = new Date(), p = (n) => String(n).padStart(2, '0'); this.name = 'StarfighterWebGL_' + this.app.world.name + '_' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.png'; if (this.dry) return; a.href = URL.createObjectURL(blob); a.download = this.name; a.click(); root.setTimeout(() => URL.revokeObjectURL(a.href), 8000); }
    medal() { const P = SF.pilot; if (P && P.give && P.give('photo', '')) { P.save(); this.told('MEDAL: WAR REPORTER', 1); if (this.app.audio) this.app.audio.play('ui.medal'); } }

    // ---- the bar
    bar() {
      if (!root.document || !document.body || !document.body.appendChild) return; const d = this.el = document.createElement('div'); d.id = 'sf-photo';
      const slide = (id, name, a, b, st) => '<label data-id="' + id + '"><span>' + name + ' <b></b></span><input type="range" min="' + a + '" max="' + b + '" step="' + st + '" aria-label="' + name + '"></label>', sel = (id, name, o) => '<label data-id="' + id + '"><span>' + name + '</span><select aria-label="' + name + '">' + Object.keys(o).map((k) => '<option value="' + k + '">' + (Array.isArray(o[k]) ? o[k][0] : o[k]) + '</option>').join('') + '</select></label>', hour = !!(SF.gfx.setLook && SF.lookAtHour);
      const lim = this.app.renderer.capabilities.maxTextureSize || 4096, sizes = Object.assign({}, SIZES); if (lim < 16384) { delete sizes.k8; if (this.set.size === 'k8') this.set.size = 'k4'; }
      d.innerHTML = '<div class="sf-ph-frame"><i></i><i></i><u></u><u></u><u></u><u></u></div><div class="sf-ph-at"></div><div class="sf-ph-say"><span></span><i></i></div><div class="sf-ph-bar"><div class="sf-ph-row">' + slide('lens', 'LENS', 0, 100, 0.5) + slide('blur', 'DISTANCE BLUR', 0, 10, 0.5) + slide('sharp', 'SHARP AT', 0, 100, 0.25) + slide('roll', 'TILT', -90, 90, 1) + slide('ev', 'BRIGHTNESS', -2, 2, 0.05) + (hour ? slide('hour', 'HOUR', -0.25, 24, 0.25) + slide('light', 'SUNLIGHT', 0.2, 2, 0.05) : '') +
        sel('look', 'LOOK', LOOKS) + sel('form', 'FORMAT', FORMS) + sel('size', 'SIZE', sizes) + '</div><div class="sf-ph-row sf-ph-keys"><button data-do="shoot">TAKE THE PICTURE <kbd>Enter</kbd></button><button data-do="view">ANOTHER VIEW <kbd>V</kbd></button><button data-do="leave">BACK <kbd>Esc</kbd></button><span><kbd>W A S D</kbd> fly &nbsp;<kbd>E Q</kbd> up, down &nbsp;<kbd>Shift</kbd> faster &nbsp;<kbd>drag</kbd> look &nbsp;<kbd>click</kbd> sharp there &nbsp;<kbd>wheel</kbd> lens &nbsp;<kbd>Z X</kbd> tilt &nbsp;<kbd>L</kbd> level &nbsp;<kbd>N</kbd> own ship &nbsp;<kbd>G</kbd> lines &nbsp;<kbd>H</kbd> hide this</span></div></div>';
      document.body.appendChild(d); d.addEventListener('input', (e) => this.slid(e)); d.addEventListener('change', (e) => { this.slid(e); if (e.target.blur) e.target.blur(); });
      d.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button'); if (!b) return; b.blur(); const k = b.dataset.do; if (k === 'shoot') this.shoot(); else if (k === 'view') { this.view1(this.place + 1); this.show(); } else this.leave(); }); this.show(); this.frame1();
    }
    slid(e) {
      const l = e.target.closest && e.target.closest('label'); if (!l || this.busy) return; const id = l.dataset.id, v = e.target.value, s = this.set;
      if (id === 'lens') this.fov = clamp(fovOf(12 * Math.pow(28, v / 100)), 4, 100); else if (id === 'sharp') this.sharp = +v >= 100 ? FAR : 0.8 * Math.pow(FAR / 0.8, v / 100); else if (id === 'roll') this.roll = -v * RAD; else if (id === 'hour') { s.hour = +v < 0 ? null : +v % 24; this.world(); } else if (id === 'light') { s.light = +v; this.world(); }
      else if (id === 'look') { s.look = v; this.grade(v); } else if (id === 'form' || id === 'size') { s[id] = v; this.frame1(); } else s[id] = +v; this.dirty(); this.show();
    }
    show() {
      const d = this.el; if (!d) return; const s = this.set, put = (id, v, t) => { const l = d.querySelector('label[data-id="' + id + '"]'); if (!l) return; const i = l.querySelector('input,select'); if (document.activeElement !== i || i.tagName === 'SELECT') i.value = v; const b = l.querySelector('b'); if (b) b.textContent = t; }, c = this.sharp / SF.CELL;
      put('lens', Math.log(mm(this.fov) / 12) / Math.log(28) * 100, Math.round(mm(this.fov)) + ' mm'); put('blur', s.blur, s.blur ? s.blur : 'off'); put('sharp', this.sharp >= FAR ? 100 : Math.log(Math.max(this.sharp, 0.8) / 0.8) / Math.log(FAR / 0.8) * 100, this.sharp >= FAR ? 'horizon' : c < 10 ? c.toFixed(1) + ' cells' : Math.round(c) + ' cells'); put('roll', -this.roll / RAD, Math.round(-this.roll / RAD) + '\u00b0'); put('ev', s.ev, (s.ev > 0 ? '+' : '') + s.ev.toFixed(1));
      put('hour', s.hour == null ? -0.25 : s.hour, s.hour == null ? 'as it is' : Math.floor(s.hour) + ':' + String(Math.round(s.hour % 1 * 60)).padStart(2, '0')); put('light', s.light, Math.round(s.light * 100) + ' %'); put('look', s.look); put('form', s.form); put('size', s.size);
    }
    frame1() { const f = this.el && this.el.querySelector('.sf-ph-frame'); if (!f) return; const k = slice(this.set.form, root.innerWidth / root.innerHeight); f.style.cssText = 'left:' + (1 - k.w) * 50 + '%;right:' + (1 - k.w) * 50 + '%;top:' + (1 - k.h) * 50 + '%;bottom:' + (1 - k.h) * 50 + '%'; f.classList.toggle('sf-ph-grid', this.set.grid); f.classList.toggle('sf-ph-cut', k.w < 1 || k.h < 1); }
    mark(x, y) { const m = this.el && this.el.querySelector('.sf-ph-at'); if (!m) return; m.style.left = x * 100 + '%'; m.style.top = (1 - y) * 100 + '%'; m.classList.remove('go'); void m.offsetWidth; m.classList.add('go'); }
    told(t, k) { const s = this.el && this.el.querySelector('.sf-ph-say'); if (!s) return; s.firstChild.textContent = t; s.lastChild.style.width = Math.round(k * 100) + '%'; s.classList.add('on'); root.clearTimeout(this.tt); if (!this.busy) this.tt = root.setTimeout(() => s.classList.remove('on'), 3200); }
  }
  Photo.Film = Film; Photo.slice = slice; Photo.PLACES = PLACES; Photo.LOOKS = LOOKS; Photo.OWN = OWN; Photo.halton = halton;
  SF.Photo = Photo;
  SF.photo = SF.addPart(new Photo());
})(typeof window !== 'undefined' ? window : globalThis);
