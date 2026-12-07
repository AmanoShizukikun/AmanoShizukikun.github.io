import * as THREE from "/apps/sakura-chat/app/stage/vendor/three/three.module.js";
import { createRig, vrmSprings } from "./stage3d/rig.js";
import { poses, STAND_HANDS } from "./stage3d/poses.js";
import { createRoom } from "./stage3d/room.js";
import { createOutline } from "./stage3d/outline.js";
import { inkUniforms } from "./stage3d/ink.js";
import { createDirector } from "./stage3d/director.js";
import { buildActivities } from "./stage3d/activities.js";
import { createGesturer } from "./stage3d/gestures.js";
import { createEmotes } from "./stage3d/emotes.js";

const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

const MAID = poses.stand(0).aim;
const MAID_CURL = poses.stand(0).curl || { l: 0.1, r: 0.1 };
const DEFAULT_STYLE = { scene: "room", time: "auto", shade: "toon", shadow: 0.45, rim: 0.25, lines: "hair", width: 1, color: "#4a0c22", quality: "auto" };
const PAT_LINES = ["欸嘿嘿……", "主人的手好溫暖。", "嗯……好舒服。"];
const MOTION = { clips: true, gestures: false, scene: false };
const ASK = { desk: ["laptop", "study"], shelf: ["read"], wardrobe: ["tidy"], rug: ["stretch"] };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const QUALITY = {
  verylow: { pr: 0.75, px: 0.5e6, msaa: false, env: false, ink: false, room: false, mask: 1 },
  low: { pr: 1, px: 1.0e6, msaa: false, env: false, ink: true, room: false, mask: 1 },
  medium: { pr: 1.25, px: 1.8e6, msaa: true, env: true, ink: true, room: true, mask: "fit" },
  high: { pr: 1.75, px: 3.2e6, msaa: true, env: true, ink: true, room: true, mask: "fit" },
  ultra: { pr: 2.5, px: 6e6, msaa: true, env: true, ink: true, room: true, mask: 2 },
};
const MASK_FIT = 2.2e6;
const OLD_QUALITY = { lite: "low" };
const WEAK_GPU = /Adreno \(TM\) [2345]\d\d|Mali-(T\d|G3\d|G5[12])|PowerVR|SwiftShader|llvmpipe/i;
function gpuName() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2") || document.createElement("canvas").getContext("webgl");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
  } catch { return ""; }
}

