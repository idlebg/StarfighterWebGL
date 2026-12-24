// node tests/page_test.js — M6 audit guards.
// 1. demo/index.html loads every module (demo/js/*.js) and every data file (demo/data/*.js) that exists, every
//    script it names exists, and sf_main.js comes last. data/recipes.js was missing from M3 to M6 (T-032): in the
//    browser the five non-Earth graphics sets had no destruction recipes (no rubble, no chains, no STATIC_EXPLODE_NOT).
// 2. With data/recipes.js loaded, Destruction.recipe() serves every set's Graphics_Set.c cases, and a real map of each
//    non-Earth set uses them (replacement written, STATIC_EXPLODE_NOT back to 255 hits).
// 3. The director's-cut fixes of the M6 audit: the jackpot's 4th step leaves the crystal fountain (61) on the tower's
//    cell (F1); undermining skips rubble (F4); World.dug is only filled while undermining is on (F14);
//    status_groundhit turns the destroyed object's ground-list entries into GROUND_NULL.
// The sim files are loaded as tests/combat_test.js loads them (window = the vm context).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
let passes = 0, fails = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL ' + msg); } };

// ---- 1. the page's script list -------------------------------------------------------------------------------
const html = fs.readFileSync(path.join(ROOT, 'demo', 'index.html'), 'utf8');
const srcs = [...html.matchAll(/<script\s+src="([^"]+)"\s*><\/script>/g)].map((m) => m[1]), late = (/<template id="sf-late">([\s\S]*?)<\/template>/.exec(html) || ['', ''])[1];
ok(html.split('<template').length === 2 && [...late.matchAll(/src="([^"]+)"/g)].map((m) => m[1]).sort().join() === ['amb', 'exp', 'ship', 'ui', 'wpn'].map((g) => 'data/sfx_' + g + '.js').join() && /getElementById\('sf-late'\)/.test(fs.readFileSync(path.join(ROOT, 'demo/js/sf_audio.js'), 'utf8')), 'only the five sound sets come last, and somebody takes them out of the template');
ok(srcs.length > 30, 'index.html has its script tags (' + srcs.length + ')');
for (const s of srcs) ok(fs.existsSync(path.join(ROOT, 'demo', s)), 'index.html loads ' + s + ', which exists');
for (const dir of ['js', 'data']) {
  for (const f of fs.readdirSync(path.join(ROOT, 'demo', dir)).filter((f) => /\.js$/.test(f))) {
    ok(srcs.includes(dir + '/' + f), 'index.html loads ' + dir + '/' + f);
  }
}
ok(srcs.includes('maps/index.js'), 'index.html loads maps/index.js');
ok(srcs[srcs.length - 1] === 'js/sf_main.js', 'sf_main.js is the last script (it boots the page)');
ok(new Set(srcs).size === srcs.length, 'no script is loaded twice');
{ // a script that does not arrive: the page loads itself again, once, and then says what is missing. The watch stands before the first script, or it would miss it
  const m = /<script>(\/\* A script that does not arrive[\s\S]*?)<\/script>/.exec(html); ok(m && m.index < html.indexOf('<script src='), 'the watch for missing scripts stands before the first script');
  const visit = (saved, gone, panel) => {
    const on = {}, said = [], el = { style: {} }; let reloads = 0;
    const w = { addEventListener: (n, f) => { on[n] = f; }, location: { reload: () => { reloads++; } }, sessionStorage: { getItem: (k) => (k in saved ? saved[k] : null), setItem: (k, v) => { saved[k] = v; }, removeItem: (k) => { delete saved[k]; } } };
    w.window = w; w.document = { getElementById: () => el }; if (panel) w.SF = { guard: { panel: (a, b) => said.push(a + ' ' + b) } }; vm.runInNewContext(m[1], w);
    on.error({ target: w }); on.error({ target: { tagName: 'IMG', getAttribute: () => 'x.png' } }); for (const f of gone) on.error({ target: { tagName: 'SCRIPT', getAttribute: () => f } }); on['sf-ready'](); if (el.textContent) said.push(el.textContent); return { reloads, said: said.join('|') };
  };
  const mem = {}; let r = visit(mem, [], true); ok(!r.reloads && !r.said && !Object.keys(mem).length, 'every script is there: nothing happens');
  r = visit(mem, ['https://static.cloudflareinsights.com/beacon.min.js/v1', '/cdn-cgi/scripts/x.js', 'chrome-extension://abc/js/x.js'], true); ok(!r.reloads && !r.said && !Object.keys(mem).length, 'a script of the server or of an extension that is blocked is no part of the game: nothing happens');
  const own = new RegExp((/if \(f && \/(.*?)\/\.test\(f\)\)/.exec(m[1]) || [])[1] || '^$'), strange = srcs.concat([...late.matchAll(/src="([^"]+)"/g)].map((x) => x[1])).filter((s) => !own.test(s)); ok(!strange.length, 'the watch knows every script of the page as its own: ' + strange.join(' '));
  r = visit(mem, ['js/sf_space.js?v=1'], true); ok(r.reloads === 1 && !r.said, 'one is missing: the page loads itself again');
  r = visit(mem, ['js/sf_space.js?v=1'], true); ok(!r.reloads && /DID NOT ARRIVE/.test(r.said) && /js\/sf_space\.js\./.test(r.said), 'still missing: it says so and names it: ' + r.said);
  r = visit(mem, ['js/sf_guard.js'], false); ok(!r.reloads && /js\/sf_guard\.js/.test(r.said), 'also when the script that draws the sentence is the missing one');
  visit(mem, [], true); ok(!Object.keys(mem).length, 'all there again: forgotten, the next time it tries again');
}
{ // the game starts on the page's own signal behind its last script: the browser's signals wait for what a server or an extension puts into the page, for many seconds when that hangs
  const end = html.slice(html.indexOf('<script src="js/sf_main.js">')); ok(/^<script src="js\/sf_main\.js"><\/script>\n<script>[^<]*window\.dispatchEvent\(new Event\('sf-ready'\)\);<\/script>\n<\/body>\n<\/html>\s*$/.test(end), 'the signal is the last line of the page, right behind sf_main.js');
  const waits = srcs.filter((s) => /^js\//.test(s)).filter((s) => /addEventListener\('DOMContentLoaded'|readyState/.test(fs.readFileSync(path.join(ROOT, 'demo', s), 'utf8'))); ok(!waits.length && !/addEventListener\('(DOMContentLoaded|load)'/.test(html), 'nothing of the game waits for the browser\'s signal: ' + waits.join(' '));
  const on = {}, sent = [], files = ['ui', 'wpn', 'exp', 'ship', 'amb'].map(() => ({})); let put = 0; const w = { console, Math, addEventListener: (n, f) => { on[n] = f; }, Event: function (n) { this.type = n; }, dispatchEvent: (e) => { sent.push(e.type); }, SF: {} };
  w.window = w; w.document = { getElementById: (id) => (id === 'sf-late' ? { content: { cloneNode: () => ({ querySelectorAll: () => files }) } } : null), body: { appendChild: () => { put++; } } }; vm.createContext(w); vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'js', 'sf_audio.js'), 'utf8'), w);
  const A = w.SF.AudioEngine; ok(!A.waits, 'without the page nobody waits for sounds'); on['sf-ready'](); ok(put === 1 && A.waits, 'the sounds are asked for, and waited for'); for (const f of files.slice(0, 4)) f.onload(); ok(A.waits && !sent.length, 'four of five are there: still waiting');
  files[4].onerror(); ok(!A.waits && sent.join() === 'sf-sounds', 'the last one is through, even if it did not arrive: whoever waits is told, once');
}
const at = (s) => srcs.indexOf(s);
ok(at('data/recipes.js') >= 0 && at('data/recipes.js') < at('js/sf_main.js'), 'recipes.js is loaded before sf_main.js');
ok(!/type="module"|fetch\(/.test(html), 'no modules or fetch in index.html (file:// safe)');
// phase 2: the front end. sf_mission.js is a sim file (between combat and the game), the menu's style sheet is local,
// and the three ways past the menu are still in sf_main.js (?scene=, ?map= / #MAP, ?mission=)
ok(at('js/sf_combat.js') < at('js/sf_mission.js') && at('js/sf_mission.js') < at('js/sf_game.js'), 'sf_mission.js loads between sf_combat.js and sf_game.js');
ok(at('js/sf_frontend.js') > at('js/sf_ui.js') && at('js/sf_bigship_view.js') > at('js/sf_models_buildings.js'), 'the front end and the big ship view load after what they use');
ok(/<link rel="stylesheet" href="css\/sf_menu\.css">/.test(html) && fs.existsSync(path.join(ROOT, 'demo/css/sf_menu.css')), 'the menu style sheet is a local file');
{
  const main = fs.readFileSync(path.join(ROOT, 'demo/js/sf_main.js'), 'utf8'), briefs = fs.readFileSync(path.join(ROOT, 'demo/js/sf_briefs.js'), 'utf8');
  ok(/qs\.get\('scene'\)/.test(main) && /qs\.get\('map'\)/.test(main) && /qs\.get\('mission'\)/.test(main), 'sf_main.js reads ?scene=, ?map= and ?mission=');
  ok(/app\.front\.show\('title'\)/.test(main), 'without them the page opens on the title menu');
  ok(/startFree: \(map, o\) => begin\(null, map \|\| DEFAULT_MAP/.test(main) && /case 'free': go\('free', \{\}\)/.test(fs.readFileSync(path.join(ROOT, 'demo/js/sf_frontend.js'), 'utf8')), 'FREE ROAM opens its page, which starts a free flight on the map one chose');
  ok(!/https?:\/\/|@import|url\(/.test(fs.readFileSync(path.join(ROOT, 'demo/css/sf_menu.css'), 'utf8')), 'the menu loads no remote font or picture');
  // the missions the menu offers (each one is played to its end by tests/missions_play_test.js) and the table of docs/missions.md
  const ready = JSON.parse((/const READY = (\[[^\]]*\])/.exec(briefs) || [0, '[]'])[1].replace(/'/g, '"'));
  const pyReady = ((/\nREADY = \(([^)]*)\)/.exec(fs.readFileSync(path.join(ROOT, 'tools/export_missions.py'), 'utf8')) || [])[1] || '').match(/[A-Z]\/\d+/g) || [];
  ok(ready.join() === ['T', 'E', 'M', 'H'].map((l) => Array.from({ length: 15 }, (q, i) => l + '/' + (i + 1)).join()).join(), 'the menu offers all sixty missions, in their order (' + ready.length + ')');
  ok(pyReady.join() === ready.join(), 'tools/export_missions.py has the same list');
  const doc = fs.readFileSync(path.join(ROOT, 'docs/missions.md'), 'utf8');
  ok(ready.every((id) => new RegExp('\\| ' + id + ' \\|[^\\n]*\\*\\*crafted\\*\\*').test(doc)) && (doc.match(/\| \*\*crafted\*\* \|/g) || []).length === ready.length, 'docs/missions.md marks the same missions as crafted');
  const opts = fs.readFileSync(path.join(ROOT, 'demo/js/sf_options.js'), 'utf8');
  // enemy fighters in free roam are a switch: on for the page since T-048, off in the simulation's own options, never part of
  // CLASSIC / MODERN, never in ?scene= runs; the hangars' new fighters (hangarRefill) neither
  ok(/fighters: true/.test(opts) && /!app\.scripted && app\.opts\.fighters\) freeFighters\(\)/.test(main) && /id: 'fighters', name: 'ENEMY FIGHTERS IN FREE ROAM'/.test(opts), 'the free-roam fighters switch exists and is on by default');
  ok(/refillTicks = \(\) => \(!app\.scripted && app\.opts\.fighters && app\.session && app\.session\.kind === 'free' \? REFILL : 0\)/.test(main), 'hangars get new fighters in free roam only');
  ok(/if \(battle\) SF\.startBattle\(battle/.test(main) && main.indexOf('if (battle) SF.startBattle') < main.indexOf('names.includes(q) || mdata'), '?battle= is looked at before ?map=');
  ok(!/fighters/.test((fs.readFileSync(path.join(ROOT, 'demo/js/sf_core.js'), 'utf8').match(/GAMEPLAY_PRESETS = \{[\s\S]*?\n  \};/) || ['fighters'])[0]), 'the presets do not touch it');
}

// ---- the sim in a vm ----------------------------------------------------------------------------------------
const JS_FILES = ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_destruction',
  'sf_crystals', 'sf_player', 'sf_combat', 'sf_game'].map((f) => 'demo/js/' + f + '.js');
const DATA = fs.readdirSync(path.join(ROOT, 'demo', 'data')).filter((f) => /\.js$/.test(f)).map((f) => 'demo/data/' + f);
function boot() {
  const ctx = { console, Buffer, Math, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array,
    Float32Array, Float64Array, Promise, Map, Set, Array, Object, JSON };
  ctx.globalThis = ctx; ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of JS_FILES.concat(DATA, ['demo/maps/index.js'])) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return ctx;
}
function mapIn(ctx, name) {
  ctx.SF_MAPS = ctx.SF_MAPS || {};
  if (!ctx.SF_MAPS[name]) vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo', 'maps', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  return ctx.SF_MAPS[name];
}

// ---- 2. every set's recipes are live ------------------------------------------------------------------------
{
  const ctx = boot(), SF = ctx.SF, R = ctx.SF_RECIPES;
  ok(R && Object.keys(R).length === 6, 'SF_RECIPES has the 6 graphics sets');
  const bySet = {};
  for (const m of ctx.SF_MAP_INDEX) {
    const g = SF.gfxFor({ graphics: m.graphics });
    if (g && bySet[g.setId] === undefined && ctx.SF_MISSIONS.byMap[m.name]) bySet[g.setId] = m.name;
  }
  ok(bySet[4] === undefined, 'no map uses the space set (4): space missions have no planet map');
  for (const setId of [1, 2, 3, 5]) {
    const name = bySet[setId];
    ok(!!name, 'a map with a mission for graphics set ' + setId);
    if (!name) continue;
    const world = new SF.World(mapIn(ctx, name));
    const game = new SF.Game(world, { turret: true });
    const D = game.destr, P = world.poly, RS = R[setId].recipes;
    ok(D.setId === setId, name + ': destruction set ' + setId + ' (got ' + D.setId + ')');
    let same = true;
    for (const k in RS) if (JSON.stringify(D.recipe(+k)) !== JSON.stringify(RS[k])) same = false;
    ok(same, name + ': Destruction.recipe() serves every case of SF_RECIPES[' + setId + ']');
    const repl = new Set(Object.values(RS).filter((r) => r[2]).map((r) => r[2]));
    ok(D.replacementIds().size === repl.size, name + ': replacementIds() = the set\'s replacement targets (' + repl.size + ')');
    // a live destruction: the first object whose case writes a replacement, then the first STATIC_EXPLODE_NOT
    let doneRepl = false, doneNot = false;
    for (let g = 0; g < 16384 && !(doneRepl && doneNot); g++) {
      const r = D.recipe(P[g]);
      if (!r) continue;
      if (!doneRepl && r[2] && !r[3] && r[1] < 0) {
        const t = P[g];
        D.staticExplode(g, 256);
        ok(P[g] === r[2] && D.collision[g] === 50, name + ': type ' + t + ' at ' + g + ' becomes its replacement ' + r[2] + ' with 50 hits (got ' + P[g] + ', ' + D.collision[g] + ')');
        doneRepl = true;
      } else if (!doneNot && r[3]) {
        const t = P[g];
        D.staticExplode(g, 256);
        ok(P[g] === t && D.collision[g] === 255, name + ': STATIC_EXPLODE_NOT type ' + t + ' survives with 255 hits');
        doneNot = true;
      }
    }
    if (setId === 5) ok(doneNot, name + ': Darkworld set has a STATIC_EXPLODE_NOT object');
  }
}

// ---- 3. the director's-cut fixes ------------------------------------------------------------------------------
{
  const ctx = boot(), SF = ctx.SF;
  const name = 'ACADEMY1_M_09M_09';
  const first = (P, t) => { for (let g = 0; g < 16384; g++) if (P[g] === t) return g; return -1; };

  // F1: the jackpot (GUN1 -> SAM_BASE3 -> B_OFFICE -> T_OFFICE) ends with the fountain on the tower's cell
  SF.destructionOptions.jackpot = true;
  let world = new SF.World(mapIn(ctx, name)), game = new SF.Game(world, { turret: true }), D = game.destr, P = world.poly;
  const cells = [1, 6, 10, 13].map((t) => first(P, t));
  ok(cells.every((g) => g >= 0), 'ACADEMY1 has a GUN1, SAM_BASE3, B_OFFICE and T_OFFICE');
  const steps = [];
  for (const g of cells) {
    D.events.length = 0;
    D.staticExplode(g, 256);
    for (const e of D.events) if (e.type === 'jackpot') steps.push(e.step);
  }
  ok(steps.join() === '1,2,3,4', 'jackpot steps 1,2,3,4 (got ' + steps.join() + ')');
  const tower = cells[3];
  ok(P[tower] === 61, 'the T_OFFICE cell holds the crystal fountain (61) after the 4th step (got ' + P[tower] + ')');
  ok(D.events.some((e) => e.type === 'explode' && e.id === 13), 'the T_OFFICE explodes as itself (record 13)');
  ok(game.bonus.adder.counter === 1024, 'the crystal adder runs (1024 frames)');
  SF.destructionOptions.jackpot = false;

  // jackpot off: the original order, the tracker still runs for the GUN1 (silent in the original)
  world = new SF.World(mapIn(ctx, name)); game = new SF.Game(world, { turret: true }); D = game.destr; P = world.poly;
  const t13 = first(P, 13);
  D.staticExplode(t13, 256);
  ok(P[t13] === 35, 'jackpot off: a T_OFFICE leaves rubble 35 (got ' + P[t13] + ')');

  // the ARMOUR option (invented, 2026-12-20): damageScale multiplies the damage, 1 = the original
  ok(SF.destructionOptions.damageScale === 1, 'damageScale is 1 unless the page sets it');
  for (const [k, want] of [[1, 50], [3, 17], [6, 9]]) {
    world = new SF.World(mapIn(ctx, name)); game = new SF.Game(world, { turret: true }); D = game.destr; P = world.poly;
    const gun = first(P, 1); SF.destructionOptions.damageScale = k; let n = 0;
    while (P[gun] === 1 && n < 300) { D.staticExplode(gun, 1); n++; }
    ok(n === want, 'a GUN1 (50 hits) falls to ' + want + ' hits of 1 at damage x' + k + ' (got ' + n + ')');
  }
  SF.destructionOptions.damageScale = 1;

  // F14: World.dug only fills while undermining is on
  world = new SF.World(mapIn(ctx, name)); game = new SF.Game(world, { turret: true });
  let hx = -1, hy = -1;
  for (let i = 0; i < 65536 && hx < 0; i++) if (world.height[i] > 60 && world.poly[((i >> 9) << 7) | ((i & 255) >> 1)] === 0) { hx = i & 255; hy = i >> 8; }
  world.dentGround((hx * 16777216) >>> 0, (hy * 16777216) >>> 0, 10);
  ok(world.dug.length === 0, 'undermine off: a dig leaves World.dug empty (got ' + world.dug.length + ')');

  // F4: undermining skips rubble and STATIC_EXPLODE_NOT; the event only fires on a change
  SF.destructionOptions.undermine = true;
  world = new SF.World(mapIn(ctx, name)); game = new SF.Game(world, { turret: true }); D = game.destr; P = world.poly;
  const repl = D.replacementIds();
  ok([35, 36, 37, 38].every((t) => repl.has(t)) && repl.size === 4, 'Earth land replacement ids are 35-38');
  // put a rubble id on a cell, sink its ground, run undermine(): the rubble stays
  let rg = -1;
  for (let g = 0; g < 16384 && rg < 0; g++) if (P[g] === 0 && world.height[(((g >> 7) << 1) << 8) | ((g & 127) << 1)] > 40) rg = g;
  const rx = rg & 127, ry = rg >> 7;
  P[rg] = 38; D.collision[rg] = 50;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) world.height[((((ry << 1) + dy) & 255) << 8) | (((rx << 1) + dx) & 255)] -= 10;
  world.dug.length = 0; world.dug.push(rx << 1, ry << 1);
  D.events.length = 0;
  game.undermine();
  ok(P[rg] === 38 && !D.events.some((e) => e.type === 'undermined'), 'undermine leaves rubble alone (no event)');
  // a real building on that cell collapses, with one event
  P[rg] = 12; D.collision[rg] = 200;
  D.events.length = 0;
  game.undermine();
  ok(P[rg] !== 12 && D.events.filter((e) => e.type === 'undermined').length === 1, 'undermine collapses a building once (poly ' + P[rg] + ')');
  SF.destructionOptions.undermine = false;

  // status_groundhit: the destroyed object's ground-list entries become GROUND_NULL (7)
  world = new SF.World(mapIn(ctx, name)); game = new SF.Game(world, { turret: true }); D = game.destr; P = world.poly;
  const L = game.groundList;
  ok(L.length > 0 && L !== game.mission.ground, 'the game keeps its own copy of the mission ground list (' + L.length + ')');
  const tgt = L.find((g) => g[2] === 0 && P[(g[1] >> 1) * 128 + (g[0] >> 1)] !== 0);
  ok(!!tgt, 'a GROUND_DESTROY target stands on its cell');
  if (tgt) {
    const g = (tgt[1] >> 1) * 128 + (tgt[0] >> 1), before = L.filter((e) => e[2] === 7).length;
    let n = 0;
    while (P[g] !== 0 && !(D.replacementIds().has(P[g])) && n++ < 4) D.staticExplode(g, 256);
    ok(tgt[2] === 7, 'the destroyed target is GROUND_NULL (type ' + tgt[2] + ')');
    ok(L.filter((e) => e[2] === 7).length >= before + 1, 'the list gained the null entry');
    ok(ctx.SF_MISSIONS.missions.find((m) => m.id === game.mission.id).ground.some((e) => e[0] === tgt[0] && e[1] === tgt[1] && e[2] === 0),
      'the mission data itself is untouched');
  }

  // gameplay options (a): God mode protects against lethal post-shipControl laser/missile salvos and stat downgrades
  {
    world = new SF.World(mapIn(ctx, name));
    const perf = { engine: 5, control: 5, shields: 2, weapons: [5, 20, 20, 10, 100, 10, 10, 5, 0, 0, 0, 0, 0] };
    const snap = JSON.stringify(perf);
    game = new SF.Game(world, { perf, god: true });
    const sh = game.ship, P0 = game.proxy, ctrl = new SF.PlayerControls();
    // Hit the player after shipControl with a 10-laser salvo (each power 8 -> 17 dmg = 170 > 64 maxShields) + a SAM
    const hits = [];
    for (let k = 0; k < 10; k++) {
      const L = game.lasers.add(P0.x, P0.y, P0.z, 0, 0, 0, 0, 0, 8, 1, 1);
      hits.push(L, P0);
    }
    game.combat.laserHits(hits);
    const sam = game.arsenal.addSam(P0.x, P0.y, P0.z, P0, 2);
    sam.hitBy = P0;
    game.combat.missileCollision(sam);
    SF.downgradeShip(sh, 3);
    game.tick(ctrl, {});
    ok(sh.shields === sh.maxShields && !P0.suspended && game.combat.lives === 3,
      'god mode: survives lethal multi-laser + SAM salvo at full shields (' + sh.shields + ')');
    ok(JSON.stringify(sh.perf) === snap, 'god mode: blocks all stat and weapon downgrades');
  }

  // gameplay options (b): SF.combatOptions.sweptHits defaults to false, prevents thin-box tunnelling when on, and probeOnly keeps bonusRef intact
  {
    ok(SF.combatOptions.sweptHits === false, 'sweptHits defaults to false (original)');
    const flatRec = {
      name: 'THIN_GUARD', graphics: 'EARTH',
      H_MAP: Buffer.alloc(65536, 17).toString('base64'),
      P_MAP: Buffer.alloc(16384, 0).toString('base64'),
      S_MAP: Buffer.alloc(65536, 8).toString('base64'),
    };
    const runThin = (swept) => {
      SF.combatOptions.sweptHits = swept;
      const w2 = new SF.World(flatRec);
      const ox = 64, oy = 60, g2 = (oy << 7) | ox;
      w2.poly[g2] = 20; // EL_LINK1 thin fence
      const gm = new SF.Game(w2, { turret: true });
      w2.poly[g2] = 20;
      gm.destr.collision[g2] = 200;
      const b = gm.destr.rec(20).boxes[0];
      const cx = (ox * 33554432 + ((b[4] + b[7]) >> 1)) >>> 0;
      const cy = (oy * 33554432 + ((b[5] + b[8]) >> 1)) >>> 0;
      const cz = ((b[6] + b[9]) >> 1) | 0;
      // Place tail 1.3 cells before centre and step 2.4 cells in one tick so tail lands 1.1 cells past the thin box
      gm.lasers.clear();
      const L = gm.lasers.add(cx, (cy + Math.round(1.3 * 16777216)) >>> 0, cz, 0, -Math.round(1.4 * 16777216), 0, 0, 0, 4, SF.PLAYER_REF, 0);
      gm.lasers.events.length = 0;
      gm.lasers.update(w2, gm.laserHooks);
      const hit = gm.lasers.events.some((e) => e.type === 'object' && e.obj === g2);
      // Also verify probeOnly never mutates destr.bonusRef
      gm.destr.bonusRef = 77;
      w2.checkSegment(cx, (cy + Math.round(2 * 16777216)) >>> 0, cz, cx, (cy - Math.round(2 * 16777216)) >>> 0, cz, null, true);
      const keptRef = gm.destr.bonusRef === 77;
      SF.combatOptions.sweptHits = false;
      return { hit, keptRef, alive: !!L };
    };
    const rOff = runThin(false), rOn = runThin(true);
    ok(!rOff.hit && rOn.hit, 'sweptHits: catches thin EL_LINK1 box that tail-point test tunnels through');
    ok(rOn.keptRef, 'checkSegment probeOnly leaves destr.bonusRef untouched');
    const mainSrc = fs.readFileSync(path.join(ROOT, 'demo/js/sf_main.js'), 'utf8');
  }

  // gameplay options (c): SF.combatOptions.fittedHitbox defaults to false, flattens vertical hurtbox 5x, keeps bonus pickup cube, and probes wingtips
  {
    ok(SF.combatOptions.fittedHitbox === false && SF.combatOptions.hitboxScale === 1, 'fittedHitbox defaults to false / scale 1');
    world = new SF.World(mapIn(ctx, name));
    game = new SF.Game(world, { god: true });
    const sh = game.ship, P0 = game.proxy;
    sh.x = 128; sh.y = 128; sh.z = 10; sh.x_rot = 0; sh.y_rot = 0; sh.z_rot = 0; sh.savePrev();
    // A laser 0.15 cells above the fighter (well above the 0.05-cell canopy, inside the 0.25-cell cube)
    const highZ = (P0.z + Math.round(0.15 * 16777216)) | 0;
    const mkLaser = () => ({ x: P0.x, y: P0.y, z: highZ, px: P0.x, py: P0.y, pz: highZ, type: 3, counter: 10, owner: 1, beam: false });
    game.lasers.clear(); game.lasers.items.push(mkLaser());
    const hitCube = game.combat.armcol([P0]).length > 0;
    SF.combatOptions.fittedHitbox = true;
    game.lasers.clear(); game.lasers.items.push(mkLaser());
    const hitFitted = game.combat.armcol([P0]).length > 0;
    // Crystal pickup at +0.40 cells vertically still collects with fittedHitbox on (pickup cube preserved)
    const bonus = game.bonus.addBonus(P0.x, P0.y, (P0.z + Math.round(0.40 * 16777216)) | 0, 0, 0, 0, 0);
    P0.hitBy = 0; bonus.hitBy = 0;
    SF.shipCollisions([P0, bonus]);
    const crystalPaired = bonus.hitBy === P0;
    SF.combatOptions.fittedHitbox = false;
    ok(hitCube && !hitFitted, 'fittedHitbox eliminates phantom laser hits 0.15 cells above canopy');
    ok(crystalPaired, 'fittedHitbox preserves full crystal pickup catchment');
    const mainSrc = fs.readFileSync(path.join(ROOT, 'demo/js/sf_main.js'), 'utf8');
  }

  // gameplay options (d): SF.flightOptions defaults all 4 keys to false, forced false in scripted scenes, and improves micro-aim / bounce recovery
  {
    const FO = SF.flightOptions;
    ok(FO && FO.fineControl === false && FO.agileTurn === false && FO.highGrip === false && FO.softBounce === false,
      'SF.flightOptions defaults all switches to false');
    const flatRec = {
      name: 'FLIGHT_GUARD', graphics: 'EARTH',
      H_MAP: Buffer.alloc(65536, 17).toString('base64'),
      P_MAP: Buffer.alloc(16384, 0).toString('base64'),
      S_MAP: Buffer.alloc(65536, 8).toString('base64'),
    };
    const flat = new SF.World(flatRec);
    const s0 = new SF.Ship(flat, { engine: 3, control: 3, shields: 3 }); s0.spawn(128, 128, 20); s0.speed = 3200;
    const c = new SF.PlayerControls();
    for (let k = 0; k < 30; k++) { c.y = 8; s0.speed = 3200; s0.tick(c); }
    FO.fineControl = true;
    const s1 = new SF.Ship(flat, { engine: 3, control: 3, shields: 3 }); s1.spawn(128, 128, 20); s1.speed = 3200;
    for (let k = 0; k < 30; k++) { c.y = 8; s1.speed = 3200; s1.tick(c); }
    FO.fineControl = false;
    ok(s0.y_rot === 0 && SF.rotDelta(s1.y_rot) > 200, 'fineControl responds smoothly to weak stick inputs that quantisation drops');

    FO.softBounce = true;
    const sb = new SF.Ship(flat, { engine: 3, control: 3, shields: 3 }); sb.spawn(128, 128, 20);
    sb.damage = 256 + SF.DAMAGE.SLIGHT; sb.damage_counter = 30;
    let locked = 0;
    for (let k = 0; k < 35; k++) { sb.tick(new SF.PlayerControls()); if (sb.damage & 256) locked++; }
    FO.softBounce = false;
    ok(locked < 12, 'softBounce clears hill-bounce steering lock early (' + locked + ' frames vs 29)');
    const mainSrc = fs.readFileSync(path.join(ROOT, 'demo/js/sf_main.js'), 'utf8');
    // the sim reads the original's words in front of the cosine table (docs/07 quirk 10); the page steers past them
    ok(FO.steadyNose === false && [-4, -3, -2, -1].map((i) => SF.cosT(i)).join() === '0,2,0,0', 'reads in front of the cosine table: the original\'s words');
    FO.steadyNose = true;
    ok(SF.cosT(-1) === SF.cosT(1023) && SF.cosT(-4) === SF.cosT(1020), 'steadyNose reads the same angle one turn on');
    FO.steadyNose = false;
    ok(/SF\.flightOptions\.steadyNose\s*=\s*!app\.scripted/.test(mainSrc), 'the page keeps steadyNose on, scripted scenes do not');
  }

  // gameplay options (e): SF.uiOptions HUD cues default to false, forced false in scripted scenes, and probes never touch sim state
  {
    const UO = SF.uiOptions;
    const keys = ['hitDirection', 'pullUpWarn', 'firingMarkers', 'targetInfo', 'impactPipper'];
    ok(UO && keys.every((k) => UO[k] === false), 'SF.uiOptions HUD cues all default to false');
    world = new SF.World(mapIn(ctx, name));
    game = new SF.Game(world, { god: true });
    game.destr.bonusRef = 123;
    const s1 = SF.rng.s1, s2 = SF.rng.s2, digs = world.digCalls;
    const sh = game.ship, seg = { x: 0, y: 0, z: 0, t: 0 };
    let bx = SF.toFixed24(sh.x), by = SF.toFixed24(sh.y), bz = Math.round(sh.z * 16777216);
    let bvx = (sh.x_vel + (sh.x_vel >> 1)) | 0, bvy = (sh.y_vel + (sh.y_vel >> 1)) | 0, bvz = (sh.z_vel + (sh.z_vel >> 1)) | 0;
    for (let f = 0; f < 80; f++) {
      const nx = (bx + bvx) >>> 0, ny = (by + bvy) >>> 0, nz = (bz + bvz) | 0;
      bvx -= bvx >> 7; bvy -= bvy >> 7; bvz -= bvz >> 7; bvz -= 1 << 17;
      if (world.checkSegment(bx, by, bz, nx, ny, nz, seg, true) !== 0) break;
      bx = nx; by = ny; bz = nz;
    }
    ok(SF.rng.s1 === s1 && SF.rng.s2 === s2 && game.destr.bonusRef === 123 && world.digCalls === digs,
      'HUD trajectory probes leave SF.rng, destr.bonusRef, and terrain untouched');
    const mainSrc = fs.readFileSync(path.join(ROOT, 'demo/js/sf_main.js'), 'utf8');
    ok(SF.assistOptions && !SF.assistOptions.autoLevel && SF.assistOptions.terrainPullUp === undefined && SF.assistOptions.speedHold === undefined,
      'SF.assistOptions defaults autoLevel to false and omits speedHold and terrainPullUp');
    ok(!/speedHold|terrainPullUp/.test(mainSrc),
      'sf_main.js omits speedHold/terrainPullUp');
    ok(SF.controlOptions && !SF.controlOptions.predictiveMouse && !SF.controlOptions.proStickPad, 'SF.controlOptions defaults all switches to false');
    ok(SF.combatOptions.playerDamageScale === 1 && SF.combatOptions.shieldRegenScale === 1 && SF.combatOptions.fixSurvivalBug === false,
      'survivability options default to original (1x damage, 1x regen, quirk #12 preserved)');
    ok(SF.combatOptions.missileGuidance === false,
      'missileGuidance defaults to false');
    ok(SF.lockOptions && SF.lockOptions.stickyLock === false,
      'stickyLock defaults to false');
    // the presets there and back: MODERN on, then ORIGINAL puts every option back to 1995
    ok(/SF\.applySwitches\(app\.scripted \? SF\.GAMEPLAY_PRESETS\.original : app\.opts\)/.test(mainSrc), 'scripted scenes fly the original: every switch off');
    ok(Object.keys(SF.GAMEPLAY_PRESETS.original).every((k) => Object.values(SF.SWITCH_HOME).flat().includes(k)), 'every switch of the presets reaches the simulation');
    SF.applyGameplayPreset('modern');
    ok(SF.combatOptions.sweptHits === true && SF.combatOptions.fittedHitbox === true &&
       SF.combatOptions.playerDamageScale === 0.5 && SF.combatOptions.shieldRegenScale === 2 &&
       SF.combatOptions.fixSurvivalBug === true && SF.combatOptions.missileGuidance === true &&
       SF.flightOptions.fineControl === true && SF.flightOptions.agileTurn === true &&
       SF.flightOptions.highGrip === true && SF.flightOptions.softBounce === true &&
       SF.assistOptions.autoLevel === true && SF.assistOptions.speedHold === undefined &&
       SF.controlOptions.predictiveMouse === true && SF.controlOptions.proStickPad === true &&
       SF.lockOptions.stickyLock === true && SF.uiOptions.impactPipper === true && SF.uiOptions.targetInfo === true,
      'SF.applyGameplayPreset("modern") switches on the full recommended Modern set');
    SF.applyGameplayPreset('original');
    ok(SF.combatOptions.sweptHits === false && SF.combatOptions.fittedHitbox === false &&
       SF.combatOptions.playerDamageScale === 1 && SF.combatOptions.shieldRegenScale === 1 &&
       SF.combatOptions.fixSurvivalBug === false && SF.combatOptions.missileGuidance === false &&
       SF.flightOptions.fineControl === false && SF.flightOptions.softBounce === false &&
       SF.assistOptions.autoLevel === false && SF.controlOptions.predictiveMouse === false &&
       SF.lockOptions.stickyLock === false && SF.uiOptions.impactPipper === false,
      'SF.applyGameplayPreset("original") restores every option back to exact 1995 sim defaults');

    // Correction 1 guard: level flight, no steering, 500 ticks, engine 0..5, with no key, Shift, and brake:
    // MODERN's speed equals CLASSIC's on every single tick (engine 0: 256 idle / 2560 Shift; engine 1: 3072 Shift)
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo/js/sf_controls.js'), 'utf8'), ctx, { filename: 'sf_controls.js' });
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo/js/sf_assist.js'), 'utf8'), ctx, { filename: 'sf_assist.js' });
    const flatSpd = new SF.World({
      name: 'SPD_GUARD', graphics: 'EARTH',
      H_MAP: Buffer.alloc(65536, 17).toString('base64'),
      P_MAP: Buffer.alloc(16384, 0).toString('base64'),
      S_MAP: Buffer.alloc(65536, 8).toString('base64'),
    });
    const assistSpd = new SF.FlightAssist();
    let speedMismatches = 0, endIdle0 = -1, endShift0 = -1, endShift1 = -1;
    for (let eng = 0; eng <= 5; eng++) {
      for (const mode of ['idle', 'shift', 'brake']) {
        const inp = { isDown: (k) => (mode === 'shift' && k === 'ShiftLeft') || (mode === 'brake' && k === 'ControlLeft') };
        const runCurve = (preset) => {
          SF.applyGameplayPreset(preset);
          const s = new SF.Ship(flatSpd, { engine: eng, control: 0, shields: 2 });
          s.spawn(128, 128, 30);
          const ctl = new SF.PlayerControls(), out = new Int32Array(500);
          for (let t = 0; t < 500; t++) {
            ctl.update(inp);
            assistSpd.update(ctl, inp, s, flatSpd, {});
            s.tick(ctl);
            out[t] = s.speed;
          }
          return out;
        };
        const cCurve = runCurve('original'), mCurve = runCurve('modern');
        for (let t = 0; t < 500; t++) if (cCurve[t] !== mCurve[t]) speedMismatches++;
        if (eng === 0 && mode === 'idle') endIdle0 = mCurve[499];
        if (eng === 0 && mode === 'shift') endShift0 = mCurve[499];
        if (eng === 1 && mode === 'shift') endShift1 = mCurve[499];
      }
    }
    SF.applyGameplayPreset('original');
    ok(speedMismatches === 0, 'MODERN speed equals CLASSIC on every tick across engine 0..5 x {idle, Shift, brake} (0/' + (18 * 500) + ' mismatches)');
    ok(endIdle0 === 256 && endShift0 === 2560 && endShift1 === 3072,
      'engine 0 settles to 256 idle / 2560 Shift and engine 1 reaches 3072 (' + endIdle0 + ', ' + endShift0 + ', ' + endShift1 + ')');

    // Correction 3 guard: ground hits hurt exactly as in the original even with MODERN (softBounce + playerDamageScale=0.5) on
    const hillH = new Uint8Array(65536).fill(17);
    for (let y = 60; y <= 95; y++) for (let x = 80; x <= 120; x++) hillH[y * 256 + x] = 17 + Math.min(200, (96 - y) * 10);
    const hillRec = {
      name: 'HILL_DMG', graphics: 'EARTH',
      H_MAP: Buffer.from(hillH).toString('base64'),
      P_MAP: Buffer.alloc(16384, 0).toString('base64'),
      S_MAP: Buffer.alloc(65536, 8).toString('base64'),
    };
    const measureGroundHit = (preset) => {
      SF.applyGameplayPreset(preset);
      SF.rng.seed(4242, 9999);
      const s = new SF.Ship(new SF.World(hillRec), { engine: 2, control: 2, shields: 4 });
      s.spawn(100, 94.5, 0); s.z = 1.0; s.y_rot = 0; s.y_dir = 0; s.speed = 2400;
      s.tick(new SF.PlayerControls());
      const dent = s.events.find((e) => e.type === 'dent');
      return { shields: s.shields, dmg: dent ? dent.damage : -1 };
    };
    const ghClassic = measureGroundHit('original'), ghModern = measureGroundHit('modern');
    SF.applyGameplayPreset('original');
    ok(ghClassic.dmg > 0 && ghClassic.dmg === ghModern.dmg && ghClassic.shields === ghModern.shields,
      'ground hit damage in MODERN equals CLASSIC (' + ghModern.dmg + ' vs ' + ghClassic.dmg + ')');
  }
}

