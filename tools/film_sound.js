// tools/film_sound.js — the sound of the film (tools/film.js): lays the sounds of the shots on one line with short fades, brings the whole to the loudness that players on the net
// expect, keeps the peaks under a limit, and measures. Plain Node; sound is a Float32Array, left and right by turns, 48,000 times a second.
//
//   mix(seconds, clips) -> sound       clips: [{ data, at, from, len, db, in, out, rate }]    seconds: where in the film, where in the sound, how long, the fades at both ends; rate: how fast it is played
//   master(sound, { lufs, peak }) -> { sound, gain, cut }       peak: the true peak in dBTP that stays; cut: how much the limiter took at most (dB)
//   measure(sound) -> { lufs, short, momentary, tp, peak, range, levels }       ITU-R BS.1770: loudness as a whole, the loudest 3 s, the loudest 0.4 s, true peak; levels: every 0.1 s
'use strict';
const RATE = 48000, db = (v) => 20 * Math.log10(Math.max(1e-9, v)), un = (d) => Math.pow(10, d / 20);

function mix(seconds, clips) {
  const n = Math.round(seconds * RATE), o = new Float32Array(n * 2);
  for (const c of clips) {
    const r = c.rate || 1, N = c.data.length / 2, a = Math.round(c.at * RATE), s = Math.round((c.from || 0) * RATE), len = Math.min(Math.round(c.len * RATE), Math.floor((N - s) / r) - 2), g = un(c.db || 0), fi = Math.max(1, Math.round((c.in == null ? 0.004 : c.in) * RATE)), fo = Math.max(1, Math.round((c.out == null ? 0.008 : c.out) * RATE)), d = c.data;
    for (let i = Math.max(0, -a); i < len && a + i < n; i++) {
      const k = g * Math.sin(Math.min(1, i / fi) * Math.PI / 2) * Math.sin(Math.min(1, (len - 1 - i) / fo) * Math.PI / 2), p = (a + i) * 2; if (r === 1) { const q = (s + i) * 2; if (q < 0) continue; o[p] += d[q] * k; o[p + 1] += d[q + 1] * k; continue; }
      const x = s + i * r, j = Math.floor(x), f = x - j; if (j < 1 || j > N - 3) continue; for (let e = 0; e < 2; e++) { const y0 = d[(j - 1) * 2 + e], y1 = d[j * 2 + e], y2 = d[(j + 1) * 2 + e], y3 = d[(j + 2) * 2 + e]; o[p + e] += k * (y1 + 0.5 * f * (y2 - y0 + f * (2 * y0 - 5 * y1 + 4 * y2 - y3 + f * (3 * (y1 - y2) + y3 - y0)))); }      // (between the samples: a curve through four of them)
    }
  } return o;
}

// four times as many points: what a converter makes of the sound between two samples (a windowed sinc, 12 points on each side)
const TAPS = (() => { const T = []; for (let k = 1; k < 4; k++) { const f = k / 4, r = []; let sum = 0; for (let i = -11; i <= 12; i++) { const x = i - f, w = 0.5 + 0.5 * Math.cos(Math.PI * x / 12.5), v = (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w; r.push(v); sum += v; } T.push(r.map((v) => v / sum)); } return T; })();
// the largest value near every sample, both sides together
function peaks(s) { const n = s.length / 2, o = new Float32Array(n); for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) { let m = Math.abs(s[i * 2 + c]); if (m > 0.05) for (const t of TAPS) { let v = 0; for (let k = 0; k < 24; k++) { const j = i + k - 11; if (j >= 0 && j < n) v += s[j * 2 + c] * t[k]; } v = Math.abs(v); if (v > m) m = v; } if (m > o[i]) o[i] = m; } return o; }

