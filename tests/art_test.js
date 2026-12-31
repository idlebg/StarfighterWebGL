// node tests/art_test.js — M1.5 art checks that need no WebGL: burn map (heat, cooling, scorch, texture bytes),
// MeshBuilder -> three geometry split, fighter scale vs the M1 ship size, wrap-periodic shader UV frequencies.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const ctx = { console, Buffer, Math, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float32Array, Promise, performance };
ctx.globalThis = ctx; ctx.window = ctx; ctx.self = ctx;
vm.createContext(ctx);
const load = (rel) => vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel });
load('demo/vendor/three.min.js');
for (const f of ['sf_core.js', 'sf_ag.js', 'sf_meshbuilder.js', 'sf_model_mats.js', 'sf_kit.js', 'sf_terrain_shader.js', 'sf_models_ship.js', 'sf_models_buildings.js', 'sf_models_earth.js', 'sf_models_sets.js', 'sf_models_sea.js', 'sf_models_city.js', 'sf_models_worldkit.js', 'sf_models_ice.js', 'sf_models_chem.js', 'sf_models_warrior.js', 'sf_models_death.js', 'sf_ship_model.js', 'sf_craft_kit.js', 'sf_models_fighters.js', 'sf_models_bigships.js', 'sf_models_mother.js', 'sf_models_cruisers.js', 'sf_models_craft.js']) load('demo/js/' + f);
const SF = ctx.SF, THREE = ctx.THREE;

let fails = 0, passes = 0;
function ok(cond, what) { if (cond) passes++; else { fails++; console.log('FAIL', what); } }

// ---- burn map ----
{
  const B = SF.burn;
  B.reset();
  const c = B.cell(10, 250);
  ok(c === ((250 << 8) | 10) && B.cell(266, -6) === c, 'cell index = (y << 8) | x, wrapping');
  B.addHeat(c, 7);                                   // a level-7 laser dig
  ok(Math.abs(B.heat[c] - 7 * 0.075) < 1e-6 && B.active.has(c), 'addHeat: heat per dug step');
  ok(B.data[c * 4] === Math.round(B.heat[c] * 255), 'texture R = heat');
  B.addHeat([10, 250], 20);
  ok(B.heat[c] === 1, 'heat clamps at 1 (mega bomb)');
  let prev = B.heat[c], cooled = true, sc0 = B.scorch[c];
  for (let t = 0; t < 25; t++) { B.tick(); if (B.heat[c] >= prev) cooled = false; prev = B.heat[c]; }
  ok(cooled && B.heat[c] < 1 && B.heat[c] > 0.5, 'heat cools every tick (' + B.heat[c].toFixed(3) + ' after 1 s)');
  ok(B.scorch[c] > sc0 && B.data[c * 4 + 1] === Math.round(B.scorch[c] * 255), 'cooling chars the cell: texture G = scorch');
  for (let t = 0; t < 2000 && B.active.size; t++) B.tick();
  ok(B.heat[c] === 0 && !B.active.has(c) && B.scorch[c] > 0.5, 'heat runs out, scorch stays (' + B.scorch[c].toFixed(2) + ')');
  B.addScorch(B.cell(0, 0), 2);
  ok(B.scorch[0] === 1, 'addScorch clamps at 1');
  B.reset();
  ok(B.heat.every((v) => v === 0) && B.data[3] === 255 && B.data[0] === 0, 'reset clears heat/scorch, alpha 255');
  ok(B.tex && B.tex.image.width === 256 && B.tex.wrapS === THREE.RepeatWrapping, 'burn texture 256x256, repeat (wraps with the world)');
}

// ---- MeshBuilder -> BufferGeometry ----
{
  const mb = new SF.MeshBuilder();
  mb.setMaterial(1, 1, 1, 1, 0, 0.5, 0, 3).addBox(2, 2, 2);
  mb.setMaterial(0.5, 0.8, 1, 0.7, 0, 0.1, 1, 2).push().translate(0, 3, 0).addPyramid(2, 2, 2).pop();
  const g = mb.toGeometry(0.5);
  ok(g.opaque && g.opaque.index.count === 36 && g.opaque.attributes.position.count === 24, 'opaque part: the box (12 tris)');
  ok(g.translucent && g.translucent.index.count === 18, 'translucent part: the pyramid (alpha 0.7, 6 tris)');
  const bb = g.translucent.boundingBox;
  ok(Math.abs(bb.max.y - 2.5) < 1e-6 && Math.abs(bb.min.y - 1.5) < 1e-6, 'scale and transform stack applied');
  ok(g.opaque.attributes.aMat.itemSize === 4 && g.opaque.attributes.aMat.getW(0) === 3, 'aMat carries texId');
}

