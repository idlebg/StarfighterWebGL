// tests/original.js — the original's own files, for the tests that compare with them. They are not part of this repository. With them there is more to check;
// without them such a test skips that part and says how to get them:
//   git clone https://github.com/trapexit/3do-star-fighter source/3do-star-fighter
//   python tools/mkfinal.py source/3do-star-fighter source/final_code
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), DATA = path.join(ROOT, 'source', '3do-star-fighter', 'SF_Resources'), CODE = path.join(ROOT, 'source', 'final_code');
const data = fs.existsSync(path.join(DATA, 'Missions', 'Maps')), code = fs.existsSync(path.join(CODE, 'Graphics_Set.h'));
const HOW = 'SKIP the original\'s files are not here (git clone https://github.com/trapexit/3do-star-fighter source/3do-star-fighter, then python tools/mkfinal.py source/3do-star-fighter source/final_code)';
// the bytes of a map: name is PLANET_VARIANT (tools/export_maps.py), file H_MAP, P_MAP or S_MAP. Without the original's files the converted ones of demo/maps, which world_test.js compares with them
function map(name, file) {
  const i = name.indexOf('_'); if (data) return fs.readFileSync(path.join(DATA, 'Missions', 'Maps', name.slice(0, i), name.slice(i + 1), file));
  const w = { SF_MAPS: {} }; new Function('window', fs.readFileSync(path.join(ROOT, 'demo', 'maps', name + '.js'), 'utf8'))(w); return Buffer.from(w.SF_MAPS[name][file], 'base64');
}
module.exports = { DATA, CODE, data, code, HOW, map };
