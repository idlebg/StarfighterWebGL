// tools/film_cut.js — puts the pictures of the shots together, writes the titles over them and makes the film's file (tools/film.js calls it). The work is done
// in an empty page of Chrome, which has the encoders (H.264 and AAC); the file itself is written by tools/film_mp4.js. No other program is needed.
//
//   make({ url, dir, frames, sound, rate, out, bits, title })     frames: one list of things to draw for every picture of the film, from tools/film.js:
//       { img: 'dig/f0012.png', a: 0..1, z: 1 } a picture of a shot, how much of it, how large     { white: 0..1 }  { black: 0..1 }     { shade: [x, y, w, h, k] } darker behind letters
//       { title: { a, b, at }, in: 0..1, out: 0..1 }     two lines as the logo of the menu has them     { logo: {...}, in, out }   { end: {...}, in }     the name of the game; the last picture
//   stills(url, dir, frames, list, to, size)      single pictures as PNG, before anything is encoded      sounds(url, dir, root, ids)      sounds of the game's own set, for the cuts
'use strict';
const fs = require('fs'), path = require('path'), { open } = require('./page_driver.js'), MP4 = require('./film_mp4.js');

const PAGE = function () {
  const W = 1920, H = 1080, C = window.CUT = { cache: new Map(), fps: 30 }, cv = new OffscreenCanvas(W, H), x = cv.getContext('2d', { alpha: false, willReadFrequently: true }), FONT = "'Bahnschrift', 'Segoe UI', 'DIN Alternate', 'Trebuchet MS', sans-serif"; C.cv = cv;
  const load = async (name) => { if (!C.cache.has(name)) { C.cache.set(name, fetch('/' + name).then((r) => { if (!r.ok) throw new Error('no picture ' + name); return r.blob(); }).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none' }))); if (C.cache.size > 90) { const k = C.cache.keys().next().value, p = C.cache.get(k); C.cache.delete(k); p.then((b) => b.close()).catch(() => {}); } } return C.cache.get(name); }; C.load = load;
  const ease = (k) => 1 - Math.pow(1 - Math.max(0, Math.min(1, k)), 3), clamp = (v) => Math.max(0, Math.min(1, v));

  // letters as the menu has them (demo/css/sf_menu.css, .sf-logo): light ones, and bold ones from white to blue with a glow. s: the height of the font, sp: space between letters in parts of it
  function word(t, X, Y, s, weight, sp, align) { x.font = weight + ' ' + s + 'px ' + FONT; x.letterSpacing = (sp * s).toFixed(2) + 'px'; x.textBaseline = 'alphabetic'; const w = x.measureText(t).width - sp * s; x.textAlign = 'left'; return { w, X: align === 'c' ? X - w / 2 : X, Y, t, s }; }
  function light(q, k, color, glow) { x.save(); x.globalAlpha *= k; x.shadowColor = 'rgba(0,0,0,0.75)'; x.shadowBlur = q.s * 0.10; x.shadowOffsetY = q.s * 0.02; x.fillStyle = color || '#dff4ff'; x.fillText(q.t, q.X, q.Y); if (glow) { x.shadowColor = 'rgba(90,200,255,0.55)'; x.shadowBlur = q.s * 0.38; x.shadowOffsetY = 0; x.fillText(q.t, q.X, q.Y); } x.restore(); }
  function bold(q, k) { x.save(); x.globalAlpha *= k; const g = x.createLinearGradient(0, q.Y - q.s * 0.78, 0, q.Y + q.s * 0.06); g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#9be6ff'); g.addColorStop(1, '#45b6f0'); x.fillStyle = g; x.shadowColor = 'rgba(0,0,0,0.7)'; x.shadowBlur = q.s * 0.10; x.fillText(q.t, q.X, q.Y); x.shadowColor = 'rgba(80,190,255,0.6)'; x.shadowBlur = q.s * 0.30; x.fillText(q.t, q.X, q.Y); x.restore(); }
  const line = (X, Y, w, h, k) => { x.save(); x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = 8; x.fillStyle = '#ff8a3c'; x.fillRect(X, Y, w * k, h); x.restore(); };

  // two lines and the orange stroke. at: 'tl', 'bl' (left, inside the middle 80 %), 'tc', 'bc' (in the middle)
  function title(T, i, o) {
    const s = T.s || 104, c = T.at[1] === 'c', X = c ? W / 2 : 200, Y = T.at[0] === 't' ? (T.y || 128) + s * 0.76 : (T.y || 900) - s * 1.06, e = ease(i * 1.25), f = ease(i * 1.25 - 0.18), k = 1 - clamp(o), dx = (1 - e) * -34, dx2 = (1 - f) * -34; x.save(); x.globalAlpha = k;
    const a = word(T.a, X, Y, s, 300, 0.10, c ? 'c' : 'l'); if (!T.one) { a.X += c ? 0 : dx; light(a, clamp(i * 2.4), null, true); } const b = word(T.b, X, T.one ? Y : Y + s * 1.02, s, 700, 0.07, c ? 'c' : 'l'); b.X += c ? 0 : dx2; bold(b, clamp(i * 2.4 - 0.35)); const w = Math.max(T.one ? 0 : a.w, b.w), lw = Math.min(w, T.line || w); line(c ? W / 2 - lw / 2 * ease(i) : X, (T.one ? Y : Y + s * 1.02) + s * 0.30, lw, 5, c ? ease(i) : ease(i * 1.1 - 0.1)); x.restore();
  }
  // the name, as on the title page
  function logo(T, i, o) {
    const s = T.s || 168, k = 1 - clamp(o), c = T.at === 'c', X = c ? W / 2 : 200, Y = T.y || 420; x.save(); x.globalAlpha = k; const e = ease(i * 1.1), a = word('STAR', X, Y, s, 300, 0.16 + 0.10 * (1 - e), c ? 'c' : 'l'); light(a, clamp(i * 2), null, true); const b = word('FIGHTER', X, Y + s * 0.98, s, 700, 0.085 + 0.05 * (1 - e), c ? 'c' : 'l'); bold(b, clamp(i * 2 - 0.25));
    const lw = b.w * 1.0; line(c ? W / 2 - lw / 2 * ease(i * 1.1 - 0.2) : X, Y + s * 1.32, lw, 6, c ? ease(i * 1.1 - 0.2) : ease(i * 1.1 - 0.2)); if (T.sub) { const q = word(T.sub, X, Y + s * 1.32 + 62, T.subs || 36, 400, 0.13, c ? 'c' : 'l'); light(q, clamp(i * 2 - 0.9), 'rgb(255,220,180)'); } x.restore();
  }
  // the last picture: the name, what it is, where it is, and that it is a fan's work
  function end(T, i) {
    const k = clamp(i * 3), Y = 292, U = Y + 418; x.save(); const a = word('STARFIGHTER', W / 2, Y, 132, 700, 0.085, 'c'), w = word('WEBGL', W / 2, Y, 132, 300, 0.12, 'c'), gap = 52, all = a.w + gap + w.w; word('STARFIGHTER', 0, 0, 132, 700, 0.085); a.X = W / 2 - all / 2; bold(a, k); word('WEBGL', 0, 0, 132, 300, 0.12); w.X = a.X + a.w + gap; light(w, k, null, true);
    line(W / 2 - all / 2 * ease(i * 1.6 - 0.1), Y + 52, all, 6, ease(i * 1.6 - 0.1)); T.text.forEach((t, n) => light(word(t, W / 2, Y + 152 + n * 72, 54, 400, 0.02, 'c'), clamp(i * 3 - 0.6 - n * 0.2), '#eaf6ff'));
    const u = word(T.url, W / 2, U, 88, 700, 0.02, 'c'); x.save(); x.globalAlpha = clamp(i * 3 - 1.2); x.fillStyle = 'rgba(200,96,26,0.9)'; const pw = u.w / 2 + 76, y0 = U - 98, y1 = U + 46; x.shadowColor = 'rgba(255,140,50,0.45)'; x.shadowBlur = 40; x.beginPath(); x.moveTo(W / 2 - pw + 28, y0); x.lineTo(W / 2 + pw, y0); x.lineTo(W / 2 + pw - 28, y1); x.lineTo(W / 2 - pw, y1); x.closePath(); x.fill(); x.shadowBlur = 0; x.strokeStyle = 'rgba(255,190,120,0.8)'; x.lineWidth = 2; x.stroke(); x.fillStyle = '#fff6e6'; word(T.url, 0, 0, 88, 700, 0.02); x.fillText(T.url, u.X, u.Y); x.restore();
    light(word(T.small, W / 2, 916, 42, 400, 0.03, 'c'), clamp(i * 3 - 1.6) * 0.95, 'rgb(214,232,244)'); x.restore();
  }
  // darker where letters stand: the light is taken away softly, from the left, from the middle or everywhere
  function shade(q) { const [kind, k] = q; let g; if (kind === 'all') { x.fillStyle = 'rgba(3,8,16,' + k + ')'; x.fillRect(0, 0, W, H); return; } if (kind === 'c') { g = x.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, W * 0.52); } else { const Y = kind === 'tl' ? H * 0.22 : H * 0.80; x.save(); x.translate(W * 0.20, Y); x.scale(1.75, 0.80); g = x.createRadialGradient(0, 0, 0, 0, 0, H * 0.52); } for (let i = 0; i <= 8; i++) { const r = i / 8; g.addColorStop(r, 'rgba(3,8,16,' + (k * Math.pow(Math.cos(r * Math.PI / 2), 1.6)).toFixed(4) + ')'); } x.fillStyle = g; if (kind === 'c') x.fillRect(0, 0, W, H); else { x.fillRect(-W, -H * 1.5, W * 2, H * 3); x.restore(); } }

  C.draw = async (F) => {
    const im = await Promise.all(F.map((q) => (q.img ? load(q.img) : null))); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.imageSmoothingQuality = 'high';
    F.forEach((q, i) => { x.globalAlpha = 1; if (q.img) { x.globalAlpha = q.a == null ? 1 : q.a; const z = q.z || 1; if (z === 1) x.drawImage(im[i], 0, 0, W, H); else x.drawImage(im[i], (W - W * z) * (q.cx == null ? 0.5 : q.cx), (H - H * z) * (q.cy == null ? 0.5 : q.cy), W * z, H * z); } else if (q.white) { x.fillStyle = q.tint || '#fff'; x.globalAlpha = q.white; x.fillRect(0, 0, W, H); } else if (q.black) { x.fillStyle = '#000'; x.globalAlpha = q.black; x.fillRect(0, 0, W, H); } else if (q.shade) shade(q.shade); else if (q.title) title(q.title, q.in, q.out || 0); else if (q.logo) logo(q.logo, q.in, q.out || 0); else if (q.end) end(q.end, q.in); }); x.globalAlpha = 1;
  };

  // RGB to the three planes of video, HD colours (BT.709, 16 to 235). The colour planes are half as wide and half as high, their dots lie on the left column, as H.264 has it
  const Yp = new Uint8Array(W * H * 3 / 2); C.planes = () => {
    const d = x.getImageData(0, 0, W, H).data, U0 = W * H, V0 = U0 + U0 / 4, cw = W / 2, sB = new Float32Array(W * 2), sR = new Float32Array(W * 2);
    for (let y = 0; y < H; y++) {
      const top = (y & 1) === 0, o = y * W, half = top ? 0 : W; for (let i = 0, p = o * 4; i < W; i++, p += 4) { const r = d[p], g = d[p + 1], b = d[p + 2], l = 0.2126 * r + 0.7152 * g + 0.0722 * b; Yp[o + i] = 16.5 + l * 0.858824; sB[half + i] = (b - l) * 0.473417; sR[half + i] = (r - l) * 0.557821; }      // (224 / 255 / 1.8556 and / 1.5748)
      if (!top) { const q = (y >> 1) * cw; for (let c = 0; c < cw; c++) { const i = c * 2, a = i ? i - 1 : 0, e = i + 1; Yp[U0 + q + c] = 128.5 + (sB[a] + 2 * sB[i] + sB[e] + sB[W + a] + 2 * sB[W + i] + sB[W + e]) / 8; Yp[V0 + q + c] = 128.5 + (sR[a] + 2 * sR[i] + sR[e] + sR[W + a] + 2 * sR[W + i] + sR[W + e]) / 8; } }
    } return Yp;
  };
  C.encoder = (o) => {
    const out = { list: [], size: [], key: [], desc: null, space: null, err: null }, E = new VideoEncoder({ output: (c, m) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); out.list.push(b); out.size.push(b.length); out.key.push(c.type === 'key' ? 1 : 0); if (m && m.decoderConfig) { if (m.decoderConfig.description) out.desc = new Uint8Array(m.decoderConfig.description.slice ? m.decoderConfig.description.slice(0) : m.decoderConfig.description); out.space = m.decoderConfig.colorSpace; } }, error: (e) => { out.err = String(e); } });
    E.configure(Object.assign({ codec: 'avc1.640028', width: W, height: H, framerate: C.fps, bitrate: 16e6, bitrateMode: 'variable', latencyMode: 'quality', hardwareAcceleration: 'prefer-hardware', avc: { format: 'avc' } }, o)); C.E = E; C.out = out; return true;
  };
  C.add = async (list, from, keys, qp) => { for (let i = 0; i < list.length; i++) { for (let k = 1; k < 8 && i + k < list.length; k++) for (const q of list[i + k]) if (q.img) load(q.img); await C.draw(list[i]); const f = new VideoFrame(C.planes(), { format: 'I420', codedWidth: W, codedHeight: H, timestamp: Math.round((from + i) * 1e6 / C.fps), duration: Math.round(1e6 / C.fps), colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } }); C.E.encode(f, Object.assign({ keyFrame: keys.includes(from + i) }, qp ? { avc: { quantizer: qp } } : {})); f.close(); while (C.E.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 4)); if (C.out.err) throw new Error(C.out.err); } return C.out.size.length; };
  const send = (name, parts) => fetch('/' + name, { method: 'POST', body: new Blob(parts) }); C.send = send;
  C.done = async (to) => { await C.E.flush(); C.E.close(); const o = C.out; await send(to + '/video.bin', o.list); return { size: o.size, key: o.key, desc: [...o.desc], space: o.space && { primaries: o.space.primaries, transfer: o.space.transfer, matrix: o.space.matrix, fullRange: o.space.fullRange } }; };
  C.sound = async (from, to, bits) => {
    const f = new Float32Array(await (await fetch('/' + from)).arrayBuffer()), n = f.length / 2, list = [], size = []; let desc = null, err = null; const E = new AudioEncoder({ output: (c, m) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); list.push(b); size.push(b.length); if (m && m.decoderConfig && m.decoderConfig.description) desc = new Uint8Array(m.decoderConfig.description.slice(0)); }, error: (e) => { err = String(e); } });
    E.configure({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: bits }); for (let i = 0; i < n; i += 4800) { const k = Math.min(4800, n - i), p = new Float32Array(k * 2); for (let j = 0; j < k; j++) { p[j] = f[(i + j) * 2]; p[k + j] = f[(i + j) * 2 + 1]; } const a = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: k, numberOfChannels: 2, timestamp: Math.round(i * 1e6 / 48000), data: p }); E.encode(a); a.close(); } await E.flush(); E.close(); if (err) throw new Error(err); await send(to, list); return { size, desc: [...desc], samples: n };
  };
  // one sound of the game's set, its first variant, as the game decodes it (demo/js/sf_sound_bank.js)
  C.game = async (id) => { const c = new OfflineAudioContext(2, 48000, 48000), l = await new window.SF.SoundBank(c, window.SF_SFX).load(id); if (!l) throw new Error('no sound ' + id); const b = l[0], L = b.getChannelData(0), R = b.getChannelData(b.numberOfChannels - 1), o = new Float32Array(L.length * 2); for (let i = 0; i < L.length; i++) { o[i * 2] = L[i]; o[i * 2 + 1] = R[i]; } await send('cut/sfx_' + id + '.f32', [o.buffer]); return L.length; };
  // a file as sound again: { level of the first 4096, where the first loud sample is }
  C.hear = async (name) => { const c = new OfflineAudioContext(2, 48000, 48000), b = await c.decodeAudioData(await (await fetch('/' + name)).arrayBuffer()), L = b.getChannelData(0), R = b.getChannelData(1), o = new Float32Array(L.length * 2); for (let i = 0; i < L.length; i++) { o[i * 2] = L[i]; o[i * 2 + 1] = R[i]; } await send(name + '.f32', [o.buffer]); return L.length; };
};

