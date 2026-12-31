// tools/film_take.js — one shot of the film, taken picture by picture in the real page (tools/film.js calls it). The pictures and the sound come back to a
// small server of ours on this computer, which writes them into a folder.
'use strict';
const fs = require('fs'), http = require('http'), path = require('path'), { open } = require('./page_driver.js'), PAGE = require('./film_page.js');

// how the game's sounds stand to each other in the film (decibels; -99: left out), and the volumes of the options (percent)
const MIX = { 'wpn.laser': -4, 'enm.gun': -5, 'enm.fighter.laser': -4, 'imp.object': -2, 'imp.ground': -2, 'exp.m': 3, 'warn.': -99, 'cue.': -99, 'enm.near': -5, 'ui.msg': -99, 'ui.objective': -99, 'radio.': -99, 'pick.crystal': -6 }, VOL = { engine: 72 };
// what the page starts with: a new visitor's options with what a film needs, a ship that has been flown for a while
const SHIP = { v: 1, laser: 4, shields: 5, engine: 4, control: 5, stock: { atg: 20, ata: 30, bomb: 8, beam: 0, multi: 6, mine: 4, ecm: 10 }, pods: 0, xp: {}, rack: [1, 3, 2, 0], cheat: false };
const storage = (S) => ({ 'idleStarF.options': JSON.stringify(Object.assign({ v: 2, gameplay: 'modern', fps: false, godMission: true, godBattle: true, clips: false }, S.opts)), 'idleStarF.quality': S.quality || 'ultra', 'idleStarF.hints': '{}',
  'idleStarF.ship': JSON.stringify(Object.assign({}, SHIP, S.ship)), 'idleStarF.progress': JSON.stringify({ done: Object.fromEntries((S.done || []).map((id) => [id, { score: 5000, ticks: 3000 }])) }), 'idleStarF.news': fs.readFileSync(path.join(__dirname, '../VERSION'), 'utf8').trim() });

// the server: POST /folder/file writes, GET /folder/file reads, GET / is an empty page (tools/film_cut.js works in it), GET /game/... the files of the game
async function server(dir, game) {
  const TYPE = { '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.js': 'text/javascript', '.mp4': 'video/mp4' };
  const s = http.createServer((q, r) => {
    r.setHeader('Access-Control-Allow-Origin', '*'); r.setHeader('Access-Control-Allow-Headers', '*'); r.setHeader('Access-Control-Allow-Private-Network', 'true'); if (q.method === 'OPTIONS') { r.end(); return; }
    const name = decodeURIComponent(new URL(q.url, 'http://x').pathname).slice(1), g = game && q.method === 'GET' && name.startsWith('game/'), top = g ? game : dir, f = path.join(top, g ? name.slice(5) : name); if (path.relative(top, f).startsWith('..')) { r.statusCode = 403; r.end(); return; }
    if (q.method === 'POST') { const b = []; q.on('data', (d) => b.push(d)); q.on('end', () => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.concat(b)); r.end('ok'); }); return; }
    if (!name) { r.setHeader('Content-Type', 'text/html; charset=utf-8'); r.end('<!DOCTYPE html><meta charset="utf-8"><title>film</title><body>'); return; }
    fs.stat(f, (e, st) => {
      if (e || !st.isFile()) { r.statusCode = 404; r.end(); return; } r.setHeader('Content-Type', TYPE[path.extname(f)] || 'application/octet-stream'); r.setHeader('Accept-Ranges', 'bytes'); const m = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range || ''); if (!m) { r.setHeader('Content-Length', st.size); fs.createReadStream(f).pipe(r); return; }
      const a = m[1] ? +m[1] : st.size - +m[2], b = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1; r.statusCode = 206; r.setHeader('Content-Range', 'bytes ' + a + '-' + b + '/' + st.size); r.setHeader('Content-Length', b - a + 1); fs.createReadStream(f, { start: a, end: b }).pipe(r);
    });
  }); s.listen(0, '127.0.0.1'); await new Promise((r) => s.once('listening', r)); return { url: 'http://127.0.0.1:' + s.address().port, close: () => { s.close(); s.closeAllConnections(); } };
}

