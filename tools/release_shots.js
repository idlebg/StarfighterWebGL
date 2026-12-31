// tools/release_shots.js — the pictures of the README, the changelog and the posts that are not in the guide: real play of this version on ULTRA, taken again with
// one command. It uses the page, the clock and the pilot of tools/guide_shots.js, so a flight is the same every time and a moment is found again.
//
//   node tools/release_shots.js                       all of them, 1600 x 900 -> docs/screens/release/shots/
//   node tools/release_shots.js --only dig,battle     some jobs
//   ... --size 2560x1440 --out DIR                    larger, for posters and banners
//   ... --scout                                       a job writes a row of pictures to choose from (NAME_nnnn), instead of its one moment
//   node tools/release_shots.js --art [key,planet]    the pictures behind the banners and the head of the README, each in its own shape (see ART below) -> docs/screens/release/clean/
//   node tools/release_shots.js --pairs [low-ice,...]  the same moment in the version before and in this one, for the entry of the changelog (see PAIRS below) -> docs/screens/release/rc2/
//   node tools/release_shots.js --stills [world-earth] single scenes of the look bench without the display (see STILLS below) -> docs/screens/release/clean/
//   node tools/release_shots.js --moments [mega,dock]  single moments of real play, 2560 x 1440 (see MOMENTS below; megaship.jpg and docking.jpg for two cards) -> docs/screens/release/clean/
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { page, oldHand, jpegs, look } = require('./guide_shots.js'), { open, copyOf } = require('./page_driver.js');
look('ultra');
const a = process.argv.slice(2), arg = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, has = (n) => a.includes('--' + n), scout = has('scout');
const OUT = path.resolve(arg('out', path.join(__dirname, '../docs/screens/release/shots'))), SIZE = arg('size', '1600x900').split('x').map(Number), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sf_release_')), taken = [];
const full = (o) => Object.assign({ gameplay: 'modern' }, o), hand = (o) => oldHand(Object.assign({ level: 4 }, o)), shot = async (t, name) => { taken.push(await t.shot(name, TMP)); };
const bare = "(()=>{for(const id of ['footer','sf-fps'])if(document.getElementById(id))document.getElementById(id).style.display='none';return 1;})()";
// a row of moments, or the one that was chosen
const row = async (t, name, at, from, to, step) => { if (scout) for (let n = from; n <= to; n += step) { await t.fly(n); await shot(t, name + '_' + String(n).padStart(4, '0')); if (await t.ev('FLY.over')) return; } else { await t.fly(at); await shot(t, name); } };

