// sf_visor_draw.js — the instruments of the display (sf_visor.js), drawn with the pen (sf_pen.js): one family of forms for the four looks from
// inside and the display from behind. invented. Drawing only: everything it shows comes from the model `m` (Visor.feed) and the layout `L`.
//
// The family: thin lines of light with square ends; four sizes of letters (S M L X below); white = what is, cyan = ours and what can be done, amber =
// what we point at, red = against us. Colour never says anything alone: friends are round, enemies have corners, what the mission wants has a
// full heart, the mothership is a circle with a bar, the locked target stands in four corners.
//
//   SF.VisorDraw.still[look](ink, L)          once per window size: frames and labels
//   SF.VisorDraw.panel[look](ink, L, m)       when a shown value changed: numbers, bars, crystals, weapons
//   .compass .radar .ladder .ring .course .nose .gates .lock .pullUp .threats .hurt ...   every picture
//   .panes(L)                                 the panes of glass of a look as closed lines, for sf_glass.js and the menu's pictures
(function (root) {
  'use strict';
  const SF = root.SF, T = SF.letters, TAU = Math.PI * 2, Q = Math.PI / 2, DEG = Math.PI / 180;
  const C = { ink: '#e4f5ff', soft: '#b7d6e8', cyan: '#7fe9ff', amber: '#ffc46b', red: '#ff6b58', green: '#8affb8', violet: '#c9a2ff', dark: '#04101f' };
  // friend and enemy for eyes that mix up green and red (option FRIEND AND ENEMY): blue and orange, and what we point at is a clear yellow. The forms say it too, in both
  const PLAIN = { red: C.red, green: C.green, amber: C.amber, foe: '#ffc2b8', friend: '#c8ffdd' }, SAFE = { red: '#ff8c2e', green: '#6db2ff', amber: '#ffe45a', foe: '#ffd2a8', friend: '#cfe3ff' }; let safe = false; Object.assign(C, PLAIN);      // foe, friend: the same colours for their names
  const sides = (on) => { if (safe === !!on) return false; safe = !!on; Object.assign(C, safe ? SAFE : PLAIN); return true; };
  const S = 10.5, M = 13, L_ = 19, X_ = 29, G_ = 16, goalO = { a: 1, weight: 560, track: 0.9 }, goalL = { a: 0, weight: 560, track: 0.9 }, goalR = { a: 1, weight: 620, track: 0.9 }, goalB = { a: 0, weight: 620, track: 0.9 }, BIG = 1.4;      // the four sizes of letters, and the goal's own
  // how something is drawn: over the open picture, on a pane of glass, in the world
  const LINE = { glow: 0.20 }, TEXT = { glow: 0.12, veil: 0.50 }, GLINE = { glow: 0.18, glass: true }, GTEXT = { glow: 0.10, glass: true }, WLINE = { glow: 0.24, fix: true }, WTEXT = { glow: 0.12, veil: 0.55, fix: true }, PAINT = { paint: true };
  // instruments have their own dark field (breath) and are always light; signs of things in the world: a colour that means something, therefore a little dark round it. The upper edge (compass, goal) has its own dark band behind it (shade below) and stays light over everything
  const SLINE = { glow: 0.22, veil: 0.42, fix: true }, ULINE = { glow: 0.20, glass: true }, UTEXT = { glow: 0.12, veil: 0.50, glass: true }, lineOf = (on) => (on === GTEXT ? GLINE : on === UTEXT ? ULINE : LINE);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, wrapD = (d) => d - 256 * Math.floor((d + 128) / 256), pct = (f) => Math.round(clamp(f, 0, 1) * 100) + '%';
  const WEAPONS = ['LASER', 'ATG', 'ATA', 'BOMB', 'BEAM', 'MULTI', 'MINE', 'ECM'], ICON = '\ue000\ue001\ue002\ue003\ue004\ue005\ue006\ue007', SHIP = '\ue008', POD = '\ue009', CRUISER = '\ue00b', RADIO = '\ue00c', RANGE = 48;      // RANGE: cells from the middle of the radar to its rim
  const smallO = [0, 0.5, 1].map((a) => ({ a, weight: 620, track: 1.1 })), midO = [0, 0.5, 1].map((a) => ({ a, weight: 560, track: 0.6 })), bigO = [0, 0.5, 1].map((a) => ({ a, weight: 480 })), at = (a) => a * 2;
  const fits = (i, s, size, w, o) => { let z = size; for (let n = 0; n < 5; n++) { const a = wide(i, s, z, o); if (a <= w || z < 7) break; z *= Math.min(0.97, w / a); } return z; };      // the size at which a text is not wider than w (letters stand on whole pixels: their width does not shrink in step)
  const wide = (i, s, size, o) => T.width(s, size * i.k, ((o && o.track) || 0) * i.k, o && o.weight) / i.k;
  // the three voices: a label, a value, a number. on: TEXT over the picture, GTEXT on glass
  const label = (i, s, x, y, a, on, col, st) => i.pen(col || C.soft, st == null ? 0.82 : st, on).text(s, x, y, S, smallO[at(a)]);
  const value = (i, s, x, y, a, on, col, st) => i.pen(col || C.ink, st == null ? 1 : st, on).text(s, x, y, M, midO[at(a)]);
  const large = (i, s, x, y, a, on, col, st) => i.pen(col || C.ink, st == null ? 1 : st, on).text(s, x, y, L_, bigO[at(a)]);
  const icon = (i, ch, x, y, size, on, col, st) => i.pen(col || C.ink, st == null ? 1 : st, on).text(ch, x, y, size, { a: 0.5, weight: 520 });
  // the parts of one instrument turn light or dark together (sf_pen.js group)
  const unit = (i, b) => i.group(b[0] + b[2] / 2, b[1] + b[3] / 2);
  // where there is no glass: a soft field behind an instrument, so that it reads over a town as well as over the sky
  const BREATH = { breath: true }, FIELD = { field: true }, breath = (i, b, a, ex, ey) => { ex = ex == null ? 20 : ex; ey = ey == null ? 14 : ey; unit(i, b); i.pen(C.dark, a == null ? 0.40 : a, FIELD).box(b[0] - ex, b[1] - ey, b[2] + 2 * ex, b[3] + 2 * ey, 0, Math.min(ex, ey) + 8, Math.min(ex + 6, b[3] / 2 + ey - 1)); i.group(); };
  const shieldCol = (m) => (m.low ? C.red : m.sh < m.shMax * 0.5 ? C.amber : C.cyan);

  // ---- panes of glass -----------------------------------------------------------------------------------------------------------------
  const bump = (d, flat, sh) => { d = Math.abs(d) - flat; return d <= 0 ? 1 : d >= sh ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d / sh); };
  // GLASS: one bent piece of glass along the lower edge, low in the middle, higher where the radar and the ship's state stand
  const rim = (L, x) => { const u = (x - L.cx) / (L.r - L.cx), y = 57 + 9 * u * u + 74 * Math.max(bump(x - L.l - 92, 30, 86), bump(x - L.r + 112, 80, 72)); return L.H - (L.l > 0 ? y * Math.sqrt(clamp(Math.min(x - L.l, L.r - x) / 90, 0, 1)) : y); };
  function rimLine(L, off, from, to) { const P = []; const a = from == null ? L.l : from, b = to == null ? L.r : to, n = Math.ceil((b - a) / 9); for (let j = 0; j <= n; j++) { const x = a + (b - a) * j / n; P.push(x, rim(L, x) + (off || 0)); } return P; }
  const cham = (b, c, d) => { const [x, y, w, h] = b, e = d == null ? c : d; return [x + c, y, x + w - e, y, x + w, y + e, x + w, y + h - c, x + w - c, y + h, x + e, y + h, x, y + h - e, x, y + c]; };
  const panes = (L) => (L.look === 'glass' ? [rimLine(L).concat([L.r, L.H + 4, L.l, L.H + 4])] : L.look === 'tactical' ? [cham(L.B.mission, 12, 5), cham(L.B.tactic, 5, 12), cham(L.rail, 12, 5)] : []);

  // ---- parts of the panels ------------------------------------------------------------------------------------------------------------
  // slanted cells; what was just lost stays red for a moment
  function cells(i, x, y, w, h, n, f, col, lag, on) {
    const c = w / n, sk = h * 0.42, g = on === GTEXT; f = clamp(f, 0, 1); lag = clamp(lag || 0, 0, 1); y -= h / 2;
    for (let j = 0; j < n; j++) { const a = clamp(f * n - j, 0, 1), b = clamp(lag * n - j, 0, 1), X = x + j * c, W = c - 1.8; i.pen(g ? C.soft : C.dark, g ? 0.17 : 0.34, PAINT).box(X, y, W, h, sk); if (b > a) i.pen(C.red, 0.85, PAINT).box(X, y, W * b, h, sk); if (a > 0) i.pen(col, 0.95, PAINT).box(X, y, W * a, h, sk); }
  }
  function solid(i, x, y, w, h, f, col, lag, on) { const sk = h * 0.42, g = on === GTEXT; y -= h / 2; i.pen(g ? C.soft : C.dark, g ? 0.17 : 0.36, PAINT).box(x, y, w, h, sk); if (lag > f + 0.004) i.pen(C.red, 0.85, PAINT).box(x, y, w * clamp(lag, 0, 1), h, sk); if (f > 0.004) i.pen(col, 0.95, PAINT).box(x, y, w * clamp(f, 0, 1), h, sk); }
  // a number with its unit; the decimal point stands at x
  function figure(i, v, x, y, unit, on, size, low) { const z = size || X_; i.pen(low ? C.amber : C.ink, 1, on); const w = i.number(v, x, y, z, { weight: 430 }); if (unit) label(i, unit, x + z * 0.16 + Math.max(w, z * 0.36) + 5, y + z * 0.19, 0, on, null, 0.6); }
  // the weapon in the hand: its sign, its name, what is left of it
  function weapon(i, m, x, y, w, on, brief) {
    const n = m.weapon, c = m.W[n], f = m.f.weapon, out = n && !c; icon(i, ICON[n], x + 8, y, 17, on, out ? C.red : C.amber); i.pen(out ? C.red : C.amber, 1, on).text(WEAPONS[n], x + 23, y, 15, { weight: 560, track: 0.9 });
    if (n) { large(i, String(c), x + w, y - 0.5, 1, on, out ? C.red : C.ink); if (out && !brief) label(i, 'EMPTY', x + w - 18, y + 0.5, 1, on, C.red); } else { large(i, String(m.W[0]), x + w, y - 0.5, 1, on); label(i, 'LV', x + w - 17, y + 1.5, 1, on, null, 0.65); }
    i.pen(C.amber, 0.45 + 0.55 * f, lineOf(on)).line(x, y + 12, x + w * mix(1, f, f > 0 ? 0.5 : 0), y + 12, 1 + f); if (f > 0) i.pen(C.amber, f, lineOf(on)).line(x + w * (1 - f), y + 12, x + w * (1 - f) + 26, y + 12, 2.4);
  }
  // all eight in a row: what there is stands bright with its number, what is empty is only a shadow, and the one in the hand has a frame
  const SMALL = { a: 0.5, weight: 620 };
  function arms(i, m, x, y, step, on, a) {
    a = a == null ? 1 : a; const LN = lineOf(on), w = step / 2 - 1; { const X = x + (m.sel + 0.5) * step; i.pen(C.amber, 0.20 * a, PAINT).box(X - w, y - 17, 2 * w, 34, 5); i.pen(C.amber, a, LN).poly([X - w + 2.5, y - 17, X + w + 2.5, y - 17, X + w - 2.5, y + 17, X - w - 2.5, y + 17], 1.3 + m.f.weapon, true); }      // (the frame glides to the new one)
    for (let j = 0; j < 8; j++) { const X = x + (j + 0.5) * step, c = m.W[j], h = m.weapon === j;
      icon(i, ICON[j], X, y - (j ? 6.5 : 0), j ? 14.5 : 16, on, h ? (j && !c ? C.red : C.amber) : C.ink, (h || !j || c ? 1 : 0.22) * a); if (j && (c || h)) i.pen(h ? (c ? C.amber : C.red) : C.ink, a, on).text(c > 99 ? '99+' : String(c), X, y + 9.5, c > 99 ? 9 : 11, SMALL); }
  }
  // the four crystals; under each how far its colour is on the way to the next level, and the level it has
  function rack(i, L, m, on) {
    const R = L.rack, z = R.size, hot = m.award ? 1 : 0; for (let j = 0; j < 4; j++) {
      const x = R.x + (j - 1.5) * R.gap, id = m.rack[j], a = z * 0.60; if (hot) i.pen(C.amber, 0.9, lineOf(on)).poly([x - a, R.y - a * 0.55, x - a, R.y - a, x - a * 0.55, R.y - a], 1.6).poly([x + a, R.y + a * 0.55, x + a, R.y + a, x + a * 0.55, R.y + a], 1.6);
      if (!id) { i.pen(C.soft, 0.42, lineOf(on)).poly([x, R.y - 4, x + 4, R.y, x, R.y + 4, x - 4, R.y], 1, true); continue; }
      i.gem(id - 1, x, R.y, z * (0.4 + 0.6 * m.pop) * (hot ? 1.12 : 1)); const e = m.xp && m.xp.find((q) => q.crystal === id); if (!e || !(e.need > 0)) continue; const w = R.gap * 0.66, y = R.y + z * 0.72, f = clamp(e.have / e.need, 0, 1); let X = x - w / 2, W = w;
      if (e.level != null) { i.pen(C.ink, 0.9, on).text(String(e.level), X, y, 9, { weight: 640 }); X += 8; W -= 8; } i.pen(on === GTEXT ? C.soft : C.dark, on === GTEXT ? 0.22 : 0.45, PAINT).box(X, y - 1.5, W, 3); i.pen(id === 8 ? '#3fbf78' : (SF.CRYSTAL_COLOURS && SF.CRYSTAL_COLOURS[id]) || C.cyan, 1, PAINT).box(X, y - 1.5, W * f, 3);
    }
  }
  // the looks that show only the weapon in the hand open the whole row for a moment while one chooses
  function choose(i, L, m) { const b = L.B.arms, a = clamp(m.f.arms * 2.5, 0, 1); if (!b || a <= 0) return; breath(i, b, 0.42 * a, 14, 8); unit(i, b); arms(i, m, b[0], b[1] + b[3] / 2, b[2] / 8, UTEXT, a); }
  function lives(i, m, x, y, on) {                         // small ships, or GOD; pods behind them
    if (m.god) { i.pen(C.amber, 1, on).text('GOD', x, y, S, smallO[0]); x += 34; } else if (m.lives != null) { const n = Math.min(4, m.lives); if (!(m.blink && (m.t * 6 | 0) & 1)) for (let j = 0; j < n; j++) icon(i, SHIP, x + 6 + j * 15, y, 13, on, C.ink, 0.85); x += n * 15 + 4; if (m.lives > 4) x += label(i, '+' + (m.lives - 4), x, y, 0, on) + 6; }
    if (m.pods > 0) { icon(i, POD, x + 6, y, 13, on, C.cyan, 0.9); x += 13 + label(i, String(m.pods), x + 13, y, 0, on, C.ink, 0.95); } if (m.aid) x += 8 + label(i, 'HELP' + (m.aid > 1 ? ' ' + m.aid : ''), x + 8, y, 0, on, C.cyan, 0.9); return x;
  }
  const clock = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  function corner(i, L, m, on) { const b = L.B.corner; unit(i, b); let y = b[1] + 8, x = b[0]; if (m.score != null) { label(i, 'SCORE', x, y, 0, on, null, 0.65); value(i, String(m.score), x + 46, y, 0, on); y += 19; } lives(i, m, x, y, on); i.group(); }
  // the field we are over, in its frame
  // the field of the map where the goal lies (as the briefing and the map name it), or the jammer while there is no scanner; without a goal the field we are over
  function chip(i, m, cx, y, on) { const h = 24; i.pen(C.amber, 0.9, ULINE).poly([cx - h + 5, y - 10, cx + h - 5, y - 10, cx + h, y - 5, cx + h, y + 5, cx + h - 5, y + 10, cx - h + 5, y + 10, cx - h, y + 5, cx - h, y - 5], 1.1, true); i.pen(C.amber, 1, on).text((m.goal && m.nav && m.nav.sector) || m.jamAt || m.sector, cx, y, 14, bigO[1]); }
  // a battle: who is left on both sides: so many small ships, so many large ones
  const FIGHT = /^KILLS (\d+)  \u00b7  ENEMY (\d+) \+ (\d+)  \u00b7  FRIENDS (\d+) \+ (\d+)$/;
  function side(i, word, col, a, b, x, y, on) { const x0 = x; x += label(i, word, x, y, 0, on, col, 0.95) + 9; for (const [ch, n] of [[SHIP, a], [CRUISER, b]]) { icon(i, ch, x + 5, y, 13, on, col, +n ? 1 : 0.35); x += 13 + value(i, n, x + 13, y, 0, on, null, +n ? 1 : 0.4) + 10; } return x - x0 - 10; }
  function fight(i, q, cx, y, on) { const k = 'KILLS ' + q[1], w = wide(i, k, S, smallO[0]), a = 118, b = 130, all = w + 22 + a + 20 + b; let x = cx - all / 2; label(i, k, x, y, 0, on, C.amber, 1); x += w + 22; x += side(i, 'ENEMY', C.red, q[2], q[3], x, y, on) + 20; side(i, 'FRIENDS', C.green, q[4], q[5], x, y, on); }
  // one line under the compass: what to do | the field we are over | where to; a second one only when there is more to say
  function orders(i, L, m, on, bare) {
    const b = L.B.nav, y = b[1] + b[3] / 2, cx = b[0] + b[2] / 2, h = 24, half = b[2] / 2 - h - 14, t = m.goal ? m.goal + (m.left ? '  ' + m.left : '') : 'HEADING ' + m.deg + '\u00b0', s = m.f.goal, GO = i.k < BIG ? goalO : goalR, z = fits(i, t, G_, half, GO);      // (a new order is amber for two seconds)
    unit(i, b); chip(i, m, cx, y, on);
    i.pen(!m.goal ? C.soft : s > 0.5 ? C.amber : '#fff6e2', m.goal ? 1 : 0.9, on); const two = z < 13.5 ? halves(i, t, 14) : null; if (two) { const q = Math.min(fits(i, two[0], 14, half, GO), fits(i, two[1], 14, half, GO)); i.text(two[0], cx - h - 14, y - 8.5, q, GO); i.text(two[1], cx - h - 14, y + 8.5, q, GO); } else i.text(t, cx - h - 14, y, z, GO); const n = m.docked || (m.dock && m.dock.text) ? '' : m.nav ? m.nav.name + '  ' + Math.round(m.nav.dist) : '', w = m.timer ? value(i, clock(m.timer), cx + h + 14, y, 0, on, m.timer < 38 ? C.red : C.ink) + 14 : 0; if (n) label(i, 'cells', cx + h + 19 + w + value(i, n, cx + h + 14 + w, y, 0, on, null, 0.85), y + 1.5, 0, on, null, 0.6);
    if (!bare && m.more && !m.docked) { const q = L.B.sub, e = FIGHT.exec(m.more); if (e) { fight(i, e, cx, q[1] + q[3] / 2, on); i.group(); return; } const more = m.jamAt ? 'SCANNER JAMMED  \u00b7  THE JAMMER STANDS IN ' + m.jamAt + '  \u00b7  YOU ARE OVER ' + m.sector : m.more; i.pen(m.jam ? C.amber : C.soft, 0.75 + 0.25 * s, on).text(more, q[0] + q[2] / 2, q[1] + q[3] / 2, fits(i, more, 11.5, q[2], midO[1]), midO[1]); } i.group();
  }
  // what matters now: a slanted frame each; the worst has a filled one
  function warnings(i, L, m) {
    if (!m.warn.length) return; const b = L.B.warn, y = b[1] + b[3] / 2, w = m.warn.map((q) => wide(i, q[0], M, smallO[1]) + 26), all = m.warnW = w.reduce((a, c) => a + c + 8, -8); let x = L.cx - all / 2;
    m.warn.forEach((q, j) => { const c = q[1] === 2 ? C.red : q[1] ? C.amber : C.cyan, h = b[3] / 2, e = x + w[j]; if (q[1] === 2) i.pen('#5e0c0c', 0.72, PAINT).box(x + 3, b[1], w[j] - 6, b[3], 7); else i.pen(C.dark, 0.36, PAINT).box(x + 3, b[1], w[j] - 6, b[3], 7);
      i.pen(c, 0.95, GLINE).poly([x + 13, y - h, x + 6, y - h, x, y + h, x + 7, y + h], 1.3).poly([e - 13, y + h, e - 6, y + h, e, y - h, e - 7, y - h], 1.3); i.pen(q[1] === 2 ? '#ffe6e0' : c, 1, GTEXT).text(q[0], x + w[j] / 2, y, M, smallO[1]); x = e + 8; });
  }
  // the original's row, over the radar: one sign for a missile on its way to us, one for a fighter that hunts us (TACTICAL says it in its scanner)
  function hunters(i, L, m, on) { const mi = Math.min(6, m.incoming), n = Math.min(10, m.attackers), b = L.B.hunt, y = b[1] + b[3] / 2, x = b[0] + 5, step = Math.min(14, (b[2] - 10) / Math.max(1, mi + n - 1)); for (let j = 0; j < mi + n; j++) { const X = x + j * step; if (j < mi) i.pen(C.amber, 1, LINE).poly([X - 4, y + 4, X, y - 5, X + 4, y + 4], 1.5).line(X, y - 2, X, y + 5, 1.5); else i.pen(C.red, 0.95, on).tri(X - 4.5, y - 3.5, X + 4.5, y - 3.5, X, y + 4.5); } }
  // the wingmen: a ring each, as long as their shields, their number in it, who it is and what he does; over them the order they have
  const DOING = { formation: 'WITH YOU', attack: 'ATTACKS', guard: 'ON GUARD', return: 'COMES BACK', path: 'ON HIS WAY' };
  function wing(i, L, m, on) {
    const W = m.wing; if (!W || !W.length) return; const b = L.B.wing, up = L.wingUp, n = Math.min(4, W.length), o = m.order, just = m.f.order; { const h = n * 23 + 24; breath(i, [b[0] + 6, up ? b[1] + b[3] - h + 6 : b[1] + 6, b[2] - 40, h - 12], 0.36, 44, 26); } unit(i, b);
    const y0 = up ? b[1] + b[3] - n * 23 - 11 : b[1] + 7; let x = b[0]; if (just > 0) i.pen(C.amber, 0.30 * just, PAINT).box(x - 3, y0 - 8, 176, 16, 4); x += label(i, 'WING', x, y0, 0, on, C.green, 0.95) + 9; if (o) { if (just > 0 || o.name !== 'NORMAL') x += label(i, o.name, x, y0, 0, on, just > 0 ? C.amber : C.ink, 0.95) + 9; if (o.hold) label(i, 'HOLD FIRE', x, y0, 0, on, C.amber, 1); }
    for (let j = 0; j < n; j++) { const q = W[j], X = b[0] + 10, y = (up ? b[1] + b[3] - n * 23 : b[1] + 20) + j * 23 + 11, f = clamp(q.hp == null ? 1 : q.hp, 0, 1), bad = f < 0.35; i.pen(C.soft, 0.3, ULINE).arc(X, y, 8.6, 0, TAU, 1); i.pen(bad ? C.red : f < 0.6 ? C.amber : C.green, bad ? 0.6 + 0.4 * Math.sin(m.t * 8) : 1, ULINE).arc(X, y, 8.6, -Q, -Q + TAU * Math.max(0.02, f), 2.1); i.pen(C.ink, 1, on).text(String(j + 1), X, y, 9.5, { a: 0.5, weight: 640 }); value(i, q.name || 'WING ' + (j + 1), X + 16, y, 0, on, null, 0.95); label(i, DOING[q.doing] || String(q.doing || '').toUpperCase(), b[0] + 88, y + 0.5, 0, on, q.doing === 'attack' ? C.amber : null, 0.85); } i.group();
  }
  // what somebody says over the radio: a wave, his name, his words
  function radio(i, L, m) { const q = m.radio; if (!q) return; const b = L.B.radio, y = b[1] + b[3] / 2 - L.up * (1 - m.room), a = clamp(q.k == null ? 1 : q.k, 0, 1), c = q.kind === 'warn' ? C.amber : q.kind === 'lost' ? C.red : C.green, n = q.who || '', w1 = n ? wide(i, n, 12, midO[0]) + 9 : 0, w = m.radioW = 16 + w1 + wide(i, q.text, 12, midO[0]); let x = L.cx - w / 2; unit(i, b); icon(i, RADIO, x + 4, y, 11, TEXT, c, a); x += 16; if (n) i.pen(c, a, TEXT).text(n, x, y, 12, midO[0]); i.pen(C.ink, a, TEXT).text(q.text, x + w1, y, 12, midO[0]); i.group(); }
  // a line for a few seconds: a crystal that brought the ship on, a recipe
  function gain(i, L, m, on) {
    if (m.big) return; const b = L.B.gain, y = b[1] + b[3] / 2; if (m.award) { unit(i, b); m.gainW = wide(i, m.award, M, smallO[1]); i.pen(m.awardBad ? C.red : C.amber, 1, on).text(m.award, b[0] + b[2] / 2, y, M, smallO[1]); i.group(); return; } const g = m.gain; if (!g) return; unit(i, b);
    const t = g.need > 0 ? g.have + ' / ' + g.need : g.text, a = wide(i, g.name, M, midO[0]), c = wide(i, t, M, midO[0]), bar = g.need > 0 ? 62 : 0, w = m.gainW = 20 + a + (bar ? bar + 12 : 0) + 12 + c; let x = b[0] + b[2] / 2 - w / 2; if (g.id) i.gem(g.id - 1, x + 7, y, 15); x += 20; x += value(i, g.name, x, y, 0, on) + 12; if (bar) { solid(i, x, y, bar, 6, g.have / g.need, g.col, 0, on); x += bar + 12; } value(i, t, x, y, 0, on, C.soft); i.group();
  }

  // ---- still: what never changes in a look ----------------------------------------------------------------------------------------------
  // the edge of the canopy at both sides; it takes the light of what comes from there (side() below)
  function canopy(i, L, st) { for (const s of [1, -1]) { const P = []; for (let j = 0; j <= 34; j++) { const t = j / 34, e = 1 - t, x = 3 * e * e * t * 74 + 3 * e * t * t * 126 + t * t * t * 129, y = -2 * e * e * e + 3 * e * e * t * L.H * 0.13 + 3 * e * t * t * L.H * 0.33 + t * t * t * L.H * 0.56; P.push(s > 0 ? x : L.W - x, y); } i.pen(C.ink, st, LINE).fade(P, 1.1, (t) => Math.min(1, (1 - t) * 1.7)); } }
  const still = {
    glass(i, L, q) {
      const B = L.B, H = L.H, P = rimLine(L), y = H - 34; canopy(i, L, 0.30); i.pen(C.ink, 0.95, { glow: 0.42, glass: true }).fade(P, 1.35, (t) => 0.50 + 0.50 * Math.pow(Math.abs(2 * t - 1), 1.5)); i.pen(C.cyan, 0.22, GLINE).fade(rimLine(L, 5), 1, () => 1);
      // straight ahead (the course sign runs along here), and small bright pieces where the glass bends up
      i.pen(C.ink, 0.6, GLINE).line(L.cx, H - 57, L.cx, H - 62, 1.3); i.pen(C.amber, 0.95, { glow: 0.4, glass: true }); for (const [a, b] of [[L.l + 214, L.l + 250], [L.r - 306, L.r - 270]]) i.poly(rimLine(L, 0, a, b), 2.2);
      for (const x of [B.rack[0] - 14, B.rack[0] + B.rack[2] + 14]) i.pen(C.soft, 0.35, GLINE).line(x, y - 13, x - 5, y + 13, 1);
      label(i, 'SPEED', B.speed[0] + 44, y + 1, 1, GTEXT); label(i, q.space ? 'TARGET' : 'HEIGHT', B.height[0] + 48, y + 1, 1, GTEXT); const p = B.power; label(i, 'SHIELDS', p[0] + 52, p[1] + 82, 1, GTEXT); label(i, 'THRUST', p[0] + 52, p[1] + 103, 1, GTEXT);
      const r = L.radar; i.pen(C.dark, 0.34, PAINT).disc(r.x, r.y, r.r);
    },
    clean(i, L, w) {
      const B = L.B, cx = L.cx; for (const q of [B.speed, B.height]) { unit(i, q); i.pen(C.dark, 0.26, BREATH).disc(q[0] + q[2] / 2, q[1] + 42, 104, 74, 0.98); } breath(i, B.rack, 0.34, 10, 4); breath(i, [B.power[0], B.arms[1], B.power[2], B.power[1] + B.power[3] - B.arms[1]], 0.40, 26, 14); let b = B.title; unit(i, b); i.pen(C.ink, 0.55, LINE).poly([b[0], b[1] + b[3], b[0] + b[2] - 40, b[1] + b[3], b[0] + b[2] - 18, b[1] + b[3] - 22], 1.1); b = B.rack; unit(i, b); i.poly([b[0], b[1] + b[3] - 26, b[0] + 22, b[1] + b[3] - 4, b[0] + b[2], b[1] + b[3] - 4], 1.1); b = B.power; unit(i, b); const y = b[1] + b[3] - 3;
      i.pen(C.ink, 0.6, LINE).poly([b[0], y - 10, b[0] + 10, y, b[0] + 92, y], 1.1).poly([b[0] + b[2], y - 10, b[0] + b[2] - 10, y, b[0] + b[2] - 92, y], 1.1).poly([cx - 40, y - 9, cx - 26, y - 9, cx - 17, y, cx + 17, y, cx + 26, y - 9, cx + 40, y - 9], 1.1);
      for (const [q, s, u] of [[B.speed, 'SPEED', 'cells/s'], [B.height, w.space ? 'TARGET' : 'HEIGHT', w.space ? '' : 'cells']]) { unit(i, q); label(i, s, q[0] + q[2] / 2, q[1] + 10, 0.5, TEXT); if (u) label(i, u, q[0] + q[2] / 2, q[1] + 72, 0.5, TEXT, null, 0.6); } i.group(); const r = L.radar; i.pen(C.dark, 0.44, PAINT).disc(r.x, r.y, r.r);
    },
    tactical(i, L, w) {
      const B = L.B, R = L.rail, l = R[0], r = l + R[2], b = R[1] + R[3]; i.pen(C.ink, 0.62, GLINE); for (const p of panes(L)) i.poly(p, 1, true);
      // the rail's bright pieces and the slanted lines between its parts
      i.pen(C.cyan, 0.95, { glow: 0.4, glass: true }).line(l + 60, b, l + 128, b, 2.2).line(r - 128, b, r - 60, b, 2.2).line(B.mission[0] + 14, B.mission[1], B.mission[0] + 54, B.mission[1], 2.2).line(B.tactic[0] + B.tactic[2] - 54, B.tactic[1], B.tactic[0] + B.tactic[2] - 14, B.tactic[1], 2.2);
      i.pen(C.soft, 0.4, GLINE); for (const x of L.cuts) i.line(x + 5, R[1] + 9, x - 5, b - 9, 1); const y = R[1] + 13; label(i, 'SPEED', B.speed[0], y, 0, GTEXT); label(i, w.space ? 'TARGET' : 'HEIGHT', B.height[0], y, 0, GTEXT); const p = B.power; label(i, 'SHIELDS', p[0] + 50, y + 2, 1, GTEXT); label(i, 'THRUST', p[0] + 50, y + 22, 1, GTEXT);
      i.pen(C.soft, 0.30, GLINE).line(B.mission[0] + 14, B.mission[1] + 25, B.mission[0] + B.mission[2] - 14, B.mission[1] + 25, 1).line(B.tactic[0] + 14, B.tactic[1] + 25, B.tactic[0] + 132, B.tactic[1] + 25, 1); label(i, 'SCANNER', B.tactic[0] + 14, B.tactic[1] + 14, 0, GTEXT); const q = L.radar; i.pen(C.dark, 0.34, PAINT).disc(q.x, q.y, q.r);
    },
    slim(i, L, w) {
      const { W, H, cx } = L, y = H - 34, r = L.radar, B = L.B; for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const X = (v) => (sx > 0 ? v : W - v), Y = (v) => (sy > 0 ? v : H - v), P = [X(14), Y(150), X(14), Y(66)]; for (let j = 0; j <= 10; j++) { const a = j / 10 * Q; P.push(X(66 - 52 * Math.cos(a)), Y(66 - 52 * Math.sin(a))); } P.push(X(150), Y(14)); i.pen(C.ink, 0.62, LINE).fade(P, 1.1, (t) => Math.min(1, 6 * Math.min(t, 1 - t)));
        const A = []; for (let j = 0; j <= 8; j++) { const a = (0.24 + 0.52 * j / 8) * Q; A.push(X(66 - 44 * Math.cos(a)), Y(66 - 44 * Math.sin(a))); } i.pen(C.amber, 0.95, { glow: 0.36 }).poly(A, 2); }
      i.pen(C.ink, 0.62, LINE).fade([cx - 330, y + 2, cx - 232, y + 2, cx - 226, y - 2, cx - 96, y - 2, cx - 86, y - 6, cx - 32, y - 6, cx - 22, y, cx + 22, y, cx + 32, y - 6, cx + 86, y - 6, cx + 96, y - 2, cx + 226, y - 2, cx + 232, y + 2, cx + 330, y + 2], 1.1, (t) => Math.min(1, 9 * Math.min(t, 1 - t) + 0.15)); i.pen(C.ink, 0.6, LINE).line(cx, y, cx, y - 5, 1.3);
      i.pen(C.dark, 0.44, PAINT).disc(r.x, r.y, r.r * 1.12, null, 0.3); breath(i, B.power, 0.44); breath(i, [B.speed[0] + 40, B.rack[1] + 2, B.height[0] + B.height[2] - B.speed[0] - 80, B.rack[3] + 6], 0.42, 46, 16); unit(i, B.speed); label(i, 'SPEED', B.speed[0] + 42, y - 20, 1, UTEXT); unit(i, B.height); label(i, w.space ? 'TARGET' : 'HEIGHT', B.height[0] + 48, y - 20, 1, UTEXT); const p = B.power; unit(i, p); label(i, 'SHIELDS', p[0] + 52, p[1] + 40, 1, UTEXT); label(i, 'THRUST', p[0] + 52, p[1] + 60, 1, UTEXT); i.group();
    },
    behind(i, L, w) {
      const B = L.B, r = L.radar, s = B.shield, y = s[1] + s[3] / 2; if (w.docked) { breath(i, [s[0] - 8, B.rack[1] + 4, s[2] + 16, L.H - 6 - B.rack[1]], 0.36, 26, 6); breath(i, [B.arms[0], B.arms[1], B.arms[2], L.H - 14 - B.arms[1]], 0.36, 16, 10); unit(i, s); label(i, 'SHIELDS', s[0], y - 12, 0, UTEXT); i.group(); return; }
      breath(i, [B.speed[0] + 34, B.rack[1] + 8, B.height[0] + B.height[2] - B.speed[0] - 68, L.H - 8 - B.rack[1]], 0.36, 30, 6); breath(i, B.weapon, 0.36, 16, 10); unit(i, s); label(i, 'SPEED', B.speed[0] + B.speed[2] - 6, y - 25, 1, UTEXT); label(i, w.space ? 'TARGET' : 'HEIGHT', B.height[0] + 6, y - 25, 0, UTEXT); label(i, 'SHIELDS', s[0], y - 12, 0, UTEXT); i.group(); i.pen(C.dark, 0.44, PAINT).disc(r.x, r.y, r.r);
    },
  };

  // ---- panel: the numbers ---------------------------------------------------------------------------------------------------------------
  const low = (m) => !m.space && m.hgt < 1.2;
  function height(i, m, x, y, on, size, under) {
    if (!m.space) { figure(i, m.hgtT, x, y, under ? '' : 'cells', on, size, low(m)); return; } if (m.up == null) { label(i, 'NONE', x, y, 0.5, on, null, 0.5); return; }
    const z = size || X_, v = Math.round(Math.abs(m.up)), s = m.up > 0 ? 1 : -1, X = x + z * 0.30, h = z * 0.19; if (v < 2) { i.pen(C.green, 1, on).text('LEVEL', x + z * 0.3, y, z * 0.56, bigO[1]); return; }
    i.pen(C.ink, 1, on).text(String(v), x, y, z, { a: 1, weight: 430 }); i.pen(C.cyan, 1, lineOf(on)).tri(X, y + s * h, X + h * 2, y + s * h, X + h, y - s * h * 1.1); label(i, s > 0 ? 'higher' : 'lower', under ? x - 8 : X + h * 2 + 6, under ? y + z * 0.82 : y + z * 0.19, under ? 0.5 : 0, on, null, 0.75);
  }
  // a line cut in two where both halves are nearly as wide, never behind a number or a small word
  function halves(i, s, z) { const W = s.split(' '); let best = null, d = 1e9; for (let j = 1; j < W.length; j++) { const a = W.slice(0, j).join(' '), b = W.slice(j).join(' '), e = Math.abs(wide(i, a, z, midO[0]) - wide(i, b, z, midO[0])) + (/^(\d+|AND|THE|OF)$/.test(W[j - 1]) ? 120 * z / 13 : 0); if (e < d) { d = e; best = [a, b]; } } return best; }
  const panel = {
    glass(i, L, m) {
      const B = L.B, y = L.H - 34, p = B.power; corner(i, L, m, TEXT); orders(i, L, m, UTEXT); warnings(i, L, m); hunters(i, L, m, LINE); gain(i, L, m, TEXT); wing(i, L, m, UTEXT); radio(i, L, m);
      figure(i, m.spdT, B.speed[0] + 104, y, 'cells/s', GTEXT); height(i, m, B.height[0] + 118, y, GTEXT); rack(i, L, m, GTEXT);
      weapon(i, m, p[0] + 4, p[1] + 14, 184, GTEXT); arms(i, m, p[0] + 4, p[1] + 49, 184 / 8, GTEXT); cells(i, p[0] + 60, p[1] + 82, 92, 9, 12, m.shF, shieldCol(m), m.shLag, GTEXT); value(i, String(m.sh), p[0] + p[2] - 8, p[1] + 82, 1, GTEXT, m.low ? C.red : null); solid(i, p[0] + 60, p[1] + 103, 92, 6, m.thr, C.cyan, 0, GTEXT); value(i, m.hold ? 'HOLD' : pct(m.thr), p[0] + p[2] - 8, p[1] + 103, 1, GTEXT, m.hold ? C.amber : null);
    },
    clean(i, L, m) {
      const B = L.B, b = B.title, cx = L.cx; unit(i, b); icon(i, SHIP, b[0] + 12, b[1] + 17, 27, TEXT); value(i, T.cut(m.title.toUpperCase(), M * i.k, (b[2] - 78) * i.k, 0.6 * i.k), b[0] + 36, b[1] + 9, 0, TEXT); label(i, m.place, b[0] + 36, b[1] + 27, 0, TEXT); corner(i, L, m, TEXT); orders(i, L, m, UTEXT); warnings(i, L, m); hunters(i, L, m, LINE); gain(i, L, m, TEXT); wing(i, L, m, UTEXT); radio(i, L, m);
      unit(i, B.speed); figure(i, m.spdT, B.speed[0] + 66, B.speed[1] + 41, '', TEXT, 38); unit(i, B.height); height(i, m, B.height[0] + 66, B.height[1] + 41, TEXT, 38, true);
      const a = B.arms, c = a[2] / 8; unit(i, a); { const x = a[0] + c * (m.sel + 0.5); i.pen(C.amber, 0.95, ULINE).poly([x - c / 2 + 9, a[1], x + c / 2 - 1, a[1], x + c / 2 - 9, a[1] + a[3], x - c / 2 + 1, a[1] + a[3]], 1.3 + m.f.weapon, true); } for (let j = 0; j < 8; j++) { const x = a[0] + c * (j + 0.5), on = m.weapon === j, full = !j || m.W[j] > 0; label(i, WEAPONS[j], x, a[1] + 12, 0.5, UTEXT, on ? C.amber : null, full ? 0.95 : 0.34); if (full) i.pen(on ? C.amber : C.ink, 1, UTEXT).text(j ? String(m.W[j]) : 'LV ' + m.W[0], x, a[1] + 28, 14, bigO[1]); }
      const p = B.power, y = p[1] + 7; unit(i, p); label(i, 'SHIELDS', p[0] + 4, y, 0, UTEXT); value(i, String(m.sh), p[0] + 66, y, 0, UTEXT, m.low ? C.red : null); label(i, 'THRUST', p[0] + p[2] - 4, y, 1, UTEXT); value(i, m.hold ? 'HOLD' : pct(m.thr), p[0] + p[2] - 60, y, 1, UTEXT, m.hold ? C.amber : null); cells(i, p[0] + 104, y + 13, p[2] / 2 - 152, 8, 14, m.shF, shieldCol(m), m.shLag, UTEXT); solid(i, cx + 48, y + 13, p[2] / 2 - 152, 8, m.thr, C.cyan, 0, UTEXT); unit(i, B.rack); rack(i, L, m, UTEXT); i.group();
    },
    tactical(i, L, m) {
      const B = L.B, R = L.rail, y = R[1] + 34; warnings(i, L, m); gain(i, L, m, TEXT); wing(i, L, m, UTEXT); radio(i, L, m); let b = B.nav; unit(i, b); chip(i, m, L.cx, b[1] + b[3] / 2, UTEXT); i.group();
      // orders
      b = B.mission; let x = b[0] + 14; const w = b[2] - 28, GL = i.k < BIG ? goalL : goalB, g = m.goal || 'NO ORDERS', two = wide(i, g, 13, GL) > w ? halves(i, g, 13) : null, gs = two ? 13.5 : fits(i, g, 15.5, w, GL); label(i, T.cut(m.title.toUpperCase(), S * i.k, (w - wide(i, m.place, S, smallO[0]) - 16) * i.k, 1.1 * i.k), x, b[1] + 14, 0, GTEXT); label(i, m.place, b[0] + b[2] - 14, b[1] + 14, 1, GTEXT, C.amber, 0.95);
      i.pen(m.f.goal > 0.5 ? C.amber : '#fff6e2', 1, GTEXT); if (two) { const q = Math.min(fits(i, two[0], gs, w, GL), fits(i, two[1], gs, w, GL)); i.text(two[0], x, b[1] + 38, q, GL); i.text(two[1], x, b[1] + 54, q, GL); } else i.text(g, x, b[1] + 43, gs, GL); let sx = x, Y = b[1] + (two ? 72 : 64); if (m.left) sx += value(i, m.left, sx, Y, 0, GTEXT, C.cyan) + 14; if (m.timer) value(i, clock(m.timer), b[0] + b[2] - 14, Y, 1, GTEXT, m.timer < 38 ? C.red : null); const e = m.more && FIGHT.exec(m.more); if (e) { label(i, 'KILLS ' + e[1], x, Y, 0, GTEXT, C.amber, 1); const q = side(i, 'ENEMY', C.red, e[2], e[3], x, Y + 19, GTEXT); side(i, 'FRIENDS', C.green, e[4], e[5], x + q + 14, Y + 19, GTEXT); } else if (m.more) { if (m.left) Y += 18; i.pen(m.jam ? C.amber : C.soft, 0.9, GTEXT).text(m.more, two && m.left ? sx : x, two && m.left ? b[1] + 72 : Y, fits(i, m.more, 11, two && m.left ? w - (sx - x) : w, midO[0]), midO[0]); }
      Y = b[1] + b[3] - 13; if (m.score != null) { label(i, 'SCORE', b[0] + b[2] - 20 - wide(i, String(m.score), M, midO[0]), Y, 1, GTEXT, null, 0.65); value(i, String(m.score), b[0] + b[2] - 14, Y, 1, GTEXT); } lives(i, m, x, Y, GTEXT);
      // scanner
      b = B.tactic; x = b[0] + 14; const row = (j, form, s, v, c) => { const q = b[1] + 42 + j * 21; form(x + 5, q); label(i, s, x + 18, q, 0, GTEXT); i.pen(v ? c : C.soft, v ? 1 : 0.5, GTEXT).text(String(v), x + 118, q, 15, bigO[2]); };
      if (m.jam) { i.pen(C.red, 0.75 + 0.25 * Math.sin(m.t * 5), GTEXT).text('NO SIGNAL', x, b[1] + 46, 14, midO[0]); label(i, m.jammer === false ? 'THE SCANNER IS DEAD' : m.jamAt ? 'JAMMER IN ' + m.jamAt : 'FIND THE JAMMER', x, b[1] + 66, 0, GTEXT, null, 0.8); }
      else { row(0, (X, q) => i.pen(C.red, 0.95, GLINE).poly([X - 5, q - 4, X, q + 4, X + 5, q - 4], 1.5, true), 'ENEMIES', m.foes, C.ink); row(1, (X, q) => i.pen(C.green, 0.95, GLINE).arc(X, q, 4.2, 0, TAU, 1.5), 'FRIENDS', m.friends, C.ink); row(2, (X, q) => i.pen(C.red, 0.95, GLINE).tri(X - 5, q - 4, X + 5, q - 4, X, q + 4.5), 'AFTER US', m.attackers + m.incoming, C.amber); }
      // the rail
      figure(i, m.spdT, B.speed[0] + 44, y, 'cells/s', GTEXT, 23); height(i, m, B.height[0] + (m.space ? 30 : 44), y, GTEXT, 23); b = B.arms; weapon(i, m, b[0], R[1] + 22, 108, GTEXT, true); arms(i, m, b[0] + 118, R[1] + 25, (b[2] - 118) / 8, GTEXT); rack(i, L, m, GTEXT);
      b = B.route; const go = !!((m.dock && m.dock.text) || m.nav); label(i, go ? 'ROUTE' : 'HEADING', b[0], R[1] + 13, 0, GTEXT); if (!go) { const w = large(i, m.deg, b[0], y, 0, GTEXT); i.arc(b[0] + w + 5, y - 6, 2, 0, TAU, 1.2); label(i, m.sector, b[0] + b[2] - 26, y + 1, 1, GTEXT, C.ink, 0.9); }
      if (m.dock && m.dock.text) { label(i, 'BAY', b[0] + b[2], R[1] + 13, 1, GTEXT, C.amber); i.pen(C.ink, 1, GTEXT).text(m.dock.text, b[0], y, fits(i, m.dock.text, 13, b[2], midO[0]), midO[0]); } else if (m.nav) { label(i, m.nav.name, b[0] + b[2], R[1] + 13, 1, GTEXT, C.amber); large(i, String(Math.round(m.nav.dist)), b[0], y, 0, GTEXT); label(i, 'cells', b[0] + wide(i, String(Math.round(m.nav.dist)), L_, bigO[0]) + 6, y + 3, 0, GTEXT, null, 0.6); label(i, m.nav.sector, b[0] + b[2] - 26, y + 1, 1, GTEXT, C.ink, 0.9); }
      b = B.power; const q = b[0] + 58, bw = b[2] - 58 - 74; cells(i, q, R[1] + 15, bw, 10, 14, m.shF, shieldCol(m), m.shLag, GTEXT); solid(i, q, R[1] + 35, bw, 7, m.thr, C.cyan, 0, GTEXT); value(i, String(m.sh), b[0] + b[2] - 36, R[1] + 15, 1, GTEXT, m.low ? C.red : null); value(i, m.hold ? 'HOLD' : pct(m.thr), b[0] + b[2] - 36, R[1] + 35, 1, GTEXT, m.hold ? C.amber : null); label(i, 'LV ' + m.shLv, b[0] + b[2], R[1] + 15, 1, GTEXT, null, 0.6); label(i, 'LV ' + m.eng, b[0] + b[2], R[1] + 35, 1, GTEXT, null, 0.6);
    },
    slim(i, L, m) {
      const B = L.B, y = L.H - 34 - 21, p = B.power; corner(i, L, m, TEXT); orders(i, L, m, UTEXT); warnings(i, L, m); hunters(i, L, m, LINE); gain(i, L, m, TEXT); wing(i, L, m, UTEXT); radio(i, L, m); unit(i, B.speed); figure(i, m.spdT, B.speed[0] + 88, y, 'cells/s', UTEXT, 23); unit(i, B.height); height(i, m, B.height[0] + 94, y, UTEXT, 23); unit(i, B.rack); rack(i, L, m, UTEXT);
      choose(i, L, m); unit(i, p); weapon(i, m, p[0] + 14, p[1] + 10, p[2] - 14, UTEXT); cells(i, p[0] + 60, p[1] + 40, 100, 9, 12, m.shF, shieldCol(m), m.shLag, UTEXT); value(i, String(m.sh), p[0] + p[2], p[1] + 40, 1, UTEXT, m.low ? C.red : null); solid(i, p[0] + 60, p[1] + 60, 100, 6, m.thr, C.cyan, 0, UTEXT); value(i, m.hold ? 'HOLD' : pct(m.thr), p[0] + p[2], p[1] + 60, 1, UTEXT, m.hold ? C.amber : null); i.group();
    },
    behind(i, L, m) {
      const B = L.B, s = B.shield, w = B.weapon, y = s[1] + s[3] / 2; corner(i, L, m, TEXT); orders(i, L, m, UTEXT); warnings(i, L, m); const ship = () => { unit(i, s); cells(i, s[0], y, s[2], 8, 16, m.shF, shieldCol(m), m.shLag, UTEXT); value(i, String(m.sh), s[0] + s[2], y - 12.5, 1, UTEXT, m.low ? C.red : null); rack(i, L, m, UTEXT); unit(i, w); weapon(i, m, w[0], w[1] + 14, w[2], UTEXT); }; if (m.docked) { ship(); unit(i, B.arms); arms(i, m, B.arms[0], B.arms[1] + B.arms[3] / 2, B.arms[2] / 8, UTEXT, 1); radio(i, L, m); i.group(); return; }
      hunters(i, L, m, LINE); gain(i, L, m, TEXT); wing(i, L, m, UTEXT); radio(i, L, m);
      const b = B.speed; unit(i, s); i.pen(C.ink, 1, UTEXT).number(m.spdT, b[0] + b[2] - 23, y - 2, 23, { weight: 430 }); if (m.space) height(i, m, B.height[0] + 40, y - 2, UTEXT, 23); else i.pen(low(m) ? C.amber : C.ink, 1, UTEXT).number(m.hgtT, B.height[0] + 40, y - 2, 23, { weight: 430 });
      ship(); choose(i, L, m); i.group();
    },
  };

  // ---- the compass ----------------------------------------------------------------------------------------------------------------------
  // half width, units a degree, y of its line, how far the ends hang, size of the letters
  const COMPASS = { glass: [300, 2.5, 46, 26, 15], clean: [190, 1.75, 46, 9, 15], tactical: [270, 2.6, 42, 0, 15], slim: [270, 2.6, 42, 0, 14], behind: [160, 1.6, 40, 0, 13] }, WIND = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  // compass and goal line lie on the open sky: over a planet's ring, a bright cloud or snow a soft dark comes up behind them: a tinted band along the whole upper edge, as
  // in a windscreen, and an oval in it behind the words. k (0..1): one number for all of it and slow, so that nobody sees a shape. What stands on it is always light, so it is always dark
  function shade(i, L, k) { if (!(k > 0.02)) return; const n = L.B.nav, h = L.look === 'tactical' ? 40 : n[1] + 34, w = Math.max(COMPASS[L.look][0], 300); i.group(L.cx, h * 0.5); i.pen(C.dark, 0.36 * k, PAINT).box(-200, -200, L.W + 400, 200 + h * 1.35, 0, 0, h * 1.3); i.pen(C.dark, 0.66 * k, PAINT).disc(L.cx, h * 0.5, w * 1.6, h * 1.15, 0.97); i.group(); }
  function compassLine(i, L) {
    const [w, , y, sag] = COMPASS[L.look], cx = L.cx; if (sag) { const P = [], e = w + (sag > 20 ? 46 : 0); for (let j = 0; j <= 32; j++) { const d = -e + 2 * e * j / 32; P.push(cx + d, y + sag * (d / w) * (d / w)); } i.pen(C.ink, 0.85, ULINE).fade(P, 1.4, (t) => Math.min(1, 7 * Math.min(t, 1 - t)) * 0.9 + 0.05); if (sag > 20) for (const s of [-1, 1]) { const A = []; for (let j = 0; j <= 5; j++) { const d = s * (204 + 7 * j); A.push(cx + d, y + sag * (d / w) * (d / w)); } i.pen(C.amber, 0.95, { glow: 0.36, glass: true }).poly(A, 2.2); } }
    else i.pen(L.look === 'tactical' ? C.cyan : C.ink, L.look === 'behind' ? 0.75 : 0.9, ULINE).fade(L.look === 'behind' ? [cx - w, y, cx - w / 2, y, cx + w / 2, y, cx + w, y] : [cx - w - 48, y - 14, cx - w - 14, y - 14, cx - w, y, cx - w / 2, y, cx + w / 2, y, cx + w, y, cx + w + 14, y - 14, cx + w + 48, y - 14], 1.3, () => 1);
  }
  function compass(i, L, m) {
    const [w, u, y0, sag, z] = COMPASS[L.look], cx = L.cx, y = (d) => y0 + sag * (d / w) * (d / w), a = (d) => Math.pow(Math.max(0, 1 - Math.abs(d) / w), 0.55), b = m.hdg / DEG;
    for (let q = Math.ceil((b - w / u) / 15) * 15; q < b + w / u; q += 15) { const d = (q - b) * u, k = a(d), n = ((Math.round(q) % 360) + 360) % 360; if (n % 45) { i.pen(C.ink, k * 0.85, ULINE).line(cx + d, y(d) - 5, cx + d, y(d) - 10, 1.2); continue; } const big = n % 90 === 0; i.pen(n === 0 ? C.amber : C.ink, k * (big ? 1 : 0.92), UTEXT).text(WIND[n / 45], cx + d, y(d) - 14, big ? z : z - 4.5, { a: 0.5, weight: big ? 520 : 600 }); }
    // where the marks are, each in its form: corners for enemies and targets, round for friends, the bar for the mothership
    const mark = (x, yy, f) => { let d = (Math.atan2(wrapD(x - m.x), wrapD(yy - m.y)) - m.hdg) / DEG; d -= 360 * Math.floor((d + 180) / 360); const o = Math.abs(d) * u > w - 5; if (o && sag > 20) { f(cx + (d > 0 ? 1 : -1) * (w + 58), y(w + 46) + 3, 0.6); return; } d = clamp(d * u, -w + 5, w - 5); f(cx + d, y(d) + 7, o ? 0.45 : 1); };      // (what lies outside of the scale waits at its end)
    for (const q of m.marks) mark(q.x, q.y, q.kind === 'mother' ? (X, Y, s) => (q.hostile ? i.pen(C.red, s, ULINE).poly([X, Y - 5, X + 5, Y, X, Y + 5, X - 5, Y], 1.5, true).line(X - 5, Y, X + 5, Y, 1.5) : i.pen(C.cyan, s, ULINE).arc(X, Y, 4.6, 0, TAU, 1.5).line(X - 4.6, Y, X + 4.6, Y, 1.5)) : (X, Y, s) => i.pen(C.red, s, ULINE).tri(X, Y - 4, X + 3.6, Y + 2.6, X - 3.6, Y + 2.6));
    if (m.aim) mark(m.aim.x, m.aim.y, (X, Y, s) => i.pen(C.amber, s, ULINE).poly([X - 5, Y - 1, X - 5, Y - 5, X - 1, Y - 5], 1.6).poly([X + 5, Y + 1, X + 5, Y + 5, X + 1, Y + 5], 1.6)); i.pen(C.amber, 1, ULINE).tri(cx, y0 - 0.5, cx + 5, y0 + 7, cx - 5, y0 + 7);
  }

  // ---- the radar: what is ahead is up. A small line at a sign: so much higher or lower than we ------------------------------------------------
  function radar(i, L, m) {
    const { x: X, y: Y, r } = L.radar, tilt = m.space ? 0.52 : 1, k = (r - 4) / RANGE, cb = Math.cos(m.hdg), sb = Math.sin(m.hdg), look = L.look, TX = look === 'glass' || look === 'tactical' ? GTEXT : TEXT, LN = GLINE, z0 = m.z;
    i.pen(C.ink, 0.9, LN).arc(X, Y, r, 0, TAU, 1.3, r * tilt); i.pen(C.soft, 0.26, LN).arc(X, Y, r * 0.5, 0, TAU, 1, r * 0.5 * tilt); i.line(X - r, Y, X - r + 6, Y, 1).line(X + r - 6, Y, X + r, Y, 1).line(X, Y - r * tilt, X, Y - r * tilt + 6, 1);
    { const a = -m.hdg, R = r + 9, x = X + Math.sin(a) * R, y = Y - Math.cos(a) * R * tilt; i.pen(C.amber, 1, TX).text('N', x, y, S, smallO[1]); if (look === 'clean') for (let j = 1; j < 4; j++) { const e = a + j * Q; i.pen(C.soft, 0.85, TX).text('NESW'[j], X + Math.sin(e) * R, Y - Math.cos(e) * R * tilt, S, smallO[1]); } }
    if (m.jam) { // noise: the scanner is jammed
      for (let j = 0; j < 46; j++) { const y = (Math.random() * 2 - 1) * r * 0.94, w = Math.sqrt(r * r - y * y) * 0.96, x = (Math.random() * 2 - 1) * w, l = Math.min(w - x, 4 + Math.random() * r * 0.7); i.pen(Math.random() < 0.2 ? C.amber : C.ink, 0.10 + 0.5 * Math.random() * Math.random(), LN).line(X + x, Y + y * tilt, X + x + l, Y + y * tilt, 1.3); }
      i.pen('#3a0a0a', 0.86, PAINT).box(X - 38, Y - 9, 76, 18, 5); i.pen('#ffd3cb', 1, GTEXT).text('NO SIGNAL', X, Y, S, { a: 0.5, weight: 620, track: 0.6 }); return; }
    const p = [0, 0, false], put = (q, rimOk) => { const dx = wrapD(q.x - m.x) * k, dy = wrapD(q.y - m.y) * k; let x = dx * cb - dy * sb, y = -(dx * sb + dy * cb); const l = Math.hypot(x, y), R = r - 4; if (l > R) { if (!rimOk) return null; x *= R / l; y *= R / l; } p[0] = X + x; p[1] = Y + y * tilt; p[2] = l > R; return p; };
    // higher or lower: a line from the ground of the picture to the sign (in space the sign stands over or under the disc)
    const stem = (q, x, y, c, s) => { if (q.z == null || p[2]) return y; const d = q.z - z0, l = clamp(d * k * (m.space ? 0.85 : 0.6), -r * 0.42, r * 0.42); if (Math.abs(d) < (m.space ? 1 : 3)) return y; i.pen(c, s * 0.7, LN).line(x, y, x, y - l, 1); if (m.space) return y - l; i.line(x - 2, y - l, x + 2, y - l, 1); return y; };
    for (const q of m.marks) { const a = put(q, true); if (!a) continue; const x = a[0]; if (q.kind === 'mother') { const c = q.hostile ? C.red : C.cyan, y = stem(q, x, a[1], c, 1); i.pen(c, 1, LN); if (q.hostile) i.poly([x, y - 5, x + 5, y, x, y + 5, x - 5, y], 1.4, true); else i.arc(x, y, 4.4, 0, TAU, 1.4); i.line(x - 4.4, y, x + 4.4, y, 1.4); } else { const y = stem(q, x, a[1], C.red, 1), s = a[2] ? 2.6 : 3.4; i.pen(C.red, a[2] ? 0.7 : 1, LN).tri(x, y - s, x + s, y, x, y + s).tri(x, y - s, x - s, y, x, y + s); } }
    for (const q of m.contacts || []) {
      if (q.kind === 'chute') { const a = put(q, true); if (a) i.pen(C.cyan, 1, LN).arc(a[0], a[1], 3.6, Math.PI, TAU, 1.5).poly([a[0] - 3.6, a[1], a[0], a[1] + 4.5, a[0] + 3.6, a[1]], 1.2, true); continue; } const shot = q.kind === 'missile', a = put(q, !shot && (q.must || q.onMe)); if (!a) continue; const x = a[0]; if (shot) { i.pen(q.friend ? C.cyan : C.amber, 1, LN).disc(x, a[1], 1.4); continue; } const c = q.friend ? C.green : C.red, y = stem(q, x, a[1], c, 1); if (a[2]) { i.pen(c, 0.8, LN); if (q.friend) i.disc(x, y, 1.8); else i.tri(x - 2.6, y - 2, x + 2.6, y - 2, x, y + 2.6); continue; }
      const h = SF.rotToRad(q.h || 0) + Math.PI - m.hdg, s = q.kind === 'big' ? 7 : 4.2, fx = Math.sin(h), fy = -Math.cos(h) * tilt; i.pen(c, 1, LN);
      if (q.friend) { i.disc(x, y, q.kind === 'big' ? 4 : 2.6).line(x, y, x + fx * s * 1.5, y + fy * s * 1.5, 1.3); } else { const e = [x + fx * s, y + fy * s, x - fx * s * 0.8 - fy * s * 0.62, y - fy * s * 0.8 + fx * s * 0.62, x - fx * s * 0.8 + fy * s * 0.62, y - fy * s * 0.8 - fx * s * 0.62]; if (q.onMe) i.tri(...e); else i.poly(e, 1.2, true); }
    }
    if (m.aim) { const a = put(m.aim, true), s = 6.5; if (a) i.pen(C.amber, 1, LN).poly([a[0] - s, a[1] - s + 3.5, a[0] - s, a[1] - s, a[0] - s + 3.5, a[1] - s], 1.5).poly([a[0] + s, a[1] + s - 3.5, a[0] + s, a[1] + s, a[0] + s - 3.5, a[1] + s], 1.5); }
    const f = 0.5 + 0.5 * Math.sin(m.t * 9); for (const q of m.threats || []) { const a = put(q, true); if (a) i.pen(C.red, 0.4 + 0.6 * f, LN).tri(a[0], a[1] - 4, a[0] + 3.4, a[1] + 3, a[0] - 3.4, a[1] + 3); }
    i.pen('#ffffff', 1, LN).tri(X, Y - 6, X + 4.4, Y + 5, X, Y + 2.4).tri(X, Y - 6, X - 4.4, Y + 5, X, Y + 2.4);
  }

  // ---- the middle: horizon and ladder (they lie on the world), the ring, the nose ---------------------------------------------------------
  const A = { x: 0, y: 0 }, B2 = { x: 0, y: 0 };
  // P: nx, ny the nose mark; proj(x, y, z, out) a direction of the scene to units; hx, hz the ship's heading; st: strength of the lines
  function rung(P, el, a0, a1) { const ce = Math.cos(el), se = Math.sin(el), one = (a, o) => { const c = Math.cos(a), s = Math.sin(a); return P.proj(ce * (P.hx * c - P.hz * s), se, ce * (P.hz * c + P.hx * s), o); }; return !!(one(a0, A) && one(a1, B2)); }
  function ladder(i, L, m, P, st) {
    const look = L.look, nx = P.nx, ny = P.ny, R = L.ring, far = (p) => Math.hypot(p.x - nx, p.y - ny), seg = (el, a0, a1, s, w) => { if (!rung(P, el, a0, a1)) return false; i.pen(C.ink, s, WLINE).line(A.x, A.y, B2.x, B2.y, w || 1.2); return true; };
    // the horizon: short pieces left and right of the nose, gone where the ring is
    const deep = look === 'tactical', from = deep ? 4.5 : look === 'clean' ? 4 : 6, n = deep ? 9 : 2, up = st * (0.75 + 0.5 * m.lean); if (look !== 'behind') for (const s of [-1, 1]) for (let j = 0; j < n; j++) { const a0 = s * (from + j * 3.4) * DEG, a1 = s * (from + j * 3.4 + (deep ? 1.7 : 2.8)) * DEG; seg(0, a0, a1, up * (deep ? Math.max(0.25, 1 - j * 0.12) : 1), 1.2); }
    if (look === 'glass' || look === 'behind') { if (m.lean < 0.35 && look === 'behind') return; }
    const list = deep ? [5, 10, 15, 20, 30, 40, 50, 60, 70, 80] : [10, 20, 30, 45, 60, 75], r = deep ? R - 34 : R + 14, dim = look === 'glass' ? 0.8 : look === 'behind' ? 0.9 * m.lean : 1;
    for (const e of list) for (const s of [-1, 1]) {
      const long = !deep || e % 10 === 0, w = long ? 1.5 : 0.7, el = s * e * DEG, c = Math.max(0.2, Math.cos(el)); if (!rung(P, el, -w * DEG / c, w * DEG / c) || (P.taken && P.taken(Math.min(A.x, B2.x) - 3, Math.min(A.y, B2.y) - 5, Math.abs(B2.x - A.x) + 6, Math.abs(B2.y - A.y) + 10)) || !rung(P, el, 0, 0.001)) continue; const f = far(A); if (f > r || f < 34 || (P.pull && s < 0 && Math.abs(A.x - nx) < 80 && A.y - ny > L.pullUp - 58 && A.y - ny < L.pullUp + 34)) continue; const q = st * dim * clamp((r - f) / 46, 0, 1) * clamp((f - 34) / 22, 0, 1); if (q < 0.03) continue;
      // under the horizon the rungs are broken, over it whole: up and down differ in form
      if (s > 0) seg(el, -w * DEG / c, w * DEG / c, q); else { seg(el, -w * DEG / c, -w * 0.28 * DEG / c, q); seg(el, w * 0.28 * DEG / c, w * DEG / c, q); } if (long && !(P.taken && P.taken(B2.x + 6, B2.y - 7, 26, 14))) i.pen(C.ink, q * 0.95, { glow: 0.10, veil: 0.25, fix: true }).text((s > 0 ? '+' : '-') + e, B2.x + 9, B2.y, 10.5, { weight: 560 });
    }
  }
  // the ring round the nose. Its bright pieces say speed (left) and height (right) without a number
  function ring(i, L, m, P, st) {
    const nx = P.nx, ny = P.ny, R = L.ring, look = L.look; if (look === 'behind') return; const arc = (r, a, b, c, s, w) => { const e = (a + b) / 2; i.group(nx + Math.cos(e) * r, ny + Math.sin(e) * r, true); i.pen(c, s, WLINE).arc(nx, ny, r, a, b, w); i.group(); }, fs = clamp(Math.sqrt(m.spd / 18), 0, 1), fh = clamp(Math.sqrt(m.hgt / 60), 0, 1), ls = st * (0.9 + 0.7 * m.moves), lh = m.space ? 0 : st * (0.9 + 0.7 * m.climbs);
    const gauge = (span, r, w) => { arc(r, Math.PI - span, Math.PI + span, C.soft, st * 0.32, w); if (fs > 0.01) arc(r, Math.PI + span - 2 * span * fs, Math.PI + span, C.cyan, Math.min(1, ls), w); if (lh) { arc(r, -span, span, C.soft, st * 0.32, w); if (fh > 0.01) arc(r, span - 2 * span * fh, span, low(m) ? C.amber : C.cyan, low(m) ? 1 : Math.min(1, lh), w); } };
    if (look === 'glass' || look === 'slim') { for (const s of [0, Math.PI]) { const c = s ? -1 : 1; i.group(nx + c * R, ny, true); i.pen(C.ink, st, WLINE).arc(nx, ny, R, s - 0.60, s - 0.04, 1.2).arc(nx, ny, R, s + 0.04, s + 0.60, 1.2).line(nx + c * (R - 5), ny, nx + c * (R - 15), ny, 1.2); i.group(); } gauge(0.34, R + 6, 2.2); }
    else if (look === 'clean') { for (const s of [0, Math.PI]) { arc(R, s - 0.79, s + 0.79, C.ink, st, 1.2); arc(R, s - 1.22, s - 0.79, C.ink, st * 0.4, 1); arc(R, s + 0.79, s + 1.22, C.ink, st * 0.4, 1); } gauge(0.2, R + 1, 3.6); }
    else { // tactical: the whole circle, open where the ladder's numbers and the horizon pass
      for (let j = 0; j < 4; j++) arc(R, j * Q + 0.09, (j + 1) * Q - 0.09, C.ink, st * 0.85, 1.1); for (let j = 0; j < 24; j++) { if (j % 6 === 0) continue; const a = j * TAU / 24, l = j % 2 ? 5 : 10; i.pen(C.ink, st * (j % 2 ? 0.5 : 0.9), WLINE).line(nx + Math.cos(a) * R, ny + Math.sin(a) * R, nx + Math.cos(a) * (R + l), ny + Math.sin(a) * (R + l), 1.1); } gauge(0.24, R - 6, 2.4); }
    // how far we lean: a caret on the ring; the mark over the nose stands still
    if (look !== 'slim') { const q = st * (0.8 + 0.6 * m.lean), rr = look === 'glass' ? 84 : R - (look === 'tactical' ? 15 : 9), a = -Q - m.roll + P.lean, c = Math.cos(a), s = Math.sin(a); if (look === 'glass') arc(rr, -Q - 0.42, -Q + 0.42, C.ink, q * 0.5 * m.lean, 1); if ((look !== 'glass' || (m.lean > 0.1 && Math.abs(m.roll - P.lean) < 0.6)) && !(P.taken && P.taken(nx + c * rr - 6, ny + s * rr - 6, 12, 12))) i.pen(C.ink, q, WLINE).tri(nx + c * rr, ny + s * rr, nx + c * (rr - 8) - s * 4.4, ny + s * (rr - 8) + c * 4.4, nx + c * (rr - 8) + s * 4.4, ny + s * (rr - 8) - c * 4.4);  }
  }
  // which way to steer to where we have to go: a chevron that runs along the lower line of the display, left or right of the mark that means straight
  // ahead; where there is a whole ring it runs round it (up = ahead). On course it is full
  function course(i, L, m, P, st) {
    if (!m.nav) return; let d = m.nav.brg - m.hdg; d -= TAU * Math.floor((d + Math.PI) / TAU); const look = L.look, on = Math.abs(d) < 0.07; if (look === 'glass' || look === 'slim') { const x = L.cx + clamp(d / Q, -1, 1) * 128, g = look === 'glass', y = g ? rim(L, x) + 3.5 : L.H - 31, w = 10; i.pen(C.amber, 1, g ? { glow: 0.4, glass: true } : { glow: 0.4 }); if (on) i.tri(x - w, y, x + w, y, x, y + 6); else i.poly([x - w, y, x, y + 5, x + w, y], 1.8); return; }
    if (look !== 'tactical' && look !== 'clean') return; const a = d - Q, c = Math.cos(a), s = Math.sin(a), r = L.ring + 2, x = P.nx, y = P.ny, w = 5.5; i.pen(C.amber, Math.min(1, st * 1.7), WLINE); const e = [x + c * r, y + s * r, x + c * (r + 10) - s * w, y + s * (r + 10) + c * w, x + c * (r + 10) + s * w, y + s * (r + 10) - c * w]; if (on) i.tri(...e); else i.poly(e, 1.4, true);
  }
  // Five signs must be told apart in a quarter of a second, by their form first: the NOSE is a circle with wings (white), the MOUSE a point in a thin ring that hangs on
  // the nose by a line (white, it is ours), the LEAD an open cross that hangs on the target (amber), a MARK four thin corners (white), a LOCK four strong ones with a
  // point at each side (amber). Cross into circle: then both turn green and a ring closes round them.
  // the nose: where the shots go. When it has come to the mouse's point the circle closes round it: the two are one sign
  // (the line from the nose to the mouse goes in short pieces: it leaves out what is written on its way, and the target's frame)
  const WAY = [];
  function nose(i, L, m, P, st) {
    const x = P.nx, y = P.ny, a = m.aimAt, r = 9.5, hot = m.good ? C.green : m.lock ? C.amber : C.ink, s = clamp(st * 1.7, 0.45, 1), one = a ? clamp(1 - (a.l - 5) / 10, 0, 1) : 1, g = 0.36 * (1 - one); i.group(x, y, true); for (let j = 0; j < 4; j++) i.pen(hot, s, WLINE).arc(x, y, r, j * Q + g, (j + 1) * Q - g + 0.001, 1.6);
    i.line(x - r - 11, y, x - r - 2, y, 1.6).line(x + r + 2, y, x + r + 11, y, 1.6).line(x, y - r - 8, x, y - r - 2, 1.6); if (m.good) i.pen(C.green, 0.95, { glow: 0.4, fix: true }).arc(x, y, 25, 0, TAU, 2); if (!a) { i.pen(hot, s, WLINE).disc(x, y, 1.6); i.group(); return; } i.group(); if (a.l > 40) i.group(a.x, a.y, true); else i.group(x, y, true);
    i.pen(C.ink, 1, { glow: 0.34, fix: true }).disc(a.x, a.y, 2.5); if (a.l > 16) { const k = clamp((a.l - 16) / 30, 0, 1), ux = (a.x - x) / a.l, uy = (a.y - y) / a.l; const e = Math.min(16, Math.max(3, Math.round(a.l / 20))), l0 = r + 3, l1 = a.l - 9; WAY.length = 2 * e + 2; for (let j = 0; j <= e; j++) { const q = l0 + (l1 - l0) * j / e; WAY[2 * j] = x + ux * q; WAY[2 * j + 1] = y + uy * q; } i.pen(C.ink, 0.6 * k * s, WLINE).room(P.taken || null).fade(WAY, 1.2, (t) => 0.35 + 0.65 * t).room(null); i.pen(C.ink, 0.85 * k, WLINE).arc(a.x, a.y, 7, 0, TAU, 1.2); } i.group();
  }
  // where to shoot so that the shots meet the marked ship: an open cross tied to it. b: the box of the target, the line starts at its edge
  function lead(i, m, P, p, from, b) {
    if (!p) return; const good = m.good, l = Math.hypot(p.x - from.x, p.y - from.y) || 1, c = good ? C.green : C.amber, ux = (p.x - from.x) / l, uy = (p.y - from.y) / l, r0 = b ? Math.min((b.x1 - b.x0) / 2 / Math.max(0.01, Math.abs(ux)), (b.y1 - b.y0) / 2 / Math.max(0.01, Math.abs(uy))) + 2 : 6;
    i.group(p.x, p.y); if (l > r0 + 24) i.pen(c, 0.55, WLINE).line(from.x + ux * r0, from.y + uy * r0, p.x - ux * 18, p.y - uy * 18, 1.1); i.pen(C.dark, 0.40, { paint: true, fix: true }).disc(p.x, p.y, 17, null, 0.8); i.pen(c, 1, { glow: 0.34, fix: true }); for (let j = 0; j < 4; j++) { const x = j & 1 ? 0 : j - 1, y = j & 1 ? j - 2 : 0; i.line(p.x + x * 5.5, p.y + y * 5.5, p.x + x * 15, p.y + y * 15, 2.2); } i.disc(p.x, p.y, 1.7); i.group();
  }
  // the way into the mothership's bay: frames of light behind her that lead in (d.mission.approach, sf_main.js)
  const V4 = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }], BOX4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]], BACK = [0.15, 1.6, 3.6, 6.4, 10, 15];
  function gates(i, L, m, P) {
    const D = m.dock; if (!D || !P.point || D.done) return; const run = (m.t * 0.9) % 1; for (let g = 0; g < 6; g++) {
      const back = BACK[g], w = 0.5 + back * 0.035, h = 0.25 + back * 0.03, X = D.x + D.bx * back, Y = D.y + D.by * back; let ok = true; if (D.along < back - 0.4) continue; const tl = (D.roll || 0) * Math.max(0, 1 - back / 8), co = Math.cos(tl), si = Math.sin(tl);      // (she banks in her turns: the frames close to her bank with her)
      for (let j = 0; j < 4 && ok; j++) { const r = BOX4[j][0] * w * co - BOX4[j][1] * h * si, u = BOX4[j][0] * w * si + BOX4[j][1] * h * co; ok = !!P.point(X - D.by * r, Y + D.bx * r, D.z + u, V4[j]); } if (!ok) continue;
      const lit = Math.max(0, 1 - Math.abs((1 - run) * 6 - g) * 1.2), a = Math.min(1, 0.85 - g * 0.10 + 0.4 * lit); i.pen(D.good ? C.green : C.cyan, a, WLINE); for (let j = 0; j < 4; j++) { const p = V4[j], n = V4[(j + 1) & 3], o = V4[(j + 3) & 3], f = D.good ? 0.5 : 0.30; i.poly([p.x + (o.x - p.x) * f, p.y + (o.y - p.y) * f, p.x, p.y, p.x + (n.x - p.x) * f, p.y + (n.y - p.y) * f], g ? 1.4 : 2.2); } }
  }
  // the ground comes: chevrons that run up under the nose. Yellow, then red and faster
  function pullUp(i, L, m, P, tti) { const x = P.nx, y = P.ny + L.pullUp, red = tti < 0.75, c = red ? C.red : C.amber, run = (m.t * (red ? 3.2 : 1.8)) % 1; for (let j = 0; j < 4; j++) { const u = (j + 1 - run) / 4, Y = y - 6 + u * 40 - 40, a = Math.sin(Math.PI * clamp(1 - u, 0, 1)), w = 26 - 5 * (1 - u); i.pen(c, a, { glow: 0.4, fix: true }).poly([x - w, Y + 11, x, Y, x + w, Y + 11], 2.8); } i.pen(red ? '#ffd8d0' : C.amber, 1, WTEXT).text('PULL UP', x, y + 15, 16, { a: 0.5, weight: 600, track: 2 }); }
  // space: a rock, a gun or a ship lies ahead (d.space.danger; the ring round it stands in the world, sf_space_marks.js): what it is, and arrows that run the way out. ux, uy: that way on the screen
  const AHEAD = { rock: 'ROCK AHEAD', gun: 'GUN AHEAD', hull: 'SHIP AHEAD' };
  function danger(i, L, m, P, q, a, ux, uy) {
    const red = q.t < 0.95, c = red ? C.red : C.amber, run = (m.t * (red ? 3.0 : 1.7)) % 1, up = uy < 0.2; for (let j = 0; j < 4; j++) { const u = (j + run) / 4, r = 70 + u * 84, k = a * Math.sin(Math.PI * clamp(u, 0, 1)), w = 26 + 12 * u, h = w * 0.62, x = P.nx + ux * r, y = P.ny + uy * r; i.pen(c, k, { glow: 0.4, veil: 0.5, fix: true }).poly([x - ux * h - uy * w, y - uy * h + ux * w, x, y, x - ux * h + uy * w, y - uy * h - ux * w], 4.2); }
    i.pen(red ? '#ffd8d0' : C.amber, a, WTEXT).text(q.ship && SF.bigName ? SF.bigName(q.ship) + ' AHEAD' : AHEAD[q.kind] || 'AHEAD', P.nx, P.ny + (up ? 1 : -1) * (L.pullUp * 0.72 + 12), 17, { a: 0.5, weight: 620, track: 2.4 });
  }
  // missiles on their way. In the picture: two small hooks beside each of the nearest four, closer and quicker the nearer it is, and how far it is. Out of it: a chevron on a small oval round
  // the nose, on the side of the screen where it is, as every arrow of the display (turn there and you see it; Visor.where), the nearer the larger and the faster its beat. Others on the
  // same side stand behind it as open ones, and only the nearest says how far, and that it is behind. where: place of a threat, { on, x, y, ux, uy, back, d }; places: gets what is taken now
  const SIDES = [], HERE = [];
  function threats(i, L, m, places, taken, where) {
    if (!m.threats || !m.threats.length) return; SIDES.length = HERE.length = 0; let seen = 0; const say = (s, x, y, w) => { if (taken && taken(x - w / 2 - 1, y - 7, w + 2, 14)) return false; i.pen(C.ink, 0.95, WTEXT).text(s, x, y, 12, midO[1]); if (places) places.push([x - w / 2 - 4, y - 8, w + 8, 16, 3]); return true; };      // (3: the words of others rather lie on anything else)
    for (const t of m.threats) {
      const q = where(t), d = q.d, k = clamp(1 - d / 40, 0, 1); if (!q.on) { const e = SIDES.find((v) => v.back === q.back && v.ux * q.ux + v.uy * q.uy > 0.93); if (!e) SIDES.push({ ux: q.ux, uy: q.uy, x: q.x, y: q.y, back: q.back, d, n: 1 }); else { e.n++; if (d < e.d) { e.d = d; e.ux = q.ux; e.uy = q.uy; e.x = q.x; e.y = q.y; } } continue; }
      if (d < 1 || d > 60 || ++seen > 4) continue; const r = 11 - 3 * k + 1.5 * Math.sin(m.t * (6 + 16 * k)), x = q.x, y = q.y, s = String(Math.round(d)); HERE.push(x, y); i.pen(k > 0.5 ? C.red : C.amber, 0.6 + 0.4 * k, WLINE).poly([x - r + 4, y - 6, x - r - 2, y, x - r + 4, y + 6], 1.8).poly([x + r - 4, y - 6, x + r + 2, y, x + r - 4, y + 6], 1.8); if (seen < 3) say(s, x, y + 17, wide(i, s, 12, midO[1]));
    }
    for (const e of SIDES) {      // (one that is seen stands just there: the arrow further out)
      const { ux, uy, back, d, n } = e; let { x, y } = e; for (let j = 0; j < HERE.length; j += 2) if (Math.abs(HERE[j] - x) < 32 && Math.abs(HERE[j + 1] + 6 - y) < 32) { x += ux * 40; y += uy * 40; break; }
      const k = clamp(1 - d / 40, 0.1, 1), z = 8 + 6 * k, f = 0.5 + 0.5 * Math.sin(m.t * (6 + 16 * k)), t = (u, v) => [x - u * uy + v * ux, y + u * ux + v * uy], p = t(0, z), q1 = t(z * 0.85, -z * 0.5), o = t(0, -z * 0.1), q2 = t(-z * 0.85, -z * 0.5);
      i.pen(k > 0.5 ? C.red : C.amber, 0.55 + 0.45 * f, { glow: 0.4, veil: 0.4 }).tri(p[0], p[1], q1[0], q1[1], o[0], o[1]).tri(p[0], p[1], q2[0], q2[1], o[0], o[1]); for (let j = 1; j < Math.min(3, n); j++) i.poly([...t(z * 0.85, z * (0.55 * j - 0.1)), ...t(0, z * (1 + 0.55 * j)), ...t(-z * 0.85, z * (0.55 * j - 0.1))], 1.6);
      // the words on its inner side, as with the others, a little higher or lower where something stands; and if there is no room for both, that it is behind goes first
      const far = String(Math.round(d)); let told = false; for (const s of back ? [far + '  BEHIND', 'BEHIND'] : [far]) { const w = wide(i, s, 12, midO[1]), u = z + 4 + Math.abs(ux) * w / 2 + Math.abs(uy) * 9; for (const v of [0, 15, -15]) if (!told) told = say(s, x - ux * u, y - uy * u + v * Math.abs(ux), w); }
      if (places) places.push([x - z - 4, y - z - 4, 2 * z + 8, 2 * z + 8, 3]);
    }
  }
  // hits taken: a double arc on the side they come from, and that edge of the canopy lights up. a: 0 ahead, clockwise
  function hurt(i, L, P, a, k, big) { const R = L.hit, fl = L.flat || 1, X0 = L.flat && P.sx != null ? P.sx : L.cx, Y0 = L.flat && P.sy != null ? P.sy : L.cy, e = a - Q, w = 0.24 + 0.14 * big; i.pen(C.red, k, { glow: 0.45 }).arc(X0, Y0, R, e - w, e + w, 3.4, R * fl); i.pen('#ffdcb0', k * 0.8, LINE).arc(X0, Y0, R - 6, e - w * 0.6, e + w * 0.6, 1.3, (R - 6) * fl); const s = Math.sin(a), H = L.H, X = s > 0 ? L.W - 7 : 7; if (Math.abs(s) > 0.3) i.pen(C.red, k * Math.abs(s) * 0.9, { glow: 0.5 }).fade([X, H * 0.16, X, H * 0.32, X, H * 0.5, X, H * 0.68, X, H * 0.84], 3.5, (t) => Math.sin(Math.PI * t)); else { const Y = Math.cos(a) > 0 ? 7 : H - 7; i.pen(C.red, k * 0.9, { glow: 0.5 }).fade([L.cx - 260, Y, L.cx - 130, Y, L.cx, Y, L.cx + 130, Y, L.cx + 260, Y], 3.5, (t) => Math.sin(Math.PI * t)); } }
  // our shot met something: four short strokes at the nose, for a kill longer ones and a ring that opens
  function met(i, P, t, kill) { const r0 = 17 + (1 - t) * 5, r1 = r0 + (kill ? 13 : 8); i.pen(kill ? C.amber : '#ffffff', Math.min(1, t * 1.6), { glow: 0.4, fix: true }); for (let j = 0; j < 4; j++) { const a = Q / 2 + j * Q, c = Math.cos(a), s = Math.sin(a); i.line(P.nx + c * r0, P.ny + s * r0, P.nx + c * r1, P.ny + s * r1, kill ? 2.4 : 1.9); } if (kill) i.pen(C.amber, t * 0.8, WLINE).arc(P.nx, P.ny, 24 + 44 * (1 - t), 0, TAU, 1.6); }
  // the sign of what the mission wants
  const heart = (i, x, y) => i.pen(C.red, 1, WLINE).poly([x, y - 5.5, x + 5.5, y, x, y + 5.5, x - 5.5, y], 1.4, true).tri(x, y - 2.4, x + 2.4, y, x - 2.4, y).tri(x, y + 2.4, x + 2.4, y, x - 2.4, y);
  // the locked or marked target: four corners round it; its name, the distance, its armour, cut into as many strokes as hits it still takes (more than
  // ten: a number). SLIM leads a line out to them. What is written there:
  function words(i, L, o) {
    const more = o.hidden ? 'HIDDEN' : o.indestructible ? 'CANNOT BE DESTROYED' : o.hits > 10 ? o.hits + ' HITS LEFT' : '', far = Math.round(o.dist) + (Math.round(o.dist) === 1 ? ' CELL' : ' CELLS'), bar = o.hp != null || o.indestructible, t = far + (more ? '  \u00b7  ' + more : ''), w1 = wide(i, o.name, M, midO[0]) + (o.must ? 15 : 0), w2 = wide(i, t, 12, midO[0]), wf = wide(i, far, M, midO[0]);
    return L.look === 'slim' ? { far, more, bar, w: Math.max(132, w1 + wf + 22) } : { t, bar, w1, w2, w: Math.max(w1, w2, bar ? 64 : 0) };
  }
  // the places these words can have round the box b: over and under it, all under, all over, right, left (SLIM: the line to the right or to the left, up or down);
  // a target so close that it fills the picture leaves no room outside of it: then inside, in a corner
  const TAGS = [0, 0.16, 0.30, 0.24, 0.28, 0.90, 0.92, 0.94, 0.96], TAGS_SLIM = [0, 0.16, 0.30, 0.24, 0.90, 0.92];
  function spots(L, b, q) {
    const h = q.bar ? 47 : 35, my = (b.y0 + b.y1) / 2; if (L.look === 'slim') { const w = q.w + 8, t = q.more ? 45 : 31, y0 = clamp(b.y0 - 42, 170, L.H - 240), y1 = clamp(b.y1 + 2, 200, L.H - 210), S = [[[b.x1 + 22, y0, w, t]], [[b.x0 - 22 - w, y0, w, t]], [[b.x1 + 22, y1, w, t]], [[b.x0 - 22 - w, y1, w, t]]]; if (b.x1 - b.x0 > w + 90 && b.y1 - b.y0 > t + 60) S.push([[b.x0 + 30, clamp(b.y1 - t - 16, 200, L.H - 210), w, t]], [[b.x0 + 30, clamp(b.y0 + 8, 170, L.H - 240), w, t]]); return S; }
    const cx = clamp((b.x0 + b.x1) / 2, q.w / 2 + 12, L.W - q.w / 2 - 12), W = q.w + 8, S = [[[cx - q.w1 / 2 - 4, b.y0 - 22, q.w1 + 8, 17], [cx - Math.max(q.w2, q.bar ? 64 : 0) / 2 - 4, b.y1 + 5, Math.max(q.w2, q.bar ? 64 : 0) + 8, h - 17]], [[cx - W / 2, b.y1 + 5, W, h]], [[cx - W / 2, b.y0 - 5 - h, W, h]], [[b.x1 + 8, my - h / 2, W, h]], [[b.x0 - 8 - W, my - h / 2, W, h]]]; if (b.x1 - b.x0 > 2 * W + 60 && b.y1 - b.y0 > h + 60) S.push([[b.x0 + 14, b.y0 + 10, W, h]], [[b.x1 - 14 - W, b.y0 + 10, W, h]], [[b.x0 + 14, b.y1 - 10 - h, W, h]], [[b.x1 - 14 - W, b.y1 - 10 - h, W, h]]); return S;
  }
  // the words are gone because one is about to hit: how many hits it still takes stays, as strokes on a small arc under the nose
  function left(i, P, o, a) { const n = o.hits > 10 ? 1 : Math.max(1, o.hits || 1), f = o.indestructible ? 1 : clamp(o.hp, 0, 1), r = 60, w = 0.62, c = o.indestructible ? C.violet : f > 0.5 ? C.ink : f > 0.25 ? C.amber : C.red; i.group(P.nx, P.ny + r); i.pen(C.soft, 0.30 * a, WLINE).arc(P.nx, P.ny, r, Q - w, Q + w, 1.1); if (f > 0) for (let j = 0; j < n; j++) { const e = 2 * w * f / n, g = n > 1 ? 0.018 : 0; i.pen(c, a, WLINE).arc(P.nx, P.ny, r, Q + w - e * (j + 1) + g, Q + w - e * j - g, 3.2); } i.group(); }
  // the marked target is out of the picture: three open arrows that run to where it is and a full one at their end; when it has just gone they come from further in. c, s: the way there
  function run(i, x, y, c, s, col, t, k) { const at = (u, v) => [x + u * c - v * s, y + u * s + v * c], e = 1 - (1 - k) * (1 - k); i.group(x, y); for (let j = 0; j < 3; j++) { const u = (j * 8 - 17) * e - 26 * (1 - e), q = 0.5 + 0.5 * Math.cos(TAU * (t * 1.5 - j / 3)); i.pen(col, 0.30 + 0.70 * q, { glow: 0.34, fix: true }).poly([...at(u - 6, 10), ...at(u + 3, 0), ...at(u - 6, -10)], 2.2); } i.pen(col, 1, { glow: 0.4, fix: true }).tri(...at(19 * e, 0), ...at(5 * e, 10), ...at(5 * e, -10)); if (k < 1) i.pen(col, 1 - k, WLINE).arc(x, y, 14 + 34 * k, 0, TAU, 1.8); i.group(); }
  // b: the box; q: words(), S: the chosen place out of spots(), j: which it is, a: how far it has faded in
  function lock(i, L, m, b, o, q, S, j, a) {
    const c = o.locked ? C.amber : C.ink, s = (o.locked ? 1 : 0.85) * (o.hidden ? 0.5 : 1), w = o.locked ? 2 : 1.4, n = clamp(Math.min(b.x1 - b.x0, b.y1 - b.y0) * 0.28, 7, 20), f = o.indestructible ? 1 : clamp(o.hp, 0, 1), mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2; if (b.x1 - b.x0 < 260) i.group(mx, my); i.pen(c, s, { glow: 0.3, veil: 0.42, fix: true });
    for (const [x, y, u, v] of [[b.x0, b.y0, 1, 1], [b.x1, b.y0, -1, 1], [b.x0, b.y1, 1, -1], [b.x1, b.y1, -1, -1]]) i.poly([x, y + v * n, x, y, x + u * n, y], w); if (o.locked) for (const [x, y, u, v] of [[mx, b.y0, 0, 1], [mx, b.y1, 0, -1], [b.x0, my, 1, 0], [b.x1, my, -1, 0]]) i.tri(x - 3.2 * v, y - 3.2 * u, x + 3.2 * v, y + 3.2 * u, x + 4.5 * u, y + 4.5 * v); if (o.byHand) i.line(b.x0 - 4, my, b.x0 + 4, my, w).line(b.x1 - 4, my, b.x1 + 4, my, w); if (o.fresh > 0) { const g = 26 * o.fresh, q = Math.min(1, o.fresh * 1.4); i.pen(c, q, WLINE).poly([b.x0 - g, b.y0 - g + 9, b.x0 - g, b.y0 - g, b.x0 - g + 9, b.y0 - g], 1.2).poly([b.x1 + g, b.y1 + g - 9, b.x1 + g, b.y1 + g, b.x1 + g - 9, b.y1 + g], 1.2).poly([b.x1 + g, b.y0 - g + 9, b.x1 + g, b.y0 - g, b.x1 + g - 9, b.y0 - g], 1.2).poly([b.x0 - g, b.y1 + g - 9, b.x0 - g, b.y1 + g, b.x0 - g + 9, b.y1 + g], 1.2); } i.group();
    const bar = (x, y, W) => { if (!q.bar) return; const col = o.indestructible ? C.violet : f > 0.5 ? C.ink : f > 0.25 ? C.amber : C.red, w = W * f, k = o.hits > 1 && o.hits <= 10 && w / o.hits >= 3.4 ? o.hits : 1; i.pen(C.dark, 0.5 * a, { paint: true, fix: true }).box(x, y - 2.5, W, 5); i.pen(col, a, { paint: true, fix: true }); for (let e = 0; e < k; e++) i.box(x + w * e / k + (e ? 0.9 : 0), y - 2.5, w / k - (e ? 0.9 : 0) - (e < k - 1 ? 0.9 : 0), 5); }; if (a < 0.02) return;
    const B = S[0], name = (x, y, al) => { const X = x + (al === 1 ? -1 : al ? 0 : 1) * (o.must && al === 0 ? 14 : 0) + (al === 0.5 && o.must ? 7 : 0); i.pen(o.locked ? '#ffe3b4' : C.ink, a, WTEXT).text(o.name, X, y, M, midO[al * 2]); if (o.must && a > 0.5) heart(i, X - wide(i, o.name, M, midO[0]) * al - 8, y); };
    if (L.look === 'slim') { const inn = j > 3, right = inn || !(j & 1), W = q.w, l = B[0] + 4, y1 = B[1] + 20, e = right ? l : l + W, x0 = right && !inn ? b.x1 : b.x0, y0 = j < 2 ? Math.max(b.y0, y1 + 6) : Math.min(b.y1, y1 + 4); i.group(l + W / 2, y1); i.pen(c, s * a, WLINE).poly([x0, y0, e, y1, right ? l + W : l, y1], 1.2); name(l + 1, y1 - 10, 0); i.pen(c, a, WTEXT).text(q.far, l + W - 1, y1 - 10, M, midO[2]); bar(l, y1 + 6.5, W); if (q.more) i.pen(C.soft, 0.9 * a, WTEXT).text(q.more, l + W - 1, y1 + 18, 10.5, smallO[2]); i.group(); return; }
    const far = (x, y, al) => i.pen(C.ink, 0.95 * a, WTEXT).text(q.t, x, y, 12, midO[al * 2]), W = 64; i.group(B[0] + B[2] / 2, B[1] + B[3] / 2); if (!j) { const x = B[0] + B[2] / 2, E = S[1]; name(x, B[1] + 9, 0.5); i.group(x, E[1] + E[3] / 2); far(x, E[1] + 9, 0.5); bar(x - W / 2, E[1] + 22.5, W); }
    else { const al = j === 3 || j === 5 || j === 7 ? 0 : j === 4 || j === 6 || j === 8 ? 1 : 0.5, x = B[0] + 4 + (B[2] - 8) * al; name(x, B[1] + 10, al); far(x, B[1] + 27, al); bar(x - W * al, B[1] + 41, W); } i.group();
  }

  SF.VisorDraw = { TAGS_SLIM, SLINE, C, WEAPONS, RANGE, COMPASS, still, panel, panes, rim, compass, compassLine, shade, radar, sides, orders, ladder, ring, course, nose, lead, gates, pullUp, danger, threats, hurt, met, lock, words, spots, left, run, TAGS, label, value, large, wide, solid, cells, LINE, TEXT, WLINE, WTEXT, GTEXT, GLINE, PAINT, clamp, wrapD, midO, smallO, bigO, S, M };
})(typeof window !== 'undefined' ? window : globalThis);
