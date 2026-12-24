// tools/film_shots.js — the shots of the film and of the loops, and the order they stand in (tools/film.js takes them and puts them together).
//
// A shot is the real page with a real flight in it. Two kinds of pilots: PILOT is the one of tests/pilot.js, who flies whole missions with the page's own mouse, throttle and trigger;
// HAND flies the few ways that are laid out here, with the same controls. The clock begins when the world is there, and everything is seeded: a shot can be taken again and is the same.
//   q       the address of the page (?mission=, ?map=, ?battle=)      seed    for everything that is chance       ship    how far the ship has grown (sf_hangar.js), opts: other options
//   skip    seconds that are flown before the camera runs             len     seconds that are taken               tail    seconds of sound after the last picture
//   set     JavaScript, once, before the clock runs: A the game's app, F the clock (tools/film_page.js), K the kit to fly with       tick    before every step of the game: t seconds, V its memory
//   near    [times, x, y]: only this part of the picture is taken, as with a longer lens
//   fps     another number of pictures a second than 30, sub: steps of the page in each of them (2)      done    missions that are finished already
//   over    the display is in the picture       dom    the whole page is, with its menu       menu    the page stays in its menu
'use strict';
const PILOT = (seed, more) => 'const V = K.pilot(2, { seed: ' + seed + ' }); F.each = () => V();' + (more || '');
const none = { atg: 0, ata: 0, bomb: 0, beam: 0, multi: 0, mine: 0, ecm: 0 }, OLD_HAND = { laser: 7, shields: 7, engine: 6, control: 5 }, calm = { fighters: false };

// a straight way over a place: x, y, height over the ground, heading (degrees, 0 north, 90 west), a turn in degrees a second, speed. The nose goes over what lies ahead
const pass = (map, x, y, up, h, turn, more) => Object.assign({ q: '?map=' + map, seed: 5, opts: calm, ship: { laser: 4, shields: 6, engine: 6, control: 6 }, skip: 0.1, warm: 0.1, len: 2.6, tail: 0.6,
  set: `A.ship.god = true; K.put(${x}, ${y}, K.land(${x}, ${y}) + ${up}, ${h}, 0, 2200); K.h0 = ${h};`,
  tick: `K.hand(); const s = A.ship, a = K.h0 * Math.PI / 180; K.h0 += ${turn} / 25; K.h = K.h0 + ${turn * 0.35}; let L = 0; for (const d of [2, 5, 9, 14]) L = Math.max(L, K.land(s.x - Math.sin(a) * d, s.y - Math.cos(a) * d)); K.p = Math.max(-14, Math.min(16, (L + ${up} - s.z) * 6)); K.gas = 1;` }, more);
// beside a row of houses that hang together: the first one is shot, the fall runs along the row, and he flies with it
const ROW = { N: [0, 0, -1], S: [180, 0, 1], W: [90, -1, 0], E: [270, 1, 0] };
const row = (map, x, y, dir, side, up, more) => {
  const [h, dx, dy] = ROW[dir], nx = -dy, ny = dx, sx = x - dx * 13 + nx * side, sy = y - dy * 13 + ny * side; return Object.assign({ q: '?map=' + map, seed: 5, opts: calm, ship: OLD_HAND, skip: 0.1, warm: 0.1, len: 5, tail: 2,
    set: `A.ship.god = true; K.put(${sx}, ${sy}, Math.max(K.land(${sx}, ${sy}), K.land(${x}, ${y})) + ${up}, ${h}, 0, 1900);`,
    tick: `K.hand(); const s = A.ship; K.fire = t < 1; if (t < 1) { K.aim(${x}, ${y}, K.land(${x}, ${y}) + 0.7); K.gas = 0.5; } else { const L = Math.max(K.land(s.x + ${dx * 4}, s.y + ${dy * 4}), K.land(s.x + ${dx * 9}, s.y + ${dy * 9})) + ${up}; K.aim(${dx} ? s.x + ${dx * 10} : ${x + nx * side}, ${dy} ? s.y + ${dy * 10} : ${y + ny * side}, L); K.gas = 1; }` }, more);
};
const mission = (id, seed, from, to, more) => Object.assign({ q: '?mission=' + id, seed: 3, set: PILOT(seed), skip: from, len: to - from }, more);