const desk = async (url) => { const p = await open('', { blank: true, size: [1280, 720], file: true, gpu: true }); await p.send('Page.navigate', { url: url + '/' }); await p.until('document.readyState==="complete"&&isSecureContext', 20000); await p.eval('(' + PAGE + ')(),1'); return p; };
const parts = (buf, size) => { const o = []; let p = 0; for (const n of size) { o.push(buf.subarray(p, p + n)); p += n; } return o; };

async function stills(url, dir, frames, list, to, size) {
  const p = await desk(url), [w, h] = size || [1920, 1080]; try { await p.eval('CUT.small=new OffscreenCanvas(' + w + ',' + h + '),CUT.sx=CUT.small.getContext("2d",{alpha:false}),CUT.sx.imageSmoothingQuality="high",1');
    for (const n of list) await p.eval('(async()=>{await CUT.draw(' + JSON.stringify(frames[n]) + ');CUT.sx.drawImage(CUT.cv,0,0,' + w + ',' + h + ');const b=await CUT.small.convertToBlob({type:"image/png"});await CUT.send("' + to + '/s' + String(n).padStart(4, '0') + '.png",[b]);return 1})()'); } finally { await p.close(); }
}
// sounds out of demo/data/sfx_*.js, as the game plays them -> { id: Float32Array }
async function sounds(url, dir, root, ids) {
  const p = await desk(url), out = {}; try {
    for (const f of ['js/sf_sound_bank.js'].concat(fs.readdirSync(path.join(root, 'demo/data')).filter((q) => /^sfx_.*\.js$/.test(q)).map((q) => 'data/' + q))) await p.eval('new Promise((ok,no)=>{const s=document.createElement("script");s.src="/game/' + f + '";s.onload=()=>ok(1);s.onerror=()=>no(new Error("no ' + f + '"));document.head.appendChild(s)})');
    for (const id of ids) { await p.eval('CUT.game(' + JSON.stringify(id) + ')'); const b = fs.readFileSync(path.join(dir, 'cut/sfx_' + id + '.f32')); out[id] = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); } return out;
  } finally { await p.close(); }
}

