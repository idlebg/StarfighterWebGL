// sf_touch.js — flying with fingers on a phone or a tablet (invented; T-075): a stick that appears where the
// left thumb lands, a lever for the speed that stays where it is left, few buttons at the right thumb. A part of the page (SF.addPart).
//
// The glass is one more gamepad. What the fingers do becomes the axes and buttons of SF.touch.pad(), and SF.pollGamepad / SF.peekSticks (sf_controls.js)
// read it like any other pad: every mode steers as with a gamepad's stick, through the one hand (sf_steer.js) and the one table of actions (sf_keys.js,
// `touch` is the finger's word for it). With DRAG TO AIM (page CONTROLS) the finger moves the aim of the mouse instead. Nothing here knows the simulation.
//
// Only where somebody uses fingers: on a phone or a tablet from the start (a gamepad there takes the controls off the picture until the next touch); on a computer
// with a touch screen from the first touch until a key, the mouse or a gamepad is used. Everywhere else this file makes no element and changes nothing.
//
//   SF.touch.on             fingers are used now (body.sf-touch, SF.keymap.fingers: the texts speak of them)
//   SF.touch.live           '' or what the controls on the picture are for: 'fly', 'watch' (a battle, OBSERVER)
//   SF.touch.pad(take)      the pad, or null while there is none; take: a tick reads it, so a tap shorter than a tick counts exactly once
//   SF.Touch.layout(w, h, o)      where everything stands, in CSS pixels (pure; tests/touch_test.js)      SF.Touch.Hand      fingers -> pad (no DOM)
(function (root) {
  'use strict';
  const SF = root.SF, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  // px at u = 1: so far beside a button a finger still means it; so far the thumb pushes the stick (REST of it does nothing, BEND makes the first half gentle: a thumb on glass
  // has no spring to push against). ms: a longer press is a hold, a shorter touch a tap. START: where the lever stands when a flight begins. DRAG: how much faster the aim goes
  // under a finger than under a mouse. (START was 0.8 until 2026-12-31. The author's wish after flying it: a flight begins slowly, at the lever's lower end, and the pilot pushes it up himself)
  const GRIP = 11, REACH = 66, REST = 0.05, BEND = 1.8, HOLD = 250, TAP = 230, START = 0, DRAG = 2.3;

  // ---- where everything stands. Thumbs do not grow with the screen: a phone and a tablet get the same sizes, a tablet has them further up, where the hands
  // hold it, and more of them. o: what the display keeps for itself (corners): low = what stands along the lower edge as [left, right, upper edge], top and roof = width and
  // height at the top right, line = how low the compass hangs, round { x y r } the round map, rack { x y w h } the crystals
  function layout(w, h, o) {
    o = o || {}; const least = Math.min(w, h), tablet = least >= 560, u = tablet ? clamp(least / 760, 1, 1.15) : clamp(Math.min(w / 800, h / 350), 0.74, 1);
    const up = tablet ? clamp(h * (h > w ? 0.17 : 0.14), 70, 200) : 0, B = {}, L = { w, h, u, tablet, tall: !tablet && h > w, B, taps: [] }, put = (id, x, y, r) => { B[id] = { x, y, r: r * u }; };
    const over = (x, r, y) => { let t = y; for (const q of o.low || []) if (x + r - 6 * u > q[0] && x - r + 6 * u < q[1]) t = Math.min(t, q[2] - 5 * u); return t; };      // the lowest place at x that covers nothing of the display
    const X = w - 86 * u, Y = Math.min(h - 96 * u - up, over(X, 44 * u, h) - 44 * u, over(X - 92 * u, 28 * u, h) - 72 * u, tablet ? over(X - 162 * u, 25 * u, h) - 75 * u : h), T = w - (o.top || 0) - 34 * u, R = o.top ? (o.line || 0) + 26 * u : 32 * u;      // (WEAPON and BEHIND hang lower than FIRE, with their names under them)
    put('fire', X, Y, 44); put('weapon', X - 92 * u, Y + 30 * u, 28); put('target', X - 77 * u, Y - 42 * u, 25); put('ecm', X - 24 * u, Y - 84 * u, 25);
    put('pause', T, R, 20); put('camera', T - 52 * u, R, 20); if (tablet) { put('map', T - 104 * u, R, 20); put('behind', X - 162 * u, Y + 36 * u, 25); }
    // the way back to the whole screen, only while the page does not have it (no button of the hand: a real one, see build): beside the others at the top; on a tablet that stands
    // upright the row would reach the compass, so there it hangs under the pause button
    const under = tablet && h > w; if (o.whole) L.whole = under ? { x: T, y: R + 52 * u, r: 20 * u } : { x: T - (tablet ? 156 : 104) * u, y: R, r: 20 * u };
    L.lever = { x: w - 34 * u, y0: Math.max(Y - (tablet ? 230 : 190) * u, o.top ? (o.roof || 0) + 26 * u : 82 * u), y1: Y - 80 * u, w: 17 * u };
    const sx = (tablet ? 150 : 128) * u; L.stick = { x: sx, y: Math.min(h - 130 * u - up, over(sx, 62 * u, h) - 64 * u), r: 62 * u }; L.reach = REACH * u; L.zone = { x: w * 0.46, y: 40 * u };
    L.fps = w - T + (tablet ? 136 : 84) * u + (o.whole && !under ? 52 * u : 0); L.fpsY = o.top ? R - 6 : null;       // the frame counter goes to the left of the buttons
    if (o.round) L.taps.push({ id: 'map', x: o.round.x, y: o.round.y, r: Math.max(26 * u, o.round.r + 4) });
    if (o.rack) L.taps.push({ id: 'recipes', x: o.rack.x + o.rack.w / 2, y: o.rack.y + o.rack.h / 2, w: o.rack.w / 2 + 4, h: Math.max(20 * u, o.rack.h / 2) });
    return L;
  }
  // what of the display (SF.Visor.layout) lies where the thumbs go, in CSS pixels. What only comes now and then does not count
  function corners(V) {
    const k = V.k, o = { low: [], top: 0, roof: 0, line: (V.B.compass[1] + V.B.compass[3]) * k, round: { x: V.radar.x * k, y: V.radar.y * k, r: V.radar.r * k }, rack: { x: V.B.rack[0] * k, y: V.B.rack[1] * k, w: V.B.rack[2] * k, h: V.B.rack[3] * k } };
    for (const n in V.B) {
      if (/^(warn|toast|radio|sub|nav|tip|gain|hunt|wing|fps|compass)$/.test(n) || (n === 'arms' && /^(slim|behind)$/.test(V.look))) continue; const [x, y, w, t] = V.B[n], low = y > V.H * 0.55; if (x >= V.W) continue;
      if (low) o.low.push([x * k, (x + w) * k, y * k]); else if (x > V.W * 0.6 && y * k < 60) { o.top = Math.max(o.top, (V.W - x) * k); o.roof = Math.max(o.roof, (y + t) * k); }
    }
    return o;
  }

  // ---- fingers -> a pad. Every finger has one job from the moment it lands until it is lifted, wherever it slides: the stick, the aim, the lever or a button
  class Hand {
    constructor(clock) {
      this.clock = clock || (() => root.performance.now()); this.f = new Map(); this.L = layout(844, 390); this.way = 'stick'; this.off = {};      // off: buttons that are not on the picture
      this.P = { glass: true, connected: true, mapping: 'standard', id: 'fingers', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), behind: false }; this.begin();
    }
    begin() { this.drop(); this.lever = START; }
    // all fingers are gone: another page, another window, a call. The lever stays
    drop() { this.f.clear(); this.stick = null; this.stop = false; this.once = {}; this.sx = this.sy = this.dx = this.dy = 0; }
    // what is meant at this place: the button whose edge is nearest, the lever, or nothing
    at(x, y) {
      const L = this.L, V = L.lever, g = GRIP * L.u; let id = '', best = g; for (const n in L.B) { const b = L.B[n], d = Math.hypot(x - b.x, y - b.y) - b.r; if (!this.off[n] && d < best) { best = d; id = n; } }
      return id || (!this.off.lever && Math.abs(x - V.x) < V.w + g && y > V.y0 - 20 * L.u && y < V.y1 + 25 * L.u ? 'lever' : '');
    }
    tapAt(x, y) { const q = this.L.taps.find((t) => (t.r ? Math.hypot(x - t.x, y - t.y) < t.r : Math.abs(x - t.x) < t.w && Math.abs(y - t.y) < t.h)); return q ? q.id : ''; }
    down(id, x, y) {
      const L = this.L, f = { job: this.at(x, y), x, y, x0: x, y0: y, t: this.clock(), far: 0, tap: '' }; this.f.set(id, f);
      if (f.job === 'lever') { this.pull(y); return f; } if (f.job) { if (f.job !== 'target') this.once[f.job] = true; return f; }      // (TARGET waits: a tap is the next one, a hold looks at it)
      f.tap = this.tapAt(x, y); if (this.way === 'drag') f.job = 'drag'; else if (x < L.zone.x && y > L.zone.y && !this.stick) { f.job = 'stick'; this.stick = { id, x, y }; } return f;
    }
    move(id, x, y) {
      const f = this.f.get(id); if (!f) return null; if (f.job === 'drag') { this.dx += x - f.x; this.dy += y - f.y; } f.x = x; f.y = y; f.far = Math.max(f.far, Math.hypot(x - f.x0, y - f.y0));
      if (f.job === 'lever') this.pull(y); else if (f.job === 'stick') this.push(x, y); return f;
    }
    up(id, gone) {
      const f = this.f.get(id); if (!f) return null; this.f.delete(id); const quick = !gone && this.clock() - f.t < TAP && f.far < (f.job === 'drag' ? 3 : 9) * this.L.u;      // (a finger that aims makes small strokes all the time)
      if (f.job === 'stick') { this.stick = null; this.sx = this.sy = 0; } else if (f.job === 'lever' && ![...this.f.values()].some((q) => q.job === 'lever')) this.stop = false; else if (f.job === 'target' && !gone && this.clock() - f.t < HOLD) this.once.target = true;
      if (f.tap && quick) this.once[f.tap] = true; return f;
    }
    // the stick: from where the thumb landed. Beyond its reach the middle comes along, so a thumb that turns back is obeyed at once; near an edge of the glass the way there is shorter
    push(x, y) {
      const s = this.stick, L = this.L, R = L.reach, side = (d, a, b) => (d < 0 ? clamp(a, 18, R) : clamp(b, 18, R)); let dx = (x - s.x) / side(x - s.x, s.x - 6, L.w - s.x - 6), dy = (y - s.y) / side(y - s.y, s.y - 6, L.h - s.y - 6);
      const l = Math.hypot(dx, dy); if (l > 1) { s.x += (x - s.x) * (1 - 1 / l); s.y += (y - s.y) * (1 - 1 / l); dx /= l; dy /= l; } this.sx = dx; this.sy = dy;
    }
    // the lever: the speed, and at the very bottom the brake for as long as the finger stays there
    pull(y) { const V = this.L.lever, v = (V.y1 - y) / (V.y1 - V.y0); this.lever = v > 0.96 ? 1 : v < 0.03 ? 0 : v; this.stop = y > V.y1 + 2 * this.L.u; }
    // how much of a turn that is, as the axes of a gamepad: up on the glass is nose up, the ship flies where the thumb points (decided on 2026-12-30; PITCH turns it round). A gamepad's stick
    // has a dead zone and a curve of its own (sf_controls.js): they are taken back here, so in every mode the thumb feels the same
    axes() {
      const l = Math.hypot(this.sx, this.sy); if (l <= REST) return [0, 0]; const k = Math.pow((Math.min(1, l) - REST) / (1 - REST), BEND) / l, [dz, c] = SF.stickCurve ? SF.stickCurve() : [0, 1];
      return [this.sx * k, -this.sy * k].map((v) => (Math.abs(v) < 1e-4 ? 0 : Math.sign(v) * (dz + (1 - dz) * Math.pow(Math.abs(v), 1 / c))));
    }
    held(job) { for (const f of this.f.values()) if (f.job === job) return f; return null; }
    // what the fingers moved the aim by since the last question (px)
    slid() { const d = [this.dx, this.dy]; this.dx = this.dy = 0; return d; }
    // PAD: which button of the one table each of ours is (SF.PAD_BUTTONS)
    pad(take, still) {
      const P = this.P, b = P.buttons, t = this.held('target'), set = (id, v) => { const q = b[SF.PAD_BUTTONS[id][0]]; if (q) { q.value = v; q.pressed = v > 0.5; } }; for (const q of b) { q.value = 0; q.pressed = false; }
      P.axes[0] = P.axes[1] = 0; P.behind = false; if (still) { if (take) this.once = {}; return P; } [P.axes[0], P.axes[1]] = this.axes();
      for (const id in PAD) if (this.once[id] || (id !== 'target' && this.held(id))) set(PAD[id], 1);
      if (t && this.clock() - t.t >= HOLD) set('eyes', 1); P.behind = !!this.held('behind'); set('thrust', this.stop ? 0 : this.lever); set('brake', this.stop ? 1 : 0); if (take) this.once = {}; return P;
    }
  }
  const PAD = { fire: 'fire', weapon: 'nextWeapon', target: 'cycleTarget', ecm: 'ecm', camera: 'camera', pause: 'pause', map: 'map' };

  // the display on a phone, asked by SF.Visor.layout: held in two hands it is small and near, so its letters get a fifth larger, and from behind the ship the round map stands
  // under the score, where no thumb lies on it, and the weapon is written on its button only. A tablet keeps the display of a computer
  const PHONE = {
    h: 600, wide: { slim: 1262, tactical: 1290 },      // (units: less width, and the score meets the goal line)
    place(L) {
      const B = L.B; L.arrow[1] = Math.min(L.arrow[1], L.cy - 146); if (L.look === 'clean') { L.ring = 186; B.speed[0] += 42; B.height[0] -= 42; } if (L.look !== 'behind') return;
      L.radar.y = 146; B.radar = [B.radar[0], 72, B.radar[2], B.radar[3]]; B.hunt[1] = 220; B.wing[1] = 240; B.weapon[0] = L.W + 60;
    },
  };
  SF.touchDisplay = (w, h, look) => { if (!SF.touch.on || w <= h || h >= 560) return null; PHONE.w = PHONE.wide[look] || 1222; return PHONE; };

  SF.Touch = { layout, corners, Hand, START, HOLD, TAP, REACH, REST, BEND, PAD, PHONE };
  const T = SF.touch = { on: false, live: '', hand: new Hand(), L: null, pad: (take) => (T.live ? T.hand.pad(take, T.live !== 'fly') : null) };

  const S = (d, more) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + (more || '') + (d ? '<path d="' + d + '"/>' : '') + '</svg>';
  const ICON = {
    fire: S('M12 2v5M12 17v5M2 12h5M17 12h5', '<circle cx="12" cy="12" r="6"/>'), target: S('M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5', '<circle class="sft-f" cx="12" cy="12" r="1.6"/>'),
    ecm: S('M12 11v10M8 4.500a5 5 0 0 0 0 7M16 4.500a5 5 0 0 1 0 7M5 2a9 9 0 0 0 0 12M19 2a9 9 0 0 1 0 12', '<circle class="sft-f" cx="12" cy="8" r="1.7"/>'), camera: S('M2 12q10 -10.500 20 0q-10 10.500 -20 0z', '<circle cx="12" cy="12" r="3"/>'),
    pause: S('', '<path class="sft-f" d="M7 5h3.200v14H7zM13.800 5H17v14h-3.200z"/>'), whole: S('M4 9.500V4h5.500M4 4l6 6M20 9.500V4h-5.500M20 4l-6 6M4 14.500V20h5.500M4 20l6 -6M20 14.500V20h-5.500M20 20l-6 -6'), map: S('M3 6l6 -2.500 6 2.500 6 -2.500v14.500l-6 2.500 -6 -2.500 -6 2.500zM9 3.500v14.500M15 6v14.500'), behind: S('M19 5v6q0 4 -4 4H5M9.500 10.500L5 15l4.500 4.500'),
  };
  const LASER = '<path class="sft-f" d="M7.200 3h2.800v11H7.200zM14 10h2.800v11H14z"/>', NAMES = ['LASER', 'ATG', 'ATA', 'BOMB', 'BEAM', 'MULTI', 'MINE', 'ECM'], SAYS = { fire: 'FIRE', target: 'TARGET', ecm: 'ECM', behind: 'BEHIND' };
  // the glass as a drawing for HELP and CONTROLS, by the same function that places the real thing. data-touch: the actions of sf_keys.js that a part stands for
  SF.touchSvg = function () {
    const big = T.on && root.innerWidth ? Math.min(root.innerWidth, root.innerHeight) >= 560 : false, w = big ? 1180 : 844, h = big ? 820 : 390, map = big ? { x: 86, y: 738, r: 54 } : { x: 56, y: 95, r: 38 }, L = layout(w, h, { round: map, rack: { x: w / 2 - 60, y: h - (big ? 78 : 54), w: 120, h: 27 } }), B = L.B, u = L.u, z = big ? 1.4 : 1;
    const part = (ids, s) => '<g class="sf-tp" data-touch="' + ids + '">' + s + '</g>', word = (x, y, s, a) => '<text x="' + x.toFixed(0) + '" y="' + y.toFixed(0) + '" text-anchor="' + (a || 'middle') + '" font-size="' + 15 * z + '">' + s + '</text>', ring = (b, r) => '<circle cx="' + b.x.toFixed(1) + '" cy="' + b.y.toFixed(1) + '" r="' + (r || b.r).toFixed(1) + '"/>';
    const icon = (id, b, k) => { const s = b.r * (k || 0.96); return '<g class="sf-ti" transform="translate(' + (b.x - s / 2).toFixed(1) + ' ' + (b.y - s / 2).toFixed(1) + ') scale(' + (s / 24).toFixed(3) + ')">' + (ICON[id] || LASER).replace(/^<svg[^>]*>|<\/svg>$/g, '') + '</g>'; }, V = L.lever, K1 = L.stick, m = (V.y1 - V.y0) * 0.2;
    const btn = (id, ids, say, at) => part(ids, ring(B[id]) + icon(id, B[id], id === 'fire' ? 0.8 : 0.96) + (at === 'side' ? word(B[id].x - B[id].r - 7, B[id].y + 5 * z, say, 'end') : word(B[id].x, B[id].y + (at ? B[id].r + 16 * z : 33 * u), say)));
    return '<svg class="sf-glassy" viewBox="-10 -10 ' + (w + 20) + ' ' + (h + 20) + '" role="img" aria-label="What the fingers do on the glass"><rect class="sf-tg" x="0" y="0" width="' + w + '" height="' + h + '" rx="' + 26 * z + '"/>' +
      part('rollLeft rollRight pitchUp pitchDown', ring(K1) + ring({ x: K1.x + 20 * u, y: K1.y - 12 * u, r: K1.r * 0.43 }) + word(K1.x, K1.y + K1.r + 19 * z, 'STEER')) + part('map', ring(map) + '<path class="sf-ti" d="M' + map.x + ' ' + (map.y - 9) + 'l6 15 -6 -4 -6 4z"/>' + word(map.x + map.r + 8, map.y + 5, 'MAP', 'start')) +
      part('thrust brake', '<path d="M' + V.x + ' ' + V.y0.toFixed(0) + 'V' + V.y1.toFixed(0) + '"/><rect x="' + (V.x - V.w).toFixed(0) + '" y="' + (V.y0 + m - 8 * u).toFixed(0) + '" width="' + (2 * V.w).toFixed(0) + '" height="' + (16 * u).toFixed(0) + '" rx="5"/>' + word(V.x + V.w, V.y0 - 14 * u, 'SPEED', 'end') + word(V.x + V.w, V.y1 + 22 * u, 'BRAKE', 'end')) +
      btn('fire', 'fire', 'FIRE') + btn('weapon', 'nextWeapon', big ? '' : 'WEAPON', 'side') + (big ? part('nextWeapon', word(B.weapon.x, B.weapon.y + B.weapon.r + 16 * z, 'WEAPON')) : '') + btn('target', 'cycleTarget eyes', 'TARGET', 'side') + btn('ecm', 'ecm', 'ECM', 'side') + btn('camera', 'camera rearView', 'EYE', 'under') + btn('pause', 'pause controls', 'MENU', 'under') + (big ? btn('map', 'map', 'MAP', 'under') + btn('behind', 'rearView', 'BEHIND', 'side') : '') +
      part('recipes', [0, 1, 2, 3].map((i) => '<path d="M' + (w / 2 - 48 + i * 32) + ' ' + (h - (big ? 78 : 54)) + 'l8 9 -8 9 -8 -9z"/>').join('') + word(w / 2, h - (big ? 40 : 18), 'CRYSTALS')) + '</svg>';
  };

  // ================================================================================================================ the page
  const doc = root.document; if (!SF.addPart || !doc || !doc.body) return;
  const K = SF.keymap, small = () => Math.min(root.innerWidth, root.innerHeight) < 560, coarse = () => !!(root.matchMedia && root.matchMedia('(pointer: coarse)').matches);
  let app = null, E = null, sig = '', wanted = '', turned = false, left = false, ours = false, away = false, kept = false;      // away: a gamepad or a mouse has the ship; kept: our entry stands in the browser's history

  // fingers are used, or not any more
  function fingers(on) {
    if (T.on === on) return; T.on = on; doc.body.classList.toggle('sf-touch', on); T.hand.drop(); if (!on) { T.live = ''; show(''); } if (on) build(); else if (turned) hold(false);
    if (SF.Visor && SF.Visor.live) SF.Visor.live.L = null; sig = ''; if (K) { K.fingers = on; K.told(); }      // (the display and every text that names a key: once more)
  }
  T.fingers = fingers;
  // something else is in the hand now: a phone or a tablet stays one, only the controls go until the next touch
  const leave = () => { if (coarse()) { away = true; show(''); } else fingers(false); };

  function build() {
    if (E) return; const at = (cls, html, into) => { const d = doc.createElement('div'); d.className = cls; d.innerHTML = html || ''; into.appendChild(d); return d; };
    E = { all: doc.createElement('div'), b: {} }; E.all.id = 'sf-touch'; E.all.hidden = true; doc.body.appendChild(E.all); E.fly = at('sft-fly', '', E.all);
    E.stick = at('sft-stick', '<i></i><b>STEER</b>', E.fly); E.knob = E.stick.firstChild; E.lever = at('sft-lever', '<b>SPEED</b><u></u><i></i><s>BRAKE</s>', E.fly); E.bar = E.lever.querySelector('u'); E.grip = E.lever.querySelector('i');
    for (const id of ['fire', 'weapon', 'target', 'ecm', 'camera', 'pause', 'map', 'behind']) { E.b[id] = at('sft-b sft-' + id, (ICON[id] || S('', LASER)) + (SAYS[id] ? '<b>' + SAYS[id] + '</b>' : id === 'weapon' ? '<b></b><u></u>' : ''), E.fly); }
    E.watch = at('sft-watch', WATCH.map((q) => '<button type="button" tabindex="-1" data-do="' + q[0] + '">' + q[1] + '</button>').join(''), E.all);
    // the way back to the whole screen (the author's wish of 2026-12-31: who had left it found no way back). A real button, over the flight and over a battle one watches: the browser gives
    // the whole screen only to a tap of its own, and the hand above swallows every touch that is not on a button
    E.whole = doc.createElement('button'); E.whole.type = 'button'; E.whole.className = 'sft-whole'; E.whole.tabIndex = -1; E.whole.setAttribute('aria-label', 'Full screen'); E.whole.innerHTML = ICON.whole; E.whole.hidden = true; E.all.appendChild(E.whole);
    E.whole.addEventListener('click', () => whole(true));
    E.turn = at('sft-turn', '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="21" y="8" width="22" height="40" rx="4"/><path d="M50 34a22 22 0 0 1 -20 24M35 53l-6 5 6 5"/></svg><b>TURN YOUR PHONE</b><span>The flight waits. It needs the long side.</span>', doc.body); E.turn.id = 'sf-turn'; E.turn.hidden = true;
    const z = E.all, on = (n, f) => z.addEventListener(n, f, { passive: false }), stop = (e) => { if (e.cancelable) e.preventDefault(); };
    // (the browser's own gestures, its picture of a mouse and the magnifying glass of an iPhone all begin with these)
    for (const n of ['touchstart', 'touchmove', 'touchend', 'contextmenu', 'gesturestart']) on(n, (e) => { if (!(e.target.closest && e.target.closest('button'))) stop(e); });
    on('pointerdown', (e) => { if (e.pointerType === 'mouse') { leave(); return; } if (e.target.closest && e.target.closest('button')) return; stop(e); down(e); });
    on('pointermove', (e) => { if (e.pointerType !== 'mouse') { const f = T.hand.move(e.pointerId, e.clientX, e.clientY); if (f) slide(f); } });
    on('pointerup', (e) => { T.hand.up(e.pointerId); if (app) app.audio.unlock(); if (T.hand.once.recipes) { T.hand.once.recipes = false; if (T.live === 'fly' && SF.panels) SF.panels.toggleBook(true); } }); on('pointercancel', (e) => T.hand.up(e.pointerId, true)); on('lostpointercapture', (e) => T.hand.up(e.pointerId, true));
    E.watch.addEventListener('click', (e) => { const q = e.target.closest('[data-do]'); if (q && app && app.watching) app.battle.key(q.dataset.do); });
  }
  const WATCH = [['battlePrev', '\u25c2 SHIP'], ['battleNext', 'SHIP \u25b8'], ['battleView', 'VIEW'], ['battleAuto', 'AUTOMATIC'], ['battleFree', 'FREE CAMERA'], ['battleMarks', 'MARKS'], ['battleHide', 'HIDE ALL'], ['battleJoin', 'JOIN'], ['battleMenu', 'MENU']];

  function down(e) {
    const H = T.hand; if (!T.live) return; const cam = SF.parts.find((p) => p.id === 'killcam');
    if (T.live === 'watch') { if (app.battle.hud.hidden) { app.battle.key('battleHide'); return; } app.battle.hud.wake(); }
    const f = H.down(e.pointerId, e.clientX, e.clientY); if (f.job && f.job !== 'stick' && f.job !== 'drag' && f.job !== 'lever' && cam && cam.on) cam.end(app, true);      // (a button ends the look at an explosion, as a key does)
    if (f.job === 'stick' && E) E.stick.classList.add('sft-known');
  }
  // the aim follows the finger; for the observer the free side of the glass turns the camera
  function slide(f) {
    if (T.live === 'watch') { if (f.job === '' && app.observer && app.observer.on) { app.observer.look((f.x - (f.lx === undefined ? f.x0 : f.lx)) * DRAG, (f.y - (f.ly === undefined ? f.y0 : f.ly)) * DRAG, true, 0); f.lx = f.x; f.ly = f.y; } return; }
    if (f.job !== 'drag') return; const [x, y] = T.hand.slid(); app.mouse.move(x * DRAG, y * DRAG, app.ctrl.invertPitch);
  }

  // ---- what is on the picture now
  const state = (a) => (!T.on || away || a.mode !== 'flight' || a.attract || a.paused || a.ended || a.loading || a.top || a.photo || a.scripted || !a.session || (a.ui && a.ui.mapOpen) || (a.front && a.front.isOpen) || (SF.panels && SF.panels.bookOn()) ? '' : a.watching ? (a.session.idle ? '' : 'watch') : 'fly');
  function show(s) {
    if (s === wanted) return; wanted = s; T.live = s; T.hand.drop(); if (!E) return; E.all.hidden = !s; E.fly.hidden = s !== 'fly' && !observes(); E.watch.hidden = s !== 'watch'; E.all.classList.toggle('sft-w', s === 'watch');
  }
  const observes = () => !!(app && app.watching && app.observer && app.observer.on);
  // the flight stands still while the phone is held upright
  function hold(on) { turned = on; if (app) app.still = on; if (E) E.turn.hidden = !on; }
  function place() {
    const V = SF.Visor && SF.Visor.live, D = V && V.look && V.L ? V.L : null, w = root.innerWidth, h = root.innerHeight, more = wants(), s = [w, h, D && D.look, D && D.k, D && D.radar.y, T.live, !!(app && app._inside), more].join(); if (s === sig) return; sig = s;
    let o = D ? corners(D) : {}; if (!D && doc.getElementById('ui-minimap')) { const r = doc.getElementById('ui-minimap').getBoundingClientRect(); if (r.width) o = { low: r.top > h * 0.5 ? [[r.left, r.right, r.top]] : [], round: { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 } }; }
    o.whole = more; const L = T.L = T.hand.L = layout(w, h, o), box = (e, x, y, r) => { e.style.left = (x - r).toFixed(1) + 'px'; e.style.top = (y - r).toFixed(1) + 'px'; e.style.width = e.style.height = (2 * r).toFixed(1) + 'px'; };
    E.all.style.setProperty('--u', L.u.toFixed(3)); const Z = doc.documentElement.style; Z.setProperty('--sft-fps', L.fps.toFixed(0) + 'px'); if (L.fpsY == null) Z.removeProperty('--sft-fpy'); else Z.setProperty('--sft-fpy', L.fpsY.toFixed(0) + 'px'); E.all.classList.toggle('sft-tablet', L.tablet);
    for (const id in E.b) { const b = L.B[id]; E.b[id].hidden = !b; if (b) box(E.b[id], b.x, b.y, b.r); } T.hand.off = { lever: T.live === 'watch' }; for (const id in E.b) if (!L.B[id] || T.live === 'watch') T.hand.off[id] = true;
    E.whole.hidden = !L.whole; if (L.whole) box(E.whole, L.whole.x, L.whole.y, L.whole.r);
    const V2 = L.lever; E.lever.style.left = (V2.x - V2.w).toFixed(1) + 'px'; E.lever.style.top = V2.y0.toFixed(1) + 'px'; E.lever.style.width = (2 * V2.w).toFixed(1) + 'px'; E.lever.style.height = (V2.y1 - V2.y0).toFixed(1) + 'px'; E.now = {};
  }
  const put = (k, v, f) => { if (E.now[k] !== v) { E.now[k] = v; f(v); } }, lit = (id, on) => put('lit' + id, on, (v) => E.b[id].classList.toggle('sft-on', v));
  function draw() {
    const H = T.hand, L = T.L, s = H.stick, R = L.stick, x = s ? s.x : R.x, y = s ? s.y : R.y, k = R.r * 0.86;
    put('stick', (x | 0) + ',' + (y | 0), () => { E.stick.style.transform = 'translate(' + (x - R.r).toFixed(1) + 'px,' + (y - R.r).toFixed(1) + 'px)'; }); put('push', H.sx.toFixed(2) + ',' + H.sy.toFixed(2), () => { E.knob.style.transform = 'translate(' + (H.sx * k).toFixed(1) + 'px,' + (H.sy * k).toFixed(1) + 'px)'; });
    put('steers', !!s, (v) => E.stick.classList.toggle('sft-on', v)); const v = H.lever, n = L.lever.y1 - L.lever.y0;
    put('lever', v.toFixed(3), () => { E.grip.style.transform = 'translateY(' + (n * (1 - v)).toFixed(1) + 'px)'; E.bar.style.transform = 'scaleY(' + v.toFixed(3) + ')'; }); put('pulls', !!H.held('lever'), (q) => E.lever.classList.toggle('sft-on', q)); put('stop', H.stop, (q) => E.lever.classList.toggle('sft-stop', q));
    for (const id in E.b) lit(id, !!H.held(id));
  }
  const hide = (id, on) => { T.hand.off[id] = on || !T.L.B[id]; put('hide' + id, on, (v) => E.b[id].classList.toggle('sft-no', v)); };
  // the values on the buttons, from the HUD's data. A button that would do nothing now is not there
  function values(d) {
    const W = (d.ship && d.ship.perf && d.ship.perf.weapons) || [], w = d.weapon | 0, bay = !!(d.mission && d.mission.docked), film = /^(zoomin|missioncompleted|gameover)/.test(d.status || ''), dead = !!d.dead, L = T.L, idle = bay || dead, aims = !!(SF.aimOptions.leadMark || SF.aimOptions.softAim || (SF.lockOptions && SF.lockOptions.stickyLock));
    put('w', w, () => { E.b.weapon.querySelector('svg').innerHTML = w ? '<g class="sft-f">' + SF.WEAPON_SVG[w] + '</g>' : LASER; E.b.weapon.querySelector('b').textContent = NAMES[w]; }); put('n', w ? W[w] | 0 : 'LV ' + (W[0] | 0), (v) => { E.b.weapon.querySelector('u').textContent = v; });
    hide('ecm', idle || !(L.tablet || (d.incoming > 0 && (W[7] | 0) > 0))); hide('target', idle || !aims); hide('weapon', idle); hide('camera', idle); if (L.B.behind) hide('behind', idle); if (L.B.map) hide('map', false);
    put('alarm', d.incoming > 0 && (W[7] | 0) > 0, (v) => E.b.ecm.classList.toggle('sft-now', v)); put('none', !(W[7] | 0), (v) => E.b.ecm.classList.toggle('sft-dim', v)); T.hand.off.lever = idle;
    put('film', film, (v) => E.fly.classList.toggle('sft-film', v)); put('idle', idle, (v) => E.fly.classList.toggle('sft-bay', v)); put('dead', dead, (v) => E.b.fire.classList.toggle('sft-dim', v)); put('way', T.hand.way, (v) => E.stick.classList.toggle('sft-no', v === 'drag'));
  }

  // the back gesture of a phone is its Esc: a thumb that slides in from the edge must not throw a pilot out of his mission. One entry of ours lies on top of the browser's history;
  // going back takes it away, and that closes what lies on top, stops the flight or goes one page back. On the title page nothing is left to close: the next one leaves
  function esc() {
    const a = app, F = a.front; if (SF.panels && SF.panels.bookOn()) SF.panels.toggleBook(false); else if (a.ui && a.ui.mapOpen) a.ui.toggleMap(); else if (T.live) a.api.pause(); else if (F && F.isOpen && !/^(title|first|loading)$/.test(F.screen)) F.goBack(); else return false; return true;
  }
  function keep() { if (kept) return; try { root.history.pushState({ sf: 'flight' }, ''); kept = true; } catch (e) { /* a page from the disk may be refused */ } }

  // the whole screen, lying down: a phone, when a flight begins (the browser wants a tap for it). Where it says no, nothing happens; who leaves it is not asked again,
  // and finds a button for the way back (force: that button, on a phone and on a tablet)
  const wants = () => !!(doc.documentElement.requestFullscreen && coarse() && !doc.fullscreenElement);
  function whole(force) {
    const e = doc.documentElement; if (doc.fullscreenElement || !e.requestFullscreen || (!force && (!T.on || !small() || left))) return; ours = true; if (force) left = false;
    try { Promise.resolve(e.requestFullscreen({ navigationUI: 'hide' })).then(() => { const o = root.screen && root.screen.orientation; return o && o.lock ? o.lock('landscape') : null; }).catch(() => {}); } catch (x) { /* no full screen here */ }
  }

  SF.addPart({
    id: 'touch',
    boot(a) {
      app = T.app = a; if (coarse()) fingers(true);
      root.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch' || (T.on && !away)) return; away = false; fingers(true); if (state(a) === 'fly') e.preventDefault(); }, { capture: true, passive: false });      // (else the touch would be a click as well, and take the mouse)
      const back = () => { if (T.on && !coarse()) fingers(false); }; root.addEventListener('keydown', back, true); root.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) back(); }, { capture: true, passive: true });
      root.addEventListener('blur', () => T.hand.drop()); doc.addEventListener('visibilitychange', () => { T.hand.drop(); if (doc.hidden && T.live === 'fly') a.api.pause(); });      // (another app, a call: the flight waits)
      doc.addEventListener('click', (e) => { if (!T.on) return; if (coarse()) keep(); if (SF.panels && SF.panels.bookOn()) { SF.panels.toggleBook(false); return; } if (a.front && e.target.closest && !e.target.closest('#sf-touch') && (a.front.screen === 'loading' || !a.front.isOpen)) whole(); });
      root.addEventListener('popstate', () => { if (!kept) return; kept = false; if (esc()) keep(); });
      doc.addEventListener('fullscreenchange', () => { if (!doc.fullscreenElement && ours) left = true; });
      const O = SF.Observer && SF.Observer.prototype; if (O) { const pad = O.pad; O.pad = function () { const P = pad.call(this); if (T.live === 'watch') { const g = T.hand; P.x = P.x || g.sx; P.y = P.y || -g.sy; } return P; }; }      // (the free camera of a battle flies by the same stick)
    },
    start() { T.hand.begin(); if (E) E.now = {}; sig = ''; if (T.on && coarse()) keep(); }, stop() { show(''); T.hand.drop(); if (turned) hold(false); },
    // the finger has the aim, or nobody has the mouse: a tap never takes it
    steer(a) { if (T.live !== 'fly') return; const M = a.mouse; if (T.hand.way === 'drag') { if (!M.on) M.engage(a.ship, true); M.locked = true; } else if (M.on) M.release(); },
    frame(a) {
      if (!T.on) return; const s = state(a), tall = s === 'fly' && small() && root.innerHeight > root.innerWidth; if (tall !== turned) { hold(tall); } if (turned && !a.still) a.still = true;
      T.hand.way = a.opts.touch === 'drag' ? 'drag' : 'stick'; show(turned ? '' : s); if (!s) a._hand = null; if (!T.live || !E) return;      // (_hand: nobody asks a phone for the lock of a mouse)
      place();
      const o = observes(); put('observes', o, (v) => { E.fly.hidden = T.live !== 'fly' && !v; }); draw(); if (T.live === 'watch') put('told', a.battle.hud.t > a.battle.hud.keysUntil, (v) => E.watch.classList.toggle('sft-no', v));
      const pads = root.navigator && root.navigator.getGamepads ? root.navigator.getGamepads() : null; if (pads && !T.hand.f.size) for (const g of pads) if (g && g.connected && (g.buttons.some((q) => q.pressed) || g.axes.some((v) => Math.abs(v) > 0.6))) { leave(); return; }
    },
    data(a, d) { if (T.live === 'fly' && E && T.L && E.now) values(d); },
  });
})(typeof window !== 'undefined' ? window : globalThis);
