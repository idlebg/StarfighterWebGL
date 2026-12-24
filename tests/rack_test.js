// node tests/rack_test.js — M4: the crystal rack in demo/js/sf_crystals.js against tools/rack_sim.py
// (SF_Bonus.c bonus_addpickup + crystal_awards[]). Fixture: tests/fixtures/rack_fuzz.json
// (python tools/rack_sim.py --make-fixture): the rack_sim self-test cases + 10,000 biased random
// sequences, each replayed with the original 4-crystal bug (fixBug=false) and with the fix (fixBug=true).
//
// JS contract (sf_crystals.js, loadable in a node vm after sf_core.js):
//   SF.CRYSTAL_AWARDS                     21 entries { seq: [4 ids, oldest..newest, 0 = don't care], name }
//   SF.rackAddPickup(slots, id, fixBug)   slots = array of 4 ids (slot 3 = newest), mutated in place;
//                                         returns the recipe index 0..20 or -1
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const FIXTURE = path.join(__dirname, 'fixtures', 'rack_fuzz.json');
const CRYSTALS = path.join(ROOT, 'demo', 'js', 'sf_crystals.js');

function skip(why) {
  console.log('SKIP rack_test (' + why + ')');
  console.log('0 passed, 0 failed, 1 skipped');
  process.exit(0);
}
if (!fs.existsSync(CRYSTALS)) skip('demo/js/sf_crystals.js not written yet');
if (!fs.existsSync(FIXTURE)) skip('no fixture: python tools/rack_sim.py --make-fixture');

const ctx = { console, Buffer, Math, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array,
  Float32Array, Float64Array, Promise };
ctx.globalThis = ctx; ctx.window = undefined;
vm.createContext(ctx);
for (const f of ['demo/js/sf_core.js', 'demo/js/sf_crystals.js'])
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const SF = ctx.SF;
if (typeof SF.rackAddPickup !== 'function') skip('SF.rackAddPickup not implemented yet');

let fails = 0, passes = 0;
function ok(cond, what) { if (cond) passes++; else { fails++; console.log('FAIL', what); } }

const fx = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
const LET = '-RGYBMCOD';
const encAwards = (a) => a.map((i) => (i === -1 ? '.' : (Number.isInteger(i) && i >= 0 && i < 21 ? String.fromCharCode(97 + i) : '?'))).join('');
const encRack = (s) => Array.from(s, (v) => String(v)).join('');
function play(seqStr, fixBug) {
  const slots = [0, 0, 0, 0], aw = [];
  for (const ch of seqStr) aw.push(SF.rackAddPickup(slots, +ch, fixBug));
  return { awards: encAwards(aw), rack: encRack(slots) };
}

// ---- the recipe table ----
{
  const T = SF.CRYSTAL_AWARDS;
  ok(Array.isArray(T) && T.length === 21, 'SF.CRYSTAL_AWARDS has 21 recipes (got ' + (T && T.length) + ')');
  if (Array.isArray(T)) fx.awards.forEach(([seq, name], i) => {
    const got = T[i] && T[i].seq;
    ok(got && got.length === 4 && seq.every((v, k) => got[k] === v),
      'recipe #' + i + ' (' + name + ') seq ' + JSON.stringify(seq) + ' (got ' + JSON.stringify(got) + (T[i] ? ' "' + T[i].name + '"' : '') + ')');
  });
}

// ---- rack_sim.py self-test cases, both modes ----
for (const st of fx.selftests) {
  const a = play(st.seq, false), b = play(st.seq, true);
  const last = st.awards.replace(/\./g, '').slice(-1), lastName = last ? fx.awards[last.charCodeAt(0) - 97][1] : null;
  ok(a.awards === st.awards && a.rack === st.rack && lastName === st.last_award &&
     Array.from(a.rack, (c) => LET[+c]).join('') === st.rack_after,
    'self-test ' + st.seq + ' (original): awards ' + a.awards + ' rack ' + a.rack + ', want ' + st.awards + ' ' + st.rack + ' (' + st.rack_after + ')');
  ok(b.awards === st.awards_fixed && b.rack === st.rack_fixed,
    'self-test ' + st.seq + ' (fixBug): awards ' + b.awards + ' rack ' + b.rack + ', want ' + st.awards_fixed + ' ' + st.rack_fixed);
}

// ---- 10,000 fuzz sequences, both modes ----
for (const fixBug of [false, true]) {
  let bad = 0, first = [];
  for (const e of fx.fuzz) {
    const [seq, aw0, rk0, aw1, rk1] = e.split(' ');
    const wantA = fixBug ? (aw1 === '=' ? aw0 : aw1) : aw0, wantR = fixBug ? (rk1 === '=' ? rk0 : rk1) : rk0;
    const got = play(seq, fixBug);
    if (got.awards !== wantA || got.rack !== wantR) {
      bad++;
      if (first.length < 5) {
        let k = 0; while (k < seq.length && got.awards[k] === wantA[k]) k++;
        first.push('  seq ' + seq + '\n    want ' + wantA + ' rack ' + wantR + '\n    got  ' + got.awards + ' rack ' + got.rack +
          (k < seq.length ? '   (first difference at pickup ' + k + ')' : ''));
      }
    }
  }
  if (bad) console.log(first.join('\n'));
  ok(bad === 0, 'fuzz ' + (fixBug ? 'fixBug' : 'original') + ': ' + fx.fuzz.length + ' sequences, ' + bad + ' differ');
}

// ---- contract details ----
{
  const s = [0, 0, 0, 0];
  const r = SF.rackAddPickup(s, 1, false);
  ok(r === -1 && s.join('') === '0001', 'rackAddPickup mutates slots in place and returns -1 when nothing matches');
}

console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
