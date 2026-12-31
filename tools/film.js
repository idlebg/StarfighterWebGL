// tools/film.js — the film of the game and the short loops for the README and for posts, all of it made here: real flights in the real page on ULTRA, taken picture by picture with
// their own sound, put together with titles and written as MP4 and WebP. Needs Chrome (or Edge) and a graphics card, and Python with Pillow for the WebP and the sheets; no other program.
//
//   node tools/film.js                     everything: the shots, the film, its poster, the loops
//   node tools/film.js shots [dig,dock]    only take shots (what is there and unchanged stays; --again takes it anew)
//   node tools/film.js cut                 the film and the poster out of the shots that are there
//   node tools/film.js stills 40,200       pictures of the cut film before it is encoded (or 0-300/15: from, to, step), with a sheet
//   node tools/film.js loops [dig]         the loops: WebP in docs/screens/release/loops/, MP4 without sound in its folder mp4/
//   node tools/film.js check [FILE]        measures a film: pictures, doubled or black ones, size, loudness, and plays it once in the browser; a sheet of its pictures beside it
//   node tools/film.js look NAME A B       a quick small look at a shot from second A to B of its flight, as a sheet: to find a good moment
//   --work DIR  where the pictures lie (12 GB; default: the temp folder)      --out DIR  where the film goes (production/release)      --lanes N  shots at the same time (2)      --mbit N  only one size of the film (default: 10 million bits a second in the release folder, 17 in its folder for-posts/)
//   --scale 1.3334   so many pixels of the card to a point of the picture (2: every picture is worked out at 3840 x 2160 and made smaller, which wants a card with much memory; 1.3334 is 2560 x 1440 and should fit into 8 GB with one lane. Added for 1.0.0-rc.2 and not tried: that version got no film)
//
// How it works: film_page.js holds the clock of the page and renders its sound in step, film_take.js takes one shot, film_shots.js says what is flown and in which order it stands,
// film_cut.js draws titles and encodes (Chrome's WebCodecs), film_mp4.js writes the file, film_sound.js mixes and measures, film_check.js looks at the result, film_loops.py writes the WebP.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const TAKE = require('./film_take.js'), CUTTER = require('./film_cut.js'), SOUND = require('./film_sound.js'), { check } = require('./film_check.js'), { SHOTS, FILM, LOOPS, POSTER } = require('./film_shots.js');
const PYTHON = process.env.SF_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ROOT = path.join(__dirname, '..'), a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }, has = (k) => a.includes('--' + k), words = a.filter((q, i) => q[0] !== '-' && !(i && /^--(work|out|lanes|quality|every|w|cols|mbit|scale)$/.test(a[i - 1])));
const WORK = path.resolve(get('work', path.join(os.tmpdir(), 'sf_film'))), OUT = path.resolve(get('out', path.join(ROOT, 'production/release'))), LOOPDIR = path.join(ROOT, 'docs/screens/release/loops'), VERSION = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim(), NAME = 'StarfighterWebGL-' + VERSION + '-film.mp4', TITLE = 'Starfighter WebGL';
const pad = (n) => String(n).padStart(4, '0'), hash = (o) => crypto.createHash('sha1').update(JSON.stringify(o)).digest('hex').slice(0, 12), folder = (n) => path.join(WORK, 'shots', n), known = (n) => { try { return JSON.parse(fs.readFileSync(path.join(folder(n), 'take.json'), 'utf8')); } catch (e) { return null; } };

// a browser profile of our own for each lane, that nobody else uses now: its store of translated shaders makes the second start quick
const held = [], alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }; process.on('exit', () => { for (const l of held) try { fs.unlinkSync(l); } catch (e) { /* gone */ } });
async function profile() { for (;;) { for (let i = 0; i < 12; i++) { const d = path.join(WORK, 'profiles', 'p' + i), l = d + '.lock'; fs.mkdirSync(d, { recursive: true }); try { if (!alive(+fs.readFileSync(l, 'utf8'))) fs.unlinkSync(l); } catch (e) { /* free */ } try { fs.writeFileSync(l, String(process.pid), { flag: 'wx' }); held.push(l); return d; } catch (e) { /* taken */ } } await new Promise((r) => setTimeout(r, 500)); } }

