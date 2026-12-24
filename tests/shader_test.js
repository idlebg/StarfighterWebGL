// node tests/shader_test.js — what a card finds out only when it draws: every value a fragment shader takes over from its vertex shader (varying) has to be given there. A pair that
// does not agree is refused by the card in the middle of a flight, and the game goes one quality lower (sf_guard.js). So it happened to the lightning of every storm until 1.0.0-rc.1.
// Only pairs that stand in one file as two named texts are looked at; the page itself is tried with node tools/quality_try.js.
'use strict';
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '../demo/js'); let passes = 0, fails = 0, looked = 0; const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL ' + msg); } };
const varyings = (glsl) => new Map([...glsl.replace(/\/\/[^\n]*/g, '').matchAll(/\bvarying\s+(?:(?:flat|highp|mediump|lowp)\s+)*(\w+)\s+([^;]+);/g)].flatMap((m) => m[2].split(',').map((n) => [n.trim().replace(/\[.*$/, ''), m[1]])));
for (const f of fs.readdirSync(DIR).filter((n) => /\.js$/.test(n))) {
  const s = fs.readFileSync(path.join(DIR, f), 'utf8'), T = {};
  // the texts of this file by name, with the texts they are made of (${NAME}) put in
  for (const m of s.matchAll(/(?:const|let|,)\s*(\w+)\s*=\s*(?:\/\*\s*glsl\s*\*\/\s*)?`([^`]*)`/g)) T[m[1]] = m[2];
  const whole = (n, d) => (T[n] || '').replace(/\$\{(\w+)\}/g, (m, k) => (d < 6 && T[k] ? whole(k, d + 1) : ''));
  for (const m of s.matchAll(/vertexShader:\s*(\w+),\s*fragmentShader:\s*(\w+)\s*[,}]/g)) {
    if (!T[m[1]] || !T[m[2]]) continue; looked++; const given = varyings(whole(m[1], 0));
    for (const [n, type] of varyings(whole(m[2], 0))) ok(given.get(n) === type, f + ': ' + m[2] + ' takes over ' + type + ' ' + n + ', ' + m[1] + (given.has(n) ? ' gives it as ' + given.get(n) : ' does not give it'));
  }
}
ok(looked > 7, 'enough pairs were found: ' + looked);
console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