// ---- gameplay options as taken in: whose hits and kills the cues report, how hard a hit was in god mode, the saved preset
{
  const ctx = boot(), SF = ctx.SF, name = 'ACADEMY1_M_09M_09', world = new SF.World(mapIn(ctx, name)), game = new SF.Game(world, { god: true });
  const P = game.proxy, D = game.destr, cells = [];
  for (let g = 0; g < 16384 && cells.length < 3; g++) { const r = D.recipe(world.poly[g]); if (world.poly[g] > 0 && world.poly[g] < 59 && r && !r[3] && r[1] >= 0 && !D.replacementIds().has(world.poly[g])) cells.push(g); }
  const drain = () => { for (const l of [game.lasers, game.arsenal, game.combat, D]) l.events.length = 0; };
  const shot = (g, owner) => game.lasers.events.push({ type: 'object', x: 0, y: 0, z: 0, obj: g, power: 1, owner });
  drain(); shot(cells[0], SF.PLAYER_REF); let h = SF.playerHits(game);
  ok(h.hit === 1 && h.kill === 0, 'a laser on an object: a hit');
  D.staticExplode(cells[0], 9999); D.staticExplode(cells[1], 9999); h = SF.playerHits(game, h);
  ok(h.hit === 1 && h.kill === 1, 'the object the shot destroyed is the kill, another one that blows up in the same tick is not (' + h.kill + ')');
  drain(); D.staticExplode(cells[2], 9999); h = SF.playerHits(game, h); ok(h.hit === 0 && h.kill === 0, 'an explosion without a shot of the player: nothing');
  drain(); shot(cells[0], SF.PLAYER_REF); D.staticExplode(cells[0], 9999); h = SF.playerHits(game, h); ok(h.hit === 1 && h.kill === 0, 'shot-up rubble is no kill');
  drain(); shot(cells[2], 77); h = SF.playerHits(game, h); ok(h.hit === 0, "a ground gun's laser is not the player's hit");
  const foe = { shields: 0 }, C = game.combat.events; drain();
  C.push({ type: 'laserHit', ship: foe, player: false, owner: SF.PLAYER_REF }, { type: 'laserHit', ship: foe, player: false, owner: SF.PLAYER_REF }, { type: 'laserHit', ship: { shields: 5 }, player: false, owner: 900 },
    { type: 'laserHit', ship: P, player: true, owner: 900 }, { type: 'missileHit', m: { owner: 900 }, o: P }, { type: 'missileHit', m: { owner: P }, o: { shields: 9 } });
  h = SF.playerHits(game, h); ok(h.hit === 3 && h.kill === 1, 'craft: two lasers and a missile of the player hit, one craft down (' + h.hit + ', ' + h.kill + ')');
  drain(); ok(SF.playerHits(game, h).hit === 0, 'nothing left after the lists are drained');
  // the event names the shooter: a salvo of two guns points at both
  const L1 = game.lasers.add(P.x, P.y, P.z, 0, 0, 0, 0, 0, 2, 900, 1), L2 = game.lasers.add(P.x, P.y, P.z, 0, 0, 0, 0, 0, 2, 1801, 1);
  game.combat.laserHits([L1, P, L2, P]); const who = C.filter((e) => e.type === 'laserHit').map((e) => e.owner);
  ok(who.join() === '900,1801', 'laserHit events carry their shooter (' + who.join() + ')');
  const at = SF.attackerAt(900); ok(at.x === (900 & 127) * 2 && at.y === (900 >> 7) * 2 && SF.attackerAt(SF.PLAYER_REF) === null && SF.attackerAt(null) === null && SF.attackerAt({ x: 3 * 16777216, y: 5 * 16777216 }).y === 5, 'attackerAt: a gun by its cell, a ship by its place, else none');

  const hillH = new Uint8Array(65536).fill(17); for (let y = 60; y <= 95; y++) for (let x = 80; x <= 120; x++) hillH[y * 256 + x] = 17 + Math.min(200, (96 - y) * 10);
  const dentOf = (god) => { SF.rng.seed(4242, 9999); const s = new SF.Ship(new SF.World({ name: 'H', graphics: 'EARTH', H_MAP: Buffer.from(hillH).toString('base64'), P_MAP: Buffer.alloc(16384).toString('base64'), S_MAP: Buffer.alloc(65536, 8).toString('base64') }), { engine: 2, control: 2, shields: 4 });
    s.god = god; s.spawn(100, 94.5, 0); s.z = 1; s.y_rot = s.y_dir = 0; s.speed = 2400; s.tick(new SF.PlayerControls()); return s.events.find((e) => e.type === 'dent'); };
  const d0 = dentOf(false), d1 = dentOf(true);
  ok(d0.damage > 0 && d0.impact === d0.damage && d1.damage === 0 && d1.impact === d0.impact && d1.depth === d0.depth, 'god mode takes no damage but keeps the strength of the hit (' + d1.damage + ', ' + d1.impact + ')');

  // a crash in MODERN: softBounce must not rattle the ship along the hill (the same 40 dives, hands off, 3 s after the first hit)
  const crash = (preset) => {
    let seed = 0x51f15e, n = 0; const R = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296; SF.applyGameplayPreset(preset);
    for (let i = 0; i < 40; i++) {
      const w = new SF.World(mapIn(ctx, name)), g = new SF.Game(w, { god: true, perf: SF.resetPerformance() }), s = g.ship, c = new SF.PlayerControls(); s.x = 24 + R() * 208; s.y = 24 + R() * 208; s.z = w.findHeight(s.x, s.y) / 8 + 3 + R() * 3;
      s.x_rot = s.x_dir = Math.floor(R() * SF.ROT); s.y_rot = s.y_dir = (-Math.round((5 + R() * 30) / 360 * SF.ROT)) & SF.ROT_LIMIT; s.speed = 800 + R() * 2200; s.savePrev();
      for (let t = 0, t0 = -1; t < 200 && (t0 < 0 || t < t0 + 75); t++) { g.tick(c); if (s.events.some((e) => e.type === 'dent')) { n++; if (t0 < 0) t0 = t; } for (const l of [s, g.combat, g.lasers, g.destr, g.bonus, g.arsenal]) l.events.length = 0; }
    }
    return n;
  };
  const crC = crash('original'), crM = crash('modern'); SF.applyGameplayPreset('original');
  ok(crM > 20 && crM <= crC * 1.5, 'the same dives hit the hill about as often in MODERN as in CLASSIC, not twice as often (' + crM + ' hits, CLASSIC ' + crC + '; over 1,185 dives on 8 maps 2.73 and 2.61 each)');

  // options read back from the browser
  const M = SF.GAMEPLAY_PRESETS.modern, K = SF.GAMEPLAY_PRESETS.classic, Z = SF.GAMEPLAY_PRESETS.original, sync = (o) => SF.syncGameplayPreset(Object.assign({}, o));
  ok(sync(Object.assign({}, K, { gameplay: 'modern' })).agileTurn === true && SF.detectGameplayPreset(sync(Object.assign({}, K, { gameplay: 'modern' }))) === 'modern', 'a saved MODERN gets every switch of today\'s MODERN');
  ok(sync(Object.assign({}, M, { gameplay: 'classic' })).agileTurn === false, 'a saved CLASSIC gets today\'s CLASSIC');
  ok(Object.keys(Z).every((k) => Z[k] === (/Scale$/.test(k) ? 1 : false)) && Object.keys(M).join() === Object.keys(Z).join() && Object.keys(K).join() === Object.keys(Z).join(), 'ORIGINAL is everything off, and all three name the same switches');
  ok(sync(Object.assign({}, Z, { gameplay: 'custom' })).gameplay === 'original', 'everything off is ORIGINAL 1995');
  const mix = sync(Object.assign({}, M, { agileTurn: false, gameplay: 'custom' })); ok(mix.gameplay === 'custom' && mix.agileTurn === false && mix.stickyLock === true, 'a hand-made mix keeps its switches');
  ok(sync(Object.assign({}, M, { gameplay: 'custom' })).gameplay === 'modern' && sync(Object.assign({}, K, { gameplay: 'toString' })).gameplay === 'classic', 'a mix equal to a preset, or a name nobody knows, is named by its switches');
}

