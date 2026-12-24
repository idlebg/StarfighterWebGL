// tools/film_mp4.js — a small MP4 writer and reader for tools/film.js, plain Node: one track of H.264, one of AAC, the index in front of the pictures, so that a
// player starts at once and a web page can jump. Nothing else goes into the file: no name of a program, no date, no path.
//
//   write({ video: { w, h, fps, avcC, samples: [{ data, key }] }, audio: { rate, channels, asc, samples: [data], skip, heard }, title }) -> Buffer
//       avcC, asc: what the encoder said about itself (WebCodecs, decoderConfig.description). skip: how many samples at the beginning are only the encoder's run-up,
//       heard: how many are to be heard after them (an edit list says so to the player)
//   read(buffer) -> { seconds, tracks: [{ kind, codec, w, h, samples, seconds, bits (a second), keys, sizes, first, colour }], boxes }      what is in such a file
//   sps(bytes) -> { profile, level, w, h, colour, reorder }, tag(avcC) -> avcC      what an encoder says about its pictures; the same with the colours of HD video named (BT.709)
'use strict';
const u8 = (...a) => Buffer.from(a), u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; }, u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; }, str = (s) => Buffer.from(s, 'latin1');
const box = (type, ...a) => { const d = Buffer.concat(a.flat()); return Buffer.concat([u32(d.length + 8), str(type), d]); }, full = (type, v, flags, ...a) => box(type, u32((v << 24) | flags), ...a);
const MATRIX = Buffer.concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));

