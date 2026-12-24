// sf_map.js — the tactical map (key M) written with the pen of the display (sf_pen.js): the letters, signs and colours of the radar and of the picture, so
// that they have to be learnt once; and the map of space. There is no land in space: what one sees is the layer of rocks as it lies there, every rock with
// its own body, guns on their rocks, the stations and all ships on a stem that ends in the layer's middle: so much over it, or (dashed) under it, and
// beside the sign how much higher or lower than we. invented. Looks only: it reads the simulation.
//
//   SF.TacMap.scene(ui, d)         the scene of space for this world, to be drawn with the map's camera; null over land (sf_ui.js draws the land)
//   SF.TacMap.draw(ui, d)  -> true when it has written the map; false: sf_ui.js writes the old one (ORIGINAL 1995 over land, or no pen)
//   SF.TacMap.close()              the map is shut
//   SF.TacMap.way(x, y, dx, dy)    the pieces of a way that runs over the edge of the map and comes in on the other side (pure; tests/map_test.js)
//   SF.TacMap.words(items, W, H, blocks)   which signs get their words, and on which side (pure)
(function (root) {
  'use strict';
  const SF = root.SF, TAU = Math.PI * 2, D = SF.VisorDraw, C = D.C, T = SF.letters, { clamp, wrapD, label, value, wide, S, M, midO, smallO } = D, ROWS = 'ABCDEFGH', P24 = 16777216;
  const LN = { glow: 0.16, veil: 0.30, fix: true }, THIN = { glow: 0.06, fix: true }, TX = { glow: 0.12, veil: 0.62, fix: true }, SOLID = { paint: true, fix: true }, SOFT = { breath: true, fix: true }, NEAR = 15;      // NEAR: signs of one side that stand closer than this are one sign, and its words say how many
  const wrap = (v) => ((v % 256) + 256) % 256, at = { x: 0, y: 0 }, A = { x: 0, y: 0 }, B = { x: 0, y: 0 };

  // ---- space: the rocks ------------------------------------------------------------------------------------------------------------------
  const VS = `attribute vec2 aRock; attribute float aTone; varying vec3 vN, vC; uniform vec3 uA, uB, uSun; uniform vec2 uMid;
    void main() { vec4 p = instanceMatrix * vec4(position, 1.0); vec3 n = normalize(mat3(instanceMatrix) * normal); float up = clamp((p.y - uMid.x) / uMid.y, -1.0, 1.0);
      vC = mix(uA, uB, aTone) * mix(0.45, 1.0, aRock.x) * (1.0 + 0.45 * up) * mix(vec3(0.80, 0.95, 1.25), vec3(1.0), smoothstep(-0.7, 0.3, up)); vN = n; gl_Position = projectionMatrix * viewMatrix * p; }`;
  const FS = `varying vec3 vN, vC; uniform vec3 uSun; uniform float uDim; void main() { vec3 n = normalize(vN); float d = max(dot(n, uSun), 0.0); gl_FragColor = vec4(pow(vC * (0.16 + 0.22 * max(n.y, 0.0) + 1.75 * d) * uDim, vec3(0.4545)), 1.0); }`;
  class Field {
    constructor(world) {
      this.world = world; this.scene = new THREE.Scene(); this.guns = []; const R = (SF.space && SF.space.row) || {}, q = R.rock || {}, v = (a) => ({ value: new THREE.Vector3(...a) }); this.mid = (R.dust ? R.dust.y : 28) / SF.CELL; this.level = -1; this.mesh = [];
      this.mat = new THREE.ShaderMaterial({ uniforms: { uA: v(q.a || [0.09, 0.08, 0.07]), uB: v(q.b || [0.30, 0.27, 0.23]), uSun: { value: new THREE.Vector3(-0.72, 0.62, 0.30).normalize() }, uMid: { value: new THREE.Vector2(this.mid * SF.CELL, 30) }, uDim: { value: 0.62 } }, vertexShader: VS, fragmentShader: FS });
    }
    // every rock that is there now; level: how fine its body is (sf_models_rocks.js: 3 when one looks close, 4 for the whole field)
    build(level) {
      for (const m of this.mesh) { this.scene.remove(m); m.dispose(); m.geometry.dispose(); } this.mesh.length = 0; this.guns.length = 0; this.level = level; const W = this.world, R = SF.space && SF.space.rocks, by = new Map(), g = SF.OMAP, o = new THREE.Matrix4();
      for (let oy = 0; oy < g; oy++) for (let ox = 0; ox < g; ox++) {
        const id = W.p(ox, oy); if (!id || id > 24) continue; const h = W.objectBaseHeight(ox, oy) / SF.STEPS_PER_CELL; if (id < 9) { this.guns.push({ x: ox * 2, y: oy * 2, z: h, id }); continue; }
        const i = R && R.at ? R.at.get((oy << 7) | ox) : null, k = i != null ? R.key[i] : (SF.rockKind(id) << 4) | ((ox * 7 + oy * 13) % SF.ROCK_BODIES); let L = by.get(k); if (!L) by.set(k, L = []); L.push(SF.sx(ox * 2), SF.sy(h), SF.sz(oy * 2), id, i != null ? R.seed[i * 6 + 2] : 0.5);
      }
      for (const [k, L] of by) { const n = L.length / 5, G = SF.sameGeometry(SF.spaceRock(k >> 4, k & 15, level)), m = new THREE.InstancedMesh(G, this.mat, n), t = new Float32Array(n); for (let j = 0; j < n; j++) { o.copy(SF.rockTurn(L[j * 5 + 3])); o.setPosition(L[j * 5], L[j * 5 + 1], L[j * 5 + 2]); m.setMatrixAt(j, o); t[j] = L[j * 5 + 4]; } G.setAttribute('aTone', new THREE.InstancedBufferAttribute(t, 1)); m.frustumCulled = false; this.scene.add(m); this.mesh.push(m); }
    }
    dispose() { for (const m of this.mesh) { m.dispose(); m.geometry.dispose(); } this.mesh.length = 0; this.mat.dispose(); }
  }

  // ---- pure helpers ----------------------------------------------------------------------------------------------------------------------
  // the world has no end: a way of (dx, dy) cells from (x, y) as pieces inside 0..256
  function way(x, y, dx, dy) {
    const cut = [0, 1]; for (const [p, d] of [[x, dx], [y, dy]]) if (d) for (const e of [0, 256]) { const t = (e - p) / d; if (t > 1e-6 && t < 1 - 1e-6) cut.push(t); } cut.sort((a, b) => a - b); const out = [];
    for (let i = 0; i + 1 < cut.length; i++) { const a = cut[i], b = cut[i + 1], m = (a + b) / 2, ox = -256 * Math.floor((x + dx * m) / 256), oy = -256 * Math.floor((y + dy * m) / 256); if (b - a > 1e-6) out.push([x + dx * a + ox, y + dy * a + oy, x + dx * b + ox, y + dy * b + oy]); } return out;
  }
  // words beside the signs: the most important first; right, left, over, under its sign, never on another word, sign or instrument; what finds no room stays a
  // sign. items: { id, x, y, r, w, p }; -> a (0 or 1), tx (left end), ty (middle). mem (Map) keeps the side a word had
  function words(items, W, H, blocks, mem) {
    const z = 13, boxes = items.map((q) => [q.x - q.r, q.y - q.r, 2 * q.r, 2 * q.r, q.id]), hit = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]; for (const b of blocks) boxes.push(b);
    for (const q of [...items].sort((a, b) => b.p - a.p)) {
      q.a = 0; if (!(q.w > 0)) continue; const gap = q.r + 5, side = mem && mem.get(q.id), S0 = [0, 1, 2, 3]; if (side) S0.sort((a, b) => (a === side ? -1 : b === side ? 1 : a - b));
      for (const s of S0) { const x = s === 0 ? q.x + gap : s === 1 ? q.x - gap - q.w : q.x - q.w / 2, y = s < 2 ? q.y : s === 2 ? q.y - gap - z / 2 : q.y + gap + z / 2, b = [x - 2, y - z / 2 - 1, q.w + 4, z + 2, q.id]; if (b[0] < 8 || b[1] < 6 || b[0] + b[2] > W - 8 || b[1] + b[3] > H - 6 || boxes.some((e) => e[4] !== q.id && hit(e, b))) continue; q.a = 1; q.tx = x; q.ty = y; boxes.push([b[0], b[1], b[2], b[3], -1]); if (mem) mem.set(q.id, s); break; }
    } return items;
  }

  // what a sign stands for that stands for several: kinds { FIGHTER: 3, ... } without its own kind own
  const some = (n, w) => n + ' ' + w + (n > 1 ? 'S' : ''), crowd = (own, kinds, names) => { const k = Object.keys(kinds); if (names && names.length) own = [own, ...names].join(', '); if (!k.length) return own; const n = kinds[own] || 0; return [n ? some(n + 1, own) : own, ...k.filter((w) => w !== own).map((w) => some(kinds[w], w))].join(', '); };

  // ---- the map ---------------------------------------------------------------------------------------------------------------------------
  const Map2 = { field: null, on: 0, ink: null, m: null, mem: new Map(), lum: { v: new Uint8Array([46]), w: 1, h: 1 }, last: 0, way, words, crowd };
  Map2.scene = function (ui, d) {
    const W = d && d.world; if (!W || !W.space) { if (this.field) { this.field.dispose(); this.field = null; } return null; } if (!this.field || this.field.world !== W) { if (this.field) this.field.dispose(); this.field = new Field(W); }
    const l = ui.mapZoom > 1 ? 3 : 4; if (this.field.level !== l || !this.on) this.field.build(l); return this.field.scene;
  };
  Map2.close = function () { this.on = 0; this.mem.clear(); if (root.document.body) root.document.body.classList.remove('sf-mapnew'); };
  Map2.draw = function (ui, d) {
    const V = SF.Visor && SF.Visor.live, sh = d && d.ship, W0 = d && d.world; if (!V || !sh || !W0 || (!W0.space && !(SF.uiOptions && SF.uiOptions.newHud))) { this.close(); return false; } if (!V.pen) V.pen = new SF.Pen(V.cv);
    const body = root.document.body.classList; if (!this.on) { body.add('sf-mapnew'); ui._begin(); this.m = SF.Visor.newModel(); this.ink = this.ink || new SF.Ink(3000); this.last = 0; }
    const now = root.performance.now(), dt = clamp((now - (this.last || now)) / 1000, 0, 0.1), w = root.innerWidth, h = root.innerHeight, dpr = Math.min(2, root.devicePixelRatio || 1), q = Math.min(w / 1280, h / 720), k = q > 1 ? Math.pow(q, 0.96) : q, W = w / k, H = h / k, pen = V.pen; this.last = now; this.on = Math.min(1, Math.max(this.on, 0.01) + dt / 0.45);
    { root.document.documentElement.style.setProperty('--sfv-k', k.toFixed(4)); } pen.size(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))); const L = this.L = { look: 'map', w, h, k, W, H, cx: W / 2, cy: H / 2, B: { nav: [W / 2 - 330, 26, 660, 24], sub: [W / 2 - 270, 52, 540, 18] } }, i = this.ink.weigh(k * dpr).start(k * dpr), m = this.m;
    SF.Visor.feed(m, d, { x: sh.x, y: sh.y, z: sh.z, h: sh.x_rot, pi: 0, r: 0 }, dt); this.write(i, L, m, ui, d);
    const g = 1 - Math.pow(1 - this.on, 2); pen.draw([i], { on: g, move: [0, 0], bend: 0, hit: 0, seed: 0, soft: [4.6 * k * dpr, 5.5 * k * dpr], time: m.t, dt, lum: this.lum, map: null }); return true;
  };
  Map2.write = function (i, L, m, ui, d) {
    const cam = ui._mapCam, e = cam.matrixWorldInverse.elements, p = cam.projectionMatrix.elements, W = L.W, H = L.H, space = m.space, F = this.field, mid = space ? F.mid : 0, zoom = ui.mapZoom, z1 = zoom > 1, hgt = d.world.height, sh = d.ship, me = { x: wrap(sh.x), y: wrap(sh.y), z: sh.z };
    // a place of the map (cells) in the picture
    const put = (x, y, z, o) => { const X = SF.sx(x), Y = SF.sy(z), Z = SF.sz(y), u = e[0] * X + e[4] * Y + e[8] * Z + e[12], v = e[1] * X + e[5] * Y + e[9] * Z + e[13]; o.x = (u * p[0] + p[12]) * 0.5 * W + W / 2; o.y = H / 2 - (v * p[5] + p[13]) * 0.5 * H; return o; }, seen = (o, r) => o.x > -r && o.y > -r && o.x < W + r && o.y < H + r;
    const line = (x0, y0, x1, y1, w, dash) => { put(x0, y0, mid, A); put(x1, y1, mid, B); if (!dash) { i.line(A.x, A.y, B.x, B.y, w); return; } const l = Math.hypot(B.x - A.x, B.y - A.y), n = Math.max(1, Math.round(l / dash)); for (let j = 0; j < n; j++) { const a = j / n, b = (j + 0.55) / n; i.line(A.x + (B.x - A.x) * a, A.y + (B.y - A.y) * a, A.x + (B.x - A.x) * b, A.y + (B.y - A.y) * b, w); } };
    // the same line on the land itself
    const lay = (x0, y0, x1, y1, w, dash) => { if (space) { line(x0, y0, x1, y1, w, dash); return; } const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / 2)), g = (t, o) => { const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; return put(x, y, ground(Math.min(x, 255.9), Math.min(y, 255.9)) + 0.3, o); }; let run = 0; g(0, A); for (let j = 1; j <= n; j++) { g(j / n, B); if (!dash || (run % (2 * dash)) < dash * 1.1) i.line(A.x, A.y, B.x, B.y, w); run += Math.hypot(B.x - A.x, B.y - A.y); A.x = B.x; A.y = B.y; } };
    const ground = (x, y) => (space ? mid : hgt ? Math.max(0, hgt[((y & 255) << 8) | (x & 255)] - SF.FLOOR) / SF.STEPS_PER_CELL : 0), items = this.items || (this.items = []), blocks = [[W / 2 - 330, 14, 660, 60, -2], [16, 14, 262, 108, -2], [W / 2 - 230, H - 50, 460, 40, -2]]; items.length = 0;
    // the field: its two near edges with the names of rows and columns, the sectors; the one we are over is lit
    const c = me.x >> 5, r = me.y >> 5, ED = space && SF.space.edge; if (space) { i.pen(C.cyan, 0.17, THIN); for (let j = 1; j < 8; j++) { line(j * 32, 0, j * 32, 256, 1); line(0, j * 32, 256, j * 32, 1); } i.pen(C.cyan, 0.32, THIN); line(0, 256, 256, 256, 1.1); line(0, 0, 0, 256, 1.1); }
    i.pen(C.soft, 0.75, LN); line(0, 0, 256, 0, 1.4); line(256, 0, 256, 256, 1.4); i.pen(C.amber, 0.7, LN); { const x = c * 32, y = r * 32; lay(x, y, x + 32, y, 1.3); lay(x + 32, y, x + 32, y + 32, 1.3); lay(x + 32, y + 32, x, y + 32, 1.3); lay(x, y + 32, x, y, 1.3); }
    for (let j = 0; j < 8; j++) { put((j + 0.5) * 32, -7, mid, at); i.pen(j === c ? C.amber : C.soft, j === c ? 1 : 0.85, TX).text(String(j + 1), at.x, at.y, 15, midO[1]); blocks.push([at.x - 9, at.y - 9, 18, 18, -2]); put(263, (j + 0.5) * 32, mid, at); i.pen(j === r ? C.amber : C.soft, j === r ? 1 : 0.85, TX).text(ROWS[j], at.x, at.y, 15, midO[1]); blocks.push([at.x - 9, at.y - 9, 18, 18, -2]); }
    if (z1) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { put(x * 32 + 28, y * 32 + 3, mid, at); if (seen(at, 0)) i.pen(x === c && y === r ? C.amber : C.soft, x === c && y === r ? 0.9 : 0.45, TX).text(String(x + 1) + ROWS[y], at.x, at.y, 12, midO[1]); }
    put(128, 262, mid, at); i.pen(C.amber, 0.95, TX).text('N', at.x, at.y, 14, midO[1]); put(128, 270, mid, A); i.pen(C.amber, 0.95, LN).tri(A.x, A.y - 4, A.x + 4, A.y + 3, A.x - 4, A.y + 3);
    if (ED) { i.pen(C.amber, 0.55, LN); line(ED.x, 0, ED.x, 256, 1.2, 11); line(0, ED.y, 256, ED.y, 1.2, 11); }
    // what stands on the ground: soft points; guns are signs of their own
    let guns = 0; { const s = z1 ? 1.5 : 1.0; i.pen(C.soft, 0.5, SOLID); for (const o of d.objects || []) { if (!o || o.id < 9) continue; put(wrap(o.x), wrap(o.y), o.top || o.z || 0, at); if (seen(at, 4)) i.disc(at.x, at.y, s); } }
    for (const o of space ? F.guns : d.objects || []) { if (!o || !(o.id < 9)) continue; guns++; put(wrap(o.x), wrap(o.y), (space ? o.z : o.top || o.z || 0) + 0.6, at); if (!seen(at, 6)) continue; const s = z1 ? 3.4 : 2.1; i.pen(C.dark, 0.6, SOLID).box(at.x - s - 1, at.y - s - 1, 2 * s + 2, 2 * s + 2); i.pen(C.red, 0.95, SOLID).box(at.x - s, at.y - s, 2 * s, 2 * s); }
    // the way to where we have to go, over the edge when that is shorter
    if (m.nav) { const n = m.nav.q; i.pen(C.amber, 0.65, LN); for (const s of way(me.x, me.y, wrapD(n.x - me.x), wrapD(n.y - me.y))) lay(s[0], s[1], s[2], s[3], 1.3, space ? 9 : 5); }
    const N = d.mission, path = N && N.path; if (path) { i.pen(C.cyan, 0.45, LN); for (let j = 0; j < path.length; j++) { const a = path[j], b = path[(j + 1) % path.length]; if (Math.abs(a[0] - b[0]) > 128 || Math.abs(a[1] - b[1]) > 128) continue; put(a[0], a[1], a[2], A); put(b[0], b[1], b[2], B); const l = Math.hypot(B.x - A.x, B.y - A.y), n = Math.max(1, Math.round(l / 9)); for (let u = 0; u < n; u++) i.line(A.x + (B.x - A.x) * u / n, A.y + (B.y - A.y) * u / n, A.x + (B.x - A.x) * (u + 0.45) / n, A.y + (B.y - A.y) * (u + 0.45) / n, 1.1); } }
    // a stem to the ground (in space to the middle of the rocks; dashed when it stands under it), a ring where it ends
    const stem = (x, y, z, col, s) => { put(x, y, ground(x, y), A); put(x, y, z, at); const dy = at.y - A.y; if (Math.abs(dy) > 5) { i.pen(col, 0.55 * s, LN); if (dy < 0) i.line(A.x, A.y, at.x, at.y, 1.1); else for (let j = 0; j < dy; j += 6) i.line(A.x, A.y + j, A.x, A.y + Math.min(dy, j + 3), 1.1); i.pen(col, 0.8 * s, LN).arc(A.x, A.y, z1 ? 5 : 3.4, 0, TAU, 1.1, (z1 ? 5 : 3.4) * 0.62); } return at; };
    const over = (z) => { const u = Math.round(z - me.z); return u > 0 ? '+' + u : u < 0 ? '-' + -u : ''; }, item = (id, x, y, r, name, num, col, p) => { const w = (name ? wide(i, name, M, midO[0]) : 0) + (num ? wide(i, num, 12, midO[0]) + (name ? 7 : 0) : 0); items.push({ id, x, y, r, w, p, name, num, col, a: 0, tx: 0, ty: 0 }); };
    // targets on the ground, the mothership
    let targets = 0, ships = 0; const jam = N && N.scannerBust; if (!jam) for (const g of d.ground || []) { if (g[2] !== 0) continue; targets++; const z = ground(g[0], g[1]) + (space ? 0 : 0.6); put(g[0], g[1], z, at); if (!seen(at, 8)) continue; const s = 5.4; i.pen(C.dark, 0.55, SOLID).disc(at.x, at.y, s + 1.5); i.pen(C.red, 1, LN).poly([at.x, at.y - s, at.x + s, at.y, at.x, at.y + s, at.x - s, at.y], 1.5, true).disc(at.x, at.y, 1.5); if (targets < 40) item('g' + g[0] + ',' + g[1], at.x, at.y, s + 1, '', '', C.red, -1); }
    const mo = N && N.mother; if (mo) { const f = mo.friend !== false, col = f ? C.cyan : C.red, x = wrap(mo.x), y = wrap(mo.y); stem(x, y, mo.z, col, 1); i.pen(C.dark, 0.5, SOLID).disc(at.x, at.y, 9); i.pen(col, 1, LN); if (f) i.arc(at.x, at.y, 7.5, 0, TAU, 1.7); else i.poly([at.x, at.y - 8, at.x + 8, at.y, at.x, at.y + 8, at.x - 8, at.y], 1.7, true); i.line(at.x - 7.5, at.y, at.x + 7.5, at.y, 1.7); item('mother', at.x, at.y, 9, f ? 'MOTHERSHIP' : 'HOSTILE MOTHERSHIP', over(mo.z), col, 90); }
    // ships: triangles against us (solid: it hunts us), rings with us, a square on the ground, a diamond that only drifts; a second diamond round what the mission wants
    const mark = d.mark && d.mark.e, wing = d.wing || [], P = (s) => (s.e === mark ? 80 : 0) + (s.save ? 60 : 0) + (s.kind === 'big' ? 40 : 0) + (wing.some((f) => f.e === s.e) ? 30 : 0) + (s.must ? 20 : 0) - s.dist / 100, list = [...(d.air || [])].sort((a, b) => P(b) - P(a)), lead = []; let foes = 0, friends = 0, with_ = 0; put(me.x, me.y, me.z, at); const MX = at.x, MY = at.y;
    for (const s of list) {
      const x = wrap(s.x), y = wrap(s.y), col = s.friend ? C.green : C.red, big = s.kind === 'big'; if (s.kind === 'chute' || s.kind === 'missile') { put(x, y, s.z, at); if (seen(at, 6)) { i.pen(s.kind === 'chute' ? C.ink : s.friend ? C.cyan : C.amber, 1, LN).disc(at.x, at.y, 1.8); if (s.kind === 'chute') i.arc(at.x, at.y - 2, 4.4, Math.PI, TAU, 1.2); } continue; }
      if (s.friend) friends++; else foes++; if (s.must) targets++; ships++; put(x, y, s.z, at); if (s.friend && Math.hypot(at.x - MX, at.y - MY) < NEAR * (z1 ? 0.8 : 1)) { with_++; continue; } { const q = lead.find((q) => q.f === !!s.friend && Math.hypot(q.X - at.x, q.Y - at.y) < NEAR); if (q) { const w = wing.find((f) => f.e === s.e), n = SF.craftName(s); if (w && w.name) q.names.push(w.name); else q.more[n] = (q.more[n] || 0) + 1; continue; } }
      stem(x, y, s.z, col, 1); if (!seen(at, 20)) continue; const X = at.x, Y = at.y, a = SF.rotToRad(s.h || 0); put(x - Math.sin(a) * 6, y - Math.cos(a) * 6, s.z, B); const l = Math.hypot(B.x - X, B.y - Y) || 1, u = (B.x - X) / l, v = (B.y - Y) / l, z = (big ? 11 : 6.6) * (z1 ? 1.2 : 1), W1 = wing.findIndex((f) => f.e === s.e); let R = z + 1;
      i.pen(C.dark, 0.5, SOLID).disc(X, Y, z + 1); i.pen(col, 1, LN);
      if (s.kind === 'sat') i.poly([X, Y - z, X + z, Y, X, Y + z, X - z, Y], 1.5, true); else if (s.kind === 'car') i.poly([X - z * 0.7, Y - z * 0.7, X + z * 0.7, Y - z * 0.7, X + z * 0.7, Y + z * 0.7, X - z * 0.7, Y + z * 0.7], 1.5, true);
      else if (s.friend) { i.arc(X, Y, W1 >= 0 ? 7.5 : z * 0.8, 0, TAU, 1.5).line(X + u * (W1 >= 0 ? 7.5 : z * 0.8), Y + v * (W1 >= 0 ? 7.5 : z * 0.8), X + u * z * 1.9, Y + v * z * 1.9, 1.5); if (W1 >= 0) { i.pen(C.ink, 1, TX).text(String(W1 + 1), X, Y, S, smallO[1]); R = 9; } else if (!big) i.disc(X, Y, 1.6); }
      else { const t = [X + u * z * 1.25, Y + v * z * 1.25, X - u * z * 0.9 - v * z * 0.8, Y - v * z * 0.9 + u * z * 0.8, X - u * z * 0.9 + v * z * 0.8, Y - v * z * 0.9 - u * z * 0.8]; i.poly(t, 1.5, true); if (s.onMe) i.pen(col, 0.85, SOLID).tri(...t); }
      if (s.must) { i.pen(C.red, 1, LN); if (s.kind === 'sat') i.disc(X, Y, 1.8); else { const o = z + 6; R = o; i.poly([X, Y - o, X + o, Y, X, Y + o, X - o, Y], 1.2, true); } } if (s.save) { const o = z + 5; R = o; i.pen(C.green, 1, LN).arc(X, Y, o, 0, TAU, 1.1); }
      const name = W1 >= 0 ? wing[W1].name || '' : s.save ? 'PROTECT ' + SF.craftName(s) : big || s.e === mark ? SF.craftName(s) : ''; if (s.e === mark) { const o = R + 5; i.pen(C.amber, 1, LN); for (const [f, g] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) i.poly([X - f * o, Y - g * (o - 4.5), X - f * o, Y - g * o, X - f * (o - 4.5), Y - g * o], 1.7); R = o; }
      lead.push({ X, Y, R, f: !!s.friend, s, name, col, more: {}, names: [], p: P(s) });
    }
    lead.forEach((q, j) => { const many = Object.keys(q.more).length + q.names.length; item(q.s.e || j, q.X, q.Y, q.R, many ? crowd(q.f && q.name ? q.name : SF.craftName(q.s), q.more, q.names) : q.name, j < (z1 ? 24 : 16) ? over(q.s.z) : '', q.col, q.p); });
    // we
    stem(me.x, me.y, me.z, C.ink, 1); { const X = at.x, Y = at.y, a = SF.rotToRad(sh.x_rot || 0); put(me.x - Math.sin(a) * 8, me.y - Math.cos(a) * 8, me.z, B); const l = Math.hypot(B.x - X, B.y - Y) || 1, u = (B.x - X) / l, v = (B.y - Y) / l, z = z1 ? 13 : 11; i.pen(C.dark, 0.55, SOLID).disc(X, Y, z + 1); i.pen('#ffffff', 1, { glow: 0.35, paint: true, fix: true }).tri(X + u * z, Y + v * z, X - u * z * 0.75 - v * z * 0.7, Y - v * z * 0.75 + u * z * 0.7, X - u * z * 0.35, Y - v * z * 0.35).tri(X + u * z, Y + v * z, X - u * z * 0.75 + v * z * 0.7, Y - v * z * 0.75 - u * z * 0.7, X - u * z * 0.35, Y - v * z * 0.35); item('me', X, Y, z, 'YOU' + (with_ ? ', ' + some(with_, 'FRIEND') : ''), '', C.ink, 100); }
    // the words
    const LG = this.legend(m, { guns, targets, foes, friends, mother: mo }), n = LG.length, y0 = H - 34 - n * 19; blocks.push([16, y0 - 14, 220, n * 19 + 18, -2]);
    if (ED) { put(ED.x - 1, 200, mid, at); if (seen(at, 0)) item('edge', at.x, at.y, 3, 'THE FIELD ENDS HERE', '', C.amber, 5); } words(items, W, H, blocks, this.mem); for (const o of items) if (o.a) { let x = o.tx; if (o.name) { i.pen(o.col, 1, TX).text(o.name, x, o.ty, M, midO[0]); x += wide(i, o.name, M, midO[0]) + 7; } if (o.num) i.pen(C.ink, 0.95, TX).text(o.num, x, o.ty, 12, midO[0]); }
    { const col = space ? '#020407' : C.dark; i.pen(col, 0.62, SOFT).box(-60, y0 - 40, 330, n * 19 + 110, 0, 30, 56); i.pen(col, space ? 0.75 : 0.50, SOFT).disc(W / 2, 30, 470, 58, 0.97); } D.orders(i, L, m, TX, false); LG.forEach((o, j) => { const y = y0 + j * 19; o[0](i, 33, y); let x = 50; x += label(i, o[1], x, y, 0, TX, null, 0.95) + 9; if (o[2] != null) value(i, String(o[2]), x, y, 0, TX, null, 1); });
  };
  // what the signs mean, and how many there are: only what is on this map
  Map2.legend = (m, q) => {
    const sign = (col, f) => (i, x, y) => { i.pen(col, 1, LN); f(i, x, y); }, L = [[sign('#ffffff', (i, x, y) => i.tri(x + 6, y, x - 5, y - 5, x - 2, y).tri(x + 6, y, x - 5, y + 5, x - 2, y)), 'YOU', null]];
    if (q.targets) L.push([sign(C.red, (i, x, y) => i.poly([x, y - 5.4, x + 5.4, y, x, y + 5.4, x - 5.4, y], 1.5, true).disc(x, y, 1.5)), 'MISSION TARGETS', q.targets]); if (q.foes) L.push([sign(C.red, (i, x, y) => i.poly([x + 6, y, x - 5, y - 5, x - 5, y + 5], 1.5, true)), 'ENEMIES', q.foes]); if (q.friends) L.push([sign(C.green, (i, x, y) => i.arc(x, y, 5, 0, TAU, 1.5).line(x + 5, y, x + 9, y, 1.5)), 'FRIENDS', q.friends]);
    if (q.guns) L.push([(i, x, y) => i.pen(C.red, 1, SOLID).box(x - 2.8, y - 2.8, 5.6, 5.6), 'GUNS', q.guns]); if (q.mother) L.push([sign(q.mother.friend === false ? C.red : C.cyan, (i, x, y) => i.arc(x, y, 5.4, 0, TAU, 1.5).line(x - 5.4, y, x + 5.4, y, 1.5)), 'MOTHERSHIP', null]); if (m.nav) L.push([sign(C.amber, (i, x, y) => i.line(x - 7, y, x - 2.5, y, 1.4).line(x + 2.5, y, x + 7, y, 1.4)), 'YOUR WAY', null]);
    L.push([(i, x, y) => i.pen(C.ink, 0.95, TX).text('+9', x, y, 11, midO[1]), 'CELLS HIGHER THAN YOU', null]); L.push([sign(C.amber, (i, x, y) => i.poly([x - 5, y - 4, x + 5, y - 4, x + 5, y + 4, x - 5, y + 4], 1.2, true)), 'ONE SQUARE = 32 CELLS', null]); return L;
  };
  SF.TacMap = Map2; void P24;
})(typeof window !== 'undefined' ? window : globalThis);
