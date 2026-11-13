import * as THREE from 'three';
import { ALL_TICKET_NPCS } from './ride-state.js';
import { LAKE, SITES, isInLake } from './adventure-rules.js';
import { ARCADE_STALLS, DISTRICTS, EXPANSION_RIDES, PARK_BOUNDS } from './expansion-rules.js';
import { addOuterRides } from './outer-rides.js';
import { addFestivalRides } from './festival-rides.js';
import { addFestivalWorld } from './festival-world.js';
import { OCEAN, OCEAN_TRANSPORTS } from './ocean-rules.js';
import { addOceanWorld } from './ocean-world.js';
import { addOceanSubmarines } from './ocean-submarine.js';
import { createParkSurfaces } from './park-surfaces.js';
import { createParkArchitecture } from './park-architecture.js';
import { addParkLandscape } from './park-landscape.js';
import { createParkWaterMaterial } from './park-water.js';
import { decorateParkRides } from './park-ride-detail.js';
import { decoratePirateArt } from './pirate-art.js';
import { decorateCoasterArt } from './coaster-art.js';
import { addEntryGarden } from './entry-garden.js';
import { createCoasterMotion, pirateMotion, dropMotion } from './ride-motion.js';
import { createPumpkinGeometry,createPumpkinStemGeometry } from './pumpkin-model.js';
import { createCarouselHorse } from './carousel-horse.js';
import { createProductionLegacy } from './production-scenery.js';
import { createOuterEnvironmentHooks } from './outer-park-art.js';

