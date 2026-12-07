const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

let corePromise = null;
function loadCore(url) {
  corePromise ||= new Promise((resolve, reject) => {
    const started = () => { try { window.Live2DCubismCore.Version.csmGetVersion(); return true; } catch { return false; } };
    const wait = (n = 0) => {
      if (window.Live2DCubismCore && started()) resolve(window.Live2DCubismCore);
      else if (n > 480) reject(new Error("Cubism Core 沒有啟動"));
      else setTimeout(wait, 25, n + 1);
    };
    if (window.Live2DCubismCore) { wait(); return; }
    const s = document.createElement("script");
    s.src = url;
    s.onload = () => wait();
    s.onerror = () => reject(new Error("Cubism Core 載入失敗"));
    document.head.append(s);
  }).catch((e) => { corePromise = null; throw e; });
  return corePromise;
}

const AIR = 5, THRESHOLD = 0.001, STEP = 1 / 60;
const toRad = (d) => (d * Math.PI) / 180;
function dirToRad(fx, fy, tx, ty) {
  let r = Math.atan2(ty, tx) - Math.atan2(fy, fx);
  while (r < -Math.PI) r += Math.PI * 2;
  while (r > Math.PI) r -= Math.PI * 2;
  return r;
}
function normalize(value, pMin, pMax, nMin, nMax, nDef, inverted) {
  const max = Math.max(pMax, pMin), min = Math.min(pMax, pMin);
  const v = clamp(value, min, max);
  const lo = Math.min(nMin, nMax), hi = Math.max(nMin, nMax);
  const mid = min + (max - min) / 2;
  const d = v - mid;
  let out = nDef;
  if (d > 0) { const len = max - mid; if (len !== 0) out = d * ((hi - nDef) / len) + nDef; }
  else if (d < 0) { const len = min - mid; if (len !== 0) out = d * ((lo - nDef) / len) + nDef; }
  return inverted ? out : -out;
}

class Physics {
  constructor(json, puppet) {
    this.settings = (json.PhysicsSettings || []).map((s) => ({
      pos: s.Normalization.Position,
      ang: s.Normalization.Angle,
      inputs: s.Input.map((i) => ({ i: puppet.index(i.Source.Id), w: i.Weight / 100, type: i.Type, reflect: !!i.Reflect })).filter((i) => i.i >= 0),
      outputs: s.Output.map((o) => ({ i: puppet.index(o.Destination.Id), vertex: o.VertexIndex, scale: o.Scale, w: o.Weight / 100, reflect: !!o.Reflect, type: o.Type })).filter((o) => o.i >= 0),
      particles: s.Vertices.map((v) => ({ mobility: v.Mobility, delay: v.Delay, acc: v.Acceleration, radius: v.Radius, x: 0, y: 0, lx: 0, ly: 0, gx: 0, gy: 1, vx: 0, vy: 0 })),
    })).filter((s) => s.inputs.length && s.outputs.length && s.particles.length > 1);
    for (const s of this.settings) {
      let y = 0;
      s.particles.forEach((p, k) => { if (k) y += p.radius; p.x = p.lx = 0; p.y = p.ly = y; });
    }
  }

