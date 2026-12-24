// node tests/letters_test.js — the letters of our own (demo/js/sf_letters.js): every sign the display can show has strokes, the figures are
// equally wide, what is measured is what is drawn, and the font built from the strokes is a font a browser accepts.
'use strict';
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..');
let passes = 0, fails = 0; const ok = (c, m) => { if (c) passes++; else { fails++; console.log('FAIL ' + m); } };
require('../demo/js/sf_letters.js'); const T = globalThis.SF.letters, near = (a, b, e) => Math.abs(a - b) <= (e || 1e-3);

// ---- the signs
const ASCII = []; for (let i = 33; i < 127; i++) ASCII.push(String.fromCharCode(i));
const none = ASCII.filter((c) => !T.glyphs[c] && !T.glyphs[c.toUpperCase()] && !T.alias[c] && c !== '`' && c !== '^' && c !== '~' && c !== '{' && c !== '}' && c !== '@' && c !== '$'); ok(!none.length, 'every sign of the keyboard is there: ' + none.join(' '));
for (const c of '\u00b0\u00b7\u00d7\u221e\u2026\u2190\u2192\u2191\u2193\u2014') ok(T.glyphs[c], 'has the sign ' + c.codePointAt(0).toString(16));
// what the game itself writes on the screen (texts of the HUD, the menu's names) uses nothing the letters do not have
const used = new Set(); for (const f of ['sf_ui.js', 'sf_visor.js', 'sf_main.js', 'sf_battle.js', 'sf_battle_view.js', 'sf_hangar.js']) for (const m of fs.readFileSync(path.join(ROOT, 'demo/js/' + f), 'utf8').replace(/\/\/[^\n]*/g, '').matchAll(/'([A-Z][A-Z0-9 .,:!?%+\-\/()\u00a0-\uffff]{3,})'/g)) for (const c of m[1]) used.add(c);
const miss = [...used].filter((c) => !T.glyphs[c] && !T.alias[c]); ok(used.size > 30 && !miss.length, 'nothing on the screen without a letter: ' + miss.map((c) => c + ' ' + c.codePointAt(0).toString(16)));

// ---- the figures do not jump
for (const s of [10, 11, 13, 20, 34, 60]) { const w = '0123456789'.split('').map((c) => T.width(c, s)); ok(w.every((v) => near(v, w[0])), 'figures equally wide at ' + s + ': ' + w.map((v) => v.toFixed(2)).join(' ')); ok(near(T.width('111', s), T.width('888', s)) && near(T.width('10:41', s), T.width('88:88', s)), 'numbers keep their width at ' + s); }

// ---- what is measured is what is drawn
for (const [t, s, o] of [['DESTROY THE TARGETS', 14, {}], ['SPEED 10.3', 11, { weight: 600 }], ['Altitude jpq 5', 40, { weight: 400, track: 2 }], ['MOTHERSHIP 24', 12, {}], ['\u221e \u00b0', 30, {}]]) {
  const r = T.run(t, s, o), S = r.s; ok(S.length && S.length % 5 === 0 && near(r.w, T.width(t, s, o.track, o.weight), 0.6), t + ': measured ' + T.width(t, s, o.track, o.weight).toFixed(2) + ', drawn ' + r.w.toFixed(2)); let lo = 1e9, hi = -1e9, bad = 0; for (let i = 0; i < S.length; i += 5) { for (const k of [0, 2]) { lo = Math.min(lo, S[i + k]); hi = Math.max(hi, S[i + k]); } if (![0, 1, 2, 3].includes(S[i + 4])) bad++; for (let k = 0; k < 4; k++) if (!isFinite(S[i + k])) bad++; }
  ok(lo > -s * 0.12 && hi < r.w + s * 0.12 && !bad, t + ': the strokes stay inside their width (' + lo.toFixed(1) + ' .. ' + hi.toFixed(1) + ' of ' + r.w.toFixed(1) + ')'); ok(r.t > 0.7 && r.t < s * 0.2 + 1, t + ': a line as thick as a line, ' + r.t.toFixed(2));
}
ok(T.run('TARGET 24', 13).s === T.run('TARGET 24', 13).s, 'the same text at the same size is made once'); ok(T.strokeOf(12, 700) > T.strokeOf(12, 400) && T.strokeOf(60, 500) > T.strokeOf(12, 500), 'bolder and larger is thicker');
{ const t = T.cut('A VERY LONG NAME OF A MISSION', 12, 90); ok(T.width(t, 12) <= 90 && t.length > 4 && /\u2026$/.test(t) && T.cut('SHORT', 12, 90) === 'SHORT', 'a long text is cut to its room: ' + t); }
// small letters stand on whole pixels, so they are sharp
{ const S = T.run('HEIL', 12, {}).s; let off = 0; for (let i = 0; i < S.length; i += 5) if (Math.abs(S[i + 1] - S[i + 3]) < 0.01) { const f = S[i + 1] * 2; if (Math.abs(f - Math.round(f)) > 0.02) off++; } ok(!off, 'level strokes of small letters lie on the pixels'); }

// ---- the font: the tables a browser asks for, right checksums, every sign of the keyboard in the map
for (const [t, w] of [[1.25, 400], [1.85, 700]]) {
  const b = T.ttf(t, T.NAME, w), D = new DataView(b), n = D.getUint16(4), tab = {}; ok(D.getUint32(0) === 0x10000 && n >= 10, 'a TrueType file of ' + b.byteLength + ' bytes');
  for (let i = 0; i < n; i++) { const p = 12 + i * 16, tag = String.fromCharCode(D.getUint8(p), D.getUint8(p + 1), D.getUint8(p + 2), D.getUint8(p + 3)); tab[tag] = { sum: D.getUint32(p + 4), at: D.getUint32(p + 8), len: D.getUint32(p + 12) }; }
  ok(['cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name', 'post', 'OS/2'].every((k) => tab[k]), 'has the ten tables: ' + Object.keys(tab)); let bad = 0; for (const k in tab) { const q = tab[k]; if (q.at % 4 || q.at + q.len > b.byteLength) bad++; if (k === 'head') continue; let s = 0; for (let i = 0; i < q.len; i += 4) { let v = 0; for (let j = 0; j < 4; j++) v = v * 256 + (i + j < q.len ? D.getUint8(q.at + i + j) : 0); s = (s + v) >>> 0; } if (s !== q.sum) bad++; } ok(!bad, 'tables in their place, sums right');
  const G = D.getUint16(tab.maxp.at + 4), loc = (i) => D.getUint32(tab.loca.at + i * 4); let up = true; for (let i = 0; i < G; i++) if (loc(i + 1) < loc(i)) up = false; ok(up && loc(G) === tab.glyf.len && G > 90, G + ' glyphs in order'); ok(D.getUint16(tab['OS/2'].at + 4) === w && b.byteLength < 90000, 'weight ' + w + ', small enough to build at every start');
}
const src = fs.readFileSync(path.join(ROOT, 'demo/js/sf_letters.js'), 'utf8'); ok(!/https?:|fetch\(|SF\.rng/.test(src), 'nothing from outside');
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
