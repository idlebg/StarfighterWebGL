// tools/visor_bench.js — the display alone over a real picture, without a graphics card: seconds instead of minutes while others use the card.
// First take situations out of the real page once (this needs the card): the picture without the display, and everything the display was given in that
// moment (d, the ship, the camera, how bright the picture is). Then draw the display of the copy as it is now over them, in any look, as often as one likes.
//
//   node tools/visor_bench.js DIR --take mission,dogfight,snow --size 1280x720,2560x1080          situations of tools/cockpit_shots.js -> DIR/<name>_<in|out>_<size>.png + .json
//   node tools/visor_bench.js DIR --at mission,snow --look glass,slim,behind                      -> DIR/now/<name>_<look>_<size>.png
//   ... --size 3840x2160 --from 1280x720   another window over the same picture · --js "(d,ui,t,v)=>{d.incoming=2}"  change what it is given, every picture
//   ... --steps 1,3,6,12 --act "(d,ui,v,f)=>{if(f===1)d.weapon=3}"      a row of pictures 1/60 s apart after something happens (f: pictures since then)
// GLASS and TACTICAL have the plain panes of LOW here; what the glass does to the picture behind it shows only in the real page.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { open } = require('./page_driver.js'), ROOT = path.join(__dirname, '..'), a = process.argv.slice(2), DIR = path.resolve(a[0] && a[0][0] !== '-' ? a.shift() : 'visor_bench');
const get = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }, url = (f) => 'file:///' + path.resolve(f).replace(/\\/g, '/');
// what the display was given, as text: craft become numbers, so that one ship is the same ship everywhere
const TAKE = `(()=>{const V=SF.app.visor,f=V.frame;V.frame=function(dt,d,s,map){window.__given={d,s,map};return f.apply(this,arguments);};
 window.__take=()=>{const A=SF.app,K=window.__given,L=V.L,E=[],ids=new Map(),craft=(e)=>{if(ids.has(e))return {$e:ids.get(e)};const n=E.length,o={};ids.set(e,n);E.push(o);for(const k of ['id','kind','alive','x','y','z','px','py','pz','type','born','xr'])if(typeof e[k]!=='object'&&e[k]!==undefined)o[k]=e[k];if(e.sdb)o.sdb={side:e.sdb.side,kill:e.sdb.kill};if(e.kind==='big'){o.nm=SF.bigName(e);const b=V.outline(e);o.hull=b?b.map((v,i)=>v/(i&1?L.H:L.W)):null;}o.ward=SF.wardText?SF.wardText(e):'PROTECT';return {$e:n};};
 const walk=(v,n)=>{if(v==null||typeof v!=='object')return typeof v==='function'||(typeof v==='number'&&!isFinite(v))?undefined:v;if(v.px!==undefined&&v.kind!==undefined&&v.alive!==undefined)return craft(v);if(n<=0||v instanceof HTMLElement||v.isObject3D||v.isMaterial)return undefined;if(Array.isArray(v)||ArrayBuffer.isView(v))return v.length>400?undefined:Array.from(v,(x)=>{const w=walk(x,n-1);return w===undefined?null:w;});const o={};for(const k in v){const w=walk(v[k],n-1);if(w!==undefined)o[k]=w;}return o;};
 const d=K.d,o={},c=d.camera,m=(q)=>({elements:Array.from(q.elements)});for(const k in d)if(!/^(ship|world|camera|objects|ground)$/.test(k)){const w=walk(d[k],5);if(w!==undefined)o[k]=w;}o.camera=c&&{matrixWorldInverse:m(c.matrixWorldInverse),projectionMatrix:m(c.projectionMatrix),matrixWorld:m(c.matrixWorld)};for(const k of ['shipForward','shipPos','aim'])if(d[k])o[k]={x:d[k].x,y:d[k].y,z:d[k].z};
 const s=d.ship,p=s.perf,q=V.glass.lum,space=!!(d.world&&d.world.space);o.ship={speed:s.speed,shields:s.shields,maxShields:s.maxShields,damage:s.damage,x:s.x,y:s.y,z:s.z,thrust_control:s.thrust_control,ground:space?0:s.groundCells(),perf:{engine:p.engine,control:p.control,shields:p.shields,weapons:Array.from(p.weapons)}};o.world={space};
 return JSON.stringify({d:o,E,s:Object.assign({},K.s),nose:[A.ui._retX/L.W,A.ui._retY/L.H],lum:{v:Array.from(q.v),m:Array.from(q.m),w:q.w,h:q.h},map:K.map&&K.map.toDataURL?K.map.toDataURL():null});};return 1;})()`;
