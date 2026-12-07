import * as THREE from '/apps/sakura-chat/app/stage/vendor/three/three.module.js';

export const MASK_LAYER = 1;
const GROUP = { room: 0.25, body: 0.5, hair: 0.75 };
const NO_ID = 64;
const IDS = [];
for (let k = 40; k <= 88; k++) if (k !== NO_ID) IDS.push(k);
const SMALL = 0.03;
const STRIP = 0.025;
const SURFACE = [/^SM_Wall_/];
const RELIEF = /_Moulding$/;

const made = {};
export function groupMaterial(group, id) {
  const key = id == null ? group : group + id;
  return (made[key] ||= new THREE.MeshNormalMaterial({ opacity: id == null ? GROUP[group] ?? GROUP.room : id / 255, transparent: true, blending: THREE.NoBlending, side: THREE.DoubleSide }));
}

const ROOM_VERT = 'attribute float rid; attribute float lift; varying vec3 vN; varying float vId;\n'
  + 'void main() { vN = normalMatrix * normal; vId = rid; vec4 p = modelViewMatrix * vec4(position, 1.0);\n'
  + '  p.xyz *= 1.0 - lift / max(length(p.xyz), 0.001); gl_Position = projectionMatrix * p; }';
const SHEET = 0.0025, LIFT = 0.0005;
const ROOM_FRAG = 'varying vec3 vN; varying float vId;\n'
  + 'void main() { vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0); gl_FragColor = vec4(n * 0.5 + 0.5, vId); }';

