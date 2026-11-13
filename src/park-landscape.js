import * as THREE from 'three';
import { LAKE, SITES } from './adventure-rules.js';
import { ALL_TICKET_NPCS } from './ride-state.js';
import { ARCADE_STALLS, EXPANSION_RIDES } from './expansion-rules.js';
import { QUESTS } from './quest-rules.js';

const TAU = Math.PI * 2;
const point = (x, y, z) => new THREE.Vector3(x, y, z);
const roads = [
  [0, 47.5, 10, 35], [0, -23.5, 10, 23], [-31.5, 25, 43, 8], [31.5, 25, 43, 8],
  [-30.5, -6, 33, 7], [30.5, -6, 33, 7], [-44, 0, 7, 69], [46, 0, 7, 69],
  [-63, 25, 25, 8], [63, 25, 25, 8], [-73, 8, 7, 82], [73, 8, 7, 82],
  [-90.5, -5, 36, 8], [90.5, -5, 36, 8], [-90.5, 38, 36, 8], [90.5, 38, 36, 8],
  [-104, 16, 6.5, 66], [104, 16, 6.5, 66], [0, -29, 37, 5.5], [0, -52, 37, 5.5],
  [-16, -40.5, 5.5, 26], [16, -40.5, 5.5, 26], [0, -81, 10, 62], [0, -75, 126, 6.5],
  [0, -156.5, 10, 98], [-56, -147, 8, 146], [56, -147, 8, 146],
  [-112, -157, 7, 94], [112, -157, 7, 94], [0, -124, 224, 8], [0, -174, 224, 8],
];
const protectedPoints = [
  ...Object.values(ALL_TICKET_NPCS).map(npc => npc.position), ...ARCADE_STALLS.map(stall => stall.position),
  ...QUESTS.map(quest => quest.position), ...Object.values(SITES), { x: 3.8, z: 39 }, { x: 4.5, z: -29 },
];
const ridePlots = [
  [-25, -10, 12], [23, 22, 9], [-27, 25, 11],
  ...Object.entries(EXPANSION_RIDES).map(([id, ride]) => [ride.position.x, ride.position.z, id === 'train' ? 18 : id === 'raft' ? 17 : ride.district === 'highland' ? 16 : 12]),
];

