// workshop/models/snowman.js — a model of your own in a few lines: three snowmen for the Ice world, on the collision box of its igloo (32 x 32 metres, 24 high).
//   look at it:    node tools/model_soft.js snowmen.png "SNOWMEN:0 SNOWMEN:1 SNOWMEN:2 SNOWMEN:3" "205,12,0" --use workshop/models/snowman.js
//   in the game:   one line in demo/index.html after sf_models_ice.js:   <script src="../workshop/models/snowman.js"></script>
((add) => { if (typeof window === 'undefined') module.exports = (c) => add(c.SF); else add(window.SF); })((SF) => {
  'use strict';
  const COAL = [0.03, 0.03, 0.035], CARROT = [0.95, 0.34, 0.05], WOOL = [0.72, 0.06, 0.05];
  SF.buildingModels.SNOWMEN = () => {
    const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: 'city', seed: 24, age: 0.1 });
    for (const [x, z, s, yaw] of [[-7.5, -4, 1, 0.25], [8, -5, 0.86, -0.2], [2.5, 8.5, 0.55, 0.1]]) k.at(-x, 0, -z, yaw + Math.PI, () => {
      const ball = (y, z, r, m) => k.at(0, y * s, z * s, 0, () => { if (!m) SF.worldKit.SNOW(k); k.ball(0, 0, 0, r * s, 20, m); });
      ball(5.6, 0, 7.4); ball(16.0, 0, 5.1); ball(23.0, 0, 3.5);                             // three balls of snow
      for (const y of [13.4, 16, 18.6]) ball(y, 5.0 - Math.abs(y - 16) * 0.22, 0.5, COAL);    // buttons, and below: eyes
      for (const e of [-1, 1]) k.at(e * 1.2 * s, 0, 0, 0, () => ball(24.0, 3.25, 0.42, COAL));
      k.tube([0, 23 * s, 3.2 * s], [0, 22.7 * s, 6.8 * s], 0.55 * s, 0.06, 9, CARROT);
      for (const a of [-1, 1]) k.tube([a * 4.4 * s, 17 * s, 0], [a * 10.4 * s, 21 * s, 2 * s], 0.34 * s, 0.18 * s, 6, [0.20, 0.13, 0.08]);
      k.on([0, 19.6 * s, 0], '+y', () => k.lathe([[3.3 * s, 0], [4.1 * s, 0.5 * s], [4.0 * s, 1.5 * s], [3.0 * s, 1.9 * s]], { seg: 18, smooth: true }, WOOL));
      k.on([0, 25.6 * s, 0], '+y', () => k.lathe([[0, 0], [3.7 * s, 0], [3.7 * s, 0.45 * s], [2.3 * s, 0.5 * s], [2.2 * s, 4.2 * s], [0, 4.2 * s]], { seg: 18 }, 'dark'));
    });
    return mb;
  };
  SF.MODELS.SNOWMEN = { parts: [{ build: 'SNOWMEN' }] };
  SF.MODEL_VARIANTS.IC_DOME_S.push('SNOWMEN');                                                // one more dress for the igloo: the game deals them out, so that neighbours differ
});
// made with ❤ by idlebg.com
