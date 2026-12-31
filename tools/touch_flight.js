// tools/touch_flight.js — a mission on a phone, with fingers and nothing else: from the empty profile of a new visitor through the first screen, the title and the
// briefing into the flight and to the debrief. The eyes and the mind are the test pilot's (tests/pilot.js); what he wants is done by two thumbs on the glass, sent to a real
// Chrome as touches: the left one steers, the right one has the lever and the buttons and can do only one thing at a time. No key, no mouse, no call into the game.
//
//   node tools/touch_flight.js                                     T/1 in MODERN and in CLASSIC, side by side (about a minute); ends with 1 when one of them is not won
//   ... --mission T/2 --mode modern --way drag                     another mission, one mode, DRAG TO AIM
//   ... --size 1180x820                                            a tablet instead of a phone (on this computer's strong graphics card)
//   ... --out DIR --every 5 --max 240 --skill 0..2 --q low|high    pictures on the way every so many seconds; when to stop; how good he is
'use strict';
const fs = require('fs'), path = require('path'), a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
const SIZE = get('size', ''); if (!SIZE && !process.argv.includes('--phone')) process.argv.push('--phone');      // (the driver takes it out of the command line)
const { open } = require('./page_driver.js'), OUT = get('out', ''), EVERY = +get('every', 6) * 1000, MAX = +get('max', 240) * 1000, SKILL = +get('skill', 1), Q = get('q', 'low'), clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const src = fs.readFileSync(path.join(__dirname, '../tests/pilot.js'), 'utf8'), PILOT = src.slice(src.indexOf('const SKILL'), src.indexOf('module.exports')).replace(/^const SKILL/, 'var SKILL');
// his eyes and his mind in the page. He looks on every tick of the game and writes down what he wants; the hands read it from outside
const MIND = `(()=>{const P24=16777216,TAU=Math.PI*2,D=Math.PI/180,wrap=(d)=>((d+128)%256+256)%256-128,wrapPi=(a)=>a-TAU*Math.floor((a+Math.PI)/TAU),clamp=(v,a,b)=>(v<a?a:v>b?b:v);${PILOT}
  const A=SF.app,F=window.FLY={SF,held:new Set(),t:0,bumped:false,get sh(){return A.ship;},get P(){return A.proxy;},get g(){return A.game;},get M(){return A.game.mm;},get w(){return A.world;},get data(){return A.game.mm.data;},get mouse(){return A.mouse;},get dockHelp(){return SF.aidOptions.dockHelp?A.dock:null;},get status(){return A.game.combat.status.status;},log:[]};
  const P=F.pilot=new Pilot(F,{hand:'fingers',skill:${SKILL},wise:true}),K=P.k; P.hand=function(){const q=Math.exp(-1/10),n=K.shake*D*Math.sqrt(1-q*q);this.sx=this.sx*q+this.gauss()*n;this.sy=this.sy*q+this.gauss()*n;}; let st='';
  const g=A.game,f=g.tick;g.tick=function(...q){F.t++;try{if(g.mm&&F.status!=='missioncompleted')P.think();}catch(e){F.err=String(e.stack||e).slice(0,300);}const r=f.apply(this,q);F.bumped=g.mm.events.some((e)=>e.type==='bigBump');const s=F.status+'/'+g.mm.dock.status;if(s!==st){st=s;F.log.push((F.t/25).toFixed(1)+' s '+s);}for(const e of g.combat.events)if(e.type==='playerDestroyed')F.log.push((F.t/25).toFixed(1)+' s ship lost');return r;};
  F.tell=()=>{const T=SF.touch,L=T.L,a=P.at,m=A.mouse;return {over:A.ended||!!(A.front&&A.front.screen==='debrief'),err:F.err,live:T.live,eh:wrapPi(P.h-a.h+P.sx),ep:P.p-a.p+P.sy,mh:wrapPi(P.h-m.h+P.sx),mp:P.p-m.p+P.sy,cp:Math.cos(m.p),gas:P.gas,stop:P.stop,trigger:P.trigger,weapon:A.ctrl.weapon,lever:T.hand.lever,way:T.hand.way,note:P.note,B:L&&L.B,V:L&&L.lever,S:L&&L.stick,R:L&&L.reach,off:T.hand.off,u:L&&L.u,W:innerWidth,H:innerHeight,modern:SF.steerOptions.easyTurn,fps:Math.round(A.loop.fps)};};return 1;})()`;
// what was used: only fingers may have been
const WITNESS = 'window.__used={touch:0,mouse:0,key:0};addEventListener("pointerdown",(e)=>{__used[e.pointerType==="touch"?"touch":"mouse"]++;},true);addEventListener("keydown",()=>{__used.key++;},true);';

