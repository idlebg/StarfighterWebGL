// tools/soak.js — does anything grow that should not? Twenty-one changes of the map (three rounds) (planets, space, missions, back to the title), then an hour of the endless battle
// flown in fast motion, in the real page on the graphics card. After each step: what the page keeps on the card (shapes, textures, shaders) and in memory.
//
//   node tools/soak.js [--maps 21] [--battle 60] [--q high] [--size 1280x720] [--preset D/2|D/1]        --battle: minutes of the game's time
//   ends with 1 when the numbers of the last third grow, or when the page reported an error
'use strict';
const path = require('path'), { open } = require('./page_driver.js'), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const MAPS = +arg('maps', 21), MIN = +arg('battle', 60), Q = arg('q', 'high'), SIZE = arg('size', '1280x720').split('x').map(Number), PRESET = arg('preset', 'D/2');

(async () => {
  const p = await open('', { file: true, root: path.join(__dirname, '..'), size: SIZE, storage: { 'idleStarF.options': JSON.stringify({ quality: Q }) } }); let bad = 0;
  await p.until('!!(window.SF && SF.app && SF.app.world && !SF.app.loading)', 60000); await p.send('HeapProfiler.enable');
  await p.eval('SF.app.holdRes = true, SF.app.resScale = 1');      // the resolution stays: on a busy computer it changes by itself, and every pass then keeps one spare set of lists for the other size (once, not more: no growth)
  const look = async (name) => {
    await p.wait(500); await p.send('HeapProfiler.collectGarbage'); const used = (await p.send('Runtime.getHeapUsage')).usedSize / 1048576;
    const o = JSON.parse(await p.eval("(() => { const i = SF.app.renderer.info; return JSON.stringify({ geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs.length, kids: (() => { let n = 0; SF.app.scene.traverse(() => n++); return n; })() }); })()")); o.heap = +used.toFixed(1);
    console.log(name.padEnd(34), String(o.geo).padStart(6), String(o.tex).padStart(6), String(o.prog).padStart(6), String(o.heap).padStart(8), String(o.kids).padStart(7)); return o;
  };
  console.log(''.padEnd(34), 'shapes   tex  shaders heap MB  things'); const title = await look('title');
  // ---- changes of the map: the same round of worlds again and again, so that a second visit can be compared with the first
  const ring = JSON.parse(await p.eval("JSON.stringify((SF.allMaps ? SF.allMaps() : SF_MAP_INDEX).map((m) => m.name))")), pick = [0, 0.15, 0.32, 0.5, 0.72, 0.93, 1].map((k) => ring[Math.min(ring.length - 1, Math.floor(k * ring.length))]);
  const first = new Map();
  for (let i = 0; i < MAPS; i++) {
    const m = pick[i % pick.length]; await p.eval("SF.app.front.h.startFree('" + m + "'), 1"); await p.until("!SF.app.loading && SF.app.world.name === '" + m + "' && SF.app.loop.ticks > 4", 60000); await p.hold(['ShiftLeft', 'KeyW'], 900); await p.press('Space', 300);
    const o = await look((i + 1) + ' ' + m), a = first.get(m); if (i >= pick.length && !a) first.set(m, o); else if (a) { if (o.geo > a.geo * 1.05 + 30 || o.tex > a.tex + 12 || o.heap > a.heap * 1.15 + 15) { bad++; console.log('   GROWS: a round before it had', JSON.stringify(a)); } }      // (the first round fills what the page keeps)
  }
  // ---- the endless battle in fast motion: the simulation steps as often as the page can bear, the picture is drawn all the time
  if (MIN > 0) {
    await p.eval("SF.startBattle(SF.battleConfig({ preset: '" + PRESET + "', rule: 'endless' }), { observe: true }), 1"); await p.until("!SF.app.loading && !!SF.app.game.mm", 60000); await p.wait(1500); const rows = [await look('battle ' + PRESET + ', start')], T0 = Date.now();
    await p.eval("(() => { const a = SF.app; window.__n = 0; window.__run = setInterval(() => { if (a.loading || a.front.isOpen) return; const t = performance.now(); while (performance.now() - t < 11 && window.__n < window.__to) { a.api.tick(); window.__n++; } }, 16); window.__to = 0; return 1; })()");
    for (let m = 1; m <= 6; m++) { await p.eval('window.__to = ' + Math.round(MIN * 60 * 25 * m / 6) + ', 1'); await p.until('window.__n >= window.__to', 400000); rows.push(await look('  after ' + Math.round(MIN * m / 6) + ' minutes')); }
    await p.eval('clearInterval(window.__run), 1'); const a = rows[3], b = rows[6]; if (b.geo > a.geo * 1.08 + 30 || b.tex > a.tex + 12 || b.heap > a.heap * 1.3 + 25 || b.kids > a.kids * 1.15 + 50) { bad++; console.log('   GROWS in the second half of the battle'); }
    console.log(MIN + ' minutes of battle in ' + Math.round((Date.now() - T0) / 1000) + ' s, ' + await p.eval("JSON.stringify({ waves: SF.app.battle && SF.app.battle.wave, ships: SF.app.game.mm.entries.filter((e) => e && e.alive).length })"));
  }
  if (p.errors.length) { bad++; console.log('ERRORS', JSON.stringify(p.errors.slice(0, 4)).slice(0, 900)); }
  await p.close(); console.log(bad ? 'soak: ' + bad + ' things to look at' : 'soak: nothing grows'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
