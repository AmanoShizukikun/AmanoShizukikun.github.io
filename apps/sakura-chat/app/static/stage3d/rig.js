import * as THREE from '/apps/sakura-chat/app/stage/vendor/three/three.module.js';
import { prepareInk, inkMaterial, markHer } from './ink.js';

const CHILD = {
  clavicle_l: 'upperarm_l', clavicle_r: 'upperarm_r', upperarm_l: 'lowerarm_l', upperarm_r: 'lowerarm_r',
  lowerarm_l: 'hand_l', lowerarm_r: 'hand_r', hand_l: 'middle_01_l', hand_r: 'middle_01_r',
  thigh_l: 'calf_l', thigh_r: 'calf_r', calf_l: 'foot_l', calf_r: 'foot_r', foot_l: 'ball_l', foot_r: 'ball_r',
  spine_01: 'spine_02', spine_02: 'spine_03', spine_03: 'neck_01', neck_01: 'head',
};
for (let i = 1; i < 8; i++) CHILD[`tail_0${i}`] = `tail_0${i + 1}`;
const FACES = {
  calm: { relaxed_mouth: 0.15 },
  smile: { happy_mouth: 0.6, happy_eye: 0.2 },
  joy: { happy: 0.85 },
  bliss: { blink_smile: 1, happy_mouth: 0.7 },
  focus: { relaxed_eye: 0.25, brow_relaxed: 0.2 },
  sad: { sad: 0.75 },
  sleepy: { blink: 0.45, relaxed_mouth: 0.3 },
  sleep: { blink: 1, relaxed_mouth: 0.3 },
  surprised: { surprised_mouth: 0.8 },
};
const VISEMES = ['aa', 'ih', 'ou', 'ee', 'oh'];
const FINGER = /^(index|middle|ring|pinky)_0[123]_([lr])$/;
const HAND_BONE = /^(index|middle|ring|pinky|thumb)_0[123]_([lr])$/;
const CURL_SIGN = { l: 1, r: -1 };
const REST_CURL = { l: 0.32, r: 0.32 };
const FACE_PART = /Skin|Lash|Brow|Iris|Lid|Teeth|Tongue|Eye/i;

export const MODEL = {
  boneAliases: {},
  restAim: {
    spine_01: [0, 0.999, 0.05], spine_02: [0, 1, 0], spine_03: [0, 0.97, -0.243], neck_01: [0, 0.958, 0.287],
  },
  helperPairs: [['shoulder_mid', 'upperarm'], ['elbow_mid', 'lowerarm'], ['wrist_mid', 'hand'], ['hip_mid', 'thigh'], ['knee_mid', 'calf']],
  tail: {
    bone: /^tail_(\d+)$/,
    k: [0.45, 0.35, 0.28, 0.22, 0.18, 0.15, 0.13, 0.12], c: [0.3, 0.26, 0.22, 0.2, 0.18, 0.16, 0.15, 0.14],
    skirt: [0.14, 0.04, 0.09], thigh: 0.085, calf: 0.06, moods: false,
  },
  skirtBone: /^skirt_\d+_01$/,
  hair: /^(Hair|FoxEar|Fox_?Tail|Tail|Ahoge|Bangs?)(_|$)/i,
  facePart: FACE_PART,
  brows: { mesh: /^Brow_[LR]/, overHair: false },
  blink: 'blink', visemes: VISEMES, faces: FACES, twitch: null,
};
const BONE_ALIASES = (() => {
  const a = {}, add = (keys, v) => { for (const k of keys) a[k] = v; };
  const mix = (k) => [k, `mixamorig:${k}`, `mixamorig${k}`];
  for (const [k, v] of Object.entries({ Hips: 'pelvis', Spine: 'spine_01', Spine1: 'spine_02', Spine2: 'spine_03', Neck: 'neck_01', Head: 'head' })) add(mix(k), v);
  for (const [k, v] of Object.entries({ Hips: 'pelvis', Spine: 'spine_01', Chest: 'spine_02', UpperChest: 'spine_03', Neck: 'neck_01', Head: 'head' })) add([`J_Bip_C_${k}`], v);
  const limbM = { Shoulder: 'clavicle', Arm: 'upperarm', ForeArm: 'lowerarm', Hand: 'hand', UpLeg: 'thigh', Leg: 'calf', Foot: 'foot', ToeBase: 'ball' };
  const limbV = { Shoulder: 'clavicle', UpperArm: 'upperarm', LowerArm: 'lowerarm', Hand: 'hand', UpperLeg: 'thigh', LowerLeg: 'calf', Foot: 'foot', ToeBase: 'ball' };
  for (const [S, s] of [['Left', 'l'], ['Right', 'r']]) {
    for (const [k, v] of Object.entries(limbM)) add(mix(S + k), `${v}_${s}`);
    for (const [k, v] of Object.entries(limbV)) add([`J_Bip_${S[0]}_${k}`], `${v}_${s}`);
    for (let i = 1; i <= 3; i++) {
      for (const [F, f] of [['Thumb', 'thumb'], ['Index', 'index'], ['Middle', 'middle'], ['Ring', 'ring'], ['Pinky', 'pinky']]) add(mix(`${S}Hand${F}${i}`), `${f}_0${i}_${s}`);
      for (const [F, f] of [['Thumb', 'thumb'], ['Index', 'index'], ['Middle', 'middle'], ['Ring', 'ring'], ['Little', 'pinky']]) add([`J_Bip_${S[0]}_${F}${i}`], `${f}_0${i}_${s}`);
    }
  }
  return a;
})();

