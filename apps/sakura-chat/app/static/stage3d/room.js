import * as THREE from '/apps/sakura-chat/app/stage/vendor/three/three.module.js';
import { createScreen } from './screen.js';

const GROUPS = {
  bed: /^(SM_Bed_|SM_Pillow|SM_Star_Cushion|PROP_Main_Plush)/,
  slippers: /^SM_Slippers/,
  bedside: /^SM_Bedside_/,
  shelf: /^(SM_Bookshelf_|SM_Book_|SM_Bookend|SM_Storage_Box|ENV_Plant|SM_Trinket)/,
  wardrobe: /^(SM_Wardrobe|PROP_Sakura_Charm)/,
  desk: /^(SM_Desk_|SM_Laptop_|SM_Notebook|SM_Pen|SM_Pencil|SM_Sketchpad|PROP_Photo_Frame|PROP_Badge)/,
  chair: /^SM_Chair_/,
  rug: /^SM_Pastel_Rug/,
  window: /^(SM_Window_|SM_Curtain_)/,
};
const MENU = { bed: 'bed', bedside: 'bed', desk: 'desk', chair: 'desk', shelf: 'shelf', wardrobe: 'wardrobe', rug: 'rug', window: 'window' };
const SOLID = ['bed', 'bedside', 'shelf', 'wardrobe', 'desk', 'chair'];
const CELL = 0.1, RADIUS = 0.22;

const LATE = ['#6e50e4', '#3a248e', 0.82, '#7a6ab0', 0.0, 0.08, 1.42, '#140c30', '#39327e', [0.12, 0.1, 0.22], 0.03];
const DAY = [
  [0, ...LATE],
  [4.5, ...LATE],
  [5.5, '#4c48b0', '#28245c', 0.7, '#8a96d0', 0.05, 0.1, 1.65, '#3a3f78', '#9aa0c8', [0.3, 0.3, 0.48], 0.04],
  [6.5, '#ffd2b4', '#e8c0a8', 0.85, '#ffc29a', 0.95, 0.5, 1.4, '#f4b99a', '#f2d8cc', [1.0, 0.82, 0.74], 0.04],
  [9, '#fff6ee', '#f8e0cc', 1.15, '#ffe9cc', 1.1, 0.55, 1.45, '#c4e4ff', '#ffffff', [1, 1, 1], 0.04],
  [15, '#fff6ee', '#f8e0cc', 1.15, '#ffe9cc', 1.1, 0.55, 1.45, '#c8e6ff', '#ffffff', [1, 1, 1], 0.04],
  [17.5, '#ff9c86', '#cc7a6a', 0.85, '#ff9060', 1.0, 0.25, 1.45, '#ffc890', '#ffd9bf', [1.0, 0.75, 0.65], 0.18],
  [19, '#a890e8', '#6c58a0', 0.95, '#b498e0', 0.2, 0.1, 1.6, '#3c3478', '#b8a8e0', [0.42, 0.36, 0.55], 0.04],
  [21, '#5a40d0', '#2c1c80', 0.85, '#6f86c8', 0.0, 0.08, 1.75, '#141b44', '#8790c0', [0.18, 0.2, 0.36], 0.04],
  [23, ...LATE],
  [24, ...LATE],
];
const C = (h) => new THREE.Color(h);
const DAYC = DAY.map(([h, a, b, k, s, sk, env, ex, win, tint, view, glow]) => ({ h, sky: C(a), ground: C(b), k, sun: C(s), sk, env, ex, win: C(win), tint: C(tint), view: new THREE.Color().setRGB(...view), glow }));

