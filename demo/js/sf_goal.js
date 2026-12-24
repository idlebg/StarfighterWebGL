// sf_goal.js — the words of a mission on the display (view only; block E): what a big ship is called, what is still to be done, how the ships stand
// that must live, and what a dead scanner means. Reads the simulation and changes nothing; no DOM, no SF.rng.
//   SF.bigName(e)          'MOTHERSHIP', 'CRUISER', and in space 'STATION', or 'LAB': a station of ours that must live
//   SF.goalShips(items)    { text, more }: 'DESTROY THE STATION AND 8 SATELLITES'; from three kinds on they stand in `more`
//   SF.goalWards(M)        'LABS  62%  88%  31%', or '': the ships that must live. A mothership only once she is hunted or hurt
//   SF.goalWhom(M)         'THE LABS', 'THE MOTHERSHIP': whom the order to protect means in this mission (sf_orders.js)
//   SF.wardText(e)         what stands over one of them: 'LAB  62%', 'PROTECT  80%'
//   SF.goalJammer(M)       '6A': the field of the map where the jammer stands, or '' (none, or it is down)
//   SF.goalScanner(M)      'SCANNER JAMMED: FIND THE JAMMER', or, where nothing on the map can bring it back (M/5): 'SCANNER DEAD'
(function (root) {
  'use strict';
  const SF = root.SF, SEP = '  \u00b7  ';
  const MUST = (e) => e.sdb.kill === 1 || e.sdb.kill === 4, WARD = (e) => e.sdb.kill === 2 || e.sdb.kill === 3;      // SF.KILL_MUSTDIE, _MUSTSTOPFLIGHT; _MUSTSURVIVE, _MUSTSURVIVEFLIGHT

  // the record 34 of the set SPACE is a space station; on a planet 34 is a cruiser. The record itself carries no name
  SF.isStation = function (e) { const G = root.SF_GFXDATA && root.SF_GFXDATA.SPACE; return !!(e && e.type === 34 && G && e.rec && e.rec === G.ships['34']); };
  SF.bigName = function (e) { return !e ? 'CRUISER' : e.type === 33 ? 'MOTHERSHIP' : !SF.isStation(e) ? 'CRUISER' : e.sdb && e.sdb.side === 1 && WARD(e) ? 'LAB' : 'STATION'; };

  const ORDER = ['STATION', 'CRUISER', 'MOTHERSHIP', 'SATELLITE', 'CARRIER', 'TANK', 'FIGHTER'];
  const nameOf = (e) => (e.kind === 'big' ? SF.bigName(e) : e.kind === 'sat' ? 'SATELLITE' : e.kind === 'car' ? (e.type === 112 ? 'CARRIER' : 'TANK') : 'FIGHTER');
  SF.goalShips = function (items) {
    const n = {}; let others = false; for (const e of items) { if (!e.alive || !e.sdb) continue; if (MUST(e)) { const k = nameOf(e); n[k] = (n[k] || 0) + 1; } else if (e.kind === 'fighter' && e.sdb.side === 0) others = true; }
    const k = ORDER.filter((q) => n[q]), kind = (q) => (q === 'FIGHTER' && others ? 'MARKED FIGHTER' : q), some = (q) => (n[q] > 1 ? n[q] + ' ' + kind(q) + 'S' : 'THE ' + kind(q));
    if (!k.length) return { text: 'DESTROY THE MISSION SHIPS', more: '' };
    if (k.length === 1) return { text: 'DESTROY THE ' + (k[0] === 'FIGHTER' ? (others ? 'MARKED ' : 'ENEMY ') : '') + k[0] + (n[k[0]] > 1 ? 'S' : ''), more: '' };
    if (k.length === 2) return { text: 'DESTROY ' + some(k[0]) + ' AND ' + some(k[1]), more: '' };
    return { text: 'DESTROY THE MARKED SHIPS', more: k.map((q) => some(q).replace(/^THE /, '')).join(SEP) };
  };

  // ---- the ships whose loss ends the mission
  const share = (e) => Math.max(0, Math.min(1, e.shields / Math.max(1, e.perf.shields << 5))), pct = (e) => Math.max(1, Math.round(share(e) * 100)) + '%', HURT = 0.97;
  SF.goalWards = function (M) {
    const w = M.entries.filter((e) => e && e.alive && e.sdb && e.sdb.side === 1 && WARD(e)); if (!w.length) return '';
    const hurt = w.some((e) => share(e) < HURT), hunted = M.entries.some((e) => e && e.alive && e.sdb && e.sdb.side === 0 && e.sdb.mode === 0 && w.indexOf(e.sdb.command) >= 0); if (!hurt && !hunted && !w.some((e) => e.type !== 33)) return '';
    const kind = (e) => (e.kind === 'big' ? SF.bigName(e) : 'PILOT'), out = [];
    for (const k of ['LAB', 'STATION', 'CRUISER', 'MOTHERSHIP', 'PILOT']) {
      const l = w.filter((e) => kind(e) === k), many = l.length > 1; if (!l.length) continue; const name = (k === 'PILOT' ? 'OUR ' : '') + k + (many ? 'S' : '');
      if (!l.some((e) => share(e) < HURT)) { if (hunted || k !== 'MOTHERSHIP') out.push('PROTECT ' + (k === 'PILOT' ? '' : 'THE ') + name); } else if (l.length > 4) out.push(name + ': THE WEAKEST HAS ' + pct(l.reduce((a, b) => (share(b) < share(a) ? b : a)))); else out.push(name + '  ' + l.map(pct).join('  '));
    }
    return out.join(SEP);
  };
  // (as sf_wing.js picks them: the big ones that must live, then the others, then any mothership)
  SF.goalWhom = function (M) {
    const w = M ? M.entries.filter((e) => e && e.alive && e.sdb && e.sdb.side === 1 && WARD(e)) : []; for (const k of ['LAB', 'STATION', 'CRUISER', 'MOTHERSHIP']) { const n = w.filter((e) => e.kind === 'big' && SF.bigName(e) === k).length; if (n) return 'THE ' + k + (n > 1 ? 'S' : ''); }
    return w.length ? w.length > 1 ? 'OUR PILOTS' : 'OUR PILOT' : 'THE MOTHERSHIP';
  };
  SF.wardText = function (e) { const lab = e && e.kind === 'big' && SF.bigName(e) === 'LAB', s = e && e.perf && e.perf.shields ? share(e) : 1; return (lab ? 'LAB' : 'PROTECT') + (s < HURT ? '  ' + pct(e) : ''); };

  // (the briefing names the field; in the air nothing but this tells one where to fly while the scanner is dead)
  SF.goalJammer = function (M) { const g = M && M.data.ground.find((q) => q[2] === SF.GROUND.OBJECTJAMSCANNER); return g && SF.UI && SF.UI.sectorOf ? SF.UI.sectorOf(g[0], g[1]) : ''; };
  SF.goalScanner = function (M) { return M.data.ground.some((g) => g[2] === SF.GROUND.OBJECTJAMSCANNER) ? 'SCANNER JAMMED: FIND THE JAMMER' : 'SCANNER DEAD'; };
  // for the display: d.jammer, the field, while the scanner is jammed
  let who = null, at = ''; if (SF.addPart) SF.addPart({ id: 'goal', data(app, d) { const M = app.game && app.game.mm, bust = !!M && M.scannerBust === 1; if (bust && M !== who) { who = M; at = SF.goalJammer(M); } d.jammer = bust ? at : ''; } });
})(typeof window !== 'undefined' ? window : globalThis);
