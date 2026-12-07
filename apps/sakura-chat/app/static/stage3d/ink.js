import * as THREE from '/apps/sakura-chat/app/stage/vendor/three/three.module.js';

export const inkUniforms = {
  uInkPx: { value: 1.5 }, uInkView: { value: new THREE.Vector2(1, 1) }, uInkRef: { value: 2 }, uInkPush: { value: 0.006 },
};

export function prepareInk(geometry, { fade = 0, scale = 1 } = {}) {
  if (geometry.attributes.inkNormal) return;
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  const pos = geometry.attributes.position, nor = geometry.attributes.normal, n = pos.count;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const tol = Math.max(1e-9, geometry.boundingBox.getSize(new THREE.Vector3()).length() * 1e-5);
  const at = new Map(), weld = new Int32Array(n), sum = [];
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) / tol)},${Math.round(pos.getY(i) / tol)},${Math.round(pos.getZ(i) / tol)}`;
    let w = at.get(k);
    if (w === undefined) { w = sum.length / 3; at.set(k, w); sum.push(0, 0, 0); }
    weld[i] = w;
    sum[w * 3] += nor.getX(i); sum[w * 3 + 1] += nor.getY(i); sum[w * 3 + 2] += nor.getZ(i);
  }
  const N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const w = weld[i] * 3, x = sum[w], y = sum[w + 1], z = sum[w + 2], l = Math.hypot(x, y, z) || 1;
    N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l;
  }
  const W = new Float32Array(n).fill(scale);
  if (fade > 0) {
    const m = sum.length / 3, idx = geometry.index, count = idx ? idx.count : n;
    const corner = (t) => weld[idx ? idx.getX(t) : t];
    const uses = new Map(), next = Array.from({ length: m }, () => []);
    for (let t = 0; t + 2 < count; t += 3) {
      const tri = [corner(t), corner(t + 1), corner(t + 2)];
      for (let e = 0; e < 3; e++) {
        const a = tri[e], b = tri[(e + 1) % 3];
        if (a === b) continue;
        const key = a < b ? a * m + b : b * m + a;
        const u = uses.get(key) || 0;
        uses.set(key, u + 1);
        if (!u) { next[a].push(b); next[b].push(a); }
      }
    }
    const ring = new Int32Array(m).fill(fade);
    let front = [];
    for (const [key, u] of uses) {
      if (u !== 1) continue;
      const a = Math.floor(key / m), b = key % m;
      for (const v of [a, b]) if (ring[v]) { ring[v] = 0; front.push(v); }
    }
    for (let r = 1; r < fade && front.length; r++) {
      const out = [];
      for (const v of front) for (const w of next[v]) if (ring[w] > r) { ring[w] = r; out.push(w); }
      front = out;
    }
    for (let i = 0; i < n; i++) W[i] = scale * ring[weld[i]] / fade;
  }
  geometry.setAttribute('inkNormal', new THREE.BufferAttribute(N, 3));
  geometry.setAttribute('inkWidth', new THREE.BufferAttribute(W, 1));
}

const VERT_HEAD = 'attribute vec3 inkNormal;\nattribute float inkWidth;\nuniform float uInkPx; uniform vec2 uInkView; uniform float uInkRef; uniform float uInkPush;\n';
const NORMAL = 'vec3 objectNormal = inkNormal;\n#ifdef USE_TANGENT\n\tvec3 objectTangent = vec3( tangent.xyz );\n#endif';
const PUSH = `#include <project_vertex>
  {
    vec3 inkN = normalize(normalMatrix * objectNormal);
    vec4 inkC = projectionMatrix * vec4(mvPosition.xyz + normalize(mvPosition.xyz) * uInkPush, 1.0);
    vec2 inkD = (projectionMatrix * vec4(inkN, 0.0)).xy * uInkView;
    float inkL = length(inkD);
    float inkPx = uInkPx * clamp(pow(uInkRef / max(-mvPosition.z, 0.05), 0.4), 0.7, 1.35) * inkWidth;
    if (inkL > 1e-6) inkC.xy += inkD / inkL * inkPx * 2.0 / uInkView * inkC.w;
    gl_Position = inkC;
  }`;

export function inkMaterial(color, { outside = false } = {}) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, toneMapped: false, fog: false });
  m.stencilWrite = true; m.stencilRef = 1; m.stencilZPass = THREE.ReplaceStencilOp;
  m.stencilFunc = outside ? THREE.NotEqualStencilFunc : THREE.AlwaysStencilFunc;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, inkUniforms);
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <beginnormal_vertex>', NORMAL).replace('#include <project_vertex>', PUSH);
  };
  m.customProgramCacheKey = () => 'ink-shell';
  return m;
}

export function markHer(material) {
  if (material.transparent) return;
  material.stencilWrite = true; material.stencilRef = 1; material.stencilZPass = THREE.ReplaceStencilOp;
  material.stencilFunc = THREE.AlwaysStencilFunc;
}