const FX_HOURS = {
  sun_patch_day: [[5, 0], [6.5, 0.15], [9, 0.4], [15, 0.4], [16.25, 0]],
  window_shaft_day: [[5, 0], [6.5, 0.08], [9, 0.2], [15, 0.2], [16.25, 0]],
  sun_patch_afternoon: [[15, 0], [16.25, 0.4], [17.5, 0.55], [18.25, 0]],
  window_shaft_afternoon: [[15, 0], [16.25, 0.2], [17.5, 0.48], [18.25, 0]],
  window_glow: [[16.25, 0], [17.5, 0.33], [18.25, 0]],
  sun_patch_dusk: [[17.5, 0], [18.25, 0.9], [19, 0.9], [19.75, 0]],
  window_shaft_dusk: [[17.5, 0], [18.25, 0.3], [19, 0.3], [19.75, 0]],
};
const MULTIPLY_ADD = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, premultipliedAlpha: true };
const FX_BLEND = {
  sun_patch_day: MULTIPLY_ADD, sun_patch_dusk: MULTIPLY_ADD,
  sun_patch_afternoon: { blending: THREE.NormalBlending },
  window_shaft_day: { blending: THREE.AdditiveBlending }, window_shaft_afternoon: { blending: THREE.AdditiveBlending }, window_shaft_dusk: { blending: THREE.AdditiveBlending },
  window_glow: { blending: THREE.AdditiveBlending }, lamp_pool: { blending: THREE.AdditiveBlending }, screen_glow: { blending: THREE.AdditiveBlending },
};
const LAMP_POOL = 0.65, SCREEN_GLOW = [0.15, 0.85];
const fxAt = (keys, hr) => {
  if (hr <= keys[0][0] || hr >= keys[keys.length - 1][0]) return 0;
  for (let k = 0; k < keys.length - 1; k++) if (hr < keys[k + 1][0]) return keys[k][1] + (keys[k + 1][1] - keys[k][1]) * (hr - keys[k][0]) / (keys[k + 1][0] - keys[k][0]);
  return 0;
};
const DUST = 52, DUST_GAIN = 2.2;
const VIGNETTE = [[15.5, 0], [17.5, 0.32], [19, 0.3], [19.75, 0]];
const NIGHT_GRADE = { hours: [[21, 0], [23, 1], [28.5, 1], [29.5, 0]], multiply: '#dccbec', screen: '#30205e', screenAlpha: 0.2 };

