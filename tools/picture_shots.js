// tools/picture_shots.js — the photographs of workshop/picture/README.md: hours, weather, land, sea, clouds, blasts, fresh rock, the display, space, the three qualities. ULTRA, no display.
//
//   node tools/picture_shots.js                    every sheet, into workshop/picture (some minutes on a graphics card)
//   node tools/picture_shots.js hours sea          some of them: steps hours weather land sea clouds blast rock lines space quality
//   --to DIR   --keep DIR (the single pictures stay)   --q high (a quick look)
//
// The drawings of that page come from tools/picture_figures.py. The pairs "0.2.0 and now" were taken with both versions side by side (tools/look_pairs.js).
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process'), { open } = require('./page_driver.js');
const ROOT = path.join(__dirname, '..'), A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A.splice(i, 2)[1]; };
const Q = opt('q', 'ultra'), TO = path.resolve(ROOT, opt('to', 'workshop/picture')), KEEP = opt('keep', ''), TMP = KEEP ? path.resolve(KEEP) : fs.mkdtempSync(path.join(os.tmpdir(), 'sf_shots_'));
const sheet = (name, cols, pics, o) => { const r = spawnSync('python', [path.join(__dirname, 'workshop_style.py'), path.join(TO, name), '--cols', String(cols), ...Object.entries(o || {}).flatMap(([k, v]) => ['--' + k, String(v)]), ...pics.flat()], { encoding: 'utf8' }); process.stdout.write((r.stdout || '') + (r.status ? r.stderr : '')); };

// the page's clock in our hands (blast, wake): __hold() stops it, __step(ms) makes the next picture, __free() lets it run again
const CLOCK = `(() => { const raf = window.requestAnimationFrame.bind(window), now = performance.now.bind(performance); let held = false, q = [], t = 0, off = 0; window.requestAnimationFrame = (f) => (held ? q.push(f) : raf((s) => f(s + off))); performance.now = () => (held ? t : now() + off);
  window.__hold = () => { t = performance.now(); held = true; return 1; }; window.__free = () => { if (!held) return 0; off = t - now(); held = false; const c = q; q = []; for (const f of c) window.requestAnimationFrame(f); return 1; };
  window.__step = (ms) => { t += ms; const c = q; q = []; for (const f of c) f(t); return c.length; }; })()`;
// nothing on the screen but the picture; __eye(x, y, z, heading, pitch, field of view): cells and degrees, z over the land; __ship(...): where the ship is held; __light(hour, weather, null = no clouds)
const STAGE = `(() => { const a = SF.app, css = document.createElement('style'); css.textContent = 'body > :not(#view), body > :not(#view) * { visibility: hidden !important; }'; document.head.appendChild(css); a.ship.god = true; if (a.game.combat) a.game.combat.groundUpdate = () => {}; window.__look0 = SF.gfx.look;
  { const G = a.game, S = a.ships, was = G.tick; G.tick = function (...q) { const r = was.apply(this, q); if (!window.__guests) { S.items = S.items.filter((e) => e === a.proxy || e.isPlayer); G.lasers.items.length = 0; } return r; }; }      // nobody else in the air
  const land = window.__land = (x, y) => Math.max(0, a.world.findHeight(SF.wrap(x), SF.wrap(y)) / SF.STEPS_PER_CELL), D = SF.ROT / 360, R = SF.ROT_LIMIT;
  window.__eye = (x, y, z, h, p, fov) => { a._look = { x, y, z: land(x, y) + z, h, p }; if (fov) a._look.fov = fov; SF.gfx.cut = true; return JSON.stringify(a._look); };
  window.__ship = (x, y, z, h, p, r, v) => { const q = a.ship.perf; q.engine = q.control = q.shields = 6; q.weapons[0] = 5; q.weapons[1] = q.weapons[2] = 8; a._pin = () => { const s = a.ship; s.x = x; s.y = y; s.z = z; s.x_rot = s.x_dir = Math.round(h * D) & R; s.y_rot = s.y_dir = Math.round((p || 0) * D) & R; s.z_rot = Math.round((r || 0) * D) & R; s.speed = v || 1500; s.thrust_control = 1024; s.savePrev(); }; return 1; };
  window.__light = (hour, weather, air) => { let l = window.__look0; if (hour !== null) l = SF.lookAtHour(l, hour, 1); if (weather) l = SF.lookInWeather(l, weather); if (air === null) l = Object.assign({}, l, { air: null }); SF.gfx.setLook(l); SF.gfx.cut = true; return 1; };
  return 1; })()`;
