// tools/film_check.js — looks at a finished film (tools/film.js check): what is in the file, is any picture missing, doubled or black, how loud it is, does Chrome play it from the
// start to the end with its sound. And sheets of its pictures, to look at with one's own eyes.
//
//   check({ url, dir, file, sheet: { every, from, to, w, cols, out }, play, marks })      file and out: names in the server's folder. -> { info, pictures, same, dark, loud, play }
'use strict';
const fs = require('fs'), path = require('path'), { open } = require('./page_driver.js'), MP4 = require('./film_mp4.js'), SOUND = require('./film_sound.js');

const PAGE = function () {
  const C = window.CHECK = {};
  // every picture of the film, decoded one after the other: how bright, how different from the one before, how different on a coarse grid
  C.run = async (file, T, o) => {
    const buf = new Uint8Array(await (await fetch('/' + file)).arrayBuffer()), W = 240, H = 135, cv = new OffscreenCanvas(W, H), x = cv.getContext('2d', { alpha: false, willReadFrequently: true }), out = [], S = o.sheet; let was = null, n = 0, err = null, sx = null, sh = null, cw = 0, ch = 0; const jobs = [];
    if (S) { const list = []; for (let i = Math.round(S.from * 30); i < Math.min(T.length, Math.round(S.to * 30)); i += S.every) list.push(i); cw = S.w; ch = Math.round(S.w * 9 / 16); sh = new OffscreenCanvas(cw * S.cols, Math.ceil(list.length / S.cols) * ch); sx = sh.getContext('2d', { alpha: false }); sx.imageSmoothingQuality = 'high'; C.at = new Map(list.map((v, i) => [v, i])); }
    const D = new VideoDecoder({ error: (e) => { err = String(e); }, output: (f) => {
      x.drawImage(f, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data, g = new Float32Array(W * H); let m = 0, v = 0, top = 0; for (let i = 0; i < g.length; i++) { const l = g[i] = 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]; m += l; if (l > 250) top++; if (was) v += Math.abs(l - was[i]); } was = g; out.push([f.timestamp, +(m / g.length).toFixed(2), +(v / g.length).toFixed(3), +(top / g.length).toFixed(4)]);
      if (sx && C.at.has(n)) { const k = C.at.get(n), X = k % S.cols * cw, Y = Math.floor(k / S.cols) * ch; sx.drawImage(f, X, Y, cw, ch); sx.font = '600 ' + Math.round(cw / 20) + 'px sans-serif'; const t = (n / 30).toFixed(S.every < 15 ? 2 : 1); sx.fillStyle = 'rgba(0,0,0,0.7)'; sx.fillRect(X, Y, sx.measureText(t).width + 10, cw / 14); sx.fillStyle = '#ffe6a0'; sx.fillText(t, X + 5, Y + cw / 19); }
      if (o.save && o.save.includes(n)) { const c = new OffscreenCanvas(f.displayWidth, f.displayHeight); c.getContext('2d').drawImage(f, 0, 0); const k = n; jobs.push(c.convertToBlob({ type: 'image/png' }).then((b) => fetch('/' + o.to + '/d' + String(k).padStart(4, '0') + '.png', { method: 'POST', body: b }))); } n++; f.close();
    } });
    D.configure({ codec: o.codec, description: new Uint8Array(o.avcC), codedWidth: 1920, codedHeight: 1080 }); for (let i = 0; i < T.length; i++) { const [at, size, key] = T[i]; D.decode(new EncodedVideoChunk({ type: key ? 'key' : 'delta', timestamp: Math.round(i * 1e6 / 30), data: buf.subarray(at, at + size) })); while (D.decodeQueueSize > 8) await new Promise((r) => setTimeout(r, 3)); if (err) throw new Error(err); } await D.flush(); D.close(); await Promise.all(jobs);
    if (sh) { const b = await sh.convertToBlob({ type: 'image/jpeg', quality: 0.88 }); await fetch('/' + S.out, { method: 'POST', body: b }); } return out;
  };
  // the sound as a browser hears it
  C.sound = async (file) => { const c = new OfflineAudioContext(2, 48000, 48000), b = await c.decodeAudioData(await (await fetch('/' + file)).arrayBuffer()), L = b.getChannelData(0), R = b.getChannelData(b.numberOfChannels - 1), o = new Float32Array(L.length * 2); for (let i = 0; i < L.length; i++) { o[i * 2] = L[i]; o[i * 2 + 1] = R[i]; } await fetch('/' + file + '.f32', { method: 'POST', body: o.buffer }); return L.length; };
  // played as anybody plays it: how many pictures came, whether the time ran on, how loud it was on the way
  C.play = (file) => new Promise((ok, no) => {
    const v = document.createElement('video'); v.src = '/' + file; v.controls = true; v.style.width = '960px'; document.body.appendChild(v); const A = new AudioContext(), s = A.createMediaElementSource(v), an = A.createAnalyser(), g = A.createGain(); g.gain.value = 0; an.fftSize = 2048; s.connect(an); an.connect(g); g.connect(A.destination); const lv = [], d = new Float32Array(2048), times = []; let last = -1, stops = 0;
    const seen = (now, m) => { times.push(m.mediaTime); v.requestVideoFrameCallback(seen); }; v.requestVideoFrameCallback(seen); const t = setInterval(() => { an.getFloatTimeDomainData(d); let q = 0; for (const a of d) q = Math.max(q, Math.abs(a)); lv.push(+q.toFixed(3)); if (v.currentTime === last && !v.ended) stops++; last = v.currentTime; }, 250);
    v.onended = () => { clearInterval(t); const Q = v.getVideoPlaybackQuality(); ok({ seconds: +v.duration.toFixed(3), w: v.videoWidth, h: v.videoHeight, came: times.length, first: times[0], last: times[times.length - 1], dropped: Q.droppedVideoFrames, total: Q.totalVideoFrames, stops, loud: lv.filter((a) => a > 0.01).length, asked: lv.length, top: Math.max(...lv) }); v.remove(); A.close(); }; v.onerror = () => no(new Error('the browser does not play it: ' + (v.error && v.error.message))); v.play().catch(no);
  });
};

