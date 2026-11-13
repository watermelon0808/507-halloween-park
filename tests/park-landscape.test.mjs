import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { addParkLandscape } from '../src/park-landscape.js';
import { ALL_TICKET_NPCS } from '../src/ride-state.js';
import { LAKE, SITES } from '../src/adventure-rules.js';
import { ARCADE_STALLS } from '../src/expansion-rules.js';
import { QUESTS } from '../src/quest-rules.js';

function fixture(t, shared = {}) {
  const root = new THREE.Group(), cameraOccluders = [new THREE.Mesh()];
  const landscape = addParkLandscape({ root, surfaces: shared, cameraOccluders });
  t.after(() => landscape.dispose());
  return { root, group: root.getObjectByName('park-landscape'), landscape, cameraOccluders };
}
function renderObjects(group) {
  const objects = []; group.traverse(object => { if (object.isMesh || object.isPoints || object.isLine) objects.push(object); }); return objects;
}
function finiteTransforms(group) {
  group.updateMatrixWorld(true);
  for (const object of renderObjects(group)) {
    assert.ok(object.matrixWorld.elements.every(Number.isFinite), object.name);
    if (object.instanceMatrix) assert.ok(object.instanceMatrix.array.every(Number.isFinite), object.name);
    const attribute = object.geometry.attributes.position;
    assert.ok(attribute.array.every(Number.isFinite), `${object.name} vertices`);
  }
}

test('landscape remains within a bounded draw budget and contains distinct foreground, shore and background detail', t => {
  const { group } = fixture(t);
  const objects = renderObjects(group);
  const worstDraws = objects.reduce((sum, object) => sum + (object.material.transparent && object.material.side === THREE.DoubleSide && !object.material.forceSinglePass ? 2 : 1), 0);
  assert.ok(worstDraws <= 45, `${worstDraws} draws exceeds the 45 draw envelope`);
  assert.ok(objects.length <= 30, 'ground cover may add at most two instanced draws to the existing 28');
  for (const name of ['distant-crag-mountains', 'mixed-canopy', 'tree-and-log-wood', 'fern-gardens', 'wetland-reed-stems', 'wildflower-petals', 'fluted-lamp-posts', 'fine-festoon-cables', 'wooden-furniture', 'landscape-route-signs', 'storybook-night-ghosts', 'garden-fireflies', 'low-garden-mist']) assert.ok(group.getObjectByName(name), name);
  assert.ok(group.getObjectByName('mixed-canopy').count >= 300);
  assert.ok(group.getObjectByName('wetland-reed-stems').count >= 20);
  assert.ok(objects.every(object => !object.castShadow), 'new props must not multiply shadow passes');
  const lights = []; group.traverse(object => { if (object.isLight) lights.push(object); });
  assert.ok(lights.length <= 3);
  assert.ok(lights.every(light => !light.castShadow && light.distance <= 10));
  finiteTransforms(group);
});

test('low ground cover uses real multi-blade clumps within the 20k triangle allowance', t => {
  const { group } = fixture(t), grass = group.getObjectByName('low-meadow-grass'), leaves = group.getObjectByName('scattered-fallen-leaves');
  assert.ok(grass.isInstancedMesh && grass.count >= 1000 && grass.count <= 2500);
  const triangles = object => (object.geometry.index?.count || object.geometry.attributes.position.count) / 3 * object.count;
  assert.ok(triangles(grass) + triangles(leaves) <= 20000);
  assert.equal(grass.material.transparent, false);
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), scale = new THREE.Vector3(), quaternion = new THREE.Quaternion();
  let foreground = 0;
  for (let i = 0; i < grass.count; i++) {
    grass.getMatrixAt(i, matrix); matrix.decompose(position, quaternion, scale);
    assert.ok(position.y >= -0.08 && scale.y <= 0.5, 'grass is grounded and remains below knee height');
    if (Math.abs(position.x) < 60 && position.z > -70) foreground++;
  }
  assert.ok(foreground >= grass.count * 0.7, 'most detail belongs to the main foreground instead of distant borders');
});

test('decorated ground preserves NPC clearance, lake paths, challenge fields and the east harbour corridor', t => {
  const { group, cameraOccluders } = fixture(t);
  const protectedPositions = [...Object.values(ALL_TICKET_NPCS).map(npc => npc.position), ...ARCADE_STALLS.map(stall => stall.position), ...QUESTS.map(quest => quest.position), ...Object.values(SITES), { x: 3.8, z: 39 }, { x: 4.5, z: -29 }];
  for (const placement of group.userData.placements) {
    const { x, z, radius } = placement;
    assert.ok(Math.abs(x) + radius <= 155 && z - radius >= -222 && z + radius <= 62, placement.kind);
    assert.ok((x / (LAKE.radiusX + 3 + radius)) ** 2 + ((z - LAKE.z) / (LAKE.radiusZ + 3 + radius)) ** 2 >= 1, `${placement.kind} must leave the lake promenade empty`);
    assert.ok(x + radius < 143 || Math.abs(z - 25) >= 13 + radius, 'harbour road must stay open');
    for (const npc of protectedPositions) assert.ok(Math.hypot(x - npc.x, z - npc.z) >= 3 + radius, `${placement.kind} obstructs NPC at ${npc.x},${npc.z}`);
    for (const quest of QUESTS) assert.ok(Math.abs(x - quest.center.x) >= 11 + radius || Math.abs(z - quest.center.z) >= 9.5 + radius, `${placement.kind} enters ${quest.id}`);
  }
  assert.equal(cameraOccluders.length, 1, 'existing camera occlusion lists remain untouched');
});