const SHOTS = {
  // right through the mountain, over a base, through the next ridge and out to the sea
  dig: { q: '?map=EARTH1_E_11E_11', seed: 5, opts: calm, ship: OLD_HAND, skip: 0.2, warm: 0.2, len: 9.6, tail: 2, set: 'A.ship.god = true; K.put(198, 101, 1.6, -4, 0, 1300); K.h = -4; K.fire = true;', tick: 'K.hand(); K.p = Math.max(-8, Math.min(8, (1.6 - A.ship.z) * 9)); K.gas = 0.6; if (t > 7) K.fire = false;' },
  // bases that fall
  tower: row('ACADEMY1_M_09M_09', 152, 154, 'S', 2.2, 2.4, { len: 3.4 }),
  chain: row('ACADEMY1_M_09M_09', 234, 128, 'N', 2.2, 2.4, { len: 5.4 }),
  // fights
  night: mission('E/7', 1, 10.2, 14.2), dusk: mission('H/9', 1, 7.9, 13.8),
  // four friends beside him: he looks round (the right mouse button)
  wing: mission('M/10', 1, 6.4, 12.4, { vol: { engine: 90 }, set: PILOT(1, 'F.look = (t) => { const k = Math.max(0, Math.min(1, (t - 5) / 8)); A.mouse.right = true; A.mouse.lookX = 3.0 - 1.0 * k; A.mouse.lookY = 0.15; };') }),
  // the ship on its turntable (the page SHIP), as it is after so many missions
  hangar: { q: '', menu: true, seed: 5, opts: calm, mix: { 'pick.level': 9 }, ship: { laser: 0, shields: 1, engine: 0, control: 0, stock: none }, skip: 0.6, warm: 0.6, len: 4, tail: 1.5,
    set: `A.front.show('ship'); const css = document.createElement('style'); css.textContent = '.sf-shipview { position: fixed !important; left: 11vw !important; top: 6vh !important; width: 78vw !important; height: 84vh !important; }'; document.head.appendChild(css); SF.stage.LIGHT.ship = SF.stage.LIGHT.off;
      const S = (l, stock) => Object.assign(SF.hangar.bare(), { laser: l, shields: l, engine: l, control: l, stock: Object.assign(${JSON.stringify(none)}, stock) }), L = [[1.1, S(3, { atg: 10 })], [1.6, S(5, { atg: 20, ata: 20 })], [2.1, S(7, { atg: 20, ata: 20, bomb: 5, multi: 8, ecm: 10, mine: 5 })]]; let n = 0;
      F.look = (t) => { SF.garage.part = ''; while (L.length && t >= L[0][0]) { A.keeper.set(L.shift()[1]); A.audio.play('pick.level', { rate: 1 + 0.12 * n++ }); } };` },
  mega: { q: '?map=EARTH1_E_11E_11', seed: 5, opts: calm, ship: { laser: 7, shields: 7, engine: 7, control: 7, pods: 2, stock: Object.assign({}, none, { atg: 20, ata: 20, bomb: 5, multi: 8 }) }, near: [1.55, 0.5, 0.66], vol: { engine: 82 }, skip: 0.7, warm: 0.7, len: 3.4, tail: 1.5,
    set: `A.ship.god = true; const h = 60, a = h * Math.PI / 180, R = SF.ROT / 360; A._pin = () => { const s = A.ship, t = F.now(); s.x = SF.wrap(118 - Math.sin(a) * t * 11); s.y = SF.wrap(250 - Math.cos(a) * t * 11); s.z = 8 + 0.05 * Math.sin(t * 2); s.x_rot = Math.round(h * R) & SF.ROT_LIMIT; s.y_rot = 0; s.z_rot = Math.round(6 * Math.sin(t * 1.1) * R) & SF.ROT_LIMIT; s.x_dir = s.x_rot; s.y_dir = 0; s.speed = 1800; s.savePrev(); }; A._pin(); A.pose.reset(); A.pose.push(A.ship); A.chase.reset();
      F.look = (t) => { A.mouse.right = true; A.mouse.lookX = 1.15 - t * 0.42; A.mouse.lookY = 0.10; };`,
    tick: `K.keys.add('ShiftLeft'); const m = A.mouse; m.engage(A.ship, true); m.h = 60 * Math.PI / 180; m.p = 0; if (t > 1 && !V.on) { V.on = true; A.game.bonus.megaStart(40); }` },
  // six planets
  warrior: pass('WARRIOR1_BLNKBLNK', 92, 30, 2.4, 180, 0), ice: pass('BASIC_E_18E_18', 163, 200, 2.6, 90, 0), chemical: pass('CHEM1_BLNKBLNK', 132, 30, 2.4, 180, 0), metal: pass('DEATH1_BLNKBLNK', 116, 86, 2.2, 180, 10), plastic: pass('PLASTIC_TRNING', 230, 118, 2.6, 0, 10), earth: pass('EARTH2_M_21M_21', 132.2, 69.7, 2.6, 200, 0),
  // space
  rings: mission('T/8', 1, 3.2, 7.4), inside: mission('T/8', 1, 4.4, 8.4, { q: '?mission=T/8&cam=cockpit&look=glass', over: true }), hole: mission('H/12', 2, 11.4, 14.8), sun: mission('H/10', 1, 19.8, 23.9), net: mission('M/2', 1, 14.4, 18.2),
  station: mission('T/8', 3, 45.8, 50.4),
  // two fleets, watched. The camera of the battles films by itself (seed: which of its views). In the second one it begins afresh with the clock and throws the same dice every time; the first one may look
  // a little different when it is taken again: take it once more (--again) if you do not like it
  fleet: { q: '?battle=own&map=WARRIOR1_BLNKBLNK&f=12,mixed,3&e=12,mixed,3&rule=endless&seed=21', seed: 7, skip: 48.4, len: 4.4 },
  nova: { q: '?battle=own&map=BLANK_BLNKBLNK&f=8,mixed,5&e=8,mixed,5&rule=endless&seed=8', seed: 4, set: 'A.battleCam = new SF.CalmCam(A.world);', skip: 47.2, len: 3.2 },
  // home: through the frames of light into the bay of the mothership, and there he stays (the mission would be over: the film is not)
  dock: mission('M/11', 1, 47.6, 60, { tail: 1, set: PILOT(1, 'const st = A.game.combat.status; F.after = () => { if (st.status === "missioncompletedwait") st.count = Math.max(st.count, 60); };') }),
};