// ---- winding: every triangle faces where its vertex normals point (three culls back faces) ----
{
  const inverted = (mb) => {
    const V = mb.verts, I = mb.indices; let n = 0;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 16, b = I[t + 1] * 16, c = I[t + 2] * 16;
      const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2];
      const vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
      const d = (uy * vz - uz * vy) * (V[a + 3] + V[b + 3] + V[c + 3]) + (uz * vx - ux * vz) * (V[a + 4] + V[b + 4] + V[c + 4])
              + (ux * vy - uy * vx) * (V[a + 5] + V[b + 5] + V[c + 5]);
      if (d < -1e-9) n++;
    }
    return n;
  };
  const prim = (f) => { const mb = new SF.MeshBuilder(); f(mb); return inverted(mb); };
  const bad = {
    cylinderY: prim(m => m.addCylinder(1, 0.5, 2, 12, 'Y')), cylinderZ: prim(m => m.addCylinder(1, 0.5, 2, 12, 'Z')),
    cone: prim(m => m.addCylinder(1, 0.001, 2, 12, 'Y')), sphere: prim(m => m.addSphere(1, 8, 12)),
    torus: prim(m => m.addTorus(1, 0.2, 16, 8)), box: prim(m => m.addBox(1, 2, 3)), pyramid: prim(m => m.addPyramid(2, 2, 2)),
    fighter: inverted(SF.shipModels.buildFighterMesh()), exhaust: inverted(SF.shipModels.buildExhaustConeMesh()),
  };
  for (const [k, def] of Object.entries(SF.MODELS)) for (const p of def.parts) bad[k + ':' + p.build] = inverted(SF.buildingModels[p.build](...(p.args || [])));
  const wrong = Object.entries(bad).filter(([, n]) => n !== 0);
  ok(wrong.length === 0, 'no inward-wound triangles in MeshBuilder primitives, fighter, buildings ' + JSON.stringify(wrong));
}

// ---- T-022 / T-009 (C30): every model of every set stands on that set's own decoded collision boxes (what you see
// is what a laser hits): footprint and height within a margin (antennas, gun barrels, porches stick out a little),
// nothing much smaller. Earth land (EL_*) and the sets of sf_models_sets.js (ES_*, CM_*, TH_*, DS_*). ----
{
  const P24 = 16777216, off = [], seen = {};
  for (const set of ['EARTH', 'EARTH2', 'CHEMICAL', 'WARRIOR', 'DEATH', 'ICE']) {
    const data = set === 'ICE' ? 'EARTH' : set;         // (the ICE file is a byte copy of EARTH: its ids and boxes)
    load('demo/data/graphics_' + data + '.js');
    const st = ctx.SF_GFXDATA[data].statics; seen[set] = 0;
    SF.SET_MODEL[set].forEach((base, id) => { for (const key of (base && (SF.MODEL_VARIANTS || {})[base]) || [base]) {      // (a kind with several models: each of them)
      const rec = st[id]; if (!key || !rec || !rec.boxes.length) continue;
      ok(!!SF.MODELS[key], set + ' ' + id + ' has a model (' + key + ')'); if (!SF.MODELS[key]) continue; seen[set]++;
      const b = new THREE.Box3(), box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (const p of SF.MODELS[key].parts) { const g = SF.buildingModels[p.build](...(p.args || [])).toGeometry(SF.MODEL_SCALE); for (const q of [g.opaque, g.translucent]) if (q) b.union(q.boundingBox); }
      for (const r of rec.boxes) for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], r[4 + k] / P24, r[7 + k] / P24); box[k + 3] = Math.max(box[k + 3], r[4 + k] / P24, r[7 + k] / P24); }
      // scene X = -x, Z = y, Y = z, 8 units a cell
      const m = [-b.max.x / 8, b.min.z / 8, 0, -b.min.x / 8, b.max.z / 8, b.max.y / 8], wreck = SF.MODELS[key].wreck;
      const side = Math.max(box[0] - m[0], box[1] - m[1], m[3] - box[3], m[4] - box[4]), short = Math.max(m[0] - box[0], m[1] - box[1], box[3] - m[3], box[4] - m[4]);
      if (side > (wreck ? 1.0 : 0.62) || (!wreck && short > 0.22) || m[5] - box[5] > 1.15 || box[5] - m[5] > (wreck ? 0.6 : 0.25)) off.push(set + ' ' + id + ' ' + key + ' side ' + side.toFixed(2) + ' short ' + short.toFixed(2) + ' top ' + (m[5] - box[5]).toFixed(2));
    } });
    // every id that the set's maps use has a model or a deliberate null (massing from its own boxes)
    const missing = Object.keys(st).filter((id) => +id > 0 && +id < 60 && st[id].boxes.length && SF.SET_MODEL[set][id] === undefined);
    ok(missing.length === 0, set + ': every object id has a model entry ' + JSON.stringify(missing));
  }
  ok(off.length === 0, 'models stand on their set\'s decoded collision boxes ' + JSON.stringify(off));
  ok(SF.SET_MODEL.ICE.length === SF.EL_MODEL.length && SF.SET_MODEL.PLASTIC === SF.SET_MODEL.DEATH, 'ICE has a model for every EL_* id, PLASTIC uses DS_* (byte copies of EARTH, DEATH)');
}

