// sf_sound_bank.js — the studio sound set (phase 4): Ogg Opus clips embedded as base64 in demo/data/sfx_*.js
// (window.SF_SFX, written by tools/make_sounds.py), decoded into AudioBuffers on first use. No fetch: file:// safe.
// Each clip is stored with `pad` samples (at 48 kHz) of context on both sides: silence around a one-shot, the loop's
// own wrap around a loop, so the codec never cuts into the part that plays. Decoding crops the pad; a loop's first
// `pad` samples are cross-faded from the codec's continuation past its end, so the wrap is seamless (the same stitch
// as make_sounds.web_view). All of it is invented: the original plays 14 AIFC samples (SF_Sound.c).
(function (root) {
  'use strict';
  const SF = root.SF = root.SF || {};
  root.SF_SFX = root.SF_SFX || {};      // the sets write themselves in here, some of them later than this script (async in demo/index.html)

  function b64bytes(s) {
    const bin = root.atob(s), n = bin.length, u = new Uint8Array(n);
    for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }

  class SoundBank {
    constructor(ctx, data) {
      this.ctx = ctx;
      this.data = data || root.SF_SFX || {};
      this.buf = new Map();        // id -> [AudioBuffer | null per variant]
      this.pending = new Map();    // id -> Promise
      this.last = new Map();       // id -> last variant played (no immediate repeat)
      this.failed = new Set();
      this.stats = { decoded: 0, ms: 0, errors: 0, lengthMismatch: 0 };
    }
    has(id) { return !!this.data[id]; }
    info(id) { return this.data[id] || null; }
    ids() { return Object.keys(this.data); }
    ready(id) { const b = this.buf.get(id); return !!(b && b.every(Boolean)); }
    // decode every variant of `id` (once); resolves to the buffers
    load(id) {
      if (this.pending.has(id)) return this.pending.get(id);
      const d = this.data[id];
      if (!d) return Promise.resolve(null);
      const t0 = (root.performance || Date).now();
      const p = Promise.all(d.v.map((s, k) => this.decodeOne(d, s, k))).then((list) => {
        this.buf.set(id, list);
        this.stats.ms += (root.performance || Date).now() - t0;
        return list;
      }, (err) => { this.failed.add(id); this.stats.errors++; throw err; });
      p.catch(() => {});
      this.pending.set(id, p);
      return p;
    }
    decodeOne(d, s, k) {
      const ctx = this.ctx, bytes = b64bytes(s);
      const done = (dec) => {
        this.stats.decoded++;
        return this.crop(dec, d.n[k], d.pad || 0, !!d.loop);
      };
      // the promise form where there is one, the callback form for old Safari
      return new Promise((res, rej) => {
        const r = ctx.decodeAudioData(bytes, (b) => res(done(b)), (e) => rej(e || new Error('decode failed')));
        if (r && r.then) r.then(() => {}, () => {});
      });
    }
    // the part the game plays: n samples (48 kHz) after the pad, at the context's rate
    crop(dec, n, pad, loop) {
      const sr = dec.sampleRate, k = sr / 48000;
      const P = Math.round(pad * k), N = Math.round(n * k), ch = dec.numberOfChannels;
      if (dec.length < N + 2 * P - 2) this.stats.lengthMismatch++;
      const out = this.ctx.createBuffer(ch, N, sr);
      for (let c = 0; c < ch; c++) {
        const src = dec.getChannelData(c), dst = out.getChannelData(c);
        const end = Math.min(src.length, P + N);
        dst.set(src.subarray(P, end));
        if (loop && P > 0 && src.length >= P + N + P) {
          for (let i = 0; i < P; i++) {                   // the codec's continuation past the end fades into the start
            const w = (i + 0.5) / P;
            dst[i] = src[P + N + i] * (1 - w) + dst[i] * w;
          }
        }
      }
      return out;
    }
    // a decoded variant (round robin without an immediate repeat; Math.random, cosmetic) or null while decoding
    pick(id) {
      const list = this.buf.get(id);
      if (!list) { this.load(id); return null; }
      const n = list.length;
      let k = n > 1 ? (Math.random() * n) | 0 : 0;
      if (n > 1 && k === this.last.get(id)) k = (k + 1 + ((Math.random() * (n - 1)) | 0)) % n;
      this.last.set(id, k);
      return list[k];
    }
    // decode a list in the background, a few at a time, so the first shots of a game are ready
    preload(ids) {
      const q = ids.filter((i) => this.has(i) && !this.pending.has(i));
      const next = () => { const id = q.shift(); if (!id) return; this.load(id).then(next, next); };
      for (let i = 0; i < 3; i++) next();
    }
  }

  SF.SoundBank = SoundBank;
})(typeof window !== 'undefined' ? window : globalThis);
