// sf_visor.js — the display of light (T-053, new in the run "everything finer, then space"): four looks of the view from inside, and the display
// from behind the ship in the same family. glass: a bent pane of glass along the lower edge; tactical: a full ring, orders, a scanner, one rail;
// slim: almost nothing; clean: big numbers at the ring; behind: what one needs outside. (The fifth cockpit, OLD CABIN, is sf_cockpit.js.)
// invented: the original shows no cockpit. Drawing and reading only: nothing here changes the simulation or draws SF.rng.
//
//   app.visor = new SF.Visor(); .has(look); .frame(dt, d, s, map)     every rendered frame, after SF.gfx.render, before SF.UI.frame
//   SF.Visor.live                    sf_ui.js calls .overlay(ui, dt, d) for what moves with the picture and draws nothing itself while it is there
//   SF.Visor.layout(look, w, h)      where everything stands (pure; tests/visor_test.js), SF.Visor.feed(m, d, s, dt) the values
//   SF.Visor.preview(canvas, look, t)      a live picture with made-up values, for the menu (sf_visor_show.js)
//
// Three lists of strokes (sf_pen.js): `still` (made once per window size), `panel` (when a shown value changed) and `live` (every picture), all
// on the canvas #sf-visor at the window's own resolution. Instruments: sf_visor_draw.js. Glass and the brightness behind the lines: sf_glass.js. Names: sf_labels.js.
// Units: a layout has its own units, 1280 x 720 at the smallest; k = CSS pixels a unit.
(function (root) {
  'use strict';
  const SF = root.SF, TAU = Math.PI * 2, P24 = 16777216, LOOKS = { glass: 1, clean: 1, tactical: 1, slim: 1 }, D = SF.VisorDraw, C = D.C, T = SF.letters, { clamp, wrapD } = D;
  // when the shields are low: under 32 points as in the original, but never while more than 40 % are left (the bare ship has 32 in all: the first scratch rang the alarm)
  SF.shieldsLow = (n, max) => n < Math.min(32, max * 0.4);
  const smooth = (dt, tau) => 1 - Math.exp(-dt / tau), opt = (n, or) => (SF.uiOptions && SF.uiOptions[n] !== undefined ? SF.uiOptions[n] : or);

  // ---- where everything stands. B: boxes [x, y, w, h] in units; no two of them meet, none is in the middle of the picture. SF.touchDisplay (sf_touch.js): a phone in two hands
  function layout(look, w, h) {
    const S = SF.touchDisplay && SF.touchDisplay(w, h, look), q = Math.min(w / (S ? S.w : 1280), h / (S ? S.h : 720)), k = q > 1 ? Math.pow(q, 0.96) : q, W = w / k, H = h / k, cx = W / 2, cy = H / 2, s = Math.min(cx, 940), l = cx - s, r = cx + s;
    const L = { look, w, h, k, W, H, cx, cy, l, r, B: null, ring: 165, arrow: [310, 206], threat: 122, hit: 146, pullUp: 84, rack: null, radar: null, wingUp: true };
    // what is said stands in one column under the goal: warnings, messages, the radio (the last two one line higher, L.up, while there is no warning). Under the middle: tip, a line of help
    const say = (y) => ({ warn: [cx - 250, y, 500, 22], toast: [cx - 270, y + 25, 540, 22], radio: [cx - 270, y + 48, 540, 16] }); L.up = 25; const top = Object.assign({ nav: [cx - 372, 66, 744, 24], sub: [cx - 270, 92, 540, 18] }, say(113));
    if (look === 'glass') {
      L.radar = { x: l + 92, y: H - 72, r: 52 }; L.rack = { x: cx, y: H - 37, size: 23, gap: 44 };
      L.B = Object.assign({ corner: [l + 30, 20, 210, 46], compass: [cx - 346, 16, 692, 48], fps: [W - 126, 20, 96, 20], radar: [l + 24, H - 138, 136, 134], speed: [cx - 330, H - 56, 200, 42], rack: [cx - 92, H - 56, 184, 46], height: [cx + 130, H - 56, 200, 42], power: [r - 218, H - 128, 194, 120], gain: [cx - 170, H - 104, 340, 38], tip: [cx - 250, H - 134, 500, 24], hunt: [l + 28, H - 160, 132, 14], wing: [l + 24, H - 290, 180, 122] }, top);
    } else if (look === 'clean') {
      L.ring = 222; L.arrow = [Math.min(cx - 60, 480), 214]; L.threat = 128; L.hit = 160; L.radar = { x: 108, y: H - 106, r: 70 }; L.rack = { x: W - 132, y: H - 66, size: 27, gap: 50 };
      L.B = { title: [28, 18, 262, 42], corner: [28, 68, 210, 46], compass: [cx - 200, 14, 400, 48], nav: [cx - 372, 68, 744, 24], sub: [cx - 270, 94, 540, 18], fps: [W - 126, 20, 98, 20], tip: [cx - 250, H - 146, 500, 24], hunt: [36, H - 214, 144, 14], speed: [cx - 372, cy - 50, 116, 84], height: [cx + 256, cy - 50, 116, 84],
        radar: [22, H - 192, 172, 172], arms: [cx - 280, H - 112, 560, 40], power: [cx - 290, H - 58, 580, 34], rack: [W - 246, H - 90, 228, 56], gain: [W - 300, H - 134, 280, 38], wing: [28, H - 350, 180, 122] }; Object.assign(L.B, say(115));
    } else if (look === 'tactical') {
      const f = clamp((W - 40) / 1240, 1, 1.3), a = cx - 620 * f, b = cx + 620 * f, y = H - 64; L.rail = [a, y, b - a, 50]; L.ring = 232; L.arrow = [Math.min(cx - 60, 480), 226]; L.threat = 132; L.hit = 176; L.pullUp = 96; L.wingUp = false; L.rack = { x: cx, y: y + 21, size: 22, gap: 44 };
      const w1 = a + 208 * f, e1 = cx - 104, e2 = cx + 104, r1 = e2 + 176 * f, u = b - 24; L.cuts = [w1, e1, e2, r1]; L.radar = { x: u - 48, y: 74, r: 44 };
      L.B = { mission: [a, 18, 262, 118], tactic: [u - 262 + 24, 18, 262, 112], compass: [cx - 322, 12, 644, 42], nav: [cx - 40, 58, 80, 24], sub: [cx - 270, 86, 540, 4], fps: [b - 100, 136, 100, 16], wing: [a + 8, 148, 190, 122], tip: [cx - 250, H - 140, 500, 24], gain: [cx - 170, H - 110, 340, 38],
        speed: [a + 18, y + 4, 92 * f, 42], height: [a + 18 + 98 * f, y + 4, 84 * f, 42], arms: [w1 + 14, y + 4, e1 - w1 - 26, 42], rack: [cx - 96, y + 2, 192, 46], route: [e2 + 14, y + 4, r1 - e2 - 26, 42], power: [r1 + 14, y + 4, b - r1 - 32, 42] }; Object.assign(L.B, say(91));
    } else if (look === 'slim') {
      L.ring = 160; L.arrow = [300, 200]; L.threat = 116; L.hit = 140; L.radar = { x: 92, y: H - 88, r: 46 }; L.rack = { x: cx, y: H - 64, size: 19, gap: 34 };
      L.B = Object.assign({ corner: [58, 32, 200, 46], compass: [cx - 322, 12, 644, 42], fps: [W - 158, 32, 98, 20], radar: [34, H - 146, 118, 114], speed: [cx - 268, H - 74, 186, 32], rack: [cx - 74, H - 80, 148, 38], height: [cx + 80, H - 74, 186, 32], power: [W - 262, H - 116, 206, 72], arms: [W - 258, H - 160, 198, 34], gain: [cx - 170, H - 126, 340, 38], tip: [cx - 250, H - 156, 500, 24], hunt: [38, H - 166, 112, 14], wing: [40, H - 298, 180, 122] }, top);
    } else {
      L.look = 'behind'; L.ring = 0; L.arrow = [Math.min(cx - 90, 430), 204]; L.threat = 142; L.hit = 172; L.flat = 0.44; L.pullUp = 60; L.radar = { x: 86, y: H - 84, r: 58 }; L.rack = { x: cx, y: H - 63, size: 22, gap: 42 };
      L.B = { corner: [28, 22, 210, 46], compass: [cx - 176, 12, 352, 42], nav: [cx - 372, 56, 744, 24], sub: [cx - 270, 82, 540, 18], fps: [W - 126, 22, 98, 20], radar: [12, H - 158, 148, 146], rack: [cx - 92, H - 83, 184, 42], shield: [cx - 92, H - 26, 184, 10], speed: [cx - 208, H - 58, 100, 44], height: [cx + 108, H - 58, 100, 44], weapon: [W - 220, H - 50, 192, 34], arms: [W - 224, H - 98, 198, 34], gain: [cx - 170, H - 126, 340, 38], tip: [cx - 250, H - 156, 500, 24], hunt: [18, H - 178, 136, 14], wing: [26, H - 310, 180, 122] }; Object.assign(L.B, say(103));
    }
    if (S) S.place(L);
    L.near = [L.threat * 1.5, L.threat];      // (the missiles' arrows stand on a smaller oval than the others)
    return L;
  }
  // is a point (units) clear of the instruments? What only comes now and then counts as clear
  const FLEET = { warn: 1, tip: 1, hunt: 1, gain: 1, toast: 1, radio: 1, sub: 1, wing: 1, fps: 1 }, comes = (L, n) => FLEET[n] || (n === 'arms' && (L.look === 'slim' || L.look === 'behind'));
  function free(L, x, y) { for (const n in L.B) { if (comes(L, n)) continue; const b = L.B[n]; if (x > b[0] - 8 && x < b[0] + b[2] + 8 && y > b[1] - 6 && y < b[1] + b[3] + 6) return false; } return true; }

  // does something stand here that nothing can be seen through (a pane, a row of numbers)? g: so much around it counts too. A target behind it gets the sign of one outside of the picture
  const SOLID = { clean: ['radar', 'arms', 'power', 'rack'], tactical: ['mission', 'tactic'], slim: ['radar', 'speed', 'rack', 'height', 'power'], behind: ['radar', 'speed', 'rack', 'height', 'shield', 'weapon'] }, inBox = (b, x, y, g) => x > b[0] - g && x < b[0] + b[2] + g && y > b[1] - g && y < b[1] + b[3] + g;
  function covered(L, x, y, g) { if (L.look === 'glass') return y > D.rim(L, x) - g; if (L.rail && inBox(L.rail, x, y, g)) return true; for (const n of SOLID[L.look]) if (inBox(L.B[n], x, y, g)) return true; return false; }

  // ---- the values shown: everything from the HUD's data (sf_main.js uiData) and the interpolated ship, smoothed here
  // a mothership about half a world away: the same way to her as before, not every tick the other one. x, y of the copy lie on the side she was seen first; q itself stays true (the map)
  const sides = new WeakMap(), FARWAY = 104;
  function steady(q, s) {
    if (q.kind !== 'mother' || !q.e || !s) return q; let o = sides.get(q.e); if (!o) sides.set(q.e, o = { x: 0, y: 0, q: {} }); const c = Object.assign(o.q, q);
    for (const k of ['x', 'y']) { const d = wrapD(q[k] - s[k]), was = o[k]; if (Math.abs(d) > FARWAY && was && was !== Math.sign(d)) c[k] = s[k] + was * 122; else { o[k] = Math.sign(d); if (Math.abs(d) > 122) c[k] = s[k] + o[k] * 122; } } return c;
  }
  SF.steadyMark = steady;
  const newModel = () => ({ spd: 0, hgt: 0, spdT: 0, hgtT: 0, numT: 0, hdg: 0, deg: '000', sector: '', sh: 0, shMax: 96, shF: 1, shLag: 1, shLv: 0, thr: 0, eng: 0, ctl: 0, hold: false, weapon: -1, sel: 0, W: [0, 0, 0, 0, 0, 0, 0, 0], rack: [0, 0, 0, 0], pop: 0, xp: null,
    lives: null, god: false, pods: 0, mega: 0, fast: 0, score: null, title: '', place: '', goal: '', sub: '', left: '', more: '', timer: 0, nav: null, marks: [], foes: 0, friends: 0, incoming: 0, attackers: 0, contacts: null, jam: false, warn: [], roll: 0, pitch: 0, x: 128, y: 128, z: 0,
    lock: null, aim: null, aimAt: null, good: false, threats: null, award: '', awardBad: false, gain: null, dock: null, docked: false, dead: false, space: false, up: null, wing: null, order: null, radio: null, aid: 0, lost: 0, t: 0, first: true,
    f: { weapon: 0, arms: 0, goal: 0, shield: 0, order: 0 }, need: 0, lean: 0, moves: 0, climbs: 0, glare: 0, room: 0, warnW: 0, radioW: 0, gainW: 0 });
  const brgOf = (dx, dy) => Math.atan2(dx, dy), three = (r) => String(((Math.round(r / TAU * 360) % 360) + 360) % 360).padStart(3, '0');
  function feed(m, d, s, dt) {
    const sh = d.ship, P = sh.perf || {}, first = m.first, e = (tau) => (first ? 1 : dt <= 0 ? 0 : smooth(dt, tau)); m.t += dt; m.space = !!(d.space || (d.world && d.world.space));
    const v0 = m.spd, h0 = m.hgt; m.spd += (Math.abs(sh.speed) / 4096 * 25 - m.spd) * e(0.12); let g = 0; if (!m.space) try { g = sh.groundCells(); } catch (x) { g = 0; }
    m.hgt += (Math.max(0, s.z - g) - m.hgt) * e(0.10); m.x = s.x; m.y = s.y; m.z = s.z; if (first || (m.numT -= dt) <= 0) { m.numT = 0.1; m.spdT = m.spd; m.hgtT = m.hgt; }      // (ten times a second: figures one can read)
    m.hdg = SF.rotToRad(s.h) + Math.PI; m.deg = three(m.hdg); m.sector = SF.UI ? SF.UI.sectorOf(s.x, s.y) : '';
    m.roll = SF.rotToRad(SF.rotDelta(Math.round(s.r) & SF.ROT_LIMIT)); m.pitch = SF.rotToRad(SF.rotDelta(Math.round(s.pi) & SF.ROT_LIMIT));
    const sh0 = m.sh; m.sh = Math.max(0, Math.round(sh.shields)); m.shMax = Math.max(1, sh.maxShields || 96); const f = clamp(m.sh / m.shMax, 0, 1); m.shF += (f - m.shF) * e(0.07); m.shLag = Math.max(f, m.shLag - dt * 0.35); if (first) m.shLag = f; m.shLv = P.shields | 0; m.low = !!SF.shieldsLow(m.sh, m.shMax); if (!first && m.sh > sh0 + 2) m.f.shield = 1;
    m.thr += (clamp((sh.thrust_control || 0) / 1024, 0, 1) - m.thr) * e(0.06); m.eng = P.engine | 0; m.ctl = P.control | 0; m.hold = !!d.thrustLock;
    if (m.weapon !== (d.weapon | 0)) { m.weapon = d.weapon | 0; if (!first) m.f.weapon = m.f.arms = 1; } m.sel = first || m.f.weapon < 0.45 ? m.weapon : m.sel + (m.weapon - m.sel) * e(0.035); const U = P.weapons || []; for (let i = 0; i < 8; i++) m.W[i] = U[i] | 0;
    for (let i = 0; i < 4; i++) m.rack[i] = d.rack ? d.rack[i] | 0 : 0; m.pop = clamp((16 - (d.pickupCount | 0)) / 16, 0, 1); m.xp = d.xp && d.xp.length ? d.xp : null;
    m.lives = d.lives == null ? null : d.lives | 0; m.god = !!d.god; m.pods = d.pods | 0; m.mega = Math.ceil((d.megaShip | 0) * 1.28); m.fast = d.fastCrystals | 0; m.dead = !!d.dead;      // (the megaship's count falls every 32nd frame)
    m.score = d.score == null ? null : Math.max(0, Math.round(d.score)); m.title = d.title || String(d.mapName || '').replace(/_/g, ' '); m.place = d.place || '';
    const M = d.mission, goal = (M && M.text) || '', sub = (M && M.sub) || ''; if (goal !== m.goal || sub !== m.sub) { if (goal !== m.goal && !first) m.f.goal = 1; m.goal = goal; m.sub = sub; m.left = ''; const more = []; for (const q of sub.split('  \u00b7  ')) if (!m.left && /^\d+ LEFT$/.test(q)) m.left = q; else if (q) more.push(q); m.more = more.join('  \u00b7  '); }
    m.timer = M && M.timer > 0 ? Math.round(M.timer * 1.28) : 0; m.jam = !!(M && M.scannerBust); m.jammer = !/SCANNER DEAD/.test(sub); m.jamAt = m.jam && m.jammer && d.jammer || ''; m.dock = (M && M.approach) || null; const off = !!(m.dock && m.dock.text === 'FLY TO HER'); if (off) m.more = m.more.replace('ENTER THE BAY FROM BEHIND', 'FLY TO HER'); m.docked = !!(M && M.docked); m.aid = d.aid ? d.aid.step || 1 : 0;
    m.contacts = d.air || null; m.threats = d.threats || null; m.incoming = d.incoming | 0; m.attackers = d.attackers | 0; m.wing = d.wing && d.wing.length ? d.wing : null; m.order = d.order ? (d.order.name == null ? { name: String(d.order).toUpperCase() } : d.order) : null; m.radio = d.radio || null; { const j = (m.order && m.order.just) || ''; if (j && j !== m.just) m.f.order = 1; m.just = j; }
    m.foes = m.friends = 0; for (const q of m.contacts || []) { if (q.kind === 'chute' || q.kind === 'missile') continue; if (q.friend) m.friends++; else m.foes++; }
    // (the world is round: half way round her arrow jumped from the left to the right, in T/1 in the first ten seconds. She stays on her side until the other way is clearly shorter)
    // where to: the mothership when she waits, else the nearest target, else the nearest enemy (looked for five times a second)
    if (first || (m.navT = (m.navT || 0) - dt) <= 0) {
      m.navT = 0.2; let best = null, bd = 1e9, name = ''; m.marks.length = 0; const take = (q, n) => { if (q.dist < bd) { bd = q.dist; best = q; name = n; } };
      if (M && M.marks) { const home = M.marks.some((q) => q.kind === 'mother' && q.hot); for (const w of M.marks) { w.hostile = /HOSTILE/.test(w.label || ''); const q = steady(w, s); if (m.marks.length < 14) m.marks.push(q); if (home ? q.kind === 'mother' && q.hot : q.kind === 'target') take(q, q.kind === 'mother' ? 'MOTHERSHIP' : (BIG.exec(q.label || '') || ['TARGET'])[0]); } }
      for (const any of [false, true]) if (!best && (M || !any)) for (const q of m.contacts || []) if (!q.friend && q.kind !== 'chute' && q.kind !== 'missile' && (q.must || any)) take(q, SF.craftName ? SF.craftName(q) : 'ENEMY');      // (what is on the list first: the satellites of M/6 are not)
      m.nav = best ? { q: best, name, dist: bd, sector: SF.UI ? SF.UI.sectorOf(best.x, best.y) : '' } : null;
    }
    if (m.nav) { m.nav.brg = brgOf(wrapD(m.nav.q.x - s.x), wrapD(m.nav.q.y - s.y)); m.nav.deg = three(m.nav.brg); }
    // in space nothing is under us: instead of the height it says how much higher (+) or lower (-) the thing is where we have to go
    { const a = d.space && d.space.above, q = d.mark || (m.nav && m.nav.q), up = !m.space ? null : a != null ? -a : q ? wrapD(q.z - s.z) : null; m.up = up == null ? null : m.up == null || first ? up : m.up + (up - m.up) * e(0.10); }
    // what matters now, the worst first; three at most
    const w = m.warn, dmg = (sh.damage | 0) & 127; w.length = 0; if (m.incoming > 0) { w.push(['INCOMING ' + m.incoming, 2]); m.lost = 0; } else if ((m.lost -= dt) > 0) w.push(['MISSILE LOST YOU', 0]); if (m.low && !m.dead) w.push(['SHIELDS LOW', 2]); if (dmg) w.push(['DAMAGE ' + String((SF.DAMAGE_NAMES || [])[dmg] || dmg).toUpperCase(), 2]);
    if ((sh.damage | 0) & 256) w.push(['HILL BOUNCE', 1]); if (m.dock && m.dock.text && !m.dock.done && !off) w.push([m.dock.text.replace(/  \u00b7  .*/, ''), 0]); if (m.mega > 0) w.push(['MEGASHIP ' + m.mega, 0]); if (m.fast > 0) w.push(['FAST CRYSTALS ' + m.fast, 0]); if (!m.space && sh.z > 100) w.push(['CEILING', 1]); if (d.space && d.space.edge) w.push(['FIELD ENDS IN ' + Math.ceil(d.space.edge.far), 1]); if (d.beam) w.push(['BEAM', 0]); if (w.length > 3) w.length = 3; if (m.dead) w.length = 0;      // (a wreck needs no warning)
    // how much the lines in the middle matter now: quickly up, slowly down
    const up = (n, v) => { m[n] += (v - m[n]) * (first ? 1 : dt <= 0 ? 0 : smooth(dt, v > m[n] ? 0.12 : 0.9)); }, dts = Math.max(dt, 0.004);
    up('lean', clamp(Math.max((Math.abs(m.roll) - 0.22) / 0.5, (Math.abs(m.pitch) - 0.10) / 0.3), 0, 1)); up('moves', first ? 0 : clamp(Math.abs(m.spd - v0) / dts / 2.5, 0, 1)); up('climbs', first ? 0 : clamp(Math.max(Math.abs(m.hgt - h0) / dts / 4, m.space ? 0 : 1 - m.hgt / 3), 0, 1));
    up('need', clamp(Math.max(d.pullUp || (d.space && d.space.danger) ? 1 : 0, m.dock && !m.dock.done ? 0.9 : 0, d.lock || (d.mark && d.mark.locked) ? 0.7 : 0, m.near || 0, m.incoming ? 0.6 : 0, m.f.goal * 0.5, m.lean * 0.55), 0, 1)); m.room += ((m.warn.length ? 1 : 0) - m.room) * (first ? 1 : smooth(dt, 0.07)); for (const n in m.f) m.f[n] = Math.max(0, m.f[n] - dt / (n === 'goal' ? 4 : n === 'arms' ? 2.4 : n === 'order' ? 1.6 : 0.45)); m.first = false; return m;
  }

  // ---- glass: the mask sf_glass.js reads. red = glass, green = 0 at the rim to 1 further in, blue = deeper places
  function mask(L, dpr) {
    const P = D.panes(L); if (!P.length) return null; const s = Math.min(1, 1920 / (L.w * dpr)) * dpr, cv = root.document.createElement('canvas'); cv.width = Math.max(1, Math.round(L.w * s)); cv.height = Math.max(1, Math.round(L.h * s)); const x = cv.getContext('2d'), k = s * L.k, rects = []; x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height); x.setTransform(k, 0, 0, k, 0, 0); x.lineJoin = 'round';
    for (const p of P) {
      x.save(); x.beginPath(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < p.length; i += 2) { if (i) x.lineTo(p[i], p[i + 1]); else x.moveTo(p[i], p[i + 1]); x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); } x.closePath(); x.fillStyle = 'rgb(255,255,0)'; x.fill(); x.clip(); const deep = L.look === 'glass' ? 20 : 9, n = 14; for (let j = n; j > 0; j--) { x.strokeStyle = 'rgb(255,' + Math.round(255 * (j - 0.5) / n) + ',0)'; x.lineWidth = 2 * deep * j / n; x.stroke(); }
      const r = L.radar; if (r.x > x0 && r.x < x1 && r.y > y0 && r.y < y1) { const g = x.createRadialGradient(r.x, r.y, r.r * 0.7, r.x, r.y, r.r * 1.05); g.addColorStop(0, 'rgb(0,0,150)'); g.addColorStop(1, 'rgb(0,0,0)'); x.globalCompositeOperation = 'lighter'; x.fillStyle = g; x.beginPath(); x.arc(r.x, r.y, r.r * 1.05, 0, TAU); x.fill(); } x.restore(); rects.push([x0 / L.W, y0 / L.H - 0.002, (x1 - x0) / L.W, (y1 - y0) / L.H + 0.012]);
    }
    return { cv, rects };
  }
  // the eight crystals side by side, for the pen
  let gems = null; function gemRow() { if (gems || !SF.drawGem) return gems; const c = root.document.createElement('canvas'); c.width = 128 * 8; c.height = 128; const x = c.getContext('2d'); for (let i = 0; i < 8; i++) SF.drawGem(x, i + 1, 64 + 128 * i, 64, 116); return (gems = c); }

  class Visor {
    constructor() {
      const doc = root.document; this.look = null; this.L = null; this.m = newModel(); this.t = 0; this.sig = ''; this.P = { nx: 0, ny: 0, hx: 0, hz: -1, lean: 0, proj: null, point: null }; this.still = new SF.Ink(900); this.panel = new SF.Ink(2400); this.live2 = new SF.Ink(2400); this.lists = [this.still, this.panel, this.live2]; this.live2.judge = (x, y) => this.dark(x, y); this.D0 = []; this.D1 = [];
      this.on = 0; this.leave = 0; this.hit = 0; this.move = [0, 0]; this.names = new SF.Labels(); this.items = []; this.said = {}; this.roof = 0; this.hurts = []; this.toast = null; this.level = null; this.u = { on: 1, move: this.move, bend: 0, hit: 0, seed: 0, soft: [5, 6], time: 0, lum: null, map: null };
      this.cv = doc.createElement('canvas'); this.cv.id = 'sf-visor'; (doc.body || doc.documentElement).appendChild(this.cv); this.pen = null; this.glass = SF.Glass ? new SF.Glass() : null; if (T.load) T.load(doc); Visor.live = this;
    }
    has(look) { return typeof look === 'string' && Object.prototype.hasOwnProperty.call(LOOKS, look); }
    // which display now: the look inside, the one from behind, or none (the old HUD, the map, the menu)
    pick(d) {
      if (!d || !d.ship || d.hidden || (SF.app && SF.app.ui && SF.app.ui.mapOpen)) return null; if (this.has(d.look)) { this.cabin = false; return d.look; } if (!d.dead) this.cabin = !!d.cockpit; return opt('newHud', false) && !this.cabin ? 'behind' : null;
    }
    frame(dt, d, s, map) {
      if (Visor.take) Visor.take(SF.app);      // the page COCKPIT wants the game's picture behind its looks (sf_visor_show.js)
      const w = root.innerWidth, h = root.innerHeight, dpr = Math.min(2, root.devicePixelRatio || 1); let look = this.pick(d);
      // going out or changing the look: what is there runs back to the middle first, then the new one draws itself
      if (look !== this.look) { if (this.look && look && dt > 0 && this.leave <= 0 && !this.gone && !this.m.intro) { this.leave = 1; this.gone = true; if (this.look !== 'behind' && look === 'behind') this.play('glass.off'); } if (this.leave > 0 && look && dt > 0) { this.leave -= dt / 0.13; if (this.leave > 0) look = this.look; } } else this.leave = 0;
      if (look !== this.look) { const c = root.document.body.classList, was = this.look; if (was) c.remove('sf-look-' + was); if (look) c.add('sf-look-' + look); c.toggle('sf-visor', !!look); if (!was) this.m = newModel(); this.look = look; this.L = null; this.leave = 0; this.gone = false; this.on = 0; this.names.clear(); if (look && look !== 'behind') this.play('glass.on'); }
      if (!look) return; if (!this.pen) { this.pen = new SF.Pen(this.cv); const g = gemRow(); if (g) this.pen.setGems(g); }
      const m = this.m, h0 = m.hdg, p0 = m.pitch, first = m.first, film = m.intro; feed(m, d, s, dt); m.intro = d.status === 'zoomin'; if (film && !m.intro) { this.on = 0; this.sig = ''; } if (D.sides(opt('sides', false))) this.kind = -1; if (!this.L || this.L.w !== w || this.L.h !== h || this.dpr !== dpr) this.place(look, w, h, dpr); else if (this.kind !== +m.docked + 2 * m.space) this.base(); this.map = map || null; if (dt <= 0) { if (this.on < 1) this.on = 1; } else this.on = Math.min(1, this.on + dt / 0.55);
      // the head comes a breath behind the ship: everything on the glass gives way a little and comes back
      const calm = !!opt('calmFx', false); if (!first && dt > 0) { let a = m.hdg - h0; a -= TAU * Math.floor((a + Math.PI) / TAU); const k = smooth(dt, 0.14), q = calm ? 0 : look === 'behind' ? 1.6 : 3.4, cap = 5; this.move[0] += (clamp(-a / dt * q, -cap, cap) * L_k(this) - this.move[0]) * k; this.move[1] += (clamp((m.pitch - p0) / dt * q, -cap, cap) * L_k(this) - this.move[1]) * k; }
      if ((this.t -= dt) <= 0 || m.f.weapon > 0 || dt <= 0) { this.t = 0.05; this.draw(); } this.light(dt);
    }
    play(id) { const a = SF.app && SF.app.audio, st = SF.app && SF.app.mode; if (a && a.play && st === 'flight' && !SF.app.attract) a.play(id); }
    // the glass and the brightness behind the lines, in the picture's own context
    light(dt) {
      const app = SF.app, r = app && app.renderer, G = this.glass, g = SF.gfx; if (!r || !G || !this.pen.gl || !g || root.document.body.classList.contains('sf-photo')) return; const id = g.quality ? g.quality.id : 'high', cam = app.persp, sun = this.sun || (this.sun = [0.5, 0, 0]); let to = 0;
      if (g.U && g.U.uSun1Dir && cam) { const v = g.U.uSun1Dir.value, e = cam.matrixWorldInverse.elements, z = e[2] * v.x + e[6] * v.y + e[10] * v.z, x = e[0] * v.x + e[4] * v.y + e[8] * v.z; if (z < -0.05) sun[0] = 0.5 + 0.5 * x * cam.projectionMatrix.elements[0] / -z; to = z < -0.05 && g.sunClear !== false && !this.m.space ? clamp(-z * 1.6 - 0.2, 0, 1) * clamp(2 - Math.abs(sun[0] - 0.5) * 2.4, 0, 1) : 0; } sun[2] += (to - sun[2]) * smooth(dt || 0.016, 0.25);
      G.frame(r, { dt: dt || 0.016, panes: this.look === 'glass' || this.look === 'tactical', q: id === 'low' ? 0 : id === 'ultra' ? 2 : 1, a: clamp((this.leave > 0 ? this.leave : this.on) * 1.6 - 0.15, 0, 1), sun, time: this.m.t, move: [this.move[0] / this.cv.width, this.move[1] / this.cv.height] }); this.u.lum = G.lum; this.u.under = G.tint ? this.under || (this.under = (gl, born, w, h) => G.under(gl, born, w, h)) : null;
    }
    place(look, w, h, dpr) {
      const L = this.L = layout(look, w, h); this.dpr = dpr; for (const l of this.lists) l.weigh(L.k * dpr); this.sig = ''; this.t = 0; this.pen.size(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))); this.base(); this.u.soft[0] = 4.6 * L.k * dpr; this.u.soft[1] = 5.5 * L.k * dpr; if (this.glass) { const g = mask(L, dpr); this.glass.shape(g && g.cv, g && g.rects); }
      // for the few things that stay in the page: the frame rate, the first help line (sf_visor.css)
      const S = root.document.documentElement.style, B = L.B, set = (n, v) => S.setProperty('--sfv-' + n, v); set('k', L.k.toFixed(4)); set('ly', ((L.H - B.tip[1] - B.tip[3]) * L.k).toFixed(1) + 'px'); set('fx', ((L.W - B.fps[0] - B.fps[2]) * L.k).toFixed(1) + 'px'); set('fy', (B.fps[1] * L.k).toFixed(1) + 'px');
    }
    base() { const i = this.still.start(this.L.k * this.dpr), m = this.m; this.kind = +m.docked + 2 * m.space; this.sig = ''; D.still[this.L.look](i, this.L, m); if (!m.docked) D.compassLine(i, this.L); }
    // the numbers: only when one that is shown has changed
    draw() {
      const m = this.m, L = this.L, n = m.nav, g = m.gain, q = [m.spdT.toFixed(1), m.hgtT.toFixed(1), m.goal && (m.nav || L.look !== 'tactical') ? 0 : m.deg, m.sector, m.jamAt, m.sh, m.shMax, Math.round(m.shF * 120), Math.round(m.shLag * 120), m.shLv, Math.round(m.thr * 100), m.eng, m.hold, m.weapon, m.W.join(), m.rack.join(), m.pop, m.xp && m.xp.map((e) => e.level + '/' + e.have + '/' + e.need).join(), m.lives, m.god, m.pods, m.score, m.title, m.place, m.goal, m.sub, m.timer, n && n.name + n.sector + Math.round(n.dist), m.foes, m.friends, m.incoming, m.attackers, m.jam && (m.t * 8 | 0),
        m.award, m.awardBad, m.big, g && g.name + g.have + g.text, m.warn.join(), m.blink && (m.t * 6 | 0) & 1, m.dock && m.dock.text, m.docked, m.aid, m.dead, m.space && Math.round((m.up || 0)) + (m.up == null ? 'x' : ''), m.order && m.order.name + m.order.hold, m.wing && m.wing.map((e) => e.name + e.doing + Math.round((e.hp == null ? 1 : e.hp) * 40)).join(), m.radio && m.radio.text + Math.round((m.radio.k == null ? 1 : m.radio.k) * 10), Math.round(m.f.weapon * 30), Math.round(Math.min(m.f.arms, 0.4) * 25), Math.round(m.f.order * 10), Math.round(m.f.goal * 12), Math.round(m.glare * 8), Math.round(m.room * 12)].join('|');
      if (q === this.sig) return; this.sig = q; D.panel[L.look](this.panel.start(L.k * this.dpr), L, m);
    }

    // sf_ui.js, every picture: what lies on the world. ui: the nose mark's place (_retX, _retY), hits, guns that fire, crystals on their way
    overlay(ui, dt, d) { this.ui = ui;
      const L = this.L, m = this.m, P = this.P, cam = d.camera, i = this.live2.start(L.k * this.dpr), u = this.u; if (!L) return; { const o = this.D0; this.D0 = this.D1; this.D1 = o; o.length = 0; } P.nx = ui._retX; P.ny = ui._retY; const aw = ui._awardT > 0 ? ui.elRackAward._t || '' : ''; m.award = aw; m.awardBad = /^REFUSED|TRAP/.test(aw); m.blink = ui._blinkT > 0; m.gain = ui._gainT > 0 ? ui._gainV || null : null; m.big = !!this.level;
      const lines = clamp(+opt('lines', 0.5) || 0.5, 0.2, 1), st = Math.min(1, lines * (0.62 + 0.58 * m.need)) * (1 - 0.5 * ((SF.app && SF.app.eyes) || 0)), o = this.target(ui, dt, d); m.aim = o; m.lock = o && o.locked ? o : null; m.good = !!(o && o.lead && o.lead.good); this.events(ui, dt, d);
      if (cam) {
        const E = cam.matrixWorldInverse.elements, pr = cam.projectionMatrix.elements, f = d.shipForward, l = f ? Math.hypot(f.x, f.z) : 0; if (l > 0.06) { P.hx = f.x / l; P.hz = f.z / l; } P.E = E; P.p0 = pr[0]; P.p5 = pr[5]; P.W = L.W; P.H = L.H; P.rx = d.refX; P.ry = d.refY;
        const dir = P.dir || (P.dir = (X, Y, Z, w, q) => { const e = P.E, vz = e[2] * X + e[6] * Y + e[10] * Z + e[14] * w; if (vz > -1e-3) return null; const vx = e[0] * X + e[4] * Y + e[8] * Z + e[12] * w, vy = e[1] * X + e[5] * Y + e[9] * Z + e[13] * w; q.x = (vx * P.p0 / -vz * 0.5 + 0.5) * P.W; q.y = (-vy * P.p5 / -vz * 0.5 + 0.5) * P.H; return q; });
        P.proj = P.proj || ((X, Y, Z, q) => dir(X, Y, Z, 0, q)); P.point = P.point || ((mx, my, mz, q) => dir(SF.sx(SF.unwrapNear(mx, P.rx)), SF.sy(mz), SF.sz(SF.unwrapNear(my, P.ry)), 1, q)); const cw = cam.matrixWorld.elements; P.lean = Math.atan2(cw[1], cw[5]);      // the picture's own lean (half the ship's with CALM HORIZON)
      }
      // where the nose is when the eyes are somewhere else: out of the picture the lines go with it, and an arrow says where it is
      const f = d.shipForward, sp = d.shipPos; this.away = null; if (cam && f && sp) { const X = sp.x + f.x * 320, Y = sp.y + f.y * 320, Z = sp.z + f.z * 320, q = P.dir(X, Y, Z, 1, this.pn || (this.pn = { x: 0, y: 0 })); if (!q || q.x < -20 || q.x > L.W + 20 || q.y < -20 || q.y > L.H + 20) { const e = P.E, vx = e[0] * X + e[4] * Y + e[8] * Z + e[12], vy = e[1] * X + e[5] * Y + e[9] * Z + e[13], l = Math.hypot(vx, vy) || 1; this.away = [vx / l, -vy / l]; if (!q) { P.nx = L.cx + vx / l * L.W * 2; P.ny = L.cy - vy / l * L.W * 2; } } }
      if (d.rear) this.away = null;                         // looking behind: everybody knows where the nose is
      const intro = m.intro, fly = !m.docked && !m.dead && !intro; if (intro) { this.film(i, dt, d); return; } if (!m.docked) { this.shade(dt); { const a = this.leave > 0 ? this.leave : this.on; D.shade(i, L, (0.26 + 0.74 * m.glare) * a * a); }      // (it comes and goes with the letters on it)
      D.compass(i, L, m); D.radar(i, L, m); }
      m.aimAt = null; if (d.aim && cam) { const a = P.point ? P.dir(d.aim.x, d.aim.y, d.aim.z, 1, this.pa || (this.pa = { x: 0, y: 0, l: 0 })) : null; if (a) { a.x = clamp(a.x, 20, L.W - 20); a.y = clamp(a.y, 20, L.H - 20); a.l = Math.hypot(a.x - P.nx, a.y - P.ny); m.aimAt = a; } }
      this.places(i, d); if (cam && !((this.title || 0) > 0.3)) this.world(i, ui, dt, d, o);      // (the signs come when the title goes)
     
      if (fly && cam) { if (L.look !== 'behind') { P.pull = !!d.pullUp; P.taken = P.taken || ((x, y, w, h) => this.taken(x, y, w, h)); i.room(P.taken); if (!m.space) D.ladder(i, L, m, P, st); D.ring(i, L, m, P, st); i.room(null); D.course(i, L, m, P, st); } D.gates(i, L, m, P); if (!this.away) D.nose(i, L, m, P, st); this.impact(i, d, P); if (d.pullUp && opt('pullUpWarn', true)) D.pullUp(i, L, m, P, d.pullUp.tti); this.danger(i, d, dt); }
      if (fly && this.met) { const k = this.met; D.met(i, P, k.t / k.max, k.kill); if ((k.t -= dt) <= 0) this.met = null; }
      this.words(i, ui, dt, d); this.fly(i, ui, dt); const calm = !!opt('calmFx', false); this.hit = Math.max(0, this.hit - dt / 0.30); u.hit = calm || L.look === 'behind' ? 0 : Math.pow(this.hit, 1.5) * 0.9; u.seed = Math.floor(m.t * 24) % 97; u.on = this.leave > 0 ? this.leave * 0.8 : 1 - Math.pow(1 - this.on, 1.7); u.time = m.t; u.dt = dt;
      const r = L.radar, kk = L.k * this.dpr; if (this.map && !m.jam && !m.docked && !m.space && (L.look === 'clean' || L.look === 'behind')) { const M = u.map || (u.map = {}); M.canvas = this.map; M.at = SF.app && SF.app.minimap ? SF.app.minimap.at : 0; M.x = r.x * kk + this.move[0]; M.y = r.y * kk + this.move[1]; M.r = (r.r - 1) * kk; M.turn = -m.hdg; M.mx = m.x; M.my = 255 - m.y; M.range = D.RANGE * r.r / (r.r - 4); M.a = 0.80 * clamp(u.on * 2 - 1, 0, 1); } else if (u.map) u.map.a = 0;
      this.pen.draw(this.lists, u);
    }
    // light or ink for a sign at x, y (px) of the moving list: the brightness there, and what was said about the sign that stood nearest to it a picture ago
    dark(x, y, thin) {
      const q = this.u.lum, v = q && q.v; if (!v) return false; const X = clamp(x / this.pen.w * q.w - 0.5, 0, q.w - 1.001), Y = clamp(y / this.pen.h * q.h - 0.5, 0, q.h - 1.001), a = X | 0, b = Y | 0, f = X - a, g = Y - b, j = b * q.w + a, l = q.h > 1 ? (v[j] * (1 - f) + v[j + 1] * f) * (1 - g) + (v[j + q.w] * (1 - f) + v[j + q.w + 1] * f) * g : v[0];
      const O = this.D0, N = this.D1; let best = 1600, was = -1; for (let i = 0; i < O.length; i += 3) { const e = O[i] - x, h = O[i + 1] - y, d = e * e + h * h; if (d < best) { best = d; was = O[i + 2]; if (d < 9) break; } } const k = l + (thin ? 22 : 0) > (was < 0 ? 172 : was ? 156 : 188) ? 1 : 0; N.push(x, y, k); return k === 1;
    }
    // how bright what shines behind compass and goal line is: the brightest points of every place there, half of their mean and half of the brightest quarter
    shade(dt) {
      const m = this.m, L = this.L, q = this.glass && this.glass.lum, v = q && q.m; if (!v) return; if (this.lit && (this.litT = (this.litT || 0) + (dt || 0.016)) < 0.12) return; dt = this.litT || dt; this.litT = 0; const n = L.B.nav, x0 = Math.floor((L.cx - 330) / L.W * q.w), x1 = Math.ceil((L.cx + 330) / L.W * q.w), y1 = Math.max(2, Math.ceil((L.look === 'tactical' ? 60 : n[1] + 26) / L.H * q.h)), H = this.hist || (this.hist = []); H.length = 0; for (let y = 0; y < y1; y++) for (let x = Math.max(0, x0); x < Math.min(q.w, x1); x++) H.push(v[y * q.w + x]); H.sort((a, b) => b - a); let s = 0, t = 0; const k = Math.max(1, H.length >> 2); for (let j = 0; j < H.length; j++) { s += H[j]; if (j < k) t += H[j]; } const b = (s / H.length + t / k) / 510, to = clamp((b - 0.27) / 0.24, 0, 1); m.glare += (to * to * (3 - 2 * to) - m.glare) * (this.lit ? smooth(dt || 0.016, 0.6) : 1); this.lit = true;
    }
    // what is marked: the pilot's own mark (d.mark), else the weapon's lock (d.lock), in one shape
    target(ui, dt, d) {
      const k = d.mark, q = d.lock; if (!k && !q) { this.markId = null; ui._lockBox = null; return null; } const o = this.o || (this.o = {}); let id;
      if (k) { id = k.e || (k.cell != null ? 'c' + k.cell : k.name); const R = clamp(k.r || 0.5, 0.4, 5), info = opt('targetInfo', false); Object.assign(o, { x: k.x, y: k.y, z: k.z - R * 0.5, top: k.z + R * 0.5, hw: R * SF.CELL * 0.75, name: k.name || 'TARGET', dist: k.dist, hp: info || k.hp < 1 ? k.hp : null, hits: info ? k.hits : 0, locked: !!k.locked, lead: k.lead || null, indestructible: false, enemy: k.enemy !== false, must: !!k.must, hidden: !!k.hidden, byHand: !!k.byHand, e: k.e, hull: k.cell != null && k.hull || null, base: k.base }); }
      else { id = q.id; Object.assign(o, { x: q.x, y: q.y, z: q.z, top: q.top, hw: q.hw, name: q.name || 'OBJECT', dist: q.dist, hp: opt('targetInfo', false) && q.maxHp > 0 ? q.hp / q.maxHp : null, hits: opt('targetInfo', false) ? q.hitsLeft : 0, locked: true, lead: null, indestructible: !!q.indestructible, enemy: true, must: false, hidden: false, byHand: false, e: q.id, hull: null }); }
      if (id !== this.markId || (o.locked && !this.wasLocked)) { if (id !== this.markId) ui._lockBox = null; this.markId = id; this.fresh = 1; } this.wasLocked = o.locked; this.fresh = Math.max(0, (this.fresh || 0) - dt / 0.35); o.fresh = this.fresh * this.fresh; o.id = id; return o;
    }
    events(ui, dt, d) {
      const m = this.m, E = d.events, H = this.hurts; if (E) for (const e of E) { if (e.t === 'hurt') { H.push({ a: (e.dir || 0) * Math.PI / 180, t: 0.9, big: clamp(e.power == null ? 0.5 : e.power, 0, 1) }); this.hit = 1; } else if (e.t === 'hit' || e.t === 'kill') { if (e.t === 'kill' || !this.met || !this.met.kill) this.met = { t: e.t === 'kill' ? 0.45 : 0.2, max: e.t === 'kill' ? 0.45 : 0.2, kill: e.t === 'kill' }; if (e.t === 'kill' && e.name) this.down = { text: String(e.name).toUpperCase() + ' DOWN', t: 1.8 }; } else if (e.t === 'lost') { if (!e.left) m.lost = 1.2; } else if (e.t === 'near') this.near = { a: (e.dir || 0) * Math.PI / 180, t: 0.3 }; }
      else { if (ui._hitArcs.length) for (const q of ui._hitArcs) if (!q.seen) { q.seen = true; H.push({ x: q.x, y: q.y, t: 0.9, big: clamp(q.mag, 0, 1) }); } if (ui._hitT > 0.34 && this.hitAt !== ui._hitT) this.hit = 1; this.hitAt = ui._hitT; if (ui._hitMarkT > 0 && (!this.met || (ui._hitMarkKill && !this.met.kill))) this.met = { t: ui._hitMarkKill ? 0.45 : 0.2, max: ui._hitMarkKill ? 0.45 : 0.2, kill: ui._hitMarkKill }; ui._hitMarkT = Math.max(0, ui._hitMarkT - dt); if (ui._hitMarkT <= 0) ui._hitMarkKill = false; }
      ui._hitArcs.length = 0; if (ui._hitT > 0) ui._hitT -= dt; let n = 0; const show = opt('hitDirection', true) || E; for (const q of H) { if ((q.t -= dt) <= 0) continue; H[n++] = q; if (show) D.hurt(this.live2, this.L, this.P, q.a == null ? Math.atan2(wrapD(q.x - m.x), wrapD(q.y - m.y)) - m.hdg : q.a, clamp(q.t / 0.6, 0, 1), q.big); } H.length = n;
    }
    // laser and bomb sights (option IMPACT POINT)
    impact(i, d, P) {
      const I = d.impact, q = this.pi || (this.pi = { x: 0, y: 0 }), L = this.L; if (!I || !opt('impactPipper', false)) return; if (I.laser && P.point(I.laser.x, I.laser.y, I.laser.z, q)) i.pen(I.laser.kind === 'object' ? C.amber : C.ink, 0.85, D.WLINE).disc(q.x, q.y, 1.8).arc(q.x, q.y, I.laser.kind === 'object' ? 7 : 5, 0, TAU, 1.2);
      if (I.bomb && P.point(I.bomb.x, I.bomb.y, I.bomb.z, q) && q.x > 0 && q.x < L.W) { const n = 9; i.pen(C.amber, 0.8, D.WLINE); for (let j = 0; j < n; j += 2) { const a = (j + 2) / (n + 2), b = (j + 3) / (n + 2); i.line(P.nx + (q.x - P.nx) * a, P.ny + (q.y - P.ny) * a, P.nx + (q.x - P.nx) * b, P.ny + (q.y - P.ny) * b, 1.1); } i.pen(C.amber, 1, D.WLINE).arc(q.x, q.y, 14, 0, TAU, 1.7, 7.5).line(q.x - 5, q.y, q.x + 5, q.y, 1.4).line(q.x, q.y - 4, q.x, q.y + 4, 1.4); }
    }

    // ---- signs and names in the world -----------------------------------------------------------------------------------------------------
    // what no name may lie on in this picture: the instruments, what is shown just now, the missiles' signs, the nose
    places(i, d) {
      const L = this.L, m = this.m, B = L.B, P = this.P, K = this.blocks || (this.blocks = []), n = m.incoming + m.attackers; K.length = 0; this.tag = null; const TX = this.texts || (this.texts = []); TX.length = 0; for (const b in B) if (!comes(L, b)) K.push(B[b]); if (L.look === 'glass') K.push([L.l, L.H - 62, L.r - L.l, 62]);      // (GLASS: the whole pane)
     
      const up = L.up * (1 - m.room); let low = 0; const say = (n, w, dy, on) => { if (!on) return; const b = B[n], q = this.said[n] || (this.said[n] = [0, 0, 0, 0]), W = w > 0 ? Math.min(b[2], w + 20) : b[2]; q[0] = b[0] + (b[2] - W) / 2; q[1] = b[1] - dy; q[2] = W; q[3] = b[3]; K.push(q); TX.push(q); if (n !== 'gain' && n !== 'tip') low = q[1] + q[3]; };
      say('sub', 0, 0, m.more && B.sub[3] > 9); say('warn', m.warnW, 0, m.warn.length); say('toast', this.toast && this.toast.w, up, this.toast); say('radio', m.radioW, up, m.radio); say('gain', this.level ? 0 : m.gainW, 0, m.gain || m.award || this.level); say('tip', 0, 0, this.helps()); { const t = clamp(m.t - (this.roofT || 0), 0, 0.1); this.roofT = m.t; this.roof += ((low ? low + 15 : 0) - this.roof) * smooth(t || 0.016, 0.08); }      // (as wide as what stands there just now)
      if (m.wing) K.push(B.wing); if (m.f.arms > 0 && B.arms) K.push(B.arms); if (n && B.hunt) K.push(B.hunt);
      if (this.down) K.push([P.nx - 80, P.ny + 37, 160, 18]); if (d.pullUp) K.push([P.nx - 62, P.ny + L.pullUp - 48, 124, 80]); if (this.dng && this.dng.a > 0.2) K.push([P.nx - 72, P.ny + (this.dng.uy < 0.2 ? 1 : -1) * (L.pullUp * 0.72 + 12) - 11, 144, 22]); this.nose = K.push([P.nx - 38, P.ny - 32, 76, 62, 2]) - 1;
      if (L.look === 'behind' && d.shipPos && P.dir) { const p = P.dir(d.shipPos.x, d.shipPos.y, d.shipPos.z, 1, this.ps || (this.ps = { x: 0, y: 0 })); if (p) K.push([p.x - 74, p.y - 34, 148, 62, 0.6]); P.sx = p ? clamp(p.x, L.cx - 160, L.cx + 160) : L.cx; P.sy = p ? clamp(p.y, L.cy, L.H - 230) : L.cy + 90; }      // (our own ship from behind)
    }
    // a line of help of the page stands under the middle (sf_hints.js, the first line of sf_ui.js)
    helps() { const D0 = root.document; if (this.hint === undefined) this.hint = D0 && D0.getElementById && D0.getElementById('sf-hint') || null; return !!(this.hint && !this.hint.hidden && this.hint.textContent) || !!(this.ui && this.ui._promptT > 0 && !(this.ui.elPrompt && this.ui.elPrompt._on === false)); }
    // is something said here already? (for the ladder's figures and the lines of the ring, which make room)
    taken(x, y, w, h) { if (this.names.covers(x, y, w, h)) return true; const K = this.blocks; for (let j = 0; j < K.length; j++) { const b = K[j]; if (j !== this.nose && x < b[0] + b[2] && b[0] < x + w && y < b[1] + b[3] && b[1] < y + h) return true; } return false; }
    // how much of these boxes lies on something (0: nothing); what sticks out of the picture counts most
    busy(B) {
      const L = this.L, K = this.blocks; let c = 0; for (const b of B) { const A = b[2] * b[3]; for (let j = 0; j < K.length; j++) { const q = K[j], w = Math.min(b[0] + b[2], q[0] + q[2]) - Math.max(b[0], q[0]), h = Math.min(b[1] + b[3], q[1] + q[3]) - Math.max(b[1], q[1]); if (w > 0 && h > 0) c += (0.25 + w * h / A) * (q[4] || 1); } c += 0.1 * (Math.max(0, 8 - b[0]) + Math.max(0, b[0] + b[2] - L.W + 8) + Math.max(0, 8 - b[1]) + Math.max(0, b[1] + b[3] - L.H + 8)); } return c;
    }
    // space: something lies ahead. The way out comes as right / up of the way one flies; on the screen that depends on how the picture leans
    danger(i, d, dt) {
      const q = d.space && d.space.danger, g = this.dng || (this.dng = { a: 0, q: null, ux: 0, uy: -1 }); g.a += ((q ? 1 : 0) - g.a) * smooth(dt || 0.016, q ? 0.05 : 0.12); if (q) g.q = q; if (g.a < 0.03 || !g.q) return;
      const w = g.q.way || [0, 1], f = d.shipForward, c = d.camera && d.camera.matrixWorld.elements; if (f && c) { const l = Math.hypot(f.x, f.z) || 1, x = -f.z / l * w[0], y = w[1], z = f.x / l * w[0], a = x * c[0] + y * c[1] + z * c[2], b = -(x * c[4] + y * c[5] + z * c[6]), n = Math.hypot(a, b) || 1, k = smooth(dt || 0.016, 0.06); g.ux += (a / n - g.ux) * k; g.uy += (b / n - g.uy) * k; const e = Math.hypot(g.ux, g.uy) || 1; D.danger(i, this.L, this.m, this.P, g.q, g.a, g.ux / e, g.uy / e); }
    }
    // how far a box reaches into the circle round the nose, where one looks when one shoots: 0 not at all .. 1 onto its middle
    inner(B) { const P = this.P; let v = 0; for (const b of B) { const dx = Math.max(b[0] - P.nx, 0, P.nx - b[0] - b[2]), dy = Math.max(b[1] - P.ny, 0, P.ny - b[1] - b[3]); v = Math.max(v, 1 - Math.hypot(dx, dy) / INNER); } return v; }
    // the place of the words round the marked target: the one that lies on the least, on the side away from the nose, and they stay there while they can. If all of
    // them reach into the circle round the nose (one is about to hit), the words go until it is over
    tagSpot(S, b, dt, fresh) {
      const held = this.tagAt < S.length; this.tagW = (this.tagW || 0) + dt; if (fresh || !held || (this.tagN = ((this.tagN || 0) + 1) % 3) === 0) {      // (looked for every third picture: nobody reads faster)
        const side = (b.x0 + b.x1) / 2 - this.P.nx, slim = this.L.look === 'slim'; let best = 0, bc = 1e9, now = 1e9; for (let j = 0; j < S.length; j++) { const to = slim ? (j > 3 ? 0 : j & 1 ? -1 : 1) : j === 3 ? 1 : j === 4 ? -1 : 0, v = this.inner(S[j]), c = this.busy(S[j]) + (slim ? D.TAGS_SLIM : D.TAGS)[j] + (to && to * side < 0 ? 0.5 : 0) + (v > 0 ? 1 + 3 * v : 0); if (c < bc) { bc = c; best = j; } if (j === this.tagAt) now = c; }
        if (fresh || !held) { this.tagAt = best; this.slotT = 0; this.tagA = 1; } else if (best !== this.tagAt && now - bc > 0.22) { this.slotT = (this.slotT || 0) + this.tagW; if (this.slotT > (now > 2 ? 0.05 : 0.18)) { this.tagAt = best; this.slotT = 0; this.tagA = 0; } } else this.slotT = 0; this.tagW = 0;
      }
      this.tagA = Math.min(1, (this.tagA == null ? 1 : this.tagA) + dt / 0.14); { const to = this.inner(S[this.tagAt]) > 0.04 ? 0 : 1; this.tagS = fresh || this.tagS == null ? to : this.tagS + (to - this.tagS) * smooth(dt, to ? 0.12 : 0.06); } return S[this.tagAt];
    }
    alpha() { const l = SF.app && SF.app.loop; return l && l.running ? clamp(l.acc / SF.TICK_MS, 0, 1) : 1; }
    // where a craft is drawn now, between its last two ticks: a sign at the place of the last tick would hop along behind it
    drawn(q) {
      const e = q.e, o = this.pd || (this.pd = { x: 0, y: 0, z: 0 }); if (!e || typeof e !== 'object' || e.px === undefined) { o.x = q.x; o.y = q.y; o.z = q.z; return o; } const a = e.born ? 0 : this.alpha(); o.x = SF.wrap(((e.px + ((e.x - e.px) | 0) * a) >>> 0) / P24); o.y = SF.wrap(((e.py + ((e.y - e.py) | 0) * a) >>> 0) / P24); o.z = (e.pz + (e.z - e.pz) * a) / P24; return o;
    }
    // the outline of a big ship in the picture, from the boxes of its record as it is drawn: [x0, y0, x1, y1] in units, or null (not in front of us)
    outline(e) {
      const A = SF.app, B = e && e.rec && e.rec.boxes, P = this.P, X3 = root.THREE; if (!B || !B.length || !A || !A.bigships || !A.bigships.pose || !X3 || !P.dir) return null; let b = HULLS.get(e.rec); if (!b) { b = [9, 9, 9, -9, -9, -9]; for (const q of B) for (let j = 0; j < 6; j++) { const v = q[4 + j] / P24, a = j % 3; b[a] = Math.min(b[a], v); b[3 + a] = Math.max(b[3 + a], v); } HULLS.set(e.rec, b); }
      const o = this.po || (this.po = { pos: new X3.Vector3(), q: new X3.Quaternion(), v: new X3.Vector3(), p: { x: 0, y: 0 } }), C4 = SF.CELL; A.bigships.pose(e, this.alpha(), P.rx, P.ry, o); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let j = 0; j < 8; j++) { const v = o.v.set((j & 1 ? b[3] : b[0]) * C4, (j & 2 ? b[5] : b[2]) * C4, (j & 4 ? b[4] : b[1]) * C4).applyQuaternion(o.q).add(o.pos), p = P.dir(v.x, v.y, v.z, 1, o.p); if (!p) return null; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } return [x0, y0, x1, y1];
    }
    bigAt(x, y) { const S = SF.app && SF.app.ships; if (S && S.items) for (const e of S.items) if (e.alive && e.kind === 'big' && Math.abs(wrapD(e.x / P24 - x)) < 0.4 && Math.abs(wrapD(e.y / P24 - y)) < 0.4) return e; return null; }

    // where a place of the world stands in the picture, the same for every sign and every arrow. ux, uy: the way to it on the screen (Visor.way); on: it can be seen, at x, y;
    // back: it is behind. who: whose arrow it is (what is behind keeps its side)
    where(x, y, z, who, Q) {
      const P = this.P, L = this.L, e = P.E, X = SF.sx(SF.unwrapNear(x, P.rx)), Y = SF.sy(z), Z = SF.sz(SF.unwrapNear(y, P.ry)), vx = e[0] * X + e[4] * Y + e[8] * Z + e[12], vy = e[1] * X + e[5] * Y + e[9] * Z + e[13], vz = e[2] * X + e[6] * Y + e[10] * Z + e[14], M = this.sides || (this.sides = new Map()), now = this.clock || 0;
      Q.on = false; if (vz < -0.5) { Q.x = (vx * P.p0 / -vz * 0.5 + 0.5) * L.W; Q.y = (-vy * P.p5 / -vz * 0.5 + 0.5) * L.H; Q.on = Q.x > 16 && Q.x < L.W - 16 && Q.y > 40 && Q.y < L.H - 24 && free(L, Q.x, Q.y); }
      let g = M.get(who); Visor.way(vx, vy, vz, g && now - g.at < 1 ? g.s : 0, Q); if (who != null && Q.back) { if (!g) { if (M.size > 40) for (const [w, q] of M) if (now - q.at > 1) M.delete(w); M.set(who, g = { s: 0, at: 0 }); } g.s = Q.side; g.at = now; } return Q;
    }

    world(i, ui, dt, d, o) {
      const L = this.L, m = this.m, P = this.P, W = L.W, H = L.H, M = d.mission, Q = this.pq || (this.pq = { x: 0, y: 0 }), I = this.items, near = (a, b) => a.dist - b.dist, edge = this.edge || (this.edge = []); let n = 0; edge.length = 0; if (m.docked) return; const out = this.pool || (this.pool = []), WL = D.WLINE, blocks = this.blocks;
      const at = (x, y, z, who) => this.where(x, y, z, who, Q);
      const item = (id, x, y, r, name, short, dist, p, size, col, form, a) => { const q = I[n] || (I[n] = {}); n++; q.id = id; q.x = x; q.y = y; q.r = r; q.name = name; q.short = short; q.dist = dist; q.p = p; q.size = size; q.col = col; q.form = form; q.a = a; q.up = q.z = q.w = q.ru = q.rs = q.rd = q.rn = 0; q.must = q.quiet = false; return q; }, side = (id, p, col, name, dist, form) => { const q = out[edge.length] || (out[edge.length] = {}); q.id = id; q.p = p; q.col = col; q.name = name; q.dist = dist; q.form = form; q.ux = Q.ux; q.uy = Q.uy; q.back = Q.back; edge.push(q); }, num = (v) => String(Math.round(v));
      // a cruiser: its frame round its outline, the name over it, the distance under it
      const cruiser = (id, e, p, name, short, dist, pr, c, fr, a) => { const b = this.outline(e), h = b ? null : clamp(520 / Math.max(4, dist), 10, 64), x = b ? (b[0] + b[2]) / 2 : p.x, y = b ? (b[1] + b[3]) / 2 : p.y, rx = b ? Math.max(12, (b[2] - b[0]) / 2 + 6) : h, ry = b ? Math.max(8, (b[3] - b[1]) / 2 + 5) : h * 0.62; if (rx > 260) return; const q = item(id, x, y, ry, name, short, num(dist), pr, 12, c, fr ? 'hall' : 'big', a); q.rs = rx; q.ru = q.rd = ry; };
      const cr = M && M.marks && M.marks.some((q) => BIG.test(q.label || '')), wing = m.wing;
      // what the mission wants, the nearest first: the two nearest have names, the third a distance, the others only their sign
      if (M && M.marks) { const l = this.order || (this.order = []); l.length = 0; for (const q of M.marks) l.push(steady(q, d.ship)); l.sort(near); let tg = 0, arrows = 0, inView = false, homes = l.some((q) => q.kind === 'mother' && q.hot) ? 1 : 0;
        for (const q of l) { const big = BIG.exec(q.label || ''), mother = q.kind === 'mother' && !big; if (o && !mother && Math.abs(wrapD(q.x - o.x)) < 1.6 && Math.abs(wrapD(q.y - o.y)) < 1.6) { tg++; inView = true; continue; } const p = at(q.x, q.y, q.z, q.kind === 'mother' ? 'home' : 't' + (q.x << 9 | q.y)), c = q.kind === 'mother' ? (q.hostile ? C.red : big ? C.green : C.cyan) : C.red, a = clamp(1.2 - q.dist / 130, 0.45, 1);
          if (big) { const hp = /(\d+)%/.exec(q.label), fr = q.kind === 'mother'; if (p.on) cruiser(q.label.slice(0, 8) + l.indexOf(q), this.bigAt(q.x, q.y), p, big[0] + (hp ? '  ' + hp[1] + '%' : ''), hp ? hp[1] + '%' : big[0], q.dist, fr ? 1.5 : 3, c, fr, a); else if (!fr && arrows++ < 1) side('c' + l.indexOf(q), 3, c, big[0], q.dist, 'foe'); continue; }      // (the nearest one: the compass has them all)
         
          if (mother) {      // (on the way into the bay the frames lead: nothing is written on her)
            const w = q.hot && m.dock && m.dock.next; if (w) { if (!at(w.x, w.y, w.z).on) side('home', 6, c, 'NEXT FRAME', null, 'home'); continue; }      // (the next frame is out of the picture: where it is)
            if (!p.on) { if (q.hot || (q.dist > 3 && !homes++)) side('home', q.hot ? 6 : 1, c, 'MOTHERSHIP', q.dist, 'home'); continue; }      // (where several stand the nearest one, or the one that waits for us)
            if (q.dist < 3 || (m.dock && m.dock.along > 1.5 && !m.dock.done)) continue; const b = this.outline(this.bigAt(q.x, q.y)), tall = b && b[3] - b[1] > 20, x = tall ? (b[0] + b[2]) / 2 : p.x, y = tall ? b[1] - 13 : p.y; if (tall && y < 60) continue;
            const e = item('mother' + (q.hostile ? 'x' : ''), x, y, 8.5, q.e && q.e.sdb.kill > 1 && SF.wardText ? SF.wardText(q.e).replace('PROTECT', 'MOTHERSHIP') : 'MOTHERSHIP', 'BASE', num(q.dist), q.hot ? 6 : 2, 12, c, q.hostile ? 'base' : 'mother', q.hot ? 1 : Math.max(0.62, a * 0.8)); if (tall) { e.rs = Math.max(8.5, (b[2] - b[0]) / 2); e.rd = b[3] - y; e.rn = 11; } continue; }
          const k = tg++; if (p.on) inView = true; if (p.on) item('t' + (q.x << 9 | q.y), p.x, p.y, 7, k < 2 ? 'TARGET' : '', '', k < 3 || q.dist < 25 ? num(q.dist) : '', k < 2 ? 4 - k * 0.3 - q.dist / 400 : -1, 12, c, 'target', a); else if (!inView && arrows++ < 1) side('t', 4, c, 'TARGET', q.dist, 'foe'); } }      // (an arrow only when no nearer one can be seen)
      // the ships of the air: a chevron over an enemy (full when it hunts us), a ring over a friend, the wingman's number in it
      let hunt = null, drop = null; for (const q of d.air || []) if (q.kind === 'chute' && q.dist < 110 && (!drop || q.dist < drop.dist)) drop = q;
      if (drop) { const w0 = this.drawn(drop), p = at(w0.x, w0.y, w0.z, 'chute'); if (p.on) item('chute', p.x, p.y, 9, 'SUPPLIES', '', num(drop.dist), 1.2, 12, C.cyan, 'chute', 1); else side('chute', 0.9, C.cyan, 'SUPPLIES', drop.dist, 'foe'); }      // (the message says that something comes down: here is where)
      for (const q of d.air || []) {
        if (q.kind === 'chute' || q.kind === 'missile' || (o && o.e && o.e === q.e) || (q.kind === 'big' && cr)) continue; const role = q.must || q.save, w0 = this.drawn(q), p = at(w0.x, w0.y, w0.z, q.e || q); if (!p.on) { if (!q.friend && (q.must || (q.onMe && q.dist < 45)) && (!hunt || q.dist < hunt.dist)) { hunt = q; this.hx = p.ux; this.hy = p.uy; this.hb = p.back; } continue; }
        if (q.dist > (q.kind === 'fighter' ? 110 : role ? 181 : 70)) continue; const a = clamp(1.15 - q.dist / 110, 0.32, 1), c = q.friend ? C.green : C.red, id = q.e || q, says = role || (q.dist < 30 && !(q.friend && q.kind === 'car')); let w = -1; if (wing) for (let j = 0; j < wing.length; j++) if (wing[j].e === q.e) w = j;
        if (q.kind === 'big') { cruiser(id, q.e, p, q.save ? WARD(q.e) : says ? SF.craftName(q) : '', q.save ? 'PROTECT' : '', q.dist, q.save ? 4 : role ? 3.4 : 1, c, q.friend, role ? 1 : a * 0.8); continue; }
        if (q.kind !== 'fighter') { const z = 7 + 26 / Math.max(3, q.dist); item(id, p.x, p.y, z, q.save ? WARD(q.e) : says ? SF.craftName(q) : '', q.save ? 'PROTECT' : SF.craftName(q).slice(0, 3), says ? num(q.dist) : '', q.save ? 4 : role ? 3.4 : 1, 12, c, q.friend ? 'hall' : q.kind, role ? 1 : a * 0.8).z = z; continue; }
        const off = 12 + 60 / Math.max(3, q.dist), z = 4.4 + 2 * a, it = item(id, p.x, p.y, off + z, w >= 0 ? wing[w].name || 'WING ' + (w + 1) : role ? (q.save ? WARD(q.e) : 'TARGET') : q.onMe && q.dist < 60 ? 'FIGHTER' : '', '', w >= 0 || role || (q.onMe && q.dist < 60) ? num(q.dist) : '', w >= 0 ? 1.8 : role ? 3.5 - q.dist / 300 : q.onMe ? 2.6 - q.dist / 300 : -1, 11.5, c, q.friend ? (w >= 0 ? 'wing' : 'friend') : q.onMe ? 'hunter' : 'enemy', role || w >= 0 ? Math.max(a, 0.8) : a); it.z = z; it.up = off; it.w = w + 1; it.must = !!q.must;
      }
      if (hunt) { Q.ux = this.hx; Q.uy = this.hy; Q.back = this.hb; side(hunt.e || 'h', hunt.must ? 3.6 : 3.2, C.red, hunt.must && hunt.kind === 'fighter' ? 'TARGET' : SF.craftName(hunt), hunt.dist, 'foe'); }
      // guns and missile sites that fire at us
      if (opt('firingMarkers', false)) { ui._decayList(ui._shooters, dt); for (const s of ui._shooters) { if (s.src && s.src.alive) { const e = this.drawn({ e: s.src }); s.x = e.x; s.y = e.y; s.z = e.z; } const p = at(s.x, s.y, s.z, s), sam = s.kind === 'SAM', k = clamp(s.t, 0, 1); if (p.on) { const r = (sam ? 9 : 6) + 5 * (1 - k); i.group(p.x, p.y); i.pen(sam ? C.red : C.amber, k, WL); for (let j = 0; j < 4; j++) { const a = TAU / 8 + j * TAU / 4, c = Math.cos(a), e = Math.sin(a); i.line(p.x + c * r, p.y + e * r, p.x + c * (r + 5), p.y + e * (r + 5), 1.7); } i.group(); } else { const e = this.oval(p.ux, p.uy, 0.86); i.pen(sam ? C.red : C.amber, k, D.LINE).tri(e.x + p.ux * 8, e.y + p.uy * 8, e.x - p.uy * 4, e.y + p.ux * 4, e.x + p.uy * 4, e.y - p.ux * 4); } } } else if (ui._shooters.length) ui._decayList(ui._shooters, dt);

      // the missiles that come for him: first, so that the words of the target give way to them
      if (!m.dead) D.threats(i, L, m, blocks, (x, y, w, h) => this.taken(x, y, w, h), (t) => { const w = this.drawn(t), q = at(w.x, w.y, w.z == null ? m.z : w.z, t.e || t); q.d = Math.hypot(wrapD(w.x - m.x), wrapD(w.y - m.y), w.z == null ? 0 : w.z - m.z); if (!q.on) { const e = this.oval(q.ux, q.uy, 1, L.near, L.flat && q.uy > 0 ? L.near[1] + (L.arrow[1] - L.near[1]) * q.uy : 0); q.x = e.x; q.y = e.y; } return q; });      // (from behind: under our own ship, not on it)
      // the marked target: its corners come in from the nose, then stay with it. Its words look for a free place round it; what lies inside of them keeps quiet
      this.tag = null; if (o) { const b = this.corners(ui, dt, o); if (b) { let pl = null; if (o.lead && P.point(o.lead.x, o.lead.y, o.lead.z, Q) && !covered(L, Q.x, Q.y, 8)) { pl = this.pl || (this.pl = { x: 0, y: 0 }); pl.x = Q.x; pl.y = Q.y; blocks.push([Q.x - 18, Q.y - 18, 36, 36, 3]); }
        const q = D.words(i, L, o), S = D.spots(L, ui._lockBox.k < 1 ? this.boxTo : b, q), B = this.tagSpot(S, b, dt, o.fresh >= 1 || ui._lockBox.k <= dt / 0.29), box = [b.x0 - 3, b.y0 - 3, b.x1 - b.x0 + 6, b.y1 - b.y0 + 6]; D.lock(i, L, m, b, o, q, B, this.tagAt, this.tagA * this.tagS * clamp(b.k * 2.2 - 1.2, 0, 1)); this.tag = B; if (this.tagS < 0.97 && q.bar) D.left(i, P, o, 1 - this.tagS); if (this.tagS > 0.4) for (const t of B) { blocks.push(t); for (let j = 0; j < n; j++) { const e = I[j], y = e.y - (e.up || 0); if (e.x > t[0] - 8 && e.x < t[0] + t[2] + 8 && y > t[1] - 8 && y < t[1] + t[3] + 8) { e.name = e.dist = ''; e.quiet = true; } } } blocks.push(box);
        if (pl) { this.pf = this.pf || { x: 0, y: 0 }; this.pf.x = (b.x0 + b.x1) / 2; this.pf.y = (b.y0 + b.y1) / 2; D.lead(i, m, P, pl, this.pf, b); } } else { at(o.x, o.y, o.z, 'aim'); side('aim', 5, C.amber, o.name, o.dist, 'aim'); } }
      // how near the nose is to the nearest of them: the lines come up
      let nr = 1e9; for (let j = 0; j < n; j++) if (I[j].p > 0) nr = Math.min(nr, Math.hypot(I[j].x - P.nx, I[j].y - P.ny)); if (o && this.box) nr = Math.min(nr, Math.hypot((this.box.x0 + this.box.x1) / 2 - P.nx, (this.box.y0 + this.box.y1) / 2 - P.ny)); m.near = clamp(1 - (nr - 40) / 150, 0, 1) * 0.8;

      // arrows for what is outside of the picture, the three that matter most; what they say stands on their inner side. Each gives way along the oval until
      // it lies on nothing, glides there and stays there. The nose has one when the eyes are somewhere else
      if (this.away) { Q.ux = this.away[0]; Q.uy = this.away[1]; Q.back = false; side('nose', 9, C.ink, 'NOSE', null, 'nose'); } edge.sort((a, b) => b.p - a.p); const G = this.arrows || (this.arrows = new Map()), clock = this.clock = (this.clock || 0) + dt; let shown = 0; const WORDS = this.wordsAt || (this.wordsAt = []); WORDS.length = 0; if (this.tag && this.tagS > 0.4) for (const t of this.tag) WORDS.push(t); for (const q of edge) {
        if (shown >= (this.away ? 4 : 3)) break; shown++; let g = G.get(q.id); const f = Math.atan2(q.uy, q.ux), aim = q.form === 'aim', z = aim ? 13 : 11.5, far = q.dist == null ? '' : num(q.dist) + (q.back ? '  BEHIND' : ''), w1 = D.wide(i, q.name, z, D.midO[1]), w2 = D.wide(i, far, z, D.midO[1]), w = Math.max(w1, w2, 20), r0 = aim ? 20 : 13, d0 = aim ? 27 : 14, place = (s) => { const c = Math.cos(f + s), n = Math.sin(f + s), e = this.oval(c, n, 1), x = e.x, y = e.y, u = d0 + Math.abs(c) * w / 2 + Math.abs(n) * 15, tx = x - c * u, ty = y - n * u; return { x, y, tx, ty, B: [[x - r0, y - r0, 2 * r0, 2 * r0], [tx - w / 2 - 3, ty - 16, w + 6, 32]] }; };
        if (!g) { g = { s: 0, to: 0, a: 1, was: -9, born: 0 }; G.set(q.id, g); } const old = clock - g.was < 0.5; if (!old) g.born = clock; let bc = 1e9; const to = g.to, held = this.busy(place(to).B); if (old && to === 0 && held === 0) bc = 0; else { for (const s of SHIFTS) { const e = Math.abs(s) * 0.9; if (e >= bc) break; const c = (s === to ? held : this.busy(place(s).B)) + e; if (c < bc) { bc = c; g.to = s; } } if (old && g.to !== to && held + Math.abs(to) * 0.9 < bc + (held > 0 ? 0.06 : 0.3)) g.to = to; }      // (the shifts grow: a later one cannot cost less than its own way)
        g.s = old ? g.s + (g.to - g.s) * smooth(dt, 0.09) : g.to; g.was = clock; 
        const { x, y, tx, ty, B } = place(g.s); g.B = B[1];
        // while it glides past the words of something more important its own are quiet: never two on each other
        if (WORDS.some((t) => t[0] < B[1][0] + B[1][2] - 4 && B[1][0] < t[0] + t[2] - 4 && t[1] < B[1][1] + B[1][3] - 3 && B[1][1] < t[1] + t[3] - 3)) g.hush = clock + 0.15; const quiet = clock < (g.hush || -1); g.a += ((quiet || bc > 1.6 ? 0 : 1) - g.a) * smooth(dt, quiet ? 0.025 : 0.08); if (g.a > 0.3) WORDS.push(B[1]); const al = clamp(q.ux * 1.4, -1, 1) / 2, c = q.ux, s = q.uy, t = (u, v) => [x + u * c - v * s, y + u * s + v * c], tip = t(13, 0), a = t(-5, 8), b = t(-1, 0), h = t(-5, -8); i.group(x, y);
        if (q.form === 'home') { i.pen(q.col, 1, D.SLINE).arc(x - c * 3, y - s * 3, 6.5, 0, TAU, 1.5).poly([...t(5, 6), ...tip, ...t(5, -6)], 1.7); } else if (aim) D.run(i, x, y, c, s, q.col, m.t, clamp((clock - g.born) / 0.4, 0, 1)); else if (q.form === 'nose') i.pen(q.col, 1, D.SLINE).arc(x - c * 4, y - s * 4, 6, 0, TAU, 1.5).disc(x - c * 4, y - s * 4, 1.5).poly([...t(6, 6), ...tip, ...t(6, -6)], 1.7); else i.pen(q.col, 1, D.SLINE).tri(...tip, ...a, ...b).tri(...tip, ...h, ...b);
        if (g.a > 0.03) { i.pen(q.col === C.red ? C.foe : q.col, g.a, D.WTEXT).text(q.name, tx + al * (w - w1), ty - (far ? 7.5 : 0), z, D.midO[1]); if (far) i.pen(C.ink, 0.95 * g.a, D.WTEXT).text(far, tx + al * (w - w2), ty + 7.5, z, D.midO[1]); } i.group(); blocks.push(B[0], B[1]); }
      if (G.size > 24) for (const [k, g] of G) if (clock - g.was > 1) G.delete(k);

      // a sign behind a line of text steps back: what is written there now comes first
      for (let j = 0; j < n; j++) { const e = I[j], y = e.y - (e.up || 0); for (const t of this.texts) if (e.x > t[0] - 6 && e.x < t[0] + t[2] + 6 && y > t[1] - 9 && y < t[1] + t[3] + 9) { e.quiet = true; e.name = e.dist = ''; break; } }
      // names: everybody's place by importance (sf_labels.js), then the signs
      this.names.place(I, n, { W, H, blocks, dt, max: 6, same: 2, width: this.wd || (this.wd = (s, z) => T.width(s, z * this.L.k * this.dpr, 0.6 * this.L.k * this.dpr, 560) / this.L.k / this.dpr) });
      for (let j = 0; j < n; j++) { const q = I[j]; i.group(q.x, q.y - (q.up || 0)); this.sign(i, q); i.group(); if (q.na > 0.03 && q.text) i.pen(q.col === C.red ? C.foe : q.col === C.green ? C.friend : q.col, q.na, D.WTEXT).text(q.text, q.nx, q.ny, q.size, D.midO[1]); if (q.da > 0.03 && q.dist) i.pen(C.ink, q.da * 0.92 * Math.max(0.7, q.a), D.WTEXT).text(q.dist, q.x, q.dy, q.size, D.midO[1]); }
    }
    // the place of an arrow. A: another oval than that of the arrows, b: another height for it
    oval(ux, uy, f, A, h) { const L = this.L, a = (A || L.arrow)[0] * f, b = h || (A || L.arrow)[1] * f, k = 1 / Math.hypot(ux / a, uy / b), o = this.ov || (this.ov = { x: 0, y: 0 }), P = this.P; o.x = L.cx + clamp(P.nx - L.cx, -140, 140) + ux * k; o.y = Math.max(this.roof, L.cy + clamp(P.ny - L.cy, -90, 90) + uy * k); return o; }
    // forms, not only colours: corners = against us, round = with us, a heart = the mission wants it
    sign(i, q) {
      const x = q.x, y = q.y, z = q.z || 7, c = q.quiet ? 0.18 : Math.max(0.35, q.a), h = 0.40; i.pen(q.col, c, D.SLINE); switch (q.form) {
        case 'target': i.poly([x, y - 7, x + 7, y, x, y + 7, x - 7, y], 1.6, true).tri(x, y - 2.8, x + 2.8, y, x - 2.8, y).tri(x, y + 2.8, x + 2.8, y, x - 2.8, y); break;
        case 'mother': { const r = 8.5 + (q.a >= 1 ? 1.2 * Math.sin(this.m.t * 4) : 0); i.arc(x, y, r, 0, TAU, 1.8).line(x - r, y, x + r, y, 1.8); break; }
        case 'base': i.poly([x, y - 9, x + 9, y, x, y + 9, x - 9, y], 1.8, true).line(x - 9, y, x + 9, y, 1.8); break;
        case 'chute': i.arc(x, y - 3, 7, Math.PI, TAU, 1.6).poly([x - 7, y - 3, x - 2.5, y + 7, x + 2.5, y + 7, x + 7, y - 3], 1.3).line(x - 7, y - 3, x + 7, y - 3, 1.1); break;
        case 'sat': i.poly([x, y - z, x + z, y, x, y + z, x - z, y], 1.4, true); break;
        case 'car': { const s = z * 0.8, k = s * 0.55; for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) i.poly([x + a * s, y + b * (s - k), x + a * s, y + b * s, x + a * (s - k), y + b * s], 1.4); break; }
        case 'big': { const w = q.rs, s = q.ru, k = clamp(Math.min(w, s) * 0.5, 4, 14); for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) i.poly([x + a * w, y + b * (s - k), x + a * w, y + b * s, x + a * (w - k), y + b * s], 1.5); break; }
        case 'hall': { const w = q.rs || z, s = (q.ru || z) * 1.5; i.arc(x, y, w, -h, h, 1.6, s).arc(x, y, w, Math.PI - h, Math.PI + h, 1.6, s); break; }
        case 'wing': { const Y = y - q.up - 3; i.arc(x, Y, 7, 0, TAU, 1.5); if (!q.quiet) i.pen(C.ink, 1, D.WTEXT).text(String(q.w), x, Y, 9.5, { a: 0.5, weight: 640 }); break; }
        case 'friend': i.arc(x, y - q.up, z * 0.72, 0, TAU, 1.5); break;
        default: { const Y = y - q.up; if (q.form === 'hunter') i.tri(x - z, Y - z, x + z, Y - z, x, Y + 1); else i.poly([x - z, Y - z, x, Y, x + z, Y - z], 1.5); if (q.must) i.tri(x, Y - z - 7, x + 3, Y - z - 4, x - 3, Y - z - 4).tri(x, Y - z - 1, x + 3, Y - z - 4, x - 3, Y - z - 4); }
      }
    }
    // the box round the marked thing, in units; null when it is out of the picture or behind an instrument
    corners(ui, dt, o) {
      const L = this.L, P = this.P, hull = o.e && o.e.kind === 'big' ? this.outline(o.e) : null, X = SF.sx(SF.unwrapNear(o.x, P.rx)), Z = SF.sz(SF.unwrapNear(o.y, P.ry)), y0 = SF.sy(o.z), y1 = Math.max(SF.sy(o.top == null ? o.z + 1 : o.top), y0 + 4), hw = o.hw || 7, q = this.pc || (this.pc = { x: 0, y: 0 }); let a = 1e9, b = 1e9, c = -1e9, e = -1e9, any = 0; this.box = null; const t = o.hull, C8 = SF.CELL, g = t ? SF.sy(o.base) : 0; for (let j = 0; j < 8; j++) { const p = t ? P.dir(X - (j & 1 ? t[3] : t[0]) * C8, g + (j & 2 ? t[5] : t[2]) * C8, Z + (j & 4 ? t[4] : t[1]) * C8, 1, q) : P.dir(X + (j & 1 ? hw : -hw), j & 2 ? y1 : y0, Z + (j & 4 ? hw : -hw), 1, q); if (!p) continue; any++; a = Math.min(a, p.x); c = Math.max(c, p.x); b = Math.min(b, p.y); e = Math.max(e, p.y); } if (hull) { [a, b, c, e] = hull; any = 8; }
      if (any < 4 || c < 14 || a > L.W - 14 || e < 14 || b > L.H - 14) { ui._lockBox = null; return null; } let mx = (a + c) / 2, my = (b + e) / 2; if ((this.hid = covered(L, clamp(mx, 14, L.W - 14), clamp(my, 14, L.H - 14), this.hid ? 10 : -3))) { ui._lockBox = null; return null; } const pad = 8, mw = 13; let w = Math.max(mw, (c - a) / 2 + pad), h = Math.max(mw, (e - b) / 2 + pad); const t0 = clamp(mx - w, 10, L.W - 30), t1 = clamp(my - h, 10, L.H - 30), t2 = clamp(mx + w, 30, L.W - 10), t3 = clamp(my + h, 30, L.H - 10); if (!ui._lockBox) ui._lockBox = { x0: P.nx - 44, y0: P.ny - 44, x1: P.nx + 44, y1: P.ny + 44, k: 0 };
      // first quickly to it, then as if nailed to it (a box that trails behind a crossing ship looks like a fault)
      const B = ui._lockBox, T1 = this.boxTo || (this.boxTo = {}); T1.x0 = t0; T1.y0 = t1; T1.x1 = t2; T1.y1 = t3; B.k = Math.min(1, B.k + dt / 0.30); const k = dt > 0 ? Math.max(smooth(dt, 0.05), B.k * B.k) : 1; B.x0 += (t0 - B.x0) * k; B.y0 += (t1 - B.y0) * k; B.x1 += (t2 - B.x1) * k; B.y1 += (t3 - B.y1) * k; return (this.box = B);
    }

    // ---- words for a moment: a message, a new level, a ship shot down, the title of the mission --------------------------------------------
    // (how the ship was lost stays until it was read: what falls in the same moment waits for it)
    say(text, seconds) { if (/^WINGM[AE]N /.test(text)) { const S = this.saidAt || (this.saidAt = new Map()), was = S.get(text); if (was != null && this.t - was < 15 && this.t >= was) return; S.set(text, this.t); }      // (what the friends do is said once in a quarter of a minute: in a hot fight it came every five seconds)
      const t = this.toast, hold = /  \u00b7  LIVES \d+$/.test(text); if (t && t.hold && t.t > 0.3 && !hold) { this.later = [text, seconds]; return; } if (hold) this.later = null; this.toast = { text: String(text), t: seconds, max: seconds, hold }; }
    words(i, ui, dt, d) {
      const L = this.L, m = this.m, t = this.toast, B = L.B.toast; if (t) { const a = Math.min(1, (t.max - t.t) / 0.12 + 0.2, t.t / 0.3), y = B[1] + B[3] / 2 - L.up * (1 - m.room), z = 13.5 * Math.min(1, (B[2] - 30) / D.wide(i, t.text, 13.5, D.midO[1])), w = D.wide(i, t.text, z, D.midO[1]) / 2 + 14, _ = t.w = 2 * w, g = w - 9 * (1 - Math.min(1, (t.max - t.t) / 0.25)); i.pen(C.ink, a, D.TEXT).text(t.text, L.cx, y, z, D.midO[1]); i.pen(C.cyan, a * 0.8, D.LINE).line(L.cx - g, y - 5, L.cx - g, y + 5, 1.3).line(L.cx + g, y - 5, L.cx + g, y + 5, 1.3); if ((t.t -= dt) <= 0) { this.toast = null; const n = this.later; this.later = null; if (n) this.say(n[0], n[1]); } }
      const q = this.level; if (q) { const G = L.B.gain, a = Math.min(1, q.t / 0.5), u = clamp((q.max - q.t) / 0.5, 0, 1), e = 1 - Math.pow(1 - u, 3), o = { weight: 520, track: 2 }, f = Math.min(1, (G[2] - 60) / D.wide(i, q.name, 18, o)), w1 = D.wide(i, q.name, 18 * f, o), w = Math.max(w1, q.text ? D.wide(i, q.text, 12, D.midO[0]) : 0), x = G[0] + (G[2] - w - 44) / 2 + 17, y = G[1] + G[3] / 2, y1 = y - (q.text ? 8 : 0); i.group(x + w / 2, y); if (q.id) { i.gem(q.id - 1, x, y, 32 * (0.5 + 0.5 * e)); i.pen(q.col, a * (1 - u) * 0.9, { glow: 0.5 }).arc(x, y, 16 + 40 * e, 0, TAU, 2); } i.pen('#fff3da', a, D.TEXT).text(q.name, x + 26, y1, 18 * f, o); if (q.text) i.pen(C.soft, a, D.TEXT).text(q.text, x + 26, y + 11, 12, D.midO[0]); i.pen(q.col, a, D.LINE).line(x + 26, G[1] + G[3], x + 26 + w * e, G[1] + G[3], 1.4); i.group(); if ((q.t -= dt) <= 0) this.level = null; }
      const k = this.down; if (k && !m.dead) { const a = Math.min(1, k.t / 0.4), P = this.P; i.pen(C.amber, a, D.WTEXT).text(k.text, P.nx, P.ny + 46, 13, D.smallO[1]); if ((k.t -= dt) <= 0) this.down = null; }
      const n = this.near; if (n) { const L2 = L.hit + 10, f = L.flat; i.pen(C.ink, n.t * 2, D.LINE).arc(f ? this.P.sx : L.cx, f ? this.P.sy : L.cy, L2, n.a - TAU / 4 - 0.12, n.a - TAU / 4 + 0.12, 1.5, L2 * (f || 1)); if ((n.t -= dt) <= 0) this.near = null; }
      this.head(i, dt, 0);
      if (m.docked && !/^missioncompleted/.test(d.status || '') && !this.helps()) {      // in the bay there is one thing to do: it stands on its own dark sign, with the key
        const K = SF.keymap, key = K && K.label ? String(K.label('fire')).toUpperCase() : '', s = m.more && !/^FIRE TO LAUNCH/.test(m.more) ? m.more : key ? 'PRESS ' + key + ' TO LAUNCH' : 'FIRE TO LAUNCH', o = { a: 0.5, weight: 560, track: 1.4 }, w = D.wide(i, s, 15, o) / 2 + 22, x = L.cx, y = L.B.tip[1] + 12, h = 13, a = 0.75 + 0.25 * Math.sin(m.t * 3.2);
        i.group(x, y); i.pen(C.dark, 0.72, D.PAINT).box(x - w + 3, y - h, 2 * w - 6, 2 * h, 8); i.pen(C.amber, a, D.GLINE).poly([x - w + 14, y - h, x - w + 7, y - h, x - w, y + h, x - w + 7, y + h], 1.5).poly([x + w - 14, y + h, x + w - 7, y + h, x + w, y - h, x + w - 7, y - h], 1.5); i.pen('#fff6e2', 1, D.GTEXT).text(s, x, y, 15, o); i.group(); }
    }
    // the way in: the title over the picture and nothing else. When one flies it goes, and then the display switches itself on
    film(i, dt, d) { const u = this.u, one = this.one || (this.one = [this.live2]); void d; this.head(i, dt, 1); u.hit = 0; u.on = 1; u.time = this.m.t; u.dt = dt; if (u.map) u.map.a = 0; this.pen.draw(one, u); }      // (what is said meanwhile waits)
    head(i, dt, z) {
      const L = this.L, m = this.m; this.title = (this.title || 0) + (z - (this.title || 0)) * smooth(dt || 0.016, z ? 0.22 : 0.16); if (!(this.title > 0.03) || !m.title) return; const a = this.title, y = L.cy - 96, s = m.title.toUpperCase(), o = { a: 0.5, weight: 420, track: 5 }, w0 = D.wide(i, s, 34, o), f = Math.min(1, (L.W - 120) / w0), w = w0 * f, g = 0.4 + 0.6 * a;
      i.group(L.cx, y); i.pen(C.amber, a, HEAD).text(m.place, L.cx, y - 34, 12, { a: 0.5, weight: 600, track: 4 }); i.pen(C.ink, a, HEAD).text(s, L.cx, y, 34 * f, o); i.pen(C.cyan, a, HEAD).fade([L.cx - w * 0.5 * g, y + 30, L.cx - w * 0.25 * g, y + 30, L.cx, y + 30, L.cx + w * 0.25 * g, y + 30, L.cx + w * 0.5 * g, y + 30], 1.3, (v) => Math.sin(Math.PI * v)); i.group();
    }
    // a crystal flies from where it was into the newest place of the rack
    fly(i, ui, dt) {
      const G = ui._gems; if (!G.length) return; const L = this.L, to = this.slot(3); let n = 0; for (const g of G) { g.t += dt; if (g.t >= 0.85) continue; G[n++] = g; const c = SF.CRYSTAL_COLOURS[g.id] || '#ffffff'; if (g.t > 0.6) { const a = 1 - (g.t - 0.6) / 0.25; i.pen(c, a, { glow: 0.5 }).arc(to.x, to.y, 12 + 24 * (1 - a), 0, TAU, 2 * a + 0.5); continue; } const x0 = g.x * L.W, y0 = g.y * L.H, dx = to.x - x0, dy = to.y - y0, P = [];
        for (let j = 7; j >= 0; j--) { const q = clamp((g.t - j * 0.02) / 0.6, 0, 1), e = q * q * (3 - 2 * q) * (0.35 + 0.65 * q), b = Math.sin(Math.PI * e) * 0.16 * g.bend; P.push(x0 + dx * e - dy * b, y0 + dy * e + dx * b); if (!j) i.gem(g.id - 1, P[14], P[15], 32 - 10 * e); } i.pen(c, 0.8, { glow: 0.5 }).fade(P, 2.4, (t) => t * t); } G.length = n;
    }
    slot(j) { const R = this.L.rack; return { x: R.x + (j - 1.5) * R.gap, y: R.y }; }       // units
    clear(px, py) { return free(this.L, px, py); }
  }
  const HEAD = { glow: 0.14, veil: 0.5, stay: true }, INNER = 66, SHIFTS = [0, 0.13, -0.13, 0.26, -0.26, 0.40, -0.40, 0.56, -0.56, 0.74, -0.74], L_k = (v) => v.L.k * v.dpr, HULLS = new WeakMap(), BIG = /CRUISER|STATION/, WARD = (e) => (SF.wardText ? SF.wardText(e) : 'PROTECT');
  Visor.LOOKS = Object.keys(LOOKS); Visor.layout = layout; Visor.covered = covered; Visor.feed = feed; Visor.newModel = newModel; Visor.free = free; Visor.live = null; Visor.font = (px, w) => (w || 500) + ' ' + px + 'px ' + (T ? T.FAMILY : 'sans-serif'); Visor.gemRow = gemRow; Visor.mask = mask;

  SF.Visor = Visor;
  // which way to turn to see something, for every arrow of both displays. vx, vy, vz: its place from the camera (right, up, -z ahead) -> q.ux, q.uy: right and down on the screen;
  // q.back: it is more than 110 degrees from the middle of the picture. There up and down say nothing, and a small movement would throw an arrow from one side to the other: the
  // further behind, the more it leans to the left or the right (wholly from 150 degrees on), and it keeps its side (was: -1, 1 or 0; q.side), as the marked target (sf_aim.js aside)
  Visor.way = (vx, vy, vz, was, q) => {
    const l = Math.hypot(vx, vy) || 1; q.ux = vx / l; q.uy = -vy / l; q.back = vz > 0.36 * l; q.side = 0; if (!q.back) return q;
    const f = Math.hypot(l, vz), k = clamp((Math.atan2(vz, l) - 0.346) / 0.698, 0, 1), a = vx / f, s = was && Math.abs(a) < 0.35 * k ? was : a < 0 ? -1 : 1, u = s * Math.max(Math.abs(a), 0.35 * k), v = -vy / f * (1 - 0.85 * k), n = Math.hypot(u, v) || 1; q.ux = u / n; q.uy = v / n; q.side = s; return q;
  };
})(typeof window !== 'undefined' ? window : globalThis);