  step(v, P, dt) {
    for (const s of this.settings) {
      let tx = 0, ty = 0, angle = 0;
      for (const inp of s.inputs) {
        const val = v[inp.i], lo = P.min[inp.i], hi = P.max[inp.i];
        if (inp.type === "X") tx += normalize(val, lo, hi, s.pos.Minimum, s.pos.Maximum, s.pos.Default, inp.reflect) * inp.w;
        else if (inp.type === "Y") ty += normalize(val, lo, hi, s.pos.Minimum, s.pos.Maximum, s.pos.Default, inp.reflect) * inp.w;
        else angle += normalize(val, lo, hi, s.ang.Minimum, s.ang.Maximum, s.ang.Default, inp.reflect) * inp.w;
      }
      const ra = toRad(-angle);
      tx = tx * Math.cos(ra) - ty * Math.sin(ra);
      ty = tx * Math.sin(ra) + ty * Math.cos(ra);

      const ps = s.particles;
      const limit = THRESHOLD * s.pos.Maximum;
      ps[0].x = tx; ps[0].y = ty;
      const tr = toRad(angle);
      let gx = Math.sin(tr), gy = Math.cos(tr);
      const gl = Math.hypot(gx, gy) || 1; gx /= gl; gy /= gl;
      for (let k = 1; k < ps.length; k++) {
        const p = ps[k], q = ps[k - 1];
        const fx = gx * p.acc, fy = gy * p.acc;
        p.lx = p.x; p.ly = p.y;
        const delay = p.delay * dt * 30;
        let dx = p.x - q.x, dy = p.y - q.y;
        const r = dirToRad(p.gx, p.gy, gx, gy) / AIR;
        dx = Math.cos(r) * dx - dy * Math.sin(r);
        dy = Math.sin(r) * dx + dy * Math.cos(r);
        p.x = q.x + dx + p.vx * delay + fx * delay * delay;
        p.y = q.y + dy + p.vy * delay + fy * delay * delay;
        let nx = p.x - q.x, ny = p.y - q.y;
        const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
        p.x = q.x + nx * p.radius; p.y = q.y + ny * p.radius;
        if (Math.abs(p.x) < limit) p.x = 0;
        if (delay !== 0) { p.vx = ((p.x - p.lx) / delay) * p.mobility; p.vy = ((p.y - p.ly) / delay) * p.mobility; }
        p.gx = gx; p.gy = gy;
      }

      for (const o of s.outputs) {
        const k = o.vertex;
        if (k < 1 || k >= ps.length) continue;
        const ax = ps[k].x - ps[k - 1].x, ay = ps[k].y - ps[k - 1].y;
        let px = 0, py = 1;
        if (k >= 2) { px = ps[k - 1].x - ps[k - 2].x; py = ps[k - 1].y - ps[k - 2].y; }
        let out = o.type === "X" ? ax : o.type === "Y" ? ay : dirToRad(px, py, ax, ay);
        if (o.reflect) out *= -1;
        const value = clamp(out * o.scale, P.min[o.i], P.max[o.i]);
        v[o.i] = o.w >= 1 ? value : v[o.i] * (1 - o.w) + value * o.w;
      }
    }
  }
}

class Puppet {
  constructor(core, moc, physics, def = {}) {
    this.core = core;
    this.moc = core.Moc.fromArrayBuffer(moc);
    if (!this.moc) throw new Error("不是 moc3 檔");
    this.model = core.Model.fromMoc(this.moc);
    const p = this.model.parameters;
    this.P = { count: p.count, ids: Array.from(p.ids), min: p.minimumValues, max: p.maximumValues, def: p.defaultValues, values: p.values };
    this.map = new Map(this.P.ids.map((id, i) => [id, i]));
    this.d = this.model.drawables;
    const info = this.model.canvasinfo;
    this.canvas = { w: info.CanvasWidth / info.PixelsPerUnit, h: info.CanvasHeight / info.PixelsPerUnit };
    this.pose = Float32Array.from(this.P.def);
    this.eyes = (def.eyes || ["ParamEyeLOpen", "ParamEyeROpen"]).map((id) => this.index(id)).filter((i) => i >= 0);
    this.physics = physics ? new Physics(physics, this) : null;
    this.left = 0;
    this.measure();
  }

  index(id) { const i = this.map.get(id); return i == null ? -1 : i; }
  set(id, value) { const i = this.index(id); if (i >= 0) this.pose[i] = clamp(value, this.P.min[i], this.P.max[i]); }