// ---- a field with the name of a method hides the method: the page breaks only when somebody calls it (found by flying, 2026-12-22)
{
  const hit = [];
  for (const f of fs.readdirSync(path.join(ROOT, 'demo/js')).filter((q) => /\.js$/.test(q))) {
    const t = fs.readFileSync(path.join(ROOT, 'demo/js', f), 'utf8').replace(/\/\/.*$/gm, '');
    for (const m of t.matchAll(/^( *)class (\w+)[^{]*\{([\s\S]*?)^\1\}/gm)) {
      const names = new Set([...m[3].matchAll(new RegExp('^' + m[1] + '  (?:async )?(\\w+)\\([^)]*\\) \\{', 'gm'))].map((q) => q[1]).filter((n) => !/^(constructor|if|for|while|switch|catch)$/.test(n)));
      for (const n of names) if (new RegExp('this\\.' + n + '\\s*=(?![=>])(?!\\s*this\\.' + n + '\\.bind)').test(m[3])) hit.push(f + ' ' + m[2] + '.' + n);
    }
  }
  ok(hit.length === 0, 'no field has the name of a method of its class ' + hit.join(', '));
}

// ---- the look never touches the simulation (CONTRACTS C23, C29): view modules draw no SF.rng, the view's random
// numbers are Math.random, and the drawn sea bed only ever goes DOWN from H_MAP (land, pads and floor keep their height)
{
  // the simulation may; every other file of the page may not (a new file is in this list by itself)
  const SIM = new Set('core world player weapons ships destruction crystals combat mission fighters battle game'.split(' ').map((n) => 'sf_' + n));
  const VIEW = [...fs.readFileSync(path.join(ROOT, 'demo/index.html'), 'utf8').matchAll(/<script\s+src="js\/([^"]+)\.js"/g)].map((m) => m[1]).filter((f) => !SIM.has(f));
  ok(VIEW.length > 60 && VIEW.includes('sf_main') && VIEW.includes('sf_gfx'), 'the files of the picture, the sound and the menus: ' + VIEW.length);
  const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const bad = VIEW.filter((f) => /SF\.rng\s*\.\s*(next|value|seed|init)|SF\.rng\s*\(/.test(strip(fs.readFileSync(path.join(ROOT, 'demo/js/' + f + '.js'), 'utf8'))));
  ok(bad.length === 0, 'view modules never draw SF.rng ' + JSON.stringify(bad));
  const c = { console, Math, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float32Array, Map, Set, performance, Buffer, atob: (b) => Buffer.from(b, 'base64').toString('binary') };
  c.globalThis = c; c.window = c; c.self = c; vm.createContext(c);
  for (const f of ['demo/vendor/three.min.js', 'demo/js/sf_core.js', 'demo/js/sf_world.js', 'demo/js/sf_fields.js', 'demo/maps/EARTH1_E_11E_11.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
  const W = new c.SF.World(c.SF_MAPS.EARTH1_E_11E_11), before = Buffer.from(W.height).toString('hex'), F = new c.SF.Fields({}); F.setWorld(W);
  let up = 0, land = 0, deep = 0, roads = 0; const K = c.SF.CELLKIND;
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const i = (y << 8) | x, d = W.height[i] - 17 - F.renderY(x, y); if (d < -1e-6) up++; if (F.kinds[i] !== K.SEA && F.kinds[i] !== K.COAST && Math.abs(d) > 1e-6) land++; if (F.kinds[i] === K.SEA && F.renderY(x, y) > c.SF.WATER_Y - 0.5) deep++; if (F.road[i]) roads++; }
  ok(up === 0 && land === 0, 'drawn ground = H_MAP on land, never above it at sea (' + up + ', ' + land + ')');
  ok(deep === 0, 'every sea cell is drawn under the water plane (' + deep + ')');
  ok(roads > 400, 'road strips found on EARTH1 (' + roads + ')');
  ok(F.renderY(256, 40) === F.renderY(0, 40) && F.renderY(-1, 40) === F.renderY(255, 40), 'fields wrap');
  ok(Buffer.from(W.height).toString('hex') === before, 'the fields leave the simulation map untouched');
}

// ---- several helpers build side by side: no file may keep the marks of an unfinished merge
{
  const bad = [], look = (d) => { for (const f of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const r = d + '/' + f.name; if (f.isDirectory()) { if (!/vendor|maps|fixtures|archive|__pycache__/.test(f.name)) look(r); } else if (/\.(js|css|html|py|md|json)$/.test(f.name) && /^(<{7}|>{7}) /m.test(fs.readFileSync(path.join(ROOT, r), 'utf8'))) bad.push(r); } };
  for (const d of ['demo', 'tests', 'tools', 'docs']) look(d); ok(!bad.length, 'no file keeps the marks of an unfinished merge' + (bad.length ? ': ' + bad.join(', ') : ''));
}

console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