// how many samples the sound encoder puts in front: one click is sent through it and looked for in what comes back
async function runUp(p, dir, rate, bits) {
  const f = new Float32Array(rate * 2), at = 24000; for (let i = 0; i < 48; i++) f[(at + i) * 2] = f[(at + i) * 2 + 1] = 0.9 * Math.sin(Math.PI * (i + 0.5) / 48); fs.mkdirSync(path.join(dir, 'cut'), { recursive: true }); fs.writeFileSync(path.join(dir, 'cut/click.f32'), Buffer.from(f.buffer)); const a = await p.eval('CUT.sound("cut/click.f32","cut/click.aac",' + bits + ')'), s = parts(fs.readFileSync(path.join(dir, 'cut/click.aac')), a.size);
  const tiny = { w: 16, h: 16, fps: 30, avcC: Buffer.from([1, 100, 0, 10, 255, 225, 0, 4, 103, 100, 0, 10, 1, 0, 1, 104]), samples: [{ data: Buffer.alloc(8), key: true }] }; fs.writeFileSync(path.join(dir, 'cut/click.mp4'), MP4.write({ video: tiny, audio: { rate, channels: 2, asc: Buffer.from(a.desc), samples: s, skip: 0, heard: s.length * 1024 } }));
  await p.eval('CUT.hear("cut/click.mp4")'); const b = fs.readFileSync(path.join(dir, 'cut/click.mp4.f32')), o = new Float32Array(b.buffer, b.byteOffset, b.length / 4); let m = 0, k = 0; for (let i = 0; i < o.length; i += 2) if (Math.abs(o[i]) > m) { m = Math.abs(o[i]); k = i / 2; } return Math.round(k - at - 23.5);
}

