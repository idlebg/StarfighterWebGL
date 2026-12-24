// sf_rumble.js — the gamepad's vibration (invented; block A). SF.controlOptions.rumble. A part of the page: SF.addPart, sf_core.js.
//   SF.Rumble  (no DOM) the two motors. A pad plays one effect at a time (a new one ends the old), so the small patterns are mixed here and
//              the strongest of what runs goes out once a tick, for a little longer than a tick
//   the part   what makes it shake: the answers to the pilot (app.events, sf_aim.js), his own shots, blasts near him, the docking bay
// Only a pad that is in use shakes: one that lies beside the keyboard stays quiet. View only: it reads the lists and writes nothing.
(function (root) {
  'use strict';
  const SF = root.SF, P24 = 16777216;
  // pieces of [from ms, to ms, heavy motor at the start, at the end, light motor at the start, at the end]. Told apart by the hand: the light
  // motor alone is what he does himself, the heavy one is what is done to him. Shots are barely there: they come many times a second
  const PATTERNS = {
    fire: [[0, 50, 0, 0, 0.12, 0.04]], beam: [[0, 60, 0, 0, 0.14, 0.14]], missile: [[0, 160, 0.3, 0, 0.25, 0.05]], bomb: [[0, 120, 0.35, 0, 0.1, 0]],
    hit: [[0, 45, 0, 0, 0.28, 0.08]], kill: [[0, 140, 0.25, 0, 0.55, 0.1]], killBig: [[0, 140, 0.9, 0.7, 0.7, 0.3], [140, 560, 0.7, 0, 0.3, 0]],
    laser: [[0, 90, 0.55, 0.3, 0.8, 0.3], [90, 210, 0.3, 0, 0.3, 0]], struck: [[0, 140, 1, 0.7, 1, 0.5], [140, 480, 0.7, 0, 0.4, 0]], crash: [[0, 110, 0.95, 0.5, 0.3, 0.2], [110, 320, 0.5, 0, 0.15, 0]],
    near: [[0, 70, 0, 0, 0.34, 0.05]], rush: [[0, 90, 0.05, 0.2, 0.2, 0.5], [90, 200, 0.2, 0, 0.5, 0]], lost: [[0, 50, 0, 0, 0.2, 0.05], [100, 150, 0, 0, 0.14, 0]],
    blast: [[0, 90, 0.7, 0.45, 0.35, 0.15], [90, 330, 0.45, 0, 0.15, 0]], big: [[0, 160, 1, 0.8, 0.6, 0.3], [160, 900, 0.8, 0, 0.3, 0]], dead: [[0, 200, 1, 1, 1, 0.8], [200, 1100, 1, 0, 0.6, 0]],
    dock: [[0, 90, 0.45, 0.2, 0, 0], [190, 310, 0.75, 0, 0.2, 0]], launch: [[0, 400, 0.08, 0.5, 0.1, 0.3], [400, 620, 0.5, 0, 0.3, 0]],
    pick: [[0, 40, 0, 0, 0.2, 0.05]], level: [[0, 60, 0, 0, 0.3, 0.1], [110, 170, 0, 0, 0.4, 0.1], [220, 330, 0.2, 0, 0.5, 0]],
  };
  const GAP = { fire: 70, hit: 110, near: 90, blast: 80, laser: 50, pick: 120 }, HOLD = 100;      // ms: no sooner again; how long one effect is asked for

  class Rumble {
    constructor() { this.run = []; this.last = {}; this.on = false; this.sent = null; }
    // k: how strong, 0..1
    play(id, k, now) {
      const P = PATTERNS[id]; if (!P || !(k > 0.03)) return false; if (GAP[id] && now - (this.last[id] == null ? -1e9 : this.last[id]) < GAP[id]) return false;
      this.last[id] = now; this.run.push({ P, k: Math.min(1, k), t0: now, end: now + P[P.length - 1][1] }); if (this.run.length > 24) this.run.shift(); return true;
    }
    // what both motors do at a time: the strongest of all, never their sum (many small ones stay small)
    at(now) {
      let s = 0, w = 0; for (let i = this.run.length - 1; i >= 0; i--) { const r = this.run[i]; if (now >= r.end) { this.run.splice(i, 1); continue; } const t = now - r.t0; for (const p of r.P) if (t >= p[0] && t < p[1]) { const f = (t - p[0]) / (p[1] - p[0]); s = Math.max(s, r.k * (p[2] + (p[3] - p[2]) * f)); w = Math.max(w, r.k * (p[4] + (p[5] - p[4]) * f)); } } return [s, w];
    }
    // once a tick. A pad without motors, or a browser that knows none, is left alone
    send(pad, now) {
      const [s, w] = this.at(now), m = pad && pad.vibrationActuator, h = pad && pad.hapticActuators && pad.hapticActuators[0], quiet = s < 0.02 && w < 0.02; if (quiet) { this.rest(pad); return; }
      const S = this.sent; if (S && now - S.t < HOLD * 0.55 && Math.abs(S.s - s) < 0.05 && Math.abs(S.w - w) < 0.05) return; this.sent = { t: now, s, w }; this.on = true;
      try { if (m && m.playEffect) { const r = m.playEffect('dual-rumble', { startDelay: 0, duration: HOLD, strongMagnitude: s, weakMagnitude: w }); if (r && r.catch) r.catch(() => {}); } else if (h && h.pulse) h.pulse(Math.min(1, Math.max(s, w * 0.6)), HOLD); } catch (e) { /* it cannot */ }
    }
    stop(pad) { this.run.length = 0; this.rest(pad); }
    // the motors stand still, also in the pause inside a pattern
    rest(pad) {
      this.sent = null; if (!this.on) return; this.on = false; const m = pad && pad.vibrationActuator;
      try { if (m && m.reset) { const r = m.reset(); if (r && r.catch) r.catch(() => {}); } else if (m && m.playEffect) { const r = m.playEffect('dual-rumble', { startDelay: 0, duration: 1, strongMagnitude: 0, weakMagnitude: 0 }); if (r && r.catch) r.catch(() => {}); } } catch (e) { /* it cannot */ }
    }
  }
  Rumble.PATTERNS = PATTERNS; SF.Rumble = Rumble;

  const R = new Rumble(); let used = 0;
  // the pad that flies: the one SF.pollGamepad reads (sf_controls.js)
  function thePad() { const nav = root.navigator, list = nav && nav.getGamepads ? nav.getGamepads() : null; if (list) for (const q of list) if (q && q.connected && q.mapping === 'standard') return q; return null; }
  const busy = (g) => { for (const b of g.buttons || []) if (b && b.value > 0.3) return true; for (const a of g.axes || []) if (Math.abs(a) > 0.25) return true; return false; };

  if (SF.addPart) SF.addPart({
    id: 'rumble', start() { R.stop(thePad()); used = 0; }, stop() { R.stop(thePad()); }, end() { R.stop(thePad()); },
    tick(app) {
      const pad = SF.controlOptions && SF.controlOptions.rumble ? thePad() : null; if (!pad) { R.run.length = 0; return; } used = busy(pad) ? 250 : used - 1; if (used <= 0) { R.stop(pad); return; }      // (10 s after the last touch)
      const g = app.game, t = (root.performance || Date).now(), W = SF.WEAPON, sh = app.ship, away = (x, y, z) => Math.hypot(SF.wrapDelta(x - sh.x), SF.wrapDelta(y - sh.y), z - sh.z), far = (e) => away((e.x >>> 0) / P24, (e.y >>> 0) / P24, e.z / P24), blast = (id, e, reach) => { const d = far(e); if (d < reach) R.play(id, 1 - d / reach, t); };
      for (const e of sh.events) if (e.type === 'fire') R.play(e.shots ? 'fire' : e.weapon === W.MEGA_BOMB || e.weapon === W.MINE ? 'bomb' : 'missile', 1, t);
      if (g.combat.beamOn && g.combat.beamOn()) R.play('beam', 1, t);
      if (app.events && app.events.at === g.ticks) for (const e of app.events) {
        if (e.t === 'hit') R.play('hit', 0.5 + 0.5 * e.power, t); else if (e.t === 'kill') R.play(e.big ? 'killBig' : 'kill', e.chain ? 0.4 : 1, t);
        else if (e.t === 'hurt') R.play(e.by === 'laser' ? 'laser' : e.by === 'missile' ? 'struck' : 'crash', 0.3 + 0.7 * e.power, t);
        else if (e.t === 'near') R.play(e.missile ? 'rush' : 'near', 0.35 + 0.65 * e.power, t); else if (e.t === 'pickup') R.play('pick', 1, t); else if (e.t === 'level' || e.t === 'award') R.play('level', e.t === 'level' ? 1 : 0.6, t); else if (e.t === 'lost') R.play('lost', 1, t);
      }
      for (const e of g.destr.events) if (e.type === 'explode') blast(e.size >= 6 ? 'big' : 'blast', e, 8 + 1.6 * e.size);
      if (g.fighters) for (const e of g.fighters.events) if (e.type === 'death') blast('blast', e, 11);
      for (const e of g.arsenal.events) if (e.type === 'impact') blast(e.e.type === SF.WEAPON_TYPE.MEGA_BOMB || e.e.type === SF.WEAPON_TYPE.MINE ? 'big' : 'blast', e.e, e.e.type === SF.WEAPON_TYPE.MEGA_BOMB ? 28 : 10);
      for (const e of g.combat.events) if (e.type === 'weaponDie' && e.mega) blast('big', e.e, 45); else if (e.type === 'playerDestroyed') R.play('dead', 1, t);
      if (g.mm) for (const e of g.mm.events) if (e.type === 'craftDestroyed') blast('blast', e, 13); else if (e.type === 'bigShipDestroyed') blast('big', e, 70); else if (e.type === 'dock') { if (e.state === 'fixed') R.play('dock', 1, t); else if (e.state === 'exit') R.play('launch', 1, t); }
      R.send(pad, t);
    },
  });
  SF.rumble = R;
})(typeof window !== 'undefined' ? window : globalThis);
