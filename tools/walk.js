// tools/walk.js — a walk through the whole page as a visitor makes it, in the real browser on the graphics card: empty profile, old saved settings, every page
// of the menu, every mode with keys and mouse, every look of the cockpit, orders, space, battles, observer, photo mode, save codes. Each stop is a picture and a check.
//
//   SF_PAGE=StarfighterWebGL.html node tools/walk.js     the one-file version, or any other copy of the page; SF_BROWSER=edge: in Edge (tools/page_driver.js)
//   node tools/walk.js [--out DIR] [--only a,b,c,d] [--size 1600x900] [--q high]      four walks side by side; ends with 1 when a check fails or the page reports an error
'use strict';
const path = require('path'), fs = require('fs'), os = require('os'), { execFileSync } = require('child_process'), { open } = require('./page_driver.js');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; }, OUT = path.resolve(arg('out', path.join(os.tmpdir(), 'sf_walk'))), SIZE = arg('size', '1600x900').split('x').map(Number), Q = arg('q', 'high'); fs.mkdirSync(OUT, { recursive: true });
let bad = 0; const files = [], lines = [];

async function walk(tag, query, storage, stops) {
  const p = await open(query, { file: true, size: SIZE, storage }), t0 = Date.now(), level = storage && storage['idleStarF.quality'] ? Q : 'low'; let n = 0, seen = 0;      // (who has chosen no quality starts on LOW: sf_fit.js)
  const w = {
    p, ev: (s) => p.eval(s), act: async (a, ms) => { await p.eval("SF.app.front.act('" + a + "'), 1"); await p.wait(ms || 450); }, screen: () => p.eval('SF.app.front.isOpen ? SF.app.front.screen : ""'),
    fly: () => p.until('!SF.app.loading && !SF.app.front.isOpen && SF.app.loop.ticks > 4', 90000), opt: (k, v) => p.eval('SF.app.api.setOption(' + JSON.stringify(k) + ',' + JSON.stringify(v) + '), 1'),
    // out of the bay, then alive in the air
    async up() { await p.until('SF.app.game.combat.status.status === "continue"', 20000); await p.press('Space', 90); await p.until('!SF.app.game.mm || !SF.app.game.mm.launching', 20000).catch(() => 0); await p.wait(400); },
    pose: () => p.eval('(() => { const c = SF.app.persp, v = new THREE.Vector3(); c.getWorldDirection(v); return JSON.stringify([v.x, v.y, v.z, SF.app.ship.x, SF.app.ship.y, SF.app.ship.z]); })()').then(JSON.parse),
  };
  const stop = async (name, fn) => {
    let ok = true, why = ''; try { const r = await fn(w); if (r === false) { ok = false; why = 'the check failed'; } else if (typeof r === 'string') why = r; } catch (e) { ok = false; why = e.message.slice(0, 220); }
    const f = path.join(OUT, tag + String(n++).padStart(2, '0') + '_' + name.replace(/\W+/g, '_') + '.jpg'); try { await p.shot(f); files.push(f); } catch (e) { ok = false; why += ' no picture'; }
    // a shader that is refused lets the guard go one quality lower, quietly (sf_guard.js): here that is a fault
    const g = await p.eval('window.SF && SF.gfx && SF.gfx.quality && SF.app && SF.app.world ? SF.gfx.quality.id + (Object.keys(SF.partErrors || {}).length ? " part errors " + JSON.stringify(SF.partErrors).slice(0, 200) : "") : ""').catch(() => ''); if (g && g !== level) { ok = false; why += ' QUALITY ' + g; }
    const err = p.errors.slice(seen); seen = p.errors.length; if (err.length) { ok = false; why += ' ERROR ' + err[0].slice(0, 260); } if (!ok) bad++;
    lines.push((ok ? 'ok   ' : 'BAD  ') + tag + ' ' + name + (why ? ': ' + why : '')); console.log(lines[lines.length - 1]);
  };
  try { await stops(stop, w); } catch (e) { bad++; console.log('BAD  ' + tag + ' stopped: ' + e.message); }
  await p.close(); console.log(tag + ' done in ' + Math.round((Date.now() - t0) / 1000) + ' s');
}
const front = (w) => w.p.until('!!(window.SF && SF.app && SF.app.front && SF.app.front.screen)', 60000), O = (o) => ({ 'idleStarF.options': JSON.stringify(Object.assign({ v: 2 }, o)), 'idleStarF.quality': Q });
// did the ship fly on, and did the view turn?
const turns = async (w, how, least) => { const a = await w.pose(); await how(); const b = await w.pose(), way = Math.hypot(b[3] - a[3], b[4] - a[4], b[5] - a[5]), deg = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 57.3; if (way < 0.2 || deg < (least === undefined ? 3 : least)) throw new Error('flew ' + way.toFixed(2) + ' cells, turned ' + deg.toFixed(1) + ' degrees'); return way.toFixed(1) + ' cells, ' + deg.toFixed(0) + ' degrees'; };

