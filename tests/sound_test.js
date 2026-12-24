// node tests/sound_test.js — phase 4 sound: the web set (demo/data/sfx_*.js) against the catalog
// (docs/audio/SOUND_CATALOG.json, written by tools/make_sounds.py), the Ogg Opus streams themselves (page CRCs,
// OpusHead, the decoded length = samples + 2 pads), every sound's loudness / true peak / onset / loop seam within the
// catalog's targets, the page loading it all, and the players: SF.SoundBank (crop, loop stitch, round robin),
// SF.Mixer (distance, voices, minGap, maxSame), SF.AudioDirector (which game event plays which sound), SF.AudioEngine
// (the old names kept, the classic synth kept). The sounds are cosmetic: none of this may touch SF.rng or the sim.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
let passes = 0, fails = 0;
function ok(c, what) { if (c) passes++; else { fails++; console.log('FAIL', what); } }
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const CAT = JSON.parse(read('docs/audio/SOUND_CATALOG.json'));
const SPEC = CAT.spec, TOL = SPEC.tolerances, IDS = Object.keys(CAT.sounds);
const GROUPS = ['wpn', 'exp', 'ship', 'ui', 'amb'];

// ------------------------------------------------------------------------------------------------ the web set
const data = {};
const dctx = { console }; dctx.globalThis = dctx; dctx.window = dctx; vm.createContext(dctx);
for (const g of GROUPS) {
  const before = new Set(Object.keys(dctx.SF_SFX || {}));
  vm.runInContext(read('demo/data/sfx_' + g + '.js'), dctx, { filename: 'sfx_' + g });
  for (const k of Object.keys(dctx.SF_SFX)) if (!before.has(k)) data[k] = { g, d: dctx.SF_SFX[k] };
}
ok(IDS.length >= 87, 'the catalog lists every sound (' + IDS.length + ')');
ok(Object.keys(data).length === IDS.length && IDS.every((i) => data[i]), 'the web set has exactly the catalog\'s ids');
let b64 = 0, bytes = 0, files = 0;
for (const id of IDS) {
  const e = CAT.sounds[id], w = data[id]; if (!w) continue;
  const d = w.d;
  ok(w.g === e.group, id + ': in sfx_' + e.group + '.js');
  ok(d.v.length === e.variants && e.files.length === e.variants, id + ': ' + e.variants + ' variants');
  ok(d.ch === e.channels && d.loop === (e.loop || 0) && d.prio === e.prio && d.bus === e.bus, id + ': channels, loop, prio, bus as in the catalog');
  ok(d.pad === SPEC.web_padding_samples, id + ': padded by ' + SPEC.web_padding_samples + ' samples');
  e.files.forEach((f, k) => {
    const raw = Buffer.from(d.v[k], 'base64');
    b64 += d.v[k].length; bytes += raw.length; files++;
    ok(raw.length === f.web_bytes && crypto.createHash('sha256').update(raw).digest('hex') === f.web_sha256, id + ' v' + (k + 1) + ': the bytes the catalog hashed');
    const dir = f.source === 'code' ? 'masters' : f.source === 'platinum-notes' ? 'masters_pn' : /^replacement: ./.test(f.source) ? 'replacements' : '?';
    ok(f.master_used === 'docs/audio/' + dir + '/' + id + '__v' + (k + 1) + '.wav', id + ' v' + (k + 1) + ': the catalog names the master the web copy was made from (' + f.source + ')');
    ok(d.n[k] === f.samples, id + ' v' + (k + 1) + ': n = the master\'s ' + f.samples + ' samples');
    if (e.loop) ok(f.samples === Math.round(e.loop * SPEC.sample_rate), id + ': the loop is exactly ' + e.loop + ' s');
    const o = ogg(raw);
    ok(o.ok, id + ' v' + (k + 1) + ': a well-formed Ogg stream (' + o.why + ')');
    ok(o.channels === e.channels && o.rate === 48000, id + ' v' + (k + 1) + ': OpusHead ' + o.channels + ' ch, ' + o.rate + ' Hz');
    ok(o.decoded === f.samples + 2 * d.pad, id + ' v' + (k + 1) + ': decodes to samples + 2 pads (' + o.decoded + ' vs ' + (f.samples + 2 * d.pad) + ')');
  });
}
// The budget for the set of phase 4 was about 3.3 MB of base64; the answers, the radio, space and weather (run of 2026-12-22) may add 0.8 MB, the bay, the ship's gear, the end of a station, the megaship, net and cloak 0.9
ok(b64 < 5.0e6, 'the web set stays in its budget (3.3 MB for phase 4, 1.2 MB for the run of 2026-12-22; now ' + (b64 / 1e6).toFixed(2) + ' MB)');
ok(files === IDS.reduce((a, i) => a + CAT.sounds[i].variants, 0), 'every variant checked (' + files + ' files, ' + (bytes / 1e6).toFixed(2) + ' MB of Opus)');

// Ogg: page CRCs (polynomial 0x04c11db7, unreflected), the OpusHead / OpusTags packets, the last granule position
function ogg(buf) {
  const r = { ok: false, why: '', channels: 0, rate: 0, decoded: -1 };
  let p = 0, pages = 0, gran = -1n, first = true, eos = false, pkt = [], packets = [];
  while (p < buf.length) {
    if (buf.toString('latin1', p, p + 4) !== 'OggS') { r.why = 'no capture pattern at ' + p; return r; }
    const nseg = buf[p + 26], segs = buf.subarray(p + 27, p + 27 + nseg);
    const len = segs.reduce((a, b) => a + b, 0), end = p + 27 + nseg + len;
    if (end > buf.length) { r.why = 'truncated page'; return r; }
    const page = Buffer.from(buf.subarray(p, end)), want = page.readUInt32LE(22);
    page.writeUInt32LE(0, 22);
    if (crc(page) !== want) { r.why = 'bad CRC on page ' + pages; return r; }
    if (first && !(buf[p + 5] & 2)) { r.why = 'first page lacks BOS'; return r; }
    first = false; eos = !!(buf[p + 5] & 4);
    gran = buf.readBigInt64LE(p + 6);
    let q = p + 27 + nseg;
    for (const s of segs) { pkt.push(buf.subarray(q, q + s)); q += s; if (s < 255) { packets.push(Buffer.concat(pkt)); pkt = []; } }
    p = end; pages++;
  }
  if (!eos) { r.why = 'last page lacks EOS'; return r; }
  const h = packets[0];
  if (!h || h.toString('latin1', 0, 8) !== 'OpusHead' || h[8] !== 1) { r.why = 'no OpusHead'; return r; }
  if (!packets[1] || packets[1].toString('latin1', 0, 8) !== 'OpusTags') { r.why = 'no OpusTags'; return r; }
  r.channels = h[9]; r.rate = h.readUInt32LE(12);
  r.decoded = Number(gran) - h.readUInt16LE(10);
  r.ok = true; r.why = pages + ' pages, ' + (packets.length - 2) + ' audio packets';
  return r;
}
function crc(b) {
  if (!crc.t) { crc.t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i << 24; for (let k = 0; k < 8; k++) c = (c & 0x80000000) ? ((c << 1) ^ 0x04c11db7) : (c << 1); crc.t[i] = c >>> 0; } }
  let c = 0;
  for (let i = 0; i < b.length; i++) c = ((c << 8) ^ crc.t[((c >>> 24) ^ b[i]) & 255]) >>> 0;
  return c >>> 0;
}

