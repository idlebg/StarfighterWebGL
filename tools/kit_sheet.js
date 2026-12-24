// tools/kit_sheet.js — every piece of the kit (demo/js/sf_kit.js) in the game's own light, on one picture: the exhibits of tools/kit_show.js stand on
// stages over the training ground, their lamps throw light, their parts move. For whoever builds with the kit, and for looking at it hard.
//
//   node tools/kit_sheet.js OUT.jpg                                  HIGH and ULTRA side by side, every exhibit
//   node tools/kit_sheet.js OUT.jpg --q ultra --only bell,door       some of them (part of the name), one quality
//   node tools/kit_sheet.js OUT.jpg --levels                         the four levels of detail, each from the distance at which the game takes it
//   --night [HOUR]   another time of day (SF.lookAtHour, 21 if none is given)     --cols N   --w WIDTH of a tile   --keep DIR   keeps the single pictures
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process'), { open } = require('./page_driver.js'), ROOT = path.join(__dirname, '..');
const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1] && !A[i + 1].startsWith('--') ? A[i + 1] : true; }, OUT = A[0] && !A[0].startsWith('--') ? A[0] : 'kit.jpg';
const quals = String(opt('q', 'high,ultra')).split(','), only = opt('only', ''), dir = opt('keep', '') || fs.mkdtempSync(path.join(os.tmpdir(), 'sf_kit_')), levels = !!opt('levels', false), night = !!opt('night', false), W = +opt('w', 640), SIZE = [960, 600];

// runs in the page: builds the stages, returns the names
const TURN = 2.5, BUILD = `(async (only, levels) => { const TURN = ${2.5};
  const G = SF.gfx, scene = SF.app.scene || SF.gfx.scene, S = SF.KIT_SHOW.filter((e) => !only || only.split(',').some((o) => e.name.includes(o))), at = SF.app._show = [], base = SF.app._look, X0 = -(base.x + 30) * 8, Z0 = (base.y + 40) * 8, Y0 = 150;
  const put = (e, l, i, j) => {
    const mb = SF.atLevel(l, () => SF.kitShow(e)), g = G.buildModel(mb, 0.5, {}), tris = mb.indices.length / 3; g.position.set(X0 - i * 40, Y0 - j * 30, Z0); g.rotation.y = TURN; g.traverse((o) => { if (o.isMesh && G.castShadow) G.castShadow(o); }); scene.add(g);
    const f = new SF.MeshBuilder(1), k = SF.kit(f, { look: 'city', age: 0.4 }); k.slab(-16, -0.6, -16, 16, 0, 16, 0.2, 'conc'); const s = G.buildModel(f, 0.5, {}); s.position.copy(g.position); s.rotation.y = TURN; scene.add(s);
    for (const q of mb.lamps || []) if (G.lights && G.lights.add) { const c = Math.cos(TURN) * 0.5, n = Math.sin(TURN) * 0.5, L = G.lights.add({ x: g.position.x + q.at[0] * c + q.at[2] * n, y: g.position.y + q.at[1] * 0.5, z: g.position.z - q.at[0] * n + q.at[2] * c, radius: q.radius * 0.5, color: q.color, power: q.power }); (SF.app._showLamps = SF.app._showLamps || []).push([L, q]); }
    at.push({ name: e.name, level: l, tris, view: e.view || [25, 4, 12, 2], off: e.at || [0, 0, 0], x: g.position.x, y: g.position.y, z: g.position.z });
  };
  S.forEach((e, i) => { if (levels) for (let l = 0; l < 4; l++) put(e, l, i, l); else put(e, G.quality.models === 2 ? 0 : 1, i, 0); });
  const upd = G.update; G.update = function (cam, x, y, z, t) { const e = SF.app._showNow; return e ? upd.call(G, cam, e.x, e.y, e.z, t) : upd.call(G, cam, x, y, z, t); };      // the shadow maps follow the exhibit, not the ship
  const lamps = () => { for (const [L, q] of SF.app._showLamps || []) L.power = q.power * SF.lampLevel(q.lamp, G.U && G.U.uTime ? G.U.uTime.value : performance.now() / 1000); requestAnimationFrame(lamps); }; lamps();
  const d = document.createElement('div'); d.id = 'kitlabel'; d.style.cssText = 'position:fixed;left:8px;bottom:6px;z-index:99999;font:600 17px/1.3 sans-serif;color:#fff;text-shadow:0 0 4px #000,0 0 2px #000'; document.documentElement.appendChild(d); return at.map((a) => a.name + (levels ? ' L' + a.level : ''));
})`;
const LOOK = `((i, far) => { const e = SF.app._showNow = SF.app._show[i], [t, h, r, y] = e.view, a = t * Math.PI / 180 + ${TURN}, s = 0.5, R = r * far, C = Math.cos(${TURN}), N = Math.sin(${TURN}), ox = e.x + (e.off[0] * C + e.off[2] * N) * s, oz = e.z + (e.off[2] * C - e.off[0] * N) * s, cx = ox + Math.sin(a) * R * s, cy = e.y + (e.off[1] + y + (h - y) * far) * s, cz = oz + Math.cos(a) * R * s, dx = -(ox - cx) / 8, dy = (oz - cz) / 8, dz = (e.y + (e.off[1] + y) * s - cy) / 8;
  SF.app._look = { x: -cx / 8, y: cz / 8, z: cy / 8, h: Math.atan2(-dx, -dy) * 180 / Math.PI, p: Math.atan2(dz, Math.hypot(dx, dy)) * 180 / Math.PI }; document.getElementById('kitlabel').textContent = e.name + '   ' + (SF.gfx.quality.models === 2 ? 'ULTRA' : 'HIGH') + ' level ' + e.level + ': ' + e.tris; return 1; })`;

