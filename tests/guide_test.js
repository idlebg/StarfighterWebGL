// node tests/guide_test.js — the player guide (guide/*.md): its tables are the ones of the game as it is now (tools/make_guide.js --check), every picture and every link
// is there, every picture has a text for those who cannot see it, what is written in capitals (buttons, pages, words on the screen) and every key stands in the game
// too, the Markdown keeps to what GitHub shows well on a phone, and nothing private is in it. When a page or a button gets another name, this test names the page of the guide.
'use strict';
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), GUIDE = path.join(ROOT, 'guide'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passes = 0, fails = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL ' + msg); } };

const files = fs.readdirSync(GUIDE).filter((f) => /\.md$/.test(f)).sort(), text = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(GUIDE, f), 'utf8')]));
const G = require('../tools/make_guide.js'), SF = G.SF;

// ---- the tables
{
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/make_guide.js'), '--check'], { encoding: 'utf8' }); ok(r.status === 0, 'the tables are up to date: ' + (r.stdout + r.stderr).trim());
  ok(files.join() === G.PAGES.map((p) => p[0]).sort().join(), 'the pages of the guide are the ones tools/make_guide.js knows: ' + files.join(' '));
  const used = files.flatMap((f) => [...text[f].matchAll(G.MARK)].map((m) => m[1])); for (const n in G.TABLES) ok(used.includes(n), 'the table ' + n + ' stands on a page');
  for (const f of files) ok((text[f].match(/<!-- made: /g) || []).length === (text[f].match(/<!-- \/made -->/g) || []).length, f + ': every table has its end');
  for (const [f, name] of G.PAGES.slice(1)) { const w = [...text[f].matchAll(G.MARK)].filter((m) => m[1] === 'way'); ok(w.length === 2, f + ' leads on at the top and at the bottom'); ok(text['README.md'].includes('](' + f + ')'), 'the contents name ' + f); ok(new RegExp('^# ' + name.replace(/[?.]/g, '\\$&') + '$', 'm').test(text[f]), f + ' is headed ' + name); }
  // the numbers people count on
  const row = (f, re) => (text[f].match(re) || []).length; ok(row('05-missions-docking-help.md', /^\| [TEMH]\/\d+ \|/gm) === 60, 'all sixty missions'); ok(row('04-weapons-and-crystals.md', /^\| (<img src="pictures\/crystals\/\w+\.svg" width="20" alt="\w+ crystal"> ){2,4}/gm) === SF.CRYSTAL_AWARDS.length, 'all recipes'); ok(row('README.md', /^\| (?!---|Key)[A-Z][^|]* \| <kbd>/gm) === 10, 'the ten keys');
  ok(row('06-wingmen-battles-observer.md', /^\| <kbd>\d<\/kbd> \|/gm) === 9, 'the nine orders');
}