  measure() {
    const d = this.d, v = this.P.values, U = this.core.Utils;
    v.set(this.P.def);
    this.model.update();
    const rest = d.vertexPositions.map((a) => Float32Array.from(a));
    const b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    for (let i = 0; i < d.count; i++) {
      if (!U.hasIsVisibleBit(d.dynamicFlags[i]) || d.opacities[i] < 0.02) continue;
      const a = rest[i];
      for (let k = 0; k < a.length; k += 2) { b.x0 = Math.min(b.x0, a[k]); b.x1 = Math.max(b.x1, a[k]); b.y0 = Math.min(b.y0, a[k + 1]); b.y1 = Math.max(b.y1, a[k + 1]); }
    }
    this.bounds = b;
    const e = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    if (this.eyes.length) {
      this.eyes.forEach((i) => { v[i] = this.P.min[i]; });
      this.model.update();
      for (let i = 0; i < d.count; i++) {
        const a = rest[i], c = d.vertexPositions[i];
        for (let k = 0; k < a.length; k += 2) {
          if (Math.abs(a[k] - c[k]) + Math.abs(a[k + 1] - c[k + 1]) < 0.0015) continue;
          e.x0 = Math.min(e.x0, a[k]); e.x1 = Math.max(e.x1, a[k]); e.y0 = Math.min(e.y0, a[k + 1]); e.y1 = Math.max(e.y1, a[k + 1]);
        }
      }
    }
    const w = e.x1 - e.x0;
    this.face = w > 0 && w < this.canvas.w
      ? { x: (e.x0 + e.x1) / 2, y: (e.y0 + e.y1) / 2, r: w * 0.86 }
      : { x: (b.x0 + b.x1) / 2, y: b.y1 - (b.y1 - b.y0) * 0.14, r: (b.y1 - b.y0) * 0.1 };
    v.set(this.P.def);
    d.resetDynamicFlags();
    this.model.update();
  }

  update(dt) {
    const P = this.P, v = P.values;
    v.set(this.pose);
    if (this.physics) {
      this.left = Math.min(this.left + dt, 0.1);
      while (this.left > 1e-6) { const h = Math.min(STEP, this.left); this.physics.step(v, P, h); this.left -= h; }
    }
    this.d.resetDynamicFlags();
    this.model.update();
  }

  release() {
    try { this.model.release(); this.moc._release(); } catch {}
  }
}

const VERT = `
attribute vec2 aPos;
attribute vec2 aUv;
uniform vec4 uView;    // 模型單位 → 裁切空間：scale.xy、offset.xy
uniform vec4 uClip;    // 模型單位 → 遮罩貼圖：scale.xy、offset.xy
varying vec2 vUv;
varying vec2 vClip;
void main() {
  gl_Position = vec4(aPos * uView.xy + uView.zw, 0.0, 1.0);
  vUv = aUv;
  vClip = aPos * uClip.xy + uClip.zw;
}`;
const FILL = `
precision mediump float;
uniform sampler2D uTex;
uniform sampler2D uMask;
uniform vec4 uBase;      // 預乘過的不透明度
uniform vec3 uMul;
uniform vec3 uScr;
uniform float uMaskAmt;
varying vec2 vUv;
varying vec2 vClip;
void main() {
  vec4 t = texture2D(uTex, vUv);
  t.rgb *= uMul;
  t.rgb = t.rgb + uScr * t.a - t.rgb * uScr;
  vec4 c = t * uBase;
  if (uMaskAmt > 0.0) c *= 1.0 - texture2D(uMask, vClip).r;
  gl_FragColor = c;
}`;
const MASK = `
precision mediump float;
uniform sampler2D uTex;
varying vec2 vUv;
void main() { gl_FragColor = vec4(texture2D(uTex, vUv).a); }`;