// what a shot shows and what it sounds like are kept apart: another mix needs no new pictures, the flight is flown once more without them (deaf: nothing is drawn)
const looks = (S) => { const { mix, vol, tail, ...q } = S; return hash(has('scale') ? Object.assign({ scale: +get('scale') }, q) : q); }, sounds = (S) => hash([looks(S), S.mix, S.vol, S.tail, TAKE.MIX, TAKE.VOL]);
async function shots(names, srv) {
  const old = names.filter((n) => { const k = known(n); return !has('again') && k && k.looks === looks(SHOTS[n]) && k.sounds !== sounds(SHOTS[n]); }), todo = old.concat(names.filter((n) => { const k = known(n); return has('again') || !k || k.looks !== looks(SHOTS[n]); })), bad = [], lane = async () => { const prof = await profile(); while (todo.length) { const n = todo.shift(), dir = folder(n), deaf = old.includes(n); if (!deaf) fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); const r = await TAKE.take(n, SHOTS[n], { dir, url: srv.url + '/shots/' + n, profile: prof, deaf, scale: +get('scale', 0) || undefined }); if (!r) { bad.push(n); continue; } r.looks = looks(SHOTS[n]); r.sounds = sounds(SHOTS[n]); fs.writeFileSync(path.join(dir, 'take.json'), JSON.stringify(r)); } };
  console.log(names.length - todo.length + ' shots are there, ' + todo.length + ' to take' + (old.length ? ', ' + old.length + ' of them only the sound' : '')); await Promise.all(Array.from({ length: Math.min(+get('lanes', 2), todo.length) }, lane)); if (bad.length) throw new Error('these shots did not work: ' + bad.join(', '));
}

