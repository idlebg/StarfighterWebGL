// tools/guide_shots.js — takes every picture of the player guide (guide/pictures/) from the running game, with one command, so that the next version
// can renew them all. Real play: a new visitor's way through the first screens, missions flown by the pilot of tests/pilot.js with the page's own
// controls, the pages of the menu as they are. HIGH, 1600 x 900, no frame rate: the level a computer with a graphics card of its own shows after it has taken the game's
// recommendation (ULTRA is for very few since 1.0.0-rc.2; page 08 shows all three side by side, page 09 a phone on LOW). The numbers on the pictures of page 03 are drawn here too.
//
//   node tools/guide_shots.js                          all of them (some minutes), then a list with the sizes
//   node tools/guide_shots.js --only first,looks       some jobs (--list names them and their pictures)
//   ... --out DIR   another folder (to look at them first) · --jobs 3   so many pages side by side · --keep   the PNGs too
//
// A job opens one page (tools/page_driver.js: the computer's own mouse is never touched; the graphics card is shared by turns) and calls
// t.shot(name) as often as it likes. A flight is the same every time it is flown (the simulation has its own random numbers and the pilot his), so
// t.fly(tick) stops at the same moment again. When the game itself has changed and a moment is no longer worth a picture: look at the flight with
//   node tools/guide_shots.js --scout T/7 --from 200 --to 900 --step 20 --out DIR      a picture every so many ticks, their number in the name
// Needs Python with Pillow for the JPEGs (quality about 86, no EXIF).
'use strict';
process.setMaxListeners(60);
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process'), { open } = require('./page_driver.js');
const ROOT = path.join(__dirname, '..'), VERSION = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ARGS = process.argv.slice(2), arg = (n, d) => { const i = ARGS.indexOf('--' + n); return i < 0 ? d : ARGS[i + 1]; }, has = (n) => ARGS.includes('--' + n);
const OUT = path.resolve(arg('out', path.join(ROOT, 'guide/pictures')));

// ---- who sits at the page. A new visitor has nothing. An old hand has a ship with some levels, some missions behind him, no name, and has read the hints
const HINTS = JSON.stringify({ launch: true, thrust: true, dock: true, crystal: true, target: true, missile: true, order: true, recipes: true, map: true, view: true });
const SHIP = (level, more) => JSON.stringify(Object.assign({ v: 1, laser: level, shields: Math.max(1, level), engine: Math.max(0, level - 1), control: Math.max(0, level - 1), stock: { atg: 12, ata: 14, bomb: 6, beam: 250, multi: 4, mine: 3, ecm: 5 }, pods: 0, xp: {}, rack: [0, 1, 3, 2], cheat: false }, more));
const done = (list, clean) => Object.fromEntries(list.map((id, i) => [id, clean ? { ticks: 2100 + 700 * i, score: 3400 + 2650 * i, clean: 1 } : { ticks: 2100 + 700 * i, score: 3400 + 2650 * i }]));
const DONE = ['T/1', 'T/2', 'T/3', 'T/4', 'T/5', 'T/7', 'T/8', 'T/10', 'E/1', 'E/6', 'E/11', 'M/7'];
let LOOK = 'high';      // the level of the pictures; tools/release_shots.js takes its show pieces on ULTRA (look('ultra'))
const oldHand = (o) => Object.assign({
  'idleStarF.options': JSON.stringify(Object.assign({ v: 2, fps: false, god: true, godMission: false, godBattle: false, fighters: true }, o && o.options)), 'idleStarF.quality': (o && o.quality) || LOOK, 'idleStarF.news': VERSION, 'idleStarF.hints': HINTS,
  'idleStarF.ship': SHIP(o && o.level != null ? o.level : 3, o && o.ship), 'idleStarF.progress': JSON.stringify({ done: done(DONE) }),
}, o && o.storage);

// ---- in the page: the pilot (his class comes out of tests/pilot.js), who has the controls and nothing else, and a clock of our own: two pictures for every step of the
// simulation, however busy the computer is, so a flight is the same each time. FLY.stopAt / cond: there everything stands still. who: { skill, seed, from (he takes the stick at this
// tick), gems (he goes for crystals within so many cells) }. G: small helpers for places and moments
const src = fs.readFileSync(path.join(ROOT, 'tests/pilot.js'), 'utf8'), PILOT = src.slice(src.indexOf('const SKILL'), src.indexOf('module.exports')).replace(/^const SKILL/, 'var SKILL');
const DRIVE = `(()=>{if(window.FLY)return true;const P24=16777216,TAU=Math.PI*2,D=Math.PI/180,wrap=(d)=>((d+128)%256+256)%256-128,wrapPi=(a)=>a-TAU*Math.floor((a+Math.PI)/TAU),clamp=(v,a,b)=>(v<a?a:v>b?b:v);${PILOT}
  const A=SF.app,L=A.loop,T=SF.TICK_MS,own=SF.Loop.prototype._frame,F=window.FLY={SF,held:new Set(),t:0,stopAt:0,cond:null,hit:false,halt:false,who:null,pilot:null,bumped:false,each:null,get sh(){return A.ship;},get P(){return A.proxy;},get g(){return A.game;},get M(){return A.game.mm;},get w(){return A.world;},get data(){return A.game.mm.data;},get mouse(){return A.mouse;},get dockHelp(){return A.dock;},get status(){return A.game.combat.status.status;},get over(){const s=this.status;return s==='missioncompleted'||s==='gameover';}};
  const isDown=A.input.isDown.bind(A.input);A.input.isDown=(c)=>F.held.has(c)||isDown(c);let game=null,k=0;
  const fresh=()=>{game=A.game;F.t=0;k=0;F.held.clear();F.weapon=undefined;F.pilot=null;const f=game.tick;game.tick=function(...q){F.t++;const flies=F.who&&game.mm&&!A.watching&&F.t>=(F.who.from||0);if(flies&&!F.pilot){const P=F.pilot=new Pilot(F,Object.assign({hand:'mouse',skill:2,wise:true,seed:1},F.who)),gem=P.crystal;if(F.who.gems)P.crystal=function(far){return gem.call(this,Math.max(far,F.who.gems));};}
    try{if(flies&&!F.over){F.pilot.think();if(F.weapon!==undefined)A.ctrl.weapon=F.weapon;}if(F.each)F.each();}catch(e){F.err=String(e.stack||e).slice(0,300);}const r=f.apply(this,q);F.bumped=false;if(game.mm)for(const e of game.mm.events)if(e.type==='bigBump')F.bumped=true;if((F.stopAt&&F.t>=F.stopAt)||(F.cond&&F.cond())){F.hit=true;F.stopAt=0;F.cond=null;A.still=true;}return r;};};
  L._frame=(now)=>{if(!A.session||A.loading||A.attract||A.translating)return own.call(L,now);requestAnimationFrame(L._frame);L.last=now;L.fps=60;if(A.game!==game)fresh();if(A.still||A.paused||A.ended||A.photo){L.render(L.acc/T,16,16);return;}if(F.halt){L.render(L.acc/T,T/2,T/2);return;}
    k=1-k;if(!k){L.acc=0;L.tick();L.ticks++;}L.acc=A.still?0:k*T/2;L.render(L.acc/T,T/2,T/2);};return true;})()`;