// ------------------------------------------------------------------------------------------------ the targets
const TP = SPEC.true_peak_ceiling_dbtp;
for (const id of IDS) {
  const e = CAT.sounds[id], t = SPEC.loudness_targets[e.cat];
  ok(t && e.target.lufs === t.lufs && (e.target.mode === 'i') === (t.mode === 'integrated'), id + ': its target is its category\'s (' + e.cat + ')');
  ok(e.target.mode === (e.loop || /^integrated/.test(t.mode) ? 'i' : 'm') || e.target.mode === 'i', id + ': loops are measured integrated');
  const key = e.target.mode === 'i' ? 'lufs_i' : 'lufs_m_max';
  for (const f of e.files) {
    const m = f.measure_master, w = f.measure_web, v = id + ' v' + f.variant;
    ok(Math.abs(m[key] - e.target.lufs) <= TOL.loudness_lu + 1e-9, v + ': master ' + key + ' ' + m[key] + ' within ' + TOL.loudness_lu + ' LU of ' + e.target.lufs);
    ok(Math.abs(w[key] - m[key]) <= TOL.web_vs_master_lu + 1e-9, v + ': the web copy ' + w[key] + ' within ' + TOL.web_vs_master_lu + ' LU of the master');
    ok(m.true_peak_dbtp <= TP + 0.05 && w.true_peak_dbtp <= TP + TOL.web_true_peak_over_ceiling_db, v + ': true peak (master ' + m.true_peak_dbtp + ', web ' + w.true_peak_dbtp + ')');
    ok(m.clipped_samples === 0 && w.clipped_samples === 0, v + ': no clipped samples');
    ok(Math.abs(m.dc) <= TOL.dc_max && Math.abs(w.dc) <= TOL.web_dc_max, v + ': no DC (' + m.dc + ', ' + w.dc + ')');
    if (e.loop) {
      for (const [x, n] of [[m, 'master'], [w, 'web']]) {
        ok(x.seam_jump_z <= TOL.seam_jump_z_max, v + ': ' + n + ' seam jump ' + x.seam_jump_z + ' sigma');
        ok(x.seam_level_db <= Math.max(TOL.seam_level_db_max, x.seam_level_ref_db + 0.5), v + ': ' + n + ' seam level step ' + x.seam_level_db + ' dB (elsewhere ' + x.seam_level_ref_db + ')');
      }
    } else if (!e.swell) ok(m.onset_ms <= TOL.onset_ms_max_one_shot && w.onset_ms <= TOL.onset_ms_max_one_shot, v + ': starts at once (' + m.onset_ms + ' / ' + w.onset_ms + ' ms)');
    ok(/^\d+$/.test(String(f.seed)) && f.master === 'docs/audio/masters/' + id + '__v' + f.variant + '.wav', v + ': seed and master name');
  }
  ok(e.licence && e.description && e.design_notes && e.quality_bar && e.trigger && e.event, id + ': documented (event, trigger, description, design, quality bar, licence)');
}

// ------------------------------------------------------------------------------------------------ catalog.js = catalog.json
{
  const c = { console }; c.globalThis = c; c.window = c; vm.createContext(c);
  vm.runInContext(read('docs/audio/sound_catalog.js'), c);
  const J = c.SF_SOUND_CATALOG;
  ok(J && J.version === CAT.version && Object.keys(J.sounds).join() === IDS.join(), 'docs/audio/sound_catalog.js is the catalog (version ' + CAT.version + ')');
  ok(J && IDS.every((i) => J.sounds[i].files.map((f) => f.web_sha256).join() === CAT.sounds[i].files.map((f) => f.web_sha256).join()), 'sound_catalog.js has the same web hashes');
}