function write(o) {
  const V = o.video, A = o.audio, VT = 15360, step = VT / V.fps, MT = 1000, vLen = V.samples.length * step, aLen = A ? A.heard : 0, len = Math.round(Math.max(vLen / VT, A ? aLen / A.rate : 0) * MT);
  // the pieces lie in turns, half a second each: a player that reads from the net has both at hand
  const chunks = [], vPer = Math.round(V.fps / 2), aPer = A ? Math.max(1, Math.round(A.rate / 2 / 1024)) : 0; for (let v = 0, a = 0; v < V.samples.length || (A && a < A.samples.length);) {
    if (v < V.samples.length) { chunks.push({ t: 0, list: V.samples.slice(v, v + vPer).map((s) => s.data) }); v += vPer; } if (A && a < A.samples.length) { chunks.push({ t: 1, list: A.samples.slice(a, a + aPer) }); a += aPer; }
  }
  const tables = (t, sizes) => {                        // which sample lies in which piece, how large each is, where the pieces begin (filled in below)
    const c = chunks.filter((q) => q.t === t), runs = []; c.forEach((q, i) => { if (!runs.length || runs[runs.length - 1][1] !== q.list.length) runs.push([i + 1, q.list.length]); });
    return { stsc: full('stsc', 0, 0, u32(runs.length), ...runs.map((r) => Buffer.concat([u32(r[0]), u32(r[1]), u32(1)]))), stsz: full('stsz', 0, 0, u32(0), u32(sizes.length), ...sizes.map(u32)), stco: (off) => full('stco', 0, 0, u32(c.length), ...c.map((q) => u32(q.at + off))) };
  };
  let at = 0; for (const c of chunks) { c.at = at; for (const d of c.list) at += d.length; }
  const dinf = box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), hdlr = (kind, name) => full('hdlr', 0, 0, u32(0), str(kind), u32(0), u32(0), u32(0), str(name + '\0')), bits = (list, sec) => Math.round(list.reduce((n, d) => n + d.length, 0) * 8 / sec);
  const vt = tables(0, V.samples.map((s) => s.data.length)), vData = V.samples.map((s) => s.data), vRate = bits(vData, vLen / VT), keys = V.samples.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean);
  const avc1 = box('avc1', Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(V.w), u16(V.h), u32(0x480000), u32(0x480000), u32(0), u16(1), Buffer.alloc(32), u16(24), u16(0xffff), box('avcC', V.avcC), box('colr', str('nclx'), u16(1), u16(1), u16(1), u8(0)), box('pasp', u32(1), u32(1)), box('btrt', u32(0), u32(vRate), u32(vRate)));
  const video = (off) => box('trak', full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(len), Buffer.alloc(8), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(V.w << 16), u32(V.h << 16)),
    box('mdia', full('mdhd', 0, 0, u32(0), u32(0), u32(VT), u32(vLen), u16(0x55c4), u16(0)), hdlr('vide', 'Video'), box('minf', full('vmhd', 0, 1, Buffer.alloc(8)), dinf, box('stbl', full('stsd', 0, 0, u32(1), avc1), full('stts', 0, 0, u32(1), u32(V.samples.length), u32(step)), full('stss', 0, 0, u32(keys.length), ...keys.map(u32)), vt.stsc, vt.stsz, vt.stco(off)))));
  let audio = () => []; if (A) {
    const at_ = tables(1, A.samples.map((d) => d.length)), rate = bits(A.samples, A.samples.length * 1024 / A.rate), tag = (id, ...d) => { const b = Buffer.concat(d.flat()); return Buffer.concat([u8(id, 0x80, 0x80, 0x80, b.length), b]); };
    const esds = full('esds', 0, 0, tag(3, u16(2), u8(0), tag(4, u8(0x40, 0x15, 0, 0, 0), u32(rate), u32(rate), tag(5, A.asc)), tag(6, u8(2)))), mp4a = box('mp4a', Buffer.alloc(6), u16(1), Buffer.alloc(8), u16(A.channels), u16(16), u32(0), u32(A.rate << 16), esds);
    const roll = [full('sgpd', 1, 0, str('roll'), u32(2), u32(1), u16(0xffff)), full('sbgp', 0, 0, str('roll'), u32(1), u32(A.samples.length), u32(1))];      // (a jump into the sound: one packet earlier, then it is right)
    audio = (off) => box('trak', full('tkhd', 0, 3, u32(0), u32(0), u32(2), u32(0), u32(Math.round(aLen / A.rate * MT)), Buffer.alloc(8), u16(0), u16(1), u16(0x0100), u16(0), MATRIX, u32(0), u32(0)), box('edts', full('elst', 0, 0, u32(1), u32(Math.round(aLen / A.rate * MT)), u32(A.skip), u16(1), u16(0))),
      box('mdia', full('mdhd', 0, 0, u32(0), u32(0), u32(A.rate), u32(A.samples.length * 1024), u16(0x55c4), u16(0)), hdlr('soun', 'Sound'), box('minf', full('smhd', 0, 0, u32(0)), dinf, box('stbl', full('stsd', 0, 0, u32(1), mp4a), full('stts', 0, 0, u32(1), u32(A.samples.length), u32(1024)), at_.stsc, at_.stsz, at_.stco(off), ...roll))));
  }
  const name = (id, t) => box(id, box('data', u32(1), u32(0), Buffer.from(t, 'utf8'))), meta = o.title ? box('udta', full('meta', 0, 0, full('hdlr', 0, 0, u32(0), str('mdir'), str('appl'), u32(0), u32(0), u8(0)), box('ilst', name('\xa9nam', o.title), ...(o.comment ? [name('\xa9cmt', o.comment)] : [])))) : Buffer.alloc(0);
  const ftyp = box('ftyp', str('isom'), u32(0x200), str('isomiso2avc1mp41')), moov = (off) => box('moov', full('mvhd', 0, 0, u32(0), u32(0), u32(MT), u32(len), u32(0x10000), u16(0x0100), Buffer.alloc(10), MATRIX, Buffer.alloc(24), u32(A ? 3 : 2)), video(off), audio(off), meta);
  const head = ftyp.length + moov(0).length + 8, body = Buffer.concat(chunks.flatMap((c) => c.list)); return Buffer.concat([ftyp, moov(head), u32(body.length + 8), str('mdat'), body]);
}

