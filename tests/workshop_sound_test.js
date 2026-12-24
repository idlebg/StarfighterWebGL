// node tests/workshop_sound_test.js — the sound library in workshop/sounds/: the pages are what the catalogue and the recipes say (tools/make_sound_pages.py --check, when Python is here), every sound of
// the catalogue stands on exactly one page with its picture, every link, picture and WAV a page names exists and nothing lies there unnamed, the pairs are real WAVs of the same length without anything
// hidden in them, and the listening page loads only files that exist, from here, asks nobody for a verdict and names nobody.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), HOME = path.join(ROOT, 'workshop', 'sounds');
let passes = 0, fails = 0, skips = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL ' + msg); } };
const skip = (msg) => { skips++; console.log('SKIP ' + msg); };
const read = (f) => fs.readFileSync(path.join(HOME, f), 'utf8'), here = (f) => fs.existsSync(path.join(HOME, f)), size = (f) => fs.statSync(path.join(HOME, f)).size;

const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'audio', 'SOUND_CATALOG.json'), 'utf8')), IDS = Object.keys(CAT.sounds);
const box = {}; box.window = box; box.globalThis = box; vm.createContext(box); vm.runInContext(read('listen_data.js'), box); const DATA = box.SF_LISTEN;
const PAGES = fs.readdirSync(HOME).filter((f) => f.endsWith('.md')), GROUPS = DATA.groups.map((g) => g.file + '.md');

// ------------------------------------------------------------------------------------------------ up to date
{
  let r = null; for (const cmd of ['python', 'python3', 'py']) { r = spawnSync(cmd, [path.join('tools', 'make_sound_pages.py'), '--check'], { cwd: ROOT, encoding: 'utf8' }); if (!r.error && !/was not found|not recognized/.test(r.stderr || '')) break; }
  const said = r.error ? '' : (r.stdout + r.stderr).trim();
  if (r.error || /was not found/.test(said)) skip('the pages against the recipes: python 3 not found');
  else if (/ModuleNotFoundError|No module named/.test(said)) skip('the pages against the recipes: ' + said.split(/\r?\n/).pop() + ' (pip install numpy scipy soundfile)');
  else ok(r.status === 0, 'the pages are what the catalogue and the recipes say: ' + said.split(/\r?\n/).slice(0, 6).join(' | '));
}