export function createRoom(model, renderer) {
  const meshes = [];
  model.traverse((o) => { if (o.isMesh) { meshes.push(o); o.matrixAutoUpdate = true; } });
  model.updateMatrixWorld(true);
  const group = (name) => meshes.filter((m) => GROUPS[name].test(m.name));
  const meshBox = (m) => (m.geometry?.attributes?.position ? new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position).applyMatrix4(m.matrixWorld) : new THREE.Box3().setFromObject(m));
  const boxOf = (list) => list.reduce((b, m) => b.union(meshBox(m)), new THREE.Box3());
  const byName = (re) => meshes.filter((m) => re.test(m.name));
  const box = {};
  for (const g of Object.keys(GROUPS)) box[g] = boxOf(group(g));
  const floor = boxOf(byName(/^SM_Floor$/));
  const groupOfMesh = new Map();
  for (const g of Object.keys(GROUPS)) for (const m of group(g)) groupOfMesh.set(m, g);

  const seat = boxOf(byName(/^SM_Chair_Seat$/)), mattress = boxOf(byName(/^SM_Bed_Mattress$/)), blanket = boxOf(byName(/^SM_Bed_Blanket_Main$/));
  const pink = boxOf(byName(/^SM_Pillow_Pink$/)), win = boxOf(byName(/^SM_Window_Sill$/));
  const cx = (b) => (b.min.x + b.max.x) / 2, cy = (b) => (b.min.y + b.max.y) / 2, cz = (b) => (b.min.z + b.max.z) / 2;
  const bedTop = blanket.isEmpty() ? mattress.max.y : blanket.max.y;
  const deskDir = boxOf(byName(/^SM_Desk_Top$/)).getCenter(new THREE.Vector3()).sub(seat.getCenter(new THREE.Vector3()));
  const deskYaw = Math.abs(deskDir.z) >= Math.abs(deskDir.x) ? (deskDir.z < 0 ? Math.PI : 0) : (deskDir.x < 0 ? -Math.PI / 2 : Math.PI / 2);
  let bedX = cx(win) || -1.2;
  const slippers = boxOf(byName(/^SM_Slippers_/));
  if (!slippers.isEmpty() && Math.abs(bedX - cx(slippers)) < 0.42) {
    const room_ = [cx(slippers) - 0.42, cx(slippers) + 0.42].filter((x) => x > mattress.min.x + 0.35 && x < mattress.max.x - 0.6);
    if (room_.length) bedX = room_.sort((a, b) => Math.abs(a - bedX) - Math.abs(b - bedX))[0];
  }
  const spots = {
    desk: { pos: [cx(seat), seat.max.y, cz(seat) + 0.02], yaw: deskYaw, approach: [seat.max.x + 0.4, cz(seat) + 0.3], surface: 'chair' },
    bedSit: { pos: [bedX, bedTop - 0.02, mattress.max.z - 0.14], yaw: 0, approach: [bedX, mattress.max.z + 0.4], surface: 'bed' },
    bedLie: { pos: [mattress.max.x - 0.88, bedTop - 0.03, pink.isEmpty() ? cz(mattress) : cz(pink) - 0.05], yaw: -Math.PI / 2, approach: [bedX, mattress.max.z + 0.4], surface: 'bed' },
    bedKneel: { pos: [bedX, bedTop - 0.03, mattress.min.z + 0.5], yaw: Math.PI, approach: [bedX, mattress.max.z + 0.4], surface: 'bed' },
    shelf: { pos: [box.shelf.min.x - 0.42, 0, cz(box.shelf)], yaw: Math.PI / 2 },
    wardrobe: { pos: [box.wardrobe.min.x - 0.58, 0, cz(box.wardrobe)], yaw: Math.PI / 2 },
    stretch: { pos: [cx(box.rug) - 0.3, 0, cz(box.rug) + 0.3], yaw: -Math.PI / 4 },
    rug: { pos: [cx(box.rug), 0, cz(box.rug)], yaw: -Math.PI / 4 },
  };
  for (const s of Object.values(spots)) s.approach ||= [s.pos[0], s.pos[2]];

  const x0 = floor.min.x + 0.12, z0 = floor.min.z + 0.12, nx = Math.floor((floor.max.x - 0.12 - x0) / CELL), nz = Math.floor((floor.max.z - 0.12 - z0) / CELL);
  const blocked = new Uint8Array(nx * nz);
  for (const g of SOLID) for (const m of group(g)) {
    const b = new THREE.Box3().setFromObject(m);
    if (b.min.y > 1.1) continue;
    const i0 = Math.max(0, Math.floor((b.min.x - RADIUS - x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((b.max.x + RADIUS - x0) / CELL));
    const j0 = Math.max(0, Math.floor((b.min.z - RADIUS - z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((b.max.z + RADIUS - z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) blocked[j * nx + i] = 1;
  }
  const cellOf = (x, z) => [Math.max(0, Math.min(nx - 1, Math.floor((x - x0) / CELL))), Math.max(0, Math.min(nz - 1, Math.floor((z - z0) / CELL)))];
  const centre = (i, j) => [x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL];
  const free = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && !blocked[j * nx + i];
  function nearestFree(i, j) {
    if (free(i, j)) return [i, j];
    for (let r = 1; r < Math.max(nx, nz); r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) === r && free(i + di, j + dj)) return [i + di, j + dj];
    }
    return [i, j];
  }
  const clear = (a, b) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * 0.5));
    for (let k = 1; k < n; k++) { const [i, j] = cellOf(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); if (!free(i, j)) return false; }
    return true;
  };
  function path(from, to) {
    const [si, sj] = nearestFree(...cellOf(from[0], from[1])), [gi, gj] = nearestFree(...cellOf(to[0], to[1]));
    const start = sj * nx + si, goal = gj * nx + gi;
    const g = new Float32Array(nx * nz).fill(Infinity), came = new Int32Array(nx * nz).fill(-1), shut = new Uint8Array(nx * nz);
    const open = [start]; g[start] = 0;
    const h = (c) => Math.hypot((c % nx) - gi, Math.floor(c / nx) - gj);
    while (open.length) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (g[open[k]] + h(open[k]) < g[open[bi]] + h(open[bi])) bi = k;
      const c = open.splice(bi, 1)[0];
      if (c === goal) break;
      shut[c] = 1;
      const ci = c % nx, cj = Math.floor(c / nx);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const i = ci + di, j = cj + dj;
        if (!free(i, j) || (di && dj && (!free(ci + di, cj) || !free(ci, cj + dj)))) continue;
        const n = j * nx + i;
        if (shut[n]) continue;
        const ng = g[c] + (di && dj ? 1.4142 : 1);
        if (ng < g[n]) { g[n] = ng; came[n] = c; if (!open.includes(n)) open.push(n); }
      }
    }
    const cells = [];
    for (let c = goal; c >= 0; c = came[c]) { cells.push(c); if (c === start) break; }
    if (cells.at(-1) !== start) return [to.slice()];
    const pts = cells.reverse().map((c) => centre(c % nx, Math.floor(c / nx)));
    pts[0] = from.slice(); pts[pts.length - 1] = free(...cellOf(to[0], to[1])) ? to.slice() : pts.at(-1);
    const out = [pts[0]];
    for (let k = 1; k < pts.length; k++) if (k === pts.length - 1 || !clear(out.at(-1), pts[k + 1])) out.push(pts[k]);
    return out.slice(1);
  }
  const walkable = (x, z) => free(...cellOf(x, z));
  const randomFloor = () => { for (let k = 0; k < 200; k++) { const i = Math.floor(Math.random() * nx), j = Math.floor(Math.random() * nz); if (free(i, j)) return centre(i, j); } return [cx(floor), cz(floor)]; };

  const own = (m) => { m.material = m.material.clone(); return m.material; };
  const glass = byName(/^SM_Window_Glass/).map(own);
  const pics = {};
  for (const m of byName(/^SCREEN_/)) { m.visible = false; if (m.material?.map) pics[m.name.slice(7).toLowerCase()] = m.material.map; }
  const displayMesh = byName(/^SM_Laptop_Display$/)[0] || null;
  if (displayMesh) own(displayMesh);
  const screen = createScreen(displayMesh, pics);
  const bulb = byName(/^SM_Desk_Lamp_Bulb$/).map(own);
  const lampBox = boxOf(byName(/^SM_Desk_Lamp_Bulb$/));
  const plush = new THREE.Group();
  const plushMeshes = byName(/^PROP_Main_Plush_/);
  if (plushMeshes.length) {
    plush.position.copy(boxOf(plushMeshes).getCenter(new THREE.Vector3()));
    model.add(plush); plush.updateMatrixWorld(true);
    plushMeshes.forEach((m) => plush.attach(m));
  }
  const plushHome = { pos: plush.position.clone(), q: plush.quaternion.clone(), parent: model };
  const hub = boxOf(byName(/^SM_Bedside_Clock_Hub$/)).getCenter(new THREE.Vector3());
  const hands = ['Hour', 'Min', 'Sec'].map((n) => {
    const m = byName(new RegExp(`^SM_Bedside_Clock_Hand_${n}$`))[0];
    if (!m) return null;
    const pivot = new THREE.Group(); pivot.position.copy(hub); model.add(pivot); pivot.updateMatrixWorld(true); pivot.attach(m);
    const c = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()).sub(hub);
    return { pivot, rest: Math.atan2(c.z, c.y) };
  });

  const chair = new THREE.Group();
  const chairMeshes = byName(/^SM_Chair_/);
  if (chairMeshes.length) {
    chair.position.copy(seat.getCenter(new THREE.Vector3()));
    model.add(chair); chair.updateMatrixWorld(true);
    chairMeshes.forEach((m) => chair.attach(m));
  }
  const chairHome = chair.position.clone();
  const chairOut = new THREE.Vector3(-deskDir.x, 0, -deskDir.z).normalize().multiplyScalar(0.36);
  const backC = chairMeshes.length ? chair.worldToLocal(boxOf(byName(/^SM_Chair_Backrest$/)).getCenter(new THREE.Vector3())) : null;
  let swivel = backC && Math.hypot(backC.x, backC.z) > 0.05 ? deskYaw - Math.atan2(-backC.x, -backC.z) : 0;
  swivel = Math.atan2(Math.sin(swivel), Math.cos(swivel));
  const doors = ['L', 'R'].map((side) => {
    const door = byName(new RegExp(`^SM_Wardrobe_Door_${side}$`))[0];
    if (!door) return null;
    const b = new THREE.Box3().setFromObject(door), outer = side === 'L' ? b.min.z : b.max.z;
    const o = door.getWorldPosition(new THREE.Vector3());
    const atHinge = Math.abs(o.z - outer) < 0.03 && o.x >= b.min.x - 0.01 && o.x <= b.max.x + 0.01;
    const pivot = new THREE.Group();
    pivot.position.set(atHinge ? o.x : (b.min.x + b.max.x) / 2, 0, atHinge ? o.z : outer);
    model.add(pivot); pivot.updateMatrixWorld(true);
    pivot.attach(door);
    byName(new RegExp(`^SM_Wardrobe_Handle_${side}$`)).forEach((m) => pivot.attach(m));
    if (side === 'L') byName(/^PROP_Sakura_Charm_/).forEach((m) => pivot.attach(m));
    return { pivot, sign: side === 'L' ? -1 : 1 };
  }).filter(Boolean);
  const blankets = byName(/^SM_Bed_Blanket_(Main|Fold|Throw)$/).filter((m) => m.morphTargetDictionary && 'Cover' in m.morphTargetDictionary);
  const bookClosed = model.getObjectByName('PROP_Read_Book') || null, bookOpen = model.getObjectByName('PROP_Read_Book_Open') || null;
  if (bookOpen) bookOpen.visible = false;
  const book = bookClosed ? { closed: bookClosed, open: bookOpen, home: { parent: bookClosed.parent, pos: bookClosed.position.clone(), q: bookClosed.quaternion.clone() } } : null;
  const furnitureState = { chair: 0, wardrobe: 0, quilt: 0 };
  const furniture = {
    get: (name) => furnitureState[name] ?? 0,
    set(name, k) {
      k = Math.min(1, Math.max(0, k));
      furnitureState[name] = k;
      if (name === 'chair') {
        chair.position.copy(chairHome).addScaledVector(chairOut, k);
        const u = Math.min(1, k / 0.28);
        chair.rotation.y = swivel * u * u * (3 - 2 * u);
      }
      else if (name === 'wardrobe') for (const d of doors) d.pivot.rotation.y = d.sign * k * 1.75;
      else if (name === 'quilt') for (const m of blankets) m.morphTargetInfluences[m.morphTargetDictionary.Cover] = k;
    },
    seatAt: (k) => [chairHome.x + chairOut.x * k, seat.max.y, chairHome.z + chairOut.z * k + 0.02],
  };

  const wallBox = boxOf(byName(/^SM_Wall_(Left|Right)/));
  const wallTop = wallBox.isEmpty() ? 2.7 : wallBox.max.y;
  const ceilingShade = byName(/^(SM_Ceiling_Light_Shade|SM_Ceiling_Downlight_Lenses)$/).map(own);
  const openX = hasSide('x', floor.min.x) ? 1 : -1, openZ = hasSide('z', floor.min.z) ? 1 : -1;
  function hasSide(axis, at) { return byName(/^SM_Wall_(Left|Right)/).some((m) => { const b = new THREE.Box3().setFromObject(m); return b.max[axis] - b.min[axis] < 0.4 && Math.abs((b.min[axis] + b.max[axis]) / 2 - at) < 0.3; }); }
  const homeYaw = Math.atan2(openX, openZ);
  const home = { pos: [cx(box.rug) + 0.25 * -openX, cz(box.rug) - 0.4 * openZ], yaw: homeYaw };
  const inner = new THREE.Box3(new THREE.Vector3(floor.min.x + 0.2, 0.25, floor.min.z + 0.2), new THREE.Vector3(floor.max.x - 0.2, wallTop - 0.15, floor.max.z - 0.2));

  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  const wc = win.isEmpty() ? new THREE.Vector3(-1.2, 1.4, 0) : win.getCenter(new THREE.Vector3());
  sun.position.set(wc.x - 0.6, wc.y + 3.2, wc.z - 3.5);
  sun.target.position.set(wc.x - 0.4, 0, wc.z + 2.2);
  const ceiling = new THREE.PointLight(0xffe6c8, 0, 9, 1.4);
  ceiling.position.set(cx(floor), 2.5, cz(floor));
  const lamp = new THREE.PointLight(0xffd29a, 0, 3.2, 1.6);
  lamp.position.copy(lampBox.isEmpty() ? new THREE.Vector3() : lampBox.getCenter(new THREE.Vector3()));
  const lights = new THREE.Group();
  lights.add(hemi, sun, sun.target, ceiling, lamp);
  const viewMeshes = byName(/^ENV_Window_View_/);
  const view = [...new Set(viewMeshes.map((m) => m.material).filter((m) => m?.color))];
  const nightLights = model.getObjectByName('ENV_Window_Night_Lights') || null, nightMats = [];
  if (nightLights) nightLights.traverse((o) => { if (o.isMesh) { const m = own(o); m.transparent = true; m.depthWrite = false; nightMats.push(m); } });
  const glassBox = boxOf(byName(/^SM_Window_Glass/));

  const fx = {};
  for (const m of byName(/^fx_/)) {
    const name = m.name.slice(3), mat = own(m);
    Object.assign(mat, FX_BLEND[name] || { blending: THREE.AdditiveBlending });
    mat.transparent = true; mat.depthWrite = false;
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    mat.opacity = 0; mat.needsUpdate = true;
    m.visible = false;
    m.raycast = () => {};
    fx[name] = m;
  }
  const fxSet = (name, k) => { const m = fx[name]; if (!m) return; m.material.opacity = k; m.visible = k > 0.002; };
  const beamOf = (m) => {
    if (!m) return null;
    const p = m.geometry.attributes.position, near = [], far = [];
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      (glassBox.distanceToPoint(v) < 0.08 ? near : far).push(v);
    }
    if (!near.length || !far.length) return null;
    const lo = near.reduce((b, v) => b.expandByPoint(v), new THREE.Box3());
    const mean = (l) => l.reduce((s, v) => s.add(v), new THREE.Vector3()).divideScalar(l.length);
    return { lo, along: mean(far).sub(mean(near)) };
  };
  const beams = { day: beamOf(fx.window_shaft_day), afternoon: beamOf(fx.window_shaft_afternoon) };
  const beamOp = { day: 0, afternoon: 0 };
  const dustTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d'), r = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = r; x.fillRect(0, 0, 32, 32);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const dustPos = new Float32Array(DUST * 3), dustCol = new Float32Array(DUST * 3);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 0.012, map: dustTex, color: 0xfff0d8, vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false }));
  dust.frustumCulled = false; dust.visible = false; dust.raycast = () => {};
  const motes = Array.from({ length: DUST }, () => ({ set: null, age: 0, life: 0, v: new THREE.Vector3() }));
  const mv = new THREE.Vector3();
  function spawn(m, i) {
    const w = beamOp.day + beamOp.afternoon;
    m.set = w <= 0 ? null : Math.random() * w < beamOp.day ? 'day' : 'afternoon';
    m.age = 0; m.life = 5 + Math.random() * 7;
    const b = m.set && beams[m.set];
    if (!b) { m.set = null; dustCol.fill(0, i * 3, i * 3 + 3); return; }
    mv.set(b.lo.min.x + Math.random() * (b.lo.max.x - b.lo.min.x), b.lo.min.y + Math.random() * (b.lo.max.y - b.lo.min.y), (b.lo.min.z + b.lo.max.z) / 2)
      .addScaledVector(b.along, 0.08 + 0.8 * Math.random() ** 1.4);
    dustPos.set([mv.x, mv.y, mv.z], i * 3);
    m.v.set(Math.random() - 0.5, (Math.random() - 0.6) * 0.6, Math.random() - 0.5).multiplyScalar(0.025);
  }
  motes.forEach((m, i) => { spawn(m, i); m.age = Math.random() * m.life; });
  function update(dt) {
    const any = beamOp.day + beamOp.afternoon > 0.002 && (beams.day || beams.afternoon);
    dust.visible = !!any;
    if (!any) return;
    const t = performance.now() / 1000;
    motes.forEach((m, i) => {
      m.age += dt;
      if (m.age >= m.life || !m.set) spawn(m, i);
      if (!m.set) return;
      const k = i * 3;
      dustPos[k] += (m.v.x + Math.sin(t * 0.7 + i) * 0.006) * dt; dustPos[k + 1] += m.v.y * dt; dustPos[k + 2] += (m.v.z + Math.cos(t * 0.5 + i * 1.7) * 0.006) * dt;
      const b = Math.sin(Math.PI * Math.min(1, m.age / m.life)) * Math.min(1, beamOp[m.set] * DUST_GAIN);
      dustCol[k] = dustCol[k + 1] = dustCol[k + 2] = b;
    });
    dustGeo.attributes.position.needsUpdate = true; dustGeo.attributes.color.needsUpdate = true;
  }
  const vignette = { a: 0, color: new THREE.Color() };
  const grade = { k: 0, multiply: NIGHT_GRADE.multiply, screen: NIGHT_GRADE.screen, screenAlpha: NIGHT_GRADE.screenAlpha };
  const VIG_WARM = new THREE.Color('#5c2a20'), VIG_DUSK = new THREE.Color('#2c1c52');

  const sky = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x88aadd, toneMapped: false }));
  if (!glassBox.isEmpty()) {
    const c = glassBox.getCenter(new THREE.Vector3()), size = glassBox.getSize(new THREE.Vector3());
    if (view.length) {
      sky.scale.set(60, 60, 1);
      sky.position.set(c.x, c.y, boxOf(viewMeshes).min.z - 0.2);
    } else {
      sky.scale.set(size.x + 5, size.y + 5, 1);
      sky.position.set(c.x, c.y, glassBox.min.z - 0.35);
    }
    lights.add(sky);
  }
  lights.add(dust);

  const tint = new THREE.Color(), tmp = new THREE.Color(), tmp2 = new THREE.Color();
  function setTime(minute, { ceilingOn = false, lampOn = false, lampNear = lampOn, screenOn = false } = {}, scene) {
    const hr = ((minute / 60) % 24 + 24) % 24;
    let a = DAYC[0], b = DAYC[1];
    for (let k = 0; k < DAYC.length - 1; k++) if (hr >= DAYC[k].h && hr < DAYC[k + 1].h) { a = DAYC[k]; b = DAYC[k + 1]; break; }
    const t = (hr - a.h) / (b.h - a.h), e = t * t * (3 - 2 * t);
    hemi.color.lerpColors(a.sky, b.sky, e); hemi.groundColor.lerpColors(a.ground, b.ground, e);
    if (ceilingOn) hemi.groundColor.lerp(tmp2.set(0xf0cfb4), 0.75);
    hemi.intensity = THREE.MathUtils.lerp(a.k, b.k, e) + (ceilingOn ? 0.35 : 0);
    sun.color.lerpColors(a.sun, b.sun, e); sun.intensity = THREE.MathUtils.lerp(a.sk, b.sk, e);
    if (scene) scene.environmentIntensity = THREE.MathUtils.lerp(a.env, b.env, e) + (ceilingOn ? 0.3 : 0);
    renderer.toneMappingExposure = THREE.MathUtils.lerp(a.ex, b.ex, e);
    ceiling.intensity = ceilingOn ? 5.5 : 0;
    for (const s of ceilingShade) { if (s.emissive) { s.emissive.set(ceilingOn ? 0xfff0dc : 0x000000); s.emissiveIntensity = ceilingOn ? 1.2 : 0; } }
    lamp.intensity = lampOn ? 2.2 : 0;
    tmp.lerpColors(a.win, b.win, e);
    for (const g of glass) { g.emissive?.copy(tmp); if (g.emissive) g.emissiveIntensity = view.length ? THREE.MathUtils.lerp(a.glow, b.glow, e) : 0.35; }
    for (const [name, keys] of Object.entries(FX_HOURS)) fxSet(name, fxAt(keys, hr));
    beamOp.day = fxAt(FX_HOURS.window_shaft_day, hr); beamOp.afternoon = fxAt(FX_HOURS.window_shaft_afternoon, hr);
    fxSet('lamp_pool', lampOn ? LAMP_POOL : 0);
    const dark = 1 - THREE.MathUtils.clamp(sun.intensity, 0, 1);
    fxSet('screen_glow', screenOn ? THREE.MathUtils.lerp(SCREEN_GLOW[0], SCREEN_GLOW[1], dark) : 0);
    vignette.a = fxAt(VIGNETTE, hr);
    grade.k = fxAt(NIGHT_GRADE.hours, hr < 12 ? hr + 24 : hr);
    vignette.color.lerpColors(VIG_WARM, VIG_DUSK, THREE.MathUtils.smoothstep(hr, 17.5, 19));
    sky.material.color.copy(tmp);
    if (view.length) { tmp2.lerpColors(a.view, b.view, e); for (const m of view) m.color.copy(tmp2); }
    if (nightLights) {
      const on = hr >= 12 ? THREE.MathUtils.smoothstep(hr, 17.8, 19) : 1 - THREE.MathUtils.smoothstep(hr, 5, 6.2);
      for (const m of nightMats) m.opacity = on;
      nightLights.visible = on > 0.001;
    }
    for (const s of bulb) { if (s.emissive) { s.emissive.set(lampOn ? 0xffd29a : 0x000000); s.emissiveIntensity = lampOn ? 2 : 0; } }
    tint.lerpColors(a.tint, b.tint, e);
    if (ceilingOn) tint.lerp(tmp2.set(0xfff0e0), 0.75);
    else if (lampOn && lampNear) tint.lerp(tmp2.set(0xffe2bc), 0.35);
    const h12 = hr % 12, mins = minute % 60;
    const set = (k, ang) => { if (hands[k]) hands[k].pivot.rotation.x = ang - hands[k].rest; };
    set(0, (h12 / 12) * Math.PI * 2); set(1, (mins / 60) * Math.PI * 2); set(2, ((minute * 60) % 60) / 60 * Math.PI * 2);
    return tint;
  }

  const helper = new THREE.Box3Helper(new THREE.Box3(), 0xffc400);
  helper.visible = false;
  function hover(name) {
    const g = name && Object.entries(MENU).find(([k, v]) => v === name)?.[0];
    if (!g) { helper.visible = false; return; }
    const b = name === 'desk' ? box.desk.clone().union(box.chair) : name === 'bed' ? box.bed.clone().union(box.bedside) : box[g].clone();
    helper.box.copy(b.expandByScalar(0.03)); helper.visible = true;
  }

  return {
    model, meshes, box, spots, lights, helper, plush, plushHome, floor, furniture, home, inner, wallTop,
    moving: [plush, chair, ...blankets, bookClosed, bookOpen, ...doors.map((d) => d.pivot), ...hands.filter(Boolean).map((h) => h.pivot)].filter(Boolean),
    book,
    centre: new THREE.Vector3(cx(floor), 0, cz(floor)),
    path, walkable, randomFloor, setTime, hover,
    update,
    vignette,
    grade,
    fx,
    screen,
    menuOf: (mesh) => MENU[groupOfMesh.get(mesh)] || (mesh && /^SM_Floor$|^SM_Pastel_Rug$/.test(mesh.name) ? 'floor' : null),
    isFloor: (mesh) => !!mesh && /^SM_Floor$|^SM_Pastel_Rug$|^SM_Slippers/.test(mesh.name),
  };
}