// ---- the order. from: the first picture of the piece, counted in its shot; n: how many; join: so many pictures of a soft change instead of a cut; lead, over: its sound begins earlier, or rings on
// into the next piece (seconds); db: louder or softer. A layer lies over the pieces: titles, darkness, light
const PLANETS = 18, film = [
  { id: 'dig', shot: 'dig', from: 3, n: 45 }, { id: 'lava', shot: 'dig', from: 84, n: 50 }, { id: 'sea', shot: 'dig', from: 167, n: 94, over: 0.8 },
  { id: 'tower', shot: 'tower', from: 4, n: 40, over: 0.9 }, { id: 'chain', shot: 'chain', from: 86, n: 46, over: 0.6 },
  { id: 'dusk', shot: 'dusk', from: 14, n: 36, over: 1.0 }, { id: 'night', shot: 'night', from: 22, n: 30, over: 1.0 }, { id: 'sunset', shot: 'dusk', from: 134, n: 24, over: 1.2 },
  { id: 'wing', shot: 'wing', from: 88, n: 62, over: 0.5 }, { id: 'fleet', shot: 'fleet', from: 40, n: 62, over: 1.4 },
  { id: 'hangar', shot: 'hangar', from: 6, n: 52 }, { id: 'mega', shot: 'mega', from: 3, n: 60, over: 0.8 },
  { id: 'warrior', shot: 'warrior', from: 18, n: PLANETS }, { id: 'ice', shot: 'ice', from: 0, n: PLANETS, over: 0.8 }, { id: 'chemical', shot: 'chemical', from: 44, n: PLANETS, over: 0.8 }, { id: 'metal', shot: 'metal', from: 6, n: PLANETS }, { id: 'plastic', shot: 'plastic', from: 22, n: PLANETS }, { id: 'earth', shot: 'earth', from: 1, n: PLANETS },
  { id: 'rings', shot: 'rings', from: 28, n: 44 }, { id: 'inside', shot: 'inside', from: 36, n: 50, over: 0.8 }, { id: 'hole', shot: 'hole', from: 30, n: 36 }, { id: 'sun', shot: 'sun', from: 34, n: 34, over: 0.8 }, { id: 'net', shot: 'net', from: 38, n: 38, over: 0.6 },
  { id: 'station', shot: 'station', from: 42, n: 56, over: 0.6 }, { id: 'nova', shot: 'nova', from: 24, n: 58, over: 1.6 }, { id: 'dock', shot: 'dock', from: 104, n: 240 },
];
const at = (id, k) => { let t = 0; for (const p of film) { t -= p.join || 0; if (p.id === id) return t + (k || 0); t += p.n; } throw new Error('no piece ' + id); };
// two lines of letters from picture a to picture b
const title = (a, b, one, two, more) => { const T = Object.assign({ a: one, b: two, at: 'tl' }, more), n = b - a; return { at: a, n, draw: (k) => [{ shade: [T.at, 0.55 * Math.min(1, k / 8, (n - k) / 6)] }, { title: T, in: k / 15, out: Math.max(0, (k - n + 6) / 6) }] }; };
const END = { text: ['The 1995 3DO game Star Fighter, rebuilt for your browser.', 'Free, nothing to install.'], url: 'idlebg.com/StarfighterWebGL', small: 'A fan project. Not connected with the owners of Star Fighter.' };
const FILM = { pieces: film, layers: [
  title(at('dig', 14), at('lava', 40), 'DIG THROUGH', 'MOUNTAINS'),
  { at: at('sea', 32), n: 62, draw: (k) => [{ shade: ['tl', 0.35 * Math.min(1, k / 12, (62 - k) / 5)] }, { logo: { sub: 'THE 1995 3DO GAME, REBUILT FOR YOUR BROWSER', y: 290, s: 150, subs: 43 }, in: k / 22, out: Math.max(0, (k - 57) / 5) }] },
  title(at('tower', 16), at('chain', 42), 'ALL 60', 'MISSIONS'), title(at('wing', 5), at('wing', 58), 'FLY WITH', 'WINGMEN'), title(at('hangar', 6), at('mega', 54), 'YOUR SHIP', 'GROWS'),
  title(at('warrior', 3), at('earth', PLANETS - 2), 'SIX', 'PLANETS'), title(at('rings', 4), at('rings', 41), 'AND', 'SPACE'),
  { at: at('dock', 120), n: 120, draw: (k) => [{ shade: ['all', 0.62 * Math.min(1, k / 16)] }, { end: END, in: Math.max(0, k - 5) / 30 }] },
], extra: [
  // sounds of the game's own set where the film turns a page: a rise and a blow for the name, six notes for six planets, more weight for the station, the last chord
  { id: 'ui.launch', at: at('sea', 32) - 39, db: 0 }, { id: 'big.nova', at: at('sea', 32) - 2, db: -9 }, ...['warrior', 'ice', 'chemical', 'metal', 'plastic', 'earth'].map((id, i) => ({ id: 'dock.gate', at: at(id, 1), rate: Math.pow(2, [-5, -3, 0, 2, 4, 7][i] / 12), db: 4 })),
  { id: 'exp.xl', at: at('station', 71 - 42), db: -6 }, { id: 'ui.complete', at: at('dock', 121), db: 2 },
] };

