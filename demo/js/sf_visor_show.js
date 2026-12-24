// sf_visor_show.js — the looks of the cockpit as live pictures, for the page COCKPIT (sf_menu_options.js). invented; looks only.
// Behind them lies the game's own picture: while somebody looks at the page the display copies it as soon as it is drawn (Visor.take, called in sf_visor.js
// frame), with the camera it was drawn with, so horizon, ladder and compass fit. On it the same strokes with the same glow as in flight, with
// made-up values, so LINES IN THE MIDDLE and FRIEND AND ENEMY show at once. No picture yet: a painted landscape. No WebGL 2: the strokes of the 2D canvas.
//
//   SF.Visor.preview(canvas, look, t)      t: seconds; any size of 16:9. A small one leaves out the words
//   SF.Visor.take(app)                     after the game's picture was drawn
(function (root) {
  'use strict';
  const SF = root.SF, V = SF.Visor, D = SF.VisorDraw; if (!V || !D) return;
  const TAU = Math.PI * 2, C = D.C, { clamp } = D, W = 1280, H = 720, REST = [0, 0], opt = (n, or) => (SF.uiOptions && SF.uiOptions[n] !== undefined ? SF.uiOptions[n] : or), clock = () => (root.performance ? root.performance.now() : 0);
  const three = (h) => ('00' + Math.round((h * 180 / Math.PI % 360 + 360) % 360) % 360).slice(-3);
  // want: somebody looks until then · e, w: the camera of the picture and its inverse · p0, p5: its opening · pens: one for the large picture, one for the cards
  const S = { want: -1, fresh: false, have: false, cv: null, x: null, e: new Float32Array(16), w: new Float32Array(16), p0: 1, p5: 1, pens: {}, ink: null, m: null, lum: null, look: null, born: 0 };

  V.take = function (app) {
    if (S.want < 0 || clock() > S.want) return; const r = app && app.renderer, c = r && r.domElement, cam = app && app.persp; if (!c || !c.width || !cam || app.top) return;
    const copy = () => {
      const s = Math.min(c.width / 16, c.height / 9), sw = 16 * s, sh = 9 * s, P = cam.projectionMatrix.elements; if (!S.cv) { S.cv = root.document.createElement('canvas'); S.cv.width = W; S.cv.height = H; S.x = S.cv.getContext('2d'); }
      try { S.x.drawImage(c, (c.width - sw) / 2, (c.height - sh) / 2, sw, sh, 0, 0, W, H); } catch (e) { return; } S.e.set(cam.matrixWorldInverse.elements); S.w.set(cam.matrixWorld.elements); S.p0 = P[0] * c.width / sw; S.p5 = P[5] * c.height / sh; S.have = true;
    };
    if (app.attract) { copy(); return; }
    // a flight that stands still behind the page: one picture without the ship itself will do
    if (!S.fresh) return; S.fresh = false; const hide = [app.shipMesh, app.cockpit && app.cockpit.group].filter((o) => o && o.visible), draw = () => SF.gfx.render(r, app.scene, cam); for (const o of hide) o.visible = false; if (hide.length) draw(); copy(); for (const o of hide) o.visible = true; if (hide.length) draw();
  };
  const pen = (big) => { const n = big ? 'big' : 'card'; if (S.pens[n] === undefined) { let p = null; try { p = new SF.Pen(root.document.createElement('canvas')); if (p.gl) { const g = V.gemRow(); if (g) p.setGems(g); } else p = null; } catch (e) { p = null; } S.pens[n] = p; } return S.pens[n]; };
  const bright = () => { const G = SF.gfx && SF.gfx.lum; if (!G || !S.have || !G.length) return null; const q = S.lum || (S.lum = { v: new Uint8Array(G.length), w: 16, h: 9 }); for (let j = 0; j < G.length; j++) q.v[j] = clamp(G[j], 0, 1) * 255; return q; };

  V.preview = function (canvas, look, t) {
    const now = clock(); if (now > S.want) S.fresh = true; S.want = now + 500; const w = canvas.width, h = canvas.height, x = canvas.getContext('2d'), big = w >= 560, real = S.have;
    let lean = 0.21 * Math.sin(t * 0.55), pitch = 0.05 + 0.10 * Math.sin(t * 0.4 + 1), hdg = 0.5 + 0.9 * Math.sin(t * 0.21); if (real) { const q = S.w; lean = Math.atan2(q[1], q[5]); pitch = Math.asin(clamp(-q[9], -1, 1)); hdg = Math.atan2(q[8], -q[10]); }
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; if (real) x.drawImage(S.cv, 0, 0, w, h); else backdrop(x, w, h, lean, pitch, hdg); if (!V.prototype.has(look) && look !== 'behind') { cabin(x, w, h, t); return; }
    const L = V.layout(look, w, h), k = L.k, m = S.m || (S.m = V.newModel()), f = 0.68 * L.H, u = t % 7, fire = u > 4.4, st = fire ? (u - 4.4) / 2.6 : 0; m.t = t; D.sides(opt('sides', false));
    Object.assign(m, { spd: 7.4 + 2 * Math.sin(t * 0.5), hgt: 4.6 + 2.4 * Math.sin(t * 0.37), hdg, deg: three(hdg), sector: '7C', sh: 142, shMax: 192, shF: 0.74, shLag: 0.74, shLv: 6, thr: 0.62 + 0.3 * Math.sin(t * 0.5), eng: 4, ctl: 3, weapon: t % 14 > 7 ? 2 : 0, sel: 2 * clamp(t % 14 > 7 ? (t % 14 - 7) / 0.12 : 1 - t % 14 / 0.12, 0, 1), W: [3, 12, 8, 1, 0, 2, 0, 3], rack: [1, 3, 2, 7], pop: 1, lives: 3, god: false, score: 12450, title: 'Rookies', place: 'ACADEMY 1', goal: 'DESTROY THE TARGETS', sub: '3 LEFT', left: '3 LEFT', more: '', timer: 0, roll: lean, pitch, x: 100, y: 100, z: 5, foes: 3, friends: 2, attackers: 1, incoming: 0, warn: [], award: '', jam: false, dock: null, space: false, docked: false, dead: false, order: null, up: null });
    m.spdT = Math.round(m.spd * 10) / 10; m.hgtT = Math.round(m.hgt * 10) / 10; m.lean = clamp((Math.abs(lean) - 0.11) / 0.25, 0, 1); m.need = fire ? 0.8 : 0.15 + 0.4 * m.lean; m.moves = 0.4; m.climbs = 0.3; m.f.weapon = clamp(1 - u / 0.45, 0, 1); m.f.arms = clamp(1 - u / 2.4, 0, 1); m.f.goal = 0;
    m.xp = [['laser', 1, 3, 3, 4], ['shields', 3, 6, 2, 7], ['engine', 2, 4, 4, 5], ['control', 7, 3, 1, 4]].map((q) => ({ id: q[0], name: q[0], crystal: q[1], level: q[2], have: q[3], need: q[4] })); m.wing = [{ name: 'REYES', doing: 'attack', hp: 0.8 }, { name: 'HARPER', doing: 'formation', hp: 0.45 }];
    m.contacts = [[12, 26, 0], [-20, 14, 0], [30, -8, 0], [-9, -12, 1], [7, -14, 1]].map((q, j) => ({ kind: 'fighter', x: 100 + q[0] * Math.cos(t * 0.13 + j) - q[1] * Math.sin(t * 0.1), y: 100 + q[1], z: 5 + 6 * Math.sin(j * 2 + t * 0.2), h: (t * 30000 * (j + 1)) & 1048575, friend: !!q[2], dist: 20, onMe: j === 0 })); const tg = { kind: 'target', x: 114, y: 122, z: 1, dist: 26 }; m.marks = [tg]; m.nav = { q: tg, name: 'TARGET', dist: 26, sector: '4D', brg: 0.57, deg: '033' }; m.lock = m.aim = null; m.aimAt = null; m.good = false; m.threats = null; m.gain = null;
    // directions of the world on the picture: through the camera of the game's picture, or level and leaning as the painted one
    const cl = Math.cos(lean), sl = Math.sin(lean), cp = Math.cos(pitch), sp = Math.sin(pitch), e = S.e, P = { nx: L.cx, ny: L.cy, hx: real ? -S.w[8] : 0, hz: real ? -S.w[10] : -1, lean, proj: (X, Y, Z, o) => { let vx, vy, vz; if (real) { vx = (e[0] * X + e[4] * Y + e[8] * Z) * S.p0 * L.W / 2; vy = (e[1] * X + e[5] * Y + e[9] * Z) * S.p5 * L.H / 2; vz = e[2] * X + e[6] * Y + e[10] * Z; } else { const y1 = Y * cp + Z * sp; vz = Z * cp - Y * sp; vx = (X * cl + y1 * sl) * f; vy = (-X * sl + y1 * cl) * f; } if (vz > -0.05) return null; o.x = L.cx + vx / -vz; o.y = L.cy - vy / -vz; return o; } };
    const i = S.ink || (S.ink = new SF.Ink(4000)), lines = clamp(+opt('lines', 0.5) || 0.5, 0.2, 1), str = Math.min(1, lines * (0.62 + 0.58 * m.need)); i.fat = clamp(0.62 / k, 1, 2); i.start(k); D.still[L.look](i, L, m); D.compassLine(i, L); D.panel[L.look](i, L, m); D.compass(i, L, m); D.radar(i, L, m); if (L.look !== 'behind') { D.ladder(i, L, m, P, str); D.ring(i, L, m, P, str); } D.course(i, L, m, P, str); D.nose(i, L, m, P, str);
    // who is about: one of them, one of ours, home
    const at = (form, col, X, Y, name, dist, z) => { V.prototype.sign.call({ m }, i, { x: X, y: Y, z: z || 7, a: 1, col, form, up: 0 }); if (!big) return; i.pen(col, 1, D.WTEXT).text(name, X, Y - 17, 12, D.midO[1]); i.pen(C.ink, 0.95, D.WTEXT).text(String(Math.round(dist)), X, Y + 18, 12, D.midO[1]); };
    const wide = L.ring ? L.ring + 92 : 240; at('hunter', C.red, L.cx + wide + 26 * Math.sin(t * 0.43), L.cy - 44 + 22 * Math.sin(t * 0.61), 'FIGHTER', 21 + 5 * Math.sin(t * 0.3)); at('friend', C.green, L.cx - wide - 20 * Math.sin(t * 0.37), L.cy + 50 + 16 * Math.sin(t * 0.52), 'REYES', 12 + 2 * Math.sin(t * 0.4), 9); at('mother', C.cyan, L.cx - wide * 0.62 + 6 * Math.sin(t * 0.2), L.cy - 118, 'MOTHERSHIP', 64);
    if (fire) { const bx = L.cx + 112 - 60 * st, by = L.cy - 52 + 28 * st, z = 22 + 8 * st, b = { x0: bx - z, y0: by - z, x1: bx + z, y1: by + z }, o = { name: 'CRUISER', dist: 24 - 8 * st, hp: st > 0.55 ? 0.4 : 0.8, hits: st > 0.55 ? 2 : 4, locked: true, fresh: Math.max(0, 1 - st * 5), enemy: true }, q = D.words(i, L, o); D.lock(i, L, m, b, o, q, D.spots(L, b, q)[0], 0, 1); }
    glass(x, L, k, w, h, real && big); if (big && S.look !== look) { S.look = look; S.born = t; } const g = pen(big), on = big ? clamp((t - S.born) / 0.55, 0, 1) : 1;
    if (g) { g.size(w, h); g.draw([i], { on: 1 - Math.pow(1 - on, 1.7), move: REST, bend: 0, hit: 0, seed: 0, soft: [Math.max(1.2, 4.6 * k), Math.max(1.4, 5.5 * k)], time: t, lum: bright(), map: null, dt: 0.05 }); x.drawImage(g.cv, 0, 0, w, h); } else SF.Pen.paint2d(x, [i], { gems: V.gemRow() }); i.fat = 1; x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1;
  };
  // the panes: what lies behind them seen through frosted glass (the large picture), and the dark of the glass
  function glass(x, L, k, w, h, frost) {
    for (const p of D.panes(L)) { let y0 = 1e9, y1 = -1e9; x.save(); x.beginPath(); for (let j = 0; j < p.length; j += 2) { if (j) x.lineTo(p[j] * k, p[j + 1] * k); else x.moveTo(p[j] * k, p[j + 1] * k); y0 = Math.min(y0, p[j + 1] * k); y1 = Math.max(y1, p[j + 1] * k); } x.closePath(); x.clip(); if (frost && x.filter !== undefined) { x.filter = 'blur(' + (8 * k).toFixed(1) + 'px)'; x.drawImage(S.cv, 0, 0, w, h); x.filter = 'none'; }
      const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, 'rgba(60, 96, 134, 0.42)'); g.addColorStop(0.3, 'rgba(14, 34, 62, 0.56)'); g.addColorStop(1, 'rgba(6, 18, 38, 0.72)'); x.fillStyle = g; x.fillRect(0, y0, w, y1 - y0); x.restore(); }
  }
  function backdrop(x, w, h, lean, pitch, hdg) {
    x.save(); let g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2a2c78'); g.addColorStop(0.55, '#a05ab8'); g.addColorStop(1, '#e79ab0'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.translate(w / 2, h / 2); x.rotate(lean); const y = pitch * h * 0.68, hill = (base, amp, fr, sp, col) => { x.fillStyle = col; x.beginPath(); x.moveTo(-w, h * 1.5); for (let i = -20; i <= 20; i++) { const u = i / 20 * w, a = u / w * fr + hdg * sp; x.lineTo(u, y + base * h - amp * h * (0.5 + 0.5 * Math.sin(a * 2.1) * Math.cos(a * 0.9 + 1.3))); } x.lineTo(w, h * 1.5); x.closePath(); x.fill(); };
    hill(0.01, 0.10, 5, 2.4, '#7d5a9a'); x.fillStyle = '#1f5a86'; x.fillRect(-w, y, 2 * w, h * 1.5); hill(0.06, 0.13, 7, 3.4, '#5f7a3e'); hill(0.16, 0.12, 9, 4.8, '#3f6a30'); hill(0.36, 0.10, 6, 6.5, '#234a26'); x.restore();
  }
  // OLD CABIN in the same row: its frame and three screens, painted
  function cabin(x, w, h, t) {
    const k = h / 720; x.save(); x.translate(w / 2, 0); x.scale(k, k); const X = w / k / 2;
    x.fillStyle = '#3d464c'; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(s * X, 620); x.lineTo(s * (X - 170), 0); x.lineTo(s * (X - 215), 0); x.lineTo(s * (X - 60), 560); x.lineTo(s * X, 700); x.closePath(); x.fill(); } x.fillStyle = '#22272c'; x.beginPath(); x.moveTo(-X, 720); x.lineTo(-X, 540); x.quadraticCurveTo(0, 450, X, 540); x.lineTo(X, 720); x.closePath(); x.fill();
    for (const [i, c] of [[-1, '#12343a'], [0, '#16325c'], [1, '#101e30']]) { x.fillStyle = '#0a0d10'; x.fillRect(i * 250 - 112, 530, 224, 170); x.fillStyle = c; x.fillRect(i * 250 - 102, 540, 204, 150); } x.strokeStyle = '#7fe9ff'; x.lineWidth = 3; x.beginPath(); x.arc(-250, 615, 58, 0, TAU); x.moveTo(-250, 615); x.lineTo(-250 + 58 * Math.cos(t * 1.6), 615 + 58 * Math.sin(t * 1.6)); x.stroke(); x.fillStyle = '#4a2c14'; x.fillRect(-102, 618 + 12 * Math.sin(t * 0.4), 204, 72 - 12 * Math.sin(t * 0.4)); x.strokeStyle = '#ffbe70'; x.beginPath(); x.moveTo(-40, 615); x.lineTo(40, 615); x.stroke();
    for (let i = 0; i < 4; i++) { x.fillStyle = i & 1 ? '#ff9a3c' : '#4ad8ff'; x.fillRect(158, 556 + i * 32, 90 + 60 * Math.abs(Math.sin(t * 0.3 + i)), 14); } x.restore();
  }
})(typeof window !== 'undefined' ? window : globalThis);