// for the pages of tools/guide_shots.js: no footer, no frame rate; and a ship before the steepest mountain of the map that shoots and goes in
const BARE = "(()=>{G.quiet();for(const id of ['footer','sf-fps'])if(document.getElementById(id))document.getElementById(id).style.display='none';return 1;})()", ROCK_AT = 42;
const DIG = `(() => { const A = SF.app, W = A.world, s = A.ship, h = (x, y) => Math.max(0, W.findHeight(SF.wrap(x), SF.wrap(y)) / 8); let best = null;
  for (let y = 0; y < 256; y += 4) for (let x = 0; x < 256; x += 4) { const top = h(x, y); if (top < 4) continue;
    for (let k = 0; k < 32; k++) { const q = k * Math.PI / 16, ux = Math.sin(q), uy = Math.cos(q), f = h(x + ux * 24, y + uy * 24); if (top - f < 4) continue; let d = 0; while (d < 24 && h(x + ux * d, y + uy * d) > f + 0.7) d += 0.5; if (d >= 20 || d < 3) continue;
      let bad = 0; for (let e = 0; e < 5; e += 0.5) for (const w of [-1, 0, 1]) { const X = x + ux * (d + e) + uy * w, Y = y + uy * (d + e) - ux * w; if (h(X, Y) > f + 1.1 || W.p((SF.wrap(X) | 0) >> 1, (SF.wrap(Y) | 0) >> 1)) bad++; } if (bad) continue; const v = (top - f) / (d + 3) - Math.abs(d - 7) * 0.02; if (!best || v > best[0]) best = [v, x, y, q, d, f]; } }
  if (!best) return false; const [, mx, my, q, d, f] = best, x0 = mx + Math.sin(q) * (d + 0.8), y0 = my + Math.cos(q) * (d + 0.8), ux = -Math.sin(q), uy = -Math.cos(q), open = () => { for (let e = 0; e <= 2.2; e += 0.25) if (h(x0 + ux * (k + e), y0 + uy * (k + e)) > f + 0.9) return false; return true; }; let k = 0; s.god = true; s.perf.weapons[0] = 7; A.ui.hidden = true;
  A._pin = () => { if (open()) k += 0.12; s.x = SF.wrap(x0 + ux * k); s.y = SF.wrap(y0 + uy * k); s.z = f + 0.95; s.x_rot = s.x_dir = Math.round(q / Math.PI / 2 * SF.ROT) & SF.ROT_LIMIT; s.y_rot = s.z_rot = s.y_dir = 0; s.speed = 700; s.shields = 200; s.savePrev(); }; FLY.held.add('Space'); return true; })()`;
const node = (tool, args) => { const r = spawnSync(process.execPath, [path.join(__dirname, tool), ...args], { encoding: 'utf8' }); if (r.status || /FAILED|ERRORS/.test(r.stdout)) console.log(tool, (r.stdout || '') + (r.stderr || '')); };
async function page(map, o) {
  o = o || {}; const p = await open(`?scene=at&map=${map}&at=${o.at || '128,128,20,0,0'}&hud=0&quality=${o.q || Q}`, { size: o.size || [1600, 900], file: true, before: o.before });
  await p.until('/SCENE DONE/.test(document.title)', 240000); await p.eval(STAGE); return p;
}
async function shot(p, name, ms) { await p.wait(ms === undefined ? 1500 : ms); const f = path.join(TMP, name + '.png'); await p.shot(f); if (p.errors.length) console.log('PAGE ERRORS', [...new Set(p.errors)].slice(0, 3)); return f; }