// ---- reading: enough to check a file of one's own or of a recorder
function read(b) {
  const out = { tracks: [], boxes: [] }, INSIDE = { moov: 1, trak: 1, mdia: 1, minf: 1, stbl: 1, edts: 1, udta: 1 }; let T = null;
  const walk = (a, z, path) => {
    for (let p = a; p + 8 <= z;) {
      let n = b.readUInt32BE(p); const t = b.toString('latin1', p + 4, p + 8), d = p + 8 + (n === 1 ? 8 : 0); if (n === 1) n = Number(b.readBigUInt64BE(p + 8)); if (n < 8) break; out.boxes.push(path + t); const v = b[d];
      if (t === 'trak') { T = { kind: '', codec: '', samples: 0, sizes: [], keys: 0 }; out.tracks.push(T); } if (t === 'mvhd') out.seconds = v ? Number(b.readBigUInt64BE(d + 24)) / b.readUInt32BE(d + 20) : b.readUInt32BE(d + 16) / b.readUInt32BE(d + 12);
      if (t === 'mdhd') { T.rate = b.readUInt32BE(d + (v ? 20 : 12)); T.seconds = (v ? Number(b.readBigUInt64BE(d + 24)) : b.readUInt32BE(d + 16)) / T.rate; } if (t === 'hdlr' && T && !T.kind) T.kind = b.toString('latin1', d + 8, d + 12);
      if (t === 'elst') T.skip = b.readInt32BE(d + 12); if (t === 'stss') T.keys = b.readUInt32BE(d + 4); if (t === 'stsz') { T.samples = b.readUInt32BE(d + 8); for (let i = 0; i < T.samples; i++) T.sizes.push(b.readUInt32BE(d + 12 + i * 4)); } if (t === 'stts') T.steps = b.readUInt32BE(d + 4);
      if (t === 'stsd') { const e = d + 8; T.codec = b.toString('latin1', e + 4, e + 8); if (T.kind === 'vide') { T.w = b.readUInt16BE(e + 32); T.h = b.readUInt16BE(e + 34); const s = b.subarray(e, e + b.readUInt32BE(e)), i = s.indexOf('avcC'), c = s.indexOf('nclx'); if (i > 0) { T.avcC = Buffer.from(s.subarray(i + 4, i - 4 + s.readUInt32BE(i - 4))); T.sps = spsOf(T.avcC); } if (c > 0) T.colour = [s.readUInt16BE(c + 4), s.readUInt16BE(c + 6), s.readUInt16BE(c + 8), s[c + 10] >> 7]; } else T.channels = b.readUInt16BE(e + 24); }
      if (INSIDE[t]) walk(d, p + n, path + t + '/'); p += n;
    }
  }; walk(0, b.length, ''); for (const t of out.tracks) t.bits = Math.round(t.sizes.reduce((a, c) => a + c, 0) * 8 / t.seconds); return out;
}

