const R = ([x, y, z]) => [-x, y, z];
const both = (name, left) => ({ [`${name}_l`]: left, [`${name}_r`]: R(left) });

const KEYS = {
  rest: {},
  liftR: { aim: { upperarm_r: [-0.24, -1, 0.55], lowerarm_r: [0.18, -0.22, 1], hand_r: [0.1, -0.1, 1] }, curl: { r: 0.16 } },
  offerR: { aim: { upperarm_r: [-0.34, -0.88, 0.5], lowerarm_r: [-0.1, 0.06, 1], hand_r: [-0.14, 0.18, 1] }, curl: { r: 0.1 },
            rot: { spine_02: [0, 1, 0, -0.07], head: [0, 0, 1, 0.05] } },
  offerL: { aim: { upperarm_l: [0.34, -0.88, 0.5], lowerarm_l: [0.1, 0.06, 1], hand_l: [0.14, 0.18, 1] }, curl: { l: 0.1 },
            rot: { spine_02: [0, 1, 0, 0.07], head: [0, 0, 1, -0.05] } },
  offerBoth: { aim: { ...both('upperarm', [0.4, -0.86, 0.45]), ...both('lowerarm', [0.32, 0.02, 1]), ...both('hand', [0.28, 0.16, 1]) }, curl: { l: 0.1, r: 0.1 },
               rot: { head: [1, 0, 0, -0.06] } },
  clasp: { aim: { ...both('upperarm', [0.26, -0.9, 0.62]), ...both('lowerarm', [-0.66, 0.32, 0.72]), ...both('hand', [-0.55, 0.48, 0.62]) }, curl: { l: 0.35, r: 0.35 },
           rot: { spine_02: [1, 0, 0, 0.04], head: [0, 0, 1, 0.08] } },
  chestR: { aim: { upperarm_r: [-0.2, -1, 0.5], lowerarm_r: [0.72, 0.38, 0.62], hand_r: [0.74, 0.28, 0.45] }, curl: { r: 0.25 },
            rot: { head: [1, 0, 0, 0.12], spine_02: [1, 0, 0, 0.04] } },
  ideaR: { aim: { upperarm_r: [-0.36, -0.66, 0.62], lowerarm_r: [-0.12, 0.95, 0.38], hand_r: [-0.06, 1, 0.18] }, curl: { r: 0.55 },
           rot: { head: [0, 0, 1, -0.1] } },
  chinR: { aim: { upperarm_r: [-0.2, -1, 0.5], lowerarm_r: [0.36, 1, 0.34], hand_r: [0.3, 1, -0.1],
                  upperarm_l: [0.2, -1, 0.45], lowerarm_l: [-0.9, -0.12, 0.5], hand_l: [-1, 0.05, 0.25] }, curl: { l: 0.3, r: 0.62 },
           rot: { head: [[1, 0, 0, -0.05], [0, 0, 1, 0.14]] } },
  cheekR: { aim: { upperarm_r: [-0.18, -1, 0.45], lowerarm_r: [0.42, 0.95, 0.42], hand_r: [0.34, 0.95, 0.05] }, curl: { r: 0.3 },
            rot: { head: [[1, 0, 0, 0.16], [0, 0, 1, -0.1]] } },
  bow: { rot: { spine_01: [1, 0, 0, 0.1], spine_02: [1, 0, 0, 0.08], head: [1, 0, 0, 0.18] } },
  nod: { rot: { head: [1, 0, 0, 0.16], neck_01: [1, 0, 0, 0.05] } },
  tiltL: { rot: { head: [0, 0, 1, 0.16], neck_01: [0, 0, 1, 0.05] } },
  tiltR: { rot: { head: [0, 0, 1, -0.16], neck_01: [0, 0, 1, -0.05] } },
  lookAside: { rot: { head: [0, 1, 0, 0.3], neck_01: [0, 1, 0, 0.1] }, look: true },
  shiftL: { rot: { spine_01: [0, 0, 1, 0.05], spine_02: [0, 0, 1, -0.03] }, pivotX: 0.02 },
  shiftR: { rot: { spine_01: [0, 0, 1, -0.05], spine_02: [0, 0, 1, 0.03] }, pivotX: -0.02 },
  smooth: { aim: { ...both('upperarm', [0.24, -1, 0.48]), ...both('lowerarm', [-0.3, -0.92, 0.48]), ...both('hand', [-0.1, -1, 0.34]) }, curl: { l: 0.02, r: 0.02 },
            rot: { head: [1, 0, 0, 0.22] } },
  hairR: { aim: { upperarm_r: [-0.5, -0.55, 0.45], lowerarm_r: [0.2, 0.95, 0.15], hand_r: [0.35, 0.8, -0.35] }, curl: { r: 0.2 },
           rot: { head: [0, 0, 1, 0.08] } },
  lean: { rot: { spine_01: [1, 0, 0, 0.05], head: [0, 0, 1, 0.08] } },
};