const WALKS = {
  // a stranger: nothing saved, the first screen, the first mission from the list, the ship, the save code
  a: () => walk('a', '', null, async (stop, w) => {
    const p = w.p; await front(w); await p.wait(2500);
    await stop('first screen', async () => (await w.screen()) + '');
    await stop('what this device can run', async () => { await p.until('SF.fit.level || SF.fit.blind', 15000); await p.wait(300); return (await w.ev("SF.fit.level || 'no clock'")) + ', ' + (await w.ev("(document.querySelector('.sf-pick p') || {}).textContent")); });
    await stop('title', async () => { await w.ev("SF.app.front.show('title'), 1"); await p.wait(900); return (await w.screen()) === 'title'; });
    await stop('the title asks once', async () => { const c = "!!document.querySelector('.sf-fitcard')", due = await w.ev("SF.fit.level !== '' && SF.fit.level !== 'low'"), was = await w.ev(c); if (was) await w.act('fit:stay'); return was === due && !(await w.ev(c)); });
    await stop('missions', async () => { await w.act('missions'); return (await w.ev("document.querySelectorAll('[data-act^=\"mission:\"]').length")) >= 15; });
    await stop('briefing', async () => { await w.act('mission:T/1'); return (await w.screen()) === 'brief'; });
    await stop('in the bay', async () => { await w.act('launch', 900); await w.fly(); await p.wait(700); });
    await stop('flying with keys', async () => { await w.up(); return turns(w, () => p.hold(['KeyD', 'ShiftLeft'], 1600)); });
    await stop('flying with the mouse', async () => { await p.mouse(); return turns(w, async () => { for (let i = 0; i < 25; i++) { await p.move(18, -2); await p.wait(30); } }); });
    await stop('from inside', async () => { await p.press('KeyC'); await p.wait(700); });
    await stop('looking behind', async () => { await p.down('KeyY'); await p.wait(500); }); await p.up('KeyY');
    await stop('pause', async () => { await p.press('Escape'); await p.wait(500); return /pause/.test(await w.screen()); });
    await stop('the ship', async () => { await w.act('ship', 900); return (await w.screen()) === 'ship'; });
    await stop('save page', async () => { await p.press('Escape'); await p.wait(300); await w.act('quit', 900); await w.act('save'); const c = await w.ev("SF.saves.write(SF.saves.now(SF.app.front.h.kept()))"), r = await w.ev("JSON.stringify(SF.saves.read('" + c + "').ok)"); return c.startsWith('SFSAVE-1-') && r === 'true' && 'a code of ' + c.length + ' letters'; });
  }),
  // somebody who was here before: old settings, every page of the menu, free flight at night, in space, photo mode
  b: () => walk('b', '', { 'idleStarF.options': JSON.stringify({ gameplay: 'classic', view: 'cockpit', cockpit: 'glass', sens: 1.2, volAll: 0.8 }), 'idleStarF.quality': Q, 'idleStarF.progress': JSON.stringify({ done: { 'T/1': { ticks: 4000, score: 9000 }, 'T/2': { ticks: 5000, score: 12000 } } }) }, async (stop, w) => {
    const p = w.p; await front(w); await p.wait(2500);
    await stop('title with the card', async () => { await w.ev("SF.app.front.show('title'), 1"); await p.wait(900); return (await w.ev('SF.uiOptions.gameplay')) + ''; });
    for (const s of ['pilot', 'free', 'help', 'ship']) await stop('page ' + s, async () => { await w.act(s, 800); const at = await w.screen(); await w.ev('0'); return at === s; }).then(() => p.press('Escape')).then(() => p.wait(300));
    await stop('page battle', async () => { await w.ev("SF.app.front.show('title'), 1"); await w.act('battlemenu', 700); return (await w.screen()) === 'battle'; });
    for (const t of await w.ev("JSON.stringify((SF.OPTION_PAGES).map((t) => t.id))").then(JSON.parse).catch(() => ['game'])) await stop('options ' + t, async () => { await w.ev("SF.app.front.tab='" + t + "', SF.app.front.show('options', { tab: '" + t + "' }), 1"); await p.wait(500); return (await w.screen()) === 'options'; });
    for (const [map, hour, n] of [['EARTH2_M_03BLNK', 23, 'free flight at night'], ['ICE_FTRTEST', 6.4, 'ice at sunrise'], ['BLANK_M_04BLNK', null, 'free flight in space']]) await stop(n, async () => {
      await w.ev("SF.free.set({ map: '" + map + "', hour: " + hour + " }), SF.app.front.show('free'), 1"); await w.act('f:go', 1200); await w.fly(); await p.hold(['ShiftLeft', 'KeyD'], 1500); return (await w.ev('SF.app.world.name')) === map; });
    await stop('photo mode', async () => { await p.press('Escape'); await p.wait(400); await w.act('photo', 1200); return !!(await w.ev('!!SF.app.photo')); });
    await stop('back from it', async () => { await p.press('Escape'); await p.wait(900); return !(await w.ev('!!SF.app.photo')); });
  }),
  // the three ways to play and the looks of the cockpit
  c: () => walk('c', '?mission=T/7', O({ gameplay: 'modern' }), async (stop, w) => {
    const p = w.p; await w.fly(); await p.wait(600);
    await stop('T/7 modern keys', async () => { await w.up(); return turns(w, () => p.hold(['KeyD', 'ShiftLeft'], 1500)); });
    for (const k of ['Digit1', 'Digit2', 'Digit7', 'Digit8']) await stop('order ' + k, async () => { await p.press(k); await p.wait(700); return (await w.ev('JSON.stringify([SF.orderState(SF.app.game).mode, SF.orderState(SF.app.game).own])')) + ''; });
    for (const c of ['glass', 'tactical', 'slim', 'clean']) await stop('cockpit ' + c, async () => { await w.opt('cockpit', c); await w.ev("SF.app.api.setView('cockpit'), 1"); await p.mouse(); return turns(w, async () => { for (let i = 0; i < 25; i++) { await p.move(14, 3); await p.wait(30); } }); });
    for (const g of ['classic', 'original']) for (const v of ['behind', 'cockpit']) await stop(g + ' ' + v, async () => { await w.opt('gameplay', g); await w.ev("SF.app.api.setView('" + (v === 'behind' ? 'chase' : 'cockpit') + "'), 1"); await p.wait(300); return turns(w, () => p.hold(['KeyA', 'ShiftLeft'], 1500), g === 'original' ? 0 : 3); });      // (in 1995 a held key rolls the ship on and on: the way hardly bends)
  }),
  // space, battles, the observer
  d: () => walk('d', '?mission=T/8', O({ gameplay: 'modern' }), async (stop, w) => {
    const p = w.p; await w.fly(); await p.wait(600);
    await stop('T/8', async () => { await w.up(); return turns(w, () => p.hold(['KeyD', 'ShiftLeft'], 1700)); });
    await stop('T/8 from inside', async () => { await w.ev("SF.app.api.setView('cockpit'), 1"); await p.press('Digit1'); await p.wait(1200); });
    await stop('H/12', async () => { await w.ev("SF.app.front.h.startMission('H/12', false), 1"); await p.wait(900); await w.fly(); await w.up(); return turns(w, () => p.hold(['KeyA', 'ShiftLeft'], 1700)); });
    for (const b of ['D/1', 'D/2']) await stop('battle ' + b, async () => { await w.ev("SF.startBattle(SF.battleConfig({ preset: '" + b + "', rule: 'last' }), { observe: false }), 1"); await p.wait(1200); await p.until('!SF.app.loading', 60000); await p.wait(3500); return (await w.ev('SF.app.game.mm.entries.length')) > 8; });
    await stop('observer', async () => { await w.ev('SF.app.front.h.startObserver ? SF.app.front.h.startObserver() : SF.app.front.observe(), 1'); await p.wait(1200); await p.until('!SF.app.loading', 60000); await p.hold(['KeyW', 'ShiftLeft'], 1500); });
    await stop('own battle at sunset', async () => { await w.ev("SF.startBattle(SF.battleConfig({ map: 'ACADEMY1_BLNKBLNK', friend: { fighters: 6, type: 19, big: 1 }, enemy: { fighters: 6, type: 16, big: 1 }, rule: 'last', mode: 'join', seed: 3, hour: 18.6 }), {}), 1"); await p.wait(1200); await p.until('!SF.app.loading && !SF.app.front.isOpen', 60000); await p.hold(['ShiftLeft', 'KeyD'], 1800); });
  }),
};
(async () => {
  const only = arg('only', 'a,b,c,d').split(','); await Promise.all(only.map((k) => WALKS[k]()));
  console.log(execFileSync('python', [path.join(__dirname, 'look_sheet.py'), path.join(OUT, 'walk.jpg'), '--cols', '6', '--w', '426', ...files.sort()]).toString().trim());
  console.log(bad ? 'walk: ' + bad + ' stops to look at' : 'walk: all ' + lines.length + ' stops are fine'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