// Procedural park assets stay local so classroom clients need no external CDN.
export function createWorld(scene) {
  const root = new THREE.Group();
  root.name = 'Halloween Park';
  scene.add(root);
  const colliders = [];
  const cameraOccluders = [];
  const attractions = [];
  const animated = [];
  const glowing = [];
  const nightObjects = [];
  const nightLights = [];
  const legacyStatic = {};
  const expandedRideHooks={};
  const captureRoot = () => new Set(root.children);
  function groupRideStatic(id, previous, moving,storage=legacyStatic) {
    const group = new THREE.Group(); group.name = `legacy-static-ride-${id}`;
    for (const object of [...root.children]) if (!previous.has(object) && !moving.includes(object)) group.add(object);
    root.add(group); storage[id] = group;return group;
  }
  const cache = new Map();
  const TAU = Math.PI * 2;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  let mainSceneryPhase = true;
  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...extra });
  const surfaces = createParkSurfaces();
  const materials = {
    grass: surfaces.grass, path: surfaces.paving, trim: surfaces.plaster, dark: mat('#252432'),
    iron: surfaces.iron, wood: surfaces.wood,
    teal: mat('#287f79'), red: mat('#a83f32'), orange: mat('#d58a3d'), cream: mat('#f7d9a1'),
    roof: surfaces.roof, water: mat('#428d98', { metalness: 0.25, roughness: 0.28 }),
    black: mat('#182527'), leaf: mat('#365d4b'), trunk: mat('#66513e'), stone: surfaces.stone,
    gold: surfaces.gold,
  };
  function geometry(key, make) {
    if (!cache.has(key)) cache.set(key, make());
    return cache.get(key);
  }
  function mesh(g, m, x = 0, y = 0, z = 0, parent = root) {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    if (mainSceneryPhase) o.userData.legacyMainScenery = true;
    parent.add(o);
    return o;
  }
  function box(w, h, d, m, x, y, z, parent = root) {
    const o = mesh(geometry(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), m, x, y, z, parent);
    o.castShadow = h > 1 && w > 0.5;
    o.receiveShadow = true;
    return o;
  }
  function cylinder(rt, rb, h, m, x, y, z, parent = root, segments = 12) {
    return mesh(geometry(`c${rt},${rb},${h},${segments}`, () => new THREE.CylinderGeometry(rt, rb, h, segments)), m, x, y, z, parent);
  }
  function sphere(r, m, x, y, z, parent = root) {
    return mesh(geometry(`s${r}`, () => new THREE.SphereGeometry(r, 12, 8)), m, x, y, z, parent);
  }
  function beam(a, b, radius, material, parent = root) {
    const delta = b.clone().sub(a);
    const o = cylinder(radius, radius, delta.length(), material, ...a.clone().add(b).multiplyScalar(0.5).toArray(), parent, 8);
    o.quaternion.setFromUnitVectors(V(0, 1, 0), delta.normalize());
    return o;
  }
  function collider(x, z, w, d, minY, maxY) {
    const bounds = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 };
    if (Number.isFinite(minY) && Number.isFinite(maxY)) Object.assign(bounds, { minY, maxY });
    colliders.push(bounds);
  }
  function ring(radius, tube, material, x, y, z, parent = root, horizontal = false) {
    const o = mesh(geometry(`t${radius},${tube}`, () => new THREE.TorusGeometry(radius, tube, 6, 64)), material, x, y, z, parent);
    if (horizontal) o.rotation.x = -Math.PI / 2;
    return o;
  }
  function glow(color = '#ffd588') {
    const m = mat(color, { emissive: color, emissiveIntensity: 0.2 });
    glowing.push(m);
    return m;
  }
  const warmGlow = glow('#ffd793');
  const greenGlow = glow('#80e7b9');
  const redGlow = glow('#ff9c63');
  const routeGlow = glow('#ffbd76');routeGlow.userData.nightScale=.6;
  function sign(text, width, x, y, z, parent = root, color = '#f4dfb0', background = '#203d39') {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 1024, 160);
    ctx.strokeStyle = '#be975f';
    ctx.lineWidth = 6;
    ctx.strokeRect(9, 9, 1006, 142);
    ctx.font = '600 66px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, 512, 85, 940);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: texture });
    const panel = mesh(new THREE.PlaneGeometry(width, width * 160 / 1024), m, x, y, z, parent);
    const back = new THREE.Mesh(panel.geometry, m); back.rotation.y = Math.PI; panel.add(back);
    cameraOccluders.push(panel);
    return panel;
  }
  function platform(x, z, radius, color = materials.path) {
    const disk = cylinder(radius, radius, 0.25, color, x, 0.09, z, root, 64);
    disk.receiveShadow = true;
    ring(radius - 0.35, 0.13, materials.trim, x, 0.25, z, root, true);
  }
  const architecture = createParkArchitecture({root,surfaces,collider,cameraOccluders,sign});
  function legacyBuilding(method, ...args) {
    const start = colliders.length, object = architecture[method](...args);
    object.userData.legacyMainScenery = true;
    colliders.slice(start).forEach((bounds, i) => { Object.defineProperties(bounds, { productionLegacy: { value: 'main-scenery' }, id: { value: `legacy-main-${method}-${start + i}` } }); });
    return object;
  }
  function seatCapacity(count) {
    return Array.from({ length: count }, (_, index) => ({ index, position: V(0, 0, 0), lookAt: V(0, 0, 1) }));
  }
  function attraction(id, name, type, x, z, boarding, count, getSeatPose, period) {
    const a = { id, name, type, position: V(x, 0, z), boarding: V(...boarding), seats: seatCapacity(count), getSeatPose, period };
    attractions.push(a);
    return a;
  }

  // ShapeGeometry leaves a real opening: underwater cameras never see a lawn ceiling.
  function ellipseHole(shape, radiusX, radiusZ) {
    const hole = new THREE.Path();
    hole.absellipse(LAKE.x, -LAKE.z, radiusX, radiusZ, 0, TAU, true);
    shape.holes.push(hole);
  }
  const terrain = new THREE.Shape();
  const terrainLeft = PARK_BOUNDS.minX - 14, terrainRight = PARK_BOUNDS.maxX + 14;
  const terrainSouth = -PARK_BOUNDS.maxZ - 14, terrainNorth = -PARK_BOUNDS.minZ + 14;
  terrain.moveTo(terrainLeft, terrainSouth);
  terrain.lineTo(terrainRight, terrainSouth);
  terrain.lineTo(terrainRight, terrainNorth);
  terrain.lineTo(terrainLeft, terrainNorth);
  terrain.closePath();
  ellipseHole(terrain, LAKE.radiusX, LAKE.radiusZ);
  const oceanHole = new THREE.Path();
  oceanHole.absellipse(OCEAN.x, -OCEAN.z, OCEAN.radiusX, OCEAN.radiusZ, 0, TAU, true);
  terrain.holes.push(oceanHole);
  const ground = mesh(new THREE.ShapeGeometry(terrain, 96), materials.grass, 0, -0.08, 0);
  ground.name = 'park-ground-with-lake-hole';
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  box(10, 0.12, 35, materials.path, 0, 0.01, 47.5);
  // Flared entry forecourt joins the gate approach to the central promenade.
  const forecourtShape=new THREE.Shape();forecourtShape.moveTo(-7,-60);forecourtShape.lineTo(7,-60);
  forecourtShape.quadraticCurveTo(8,-73,14,-83);forecourtShape.quadraticCurveTo(15,-89,9,-89);
  forecourtShape.lineTo(-9,-89);forecourtShape.quadraticCurveTo(-15,-89,-14,-83);forecourtShape.quadraticCurveTo(-8,-73,-7,-60);
  const forecourtGeometry=new THREE.ShapeGeometry(forecourtShape,24);
  const forecourt=mesh(forecourtGeometry,materials.path,0,.075,0);forecourt.rotation.x=-Math.PI/2;forecourt.receiveShadow=true;
  const edgingGeometry=forecourtGeometry.clone();edgingGeometry.translate(0,74.5,0);edgingGeometry.scale(1.045,1.025,1);edgingGeometry.translate(0,-74.5,0);
  const edging=mesh(edgingGeometry,materials.stone,0,.065,0);edging.rotation.x=-Math.PI/2;edging.receiveShadow=true;
  box(10, 0.12, 23, materials.path, 0, 0.01, -23.5);
  for (const side of [-1, 1]) {
    box(43, 0.12, 8, materials.path, side * 31.5, 0.02, 25);
    box(33, 0.12, 7, materials.path, side * 30.5, 0.025, -6);
  }
  box(7, 0.12, 69, materials.path, -44, 0.02, 0);
  box(7, 0.12, 69, materials.path, 46, 0.02, 0);
  // Side promenades branch toward the boarding plazas and arcade stalls.
  const districtPaths = { west: surfaces.paving, east: surfaces.paving, north: surfaces.paving };
  for (const [id, side] of [['west', -1], ['east', 1]]) {
    const surface = districtPaths[id];
    box(25, 0.12, 8, surface, side * 63, 0.035, 25);
    box(7, 0.12, 82, surface, side * 73, 0.026, 8);
    for (const z of [-5, 38]) box(36, 0.12, 8, surface, side * 90.5, 0.041, z);
    box(6.5, 0.12, 66, surface, side * 104, 0.032, 16);
  }
  // The northern fork skirts the haunted manor on both sides.
  for (const z of [-29, -52]) box(37, 0.12, 5.5, districtPaths.north, 0, 0.033, z);
  for (const x of [-16, 16]) box(5.5, 0.12, 26, districtPaths.north, x, 0.027, -40.5);
  box(10, 0.12, 62, districtPaths.north, 0, 0.023, -81);
  box(126, 0.12, 6.5, districtPaths.north, 0, 0.036, -75);
  function shoreBand(innerX, innerZ, outerX, outerZ, height, material, name) {
    const shape = new THREE.Shape();
    shape.absellipse(LAKE.x, -LAKE.z, outerX, outerZ, 0, TAU, false);
    ellipseHole(shape, innerX, innerZ);
    const band = mesh(new THREE.ShapeGeometry(shape, 96), material, 0, height, 0);
    band.rotation.x = -Math.PI / 2; band.name = name; band.receiveShadow = true;
    return band;
  }
  shoreBand(13, 16, 13.7, 16.7, 0.05, materials.stone, 'lake-stone-shore');
  shoreBand(13.7, 16.7, 17, 20, 0.035, materials.path, 'lake-ring-path');
  const bed = mesh(new THREE.CircleGeometry(1, 96), mat('#607c72'), LAKE.x, LAKE.bottom, LAKE.z);
  bed.name = 'lake-bed'; bed.rotation.x = -Math.PI / 2; bed.scale.set(LAKE.radiusX, LAKE.radiusZ, 1); bed.receiveShadow = true;
  const walls = mesh(new THREE.CylinderGeometry(1, 0.96, 8.92, 96, 3, true), mat('#668a7d', { side: THREE.DoubleSide }), LAKE.x, -4.54, LAKE.z);
  walls.name = 'lake-underwater-bowl'; walls.scale.set(LAKE.radiusX, 1, LAKE.radiusZ);
  const waterMaterial = createParkWaterMaterial();
  const water = mesh(new THREE.CircleGeometry(1, 96), waterMaterial, LAKE.x, LAKE.surface, LAKE.z);
  water.name = 'central-lake-water'; water.rotation.x = -Math.PI / 2; water.scale.set(LAKE.radiusX, LAKE.radiusZ, 1); water.renderOrder = 2;

  // Low perimeter rails leave two broad openings for the docks and water entry.
  const shoreRails=new THREE.Group();shoreRails.name='legacy-shore-rails';root.add(shoreRails);
  const shorePosts = [];
  for (let i = 0; i < 56; i++) {
    const a = i / 56 * TAU, x = Math.cos(a) * 13.6, z = LAKE.z + Math.sin(a) * 16.6;
    if (z > 17 && Math.abs(x) > 5) continue;
    shorePosts.push({ x, y: 0.48, z });
    const b = (i + 1) / 56 * TAU;
    beam(V(x, 0.8, z), V(Math.cos(b) * 13.6, 0.8, LAKE.z + Math.sin(b) * 16.6), 0.045, materials.iron,shoreRails);
  }
  shoreRails.add(instances(new THREE.CylinderGeometry(0.055, 0.07, 0.95, 6), materials.iron, shorePosts));
  function dock(site, endX, endZ, name) {
    const dx = endX - site.x, dz = endZ - site.z, length = Math.hypot(dx, dz);
    const g = new THREE.Group(); g.name = name; g.position.set(site.x, 0, site.z); g.rotation.y = Math.atan2(dx, dz); root.add(g);
    box(2.6, 0.24, length + 1.4, materials.wood, 0, 0.14, length / 2, g);
    for (let i = 0; i < length; i += 0.55) box(2.58, 0.025, 0.055, materials.gold, 0, 0.273, i, g);
    for (const x of [-1.22, 1.22]) {
      box(0.08, 0.8, 0.08, materials.iron, x, 0.65, length * 0.25, g);
      box(0.08, 0.8, 0.08, materials.iron, x, 0.65, length * 0.75, g);
      box(0.08, 0.08, length * 0.8, materials.gold, x, 1.02, length * 0.5, g);
    }
    sign(site===SITES.fishing?'钓鱼':'潜水', 2.1, site.x, 2.7, site.z + 1.1);
    return g;
  }
  dock(SITES.fishing, -7.8, 18, 'fishing-pier');
  dock(SITES.diving, 8, 19, 'diving-platform');
  for (const x of [7.5, 8.5]) beam(V(x, -3.2, 18.8), V(x, 0.7, 18.8), 0.055, materials.gold);
  for (let y = -3; y < 0.6; y += 0.4) beam(V(7.5, y, 18.8), V(8.5, y, 18.8), 0.045, materials.iron);
  const beforePhoto = new Set(root.children);
  platform(SITES.photo.x, SITES.photo.z, 3.8);
  for (const x of [-3.3, 3.3]) box(0.22, 3.7, 0.22, materials.gold, x, 1.85, 30);
  box(6.8, 0.2, 0.25, materials.gold, 0, 3.7, 30);
  sign('星湖合照', 3.1, 0, 3.68, 30.15);
  const photoLegacy = [...root.children].filter(node => !beforePhoto.has(node) && !(node.material?.isMeshBasicMaterial && node.material.map?.isCanvasTexture));
  sign('← 钓鱼',1.65,-8.5,2.85,38);sign('潜水 →',1.65,-8.5,2.52,38.01);sign('园区 ↓',1.65,-8.5,2.19,38.02);

  // Repeated assets use instances rather than a separate draw call per object.
  function instances(g, m, transforms) {
    const out = new THREE.InstancedMesh(g, m, transforms.length);
    const dummy = new THREE.Object3D();
    transforms.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotation || 0, 0);
      dummy.scale.set(t.sx || 1, t.sy || 1, t.sz || 1);
      dummy.updateMatrix();
      out.setMatrixAt(i, dummy.matrix);
    });
    out.receiveShadow = true;
    if (mainSceneryPhase) out.userData.legacyMainScenery = true;
    root.add(out);
    return out;
  }
  let seed = 507;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const trunks = [], leaves = [];
  function pine(x, z, scale) {
    trunks.push({ x, y: 2.5 * scale, z, sy: scale });
    for (let j = 0; j < 3; j++) leaves.push({ x, y: (4.3 + j * 1.7) * scale, z, sx: scale * (1 - j * 0.15), sy: scale, sz: scale * (1 - j * 0.15) });
  }
  const forestBounds = { minX: -155, maxX: 155, minZ: -222, maxZ: 62 };
  for (let i = 0; i < 330; i++) {
    const edge = i % 4, span = random(), inset = random();
    const scale = 0.65 + random() * 0.8;
    if (edge < 2) {
      const x = edge === 0 ? forestBounds.minX - 2 - inset * 10 : forestBounds.maxX + 2 + inset * 10;
      const z = forestBounds.minZ - 2 + span * (forestBounds.maxZ - forestBounds.minZ + 4);
      if (!(x > 145 && Math.abs(z - 25) < 10)) pine(x, z, scale);
    } else {
      const x = forestBounds.minX - 2 + span * (forestBounds.maxX - forestBounds.minX + 4);
      if (edge === 3 && Math.abs(x) < 12) continue;
      pine(x, edge === 2 ? forestBounds.minZ - 2 - inset * 10 : forestBounds.maxZ + 2 + inset * 10, scale);
    }
  }
  for (const side of [-1, 1]) for (let i = 0; i < 28; i++) {
    const x = side * (50 + random() * 58);
    const z = -108 + random() * 58;
    const scale = 0.7 + random() * 0.65;
    if (Math.abs(Math.abs(x) - 56) > 6) pine(x, z, scale);
  }
  const legacyTrunks=instances(new THREE.CylinderGeometry(0.22, 0.42, 5, 6), materials.trunk, trunks);legacyTrunks.name='legacy-forest-trunks';legacyTrunks.visible=false;
  const legacyLeaves=instances(new THREE.ConeGeometry(2.5, 5, 7), materials.leaf, leaves);legacyLeaves.name='legacy-forest-leaves';legacyLeaves.visible=false;
  const fencePosts = [];
  function fence(ax, az, bx, bz) {
    const length = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(length / 3);
    for (let i = 0; i <= steps; i++) fencePosts.push({
      x: ax + (bx - ax) * i / steps, y: 0.9, z: az + (bz - az) * i / steps,
    });
    for (const y of [0.55, 1.35]) box(Math.abs(bx - ax) || 0.1, 0.1, Math.abs(bz - az) || 0.1, materials.iron, (ax + bx) / 2, y, (az + bz) / 2);
  }
  for (const x of [-60, 60]) { fence(x, -58, x, 17); fence(x, 33, x, 58); }
  for (const [z, opening] of [[-58, 8], [58, 13]]) {
    fence(-60, z, -opening, z); fence(opening, z, 60, z);
  }
  fence(forestBounds.minX, forestBounds.minZ, forestBounds.minX, forestBounds.maxZ);
  fence(forestBounds.maxX, forestBounds.minZ, forestBounds.maxX, 17);
  fence(forestBounds.maxX, 33, forestBounds.maxX, forestBounds.maxZ);
  fence(forestBounds.minX, forestBounds.minZ, forestBounds.maxX, forestBounds.minZ);
  instances(new THREE.BoxGeometry(0.16, 1.8, 0.16), materials.iron, fencePosts);
  const pumpkins = [], stems = [], eyes = [], mouths = [];
  function pumpkin(x, z, size) {
    pumpkins.push({ x, y: 0.48 * size, z, sx: size, sy: size * 0.78, sz: size });
    stems.push({ x, y: 1.03 * size, z, sx: size, sy: size, sz: size });
    eyes.push({ x: x - size * 0.25, y: size * 0.58, z: z + size * 0.62, sx: size, sy: size, sz: size });
    eyes.push({ x: x + size * 0.25, y: size * 0.58, z: z + size * 0.62, sx: size, sy: size, sz: size });
    mouths.push({ x, y: size * 0.28, z: z + size * 0.67, sx: size, sy: size, sz: size });
  }
  for (let i = 0; i < 94; i++) {
    let x = (i % 2 ? -1 : 1) * (6.4 + random() * 1.9);
    let z = -28 + random() * 80;
    if (isInLake(x, z, 1.5)) {
      const a = Math.atan2((z - LAKE.z) / LAKE.radiusZ, x / LAKE.radiusX);
      x = Math.cos(a) * 17.6; z = LAKE.z + Math.sin(a) * 20.6;
    }
    pumpkin(x, z, 0.5 + random() * 0.5);
  }
  for (let i = 0; i < 27; i++) pumpkin(-68 - random() * 42, i < 19 ? 46 + random() * 9 : -36 - random() * 8, 0.8 + random() * 1.4);
  instances(createPumpkinGeometry(),mat('#d88b3e',{vertexColors:true,roughness:.79}),pumpkins);
  instances(createPumpkinStemGeometry(),materials.trunk,stems);
  instances(new THREE.ConeGeometry(0.14, 0.22, 3), materials.black, eyes);
  instances(new THREE.BoxGeometry(0.47, 0.12, 0.08), materials.black, mouths);
  const crystals = [];
  for (let i = 0; i < 30; i++) {
    const height = 0.6 + random() * 1.5;
    crystals.push({ x: 78 + random() * 20, y: height * 0.55, z: i < 20 ? -32 - random() * 8 : 48 + random() * 6, sy: height, sx: 0.45, sz: 0.45, rotation: random() * TAU });
  }
  instances(new THREE.OctahedronGeometry(0.67), glow('#9ea3f1'), crystals);

  function lamp(x, z, h = 4.2) {
    cylinder(0.1, 0.14, h, materials.iron, x, h / 2, z);
    cylinder(0.36, 0.2, 0.2, materials.gold, x, h + 0.15, z, root, 6);
    box(0.39, 0.54, 0.39, routeGlow, x, h - 0.3, z);
    cylinder(0, 0.44, 0.4, materials.iron, x, h + 0.43, z, root, 6);
  }
  for (let z = -25; z < 56; z += 13) for (const x of [-6, 6]) if (!isInLake(x, z, 1.5)) lamp(x, z);
  for (let i = 0; i < 8; i++) lamp(Math.cos(i / 8 * TAU) * 17.8, LAKE.z + Math.sin(i / 8 * TAU) * 20.8);
  for (const x of [-42, -15, 15, 42]) for (const z of [20, 30]) lamp(x, z);
  function stringLights(a, b, count = 17) {
    const points = [];
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(t * Math.PI) * 1.1;
      points.push(p);
      sphere(0.105, routeGlow, p.x, p.y - 0.13, p.z);
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: '#48564b' }));
    root.add(line);
    line.userData.legacyMainScenery = true;
  }
  for (const z of [42, 26, -22]) stringLights(V(-8, 6, z), V(8, 6, z));
  for (const x of [-17, 17]) {
    stringLights(V(x, 6, -10), V(x, 6, 24));
    for (const z of [-10, 24]) cylinder(0.11, 0.14, 6.2, materials.wood, x, 3.1, z);
  }
  for (const x of [-77, 77]) for (const z of [-22, 13, 36]) lamp(x, z);
  for (const x of [-5.7, 5.7]) for (const z of [-67, -92, -110]) lamp(x, z, 3.7);

  const districtColors = { west: materials.orange, east: materials.teal, north: materials.leaf, highland: mat('#685982'), ocean: materials.teal };
  for (const [id, { name, entrance }] of Object.entries(DISTRICTS)) {
    const gate = new THREE.Group(); gate.name = `district-gate-${id}`;
    gate.position.set(entrance.x, entrance.y, entrance.z);
    gate.rotation.y = id === 'west' ? Math.PI / 2 : ['east', 'ocean'].includes(id) ? -Math.PI / 2 : 0;
    root.add(gate);
    const color = districtColors[id];
    for (const x of [-6.6, 6.6]) {
      box(1.4, 7.6, 1.4, color, x, 3.8, 0, gate);
      box(1.75, 0.5, 1.75, materials.stone, x, 0.24, 0, gate);
      cylinder(0, 1.35, 2, color, x, 8.5, 0, gate, 5);
      sphere(0.36, id === 'west' ? warmGlow : greenGlow, x, 9.6, 0, gate);
      collider(entrance.x + Math.cos(gate.rotation.y) * x, entrance.z - Math.sin(gate.rotation.y) * x, 1.8, 1.8);
    }
    box(14.2, 1.5, 0.86, color, 0, 7.65, 0, gate);
    sign(name, 12.5, 0, 7.65, 0.46, gate);
  }
  const northGuide = sign('幽林谷 · 沿两侧小路前往', 4.2, 21, 2.15, -29);
  northGuide.name = 'north-district-wayfinding';
  for(const x of [19.2,22.8])box(.11,2.15,.11,materials.wood,x,1.075,-29);

  legacyBuilding('entrance');
  legacyBuilding('clockTower');

  function bench(x, z, rotation = 0) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotation; root.add(g);
    g.userData.legacyMainScenery = true;
    box(2.6, 0.18, 0.65, materials.wood, 0, 0.65, 0, g);
    box(2.6, 0.7, 0.13, materials.wood, 0, 1.1, -0.36, g);
    for (const dx of [-0.9, 0.9]) box(0.14, 0.65, 0.6, materials.iron, dx, 0.33, 0, g);
  }
  for (const z of [38, 17, -16]) { const x = z === 17 ? 18.5 : 9; bench(-x, z, Math.PI / 2); bench(x, z, -Math.PI / 2); }
  function stall(x,z,name,color,rotation=0) { return Math.abs(x)<64 && z>-68 ? legacyBuilding('stall',x,z,name,color,rotation) : architecture.stall(x,z,name,color,rotation); }
  stall(-16, 43, '南瓜糖果屋', materials.orange);
  stall(16, 43, '骷髅换装屋', materials.teal);
  stall(-49, 9, '幽灵补给站', materials.red, Math.PI / 2);
  stall(48, 9, '星光纪念品', materials.teal, -Math.PI / 2);
  stall(-17, -26, '魔法票亭', materials.red);
  for (const game of ARCADE_STALLS) {
    const { x, z } = game.position;
    const side = game.district === 'west' || game.id === 'maze' ? -1 : 1;
    const booth = stall(x + side * 4.2, z, game.name, districtColors[game.district], side * -Math.PI / 2);
    booth.name = `arcade-stall-${game.id}`;
    const marker = cylinder(1.1, 1.1, 0.055, materials.gold, x, 0.085, z, root, 12);
    marker.name = `arcade-marker-${game.id}`;
    sphere(0.17, game.district === 'west' ? warmGlow : greenGlow, 0, 3.78, 2.18, booth);
  }

  // Signs sit behind the shared ticket NPC positions, above their heads.
  for (const [id, npc] of Object.entries(ALL_TICKET_NPCS)) {
    const g = new THREE.Group();
    g.name = `ticket-sign-${id}`;
    g.userData.legacyMainScenery = true;
    g.position.set(npc.position.x, npc.position.y, npc.position.z - 0.8);
    root.add(g);
    cylinder(0.065, 0.08, 2.7, materials.iron, 0, 1.35, 0, g, 8);
    box(0.5, 0.1, 0.35, materials.gold, 0, 0.08, 0, g);
    box(3.6, 0.64, 0.15, materials.wood, 0, 2.65, 0, g);
    const rideName = EXPANSION_RIDES[id]?.name ?? OCEAN_TRANSPORTS[id]?.name ?? { ferris: '摩天轮', carousel: '旋转木马', pirate: '海盗船', coaster: '过山车' }[id];
    sign(`${rideName}售票处`, 3.5, 0, 2.65, 0.085, g);
    sphere(0.12, warmGlow, 0, 3.08, 0, g);
  }

  // Ferris wheel: cabin centers travel with the wheel, cabins remain upright.
  mainSceneryPhase = false;
  const fx = -25, fz = -10, centerY = 15.6, ferrisRadius = 11.6;
  const ferrisBefore = captureRoot();
  platform(fx, fz, 10.2);
  for (const side of [-1, 1]) {
    for (const dx of [-7, 7]) beam(V(fx + dx, 0.4, fz + side * 2.1), V(fx, centerY, fz + side * 1.8), 0.3, materials.cream);
    beam(V(fx - 7, 0.5, fz + side * 2.1), V(fx + 7, 0.5, fz + side * 2.1), 0.16, materials.iron);
  }
  const wheel = new THREE.Group();wheel.name='ferris-wheel'; wheel.position.set(fx, centerY, fz); root.add(wheel);
  for (const z of [-0.8, 0.8]) {
    ring(ferrisRadius, 0.19, materials.teal, 0, 0, z, wheel);
    ring(ferrisRadius - 0.5, 0.07, materials.gold, 0, 0, z, wheel);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU;
      beam(V(0, 0, z), V(Math.cos(a) * ferrisRadius, Math.sin(a) * ferrisRadius, z), 0.075, materials.cream, wheel);
      sphere(0.13, i % 2 ? warmGlow : greenGlow, Math.cos(a) * ferrisRadius, Math.sin(a) * ferrisRadius, z, wheel);
    }
  }
  const hub = cylinder(1, 1, 3, materials.gold, 0, 0, 0, wheel, 16); hub.rotation.x = Math.PI / 2;
  const cabins = [];
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group(); g.name = `ferris-cabin-${i}`; root.add(g); cabins.push(g);
    const color = i % 2 ? materials.red : materials.teal;
    box(2.3, 0.3, 1.9, materials.wood, 0, -0.7, 0, g);
    box(2.3, 0.8, 0.15, color, 0, -0.15, -0.9, g);
    for (const dx of [-1.08, 1.08]) {
      box(0.12, 2.3, 0.12, materials.gold, dx, 0.4, -0.82, g);
      box(0.12, 2.3, 0.12, materials.gold, dx, 0.4, 0.82, g);
      box(0.15, 0.7, 1.9, color, dx, -0.15, 0, g);
    }
    box(2.6, 0.2, 2.2, color, 0, 1.55, 0, g);
    box(1.8, 0.35, 0.45, materials.cream, 0, -0.35, -0.5, g);
    box(1.8, 0.52, 0.12, materials.cream, 0, 0.05, -0.76, g);
    // Open glazing keeps the view clear; the sill and frame establish a real cabin.
    box(2.2, 0.12, 0.12, materials.gold, 0, 0.1, 0.87, g);
    box(2.2, 0.1, 0.12, materials.gold, 0, 1.3, 0.87, g);
    box(0.08, 1.2, 0.1, materials.gold, 0.74, 0.7, 0.87, g);
    box(2.1, 0.1, 0.25, color, 0, -0.48, 0.83, g);
  }
  function ferrisCabin(index, time) {
    const a = index / 8 * TAU + time * 0.115 - Math.PI / 2;
    return V(fx + Math.cos(a) * ferrisRadius, centerY + Math.sin(a) * ferrisRadius - 1.1, fz + 1.2);
  }
  animated.push({ id: 'ferris', update: (t) => {
    wheel.rotation.z = t * 0.115 - Math.PI / 2;
    cabins.forEach((g, i) => g.position.copy(ferrisCabin(i, t)));
  } });
  sign('星光摩天轮', 4.6, fx + 9, 3.8, fz + 6.5);
  attraction('ferris', '星光摩天轮', 'ride', fx, fz, [fx, 0, fz + 8], 8, (i, t) => {
    const p = ferrisCabin(i % 8, t).add(V(0, -0.15, -0.34));
    return { position: p, target: p.clone().add(V(0, 0, 12)), up: V(0, 1, 0) };
  }, TAU / 0.115);
  for (const dx of [-7, 7]) collider(fx + dx, fz, 2, 5);
  groupRideStatic('ferris', ferrisBefore, [wheel, ...cabins]);

  // Carousel with individual bobbing horses and a tented canopy.
  const cx = 23, cz = 22;
  const carouselBefore = captureRoot();
  platform(cx, cz, 8.3);
  const carousel = new THREE.Group(); carousel.name = 'carousel-platform'; carousel.position.set(cx, 0.35, cz); root.add(carousel);
  cylinder(6.2, 6.6, 0.6, materials.teal, 0, 0.2, 0, carousel, 48);
  cylinder(1.3, 1.3, 5.8, materials.cream, 0, 3.2, 0, carousel, 12);
  cylinder(6.8, 6.8, 0.5, materials.red, 0, 6, 0, carousel, 32);
  cylinder(0, 7, 3, materials.orange, 0, 7.7, 0, carousel, 16);
  sphere(0.45, warmGlow, 0, 9.5, 0, carousel);
  const horses = [];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU;
    const x = Math.cos(a) * 4.6, z = Math.sin(a) * 4.6;
    cylinder(0.065, 0.065, 5.7, materials.gold, x, 3, z, carousel, 8);
    const horse = createCarouselHorse({ coat: materials.cream, mane: materials.wood, saddle: i % 2 ? materials.teal : materials.red, gold: materials.gold, dark: materials.black });
    horse.position.set(x, 2.1, z); horse.rotation.y = -a; carousel.add(horse); horses.push(horse);
    sphere(0.13, warmGlow, Math.cos(a) * 6.7, 5.8, Math.sin(a) * 6.7, carousel);
  }
  const carouselAngle = t => t * 0.26;
  const horseHeight = (i, t) => 2.1 + Math.sin(carouselAngle(t) * 4 + i) * 0.35;
  animated.push({ id: 'carousel', update: t => {
    carousel.rotation.y = carouselAngle(t);
    horses.forEach((horse, i) => { horse.position.y = horseHeight(i, t); });
  } });
  sign('月光旋转木马', 4.9, cx, 3.2, cz + 8.1);
  attraction('carousel', '月光旋转木马', 'ride', cx, cz, [cx, 0, cz + 9.4], 8, (i, t) => {
    const a = (i % 8) / 8 * TAU - carouselAngle(t);
    const p = V(cx + Math.cos(a) * 4.6, 0.35 + horseHeight(i % 8, t) + 0.59, cz + Math.sin(a) * 4.6);
    return { position: p, target: p.clone().add(V(Math.sin(a) * 8, 0, -Math.cos(a) * 8)), up: V(0, 1, 0) };
  }, TAU / 0.26);
  collider(cx, cz, 2.9, 2.9);
  groupRideStatic('carousel', carouselBefore, [carousel]);

  // Pirate ship swings around its overhead axle.
  const px = -27, pz = 25, pivotY = 12;
  const pirateBefore = captureRoot();
  platform(px, pz, 10);
  for (const side of [-1, 1]) for (const dx of [-6.5, 6.5]) beam(V(px + dx, 0.5, pz + side * 3.3), V(px, pivotY, pz + side * 3.3), 0.32, materials.cream);
  beam(V(px, pivotY, pz - 4), V(px, pivotY, pz + 4), 0.3, materials.gold);
  const swing = new THREE.Group(); swing.name = 'pirate-swing'; swing.position.set(px, pivotY, pz); root.add(swing);
  for (const dx of [-4.8, 4.8]) for (const dz of [-2.4, 2.4]) beam(V(0, 0, dz), V(dx, -8, dz), 0.1, materials.iron, swing);
  const hull = new THREE.Group();hull.name='pirate-hull'; hull.position.y = -8; swing.add(hull);
  box(10.4, 0.55, 4.6, materials.wood, 0, 0, 0, hull);
  for (const dz of [-2.35, 2.35]) box(10.7, 1.1, 0.25, materials.red, 0, 0.6, dz, hull);
  for (const dx of [-5.6, 5.6]) {
    const tip = box(2.2, 1.1, 4.8, materials.red, dx, 0.7, 0, hull); tip.rotation.z = dx > 0 ? 0.3 : -0.3;
    box(0.2, 2, 0.2, materials.gold, dx, 1.65, 0, hull);
  }
  for (let i = 0; i < 4; i++) {
    box(1.65, 0.35, 3.9, materials.cream, -3.2 + i * 2.1, 0.65, 0, hull);
    box(0.16, 0.8, 3.9, materials.teal, -3.8 + i * 2.1, 1, 0, hull);
    const barX = -2.45 + i * 2.1;
    box(0.12, 0.12, 3.5, materials.gold, barX, 1.25, 0, hull);
    for (const dz of [-1.7, 1.7]) box(0.1, 0.65, 0.1, materials.iron, barX, 0.96, dz, hull);
  }
  for (const dz of [-2.35, 2.35]) box(10.7, 0.1, 0.12, materials.gold, 0, 1.2, dz, hull);
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 2.4), new THREE.MeshStandardMaterial({ color: '#e2d7b7', side: THREE.DoubleSide }));
  sail.position.set(0, 4.3, 0); hull.add(sail);
  cylinder(0.07, 0.07, 5.5, materials.iron, 0, 2.5, 0, hull, 8);
  const pirateAngle = t => pirateMotion(t).angle;
  animated.push({ id: 'pirate', update: t => { swing.rotation.z = pirateAngle(t); } });
  sign('幽灵海盗船', 5.2, px, 3.1, pz + 7.4);
  attraction('pirate', '幽灵海盗船', 'ride', px, pz, [px, 0, pz + 8.7], 8, (i, t) => {
    const angle = pirateAngle(t);
    const local = V(-3.2 + Math.floor((i % 8) / 2) * 2.1, -7.15, i % 2 ? 1.2 : -1.2);
    local.applyAxisAngle(V(0, 0, 1), angle).add(V(px, pivotY, pz));
    const forward = V(6, 0, 0).applyAxisAngle(V(0, 0, 1), angle);
    return { position: local, target: local.clone().add(forward), up: V(0, 1, 0).applyAxisAngle(V(0, 0, 1), angle) };
  }, Math.PI * 6 / 0.65);
  for (const dx of [-6.5, 6.5]) for (const dz of [-3.3, 3.3]) collider(px + dx, pz + dz, 1.4, 1.4);
  groupRideStatic('pirate', pirateBefore, [swing]);

  // One closed coaster curve drives both the rendered train and passenger positions.
  const coasterPoints = [V(11, 2, -11), V(20, 4, -5), V(40, 5, -5), V(48, 15, -18), V(41, 20, -31), V(25, 7, -35), V(12, 3, -28), V(8, 7, -19)];
  const coasterBefore = captureRoot();
  const track = new THREE.CatmullRomCurve3(coasterPoints, true, 'catmullrom', 0.5);
  const coasterMotion = createCoasterMotion(track);
  const leftRail = [], rightRail = [], sleepers = [];
  for (let i = 0; i <= 240; i++) {
    const u = i / 240, p = track.getPointAt(u);
    const tangent = track.getTangentAt(u);
    const side = V(-tangent.z, 0, tangent.x).normalize();
    leftRail.push(p.clone().addScaledVector(side, 0.67));
    rightRail.push(p.clone().addScaledVector(side, -0.67));
    if (i % 3 === 0) {
      const mid = p.clone().add(V(0, -0.08, 0));
      sleepers.push({ x: mid.x, y: mid.y, z: mid.z, rotation: Math.atan2(-tangent.x, -tangent.z) });
    }
    if (i % 15 === 0) {
      beam(V(p.x, 0.2, p.z), p.clone().add(V(0, -0.35, 0)), 0.14, materials.iron);
      sphere(0.11, warmGlow, p.x, p.y + 0.13, p.z);
    }
  }
  for (const points of [leftRail, rightRail]) {
    const curve = new THREE.CatmullRomCurve3(points, true);
    mesh(new THREE.TubeGeometry(curve, 240, 0.09, 6, true), materials.red);
  }
  instances(new THREE.BoxGeometry(1.65, 0.14, 0.18), materials.wood, sleepers);
  platform(11, -11, 4.2);
  sign('惊奇过山车', 5, 26, 3, -1.8);
  const carts = [];
  for (let i = 0; i < 4; i++) {
    const cart = new THREE.Group(); cart.name = `coaster-cart-${i}`; root.add(cart); carts.push(cart);
    box(1.8, 0.5, 2.5, i % 2 ? materials.orange : materials.teal, 0, 0, 0, cart);
    box(1.55, 0.8, 0.25, materials.red, 0, 0.55, 0.85, cart);
    box(1.5, 0.25, 1.4, materials.cream, 0, 0.38, -0.1, cart);
    box(1.5, 0.13, 0.13, materials.gold, 0, 0.9, -0.55, cart);
    box(1.8, 0.65, 0.3, i % 2 ? materials.orange : materials.teal, 0, 0.45, -1.1, cart);
    for (const dx of [-0.87, 0.87]) {
      box(0.13, 0.7, 2.2, materials.teal, dx, 0.48, 0, cart);
      beam(V(dx, 0.25, -0.55), V(dx, 0.9, -0.55), 0.055, materials.iron, cart);
    }
    for (const dx of [-0.85, 0.85]) for (const dz of [-0.8, 0.8]) {
      const w = cylinder(0.23, 0.23, 0.16, materials.black, dx, -0.25, dz, cart, 8); w.rotation.z = Math.PI / 2;
    }
  }
  function coasterFrame(index, t) {
    const motion = coasterMotion.sample(t);
    const u = ((motion.u - (index % 4) * 0.024) % 1 + 1) % 1;
    const position = track.getPointAt(u);
    const forward = track.getTangentAt(u).normalize();
    // Body and passenger use the same slope and bounded turn lean.
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(position, position.clone().add(forward), V(0, 1, 0)));
    quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), motion.bank));
    const up = V(0, 1, 0).applyQuaternion(quaternion);
    position.addScaledVector(up, 0.65);
    return { position, quaternion, forward, up };
  }
  function coasterPose(index, t) {
    const frame = coasterFrame(index, t);
    const position = V(0, 0.51, -0.1).applyQuaternion(frame.quaternion).add(frame.position);
    return { position, target: position.clone().addScaledVector(frame.forward, 8), up: frame.up };
  }
  animated.push({ id: 'coaster', update: t => carts.forEach((cart, i) => {
    const frame = coasterFrame(i, t); cart.position.copy(frame.position); cart.quaternion.copy(frame.quaternion);
  }) });
  attraction('coaster', '惊奇过山车', 'ride', 26, -18, [11, 0, -6], 4, coasterPose, 1 / 0.014);
  groupRideStatic('coaster', coasterBefore, carts);

  const axisY = V(0, 1, 0), axisZ = V(0, 0, 1);
  const cycle = time => THREE.MathUtils.euclideanModulo(time, 1);
  const seatHeight = 0.6;
  function rideChair(parent, id, index, upholstery) {
    const chair = new THREE.Group();
    parent.add(chair);
    box(0.88, 0.18, 0.84, upholstery, 0, 0.51, 0, chair);
    box(0.85, 0.69, 0.15, materials.cream, 0, 0.91, 0.38, chair);
    box(0.88, 0.1, 0.12, materials.gold, 0, 1.04, -0.54, chair);
    for (const x of [-0.41, 0.41]) box(0.075, 0.43, 0.1, materials.iron, x, 0.82, -0.49, chair);
    const seat = new THREE.Object3D();
    seat.name = `ride-seat-${id}-${index}`;
    seat.position.y = seatHeight;
    chair.add(seat);
    return chair;
  }
  function rideFrame(position, yaw, roll = 0) {
    const target = V(0, 0, -8).applyAxisAngle(axisY, yaw).add(position);
    const up = V(0, 1, 0).applyAxisAngle(axisZ, roll).applyAxisAngle(axisY, yaw);
    return { position, target, up };
  }
  function addExpansionRide(id, update, getSeatPose) {
    const def = EXPANSION_RIDES[id];
    const { x, z } = def.position, boarding = def.boarding;
    attraction(id, def.name, 'ride', x, z, [boarding.x, boarding.y, boarding.z], def.seats, getSeatPose, def.period);
    animated.push({ id, update });
    update(0);
  }

  // The drop carriage holds at the top, then accelerates and brakes to a stop.
  {
    const before=captureRoot();
    const def = EXPANSION_RIDES.drop, { x, z } = def.position;
    platform(x, z, 8.7);
    for (const dx of [-1.6, 1.6]) for (const dz of [-1.6, 1.6]) {
      box(0.34, 30.4, 0.34, materials.iron, x + dx, 15.4, z + dz);
    }
    for (let y = 2; y <= 26; y += 6) {
      for (const side of [-1, 1]) {
        beam(V(x - 1.6, y, z + side * 1.6), V(x + 1.6, y + 4.2, z + side * 1.6), 0.095, materials.teal);
        beam(V(x + side * 1.6, y, z + 1.6), V(x + side * 1.6, y + 4.2, z - 1.6), 0.095, materials.teal);
      }
    }
    cylinder(2.55, 2.25, 0.55, materials.teal, x, 30.6, z, root, 12);
    sphere(0.76, greenGlow, x, 31.7, z);
    const carriage = new THREE.Group(); carriage.name = 'drop-carriage'; carriage.position.set(x, 0.86, z); root.add(carriage);
    cylinder(3.95, 3.95, 0.24, materials.teal, 0, 0, 0, carriage, 16);
    ring(3.8, 0.11, materials.gold, 0, 0.14, 0, carriage, true);
    const seats = Array.from({ length: def.seats }, (_, index) => {
      const a = index / def.seats * TAU;
      const seatX = Math.cos(a) * 3.35, seatZ = Math.sin(a) * 3.35;
      const yaw = Math.atan2(-seatX, -seatZ);
      const chair = rideChair(carriage, 'drop', index, materials.teal);
      chair.position.set(seatX, 0, seatZ); chair.rotation.y = yaw;
      return { seatX, seatZ, yaw };
    });
    const height = time => dropMotion(time).height;
    addExpansionRide('drop', time => { carriage.position.y = height(time); }, (index, time) => {
      const { seatX, seatZ, yaw } = seats[index];
      return rideFrame(V(x + seatX, height(time) + seatHeight, z + seatZ), yaw);
    });
    collider(x, z, 9, 9);
    sign(def.name, 6.8, x, 3.8, z + 8.5);
    expandedRideHooks.drop={staticLegacy:groupRideStatic('drop',before,[carriage],{}),movers:{carriage}};
  }

  // The cable pivots rotate around the tower and lean radially out as it rises.
  {
    const before=captureRoot();
    const def = EXPANSION_RIDES.chairs, { x, z } = def.position;
    platform(x, z, 10.4);
    cylinder(0.8, 1.15, 12.3, materials.iron, x, 6.15, z);
    cylinder(1.45, 1.75, 0.52, materials.stone, x, 0.35, z);
    sphere(0.46, warmGlow, x, 12.65, z);
    const rotor = new THREE.Group(); rotor.name = 'chairs-rotor'; rotor.position.set(x, 0, z); root.add(rotor);
    cylinder(0.48, 6.65, 2.25, materials.teal, 0, 1.17, 0, rotor, 16);
    cylinder(6.7, 6.7, 0.34, materials.cream, 0, 0.11, 0, rotor, 32);
    ring(6.55, 0.13, materials.gold, 0, 0, 0, rotor, true);
    const radius = 5.55, cableLength = 4.45;
    const swings = Array.from({ length: def.seats }, (_, index) => {
      const angle = index / def.seats * TAU;
      const attach = new THREE.Group(); attach.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      attach.rotation.y = -angle; rotor.add(attach);
      sphere(0.19, warmGlow, Math.cos(angle) * 6.48, 0.14, Math.sin(angle) * 6.48, rotor);
      const swing = new THREE.Group(); attach.add(swing);
      for (const dx of [-0.34, 0.34]) cylinder(0.035, 0.035, cableLength, materials.gold, dx, -cableLength / 2, 0.12, swing, 6);
      const chair = rideChair(swing, 'chairs', index, materials.red);
      chair.position.y = -cableLength;
      return { angle, attach, swing };
    });
    const hubHeight = p => 5.35 + 4.3 * Math.sin(Math.PI * p) ** 1.3;
    const lean = p => 0.78 * Math.sin(Math.PI * p);
    const spin = p => TAU * 5 * p;
    addExpansionRide('chairs', time => {
      const p = cycle(time);
      rotor.position.y = hubHeight(p);
      rotor.rotation.y = spin(p);
      for (const { swing } of swings) swing.rotation.z = lean(p);
    }, (index, time) => {
      const p = cycle(time), { angle, attach } = swings[index];
      const roll = lean(p), yaw = spin(p);
      const position = V(0, seatHeight - cableLength, 0).applyAxisAngle(axisZ, roll).applyAxisAngle(axisY, -angle);
      position.add(attach.position).applyAxisAngle(axisY, yaw).add(V(x, hubHeight(p), z));
      return rideFrame(position, yaw - angle, roll);
    });
    collider(x, z, 13.2, 13.2);
    sign(def.name, 6.8, x, 3.8, z + 10.7);
    expandedRideHooks.chairs={staticLegacy:groupRideStatic('chairs',before,[rotor],{}),movers:{rotor},swings};
  }

  // Three open cups spin independently on a shared turntable.
  {
    const before=captureRoot();
    const def = EXPANSION_RIDES.cups, { x, z } = def.position;
    platform(x, z, 9.2);
    const turntable = new THREE.Group(); turntable.name = 'cups-turntable'; turntable.position.set(x, 0.48, z); root.add(turntable);
    cylinder(8.1, 8.45, 0.28, materials.red, 0, -0.14, 0, turntable, 48);
    ring(8.12, 0.11, materials.gold, 0, 0, 0, turntable, true);
    cylinder(1.32, 1.1, 1.35, materials.iron, 0, 0.66, 0, turntable, 16);
    ring(1.3, 0.11, materials.gold, 0, 1.35, 0, turntable, true);
    sphere(0.38, warmGlow, 0, 1.55, 0, turntable);
    const shell = new THREE.CylinderGeometry(1.62, 1.24, 1.12, 24, 1, true);
    const cupColors = [materials.orange, materials.teal, mat('#79567b')];
    const cupCount = def.seats / 2;
    const cups = Array.from({ length: cupCount }, (_, index) => {
      const a = index / cupCount * TAU;
      const cup = new THREE.Group(); cup.position.set(Math.cos(a) * 4.65, 0, Math.sin(a) * 4.65); turntable.add(cup);
      cylinder(1.88, 1.67, 0.19, materials.cream, 0, 0.1, 0, cup, 20);
      mesh(shell, mat(cupColors[index].color, { side: THREE.DoubleSide }), 0, 0.65, 0, cup);
      ring(1.6, 0.076, materials.gold, 0, 1.21, 0, cup, true);
      ring(0.36, 0.075, materials.gold, 1.6, 0.73, 0, cup).rotation.y = Math.PI / 2;
      for (const side of [-1, 1]) {
        const chair = rideChair(cup, 'cups', index * 2 + (side > 0 ? 1 : 0), cupColors[index]);
        chair.position.x = side * 0.67;
        chair.rotation.y = side * Math.PI / 2;
      }
      return cup;
    });
    const cupSpin = (index, p) => TAU * p * (index === 1 ? -4 : 3 + index);
    addExpansionRide('cups', time => {
      const p = cycle(time);
      turntable.rotation.y = TAU * 2 * p;
      cups.forEach((cup, index) => { cup.rotation.y = cupSpin(index, p); });
    }, (index, time) => {
      const p = cycle(time), cupIndex = Math.floor(index / 2), side = index % 2 ? 1 : -1;
      const yaw = TAU * 2 * p, localYaw = cupSpin(cupIndex, p);
      const position = V(side * 0.67, seatHeight, 0).applyAxisAngle(axisY, localYaw);
      position.add(cups[cupIndex].position).applyAxisAngle(axisY, yaw).add(turntable.position);
      return rideFrame(position, yaw + localYaw + side * Math.PI / 2);
    });
    collider(x, z, 13.6, 13.6);
    sign(def.name, 6.8, x, 3.45, z + 9.5);
    expandedRideHooks.cups={staticLegacy:groupRideStatic('cups',before,[turntable],{}),movers:{turntable},cups};
  }

  Object.assign(expandedRideHooks,addOuterRides({ root, mat, materials, box, cylinder, sphere, beam, ring, platform, sign, glow, collider, attraction, animated, V })||{});
  Object.assign(expandedRideHooks,addFestivalRides({ root, mat, materials, box, cylinder, sphere, beam, ring, platform, sign, glow, collider, attraction, animated, V })||{});
  const festivalScenery = addFestivalWorld({ root, materials, mat, box, instances, glow, sign, V });
  const oceanScenery = addOceanWorld({ root, materials, mat, box, cylinder, sphere, beam, ring, sign, glow, collider, colliders, instances, cameraOccluders, V });
  const oceanSubmarineHooks=addOceanSubmarines({ root, mat, materials, box, cylinder, sphere, beam, ring, platform, sign, glow, collider, attraction, animated, V });

  legacyBuilding('manor');
  attractions.push({ id: 'haunted', name: '午夜幽灵庄园', type: 'explore', position: V(0, 0, -41), boarding: V(0, 0, -29), seats: [] });
  const graves = [];
  for (const side of [-1, 1]) for (let i = 0; i < 11; i++) {
    const x = side * (22 + random() * 7), z = -47 + random() * 15;
    graves.push({ x, y: 0.7, z, rotation: random() - 0.5, sy: 0.7 + random() * 0.6 });
  }
  const graveLegacy = instances(new THREE.BoxGeometry(0.85, 1.4, 0.28), materials.stone, graves); graveLegacy.userData.legacyMainScenery = true;
  const landscape = addParkLandscape({root,surfaces,cameraOccluders});
  root.getObjectByName('park-landscape').userData.legacyMainMixed = true;
  const rideDetails = decorateParkRides({root,surfaces});
  const pirateArt=decoratePirateArt({root,surfaces});
  const coasterArt=decorateCoasterArt({root,surfaces,track});
  const entryGarden=addEntryGarden({root,surfaces,cameraOccluders});
  root.getObjectByName('entry-garden').userData.legacyMainScenery = true;
  attractions.find(a=>a.id==='coaster').getMotion=clock=>coasterMotion.sample(clock);
  attractions.find(a=>a.id==='pirate').getMotion=clock=>{const motion=pirateMotion(clock);return {...motion,speed:Math.abs(motion.speed)*8,label:{build:'逐渐起摆',swing:'摆荡冲高',brake:'减幅回站'}[motion.stage]};};
  attractions.find(a=>a.id==='drop').getMotion=clock=>{const motion=dropMotion(clock);return {...motion,speed:Math.abs(motion.speed)};};
  root.getObjectByName('festival-landscape')?.traverse(object=>{if(object.isMesh&&object.name.startsWith('festival-road-'))object.material=surfaces.paving;});
  for (const [x, z] of [[0, 30], [-25, -10], [23, 22], [0, -34]]) {
    const light = new THREE.PointLight(x === 0 && z < 0 ? '#7cffcb' : '#ffd09a', 0, 27, 2);
    light.userData.parkLightPower=x===0&&z===30?110:200;
    light.position.set(x, 4.5, z); root.add(light); nightLights.push(light);
    light.userData.legacyMainScenery = true;
  }
  // A few floating candle props appear after dusk without obscuring the paths.
  const candles = new THREE.Group(); root.add(candles); nightObjects.push(candles);
  candles.userData.legacyMainScenery = true;
  for (let i = 0; i < 30; i++) {
    const x = (random() - 0.5) * 70, z = (random() - 0.5) * 70, y = 7 + random() * 10;
    cylinder(0.055, 0.055, 0.55, materials.cream, x, y, z, candles, 5);
    const flame = sphere(0.085, warmGlow, x, y + 0.38, z, candles); flame.scale.y = 1.8;
  }
  let currentNight = -1;
  let lightQuality = 1;
  const nightGrass = new THREE.Color('#8a91b6');
  const nightPath = new THREE.Color('#a2a9ce');
  const replacementRegion = { minX: -64, maxX: 64, minZ: -68, maxZ: 100 };
  const productionLegacy = createProductionLegacy({ root, ground, colliders, region: replacementRegion, makeGroundGeometry() {
    const shape = new THREE.Shape();
    shape.moveTo(terrainLeft, terrainSouth); shape.lineTo(terrainRight, terrainSouth); shape.lineTo(terrainRight, terrainNorth); shape.lineTo(terrainLeft, terrainNorth); shape.closePath();
    const ocean = new THREE.Path(); ocean.absellipse(OCEAN.x, -OCEAN.z, OCEAN.radiusX, OCEAN.radiusZ, 0, TAU, true); shape.holes.push(ocean);
    const opening = new THREE.Path(); opening.moveTo(-64,-100); opening.lineTo(-64,68); opening.lineTo(64,68); opening.lineTo(64,-100); opening.closePath(); shape.holes.push(opening);
    return new THREE.ShapeGeometry(shape, 96);
  } });
  const outerEnvironmentHooks = createOuterEnvironmentHooks({root,replacementRegion});
  return {
    colliders,
    surfaces,
    cameraOccluders,
    attractions,
    productionLegacy,
    outerEnvironmentHooks,
    expandedRideHooks,
    oceanScenery,
    oceanSubmarineHooks,
    worldDetailHooks: { photo: photoLegacy, graves: [graveLegacy] },
    productionRideHooks: { wheel, cabins, carousel, horses, swing, hull, carts, legacyStatic, stopLegacyArt() { pirateArt.dispose(); coasterArt.dispose(); } },
    update(dt, time, nightBlend = 0, rideTimes = {}, camera) {
      // Shared server time is epoch seconds; wrap one common wave period for GPU precision.
      waterMaterial.uniforms.uTime.value = ((time % (20 * Math.PI)) + 20 * Math.PI) % (20 * Math.PI);
      waterMaterial.uniforms.uNight.value = nightBlend;
      festivalScenery.update(time, nightBlend);
      oceanScenery.update(time, nightBlend, camera);
      architecture.update(time,nightBlend);
      landscape.update(time,nightBlend);
      rideDetails.update(time,nightBlend);
      pirateArt.update(time,nightBlend);coasterArt.update(coasterMotion.sample(rideTimes?.coaster??time).turns/.014,nightBlend);entryGarden.update(time,nightBlend);
      animated.forEach(({ id, update }) => update(Number.isFinite(rideTimes?.[id]) ? rideTimes[id] : time));
      if (Math.abs(nightBlend - currentNight) > 0.005) {
        currentNight = nightBlend;
        materials.grass.color.set('#e1e7d8').lerp(nightGrass, nightBlend);
        materials.path.color.set('#e3e0da').lerp(nightPath, nightBlend);
        glowing.forEach(m => { m.emissiveIntensity = (0.12 + nightBlend * 1.3)*(m.userData.nightScale??1); });
        nightLights.forEach(l => { l.intensity = nightBlend * l.userData.parkLightPower * lightQuality; });
        nightObjects.forEach(o => { o.visible = nightBlend > 0.12; });
      }
      candles.rotation.y = Math.sin(time * 0.04) * 0.03;
    },
    setQuality(level) {
      lightQuality = level === 'low' ? 0.25 : level === 'medium' ? 0.6 : 1;
      nightLights.forEach(l => { l.intensity = Math.max(0, currentNight) * l.userData.parkLightPower * lightQuality; });
    },
  };
}