// ---- object names per set = Graphics_Set.h (when the original source is present) ----
{
  const f = path.join(ROOT, 'source/final_code/Graphics_Set.h');
  if (fs.existsSync(f)) {
    const src = fs.readFileSync(f, 'latin1'), bad = [];
    for (const [set, pre] of [['EARTH', 'EL'], ['EARTH2', 'ES'], ['CHEMICAL', 'CM'], ['WARRIOR', 'TH'], ['SPACE', 'SP'], ['DEATH', 'DS']]) {
      const names = SF.SET_NAMES[set];
      for (let id = 1; id < names.length; id++) if (!new RegExp('#define\\s+' + pre + '_' + names[id] + '\\s+' + id + '\\b').test(src)) bad.push(set + ' ' + id + ' ' + names[id]);
    }
    ok(bad.length === 0, 'object names per set match Graphics_Set.h ' + JSON.stringify(bad));
  } else console.log('  (source/ absent: name tables not checked)');
}

// ---- fighter scale: the original's (mesh of ships record 0: 0.2804 cells long, nose 0.187, wing guns at 0.140) ----
{
  const g = SF.shipModels.buildFighterMesh().toGeometry(SF.SHIP_MODEL_SCALE()).opaque;
  g.computeBoundingBox();
  const len = (g.boundingBox.max.z - g.boundingBox.min.z) / SF.CELL;
  ok(Math.abs(len - 0.2804) < 0.002, 'fighter is 0.28 cells long like the original (' + len.toFixed(4) + ')');
  ok(Math.abs(-g.boundingBox.min.z / SF.CELL - 0.1869) < 0.002, 'nose reaches as far as the original\'s');
  ok(Math.abs(SF.shipModels.HARDPOINTS.RIGHT_LASER[0] * SF.SHIP_MODEL_SCALE() / SF.CELL - 0.1398) < 0.002, 'wing guns sit on the record\'s gun mounts');
  ok(g.boundingBox.min.z < 0 && Math.abs(g.boundingBox.min.z) > g.boundingBox.max.z, 'nose points to -Z');
}

// ---- every world-space UV / wave frequency in the ported shaders repeats once per wrap tile ----
{
  const src = ['terrain_shader', 'lowland'].map((f) => fs.readFileSync(path.join(ROOT, 'demo/js/sf_' + f + '.js'), 'utf8')).join('\n');
  const bare = src.match(/(?:vWorldPos|pos|p)\.(?:xz|zy|xy|x|y|z)\s*\*\s*[0-9.]+\b/g) || [];
  ok(bare.length === 0, 'no raw world-space frequencies left in terrain/water shaders ' + JSON.stringify(bare));
  ok(256 * SF.CELL === 2048, 'wrap tile = 2048 scene units (KU/KW assume it)');
}