const VERT = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const EDGE = [
  'uniform sampler2D tNormal; uniform sampler2D tDepth; uniform vec2 uTexel; uniform float uRadius; uniform float uNear; uniform float uFar; uniform float uInner; uniform float uOuter;',
  'varying vec2 vUv;',
  'float inv(vec2 uv) { float ndc = texture2D(tDepth, uv).x * 2.0 - 1.0; return (uFar + uNear - ndc * (uFar - uNear)) / (2.0 * uNear * uFar); }',
  'bool room(float g) { return abs(g - 0.25) < 0.1; }',
  'bool hers(float g) { return g > 0.4; }',
  'bool pieces(float p, float q) { float i = floor(p * 255.0 + 0.5), j = floor(q * 255.0 + 0.5); return room(p) && room(q) && i != 64.0 && j != 64.0 && i != j; }',
  'float mark(vec4 c, float ic, float z, vec2 dir) {',
  '  vec2 o = dir * uRadius * uTexel;',
  '  vec4 a = texture2D(tNormal, vUv + o), b = texture2D(tNormal, vUv - o);',
  '  vec4 a2 = texture2D(tNormal, vUv + 2.0 * o), b2 = texture2D(tNormal, vUv - 2.0 * o);',
  '  float ia = inv(vUv + o), ib = inv(vUv - o);',
  '  float d = (2.0 * ic - ia - ib) * z * z;',
  '  float step_ = max(0.0, d);',
  '  float limit = 0.014 + 0.007 * z;',
  '  float e = smoothstep(limit, limit * 1.8, step_);',
  '  if (room(c.a)) e = min(e, smoothstep(limit, limit * 1.8, max(0.0, 2.0 * ic - inv(vUv + 2.0 * o) - inv(vUv - 2.0 * o)) * z * z));',
  '  float flush = 0.003 + 0.001 * z;',
  '  bool thin = pieces(c.a, a.a) && pieces(c.a, b.a);',
  '  if (!thin && ((pieces(c.a, a.a) && pieces(c.a, a2.a)) || (pieces(c.a, b.a) && pieces(c.a, b2.a)))) e = max(e, smoothstep(-flush, 0.0, d));',
  '  bool inside = hers(c.a) && hers(a.a) && hers(b.a);',
  '  if (inside) e *= uInner;',
  '  float tol = 0.004 * ic;',
  '  if (abs(a.a - c.a) > 0.1 && ic > ia - tol && (hers(c.a) || hers(a.a))) e = max(e, hers(c.a) && hers(a.a) ? uInner : 1.0);',
  '  if (abs(b.a - c.a) > 0.1 && ic > ib - tol && (hers(c.a) || hers(b.a))) e = max(e, hers(c.a) && hers(b.a) ? uInner : 1.0);',
  '  if (room(c.a) && room(a.a) && room(b.a)) {',
  '    vec3 na = a.xyz * 2.0 - 1.0, nb = b.xyz * 2.0 - 1.0, na2 = a2.xyz * 2.0 - 1.0, nb2 = b2.xyz * 2.0 - 1.0;',
  '    float near_ = 1.0 - dot(na, nb), far_ = 1.0 - dot(na2, nb2);',
  '    if (near_ > 0.1) near_ = max(near_, max(1.0 - dot(na, nb2), 1.0 - dot(na2, nb)));',
  '    if (room(a2.a) && room(b2.a)) e = max(e, smoothstep(0.5, 0.85, min(near_, far_)));',
  '  }',
  '  return e;',
  '}',
  'float outer(vec4 c, float ic, vec2 dir) {',
  '  vec2 o = dir * uOuter * uRadius * uTexel;',
  '  vec4 a = texture2D(tNormal, vUv + o), b = texture2D(tNormal, vUv - o);',
  '  float tol = 0.004 * ic, e = 0.0;',
  '  if (!hers(a.a) && ic > inv(vUv + o) - tol) e = 1.0;',
  '  if (!hers(b.a) && ic > inv(vUv - o) - tol) e = 1.0;',
  '  return e;',
  '}',
  'void main() {',
  '  vec4 c = texture2D(tNormal, vUv);',
  '  float ic = inv(vUv), z = 1.0 / ic;',
  '  float e = max(max(mark(c, ic, z, vec2(1.0, 0.0)), mark(c, ic, z, vec2(0.0, 1.0))), max(mark(c, ic, z, vec2(0.7071, 0.7071)), mark(c, ic, z, vec2(0.7071, -0.7071))));',
  '  if (uOuter > 1.0 && hers(c.a)) e = max(e, max(max(outer(c, ic, vec2(1.0, 0.0)), outer(c, ic, vec2(0.0, 1.0))), max(outer(c, ic, vec2(0.7071, 0.7071)), outer(c, ic, vec2(0.7071, -0.7071)))));',
  '  gl_FragColor = vec4(e, hers(c.a) ? 0.0 : 1.0, 0.0, 1.0);',
  '}',
].join('\n');
const DRAW = [
  'uniform sampler2D tEdge; uniform vec2 uTexel; uniform vec3 uTint; uniform float uGain;',
  'varying vec2 vUv;',
  'void main() {',
  '  float a = texture2D(tEdge, vUv).r * 0.36;',
  '  a += (texture2D(tEdge, vUv + uTexel * vec2(0.6, 0.6)).r + texture2D(tEdge, vUv + uTexel * vec2(-0.6, 0.6)).r',
  '      + texture2D(tEdge, vUv + uTexel * vec2(0.6, -0.6)).r + texture2D(tEdge, vUv + uTexel * vec2(-0.6, -0.6)).r) * 0.16;',
  '  float quiet = texture2D(tEdge, vUv).g;',
  '  a = clamp(a * uGain * mix(1.0, 0.5, quiet), 0.0, 1.0);',
  '  if (a < 0.004) discard;',
  '  gl_FragColor = vec4(mix(vec3(1.0), mix(uTint, vec3(0.62, 0.5, 0.44), quiet * 0.75), a), 1.0);',
  '}',
].join('\n');

