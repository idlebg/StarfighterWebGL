// tools/fly_page.js — a whole mission in the real page, flown by the pilot of tests/pilot.js, who has the page's own controls and nothing else (a hand on
// the mouse, a throttle, a trigger; he sees late and his hand shakes). Pictures on the way, what happened, and the page's errors. For looking at the
// display, the camera and the effects as they are while somebody plays, not in a stopped picture.
//
//   node tools/fly_page.js OUT_DIR --mission T/1 --look glass                            a picture every 6 s until the mission ends (at most 240 s)
//   node tools/fly_page.js OUT_DIR --mission T/3,T/7,E/1 --look glass,slim,behind --size 1600x900 --every 4 --max 120
//   ... --skill 0..2  (0 a beginner) · --god  he cannot die · --hud new|old  the display from behind · --q low|high|ultra · --js "code"  run in the page before he starts
//   ... --when "code" --shots 6      pictures only when the code is true in the page (at least 0.7 s apart), e.g. "SF.app.visor.edge.length>1"
'use strict';
const fs = require('fs'), path = require('path'), { open } = require('./page_driver.js'), a = process.argv.slice(2), OUT = a[0] && a[0][0] !== '-' ? a.shift() : 'flight';
const get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }, has = (k) => a.includes('--' + k);
// the pilot's class out of the node file, for the page
const src = fs.readFileSync(path.join(__dirname, '../tests/pilot.js'), 'utf8'), PILOT = src.slice(src.indexOf('const SKILL') >= 0 ? src.indexOf('const SKILL') : src.indexOf('class Pilot'), src.indexOf('module.exports')).replace(/^const SKILL/, 'var SKILL');
const START = (skill) => `(()=>{const P24=16777216,TAU=Math.PI*2,D=Math.PI/180,wrap=(d)=>((d+128)%256+256)%256-128,wrapPi=(a)=>a-TAU*Math.floor((a+Math.PI)/TAU),clamp=(v,a,b)=>(v<a?a:v>b?b:v);${PILOT}
  const A=SF.app,F=window.FLY={SF,held:new Set(),t:0,bumped:false,get sh(){return A.ship;},get P(){return A.proxy;},get g(){return A.game;},get M(){return A.game.mm;},get w(){return A.world;},get data(){return A.game.mm.data;},get mouse(){return A.mouse;},get status(){return A.game.combat.status.status;},get over(){const s=this.status;return s==='missioncompleted'||s==='gameover';},log:[]};
  const isDown=A.input.isDown.bind(A.input);A.input.isDown=(c)=>F.held.has(c)||isDown(c);const P=F.pilot=new Pilot(F,{hand:'mouse',skill:${skill},wise:true});let game=null,st='';
  F.hook=()=>{if(game===A.game)return;game=A.game;const f=game.tick;game.tick=function(...q){F.t++;try{if(!F.over&&game.mm){P.think();if(F.weapon!==undefined)A.ctrl.weapon=F.weapon;}}catch(e){F.err=String(e.stack||e).slice(0,300);}const r=f.apply(this,q);F.bumped=false;if(game.mm){for(const e of game.mm.events)if(e.type==='bigBump')F.bumped=true;const s=F.status+'/'+game.mm.dock.status;if(s!==st){st=s;F.log.push((F.t/25).toFixed(1)+' s '+s);}}for(const e of game.combat.events)if(e.type==='playerDestroyed')F.log.push((F.t/25).toFixed(1)+' s ship lost');return r;};};F.hook();return true;})()`;
(async () => {
  const size = get('size', '1280x720').split('x').map(Number), every = +get('every', 6), max = +get('max', 240), when = get('when', ''), shots = +get('shots', 60), looks = get('look', 'glass').split(','), missions = get('mission', 'T/1').split(',');
  const one = async (id, look) => {
    const p = await open('?mission=' + id + '&cam=' + (look === 'behind' ? 'chase' : 'cockpit&look=' + look) + '&quality=' + get('q', 'high') + '&hud=' + get('hud', 'new'), { size, file: true }), name = id.replace('/', '') + '_' + look; let n = 0;
    try {
      await p.ready(); await p.eval('SF.app.holdRes=true;' + (has('god') ? 'SF.app.ship.god=true;' : '') + get('js', '0')); await p.eval(START(+get('skill', 1))); const t0 = Date.now(); let last = -1e9;
      while ((Date.now() - t0) / 1000 < max && n < shots) {
        await p.wait(when ? 60 : 200); const s = await p.eval('(()=>{FLY.hook();return {over:FLY.over,err:FLY.err,go:' + (when ? '!!(' + when + ')' : 'true') + '};})()'), t = Date.now(); if (s.err) { console.log(name, 'pilot:', s.err); break; }
        if (s.go && t - last > (when ? 700 : every * 1000)) { last = t; await p.shot(path.join(OUT, name + '_' + String(n++).padStart(2, '0') + '.png')); } if (s.over) { await p.wait(1500); await p.shot(path.join(OUT, name + '_end.png')); break; }
      }
      const e = await p.eval('({log:FLY.log,shields:SF.app.ship.shields,score:SF.app.destr?SF.app.destr.score:0,obj:SF.app.game.mm.objective()})'); console.log(name.padEnd(12), n + ' pictures', '|', e.log.join(' | '), '| score', e.score, '| left', e.obj.targets, e.obj.ships); if (p.errors.length) console.log(name, 'ERRORS', [...new Set(p.errors)].slice(0, 4));
    } catch (e) { console.log(name, 'failed:', String(e.message).slice(0, 300)); } finally { await p.close(); }
  };
  const all = []; for (const id of missions) for (const l of looks) all.push([id, l]); const go = async () => { while (all.length) await one(...all.shift()); }; await Promise.all([go(), go(), go()]);
})();