// ---- the sequence parameters of H.264: read bit by bit, and written again with the colours named
const bare = (d) => { const o = []; for (let i = 0; i < d.length; i++) { if (i > 1 && d[i] === 3 && !d[i - 1] && !d[i - 2]) continue; o.push(d[i]); } return Buffer.from(o); }, dressed = (d) => { const o = []; let z = 0; for (const v of d) { if (z >= 2 && v <= 3) { o.push(3); z = 0; } o.push(v); z = v ? 0 : z + 1; } return Buffer.from(o); };
function bitsOf(d) { let p = 0; const r = { get at() { return p; }, u(n) { let v = 0; for (let i = 0; i < n; i++, p++) v = v * 2 + ((d[p >> 3] >> (7 - (p & 7))) & 1); return v; }, ue() { let z = 0; while (!r.u(1) && z < 32) z++; return z ? 2 ** z - 1 + r.u(z) : 0; }, se() { const v = r.ue(); return v & 1 ? (v + 1) / 2 : -v / 2; } }; return r; }
function sps(raw) {
  const d = bare(raw), r = bitsOf(d), o = {}; r.u(8); o.profile = r.u(8); o.flags = r.u(8); o.level = r.u(8); r.ue(); let chroma = 1;
  if ([100, 110, 122, 244, 44, 83, 86, 118, 128].includes(o.profile)) { chroma = r.ue(); if (chroma === 3) r.u(1); r.ue(); r.ue(); r.u(1); if (r.u(1)) for (let i = 0; i < (chroma !== 3 ? 8 : 12); i++) if (r.u(1)) { let last = 8, next = 8; for (let j = 0; j < (i < 6 ? 16 : 64); j++) { if (next) next = (last + r.se() + 256) % 256; last = next || last; } } }
  r.ue(); const poc = r.ue(); if (poc === 0) r.ue(); else if (poc === 1) { r.u(1); r.se(); r.se(); const n = r.ue(); for (let i = 0; i < n; i++) r.se(); } o.refs = r.ue(); r.u(1); const w = r.ue() + 1, h = r.ue() + 1, frame = r.u(1); if (!frame) r.u(1); r.u(1); let c = [0, 0, 0, 0]; if (r.u(1)) c = [r.ue(), r.ue(), r.ue(), r.ue()];
  o.w = w * 16 - (c[0] + c[1]) * 2; o.h = h * 16 * (2 - frame) - (c[2] + c[3]) * 2 * (2 - frame); o.vuiAt = r.at; o.vui = r.u(1); if (o.vui) { if (r.u(1)) { if (r.u(8) === 255) r.u(32); } if (r.u(1)) r.u(1); if (r.u(1)) { o.format = r.u(3); o.range = r.u(1); if (r.u(1)) o.colour = [r.u(8), r.u(8), r.u(8)]; } } return o;
}
const spsOf = (avcC) => sps(avcC.subarray(8, 8 + avcC.readUInt16BE(6)));
// the same description with "this is BT.709" in it. An encoder that already wrote something there is left alone
function tag(avcC) {
  const n = avcC.readUInt16BE(6), S = avcC.subarray(8, 8 + n), o = sps(S); if (o.vui) return avcC; const d = bare(S), r = bitsOf(d), b = []; for (let i = 0; i < o.vuiAt; i++) b.push(r.u(1)); const u = (v, k) => { for (let i = k - 1; i >= 0; i--) b.push((v >> i) & 1); }, ue = (v) => { const k = 31 - Math.clz32(v + 1); u(0, k); u(v + 1, k + 1); };
  u(1, 1); u(0, 2); u(1, 1); u(5, 3); u(0, 1); u(1, 1); u(1, 8); u(1, 8); u(1, 8); u(0, 5); u(1, 1); u(1, 1); ue(0); ue(0); ue(10); ue(10); ue(0); ue(Math.max(1, o.refs)); u(1, 1); while (b.length & 7) b.push(0);      // (the colours; then: no picture comes out of its order, so a player need not wait)
  const t = dressed(Buffer.from(Array.from({ length: b.length / 8 }, (_, i) => b.slice(i * 8, i * 8 + 8).reduce((q, v) => q * 2 + v, 0)))); return Buffer.concat([avcC.subarray(0, 6), u16(t.length), t, avcC.subarray(8 + n)]);
}
// where every picture of a track lies in the file: [[place, size, 1 for a whole picture], ...]
function places(b, T) {
  const at = {}, INSIDE = { moov: 1, trak: 1, mdia: 1, minf: 1, stbl: 1 }; let kind = ''; const walk = (a, z) => { for (let p = a; p + 8 <= z;) { let n = b.readUInt32BE(p); const t = b.toString('latin1', p + 4, p + 8); if (n === 1) n = Number(b.readBigUInt64BE(p + 8)); if (n < 8) break; if (t === 'trak') kind = ''; if (t === 'hdlr' && !kind) kind = b.toString('latin1', p + 16, p + 20); if (kind === T.kind) at[t] = p + 8; if (INSIDE[t]) walk(p + 8, p + n); p += n; } }; walk(0, b.length);
  const n = b.readUInt32BE(at.stco + 4), off = Array.from({ length: n }, (_, i) => b.readUInt32BE(at.stco + 8 + i * 4)), r = b.readUInt32BE(at.stsc + 4), runs = Array.from({ length: r }, (_, i) => [b.readUInt32BE(at.stsc + 8 + i * 12), b.readUInt32BE(at.stsc + 12 + i * 12)]), keys = new Set(at.stss ? Array.from({ length: b.readUInt32BE(at.stss + 4) }, (_, i) => b.readUInt32BE(at.stss + 8 + i * 4) - 1) : []), out = []; let k = 0;
  off.forEach((o, c) => { let per = 1; for (const q of runs) if (c + 1 >= q[0]) per = q[1]; for (let i = 0; i < per && k < T.samples; i++, k++) { out.push([o, T.sizes[k], keys.size === 0 || keys.has(k) ? 1 : 0]); o += T.sizes[k]; } }); return out;
}
module.exports = { write, read, places, sps, tag };
