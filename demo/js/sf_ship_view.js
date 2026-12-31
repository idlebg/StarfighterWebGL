// sf_ship_view.js — what the player's fighter (sf_ship_model.js) shows of the game: the hull of its levels, flaps, rudders and nozzles that follow the steering.
// It reads SF.app.ship and never writes it; everything is looks. invented.
(function (SF) {
  'use strict';
  const S = SF.shipView = { flaps: 0, ailerons: 0, rudders: 0, brake: 0, nozzle: 0 }, ease = (v, w, k) => v + (w - v) * k;

  // ---- the hull: another quality or another level, another hull. The meshes stay (layers, shadows and wrecks know them), their geometry changes; what is built during the
  // flight is built in small steps beside the game
  function* hull(text, m) { const G = SF.atLevel(2 - m, () => SF.shipModel.job(SF.shipModel.levels(text))); let r = G.next(); while (!r.done) { yield; r = G.next(); } return yield* r.value.geometry(SF.SHIP_MODEL_SCALE()); }
  // the page SHIP (sf_ship_garage.js) shows the next level by turns with the one of now: so the last few hulls are kept
  const kept = new Map(), show = () => (SF.garage && SF.garage.perf) || null, stage = () => (SF.stage && SF.stage.perf) || null, mega = () => (!show() && !stage() && SF.shipMega && SF.shipMega.gilt ? SF.shipMega : null);      // (the megaship: sf_ship_mega.js)
  // the hull of that name is there: true. Else it is built beside the game, or at once
  function order(t, m, now) { const W = SF.workshop, job = 'ship:' + t; if (kept.has(t)) return true; if (!W.has(job)) W.add(job, hull(t.slice(2), m), (g) => kept.set(t, g), true); if (now) W.finish((q) => q === job); else W.run(show() ? 5 : 1.5); return kept.has(t); }
  const named = (P, gilt) => (SF.gfx.quality.models || 0) + ':' + SF.shipModel.key(P, gilt);
  S.ahead = (P, gilt, now) => order(named(P, gilt), SF.gfx.quality.models || 0, !!now);      // a hull that is wanted in a moment (now: it is there when this returns)
  function dress(app, sm) {
    const G = mega(), P = show() || stage() || (app.ship && (G ? app.ship.perf : app.ship.normalPerf || app.ship.perf)), Q = SF.gfx && SF.gfx.quality; if (!P || !Q || !SF.kit) return; const m = Q.models || 0, t = named(P, !!G); if (sm.userData.built === t) return;
    const wear = (key, g) => { if (sm.userData.built === undefined) for (const q of sm.children[0].children) q.geometry.dispose(); for (const q of sm.children[0].children) { const n = q.material.transparent ? g.translucent : g.opaque; if (n) q.geometry = n; } sm.userData.built = key; kept.delete(key); kept.set(key, g); for (const [k, o] of kept) { if (kept.size <= (show() ? 6 : 2)) break; if (k === key) continue; o.opaque.dispose(); if (o.translucent) o.translucent.dispose(); kept.delete(k); } };
    if (order(t, m, sm.userData.built === undefined || sm.userData.built.slice(0, 2) !== t.slice(0, 2))) wear(t, kept.get(t));
  }
  // ---- the surfaces follow the stick the way they do on a delta: both ailerons up lift the nose, against each other they roll it
  function steer(app, dt) {
    if (show()) { const G = SF.garage, on = G.part === 'control' ? 0.85 : 0, w = (a, b) => on * Math.sin(G.t * a + b); S.pitch = w(1.9, 0); S.ailerons = w(1.3, 1); S.rudders = w(1.6, 2); S.brake = Math.max(0, w(0.7, 3)) * 0.8; S.nozzle = ease(S.nozzle, S.thrust || 0, 1 - Math.exp(-dt * 5)); return; }
    if (stage()) { const k = 1 - Math.exp(-dt * 2), A = SF.stage.track; S.pitch = ease(S.pitch || 0, 0, k); S.brake = ease(S.brake, 0, k); S.ailerons = ease(S.ailerons, A ? A.bank * 0.35 : 0, k); S.rudders = ease(S.rudders, A ? A.bank * 0.2 : 0, k); S.nozzle = ease(S.nozzle, SF.stage.thrust, k); return; }
    const s = app.ship, k = 1 - Math.exp(-dt * 13), f = (v) => Math.max(-1, Math.min(1, (v || 0) / 1024)), thr = Math.max(0, f(s.thrust_control)), up = f(s.y_control); if (!(dt > 0)) return;
    S.brake = ease(S.brake, app.ctrl && app.ctrl.brake ? 1 : 0, k); S.pitch = ease(S.pitch || 0, up, k); S.ailerons = ease(S.ailerons, f(s.x_control), k); S.rudders = ease(S.rudders, f(s.z_control), k); S.nozzle = ease(S.nozzle, thr, 1 - Math.exp(-dt * (thr > S.nozzle ? 7 : 3.5)));
  }
  const pose = () => SF.shipModel.pose({ ailerons: [0.42 * S.ailerons, -0.34 * S.pitch], flaps: -0.30 * S.pitch + 0.55 * S.brake, rudders: [-0.44 * S.rudders, 0.42 * S.brake], nozzle: -0.035 + 0.165 * S.nozzle, nozzle2: -0.035 + 0.165 * S.nozzle });

  // ---- the fire: the nozzles take heat quickly and lose it slowly, the flame is there at once and gone at once. It is long while the ship gains speed and draws back when it has
  // it: the thrust key is held for minutes, and nothing under the ship may be hidden from behind for long
  const STEPS = [8, 16, 34];      // looks through the flame, by level
  function burn(app, sm, dt) {
    const G = show() && SF.garage, s = app.ship, run = G && G.part === 'engine' ? Math.max(0, Math.sin(Math.min(G.t % 4.4, 3.4) / 3.4 * Math.PI)) : 0, thr = G ? run : stage() ? SF.stage.thrust : Math.max(0, s.thrust_control) / 1024, full = thr > 0.85, go = (v, w, a, b) => ease(v, w, 1 - Math.exp(-dt / (w > v ? a : b))); if (!(dt > 0)) return;
    const gain = G ? 0 : (Math.abs(s.speed) - (S.speed === undefined ? Math.abs(s.speed) : S.speed)) / dt; S.speed = Math.abs(s.speed); S.push = ease(S.push || 0, full ? Math.max(0, Math.min(1, gain / 420)) : 0, 1 - Math.exp(-dt / 0.35));
    S.thrust = go(S.thrust || 0, thr, 0.10, 0.16); S.burn = go(S.burn || 0, full ? 0.28 + 0.72 * S.push : 0, 0.13, S.burn > 0.28 && full ? 0.7 : 0.20); S.heat = go(S.heat === undefined ? 0.32 : S.heat, 0.32 + 0.42 * thr + 0.36 * S.burn, 0.30, 1.5);
  }
  function fire(app, sm, t) {
    const F = S.fire, U = SF.shipSkin.U, s = sm.userData.scale, k = sm.scale.x || 1, m = SF.gfx.quality.models || 0, P = show() || stage() || app.ship.normalPerf || app.ship.perf, gilt = show() || stage() || !SF.shipMega ? 0 : SF.shipMega.light, lv = Math.max(0, Math.min(7, P ? P.engine | 0 : 3)) / 7 * (1 - gilt) + 2 * gilt, on = sm.visible && !app._inside && !app.top, thr = S.thrust || 0, B = S.burn || 0;
    // (in the dark the eye opens: there the same fire would be a white star)
    const A = SF.gfx.U.uAmbUp.value, dim = 0.60 + 0.40 * Math.min(1, (0.30 * A.x + 0.59 * A.y + 0.11 * A.z) / 0.20), dark = show() || S.hall > 0.5 ? 0.45 : (1 - dim) / 0.40, flick = 0.965 + 0.022 * Math.sin(t * 43) + 0.018 * Math.sin(t * 117.0 + 1.3) - (S.sick > 0.5 && Math.sin(t * 7.3) + Math.sin(t * 11.9 + 2.0) + 0.6 * Math.sin(t * 31.0) > 1.55 - S.sick * 0.4 ? 0.55 : 0), heat = Math.max(S.heat || 0.3, 0.34 * gilt) * (1 + (flick - 0.98) * 0.5); U.uShipHeat.value.set(heat * (0.94 + 0.10 * Math.min(lv, 1)), B, lv, on ? (0.10 + 0.55 * B + 0.35 * thr) * flick * k * k : 0);
    U.uShipNight.value = 0.10 + 0.50 * dark * dark; if (F) F.gain.value = 4.6 - 3.7 * dark;
    for (const i of [0, 1]) sm.localToWorld(U.uFlameAt.value[i].set((i ? 1.18 : -1.18) * s, 0.06 * s, (3.35 + 0.5 * B) * s)); if (!F) return;
    F.group.visible = on; if (!on) return; F.upper.visible = gilt > 0.5 && SF.shipMega.has('boost'); F.steps(STEPS[m]); if (app.fx.tex) F.noise.value = app.fx.tex.noise.value || app.fx.tex.noise;
    F.set(sm.matrixWorld, s); F.fire.set((1.05 + 1.35 * thr + (3.9 + 1.0 * lv) * B) * (0.975 + 0.05 * (flick - 0.94) * 10), B, (0.30 + 0.70 * thr + 0.25 * B) * flick * dim, lv);
  }
  // sf_main.js asks for the flames before the lights of the frame are gathered: what they throw on the world
  const pa = new THREE.Vector3();
  function plumes(app, sm, old) {
    return (fx, thr, time) => { if (!S.fire) return old(fx, thr, time); const s = sm.userData.scale, B = S.burn || 0, T = S.thrust || 0; sm.localToWorld(pa.set(0, 0.06 * s, (4.6 + 1.6 * B) * s)); const g = show() || !SF.shipMega ? 0 : SF.shipMega.light, c = (a, b) => a + (b - a) * g; fx.glow(pa.x, pa.y, pa.z, 7 + T * 3 + 6 * B, c(1.0 - 0.30 * B, 0.40), c(0.52 + 0.14 * B, 0.66), c(0.26 + 0.74 * B, 1.0), 0.12 + T * 0.30 + 0.85 * B); };
  }

  // ---- what hangs under the wings is what is in stock. A full rack is filled up again after a shot (one more comes down out of the wing), an empty one stays empty. What was
  // launched is remembered: sf_weapon_view.js lets it start from the place where it hung
  const PT = SF.shipParts, KIND = { atg: 1, ata: 2, bomb: 3, beam: 4, multi: 5, mine: 6, ecm: 7 }, ALL = { beam: 1, ecm: 1, multi: 1 }, M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3(), Z3 = new THREE.Vector3(0, 0, 1);
  class Stores {
    constructor(sm) {
      this.sm = sm; this.group = new THREE.Group(); this.group.name = 'ship:stores'; sm.add(this.group); this.mat = SF.shipSkin.material(SF.gfx.modelMaterial({ emissive: [1.15, 1.05, 0.95] }), true); this.mesh = {}; this.slots = {}; this.lod = -1; this.reset();
      this.whole = this.own(new THREE.Mesh(new THREE.BufferGeometry(), this.mat)); this.whole.visible = false; if (!SF.gfx.quality || SF.gfx.quality.models) this.make();
    }
    own(m) { m.frustumCulled = false; SF.gfx.castShadow(m); if (SF.app && SF.app._inside) { m.layers.disable(0); m.layers.disable(1); m.layers.enable(2); } this.group.add(m); return m; }
    make() { if (this.mesh.tip) return; for (const k in PT.SLOTS) this.add(k, PT.SLOTS[k].length); this.add('tip', 12); this.add('pylon', 8); this.add('rail', 8); }      // (LOW does not need them, nor their shader, before somebody opens the page SHIP)
    add(k, n) { const m = this.mesh[k] = new THREE.InstancedMesh(new THREE.BufferGeometry(), this.mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.name = 'store:' + k; this.own(m); const v = this.mat.uniforms.uShipPick, U = SF.shipSkin.U.uShipPick.value; m.onBeforeRender = (r, s, c, g, mat) => { if (mat !== this.mat) return; v.value.set(m.userData.pick || 0, U.y, U.z, U.w); mat.uniformsNeedUpdate = true; }; }
    pick(k, code) { this.mesh[k].userData.pick = code; }      // (the page SHIP lights one kind up)
    reset() { for (const k in PT.SLOTS) this.slots[k] = PT.SLOTS[k].map(() => ({ on: false, wait: 0, size: 0 })); this.mount = {}; this.turn = {}; this.fresh = true; }
    level(lod) { if (this.lod === lod) return; this.lod = lod; this.note = ''; this.whole.visible = false; if (lod < 2) { this.make(); for (const k in this.mesh) this.mesh[k].geometry = PT.geometry(k, lod); } else for (const k in this.mesh) this.mesh[k].visible = false; }
    // LOW: all that hangs there is one mesh, put together anew when the stock changes. One call for the card instead of eight. L: [name, place, height] ...
    bundle(L) {
      const G = this.whole.geometry; this.whole.visible = L.length > 0; if (G.index) G.dispose(); if (!L.length) return; const P = L.map(([k, p]) => { this.place(p, 1); return [PT.geometry(k, 2), M4.clone()]; }), g = new THREE.BufferGeometry(), A = P[0][0].attributes, to = {}; let n = 0, m = 0, v = 0, i = 0; for (const [q] of P) { n += q.attributes.position.count; m += q.index.count; }
      for (const k in A) { to[k] = new THREE.BufferAttribute(new A[k].array.constructor(n * A[k].itemSize), A[k].itemSize, A[k].normalized); g.setAttribute(k, to[k]); } const I = new Uint16Array(m), p = to.position.array, q = to.normal.array;
      for (const [h, M] of P) {
        const c = h.attributes.position.count, e = M.elements, J = h.index.array; for (const k in to) to[k].array.set(h.attributes[k].array, v * to[k].itemSize);
        for (let j = v; j < v + c; j++) { const a = j * 3, b = j * 4, x = p[a], y = p[a + 1], z = p[a + 2], u = q[b], w = q[b + 1], t = q[b + 2]; for (let r = 0; r < 3; r++) { p[a + r] = e[r] * x + e[4 + r] * y + e[8 + r] * z + e[12 + r]; q[b + r] = e[r] * u + e[4 + r] * w + e[8 + r] * t; } }
        for (let j = 0; j < J.length; j++) I[i++] = J[j] + v; v += c;
      }
      g.setIndex(new THREE.BufferAttribute(I, 1)); this.whole.geometry = g;
    }
    // one leaves: from which place (model units), or null when none of its kind hangs there
    leave(k) { const L = this.slots[k], n = L.length; for (let i = 0; i < n; i++) { const j = ((this.turn[k] || 0) + n - 1 - i) % n; if (!L[j].on) continue; this.turn[k] = (this.turn[k] || 0) + n - 1; if (!ALL[k]) { L[j].on = false; L[j].wait = 1.3; L[j].size = 0; } return PT.SLOTS[k][j]; } return null; }
    place(p, size, up) { const s = this.sm.userData.scale; return M4.compose(P3.set(p[0] * s, (p[1] + (up || 0)) * s, p[2] * s), Q4.setFromAxisAngle(Z3, p[3] || 0), S3.setScalar(size)); }
    put(k, i, p, size, up) { this.mesh[k].setMatrixAt(i, this.place(p, size, up)); }
    update(w, dt) {
      const now = this.fresh, one = this.lod > 1; this.fresh = false; let same = !now, note = ''; this.gap = Math.max(0, (this.gap || 0) - dt);
      for (const k in this.slots) {
        const L = this.slots[k], n = w[KIND[k]] | 0, want = Math.min(L.length, ALL[k] ? (n > 0 ? L.length : 0) : n); let full = 0; for (const q of L) if (q.on) full++; if (n > 0) this.mount[k] = true;
        for (let i = L.length - 1; i >= 0 && full > want; i--) if (L[i].on) { L[i].on = false; full--; } for (let i = 0; i < L.length && full < want; i++) if (!L[i].on && (L[i].wait <= 0 || now)) { if (!now) { if (this.gap > 0) break; this.gap = 0.10 + 0.05 * Math.random(); heard('rack.fill', { rate: 0.94 + 0.12 * Math.random(), db: -5 }); } L[i].on = true; full++; }      // (one after the other, each with its sound)
        for (const q of L) { if (q.wait > 0) q.wait -= dt; const z = q.on ? (now || one ? 1 : Math.min(1, q.size + dt / 0.45)) : 0; if (z !== q.size) same = false; q.size = z; note += q.on ? 1 : 0; }
      }
      note += Math.min(12, w[KIND.multi] | 0) + Object.keys(this.mount).join(); if (same && note === this.note) return; this.note = note;      // (as it was: nothing to send to the card)
      const n = Math.min(12, w[KIND.multi] | 0), tip = (i) => { const b = PT.SLOTS.multi[i & 1], c = i >> 1; return [b[0] + (c % 3 - 1) * 0.108, b[1] + (c < 3 ? 0.056 : -0.056), b[2] - 0.655]; };
      if (one) { const L = []; for (const k in this.slots) this.slots[k].forEach((q, i) => { if (q.on) L.push([k, PT.SLOTS[k][i]]); }); for (const k in PT.MOUNTS) if (this.mount[k]) for (const [name, ...p] of PT.MOUNTS[k]) L.push([name, p]); for (let i = 0; i < n; i++) L.push(['tip', tip(i)]); return this.bundle(L); }
      for (const k in this.mesh) this.mesh[k].count = 0;
      for (const k in this.slots) this.slots[k].forEach((q, i) => { if (q.size > 0) { const z = q.size * q.size * (3 - 2 * q.size); this.put(k, this.mesh[k].count++, PT.SLOTS[k][i], 0.35 + 0.65 * z, (1 - z) * 0.16); } });
      for (const k in PT.MOUNTS) if (this.mount[k]) for (const [name, ...p] of PT.MOUNTS[k]) this.put(name, this.mesh[name].count++, p, 1);
      for (let i = 0; i < n; i++) this.put('tip', this.mesh.tip.count++, tip(i), 1);
      for (const k in this.mesh) { const m = this.mesh[k]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.count > 0; }
    }
  }
  const heard = (id, o) => { const A = SF.app && SF.app.audio; if (A && A.play) A.play(id, o); };
  // the player's shots of this tick: which place on the ship each came from. S.left: entry of the ships list -> { at, tick }
  S.left = new Map(); S.Stores = Stores;
  function launches(app) {
    const g = app.game, T = SF.WEAPON_TYPE, w = app.ship.perf.weapons, multi = w[KIND.multi], many = S.multi !== undefined && multi < S.multi; S.multi = multi; for (const e of S.left.keys()) if (!e.alive) S.left.delete(e); if (!S.stores) return;
    for (const v of g.arsenal.events) { if (v.type !== 'launch' || v.e.owner !== g.proxy) continue; const k = v.e.type === T.AIR_TO_GROUND ? 'atg' : v.e.type === T.AIR_TO_AIR ? (many ? 'multi' : 'ata') : v.e.type === T.MEGA_BOMB ? 'bomb' : v.e.type === T.MINE ? 'mine' : ''; if (!k) continue; const at = S.stores.leave(k); if (at) { S.left.set(v.e, { at, tick: g.ticks }); if (k !== 'mine') heard('rail.off', { db: many ? -5 : -2, minGap: 0.04 }); } }
  }

  // ---- the legs: only in the mothership's bay. They come down when she takes the ship in, then it settles on them; at the launch it lifts off and they fold away. The
  // simulation holds the ship one eighth of a cell above the floor: only its picture sinks. A soft shadow under it, because no sun gets in there
  const FLOOR = SF.CELL / 8, SHADE_FS = 'varying vec2 vP; uniform float uK; float soft(vec2 p, vec2 r, float e) { return 1.0 - smoothstep(1.0 - e, 1.0 + e, length(p / r)); } void main() { vec2 p = vec2(abs(vP.x), vP.y); float body = soft(p - vec2(0.0, -1.0), vec2(1.35, 5.0), 0.55), eng = soft(p - vec2(1.18, 0.9), vec2(0.95, 2.6), 0.6), lead = -0.95 + (p.x - 1.4) * 0.42, wing = smoothstep(lead - 0.5, lead + 0.7, p.y) * smoothstep(2.5, 1.2, p.y) * smoothstep(5.9, 4.6, p.x), feet = max(soft(p - vec2(1.18, 0.40), vec2(0.36, 0.40), 0.6), soft(p - vec2(0.0, -2.72), vec2(0.24, 0.28), 0.6)); float a = max(max(body, eng) * 0.66, wing * 0.50); a = 1.0 - (1.0 - a) * (1.0 - 0.75 * feet); gl_FragColor = vec4(0.0, 0.0, 0.0, a * uK); }';
  class Gear {
    constructor(sm, mat) {
      const s = sm.userData.scale; this.sm = sm; this.group = new THREE.Group(); this.group.name = 'ship:gear'; sm.add(this.group); this.legs = PT.LEGS.map((q) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.position.set(q.at[0] * s, q.at[1] * s, q.at[2] * s); m.userData.q = q; return m; });
      this.doors = PT.DOORS.map((q) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.position.set(q[0] * s, q[1] * s, q[2] * s); m.userData.side = q[3]; return m; }); for (const m of this.legs.concat(this.doors)) { m.frustumCulled = false; SF.gfx.castShadow(m); this.group.add(m); }
      this.shade = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShaderMaterial({ uniforms: { uK: { value: 0 } }, vertexShader: 'varying vec2 vP; void main() { vP = vec2(position.x, -position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: SHADE_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
      this.shade.rotation.x = -Math.PI / 2; this.shade.scale.setScalar(s); this.shade.renderOrder = 1; this.shade.frustumCulled = false; this.group.add(this.shade); this.lod = -1; this.out = 0; this.down = 0; this.v = 0; this.group.visible = false;
    }
    level(lod) { if (this.lod === lod) return; this.lod = lod; for (const m of this.legs) m.geometry = PT.geometry(m.userData.q.kind, lod); for (const m of this.doors) m.geometry = PT.geometry('door', lod); }
    // st: SF.DOCKING of now; near: she pulls the ship in already; now: no movement, it stands there (a mission begins)
    update(st, near, now, dt) {
      const D = SF.DOCKING, want = st === D.ENTER || st === D.FIXED || near, stand = st === D.FIXED && this.out > 0.75; if (now) { this.out = this.down = st === D.FIXED ? 1 : 0; this.v = 0; }
      this.out = Math.max(0, Math.min(1, this.out + (want ? dt / 0.75 : -dt / 0.55)));
      if (stand || this.down > 0.001) { const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { this.v += ((stand ? 1 : 0) - this.down) * (stand ? 34 : 90) * h; this.v *= Math.exp(-h * (stand ? 8.2 : 17)); this.down += this.v * h; } if (!stand && this.down < 0.002) { this.down = 0; this.v = 0; } }
      const o = this.out * this.out * (3 - 2 * this.out), door = Math.min(1, this.out * 2.2); this.group.visible = this.out > 0.001; if (!this.group.visible) return 0;
      for (const m of this.legs) m.rotation.x = m.userData.q.fold * (1 - o); for (const m of this.doors) m.rotation.z = m.userData.side * -1.5 * (1 - door); const k = this.sm.scale.x || 1, s = this.sm.userData.scale, drop = Math.max(0, this.down) * (FLOOR / k - PT.DECK * s);
      this.shade.position.y = drop - FLOOR / k + 0.012; this.shade.material.uniforms.uK.value = Math.min(1, 0.45 + 0.55 * this.down) * (st === D.OUT ? 0 : 1) * o; this.shade.visible = st !== D.OUT; return drop * k;
    }
  }
  // ---- victories under the cockpit, on both sides: a small arrow for every five fighters shot down, a star for every cruiser (the pilot's record, sf_pilot.js)
  class Tally {
    constructor(sm, mat) { this.sm = sm; this.n = -1; this.group = new THREE.Group(); sm.add(this.group); this.mesh = ['tally', 'prize'].map((k, i) => { const m = new THREE.InstancedMesh(PT.geometry(k, 0), mat, i ? 12 : 96); m.count = 0; m.frustumCulled = false; m.name = 'ship:' + k; this.group.add(m); return m; }); }
    update() {
      const K = SF.pilot && SF.pilot.d && SF.pilot.d.kills, f = K ? Math.min(40, Math.floor((K.fighter | 0) / 5)) : 0, c = K ? Math.min(6, K.cruiser | 0) : 0, n = f * 100 + c; if (n === this.n) return; this.n = n; const s = this.sm.userData.scale, X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(); this.mesh[0].count = f * 2; this.mesh[1].count = c * 2;
      const put = (m, i, side, a, z, k) => { const q = SF.shipModel.skinAt(a, z); Z.set(q.n[0] * side, q.n[1], q.n[2]); X.set(0, 0, -1).addScaledVector(Z, Z.z).normalize(); Y.crossVectors(Z, X); if (Y.y < 0 && m === this.mesh[1]) { Y.negate(); X.negate(); }      // (a star stands upright, an arrow points ahead)
        M4.makeBasis(X.clone().multiplyScalar(k), Y.clone().multiplyScalar(k), Z.clone().multiplyScalar(k)); M4.setPosition((q.p[0] * side + Z.x * 0.004) * s, (q.p[1] + Z.y * 0.004) * s, (q.p[2] + Z.z * 0.004) * s); m.setMatrixAt(i, M4); };
      for (const side of [-1, 1]) { const o = side > 0 ? 1 : 0; for (let i = 0; i < f; i++) put(this.mesh[0], i * 2 + o, side, 73 + 8.5 * Math.floor(i / 10), -2.72 + (i % 10) * 0.128, 1.4); for (let i = 0; i < c; i++) put(this.mesh[1], i * 2 + o, side, 60.5, -2.66 + i * 0.20, 1.25); } for (const m of this.mesh) m.instanceMatrix.needsUpdate = true;
    }
  }
  const HALL = [0.38, 0.40, 0.44], up = new THREE.Vector3(), hang = (app, sm) => { if (S.stores) return; S.stores = new Stores(sm); S.gear = new Gear(sm, S.stores.mat); if (SF.gfx.quality.models) S.tally = new Tally(sm, S.stores.mat); if (app._inside) sm.traverse((q) => { q.layers.disable(0); q.layers.disable(1); q.layers.enable(2); }); };
  // what one hears of it: the legs, the weight that comes down on them, the hall
  function sounds(app, st, now, inside) {
    const g = S.gear, D = SF.DOCKING, F = app.front, quiet = !!(F && F.isOpen), out = st === D.ENTER || st === D.FIXED || !!(app.dock && app.dock.state === 'pull'), stood = st === D.FIXED && g.down > 0.35;
    if (!now && !quiet) { if (out !== S.legs) heard(out ? 'gear.down' : 'gear.up'); if (stood && !S.stood) heard('gear.settle'); } S.legs = out; S.stood = stood; hum(app, inside && !quiet);
  }
  const hum = (app, on) => { if (app.audio && app.audio.loop && (on || S.hums)) { S.hums = on; app.audio.loop('bayhum', 'bay.hum', on, { db: 0 }); } };
  function parts(app, sm, dt) {
    // (the page SHIP shows its parts one by one, on LOW too: there it is HIGH's level. The marks of his victories nobody could read on LOW)
    const m = SF.gfx.quality.models || 0, G = show(), M = !stage() && app.game && app.game.mm, st = M ? M.dock.status : 0, now = S.begin, U = SF.shipSkin.U, lod = m || G ? Math.max(0, 1 - (m >> 1)) : 2, pull = !!(app.dock && app.dock.state === 'pull'); S.begin = false; if (!S.stores) hang(app, sm); else if (!st && S.hums) hum(app, false);
    S.stores.level(lod); if (m || G || st || pull) S.gear.level(Math.min(lod, 1)); if (m && !S.tally) S.tally = new Tally(sm, S.stores.mat); if (S.tally) { S.tally.group.visible = m > 0; if (m) S.tally.update(); } S.stores.update((G || stage() || app.ship.perf || {}).weapons || [], dt);
    if (G) { S.gear.update(SF.DOCKING.FIXED, false, true, dt); U.uShipHall.value.set(0.29, 0.30, 0.32).multiplyScalar(SF.garage.lit); U.uShipSky.value = 0.16; S.begin = true; hum(app, true); return; }
    const inside = st === SF.DOCKING.FIXED || st === SF.DOCKING.ENTER; S.hall = now ? (inside ? 1 : 0) : ease(S.hall || 0, inside ? 1 : 0, 1 - Math.exp(-dt / 0.3)); U.uShipHall.value.set(...HALL).multiplyScalar(S.hall); U.uShipSky.value = 1 - 0.55 * S.hall;
    const drop = S.gear.update(st, pull, now, dt); if (S.gear.out > 0.5 && sm.visible && SF.gfx.lights && SF.gfx.lights.put) { const s = sm.userData.scale; sm.localToWorld(pa.set(0, -0.72 * s, -4.4 * s)); SF.gfx.lights.put(pa.x, pa.y - drop, pa.z, 3.2, 1.0, 0.94, 0.84, 1.6 * S.gear.out); }      // (the lamp on the nose leg)
    sounds(app, st, now, inside);
    if (drop > 1e-4) { sm.position.addScaledVector(up.set(0, 1, 0).applyQuaternion(sm.quaternion), -drop); sm.updateMatrixWorld(true); }
  }

  // ---- shields and scars. Whatever strikes lights up the shell of the shields on that side: blue while they are strong, amber, red when they are nearly gone. What they let through
  // burns the paint; the burnt places stay until the mothership has the ship, or a crystal gave the shields back, or they have been whole for a while. Below a third it smokes,
  // below a sixth the engines stutter. All of it is told by app.events (sf_aim.js) and the shields of now
  const COOL = [[0.16, 0.55, 1.0], [1.0, 0.44, 0.07], [1.0, 0.10, 0.03]], SC = SF.shipSkin.SCARS; S.scars = []; S.strong = 1;
  const strength = (s) => Math.max(0, Math.min(1, s.shields / Math.max(1, s.maxShields || (s.perf ? s.perf.shields << 5 : 32) || 32)));
  // the place on the hull that looks to where it came from: the best of some corners of the mesh
  function place(sm, d) {
    const h = sm.children[0] && sm.children[0].children.find((q) => q.geometry && !q.material.transparent), A = h && h.geometry.getAttribute('position'), N = h && h.geometry.getAttribute('normal'); if (!A || !N) return null; let best = -1e9, at = null; const s = sm.userData.scale;
    for (let i = 0; i < 160; i++) { const j = (Math.random() * A.count) | 0, x = A.getX(j) / s, y = A.getY(j) / s, z = A.getZ(j) / s, f = N.getX(j) * d[0] + N.getY(j) * d[1] + N.getZ(j) * d[2]; if (f < 0.25 || z > 2.2 || (y > 0.36 && Math.abs(x) < 0.6 && z < -0.3 && z > -2.7)) continue;      // (not on the pilot's glass)
      const v = f + (x * d[0] + y * d[1] * 2 + z * d[2]) * 0.13 + 0.45 * N.getY(j) + 0.15 * N.getZ(j) + Math.random() * 0.8 - (S.scars.some((q) => Math.hypot(q.x - x, q.y - y, q.z - z) < 0.7) ? 1.2 : 0); if (v > best) { best = v; at = [x, y, z]; } }
    return at;
  }
  function struck(app, sm) {
    const E = app.events, s = app.ship, f = strength(s); if (f - S.strong > 0.22) for (const q of S.scars) q.heal = 1; S.strong = f; if (!E || E.at === undefined || E.at === S.heard) return; S.heard = E.at;      // (each list once, whoever of the two is called first)
    for (const e of E) {
      if (e.t !== 'hurt') continue; const a = (e.dir || 0) * Math.PI / 180, u = (e.up || 0) * Math.PI / 180, d = [Math.sin(a) * Math.cos(u), Math.sin(u), -Math.cos(a) * Math.cos(u)], c = COOL[f > 0.6 ? 0 : f > 0.3 ? 1 : 2]; if (S.fire) S.fire.strike(d, c, 0.45 + 0.55 * e.power);
      if (!(e.lost > 0) || (f > 0.85 && e.power < 0.35)) continue; const at = place(sm, d); if (!at) continue; if (S.scars.length >= SC) S.scars.shift(); S.scars.push({ x: at[0], y: at[1], z: at[2], r: 0.36 + 0.34 * e.power + 0.10 * Math.random(), hot: 1, size: 0, seed: Math.random() * 7, heal: 0 });
    }
  }
  function hurt(app, sm, dt) {
    const U = SF.shipSkin.U, s = sm.userData.scale, f = stage() ? 1 : strength(app.ship), M = !stage() && app.game && app.game.mm, st = M ? M.dock.status : 0, L = S.scars, fx = app.fx, seen = sm.visible && !app._inside && !app.top;
    if (stage()) L.length = 0; if (dt > 0) { if (st === SF.DOCKING.FIXED) for (const q of L) q.heal = Math.max(q.heal, 0.4); S.whole = f > 0.995 ? (S.whole || 0) + dt : 0; if (S.whole > 25 && L.length && !L.some((q) => q.heal)) { L[0].heal = 0.25; S.whole = 13; } }
    for (let i = L.length - 1; i >= 0; i--) { const q = L[i]; q.hot = Math.max(0, q.hot - dt * (q.hot > 0.4 ? 0.35 : 0.10)); q.size = q.heal ? q.size - dt * q.heal : Math.min(1, q.size + dt * 9); if (q.heal && q.size <= 0) L.splice(i, 1); }
    for (let i = 0; i < SC; i++) { const q = L[i], v = U.uScar.value[i]; if (q) { v.set(q.x * s, q.y * s, q.z * s, q.r * Math.max(0.001, q.size) * s); U.uScarK.value[i].set(q.hot * (0.5 + 0.5 * q.size), q.seed); } else v.w = 0; }
    // the smoke comes out of the oldest wound, thin, and leaves below the pilot's line of sight
    if (show()) { for (let i = 0; i < SC; i++) U.uScar.value[i].w = 0; S.sick = 0; if (S.fire && SF.garage.part === 'shields' && dt > 0 && Math.floor(SF.garage.t / 1.1) !== S.ring) { S.ring = Math.floor(SF.garage.t / 1.1); const a = S.ring * 2.4, lv = show().shields / 7; S.fire.strike([Math.sin(a), 0.25 + 0.5 * Math.abs(Math.sin(a * 0.7)), Math.cos(a)], SF.garage.next ? [0.30, 0.75, 1.2] : COOL[0], 0.35 + 0.65 * lv); } return; }
    S.sick = app.ship.dead ? 0 : Math.max(0, 1 - f / 0.34); if (!(dt > 0) || !seen || S.sick <= 0 || app.ship.god) return; const q = L[0] || { x: 1.18, y: -0.3, z: 1.6 }, w = pa.set(q.x * s, Math.min(q.y, 0.1) * s, Math.max(q.z, 0.6) * s); sm.localToWorld(w); const k = S.sick;
    if (fx.trail) fx.trail(sm, w.x, w.y, w.z, { w0: 0.05 + 0.05 * k, w1: 0.55 + 0.75 * k, life: 1.0 + 0.7 * k, c: [0.115, 0.105, 0.10], a: 0.22 + 0.34 * k, hot: k > 0.5 ? 0.7 : 0.25, cool: 0.12, step: 0.9 });
    // (the trail alone lies along his line of sight, hidden behind the hull: torn puffs beside it are what he sees, from behind and by looking back)
    const vx = -(app.ship.x_vel || 0) / 16777216 * 200, vy = (app.ship.z_vel || 0) / 16777216 * 200, vz = (app.ship.y_vel || 0) / 16777216 * 200, r3 = (v) => (Math.random() - 0.5) * 2 * v;
    if (fx.add && !fx.space) for (S.puff = (S.puff || 0) + dt * (9 + 15 * k); S.puff >= 1; S.puff--) { const h = 0.86 + 0.12 * Math.random(); fx.add(w.x + r3(0.2), w.y + r3(0.15), w.z + r3(0.2), { v: [vx * h + r3(3.2), vy * h + 1.4 + 2.6 * Math.random(), vz * h + r3(3.2)], s0: 0.35, s1: 1.7 + 1.9 * Math.random() + 1.2 * k, life: 0.6 + 0.5 * Math.random(), c: [0.050, 0.046, 0.044], a: 0.34 + 0.38 * k, drag: 0.9, f0: 0.35, fin: 0.03, heat: k > 0.45 ? 0.9 : 0, cool: 0.10 }); }
    if (Math.random() < dt * (1.5 + 7 * k)) { fx.sparks(w.x, w.y, w.z, 2 + ((4 * k) | 0), 7, 0.05, [3.2, 1.5, 0.5], 0.45, 0.4); fx.glow(w.x, w.y, w.z, 2.4, 1.0, 0.6, 0.25, 0.25); }
  }

  SF.addPart({
    map(app) { const sm = app.shipMesh; if (!sm || !SF.gfx.fxScene) return; if (!S.fire && SF.ShipFire) { S.fire = new SF.ShipFire(); S.fire.steps(STEPS[(SF.gfx.quality && SF.gfx.quality.models) || 0]); SF.gfx.fxScene.add(S.fire.group); sm.userData.plumes = plumes(app, sm, sm.userData.plumes); } if (SF.gfx.quality) hang(app, sm); if (!S.wreck && SF.ShipWreck) S.wreck = new SF.ShipWreck(app.scene); if (S.wreck) S.wreck.clear(); },
    start() { S.begin = true; S.scars.length = 0; S.strong = 1; S.whole = 0; S.heard = -1; S.left.clear(); S.multi = undefined; S.speed = undefined; if (S.stores) S.stores.reset(); },
    tick(app) { if (!app.game || !app.game.arsenal || !app.ship) return; launches(app); if (S.wreck) for (const e of app.game.combat.events) if (e.type === 'playerDestroyed' && !app.watching) S.wreck.burst(app); if (app.shipMesh) struck(app, app.shipMesh); },
    frame(app, camera, dt) {
      const sm = app.shipMesh; if (!sm || !SF.shipModel || !app.ship) return; const G = SF.garage; if (G && G.on && !(app.front && app.front.screen === 'ship')) { G.hide(); if (S.stores) S.stores.fresh = true; }      // (the page was shut)
      dress(app, sm); parts(app, sm, dt); hurt(app, sm, dt); burn(app, sm, dt); fire(app, sm, app.time); if (S.fire) S.fire.step(dt); if (S.wreck) S.wreck.update(app, dt);
      steer(app, dt); pose();
    },
  });
})(window.SF = window.SF || {});