// One local, deterministic scenery layer. Shared PBR surfaces belong to the caller.
export function addParkLandscape({ root, surfaces = {}, cameraOccluders = [] }) {
  const group = new THREE.Group(); group.name = 'park-landscape'; root.add(group);
  const geometries = new Set(), materials = new Set(), textures = new Set(), batches = new Map();
  const placements = []; group.userData.placements = placements;
  const ownGeometry = value => (geometries.add(value), value);
  const ownMaterial = value => (materials.add(value), value);
  const surface = (name, color, extra = {}) => surfaces[name] || ownMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra }));
  const stone = surface('stone', '#727c85'), wood = surface('wood', '#6e4936'), iron = surface('iron', '#26333e');
  const gold = surface('gold', '#b18a50'), roof = surface('roof', '#373348'), plaster = surface('plaster', '#dbcdb9');
  const leaf = ownMaterial(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.96 }));
  const fernMaterial = ownMaterial(new THREE.MeshStandardMaterial({ color: '#668b68', roughness: 0.95, side: THREE.DoubleSide }));
  const petalMaterial = ownMaterial(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75 }));
  const warm = ownMaterial(new THREE.MeshStandardMaterial({ color: '#ffcf83', emissive: '#ff9b38', emissiveIntensity: 0.2, roughness: 0.3 }));
  const flameMaterial = ownMaterial(new THREE.MeshBasicMaterial({ color: '#ffad55', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 }));
  const ghostMaterial = ownMaterial(new THREE.MeshStandardMaterial({ color: '#a8e7e4', emissive: '#3b6979', emissiveIntensity: 0.45, transparent: true, opacity: 0, depthWrite: false, roughness: 1 }));
  const eyeMaterial = ownMaterial(new THREE.MeshBasicMaterial({ color: '#21314d', transparent: true, opacity: 0, depthWrite: false }));
  const box = ownGeometry(new THREE.BoxGeometry(1, 1, 1));
  const cylinder = ownGeometry(new THREE.CylinderGeometry(0.8, 1, 1, 8));
  const sphere = ownGeometry(new THREE.SphereGeometry(1, 10, 7));
  const rock = ownGeometry(new THREE.IcosahedronGeometry(1, 1));
  const mountainGeometry = ownGeometry(new THREE.IcosahedronGeometry(1, 2));
  const cone = ownGeometry(new THREE.ConeGeometry(1, 1, 6));
  const torus = ownGeometry(new THREE.TorusGeometry(1, 0.065, 5, 18));
  const crown = ownGeometry(new THREE.SphereGeometry(1, 12, 8));
  for (const geometry of [rock, mountainGeometry, crown]) {
    const attribute = geometry.attributes.position;
    for (let i = 0; i < attribute.count; i++) {
      const x = attribute.getX(i), y = attribute.getY(i), z = attribute.getZ(i);
      const variation = 1 + 0.12 * Math.sin(x * 9 + y * 5) * Math.cos(z * 11 - y * 3);
      attribute.setXYZ(i, x * variation, y * variation, z * variation);
    }
    geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  }
  const postGeometry = ownGeometry(new THREE.LatheGeometry([
    [0, 0], [0.23, 0], [0.25, 0.12], [0.18, 0.23], [0.14, 0.36], [0.095, 0.5],
    [0.07, 2.9], [0.14, 3.04], [0.14, 3.15], [0.085, 3.25], [0.075, 3.72], [0, 3.72],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 10));
  const mushroomGeometry = ownGeometry(new THREE.LatheGeometry([
    [0, 0], [0.45, 0], [0.68, 0.05], [0.65, 0.15], [0.45, 0.36], [0.18, 0.49], [0, 0.5],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 10));
  const dummy = new THREE.Object3D(), color = new THREE.Color(), axisY = point(0, 1, 0);
  let seed = 71429, disposed = false;
  function random() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
  function add(name, geometry, material, x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0, tint = '#ffffff') {
    if (!batches.has(name)) batches.set(name, { geometry, material, poses: [] });
    dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.rotation.set(rx, ry, rz); dummy.updateMatrix();
    batches.get(name).poses.push({ matrix: dummy.matrix.clone(), tint });
  }
  function beam(name, material, a, b, radius, tint) {
    dummy.position.copy(a).add(b).multiplyScalar(0.5); dummy.scale.set(radius, a.distanceTo(b), radius);
    dummy.quaternion.setFromUnitVectors(axisY, point(b.x - a.x, b.y - a.y, b.z - a.z).normalize()); dummy.updateMatrix();
    if (!batches.has(name)) batches.set(name, { geometry: cylinder, material, poses: [] });
    batches.get(name).poses.push({ matrix: dummy.matrix.clone(), tint: tint || '#ffffff' });
  }
  function mark(kind, x, z, radius = 0.5) { placements.push({ kind, x, z, radius }); }
  function clear(x, z, radius = 0.5, shore = false) {
    if (Math.abs(x) + radius > 154.5 || z - radius < -221.5 || z + radius > 61.5) return false;
    if (x > 143 && Math.abs(z - 25) < 13 + radius) return false;
    if (protectedPoints.some(p => Math.hypot(x - p.x, z - p.z) < 3.15 + radius)) return false;
    if (ridePlots.some(([rx, rz, r]) => Math.hypot(x - rx, z - rz) < r + radius)) return false;
    if (x + radius > 7 && x - radius < 51 && z + radius > -38 && z - radius < -3) return false;
    if (QUESTS.some(q => Math.abs(x - q.center.x) < 11 + radius && Math.abs(z - q.center.z) < 9.5 + radius)) return false;
    if (Math.abs(x) < 12.5 + radius && Math.abs(z + 41) < 9.2 + radius) return false;
    if ([[-16, 43], [16, 43], [-49, 9], [48, 9], [-17, -26]].some(([px, pz]) => Math.hypot(x - px, z - pz) < 5 + radius)) return false;
    if ([-11, 11].some(px => Math.hypot(x - px, z - 56) < 3.1 + radius)) return false;
    const ringDistance = Math.abs(Math.hypot(x / 17.5, (z - LAKE.z) / 20.5) - 1) * 17.5;
    if (ringDistance < 3.15 + radius) return false;
    if (!shore) {
      if ((x / (17 + radius)) ** 2 + ((z - LAKE.z) / (20 + radius)) ** 2 < 1) return false;
      if (roads.some(([rx, rz, w, d]) => Math.abs(x - rx) < w / 2 + radius + 0.25 && Math.abs(z - rz) < d / 2 + radius + 0.25)) return false;
    }
    return true;
  }

  // Mountains have real volume and stay beyond playable ground; the east harbour remains an open valley.
  const mountainSpots = [];
  for (const side of [-1, 1]) for (const z of [-215, -155, -92, -34, 86]) mountainSpots.push([side * (190 + random() * 10), z, 20 + random() * 8, 23 + random() * 25, 20 + random() * 7]);
  for (const x of [-140, -78, -15, 55, 122]) mountainSpots.push([x, -253 - random() * 9, 31 + random() * 11, 27 + random() * 22, 19 + random() * 4]);
  for (const x of [-110, -55, 58, 115]) mountainSpots.push([x, 95, 23, 22 + random() * 13, 21]);
  for (const [x, z, sx, sy, sz] of mountainSpots) add('distant-crag-mountains', mountainGeometry, stone, x, -8, z, sx, sy, sz, random() * TAU, 0, 0, ['#585778', '#72778b', '#4e6578'][Math.floor(random() * 3)]);
  // Rotating an ellipsoid can extend its footprint; mountains use fixed yaw to preserve the harbour gap.
  for (const pose of batches.get('distant-crag-mountains').poses) {
    pose.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); pose.matrix.copy(dummy.matrix);
  }

  function tree(x, z, scale = 1, bare = false) {
    const radius = (bare ? 1.9 : 3.5) * scale;
    if (!clear(x, z, radius)) return;
    mark(bare ? 'twisted-tree' : 'mixed-tree', x, z, radius);
    const angle = random() * TAU, height = (bare ? 6 : 5.7) * scale, lean = 0.5 * scale;
    const tip = point(x + Math.cos(angle) * lean, height, z + Math.sin(angle) * lean);
    const joint = point(x - Math.sin(angle) * 0.25 * scale, height * 0.55, z + Math.cos(angle) * 0.25 * scale);
    beam('tree-and-log-wood', wood, point(x, 0, z), joint, 0.21 * scale);
    beam('tree-and-log-wood', wood, joint, tip, 0.135 * scale);
    for (let branch = 0; branch < (bare ? 5 : 4); branch++) {
      const a = angle + branch * 2.18, h = height * (0.5 + branch * 0.08), length = (bare ? 1.7 : 1.4) * scale;
      const elbow = point(x + Math.cos(a) * length * 0.65, h + 0.45 * scale, z + Math.sin(a) * length * 0.65);
      const end = point(x + Math.cos(a + 0.25) * length, h + 1.6 * scale, z + Math.sin(a + 0.25) * length);
      beam('tree-and-log-wood', wood, point(x, h, z), elbow, 0.085 * scale);
      beam('tree-and-log-wood', wood, elbow, end, 0.04 * scale);
      if (bare) beam('tree-and-log-wood', wood, elbow, point(elbow.x + Math.cos(a - 0.8) * scale * 0.65, elbow.y + scale, elbow.z + Math.sin(a - 0.8) * scale * 0.65), 0.026 * scale);
      else add('mixed-canopy', crown, leaf, end.x, end.y, end.z, scale * (1.3 + random() * 0.45), scale * (1.05 + random() * 0.3), scale * (1.25 + random() * 0.5), a, 0, 0, ['#536e65', '#3c5d62', '#635275', '#746554'][Math.floor(random() * 4)]);
    }
    if (!bare) add('mixed-canopy', crown, leaf, tip.x, tip.y + scale * 0.5, tip.z, 1.65 * scale, 1.4 * scale, 1.6 * scale, angle, 0, 0, '#526770');
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 41; i++) tree(side * (148.2 + random() * 2.4), -214 + i * 6.55 + random() * 2.3, 0.68 + random() * 0.27, i % 7 === 0);
    for (let i = 0; i < 12; i++) tree(side * (22 + i * 10.2), -217.5 + random() * 1.4, 0.7 + random() * 0.22, i % 4 === 0);
    for (const [x, z, s, bare] of [[29, 54, 1.05, false], [35, 46, 0.9, false], [47, 53, 1.1, false], [26, 59, 0.72, false], [37, -62, 1.05, true], [27, -65, 0.85, true], [46, -98, 0.9, false], [46, -60, 1, false], [66, -58, 1.12, false]]) tree(side * x, z, s, bare);
  }

  // Fern fronds and open flowers are actual geometry, rather than alpha grass cards.
  function foliageGeometry(flower = false) {
    const vertices = [];
    const triangle = (a, b, c) => vertices.push(...a, ...c, ...b);
    if (flower) {
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * TAU, b = a + 0.55;
        triangle([0, 0.34, 0], [Math.cos(a) * 0.23, 0.42, Math.sin(a) * 0.23], [Math.cos(b) * 0.17, 0.48, Math.sin(b) * 0.17]);
        triangle([0, 0.34, 0], [Math.cos(b) * 0.17, 0.48, Math.sin(b) * 0.17], [Math.cos(a + 1.1) * 0.23, 0.42, Math.sin(a + 1.1) * 0.23]);
      }
    } else for (let frond = 0; frond < 7; frond++) {
      const angle = frond / 7 * TAU;
      for (let k = 0; k < 6; k++) {
        const t = (k + 1) / 7, reach = t * 0.72, h = Math.sin(t * Math.PI * 0.82) * 0.6, width = (1 - t) * 0.24;
        const center = [Math.cos(angle) * reach, h, Math.sin(angle) * reach];
        for (const side of [-1, 1]) {
          const leafAngle = angle + side * 1.06;
          triangle(center, [center[0] + Math.cos(leafAngle) * width, h + 0.05, center[2] + Math.sin(leafAngle) * width], [Math.cos(angle) * (reach + 0.13), h + 0.035, Math.sin(angle) * (reach + 0.13)]);
        }
      }
    }
    const geometry = ownGeometry(new THREE.BufferGeometry()); geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geometry.computeVertexNormals(); return geometry;
  }
  const fern = foliageGeometry(), flower = foliageGeometry(true);
  function garden(x, z, radius = 1.2, planter = false) {
    if (!clear(x, z, radius)) return;
    mark('flower-garden', x, z, radius);
    if (planter) {
      add('wooden-furniture', box, wood, x, 0.28, z, radius * 1.9, 0.55, radius * 0.9);
      for (const dx of [-0.75, 0.75]) add('iron-furniture', box, iron, x + dx * radius, 0.29, z, 0.08, 0.6, radius * 0.96);
    } else add('shore-and-garden-rocks', rock, stone, x, 0.04, z, radius, 0.12, radius * 0.8, random() * TAU, 0, 0, '#7f8f88');
    const floor = planter ? 0.52 : 0.08;
    for (let i = 0; i < 14; i++) {
      const a = random() * TAU, r = Math.sqrt(random()) * radius * 0.65;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r * (planter ? 0.5 : 1);
      add('fern-gardens', fern, fernMaterial, px, floor, pz, 0.35 + random() * 0.45, 0.4 + random() * 0.45, 0.4 + random() * 0.4, a, 0, 0, i % 3 ? '#c4cf9f' : '#86b6ab');
      if (i % 2) add('wildflower-petals', flower, petalMaterial, px, floor + 0.1, pz, 0.7 + random() * 0.55, 0.7 + random() * 0.6, 0.7 + random() * 0.55, a, 0, 0, ['#d8b6c8', '#dfb471', '#a29ac9'][i % 3]);
    }
  }
  for (const side of [-1, 1]) for (const [x, z, r, p] of [[8.7, 40, 0.85, true], [9, 47, 1, true], [27, 48, 1.6, false], [22.6, 6, 1.05, false], [24, -57.5, 1.3, false], [33, -62, 1.3, false], [48, -63, 1.6, false], [46, -108, 1.2, false]]) garden(side * x, z, r, p);

  for (let i = 0; i < 72; i++) {
    const a = i / 72 * TAU, x = Math.cos(a) * 13.22, z = LAKE.z + Math.sin(a) * 16.22;
    if (!clear(x, z, 0.22, true)) continue;
    add('shore-and-garden-rocks', rock, stone, x, 0.04, z, 0.2 + random() * 0.2, 0.1 + random() * 0.14, 0.15 + random() * 0.2, a, 0, 0, '#728b91');
    if (i % 4 === 1) for (let reed = 0; reed < 7; reed++) {
      const rx = x + (random() - 0.5) * 0.35, rz = z + (random() - 0.5) * 0.35, h = 0.5 + random() * 0.65;
      beam('wetland-reed-stems', fernMaterial, point(rx, 0, rz), point(rx + 0.1, h, rz), 0.014);
      add('tree-and-log-wood', cylinder, wood, rx + 0.1, h - 0.05, rz, 0.034, 0.2, 0.034);
      add('fern-gardens', fern, fernMaterial, rx, 0, rz, 0.28, 0.75, 0.28, a);
    }
  }

  function bench(x, z, yaw = 0) {
    if (!clear(x, z, 1.65)) return;
    mark('bench', x, z, 1.65);
    const transform = (dx, y, dz) => [x + Math.cos(yaw) * dx + Math.sin(yaw) * dz, y, z - Math.sin(yaw) * dx + Math.cos(yaw) * dz];
    for (const dz of [-0.26, 0, 0.26]) add('wooden-furniture', box, wood, ...transform(0, 0.64, dz), 2.4, 0.1, 0.19, yaw);
    for (const y of [1.0, 1.26]) add('wooden-furniture', box, wood, ...transform(0, y, -0.39), 2.4, 0.18, 0.1, yaw);
    for (const dx of [-0.94, 0.94]) {
      add('iron-furniture', box, iron, ...transform(dx, 0.35, 0), 0.14, 0.65, 0.64, yaw);
      add('iron-furniture', box, iron, ...transform(dx, 0.95, -0.42), 0.13, 0.9, 0.13, yaw, -0.13);
      add('iron-scrolls', torus, iron, ...transform(dx, 0.91, 0), 0.33, 0.33, 0.33, yaw + Math.PI / 2);
    }
  }
  for (const side of [-1, 1]) { bench(side * 10.5, 49, side * -0.15); bench(side * 23, 3, side * Math.PI / 2); bench(side * 24, -58, side * -0.2); }
  for (const side of [-1, 1]) {
    const x = side * 6.8;
    for (const z of [43, 44.5, 46]) {
      add('iron-bases-and-bins', cylinder, iron, x, 0.48, z, 0.045, 0.96, 0.045);
      add('brass-details', cylinder, gold, x, 0.98, z, 0.075, 0.08, 0.075);
      mark('low-iron-rail', x, z, 0.08);
    }
    for (const y of [0.28, 0.77]) add('iron-furniture', box, iron, x, y, 44.5, 0.045, 0.045, 3);
    for (const z of [43.75, 45.25]) add('iron-scrolls', torus, iron, x, 0.53, z, 0.25, 0.25, 0.25, Math.PI / 2);
  }

  function lamp(x, z, height = 1) {
    if (!clear(x, z, 0.32)) return;
    mark('cast-iron-lamp', x, z, 0.32);
    add('fluted-lamp-posts', postGeometry, iron, x, 0, z, height, height, height);
    const y = height * 3.85;
    add('lantern-glass', cylinder, warm, x, y, z, 0.22, 0.5, 0.22);
    for (const dx of [-0.19, 0.19]) for (const dz of [-0.19, 0.19]) add('iron-furniture', box, iron, x + dx, y, z + dz, 0.035, 0.6, 0.035);
    add('lantern-roofs', cone, roof, x, y + 0.43, z, 0.38, 0.4, 0.38, Math.PI / 6);
    add('brass-details', cylinder, gold, x, y - 0.34, z, 0.28, 0.1, 0.28);
    add('brass-details', cylinder, gold, x, y + 0.72, z, 0.065, 0.16, 0.065);
    add('iron-scrolls', torus, iron, x, y - 0.65, z, 0.24, 0.24, 0.24);
  }
  for (const side of [-1, 1]) for (const [x, z, h] of [[7.3, 36.5, 1.1], [7.3, 50, 1.25], [21.7, 9, 1], [20.7, -59, 1.05], [42, -64, 0.95], [68, 18, 1], [68, -14, 1]]) lamp(side * x, z, h);

  const wires = [];
  function string(ax, az, bx, bz, height = 5.8, count = 20) {
    // Elevated wires leave more than five metres of headroom over public paths.
    let previous;
    for (let i = 0; i <= count; i++) {
      const t = i / count, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = height - Math.sin(t * Math.PI) * 0.65;
      if (previous) wires.push(...previous, x, y, z);
      previous = [x, y, z];
      add('festoon-bulbs', sphere, warm, x, y - 0.12, z, 0.05625, 0.09, 0.05625, 0, 0, 0, i % 4 ? '#ffffff' : '#c8c2ff');
      add('iron-furniture', box, iron, x, y - 0.025, z, 0.055, 0.11, 0.055);
    }
  }
  string(-7.3, 50, 7.3, 50, 6.5); string(-7.3, 36.5, 7.3, 36.5, 5.75);
  for (const side of [-1, 1]) string(side * 7.3, 36.5, side * 7.3, 50, 5.7, 18);
  // Elliptical iron arches, not a sheet over the entrance.
  for (const z of [36.5, 50]) for (let i = 0; i < 28; i++) {
    const a = i / 28 * Math.PI, b = (i + 1) / 28 * Math.PI;
    beam('arch-ironwork', iron, point(Math.cos(a) * 7.3, 4.6 + Math.sin(a) * 2.0, z), point(Math.cos(b) * 7.3, 4.6 + Math.sin(b) * 2.0, z), 0.045);
  }
  const wireGeometry = ownGeometry(new THREE.BufferGeometry()); wireGeometry.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  const wireMaterial = ownMaterial(new THREE.LineBasicMaterial({ color: '#353845' }));
  const wireMesh = new THREE.LineSegments(wireGeometry, wireMaterial); wireMesh.name = 'fine-festoon-cables'; group.add(wireMesh);

  function bin(x, z) {
    if (!clear(x, z, 0.5)) return;
    mark('litter-bin', x, z, 0.5);
    add('iron-bases-and-bins', cylinder, iron, x, 0.47, z, 0.33, 0.9, 0.33);
    add('brass-details', cylinder, gold, x, 0.95, z, 0.36, 0.075, 0.36);
    add('lantern-roofs', cone, roof, x, 1.08, z, 0.36, 0.18, 0.36);
    for (let i = 0; i < 8; i++) add('brass-details', cylinder, gold, x + Math.cos(i / 8 * TAU) * 0.31, 0.49, z + Math.sin(i / 8 * TAU) * 0.31, 0.013, 0.65, 0.013);
  }
  bin(8.5, 52); bin(-8.5, 35.7); bin(23, -60.5);
  // Small, legible route markers use one local atlas; Node tests require no DOM.
  const signLabels = ['星湖  /  LAKE', '幽灵庄园  ↑', '南瓜嘉年华  ←', '魔法游乐街  →'];
  let signTexture;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#243039'; ctx.fillRect(0, 0, 1024, 512); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '600 48px Microsoft YaHei, sans-serif';
      signLabels.forEach((label, i) => { ctx.strokeStyle = '#b99b67'; ctx.lineWidth = 4; ctx.strokeRect(9, i * 128 + 9, 1006, 110); ctx.fillStyle = '#eed2a0'; ctx.fillText(label, 512, i * 128 + 64, 950); });
      signTexture = new THREE.CanvasTexture(canvas); signTexture.colorSpace = THREE.SRGBColorSpace; textures.add(signTexture);
    }
  }
  const signMaterial = ownMaterial(new THREE.MeshBasicMaterial({ map: signTexture || null, color: signTexture ? '#ffffff' : '#b29b72', side: THREE.DoubleSide }));
  const signVertices = [], signUVs = [];
  for (const [x, z, label] of [[-8.1, 32.5, 0], [7.3, -58, 1], [-50, 35, 2], [52, 35, 3]]) {
    if (!clear(x, z, 0.35)) continue;
    mark('wayfinding-sign', x, z, 0.35);
    add('tree-and-log-wood', cylinder, wood, x, 1.35, z, 0.075, 2.7, 0.075);
    add('wooden-furniture', box, wood, x, 2.05, z, 2.15, 0.55, 0.12);
    const left = x - 1.02, right = x + 1.02, low = 1.8, high = 2.3, front = z + 0.065;
    signVertices.push(left, low, front, right, low, front, right, high, front, left, low, front, right, high, front, left, high, front);
    const v0 = 1 - (label + 1) / 4, v1 = 1 - label / 4;
    signUVs.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
  }
  const signGeometry = ownGeometry(new THREE.BufferGeometry()); signGeometry.setAttribute('position', new THREE.Float32BufferAttribute(signVertices, 3)); signGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(signUVs, 2)); signGeometry.computeVertexNormals();
  const signs = new THREE.Mesh(signGeometry, signMaterial); signs.name = 'landscape-route-signs'; group.add(signs);

  const camps = [];
  for (const [x, z] of [[-29, -61], [30, -62]]) {
    if (!clear(x, z, 2)) continue;
    mark('campfire-vignette', x, z, 2); camps.push({ x, z });
    for (let i = 0; i < 9; i++) add('shore-and-garden-rocks', rock, stone, x + Math.cos(i / 9 * TAU) * 0.85, 0.18, z + Math.sin(i / 9 * TAU) * 0.85, 0.3, 0.22, 0.25, random() * TAU, 0, 0, '#686c7c');
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI;
      beam('tree-and-log-wood', wood, point(x + Math.cos(a) * 0.65, 0.17, z + Math.sin(a) * 0.65), point(x - Math.cos(a) * 0.65, 0.3, z - Math.sin(a) * 0.65), 0.13);
    }
    for (let i = 0; i < 5; i++) {
      const px = x + Math.cos(i * 2.4) * (1.2 + i * 0.2), pz = z + Math.sin(i * 2.4) * (1.2 + i * 0.2);
      add('mushroom-stems', cylinder, plaster, px, 0.18, pz, 0.065, 0.32, 0.065);
      add('fairytale-mushrooms', mushroomGeometry, petalMaterial, px, 0.31, pz, 0.34, 0.4, 0.34, i, 0, 0, i % 2 ? '#bd7a67' : '#9c85ad');
    }
    // Rounded headstone and inset cross, offset from the old manor cemetery.
    add('stone-details', box, stone, x + 1.7, 0.48, z - 1.2, 0.66, 0.9, 0.22, -0.15);
    add('shore-and-garden-rocks', rock, stone, x + 1.7, 0.91, z - 1.2, 0.38, 0.32, 0.15);
    add('iron-furniture', box, iron, x + 1.7, 0.65, z - 1.065, 0.06, 0.35, 0.03);
    add('iron-furniture', box, iron, x + 1.7, 0.72, z - 1.065, 0.23, 0.055, 0.03);
  }

  // Four bent blades per clump: 1,500 clumps use 18k triangles in one opaque draw.
  const bladeVertices = [];
  for (let i = 0; i < 4; i++) {
    const a = i * 2.4, dx = Math.cos(a), dz = Math.sin(a), h = 0.75 + i * 0.08;
    const left = [-dz * 0.035, 0, dx * 0.035], right = [dz * 0.035, 0, -dx * 0.035];
    const midLeft = [dx * 0.1 - dz * 0.025, h * 0.58, dz * 0.1 + dx * 0.025];
    const midRight = [dx * 0.1 + dz * 0.025, h * 0.58, dz * 0.1 - dx * 0.025];
    const tip = [dx * 0.27, h, dz * 0.27];
    bladeVertices.push(...left, ...right, ...midLeft, ...right, ...midRight, ...midLeft, ...midLeft, ...midRight, ...tip);
  }
  const grassGeometry = ownGeometry(new THREE.BufferGeometry());
  grassGeometry.setAttribute('position', new THREE.Float32BufferAttribute(bladeVertices, 3)); grassGeometry.computeVertexNormals();
  const leafGeometry = ownGeometry(new THREE.BufferGeometry());
  leafGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0.025, 0, 0.065, 0, 0, 0, 0, -0.19, 0, 0.025, 0, 0, 0, -0.19, -0.065, 0, 0,
    0, 0.025, 0, -0.065, 0, 0, 0, 0, 0.19, 0, 0.025, 0, 0, 0, 0.19, 0.065, 0, 0,
  ], 3)); leafGeometry.computeVertexNormals();
  const solidProps = placements.filter(p => ['bench', 'litter-bin', 'flower-garden', 'campfire-vignette'].includes(p.kind));
  let grassCount = 0, fallenCount = 0, patchX = 0, patchZ = 0;
  for (let attempt = 0; attempt < 24000 && grassCount < 1500; attempt++) {
    if (attempt % 36 === 0) {
      const near = random() < 0.82;
      patchX = (random() - 0.5) * (near ? 118 : 220); patchZ = (near ? -67 : -111) + random() * (near ? 126 : 169);
    }
    const angle = random() * TAU, r = Math.sqrt(random()) * 3.2;
    const x = patchX + Math.cos(angle) * r, z = patchZ + Math.sin(angle) * r;
    if (!clear(x, z, 0.3) || ARCADE_STALLS.some(p => Math.hypot(x - p.position.x, z - p.position.z) < 5.2)
      || solidProps.some(p => Math.hypot(x - p.x, z - p.z) < p.radius + 0.3)) continue;
    const tint = ['#b5c294', '#a6b48d', '#d1c69b', '#88b49e'][grassCount % 4];
    add('low-meadow-grass', grassGeometry, fernMaterial, x, -0.065, z, 0.65 + random() * 0.4, 0.22 + random() * 0.28, 0.65 + random() * 0.4, random() * TAU, 0, 0, tint);
    mark('ground-cover', x, z, 0.3); grassCount++;
    if (fallenCount < 180 && grassCount % 7 === 0) {
      add('scattered-fallen-leaves', leafGeometry, petalMaterial, x, -0.05, z, 0.6 + random() * 0.6, 1, 0.6 + random() * 0.7, random() * TAU, 0, 0, fallenCount % 2 ? '#a79666' : '#94705c');
      fallenCount++;
    }
  }

  for (const [name, { geometry, material, poses }] of batches) {
    const mesh = new THREE.InstancedMesh(geometry, material, poses.length); mesh.name = name;
    poses.forEach((pose, index) => { mesh.setMatrixAt(index, pose.matrix); mesh.setColorAt(index, color.set(pose.tint)); });
    mesh.computeBoundingSphere(); mesh.receiveShadow = true; mesh.castShadow = false;
    mesh.matrixAutoUpdate = false; group.add(mesh);
  }
  const glowData = new Uint8Array(32 * 32 * 4), cloudData = new Uint8Array(64 * 32 * 4);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const r = Math.hypot((x - 15.5) / 15.5, (y - 15.5) / 15.5), i = (y * 32 + x) * 4;
    glowData[i] = glowData[i + 1] = glowData[i + 2] = 255; glowData[i + 3] = Math.round(Math.max(0, 1 - r) ** 2 * 255);
  }
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    const r = ((x - 31.5) / 31.5) ** 2 + ((y - 15.5) / 15.5) ** 2, i = (y * 64 + x) * 4;
    cloudData[i] = cloudData[i + 1] = cloudData[i + 2] = 255;
    cloudData[i + 3] = Math.round(Math.max(0, 1 - r) ** 2 * (0.65 + Math.sin(x * 0.4 + y * 0.65) * 0.14 + Math.cos(x * 0.72 - y * 0.3) * 0.14) * 255);
  }
  const glowTexture = new THREE.DataTexture(glowData, 32, 32), cloudTexture = new THREE.DataTexture(cloudData, 64, 32);
  for (const texture of [glowTexture, cloudTexture]) { texture.needsUpdate = true; texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearFilter; textures.add(texture); }
  const night = new THREE.Group(); night.name = 'landscape-night-details'; group.add(night);
  function dynamicInstances(name, geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count); mesh.name = name; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); night.add(mesh); return mesh;
  }
  const ghostGeometry = ownGeometry(new THREE.SphereGeometry(1, 12, 10));
  const ghostPositions = ghostGeometry.attributes.position;
  for (let i = 0; i < ghostPositions.count; i++) {
    const x = ghostPositions.getX(i), y = ghostPositions.getY(i), z = ghostPositions.getZ(i), a = Math.atan2(z, x);
    const skirt = Math.max(0, -y);
    ghostPositions.setXYZ(i, x * (0.42 + skirt * 0.14), y * 0.68 + 0.55 - skirt * (0.23 + Math.sin(a * 5) * 0.11), z * (0.4 + skirt * 0.14));
  }
  ghostGeometry.computeVertexNormals();
  const ghostAnchors = [{ x: -31, y: 2.2, z: -63 }, { x: 32, y: 2.8, z: -64 }, { x: -31, y: 3.5, z: 53 }, { x: 34, y: 4.1, z: 50 }];
  const ghosts = dynamicInstances('storybook-night-ghosts', ghostGeometry, ghostMaterial, ghostAnchors.length);
  const ghostEyes = dynamicInstances('storybook-ghost-eyes', sphere, eyeMaterial, ghostAnchors.length * 2);
  const flames = dynamicInstances('campfire-flames', sphere, flameMaterial, camps.length * 3);
  group.add(flames);
  const fogMaterial = ownMaterial(new THREE.MeshBasicMaterial({ map: cloudTexture, color: '#818cba', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
  const fog = dynamicInstances('low-garden-mist', ownGeometry(new THREE.PlaneGeometry(1, 1)), fogMaterial, 5);
  const fogAnchors = [{ x: -30, z: -60 }, { x: 31, z: -60 }, { x: -24, z: 7 }, { x: 24, z: 7 }, { x: -39, z: 53 }];
  const flyBase = new Float32Array(150 * 3), flyPositions = new Float32Array(flyBase.length);
  for (let i = 0; i < 150; i++) {
    const anchor = i % 3 === 0 ? { x: -29, z: -61 } : i % 3 === 1 ? { x: 30, z: -62 } : { x: i % 2 ? 27 : -27, z: 52 };
    flyBase[i * 3] = anchor.x + (random() - 0.5) * 11; flyBase[i * 3 + 1] = 0.35 + random() * 2.8; flyBase[i * 3 + 2] = anchor.z + (random() - 0.5) * 10;
  }
  const flyGeometry = ownGeometry(new THREE.BufferGeometry()); flyGeometry.setAttribute('position', new THREE.BufferAttribute(flyPositions, 3).setUsage(THREE.DynamicDrawUsage));
  const flyMaterial = ownMaterial(new THREE.PointsMaterial({ color: '#c5e6ab', size: 0.13, map: glowTexture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  const fireflies = new THREE.Points(flyGeometry, flyMaterial); fireflies.name = 'garden-fireflies'; night.add(fireflies);
  const emberPositions = new Float32Array(camps.length * 18 * 3);
  const emberGeometry = ownGeometry(new THREE.BufferGeometry()); emberGeometry.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3).setUsage(THREE.DynamicDrawUsage));
  const emberMaterial = ownMaterial(new THREE.PointsMaterial({ color: '#ffb15b', size: 0.09, map: glowTexture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 }));
  const embers = new THREE.Points(emberGeometry, emberMaterial); embers.name = 'campfire-embers'; group.add(embers);
  const lights = [];
  for (const camp of camps) {
    const light = new THREE.PointLight('#ff9c55', 0, 8, 2); light.name = 'small-campfire-light'; light.position.set(camp.x, 1.2, camp.z); light.castShadow = false; group.add(light); lights.push(light);
  }
  const entranceLight = new THREE.PointLight('#ffca85', 0, 10, 2); entranceLight.name = 'entrance-lantern-light'; entranceLight.position.set(-7.3, 4.4, 50); entranceLight.castShadow = false; group.add(entranceLight); lights.push(entranceLight);
  let previousNight = -1;
  function pose(mesh, index, x, y, z, sx, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0) {
    dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.rotation.set(rx, ry, rz); dummy.updateMatrix(); mesh.setMatrixAt(index, dummy.matrix);
  }
  function update(time = 0, nightBlend = 0) {
    if (disposed) return;
    const t = Number.isFinite(time) ? ((time % 6283.185307) + 6283.185307) % 6283.185307 : 0;
    const n = Number.isFinite(nightBlend) ? THREE.MathUtils.clamp(nightBlend, 0, 1) : 0;
    if (n !== previousNight) {
      previousNight = n; night.visible = n > 0.005; warm.emissiveIntensity = 0.2 + n * 1.54;
      ghostMaterial.opacity = n * 0.58; eyeMaterial.opacity = n * 0.92; fogMaterial.opacity = n * 0.1; flyMaterial.opacity = n * 0.83;
      flameMaterial.opacity = 0.35 + n * 0.45; emberMaterial.opacity = 0.25 + n * 0.55;
    }
    ghostAnchors.forEach((anchor, i) => {
      const yaw = Math.sin(t * 0.3 + i) * 0.4, y = anchor.y + Math.sin(t * 0.8 + i * 2) * 0.3;
      pose(ghosts, i, anchor.x + Math.sin(t * 0.18 + i) * 0.4, y, anchor.z, 0.85, 0.85, 0.85, yaw);
      for (let eye = 0; eye < 2; eye++) {
        const dx = eye ? 0.15 : -0.15;
        pose(ghostEyes, i * 2 + eye, anchor.x + Math.sin(t * 0.18 + i) * 0.4 + dx * Math.cos(yaw) + 0.3 * Math.sin(yaw), y + 0.78, anchor.z - dx * Math.sin(yaw) + 0.3 * Math.cos(yaw), 0.055, 0.095, 0.034, yaw);
      }
    });
    camps.forEach((camp, i) => {
      for (let flame = 0; flame < 3; flame++) pose(flames, i * 3 + flame, camp.x + Math.sin(flame * 2.5) * 0.23, 0.52, camp.z + Math.cos(flame * 2.5) * 0.22, 0.21, 0.43 + Math.sin(t * 9 + flame + i) * 0.09, 0.22, t * 0.4 + flame);
      lights[i].intensity = (1.2 + n * 10) * (0.93 + Math.sin(t * 8 + i) * 0.07);
      for (let ember = 0; ember < 18; ember++) {
        const k = (i * 18 + ember) * 3, life = ((t * 0.3 + ember / 18) % 1 + 1) % 1;
        emberPositions[k] = camp.x + Math.sin(ember * 2.4 + life * 3) * life * 0.5; emberPositions[k + 1] = 0.4 + life * 2; emberPositions[k + 2] = camp.z + Math.cos(ember * 2.4 + life * 2) * life * 0.5;
      }
    });
    entranceLight.intensity = n * 20;
    fogAnchors.forEach((anchor, i) => pose(fog, i, anchor.x + Math.sin(t * 0.06 + i) * 0.5, 0.35 + Math.sin(t * 0.12 + i) * 0.1, anchor.z, 9 + i % 2 * 2, 3.4, 1, i * 0.7, -Math.PI / 2 + 0.12));
    for (let i = 0; i < 150; i++) {
      const k = i * 3; flyPositions[k] = flyBase[k] + Math.sin(t * 0.35 + i * 1.7) * 0.45;
      flyPositions[k + 1] = flyBase[k + 1] + Math.sin(t * 0.6 + i) * 0.25; flyPositions[k + 2] = flyBase[k + 2] + Math.cos(t * 0.4 + i) * 0.4;
    }
    flyGeometry.attributes.position.needsUpdate = true; emberGeometry.attributes.position.needsUpdate = true;
    for (const mesh of [ghosts, ghostEyes, flames, fog]) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
    fireflies.geometry.computeBoundingSphere(); embers.geometry.computeBoundingSphere();
  }
  update(0, 0);
  return {
    update,
    dispose() {
      if (disposed) return; disposed = true; group.removeFromParent();
      // No caller-owned surface or camera list entry is disposed or removed.
      group.traverse(object => { if (object.isInstancedMesh) object.dispose(); });
      for (const geometry of geometries) geometry.dispose(); for (const material of materials) material.dispose(); for (const texture of textures) texture.dispose();
      batches.clear();
    },
  };
}
