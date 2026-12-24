// node tests/gfxdata_test.js — M2.5 oracle for demo/data/graphics_*.js (written by tools/export_graphics.py)
//
// The exporter is NOT read here. This file holds its own decoder of SF_Resources/Graphics/<PLANET>, written only from
// the original sources, and compares every non-empty record of the three tables with the generated JS:
//  * Graphic_Struct.h        graphics_details = 16 big-endian longs (64 bytes): clip_size, score, graphic_adr,
//                            explosion_adr, collision_adr, hits_counter, x/y/z_size, laser_data, missile_data,
//                            ship_data, smoke_data, thruster_data, missile_aim, extra_data; list structs below.
//  * Setup_Tables.c ~148-300 header words 0/1/2 = byte offsets of the static (64) / ship (128) / explosion-bit (16)
//                            tables, word 3 = graphics set id. Every *_adr is relative to the start of ITS OWN table,
//                            0 = none. extra_data -> section_groups (7 longs, also table-relative, 0 = none) for statics
//                            and ships only: the explosion-bit loop never relocates extra_data.
//                            Load-time fix-ups (not part of the file, reported as notes): statics' missile_aim is
//                            raised to >= 1<<22; statics' and ships' score <= 0 becomes 25*(arm_random()&255).
//  * Collision.s             check_collision_boxes: 12-byte header {counter = boxes-1, free, free2}, then 28 bytes per
//                            box, byte 0 = 'ref' (ldrb [r3,#-28]) = collision_details.type, then colour, group, nowt
//                            (unsigned chars) and 6 longs x,y,z,x2,y2,z2.
//  * Explosion.c             explode_static_from_collision_box (~1651-1855): explosion list = 12-byte header
//                            {counter, type, free} + (counter+1) nodes of 9 longs; colour2 = word 7. Crystal rule:
//                            colour2 == 8 -> 1/8 chance of a random crystal, anything else -> a guaranteed crystal.
//                            counter = -1 means no nodes (for-loop with <=).
//  * Ground_Control.c / Ship_Control.c   laser / missile / smoke / thruster lists = {counter} + (counter+1) x {x,y,z};
//                            ship_data = one ship_details {type, x, y, z} with no header.
//  * Plot_Graphic.s          plot style = byte 32 of a record's graphic data (ldrb r0,[r0,#32]).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const GFX_DIR = path.join(ROOT, 'source/3do-star-fighter/SF_Resources/Graphics');
const DATA_DIR = path.join(ROOT, 'demo/data');
const ORIGINAL = require('./original.js');
if (!ORIGINAL.data || !ORIGINAL.code) { console.log(ORIGINAL.HOW + ': the object data is not decoded a second time'); console.log('0 passed, 0 failed, 1 skipped'); process.exit(0); }

let passes = 0, fails = 0, shownFails = 0;
const notes = [];
function ok(cond, what) {
  if (cond) { passes++; return true; }
  fails++;
  if (shownFails++ < 60) console.log('FAIL', what);
  return false;
}
const J = (v) => JSON.stringify(v);
const same = (a, b) => J(a) === J(b);
function eq(got, want, what) { return ok(same(got, want), what + (same(got, want) ? '' : ' — js ' + clip(J(got)) + ' vs binary ' + clip(J(want)))); }
function clip(s) { return s === undefined ? 'undefined' : s.length > 240 ? s.slice(0, 240) + '...' : s; }

