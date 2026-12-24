// node tests/workshop_test.js — the front page of workshop/ and its three pages exact, models, picture (the sounds have their own: workshop_sound_test.js): everything they link to and show is
// there, every picture is described, nothing lies there that no page names, and the numbers that scripts wrote are those of today's code. A red line says which command writes them anew.
'use strict';
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), HOME = path.join(ROOT, 'workshop'), PAGES = ['README.md', 'exact/README.md', 'models/README.md', 'picture/README.md'];
let passes = 0, fails = 0, skips = 0; const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL ' + msg); } };
// docs/dev/ of the public repository is docs/dev/ where the game is made; its pages for forks lie elsewhere there, and its changelog is written by the build
const there = (file) => fs.existsSync(file) || (/[\\/]docs[\\/]dev[\\/]/.test(file) && !fs.existsSync(path.join(ROOT, 'docs/dev'))) || (path.resolve(file) === path.join(ROOT, 'CHANGELOG.md') && !fs.existsSync(path.join(ROOT, 'docs/dev')));
const slug = (h) => h.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_]|<[^>]+>/g, '').trim().toLowerCase().replace(/[^\w\- ]/g, '').replace(/ /g, '-');
const text = (f) => fs.readFileSync(f, 'utf8').replace(/^```[\s\S]*?^```/gm, ''), heads = (f) => new Set([...text(f).matchAll(/^#{1,6} (.+)$/gm)].map((m) => slug(m[1])));

const named = new Set(PAGES.map((p) => path.join(HOME, p)));
for (const page of PAGES) {
  const file = path.join(HOME, page), t = text(file), dir = path.dirname(file), bad = [], see = (ref) => {
    if (/^[a-z]+:/.test(ref)) return; const [rel, hash] = ref.split('#'), f = rel ? path.resolve(dir, rel) : file; named.add(f);
    if (!there(f)) bad.push('not there: ' + ref); else if (hash && f.endsWith('.md') && fs.existsSync(f) && !heads(f).has(hash)) bad.push('no such heading: ' + ref);
  };
  for (const m of t.matchAll(/\]\(([^)\s]+)\)/g)) see(m[1]);
  let pics = 0; for (const m of t.matchAll(/<img ([^>]+)>/g)) { const a = Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], x[2]])); see(a.src); pics++; if (!a.alt || a.alt.length < 20) bad.push('a picture without a description: ' + a.src); }
  for (const m of t.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)) { pics++; if (m[1].length < 20) bad.push('a picture without a description: ' + m[2]); }
  ok(!bad.length, page + ': ' + bad.slice(0, 5).join('; ')); ok(pics >= 4, page + ' shows ' + pics + ' pictures'); ok(!/\r/.test(fs.readFileSync(file, 'utf8')), page + ' has LF line ends');
}
{
  const all = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(path.join(d, e.name)) : [path.join(d, e.name)])), mine = all(HOME).filter((f) => !f.startsWith(path.join(HOME, 'sounds') + path.sep));
  const lost = mine.filter((f) => !named.has(f)).map((f) => path.relative(HOME, f)); ok(!lost.length, 'nothing lies there that no page names: ' + lost.slice(0, 6).join(', '));
  for (const f of mine.filter((x) => /\.(jpg|png)$/.test(x))) { const b = fs.readFileSync(f); ok(b.length < 650000 && !/Exif|ns\.adobe|Photoshop/.test(b.toString('latin1', 0, 4096)), path.relative(HOME, f) + ' is small and carries no hidden data: ' + Math.round(b.length / 1000) + ' kB'); }
}

// the numbers that scripts wrote
const check = (cmds, args, what) => {
  let r = null; for (const c of cmds) { r = spawnSync(c, args.concat('--check'), { cwd: ROOT, encoding: 'utf8' }); if (!r.error && !/was not found/.test(r.stderr || '')) break; }
  const said = ((r.stdout || '') + (r.stderr || '')).trim(); if (r.error || /was not found/.test(said) || /ModuleNotFoundError/.test(said)) { skips++; console.log('SKIP ' + what + ': ' + (/No module named '([^']+)'/.exec(said) || ['', 'python 3'])[1] + ' is not here'); return; }
  ok(r.status === 0, what + ': ' + said.split('\n').pop());
};
const PY = ['python', 'python3', 'py'];
check(PY, ['tools/exact_figures.py'], 'the table of exact/'); check(PY, ['tools/picture_figures.py'], 'the steps drawn in picture/'); check([process.execPath], ['tools/model_sheets.js'], 'the numbers of models/');
console.log(passes + ' passed, ' + fails + ' failed' + (skips ? ', ' + skips + ' skipped' : '')); process.exit(fails ? 1 : 0);
