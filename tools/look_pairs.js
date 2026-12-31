// tools/look_pairs.js — before | after: the same scenes from two copies of the game, side by side on one sheet, on the real graphics card.
//
//   node tools/look_pairs.js OUTDIR                                              the standard scenes, HIGH, 1280x720: OUTDIR/pairs.jpg
//   node tools/look_pairs.js OUTDIR --scenes look-snow,look-lava --q ultra --name snow     (a name of a scene, or any place: --scenes "look-canyon,?mission=T/8")
//   node tools/look_pairs.js OUTDIR --only after                                 only this copy anew; pictures of the other side that are there stay in the sheet. --only before: the state of today, once
// --before DIR (.claude/worktrees/before), --size 1600x900, --cols 4 (two pairs a row), --wait MS before the picture
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), { open, copyOf } = require('./page_driver.js'), a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a.splice(i, 2)[1]; };
const R = path.join(__dirname, '..'), q = get('q', 'high'), size = get('size', '1280x720').split('x').map(Number), only = get('only', ''), wait = +get('wait', 900), name = get('name', 'pairs'), cols = get('cols', '4'), before = copyOf(get('before', '.claude/worktrees/before'));
const list = get('scenes', 'look-islands,look-sunset,look-base,look-canyon,look-towers,look-water-sun,look-snow,look-chem-low,look-lava,look-death-deck,look-plastic-low,look-planet-warrior,look-planet-storm,look-fighters,look-bigship-earth,look-crater').split(',').map((s) => s.trim().replace(/^["']+|["']+$/g, '')), out = path.resolve(a[0] || 'look_pairs'); fs.mkdirSync(out, { recursive: true });
const jobs = []; for (const s of list) for (const side of ['before', 'after']) { const f = path.join(out, (s.replace(/[^\w-]+/g, '_') + '_' + q + '_' + side + '.png').replace(/^_+/, '')); jobs.push({ s, side, f, skip: only && only !== side }); }
const shoot = async (j) => { let p = null; try {
  p = await open((/^\?/.test(j.s) ? j.s : '?scene=' + j.s) + '&quality=' + q, { size, file: true, root: j.side === 'before' ? before : R }); await p.ready();
  if (!/^\?/.test(j.s)) await p.until('/SCENE DONE/.test(document.title)', 90000); await p.wait(wait); await p.shot(j.f); if (p.errors.length) console.log(j.s, j.side, 'PAGE ERRORS', p.errors.length, p.errors[0].slice(0, 200));
} catch (e) { console.log(j.s, j.side, String(e.message).slice(0, 160)); } finally { if (p) await p.close(); } };
(async () => {
  const todo = jobs.filter((j) => !j.skip); await Promise.all([0, 1, 2].map(async () => { while (todo.length) await shoot(todo.shift()); }));
  const files = jobs.map((j) => j.f).filter((f) => fs.existsSync(f)), sheet = path.join(out, name + '.jpg'); execFileSync('python', [path.join(__dirname, 'look_sheet.py'), sheet, '--cols', cols, '--w', '640', ...files], { stdio: 'inherit' }); console.log(sheet, files.length + ' of ' + jobs.length + ' pictures');
})();