// ---------------------------------------------------------------------------------------------------------------
// Graphics_Set.h: set ids and static ids
// ---------------------------------------------------------------------------------------------------------------
const SET_H = fs.readFileSync(path.join(ROOT, 'source/final_code/Graphics_Set.h'), 'latin1');
const DEFINES = {};
for (const m of SET_H.matchAll(/^#define\s+(\w+)\s+(-?\d+)\s*$/gm)) DEFINES[m[1]] = +m[2];
const SET_NAME = {};   // set id -> 'EARTH_LAND', ... (define name minus "_BASED"/"_GRAPHICS")
for (const [k, v] of Object.entries(DEFINES)) if (/_GRAPHICS$/.test(k)) SET_NAME[v] = k.replace(/(_BASED)?_GRAPHICS$/, '');

// ---------------------------------------------------------------------------------------------------------------
// Independent decoder
// ---------------------------------------------------------------------------------------------------------------
const TABLES = [   // [name, header word, entries, extra_data relocated?]  (Setup_Tables.c loops: 64 / 128 / 16)
  ['statics', 0, 64, true],
  ['ships', 1, 128, true],
  ['bits', 2, 16, false],
];

function decodeFile(buf, label) {
  const L = (o) => buf.readInt32BE(o);
  const header = [L(0), L(4), L(8), L(12)];
  const issues = [];   // decoder self-checks (pointer bounds / counter ranges)
  const out = { header, tables: {}, raw: {} };
  for (const [tname, hw, count, relocExtra] of TABLES) {
    const base = header[hw];
    const tableEnd = base + count * 64;
    const recs = {}, raw = {};
    const ptr = (rel, what) => {   // table-relative pointer -> absolute offset (with bounds check)
      const abs = base + rel;
      if (rel % 4 !== 0 || abs < tableEnd || abs + 4 > buf.length) issues.push(label + ' ' + what + ' pointer ' + rel + ' out of range');
      return abs;
    };
    const counter = (abs, what, min) => {
      const c = L(abs);
      if (c < min || c > 255) issues.push(label + ' ' + what + ' counter ' + c);
      return c;
    };
    const points = (rel, what) => {   // {counter} + (counter+1) x {x,y,z}
      const a = ptr(rel, what), n = counter(a, what, 0) + 1, list = [];
      for (let i = 0; i < n; i++) list.push([L(a + 4 + i * 12), L(a + 8 + i * 12), L(a + 12 + i * 12)]);
      return list;
    };
    for (let i = 0; i < count; i++) {
      const o = base + i * 64, w = [];
      for (let k = 0; k < 16; k++) w.push(L(o + k * 4));
      if (w.every((x) => x === 0)) continue;   // empty slot
      raw[i] = w;
      const what = label + ' ' + tname + '[' + i + ']';
      const r = { clip: w[0], score: w[1], hits: w[5], size: [w[6], w[7], w[8]], missileAim: w[14], graphicAdr: w[2] };
      if (w[2]) { const g = ptr(w[2], what + ' graphic'); r.graphicStyle = buf[g + 32]; }
      if (w[4]) {   // collision list (Collision.s)
        const a = ptr(w[4], what + ' collision'), n = counter(a, what + ' collision', 0) + 1;
        r.boxes = [];
        for (let b = 0; b < n; b++) {
          const p = a + 12 + b * 28;
          r.boxes.push([buf[p], buf[p + 1], buf[p + 2], buf[p + 3], L(p + 4), L(p + 8), L(p + 12), L(p + 16), L(p + 20), L(p + 24)]);
        }
      }
      if (w[3]) {   // explosion list (Explosion.c)
        const a = ptr(w[3], what + ' explosion'), n = counter(a, what + ' explosion', -1) + 1;
        r.explosionType = L(a + 4);
        r.nodes = [];
        for (let e = 0; e < n; e++) { const node = []; for (let k = 0; k < 9; k++) node.push(L(a + 12 + e * 36 + k * 4)); r.nodes.push(node); }
      }
      if (w[9]) r.lasers = points(w[9], what + ' laser');
      if (w[10]) r.missiles = points(w[10], what + ' missile');
      if (w[11]) { const a = ptr(w[11], what + ' ship_data'); r.shipData = [L(a), L(a + 4), L(a + 8), L(a + 12)]; }
      if (w[12]) r.smoke = points(w[12], what + ' smoke');
      if (w[13]) r.thrusters = points(w[13], what + ' thruster');
      if (w[15] && relocExtra) {   // section_groups -> 7 x section list
        const a = ptr(w[15], what + ' extra_data');
        r.sections = [];
        for (let gI = 0; gI < 7; gI++) {
          const gRel = L(a + gI * 4);
          if (!gRel) { r.sections.push(null); continue; }
          const ga = ptr(gRel, what + ' section group ' + gI), n = counter(ga, what + ' section group ' + gI, 0) + 1, list = [];
          for (let s = 0; s < n; s++) { const sec = []; for (let k = 0; k < 10; k++) sec.push(L(ga + 4 + s * 40 + k * 4)); list.push(sec); }
          r.sections.push(list);
        }
      }
      recs[i] = r;
    }
    out.tables[tname] = recs;
    out.raw[tname] = raw;
  }
  out.issues = issues;
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Load the original files and the generated JS
// ---------------------------------------------------------------------------------------------------------------
const FILES = fs.readdirSync(GFX_DIR).filter((f) => fs.statSync(path.join(GFX_DIR, f)).isFile()).sort();
ok(same(FILES, ['CHEMICAL', 'DEATH', 'EARTH', 'EARTH2', 'ICE', 'PLASTIC', 'SPACE', 'WARRIOR']), 'graphics files present: ' + FILES.join(','));
const BIN = {};
for (const f of FILES) BIN[f] = fs.readFileSync(path.join(GFX_DIR, f));

const ctx = { window: {} };
vm.createContext(ctx);
const jsFiles = fs.readdirSync(DATA_DIR).filter((f) => /^graphics_.*\.js$/.test(f)).sort();
for (const f of jsFiles) vm.runInContext(fs.readFileSync(path.join(DATA_DIR, f), 'utf8'), ctx, { filename: f });
const G = ctx.window.SF_GFXDATA || {};
ok(same(jsFiles, ['graphics_CHEMICAL.js', 'graphics_DEATH.js', 'graphics_EARTH.js', 'graphics_EARTH2.js', 'graphics_SPACE.js', 'graphics_WARRIOR.js']),
  'demo/data graphics scripts: ' + jsFiles.join(','));
ok(same(Object.keys(G).sort(), FILES), 'SF_GFXDATA names = graphics files (' + Object.keys(G).sort().join(',') + ')');

// ---- aliases: ICE == EARTH, PLASTIC == DEATH, byte for byte, and the JS aliases point at the same object ----
for (const [alias, real] of [['ICE', 'EARTH'], ['PLASTIC', 'DEATH']]) {
  ok(BIN[alias] && BIN[real] && BIN[alias].equals(BIN[real]), alias + ' is byte-identical to ' + real);
  ok(G[alias] !== undefined && G[alias] === G[real], 'SF_GFXDATA.' + alias + ' is the same object as SF_GFXDATA.' + real);
  ok(G[real] && same(G[real].aliases, [alias]) && G[real].file === real, real + '.aliases = [' + alias + '], file = ' + real);
}
for (const f of ['CHEMICAL', 'EARTH2', 'SPACE', 'WARRIOR']) ok(G[f] && same(G[f].aliases, []) && G[f].file === f, f + ': no aliases, file = ' + f);

// ---------------------------------------------------------------------------------------------------------------
// Per file: header, then every non-empty record of the three tables
// ---------------------------------------------------------------------------------------------------------------
const KNOWN_KEYS = new Set(['clip', 'score', 'hits', 'size', 'missileAim', 'graphicAdr', 'graphicStyle', 'graphicBytes', 'boxes',
  'explosionType', 'nodes', 'lasers', 'missiles', 'smoke', 'thrusters', 'shipData', 'sections']);
const OPTIONAL = ['graphicStyle', 'boxes', 'explosionType', 'nodes', 'lasers', 'missiles', 'smoke', 'thrusters', 'shipData', 'sections'];
const DEC = {};
const COUNTS = {};

for (const f of FILES) {
  const buf = BIN[f], d = decodeFile(buf, f), js = G[f];
  DEC[f] = d;
  if (!ok(js && typeof js === 'object', f + ': SF_GFXDATA entry exists')) continue;
  ok(d.issues.length === 0, f + ': decoder self-check (pointers inside the file, counters sane)' + (d.issues.length ? ' — ' + d.issues.slice(0, 4).join('; ') : ''));

  // header & file meta
  eq(js.header, d.header, f + ' header words');
  eq(js.bytes, buf.length, f + ' byte length');
  eq(js.sha1, crypto.createHash('sha1').update(buf).digest('hex'), f + ' sha1');
  eq(js.setId, d.header[3], f + ' setId = header word 3');
  eq(js.set, SET_NAME[d.header[3]], f + ' set name from Graphics_Set.h');
  ok(d.header[0] === 12 && d.header[0] + 64 * 64 <= d.header[1] && d.header[1] + 128 * 64 <= d.header[2] && d.header[2] + 16 * 64 <= buf.length,
    f + ' table layout 12 / statics / ships / bits in order, no overlap');

  for (const [tname, , count] of TABLES) {
    const want = d.tables[tname], got = js[tname] || {};
    const wantIds = Object.keys(want).map(Number), gotIds = Object.keys(got).map(Number).sort((a, b) => a - b);
    COUNTS[f] = COUNTS[f] || {};
    COUNTS[f][tname] = wantIds.length;
    eq(gotIds, wantIds, f + ' ' + tname + ': ids of the non-empty records');
    ok(gotIds.every((i) => i >= 0 && i < count), f + ' ' + tname + ': ids within the ' + count + '-entry table');

    // graphicBytes (exporter convention, not a game field): distance to the next distinct graphic_adr of the same
    // table, null for the highest one. It spans the record's own collision/explosion/point lists too.
    const starts = [...new Set(wantIds.map((i) => want[i].graphicAdr).filter((x) => x))].sort((a, b) => a - b);

    for (const i of wantIds) {
      const w = want[i], g = got[i], id = f + ' ' + tname + '[' + i + ']';
      if (!g) continue;   // already reported by the id check
      eq(g.clip, w.clip, id + ' clip_size');
      eq(g.score, w.score, id + ' score');
      eq(g.hits, w.hits, id + ' hits_counter');
      eq(g.size, w.size, id + ' x/y/z_size');
      eq(g.missileAim, w.missileAim, id + ' missile_aim');
      eq(g.graphicAdr, w.graphicAdr, id + ' graphic_adr');
      for (const k of OPTIONAL) eq(g[k], w[k], id + ' ' + k);
      const unknown = Object.keys(g).filter((k) => !KNOWN_KEYS.has(k));
      ok(unknown.length === 0, id + ' no unknown keys' + (unknown.length ? ' (' + unknown.join(',') + ')' : ''));
      if (w.graphicAdr) {
        const j = starts.indexOf(w.graphicAdr), next = starts[j + 1];
        eq(g.graphicBytes, next === undefined ? null : next - w.graphicAdr, id + ' graphicBytes (span to next graphic)');
      } else {
        ok(g.graphicBytes === undefined, id + ' no graphicBytes without a graphic');
      }
    }
    // bits: extra_data is never relocated by Setup_Tables.c, so it must not turn into sections
    if (tname === 'bits') for (const i of wantIds) if (d.raw.bits[i][15]) notes.push(f + ' bits[' + i + '] has extra_data ' + d.raw.bits[i][15] + ' (unused by the game)');
  }

  // load-time fix-ups the consumer must apply (raw values are exported)
  const lowAim = Object.keys(d.raw.statics).filter((i) => d.raw.statics[i][14] < (1 << 22));
  const zeroScoreStatics = Object.keys(d.raw.statics).filter((i) => d.raw.statics[i][1] <= 0);
  const zeroScoreShips = Object.keys(d.raw.ships).filter((i) => d.raw.ships[i][1] <= 0);
  const randCalls = (64 - Object.keys(d.raw.statics).length + zeroScoreStatics.length) + (128 - Object.keys(d.raw.ships).length + zeroScoreShips.length);
  if (f !== 'ICE' && f !== 'PLASTIC')
    notes.push(f + ': statics with raw missile_aim < 1<<22 (raised at load): ' + lowAim.length + '; non-empty records with score <= 0 (random at load): statics [' +
      zeroScoreStatics.join(',') + '], ships [' + zeroScoreShips.join(',') + ']; arm_random() calls consumed by the score fix-up: ' + randCalls);
}

// ---- record counts per table per file (snapshot, also printed) ----
const EXPECT_COUNTS = {
  CHEMICAL: [42, 26, 16], DEATH: [38, 26, 16], EARTH: [40, 26, 16], EARTH2: [32, 26, 16],
  ICE: [40, 26, 16], PLASTIC: [38, 26, 16], SPACE: [25, 26, 16], WARRIOR: [35, 26, 16],
};
for (const f of FILES) {
  const c = COUNTS[f] ? [COUNTS[f].statics, COUNTS[f].ships, COUNTS[f].bits] : null;
  eq(c, EXPECT_COUNTS[f], f + ' record counts statics/ships/bits');
}

// ---------------------------------------------------------------------------------------------------------------
// Finding B (docs/04-crystal-powerups.md): EARTH static samples — hits, score, fixed crystals (colour2 != 8), 1/8 rolls (== 8)
// ids come from Graphics_Set.h, values are checked on the decoder AND on the JS
// ---------------------------------------------------------------------------------------------------------------
{
  const E = DEC.EARTH && DEC.EARTH.tables.statics, EJ = G.EARTH && G.EARTH.statics;
  const SAMPLES = [   // [define, id, hits, score, fixed crystals, 1/8 rolls]
    ['EL_GUN1', 1, 50, 225, 1, 0], ['EL_GUN2', 2, 75, 425, 1, 0],
    ['EL_SAM_BASE1', 4, 90, 675, 1, 0], ['EL_SAM_BASE2', 5, 100, 675, 1, 0], ['EL_SAM_BASE3', 6, 120, 525, 3, 0],
    ['EL_HANGER', 7, 255, 4750, 5, 0], ['EL_TALL_HANG', 8, 250, 2750, 6, 0], ['EL_B_OFFICE', 10, 255, 1725, 3, 0],
    ['EL_PYRAMID', 11, 180, 1625, 3, 0], ['EL_DOME', 22, 125, 725, 5, 0],
    ['EL_LINK1', 20, 15, 125, 0, 1], ['EL_LINK2', 21, 15, 125, 0, 1],
    ['EL_BIG_TREE', 25, 100, 50, 0, 1], ['EL_TALL_TREE', 34, 100, 50, 0, 1], ['EL_TREE', 23, 15, 25, 1, 0],
    ['EL_X_PIPE', 27, 15, 75, 1, 0], ['EL_B_PIPE1_1', 28, 15, 75, 1, 0], ['EL_B_PIPE1_2', 29, 15, 75, 1, 0],
    ['EL_PIPE1', 30, 15, 75, 0, 1], ['EL_B_PIPE2_1', 31, 15, 75, 1, 0], ['EL_B_PIPE2_2', 32, 15, 75, 1, 0],
    ['EL_PIPE2', 33, 15, 75, 0, 1],
  ];
  const crystals = (r) => {
    const nodes = (r && r.nodes) || [];
    return { fixed: nodes.filter((n) => n[7] !== 8).length, rolls: nodes.filter((n) => n[7] === 8).length };
  };
  for (const [def, id, hits, score, fixed, rolls] of SAMPLES) {
    ok(DEFINES[def] === id, 'Graphics_Set.h ' + def + ' = ' + id + ' (got ' + DEFINES[def] + ')');
    for (const [src, T] of [['binary', E], ['js', EJ]]) {
      const r = T && T[id], c = crystals(r);
      ok(r && r.hits === hits && r.score === score && c.fixed === fixed && c.rolls === rolls,
        'EARTH ' + def + ' (' + id + ') ' + src + ': hits ' + hits + ', score ' + score + ', fixed ' + fixed + ', rolls ' + rolls +
        (r ? ' — got hits ' + r.hits + ', score ' + r.score + ', fixed ' + c.fixed + ', rolls ' + c.rolls : ' — missing'));
    }
  }
  for (const [def, id, hits, score] of [['OBJECT_CLOUD', 60, 95, 2050], ['OBJECT_BONUS_CRYSTAL_ADDER', 61, 100, 225]]) {
    ok(DEFINES[def] === id, 'Graphics_Set.h ' + def + ' = ' + id);
    for (const [src, T] of [['binary', E], ['js', EJ]]) {
      const r = T && T[id];
      ok(r && r.hits === hits && r.score === score, 'EARTH ' + def + ' (' + id + ') ' + src + ': hits ' + hits + ', score ' + score +
        (r ? ' — got ' + r.hits + ' / ' + r.score : ' — missing'));
    }
  }
  // the player's ship (ships entry 0): 3 laser points (Laser_Control.c uses laser_data, +1, +2)
  const LASERS = [[-5120, 3135488, -135168], [2344960, 261120, -2048], [-2351104, 261120, -2048]];
  eq(DEC.EARTH && DEC.EARTH.tables.ships[0] && DEC.EARTH.tables.ships[0].lasers, LASERS, 'EARTH ships[0] laser points (binary)');
  eq(G.EARTH && G.EARTH.ships && G.EARTH.ships['0'] && G.EARTH.ships['0'].lasers, LASERS, 'EARTH ships[0] laser points (js)');
}

// ---------------------------------------------------------------------------------------------------------------
console.log('record counts (statics / ships / bits): ' + FILES.map((f) => f + ' ' + (COUNTS[f] ? COUNTS[f].statics + '/' + COUNTS[f].ships + '/' + COUNTS[f].bits : '?')).join(', '));
for (const n of notes) console.log('NOTE ' + n);
if (shownFails > 60) console.log('... ' + (shownFails - 60) + ' more failures not shown');
console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
