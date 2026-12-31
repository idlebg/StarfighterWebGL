// sf_save.js — everything the player has, as one line of text (invented; T-055): what is kept where, the save code and the page SAVE / LOAD.
// STORES is the one list of what this page keeps in the browser. Save, load and RESET ALL go through it, and what comes out of a code goes
// through the same cleaners as what comes out of the browser: known names only, values in their limits, nothing is ever run or shown as HTML.
//
//   SF.saves.write(parts)       parts { options, quality, .. } -> 'SFSAVE-1-<base64 of the JSON>-<checksum>'
//   SF.saves.read(text)         -> { ok: true, parts } or { ok: false, why }     (why: a sentence for the player)
//   SF.saves.list(parts)        -> [{ id, name, text }]: what is in it, in plain words
//   SF.saves.fresh()            the settings as a new visitor gets them (RESET ALL)
// The hooks kept() and restore(parts) of sf_main.js read and set the running game. A part an older code does not have stays as it is.
(function (root) {
  'use strict';
  const SF = root.SF, esc = SF.esc, HEAD = 'SFSAVE', VERSION = 1, LONGEST = 200000;
  const object = (v) => !!v && typeof v === 'object' && !Array.isArray(v), one = (list) => (v) => (list.indexOf(v) >= 0 ? v : null);

  // id, the key in localStorage, clean(value) -> value or null. settings: RESET ALL sets it back to fresh()
  const STORES = SF.STORES = [
    { id: 'options', key: 'idleStarF.options', settings: true, clean: (v) => (object(v) ? Object.assign({ v: SF.OPTION_VERSION }, SF.optionsFrom(v)) : null), fresh: () => Object.assign({ v: SF.OPTION_VERSION }, SF.OPTION_DEFAULTS) },
    { id: 'quality', key: 'idleStarF.quality', settings: true, clean: one(['low', 'high', 'ultra']), fresh: () => SF.optionDefault('quality') },
    { id: 'sound', key: 'sf.sound', settings: true, clean: one(['studio', 'classic', 'off']), fresh: () => SF.optionDefault('soundSet') },
    { id: 'keys', key: 'idleStarF.keys', settings: true, clean: (v) => (object(v) ? SF.keymap.clean(v) : null), fresh: () => ({}) },
    { id: 'ship', key: 'idleStarF.ship', clean: (v) => SF.hangar.clean(v) },
    { id: 'progress', key: 'idleStarF.progress', clean: (v) => (object(v) && object(v.done) ? SF.cleanProgress(v) : null) },
    { id: 'pilot', key: 'idleStarF.pilot', clean: (v) => (object(v) ? SF.Pilot.clean(v) : null) },
    { id: 'battles', key: 'idleStarF.battles', clean: (v) => (Array.isArray(v) ? SF.cleanBattles(v) : null) },
    { id: 'hints', key: 'idleStarF.hints', clean: (v) => (object(v) ? SF.cleanHints(v) : null) },
    // (now and put: a part of the page that keeps something of its own; the hooks of sf_main.js do not know it)
    { id: 'news', key: 'idleStarF.news', clean: (v) => (typeof v === 'string' && /^[\w.-]{1,24}$/.test(v) ? v : null) },
    { id: 'heavy', key: 'idleStarF.heavy', clean: one(['low', 'high', 'ultra']) },      // (sf_fit.js: the level he wants on THIS device although it is heavy here. It goes into no code: another device asks for itself)
    { id: 'free', key: 'idleStarF.free', clean: (v) => (object(v) ? SF.cleanFree(v) : null), now: () => Object.assign({}, SF.free.pick), put: (v) => SF.free.set(v) },
    { id: 'aid', key: 'idleStarF.aid', clean: (v) => (object(v) ? SF.cleanAid(v) : null), now: () => SF.cleanAid(SF.aid.book.all || SF.aid.book.load()), put: (v) => SF.aid.book.put(v) },
  ];

  const pack = (s) => { const b = new TextEncoder().encode(s); let t = ''; for (let i = 0; i < b.length; i += 4096) t += String.fromCharCode.apply(null, b.subarray(i, i + 4096)); return root.btoa(t).replace(/=+$/, ''); };
  const unpack = (s) => { const t = root.atob(s), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return new TextDecoder().decode(b); };
  // FNV-1a over the code: every single changed letter shows
  const check = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return ('000000' + (h >>> 0).toString(36)).slice(-7); };

  const WHY = {
    empty: 'Paste a code first.',
    foreign: 'This is not a save code of this game, or its beginning is missing. A code starts with ' + HEAD + '.',
    cut: 'The end of this code is missing. Copy the whole code and paste it again.',
    broken: 'This code is damaged: something is missing or was changed. Copy it again, all of it.',
    newer: 'This code comes from a newer version of the game. Load the page again (F5) and try once more.',
    nothing: 'There is nothing in this code that the game can use.',
    long: 'This is too long for a save code.',
  };
  const no = (id) => ({ ok: false, id, why: WHY[id] });

  function write(parts) {
    const o = {}; for (const s of STORES) if (parts[s.id] != null) o[s.id] = parts[s.id];
    const c = HEAD + '-' + VERSION + '-' + pack(JSON.stringify(o)); return c + '-' + check(c);
  }
  // text from anywhere: line breaks, spaces and quotes that a mail or a chat put in do not matter, nor what stands before or after
  function read(text) {
    text = String(text == null ? '' : text); if (text.length > LONGEST) return no('long');
    const s = text.replace(/[\s\u200b-\u200f\u2060\ufeff"'`<>*]+/g, ''); if (!s) return no('empty');
    const m = /SFSAVE-(\d{1,4})-([A-Za-z0-9+/]*)(-([0-9a-z]{0,7}))?/.exec(s); if (!m) return no(/SFSAVE(-\d*)?$/.test(s) ? 'cut' : 'foreign');
    if (+m[1] > VERSION) return no('newer');
    if (!m[3] || m[4].length < 7) return no(m[3] || m.index + m[0].length === s.length ? 'cut' : 'broken');
    if (check(HEAD + '-' + m[1] + '-' + m[2]) !== m[4]) return no('broken');
    let raw = null; try { raw = JSON.parse(unpack(m[2])); } catch (e) { return no('broken'); }
    const parts = {}; let n = 0; if (!object(raw)) return no('nothing');
    for (const q of STORES) if (Object.prototype.hasOwnProperty.call(raw, q.id)) { const v = q.clean(raw[q.id]); if (v != null) { parts[q.id] = v; n++; } }
    return n ? { ok: true, version: +m[1], parts } : no('nothing');
  }

  // ---- what is in it, in plain words. Every text is plain: the page escapes it
  const many = (n, a, b) => n + ' ' + (n === 1 ? a : b || a + 's'), lab = (o, id) => SF.optionLabel(id, o[id]), low = (s) => String(s).toLowerCase();
  const NAMED = { v: 1, gameplay: 1, god: 1, godMission: 1, godBattle: 1, cockpit: 1, view: 1, sound: 1, sens: 1, steerSoft: 1, invert: 1, volAll: 1, volEffects: 1, volWarnings: 1, volEngine: 1, volAmbience: 1, volMenu: 1 };
  const VOLUMES = ['volAll', 'volEffects', 'volWarnings', 'volEngine', 'volAmbience', 'volMenu'];
  const some = (a, max) => a.slice(0, max).join(', ') + (a.length > max ? ' and ' + (a.length - max) + ' more' : '');
  // the settings on no line of their own that are not what this way to fly brings along
  function changed(o) { const base = Object.assign({}, SF.OPTION_DEFAULTS, SF.GAMEPLAY_PRESETS[o.gameplay]); return Object.keys(SF.OPTION_DEFAULTS).filter((k) => !NAMED[k] && SF.optionRow(k) && o[k] !== base[k]).map((k) => low(SF.optionRow(k).name)); }
  const ROWS = [
    ['progress', 'MISSIONS', (p) => { const d = Object.keys(p.done).map((k) => p.done[k]), c = d.filter((x) => x.cheat).length, h = d.filter((x) => x.help).length; return d.length ? d.length + ' of ' + SF.MISSIONS_READY.length + ' missions done' + ', ' + d.reduce((s, x) => s + x.score, 0).toLocaleString('en-US') + ' points' + (c ? ', ' + c + ' with a CHEAT mark' : '') + (h ? ', ' + h + ' with a HELP mark' : '') : 'none done yet'; }],
    ['pilot', 'PILOT', (d) => SF.Pilot.line(d)],
    ['ship', 'SHIP', (s) => { const w = SF.hangar.STOCKS.filter((q) => s.stock[q[0]]).map((q) => s.stock[q[0]] + ' ' + q[1]); if (s.pods) w.push(many(s.pods, 'WING POD', 'WING PODS')); return SF.hangar.LEVELS.map((k) => k + ' ' + s[k]).join(', ') + (w.length ? '; ' + some(w, 7) : '') + (s.cheat ? ' (CHEAT)' : ''); }],
    ['options', 'HOW YOU FLY', (o) => (o.gameplay === 'custom' ? 'your own mix' : lab(o, 'gameplay')) + ', ' + (o.view === 'cockpit' ? 'from the cockpit' : 'from behind') + '; cockpit: ' + lab(o, 'cockpit')],
    ['options', 'GOD MODE', (o) => 'free roam ' + low(lab(o, 'god')) + ', missions ' + low(lab(o, 'godMission')) + ', battles ' + low(lab(o, 'godBattle'))],
    ['quality', 'GRAPHICS', (q) => 'quality ' + SF.optionLabel('quality', q)],
    ['sound', 'SOUND', (m, p) => { const o = p.options, v = o ? VOLUMES.filter((k) => o[k] !== 100).length : 0; return m === 'off' || (o && !o.sound) ? 'off' : SF.optionLabel('soundSet', m) + (o ? v ? ', ' + many(v, 'volume') + ' changed' : ', all volumes 100 %' : ''); }],
    ['keys', 'KEYS', (k) => { const a = Object.keys(k); return a.length ? many(a.length, 'changed key') + ': ' + some(a.map((id) => SF.keymap.get(id).name), 6) : 'the usual ones'; }],
    ['options', 'STEERING', (o) => 'mouse speed ' + lab(o, 'sens') + ', softness ' + lab(o, 'steerSoft') + ', pitch ' + low(lab(o, 'invert'))],
    ['options', 'ALL OTHER OPTIONS', (o) => { const c = changed(o); return c.length ? c.length + ' changed: ' + some(c, 5) : 'as they came'; }],
    ['battles', 'YOUR OWN BATTLES', (b) => (b.length ? b.length + ': ' + some(b.map((x) => x.name), 4) : 'none saved')],
  ];
  const list = (parts) => ROWS.map(([id, name, f]) => ({ id, name, text: parts[id] == null ? null : f(parts[id], parts) }));

  SF.saves = {
    write, read, list, VERSION, WHY,
    now(parts) { const o = Object.assign({}, parts); for (const s of STORES) if (s.now) o[s.id] = s.now(); return o; },
    put(parts) { for (const s of STORES) if (s.put && parts[s.id] != null) s.put(parts[s.id]); },
    fresh() { const o = {}; for (const s of STORES) if (s.settings) o[s.id] = s.fresh(); return o; },
    // does this browser keep anything? (a private window or a strict setting may refuse)
    keeps() { const k = 'idleStarF.test'; try { root.localStorage.setItem(k, '1'); root.localStorage.removeItem(k); return true; } catch (e) { return false; } },
  };

  // ------------------------------------------------------------------------------------------------- the page SAVE / LOAD
  const INFO = 'This is what your save holds right now: your progress, your ship and every setting, the keys you changed too.';
  Object.assign(SF.FrontEnd.prototype, {
    h_save() {
      const d = this.data; d.now = SF.saves.now(this.h.kept()); d.code = write(d.now); if (d.text == null) d.text = '';
      return this.frame('<div class="sf-head">SAVE AND LOAD<i>the whole game as a line of text</i></div><div class="sf-cols sf-savecols">' +
        '<div class="sf-side sf-scroll sf-savelist" id="sf-savelist"></div><div class="sf-saveside">' +
        '<div class="sf-side"><h2>SAVE</h2><p>Copy this code and keep it: in a note, or in a mail to yourself. It works in every browser.</p>' +
        '<textarea id="sf-code" class="sf-code" readonly spellcheck="false" data-act="save:code" aria-label="Your save code">' + esc(d.code) + '</textarea>' + this.btn('save:copy', 'COPY THE CODE', '', 'sf-small sf-first') + '<p class="sf-savemsg" id="sf-saved"></p></div>' +
        '<div class="sf-side"><h2>LOAD</h2><p>Paste a code here. You see what is in it before anything changes.</p>' +
        '<textarea id="sf-paste" class="sf-code" spellcheck="false" autocomplete="off" data-act="save:field" data-enter="save:load" placeholder="' + HEAD + '-1-..." aria-label="Paste a save code">' + esc(d.text) + '</textarea>' +
        '<div class="sf-foot">' + this.btn('save:paste', 'PASTE', '', 'sf-small') + this.btn('save:load', 'LOAD IT', '', 'sf-small') + '</div><p class="sf-savemsg" id="sf-loaded"></p></div></div></div>' +
        '<div class="sf-foot">' + this.btn('back', 'BACK', '', 'sf-small') + '</div>', 'sf-full sf-savep');
    },
    a_save() {
      const t = document.getElementById('sf-paste'), c = document.getElementById('sf-code'); if (!t || !c) return;
      t.addEventListener('input', () => { this.data.text = t.value.slice(0, LONGEST + 1); this.data.done = ''; this.saveLook(); });
      c.addEventListener('focus', () => c.select()); this.saveLook();
    },
    // the list at the left, the line under the field and the button, for what stands in the field now
    saveLook() {
      const d = this.data, r = d.read = d.text.trim() ? read(d.text) : null, now = list(d.now), then = r && r.ok ? list(r.parts) : null, $ = (id) => document.getElementById(id);
      const box = $('sf-savelist'), msg = $('sf-loaded'); if (!box) return;
      box.innerHTML = '<p>' + (then ? 'The code holds this. What is different from your game now is <b class="sf-hot">marked</b>.' : INFO) + '</p><table class="sf-savetab">' +
        now.map((a, i) => { const b = then && then[i], diff = b && b.text !== null && b.text !== a.text; return '<tr class="' + (diff ? 'sf-diff' : '') + '"><td>' + esc(a.name) + '</td><td>' + (b ? b.text === null ? '<span class="sf-dim">not in this code, stays as it is</span>' : esc(b.text) + (diff ? '<br><span class="sf-dim">now: ' + esc(a.text) + '</span>' : '') : esc(a.text)) + '</td></tr>'; }).join('') + '</table>' +
        (SF.saves.keeps() ? '' : '<p class="sf-warn">This browser keeps nothing for this page. Copy the code before you close it.</p>');
      msg.className = 'sf-savemsg' + (r && !r.ok ? ' sf-warn' : ''); msg.textContent = d.done || (!r ? '' : r.ok ? 'This code is good. LOAD IT puts it in the place of your game.' : r.why);
      const n = this.el.querySelector('[data-act="save:load"]'); if (n) n.classList.toggle('sf-off', !(r && r.ok));
    },
    saveField(text) { const t = document.getElementById('sf-paste'); this.data.text = String(text).slice(0, LONGEST + 1); this.data.done = ''; if (t) t.value = this.data.text; this.saveLook(); },
    moreSave(a) {
      const say = (s) => { const n = document.getElementById('sf-saved'); if (n) n.textContent = s; }, field = (id) => { const n = document.getElementById(id); if (n) { n.focus(); if (n.select) n.select(); } return n; };
      switch (a) {
        case 'save:code': field('sf-code'); return true;
        case 'save:field': field('sf-paste'); return true;
        case 'save:copy': {
          const byHand = () => { let ok = false; const n = field('sf-code'); try { ok = document.execCommand('copy'); } catch (e) { ok = false; } if (ok && n) n.blur(); say(ok ? 'Copied.' : 'The browser does not allow it. The code is selected: press Ctrl + C.'); };
          const c = root.navigator.clipboard; if (c && c.writeText) c.writeText(this.data.code).then(() => say('Copied. Paste it where you want to keep it.'), byHand); else byHand(); return true;
        }
        case 'save:paste': {
          const hand = () => { const n = document.getElementById('sf-loaded'); field('sf-paste'); if (n) { n.className = 'sf-savemsg'; n.textContent = 'Press Ctrl + V now.'; } };
          const c = root.navigator.clipboard; if (c && c.readText) c.readText().then((t) => { if (this.screen === 'save') this.saveField(t); }, hand); else hand(); return true;
        }
        case 'save:load': {
          const r = this.data.read; if (!r || !r.ok) { if (!r) { const n = document.getElementById('sf-loaded'); n.className = 'sf-savemsg sf-warn'; n.textContent = WHY.empty; } return true; }
          this.question('LOAD THIS SAVE?', 'It takes the place of your ship, your finished missions, your own battles, all settings and all keys. Copy your own code first if you want to come back to it.', 'LOAD IT', 'KEEP MINE', () => { this.h.restore(r.parts); SF.saves.put(r.parts); this.data.text = ''; this.data.done = 'Loaded. This is your game now.'; });
          return true;
        }
        default: return false;
      }
    },
  });
  // Ctrl + V anywhere on the page goes into the field
  root.addEventListener('paste', (e) => { const f = SF.app && SF.app.front; if (!f || f.screen !== 'save' || f.ask || (e.target && e.target.id === 'sf-paste') || !e.clipboardData) return; e.preventDefault(); f.saveField(e.clipboardData.getData('text')); });
})(typeof window !== 'undefined' ? window : globalThis);
