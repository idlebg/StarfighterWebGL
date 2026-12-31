// sf_ladder.js — what gives way when a picture takes too long, and comes back when there is room (LOW and HIGH; ULTRA keeps every point, whatever it costs: who chose it wants the picture).
// Hardware is not three kinds. Each level is a ladder: one goes down it step by step, first what one sees least (how often the clouds are looked at anew, the size of the shadows, how far plants
// stand), the number of points last, and the last pass enlarges a smaller picture sharply (sf_post.js), under a display that keeps its full size. When there is time left it goes up again.
//   gfx.ease                  what the passes read: scale (points in each direction), clouds (a new look every so many pictures), shadow, plants, haze, ao, blur, mirror, msaa (shares of the whole)
//   gfx.ratio(id)             how many pixels a level draws to a point of this screen at most
//   new SF.Ladder(id, o)      pure, tests/ladder_test.js: feed({ dt, gpu, js }) once a picture (ms between two pictures, the card's own ms or 0, the page's work) -> true when the step or the rate changed
//     .at the step, .half: draw every second picture only (thirty even pictures are better than fifty that jump)
// How it judges: with the card's own clock where the browser has it (Chrome, Edge). Without it (Safari, Firefox) by the pace of the pictures: late ones say "down"; whether there is room for more
// nobody can know, so it tries a step up after a while, and when that was too much it waits twice as long before the next try.
(function (root) {
  'use strict';
  const SF = root.SF;
  // each step keeps what the one above gave up. cost: what is left of the card's time (measured on an Intel UHD 770)
  const STEPS = {
    low: [{ cost: 1 }, { clouds: 2, shadow: 0.5, plants: 0.75, cost: 0.93 }, { scale: 0.87, cost: 0.75 }, { scale: 0.76, cost: 0.60 }, { scale: 0.66, cost: 0.48 }, { scale: 0.57, cost: 0.39 }, { scale: 0.5, cost: 0.33 }],
    high: [{ cost: 1 }, { blur: 0, haze: 0.6, mirror: 0.7, cost: 0.90 }, { shadow: 0.5, ao: 0.6, plants: 0.75, clouds: 2, cost: 0.82 }, { msaa: 0.5, cost: 0.75 }, { scale: 0.87, cost: 0.60 }, { scale: 0.76, cost: 0.48 }, { scale: 0.66, cost: 0.38 }, { scale: 0.58, cost: 0.31 }],
    ultra: [{ cost: 1 }],
  };
  const ALL = { scale: 1, clouds: 1, shadow: 1, plants: 1, haze: 1, ao: 1, blur: 1, mirror: 1, msaa: 1 }, TICK = 1000 / 60, POINTS = 2.15e6;
  SF.LADDER = STEPS;
  class Ladder {
    constructor(id, o) { this.id = id; this.L = STEPS[id] || STEPS.ultra; this.at = Math.min(this.L.length - 1, (o && o.at) || 0); this.half = false; this.clear(); this.wait = 9000; this.tried = 0; this.t = 0; this.since = 0; this.from = null; this.screen = 0; }
    clear() { this.D = []; this.G = []; this.n = 0; }
    get ease() { const e = Object.assign({}, ALL); for (let i = 0; i <= this.at; i++) Object.assign(e, this.L[i]); return e; }
    cost(i) { return this.L[i].cost; }
    _go(to, half) { const up = to < this.at || (this.half && half === false); this.tried = up && !this.G.length ? this.t : 0; this.at = Math.max(0, Math.min(this.L.length - 1, to)); if (half !== undefined) this.half = half; this.since = this.t; this.clear(); return true; }
    // dt: ms since the last picture on the screen; gpu: what the card took for one (0: nobody knows); js: the page's own work for one
    feed(f) {
      if (!(f.dt > 0) || f.dt > 240 || this.L.length < 2) return false; this.t += f.dt; const D = this.D, G = this.G; D.push(f.dt); if (D.length > 120) D.shift(); if (f.gpu > 0) { G.push(f.gpu); if (G.length > 40) G.shift(); }
      if (this.t - this.since < 2500 || ++this.n % 15) return false; const mid = (l, k) => l.slice().sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * k))];
      // the picture has this long: a sixtieth of a second, also on a screen that could show more; a slower screen or a phone that saves power sets its own pace
      const want = Math.max(TICK * (this.half ? 2 : 1), this.screen), pace = mid(D, 0.5), end = this.L.length - 1, long = this.t - this.since, own = Math.max(0, f.js || 0);
      if (G.length > 5) {      // the card's clock
        const ms = mid(G, 0.6), room = want - 3.6;
        if (ms > room) { if (this.at < end) { let to = this.at + 1; while (to < end && ms / this.cost(this.at) * this.cost(to) > room * 0.94) to++; return this._go(to); } if (!this.half && long > 5000) return this._go(this.at, true); return false; }
        if (own + ms * 0.1 > want * 1.12 && !this.half && pace > TICK * 1.25 && long > 6000) return this._go(this.at, true);      // the processor is what is slow: an even half rate
        if (this.at > 0 && long > 4000 && ms / this.cost(this.at) * this.cost(this.at - 1) < room * 0.88) return this._go(this.at - 1);
        if (this.half && this.at === 0 && long > 20000 && ms < (TICK - 3.6) * 0.7 && own < TICK * 0.6) return this._go(0, false); return false;
      }
      // the pace alone
      const late = D.filter((x) => x > want * 1.35).length / D.length, slow = late > 0.30 && pace > want * 1.08;
      if (slow) {
        if (this.tried && this.t - this.tried < 12000) this.wait = Math.min(240000, this.wait * 2);      // that step up was one too many
        if (!this.from) this.from = { at: this.at, pace };
        if (this.at < end && !(own > want * 0.85)) return this._go(this.at + (pace > want * 1.8 ? 2 : 1));
        // a third of the work and not a bit quicker: it is not the card. The screen itself shows no more (a phone that saves power): then all of it back, and that is the pace
        if (this.at === end && this.from.at < end - 2 && Math.abs(pace - this.from.pace) < this.from.pace * 0.07 && !this.half) { const a = this.from.at; this.screen = pace; this.from = null; return this._go(a); }
        if (!this.half && long > 4000) return this._go(this.at, true); return false;
      }
      this.from = null;
      if (late < 0.06 && long > this.wait) { if (this.at > 0) return this._go(this.at - 1); if (this.half && long > Math.max(60000, this.wait) && own < TICK * 0.6) return this._go(0, false); }
      return false;
    }
  }
  SF.Ladder = Ladder;

  // ---- in the page
  const gfx = SF.gfx; if (!gfx || !gfx.presets) return;
  // LOW draws a pixel for every point of a desktop's screen; a phone's small window gets more, up to two each way, as long as the whole picture stays within the points of a 1920 x 1080 screen
  gfx.ratio = (id) => { const Q = gfx.presets[id] || gfx.quality, d = root.devicePixelRatio || 1; if (Q.id !== 'low') return Math.min(Q.dpr, d); const n = Math.max(1, (root.innerWidth || 1) * (root.innerHeight || 1)); return Math.max(Math.min(1, d), Math.min(2, d, Math.sqrt(POINTS / n))); };
  let touch = null; const glass = () => { if (touch === null) try { touch = !!(root.matchMedia && root.matchMedia('(pointer: coarse)').matches); } catch (e) { touch = false; } return touch; };
  let L = null, odd = 0, owed = 0, owedReal = 0, seen = 0, rested = 0;
  const on = gfx.ladder = {
    get now() { return L; },
    // a new quality, or the page wants everything at once (a bench, a photo): the top step; on glass LOW begins in the middle, a phone nobody knows yet
    reset(id, full) { L = new Ladder(id, { at: !full && id === 'low' && glass() && gfx.ratio('low') > 1.3 ? 3 : 0 }); rested = 0; gfx.setEase(L.ease); return L; },
    // once a picture, from the page's loop. -> true: the size of the picture is another one now
    step(app, realMs) {
      const id = gfx.quality.id; if (!L || L.id !== id) { this.reset(id); return true; }
      if (app.loading || app.translating || app.sceneRunning || app.freeze || app.holdRes || app.photo || (root.document && root.document.hidden)) { rested = 0; L.clear(); return false; } if (rested < 2500) { rested += Math.min(realMs, 250); return false; }      // (the first pictures of a world still build things)
      const t = gfx.timer; let gpu = 0; if (t.load > 1) return false; if (t.seen !== seen) { seen = t.seen; gpu = t.last; } const was = L.ease.scale; if (!L.feed({ dt: realMs, gpu, js: t.js })) return false; gfx.setEase(L.ease); return L.ease.scale !== was;
    },
    // is this one of the pictures that are left out? Its time goes to the next one
    // On glass never more than sixty: a phone's browser shows 120 while a finger moves and 60 when it does not, and what jumps between the two looks worse than either (and makes the phone hot)
    skip(ms, real) {
      if (owedReal + real < 14.4 && glass()) { owed += ms; owedReal += real; return null; }
      if (!L || !L.half) { const o = [ms + owed, real + owedReal]; owed = owedReal = 0; return o; } odd ^= 1; if (odd) { owed += ms; owedReal += real; return null; } const o = [ms + owed, real + owedReal]; owed = owedReal = 0; return o;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