export function createOutline(renderer) {
  const depth = new THREE.DepthTexture(4, 4);
  const buffer = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true, depthTexture: depth, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  const marks = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const edgeU = { tNormal: { value: buffer.texture }, tDepth: { value: depth }, uTexel: { value: new THREE.Vector2(1, 1) }, uRadius: { value: 1 }, uNear: { value: 0.05 }, uFar: { value: 40 }, uInner: { value: 1 }, uOuter: { value: 1 } };
  const drawU = { tEdge: { value: marks.texture }, uTexel: edgeU.uTexel, uTint: { value: new THREE.Vector3(0.6, 0.25, 0.35) }, uGain: { value: 2.1 } };
  const plane = new THREE.PlaneGeometry(2, 2);
  const edgePass = new THREE.Mesh(plane, new THREE.ShaderMaterial({ uniforms: edgeU, vertexShader: VERT, fragmentShader: EDGE, depthTest: false, depthWrite: false, toneMapped: false }));
  const drawPass = new THREE.Mesh(plane, new THREE.ShaderMaterial({ uniforms: drawU, vertexShader: VERT, fragmentShader: DRAW, depthTest: false, depthWrite: false, toneMapped: false, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
  Object.assign(drawPass.material, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilWriteMask: 0 });
  edgePass.frustumCulled = drawPass.frustumCulled = false;
  const edgeScene = new THREE.Scene(), drawScene = new THREE.Scene(), flat = new THREE.Camera();
  edgeScene.add(edgePass); drawScene.add(drawPass);
  const holder = new THREE.Group();
  holder.name = 'outline-mask';
  const followers = [], made_ = [];
  let fine = 1;
  const clear = new THREE.Color(), tint = new THREE.Color();
  const STEADY = 0.4, NEAREST = 0.5;
  const steady = new THREE.PerspectiveCamera(), qa = new THREE.Quaternion(), pa = new THREE.Vector3(), sa = new THREE.Vector3();
  let held = false;
  function maskCamera(camera) {
    if (!camera.isPerspectiveCamera) return camera;
    camera.matrixWorld.decompose(pa, qa, sa);
    const px = buffer.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / camera.zoom);
    const turned = 2 * Math.acos(Math.min(1, Math.abs(steady.quaternion.dot(qa)))) * px;
    const moved = steady.position.distanceTo(pa) / NEAREST * px;
    if (!held || turned > STEADY || moved > STEADY || steady.fov !== camera.fov || steady.zoom !== camera.zoom || steady.aspect !== camera.aspect
      || steady.near !== camera.near || steady.far !== camera.far) {
      steady.copy(camera, false);
      steady.position.copy(pa); steady.quaternion.copy(qa); steady.scale.set(1, 1, 1);
      steady.updateMatrixWorld(true);
      held = true;
    }
    steady.layers.set(MASK_LAYER);
    return steady;
  }
  const shown = (o) => { let p = o; for (; p; p = p.parent) { if (!p.visible) return false; if (p.isScene) return true; } return false; };

  return {
    room(model, moving = []) {
      model.updateMatrixWorld(true);
      const under = new Set();
      for (const part of moving) part?.traverse((o) => under.add(o));
      const pieces = [];
      model.traverse((o) => {
        if (!o.isMesh || o.isSkinnedMesh || o.layers.mask !== 1 || o.material?.transparent || o.material?.alphaTest > 0 || (RELIEF.test(o.name || '') && o.parent?.isMesh)) return;
        const moves = under.has(o);
        if (!moves && !o.visible) return;
        let hidden = false;
        for (let p = o.parent; p && p !== model.parent; p = p.parent) if (!p.visible && !under.has(p)) hidden = true;
        if (hidden && !moves) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const box = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
        const dims = box.getSize(new THREE.Vector3()), size = dims.length() / 2;
        const second = [dims.x, dims.y, dims.z].sort((p, q) => q - p)[1];
        const surface = SURFACE.findIndex((re) => re.test(o.name || ''));
        const own = o.geometry.boundingBox.getSize(new THREE.Vector3()), sc = new THREE.Vector3().setFromMatrixScale(o.matrixWorld);
        const sheet = Math.min(own.x * Math.abs(sc.x), own.y * Math.abs(sc.y), own.z * Math.abs(sc.z)) < SHEET;
        pieces.push({ o, moves, box: box.expandByScalar(0.01), small: size < SMALL || second < STRIP, surface, sheet });
      });
      const surfaceId = new Map();
      pieces.forEach((p, i) => {
        if (p.small) { p.id = NO_ID; return; }
        if (p.surface >= 0 && surfaceId.has(p.surface)) { p.id = surfaceId.get(p.surface); return; }
        const used = new Set();
        for (let j = 0; j < i; j++) if (!pieces[j].small && pieces[j].box.intersectsBox(p.box)) used.add(pieces[j].id);
        p.id = IDS.find((k) => !used.has(k)) ?? IDS[i % IDS.length];
        if (p.surface >= 0) surfaceId.set(p.surface, p.id);
      });
      const still = pieces.filter((p) => !p.moves);
      let nv = 0, ni = 0;
      for (const { o } of still) { const g = o.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
      if (nv) {
        const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), R = new Float32Array(nv), L = new Float32Array(nv), I = new Uint32Array(ni);
        const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
        let vo = 0, io = 0;
        for (const { o, id, sheet } of still) {
          if (sheet) L.fill(LIFT, vo, vo + o.geometry.attributes.position.count);
          const g = o.geometry;
          if (!g.attributes.normal) g.computeVertexNormals();
          const pos = g.attributes.position, nor = g.attributes.normal, m = o.matrixWorld;
          nm.getNormalMatrix(m);
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(m);
            n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
            const k = (vo + i) * 3;
            P[k] = v.x; P[k + 1] = v.y; P[k + 2] = v.z; N[k] = n.x; N[k + 1] = n.y; N[k + 2] = n.z;
            R[vo + i] = id / 255;
          }
          const flip = m.determinant() < 0, idx = g.index, count = idx ? idx.count : pos.count;
          for (let t = 0; t + 2 < count; t += 3) {
            const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
            I[io++] = vo + a; I[io++] = vo + (flip ? c : b); I[io++] = vo + (flip ? b : c);
          }
          vo += pos.count;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
        geo.setAttribute('rid', new THREE.BufferAttribute(R, 1));
        geo.setAttribute('lift', new THREE.BufferAttribute(L, 1));
        geo.setIndex(new THREE.BufferAttribute(I, 1));
        const mat = new THREE.ShaderMaterial({ vertexShader: ROOM_VERT, fragmentShader: ROOM_FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
        mesh.layers.set(MASK_LAYER);
        holder.add(mesh);
        made_.push(geo, mat);
      }
      for (const { o, id } of pieces.filter((p) => p.moves)) {
        const twin = new THREE.Mesh(o.geometry, groupMaterial('room', id));
        if (o.morphTargetInfluences) { twin.morphTargetInfluences = o.morphTargetInfluences; twin.morphTargetDictionary = o.morphTargetDictionary; }
        twin.matrixAutoUpdate = false;
        twin.layers.set(MASK_LAYER);
        holder.add(twin);
        followers.push([twin, o]);
      }
    },
    setSize(w, h, scale = 1) {
      fine = Math.min(2, Math.max(1, scale));
      w = Math.max(1, Math.round(w * fine)); h = Math.max(1, Math.round(h * fine));
      buffer.setSize(w, h); marks.setSize(w, h);
      edgeU.uTexel.value.set(1 / w, 1 / h);
    },
    render(scene, camera, width, color, inner = 1, outer = 1) {
      if (holder.parent !== scene) scene.add(holder);
      for (const [twin, o] of followers) {
        twin.visible = shown(o);
        if (twin.visible) { twin.matrix.copy(o.matrixWorld); twin.matrixWorld.copy(o.matrixWorld); }
      }
      const background = scene.background, auto = renderer.autoClear, alpha = renderer.getClearAlpha(), tone = renderer.toneMapping;
      renderer.getClearColor(clear);
      const view = maskCamera(camera), layers = view.layers.mask;
      if (view === camera) camera.layers.set(MASK_LAYER);
      scene.background = null;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(buffer);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, view);
      if (view === camera) camera.layers.mask = layers;
      scene.background = background;
      edgeU.uRadius.value = Math.max(1, width * fine);
      edgeU.uNear.value = camera.near; edgeU.uFar.value = camera.far; edgeU.uInner.value = inner; edgeU.uOuter.value = outer;
      renderer.setRenderTarget(marks);
      renderer.clear();
      renderer.render(edgeScene, flat);
      renderer.setRenderTarget(null);
      renderer.setClearColor(clear, alpha);
      renderer.toneMapping = tone;
      tint.set(color);
      const c = tint.convertLinearToSRGB();
      drawU.uTint.value.set(Math.min(1, c.r * 1.45), Math.min(1, c.g * 1.45), Math.min(1, c.b * 1.45));
      renderer.autoClear = false;
      renderer.render(drawScene, flat);
      renderer.autoClear = auto;
    },
    dispose() {
      holder.removeFromParent(); holder.clear();
      for (const x of made_) x.dispose();
      followers.length = 0; made_.length = 0;
      buffer.dispose(); marks.dispose(); depth.dispose(); plane.dispose(); edgePass.material.dispose(); drawPass.material.dispose();
    },
  };
}