// ---- the list of pieces (film_shots.js) -> what is drawn in every picture, and which sound lies where
function plan(P) {
  const frames = [], clips = [], cuts = []; let at = 0; const pic = (c, k) => 'shots/' + c.shot + '/f' + pad(Math.max(0, Math.min((known(c.shot) || {}).count - 1 || 1e9, c.from + k))) + '.png';
  P.pieces.forEach((c, i) => {
    const n = c.n, j = c.join || 0, s = at - j; c.at = s; cuts.push(s); for (let k = 0; k < n; k++) { const f = s + k, z = c.zoom ? 1 + c.zoom * k / n : undefined, q = { img: pic(c, k) }; if (z) Object.assign(q, { z, cx: c.cx, cy: c.cy }); if (k < j) { q.a = (k + 1) / (j + 1); frames[f].push(q); } else frames[f] = [q]; }
    const next = P.pieces[i + 1], lead = c.lead == null ? 0 : c.lead, over = c.over == null ? (next ? 0.30 : 1.5) : c.over, sec = n / 30 + lead + over; clips.push({ shot: c.shot, at: s / 30 - lead, from: (c.from + 1) / 30 - lead, len: sec, db: c.db || 0, in: c.in == null ? (j ? j / 30 : 0.010) : c.in, out: c.fade == null ? Math.max(0.03, over) : c.fade }); at = s + n;
  });
  for (const l of P.layers || []) for (let k = 0; k < l.n; k++) { const f = frames[l.at + k]; if (!f) continue; const v = l.draw(k, l.n); if (v) f.push(...[].concat(v)); }
  return { frames, clips, cuts, n: at, extra: P.extra || [] };
}
const sound = (n) => { const b = fs.readFileSync(path.join(folder(n), 'sound.f32')); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

async function film(srv) {
  const P = plan(FILM), t0 = Date.now(), files = {}, seconds = P.n / 30, clips = P.clips.map((c) => Object.assign({}, c, { data: files[c.shot] || (files[c.shot] = sound(c.shot)) })), extra = P.extra.length ? await CUTTER.sounds(srv.url, WORK, ROOT, [...new Set(P.extra.map((e) => e.id))]) : {};
  for (const e of P.extra) clips.push({ data: extra[e.id], at: e.at / 30, from: e.from || 0, len: e.len || extra[e.id].length / 96000 / (e.rate || 1), db: e.db || 0, in: e.in, out: e.out, rate: e.rate }); console.log('film: ' + P.n + ' pictures, ' + seconds.toFixed(2) + ' s, ' + P.clips.length + ' pieces');
  const raw = SOUND.mix(seconds, clips); for (let i = 0, n = Math.round(SOUND.RATE * 0.9), m = raw.length / 2; i < n; i++) { const k = Math.sin((i / n) * Math.PI / 2); raw[(m - 1 - i) * 2] *= k; raw[(m - 1 - i) * 2 + 1] *= k; } const M = SOUND.master(raw, { lufs: -16, peak: -1.6 }); console.log('sound: ' + M.gain + ' dB more, the limiter took ' + M.cut + ' dB at most');
  // two sizes: the large one for places that encode it once more, the small one to download from the release page
  const out = path.join(WORK, 'out', NAME); for (const [mbit, to] of has('mbit') ? [[+get('mbit'), OUT]] : [[17, path.join(OUT, 'for-posts')], [10, OUT]]) {
    const r = await CUTTER.make({ url: srv.url, dir: WORK, frames: P.frames, sound: M.sound, rate: SOUND.RATE, out, cuts: P.cuts, title: TITLE, comment: 'idlebg.com/StarfighterWebGL', bits: mbit * 1e6, video: { bitrateMode: 'variable' }, say: (t) => console.log('  ' + t) }); console.log('film: ' + (r.bytes / 1e6).toFixed(1) + ' MB in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s' + (r.errors.length ? ' ERRORS ' + r.errors : ''));
    fs.mkdirSync(to, { recursive: true }); fs.copyFileSync(out, path.join(to, NAME));
  }
  await CUTTER.stills(srv.url, WORK, [POSTER.map((q) => (q.shot ? { img: 'shots/' + q.shot + '/f' + pad(q.from) + '.png' } : q))], [0], 'out/poster'); execFileSync(PYTHON, [path.join(__dirname, 'film_loops.py'), 'poster', path.join(WORK, 'out/poster/s0000.png'), path.join(OUT, 'film-poster.jpg')], { stdio: 'inherit' });
}

async function loops(names, srv) {
  for (const n of names) {
    const L = LOOPS[n], P = plan(L), dir = path.join(WORK, 'loops', n); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); let F = P.frames; const x = L.wrap || 0; if (x) { const end = F.slice(F.length - x); F = F.slice(0, F.length - x); for (let k = 0; k < x; k++) F[k] = end[k].concat(F[k].map((q) => (q.img ? Object.assign({}, q, { a: (q.a == null ? 1 : q.a) * (k + 1) / (x + 1) }) : q))); }      // the end runs into the beginning
    const first = L.first || 0; F = F.slice(first).concat(F.slice(0, first));      // a loop has no beginning: it starts with a picture that is good when nothing moves
    await CUTTER.stills(srv.url, WORK, F, F.map((_, i) => i), 'loops/' + n, [960, 540]); const mp4 = path.join(LOOPDIR, 'mp4', 'loop-' + n + '.mp4'), r = await CUTTER.make({ url: srv.url, dir: WORK, frames: F, fps: L.fps || 25, out: mp4, cuts: [], title: TITLE, bits: L.bits || 10e6, video: { bitrateMode: 'variable' } }); console.log('loop-' + n + '.mp4 ' + (r.bytes / 1e6).toFixed(2) + ' MB, ' + F.length + ' pictures');
    fs.mkdirSync(LOOPDIR, { recursive: true }); execFileSync(PYTHON, [path.join(__dirname, 'film_loops.py'), 'loop', dir, path.join(LOOPDIR, 'loop-' + n), String(L.fps || 25), String(L.most || 4.7)], { stdio: 'inherit' }); if (L.also) fs.copyFileSync(path.join(LOOPDIR, 'loop-' + n + '.webp'), path.join(ROOT, L.also));
  }
}

