// sf_clips.js — the last seconds of a flight as a film (invented; block G). A part of the page: SF.addPart, sf_core.js. While the option CLIPS is on, the browser's own recorder
// writes the picture and the sound of the game into the memory of this page; the key `clip`, the pause menu and the debrief save it as a file. Nothing leaves the computer.
// A recording can only be cut at its beginning by starting a new one: two recorders run, one 15 seconds behind the other, and the older one is thrown away when the younger one is
// old enough. So there are always 15 to 30 seconds to save (once a flight is that old). While the game waits (menu, map being made, photo mode) the film waits too.
//   SF.clips.save(app)          -> { name, seconds, blob } or null (it says why on the screen)      SF.clips.button(menu)   the button of a menu, '' when there is nothing to save
//   new SF.ClipTwin({ make, now, least })   the two recorders; make() gives a MediaRecorder that has not begun, now() milliseconds. No page needed: tests/clips_test.js
(function (root) {
  'use strict';
  const SF = root.SF, LEAST = 15000, SLICE = 1000, FPS = 30, SIZE = [1920, 1080], BITS = 10e6;      // (pieces of a second: then throwing a recording away costs nothing, and saving it is only a list)
  const TYPES = [['video/mp4;codecs="avc1.640028,mp4a.40.2"', 'mp4'], ['video/mp4;codecs="avc1.42E028,mp4a.40.2"', 'mp4'], ['video/webm;codecs=h264,opus', 'webm'], ['video/webm;codecs=vp8,opus', 'webm'], ['video/webm', 'webm'], ['video/mp4', 'mp4']];

  // ---- the two recorders. Film time stands still while they are held
  class Twin {
    constructor(o) { this.o = o; this.least = o.least || LEAST; this.list = []; this.held = false; this.t = 0; this.at = o.now(); this.lost = 0; }
    clock() { const n = this.o.now(); if (!this.held) this.t += n - this.at; this.at = n; return this.t; }
    // how many milliseconds could be saved now
    get length() { const q = this.list[0]; return q ? this.clock() - q.from : 0; }
    begin() {
      const r = this.o.make(), q = { r, from: this.clock(), parts: [] }; r.ondataavailable = (e) => { if (e.data && e.data.size) q.parts.push(e.data); }; r.onerror = () => { this.lost++; this.drop(q); };
      r.start(SLICE); this.list.push(q); return q;
    }
    // now and then (a few times a second)
    step() { const t = this.clock(), L = this.list; if (this.held) return; if (!L.length || (L.length === 1 && t - L[0].from >= this.least)) this.begin(); else if (L.length > 1 && t - L[1].from >= this.least) { this.drop(L[0]); this.begin(); } }
    hold(on) { on = !!on; if (on === this.held) return; this.clock(); this.held = on; for (const { r } of this.list) try { if (on && r.state === 'recording') r.pause(); else if (!on && r.state === 'paused') r.resume(); } catch (e) { /* it has just ended by itself */ } }
    drop(q) { const i = this.list.indexOf(q); if (i >= 0) this.list.splice(i, 1); q.parts = []; q.r.ondataavailable = q.r.onstop = q.r.onerror = null; try { if (q.r.state !== 'inactive') q.r.stop(); } catch (e) { /* gone */ } }
    // the older one ends and becomes the film; the younger one goes on and is the older one from now on
    save() {
      const q = this.list.shift(); if (!q) return Promise.resolve(null); const ms = this.clock() - q.from, end = (ok) => ok(q.parts.length ? { blob: new root.Blob(q.parts, { type: q.r.mimeType || this.o.type || '' }), ms } : null);
      return new Promise((ok) => { q.r.onstop = () => end(ok); q.r.onerror = () => end(ok); try { if (q.r.state === 'inactive') end(ok); else q.r.stop(); } catch (e) { end(ok); } });
    }
    close() { while (this.list.length) this.drop(this.list[0]); }
  }

  // ---- WebM from a recorder does not say how long it is (it is written while nobody knows): players then show no length and cannot jump. The number is put in afterwards.
  // head: the first bytes of the file (Uint8Array) -> the same with the length in it, or null when it does not look as expected (then the file stays as it is: every player plays it)
  function withLength(head, ms) {
    const find = (a, b) => { for (let i = a; i + 4 < b; i++) if (head[i] === 0x15 && head[i + 1] === 0x49 && head[i + 2] === 0xA9 && head[i + 3] === 0x66) return i; return -1; };
    const at = find(0, Math.min(head.length, 4096)); if (at < 0) return null; const p = at + 4, n = Math.clz32(head[p]) - 23; if (n < 1 || n > 8 || p + n > head.length) return null; let size = head[p] & ((1 << (8 - n)) - 1); for (let i = 1; i < n; i++) size = size * 256 + head[p + i];
    const a = p + n, b = a + size; if (!(size > 0) || b > head.length) return null; let scale = 1e6;
    for (let i = a; i + 3 < b;) {                                           // the entries of this part: a name, a size, a value
      const l = Math.clz32(head[i]) - 23, id = l === 1 ? head[i] : l === 2 ? head[i] * 256 + head[i + 1] : l === 3 ? (head[i] * 256 + head[i + 1]) * 256 + head[i + 2] : -1; if (id < 0) return null; const k = head[i + l]; if (!(k & 0x80)) return null; const v = i + l + 1, m = k & 0x7F; if (v + m > b) return null;
      if (id === 0x2AD7B1) { scale = 0; for (let j = 0; j < m; j++) scale = scale * 256 + head[v + j]; } if (id === 0x4489) return null; i = v + m;      // (it knows its length already)
    }
    const own = new Uint8Array(11), d = new DataView(own.buffer); own[0] = 0x44; own[1] = 0x89; own[2] = 0x88; d.setFloat64(3, ms * 1e6 / (scale || 1e6)); const out = new Uint8Array(p + 8 + size + 11 + head.length - b); out.set(head.subarray(0, p)); let s = size + 11; out[p] = 1; for (let i = 7; i > 0; i--) { out[p + i] = s % 256; s = Math.floor(s / 256); }
    out.set(head.subarray(a, b), p + 8); out.set(own, p + 8 + size); out.set(head.subarray(b), p + 8 + size + 11); return out;
  }

  // ---- the page's side
  const two = (n) => String(n).padStart(2, '0'), stamp = (d) => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + '_' + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds());
  class Clips {
    constructor() { this.id = 'clips'; this.type = null; this.twin = null; this.keys = { clip: (app) => { this.save(app); } }; this.done = ''; this.dead = false; this.cost = 0; }
    get can() { return !!this.type; }
    boot(app) {
      this.app = app; const R = root.MediaRecorder, c = root.document && root.document.createElement && root.document.createElement('canvas'); this.type = null;
      if (R && R.isTypeSupported && c && c.captureStream && root.MediaStream) this.type = TYPES.find((t) => { try { return R.isTypeSupported(t[0]); } catch (e) { return false; } }) || null;
      const row = SF.optionRow && SF.optionRow('clips'); if (row && !this.type) { row.values = [[false, 'NOT IN THIS BROWSER']]; row.text = 'This browser cannot record a film of the game. A new Chrome, Edge or Firefox on a computer can.'; if (app.opts) app.opts.clips = false; }
    }
    wanted(app) { return this.can && !this.dead && app.opts ? app.opts.clips || false : false; }
    // the film runs while the flight does
    live(app) { return !!app.session && app.mode === 'flight' && !app.attract && !app.paused && !app.loading && !app.translating && !app.photo && !(app.front && app.front.isOpen) && !(root.document && root.document.hidden); }
    start(app) { this.close(); this.done = ''; this.title = this.nameOf(app); }
    nameOf(app) { const g = app.game, m = g && g.mm && g.mission, w = String((app.world && app.world.name) || 'flight'); return g && g.battle ? 'battle_' + w : m && m.id ? 'mission_' + String(m.id).replace('/', '-') : w; }

    // ---- what is filmed: a canvas of its own, never larger than 1920 x 1080, and the game's sound as it leaves the mixer
    open(app) {
      const d = root.devicePixelRatio || 1, W = root.innerWidth * d, H = root.innerHeight * d, k = Math.min(1, SIZE[0] / W, SIZE[1] / H), even = (v) => Math.max(2, Math.round(v * k / 2) * 2), cv = this.cv = root.document.createElement('canvas'); this.key = this.window(); cv.width = even(W); cv.height = even(H);
      this.x = cv.getContext('2d', { alpha: false }); this.x.imageSmoothingQuality = 'medium'; const s = cv.captureStream(0); this.track = s.getVideoTracks()[0]; if (!this.track.requestFrame && !s.requestFrame) { this.stream = cv.captureStream(FPS); this.track = this.stream.getVideoTracks()[0]; } else this.stream = s;
      this.film = new root.MediaStream([this.track]); this.wire(app); const type = this.type[0]; this.twin = new Twin({ now: () => root.performance.now(), type, make: () => new root.MediaRecorder(this.film, { mimeType: type, videoBitsPerSecond: BITS, audioBitsPerSecond: 160000 }) });
      this.over = []; this.seen = 0; this.last = 0; if (!this.timer) this.timer = root.setInterval(() => this.watch(), 250);
    }
    // (the window's size, not the canvas's: the page draws fewer pixels by itself when the card is too slow, and the film goes on)
    window() { return root.innerWidth + 'x' + root.innerHeight + '@' + (root.devicePixelRatio || 1); }
    // the last node of the sound that plays now (none, or one that sleeps: a silent film; a recorder that waits for sound writes nothing at all)
    sound(app) { const a = app.audio, n = !a ? null : a.studio && a.mixer ? a.mixer.out : a.classic ? a.classic.out || a.classic.master : null; return n && n.context && n.context.state === 'running' && n.context.createMediaStreamDestination ? n : null; }
    wire(app) { const n = this.sound(app); this.node = n; if (!n) return; this.ear = n.context.createMediaStreamDestination(); n.connect(this.ear); const t = this.ear.stream.getAudioTracks()[0]; if (t) this.film.addTrack(t); }
    close() {
      if (this.twin) this.twin.close(); this.twin = null; if (this.timer) root.clearInterval(this.timer); this.timer = 0; if (this.node && this.ear) try { this.node.disconnect(this.ear); } catch (e) { /* its sound was changed meanwhile */ }
      this.node = this.ear = null; if (this.film) for (const t of this.film.getTracks()) t.stop(); this.film = this.stream = this.track = this.cv = this.x = null; this.over = [];
    }
    // a few times a second: begin, wait, go on, begin anew when the window or the sound has become another one
    watch() {
      const app = this.app; if (!app) return; const on = this.wanted(app), live = this.live(app); if (this.busy) return; if (!on) { if (this.twin) this.close(); return; } if (!this.twin) { if (!live) return; try { this.open(app); } catch (e) { this.fail(e); return; } }
      const T = this.twin; if (live && (this.key !== this.window() || this.sound(app) !== this.node)) { this.close(); return; }
      if (T.lost > 3) { this.fail(new Error('the recorder ended by itself')); return; } T.hold(!live); if (live) try { T.step(); } catch (e) { this.fail(e); }
    }
    fail(e) { this.close(); this.dead = true; if (root.console) root.console.warn('clips: ' + (e && e.message || e)); this.say('THIS BROWSER STOPPED THE RECORDING'); }
    frame(app) {
      if (!this.wanted(app)) { if (this.twin && !this.busy) this.close(); return; } if (!this.twin) { if (!this.timer) { this.timer = root.setInterval(() => this.watch(), 250); } return; }
      if (this.twin.held || !this.live(app)) return; const t = root.performance.now(); if (t - this.last < 1000 / FPS - 4) return; this.last = t - this.last > 100 ? t : this.last + 1000 / FPS > t ? t : Math.max(this.last + 1000 / FPS, t - 1000 / FPS);
      root.Promise.resolve().then(() => this.grab(app));      // (when this picture and the display over it are drawn, before the browser shows them: afterwards the canvas is empty)
    }
    grab(app) {
      const x = this.x, cv = this.cv; if (!x || !this.twin) return; const t0 = root.performance.now(), w = cv.width, h = cv.height; x.drawImage(app.renderer.domElement, 0, 0, w, h);
      if (app.opts.clips !== 'clean' && !root.document.body.classList.contains('sf-photo')) { if (t0 - this.seen > 1000 || !this.seen) { this.seen = t0; this.over = this.display(app.renderer.domElement); } for (const o of this.over) if (o.width) x.drawImage(o, 0, 0, w, h); }
      if (this.track.requestFrame) this.track.requestFrame(); else if (this.stream.requestFrame) this.stream.requestFrame(); this.cost += (root.performance.now() - t0 - this.cost) * 0.02;
    }
    // the canvases that lie over the whole picture: the display
    display(pic) { const W = root.innerWidth, H = root.innerHeight; return Array.from(root.document.querySelectorAll('canvas')).filter((c) => { if (c === pic || c === this.cv || !c.width) return false; const r = c.getBoundingClientRect(); return r.width > W * 0.95 && r.height > H * 0.95 && root.getComputedStyle(c).visibility !== 'hidden'; }); }

    // ---- saving
    say(t) { if (this.app && this.app.api && this.app.api.say) this.app.api.say(t, 90); }
    get seconds() { return this.twin ? Math.floor(this.twin.length / 1000) : 0; }
    async save(app) {
      app = app || this.app; if (this.busy) return null; if (!this.can) { this.say('THIS BROWSER CANNOT RECORD CLIPS'); return null; } if (!this.wanted(app)) { this.say(this.dead ? 'THIS BROWSER STOPPED THE RECORDING' : 'CLIPS ARE OFF: OPTIONS, GRAPHICS'); return null; } if (this.seconds < 2) { this.say('NO CLIP YET: FLY A LITTLE'); return null; }
      this.busy = true; let f = null; try { f = await this.twin.save(); if (f && this.type[1] === 'webm') f.blob = await this.mend(f.blob, f.ms); } catch (e) { f = null; } this.busy = false; if (!f) { this.say('THE CLIP COULD NOT BE SAVED'); return null; }
      const name = 'StarfighterWebGL_' + (this.title || this.nameOf(app)) + '_' + stamp(new Date()) + '.' + this.type[1], s = Math.round(f.ms / 1000); this.done = name; this.give(name, f.blob); this.say('CLIP SAVED  \u00b7  ' + s + ' SECONDS'); if (app.audio && app.audio.play) app.audio.play('photo.shot'); return { name, seconds: s, blob: f.blob };
    }
    async mend(blob, ms) { const n = Math.min(blob.size, 8192), head = withLength(new Uint8Array(await blob.slice(0, n).arrayBuffer()), ms); return head ? new root.Blob([head, blob.slice(n)], { type: blob.type }) : blob; }
    give(name, blob) { if (this.dry) return; const a = root.document.createElement('a'); a.href = root.URL.createObjectURL(blob); a.download = name; a.click(); root.setTimeout(() => root.URL.revokeObjectURL(a.href), 20000); }
    // in the pause menu and in the debrief
    button(menu) { const n = this.app && this.wanted(this.app) ? this.seconds : 0; return n < 2 && !this.done ? '' : menu.btn('clip', 'SAVE A CLIP', this.done && n < 2 ? 'saved' : (this.done ? 'saved &middot; ' : '') + 'the last ' + n + ' seconds as a film'); }
  }
  SF.ClipTwin = Twin; SF.clipLength = withLength; SF.clips = SF.addPart(new Clips());
})(typeof window !== 'undefined' ? window : globalThis);
