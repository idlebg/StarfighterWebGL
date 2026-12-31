// sf_kit.js — SF.kit: the pieces every model is built from, on top of SF.MeshBuilder. One hand for ships, buildings and stations: panels with real gaps,
// doors, windows with rooms, ladders, pipes, lamps, dishes that turn. Units are model units: 1 = about a metre (16 = one map cell); a man is 1.8 high, a
// door 2.1. The surface comes from sf_model_shader.js, the pictures from sf_textures.js. All of it is invented; look at it: node tools/kit_sheet.js
//
// A WORKSHOP IN TWENTY LINES
//   function buildWorkshop() {                                             // register it like any model: SF.buildingModels / SF.MODELS (sf_models_buildings.js)
//     const mb = new SF.MeshBuilder(), k = SF.kit(mb, { look: 'city', seed: 4, age: 0.4 });
//     k.block(-8, 0, -5, 8, 5, 5, { size: 2.4 });                           // a hall 16 x 5 x 10 m, every wall panelled, edges trimmed
//     k.on([0, 0, 5], '+z', () => {                                         // on its front: x right, y up, z out of the wall
//       k.gate(-3, 0, 5, 3.8).door(3, 0).windows(5.6, 1.3, 2);
//       k.sign(1.4, 2.2, 1, 1, 7).lamp(3, 2.9, 'wall').ladder(7.6, 0, 5.6).stripes(-3, 0.06, 5, 0.3);
//       k.pipe([[1.0, 0, 0.25], [1.0, 4.4, 0.25], [7.0, 4.4, 0.25]], 0.10).cables([1.3, 4.7, 0.1], [7.4, 4.7, 0.1], 4);
//     });
//     k.on([8, 2.5, 0], '+x', () => k.vent(-2, 0, 2.4, 1.6).fan(2, 0, 0.9));
//     k.at(0, 5, 0, 0, () => {                                              // on the roof: x right, y up, z towards you
//       k.rail([[-7.8, 0, 4.8], [7.8, 0, 4.8], [7.8, 0, -4.8], [-7.8, 0, -4.8], [-7.8, 0, 4.8]]);
//       k.dish(-4, 0, 0, 1.6).mast(5, 0, -3, 6).tank(1, 0, -2, 1.1, 2.4).person(3, 0, 3);
//     });
//     k.at(-3, 0, 8, 0.4, () => k.crate(0, 0, 0, 1.6).crate(1.9, 0, 0.2, 1.1).barrel(-1.6, 0, 0.3));
//     return mb;
//   }
//
// FRAMES   k.on(point, face, fn)     fn draws on a face: x right, y up, z out. face: '+x' '-x' '+y' (roof, y = away from you) '-y' '+z' '-z', or [out, up]
//          k.at(x, y, z, yaw, fn)    fn draws on a floor: x right, y up, z towards you
//          k.move({ kind: 'turn', speed: 0.1 }, fn)    what fn draws moves (SF.mover below; pivot and axis in the frame of now)
//          k.with({ age: 0.8, open: 0.4, look: 'foe', seed: 3 }, fn)    for these pieces only. open: how much sky they see (0.2 .. 0.4 in a hall); lit: 0 .. 0.3 = in a
//                                          room full of lamps
// LEVELS   Nothing to do: every piece asks mb.lod. 0 ULTRA close (real bevels, slats, rungs), 1 HIGH close, 2 only what is larger than 0.9 m, 3 than 2.8 m; the
//          layout is the same at every level. Own details: if (k.see(0.4)) ..., 0.4 = the size of the thing in metres.
// COLOURS  looks: 'friend' (warm white, teal bands, orange line, blue-white light), 'foe' (dark iron, blood red, ember light), 'city' (grey, amber light), or an object
//          { hull: [r, g, b], ... } over one of them (base: 'friend'). k.mat(name, shade) sets a material for mb.addBox() and friends. Names: hull hull2 dark
//          band line steel iron deck floor (sealed, it mirrors the lamps) rubber comp machine grille heat stripe conc (cast, seen from near) apron (big slabs, a tile of 48 m) light warm red green amber
//          white window glass pane paper; shade 1 = as it is
// SURFACES
//   k.skin(p0, p1, p2, p3, o)          panels on any flat four-sided face, seen from outside: bottom left, bottom right, top right, top left. o: size (metres of a plate),
//                                      gap 0.055, lift 0.08 (plates stand out), mat, holes [[x0, y0, x1, y1] ...] (metres from p0), mix { vent, hatch, bay, inset } 0..1; raise: how far vents stand out at the far levels (a deck with paint on it: 0.01); tight: no gap at the outer edge (where no rounded edge covers it)
//   k.panels(x, y, w, h, o)            the same as a rectangle in a wall frame, x y = its lower left corner
//   k.block(x0, y0, z0, x1, y1, z1, o) a box with panels on every face and a trim along its edges. o: size, faces '+x-x+y-y+z-z', trim 0.25, also skin's
//   k.slab(x0, y0, z0, x1, y1, z1, b, m)    a solid piece with rounded edges b      k.box(..., m)    a plain one      k.wedge(...)    a prism from two outlines
//   k.quad(a, b, c, d, m)              one flat face                                k.greebles(x, y, w, h, o)    machinery: boxes, pipes, caps, o.n a square metre
// ON WALLS (x y = middle, unless it says foot)
//   vent(x, y, w, h)   intake(x, y, w, h, depth)   fan(x, y, r)   hatch(x, y, w, h)   door(x, foot, w 1.2, h 2.2, { open, lamp })   gate(x, foot, w, h)
//   window(x, y, w, h, { storeys, light })   windows(x, y, n, { w, h, gap })   strip(x, y, w, h, colour)   lamp(x, y, kind)   sign(x, y, w, h, name, o)
//   number(x, y, h, text)   stripes(x, foot, w, h)   ladder(x, foot, h)   bell(x, y, r, length)   ribs(x, y, w, h, n)   pad(x, y, w, h)
// STANDING (x y z = foot)
//   rail(points)   stairs(x, y, z, w, h, l)   mast(x, y, z, h)   dish(x, y, z, r)   radar(x, y, z, w)   tank(x, y, z, r, h)   crate(x, y, z, s)   barrel(x, y, z)
//   gear(x, y, z, h)   crane(x, y, z, span, h, run)   beacon(x, y, z, colour)   person(x, y, z)   tug(x, y, z)   bridge(x, y, z, w, h, d)
// THROUGH THE AIR   pipe(points, r)   cables(a, b, n, sag)   beam(a, b, w)   truss(a, b, w)   tube(a, b, r0, r1)   ball(x, y, z, r)   lathe(profile, o)
// LAMPS    Every lamp notes itself in k.lamps = [{ at: [x, y, z], color, power, radius, lamp }] (model units): whoever draws the model may give them to
//          SF.gfx.lights with SF.lampLevel(lamp, time). mb.lamps is the same list.
//
// WHAT TO MIND   one builder, one look; big calm faces first, detail where a hand or a tool would be; at most one row of windows per storey; nothing sticks out more
//   than 0.6 cells over the collision boxes (C30); the ground is y = 0; no Math.random, no time (the same bytes at every build).
(function (SF) {
  'use strict';
  // ---- lamps: one byte = program * 16 + phase
  const LAMP = SF.LAMP = { steady: 0, blink: 1, flash: 2, beacon: 3, chase: 4, breathe: 5, tube: 6, alarm: 7, life: 8, hearth: 12, flame: 13 };      // (9 to 11: the ships' skins have meanings of their own there)
  SF.lamp = (name, phase) => LAMP[name] * 16 + (Math.floor((phase || 0) * 16 + 1e-6) % 16 + 16) % 16;
  SF.LAMP_GLSL = /* glsl */`
    float lampLevel(float b, float t) {
      float p = floor(b / 16.0 + 0.001), h = fract(b / 16.0 + 0.0001); if (p < 0.5) return 1.0;
      if (p < 1.5) { float x = fract(t / 1.4 + h); return smoothstep(0.0, 0.05, x) * (1.0 - smoothstep(0.48, 0.55, x)); }
      if (p < 2.5) { float x = fract(t / 1.5 + h) * 1.5; return step(x, 0.07) + step(abs(x - 0.17), 0.035); }
      if (p < 3.5) return 0.06 + pow(max(cos((t / 1.2 + h) * 6.2831853), 0.0), 10.0) * 1.6;
      if (p < 4.5) return 0.10 + exp(-fract(t / 1.1 - h) * 7.0) * 1.5;
      if (p < 5.5) return 0.67 + 0.33 * sin((t / 4.0 + h) * 6.2831853);
      if (p < 6.5) { float k = floor(t * 14.0) + floor(h * 16.0 + 0.5) * 97.0; k = fract(k * 0.1031); k *= k + 33.33; return fract(k * (k + k)) < 0.86 ? 1.0 : 0.22; }
      return 0.35 + 0.65 * (0.5 + 0.5 * cos((t / 0.7 + h) * 6.2831853));
    }`;
  SF.lampLevel = function (b, t) {
    const fr = (x) => x - Math.floor(x), ss = (a, c, x) => { x = Math.max(0, Math.min(1, (x - a) / (c - a))); return x * x * (3 - 2 * x); }, p = Math.floor(b / 16), h = fr(b / 16);
    if (p === 1) { const x = fr(t / 1.4 + h); return ss(0, 0.05, x) * (1 - ss(0.48, 0.55, x)); } if (p === 2) { const x = fr(t / 1.5 + h) * 1.5; return (x <= 0.07 ? 1 : 0) + (Math.abs(x - 0.17) <= 0.035 ? 1 : 0); }
    if (p === 3) return 0.06 + Math.pow(Math.max(Math.cos((t / 1.2 + h) * 6.2831853), 0), 10) * 1.6; if (p === 4) return 0.10 + Math.exp(-fr(t / 1.1 - h) * 7) * 1.5; if (p === 5) return 0.67 + 0.33 * Math.sin((t / 4 + h) * 6.2831853);
    if (p === 7) return 0.35 + 0.65 * (0.5 + 0.5 * Math.cos((t / 0.7 + h) * 6.2831853)); return 1;
  };
  // the program 'life': colour and beat tell how much of its shields the thing has lost (d 0 .. 1; the instance carries it: aInst.x = damage + 2 * percent). foe 0: blue-white,
  // amber, red. foe 1: red, orange, white-hot. rgb linear, a = brightness; SF.lifeLight is the same on this side
  SF.LIFE_GLSL = /* glsl */`
    vec4 lifeLamp(float foe, float d, float t, float h) {
      float a = smoothstep(0.22, 0.40, d), b = smoothstep(0.55, 0.72, d), beat = 0.5 + 0.5 * cos((t * (b > 0.5 ? 2.4 : a > 0.5 ? 1.0 : 0.22) + h) * 6.2831853), k = floor(t * 13.0) + floor(h * 16.0 + 0.5) * 31.0; k = fract(k * 0.1031); k *= k + 33.33; k = fract(k * (k + k));
      vec3 c = foe > 0.5 ? mix(mix(vec3(1.0, 0.045, 0.012), vec3(1.0, 0.22, 0.02), a), vec3(1.0, 0.62, 0.30), b) : mix(mix(vec3(0.34, 0.74, 1.0), vec3(1.0, 0.46, 0.08), a), vec3(1.0, 0.05, 0.02), b);
      return vec4(c, mix(mix(0.86 + 0.14 * beat, 0.40 + 0.75 * beat, a), (0.35 + 0.95 * beat) * (k < 0.72 ? 1.0 : 0.25), b));
    }`;
  SF.lifeLight = function (foe, d, t, h) {
    const fr = (x) => x - Math.floor(x), ss = (a, c, x) => { x = Math.max(0, Math.min(1, (x - a) / (c - a))); return x * x * (3 - 2 * x); }, mix = (p, q, x) => p + (q - p) * x, a = ss(0.22, 0.40, d), b = ss(0.55, 0.72, d), beat = 0.5 + 0.5 * Math.cos((t * (b > 0.5 ? 2.4 : a > 0.5 ? 1 : 0.22) + h) * 6.2831853);
    let k = Math.floor(t * 13) + Math.floor(h * 16 + 0.5) * 31; k = fr(k * 0.1031); k *= k + 33.33; k = fr(k * (k + k)); const [p, q, r] = foe ? [[1, 0.045, 0.012], [1, 0.22, 0.02], [1, 0.62, 0.30]] : [[0.34, 0.74, 1], [1, 0.46, 0.08], [1, 0.05, 0.02]];
    return [0, 1, 2].map((i) => mix(mix(p[i], q[i], a), r[i], b)).concat(mix(mix(0.86 + 0.14 * beat, 0.40 + 0.75 * beat, a), (0.35 + 0.95 * beat) * (k < 0.72 ? 1 : 0.25), b));
  };
  // a colour (sRGB 0..1) as one negative number, for the plate under a sign
  SF.packColor = (c) => -(1 + Math.round(c[0] * 31) * 2048 + Math.round(c[1] * 63) * 32 + Math.round(c[2] * 31));

  // ---- movers. A recipe is what a builder asks for; toGeometry turns it into a row of the table in the size it writes (the same recipe: the same number)
  const MOVERS = 64, KIND = { turn: 0, swing: 1, slide: 2, hinge: 3, pair: 4, twin: 5, bloom: 6 }, recipes = [null], byKey = new Map(), rows = new Map(), table = SF.MOVE_TABLE = new Float32Array(MOVERS * 12);
  // pair, twin, bloom: led by a view (speed 0; it writes the angle into its row, table[row * 12 + 8]). at and axis are those of the right side, the left side is its mirror image:
  // pair: both sides alike (flaps, gear), twin: against each other (ailerons; rudders to the same side; what both do alike comes on top: row * 12 + 11), bloom: petals round the axis, each about its own root at the radius `phase`
  SF.mover = function (o, mb) {
    let at = o.at || [0, 0, 0], ax = o.axis || [0, 1, 0]; const m = mb && mb.stack[mb.stack.length - 1];
    if (m) { at = [0, 1, 2].map((i) => m[i] * at[0] + m[4 + i] * at[1] + m[8 + i] * at[2] + m[12 + i]); ax = [0, 1, 2].map((i) => m[i] * ax[0] + m[4 + i] * ax[1] + m[8 + i] * ax[2]); }
    const l = Math.hypot(...ax) || 1, r = [...at.map((v) => Math.round(v * 1e4) / 1e4), KIND[o.kind || 'turn'], ...ax.map((v) => Math.round(v / l * 1e5) / 1e5), o.speed === undefined ? 0.1 : o.speed, o.amp || 0, o.phase || 0, o.own === undefined ? 1 : o.own, o.wait || 0], key = r.join();
    let id = byKey.get(key); if (!id) { id = recipes.length; recipes.push(r); byKey.set(key, id); } return id;
  };
  SF.moverRow = function (id, scale) {
    if (!id || !recipes[id]) return 0; const key = id + ':' + scale; let n = rows.get(key); if (n) return n; n = rows.size + 1; if (n >= Math.min(MOVERS, SF.moverRows || MOVERS)) return 0;      // a full table: the part stands still
    const r = recipes[id].slice(); r[0] *= scale; r[1] *= scale; r[2] *= scale; if (r[3] === KIND.slide) r[8] *= scale; if (r[3] === KIND.bloom) r[9] *= scale; table.set(r, n * 12); rows.set(key, n); return n;
  };
  // Most phones give a vertex shader 256 numbers of four and no more (41 of 100 Android phones, 2026); this table takes 192, the hinges of a craft 52 more: their fighters would not have been drawn at
  // all. There the table has 56 rows. gfx.init asks the card before anything is built
  SF.moveLimit = (gl) => { const n = gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS) || 256; SF.moverRows = n < 300 ? 56 : MOVERS; SF.moveDefine = { SF_MOVE: SF.moverRows * 3 }; };
  SF.moveDefine = { SF_MOVE: MOVERS * 3 };
  SF.MOVE_GLSL = /* glsl */`
    #ifndef SF_MOVE
    #define SF_MOVE ${MOVERS * 3}
    #endif
    uniform vec4 uMovers[SF_MOVE];
    vec3 sfTurn(vec3 p, vec3 k, float a) { float c = cos(a); return p * c + cross(k, p) * sin(a) + k * dot(k, p) * (1.0 - c); }
    void sfMove(int i, float seed, float t, inout vec3 p, inout vec3 n) {
      vec4 a = uMovers[i * 3], k = uMovers[i * 3 + 1], q = uMovers[i * 3 + 2]; float c = fract(t * k.w + q.y + seed * q.z), g;
      if (a.w > 3.5) {                                             // moved by a view, not by the clock: q.x is the angle of now (the view writes it into its row of SF.MOVE_TABLE)
        float m = p.x < 0.0 ? -1.0 : 1.0; vec3 o = a.xyz, h = k.xyz; p.x *= m; n.x *= m; g = q.x;
        if (a.w > 5.5) { vec3 r = p - o; r -= h * dot(r, h); r /= max(length(r), 1e-5); o += r * q.y; h = cross(h, r); } else if (a.w > 4.5) g = g * m + q.w;
        p = sfTurn(p - o, h, g) + o; n = sfTurn(n, h, g); p.x *= m; n.x *= m; return;
      }
      if (a.w < 0.5) g = c * 6.2831853; else if (a.w < 1.5) g = q.x * sin(c * 6.2831853); else { g = q.x * smoothstep(q.w, 1.0 - q.w, 1.0 - abs(1.0 - 2.0 * c)); if (a.w < 2.5) { p += k.xyz * g; return; } }
      p = sfTurn(p - a.xyz, k.xyz, g) + a.xyz; n = sfTurn(n, k.xyz, g);
    }`;


  // ---- looks and materials: name -> [colour (a key of the look, or its own), roughness, material id, emissive, glass]
  const LOOKS = {
    friend: { hull: [0.70, 0.685, 0.645], hull2: [0.545, 0.545, 0.535], dark: [0.17, 0.185, 0.20], band: [0.085, 0.33, 0.35], line: [0.82, 0.35, 0.07], steel: [0.74, 0.745, 0.755], iron: [0.46, 0.465, 0.48], deck: [0.44, 0.45, 0.465], floor: [0.27, 0.285, 0.305],
      rubber: [0.10, 0.10, 0.105], comp: [0.15, 0.16, 0.17], machine: [0.52, 0.53, 0.55], conc: [0.55, 0.54, 0.515], light: [0.66, 0.86, 1.0], window: [1.0, 0.86, 0.66], pane: [0.035, 0.05, 0.055] },
    foe: { hull: [0.235, 0.222, 0.238], hull2: [0.165, 0.158, 0.172], dark: [0.085, 0.082, 0.09], band: [0.42, 0.035, 0.03], line: [0.66, 0.11, 0.03], steel: [0.48, 0.46, 0.46], iron: [0.27, 0.26, 0.27], deck: [0.25, 0.24, 0.245], floor: [0.15, 0.135, 0.14],
      rubber: [0.06, 0.06, 0.062], comp: [0.09, 0.085, 0.09], machine: [0.34, 0.31, 0.305], conc: [0.33, 0.315, 0.31], light: [1.0, 0.26, 0.10], window: [1.0, 0.34, 0.15], pane: [0.06, 0.018, 0.012] },
    city: { hull: [0.535, 0.53, 0.51], hull2: [0.435, 0.435, 0.425], dark: [0.20, 0.21, 0.225], band: [0.30, 0.325, 0.225], line: [0.76, 0.52, 0.09], steel: [0.72, 0.725, 0.73], iron: [0.46, 0.46, 0.47], deck: [0.42, 0.425, 0.43], floor: [0.33, 0.33, 0.325],
      rubber: [0.10, 0.10, 0.10], comp: [0.16, 0.165, 0.17], machine: [0.50, 0.51, 0.52], conc: [0.55, 0.54, 0.515], light: [1.0, 0.86, 0.62], window: [1.0, 0.82, 0.55], pane: [0.04, 0.05, 0.05] },
  };
  const MATS = {
    hull: ['hull', 0.50, 12], hull2: ['hull2', 0.52, 12], dark: ['dark', 0.58, 12], band: ['band', 0.46, 12], line: ['line', 0.46, 12], steel: ['steel', 0.36, 13], iron: ['iron', 0.44, 13], deck: ['deck', 0.62, 16], floor: ['floor', 0.12, 12], rubber: ['rubber', 0.9, 15], comp: ['comp', 0.5, 14],
    machine: ['machine', 0.5, 17], grille: ['iron', 0.5, 18], heat: [[0.62, 0.60, 0.58], 0.38, 19], stripe: [[0.80, 0.55, 0.07], 0.55, 22], conc: ['conc', 0.88, 23], apron: ['conc', 0.88, 5], light: ['light', 0.3, 0, 2.2], warm: [[1.0, 0.80, 0.52], 0.3, 0, 1.9], red: [[1.0, 0.10, 0.06], 0.3, 0, 2.6],
    green: [[0.12, 1.0, 0.36], 0.3, 0, 2.0], amber: [[1.0, 0.55, 0.12], 0.3, 0, 2.3], white: [[1.0, 0.96, 0.90], 0.3, 0, 2.6], paper: [[0.70, 0.69, 0.655], 0.7, 0], window: ['window', 0.1, 20, 0, 1], glass: [[0.05, 0.065, 0.08], 0.06, 0, 0, 1], pane: ['pane', 0.05, 0, 0, 1], sign: ['line', 0.5, 21],
  };
  const FACE = { '+x': [[1, 0, 0], [0, 1, 0]], '-x': [[-1, 0, 0], [0, 1, 0]], '+y': [[0, 1, 0], [0, 0, -1]], '-y': [[0, -1, 0], [0, 0, 1]], '+z': [[0, 0, 1], [0, 1, 0]], '-z': [[0, 0, -1], [0, 1, 0]] };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], FLAT = (x, y, z) => [x, y, z];

  // cuts a field into plates around the holes, on quarters of a metre; R comes from the place, so every level of detail cuts the same
  function cut(R, x0, y0, x1, y1, size, holes, out) {
    for (const h of holes) {
      const a = Math.max(x0, h[0]), b = Math.max(y0, h[1]), c = Math.min(x1, h[2]), d = Math.min(y1, h[3]); if (a >= c - 1e-3 || b >= d - 1e-3) continue;
      const s = [[(a - x0) * (y1 - y0), 0, a], [(x1 - c) * (y1 - y0), 0, c], [(b - y0) * (x1 - x0), 1, b], [(y1 - d) * (x1 - x0), 1, d]].sort((p, q) => q[0] - p[0])[0]; if (s[0] < 1e-3) return;      // inside the hole
      if (s[1]) { cut(R, x0, y0, x1, s[2], size, holes, out); cut(R, x0, s[2], x1, y1, size, holes, out); } else { cut(R, x0, y0, s[2], y1, size, holes, out); cut(R, s[2], y0, x1, y1, size, holes, out); } return;
    }
    const w = x1 - x0, h = y1 - y0, l = Math.max(w, h), r = size ? R() : 0;
    if (size && (l > size * 1.55 || (l > size * 0.95 && r < 0.45))) {
      const f = [1 / 3, 0.5, 0.5, 2 / 3][Math.floor(R() * 4)], at = Math.round(l * f * 4) / 4;
      if (at > size * 0.3 && l - at > size * 0.3) { if (w >= h) { cut(R, x0, y0, x0 + at, y1, size, holes, out); cut(R, x0 + at, y0, x1, y1, size, holes, out); } else { cut(R, x0, y0, x1, y0 + at, size, holes, out); cut(R, x0, y0 + at, x1, y1, size, holes, out); } return; }
    }
    out.push([x0, y0, x1, y1, size ? R() : 0.5, size ? R() : 0.5]);
  }

  class Kit {
    constructor(mb, o) {
      o = o || {}; this.mb = mb; this.seed = o.seed || 1; this.lit = 0; this.lamps = mb.lamps = mb.lamps || []; this.T = [5, 5]; this._look(o.look); mb.uvScale = [1, 1]; mb.age = o.age !== undefined ? o.age : this.foe ? 0.55 : mb.age; if (o.open !== undefined) mb.open = o.open;
    }
    _look(l) { this.look = !l ? this.look || LOOKS.friend : typeof l === 'string' ? LOOKS[l] : Object.assign({}, LOOKS[l.base || 'friend'], l); this.foe = this.look === LOOKS.foe || this.look.base === 'foe'; }
    get lod() { return this.mb.lod; }
    get _miss() { return this.mb.miss || SF.MeshBuilder.MISS[this.mb.lod]; }
    see(size) { const l = this.mb.lod; return l === 0 || size >= (this.mb.miss || (l === 1 ? 0.05 : SF.MeshBuilder.MISS[l])); }      // is a thing of this size (metres) drawn at this level
    // ---- frames
    _frame(X, Y, Z, p, fn) { const m = SF.ag.mat4.create(); for (let i = 0; i < 3; i++) { m[i] = X[i]; m[4 + i] = Y[i]; m[8 + i] = Z[i]; m[12 + i] = p[i]; } this.mb.push(); this.mb._mulLocal(m); fn(this); this.mb.pop(); return this; }
    on(p, face, fn) { const f = typeof face === 'string' ? FACE[face] : face, Z = unit(f[0]), X = unit(cross(f[1], Z)); return this._frame(X, cross(Z, X), Z, p, fn); }
    at(x, y, z, yaw, fn) { const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0); return this._frame([c, 0, -s], [0, 1, 0], [s, 0, c], [x, y, z], fn); }
    move(o, fn) { const mb = this.mb, was = mb.mover; mb.mover = SF.mover(o, mb); fn(this); mb.mover = was; return this; }
    with(o, fn) {
      const mb = this.mb, w = [mb.age, mb.open, this.look, this.foe, this.seed, this.lit]; if (o.lit !== undefined) this.lit = o.lit; if (o.age !== undefined) mb.age = o.age; if (o.open !== undefined) mb.open = o.open; if (o.look) this._look(o.look); if (o.seed !== undefined) this.seed = o.seed;
      fn(this); [mb.age, mb.open, this.look, this.foe, this.seed, this.lit] = w; return this;
    }
    // random numbers that belong to a place: the same at every level of detail and at every build
    rng() {
      const m = this.mb.stack[this.mb.stack.length - 1]; let h = (2166136261 ^ Math.imul(this.seed, 16777619)) >>> 0; const eat = (v) => { h = Math.imul(h ^ (Math.round(v * 50) & 0xffff), 16777619) >>> 0; h ^= h >>> 15; };
      eat(m[12]); eat(m[13]); eat(m[14]); eat(m[8] * 7); eat(m[9] * 7); eat(m[10] * 7); for (const a of arguments) eat(a); return SF.ag.mulberry32(h >>> 0);
    }
    mat(name, shade) {
      const q = Array.isArray(name) ? [name, 0.5, 12] : MATS[name], c = Array.isArray(q[0]) ? q[0] : this.look[q[0]], s = shade === undefined ? 1 : shade, L = this.lit && !q[3] ? this.look.light : null, p = (i) => Math.min(1, c[i] * s * (L ? 0.55 + 0.45 * L[i] : 1)); this.mb.setMaterial(p(0), p(1), p(2), 1, q[3] || this.lit, q[1], q[4] || 0, q[2], 1, 1);
      this.T = SF.TEX_TILE[q[2]] || [5, 5]; return this;
    }
    colour(name) { return Array.isArray(name) ? name : Array.isArray(MATS[name][0]) ? MATS[name][0] : this.look[MATS[name][0]]; }

    // ---- flat faces. a bottom left, b bottom right, c top right, d top left, seen from outside; the picture lies on them in metres, v runs down
    _q(a, b, c, d, ou, ov) {
      const mb = this.mb, T = this.T, r = sub(b, a), rl = len(r), e = rl > 1e-5 ? unit(r) : unit(sub(c, d)), u = sub(d, a), k = dot(u, e), U = [u[0] - e[0] * k, u[1] - e[1] * k, u[2] - e[2] * k], ul = len(U) || 1, N = unit(cross(e, U)), I = [];
      for (const p of [a, b, c, d]) { const q = sub(p, a); I.push(mb._addVertex(p[0], p[1], p[2], N[0], N[1], N[2], (ou || 0) + dot(q, e) / T[0], (ov || 0) + (ul - dot(q, U) / ul) / T[1])); }
      mb.indices.push(I[0], I[1], I[2], I[0], I[2], I[3]); if (mb.edges === SF.MeshBuilder.NO_EDGE) mb._ext(4, null); else mb._quadExt(); return this;
    }
    // the same with the picture's corner values given: u0 v0 at the top left, u1 v1 at the bottom right
    _uv(a, b, c, d, u0, v0, u1, v1) {
      const mb = this.mb, N = unit(cross(sub(b, a), sub(d, a))), i = mb._addVertex(...a, ...N, u0, v1); mb._addVertex(...b, ...N, u1, v1); mb._addVertex(...c, ...N, u1, v0); mb._addVertex(...d, ...N, u0, v0); mb.indices.push(i, i + 1, i + 2, i, i + 2, i + 3); mb._quadExt(); return this;
    }
    quad(a, b, c, d, m, shade) { if (m) this.mat(m, shade); return this._q(a, b, c, d); }
    // a raised piece over a map M(x, y, z) of a face: its top at z1, sides down to z0, edges broken by b when seen close
    _lump(M, x0, y0, x1, y1, z0, z1, b, ou, ov) {
      const l = this.lod; b = l === 0 ? Math.min(b || 0, (x1 - x0) * 0.4, (y1 - y0) * 0.4, (z1 - z0) * 0.9) : 0; const A = (x, y, z) => M(x, y, z), i = b;
      this._q(A(x0 + i, y0 + i, z1), A(x1 - i, y0 + i, z1), A(x1 - i, y1 - i, z1), A(x0 + i, y1 - i, z1), ou, ov); if (l > 0 && z1 - z0 < 0.2) return this; const s = z1 - b;
      const side = (a0, b0, a1, b1, ia, ib, ja, jb) => { if (b > 0) this._q(A(a0, b0, s), A(a1, b1, s), A(a1 + ja, b1 + jb, z1), A(a0 + ia, b0 + ib, z1), ou, ov); this._q(A(a0, b0, z0), A(a1, b1, z0), A(a1, b1, s), A(a0, b0, s), ou, ov); };
      side(x0, y0, x1, y0, i, i, -i, i); side(x1, y0, x1, y1, -i, i, -i, -i); side(x1, y1, x0, y1, -i, -i, i, -i); side(x0, y1, x0, y0, i, -i, i, i); return this;
    }
    // ---- panels on any flat four-sided face
    skin(p0, p1, p2, p3, o) {
      o = o || {}; const W = Math.max(len(sub(p1, p0)), len(sub(p2, p3))), H = Math.max(len(sub(p3, p0)), len(sub(p2, p1))); if (W < 0.05 || H < 0.05) return this;
      const N = unit(cross(sub(p1, p0), len(sub(p3, p0)) > 1e-3 ? sub(p3, p0) : sub(p2, p1))), M = (x, y, z) => { const a = lerp(p0, p1, x / W), b = lerp(p3, p2, x / W), q = lerp(a, b, y / H); return [q[0] + N[0] * z, q[1] + N[1] * z, q[2] + N[2] * z]; };
      const l = this.lod, m = o.mat || 'hull', lift = o.lift === undefined ? 0.08 : o.lift, g = (o.gap === undefined ? 0.055 : o.gap) / 2, size = o.size || 4, holes = o.holes || [], sh = o.shade || 1, mix = Object.assign({ vent: 0.04, hatch: 0.05, bay: 0.035, inset: 0.09 }, o.mix), far = l > 1, rec = [], vary = o.vary || (this.foe ? 0.30 : 0.05);
      const c = [(p0[0] + p1[0] + p2[0] + p3[0]) / 4, (p0[1] + p1[1] + p2[1] + p3[1]) / 4, (p0[2] + p1[2] + p2[2] + p3[2]) / 4], R = this.rng(c[0], c[1], c[2], W, H, N[0], N[1], N[2]);
      if (o.plain !== true || !far) cut(R, 0, 0, W, H, size, holes, rec); const mbo = this.mb.open;
      if (far) { const base = []; cut(null, 0, 0, W, H, 0, holes, base); this.mat(m, sh * 0.96); for (const q of base) this._q(M(q[0], q[1], lift), M(q[2], q[1], lift), M(q[2], q[3], lift), M(q[0], q[3], lift)); }
      else if (!o.bare) {                                          // what lies behind the gaps, and the closed rim
        const d = -0.22; this.mb.open = mbo * 0.42; this.mat('machine', 0.9); const base = []; cut(null, 0, 0, W, H, 0, holes, base); for (const q of base) this._q(M(q[0], q[1], d), M(q[2], q[1], d), M(q[2], q[3], d), M(q[0], q[3], d));
        this.mb.open = mbo; this.mat(m, sh * 0.8); const rim = (a, b, e, f) => this._q(M(a, b, d), M(e, f, d), M(e, f, lift), M(a, b, lift)); rim(0, 0, W, 0); rim(W, 0, W, H); rim(W, H, 0, H); rim(0, H, 0, 0);
      }
      for (const q of rec) {
        let [x0, y0, x1, y1, r, t] = q; const w = x1 - x0, h = y1 - y0, s = Math.min(w, h); let kind = 'plate', a = 0; if (!o.plain) for (const k in mix) { a += mix[k]; if (r < a) { kind = k; break; } }
        if ((kind === 'vent' || kind === 'bay') && s < 0.9 || kind === 'hatch' && s < 1.2 || Math.max(w, h) > s * 4) kind = kind === 'plate' ? kind : 'inset';
        if (far && this.mb.miss && (kind === 'plate' || kind === 'hatch')) { if (vary * Math.abs(t - 0.5) < 0.06) continue; this.mat(m, sh * (1 + vary * (t - 0.5))); this._q(M(x0 + g, y0 + g, lift + 0.03), M(x1 - g, y0 + g, lift + 0.03), M(x1 - g, y1 - g, lift + 0.03), M(x0 + g, y1 - g, lift + 0.03)); continue; }      // (the level in between: the plates that differ most in tone)
        if (far) { if (kind === 'plate' || kind === 'hatch' || !this.see(s * 0.8)) continue; const z = lift + (o.raise === undefined ? this._miss * 0.3 : o.raise); this.mb.open = kind === 'inset' ? mbo : mbo * 0.5; this.mat(kind === 'inset' ? m : kind === 'vent' ? 'grille' : 'machine', kind === 'inset' ? sh * 0.86 : 1); this._q(M(x0 + g, y0 + g, z), M(x1 - g, y0 + g, z), M(x1 - g, y1 - g, z), M(x0 + g, y1 - g, z)); this.mb.open = mbo; continue; }
        const E = (v, e) => (o.tight && Math.abs(v - e) < 1e-3 ? 0 : g); x0 += E(x0, 0); y0 += E(y0, 0); x1 -= E(x1, W); y1 -= E(y1, H); const tone = sh * (1 + vary * (t - 0.5)), ou = t * 7.3, ov = r * 5.1;
        if (kind === 'plate') { this.mat(m, tone); this._lump(M, x0, y0, x1, y1, -0.05, lift + (t - 0.5) * 0.02, 0.035, ou, ov); }
        else if (kind === 'inset') { this.mat(m, tone * 0.86); this._lump(M, x0, y0, x1, y1, -0.05, lift * 0.35, 0.03, ou, ov); }
        else if (kind === 'hatch') { this.mat(m, tone); this._lump(M, x0, y0, x1, y1, -0.05, lift, 0.035, ou, ov); const e = Math.max(0.16, s * 0.14); this.mat(m, tone * 0.90); this._lump(M, x0 + e, y0 + e, x1 - e, y1 - e, lift, lift + 0.045, 0.02, ou, ov); this.mat('steel'); if (l === 0) for (const k of [0.25, 0.75]) this._lump(M, x0 + e - 0.05, y0 + h * k - 0.09, x0 + e + 0.05, y0 + h * k + 0.09, lift, lift + 0.08, 0.02); }
        else if (kind === 'vent') this._grate(M, x0, y0, x1, y1, lift, m, tone);
        else {                                                     // an open bay: the machinery with its rim
          this.mb.open = mbo * 0.75; this.mat('machine', 0.9 + 0.2 * t); this._q(M(x0, y0, -0.16), M(x1, y0, -0.16), M(x1, y1, -0.16), M(x0, y1, -0.16), ou, ov); this.mb.open = mbo; this.mat(m, sh * 0.62);
          const rim = (a0, b0, e0, f0) => this._q(M(a0, b0, -0.2), M(e0, f0, -0.2), M(e0, f0, lift), M(a0, b0, lift)); rim(x0, y0, x0, y1); rim(x0, y1, x1, y1); rim(x1, y1, x1, y0); rim(x1, y0, x0, y0);
        }
      }
      return this;
    }
    panels(x, y, w, h, o) { return this.skin([x, y, 0], [x + w, y, 0], [x + w, y + h, 0], [x, y + h, 0], o); }
    // a frame with slats
    _grate(M, x0, y0, x1, y1, z, m, tone) {
      const f = Math.min(0.12, (x1 - x0) * 0.12, (y1 - y0) * 0.12), o = this.mb.open; this.mat(m, tone * 0.92); this._lump(M, x0, y0, x1, y0 + f, -0.05, z + 0.03, 0.02); this._lump(M, x0, y1 - f, x1, y1, -0.05, z + 0.03, 0.02); this._lump(M, x0, y0 + f, x0 + f, y1 - f, -0.05, z + 0.03, 0.02); this._lump(M, x1 - f, y0 + f, x1, y1 - f, -0.05, z + 0.03, 0.02);
      x0 += f; y0 += f; x1 -= f; y1 -= f; if (this.lod === 0) { const n = Math.max(2, Math.round((y1 - y0) / 0.16)), s = (y1 - y0) / n; this.mb.open = o * 0.8; this.mat('iron'); for (let i = 0; i < n; i++) { const y = y0 + i * s; this._q(M(x0, y + s * 0.16, z), M(x1, y + s * 0.16, z), M(x1, y + s, z - 0.13), M(x0, y + s, z - 0.13)); this._q(M(x0, y, z - 0.13), M(x1, y, z - 0.13), M(x1, y + s * 0.16, z), M(x0, y + s * 0.16, z)); } }
      else { this.mb.open = o * 0.7; this.mat('grille'); this._q(M(x0, y0, z - 0.05), M(x1, y0, z - 0.05), M(x1, y1, z - 0.05), M(x0, y1, z - 0.05)); } this.mb.open = o; return this;
    }
    // ---- solids
    box(x0, y0, z0, x1, y1, z1, m, faces, shade) {
      if (!this.see(Math.max(x1 - x0, y1 - y0, z1 - z0))) return this; if (m) this.mat(m, shade); const F = faces || '+x-x+y-y+z-z', q = this._q.bind(this);
      if (F.includes('+z')) q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], x0 * 0.13, y0 * 0.17); if (F.includes('-z')) q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], x0 * 0.13, y0 * 0.17); if (F.includes('+x')) q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], z0 * 0.13, y0 * 0.17);
      if (F.includes('-x')) q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], z0 * 0.13, y0 * 0.17); if (F.includes('+y')) q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], x0 * 0.13, z0 * 0.17); if (F.includes('-y')) q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], x0 * 0.13, z0 * 0.17); return this;
    }
    // a prism between two outlines with the same number of points (counter-clockwise seen from the end of the second), closed at both ends
    wedge(A, B, m, shade) {
      if (m) this.mat(m, shade); const n = A.length, cap = (P, back) => { for (let i = 1; i + 1 < n; i += 2) { const a = P[0], b = P[i], c = P[i + 1], d = i + 2 < n ? P[i + 2] : null; if (d) back ? this._q(a, d, c, b) : this._q(a, b, c, d); else { const t = back ? [a, c, b] : [a, b, c]; this.mb.addTriangle(...t); } } };
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (len(sub(A[i], A[j])) + len(sub(B[i], B[j])) > 1e-4) this._q(A[i], A[j], B[j], B[i]); } cap(B, false); cap(A, true); return this;
    }
    // a solid with rounded edges
    slab(x0, y0, z0, x1, y1, z1, b, m, shade) {
      if (this.lod > 1 || !b || (this.lod === 1 && b < 0.07)) return this.box(x0, y0, z0, x1, y1, z1, m, null, shade); if (m) this.mat(m, shade); b = Math.min(b, (x1 - x0) * 0.45, (y1 - y0) * 0.45, (z1 - z0) * 0.45); const X = [x0, x1], Y = [y0, y1], Z = [z0, z1], q = this._q.bind(this), s = (i) => (i ? -b : b);
      const P = (i, j, k, ax) => [X[i] + (ax === 0 ? 0 : s(i)), Y[j] + (ax === 1 ? 0 : s(j)), Z[k] + (ax === 2 ? 0 : s(k))];      // the corner of the face across axis ax
      q(P(0, 0, 1, 2), P(1, 0, 1, 2), P(1, 1, 1, 2), P(0, 1, 1, 2)); q(P(1, 0, 0, 2), P(0, 0, 0, 2), P(0, 1, 0, 2), P(1, 1, 0, 2)); q(P(1, 0, 1, 0), P(1, 0, 0, 0), P(1, 1, 0, 0), P(1, 1, 1, 0)); q(P(0, 0, 0, 0), P(0, 0, 1, 0), P(0, 1, 1, 0), P(0, 1, 0, 0)); q(P(0, 1, 1, 1), P(1, 1, 1, 1), P(1, 1, 0, 1), P(0, 1, 0, 1)); q(P(0, 0, 0, 1), P(1, 0, 0, 1), P(1, 0, 1, 1), P(0, 0, 1, 1));
      const out = (a, c, d, e, n) => (dot(cross(sub(c, a), sub(e, a)), n) > 0 ? q(a, c, d, e) : q(a, e, d, c));
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const u = i ? 1 : -1, v = j ? 1 : -1; out(P(0, i, j, 1), P(1, i, j, 1), P(1, i, j, 2), P(0, i, j, 2), [0, u, v]); out(P(i, 0, j, 0), P(i, 1, j, 0), P(i, 1, j, 2), P(i, 0, j, 2), [u, 0, v]); out(P(i, j, 0, 0), P(i, j, 1, 0), P(i, j, 1, 1), P(i, j, 0, 1), [u, v, 0]); }
      if (this.lod === 0 || b > 0.3) for (let i = 0; i < 8; i++) { const I = [i & 1, i >> 1 & 1, i >> 2], a = P(...I, 0), c = P(...I, 1), d = P(...I, 2), n = [I[0] ? 1 : -1, I[1] ? 1 : -1, I[2] ? 1 : -1]; if (dot(cross(sub(c, a), sub(d, a)), n) > 0) this.mb.addTriangle(a, c, d); else this.mb.addTriangle(a, d, c); }
      return this;
    }
    // a box with panels on every face and a trim along its edges
    block(x0, y0, z0, x1, y1, z1, o) {
      o = o || {}; const F = o.faces || '+x-x+y-y+z-z', t = this.lod > 1 ? 0 : Math.min(o.trim === undefined ? 0.25 : o.trim, (x1 - x0) * 0.2, (y1 - y0) * 0.2, (z1 - z0) * 0.2), a = t, L = o.lift === undefined ? 0.08 : o.lift, s = o.skins || {}, S = (f, A, B, C, D) => F.includes(f) && this.skin(A, B, C, D, Object.assign({}, o, { holes: null }, s[f]));
      S('+z', [x0 + a, y0 + a, z1], [x1 - a, y0 + a, z1], [x1 - a, y1 - a, z1], [x0 + a, y1 - a, z1]); S('-z', [x1 - a, y0 + a, z0], [x0 + a, y0 + a, z0], [x0 + a, y1 - a, z0], [x1 - a, y1 - a, z0]); S('+x', [x1, y0 + a, z1 - a], [x1, y0 + a, z0 + a], [x1, y1 - a, z0 + a], [x1, y1 - a, z1 - a]);
      S('-x', [x0, y0 + a, z0 + a], [x0, y0 + a, z1 - a], [x0, y1 - a, z1 - a], [x0, y1 - a, z0 + a]); S('+y', [x0 + a, y1, z1 - a], [x1 - a, y1, z1 - a], [x1 - a, y1, z0 + a], [x0 + a, y1, z0 + a]); S('-y', [x0 + a, y0, z0 + a], [x1 - a, y0, z0 + a], [x1 - a, y0, z1 - a], [x0 + a, y0, z1 - a]);
      if (t) {                                                     // the trim: a bar along every edge whose two faces are there
        const m = o.trimMat || o.mat || 'hull', w = t + 0.02, e = L + 0.02, X = [[x0 - e, x0 + w], [x1 - w, x1 + e]], Y = [[y0 - e, y0 + w], [y1 - w, y1 + e]], Z = [[z0 - e, z0 + w], [z1 - w, z1 + e]], n = ['-', '+'], sh = (o.shade || 1) * 0.94, b = Math.min(0.09, t * 0.35);
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
          if (F.includes(n[i] + 'y') || F.includes(n[j] + 'z')) this.slab(X[0][0], Y[i][0], Z[j][0], X[1][1], Y[i][1], Z[j][1], b, m, sh); if (F.includes(n[i] + 'x') || F.includes(n[j] + 'z')) this.slab(X[i][0], y0, Z[j][0], X[i][1], y1, Z[j][1], b, m, sh); if (F.includes(n[i] + 'x') || F.includes(n[j] + 'y')) this.slab(X[i][0], Y[j][0], z0, X[i][1], Y[j][1], z1, b, m, sh);
        }
      }
      return this;
    }
    // ---- round things
    // a profile [[radius, z], ...] turned round z. From low to high z the outside is out, the other way round it is the inside of a bowl. o: seg, smooth (along the profile), flat (corners stay corners)
    lathe(P, o, m, shade) {
      o = o || {}; if (m) this.mat(m, shade); const mb = this.mb, T = this.T; let R = 0; for (const p of P) R = Math.max(R, p[0]); const S = o.flat ? o.seg || 6 : mb._segs(o.seg || 16, R), nU = Math.max(1, Math.round(6.2832 * R / T[0])), K = P.length - 1, seg = [];
      for (let j = 0; j < K; j++) { const dr = P[j + 1][0] - P[j][0], dz = P[j + 1][1] - P[j][1], l = Math.hypot(dr, dz) || 1; seg.push([dz / l, -dr / l, l]); }
      let v = o.v || 0; for (let j = 0; j < K; j++) {
        const [nr, nz, l] = seg[j], a = P[j], b = P[j + 1], dv = o.vLen ? l / o.vLen : l / T[1]; if (l < 1e-5) continue;
        if (o.flat) { for (let i = 0; i < S; i++) { const w0 = (i + (o.turn || 0)) / S * 6.2831853, w1 = (i + 1 + (o.turn || 0)) / S * 6.2831853, p = (q, w) => [Math.cos(w) * q[0], Math.sin(w) * q[0], q[1]]; if (a[0] < 1e-4) mb.addTriangle(p(a, 0), p(b, w1), p(b, w0)); else if (b[0] < 1e-4) mb.addTriangle(p(a, w0), p(a, w1), p(b, 0)); else this._q(p(a, w0), p(a, w1), p(b, w1), p(b, w0), i * 0.37, v); } v += dv; continue; }
        const n0 = o.smooth && j ? [nr + seg[j - 1][0], nz + seg[j - 1][1]] : [nr, nz], n1 = o.smooth && j < K - 1 ? [nr + seg[j + 1][0], nz + seg[j + 1][1]] : [nr, nz], i0 = mb.verts.length / 16, D = [], hard = o.smooth ? 1000 : 0;
        for (let i = 0; i <= S; i++) { const w = i / S * 6.2831853, c = Math.cos(w), s = Math.sin(w); mb._addVertex(c * a[0], s * a[0], a[1], c * n0[0], s * n0[0], n0[1], i / S * nU, v); mb._addVertex(c * b[0], s * b[0], b[1], c * n1[0], s * n1[0], n1[1], i / S * nU, v + dv); D.push(1000, 1000, hard, l + hard, 1000, 1000, l + hard, hard); }
        for (let i = 0; i < S; i++) { const q = i0 + i * 2; if (a[0] > 1e-4) mb.indices.push(q, q + 2, q + 3); if (b[0] > 1e-4) mb.indices.push(q, q + 3, q + 1); } mb._ext((S + 1) * 2, D); v += dv;
      }
      return this;
    }
    _along(a, b, fn) { const d = sub(b, a), l = len(d); if (l < 1e-4) return this; const Z = unit(d), h = Math.abs(Z[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], X = unit(cross(h, Z)); return this._frame(X, cross(Z, X), Z, a, () => fn(l)); }      // a frame whose z runs from a to b
    tube(a, b, r0, r1, seg, m, caps) { r1 = r1 === undefined ? r0 : r1; if (!this.see(Math.max(2 * r0, 2 * r1, len(sub(a, b)) * 0.35))) return this; if (m) this.mat(m); return this._along(a, b, (l) => this.lathe(caps === false ? [[r0, 0], [r1, l]] : [[0, 0], [r0, 0], [r1, l], [0, l]], { seg: seg || 10 })); }
    // one skin along points; bend: how round it takes its corners (metres), 0 = a point is a point (cables)
    _sweep(P, r, S, bend) {
      const l = this.lod, mb = this.mb, T = this.T, C = [], n = P.length, put = (c, t) => C.push([c, t]); put(P[0], unit(sub(P[1], P[0])));
      for (let i = 1; i + 1 < n; i++) {
        const a = unit(sub(P[i], P[i - 1])), b = unit(sub(P[i + 1], P[i])), c = Math.max(-1, Math.min(1, dot(a, b))), mid = unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]); if (c > 0.9998) continue; const K = !bend ? 0 : l === 0 ? (r > 0.15 ? 5 : 4) : l === 1 ? 2 : 0; if (!K || c < -0.98) { put(P[i], mid); continue; }
        const q = Math.acos(c), t = Math.min(bend * Math.tan(q / 2), 0.49 * Math.min(len(sub(P[i], P[i - 1])), len(sub(P[i + 1], P[i])))), R = t / Math.tan(q / 2), h = R / Math.cos(q / 2), N = unit(sub(b, a)), O = [P[i][0] + N[0] * h, P[i][1] + N[1] * h, P[i][2] + N[2] * h], s = [P[i][0] - a[0] * t - O[0], P[i][1] - a[1] * t - O[1], P[i][2] - a[2] * t - O[2]];
        for (let k = 0; k <= K; k++) { const w = q * k / K, u = Math.cos(w), v = Math.sin(w) * R; put([O[0] + s[0] * u + a[0] * v, O[1] + s[1] * u + a[1] * v, O[2] + s[2] * u + a[2] * v], unit([a[0] * u - s[0] / R * Math.sin(w), a[1] * u - s[1] / R * Math.sin(w), a[2] * u - s[2] / R * Math.sin(w)])); }
      }
      put(P[n - 1], unit(sub(P[n - 1], P[n - 2]))); let N = unit(cross(Math.abs(C[0][1][1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], C[0][1])), v = 0, last = null, was = C[0][1]; const nU = Math.max(1, Math.round(6.2832 * r / T[0]));
      C.forEach(([c, t], k) => {
        const e = dot(N, t) / Math.max(0.02, 1 + dot(was, t)); N = unit([N[0] - (was[0] + t[0]) * e, N[1] - (was[1] + t[1]) * e, N[2] - (was[2] + t[2]) * e]); was = t;      // the ring turns with the pipe by the shortest way
         const B = cross(t, N), i0 = mb.verts.length / 16; if (k) v += len(sub(c, C[k - 1][0])) / T[1];
        for (let j = 0; j <= S; j++) { const w = j / S * 6.2831853, x = Math.cos(w), y = Math.sin(w), d = [N[0] * x + B[0] * y, N[1] * x + B[1] * y, N[2] * x + B[2] * y]; mb._addVertex(c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r, d[0], d[1], d[2], j / S * nU, v); }
        mb._ext(S + 1, null); if (last !== null) for (let j = 0; j < S; j++) mb.indices.push(last + j, last + j + 1, i0 + j + 1, last + j, i0 + j + 1, i0 + j); last = i0;
      }); return this;
    }
    // a pipe through points with round bends, flanges at its ends and clamps on its way
    pipe(P, r, o) {
      o = o || {}; const l = this.lod; if (!this.see(r * 5)) return this; this.mat(o.mat || 'steel'); this._sweep(P, r, l === 0 ? (r > 0.3 ? 18 : r > 0.12 ? 12 : 8) : l === 1 ? (r > 0.3 ? 10 : r > 0.12 ? 7 : 5) : 4, o.bend === undefined ? r * 2.6 : o.bend); if (l > 1 || (l === 1 && r < 0.07)) return this; const S = l === 0 ? (r > 0.3 ? 14 : 9) : r > 0.3 ? 8 : 6;
      const ring = (a, d, w, k) => { const q = [a[0] + d[0] * w, a[1] + d[1] * w, a[2] + d[2] * w]; this._along(a, q, (L) => this.lathe(l === 0 || k > 1.4 ? [[r, 0], [r * k, 0], [r * k, L], [r, L]] : [[r * k, 0], [r * k, L]], { seg: S })); }; this.mat(o.clampMat || 'iron');
      for (let i = 0; i + 1 < P.length; i++) { const d = unit(sub(P[i + 1], P[i])), L = len(sub(P[i + 1], P[i])), at = (t) => [P[i][0] + d[0] * t, P[i][1] + d[1] * t, P[i][2] + d[2] * t]; if (!i) ring(at(0), d, r * 0.5, 1.5); if (i === P.length - 2) ring(at(L - r * 0.5), d, r * 0.5, 1.5); const n = Math.floor(L / (o.step || 3)); if (l === 0 || r > 0.1) for (let k = 1; k <= n; k++) { const t = L * k / (n + 1); ring(at(t - r * 0.2), d, r * 0.4, 1.22); if (l === 0 && r > 0.18) ring(at(t - r * 0.05), d, r * 0.1, 1.42); } } return this;
    }
    ball(x, y, z, r, seg, m, half) { if (!this.see(2 * r)) return this; if (m) this.mat(m); const n = r < 0.3 ? 3 : this.lod === 0 ? 8 : this.lod === 1 ? 5 : 3, P = [], from = half ? 0 : -Math.PI / 2; for (let i = 0; i <= n; i++) { const a = from + (Math.PI / 2 - from) * i / n; P.push([i === n || (!half && !i) ? 0 : Math.cos(a) * r, z + Math.sin(a) * r]); } this.mb.push().translate(x, y, 0); this.lathe(P, { seg: r < 0.3 ? Math.min(9, seg || 9) : seg || 10, smooth: true }); this.mb.pop(); return this; }
    cables(a, b, n, sag, o) {
      if (this.lod > 1) return this; o = o || {}; const R = this.rng(a[0], a[1], a[2], b[0]), d = unit(sub(b, a)), s = unit(cross(Math.abs(d[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], d)), N = this.lod === 0 ? 10 : 4, L = len(sub(b, a)); sag = sag === undefined ? 0.12 : sag;
      for (let i = 0; i < n; i++) { const r = 0.030 + R() * 0.035, off = (i - (n - 1) / 2) * 0.10, h = sag * (0.6 + R() * 0.8), c = R(), at = (t) => { const q = lerp(a, b, t); return [q[0] + s[0] * off, q[1] + s[1] * off - 4 * h * t * (1 - t), q[2] + s[2] * off]; }; this.mat(c < 0.62 ? 'rubber' : c < 0.80 ? 'line' : 'iron'); const Q = []; for (let k = 0; k <= N; k++) Q.push(at(k / N)); this._sweep(sag ? Q : [Q[0], Q[N]], r, this.lod === 0 ? 7 : 4, 0); }
      this.mat('iron'); const k = Math.max(2, Math.round(L / 2.5)); for (let i = 0; i <= k; i++) { const q = lerp(a, b, i / k), y = sag ? 4 * sag * 0.95 * (i / k) * (1 - i / k) : 0; if (sag > 0.3 && i && i < k) continue; const w = n * 0.05 + 0.06; this._frame(s, unit(cross(d, s)), d, [q[0], q[1] - y, q[2]], () => this.box(-w, -0.06, -0.05, w, 0.07, 0.05)); } return this;
    }
    // a girder with flanges
    beam(a, b, w, h, m) { h = h || w * 1.4; if (!this.see(w)) return this; this.mat(m || 'iron'); return this._along(a, b, (l) => { if (this.lod > 1) return this.box(-w / 2, -h / 2, 0, w / 2, h / 2, l); const t = Math.min(0.12, h * 0.16); this.box(-w / 2, h / 2 - t, 0, w / 2, h / 2, l); this.box(-w / 2, -h / 2, 0, w / 2, -h / 2 + t, l); this.box(-w * 0.12, -h / 2 + t, 0, w * 0.12, h / 2 - t, l, null, '+x-x+z-z'); }); }
    // a lattice girder: four chords, posts and diagonals
    truss(a, b, w, m) {
      if (!this.see(w)) return this; this.mat(m || 'iron'); return this._along(a, b, (l) => {
        const h = w / 2, c = w * 0.09, n = Math.max(1, Math.round(l / (w * 1.2))), C = [[-h, -h], [h, -h], [h, h], [-h, h]]; for (const q of C) this.box(q[0] - c, q[1] - c, 0, q[0] + c, q[1] + c, l); if (this.lod > 1) return;
        const S = this.lod === 0 ? 6 : 3; for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const p = C[k], q = C[(k + 1) % 4], z0 = l * i / n, z1 = l * (i + 1) / n, f = (i + k) & 1; this.tube([p[0], p[1], f ? z0 : z1], [q[0], q[1], f ? z1 : z0], c * 0.7, c * 0.7, S, null, false); if (this.lod === 0) this.tube([p[0], p[1], z0], [q[0], q[1], z0], c * 0.6, c * 0.6, S, null, false); }
      });
    }

    // ================================================================ ON WALLS: x right, y up, z out
    greebles(x, y, w, h, o) {
      o = o || {}; const l = this.lod, R = this.rng(x, y, w, h), n = Math.round(w * h * (o.n || 0.7)), top = o.h || 0.45, X = x + w, Y = y + h; if (l > 1 && !this.see(Math.min(w, h, 1.2))) return this; this.with({ open: this.mb.open * 0.9 }, () => {
        for (let i = 0; i < n; i++) {
          const a = R(), b = R(), c = R(), d = R(), e = R(), sx = 0.25 + b * b * 1.2, sy = 0.25 + c * c * 1.2, px = x + d * Math.max(0, w - sx), py = y + e * Math.max(0, h - sy), z = top * (0.35 + 0.65 * R()); if (px + sx > X || py + sy > Y || !this.see(Math.max(sx, sy))) continue;
          if (a < 0.42) { this.mat(b < 0.5 ? 'dark' : 'iron', 0.85 + 0.3 * c); this._lump(FLAT, px, py, px + sx, py + sy, 0, z, 0.03); if (l < 2 && sx > 0.6 && sy > 0.6) { this.mat('hull2', 0.8); this._lump(FLAT, px + 0.12, py + 0.12, px + sx - 0.12, py + sy - 0.12, z, z + 0.05, 0.015); } }
          else if (a < 0.58) { this._grate(FLAT, px, py, px + Math.max(0.5, sx), py + Math.max(0.4, sy), z * 0.6, 'dark', 1.1); }
          else if (a < 0.74) { const r = Math.min(sx, sy) * 0.45; this.mb.push().translate(px + r, py + r, 0); this.lathe([[r, 0], [r, z * 0.8], [r * 0.86, z], [r * 0.5, z], [r * 0.42, z * 0.8], [0, z * 0.8]], { seg: 14 }, c < 0.5 ? 'steel' : 'dark'); this.mb.pop(); }
          else if (l < 2) { const r = 0.05 + 0.05 * c, k = z * 0.7 + r; this.pipe(b < 0.5 ? [[px, y, k], [px, py + sy, k], [Math.min(X, px + sx * 1.6), py + sy, k]] : [[x, py, k], [px + sx, py, k], [px + sx, py + sy * 1.4 > Y ? Y : py + sy * 1.4, k]], r, { mat: c < 0.7 ? 'steel' : 'line' }); }
        }
      }); return this;
    }
    vent(x, y, w, h, o) { o = o || {}; if (!this.see(Math.min(w, h))) return this; const x0 = x - w / 2, y0 = y - h / 2; if (this.lod > 1) { this.mb.open *= 0.8; this.mat('grille'); this._q([x0, y0, 0.2], [x0 + w, y0, 0.2], [x0 + w, y0 + h, 0.2], [x0, y0 + h, 0.2]); this.mb.open /= 0.8; return this; } return this._grate(FLAT, x0, y0, x0 + w, y0 + h, 0.16, o.mat || 'hull2', 1); }
    // an opening with lips and a dark throat behind it; the wall needs no hole: the lips stand out by a third of the depth
    intake(x, y, w, h, d, o) {
      o = o || {}; d = d || 0.9; const a = w / 2, b = h / 2, f = Math.min(w, h) * 0.12, z = d * 0.4; if (!this.see(Math.min(w, h))) return this; this.mb.push().translate(x, y, 0); this.mat(o.mat || 'hull2');
      this._lump(FLAT, -a - f, -b - f, a + f, -b, -0.05, z, 0.05); this._lump(FLAT, -a - f, b, a + f, b + f, -0.05, z * 1.3, 0.05); this._lump(FLAT, -a - f, -b, -a, b, -0.05, z * 1.15, 0.05); this._lump(FLAT, a, -b, a + f, b, -0.05, z * 1.15, 0.05);
      const was = this.mb.open; this.mb.open = was * 0.35; this.mat('comp'); this._q([-a, -b, 0.09], [a, -b, 0.09], [a, b, 0.09], [-a, b, 0.09]); this.mat('iron'); if (this.lod < 2) { const n = Math.max(2, Math.round(w / 0.45)); for (let i = 1; i < n; i++) { const p = -a + w * i / n; this.box(p - 0.03, -b, 0.09, p + 0.03, b, z * 0.8, null, '+x-x+z'); } } this.mb.open = was; this.mb.pop(); return this;
    }
    fan(x, y, r, o) {
      o = o || {}; if (!this.see(2 * r)) return this; const l = this.lod, was = this.mb.open; this.mb.push().translate(x, y, 0); this.lathe([[r * 1.16, 0], [r * 1.16, 0.22], [r * 1.08, 0.28], [r, 0.28], [r, 0.03], [0, 0.03]], { seg: 20 }, o.mat || 'hull2'); this.mb.open = was * 0.6; this.mat('iron');
      const n = l === 0 ? 9 : l === 1 ? 6 : 4; this.move({ kind: 'turn', at: [0, 0, 0], axis: [0, 0, 1], speed: o.speed || 0.9 }, () => { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, c = a + 4.6 / n, p = (w, q, z) => [Math.cos(w) * q, Math.sin(w) * q, z]; this._q(p(a, r * 0.16, 0.08), p(a, r * 0.94, 0.08), p(c, r * 0.94, 0.19), p(c, r * 0.16, 0.19)); } this.lathe([[r * 0.2, 0.05], [r * 0.2, 0.2], [0, 0.26]], { seg: 10 }, 'steel'); });
      this.mb.open = was; if (l < 2) { this.mat('steel'); for (let i = 0; i < 2; i++) this.box(i ? -0.025 : -r, i ? -r : -0.025, 0.24, i ? 0.025 : r, i ? r : 0.025, 0.28, null, '+z+x-x+y-y'); if (l === 0) for (const q of [0.4, 0.7]) this.lathe([[r * q + 0.02, 0.25], [r * q + 0.02, 0.28], [r * q - 0.02, 0.28]], { seg: 24 }); } this.mb.pop(); return this;
    }
    hatch(x, y, w, h, o) {
      o = o || {}; if (!this.see(Math.min(w, h))) return this; const a = w / 2, b = h / 2; this.mb.push().translate(x, y, 0); this.mat(o.mat || 'hull2'); this._lump(FLAT, -a, -b, a, b, -0.05, 0.12, 0.03); if (this.lod > 1) { this.mb.pop(); return this; }
      this.mat(o.mat || 'hull', 1.02); this._lump(FLAT, -a + 0.12, -b + 0.12, a - 0.12, b - 0.12, 0.12, 0.19, 0.04); this.mat('steel'); for (const s of [-1, 1]) this.box(-a + 0.02, s * b * 0.55 - 0.08, 0.12, -a + 0.2, s * b * 0.55 + 0.08, 0.25); const r = Math.min(a, b) * 0.34;
      this.lathe([[r, 0.27], [r, 0.31], [r * 0.82, 0.31], [r * 0.82, 0.27]], { seg: 16 }, 'line'); this.mat('steel'); this.box(-r, -0.025, 0.2, r, 0.025, 0.30, null, '+z+y-y'); this.box(-0.025, -r, 0.2, 0.025, r, 0.30, null, '+z+x-x'); this.mb.pop(); return this;
    }
    // a door for people: frame, two leaves with a slit of light, a panel beside it, a lamp above. open: one looks into the room behind
    door(x, foot, w, h, o) {
      o = o || {}; w = w || 1.2; h = h || 2.2; const a = w / 2, l = this.lod; if (!this.see(h * 0.6)) return this; this.mb.push().translate(x, foot, 0);
      if (l > 1) { this.mat('dark'); this._q([-a - 0.2, 0, 0.2], [a + 0.2, 0, 0.2], [a + 0.2, h + 0.2, 0.2], [-a - 0.2, h + 0.2, 0.2]); this.mb.pop(); return this; }
      this.mat('dark'); this._lump(FLAT, -a - 0.22, 0, -a, h + 0.24, -0.05, 0.24, 0.04); this._lump(FLAT, a, 0, a + 0.22, h + 0.24, -0.05, 0.24, 0.04); this._lump(FLAT, -a, h, a, h + 0.24, -0.05, 0.28, 0.04);
      if (o.open) { this._room(-a, 0, a, h, 0.02, 1, 1, o.light, 1, true); } else {
        const was = this.mb.open; this.mb.open = was * 0.8; this.mat(o.mat || 'band', 0.95); for (const s of [-1, 1]) { const x0 = s < 0 ? -a : 0.015, x1 = s < 0 ? -0.015 : a; this._lump(FLAT, x0, 0.04, x1, h, 0, 0.10, 0.03); this.mat('hull2', 0.8); this._lump(FLAT, x0 + 0.06, 0.10, x1 - 0.06, h * 0.40, 0.10, 0.13, 0.02); this.mat(o.mat || 'band', 0.95); }
        this.mat('window'); const R = this.rng(x, foot, 3), u = Math.floor(R() * 50), v = Math.floor(R() * 50); for (const s of [-1, 1]) this._uv([s < 0 ? -a * 0.62 : a * 0.25, h * 0.60, 0.105], [s < 0 ? -a * 0.25 : a * 0.62, h * 0.60, 0.105], [s < 0 ? -a * 0.25 : a * 0.62, h * 0.84, 0.105], [s < 0 ? -a * 0.62 : a * 0.25, h * 0.84, 0.105], u, v, u + 1, v + 1); this.mb.open = was;
      }
      this.mat('dark'); this._lump(FLAT, a + 0.34, 1.05, a + 0.56, 1.42, -0.05, 0.12, 0.02); this.mat('green'); this.box(a + 0.39, 1.31, 0.12, a + 0.51, 1.37, 0.13, null, '+z'); this.mat('stripe'); this.box(-a, 0, 0, a, 0.045, 0.34, null, '+y+z'); this.mb.pop(); if (o.lamp !== false) this.lamp(x, foot + h + 0.42, 'wall', { color: o.lamp || 'light' }); return this;
    }
    // what one sees through an opening: rooms across, storeys. The picture is a room with depth (material window); air: no pane in it
    _room(x0, y0, x1, y1, z, nx, ny, light, shade, air) { const R = this.rng(x0, y0, x1, 9), u = Math.floor(R() * 40), v = Math.floor(R() * 40); if (light) { const c = this.colour(light); this.mb.setMaterial(c[0], c[1], c[2], 1, 0, 0.1, 1, 20); } else this.mat('window', shade); if (air) this.mb.mat[2] = 0; return this._uv([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], u, v, u + nx, v + ny); }
    // a gate for machines: a frame, lying segments, striped foot, a lamp on each side. open 0..1: how far it is up
    gate(x, foot, w, h, o) {
      o = o || {}; const a = w / 2, l = this.lod, f = Math.min(0.5, w * 0.08), up = o.open || 0; if (!this.see(Math.min(w, h))) return this; this.mb.push().translate(x, foot, 0); this.mat('dark'); this._lump(FLAT, -a - f, 0, -a, h + f, -0.05, 0.42, 0.06); this._lump(FLAT, a, 0, a + f, h + f, -0.05, 0.42, 0.06); this._lump(FLAT, -a, h, a, h + f, -0.05, 0.50, 0.06);
      if (l > 1) { this.mat(o.mat || 'band', 0.9); this._q([-a, h * up, 0.2], [a, h * up, 0.2], [a, h, 0.2], [-a, h, 0.2]); if (up) this._room(-a, 0, a, h * up, 0.1, Math.max(1, Math.round(w / 6)), 1, o.light, 1, true); this.mb.pop(); return this; }
      const n = Math.max(3, Math.round(h / 0.75)), s = h / n, was = this.mb.open; this.mb.open = was * 0.85; for (let i = 0; i < n; i++) { const y0 = i * s + h * up; if (y0 >= h - 0.05) break; const y1 = Math.min(h, y0 + s); this.mat(o.mat || 'band', 0.93 + 0.05 * (i & 1)); this._lump(FLAT, -a, y0 + 0.02, a, y1 - 0.02, 0, 0.12, 0.04); if (y1 - y0 > s * 0.9) { this.mat(o.mat || 'band', 0.80); this._lump(FLAT, -a + 0.2, y0 + s * 0.28, a - 0.2, y0 + s * 0.42, 0.12, 0.17, 0.02); this._lump(FLAT, -a + 0.2, y0 + s * 0.58, a - 0.2, y0 + s * 0.72, 0.12, 0.17, 0.02); } }
      if (up) this._room(-a, 0, a, h * up, 0.02, Math.max(1, Math.round(w / 6)), 1, o.light, 1, true), this._note([0, h * up * 0.5, 1.6], o.light || 'window', 0.45, w * 1.6, 0); this.mb.open = was; if (up < 0.8) { this.mat('stripe'); this._lump(FLAT, -a, h * up + 0.02, a, h * up + 0.30, 0.10, 0.20, 0.02); } this.mb.pop();
      this.lamp(x - a - f / 2, foot + h * 0.72, 'nav', { color: 'amber', program: 'blink', out: 0.42 }).lamp(x + a + f / 2, foot + h * 0.72, 'nav', { color: 'amber', program: 'blink', phase: 0.5, out: 0.42 }); return this;
    }
    // a window with its frame; o: rooms (across), storeys, light (colour of its lamp)
    window(x, y, w, h, o) {
      o = o || {}; if (!this.see(Math.max(w, h) * 0.7)) return this; const a = w / 2, b = h / 2, f = Math.min(0.12, Math.min(w, h) * 0.12), z = o.out || 0.10; this.mb.push().translate(x, y, 0); if (this.lod < 2) { this.mat(o.mat || 'dark'); this._lump(FLAT, -a - f, -b - f, a + f, -b, -0.05, z + 0.16, 0.03); this._lump(FLAT, -a - f, b, a + f, b + f, -0.05, z + 0.20, 0.03); this._lump(FLAT, -a - f, -b, -a, b, -0.05, z + 0.12, 0.03); this._lump(FLAT, a, -b, a + f, b, -0.05, z + 0.12, 0.03); }
      this._room(-a, -b, a, b, this.lod > 1 ? 0.25 : z, o.rooms || Math.max(1, Math.round(w / Math.max(1.6, h * 1.3))), o.storeys || 1, o.light); this.mb.pop(); return this;
    }
    // a row of n windows from x on, w wide, gap apart; from afar one band
    windows(x, y, n, o) {
      o = o || {}; const w = o.w || 1.3, h = o.h || 1.1, g = o.gap === undefined ? 0.5 : o.gap; if (this.lod < 2) { for (let i = 0; i < n; i++) this.window(x + i * (w + g), y, w, h, Object.assign({ rooms: 1 }, o)); return this; }
      const L = n * w + (n - 1) * g; if (!this.see(Math.max(L * 0.5, h))) return this; return this._room(x - w / 2, y - h / 2, x - w / 2 + L, y + h / 2, 0.25, n, 1, o.light, w / (w + g) * (h > this._miss * 0.4 ? 1 : 0.8));
    }
    // a long lamp in its housing
    strip(x, y, w, h, colour, o) {
      o = o || {}; const a = w / 2, b = h / 2, m = colour || 'light'; if (!this.see(Math.max(w, h) * 0.6)) return this; const was = this.mb.lamp; this.mb.push().translate(x, y, 0); if (this.lod < 2) { this.mat('dark'); this._lump(FLAT, -a - 0.07, -b - 0.07, a + 0.07, b + 0.07, -0.05, 0.10, 0.03); } this.mb.lamp = o.program ? SF.lamp(o.program, o.phase) : 0;
      this.mat(m); const z = this.lod < 2 ? 0.115 : 0.25; this._q([-a, -b, z], [a, -b, z], [a, b, z], [-a, b, z]); this.mb.pop(); const n = Math.max(1, Math.round(w / 6)); for (let i = 0; i < n; i++) this._note([x - a + w * (i + 0.5) / n, y, 0.9], m, (o.power || 0.40) * Math.min(1.5, Math.sqrt(w * h / n) + 0.3), o.radius || 9, this.mb.lamp); this.mb.lamp = was; return this;
    }
    _note(p, colour, power, radius, lamp) { const m = this.mb.stack[this.mb.stack.length - 1], c = this.colour(colour); this.lamps.push({ at: [0, 1, 2].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]), color: c.map((v) => Math.pow(v, 2.2)), power, radius, lamp: lamp || 0 }); }
    // kinds: wall (a bulkhead lamp in its cage), nav (a dome, seen from afar), dot (an indicator), flood (a lamp on a bracket that looks down). o: color, program, phase, power, out
    lamp(x, y, kind, o) {
      o = o || {}; kind = kind || 'wall'; const l = this.lod, c = o.color || (kind === 'nav' ? 'red' : 'light'), z = o.out || 0, was = this.mb.lamp, code = o.program ? SF.lamp(o.program, o.phase) : 0, big = this._miss * 0.45, small = this.mb.miss && kind !== 'wall'; this.mb.push().translate(x, y, z);
      if (l > 1) { if (kind === 'nav' || kind === 'flood' || small) { this.mb.lamp = code; this.mat(c); const s = Math.max(o.r || 0.2, big), h = small ? 0.12 : 0.4; this._q([-s, -s, h], [s, -s, h], [s, s, h], [-s, s, h]); this.mb.lamp = was; } }
      else if (kind === 'nav') { const r = o.r || 0.17; this.lathe([[r * 1.5, 0], [r * 1.5, r * 0.4], [r * 1.1, r * 0.7]], { seg: 12 }, 'dark'); this.mb.lamp = code; this.ball(0, 0, r * 0.6, r, 12, c, true); this.mb.lamp = was; }
      else if (kind === 'dot') { const r = o.r || 0.06; this.mb.lamp = code; this.mat(c); this._lump(FLAT, -r, -r, r, r, 0, 0.13, 0.02); this.mb.lamp = was; }
      else if (kind === 'flood') { this.mat('iron'); this.box(-0.05, -0.05, 0, 0.05, 0.05, 0.42); this.mb.push().translate(0, 0, 0.5).rotateX(o.tilt === undefined ? 0.7 : o.tilt); this.slab(-0.34, -0.22, -0.16, 0.34, 0.22, 0.12, 0.04, 'dark'); this.mb.lamp = code; this.mat(c); this._q([-0.28, -0.16, 0.125], [0.28, -0.16, 0.125], [0.28, 0.16, 0.125], [-0.28, 0.16, 0.125]); this.mb.lamp = was; this.mb.pop(); }
      else { this.mat('dark'); this._lump(FLAT, -0.26, -0.11, 0.26, 0.11, -0.05, 0.09, 0.03); this.mb.lamp = code; this.mat(c); this._lump(FLAT, -0.20, -0.06, 0.20, 0.06, 0.09, 0.20, 0.03); this.mb.lamp = was; this.mat('iron'); if (l === 0) for (const q of [-0.12, 0, 0.12]) { this.box(q - 0.012, -0.10, 0.09, q + 0.012, 0.10, 0.23, null, '+z+x-x+y-y'); } else this.box(-0.24, 0.07, 0.05, 0.24, 0.10, 0.26, null, '+z+y-y'); }
      this.mb.pop(); if (kind !== 'dot') this._note([x, y - (kind === 'nav' ? 0 : 0.35), z + (kind === 'flood' ? 1.4 : 0.8)], c, o.power === undefined ? (kind === 'flood' ? 0.8 : kind === 'nav' ? 0.25 : 0.32) : o.power, o.radius || (kind === 'flood' ? 16 : 7), code); return this;
    }
    // a sign: a digit, or a name of SF.SIGNS (sf_model_mats.js). paint and plate: material names or colours; plate null = painted straight on the hull, or on another material: on: 'deck'
    sign(x, y, w, h, name, o) {
      o = o || {}; if (!this.see(Math.min(w, h) * 1.4)) return this; const c = SF.SIGNS[name] || 0, a = w / 2, b = h / 2, p = this.colour(o.paint || 'line'), pl = this.colour(o.plate || o.on || 'hull'), u = c % 8, v = c >> 3, z = o.out === undefined ? 0.10 : o.out, k = o.crop || 0; this.mb.push().translate(x, y, 0).rotateZ(o.turn || 0); if (o.plate && this.lod < 2) { this.mat(o.plate); this._lump(FLAT, -a, -b, a, b, -0.02, z - 0.005, 0.02); }
      this.mb.setMaterial(p[0], p[1], p[2], 1, SF.packColor(pl), 0.5, 0, 21); this._uv([-a, -b, z], [a, -b, z], [a, b, z], [-a, b, z], (u + k) / 8, (v + 0.02) / 8, (u + 1 - k) / 8, (v + 0.98) / 8); this.mb.pop(); return this;
    }
    number(x, y, h, text, o) { text = String(text); const w = h * 0.70; for (let i = 0; i < text.length; i++) if (text[i] !== ' ') this.sign(x + (i - (text.length - 1) / 2) * w, y, w, h, text[i], Object.assign({ crop: 0.15, paint: 'band' }, o)); return this; }
    stripes(x, foot, w, h, o) { o = o || {}; if (!this.see(Math.max(h * 2, w * 0.2))) return this; this.mat('stripe'); return this._lump(FLAT, x - w / 2, foot, x + w / 2, foot + h, -0.02, o.out || 0.10, 0.02); }
    ribs(x, y, w, h, n, o) { o = o || {}; const s = w / n, t = o.w || Math.min(0.35, s * 0.4); if (!this.see(t * 2)) return this; this.mat(o.mat || 'hull2'); for (let i = 0; i < n; i++) { const p = x - w / 2 + s * (i + 0.5); this._lump(FLAT, p - t / 2, y - h / 2, p + t / 2, y + h / 2, -0.05, o.h || 0.25, 0.05); } return this; }
    pad(x, y, w, h, o) { o = o || {}; if (!this.see(Math.max(w, h))) return this; this.mat(o.mat || 'hull2'); this._lump(FLAT, x - w / 2, y - h / 2, x + w / 2, y + h / 2, -0.05, o.h || 0.3, o.b || 0.08); return this; }
    ladder(x, foot, h, o) {
      if (this.lod > 1) return this; o = o || {}; const l = this.lod, z = o.out || 0.24, n = Math.floor(h / 0.30); this.mb.push().translate(x, foot, 0); this.mat(o.mat || 'steel'); if (l === 0) for (const s of [-0.24, 0.24]) this.tube([s, 0, z], [s, h, z], 0.028, 0.028, 8); else for (const s of [-0.24, 0.24]) this.box(s - 0.025, 0, z - 0.03, s + 0.025, h, z + 0.03, null, '+x-x+z');
      for (let i = 0; i < n; i++) { const y = 0.24 + i * 0.30; if (l === 0) this.tube([-0.24, y, z], [0.24, y, z], 0.016, 0.016, 6, null, false); else { this._q([-0.24, y - 0.018, z], [0.24, y - 0.018, z], [0.24, y + 0.018, z + 0.01], [-0.24, y + 0.018, z + 0.01]); this._q([-0.24, y + 0.018, z + 0.01], [0.24, y + 0.018, z + 0.01], [0.24, y + 0.018, z - 0.02], [-0.24, y + 0.018, z - 0.02]); } }
      for (let y = 0.5; y < h; y += 2.4) for (const s of [-0.24, 0.24]) this.box(s - 0.02, y - 0.03, 0, s + 0.02, y + 0.03, z, null, '+x-x+y-y');
      if (o.cage !== false && h > 4.4 && l === 0) { for (let y = 2.4; y < h; y += 0.9) for (let i = 0; i < 8; i++) { const a = -0.35 + i / 8 * 3.84, c = a + 3.84 / 8, p = (q) => [Math.cos(q) * 0.36, y, z + 0.16 + Math.sin(q) * 0.36]; this.tube(p(a), p(c), 0.013, 0.013, 5, null, false); } for (let i = 0; i < 5; i++) { const a = 0.1 + i / 4 * 2.94; this.tube([Math.cos(a) * 0.36, 2.4, z + 0.16 + Math.sin(a) * 0.36], [Math.cos(a) * 0.36, h, z + 0.16 + Math.sin(a) * 0.36], 0.011, 0.011, 5, null, false); } }
      this.mb.pop(); return this;
    }
    // an engine's nozzle that looks out of the wall: ring, bell with ribs, heat-stained inside, a glow deep in the throat. o: glow (false: cold), flat (six corners)
    bell(x, y, r, L, o) {
      o = o || {}; if (!this.see(r * 2)) return this; const l = this.lod, tiny = r < 0.7, S = l === 0 ? (tiny ? 14 : r < 2 ? 26 : 40) : l === 1 ? (tiny ? 9 : r < 2 ? 14 : 24) : 14, flat = o.flat === undefined ? this.foe : o.flat, q = { seg: flat ? 6 : S, flat, turn: 0.5 }, was = this.mb.open; this.mb.push().translate(x, y, 0);
      this.lathe([[r * 1.12, -0.1], [r * 1.12, L * 0.16], [r * 1.02, L * 0.22], [r * 0.84, L * 0.24]], q, 'hull2'); this.lathe([[r * 0.80, L * 0.2], [r * 0.90, L * 0.55], [r * 0.99, L * 0.95], [r, L]], q, 'iron'); this.lathe([[r, L], [r * 0.93, L]], q, 'steel');
      this.mb.open = was * 0.7; this.lathe([[r * 0.93, L], [r * 0.80, L * 0.55], [r * 0.58, L * 0.24]], Object.assign({ vLen: -L * 0.8 }, q), 'heat'); this.mb.open = was * 0.4; this.lathe([[r * 0.58, L * 0.24], [r * 0.52, L * 0.12], [0, L * 0.12]], q, 'iron', 0.6);
      if (l < 2) {
        const n = tiny ? 0 : flat ? 6 : l === 0 ? 20 : 10; this.mat('steel', 0.9); this.mb.open = was; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 6.2832, k = flat ? 0.866 : 1; this.mb.push().rotateZ(a); this.wedge([[r * 0.80 * k, -0.04, L * 0.22], [r * 0.97 * k, -0.04, L * 0.22], [r * 0.97 * k, 0.04, L * 0.22], [r * 0.80 * k, 0.04, L * 0.22]], [[r * 0.94 * k, -0.03, L * 0.86], [r * 1.02 * k, -0.03, L * 0.86], [r * 1.02 * k, 0.03, L * 0.86], [r * 0.94 * k, 0.03, L * 0.86]]); this.mb.pop(); }
        for (const z of tiny ? [] : l === 0 ? [0.36, 0.52, 0.68, 0.84] : [0.6]) { const w = r * (0.80 + 0.20 * z) * 1.02; this.lathe([[w, L * z - 0.05], [w + 0.05, L * z - 0.03], [w + 0.05, L * z + 0.03], [w, L * z + 0.05]], q, 'iron'); } this.mb.open = was * 0.4; const m = tiny ? 0 : flat ? 6 : 12; this.mat('steel', 0.8); for (let i = 0; i < m; i++) { this.mb.push().rotateZ(i / m * 6.2832); this.box(r * 0.20, -0.03, L * 0.12, r * 0.53, 0.03, L * 0.20, null, '+z+y-y'); this.mb.pop(); } this.lathe([[r * 0.2, L * 0.12], [r * 0.2, L * 0.24], [0, L * 0.34]], { seg: 12 }, 'heat');
      }
      if (o.glow !== false) { this.mb.open = 1; const c = o.glow || 'light'; this.mat(c, 1); this.lathe([[r * 0.50, L * 0.135], [r * 0.22, L * 0.135]], q); } this.mb.open = was; this.mb.pop(); return this;
    }

    // ================================================================ STANDING: x right, y up, z towards you
    rail(P, o) {
      if (this.lod > 1) return this; o = o || {}; const h = o.h || 1.05, l = this.lod, r = 0.024, m = o.mat || 'line'; for (let i = 0; i + 1 < P.length; i++) {
        const a = P[i], b = P[i + 1], L = len(sub(b, a)), n = Math.max(1, Math.round(L / 1.6)), up = (p, y) => [p[0], p[1] + y, p[2]]; for (let k = i ? 1 : 0; k <= n; k++) { const q = lerp(a, b, k / n); this.mat(m, 0.9); if (l === 0) { this.tube(q, up(q, h), r * 1.1, r * 1.1, 6, null, false); this.box(q[0] - 0.07, q[1], q[2] - 0.07, q[0] + 0.07, q[1] + 0.02, q[2] + 0.07); } else this.tube(q, up(q, h), r * 1.3, r * 1.3, 4, null, false); }
        this.mat(m); for (const y of l === 0 ? [h, h * 0.66, h * 0.34] : [h, h * 0.52]) this.tube(up(a, y), up(b, y), y === h ? r * 1.2 : r * 0.8, y === h ? r * 1.2 : r * 0.8, l === 0 ? 6 : 3, null, false); if (l === 0) { this.mat('iron'); const d = unit(sub(b, a)), s = unit(cross([0, 1, 0], d)); this._frame(s, [0, 1, 0], d, a, () => this.box(-0.012, 0.02, 0, 0.012, 0.13, L)); }
      } return this;
    }
    stairs(x, y, z, w, h, L, o) {      // up and away from you (towards -z)
      o = o || {}; const a = w / 2; if (!this.see(w)) return this; this.mb.push().translate(x, y, z); const n = Math.max(2, Math.round(h / 0.19)); if (this.lod > 1) this.wedge([[-a, 0, 0], [-a, 0, -L], [-a, h, -L]], [[a, 0, 0], [a, 0, -L], [a, h, -L]], 'deck'); else {
        for (let i = 0; i < n; i++) { const y1 = h * (i + 1) / n, z0 = -L * i / n, z1 = -L * (i + 1) / n; this.mat('deck'); this.box(-a, y1 - 0.05, z1, a, y1, z0 + 0.03, null, '+y+z-y'); if (this.lod === 0) { this.mat('line'); this.box(-a, y1 - 0.012, z0 - 0.02, a, y1 + 0.004, z0 + 0.032, null, '+y+z'); } }
        for (const s of [-1, 1]) { this.mat('iron'); const p = s * (a + 0.04); this.wedge([[p - 0.03, -0.0, 0.10], [p - 0.03, -0.0, -0.16], [p - 0.03, h - 0.14, -L], [p - 0.03, h + 0.10, -L]], [[p + 0.03, 0, 0.10], [p + 0.03, 0, -0.16], [p + 0.03, h - 0.14, -L], [p + 0.03, h + 0.10, -L]]); if (o.rail !== false) this.rail([[p, 0.05, 0], [p, h, -L]]); }
      } this.mb.pop(); return this;
    }
    mast(x, y, z, h, o) {
      o = o || {}; const l = this.lod, r = o.r || h * 0.018 + 0.03; if (!this.see(h * 0.4)) return this; this.mb.push().translate(x, y, z); if (l < 2) { this.slab(-r * 4, 0, -r * 4, r * 4, 0.16, r * 4, 0.04, 'dark'); if (l === 0) for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.785; this.tube([Math.cos(a) * r * 4.5, 0.1, Math.sin(a) * r * 4.5], [0, h * 0.24, 0], 0.025, 0.025, 6, 'iron', false); } }
      const S = [[0, 1], [0.42, 0.72], [0.74, 0.46], [1, 0.22]]; this.mat('steel'); for (let i = 0; i < 3; i++) this.tube([0, h * S[i][0], 0], [0, h * S[i + 1][0], 0], r * S[i][1], r * S[i][1] * 0.92, 10);
      if (l < 2) { this.mat('iron'); for (const [f, w] of [[0.44, 0.13], [0.60, 0.10], [0.76, 0.07]]) { this.box(-h * w, h * f, -0.04, h * w, h * f + 0.07, 0.04); for (const s of [-1, 1]) this.tube([s * h * w, h * f - h * 0.05, 0], [s * h * w, h * f + h * 0.07, 0], 0.03, 0.03, 6); } this.ladder(0, 0.2, h * 0.42, { out: r + 0.06, cage: false }); if (l === 0) { this.dish(h * 0.09, h * 0.5, 0.05, h * 0.05, { still: true }); this.cables([r + 0.03, h * 0.72, 0.02], [r + 0.03, 0.2, 0.02], 2, 0); } }
      this.mb.pop(); return o.beacon === false ? this : this.at(x, y + h, z, 0, () => this.beacon(0, 0, 0, 'red', { program: 'blink', r: 0.12 }));
    }
    beacon(x, y, z, colour, o) {
      o = o || {}; const r = o.r || 0.15, c = colour || 'amber', was = this.mb.lamp, code = SF.lamp(o.program || 'beacon', o.phase); this.mb.push().translate(x, y, z).rotateX(-Math.PI / 2); if (this.lod > 1) { const s = Math.max(r, this._miss * 0.4); this.mb.lamp = code; this.box(-s, -s, 0, s, s, s * 2, c); }
      else { this.lathe([[r * 1.3, 0], [r * 1.3, r * 0.5], [r, r * 0.7]], { seg: 12 }, 'dark'); this.mb.lamp = code; this.lathe([[r, r * 0.7], [r, r * 1.5], [r * 0.7, r * 2.1], [0, r * 2.3]], { seg: 12, smooth: true }, c); } this.mb.lamp = was; this._note([0, 0, r * 2 + 0.5], c, o.power || 0.40, o.radius || 9, code); this.mb.pop(); return this;
    }
    // a parabolic dish on its yoke; turns slowly, every object with its own phase
    dish(x, y, z, r, o) {
      o = o || {}; if (!this.see(r * 1.6)) return this; const l = this.lod, t = o.tilt === undefined ? 0.6 : o.tilt, up = r * 0.95; this.mb.push().translate(x, y, z); if (l < 2) { this.mb.push().rotateX(-Math.PI / 2); this.lathe([[r * 0.42, 0], [r * 0.42, 0.12], [r * 0.26, 0.2], [r * 0.20, up * 0.55], [r * 0.28, up * 0.60], [r * 0.28, up * 0.66], [0, up * 0.66]], { seg: 14 }, 'hull2'); this.mb.pop(); } else if (this.see(r)) this.tube([0, 0, 0], [0, up * 0.7, 0], r * 0.2, r * 0.2, 6, 'hull2');
      const draw = () => {
        this.mat('iron'); if (l < 2) for (const s of [-1, 1]) this.box(s * r * 0.30 - 0.06, up * 0.6, -r * 0.12, s * r * 0.30 + 0.06, up * 1.12, r * 0.12); this.mb.push().translate(0, up, 0).rotateX(-t); const P = [], n = l === 0 ? 7 : l === 1 ? 4 : 2; for (let i = 0; i <= n; i++) { const q = i / n; P.push([r * q, r * 0.28 * q * q]); }
        const T = r * 0.06, F = P.slice().reverse().map((p) => [p[0], p[1] + T]); this.lathe(P, { seg: 22, smooth: true }, 'hull', 0.86); this.lathe([[r, r * 0.28], [r * 1.02, r * 0.28 + T * 0.5], [r, r * 0.28 + T]], { seg: 22 }, 'hull2'); this.lathe(F, { seg: 22, smooth: true }, 'hull', 1.04);
        if (l < 2) { this.lathe([[0, -r * 0.14], [r * 0.16, -r * 0.14], [r * 0.2, 0.02]], { seg: 10 }, 'dark'); const f = [0, 0, r * 0.92]; for (let i = 0; i < 3; i++) { const a = i * 2.0944 + 0.52; this.tube([Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9, r * 0.28], f, 0.02 + r * 0.008, 0.02 + r * 0.008, l === 0 ? 6 : 3, 'iron', false); } this.lathe([[0, r * 0.82], [r * 0.07, r * 0.84], [r * 0.07, r * 0.98], [0, r * 1.0]], { seg: 8 }, 'line'); } this.mb.pop();
      };
      if (o.still) draw(); else this.move({ kind: o.kind || 'turn', at: [0, 0, 0], axis: [0, 1, 0], speed: o.speed || 0.045, amp: o.amp || 0 }, draw); this.mb.pop(); return this;
    }
    // a turning bar aerial
    radar(x, y, z, w, o) {
      o = o || {}; if (!this.see(w * 0.8)) return this; const l = this.lod, h = w * 0.34; this.mb.push().translate(x, y, z); if (l < 2) { this.mb.push().rotateX(-Math.PI / 2); this.lathe([[w * 0.13, 0], [w * 0.13, 0.1], [w * 0.07, h * 0.4], [w * 0.09, h * 0.72], [0, h * 0.72]], { seg: 12 }, 'hull2'); this.mb.pop(); }
      this.move({ kind: 'turn', at: [0, 0, 0], axis: [0, 1, 0], speed: o.speed || 0.34 }, () => {
        const a = w / 2, n = l === 0 ? 12 : l === 1 ? 6 : 2, y0 = h * 0.72, y1 = h * 1.14, d = (t) => w * 0.10 * t * t, F = [], t = 0.05 + w * 0.008; for (let i = 0; i <= n; i++) { const q = -1 + 2 * i / n; F.push([[q * a, y0, d(q)], [q * a, y1, d(q) + w * 0.035], [q * a, y1, d(q) + w * 0.035 - t], [q * a, y0, d(q) - t]]); }
        for (let i = 0; i < n; i++) { const A = F[i], B = F[i + 1], ou = i * 0.31; this.mat('grille'); this._q(A[0], B[0], B[1], A[1], ou); this.mat('hull2'); this._q(B[3], A[3], A[2], B[2], ou); this._q(A[1], B[1], B[2], A[2], ou); this._q(A[3], B[3], B[0], A[0], ou); } const A = F[0], B = F[n]; this._q(A[3], A[0], A[1], A[2]); this._q(B[0], B[3], B[2], B[1]);
        if (l < 2) { for (const k of [0, 1]) { this.mat('hull'); this._sweep(F.map((f) => [f[k][0], f[k][1], f[k][2] - t / 2]), 0.04 + w * 0.006, l === 0 ? 10 : 5, 0); } this.slab(-w * 0.10, h * 0.66, -w * 0.13, w * 0.10, h * 1.0, -t, 0.03, 'dark'); this.mat('iron'); for (const s of [-1, 1]) this.tube([s * w * 0.06, h * 0.80, -t], [0, h * 0.86, w * 0.20], 0.025, 0.025, 6, 'iron', false); this.box(-w * 0.05, h * 0.82, w * 0.19, w * 0.05, h * 0.90, w * 0.24, 'line'); }
      }); this.mb.pop(); return this;
    }
    tank(x, y, z, r, h, o) {
      o = o || {}; if (!this.see(r * 2)) return this; const l = this.lod; this.mb.push().translate(x, y, z).rotateX(-Math.PI / 2); this.lathe([[r * 1.08, 0], [r * 1.08, 0.14], [r, 0.2], [r, h - r * 0.34], [r * 0.90, h - r * 0.13], [r * 0.62, h - r * 0.02], [0, h]], { seg: 24 }, o.mat || 'hull');
      if (l < 2) { for (const f of [0.3, 0.62]) this.lathe([[r, h * f], [r * 1.03, h * f + 0.03], [r * 1.03, h * f + 0.13], [r, h * f + 0.16]], { seg: 24 }, 'band'); this.lathe([[r * 0.24, h - r * 0.05], [r * 0.24, h + 0.16], [0, h + 0.18]], { seg: 12 }, 'steel'); } this.mb.pop(); if (l < 2) { this.mb.push().translate(x, y, z); this.on([0, 0, r], '+z', () => this.ladder(0, 0.15, h - r * 0.2, { out: 0.2, cage: false }).sign(-r * 0.0 + 0.62 * r, h * 0.46, Math.min(0.7, r * 0.5), Math.min(0.7, r * 0.5), o.sign || 'flame', { plate: 'line', paint: [0.05, 0.05, 0.05], out: -r * 0.12 + 0.02 })); this.pipe([[r * 0.8, 0.35, 0], [r * 1.5, 0.35, 0], [r * 1.5, 0, 0]], Math.min(0.16, r * 0.1)); this.mb.pop(); } return this;
    }
    crate(x, y, z, s, o) {
      o = o || {}; const [w, h, d] = Array.isArray(s) ? s : [s, s * 0.8, s * 0.9]; if (!this.see(Math.max(w, h, d))) return this; const R = this.rng(x, y, z, w), c = o.mat || ['band', 'line', 'hull2', 'dark'][Math.floor(R() * 4)], a = w / 2, b = d / 2, f = Math.min(0.09, w * 0.08), l = this.lod; this.mb.push().translate(x, y, z).rotateY(o.yaw === undefined ? (R() - 0.5) * 0.3 : o.yaw);
      if (l > 1) { this.box(-a, 0, -b, a, h, b, c, '+x-x+y+z-z'); this.mb.pop(); return this; } this.box(-a + 0.03, 0.05, -b + 0.03, a - 0.03, h - 0.03, b - 0.03, c, '+x-x+y+z-z', 0.92); const t = 0.02; for (const i of [-1, 1]) for (const k of [-1, 1]) this.slab(i > 0 ? a - f : -a, 0, k > 0 ? b - f : -b, i > 0 ? a : -a + f, h, k > 0 ? b : -b + f, t, c, 0.75);
      for (const q of [0, h - f]) { for (const k of [-1, 1]) { this.slab(-a + f, q, k > 0 ? b - f : -b, a - f, q + f, k > 0 ? b : -b + f, t, c, 0.75); this.slab(k > 0 ? a - f : -a, q, -b + f, k > 0 ? a : -a + f, q + f, b - f, t, c, 0.75); } }
      this.on([0, h * 0.5, b - 0.03], '+z', () => { this.sign(-w * 0.2, 0, Math.min(w, h) * 0.42, Math.min(w, h) * 0.42, ['arrow', 'danger', 'drop', 'code1', 'hook'][Math.floor(R() * 5)], { plate: null, paint: [0.05, 0.05, 0.055], out: 0.02 }); if (w > 1) this.sign(w * 0.22, -h * 0.08, w * 0.24, w * 0.24, 'note' + Math.floor(R() * 4), { plate: 'paper', paint: [0.06, 0.06, 0.07], out: 0.03 }); }); this.mb.pop(); return this;
    }
    barrel(x, y, z, o) { o = o || {}; if (!this.see(0.9)) return this; const R = this.rng(x, y, z), c = o.mat || ['band', 'line', 'dark'][Math.floor(R() * 3)]; this.mb.push().translate(x, y, z).rotateX(-Math.PI / 2); this.lathe(this.lod === 0 ? [[0.30, 0], [0.30, 0.28], [0.32, 0.30], [0.30, 0.32], [0.30, 0.58], [0.32, 0.60], [0.30, 0.62], [0.30, 0.90], [0.28, 0.90], [0.27, 0.87], [0, 0.87]] : [[0.30, 0], [0.31, 0.45], [0.30, 0.90], [0.27, 0.87], [0, 0.87]], { seg: this.lod === 0 ? 16 : 11 }, c); if (this.lod < 2) this.mb.translate(0.14, 0.05, 0).rotateZ(0), this.lathe([[0.045, 0.86], [0.045, 0.90], [0, 0.90]], { seg: 8 }, 'steel'); this.mb.pop(); return this; }
    // a leg with two wheels, h = height of its joint; o: wheels false = a foot plate
    gear(x, y, z, h, o) {
      o = o || {}; if (!this.see(h * 0.7)) return this; const r = h * 0.17, l = this.lod; this.mb.push().translate(x, y, z); this.tube([0, h, 0], [0, h * 0.45, 0], h * 0.075, h * 0.075, 12, 'hull2'); this.tube([0, h * 0.47, 0], [0, r, 0], h * 0.048, h * 0.048, 12, 'steel'); if (l < 2) { this.tube([0, h * 0.62, -h * 0.06], [0, h * 0.96, -h * 0.42], h * 0.035, h * 0.035, 8, 'steel'); this.box(-h * 0.02, h * 0.22, h * 0.05, h * 0.02, h * 0.50, h * 0.12, 'iron'); this.lathe([[0, 0]], {}); }
      if (o.wheels === false) this.slab(-r * 1.6, 0, -r * 1.6, r * 1.6, r * 0.45, r * 1.6, 0.05, 'iron'); else { this.tube([-r * 1.15, r, 0], [r * 1.15, r, 0], r * 0.22, r * 0.22, 8, 'steel'); for (const s of [-1, 1]) this.on([s * r * 0.42, r, 0], s > 0 ? '+x' : '-x', () => { const q = r < 0.3, S = l ? (q ? 9 : 14) : q ? 14 : 20; this.lathe(l && q ? [[r * 0.86, 0], [r, r * 0.28], [r * 0.82, r * 0.60], [r * 0.56, r * 0.60]] : [[r * 0.80, 0], [r * 0.98, r * 0.10], [r, r * 0.28], [r * 0.98, r * 0.50], [r * 0.82, r * 0.60], [r * 0.56, r * 0.60]], { seg: S }, 'rubber'); this.lathe(l && q ? [[r * 0.56, r * 0.60], [r * 0.3, r * 0.46], [0, r * 0.62]] : [[r * 0.56, r * 0.60], [r * 0.50, r * 0.46], [r * 0.22, r * 0.46], [r * 0.18, r * 0.66], [0, r * 0.66]], { seg: S }, 'steel'); }); } this.mb.pop(); return this;
    }
    // an overhead crane: two rails along z (length run), a bridge between them that travels, its trolley and hook. y = height of the rails
    crane(x, y, z, span, h, run, o) {
      o = o || {}; const a = span / 2, l = this.lod, b = run / 2; if (!this.see(span * 0.3)) return this; this.mb.push().translate(x, y, z); for (const s of [-1, 1]) this.beam([s * a, 0, -b], [s * a, 0, b], 0.22, 0.34, 'iron'); const t = o.at === undefined ? 0.2 : o.at;
      this.move({ kind: 'slide', at: [0, 0, 0], axis: [0, 0, 1], amp: run - 2.4, speed: o.speed || 0.018, wait: 0.12, phase: o.phase || 0 }, () => {
        this.mb.push().translate(0, 0, -b + 1.2); this.mat('line'); for (const s of [-0.5, 0.5]) this.box(-a, 0.18, s - 0.14, a, 0.62, s + 0.14, 'line', '+x-x+y-y+z-z'); for (const s of [-1, 1]) this.slab(s * a - 0.24, 0.0, -0.9, s * a + 0.24, 0.42, 0.9, 0.05, 'dark'); const p = a * (t * 2 - 1); this.slab(p - 0.6, 0.62, -0.72, p + 0.6, 1.05, 0.72, 0.06, 'hull2');
        if (l < 2) { for (const s of [-0.12, 0.12]) this.tube([p + s, 0.6, 0], [p + s, -h, 0], 0.02, 0.02, 4, 'iron', false); this.slab(p - 0.22, -h - 0.42, -0.12, p + 0.22, -h, 0.12, 0.04, 'line'); for (let i = 0; i < 6; i++) { const q = (w) => [p + Math.sin(w) * 0.17, -h - 0.62 - Math.cos(w) * 0.17, 0]; this.tube(q(-2.6 + i * 0.75), q(-2.6 + (i + 1) * 0.75), 0.04, 0.04, 6, 'steel', false); } this.stripes(0, 0, 0.01, 0.01); this.on([p, 0.84, 0.72], '+z', () => this.lamp(0, 0, 'nav', { color: 'amber', program: 'beacon', r: 0.10, power: 0.7 })); }
        this.mb.pop();
      }); this.mb.pop(); return this;
    }
    // somebody 1.8 high, for the scale. o: yaw, suit (material), sit
    person(x, y, z, o) {
      if (this.lod > 1) return this; o = o || {}; const R = this.rng(x, y, z), c = o.suit || ['line', 'hull', 'band', 'dark'][Math.floor(R() * 4)], S = this.lod === 0 ? 10 : 6, w = o.yaw === undefined ? R() * 6.28 : o.yaw; this.mb.push().translate(x, y, z).rotateY(w); const T = (a, b, r0, r1, m) => this.tube(a, b, r0, r1, S, m); const d = o.sit ? -0.42 : 0;
      if (o.sit) for (const s of [-0.1, 0.1]) { T([s, 0.48, 0], [s, 0.48, 0.42], 0.085, 0.07, 'dark'); T([s, 0.48, 0.42], [s, 0.05, 0.44], 0.065, 0.055); } else for (const s of [-0.1, 0.1]) { T([s, 0.90, 0], [s * 1.2, 0.08, 0.02], 0.09, 0.065, 'dark'); this.box(s * 1.2 - 0.05, 0, -0.08, s * 1.2 + 0.05, 0.09, 0.18, 'rubber'); }
      T([0, 0.86 + d, 0], [0, 1.24 + d, 0], 0.155, 0.19, c); T([0, 1.24 + d, 0], [0, 1.48 + d, 0], 0.19, 0.09, c); for (const s of [-1, 1]) { const e = R() * 0.3; T([s * 0.21, 1.40 + d, 0], [s * 0.27, 1.12 + d, 0.03 + e * 0.3], 0.055, 0.05, c); T([s * 0.27, 1.12 + d, 0.03 + e * 0.3], [s * 0.24, 0.90 + d + e, 0.10 + e], 0.047, 0.04); }
      this.mb.push().translate(0, 1.64 + d, 0.01).rotateX(-Math.PI / 2); this.ball(0, 0, 0, 0.125, S, 'hull2'); this.mb.pop(); this.box(-0.09, 1.60 + d, 0.08, 0.09, 1.69 + d, 0.135, 'glass', '+z+x-x+y-y'); this.mb.pop(); return this;
    }
    // a deck tractor
    tug(x, y, z, o) {
      o = o || {}; if (!this.see(2.6)) return this; const l = this.lod; this.mb.push().translate(x, y, z).rotateY(o.yaw || 0); this.slab(-0.85, 0.34, -1.4, 0.85, 0.86, 1.4, 0.08, o.mat || 'line'); this.slab(-0.72, 0.86, -1.25, 0.72, 1.20, -0.25, 0.08, 'dark'); if (l < 2) { this.box(-0.72, 0.60, 1.4, 0.72, 0.66, 1.62, 'steel'); this.on([0, 0.4, 1.4], '+z', () => this.stripes(0, 0, 1.6, 0.14).lamp(-0.6, 0.32, 'dot', { color: 'white', r: 0.08 }).lamp(0.6, 0.32, 'dot', { color: 'white', r: 0.08 })); this.mat('rubber'); this.slab(-0.55, 0.86, 0.05, 0.55, 1.02, 0.60, 0.05); this.box(-0.55, 1.0, -0.02, 0.55, 1.45, 0.08); this.box(-0.06, 0.9, 0.95, 0.06, 1.28, 1.0, 'iron'); this.lathe([[0, 0]], {}); if (o.driver) this.person(0, 0.52, 0.25, { sit: true, yaw: 0 }); this.beacon(0.55, 1.20, -1.05, 'amber', { r: 0.09, power: 0.6 }); }
      for (const s of [-1, 1]) for (const q of [-0.9, 0.9]) this.on([s * 0.72, 0.34, q], s > 0 ? '+x' : '-x', () => { this.lathe([[0.34, -0.1], [0.34, 0.16], [0.28, 0.20], [0.18, 0.20], [0.16, 0.15], [0, 0.15]], { seg: 14 }, 'rubber'); }); this.mb.pop(); return this;
    }
    // a command bridge, w wide, h high, d deep, looks towards you: a slanted band of real windows, inside a floor, desks with screens, people, lamps. The panes are glass one can look through
    // (alpha < 1, drawn with the translucent part), from afar a band with rooms
    bridge(x, y, z, w, h, d, o) {
      o = o || {}; const a = w / 2, l = this.lod, m = o.mat || 'hull', s = h * 0.26, y0 = h * 0.30, y1 = h * 0.80, was = this.mb.open, light = o.light || 'light'; this.mb.push().translate(x, y, z); this.slab(-a, 0, -d, a, y0, 0, 0.12, m); this.slab(-a - 0.15, y1, -d, a + 0.15, h, s + 0.35, 0.12, m, 1.02); this.slab(-a, y0, -d, a, y1, -d + 0.4, 0, m);
      const n = Math.max(3, Math.round(w / 2.2)), F = (t, y2, e) => [-a + w * t, y2, (y2 - y0) / (y1 - y0) * s + (e || 0)], side = (q, zz, y2) => [q * (a + (y2 - y0) / (y1 - y0) * s * 0.3), y2, zz];
      if (l > 1) { this.mat('window'); const u = Math.floor(this.rng(x, y, z)() * 40); this._uv(F(0, y0), F(1, y0), F(1, y1), F(0, y1), u, 3, u + n, 4); this._uv(side(1, 0, y0), side(1, -d, y0), side(1, -d, y1), side(1, s, y1), u + 9, 3, u + 11, 4); this._uv(side(-1, -d, y0), side(-1, 0, y0), side(-1, s, y1), side(-1, -d, y1), u + 14, 3, u + 16, 4); this.mb.pop(); return this; }
      const post = (p, q) => this._along(p, q, (L) => this.slab(-0.07, -0.09, -0.02, 0.07, 0.09, L + 0.02, 0.03, 'dark')); for (let i = 0; i <= n; i++) post(F(i / n, y0), F(i / n, y1)); for (const q of [-1, 1]) for (const k of [0.34, 0.68, 1]) post(side(q, -d * k, y0), side(q, -d * k + (1 - k) * s, y1));
      this.mb.open = was * 0.7; const dim = this.lit; this.lit = 0.3; this.mat('deck'); this._q([-a, y0 + 0.02, 0], [a, y0 + 0.02, 0], [a, y0 + 0.02, -d], [-a, y0 + 0.02, -d]); this.mat('hull2'); this._q([-a, y1 - 0.02, -d], [a, y1 - 0.02, -d], [a, y1 - 0.02, s], [-a, y1 - 0.02, s]); this.on([0, y0, -d + 0.42], '+z', () => { this.mat('machine', 1.15); this._q([-a, 0, 0], [a, 0, 0], [a, y1 - y0, 0], [-a, y1 - y0, 0]); this.door(0, 0, 1.1, Math.min(2.1, (y1 - y0) * 0.92), { lamp: false }); for (const q of [-1, 1]) this._screen(q * a * 0.58, (y1 - y0) * 0.62, a * 0.42, (y1 - y0) * 0.34, light); });
      for (const q of [-0.5, 0, 0.5]) this.on([q * w * 0.6, y1 - 0.03, -d * 0.45], '-y', () => this.strip(0, 0, w * 0.18, 0.20, light, { power: 0.7, radius: 7 })); const k = Math.max(2, Math.round(w / 2.6)); for (let i = 0; i < k; i++) { const p = -a + w * (i + 0.5) / k; this.mb.push().translate(p, y0, -1.0); this.slab(-0.75, 0, -0.3, 0.75, 0.78, 0.35, 0.04, 'dark'); this.on([0, 0.80, -0.02], [[0, 0.75, -0.66], [0, 0.66, 0.75]], () => { for (const q of [-0.36, 0.36]) this._screen(q, 0.16, 0.62, 0.36, q > 0 ? 'green' : light); }); if ((i * 7 + 3) % 5 !== 1) this.person(0.1, 0, -0.95, { yaw: 0, sit: true }); this.mb.pop(); }
      this.person(0.2, y0, -d * 0.62, { yaw: 0.2 }); this.mb.open = was; this.lit = dim; this.mat('pane'); this.mb.color[3] = 0.14; for (let i = 0; i < n; i++) this._q(F(i / n, y0, 0.02), F((i + 1) / n, y0, 0.02), F((i + 1) / n, y1, 0.02), F(i / n, y1, 0.02)); this._q(side(1, 0, y0), side(1, -d, y0), side(1, -d, y1), side(1, s, y1)); this._q(side(-1, -d, y0), side(-1, 0, y0), side(-1, s, y1), side(-1, -d, y1));
      this.mb.pop(); return this;
    }
    _screen(x, y, w, h, colour) { const a = w / 2, b = h / 2; this.mat('dark'); this._lump(FLAT, x - a - 0.04, y - b - 0.04, x + a + 0.04, y + b + 0.04, 0, 0.05, 0.01); const c = this.colour(colour); this.mb.setMaterial(c[0] * 0.9, c[1] * 0.9, c[2] * 0.9, 1, 0.5, 0.2, 0, 0); this._q([x - a, y - b, 0.055], [x + a, y - b, 0.055], [x + a, y + b, 0.055], [x - a, y + b, 0.055]); if (this.lod === 0) { const R = this.rng(x, y, 5); this.mb.setMaterial(c[0], c[1], c[2], 1, 1.6, 0.2, 0, 0); for (let i = 0; i < 5; i++) { const q = w * (0.2 + 0.6 * R()), yy = y - b + h * (i + 0.6) / 5.4; this._q([x - a + 0.04, yy, 0.06], [x - a + 0.04 + q, yy, 0.06], [x - a + 0.04 + q, yy + h * 0.05, 0.06], [x - a + 0.04, yy + h * 0.05, 0.06]); } } return this; }
  }

  SF.Kit = Kit; SF.kit = (mb, o) => new Kit(mb, o); SF.kit.LOOKS = LOOKS; SF.kit.MATS = MATS;
})(typeof window !== 'undefined' ? (window.SF = window.SF || {}) : (globalThis.SF = globalThis.SF || {}));
