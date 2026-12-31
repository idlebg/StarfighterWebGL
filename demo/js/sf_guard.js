// sf_guard.js — never a black page. What can go wrong with the graphics card, and what the page then does:
//   no WebGL 2, or a card that cannot draw into pictures finer than 8 bits      nothing can be drawn: the page says in plain words what is missing and what helps
//   a shader the card's driver refuses                 one quality lower at once (ULTRA -> HIGH -> LOW), in the middle of the flight, with a sentence
//   the card stops (a lost context: too much work for it, a new driver, another program)      a sentence; the page starts anew one quality lower and goes back to
//                                                      where the pilot was: the same place in free roam, the same mission or battle from its start
// All pictures the game makes on the card (materials, shadows of the land, plants, clouds, stars) are gone with a lost context; a dozen files would have to make
// them again, one forgotten is a black hill for the rest of the flight. So the page is loaded again: that takes three seconds and is always whole.
//   SF.guard.count      how often the card stopped lately           SF.guard.refused     names of the shaders that were refused
//   ?break=shader (all of ULTRA; shader1: of HIGH too; shader0: of LOW too) | lost | float | webgl      for tests: makes exactly this happen (tests/guard_test.js, tools/guard_try.js)
// Look only. invented.
(function (root) {
  'use strict';
  const SF = root.SF, gfx = SF.gfx, KEY = 'sf-guard.again' /* only for this tab and a minute: not one of the page's saved things (sf_save.js) */, LOWER = { ultra: 'high', high: 'low' }, NAME = { low: 'LOW', high: 'HIGH', ultra: 'ULTRA' }, doc = root.document;
  const store = () => { try { return root.sessionStorage; } catch (e) { return null; } }, qs = () => new URLSearchParams(root.location ? root.location.search : '');
  const guard = SF.guard = { count: 0, refused: [], lost: false, lower: LOWER };

  // ---- sentences: a panel in the middle of the page. It must come up when nothing else works, so it needs no style sheet and no other script
  guard.panel = function (title, text) {
    let el = doc.getElementById('sf-guard');
    if (!el) {
      el = doc.createElement('div'); el.id = 'sf-guard'; el.setAttribute('role', 'alert'); doc.body.appendChild(el);
      el.style.cssText = 'position:fixed;left:50%;top:44%;transform:translate(-50%,-50%);z-index:9999;max-width:min(560px,86vw);padding:26px 34px;box-sizing:border-box;background:rgba(6,14,24,0.94);border:1px solid rgba(120,215,255,0.55);color:#dff3ff;font:16px/1.55 system-ui,"Segoe UI",sans-serif;text-align:center;overflow-wrap:anywhere';
    }
    el.innerHTML = '<div style="font-size:20px;letter-spacing:0.12em;margin-bottom:10px;color:#8fe3ff"></div><div></div>'; el.firstChild.textContent = title; el.lastChild.textContent = text; return el;
  };
  guard.cannot = function (why) {      // the end of the road: nothing can be drawn here
    guard.dead = why; const load = doc.getElementById('msg'); if (load) load.style.display = 'none';
    guard.panel('THE GAME CANNOT START', why === 'float' ? 'Your graphics card, or its driver, cannot draw this game. A newer driver or another browser may help.'
      : 'This browser cannot draw 3D pictures here (WebGL 2 is missing). Switch on hardware acceleration in its settings, try another browser, or install a newer driver for your graphics card.');
  };

  // no context at all: three.js throws before anybody could ask
  root.addEventListener('error', (e) => { if (!guard.dead && !(SF.app && SF.app.renderer) && /webgl|context/i.test(String(e.message || ''))) guard.cannot('webgl'); });

  // ---- before anything is drawn (gfx.init calls it): can this card do what every quality needs? Pictures in linear light with half floats
  guard.check = function (renderer) {
    const br = qs().get('break'); let why = !renderer || !renderer.capabilities.isWebGL2 || br === 'webgl' ? 'webgl' : '';
    if (!why) {
      const gl = renderer.getContext(), any = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'), t = gl.createTexture(), f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 4, 4); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (!any || br === 'float' || (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost())) why = 'float';
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); gl.deleteFramebuffer(f); gl.deleteTexture(t); renderer.state.reset();
    }
    const bad = /^shader([012]?)$/.exec(br || ''); if (bad && !why) { const gl = renderer.getContext(), was = gl.shaderSource, from = bad[1] === '' ? 2 : +bad[1]; gl.shaderSource = function (o, t) { const m = /#define SF_TIER (\d)/.exec(t); was.call(gl, o, m && +m[1] >= from ? t.replace(/void main\s*\(/, 'this is no shader; void main(') : t); }; }
    if (why) { guard.cannot(why); throw new Error('Starfighter WebGL: this card cannot draw the game (' + why + ')'); }
    // Whole numbers of an instance reach the fragment shader `flat` (C37): all models, puffs, beams, crystals. OpenGL takes them from a triangle's last corner, Direct3D from its first, and on Windows the
    // browser put a geometry shader between the two for every one of these programs: made at the first draw, on the card's own thread, and run for every triangle. Here all three corners say the same
    try { const x = renderer.getContext().getExtension('WEBGL_provoking_vertex'); if (x) x.provokingVertexWEBGL(x.FIRST_VERTEX_CONVENTION_WEBGL); } catch (e) { /* then as before */ }
    guard.watch(renderer);
  };

  // ---- a shader is refused: the next lower quality has other shaders. Said once; at LOW there is nothing lower, then the thing that needs it is missing and the rest goes on
  guard.watch = function (renderer) {
    const wait = (f) => root.setTimeout(f, 0);
    renderer.debug.onShaderError = function (gl, program, vs, fs) {
      const log = (s) => (gl.getShaderParameter(s, gl.COMPILE_STATUS) ? '' : gl.getShaderInfoLog(s) || ''), text = (log(vs) || log(fs) || gl.getProgramInfoLog(program) || '').trim().slice(0, 300), from = gfx.quality.id; if (gl.isContextLost()) return;      // (a card that stops refuses everything: that is the other case)
      guard.refused.push(from + ': ' + text); if (root.console) root.console.warn('Starfighter WebGL: the card refused a shader of ' + NAME[from] + '. ' + text);
      if (guard.falling) return; guard.falling = true;
      wait(() => { guard.falling = false; const to = LOWER[from]; if (!to || gfx.quality.id !== from) { if (!to) guard.say('Your graphics card cannot draw everything here. Some things may be missing.'); return; } guard.step(to); guard.say('Your graphics card cannot draw ' + NAME[from] + '. The game goes on with ' + NAME[to] + '.'); });
    };
    const c = renderer.domElement; if (!c || !c.addEventListener) return;
    c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); guard.stopped(); }); c.addEventListener('webglcontextrestored', () => guard.anew());
  };
  guard.step = function (id) { gfx.applyQuality(id); if (gfx.look) gfx.setLook(gfx.look); guard.keep(id); };
  guard.keep = (id) => { try { root.localStorage.setItem('idleStarF.quality', id); } catch (e) { /* file:// may refuse */ } };
  // a sentence in the game: on the display if it is there, else in the panel for some seconds
  guard.say = function (text) {
    const A = SF.app; if (A && A.ui && A.ui.toast && !A.loading) { A.ui.toast(text, 6); return; }
    const el = guard.panel('', text); el.firstChild.style.display = 'none'; root.setTimeout(() => el.remove(), 6000);
  };

  // ---- the card has stopped. Where are we, and where shall we go on
  guard.stopped = function () {
    if (guard.lost) return; guard.lost = true; const A = SF.app || {}, S = store(), from = gfx.quality.id; let was = null; try { was = JSON.parse(S.getItem(KEY)); } catch (e) { /* nothing there */ }
    const n = guard.count = was && Date.now() - was.t < 300000 ? was.n + 1 : 1, to = n > 1 || from === 'ultra' ? LOWER[from] || 'low' : from;      // (HIGH once may have been somebody else's fault, a new driver for example: it is tried again)
    if (A.loop && A.loop.stop) A.loop.stop(); A.paused = true;
    const s = A.session, sh = A.ship, b = A.battle && A.game && A.game.battle, at = s && s.kind === 'free' && sh && !sh.dead ? { x: sh.x, y: sh.y, z: sh.z, h: sh.x_rot } : null;
    const note = { t: Date.now(), n, from, to, session: s && !b ? { kind: s.kind, id: s.id, hour: s.hour, weather: s.weather, map: A.world && A.world.name } : null, at }; try { S.setItem(KEY, JSON.stringify(note)); } catch (e) { /* then it starts at the menu */ }
    if (n > 3) { guard.dead = 'stops'; guard.panel('THE GRAPHICS CARD STOPS AGAIN AND AGAIN', 'Close other programs and other tabs, then press F5 to start the game again.'); return; }
    guard.keep(to); guard.panel('THE GRAPHICS CARD HAS STOPPED', 'The game starts again in a moment' + (to !== from ? ', with the quality ' + NAME[to] + '.' : '.')); guard.timer = root.setTimeout(guard.anew, 9000);
  };
  guard.anew = function () {
    if (!guard.lost || guard.dead || guard.going) return; guard.going = true; root.clearTimeout(guard.timer); let to = null; try { to = JSON.parse(store().getItem(KEY)).to; } catch (e) { /* as it was */ }
    root.setTimeout(() => { const u = new URL(root.location.href), q = u.searchParams; q.delete('break'); if (q.has('quality') && to) q.set('quality', to); if (u.href !== root.location.href) root.location.replace(u.href); else root.location.reload(); }, 700);
  };

  // ---- after the new start: back to the flight
  SF.addPart({
    boot(app) {
      const S = store(); let note = null; try { note = JSON.parse(S.getItem(KEY)); } catch (e) { return; }
      const br = qs().get('break'); if (br === 'lost') root.setTimeout(() => { const x = app.renderer.getContext().getExtension('WEBGL_lose_context'); if (x) { x.loseContext(); root.setTimeout(() => x.restoreContext(), 1500); } }, 6000);
      if (!note || note.told || Date.now() - note.t > 60000) return; note.told = true; S.setItem(KEY, JSON.stringify(note)); guard.count = note.n; guard.back = note;
    },
    map(app) { const n = guard.back, s = app.session, w = n && n.session; if (w && s && s.kind === 'free' && w.kind === 'free' && w.map === (app.world && app.world.name)) { if (s.hour == null) s.hour = w.hour; if (s.weather == null) s.weather = w.weather; } },      // (an address with a map in it starts at once, but knows no hour)
    start(app) { const n = guard.back; if (!n) return; guard.back = null; guard.place(app, n); guard.told(n); },
  });
  guard.told = (n) => root.setTimeout(() => guard.say('The graphics card had stopped. The game goes on with ' + NAME[gfx.quality.id] + '.'), 1200);
  // the same place in free roam (the ship is put there before the first step of the new flight)
  guard.place = function (app, n) { const a = n.at, sh = app.ship; if (!a || !sh || !app.world || !n.session || n.session.map !== app.world.name || !app.session || app.session.kind !== 'free' || !Number.isFinite(a.x + a.y + a.z)) return; sh.x = a.x; sh.y = a.y; sh.z = a.z; if (Number.isFinite(a.h)) sh.x_rot = a.h; };
  // the page came up with its menu: the flight is started for the pilot (sf_main.js has called everything of the start when the page is loaded)
  root.addEventListener('load', () => root.setTimeout(() => {
    const A = SF.app, n = guard.back, s = n && n.session; if (!n || !A || !A.api) return; if (!s || !A.attract) { if (!A._inFlight) { guard.back = null; guard.told(n); } return; }
    const m = s.kind === 'mission' && SF.missionById ? SF.missionById(s.id) : null; if (s.kind === 'mission' && !m) { guard.back = null; guard.told(n); return; } A.api.begin(m, m ? m.map : s.map, { hour: s.hour, weather: s.weather });
  }, 0));
})(typeof window !== 'undefined' ? window : globalThis);
