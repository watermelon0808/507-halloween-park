import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAKE,SITES } from './adventure-rules.js';

function keepDockClear(point){
  for(const site of Object.values(SITES)){
    const dx=point.x-site.x,dz=point.z-site.z,distance=Math.hypot(dx,dz);
    if(distance>0.001&&distance<6){const p=(6-distance)/6,weight=p*p*(3-2*p),shift=(6-distance)*weight;point.x+=dx/distance*shift;point.z+=dz/distance*shift;}
  }
}

export function createLakeLife(scene) {
  const root = new THREE.Group(); root.name = 'star-lake-life'; scene.add(root);
  const geometries = new Set(), materials = new Set();
  const geometry = g => { geometries.add(g); return g; };
  const material = m => { materials.add(m); return m; };
  const standard = (color, extra = {}) => material(new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra }));
  const basic = (color, extra = {}) => material(new THREE.MeshBasicMaterial({ color, ...extra }));
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  const sphere = geometry(new THREE.SphereGeometry(1, 12, 8));
  const cube = geometry(new THREE.BoxGeometry(1, 1, 1));
  const cone = geometry(new THREE.ConeGeometry(1, 1, 7));
  function part(g, m, parent, x, y, z, sx = 1, sy = 1, sz = 1) {
    const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); parent.add(mesh); return mesh;
  }

  const fishParts = [
    new THREE.SphereGeometry(0.12, 10, 6).scale(0.7, 0.75, 2),
    new THREE.ConeGeometry(0.14, 0.22, 3).rotateX(Math.PI / 2).translate(0, 0, 0.3),
  ];
  const fishGeometry = geometry(mergeGeometries(fishParts));
  fishParts.forEach(g => g.dispose());
  const fish = new THREE.InstancedMesh(fishGeometry, standard(0xffffff, { metalness: 0.15 }), 64);
  fish.name = 'lake-fish-school'; fish.instanceMatrix.setUsage(THREE.DynamicDrawUsage); fish.frustumCulled = false; root.add(fish);
  const palette = [0xf3bb61, 0x69cbbd, 0xc9d5f2, 0xf08e90];
  for (let i = 0; i < fish.count; i++) fish.setColorAt(i, color.setHex(palette[i % palette.length]));
  fish.instanceColor.needsUpdate = true;

  const sharkMaterial = standard(0x73949b), sharkBelly = standard(0xc4d4cf);
  const dark = standard(0x132830), gold = standard(0xc09a58, { metalness: 0.3 });
  const sharks = [];
  for (let i = 0; i < 2; i++) {
    const group = new THREE.Group(); group.name = `viewing-shark-${i}`; root.add(group);
    part(sphere, sharkMaterial, group, 0, 0, 0, 0.5, 0.43, 1.6);
    part(sphere, sharkBelly, group, 0, -0.2, -0.1, 0.43, 0.2, 1.4);
    part(sphere, sharkMaterial, group, 0, 0, -1.05, 0.38, 0.32, 0.8);
    const dorsal = part(cone, sharkMaterial, group, 0, 0.61, 0.12, 0.11, 0.8, 0.55); dorsal.rotation.x = -0.2;
    for (const side of [-1, 1]) {
      const fin = part(cone, sharkMaterial, group, side * 0.62, -0.08, 0.2, 0.16, 0.9, 0.5); fin.rotation.z = side * -1.2;
      part(sphere, dark, group, side * 0.34, 0.1, -1.22, 0.05, 0.05, 0.065);
    }
    part(cube, dark, group, 0, -0.13, -1.72, 0.35, 0.022, 0.035);
    const tail = new THREE.Group(); tail.position.z = 1.5; group.add(tail);
    for (const side of [-1, 1]) {
      const fin = part(cone, sharkMaterial, tail, 0, side * 0.3, 0.17, 0.09, 0.8, 0.44); fin.rotation.x = side * 0.4 + (side < 0 ? Math.PI : 0);
    }
    sharks.push({ group, tail });
  }

  const stone = standard(0x6a8b80);
  for (const x of [-5, -1]) {
    part(cube, stone, root, x, -7.6, 3, 0.7, 2.8, 0.7);
    part(cube, gold, root, x, -6.3, 3, 0.95, 0.18, 0.95);
  }
  part(cube, stone, root, -3, -6.05, 3, 5, 0.48, 0.85);
  const chest = new THREE.Group(); chest.name = 'lake-treasure-chest'; chest.position.set(3, -8.55, 8); root.add(chest);
  const chestWood = standard(0x58483b);
  part(cube, chestWood, chest, 0, 0, 0, 1.5, 0.75, 1);
  part(cube, gold, chest, 0, 0.4, 0, 1.65, 0.15, 1.1);
  for (const x of [-0.55, 0.55]) part(cube, gold, chest, x, 0.05, 0, 0.1, 0.88, 1.06);
  part(cube, gold, chest, 0, 0.1, 0.53, 0.22, 0.3, 0.08);
  part(geometry(new THREE.OctahedronGeometry(0.35)), basic(0x78e4cc), chest, 0.1, 0.8, 0, 0.6, 1.5, 0.6);

  const coral = new THREE.InstancedMesh(cone, standard(0xffffff, { emissive: 0x203d38, emissiveIntensity: 0.6 }), 42);
  coral.name = 'lake-coral-garden';
  const coralPalette = [0xd69487, 0x74beb4, 0x9c87be];
  for (let i = 0; i < coral.count; i++) {
    const a = i * 2.399963, r = 0.4 + (i % 8) * 0.055;
    dummy.position.set(Math.cos(a) * LAKE.radiusX * r, -8.5, LAKE.z + Math.sin(a) * LAKE.radiusZ * r);
    dummy.rotation.set(Math.sin(i) * 0.3, a, Math.cos(i) * 0.3);
    dummy.scale.set(0.12 + i % 3 * 0.025, 0.8 + i % 4 * 0.25, 0.12);
    dummy.updateMatrix(); coral.setMatrixAt(i, dummy.matrix); coral.setColorAt(i, color.setHex(coralPalette[i % 3]));
  }
  coral.instanceMatrix.needsUpdate = coral.instanceColor.needsUpdate = true; root.add(coral);

  const grassGeometry = geometry(new THREE.PlaneGeometry(0.22, 1, 1, 2).translate(0, 0.5, 0));
  const seaGrass = new THREE.InstancedMesh(grassGeometry, standard(0x338f79, { side: THREE.DoubleSide, forceSinglePass: true }), 26);
  seaGrass.name = 'lake-seagrass'; seaGrass.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(seaGrass);
  const wreck = new THREE.Group(); wreck.name = 'lake-shipwreck'; wreck.position.set(-4, LAKE.bottom + 0.22, 12); wreck.rotation.y = 0.55; root.add(wreck);
  const wreckPlanks = new THREE.InstancedMesh(cube, chestWood, 11);
  for (let i = 0; i < wreckPlanks.count; i++) {
    const side = i % 2 ? -1 : 1;
    dummy.position.set(side * (0.45 + (i % 3) * 0.12), 0.14 + i % 3 * 0.12, (Math.floor(i / 2) - 2.5) * 0.55);
    dummy.rotation.set(side * 0.12, Math.sin(i) * 0.09, side * 0.25);
    dummy.scale.set(0.24, 0.15, 1.35); dummy.updateMatrix(); wreckPlanks.setMatrixAt(i, dummy.matrix);
  }
  wreck.add(wreckPlanks);
  const mast = part(geometry(new THREE.CylinderGeometry(0.07, 0.11, 2.3, 7)), chestWood, wreck, 0, 0.92, 0.1);
  mast.rotation.z = 0.32;

  const bubbleMaterial = basic(0xa4e8e4, { transparent: true, opacity: 0.3, depthWrite: false });
  const bubbles = new THREE.InstancedMesh(sphere, bubbleMaterial, 22);
  bubbles.name = 'lake-bubbles'; bubbles.instanceMatrix.setUsage(THREE.DynamicDrawUsage); bubbles.frustumCulled = false; root.add(bubbles);

  const ghostRoot = new THREE.Group(); ghostRoot.name = 'night-lake-ghosts'; root.add(ghostRoot);
  const ghostMaterials = [];
  const ghostMat = (color, opacity) => {
    const m = basic(color, { transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    ghostMaterials.push({ m, opacity }); return m;
  };
  const eyes = ghostMat(0x153139, 0.96), halo = ghostMat(0xe8e9bc, 0.8);
  const ghostSkirt = geometry(new THREE.CylinderGeometry(0.42, 0.64, 0.8, 12, 1, true));
  const definitions = [
    { id: 'air-ghost', name: '云朵幽灵', medium: 'air', color: 0xc5b4fa, role: '飞行幽灵', greeting: '抬头看，晚风正在替我梳头。', lines: ['我住在湖边的风里，飞起来就能追上我。', '整点烟花时，星湖上空是我最喜欢的位置。'] },
    { id: 'land-ghost', name: '南瓜漫游者', medium: 'land', color: 0xffb978, role: '陆地幽灵', greeting: '别急着赶路，沿湖走一圈再说。', lines: ['岸边的骷髅朋友每天都会绕湖巡游。', '钓鱼码头、潜水入口和合照点都在南岸。'] },
    { id: 'water-ghost', name: '水母守望者', medium: 'water', color: 0x79e2d7, role: '水中幽灵', greeting: '欢迎来到水下，泡泡会替你带路。', lines: ['这两条鲨鱼只是来观赏游园的，不会伤害同学。', '湖底有珊瑚、遗迹和发光宝箱，慢慢找。'] },
  ];
  const ghosts = definitions.map(def => {
    const group = new THREE.Group(); group.name = def.id; ghostRoot.add(group);
    const m = ghostMat(def.color, 0.76);
    part(sphere, m, group, 0, 1.05, 0, 0.52, 0.59, 0.52);
    part(ghostSkirt, m, group, 0, 0.58, 0);
    for (const x of [-0.18, 0.18]) part(sphere, eyes, group, x, 1.16, 0.48, 0.075, 0.12, 0.04);
    part(sphere, eyes, group, 0, 0.94, 0.51, 0.065, 0.07, 0.03);
    if (def.medium === 'air') for (const side of [-1, 1]) {
      const wing = part(sphere, m, group, side * 0.7, 1, 0, 0.5, 0.14, 0.35); wing.rotation.z = side * 0.3;
    }
    if (def.medium === 'land') {
      part(cube, eyes, group, 0, 1.68, 0, 1.1, 0.12, 0.85);
      part(cube, m, group, 0, 1.89, 0, 0.6, 0.4, 0.55);
    }
    if (def.medium === 'water') for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      part(cone, m, group, Math.cos(a) * 0.37, 0.06, Math.sin(a) * 0.37, 0.09, 0.7, 0.09).rotation.z = Math.PI;
    }
    part(geometry(new THREE.TorusGeometry(0.65, 0.025, 5, 24)), halo, group, 0, 2.1, 0).rotation.x = -Math.PI / 2;
    const interactable = { ...def, kind: 'ghost', position: group.position, object: group, avatar: { group }, active: false };
    return { group, interactable };
  });
  // Ten background ghosts use two draws, while only the three hosts accept dialogue.
  function merged(parts) {
    const result = geometry(mergeGeometries(parts));
    parts.forEach(part => part.dispose());
    return result;
  }
  const backgroundBody = merged([
    new THREE.SphereGeometry(0.52, 10, 7).scale(1, 1.13, 1).translate(0, 1.05, 0),
    new THREE.CylinderGeometry(0.42, 0.64, 0.8, 10, 1, true).translate(0, 0.58, 0),
  ]);
  const backgroundFace = merged([
    ...[-0.18, 0.18].map(x => new THREE.SphereGeometry(0.09, 6, 4).scale(0.83, 1.3, 0.44).translate(x, 1.16, 0.48)),
    new THREE.SphereGeometry(0.065, 6, 4).scale(1, 1.1, 0.46).translate(0, 0.94, 0.51),
  ]);
  const backgroundGhosts = new THREE.InstancedMesh(backgroundBody, ghostMat(0xffffff, 0.58), 10);
  const backgroundFaces = new THREE.InstancedMesh(backgroundFace, eyes, 10);
  backgroundGhosts.name = 'decorative-lake-ghosts'; backgroundFaces.name = 'decorative-ghost-faces';
  for (const object of [backgroundGhosts, backgroundFaces]) {
    object.instanceMatrix.setUsage(THREE.DynamicDrawUsage); object.frustumCulled = false; ghostRoot.add(object);
  }
  for (let i = 0; i < 10; i++) backgroundGhosts.setColorAt(i, color.setHex(i < 4 ? 0xc5b4fa : i < 7 ? 0xffb978 : 0x79e2d7));
  backgroundGhosts.instanceColor.needsUpdate = true;
  let disposed = false, talkingId = null, heldAt = 0, lastTime = 0;
  const heldPosition = new THREE.Vector3(), listenerPosition = new THREE.Vector3(), routePosition = new THREE.Vector3(), returning = new Map();
  function setTalking(id, playerPosition) {
    const target = ghosts.find(ghost => ghost.interactable.id === id);
    const nextId = target?.interactable.id ?? null;
    if (nextId !== talkingId) {
      const previous = ghosts.find(ghost => ghost.interactable.id === talkingId);
      if (previous) returning.set(talkingId, { start: previous.group.position.clone(), at: null });
      talkingId = nextId;
      if (target) { heldPosition.copy(target.group.position); heldAt = lastTime; returning.delete(talkingId); }
    }
    if (playerPosition) listenerPosition.copy(playerPosition);
  }
  function update(dt, time, nightBlend) {
    if (disposed) return;
    const t = Number.isFinite(time) ? time : 0;
    lastTime = t;
    const night = THREE.MathUtils.clamp(nightBlend || 0, 0, 1);
    for (let i = 0; i < fish.count; i++) {
      const a = i * 2.399963 + t * (0.12 + i % 4 * 0.018), r = 0.28 + i % 11 * 0.055;
      dummy.position.set(Math.cos(a) * 11 * r, -2 - i % 6 * 0.74 + Math.sin(t * 1.4 + i) * 0.15, LAKE.z + Math.sin(a) * 14 * r);
      dummy.rotation.set(0, Math.atan2(11 * Math.sin(a), -14 * Math.cos(a)), Math.sin(t * 3 + i) * 0.06);
      dummy.scale.setScalar(0.8 + i % 4 * 0.2); dummy.updateMatrix(); fish.setMatrixAt(i, dummy.matrix);
    }
    fish.instanceMatrix.needsUpdate = true;
    sharks.forEach(({ group, tail }, i) => {
      const a = t * 0.075 + i * Math.PI;
      group.position.set(Math.cos(a) * 7.4, -4.45 - i + Math.sin(t * 0.15 + i) * 0.25, LAKE.z + Math.sin(a) * 10.2);
      group.rotation.set(0, Math.atan2(7.4 * Math.sin(a), -10.2 * Math.cos(a)), Math.sin(a * 2) * 0.06);
      tail.rotation.y = Math.sin(t * 2.8 + i) * 0.3;
    });
    for (let i = 0; i < seaGrass.count; i++) {
      const a = i * 2.399963, r = 0.5 + i % 5 * 0.065;
      dummy.position.set(LAKE.x + Math.cos(a) * LAKE.radiusX * r, LAKE.bottom + 0.03, LAKE.z + Math.sin(a) * LAKE.radiusZ * r);
      dummy.rotation.set(Math.sin(t * 0.8 + i) * 0.18, a, Math.cos(t * 0.7 + i) * 0.12);
      dummy.scale.set(0.7 + i % 3 * 0.2, 0.7 + i % 4 * 0.24, 1); dummy.updateMatrix(); seaGrass.setMatrixAt(i, dummy.matrix);
    }
    seaGrass.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < bubbles.count; i++) {
      const a = i * 2.399963, phase = ((t * 0.12 + i * 0.618034) % 1 + 1) % 1;
      dummy.position.set(Math.cos(a) * (2 + i % 5), -8.5 + phase * 8, LAKE.z + Math.sin(a) * (3 + i % 6));
      dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(0.035 + phase * 0.035); dummy.updateMatrix(); bubbles.setMatrixAt(i, dummy.matrix);
    }
    bubbles.instanceMatrix.needsUpdate = true;
    ghostRoot.visible = night > 0.005;
    ghostMaterials.forEach(({ m, opacity }) => { m.opacity = opacity * night; });
    ghosts[0].group.position.set(Math.cos(t * 0.12) * 16.5, 6.6 + Math.sin(t * 0.4) * 1.6, LAKE.z + Math.sin(t * 0.12) * 19.5);
    ghosts[1].group.position.set(Math.cos(t * 0.09 + 1.1) * 16, 0.15 + Math.sin(t * 1.2) * 0.08, LAKE.z + Math.sin(t * 0.09 + 1.1) * 19);
    keepDockClear(ghosts[1].group.position);
    ghosts[2].group.position.set(Math.cos(t * 0.14 + 2) * 6.5, -5 + Math.cos(t * 0.4) * 0.65, LAKE.z + Math.sin(t * 0.14 + 2) * 8.5);
    ghosts.forEach(({ group, interactable }, i) => {
      let targetYaw = Math.sin(t * 0.15 + i) * 0.4;
      if (interactable.id === talkingId) {
        group.position.copy(heldPosition); group.position.y += Math.sin((t - heldAt) * 1.4) * .03;
        targetYaw = Math.atan2(listenerPosition.x - group.position.x, listenerPosition.z - group.position.z);
      } else if (returning.has(interactable.id)) {
        const transition = returning.get(interactable.id); transition.at ??= t;
        const p = THREE.MathUtils.clamp((t - transition.at) / 1.5, 0, 1), blend = p * p * (3 - 2 * p);
        routePosition.copy(group.position); group.position.lerpVectors(transition.start, routePosition, blend);
        if (p >= 1) returning.delete(interactable.id);
      }
      if (talkingId === interactable.id || returning.has(interactable.id)) {
        const angle = Math.atan2(Math.sin(targetYaw - group.rotation.y), Math.cos(targetYaw - group.rotation.y));
        group.rotation.y += angle * (1 - Math.exp(-Math.max(0, Math.min(.1, dt || 0)) * 7));
      } else group.rotation.y = targetYaw;
      interactable.active = night > 0.15;
    });
    for (let i = 0; i < 10; i++) {
      const air = i < 4, land = i >= 4 && i < 7;
      const a = t * (air ? 0.105 : land ? 0.075 : 0.13) + i * 2.399963;
      dummy.position.set(LAKE.x + Math.cos(a) * (air ? 17 : land ? 16.3 : 6.8), air ? 6.6 + Math.sin(t * 0.4 + i) * 1.5 : land ? 0.1 + Math.sin(t + i) * 0.08 : -5 + Math.sin(t * 0.3 + i) * 0.6, LAKE.z + Math.sin(a) * (air ? 20 : land ? 19.3 : 9));
      if(land)keepDockClear(dummy.position);
      dummy.rotation.set(0, -a, 0); dummy.scale.setScalar(0.65 + i % 3 * 0.1); dummy.updateMatrix();
      backgroundGhosts.setMatrixAt(i, dummy.matrix); backgroundFaces.setMatrixAt(i, dummy.matrix);
    }
    backgroundGhosts.instanceMatrix.needsUpdate = backgroundFaces.instanceMatrix.needsUpdate = true;
  }
  update(0, 0, 0);
  return {
    root, update, setTalking,
    artHooks: { root, fish, sharks, ghosts, ghostRoot, backgroundGhosts, backgroundFaces, seaGrass, bubbles },
    interactables: ghosts.map(ghost => ghost.interactable),
    dispose() {
      if (disposed) return; disposed = true; root.removeFromParent();
      root.traverse(object => { if (object.isInstancedMesh) object.dispose(); });
      geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
    },
  };
}
