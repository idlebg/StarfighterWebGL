// tools/mouse_lock.js — the mouse as a player has it, locked: does the game take it back after the map, Esc, the menu, a new flight, another window? Does the ship follow it?
// The lock is played by the page driver, with the browser's own calls and events: the computer's real mouse stays with whoever works there. (On 2026-12-24 the same steps were
// taken once with Chrome's real lock and were right; that catches the real cursor in a hidden window, so it is not done again.)
//
//   node tools/mouse_lock.js                  15 s; ends with 1 when one of the steps is wrong
//   node tools/mouse_lock.js high             another quality (LOW is enough for this)
// Not the same as a hand: how it feels, other browsers. Esc is played by letting go of the lock, as the browser does it (a page never sees that key).
'use strict';
const { open } = require('./page_driver.js');
(async () => {
  const p = await open('?quality=' + (process.argv[2] || 'low'), { size: [1280, 720], file: true, lock: 'played', storage: { 'idleStarF.news': require('fs').readFileSync(require('path').join(__dirname, '../VERSION'), 'utf8').trim(), 'idleStarF.options': JSON.stringify({ v: 2, gameplay: 'modern' }) } }); let bad = 0;
  const S = () => p.eval('(() => { const A = SF.app, M = A.mouse; return { lock: !!document.pointerLockElement, on: M.on, locked: M.locked, paused: !!A.paused, map: !!(A.ui && A.ui.mapOpen), page: A.front && A.front.isOpen ? A.front.screen : "", tick: A.game ? A.game.ticks : 0, h: A.ship ? A.ship.x_rot : 0 }; })()');
  const check = async (name, want) => { const s = await S(), no = Object.keys(want).filter((k) => s[k] !== want[k]); if (no.length) bad++; console.log((no.length ? 'BAD  ' : 'ok   ') + name + (no.length ? '   ' + no.map((k) => k + ' is ' + s[k]).join(', ') : '')); return s; };
  const FLY = { lock: true, on: true, locked: true, paused: false, map: false, page: '' }, esc = () => p.eval('document.exitPointerLock(), 1'), flight = () => p.until('SF.app.session && !SF.app.front.isOpen && !SF.app.loading && !SF.app.attract', 60000);
  const ticks = async (n) => { const t = await p.eval('SF.app.loop.ticks'); await p.until('SF.app.loop.ticks >= ' + (t + n), 15000); };      // (25 a second; a busy computer needs longer)
  // 500 pixels to the right in half a second, with some way back in between, then half a second for the ship to follow: 54 degrees, wherever she looks
  const turns = async (name) => { await ticks(5); const a = await S(); for (const dx of [100, 100, -40, 100, -40, 100, -40, 100, -40, 100, -40, 100]) { await p.move(dx, 0); await ticks(1); } await ticks(12); const b = await S(), d = (((b.h - a.h + 0x180000) & 0xFFFFF) - 0x80000) * 360 / 0x100000, no = Math.abs(d - 54) > 6; if (no) bad++; console.log((no ? 'BAD  ' : 'ok   ') + name + '   ' + d.toFixed(1) + ' degrees to the right'); };
  try {
    await p.until('!!(window.SF && SF.app && SF.app.front && SF.app.front.screen) && !SF.app.loading && !!SF.app.world', 60000);
    await p.eval("SF.app.front.show('free'), 1"); await p.wait(300); await p.eval("SF.app.front.act('f:go'), 1"); await flight(); await p.wait(600); await p.click(640, 360); await p.wait(400);
    await check('a click on the picture takes the mouse', FLY); await turns('the ship follows it');
    await p.press('KeyM'); await p.wait(400); await check('the map is open, the mouse is free', { lock: false, map: true, paused: false }); await p.press('KeyM'); await p.wait(900); await check('the map is closed, the mouse flies on by itself', FLY); await turns('the ship follows it');
    await esc(); await p.wait(400); await check('Esc: the menu, the mouse is free, the game waits', { lock: false, paused: true, page: 'pause' });
    await p.eval("SF.app.front.act('resume'), 1"); await p.wait(900); await check('RESUME: the mouse flies on by itself', FLY);
    await esc(); await p.wait(300); await p.eval('window.__refuse = 3, SF.app.front.act("resume"), 1'); await p.wait(2200); await check('RESUME while the browser still says no: the game asks again', FLY);
    await esc(); await p.wait(300); await p.eval("SF.app.front.act('options'), 1"); await p.wait(400); await p.press('Escape'); await p.wait(300); await p.eval("SF.app.front.act('resume'), 1"); await p.wait(900); await check('by way of the options and back', FLY);
    // another window comes to the front (Alt+Tab): the game waits, and the mouse is free there
    await p.eval("(() => { Object.defineProperty(document, 'hasFocus', { value: () => false, configurable: true }); window.dispatchEvent(new Event('blur')); return 1; })()"); await p.wait(500); const w = await check('another window in front: the game waits, the mouse is free', { paused: true, lock: false, page: 'pause' }); await p.wait(700);
    if ((await S()).tick !== w.tick) { bad++; console.log('BAD  the game runs on behind the other window'); }
    await p.eval("delete document.hasFocus, window.dispatchEvent(new Event('focus')), 1"); await p.wait(300); await p.eval("SF.app.front.act('resume'), 1"); await p.wait(900); await check('back again and RESUME', FLY);
    await esc(); await p.wait(300); await p.eval("SF.app.front.act('quit'), 1"); await p.until('SF.app.front.isOpen && SF.app.front.screen !== "pause"', 20000); await p.wait(500); await check('QUIT: a menu page, the mouse is free', { lock: false, on: false });
    await p.eval("SF.app.front.show('brief', { id: 'T/5' }), 1"); await p.wait(300); await p.eval("SF.app.front.act('launch'), 1"); await flight(); await p.wait(1200); await check('LAUNCH from the briefing: the mouse flies on by itself', FLY); await turns('the ship follows it');
  } catch (e) { bad++; console.log('BAD  ' + String(e.message).slice(0, 400)); } finally { if (p.errors.length) { bad++; console.log('page errors: ' + p.errors.slice(0, 3).join(' | ').slice(0, 500)); } await p.close(); }
  console.log(bad ? bad + ' steps are wrong' : 'the mouse: every step is right'); process.exit(bad ? 1 : 0);
})();