// the page of the bench: the scripts of the display and nothing of the game
const PAGE = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${url(path.join(ROOT, 'demo/css/sf_visor.css'))}"><style>html,body{margin:0;background:#000;overflow:hidden}#bg{position:fixed;inset:0;width:100vw;height:100vh;object-fit:cover}</style><img id="bg">
${['sf_core', 'sf_fixed', 'sf_crystals', 'sf_ui', 'sf_letters', 'sf_pen', 'sf_glass', 'sf_labels', 'sf_visor_draw', 'sf_visor'].map((f) => '<script src="' + url(path.join(ROOT, 'demo/js/' + f + '.js')) + '"></script>').join('')}<script>
const V=SF.Visor;SF.CRYSTAL_COLOURS=[null,'#ff3b3b','#3bff6a','#ffe23b','#3b7bff','#ff3bf0','#3bf6ff','#ff9a2b','#1f6b3a'];SF.gfx={quality:{id:'low'}};SF.bigName=(e)=>e&&e.nm||'CRUISER';SF.wardText=(e)=>e&&e.ward||'PROTECT';V.prototype.outline=function(e){const b=e&&e.hull,L=this.L;return b?b.map((x,i)=>x*(i&1?L.H:L.W)):null;};
const UI=()=>({_retX:0,_retY:0,_awardT:0,elRackAward:{},_blinkT:0,_gainT:0,_gainV:null,_hitArcs:[],_hitT:0,_hitMarkT:0,_hitMarkKill:false,_shooters:[],_gems:[],_lockBox:null,_decayList(l,dt){let w=0;for(const q of l)if((q.t-=dt)>0)l[w++]=q;l.length=w;}});
window.SHOW=async(K,q)=>{const img=document.getElementById('bg');if(img.dataset.q!==q.bg){img.dataset.q=q.bg;img.src=q.bg;await img.decode();}for(const e of document.querySelectorAll('#sf-visor'))e.remove();document.body.className='';SF.uiOptions=Object.assign({},SF.uiOptions,{newHud:true,targetInfo:true,lines:0.5,hitDirection:true,pullUpWarn:true,firingMarkers:true,impactPipper:false,sides:false,calmFx:false},q.opt);
 const E=K.E,back=(v)=>{if(!v||typeof v!=='object')return v;if(v.$e!==undefined)return E[v.$e];if(Array.isArray(v))return v.map(back);const o={};for(const k in v)o[k]=back(v[k]);return o;},d=back(K.d),behind=q.look==='behind',v=new V(),G=v.glass,lum={v:Uint8Array.from(K.lum.v),m:Uint8Array.from(K.lum.m),w:K.lum.w,h:K.lum.h,at:1};d.ship.groundCells=()=>K.d.ship.ground;d.look=behind?null:q.look;d.cockpit=!behind;SF.app={visor:v,mode:'flight',ui:null,loop:null,ships:{items:E},minimap:{at:1}};
 let map=null;if(K.map){const im=new Image();im.src=K.map;await im.decode();map=document.createElement('canvas');map.width=im.width;map.height=im.height;map.getContext('2d').drawImage(im,0,0);}
 G.lum=lum;v.light=function(){this.u.lum=lum;const o={dt:1/60,panes:this.look==='glass'||this.look==='tactical',q:0,a:Math.min(1,Math.max(0,this.on*1.6-0.15)),sun:[0.5,0,0],time:0,move:[0,0]};G.tint=o.panes&&G.mask?o:null;this.u.under=G.tint?(gl,born,w,h)=>G.under(gl,born,w,h):null;};
 const ui=UI(),js=q.js?eval('('+q.js+')'):null,act=q.act?eval('('+q.act+')'):null;let n=0;const one=(draw,f)=>{if(js)js(d,ui,n/60,v,E);if(act&&f!=null)act(d,ui,v,f,E);v.frame(1/60,d,K.s,map);if(!v.pen)return;v.pen.__draw=v.pen.__draw||v.pen.draw;v.pen.draw=draw?v.pen.__draw:()=>{};ui._retX=K.nose[0]*v.L.W;ui._retY=K.nose[1]*v.L.H;v.overlay(ui,1/60,d);n++;};
 for(let i=0;i<110;i++)one(i>107);window.STEP=(from,to)=>{for(let j=from+1;j<=to;j++)one(true,j);};return v.lists.map((l)=>l.n).join('+');};document.title='ready';</script>`;

const src = fs.readFileSync(path.join(__dirname, 'cockpit_shots.js'), 'utf8'), a0 = src.indexOf('const HELP'), { HELP, AT } = new Function(src.slice(a0, src.indexOf('\n};', src.indexOf('const AT = {')) + 3) + 'return {HELP,AT};')();
async function take(names, sizes) {
  await Promise.all(names.map(async (k) => {
    const [query, n, set, until] = AT[k], p = await open(query + '&cam=cockpit&look=slim&hud=new&quality=' + get('q', 'high'), { size: sizes[0].split('x').map(Number), file: true });
    try {
      await p.ready(); await p.eval(HELP); await p.until('SF.app.game.combat.status.status!=="zoomin"', 30000); await p.eval('0,' + set); const t0 = await p.eval('SF.app.loop.ticks'); await p.until(until || 'SF.app.loop.ticks>' + (t0 + n), 60000); await p.eval('CP.stop()'); await p.eval(TAKE);
      for (const s of sizes) { const [w, h] = s.split('x').map(Number); await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await p.eval('dispatchEvent(new Event("resize")),SF.app.holdRes=true'); for (const c of ['in', 'out']) {
        await p.eval(c === 'out' ? 'SF.app.cam="chase",SF.app.chase.reset()' : 'SF.app.cam="cockpit",SF.app.lookQ="slim"'); await p.wait(1300); const f = path.join(DIR, k + '_' + c + '_' + s); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(f + '.json', await p.eval('__take()'));
        await p.eval('document.head.insertAdjacentHTML("beforeend","<style id=nohud>#sf-visor,#sf-fps,#ui-prompt,#sf-hint{visibility:hidden!important}</style>")'); await p.wait(120); await p.shot(f + '.png'); await p.eval('document.getElementById("nohud").remove()'); } }
      console.log(k, 'taken', p.errors.slice(0, 2));
    } catch (e) { console.log(k, 'failed:', String(e.message).slice(0, 300)); } finally { await p.close(); }
  }));
}
async function draw(names, looks, sizes) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf_bench_')); fs.mkdirSync(path.join(root, 'demo')); fs.writeFileSync(path.join(root, 'demo/index.html'), PAGE); const p = await open('', { size: [1280, 720], file: true, gpu: false, root }); let n = 0;
  try {
    await p.until('document.title==="ready"', 20000); const steps = get('steps', '').split(',').filter(Boolean).map(Number);
    for (const k of names) for (const s of sizes) for (const look of looks) {
      const f = path.join(DIR, k + '_' + (look === 'behind' ? 'out' : 'in') + '_' + get('from', s)); if (!fs.existsSync(f + '.json')) { console.log('not taken yet:', f); continue; } const [w, h] = s.split('x').map(Number); await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await p.eval('SHOW(' + fs.readFileSync(f + '.json', 'utf8') + ',' + JSON.stringify({ bg: url(f + '.png'), look, js: get('js', ''), act: get('act', ''), opt: JSON.parse(get('opt', '{}')) }) + ')'); let was = 0;
      for (const t of steps.length ? steps : [0]) { if (t) await p.eval('STEP(' + was + ',' + t + ')'); was = t; await p.eval('new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(r)))'); await p.shot(path.join(DIR, 'now', k + '_' + look + '_' + s + (steps.length ? '_' + String(t).padStart(3, '0') : '') + '.png')); n++; }
    }
    if (p.errors.length) console.log('ERRORS', p.errors.slice(0, 4));
  } catch (e) { console.log('failed:', String(e.message).slice(0, 600)); } finally { await p.close(); fs.rmSync(root, { recursive: true, force: true }); } console.log(n, 'pictures in', path.join(DIR, 'now'));
}
const sizes = get('size', '1280x720').split(',');
(get('take', '') ? take(get('take').split(','), sizes) : draw(get('at', 'mission').split(','), get('look', 'glass,tactical,slim,clean,behind').split(','), sizes)).then(() => process.exit(0));
