import * as THREE from 'three';
import {
  RELIC, RELIC_CLUES, RELIC_RUNES, RELIC_RUNE_SEQUENCE, RELIC_PADS, RELIC_TREASURE,
  RELIC_GUARD, RELIC_GATES, RELIC_OBSTACLES, RELIC_BEAMS, getClosedRelicGates, getRelicBeamState,
} from './relic-rules.js';

const TAU = Math.PI * 2;
const ELEMENT_COLORS = { fire: 0xff9b59, water: 0x6de4e3, lightning: 0xc7a0ff };
const progress = (time, start, duration) => THREE.MathUtils.clamp((time - start) / duration, 0, 1);
const ease = value => value * value * (3 - 2 * value);

export function createRelicWorld(scene) {
  const root = new THREE.Group(); root.name = 'tidal-relic-world'; root.visible = false; scene.add(root);
  const geometries = new Set(), materials = new Set(), textures = new Set();
  const ownGeometry = geometry => (geometries.add(geometry), geometry);
  const ownMaterial = material => (materials.add(material), material);
  const boxGeometry = ownGeometry(new THREE.BoxGeometry(1, 1, 1));
  const columnGeometry = ownGeometry(new THREE.CylinderGeometry(1, 1, 1, 10));
  const sphereGeometry = ownGeometry(new THREE.SphereGeometry(1, 12, 8));
  const crystalGeometry = ownGeometry(new THREE.OctahedronGeometry(1));
  const coneGeometry = ownGeometry(new THREE.ConeGeometry(1, 1, 7));
  const ringGeometry = ownGeometry(new THREE.TorusGeometry(1, 0.035, 5, 40));
  const archGeometry = ownGeometry(new THREE.TorusGeometry(1, 0.045, 5, 32, Math.PI));
  const dummy = new THREE.Object3D();
  const x0 = RELIC.x, floor = RELIC.floor, height = RELIC.ceiling - floor;
  const colliders = [], cameraOccluders = [], staticColliders = [], batches = new Map();
  let disposed = false, previousPhase = -1, snapshotReady = false, snapshotId = null;
  let guardAlive = true, guardDeathAt = -Infinity, chestOpened = false, chestOpenAt = -Infinity;

  function canvasTexture(width, h, paint) {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = h;
    const ctx = canvas.getContext('2d'); if (!ctx) return null;
    paint(ctx);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    textures.add(texture); return texture;
  }
  const masonryMap = canvasTexture(256, 256, ctx => {
    ctx.fillStyle = '#283e42'; ctx.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 8; row++) for (let col = -1; col < 9; col++) {
      const shade = 145 + ((row * 17 + col * 11 + 100) % 6) * 7;
      ctx.fillStyle = `rgb(${shade - 12},${shade + 4},${shade})`;
      ctx.fillRect(col * 32 + row % 2 * 16 + 1, row * 32 + 1, 30, 30);
    }
  });
  if (masonryMap) { masonryMap.wrapS = masonryMap.wrapT = THREE.RepeatWrapping; }
  const standard = (color, extra = {}) => ownMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra }));
  const basic = (color, extra = {}) => ownMaterial(new THREE.MeshBasicMaterial({ color, toneMapped: false, ...extra }));
  const stone = standard(0x48666c, { map: masonryMap, emissive: 0x1c4148, emissiveIntensity: 0.28 });
  const floorStone = standard(0x355158, { map: masonryMap, emissive: 0x18343a, emissiveIntensity: 0.2 });
  const dark = standard(0x18323b, { emissive: 0x10232e, emissiveIntensity: 0.3 });
  const bronze = standard(0x9d8051, { roughness: 0.65, metalness: 0.45 });
  const cyan = basic(0x70e3d2), gold = basic(0xffce79), purple = basic(0xb294e4);
  const dimCyan = basic(0x3b8e96);

  function mesh(name, geometry, material, position, scale = [1, 1, 1], parent = root) {
    const object = new THREE.Mesh(geometry, material); object.name = name;
    object.position.set(...position); object.scale.set(...scale); parent.add(object); return object;
  }
  function put(geometry, material, position, scale = [1, 1, 1], rotation = [0, 0, 0]) {
    const key = `${geometry.id}/${material.id}`;
    if (!batches.has(key)) batches.set(key, { geometry, material, records: [] });
    batches.get(key).records.push({ position, scale, rotation });
  }
  const putBox = (material, x, y, z, w, h, d) => put(boxGeometry, material, [x, y, z], [w, h, d]);
  function boundary(id, minX, maxX, minY, maxY, minZ, maxZ) {
    const record = { id, minX, maxX, minY, maxY, minZ, maxZ }; staticColliders.push(record);
    putBox(stone, (minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2, maxX - minX, maxY - minY, maxZ - minZ);
  }
  const guardSouth = RELIC_GATES.find(gate => gate.id === 'beam-gate').z - 1;
  const guardNorth = RELIC_GATES.find(gate => gate.id === 'guard-gate').z + 1;
  const roomSections = [
    [RELIC.bounds.maxZ, RELIC.water.maxZ, 10, floor],
    [RELIC.water.maxZ, RELIC.water.minZ, 10, RELIC.water.bottom],
    [RELIC.water.minZ, guardSouth, 10, floor], [guardSouth, guardNorth, 13, floor], [guardNorth, RELIC.bounds.minZ, 10, floor],
  ];
  for (const [index, [south, north, halfWidth, bottom]] of roomSections.entries()) {
    const centerZ = (south + north) / 2, depth = south - north;
    for (const side of [-1, 1]) boundary(`wall-${index}-${side}`, x0 + side * halfWidth - (side < 0 ? 0.7 : 0), x0 + side * halfWidth + (side > 0 ? 0.7 : 0), bottom, RELIC.ceiling + 0.5, north, south);
    putBox(dark, x0, RELIC.ceiling + 0.25, centerZ, halfWidth * 2, 0.5, depth);
    putBox(floorStone, x0, bottom - 0.25, centerZ, halfWidth * 2, 0.5, depth);
    for (let z = north + 1; z < south; z += 2) for (let x = -halfWidth + 1; x < halfWidth; x += 2) {
      putBox(floorStone, x0 + x, bottom - 0.165, z, 1.96, 0.38, Math.min(1.96, (south - z) * 2));
    }
    for (const side of [-1, 1]) putBox(bronze, x0 + side * (halfWidth - 0.1), bottom + 0.32, centerZ, 0.15, 0.22, depth);
  }
  for (const z of [RELIC.bounds.maxZ + 0.3, RELIC.bounds.minZ - 0.3]) boundary(`end-wall-${z}`, x0 - 10.7, x0 + 10.7, floor, RELIC.ceiling + 0.5, z - 0.3, z + 0.3);
  for (const z of [guardSouth, guardNorth]) for (const side of [-1, 1]) putBox(stone, x0 + side * 11.5, floor + height / 2, z, 3, height, 0.35);
  for (const box of RELIC_OBSTACLES) {
    staticColliders.push(box);
    putBox(stone, (box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, (box.minZ + box.maxZ) / 2, box.maxX - box.minX, box.maxY - box.minY, box.maxZ - box.minZ);
    for (const y of [box.minY + 0.35, box.maxY - 0.35]) putBox(bronze, (box.minX + box.maxX) / 2, y, (box.minZ + box.maxZ) / 2, box.maxX - box.minX + 0.14, 0.18, box.maxZ - box.minZ + 0.14);
  }

  const labelLines = [
    ['潮汐遗迹 · 地下古殿', '向北深入 · 依次解开机关'],
    ['沉水密室', '自由呼吸 · T 下潜 · 近身按 E 取线索'],
    ['回声符文厅', '碑文：潮汐 → 雷鸣 → 余烬'],
    ['共鸣踏板', '踏板数 = 队伍人数 · 全员保持 2 秒充能'],
    ['星光束走廊', '金色预警 · 红色危险 · 青色缺口可通行'],
    ['潮汐守卫', '观察胸口弱点 · 选择对应元素攻击'],
    ['失落的古殿', '击败守卫 · 靠近古殿宝箱按 E'],
    ['沉水密室 · 气闸', '自由呼吸 · T 下潜 / Space 上浮'],
  ];
  const labelAtlas = canvasTexture(1024, 2048, ctx => {
    ctx.fillStyle = '#142d35'; ctx.fillRect(0, 0, 1024, 2048);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    labelLines.forEach(([title, instruction], index) => {
      ctx.strokeStyle = '#a98c55'; ctx.lineWidth = 4; ctx.strokeRect(10, index * 256 + 10, 1004, 236);
      ctx.fillStyle = '#f4d89b'; ctx.font = 'bold 66px "Microsoft YaHei", sans-serif'; ctx.fillText(title, 512, index * 256 + 90);
      ctx.fillStyle = '#8fddd9'; ctx.font = '34px "Microsoft YaHei", sans-serif'; ctx.fillText(instruction, 512, index * 256 + 179);
    });
  });
  const labelMaterial = basic(labelAtlas ? 0xffffff : 0x24434b, { map: labelAtlas });
  function label(index, z, y = RELIC.ceiling - 1.35, width = 11) {
    const geometry = ownGeometry(new THREE.PlaneGeometry(width, width / 4));
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, (7 - index + uv.getY(i)) / 8);
    uv.needsUpdate = true;
    return mesh(`relic-room-label-${index}`, geometry, labelMaterial, [x0, y, z]);
  }
  label(0, 1, RELIC.ceiling - 1.4, 12);
  label(1, RELIC.water.maxZ - 0.4); label(7, RELIC.water.minZ + 0.4);
  label(2, -43.5); label(3, -55.5); label(4, -65); label(5, -87); label(6, -117);

  const gates = RELIC_GATES.map(def => {
    const parts = [];
    for (const side of [-1, 1]) {
      const panel = mesh(`relic-gate-${def.id}-${side}`, boxGeometry, dark, [x0 + side * 5, floor + height / 2, def.z], [10, height, 0.65]);
      cameraOccluders.push(panel); parts.push(panel);
      parts.push(mesh(`relic-gate-sigil-${def.id}-${side}`, crystalGeometry, gold, [x0 + side * 1.5, floor + 4.2, def.z + 0.36], [0.45, 1.1, 0.12]));
    }
    put(archGeometry, bronze, [x0, floor + 1, def.z + 0.05], [10.2, height - 1.25, 1]);
    for (const side of [-1, 1]) putBox(bronze, x0 + side * 10.2, floor + height / 2, def.z, 0.34, height, 0.95);
    return { ...def, parts, restY: parts.map(part => part.position.y), opened: false, startedAt: -Infinity, collider: { id: def.id, minX: x0 - 10, maxX: x0 + 10, minY: floor, maxY: RELIC.ceiling, minZ: def.z - 0.325, maxZ: def.z + 0.325 } };
  });
  for (const z of [3, -10, -18, -36, -45, -58, -69, -78, -91, -108, -122]) {
    const width = z < -86 && z > -114 ? 12.8 : 9.8;
    put(archGeometry, stone, [x0, floor + 1, z], [width, height - 1.3, 1.5]);
    for (const side of [-1, 1]) {
      put(columnGeometry, stone, [x0 + side * (width + 0.45), floor + height / 2, z], [0.25, height, 0.25]);
      put(crystalGeometry, cyan, [x0 + side * (width - 0.3), floor + 3, z + 0.15], [0.18, 0.52, 0.18]);
    }
  }

  const waterMaterial = ownMaterial(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uVertical: { value: 0 } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `varying vec2 vUv;uniform float uTime;uniform float uVertical;void main(){
      float lines=pow(.5+.5*sin(vUv.x*85.0+sin(vUv.y*24.0-uTime*2.0)),7.0);
      float wave=sin(vUv.x*30.0+uTime)*sin(vUv.y*30.0-uTime*.7);
      gl_FragColor=vec4(vec3(.055,.34,.41)+lines*vec3(.10,.28,.24)+wave*.025,.26+lines*.19);
      #include <colorspace_fragment>
    }`,
  }));
  const waterPlane = ownGeometry(new THREE.PlaneGeometry(1, 1));
  const water = mesh('relic-wet-room-water', waterPlane, waterMaterial, [x0, RELIC.water.surface, (RELIC.water.minZ + RELIC.water.maxZ) / 2], [20, RELIC.water.maxZ - RELIC.water.minZ, 1]);
  water.rotation.x = -Math.PI / 2;
  for (const [index, z] of [RELIC.water.maxZ, RELIC.water.minZ].entries()) {
    mesh(`relic-airlock-waterfall-${index}`, waterPlane, waterMaterial, [x0, (floor + RELIC.ceiling) / 2, z], [20, height, 1]);
    putBox(cyan, x0, floor + 0.04, z + (index ? -0.1 : 0.1), 19.7, 0.06, 0.22);
  }
  for (let i = 0; i < 72; i++) {
    const side = i % 2 ? -1 : 1, z = 5 - Math.floor(i / 2) * 3.55;
    const bottom = z >= RELIC.water.minZ && z <= RELIC.water.maxZ ? RELIC.water.bottom : floor;
    const width = z <= guardSouth && z >= guardNorth ? 12.5 : 9.45;
    put(coneGeometry, i % 3 ? cyan : purple, [x0 + side * width, bottom + 0.45, z], [0.12 + i % 3 * 0.05, 0.7 + i % 4 * 0.18, 0.16], [0, i * 1.9, side * 0.28]);
  }
  for (const [z, radius, bottom] of [[2, 4, floor], [RELIC_CLUES[1].position.z, 7.5, RELIC.water.bottom], [RELIC_RUNES[1].position.z, 4.1, floor], [RELIC_GUARD.position.z, 8.7, floor], [RELIC_TREASURE.position.z, 4, floor]]) {
    put(ringGeometry, dimCyan, [x0, bottom + 0.055, z], [radius, radius, radius], [-Math.PI / 2, 0, 0]);
  }
  for (const z of [RELIC_RUNES[1].position.z, RELIC_PADS[1].position.z]) for (const side of [-1, 1]) {
    putBox(bronze, x0 + side * 9.83, floor + 3.8, z, 0.22, 3.8, 3.5);
    putBox(dark, x0 + side * 9.67, floor + 3.8, z, 0.2, 3.3, 3);
    put(crystalGeometry, cyan, [x0 + side * 9.51, floor + 3.8, z], [0.12, 0.85, 0.65]);
  }

  const clues = RELIC_CLUES.map((def, index) => {
    const base = mesh(`relic-${def.id}`, crystalGeometry, [cyan, purple, gold][index], [def.position.x, def.position.y, def.position.z], [0.48, 0.72, 0.48]);
    put(columnGeometry, bronze, [def.position.x, RELIC.water.bottom + 0.3, def.position.z], [1.15, 0.6, 1.15]);
    const halo = mesh(`relic-${def.id}-halo`, ringGeometry, [cyan, purple, gold][index], [def.position.x, def.position.y, def.position.z], [0.95, 0.95, 0.95]);
    return { def, base, halo, collected: false, startedAt: -Infinity, origin: base.position.clone(), destination: base.position.clone() };
  });
  const glyphShapes = {
    water: [-0.6, 0, 0, -0.3, 0.3, 0, -0.3, 0.3, 0, 0, 0, 0, 0, 0, 0, 0.3, 0.3, 0, 0.3, 0.3, 0, 0.6, 0, 0],
    lightning: [0.3, 0.6, 0, -0.2, 0.05, 0, -0.2, 0.05, 0, 0.25, 0.05, 0, 0.25, 0.05, 0, -0.3, -0.6, 0],
    fire: [0, 0.65, 0, -0.5, -0.45, 0, -0.5, -0.45, 0, 0.5, -0.45, 0, 0.5, -0.45, 0, 0, 0.65, 0],
  };
  const glyphGeometries = Object.fromEntries(Object.entries(glyphShapes).map(([key, positions]) => [key, ownGeometry(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)))]));
  const glyphs = [];
  function glyph(element, x, y, z, scale = 1) {
    const object = new THREE.LineSegments(glyphGeometries[element], ownMaterial(new THREE.LineBasicMaterial({ color: ELEMENT_COLORS[element], toneMapped: false })));
    object.position.set(x, y, z); object.scale.setScalar(scale); object.userData.element = element; root.add(object); glyphs.push(object); return object;
  }
  const runes = RELIC_RUNES.map(def => {
    put(columnGeometry, stone, [def.position.x, floor + 0.45, def.position.z], [1.15, 0.9, 1.15]);
    const material = basic(ELEMENT_COLORS[def.element]);
    const gem = mesh(`relic-${def.id}`, crystalGeometry, material, [def.position.x, floor + 1.45, def.position.z], [0.6, 0.85, 0.3]);
    const icon = glyph(def.element, def.position.x, floor + 1.5, def.position.z + 0.35);
    return { def, gem, icon, material };
  });
  // The shared answer is also carved above the rune stations, readable without a HUD.
  RELIC_RUNE_SEQUENCE.forEach((id, index) => {
    const def = RELIC_RUNES.find(rune => rune.id === id);
    glyph(def.element, x0 + (index - 1) * 1.8, floor + 5.5, -51.8, 1.15);
  });
  const pads = RELIC_PADS.map(def => {
    put(columnGeometry, bronze, [def.position.x, floor + 0.04, def.position.z], [def.radius, 0.08, def.radius]);
    const material = basic(0x416b76);
    const rim = mesh(`relic-${def.id}`, ringGeometry, material, [def.position.x, floor + 0.11, def.position.z], [def.radius * 0.9, def.radius * 0.9, def.radius * 0.9]); rim.rotation.x = -Math.PI / 2;
    const center = mesh(`relic-${def.id}-charge`, crystalGeometry, material, [def.position.x, floor + 0.16, def.position.z], [0.25, 0.08, 0.25]);
    return { def, rim, center, material };
  });
  let padContext = null, padStatusKey = '';
  const padStatusTexture = canvasTexture(768, 128, ctx => { padContext = ctx; });
  mesh('relic-pad-status', ownGeometry(new THREE.PlaneGeometry(9.6, 1.6)), basic(padStatusTexture ? 0xffffff : 0x24434b, { map: padStatusTexture }), [x0, floor + 3.2, RELIC_PADS[0].position.z - 1.7]);
  const padPips = RELIC_PADS.map((def, index) => mesh(`relic-pad-required-${index}`, crystalGeometry, dimCyan, [x0 + (index - 1.5) * 0.7, floor + 2, def.position.z - 1.7], [0.2, 0.23, 0.15]));

  const beams = RELIC_BEAMS.map((def, index) => {
    for (const side of [-1, 1]) {
      putBox(bronze, x0 + side * 9.7, floor + 1.4, def.z, 0.5, 2.8, 0.8);
      put(crystalGeometry, gold, [x0 + side * 9.45, floor + 1.4, def.z], [0.23, 0.6, 0.25]);
    }
    const material = basic(0xffaa5c, { transparent: true, opacity: 0.3, depthWrite: false });
    const sections = [-1, 1].map(side => mesh(`relic-${def.id}-${side}`, boxGeometry, material, [x0, floor + 1.25, def.z], [1, 2.5, 0.15]));
    const gap = mesh(`relic-${def.id}-safe-gap`, boxGeometry, dimCyan, [x0, floor + 0.065, def.z], [3.8, 0.05, 1]);
    return { def, index, material, sections, gap };
  });

  const guard = new THREE.Group(); guard.name = 'relic-tidal-guardian'; guard.position.set(RELIC_GUARD.position.x, floor, RELIC_GUARD.position.z); root.add(guard);
  guard.scale.y = 0.72;
  const part = (name, geometry, material, position, scale, parent = guard) => mesh(`relic-guardian-${name}`, geometry, material, position, scale, parent);
  for (const side of [-1, 1]) {
    part(`foot-${side}`, boxGeometry, dark, [side * 0.85, 0.35, 0.45], [1.3, 0.7, 2.25]);
    part(`leg-${side}`, columnGeometry, stone, [side * 0.85, 1.7, 0], [0.65, 2.6, 0.65]);
    part(`knee-${side}`, crystalGeometry, bronze, [side * 0.85, 1.9, 0.65], [0.6, 0.6, 0.28]);
  }
  part('torso', sphereGeometry, stone, [0, 4.05, 0], [2.05, 2.0, 1.25]);
  part('armour', boxGeometry, bronze, [0, 4.15, 0.95], [2.7, 2.4, 0.45]);
  part('head', boxGeometry, stone, [0, 6.1, 0.2], [2.2, 1.3, 1.7]);
  part('sea-beast-snout', boxGeometry, dark, [0, 5.85, 1.2], [1.7, 0.65, 1.5]);
  const weakMaterial = basic(ELEMENT_COLORS.water);
  const weakCore = part('weak-core', crystalGeometry, weakMaterial, [0, (RELIC_GUARD.target.y - floor) / guard.scale.y, 1.35], [0.65, 0.9, 0.4]);
  for (const side of [-1, 1]) {
    part(`eye-${side}`, sphereGeometry, weakMaterial, [side * 0.65, 6.25, 1.06], [0.22, 0.15, 0.1]);
    const horn = part(`horn-${side}`, coneGeometry, bronze, [side * 1.2, 6.9, 0], [0.38, 1.8, 0.4]); horn.rotation.z = side * -0.55;
    for (let i = 0; i < 3; i++) part(`fang-${side}-${i}`, coneGeometry, gold, [side * (0.3 + i * 0.24), 5.45, 1.5], [0.1, 0.35, 0.1]).rotation.z = Math.PI;
  }
  const arms = [-1, 1].map(side => {
    const arm = new THREE.Group(); arm.position.set(side * 1.9, 4.8, 0); arm.name = `relic-guardian-arm-${side}`; guard.add(arm);
    part(`shoulder-${side}`, crystalGeometry, bronze, [side * 0.2, 0, 0], [0.95, 0.95, 0.95], arm);
    part(`forearm-${side}`, boxGeometry, stone, [side * 0.3, -1.35, 0.05], [1.05, 2.6, 1.1], arm);
    part(`fist-${side}`, sphereGeometry, dark, [side * 0.3, -2.65, 0.3], [0.8, 0.8, 0.9], arm);
    for (let i = 0; i < 3; i++) part(`claw-${side}-${i}`, coneGeometry, bronze, [side * 0.3 + (i - 1) * 0.37, -2.9, 1], [0.12, 0.7, 0.14], arm).rotation.x = Math.PI / 2;
    return arm;
  });
  const tail = [];
  for (let i = 0; i < 5; i++) tail.push(part(`tail-${i}`, sphereGeometry, stone, [0, 2 - i * 0.26, -1.2 - i * 0.65], [0.8 - i * 0.12, 0.5, 0.65]));
  // Guardian fade must not alter the stone/bronze shared with room architecture.
  const guardMaterials = new Map();
  guard.traverse(object => {
    if (!object.isMesh) return;
    const original = object.material;
    if (!guardMaterials.has(original)) {
      const own = original === weakMaterial ? original : ownMaterial(original.clone());
      own.transparent = true; guardMaterials.set(original, own);
    }
    object.material = guardMaterials.get(original);
  });
  const hpPips = new THREE.InstancedMesh(boxGeometry, cyan, 12); hpPips.name = 'relic-guardian-health'; hpPips.frustumCulled = false; root.add(hpPips);
  const attackMaterial = basic(0xffce79, { transparent: true, opacity: 0.8, depthWrite: false });
  const attackCircle = mesh('relic-guardian-attack-circle', ringGeometry, attackMaterial, [x0, floor + 0.09, -100], [RELIC_GUARD.attackRadius, RELIC_GUARD.attackRadius, RELIC_GUARD.attackRadius]); attackCircle.rotation.x = -Math.PI / 2; attackCircle.visible = false;
  const attackDisc = mesh('relic-guardian-attack-area', ownGeometry(new THREE.CircleGeometry(1, 40)), basic(0xffb257, { transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }), [x0, floor + 0.07, -100], [RELIC_GUARD.attackRadius, RELIC_GUARD.attackRadius, 1]); attackDisc.rotation.x = -Math.PI / 2; attackDisc.visible = false;

  const treasure = RELIC_TREASURE.position, chest = new THREE.Group(); chest.name = `relic-${RELIC_TREASURE.id}`; chest.position.set(treasure.x, treasure.y, treasure.z); root.add(chest);
  part('treasure-plinth', columnGeometry, stone, [0, 0.16, 0], [2.6, 0.32, 2.6], chest);
  part('treasure-base', boxGeometry, dark, [0, 0.9, 0], [2.6, 1.3, 1.65], chest);
  for (const x of [-1, 1]) part(`treasure-band-${x}`, boxGeometry, bronze, [x, 0.93, 0], [0.16, 1.4, 1.75], chest);
  const lid = new THREE.Group(); lid.name = 'relic-treasure-lid'; lid.position.set(0, 1.55, -0.8); chest.add(lid);
  part('treasure-lid-shell', boxGeometry, bronze, [0, 0.12, 0.8], [2.7, 0.32, 1.75], lid);
  part('treasure-lock', crystalGeometry, gold, [0, 1.2, 0.91], [0.22, 0.38, 0.12], chest);
  const treasureAura = mesh('relic-treasure-aura', coneGeometry, basic(0xffd896, { transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }), [treasure.x, floor + 3.5, treasure.z], [2.4, 6, 2.4]);
  const coins = new THREE.Group(); coins.name = 'relic-treasure-coins'; chest.add(coins);
  for (let i = 0; i < 9; i++) part(`coin-${i}`, crystalGeometry, gold, [Math.sin(i * 2.4) * 0.7, 1.5 + i % 3 * 0.1, Math.cos(i * 2.4) * 0.4], [0.22, 0.12, 0.22], coins);
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    put(columnGeometry, stone, [x0 + side * (6 + i * 1.3), floor + 2.4, treasure.z - 0.5], [0.45, 4.8, 0.45]);
    put(crystalGeometry, gold, [x0 + side * (6 + i * 1.3), floor + 5, treasure.z - 0.5], [0.2, 0.5, 0.2]);
  }

  for (const [index, { geometry, material, records }] of [...batches.values()].entries()) {
    const object = new THREE.InstancedMesh(geometry, material, records.length); object.name = material === floorStone ? 'relic-floor-tiles' : `relic-architecture-${index}`;
    records.forEach((record, i) => {
      dummy.position.set(...record.position); dummy.scale.set(...record.scale); dummy.rotation.set(...record.rotation); dummy.updateMatrix(); object.setMatrixAt(i, dummy.matrix);
    });
    object.instanceMatrix.needsUpdate = true; object.computeBoundingSphere(); object.receiveShadow = true; root.add(object);
    if (material === stone || material === dark || material === floorStone) cameraOccluders.push(object);
  }
  batches.clear();
  const sparkPositions = new Float32Array(96 * 3);
  const sparkGeometry = ownGeometry(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3)));
  const sparks = new THREE.Points(sparkGeometry, ownMaterial(new THREE.PointsMaterial({ color: 0x8be8d6, size: 0.06, transparent: true, opacity: 0.65, depthWrite: false, toneMapped: false })));
  sparks.name = 'relic-ancient-motes'; sparks.frustumCulled = false; root.add(sparks);

  const contains = (collection, id) => Array.isArray(collection) ? collection.includes(id) : Boolean(collection?.[id]);
  function update(time, state = {}) {
    if (disposed) return;
    const t = Number.isFinite(time) ? time : 0;
    state ??= {};
    const phase = Number.isFinite(state.phase) ? state.phase : 0;
    const hasSnapshot = state.id != null || state.phase != null || state.status != null || state.collected != null || state.guard != null;
    const initial = !snapshotReady || (state.id != null && state.id !== snapshotId);
    if (hasSnapshot) { snapshotReady = true; snapshotId = state.id ?? snapshotId; }
    waterMaterial.uniforms.uTime.value = t % (20 * Math.PI);
    if (phase !== previousPhase || initial) {
      const closed = getClosedRelicGates(phase);
      colliders.length = 0; colliders.push(...staticColliders);
      gates.forEach(gate => {
        const blocked = closed.some(item => item.id === gate.id);
        if (initial || blocked) gate.startedAt = -Infinity;
        else if (!gate.opened) gate.startedAt = t;
        gate.opened = !blocked;
        if (blocked) colliders.push(gate.collider);
      });
      previousPhase = phase;
    }
    gates.forEach(gate => {
      const rise = gate.opened ? ease(progress(t, gate.startedAt, .85)) : 0;
      gate.parts.forEach((part, index) => { part.position.y = gate.restY[index] + rise * (height + 1.4); part.visible = rise < 1; });
    });
    clues.forEach((clue, index) => {
      const { def, base, halo } = clue, collected = phase > 0 || contains(state.collected, def.id);
      if (initial || !collected) clue.startedAt = -Infinity;
      else if (!clue.collected) {
        const interaction = state.lastInteraction?.target === def.id ? state.lastInteraction : null;
        clue.startedAt = Number.isFinite(interaction?.at) ? Math.min(t, interaction.at) : t; clue.origin.copy(base.position);
        const pickup = interaction?.position ?? state.self?.position;
        const nearby = pickup && Math.hypot(pickup.x - def.position.x, pickup.y - def.position.y, pickup.z - def.position.z) < 4;
        clue.destination.set(nearby ? pickup.x : def.position.x + .15, nearby ? pickup.y + 1.05 : def.position.y + 1.15, nearby ? pickup.z : def.position.z);
      }
      clue.collected = collected;
      const take = collected ? progress(t, clue.startedAt, .48) : 0, amount = ease(take);
      base.visible = halo.visible = !collected || take < 1;
      if (collected) {
        base.position.lerpVectors(clue.origin, clue.destination, amount); base.position.y += Math.sin(take * Math.PI) * .22;
      } else base.position.set(def.position.x, def.position.y + Math.sin(t * 1.7 + index) * .15, def.position.z);
      base.scale.set(.48 * (1 - amount), .72 * (1 - amount), .48 * (1 - amount));
      halo.position.copy(base.position); base.rotation.y = t * .7 + index + amount * Math.PI;
      halo.rotation.y = -t * .4; halo.scale.setScalar((.9 + Math.sin(t * 2 + index) * .06) * (1 - amount));
    });
    runes.forEach(({ def, gem, material }, index) => {
      const selected = phase > 1 || RELIC_RUNE_SEQUENCE.indexOf(def.id) < (state.runeProgress ?? 0);
      material.color.setHex(selected ? 0xffda8d : ELEMENT_COLORS[def.element]);
      gem.rotation.y = Math.sin(t * 0.9 + index) * 0.2; gem.scale.y = selected ? 0.98 : 0.85;
    });
    const requiredPads = Math.max(1, Math.min(RELIC_PADS.length, Number.isFinite(state.requiredPads) ? state.requiredPads : 1));
    const charge = Math.max(0, Math.min(2, Number.isFinite(state.padCharge) ? state.padCharge : 0));
    const occupiedCount = RELIC_PADS.filter((def, index) => index < requiredPads && contains(state.activePads, def.id)).length;
    pads.forEach(({ def, rim, center, material }, index) => {
      const occupied = contains(state.activePads, def.id), charged = phase > 2;
      material.color.setHex(charged ? 0xffd88a : occupied ? 0x8cf0cd : index < requiredPads ? 0xb29660 : 0x28454e);
      rim.scale.setScalar(def.radius * (occupied ? 0.94 + Math.sin(t * 5) * 0.025 : 0.9));
      center.position.y = floor + 0.16 + (occupied ? charge * 0.25 : 0);
      padPips[index].material = index < occupiedCount ? cyan : index < requiredPads ? gold : dimCyan;
    });
    const nextPadKey = `${occupiedCount}/${requiredPads}/${Math.floor(charge * 5)}`;
    if (padContext && nextPadKey !== padStatusKey) {
      padContext.fillStyle = '#142d35'; padContext.fillRect(0, 0, 768, 128);
      padContext.fillStyle = '#f4d89b'; padContext.textAlign = 'center'; padContext.textBaseline = 'middle';
      padContext.font = 'bold 46px "Microsoft YaHei", sans-serif';
      padContext.fillText(`踏板 ${occupiedCount} / ${requiredPads} 人 · 充能 ${charge.toFixed(1)} / 2 秒`, 384, 64);
      padStatusTexture.needsUpdate = true; padStatusKey = nextPadKey;
    }
    beams.forEach(({ def, index, material, sections, gap }) => {
      const beam = getRelicBeamState(t, index), cycle = ((t + index * 0.7) % def.period + def.period) % def.period;
      const warning = !beam.active && cycle > def.period - 0.65;
      material.color.setHex(beam.active ? 0xff6e69 : 0xffce79); material.opacity = beam.active ? 0.5 : warning ? 0.2 + Math.sin(t * 13) * 0.1 : 0.035;
      const left = [x0 - 10, beam.safeMinX], right = [beam.safeMaxX, x0 + 10];
      [left, right].forEach(([min, max], i) => {
        sections[i].position.x = (min + max) / 2; sections[i].scale.x = Math.max(0.001, max - min);
        sections[i].visible = max - min > 0.01 && phase <= 3;
      });
      gap.position.x = (beam.safeMinX + beam.safeMaxX) / 2; gap.scale.x = beam.safeMaxX - beam.safeMinX - 0.2;
      gap.material = dimCyan;
    });
    const guardState = state.guard ?? {}, hp = Number.isFinite(guardState.hp) ? guardState.hp : RELIC_GUARD.baseHp;
    const maxHp = Math.max(1, Number.isFinite(guardState.maxHp) ? guardState.maxHp : RELIC_GUARD.baseHp);
    const alive = phase < 5 && hp > 0, attack = guardState.attack;
    if (initial || alive) guardDeathAt = -Infinity;
    else if (guardAlive) guardDeathAt = t;
    guardAlive = alive;
    const fallen = alive ? 0 : ease(progress(t, guardDeathAt, .55));
    const fade = alive ? 1 : 1 - ease(progress(t, guardDeathAt + .55, .65));
    guard.visible = alive || fade > .001;
    guard.position.y = floor + (alive ? Math.sin(t * 1.6) * .055 : 1.25 * fallen - .15 * (1 - fade));
    guard.rotation.z = -Math.PI / 2 * fallen;
    guardMaterials.forEach(material => { material.opacity = fade; material.depthWrite = fade > .99; });
    weakMaterial.color.setHex(ELEMENT_COLORS[guardState.weakElement] ?? ELEMENT_COLORS.water);
    weakCore.rotation.y = t * 0.7; weakCore.scale.setScalar(alive ? 0.72 + Math.sin(t * 3) * 0.035 : 0.4);
    arms.forEach((arm, index) => { arm.rotation.z = (index ? -1 : 1) * (attack && alive ? 0.85 + Math.sin(t * 8) * 0.05 : 0.1 + Math.sin(t * 1.5 + index) * 0.07); });
    tail.forEach((part, index) => { part.position.x = Math.sin(t * 1.2 - index * 0.6) * index * 0.13; });
    hpPips.visible = phase === 4 && alive;
    for (let i = 0; i < 12; i++) {
      dummy.position.set(x0 + (i - 5.5) * 0.42, floor + 6.2, RELIC_GUARD.position.z); dummy.rotation.set(0, 0, 0);
      if (i / 12 < hp / maxHp) dummy.scale.set(0.34, 0.18, 0.15); else dummy.scale.setScalar(0);
      dummy.updateMatrix(); hpPips.setMatrixAt(i, dummy.matrix);
    }
    hpPips.instanceMatrix.needsUpdate = true;
    const attacking = phase === 4 && alive && attack && Number.isFinite(attack.x) && Number.isFinite(attack.z) && Number.isFinite(attack.hitAt) && Number.isFinite(attack.endsAt) && t < attack.endsAt;
    attackCircle.visible = attackDisc.visible = Boolean(attacking);
    if (attacking) {
      const active = t >= attack.hitAt, color = active ? 0xff645f : 0xffce79;
      attackCircle.position.set(attack.x, floor + 0.09, attack.z); attackDisc.position.set(attack.x, floor + 0.07, attack.z);
      attackMaterial.color.setHex(color); attackDisc.material.color.setHex(color);
      attackMaterial.opacity = active ? 0.95 : 0.55 + Math.sin(t * 12) * 0.18;
      attackDisc.material.opacity = active ? 0.24 : 0.08;
    }
    const opened = state.status === 'complete';
    if (initial || !opened) chestOpenAt = -Infinity;
    else if (!chestOpened) chestOpenAt = t;
    chestOpened = opened;
    const opening = opened ? ease(progress(t, chestOpenAt, .7)) : 0;
    lid.rotation.x = opening ? -1.15 * opening : 0; coins.visible = opened && opening > .18;
    coins.scale.setScalar(.65 + opening * .35);
    treasureAura.visible = phase >= RELIC_TREASURE.phase; treasureAura.rotation.y = t * 0.2;
    for (let i = 0; i < 96; i++) {
      const z = 6 - i * 1.35;
      sparkPositions[i * 3] = x0 + Math.sin(i * 2.4 + t * 0.09) * 8.5;
      sparkPositions[i * 3 + 1] = floor + 1 + ((i * 0.43 + t * 0.18) % 6);
      sparkPositions[i * 3 + 2] = z + Math.sin(t * 0.2 + i) * 0.25;
    }
    sparkGeometry.attributes.position.needsUpdate = true;
  }
  update(0, {});
  return {
    root, colliders, cameraOccluders, update,
    artHooks: { root, gates, clues, runes, pads, glyphs, beams, guard, arms, tail, weakCore, guardHitNode: weakCore, guardMaterials, chest, lid, coins },
    dispose() {
      if (disposed) return; disposed = true; root.removeFromParent();
      root.traverse(object => { if (object.isInstancedMesh) object.dispose(); });
      geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose()); textures.forEach(texture => texture.dispose());
      geometries.clear(); materials.clear(); textures.clear(); colliders.length = cameraOccluders.length = 0; root.clear();
    },
  };
}
