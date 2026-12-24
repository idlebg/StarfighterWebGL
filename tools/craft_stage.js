// tools/craft_stage.js — fighters, satellites and vehicles hung up in the air of a real map, in the game's own light, looked at from anywhere: many pictures from one page.
//   node tools/craft_stage.js OUT.jpg --q high --map EARTH1_E_11E_11 --at 128,128,14 "EARTH:16:0@0,0,0,30,20 EARTH:19:1@1,0,0 | 0.4,-2.4,0.8" "same | 0,15,1,0,0,0,h22"
//   a picture = things | camera. A thing (also a weapon in the air: type 96 to 101): SET:type:side@dx,dy,dz (cells)[,heading,roll (degrees),shields 0..1,pitch,thrust 0..1,roll a tick,pitch a tick (degrees: its flaps answer)][,cloak or
//   cloak:SEEN:FIRE (0..1)]. Camera: dx,dy,dz[,looks at
//   dx,dy,dz][,hHOUR][,fDEGREES of view][,wMS to wait]. "same" keeps the things of the picture before.   --size WxH  --cols N  --w PX  --root DIR (an older copy)  --keep (the single PNGs stay)  --js "code run first"  --sky H/12 (the sky of a mission in space)
//   --film N   each picture becomes a row of N, 1/60 s apart (--step 2: 2/60), on a clock of its own: what flickers, jumps or crawls shows only there. Then a thing flies: @...,vX;Y;Z;YAW;PITCH;ROLL and so
//   does the camera: ...,vX;Y;Z (cells and degrees a second; what it looks at stays, or flies with ...,tX;Y;Z).   --crop x,y,w,h: only that part of every picture
'use strict';
const path = require('path'), os = require('os'), fs = require('fs'), { spawnSync } = require('child_process');
const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A.splice(i, 2)[1]; }, flag = (n) => { const i = A.indexOf('--' + n); if (i < 0) return false; A.splice(i, 1); return true; };
const HOME = path.join(__dirname, '..'), ROOT = path.resolve(HOME, opt('root', '.')), Q = opt('q', 'high'), MAP = opt('map', 'EARTH1_E_11E_11'), AT = opt('at', '128,128,14').split(',').map(Number), SIZE = opt('size', '1280x800').split('x').map(Number), COLS = opt('cols', ''), W = opt('w', '800'), KEEP = flag('keep'), SKY = opt('sky', ''), JS = (SKY ? `SF.gfx.setLook(SF.spaceLook('${SKY}')); window.__look0 = SF.gfx.look; SF.gfx.cut = true;` : '') + opt('js', ''), FILM = +opt('film', '0'), STEP = +opt('step', '1'), CROP = opt('crop', ''), OUT = path.resolve(A.shift());
const { open } = require('./page_driver.js');
// the page's clock in our hands: __hold() stops it, __step(ms) draws the next picture
const CLOCK = `(() => { const raf = window.requestAnimationFrame.bind(window), now = performance.now.bind(performance); let held = false, q = [], t = 0; window.requestAnimationFrame = (f) => (held ? q.push(f) : raf(f)); performance.now = () => (held ? t : now());
  window.__hold = () => { t = now(); held = true; }; window.__go = () => { held = false; const c = q; q = []; for (const f of c) raf(f); }; window.__step = (ms) => { t += ms; const c = q; q = []; for (const f of c) f(t); return c.length; }; })()`;