export const GESTURE_KEYS = () => KEYS;

const PHRASES = {
  explain: [['liftR', 0.45, 0.7], ['offerR', 0.5, 0.9]],
  explain2: [['offerR', 0.5, 0.8], ['offerL', 0.55, 0.8]],
  explain3: [['liftR', 0.45, 0.6], ['nod', 0.3, 0.3], ['offerR', 0.45, 0.8]],
  welcome: [['offerBoth', 0.5, 1.1]],
  excited: [['clasp', 0.4, 1.1]],
  sincere: [['chestR', 0.6, 1.4]],
  idea: [['ideaR', 0.5, 0.9], ['liftR', 0.45, 0.5]],
  think: [['chinR', 0.6, 1.4]],
  shy: [['cheekR', 0.55, 1.3]],
  polite: [['bow', 0.45, 0.6]],
  nod: [['nod', 0.3, 0.35]],
};
const SOLO = new Set();
const POOLS = {
  happy: ['welcome', 'excited', 'explain', 'explain3'], playful: ['excited', 'welcome', 'idea', 'explain'], love: ['sincere', 'excited', 'welcome'],
  sad: ['sincere', 'polite', 'explain'], worried: ['sincere', 'explain2', 'polite'], surprised: ['idea', 'welcome', 'explain'],
  shy: ['shy', 'polite', 'sincere'], serious: ['explain', 'explain2', 'idea', 'think'], angry: ['explain2', 'explain', 'idea'],
  sleepy: ['nod', 'polite'], relaxed: ['explain', 'nod', 'welcome', 'explain3'], neutral: ['explain', 'explain2', 'explain3', 'idea', 'nod', 'welcome'],
};
const IDLE = [[['tiltL', 0.8, 1.6]], [['tiltR', 0.8, 1.6]], [['lookAside', 0.9, 1.4]], [['shiftL', 1.2, 2.5]], [['shiftR', 1.2, 2.5]],
  [['smooth', 0.7, 0.5]], [['hairR', 0.7, 0.6]], [['liftR', 0.6, 0.3]]];
const SPOKEN = /[㐀-鿿぀-ヿA-Za-z0-9]/;

const ease = (k) => k * k * (3 - 2 * k);
const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const FINGERS = ['index', 'middle', 'ring', 'pinky'];
const perFinger = (v) => (typeof v === 'object' ? v : { index: v, middle: v, ring: v, pinky: v });
const mixCurl = (p, q, k) => (typeof p === 'number' && typeof q === 'number' ? p + (q - p) * k
  : Object.fromEntries(FINGERS.map((f) => [f, perFinger(p)[f] + (perFinger(q)[f] - perFinger(p)[f]) * k])));
const ARM = ['upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r'];

