// sf_mother_view.js — draws the motherships (ships of type 33; model: sf_models_mother.js), whole, hurt and in pieces. SF.BigShipView hands them over; the
// poses are the sim's. Several sisters may fly at once: they share the geometry, each has its own materials (damage, colour of her lamps).
//   - five parts, one for each collision group, each with its own level of detail by its distance to the eye (she is 147 m long); the inside of the bay is
//     drawn only for eyes behind her mouth
//   - five levels of detail (LEVEL below). The far ones are ready before the mission starts, the close ones are built in small steps while it runs (SF.workshop):
//     until then the next coarser one is shown. Near at the start, or in a scene of the bench: at once. Her shadow is drawn from a coarser level than she is
//   - her lamps are in the vertices already (bake in sf_models_mother.js); near the eye they are also given to SF.gfx.lights, so they shine on the player's ship
//   - hurt: soot and holes come with uDamage, fire and blasts with sf_wrecks.js; here the power fails (fx.power), the hall turns to alarm light, an engine coughs
//   - the end: each of her five parts that the simulation throws flies as it says, torn open where it broke off; the others are seen too, until they burst
//   - shot at by the player she turns against him (the original's rule): all her lamps go red at once
// Reads the game, never writes it; Math.random only.
(function (root) {
  'use strict';
  const SF = root.SF, S = SF.MODEL_SCALE, P24 = 16777216, RL = (1 << 20) - 1, BAY = 5;
  const OURS = [1.10, 1.05, 0.95], FOE = [1.35, 0.95, 0.85], RED = [1.5, 0.16, 0.07], HALL = [1.05, 1.05, 1.02];
  // seen from afar: the lamps at her ends [x, y, z (metres), colour of ours, colour of a foe], a double flash one after the other
  const ENDS = [[48.6, 4, 26.5, [0.15, 1.6, 0.5]], [-48.6, 4, 26.5, [2.0, 0.16, 0.06]], [0, 46, 8, [2.0, 0.16, 0.06]], [0, 11.6, -101, [1.4, 1.5, 1.7]], [0, 33, 32, [1.4, 1.5, 1.7]]];
  // the levels: 0 ULTRA close, 1 HIGH close, 2 HIGH from some 18 cells on and LOW close (few sides, nothing smaller than 0.3 m), 3 the middle distance, 4 far away.
  // [level of detail, things smaller than this are left out], and NEED: how large (metres) the smallest thing is that a level lacks; SHADE: the finest level each quality casts a shadow from
  const LEVEL = [[0], [1], [2, 0.3], [2], [3]], NEED = [0, 0.25, 0.4, 0.9, 2.8], MID = 3, LAST = 4, SHADE = [4, 2, 1];
  class MotherView {
    constructor(scene, host) { if (SF.gfx.early && !MotherView.glass) MotherView.glass = SF.gfx.early(SF.gfx.modelMaterial({ transparent: true }));      // her windows: the first flight stood still for a second until this shader was translated
     
      this.scene = scene; this.host = host; this.sets = new Map(); this.items = new Map(); this.wrecks = new Map(); this.pv = new SF.PassView(); this.count = 0; this.eye = new THREE.Vector3();
      SF.onPass(scene, (cam, high) => { if (!cam.isPerspectiveCamera || !this.items.size && !this.wrecks.size) return; this.eye.setFromMatrixPosition(cam.matrixWorld); this.pv.set(cam, high); for (const it of this.items.values()) this._levels(it); for (const w of this.wrecks.values()) this._wreckLevel(w); });      // the shadow maps draw what the last picture drew
      this.pose = { pos: new THREE.Vector3(), q: new THREE.Quaternion() }; this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._c = new THREE.Vector3(); this._l = new THREE.Vector3(); this._inv = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._qi = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._tint = [1, 1, 1];
    }
    get models() { return SF.gfx.quality ? SF.gfx.quality.models : 1; }
    get base() { return 2 - this.models; }                         // the finest level each quality draws: LOW 2, HIGH 1, ULTRA 0
    // the level for something d away: what is missing there is smaller than a pixel or two
    _slot(d) { const V = this.pv, px = S * V.k / Math.max(1, d); let l = this.base; while (l < LAST && NEED[l + 1] * px < V.tol) l++; return l; }
    // one part of one side's model at one level: { l, opaque, glass, lamps, box, mids, engines }, built now if it is not there yet
    part(rec, side, g, l) { const key = side * 100 + g * 10 + l; if (!this.sets.has(key)) { const S = this._steps(rec, side, g, l); let r = S.next(); while (!r.done) r = S.next(); this._ready(key, r.value); } return this.sets.get(key); }
    _ready(key, p) { if (!this.sets.has(key)) this.sets.set(key, p); }
    *_steps(rec, side, g, l) {
      const m = yield* SF.motherSteps(rec, { side, lod: LEVEL[l][0], miss: LEVEL[l][1], only: [g === BAY ? 'bay' : g], bake: g === BAY ? this.base === 0 ? 0.62 : 0.85 : 1 }), mb = g === BAY ? m.bay : m.parts[g], G = yield* mb.geometry(S), p = { l, opaque: G.opaque, glass: G.translucent, lamps: mb.lamps, box: G.opaque.boundingBox, mids: null, engines: m.engines };
      if (l === MID && g < BAY) {                                    // decks that look up: where a hurt one burns
        const V = mb.verts, up = []; p.mids = []; for (let i = 0; i < V.length; i += 16) if (V[i + 4] > 0.9 && V[i + 12] < 0.35 && V[i + 1] > 7 && V[i + 1] < 13) up.push(i); for (let k = 0; k < 6 && up.length; k++) { const i = up[Math.floor(((k * 0.618 + g * 0.21) % 1) * up.length)]; p.mids.push([-V[i] / 16, V[i + 2] / 16, V[i + 1] / 16]); }
      }
      return p;
    }
    // the best there is of a part for level l; what is missing goes to the front of the work list
    _best(rec, side, g, l) {
      const key = side * 100 + g * 10 + l, p = this.sets.get(key); if (p) return p; if (l >= MID || this.hurry()) return this.part(rec, side, g, l);
      if (!SF.workshop.first('mother' + key)) SF.workshop.add('mother' + key, this._steps(rec, side, g, l), (q) => this._ready(key, q), true); for (let n = 1; l + n < LAST; n++) { const q = this.sets.get(key + n); if (q) return q; } return this.part(rec, side, g, MID);
    }
    hurry() { const A = SF.app; return !A || !!A.sceneRunning || !!A.freeze || !!A._bench; }      // a picture is being taken: nothing half done
    // before the first frame of a mission: how she looks from afar now, the close levels put on the work list; if she is near (or dist is not given) those of HIGH now
    prepare(rec, side, dist) {
      let n = 0; for (const l of [MID, LAST]) for (let g = 0; g <= BAY; g++) { this.part(rec, side, g, l); n++; }
      for (let l = MID - 1; l >= this.base; l--) for (let g = 0; g <= BAY; g++) { const key = side * 100 + g * 10 + l; if (l && !(dist > 14)) this.part(rec, side, g, l); else if (!this.sets.has(key)) SF.workshop.add('mother' + key, this._steps(rec, side, g, l), (q) => this._ready(key, q)); n++; } return n;
    }
    _item(e) {
      const side = this.host._side(e), mats = [0, 1].map((h) => { const o = { emissive: h ? HALL : side ? OURS : FOE }; return { solid: SF.gfx.modelMaterial(o), glass: SF.gfx.modelMaterial(Object.assign({ transparent: true }, o)) }; }), group = new THREE.Group(), it = { rec: e.rec, group, side, mats, lv: [], now: [], box: [], solid: [], glass: [], shade: [], red: 0, cough: 0, mids: [], gone: {} }; group.name = 'mothership';
      for (let g = 0; g <= BAY; g++) {
        const p = this.part(e.rec, side, g, MID), m = mats[g === BAY ? 1 : 0], a = new THREE.Mesh(p.opaque, m.solid), b = new THREE.Mesh(p.glass || p.opaque, m.glass), c = new THREE.Mesh(p.opaque, m.solid); a.name = b.name = 'mothership:' + g; b.name += ':glass'; b.visible = false; b.renderOrder = 2;
        c.name = 'mothership:' + g + ':shadow'; c.layers.set(1); group.add(a, b, c); it.solid.push(a); it.glass.push(b); it.shade.push(c); it.lv.push(MID); it.now.push(p); it.box.push(p.box);
      }
      this.scene.add(group); this.items.set(e, it); return it;
    }
    begin(dt, fx) { if (SF.workshop.length) SF.workshop.run(3); this.count = 0; for (const it of this.items.values()) it.seen = false; for (const w of this.wrecks.values()) w.seen = false; if (fx) this._flying(dt, fx); }
    end() { for (const [e, it] of this.items) if (!it.seen) { if (!e.alive) this._burst(e, it); this._drop(it); this.items.delete(e); } for (const [e, w] of this.wrecks) if (!w.seen) { this._drop(w); this.wrecks.delete(e); } }

    draw(e, alpha, refX, refY, time, dt, fx) {
      let it = this.items.get(e); if (it && it.side === 0 && this.host._side(e) === 1) { this._drop(it); it = null; } if (!it) it = this._item(e); it.seen = true; this.count++;
      const h = this.host, G = it.group; h.pose(e, alpha, refX, refY, { pos: G.position, q: G.quaternion }); G.updateMatrixWorld(true); const M = G.matrixWorld;
      const L = this._c.copy(h.cam).applyMatrix4(this._inv.copy(M).invert()), full = Math.max(1, e.perf && e.perf.shields ? e.perf.shields << 5 : 100), hurt = SF.clamp(1 - e.shields / full, 0, 1), power = fx && fx.power ? fx.power(e) : null, lamps = power ? 0.12 + 0.88 * power.lamps : 1; let near = 1e9;
      for (let g = 0; g < BAY; g++) near = Math.min(near, this._far(it, g, L));
      // ---- the colour of her lamps, her wounds
      const turned = it.side === 1 && h._side(e) === 0; it.red += ((turned ? 1 : 0) - it.red) * Math.min(1, dt * 2 + (dt ? 0 : 1)); const alarm = hurt > 0.45 ? 0.5 + 0.5 * Math.sin(time * 4.2) : 0, dmg = hurt < 0.12 ? 0 : 0.18 + 0.72 * (hurt - 0.12);
      it.mats.forEach((m, i) => { const from = i ? HALL : it.side ? OURS : FOE, k = Math.max(it.red, i ? alarm * 0.85 : 0); for (const q of [m.solid, m.glass]) { q.uniforms.uEmissiveTint.value.set(...from.map((v, j) => (v + (RED[j] - v) * k) * lamps)); q.uniforms.uDamage.value = i ? dmg * 0.5 : dmg; } });
      if (!fx) return;
      // ---- flames
      const foe = it.side === 0 || turned, P = foe ? SF.BIGSHIP_LIGHT[0] : [0.30, 0.62, 1.0], LG = SF.gfx.lights, flick = 0.94 + 0.08 * Math.sin(time * 41), D = near;
      if (dt > 0 && hurt > 0.6 && (it.cough -= dt) < -0.25) it.cough = Math.random() * 1.6; this.part(e.rec, it.side, 1, MID).engines.forEach((n, i) => {
        const k = (power ? 0.25 + 0.75 * power.thrust : 1) * (i && it.cough < 0 && hurt > 0.6 ? 0.15 : 1), r = n[3] * S, a = this._a.set(n[0] * S, n[1] * S, n[2] * S + 1.4).applyMatrix4(M), ax = a.x, ay = a.y, az = a.z, b = this._b.set(n[0] * S, n[1] * S, n[2] * S + 3 + 15 * flick * k).applyMatrix4(M);
        fx.spawnBeam(ax, ay, az, b.x, b.y, b.z, r * 1.85 * (0.7 + 0.3 * k), P[0], P[1], P[2], 1e-4, 0.95 * k, 3); fx.glow(ax, ay, az, 40, P[0], P[1], P[2], 1.0 * k); if (LG && LG.put && D < 260) LG.put(ax, ay, az, 26, P[0], P[1], P[2], 1.6 * k * flick, b.x, b.y, b.z);
      });
      // ---- lamps: near the eye as lights, from afar as points that keep a few pixels
      if (D > 90) { if (D < 1100) ENDS.forEach((q, i) => { const t = (time * 0.62 + i * 0.137) % 1; if (t > 0.05 && (t < 0.10 || t > 0.15) || lamps < 0.5) return; const a = this._a.set(q[0] * S, q[1] * S, q[2] * S).applyMatrix4(M), c = foe ? [2.0, 0.25, 0.08] : q[3]; fx.add(a.x, a.y, a.z, { s0: Math.max(2.0, D * 0.012), life: 1e-4, c, type: 2, seed: 0 }); }); if (L.z > 16) { const a = this._a.set(0, 2, 17.2).applyMatrix4(M); fx.glow(a.x, a.y, a.z, 26, foe ? 1 : 0.35, foe ? 0.2 : 0.95, foe ? 0.08 : 0.7, 0.8 * (0.65 + 0.35 * Math.sin(time * 2.6)) * lamps); } }
      else if (LG && LG.put) this._lights(it, e, M, L, time, lamps, Math.max(it.red, alarm * 0.85));
      if (hurt > 0.4 && dt > 0 && D < 900) { if (!it.mids.length) for (let g = 0; g < BAY; g++) it.mids.push(...(this.part(e.rec, it.side, g, MID).mids || [])); if (it.mids.length) h._burn(it, hurt, 0.31, dt, D, M, fx); }
    }
    _far(it, g, L) { const B = it.box[g]; return Math.hypot(Math.max(B.min.x - L.x, 0, L.x - B.max.x), Math.max(B.min.y - L.y, 0, L.y - B.max.y), Math.max(B.min.z - L.z, 0, L.z - B.max.z)); }
    // before a picture is drawn (the mirror has an eye of its own): every part at the level its distance asks for, with a little room so that nothing flickers between two
    _levels(it) {
      const L = this._l.copy(this.eye).applyMatrix4(this._inv.copy(it.group.matrixWorld).invert()), base = this.base, shade = SHADE[this.models];
      for (let g = 0; g <= BAY; g++) {
        const a = it.solid[g], b = it.glass[g], c = it.shade[g], d = this._far(it, g, L); if (g === BAY) { const on = L.z > 15.6 && d < 900 || d < 0.01; a.visible = c.visible = on; if (!on) { b.visible = false; continue; } }
        const n = this._slot(d * 0.94), f = this._slot(d * 1.06); let l = it.lv[g]; if (l < n || l > f) l = l < n ? n : f; it.lv[g] = l = Math.max(l, base); const p = it.now[g] = this._best(it.rec, it.side, g, l); if (a.geometry !== p.opaque) a.geometry = p.opaque; if (p.glass) b.geometry = p.glass; b.visible = !!p.glass;
        const q = this._best(it.rec, it.side, g, Math.max(l, shade)); if (c.geometry !== q.opaque) c.geometry = q.opaque;
      }
    }
    _wreckLevel(w) { const p = this._l.copy(w.m.geometry.boundingSphere.center).applyMatrix4(w.group.matrixWorld), l = Math.max(SHADE[this.models], this._slot(Math.max(1, p.distanceTo(this.eye) - w.m.geometry.boundingSphere.radius))); if (l !== w.lv) { const p = this._best(w.rec, w.side, w.g, l); w.lv = p.l; if (w.m.geometry !== p.opaque) w.m.geometry = p.opaque; } }
    // those of her lamps that stand near the eye. ULTRA takes a hundred, the others the few that are strong enough to matter
    _lights(it, e, M, L, time, k, red) {
      const LG = SF.gfx.lights, rich = this.base === 0, reach = rich ? 46 : 30, m = M.elements; let n = rich ? 120 : 14;
      for (let g = BAY; g >= 0 && n > 0; g--) {
        if (!it.solid[g].visible || it.lv[g] >= MID) continue; for (const l of it.now[g].lamps) {
          if (l.power < (rich ? 0.12 : 0.65)) continue; const x = l.at[0] * S, y = l.at[1] * S, z = l.at[2] * S, dx = x - L.x, dy = y - L.y, dz = z - L.z; if (dx * dx + dy * dy + dz * dz > reach * reach) continue; const f = l.power * k * (rich ? 0.75 : 0.4) * SF.lampLevel(l.lamp, time); if (f < 0.02) continue; const c = l.color;
          LG.put(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], l.radius * S * (rich ? 1 : 1.4), c[0], c[1] * (1 - 0.8 * red), c[2] * (1 - 0.9 * red), f); if (--n <= 0) break;
        }
      }
    }

    // ---- one of her five parts, broken off: it turns about the sim's goto point and keeps the place it had
    section(e, alpha, refX, refY, dt, fx) {
      let w = this.wrecks.get(e); const a = e.born ? 0 : alpha, G = this._c, q = this._q, g = e.centre >= 0 && e.centre < BAY ? e.centre : 0;
      const at = (px, py, pz, x, y, z, out) => out.set(SF.sx(SF.unwrapNear((px + ((x - px) | 0) * a) / P24, refX)), SF.sy((pz + (z - pz) * a) / P24), SF.sz(SF.unwrapNear((py + ((y - py) | 0) * a) / P24, refY))); at(e.pgx, e.pgy, e.pgz, e.gx, e.gy, e.gz, G);
      const yr = (e.pyr + SF.rotDelta((e.yr - e.pyr) & RL) * a) & RL, zr = (e.pzr + SF.rotDelta((e.zr - e.pzr) & RL) * a) & RL; q.setFromEuler(this._e.set(SF.rotToRad(yr), -SF.rotToRad(e.xr), SF.rotToRad(zr)));
      if (!w) {
        w = this._wreck(e.rec, e.side === 0 ? 0 : 1, g); w.off = at(e.px, e.py, e.pz, e.x, e.y, e.z, this._b).sub(G).applyQuaternion(this._qi.copy(q).invert()).clone(); this.wrecks.set(e, w);
        let near = null, best = 120; for (const it of this.items.values()) { const d = it.group.position.distanceTo(G); if (d < best) { best = d; near = it; } } if (near) near.gone[g] = true;      // this part flies as the simulation says
      }
      w.seen = true; w.group.quaternion.copy(q); w.group.position.copy(w.off).applyQuaternion(q).add(G); this._smoke(w, dt, fx);
    }
    // one part as a wreck: burnt, with what one sees where it broke off (SF.motherTorn)
    _wreck(rec, side, g) {
      const mat = SF.gfx.modelMaterial({ emissive: [0.25, 0.10, 0.05], damage: 0.95 }), hot = SF.gfx.modelMaterial({ emissive: [1, 1, 1], damage: 0.4 }), group = new THREE.Group(), m = new THREE.Mesh(this.part(rec, side, g, MID).opaque, mat); m.name = 'mothership:wreck:' + g; SF.gfx.castShadow(m); group.add(m);
      const k = 'torn' + g; if (!this.sets.has(k)) this.sets.set(k, { opaque: SF.motherTorn(g).toGeometry(S).opaque }); const t = new THREE.Mesh(this.sets.get(k).opaque, hot); t.name = m.name + ':torn'; group.add(t); this.scene.add(group); return { rec, g, group, m, side, off: null, lv: MID, t: 0, hot, mats: [{ solid: mat, hot }] };
    }
    // the parts the simulation blew to bits (each of the five flies on a roll of one in two): one sees them too, for a moment, until they burst
    _burst(e, it) {
      const G = it.group, k = SF.CELL * 25 / P24, R = () => Math.random() - 0.5; if (G.position.distanceTo(this.host.cam) > 1000) return;
      for (let g = 0; g < BAY; g++) {
        if (it.gone[g]) continue; const w = this._wreck(it.rec, it.side, g), c = w.m.geometry.boundingBox.getCenter(new THREE.Vector3()), o = c.clone().multiplyScalar(1 / Math.max(6, c.length())).applyQuaternion(G.quaternion); w.c = c; w.free = { p: c.clone().applyMatrix4(G.matrixWorld), v: new THREE.Vector3(-(e.xv | 0) * k + o.x * 15 + R() * 8, (e.zv | 0) * k + o.y * 12 + 4 + R() * 6, (e.yv | 0) * k + o.z * 15 + R() * 8), w: new THREE.Vector3(R(), R(), R()).multiplyScalar(0.9), end: 1.8 + Math.random() * 2.4 }; w.group.quaternion.copy(G.quaternion); this.wrecks.set(w, w);
      }
    }
    _flying(dt, fx) {
      const space = SF.app && SF.app.world && SF.app.world.space; for (const w of this.wrecks.values()) {
        const f = w.free, o = w.group; if (!f) continue; w.seen = true; if (dt > 0) { if (!space) f.v.y -= 22 * dt; f.v.multiplyScalar(1 - 0.25 * dt); f.p.addScaledVector(f.v, dt); o.quaternion.multiply(this._qi.setFromEuler(this._e.set(f.w.x * dt, f.w.y * dt, f.w.z * dt))).normalize(); } o.position.copy(w.c).applyQuaternion(o.quaternion).negate().add(f.p);
        this._smoke(w, dt, fx); if (w.t > f.end || !space && fx && f.p.y < fx.ground(f.p.x, f.p.z)) { w.seen = false; if (fx) { fx.spawnExplosion(f.p.x, f.p.y, f.p.z, 2.6); fx.spawnExplosion(f.p.x + 8 * f.w.x, f.p.y + 3, f.p.z + 8 * f.w.z, 1.6); } }
      }
    }
    _smoke(w, dt, fx) {
      const o = w.group; w.t += dt; const hot = 0.4 + 0.8 * Math.exp(-w.t * 0.4); w.hot.uniforms.uEmissiveTint.value.set(hot, hot * hot, hot * hot); o.updateMatrixWorld(true); const D = this._b.copy(w.m.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld).distanceTo(this.host.cam);
      if (!fx || !(dt > 0) || D > 900) return; const X = w.m.geometry.boundingBox; for (let i = 0; i < 2; i++) {
        const v = this._b.set(X.min.x + Math.random() * (X.max.x - X.min.x), (X.min.y + X.max.y) / 2, X.min.z + Math.random() * (X.max.z - X.min.z)).applyMatrix4(o.matrixWorld);
        if (Math.random() < dt * 45) fx.add(v.x, v.y, v.z, { v: [0, 2.5, 0], s0: 3.6, s1: 19, life: 1.8 + Math.random() * 1.2, c: [0.05, 0.043, 0.041], a: 0.8, grav: -2, drag: 0.8, heat: 1, cool: 0.55 }); if (Math.random() < dt * 12) fx.sparks(v.x, v.y, v.z, 2, 14, 0.35, [8, 3, 0.6], 0.9); if (!i) fx.glow(v.x, v.y, v.z, 50, 1.0, 0.45, 0.12, 1.4);
      }
    }
    _drop(it) { this.scene.remove(it.group); for (const m of it.mats) for (const k in m) m[k].dispose(); }
    get groups() { return [...this.items.values(), ...this.wrecks.values()].map((i) => i.group); }
    dispose() { for (const m of [this.items, this.wrecks]) { for (const it of m.values()) this._drop(it); m.clear(); } for (const p of this.sets.values()) { p.opaque.dispose(); if (p.glass) p.glass.dispose(); } this.sets.clear(); }
  }
  SF.MotherView = MotherView;
})(window);
