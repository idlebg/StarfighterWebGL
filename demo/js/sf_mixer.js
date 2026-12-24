// sf_mixer.js — the studio mixer (phase 4): buses, a voice pool with priorities, 3D voices (distance gain, air
// absorption low-pass, HRTF or equal-power panning, a shared room send), ducking and a master limiter. Plays what
// SF.SoundBank decodes. All invented (the original mixes 6 channels of AIFC samples: SF_Sound.c, priority 100,
// engine and wind 150, volume 127 / distance). Cosmetic: Math.random only, never SF.rng.
(function (root) {
  'use strict';
  const SF = root.SF = root.SF || {};
  const dbg = (db) => Math.pow(10, db / 20);

  // bus levels (dB) under the master; the sounds themselves are mastered loud (docs/audio/SOUND_CATALOG.json targets)
  const BUSES = { sfx: -2, hi: -2, ui: -6, amb: -4, eng: -7 };
  const DUCKED = ['sfx', 'amb', 'eng'];
  // the player's volumes (options, page SOUND): every sound belongs to one group, a gain in front of its bus. At 100 % the
  // mix is as it always was
  const GROUPS = ['effects', 'warnings', 'engine', 'ambience', 'menu'];
  const groupOf = (id, bus) => (id.indexOf('eng.') === 0 ? 'engine' : id.indexOf('warn.') === 0 ? 'warnings' : bus === 'ui' ? 'menu' : bus === 'amb' ? 'ambience' : 'effects');

  class Mixer {
    constructor(ctx, bank, opts) {
      opts = opts || {};
      this.ctx = ctx; this.bank = bank;
      this.maxVoices = opts.maxVoices || 40;
      this.ref = opts.ref || 24;                        // scene units (3 cells) at full level
      this.hrtf = opts.hrtf !== false;
      this.voices = [];
      this.lastStart = new Map();
      this.listener = { x: 0, y: 0, z: 0 };
      // master -> limiter -> out
      this.master = ctx.createGain(); this.master.gain.value = dbg(opts.masterDb != null ? opts.masterDb : -8);
      this.limiter = ctx.createDynamicsCompressor();
      const L = this.limiter;
      L.threshold.value = -3; L.knee.value = 0; L.ratio.value = 20; L.attack.value = 0.002; L.release.value = 0.15;
      this.out = ctx.createGain();
      this.master.connect(L); L.connect(this.out); this.out.connect(ctx.destination);
      // buses (+ a duck stage on the ones big events push down)
      this.bus = {}; this.duckG = {};
      for (const k in BUSES) {
        const g = ctx.createGain(); g.gain.value = dbg(BUSES[k]);
        if (DUCKED.indexOf(k) >= 0) { const d = ctx.createGain(); g.connect(d); d.connect(this.master); this.duckG[k] = d; } else g.connect(this.master);
        this.bus[k] = g;
      }
      this.vol = Object.assign({ effects: 1, warnings: 1, engine: 1, ambience: 1, menu: 1 }, opts.volumes); this.groupG = {};
      // shared room: a generated stereo tail (invented), fed by 3D voices, wetter with distance
      this.verbIn = ctx.createGain(); this.verbIn.gain.value = 1;
      this.verb = ctx.createConvolver(); this.verb.normalize = true; this.verb.buffer = this.makeIR(1.6);
      this.verbOut = ctx.createGain(); this.verbOut.gain.value = dbg(-10) * this.vol.effects;
      this.verbIn.connect(this.verb); this.verb.connect(this.verbOut); this.verbOut.connect(this.duckG.sfx);
    }
    makeIR(sec) {
      const sr = this.ctx.sampleRate, n = Math.floor(sr * sec), b = this.ctx.createBuffer(2, n, sr);
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c); let lp = 0;
        for (let i = 0; i < n; i++) {
          const t = i / sr, a = Math.min(1, t / 0.012) * Math.exp(-t / 0.33);
          const k = 0.15 + 0.8 * Math.exp(-t / 0.25);           // darker as it decays
          lp += k * ((Math.random() * 2 - 1) - lp);
          d[i] = lp * a;
        }
      }
      return b;
    }
    // where a sound enters the mix: its group's gain in front of its bus
    into(id, bus) {
      const g = groupOf(id, bus), key = g + ' ' + bus; let n = this.groupG[key];
      if (!n) { n = this.groupG[key] = this.ctx.createGain(); n.gain.value = this.vol[g]; n.connect(this.bus[bus]); }
      return n;
    }
    // group: one of GROUPS, v: gain 0..1
    setGroup(group, v) {
      if (GROUPS.indexOf(group) < 0 || !(v >= 0)) return; this.vol[group] = v; const t = this.ctx.currentTime;
      for (const key in this.groupG) if (key.indexOf(group + ' ') === 0) this.groupG[key].gain.setTargetAtTime(v, t, 0.05);
      if (group === 'effects') this.verbOut.gain.setTargetAtTime(dbg(-10) * v, t, 0.05);
    }
    setVolume(db) { this.master.gain.setTargetAtTime(dbg(db), this.ctx.currentTime, 0.05); }
    setMuted(m, base) { this.out.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.03); }
    // the ears: the rendered camera (scene units)
    setListener(p, f, u) {
      const l = this.ctx.listener, t = this.ctx.currentTime;
      this.listener.x = p.x; this.listener.y = p.y; this.listener.z = p.z;
      if (l.positionX) {
        l.positionX.setTargetAtTime(p.x, t, 0.02); l.positionY.setTargetAtTime(p.y, t, 0.02); l.positionZ.setTargetAtTime(p.z, t, 0.02);
        l.forwardX.setTargetAtTime(f.x, t, 0.02); l.forwardY.setTargetAtTime(f.y, t, 0.02); l.forwardZ.setTargetAtTime(f.z, t, 0.02);
        l.upX.setTargetAtTime(u.x, t, 0.02); l.upY.setTargetAtTime(u.y, t, 0.02); l.upZ.setTargetAtTime(u.z, t, 0.02);
      } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
    }
    dist(p) { const L = this.listener; return Math.hypot(p.x - L.x, p.y - L.y, p.z - L.z); }
    // distance -> [gain, low-pass Hz, room send]: inverse distance past `ref`, air takes the highs, far is wetter
    space(d, near) {
      const r = this.ref * (near || 1), q = r / Math.max(r, d);
      return [q, Math.max(700, 20000 * Math.pow(q, 0.8)), 0.06 + 0.3 * (1 - q)];
    }
    duck(db, hold, release) {
      const t = this.ctx.currentTime;
      for (const k in this.duckG) {
        const g = this.duckG[k].gain;
        if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else g.cancelScheduledValues(t);
        g.setTargetAtTime(dbg(db), t, 0.015);
        g.setTargetAtTime(1, t + (hold || 0.3), (release || 0.8) / 3);
      }
    }
    active(id) { let n = 0; for (const v of this.voices) if (v.id === id && !v.done) n++; return n; }
    // play a sound. o: { bus, db, rate, pos, near, prio, loop, maxSame, minGap, dry } -> voice or null
    play(id, o) {
      o = o || {};
      const ctx = this.ctx, info = this.bank.info(id); if (!info) return null;
      const now = ctx.currentTime;
      const last = this.lastStart.get(id);
      if (o.minGap && last != null && now - last < o.minGap) return null;
      const buf = this.bank.pick(id);
      if (!buf) {                                                        // still decoding: played when ready, if still timely
        if (!o.loop && !o.late) this.bank.load(id).then(() => { if (this.ctx.currentTime - now < 0.15) this.play(id, Object.assign({}, o, { late: true })); }, () => {});
        return null;
      }
      let g = dbg(o.db || 0), lpHz = 0, send = 0;
      if (o.pos) {
        const s = this.space(this.dist(o.pos), o.near); g *= s[0]; lpHz = s[1]; send = o.dry ? 0 : s[2];
        if (g < 0.006 && !o.loop) return null;                           // under -44 dB: not worth a voice
      }
      const prio = o.prio != null ? o.prio : info.prio;
      this.reap();
      if (o.maxSame && this.active(id) >= o.maxSame) this.steal((v) => v.id === id);
      if (this.voices.length >= this.maxVoices && !this.steal((v) => v.prio <= prio)) return null;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = !!o.loop;
      src.playbackRate.value = o.rate || 1;
      const gain = ctx.createGain(); gain.gain.value = o.fadeIn ? 0 : g;
      let head = src, filt = null, pan = null, sendG = null;
      if (o.pos || o.lp) {
        filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = 0.5; filt.frequency.value = o.lp || lpHz || 20000;
        head.connect(filt); head = filt;
      }
      head.connect(gain);
      if (o.pos) {
        pan = ctx.createPanner(); pan.panningModel = this.hrtf ? 'HRTF' : 'equalpower';
        pan.distanceModel = 'inverse'; pan.rolloffFactor = 0; pan.refDistance = 1;    // distance is ours (space)
        if (pan.positionX) { pan.positionX.value = o.pos.x; pan.positionY.value = o.pos.y; pan.positionZ.value = o.pos.z; } else pan.setPosition(o.pos.x, o.pos.y, o.pos.z);
        gain.connect(pan); pan.connect(this.into(id, o.bus || 'sfx'));
        if (send > 0) { sendG = ctx.createGain(); sendG.gain.value = send; gain.connect(sendG); sendG.connect(this.verbIn); }
      } else gain.connect(this.into(id, o.bus || info.bus || 'sfx'));
      if (o.fadeIn) gain.gain.setTargetAtTime(g, now, o.fadeIn / 3);
      const v = { id, src, gain, filt, pan, sendG, prio, t0: now, loop: !!o.loop, done: false, base: dbg(o.db || 0), near: o.near, pos: o.pos ? { x: o.pos.x, y: o.pos.y, z: o.pos.z } : null };
      src.onended = () => { v.done = true; };
      src.start(now + (o.delay || 0), o.offset || 0);
      this.voices.push(v); this.lastStart.set(id, now);
      v.set = (p) => this.setVoice(v, p);
      v.stop = (fade) => this.stopVoice(v, fade);
      return v;
    }
    // move / re-level a playing voice (loops): { db, rate, pos, lp }
    setVoice(v, p) {
      if (v.done || !p) return;      // (a loop that is only kept going brings nothing to change)
      const t = this.ctx.currentTime;
      if (p.db != null) v.base = dbg(p.db);
      if (p.pos) v.pos = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
      let g = v.base, lpHz = p.lp || 0;
      if (v.pos) {
        const s = this.space(this.dist(v.pos), v.near); g *= s[0]; lpHz = Math.min(lpHz || 20000, s[1]);
        if (v.sendG) v.sendG.gain.setTargetAtTime(s[2], t, 0.05);
        if (v.pan.positionX) { v.pan.positionX.setTargetAtTime(v.pos.x, t, 0.02); v.pan.positionY.setTargetAtTime(v.pos.y, t, 0.02); v.pan.positionZ.setTargetAtTime(v.pos.z, t, 0.02); } else v.pan.setPosition(v.pos.x, v.pos.y, v.pos.z);
      }
      v.gain.gain.setTargetAtTime(g, t, p.tau || 0.05);
      if (v.filt && lpHz) v.filt.frequency.setTargetAtTime(lpHz, t, 0.05);
      if (p.rate) v.src.playbackRate.setTargetAtTime(p.rate, t, p.rateTau || 0.05);
    }
    stopVoice(v, fade) {
      if (v.done) return;
      const t = this.ctx.currentTime, f = fade == null ? 0.02 : fade;
      v.gain.gain.cancelScheduledValues(t); v.gain.gain.setValueAtTime(v.gain.gain.value, t);
      v.gain.gain.linearRampToValueAtTime(0, t + f);
      try { v.src.stop(t + f + 0.01); } catch (e) { /* already stopped */ }
      v.done = true;
    }
    steal(test) {
      let best = null;
      for (const v of this.voices) if (!v.done && !v.loop && test(v) && (!best || v.prio < best.prio || (v.prio === best.prio && v.t0 < best.t0))) best = v;
      if (!best) return false;
      this.stopVoice(best, 0.015); this.reap(); return true;
    }
    reap() { if (this.voices.some((v) => v.done)) this.voices = this.voices.filter((v) => !v.done); }
    stopAll(fade) { for (const v of this.voices) this.stopVoice(v, fade); this.reap(); }
    count() { this.reap(); return this.voices.length; }
  }

  Mixer.BUSES = BUSES;
  SF.Mixer = Mixer;
})(typeof window !== 'undefined' ? window : globalThis);
