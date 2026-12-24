// tools/cockpit_shots.js — the looks of the cockpit and the display from behind, side by side: one page for each situation, the simulation stopped at
// the right moment, then a picture for every look and every window size. The same moment for both copies of the game, so sheets show before | after.
//
//   node tools/cockpit_shots.js OUT_DIR                                        all situations, all looks, 1280x720
//   node tools/cockpit_shots.js OUT_DIR --at mission,snow --look glass,slim,behind --size 1280x720,2560x1080,3840x2160
//   node tools/cockpit_shots.js OUT_DIR --root .claude/worktrees/before        another copy of the game (before / after)
//   ... --q ultra  the quality · --hud new  the display from behind (new, old) · --js "code"  run in the page before the pictures
//   ... --cost     the display's own time on the main thread instead of pictures (milliseconds for a frame, average and 99 %)
'use strict';
const path = require('path'), { open } = require('./page_driver.js'), a = process.argv.slice(2), OUT = a[0] && a[0][0] !== '-' ? a.shift() : 'shots';
const get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
// what the page does: a pin for the ship, a robot that flies to the nearest enemy, the stop of the simulation
const HELP = `window.CP={P:16777216,
  pin(x,y,z,h,p,r,v){const A=SF.app;A._pin=()=>{const s=A.ship,R=SF.ROT/360;s.x=x;s.y=y;s.z=z;s.x_rot=Math.round(h*R)&SF.ROT_LIMIT;s.y_rot=Math.round((p||0)*R)&SF.ROT_LIMIT;s.x_dir=s.x_rot;s.y_dir=s.y_rot;s.z_rot=Math.round((r||0)*R)&SF.ROT_LIMIT;s.speed=v||1700;s.savePrev();};},
  land(x,y){return Math.max(0,SF.app.world.findHeight(SF.wrap(x),SF.wrap(y)))/8;},
  stop(){const g=SF.app.game;if(!g._t){g._t=g.tick;g.tick=()=>{};}return true;},
  // a ship as one has it after some missions: weapons, crystals in the rack
  arm(){const A=SF.app,w=A.ship.perf.weapons;[2,10,8,1,0,2,3,0].forEach((n,i)=>{w[i]=n;});[1,3,2,7].forEach((n,i)=>{A.bonus.pickups[i]=n;});A.bonus.pickupCount=0;},
  // out of the mothership's bay at once
  out(){const M=SF.app.game.mm;if(M&&M.dock.status!==0){M.dock.status=0;M.dock.ship=null;M.docked=null;}},
  foe(kind){const A=SF.app,s=A.ship;let b=null,bd=1e9;for(const e of A.ships.items)if(e.alive&&e.kind===(kind||'fighter')&&e.sdb&&e.sdb.side===0){const d=Math.hypot(SF.wrapDelta(e.x/CP.P-s.x),SF.wrapDelta(e.y/CP.P-s.y),e.z/CP.P-s.z);if(d<bd){bd=d;b=e;}}return b&&{e:b,d:bd};},
  // the ship behind an enemy fighter, looking at it: dist cells away; turn: so many degrees beside it
  tail(dist,off,kind,turn){CP.out();const A=SF.app,f=CP.foe(kind);if(!f)return false;const e=f.e;A._pin=()=>{const s=A.ship,a=SF.rotToRad(e.xr)+(off||0.3),x=e.x/CP.P+Math.sin(a)*dist,y=e.y/CP.P+Math.cos(a)*dist,z=Math.max(e.z/CP.P+0.5,CP.land(x,y)+1.5),dx=SF.wrapDelta(e.x/CP.P-x),dy=SF.wrapDelta(e.y/CP.P-y);s.x=SF.wrap(x);s.y=SF.wrap(y);s.z=z;s.x_rot=Math.round((Math.atan2(-dx,-dy)/6.28318+0.004+(turn||0)/360)*SF.ROT)&SF.ROT_LIMIT;s.y_rot=Math.round((Math.atan2(e.z/CP.P-z,Math.hypot(dx,dy))/6.28318-0.006)*SF.ROT)&SF.ROT_LIMIT;s.x_dir=s.x_rot;s.y_dir=s.y_rot;s.z_rot=Math.round(0.05*SF.ROT);s.speed=1700;s.savePrev();};return true;},
  // space: the ship D cells before x, y, z, on its way there; the things on the map by their number (9 to 24 rocks, 1 to 8 guns); a free way to the first of a list; stop at once when f() is true
  face(x,y,z,D,v,a){const s=SF.app.ship;s.x=SF.wrap(x+Math.sin(a)*D);s.y=SF.wrap(y+Math.cos(a)*D);s.z=z;s.x_rot=Math.round(Math.atan2(Math.sin(a),Math.cos(a))/6.28318*SF.ROT)&SF.ROT_LIMIT;s.y_rot=s.z_rot=s.y_dir=0;s.x_dir=s.x_rot;s.speed=v||3400;s.savePrev();SF.app._pin=null;},
  things(lo,hi){const w=SF.app.world,s=SF.app.ship,L=[];for(let i=0;i<16384;i++)if(w.poly[i]>=lo&&w.poly[i]<=hi)L.push({x:(i&127)*2,y:(i>>7)*2,z:w.objectBaseHeight(i&127,i>>7)/SF.STEPS_PER_CELL});const far=(q)=>Math.hypot(SF.wrapDelta(q.x-s.x),SF.wrapDelta(q.y-s.y));return L.sort((a,b)=>far(a)-far(b));},
  fly(L,D,v){const all=CP.things(1,24);for(const q of L.slice(0,60))for(let k=0;k<12;k++){const a=k*0.5236;if(all.some((o)=>{if(o.x===q.x&&o.y===q.y)return false;for(let d=1.5;d<=D+2;d++)if(Math.hypot(SF.wrapDelta(o.x-q.x-Math.sin(a)*d),SF.wrapDelta(o.y-q.y-Math.cos(a)*d))<1.6&&Math.abs(o.z-q.z)<2.2)return true;return false;}))continue;CP.face(q.x,q.y,q.z,D,v,a);return q;}return null;},
  when(f){const g=SF.app.game,t=g.tick;g.tick=function(...a){if(CP.stopped)return;const r=t.apply(this,a);if(f())CP.stopped=true;return r;};}};
  SF.app.ship.god=true;for(const id of ['sf-hint','sf-prompt'])if(document.getElementById(id))document.getElementById(id).remove();`;