const HELP = `window.G={P:16777216,
  // the ship held at a place: x, y, z in cells, heading, climb, roll in degrees, speed
  pin(x,y,z,h,p,r,v){const A=SF.app;A._pin=()=>{const s=A.ship,R=SF.ROT/360;s.x=x;s.y=y;s.z=z;s.x_rot=Math.round(h*R)&SF.ROT_LIMIT;s.y_rot=Math.round((p||0)*R)&SF.ROT_LIMIT;s.x_dir=s.x_rot;s.y_dir=s.y_rot;s.z_rot=Math.round((r||0)*R)&SF.ROT_LIMIT;s.speed=v==null?1700:v;s.savePrev();};},
  free(){SF.app._pin=null;},
  // put somewhere once, then it flies
  put(x,y,z,h,p,r,v){this.pin(x,y,z,h,p,r,v);SF.app._pin();SF.app._pin=null;SF.app.chase.reset();},
  land(x,y){return Math.max(0,SF.app.world.findHeight(SF.wrap(x),SF.wrap(y)))/8;},
  look(x,y,z,h,p,fov){SF.app._look={x,y,z,h,p};if(fov){SF.app.persp.fov=fov;SF.app.persp.updateProjectionMatrix();}},
  out(){const M=SF.app.game.mm;if(M&&M.dock.status!==0){M.dock.status=0;M.dock.ship=null;M.docked=null;}},
  bare(){if(document.getElementById('g-bare'))return;const s=document.createElement('style');s.id='g-bare';s.textContent='#sf-visor,#ui-root,#ui-canvas,#footer,#sf-hint,#sf-fps{display:none!important}';document.head.appendChild(s);},      // nothing but the picture
  quiet(){for(const id of ['sf-hint','ui-prompt']){const e=document.getElementById(id);if(e)e.style.display='none';}},
  // round badges with numbers, each with a line to what it means: [n, x, y of the badge, x, y of the thing (or none), radius] in pixels of the picture of 1600 x 900
  badges(list){let c=document.getElementById('g-badges');if(c)c.remove();c=document.createElement('canvas');c.id='g-badges';const f=innerWidth/1600,q=devicePixelRatio||1;c.width=innerWidth*q;c.height=innerHeight*q;c.style.cssText='position:fixed;left:0;top:0;width:100%;height:100%;z-index:9999;pointer-events:none';document.body.appendChild(c);const X=c.getContext('2d');X.scale(q*f,q*f);X.lineCap='round';
    for(const [n,x,y,tx,ty,r] of list){const R=r||18;if(tx!=null){const a=Math.atan2(ty-y,tx-x);if(Math.hypot(tx-x,ty-y)>R+3){for(const [s,z] of [['rgba(6,10,16,0.8)',6],['#ff9a4c',2.8]]){X.strokeStyle=s;X.lineWidth=z;X.beginPath();X.moveTo(x+Math.cos(a)*R,y+Math.sin(a)*R);X.lineTo(tx,ty);X.stroke();}X.fillStyle='#ff9a4c';X.beginPath();X.arc(tx,ty,3.6,0,7);X.fill();}}
      X.fillStyle='rgba(6,10,16,0.6)';X.beginPath();X.arc(x,y,R+3,0,7);X.fill();X.fillStyle='#ff9a4c';X.beginPath();X.arc(x,y,R,0,7);X.fill();X.fillStyle='#14100a';X.font='bold '+Math.round(R*(n>9?1.12:1.3))+'px "Segoe UI", Arial, sans-serif';X.textAlign='center';X.textBaseline='middle';X.fillText(String(n),x,y+R*0.07);}return true;},
  // where a place of the map stands on the display (units)
  at(x,y,z){const V=SF.app.visor,o={x:0,y:0};return V.P.point(x,y,z,o)?[o.x,o.y]:null;}};true`;

// ---- a browser profile stays from page to page (sf_guide_profile_N in the temp folder; delete them when you like): what the graphics card has translated once it does not translate
// again, that saves up to two minutes a page. Nothing else stays: the page's own memory is emptied at the start. A slot is taken by a file with the number of its program
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function slot() {
  for (let k = 0; ; k++) {
    const dir = path.join(os.tmpdir(), 'sf_guide_profile_' + k), lock = dir + '.lock'; for (let i = 0; i < 2; i++) try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); return { dir, free() { try { fs.unlinkSync(lock); } catch (e) { /* gone */ } } }; } catch (e) { let pid = 0; try { pid = +fs.readFileSync(lock, 'utf8'); } catch (q) { /* gone meanwhile */ } if (pid && alive(pid)) break; try { fs.unlinkSync(lock); } catch (q) { /* gone */ } }
  }
}
// before the page's own scripts: an empty memory, and chance (smoke, clouds) that begins with the same number each time
const CALM = '(()=>{try{if(!sessionStorage.__clean){sessionStorage.__clean=1;localStorage.clear();}}catch(e){}let s=20261224;Math.random=()=>{s=(s*16807)%2147483647;return(s-1)/2147483646;};})()';

