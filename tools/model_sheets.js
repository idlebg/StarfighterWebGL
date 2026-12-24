// tools/model_sheets.js — the pictures of workshop/models/README.md: the real models, built by the game's own code, in the game's own light. And the table of their triangles there.
//
//   node tools/model_sheets.js                       every sheet (ULTRA, some minutes on a graphics card)
//   node tools/model_sheets.js steps ship            some of them: steps kit skin hits levels ship fighters cruisers mother stations worlds sets own
//   node tools/model_sheets.js sets:ice,death        only these worlds
//   node tools/model_sheets.js steps --q high --to DIR      a quick look, somewhere else
//   node tools/model_sheets.js --table               writes the numbers into the page;  --check: do they still hold? (needs no browser)
//
// How a tower is taken apart (steps): its builder runs as in the game, and every vertex remembers which function made it, read from the names on the stack. So the steps are cut out of
// the finished model, nothing is drawn for the picture.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A.splice(i, 2)[1]; }, flag = (n) => { const i = A.indexOf('--' + n); if (i < 0) return false; A.splice(i, 1); return true; };
const Q = opt('q', 'ultra'), TO = path.resolve(ROOT, opt('to', 'workshop/models')), KEEP = opt('keep', ''), TMP = KEEP ? path.resolve(KEEP) : fs.mkdtempSync(path.join(os.tmpdir(), 'sf_sheets_')), n0 = (v) => v.toLocaleString('en-US');
const python = (file, args) => { const r = spawnSync('python', [path.join(__dirname, file), ...args.map(String)], { encoding: 'utf8' }); process.stdout.write((r.stdout || '') + (r.status ? r.stderr : '')); };
// a sheet out of pictures: [[file, text], ...]
const sheet = (name, cols, pics, o) => python('workshop_style.py', [path.join(TO, name), '--cols', cols, ...Object.entries(o || {}).flatMap(([k, v]) => ['--' + k, v]), ...pics.flat()]);
const run = (tool, args) => { const r = spawnSync(process.execPath, [path.join(__dirname, tool), ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }); const t = (r.stdout || '') + (r.stderr || ''); if (r.status || /FAILED|PAGE ERRORS/.test(t)) console.log(tool, t.slice(-600)); return t; };

// ---- what runs in the page -------------------------------------------------------------------------------------------------------------------
// a stage: nothing on the screen but the picture; __look(from, to): the eye in cells; __put(key, x, y): a building there
const STAGE = `(() => { const a = SF.app, P = 16777216, css = document.createElement('style'); css.textContent = 'body > :not(#view), body > :not(#view) * { visibility: hidden !important; }'; document.head.appendChild(css); a.objects.scanDamage = () => {}; window.__look0 = SF.gfx.look;
  window.__look = (f, t, fov) => { const d = [t[0] - f[0], t[1] - f[1], t[2] - f[2]], c = a.persp; a._look = { x: f[0], y: f[1], z: f[2], h: Math.atan2(-d[0], -d[1]) * 180 / Math.PI, p: Math.atan2(d[2], Math.hypot(d[0], d[1])) * 180 / Math.PI };
    if (!c.__up) { c.__up = c.updateProjectionMatrix; c.updateProjectionMatrix = function () { if (window.__fov) this.fov = window.__fov; c.__up.call(this); }; } window.__fov = fov || 0; c.updateProjectionMatrix(); window.__at = t; SF.gfx.cut = true; return 1; };
  const up = SF.gfx.update; SF.gfx.update = function (cam, x, y, z, t) { const m = window.__at; return m ? up.call(SF.gfx, cam, SF.sx(m[0]), m[2] * SF.CELL, SF.sz(m[1]), t) : up.call(SF.gfx, cam, x, y, z, t); };      // the shadow maps follow what is looked at
  window.__put = (key, x, y, z, seed) => { const O = a.objects, e = O._entry(0, 0, 1); e.model = key; e.dmg = 0; e.z = z === undefined ? Math.max(0, a.world.findHeight(x, y) / SF.STEPS_PER_CELL) : z; e.sx = SF.sx(x); e.sz = SF.sz(y); if (seed !== undefined) { e.seed = seed; e.fs = Math.fround(seed); } O._add(e); O.squares = null; O.version++; return e; };
  window.__still = (on) => { const L = a.loop; if (on && !L.__r) { L.__r = L.render; L.__t = L.tick; L.tick = () => {}; L.render = () => L.__r.call(L, 1, 0, 0); } else if (!on && L.__r) { L.render = L.__r; L.tick = L.__t; L.__r = null; } return 1; };      // (time stands still while the picture gathers: leaves in the wind and falling snow would leave dots)
  window.__calm = () => { a.game.combat.groundUpdate = () => {}; const S = a.ships, G = a.game, was = G.tick; G.tick = function (...q) { const r = was.apply(this, q); S.items = S.items.filter((e) => e === a.proxy || e.isPlayer); G.lasers.items.length = 0; return r; }; if (a.crystals) { a.crystals.update = () => {}; for (const m of a.crystals.meshes.concat(a.crystals.chute)) if (m) m.visible = false; } return 1; };
  return 1; })()`;