const JOBS = {
  // two moments of whole missions, flown by the pilot of tests/pilot.js
  mission: async () => { const t = await page('', { size: SIZE, storage: oldHand({ level: 3 }) }); try { await t.mission('M/15', { skill: 2, seed: 1 }); await t.ev('G.quiet()'); await row(t, 'mission', 550, 250, 1100, 50); } finally { await t.close(); } },
  wingmen: async () => { const t = await page('', { size: SIZE, storage: oldHand({ level: 3 }) }); try { await t.mission('T/7', { skill: 2, seed: 1 }); await t.ev('G.quiet()'); await row(t, 'wingmen', 400, 250, 1100, 50); } finally { await t.close(); } },
  // the strongest laser and four pods go through a mountain; the ship moves on as the way opens
  dig: async () => {
    const t = await page('?hud=0', { size: SIZE, storage: hand({ level: 7, options: full({}) }) });
    try {
      await t.roam('EARTH1_E_11E_11', { hour: 17.2 }); await t.ev(bare); await t.ev('G.quiet()');
      await t.ev(`(()=>{const A=SF.app,W=A.world,s=A.ship,H=23,q=H*Math.PI/32,ux=-Math.sin(q),uy=-Math.cos(q);let k=0;s.god=true;s.perf.weapons[0]=7;SF.app.ui.hidden=true;const open=()=>{for(let d=0;d<=2.2;d+=0.25)if(W.findHeight((179.2+ux*(k+d)+256)%256,(164.2+uy*(k+d)+256)%256)/8>0.9)return false;return true;};
        A._pin=()=>{if(open())k+=0.12;s.x=(179.2+ux*k+256)%256;s.y=(164.2+uy*k+256)%256;s.z=0.95;s.x_rot=H<<14;s.y_rot=s.z_rot=0;s.x_dir=s.x_rot;s.y_dir=0;s.speed=700;s.shields=200;s.savePrev();};FLY.held.add('Space');return 1;})()`);
      await row(t, 'dig', 52, 40, 160, 12);
    } finally { await t.close(); }
  },
  // the evening battle of two fleets. The camera stands where we put it: AT cells from an enemy cruiser, AZ degrees round from its nose, UP cells over it
  battle: async () => {
    const t = await page('', { size: SIZE, storage: hand({ options: full({}) }) }), cam = (at, az, up, fov, aim) => `(()=>{const L=SF.app.ships.items.filter((e)=>e.alive&&e.kind==='big'&&e.sdb&&e.sdb.side===0),P=16777216;if(!L.length)return 'no cruiser';const e=L[1]||L[0],q=SF.rotToRad(e.xr)+${az}*Math.PI/180,x=e.x/P-Math.sin(q)*${at},y=e.y/P-Math.cos(q)*${at},z=e.z/P+${up},dx=e.x/P-x,dy=e.y/P-y,D=180/Math.PI;G.look(SF.wrap(x),SF.wrap(y),z,Math.atan2(-dx,-dy)*D+${aim || 0},Math.atan2(e.z/P-z,Math.hypot(dx,dy))*D,${fov});return L.length+' cruisers, friends near: '+SF.app.ships.items.filter((f)=>f.alive&&f.kind==='fighter'&&f.sdb&&f.sdb.side===1&&Math.hypot(SF.wrapDelta(f.x/P-e.x/P),SF.wrapDelta(f.y/P-e.y/P))<8).length;})()`;
    try {
      await t.battle({ map: 'ACADEMY1_BLNKBLNK', friend: { fighters: 8, type: 19, big: 2 }, enemy: { fighters: 8, type: 16, big: 2 }, rule: 'last', mode: 'watch', seed: 3, hour: 18.4 }, {}); await t.ev(bare); await t.press('KeyT');
      if (scout) for (const n of [1184, 1188, 1192]) { await t.fly(n); for (const [i, c] of [[7, -35, 0.2, 58, -10], [8, -50, 1.0, 50, -6], [7.5, -42, -0.2, 54, -8]].entries()) { console.log(n, i, await t.ev(cam(...c))); await t.draw(700); await shot(t, 'battle_' + n + '_' + i); } }
      else { await t.fly(1188); await t.ev(cam(7.5, -42, -0.2, 54, -8)); await t.draw(700); await shot(t, 'battle'); }
    } finally { await t.close(); }
  },
  // free roam: the hour and the weather as one likes
  free: async () => { const t = await page('?hud=0', { size: SIZE, storage: hand({ options: full({}) }) }); try { await t.roam('WARRIOR1_BLNKBLNK', { hour: 16.6, weather: 'shower' }); await t.ev(bare); await t.ev('G.quiet()'); await t.ev('G.put(69,61,G.land(69,61)+2.2,20,-3,-12,2400)'); await row(t, 'free', 28, 20, 200, 30); } finally { await t.close(); } },
  snow: async () => { const t = await page('?hud=0', { size: SIZE, storage: hand({ options: full({}) }) }); try { await t.roam('ICE_MININGST', { hour: 7.0 }); await t.ev(bare); await t.ev('G.quiet()'); await t.ev('G.put(87,38,G.land(87,38)+1.4,180,-2,10,2800)'); await row(t, 'snow', 170, 20, 200, 30); } finally { await t.close(); } },
  dusk: async () => { const t = await page('?hud=0', { size: SIZE, storage: hand({ options: full({}) }) }); try { await t.roam('EARTH1_E_11E_11', { hour: 18.7 }); await t.ev(bare); await t.ev('G.quiet()'); await t.ev('G.put(150,190,0.7,0,0,-14,3000)'); await row(t, 'dusk', 22, 20, 200, 30); } finally { await t.close(); } },
  // the glass cockpit in the mission with friends
  cockpit: async () => { const t = await page('', { size: SIZE, storage: oldHand({ level: 3, options: { view: 'cockpit', cockpit: 'glass' } }) }); try { await t.mission('T/7', { skill: 2, seed: 1 }); await t.ev('G.quiet()'); await row(t, 'cockpit', 480, 240, 640, 40); } finally { await t.close(); } },
};
// ---- the pictures behind the banners and the head of the README: a moment of real play, then the camera of the photo mode beside the ship (t.lens: so far ahead, to the right
// and above it, looking at a point given the same way; the opening in degrees. Which way the ship moves in the picture when a number grows depends on where
// the camera stands, before or behind the ship: try it small first). Each has the shape of the place it is for, so nothing has to be cut out of a wide picture and
// the ship is large. One page per scene and size; several cameras look at the same moment.
//   node tools/release_shots.js --art                 all of them -> docs/screens/release/clean/ (as large as they are taken)
//   node tools/release_shots.js --art key,planet      some
const DIG = `(()=>{const A=SF.app,W=A.world,s=A.ship,H=23,q=H*Math.PI/32,ux=-Math.sin(q),uy=-Math.cos(q);let k=0;s.god=true;s.perf.weapons[0]=7;SF.app.ui.hidden=true;const open=()=>{for(let d=0;d<=2.2;d+=0.25)if(W.findHeight((179.2+ux*(k+d)+256)%256,(164.2+uy*(k+d)+256)%256)/8>0.9)return false;return true;};
  A._pin=()=>{if(open())k+=0.12;s.x=(179.2+ux*k+256)%256;s.y=(164.2+uy*k+256)%256;s.z=0.95;s.x_rot=H<<14;s.y_rot=s.z_rot=0;s.x_dir=s.x_rot;s.y_dir=0;s.speed=700;s.shields=200;s.savePrev();};FLY.held.add('Space');return 1;})()`;