// ---- a page with its small vocabulary
async function page(query, o) {
  o = Object.assign({ size: [1600, 900], scale: 1, storage: oldHand() }, o); let S, p; for (let k = 0; !p; k++) { S = slot(); try { p = await open(query, Object.assign({ file: true, size: o.size, scale: o.scale, storage: o.storage, lock: 'played', before: CALM, profile: S.dir, touch: !!o.touch }, o.root ? { root: o.root } : null)); } catch (e) { S.free(); if (k > 5 || !/ProcessSingleton|profile/i.test(e.message)) throw e; await wait(2500); } }      // (the browser before it has not let go of the folder yet)
  const asked = o.storage && o.storage['idleStarF.quality'];      // the level this page was opened with: a picture of another one is no picture of ours
  const t = {
    p, ev: (s) => p.eval(s), press: (c, ms) => p.press(c, ms), wait,
    // the menu is there, and stays: nobody touches it for minutes while the computer works, and it must not begin a battle by itself
    front: async () => { await p.until('!!(window.SF && SF.app && SF.app.front && SF.app.front.screen)', 90000); await p.eval("(()=>{for(const k of ['title','missions','battle','battleown','battlesaved','pilot','result'])SF.NO_IDLE[k]=1;})()"); },
    // the choice under the hand of the menu, as a click would do it
    act: async (a, ms) => { await p.eval('SF.app.front.act(' + JSON.stringify(a) + '), 1'); await wait(ms || 700); },
    show: async (name, data, ms) => { await p.eval('SF.app.front.show(' + JSON.stringify(name) + ',' + JSON.stringify(data || {}) + '), 1'); await wait(ms || 900); },
    focus: async (act) => { await p.eval('(()=>{const F=SF.app.front,i=F.items().findIndex((e)=>e.dataset.act===' + JSON.stringify(act) + ');if(i>=0)F.setFocus(i);})()'); await wait(350); },
    opt: (k, v) => p.eval('SF.app.api.setOption(' + JSON.stringify(k) + ',' + JSON.stringify(v) + '), 1'),
    // in the air: the map is there, the picture stands at its full number of pixels
    air: async () => { await p.until('!!(window.SF && SF.app && SF.app.ship && !SF.app.loading && !SF.app.translating && !(SF.app.front && SF.app.front.isOpen) && SF.app.loop.ticks > 4)', 120000); await t.full(); await p.eval(HELP); await p.gas(); },      // (gas: an ULTRA page has its bodies of gas before the flight goes on)
    full: () => p.eval('(()=>{const A=SF.app;A.holdRes=true;A.resScale=1;A.renderer.setPixelRatio(SF.gfx.ratio?SF.gfx.ratio(SF.gfx.quality.id):Math.min(SF.gfx.quality.dpr||1,devicePixelRatio||1));A.api.resize();return true;})()'),      // (gfx.ratio: LOW draws up to two pixels a point on a phone; a copy of an older version has no such word)
    // the new picture is there after a change of the level
    settled: async () => { await wait(400); await p.until('!SF.app.translating && !SF.app.loading', 180000); await t.full(); },
    // the clock is put in before a flight that begins by the keys of the menu; arm: who will fly, and where it stands still first
    arm: async (who, n) => { await p.eval(DRIVE); await p.eval(`(()=>{FLY.who=${JSON.stringify(who || null)};FLY.stopAt=${n || 1};FLY.cond=null;FLY.hit=false;FLY.halt=false;SF.rng.seed(1234567,7654321);SF.app.still=false;return true;})()`); },
    // a flight from the menu, the same every time: who flies ({ skill, seed }, or null: nobody, then keys and places)
    start: async (js, who) => { await t.front(); await p.until('!SF.app.loading', 120000); await t.arm(who); await p.eval(`(()=>{${js};return true;})()`); await wait(400); await t.air(); },
    mission: (id, who) => t.start('SF.app.front.h.startMission(' + JSON.stringify(id) + ',false)', who === undefined ? {} : who),
    roam: (map, o) => t.start('SF.app.front.h.startFree(' + JSON.stringify(map) + ',' + JSON.stringify(o || {}) + ')', null),
    battle: (cfg, o) => t.start('SF.startBattle(SF.battleConfig(' + JSON.stringify(cfg) + '),' + JSON.stringify(o || {}) + ')', null),
    // on until tick n, and there everything stands still; when(js): until that is true, and says at which tick
    fly: async (n) => { await p.eval(`(()=>{FLY.hit=false;FLY.halt=false;FLY.cond=null;FLY.stopAt=${n};SF.app.still=false;})()`); await p.until('FLY.hit||FLY.err||FLY.over', 240000); const e = await p.eval('FLY.err'); if (e) throw new Error(e); await wait(80); },
    when: async (js, ms) => { await p.eval(`(()=>{FLY.hit=false;FLY.halt=false;FLY.stopAt=0;FLY.cond=()=>!!(${js});SF.app.still=false;})()`); await p.until('FLY.hit||FLY.err||FLY.over', ms || 240000); const e = await p.eval('FLY.err'); if (e || !(await p.eval('FLY.hit'))) throw new Error(e || 'the flight was over before this came: ' + js); await wait(80); return p.eval('FLY.t'); },
    go: () => p.eval('(()=>{FLY.hit=false;FLY.halt=false;FLY.stopAt=0;FLY.cond=null;SF.app.still=false;return true;})()'),
    more: (n) => p.eval('FLY.t').then((v) => t.fly(v + n)),
    // the simulation stands, the picture goes on for so many milliseconds (the display draws itself anew, smoke rises): for another view of the same moment
    draw: async (ms) => { await p.eval('(()=>{FLY.halt=true;SF.app.still=false;})()'); await wait(ms || 900); await p.eval('SF.app.still=true,1'); await wait(80); },
    // from behind, or one look of the cockpit, at the moment where everything stands
    view: async (look, ms) => { await p.eval(look === 'behind' ? "SF.app.cam='chase',SF.app.lookQ=null,SF.app.chase.reset(),1" : "SF.app.cam='cockpit',SF.app.lookQ='" + look + "',SF.app.chase.reset(),1"); await t.draw(ms || 1300); },
    // a picture from outside, through the camera of the photo mode: f ahead, r to the right, u above the own ship (cells), looking at the point f1, r1, u1; fov: its opening in degrees
    lens: async (f, r, u, f1, r1, u1, fov) => {
      await p.eval(`(()=>{const A=SF.app,F=SF.photo;if(!F.on){A.still=false;F.enter(A);}const s=A.pose,a=SF.rotToRad(A.ship.x_rot),P=(f,r)=>[s.x-Math.sin(a)*f+Math.cos(a)*r,s.y-Math.cos(a)*f-Math.sin(a)*r],[X,Y]=P(${f},${r}),[tx,ty]=P(${f1},${r1}),Z=s.z+${u},tz=s.z+${u1},dx=tx-X,dy=ty-Y;F.x=SF.wrap(X);F.y=SF.wrap(Y);F.z=Z;F.yaw=Math.atan2(dx,-dy);F.pitch=Math.atan2(tz-Z,Math.hypot(dx,dy));F.roll=0;F.fov=${fov};F.auto=0;F.sharp=Math.hypot(dx,dy,tz-Z)*SF.CELL;F.dirty();if(F.el)F.el.style.display='none';return F.on;})()`);
      await wait(2200);
    },
    // the picture as it stands, as a PNG: into the folder this tool works in, or into another one; clip: only this part of the window -> the path of the file
    shot: async (name, dir, clip) => { if (asked) { const lvl = await p.eval('window.SF&&SF.gfx&&SF.gfx.quality?SF.gfx.quality.id:""'); if (lvl && lvl !== asked) throw new Error(name + ': the page draws ' + lvl.toUpperCase() + ' where ' + asked.toUpperCase() + ' was asked for (the card had no room, or refused a shader)'); }
      const r = await p.send('Page.captureScreenshot', Object.assign({ format: 'png' }, clip ? { clip } : null)), f = path.join(dir ? path.resolve(dir) : TMP, name + '.png'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); if (!dir) TAKEN.push(name); console.log('  ' + name); return f; },
    close: async () => { if (p.errors.length) { FAULTS.push(...new Set(p.errors)); console.log('  the page reported:', [...new Set(p.errors)].slice(0, 3)); } await p.close(); await wait(900); S.free(); },
  };
  return t;
}
const TMP = path.join(os.tmpdir(), 'sf_guide_' + process.pid), TAKEN = [], FAULTS = [];

