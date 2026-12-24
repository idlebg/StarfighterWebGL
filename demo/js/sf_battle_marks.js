// sf_battle_marks.js — what is where in a battle that is being watched (invented; 2026-12-22): thin corner brackets round the ships in
// the colour of their side, with name, distance and shields; the bases, hangars and guns on the ground by name; arrows at the edge for
// what is outside. Always on for the observer (sf_observer.js), in every other watched battle with MARKS (option battleMarks, key B).
//
//   const m = new SF.BattleMarks();  m.on = true;  m.frame(dt, { camera, game, objects, alpha, refX, refY, aim: { x, y } | null, dot, follow, dark })
//   m.pick(x, y)     the ship at a point of the picture (CSS px), as drawn last; null: none
//
// Quiet by itself: everything fades with distance, a hill in between leaves the bracket only, no text lies on another (the nearer and the
// larger ship wins, a text keeps its side while it can), and only the ship that is looked at gets its details: what it is after, who is
// after it, a thin line to its target. One 2D canvas over the picture (css/sf_battle.css); reads the simulation, never writes it.
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216, FONT = SF.letters ? SF.letters.FAMILY : 'sans-serif';      // (our own letters and the colours of the display, sf_visor_draw.js)
  const FRIEND = '138,255,184', ENEMY = '255,107,88', GROUND = '255,226,178', PALE = { [FRIEND]: '205,255,224', [ENEMY]: '255,206,197' }, SAFE = { [FRIEND]: '109,178,255', [ENEMY]: '255,148,52' }, tone = (c) => (SF.uiOptions && SF.uiOptions.sides && SAFE[c]) || c, SEE = 78, SITE = 62, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const isBig = (e) => (e.type >> 4) === 2, ease = (dt, tau) => 1 - Math.exp(-dt / tau), NOBASE = /TREE|CLOUD|PIPE|DESTROYED|LINK|WALL|GRAVE|CROSS|AST_|PIER|FREE/;
  const SECTOR = 'ABCDEFGH';

  // ---- what stands on the ground. A base: four buildings or more, each within 9 cells of another; its name is its sector on the map
  SF.battleSites = function (list) {
    const out = [], rest = [];
    for (const e of list) {
      if (e.id >= 1 && e.id <= 3) out.push({ kind: 'gun', name: /SUB/.test(e.name) ? 'SUBMARINE' : 'GUN', x: e.x, y: e.y, z: e.top, r: 0.9 });
      else if (e.id >= 4 && e.id <= 6) out.push({ kind: 'sam', name: 'MISSILE SITE', x: e.x, y: e.y, z: e.top, r: 1.1 });
      else if ((e.id === 7 || e.id === 8) && e.name !== 'FREE') out.push({ kind: 'hangar', name: /CARRIER/.test(e.name) ? 'CARRIER' : 'HANGAR', x: e.x, y: e.y, z: e.top, r: 1.8 });
      if (e.id < 60 && !NOBASE.test(e.name)) rest.push(e);
    }
    const done = new Set();
    for (const s of rest) {
      if (done.has(s)) continue; const g = [s]; done.add(s);
      for (let i = 0; i < g.length; i++) for (const q of rest) if (!done.has(q) && Math.hypot(SF.wrapDelta(q.x - g[i].x), SF.wrapDelta(q.y - g[i].y)) < 9) { done.add(q); g.push(q); }
      if (g.length < 4) continue;
      let x = 0, y = 0, top = 0, guns = 0; for (const q of g) { x += SF.wrapDelta(q.x - s.x); y += SF.wrapDelta(q.y - s.y); top = Math.max(top, q.top); if (q.id <= 6) guns++; }
      x = SF.wrap(s.x + x / g.length); y = SF.wrap(s.y + y / g.length); let r = 3; for (const q of g) r = Math.max(r, Math.hypot(SF.wrapDelta(q.x - x), SF.wrapDelta(q.y - y)) + 1);
      out.push({ kind: 'base', name: 'BASE ' + (1 + Math.floor(x / 32)) + SECTOR[Math.floor(y / 32) & 7], x, y, z: Math.min(top, 3.5 + g.reduce((a, q) => a + q.z, 0) / g.length) + 1, r, n: g.length, guns });
    }
    return out;
  };

  class BattleMarks {
    constructor() {
      const c = this.el = document.createElement('canvas'); c.id = 'sf-marks'; c.hidden = true; document.body.appendChild(c); this.g = c.getContext('2d');
      this.on = false; this.t = 0; this.w = this.h = 0; this.mem = new Map(); this.sites = []; this.siteAt = -9; this.siteKey = null; this.v = new THREE.Vector3(); this.list = []; this.boxes = []; this.turn = 0; this.shown = 0;
    }
    // everything is laid out for a picture 820 px high; a larger one gets it larger (u)
    size() { const W = root.innerWidth, H = root.innerHeight, p = Math.min(2, root.devicePixelRatio || 1), u = clamp(H / 820, 1, 1.8); if (this.W !== W || this.H !== H || this.p !== p) { this.W = W; this.H = H; this.p = p; this.u = u; this.w = W / u; this.h = H / u; this.d = p * u; this.el.width = Math.round(W * p); this.el.height = Math.round(H * p); } }
    clear() { if (!this.el.hidden) { this.el.hidden = true; this.list.length = 0; } }
    pick(x, y) { x /= this.u || 1; y /= this.u || 1; let best = null, bd = 1e9; for (const m of this.list) if (m.e && m.in) { const d = Math.hypot(m.x - x, m.y - y), r = Math.max(34, m.r * 0.9); if (d < r && d / r < bd) { bd = d / r; best = m.e; } } return best; }
    // a place in the picture: px, py, depth (cells); false behind the camera
    at(o, x, y, z) {
      const v = this.v.set(SF.sx(SF.unwrapNear(x, o.refX)), SF.sy(z), SF.sz(SF.unwrapNear(y, o.refY))).applyMatrix4(o.camera.matrixWorldInverse); this.cx = v.x; this.cy = v.y; this.depth = -v.z / SF.CELL; if (v.z > -0.4) return false;
      v.applyMatrix4(o.camera.projectionMatrix); this.px = (v.x * 0.5 + 0.5) * this.w; this.py = (-v.y * 0.5 + 0.5) * this.h; return true;
    }
    frame(dt, o) {
      this.shown += ((this.on ? 1 : 0) - this.shown) * ease(dt || 0.016, 0.12); if (!this.on && this.shown < 0.02) { this.clear(); return; }
      this.size(); if (this.el.hidden) this.el.hidden = false; this.t += dt;
      const g = this.g, w = this.w, h = this.h, game = o.game, cam = o.camera, eye = { x: SF.wrap(-cam.position.x / SF.CELL), y: SF.wrap(cam.position.z / SF.CELL), z: cam.position.y / SF.CELL }, focal = h / 2 / Math.tan(cam.fov * Math.PI / 360);
      g.setTransform(this.d, 0, 0, this.d, 0, 0); g.clearRect(0, 0, w, h); g.globalAlpha = this.shown * (1 - (o.dark || 0)); if (g.globalAlpha < 0.02) return; g.lineCap = 'butt'; g.lineJoin = 'miter';
      const L = this.list, world = game.world; L.length = 0; this.boxes.length = 0; this.turn = (this.turn + 1) & 3; const say = [];
      const hides = (x, y, z) => { if (world.space) return false; const dx = SF.wrapDelta(x - eye.x), dy = SF.wrapDelta(y - eye.y); for (let i = 1; i < 10; i++) { const k = i / 10; if (Math.max(0, world.meshHeight(SF.wrap(eye.x + dx * k), SF.wrap(eye.y + dy * k))) / SF.STEPS_PER_CELL > eye.z + (z - eye.z) * k + 0.05) return true; } return false; };

      // ---- the ships
      let n = 0;
      for (const e of game.ships.items) {
        if (!e.alive || !e.sdb || e.isPlayer || (e.kind !== 'fighter' && e.kind !== 'big') || (e.shields != null && e.shields <= 0)) continue;
        const a = e.born ? 1 : clamp(o.alpha, 0, 1), x = (e.px >>> 0) / P24 + ((e.x - e.px) | 0) / P24 * a, y = (e.py >>> 0) / P24 + ((e.y - e.py) | 0) / P24 * a, z = e.pz / P24 + (e.z - e.pz) / P24 * a;
        const dist = Math.hypot(SF.wrapDelta(x - eye.x), SF.wrapDelta(y - eye.y), z - eye.z), big = isBig(e), R = big ? (e.rec && e.rec.clip ? e.rec.clip / P24 : 4.5) * 0.72 : 0.36; let m = this.mem.get(e); if (!m) this.mem.set(e, (m = { hid: false, a: 0, txt: 0, slot: 0 }));
        const front = this.at(o, x, y, z), q = { e, big, x: this.px, y: this.py, r: 0, dist, m, in: false, cx: this.cx, cy: this.cy, side: e.sdb.side === 1 ? FRIEND : ENEMY, z };
        if ((n++ & 3) === this.turn || m.t == null) { m.hid = dist < 200 && hides(x, y, z + (big ? 1 : 0)); m.t = 1; }
        if (front) { q.r = clamp(R / Math.max(0.3, this.depth) * focal, big ? 16 : 9, h * 0.42); q.in = q.x > 14 && q.x < w - 14 && q.y > 14 && q.y < h - 14; }
        q.want = (big ? clamp(1.25 - dist / 150, 0.4, 0.95) : clamp(1.12 - dist / SEE, 0.12, 0.9)) * (m.hid ? 0.4 : 1); L.push(q);
      }
      for (const [e] of this.mem) if (!e.alive) this.mem.delete(e);
      // what is looked at: nearest to the pointer or to the middle
      let seen = null, sd = 1e9; const ax = o.aim ? o.aim.x / this.u : w / 2, ay = o.aim ? o.aim.y / this.u : h / 2;
      for (const q of L) if (q.in && !q.m.hid) { const d = Math.max(0, Math.hypot(q.x - ax, q.y - ay) - q.r * 0.7) + q.dist * 0.25; if (d < (q.big ? 60 : 85) && d < sd) { sd = d; seen = q; } }
      if (o.follow) for (const q of L) if (q.e === o.follow && (!seen || q.in)) seen = q;
      this.looked = seen && seen.e;
      L.sort((p, q) => (q === seen) - (p === seen) || q.big - p.big || p.dist - q.dist);

      // ---- a line from the one looked at to the one it is after
      const after = seen && seen.e.sdb.mode === 0 && typeof seen.e.sdb.command === 'object' ? seen.e.sdb.command : null, goal = after && L.find((q) => q.e === after);
      if (goal && seen.in && goal.r) {
        const dx = goal.x - seen.x, dy = goal.y - seen.y, l = Math.hypot(dx, dy) || 1, a = seen.r + 4, b = l - goal.r - 4;
        if (b > a) { const X = (k) => seen.x + dx / l * k, Y = (k) => seen.y + dy / l * k, gr = g.createLinearGradient(X(a), Y(a), X(b), Y(b)); gr.addColorStop(0, 'rgba(' + tone(seen.side) + ',0.55)'); gr.addColorStop(1, 'rgba(' + tone(seen.side) + ',0.08)'); g.strokeStyle = gr; g.lineWidth = 1; g.setLineDash([2, 5]); g.beginPath(); g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); g.stroke(); g.setLineDash([]); }
      }
      // ---- brackets, then the texts in the order of their weight
      for (const q of L) {
        const m = q.m, look = q === seen; m.a += ((q.in ? (look ? Math.max(0.95, q.want) : q.want) : 0) - m.a) * ease(dt || 0.016, 0.16); if (!q.in || m.a < 0.03) continue;
        const r = q.r, rx = q.big ? r * 1.25 : r, ry = q.big ? r * 0.72 : r * clamp(1.25 - r / 90, 0.62, 1), c = Math.max(3.5, Math.min(q.big ? 22 : 9, rx * (q.big ? 0.2 : 0.42))); q.rx = rx; q.ry = ry;
        g.strokeStyle = 'rgba(0,0,0,' + (m.a * 0.28).toFixed(3) + ')'; g.lineWidth = (q.big || look ? 1.8 : 1.4) + 1.4; this.corners(q.x, q.y, rx, ry, c); g.stroke();
        g.strokeStyle = 'rgba(' + tone(q.side) + ',' + m.a.toFixed(3) + ')'; g.lineWidth = q.big || look ? 1.8 : 1.4; g.stroke();
        this.boxes.push([q.x - rx * 0.8, q.y - ry * 0.8, q.x + rx * 0.8, q.y + ry * 0.8, q]);
        if (look || q.big || q.dist < 34) say.push(q);
      }
      for (const q of say) if (q.e !== o.follow) this.label(q, q === seen, L, dt); this.told = o.follow && L.some((q) => q.e === o.follow) ? this.doing(o.follow, L) : '';
      this.ground(o, eye, focal, hides, dt); this.edge(L, seen, dt);
      if (o.dot) { g.fillStyle = 'rgba(235,245,255,0.55)'; g.fillRect(w / 2 - 1, h / 2 - 1, 2, 2); }
    }
    corners(x, y, rx, ry, c) { const g = this.g; g.beginPath(); for (const sx of [-1, 1]) for (const sy of [-1, 1]) { g.moveTo(x + sx * rx, y + sy * (ry - c)); g.lineTo(x + sx * rx, y + sy * ry); g.lineTo(x + sx * (rx - c), y + sy * ry); } }
    free(b, own) { if (b[0] < 6 || b[1] < 6 || b[2] > this.w - 6 || b[3] > this.h - 6) return false; for (const q of this.boxes) if (q[4] !== own && b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]) return false; return true; }
    text(s, x, y, col, a, align) { const g = this.g; g.textAlign = align || 'left'; g.shadowColor = 'rgba(2,6,14,' + Math.min(0.95, a * 1.1).toFixed(3) + ')'; g.shadowBlur = 4 * this.d; g.shadowOffsetY = this.d; g.fillStyle = 'rgba(' + col + ',' + a.toFixed(3) + ')'; g.fillText(s, x, y); g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetY = 0; }

    // name, distance, shields; for the ship that is looked at what it does. Under, over, right or left of the bracket, where nothing is yet
    label(q, look, L, dt) {
      const g = this.g, e = q.e, m = q.m, full = Math.max(1, e.perf.shields << 5), k = clamp(e.shields / full, 0, 1), name = SF.battleShipName(e), big = q.big, s1 = look || big ? 12 : 10.5, rows = [];
      g.font = '600 ' + s1 + 'px ' + FONT; const dist = q.dist.toFixed(0), head = (look ? (q.side === FRIEND ? 'FRIENDLY ' : 'ENEMY ') : '') + name; let w = g.measureText(head).width; const w1 = w; w += 8 + g.measureText(dist).width;
      g.font = '10.5px ' + FONT;
      if (look) { rows.push('SHIELDS ' + Math.round(k * 100) + ' %'); const d = this.doing(e, L); if (d) rows.push(d); for (const r of rows) w = Math.max(w, g.measureText(r).width); }
      const H = s1 + 7 + rows.length * 13, X = q.x, Y = q.y, spots = [[X - w / 2, Y + q.ry + 6], [X - w / 2, Y - q.ry - H - 5], [X + q.rx + 8, Y - H / 2], [X - q.rx - 8 - w, Y - H / 2]]; let at = null;
      for (let i = 0; i < 4 && !at; i++) { const j = i ? (m.slot + i) & 3 : m.slot, p = spots[j], b = [p[0] - 3, p[1] - 2, p[0] + w + 3, p[1] + H, q]; if (this.free(b, q)) { at = p; if (m.slot !== j) { m.slot = j; m.txt = 0; } this.boxes.push(b); } }
      m.txt += ((at && !m.hid ? 1 : 0) - m.txt) * ease(dt || 0.016, 0.18); if (!at || m.txt < 0.04) return;
      const a = Math.pow(m.a, 0.6) * m.txt * (look ? 1 : clamp(1.4 - q.dist / 40, big ? 0.85 : 0.4, 1)), x = at[0], y = at[1] + s1; g.textBaseline = 'alphabetic';
      g.font = '600 ' + s1 + 'px ' + FONT; this.text(head, x, y - 1, PALE[q.side], a); this.text(dist, x + w1 + 8, y - 1, '232,242,252', a * 0.85);
      g.fillStyle = 'rgba(255,255,255,' + (a * 0.16).toFixed(3) + ')'; g.fillRect(x, y + 3, w, 2); g.fillStyle = 'rgba(' + (k < 0.3 ? '255,206,96' : tone(q.side)) + ',' + (a * 0.95).toFixed(3) + ')'; g.fillRect(x, y + 3, w * k, 2);
      g.font = '10.5px ' + FONT; rows.forEach((r, i) => this.text(r, x, y + 16 + i * 13, '226,238,250', a * (i ? 0.72 : 0.9)));
    }
    doing(e, L) {
      const S = SF.SDB, c = e.sdb.command; let n = 0; for (const q of L) if (q.e !== e && q.e.sdb.mode === S.MODE_ATTACK && q.e.sdb.command === e) n++;
      const what = e.sdb.mode === S.MODE_ATTACK && c && typeof c === 'object' && c.alive && c.sdb ? 'AFTER ' + (isBig(c) ? 'THE ' : 'A ') + SF.battleShipName(c) : e.sdb.mode === S.MODE_FORMATION ? 'IN FORMATION' : isBig(e) ? 'ON ITS WAY' : '';
      return what + (n ? (what ? '  ·  ' : '') + n + ' AFTER IT' : '');
    }

    // ---- on the ground: a small sign with a name; the guns of a base only from near, there they would be a heap
    ground(o, eye, focal, hides, dt) {
      const g = this.g; if (this.siteKey !== o.objects || this.t - this.siteAt > 2) { this.siteKey = o.objects; this.siteAt = this.t; const old = new Map(this.sites.map((s) => [s.kind + s.x + ',' + s.y, s])); this.sites = SF.battleSites(o.objects); for (const s of this.sites) { const p = old.get(s.kind + s.x + ',' + s.y); s.a = p ? p.a : 0; s.hid = p ? p.hid : false; } }
      const see = []; let i = 0;
      for (const s of this.sites) {
        const d = Math.hypot(SF.wrapDelta(s.x - eye.x), SF.wrapDelta(s.y - eye.y), s.z - eye.z), far = s.kind === 'base' ? 105 : s.kind === 'hangar' ? SITE : 44; if ((i++ & 3) === this.turn && d < far) s.hid = hides(s.x, s.y, s.z + 0.4);
        const on = d < far && this.at(o, s.x, s.y, s.z + (s.kind === 'base' ? 1.2 : 0.4)) && this.px > 20 && this.px < this.w - 20 && this.py > 20 && this.py < this.h - 20 && !s.hid;
        s.a += ((on ? clamp(1.3 - d / far, 0, 1) * 0.85 : 0) - s.a) * ease(dt || 0.016, 0.25); if (on && s.a > 0.03) see.push({ s, x: this.px, y: this.py, d });
      }
      see.sort((p, q) => (q.s.kind === 'base') - (p.s.kind === 'base') || p.d - q.d); g.textBaseline = 'alphabetic'; let named = 0;
      for (const q of see) {
        const s = q.s, a = s.a, x = q.x, y = q.y, base = s.kind === 'base', col = 'rgba(' + GROUND + ',' + a.toFixed(3) + ')'; g.strokeStyle = g.fillStyle = col; g.lineWidth = 1.2; g.beginPath();
        if (base) { g.moveTo(x, y + 2); g.lineTo(x, y + 12); g.stroke(); } else if (s.kind === 'hangar') { g.moveTo(x - 5, y + 4); g.lineTo(x - 5, y - 1); g.lineTo(x, y - 5); g.lineTo(x + 5, y - 1); g.lineTo(x + 5, y + 4); g.stroke(); } else if (s.kind === 'sam') { g.moveTo(x, y - 5); g.lineTo(x + 4, y + 3); g.lineTo(x - 4, y + 3); g.closePath(); g.stroke(); } else { g.moveTo(x - 4, y); g.lineTo(x + 4, y); g.moveTo(x, y - 4); g.lineTo(x, y + 4); g.stroke(); }
        g.font = (base ? '600 11.5px ' : '10px ') + FONT; const t = base ? s.name : s.name, sub = base ? (s.guns ? s.guns + ' GUN' + (s.guns > 1 ? 'S' : '') : s.n + ' BUILDINGS') : '', w = g.measureText(t).width, W = w + (sub ? 8 + g.measureText(sub).width : 0) + 8 + 18, b = base ? [x - W / 2, y - 14, x + W / 2, y + 2] : [x - w / 2 - 2, y - 20, x + w / 2 + 2, y - 7];
        if (named > 9 || !this.free(b, q)) continue; named++; this.boxes.push([b[0], b[1], b[2], b[3], q]);
        if (base) { const x0 = x - W / 2 + 4; this.text(s.name, x0, y - 2, GROUND, a); g.font = '10px ' + FONT; this.text(sub, x0 + w + 8, y - 2, '232,238,246', a * 0.75); this.text(q.d.toFixed(0), x0 + W - 8, y - 2, '232,238,246', a * 0.5, 'right'); } else this.text(t, x, y - 9, GROUND, a * 0.9, 'center');
      }
    }

    // ---- outside: an arrow at the edge. Every cruiser with its distance, of the fighters the nearest few; never two on one spot
    edge(L, seen, dt) {
      const g = this.g, w = this.w, h = this.h, put = [], X = w / 2 - 34, Y = h / 2 - 34; let small = 0;
      for (const q of L) {
        if (q.in || (!q.big && (q.dist > 60 || ++small > 7))) continue;
        const l = Math.hypot(q.cx, q.cy) || 1, ux = q.cx / l, uy = -q.cy / l, k = Math.min(X / Math.max(1e-4, Math.abs(ux)), Y / Math.max(1e-4, Math.abs(uy))), x = w / 2 + ux * k, y = h / 2 + uy * k; if (put.some((p) => Math.hypot(p[0] - x, p[1] - y) < (q.big ? 20 : 26))) continue; put.push([x, y]);
        const a = q.big ? clamp(1.1 - q.dist / 200, 0.45, 0.9) : clamp(0.85 - q.dist / 75, 0.12, 0.7), s = q.big ? 9 : 5.5, an = Math.atan2(uy, ux);
        g.save(); g.translate(x, y); g.rotate(an); g.fillStyle = g.strokeStyle = 'rgba(' + tone(q.side) + ',' + a.toFixed(3) + ')'; g.lineWidth = q.big ? 2 : 1.4; g.beginPath(); g.moveTo(-s * 0.5, -s); g.lineTo(s * 0.6, 0); g.lineTo(-s * 0.5, s); if (q.big) { g.lineTo(-s * 0.05, 0); g.closePath(); g.fill(); } else g.stroke(); g.restore();
        if (q.big || q === seen) { g.font = '600 10.5px ' + FONT; g.textBaseline = 'middle'; const t = (q === seen ? SF.battleShipName(q.e) + ' ' : '') + q.dist.toFixed(0), tw = g.measureText(t).width, tx = x - ux * 17 + (ux > 0.35 ? -tw : ux < -0.35 ? 0 : -tw / 2), ty = y - uy * 17, b = [tx - 2, ty - 7, tx + tw + 2, ty + 7, q]; if (this.free(b, q)) { this.boxes.push(b); this.text(t, tx, ty, PALE[q.side], a); } }
      }
    }
  }
  SF.BattleMarks = BattleMarks;
})(window);
