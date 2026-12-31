// sf_switch.js — another picture quality in the middle of a flight, without a page that stands still (invented).
// Every new shader used to be translated when it was first drawn with, one after the other: measured in a fresh browser the page gave no answer for 16 s
// after a switch to LOW and for 71 s after one to ULTRA. Now they go to the browser together, as when a map is made (gfx.handOver), and the page looks
// how far it is: the last picture stays, the game waits as in a pause, the menu answers. Whoever chooses again meanwhile gets his last choice.
//
//   const S = new SF.QualitySwitch({ make, ready, hold, show, busy, wait, now });  S.go('ULTRA')      sf_main.js, setQuality
//   make()  builds what the new quality needs and hands its shaders over      ready()  how many of them are done, 0..1 (gfx.translated)
//   hold(on)  no picture and no game while it is true      show(text or '')      busy()  a map is being made: that one waits by itself
(function (root) {
  'use strict';
  const SF = root.SF = root.SF || {}, LONGEST = 90000, QUIET = 250;      // ms: then it goes on, ready or not; shorter than QUIET nothing is said
  class QualitySwitch {
    constructor(o) { this.o = Object.assign({ wait: (ms) => new Promise((r) => root.setTimeout(r, ms)), now: () => root.performance.now(), busy: () => false, show() {} }, o); this.turn = 0; }
    // true: this switch was brought to its end; false: a later one, or a new map, took over, or it was not ready after `most` ms (the browser goes on translating: the next time it is)
    async go(name, most) {
      const o = this.o, me = ++this.turn, t0 = o.now(); let done = true; if (o.busy()) return false; o.hold(true);
      try {
        await o.wait(0); if (me !== this.turn) return false;                    // (the menu draws its row first)
        o.make(); const k0 = Math.min(o.ready(), 0.999); let k = k0;
        while (k < 1 && me === this.turn && !o.busy() && o.now() - t0 < (most || LONGEST)) { if (o.now() - t0 > QUIET) o.show('GETTING ' + name + ' READY  \u00b7  ' + Math.floor(Math.max(0, (k - k0) / (1 - k0)) * 100) + ' %'); await o.wait(16); k = o.ready(); }
        if (most && k < 1) done = false;
      } finally { if (me === this.turn && !o.busy()) { o.show(''); o.hold(false); } }
      return done && me === this.turn;
    }
  }
  SF.QualitySwitch = QualitySwitch;

  // ---- which shader is translated when (C89). A large one keeps a processor busy for a second or two. Everything that might ever be seen used to go to the browser before the first picture: on LOW
  // 118 shaders and 35 s of processor, half of it for things nobody met in the first minutes, and an old desktop has four slow ones. Now
  //   1. what is in the picture goes first (gfx.handOver asks shown()), and the start waits for that alone;
  //   2. a thing whose shader is not there yet is left out of the picture (gate) until it is: nobody ever waits for a shader in the middle of a fight, whoever made the material and whenever;
  //   3. the rest follows while the game runs, one or two at a time (step, once a picture);
  //   4. never more are under way than the browser has hands for: who must wait for a small one at once (the smoke, the leaves, the display) would wait behind all of them.
  // A scripted scene (?scene=) has everything at once, as ever: its first picture is the one that counts.
  //   SF.shaders.on       is anything left out at all          .wanted      materials that were missing in the last picture
  //   .want([materials])  passes somebody will draw with soon  .plan([[object, scene]], later)      what the next picture needs, and what has time      .step(ms, only)      hands over, looks what is done
  //   .here(material)     may one draw with it now, without waiting?      .busy() after work that keeps the browser's card process, .idle: is it through?
  // What costs time without a trace on the page: a question to the card (LINK_STATUS, the names of a shader) waits for everything handed in before it; finished shaders are only seen when something is sent
  // (flush); behind a fence nothing is answered until the card has drawn all of it; a shader with two pictures is translated a second time when it is first drawn with, on the card process itself
  const THREE = root.THREE, now = () => root.performance.now(), mats = (o) => (Array.isArray(o.material) ? o.material : o.material ? [o.material] : []), cores = (root.navigator && root.navigator.hardwareConcurrency) || 4, long = (o) => mats(o).reduce((t, m) => t + (m.fragmentShader ? m.fragmentShader.length : 0), 0);
  let tri = null, dark = null, eye = null;
  const S = SF.shaders = {
    on: !!root.location && !new URLSearchParams(root.location.search || '').get('scene'), inside: false, till: 0, mark: null, wanted: new Set(), strange: new Set(), open: new Set(), first: [], queue: [], sum: 0, most: cores > 6 ? 3 : 1, hands: Math.max(2, Math.floor(cores * 0.5)),
    // the programs of a material, for the quality of now: those of another one may still be under way, and nobody looks after them any more (three.js writes the defines into the key)
    programs(m) { const e = SF.gfx.renderer.properties.get(m), t = SF.gfx.quality.light; if (!e || !e.programs || !e.programs.size) return null; const L = [...e.programs.values()].filter((p) => { if (p._tier === undefined) { const k = /\bSF_TIER,(\d)/.exec(p.cacheKey || ''); p._tier = k ? +k[1] : -1; } return p._tier < 0 || p._tier === t; }); return L.length ? L : null; },
    // is it in the picture as things are now?
    shown(o) { if (o.isInstancedMesh && !(o.count > 0)) return false; for (let q = o; q; q = q.parent) if (q.visible === false) return false; return true; },
    // was it handed over, for the quality of now, and is it still there? (who drew a picture with it may have given it back. o: also for a thing of this kind: many of it in one draw are another shader for three.js)
    given: (m, o) => !!m._given && !!S.programs(m) && (!o || (m._given & (o.isInstancedMesh ? 2 : 1)) > 0) && (m._tier === undefined || m._tier === SF.gfx.quality.light),
    // does the browser translate beside the page, and tell when it is done?
    get can() { if (S.x === undefined) S.x = SF.gfx.renderer.getContext().getExtension('KHR_parallel_shader_compile'); return !!S.x; },
    // a mark in the work of the browser's card process: until it is through, a question to it (meet) keeps the page waiting. Not a fence: that one is passed when the card has DRAWN everything, and the browser
    // answers no question behind it until then (1.4 s in which finished shaders lay unseen). The smallest shader there is, translated once more
    busy() {
      if (!S.can) return; const gl = SF.gfx.renderer.getContext(); if (!S.mark) { S.mark = gl.createProgram(); for (const [t, x] of [[gl.VERTEX_SHADER, 'gl_Position'], [gl.FRAGMENT_SHADER, 'gl_FragColor']]) { const o = gl.createShader(t); gl.shaderSource(o, 'void main() { ' + x + ' = vec4(0.0); }'); gl.compileShader(o); gl.attachShader(S.mark, o); } }
      gl.linkProgram(S.mark); gl.flush(); S.till = now() + 6000;
    },
    get idle() { if (!S.till) return true; if (now() < S.till && !SF.gfx.renderer.getContext().getProgramParameter(S.mark, S.x.COMPLETION_STATUS_KHR)) return false; S.till = 0; return true; },
    // what has time becomes part of the first ones
    all() { S.first.push(...S.queue); S.sum += S.queue.length; S.queue.length = 0; },
    // is this program translated? (true where the browser cannot tell: then whoever needs it waits, as it always was)
    ready(p) { if (p._ready) return true; const gl = SF.gfx.renderer.getContext(), x = S.can && S.x; if (x && !gl.getProgramParameter(p.program, x.COMPLETION_STATUS_KHR)) return false; p._ready = now(); return true; },
    // the first use of a program asks the card for its messages and its names and waits for every answer: one question instead of four where nothing went wrong
    meet(p) { const r = SF.gfx.renderer, gl = r.getContext(); if (p._met || gl.isContextLost()) return; const was = r.debug.checkShaderErrors; if (gl.getProgramParameter(p.program, gl.LINK_STATUS)) r.debug.checkShaderErrors = false; try { p.getUniforms(); p.getAttributes(); } finally { r.debug.checkShaderErrors = was; } p._met = true; },
    // the passes that lie in these objects
    under(roots, all) { const L = [], look = (o, d) => { for (const k of Object.keys(o)) { const v = o[k]; if (!v || typeof v !== 'object') continue; if (v.isMaterial) { if (all || v._given || S.first.some((x) => mats(x[0]).includes(v))) L.push(v); } else if (d < 2 && (Array.isArray(v) ? v.length < 20 : v.constructor === Object)) look(v, d + 1); } }; for (const o of roots) if (o) look(o, 0); return L; },
    // can one draw with it without waiting? (who asks draws with it next: it is met here, if the card process has a moment)
    here(m) { const P = S.programs(m); if (!P) return !S.on; if (!P.every(S.ready)) return false; if (P.every((p) => p._met)) return true; if (!S.idle) return false; for (const p of P) S.meet(p); return true; },
    done(m) { const P = S.programs(m); if (!P || !S.given(m)) return false; for (const p of P) if (!S.ready(p)) return false; for (const p of P) S.meet(p); return true; },
    hand(list, scene) {
      const todo = list.filter((o) => mats(o).length); if (!todo.length) return; const box = { traverse(f) { for (const o of todo) f(o); }, traverseVisible() {} };
      try { SF.gfx.renderer.compile(box, eye || (eye = new THREE.Camera()), scene || S.dark); } catch (e) { console.error(e); } for (const o of todo) for (const m of mats(o)) { m._given = (m._given | 0) | (o.isInstancedMesh ? 2 : 1); m._tier = m.defines && m.defines.SF_TIER; S.strange.delete(m); if (m._go !== m.version) S.open.add(m); }
    },
    // a stand-in for a thing nobody has made yet
    like(m, inst) { tri = tri || new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)).setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)); const q = inst ? new THREE.InstancedMesh(tri, m, 1) : new THREE.Mesh(tri, m); q.frustumCulled = false; return q; },
    get dark() { return dark || (dark = new THREE.Scene()); },      // (no lamps of three.js in it)
    want(list) { const L = list.map((m) => [S.like(m), S.dark]); if (S.on) S.first.unshift(...L); else S.hand(L.map((x) => x[0])); },
    // what the ground of the world is made with before all others (_soonest), then what was wanted before, then the long ones first: with few hands the last one decides when all are done
    plan(first, later) {
      if (!S.on) { for (const s of new Set(first.concat(later).map((x) => x[1]))) S.hand(first.concat(later).filter((x) => x[1] === s).map((x) => x[0]), s); return; }
      const lacks = ([o]) => mats(o).some((m) => !S.given(m, o)), pure = (L) => { const seen = [new Set(), new Set()]; return L.filter((x) => lacks(x) && mats(x[0]).some((m) => { const k = seen[x[0].isInstancedMesh ? 1 : 0]; return !k.has(m) && k.add(m); })); };
      const top = (x) => (mats(x[0]).some((m) => m._soonest) ? 1 : 0), L = pure(first).sort((a, b) => long(b[0]) - long(a[0])); S.first = L.filter(top).concat(S.first.filter((x) => lacks(x) && !L.some((y) => y[0].material === x[0].material)), L.filter((x) => !top(x))); S.queue = pure(later).sort((a, b) => (b[0].isInstancedMesh && S.near(b[0]) ? 1 : 0) - (a[0].isInstancedMesh && S.near(a[0]) ? 1 : 0)); S.sum = S.first.length;
    },
    near(o) { for (let q = o; q; q = q.parent) if (q.visible === false) return false; return true; },      // (its place is ready, only nobody is there yet: bits, missiles)
    // once a picture, and whenever a world in the making lets the browser breathe. ms: so long at most; only: nothing that has time
    step(ms, only) {
      const t0 = now(), late = () => now() - t0 > ms; if (S.strange.size) { for (const s of [SF.gfx.scene, SF.gfx.fxScene]) { const L = []; s.traverse((o) => { for (const m of mats(o)) if (S.strange.has(m)) { S.strange.delete(m); L.push(o); } }); S.hand(L, s); } S.strange.clear(); }
      let busy = 0; const free = S.idle; for (const m of S.open) { if (!S.given(m)) { S.open.delete(m); continue; } const P = S.programs(m); if (!P.every(S.ready)) { busy++; continue; } if (free && !late() && S.done(m)) { S.open.delete(m); m._go = m.version; } }
      // (the first one whatever the clock says: the card's answers may have taken all the time there was, and then nothing was translated for seconds)
      let n = 0; while (S.first.length && busy < S.hands && (!n || !late())) { const [o, s] = S.first.shift(); if (mats(o).some((m) => !S.given(m, o))) { S.hand([o], s); busy++; n++; } }
      S.full = busy >= S.hands;
      while (!only && !S.first.length && S.queue.length && busy < S.most && !late()) { const [o, s] = S.queue.shift(); if (mats(o).some((m) => !S.given(m, o))) { S.hand([o], s); busy++; n++; } }
      if (n || busy) SF.gfx.renderer.getContext().flush();      // (without it they lie in the page's own buffer, and Chrome looks for finished ones only when it is sent something: 1.3 s of nothing while the models were built)
    },
    // how far the first ones are, 0..1
    get share() { const n = S.sum || 0; return n ? Math.max(0, 1 - (S.first.length + S.open.size * 0.5) / Math.max(n, S.first.length + S.open.size)) : S.first.length || S.open.size ? 0 : 1; },
    // the two scenes of the game: only while they are drawn a thing may be left out
    watch(scene) { const a = scene.onBeforeRender, b = scene.onAfterRender; scene.onBeforeRender = function (...x) { S.inside = true; a.apply(this, x); }; scene.onAfterRender = function (...x) { S.inside = false; b.apply(this, x); }; },
  };
  const gate = (m) => { if (!S.on) return true; const P = S.given(m) ? S.programs(m) : null; if (P && P.every((p) => p._met)) { m._go = m.version; return true; } S.wanted.add(m); (P ? S.open : S.strange).add(m); return false; };
  if (THREE) {
    // three.js asks a material whether it is visible before it draws with it, and an instanced mesh before it looks at anything else of it: a mesh without instances used to cost the page as much as a full one
    Object.defineProperty(THREE.ShaderMaterial.prototype, 'visible', { configurable: true, get() { return this._on !== false && (!S.inside || (this._go === this.version && (this._tier === undefined || this._tier === SF.gfx.quality.light)) || gate(this)); }, set(v) { this._on = v; } });
    Object.defineProperty(THREE.InstancedMesh.prototype, 'visible', { configurable: true, get() { return this._on !== false && (!S.inside || this.count > 0); }, set(v) { this._on = v; } });
  }
  // the solid and the clear kind of a material differ for three.js by one word that no shader of ours reads (OPAQUE), and every pair was translated twice. A solid one that says so by its blending is the same shader
  if (SF.gfx && SF.gfx.setTier) { const was = SF.gfx.setTier; SF.gfx.setTier = function (m) { if (m && m.isShaderMaterial && m.transparent === false && m.blending === THREE.NormalBlending) m.blending = THREE.NoBlending; return was(m); }; }
  if (SF.addPart) SF.addPart({ id: 'shaders', boot() { for (const s of [SF.gfx.scene, SF.gfx.fxScene]) S.watch(s); }, frame(app) { S.wanted.clear(); if (S.on && !app.loading && !app.translating) S.step(1.5); } });
})(typeof window !== 'undefined' ? window : globalThis);
