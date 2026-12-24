// tools/craft_keys.js — more keys for tools/model_soft.js and tools/model_stage.js: fighters and craft of a world by set and type.
//   node tools/model_soft.js OUT.png "EARTH/16 EARTH/16+ EARTH/113" "180,60,0;0,10,0" --noground --use tools/craft_keys.js
//   + = a friend. EARTH/16#wingL: one part of it (hull wingL wingR tail nose), EARTH/80#nose: the same five of satellites and vehicles; 32#2: section 2 of a warship
'use strict';
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..');
module.exports = function (c, load) {
  for (const f of fs.readdirSync(path.join(ROOT, 'demo/data')).filter((f) => /^graphics_/.test(f))) load('demo/data/' + f);
  for (const f of ['models_bigships', 'ship_model', 'craft_kit', 'models_fighters', 'models_craft']) if (fs.existsSync(path.join(ROOT, 'demo/js/sf_' + f + '.js'))) load('demo/js/sf_' + f + '.js');
  const SF = c.SF, rec = (k) => { const [set, t] = k.split('/'), g = c.SF_GFXDATA[set]; return g && g.ships[t]; };
  SF.buildingModels.CRAFTKEY = (k) => {
    const [name, part] = k.split('#'), side = /\+$/.test(name) ? 1 : 0, r = rec(name.replace('+', '')), t = +/\d+/.exec(name.split('/')[1])[0];
    if (t >= 16 && t < 20) return SF.buildFighterParts(r, side, { torn: !!part })[part || 'whole'];
    if (SF.craftDesign(r)) return SF.buildCraftParts(r, side, { torn: !!part })[part || 'whole'];
    const o = SF.buildBigShip(r, side); return part ? o.parts[+part] : o.whole;
  };
  SF.MODELS = new Proxy(SF.MODELS, { get: (o, k) => o[k] || (typeof k === 'string' && /^[A-Z0-9]+\/\d+/.test(k) && rec(k.replace(/\+?(#.*)?$/, '')) ? { parts: [{ build: 'CRAFTKEY', args: [k] }] } : undefined) });
};
