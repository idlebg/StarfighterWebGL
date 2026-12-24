// sf_cockpit.js — the cockpit of the internal view (key C): canopy frame, glare shield, panel with three live screens,
// head-up glass, side consoles, the nose of the fighter ahead. invented (the original's CAMERA_INTERNAL shows no
// cockpit; its position, 1/16 cell above the ship's centre with full roll, is kept in SF.SmoothCam). It is real
// geometry in the scene: the sun sweeps over it as the ship turns, the frame throws its shadow on the panel, flashes
// and lava light it. Screens are drawn on one canvas 12 times a second from the same read-only data as the HUD.
// Space: eye at the origin, looking along -Z, 1 unit = 1 scene unit (the panel is ~0.7 away).
(function (root) {
  'use strict';
  const SF = root.SF, TAU = Math.PI * 2;
  const PANEL = { y: -0.386, z: -0.70, tilt: -0.40 };

  function build() {
    const mb = new SF.MeshBuilder();
    const bar = (a, b, w, h) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; mb.push().translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2).rotateY(Math.atan2(dx, dz)).rotateX(Math.atan2(Math.hypot(dx, dz), dy)).addBox(w, Math.hypot(dx, dy, dz), h || w).pop(); };
    const box = (x, y, z, w, h, d, rx, ry, rz) => { mb.push().translate(x, y, z); if (ry) mb.rotateY(ry); if (rx) mb.rotateX(rx); if (rz) mb.rotateZ(rz); mb.addBox(w, h, d).pop(); };
    const frame = () => mb.setMaterial(0.47, 0.51, 0.52, 1, 0, 0.5, 0, 3, 1, 0.25), pad = () => mb.setMaterial(0.17, 0.17, 0.185, 1, 0, 0.9, 0, 0), grey = () => mb.setMaterial(0.42, 0.45, 0.47, 1, 0, 0.6, 0, 3, 1, 1);
    // glare shield: padded hood curving over the panel
    pad(); for (let i = 0; i < 9; i++) { const u = (i - 4) / 4, x = u * 0.70; box(x, -0.205 - u * u * 0.035, -0.80, 0.185, 0.030, 0.26, 0.10, -u * 0.22, -u * 0.10); }
    for (let i = 0; i < 9; i++) { const u = (i - 4) / 4; box(u * 0.70, -0.219 - u * u * 0.035, -0.680, 0.185, 0.026, 0.02, 0.1, -u * 0.22, -u * 0.10); }
    // main panel, stepped, with the screen bezels
    grey(); box(0, PANEL.y, PANEL.z - 0.028, 1.36, 0.30, 0.03, PANEL.tilt); box(0, -0.60, -0.56, 0.42, 0.30, 0.20, -0.5);
    for (const [x, w] of [[-0.365, 0.268], [0, 0.318], [0.365, 0.268]]) {
      mb.push().translate(x, PANEL.y, PANEL.z).rotateX(PANEL.tilt);
      pad(); for (const s of [-1, 1]) { mb.push().translate(s * (w / 2 + 0.012), 0, 0).addBox(0.024, 0.262, 0.030).pop(); mb.push().translate(0, s * 0.119, 0).addBox(w + 0.048, 0.024, 0.030).pop(); }
      for (let i = 0; i < 6; i++) { mb.setMaterial(0.36, 0.37, 0.38, 1, 0, 0.6, 0, 0); const y = -0.085 + i * 0.034; for (const s of [-1, 1]) mb.push().translate(s * (w / 2 + 0.013), y, 0.017).addBox(0.012, 0.016, 0.006).pop(); }
      mb.pop();
    }
    // lamp strips and switches between the screens
    const L = [[1.0, 0.62, 0.2], [0.25, 0.85, 1.0], [0.3, 1.0, 0.5], [1.0, 0.16, 0.1]];
    for (const s of [-1, 1]) for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) { mb.push().translate(s * (0.186 + c * 0.018) , PANEL.y, PANEL.z).rotateX(PANEL.tilt); const q = L[(r + c + (s > 0 ? 2 : 0)) % 4]; mb.setMaterial(q[0], q[1], q[2], 1, (r * 3 + c) % 4 ? 0.45 : 0.9, 0.4, 0, 0); mb.push().translate(0, 0.07 - r * 0.044, 0.010).addBox(0.011, 0.011, 0.008).pop(); mb.pop(); }
    for (const s of [-1, 1]) {
      grey(); box(s * 0.80, -0.47, -0.66, 0.30, 0.42, 0.06, -0.2, s * 0.45); pad(); box(s * 0.52, -0.66, -0.35, 0.9, 0.06, 0.9);
      // side consoles with switch rows, sills
      grey(); box(s * 0.63, -0.45, -0.28, 0.22, 0.10, 0.80, 0, 0, -s * 0.22); pad(); box(s * 0.735, -0.285, -0.28, 0.10, 0.055, 1.05, 0.0, 0, s * 0.15);
      for (let i = 0; i < 8; i++) for (let c = 0; c < 2; c++) { const q = L[(i * 5 + c) % 4], on = (i * 7 + c * 3) % 5 === 0; mb.setMaterial(on ? q[0] : 0.4, on ? q[1] : 0.41, on ? q[2] : 0.42, 1, on ? 0.8 : 0, 0.5, 0, 0); box(s * (0.585 + c * 0.05), -0.392 + (c ? 0.012 : 0), -0.60 + i * 0.075, 0.016, 0.018, 0.024, 0, 0, -s * 0.22); }
      // canopy: front pillar, roof rail, rear arch
      frame(); bar([s * 0.755, -0.25, -0.86], [s * 0.50, 0.34, -0.62], 0.040, 0.055); bar([s * 0.50, 0.34, -0.62], [s * 0.20, 0.56, -0.40], 0.040, 0.055); bar([s * 0.20, 0.56, -0.40], [0, 0.60, -0.36], 0.042, 0.055); bar([s * 0.20, 0.57, -0.38], [s * 0.16, 0.60, 0.42], 0.034, 0.045);
      bar([s * 0.79, -0.26, 0.34], [s * 0.62, 0.30, 0.38], 0.05, 0.07); bar([s * 0.62, 0.30, 0.38], [s * 0.16, 0.60, 0.42], 0.05, 0.07); bar([s * 0.16, 0.60, 0.42], [0, 0.62, 0.42], 0.05, 0.07);
      mb.setMaterial(0.5, 0.52, 0.53, 1, 0, 0.4, 0, 0); for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6; box(s * (0.755 - 0.255 * t) - s * 0.022, -0.25 + 0.59 * t, -0.825 + 0.24 * t, 0.008, 0.008, 0.008); }
      mb.setMaterial(1.0, 0.16, 0.1, 1, 0.8, 0.4, 0, 0); box(s * 0.545, 0.24, -0.632, 0.014, 0.014, 0.014);
      // head-up glass posts
      frame(); bar([s * 0.125, -0.195, -0.66], [s * 0.140, 0.085, -0.72], 0.005, 0.010); bar([s * 0.125, -0.195, -0.66], [s * 0.125, -0.195, -0.80], 0.012);
    }
    frame(); bar([-0.112, 0.108, -0.725], [0.112, 0.108, -0.725], 0.004, 0.007); for (const s of [-1, 1]) bar([s * 0.140, 0.085, -0.72], [s * 0.112, 0.108, -0.725], 0.004, 0.007);
    mb.setMaterial(0.30, 0.55, 0.50, 0.07, 0, 0.06, 1, 0); mb.addQuad([-0.125, -0.19, -0.661], [0.125, -0.19, -0.661], [0.139, 0.085, -0.721], [-0.139, 0.085, -0.721]);      // combiner glass
    // seat back for the look-around
    pad(); box(0, -0.02, 0.40, 0.34, 0.60, 0.10, 0.12); box(0, 0.30, 0.37, 0.24, 0.16, 0.09, 0.12); mb.setMaterial(0.85, 0.62, 0.10, 1, 0, 0.7, 0, 0); for (const s of [-1, 1]) box(s * 0.10, -0.06, 0.345, 0.035, 0.50, 0.012, 0.12);
    // the fighter's nose ahead of the windscreen
    const ring = (z, w, t, b) => [[0, t, z], [w * 0.62, t - 0.03, z], [w, (t + b) / 2, z], [w * 0.7, b, z], [-w * 0.7, b, z], [-w, (t + b) / 2, z], [-w * 0.62, t - 0.03, z]];
    mb.setMaterial(0.36, 0.49, 0.42, 1, 0, 0.40, 0, 4, 2, 1); mb.addLoftedRings([ring(-0.90, 0.62, -0.262, -0.60), ring(-1.25, 0.48, -0.285, -0.58), ring(-1.75, 0.30, -0.345, -0.55), ring(-2.30, 0.13, -0.42, -0.52), ring(-2.62, 0.03, -0.465, -0.50)], false, true);
    mb.setMaterial(0.62, 0.10, 0.09, 1, 0, 0.42, 0, 3); bar([0, -0.262, -0.95], [0, -0.335, -1.72], 0.05, 0.012); frame(); bar([0, -0.47, -2.55], [0, -0.48, -2.95], 0.014);
    return mb;
  }

  const SCREEN_FS = /* glsl */`
    varying vec2 vUv; varying vec3 vWorldPos, vN; uniform sampler2D uTex;
    void main() {
      vec2 uv = vUv; vec3 c = pow(texture(uTex, uv).rgb, vec3(2.0)) * 1.55; c *= 0.90 + 0.10 * sin(uv.y * 900.0); c += vec3(0.004, 0.007, 0.010);
      vec3 N = normalize(vN), V = normalize(uCamPos - vWorldPos), R = reflect(-V, N); R.y = abs(R.y); float f = 0.03 + 0.6 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
      gl_FragColor = vec4(c + skyBase(R) * f * 0.55 + uSunCol * 0.010 * sunVis(vWorldPos, N).x * max(dot(N, uSun1Dir), 0.0), 1.0);
    }`;
  const SCREEN_VS = /* glsl */`varying vec2 vUv; varying vec3 vWorldPos, vN; void main() { vUv = uv; vec4 p = modelMatrix * vec4(position, 1.0); vWorldPos = p.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * p; }`;

  class Cockpit {
    constructor(scene) {
      this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group);
      const g = build().toGeometry(1); this.body = new THREE.Mesh(g.opaque, SF.gfx.modelMaterial({ emissive: [1.1, 1.0, 0.9] })); this.group.add(this.body); SF.gfx.castShadow(this.body);
      if (g.translucent) { const q = new THREE.Mesh(g.translucent, SF.gfx.modelMaterial({ transparent: true, side: THREE.DoubleSide })); q.renderOrder = 4; this.group.add(q); }
      const c = this.canvas = document.createElement('canvas'); c.width = 1536; c.height = 512; this.ctx = c.getContext('2d');
      this.tex = new THREE.CanvasTexture(c); this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter; this.tex.anisotropy = 8;
      this.mat = new THREE.ShaderMaterial({ uniforms: SF.gfx.sharedUniforms({ uTex: { value: this.tex } }), vertexShader: SCREEN_VS, fragmentShader: SF.gfx.GLSL_COMMON + SCREEN_FS });
      [[-0.365, 0.268, 0.214], [0, 0.318, 0.214], [0.365, 0.268, 0.214]].forEach(([x, w, h], k) => {
        const q = new THREE.PlaneGeometry(w, h), uv = q.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (k + uv.getX(i)) / 3); const m = new THREE.Mesh(q, this.mat); m.position.set(x, PANEL.y, PANEL.z + 0.002); m.rotation.x = PANEL.tilt; this.group.add(m);
      });
      this.t = 0; this.v = new THREE.Vector3(); this.group.traverse((o) => { o.frustumCulled = false; });
    }
    set visible(v) { this.group.visible = v; }
    place(pos, q) { this.group.position.copy(pos).addScaledVector(this.v.set(0, 1, 0).applyQuaternion(q), SF.CELL / 16); this.group.quaternion.copy(q); }

    // d: the HUD's data (sf_main.js uiData); s: interpolated ship angles; map: the minimap's image
    draw(dt, d, s, map) {
      if ((this.t -= dt) > 0) return; this.t = 0.08;
      const x = this.ctx, W = 512, sh = d.ship, F = (px, w) => { x.font = (w || 'bold ') + px + 'px Consolas, monospace'; }, A = '#ffbe70', C = '#7fe9ff', G = '#7dffb0', R = '#ff5a40';
      x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#04070c'; x.fillRect(0, 0, 1536, 512); x.lineWidth = 3; x.textBaseline = 'middle';
      const h = SF.rotToRad(s.h), blink = (performance.now() % 500) < 250;
      // ---- left: radar, heading up, 96 cells across
      x.save(); x.beginPath(); x.rect(0, 0, W, 512); x.clip(); x.translate(256, 268); x.beginPath(); x.arc(0, 0, 214, 0, TAU); x.clip(); x.fillStyle = '#06131c'; x.fillRect(-256, -256, 512, 512);
      const k = 428 / 96, rot = -Math.PI / 2 - Math.atan2(Math.cos(h), -Math.sin(h)); x.save(); x.rotate(rot); x.scale(k, k); x.globalAlpha = 0.75; x.imageSmoothingEnabled = true;
      if (map) for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { const px = ox - sh.x, py = oy - (255 - sh.y); if (px > -330 && px < 80 && py > -330 && py < 80) x.drawImage(map, px, py); }
      x.restore(); x.globalAlpha = 1; x.strokeStyle = 'rgba(127,233,255,0.45)'; x.lineWidth = 2; for (const r of [71, 142, 212]) { x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); } x.beginPath(); x.moveTo(-212, 0); x.lineTo(212, 0); x.moveTo(0, -212); x.lineTo(0, 212); x.stroke();
      const dot = (cx, cy, col, r) => { const dx = SF.wrapDelta(cx - sh.x), dy = -SF.wrapDelta(cy - sh.y), c = Math.cos(rot), q = Math.sin(rot), X = (dx * c - dy * q) * k, Y = (dx * q + dy * c) * k, l = Math.hypot(X, Y); if (l > 205) return; x.fillStyle = col; x.beginPath(); x.arc(X, Y, r, 0, TAU); x.fill(); };
      for (const q of d.air || []) if (q.kind !== 'chute' && q.kind !== 'missile') dot(q.x, q.y, q.friend ? G : R, q.kind === 'big' ? 11 : q.onMe ? 8 : q.kind === 'car' ? 5 : 6);
      for (const t of d.threats || []) dot(t.x, t.y, blink ? R : '#ffd0c0', 9); if (d.lock) dot(d.lock.x, d.lock.y, G, 9);
      const sw = (performance.now() * 0.0016) % TAU, gr = x.createLinearGradient(0, 0, Math.cos(sw) * 212, Math.sin(sw) * 212); gr.addColorStop(0, 'rgba(120,255,190,0.0)'); gr.addColorStop(1, 'rgba(120,255,190,0.55)'); x.strokeStyle = gr; x.lineWidth = 4; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(sw) * 212, Math.sin(sw) * 212); x.stroke();
      x.fillStyle = '#fff2c0'; x.beginPath(); x.moveTo(0, -15); x.lineTo(11, 12); x.lineTo(0, 5); x.lineTo(-11, 12); x.fill(); x.restore();
      F(26); x.fillStyle = C; x.textAlign = 'left'; x.fillText('RADAR', 16, 24); x.textAlign = 'right'; x.fillText('48', 496, 24);
      // ---- centre: attitude, speed and height tapes, heading
      x.save(); x.beginPath(); x.rect(W, 0, W, 512); x.clip(); x.translate(W + 256, 250); x.save(); x.beginPath(); x.rect(-150, -170, 300, 340); x.clip();
      const roll = SF.rotToRad(s.r), pit = SF.rotDelta(Math.round(s.pi) & SF.ROT_LIMIT) / SF.ROT * 360; x.rotate(roll); const py = pit * 5.2; x.fillStyle = '#12305c'; x.fillRect(-400, -900 + py, 800, 900); x.fillStyle = '#4a2c14'; x.fillRect(-400, py, 800, 900); x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.moveTo(-400, py); x.lineTo(400, py); x.stroke();
      F(20); x.fillStyle = '#e8f6ff'; x.textAlign = 'center'; for (let a = -90; a <= 90; a += 10) { if (!a) continue; const y = py - a * 5.2; if (Math.abs(y) > 230) continue; const w = a % 30 ? 34 : 60; x.lineWidth = 2; x.beginPath(); x.moveTo(-w, y); x.lineTo(w, y); x.stroke(); x.fillText(Math.abs(a), w + 22, y); } x.restore();
      x.strokeStyle = A; x.lineWidth = 6; x.beginPath(); x.moveTo(-84, 0); x.lineTo(-30, 0); x.lineTo(-15, 16); x.moveTo(84, 0); x.lineTo(30, 0); x.lineTo(15, 16); x.stroke(); x.fillStyle = A; x.fillRect(-4, -4, 8, 8); x.strokeStyle = 'rgba(127,233,255,0.6)'; x.lineWidth = 2; x.strokeRect(-150, -170, 300, 340);
      const tape = (cx, v, step, lab, col) => { x.save(); x.beginPath(); x.rect(cx - 44, -170, 88, 340); x.clip(); x.fillStyle = 'rgba(10,26,40,0.9)'; x.fillRect(cx - 44, -170, 88, 340); F(21); x.textAlign = 'center'; const p = 44 / step; for (let q = Math.floor(v / step) - 5; q <= v / step + 5; q++) { const y = (v - q * step) * p; x.fillStyle = 'rgba(190,230,255,0.75)'; if (q >= 0) x.fillText(q * step, cx + 4, y); } x.fillStyle = '#02060a'; x.fillRect(cx - 44, -22, 88, 44); x.strokeStyle = col; x.lineWidth = 3; x.strokeRect(cx - 42, -20, 84, 40); F(29); x.fillStyle = col; x.fillText(v.toFixed(1), cx, 2); x.restore(); F(20); x.fillStyle = C; x.fillText(lab, cx, 192); };
      let agl = 0; try { agl = Math.max(0, sh.z - sh.groundCells()); } catch (e) { agl = 0; } tape(-203, Math.abs(sh.speed) / 4096 * 25, 2, 'SPD', A); tape(203, agl, 2, 'AGL', C);
      const brg = Math.round((((s.h / SF.ROT * 360 + 180) % 360) + 360) % 360); F(34); x.fillStyle = G; x.textAlign = 'center'; x.fillText(String(brg).padStart(3, '0') + '°', 0, -212);
      const warn = d.dead ? 'DESTROYED' : d.incoming ? 'MISSILE ' + d.incoming : sh.shields < 32 ? 'SHIELDS LOW' : d.lock ? 'LOCK' : ''; if (warn) { const bad = warn !== 'LOCK'; if (!bad || blink) { F(34); x.fillStyle = bad ? R : G; x.fillText(warn, 0, 226); } } else { F(22); x.fillStyle = 'rgba(127,233,255,0.6)'; x.fillText(d.god ? 'SYSTEMS OK · GOD' : 'SYSTEMS OK', 0, 226); } x.restore();
      // ---- right: shields, thrust, weapons
      x.save(); x.translate(2 * W, 0); const bar = (y, f, lab, val, col) => { F(24); x.textAlign = 'left'; x.fillStyle = C; x.fillText(lab, 18, y); x.textAlign = 'right'; x.fillStyle = '#eafcff'; x.fillText(val, 494, y); for (let i = 0; i < 24; i++) { x.fillStyle = i < f * 24 ? col : 'rgba(127,233,255,0.13)'; x.fillRect(18 + i * 19.9, y + 18, 16, 22); } };
      const sf = Math.max(0, sh.shields) / Math.max(1, sh.maxShields), P = sh.perf; bar(26, sf, 'SHIELDS', Math.max(0, sh.shields) + '/' + sh.maxShields, sf < 0.34 ? R : sf < 0.6 ? A : '#4ad8ff'); bar(96, Math.max(0, sh.thrust_control) / 1024, 'THRUST', 'E' + P.engine + ' C' + P.control, '#ff9a3c');
      const N = ['LASER', 'ATG', 'ATA', 'BOMB', 'BEAM', 'MULTI', 'MINE', 'ECM']; for (let i = 0; i < 8; i++) { const y = 184 + (i >> 1) * 56, X = 18 + (i & 1) * 244, on = d.weapon === i, n = i ? P.weapons[i] : 'L' + P.weapons[0]; x.fillStyle = on ? 'rgba(255,190,112,0.28)' : 'rgba(127,233,255,0.06)'; x.fillRect(X, y - 22, 232, 46); if (on) { x.strokeStyle = A; x.lineWidth = 3; x.strokeRect(X, y - 22, 232, 46); } F(25); x.textAlign = 'left'; x.fillStyle = on ? A : n ? '#bfe9f7' : 'rgba(150,190,210,0.35)'; x.fillText(N[i], X + 12, y + 2); x.textAlign = 'right'; x.fillText(n, X + 220, y + 2); }
      F(30); x.textAlign = 'left'; x.fillStyle = A; x.fillText(d.score == null ? '' : String(d.score), 18, 430); F(22); x.textAlign = 'right'; x.fillStyle = G; x.fillText((d.lives != null ? 'LIVES ' + d.lives : '') + (d.pods ? '  PODS ' + d.pods : ''), 494, 430); F(20); x.textAlign = 'left'; x.fillStyle = 'rgba(127,233,255,0.6)'; x.fillText(d.mapName, 18, 478); x.restore();
      this.tex.needsUpdate = true;
    }
  }
  SF.Cockpit = Cockpit;
})(window);