process.setMaxListeners(200);      // (every page that is opened waits for the end of the program)
(async () => {
  const what = words[0] || 'all', srv = await TAKE.server(WORK, path.join(ROOT, 'demo')), list = words[1] ? words[1].split(',') : null, used = (L) => [...new Set(L.flatMap((P) => P.pieces.map((c) => c.shot)))]; fs.mkdirSync(WORK, { recursive: true });
  try {
    if (what === 'shots') await shots(list || Object.keys(SHOTS), srv);
    if (what === 'look') { const S = SHOTS[words[1]], dir = path.join(WORK, 'look', words[1]), from = +(words[2] || S.skip || 0), to = +(words[3] || from + S.len), every = +get('every', 6); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); await TAKE.take(words[1], S, { dir, url: srv.url + '/look/' + words[1], profile: await profile(), look: { from, to, every, w: +get('w', 480), quality: get('quality', 'high') } }); execFileSync(PYTHON, [path.join(__dirname, 'film_loops.py'), 'sheet', dir, dir + '.jpg', String(from), String(every / (S.fps || 30)), '6', '320'], { stdio: 'inherit' }); }
    if (what === 'all') await shots(used([FILM, ...Object.values(LOOPS)]).concat(POSTER.filter((q) => q.shot).map((q) => q.shot)).filter((n, i, l) => l.indexOf(n) === i), srv);
    if (what === 'stills') {
      const F = plan(LOOPS[words[2]] || FILM).frames, m = /^(\d+)-(\d+)(?:\/(\d+))?$/.exec(words[1] || '0-99999/30'), L = m ? F.map((_, i) => i).filter((i) => i >= +m[1] && i <= +m[2] && (i - m[1]) % +(m[3] || 15) === 0) : words[1].split(',').map(Number), dir = path.join(WORK, 'out/stills'); fs.rmSync(dir, { recursive: true, force: true });
      await CUTTER.stills(srv.url, WORK, F, L, 'out/stills', has('big') ? undefined : [960, 540]); execFileSync(PYTHON, [path.join(__dirname, 'film_loops.py'), 'sheet', dir, path.join(WORK, 'out/stills.jpg'), String((m ? +m[1] : 0) / 30), String((m ? +(m[3] || 15) : 1) / 30), get('cols', '6'), get('w', '320')], { stdio: 'inherit' });
    }
    if (what === 'cut' || what === 'all') await film(srv); if (what === 'loops' || what === 'all') await loops(list || Object.keys(LOOPS), srv);
    if (what === 'check' || what === 'all') {
      const f = path.resolve(words[0] === 'check' && words[1] ? words[1] : path.join(OUT, NAME)), here = path.join(WORK, 'out/check.mp4'); fs.mkdirSync(path.dirname(here), { recursive: true }); fs.copyFileSync(f, here); const r = await check({ url: srv.url, dir: WORK, file: 'out/check.mp4', sheet: { every: 15, w: 320, cols: 8, out: 'out/sheet.jpg' }, play: !has('quick') }), s = r.sound; fs.writeFileSync(path.join(WORK, 'out/check.json'), JSON.stringify(r));
      console.log(path.basename(f) + ': ' + (r.bytes / 1e6).toFixed(1) + ' MB, ' + r.seconds.toFixed(2) + ' s'); for (const t of r.tracks) console.log('  ' + JSON.stringify(t)); console.log('  pictures ' + r.pictures + ', the same as the one before: ' + (r.same.length ? r.same.join() : 'none') + ', black: ' + (r.dark.length ? r.dark.join() : 'none')); if (s) console.log('  sound ' + s.lufs + ' LUFS, loudest 3 s ' + s.short + ', range ' + s.range + ' LU, true peak ' + s.tp + ' dBTP'); if (r.play) console.log('  played: ' + JSON.stringify(r.play)); if (r.errors.length) console.log('  ERRORS ' + r.errors); console.log('  sheet: ' + path.join(WORK, 'out/sheet.jpg'));
    }
  } finally { srv.close(); }
})().catch((e) => { console.error(e.stack); process.exitCode = 1; });