// S: a shot of tools/film_shots.js (all its fields are explained there). o: { dir (its folder), url (the server's address of that folder), profile, look: { every, w, from, to } (a quick look instead of the real thing) }
// a page that does not answer (a browser that has died, a card without memory) must not hold everything: what it was doing is said, and the shot is taken again
const within = (job, sec) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('no answer for ' + sec + ' s')), sec * 1000); job.then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); no(e); }); });
async function take(name, S, o) { for (let n = 0; n < 3; n++) { const r = await once(name, S, o); if (r) return r; } return null; }
async function once(name, S, o) {
  const L = o.look, len = L && L.to != null ? L.to - (L.from || 0) : S.len, skip = L && L.from != null ? L.from : S.skip || 0, warm = S.warm == null ? 1.2 : S.warm, tail = L ? 0.1 : S.tail == null ? 2.5 : S.tail, size = L || o.deaf ? [960, 540] : [1920, 1080];
  const q = (S.q || '?') + (/[?&]hud=/.test(S.q) || S.over || S.dom ? '' : '&hud=0') + '&quality=' + (L && L.quality ? L.quality : S.quality || 'ultra'), fps = S.fps || 30, pre = Math.max(0, skip - warm), t0 = Date.now(), lines = [];
  const page = await open(q, { size, scale: L || S.dom || o.deaf ? 1 : S.scale || o.scale || 2, file: true, before: PAGE.before({ sec: skip + warm + len + tail + 3, seed: S.seed }), storage: storage(S), profile: o.profile || null }), p = Object.assign({}, page, { eval: (js) => within(page.eval(js), 75) }), say = (t) => { lines.push(t); if (!o.quiet) console.log(name.padEnd(12), ((Date.now() - t0) / 1000).toFixed(1).padStart(6) + ' s ', t); };
  try {
    if (S.menu) await p.until('!!(window.SF && SF.app && SF.app.front && SF.app.front.screen === "title" && !SF.app.loading && SF.app.world && !SF.app.translating)', 90000), await p.eval('SF.app.front.lastInput = 1e15, 1'); else await p.ready();      // (a title page that nobody touches shows a battle after a while: not here)
    await p.until('["warn.incoming","wpn.laser.1","exp.s","eng.roar","amb.earth"].every((i)=>window.SF_SFX&&SF_SFX[i])', 60000); await p.eval('(async () => { const A = SF.app; A.holdRes = true; A.audio.unlock(); const b = A.audio.bank; if (b) await Promise.all(b.ids().map((i) => b.load(i).catch(() => 0))); await FILM.ears(); return 1; })()'); await p.eval(PAGE.kit()); if (!L && !o.deaf) { const g = await page.gas(); if (g) say(g + ' bodies of gas are ready'); } say('ready');
    await p.eval('FILM.mix = ' + JSON.stringify(Object.assign({}, MIX, S.mix)) + ', SF.app.audio.setVolumes(' + JSON.stringify(Object.assign({}, VOL, S.vol)) + '), FILM.begin(), 1'); if (S.set) await p.eval('(async () => { const A = SF.app, F = FILM, K = KIT, T = A.game;\n' + S.set + '\nreturn 1; })()'); if (S.tick) await p.eval('FILM.each = (() => { const A = SF.app, F = FILM, K = KIT, V = {}; return (t) => {\n' + S.tick + '\n}; })(), 1');
    const run = async (sec, opt) => { let n = Math.round(sec * fps); while (n > 0) { const k = Math.min(n, 60); await p.eval('FILM.roll(' + k + ',' + JSON.stringify(Object.assign({ fps, sub: S.sub }, opt)) + ')'); n -= k; } };
    await run(pre, { draws: false }); await run(skip - pre, { draws: !L && !o.deaf }); if (skip) say('at ' + skip + ' s');
    if (S.at) await p.eval('(async () => { const A = SF.app, F = FILM, K = KIT;\n' + S.at + '\nreturn 1; })()');
    if (o.deaf) { await run(len, { draws: false }); } const keep = L ? { every: L.every || 15, w: L.w || 480, h: Math.round((L.w || 480) * 9 / 16), type: 'image/jpeg', q: 0.86, to: o.url, name: 'f', over: S.over, near: S.near } : { w: 1920, h: 1080, to: o.url, name: 'f', over: S.over, near: S.near };
    // the whole page with its menu is photographed from outside, one picture after the other; else the page itself hands over what it has drawn
    if (o.deaf) { /* the sound alone, made again: the flight is the same */ } else if (S.dom && !L) for (let n = 0; n < Math.round(len * fps); n++) { await p.eval('(async () => { await FILM.roll(1, ' + JSON.stringify({ fps, sub: S.sub }) + '); await new Promise((r) => FILM.real.raf(() => FILM.real.raf(r))); return 1; })()'); const r = await within(page.send('Page.captureScreenshot', { format: 'png' }), 60); fs.writeFileSync(path.join(o.dir, 'f' + String(n).padStart(4, '0') + '.png'), Buffer.from(r.data, 'base64')); }
    else await run(len, { keep, draws: L ? 'kept' : true }); const from = await p.eval('FILM.now()') - len; const got = await p.eval('FILM.wrap(' + from + ',' + tail + ',"' + o.url + '/sound.f32")'); const log = await p.eval('FILM.log'); for (const e of log) e.t = +(e.t - from).toFixed(3);
    const count = Math.floor((Math.round(len * fps) - 1) / (keep.every || 1)) + 1, info = { name, seconds: len, fps, count, from, tail, rate: 48000, sound: got, log: log.filter((e) => e.t > -0.5), errors: [...new Set(p.errors)].slice(0, 5) }; fs.writeFileSync(path.join(o.dir, 'take.json'), JSON.stringify(info)); say(count + ' pictures' + (info.errors.length ? '  ERRORS ' + info.errors.join(' | ') : '')); return info;
  } catch (e) { say('failed: ' + String(e.message).slice(0, 600) + ' ' + [...new Set(p.errors)].slice(0, 3).join(' | ')); return null; } finally { await p.close(); }
}
module.exports = { take, server, SHIP, MIX, VOL };