// the pieces of a builder, one after the other. steps: [[text, (names on the stack, id of the material) => true if it belongs here], ...]; everything of the steps before stays
const CUT = `(build, steps) => { const P = SF.MeshBuilder.prototype, add = P._addVertex, was = Error.stackTraceLimit, mark = []; Error.stackTraceLimit = 40;
  P._addVertex = function (...a) { const names = ' ' + new Error().stack.split('\\n').slice(2).map((l) => (/at (?:new |async )?([\\w$.]+) \\(/.exec(l) || [0, ''])[1]).join(' ') + ' ', id = this.mat[3]; let s = steps.findIndex(([, f]) => f(names, id)); mark.push(s < 0 ? steps.length - 1 : s); return add.apply(this, a); };
  let mb; try { mb = SF.atLevel(0, build); } finally { P._addVertex = add; Error.stackTraceLimit = was; }
  const all = mb.indices; return steps.map((_, i) => { const I = []; for (let t = 0; t < all.length; t += 3) if (mark[all[t]] <= i) I.push(all[t], all[t + 1], all[t + 2]); return I; }).map((I) => ({ tris: I.length / 3, make: () => { const m = SF.atLevel(0, build); m.indices = I; return m; } })); }`;

const { open } = require('./page_driver.js');
async function page(map, size, at) {
  const p = await open(`?scene=at&map=${map}&at=${at || '128,128,20,0,0'}&hud=0&quality=${Q}`, { size, file: true });
  await p.until('/SCENE DONE/.test(document.title)', 240000); await p.eval(STAGE); return p;
}
async function shot(p, name, ms) { await p.wait(ms || 1500); await p.eval('window.__still(true)'); await p.wait(1200); const f = path.join(TMP, name + '.png'); await p.shot(f); await p.eval('window.__still(false)'); if (p.errors.length) console.log('PAGE ERRORS', [...new Set(p.errors)].slice(0, 3)); return f; }