async function make(o) {
  const p = await desk(o.url), say = o.say || (() => {}); try {
    const fps = o.fps || 30, conf = Object.assign({ bitrate: o.bits || 16e6 }, o.video); await p.eval('CUT.fps=' + fps); const keys = o.frames.map((f, i) => (i % 60 === 0 || (o.cuts || []).includes(i) ? i : -1)).filter((i) => i >= 0); await p.eval('CUT.encoder(' + JSON.stringify(conf) + ')'); for (let i = 0; i < o.frames.length; i += 30) { await p.eval('CUT.add(' + JSON.stringify(o.frames.slice(i, i + 30)) + ',' + i + ',' + JSON.stringify(keys.filter((k) => k >= i && k < i + 30)) + ',' + (o.qp || 0) + ')'); if (i % 300 === 0) say('picture ' + i + ' of ' + o.frames.length); }
    const v = await p.eval('CUT.done("cut")'), vb = parts(fs.readFileSync(path.join(o.dir, 'cut/video.bin')), v.size), avcC = MP4.tag(Buffer.from(v.desc)), video = { w: 1920, h: 1080, fps, avcC, samples: vb.map((d, i) => ({ data: d, key: !!v.key[i] })) }, save = (audio, more) => { const file = MP4.write({ video, audio, title: o.title, comment: o.comment }); fs.mkdirSync(path.dirname(o.out), { recursive: true }); fs.writeFileSync(o.out, file); return Object.assign({ bytes: file.length, space: v.space, sps: MP4.sps(avcC.subarray(8, 8 + avcC.readUInt16BE(6))), errors: p.errors }, more); }; if (!o.sound) return save(null);
    const abits = o.soundBits || 192000, skip = await runUp(p, o.dir, o.rate, abits); fs.writeFileSync(path.join(o.dir, 'cut/mix.f32'), Buffer.from(o.sound.buffer, o.sound.byteOffset, o.sound.byteLength)); const a = await p.eval('CUT.sound("cut/mix.f32","cut/sound.aac",' + abits + ')');
    const ab = parts(fs.readFileSync(path.join(o.dir, 'cut/sound.aac')), a.size), run = Math.abs(skip) < 64 ? 0 : skip; return save({ rate: o.rate, channels: 2, asc: Buffer.from(a.desc), samples: ab, skip: run, heard: Math.min(a.samples, Math.round(o.frames.length / fps * o.rate)) }, { skip });
  } finally { await p.close(); }
}
module.exports = { make, stills, sounds, desk, parts };