// ---- PNG -> JPEG, quality 86, less only when a file would grow over o.most KB, nothing written into it but the picture. files: paths of PNGs; out: the folder; o: { size: [w, h] or
// null (as it is), quality, most } -> the lines it prints
const JPEG = `import sys, os, io, json
from PIL import Image
o = json.loads(sys.argv[1])
for f in o['files']:
    im = Image.open(f).convert('RGB'); n = os.path.splitext(os.path.basename(f))[0]
    if o['size'] and list(im.size) != o['size']: im = im.resize(o['size'], Image.LANCZOS)
    for q in range(o['quality'], 60, -2):
        b = io.BytesIO(); im.save(b, 'JPEG', quality=q, optimize=True, progressive=True)
        if b.tell() <= o['most'] * 1024: break
    os.makedirs(o['out'], exist_ok=True)
    with open(os.path.join(o['out'], n + '.jpg'), 'wb') as h: h.write(b.getvalue())
    print('%-30s %4d x %d  %4d KB  quality %d' % (n + '.jpg', im.size[0], im.size[1], round(b.tell() / 1024), q))
`;
const jpegs = (files, out, o) => execFileSync('python', ['-c', JPEG, JSON.stringify(Object.assign({ files, out: path.resolve(out), size: [1600, 900], quality: 86, most: 400 }, o))], { maxBuffer: 1 << 24 }).toString().trimEnd();

// ---- the numbers of page 03: [n, x, y of the badge, x, y of what it means, radius], pixels of the picture. The list with their meaning stands in the guide
const BEHIND = [[1, 560, 48, 598, 48], [2, 420, 85], [3, 1004, 85, 974, 85], [4, 898, 141, 862, 141], [5, 930, 318, 893, 318], [6, 690, 484, 764, 463], [7, 1240, 440, 1190, 462], [8, 498, 200, 527, 218], [9, 1200, 640, 1150, 607], [10, 78, 688, 42, 688], [11, 208, 760, 181, 780],
  [12, 586, 872], [13, 934, 875, null, null, 14], [14, 1024, 872], [15, 922, 822, 893, 822], [16, 1300, 855], [17, 132, 45, 106, 45]];
const INSIDE = [[1, 1400, 470, 1376, 384], [2, 238, 620, 206, 620], [3, 548, 530, 594, 488], [4, 1052, 560, 1008, 507], [5, 910, 322, 853, 357], [6, 662, 562, 711, 515], [7, 1196, 440, 1153, 431], [8, 944, 786, 897, 830], [9, 1294, 800, 1331, 801]];

