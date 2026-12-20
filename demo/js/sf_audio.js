// sf_audio.js — procedural Web Audio synthesizer (engine drone, laser, missile, explosion, scrape, chime).
// from antigravity/src/audio.js, copied verbatim except SF.math.clamp -> SF.ag.clamp. Unlocks on the first
// key/mouse gesture. Wired to our ship events in sf_main.js. All of it is invented (the original uses AIFC samples).
(function (SF) {
  'use strict';

  class AudioEngine {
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

  SF.AudioEngine = AudioEngine;
})(window.SF = window.SF || {});
