// sf_ui.js — flight HUD + [M] tactical relief map.
// The look is Antigravity's (its src/ui.js, styles.css, index.html DOM, shaders.js TACMAP_*; demo/assets/CREDITS.md);
// every value shown is ours: SF.Ship (sf_player.js), P_MAP objects, the terrain geometry and burn map.
// API: new SF.UI(); resize(w, h); frame(dt, d); toast(text, s); toggleMap(); mapOpen; refreshKeys(); onControls, onFullscreen (callbacks);
//      renderMap(renderer, d); setMapZoom(z); onMapToggle (optional callback, fired by the RESUME button);
//      gain({ name, crystal, have, need, level, up, text }), fly(crystalId, clientX, clientY): what a crystal brought (T-051).
// While a look of the modern cockpit is on (sf_visor.js) that module draws the instruments and the nose mark; the marks on the world,
// the lock, the arrows and the warnings stay here, in the look's units and colours.
// Classic script, global THREE (r158 UMD). Styles: css/sf_ui.css.
(function (root) {
  'use strict';
  const SF = root.SF = root.SF || {};
  const TAU = Math.PI * 2;
  const ROWS = 'ABCDEFGH';
  const MONO = 'Consolas, "Cascadia Mono", monospace';
  const DMG_NAMES = ['none', 'slight', 'medium', 'bad', 'very bad'];
  // map camera: their eye offset (980, 1280, 1040), X mirrored (ours X = -theirs) -> seen from the SE corner
  const EYE = [-980, 1280, -1040];
  const EYE_LEN = Math.hypot(EYE[0], EYE[1], EYE[2]);
  const MAP_SPAN = 1460;                            // their ortho half height at x1
  const MAP_CY = 30;                                // their look-at height 40, minus 10 (water 10 -> 0)

  // same as SF.sx / SF.sy / SF.sz (sf_core.js)
  const cell = () => SF.CELL || 8;
  const sx = (x) => -x * cell(), sy = (z) => z * cell(), sz = (y) => y * cell();
  const wrap = (v) => ((v % 256) + 256) % 256;
  const wrapDelta = (d) => d - 256 * Math.floor((d + 128) / 256);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const angDelta = (a) => a - TAU * Math.floor((a + Math.PI) / TAU);
  const num = (v, f) => (typeof v === 'number' && isFinite(v) ? v : f);

  // the original's messages as the new display shows them: shorter where it says the same somewhere else (the title in the middle, the order under the compass, what a crystal brought at the rack), plainer where the word was the machine's
  const PLAIN = [[/INCOMING|^[A-Z ]+ UPGRADE( : \d+)?$/, ''], [/^PARACHUTE DROP DETECTED/, 'SUPPLIES ON A PARACHUTE'], [/^((?:DOCKING|(?:SECRET )?MISSION TARGET).*?)  \u00b7  MISSION COMPLETED$/, '$1']];
  SF.plainWords = (text, title) => { let t = text == null ? '' : String(text); if (title && t === String(title).toUpperCase()) return ''; for (const [re, by] of PLAIN) if (re.test(t)) t = by ? t.replace(re, by) : ''; return t; };
  // invented: 8 x 8 sectors of 16 object cells (32 height cells); the 3DO map-screen grid is not decoded
  function sectorOf(x, y) {
    return String(1 + (Math.floor(wrap(num(x, 0)) / 32) & 7)) + ROWS[Math.floor(wrap(num(y, 0)) / 32) & 7];
  }

  // ---- tactical relief map shader: from antigravity/src/shaders.js TACMAP_VS / TACMAP_FS ----
  // GLSL1 style; three adds the WebGL2 prefix and declares position / normal / matrices.
  const TAC_VS = `
attribute float aOrig;
attribute float aTile;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vOrig;
varying float vTile;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normal;
  vOrig = aOrig;
  vTile = aTile;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
  const TAC_FS = `
uniform float uTime;
uniform float uHasOrig;
uniform float uHasTile, uFine;
uniform sampler2D uBurn;
uniform vec3 uLow, uMid, uHigh, uSea;                   // the planet's colours (invented; theirs were Earth's, in the text)
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vOrig;
varying float vTile;
void main() {
  vec3 N = normalize(vNormal);
  vec3 lightDir = normalize(vec3(-0.45, 0.82, 0.35));   // theirs, X mirrored
  float shade = 0.42 + 0.65 * max(dot(N, lightDir), 0.0);
  float y = vWorldPos.y;                                 // 0 = floor / sea level (theirs: y - uWaterY)
  float hNorm = clamp(y / 170.0, 0.0, 1.0);
  vec3 col = mix(uLow, uMid, smoothstep(0.0, 0.65, hNorm));
  col = mix(col, uHigh, smoothstep(0.62, 0.95, hNorm));
  // invented: floor-level pads / roads (aTile 3) in grey concrete
  col = mix(col, vec3(0.50, 0.52, 0.52), uHasTile * smoothstep(2.4, 2.9, vTile));
  // water: sea tiles (aTile 0) or anything under the floor; invented depth darkening
  if (y < -0.2 || (uHasTile > 0.5 && vTile < 0.5)) {
    col = uSea * (1.0 - 0.35 * clamp(-y / 16.0, 0.0, 1.0));
  }

  float contour = abs(fract(y / 10.0) - 0.5);
  float contourLine = 1.0 - smoothstep(0.0, 0.08, contour);
  // uFine (with the new display): lines as thin close by as from far away
  if (uFine > 0.5) { float w = max(fwidth(y) / 10.0, 1e-4); contourLine = (1.0 - smoothstep(0.4 * w, 1.4 * w, contour)) * smoothstep(0.35, 0.12, w); }
  col = mix(col * shade, vec3(0.45, 0.88, 0.68), contourLine * mix(0.22, 0.30, uFine));

  float gx = abs(fract(vWorldPos.x / 256.0) - 0.5);
  float gz = abs(fract(vWorldPos.z / 256.0) - 0.5);
  float gridEdge = step(0.488, max(gx, gz));
  if (uFine > 0.5) { float wx = max(fwidth(vWorldPos.x) / 256.0, 1e-5), wz = max(fwidth(vWorldPos.z) / 256.0, 1e-5); gridEdge = max(1.0 - smoothstep(0.6 * wx, 1.6 * wx, 0.5 - gx), 1.0 - smoothstep(0.6 * wz, 1.6 * wz, 0.5 - gz)); }
  col = mix(col, vec3(0.25, 0.82, 0.95), gridEdge * 0.48);

  // burn map: R = heat, G = scorch; cell = (-X, Z) / 8
  vec2 cellPos = vec2(-vWorldPos.x, vWorldPos.z) / 8.0;
  vec4 burn = texture2D(uBurn, (cellPos + 0.5) / 256.0);
  float depthDelta = uHasOrig * max(0.0, vOrig - y);
  float carved = clamp(max(smoothstep(0.8, 3.8, depthDelta), smoothstep(0.32, 0.88, burn.g)), 0.0, 1.0);
  float pulse = 0.82 + 0.22 * sin(uTime * 4.5);
  col = mix(col, vec3(1.45, 0.48, 0.08) * pulse, carved * 0.92);
  // invented: live heat glows on top
  col += vec3(1.3, 0.5, 0.08) * burn.r * (0.75 + 0.3 * sin(uTime * 9.0));

  gl_FragColor = vec4(col, 1.0);
}
`;

  // invented: 2D crystal icons for the rack (shape + colour of the 3D crystals in sf_crystal_view.js)
  const CRYSTAL_PATHS = [null,
    'M12 3L21 19H3Z',                                        // 1 red tetrahedron
    'M5 5H19V19H5Z',                                         // 2 green cube
    'M12 2L21 12L12 22L3 12Z',                               // 3 yellow octahedron
    'M12 3L20.5 9.2L17.3 19.2H6.7L3.5 9.2Z',                 // 4 blue dodecahedron
    'M12 2L20.7 7V17L12 22L3.3 17V7Z M12 2L12 22 M3.3 7L20.7 17 M20.7 7L3.3 17', // 5 magenta icosahedron
    'M7 3H17L21 12L17 21H7L3 12Z',                           // 6 cyan prism
    'M12 2L20 20H4Z M12 2L12 20',                            // 7 orange pyramid
    'M12 1L14.5 9.5L23 12L14.5 14.5L12 23L9.5 14.5L1 12L9.5 9.5Z',   // 8 dark star
  ];
  function crystalSvg(id) {
    const c = (SF.CRYSTAL_COLOURS && SF.CRYSTAL_COLOURS[id]) || '#fff';
    return '<svg viewBox="0 0 24 24" style="--glow:' + c + '"><path d="' + CRYSTAL_PATHS[id] + '" fill="' + c +
      '" fill-opacity="0.85" stroke="#fff" stroke-opacity="0.7" stroke-width="1" stroke-linejoin="round"/></svg>';
  }

  SF.crystalSvg = crystalSvg;                       // also used by the recipe book (sf_panels.js)
  // the same crystal on a canvas: middle at (x, y), size across (sf_visor.js, the gems that fly into the rack)
  const GEMS = [];
  SF.drawGem = function (ctx, id, x, y, size, alpha) {
    if (!CRYSTAL_PATHS[id]) return;
    const p = GEMS[id] || (GEMS[id] = new Path2D(CRYSTAL_PATHS[id])), k = size / 24;
    ctx.save(); if (alpha != null) ctx.globalAlpha *= alpha; ctx.translate(x - size / 2, y - size / 2); ctx.scale(k, k); ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(2, 10, 22, 0.55)'; ctx.lineWidth = 4.5; ctx.stroke(p);
    ctx.fillStyle = id === 8 ? '#2c9654' : (SF.CRYSTAL_COLOURS && SF.CRYSTAL_COLOURS[id]) || '#fff'; ctx.fill(p);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'; ctx.lineWidth = 1.3; ctx.stroke(p); ctx.restore();
  };

  // ---- DOM (from antigravity/index.html, ids prefixed ui-, our panels) ----
  const SVG_SHIELD = '<svg class="ui-icon ui-icon-shield" viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M12 2.5L4 5.8v5.7c0 5.3 3.4 9.8 8 11.2 4.6-1.4 8-5.9 8-11.2V5.8L12 2.5z"/></svg>';
  // invented: thrust (flame) icon
  const SVG_THRUST = '<svg class="ui-icon ui-icon-thrust" viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M12 1.5c.6 3.6 5.8 6.4 5.8 12.1A5.8 5.8 0 0 1 12 19.4a5.8 5.8 0 0 1-5.8-5.8c0-3 1.6-5 2.9-6.6' +
    '.2 1.9.9 3.2 2 3.9-.4-3.4.3-6.6.9-9.4zM9 21h6v1.8H9z"/></svg>';

  // invented weapon icons 1..7 (ATG, ATA, bomb, beam, multi-missile, mine, ECM) and the little fighter of the lives row
  const MIS = 'M12 1.5c1.8 2 2.6 4.2 2.6 6.8v8.2l2.9 3v2.2l-3.4-1.2h-4.2l-3.4 1.2v-2.2l2.9-3V8.3c0-2.6.8-4.8 2.6-6.8z';
  const WEAPON_SVG = [null, '<path d="' + MIS + '"/>', '<path d="' + MIS + '" transform="rotate(45 12 12)"/>', '<path d="M12 5.5c3.4 0 5 2.6 5 6 0 3.6-2 7.5-5 7.5s-5-3.9-5-7.5c0-3.4 1.6-6 5-6zM8 1.5h8l-2 3.6h-4z"/>',
    '<path d="M2 17c4-9 6 4 10-5S18 12 22 5v4c-4 7-6-3-10 5S6 14 2 21z"/>', '<path d="' + MIS + '" transform="translate(-4.5 3) scale(.75)"/><path d="' + MIS + '" transform="translate(10.5 3) scale(.75)"/>',
    '<path d="M12 6a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM11 1.5h2V5h-2zM11 19h2v3.5h-2zM1.5 11H5v2H1.5zM19 11h3.5v2H19zM4 5.4 5.4 4l2.5 2.5-1.4 1.4zM16.100 17.5l1.4-1.4L20 18.600 18.600 20z"/>',
    '<path d="M11 10h2v12h-2zM12 5.500a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.600zM6.500 3.200l1.400 1.400a5 5 0 0 0 0 6.400l-1.400 1.400a7 7 0 0 1 0-9.200zM17.500 3.200a7 7 0 0 1 0 9.200l-1.400-1.400a5 5 0 0 0 0-6.400z"/>'];
  const SHIP_SVG = '<path d="M12 1.500l1.600 7.500 8.900 6v2.500l-7.500-1.500.5 3.500h-2l-.700-2h-1.600l-.700 2h-2l.500-3.500-7.500 1.500V15l8.900-6z"/>';

  SF.WEAPON_SVG = WEAPON_SVG; SF.SHIP_SVG = SHIP_SVG;            // (sf_visor.js draws the same symbols)

  const HTML_ROOT =
    '<div id="ui-flight" class="ui-off">' +
      '<div id="ui-tl">' +
        '<div class="ui-row">' + SVG_SHIELD + '<div class="ui-track ui-track-shield"><div id="ui-shield-fill" class="ui-fill"></div></div></div>' +
        '<div class="ui-meta"><span class="ui-lbl">SHIELDS</span><span id="ui-shield-num" class="ui-num"></span>' +
          '<span id="ui-shield-lv" class="ui-small"></span></div>' +
        '<div class="ui-row">' + SVG_THRUST + '<div class="ui-track ui-track-thrust"><div id="ui-thrust-fill" class="ui-fill"></div></div></div>' +
        '<div class="ui-meta"><span class="ui-lbl">THRUST</span><span id="ui-perf" class="ui-small"></span>' +
          '<span id="ui-thrust-lock" class="ui-lock ui-off">LOCK</span></div>' +
        '<div class="ui-meta"><span id="ui-spd" class="ui-num"></span><span class="ui-unit">cells/s</span>' +
          '<span class="ui-sep">//</span><span id="ui-agl" class="ui-num ui-num-thr"></span><span class="ui-unit">AGL</span></div>' +
        '<div id="ui-laser"></div>' +
        '<div class="ui-meta"><span class="ui-lbl">SCORE</span><span id="ui-score" class="ui-num"></span></div>' +
        '<div id="ui-state" class="ui-off"></div>' +
      '</div>' +
      '<div id="ui-weapons"></div>' +
      '<div id="ui-rack"><div class="ui-rack-slots"><i class="ui-slot"></i><i class="ui-slot"></i><i class="ui-slot"></i>' +
        '<i class="ui-slot"></i></div><div id="ui-xp"></div><div id="ui-rack-award"></div><div class="ui-rack-label">RACK</div></div>' +
      '<div id="ui-gain"><span></span><b></b><u><s></s></u><i></i></div>' +
      '<div id="ui-level"><span></span><div><b></b><i></i></div></div>' +
    '</div>' +
    '<div id="ui-tr">' +
      '<div class="ui-pills">' +
        '<button id="ui-btn-controls" class="ui-pill" type="button" tabindex="-1"></button>' +
        '<button id="ui-btn-fullscreen" class="ui-pill" type="button" tabindex="-1">&#x26F6; Fullscreen</button>' +
      '</div>' +
    '</div>' +
    '<div id="ui-objective" class="ui-off"><b id="ui-obj-t"></b><i id="ui-obj-s"></i><u id="ui-obj-timer"></u></div>' +
    '<div id="ui-prompt"></div>' +
    '<div id="ui-toast"></div>';

  const HTML_MAP =
    '<div id="ui-map-box">' +
      '<div class="ui-zoom-row">' +
        '<button class="ui-zoom-btn ui-active" type="button" tabindex="-1" data-zoom="1">&times;1</button>' +
        '<button class="ui-zoom-btn" type="button" tabindex="-1" data-zoom="2">&times;2</button>' +
        '<button class="ui-zoom-btn" type="button" tabindex="-1" data-zoom="4">&times;4</button>' +
      '</div>' +
      '<div class="ui-map-meta">' +
        '<div><div class="ui-map-cap">YOU ARE OVER</div><div id="ui-map-sector">-</div></div>' +
        '<div style="text-align:right"><div id="ui-map-name"></div><div id="ui-map-objs"></div></div>' +
      '</div>' +
    '</div>' +
    '<div id="ui-map-hint">Wheel: closer &middot; drag: move the map' +
      '<button id="ui-map-close" type="button" tabindex="-1"></button></div>';

  // what a contact of sf_main.js airContacts is called on the HUD
  SF.craftName = (q) => q.kind === 'sat' ? 'SATELLITE' : q.kind === 'big' ? SF.bigName(q.e) : q.kind === 'car' ? (q.e && q.e.type === 112 ? 'CARRIER' : 'TANK') : 'FIGHTER';

  class UI {
    constructor() {
      const doc = document, body = doc.body || doc.documentElement;
      this.mapOpen = false;
      this.mapZoom = 1;
      this.mapPanX = 0; this.mapPanZ = 0;     // scene units, used when zoomed
      this.onControls = null; this.onFullscreen = null;      // the two buttons at the top right
      this.onMapToggle = null;
      this._w = this._cw = Math.max(1, root.innerWidth || 1); this._h = this._ch = Math.max(1, root.innerHeight || 1); this._dpr = 1;
      this.V = null; this._k = 1;             // a look of the modern cockpit (sf_visor.js): everything here is drawn in its units, _k CSS px each
      this._gems = []; this._gainT = 0; this._levelT = 0; this._slotAt = null;
      this._retX = this._w * 0.5; this._retY = this._h * 0.5;
      this._said = []; this._lockBox = null; this._lockId = null;
      this._hdg = null;
      this._promptT = 7; this._toastT = 0;
      this._drag = null;
      this._hitArcs = []; this._hitMarkT = 0; this._hitMarkKill = false; this._shooters = [];
      this._mapShipX = sx(128); this._mapShipZ = sz(128); this._mapUpp = 1;

      this.canvas = doc.createElement('canvas');
      this.canvas.id = 'ui-canvas';
      body.appendChild(this.canvas);
      this.ctx = this.canvas.getContext('2d');

      this.elMap = doc.createElement('div');
      this.elMap.id = 'ui-map';
      this.elMap.innerHTML = HTML_MAP;
      body.appendChild(this.elMap);

      this.elRoot = doc.createElement('div');
      this.elRoot.id = 'ui-root';
      this.elRoot.innerHTML = HTML_ROOT;
      body.appendChild(this.elRoot);

      const q = (id) => doc.getElementById(id);
      this.elFlight = q('ui-flight');
      this.elShFill = q('ui-shield-fill'); this.elShNum = q('ui-shield-num'); this.elShLv = q('ui-shield-lv');
      this.elThFill = q('ui-thrust-fill'); this.elPerf = q('ui-perf'); this.elLockTag = q('ui-thrust-lock');
      this.elSpd = q('ui-spd'); this.elAgl = q('ui-agl');
      this.elLaser = q('ui-laser'); this.elState = q('ui-state'); this.elScore = q('ui-score');
      this.elWeapons = q('ui-weapons'); this.elRack = q('ui-rack'); this.elRackAward = q('ui-rack-award');
      this.rackSlots = Array.prototype.slice.call(this.elRack.querySelectorAll('.ui-slot'));
      this._rackIds = [-1, -1, -1, -1]; this._awardT = 0;
      this.elXp = q('ui-xp'); this.elGain = q('ui-gain'); this.elLevel = q('ui-level');
      this.elBtnControls = q('ui-btn-controls'); this.elBtnFull = q('ui-btn-fullscreen');
      this.elPrompt = q('ui-prompt'); this.elToast = q('ui-toast');
      this.elObj = q('ui-objective'); this.elObjT = q('ui-obj-t'); this.elObjS = q('ui-obj-s'); this.elObjTimer = q('ui-obj-timer');
      this.elMapSector = q('ui-map-sector'); this.elMapName = q('ui-map-name'); this.elMapObjs = q('ui-map-objs');
      this.elMapClose = q('ui-map-close');
      this.zoomBtns = Array.prototype.slice.call(this.elMap.querySelectorAll('.ui-zoom-btn'));

      if (root.THREE) {
        this._v = new THREE.Vector3(); this._v2 = new THREE.Vector2();
        this._savedClear = new THREE.Color(); this._clear = new THREE.Color();
      }
      this._bind();
      this.resize(this._w, this._h);
    }

    // ---------------------------------------------------------------- public API
    resize(cssW, cssH) {
      this._cw = Math.max(1, Math.round(num(cssW, root.innerWidth || 1)));
      this._ch = Math.max(1, Math.round(num(cssH, root.innerHeight || 1)));
      this._w = this._cw / this._k; this._h = this._ch / this._k; this._slotAt = null;
      this._dpr = Math.min(2, root.devicePixelRatio || 1);
      const pw = Math.max(1, Math.round(this._cw * this._dpr)), ph = Math.max(1, Math.round(this._ch * this._dpr));
      if (this.canvas.width !== pw || this.canvas.height !== ph) { this.canvas.width = pw; this.canvas.height = ph; }
      this._retX = clamp(this._retX, 0, this._w); this._retY = clamp(this._retY, 0, this._h);
    }

    // their 3 s pill, reused for every message; replaces older text
    toast(text, seconds) {
      if (this.V) { const t = SF.plainWords(text, this.V.m.title); if (t) this.V.say(t, num(seconds, 0) > 0 ? seconds : 1.6); return; }       // (the missile itself is shown for as long as it flies, with the side it comes from; what a crystal brought stands at the rack)
      this._text(this.elToast, String(text == null ? '' : text));
      this.elToast.style.opacity = '1';
      this._toastT = num(seconds, 0) > 0 ? seconds : 1.6;
    }

    // every prompt that names a key (sf_main.js calls it at the start and when a key was changed)
    refreshKeys() {
      const K = SF.keymap, L = (id) => (K ? K.label(id) : ''), b = (s) => '<b>' + String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]) + '</b>'; if (!K) return;
      const T = K.fingers; this.elBtnControls.textContent = T ? 'Controls' : '[' + L('controls') + '] Controls';      // (T: somebody flies with fingers, sf_touch.js)
      this.elMapClose.textContent = T ? 'RESUME' : 'RESUME [' + L('map') + ']'; this.elMapClose.previousSibling.nodeValue = T ? '\u00d72 and \u00d74: closer \u00b7 drag: move the map' : 'Wheel: closer \u00b7 drag: move the map';
      const keys = ['pitchDown', 'rollLeft', 'pitchUp', 'rollRight'].map((id) => b(L(id))).join(' '); this._promptV = !!this.V;
      if (T) this.elPrompt.innerHTML = (SF.app && SF.app.opts && SF.app.opts.touch === 'drag' ? 'Slide a <b>finger</b> to aim' : 'Your <b>left thumb</b> steers') + ' &middot; <b>FIRE</b> shoots &middot; the <b>lever</b> is your speed';
      else this.elPrompt.innerHTML = this.V ? '<b>Click</b> to fly with the mouse, or use ' + keys + ' &middot; ' + b(L('controls')) + ' shows all keys' : '<b>Click</b> to fly with the mouse &middot; or ' + keys + ' + ' + b(L('thrust')) +
        ' &middot; ' + b(L('camera')) + ' cockpit &middot; ' + b(L('controls')) + ' controls and options';
      const help = document.getElementById('help'); if (help && SF.debugKeys) help.textContent = SF.debugKeys();
    }

    toggleMap() {
      this.mapOpen = !this.mapOpen;
      this.elMap.classList.toggle('ui-on', this.mapOpen);
      document.body.classList.toggle('sf-mapopen', this.mapOpen);   // the map selector hides (it covered RESUME)
      this._endDrag();
      if (!this.mapOpen && SF.TacMap) SF.TacMap.close();
      if (!this.mapOpen && SF.app && SF.app.retake) SF.app.retake();
      if (this.mapOpen) {
        this._dismissPrompt();
        if (document.pointerLockElement && document.exitPointerLock) { if (SF.app) SF.app._noPause = performance.now() + 400; document.exitPointerLock(); }      // (let go by us, not by Esc)
      }
      return this.mapOpen;
    }

    setMapZoom(z) {
      this.mapZoom = (z === 2 || z === 4) ? z : 1;
      if (this.mapZoom === 1) { this.mapPanX = 0; this.mapPanZ = 0; }
      for (const b of this.zoomBtns) b.classList.toggle('ui-active', parseInt(b.dataset.zoom, 10) === this.mapZoom);
    }

    // the display of light is on (sf_visor.js: a look of the cockpit, or the new one from behind), or not. While it is, it draws everything of the
    // flight itself; this class keeps what it needs for that: the nose mark's place, hits, guns that fire, crystals on their way
    _look(d) {
      const live = SF.Visor && SF.Visor.live, V = d && live && live.look && live.L && live.pen ? live : null, k = V ? V.L.k : 1, in_ = !!(d && d.cockpit);
      if (in_ !== this._in) { this._in = in_; this._slotAt = null; }       // (the rack stands somewhere else in the cabin)
      if (V === this.V && k === this._k) return;
      if (V && !this.V) { this._begin(); if (this._toastT > 0 && this.elToast._t) { const t = SF.plainWords(this.elToast._t, V.m.title); if (t) V.say(t, this._toastT); this._toastT = 0; this.elToast.style.opacity = '0'; } } this.V = V; this._k = k; this._w = this._cw / k; this._h = this._ch / k; this._retX = this._w / 2; this._retY = this._h / 2; this._lockBox = null; this._slotAt = null;
    }

    // every render frame; while the map is open renderMap() owns the HUD canvas
    frame(dt, d) {
      dt = num(dt, 0); dt = dt > 0 ? Math.min(dt, 0.25) : 0;
      this._look(d);
      if (this._dpr !== Math.min(2, root.devicePixelRatio || 1)) this.resize(this._cw, this._ch);
      if (this._gainT > 0 && (this._gainT -= dt) <= 0) this.elGain.classList.remove('ui-on');
      if (this._levelT > 0 && (this._levelT -= dt) <= 0) this.elLevel.classList.remove('ui-on');
      // the first line of help. On the new display not while the camera flies in or in the bay, and gone two seconds after he began to steer with the keys
      if (this._promptT > 0 && !(SF.app && (SF.app.attract || SF.app.loading))) { const film = !!(this.V && d && (d.status === 'zoomin' || (d.mission && d.mission.docked))), c = this.V && SF.app && SF.app.ctrl; if (this._promptV !== !!this.V) this.refreshKeys(); this._show(this.elPrompt, !film); if (!film) { this._promptT -= dt; if (c && (c.x || c.y) && (this._keysT = (this._keysT || 0) + dt) > 2) this._promptT = 0; if (this._promptT <= 0) this._dismissPrompt(); } }
      if (this._blinkT > 0) this._blinkT -= dt;
      if (this._toastT > 0) { this._toastT -= dt; if (this._toastT <= 0) this.elToast.style.opacity = '0'; }
      const ok = !!(d && d.ship);
      const flight = ok && !d.hidden && !this.mapOpen;
      if (this.V) { this._show(this.elFlight, false); this._show(this.elObj, false); if (this._awardT > 0) this._awardT -= dt; if (flight) this._drawFlight(null, dt, d); else this._lockBox = null; return; }
      this._show(this.elFlight, flight);
      // mission mode: the objective line (what is left to do, the mission timer)
      const ms = flight && d.mission && d.mission.text ? d.mission : null;
      this._show(this.elObj, !!ms);
      if (ms) {
        this._text(this.elObjT, ms.text); this._text(this.elObjS, ms.sub || '');
        const t = ms.timer > 0 ? Math.round(ms.timer * 32 / 25) : 0;
        this._text(this.elObjTimer, t ? 'TIME ' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0') : '');
        this._cls(this.elObjTimer, t && ms.timer < 30 ? 'ui-low' : '');
      }
      if (this.mapOpen) return;
      const ctx = this._begin();
      if (!flight) { this._lockBox = null; return; }
      this._updateVitals(d);
      this._drawFlight(ctx, dt, d);
    }

    // called instead of the 3D scene render while mapOpen
    renderMap(renderer, d) {
      if (!renderer || !root.THREE) return;
      this._look(null);
      this._ensureMap(d);
      const sh = d && d.ship;
      const size = renderer.getSize(this._v2);
      const aspect = Math.max(1, size.x) / Math.max(1, size.y);
      const zoom = this.mapZoom, T = 256 * cell(), m = 32 * cell();
      if (sh) { this._mapShipX = sx(wrap(num(sh.x, 128))); this._mapShipZ = sz(wrap(num(sh.y, 128))); }
      let cx = -T * 0.5, cz = T * 0.5;
      if (zoom > 1) {
        cx = clamp(this._mapShipX + this.mapPanX, -T + m, -m);
        cz = clamp(this._mapShipZ + this.mapPanZ, m, T - m);
      }
      // ortho half height: theirs, widened for portrait windows (invented)
      const halfY = Math.max(MAP_SPAN, MAP_SPAN / aspect) / zoom;
      const cam = this._mapCam;
      cam.left = -halfY * aspect; cam.right = halfY * aspect; cam.top = halfY; cam.bottom = -halfY;
      const cy = MAP_CY + (zoom > 1 && sh ? sh.z * cell() * 0.5 : 0);      // close by: the ship and the ground under it, both in the picture
      cam.position.set(cx + EYE[0], cy + EYE[1], cz + EYE[2]);
      cam.up.set(0, 1, 0);
      cam.lookAt(cx, cy, cz);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      this._mapUpp = 2 * halfY / this._h;

      const u = this._tacMat.uniforms, geo = this._tacGeo;
      u.uTime.value = (performance.now() * 0.001) % 3600; u.uFine.value = SF.TacMap && SF.uiOptions && SF.uiOptions.newHud ? 1 : 0;
      u.uBurn.value = (d && d.burnTex) || null;
      u.uHasOrig.value = geo && geo.getAttribute('aOrig') ? 1 : 0;
      u.uHasTile.value = geo && geo.getAttribute('aTile') ? 1 : 0;
      const gfx = d && d.world ? d.world.graphics : 'EARTH'; if (gfx !== this._tacGfx) {     // the minimap's land colours, a planet's own liquid
        this._tacGfx = gfx; const G = SF.PLANET_GROUND && SF.PLANET_GROUND[gfx], m = G && G.map, w = G && G.shallow;
        u.uLow.value.set(0.11, 0.32, 0.20); u.uMid.value.set(0.42, 0.56, 0.34); u.uHigh.value.set(0.62, 0.64, 0.58); u.uSea.value.set(0.06, 0.24, 0.48);
        if (m) { u.uLow.value.fromArray(m[0]).multiplyScalar(0.62 / 255); u.uHigh.value.fromArray(m[1]).multiplyScalar(0.92 / 255); u.uMid.value.copy(u.uLow.value).lerp(u.uHigh.value, 0.6); if (w && G.lush === 0) u.uSea.value.fromArray(w).multiplyScalar(1.3); }
      }

      const field = SF.TacMap ? SF.TacMap.scene(this, d) : null;      // space: the layer of rocks (sf_map.js) in place of the land
      renderer.getClearColor(this._savedClear);
      const savedAlpha = renderer.getClearAlpha();
      // through a picture with four samples a point: the edges of land and rocks are smooth (the canvas itself has none)
      const bw = renderer.domElement.width, bh = renderer.domElement.height; let rt = this._mapRT; if (rt === undefined) { const q = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 u; uniform sampler2D t; void main() { gl_FragColor = vec4(texture2D(t, u).rgb, 1.0); }', depthTest: false, depthWrite: false }); rt = this._mapRT = { t: new THREE.WebGLRenderTarget(bw, bh, { samples: 4 }), m: q, s: new THREE.Scene(), c: new THREE.Camera() }; const g = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), q); g.frustumCulled = false; rt.s.add(g); }
      if (rt.t.width !== bw || rt.t.height !== bh) rt.t.setSize(bw, bh); renderer.setRenderTarget(rt.t);
      // their clear colour, written raw whatever the output colour space is
      if (field) this._clear.setRGB(0.010, 0.016, 0.030, THREE.LinearSRGBColorSpace); else this._clear.setRGB(0.03, 0.06, 0.11, THREE.LinearSRGBColorSpace);
      renderer.setClearColor(this._clear, 1);
      renderer.clear(true, true, true);
      renderer.render(field || this._mapScene, cam);
      renderer.setRenderTarget(null); rt.m.uniforms.t.value = rt.t.texture; renderer.render(rt.s, rt.c);
      renderer.setClearColor(this._savedClear, savedAlpha);

      this._updateMapMeta(d);
      if (!SF.TacMap || !SF.TacMap.draw(this, d)) this._drawMapOverlay(d);
    }

    dispose() {   // invented helper
      for (const el of [this.canvas, this.elRoot, this.elMap]) if (el && el.parentNode) el.parentNode.removeChild(el);
      if (this._tacMat) this._tacMat.dispose();
    }

    // ---------------------------------------------------------------- DOM helpers
    _bind() {
      const tap = (el, fn) => el.addEventListener('click', (e) => { e.stopPropagation(); el.blur(); fn(); });
      tap(this.elBtnControls, () => { if (this.onControls) this.onControls(); });
      tap(this.elBtnFull, () => { if (this.onFullscreen) this.onFullscreen(); });
      for (const b of this.zoomBtns) tap(b, () => this.setMapZoom(parseInt(b.dataset.zoom, 10) || 1));
      tap(this.elMapClose, () => {
        if (this.mapOpen) this.toggleMap();
        if (typeof this.onMapToggle === 'function') this.onMapToggle(this.mapOpen);
      });
      // drag to pan (theirs listened on the controls layer only; here the whole map layer is the surface)
      const map = this.elMap;
      map.addEventListener('pointerdown', (e) => {
        if (!this.mapOpen || e.button !== 0 || (e.target.closest && e.target.closest('button, #ui-map-box, #ui-map-hint'))) return;
        this._drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        try { map.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        map.classList.add('ui-drag');
        e.preventDefault();
      });
      map.addEventListener('pointermove', (e) => {
        const g = this._drag;
        if (!g || e.pointerId !== g.id) return;
        const dx = e.clientX - g.x, dy = e.clientY - g.y;
        g.x = e.clientX; g.y = e.clientY;
        this._panBy(dx, dy);
      });
      map.addEventListener('wheel', (e) => { if (!this.mapOpen) return; e.preventDefault(); const Z = [1, 2, 4], j = Z.indexOf(this.mapZoom); this.setMapZoom(Z[clamp(j + (e.deltaY < 0 ? 1 : -1), 0, 2)]); }, { passive: false });
      const end = (e) => { if (this._drag && e.pointerId === this._drag.id) this._endDrag(); };
      map.addEventListener('pointerup', end);
      map.addEventListener('pointercancel', end);
      map.addEventListener('lostpointercapture', end);
    }

    _endDrag() {
      this._drag = null;
      this.elMap.classList.remove('ui-drag');
    }

    // screen drag (CSS px) -> map centre move on the ground, so the terrain follows the pointer
    _panBy(dx, dy) {
      if (this.mapZoom === 1) return;
      const hx = -EYE[0], hz = -EYE[2], hl = Math.hypot(hx, hz) || 1;
      const fx = hx / hl, fz = hz / hl;          // ground forward (screen up)
      const rx = -fz, rz = fx;                   // screen right = forward x up
      const sinE = EYE[1] / EYE_LEN, upp = this._mapUpp;
      const mx = (-rx * dx + fx * dy / sinE) * upp, mz = (-rz * dx + fz * dy / sinE) * upp;
      const T = 256 * cell(), m = 32 * cell();
      // clamp the centre and keep the pan relative to the ship (no dead zone at the edges)
      const cx = clamp(this._mapShipX + this.mapPanX + mx, -T + m, -m);
      const cz = clamp(this._mapShipZ + this.mapPanZ + mz, m, T - m);
      this.mapPanX = cx - this._mapShipX; this.mapPanZ = cz - this._mapShipZ;
    }

    _dismissPrompt() { this._promptT = 0; this.elPrompt.style.opacity = '0'; }
    _show(el, on) { if (el._on !== on) { el._on = on; el.classList.toggle('ui-off', !on); } }
    _text(el, s) { if (el._t !== s) { el._t = s; el.textContent = s; } }
    _cls(el, c) { if (el._c !== c) { el._c = c; el.className = c; } }
    _bar(el, f) {
      const p = Math.round(clamp(num(f, 0), 0, 1) * 1000) / 10;
      if (el._w !== p) { el._w = p; el.style.width = p + '%'; }
    }

    _updateVitals(d) {
      const sh = d.ship, perf = sh.perf || {};
      const max = Math.max(1, num(sh.maxShields, 96)), cur = Math.max(0, Math.round(num(sh.shields, 0)));
      this._bar(this.elShFill, cur / max);
      this._cls(this.elShFill, 'ui-fill' + (cur < 32 ? ' ui-crit' : cur < max / 2 ? ' ui-low' : ''));
      this._text(this.elShNum, cur + ' / ' + max);
      this._text(this.elShLv, 'LV ' + (perf.shields != null ? perf.shields : '-'));
      this._bar(this.elThFill, num(sh.thrust_control, 0) / 1024);
      this._text(this.elPerf, 'ENG ' + (perf.engine != null ? perf.engine : '-') + '  CTL ' + (perf.control != null ? perf.control : '-'));
      this._show(this.elLockTag, !!d.thrustLock);
      // speed 4096 = 1 cell per 25 Hz frame
      this._text(this.elSpd, (num(sh.speed, 0) / 4096 * (SF.TICK_HZ || 25)).toFixed(1));
      let agl = 0;
      try { agl = num(sh.z, 0) - (typeof sh.groundCells === 'function' ? num(sh.groundCells(), 0) : 0); } catch (e) { agl = 0; }
      this._text(this.elAgl, agl.toFixed(1));
      // laser level 0..7 (performance->weapons[WEAPON_LASER]); shots per fire and their powers from
      // small_fighter_lasers (SF.LASER_LEVELS)
      const lv = clamp(Math.round(num(d.laserLevel, 0)), 0, 7);
      const shots = (SF.LASER_LEVELS && SF.LASER_LEVELS[lv]) || [];
      this._text(this.elLaser, 'LASER LV ' + lv + (shots.length ? '  ' + shots.map(s => s[1]).join('+') : ''));
      this._cls(this.elLaser, lv <= 2 ? '' : lv <= 4 ? 'ui-laser-t2' : 'ui-laser-t3');   // invented tiers
      this.elScore.parentNode.style.display = d.score == null ? 'none' : '';        // (a battle has no score)
      this._text(this.elScore, String(Math.max(0, Math.round(num(d.score, 0)))));   // message_addscore total
      this._updateRack(d);
      // damage / state line
      const names = SF.DAMAGE_NAMES || DMG_NAMES, parts = [];
      let severe = false;
      if (d.dead) { parts.push(d.status === 'gameoverwait' ? 'GAME OVER' : 'DESTROYED'); severe = true; }
      else {
        const dmg = num(sh.damage, 0) | 0, lvl = dmg & 127;
        if (lvl) { parts.push('DAMAGE ' + String(names[lvl] || lvl).toUpperCase()); severe = true; }
        if (dmg & 256) { parts.push('HILL BOUNCE'); severe = true; }
        if (num(sh.z, 0) > 100) parts.push('CEILING');
        if (d.incoming > 0) { parts.push('INCOMING ' + d.incoming); severe = true; }   // cockpit_missiles
        if (d.beam) parts.push('BEAM');
      }
      this._show(this.elState, parts.length > 0);
      if (parts.length) {
        this._text(this.elState, parts.join(' · '));
        this.elState.classList.toggle('ui-soft', !severe);
      }
    }

    // M4: the 4 crystals (slot 3 = newest) with the pop-in of status.pickup_count (16 -> 0 by 4 a frame; the
    // original draws all four at 64 * (16 - count)); ammo / pods / lives / megaship / fast crystals readout
    _updateRack(d) {
      const ids = d.rack || [0, 0, 0, 0];
      for (let i = 0; i < 4; i++) {
        const id = ids[i] | 0, el = this.rackSlots[i];
        if (this._rackIds[i] !== id) { this._rackIds[i] = id; el.innerHTML = id ? crystalSvg(id) : ''; }
        const svg = el.firstChild;
        // the original draws all four at crystal_size = 64 * (16 - pickup_count): the whole rack pops in (M4 audit F8)
        if (svg) svg.style.setProperty('--pop', String(Math.max(0, (16 - num(d.pickupCount, 0)) / 16)));
      }
      // what the crystals are collected for: a level and a bar a colour (d.xp, sf_hangar.js)
      let xp = ''; for (const e of d.xp || []) xp += '<i style="--c:' + (e.crystal === 8 ? '#2c9654' : SF.CRYSTAL_COLOURS[e.crystal]) + '"><b>' + (e.level == null ? '' : e.level) + '</b><u><s style="width:' + Math.round(100 * clamp(e.need > 0 ? e.have / e.need : 1, 0, 1)) + '%"></s></u></i>';
      if (this.elXp._h !== xp) { this.elXp._h = xp; this.elXp.innerHTML = xp; }
      if (this._awardT > 0) { this._awardT -= num(d.dt, 0); if (this._awardT <= 0) { this.elRack.classList.remove('ui-award'); this.elRackAward.style.opacity = '0'; } }
      const P = d.ship && d.ship.perf, W = P ? P.weapons : null;
      if (W) {
        const names = ['LASER', 'ATG', 'ATA', 'BOMB', 'BEAM', 'MULTI', 'MINE', 'ECM'];
        // the frames of the concept pictures: one tile per weapon, icon over count, the selected one lit; lives as ships
        let s = '<div class="ui-wrow">';
        for (let k = 1; k < 8; k++) s += '<div class="ui-wt' + (d.weapon === k ? ' ui-sel' : '') + (W[k] ? '' : ' ui-none') + '"><svg viewBox="0 0 24 24">' + WEAPON_SVG[k] + '</svg><b>' + W[k] + '</b><i>' + names[k] + '</i></div>';
        s += '</div><div class="ui-wrow ui-lives' + (this._blinkT > 0 && (this._blinkT * 6 | 0) & 1 ? ' ui-blink' : '') + '">';
        if (d.lives != null) for (let k = 0; k < Math.min(6, d.lives); k++) s += '<svg viewBox="0 0 24 24">' + SHIP_SVG + '</svg>';
        if (d.lives > 6) s += '<b>x' + d.lives + '</b>';
        if (d.god) s += '<b class="ui-god">GOD</b>';
        if (num(d.pods, 0)) s += '<b>PODS ' + num(d.pods, 0) + '</b>';
        if (d.megaShip > 0) s += '<b>MEGASHIP ' + d.megaShip + '</b>';
        if (d.fastCrystals > 0) s += '<b>FAST x' + d.fastCrystals + '</b>';
        s += '</div>';
        if (this.elWeapons._h !== s) { this.elWeapons._h = s; this.elWeapons.innerHTML = s; }
      }
    }
    // called by sf_main when the player's ship takes a laser or missile hit (invented flash + optional directional arc)
    hit(fromX, fromY, power) {
      this._hitT = 0.35;
      if (typeof fromX === 'number' && typeof fromY === 'number') {
        if (this._hitArcs.length >= 6) this._hitArcs.shift();
        this._hitArcs.push({ x: fromX, y: fromY, t: 0.85, maxT: 0.85, mag: clamp(num(power, 4) / 8, 0.35, 1.2) });
      }
    }
    // invented (gameplay options HUD cue): outgoing hit / kill confirmation marker around the reticle
    confirmHit(kill) {
      if (kill) { this._hitMarkT = 0.28; this._hitMarkKill = true; }
      else if (!(this._hitMarkKill && this._hitMarkT > 0)) { this._hitMarkT = 0.18; this._hitMarkKill = false; }    // (a kill mark is seen out)
    }
    // invented (gameplay options HUD cue): highlight ground guns / SAM sites that just fired
    // src: the ship that fired, so the mark goes with it
    markFiring(key, x, y, z, kind, src) {
      for (let i = 0; i < this._shooters.length; i++) {
        const s = this._shooters[i];
        if (s.key === key) { s.x = x; s.y = y; s.z = z; s.kind = kind; s.src = src || null; s.t = kind === 'SAM' ? 1.8 : 1.05; return; }
      }
      if (this._shooters.length >= 14) this._shooters.shift();
      this._shooters.push({ key, x, y, z, src: src || null, kind: kind || 'GUN', t: kind === 'SAM' ? 1.8 : 1.05 });
    }
    // status.display_lives = 32 (SF_Control.c, SF_Status.c): the original shows the lives for 32 frames after a new ship
    blinkLives() { this._blinkT = 32 / (SF.TICK_HZ || 25); }
    // a crystal brought the ship on (invented, T-051). g: { name, crystal, have, need, level, up, text }. A short line at the rack,
    // "ENGINE 3 / 5"; with `up` the moment of a new level, "ENGINE LEVEL 3" and what it brings
    gain(g) {
      if (!g) return;
      const up = !!g.up, el = up ? this.elLevel : this.elGain, name = String(g.name || '').toUpperCase(), id = g.crystal | 0, c = id === 8 ? '#5fd68c' : (SF.CRYSTAL_COLOURS && SF.CRYSTAL_COLOURS[id]) || '#7fe9ff';
      if (this.V) { const t = String(g.text || ''); if (up) { this.V.level = { name: name + (g.level != null ? ' LEVEL ' + g.level : ''), text: t, id, col: c, t: 3, max: 3 }; this._gainT = 0; } else { this._gainV = { name, have: g.have, need: g.need, text: t, id, col: c }; this._gainT = 2.4; } return; }
      el.style.setProperty('--c', c); el.children[0].innerHTML = id ? crystalSvg(id) : '';
      if (up) { const t = el.children[1]; t.children[0].textContent = name + (g.level != null ? ' LEVEL ' + g.level : ''); t.children[1].textContent = String(g.text || ''); this._levelT = 3; this._gainT = 0; this.elGain.classList.remove('ui-on'); }
      else { el.children[1].textContent = name; el.children[2].firstChild.style.width = Math.round(100 * clamp(g.need > 0 ? g.have / g.need : 1, 0, 1)) + '%'; el.children[3].textContent = g.need > 0 ? g.have + ' / ' + g.need : String(g.text || ''); this._gainT = 2.4; }
      el.classList.remove('ui-on'); void el.offsetWidth; el.classList.add('ui-on');        // (from the start again)
    }
    // a gem flies from a point of the picture (CSS px) into the newest place of the rack
    fly(crystalId, clientX, clientY) {
      if (this._gems.length > 7) this._gems.shift();
      this._gems.push({ id: crystalId | 0, x: num(clientX, this._cw / 2) / this._cw, y: num(clientY, this._ch / 2) / this._ch, t: 0, bend: this._gems.length & 1 ? -1 : 1 });
    }
    _drawGems(ctx, dt) {
      const w = this._w, h = this._h; if (!this._slotAt) { const r = this.rackSlots[3].getBoundingClientRect(); this._slotAt = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; } const to = this._slotAt;
      let n = 0; for (const g of this._gems) {
        g.t += dt; if (g.t >= 0.85) continue; this._gems[n++] = g; const c = SF.CRYSTAL_COLOURS[g.id] || '#fff';
        if (g.t > 0.6) { const a = 1 - (g.t - 0.6) / 0.25; ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = c; ctx.lineWidth = 2.5 * a + 0.5; ctx.beginPath(); ctx.arc(to.x, to.y, 12 + 26 * (1 - a), 0, TAU); ctx.stroke(); ctx.restore(); continue; }
        const x0 = g.x * w, y0 = g.y * h, dx = to.x - x0, dy = to.y - y0;
        for (let i = 4; i >= 0; i--) {                    // the gem and four fading ones behind it
          const q = clamp((g.t - i * 0.028) / 0.6, 0, 1), e = q * q * (3 - 2 * q) * (0.35 + 0.65 * q), b = Math.sin(Math.PI * e) * 0.16 * g.bend, X = x0 + dx * e - dy * b, Y = y0 + dy * e + dx * b;
          if (i) { ctx.globalAlpha = 0.5 - i * 0.1; ctx.fillStyle = c; ctx.beginPath(); ctx.arc(X, Y, 6 - i, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; } else SF.drawGem(ctx, g.id, X, Y, 34 - 12 * e);
        }
      }
      this._gems.length = n;
    }
    // called by sf_main for every bonus_addpickup: flash the rack when a recipe fired
    rackPop(e) {
      if (e.award < 0) return;
      this.elRack.classList.add('ui-award');
      const n = String(e.name || ''), w = SF.recipeWords ? SF.recipeWords(e) : n.toUpperCase(), trap = /trap/.test(n); this._text(this.elRackAward, e.given ? w + (trap ? '  \u00b7  A TRAP' : '') : trap ? 'A TRAP, NOTHING LOST' : 'REFUSED: ' + w + (/\+1$/.test(w) ? ' (7 IS THE MOST)' : ''));
      this.elRackAward.style.opacity = '1';
      this._awardT = 1.6;
    }

    _updateMapMeta(d) {
      const sh = d && d.ship;
      this._text(this.elMapSector, sh ? sectorOf(sh.x, sh.y) : '-');
      this._text(this.elMapName, String((d && (d.title || d.mapName || (d.world && d.world.name))) || '').replace(/_/g, ' '));
      this._text(this.elMapObjs, String((d && d.place) || ''));
    }

    // ---------------------------------------------------------------- canvas
    _begin() {
      const ctx = this.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      const k = this._dpr * this._k; ctx.setTransform(k, 0, 0, k, 0, 0);
      return ctx;
    }

    // world point -> CSS px on this canvas; null when behind the camera / outside depth range
    _proj(camera, X, Y, Z, out) {
      const v = this._v.set(X, Y, Z).project(camera);
      if (!(v.z > -1 && v.z < 1) || !isFinite(v.x) || !isFinite(v.y)) return null;
      out.x = (v.x * 0.5 + 0.5) * this._w; out.y = (-v.y * 0.5 + 0.5) * this._h;
      return out;
    }

    _drawFlight(ctx, dt, d) {
      const w = this._w, h = this._h, sh = d.ship, objs = d.objects || [];
      const f = d.shipForward, cam = d.camera && this._v ? d.camera : null;
      const shx = num(sh.x, 0), shy = num(sh.y, 0), shz = num(sh.z, 0);

      // what the compass of the old display points at: in a mission the nearest thing the mission wants, else the nearest object; the lock is the sim's (players_ship->target from sf_lockon.js, d.lock)
      let near = null, nearD2 = Infinity; const V = this.V, aims = d.mission && d.mission.marks ? d.mission.marks.filter((m) => m.hot) : objs;
      for (let i = 0; !V && i < aims.length; i++) {
        const o = aims[i];
        if (!o) continue;
        const dx = wrapDelta(num(o.x, 0) - shx), dy = wrapDelta(num(o.y, 0) - shy), hd2 = dx * dx + dy * dy;
        if (hd2 < nearD2) { nearD2 = hd2; near = o; }
      }
      const lock = d.lock || null;

      // heading: bearing = game heading + 180 deg (heading 0 flies to -y, north = +y); invented smoothing
      const ROT = SF.ROT || (1 << 20);
      const target = num(sh.x_rot, 0) / ROT * TAU + Math.PI;
      if (this._hdg === null || dt === 0) this._hdg = target;
      else this._hdg += angDelta(target - this._hdg) * (1 - Math.exp(-20 * dt));
      this._hdg = angDelta(this._hdg);
      if (!V) this._drawCompass(ctx, w, this._hdg, sh, near, Math.sqrt(nearD2), d);

      // reticle: smoothly follows the projection of shipPos + nose * 320 units
      let tx = w * 0.5, ty = h * 0.5;
      const P = this._pt || (this._pt = { x: 0, y: 0 });
      if (cam && d.shipPos && f) {
        const p = this._proj(cam, d.shipPos.x + f.x * 320, d.shipPos.y + f.y * 320, d.shipPos.z + f.z * 320, P);
        if (p) { tx = clamp(p.x, -w, 2 * w); ty = clamp(p.y, -h, 2 * h); }
      }
      const k = dt > 0 ? 1 - Math.exp(-22 * dt) : 1;
      this._retX += (tx - this._retX) * k; this._retY += (ty - this._retY) * k;
      if (!isFinite(this._retX) || !isFinite(this._retY)) { this._retX = tx; this._retY = ty; }
      if (V) { V.overlay(this, dt, d); return; }
      this._drawReticle(ctx, this._retX, this._retY, !!lock);
      const UO = SF.uiOptions || {};
      // gameplay options HUD cues (all view-only, individually gated by SF.uiOptions)
      if (UO.impactPipper && cam && d.impact) this._drawImpactPipper(ctx, cam, d, w, h);
      if (UO.hitDirection && this._hitMarkT > 0) this._drawHitConfirm(ctx, dt, this._retX, this._retY);
      else if (this._hitMarkT > 0) { this._hitMarkT = Math.max(0, this._hitMarkT - dt); if (this._hitMarkT <= 0) this._hitMarkKill = false; }
      // mouse flight: the aim ring the nose is steering to, tied to the reticle
      if (d.aim && cam) {
        const p = this._proj(cam, d.aim.x, d.aim.y, d.aim.z, this._pa || (this._pa = { x: 0, y: 0 }));
        if (p) {
          const ax = clamp(p.x, 20, w - 20), ay = clamp(p.y, 20, h - 20), dx = ax - this._retX, dy = ay - this._retY, l = Math.hypot(dx, dy);
          ctx.save(); ctx.strokeStyle = 'rgba(255, 205, 130, 0.95)'; ctx.shadowColor = 'rgba(255, 160, 60, 0.7)'; ctx.shadowBlur = 8; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(ax, ay, 11, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(ax, ay, 1.6, 0, TAU); ctx.fillStyle = '#ffd9a0'; ctx.fill();
          if (l > 36) { ctx.globalAlpha = 0.35; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(this._retX + dx / l * 24, this._retY + dy / l * 24); ctx.lineTo(ax - dx / l * 12, ay - dy / l * 12); ctx.stroke(); } ctx.restore();
        }
      }

      // lock brackets on the real target (the look is Antigravity's corner brackets)
      if (lock && cam) this._drawLock(ctx, dt, d, lock, lock.id);
      else { this._lockBox = null; this._lockId = null; }
      this._said.length = 0;
      // mission mode (invented look): the targets and the mothership, on the picture or as an arrow at its edge
      if (cam && d.mission) this._drawMarks(ctx, cam, d, w, h);
      const bay = d.mission && d.mission.docked;
      if (cam && d.air && d.air.length && !bay) this._drawAir(ctx, cam, d, w, h, lock);
      this._drawAttackers(ctx, d, w, h);
      // invented (T-031): a chevron on a ring round the reticle for every weapon homing on the player, nearer = redder, faster: on the side of the screen where it is, as the
      // other arrows (SF.Visor.way), and BEHIND when it is there
      if (cam) for (const t of d.threats || []) {
        const v = this._v, q = this._way || (this._way = {}), K = this._sideOf || (this._sideOf = new WeakMap()), id = t.e || t; v.set(sx(SF.unwrapNear(t.x, d.refX)), sy(t.z == null ? shz : t.z), sz(SF.unwrapNear(t.y, d.refY))).applyMatrix4(cam.matrixWorldInverse);
        SF.Visor.way(v.x, v.y, v.z, K.get(id) || 0, q); K.set(id, q.side); const rel = Math.atan2(q.ux, -q.uy), k2 = clamp(1 - v.length() / (40 * SF.CELL), 0.15, 1), R = Math.min(w, h) * 0.17;
        const px = w * 0.5 + q.ux * R, py = h * 0.5 + q.uy * R, pulse = 0.55 + 0.45 * Math.sin(performance.now() * (0.006 + 0.016 * k2));
        ctx.save(); ctx.translate(px, py); ctx.rotate(rel); ctx.fillStyle = 'rgba(255,' + Math.round(150 - 110 * k2) + ',50,' + (0.35 + 0.6 * pulse).toFixed(2) + ')'; ctx.shadowColor = '#ff3018'; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(11, 7); ctx.lineTo(0, 2); ctx.lineTo(-11, 7); ctx.closePath(); ctx.fill(); ctx.restore();
        if (q.back) { ctx.save(); ctx.font = this._font(10); ctx.textBaseline = 'middle'; ctx.textAlign = q.ux > 0 ? 'right' : 'left'; ctx.fillStyle = 'rgba(255, 205, 170, 0.95)'; ctx.shadowColor = 'rgba(0, 0, 0, 0.9)'; ctx.shadowBlur = 4; this._say(ctx, 'BEHIND', px - q.ux * 14, py - q.uy * 14); ctx.restore(); }
      }
      if (UO.firingMarkers && cam) this._drawFiringMarkers(ctx, dt, cam, d, w, h, shx, shy);
      else if (this._shooters.length) this._decayList(this._shooters, dt);
      if (UO.hitDirection && this._hitArcs.length) this._drawHitArcs(ctx, dt, w, h, shx, shy);
      else if (this._hitArcs.length) this._decayList(this._hitArcs, dt);
      if (UO.pullUpWarn && d.pullUp) this._drawPullUp(ctx, w, h, d.pullUp);
      // invented: a red edge flash when the player's ship is hit (laser, missile)
      if (this._hitT > 0) {
        this._hitT -= dt;
        const a = Math.max(0, this._hitT / 0.35) * 0.45, g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
        g.addColorStop(0, 'rgba(255, 40, 20, 0)'); g.addColorStop(1, 'rgba(255, 40, 20, ' + a.toFixed(3) + ')');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
      if (this._gems.length) this._drawGems(ctx, dt);
    }
    // marks at the edge stand on a ring round the middle
    _edge(ux, uy, f) { const l = Math.min(this._w, this._h) * f; return { x: this._w * 0.5 + ux * l, y: this._h * 0.5 + uy * l }; }
    _font(px) { return 'bold ' + px + 'px ' + MONO; }
    // a name that would lie on another one of this frame is left out
    _say(ctx, s, x, y) {
      const said = this._said, al = ctx.textAlign, tw = ctx.measureText(s).width, x0 = al === 'right' ? x - tw : al === 'left' || al === 'start' ? x : x - tw / 2;
      for (const r of said) if (x0 < r[2] && x0 + tw > r[0] && Math.abs(y - r[1]) < 13) return; said.push([x0 - 4, y, x0 + tw + 4]); ctx.fillText(s, x, y);
    }

    // mission marks: a diamond with name and distance where the thing is; off the picture, an arrow on a ring
    _drawMarks(ctx, cam, d, w, h) {
      const v = this._v, near = (a, r) => SF.unwrapNear(a, r);
      ctx.save(); ctx.font = this._font(10); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      let c1 = 1e9, c2 = 1e9; for (const m of d.mission.marks) if (m.kind === 'target') { if (m.dist < c1) { c2 = c1; c1 = m.dist; } else if (m.dist < c2) c2 = m.dist; }
      // the nearest first; a name that would lie on another one is left out
      const order = this._order || (this._order = []); order.length = 0; for (const m of d.mission.marks) order.push(m); order.sort((a, b) => a.dist - b.dist);
      for (const m of order) {
        const tgt = m.kind === 'target', col = tgt ? '255, 82, 82' : (m.hot ? '120, 240, 255' : '120, 200, 235'), a = m.hot ? 0.95 : 0.55;
        v.set(sx(near(m.x, d.refX)), sy(m.z), sz(near(m.y, d.refY))).applyMatrix4(cam.matrixWorldInverse);
        const front = v.z < -0.5, cx = v.x, cy = v.y;
        let px = 0, py = 0, on = false;
        if (front) { v.applyMatrix4(cam.projectionMatrix); px = (v.x * 0.5 + 0.5) * w; py = (-v.y * 0.5 + 0.5) * h; on = px > 30 && px < w - 30 && py > 60 && py < h - 40; }
        ctx.strokeStyle = 'rgba(' + col + ', ' + a + ')'; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 1.6; ctx.shadowColor = 'rgba(' + col + ', 0.8)'; ctx.shadowBlur = 8;
        if (on) {
          if (m.dist < 3 && !tgt) continue;             // on top of her: the mark would only cover the bay
          const s = tgt ? 7 : 9;
          ctx.beginPath(); ctx.moveTo(px, py - s); ctx.lineTo(px + s, py); ctx.lineTo(px, py + s); ctx.lineTo(px - s, py); ctx.closePath(); ctx.stroke();
          ctx.shadowBlur = 0; this._say(ctx, m.label + '  ' + m.dist.toFixed(0), px, py - s - 9);
        } else if (!tgt || m.dist <= c2) {              // (of the targets out of the picture only the two nearest: 17 arrows say nothing)
          // direction on the screen: camera space x right, y up (behind the camera: the same, it points the way round)
          const l = Math.hypot(cx, cy) || 1, ux = cx / l, uy = -cy / l, E = this._edge(ux, uy, 0.40), ex = E.x, ey = E.y;
          ctx.save(); ctx.translate(ex, ey); ctx.rotate(Math.atan2(uy, ux));
          ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-7, -8); ctx.lineTo(-3, 0); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.restore();
          // the label on the inner side of the arrow
          ctx.shadowBlur = 0; ctx.textAlign = ux > 0.35 ? 'right' : ux < -0.35 ? 'left' : 'center';
          this._say(ctx, m.label + '  ' + m.dist.toFixed(0), ex - ux * 20, ey - uy * 20 + (Math.abs(ux) <= 0.35 ? 0 : -14)); ctx.textAlign = 'center';
        }
      }
      ctx.restore();
    }

    // invented: a small chevron over every enemy fighter in the picture (hollow far away, solid when it hunts the player, solid
    // green for a wingman at its place), a diamond on a satellite, brackets round a cruiser, a square on a vehicle; the nearest
    // of these that the mission is about has its name and distance;
    // one arrow at the edge for the nearest one that matters: a mission target, or a hunter within 45 cells
    _drawAir(ctx, cam, d, w, h, lock) {
      const v = this._v; let best = null, name = null;
      ctx.save(); ctx.lineWidth = 1.5; ctx.font = this._font(10); ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      for (const q of d.air) {
        if (q.kind === 'chute' || q.kind === 'missile') continue;
        const role = q.must || q.save;
        v.set(sx(SF.unwrapNear(q.x, d.refX)), sy(q.z), sz(SF.unwrapNear(q.y, d.refY))).applyMatrix4(cam.matrixWorldInverse);
        const cx = v.x, cy = v.y; let on = false, px = 0, py = 0;
        if (v.z < -0.5) { v.applyMatrix4(cam.projectionMatrix); px = (v.x * 0.5 + 0.5) * w; py = (-v.y * 0.5 + 0.5) * h; on = px > 12 && px < w - 12 && py > 30 && py < h - 20; }
        if (!on) { if (!q.friend && (q.must || (q.onMe && q.dist < 45)) && (!best || q.dist < best.dist)) best = { dist: q.dist, cx, cy, must: q.must, q }; continue; }
        if (q.dist > (q.kind === 'fighter' ? 110 : role ? 181 : 70) || (lock && lock.id === q.e)) continue;
        const a = clamp(1.15 - q.dist / 110, 0.3, 0.95), col = q.friend ? '88, 255, 158' : '255, 84, 66', s = 4.5 + 2 * a, y = py - 12 - 60 / Math.max(3, q.dist);
        if (q.kind !== 'fighter') {
          const r = q.kind === 'big' ? clamp(520 / Math.max(4, q.dist), 9, 70) : 6 + 26 / Math.max(3, q.dist), c = r * 0.45; ctx.strokeStyle = 'rgba(' + col + ', ' + (role ? Math.max(a, 0.75) : a * 0.7).toFixed(2) + ')'; ctx.beginPath();
          if (q.kind === 'sat') { ctx.moveTo(px, py - r); ctx.lineTo(px + r, py); ctx.lineTo(px, py + r); ctx.lineTo(px - r, py); ctx.closePath(); }
          else if (q.kind === 'car') ctx.rect(px - r * 0.8, py - r * 0.8, r * 1.6, r * 1.6);
          else for (const [ax, ay] of [[-1, -0.6], [1, -0.6], [1, 0.6], [-1, 0.6]]) { ctx.moveTo(px + ax * (r - c), py + ay * r); ctx.lineTo(px + ax * r, py + ay * r); ctx.lineTo(px + ax * r, py + ay * (r - c * 0.8)); }
          ctx.stroke(); if (role && (!name || q.dist < name.q.dist)) name = { q, px, y: py - r * (q.kind === 'big' ? 0.6 : 1) - 9, col }; continue;
        }
        ctx.strokeStyle = ctx.fillStyle = 'rgba(' + col + ', ' + a.toFixed(2) + ')'; ctx.beginPath(); ctx.moveTo(px - s, y - s); ctx.lineTo(px, y); ctx.lineTo(px + s, y - s); if (q.onMe || q.wing) { ctx.closePath(); ctx.fill(); } else ctx.stroke();
        if (role) { ctx.beginPath(); ctx.arc(px, y - s - 6, 2, 0, TAU); ctx.fill(); }
      }
      if (name) { ctx.shadowColor = 'rgba(0, 0, 0, 0.9)'; ctx.shadowBlur = 4; ctx.fillStyle = 'rgba(' + name.col + ', 1)'; this._say(ctx, (name.q.save ? 'PROTECT ' : '') + SF.craftName(name.q) + '  ' + name.q.dist.toFixed(0), name.px, name.y); }
      if (best) {
        const l = Math.hypot(best.cx, best.cy) || 1, ux = best.cx / l, uy = -best.cy / l, E = this._edge(ux, uy, 0.36), ex = E.x, ey = E.y;
        ctx.fillStyle = 'rgba(255, 84, 66, 0.9)'; ctx.shadowColor = 'rgba(255, 60, 40, 0.8)'; ctx.shadowBlur = 8;
        ctx.save(); ctx.translate(ex, ey); ctx.rotate(Math.atan2(uy, ux)); ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-6, -7); ctx.lineTo(-2, 0); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill(); ctx.restore();
        ctx.shadowBlur = 0; ctx.textAlign = ux > 0.35 ? 'right' : ux < -0.35 ? 'left' : 'center'; this._say(ctx, (best.must && best.q.kind === 'fighter' ? 'TARGET' : SF.craftName(best.q)) + '  ' + best.dist.toFixed(0), ex - ux * 19, ey - uy * 19 + (Math.abs(ux) <= 0.35 ? 0 : -13));
      }
      ctx.restore();
    }
    // Star3000.c ~859-883 "Display attacking stats": at the bottom centre one icon for every missile on its way to the
    // player (blinking) and one for every fighter hunting the player (cockpit_missiles, cockpit_enemysmall; our own icons)
    _drawAttackers(ctx, d, w, h) {
      const mi = Math.min(8, num(d.incoming, 0)), n = Math.min(16, num(d.attackers, 0)); if (mi + n < 1 || d.dead) return;
      const st = 17, y = h - 122, x0 = w * 0.5 - (mi + n - 1) * st / 2;
      ctx.save(); ctx.shadowColor = 'rgba(255, 60, 40, 0.8)'; ctx.shadowBlur = 6;
      for (let i = 0; i < mi + n; i++) {
        const x = x0 + i * st; ctx.beginPath();
        if (i < mi) { if (performance.now() % 320 < 160) continue; ctx.fillStyle = '#ffb060'; ctx.moveTo(x, y - 7); ctx.lineTo(x + 2.4, y - 3); ctx.lineTo(x + 2.4, y + 4); ctx.lineTo(x + 5, y + 7); ctx.lineTo(x - 5, y + 7); ctx.lineTo(x - 2.4, y + 4); ctx.lineTo(x - 2.4, y - 3); }
        else { ctx.fillStyle = '#ff5442'; ctx.moveTo(x, y - 7); ctx.lineTo(x + 2, y); ctx.lineTo(x + 7, y + 5); ctx.lineTo(x + 1.8, y + 3.6); ctx.lineTo(x, y + 6); ctx.lineTo(x - 1.8, y + 3.6); ctx.lineTo(x - 7, y + 5); ctx.lineTo(x - 2, y); }
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }

    // from antigravity/src/ui.js renderFlightHud (segmented reticle)
    _drawReticle(ctx, x, y, locked) {
      ctx.save();
      const col = locked ? '#58ff9e' : 'rgba(150, 228, 255, 0.86)';
      ctx.strokeStyle = col;
      ctx.lineWidth = locked ? 2.0 : 1.5;
      const arcR = locked ? 18 : 15;
      for (let q = 0; q < 4; q++) {
        ctx.beginPath();
        ctx.arc(x, y, arcR, q * Math.PI * 0.5 + 0.24, (q + 1) * Math.PI * 0.5 - 0.24);
        ctx.stroke();
      }
      const rIn = 6, rOut = locked ? 24 : 20;
      ctx.beginPath();
      ctx.moveTo(x - rOut, y); ctx.lineTo(x - rIn, y);
      ctx.moveTo(x + rIn, y); ctx.lineTo(x + rOut, y);
      ctx.moveTo(x, y - rOut); ctx.lineTo(x, y - rIn);
      ctx.moveTo(x, y + rIn); ctx.lineTo(x, y + rOut);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // from antigravity/src/ui.js (smooth-snapping green corner brackets); no HP bar
    _drawLock(ctx, dt, d, o, id) {
      const w = this._w, h = this._h, cam = d.camera, sh = d.ship;
      const refX = num(d.refX, num(sh.x, 0)), refY = num(d.refY, num(sh.y, 0));
      const unwrapNear = (v, ref) => ref + wrapDelta(v - ref);
      const X = sx(unwrapNear(num(o.x, 0), refX)), Z = sz(unwrapNear(num(o.y, 0), refY));
      const oz = num(o.z, 0), y0 = sy(oz), y1 = Math.max(sy(num(o.top, oz + 1)), y0 + 4), hw = num(o.hw, 7);
      let x0 = Infinity, ya = Infinity, x1 = -Infinity, yb = -Infinity, any = false;
      const P = this._pc || (this._pc = { x: 0, y: 0 });
      for (let c = 0; c < 8; c++) {
        const p = this._proj(cam, X + ((c & 1) ? hw : -hw), (c & 2) ? y1 : y0, Z + ((c & 4) ? hw : -hw), P);
        if (!p) continue;
        any = true;
        if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
        if (p.y < ya) ya = p.y; if (p.y > yb) yb = p.y;
      }
      if (!any) { this._lockBox = null; this._lockId = null; return; }
      const pad = 9;
      const tx0 = Math.max(10, x0 - pad), ty0 = Math.max(10, ya - pad);
      const tx1 = Math.min(w - 10, x1 + pad), ty1 = Math.min(h - 10, yb + pad);
      if (!this._lockBox || this._lockId !== id) {
        this._lockBox = { x0: this._retX - 36, y0: this._retY - 36, x1: this._retX + 36, y1: this._retY + 36 };
        this._lockId = id;
      }
      const b = this._lockBox, k = dt > 0 ? 1 - Math.exp(-18 * dt) : 1;
      b.x0 += (tx0 - b.x0) * k; b.y0 += (ty0 - b.y0) * k; b.x1 += (tx1 - b.x1) * k; b.y1 += (ty1 - b.y1) * k;
      const len = Math.max(8, Math.min(20, (b.x1 - b.x0) * 0.28, (b.y1 - b.y0) * 0.28));
      ctx.save();
      const cyan = o.colour === 'cyan';
      ctx.strokeStyle = cyan ? '#4ee8ff' : '#4eff95';
      ctx.lineWidth = o.outlined ? 3.2 : 2.0;             // thicker while the original would outline the target itself
      ctx.shadowColor = cyan ? 'rgba(78, 232, 255, 0.55)' : 'rgba(78, 255, 149, 0.55)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(b.x0, b.y0 + len); ctx.lineTo(b.x0, b.y0); ctx.lineTo(b.x0 + len, b.y0);
      ctx.moveTo(b.x1 - len, b.y0); ctx.lineTo(b.x1, b.y0); ctx.lineTo(b.x1, b.y0 + len);
      ctx.moveTo(b.x0, b.y1 - len); ctx.lineTo(b.x0, b.y1); ctx.lineTo(b.x0 + len, b.y1);
      ctx.moveTo(b.x1 - len, b.y1); ctx.lineTo(b.x1, b.y1); ctx.lineTo(b.x1, b.y1 - len);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.font = 'bold 10.5px ' + MONO;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      const showInfo = !!(SF.uiOptions && SF.uiOptions.targetInfo);
      const label = (o.name || 'OBJECT') + ' [' + (o.sector || sectorOf(o.x, o.y)) + ']' +
        (showInfo && typeof o.dist === 'number' ? ' · ' + o.dist.toFixed(1) + 'c' : '');
      const lx = (b.x0 + b.x1) * 0.5, ly = Math.max(22, b.y0 - 7);
      if (showInfo) {
        const tw = ctx.measureText(label).width + 12;
        ctx.fillStyle = 'rgba(6, 14, 26, 0.78)';
        ctx.fillRect(lx - tw * 0.5, ly - 11, tw, 15);
      }
      ctx.fillStyle = cyan ? '#9ef4ff' : '#a8ffc6';
      ctx.fillText(label, lx, ly);
      if (showInfo && typeof o.hp === 'number' && typeof o.maxHp === 'number' && o.maxHp > 0) {
        const bw = Math.max(64, Math.min(132, b.x1 - b.x0)), bx = lx - bw * 0.5, by = Math.min(h - 26, b.y1 + 6);
        const frac = o.indestructible ? 1 : clamp(o.hp / o.maxHp, 0, 1);
        ctx.fillStyle = 'rgba(6, 14, 26, 0.82)';
        ctx.fillRect(bx - 2, by - 1, bw + 4, 20);
        ctx.strokeStyle = 'rgba(120, 225, 255, 0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, by + 1, bw, 5);
        ctx.fillStyle = o.indestructible ? '#c792ff' : frac > 0.5 ? '#4eff95' : frac > 0.25 ? '#ffc857' : '#ff5252';
        ctx.fillRect(bx + 1, by + 2, Math.max(0, (bw - 2) * frac), 3);
        const hpTxt = o.indestructible ? 'ARMOUR MAX' : ('HP ' + o.hp + '/' + o.maxHp + (o.hitsLeft ? ' · ' + o.hitsLeft + (o.hitsLeft === 1 ? ' HIT' : ' HITS') : ''));
        ctx.font = 'bold 9.5px ' + MONO;
        ctx.fillStyle = '#eaf6ff';
        ctx.fillText(hpTxt, lx, by + 16);
      }
      ctx.restore();
    }

    _decayList(arr, dt) {
      let w = 0;
      for (let i = 0; i < arr.length; i++) { arr[i].t -= dt; if (arr[i].t > 0) arr[w++] = arr[i]; }
      arr.length = w;
    }

    // High-contrast outgoing hit/kill X-ticks around the reticle (dark backing stroke + bright foreground)
    _drawHitConfirm(ctx, dt, rx, ry) {
      this._hitMarkT = Math.max(0, this._hitMarkT - dt);
      const kill = this._hitMarkKill;
      const a = clamp(this._hitMarkT / (kill ? 0.28 : 0.18), 0, 1);
      if (this._hitMarkT <= 0) this._hitMarkKill = false;
      const r0 = kill ? 9 : 8, r1 = (kill ? 19 : 15) + (1 - a) * 4;
      ctx.save();
      ctx.lineCap = 'round';
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass === 0
          ? 'rgba(4, 10, 20, ' + (0.85 * a).toFixed(3) + ')'
          : (kill ? 'rgba(255, 218, 92, ' + a.toFixed(3) + ')' : 'rgba(130, 255, 220, ' + a.toFixed(3) + ')');
        ctx.lineWidth = pass === 0 ? 4.4 : (kill ? 2.4 : 1.9);
        ctx.beginPath();
        for (let q = 0; q < 4; q++) {
          const ang = Math.PI * 0.25 + q * Math.PI * 0.5, ca = Math.cos(ang), sa = Math.sin(ang);
          ctx.moveTo(rx + ca * r0, ry + sa * r0);
          ctx.lineTo(rx + ca * r1, ry + sa * r1);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Directional hit arcs pointing toward the attacker in the player's horizontal frame
    _drawHitArcs(ctx, dt, w, h, shx, shy) {
      this._decayList(this._hitArcs, dt);
      if (!this._hitArcs.length) return;
      const R = Math.min(w, h) * 0.21, cx = w * 0.5, cy = h * 0.5, yaw = this._hdg - Math.PI;
      ctx.save();
      for (const arc of this._hitArcs) {
        const dx = wrapDelta(arc.x - shx), dy = wrapDelta(arc.y - shy);
        const rel = -(Math.atan2(-dx, -dy) + yaw) - Math.PI * 0.5;
        const a = clamp(arc.t / arc.maxT, 0, 1), span = 0.26 + 0.14 * arc.mag;
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(6, 10, 18, ' + (0.78 * a).toFixed(3) + ')';
        ctx.lineWidth = 9;
        ctx.beginPath(); ctx.arc(cx, cy, R, rel - span, rel + span); ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 68, 42, ' + (0.95 * a).toFixed(3) + ')';
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(cx, cy, R, rel - span, rel + span); ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 220, 165, ' + (0.85 * a).toFixed(3) + ')';
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(cx, cy, R - 3, rel - span * 0.65, rel + span * 0.65); ctx.stroke();
      }
      ctx.restore();
    }

    // Terrain pull-up chevron and time-to-impact badge
    _drawPullUp(ctx, w, h, pu) {
      const cx = w * 0.5, cy = h * 0.5 + Math.min(86, h * 0.11);
      const urgent = pu.tti < 0.75, blink = !urgent || ((performance.now() * 0.012 | 0) & 1) === 0;
      const col = urgent ? '#ff4838' : '#ffc247';
      ctx.save();
      ctx.fillStyle = 'rgba(6, 12, 22, 0.84)';
      const bw = 152, bh = 22;
      ctx.fillRect(cx - bw * 0.5, cy - 12, bw, bh);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.8;
      ctx.strokeRect(cx - bw * 0.5, cy - 12, bw, bh);
      if (blink) {
        for (let k = 0; k < 2; k++) {
          const yy = cy - 22 - k * 9;
          for (let pass = 0; pass < 2; pass++) {
            ctx.strokeStyle = pass === 0 ? 'rgba(4, 10, 20, 0.88)' : col;
            ctx.lineWidth = pass === 0 ? 4.6 : 2.3;
            ctx.beginPath();
            ctx.moveTo(cx - 22, yy + 7); ctx.lineTo(cx, yy); ctx.lineTo(cx + 22, yy + 7);
            ctx.stroke();
          }
        }
      }
      ctx.font = this._font(11.5);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = urgent ? '#ffd9d2' : '#fff0c2';
      ctx.fillText('PULL UP  ' + pu.tti.toFixed(1) + 's', cx, cy - 1);
      ctx.restore();
    }

    // Active ground-gun and SAM threat diamonds projected into the 3D view (or edge ticks when off-screen)
    _drawFiringMarkers(ctx, dt, cam, d, w, h, shx, shy) {
      this._decayList(this._shooters, dt);
      if (!this._shooters.length) return;
      const refX = num(d.refX, shx), refY = num(d.refY, shy), v = this._v;
      ctx.save();
      ctx.font = this._font(9.5);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const s of this._shooters) {
        if (s.src && s.src.alive) { s.x = s.src.x / 16777216; s.y = s.src.y / 16777216; s.z = s.src.z / 16777216; }
        const a = clamp(s.t, 0, 1), sam = s.kind === 'SAM';
        const col = sam ? '255, 74, 56' : '255, 174, 66';
        const ux = refX + wrapDelta(s.x - refX), uy = refY + wrapDelta(s.y - refY);
        v.set(sx(ux), sy(s.z), sz(uy)).applyMatrix4(cam.matrixWorldInverse);
        const front = v.z < -0.5, cx = v.x, cy = v.y;
        let px = 0, py = 0, on = false;
        if (front) {
          v.applyMatrix4(cam.projectionMatrix);
          px = (v.x * 0.5 + 0.5) * w; py = (-v.y * 0.5 + 0.5) * h;
          on = px > 24 && px < w - 24 && py > 40 && py < h - 24;
        }
        if (on) {
          const r = sam ? 9 : 6.5;
          for (let pass = 0; pass < 2; pass++) {
            ctx.strokeStyle = pass === 0 ? 'rgba(4, 10, 20, ' + (0.85 * a).toFixed(3) + ')' : 'rgba(' + col + ', ' + (0.95 * a).toFixed(3) + ')';
            ctx.lineWidth = pass === 0 ? 3.8 : 1.8;
            ctx.beginPath();
            ctx.moveTo(px, py - r); ctx.lineTo(px + r, py); ctx.lineTo(px, py + r); ctx.lineTo(px - r, py);
            ctx.closePath(); ctx.stroke();
          }
          if (sam) {
            ctx.fillStyle = 'rgba(6, 12, 22, ' + (0.76 * a).toFixed(3) + ')';
            ctx.fillRect(px - 16, py - r - 14, 32, 12);
            ctx.fillStyle = 'rgba(255, 195, 180, ' + a.toFixed(3) + ')';
            ctx.fillText('SAM', px, py - r - 8);
          }
        } else {
          const l = Math.hypot(cx, cy) || 1, dx = cx / l, dy = -cy / l;
          const E = this._edge(dx, dy, 0.34), ex = E.x, ey = E.y;
          ctx.fillStyle = 'rgba(4, 10, 20, ' + (0.8 * a).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(ex, ey, 5.5, 0, TAU); ctx.fill();
          ctx.fillStyle = 'rgba(' + col + ', ' + (0.95 * a).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(ex, ey, 3.6, 0, TAU); ctx.fill();
        }
      }
      ctx.restore();
    }

    // Side-effect-free laser lead pipper and Mega Bomb ballistic CCIP drop sight
    _drawImpactPipper(ctx, cam, d, w, h) {
      const imp = d.impact, refX = num(d.refX, 0), refY = num(d.refY, 0), P = this._pip || (this._pip = { x: 0, y: 0 });
      ctx.save();
      if (imp.laser) {
        const L = imp.laser;
        const p = this._proj(cam, sx(refX + wrapDelta(L.x - refX)), sy(L.z), sz(refY + wrapDelta(L.y - refY)), P);
        if (p && p.x > 10 && p.x < w - 10 && p.y > 10 && p.y < h - 10) {
          const onObj = L.kind === 'object';
          const fg = onObj ? '#ffcf5c' : '#6ef2ff';
          ctx.strokeStyle = 'rgba(4, 10, 20, 0.75)'; ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.arc(p.x, p.y, onObj ? 7.5 : 5.5, 0, TAU); ctx.stroke();
          ctx.strokeStyle = fg; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(p.x, p.y, onObj ? 7.5 : 5.5, 0, TAU); ctx.stroke();
          ctx.fillStyle = fg;
          ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, TAU); ctx.fill();
        }
      }
      if (imp.bomb) {
        const B = imp.bomb;
        const p = this._proj(cam, sx(refX + wrapDelta(B.x - refX)), sy(B.z), sz(refY + wrapDelta(B.y - refY)), P);
        if (p && p.x > 10 && p.x < w - 10 && p.y > 10 && p.y < h - 10) {
          const onObj = B.kind === 'object', fg = onObj ? '#ff7a52' : '#ffd166';
          // Dashed CCIP fall line from reticle to bomb impact ellipse
          ctx.strokeStyle = 'rgba(4, 10, 20, 0.65)'; ctx.lineWidth = 2.6;
          ctx.setLineDash([5, 5]);
          ctx.beginPath(); ctx.moveTo(this._retX, this._retY + 18); ctx.lineTo(p.x, p.y); ctx.stroke();
          ctx.strokeStyle = fg; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(this._retX, this._retY + 18); ctx.lineTo(p.x, p.y); ctx.stroke();
          ctx.setLineDash([]);
          for (let pass = 0; pass < 2; pass++) {
            ctx.strokeStyle = pass === 0 ? 'rgba(4, 10, 20, 0.85)' : fg;
            ctx.lineWidth = pass === 0 ? 3.8 : 1.8;
            ctx.beginPath(); ctx.ellipse(p.x, p.y, 13, 7.5, 0, 0, TAU); ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(p.x - 5, p.y); ctx.lineTo(p.x + 5, p.y);
            ctx.moveTo(p.x, p.y - 4); ctx.lineTo(p.x, p.y + 4);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    // from antigravity/src/ui.js _renderCurvedHolographicCompass, moved to the top centre
    _drawCompass(ctx, w, hdg, sh, near, nearDist, d) {
      const s = clamp((w * 0.5 - 300) / 150, 0.6, 1);   // invented: shrink on narrow windows
      const cx = w * 0.5, rx = 132 * s, ry = 34 * s, dialCy = 14 + ry + 10;
      const theta = (bearing) => (bearing - hdg) - Math.PI * 0.5;   // heading-up, clockwise
      ctx.save();

      const bg = ctx.createRadialGradient(cx, dialCy, 6, cx, dialCy, rx);
      bg.addColorStop(0, 'rgba(10, 26, 44, 0.42)');
      bg.addColorStop(0.8, 'rgba(8, 20, 36, 0.28)');
      bg.addColorStop(1, 'rgba(8, 20, 36, 0.0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.ellipse(cx, dialCy, rx + 14, ry + 10, 0, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = 'rgba(92, 224, 255, 0.72)';
      ctx.lineWidth = 2.0;
      ctx.shadowColor = 'rgba(80, 215, 255, 0.55)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.ellipse(cx, dialCy, rx + 6, ry + 4, 0, -0.52, 0.52);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, dialCy, rx + 6, ry + 4, 0, Math.PI - 0.52, Math.PI + 0.52);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(110, 220, 255, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.ellipse(cx, dialCy, rx, ry, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(110, 220, 255, 0.16)';
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.75, dialCy); ctx.lineTo(cx + rx * 0.75, dialCy);
      ctx.moveTo(cx, dialCy - ry * 0.75); ctx.lineTo(cx, dialCy + ry * 0.75);
      ctx.stroke();

      // ticks every 15 deg
      for (let i = 0; i < 24; i++) {
        const t = theta(i * TAU / 24), major = (i % 6 === 0), r0 = major ? 0.82 : 0.90;
        const ca = Math.cos(t), sa = Math.sin(t);
        ctx.strokeStyle = major ? 'rgba(185, 240, 255, 0.85)' : 'rgba(120, 210, 255, 0.36)';
        ctx.lineWidth = major ? 1.6 : 1.0;
        ctx.beginPath();
        ctx.moveTo(cx + ca * rx * r0, dialCy + sa * ry * r0);
        ctx.lineTo(cx + ca * rx, dialCy + sa * ry);
        ctx.stroke();
      }

      // cardinals: N = +y, E = +x (bearing clockwise from north)
      ctx.font = 'bold 11px ' + MONO;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const card = [[0, 'N', '#ff8e7a'], [Math.PI * 0.5, 'E', '#bceeff'], [Math.PI, 'S', '#bceeff'], [Math.PI * 1.5, 'W', '#bceeff']];
      for (const c of card) {
        const t = theta(c[0]);
        ctx.fillStyle = c[2];
        ctx.fillText(c[1], cx + Math.cos(t) * rx * 0.67, dialCy + Math.sin(t) * ry * 0.67);
      }

      // centre fighter pip
      ctx.fillStyle = '#e8faff';
      ctx.beginPath();
      ctx.moveTo(cx, dialCy - 5); ctx.lineTo(cx - 4, dialCy + 4); ctx.lineTo(cx, dialCy + 2); ctx.lineTo(cx + 4, dialCy + 4);
      ctx.closePath();
      ctx.fill();

      // nearest object: amber arc + chevron
      if (near) {
        const dx = wrapDelta(num(near.x, 0) - num(sh.x, 0)), dy = wrapDelta(num(near.y, 0) - num(sh.y, 0));
        const t = theta(Math.atan2(dx, dy));
        ctx.strokeStyle = 'rgba(255, 186, 66, 0.82)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(cx, dialCy, rx * 0.94, ry * 0.94, 0, t - 0.22, t + 0.22);
        ctx.stroke();
        ctx.save();
        ctx.translate(cx + Math.cos(t) * (rx + 2), dialCy + Math.sin(t) * (ry + 2));
        ctx.rotate(Math.atan2(Math.sin(t) * ry, Math.cos(t) * rx));
        ctx.fillStyle = '#ffc857';
        ctx.shadowColor = '#ffaa22';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(7, 0); ctx.lineTo(-4, -5); ctx.lineTo(-2, 0); ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // sector badge under the dial
      const badgeY = dialCy + ry + 18, bw = 54, bh = 21;
      ctx.fillStyle = 'rgba(10, 26, 44, 0.72)';
      ctx.strokeStyle = 'rgba(98, 224, 255, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(cx - bw * 0.5, badgeY - bh * 0.5, bw, bh, 4);
      else ctx.rect(cx - bw * 0.5, badgeY - bh * 0.5, bw, bh);
      ctx.fill();
      ctx.stroke();
      ctx.font = 'bold 13.5px ' + MONO;
      ctx.fillStyle = '#ffd57e';
      ctx.textAlign = 'center';
      ctx.fillText(sectorOf(sh.x, sh.y), cx, badgeY + 0.5);
      if (near) {
        ctx.font = 'bold 10.5px ' + MONO;
        ctx.fillStyle = 'rgba(195, 236, 255, 0.85)';
        ctx.textAlign = 'left';
        ctx.fillText((near.kind === 'mother' ? 'MOTHERSHIP ' : 'TARG ') + (near.sector || sectorOf(near.x, near.y)) + ' (' + Math.round(nearDist) + ' cells)', cx + bw * 0.5 + 8, badgeY + 0.5);
      }

      // the place, and the frame rate if it is switched on (invented placement of their stage / fps subtitles)
      const name = SF.mapTitle && d.mapName ? SF.mapTitle(String(d.mapName)) : String(d.mapName || (d.world && d.world.name) || ''), rate = d.opts && !d.opts.fps ? '' : Math.round(num(d.fps, 0)) + ' FPS';
      ctx.font = '10px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(165, 225, 255, 0.75)';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
      ctx.shadowBlur = 6;
      ctx.fillText([name, rate].filter(Boolean).join('  ·  '), cx, badgeY + bh * 0.5 + 11);
      ctx.restore();
    }

    // ---------------------------------------------------------------- tactical map
    _ensureMap(d) {
      if (!this._mapScene) {
        this._mapScene = new THREE.Scene();
        this._mapCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1800, 4400);
        const v3 = () => ({ value: new THREE.Vector3() });
        this._tacMat = new THREE.ShaderMaterial({
          uniforms: {
            uLow: v3(), uMid: v3(), uHigh: v3(), uSea: v3(),
            uTime: { value: 0 }, uBurn: { value: null }, uHasOrig: { value: 0 }, uHasTile: { value: 0 }, uFine: { value: 0 },
          },
          vertexShader: TAC_VS, fragmentShader: TAC_FS,
          side: THREE.DoubleSide, toneMapped: false, fog: false,
        });
        this._tacMesh = null; this._tacGeo = null; this._tacTerrain = null;
      }
      // shared geometry: digs show live; new mesh when the terrain (map) changes
      const terrain = (d && d.terrain) || null, geo = (terrain && terrain.geometry) || null;
      if (terrain !== this._tacTerrain || geo !== this._tacGeo) {
        if (this._tacMesh) this._mapScene.remove(this._tacMesh);
        this._tacMesh = null; this._tacTerrain = terrain; this._tacGeo = geo;
        if (geo) {
          this._tacMesh = new THREE.Mesh(geo, this._tacMat);
          this._tacMesh.frustumCulled = false;
          this._mapScene.add(this._tacMesh);
        }
      }
    }

    // from antigravity/src/ui.js renderTacticalMapOverlay (rails, labels, blips, player arrow)
    _drawMapOverlay(d) {
      const ctx = this._begin(), cam = this._mapCam, w = this._w, h = this._h;
      const T = 256 * cell(), sec = 32 * cell();
      const A = { x: 0, y: 0 }, B = { x: 0, y: 0 };
      ctx.save();

      // red rails + labels on the two near edges: south (y = 0) carries columns 1..8 along +x (scene -X),
      // east (x = 256) carries rows A..H along +y (scene +Z)
      ctx.strokeStyle = 'rgba(255, 72, 72, 0.85)';
      ctx.lineWidth = 2.5;
      const rail = (x0, z0, x1, z1) => {
        if (this._proj(cam, x0, 0, z0, A) && this._proj(cam, x1, 0, z1, B)) {
          ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
        }
      };
      rail(0, 0, -T, 0);
      rail(-T, 0, -T, T);
      ctx.font = 'bold 16px ' + MONO;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ff7272';
      ctx.shadowColor = '#ff2222';
      ctx.shadowBlur = 10;
      for (let i = 0; i < 8; i++) {
        if (this._proj(cam, -(i + 0.5) * sec, 0, -56, A)) ctx.fillText(String(i + 1), A.x, A.y);
        if (this._proj(cam, -T - 56, 0, (i + 0.5) * sec, A)) ctx.fillText(ROWS[i], A.x, A.y);
      }
      // invented: north marker past the far (north) edge
      ctx.fillStyle = '#ff8e7a';
      ctx.shadowColor = 'rgba(255, 120, 100, 0.8)';
      if (this._proj(cam, -T * 0.5, 0, T + 70, A)) ctx.fillText('N', A.x, A.y);
      ctx.shadowBlur = 0;

      // object blips: small amber dots, one path
      const objs = (d && d.objects) || [];
      const r = 1.6 + 0.6 * this.mapZoom;
      ctx.beginPath();
      let n = 0;
      for (let i = 0; i < objs.length; i++) {
        const o = objs[i];
        if (!o) continue;
        const oz = num(o.z, 0);
        const p = this._proj(cam, sx(wrap(num(o.x, 0))), sy(num(o.top, oz)) + 2, sz(wrap(num(o.y, 0))), A);
        if (!p || p.x < -8 || p.y < -8 || p.x > w + 8 || p.y > h + 8) continue;
        ctx.moveTo(p.x + r, p.y);
        ctx.arc(p.x, p.y, r, 0, TAU);
        n++;
      }
      if (n) {
        ctx.fillStyle = '#ffd859';
        ctx.fill();
        ctx.strokeStyle = 'rgba(14, 24, 36, 0.9)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // The mission's ground list (SF_Map.c ~753): the GROUND_DESTROY targets (type 0) are always marked (red;
      // as in the original, not while the scanner is bust). M6 director's cut, the SHOW ME
      // pilot-name cheat (cheat_feature4): every other object of the list too (violet, the BASECEL_MAP_CHEAT icon,
      // labelled with its tag; HIDDEN TARGET 12 included, no shipped mission uses it).
      const showMe = !!(SF.uiOptions && SF.uiOptions.showMe);
      const ground = d && d.ground ? d.ground : (SF.missionGround ? SF.missionGround(d && d.mapName) : null);
      // mission mode: the mothership (cyan) and her route, at their height
      const MS = d && d.mission, mo = MS && MS.mother;
      if (MS && MS.path) {
        ctx.strokeStyle = 'rgba(110, 230, 255, 0.55)'; ctx.lineWidth = 1.4; ctx.setLineDash([5, 5]); ctx.beginPath();
        const pts = MS.path;
        for (let k = 0; k < pts.length; k++) {
          const p0 = pts[k], p1 = pts[(k + 1) % pts.length];
          if (Math.abs(p0[0] - p1[0]) > 128 || Math.abs(p0[1] - p1[1]) > 128) continue;     // across the map's edge
          if (this._proj(cam, sx(p0[0]), sy(p0[2]), sz(p0[1]), A) && this._proj(cam, sx(p1[0]), sy(p1[2]), sz(p1[1]), B)) { ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); }
        }
        ctx.stroke(); ctx.setLineDash([]);
      }
      if (mo && this._proj(cam, sx(wrap(mo.x)), sy(mo.z), sz(wrap(mo.y)), A)) {
        ctx.save(); ctx.translate(A.x, A.y); ctx.fillStyle = mo.friend ? '#8ff0ff' : '#ff8a6a'; ctx.strokeStyle = '#06222c'; ctx.lineWidth = 1.5; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(9, 0); ctx.lineTo(0, 11); ctx.lineTo(-9, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.shadowBlur = 0; ctx.font = 'bold 11px ' + MONO; ctx.textAlign = 'left'; ctx.fillText('MOTHERSHIP', 14, -8); ctx.restore();
      }
      // SF_Map.c: with the scanner bust the map shows no targets (GROUND_OBJECTJAMSCANNER frees it)
      if (ground && ground.length && !(MS && MS.scannerBust)) {
        ctx.font = 'bold 10px ' + MONO;
        ctx.textAlign = 'left';
        for (const g of ground) {
          const tgt = g[2] === 0;
          // a destroyed entry is GROUND_NULL (status_groundhit): gone, except under SHOW ME (the cheat icon, sic)
          if (!tgt && !showMe) continue;
          const hgt = d.world ? Math.max(0, d.world.height[((g[1] & 255) << 8) | (g[0] & 255)] - 17) / 8 : 0;
          const p = this._proj(cam, sx(g[0]), sy(hgt) + 4, sz(g[1]), A);
          if (!p || p.x < -8 || p.y < -8 || p.x > w + 8 || p.y > h + 8) continue;
          ctx.strokeStyle = tgt ? '#ff5252' : '#c792ff';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, TAU);
          ctx.moveTo(p.x - 7, p.y); ctx.lineTo(p.x + 7, p.y); ctx.moveTo(p.x, p.y - 7); ctx.lineTo(p.x, p.y + 7);
          ctx.stroke();
          if (this.mapZoom >= 2 || !tgt) { ctx.fillStyle = ctx.strokeStyle; ctx.fillText(SF.GROUND_TAGS[g[2]] || String(g[2]), p.x + 8, p.y - 6); }
        }
      }

      // SF_Map.c map_drawships: every ship, alternating between two pictures: which way it flies, coloured by its side
      // (missiles and parachutes too), then what it is and the mission's kill or save mark. Our own icons, on a slower
      // beat; the drop line to the ground is invented
      const side = (performance.now() % 1300) < 800;
      for (const q of (d && d.air) || []) {
        const X = sx(wrap(q.x)), Y = sy(q.z), Z = sz(wrap(q.y)), col = q.kind === 'chute' ? '#ffffff' : q.kind === 'missile' ? '#ffb060' : q.friend ? '#58ff9e' : '#ff4a3a';
        if (!this._proj(cam, X, Y, Z, B) || B.x < -20 || B.y < -20 || B.x > w + 20 || B.y > h + 20) continue;
        if (q.kind === 'chute' || q.kind === 'missile') { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(B.x, B.y, q.kind === 'chute' ? 3.2 : 2.4, 0, TAU); ctx.fill(); continue; }
        const hg = d.world ? Math.max(0, d.world.height[((q.y & 255) << 8) | (q.x & 255)] - 17) / 8 : 0;
        if (this._proj(cam, X, sy(hg), Z, A)) { ctx.strokeStyle = q.friend ? 'rgba(88, 255, 158, 0.4)' : 'rgba(255, 90, 70, 0.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke(); }
        const a = q.h / (SF.ROT || (1 << 20)) * TAU; if (!this._proj(cam, X + Math.sin(a) * 60, Y, Z - Math.cos(a) * 60, A)) continue;
        ctx.save(); ctx.translate(B.x, B.y); ctx.fillStyle = col; ctx.strokeStyle = '#1a0605'; ctx.lineWidth = 1.6; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.beginPath();
        if (q.kind === 'sat') { ctx.moveTo(0, -8); ctx.lineTo(8, 0); ctx.lineTo(0, 8); ctx.lineTo(-8, 0); }
        else if (q.kind === 'car') ctx.rect(-5.5, -5.5, 11, 11);
        else if (q.kind === 'big' && side) { ctx.rotate(Math.atan2(A.y - B.y, A.x - B.x)); ctx.moveTo(15, 0); ctx.lineTo(5, -7); ctx.lineTo(-12, -7); ctx.lineTo(-12, 7); ctx.lineTo(5, 7); }
        else if (side) { ctx.rotate(Math.atan2(A.y - B.y, A.x - B.x)); ctx.moveTo(11, 0); ctx.lineTo(-7, -7); ctx.lineTo(-3, 0); ctx.lineTo(-7, 7); }
        else { ctx.moveTo(0, -9); ctx.lineTo(2.4, 0); ctx.lineTo(9, 6); ctx.lineTo(2.2, 4.6); ctx.lineTo(0, 8); ctx.lineTo(-2.2, 4.6); ctx.lineTo(-9, 6); ctx.lineTo(-2.4, 0); }
        ctx.closePath(); ctx.stroke(); ctx.fill();
        if (!side && (q.must || q.save)) { ctx.shadowBlur = 0; ctx.strokeStyle = q.must ? '#ff5252' : '#58ff9e'; ctx.beginPath(); ctx.arc(0, 0, 12.5, 0, TAU); if (q.must) { ctx.moveTo(-16, 0); ctx.lineTo(-9, 0); ctx.moveTo(16, 0); ctx.lineTo(9, 0); ctx.moveTo(0, -16); ctx.lineTo(0, -9); ctx.moveTo(0, 16); ctx.lineTo(0, 9); } ctx.stroke(); }
        ctx.restore();
      }

      // player: green arrow along the nose heading, plus a drop line to the ground (invented)
      const sh = d && d.ship;
      if (sh) {
        const X = sx(wrap(num(sh.x, 0))), Z = sz(wrap(num(sh.y, 0))), Y = sy(num(sh.z, 0));
        let g = 0;
        try { g = typeof sh.groundCells === 'function' ? num(sh.groundCells(), 0) : 0; } catch (e) { g = 0; }
        if (this._proj(cam, X, sy(g), Z, A) && this._proj(cam, X, Y, Z, B)) {
          ctx.strokeStyle = 'rgba(78, 255, 138, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
          ctx.setLineDash([]);
        }
        // nose direction: map (-sin h, -cos h) -> scene (sin h, 0, -cos h)
        const hr = num(sh.x_rot, 0) / (SF.ROT || (1 << 20)) * TAU;
        if (this._proj(cam, X, Y, Z, B) && this._proj(cam, X + Math.sin(hr) * 75, Y, Z - Math.cos(hr) * 75, A)) {
          ctx.save();
          ctx.translate(B.x, B.y);
          ctx.rotate(Math.atan2(A.y - B.y, A.x - B.x));
          ctx.fillStyle = '#4eff8a';
          ctx.strokeStyle = '#092412';
          ctx.lineWidth = 2;
          ctx.shadowColor = '#4eff8a';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.moveTo(15, 0); ctx.lineTo(-10, -9); ctx.lineTo(-5, 0); ctx.lineTo(-10, 9);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }
  }

  UI.sectorOf = sectorOf;
  SF.UI = UI;
})(typeof window !== 'undefined' ? window : globalThis);