// ---- the jobs: pictures: what it brings; run: how. The first number of a name is the page of the guide
const JOBS = {
  // (the head of the contents, 00-cover, and the cards of its pages, card-1 to card-8, are drawn from other pictures and carry words: no flight takes them)
  // page 01: the way of a new visitor with nothing saved, by the keys he presses, into T/1 and home again. LOW on the first screen, as he finds it, with the level the game
  // recommends on this computer; there he takes that level (the guide's), as a click on its word does. LET'S GO with the recommendation in view is his answer, and nobody asks
  // again (sf_fit.js): so the card of the main menu, 01-fit, comes from a second visitor who went on before the game had measured. (When the computer is busy the game names
  // another level than the guide shows: then the job says so and takes nothing)
  first: { pictures: ['01-first-screen', '01-fit', '01-title', '01-briefing', '01-start', '01-crystals', '01-to-the-mothership', '01-map', '01-frames', '01-she-has-you', '01-in-the-bay', '01-debrief'], async run() {
    { const u = await page('', { storage: null }); try { await u.front(); await u.p.until('!SF.app.loading', 180000); await u.ev("SF.app.api.setOption('fps', false), 1"); if (await u.ev('SF.fit.level')) throw new Error('too late for the card of the main menu: the game had measured before LET\'S GO'); await u.act('go'); await u.p.until("SF.app.front.screen==='title'&&!!document.querySelector('.sf-fitcard')", 120000); await wait(3200); await u.shot('01-fit'); } finally { await u.close(); } }
    const t = await page('', { storage: null }), D = 'SF.app.dock', near = (n) => `SF.app.game.ships.items.some((e)=>{const s=SF.app.ship;return e.alive&&e.kind==='bonus'&&Math.hypot(SF.wrapDelta(e.x/G.P-s.x),SF.wrapDelta(e.y/G.P-s.y))<${n};})`;
    try {
      await t.front(); await t.p.until('!SF.app.loading', 180000); await t.ev("SF.app.api.setOption('fps', false), 1"); await t.p.until('!!SF.fit.level', 90000); await wait(1500);
      const fits = await t.ev('SF.fit.level'); if (fits !== LOOK) throw new Error('the game recommends ' + fits.toUpperCase() + ' on this computer just now, the guide shows ' + LOOK.toUpperCase() + ': take this job again when nothing else draws');
      await t.shot('01-first-screen');
      await t.ev('SF.app.front.pickFirst("quality", ' + JSON.stringify(LOOK) + '), 1'); await wait(500); await t.act('go'); await t.settled(); await wait(4200); await t.shot('01-title');
      await t.press('Enter'); await wait(2600); await t.shot('01-briefing');
      await t.arm({ skill: 1, from: 78, gems: 30 }, 74); await t.press('Enter'); await wait(500); await t.air(); await t.p.until('FLY.hit', 60000); await wait(150); await t.shot('01-start');
      await t.when('FLY.t>134&&' + near(3.2)); await t.shot('01-crystals');
      await t.when('SF.app.visor.m.nav&&SF.app.visor.m.nav.dist<62&&SF.app.ship.z>7'); await t.shot('01-to-the-mothership');
      await t.press('KeyM'); await wait(1600); await t.shot('01-map'); await t.press('KeyM'); await wait(500);
      await t.when(D + ".state==='way'&&" + D + '.t>0&&' + D + '.left<30&&' + D + '.gates.filter((g)=>!g.done).length>3'); await t.shot('01-frames');
      await t.when(D + ".state==='pull'&&" + D + '.D.s<4.4'); await t.shot('01-she-has-you');
      await t.when('SF.app.game.mm.dock.status===3'); await t.more(16); await t.shot('01-in-the-bay');
      await t.go(); await t.p.until("SF.app.front.screen==='debrief'", 60000); await wait(2600); await t.shot('01-debrief');
    } finally { await t.close(); }
  } },
  // page 02: the five looks of the cockpit at one and the same moment (E/9, an office block ahead). The old display writes its frame rate always: left out here
  looks: { pictures: ['02-look-glass', '02-look-clean', '02-look-tactical', '02-look-slim', '02-look-cabin'], async run() { await flight('E/9', 500, null, async (t) => {
    for (const l of ['glass', 'clean', 'tactical', 'slim']) { await t.view(l); await t.shot('02-look-' + l); }
    await t.ev("(()=>{const c=SF.app.ui.ctx,f=c.fillText;c.fillText=function(s,...a){return f.call(this,String(s).replace(/\\s*\u00b7\\s*\\d+ FPS$/,''),...a);};})()"); await t.view('cabin'); await t.shot('02-look-cabin');
  }); } },
  // low through a valley of ice, in a turn; and the look back at somebody who hunts him
  turn: { pictures: ['02-turn'], run: () => flight('E/13', 480, null, async (t) => { await t.when('Math.abs((SF.app.ship.z_rot/SF.ROT+1.5)%1-0.5)*360>48&&SF.app.ship.z-G.land(SF.app.ship.x,SF.app.ship.y)<9'); await t.more(6); await t.shot('02-turn'); }, { query: '?hud=0' }) },
  behind: { pictures: ['02-behind'], run: () => flight('T/7', 300, null, async (t) => {
    await t.when(`SF.app.ships.items.some((e)=>{const s=SF.app.ship,x=SF.wrapDelta(e.x/G.P-s.x),y=SF.wrapDelta(e.y/G.P-s.y),a=SF.rotToRad(s.x_rot),d=Math.hypot(x,y);return e.alive&&e.kind==='fighter'&&e.sdb.side===0&&e.sdb.command===SF.app.proxy&&d>2.5&&d<7&&Math.abs(e.z/G.P-s.z)<1.6&&(x*Math.sin(a)+y*Math.cos(a))/d>0.94;})`);
    await t.ev("FLY.held.add('KeyY')"); await t.more(9); await t.shot('02-behind');
  }) },
  // page 03: the screen from behind (E/9) and from the cockpit (T/7, with friends), with numbers on the parts; a missile that comes; the map
  numbers: { pictures: ['03-from-behind'], run: () => flight('E/9', 300, null, async (t) => { await t.ev('G.badges(' + JSON.stringify(BEHIND) + ')'); await t.shot('03-from-behind'); }) },
  inside: { pictures: ['03-cockpit'], run: () => flight('T/7', 400, null, async (t) => { await t.view('glass'); await t.ev('G.badges(' + JSON.stringify(INSIDE) + ')'); await t.shot('03-cockpit'); }) },
  warnings: { pictures: ['03-warnings'], run: () => flight('E/9', 320, null, async (t) => {
    await t.when(`(SF.app.visor.m.threats||[]).some((q)=>{const p=G.at(q.x,q.y,q.z),s=SF.app.ship,L=SF.app.visor.L,d=Math.hypot(SF.wrapDelta(q.x-s.x),SF.wrapDelta(q.y-s.y),q.z-s.z);return p&&d>2&&d<8&&p[0]>L.W*0.22&&p[0]<L.W*0.8&&p[1]>L.H*0.24&&p[1]<L.H*0.66;})`); await t.shot('03-warnings');
  }) },
  map: { pictures: ['03-map'], run: () => flight('H/7', 220, null, async (t) => { await t.press('KeyM'); await wait(1600); await t.shot('03-map'); }) },
  // page 04: what flies out when something explodes; the target the missiles have; bomb, beam, megaship; the book of recipes
  crystals: { pictures: ['04-crystals'], run: () => flight('E/13', 600, '04-crystals') },
  aim: { pictures: ['04-aim'], run: () => flight('T/7', 90, null, async (t) => {
    await t.ev('FLY.each=()=>{SF.app.ctrl.weapon=2;SF.app.ship.perf.weapons[2]=20;},1'); await t.fly(330); await t.when("(()=>{const m=SF.app.mark;if(!m||!m.locked||!m.e||m.e.kind!=='fighter'||m.dist>4)return false;const p=G.at(m.x,m.y,m.z),L=SF.app.visor.L;return p&&Math.abs(p[0]-L.cx)<300&&Math.abs(p[1]-L.cy)<190;})()"); await t.shot('04-aim');
  }) },
  // the small yellow cross before an enemy that flies past (H/9): only the middle of the window, twice as large
  lead: { pictures: ['04-lead'], run: () => flight('H/9', 60, null, async (t) => { await t.ev('FLY.each=()=>{SF.app.ctrl.weapon=0;},1'); await t.fly(1583); await t.shot('04-lead', null, { x: 400, y: 225, width: 800, height: 450, scale: 1 }); }, { scale: 2 }) },
  bomb: { pictures: ['04-bomb'], run: () => roam('ACADEMY1_M_09M_09', {}, { fighters: false }, async (t) => {
    await t.ev('SF.app.ship.perf.weapons[3]=5,FLY.each=()=>{SF.app.ctrl.weapon=3;},G.pin(106,140,9,0,-8,0,1500)'); await t.fly(50); await t.ev("G.free(),FLY.held.add('Space'),1"); await t.fly(52); await t.ev("FLY.held.delete('Space')"); await t.fly(94); await t.shot('04-bomb');
  }) },
  beam: { pictures: ['04-beam'], run: () => roam('ACADEMY1_M_09M_09', {}, { fighters: false }, async (t) => {
    await t.ev('SF.app.ship.perf.weapons[4]=400,FLY.each=()=>{SF.app.ctrl.weapon=4;},G.pin(170,70,4,0,-4,0,900)'); await t.fly(55); await t.ev("FLY.held.add('Space'),1"); await t.fly(60); await t.shot('04-beam');
  }) },
  mega: { pictures: ['04-megaship'], run: () => flight('T/3', 60, null, async (t) => { await t.ev('SF.app.bonus.megaStart(40),1'); await t.fly(130); await t.shot('04-megaship'); }) },
  book: { pictures: ['04-recipes'], run: () => flight('T/3', 210, null, async (t) => { await t.ev('SF.app.bonus.pickups.splice(0,4,8,5,1,5),1'); await t.go(); await wait(200); await t.press('KeyR'); await wait(700); await t.shot('04-recipes'); }, { size: [1280, 720], scale: 1.25 }) },
  // page 05: a mission on Darkworld, one in space; in the bay before the start; the way into the bay seen from beside; the offer after two failed tries
  rockets: { pictures: ['05-rocket-pad'], run: () => flight('T/10', 1100, '05-rocket-pad') },
  space: { pictures: ['05-space'], run: () => flight('E/12', 1100, '05-space') },
  bay: { pictures: ['05-bay'], run: () => flight('T/4', 62, '05-bay', null, { who: { from: 200 } }) },
  docking: { pictures: ['05-docking'], run: () => flight('T/1', 80, null, async (t) => {
    await t.when("SF.app.dock.state==='way'&&SF.app.dock.left<11.5"); await t.lens(-0.7, -0.6, 0.3, 5, 0.6, 0.3, 50); await t.shot('05-docking');
  }, { query: '?hud=0', who: { skill: 1, gems: 0 }, level: 3 }) },
  help: { pictures: ['05-help'], run: () => flight('M/9', 60, null, async (t) => { await t.ev('FLY.who=null,1'); await t.go(); await t.p.until("SF.app.front.screen==='debrief'", 120000); await wait(2600); await t.shot('05-help'); }, { size: [1280, 720], scale: 1.25, level: 0, who: null, storage: { 'idleStarF.aid': JSON.stringify({ 'M/9': { e: 0, on: 0, f: 1, no: 0 } }) } }) },
  // page 06: friends in formation, seen from outside; the page SQUADRON; a battle one watches; the observer
  wing: { pictures: ['06-wingmen'], run: () => flight('T/7', 160, null, async (t) => { await t.lens(-1.2, 1.0, 0.35, 0.2, -1.2, -0.4, 42); await t.shot('06-wingmen'); }, { query: '?hud=0' }) },
  squadron: { pictures: ['06-squadron'], run: () => flight('T/7', 330, null, async (t) => { await t.press('Escape'); await wait(700); await t.act('squad', 900); await t.shot('06-squadron'); }, { size: [1280, 720], scale: 1.25 }) },
  battle: { pictures: ['06-battle'], async run() { const t = await page('', {}); try { await t.battle({ preset: 'D/2', rule: 'endless', mode: 'watch' }, {}); await t.fly(590); await t.shot('06-battle'); } finally { await t.close(); } } },
  stations: { pictures: ['06-battle-space'], async run() { const t = await page('', {}); try { await t.battle({ preset: 'D/1', rule: 'endless', mode: 'watch' }, {}); await t.fly(655); await t.shot('06-battle-space'); } finally { await t.close(); } } },
  observer: { pictures: ['06-observer'], async run() {
    // (the observer looks for a place beside the fight by himself; asked again until all four big ships are in the picture)
    const t = await page('', {}), big = `(()=>{const O=SF.app.observer,c=SF.app.persp;return O.entries.filter((e)=>{if(!e||!e.alive||(e.type>>4)!==2)return false;const x=SF.wrapDelta((e.x>>>0)/G.P-O.x),y=SF.wrapDelta((e.y>>>0)/G.P-O.y);if(Math.hypot(x,y)>38)return false;const v=new THREE.Vector3(c.position.x-SF.CELL*x,e.z/G.P*SF.CELL,c.position.z+SF.CELL*y).project(c);return v.z<1&&Math.abs(v.x)<0.76&&v.y<0.76&&v.y>-0.45;}).length;})()`;
    try { await t.battle({ map: 'ACADEMY2_TRNING', friend: { fighters: 8, type: 17, big: 2 }, enemy: { fighters: 10, type: 16, big: 2 }, rule: 'endless', mode: 'watch', seed: 3 }, { observe: true }); await t.fly(480); for (let i = 0; i < 60; i++) { await t.ev('SF.app.observer.nearFight(),1'); await t.draw(120); if (await t.ev(big) > 3) break; } await t.draw(900); await t.shot('06-observer'); } finally { await t.close(); } } },
  // page 07: through a mountain; the same world at night; the camera of the photo mode; the film of the last seconds
  dig: { pictures: ['07-digging'], run: () => roam('ICE_MININGST', {}, { fighters: false }, async (t) => {
    await t.ev("(()=>{SF.app.ship.perf.weapons[0]=5;const a=200*Math.PI/180,x=204+Math.sin(a)*16,y=28+Math.cos(a)*16;G.pin(x,y,G.land(x,y)+1.2,200,0,0,260);FLY.held.add('Space');return 1;})()"); await t.fly(30); await t.ev('G.free(),1'); await t.fly(110); await t.shot('07-digging');
  }) },
  night: { pictures: ['07-night'], run: () => flight('T/12', 440, null, async (t) => { await t.ev('G.bare()'); await t.fly(460); await t.shot('07-night'); }, { level: 5 }) },
  photo: { pictures: ['07-photo-mode'], run: () => flight('E/13', 594, null, async (t) => { await t.go(); await wait(60); await t.press('KeyP'); await t.p.until('!!SF.app.photo', 20000); await wait(600); await t.press('KeyV'); await wait(300); await t.press('KeyV'); await wait(3000); await t.shot('07-photo-mode'); }) },
  clip: { pictures: ['07-clip'], run: () => flight('T/3', 420, null, async (t) => { await t.press('Escape'); await wait(900); await t.shot('07-clip'); }, { size: [1280, 720], scale: 1.25, options: { clips: 'hud' } }) },
  // page 08: the same moment in the three qualities
  ...Object.fromEntries(['low', 'high', 'ultra'].map((q) => [q, { pictures: ['08-' + q], run: () => flight('T/2', 860, null, async (t) => { await t.ev('G.bare()'); await t.fly(880); await wait(1200); await t.shot('08-' + q); }, { level: 5, quality: q }) }])),
  // page 09: a phone and a tablet, on LOW as they begin. A window with fingers (tools/page_driver.js, touch): a phone of 800 x 450 points with two pixels to a point, a tablet of
  // 1600 x 900. A thumb lies on the stick and one on FIRE while the picture is taken; HELP as a phone shows it
  fingers: { pictures: ['09-phone', '09-help', '09-tablet'], async run() {
    const glass = async (size, scale, name, help) => {
      const t = await page('', { size, scale, touch: true, storage: oldHand({ level: 3, quality: 'low', options: { fighters: false } }) });
      try {
        if (help) { await t.front(); await t.p.until('!SF.app.loading', 180000); await t.act('help', 1800); await t.shot(help); await t.show('title'); }
        await t.roam('WARRIOR1_BLNKBLNK', { hour: 16.6 }); await t.ev('G.quiet()'); await t.ev('G.put(69,61,G.land(69,61)+2.2,20,-3,-12,2400)'); await t.fly(28);
        const at = await t.ev('(()=>{const L=SF.touch.L,f=L.B.fire;return [L.stick.x,L.stick.y,L.stick.r,f.x,f.y];})()'); await t.ev('SF.app.still=false,FLY.halt=true,1');      // (the picture goes on, the flight stands: the controls answer the fingers)
        await t.p.fingers('down', [[1, at[0], at[1]]]); await wait(120); await t.p.fingers('move', [[1, at[0] + at[2] * 0.55, at[1] - at[2] * 0.3]]); await wait(120); await t.p.fingers('down', [[1, at[0] + at[2] * 0.55, at[1] - at[2] * 0.3], [2, at[3], at[4]]]); await wait(900);
        await t.shot(name); await t.p.fingers('up', []); await wait(200);
      } finally { await t.close(); }
    };
    await glass([800, 450], 2, '09-phone', '09-help'); await glass([1600, 900], 1, '09-tablet');
  } },
  // the pages of the menu, in a window of 1280 x 720 drawn at 125 %: their small print stays readable in the guide. (cardFit: which quality fits the card is a guess
  // that depends on how busy this computer is just now; it stays out of the picture)
  menu: { pictures: ['02-controls', '05-missions', '06-battle-page', '07-free-roam', '07-ship', '07-pilot', '07-save', '08-graphics', '08-about'], async run() {
    const t = await page('', { size: [1280, 720], scale: 1.25, storage: oldHand({ storage: { 'idleStarF.pilot': CAREER } }) }), at = async (name, act) => { if (act) await t.focus(act); await wait(700); await t.p.until('!SF.app.loading&&!SF.app.translating', 180000); await wait(2200); await t.shot(name); }; try {
      await t.front(); await t.p.until('!SF.app.loading', 180000); await t.full(); await t.ev("SF.cardFit=()=>'',1"); await wait(2500);
      await t.act('missions'); await t.act('level:1', 1600); await t.focus('mission:E/14'); await wait(1200); await at('05-missions');
      await t.show('title'); await t.act('battlemenu'); await t.act('b:own', 1200); await t.ev("SF.app.front.setOwn({map:'EARTH1_H_31BLNK',friend:{fighters:8,type:19,big:2},enemy:{fighters:12,type:'mixed',big:3},rule:'last',minutes:15,hour:18.6,mode:'join'}),SF.app.front.redraw(),1"); await wait(1500); await at('06-battle-page', 'b:map');
      await t.show('title'); await t.act('free', 1200); await t.ev("SF.free.set({map:'EARTH1_H_31BLNK',hour:18.6,weather:null}),SF.app.front.data.world='earth',SF.app.front.redraw(),SF.app.front.a_free(),1"); await wait(1800); await at('07-free-roam', 'f:map:EARTH1_H_31BLNK');
      await t.show('title'); await t.act('ship', 3200); await at('07-ship'); await t.show('title'); await t.act('pilot', 1200); await at('07-pilot'); await t.show('title'); await t.act('save', 1200); await at('07-save');
      await t.show('options', { tab: 'graphics' }, 1200); await at('08-graphics', 'opt:quality'); await t.show('options', { tab: 'controls' }, 1200); await at('02-controls', 'key:thrust'); await t.show('help', { page: 'about' }, 1200); await at('08-about');
    } finally { await t.close(); }
  } },
};
// a mission until tick n, then a picture, or what `then` does there. o: size, scale, query, level, options, storage, quality, who
async function flight(id, n, name, then, o) {
  o = o || {}; const t = await page(o.query || '', { size: o.size || [1600, 900], scale: o.scale || 1, storage: oldHand({ level: o.level == null ? 3 : o.level, options: o.options, storage: o.storage, quality: o.quality }) });
  try { await t.mission(id, o.who === undefined ? {} : o.who); await t.ev('G.quiet()'); await t.fly(n); if (name) await t.shot(name); if (then) await then(t); } finally { await t.close(); }
}
// free roam: a world, the hour, the weather
async function roam(map, sky, options, then, o) { o = o || {}; const t = await page(o.query || '', { storage: oldHand({ level: 4, options, quality: o.quality }) }); try { await t.roam(map, sky); await t.ev('G.quiet()'); await then(t); } finally { await t.close(); } }
// a career for the page PILOT: no name
const DAY = Date.UTC(2026, 11, 20, 12), medal = (d, id) => ({ t: DAY + d * 864e5, id: id || '' }), CAREER = JSON.stringify({ v: 1, name: 'PILOT', since: DAY, ticks: 25 * 3600 * 3.4, flights: 41, deaths: 23, shots: 9120, hits: 2310, docks: 15, crystals: 388, awards: 61, battles: 4, won: 2, kills: { fighter: 58, cruiser: 7, satellite: 21, vehicle: 9, ground: 417 },
  done: done(DONE, true), tries: { 'T/1': 1, 'T/3': 2 }, medals: { first: medal(0, 'T/1'), giant: medal(1, 'T/5'), ace: medal(1, 'T/7'), space: medal(2, 'T/8'), quick: medal(2, 'E/11'), photo: medal(3) }, rank: 4 });