// query, ticks to run after the set-up, the set-up, and perhaps what to wait for instead of the ticks
const AT = {
  mission: ['?mission=T/3', 150, 'CP.arm();CP.pin(89,68,4.6,37,-3,7)'],
  dogfight: ['?mission=T/7', 120, 'CP.arm();SF.app.ctrl.weapon=SF.WEAPON.ATA;CP.tail(5.5)'],
  snow: ['?mission=E/13', 110, 'CP.arm();CP.out();CP.pin(171,217,CP.land(171,217)+2.4,8,-3,-6)'],
  night: ['?mission=E/7', 130, 'CP.arm();SF.app.ctrl.weapon=SF.WEAPON.ATA;CP.tail(7,0.8)'],
  docking: ['?mission=T/1', 130, '(()=>{CP.arm();const M=SF.app.game.mm,m=M.mother(),a=SF.rotToRad(m.xr);for(const o of SF.app.game.groundList)if(o[2]===0)o[2]=1;M.flagWaitingToDock=1;CP.pin(m.x/CP.P+Math.sin(a)*13+0.4,m.y/CP.P+Math.cos(a)*13,m.z/CP.P+0.5,m.xr/SF.ROT*360+3,-1.5,4)})()'],
  battle: ['?battle=own&map=ACADEMY1_M_09M_09&f=6,0,2&e=8,0,2&join=1&seed=7', 260, 'CP.arm();SF.app.ctrl.weapon=SF.WEAPON.ATA;CP.tail(6,0.5)'],
  lava: ['?map=EARTH1_E_11E_11', 90, 'CP.pin(202,99,CP.land(202,99)+1.6,0,-9,0)'],
  low: ['?map=ACADEMY1_BLNKBLNK', 90, 'CP.pin(132,140,CP.land(132,140)+0.9,20,-14,0,3400)'],
  cruiser: ['?mission=T/7', 130, 'CP.arm();SF.app.ctrl.weapon=SF.WEAPON.ATA;CP.tail(17,1.1,"big")'],
  space: ['?mission=T/8', 130, 'CP.arm();SF.app.ctrl.weapon=SF.WEAPON.ATA;CP.tail(7,0.6)'],
  // the marked target far off the picture; the eyes on it while the ship flies on; in the mothership's bay
  away: ['?mission=T/7', 120, 'CP.arm();SF.app.ctrl.weapon=SF.WEAPON.ATA;CP.tail(9,2.2,0,130)'],
  eyes: ['?mission=T/7', 120, 'CP.arm();SF.app.ctrl.weapon=SF.WEAPON.ATA;CP.tail(9,0.6,0,52);(()=>{const I=SF.app.input,f=I.isDown;I.isDown=(c)=>c==="KeyT"||f.call(I,c);})()'],
  bay: ['?mission=T/4', 60, 'CP.arm()'],
  jammer: ['?mission=E/1', 110, 'CP.arm();CP.pin(120,120,CP.land(120,120)+3.5,40,-4,0)'],
  // space: a rock ahead, the end of the field; the megaship; a ship that has been hit
  rock: ['?mission=T/8', 2, 'CP.arm(),CP.out(),CP.fly(CP.things(9,24),13),CP.when(()=>SF.space.danger&&SF.space.danger.kind==="rock"&&SF.space.danger.t<1.15)', 'CP.stopped'],
  edge: ['?mission=T/8', 2, 'CP.arm(),CP.out(),CP.face(SF.space.edge.x,SF.app.ship.y,SF.app.ship.z+9,14,3000,-1.5708),CP.when(()=>SF.space.near&&SF.space.near.far<8)', 'CP.stopped'],
  mega: ['?mission=T/3', 60, 'CP.arm(),SF.app.bonus.megaStart(40),CP.pin(89,68,4.6,37,-3,7)'],
  hurt: ['?mission=T/3', 100, 'CP.arm(),CP.pin(89,68,4.6,37,-3,7),SF.app.ship.god=false,setInterval(()=>{const s=SF.app.ship;s.shields=14;s.damage|=2;},30)'],
};
(async () => {
  const root = get('root', undefined), looks = get('look', 'glass,tactical,slim,clean,behind').split(','), sizes = get('size', '1280x720').split(','), q = get('q', 'high'), cost = a.includes('--cost'), at = get('at', cost ? 'mission,battle' : Object.keys(AT).slice(0, 6).join(',')).split(','), hud = get('hud', ''), js = get('js', '');
  const one = async (k) => {
    const [query, n, set, until] = AT[k], s0 = sizes[0].split('x').map(Number), p = await open(query + '&cam=cockpit&look=glass&quality=' + q + (hud ? '&hud=' + hud : ''), Object.assign({ size: s0, file: true, alone: cost }, root ? { root } : {}));
    try {
      await p.ready(); await p.eval(HELP); await p.until('SF.app.game.combat.status.status!=="zoomin"', 20000); await p.eval('SF.app.api&&0,' + set.replace(/^\(\(\)=>/, '(()=>')); const t0 = await p.eval('SF.app.loop.ticks'); await p.until(until || 'SF.app.loop.ticks>' + (t0 + n), 60000);
      await p.eval('CP.stop()'); if (js) await p.eval(js);
      for (const s of sizes) {
        const [w, h] = s.split('x').map(Number); await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await p.eval('dispatchEvent(new Event("resize")),SF.app.holdRes=true');
        for (const l of looks) {
          await p.eval(l === 'behind' ? 'SF.app.cam="chase",SF.app.chase.reset()' : 'SF.app.cam="cockpit",SF.app.lookQ="' + l + '"'); await p.wait(cost ? 600 : 1500);
          if (cost) {
            const r = await p.eval(`new Promise((ok)=>{const A=SF.app,T=[],w=[];let t=0;for(const [o,k] of [[A.visor,'frame'],[A.ui,'frame'],[A.minimap,'frame'],[A.battle,'frame']]){if(!o||!o[k])continue;const f=o[k];w.push([o,k,Object.prototype.hasOwnProperty.call(o,k)?f:null]);o[k]=function(...a){const s=performance.now(),r=f.apply(this,a);t+=performance.now()-s;return r;};}
              let n=0;const tick=()=>{T.push(t);t=0;if(++n<400)requestAnimationFrame(tick);else{for(const [o,k,f] of w)if(f)o[k]=f;else delete o[k];T.shift();T.sort((a,b)=>a-b);ok({avg:T.reduce((a,b)=>a+b,0)/T.length,p99:T[Math.floor(T.length*0.99)]});}};requestAnimationFrame(tick);})`);
            console.log(k.padEnd(10) + l.padEnd(10) + s.padEnd(11) + r.avg.toFixed(3) + ' / ' + r.p99.toFixed(2) + ' ms');
          } else await p.shot(path.join(OUT, k + '_' + l + '_' + s + '.png'));
        }
      }
      if (p.errors.length) console.log(k, 'ERRORS', p.errors.slice(0, 4));
    } catch (e) { console.log(k, 'failed:', String(e.message).slice(0, 300)); } finally { await p.close(); }
  };
  if (cost) for (const k of at) await one(k); else await Promise.all(at.map(one));
  if (!cost) console.log(at.length * looks.length * sizes.length, 'pictures in', OUT);
})();