(async () => {
  const p = await open(`?scene=at&map=${MAP}&at=${AT[0]},${AT[1]},${AT[2]},0,0&hud=0&quality=${Q}`, { size: SIZE, file: true, root: ROOT, before: FILM ? CLOCK : null }), files = [], dir = KEEP ? path.dirname(OUT) : fs.mkdtempSync(path.join(os.tmpdir(), 'sf_craft_')); let last = '';
  try {
    await p.until('/SCENE DONE/.test(document.title)', 240000);
    console.log(await p.eval(`(() => { const a = SF.app, X = ${AT[0]}, Y = ${AT[1]}, land = a.world.findHeight(SF.wrap(X), SF.wrap(Y)) / SF.STEPS_PER_CELL, Z = Math.max(land, 0) + ${AT[2]}, P = 16777216, D = SF.ROT / 360, R = SF.ROT_LIMIT; window.__look0 = SF.gfx.look; window.__items = [];
      for (const v of [a.bigships, a.fighterView, a.crafts, a.weapons]) if (v) { const up = v.update.bind(v); v.update = (ships, al, ...q) => up({ items: ships.items.concat(ships.bench ? [] : window.__items), bench: true }, window.__alpha === undefined ? al : window.__alpha, ...q); }
      window.__put = (L) => { window.__items = L.map(([t, dx, dy, dz, h, r, k, pi, th, dr, dp, cl, v], i) => { const [gs, ty, sd] = t.split(':'), type = +ty, x = Math.round((X + (dx || 0)) * P) >>> 0, y = Math.round((Y + (dy || 0)) * P) >>> 0, z = Math.round((Z + (dz || 0)) * P), xr = Math.round((h || 0) * D) & R, yr = Math.round((pi || 0) * D) & R, zr = Math.round((r || 0) * D) & R;
        return { kind: { 1: 'fighter', 2: 'big', 5: 'sat', 6: 'weapon', 7: 'car' }[type >> 4], type, owner: { sdb: { side: +sd } }, id: i + 1, alive: true, rec: window.SF_GFXDATA[gs].ships[ty], sdb: { side: +sd, alive: 1, cloak: cl ? 1 : 0, start: [i, i * 3] }, side: +sd, benchSeen: cl ? +cl.split(':')[1] || 0 : undefined, benchFire: cl ? +cl.split(':')[2] || 0 : undefined, perf: { shields: 4 }, shields: Math.round(128 * (k === undefined || k === null ? 1 : k)), thrustControl: Math.round(1024 * (th === undefined || th === null ? 0.88 : th)), command: 0, whoHit: null,
          x, y, z, xr, yr, zr, px: x, py: y, pz: z, pxr: xr, pyr: Math.round(((pi || 0) - (dp || 0)) * D) & R, pzr: Math.round(((r || 0) - (dr || 0)) * D) & R, born: false, canSee: true, zRoller: 0, speed: 0, v, at0: [dx || 0, dy || 0, dz || 0, h || 0, pi || 0, r || 0] }; }); };
      window.__fly = (t) => { const k = Math.floor(t * 25); window.__alpha = t * 25 - k; for (const e of window.__items) { if (!e.v) continue; const at = (n) => e.at0.map((c, j) => c + (e.v[j] || 0) * n / 25), a_ = at(k), b = at(k + 1), I = (c) => Math.round(c * P), A_ = (c) => Math.round(c * D) & R; e.px = I(X + a_[0]) >>> 0; e.x = I(X + b[0]) >>> 0; e.py = I(Y + a_[1]) >>> 0; e.y = I(Y + b[1]) >>> 0; e.pz = I(Z + a_[2]); e.z = I(Z + b[2]); e.pxr = A_(a_[3]); e.xr = A_(b[3]); e.pyr = A_(a_[4]); e.yr = A_(b[4]); e.pzr = A_(a_[5]); e.zr = A_(b[5]); } };
      window.__cam = (V) => { const T = [V[3] || 0, V[4] || 0, V[5] || 0], a_ = T[0] - V[0], b = T[1] - V[1], c = T[2] - V[2]; a._look = { x: X + V[0], y: Y + V[1], z: Z + V[2], h: Math.atan2(-a_, -b) * 180 / Math.PI, p: Math.atan2(c, Math.hypot(a_, b)) * 180 / Math.PI }; };
      const s = document.createElement('style'); s.textContent = 'body > :not(#view), body > :not(#view) * { visibility: hidden !important; }'; document.head.appendChild(s); ${JS}; return 'land ' + land.toFixed(1) + ' fov ' + a.persp.fov; })()`));
    let hour = null, fov = null;
    for (const shot of A) {
      let [things, cam] = shot.split('|').map((s) => s.trim()); if (things === 'same') things = last; last = things; const L = things.split(/\s+/).filter(Boolean).map((t) => { const [k, d] = t.split('@'), n = (d || '').split(',').filter((q) => !/^(cloak|v)/.test(q)).map((v) => (v === '' ? null : +v)); while (n.length < 10) n.push(null); const v = /,v([^,]+)/.exec(d || ''); return [k, ...n, (/cloak[^,]*/.exec(d || '') || [''])[0], v && v[1].split(';').map(Number)]; });
      const parts = cam.split(','), h = parts.find((q) => /^h/.test(q)), f = parts.find((q) => /^f/.test(q)), w = parts.find((q) => /^w/.test(q)), V = parts.filter((q) => !/^[hfwvt]/.test(q)).map(Number), way = (c) => (parts.find((q) => q[0] === c) || c + '0;0;0').slice(1).split(';').map(Number), vc = way('v'), vt = way('t');
      if ((h || '') !== (hour || '')) { await p.eval(h ? `SF.gfx.setLook(SF.lookAtHour(window.__look0, ${+h.slice(1)}, 1)); SF.gfx.cut = true; 1` : `SF.gfx.setLook(window.__look0); SF.gfx.cut = true; 1`); hour = h; await p.wait(600); }
      if ((f || '') !== (fov || '')) { fov = f; await p.eval(`(() => { const c = SF.app.persp; if (!window.__fov) window.__fov = c.fov; const v = ${f ? +f.slice(1) : 0} || window.__fov; if (!c.__up) { c.__up = c.updateProjectionMatrix; c.updateProjectionMatrix = function () { this.fov = window.__f || this.fov; c.__up.call(this); }; } window.__f = v; c.updateProjectionMatrix(); return 1; })()`); }
      await p.eval(`window.__put(${JSON.stringify(L)}); window.__cam(${JSON.stringify(V)}); SF.gfx.cut = true; 1`); await p.wait(w ? +w.slice(1) : files.length ? 700 : 2200);
      if (FILM) {
        await p.eval('window.__hold(); 1'); await p.wait(120); const row = A.indexOf(shot);
        for (let i = 0; i < FILM; i++) { const t = i * STEP / 60, C = [0, 1, 2].map((k) => (V[k] || 0) + (vc[k] || 0) * t).concat([0, 1, 2].map((k) => (V[k + 3] || 0) + (vt[k] || 0) * t)); await p.eval(`window.__fly(${t}); window.__cam(${JSON.stringify(C)}); window.__step(${STEP * 1000 / 60})`); const o = path.join(dir, path.basename(OUT).replace(/\.\w+$/, '') + '_' + row + '_' + String(i).padStart(2, '0') + '.png'); await p.shot(o); files.push(o); }
        await p.eval('window.__alpha = undefined; window.__go(); 1'); continue;
      }
      const o = path.join(dir, path.basename(OUT).replace(/\.\w+$/, '') + '_' + files.length + '.png'); await p.shot(o); files.push(o);
    }
    if (p.errors.length) console.log('PAGE ERRORS', [...new Set(p.errors.map((e) => String(e).slice(0, 700)))].slice(0, 5));
  } catch (e) { console.log('FAILED', e.message, p.errors.slice(0, 5)); }
  await p.close(); if (files.length) { const r = spawnSync('python', [path.join(HOME, 'tools/look_sheet.py'), OUT, '--cols', COLS || String(FILM || 2), '--w', W, '--q', '86', ...(CROP ? ['--crop', CROP] : []), ...files], { encoding: 'utf8' }); if (r.status) console.log((r.stderr || '').slice(-300)); }
  if (!KEEP) fs.rmSync(dir, { recursive: true, force: true });
})();
// made with ❤ by idlebg.com