function createRenderer(canvas, { low = false } = {}) {
  const opts = { alpha: true, premultipliedAlpha: true, antialias: !low, depth: false, stencil: false, powerPreference: "high-performance" };
  const gl = canvas.getContext("webgl2", opts) || canvas.getContext("webgl", opts);
  if (!gl) throw new Error("這台裝置不支援 WebGL");
  const gl2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
  const MASK_SIZE = low ? 1024 : 2048;

  function program(fs) {
    const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, "aPos");
    gl.bindAttribLocation(p, 1, "aUv");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  const fill = program(FILL), mask = program(MASK);
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.BLEND);

  const maskTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, maskTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MASK_SIZE, MASK_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const maskFbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, maskFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, maskTex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  let pup = null, tex = null, meshes = [], contexts = [], order = [];
  let cssW = 1, cssH = 1;

  function resize(w, h) {
    cssW = Math.max(1, w); cssH = Math.max(1, h);
    const dpr = Math.min(low ? 1.25 : 2, window.devicePixelRatio || 1);
    const pw = Math.round(cssW * dpr), ph = Math.round(cssH * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  }

  function setPuppet(puppet, image, crop = 1) {
    pup = puppet;
    const d = pup.d;
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const pot = (n) => (n & (n - 1)) === 0;
    const mips = gl2 || (pot(image.width) && pot(image.height));
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    for (let i = 0; i < d.count; i++) {
      const src = d.vertexUvs[i], uv = new Float32Array(src.length);
      for (let k = 0; k < src.length; k += 2) { uv[k] = src[k] / crop; uv[k + 1] = (src[k + 1] - (1 - crop)) / crop; }
      const idx = d.indices[i];
      const m = { pos: gl.createBuffer(), uv: gl.createBuffer(), idx: gl.createBuffer(), n: idx.length, ctx: null };
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pos); gl.bufferData(gl.ARRAY_BUFFER, d.vertexPositions[i], gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.uv); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      meshes.push(m);
    }
    const byKey = new Map();
    for (let i = 0; i < d.count; i++) {
      if (d.maskCounts[i] <= 0) continue;
      const ids = Array.from(d.masks[i]).filter((k) => k >= 0).sort((a, b) => a - b);
      if (!ids.length) continue;
      const key = ids.join(",");
      if (!byKey.has(key)) byKey.set(key, { masks: ids, targets: [], clip: [0, 0, 0, 0] });
      byKey.get(key).targets.push(i);
      meshes[i].ctx = byKey.get(key);
    }
    contexts = [...byKey.values()];
    const side = Math.max(1, Math.ceil(Math.sqrt(contexts.length)));
    contexts.forEach((c, k) => { c.tile = [k % side, Math.floor(k / side), side]; });
    order = Array.from({ length: d.count }, (_, i) => i);
  }

  const bind = (m) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.pos); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.uv); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
  };

  function draw(c) {
    if (!pup || gl.isContextLost()) return;
    const d = pup.d, U = pup.core.Utils, ro = d.renderOrders;
    const view = [(2 * c.s) / cssW, (2 * c.s) / cssH, (2 * (c.sx - c.cx * c.s)) / cssW - 1, 1 - (2 * (c.sy + c.cy * c.s)) / cssH];
    order.sort((a, b) => ro[a] - ro[b]);
    for (let i = 0; i < d.count; i++) {
      gl.bindBuffer(gl.ARRAY_BUFFER, meshes[i].pos);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.vertexPositions[i]);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (contexts.length) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, maskFbo);
      gl.viewport(0, 0, MASK_SIZE, MASK_SIZE);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(mask.p);
      gl.uniform1i(mask.u.uTex, 0);
      gl.uniform4f(mask.u.uClip, 0, 0, 0, 0);
      gl.blendFuncSeparate(gl.ZERO, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      for (const cx of contexts) {
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const t of cx.targets) {
          const a = d.vertexPositions[t];
          for (let k = 0; k < a.length; k += 2) { if (a[k] < x0) x0 = a[k]; if (a[k] > x1) x1 = a[k]; if (a[k + 1] < y0) y0 = a[k + 1]; if (a[k + 1] > y1) y1 = a[k + 1]; }
        }
        const mx = (x1 - x0) * 0.05 + 1e-4, my = (y1 - y0) * 0.05 + 1e-4;
        x0 -= mx; x1 += mx; y0 -= my; y1 += my;
        const [tx, ty, side] = cx.tile, size = MASK_SIZE / side;
        gl.viewport(tx * size, ty * size, size, size);
        gl.uniform4f(mask.u.uView, 2 / (x1 - x0), 2 / (y1 - y0), -(x1 + x0) / (x1 - x0), -(y1 + y0) / (y1 - y0));
        cx.clip[0] = 1 / ((x1 - x0) * side); cx.clip[1] = 1 / ((y1 - y0) * side);
        cx.clip[2] = tx / side - x0 * cx.clip[0]; cx.clip[3] = ty / side - y0 * cx.clip[1];
        for (const k of cx.masks) {
          const m = meshes[k];
          if (!m) continue;
          bind(m);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.idx);
          gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
        }
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(fill.p);
    gl.uniform1i(fill.u.uTex, 0);
    gl.uniform1i(fill.u.uMask, 1);
    gl.uniform4fv(fill.u.uView, view);
    const mc = d.multiplyColors, sc = d.screenColors;
    for (const i of order) {
      const a = U.hasIsVisibleBit(d.dynamicFlags[i]) ? d.opacities[i] : 0, m = meshes[i];
      if (a < 0.004) continue;
      bind(m);
      const f = d.constantFlags[i];
      if (U.hasBlendAdditiveBit(f)) gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
      else if (U.hasBlendMultiplicativeBit(f)) gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      else gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform4f(fill.u.uBase, a, a, a, a);
      if (mc) gl.uniform3f(fill.u.uMul, mc[i * 4], mc[i * 4 + 1], mc[i * 4 + 2]); else gl.uniform3f(fill.u.uMul, 1, 1, 1);
      if (sc) gl.uniform3f(fill.u.uScr, sc[i * 4], sc[i * 4 + 1], sc[i * 4 + 2]); else gl.uniform3f(fill.u.uScr, 0, 0, 0);
      if (m.ctx) { gl.uniform4fv(fill.u.uClip, m.ctx.clip); gl.uniform1f(fill.u.uMaskAmt, 1); }
      else gl.uniform1f(fill.u.uMaskAmt, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.idx);
      gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
    }
  }

  return {
    resize, setPuppet, draw,
    get size() { return { w: cssW, h: cssH }; },
    dispose() {
      meshes.forEach((m) => { gl.deleteBuffer(m.pos); gl.deleteBuffer(m.uv); gl.deleteBuffer(m.idx); });
      if (tex) gl.deleteTexture(tex);
      gl.deleteTexture(maskTex); gl.deleteFramebuffer(maskFbo);
      [fill, mask].forEach((p) => gl.deleteProgram(p.p));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`貼圖載入失敗：${url}`));
    img.src = url;
  });
}

