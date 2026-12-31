// tools/frame_times.js — what a picture costs, printed as a table: scenes x sizes x qualities, average / 99 % in milliseconds with the graphics card
// drained after every picture (SF.debug.bench). It takes the card for itself (gpu_turn.js), so the numbers hold while others work. Two hundred pictures
// first (the card starts at a low clock, the browser has not compiled the page's code yet: that alone was 1 to 1.5 ms), then the middle of five rounds.
//
//   node tools/frame_times.js                                             the standard scenes at 2560x1440 on HIGH and ULTRA
//   node tools/frame_times.js --q low,high,ultra --size 1920x1080,2560x1440,3840x2160
//   node tools/frame_times.js --root .claude/worktrees/before             another copy of the game (before / after)
//   node tools/frame_times.js --at "?scene=look-fighters" --passes         one place, and the cost of each stage
//   --ratio 1.5  that many pixels to a point instead of as many as the level draws at most (a phone begins LOW with one and a half)
//   --cold     a fresh browser for every page; without it the shaders of the last run are used again (nothing else is: the page's memory is emptied first)
'use strict';
const PHONE = process.argv.includes('--phone'), path = require('path'), os = require('os'), { open, copyOf } = require('./page_driver.js'), a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
// the academy from behind, the biggest battle, a mission in the cockpit, low over water, eight fighters close up
const SCENES = { academy: '?map=ACADEMY1_M_09M_09', battle: '?battle=own&map=ACADEMY1_M_09M_09&f=12,0,2&e=12,0,2&rule=endless&seed=7', cockpit: '?mission=T/3&cam=cockpit&look=glass', islands: '?map=EARTH1_E_11E_11', fighters: '?scene=look-fighters' };
(async () => {
  const at = get('at'), names = at ? { place: at } : SCENES, sizes = PHONE ? ['844x390'] : get('size', '2560x1440').split(','), qs = get('q', 'high,ultra').split(','), n = +get('n', 120), root = get('root', '') && copyOf(get('root')), only = get('scenes');
  console.log('place'.padEnd(10) + 'quality '.padEnd(9) + sizes.map((s) => s.padStart(16)).join('') + '    calls  ktris');
  for (const k in names) {
    if (only && !only.split(',').includes(k)) continue;
    for (const q of qs) {
      let row = k.padEnd(10) + q.padEnd(9), last = null;
      for (const s of sizes) {
        const p = await open(names[k] + '&quality=' + q, Object.assign({ size: s.split('x').map(Number), alone: true, file: true }, a.includes('--cold') ? {} : { profile: path.join(os.tmpdir(), 'sf_times_profile'), before: 'try { localStorage.clear(); } catch (e) { /* a page without memory */ }' }, root ? { root } : {}));
        try {
          await p.ready(); if (/scene=/.test(names[k])) await p.until('/SCENE DONE/.test(document.title)', 60000); await p.wait(2500);
          last = await p.eval('(()=>{const A=SF.app;A.sceneRunning=true;A.resScale=1;if('+(+get('ratio',0)||0)+')SF.gfx.ratio=()=>'+(+get('ratio',0)||0)+';A.renderer.setPixelRatio(SF.gfx.ratio?SF.gfx.ratio(SF.gfx.quality.id):Math.min(SF.gfx.quality.dpr,devicePixelRatio||1));dispatchEvent(new Event("resize"));return SF.debug.bench(100)})()'); await p.eval('SF.debug.bench(100)');
          const R = []; for (let i = 0; i < 5; i++) R.push(await p.eval('SF.debug.bench(' + Math.max(24, Math.round(n / 3)) + ')')); R.sort((x, y) => x.avg - y.avg); last = R[2]; last.p99 = R.map((r) => r.p99).sort((x, y) => x - y)[2]; if (a.includes('--passes')) last.passes = (await p.eval('SF.debug.bench(' + n + ',true)')).passes; row += (last.avg.toFixed(1) + ' / ' + last.p99.toFixed(1)).padStart(16);
          if (last.size[0] !== +s.split('x')[0]) row += '(' + last.size.join('x') + ')';
        } catch (e) { row += ('failed: ' + String(e.message).slice(0, 60)).padStart(16); } finally { await p.close(); }
      }
      console.log(row + (last ? String(last.calls).padStart(9) + String(last.ktris).padStart(7) + (last.passes ? '  ' + JSON.stringify(last.passes) : '') : ''));
    }
  }
})();