// ---- look 3 (2026-12-20): the dark lines' two causes stay fixed; grades; per-planet look fields ----
{
  load('demo/js/sf_sky.js'); load('demo/js/sf_light.js'); load('demo/js/sf_gfx.js'); load('demo/js/sf_post.js');
  const read = (f) => fs.readFileSync(path.join(ROOT, 'demo/js/' + f), 'utf8');
  const post = read('sf_post.js'), ao = post.slice(post.indexOf('const AO_FS'), post.indexOf('const HAZE_FS')), ts = read('sf_terrain_shader.js') + read('sf_ground.js') + read('sf_lowland.js'), gs = read('sf_gfx.js'), ls = read('sf_light.js');
  ok(ao.length > 400 && /vec3 P = texelPos\(c\)/.test(ao) && !/viewPos\(/.test(ao) && !/texture\(uDepth/.test(ao),
    'the AO pass reads whole depth texels only (a uv lookup between two depth rows drew dark rows on far flat ground, C47)');
  ok(/texelFetch\(uDepth, clamp\(t, ivec2\(0\), textureSize\(uDepth, 0\) - 1\), 0\)/.test(post), 'texelPos clamps the texel, keeps the place (no zero-length neighbours at the screen edge)');
  ok(/uniform vec4 uWaterPl/.test(post) && (post.match(/onWater\(p\.xyz \/ p\.w\)/g) || []).length === 2 && /dep\.uWaterPl\.value\.set\(e\[4\], e\[5\], e\[6\], wet \? up : 0\)/.test(post),
    'depth readers lift sea-bed depths onto the water plane (AO, haze and motion blur see the sea as a surface)');
  ok(/pe < uPatchR - min\(fwidth\(pe\) \* 1\.5, 4\.0\)/.test(ts), 'the coarse terrain overlaps the close-up patch by a pixel and a half (no sky through the patch edge under MSAA)');
  ok(/mod\(floor\(gq\), 18432\.0\)/.test(ts) && /dot\(wp\.xz, k1\) \* KW/.test(ts), 'sparkle grains and the swell repeat once per wrap tile (C31)');
  ok(/if \(uCloudAmt > 0\.02 && v > 0\.0\)/.test(ls), 'cloud shadows follow the sky\'s cloud cover (none under a cloudless sky)');
  const G = SF.GRADES, C = G && G.classic;
  // No violet filter over every world. The classic grade therefore has no tint of
  // its own any more (it had 0.955, 0.965, 1.1 in the shade); what colour a world has comes from its row in SF.SKY_LOOK
  ok(C && C.ex === 1.35 && C.tone === 2 && C.lo.join() === '1,1,1' && C.hi.join() === '1,1,1' && G.natural.lo.join() === '1,1,1', 'the classic and natural grades tint nothing; the curve keeps the hue');
  ok(G && ['classic', 'natural', 'cinematic'].every((k) => G[k] && ['ex', 'sat', 'vig', 's', 'tone'].every((f) => typeof G[k][f] === 'number') && G[k].lo.length === 3 && G[k].hi.length === 3) && G.cinematic.tone === 1,
    'three grades, each complete; cinematic uses the AgX curve');
  const PG = SF.PLANET_GROUND, names = Object.keys(PG);
  ok(names.length >= 8 && names.every((k) => typeof PG[k].rockAt === 'number' && typeof PG[k].glint === 'number'), 'every planet has rockAt and glint');
  ok(PG.EARTH.rockAt === 0 && PG.EARTH.glint === 0 && PG.EARTH2.rockAt === 0 && PG.WARRIOR.glint === 0, 'Earth and Warrior keep cliffs and no sparkle as before');
  ok(PG.ICE.rockAt > 0.1 && PG.ICE.glint === 1, 'Ice: snow lies on the slopes and sparkles');
  const L = SF.lookFor('ICE', null); ok(L.rockAt === PG.ICE.rockAt && L.sky === 'Ice' && L.sun1[0] < 4, 'lookFor carries the ground fields under the planet\'s sky');
  // second pass (Chemical, Darkworld, Plastic): heat ramp, far gloss, light strips and deck lamps per planet
  const v3 = (a) => Array.isArray(a) && a.length === 3 && a.every((x) => typeof x === 'number');
  ok(names.every((k) => v3(PG[k].hot0) && v3(PG[k].hot1) && v3(PG[k].hot2) && v3(PG[k].lava) && v3(PG[k].neon) && typeof PG[k].farRough === 'number' && typeof PG[k].deckLit === 'number'), 'every planet has a heat ramp, lava light, neon, farRough and deckLit');
  ok(PG.EARTH.hot0.join() === '0.75,0.03,0' && PG.EARTH.hot1.join() === '4.6,0.72,0.035' && PG.EARTH.hot2.join() === '9.5,3.9,0.55' && PG.EARTH.lava.join() === '1,0.24,0.035' && PG.EARTH.farRough === 0 && PG.EARTH.deckLit === 0 && PG.EARTH.neon.join() === '0,0,0',
    'Earth keeps the lava colours of looks 1 and 2, paint that does not glow and no deck lamps');
  ok(PG.WARRIOR.hot1.join() === PG.EARTH.hot1.join() && PG.EARTH2.lava.join() === PG.EARTH.lava.join(), 'Earth sea and Warrior dig like Earth');
  ok(PG.ICE.hot1[2] > PG.ICE.hot1[0] && PG.PLASTIC.hot1[1] > PG.PLASTIC.hot1[0] && PG.CHEMICAL.hot2[1] > PG.CHEMICAL.hot2[0], 'Ice digs blue, Plastic green, Chemical acid yellow');
  ok(PG.DEATH.deckLit === 1 && PG.DEATH.neon[2] > 1 && PG.PLASTIC.neon[1] > 0.5 && PG.PLASTIC.neon[1] > PG.PLASTIC.neon[0] && PG.PLASTIC.farRough > 0.1 && PG.SPACE === PG.DEATH, 'Darkworld: deck lamps and cyan strips; Plastic: green strips and a far sheen');
  ok(/vec2 t = floor\(w \/ 64\.0\), m = mod\(t, 32\.0\); float r = hash12\(m \+ 7\.0\)/.test(ts) && /vec2 q = w \/ 256\.0 \+ 0\.25/.test(ts), 'the plates and channels of the deck, with their lamps, sit on a grid that repeats once per wrap tile (C31)');
  ok(/emis = mix\(uHot0, uHot1,/.test(ts) && /return uLavaCol \*/.test(ls) && !/vec3\(4\.6, 0\.72, 0\.035\)/.test(ts), 'the heat ramp and the lava light come from the planet, not from constants in the shader');
  const main = read('sf_main.js'); for (const sc of ['look-chem-low', 'look-death-deck', 'look-death-high', 'look-plastic-low', 'look-plastic-high']) ok(main.includes("'" + sc + "': { map:"), 'bench scene ' + sc);
  for (const sc of ['look-sea-low', 'look-towers', 'look-snow']) ok(main.includes("'" + sc + "': { map:"), 'bench scene ' + sc);
  ok(/grade: 'classic'/.test(read('sf_options.js')) && /setGrade\(app\.scripted && !app\.gradeQ \? 'classic'/.test(main), 'the grade is an option (default classic); scripted scenes stay classic');
}

// ---- the fighters (3a, craft): every ships record 16..19 of every planet gets a design for each side that fills its collision box (what you see is what a laser hits), wound outward, nozzles
// and barrels on the record's points, few enough triangles at each level to draw 25 of them; the five parts of the wreck are the whole ship; no two kinds of one world look alike
{
  load('demo/data/graphics_SPACE.js');
  const G = ctx.SF_GFXDATA, bad = [], seen = new Set(), alike = [], N = 48; let n = 0, most = [0, 0, 0, 0];
  const inward = (mb) => { const V = mb.verts, I = mb.indices; let k = 0; for (let q = 0; q < I.length; q += 3) {
    const [x, y, z] = [I[q] * 16, I[q + 1] * 16, I[q + 2] * 16], u = [0, 1, 2].map((k) => V[y + k] - V[x + k]), w = [0, 1, 2].map((k) => V[z + k] - V[x + k]), M = [0, 1, 2].map((k) => V[x + 3 + k] + V[y + 3 + k] + V[z + 3 + k]);
    if ((u[1] * w[2] - u[2] * w[1]) * M[0] + (u[2] * w[0] - u[0] * w[2]) * M[1] + (u[0] * w[1] - u[1] * w[0]) * M[2] < -1e-6) k++; } return k; };
  // the outline seen along one axis, box on box, N x N
  const outline = (mb, a, b) => { const g = new Uint8Array(N * N), V = mb.verts, I = mb.indices, lo = [1e9, 1e9], hi = [-1e9, -1e9]; for (let i = 0; i < V.length; i += 16) [a, b].forEach((q, k) => { lo[k] = Math.min(lo[k], V[i + q]); hi[k] = Math.max(hi[k], V[i + q]); });
    const P = (i) => [a, b].map((q, k) => (V[i * 16 + q] - lo[k]) / (hi[k] - lo[k]) * N); for (let t = 0; t < I.length; t += 3) { const [p, q, r] = [P(I[t]), P(I[t + 1]), P(I[t + 2])], D = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]); if (Math.abs(D) < 1e-9) continue;
      for (let y = Math.max(0, Math.floor(Math.min(p[1], q[1], r[1]))); y <= Math.min(N - 1, Math.max(p[1], q[1], r[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(p[0], q[0], r[0]))); x <= Math.min(N - 1, Math.max(p[0], q[0], r[0])); x++) {
        const u = x + 0.5, v = y + 0.5, w1 = ((q[0] - u) * (r[1] - v) - (r[0] - u) * (q[1] - v)) / D, w2 = ((r[0] - u) * (p[1] - v) - (p[0] - u) * (r[1] - v)) / D; if (w1 >= 0 && w2 >= 0 && w1 + w2 <= 1) g[y * N + x] = 1; } } return g; };
  const same = (p, q) => { let a = 0, o = 0; for (let i = 0; i < p.length; i++) { a += p[i] & q[i]; o += p[i] | q[i]; } return a / o; };
  for (const set of Object.keys(G)) {
    const kinds = [];
    for (const t of ['16', '17', '18', '19']) for (const side of [0, 1]) {
      const r = G[set].ships[t]; if (!r || !r.boxes.length) continue; n++;
      const o = SF.buildFighterParts(r, side), V = o.whole.verts, I = o.whole.indices, b = o.shape.c, id = set + ':' + t + ' ' + o.design, lo = [9, 9, 9], hi = [-9, -9, -9]; if (!side) seen.add(o.design);
      for (let i = 0; i < V.length; i += 16) { for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], V[i + a] / 16); hi[a] = Math.max(hi[a], V[i + a] / 16); } if (V[i + 15] === 3) bad.push(id + ': plating of the buildings'); if (!V.slice(i, i + 16).every((v) => v === v)) bad.push(id + ' NaN'); }
      [[lo[0], b.x0], [hi[0], b.x1], [lo[1], b.z0], [hi[1], b.z1], [lo[2], b.y0], [hi[2], b.y1]].forEach(([m, c], k) => { if (Math.abs(m - c) > 0.016) bad.push(id + ' side ' + k + ': ' + m.toFixed(3) + ' box ' + c.toFixed(3)); });
      const inv = inward(o.whole); if (inv) bad.push(id + ' ' + inv + ' triangles wound inward');
      const parts = SF.FIGHTER_PARTS.map((k) => o[k].indices.length); if (parts.reduce((a, q) => a + q, 0) !== I.length || parts.some((q) => q < 60)) bad.push(id + ' parts ' + parts);
      if (!o.gear.indices.length || o.hinges.length > 12 || !o.hinges.length) bad.push(id + ' gear, hinges');
      if (o.fit.some((f) => isFinite(f) && Math.abs(f - 1) > 0.05)) bad.push(id + ' drawn beside its box: ' + o.fit.map((f) => f.toFixed(2)));      // (it is stretched to fill the box; much of that would move the guns off their points)
      for (const l of [1, 2, 3]) { const T = (l === 1 ? I : SF.atLevel(l, () => SF.buildFighterParts(r, side)).whole.indices).length / 3; most[l] = Math.max(most[l], T); }
      kinds.push({ id: o.design + t, side, top: outline(o.whole, 0, 2), back: outline(o.whole, 0, 1) });
    }
    for (let i = 0; i < kinds.length; i++) for (let j = i + 1; j < kinds.length; j++) { const p = kinds[i], q = kinds[j]; if (p.side && q.side) continue; const a = same(p.top, q.top), b = same(p.back, q.back); if (Math.min(a, b) > 0.66) alike.push(set + ' ' + p.id + ' ' + q.id + ' ' + a.toFixed(2) + ' ' + b.toFixed(2)); }
  }
  ok(n >= 48 && bad.length === 0, 'fighter models of both sides fill their collision boxes, wound outward, parts complete (' + n + ') ' + JSON.stringify(bad.slice(0, 6)));
  ok(seen.size === 11, 'eleven enemy designs over the planets: ' + [...seen].join(' '));
  ok(alike.length === 0, 'in every world each kind has an outline of its own, from above or from behind, and none looks like a friend ' + JSON.stringify(alike));
  ok(most[1] <= 3100 && most[2] <= 1050 && most[3] <= 560, 'triangles of a fighter, HIGH close, middle, far: ' + most.slice(1));
  const main = fs.readFileSync(path.join(ROOT, 'demo/js/sf_main.js'), 'utf8');
  for (const sc of ['', '-rear', '-top', '-damage', '-wreck', '-far', '-taxi', '-takeoff', '-deck']) ok(main.includes("'look-fighters" + sc + "': { map:"), 'bench scene look-fighters' + sc);
}

