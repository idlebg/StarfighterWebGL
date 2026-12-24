// tools/release_shots.js — the pictures of the README, the changelog and the posts that are not in the guide: real play of this version on ULTRA, taken again with
// one command. It uses the page, the clock and the pilot of tools/guide_shots.js, so a flight is the same every time and a moment is found again.
//
//   node tools/release_shots.js                       all of them, 1600 x 900 -> docs/screens/release/shots/
//   node tools/release_shots.js --only dig,battle     some jobs
//   ... --size 2560x1440 --out DIR                    larger, for posters and banners
//   ... --scout                                       a job writes a row of pictures to choose from (NAME_nnnn), instead of its one moment
//   node tools/release_shots.js --art [key,planet]    the pictures behind the banners and the head of the README, each in its own shape (see ART below) -> docs/screens/release/clean/
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { page, oldHand, jpegs } = require('./guide_shots.js');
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
(async () => {
  if (has('art')) { const v = arg('art', ''); return art(v && !v.startsWith('--') ? v.split(',') : Object.keys(ART)); }
  const names = arg('only', Object.keys(JOBS).join()).split(','), bad = [];
  await Promise.all(names.map((n) => JOBS[n]().catch((e) => bad.push(n + ': ' + String(e.message).slice(0, 300)))));
  if (taken.length) console.log(jpegs(taken.sort(), OUT, { size: SIZE, most: SIZE[0] > 1600 ? 900 : 400 })); fs.rmSync(TMP, { recursive: true, force: true });
  if (bad.length) { console.log('NOT GOOD: ' + bad.join('\n')); process.exitCode = 1; }
})();