const SHEETS = {
  // ---- one tower, from the boxes of 1995 to the last window frame
  async steps() {
    const p = await page('ACADEMY1_M_09M_09', [1600, 800]);
    const tris = await p.eval(`(() => { const K = SF.gfxFor(SF.app.world).statics[13].boxes, P = 1048576, cut = (${CUT})(() => SF.buildingModels.E_STACK_TOWER(4), [
        ['rooms', (s) => / (room|Kit\\._room) /.test(s) && !/Kit\\.box/.test(s)],
        ['floors', (s, id) => / (belt|found) /.test(s) || id === 23 || (/ lobby /.test(s) && !/ (rooms|people) /.test(s)) || (/ Kit\\.quad /.test(s) && !/ (ac|pad|mast|lobby) /.test(s))],
        ['blades', (s, id) => / prism /.test(s) && !/ rooms /.test(s)],
        ['roofs', (s, id) => id === 6 || / (ac|pad|mast) /.test(s) || !/ (rooms|people) /.test(s)],
        ['near', () => true]]);
      SF.buildingModels.W_BOXES = () => { const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: 'city', age: 0 }); for (const b of K) { const [x0, y0, z0, x1, y1, z1] = [Math.min(b[4], b[7]), Math.min(b[5], b[8]), Math.min(b[6], b[9]), Math.max(b[4], b[7]), Math.max(b[5], b[8]), Math.max(b[6], b[9])].map((v) => v / P); k.box(-x1, z0, y0, -x0, z1, y1, [0.98, 0.50, 0.16]); } return mb; }; SF.MODELS.W_BOXES = { parts: [{ build: 'W_BOXES' }] };
      cut.forEach((c, i) => { SF.buildingModels['W_STEP' + i] = c.make; SF.MODELS['W_STEP' + i] = { parts: [{ build: 'W_STEP' + i }] }; });
      const X = 230, Y = 14, D = 4.35, O = SF.app.objects; for (const e of O.list.slice()) if (Math.abs(SF.wrapDelta(e.x - X)) < 34 && Math.abs(SF.wrapDelta(e.y - Y - 14)) < 32) O.setCell(e.ox, e.oy, 0);      // (a free view behind the row)
      ['W_BOXES'].concat(cut.map((c, i) => 'W_STEP' + i)).forEach((k, i) => window.__put(k, X + (i - 2.5) * D, Y)); window.__look([X, Y - 31, 6.2], [X, Y, 4.55], 23.6); return JSON.stringify([K.length * 12].concat(cut.map((c) => c.tris))); })()`);
    await p.eval('SF.gfx.setLook(SF.lookAtHour(window.__look0, 13, 1)); SF.gfx.cut = true; 1');
    const f = await shot(p, 'steps', 5000); await p.close(); const T = JSON.parse(tris); console.log('steps', T.join(' '));
    python('workshop_style.py', [path.join(TO, 'steps.jpg'), '--under', ['the boxes of 1995', 'rooms', 'floors', 'blades', 'roofs', 'small things'].map((t, i) => (i + 1) + '\u2002' + t + '|' + n0(T[i]) + ' triangles').join(';'), f]);
  },

  // ---- the pieces every model is made of, and the workshop of the manual at the head of demo/js/sf_kit.js
  async kit() {
    const c = { console }; c.window = c; vm.createContext(c); for (const f of ['demo/js/sf_core.js', 'tools/kit_show.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c); const all = c.SF.KIT_SHOW.map((e) => e.name);
    const WANT = [['panels: city, holes left for a gate', 'panels, a gate'], ['close: door', 'door, hatch, window'], ['vent, intake, fan', 'vent, intake, fan'], ['lamps: wall, flood, nav, dot, strip', 'lamps'], ['signs', 'signs'], ['greebles', 'machinery'], ['bell: friend', 'engine, a friend'], ['bell: foe', 'engine, an enemy'],
      ['pipe, cables', 'pipes, cables'], ['rail, stairs', 'rail, stairs, people'], ['tank, crate, barrel', 'tank, crates, barrel'], ['dish, radar', 'dish, radar'], ['gear, person, tug', 'wheel, person, tug'], ['crane', 'crane'], ['bridge: friend', 'bridge'], ['mast, beacon', 'mast, beacon']];
    const pick = WANT.map((w) => w[0]).concat('the workshop of the example', 'the workshop from its door'), got = all.filter((n) => pick.some((q) => n.includes(q.split(',')[0]))), dir = path.join(TMP, 'kit'); fs.mkdirSync(dir, { recursive: true });
    run('kit_sheet.js', [path.join(TMP, 'kit.jpg'), '--q', Q, '--night', '14', '--only', [...new Set(pick.map((n) => n.split(',')[0]))].join(','), '--keep', dir]); const at = (n) => path.join(dir, String(got.indexOf(n)).padStart(3, '0') + '_' + Q + '.png');
    sheet('kit.jpg', 4, WANT.map(([n, t]) => [at(n), t]), { crop: '170,110,620,400', size: 25 }); sheet('workshop.jpg', 2, [[at('the workshop of the example'), ''], [at('the workshop from its door'), '']], { crop: '60,40,840,520' });
  },

  // ---- the same small house new, used and old: only the number `age` differs
  async skin() {
    const p = await page('ACADEMY1_M_09M_09', [1600, 640]);
    await p.eval(`(() => { const X = 230, Y = 14, O = SF.app.objects; for (const e of O.list.slice()) if (Math.abs(SF.wrapDelta(e.x - X)) < 8 && Math.abs(SF.wrapDelta(e.y - Y)) < 8) O.setCell(e.ox, e.oy, 0); SF.gfx.setLook(SF.lookAtHour(window.__look0, 14, 1));
      [0, 0.5, 1].forEach((age, i) => { const b = 'W_AGE' + i; SF.buildingModels[b] = () => { const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: 'friend', seed: 4, age }); k.at(0, 0, 0, Math.PI, () => { k.block(-3, 0, -2, 3, 4, 2, { size: 1.7 }); k.on([0, 0, 2], '+z', () => { k.door(-1.5, 0).window(1.3, 1.75, 1.7, 1.2, { storeys: 1 }).lamp(-0.1, 2.7, 'wall').vent(1.3, 3.2, 1.6, 0.5).number(-0.35, 1.5, 0.9, '7').ladder(2.72, 0, 4.4).stripes(-1.5, 0.05, 1.7, 0.16); k.pipe([[-2.75, 0, 0.2], [-2.75, 3.3, 0.2], [-0.6, 3.3, 0.2]], 0.07); }); }); return mb; }; SF.MODELS[b] = { parts: [{ build: b }] }; window.__put(b, X + (i - 1) * 0.47, Y); });
      const z = Math.max(0, SF.app.world.findHeight(X, Y) / 8); window.__look([X, Y - 1.2, z + 0.17], [X, Y, z + 0.13], 29.5); return z; })()`);
    const f = await shot(p, 'skin', 6000); await p.close(); python('workshop_style.py', [path.join(TO, 'skin.jpg'), '--under', 'new|age 0;used|age 0.5;old|age 1', f]);
  },

  // ---- what one sees and what is hit: the collision boxes of 1995 round three finished models
  async hits() {
    const EDGES = `window.__edges = (boxes, ship) => { const mb = new SF.MeshBuilder(1), k = SF.kit(mb, { look: 'city', age: 0 }), P = 1048576, t = ship ? 0.5 : 0.34; for (const b of boxes) { if (b[0] === 1) continue; const lo = [0, 1, 2].map((a) => Math.min(b[4 + a], b[7 + a]) / P), hi = [0, 1, 2].map((a) => Math.max(b[4 + a], b[7 + a]) / P), X = ship ? [lo[0], hi[0]] : [-hi[0], -lo[0]], Y = [lo[2], hi[2]], Z = [lo[1], hi[1]];
      const bar = (x0, y0, z0, x1, y1, z1) => { mb.setMaterial(1.0, 0.46, 0.10, 1, 1.0, 0.5, 0, 0); k.T = [5, 5]; k.box(x0 - t, y0 - t, z0 - t, x1 + t, y1 + t, z1 + t); }; for (const y of Y) for (const z of Z) bar(X[0], y, z, X[1], y, z); for (const x of X) for (const z of Z) bar(x, Y[0], z, x, Y[1], z); for (const x of X) for (const y of Y) bar(x, y, Z[0], x, y, Z[1]); } return mb; }; 1`;
    const pics = [];
    for (const [map, key, set, id, at, eye, text] of [
      ['WARRIOR1_BLNKBLNK', 'PALACE_R', 'WARRIOR', 13, [128, 128], [-9.0, -12.5, 7.4], 'a palace of the Warrior world'], ['ACADEMY1_M_09M_09', 'SAUCER', 'EARTH', 14, [230, 14], [-5.6, -10.6, 6.6], 'a tower of Earth']]) {
      const p = await page(map, [1000, 760]); await p.eval(EDGES);
      await p.eval(`(() => { const w = SF.app.world, O = SF.app.objects, rec = window.SF_GFXDATA['${set}'].statics[${id}]; SF.buildingModels.W_EDGES = () => window.__edges(rec.boxes); SF.MODELS.W_EDGES = { parts: [{ build: 'W_EDGES' }] }; let X = ${at[0]}, Y = ${at[1]};
        if ('${map}'.startsWith('WARRIOR')) { let best = 1e9; for (let y = 8; y < 248; y += 2) for (let x = 8; x < 248; x += 2) { const z = w.h(x, y); if (z < 20 || z > 60) continue; let s = 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { s += Math.abs(w.h(x + i, y + j) - z); if (w.p(((x + i) & 255) >> 1, ((y + j) & 255) >> 1)) s += 40; } if (s < best) { best = s; X = x; Y = y; } } }
        for (const e of O.list.slice()) if (Math.abs(SF.wrapDelta(e.x - X)) < 14 && Math.abs(SF.wrapDelta(e.y - Y - 6)) < 14) O.setCell(e.ox, e.oy, 0); SF.gfx.setLook(SF.lookAtHour(window.__look0, 14, 1)); const e = window.__put('${key}', X, Y, undefined, 0.3), t = rec.size[2] / 16777216; window.__put('W_EDGES', X, Y, e.z, 0.3); window.__look([X + ${eye[0]}, Y + ${eye[1]}, e.z + ${eye[2]}], [X, Y, e.z + t * 0.46], 40); return X + ',' + Y; })()`);
      pics.push([await shot(p, 'hits_' + key, 4000), text]); await p.close();
    }
    const p = await page('EARTH1_E_11E_11', [1000, 760]); await p.eval(EDGES);
    await p.eval(`(() => { const a = SF.app, X = 118, Y = 236, Z = 12, P = 16777216, rec = window.SF_GFXDATA.EARTH.ships[33]; a.game.combat.groundUpdate = () => {}; SF.gfx.setLook(Object.assign({}, SF.lookAtHour(window.__look0, 14.5, 1), { air: null }));
      const e = { kind: 'big', type: 33, owner: { sdb: { side: 1 } }, id: 1, alive: true, rec, sdb: { side: 1, alive: 1, start: [0, 0] }, side: 1, perf: { shields: 4 }, shields: 128, thrustControl: 900, command: 0, x: X * P, y: Y * P, z: Z * P, xr: 0, yr: 0, zr: 0, px: X * P, py: Y * P, pz: Z * P, pxr: 0, pyr: 0, pzr: 0, canSee: true, zRoller: 0, speed: 0 };
      const up = a.bigships.update.bind(a.bigships); a.bigships.update = (ships, ...q) => up({ items: ships.items.concat(e), bench: true }, ...q); const g = SF.gfx.buildModel(window.__edges(rec.boxes, true), SF.MODEL_SCALE, {}); g.position.set(SF.sx(X), Z * SF.CELL, SF.sz(Y)); a.scene.add(g); window.__look([X - 8.4, Y - 9.4, Z + 6.0], [X, Y - 0.9, Z + 0.1], 40); return 1; })()`);
    pics.push([await shot(p, 'hits_mother', 9000), 'the mothership']); await p.close(); sheet('hits.jpg', 3, pics, { size: 25 });
  },

  // ---- one model at its four levels of detail, as triangles
  async levels() {
    const p = await page('EARTH1_E_11E_11', [1000, 700]), out = [];
    await p.eval(`window.__wire = (mbs, w, h, eye, at, fov) => { const c = window.__wc || (window.__wc = document.createElement('canvas')), r = window.__wr || (window.__wr = new THREE.WebGLRenderer({ canvas: c, antialias: true, preserveDrawingBuffer: true })); r.setPixelRatio(1); r.setSize(w, h, false); r.setClearColor(0x0d1726, 1); r.toneMapping = THREE.NoToneMapping; const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(fov, w / h, 1, 4000); cam.position.set(...eye); cam.lookAt(...at);
      let n = 0; for (const mb of mbs) { n += mb.indices.length / 3; const P = new Float32Array(mb.verts.length / 16 * 3); for (let i = 0; i < P.length / 3; i++) for (let a = 0; a < 3; a++) P[i * 3 + a] = mb.verts[i * 16 + a]; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(mb.indices);
        const solid = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x14253a, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2, side: THREE.DoubleSide })), dense = Math.min(1, 0.42 + 2600 / Math.max(1, mb.indices.length / 3) * 0.5); s.add(solid, new THREE.LineSegments(new THREE.WireframeGeometry(g), new THREE.LineBasicMaterial({ color: 0x9fd9ff, transparent: true, opacity: dense }))); }
      r.render(s, cam); return n + '|' + c.toDataURL('image/png'); }; 1`);
    const rows = [['tower', `(l) => [SF.atLevel(l, () => SF.buildingModels.E_STACK_TOWER(4))]`, [150, 190, 300], [0, 113, 0], 16.5, 820], ['cruiser', `(l) => [SF.buildCruiser(window.SF_GFXDATA.EARTH.ships[32], { side: 0, lod: l }).whole]`, [150, 92, -190], [2, -8, 0], 20.5, 560]];
    for (const [name, make, eye, at, fov, high] of rows) for (let l = 0; l < 4; l++) { const r = await p.eval(`window.__wire((${make})(${l}), 800, ${high}, ${JSON.stringify(eye)}, ${JSON.stringify(at)}, ${fov})`), i = r.indexOf('|'), f = path.join(TMP, 'level_' + name + l + '.png'); fs.writeFileSync(f, Buffer.from(r.slice(r.indexOf(',') + 1), 'base64')); out.push([f, 'level ' + l + '|' + n0(+r.slice(0, i))]); }
    await p.close(); sheet('levels.png', 4, out);
  },

  // ---- the player's ship from bare to full, and the megaship
  async ship() {
    const p = await page('ACADEMY1_BLNKBLNK', [1200, 760]);
    await p.eval(`(() => { const a = SF.app, w = a.world, X = 150, Y = 60, Z = 13; SF.gfx.setLook(Object.assign({}, SF.lookAtHour(window.__look0, 15, 1))); a.input.down.clear(); a._pin = () => { const s = a.ship; s.x = X; s.y = Y; s.z = Z; s.x_rot = s.x_dir = 0; s.y_rot = s.y_dir = 0; s.z_rot = 0; s.speed = 256; s.savePrev(); };
      window.__fit = (l, stock) => { const q = a.ship.perf; q.engine = q.control = l; q.shields = Math.max(1, l); for (let i = 0; i < 8; i++) q.weapons[i] = i ? (stock ? [0, stock, stock, stock > 9 ? 5 : 0, stock > 9 ? 200 : 0, stock > 9 ? 12 : 0, stock > 9 ? 5 : 0, stock > 9 ? 5 : 0][i] : 0) : l; a.ship.shields = q.shields * 32; return JSON.stringify(q); };
      window.__look([X - 0.36, Y - 0.50, Z + 0.24], [X + 0.012, Y - 0.005, Z - 0.004], 31); return 1; })()`);
    const pics = []; for (const [l, n, t] of [[0, 0, 'a new ship|every level 0, no missiles'], [3, 4, 'half way|levels at 3'], [7, 10, 'full|levels at 7, every weapon on board']]) { await p.eval(`window.__fit(${l}, ${n})`); pics.push([await shot(p, 'ship_' + l, 4500), t]); }
    await p.eval('SF.app.debugFeed.push(8, 8, 8, 1); 1'); pics.push([await shot(p, 'ship_mega', 6500), 'the megaship|for 51 seconds']); await p.close(); sheet('ship.jpg', 2, pics);
  },

  // ---- one of each kind, on the bench of tools/craft_stage.js
  async fighters() {
    const L = [['EARTH:16:0', 'DART', 0.37], ['EARTH:17:0', 'SICKLE', 0.37], ['EARTH:18:0', 'HAMMER', 0.62], ['EARTH2:17:0', 'WASP', 0.37], ['EARTH2:18:0', 'VULTURE', 0.78], ['CHEMICAL:16:0', 'TALON', 0.62], ['CHEMICAL:17:0', 'MANTA', 0.75], ['WARRIOR:16:0', 'BASTION', 1.0], ['SPACE:16:0', 'PINCER', 0.25], ['EARTH:19:0', 'BAT', 0.45], ['EARTH2:19:0', 'LANCE', 0.98], ['EARTH:16:1', 'SWIFT|a friend', 0.37]];
    bench('fighters', 4, L, { map: 'ICE_MININGST', at: '150,214,9' }, (s) => s * 1.95 + 0.30);
  },
  async cruisers() {
    const L = [['EARTH:32:0', 'GALLOWS', 3.6], ['EARTH:34:1', 'LANCER', 2.8], ['EARTH2:32:0', 'PIKE', 2.7], ['EARTH2:34:1', 'WHEEL', 2.5], ['CHEMICAL:32:1', 'CATAMARAN', 2.9], ['CHEMICAL:34:0', 'CITADEL', 6.8], ['WARRIOR:32:0', 'TRIDENT', 2.7], ['WARRIOR:34:0', 'RAMPART', 2.9], ['DEATH:32:1', 'GANTRY', 3.3], ['DEATH:34:0', 'HALO', 3.2], ['SPACE:32:0', 'CROSSBOW', 2.9], ['EARTH:32:1', 'GALLOWS|on our side', 3.6]];
    bench('cruisers', 4, L, { map: 'EARTH1_E_11E_11', at: '118,236,15', js: CLEAR }, (s) => s * 3.6, 7000);
  },
  async mother() {
    const f = path.join(TMP, 'mother.jpg'); run('craft_stage.js', [f, '--q', Q, '--keep', '--map', 'EARTH1_E_11E_11', '--at', '118,236,13', '--size', '1200x720', '--js', CLEAR, 'EARTH:33:1@0,0,0 | -8.6,-10.2,4.6,0,-0.8,0,f34,w9000', 'same | 0,3.3,0.33,0,-2,0.25,f58,w3000', 'same | -1.5,-1.75,1.6,-1.35,0.6,0.35,f55,w3000', 'same | 5.4,7.4,3.4,0.2,0.6,0,h21,f42,w4000']);
    sheet('mother.jpg', 2, ['the mothership over Earth', 'her bay, seen as one flies in', 'a flight deck between hull and engine', 'at night'].map((t, i) => [f.replace('.jpg', '_' + i + '.png'), t]));
  },
  async stations() {
    const pics = [];
    for (const [n, side, sky, cam, t] of [['HAVEN', 1, 'D/1', '9.6,-17.5,3.6', 'the harbour of our side'], ['LAB', 1, 'E/2', '9.6,-17.5,3.6', 'the laboratory'], ['THORN', 0, 'T/8', '-17.5,9.6,-1.6', 'the enemy station']]) {
      const f = path.join(TMP, 'station_' + n + '.jpg'); run('craft_stage.js', [f, '--q', Q, '--keep', '--map', 'SPACE_BLANK', '--at', '128,128,9', '--size', '1000x1000', '--sky', sky, '--js', `SF.stationDesign = () => '${n}'; Object.defineProperty(SF.space.rocks.group, 'visible', { get: () => false, set: () => {} })`, `SPACE:34:${side}@0,0,0 | ${cam},0,0,0.2,f38,w9000`]); pics.push([f.replace('.jpg', '_0.png'), t]);
    }
    sheet('stations.jpg', 3, pics, { size: 25 });
  },
  // ---- the worlds as one flies through them, and every kind of building on a board
  async worlds() {
    const pics = [];
    for (const [map, t, eye, hour] of [['ACADEMY1_M_09M_09', 'Earth', [212.5, 14.5, 4.6, 208, -7], 14], ['EARTH1_E_11E_11', 'Earth, the islands', [112, 249.2, 6.5, 8, -9], 14], ['ICE_MININGST', 'Ice', [164, 184, 4.2, 180, -12]], ['CHEM1_BLNKBLNK', 'Chemical', [132, 40, 4.2, 180, -12]], ['WARRIOR1_BLNKBLNK', 'Warrior', [92, 38, 4.2, 180, -12]], ['DEATH1_BLNKBLNK', 'Darkworld', [116, 96, 5.2, 180, -10]]]) {
      const p = await page(map, [1600, 900]); await p.eval(`(() => { const a = SF.app, z = Math.max(0, a.world.findHeight(${eye[0]}, ${eye[1]}) / SF.STEPS_PER_CELL); a.game.combat.groundUpdate = () => {}; ${hour ? `SF.gfx.setLook(SF.lookAtHour(window.__look0, ${hour}, 1));` : ''} a._look = { x: ${eye[0]}, y: ${eye[1]}, z: z + ${eye[2]}, h: ${eye[3]}, p: ${eye[4]} }; a._pin = () => { const s = a.ship; s.x = ${eye[0]}; s.y = ${eye[1]}; s.z = 60; s.speed = 256; s.savePrev(); }; SF.gfx.cut = true; return 1; })()`);
      pics.push([await shot(p, 'world_' + map, 6000), t]); await p.close();
    }
    sheet('worlds.jpg', 2, pics);
  },
  async sets(only) {
    const B = { earth: ['ACADEMY1_M_09M_09', [0.30, 0.31, 0.30], 14, [1, 2, 4, 5, 6, 26, 24, 7, 15, 20, 18, 19, 17, 10, 11, 9, 12, 14, 13, 8, 27, 28, 30, 16]], sea: ['EARTH1_E_11E_11', [0.30, 0.31, 0.30], 14, [1, 2, 3, 4, 5, 6, 17, 22, 20, 9, 16, 7, 12, 18, 13, 14, 15, 19, 8, 10, 11]],
      ice: ['ICE_MININGST', [0.66, 0.71, 0.78], null, [1, 2, 4, 5, 26, 24, 19, 18, 12, 20, 30, 29, 10, 17, 6, 13, 7, 15, 11, 22, 8, 14, 9, 16, 27]], chemical: ['CHEM1_BLNKBLNK', [0.30, 0.30, 0.26], null, [3, 2, 1, 9, 11, 10, 32, 30, 29, 6, 5, 4, 13, 16, 25, 20, 12, 17, 14, 22, 23, 18, 7, 8, 15, 24, 19, 21]],
      warrior: ['WARRIOR1_BLNKBLNK', [0.26, 0.27, 0.16], null, [20, 17, 18, 1, 2, 3, 6, 25, 27, 21, 23, 22, 24, 5, 16, 9, 26, 12, 14, 10, 7, 11, 13, 15, 8]], death: ['DEATH1_BLNKBLNK', [0.16, 0.15, 0.18], null, [1, 2, 3, 4, 5, 6, 20, 24, 27, 28, 29, 30, 9, 10, 11, 12, 13, 31, 7, 17, 18, 19, 21, 22, 23]] };
    for (const n in B) {
      if (only && !only.includes(n)) continue; const [map, floor, hour, ids] = B[n], p = await page(map, [1600, 620]);
      // the lowest place of the map gets a plain floor; the small ones stand in front, the tall ones behind, every row as wide as the others
      console.log(n, await p.eval(`(() => { const a = SF.app, w = a.world, O = a.objects, P = 16777216, FOV = 21, k = Math.tan(FOV * Math.PI / 360) * 1600 / 620, gap = 1.0; let best = 1e9, X = 0, Y = 0;
        for (let y = 0; y < 256; y += 8) for (let x = 0; x < 256; x += 8) { let t = 0; for (let j = -28; j <= 28 && t < best; j += 2) for (let i = -34; i <= 34; i += 2) t = Math.max(t, w.h((x + i) & 255, (y + j) & 255)); if (t < best) { best = t; X = x; Y = y; } }
        for (let j = -40; j <= 40; j += 2) for (let i = -40; i <= 40; i += 2) O.setCell(((X + i) & 255) >> 1, ((Y + j) & 255) >> 1, 0); const Z = Math.max(0, (best - 17) / 8) + 0.6; window.__calm(); a._pin = () => { const s = a.ship; s.x = X; s.y = Y; s.z = Z + 60; s.speed = 256; s.savePrev(); };
        const S = ${JSON.stringify(ids)}.map((id) => { let q = [9, 9, 9], b = [-9, -9, -9]; for (const c of O.gfx.statics[id].boxes) for (let i = 0; i < 3; i++) { const u = c[4 + i] / P, v = c[7 + i] / P; q[i] = Math.min(q[i], i ? u : -u, i ? v : -v); b[i] = Math.max(b[i], i ? u : -u, i ? v : -v); } return { id, x0: q[0], w: b[0] - q[0], h: b[2] }; }).sort((p, q) => p.h - q.h);
        const all = S.reduce((t, e) => t + e.w + gap, 0), rows = [[], [], []]; let sum = 0; for (const e of S) { rows[Math.min(2, Math.floor((sum + e.w / 2) / all * 3))].push(e); sum += e.w + gap; } let D = 0;
        rows.forEach((R, r) => { R.sort((p, q) => (p.id * 7) % 11 - (q.id * 7) % 11); const wide = R.reduce((t, e) => t + e.w + gap, -gap); D = Math.max(D, (wide / 2 + 2.2) / k - r * 6.5); let x = -wide / 2; R.forEach((e, i) => { const q = O._entry(((X >> 1) - 12 + i) & 127, ((Y >> 1) + r * 3) & 127, e.id); q.z = Z; q.sx = SF.sx(X) + (x - e.x0) * SF.CELL; q.sz = SF.sz(Y + r * 6.5); O._add(q); x += e.w + gap; }); });
        const M = SF.modelKit; M.M.board = [${floor.join()}, 1, 0, 0.9, 0, 0]; const mb = M.New(); M.box(mb, 'board', -60, -D - 8, -0.6, 60, 36, 0); const slab = new THREE.Mesh(mb.toGeometry(SF.MODEL_SCALE).opaque, SF.gfx.modelMaterial()); slab.position.set(SF.sx(X), Z * SF.CELL, SF.sz(Y)); slab.frustumCulled = false; SF.gfx.castShadow(slab); a.scene.add(slab);
        ${hour ? `SF.gfx.setLook(SF.lookAtHour(window.__look0, ${hour}, 1));` : ''} const up = Math.max(4.5, (D - 2.5) * Math.tan(FOV * Math.PI / 360) * 0.94); window.__look([X, Y - D, Z + up], [X, Y, Z + up - 0.02 * D], FOV); return [X, Y, Z.toFixed(1), D.toFixed(1), up.toFixed(1), rows.map((R) => R.map((e) => e.id).join())].join(' | '); })()`));
      const f = await shot(p, 'set_' + n, 6000); await p.close(); sheet('sets_' + n + '.jpg', 1, [[f, '']]);
    }
  },
  // ---- the model of the page's last section (workshop/models/snowman.js), in the game, at the place where the game itself puts it
  async own() {
    const p = await page('ICE_MININGST', [1600, 760]); await p.eval(fs.readFileSync(path.join(ROOT, 'workshop/models/snowman.js'), 'utf8'));
    await p.eval(`(() => { const a = SF.app, w = a.world, O = a.objects, X = 154, Y = 198; window.__calm(); SF.gfx.setLook(SF.lookAtHour(window.__look0, 10, 1)); const z = Math.max(0, w.findHeight(X, Y) / 8); O.setCell(X >> 1, Y >> 1, 0); window.__put('SNOWMEN', X, Y, z, 0.2); a._pin = () => { const s = a.ship; s.god = true; s.x = X + 1.2; s.y = Y + 2.4; s.z = z + 5.2; s.x_rot = s.x_dir = Math.round(-28 / 360 * SF.ROT) & SF.ROT_LIMIT; s.z_rot = Math.round(-20 / 360 * SF.ROT) & SF.ROT_LIMIT; s.speed = 1200; s.thrust_control = 1024; s.savePrev(); }; window.__look([X - 2.5, Y - 2.5, z + 0.85], [X + 0.25, Y + 0.1, z + 1.0], 47); return z; })()`);
    const f = await shot(p, 'own', 6000); await p.close(); sheet('snowmen.jpg', 1, [[f, '']]);
  },
};
// what the bench needs to be quiet: no guns below, no clouds, the light of the afternoon
const CLEAR = 'a.game.combat.groundUpdate = () => {}; SF.gfx.setLook(Object.assign({}, SF.lookAtHour(SF.gfx.look, 14.5, 1), { air: null })); SF.gfx.cut = true; window.__look0 = SF.gfx.look';
function bench(name, cols, L, o, far, first) {
  const D = [0.44, -0.74, 0.42], d = Math.hypot(...D), f = path.join(TMP, name + '.jpg');
  run('craft_stage.js', [f, '--q', Q, '--keep', '--map', o.map, '--at', o.at, '--size', '1000x640', ...(o.js ? ['--js', o.js] : []), ...L.map(([k, , s], i) => `${k}@0,0,0 | ${D.map((v) => (v / d * far(s)).toFixed(3)).join()},0,0,0,f30,w${i ? 1200 : first || 3500}`)]);
  sheet(name + '.jpg', cols, L.map((q, i) => [f.replace('.jpg', '_' + i + '.png'), q[1]]), { size: 25 });
}

// ---- the numbers of the page: how many triangles, how many kinds. The builders run here without a browser
function numbers() {
  const c = { console: { log() {}, warn() {}, error() {} }, performance }; c.globalThis = c.window = c.self = c; vm.createContext(c); const load = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
  load('demo/vendor/three.min.js'); for (const f of ['core', 'ag', 'meshbuilder', 'terrain_shader', 'model_mats', 'kit', 'models_ship', 'models_buildings', 'models_earth', 'models_sets', 'models_sea', 'models_city', 'models_worldkit', 'models_ice', 'models_chem', 'models_warrior', 'models_death', 'models_bigships', 'models_mother', 'models_cruisers', 'ship_model', 'craft_kit', 'models_fighters', 'models_craft', 'models_space', 'ship_mega']) load('demo/js/sf_' + f + '.js');
  for (const f of fs.readdirSync(path.join(ROOT, 'demo/data')).filter((f) => /^graphics_/.test(f))) load('demo/data/' + f);
  const SF = c.SF, D = c.SF_GFXDATA, L = [0, 1, 2, 3], tri = (b) => b.indices.length / 3, at = (fn) => L.map((l) => SF.atLevel(l, () => tri(fn()))), foes = {}, big = {};
  for (const set in D) for (const t of [16, 17, 18, 19, 32, 34]) { const q = D[set].ships && D[set].ships[t]; if (!q) continue; if (t < 32) { const n = SF.fighterDesign(q, 0); foes[n] = foes[n] || at(() => SF.buildFighterParts(q, 0).whole); } else { const n = SF.cruiserDesign(q); big[n] = big[n] || L.map((l) => tri(SF.buildCruiser(q, { side: 0, lod: l }).whole)); } }
  const E = D.EARTH.ships, M = L.map((l) => { const o = SF.buildMothership(E[33], { side: 1, lod: l }); return o.parts.reduce((n, p) => n + tri(p), 0) + (o.bay ? tri(o.bay) : 0); }), ship = (l) => at(() => SF.shipModel.build({ laser: l, engine: l, control: l, shields: l })), kinds = new Set(Object.values(SF.SET_MODEL).flat().filter((k) => k && !/RUBBLE|TREE|PALM/.test(k)));
  const rows = [['the tower of the pictures', [at(() => SF.buildingModels.E_STACK_TOWER(4))]], [`an enemy fighter (${Object.keys(foes).length} designs)`, Object.values(foes)], ['a fighter of our side', [at(() => SF.buildFighterParts(E[16], 1).whole)]], ["the player's ship, bare to full", [ship(0), ship(7)]], [`a cruiser (${Object.keys(big).length} designs)`, Object.values(big)], ['the mothership', [M]], [`a station (${Object.keys(SF.STATIONS).length} designs)`, Object.keys(SF.STATIONS).map((n) => at(() => SF.buildStation(n)))]];
  const cell = (A, l) => { const v = A.map((a) => a[l]), lo = Math.min(...v), hi = Math.max(...v); return lo === hi ? n0(lo) : n0(lo) + ' to ' + n0(hi); };
  return `| Triangles | Level 0 | Level 1 | Level 2<br>level 3 |\n|---|---:|---:|---:|\n${rows.map(([t, A]) => `| ${t} | ${cell(A, 0)} | ${cell(A, 1)} | ${cell(A, 2)}<br>${cell(A, 3)} |`).join('\n')}\n\n${kinds.size} kinds of buildings, guns, walls and pipes stand on the maps, in ${[...kinds].reduce((n, k) => n + ((SF.MODEL_VARIANTS || {})[k] || [k]).length, 0)} dresses.\n`;
}
function table(check) {
  const f = path.join(ROOT, 'workshop/models/README.md'), was = fs.readFileSync(f, 'utf8'), now = was.replace(/(<!-- made: models-table -->\n)[^]*?(<!-- \/made -->)/, (_, a, b) => a + numbers() + b);
  if (!/<!-- made: models-table -->/.test(was)) throw new Error('no place for the table in ' + f); if (check) { console.log(now === was ? 'the numbers in workshop/models/README.md are right' : 'the numbers in workshop/models/README.md are old: node tools/model_sheets.js --table'); if (now !== was) process.exitCode = 1; return; }
  if (now !== was) fs.writeFileSync(f, now); console.log('workshop/models/README.md: ' + (now === was ? 'nothing new' : 'written'));
}

async function main() {
  if (flag('table')) return table(false); if (flag('check')) return table(true);
  const L = A.length ? A : Object.keys(SHEETS); fs.mkdirSync(TO, { recursive: true });
  for (const q of L) { const [k, only] = q.split(':'); if (!SHEETS[k]) { console.log('no sheet ' + k + ': ' + Object.keys(SHEETS).join(' ')); process.exitCode = 1; continue; } const t = Date.now(); await SHEETS[k](only && only.split(',')); console.log(q, ((Date.now() - t) / 1000).toFixed(0) + ' s'); }
  if (!KEEP) fs.rmSync(TMP, { recursive: true, force: true });
}
main().catch((e) => { console.log('FAILED', e.message); process.exitCode = 1; });
// made with ❤ by idlebg.com
