// sf_audio.js — the game's sound: SF.AudioEngine, the object sf_main.js calls (unlock, toggleMute, updateEngine,
// playLaser, playMissileLaunch, playExplosion, playScrape, playChime: names and signatures unchanged).
// Two engines behind it (phase 4):
//   studio   the remastered sample set (docs/audio/SOUND_CATALOG.json): SF.SoundBank + SF.Mixer + SF.AudioDirector,
//            fed by sf_main's tick hook (app.audio.tick(app), every game event with its place) and updateEngine.
//   classic  the procedural Web Audio synth from Antigravity, kept verbatim below (ClassicSynth).
// Choose on the page SOUND of the options (STUDIO, SYNTH), with ?sound=studio|classic|off, or SF.sound.setMode('classic')
// in the console (remembered in localStorage). Volumes: setVolumes({ all, effects, warnings, engine, ambience, menu }) in
// percent; the synth has one output and knows `all` only.
// All of it is invented: the original plays 14 AIFC samples (SF_Sound.c). Cosmetic: Math.random, never SF.rng.
(function (SF) {
  'use strict';

  // ---------------------------------------------------------------------------------------------- classic synth
  // from antigravity/src/audio.js, copied verbatim except SF.math.clamp -> SF.ag.clamp (unchanged since M1.5)
  class ClassicSynth {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.noiseBuf = null;
      this.muted = false;
      this.unlocked = false;

      // Continuous engine nodes
      this.engineOsc1 = null;
      this.engineOsc2 = null;
      this.engineFilter = null;
      this.engineGain = null;
      this.noiseGain = null;
      this._lastScrapeTime = 0;
    }

    unlock() {
      if (this.unlocked) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;

      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0.0 : 0.42;
        this.master.connect(this.ctx.destination);

        // Prebuild 2-second white noise buffer for explosions, missile whoosh & jet roar
        const sr = this.ctx.sampleRate;
        this.noiseBuf = this.ctx.createBuffer(1, sr * 2, sr);
        const data = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = Math.random() * 2 - 1;
        }

        // Continuous Jet Engine Turbine
        this.engineFilter = this.ctx.createBiquadFilter();
        this.engineFilter.type = 'lowpass';
        this.engineFilter.frequency.value = 180;
        this.engineFilter.Q.value = 1.6;

        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0.08;

        this.engineOsc1 = this.ctx.createOscillator();
        this.engineOsc1.type = 'sawtooth';
        this.engineOsc1.frequency.value = 54;

        this.engineOsc2 = this.ctx.createOscillator();
        this.engineOsc2.type = 'triangle';
        this.engineOsc2.frequency.value = 108;

        const jetNoise = this.ctx.createBufferSource();
        jetNoise.buffer = this.noiseBuf;
        jetNoise.loop = true;
        this.noiseGain = this.ctx.createGain();
        this.noiseGain.gain.value = 0.04;

        this.engineOsc1.connect(this.engineFilter);
        this.engineOsc2.connect(this.engineFilter);
        jetNoise.connect(this.noiseGain);
        this.noiseGain.connect(this.engineFilter);
        this.engineFilter.connect(this.engineGain);
        this.engineGain.connect(this.master);

        this.engineOsc1.start();
        this.engineOsc2.start();
        jetNoise.start();
        this.unlocked = true;
      } catch (e) {
        // Ignore if audio context blocked
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0.0 : 0.42, this.ctx.currentTime, 0.03);
      }
      return this.muted;
    }

    updateEngine(throttleNorm, boosting, paused) {
      if (!this.unlocked || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (paused) {
        this.engineGain.gain.setTargetAtTime(0.015, now, 0.08);
        return;
      }
      const pitch = 48 + throttleNorm * 44 + (boosting ? 34 : 0);
      this.engineOsc1.frequency.setTargetAtTime(pitch, now, 0.07);
      this.engineOsc2.frequency.setTargetAtTime(pitch * 2.02, now, 0.07);
      this.engineFilter.frequency.setTargetAtTime(150 + throttleNorm * 320 + (boosting ? 480 : 0), now, 0.08);
      this.engineGain.gain.setTargetAtTime(0.07 + throttleNorm * 0.07 + (boosting ? 0.06 : 0), now, 0.08);
      this.noiseGain.gain.setTargetAtTime(0.03 + (boosting ? 0.10 : throttleNorm * 0.04), now, 0.08);
    }

    playLaser(tier = 1) {
      if (!this.unlocked || this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = tier >= 3 ? 'sawtooth' : 'square';
      const startFreq = tier >= 3 ? 1120 : tier === 2 ? 960 : 840;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.085);

      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.095);
    }

    playMissileLaunch() {
      if (!this.unlocked || this.muted || !this.ctx || !this.noiseBuf) return;
      const now = this.ctx.currentTime;

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950, now);
      filter.frequency.exponentialRampToValueAtTime(260, now + 0.42);
      filter.Q.value = 1.4;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.002, now + 0.45);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(now);
      src.stop(now + 0.46);
    }

    playExplosion(distance, power = 1.0) {
      if (!this.unlocked || this.muted || !this.ctx || !this.noiseBuf) return;
      const atten = SF.ag.clamp(1.0 - distance / 1100, 0.08, 1.0) * power;
      const now = this.ctx.currentTime;

      // Filtered noise boom
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(620 * Math.min(1.5, power), now);
      filter.frequency.exponentialRampToValueAtTime(48, now + 0.75 * power);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(Math.min(0.55, 0.36 * atten), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85 * Math.max(0.7, power));

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(now);
      src.stop(now + 0.9 * Math.max(0.7, power));

      // Sub-bass thump
      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(105, now);
      sub.frequency.exponentialRampToValueAtTime(26, now + 0.42);
      subGain.gain.setValueAtTime(Math.min(0.45, 0.32 * atten), now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      sub.connect(subGain);
      subGain.connect(this.master);
      sub.start(now);
      sub.stop(now + 0.46);
    }

    playScrape() {
      if (!this.unlocked || this.muted || !this.ctx || !this.noiseBuf) return;
      const now = this.ctx.currentTime;
      if (now - this._lastScrapeTime < 0.14) return;
      this._lastScrapeTime = now;

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1800;
      filter.Q.value = 3.0;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.002, now + 0.14);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(now);
      src.stop(now + 0.15);
    }

    playChime(high = false) {
      if (!this.unlocked || this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const freqs = high ? [523.25, 659.25, 783.99, 1046.5] : [440, 587.33];
      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + idx * 0.055);
        g.gain.setValueAtTime(0.09, now + idx * 0.055);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.24);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now + idx * 0.055);
        osc.stop(now + idx * 0.055 + 0.25);
      });
    }
  }


  // ---------------------------------------------------------------------------------------------- the switch
  const MODES = ['studio', 'classic', 'off'];
  function storedMode() {
    let m = '';
    try { m = new URLSearchParams(window.location.search).get('sound') || ''; } catch (e) { /* no URL */ }
    if (!m) { try { m = window.localStorage.getItem('sf.sound') || ''; } catch (e) { /* file:// without storage */ } }
    return MODES.indexOf(m) >= 0 ? m : 'studio';
  }

  class AudioEngine {
    constructor() {
      this.mode = storedMode();
      this.muted = false;
      this.unlocked = false;
      this.ctx = null; this.master = null;
      this.classic = new ClassicSynth();
      this.mixer = null; this.bank = null; this.director = null;
      this.studioFailed = false;
      this.volumeDb = -5; this.volumes = { all: 1, effects: 1, warnings: 1, engine: 1, ambience: 1, menu: 1 };      // gains
      SF.sound = this.api();
    }
    get studio() { return this.mode === 'studio' && !this.studioFailed; }
    unlock() {
      if (this.mode === 'off') return;
      if (!this.studio) { this.classic.unlock(); this.synthVolume(); this.unlocked = this.classic.unlocked; this.ctx = this.classic.ctx; this.master = this.classic.master; return; }
      if (this.unlocked) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !SF.SoundBank || !SF.Mixer || !SF.AudioDirector || !window.SF_SFX) { this.fallback('no Web Audio or no sound set'); return; }
      try {
        try { this.ctx = new AC({ latencyHint: 'interactive', sampleRate: 48000 }); } catch (e) { this.ctx = new AC(); }
        this.bank = new SF.SoundBank(this.ctx, window.SF_SFX);
        this.mixer = new SF.Mixer(this.ctx, this.bank, { masterDb: this.masterDb(), volumes: this.volumes });
        this.master = this.mixer.master;
        this.director = new SF.AudioDirector(this.mixer);
        this.mixer.setMuted(this.muted);
        this.unlocked = true;
        // a set the browser cannot decode (an old Safari without Ogg Opus) falls back to the classic synth. On a slow line the sounds may still be on their way (they come
        // last, see the end of this file): what is there plays, the rest is asked for once more when all five files are through
        const first = () => { if (this.bank) this.bank.load('ui.move').catch(() => this.fallback('Ogg Opus decoding failed')); }; first();
        if (AudioEngine.waits) window.addEventListener('sf-sounds', () => { first(); if (this.director) this.director.preload(); }, { once: true });
      } catch (e) { this.fallback(String(e && e.message || e)); }
    }
    fallback(why) {
      if (this.studioFailed) return;
      this.studioFailed = true; this.failReason = why;
      if (this.director) this.director.stopLoops();
      if (this.ctx && this.ctx.close && this.ctx !== this.classic.ctx) this.ctx.close().catch(() => {});
      this.ctx = null; this.mixer = null; this.director = null; this.unlocked = false;
      if (window.console) console.warn('[sf_audio] studio sound off (' + why + '): classic synth');
    }
    toggleMute() {
      this.muted = !this.muted;
      this.classic.muted = !this.muted; this.classic.toggleMute();          // keeps the synth's own flag in step
      if (this.mixer) this.mixer.setMuted(this.muted);
      return this.muted;
    }
    setMuted(m) { if (this.muted !== !!m) this.toggleMute(); return this.muted; }
    masterDb() { return this.volumeDb + 20 * Math.log10(Math.max(1e-4, this.volumes.all)); }
    // percent -> gain with a square curve, so that the steps sound even; 100 = the mix as it was made
    setVolumes(v) {
      for (const k in this.volumes) if (Number.isFinite(v[k])) this.volumes[k] = Math.pow(Math.max(0, Math.min(100, v[k])) / 100, 2);
      if (this.mixer) { this.mixer.setVolume(this.masterDb()); for (const k in this.volumes) if (k !== 'all') this.mixer.setGroup(k, this.volumes[k]); }
      this.synthVolume();
    }
    // the synth's output goes through one more gain of ours (its own code stays as it was)
    synthVolume() {
      const c = this.classic; if (!c.master || !c.ctx) return;
      if (!c.out) { c.out = c.ctx.createGain(); c.master.disconnect(); c.master.connect(c.out); c.out.connect(c.ctx.destination); }
      c.out.gain.value = this.volumes.all;
    }
    // the game tick, before sf_main drains its event lists (studio only)
    tick(app) { if (this.studio && this.director) this.director.tick(app); }
    // for the parts of the page: a sound by its id, once or as a loop with a name (want false = off). o as SF.Mixer.play, and cell: { x, y, z }
    // = a place in the world (cells, height as drawn) instead of pos. Silent, and null, when muted, before the first gesture, with ?sound=classic or off
    play(id, o) { const d = this.studio && !this.muted && this.director; return d ? d.play(id, this.placed(o)) : null; }
    loop(name, id, want, o) { const d = this.studio && this.director; return d ? d.loop(name, id, want && !this.muted, this.placed(o || {})) : null; }
    placed(o) {
      if (!o || !o.cell) return o;
      const c = o.cell, a = SF.app; return Object.assign({}, o, { pos: { x: SF.sx(SF.unwrapNear(c.x, a.refX || 128)), y: SF.sy(c.z), z: SF.sz(SF.unwrapNear(c.y, a.refY || 128)) } });
    }
    // a key's own answer (studio only: the classic synth had none): 'target', 'same', 'none' for U
    cue(name) { if (this.studio && this.director && !this.muted) this.director.cue(name, SF.app); }
    updateEngine(throttleNorm, boosting, paused) {
      if (this.mode === 'off') return;
      if (!this.studio) { this.classic.updateEngine(throttleNorm, boosting, paused); return; }
      if (this.director && SF.app) this.director.frame(SF.app, throttleNorm || 0, !!boosting, !!paused);
    }
    playLaser(tier = 1) { if (this.studio) this.legacy('laser', tier); else if (this.mode !== 'off') this.classic.playLaser(tier); }
    playMissileLaunch() { if (this.studio) this.legacy('missile'); else if (this.mode !== 'off') this.classic.playMissileLaunch(); }
    playExplosion(distance, power = 1.0) { if (this.studio) this.legacy('explosion', distance, power); else if (this.mode !== 'off') this.classic.playExplosion(distance, power); }
    playScrape() { if (this.studio) this.legacy('scrape'); else if (this.mode !== 'off') this.classic.playScrape(); }
    playChime(high = false) { if (this.studio) this.legacy('chime', high); else if (this.mode !== 'off') this.classic.playChime(high); }
    legacy(name, a, b) { if (this.director && !this.muted) this.director.legacy(name, a, b); }
    // live switch (the console, the audition page)
    setMode(m) {
      if (MODES.indexOf(m) < 0) return this.mode;
      try { window.localStorage.setItem('sf.sound', m); } catch (e) { /* ignore */ }
      if (m === this.mode) return m;
      if (this.director) this.director.stopLoops();
      if (this.mixer) this.mixer.setMuted(true);
      if (this.classic.unlocked && this.classic.engineGain) this.classic.engineGain.gain.setTargetAtTime(0, this.classic.ctx.currentTime, 0.05);
      this.mode = m; this.unlocked = false;
      if (m === 'studio' && this.mixer) { this.mixer.setMuted(this.muted); this.unlocked = true; }
      else this.unlock();
      return m;
    }
    api() {
      const self = this;
      return {
        get mode() { return self.studio ? 'studio' : self.mode; },
        setMode: (m) => self.setMode(m),
        volume: (db) => { self.volumeDb = db; if (self.mixer) self.mixer.setVolume(self.masterDb()); return db; },
        play: (id, o) => (self.mixer ? self.mixer.play(id, o) : null),
        voices: () => (self.mixer ? self.mixer.count() : 0),
        stats: () => (self.bank ? Object.assign({ mode: self.mode, failed: self.failReason || null, voices: self.mixer.count(), ready: self.bank.ids().filter((i) => self.bank.ready(i)).length, ids: self.bank.ids().length }, self.bank.stats) : { mode: self.mode, failed: self.failReason || null }),
        engine: self,
      };
    }
  }

  // the first gesture in a menu never reaches sf_main's unlock (sf_frontend stops menu keys in its capture
  // handler); this one runs first, because this file loads first
  const early = () => { if (SF.app && SF.app.audio && SF.app.audio.unlock) SF.app.audio.unlock(); };
  window.addEventListener('keydown', early, true);
  window.addEventListener('pointerdown', early, true);

  // the sounds are asked for last: everything else of the page is there and has begun. They write themselves into window.SF_SFX. (The one-file version has them in place, without the template.)
  // The page's 'load' does not say when they are there: it waits for the scripts of the server and of extensions too.
  window.addEventListener('sf-ready', () => {
    const t = document.getElementById('sf-late'), c = t && t.content && t.content.cloneNode(true); if (!c) return;
    const files = [...c.querySelectorAll('script')]; let left = files.length; AudioEngine.waits = left > 0;
    for (const s of files) s.onload = s.onerror = () => { if (--left) return; AudioEngine.waits = false; window.dispatchEvent(new Event('sf-sounds')); };
    document.body.appendChild(c);
  });

  SF.AudioEngine = AudioEngine;
  SF.ClassicSynth = ClassicSynth;
})(window.SF = window.SF || {});
