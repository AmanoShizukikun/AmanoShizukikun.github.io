import * as THREE from '/apps/sakura-chat/app/stage/vendor/three/three.module.js';

const W = 512, H = 324;
const PAGE = 1024;
const PINK = '#f7c6d6', INK = '#5a2233', SOFT = '#efe6ee', BAR = '#e2b4c6';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function texture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = 4;
  return t;
}
function windowFrame(g, w, h, title) {
  g.fillStyle = '#fff8fb'; g.fillRect(0, 0, w, h);
  g.fillStyle = PINK; g.fillRect(0, 0, w, 34);
  ['#ff8fa8', '#ffd27a', '#9ee0a8'].forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(18 + i * 18, 17, 6, 0, Math.PI * 2); g.fill(); });
  g.fillStyle = INK; g.font = 'bold 16px sans-serif'; g.fillText(title, 76, 23);
}
function textLines(g, x, y, w, n, seed, color = BAR, gap = 20) {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < n; i++) {
    const len = i % 6 === 5 ? 0.35 + rnd() * 0.2 : 0.7 + rnd() * 0.3;
    g.fillStyle = color; g.fillRect(x, y + i * gap, w * len, 8);
  }
}

function drawIdle(g, now) {
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#ffd9e6'); grad.addColorStop(0.55, '#f6c3d7'); grad.addColorStop(1, '#c9d8ff');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  for (const [x, y, r] of [[70, 60, 14], [420, 70, 10], [380, 250, 16], [110, 260, 9], [250, 40, 7], [470, 190, 8]]) {
    g.beginPath(); g.ellipse(x, y, r, r * 0.6, 0.6, 0, Math.PI * 2); g.fill();
  }
  const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0');
  g.fillStyle = '#ffffff'; g.font = 'bold 84px sans-serif'; g.textAlign = 'center';
  g.shadowColor = 'rgba(90,34,51,0.35)'; g.shadowBlur = 8;
  g.fillText(`${hh}:${mm}`, W / 2, 160);
  g.shadowBlur = 0;
  g.font = '22px sans-serif'; g.fillStyle = INK;
  g.fillText(`${now.getMonth() + 1} 月 ${now.getDate()} 日（${'日一二三四五六'[now.getDay()]}）`, W / 2, 200);
  g.textAlign = 'left';
}
function drawDoc(g, typed) {
  windowFrame(g, W, PAGE, '筆記 — 今天的待辦.txt');
  g.fillStyle = INK; g.font = 'bold 24px sans-serif'; g.fillText('今天的待辦', 32, 78);
  const n = Math.max(0, Math.floor(typed));
  textLines(g, 32, 106, W - 64, Math.min(n, 44), 7, '#d9a3b8', 21);
  if (n < 44) { g.fillStyle = INK; g.fillRect(32 + (W - 64) * 0.5 * (typed % 1), 106 + n * 21 - 2, 3, 13); }
}
function drawWeb(g) {
  windowFrame(g, W, PAGE, '櫻花季 — 賞花地圖');
  g.fillStyle = '#f9dbe6'; g.fillRect(24, 50, W - 48, 150);
  g.fillStyle = '#f2a9c2'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(70 + i * 72, 130 + (i % 2) * 20, 30, 0, Math.PI * 2); g.fill(); }
  textLines(g, 24, 224, W - 48, 10, 3);
  g.fillStyle = '#dfe9ff'; g.fillRect(24, 440, (W - 60) / 2, 120); g.fillRect(36 + (W - 60) / 2, 440, (W - 60) / 2, 120);
  textLines(g, 24, 580, W - 48, 20, 11);
}
function drawNotes(g) {
  windowFrame(g, W, PAGE, '讀書筆記');
  for (let i = 0; i < 46; i++) { g.fillStyle = i % 2 ? '#fffafc' : '#fff3f8'; g.fillRect(0, 40 + i * 21, W, 21); }
  g.fillStyle = '#f0b8cc'; g.fillRect(52, 40, 2, PAGE);
  textLines(g, 64, 50, W - 96, 44, 19, '#c99cb0', 21);
}

export function createScreen(display, pics = {}) {
  if (!display) return { update() {}, dispose() {} };
  const mat = display.material;
  const made = [];
  const page = (draw) => { const c = canvas(W, PAGE); draw(c.getContext('2d')); const t = texture(c); made.push(t); return { tex: t, c, tall: true }; };
  const idleC = canvas(W, H), idleT = texture(idleC); made.push(idleT);
  const fromModel = (name) => { const t = pics[name]; if (!t) return null; t.flipY = false; return { tex: t, tall: t.image && t.image.height > t.image.width / 1.2 }; };
  const docC = canvas(W, PAGE), docT = texture(docC); made.push(docT);
  const work = [
    fromModel('doc') || { tex: docT, c: docC, tall: true, typing: true },
    fromModel('web') || page(drawWeb),
    fromModel('notes') || page(drawNotes),
    ...Object.entries(pics).filter(([k]) => !['idle', 'doc', 'web', 'notes'].includes(k)).map(([k]) => fromModel(k)),
  ].filter(Boolean);
  const idle = fromModel('idle') || { tex: idleT, clock: true };
  const st = { mode: '', i: 0, t: 0, scroll: 0, typed: 0, minute: -1, typedDrawn: -1 };
  mat.color?.set(0xffffff);
  mat.emissive?.set(0xffffff);

  function show(p) {
    if (mat.map === p.tex) return;
    mat.map = p.tex; mat.emissiveMap = p.tex; mat.needsUpdate = true;
  }
  return {
    update(dt, mode, now) {
      if (mode !== st.mode) { st.mode = mode; st.t = 0; st.scroll = 0; }
      if (mode === 'off') { mat.emissiveIntensity = 0; mat.color?.setScalar(0.06); return; }
      mat.color?.setScalar(1);
      if (mode === 'idle') {
        if (idle.clock && now.getMinutes() !== st.minute) {
          st.minute = now.getMinutes();
          drawIdle(idleC.getContext('2d'), now); idleT.needsUpdate = true;
        }
        idleT.repeat.set(1, 1); idleT.offset.set(0, 0);
        show(idle);
        mat.emissiveIntensity = 0.45;
        return;
      }
      st.t += dt;
      if (st.t > 12) { st.t = 0; st.scroll = 0; st.i = (st.i + 1) % work.length; if (work[st.i].typing) st.typed = 0; }
      const p = work[st.i];
      if (p.typing) {
        st.typed += dt * 1.6;
        const shown = Math.floor(st.typed * 4) / 4;
        if (shown !== st.typedDrawn) { st.typedDrawn = shown; drawDoc(p.c.getContext('2d'), shown); p.tex.needsUpdate = true; }
      }
      if (p.tall) {
        const view = H / PAGE;
        const want = p.typing ? Math.max(0, (106 + st.typed * 21 - H * 0.7) / PAGE) : Math.max(0, st.t - 2) * 0.025;
        st.scroll = Math.min(1 - view, want);
        p.tex.repeat.set(1, view); p.tex.offset.set(0, st.scroll);
      }
      show(p);
      mat.emissiveIntensity = 0.85;
    },
    dispose() { for (const t of made) t.dispose(); },
  };
}
