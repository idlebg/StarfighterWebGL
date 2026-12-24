// sf_glass.js — what the display does with the finished picture, in the picture's own WebGL context, right after SF.gfx.render: it looks how
// bright the picture is behind the lines (so they can turn dark over snow), and it lays the glass panes of the cockpit over it. invented.
// Looks only.
//
//   const glass = new SF.Glass();   glass.shape(canvas, rects)      a mask: red = inside, green = 0 at the rim to 1 further in, blue = darker wells; rects [x, y, w, h] 0..1
//   glass.frame(renderer, { dt, panes, q, a, sun: [x, y, strength], sky: [r, g, b], time })      -> glass.lum { v, m: Uint8Array, w, h, at }, row 0 at the top
//
// The panes are real glass as far as a flat picture allows: behind them the picture itself, bent at the rim and frosted; on them the sky above as a
// mirror, the sun as a glint that slides along the rim when the ship turns, and the light of every explosion that happens over that place, all taken from
// two small copies of the picture. q 0 (LOW): only a dark tint, drawn into the pen's own canvas under the strokes: glass.under(gl, born, w, h). q 1 (HIGH): bent, frosted, lit rim. q 2 (ULTRA): also the mirror, colours at the rim, fine scratches in the glint.
// The brightness v comes from SF.gfx.lum (16 x 9) when the light module has it, else from a copy of 40 x 23 points that is read without waiting. m comes from that copy
// always (five times a second is enough): the brightest point near a place. A calm blue sky and the stripes of a planet's ring are equally bright on average, but only
// the ring needs something dark behind the letters.
(function (root) {
  'use strict';
  const SF = root.SF, LW = 40, LH = 23;
  const VS = `#version 300 es
  precision highp float; uniform vec4 uRect; uniform vec2 uMove; out vec2 vUv, vM; void main() { vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); vM = uRect.xy + q * uRect.zw; vUv = vM + uMove; gl_Position = vec4(vUv * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0); }`;
  const FS = `#version 300 es
  precision highp float; in vec2 vUv, vM; uniform sampler2D uMask, uNear, uFar; uniform vec2 uPx; uniform vec3 uSun, uSky; uniform vec4 uK; out vec4 o;      // uK: alpha, quality, time, aspect
  float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float n1(float x, float s) { float i = floor(x), f = fract(x); return mix(h(vec2(i, s)), h(vec2(i + 1.0, s)), f * f * (3.0 - 2.0 * f)); }
  void main() {
    vec3 m = texture(uMask, vM).rgb; if (m.r < 0.01) discard; vec2 e = uPx * 1.5, n = vec2(texture(uMask, vM + vec2(e.x, 0.0)).g - texture(uMask, vM - vec2(e.x, 0.0)).g, texture(uMask, vM + vec2(0.0, e.y)).g - texture(uMask, vM - vec2(0.0, e.y)).g);
    float rim = 1.0 - m.g, a = m.r * uK.x, low = clamp((vUv.y - 0.78) / 0.22, 0.0, 1.0), up = max(0.0, n.y) * 3.0; vec2 s = vec2(vUv.x, 1.0 - vUv.y);
    vec3 tint = mix(vec3(0.50, 0.60, 0.72), vec3(0.24, 0.31, 0.42), m.b * 0.7 + 0.3 * low), deep = vec3(0.008, 0.022, 0.044);
    if (uK.y < 0.5) { o = vec4((deep * 1.6 + uSky * 0.05) * a * 0.72 + uSky * rim * rim * up * 0.10 * a, a * (0.66 + 0.18 * m.b)); return; }
    vec2 off = vec2(-n.x, n.y) * 0.030 * vec2(1.0, uK.w); vec3 near = texture(uNear, s + off).rgb; vec2 t = vec2(0.012, 0.012 * uK.w);
    vec3 far = texture(uFar, s + off).rgb * 0.36 + (texture(uFar, s + off + vec2(t.x, 0.0)).rgb + texture(uFar, s + off - vec2(t.x, 0.0)).rgb + texture(uFar, s + off + vec2(0.0, t.y)).rgb + texture(uFar, s + off - vec2(0.0, t.y)).rgb) * 0.16;
    if (uK.y > 1.5) { near.r = texture(uNear, s + off * 1.35).r; near.b = texture(uNear, s + off * 0.65).b; }
    vec3 c = mix(near, far, 0.58 + 0.30 * m.b); float l = dot(c, vec3(0.3, 0.59, 0.11)); c = mix(c, vec3(l), 0.18); c = c * tint / (1.0 + l * 0.75) + deep;      // bright ground (snow) is held back more than dark: the letters stay readable
    // light: what is bright over this place of the glass (an explosion, the sun, a beam) runs along its rim
    vec3 b = max(texture(uFar, vec2(s.x, 0.42)).rgb, texture(uFar, vec2(s.x, 0.58)).rgb), sky = mix(uSky, texture(uFar, vec2(s.x * 0.8 + 0.1, 0.93)).rgb, 0.6); b = max(b - 0.62, 0.0) * 2.4;
    float edge = pow(rim, 2.5) * (0.25 + up); c += (sky * 0.30 + b * 0.55) * edge; c += b * 0.05 * (1.0 - low);
    // the sun's glint: the glass is a cylinder, so it stands where the sun stands and slides when the ship turns
    float gx = (vUv.x - uSun.x) * uK.w, gl = exp(-gx * gx * 26.0) * uSun.z; c += vec3(1.0, 0.86, 0.66) * gl * (edge * 1.1 + 0.05 * (1.0 - low));
    if (uK.y > 1.5) {
      vec3 mir = texture(uFar, vec2(s.x + n.x * 0.05, clamp(0.99 - (1.0 - vUv.y) * 1.6, 0.0, 1.0))).rgb; float fr = 0.05 + 0.16 * (1.0 - low) * (1.0 - low); c += mir * fr * (1.0 - m.b * 0.6);
      float sc = pow(n1(vUv.x * 900.0 + vUv.y * 140.0, 3.0), 14.0) + pow(n1(vUv.x * 610.0 - vUv.y * 260.0, 7.0), 16.0); c += sc * (gl * 0.09 + 0.004) * vec3(1.0, 0.95, 0.88);      // (just to be felt: nothing may stand between the eye and a number)
    }
    o = vec4(c * a, a);
  }`;

  class Glass {
    constructor() { this.lum = { v: new Uint8Array(LW * LH).fill(70), m: new Uint8Array(LW * LH).fill(70), w: LW, h: LH, at: 0 }; this.f = new Float32Array(LW * LH).fill(70); this.top = new Float32Array(LW * LH).fill(70); this.raw = new Uint8Array(LW * LH); this.t2 = 0; this.px = new Uint8Array(LW * LH * 4); this.t = 0; this.gl = null; this.mask = null; this.rects = []; this.snap = true; this.own = this.low = this.tint = null; }
    shape(canvas, rects) { this.mask = canvas || null; this.rects = rects || []; this.ver = (this.ver || 0) + 1; }
    // program and mask in one context; the pen has a second one (under below)
    make(gl) {
      const make = (vs, fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const q = gl.createShader(t); gl.shaderSource(q, s); gl.compileShader(q); gl.attachShader(p, q); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('sf_glass: ' + gl.getProgramInfoLog(p)); const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
      return { gl, prog: make(VS, FS), vao: gl.createVertexArray(), tMask: gl.createTexture(), ver: 0, w: 1, h: 1 };
    }
    init(gl) { this.gl = gl; this.own = null; this.w = this.h = 0; this.levels = null; this.pbo = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, LW * LH * 4, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); this.sync = null; }
    // the panes themselves, into the picture that is bound
    draw(S, W, H, o) {
      const gl = S.gl, q = S.prog, u = q.u; gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.tMask);
      if (S.ver !== this.ver) { S.ver = this.ver; const m = this.mask; gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, m); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); S.w = m.width; S.h = m.height; }
      gl.useProgram(q.p); gl.uniform1i(u.uMask, 0); if (o.q > 0) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.levels[0].t); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.levels[1].t); } gl.uniform1i(u.uNear, 1); gl.uniform1i(u.uFar, 2);
      gl.uniform2f(u.uPx, 1 / S.w, 1 / S.h); gl.uniform3fv(u.uSun, o.sun || [0.5, 0, 0]); gl.uniform3fv(u.uSky, o.sky || [0.5, 0.6, 0.8]); gl.uniform4f(u.uK, o.a, o.q, o.time || 0, W / H); gl.uniform2f(u.uMove, o.move ? o.move[0] : 0, o.move ? o.move[1] : 0); gl.bindVertexArray(S.vao); for (const c of this.rects) { gl.uniform4f(u.uRect, c[0], c[1], c[2], c[3]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } gl.bindVertexArray(null);
    }
    // LOW: a plain dark tint needs nothing of the picture behind, so it goes into the pen's own canvas before the strokes and the game's picture is not touched
    under(gl, born, W, H) { const o = this.tint; if (!o || !this.mask || o.a <= 0) return; if (!this.low || this.low.gl !== gl || this.born !== born) { this.low = this.make(gl); this.born = born; } this.draw(this.low, W, H, o); }
    // the small copies: a quarter, a sixteenth, and the 40 x 23 points of the brightness
    sizes(gl, w, h) {
      if (w === this.w && h === this.h && this.levels) return; this.w = w; this.h = h; if (this.levels) for (const l of this.levels) { gl.deleteTexture(l.t); gl.deleteFramebuffer(l.f); }
      this.levels = [[Math.max(2, w >> 2), Math.max(2, h >> 2)], [Math.max(2, w >> 4), Math.max(2, h >> 4)], [LW, LH]].map(([a, b]) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, a, b); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w: a, h: b }; });
    }
    down(gl, i) { const s = i ? this.levels[i - 1] : { f: null, w: this.w, h: this.h }, d = this.levels[i]; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, s.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, d.f); gl.blitFramebuffer(0, 0, s.w, s.h, 0, 0, d.w, d.h, gl.COLOR_BUFFER_BIT, gl.LINEAR); }
    // brightness points into the smoothed grid; like an eye they need a moment
    take(get, dt) { const k = this.snap ? 1 : 1 - Math.exp(-dt / 0.2), f = this.f, v = this.lum.v; this.snap = false; for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) { const i = y * LW + x; f[i] += (get(x, y) - f[i]) * k; v[i] = f[i] < 0 ? 0 : f[i] > 255 ? 255 : f[i]; } this.lum.at++; }
    // the brightest of nine points round every place
    peaks(dt) { const r = this.raw, f = this.top, m = this.lum.m, k = this.lit ? 1 - Math.exp(-dt / 0.25) : 1; this.lit = true; for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) { let b = 0; for (let v = Math.max(0, y - 1); v <= y + 1 && v < LH; v++) for (let u = Math.max(0, x - 1); u <= x + 1 && u < LW; u++) if (r[v * LW + u] > b) b = r[v * LW + u]; const i = y * LW + x; f[i] += (b - f[i]) * k; m[i] = f[i]; } this.lum.at++; }
    grid(G, dt) {      // SF.gfx.lum: 16 x 9 numbers 0..1, or { v, w, h }
      const v = G.v || G.data || G, w = G.w || 16, h = G.h || 9; if (!v || v.length < w * h) return false;
      this.take((x, y) => { const X = Math.min(w - 1, Math.max(0, (x + 0.5) / LW * w - 0.5)), Y = Math.min(h - 1, Math.max(0, (y + 0.5) / LH * h - 0.5)), a = X | 0, b = Y | 0, c = Math.min(w - 1, a + 1), d = Math.min(h - 1, b + 1), p = X - a, q = Y - b; return 255 * ((v[b * w + a] * (1 - p) + v[b * w + c] * p) * (1 - q) + (v[d * w + a] * (1 - p) + v[d * w + c] * p) * q); }, dt); return true;
    }
    frame(r, o) {
      const gl = r && r.getContext ? r.getContext() : null; if (!gl || !gl.blitFramebuffer || gl.isContextLost()) return; const own = SF.gfx && SF.gfx.lum, some = !!(o.panes && this.mask), panes = some && o.q > 0; this.tint = some && !panes ? o : null; this.t += o.dt; this.t2 += o.dt; let probe = false;
      if (own) { if (this.t > 0.05) { this.grid(own, this.t); this.t = 0; } probe = !this.sync && this.t2 > 0.2; } else probe = !this.sync && (this.snap || this.t > (o.q ? 0.05 : 0.1));
      if (this.gl !== gl) { if (!panes && !probe) return; this.init(gl); }
      if (this.sync) { const s = gl.clientWaitSync(this.sync, 0, 0); if (s === gl.ALREADY_SIGNALED || s === gl.CONDITION_SATISFIED) { gl.deleteSync(this.sync); this.sync = null; const p = this.px; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, p); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); const R = this.raw; for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) { const i = ((LH - 1 - y) * LW + x) * 4; R[y * LW + x] = p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11; } this.peaks(this.t2); this.t2 = 0; if (!own) { this.take((x, y) => R[y * LW + x], this.t); this.t = 0; } } }
      if (!panes && !probe) return;
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight; this.sizes(gl, W, H); gl.disable(gl.SCISSOR_TEST);
      this.down(gl, 0); this.down(gl, 1); if (probe) { if (own) this.t2 = 0; this.down(gl, 2); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.levels[2].f); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo); gl.readPixels(0, 0, LW, LH, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); } gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (panes && o.a > 0) { gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true); this.draw(this.own || (this.own = this.make(gl)), W, H, o); }
      r.resetState();      // three.js keeps its own notes of the state
    }
  }
  SF.Glass = Glass;
})(typeof window !== 'undefined' ? window : globalThis);