// ------------------------------------------------------------------------------------------------ every sound on exactly one page
const png = (f) => { const b = fs.readFileSync(path.join(HOME, f)); if (b.length < 57 || b.toString('latin1', 1, 4) !== 'PNG') return { w: 0, h: 0, chunks: ['no PNG'] }; return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), chunks: (() => { const out = []; let i = 8; while (i < b.length) { out.push(b.toString('latin1', i + 4, i + 8)); i += 12 + b.readUInt32BE(i); } return out; })() }; };
{
  const S = DATA.strip;
  const on = {}; for (const g of GROUPS) for (const m of read(g).matchAll(/^### (\S+)$/gm)) (on[m[1]] = on[m[1]] || []).push(g);
  for (const id of IDS) {
    ok((on[id] || []).length === 1, id + ' stands on exactly one page: ' + (on[id] || ['none']).join(', '));
    const g = DATA.groups.filter((x) => x.ids.includes(id)); ok(g.length === 1 && on[id] && on[id][0] === g[0].file + '.md', id + ': the listening page has it in the same group');
    const t = on[id] ? read(on[id][0]).split('### ' + id + '\n')[1].split('\n### ')[0] : '', r = DATA.recipe[id];
    ok(t.includes('](spectrograms/' + id + '.png)') && t.includes('sound_recipes.py#L' + r[1] + '-L' + r[2] + ')') && /\*Built from:\* \S/.test(t) && t.includes(' LUFS'), id + ': picture, how it is built, loudness and the lines of its recipe');
    if (!here('spectrograms/' + id + '.png')) { ok(false, id + ' has a picture'); continue; }
    const q = png('spectrograms/' + id + '.png'); ok(q.w === S.w && q.h === S.h, id + ': its picture is ' + q.w + ' x ' + q.h + ', the listening page draws its line for ' + S.w + ' x ' + S.h);
  }
  ok(Object.keys(on).length === IDS.length, 'the pages hold ' + Object.keys(on).length + ' sounds, the catalogue ' + IDS.length);
  // the lines really are the ones that make the sound
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'sound_recipes.py'), 'utf8').split('\n');
  for (const id of IDS) { const [name, a, b] = DATA.recipe[id], t = src.slice(a - 1, b).join('\n'); ok(t.includes('def ' + name.split('(')[0] + '(') && (/\(/.test(name) || t.includes("@snd('" + id + "'")), id + ': lines ' + a + ' to ' + b + ' hold ' + name); }
}

// ------------------------------------------------------------------------------------------------ what a page names is there, and what is there is named
const slug = (h) => h.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_]|<[^>]+>/g, '').trim().toLowerCase().replace(/[^\w\- ]/g, '').replace(/ /g, '-');
const OUTSIDE = /^https:\/\/(idlebg\.com|x\.com\/idlebg|github\.com\/idlebg|idlebg\.github\.io\/StarfighterWebGL|huggingface\.co\/FFusion|civitai\.com\/user\/idle)(?=[/#?]|$)/;
const PRIVATE = /\bIdle\b|\bClaude\b|\bCodex\b|Antigravity|CLAUD[e]win|docs\/ai\/|exchange\/|tools\/production|[\w.+-]+@[\w-]+\.[a-z]{2,}|(?<![A-Za-z])[A-Z]:[\\/]/;
const named = new Set(['README.md', 'made.json', 'listen.html', 'listen_data.js']);
{
  const heads = {}; const anchors = (f) => heads[f] || (heads[f] = new Set([...fs.readFileSync(f, 'utf8').replace(/^```[\s\S]*?^```/gm, '').matchAll(/^#{1,6} (.+)$/gm)].map((m) => slug(m[1]))));
  for (const f of PAGES) {
    const t = read(f), body = t.replace(/^```[\s\S]*?^```/gm, ''), bad = [];
    for (const m of body.matchAll(/(!?)\[((?:[^\[\]]|\[[^\]]*\])*)\]\(([^)\s]+)\)/g)) {
      const [ref, hash] = m[3].split('#');
      if (m[1] && m[2].trim().length < 12) bad.push('a picture without a description: ' + ref);
      if (/^[a-z]+:/.test(ref)) { if (!OUTSIDE.test(ref)) bad.push('a link to somewhere else: ' + ref); if (ref.endsWith('/listen.html') && hash && !IDS.includes(hash) && hash !== 'pairs' && !DATA.groups.some((g) => g.file === hash)) bad.push('the listening page does not know #' + hash); continue; }
      const file = ref ? path.join(HOME, ref) : path.join(HOME, f); if (!fs.existsSync(file)) { bad.push('not there: ' + ref); continue; }
      if (!ref.startsWith('..') && ref) named.add(ref); if (hash && file.endsWith('.md') && !anchors(file).has(hash)) bad.push('no such heading: ' + m[3]);
    }
    for (const m of body.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)) { if (!here(m[2])) bad.push('no picture ' + m[2]); else named.add(m[2]); }      // (also the ones inside a link)
    ok(!bad.length, f + ': ' + bad.slice(0, 5).join('; ')); ok(!PRIVATE.test(t), f + ' names nobody: ' + (PRIVATE.exec(t) || [''])[0]); ok(!/\r/.test(t) && t.endsWith('\n'), f + ' has LF line ends');
    ok((body.match(/^\|.*\|$/gm) || []).every((l) => l.replace(/\\\|/g, '').split('|').length <= 6), f + ': no table has more than four columns');
  }
  const all = []; (function walk(d) { for (const n of fs.readdirSync(path.join(HOME, d))) { const p = d ? d + '/' + n : n; if (fs.statSync(path.join(HOME, p)).isDirectory()) walk(p); else all.push(p); } })('');
  const lost = all.filter((p) => !named.has(p)); ok(!lost.length, 'nothing lies there that no page names: ' + lost.slice(0, 5).join(', '));
  for (const p of all.filter((q) => /\.(png|jpg)$/.test(q))) {
    ok(size(p) <= 300000, p + ' stays under 300 kB: ' + size(p)); const b = fs.readFileSync(path.join(HOME, p)).toString('latin1', 0, 4096);
    ok(p.endsWith('.png') ? png(p).chunks.every((c) => ['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS'].includes(c)) : !/Exif|http:\/\/ns\.adobe|Photoshop/.test(b), p + ' carries no hidden data');
  }
  const sum = (re) => all.filter((p) => re.test(p)).reduce((a, p) => a + size(p), 0) / 1e6;
  ok(sum(/^spectrograms\//) < 5.2, 'the pictures of the sounds stay under 5.2 MB: ' + sum(/^spectrograms\//).toFixed(2)); ok(sum(/^pairs\/.*wav$/) < 12, 'the pairs stay under 12 MB: ' + sum(/^pairs\/.*wav$/).toFixed(2));
}

// ------------------------------------------------------------------------------------------------ the pairs
{
  ok(DATA.pairs.length >= 8 && DATA.pairs.length <= 12, DATA.pairs.length + ' pairs');
  for (const p of DATA.pairs) {
    const e = CAT.sounds[p.id], n = p.id + '__v' + p.variant, seen = [];
    ok(e && p.variant <= e.variants && p.text.length > 20, n + ' is a sound of the catalogue');
    for (const w of p.names) {
      const f = 'pairs/' + n + '_' + w + '.wav'; if (!here(f)) { ok(false, f + ' is there'); continue; }
      const b = fs.readFileSync(path.join(HOME, f)), chunks = []; let i = 12, fmt = 0, data = 0; while (i + 8 <= b.length) { const t = b.toString('latin1', i, i + 4), l = b.readUInt32LE(i + 4); chunks.push(t); if (t === 'fmt ') fmt = i + 8; if (t === 'data') data = l; i += 8 + l + (l & 1); }
      ok(b.toString('latin1', 0, 4) === 'RIFF' && chunks.join() === 'fmt ,data', f + ' holds format and samples, nothing else: ' + chunks.join());
      ok(b.readUInt16LE(fmt) === 1 && b.readUInt32LE(fmt + 4) === 48000 && b.readUInt16LE(fmt + 14) === 24 && b.readUInt16LE(fmt + 2) === e.channels, f + ': 48 kHz, 24 bit, ' + e.channels + ' channels'); seen.push(data);
    }
    ok(seen.length === 2 && seen[0] === seen[1] && Math.abs(seen[0] / (144000 * e.channels) - p.seconds) < 0.006, n + ': both are ' + p.seconds + ' s long');
    ok(Math.abs(p.numbers[0].lufs - p.numbers[1].lufs) < 0.05, n + ': both are equally loud (' + p.numbers.map((q) => q.lufs) + ')');
  }
}

// ------------------------------------------------------------------------------------------------ the listening page
{
  const t = read('listen.html'), srcs = [...t.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]), own = [...t.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  ok(srcs.length >= 9 && srcs.every((s) => !/^[a-z]*:?\/\//.test(s) && here(s)), 'every script it loads is there: ' + srcs.filter((s) => !here(s)));
  for (const s of ['../../docs/audio/sound_catalog.js', 'listen_data.js', '../../demo/js/sf_sound_bank.js', '../../demo/js/sf_mixer.js', '../../demo/js/sf_audio.js', ...['wpn', 'exp', 'ship', 'ui', 'amb'].map((g) => '../../demo/data/sfx_' + g + '.js')]) ok(srcs.includes(s), 'it loads ' + s);
  ok(own.length === 2, 'its own code stands in the page'); for (const c of own) { let e = ''; try { new vm.Script(c); } catch (x) { e = String(x); } ok(!e, 'its code can be read: ' + e); }
  const code = own.join('\n').replace(/(^|\s)\/\/[^\n]*/g, '$1');
  ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|\bimport\s*\(|<link\b[^>]*href|@import|url\(/.test(code + t.replace(/<script>[\s\S]*?<\/script>/g, '')), 'it asks the network for nothing');
  ok(!/localStorage|sessionStorage|indexedDB|document\.cookie/.test(code), 'it stores nothing');
  ok([...t.matchAll(/(?:href|src)="(https?:[^"]+)"/g)].every((m) => OUTSIDE.test(m[1])) && /^https:\/\/github\.com\/idlebg\/StarfighterWebGL$/.test(DATA.repo), 'its links lead only to our own places');
  ok(!/verdict|approve|\bredo\b|copy my notes|class="note"|data-s=/i.test(t), 'it asks for no verdicts'); ok(!/masters(_pn)?\//.test(code), 'it offers no master that is not in the repository');
  ok(!PRIVATE.test(t) && !PRIVATE.test(read('listen_data.js')), 'it names nobody: ' + (PRIVATE.exec(t) || PRIVATE.exec(read('listen_data.js')) || [''])[0]);
  ok(t.includes("'spectrograms/' + id + '.png'") || t.includes('src="spectrograms/\' + id + \'.png"'), 'it shows the pictures of this folder');
  const old = [...t.matchAll(/'((?:wpn|enm|imp|exp|deb|ship|pick|ui|eng)\.[a-z0-9.]+)':/g)].map((m) => m[1]); ok(old.length > 30 && old.every((i) => CAT.sounds[i]), 'every sound it compares with the old synth exists: ' + old.filter((i) => !CAT.sounds[i]));
  ok(Object.keys(DATA.near).every((i) => CAT.sounds[i]), 'every distance belongs to a sound');
}

console.log(passes + ' passed, ' + fails + ' failed' + (skips ? ', ' + skips + ' skipped' : '')); process.exit(fails ? 1 : 0);
