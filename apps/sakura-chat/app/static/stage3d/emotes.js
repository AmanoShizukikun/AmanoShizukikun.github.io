import * as THREE from '/apps/sakura-chat/app/stage/vendor/three/three.module.js';

const SPOT = {
  question: [0.2, 0.17, 0.15], exclaim: [0.2, 0.17, 0.15], dots: [0.2, 0.17, 0.15],
  sweat: [0.11, 0.1, 0.07], anger: [0.12, 0.17, 0.09], heart: [0.19, 0.16, 0.1], note: [0.2, 0.15, 0.1],
  zzz: [0.17, 0.15, 0.11], sparkle: [0.19, 0.17, 0.1],
};
const MARGIN = 0.9;

export function createEmotes(art, motion) {
  const scene = new THREE.Scene();
  const material = new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 });
  const sprite = new THREE.Sprite(material);
  sprite.visible = false;
  sprite.renderOrder = 10;
  scene.add(sprite);
  const textures = {};
  const ready = Promise.all(Object.entries(art || {}).map(async ([name, markup]) => {
    try {
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
      await img.decode();
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      c.getContext('2d').drawImage(img, 0, 0, 256, 256);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      textures[name] = t;
    } catch {}
  }));
  const right = new THREE.Vector3(), up = new THREE.Vector3(), at = new THREE.Vector3(), ndc = new THREE.Vector3();
  let shown = '';

  return {
    scene, ready,
    update(emote, head, camera) {
      if (!emote || !SPOT[emote.kind]) { sprite.visible = false; return; }
      const m = motion(emote.kind, emote.age, emote.hold), tex = textures[m.art];
      if (!tex || m.opacity <= 0.001) { sprite.visible = false; return; }
      if (shown !== m.art) { material.map = tex; material.needsUpdate = true; shown = m.art; }
      const [r, u, size] = SPOT[emote.kind];
      right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
      at.copy(head).addScaledVector(right, r + m.dx * size).addScaledVector(up, u - m.dy * size);
      const depth = Math.max(0.05, at.distanceTo(camera.position));
      const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / camera.zoom;
      const halfY = (size * m.scale) / (2 * depth * tan), halfX = halfY / camera.aspect;
      ndc.copy(at).project(camera);
      if (ndc.z < 1) {
        ndc.x = Math.min(MARGIN - halfX, Math.max(-MARGIN + halfX, ndc.x));
        ndc.y = Math.min(MARGIN - halfY, Math.max(-MARGIN + halfY, ndc.y));
        at.copy(ndc).unproject(camera);
      }
      sprite.position.copy(at);
      sprite.scale.set(size * m.scale, size * m.scale, 1);
      material.rotation = -m.rot;
      material.opacity = m.opacity;
      sprite.visible = true;
    },
    dispose() {
      for (const t of Object.values(textures)) t.dispose();
      material.dispose();
    },
  };
}