// ------------------------------------------------------------------------------------------------ the page
{
  const html = read('demo/index.html');
  const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
  const at = (s) => scripts.indexOf(s);
  for (const g of GROUPS) ok(at('data/sfx_' + g + '.js') >= 0, 'index.html loads data/sfx_' + g + '.js');
  for (const s of ['js/sf_sound_bank.js', 'js/sf_mixer.js', 'js/sf_audio_director.js']) ok(at(s) >= 0 && at(s) < at('js/sf_audio.js'), 'index.html loads ' + s + ' before sf_audio.js');
  ok(scripts[scripts.length - 1] === 'js/sf_main.js', 'sf_main.js is still the last script');
  ok(GROUPS.every((g) => at('data/sfx_' + g + '.js') < at('js/sf_main.js')), 'the sound data loads before sf_main.js');
  const main = read('demo/js/sf_main.js');
  ok(main.split('if (app.audio.tick) app.audio.tick(app);').length === 2, 'sf_main.js has the one hook line (app.audio.tick) once');
  const PAGES = ['workshop/sounds/listen.html'];
  for (const file of PAGES) {
    const page = read(file), srcs = [...page.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
    ok(srcs.length > 5 && srcs.every((s) => fs.existsSync(path.join(ROOT, path.dirname(file), s))), file + ': its scripts exist (' + srcs.length + ')');
    ok(!/https?:\/\//.test(srcs.join(' ')) && !/\bfetch\(/.test(page.replace(/\/\/.*$/gm, '')), file + ' is offline (no network)');
    const oldIds = [...page.matchAll(/'((?:wpn|enm|warn|cue|imp|dmg|exp|deb|fire|eng|big|ship|pick|ui|amb)\.[a-z0-9.]+)'/g)].map((m) => m[1]);
    ok(oldIds.length > 10 && oldIds.every((i) => CAT.sounds[i] || /\.$/.test(i)), file + ': every id it names exists');
  }
  const credits = read('demo/assets/CREDITS.md');
  ok(/sound/i.test(credits) && /make_sounds\.py/.test(credits), 'demo/assets/CREDITS.md credits the sound set');
}

// ------------------------------------------------------------------------------------------------ no SF.rng, no sim writes
for (const f of ['sf_sound_bank', 'sf_mixer', 'sf_audio_director', 'sf_audio']) {
  const s = read('demo/js/' + f + '.js').replace(/\/\/.*$/gm, '');
  ok(!/SF\.rng|\.rng\(/.test(s), f + '.js never uses SF.rng (cosmetic: Math.random)');
}
{
  const s = read('demo/js/sf_audio_director.js').replace(/\/\/.*$/gm, '');
  ok(!/\.events\s*(=|\.length\s*=|\.splice|\.shift|\.pop)/.test(s), 'the director only reads the event lists (sf_main drains them)');
  const lits = [...new Set([...s.matchAll(/'((?:wpn|enm|warn|cue|imp|dmg|exp|deb|fire|eng|big|ship|pick|ui|amb)\.[a-z0-9.]*)'/g)].map((m) => m[1]))];
  const pre = lits.filter((l) => /\.$/.test(l) && l !== 'amb.');
  const WANTED = [];      // wired and silent, still to be made: take a name out when its sound exists
  ok(lits.every((l) => CAT.sounds[l] || WANTED.includes(l) || (/\.$/.test(l) && IDS.some((i) => i.indexOf(l) === 0))), 'every id the director names exists (' + lits.length + ')'); ok(WANTED.every((l) => lits.includes(l) && !CAT.sounds[l]), 'and what is still wanted is wired, and really missing');
  // the parts of the page play theirs through app.audio.play / loop; WAITING = made, its part is still being built (empty when the run ends)
  const WAITING = [];
  const all = fs.readdirSync(path.join(ROOT, 'demo', 'js')).filter((f) => /\.js$/.test(f)).map((f) => read('demo/js/' + f).replace(/\/\/.*$/gm, '')).join('\n');
  const named = (i) => all.indexOf("'" + i + "'") >= 0, waits = (i) => WAITING.some((w) => (/\.$/.test(w) ? i.indexOf(w) === 0 : i === w));
  const unplayed = IDS.filter((i) => !named(i) && !waits(i) && lits.indexOf(i) < 0 && !pre.some((p) => i.indexOf(p) === 0 && /^[a-z0-9]+$/.test(i.slice(p.length))));
  ok(unplayed.length === 0, 'every sound of the catalog is played somewhere' + (unplayed.length ? ' (never: ' + unplayed.join(', ') + ')' : ''));
}

// ------------------------------------------------------------------------------------------------ the players, in a vm
const param = (v) => ({ value: v, setValueAtTime() {}, setTargetAtTime(x) { this.value = x; }, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, cancelAndHoldAtTime() {} });
function node() {
  const t = { connect() {}, disconnect() {}, start() { t.started = true; }, stop() { t.stopped = true; } };
  return new Proxy(t, { get: (o, k) => (k in o ? o[k] : (typeof k === 'string' && !/^(then|buffer|loop|onended|type|normalize|panningModel|distanceModel|rolloffFactor|refDistance)$/.test(k) ? (o[k] = param(0)) : undefined)) });
}
function fakeCtx(sr) {
  const c = { sampleRate: sr || 48000, currentTime: 0, destination: node(), listener: node(), state: 'running' };
  c.createBuffer = (ch, n, rate) => { const d = []; for (let i = 0; i < ch; i++) d.push(new Float32Array(n)); return { numberOfChannels: ch, length: n, sampleRate: rate, getChannelData: (i) => d[i] }; };
  for (const k of ['createGain', 'createDynamicsCompressor', 'createConvolver', 'createBufferSource', 'createBiquadFilter', 'createPanner', 'createStereoPanner', 'createOscillator']) c[k] = node;
  return c;
}
const ctx = { console, Math, Promise, Map, Set, Float32Array, Uint8Array, Int8Array, Int16Array, Int32Array, Uint16Array, Uint32Array, Float64Array, Buffer,
  addEventListener() {}, performance: { now: () => Date.now() }, atob: (s) => Buffer.from(s, 'base64').toString('latin1') };
ctx.globalThis = ctx; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['sf_core', 'sf_tables', 'sf_fixed', 'sf_world', 'sf_weapons', 'sf_ships', 'sf_combat']) vm.runInContext(read('demo/js/' + f + '.js'), ctx, { filename: f });
for (const g of GROUPS) vm.runInContext(read('demo/data/sfx_' + g + '.js'), ctx);
for (const f of ['sf_sound_bank', 'sf_mixer', 'sf_audio_director', 'sf_audio']) vm.runInContext(read('demo/js/' + f + '.js'), ctx, { filename: f });
const SF = ctx.SF;
ok(['SoundBank', 'Mixer', 'AudioDirector', 'AudioEngine', 'ClassicSynth'].every((k) => typeof SF[k] === 'function'), 'the sound modules load (SoundBank, Mixer, AudioDirector, AudioEngine, ClassicSynth)');

{ // SF.AudioEngine keeps the names sf_main calls; the classic synth keeps the old engine's
  const old = ['unlock', 'toggleMute', 'updateEngine', 'playLaser', 'playMissileLaunch', 'playExplosion', 'playScrape', 'playChime'];
  ok(old.every((m) => typeof SF.AudioEngine.prototype[m] === 'function'), 'SF.AudioEngine keeps ' + old.join(', '));
  ok(old.every((m) => typeof SF.ClassicSynth.prototype[m] === 'function'), 'SF.ClassicSynth (the old synth) keeps them too');
  ok(typeof SF.AudioEngine.prototype.tick === 'function' && typeof SF.AudioEngine.prototype.setMode === 'function', 'SF.AudioEngine adds tick and setMode');
}

{ // SoundBank.crop: the part after the pad; loops get the codec's continuation faded into their start
  const fc = fakeCtx(48000), bank = new SF.SoundBank(fc, ctx.SF_SFX);
  const n = 1000, P = 50, dec = fc.createBuffer(1, n + 2 * P, 48000), s = dec.getChannelData(0);
  for (let i = 0; i < s.length; i++) s[i] = i;
  const a = bank.crop(dec, n, P, false).getChannelData(0);
  ok(a.length === n && a[0] === P && a[n - 1] === P + n - 1, 'crop: a one-shot plays samples pad .. pad + n');
  const b = bank.crop(dec, n, P, true).getChannelData(0);
  const w0 = 0.5 / P, wl = (P - 0.5) / P;
  ok(Math.abs(b[0] - ((P + n) * (1 - w0) + P * w0)) < 1e-3 && Math.abs(b[P - 1] - ((P + n + P - 1) * (1 - wl) + (2 * P - 1) * wl)) < 1e-3 && b[P] === 2 * P,
    'crop: a loop\'s first pad samples cross-fade from the continuation past its end (the seam)');
  ok(bank.stats.lengthMismatch === 0, 'crop: a full-length decode is no mismatch');
  bank.crop(fc.createBuffer(1, n, 48000), n, P, false);
  ok(bank.stats.lengthMismatch === 1, 'crop: a short decode is counted');
  const fc44 = fakeCtx(44100), bank44 = new SF.SoundBank(fc44, ctx.SF_SFX);
  ok(bank44.crop(fc44.createBuffer(2, 1102 + 2 * 46, 44100), 1200, 50, false).length === Math.round(1200 * 44100 / 48000), 'crop: at 44.1 kHz the lengths scale');
  // round robin without an immediate repeat
  bank.buf.set('exp.m', [{ k: 0 }, { k: 1 }, { k: 2 }]);
  let prev = null, rep = 0, seen = new Set();
  for (let i = 0; i < 300; i++) { const x = bank.pick('exp.m'); if (x === prev) rep++; prev = x; seen.add(x.k); }
  ok(rep === 0 && seen.size === 3, 'pick: every variant, never the same twice in a row');
  ok(bank.info('wpn.laser.1') && bank.info('wpn.laser.1').prio === CAT.sounds['wpn.laser.1'].prio && bank.ids().length === IDS.length, 'info / ids read the web set');
}

{ // Mixer: distance, voices, minGap, maxSame, priorities
  const fc = fakeCtx(48000), bank = new SF.SoundBank(fc, ctx.SF_SFX);
  for (const id of IDS) bank.buf.set(id, [fc.createBuffer(1, 10, 48000), fc.createBuffer(1, 10, 48000)]);
  const m = new SF.Mixer(fc, bank, { maxVoices: 8 });
  const r = m.ref, s0 = m.space(0), s1 = m.space(r), s2 = m.space(2 * r), s8 = m.space(8 * r), sf = m.space(1e6);
  ok(s0[0] === 1 && s1[0] === 1 && Math.abs(s2[0] - 0.5) < 1e-9, 'space: full level within ref, inverse distance past it');
  ok(s1[1] === 20000 && s2[1] < s1[1] && s8[1] < s2[1] && sf[1] === 700, 'space: air takes the highs with distance (20 kHz .. 700 Hz)');
  ok(s2[2] > s1[2] && s8[2] > s2[2] && sf[2] <= 0.36 + 1e-9, 'space: farther is wetter');
  ok(m.space(2 * r, 2)[0] === 1, 'space: `near` widens the full-level radius');
  ok(m.play('exp.far', { pos: { x: 1e6, y: 0, z: 0 } }) === null, 'a one-shot under -44 dB takes no voice');
  ok(m.play('nope.none') === null, 'an unknown id plays nothing');
  ok(m.play('ui.ok', { minGap: 0.1 }) && m.play('ui.ok', { minGap: 0.1 }) === null, 'minGap holds a repeat back');
  fc.currentTime = 1;
  for (let i = 0; i < 5; i++) m.play('enm.gun', { maxSame: 3 });
  ok(m.active('enm.gun') === 3, 'maxSame: the oldest of the same sound gives way');
  for (let i = 0; i < 10; i++) m.play('imp.object', { prio: 30 });
  ok(m.count() === 8, 'the voice budget holds (8 here)');
  ok(m.play('exp.player', { prio: 100 }) && m.count() === 8 && m.active('exp.player') === 1, 'a higher priority steals the lowest');
  const loop = m.play('eng.roar', { loop: true, prio: 100 });
  for (let i = 0; i < 20; i++) m.play('warn.alert', { prio: 100 });
  ok(!loop.done, 'loops are never stolen');
  m.stopAll(0); ok(m.count() === 0, 'stopAll');
}

{ // AudioDirector: which game event plays which sound (a fake mixer records them)
  const P24 = 16777216, played = [], ducks = [];
  const fc = fakeCtx(48000), bank = new SF.SoundBank(fc, ctx.SF_SFX);
  bank.preload = () => {};
  const L = { x: 0, y: 0, z: 0 };
  const mix = { bank, play: (id, o) => { played.push({ id, o: o || {} }); return { stop() {}, set() {}, done: false }; }, duck: (db) => ducks.push(db),
    dist: (p) => Math.hypot(p.x - L.x, p.y - L.y, p.z - L.z), setListener() {}, listener: L };
  const d = new SF.AudioDirector(mix);
  const W = SF.WEAPON, WT = SF.WEAPON_TYPE;
  const ship = { x: 128 * P24, y: 128 * P24, z: 4 * P24, events: [], perf: { weapons: [3] }, shields: 100 }, proxy = {};
  const app = { ship, proxy, refX: 128, refY: 128, world: { h: () => 40 }, lasers: { events: [] }, destr: { events: [] }, bonus: { events: [] },
    game: { target: null, arsenal: { events: [] }, combat: { events: [] }, mm: { events: [] }, ships: { items: [] } } };
  Object.assign(L, d.scene(ship.x, ship.y, 0, app));
  const at = (cx, cy) => ({ x: cx * P24, y: cy * P24, z: 0 });
  function run(set) {
    played.length = 0; ducks.length = 0;
    for (const k of ['ship', 'lasers', 'destr', 'bonus']) app[k].events = [];
    for (const k of ['arsenal', 'combat', 'mm']) app.game[k].events = [];
    set(); d.tick(app);
    return played.map((p) => p.id);
  }
  const has = (list, ...ids) => ids.every((i) => list.indexOf(i) >= 0);
  let r = run(() => ship.events.push({ type: 'fire', shots: 1 }));
  ok(r.join() === 'wpn.laser.2' && Math.abs(played[0].o.rate - 1) < 0.02, 'laser level 3: wpn.laser.2 at its base pitch');
  ship.perf.weapons[0] = 8; r = run(() => ship.events.push({ type: 'fire', shots: 2 }));
  ok(r.join() === 'wpn.laser.3' && Math.abs(played[0].o.rate / Math.pow(2, 3 / 12) - 1) < 0.02, 'laser level 8: wpn.laser.3, three semitones up (the original pitches its one laser by level)');
  ok(run(() => ship.events.push({ type: 'fire', weapon: W.ATG })).join() === 'wpn.missile', 'an ATG launch: wpn.missile');
  r = run(() => ship.events.push({ type: 'fire', weapon: W.ECM }));
  ok(r.join() === 'wpn.ecm' && ducks.length === 1, 'ECM: wpn.ecm and a duck');
  ok(run(() => ship.events.push({ type: 'dent', damage: 8 })).join() === 'imp.scrape', 'a dent: imp.scrape');
  app.world.h = () => 0;
  ok(run(() => app.lasers.events.push(Object.assign({ type: 'ground', power: 2 }, at(130, 128)))).join() === 'imp.water', 'a laser into the sea: imp.water');
  app.world.h = () => 40;
  ok(run(() => app.lasers.events.push(Object.assign({ type: 'ground', power: 2 }, at(130, 128)), Object.assign({ type: 'ground', power: 2 }, at(150, 128)))).join() === 'imp.ground', 'laser hits on land: one imp.ground (the nearest)');
  ok(run(() => app.destr.events.push(Object.assign({ type: 'explode', size: 1 }, at(131, 128)))).join() === 'exp.s', 'a small object explodes near: exp.s');
  r = run(() => app.destr.events.push(Object.assign({ type: 'explode', size: 7 }, at(188, 128))));
  ok(has(r, 'exp.far', 'exp.l') && r.length === 2, 'a big one 60 cells away: exp.l plus the far layer');
  r = run(() => app.game.arsenal.events.push({ type: 'launch', e: Object.assign({ type: WT.SAM_TO_AIR, owner: {}, target: proxy }, at(140, 128)) }));
  ok(has(r, 'enm.sam', 'warn.incoming'), 'a SAM aimed at the player: enm.sam and warn.incoming');
  r = run(() => app.game.arsenal.events.push({ type: 'launch', e: Object.assign({ type: WT.AIR_TO_AIR, owner: proxy, target: {} }, at(128, 128)) }));
  ok(r.length === 0, 'the player\'s own missile is not an incoming warning');
  r = run(() => app.game.combat.events.push({ type: 'playerDestroyed' }));
  ok(r.join() === 'exp.player' && ducks[0] === -10, 'the player dies: exp.player over a -10 dB duck');
  { // what pushes the others down must not push itself down: it plays on a bus without a duck stage
    const up = Object.keys(new SF.Mixer(fc, bank).bus).filter((k) => !new SF.Mixer(fc, bank).duckG[k]), loud = (what, id, set) => { run(set); const p = played.find((x) => x.id === id); ok(p && ducks.length && up.indexOf(p.o.bus) >= 0, what + ': ' + id + ' stays up while the others go down (bus ' + (p && p.o.bus) + ')'); };
    loud('the player dies', 'exp.player', () => app.game.combat.events.push({ type: 'playerDestroyed' }));
    loud('the ECM', 'wpn.ecm', () => ship.events.push({ type: 'fire', weapon: W.ECM }));
    loud('a great building near', 'exp.l', () => app.destr.events.push(Object.assign({ type: 'explode', size: 7 }, at(131, 128))));
    loud('a missile hits the hull', 'imp.missile', () => app.game.combat.events.push({ type: 'missileHit', o: { isPlayer: true } }));
    loud('a bump against a great ship', 'imp.thud', () => app.game.mm.events.push({ type: 'bigBump' }));
    loud('a cruiser far away', 'exp.xl', () => app.game.mm.events.push(Object.assign({ type: 'bigShipDestroyed' }, at(168, 128))));
    run(() => app.destr.events.push(Object.assign({ type: 'explode', size: 7 }, at(188, 128)))); ok(!ducks.length && played.find((x) => x.id === 'exp.l').o.bus === 'sfx', 'a great building far away pushes nothing down and is pushed down as all others');
  }
  ok(run(() => app.game.combat.events.push({ type: 'laserHit', player: true })).join() === 'imp.hull', 'the player is hit: imp.hull');
  r = run(() => app.bonus.events.push({ type: 'pickup', id: 4 }));
  ok(r.join() === 'pick.crystal' && Math.abs(played[0].o.rate - Math.pow(2, 7 / 12)) < 1e-9, 'crystal colour 4: pick.crystal a fifth up');
  ok(run(() => app.game.mm.events.push({ type: 'dock', state: 'enter' })).join() === 'ship.dock', 'docking: ship.dock');
  ok(run(() => app.game.mm.events.push({ type: 'timer', timer: 3 })).join() === 'ui.timer' && played[0].o.rate > 1, 'the last seconds tick higher');
  ok(run(() => app.game.mm.events.push({ type: 'timer', timer: 30 })).length === 0, 'a long timer is silent');
  ok(run(() => app.game.mm.events.push({ type: 'message', kind: 'done' })).join() === 'ui.objective', 'an objective done: ui.objective');
  ok(run(() => ship.events.push({ type: 'dent', damage: 0, impact: 40 })).join() === 'imp.scrape' && played[0].o.db === 0 &&
    run(() => ship.events.push({ type: 'dent', damage: 0, impact: 4 })).join() === 'imp.scrape' && played[0].o.db === -9, 'god mode: a dent sounds as hard as the impact, not as the damage taken');
  // the enemy fighters (3a): their events, and the voices that follow them
  { const F = app.game.fighters = { events: [] }, ef = Object.assign({ kind: 'fighter', type: 17, alive: true, target: proxy, perf: { laserType: 2 }, speed: 2048, thrustControl: 512, xv: 0, yv: 0, zv: 0 }, at(133, 128));
    const go = (e) => run(() => { F.events = [e]; });
    ok(go({ type: 'fire', ship: ef, shots: 2 }).join() === 'enm.fighter.laser' && played[0].o.db === 0 && Math.abs(played[0].o.rate - 1.01) < 0.031 && played[0].o.pos, 'a fighter shoots at the player: enm.fighter.laser where it is, pitch by its laser level');
    ok(go({ type: 'fire', ship: ef, weapon: WT.AIR_TO_AIR, missile: {} }).length === 0, 'its missile speaks through the launch event, not twice');
    ok(go({ type: 'launch', ship: ef, runway: true }).length === 0 && go({ type: 'takeoff', ship: ef }).join() === 'enm.fighter.launch' && go({ type: 'launch', ship: ef, runway: false }).join() === 'enm.fighter.launch', 'one launch sound: at take-off from a runway, at once from a south deck');
    ok(has(go(Object.assign({ type: 'death', ship: ef }, at(133, 128))), 'exp.m') && ducks[0] === -4, 'a fighter dies: exp.m');
    ok(has(run(() => { F.events = []; app.destr.events.push(Object.assign({ type: 'sectionDie', sec: { kind: 'shipSection', stype: 17 } }, at(133, 128))); }), 'exp.s', 'deb.bits') && played.length === 2, 'its pieces burst small, not like a tower');
    ok(run(() => { app.destr.events.push(Object.assign({ type: 'sectionDie', sec: { kind: 'section' } }, at(133, 128))); }).join() === 'deb.collapse', 'a tower\'s section still collapses');
    const tr = [], fv = () => { tr.length = played.length = 0; d.fighterVoices(app, (s, id, p, o) => tr.push([id, o])); return tr.map((x) => x[0]); }, more = [131, 134, 138, 145].map((x) => Object.assign({}, ef, at(x, 128)));
    for (let i = 0; i < 30; i++) run(() => {});                // (the warnings above have had their say)
    app.game.ships.items = more; ok(fv().join() === 'enm.fighter.engine,enm.fighter.engine,enm.fighter.engine' && tr[0][1].db > tr[2][1].db, 'four fighters near: the nearest three engines, each further one quieter');
    const free = tr[0][1].db; run(() => app.game.combat.events.push({ type: 'samWarning' })); fv(); ok(Math.abs(tr[0][1].db - free + 7) < 1e-9, 'while a warning speaks the engines are 7 dB down');
    run(() => {}); more.length = 1; app.game.ships.items = more; Object.assign(more[0], { x: 131 * P24, y: 128 * P24, xv: -0.6 * P24 }); fv(); ok(played.map((p) => p.id).join() === 'enm.fighter.flyby', 'one that will pass close in a moment: a fly-by'); fv(); ok(!played.length, 'once a pass');
    app.game.ships.items = [Object.assign({}, more[0], { xv: 0.6 * P24 })]; fv(); ok(!played.length && tr[0][1].vr > 0, 'one that flies away: none');
    app.game.ships.items = [Object.assign({ kind: 'shipSection', stype: 17, alive: true }, at(131, 128), { z: 9 * P24 })]; ok(fv().join() === 'enm.fighter.wreck', 'a burning piece in the air: enm.fighter.wreck');
    app.game.ships.items = []; app.game.fighters = null; for (let i = 0; i < 30; i++) run(() => {}); }
  // the lock tone follows the sim's lock (game.proxy.target) while a weapon that locks is selected
  const ticks = (n, f) => { const out = []; for (let i = 0; i < n; i++) out.push(...run(() => f && f(i))); return out; }, A = 700, B = { alive: true };
  ticks(30);                                               // (the incoming warning above has the floor for a second)
  proxy.target = A; ok(ticks(10).length === 0, 'a lock left over with the laser selected: silent');
  app.game.atgSelected = true;
  ok(ticks(3).join() === 'warn.lock' && ticks(50).length === 0, 'a new lock held for 3 ticks: warn.lock, once');
  ok(ticks(60, (i) => { proxy.target = i & 1 ? A : null; }).length === 0, 'a lock that flickers on and off does not repeat it');
  proxy.target = B; ok(ticks(5).join() === 'warn.lock', 'another target: warn.lock');
  ok(ticks(40, (i) => { proxy.target = (i >> 2) & 1 ? A : B; }).length === 0, 'a lock swinging between two known targets is silent');
  ok(ticks(30, (i) => { proxy.target = 1000 + i; }).length === 0, 'targets sweeping past the nose, a tick each, are silent');
  proxy.target = null; ticks(40); proxy.target = A; ok(ticks(5).join() === 'warn.lock', 'the same target after 1.5 s without it: warn.lock again');
  played.length = 0; d.cue('target', app); d.cue('same', app); d.cue('none', app); ok(played.map((p) => p.id).join() === 'cue.target,ui.move,wpn.empty', 'U: a new target, the only one, none');
  proxy.target = 901; ok(ticks(5).join() === 'warn.lock', 'and with a missile the lock tone follows when it is locked');
  proxy.target = null; app.game.atgSelected = false; ticks(30);

  // the cues of the gameplay options: silent unless their option is on
  const UO = SF.uiOptions = Object.assign({}, SF.uiOptions, { hitDirection: false, pullUpWarn: false });
  app.hits = { hit: 2, kill: 1 }; app.pullUp = { tti: 0.4 };
  ok(ticks(40).length === 0, 'options off: no hit, kill or PULL UP sound');
  UO.hitDirection = true; ok(run(() => {}).join() === 'cue.kill', 'a kill: cue.kill, not the hit tick as well');
  // what happened to him (app.events, sf_aim.js; in cells): near misses from their side, a missile that lost him, a new level, the glass; a list of another tick is not read again
  { const G = app.game, S = [ship.x, ship.y, ship.z], say = (...L) => { app.events = L; L.at = G.ticks; const r = run(() => {}); return r; }, keep = app.hits, cam = app.cam; app.hits = null; ship.x = 128; ship.y = 128; ship.z = 9; G.ticks = 77;
    const near = { t: 'near', x: 129, y: 128, z: 9, power: 0.8 }; ok(say(near).join() === 'enm.near' && Math.abs(played[0].o.pos.x - (L.x + 12 * Math.sign(SF.sx(1)))) < 1e-6 && played[0].o.dry, 'a shot that passes on the right is heard on the right, close by');
    const loud = played[0].o.db; say({ t: 'near', x: 127, y: 128, z: 9, power: 0.2 }); ok(played[0].o.db < loud - 4 && played[0].o.pos.x !== L.x, 'one further off is quieter'); ok(say(Object.assign({}, near, { missile: true })).join() === 'enm.near.missile', 'a missile that rushes past');
    ok(say({ t: 'lost', x: 1, y: 1, z: 1, power: 0.5, left: 0 }).join() === 'cue.evade', 'a missile that lost him'); UO.hitDirection = false; ok(say({ t: 'lost', x: 1, y: 1, z: 1, power: 0.5, left: 0 }).length === 0, '(a cue: only with SHOW HITS)'); UO.hitDirection = true; ok(say({ t: 'level' }).join() === 'pick.level', 'a new level');
    app.cam = 'chase'; ok(say({ t: 'hurt', by: 'laser', power: 0.5 }).length === 0, 'from behind there is no glass'); app.cam = 'cockpit'; ok(say({ t: 'hurt', by: 'laser', power: 0.5 }).join() === 'glass.hit' && say({ t: 'hurt', by: 'ground', power: 0.5 }).length === 0, 'inside the glass answers to a hit, not to a hill'); app.cam = cam;
    G.ticks = 78; app.events = Object.assign([near], { at: 77 }); ok(run(() => {}).length === 0, 'a list of another tick is silent');
    const rate = (left, more) => { app.hits = { hit: 1, kill: 0 }; say(Object.assign({ t: 'hit', left, power: 0.3 }, more)); const q = played.find((p) => p.id === 'cue.hit'); return q ? q.o.rate : 0; }; ok(rate(0.05) > rate(0.95) * 1.2, 'the tick of a hit climbs while the enemy gets weaker'); ok(rate(0.5, { friend: true }) < 0.65, 'on a friend it is dull');
    app.hits = null; app.events = null; ticks(5); app.hits = { hit: 1, kill: 1 }; say({ t: 'kill', big: true, power: 1 }); ok(played[0].id === 'cue.kill' && played[0].o.rate < 0.9, 'a big one falls with a deeper bell');
    app.hits = keep; app.events = null; G.ticks = undefined; [ship.x, ship.y, ship.z] = S; }
  app.hits = { hit: 3, kill: 0 }; ok(run(() => {}).join() === 'cue.hit', 'a hit: cue.hit'); app.hits = { hit: 0, kill: 0 }; ok(ticks(5).length === 0, 'no hit: silent');
  app.hits = null; UO.pullUpWarn = true; app.pullUp = { tti: 1.2 }; ok(ticks(20).length === 0, 'the ground 1.2 s ahead: the HUD only');
  app.pullUp = { tti: 0.9 }; let w = []; for (let i = 0; i < 50; i++) w.push(run(() => {}).length);
  ok(w.reduce((a, b) => a + b) === 4 && w[0] === 0 && w[1] === 1, 'under 1 s: a whoop from the second tick, every 0.64 s (' + w.join('') + ')');
  app.pullUp = { tti: 0.4 }; w = []; for (let i = 0; i < 50; i++) w.push(run(() => {}).length); ok(w.join('').replace(/^0+/, '').indexOf('10000000000' + '1') === 0, 'under 0.6 s: every 0.44 s (' + w.join('') + ')'); while (!run(() => {}).length); ok(played[0].o.rate === 1.12, 'and higher');
  app.pullUp = null; ticks(2); app.pullUp = { tti: 0.9 }; ticks(20); app.pullUp = null; ok(ticks(30).length === 0, 'the ground clear: silent');
  w = ticks(20, (i) => { app.pullUp = i % 8 === 0 ? { tti: 0.9 } : null; }); ok(w.length === 0, 'single ticks of warning over a ridge line stay silent');
  // one warning speaks at a time: PULL UP over an incoming missile (quieter), the lock tone waits its turn
  app.pullUp = null; ticks(30); app.pullUp = { tti: 0.9 }; run(() => {}); run(() => {});
  ok(run(() => app.game.combat.events.push({ type: 'samWarning' })).join() === 'warn.incoming' && played[0].o.db === -9, 'an incoming missile during PULL UP is 9 dB down');
  app.pullUp = null; app.game.atgSelected = true; proxy.target = 5555;
  w = []; for (let i = 0; i < 30; i++) w.push(run(() => {}).join()); ok(w.filter((x) => x).join() === 'warn.lock' && w.indexOf('warn.lock') > 8, 'a new lock speaks when the more pressing warning is over (tick ' + w.indexOf('warn.lock') + ')');
  proxy.target = null; app.game.atgSelected = false; ticks(30);
  ok(run(() => app.game.combat.events.push({ type: 'samWarning' })).join() === 'warn.incoming' && !played[0].o.db, 'alone it is at full level');
  // the side a hit comes from
  const gun = (64 << 7) | 70, hit = () => run(() => app.game.combat.events.push({ type: 'laserHit', player: true, owner: gun }));      // a gun at cell (140, 128), the ship at (128, 128)
  const sx = ship.x, sy = ship.y; ship.x = 128; ship.y = 128;
  hit(); const hp = played[0].o.pos; ok(played[0].id === 'imp.hull' && hp && Math.abs(hp.x - (L.x + SF.sx(12) / Math.abs(SF.sx(12)) * 12)) < 1e-6 && Math.abs(hp.z - L.z) < 1e-6, 'with hit direction the hull hit comes from the gun, 1.5 cells from the ears');
  UO.hitDirection = false; hit(); ok(played[0].id === 'imp.hull' && !played[0].o.pos, 'without it, from the middle');
  UO.hitDirection = true; run(() => app.game.combat.events.push({ type: 'laserHit', player: true, owner: null })); ok(played[0].id === 'imp.hull' && !played[0].o.pos, 'an attacker without a place: from the middle');
  ship.x = sx; ship.y = sy; UO.hitDirection = UO.pullUpWarn = false; app.hits = null; run(() => {});
  // the missiles that come for him: each says so once at 20 cells, and once more, higher and twice, when it is about to hit; in a crowd only the nearest one, with a pause (sf_audio_director.js closing)
  { const g = app.game, keep = { info: bank.info, ships: g.ships, h: UO.hitDirection }, zero = { xv: 0, yv: 0, zv: 0 }; Object.assign(proxy, { x: ship.x, y: ship.y, z: ship.z }, zero); UO.hitDirection = true; app.hits = null;
    // (flying west with its nose ahead, `far` cells east of him and `side` cells beside his line, v cells a tick)
    const shot = (far, v, side) => ({ alive: true, kind: 'weapon', type: 97, target: proxy, owner: {}, shields: 125, xr: 256 << 10, yr: 0, xc: 0, yc: 0, speed: v * 4096, x: ship.x + far * P24, y: ship.y + (side || 0) * P24, z: ship.z, xv: -v * P24, yv: 0, zv: 0 });
    const fly = (list, n, each) => { const calls = []; g.ships = { items: list }; for (let t = 0; t < n; t++) { for (const m of g.ships.items) { m.x += m.xv; if (((m.x - ship.x) | 0) < 0 && !m.gone) m.alive = false; } if (each) each(t); played.length = 0; d.lock.tick++; d.closing(app); const c = played.filter((q) => q.id === 'warn.close'); if (c.length) calls.push({ t, n: c.length, rate: c[0].o.rate || 1, pos: c[0].o.pos }); } d.lock.tick += 400; return calls; };
    bank.info = (id) => (id === 'warn.close' ? null : keep.info.call(bank, id)); ok(fly([shot(30, 0.35)], 86).length === 0, 'a missile that comes: nothing without its sound'); bank.info = keep.info;
    let c = fly([shot(30, 0.35)], 86); const hit = Math.ceil(30 / 0.35);
    ok(c.length === 2 && Math.abs(30 - 0.35 * (c[0].t + 1) - 20) < 0.36 && c[0].n === 1 && c[0].rate === 1 && c[0].pos.x !== 0, 'one missile: it says so once, 20 cells away, from its side (' + c.map((q) => (hit - q.t) + ' ticks before').join(', ') + ')');
    ok(c.length === 2 && c[1].rate > 1.25 && c[1].n === 2 && hit - c[1].t >= 12 && hit - c[1].t <= 40, 'and once more before it hits, higher and twice');
    c = fly([shot(30, 1.2)], 26); ok(c.length === 1 && c[0].rate > 1.25, 'a fast one: only the high call, not both at once'); { const m = shot(4, -0.5); m.gone = true; ok(fly([m], 40).length === 0, 'one that flies away is silent'); }
    { const m = shot(30, 0.35); proxy.suspended = true; ok(fly([m], 86).length === 0 && d.crowd() === 0.8, 'without a ship nobody is warned'); proxy.suspended = false; }
    // a crowd: eight on their way for a minute, each flies past 18 cells beside him (too far to reach him in time) and another one comes: only the nearest speaks, and there is a pause.
    // And the worst there is: every one of them hits
    for (const side of [18, 0]) { const next = (i) => shot(12 + i * 4, 0.5, side), list = Array.from({ length: 8 }, (_, i) => next(i)); c = fly(list, 1500, () => { list.forEach((m, i) => { if (!m.alive) list[i] = next(3); }); }); const gap = (k) => Math.min(...c.slice(k).map((q, i) => q.t - c[i].t));
      if (side) ok(c.length > 8 && c.length <= 15 && c.every((q) => q.n === 1) && gap(1) >= 112, 'eight at a time for a minute: ' + c.length + ' calls, never two within 4.5 seconds'); else ok(c.length <= 60 && gap(1) >= 12 && gap(2) >= 50, 'a salvo where every one hits: ' + c.length + ' calls a minute, never three within two seconds'); }
    // the siren of a launch: the more are on their way the less often; it is also a warning, so the nearest waits after it
    { g.ships = { items: [shot(60, 0.3), shot(62, 0.3), shot(64, 0.3)] }; d.closing(app); ok(d.near.list.length === 3 && d.crowd() === 8 && (d.near.list.length = 1, d.crowd()) === 4 && (d.near.list.length = 0, d.crowd()) === 0.8, 'the siren waits 4 s behind one that flies already, 8 s behind three');
      d.warn('warn.incoming', {}); c = fly([shot(10, 0.1, 17.5)], 80); ok(c.length === 1 && c[0].t >= 48 && c[0].t < 55, 'after the siren the first call waits two seconds (' + (c[0] || {}).t + ')'); }
    g.ships = keep.ships; UO.hitDirection = keep.h; app.hits = null; for (const k of ['x', 'y', 'z', 'xv', 'yv', 'zv', 'suspended']) delete proxy[k]; d.lock.tick += 400; played.length = 0; }
  // on a real flight: the mission with eight cruisers, flown by the test pilot (tools/warn_metrics.js)
  { const { boot, Flight, Pilot } = require('./pilot.js'), { listen } = require('../tools/warn_metrics.js'), c = boot(['H/14']), F = new Flight(c.SF, 'H/14', { mode: 'modern', seed: 34, ship: c.SF.hangar.bare() }), P = new Pilot(F, { hand: 'mouse', skill: 1, seed: 3 }), E = listen(c, F), born = new Map(), hits = [], near = new Set(); let up = 0;
    E.each = (t) => { if (!F.sh.dead && F.M.dock.status === 0) up++; for (const e of F.g.ships.items) if (e.kind === 'weapon' && e.target === F.P && e.owner !== F.P && !born.has(e)) born.set(e, t); for (const q of E.d.near.list) if (q.d < 20) near.add(q.e); for (const e of F.g.combat.events) if (e.type === 'missileHit' && e.o === F.P && born.has(e.m)) hits.push([t, born.get(e.m)]); };
    while (!F.over && F.t < 4000) { P.think(); F.tick(); } const calls = E.calls.filter((q) => q.id === 'warn.close'), all = E.calls.filter((q) => q.id === 'warn.close' || q.id === 'warn.incoming'), m = up / 1500, by = new Map(); for (const q of calls) by.set(q.m, (by.get(q.m) || 0) + 1);
    ok(near.size / m > 40 && calls.length / m < 25 && all.length / m < 32, 'H/14: ' + (near.size / m).toFixed(0) + ' missiles a minute come near, ' + (calls.length / m).toFixed(1) + ' calls (144 before 2026-12-24), ' + (all.length / m).toFixed(1) + ' with the siren');
    ok(hits.length > 3 && hits.every(([t]) => all.some((q) => q.t <= t && q.t >= t - 100)), 'and each of the ' + hits.length + ' that hit him came after a warning, four seconds before at most'); ok(Math.max(...by.values()) <= 3, 'no missile speaks more than twice (three times when it comes back)'); }
  // the same call again and again: its sound and its words once in twelve seconds; what is new always
  { const was = UO.newHud; UO.newHud = true; const T = 'MAYDAY! MAYDAY! REQUEST ASSISTANCE'; ok(SF.isNews(T, 1000) && SF.isNews(T, 1000) && !SF.isNews(T, 1100) && !SF.isNews(T, 1299) && SF.isNews(T, 1300), 'MAYDAY: once in twelve seconds, and the same answer within a tick'); ok(SF.isNews('MISSION TARGET DESTROYED', 1301) && SF.isNews('MISSION TARGET DESTROYED', 1302), 'what the pilot did is said every time'); ok(SF.isNews(T, 5), 'a new flight starts afresh'); UO.newHud = false; ok(SF.isNews(T, 6) && SF.isNews(T, 7), 'ORIGINAL says all of them'); UO.newHud = was; }
  // the old calls sf_main makes in the same tick are dropped (the director already played them with their place)
  played.length = 0; d.tick(app); d.legacy('laser', 2); d.legacy('explosion', 10, 1);
  ok(played.length === 0, 'legacy calls inside a tick play nothing (no doubles)');
  Promise.resolve().then(() => {
    d.legacy('laser', 2);
    ok(played.length === 1 && played[0].id === 'wpn.laser.2', 'a legacy call outside a tick still plays (menus, scenes)');
    ok(played.every((p) => CAT.sounds[p.id]), 'every id the director played is in the catalog');
    console.log(passes + ' passed, ' + fails + ' failed');
    process.exit(fails ? 1 : 0);
  });
}
