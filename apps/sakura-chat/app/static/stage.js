(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.NSLMStage = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const SELF = typeof document !== "undefined" && document.currentScript ? document.currentScript.src : "";

  const EMOTIONS = ["neutral", "happy", "sad", "angry", "surprised", "relaxed", "shy", "worried", "playful", "sleepy", "serious", "love"];
  const STATES = ["idle", "listening", "thinking", "speaking"];
  const STATE_HOLD = 0.3;
  const MOTIONS = {
    nod: { seconds: 0.9, at: (t) => ({ pitch: -0.55 * Math.sin(t * Math.PI * 2) * (1 - t) }) },
    shake: { seconds: 1.0, at: (t) => ({ yaw: 0.6 * Math.sin(t * Math.PI * 3) * (1 - t) }) },
    tilt: { seconds: 1.2, at: (t) => ({ roll: 0.5 * Math.sin(t * Math.PI) }) },
    bow: { seconds: 1.4, at: (t) => ({ pitch: -0.9 * Math.sin(t * Math.PI), lift: -0.25 * Math.sin(t * Math.PI) }) },
    wave: { seconds: 1.4, at: (t) => ({ roll: 0.25 * Math.sin(t * Math.PI * 4) * Math.sin(t * Math.PI), wave: Math.sin(t * Math.PI) }) },
    jump: { seconds: 0.7, at: (t) => ({ lift: Math.sin(t * Math.PI) }) },
  };
  const EMOJI = { neutral: "", happy: "😊", sad: "😢", angry: "😠", surprised: "😲", relaxed: "😌", shy: "😳", worried: "😟", playful: "😜", sleepy: "😴", serious: "🤔", love: "🥰" };
  const LABEL = { neutral: "平靜", happy: "開心", sad: "難過", angry: "生氣", surprised: "驚訝", relaxed: "放鬆", shy: "害羞", worried: "擔心", playful: "調皮", sleepy: "想睡", serious: "認真", love: "喜歡" };
  const STATE_LABEL = { idle: "", listening: "正在聽…", thinking: "正在想…", speaking: "正在說話" };

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const approach = (now, want, k) => now + (want - now) * clamp(k, 0, 1);

  const INK = "#4a0c22";
  const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${body}</svg>`;
  const BUBBLE = `<path d="M64 12c28 0 50 17 50 39s-22 39-50 39c-5 0-9-.5-13-1.5L30 102l5-16C21 79 14 66 14 51 14 29 36 12 64 12z" fill="#fff" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>`;
  const inked = (d, color, w = 11, cap = "round") => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w + 7}" stroke-linecap="${cap}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="${cap}" stroke-linejoin="round"/>`;
  const dots = (n) => svg(BUBBLE + [44, 64, 84].slice(0, n).map((x) => `<circle cx="${x}" cy="52" r="7.5" fill="#8c6278"/>`).join(""));
  const EMOTE_ART = {
    question: svg(BUBBLE + `<path d="M50 40c1-9 8-13 15-13 9 0 15 6 15 13 0 6-3 9-8 12-4 3-6 5-6 10v1" fill="none" stroke="#e8577d" stroke-width="10" stroke-linecap="round"/><circle cx="66" cy="74" r="6.5" fill="#e8577d"/>`),
    exclaim: svg(BUBBLE + `<path d="M64 27v29" stroke="#f0862a" stroke-width="12" stroke-linecap="round"/><circle cx="64" cy="72" r="7" fill="#f0862a"/>`),
    dots1: dots(1), dots2: dots(2), dots3: dots(3),
    sweat: svg(`<path d="M64 12C53 38 34 56 34 78a30 30 0 0 0 60 0c0-22-19-40-30-66z" fill="#a9dcff" stroke="#3d5f8f" stroke-width="6" stroke-linejoin="round"/><path d="M49 78c0 8 5 14 12 16" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/>`),
    anger: svg(inked("M22 52c15 0 28-12 28-28", "#e8364c") + inked("M76 24c0 16 13 28 28 28", "#e8364c") + inked("M104 76c-15 0-28 12-28 28", "#e8364c") + inked("M50 104c0-16-13-28-28-28", "#e8364c")),
    heart: svg(`<path d="M64 108C30 84 14 66 14 44c0-16 12-28 27-28 10 0 18 5 23 13 5-8 13-13 23-13 15 0 27 12 27 28 0 22-16 40-50 64z" fill="#ff7eab" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/><ellipse cx="40" cy="40" rx="10" ry="6" fill="#fff" opacity=".85" transform="rotate(-35 40 40)"/>`),
    note: svg(inked("M50 92V30l50-14v60", "#ff8fbf", 9) + `<ellipse cx="38" cy="94" rx="15" ry="11" fill="#ff8fbf" stroke="${INK}" stroke-width="6" transform="rotate(-20 38 94)"/><ellipse cx="88" cy="80" rx="15" ry="11" fill="#ff8fbf" stroke="${INK}" stroke-width="6" transform="rotate(-20 88 80)"/>`),
    zzz: svg(inked("M14 40h34L14 82h34", "#8db6ff", 9) + inked("M62 58h24L62 88h24", "#8db6ff", 8) + inked("M96 76h16L96 98h16", "#8db6ff", 7)),
    sparkle: svg(`<path d="M58 10c4 30 16 42 46 46-30 4-42 16-46 46-4-30-16-42-46-46 30-4 42-16 46-46z" fill="#ffe36b" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/><path d="M102 82c2 10 6 14 16 16-10 2-14 6-16 16-2-10-6-14-16-16 10-2 14-6 16-16z" fill="#fff3a8" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`),
  };
  const EMOTES = ["question", "exclaim", "dots", "sweat", "anger", "heart", "note", "zzz", "sparkle"];
  const EXPR_EMOTE = { happy: "note", love: "heart", angry: "anger", worried: "sweat", shy: "sweat", surprised: "exclaim", sleepy: "zzz", playful: "sparkle", sad: "dots" };
  const EMOTE_FADE = 0.35;
  const backOut = (x) => { const c = 1.9; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
  function emoteMotion(kind, age, hold) {
    let scale = age < 0.22 ? backOut(age / 0.22) : 1, dx = 0, dy = 0, rot = 0, art = kind;
    let opacity = Math.min(1, age / 0.08) * (hold === Infinity ? 1 : clamp((hold + EMOTE_FADE - age) / EMOTE_FADE, 0, 1));
    if (kind === "question") rot = Math.sin(age * 5) * 0.13;
    else if (kind === "exclaim") dy = age < 0.6 ? -Math.abs(Math.sin(age * 10.5)) * 0.14 : 0;
    else if (kind === "dots") art = "dots" + (1 + (Math.floor(age / 0.32) % 3));
    else if (kind === "sweat") dy = Math.min(age, 1.4) * 0.1;
    else if (kind === "anger") scale *= 1 + 0.13 * Math.abs(Math.sin(age * 7));
    else if (kind === "heart") { dy = -age * 0.07; scale *= 1 + 0.06 * Math.sin(age * 6); }
    else if (kind === "note") { dy = -age * 0.09; dx = Math.sin(age * 3) * 0.08; rot = Math.sin(age * 3) * 0.2; }
    else if (kind === "sparkle") { rot = age * 1.1; scale *= 0.92 + 0.12 * Math.sin(age * 8); }
    else if (kind === "zzz") {
      const ph = (age % 1.9) / 1.9;
      dy = -ph * 0.55; dx = ph * 0.22; scale = 0.65 + 0.45 * ph; opacity *= Math.sin(ph * Math.PI);
    }
    return { art, scale, dx, dy, rot, opacity };
  }

  class Performer {
    constructor({ random = Math.random } = {}) {
      this.random = random;
      this.state = "idle";
      this.expr = { neutral: 1 };
      this.exprWant = "neutral";
      this.exprHold = 0;
      this.exprBase = "neutral";
      this.mouth = 0; this.mouthWant = 0; this.mouthFed = 0;
      this.talk = null;
      this.viseme = 0; this.visemeT = 0;
      this.blink = 0; this.blinkK = 0; this.blinkT = 1.5 + this.random() * 3;
      this.look = { x: 0, y: 0 }; this.lookWant = null;
      this.t = 0;
      this.motion = null;
      this.wander = { x: 0, y: 0, t: 0 };
      this.emo = null;
      this.emoSeq = 0; this.emoAutoAt = -99; this.thinkSince = 0;
      this.stateWant = "idle"; this.stateAt = 0;
    }

    setState(state) {
      if (!STATES.includes(state) || state === this.stateWant) return;
      this.stateWant = state; this.stateAt = this.t;
      if (state === "speaking") this.applyState(state);
    }

    applyState(state) {
      if (state === "thinking" && this.state !== "thinking") this.thinkSince = this.t;
      this.state = state;
    }

    setExpression(name, { hold = 0, base = false } = {}) {
      if (!EMOTIONS.includes(name)) return false;
      const changed = name !== this.exprWant;
      if (base) this.exprBase = name;
      this.exprWant = name;
      this.exprHold = base ? 0 : hold;
      const kind = EXPR_EMOTE[name];
      if (changed && !base && kind && !this.emo && this.t - this.emoAutoAt > 4) { this.emote(kind); this.emo.auto = true; this.emoAutoAt = this.t; }
      return true;
    }

    emote(kind, { hold = 2.4 } = {}) {
      if (kind === null) { if (this.emo) this.emo.hold = Math.min(this.emo.hold, this.emo.t); return true; }
      if (!EMOTES.includes(kind)) return false;
      this.emo = { kind, t: 0, hold, seq: ++this.emoSeq, auto: false };
      return true;
    }

    setMouth(level) { this.mouthWant = clamp(Number(level) || 0, 0, 1); this.mouthFed = 0.25; this.talk = null; }

    speak(text, { rate = 1 } = {}) {
      const s = String(text || "").replace(/（[^（）]*）|\([^()]*\)/g, "");
      let seconds = 0;
      for (const ch of s) seconds += /[，、,]/.test(ch) ? 0.22 : /[。！？!?…～~\n]/.test(ch) ? 0.38 : /\s/.test(ch) ? 0.05 : /[\x00-\x7f]/.test(ch) ? 0.07 : 0.19;
      seconds = seconds / Math.max(0.3, rate);
      this.talk = seconds > 0 ? { left: seconds, beat: 0, open: 0 } : null;
      if (seconds > 0) this.utter = { n: (this.utter?.n || 0) + 1, text: s, seconds };
      return seconds;
    }

    stopSpeaking() { this.talk = null; this.mouthWant = 0; this.mouthFed = 0; }

    lookAt(x, y) { this.lookWant = x === null || x === undefined ? null : { x: clamp(x, -1, 1), y: clamp(y || 0, -1, 1) }; }

    play(name) { if (!MOTIONS[name]) return false; this.motion = { name, t: 0 }; return true; }

    tick(dt) {
      dt = clamp(dt, 0, 0.25);
      this.t += dt;
      if (this.stateWant !== this.state && this.t - this.stateAt >= STATE_HOLD) this.applyState(this.stateWant);
      if (this.exprHold > 0) { this.exprHold -= dt; if (this.exprHold <= 0) this.exprWant = this.exprBase; }
      const k = dt * 6;
      for (const name of new Set([...Object.keys(this.expr), this.exprWant])) {
        const v = approach(this.expr[name] || 0, name === this.exprWant ? 1 : 0, k);
        if (v < 0.004 && name !== this.exprWant) delete this.expr[name]; else this.expr[name] = v;
      }
      this.blinkT -= dt;
      if (this.blinkT <= 0) { this.blinkK = 1; this.blinkT = 2.5 + this.random() * 4; }
      this.blinkK = Math.max(0, this.blinkK - dt * 7);
      this.blink = Math.max(Math.sin(Math.min(1, this.blinkK) * Math.PI), (this.expr.sleepy || 0) * 0.5);
      if (this.mouthFed > 0) { this.mouthFed -= dt; if (this.mouthFed <= 0) this.mouthWant = 0; }
      else if (this.talk) {
        this.talk.left -= dt; this.talk.beat -= dt;
        if (this.talk.beat <= 0) { this.talk.open = this.talk.open > 0.2 ? 0.08 : 0.45 + this.random() * 0.5; this.talk.beat = 0.07 + this.random() * 0.07; }
        this.mouthWant = this.talk.open;
        if (this.talk.left <= 0) { this.talk = null; this.mouthWant = 0; }
      }
      this.mouth = approach(this.mouth, this.mouthWant, dt * (this.mouthWant > this.mouth ? 26 : 16));
      if (this.mouth > 0.12) { this.visemeT -= dt; if (this.visemeT <= 0) { this.viseme = (this.viseme + 1 + Math.floor(this.random() * 3)) % 5; this.visemeT = 0.09 + this.random() * 0.08; } }
      this.wander.t -= dt;
      if (this.wander.t <= 0) { this.wander = { x: (this.random() - 0.5) * 0.5, y: (this.random() - 0.5) * 0.3, t: 1.5 + this.random() * 3 }; }
      const base = this.state === "thinking" ? { x: 0.35, y: 0.45 } : this.state === "listening" ? { x: 0, y: 0 } : this.wander;
      const want = this.lookWant || base;
      this.look.x = approach(this.look.x, want.x, dt * 5); this.look.y = approach(this.look.y, want.y, dt * 5);
      const breath = 0.5 + 0.5 * Math.sin(this.t * 1.7);
      const sway = Math.sin(this.t * 0.6) * 0.5 + Math.sin(this.t * 0.23) * 0.5;
      const head = { yaw: this.look.x * 0.45 + sway * 0.06, pitch: this.look.y * 0.35 + this.mouth * 0.06, roll: sway * 0.05 + (this.state === "thinking" ? 0.18 : 0) };
      const body = { breath, sway: sway * 0.5, lift: 0 };
      let wave = 0, motion = null;
      if (this.motion) {
        const m = MOTIONS[this.motion.name];
        this.motion.t += dt / m.seconds;
        if (this.motion.t >= 1) this.motion = null;
        else {
          const d = m.at(this.motion.t);
          head.yaw += d.yaw || 0; head.pitch += d.pitch || 0; head.roll += d.roll || 0; body.lift += d.lift || 0; wave = d.wave || 0;
          motion = this.motion.name;
        }
      }
      const top = Object.entries(this.expr).sort((a, b) => b[1] - a[1])[0][0];
      if (this.state === "thinking" && this.t - this.thinkSince > 0.5 && (!this.emo || (this.emo.auto && this.emo.kind !== "dots"))) {
        this.emote("dots", { hold: Infinity }); this.emo.auto = true; this.emo.think = true;
      }
      if (this.emo?.think && this.state !== "thinking") this.emo.hold = Math.min(this.emo.hold, this.emo.t);
      if (this.emo) { this.emo.t += dt; if (this.emo.t > this.emo.hold + EMOTE_FADE) this.emo = null; }
      const emote = this.emo ? { kind: this.emo.kind, age: this.emo.t, hold: this.emo.hold, seq: this.emo.seq } : null;
      return {
        emote,
        utter: this.utter,
        state: this.state, expression: { ...this.expr }, top, blink: this.blink, mouth: this.mouth, viseme: this.viseme,
        look: { ...this.look }, head: { yaw: clamp(head.yaw, -1, 1), pitch: clamp(head.pitch, -1, 1), roll: clamp(head.roll, -1, 1) }, body, wave, motion,
      };
    }
  }

  const LIVE2D_EXPR = {
    neutral: {},
    happy: { ParamMouthForm: 1, ParamEyeLSmile: 1, ParamEyeRSmile: 1, ParamCheek: 0.3, ParamBrowLY: 0.3, ParamBrowRY: 0.3 },
    sad: { ParamMouthForm: -0.8, ParamBrowLY: -0.6, ParamBrowRY: -0.6, ParamBrowLAngle: -0.6, ParamBrowRAngle: -0.6, EyeOpen: -0.2 },
    angry: { ParamMouthForm: -0.6, ParamBrowLY: -0.5, ParamBrowRY: -0.5, ParamBrowLAngle: 0.8, ParamBrowRAngle: 0.8, EyeOpen: -0.1 },
    surprised: { ParamBrowLY: 0.9, ParamBrowRY: 0.9, EyeOpen: 0.25, ParamMouthOpenY: 0.35 },
    relaxed: { ParamMouthForm: 0.5, ParamEyeLSmile: 0.6, ParamEyeRSmile: 0.6, EyeOpen: -0.25 },
    shy: { ParamCheek: 1, ParamMouthForm: 0.3, ParamBrowLY: -0.2, ParamBrowRY: -0.2, ParamEyeBallY: -0.4 },
    worried: { ParamMouthForm: -0.4, ParamBrowLY: 0.2, ParamBrowRY: 0.2, ParamBrowLAngle: -0.8, ParamBrowRAngle: -0.8 },
    playful: { ParamMouthForm: 0.9, ParamEyeLSmile: 1, EyeOpenL: -0.9, ParamBrowRY: 0.4 },
    sleepy: { EyeOpen: -0.55, ParamMouthForm: 0.1, ParamBrowLY: -0.3, ParamBrowRY: -0.3 },
    serious: { ParamMouthForm: -0.2, ParamBrowLY: -0.3, ParamBrowRY: -0.3, ParamBrowLAngle: 0.3, ParamBrowRAngle: 0.3 },
    love: { ParamMouthForm: 1, ParamEyeLSmile: 1, ParamEyeRSmile: 1, ParamCheek: 0.8 },
  };

  function live2dParams(pose) {
    const p = {};
    const add = (id, v) => { p[id] = (p[id] || 0) + v; };
    let eyeL = 0, eyeR = 0;
    for (const [name, w] of Object.entries(pose.expression)) {
      for (const [id, v] of Object.entries(LIVE2D_EXPR[name] || {})) {
        if (id === "EyeOpen") { eyeL += v * w; eyeR += v * w; }
        else if (id === "EyeOpenL") eyeL += v * w;
        else if (id === "EyeOpenR") eyeR += v * w;
        else add(id, v * w);
      }
    }
    const open = 1 - pose.blink;
    p.ParamEyeLOpen = clamp((1 + eyeL) * open, 0, 1.3);
    p.ParamEyeROpen = clamp((1 + eyeR) * open, 0, 1.3);
    p.ParamMouthOpenY = clamp((p.ParamMouthOpenY || 0) + pose.mouth, 0, 1);
    p.ParamAngleX = pose.head.yaw * 30; p.ParamAngleY = pose.head.pitch * 30; p.ParamAngleZ = pose.head.roll * 30;
    p.ParamBodyAngleX = pose.body.sway * 10; p.ParamBodyAngleY = pose.body.lift * 10; p.ParamBreath = pose.body.breath;
    p.ParamEyeBallX = clamp((p.ParamEyeBallX || 0) + pose.look.x, -1, 1);
    p.ParamEyeBallY = clamp((p.ParamEyeBallY || 0) + pose.look.y, -1, 1);
    return p;
  }

  const MORPH_PRESETS = {
    vrm: {
      blink: "blink", visemes: ["aa", "ih", "ou", "ee", "oh"],
      mouthGain: { aa: 0.4, ih: 0.55, ou: 0.55, ee: 0.55, oh: 0.5 },
      expr: {
        happy: { happy: 1 }, sad: { sad: 1 }, angry: { angry: 1 }, surprised: { surprised: 1, surprised_mouth: 1 }, relaxed: { relaxed: 1 },
        shy: { relaxed: 0.5, happy: 0.3 }, worried: { sad: 0.5 }, playful: { happy: 0.8, blinkLeft: 1 }, sleepy: { relaxed: 0.6, blink: 0.5 },
        serious: { angry: 0.2 }, love: { happy: 1 }, neutral: {},
      },
    },
    v40: {
      blink: "V40_Blink", visemes: ["V40_A", "V40_I", "V40_U", "V40_E", "V40_O"],
      expr: {
        neutral: { V40_Smile: 0.12 }, happy: { V40_Joy: 0.75, Ear_Alert_L: 0.5, Ear_Alert_R: 0.5 }, sad: { V40_Sad: 0.7, Ear_Relax_L: 1, Ear_Relax_R: 1 },
        angry: { V40_Sad: 0.3, Ear_Forward_L: 0.8, Ear_Forward_R: 0.8 }, surprised: { V40_Surprised: 0.8, Ear_Alert_L: 1, Ear_Alert_R: 1 },
        relaxed: { V40_SmileClosed: 1, Ear_Relax_L: 0.8, Ear_Relax_R: 0.8 }, shy: { V40_Smile: 0.4, V40_LookDown: 0.4, Ear_Relax_L: 0.5, Ear_Relax_R: 0.5 },
        worried: { V40_Sad: 0.4, Ear_Relax_L: 0.6, Ear_Relax_R: 0.6 }, playful: { V40_Smile: 0.65, Ear_Alert_L: 0.6 },
        sleepy: { V40_Blink: 0.45, Ear_Relax_L: 0.6, Ear_Relax_R: 0.6 }, serious: { V40_Smile: 0.08, V40_LookDown: 0.35, Ear_Forward_L: 0.5, Ear_Forward_R: 0.5 },
        love: { V40_Joy: 0.6, V40_SmileClosed: 0.4, Ear_Relax_L: 0.5, Ear_Relax_R: 0.5 },
      },
    },
    generic: { blink: "blink", visemes: ["mouthOpen", "mouthOpen", "mouthOpen", "mouthOpen", "mouthOpen"], expr: {} },
  };

  function pickMorphPreset(morphs) {
    const names = new Set(morphs || []);
    if (names.has("V40_Blink") || names.has("V40_Smile")) return "v40";
    if (names.has("happy") || names.has("aa") || names.has("blink")) return "vrm";
    return "generic";
  }

  function morphWeights(pose, preset = "vrm") {
    const table = MORPH_PRESETS[preset] || MORPH_PRESETS.generic;
    const w = {};
    for (const [name, k] of Object.entries(pose.expression)) {
      for (const [morph, v] of Object.entries(table.expr[name] || {})) w[morph] = Math.min(1, (w[morph] || 0) + v * k);
    }
    w[table.blink] = Math.max(w[table.blink] || 0, pose.blink);
    for (const v of new Set(table.visemes)) w[v] = w[v] || 0;
    if (pose.mouth > 0.02) { const v = table.visemes[pose.viseme % table.visemes.length]; w[v] = Math.max(w[v] || 0, pose.mouth * (table.mouthGain?.[v] ?? 0.9)); }
    return w;
  }

  const EMOTION_RULES = [
    ["love", /❤|💕|💖|🥰|最喜歡|好喜歡|抱緊|緊緊抱/g],
    ["shy", /害羞|臉紅|紅著臉|不好意思|扭捏|😳/g],
    ["sad", /難過|傷心|哭|嗚|😢|😭|垂下/g],
    ["worried", /擔心|擔憂|不安|緊張|😟|請打|專線/g],
    ["angry", /生氣|氣鼓鼓|哼|😠|💢/g],
    ["surprised", /驚|嚇|咦|誒|欸？|！？|😲|豎直/g],
    ["sleepy", /想睡|好睏|打呵欠|😴|晚安/g],
    ["playful", /偷笑|嘿嘿|調皮|眨眼|吐舌|😜/g],
    ["serious", /認真地|嚴肅|仔細|🤔/g],
    ["relaxed", /放鬆|安心|鬆了一口氣|😌|靠過來/g],
    ["happy", /開心|高興|笑|太好了|好耶|愉快|搖晃|擺動|✨|🌸|😊|～/g],
  ];
  function emotionFromText(text) {
    const s = String(text || "");
    let best = null, top = 0;
    for (const [name, re] of EMOTION_RULES) {
      const n = (s.match(re) || []).length;
      if (n > top) { top = n; best = name; }
    }
    return best;
  }

  const runtimes = { live2d: null, "3d": null };
  const BUILTIN = { live2d: "stage-live2d.js", "3d": "stage-3d.js" };
  async function runtimeOf(kind) {
    if (!runtimes[kind] && SELF) runtimes[kind] = (await import(new URL(BUILTIN[kind], SELF).href)).default;
    return runtimes[kind];
  }
  function registerRuntime(kind, runtime) {
    if (!(kind in runtimes)) throw new Error("舞台的後端只有 live2d 與 3d");
    runtimes[kind] = runtime || null;
  }

  function avatarDriver(el) {
    const bars = [...el.bars.children];
    let lastTop = "", lastState = "";
    return {
      kind: "avatar",
      draw(pose) {
        const lift = pose.body.lift * 18 + (pose.body.breath - 0.5) * 3;
        el.figure.style.transform = `translate(${(pose.look.x * 6).toFixed(1)}px, ${(-lift - pose.look.y * 4).toFixed(1)}px) rotate(${(pose.head.roll * 10 + pose.head.yaw * 3).toFixed(2)}deg) scale(${(1 + pose.mouth * 0.03).toFixed(3)})`;
        el.root.classList.toggle("talking", pose.mouth > 0.08 || pose.state === "speaking");
        bars.forEach((b, i) => { b.style.height = (6 + pose.mouth * 22 * (0.45 + 0.55 * Math.abs(Math.sin(i * 1.7 + pose.viseme)))).toFixed(0) + "px"; });
        if (pose.top !== lastTop) {
          lastTop = pose.top;
          el.emo.textContent = EMOJI[pose.top] || "";
          el.emo.title = LABEL[pose.top] || "";
          el.emo.hidden = !EMOJI[pose.top];
          el.root.dataset.emotion = pose.top;
        }
        if (pose.state !== lastState) { lastState = pose.state; el.root.dataset.state = pose.state; el.status.textContent = STATE_LABEL[pose.state] || ""; }
        el.figure.classList.toggle("blink", pose.blink > 0.5);
      },
      resize() {},
      dispose() { el.figure.style.transform = ""; },
    };
  }

  function modelDriver(kind, model) {
    const preset = kind === "3d" ? pickMorphPreset(model.morphs) : null;
    let last = {};
    return {
      kind, preset,
      draw(pose, dt) {
        if (kind === "live2d") {
          for (const [id, v] of Object.entries(live2dParams(pose))) model.setParam(id, v);
          model.setPose?.(pose);
          model.update(dt); model.draw();
        } else {
          const w = morphWeights(pose, preset);
          for (const name of new Set([...Object.keys(last), ...Object.keys(w)])) model.setMorph(name, w[name] || 0);
          last = w;
          model.setHead(pose.head.yaw, pose.head.pitch, pose.head.roll);
          model.setLook(pose.look.x, pose.look.y);
          model.setPose?.(pose);
          if (pose.motion && pose.motion !== this.clip && model.playClip) model.playClip(pose.motion);
          this.clip = pose.motion;
          model.update(dt); model.render();
        }
      },
      state(pose, el) {
        if (pose.state !== this.lastState) { this.lastState = pose.state; el.root.dataset.state = pose.state; el.status.textContent = STATE_LABEL[pose.state] || ""; }
        if (pose.top !== this.lastTop) { this.lastTop = pose.top; el.root.dataset.emotion = pose.top; }
      },
      model,
      resize(w, h) { model.resize?.(w, h); },
      dispose() { model.dispose?.(); },
    };
  }

  const TITLES = { avatar: "頭像模式", live2d: "Live2D 舞台", "3d": "3D 模型舞台" };

  function create(container, opts = {}) {
    const doc = container.ownerDocument;
    const h = (tag, cls, ...kids) => { const e = doc.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
    const el = { root: container, img: h("img"), emo: h("i", "stg-emo"), canvas: h("canvas", "stg-canvas"), title: h("b", "stg-title"), hint: h("p", "stg-hint"), status: h("span", "stg-status") };
    el.figure = h("div", "stg-figure", h("div", "halo", h("span"), h("span"), el.img), el.emo);
    el.bars = h("div", "bars", ...Array.from({ length: 12 }, () => h("span")));
    el.emo.hidden = el.canvas.hidden = true;
    el.emote = h("div", "stg-emote");
    el.emote.style.cssText = "position:absolute;left:0;top:0;width:64px;height:64px;pointer-events:none;z-index:3;opacity:0;transform-origin:50% 80%;will-change:transform,opacity";
    const root = h("div", "stage-center stg", el.figure, el.canvas, el.title, el.hint, el.bars, el.status, el.emote);
    el.wrap = root;
    container.append(root);
    if (doc.defaultView?.getComputedStyle?.(root).position === "static") root.style.position = "relative";
    const performer = new Performer({ random: opts.random });
    let driver = avatarDriver(el), mode = "avatar", wanted = "avatar", fallback = null, low = !!opts.low, raf = 0, timer = 0, lastT = 0, disposed = false, token = 0;
    const models = opts.model || {};

    function show() {
      const usingModel = driver.kind !== "avatar";
      el.canvas.hidden = !usingModel;
      el.figure.hidden = usingModel;
      el.bars.hidden = usingModel;
      el.title.hidden = el.hint.hidden = usingModel;
      root.classList.toggle("stg-model", usingModel);
      el.title.textContent = TITLES[wanted] || TITLES.avatar;
      el.hint.textContent = fallback || (wanted === "avatar" ? "只顯示頭像與說話音量，最省資源" : "");
      container.dataset.stage = mode;
    }

    let pending = null;
    function setMode(next, reload = false) {
      const target = next in TITLES ? next : "avatar";
      if (!reload && target === wanted && (pending || mode === target)) return pending || Promise.resolve({ mode, fallback });
      const mine = pending = load(target).finally(() => { if (pending === mine) pending = null; });
      return mine;
    }

    async function load(target) {
      wanted = target;
      const mine = ++token;
      let model = null, why = null;
      if (wanted !== "avatar") {
        const label = wanted === "live2d" ? "Live2D" : "3D";
        let runtime = null;
        if (!models[wanted]) why = `這個角色還沒有 ${label} 模型檔：先用頭像（表情、嘴型、視線、動作照常運作）`;
        else {
          try { runtime = await runtimeOf(wanted); } catch (err) { why = `${label} 的渲染器載入失敗（${err && err.message ? err.message : err}）：先用頭像`; }
          if (!runtime && !why) why = `${label} 的渲染器還沒接上：先用頭像（表情、嘴型、視線、動作照常運作）`;
        }
        if (runtime && mine === token && !disposed) {
          const fresh = el.canvas.cloneNode(false);
          el.canvas.replaceWith(fresh); el.canvas = fresh;
          fresh.hidden = false;
          el.status.textContent = "載入模型中…";
          try { model = await runtime.load(fresh, models[wanted], { ...opts, low, onReact: (kind) => { if (kind === "pat") { performer.setExpression("happy", { hold: 3 }); performer.emote("heart"); } } }); }
          catch (err) { why = `模型載入失敗（${err && err.message ? err.message : err}）：先用頭像`; }
          el.status.textContent = "";
        }
      }
      if (disposed || mine !== token) { model?.dispose?.(); return { mode, fallback }; }
      driver.dispose();
      driver = model ? modelDriver(wanted, model) : avatarDriver(el);
      mode = model ? wanted : "avatar";
      fallback = why;
      show();
      resize(true);
      start();
      return { mode, fallback };
    }

    let fitW = -1, fitH = -1;
    function resize(force) {
      const r = container.getBoundingClientRect ? container.getBoundingClientRect() : { width: 0, height: 0 };
      if (!force && r.width === fitW && r.height === fitH) return false;
      fitW = r.width; fitH = r.height;
      driver.resize(r.width, r.height);
      return true;
    }
    const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (!disposed && resize()) redraw(); }) : null;
    watcher?.observe(container);
    function redraw() { try { driver.draw(performer.tick(0), 0); } catch {} }

    const SPOT = { sweat: [-0.2, 0.75, 0.6], anger: [-0.15, 0.3, 0.7], heart: [0, 0, 0.8], note: [0.05, 0, 0.8], sparkle: [0, 0.05, 0.8], zzz: [0.05, 0.1, 0.9] };
    let emoArt = "", emoShown = false;
    function drawEmote(pose) {
      const e = pose.emote;
      if (!e || driver.kind === "3d" || !el.emote.getBoundingClientRect) {
        if (emoShown) { el.emote.style.opacity = "0"; emoShown = false; }
        return;
      }
      const m = emoteMotion(e.kind, e.age, e.hold), spot = SPOT[e.kind] || [0, 0, 1];
      if (m.art !== emoArt) { emoArt = m.art; el.emote.innerHTML = EMOTE_ART[m.art] || ""; }
      const box = root.getBoundingClientRect();
      let x, y, size;
      if (driver.kind === "avatar") {
        const f = el.figure.getBoundingClientRect();
        size = Math.max(40, f.width * 0.34) * spot[2];
        x = f.right - box.left - size * 0.55; y = f.top - box.top - size * 0.35;
      } else {
        const c = el.canvas.getBoundingClientRect();
        size = clamp(c.width * 0.12, 42, 110) * spot[2];
        x = c.left - box.left + c.width * (0.63 + pose.head.yaw * 0.05) - size / 2;
        y = c.top - box.top + c.height * (0.13 - pose.head.pitch * 0.03) - size / 2;
      }
      x += (spot[0] + m.dx) * size; y += (spot[1] + m.dy) * size;
      el.emote.style.width = el.emote.style.height = size.toFixed(0) + "px";
      el.emote.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${m.rot.toFixed(3)}rad) scale(${m.scale.toFixed(3)})`;
      el.emote.style.opacity = m.opacity.toFixed(3);
      emoShown = true;
    }

    function frame(now) {
      if (disposed) return;
      if (!low && lastT && now - lastT < 15) { raf = requestAnimationFrame(frame); return; }
      const dt = lastT ? (now - lastT) / 1000 : 0.016;
      lastT = now;
      resize();
      const pose = performer.tick(dt);
      driver.draw(pose, dt);
      driver.state?.(pose, el);
      drawEmote(pose);
      if (!low) raf = requestAnimationFrame(frame);
    }
    function start() {
      stop();
      lastT = 0;
      if (opts.auto === false) return;
      if (low) timer = setInterval(() => frame(performance.now()), driver.kind === "avatar" ? 120 : 42);
      else raf = requestAnimationFrame(frame);
    }
    function stop() { if (raf) cancelAnimationFrame(raf); if (timer) clearInterval(timer); raf = timer = 0; }

    const stage = {
      el: root, performer,
      get mode() { return mode; },
      get wanted() { return wanted; },
      get fallback() { return fallback; },
      get runtime() { return driver.model || null; },
      setMode,
      setAvatar(url, name) { el.img.src = url || ""; el.img.alt = name || ""; },
      setLow(on) {
        const changed = low !== !!on;
        low = !!on;
        start();
        return changed ? setMode(wanted, true) : setMode(wanted);
      },
      setStyle(style) {
        opts.style = style;
        if (driver.kind === "3d" && driver.model.setStyle?.(style) === false) return setMode(wanted, true);
        return Promise.resolve({ mode, fallback });
      },
      doing() { return driver.model?.doing?.() || ""; },
      talkReady() { return driver.model?.talkReady ? !!driver.model.talkReady() : true; },
      userActive() { driver.model?.userActive?.(); },
      setIdle(seconds) { opts.idleSeconds = seconds; driver.model?.setIdle?.(seconds); },
      setState(s) { performer.setState(s); },
      setExpression(name, o) { return performer.setExpression(name, o); },
      express(text, hold = 6) {
        if (!performer.emo && /(咦|欸|誒|嗯|什麼|哪個|是指)[^。！!]{0,12}[？?]/.test(String(text || ""))) performer.emote("question");
        const e = emotionFromText(text);
        if (e) performer.setExpression(e, { hold });
        return e;
      },
      setMouth(v) { performer.setMouth(v); },
      speak(text, o) { return performer.speak(text, o); },
      stopSpeaking() { performer.stopSpeaking(); },
      lookAt(x, y) { performer.lookAt(x, y); },
      play(name) { return performer.play(name) || !!driver.model?.playClip?.(name); },
      emote(kind, o) { return performer.emote(kind, o); },
      tick(dt) { resize(); const pose = performer.tick(dt); driver.draw(pose, dt); driver.state?.(pose, el); drawEmote(pose); return pose; },
      resize: () => resize(true),
      dispose() { disposed = true; stop(); watcher?.disconnect(); driver.dispose(); root.remove(); delete container.dataset.stage; },
    };
    stage.setAvatar(opts.avatar, opts.name);
    show();
    start();
    stage.ready = setMode(opts.mode || "avatar", true);
    return stage;
  }

  return { EMOTIONS, STATES, MOTIONS: Object.keys(MOTIONS), LABEL, EMOTES, EMOTE_ART, emoteMotion, Performer, live2dParams, morphWeights, pickMorphPreset, emotionFromText, registerRuntime, create };
});