// ---- pictures and links
const pics = new Set(), LARGEST = 420 * 1024;
// the head of the contents and the eight cards of its pages are drawn from other pictures and carry words in the letters of the game's menu: they have sizes of their own,
// and no flight takes them again
const DRAWN = (f) => (/\/00-cover\.jpg$/.test(f) ? [1676, 560] : /\/card-[1-8]\.jpg$/.test(f) ? [820, 462] : null);      // (page 9, phones and tablets, has no card: the contents lead to it with a sentence at their top)
{
  const OUT = /^https:\/\/(idlebg\.com\/?|idlebg\.com\/StarfighterWebGL\/|idlebg\.github\.io\/StarfighterWebGL\/|x\.com\/idlebg|github\.com\/idlebg|github\.com\/idlebg\/StarfighterWebGL(\/(issues|releases))?|huggingface\.co\/FFusion|civitai\.com\/user\/idle|github\.com\/trapexit\/3do-star-fighter)$/;
  // the one-file version is made by the public build: it lies beside guide/ there, not in a working copy
  const BUILT = ['../StarfighterWebGL.html', '../CHANGELOG.md'];
  for (const f of files) {
    const t = text[f];
    for (const m of t.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)) { ok(m[1].length > 15 && /[a-z]/.test(m[1]), f + ': the picture ' + m[2] + ' says what is on it'); ok(/^pictures\/[\w-]+\.(jpg|png|webp)$/.test(m[2]) && fs.existsSync(path.join(GUIDE, m[2])), f + ': the picture ' + m[2] + ' is there'); pics.add(m[2]); }
    for (const m of t.matchAll(/<img\s[^>]*>/g)) { const s = /src="([^"]+)"/.exec(m[0]), a = /alt="([^"]+)"/.exec(m[0]); ok(s && a && fs.existsSync(path.join(GUIDE, s[1])), f + ': ' + m[0]); if (s) pics.add(s[1]); }
    const links = [...t.replace(/!\[[^\]]*\]\([^)]*\)/g, '').matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)]; ok(links.length > 1, f + ' has links');
    for (const m of links) { const [u, at] = m[2].split('#'); if (/^https?:/.test(u)) { ok(OUT.test(m[2]), f + ' links to a place that is not on the list: ' + m[2]); continue; } ok(BUILT.includes(u) || (u === '' || fs.existsSync(path.join(GUIDE, u))), f + ': the link ' + m[2] + ' leads somewhere'); if (at) { const heads = (u ? fs.readFileSync(path.join(GUIDE, u), 'utf8') : t).match(/^#+ .*$/gm).map((h) => h.replace(/^#+ /, '').toLowerCase().replace(/[^\w\- ]/g, '').replace(/ /g, '-')); ok(heads.includes(at), f + ': the place ' + m[2] + ' is there'); } }
    ok(!/https?:\/\/[^\s)]+/.test(t.replace(/\]\([^)]*\)/g, '')), f + ': no naked address in the text');
  }
  const have = (d) => fs.readdirSync(path.join(GUIDE, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? have(d + '/' + e.name) : [d + '/' + e.name])), all = have('pictures'); let sum = 0;
  for (const f of all) {
    ok(pics.has(f), 'the picture ' + f + ' stands on a page'); const b = fs.readFileSync(path.join(GUIDE, f)); sum += b.length; if (!/\.jpg$/.test(f)) continue;
    const want = DRAWN(f) || [1600, 900]; ok(b.length < LARGEST && b.length > (DRAWN(f) ? 25 : 40) * 1024, f + ' has a good size: ' + Math.round(b.length / 1024) + ' KB'); let at = 2, w = 0, h = 0, more = '';      // the parts of a JPEG: its size, and nothing written into it (EXIF, XMP, comments)
    while (at < b.length - 9 && b[at] === 0xff) { const k = b[at + 1], n = b.readUInt16BE(at + 2); if (k >= 0xc0 && k <= 0xc3) { h = b.readUInt16BE(at + 5); w = b.readUInt16BE(at + 7); } if ((k >= 0xe1 && k <= 0xef) || k === 0xfe) more += ' ' + k.toString(16); if (k === 0xda) break; at += n + 2; }
    ok(w === want[0] && h === want[1], f + ' is ' + want.join(' x ') + ': ' + w + ' x ' + h); ok(!more, f + ' carries nothing but the picture:' + more);
  }
  ok(sum < 40e6, 'all pictures of the guide together: ' + (sum / 1e6).toFixed(1) + ' MB');
  // the tool that takes them knows every one of them
  const tool = path.join(ROOT, 'tools/guide_shots.js'); if (fs.existsSync(tool)) { const J = require(tool).JOBS, can = Object.keys(J).flatMap((k) => J[k].pictures); for (const f of all.filter((q) => /\.jpg$/.test(q) && !DRAWN(q))) ok(can.includes(path.basename(f, '.jpg')), 'tools/guide_shots.js can take ' + f + ' again'); ok(new Set(can).size === can.length, 'no picture is taken by two jobs'); }
}