const SCENES = {
  // through the mountain, as the job `dig`: the strongest laser, the trench glows
  dig: async (size, tick) => { const t = await page('?hud=0', { size, storage: hand({ level: 7, options: full({}) }) }); await t.roam('EARTH1_E_11E_11', { hour: 17.2 }); await t.ev(bare); await t.ev('G.quiet()'); await t.ev(DIG); await t.fly(tick || 56); return t; },
  dig50: (size) => SCENES.dig(size, 50),      // a moment earlier: no burning rock falls through the picture
  // the first mission in space, before the fight begins: the planet with its rings in full
  t8early: async (size) => { const t = await page('?hud=0', { size, storage: hand({ level: 6, options: full({}) }) }); await t.mission('T/8', { skill: 2, seed: 1 }); await t.ev(bare); await t.ev('G.quiet()'); await t.fly(120); return t; },
  // the coast of Warrior, a little before sunset
  coast: async (size) => { const t = await page('?hud=0', { size, storage: hand({ level: 6, options: full({}) }) }); await t.roam('WARRIOR1_BLNKBLNK', { hour: 17.6 }); await t.ev(bare); await t.ev('G.quiet()'); await t.ev('G.put(69,61,G.land(69,61)+2.2,20,-3,-12,2400)'); await t.fly(28); return t; },
};
// name of the page: [scene, size, [file, ahead, right, up, at: ahead, right, up, opening], ...]
const ART = {
  key: ['dig', [2560, 1440], ['key', -0.42, -0.30, 0.17, 2.0, 0.55, -0.02, 46], ['key-right', -0.5, 0.36, 0.12, 2.2, -0.9, 0.05, 42]],
  // for the card of a shared link: X writes the title of the page over the lowest fifth of the picture and rounds its corners, so the ship flies higher here
  card: ['dig50', [2560, 1280], ['card', -0.46, -0.32, 0.3, 2.0, 0.55, -0.75, 46]],
  'key-tall': ['dig', [1440, 2560], ['key-tall', -0.75, 0.0, 0.42, 1.6, 0, -0.42, 52]],
  'key-port': ['dig', [1728, 2160], ['key-port', -0.8, 0.0, 0.45, 1.6, 0, 0.05, 54]],
  planet: ['t8early', [2560, 1440], ['planet', -0.6, 0.35, 0.15, 2.0, -0.3, 0.1, 46]],
  'planet-port': ['t8early', [1728, 2160], ['planet-port', -0.62, 0.2, 0.2, 2.0, -0.62, 0.2, 52]],
  coast: ['coast', [2560, 1440], ['cloud', 0.36, -0.36, -0.15, 0.0, -0.02, 0.04, 40], ['coast', -0.7, -0.5, 0.2, 2.5, 1.0, 0.0, 50]],
  'cloud-port': ['coast', [1728, 2160], ['cloud-port', 0.6, -0.5, -0.25, 0, 0, 0.05, 38]],
  sundown: ['coast', [3000, 1000], ['sundown', -0.5, 0.36, 0.14, 2.5, -1.0, 0.02, 34], ['guide-head', 0.36, -0.36, -0.15, 0.0, -0.16, 0.05, 34]],
};
const art = async (names) => {
  const out = path.resolve(arg('out', path.join(__dirname, '../docs/screens/release/clean'))), bad = [];
  await Promise.all(names.map(async (n) => { if (!ART[n]) { bad.push('no page called ' + n + ': ' + Object.keys(ART).join(' ')); return; } const [scene, size, ...lenses] = ART[n]; let t; try { t = await SCENES[scene](size); for (const [file, ...l] of lenses) { await t.lens(...l); taken.push(await t.shot(file, TMP)); } } catch (e) { bad.push(n + ': ' + String(e.message).slice(0, 300)); } finally { if (t) await t.close(); } }));
  if (taken.length) console.log(jpegs(taken.sort(), out, { size: null, quality: 90, most: 1100 })); fs.rmSync(TMP, { recursive: true, force: true });
  if (bad.length) { console.log('NOT GOOD: ' + bad.join('\n')); process.exitCode = 1; }
};
// ---- a scripted scene of the look bench (python tools/screens.py --list) as a clean picture: no display, no hint, no footer. root: another copy of the game.
// --wait MS: how long after the scene's end the picture is taken (sooner, when the scene goes on to something that shall not be in it)
const tidy = "(()=>{for(const id of ['footer','sf-fps','sf-hint','ui-prompt'])if(document.getElementById(id))document.getElementById(id).style.display='none';return 1;})()";
const still = async (scene, q, size, root, file) => {
  const p = await open((/^\?/.test(scene) ? scene : '?scene=' + scene) + '&quality=' + q + '&hud=0', Object.assign({ size, file: true }, root ? { root } : null));
  try { await p.ready(); await p.until('/SCENE DONE/.test(document.title)', 300000); await p.eval(tidy); await p.wait(+arg('wait', q === 'ultra' ? 5000 : 2500)); const lvl = await p.eval('SF.gfx.quality.id'); if (lvl !== q) throw new Error('the page fell to ' + lvl + ' (asked for ' + q + '): the card has no room for it at this size'); await p.shot(file); if (p.errors.length) console.log(scene, q, 'the page reported:', p.errors[0].slice(0, 200)); } finally { await p.close(); }
  return file;
};
// ---- moments of real play for a pair: the flight has its own random numbers and the same pilot, so both copies stand at the same moment. (t: the page of tools/guide_shots.js; an
// ULTRA page of this version has its bodies of gas before the flight goes on, page_driver.js gas())
const MOMENTS = {
  // the mega bomb over the academy, as picture 04-bomb of the guide; a little later, when the cloud stands
  bomb: async (t) => { await t.roam('ACADEMY1_M_09M_09', {}); await t.ev(bare); await t.ev('G.quiet()'); await t.ev('SF.app.ship.perf.weapons[3]=5,FLY.each=()=>{SF.app.ctrl.weapon=3;},G.pin(106,140,9,0,-8,0,1500)'); await t.fly(50); await t.ev("G.free(),FLY.held.add('Space'),1"); await t.fly(52); await t.ev("FLY.held.delete('Space')"); await t.fly(+arg('tick', 100)); },
  // the first mission in space before the fight: the ringed planet, seen from beside the ship
  space: async (t) => { await t.mission('T/8', { skill: 2, seed: 1 }); await t.ev(bare); await t.ev('G.quiet()'); await t.fly(+arg('tick', 120)); await t.lens(-0.6, 0.35, 0.15, 2.0, -0.3, 0.1, 46); },
  // through the mountain: the trench glows, the ship before it
  dig: async (t) => { await t.roam('EARTH1_E_11E_11', { hour: 17.2 }); await t.ev(bare); await t.ev('G.quiet()'); await t.ev(DIG); await t.fly(+arg('tick', 56)); await t.lens(-0.42, -0.30, 0.17, 2.0, 0.55, -0.02, 46); },
  // the coast of Warrior a little before sunset, seen from beside the ship: the sea before a brick tower (the art picture `coast`)
  coast: async (t) => { await t.roam('WARRIOR1_BLNKBLNK', { hour: 17.6 }); await t.ev(bare); await t.ev('G.quiet()'); await t.ev('G.put(69,61,G.land(69,61)+2.2,20,-3,-12,2400)'); await t.fly(+arg('tick', 28)); await t.lens(-0.7, -0.5, 0.2, 2.5, 1.0, 0.0, 50); },
  // the megaship low over the sea (T/3, as picture 04-megaship of the guide), seen from behind and beside; and the way home: frames of light before the mothership's gate (T/1, as 05-docking)
  mega: async (t) => { await t.mission('T/3', { skill: 2, seed: 1 }); await t.ev(bare); await t.ev('G.quiet()'); await t.fly(60); await t.ev('SF.app.bonus.megaStart(40),1'); await t.fly(+arg('tick', 130)); await t.lens(...arg('lens', '-0.9,0.7,0.3,0.6,0,0,40').split(',').map(Number)); },
  dock: async (t) => { await t.mission('T/1', { skill: 1, gems: 0 }); await t.ev(bare); await t.ev('G.quiet()'); await t.fly(80); await t.when("SF.app.dock.state==='way'&&SF.app.dock.left<11.5"); await t.lens(...arg('lens', '-0.7,-0.6,0.3,5,0.6,0.3,50').split(',').map(Number)); },
  // rain in the evening sun over the coast of Warrior: sea, tower, clouds
  shower: async (t) => { await t.roam('WARRIOR1_BLNKBLNK', { hour: 16.6, weather: 'shower' }); await t.ev(bare); await t.ev('G.quiet()'); await t.ev('G.put(69,61,G.land(69,61)+2.2,20,-3,-12,2400)'); await t.fly(+arg('tick', 28)); },
};
const moment = async (name, q, size, root, file) => {
  const t = await page('?hud=0', Object.assign({ size, storage: hand({ level: name === 'space' || name === 'coast' || name === 'mega' ? 6 : name === 'dig' ? 7 : name === 'dock' ? 3 : 4, options: full({ fighters: false }), quality: q }) }, root ? { root } : null));
  try { await MOMENTS[name](t); await t.wait(q === 'ultra' ? 2500 : 800); const lvl = await t.ev('SF.gfx.quality.id'); if (lvl !== q) throw new Error('the page fell to ' + lvl + ' (asked for ' + q + ')'); return await t.shot(path.basename(file, '.png'), path.dirname(file)); } finally { await t.close(); }
};
// ---- the pairs of the changelog's entry: name: [scene or moment, level]. "then" comes from a copy of the version before (git worktree add --detach .claude/worktrees/rc1 v1.0.0-rc.1; --before DIR),
// "now" from this one. LOW as a screen of 1920 x 1080 shows it; ULTRA is taken at 2560 x 1440 (--big 1920x1080: smaller, when the card has no room), because smoke shows a pattern of dots in
// its own pixels. Both are saved 1600 x 900
const PAIRS = {
  'ultra-coast': ['@coast', 'ultra'], 'low-coast': ['@coast', 'low'], 'ultra-bomb': ['@bomb', 'ultra'], 'ultra-space': ['@space', 'ultra'], 'ultra-dig': ['@dig', 'ultra'], 'ultra-shower': ['@shower', 'ultra'], 'low-dig': ['@dig', 'low'], 'low-shower': ['@shower', 'low'],
  'low-canyon': ['look-canyon', 'low'], 'low-deck': ['look-death-deck', 'low'], 'low-ice': ['look-snow', 'low'], 'low-chem': ['look-chem-low', 'low'], 'low-plastic': ['look-plastic-low', 'low'], 'low-islands': ['look-islands', 'low'],
  'ultra-sea': ['look-planet-warrior', 'ultra'], 'ultra-base': ['look-base', 'ultra'], 'ultra-ice': ['look-snow', 'ultra'], 'ultra-storm': ['look-planet-storm', 'ultra'], 'ultra-night': ['look-planet-warrior-night', 'ultra'],
  'ultra-water': ['look-water-sun', 'ultra'], 'ultra-sunset': ['look-sunset', 'ultra'], 'ultra-fighters': ['look-fighters', 'ultra'], 'ultra-lava': ['look-lava', 'ultra'],
  'ultra-rig': ['look-planet-earth2', 'ultra'], 'ultra-away': ['look-water-away', 'ultra'], 'ultra-wake': ['look-wake', 'ultra'],      // (rig: the oil rig and the islands of workshop/picture's pairs)
  'ultra-canyon': ['look-canyon', 'ultra'], 'ultra-deck': ['look-death-deck', 'ultra'], 'ultra-islands': ['look-islands', 'ultra'], 'ultra-tower': ['look-towers', 'ultra'],
};
const pairs = async (names) => {
  const out = path.resolve(arg('out', path.join(__dirname, '../docs/screens/release/rc2'))), before = copyOf(arg('before', '.claude/worktrees/rc1')), bad = [], todo = [];
  for (const n of names) { if (!PAIRS[n]) { bad.push('no pair called ' + n + ': ' + Object.keys(PAIRS).join(' ')); continue; } for (const side of has('now') ? ['now'] : ['then', 'now']) todo.push([n, side]); }
  const big = arg('big', '2560x1440').split('x').map(Number);
  const go = async () => { while (todo.length) { const [n, side] = todo.shift(), [scene, q] = PAIRS[n], size = q === 'ultra' ? big : [1920, 1080], root = side === 'then' ? before : null, file = path.join(TMP, n + '-' + side + '.png'); try { taken.push(scene[0] === '@' ? await moment(scene.slice(1), q, size, root, file) : await still(scene, q, size, root, file)); console.log('  ' + n + '-' + side); } catch (e) { bad.push(n + ' ' + side + ': ' + String(e.message).slice(0, 300)); } } };
  await Promise.all(Array.from({ length: +arg('lanes', 1) }, go));
  if (taken.length) console.log(jpegs(taken.sort(), out, { size: [1600, 900], quality: 88, most: 420 })); fs.rmSync(TMP, { recursive: true, force: true });
  if (bad.length) { console.log('NOT GOOD: ' + bad.join('\n')); process.exitCode = 1; }
};
// ---- single scenes for the drawn parts of the pages (the five worlds of a card): name: [scene, level, size]
const STILLS = { base: ['look-base', 'ultra', [2560, 1440]], 'world-earth': ['look-sunset', 'ultra', [2560, 1440]], 'world-deck': ['look-death-deck', 'ultra', [2560, 1440]], 'world-ice': ['look-snow', 'ultra', [2560, 1440]], 'world-warrior': ['look-planet-warrior', 'ultra', [2560, 1440]] };
const stills = async (names) => {
  const out = path.resolve(arg('out', path.join(__dirname, '../docs/screens/release/clean'))), bad = [];
  for (const n of names) { if (!STILLS[n]) { bad.push('no still called ' + n + ': ' + Object.keys(STILLS).join(' ')); continue; } try { taken.push(await still(STILLS[n][0], STILLS[n][1], STILLS[n][2], null, path.join(TMP, n + '.png'))); console.log('  ' + n); } catch (e) { bad.push(n + ': ' + String(e.message).slice(0, 300)); } }
  if (taken.length) console.log(jpegs(taken.sort(), out, { size: null, quality: 90, most: 1100 })); fs.rmSync(TMP, { recursive: true, force: true });
  if (bad.length) { console.log('NOT GOOD: ' + bad.join('\n')); process.exitCode = 1; }
};
const moments = async (names) => {
  const out = path.resolve(arg('out', path.join(__dirname, '../docs/screens/release/clean'))), FILE = { mega: 'megaship', dock: 'docking' }, bad = [];
  for (const n of names) { if (!MOMENTS[n]) { bad.push('no moment called ' + n + ': ' + Object.keys(MOMENTS).join(' ')); continue; } try { taken.push(await moment(n, 'ultra', has('size') ? SIZE : [2560, 1440], null, path.join(TMP, (FILE[n] || n) + '.png'))); } catch (e) { bad.push(n + ': ' + String(e.message).slice(0, 300)); } }
  if (taken.length) console.log(jpegs(taken.sort(), out, { size: null, quality: 90, most: 1100 })); fs.rmSync(TMP, { recursive: true, force: true });
  if (bad.length) { console.log('NOT GOOD: ' + bad.join('\n')); process.exitCode = 1; }
};
(async () => {
  const list = (k, all) => { const v = arg(k, ''); return v && !v.startsWith('--') ? v.split(',') : Object.keys(all); };
  if (has('moments')) return moments(list('moments', { mega: 1, dock: 1 }));
  if (has('pairs')) return pairs(list('pairs', PAIRS));
  if (has('stills')) return stills(list('stills', STILLS));
  if (has('art')) { const v = arg('art', ''); return art(v && !v.startsWith('--') ? v.split(',') : Object.keys(ART)); }
  const names = arg('only', Object.keys(JOBS).join()).split(','), bad = [];
  await Promise.all(names.map((n) => JOBS[n]().catch((e) => bad.push(n + ': ' + String(e.message).slice(0, 300)))));
  if (taken.length) console.log(jpegs(taken.sort(), OUT, { size: SIZE, most: SIZE[0] > 1600 ? 900 : 400 })); fs.rmSync(TMP, { recursive: true, force: true });
  if (bad.length) { console.log('NOT GOOD: ' + bad.join('\n')); process.exitCode = 1; }
})();