// ---- friends and enemies: a friend is pale with blue lamps, whatever it flies; an enemy dark or warm with red ones; the view asks the entry's side every frame
{
  const G = ctx.SF_GFXDATA, bad = []; let n = 0;
  for (const set of Object.keys(G)) for (const t of ['16', '17', '18', '19']) for (const side of [0, 1]) {
    const r = G[set].ships[t]; if (!r || !r.boxes.length) continue; n++; const o = SF.buildFighterParts(r, side), V = o.whole.verts, I = o.whole.indices, id = set + ':' + t + (side ? '+' : ''); let lit = 0, wrong = 0, pale = 0, hull = 0;
    for (let q = 0; q < I.length; q += 3) {
      const [x, y, z] = [I[q] * 16, I[q + 1] * 16, I[q + 2] * 16], R = V[x + 8], B = V[x + 10], u = [0, 1, 2].map((k) => V[y + k] - V[x + k]), w = [0, 1, 2].map((k) => V[z + k] - V[x + k]), area = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]);
      if (V[x + 12] >= 0.35 && Math.max(R, B) > 0.3) { lit++; if (side ? R >= B : R <= B) wrong++; } if (V[x + 15] === 12) { hull += area; if (Math.min(R, V[x + 9], B) > 0.6) pale += area; }
    }
    if (!lit || wrong || (side ? pale < hull * 0.4 : pale > hull * 0.1)) bad.push(id + ' ' + [lit, wrong, (pale / hull).toFixed(2)]);
  }
  ok(n >= 48 && bad.length === 0, 'friends pale with blue lights, enemies dark or warm with red ones (' + n + ') ' + JSON.stringify(bad.slice(0, 5)));
  const L = SF.FIGHTER_LIGHT, view = fs.readFileSync(path.join(ROOT, 'demo/js/sf_fighter_view.js'), 'utf8'), main = fs.readFileSync(path.join(ROOT, 'demo/js/sf_main.js'), 'utf8');
  ok(L[1][2] > 2 * L[1][0] && L[0][0] > 2 * L[0][1] && /side = this\._side\(e\), s = this\._set\(e\.rec, side\)/.test(view), 'flames by side; the view picks the paint from the entry\'s side each frame');
  // the skin of the craft hangs on lines of the shader of all models: every one of them must be there
  const src = fs.readFileSync(path.join(ROOT, 'demo/js/sf_model_shader.js'), 'utf8'), skin = fs.readFileSync(path.join(ROOT, 'demo/js/sf_craft_skin.js'), 'utf8'), anchors = [...skin.matchAll(/^    \[(['"])((?:\\.|(?!\1).)*)\1,/gm)].map((m) => m[2].replace(/\\'/g, "'"));
  ok(anchors.length === 9 && anchors.every((a) => src.includes(a)), 'the ' + anchors.length + ' lines of the model shader that sf_craft_skin.js changes are there ' + JSON.stringify(anchors.filter((a) => !src.includes(a)).map((a) => a.slice(0, 60))));
  for (const sc of ['', '-rear', '-mixed', '-far', '-wreck']) ok(main.includes("'look-wing" + sc + "': { map:"), 'bench scene look-wing' + sc);
}

// ---- battle run: the warships (types 32, 34). Every record of every set has a design of its own (no fallback), on its
// collision boxes, wound outward, for both sides and both levels of detail; engines and turrets on the record's points
{
  load('demo/data/graphics_SPACE.js');
  const G = ctx.SF_GFXDATA, bad = [], seen = new Set(); let n = 0;
  const inverted = (mb) => { const V = mb.verts, I = mb.indices; let k = 0; for (let t = 0; t < I.length; t += 3) {
    const [x, y, z] = [I[t] * 16, I[t + 1] * 16, I[t + 2] * 16], u = [0, 1, 2].map((q) => V[y + q] - V[x + q]), w = [0, 1, 2].map((q) => V[z + q] - V[x + q]), N = [0, 1, 2].map((q) => V[x + 3 + q] + V[y + 3 + q] + V[z + 3 + q]);
    if ((u[1] * w[2] - u[2] * w[1]) * N[0] + (u[2] * w[0] - u[0] * w[2]) * N[1] + (u[0] * w[1] - u[1] * w[0]) * N[2] < -1e-9) k++; } return k; };
  // the cruisers (sf_models_cruisers.js): [triangles at most, ULTRA close, HIGH close, LOW close and HIGH from some 18 cells on, from 40 cells, far away]; the citadel is a town and may have twice that
  const LV = [[0, undefined, 105000], [1, undefined, 19500], [2, 0.3, 6000], [2, undefined, 2800], [3, undefined, 1400]], most = [0, 0, 0, 0, 0], same = (a, b) => { if (a.verts.length !== b.verts.length) return false; for (let i = 0; i < a.verts.length; i++) if (a.verts[i] !== b.verts[i]) return false; return true; };
  for (const set of Object.keys(G)) for (const t of ['32', '34']) {
    const r = G[set].ships[t]; if (!r || !r.boxes.length || (set === 'SPACE' && t === '34')) continue; n++;
    const sh = SF.bigShipShape(r), c = sh.c, first = !seen.has(SF.cruiserDesign(r)); seen.add(SF.cruiserDesign(r)); if (!first) continue;
    for (const side of [0, 1]) LV.forEach(([lod, miss, max], l) => {
      if (l === 0 && (side || !/GALLOWS|CROSSBOW|CITADEL/.test(SF.cruiserDesign(r)))) return;      // (the finest level takes its time: the three heaviest are enough)
      const o = SF.buildCruiser(r, { side, lod, miss }), V = o.whole.verts, tris = o.whole.indices.length / 3, id = set + ':' + t + ' ' + o.design + (side ? ' friend' : ' enemy') + ' level ' + l, lo = [99, 99, 99], hi = [-99, -99, -99];
      for (let i = 0; i < V.length; i += 16) { const p = [-V[i] / 16, V[i + 2] / 16, V[i + 1] / 16]; for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); } }
      let nan = 0; for (let i = 0; i < V.length; i++) if (!(V[i] === V[i])) nan++; if (nan) bad.push(id + ' has NaN');
      // nothing much smaller than its boxes; barrels, fins, masts and dishes may stick out
      const out = [c.x0 - lo[0], hi[0] - c.x1, c.y0 - lo[1], hi[1] - c.y1, c.z0 - lo[2], hi[2] - c.z1];
      out.forEach((v, k) => { if (v < -0.13 || v > (k > 3 ? 1.05 : 0.65)) bad.push(id + ' side ' + k + ': ' + v.toFixed(2)); });
      const inv = inverted(o.whole); if (inv) bad.push(id + ' ' + inv + ' triangles wound inward');
      const big = o.design === 'CITADEL' ? 2 : 1; most[l] = Math.max(most[l], Math.round(tris / big)); if (tris > max * big) bad.push(id + ' ' + tris + ' triangles');
      for (const e of sh.engines) if (!o.engines.some((q) => Math.hypot(-q[0] / 16 - e.x, q[1] / 16 - e.z) < 0.45)) bad.push(id + ' no nozzle at ' + [e.x, e.y, e.z].map((v) => v.toFixed(2)));
      const sum = o.parts.reduce((a, p) => a + p.indices.length, 0); if (sum !== o.whole.indices.length) bad.push(id + ' parts are not the whole');
      if (l === 1) {
        if (!same(o.whole, SF.buildCruiser(r, { side, lod, miss }).whole)) bad.push(id + ' differs from build to build');
        const T = SF.buildCruiser(r, { side, lod, torn: true }), g = new Set(r.boxes.filter((b) => b[0] !== 1).map((b) => b[2])); if (T.parts.filter((p) => p.indices.length).length < (T.loose ? 4 : g.size)) bad.push(id + ' breaks into too few parts'); if (T.parts.some(inverted)) bad.push(id + ' torn parts wound inward');
        if (T.loose !== (g.size === 1)) bad.push(id + ' own parts only where the record has one group'); if (o.turrets.length < 4 || !o.turrets.every((q) => q.r > 1 && q.r < 3.2)) bad.push(id + ' guns');
        for (const p of sh.guns) if (!o.turrets.some((q) => Math.hypot(-q.at[0] / 16 - p.x, q.at[2] / 16 - p.y, q.at[1] / 16 - p.z) < 1.15)) bad.push(id + ' no gun near ' + [p.x, p.y, p.z].map((v) => v.toFixed(2)));
      }
    });
  }
  // satellites (80), missile carrier (112), tank (113): the same rules, tighter; five parts to break into
  const craft = new Set(); let cr = 0;
  for (const set of Object.keys(G)) for (const t of ['80', '112', '113']) {
    const r = G[set].ships[t]; if (!r || !r.boxes.length) continue; cr++; const c = SF.bigShipShape(Object.assign({}, r, { boxes: r.boxes.map((b) => [0].concat(b.slice(1))) })).c;
    for (const side of [0, 1]) for (const lite of [false, true]) {
      const o = SF.buildCraft(r, side, lite), V = o.whole.verts, tris = o.whole.indices.length / 3, id = set + ':' + t + ' ' + o.design + side + (lite ? ' far' : ''), lo = [99, 99, 99], hi = [-99, -99, -99]; craft.add(o.design);
      for (let i = 0; i < V.length; i += 16) { const p = [-V[i] / 16, V[i + 2] / 16, V[i + 1] / 16]; for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); } }
      [c.x0 - lo[0], hi[0] - c.x1, c.y0 - lo[1], hi[1] - c.y1, c.z0 - lo[2], hi[2] - c.z1].forEach((v, k) => { if (!(v > -0.03 && v < (k === 5 ? 0.42 : 0.05))) bad.push(id + ' side ' + k + ': ' + v.toFixed(2)); });
      const inv = inverted(o.whole); if (inv) bad.push(id + ' ' + inv + ' triangles wound inward');
      if (tris > (lite ? 2600 : 6000)) bad.push(id + ' ' + tris + ' triangles'); if (o.parts.filter((p) => p.indices.length > 0).length < 4) bad.push(id + ' parts');
    }
  }
  ok(cr >= 15 && craft.size === 3, 'satellite, missile carrier and tank for every set (' + cr + ' records): ' + [...craft].join(' '));
  ok(n >= 13 && bad.length === 0, 'warships and craft stand on their collision boxes, wound outward, nozzles on the thruster points (' + n + ' records) ' + JSON.stringify(bad.slice(0, 8)));
  ok(seen.size === 11 && !seen.has('HULK'), 'eleven warship designs over the planets: ' + [...seen].join(' '));
  ok(most[1] > 15000, 'cruisers, most triangles at the five levels: ' + most.join(' / '));
  const L = SF.BIGSHIP_LIGHT; ok(L[1][2] > L[1][0] && L[0][0] > 3 * L[0][1], 'engine light: friends blue-white, enemies red-orange');
  const main = fs.readFileSync(path.join(ROOT, 'demo/js/sf_main.js'), 'utf8');
  for (const sc of ['any', 'earth', 'earth2', 'chem', 'warrior', 'death', 'rear', 'far', 'damage', 'wreck']) ok(main.includes("'look-bigship-" + sc + "': { map:"), 'bench scene look-bigship-' + sc);
  for (const sc of ['sat', 'sat-low', 'sat-far', 'sat-wreck', 'car-truck', 'car-tank', 'car-wreck']) ok(main.includes("'look-" + sc + "': { map:"), 'bench scene look-' + sc);
}

console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