// ---- what stands in capitals stands in the game: the names of buttons, pages and options, and what the display says. A name that is put together there is looked for in its parts
{
  const js = fs.readdirSync(path.join(ROOT, 'demo/js')).filter((f) => /\.js$/.test(f)).map((f) => read('demo/js/' + f)).join('\n'), flat = (s) => s.replace(/&middot;|\\u00b7|\u00b7/g, ' ').replace(/&amp;/g, '&').replace(/\\'/g, "'").replace(/\\u2026|\u2026/g, '...').toUpperCase().replace(/\s+/g, ' ');
  const pages = SF.HELP_PAGES.map((p) => p.html()).join(' ').replace(/<[^>]+>/g, ' '), GAME = flat(js + ' ' + pages + ' ' + JSON.stringify(G.C.SF_MISSIONS.missions.map((m) => m.title)) + ' ' + SF.allMaps().map((m) => SF.mapTitle(m.name)).join(' '));
  // words in capitals that are no names of the game; and what the display puts together (a number, a key)
  const PLAIN = new Set(['OK', 'WASD', 'PNG', 'JPEG', 'KB', 'MB', 'GB', 'WEBGL', 'HTML', 'LB', 'RB', 'LT', 'RT', 'L3', 'R3', '3DO', '4K', '8K', '3D', 'DVD', 'I', 'A', 'WINDOWS', 'FAQ']), BUILT = [[/^INCOMING \d+$/, 'INCOMING'], [/^MEGASHIP \d+$/, 'MEGASHIP'], [/^LASER \+\d$/, 'LASER +1'], [/^PRESS SPACE TO LAUNCH$/, 'TO LAUNCH'], [/^SWITCH TO (LOW|HIGH|ULTRA)$/, 'SWITCH TO '], [/^STAY ON (LOW|HIGH|ULTRA)$/, 'STAY ON ']];
  for (const f of files) {
    // (not the tables that are made, not what a picture shows, not the names of files and keys)
    const t = text[f].replace(G.MARK, ' ').replace(/<kbd>.*?<\/kbd>/g, ' , ').replace(/\]\([^)]*\)/g, ']').replace(/<[^>]+>/g, ' , ').replace(/[*_`|#>]/g, ' , ').replace(/\u00b7/g, ' '), seen = new Set();
    for (const m of t.matchAll(/(?<![\w'])[A-Z0-9][A-Z0-9'+/&-]*(?:[ ][A-Z0-9][A-Z0-9'+/&-]*)*(?![\w])/g)) {
      let s = m[0].replace(/\s+/g, ' ').trim(); if (!/[A-Z]{2}/.test(s) || /^[TEMH]\/\d+$/.test(s)) continue; if (seen.has(s)) continue; seen.add(s); if (PLAIN.has(s)) continue; const b = BUILT.find((q) => q[0].test(s)); if (b) s = b[1];
      // a sentence in capitals may begin with a word of the text around it ("A", "I"): the longest part counts
      const cut = s.replace(/^(I|A) /, ''); ok(GAME.includes(s) || GAME.includes(cut), f + ': "' + m[0] + '" stands nowhere in the game');
    }
  }
  // the keys in the text are keys of the game
  const K = new Set(SF.keymap.actions.flatMap((a) => (a.keys.length ? a.keys.map((c) => SF.keymap.codeLabel(c)) : []).concat(SF.keymap.label(a.id)))); for (const k of ['Left Shift', 'Right Shift']) if (K.has(k)) K.add('Shift');
  for (const f of files) for (const m of new Set([...text[f].matchAll(/<kbd>(.*?)<\/kbd>/g)].map((q) => q[1].replace(/&lt;/g, '<')))) ok(K.has(m), f + ': the key ' + m + ' does something in the game');
}

// ---- Markdown that reads well everywhere: headings in sentence case, tables of four columns at most, only the few HTML words GitHub shows, lines that end with LF
for (const f of files) {
  const t = text[f], own = t.replace(G.MARK, ''); ok(!t.includes('\r'), f + ' ends its lines with LF'); ok(!/[ \t]+$/m.test(own), f + ': no blanks at the end of a line'); ok(/^# [^\n]+\n/.test(t) && (t.match(/^# /gm) || []).length === 1, f + ' has one title');
  for (const m of t.matchAll(/<\/?([a-z]+)[^>]*>/g)) if (!/^(img|br|details|summary|kbd|picture|p|b)$/.test(m[1])) ok(false, f + ': the HTML word ' + m[1]);
  for (const m of t.matchAll(/^\|(?:---\|)+$/gm)) ok(m[0].split('|').length - 2 <= 4, f + ': a table has ' + (m[0].split('|').length - 2) + ' columns');
  let head = 0; for (const l of t.split('\n')) if (/^\|/.test(l)) { const n = l.replace(/\\\|/g, '').split('|').length; if (!head) head = n; ok(n === head, f + ': a row of a table has another number of cells: ' + l.slice(0, 60)); } else head = 0;
  for (const m of t.matchAll(/^#{2,4} (.+)$/gm)) { const w = m[1].replace(/<[^>]+>/g, '').split(/\s+/); ok(!/^[a-z]/.test(w[0]) && w.slice(1).filter((q) => /^[A-Z][a-z]/.test(q)).length < 2, f + ': the heading "' + m[1] + '" is a sentence, not a title'); }
  ok((t.match(/^<details/gm) || []).length === (t.match(/^<\/details>/gm) || []).length, f + ': what folds up also ends');
}

// ---- nothing private, no word of the workshop, nothing that sounds as if the old game itself were given away
{
  const no = [/idleStarF/, /\bIdle\b/, /\b[A-Z]:[\\/]/, /[\w.+-]+@[\w-]+\.\w+/, /docs\/(ai|dev|prompts)/, /exchange\//, /source\//, /production\//, /\b(TODO|FIXME|XXX|lorem ipsum)\b/i, /\b(Claude|ChatGPT|Codex|Antigravity|AI)\b/, /\bsimulation\b|\bshader|\brender|\bfixture|\boracle/i, /free download of Star Fighter/i];
  for (const f of files) for (const re of no) { const m = re.exec(text[f]); ok(!m, f + ' contains "' + (m && m[0]) + '"'); }
  ok(/remake/.test(text['README.md']) && /fan project/.test(text['README.md']) && /no connection with/.test(text['README.md']), 'the contents say that it is a remake and a fan project');
  // said honestly: what nobody has tried yet
  ok(/nobody has flown with a real one yet/.test(text['02-flying.md']) && /not tried yet/.test(text['08-options-and-questions.md']) && /Chrome and Edge on Windows/.test(text['08-options-and-questions.md']), 'the guide says what was not tried: a real gamepad, other browsers');
}

console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