// ---- the loops: no sound, 4 to 6 seconds. wrap: so many pictures of the end run into the beginning; first: the picture it starts with; most: megabytes of the WebP. A flight has 20 pictures a second with three steps in each:
// the page then lives through the same moments as in the film (30 with two steps), and the flight is the same one
const short = (S, more) => Object.assign({}, S, { fps: 20, sub: 3, tail: 0.1 }, more), upTo = (id) => { const l = []; for (const q of ['T', 'E', 'M', 'H']) for (let i = 1; i < 16; i++) { if (q + '/' + i === id) return l; l.push(q + '/' + i); } return l; };
const menu = (id) => ({ q: '', menu: true, dom: true, fps: 25, seed: 5, done: upTo(id), ship: { laser: 4, shields: 5, engine: 4, control: 4 }, skip: 3, warm: 1.5, len: 2.4, tail: 0.1 });
Object.assign(SHOTS, { digLoop: short(SHOTS.dig, { len: 6 }), fightLoop: short(SHOTS.dusk), dockLoop: short(SHOTS.dock, { len: 7 }), menu1: menu('T/9'), menu2: menu('M/2'), menu3: menu('T/14') });
// most: megabytes of the WebP (the first picture of the README may weigh more than the ones further down), also: a second place for it
const LOOPS = {
  dig: { fps: 20, pieces: [{ shot: 'digLoop', from: 2, n: 110 }], wrap: 8, first: 64 },
  fight: { fps: 20, pieces: [{ shot: 'fightLoop', from: 3, n: 51 }, { shot: 'fightLoop', from: 70, n: 46, join: 3 }], wrap: 5, first: 19, most: 2.9 },
  dock: { fps: 20, pieces: [{ shot: 'dockLoop', from: 16, n: 118 }], wrap: 8, first: 70, most: 2.9, also: 'guide/pictures/05-docking-in.webp' },
  menu: { fps: 25, pieces: [{ shot: 'menu1', from: 0, n: 50 }, { shot: 'menu3', from: 0, n: 50, join: 8 }, { shot: 'menu2', from: 0, n: 50, join: 8 }], wrap: 8, first: 10, most: 3.6 },
};
const POSTER = [{ shot: 'dig', from: 108 }, { shade: ['tl', 0.5] }, { logo: { sub: 'THE 1995 3DO GAME, REBUILT FOR YOUR BROWSER', y: 300, s: 168, subs: 43 }, in: 1, out: 0 }];
module.exports = { SHOTS, FILM, LOOPS, POSTER };
