// sf_ui.js — flight HUD + [M] tactical relief map.
// The look is Antigravity's (source/antigravity/src/ui.js, styles.css, index.html DOM, shaders.js TACMAP_*);
// every value shown is ours: SF.Ship (sf_player.js), P_MAP objects, the terrain geometry and burn map.
// API: new SF.UI(); resize(w, h); frame(dt, d); toast(text, s); toggleDrawer(); toggleMap(); mapOpen;
//      renderMap(renderer, d); setMapZoom(z); onMapToggle (optional callback, fired by the RESUME button).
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
uniform float uHasTile;
uniform sampler2D uBurn;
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
  vec3 col = mix(vec3(0.11, 0.32, 0.20), vec3(0.42, 0.56, 0.34), smoothstep(0.0, 0.65, hNorm));
  col = mix(col, vec3(0.62, 0.64, 0.58), smoothstep(0.62, 0.95, hNorm));
  // invented: floor-level pads / roads (aTile 3) in grey concrete
  col = mix(col, vec3(0.50, 0.52, 0.52), uHasTile * smoothstep(2.4, 2.9, vTile));
  // water: sea tiles (aTile 0) or anything under the floor; invented depth darkening
  if (y < -0.2 || (uHasTile > 0.5 && vTile < 0.5)) {
    col = vec3(0.06, 0.24, 0.48) * (1.0 - 0.35 * clamp(-y / 16.0, 0.0, 1.0));
  }

  float contour = abs(fract(y / 10.0) - 0.5);
  float contourLine = 1.0 - smoothstep(0.0, 0.08, contour);
  col = mix(col * shade, vec3(0.45, 0.88, 0.68), contourLine * 0.22);

  float gx = abs(fract(vWorldPos.x / 256.0) - 0.5);
  float gz = abs(fract(vWorldPos.z / 256.0) - 0.5);
  float gridEdge = step(0.488, max(gx, gz));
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
        '<i class="ui-slot"></i></div><div id="ui-rack-award"></div><div class="ui-rack-label">RACK</div></div>' +
    '</div>' +
    '<div id="ui-tr">' +
      '<div class="ui-pills">' +
        '<button id="ui-btn-controls" class="ui-pill" type="button" tabindex="-1">[H] Controls</button>' +
        '<button id="ui-btn-fullscreen" class="ui-pill" type="button" tabindex="-1">&#x26F6; Fullscreen</button>' +
      '</div>' +
      '<div id="ui-drawer">' +
        '<div class="ui-drawer-title">MOUSE (click the picture)</div>' +
        '<div>move = aim, the ship follows &middot; <b>left</b> fire &middot; <b>right</b> look around &middot; <b>wheel</b> next weapon</div>' +
        '<div><b>W</b> thrust &middot; <b>S</b> brake &middot; <b>A/D</b> roll &middot; <b>Esc</b> release &middot; gamepads work too</div>' +
        '<div class="ui-drawer-title">OPTIONS</div>' +
        '<div><b>L</b> ship size: <span class="ui-q"><button type="button" tabindex="-1" data-opt="size" data-val="original">ORIGINAL</button><button type="button" tabindex="-1" data-opt="size" data-val="small">SMALL</button></span></div>' +
        '<div>mouse speed: <span class="ui-q"><button type="button" tabindex="-1" data-opt="sens" data-val="-0.1">&minus;</button><b id="ui-sens"></b><button type="button" tabindex="-1" data-opt="sens" data-val="0.1">+</button></span></div>' +
        '<div><b>I</b> pitch: <span class="ui-q"><button type="button" tabindex="-1" data-opt="invert" data-val="0">NORMAL</button><button type="button" tabindex="-1" data-opt="invert" data-val="1">INVERTED</button></span></div>' +
        '<div><b>F4</b> god mode: <span class="ui-q"><button type="button" tabindex="-1" data-opt="god" data-val="1">ON</button><button type="button" tabindex="-1" data-opt="god" data-val="0">OFF</button></span></div>' +
        '<div>armour of objects: <span class="ui-q"><button type="button" tabindex="-1" data-opt="armour" data-val="original">ORIGINAL</button><button type="button" tabindex="-1" data-opt="armour" data-val="weak">WEAK</button><button type="button" tabindex="-1" data-opt="armour" data-val="veryweak">VERY WEAK</button></span></div>' +
        '<div>colour grade: <span class="ui-q"><button type="button" tabindex="-1" data-opt="grade" data-val="classic">CLASSIC</button><button type="button" tabindex="-1" data-opt="grade" data-val="natural">NATURAL</button><button type="button" tabindex="-1" data-opt="grade" data-val="cinematic">CINEMATIC</button></span></div>' +
        '<div class="ui-drawer-title">KEYBOARD</div>' +
        '<div><b>W/S</b> or <b>&uarr;/&darr;</b> pitch (up = dive, <b>I</b> inverts)</div>' +
        '<div><b>A/D</b> or <b>&larr;/&rarr;</b> bank &middot; <b>Q/E</b> rudder</div>' +
        '<div><b>Shift</b> thrust &middot; <b>Ctrl</b> brake &middot; <b>Z</b> thrust lock</div>' +
        '<div><b>C</b> chase / cockpit camera</div>' +
        '<div><b>Space</b> fire selected weapon &middot; <b>F</b> laser &middot; <b>Tab</b> next weapon &middot; <b>B</b> ECM</div>' +
        '<div class="ui-drawer-title">VIEW</div>' +
        '<div><b>M</b> tactical map &middot; <b>G</b> bloom &middot; <b>N</b> shadows</div>' +
        '<div><b>V</b> sound &middot; <b>H</b> this drawer &middot; <b>F3</b> debug overlay</div>' +
        '<div><b>K</b> minimap &middot; <b>R</b> recipe book &middot; <b>J</b> photo (PNG)</div>' +
        '<div><b>O</b> graphics: <span class="ui-q"><button type="button" tabindex="-1" data-q="low">LOW</button><button type="button" tabindex="-1" data-q="high">HIGH</button><button type="button" tabindex="-1" data-q="ultra">ULTRA</button></span></div>' +
        '<div class="ui-drawer-title">DEBUG</div>' +
        '<div><b>F4</b> god mode &middot; <b>T</b> top view &middot; <b>`</b> free camera</div>' +
        '<div><b>P</b> objects &middot; <b>F8</b> preview palette &middot; <b>X</b> test FX</div>' +
        '<div><b>[ ]</b> previous / next map &middot; <b>1-8</b> feed a crystal &middot; <b>Y</b> refill</div>' +
        '<div id="ui-drawer-status" class="ui-drawer-status"></div>' +
      '</div>' +
    '</div>' +
    '<div id="ui-objective" class="ui-off"><b id="ui-obj-t"></b><i id="ui-obj-s"></i><u id="ui-obj-timer"></u></div>' +
    '<div id="ui-prompt"><b>Click</b> to fly with the mouse &middot; or <b>W/S A/D</b> + <b>Shift</b> &middot; <b>C</b> cockpit &middot; <b>H</b> controls and options</div>' +
    '<div id="ui-toast"></div>';

  const HTML_MAP =
    '<div id="ui-map-box">' +
      '<div class="ui-zoom-row">' +
        '<button class="ui-zoom-btn ui-active" type="button" tabindex="-1" data-zoom="1">&times;1</button>' +
        '<button class="ui-zoom-btn" type="button" tabindex="-1" data-zoom="2">&times;2</button>' +
        '<button class="ui-zoom-btn" type="button" tabindex="-1" data-zoom="4">&times;4</button>' +
      '</div>' +
      '<div class="ui-map-meta">' +
        '<div><div class="ui-map-cap">PLAYER SECTOR</div><div id="ui-map-sector">-</div></div>' +
        '<div style="text-align:right"><div id="ui-map-name"></div><div id="ui-map-objs"></div></div>' +
      '</div>' +
    '</div>' +
    '<div id="ui-map-hint">LIVE TACTICAL RELIEF MAP &mdash; drag to pan when zoomed &bull; dug ground updates live' +
      '<button id="ui-map-close" type="button" tabindex="-1">RESUME [M]</button></div>';

  class UI {
    constructor() {
      const doc = document, body = doc.body || doc.documentElement;
      this.mapOpen = false;
      this.mapZoom = 1;
      this.mapPanX = 0; this.mapPanZ = 0;     // scene units, used when zoomed
      this.drawerOpen = false;
      this.onMapToggle = null;
      this._w = Math.max(1, root.innerWidth || 1); this._h = Math.max(1, root.innerHeight || 1); this._dpr = 1;
      this._retX = this._w * 0.5; this._retY = this._h * 0.5;
      this._lockBox = null; this._lockId = null;
      this._hdg = null;
      this._promptT = 7; this._toastT = 0;
      this._drag = null;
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
      this.elBtnControls = q('ui-btn-controls'); this.elBtnFull = q('ui-btn-fullscreen');
      this.elDrawer = q('ui-drawer'); this.elStatus = q('ui-drawer-status');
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
      this._w = Math.max(1, Math.round(num(cssW, root.innerWidth || 1)));
      this._h = Math.max(1, Math.round(num(cssH, root.innerHeight || 1)));
      this._dpr = Math.min(2, root.devicePixelRatio || 1);
      const pw = Math.max(1, Math.round(this._w * this._dpr)), ph = Math.max(1, Math.round(this._h * this._dpr));
      if (this.canvas.width !== pw || this.canvas.height !== ph) { this.canvas.width = pw; this.canvas.height = ph; }
      this._retX = clamp(this._retX, 0, this._w); this._retY = clamp(this._retY, 0, this._h);
    }

    // their 3 s pill, reused for every message; replaces older text
    toast(text, seconds) {
      this._text(this.elToast, String(text == null ? '' : text));
      this.elToast.style.opacity = '1';
      this._toastT = num(seconds, 0) > 0 ? seconds : 1.6;
    }

    toggleDrawer() {
      this.drawerOpen = !this.drawerOpen;
      this.elDrawer.classList.toggle('ui-open', this.drawerOpen);
      this.elBtnControls.classList.toggle('ui-active', this.drawerOpen);
      if (this.drawerOpen) this._dismissPrompt();
      return this.drawerOpen;
    }

    toggleMap() {
      this.mapOpen = !this.mapOpen;
      this.elMap.classList.toggle('ui-on', this.mapOpen);
      document.body.classList.toggle('sf-mapopen', this.mapOpen);   // the map selector hides (it covered RESUME)
      this._endDrag();
      if (this.mapOpen) {
        this._dismissPrompt();
        if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
      }
      return this.mapOpen;
    }

    setMapZoom(z) {
      this.mapZoom = (z === 2 || z === 4) ? z : 1;
      if (this.mapZoom === 1) { this.mapPanX = 0; this.mapPanZ = 0; }
      for (const b of this.zoomBtns) b.classList.toggle('ui-active', parseInt(b.dataset.zoom, 10) === this.mapZoom);
    }

    // every render frame; while the map is open renderMap() owns the HUD canvas
    frame(dt, d) {
      dt = num(dt, 0); dt = dt > 0 ? Math.min(dt, 0.25) : 0;
      if (this._dpr !== Math.min(2, root.devicePixelRatio || 1)) this.resize(this._w, this._h);
      if (this._promptT > 0) { this._promptT -= dt; if (this._promptT <= 0) this._dismissPrompt(); }
      if (this._blinkT > 0) this._blinkT -= dt;
      if (this._toastT > 0) { this._toastT -= dt; if (this._toastT <= 0) this.elToast.style.opacity = '0'; }
      const ok = !!(d && d.ship);
      const flight = ok && !d.hidden && !this.mapOpen;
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
      if (d && this.drawerOpen) this._updateStatus(d);
      if (this.mapOpen) return;
      const ctx = this._begin();
      if (!flight) { this._lockBox = null; return; }
      this._updateVitals(d);
      this._drawFlight(ctx, dt, d);
    }

    // called instead of the 3D scene render while mapOpen
    renderMap(renderer, d) {
      if (!renderer || !root.THREE) return;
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
      cam.position.set(cx + EYE[0], MAP_CY + EYE[1], cz + EYE[2]);
      cam.up.set(0, 1, 0);
      cam.lookAt(cx, MAP_CY, cz);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      this._mapUpp = 2 * halfY / this._h;

      const u = this._tacMat.uniforms, geo = this._tacGeo;
      u.uTime.value = (performance.now() * 0.001) % 3600;
      u.uBurn.value = (d && d.burnTex) || null;
      u.uHasOrig.value = geo && geo.getAttribute('aOrig') ? 1 : 0;
      u.uHasTile.value = geo && geo.getAttribute('aTile') ? 1 : 0;

      renderer.getClearColor(this._savedClear);
      const savedAlpha = renderer.getClearAlpha();
      renderer.setRenderTarget(null);
      // their clear colour, written raw whatever the output colour space is
      this._clear.setRGB(0.03, 0.06, 0.11, renderer.outputColorSpace || THREE.SRGBColorSpace);
      renderer.setClearColor(this._clear, 1);
      renderer.clear(true, true, true);
      renderer.render(this._mapScene, cam);
      renderer.setClearColor(this._savedClear, savedAlpha);

      this._updateMapMeta(d);
      this._drawMapOverlay(d);
    }

    dispose() {   // invented helper
      for (const el of [this.canvas, this.elRoot, this.elMap]) if (el && el.parentNode) el.parentNode.removeChild(el);
      if (this._tacMat) this._tacMat.dispose();
    }

    // ---------------------------------------------------------------- DOM helpers
    _bind() {
      const tap = (el, fn) => el.addEventListener('click', (e) => { e.stopPropagation(); el.blur(); fn(); });
      tap(this.elBtnControls, () => this.toggleDrawer());
      this.elRoot.addEventListener('click', (e) => { const q = e.target && e.target.dataset && e.target.dataset.q; if (q && typeof this.onQuality === 'function') { e.target.blur(); this.onQuality(q); }
        const o = e.target && e.target.dataset && e.target.dataset.opt; if (o && typeof this.onOption === 'function') { const w = e.target.dataset.val; e.target.blur(); this.onOption(o, o === 'size' || o === 'armour' || o === 'grade' ? w : o === 'sens' ? +w : w === '1'); } });
      tap(this.elBtnFull, () => {
        const doc = document;
        if (!doc.fullscreenElement) {
          const el = doc.documentElement;
          if (el.requestFullscreen) Promise.resolve(el.requestFullscreen()).catch(() => {});
        } else if (doc.exitFullscreen) Promise.resolve(doc.exitFullscreen()).catch(() => {});
      });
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
      if (this._awardT > 0) { this._awardT -= num(d.dt, 0); if (this._awardT <= 0) { this.elRack.classList.remove('ui-award'); this.elRackAward.style.opacity = '0'; } }
      const P = d.ship && d.ship.perf, W = P ? P.weapons : null;
      if (W) {
        const names = ['LASER', 'ATG', 'ATA', 'BOMB', 'BEAM', 'MULTI', 'MINE', 'ECM'];
        // concept frames (docs/art): one tile per weapon, icon over count, the selected one lit; lives as ships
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
    // called by sf_main when the player's ship takes a laser or missile hit (invented flash)
    hit() { this._hitT = 0.35; }
    // status.display_lives = 32 (SF_Control.c, SF_Status.c): the original shows the lives for 32 frames after a new ship
    blinkLives() { this._blinkT = 32 / (SF.TICK_HZ || 25); }
    // called by sf_main for every bonus_addpickup: flash the rack when a recipe fired
    rackPop(e) {
      if (e.award < 0) return;
      this.elRack.classList.add('ui-award');
      this._text(this.elRackAward, (e.given ? '' : 'REFUSED: ') + String(e.name || '').toUpperCase());
      this.elRackAward.style.opacity = '1';
      this._awardT = 1.6;
    }

    _updateStatus(d) {
      const on = (v) => (v ? 'ON' : 'OFF');
      const O = d.opts; if (O) { const key = JSON.stringify(O); if (this._o !== key) { this._o = key; for (const b of this.elRoot.querySelectorAll('[data-opt]')) { const n = b.dataset.opt, w = b.dataset.val; b.classList.toggle('ui-active', n === 'size' || n === 'armour' || n === 'grade' ? O[n] === w : n !== 'sens' && O[n] === (w === '1')); } const e = document.getElementById('ui-sens'); if (e) e.textContent = ' ' + O.sens.toFixed(1) + ' '; } }
      if (this._q !== d.quality) { this._q = d.quality; for (const b of this.elRoot.querySelectorAll('[data-q]')) b.classList.toggle('ui-active', b.dataset.q === d.quality); }
      this._text(this.elStatus,
        'GRAPHICS ' + String(d.quality || '').toUpperCase() + ' · BLOOM ' + on(d.bloom) + ' · SHADOWS ' + on(d.shadows) + ' · SOUND ' + on(!d.muted) + '\n' +
        'GOD ' + on(d.god) + ' · THRUST LOCK ' + on(d.thrustLock) + ' · INVERT ' + on(d.invertPitch));
    }

    _updateMapMeta(d) {
      const sh = d && d.ship;
      this._text(this.elMapSector, sh ? sectorOf(sh.x, sh.y) : '-');
      this._text(this.elMapName, String((d && (d.mapName || (d.world && d.world.name))) || ''));
      this._text(this.elMapObjs, 'OBJECTS ' + ((d && d.objects && d.objects.length) || 0));
    }

    // ---------------------------------------------------------------- canvas
    _begin() {
      const ctx = this.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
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

      // nearest object (compass); the lock is the sim's (players_ship->target from sf_lockon.js, d.lock)
      let near = null, nearD2 = Infinity;
      for (let i = 0; i < objs.length; i++) {
        const o = objs[i];
        if (!o) continue;
        const dx = wrapDelta(num(o.x, 0) - shx), dy = wrapDelta(num(o.y, 0) - shy), hd2 = dx * dx + dy * dy;
        if (hd2 < nearD2) { nearD2 = hd2; near = o; }
      }
      const lock = d.lock || null;
      void shz;

      // heading: bearing = game heading + 180 deg (heading 0 flies to -y, north = +y); invented smoothing
      const ROT = SF.ROT || (1 << 20);
      const target = num(sh.x_rot, 0) / ROT * TAU + Math.PI;
      if (this._hdg === null || dt === 0) this._hdg = target;
      else this._hdg += angDelta(target - this._hdg) * (1 - Math.exp(-20 * dt));
      this._hdg = angDelta(this._hdg);
      this._drawCompass(ctx, w, this._hdg, sh, near, Math.sqrt(nearD2), d);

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
      this._drawReticle(ctx, this._retX, this._retY, !!lock);
      // mouse flight: the aim ring the nose is steering to, tied to the reticle
      if (d.aim && cam) {
        const p = this._proj(cam, d.aim.x, d.aim.y, d.aim.z, this._pa || (this._pa = { x: 0, y: 0 }));
        if (p) {
          const ax = clamp(p.x, 20, w - 20), ay = clamp(p.y, 20, h - 20), dx = ax - this._retX, dy = ay - this._retY, l = Math.hypot(dx, dy); ctx.save(); ctx.strokeStyle = 'rgba(255, 205, 130, 0.95)'; ctx.shadowColor = 'rgba(255, 160, 60, 0.7)'; ctx.shadowBlur = 8; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(ax, ay, 11, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(ax, ay, 1.6, 0, TAU); ctx.fillStyle = '#ffd9a0'; ctx.fill();
          if (l > 36) { ctx.globalAlpha = 0.35; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(this._retX + dx / l * 24, this._retY + dy / l * 24); ctx.lineTo(ax - dx / l * 12, ay - dy / l * 12); ctx.stroke(); } ctx.restore();
        }
      }

      // lock brackets on the real target (the look is Antigravity's corner brackets)
      if (lock && cam) this._drawLock(ctx, dt, d, lock, lock.id);
      else { this._lockBox = null; this._lockId = null; }
      // mission mode (invented look): the targets and the mothership, on the picture or as an arrow at its edge
      if (cam && d.mission) this._drawMarks(ctx, cam, d, w, h);
      // invented (T-031): a chevron on a ring round the reticle for every weapon homing on the player, nearer = redder, faster
      for (const t of d.threats || []) {
        const dx = wrapDelta(t.x - shx), dy = wrapDelta(t.y - shy), dist = Math.hypot(dx, dy), yaw = this._hdg - Math.PI, a = Math.atan2(-dx, -dy) , rel = -(a + yaw), k2 = clamp(1 - dist / 40, 0.15, 1), R = Math.min(w, h) * 0.17;
        const px = w * 0.5 + Math.sin(rel) * R, py = h * 0.5 - Math.cos(rel) * R, pulse = 0.55 + 0.45 * Math.sin(performance.now() * (0.006 + 0.016 * k2));
        ctx.save(); ctx.translate(px, py); ctx.rotate(rel); ctx.fillStyle = 'rgba(255,' + Math.round(150 - 110 * k2) + ',50,' + (0.35 + 0.6 * pulse).toFixed(2) + ')'; ctx.shadowColor = '#ff3018'; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(11, 7); ctx.lineTo(0, 2); ctx.lineTo(-11, 7); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      // invented: a red edge flash when the player's ship is hit (laser, missile)
      if (this._hitT > 0) {
        this._hitT -= dt;
        const a = Math.max(0, this._hitT / 0.35) * 0.45, g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
        g.addColorStop(0, 'rgba(255, 40, 20, 0)'); g.addColorStop(1, 'rgba(255, 40, 20, ' + a.toFixed(3) + ')');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
    }

    // mission marks: a diamond with name and distance where the thing is; off the picture, an arrow on a ring
    _drawMarks(ctx, cam, d, w, h) {
      const v = this._v, R = Math.min(w, h) * 0.40, near = (a, r) => SF.unwrapNear(a, r);
      ctx.save(); ctx.font = 'bold 10px ' + MONO; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const m of d.mission.marks) {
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
          ctx.shadowBlur = 0; ctx.fillText(m.label + '  ' + m.dist.toFixed(0), px, py - s - 9);
        } else {
          // direction on the screen: camera space x right, y up (behind the camera: the same, it points the way round)
          const l = Math.hypot(cx, cy) || 1, ux = cx / l, uy = -cy / l, ex = w * 0.5 + ux * R, ey = h * 0.5 + uy * R;
          ctx.save(); ctx.translate(ex, ey); ctx.rotate(Math.atan2(uy, ux));
          ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-7, -8); ctx.lineTo(-3, 0); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.restore();
          // the label on the inner side of the arrow
          ctx.shadowBlur = 0; ctx.textAlign = ux > 0.35 ? 'right' : ux < -0.35 ? 'left' : 'center';
          ctx.fillText(m.label + '  ' + m.dist.toFixed(0), ex - ux * 20, ey - uy * 20 + (Math.abs(ux) <= 0.35 ? 0 : -14)); ctx.textAlign = 'center';
        }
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
      ctx.fillStyle = '#a8ffc6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText((o.name || 'OBJECT') + ' [' + (o.sector || sectorOf(o.x, o.y)) + ']', (b.x0 + b.x1) * 0.5, Math.max(22, b.y0 - 7));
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
        ctx.fillText('TARG ' + (near.sector || sectorOf(near.x, near.y)) + ' (' + Math.round(nearDist) + ' cells)', cx + bw * 0.5 + 8, badgeY + 0.5);
      }

      // map name + fps (invented placement of their stage / fps subtitles)
      const name = String(d.mapName || (d.world && d.world.name) || '');
      const fps = num(d.fps, 0);
      ctx.font = '10px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(165, 225, 255, 0.75)';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
      ctx.shadowBlur = 6;
      ctx.fillText((name ? name + '  ·  ' : '') + Math.round(fps) + ' FPS', cx, badgeY + bh * 0.5 + 11);
      ctx.restore();
    }

    // ---------------------------------------------------------------- tactical map
    _ensureMap(d) {
      if (!this._mapScene) {
        this._mapScene = new THREE.Scene();
        this._mapCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1800, 4400);
        this._tacMat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 }, uBurn: { value: null }, uHasOrig: { value: 0 }, uHasTile: { value: 0 },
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
      // the original skips them only when the scanner is bust, not ported). M6 director's cut, the SHOW ME
      // pilot-name cheat (cheat_feature4): every other object of the list too (violet, the BASECEL_MAP_CHEAT icon,
      // labelled with its tag; HIDDEN TARGET 12 included, no shipped mission uses it). The mission effects of the
      // tags are not ported (mission mode is a later run).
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