// it looks 6 ms ahead: the gain is down before the peak comes and goes back slowly, so nothing is cut and nothing crackles
function limit(s, top) {
  const n = s.length / 2, P = peaks(s), L = 288, need = new Float32Array(n), low = new Float32Array(n), Q = []; let least = 1; for (let i = 0; i < n; i++) need[i] = P[i] > top ? top / P[i] : 1;
  for (let i = 0, h = 0, j = 0; i < n; i++) { while (j < n && j <= i + L) { while (Q.length > h && need[Q[Q.length - 1]] >= need[j]) Q.pop(); Q.push(j++); } while (Q[h] < i - 24) h++; low[i] = need[Q[h]]; if (h > 4096) { Q.splice(0, h); h = 0; } }
  const slow = 1 - Math.exp(-1 / (0.16 * RATE)); let g = 1; for (let i = 0; i < n; i++) { g = Math.min(low[i], g + (1 - g) * slow); low[i] = g; } let sum = 0; const o = new Float32Array(s.length); for (let i = 0; i < L; i++) sum += low[0];
  const win = new Float32Array(L).fill(low[0]); for (let i = 0; i < n; i++) { const k = i % L; sum += low[i] - win[k]; win[k] = low[i]; const m = Math.min(sum / L, need[i] < 1 ? need[i] : 1); if (m < least) least = m; o[i * 2] = s[i * 2] * m; o[i * 2 + 1] = s[i * 2 + 1] * m; } return { sound: o, cut: -db(least) };
}

function measure(s) {
  const n = s.length / 2, E = new Float64Array(n + 1), P = peaks(s); let peak = 0, tp = 0; for (let i = 0; i < n; i++) if (P[i] > tp) tp = P[i]; for (const v of s) if (Math.abs(v) > peak) peak = Math.abs(v);
  const sq = new Float64Array(n); for (let c = 0; c < 2; c++) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0, u1 = 0, u2 = 0, v1 = 0, v2 = 0; for (let i = 0; i < n; i++) { const x = s[i * 2 + c], y = 1.53512485958697 * x - 2.69169618940638 * x1 + 1.19839281085285 * x2 + 1.69065929318241 * y1 - 0.73248077421585 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; const v = y - 2 * u1 + u2 + 1.99004745483398 * v1 - 0.99007225036621 * v2; u2 = u1; u1 = y; v2 = v1; v1 = v; sq[i] += v * v; } }
  for (let i = 0; i < n; i++) E[i + 1] = E[i] + sq[i]; const part = (a, len) => (E[Math.min(n, a + len)] - E[a]) / len, lu = (e) => (e > 0 ? -0.691 + 10 * Math.log10(e) : -120), over = (list, gate) => list.filter((e) => lu(e) > gate), mean = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
  const B = []; for (let a = 0; a + 19200 <= n; a += 4800) B.push(part(a, 19200)); const first = over(B, -70), I = lu(mean(over(first, lu(mean(first)) - 10))), S = []; for (let a = 0; a + 144000 <= n; a += 4800) S.push(part(a, 144000)); const sorted = over(over(S, -70), lu(mean(over(S, -70))) - 20).map(lu).sort((a, b) => a - b);
  const levels = []; for (let a = 0; a < n; a += 4800) { let q = 0; for (let i = a; i < Math.min(n, a + 4800); i++) q = Math.max(q, Math.abs(s[i * 2]), Math.abs(s[i * 2 + 1])); levels.push([+(a / RATE).toFixed(1), +lu(part(a, Math.min(4800, n - a))).toFixed(1), +db(q).toFixed(1)]); }
  return { lufs: +I.toFixed(2), short: S.length ? +lu(Math.max(...S)).toFixed(1) : null, momentary: B.length ? +lu(Math.max(...B)).toFixed(1) : null, tp: +db(tp).toFixed(2), peak: +db(peak).toFixed(2), range: sorted.length ? +(sorted[Math.floor(sorted.length * 0.95)] - sorted[Math.floor(sorted.length * 0.10)]).toFixed(1) : null, levels };
}

function master(s, o) {
  let g = 0, r = null, m = null; const x = new Float32Array(s.length); for (let k = 0; k < 5; k++) { if (m == null) m = measure(s).lufs; g += o.lufs - m; for (let i = 0; i < s.length; i++) x[i] = s[i] * un(g); r = limit(x, un(o.peak)); m = measure(r.sound).lufs; if (Math.abs(m - o.lufs) < 0.05) break; } return { sound: r.sound, gain: +g.toFixed(2), cut: +r.cut.toFixed(2) };
}
module.exports = { mix, master, measure, limit, RATE, db, un };