async function load(canvas, def, opts = {}) {
  const base = new URL(def.base || "", location.href).href;
  const low = !!opts.low;
  let style = { ...DEFAULT_STYLE, ...(opts.style || {}) };
  const wantRoom = style.scene === "room" && !!def.room;
  const gpu = gpuName();
  const level = () => {
    const q = OLD_QUALITY[style.quality] || style.quality;
    return QUALITY[q] ? q : low || WEAK_GPU.test(gpu) ? "low" : "high";
  };
  let qName = level(), Q = QUALITY[qName];
  const Q0 = Q;
  const styled = () => (Q.ink ? style : { ...style, lines: "off" });
  const { GLTFLoader } = await import(base + def.loader);
  const loader = new GLTFLoader();
  const [gltf, roomG, extras] = await Promise.all([
    loader.loadAsync(base + def.model),
    wantRoom ? loader.loadAsync(base + def.room) : null,
    wantRoom ? Promise.all([null, def.environment && Q0.env ? import(base + def.environment) : null,
      def.utils ? import(base + def.utils) : null]) : [null, null, null],
  ]);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q0.msaa, alpha: true, stencil: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const rig = createRig(gltf.scene, { springs: vrmSprings(gltf) });
  rig.external = true;
  rig.applyStyle(styled());
  let clipsLoading = !!def.clips && MOTION.clips;
  if (def.clips && MOTION.clips) (async () => {
    try {
      const list = await fetch(base + def.clips).then((r) => r.json());
      const dir = def.clips.replace(/[^/]*$/, "");
      await Promise.all(Object.entries(list).map(async ([name, c]) => {
        const g = await loader.loadAsync(base + dir + c.file);
        if (g.animations?.[0]) rig.addClip(name, g.animations[0]);
      }));
    } catch {}
    clipsLoading = false;
  })();
  const ARM_BONE = /^(clavicle|upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)_/, LEG_BONE = /^(thigh|calf|foot|ball)_/;
  const maskOf = (fn) => Object.fromEntries(Object.keys(rig.bones).map((n) => [n, fn(n)]));
  const MASK = {
    talk: maskOf((n) => (/^(neck_01|head)$/.test(n) ? 0.35 : 1)),
    gesture: maskOf((n) => (n === "neck_01" ? 0.5 : n === "head" ? 0.6 : 1)),
  };
  rig.defineMask("body", maskOf((n) => (ARM_BONE.test(n) ? 0 : 1)));
  const clipLegs = () => rig.clipLayers.some((l) => l.w > 0.01 && l.plant !== false && (!l.mask || l.mask.thigh_l > 0));

  const CLIP = {
    base: ["idle", "standing_idle"],
    idleVar: ["idle_1", "look_around", "idle_transition", "dwarf_idle", "dwarf_idle_1", "dwarf_idle_2"],
    talk: ["talking", "talking_1", "talking_2"],
    nod: [],
    think: [],
    greet: [{ n: "standing_greeting" }, { n: "waving" }, { n: "waving_1" }],
    mood: {
      angry: ["angry", "standing_arguing", "no"], sad: ["crying", "rejected"], worried: ["terrified", "look_around"],
      surprised: ["terrified"], sleepy: ["yawn"], happy: ["excited", "hand_raising"], playful: ["excited", "crazy_gesture", "hand_raising"],
      love: ["thankful"], serious: ["focus", "no"],
    },
    dance: [],
    look: new Set(["idle", "standing_idle", "idle_1", "idle_transition", "dwarf_idle", "dwarf_idle_2", "talking", "talking_1", "talking_2",
      "standing_greeting", "waving", "waving_1", "standing_arguing", "hand_raising", "crazy_gesture", "thankful"]),
    cap: { angry: 7, standing_arguing: 7, crying: 6, terrified: 6, yawn: 6, excited: 5.5, crazy_gesture: 5, focus: 5, look_around: 8,
      idle_1: 9, dwarf_idle: 7, talking_1: 7, hand_raising: 4 },
    capDance: 12,
  };
  const MOTION_CLIP = { wave: "greet" };
  function clipCues() {
    let cur = null, kind = "", stopAt = 0, asked = null, askedAt = -99, greetI = 0, lastTop = "", moodIn = 6, thinkT = 0, thought = false, quiet = 99;
    let varIn = 18 + Math.random() * 20, still = 0;
    const last = {};
    const live = (l) => !!l && rig.clipLayers.includes(l) && l.want > 0;
    const pick = (pool, key) => {
      const ok = pool.filter((n) => rig.hasClip(n));
      const p = ok.length > 1 ? ok.filter((n) => n !== last[key]) : ok;
      const n = p.length ? p[Math.floor(Math.random() * p.length)] : "";
      if (n) last[key] = n;
      return n;
    };
    const play = (n, k, o = {}) => {
      cur = rig.playClip(n, { loop: !!o.loop, fade: o.fade ?? 0.6, mask: o.mask || MASK.gesture, to: o.loop ? undefined : o.to ?? CLIP.cap[n], rootXZ: true });
      kind = k; stopAt = o.loop && o.secs ? state.t + o.secs : 0;
      return cur;
    };
    const stop = (fade = 0.5) => { if (live(cur)) { cur.want = 0; cur.fade = fade; } cur = null; kind = ""; };
    return {
      motion(name, wait = 6) {
        const set = MOTION_CLIP[name];
        if (!set && rig.hasClip(name)) { play(name, "mood", { fade: 0.5 }); return true; }
        if (!set || (!CLIP[set].some((g) => rig.hasClip(g.n || g)) && !clipsLoading)) return false;
        if (state.t - askedAt < 8) return true;
        asked = { set, until: state.t + wait }; askedAt = state.t;
        return true;
      },
      looking() { return !live(cur) || CLIP.look.has(cur.c.name); },
      hold: false,
      step(dt, can, p) {
        if (this.hold) return;
        if (!can) { cur = null; kind = ""; asked = null; return; }
        moodIn -= dt;
        const thinking = p?.state === "thinking";
        still = p && p.state !== "idle" ? 0 : still + dt;
        quiet = p?.state === "speaking" ? 0 : quiet + dt;
        const speaking = quiet < 1.5 && !thinking;
        if (stopAt && state.t > stopAt) { stopAt = 0; stop(0.5); }
        if (asked) {
          const opts = CLIP[asked.set].filter((g) => rig.hasClip(g.n || g));
          if (opts.length) {
            const g = opts[greetI++ % opts.length];
            play(g.n || g, "greet", { loop: !!g.loop, secs: g.loop });
            asked = null;
            return;
          }
          if (state.t > asked.until || !clipsLoading) asked = null;
        }
        const top = p?.top || "neutral";
        if (top !== lastTop) {
          lastTop = top;
          const pool = CLIP.mood[top];
          if (pool && moodIn <= 0) { const n = pick(pool, "mood:" + top); if (n) { moodIn = 20; play(n, "mood"); return; } }
        }
        if (live(cur) && (kind === "greet" || kind === "mood")) return;
        if (thinking) {
          thinkT += dt;
          if (!thought && thinkT > 0.6) { thought = true; const n = pick(CLIP.think, "think"); if (n) { play(n, "think"); return; } }
          if (live(cur) && kind === "think") return;
        } else { thinkT = 0; thought = false; }
        if (speaking) {
          if (!(live(cur) && kind === "talk")) {
            const n = Math.random() < 0.2 ? pick(CLIP.nod, "nod") : pick(CLIP.talk, "talk");
            if (n) { play(n, "talk", { mask: MASK.talk }); return; }
          } else return;
        } else if (kind === "talk" && live(cur)) stop(0.8);
        if (live(cur) && kind === "idleVar") return;
        if (live(cur) && kind === "base") {
          varIn -= dt;
          if (varIn > 0) return;
          varIn = 18 + Math.random() * 20;
          const dance = still > 40 && Math.random() < 0.3 && pick(CLIP.dance, "dance");
          if (dance) { play(dance, "idleVar", { fade: 0.9, to: CLIP.capDance }); return; }
          const n = pick(CLIP.idleVar, "idleVar");
          if (n) play(n, "idleVar", { fade: 0.9 });
          return;
        }
        const n = pick(CLIP.base, "base");
        if (n) play(n, "base", { loop: true, fade: 0.8 });
      },
    };
  }
  const cues = clipCues();
  const outline = createOutline(renderer);
  const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 100);
  const state = { t: 0, lean: 0, head: { yaw: 0, pitch: 0, roll: 0 }, look: { x: 0, y: 0 }, pose: null };
  cues.motion("wave", 15);
  const STAGE = globalThis.NSLMStage;
  const emotes = STAGE?.EMOTE_ART && STAGE.emoteMotion ? createEmotes(STAGE.EMOTE_ART, STAGE.emoteMotion) : null;
  const own = { emo: null, seq: 0 };
  function ownEmote(kind, hold = 2.4) { own.emo = { kind, t: 0, hold, seq: --own.seq }; }
  function stepOwn(dt) {
    if (!own.emo) return;
    own.emo.t += dt;
    if (own.emo.t > own.emo.hold + 0.4) own.emo = null;
  }
  function emoteNow() {
    const a = state.pose?.emote || null, b = own.emo ? { kind: own.emo.kind, age: own.emo.t, hold: own.emo.hold } : null;
    if (!a) return b;
    if (!b) return a;
    return a.age <= b.age ? a : b;
  }
  const H = rig.height;

  const LOOK = def.look || { left: "V40_LookLeft", right: "V40_LookRight", up: "V40_LookUp", down: "V40_LookDown" };
  const lookKeys = new Set(Object.values(LOOK)), fromExpr = {};
  function applyLook() {
    const { x, y } = state.look;
    const add = { [LOOK.left]: Math.max(0, x) * 0.8, [LOOK.right]: Math.max(0, -x) * 0.8, [LOOK.up]: Math.max(0, y) * 0.7, [LOOK.down]: Math.max(0, -y) * 0.7 };
    for (const n of lookKeys) rig.setMorph(n, Math.min(1, (fromExpr[n] || 0) + (add[n] || 0)));
  }

  const scenePart = wantRoom ? roomScene() : plainScene();

  function gestures(noLook) {
    const gesturer = createGesturer({ rest: MAID, restCurl: MAID_CURL, restHands: STAND_HANDS });
    let g = gesturer.update(0, null);
    const add = (rot, bone, list) => { const r = rot[bone]; rot[bone] = [...(r ? (Array.isArray(r[0]) ? r : [r]) : []), ...list]; };
    function spec() {
      const t = state.t, p = state.pose, h = state.head;
      const breath = p ? p.body.breath - 0.5 : Math.sin(t * 1.7) * 0.5, sway = p ? p.body.sway : 0, lift = p ? p.body.lift : 0;
      const aim = { ...g.aim }, curl = { ...g.curl }, together = { ...g.together }, thumb = { ...g.thumb };
      const drift = Math.sin(t * 0.7) * 0.5 + Math.sin(t * 0.41 + 1.3) * 0.5;
      aim.hand_r = [aim.hand_r[0] + 0.02 * drift, aim.hand_r[1] + 0.015 * breath, aim.hand_r[2]];
      aim.hand_l = [aim.hand_l[0] - 0.02 * drift, aim.hand_l[1] + 0.015 * breath, aim.hand_l[2]];
      const shift = Math.sin(t * 0.33) * 0.6 + sway * 0.4;
      const rot = {
        spine_03: [[1, 0, 0, 0.036 * breath], [0, 0, 1, -0.03 * sway]],
        clavicle_l: [0, 0, 1, 0.02 * breath], clavicle_r: [0, 0, 1, -0.02 * breath],
        spine_01: [[0, 1, 0, 0.05 * sway + h.yaw * 0.12], [1, 0, 0, Math.min(0, lift) * -0.5], [0, 0, 1, 0.03 * shift]],
        spine_02: [0, 0, 1, 0.018 * shift],
        neck_01: [[0, 1, 0, h.yaw * 0.26], [1, 0, 0, -h.pitch * 0.2], [0, 0, 1, -h.roll * 0.16]],
        head: [[0, 1, 0, h.yaw * 0.5], [1, 0, 0, -h.pitch * 0.38], [0, 0, 1, -h.roll * 0.3]],
      };
      for (const [bone, list] of Object.entries(g.rot)) add(rot, bone, list);
      return {
        aim, curl, together, thumb, noLook: noLook || g.noLook, rot, plant: clipLegs(),
        pivot: { x: 0.014 * shift * H / 1.5 + g.pivotX, dy: Math.max(0, lift) * 0.07 * H / 1.5, tilt: [[0, 0, 1, -0.025 * shift], [0, 1, 0, g.spin || 0]] },
      };
    }
    let current = spec();
    return {
      pose: () => current,
      step(dt) {
        if (MOTION.gestures) g = gesturer.update(dt, state.pose);
        current = spec();
      },
      cue: (name) => gesturer.cue(name),
      get solo() { return gesturer.solo; },
    };
  }

  function plainScene() {
    scene.add(rig.root);
    const g = gestures(true);
    rig.setPose(g.pose, 0);
    rig.update(0.016, 0);
    const headAt = rig.worldOf("head");
    return {
      frame() {
        const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
        const tall = H * 0.5, wide = H * 0.52;
        const dist = Math.max(tall / 2 / tan, wide / 2 / (tan * camera.aspect));
        const extra = Math.max(0, 2 * dist * tan - tall);
        const target = new THREE.Vector3(headAt.x, headAt.y - H * 0.05 - extra * 0.3, headAt.z);
        camera.position.set(target.x, target.y + H * 0.01, target.z + dist);
        camera.lookAt(target);
        camera.near = dist / 50; camera.far = dist * 20;
      },
      update(dt) { g.step(dt); cues.step(dt, true, state.pose); rig.update(dt, 0); },
      dispose() {},
    };
  }

  function roomScene() {
    renderer.toneMapping = THREE.NeutralToneMapping;
    scene.background = new THREE.Color(0x0b0c0e);
    let pmrem = null;
    if (extras[1]?.RoomEnvironment) {
      pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new extras[1].RoomEnvironment(), 0.04).texture;
    }
    const room = createRoom(roomG.scene, renderer);
    scene.add(room.model, room.lights, room.helper, rig.root);
    const fill = pmrem ? null : new THREE.AmbientLight(0xfff4ea, 1.25);
    if (fill) scene.add(fill);
    outline.room(room.model, room.moving || []);
    const merged = mergeStatic(room, extras[2]);
    const activities = buildActivities(room);
    rig.hairObstacle = room.model.getObjectByName("SM_Chair_Backrest");
    rig.floorY = 0;
    const say = (text) => opts.onSay?.(String(text || ""));
    const vig = document.createElement("div");
    vig.className = "stg-vignette";
    vig.style.cssText = "position:absolute;inset:0;pointer-events:none;opacity:0";
    canvas.after(vig);
    const gradeMul = document.createElement("div"), gradeScr = document.createElement("div");
    for (const [el, blend] of [[gradeMul, "multiply"], [gradeScr, "screen"]]) {
      el.className = "stg-grade";
      el.style.cssText = `position:absolute;inset:0;pointer-events:none;opacity:0;mix-blend-mode:${blend}`;
      canvas.after(el);
    }
    let gradeKey = "";
    const nightGrade = () => {
      const g = room.grade;
      if (!g) return;
      const key = g.k.toFixed(3);
      if (key === gradeKey) return;
      gradeKey = key;
      gradeMul.style.background = g.multiply; gradeScr.style.background = g.screen;
      gradeMul.style.opacity = g.k.toFixed(3); gradeScr.style.opacity = (g.k * g.screenAlpha).toFixed(3);
    };
    let vigKey = "";
    const vignette = () => {
      const v = room.vignette;
      if (!v) return;
      const key = v.a.toFixed(3) + v.color.getHexString();
      if (key === vigKey) return;
      vigKey = key;
      vig.style.opacity = v.a.toFixed(3);
      vig.style.background = v.a > 0 ? `radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0) 52%, #${v.color.getHexString()} 100%)` : "none";
    };
    const g = gestures(false);
    const clock = { shift: 0 };
    const fixedHour = () => (typeof style.time === "number" && isFinite(style.time) ? style.time : null);
    const targetHour = () => {
      const d = new Date(), f = fixedHour();
      return ((f ?? d.getHours() + d.getMinutes() / 60) + d.getSeconds() / 3600 * (f == null ? 1 : 0) + clock.shift + 240) % 24;
    };
    const tweenSecs = (hours) => Math.min(6, Math.max(1.5, Math.abs(hours) * 0.5));
    let shownHour = null, tween = null;
    const arc = (a, b) => ((b - a + 36) % 24) - 12;
    function stepHour(dt) {
      const want = targetHour();
      if (shownHour == null) { shownHour = want; return; }
      if (tween && Math.abs(arc(tween.to, want)) > 0.05) tween = null;
      if (!tween && Math.abs(arc(shownHour, want)) > 0.05) tween = { from: shownHour, span: arc(shownHour, want), to: want, t: 0 }, tween.secs = tweenSecs(tween.span);
      if (!tween) { shownHour = want; return; }
      tween.t = Math.min(1, tween.t + dt / tween.secs);
      const k = tween.t * tween.t * (3 - 2 * tween.t);
      shownHour = (tween.from + tween.span * k + 24) % 24;
      if (tween.t >= 1) { shownHour = want; tween = null; }
    }
    const hourNow = () => shownHour ?? targetHour();
    const dateNow = () => {
      const d = new Date(Date.now() + clock.shift * 3600e3);
      if (fixedHour() == null && !tween) return d;
      const h = hourNow();
      d.setHours(Math.floor(h), Math.floor((h % 1) * 60), 0);
      return d;
    };
    const director = createDirector({ rig, room, poses, activities, attendPose: g.pose, say, hour: hourNow, idleSeconds: MOTION.scene ? opts.idleSeconds || 180 : Infinity });

    const shadowTex = (() => {
      const c = document.createElement("canvas"); c.width = c.height = 64;
      const x = c.getContext("2d"), r = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, "rgba(0,0,0,0.42)"); r.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = r; x.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })();
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 1;
    const book = room.book;
    let holding = false;
    scene.add(shadow);
    const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
    const bedTop = room.spots.bedLie.pos[1] + 0.03;
    function props() {
      const pel = rig.worldOf("pelvis", va), head = rig.worldOf("head", vb);
      const lying = head.y - pel.y < 0.25;
      const onBed = director.surface === "bed", top = onBed ? (lying ? bedTop : director.position.y) : 0;
      shadow.position.set(lying ? (pel.x + head.x) / 2 : pel.x, top + 0.006, lying ? (pel.z + head.z) / 2 : pel.z);
      shadow.scale.set(lying ? 0.6 : 0.62, lying ? 1.7 : 0.62, 1);
      shadow.rotation.z = lying ? Math.atan2(head.x - pel.x, head.z - pel.z) : 0;
      if (!book) return;
      const want = director.prop === "book";
      if (want !== holding) {
        holding = want;
        if (want) scene.attach(book.closed);
        else {
          book.home.parent.attach(book.closed);
          book.closed.position.copy(book.home.pos); book.closed.quaternion.copy(book.home.q);
        }
      }
      const reading = want && director.phase === "loop";
      book.closed.visible = !reading;
      if (book.open) book.open.visible = reading;
      if (!want) return;
      const yaw = director.yaw;
      if (reading && book.open) {
        const l = rig.worldOf("hand_l", va), r = rig.worldOf("hand_r", vc);
        if (book.open.parent !== scene) scene.attach(book.open);
        book.open.position.addVectors(l, r).multiplyScalar(0.5).add(vc.set(Math.sin(yaw) * 0.02, -0.06, Math.cos(yaw) * 0.02));
        book.open.lookAt(head);
      } else {
        const l = rig.worldOf("hand_r", va);
        book.closed.position.set(l.x + Math.sin(yaw) * 0.03, l.y + 0.02, l.z + Math.cos(yaw) * 0.03);
        book.closed.rotation.set(0, yaw + Math.PI / 2, 0);
      }
    }

    const home = room.home, anchor = new THREE.Vector3(home.pos[0], H * 0.8, home.pos[1]);
    const cam = { yaw: 0, pitch: 0.06, zoom: 1, yawNow: 0, pitchNow: 0.06, distNow: 0, base: 1.6, fov: 30, wide: 0 };
    const KNEE = 0.5;
    const hemP = new THREE.Vector3(), chestV = new THREE.Vector3();
    const lowest = (dist) => Math.asin(clamp((KNEE - anchor.y) / Math.max(dist, 0.3), -0.95, 0));
    function safeY(pos) {
      rig.worldOf("pelvis", hemP);
      const d = Math.hypot(pos.x - hemP.x, pos.z - hemP.z), chest = hemP.y + 0.35;
      return Math.max(KNEE, THREE.MathUtils.lerp(chest, KNEE, THREE.MathUtils.smoothstep(d, 0.6, 1.2)));
    }
    const MIN_NEAR = 0.85, MIN_LOW = 1.4;
    function keepAway(pos, box) {
      rig.worldOf("pelvis", hemP); rig.worldOf("spine_03", chestV);
      const lowness = clamp((chestV.y - pos.y) / Math.max(0.2, chestV.y - KNEE), 0, 1);
      const need = MIN_NEAR + (MIN_LOW - MIN_NEAR) * lowness;
      let dx = pos.x - hemP.x, dz = pos.z - hemP.z;
      const d = Math.hypot(dx, dz);
      if (d >= need) return;
      if (d < 1e-3) { dx = Math.sin(home.yaw); dz = Math.cos(home.yaw); } else { dx /= d; dz /= d; }
      pos.x = clamp(hemP.x + dx * need, box.min.x, box.max.x);
      pos.z = clamp(hemP.z + dz * need, box.min.z, box.max.z);
    }
    const focus = new THREE.Vector3(), target = new THREE.Vector3(), dir = new THREE.Vector3();
    function focusOf(out) {
      const head = rig.worldOf("head", out);
      if (director.upright) {
        const hy = Math.max(rig.worldOf("hand_l", vc).y, rig.worldOf("hand_r", vc).y);
        const low = clamp((head.y - camera.position.y - 0.3) / 0.35, 0, 1);
        head.y += Math.max(0, hy - head.y) * 0.55 - H * 0.1 + low * H * 0.08;
      } else head.lerp(rig.worldOf("pelvis", vc), 0.5);
      return head;
    }
    function placeCamera(dt, snap) {
      const k = snap ? 1 : 1 - Math.exp(-dt * 9);
      const dist = clamp(cam.base * cam.zoom, 0.9, 2.6);
      cam.pitch = Math.max(cam.pitch, lowest(dist));
      cam.yawNow += (cam.yaw - cam.yawNow) * k; cam.pitchNow += (cam.pitch - cam.pitchNow) * k; cam.distNow += (dist - cam.distNow) * k;
      const a = home.yaw + cam.yawNow, cp = Math.cos(cam.pitchNow);
      dir.set(Math.sin(a) * cp, Math.sin(cam.pitchNow), Math.cos(a) * cp);
      let far = cam.distNow;
      const b = room.inner;
      for (const ax of ["x", "y", "z"]) {
        if (dir[ax] > 1e-6) far = Math.min(far, (b.max[ax] - anchor[ax]) / dir[ax]);
        else if (dir[ax] < -1e-6) far = Math.min(far, (b.min[ax] - anchor[ax]) / dir[ax]);
      }
      camera.position.copy(anchor).addScaledVector(dir, Math.max(0.3, far));
      keepAway(camera.position, b);
      camera.position.y = clamp(Math.max(camera.position.y, safeY(camera.position)), b.min.y, b.max.y);
      keepAway(camera.position, b);
      focusOf(focus);
      if (snap) target.copy(focus); else target.lerp(focus, 1 - Math.exp(-dt * 4));
      camera.lookAt(target);
      const wide = director.state === "auto" ? 1 : 0;
      if (snap) cam.wide = wide; else cam.wide += (wide - cam.wide) * (1 - Math.exp(-dt * 2.2));
      const fov = cam.fov + 20 * cam.wide;
      if (Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    }

    canvas.style.touchAction = "none";
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const touches = new Map(), turn = {};
    let moved = 0, pinch = 0;
    const span = () => { const [a, b] = [...touches.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    const onDown = (e) => {
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size === 1) moved = 0; else { moved = 99; pinch = span(); }
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    };
    const onMove = (e) => {
      const was = touches.get(e.pointerId);
      if (!was) return;
      const dx = e.clientX - was[0], dy = e.clientY - was[1];
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size >= 2) {
        const now = span();
        if (pinch > 0 && now > 0) cam.zoom = clamp(cam.zoom * pinch / now, 0.9 / cam.base, 2.6 / cam.base);
        pinch = now;
        return;
      }
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved < 8) return;
      cam.yaw = clamp(cam.yaw - dx * 0.005, -0.7, 0.7);
      cam.pitch = clamp(cam.pitch + dy * 0.004, lowest(clamp(cam.base * cam.zoom, 0.9, 2.6)), 0.35);
    };
    const onUp = (e) => {
      const had = touches.delete(e.pointerId);
      if (!had || touches.size || moved >= 8 || e.type === "pointercancel") return;
      const r = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const herT = rig.hit(ray.ray), hit = ray.intersectObjects(room.meshes, false)[0];
      const talking = !!state.pose && (state.pose.state === "speaking" || state.pose.state === "thinking");
      if (herT < (hit ? hit.distance + 0.6 : Infinity)) {
        if (talking || !MOTION.scene) return;
        if (director.react("pat")) { opts.onReact?.("pat"); say(PAT_LINES[Math.floor(Math.random() * PAT_LINES.length)]); }
        else director.userActive();
        return;
      }
      const what = hit && room.menuOf(hit.object);
      const night = hourNow() >= 23 || hourNow() < 6;
      const ids = what === "bed" ? [night ? "sleep" : "read"] : ASK[what];
      if (!ids || talking || !MOTION.scene) return;
      turn[what] = ((turn[what] ?? -1) + 1) % ids.length;
      director.request(ids[turn[what]]);
    };
    const onWheel = (e) => { e.preventDefault(); cam.zoom = clamp(cam.zoom * Math.exp(e.deltaY * 0.0012), 0.9 / cam.base, 2.6 / cam.base); };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    let first = true, lastState = director.state;
    return {
      frame() {
        cam.fov = 30 + Math.max(0, 1.1 - camera.aspect) * 20;
        camera.fov = cam.fov + 20 * cam.wide;
        const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
        cam.base = clamp(Math.max(H * 0.62 / 2 / tan, H * 0.5 / 2 / (tan * camera.aspect)), 0.9, 2.6);
        cam.zoom = clamp(cam.zoom, 0.9 / cam.base, 2.6 / cam.base);
        camera.near = 0.05; camera.far = 40;
        if (!first) placeCamera(0, true);
      },
      update(dt) {
        stepHour(dt);
        const p = state.pose, active = !!p && (p.state === "speaking" || p.state === "thinking");
        g.step(dt);
        const facing = director.state === "attend" || (director.state === "return" && director.upright);
        rig.look = facing && cues.looking() ? camera.position : null;
        if (director.sleeping) rig.setMorph(rig.blinkName, 1);
        cues.step(dt, director.state === "attend", p);
        if (director.state === "attend" && lastState === "return") cues.motion("wave");
        rig.tailFloorY = director.surface === "bed" ? bedTop : 0;
        director.update(dt, active);
        if (director.sleeping && own.emo?.kind !== "zzz") ownEmote("zzz", Infinity);
        else if (!director.sleeping && own.emo?.kind === "zzz" && own.emo.hold === Infinity) own.emo.hold = own.emo.t;
        if (director.state === "return" && lastState === "auto" && !director.sleeping) ownEmote("exclaim", 1.6);
        lastState = director.state;
        const hr = hourNow(), act = director.phase === "loop" ? activities[director.activity] : null;
        const atDesk = !!act && (!!act.lamp || !!act.screen), lateNight = hr >= 23 || hr < 5.5;
        rig.setTint(room.setTime(hr * 60, {
          lampOn: !director.sleeping && !lateNight && (hr >= 19.5 || (atDesk && (hr >= 17.3 || hr < 7.2))),
          lampNear: atDesk,
          screenOn: !!act && !!act.screen,
        }, scene));
        room.screen?.update(dt, director.sleeping ? "off" : act?.screen ? "work" : "idle", dateNow());
        room.update?.(dt);
        vignette();
        nightGrade();
        props();
        placeCamera(dt, first);
        first = false;
      },
      doing: () => director.label,
      talkReady: () => director.talkReady(),
      userActive: () => director.userActive(),
      setIdle: (seconds) => { if (MOTION.scene) director.idleSeconds = seconds; },
      debug: { director, room, cam, clock, gestures: g },
      dispose() {
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerup", onUp);
        canvas.removeEventListener("pointercancel", onUp);
        canvas.removeEventListener("wheel", onWheel);
        vig.remove(); gradeMul.remove(); gradeScr.remove();
        room.lights.traverse((o) => { if (o.isMesh || o.isPoints) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } });
        shadow.geometry.dispose(); shadow.material.dispose(); shadowTex.dispose();
        merged.forEach((m) => { m.geometry.dispose(); if (m.userData.ownMaterial) m.material.dispose(); });
        scene.environment?.dispose(); pmrem?.dispose();
        roomG.scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach((m) => { for (const v of Object.values(m)) if (v && v.isTexture) v.dispose(); m.dispose(); }); } });
      },
    };
  }

  function mergeStatic(room, utils) {
    const out = [];
    if (!utils?.mergeGeometries) return out;
    room.model.updateMatrixWorld(true);
    const moving = new Set();
    for (const part of room.moving || []) part?.traverse((o) => moving.add(o));
    const groups = new Map();
    room.model.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || Array.isArray(o.material) || moving.has(o) || !o.visible || o.morphTargetInfluences?.length) return;
      (groups.get(o.material) || groups.set(o.material, []).get(o.material)).push(o);
    });
    for (const [mat, list] of groups) {
      if (list.length < 2) continue;
      try {
        const keep = ["position", "normal", "uv", "uv1", "color"].filter((a) => list.every((o) => o.geometry.attributes[a]));
        if (mat.vertexColors && !keep.includes("color")) continue;
        let look = mat;
        if (mat.aoMap && mat.aoMap.channel === 1 && !keep.includes("uv1")) { look = mat.clone(); look.aoMap = null; }
        const geos = list.map((o) => {
          let g = o.geometry.clone();
          for (const a of Object.keys(g.attributes)) if (!keep.includes(a)) g.deleteAttribute(a);
          if (g.index) g = g.toNonIndexed();
          g.applyMatrix4(o.matrixWorld);
          return g;
        });
        const one = utils.mergeGeometries(geos, false);
        geos.forEach((g) => g.dispose());
        if (!one) continue;
        const mesh = new THREE.Mesh(one, look);
        mesh.userData.ownMaterial = look !== mat;
        mesh.matrixAutoUpdate = false;
        scene.add(mesh);
        list.forEach((o) => { o.visible = false; });
        out.push(mesh);
      } catch {}
    }
    return out;
  }

  const gov = { scale: 1, t: 0, frames: 0, since: 0, tried: null, off: false, last: 0 };
  function govern() {
    const now = performance.now(), gap = gov.last ? (now - gov.last) / 1000 : 0;
    gov.last = now;
    if (style.quality !== "auto" || low || gov.off) return;
    if (document.hidden || gap > 0.5) { gov.t = 0; gov.frames = 0; gov.since = Math.min(gov.since, 4); return; }
    gov.since += gap;
    if (gov.since < 6) return;
    gov.t += gap; gov.frames++;
    if (gov.t < 2.5) return;
    const fps = gov.frames / gov.t;
    gov.t = 0; gov.frames = 0;
    if (gov.tried) {
      if (fps < gov.tried.fps * 1.12) { gov.scale = gov.tried.scale; gov.off = true; resize(size.w, size.h); return; }
      gov.tried = null;
    }
    if (fps < 24 && gov.scale > 0.7) { gov.tried = { fps, scale: gov.scale }; gov.scale *= 0.85; resize(size.w, size.h); }
  }
  const size = { w: 0, h: 0 }, headPos = new THREE.Vector3();
  function resize(w, h) {
    if (!w || !h) return;
    size.w = w; size.h = h;
    const cap = Math.min(window.devicePixelRatio || 1, Q.pr + (wantRoom ? 0 : 0.25)) * gov.scale;
    renderer.setPixelRatio(Math.min(cap, Math.sqrt(Q.px * (wantRoom ? 1 : 1.4) / (w * h))));
    renderer.setSize(w, h, false);
    const pr = renderer.getPixelRatio();
    outline.setSize(w * pr, h * pr, Q.mask === 2 || (Q.mask === "fit" && w * h * pr * pr <= MASK_FIT) ? 2 : 1);
    camera.aspect = w / h;
    scenePart.frame();
    camera.updateProjectionMatrix();
  }
  resize(canvas.clientWidth || 300, canvas.clientHeight || 300);

  return {
    morphs: rig.morphs,
    scene: wantRoom ? "room" : "plain",
    get quality() { return qName; },
    get resolutionScale() { return gov.scale; },
    gpu,
    setMorph(name, weight) { if (lookKeys.has(name)) fromExpr[name] = weight; else rig.setMorph(name, weight); },
    setHead(yaw, pitch, roll) { state.head = { yaw, pitch, roll }; },
    setLook(x, y) { state.look = { x, y }; },
    setPose(pose) { state.pose = pose; },
    playClip(name) { return cues.motion(name); },
    setStyle(next) {
      const merged = { ...DEFAULT_STYLE, ...(next || {}) };
      const same = (merged.scene === "room" && !!def.room) === wantRoom;
      const auto0 = style.quality === "auto";
      style = merged;
      const q = level();
      if (QUALITY[q].msaa !== Q0.msaa || (wantRoom && QUALITY[q].env !== Q0.env)) return false;
      if (q !== qName || auto0 !== (style.quality === "auto")) {
        qName = q; Q = QUALITY[q];
        Object.assign(gov, { scale: 1, t: 0, frames: 0, since: 0, tried: null, off: false });
        resize(size.w, size.h);
      }
      rig.applyStyle(styled());
      return same;
    },
    doing() { return scenePart.doing ? scenePart.doing() : ""; },
    talkReady() { return scenePart.talkReady ? scenePart.talkReady() : true; },
    userActive() { scenePart.userActive?.(); },
    setIdle(seconds) { scenePart.setIdle?.(seconds); },
    debug: { ...(scenePart.debug || {}), rig, scene, camera, renderer, cues },
    update(dt) { state.t += dt; scenePart.update(dt); stepOwn(dt); applyLook(); govern(); },
    render() {
      rig.viewFrom?.(camera.position);
      const st = styled();
      const pr = renderer.getPixelRatio(), lw = st.width >= 0.35 ? clamp(st.width, 0.4, 3) : 1;
      renderer.getDrawingBufferSize(inkUniforms.uInkView.value);
      inkUniforms.uInkPx.value = lw * pr;
      inkUniforms.uInkRef.value = 2;
      renderer.render(scene, camera);
      rig.worldOf("head", headPos);
      if (Q.room && style.lines !== "off" && style.outline !== false && scenePart.debug?.room) {
        outline.render(scene, camera, 0.77 * lw * pr, st.color || "#4a0c22", 1, 2);
      }
      const e = emotes && emoteNow();
      if (e) {
        emotes.update(e, headPos, camera);
        const auto = renderer.autoClear, tone = renderer.toneMapping;
        renderer.autoClear = false; renderer.toneMapping = THREE.NoToneMapping;
        renderer.render(emotes.scene, camera);
        renderer.autoClear = auto; renderer.toneMapping = tone;
      }
    },
    emote(kind, hold) { ownEmote(kind, hold); },
    resize,
    dispose() { scenePart.dispose(); outline.dispose(); emotes?.dispose(); rig.dispose(); renderer.dispose(); renderer.forceContextLoss(); },
  };
}

export default { load };
