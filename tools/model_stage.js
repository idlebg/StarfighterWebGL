// tools/model_stage.js — models side by side on a flat free place of a real map, in the game's own light: the true look of what tools/model_soft.js only sketches.
//   node tools/model_stage.js TAG "HANGAR@0,0 SUB@4,2 PIER@8,1" "160,12,4,1.4,-5,0;20,9,2,1.4,0,0,h22" --to DIR       makes DIR/TAG_0.png ... and the sheet DIR/TAG.jpg
//   keys of SF.MODELS, @ their place (object cells of 2 x 2 map cells; a house of 64 m needs 3); views: degrees round the middle (0 = from +y, 90 = from +x), distance, height of the
//   eye, height looked at (all in cells)[, the point looked at moved by x, y][, hHOUR (h22 night, h13 noon)]
//   --q low|high|ultra   --map NAME   --place ox,oy (else it looks for one)   --sea   --wait MS between views (steam, lamps)   --size WxH   --cols N   --w PX   --root DIR (another copy, also the old game)
'use strict';
const path = require('path'), { spawnSync } = require('child_process');
const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A.splice(i, 2)[1]; }, flag = (n) => { const i = A.indexOf('--' + n); if (i < 0) return false; A.splice(i, 1); return true; };
const SEA = flag('sea'), Q = opt('q', 'high'), HOME = path.join(__dirname, '..'), ROOT = path.resolve(HOME, opt('root', '.')), HOUR = opt('hour', ''), SIZE = opt('size', '1280x800').split('x').map(Number), COLS = opt('cols', '2'), W = opt('w', '800'), MAP = opt('map', SEA ? 'EARTH1_E_11E_11' : 'ACADEMY1_M_09M_09'), STEP = +opt('step', 2), PLACE = opt('place', ''), DMG = +opt('dmg', 0), WAIT = +opt('wait', 450);
const [TAG, KEYS, V] = A, OUT = path.resolve(opt('to', require('os').tmpdir())) + '/';
const { open } = require('./page_driver.js');
(async () => {
  const p = await open('?scene=at&map=' + MAP + '&at=40,40,6,0,-10&hud=0&quality=' + Q, { size: SIZE, file: true, root: ROOT }), files = [];
  try {
    const old = ROOT.endsWith('before') || ROOT.endsWith('old'); if (old) { await p.until('!!(window.SF && SF.app && SF.app.objects && SF.app.world && !SF.app.loading && SF.app.persp && SF.app.game)', 240000); await p.wait(2500); await p.eval(`SF.app.ship.god = true; document.body.classList.add('sf-photo'); for (const e of document.querySelectorAll('canvas ~ canvas, #hud, .hud')) e.style.display = 'none'; window.__look0 = SF.gfx.look; 1`); } else await p.until('/SCENE DONE/.test(document.title)', 240000); await p.eval(`document.body.classList.add('sf-photo'); window.__look0 = SF.gfx.look; 1`);
    const info = await p.eval(`(() => { const O = SF.app.objects, W = SF.app.world, G = SF.gfx, C = SF.CELL, N = 128, K = ${JSON.stringify(KEYS.split(/\s+/).filter(Boolean))}, step = ${STEP}, sea = ${SEA}; let at = ${JSON.stringify(PLACE ? PLACE.split(',').map(Number) : null)};
      let i = 0; const L = K.map((k) => { const [key, d] = k.split('@'); const q = d ? d.split(',').map(Number) : [i++ * step, 0]; return { key: SF.MODELS[key] ? key : key.replace(/_[0-9]$/, ''), dx: q[0], dy: q[1] }; }), w = Math.max(...L.map((l) => l.dx)) + 1, h = Math.max(...L.map((l) => l.dy)) + 1;
      if (!at) { let best = -1e9; const hz = (x, y) => W.h((x << 1) & 255, (y << 1) & 255) - SF.FLOOR; for (let oy = 0; oy < N; oy++) for (let ox = 0; ox < N; ox++) { const z0 = hz(ox, oy); if (sea ? z0 > 0 : z0 <= 0) continue; let s = 0, bad = false; for (let y = -3; y <= h + 2 && !bad; y++) for (let x = -2; x <= w + 1; x++) { const z = hz(ox + x, oy + y), inside = x >= -1 && x <= w && y >= -1 && y <= h; if (inside && ((sea ? z > 0 : z !== z0) || W.p(ox + x, oy + y))) { bad = true; break; } if (W.p(ox + x, oy + y)) s -= 1; if (z > z0 + 1) s -= 2; if (z === z0) s += 0.2; } if (!bad && s > best) { best = s; at = [ox, oy]; } } if (!at) at = [20, 20]; }
      O.scanDamage = () => {}; for (const l of L) { const ox = (at[0] + l.dx) & 127, oy = (at[1] + l.dy) & 127; O.setCell(ox, oy, 0); const e = O._entry(ox, oy, 1); e.model = l.key; e.dmg = ${DMG}; if (sea) e.z = 0; O._add(e); e.dmg = Math.max(e.dmg, ${DMG}); }
      const cx = at[0] * 2 + (w - 1), cy = at[1] * 2 + (h - 1), cz = sea ? 0 : W.objectBaseHeight(at[0], at[1]) / SF.STEPS_PER_CELL; window.__mid = [cx, cy, cz];
      const upd = G.update; G.update = function (cam, x, y, z, t) { const m = window.__at; return m ? upd.call(G, cam, SF.sx(m[0]), SF.sy(m[2] * SF.STEPS_PER_CELL + SF.FLOOR) * 0 + m[2] * C, SF.sz(m[1]), t) : upd.call(G, cam, x, y, z, t); };
      const T = L.map((l) => { const g = O.groups.get(l.key); return l.key + ' ' + (g && g.lv ? [0, 1, 2, 3].map((q) => g.lv[q] ? g.lv[q].tris : '-').join('/') : ''); }); return JSON.stringify({ at, mid: window.__mid, T }); })()`); console.log(info);
    let i = 0, hourNow = null;
    for (const v of V.split(';').map((s) => s.trim()).filter(Boolean)) {
      const parts = v.split(','), hv = parts.find((q) => /^h/.test(q)), [az, dist, up, aim, tx, ty] = parts.filter((q) => !/^h/.test(q)).map(Number), hour = hv ? hv.slice(1) : HOUR;
      if (hour !== hourNow && !(ROOT.endsWith('before'))) { await p.eval(hour === '' ? `SF.gfx.setLook(window.__look0); 1` : `SF.gfx.setLook(SF.lookAtHour(window.__look0, ${+hour || 0}, 1)); SF.gfx.cut = true; 1`); hourNow = hour; await p.wait(700); }
      await p.eval(`(() => { const m = window.__mid, a = ${az} * Math.PI / 180, X = m[0] + ${tx || 0}, Y = m[1] + ${ty || 0}, x = X + Math.sin(a) * ${dist}, y = Y + Math.cos(a) * ${dist}; window.__at = [X, Y, m[2]]; SF.app._look = { x, y, z: m[2] + ${up}, h: Math.atan2(x - X, y - Y) * 180 / Math.PI, p: Math.atan2(${aim} - ${up}, ${dist}) * 180 / Math.PI }; return 1; })()`); await p.wait(i ? WAIT : 2200);
      const f = OUT + TAG + '_' + i++ + '.png'; await p.shot(f); files.push(f);
    }
    if (p.errors.length) console.log('PAGE ERRORS', p.errors.slice(0, 4));
  } catch (e) { console.log('FAILED', e.message, p.errors.slice(0, 5)); }
  await p.close(); if (files.length) { const r = spawnSync('python', [path.join(HOME, 'tools/look_sheet.py'), OUT + TAG + '.jpg', '--cols', COLS, '--w', W, '--q', '84', ...files], { encoding: 'utf8' }); if (r.status) console.log((r.stderr || '').slice(-300)); }
})();
// made with ❤ by idlebg.com
