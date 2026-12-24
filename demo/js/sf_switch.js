// sf_switch.js — another picture quality in the middle of a flight, without a page that stands still (invented).
// Every new shader used to be translated when it was first drawn with, one after the other: measured in a fresh browser the page gave no answer for 16 s
// after a switch to LOW and for 71 s after one to ULTRA. Now they go to the browser together, as when a map is made (gfx.handOver), and the page looks
// how far it is: the last picture stays, the game waits as in a pause, the menu answers. Whoever chooses again meanwhile gets his last choice.
//
//   const S = new SF.QualitySwitch({ make, ready, hold, show, busy, wait, now });  S.go('ULTRA')      sf_main.js, setQuality
//   make()  builds what the new quality needs and hands its shaders over      ready()  how many of them are done, 0..1 (gfx.translated)
//   hold(on)  no picture and no game while it is true      show(text or '')      busy()  a map is being made: that one waits by itself
(function (root) {
  'use strict';
  const SF = root.SF = root.SF || {}, LONGEST = 90000, QUIET = 250;      // ms: then it goes on, ready or not; shorter than QUIET nothing is said
  class QualitySwitch {
    constructor(o) { this.o = Object.assign({ wait: (ms) => new Promise((r) => root.setTimeout(r, ms)), now: () => root.performance.now(), busy: () => false, show() {} }, o); this.turn = 0; }
    // true: this switch was brought to its end; false: a later one, or a new map, took over, or it was not ready after `most` ms (the browser goes on translating: the next time it is)
    async go(name, most) {
      const o = this.o, me = ++this.turn, t0 = o.now(); let done = true; if (o.busy()) return false; o.hold(true);
      try {
        await o.wait(0); if (me !== this.turn) return false;                    // (the menu draws its row first)
        o.make(); const k0 = Math.min(o.ready(), 0.999); let k = k0;
        while (k < 1 && me === this.turn && !o.busy() && o.now() - t0 < (most || LONGEST)) { if (o.now() - t0 > QUIET) o.show('GETTING ' + name + ' READY  \u00b7  ' + Math.floor(Math.max(0, (k - k0) / (1 - k0)) * 100) + ' %'); await o.wait(16); k = o.ready(); }
        if (most && k < 1) done = false;
      } finally { if (me === this.turn && !o.busy()) { o.show(''); o.hold(false); } }
      return done && me === this.turn;
    }
  }
  SF.QualitySwitch = QualitySwitch;
})(typeof window !== 'undefined' ? window : globalThis);