const SHEETS = {
  // one picture in fifteen steps, and five of them in leaning bands (tools/picture_steps.js)
  async steps() { const dir = path.join(TMP, 'steps'); node('picture_steps.js', [dir, '--q', Q, '--fire', '--ticks', '170']); for (const f of ['steps.jpg', 'bands.jpg']) { fs.copyFileSync(path.join(dir, f), path.join(TO, f)); console.log(f); } },
  // one bay from the morning to the night
  async hours() {
    const p = await page('WARRIOR1_BLNKBLNK'), pics = []; await p.eval('window.__ship(66.4, 55.2, 7.2, -25, 4, 18); window.__eye(69, 61, 6, 0, -9)');
    for (const [h, t] of [[6.3, '6:20'], [8.5, '8:30'], [13, '13:00'], [17.6, '17:40'], [18.4, '18:25'], [23, '23:00']]) { await p.eval(`window.__light(${h})`); pics.push([await shot(p, 'hours_' + h, 3500), t]); }
    await p.close(); sheet('hours.jpg', 3, pics);
  },
  // the same place under six skies
  async weather() {
    const p = await page('ACADEMY1_BLNKBLNK'), pics = []; await p.eval('window.__ship(151.2, 63.4, 8.2, 158, 3, -16); window.__eye(150, 58.5, 7.5, 158, -5)');
    for (const [w, t] of [['clear', 'clear'], ['clouds', 'clouds'], ['haze', 'haze'], ['shower', 'sun and rain'], ['rain', 'rain'], ['storm', 'storm']]) {
      await p.eval(`window.__light(10, '${w}')`); await p.wait(3500); if (w === 'storm') { await p.eval(`(() => { const W = SF.gfx.weather; let best = null; for (let i = 0; i < 1; i++) W.strike(SF.gfx.post ? SF.app.persp : null, false); return 1; })()`); await p.wait(60); }
      pics.push([await shot(p, 'weather_' + w, 0), t]);
    }
    await p.close(); sheet('weather.jpg', 3, pics);
  },
  // from the heights of 1995 to a mountain: LOW's bare mesh, the relief, its colours, the finished picture
  async land() {
    const at = ['--map', 'EARTH1_E_11E_11', '--eye', '210,50,8.5', '--at', '202.5,67,9.5', '--hour', '15', '--ship', '0,0,60,0,0,0', '--gain', '0.4'], run = (q, only, dir) => node('picture_steps.js', [path.join(TMP, dir), '--q', q, '--only', only, ...at]);
    run('low', 'bare', 'land_low'); run(Q, 'grey,colour,done', 'land'); const f = (d, n) => path.join(TMP, d, n + '.png');
    sheet('land.jpg', 2, [[f('land_low', 'bare'), '1\u2002the heights of 1995'], [f('land', 'grey'), '2\u2002the relief laid over them'], [f('land', 'colour'), '3\u2002what lies where'], [f('land', 'done'), '4\u2002in the light, with plants']]);
  },
  // a beach that lies open to the swell; a ship low over the sea
  async sea() {
    const p = await page('WARRIOR1_BLNKBLNK', { size: [1600, 820] }), pics = [];
    await p.eval('SF.app._look = { x: 42.235, y: 44.485, z: 0.62, h: 106.2, p: -9 }; window.__ship(40, 30, 30, 0, 0, 0); SF.gfx.cut = true; 1'); pics.push([await shot(p, 'sea_beach', 6000), 'swell breaks where a beach lies open']); await p.close();
    const G = require('./guide_shots.js'), g = await G.page('?hud=0', { size: [1600, 820], storage: G.oldHand({ level: 5, quality: Q, options: { gameplay: 'modern' } }) });
    try {      // a wide circle low over the open sea, from the camera that flies behind the ship
      await g.roam('EARTH1_E_11E_11', { hour: 15 }); await g.ev(BARE);
      await g.ev(`(() => { const a = SF.app, D = SF.ROT / 360, R = SF.ROT_LIMIT, t0 = FLY.t; a.ship.god = true; a.ui.hidden = true; a._pin = () => { const s = a.ship, w = (FLY.t - t0) * 0.03 - 0.6; s.x = SF.wrap(251.5 + Math.cos(w) * 14); s.y = SF.wrap(229.5 + Math.sin(w) * 14); s.z = 0.42; s.x_rot = s.x_dir = Math.round((7380 - w * 180 / Math.PI) * D) & R; s.y_rot = s.y_dir = 0; s.z_rot = Math.round(16 * D) & R; s.speed = 1900; s.thrust_control = 1024; s.savePrev(); const h = s.x_rot / SF.ROT * Math.PI * 2, d = [-Math.sin(h), -Math.cos(h)], q = [Math.cos(h), -Math.sin(h)]; a._look = { x: SF.wrap(s.x - d[0] * 2.7 - q[0] * 0.5), y: SF.wrap(s.y - d[1] * 2.7 - q[1] * 0.5), z: 1.75, h: h * 180 / Math.PI - 5, p: -17 }; }; return 1; })()`);
      await g.fly(80); pics.push([await g.shot('sea_wake', TMP), 'spray and wake of a low flight']);
    } finally { await g.close(); }
    sheet('sea.jpg', 2, pics);
  },
  async clouds() {
    const p = await page('EARTH2_M_35BLNK', { size: [1600, 820] }), pics = [];
    await p.eval('window.__light(9); window.__ship(98.2, 57.2, 41.6, 12, 2, -20); SF.app._look = { x: 98.6, y: 58.6, z: 42.0, h: 10, p: -13 }; 1'); pics.push([await shot(p, 'clouds_over', 5000), 'over them']);
    await p.eval('window.__light(17.8); window.__ship(98.2, 57.2, 24.6, 200, 4, 14); SF.app._look = { x: 97.9, y: 55.9, z: 24.8, h: 200, p: 2 }; 1'); pics.push([await shot(p, 'clouds_between', 5000), 'between them, in the evening']);
    await p.close(); sheet('clouds.jpg', 2, pics);
  },
  // the mega bomb, picture by picture
  async blast() {
    const p = await page('EARTH1_E_11E_11', { size: [900, 900], before: CLOCK }), pics = [], T = [0.1, 0.5, 1.1, 1.9, 3.2];
    await p.eval(`(() => { const a = SF.app, X = 128, Y = 236; window.__light(16); const f = a.fx, was = f.spawnMegaBomb; window.__t = -1; f.spawnMegaBomb = function (...q) { if (window.__t < 0) window.__t = 0; return was.apply(this, q); }; window.__ship(X, Y + 1, 6.5, 0, 0, 0, 256); a.ship.perf.weapons[3] = 5; a.ctrl.weapon = 3; SF.app._look = { x: X + 3, y: Y + 15, z: 6.5, h: 11, p: -4 }; return 1; })()`); await p.wait(2500);
    await p.gas();      // (ULTRA has its bodies of gas before the blast)
    await p.eval(`(() => { const a = SF.app; window.__guests = true; a.input.down.add('Space'); window.__hold(); return 1; })()`); let n = 0, t = -1;
    // the picture that the page had asked for before the clock was held comes in its own time, on a slow card long after ours: nothing moves until the game's loop
    // stands in our queue. (A fixed count of steps let the trigger go before the game had seen it: "the bomb did not go off" on a GeForce GTX 1070)
    await p.until('window.__step(0) > 0', 60000);
    // the trigger is held until the bomb has left the ship, then the ship is out of the picture
    for (; n < 900 && t < 0; n++) t = await p.eval(`(() => { const a = SF.app; if (!window.__gone) { a.ctrl.weapon = 3; if (a.ship.perf.weapons[3] < 5 || ${n} > 120) { window.__gone = true; a.input.down.delete('Space'); window.__ship(140, 262, 30, 0, 0, 0, 256); } } window.__step(1000 / 60); return window.__t; })()`);
    if (t < 0) { await p.close(); throw new Error('the bomb did not go off'); } let f = 0; for (const want of T) { while (f / 60 < want) { await p.eval('window.__step(1000 / 60)'); f++; } pics.push([await shot(p, 'blast_' + want, 0), want.toFixed(1) + ' s']); }
    await p.close(); sheet('blast.jpg', 5, pics, { crop: '150,60,700,760' });
  },
  // freshly dug rock on five worlds (the deck of Darkworld has no mountain): what melts, melts in its own colour; and the first one again when it has cooled. The ship digs itself into a mountain and moves on as the way opens; the clock is that of tools/guide_shots.js
  async rock() {
    const G = require('./guide_shots.js'), W = [['EARTH1_E_11E_11', 'Earth', { hour: 16.5 }], ['WARRIOR1_BLNKBLNK', 'Warrior'], ['ICE_MININGST', 'Ice'], ['CHEM1_BLNKBLNK', 'Chemical'], ['PLASTIC_TRNING', 'Plastic']], pics = [];
    const one = async ([map, name, o], i) => {
      const g = await G.page('?hud=0', { size: [1600, 900], storage: G.oldHand({ level: 7, quality: Q, options: { gameplay: 'modern' } }) });
      try { await g.roam(map, o || {}); await g.ev(BARE); if (await g.ev(DIG) !== true) throw new Error('no mountain on ' + map); await g.fly(ROCK_AT); pics[i] = [await g.shot('rock_' + name, TMP), name]; if (!i) { await g.fly(ROCK_AT + 100); pics[W.length] = [await g.shot('rock_cold', TMP), 'Earth|four seconds later']; } } finally { await g.close(); }
    };
    await Promise.all([0, 1, 2].map(async (k) => { for (let i = k; i < W.length; i += 3) await one(W[i], i); })); sheet('rock.jpg', 3, pics);
  },
  // the display: four looks from inside, over the same moment of a fight
  async lines() {
    const dir = path.join(TMP, 'lines'); node('cockpit_shots.js', [dir, '--at', 'dogfight', '--look', 'glass,tactical,slim,clean', '--q', Q, '--size', '1600x900', '--js', "SF.app.opts.fps = false, document.getElementById('sf-fps').style.display = 'none', SF.app.ship.god = false, 1"]);
    const F = fs.readdirSync(dir).filter((f) => /\.(png|jpg)$/.test(f)), of = (n) => path.join(dir, F.find((f) => f.includes(n))); sheet('lines.jpg', 2, [['glass', 'GLASS'], ['tactical', 'TACTICAL'], ['slim', 'SLIM'], ['clean', 'CLEAN']].map(([n, t]) => [of(n), t]));
  },
  async space() {
    const pics = [], p = await page('BLANK_BLNKBLNK');
    for (const [id, h, pi] of [['T/8', 0, 4], ['M/2', 40, 6], ['E/12', 0, 5], ['H/12', 0, 5]]) { await p.eval(`(() => { SF.gfx.setLook(SF.spaceLook('${id}')); const r = SF.SPACE_SKY['${id}'], a = SF.app, D = Math.PI / 180, W = (r.worlds || [])[0], H = W && W.at ? W.at[0] : ${h}; window.__ship(128 - Math.sin(${h} * D) * 1.2, 128 - Math.cos(${h} * D) * 1.2, 5.7, ${h} + 14, 5, -18); a._look = { x: 128, y: 128, z: 6, h: ${h}, p: ${pi} }; SF.gfx.cut = true; return 1; })()`); pics.push([await shot(p, 'space_' + id.replace('/', ''), 5000), 'mission ' + id]); }
    await p.close(); sheet('space.jpg', 2, pics);
  },
  // the place of the steps (tools/picture_steps.js) on LOW, HIGH and ULTRA, and two parts of it near by
  async quality() {
    const f = []; for (const q of ['low', 'high', 'ultra']) { const dir = path.join(TMP, 'quality_' + q); node('picture_steps.js', [dir, '--only', 'done', '--q', q, '--fire', '--ticks', '170']); f.push(path.join(dir, 'done.png')); }
    sheet('quality.jpg', 3, [...f.map((p, i) => [p, ['LOW', 'HIGH', 'ULTRA'][i]]), ...f.map((p) => [p + '@1010,300,560,340', '']), ...f.map((p) => [p + '@60,520,560,340', ''])]);
  },
  // (the four doors of workshop/README.md are cut out of wall.jpg, flight.png, mother.jpg and bands.jpg, and get their titles in the letters of the game's menu)
};
async function main() {
  const L = A.length ? A : Object.keys(SHEETS); fs.mkdirSync(TO, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });
  for (const k of L) { if (!SHEETS[k]) { console.log('no sheet ' + k + ': ' + Object.keys(SHEETS).join(' ')); process.exitCode = 1; continue; } const t = Date.now(); try { await SHEETS[k](); } catch (e) { console.log(k, 'FAILED', e.message); process.exitCode = 1; } console.log(k, ((Date.now() - t) / 1000).toFixed(0) + ' s'); }
  if (!KEEP) fs.rmSync(TMP, { recursive: true, force: true }); process.exit();
}
main();
// made with ❤ by idlebg.com