async function load(canvas, def, opts = {}) {
  const base = def.base || "";
  const low = !!opts.low;
  const get = async (path, kind) => {
    const r = await fetch(base + path);
    if (!r.ok) throw new Error(`${path}（${r.status}）`);
    return kind === "json" ? r.json() : r.arrayBuffer();
  };
  const [core, moc, physics, image] = await Promise.all([
    loadCore(base + def.core),
    get(def.moc),
    def.physics ? get(def.physics, "json").catch(() => null) : null,
    loadImage(base + ((low && def.textureLow) || def.texture)),
  ]);
  const puppet = new Puppet(core, moc, physics, def);
  const fixed = def.pose || {};
  for (const [id, v] of Object.entries(fixed)) puppet.set(id, v);
  let renderer;
  try {
    renderer = createRenderer(canvas, { low });
    renderer.setPuppet(puppet, image, def.crop || 1);
  } catch (err) { puppet.release(); throw err; }

  function camera() {
    const { w, h } = renderer.size, f = puppet.face, b = puppet.bounds;
    const top = Math.min(b.y1, f.y + f.r * 3.3) + f.r * 0.25;
    const tall = f.r * 6.6, wide = f.r * 5.8;
    const s = Math.min(h / tall, w / wide);
    return { cx: f.x, cy: top, sx: w / 2, sy: Math.max(0, (h - tall * s) * 0.16), s };
  }

  const waveIds = def.wave ? [...new Set([...Object.keys(def.wave.raise || {}), ...Object.keys(def.wave.swing || {})])] : [];
  let time = 0, wave = 0;
  function applyWave() {
    const swing = Math.sin(time * 11);
    for (const id of waveIds) {
      const i = puppet.index(id);
      if (i >= 0) puppet.set(id, puppet.P.def[i] + ((def.wave.raise?.[id] || 0) + (def.wave.swing?.[id] || 0) * swing) * wave);
    }
  }

  return {
    params: puppet.P.ids,
    setParam(id, value) { if (!(id in fixed)) puppet.set(id, value); },
    setPose(pose) { wave = pose.wave || 0; },
    update(dt) { time += dt; if (waveIds.length) applyWave(); puppet.update(dt); },
    draw() { renderer.draw(camera()); },
    resize(w, h) { renderer.resize(w, h); },
    dispose() { renderer.dispose(); puppet.release(); },
  };
}

export default { load };
