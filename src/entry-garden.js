import * as THREE from 'three';
import { LAKE, SITES } from './adventure-rules.js';
import { ALL_TICKET_NPCS } from './ride-state.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const protectedPoints = [...Object.values(ALL_TICKET_NPCS).map(npc => npc.position), ...Object.values(SITES), { x: 3.8, z: 39 }];
const clear = (x, z, radius) => protectedPoints.every(p => Math.hypot(x - p.x, z - p.z) >= 3.08 + radius);
const dockOpening = p => p.z > 17 && Math.abs(p.x) > 5;

export function addEntryGarden({ root, surfaces = {}, cameraOccluders = [] }) {
  const group = new THREE.Group(); group.name = 'entry-garden'; root.add(group);
  const legacy = root.getObjectByName('legacy-shore-rails'), wasVisible = legacy?.visible;
  const geometries = new Set(), materials = new Set(), batches = new Map(), placements = [];
  group.userData.placements = placements;
  const geo = geometry => (geometries.add(geometry), geometry);
  const material = (color, extra = {}) => { const value = new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra }); materials.add(value); return value; };
  const stone = surfaces.stone || material('#9b9d8f'), iron = surfaces.iron || material('#283637', { metalness: 0.5 });
  const brass = surfaces.gold || material('#a58d60', { metalness: 0.65, roughness: 0.5 });
  const green = material('#ffffff', { side: THREE.DoubleSide }), soil = material('#35382e'), wine = material('#623b43', { side: THREE.DoubleSide });
  const rounded = new THREE.Shape(), radius = 0.07;
  rounded.moveTo(-0.5 + radius, -0.5); rounded.lineTo(0.5 - radius, -0.5); rounded.quadraticCurveTo(0.5, -0.5, 0.5, -0.5 + radius);
  rounded.lineTo(0.5, 0.5 - radius); rounded.quadraticCurveTo(0.5, 0.5, 0.5 - radius, 0.5);
  rounded.lineTo(-0.5 + radius, 0.5); rounded.quadraticCurveTo(-0.5, 0.5, -0.5, 0.5 - radius);
  rounded.lineTo(-0.5, -0.5 + radius); rounded.quadraticCurveTo(-0.5, -0.5, -0.5 + radius, -0.5);
  const block = geo(new THREE.ExtrudeGeometry(rounded, { depth: 1, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 1, curveSegments: 1 }));
  block.translate(0, 0, -0.5); block.rotateX(-Math.PI / 2);
  const cube = geo(new THREE.BoxGeometry(1, 1, 1)), rod = geo(new THREE.CylinderGeometry(1, 1, 1, 6)), bead = geo(new THREE.SphereGeometry(1, 6, 4));
  const scroll = geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    V(-0.34, 0.02, 0), V(-0.32, 0.24, 0), V(-0.17, 0.28, 0), V(-0.12, 0.17, 0), V(-0.23, 0.12, 0), V(-0.27, 0.2, 0),
    V(-0.12, 0.35, 0), V(0, 0.48, 0), V(0.12, 0.35, 0), V(0.27, 0.2, 0), V(0.23, 0.12, 0), V(0.12, 0.17, 0), V(0.17, 0.28, 0), V(0.32, 0.24, 0), V(0.34, 0.02, 0),
  ]), 28, 0.013, 4, false));
  const dummy = new THREE.Object3D(), color = new THREE.Color(); let seed = 29043, disposed = false;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  function add(name, geometry, mat, x, y, z, sx = 1, sy = sx, sz = sx, yaw = 0, tint = '#ffffff') {
    if (!batches.has(name)) batches.set(name, { geometry, material: mat, items: [] });
    dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.rotation.set(0, yaw, 0); dummy.updateMatrix();
    batches.get(name).items.push({ matrix: dummy.matrix.clone(), tint });
  }
  function beam(a, b, width = 0.024) {
    if (!batches.has('entry-sculpted-iron-bars')) batches.set('entry-sculpted-iron-bars', { geometry: rod, material: iron, items: [] });
    dummy.position.copy(a).add(b).multiplyScalar(0.5); dummy.scale.set(width, a.distanceTo(b), width); dummy.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); dummy.updateMatrix();
    batches.get('entry-sculpted-iron-bars').items.push({ matrix: dummy.matrix.clone(), tint: '#ffffff' });
  }
  function mark(kind, x, z, radius) { placements.push({ kind, x, z, radius }); }
  const shore = angle => V(Math.cos(angle) * 13.3, 0, LAKE.z + Math.sin(angle) * 16.3);
  for (let i = 0; i < 104; i++) {
    const a = i / 104 * TAU, b = (i + 1) / 104 * TAU, p = shore((a + b) / 2), left = shore(a), right = shore(b);
    const length = left.distanceTo(right), footprint = Math.hypot(length / 2, 0.25);
    if ([p, left, right].some(dockOpening) || !clear(p.x, p.z, footprint)) continue;
    const yaw = Math.atan2(-(right.z - left.z), right.x - left.x);
    add('entry-cut-limestone', block, stone, p.x, 0.06, p.z, length - 0.025, 0.22, 0.42, yaw, i % 3 ? '#c7c5b4' : '#b3b6a9');
    add('entry-cut-limestone', block, stone, p.x, 0.215, p.z, length - 0.012, 0.12, 0.51, yaw, '#d1cdbb');
    mark('shore-capstone', p.x, p.z, footprint);
    beam(V(left.x, 0.28, left.z), V(left.x, 1.1, left.z), 0.031);
    for (const y of [0.5, 1.02]) beam(V(left.x, y, left.z), V(right.x, y, right.z));
    add('entry-iron-acanthus', scroll, iron, p.x, 0.57, p.z, length * 1.02, 0.84, 1, yaw);
    add('entry-patinated-copper', bead, brass, left.x, 1.115, left.z, 0.046, 0.055, 0.046);
  }

  // Pointed leaf pairs make low boxwood sprays; no spherical hedge blobs or alpha cards.
  function leafGeometry(fern = false) {
    const vertices = [];
    for (let shoot = 0; shoot < 4; shoot++) {
      const angle = shoot * 2.4;
      for (let level = 0; level < (fern ? 5 : 3); level++) for (const side of [-1, 1]) {
        const t = (level + 1) / (fern ? 6 : 4), reach = fern ? t * 0.65 : t * 0.25;
        const h = fern ? Math.sin(t * Math.PI * 0.8) * 0.7 : t;
        const a = angle + side * 1.04, length = fern ? (1 - t) * 0.3 : 0.24 - level * 0.025;
        const centre = V(Math.cos(angle) * reach, h, Math.sin(angle) * reach);
        const tip = centre.clone().add(V(Math.cos(a) * length, 0.08, Math.sin(a) * length));
        const across = V(-Math.sin(a), 0.02, Math.cos(a)).multiplyScalar(fern ? 0.038 : 0.06);
        const mid = centre.clone().lerp(tip, 0.5);
        vertices.push(...centre.toArray(), ...mid.clone().add(across).toArray(), ...tip.toArray(), ...centre.toArray(), ...tip.toArray(), ...mid.clone().sub(across).toArray());
      }
    }
    const geometry = geo(new THREE.BufferGeometry()); geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geometry.computeVertexNormals(); return geometry;
  }
  const boxwood = leafGeometry(), fern = leafGeometry(true);
  const flower = geo(new THREE.BufferGeometry()), petals = [];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU, b = a + 0.65;
    petals.push(0, 0, 0, Math.cos(a) * 0.1, 0.025, Math.sin(a) * 0.1, Math.cos(b) * 0.07, 0.08, Math.sin(b) * 0.07);
  }
  flower.setAttribute('position', new THREE.Float32BufferAttribute(petals, 3)); flower.computeVertexNormals();
  const ferns = [];
  for (const x of [-7.5, 7.5]) for (const z of [34, 52]) {
    const radius = Math.hypot(1.125, 1.375);
    if (!clear(x, z, radius)) continue;
    mark('carved-planter', x, z, radius);
    add('entry-cut-limestone', block, stone, x, 0.035, z, 2.12, 0.16, 2.6);
    for (const side of [-1, 1]) {
      add('entry-cut-limestone', block, stone, x + side * 0.96, 0.34, z, 0.17, 0.46, 2.42);
      add('entry-cut-limestone', block, stone, x, 0.34, z + side * 1.18, 1.86, 0.46, 0.17);
      add('entry-cut-limestone', block, stone, x + side * 0.99, 0.625, z, 0.23, 0.12, 2.58, 0, '#d0cbb8');
      add('entry-cut-limestone', block, stone, x, 0.625, z + side * 1.23, 2.03, 0.12, 0.23, 0, '#d0cbb8');
    }
    add('entry-planter-soil', cube, soil, x, 0.548, z, 1.77, 0.025, 2.19);
    for (let row = 0; row < 6; row++) for (let col = 0; col < 4; col++) {
      const px = x - 0.63 + col * 0.42 + (random() - 0.5) * 0.08, pz = z - 0.9 + row * 0.35;
      add('entry-fine-boxwood', boxwood, green, px, 0.56, pz, 0.7, 0.29 + col / 3 * 0.1, 0.7, random() * TAU, ['#34594b', '#3f6350', '#4b6b50'][row % 3]);
    }
    for (let i = 0; i < 8; i++) {
      const px = x - Math.sign(x) * 0.7, pz = z - 0.95 + i * 0.27, yaw = random() * TAU;
      ferns.push({ x: px, y: 0.56, z: pz, yaw }); add('entry-layered-ferns', fern, green, px, 0.56, pz, 0.42, 0.34, 0.42, yaw, '#53755a');
    }
    for (let i = 0; i < 5; i++) {
      const px = x + Math.sign(x) * 0.45, pz = z - 0.7 + i * 0.35;
      add('entry-burgundy-flowers', flower, wine, px, 0.83, pz, 0.8, 0.8, 0.8, random() * TAU);
      add('entry-patinated-copper', bead, brass, px, 0.85, pz, 0.013, 0.013, 0.013);
    }
  }
  // The curb occupies only the margin beyond the five-metre half-width of the path.
  for (const x of [-5.23, 5.23]) for (let z = 31.45; z < 61; z += 0.86) {
    if (!clear(x, z, 0.47)) continue;
    add('entry-cut-limestone', block, stone, x, -0.015, z, 0.21, 0.115, 0.8, 0, '#b8bcad'); mark('path-curb', x, z, 0.47);
  }
  const urn = geo(new THREE.LatheGeometry([
    [0, 0], [0.23, 0], [0.25, 0.1], [0.17, 0.18], [0.13, 0.27], [0.25, 0.37], [0.33, 0.66], [0.29, 0.82],
    [0.35, 0.88], [0.35, 0.94], [0.28, 0.94], [0.27, 0.84], [0.24, 0.71], [0.19, 0.47], [0, 0.46],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 12));
  for (const x of [-7.5, 7.5]) {
    if (!clear(x, 58, 0.4)) continue;
    add('entry-carved-stone-urns', urn, stone, x, -0.06, 58); mark('stone-urn', x, 58, 0.4);
    for (let i = 0; i < 8; i++) add('entry-patinated-copper', bead, brass, x + Math.cos(i / 8 * TAU) * 0.318, 0.62, 58 + Math.sin(i / 8 * TAU) * 0.318, 0.026, 0.06, 0.026);
  }
  for (const [name, { geometry, material: mat, items }] of batches) {
    const mesh = new THREE.InstancedMesh(geometry, mat, items.length); mesh.name = name; mesh.receiveShadow = true;
    items.forEach((item, i) => { mesh.setMatrixAt(i, item.matrix); mesh.setColorAt(i, color.set(item.tint)); }); mesh.computeBoundingSphere(); group.add(mesh);
  }
  if (legacy) legacy.visible = false;
  const fernMesh = group.getObjectByName('entry-layered-ferns'); if (fernMesh) fernMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  function update(time = 0, night = 0) {
    if (disposed || !fernMesh) return;
    const t = Number.isFinite(time) ? time % 6283.185307 : 0;
    ferns.forEach((item, i) => {
      dummy.position.set(item.x, item.y, item.z); dummy.scale.set(0.42, 0.34, 0.42); dummy.rotation.set(0, item.yaw, Math.sin(t * 0.55 + i) * 0.025); dummy.updateMatrix(); fernMesh.setMatrixAt(i, dummy.matrix);
    });
    fernMesh.instanceMatrix.needsUpdate = true; fernMesh.computeBoundingSphere();
  }
  update(0, 0);
  return {
    group, update,
    dispose() {
      if (disposed) return; disposed = true; group.removeFromParent(); if (legacy) legacy.visible = wasVisible;
      group.traverse(object => { if (object.isInstancedMesh) object.dispose(); });
      for (const geometry of geometries) geometry.dispose(); for (const mat of materials) mat.dispose(); batches.clear();
    },
  };
}