export function createRig(gltfScene, overrides = {}) {
  const M = { ...MODEL, ...overrides, tail: { ...MODEL.tail, ...overrides.tail }, brows: { ...MODEL.brows, ...overrides.brows } };
  const FACE = M.faces, MOUTH = M.visemes, BLINK = M.blink;
  {
    const alias = { ...BONE_ALIASES, ...M.boneAliases }, taken = new Set();
    gltfScene.traverse((o) => { if (o.isBone) taken.add(o.name); });
    gltfScene.traverse((o) => { const to = o.isBone && alias[o.name]; if (to && !taken.has(to)) { o.name = to; taken.add(to); } });
  }
  const root = new THREE.Group(), pivot = new THREE.Group(), offset = new THREE.Group();
  root.add(pivot); pivot.add(offset); offset.add(gltfScene);
  root.updateMatrixWorld(true);

  const bones = [], byName = {};
  gltfScene.traverse((o) => { if (o.isBone && !byName[o.name]) { bones.push(o); byName[o.name] = o; } });
  const restL = new Map(), restWQ = new Map(), constQ = new Map();
  const offsetInv = new THREE.Quaternion();
  const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion());
  offsetInv.copy(wq(offset)).invert();
  for (const b of bones) {
    restL.set(b, b.quaternion.clone());
    restWQ.set(b, offsetInv.clone().multiply(wq(b)));
    if (!b.parent.isBone) constQ.set(b, offsetInv.clone().multiply(wq(b.parent)));
  }
  const helpers = [];
  for (const s of ['l', 'r']) for (const [h, c] of M.helperPairs) {
    const hb = byName[`${h}_${s}`], cb = byName[`${c}_${s}`];
    if (hb && cb) helpers.push({ h: hb, c: cb, rest: restL.get(cb).clone() });
  }
  const driveHelpers = () => { for (const x of helpers) x.h.quaternion.slerpQuaternions(x.rest, x.c.quaternion, 0.5); };
  const dirLocal = new Map();
  for (const [name, child] of Object.entries(CHILD)) if (byName[name] && byName[child]) dirLocal.set(byName[name], byName[child].position.clone().normalize());
  const pelvis = byName.pelvis || bones[0];
  const restPelvis = offset.worldToLocal(pelvis.getWorldPosition(new THREE.Vector3()));
  pivot.position.copy(restPelvis);
  offset.position.copy(restPelvis).negate();
  const tl = byName.thigh_l, tr = byName.thigh_r;
  if (tl && tr) {
    const left = offset.worldToLocal(tl.getWorldPosition(new THREE.Vector3())).sub(offset.worldToLocal(tr.getWorldPosition(new THREE.Vector3())));
    left.y = 0;
    const fwd = new THREE.Vector3().crossVectors(left.normalize(), new THREE.Vector3(0, 1, 0));
    const turn = Math.atan2(fwd.x, fwd.z);
    if (Math.abs(turn) > 0.01) {
      gltfScene.rotation.y = -turn;
      root.updateMatrixWorld(true);
      for (const b of bones) { restWQ.set(b, offsetInv.clone().multiply(wq(b))); if (!b.parent.isBone) constQ.set(b, offsetInv.clone().multiply(wq(b.parent))); }
      restPelvis.copy(offset.worldToLocal(pelvis.getWorldPosition(new THREE.Vector3())));
      pivot.position.copy(restPelvis);
      offset.position.copy(restPelvis).negate();
    }
  }
  root.updateMatrixWorld(true);
  const restHeight = (() => { const b = new THREE.Box3().setFromObject(gltfScene); return b.max.y - b.min.y; })();
  const skirt = bones.filter((b) => M.skirtBone.test(b.name)).map((b) => {
    const p = offset.worldToLocal(b.getWorldPosition(new THREE.Vector3())).sub(restPelvis);
    return { b, front: Math.max(0, p.z / Math.hypot(p.x, p.z || 1e-6)), side: p.x / Math.hypot(p.x, p.z || 1e-6) };
  });

  const thighs = ['l', 'r'].map((s) => ({ t: byName[`thigh_${s}`], c: byName[`calf_${s}`] })).filter((g) => g.t && g.c);
  const thighDir = (g, out) => {
    const a = pelvis.worldToLocal(g.t.getWorldPosition(new THREE.Vector3())), b = pelvis.worldToLocal(g.c.getWorldPosition(new THREE.Vector3()));
    return out.subVectors(b, a).normalize();
  };
  for (const g of thighs) g.rest = thighDir(g, new THREE.Vector3());
  const thighNow = new THREE.Vector3();
  const thighLift = () => thighs.reduce((m, g) => Math.max(m, thighDir(g, thighNow).angleTo(g.rest)), 0) / (Math.PI / 2);

  const knuckle = {};
  for (const side of ['l', 'r']) {
    const hand = byName[`hand_${side}`], a = byName[`index_01_${side}`], b = byName[`pinky_01_${side}`];
    if (!hand || !a || !b) continue;
    const pa = hand.worldToLocal(a.getWorldPosition(new THREE.Vector3())), pb = hand.worldToLocal(b.getWorldPosition(new THREE.Vector3()));
    knuckle[side] = { hand, axis: pb.sub(pa).normalize() };
  }
  const handDir = new Map();
  for (const side of ['l', 'r']) {
    const hand = byName[`hand_${side}`];
    if (!hand) continue;
    for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb']) {
      const b1 = byName[`${f}_01_${side}`], b2 = byName[`${f}_02_${side}`];
      if (!b1 || !b2) continue;
      const d = hand.worldToLocal(b2.getWorldPosition(new THREE.Vector3())).sub(hand.worldToLocal(b1.getWorldPosition(new THREE.Vector3()))).normalize();
      const tuck = f === 'thumb' ? new THREE.Vector3(0.22, 0.95, 0.22 * Math.sign(d.z || 1)).normalize() : null;
      handDir.set(b1, { hand, side, d, tuck, thumb: f === 'thumb' });
    }
  }

  const handNow = { l: null, r: null };

  const L = new Map(bones.map((b) => [b, new THREE.Quaternion()])), W = new Map(bones.map((b) => [b, new THREE.Quaternion()]));
  const tq = new THREE.Quaternion(), tq2 = new THREE.Quaternion(), tq3 = new THREE.Quaternion(), tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), ax = new THREE.Vector3();
  function solve(spec, out) {
    const aim = spec.aim || {}, rot = spec.rot || {}, curl = spec.curl || REST_CURL, together = spec.together || {}, thumb = spec.thumb || {};
    for (const b of bones) {
      const Wp = b.parent.isBone ? W.get(b.parent) : constQ.get(b);
      const l = out.get(b).copy(restL.get(b));
      const w = W.get(b).copy(Wp).multiply(l);
      const want = aim[b.name] || M.restAim[b.name];
      if (want && dirLocal.has(b)) {
        tv.copy(dirLocal.get(b)).applyQuaternion(w);
        tv2.set(want[0], want[1], want[2]).normalize();
        tq.setFromUnitVectors(tv, tv2);
        w.premultiply(tq);
      }
      const r = rot[b.name];
      if (r) for (const [x, y, z, a] of (Array.isArray(r[0]) ? r : [r])) { tq.setFromAxisAngle(ax.set(x, y, z).normalize(), a); w.premultiply(tq); }
      const hd = handDir.get(b);
      let k = hd ? (hd.thumb ? thumb[hd.side] : together[hd.side]) || 0 : 0;
      if (hd?.thumb && handNow[hd.side]?.h.thumb != null) k += (handNow[hd.side].h.thumb - k) * handNow[hd.side].k;
      if (k) {
        tv.copy(hd.d);
        if (hd.thumb) tv2.copy(hd.d).lerp(hd.tuck, Math.min(1, k)).normalize();
        else tv2.set(hd.d.x * (1 - Math.min(1, k)), hd.d.y, hd.d.z).normalize();
        tq.setFromUnitVectors(tv, tv2);
        const Wh = W.get(hd.hand);
        w.premultiply(tq3.copy(Wh).multiply(tq).multiply(tq2.copy(Wh).invert()));
      }
      const fm = FINGER.exec(b.name), kn = fm && knuckle[fm[2]];
      let ca = 0;
      if (kn) {
        const c = curl[fm[2]] || 0, hn = handNow[fm[2]];
        ca = typeof c === 'object' ? c[fm[1]] || 0 : c;
        if (hn) ca += ((hn.h.curl?.[fm[1]] ?? ca) - ca) * hn.k;
      }
      if (kn && ca) {
        ax.copy(kn.axis).applyQuaternion(W.get(kn.hand));
        tq.setFromAxisAngle(ax, ca * CURL_SIGN[fm[2]] * (b.name.includes('_03_') ? 0.7 : 1));
        w.premultiply(tq);
      }
      if (want || r || k || (kn && ca)) l.copy(tq2.copy(Wp).invert().multiply(w));
      if (layers.length && clipLocal(b, l)) w.copy(Wp).multiply(l);
    }
    if (spec.look) lookTurn(spec.look, out);
  }

  const clips = new Map(), masks = new Map();
  const restPelvisLocal = pelvis.position.clone();
  const upInParent = (() => {
    const q = pelvis.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    return new THREE.Vector3(0, 1, 0).applyQuaternion(q).normalize();
  })();
  function addClip(name, clip) {
    const tracks = [];
    for (const tr of clip.tracks) {
      const [bone, prop] = tr.name.split('.');
      const b = byName[bone];
      if (!b || (prop !== 'quaternion' && prop !== 'position')) continue;
      if (prop === 'position' && b !== pelvis) continue;
      tracks.push({ b, prop, times: tr.times, values: tr.values, n: prop === 'quaternion' ? 4 : 3 });
    }
    clips.set(name, { name, duration: clip.duration, tracks });
  }
  const layers = [];
  function playClip(name, o = {}) {
    const fade = o.fade ?? 0.4;
    for (const l of layers) { l.want = 0; l.fade = fade; }
    const c = name && clips.get(name);
    if (!c) return null;
    const from = o.from ?? 0, to = Math.min(o.to ?? c.duration, c.duration);
    const mask = typeof o.mask === 'string' ? masks.get(o.mask) || null : o.mask || null;
    const l = { c, t: from, w: 0, want: o.weight ?? 1, fade, loop: o.loop ?? true, rate: o.rate ?? 1, mask, rootY: o.rootY ?? true, rootXZ: !!o.rootXZ,
      from, to, seam: o.seam || 0, weight: o.weight ?? 1, hold: !!o.hold, plant: o.plant ?? true, skirt: !!o.skirt, hand: o.hand || null };
    layers.push(l);
    return l;
  }
  const cq = new THREE.Quaternion(), cq2 = new THREE.Quaternion(), cqOut = new THREE.Quaternion(), cv = new THREE.Vector3();
  function sample(tr, t, out) {
    const times = tr.times, n = tr.n, v = tr.values, last = times.length - 1;
    let i = 0;
    if (t <= times[0]) i = 0; else if (t >= times[last]) i = last; else { let lo = 0, hi = last; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (times[m] <= t) lo = m; else hi = m; } i = lo; }
    const j = Math.min(i + 1, last), k = j > i ? (t - times[i]) / (times[j] - times[i]) : 0;
    if (n === 4) { cq.fromArray(v, i * 4); cq2.fromArray(v, j * 4); return out.slerpQuaternions(cq, cq2, Math.min(1, Math.max(0, k))); }
    return out.set(v[i * 3] + (v[j * 3] - v[i * 3]) * k, v[i * 3 + 1] + (v[j * 3 + 1] - v[i * 3 + 1]) * k, v[i * 3 + 2] + (v[j * 3 + 2] - v[i * 3 + 2]) * k);
  }
  let pelvisLift = 0;
  const pelvisShift = new THREE.Vector3();
  const trackOf = new Map();
  function clipLocal(b, l) {
    let any = false;
    for (const lay of layers) {
      const w = lay.w * lay.w * (3 - 2 * lay.w);
      if (w <= 0) continue;
      const m = lay.mask ? lay.mask[b.name] || 0 : 1;
      if (!m) continue;
      const hb = lay.hand && HAND_BONE.exec(b.name);
      if (hb && lay.hand[hb[2]]) continue;
      let tracks = trackOf.get(lay.c);
      if (!tracks) { tracks = new Map(lay.c.tracks.filter((tr) => tr.prop === 'quaternion').map((tr) => [tr.b, tr])); trackOf.set(lay.c, tracks); }
      const tr = tracks.get(b);
      if (!tr) continue;
      l.slerp(sample(tr, lay.t, cqOut), w * m);
      any = true;
    }
    return any;
  }
  function advanceClips(dt) {
    pelvisLift = 0; pelvisShift.set(0, 0, 0);
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      l.w += Math.sign(l.want - l.w) * Math.min(Math.abs(l.want - l.w), dt / Math.max(0.05, l.fade));
      if (l.w <= 0 && l.want === 0) { layers.splice(i, 1); continue; }
      l.t += dt * l.rate;
      if (l.loop && l.seam && l.want > 0 && !l.next && l.t >= l.to - l.seam * l.rate) {
        l.next = { ...l, t: l.from, w: 0, want: l.weight, fade: l.seam, next: null };
        l.want = 0; l.fade = l.seam;
        layers.push(l.next);
      }
      if (l.t > l.to) { if (l.loop && !l.seam) l.t = l.from + ((l.t - l.from) % (l.to - l.from)); else { l.t = l.to; if (l.want > 0 && !l.hold) { l.want = 0; } } }
    }
    for (const l of layers) {
      const w = l.w * l.w * (3 - 2 * l.w);
      if (w <= 0 || (!l.rootY && !l.rootXZ)) continue;
      for (const tr of l.c.tracks) {
        if (tr.prop !== 'position') continue;
        const m = l.mask ? l.mask[tr.b.name] || 0 : 1;
        if (!m) continue;
        const up = sample(tr, l.t, cv).sub(restPelvisLocal).dot(upInParent);
        if (l.rootY) pelvisLift += up * w * m;
        if (l.rootXZ) pelvisShift.addScaledVector(cv.addScaledVector(upInParent, -up), w * m);
      }
    }
    handNow.l = handNow.r = null;
    for (const l of layers) {
      if (!l.hand) continue;
      const w = l.w * l.w * (3 - 2 * l.w);
      for (const side of ['l', 'r']) {
        const h = l.hand[side];
        if (!h || w <= 0) continue;
        const e = Math.max(0.05, h.ease ?? 0.25), from = h.from ?? 0, to = h.to ?? l.c.duration;
        const k = w * Math.max(0, Math.min(1, (l.t - from) / e, (to - l.t) / e));
        if (k > (handNow[side]?.k || 0)) handNow[side] = { h, k };
      }
    }
  }

  let poseFn = () => ({}), poseT = 0, blendK = 1, blendDur = 0.4;
  const target = new Map(bones.map((b) => [b, new THREE.Quaternion()])), from = new Map(bones.map((b) => [b, new THREE.Quaternion()]));
  const pv = { pos: new THREE.Vector3().copy(restPelvis), q: new THREE.Quaternion() }, pvFrom = { pos: new THREE.Vector3(), q: new THREE.Quaternion() };
  function setPose(fn, blend = 0.45) {
    for (const b of bones) from.get(b).copy(b.quaternion);
    pvFrom.pos.copy(pivot.position); pvFrom.q.copy(pivot.quaternion);
    poseFn = fn; poseT = 0; blendK = blend > 0 ? 0 : 1; blendDur = blend;
  }

  const legs = ['l', 'r'].map((s) => ({ thigh: byName[`thigh_${s}`], calf: byName[`calf_${s}`], foot: byName[`foot_${s}`], ball: byName[`ball_${s}`] }))
    .filter((g) => g.thigh && g.calf && g.foot && g.ball);
  for (const g of legs) {
    const a = root.worldToLocal(g.foot.getWorldPosition(new THREE.Vector3())), b = root.worldToLocal(g.ball.getWorldPosition(new THREE.Vector3()));
    g.restY = a.y; g.restDir = b.sub(a).normalize();
  }
  let floorY = null, plantK = 0;
  const pH = new THREE.Vector3(), pK = new THREE.Vector3(), pA = new THREE.Vector3(), pB = new THREE.Vector3(), pT = new THREE.Vector3(),
    pU = new THREE.Vector3(), pP = new THREE.Vector3(), pN = new THREE.Vector3(), pS = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const qa = new THREE.Quaternion(), qP = new THREE.Quaternion(), qPi = new THREE.Quaternion(), qRoot = new THREE.Quaternion();
  function turnBone(b, from, to) {
    if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return;
    qa.setFromUnitVectors(from.normalize(), to.normalize());
    b.parent.getWorldQuaternion(qP); qPi.copy(qP).invert();
    b.quaternion.premultiply(qP).premultiply(qa).premultiply(qPi);
    b.updateMatrixWorld(true);
  }
  function plantFeet(dt, want) {
    plantK += ((want && floorY != null ? 1 : 0) - plantK) * (dt > 0 ? 1 - Math.exp(-dt * 6) : 1);
    if (plantK < 0.01 || floorY == null || !legs.length) return;
    root.updateMatrixWorld(true);
    root.getWorldQuaternion(qRoot);
    root.getWorldScale(pS);
    for (const g of legs) {
      const keep = [g.thigh.quaternion.clone(), g.calf.quaternion.clone(), g.foot.quaternion.clone()];
      g.thigh.getWorldPosition(pH); g.calf.getWorldPosition(pK); g.foot.getWorldPosition(pA);
      const Lt = pH.distanceTo(pK), Lc = pK.distanceTo(pA);
      pT.set(pA.x, floorY + g.restY * pS.y, pA.z);
      pU.subVectors(pT, pH);
      const d = Math.min((Lt + Lc) * 0.999, Math.max(Math.abs(Lt - Lc) + 1e-4, pU.length()));
      pU.setLength(d); pT.copy(pH).add(pU); pU.normalize();
      pP.subVectors(pK, pH); pP.addScaledVector(pU, -pP.dot(pU));
      if (pP.lengthSq() < 1e-8) pP.set(0, 0, 1).applyQuaternion(qRoot).addScaledVector(pU, -pU.z);
      pP.normalize();
      const a = (Lt * Lt - Lc * Lc + d * d) / (2 * d), h = Math.sqrt(Math.max(0, Lt * Lt - a * a));
      pN.copy(pH).addScaledVector(pU, a).addScaledVector(pP, h);
      turnBone(g.thigh, v1.subVectors(pK, pH), v2.subVectors(pN, pH));
      g.calf.getWorldPosition(pK); g.foot.getWorldPosition(pA);
      turnBone(g.calf, v1.subVectors(pA, pK), v2.subVectors(pT, pK));
      g.foot.getWorldPosition(pA); g.ball.getWorldPosition(pB);
      turnBone(g.foot, v1.subVectors(pB, pA), v2.copy(g.restDir).applyQuaternion(qRoot));
      if (plantK < 0.999) {
        g.thigh.quaternion.slerpQuaternions(keep[0], g.thigh.quaternion.clone(), plantK);
        g.calf.quaternion.slerpQuaternions(keep[1], g.calf.quaternion.clone(), plantK);
        g.foot.quaternion.slerpQuaternions(keep[2], g.foot.quaternion.clone(), plantK);
        g.thigh.updateMatrixWorld(true);
      }
    }
  }

  const springBones = new Set(), springChains = [], springCols = [];
  {
    const S = M.springs || {}, cols = (S.colliders || []).map((c) => c.node && ({
      node: c.node, r: c.radius, off: new THREE.Vector3().fromArray(c.offset || [0, 0, 0]), tailOff: c.tail ? new THREE.Vector3().fromArray(c.tail) : null,
      p: new THREE.Vector3(), q: new THREE.Vector3(),
    }));
    springCols.push(...cols.filter(Boolean));
    for (const sp of S.springs || []) {
      const js = sp.joints.filter((j) => j.bone && j.bone.isBone !== false);
      const chain = [];
      for (let i = 0; i + 1 < js.length; i++) {
        const j = js[i], child = js[i + 1].bone;
        if (child.parent !== j.bone) break;
        const axis = child.position.clone(), len = axis.length();
        if (len < 1e-5) continue;
        chain.push({
          b: j.bone, axis: axis.normalize(), len, stiff: j.stiffness ?? 1, drag: j.dragForce ?? 0.4, grav: j.gravityPower ?? 0,
          gdir: new THREE.Vector3().fromArray(j.gravityDir || [0, -1, 0]), hit: j.hitRadius ?? 0,
          cols: (sp.colliders || []).map((k) => cols[k]).filter(Boolean),
          rest: new THREE.Quaternion(), cur: new THREE.Vector3(), prev: new THREE.Vector3(), lenW: len,
        });
        springBones.add(j.bone);
      }
      if (chain.length) springChains.push(chain);
    }
  }
  const tailOnSprings = bones.some((b) => M.tail.bone.test(b.name) && springBones.has(b));
  let springReady = false, springAcc = 0;
  const pc1 = new THREE.Vector3(), pc2 = new THREE.Vector3(), pc3 = new THREE.Vector3(),
    vW = new THREE.Vector3(), vN = new THREE.Vector3(), vT = new THREE.Vector3(), spQ = new THREE.Quaternion(), spQ2 = new THREE.Quaternion(),
    spLast = new THREE.Vector3(), spRoot = new THREE.Vector3();
  function pushOutOf(c, p, hit) {
    if (c.tailOff) {
      pc3.subVectors(c.q, c.p);
      const t = THREE.MathUtils.clamp(pc2.subVectors(p, c.p).dot(pc3) / Math.max(1e-9, pc3.lengthSq()), 0, 1);
      pc2.copy(c.p).addScaledVector(pc3, t);
    } else pc2.copy(c.p);
    pc1.subVectors(p, pc2);
    const d = pc1.length(), r = c.r + hit;
    if (d < r && d > 1e-6) p.addScaledVector(pc1, (r - d) / d);
  }
  const SPRING_H = 1 / 60;
  function moveSprings(dt) {
    if (!springChains.length || dt <= 0) return;
    root.updateMatrixWorld(true);
    for (const ch of springChains) for (const j of ch) j.rest.copy(j.b.quaternion);
    root.getWorldPosition(spRoot);
    const jumped = springReady && spRoot.distanceTo(spLast) > 0.3;
    spLast.copy(spRoot);
    if (!springReady || jumped) {
      for (const ch of springChains) for (const j of ch) {
        j.b.getWorldPosition(vW);
        j.cur.copy(j.axis).multiplyScalar(j.len).applyMatrix4(j.b.matrixWorld);
        j.prev.copy(j.cur);
        j.lenW = vW.distanceTo(j.cur);
      }
      springReady = true; springAcc = 0;
    }
    springAcc = Math.min(springAcc + dt, 3 * SPRING_H);
    const steps = Math.floor(springAcc / SPRING_H + 1e-6);
    springAcc -= steps * SPRING_H;
    for (let s = 0; s < Math.max(1, steps); s++) {
      const advance = steps > 0;
      for (const c of springCols) {
        c.node.updateWorldMatrix(true, false);
        c.p.copy(c.off).applyMatrix4(c.node.matrixWorld);
        if (c.tailOff) c.q.copy(c.tailOff).applyMatrix4(c.node.matrixWorld);
      }
      for (const ch of springChains) for (const j of ch) {
        const b = j.b;
        b.quaternion.copy(j.rest);
        b.updateMatrixWorld(true);
        b.getWorldPosition(vW);
        b.parent.getWorldQuaternion(spQ).multiply(j.rest);
        vN.copy(j.cur);
        if (advance) {
          vN.addScaledVector(vT.subVectors(j.cur, j.prev), 1 - j.drag)
            .addScaledVector(vT.copy(j.axis).applyQuaternion(spQ), j.stiff * SPRING_H)
            .addScaledVector(j.gdir, j.grav * SPRING_H);
        }
        vN.sub(vW).setLength(j.lenW).add(vW);
        for (const c of j.cols) pushOutOf(c, vN, j.hit);
        if (tailFloor != null && vN.y < tailFloor + j.hit) vN.y = tailFloor + j.hit;
        vN.sub(vW).setLength(j.lenW).add(vW);
        if (advance) j.prev.copy(j.cur);
        j.cur.copy(vN);
        vT.subVectors(vN, vW).applyQuaternion(spQ2.copy(spQ).invert()).normalize();
        b.quaternion.copy(j.rest).multiply(spQ2.setFromUnitVectors(j.axis, vT));
        b.updateMatrixWorld(true);
      }
    }
  }

  const hairRoots = bones.filter((b) => /^hair_(back|front)_.+_01$/.test(b.name) && !springBones.has(b));
  const hang = new THREE.Quaternion(), hq = new THREE.Quaternion(), hq2 = new THREE.Quaternion(), hq3 = new THREE.Quaternion();
  function bodyQ(b, out) {
    out.identity();
    let o = b;
    while (o && o.isBone) { out.premultiply(o.quaternion); if (!o.parent.isBone) { out.premultiply(constQ.get(o)); break; } o = o.parent; }
    return out.premultiply(pivot.quaternion);
  }
  function hangHair(dt) {
    if (!head || !hairRoots.length) return;
    const delta = bodyQ(head, hq).multiply(hq2.copy(restWQ.get(head)).invert());
    const twist = hq2.set(0, delta.y, 0, delta.w);
    if (twist.lengthSq() < 1e-8) twist.identity(); else twist.normalize();
    const swing = delta.multiply(twist.invert());
    const angle = 2 * Math.acos(Math.min(1, Math.abs(swing.w)));
    const f = angle < 0.7 ? 1 : Math.max(0, 1 - (angle - 0.7) / 0.6);
    hq3.identity().slerp(swing.invert(), f * 0.92);
    hang.slerp(hq3, dt > 0 ? 1 - Math.exp(-dt * 7) : 1);
    for (const b of hairRoots) {
      const P = bodyQ(b.parent, hq);
      b.quaternion.copy(hq2.copy(P).invert()).multiply(hang).multiply(P).multiply(restL.get(b));
    }
  }

  const hairChains = [];
  for (const r of bones.filter((b) => /^hair_back_.+_01$/.test(b.name))) {
    const chain = [r];
    for (let b = r, next; (next = b.children.find((c) => c.isBone && /^hair_back_/.test(c.name))); b = next) chain.push(next);
    hairChains.push(chain);
  }
  let obstacle = null;
  const oInv = new THREE.Matrix4(), oa = new THREE.Vector3(), ob = new THREE.Vector3(), la = new THREE.Vector3(), lb = new THREE.Vector3(),
    lt = new THREE.Vector3(), lp = new THREE.Vector3(), oq = new THREE.Quaternion(), oP = new THREE.Quaternion(), oPi = new THREE.Quaternion();
  const MARGIN = 0.065, SIDE = 0.08, STEP = Math.PI / 90;
  function clearHair() {
    const m = obstacle;
    if (!m?.geometry || !m.visible || !hairChains.length) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const box = m.geometry.boundingBox;
    m.updateWorldMatrix(true, false);
    oInv.copy(m.matrixWorld).invert();
    const body = byName.spine_03 || byName.spine_02 || byName.head;
    const sgn = body && body.getWorldPosition(oa).applyMatrix4(oInv).z > (box.min.z + box.max.z) / 2 ? -1 : 1;
    const zLo = sgn > 0 ? box.min.z : -box.max.z, zHi = sgn > 0 ? box.max.z : -box.min.z;
    const inside = (p, g) => p.x > box.min.x - SIDE * g && p.x < box.max.x + SIDE * g && p.y > box.min.y - MARGIN * g && p.y < box.max.y + MARGIN * g
      && p.z > zLo - MARGIN * g && p.z < zHi + MARGIN * g;
    const local = (w, out) => { out.copy(w).applyMatrix4(oInv); out.z *= sgn; return out; };
    for (const chain of hairChains) {
      for (let i = 0; i + 1 < chain.length; i++) {
        const b = chain[i], c = chain[i + 1];
        b.getWorldPosition(oa); c.getWorldPosition(ob);
        local(oa, la); local(ob, lb);
        if (!inside(lb, 1)) continue;
        const dx = lb.x - la.x, r = Math.sqrt(Math.max(1e-8, la.distanceToSquared(lb) - dx * dx));
        const a0 = Math.atan2(lb.z - la.z, lb.y - la.y);
        let found = false;
        const order = Math.cos(a0) < 0 ? [-1, 1] : [1, -1];
        for (let k = 1; k <= 90 && !found; k++) {
          for (const sign of order) {
            const a = a0 + sign * k * STEP;
            lt.set(lb.x, la.y + r * Math.cos(a), la.z + r * Math.sin(a));
            if (inside(lt, 1)) continue;
            let through = false;
            for (let t = 0.25; t < 1 && !through; t += 0.25) through = inside(lp.lerpVectors(la, lt, t), 0.5);
            if (!through) { found = true; break; }
          }
        }
        if (!found) continue;
        lt.z *= sgn;
        lt.applyMatrix4(m.matrixWorld);
        oq.setFromUnitVectors(ob.sub(oa).normalize(), lt.sub(oa).normalize());
        b.parent.getWorldQuaternion(oP);
        oPi.copy(oP).invert();
        b.quaternion.premultiply(oP).premultiply(oq).premultiply(oPi);
      }
    }
  }

  const tailBones = bones.map((b) => [b, M.tail.bone.exec(b.name)]).filter(([, m]) => m).sort((x, y) => +x[1][1] - +y[1][1]).map(([b]) => b);
  for (let i = 0; i + 1 < tailBones.length; i++) if (!dirLocal.has(tailBones[i])) dirLocal.set(tailBones[i], tailBones[i + 1].position.clone().normalize());
  const SKIRT = M.tail.skirt;
  const nT = tailBones.length;
  const along = (list, i) => { const x = (nT > 1 ? i / (nT - 1) : 0) * (list.length - 1), a = Math.floor(x), b = Math.min(list.length - 1, a + 1); return list[a] + (list[b] - list[a]) * (x - a); };
  const TAIL_K = tailBones.map((_, i) => along(M.tail.k, i)), TAIL_C = tailBones.map((_, i) => along(M.tail.c, i));
  const J8 = (i) => (nT > 1 ? (i * 7) / (nT - 1) : 0);
  const tailTip = nT ? new THREE.Vector3(0, tailBones[nT - 1].position.length(), 0) : null;
  const tailLen = [], TP = [], TQ = [], TT = [], TD = [];
  for (let i = 0; i <= nT; i++) { TP.push(new THREE.Vector3()); TQ.push(new THREE.Vector3()); TT.push(new THREE.Vector3()); TD.push(new THREE.Vector3()); }
  let tailReady = false, tailT = 0, tailFloor = null;
  const legCaps = [['thigh_l', 'calf_l', M.tail.thigh], ['thigh_r', 'calf_r', M.tail.thigh], ['calf_l', 'foot_l', M.tail.calf], ['calf_r', 'foot_r', M.tail.calf]]
    .filter(([a, b]) => byName[a] && byName[b]).map(([a, b, r]) => ({ a: byName[a], b: byName[b], r, pa: new THREE.Vector3(), pb: new THREE.Vector3() }));
  const tv3 = new THREE.Vector3(), tv4 = new THREE.Vector3(), tUp = new THREE.Vector3(), tSide = new THREE.Vector3(), tBack = new THREE.Vector3(), tSkirt = new THREE.Vector3(), tailQ = new THREE.Quaternion();
  const TAIL_MOODS = M.tail.moods;
  const MOOD = {
    joy: { wag: [18, 2.2] }, smile: { wag: [9, 1.6] },
    sad: { droop: 0.45, soft: 0.5 }, sleepy: { droop: 0.3, soft: 0.6 }, sleep: { droop: 0.2, soft: 0.6, still: true },
    surprised: { alert: 1 }, bliss: { shy: 1 },
  };
  function pushOut(p, a, b, r) {
    tv3.subVectors(b, a);
    const t = THREE.MathUtils.clamp(tv4.subVectors(p, a).dot(tv3) / Math.max(1e-9, tv3.lengthSq()), 0, 1);
    tv4.copy(a).addScaledVector(tv3, t);
    const d = tv3.subVectors(p, tv4), l = d.length();
    if (l < r) p.copy(tv4).addScaledVector(l > 1e-6 ? d.divideScalar(l) : tBack, r);
  }
  function moveTail(dt) {
    if (!nT || dt <= 0 || tailOnSprings) return;
    root.updateMatrixWorld(true);
    tailT += dt;
    if (!tailLen.length) {
      for (let i = 0; i < nT; i++) tailLen.push(i < nT - 1 ? tailBones[i].getWorldPosition(tv3).distanceTo(tailBones[i + 1].getWorldPosition(tv4)) : tailLen[i - 1]);
    }
    root.getWorldQuaternion(tailQ);
    tUp.set(0, 1, 0).applyQuaternion(tailQ); tSide.set(1, 0, 0).applyQuaternion(tailQ); tBack.set(0, 0, -1).applyQuaternion(tailQ);
    for (let i = 0; i < nT; i++) tailBones[i].getWorldPosition(TT[i]);
    TT[nT].copy(tailTip).applyMatrix4(tailBones[nT - 1].matrixWorld);
    for (let i = 0; i < nT; i++) TD[i].subVectors(TT[i + 1], TT[i]).normalize();
    const mood = TAIL_MOODS ? MOOD[expression] || {} : {};
    let turn = 0;
    for (let i = 0; i < nT; i++) {
      let a = 0;
      const j = J8(i);
      if (mood.wag && j >= 1 && j <= 4) a = THREE.MathUtils.degToRad(mood.wag[0]) * Math.sin(Math.PI * 2 * mood.wag[1] * tailT - 0.4 * j) * (j < 1.5 ? 0.8 : 0.6);
      else if (mood.shy) a = j <= 2 ? 0.28 : j >= 6 ? THREE.MathUtils.degToRad(4) * Math.sin(Math.PI * 2 * 0.6 * tailT) : 0;
      else if (!mood.still && !mood.droop && !mood.alert && j <= 3) a = THREE.MathUtils.degToRad(6) * Math.sin(1.1 * tailT - 0.35 * (j + 1)) * 0.5;
      turn += a;
      if (turn) TD[i].applyAxisAngle(tUp, turn);
      if (mood.droop && j <= 3) TD[i].lerp(tv3.set(0, -1, 0), mood.droop * (1 - j * 0.2)).normalize();
      if (mood.alert && j <= 1) TD[i].addScaledVector(tUp, 0.7).addScaledVector(tBack, 0.4).normalize();
      if (mood.alert && j >= 3) TD[i].addScaledVector(tUp, 0.15 * (j - 2)).normalize();
    }
    for (let i = 0; i < nT; i++) TT[i + 1].copy(TT[i]).addScaledVector(TD[i], tailLen[i]);
    if (!tailReady || TP[0].distanceTo(TT[0]) > 0.4) { for (let i = 0; i <= nT; i++) { TP[i].copy(TT[i]); TQ[i].copy(TT[i]); } tailReady = true; }
    tSkirt.copy(pelvis.getWorldPosition(tv3)).addScaledVector(tBack, SKIRT[1]).addScaledVector(tUp, -SKIRT[2]);
    for (const c of legCaps) { c.a.getWorldPosition(c.pa); c.b.getWorldPosition(c.pb); }
    const f = Math.min(3, dt * 60), g = 9.8 * 0.35 * dt * dt, soft = mood.soft || 1;
    TP[0].copy(TT[0]); TQ[0].copy(TT[0]);
    for (let i = 1; i <= nT; i++) {
      const p = TP[i], k = 1 - Math.pow(1 - TAIL_K[i - 1] * soft, f), c = Math.pow(1 - TAIL_C[i - 1], f);
      tv4.subVectors(p, TQ[i]).multiplyScalar(c);
      TQ[i].copy(p);
      p.add(tv4); p.y -= g;
      p.lerp(TT[i], k);
      for (let pass = 0; pass < 2; pass++) {
        p.sub(TP[i - 1]).setLength(tailLen[i - 1]).add(TP[i - 1]);
        for (const cap of legCaps) pushOut(p, cap.pa, cap.pb, cap.r);
        if (i >= 2 && p.distanceTo(tSkirt) < SKIRT[0]) p.sub(tSkirt).setLength(SKIRT[0]).add(tSkirt);
        if (tailFloor != null && p.y < tailFloor + 0.03) p.y = tailFloor + 0.03;
      }
      p.sub(TP[i - 1]).setLength(tailLen[i - 1]).add(TP[i - 1]);
      if (i >= 2 && p.distanceTo(tSkirt) < SKIRT[0]) p.sub(tSkirt).setLength(SKIRT[0]).add(tSkirt);
    }
    for (let i = 0; i < nT; i++) {
      const b = tailBones[i];
      b.getWorldPosition(tv3);
      if (i < nT - 1) tailBones[i + 1].getWorldPosition(tv4); else tv4.copy(tailTip).applyMatrix4(b.matrixWorld);
      turnBone(b, tv4.sub(tv3), pH.subVectors(TP[i + 1], tv3));
    }
  }

  const browList = [];
  if (M.brows.overHair) {
    const hb = byName.head;
    gltfScene.traverse((o) => {
      if (!o.isMesh || !M.brows.mesh.test(o.name) || !hb) return;
      o.geometry.boundingSphere || o.geometry.computeBoundingSphere();
      const w = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld);
      browList.push({ mesh: o, local: hb.worldToLocal(w) });
    });
  }
  function setupBrows() {
    for (const b of browList) {
      b.mesh.renderOrder = 10;
      for (const m of [].concat(b.mesh.material)) { m.depthTest = false; m.transparent = true; m.opacity = 0.9; m.stencilWrite = false; m.needsUpdate = true; }
    }
  }
  const bwv = new THREE.Vector3(), hwv = new THREE.Vector3(), tcv = new THREE.Vector3();
  function viewFrom(cameraPos) {
    if (!browList.length || !byName.head) return;
    byName.head.getWorldPosition(hwv);
    for (const b of browList) {
      bwv.copy(b.local); byName.head.localToWorld(bwv);
      b.mesh.visible = tcv.subVectors(cameraPos, bwv).normalize().dot(tv3.subVectors(bwv, hwv).normalize()) > 0.25;
    }
  }

  let lookAt = null; const look = { yaw: 0, pitch: 0, k: 0 };
  const head = byName.head, neck = byName.neck_01;
  const LOOK_YAW = 1.15, LOOK_UP = 0.45, LOOK_DOWN = 0.5, NECK_SHARE = 0.35;
  let FOLLOW = 0.85;
  const headFwd = head ? new THREE.Vector3(0, 0, 1).applyQuaternion(restWQ.get(head).clone().invert()) : null;
  const neckPath = [];
  if (head && neck && neck !== head) { for (let p = head; p && p !== neck; p = p.parent) neckPath.unshift(p); if (neckPath[0]?.parent !== neck) neckPath.length = 0; }
  const lq = new THREE.Quaternion(), lq2 = new THREE.Quaternion(), lq3 = new THREE.Quaternion(), lv = new THREE.Vector3(), lv2 = new THREE.Vector3();
  const parentW = (b) => (b.parent.isBone ? W.get(b.parent) : constQ.get(b));
  function lookTurn({ yaw, pitch, k }, out) {
    const cp = Math.cos(pitch);
    lv2.set(Math.sin(yaw) * cp, -Math.sin(pitch), Math.cos(yaw) * cp);
    lv.copy(headFwd).applyQuaternion(W.get(head));
    lq.setFromUnitVectors(lv, lv2);
    lq2.identity().slerp(lq, k);
    lv2.copy(lv).applyQuaternion(lq2);
    if (neckPath.length) {
      W.get(neck).premultiply(lq3.identity().slerp(lq2, NECK_SHARE));
      out.get(neck).copy(lq.copy(parentW(neck)).invert().multiply(W.get(neck)));
      for (const b of neckPath) W.get(b).copy(W.get(b.parent)).multiply(out.get(b));
    }
    lv.copy(headFwd).applyQuaternion(W.get(head));
    W.get(head).premultiply(lq.setFromUnitVectors(lv, lv2));
    out.get(head).copy(lq.copy(parentW(head)).invert().multiply(W.get(head)));
  }

  const morphs = new Map();
  gltfScene.traverse((o) => { if (o.isMesh && o.morphTargetDictionary) for (const [n, i] of Object.entries(o.morphTargetDictionary)) (morphs.get(n) || morphs.set(n, []).get(n)).push([o, i]); });
  const faceNow = new Map(), faceWant = new Map();
  let external = false;
  let expression = 'calm', talking = 0, blinkT = 2 + Math.random() * 3, blinkK = 0, vis = 0, visT = 0, earT = 4;
  const setMorph = (n, v) => { for (const [o, i] of morphs.get(n) || []) o.morphTargetInfluences[i] = v; };

  const HAIR = M.hair;
  const uni = {
    uToonDir: { value: new THREE.Vector3(-0.35, 0.5, 0.8).normalize() },
    uToonShade: { value: new THREE.Color(0.74, 0.68, 0.8) },
    uToonEdge: { value: 0.12 }, uToonSoft: { value: 0.04 }, uRim: { value: 0 },
  };
  const skins = [];
  gltfScene.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    o.renderOrder = 1;
    skins.push({ mesh: o, orig: [].concat(o.material), many: Array.isArray(o.material), face: M.facePart.test(o.name), group: HAIR.test(o.name) ? 'hair' : 'body' });
  });
  const tintable = [];
  const shells = [];
  const inks = { body: inkMaterial('#4a0c22'), hair: inkMaterial('#4a0c22'), hairOutside: inkMaterial('#4a0c22', { outside: true }) };
  function shaded(m, amount) {
    const mat = new THREE.MeshBasicMaterial({
      map: m.map || null, color: m.color ? m.color.clone() : new THREE.Color(1, 1, 1), alphaMap: m.alphaMap || null,
      transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side, depthWrite: m.depthWrite,
      vertexColors: m.vertexColors, toneMapped: false,
    });
    markHer(mat);
    if (amount > 0) {
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, { uToonDir: uni.uToonDir, uToonShade: uni.uToonShade, uToonEdge: uni.uToonEdge, uToonSoft: uni.uToonSoft, uRim: uni.uRim, uToonAmount: { value: amount } });
        sh.vertexShader = 'varying vec3 vToonN;\n' + sh.vertexShader.replace('#include <begin_vertex>',
          '#ifdef USE_SKINNING\n  vToonN = normalize(transformedNormal);\n#else\n  vToonN = normalize(normalMatrix * normal);\n#endif\n#include <begin_vertex>');
        sh.fragmentShader = 'varying vec3 vToonN;\nuniform vec3 uToonDir; uniform vec3 uToonShade; uniform float uToonEdge; uniform float uToonSoft; uniform float uRim; uniform float uToonAmount;\n'
          + sh.fragmentShader.replace('#include <opaque_fragment>',
            'vec3 tn = normalize(vToonN) * (gl_FrontFacing ? 1.0 : -1.0);\n'
            + 'float lit = smoothstep(uToonEdge - uToonSoft, uToonEdge + uToonSoft, dot(tn, uToonDir));\n'
            + 'outgoingLight *= mix(vec3(1.0), mix(uToonShade, vec3(1.0), lit), uToonAmount);\n'
            + 'outgoingLight += vec3(1.0, 0.96, 0.92) * uRim * uToonAmount * pow(1.0 - max(tn.z, 0.0), 3.0) * lit;\n'
            + '#include <opaque_fragment>');
      };
      mat.customProgramCacheKey = () => 'toon' + amount;
    }
    return mat;
  }
  let style = null;
  function applyStyle(next = {}) {
    const st = { shade: 'toon', shadow: 0.45, rim: 0.25, lines: 'hair', ...next };
    if (next.outline === false) st.lines = 'off';
    const rebuild = !style || style.shade !== st.shade;
    style = st;
    const k = Math.min(1, Math.max(0, st.shadow));
    uni.uToonShade.value.setRGB(1 - 0.26 * k, 1 - 0.48 * k, 1 - 0.44 * k);
    uni.uRim.value = st.shade === 'toon' ? Math.min(1, Math.max(0, st.rim)) * 0.5 : 0;
    if (rebuild) {
      for (const t of tintable) t.m.dispose();
      tintable.length = 0;
      for (const sk of skins) {
        const made = sk.orig.map((m) => { const x = shaded(m, st.shade === 'toon' ? (sk.face ? 0.3 : 1) : 0); tintable.push({ m: x, base: x.color.clone() }); return x; });
        sk.mesh.material = sk.many ? made : made[0];
      }
    }
    if (st.lines !== 'off' && !shells.length) {
      for (const sk of skins) {
        const o = sk.mesh;
        if (!o.isSkinnedMesh || (sk.face && !/Skin/i.test(o.name)) || sk.orig.some((m) => m.transparent)) continue;
        prepareInk(o.geometry, sk.face ? { fade: 4, scale: 0.7 } : {});
        const shell = new THREE.SkinnedMesh(o.geometry, inks[sk.group]);
        shell.userData.group = sk.group;
        shell.bind(o.skeleton, o.bindMatrix);
        shell.morphTargetInfluences = o.morphTargetInfluences; shell.morphTargetDictionary = o.morphTargetDictionary;
        shell.position.copy(o.position); shell.quaternion.copy(o.quaternion); shell.scale.copy(o.scale);
        shell.frustumCulled = false; shell.renderOrder = 2;
        o.parent.add(shell);
        shells.push(shell);
      }
    }
    for (const m of Object.values(inks)) m.color.set(st.color || '#4a0c22');
    for (const s of shells) { s.visible = st.lines !== 'off'; s.material = s.userData.group === 'hair' && st.lines === 'silhouette' ? inks.hairOutside : inks[s.userData.group]; }
    if (rebuild) setupBrows();
  }
  applyStyle({ shade: 'flat', lines: 'off' });
  function setTint(c) { for (const t of tintable) t.m.color.copy(t.base).multiply(c); }

  function update(dt, t) {
    poseT += dt;
    const spec = { ...(poseFn(poseT, t) || {}) };
    if (lookAt && headFwd && !spec.noLook) {
      const d = tv2.copy(lookAt).sub(head.getWorldPosition(tv)).applyQuaternion(offset.getWorldQuaternion(tq).invert());
      const yaw = THREE.MathUtils.clamp(Math.atan2(d.x, d.z), -LOOK_YAW, LOOK_YAW);
      const pitch = THREE.MathUtils.clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -LOOK_UP, LOOK_DOWN);
      if (look.k === 0) { look.yaw = yaw; look.pitch = pitch; }
      look.yaw += (yaw - look.yaw) * Math.min(1, dt * 5); look.pitch += (pitch - look.pitch) * Math.min(1, dt * 5);
      look.k = Math.min(1, look.k + dt * 2.5);
    } else look.k = Math.max(0, look.k - dt * 2.5);
    if (look.k > 0) spec.look = { yaw: look.yaw, pitch: look.pitch, k: look.k * look.k * (3 - 2 * look.k) * FOLLOW };
    const follow = layers.reduce((m, l) => (l.skirt ? Math.max(m, l.w) : m), 0);
    if (follow > 0.01 && thighs.length) spec.skirt = Math.max(spec.skirt || 0, Math.min(1.3, thighLift()) * follow);
    if (spec.skirt) {
      spec.rot = { ...(spec.rot || {}) };
      for (const s of skirt) spec.rot[s.b.name] = [[1, 0, 0, -spec.skirt * (0.25 + 0.85 * s.front)], [0, 0, 1, spec.skirt * 0.25 * s.side]];
    }
    advanceClips(dt);
    solve(spec, target);
    const p = spec.pivot || {};
    tv.set(restPelvis.x + (p.x || 0), (p.y != null ? p.y : restPelvis.y) + (p.dy || 0), restPelvis.z + (p.z || 0));
    tq.identity();
    if (p.tilt) for (const [x, y, z, a] of (Array.isArray(p.tilt[0]) ? p.tilt : [p.tilt])) tq.premultiply(tq2.setFromAxisAngle(ax.set(x, y, z).normalize(), a));
    if (blendK < 1) {
      blendK = Math.min(1, blendK + dt / blendDur);
      const k = blendK * blendK * (3 - 2 * blendK);
      for (const b of bones) b.quaternion.slerpQuaternions(from.get(b), target.get(b), k);
      pivot.position.lerpVectors(pvFrom.pos, tv, k);
      pivot.quaternion.slerpQuaternions(pvFrom.q, tq, k);
    } else {
      for (const b of bones) b.quaternion.copy(target.get(b));
      pivot.position.copy(tv); pivot.quaternion.copy(tq);
    }
    pelvis.position.copy(restPelvisLocal).addScaledVector(upInParent, pelvisLift).add(pelvisShift);
    plantFeet(dt, !!spec.plant);
    hangHair(dt);
    moveSprings(dt);
    clearHair();
    moveTail(dt);
    driveHelpers();

    if (external) return;
    faceWant.clear();
    for (const [n, v] of Object.entries(FACE[spec.face || expression] || {})) faceWant.set(n, v);
    blinkT -= dt;
    if (blinkT <= 0) { blinkK = 1; blinkT = 2.5 + Math.random() * 4; }
    blinkK = Math.max(0, blinkK - dt * 7);
    const blink = Math.sin(Math.min(1, blinkK) * Math.PI);
    faceWant.set(BLINK, Math.max(faceWant.get(BLINK) || 0, blink));
    if (talking > 0) {
      talking -= dt; visT -= dt;
      if (visT <= 0) { vis = (vis + 1 + Math.floor(Math.random() * 3)) % MOUTH.length; visT = 0.09 + Math.random() * 0.08; }
      faceWant.set(MOUTH[vis], 0.55);
    }
    earT -= dt;
    if (earT <= 0) { earT = 3 + Math.random() * 6; if (M.twitch) faceNow.set(M.twitch, 1); }
    for (const n of new Set([...faceNow.keys(), ...faceWant.keys()])) {
      const want = faceWant.get(n) || 0, now = faceNow.get(n) || 0;
      const k = n === BLINK ? 1 : Math.min(1, dt * (MOUTH.includes(n) ? 18 : 6));
      const v = now + (want - now) * k;
      if (Math.abs(v) < 0.001 && !want) { faceNow.delete(n); setMorph(n, 0); } else { faceNow.set(n, v); setMorph(n, v); }
    }
  }

  const seg = (ray, a, b, r) => {
    const u = tv.copy(b).sub(a), w0 = tv2.copy(a).sub(ray.origin);
    const aa = u.dot(u), bb = u.dot(ray.direction), cc = ray.direction.dot(ray.direction), dd = u.dot(w0), ee = ray.direction.dot(w0);
    const den = aa * cc - bb * bb;
    let s = den > 1e-9 ? (bb * ee - cc * dd) / den : 0, t = den > 1e-9 ? (aa * ee - bb * dd) / den : ee / cc;
    s = THREE.MathUtils.clamp(s, 0, 1); if (t < 0) return Infinity;
    const p = a.clone().addScaledVector(u, s), q = ray.origin.clone().addScaledVector(ray.direction, t);
    return p.distanceTo(q) < r ? t : Infinity;
  };
  function hit(ray) {
    const P = (n) => (byName[n] ? byName[n].getWorldPosition(new THREE.Vector3()) : null);
    const hp = P('head'), pp = P('pelvis'), fl = P('foot_l'), fr = P('foot_r');
    if (!hp || !pp) return Infinity;
    return Math.min(seg(ray, pp, hp, 0.24), fl ? seg(ray, pp, fl, 0.14) : Infinity, fr ? seg(ray, pp, fr, 0.14) : Infinity);
  }

  return {
    root, pivot, bones: byName, restPelvis, height: restHeight,
    setPose, update, setTint, hit, applyStyle, setMorph,
    addClip, playClip, hasClip: (name) => clips.has(name),
    defineMask: (name, mask) => { masks.set(name, mask); },
    get clipLayers() { return layers; },
    morphs: [...morphs.keys()].filter((n) => !/^CORR_/i.test(n)),
    set external(v) { external = !!v; },
    get poseTime() { return poseT; },
    set look(v) { lookAt = v; },
    get lookFollow() { return FOLLOW; },
    set lookFollow(v) { FOLLOW = Math.min(1, Math.max(0, Number(v) || 0)); },
    lookError() {
      if (!lookAt || !headFwd) return null;
      const f = new THREE.Vector3().copy(headFwd).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
      return THREE.MathUtils.radToDeg(f.angleTo(new THREE.Vector3().copy(lookAt).sub(head.getWorldPosition(new THREE.Vector3()))));
    },
    set floorY(v) { floorY = typeof v === 'number' && isFinite(v) ? v : null; },
    set hairObstacle(m) { obstacle = m || null; },
    set tailFloorY(v) { tailFloor = typeof v === 'number' && isFinite(v) ? v : null; },
    viewFrom,
    hasTail: nT > 0,
    springJoints: springBones.size,
    blinkName: BLINK,
    set expression(v) { expression = FACE[v] ? v : 'calm'; },
    talk(seconds = 2.5) { talking = Math.max(talking, seconds); },
    worldOf(name, out = new THREE.Vector3()) { return byName[name] ? byName[name].getWorldPosition(out) : out.copy(root.position); },
    dispose() {
      for (const s of shells) s.removeFromParent();
      for (const m of Object.values(inks)) m.dispose();
      for (const t of tintable) t.m.dispose();
      for (const sk of skins) { sk.mesh.geometry.dispose(); sk.orig.forEach((m) => { m.map?.dispose(); m.alphaMap?.dispose(); m.dispose(); }); }
    },
  };
}

export function vrmSprings(gltf) {
  const ext = gltf?.parser?.json?.extensions?.VRMC_springBone;
  if (!ext) return null;
  const byIndex = new Map();
  gltf.scene.traverse((o) => { const a = gltf.parser.associations.get(o); if (a && a.nodes != null && !byIndex.has(a.nodes)) byIndex.set(a.nodes, o); });
  const colliders = (ext.colliders || []).map((c) => {
    const node = byIndex.get(c.node), s = c.shape?.sphere || c.shape?.capsule;
    return node && s ? { node, radius: s.radius ?? 0, offset: s.offset || [0, 0, 0], tail: c.shape?.capsule ? s.tail || [0, 0, 0] : null } : null;
  });
  const groups = (ext.colliderGroups || []).map((g) => g.colliders || []);
  const springs = (ext.springs || []).map((sp) => ({
    name: sp.name || '',
    joints: (sp.joints || []).map((j) => ({ ...j, bone: byIndex.get(j.node) })).filter((j) => j.bone),
    colliders: [...new Set((sp.colliderGroups || []).flatMap((g) => groups[g] || []))],
  }));
  return { springs, colliders };
}
