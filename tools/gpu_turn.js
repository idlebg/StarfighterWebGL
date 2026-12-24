// tools/gpu_turn.js — whose turn it is on the graphics card, for everything that opens a page (page_driver.js, frame_times.js; screens.py has
// the same rules). Pictures share a turn, SHARE pages at a time. Whoever times frames asks to be alone: it waits until nobody else draws and
// keeps the others away meanwhile, so the numbers are right even while several helpers work.
//
//   const turn = await take(true); ... turn.done();       // true: alone
//
// A turn is an empty file in the temp folder: s_<pid>_<n> shared, x_<pid>_<n> alone. The file of a program that has ended does not count.
// A turn alone counts for LONGEST seconds: measure in pieces. w_<pid>_<n>: somebody waits to share. After a turn alone the others get REST seconds before the next one may shut the door again (file: rest).
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const DIR = path.join(os.tmpdir(), 'idlestarf_gpu'), SHARE = 12, REST = 75, LONGEST = 150, wait = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const drop = (f) => { try { fs.unlinkSync(path.join(DIR, f)); } catch (e) { /* gone */ } };
function list() {
  let l = []; try { l = fs.readdirSync(DIR); } catch (e) { return l; }
  return l.filter((f) => { const m = /^[sx]_(\d+)_/.exec(f); if (!m) return false; if (!alive(+m[1])) { drop(f); return false; } return f[0] !== 'x' || !tooLong(f); });
}
// alone for LONGEST seconds, then the others go on beside it (somebody timed twelve things in one turn, and nine programs waited for a quarter of an hour)
const tooLong = (f) => { try { return Date.now() - fs.statSync(path.join(DIR, f)).mtimeMs > LONGEST * 1000; } catch (e) { return false; } };
const rested = () => { try { return Date.now() - fs.statSync(path.join(DIR, 'rest')).mtimeMs > REST * 1000; } catch (e) { return true; } };
const waiting = () => { let l = []; try { l = fs.readdirSync(DIR); } catch (e) { return false; } return l.some((f) => { const m = /^w_(\d+)_/.exec(f); if (!m) return false; if (alive(+m[1])) return true; drop(f); return false; }); };
async function take(alone) {
  fs.mkdirSync(DIR, { recursive: true });
  const id = process.pid + '_' + ++n, me = (alone ? 'x_' : 's_') + id, put = (f) => fs.writeFileSync(path.join(DIR, f), ''), t = { done: () => drop(me) }; let asked = false;
  if (alone) { let once = false; t.done = () => { if (!once) { once = true; try { put('rest'); } catch (e) { /* no folder: nobody waits */ } } drop(me); }; }
  process.once('exit', () => { drop('w_' + id); if (fs.existsSync(path.join(DIR, me))) t.done(); });
  for (;;) {
    const l = list().filter((f) => f !== me), x = l.filter((f) => f[0] === 'x');
    if (alone) {
      if (!x.length && (rested() || (!l.length && !waiting()))) { put(me); if (list().filter((f) => f !== me && f[0] === 'x').length) { drop(me); await wait(150 + Math.random() * 300); continue; } while (list().some((f) => f[0] === 's')) await wait(150); return t; }
    } else if (!x.length && l.length < SHARE) { put(me); if (!list().some((f) => f[0] === 'x')) { drop('w_' + id); return t; } drop(me); }
    if (!alone && !asked) { asked = true; put('w_' + id); }
    await wait(200 + Math.random() * 200);
  }
}
module.exports = { take };