(async () => {
  const files = {}; await Promise.all(quals.map(async (q) => {
    const p = await open('?scene=look-bigship-any&craft=EARTH:1:1&cam=5,-8,2&hud=0&quality=' + q, { size: SIZE, file: true, root: ROOT });
    try {
      await p.until('/SCENE DONE/.test(document.title)', 90000); await p.eval(fs.readFileSync(path.join(__dirname, 'kit_show.js'), 'utf8')); if (night) await p.eval('SF.gfx.setLook(SF.lookAtHour(SF.gfx.look, ' + (+opt('night', 21) || 21) + ', 1)); 1');
      const names = await p.eval(BUILD + '(' + JSON.stringify(only === true ? '' : only) + ',' + levels + ')'); files[q] = [];
      for (let i = 0; i < names.length; i++) { const l = i % 4; await p.eval(LOOK + '(' + i + ',' + (levels ? [1, 1, 8, 30][l] : 1) + ')'); await p.wait(i ? 260 : 1800); const f = path.join(dir, String(i).padStart(3, '0') + '_' + q + '.png'); await p.shot(f); files[q].push(f); }
      console.log(q, names.length, 'pictures;', p.errors.length ? p.errors.slice(0, 5) : 'no errors');
    } catch (e) { console.log(q, 'FAILED', e.message, p.errors.slice(0, 5)); process.exitCode = 1; }
    await p.close();
  }));
  const n = Math.max(...quals.map((q) => (files[q] || []).length)), list = []; for (let i = 0; i < n; i++) for (const q of quals) list.push(files[q][i]); const cols = +opt('cols', levels ? 4 : quals.length * 2);
  const r = spawnSync('python', [path.join(__dirname, 'look_sheet.py'), path.resolve(OUT), '--cols', String(cols), '--w', String(W), '--q', '86', ...list.filter(Boolean).map((f) => path.relative(dir, f))], { cwd: dir, encoding: 'utf8' }); console.log((r.stdout || '') + (r.stderr || '')); if (!opt('keep', '')) fs.rmSync(dir, { recursive: true, force: true });
})();
// made with ❤ by idlebg.com