// ---- run
async function scout(id) {
  const from = +arg('from', 100), to = +arg('to', 1200), step = +arg('step', 50), t = await page('', { storage: oldHand({ level: +arg('level', 3), options: arg('look', '') ? { view: 'cockpit', cockpit: arg('look') } : {} }) });
  try { await t.mission(id, { skill: +arg('skill', 2), seed: +arg('seed', 1) }); await t.ev('G.quiet()'); for (let n = from; n <= to; n += step) { await t.fly(n); await t.shot(id.replace('/', '') + '_' + String(n).padStart(5, '0')); if (await t.ev('FLY.over')) break; } } finally { await t.close(); }
}
async function main() {
  if (has('list')) { for (const k in JOBS) console.log(k.padEnd(12) + JOBS[k].pictures.join(' ')); return; }
  const only = arg('only', ''), names = only ? only.split(',') : Object.keys(JOBS), bad = [], t0 = Date.now(); for (const n of names) if (!JOBS[n] && !has('scout')) throw new Error('no job called ' + n + ': ' + Object.keys(JOBS).join(' '));
  if (has('scout')) await Promise.all(arg('scout').split(',').map((id) => scout(id).catch((e) => bad.push(id + ': ' + e.message.slice(0, 300)))));
  else { const all = names.slice(), go = async () => { while (all.length) { const k = all.shift(), t1 = Date.now(); console.log(k + ' ...'); try { await JOBS[k].run(); } catch (e) { bad.push(k + ': ' + String(e.message).slice(0, 400)); } console.log(k + ' done in ' + Math.round((Date.now() - t1) / 1000) + ' s'); } }; await Promise.all(Array.from({ length: +arg('jobs', 3) }, go)); }
  if (TAKEN.length) { console.log(jpegs(TAKEN.sort().map((n) => path.join(TMP, n + '.png')), OUT)); if (has('keep')) for (const n of TAKEN) fs.copyFileSync(path.join(TMP, n + '.png'), path.join(OUT, n + '.png')); fs.rmSync(TMP, { recursive: true, force: true }); }
  const want = names.flatMap((n) => (JOBS[n] ? JOBS[n].pictures : [])).filter((n) => !TAKEN.includes(n)); if (want.length && !has('scout')) bad.push('not taken: ' + want.join(' '));
  if (FAULTS.length) bad.push('the page reported errors'); console.log(TAKEN.length + ' pictures in ' + Math.round((Date.now() - t0) / 1000) + ' s' + (bad.length ? '\nNOT GOOD: ' + bad.join('\n') : '')); if (bad.length) process.exitCode = 1;
}
// for other tools (tools/release_shots.js): the page with its vocabulary, who sits at it, the clock and the helpers in the page, the JPEGs
module.exports = { page, oldHand, SHIP, done, DRIVE, HELP, wait, jpegs, JOBS, look: (q) => { LOOK = q; } };
if (require.main === module) main().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
