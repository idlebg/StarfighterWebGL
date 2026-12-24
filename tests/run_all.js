// node tests/run_all.js — runs every tests/*_test.js in its own node process (cwd = repo root) plus the self-tests of the Python reference
// programs (tools/rack_sim.py, dent_sim.py, destr_sim.py, combat_sim.py, flight_sim.py, fighter_sim.py, space_sim.py), a few at a time, and prints one total.
// A test file counts as failed when it exits non-zero, crashes, or prints no "N passed, M failed[, K skipped]" line.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawn, spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const SUMMARY = /^\s*(\d+) passed, (\d+) failed(?:, (\d+) skipped)?\s*$/;
const AT_ONCE = Math.max(2, Math.min(10, os.cpus().length >> 2));      // some tests start workers of their own
const TIMEOUT = 15 * 60 * 1000;

let P = 0, F = 0, S = 0, units = 0, broken = 0;
const pad = (s, n) => (s + ' '.repeat(n)).slice(0, Math.max(n, s.length));

function run(cmd, args) {                   // -> { status, stdout, stderr, error, secs }
  return new Promise((resolve) => {
    const t0 = Date.now(), out = [], err = [];
    const done = (status, error) => resolve({
      status, error, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8'),
      secs: ((Date.now() - t0) / 1000).toFixed(1) + ' s',
    });
    const c = spawn(cmd, args, { cwd: ROOT, timeout: TIMEOUT });
    c.stdout.on('data', (d) => out.push(d)); c.stderr.on('data', (d) => err.push(d));
    c.on('error', (e) => done(null, e)); c.on('close', (code) => done(code, null));
  });
}

// ---- node test files ----
function nodeResult(f, r) {
  const lines = r.stdout.split(/\r?\n/);
  let m = null;
  for (let i = lines.length - 1; i >= 0 && !m; i--) m = SUMMARY.exec(lines[i]);
  if (!m || r.status !== 0 || r.error) {
    const why = r.error ? r.error.message : !m ? 'no summary line' : 'exit ' + r.status;
    const p = m ? +m[1] : 0, fl = m ? Math.max(+m[2], 1) : 1;
    P += p; F += fl; S += m && m[3] ? +m[3] : 0; broken++;
    console.log(pad(f, 24) + ' FAILED (' + why + (m ? '; ' + m[0].trim() : '') + ')  ' + r.secs);
    const tail = lines.filter((l) => /^FAIL/.test(l)).slice(0, 20);
    const err = r.stderr.trim().split(/\r?\n/).filter(Boolean).slice(0, 6);   // message + top of the stack
    for (const l of (tail.length ? tail : lines.filter(Boolean).slice(-8))) console.log('    ' + l);
    if (r.status !== 0 && err.length && err[0]) for (const l of err) console.log('    ! ' + l);
    return;
  }
  const s = m[3] ? +m[3] : 0;
  P += +m[1]; F += +m[2]; S += s;
  const skipLine = s ? lines.find((l) => /^SKIP/.test(l)) : null;
  console.log(pad(f, 24) + ' ' + m[0].trim() + '  ' + r.secs + (skipLine ? '   (' + skipLine + ')' : ''));
}

// ---- python oracles (1 pass / fail each) ----
function findPython() {
  for (const [cmd, pre] of [['python', []], ['py', ['-3']], ['python3', []]]) {
    const r = spawnSync(cmd, pre.concat(['-c', 'import sys; print(sys.version_info[0])']), { encoding: 'utf8' });
    if (!r.error && r.status === 0 && /3/.test(r.stdout || '')) return [cmd, pre];
  }
  return null;
}
function pythonResult(tool, r) {
  const label = pad(path.basename(tool), 24);
  if (!r) { S++; console.log(label + ' skipped (python 3 not found on PATH)'); return; }
  const out = (r.stdout + r.stderr).trim().split(/\r?\n/);
  if (r.status === 3 && /^SKIP/.test(out[out.length - 1])) { S++; console.log(label + ' skipped   (' + out[out.length - 1] + ')'); return; }
  if (r.status === 0 && !r.error) { P++; console.log(label + ' self-tests passed: ' + out[out.length - 1] + '  ' + r.secs); return; }
  F++; broken++;
  console.log(label + ' self-tests FAILED (' + (r.error ? r.error.message : 'exit ' + r.status) + ')  ' + r.secs);
  for (const l of out.slice(-10)) console.log('    ' + l);
}

// ---- the list
const PY_TOOLS = [['tools/rack_sim.py'], ['tools/dent_sim.py'], ['tools/destr_sim.py'], ['tools/combat_sim.py'], ['tools/flight_sim.py'], ['tools/fighter_sim.py'], ['tools/space_sim.py']];

(async () => {
  const t0 = Date.now(), py = findPython();
  const jobs = fs.readdirSync(__dirname).filter((f) => /_test\.js$/.test(f)).sort()
    .map((f) => ({ name: f, go: () => run(process.execPath, [path.join('tests', f)]), show: (r) => nodeResult(f, r) }))
    .concat(PY_TOOLS.map(([tool, ...args]) => ({ name: tool, go: () => (py ? run(py[0], py[1].concat([tool], args)) : null), show: (r) => pythonResult(tool, r) })));
  units = jobs.length;
  // the long ones start first, so that nothing is waited for at the end; the lines are printed in the order of the names
  const LONG = ['tools/fighter_sim.py'].concat(['battle', 'ship', 'observer', 'art', 'dogfight', 'flight_baseline', 'flight_oracle', 'combat', 'missions_play'].map((n) => n + '_test.js')), queue = jobs.slice();
  for (const j of jobs) j.rank = LONG.indexOf(j.name) < 0 ? 99 : LONG.indexOf(j.name); queue.sort((a, b) => a.rank - b.rank);
  let started = 0, shown = 0;
  const lane = async () => {
    while (started < jobs.length) {
      const j = queue[started++];
      j.result = await j.go(); j.done = true;
      while (shown < jobs.length && jobs[shown].done) { jobs[shown].show(jobs[shown].result); shown++; }    // in order
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, lane));
  console.log('TOTAL: ' + P + ' passed, ' + F + ' failed, ' + S + ' skipped (' + units + ' files, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
  process.exit(F || broken ? 1 : 0);
})();
