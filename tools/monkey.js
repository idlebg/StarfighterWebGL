// tools/monkey.js — somebody who understands nothing plays: random keys, clicks on whatever the menus offer, the mouse, Esc, other sizes of the window,
// options, qualities, new missions in the middle of a fight. Four browsers side by side for a minute. What counts: no error in the page, nothing that
// stands still for good. The same --seed does the same things again.
//
//   node tools/monkey.js                      four browsers, 60 s each            --sec 60  --seed 1  --only 2 (one of them)  --q low|high
//   ends with 1 when a page reported an error or stopped answering; the last twenty things it did stand beside it
'use strict';
const { open } = require('./page_driver.js'), a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a.splice(i, 2)[1]; };
const SEC = +get('sec', 60), SEED = +get('seed', 1), ONLY = get('only', ''), Q = get('q', 'low');
const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ControlLeft', 'Space', 'KeyC', 'KeyV', 'KeyM', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyP', 'KeyJ', 'KeyZ', 'KeyX', 'KeyE', 'KeyQ', 'KeyF', 'KeyG', 'KeyB', 'KeyN', 'KeyK', 'KeyL', 'KeyO', 'KeyI', 'KeyH', 'Tab', 'Comma', 'Period', 'Enter', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Backspace', 'F2', 'F4'];
const START = ['', '?mission=T/7', '?mission=H/12', '?battle=D/2&rule=endless'], SIZES = [[1280, 720], [900, 500], [1600, 700], [640, 900], [1100, 620]];
async function one(n) {
  let s = SEED * 7919 + n * 104729; const R = () => ((s = (s * 48271) % 2147483647) / 2147483647), pick = (l) => l[Math.floor(R() * l.length)], did = [], tell = (x) => { did.push(x); if (did.length > 20) did.shift(); };
  const p = await open(START[n] + (START[n] ? '&' : '?') + 'quality=' + Q, { size: [1280, 720], file: true }); let stuck = 0, steps = 0; const t0 = Date.now();
  try {
    await p.until('!!(window.SF && SF.app && SF.app.world && !SF.app.loading)', 90000);
    const ask = (js, ms) => Promise.race([p.eval(js), p.wait(ms || 20000).then(() => { throw new Error('no answer for ' + (ms || 20000) / 1000 + ' s'); })]);
    while (Date.now() - t0 < SEC * 1000 + 90000 && steps < SEC * 4) {
      steps++; const r = R(); let what = '';
      if (r < 0.42) { const k = pick(KEYS), ms = R() < 0.5 ? 60 : 200 + R() * 700; what = 'key ' + k + ' ' + Math.round(ms); await p.hold([k], ms); }
      else if (r < 0.56) { what = 'mouse'; for (let i = 0; i < 4; i++) await p.move(Math.round((R() - 0.5) * 160), Math.round((R() - 0.5) * 120)); }
      else if (r < 0.62) { what = 'button'; await p.button(pick(['left', 'right', 'middle']), true); await p.wait(80 + R() * 300); for (const b of ['left', 'right', 'middle']) await p.button(b, false); }
      else if (r < 0.86) what = 'menu ' + await ask('(() => { const L = [...document.querySelectorAll("[data-act]")].filter((e) => e.offsetParent && !/^(https?:|link)/.test(e.dataset.act)); if (!L.length) return "none"; const e = L[Math.floor(' + R() + ' * L.length)]; const d = e.dataset.act; if (/reset|new.?career|erase/i.test(d) && ' + R() + ' < 0.7) return "left " + d; e.click(); return d; })()');
      else if (r < 0.90) { const z = pick(SIZES); what = 'size ' + z; await p.send('Emulation.setDeviceMetricsOverride', { width: z[0], height: z[1], deviceScaleFactor: 1, mobile: false }); }
      else if (r < 0.93) { what = 'blur'; await ask('window.dispatchEvent(new Event("blur")), document.dispatchEvent(new Event("visibilitychange")), 1'); }
      else if (r < 0.96) what = 'option ' + await ask('(() => { const q = [["gameplay", "modern"], ["gameplay", "classic"], ["gameplay", "original"], ["quality", "low"], ["quality", "high"]][Math.floor(' + R() + ' * 5)]; SF.app.api.setOption(q[0], q[1]); return q.join(" "); })()');
      else { const m = pick(['T/1', 'T/8', 'E/2', 'M/2', 'H/8', 'M/1']); what = 'mission ' + m; await ask('SF.app.front.h.startMission("' + m + '"), 1'); }
      tell(what); if (steps % 8 === 0) await ask('1'); await p.wait(40 + R() * 160);
    }
    await p.wait(1000); const t1 = await ask('SF.app.loop.frames || performance.now()'); await p.wait(700); const t2 = await ask('SF.app.loop.frames || performance.now()'); if (!(t2 > t1)) stuck = 1;
    const bad = JSON.parse(await ask('JSON.stringify([Object.entries(SF.partErrors || {}).map((e) => e.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")), SF.gfx.quality.id, SF.app.front && SF.app.front.screen, SF.app.session])'));
    const err = p.errors.concat(bad[0].map((x) => 'part: ' + JSON.stringify(x))); console.log((err.length || stuck ? 'BAD ' : 'ok  ') + n + ' (' + (START[n] || 'title') + '): ' + steps + ' things in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s, ends at ' + JSON.stringify(bad.slice(1)));
    if (err.length || stuck) { console.log('  ' + [...new Set(err.map((e) => e.slice(0, 700)))].slice(0, 4).join('\n  ') + (stuck ? '\n  the page stands still' : '') + '\n  last: ' + did.join(' | ')); return 1; } return 0;
  } catch (e) { const at = /no answer/.test(e.message) ? '\n  it is in: ' + ((await p.stack(20000)).join(' < ') || 'a call it does not come out of') : ''; console.log('BAD ' + n + ': ' + String(e.message).slice(0, 300) + at + '\n  ' + p.errors.slice(0, 3).map((x) => x.slice(0, 500)).join('\n  ') + '\n  last: ' + did.join(' | ')); return 1; } finally { await p.close(); }
}
(async () => { const L = ONLY === '' ? [0, 1, 2, 3] : [+ONLY], r = await Promise.all(L.map(one)); process.exitCode = r.some((x) => x) ? 1 : 0; console.log('monkey, seed ' + SEED + ': ' + (process.exitCode ? 'faults found' : 'nothing broke')); setTimeout(() => process.exit(), 500); })();