async function flight(id, mode, way) {
  const p = await open('', { file: true, before: WITNESS, touch: true, size: SIZE ? SIZE.split('x').map(Number) : undefined, scale: SIZE ? 1 : undefined }), name = id.replace('/', '') + '_' + mode + '_' + way, pic = async (n) => { if (OUT) await p.shot(path.join(OUT, name + '_' + n + '.jpg')); };
  // a finger on something of the page: it is brought into view by strokes, as a hand does it, and it must lie on top there
  const on = async (sel, ms) => {
    const S = JSON.stringify(sel); await p.until('!!document.querySelector(' + S + ')', ms || 20000);
    for (let i = 0; ; i++) {
      const r = await p.eval('(()=>{const e=document.querySelector(' + S + '),b=e.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2,t=document.elementFromPoint(x,y),h=e.closest(".sf-scroll,.sf-page")||e,c=h.getBoundingClientRect();return {x,y,hit:!!t&&(t===e||e.contains(t)),t:t?t.id||t.className:"",down:y>innerHeight/2,cx:c.left+c.width/2};})()');
      if (r.hit) { await p.tap(r.x, r.y); return; } if (i > 9) throw new Error('no finger reaches ' + sel + ': ' + JSON.stringify(r).slice(0, 160));
      const H = await p.eval('innerHeight'), y = r.down ? H * 0.72 : H * 0.36, d = (r.down ? -1 : 1) * H * 0.06; await p.fingers('down', [[9, r.cx, y]]); for (let k = 1; k < 6; k++) await p.fingers('move', [[9, r.cx, y + d * k]]); await p.fingers('up', [[9, r.cx, y + d * 5]]); await p.wait(350);
    }
  };
  let got = { won: false }, why = '';
  try {
    await p.until('!!(window.SF&&SF.app&&SF.app.front&&SF.app.front.screen==="first")', 60000); await p.wait(700); await pic('00_first');
    await on('[data-act="first:' + mode + '"]'); await p.wait(200); if (await p.eval('SF.app.front.screen') === 'first') { await on('[data-act="pick:quality"] [data-pick="' + Q + '"]'); await on('[data-act="go"]'); }
    await p.until('SF.app.front.screen==="title"', 8000); await p.wait(400); await pic('01_title'); if (await p.eval('SF.gfx.quality.id!=="' + Q + '"')) { await on('[data-act="options"]'); await on('[data-act="tab:graphics"]'); for (let i = 0; i < 3 && await p.eval('SF.gfx.quality.id!=="' + Q + '"'); i++) { await on('[data-act="opt:quality"]'); await p.wait(300); } await on('[data-act="back"]'); await p.until('SF.app.front.screen==="title"', 8000); }
    if (way === 'drag') { await on('[data-act="options"]'); await on('[data-act="tab:controls"]'); await on('[data-act="opt:touch"]'); await p.wait(200); await pic('02_controls'); await on('[data-act="back"]'); await p.until('SF.app.front.screen==="title"', 8000); }
    if (id === 'T/1') await on('[data-act="fly"]'); else { await on('[data-act="missions"]'); const L = { T: 0, E: 1, M: 2, H: 3 }[id[0]]; if (L) await on('[data-act="level:' + L + '"]'); await on('[data-act="mission:' + id + '"]'); }
    await p.until('SF.app.front.screen==="brief"', 8000); await p.wait(300); await pic('03_brief'); await on('[data-act="launch"]'); await p.until('!SF.app.front.isOpen&&!SF.app.loading&&SF.app.loop.ticks>4&&!!SF.touch.L', 90000); await p.eval(MIND);
    // ---- two thumbs. Each knows where it lies; they move no faster than a hand
    const L = { id: 1, on: false, x: 0, y: 0 }, R = { id: 2, on: '', x: 0, y: 0 }, t0 = Date.now(); let seen = 0, n = 4, slow = 0, tapT = 0, loops = 0, held = 0;
    const lay = (f, x, y) => { f.x = x; f.y = y; return p.fingers('down', [[f.id, x, y]]); }, slide = (f, x, y) => { f.x = x; f.y = y; return p.fingers('move', [[f.id, x, y]]); }, lift = async (f) => { if (f.on) await p.fingers('up', [[f.id, f.x, f.y]]); f.on = f === L ? false : ''; };
    for (;;) {
      const s = await p.eval('FLY.tell()'), t = Date.now(); loops++; if (s.err) { why = 'the pilot: ' + s.err; break; } if (s.over) break; if (t - t0 > MAX) { why = 'time is up: ' + s.note; break; }
      if (OUT && t - seen > EVERY && s.live) { seen = t; await pic(String(++n).padStart(2, '0') + '_' + s.note.replace(/\W+/g, '_')); } if (s.live !== 'fly') { L.on = false; R.on = ''; held += 60; if (held > 4000) { why = 'the flight stands still: ' + await p.eval('[SF.app.front.screen,SF.panels.bookOn()?"the recipe book":"",SF.app.ui.mapOpen?"the map":"",SF.app.still?"still":""].filter(Boolean).join()'); break; } await p.wait(60); continue; } held = 0; slow = Math.max(slow, 1000 / Math.max(1, s.fps));
      if (s.way === 'drag') {      // strokes: the finger slides the aim; at the edge of its field it is lifted and laid down again on the other side
        const k = 0.0019 * 2.3, dx = clamp(s.mh * s.cp / k, -70, 70), dy = clamp(-s.mp / k, -70, 70), x0 = 60, x1 = s.W * 0.55, y0 = s.H * 0.3, y1 = s.H * 0.8;
        if (Math.hypot(dx, dy) > 3) { if (!L.on || L.x + dx < x0 || L.x + dx > x1 || L.y + dy < y0 || L.y + dy > y1) { await lift(L); await lay(L, dx < 0 ? x1 - 4 : dx > 0 ? x0 + 4 : (x0 + x1) / 2, dy < 0 ? y1 - 4 : y0 + 4); L.on = true; } await slide(L, clamp(L.x + dx, x0, x1), clamp(L.y + dy, y0, y1)); }
      } else {                     // the stick: as far as the error asks, through the curve that the glass has (SF.Touch.Hand.axes); up is up
        const want = s.modern ? [s.eh * 57.3 * 2.6 / 62, s.ep * 57.3 * 2.4 / 50] : [s.eh * 57.3 * 2.0 / 40, s.ep * 57.3 * 1.9 / 60], o = Math.hypot(want[0], want[1]), l = o < 0.015 ? 0 : (0.05 + 0.95 * Math.pow(Math.min(1, o), 1 / 1.8)) * 0.98 / o;
        const x = s.S.x + want[0] * l * s.R, y = s.S.y - want[1] * l * s.R; if (!L.on) { await lay(L, s.S.x, s.S.y); L.on = true; } const d = Math.hypot(x - L.x, y - L.y), m = Math.min(1, 46 / Math.max(1, d)); if (d > 1.5) await slide(L, L.x + (x - L.x) * m, L.y + (y - L.y) * m);
      }
      const at = s.stop ? -1 : s.gas > 0.9 ? 1 : s.gas > 0.3 ? 0.5 : 0, V = s.V, y = at < 0 ? V.y1 + 14 * s.u : V.y1 - (V.y1 - V.y0) * at, fits = at < 0 ? false : Math.abs(s.lever - at) < 0.1;
      if (s.trigger !== null) {    // fire comes first; another weapon is a tap on WEAPON until it is there
        if (s.trigger !== s.weapon && t - tapT > 160) { await lift(R); tapT = t; await p.fingers('down', [[3, s.B.weapon.x, s.B.weapon.y]]); await p.fingers('up', [[3, s.B.weapon.x, s.B.weapon.y]]); } else if (R.on !== 'fire') { await lift(R); await lay(R, s.B.fire.x, s.B.fire.y); R.on = 'fire'; }
      } else if (!fits && !s.off.lever) { if (R.on !== 'lever') { await lift(R); await lay(R, V.x, V.y1 - (V.y1 - V.y0) * s.lever); R.on = 'lever'; } await slide(R, V.x, y); } else await lift(R);
    }
    await p.wait(1600); await pic('90_end'); got = await p.eval('(()=>{const d=SF.app.front.screen==="debrief"?SF.app.front.data:{};return {won:!!d.won,score:d.score|0,ticks:d.ticks|0,log:FLY.log,used:__used,options:SF.app.opts.gameplay+", "+SF.app.opts.touch,parts:Object.keys(SF.partErrors)};})()'); got.slow = Math.round(slow); got.loops = loops;
    if (got.used.key || got.used.mouse) why += ' KEYS OR A MOUSE WERE USED'; if (got.options !== mode + ', ' + way) why += ' FLOWN AS ' + got.options; if (got.parts.length) why += ' PART ERRORS ' + got.parts;
  } catch (e) { why = String(e.message).slice(0, 300); await pic('99_stopped').catch(() => 0); }
  if (p.errors.length) why += ' ERRORS ' + [...new Set(p.errors)].slice(0, 3).join(' | ').slice(0, 400); await p.close(); const ok = got.won && !why;
  console.log((ok ? 'WON  ' : 'NOT  ') + id + ' ' + mode + ', ' + way + (got.ticks ? ' in ' + (got.ticks / 25).toFixed(0) + ' s, score ' + got.score + ', touches ' + got.used.touch + ', keys ' + got.used.key + ', mouse ' + got.used.mouse + ', slowest picture ' + got.slow + ' ms' : '') + (why ? ' | ' + why : '') + (got.log ? '\n     ' + got.log.join(' | ') : '')); return ok;
}
(async () => {
  const jobs = []; for (const m of get('mission', 'T/1').split(',')) for (const g of get('mode', 'modern,classic').split(',')) for (const w of get('way', 'stick').split(',')) jobs.push(flight(m, g, w)); const r = await Promise.all(jobs); process.exit(r.every(Boolean) ? 0 : 1);
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
