// sf_battle_cfg.js — the settings of a battle (invented; 2026-12-22, docs/dev/specs/battle_mode.md B5): one object that the
// menu fills in, a link carries and the simulation reads. SF.battleConfig() is the only place that checks limits: whatever
// comes in (the menu, a saved battle, a link somebody typed), what goes out can be flown. Data only: no DOM, no simulation.
//
//   { preset: 'D/2' | 'D/1' | null,  the battles of the original, over a planet and in space; map and fleets are their own, only
//                                    rule, mode and god count
//     map, friend: { fighters, type, big }, enemy: { fighters, type, big },
//     rule: 'endless' | 'last' | 'time', minutes, mode: 'watch' | 'join', god, seed }
//
// type: 'mixed' or a fighter type of the ships records (16..19). minutes: the limit of 'time', and of 'last' when above 0.
// seed 0 = the original's own start of arm_random. The original's battles are the presets with rule 'time' (5 min 7 s, their own).
(function (root) {
  'use strict';
  const SF = root.SF;
  const LIMITS = SF.BATTLE_LIMITS = { fighters: 12, big: 3, minutes: 60, seed: 0x7fffffff };
  SF.BATTLE_PRESETS = ['D/2', 'D/1'];
  SF.BATTLE_RULES = ['endless', 'last', 'time'];
  SF.BATTLE_FIGHTERS = ['mixed', 16, 17, 18, 19];
  const DEFAULT = { map: 'ACADEMY2_TRNING', friend: { fighters: 6, type: 17, big: 1 }, enemy: { fighters: 10, type: 16, big: 1 } };

  // the hours one can choose for free roam and for a battle of one's own (SF.lookAtHour, sf_sky.js); null: the world's own light
  SF.HOURS = [[null, 'AS IT IS'], [6.4, 'SUNRISE'], [9, 'MORNING'], [12.5, 'NOON'], [16.5, 'AFTERNOON'], [18.6, 'SUNSET'], [23, 'NIGHT']];
  SF.cleanHour = (v) => { const h = v === '' || v == null ? null : Number(v); return SF.HOURS.some((x) => x[0] === h) ? h : null; };
  SF.allMaps = () => (root.SF_MAP_INDEX || []).concat(root.SF_SPACE_MAPS || []);      // the maps with a ground, and those of space
  const maps = () => SF.allMaps().map((m) => m.name);
  const int = (v, lo, hi, def) => { const n = Math.round(Number(v)); return v === '' || v == null || typeof v === 'boolean' || !Number.isFinite(n) ? def : Math.max(lo, Math.min(hi, n)); };
  const type = (v, def) => { const n = Number(v); return v === 'mixed' ? 'mixed' : SF.BATTLE_FIGHTERS.indexOf(n) > 0 ? n : def; };
  function fleet(f, def) {
    f = f && typeof f === 'object' ? f : {};
    const out = { fighters: int(f.fighters, 0, LIMITS.fighters, def.fighters), type: type(f.type, def.type), big: int(f.big, 0, LIMITS.big, def.big) };
    if (!out.fighters && !out.big) out.fighters = 1;        // a side needs at least one ship
    return out;
  }

  // anything in, a battle that can be flown out (a new object; unknown fields are dropped)
  SF.battleConfig = function (raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const preset = SF.BATTLE_PRESETS.indexOf(raw.preset) >= 0 ? raw.preset : null, src = preset ? {} : raw;
    const rule = SF.BATTLE_RULES.indexOf(raw.rule) >= 0 ? raw.rule : preset ? 'time' : 'endless';
    const out = {
      preset, map: maps().indexOf(src.map) >= 0 ? src.map : DEFAULT.map, friend: fleet(src.friend, DEFAULT.friend), enemy: fleet(src.enemy, DEFAULT.enemy),
      rule, minutes: int(raw.minutes, 0, LIMITS.minutes, rule === 'time' ? 5 : 0), mode: raw.mode === 'join' ? 'join' : 'watch', god: raw.god === true,
      seed: int(raw.seed, 0, LIMITS.seed, 0),
    };
    const hour = SF.cleanHour(src.hour); if (hour != null && !/^(BLANK|SPACE)_/.test(out.map)) out.hour = hour;      // (space has no day)
    if (rule === 'time' && !out.minutes) out.minutes = 1;
    if (rule === 'endless') out.minutes = 0;
    if (preset && out.mode === 'join' && rule === 'time') { out.rule = 'endless'; out.minutes = 0; }      // joining switches endless on
    return out;
  };

  // the link: ?battle=D/2&rule=endless&join=1  or  ?battle=D/1 (space)  or  ?battle=own&map=CHEM1_BLNKBLNK&f=6,17,1&e=10,mixed,1&rule=last&min=10&seed=7
  SF.battleLink = function (cfg) {
    const c = SF.battleConfig(cfg), q = ['battle=' + (c.preset || 'own')], side = (s) => [s.fighters, s.type, s.big].join(',');
    if (!c.preset) q.push('map=' + c.map, 'f=' + side(c.friend), 'e=' + side(c.enemy));
    if (!(c.preset && c.rule === 'time')) q.push('rule=' + c.rule);
    if (c.minutes && !(c.preset && c.rule === 'time')) q.push('min=' + c.minutes);
    if (c.mode === 'join') q.push('join=1');
    if (c.god) q.push('god=1');
    if (c.seed) q.push('seed=' + c.seed);
    if (c.hour != null) q.push('hour=' + c.hour);
    return q.join('&');
  };
  // the query string of the page (with or without '?') -> a battle, or null when it asks for none
  SF.battleFromQuery = function (query) {
    const p = {};
    for (const part of String(query || '').replace(/^\?/, '').split('&')) {
      const i = part.indexOf('='), k = i < 0 ? part : part.slice(0, i);
      let v = i < 0 ? '' : part.slice(i + 1); try { v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e) { v = ''; }
      if (k && !Object.prototype.hasOwnProperty.call(p, k)) p[k] = v;
    }
    if (!Object.prototype.hasOwnProperty.call(p, 'battle')) return null;
    const side = (s) => { const a = String(s || '').split(','); return { fighters: a[0], type: a[1], big: a[2] }; };
    return SF.battleConfig({
      preset: /^own$/i.test(p.battle) ? null : /^D\/?1$/i.test(p.battle) ? 'D/1' : 'D/2', map: String(p.map || '').toUpperCase(), friend: side(p.f), enemy: side(p.e), rule: p.rule, minutes: p.min,
      mode: p.join === '1' ? 'join' : 'watch', god: p.god === '1', seed: p.seed, hour: p.hour,
    });
  };

  // RANDOM on the page "set up your own": a fair-looking battle anywhere (menu side: Math.random, never SF.rng)
  SF.battleRandom = function (keep) {
    const pick = (a) => a[Math.floor(Math.random() * a.length)], n = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1)), f = n(3, LIMITS.fighters);
    return SF.battleConfig(Object.assign({}, keep, {
      preset: null, map: pick(maps()), hour: Math.random() < 0.5 ? null : pick(SF.HOURS)[0], rule: pick(['endless', 'last', 'last', 'time']), minutes: pick([5, 10, 15]), seed: n(1, 999999),
      friend: { fighters: f, type: pick(SF.BATTLE_FIGHTERS), big: n(0, 2) }, enemy: { fighters: Math.max(1, Math.min(LIMITS.fighters, f + n(-2, 4))), type: pick(SF.BATTLE_FIGHTERS), big: n(0, 2) },
    }));
  };
  SF.battleSwap = (cfg) => SF.battleConfig(Object.assign({}, cfg, { friend: cfg.enemy, enemy: cfg.friend }));
})(window);