export function createGesturer({ rest, restCurl = { l: 0.05, r: 0.05 }, restHands = null, random = Math.random } = {}) {
  const full = (name) => {
    const k = KEYS[name] || KEYS.rest;
    const aim = {};
    for (const b of ARM) aim[b] = (k.aim && k.aim[b]) || rest[b];
    const rot = {};
    for (const [bone, r] of Object.entries(k.rot || {})) rot[bone] = Array.isArray(r[0]) ? r : [r];
    const together = {}, thumb = {};
    for (const s of ['l', 'r']) {
      const resting = !(k.aim && k.aim[`hand_${s}`]);
      together[s] = resting ? restHands?.together?.[s] ?? 0 : 0;
      thumb[s] = resting ? restHands?.thumb?.[s] ?? 0 : k.thumb?.[s] ?? 0;
      if (resting) for (const [bone, r] of Object.entries(restHands?.rot || {})) if (bone.endsWith(`_${s}`)) rot[bone] = [...(rot[bone] || []), ...(Array.isArray(r[0]) ? r : [r])];
    }
    return { aim, curl: { l: k.curl?.l ?? restCurl.l, r: k.curl?.r ?? restCurl.r }, together, thumb, rot, pivotX: k.pivotX || 0,
      spin: k.spin || 0, noLook: !!k.noLook };
  };
  const REST = full('rest');
  let from = REST, to = REST, tIn = 0, dur = 0.01, hold = 0;
  let queue = [];
  let lastPhrase = '', lastUtter = 0, idleIn = 6 + random() * 6, lastIdle = -1, wasState = 'idle';
  let now = REST;
  const pick = (list) => list[Math.floor(random() * list.length)];

  function blend(a, b, k) {
    const aim = {};
    for (const bone of ARM) aim[bone] = mix3(a.aim[bone], b.aim[bone], k);
    const rot = {};
    for (const bone of new Set([...Object.keys(a.rot), ...Object.keys(b.rot)])) {
      rot[bone] = [...(a.rot[bone] || []).map(([x, y, z, ang]) => [x, y, z, ang * (1 - k)]), ...(b.rot[bone] || []).map(([x, y, z, ang]) => [x, y, z, ang * k])]
        .filter((r) => Math.abs(r[3]) > 1e-5);
      if (!rot[bone].length) delete rot[bone];
    }
    const lerp2 = (p, q) => ({ l: p.l + (q.l - p.l) * k, r: p.r + (q.r - p.r) * k });
    return { aim, curl: { l: mixCurl(a.curl.l, b.curl.l, k), r: mixCurl(a.curl.r, b.curl.r, k) }, together: lerp2(a.together, b.together),
      thumb: lerp2(a.thumb, b.thumb), rot, pivotX: a.pivotX + (b.pivotX - a.pivotX) * k,
      spin: a.spin + (b.spin - a.spin) * k, noLook: (a.noLook && k < 1) || (b.noLook && k > 0) };
  }
  function go(name, secsIn, secsHold) {
    from = { ...now, spin: now.spin - Math.PI * 2 * Math.round(now.spin / (Math.PI * 2)) };
    to = full(name); tIn = 0; dur = Math.max(0.15, secsIn); hold = secsHold;
  }
  let soloLeft = 0;
  function play(steps, back = true, solo = false) {
    queue = steps.map((s) => s.slice());
    if (back) queue.push(['rest', 0.55, 0]);
    soloLeft = solo ? queue.length + 1 : 0;
    const [n, i, h] = queue.shift();
    go(n, i, h);
  }
  function forSentence(utter, emotion) {
    const secs = utter.seconds || 1;
    if (!SPOKEN.test(utter.text || '') || secs < 0.9) { play(PHRASES.nod); lastPhrase = 'nod'; return; }
    const pool = (POOLS[emotion] || POOLS.neutral).filter((p) => p !== lastPhrase && (!SOLO.has(p) || soloIn <= 0));
    const first = pick(pool) || 'explain';
    if (SOLO.has(first)) { soloIn = 20; lastPhrase = first; play(PHRASES[first], true, true); return; }
    const steps = [];
    let left = secs, used = '';
    while (left > 0.6 && steps.length < 8) {
      const name = steps.length ? pick(pool.filter((p) => p !== used && !SOLO.has(p))) || 'explain' : first;
      const ph = PHRASES[name] || PHRASES.explain;
      steps.push(...ph);
      left -= ph.reduce((s, [, i, h]) => s + i + h, 0);
      used = name;
      lastPhrase = name;
    }
    play(steps);
  }
  let soloIn = 8;
  function cue(name) { if (!PHRASES[name]) return false; play(PHRASES[name], true, SOLO.has(name)); return true; }

  return {
    cue,
    get solo() { return soloLeft > 0; },
    update(dt, pose) {
      const state = pose?.state || 'idle';
      const emotion = pose?.top || 'neutral';
      soloIn -= dt;
      if (state !== wasState) {
        if (state === 'thinking') play(PHRASES.think, false);
        else if (state === 'listening') play([['lean', 0.6, 0]], false);
        else if (wasState === 'thinking' || wasState === 'listening') play([], true);
        wasState = state;
        idleIn = 6 + random() * 6;
      }
      if (pose?.utter && pose.utter.n !== lastUtter) {
        lastUtter = pose.utter.n;
        if ((state === 'speaking' || state === 'idle') && soloLeft <= 0) forSentence(pose.utter, emotion);
      }
      if ((state === 'idle' || state === 'listening') && !queue.length && tIn >= dur && hold <= 0) {
        idleIn -= dt;
        if (idleIn <= 0) {
          let k = Math.floor(random() * IDLE.length);
          if (k === lastIdle) k = (k + 1) % IDLE.length;
          lastIdle = k;
          play(IDLE[k], state !== 'listening');
          if (state === 'listening') queue.push(['lean', 0.6, 0]);
          idleIn = 7 + random() * 8;
        }
      }
      tIn += dt;
      const k = ease(Math.min(1, tIn / dur));
      now = blend(from, to, k);
      if (k >= 1) {
        hold -= dt;
        if (hold <= 0 && queue.length) {
          const [n, i, h] = queue.shift();
          go(n, i, h);
          if (soloLeft > 0) soloLeft--;
        } else if (hold <= 0 && soloLeft > 0) soloLeft = 0;
      }
      return now;
    },
  };
}
