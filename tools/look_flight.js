// tools/look_flight.js — a fast flight as pictures taken at exact moments, for the eye. What crawls, smears, flickers or jumps in motion shows here on a slow card as on a strong one: the page's
// clock waits for every picture. One sheet: the last pictures of the flight beside each other, one step apart, and under each of them its middle in its own pixels. The same flight every time.
//
//   node tools/look_flight.js OUT.jpg                                                 low over the islands and their sea, from behind, HIGH, pictures 1/60 s apart
//   node tools/look_flight.js OUT.jpg --q ultra --fps 15                              as somebody sees it whose card draws fifteen a second
//   node tools/look_flight.js OUT.jpg --map ICE_MININGST --at 118,172,20 --low 2.5    another world: cells and heading in degrees; so many cells over the ground
//   --root .claude/worktrees/before   another copy: two sheets, before and after      --speed 2200   --turn left|right (a key is held)   --view cockpit   --pictures 6   --size 1280x720   --close 0.5,0.62 (what the lower row shows)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process'), { copyOf } = require('./page_driver.js'), { rig } = require('./feel_page.js');
const a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
(async () => {
  if (!a[0] || a[0].startsWith('--')) throw new Error('where to? node tools/look_flight.js OUT.jpg (--help)');
  const out = path.resolve(a[0]), q = get('q', 'high'), fps = +get('fps', 60), n = +get('pictures', 6), [w, h] = get('size', '1280x720').split('x').map(Number), [x, y, dir] = get('at', '118,172,20').split(',').map(Number), low = +get('low', 1.2), speed = +get('speed', 2200), key = { left: 'KeyA', right: 'KeyD' }[get('turn', '')], [cx, cy] = get('close', '0.5,0.62').split(',').map(Number);
  // the pictures before the first one are drawn as well: what lies over several of them (sf_taa.js) has to be as full as in a real flight
  const step = 1000 / fps, before = Math.max(24, Math.ceil(700 / step)) * step, first = Math.ceil(900 / step) * step, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf_flight_')), W = Math.floor(w / 2) & ~1, H = Math.floor(h / 2) & ~1;
  const R = await rig(Object.assign({ map: get('map', 'EARTH1_E_11E_11'), draw: true, quality: q, size: [w, h], query: '&hud=0' }, get('root', '') ? { root: copyOf(get('root')) } : {})), files = [];
  try {
    const flight = { mode: 'modern', view: get('view', 'chase'), hz: fps, ms: first + (n + 2) * step, x, y, h: dir, up: low, speed, hold: { speed, low }, events: key ? [{ t: 0, key, down: true }] : [] };
    await R.page.eval('__rig.begin(' + JSON.stringify(flight) + ')');
    for (let i = 0; i < n; i++) { await R.page.eval('__rig.go(' + (first + i * step + 0.01) + ',' + (i ? step * 1.5 : before) + ')'); await R.page.eval('(() => { const g = SF.app.renderer.getContext(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); })()'); await R.page.wait(60); files.push(await R.page.shot(path.join(tmp, String(i) + '.png'))); }
    const runs = await R.page.eval('SF.gfx.quality.id'); if (runs !== q) console.log('IT RAN AS ' + runs + ', not as ' + q);
    const cut = [Math.round(Math.min(Math.max(cx * w - W / 2, 0), w - W)), Math.round(Math.min(Math.max(cy * h - H / 2, 0), h - H)), W, H].join(), sheet = (f, more) => execFileSync('python', [path.join(__dirname, 'look_sheet.py'), f, '--cols', String(n), '--w', String(W), ...more, ...files], { stdio: 'ignore' });
    sheet(path.join(tmp, 'all.png'), []); sheet(path.join(tmp, 'close.png'), ['--crop', cut]); execFileSync('python', [path.join(__dirname, 'look_sheet.py'), out, '--cols', '1', '--w', String(n * W + (n - 1) * 4), path.join(tmp, 'all.png'), path.join(tmp, 'close.png')], { stdio: 'inherit' });
    if (R.errors.length) console.log('ERRORS on the page:', R.errors.slice(0, 5));
  } finally { await R.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
  process.exit(0);
})().catch((e) => { console.error('look_flight: ' + e.message); process.exit(1); });
