// node tests/version_test.js — the number of this version: VERSION, the script the page loads, the card WHAT IS NEW and the top entry of the changelog say the same,
// and the page shows it where a player or a report of a fault needs it. `python tools/set_version.py NUMBER` writes all four.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passes = 0, fails = 0; const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL ' + msg); } };

const v = read('VERSION'), number = v.trim(); ok(v === number + '\n' && /^\d+\.\d+\.\d+(-rc\.\d+)?$/.test(number), 'VERSION is one line with one number');
const c = {}; c.globalThis = c; vm.createContext(c); vm.runInContext(read('demo/js/sf_version.js'), c); const V = c.SF.VERSION;
ok(V.number === number, 'the script says ' + V.number); ok(V.stage === (/-rc\./.test(number) ? 'release candidate' : 'release'), 'its stage: ' + V.stage);
ok(/^\d{4}-\d\d-\d\d$/.test(V.date) && /^\d{1,2} [A-Z][a-z]+ \d{4}$/.test(V.day) && new Date(V.day + ' UTC').toISOString().slice(0, 10) === V.date, 'its day: ' + V.date + ', ' + V.day);
ok(V.build === '' || /^\d{8}-[0-9a-f]{7,}$/.test(V.build), 'the stamp of a public build, or none in the source: ' + V.build); ok(V.full === number + (V.build ? ' (' + V.build + ')' : ''), 'number and stamp: ' + V.full);

ok((/SF\.NEWS = \{\s*id: '([^']*)'/.exec(read('demo/js/sf_menu_news.js')) || [])[1] === number, 'the card WHAT IS NEW is the one of this number');
ok((read('demo/js/sf_menu_news.js').match(/^ {6}\['\w+', '[^']+', '.+'\],$/gm) || []).length <= 7, 'it has seven lines at most');
const LOGS = ['CHANGELOG.md'];
const log = LOGS.find((f) => fs.existsSync(path.join(ROOT, f))), heads = [...read(log).matchAll(/^## (\S+) \u2014 (\d{4}-\d\d-\d\d)\s*$/gm)];
ok(heads.length && heads[0][1] === number && heads[0][2] === V.date, 'the top entry of the changelog: ' + (heads[0] || []).slice(1).join(' '));
ok(heads.map((h) => h[1]).slice(-2).join() === '0.2.0,0.1.0' && new Set(heads.map((h) => h[1])).size === heads.length, 'the two early builds are its last entries, no number twice');

// where it shows
const page = read('demo/index.html'), has = (f, re) => ok(re.test(read('demo/js/' + f)), f + ' shows it');
ok(page.indexOf('js/sf_version.js') > page.indexOf('js/sf_core.js') && page.indexOf('js/sf_version.js') < page.indexOf('js/sf_help.js'), 'the page loads it before everybody who shows it');
has('sf_menu_title.js', /sf-ver">' \+ esc\(SF\.VERSION\.number\)/); has('sf_menu_news.js', /sf-news-h">[^']*' \+ SF\.esc\(SF\.VERSION\.number\)/); has('sf_help.js', /H\('VERSION'\) \+ P\(SF\.VERSION\.number/); has('sf_help.js', /DEBUG PANEL[^']*' \+ SF\.VERSION\.full/); has('sf_main.js', /'Starfighter WebGL ' \+ SF\.VERSION\.full/);

console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
