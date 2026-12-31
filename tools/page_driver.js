// tools/page_driver.js — the page in a headless Chrome on the real graphics card, driven from node: keys, mouse, JavaScript, screenshots,
// console errors. No package needed (Node 22 has WebSocket); a throwaway profile unless one is given, so nobody's saved game is
// touched. It runs in real time at 60 frames a second, which the hidden browser pane does not. Pages share the graphics card by turns (gpu_turn.js):
// { alone: true } waits until nobody else draws, for frame times. { root: DIR, file: true } opens another copy of the game. { before: 'js' } runs in the page before its own scripts.
// { touch: true }: a window with fingers instead of a mouse, in any size (a tablet); p.fingers('down' | 'move' | 'up', [[number, x, y], ...]) lays several of them on the glass, each by its own number.
//
//   const { open } = require('../tools/page_driver.js');
//   const p = await open('?mission=T/1', { size: [1280, 720], file: true, storage: { 'idleStarF.options': '{...}' } });      // file: straight from the disk; without it over python tools/serve.py
//   await p.ready();                                   // the map is loaded and the game runs
//   await p.hold(['KeyD', 'ShiftLeft'], 1500); await p.press('KeyC'); await p.move(300, 0); await p.click(640, 360);
//   const v = await p.eval('SF.app.ship.speed'); await p.shot('docs/screens/x.png'); console.log(p.errors); await p.close();
//
//   node tools/page_driver.js "?map=ACADEMY1_BLNKBLNK" out.png 3000      one picture after 3 s
//   SF_BROWSER=edge (or the path of another browser made from Chromium) and SF_PAGE=StarfighterWebGL.html (another page than demo/index.html) hold for every tool that uses this one
//   --old holds for every tool too: the page as on an old desktop. --card small: of two graphics cards the weak one draws (often the one inside the processor); --cpu 4: the page's own work takes four
//   times as long. --old is both. The first page then says which card draws. What the browser does beside the page (translating shaders, the graphics driver) keeps its speed: a real old computer starts slower
//   --phone: --old in the window of a phone held sideways (844 x 390, three pixels to a point, fingers instead of a mouse); every --size is then ignored. It shows what fits, what is asked of the card and how
//   the page behaves; it is still a desktop's card: a phone's works in tiles, there every full-size pass and every look at the depth costs more than here. Only a real phone tells (python tools/serve.py --lan)
'use strict';
const fs = require('fs'), net = require('net'), os = require('os'), path = require('path'), { spawn } = require('child_process');
// every tool that uses this one answers --help with the lines at its head, and does nothing else then
if (require.main && process.argv.slice(2).some((a) => a === '--help' || a === '-h')) { const l = fs.readFileSync(require.main.filename, 'utf8').split(/\r?\n/).filter((t, i) => i || !t.startsWith('#!')), n = l.findIndex((t) => !t.startsWith('//')); console.log(l.slice(0, n).map((t) => t.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0); }
const { take } = require('./gpu_turn.js');
// --old, --phone, --card small, --cpu N: taken out of the command line here, so no tool has to know them
const word = (k, value) => { const i = process.argv.indexOf('--' + k); return i < 2 ? '' : process.argv.splice(i, value ? 2 : 1)[value ? 1 : 0] || ''; };
const PHONE = !!word('phone'), OLD = !!word('old') || PHONE, CARD = word('card', true) || (OLD ? 'small' : ''), CPU = +word('cpu', true) || (OLD ? 4 : 1); let told = false;
// --phone: the page is told what a phone's card can and cannot (web3dsurvey.com, December 2026): 256 numbers of four for a shader (nearly every Adreno), 13 pictures (PowerVR), pictures of 4096, no clock, no list
// of finished shaders, no smooth look at 32-bit floats. The desktop's card under it does not mind being asked for more: tools/quality_try.js counts what the shaders use
const PHONES_CARD = `(() => { const P = WebGL2RenderingContext.prototype, get = P.getParameter, ext = P.getExtension, NO = ['EXT_disjoint_timer_query_webgl2', 'KHR_parallel_shader_compile', 'OES_texture_float_linear', 'EXT_color_buffer_half_float', 'EXT_render_snorm', 'WEBGL_render_shared_exponent'], MOST = { 0x8DFB: 256, 0x8DFD: 256, 0x8872: 13, 0x0D33: 4096, 0x8D57: 4 };
  P.getParameter = function (n) { const v = get.call(this, n); return MOST[n] < v ? MOST[n] : v; }; P.getExtension = function (n) { return NO.includes(n) ? null : ext.call(this, n); }; window.__phonesCard = true; })()`;
const DRAWS = `(() => { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return 'no WebGL 2'; const e = g.getExtension('WEBGL_debug_renderer_info'), n = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)), l = g.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); return n; })()`;
const ROOT = path.join(__dirname, '..'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
// another copy of the game by its short path ('.claude/worktrees/before'), from the main folder or from inside a copy; says so at once if there is none
const copyOf = (d) => { const f = [path.resolve(ROOT, d), path.resolve(ROOT, '../../..', d)].find((x) => fs.existsSync(path.join(x, 'demo/index.html'))); if (!f) throw new Error('no copy of the game in ' + d); return f; };
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', WISH = process.env.SF_BROWSER || '';
const EXE = [WISH === 'edge' ? EDGE : WISH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'].find((f) => f && fs.existsSync(f));
const VK = { ShiftLeft: 16, ShiftRight: 16, ControlLeft: 17, Tab: 9, Enter: 13, Escape: 27, Space: 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46, Backspace: 8, PageUp: 33, PageDown: 34 };
const keyOf = (c) => { const m = /^(?:Key([A-Z])|Digit(\d))$/.exec(c); return m ? (m[1] || m[2]).toLowerCase() : c === 'Space' ? ' ' : /^Shift/.test(c) ? 'Shift' : /^Control/.test(c) ? 'Control' : c; };
const vk = (c) => VK[c] || (/^F(\d+)$/.test(c) ? 111 + +c.slice(1) : keyOf(c).toUpperCase().charCodeAt(0));

// The computer's own mouse is never touched. A page that locks it holds it for real, also one that nobody sees: the cursor is caught in the hidden window, whoever works at the computer (found on
// 2026-12-24, the hard way). So no page of this driver reaches the browser's lock: it hears no, as a page without the focus always did, or with { lock: 'played' } it gets one made of the same calls
// and events (p.move moves it; window.__refuse = n: the next n times the answer is no, as a browser does it for a second after Esc). Do not go round this with a lock of the browser.
const LOCK = (played) => `(() => { let el = null; const say = (n) => setTimeout(() => document.dispatchEvent(new Event(n)), 0); window.__refuse = ${played ? 0 : 'Infinity'};
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => el });
  Element.prototype.requestPointerLock = function () { if (window.__refuse > 0) { window.__refuse--; say('pointerlockerror'); return Promise.reject(new DOMException('the browser says no', 'NotAllowedError')); } if (el !== this) { el = this; say('pointerlockchange'); } return Promise.resolve(); };
  Document.prototype.exitPointerLock = function () { if (el) { el = null; say('pointerlockchange'); } }; })()`;

// throwaway profiles that nobody could take away (a program that was stopped) are gone a day later: 45 MB each, they had grown to 60 GB
let swept = false; const sweep = () => { if (swept) return; swept = true; try { const T = os.tmpdir(), old = Date.now() - 864e5; let n = 0; for (const f of fs.readdirSync(T)) { if (n > 40) break; if (!f.startsWith('sf_page_')) continue; const d = path.join(T, f); if (fs.statSync(d).mtimeMs < old) { n++; fs.promises.rm(d, { recursive: true, force: true }).catch(() => {}); } } } catch (e) { /* another one is at it */ } };

async function open(query, o) {
  o = Object.assign({ size: [1280, 720], file: false, port: 8770, storage: null, gpu: true, profile: null, alone: false, root: ROOT, scale: 1, args: [], headless: true, touch: PHONE }, o, PHONE ? { size: [844, 390], scale: 3, touch: true } : {});
  if (!EXE) throw new Error('no Chrome and no Edge here: say where one is, SF_BROWSER=/path/to/it');
  if (!o.file && !o.blank && !process.env.SF_PAGE && !(await new Promise((r) => { const c = net.connect(o.port, 'localhost', () => { c.destroy(); r(true); }); c.on('error', () => r(false)); }))) throw new Error('nothing answers on port ' + o.port + ': start python tools/serve.py' + (o.port === 8770 ? '' : ' ' + o.port) + ' first, or open the page from the disk with { file: true }');
  const slow = o.gpu && setTimeout(() => console.error('waiting for a turn on the graphics card: other pages draw on it (tools/gpu_turn.js)'), 15000), turn = o.gpu ? await take(o.alone) : { done() {} }; clearTimeout(slow);
  sweep(); const dir = o.profile || fs.mkdtempSync(path.join(os.tmpdir(), 'sf_page_')), gl = o.gpu ? ['--use-angle=' + ({ win32: 'd3d11', darwin: 'metal' }[process.platform] || 'gl'), '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const c = spawn(EXE, [...(o.headless ? ['--headless=new'] : []), ...gl, ...(CARD === 'small' ? ['--force_low_power_gpu'] : []), ...o.args, '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-component-update', '--disable-background-networking', '--disable-sync', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--allow-file-access-from-files', '--user-data-dir=' + dir, '--remote-debugging-port=0', '--window-size=' + o.size.join(), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((res, rej) => { let s = ''; c.stderr.on('data', (d) => { s += d; const m = /DevTools listening on (ws:\S+)/.exec(s); if (m) res(m[1]); }); c.on('exit', () => { turn.done(); rej(new Error('Chrome ended: ' + s.slice(-300))); }); });
  const base = wsUrl.replace(/^ws:/, 'http:').replace(/\/devtools.*/, ''), tab = (await (await fetch(base + '/json')).json()).find((t) => t.type === 'page'), ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0, paused = null; const open_ = new Map(), errors = [], logs = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data); if (m.id) { const q = open_.get(m.id); open_.delete(m.id); if (m.error) q.rej(new Error(m.error.message)); else q.res(m.result); return; }
    if (m.method === 'Debugger.paused') { const r = paused; paused = null; if (r) r(m.params.callFrames.slice(0, 14).map((f) => (f.functionName || '(no name)') + ' ' + String(f.url || '').split('/').pop() + ':' + (f.location.lineNumber + 1) + ':' + (f.location.columnNumber + 1))); }
    if (m.method === 'Runtime.exceptionThrown') { const x = m.params.exceptionDetails; errors.push((x.exception && x.exception.description || x.text).slice(0, 500)); }
    if (m.method === 'Runtime.consoleAPICalled') { const t = m.params.args.map((a) => a.value !== undefined ? String(a.value) : a.description || '').join(' '); logs.push(m.params.type + ': ' + t); if (m.params.type === 'error') errors.push(t.slice(0, 500)); }
  };
  const send = (method, params) => new Promise((res, rej) => { open_.set(++id, { res, rej }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: o.size[0], height: o.size[1], deviceScaleFactor: o.scale, mobile: o.touch });
  if (o.touch) { await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36', platform: 'Linux armv81' }); }
  if ((CARD || CPU > 1) && !told) { told = true; const r = await send('Runtime.evaluate', { expression: DRAWS, returnByValue: true }); console.error((PHONE ? 'in the window of a phone: drawn by ' : 'as on an old desktop: drawn by ') + r.result.value + (CPU > 1 ? ', the page ' + CPU + ' times slower' : '')); }
  if (CPU > 1) await send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: LOCK(o.lock === 'played') });
  if (PHONE) await send('Page.addScriptToEvaluateOnNewDocument', { source: PHONES_CARD });
  if (o.before) await send('Page.addScriptToEvaluateOnNewDocument', { source: o.before });
  if (o.storage) await send('Page.addScriptToEvaluateOnNewDocument', { source: 'try{if(!sessionStorage.__seeded){sessionStorage.__seeded=1;const s=' + JSON.stringify(o.storage) + ';for(const k in s)localStorage.setItem(k,s[k]);}}catch(e){}' });
  const url = (q) => (process.env.SF_PAGE ? 'file:///' + path.resolve(process.env.SF_PAGE).replace(/\\/g, '/') : o.file ? 'file:///' + path.resolve(o.root, 'demo/index.html').replace(/\\/g, '/') : 'http://localhost:' + o.port + '/demo/index.html') + (q || '');
  let mx = o.size[0] / 2, my = o.size[1] / 2, buttons = 0;
  const p = {
    errors, logs, send, wait,
    async eval(js) { const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result.value; },
    async goto(q) { await send('Page.navigate', { url: url(q) }); await wait(300); },
    async until(js, ms) { const t0 = Date.now(); for (;;) { let v = false; try { v = await p.eval(js); } catch (e) { v = false; } if (v) return v; if (Date.now() - t0 > (ms || 30000)) throw new Error('waited too long for ' + js + ' | ' + errors.join(' | ')); await wait(60); } },
    ready: () => p.until('!!(window.SF && SF.app && SF.app.ship && !SF.app.loading && SF.app.loop.ticks > 4)', 90000),   // a busy computer needs its time
    down: (code) => send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyOf(code), windowsVirtualKeyCode: vk(code), text: /^(Key|Digit)|Space/.test(code) ? keyOf(code) : code === 'Enter' ? '\r' : undefined }),
    up: (code) => send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyOf(code), windowsVirtualKeyCode: vk(code) }),
    async press(code, ms) { await p.down(code); await wait(ms || 40); await p.up(code); await wait(30); },
    async hold(codes, ms) { for (const k of codes) await p.down(k); await wait(ms); for (const k of codes) await p.up(k); },
    async at(x, y) { mx = x; my = y; await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons }); },
    async button(b, on) { const bit = { left: 1, right: 2, middle: 4 }[b]; buttons = on ? buttons | bit : buttons & ~bit; await send('Input.dispatchMouseEvent', { type: on ? 'mousePressed' : 'mouseReleased', x: mx, y: my, button: b, buttons, clickCount: 1 }); },
    async tap(x, y) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await wait(40); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(60); },      // (--phone: a finger)
    fingers: (what, list) => send('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[what], touchPoints: list.map(([id, x, y]) => ({ id, x, y })) }),
    async click(x, y, b) { await p.at(x, y); await p.button(b || 'left', true); await wait(30); await p.button(b || 'left', false); await wait(40); },
    // relative motion of the mouse while it flies: the page's own handler gets an event with movementX / Y (works without the browser's lock)
    move: (dx, dy) => p.eval('document.dispatchEvent(new MouseEvent("mousemove",{movementX:' + dx + ',movementY:' + dy + ',clientX:' + mx + ',clientY:' + my + ',bubbles:true}))'),
    // take the mouse as a click on the picture does; without { lock: 'played' } the page hears no, then the flag is set by hand
    async mouse() { await p.click(o.size[0] / 2, o.size[1] / 2); await wait(200); return p.eval('(()=>{const m=SF.app.mouse;if(!m.locked){m.engage(SF.app.ship,true);return "by hand"}return "locked"})()'); },
    async wheel(d) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mx, y: my, deltaX: 0, deltaY: d }); },
    async shot(file) { const r = await send('Page.captureScreenshot', { format: /\.jpe?g$/.test(file) ? 'jpeg' : 'png', quality: /\.jpe?g$/.test(file) ? 88 : undefined }); const f = path.resolve(file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); return f; },
    // ULTRA works out its bodies of gas in the background of a flight (sf_fire.js): within seconds on a strong card, after minutes on a weak one, and until then a blast is made of puffs. A picture shall not
    // depend on the card that takes it: all of them now, a few steps at a time, so that the card answers in between. On any other page there is nothing to do. -> how many takes are there
    async gas() { for (let i = 0; i < 9000; i++) { const r = await p.eval('(()=>{const g=window.SF&&SF.app&&SF.app.fx&&SF.app.fx.gas,J=g&&g.job;if(!J||J.failed)return [0,0];J.step(6,false);return [J.left,J.ready];})()'); if (!r[0]) return r[1]; } throw new Error('the bodies of gas did not get ready'); },
    // what a page that does not answer is doing: the names on the stack, or [] when it does not come out of a call to the graphics card within ms
    async stack(ms) { const got = new Promise((r) => { paused = r; }); send('Debugger.enable'); send('Debugger.pause'); const l = await Promise.race([got, wait(ms || 15000).then(() => [])]); send('Debugger.resume').catch(() => {}); return l; },
    async close() { turn.done(); try { await Promise.race([send('Browser.close'), wait(1000)]); } catch (e) { /* it is gone (often without an answer) */ } await wait(150); c.kill(); ws.close(); if (!o.profile) for (let i = 0; i < 12 && fs.existsSync(dir); i++) { await wait(250); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows still holds it: again */ } } },
  };
  if (!o.blank) await p.goto(query);      // { blank: true }: an empty page, to time the first p.goto
  return p;
}
module.exports = { open, wait, copyOf };
if (require.main === module) (async () => { const [q, out, ms] = process.argv.slice(2), p = await open(q || '', { file: true });      // (straight from the files: no server needed)
  await p.ready(); await wait(+ms || 1500); console.log(await p.shot(out || 'page.png'), p.errors.length ? p.errors : 'no errors', '· drawn by ' + await p.eval(DRAWS)); await p.close(); })();      // (SwiftShader: no graphics card at all)