async function check(o) {
  const b = fs.readFileSync(path.join(o.dir, o.file)), info = MP4.read(b), V = info.tracks.find((t) => t.kind === 'vide'), at = MP4.places(b, V), p = await open('', { blank: true, size: [1280, 720], file: true }), res = { bytes: b.length, seconds: info.seconds, tracks: info.tracks.map((t) => ({ kind: t.kind, codec: t.codec, w: t.w, h: t.h, samples: t.samples, seconds: +t.seconds.toFixed(3), mbit: +(t.bits / 1e6).toFixed(3), keys: t.keys, colour: t.colour, skip: t.skip, rate: t.rate })) };
  try {
    await p.send('Page.navigate', { url: o.url + '/' }); await p.until('document.readyState==="complete"&&isSecureContext', 20000); await p.eval('(' + PAGE + ')(),1'); const codec = 'avc1.' + V.avcC.subarray(1, 4).toString('hex').toUpperCase();
    const L = await p.eval('CHECK.run(' + JSON.stringify(o.file) + ',' + JSON.stringify(at) + ',' + JSON.stringify({ codec, avcC: [...V.avcC], sheet: o.sheet ? Object.assign({ every: 15, from: 0, to: 1e6, w: 320, cols: 8, out: 'sheet.jpg' }, o.sheet) : null, save: o.save || null, to: o.to || 'dec' }) + ')'); res.pictures = L.length; res.list = L;
    res.same = L.map((q, i) => (i && q[2] < 0.02 ? i : -1)).filter((i) => i >= 0); res.dark = L.map((q, i) => (q[1] < 6 ? i : -1)).filter((i) => i >= 0);
    if (info.tracks.some((t) => t.kind === 'soun')) { await p.eval('CHECK.sound(' + JSON.stringify(o.file) + ')'); const s = fs.readFileSync(path.join(o.dir, o.file + '.f32')), f = new Float32Array(s.buffer.slice(s.byteOffset, s.byteOffset + s.length)); res.sound = Object.assign({ seconds: f.length / 96000 }, SOUND.measure(f)); fs.unlinkSync(path.join(o.dir, o.file + '.f32')); }
    if (o.play) res.play = await p.eval('CHECK.play(' + JSON.stringify(o.file) + ')'); res.errors = p.errors; return res;
  } finally { await p.close(); }
}
module.exports = { check };