test('actual mountain bounds stay outside all playable ground and leave the harbour valley unobstructed', t => {
  const { group } = fixture(t);
  const mountains = group.getObjectByName('distant-crag-mountains'), matrix = new THREE.Matrix4();
  mountains.geometry.computeBoundingBox();
  for (let i = 0; i < mountains.count; i++) {
    mountains.getMatrixAt(i, matrix);
    const bounds = mountains.geometry.boundingBox.clone().applyMatrix4(matrix);
    assert.ok(bounds.max.x < -155 || bounds.min.x > 155 || bounds.max.z < -222 || bounds.min.z > 62, `mountain ${i} enters playable ground`);
    if (bounds.max.x > 155) assert.ok(bounds.max.z < 13 || bounds.min.z > 37, `mountain ${i} blocks harbour valley`);
    assert.ok(bounds.max.x < 250, 'no mountain reaches ocean content');
  }
});

test('night details fade out by day and absolute time produces matching finite animation without growth', t => {
  const { group, landscape } = fixture(t), peer = fixture(t);
  const objects = renderObjects(group), geometries = new Set(objects.map(object => object.geometry)), materials = new Set(objects.map(object => object.material));
  landscape.update(10, 0);
  assert.equal(group.getObjectByName('landscape-night-details').visible, false);
  assert.equal(group.getObjectByName('storybook-night-ghosts').material.opacity, 0);
  assert.equal(group.getObjectByName('low-garden-mist').material.opacity, 0);
  landscape.update(15, 0.5);
  assert.equal(group.getObjectByName('landscape-night-details').visible, true);
  assert.equal(group.getObjectByName('storybook-night-ghosts').material.opacity, 0.29);
  const flameBefore = Array.from(group.getObjectByName('campfire-flames').instanceMatrix.array);
  for (const time of [-50, 0, 1, 23, 320, 86400, 1794400000, NaN]) { landscape.update(time, 1); finiteTransforms(group); }
  assert.notDeepEqual(Array.from(group.getObjectByName('campfire-flames').instanceMatrix.array), flameBefore);
  for (let i = 0; i < 200; i++) landscape.update(i / 30, 1);
  landscape.update(12345, 1); peer.landscape.update(12345, 1);
  for (const object of objects) {
    const counterpart = peer.group.getObjectByName(object.name);
    if (object.instanceMatrix) assert.deepEqual(object.instanceMatrix.array, counterpart.instanceMatrix.array, `${object.name} must use absolute time`);
    if (object.isPoints) assert.deepEqual(object.geometry.attributes.position.array, counterpart.geometry.attributes.position.array);
  }
  assert.equal(renderObjects(group).length, objects.length);
  assert.deepEqual(new Set(renderObjects(group).map(object => object.geometry)), geometries);
  assert.deepEqual(new Set(renderObjects(group).map(object => object.material)), materials);
});

test('radial light sprites have clear edges and disposal releases own resources exactly once, preserving caller PBR materials', t => {
  const shared = Object.fromEntries(['stone', 'paving', 'wood', 'roof', 'plaster', 'iron', 'gold', 'grass'].map(key => [key, new THREE.MeshStandardMaterial()]));
  const { group, root, landscape, cameraOccluders } = fixture(t, shared);
  const objects = renderObjects(group), ownGeometry = new Set(objects.map(object => object.geometry));
  const ownMaterials = new Set(objects.map(object => object.material).filter(material => !Object.values(shared).includes(material)));
  const ownTextures = new Set();
  for (const material of ownMaterials) if (material.map) ownTextures.add(material.map);
  const disposalCounts = new Map();
  for (const resource of [...ownGeometry, ...ownMaterials, ...ownTextures, ...Object.values(shared)]) { disposalCounts.set(resource, 0); resource.addEventListener('dispose', () => disposalCounts.set(resource, disposalCounts.get(resource) + 1)); }
  assert.equal(group.getObjectByName('wooden-furniture').material, shared.wood);
  assert.equal(group.getObjectByName('distant-crag-mountains').material, shared.stone);
  assert.equal(group.getObjectByName('iron-furniture').material, shared.iron);
  const texture = group.getObjectByName('garden-fireflies').material.map;
  assert.ok(texture.isDataTexture && texture.image.width === 32);
  assert.equal(texture.image.data[3], 0);
  assert.ok(texture.image.data[(15 * 32 + 15) * 4 + 3] > 200);
  const cloud = group.getObjectByName('low-garden-mist').material;
  assert.equal(cloud.depthWrite, false); assert.equal(cloud.forceSinglePass, true);
  landscape.dispose(); landscape.dispose(); landscape.update(20, 1);
  assert.equal(root.children.includes(group), false);
  assert.equal(cameraOccluders.length, 1);
  for (const resource of [...ownGeometry, ...ownMaterials, ...ownTextures]) assert.equal(disposalCounts.get(resource), 1);
  for (const resource of Object.values(shared)) { assert.equal(disposalCounts.get(resource), 0); resource.dispose(); }
});
