const WALK = 1.05;
const WALK_CLIP = { name: 'walk', speed: 0.94, from: 0.1, to: 2.9 };
const STRIDE = 1.1;
const TURN = 7;
const wrap = (a) => ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
const smooth = (k) => k * k * (3 - 2 * k);
const list = (x) => (x == null ? [] : Array.isArray(x) && (Array.isArray(x[0]) || typeof x[0] === 'object') ? x : [x]);

export function createDirector({ rig, room, poses, activities, attendPose, say = () => {}, random = Math.random, hour = () => new Date().getHours() + new Date().getMinutes() / 60, idleSeconds = 180 }) {
  const home = room.home;
  const pos = { x: home.pos[0], y: 0, z: home.pos[1] };
  let yaw = home.yaw;
  let state = 'attend';
  let idle = 0;
  let walked = 0, prop = null;
  let act = null;
  let queue = [];
  let step = null;
  let pause = 0;
  let wanted = null;
  let react = null;
  let sayIn = 8;
  let upright = true;
  let limit = idleSeconds;

  const walkPose = () => poses.walk(0, 0, (walked / STRIDE) * Math.PI * 2);
  const place = () => { rig.root.position.set(pos.x, pos.y, pos.z); rig.root.rotation.y = yaw; };
  const pick = (items) => items[Math.floor(random() * items.length)];
  const turnTo = (target, dt) => {
    const d = wrap(target - yaw);
    yaw = wrap(yaw + Math.sign(d) * Math.min(Math.abs(d), TURN * dt));
    return Math.abs(d) < 0.04;
  };
  rig.setPose(attendPose, 0);
  place();
  const clip = (name, o) => (rig.playClip ? rig.playClip(name && rig.hasClip?.(name) ? name : null, o) : null);
  const clipOf = (s, from = s.clipFrom) => {
    if (s.clipKeep) return null;
    return clip(s.clip || null, { loop: !!s.clipLoop, from, to: s.clipTo, fade: s.clipFade ?? 0.35, rootY: s.rootY ?? true, rootXZ: !!s.rootXZ,
      seam: s.clipSeam || 0, rate: s.clipRate ?? 1, mask: s.clipMask ?? null, hold: !!s.clipHold, plant: s.clipPlant ?? true, skirt: !!s.clipSkirt });
  };
  const playing = (name) => (rig.clipLayers || []).find((l) => l.c?.name === name && l.want > 0) || null;

  function begin(s) {
    s.t = 0;
    s.dur = s.secs;
    if (s.walk) {
      s.path = room.path([pos.x, pos.z], s.walk);
      if (s.path.length) {
        rig.setPose(walkPose, 0.25);
        clip(WALK_CLIP.name, { loop: true, from: WALK_CLIP.from, to: WALK_CLIP.to, rate: WALK / WALK_CLIP.speed, fade: 0.3 });
      }
      return;
    }
    const undo = s.clipMirror && playing(s.clipMirror);
    if (undo) {
      const from = Math.max(s.clipFrom ?? 0, undo.c.duration - undo.t), to = s.clipTo ?? undo.c.duration;
      s.dur = Math.max(0.2, (to - from) / (s.clipRate ?? 1));
      clipOf(s, from);
    } else clipOf(s);
    if (s.down) upright = false;
    if (s.face != null) {
      rig.setPose(poses.stand, 0.3);
    } else if (s.move) {
      s.from = { ...pos }; s.yawFrom = yaw; s.yawTo = s.yaw == null ? yaw : s.yaw;
      if (s.furn) s.furnFrom = room.furniture.get(s.furn[0]);
      if (s.pose) rig.setPose(poses[s.pose] || poses.stand, s.blend ?? 0.7);
      if (!s.stand) upright = false;
    } else if (s.furn) {
      s.furnFrom = room.furniture.get(s.furn[0]);
      if (s.pose) rig.setPose(poses[s.pose] || poses.stand, s.blend ?? 0.35);
    } else if (s.pose) {
      rig.setPose(poses[s.pose] || poses.stand, s.blend ?? 0.4);
    } else if ('prop' in s) {
      prop = s.prop;
    }
  }
  function run(s, dt) {
    s.t += dt;
    if (s.walk) {
      let left = WALK * dt;
      while (left > 0 && s.path.length) {
        const [tx, tz] = s.path[0], dx = tx - pos.x, dz = tz - pos.z, d = Math.hypot(dx, dz);
        if (d < 1e-3) { s.path.shift(); continue; }
        const go = Math.min(d, left);
        pos.x += (dx / d) * go; pos.z += (dz / d) * go; left -= go; walked += go;
        turnTo(Math.atan2(dx, dz), dt);
        if (go >= d) s.path.shift();
      }
      return !s.path.length;
    }
    if (s.face != null) return turnTo(s.face, dt) || s.t > 2;
    if (s.move) {
      const k = Math.min(1, s.t / s.dur), e = smooth(k);
      pos.x = s.from.x + (s.move[0] - s.from.x) * e; pos.y = s.from.y + (s.move[1] - s.from.y) * e; pos.z = s.from.z + (s.move[2] - s.from.z) * e;
      yaw = wrap(s.yawFrom + wrap(s.yawTo - s.yawFrom) * e);
      if (s.furn) room.furniture.set(s.furn[0], s.furnFrom + (s.furn[1] - s.furnFrom) * e);
      if (k >= 1 && s.stand) upright = true;
      return k >= 1;
    }
    if (s.furn) {
      const d = s.furnDelay || 0, k = Math.min(1, Math.max(0, s.t - d) / Math.max(0.05, s.secs - d));
      room.furniture.set(s.furn[0], s.furnFrom + (s.furn[1] - s.furnFrom) * smooth(k));
      return k >= 1;
    }
    if (s.pose) {
      const done = s.t >= (s.dur || 0.5);
      if (done && s.up) upright = true;
      return done;
    }
    if (s.clipKeep && s.secs) return s.t >= s.secs;
    return true;
  }

  function choose() {
    if (wanted) { const id = wanted; wanted = null; if (activities[id]) return id; }
    const h = hour();
    const open = Object.keys(activities).filter((id) => !activities[id].when || activities[id].when(h));
    const night = open.filter((id) => activities[id].night);
    return pick(night.length ? night : open);
  }
  function startActivity(id) {
    const def = activities[id];
    act = { id, def, done: 0, phase: 'in', left: 0 };
    queue = [];
    step = null;
  }
  function leave() {
    if (!act) return;
    let done = act.done;
    if (step && (step.walk || step.face != null)) step = null;
    else if (step && step.stage != null) {
      done = Math.max(done, step.stage + 1);
      if (step.cut) step = null;
    }
    const outs = [];
    for (let k = done - 1; k >= 0; k--) outs.push(...list(act.def.stages[k].out));
    act.phase = 'out';
    queue = outs;
  }
  function advance(dt) {
    if (!step) {
      step = queue.shift() || null;
      if (step) begin(step);
    }
    if (step && run(step, dt)) {
      if (act && act.phase === 'in' && step.stage != null) act.done = step.stage + 1;
      step = null;
    }
    return !step && !queue.length;
  }

  function update(dt, active) {
    if (active) userActive(); else idle += dt;
    if (react) { react.left -= dt; if (react.left <= 0) { react = null; if (state === 'attend') rig.setPose(attendPose, 0.4); } }

    if (state === 'attend') {
      turnTo(home.yaw, dt);
      if ((idle >= limit || wanted) && !react) { state = 'auto'; pause = 0; rig.look = null; }
    } else if (state === 'auto') {
      if (!act) {
        pause -= dt;
        if (pause <= 0) {
          startActivity(choose());
          queue = act.def.stages.map((st, k) => ({ ...st.in, stage: k }));
        }
      } else if (act.phase === 'in') {
        if (advance(dt)) {
          act.phase = 'loop';
          act.left = act.def.loop.secs[0] + random() * (act.def.loop.secs[1] - act.def.loop.secs[0]);
          rig.setPose(poses[act.def.loop.pose] || poses.stand, act.def.loop.blend ?? 0.6);
          clipOf({ clipLoop: true, clipFade: 0.6, ...act.def.loop });
          sayIn = 4 + random() * 6;
        }
      } else if (act.phase === 'loop') {
        act.left -= dt; sayIn -= dt;
        if (sayIn <= 0) { sayIn = 18 + random() * 20; if (act.def.lines?.length) say(pick(act.def.lines)); }
        if (act.left <= 0) leave();
      } else if (advance(dt)) {
        act = null; upright = true; prop = null;
        rig.setPose(poses.stand, 0.4);
        clip(null, { fade: 0.4 });
        pause = wanted ? 0.3 : 2 + random() * 4;
      }
    } else if (state === 'return') {
      if (advance(dt)) {
        if (act) {
          act = null; upright = true; prop = null;
          queue = [{ walk: home.pos }, { face: home.yaw }];
        } else {
          state = 'attend';
          rig.setPose(attendPose, 0.45);
          clip(null, { fade: 0.45 });
        }
      }
    }
    place();
    rig.update(dt, walked);
  }

  function userActive() {
    idle = 0;
    wanted = null;
    if (state === 'auto') {
      state = 'return';
      if (act) { if (act.phase === 'loop' || act.phase === 'in') leave(); }
      else { queue = [{ walk: home.pos }, { face: home.yaw }]; step = null; }
    }
  }

  return {
    update, userActive,
    request(id) { if (activities[id] && state !== 'return') { wanted = id; if (state === 'auto' && act && act.phase === 'loop') leave(); return true; } return false; },
    react(pose, secs = 2.6) { if (state !== 'attend' || !poses[pose]) return false; react = { pose, left: secs }; rig.setPose(poses[pose], 0.35); idle = 0; return true; },
    talkReady: () => state === 'attend' || (state === 'return' && upright),
    set idleSeconds(v) { limit = Math.max(5, Number(v) || 180); },
    get state() { return state; },
    get activity() { return act ? act.id : null; },
    get phase() { return act ? act.phase : null; },
    get position() { return pos; },
    get yaw() { return yaw; },
    get prop() { return prop; },
    get upright() { return upright; },
    get sleeping() { return !!act && act.phase === 'loop' && !!act.def.asleep; },
    get surface() { return !upright && act ? act.def.surface || null : null; },
    get label() {
      if (state === 'attend') return '';
      if (state === 'return') return '正要回來';
      if (!act) return '想一想要做什麼';
      return act.phase === 'loop' ? `正在${act.def.zh}` : act.phase === 'in' ? `正要去${act.def.zh}` : '收拾一下';
    },
  };
}
