import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { addEntryGarden } from '../src/entry-garden.js';
import { ALL_TICKET_NPCS } from '../src/ride-state.js';
import { SITES } from '../src/adventure-rules.js';

function fixture(t, surfaces = {}) {
  const root = new THREE.Group(), legacy = new THREE.Group(), cameraOccluders = [new THREE.Object3D()];
  legacy.name = 'legacy-shore-rails'; root.add(legacy);
  const art = addEntryGarden({ root, surfaces, cameraOccluders });
  t.after(() => art.dispose()); return { root, legacy, art, group: art.group, cameraOccluders };
}
const meshes = group => group.children.filter(object => object.isMesh);

test('entry composition stays below fifteen draws and fifty thousand triangles without lights or collision changes', t => {
  const { group, legacy, cameraOccluders } = fixture(t), objects = meshes(group);
  const triangles = objects.reduce((sum, mesh) => sum + (mesh.geometry.index?.count || mesh.geometry.attributes.position.count) / 3 * mesh.count, 0);
  assert.ok(objects.length <= 15); assert.ok(triangles <= 50000, `${triangles} triangles`);
  assert.ok(objects.every(mesh => mesh.isInstancedMesh && !mesh.castShadow));
  for (const name of ['entry-cut-limestone', 'entry-iron-acanthus', 'entry-fine-boxwood', 'entry-layered-ferns', 'entry-burgundy-flowers', 'entry-carved-stone-urns']) assert.ok(group.getObjectByName(name), name);
  assert.equal(legacy.visible, false); assert.equal(cameraOccluders.length, 1);
  let lights = 0; group.traverse(object => { if (object.isLight) lights++; }); assert.equal(lights, 0);
});

test('planters and shore caps preserve NPC clearance, piers, old flowerboxes and the central five-metre road', t => {
  const { group } = fixture(t), positions = [...Object.values(ALL_TICKET_NPCS).map(npc => npc.position), ...Object.values(SITES), { x: 3.8, z: 39 }];
  const planters = group.userData.placements.filter(p => p.kind === 'carved-planter');
  assert.equal(planters.length, 4);
  assert.deepEqual(planters.map(p => [p.x, p.z]), [[-7.5, 34], [-7.5, 52], [7.5, 34], [7.5, 52]]);
  for (const placement of group.userData.placements) {
    for (const npc of positions) assert.ok(Math.hypot(placement.x - npc.x, placement.z - npc.z) >= 3 + placement.radius, `${placement.kind} near ${npc.x},${npc.z}`);
    if (placement.kind === 'shore-capstone') assert.ok(!(placement.z > 17 && Math.abs(placement.x) > 5), 'the two dock openings must remain clear');
    if (placement.kind === 'path-curb') assert.ok(Math.abs(placement.x) - 0.21 * 0.525 > 5, 'road edge cannot enter the central path');
  }
  for (const p of planters) for (const x of [-9, 9]) assert.ok(Math.hypot(p.x - x, p.z - 47) > p.radius + 1.1, 'do not overlap the previous flowerboxes');
  const matrix = new THREE.Matrix4(), p = new THREE.Vector3();
  const bars = group.getObjectByName('entry-sculpted-iron-bars');
  for (let i = 0; i < bars.count; i++) { bars.getMatrixAt(i, matrix); p.setFromMatrixPosition(matrix); assert.ok(!(p.z > 17 && Math.abs(p.x) > 5)); }
});

test('actual flowerbed geometry fits the 2.3 by 2.8 metre footprint and stays below 1.1 metres', t => {
  const { group } = fixture(t), matrix = new THREE.Matrix4(), p = new THREE.Vector3();
  for (const planter of group.userData.placements.filter(p => p.kind === 'carved-planter')) {
    const bounds = new THREE.Box3();
    for (const mesh of meshes(group)) {
      mesh.geometry.computeBoundingBox();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix); p.setFromMatrixPosition(matrix);
        if (Math.abs(p.x - planter.x) <= 1.2 && Math.abs(p.z - planter.z) <= 1.4) bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(matrix));
      }
    }
    const size = bounds.getSize(new THREE.Vector3());
    assert.ok(size.x <= 2.3 && size.z <= 2.8, `${size.x}×${size.z}`); assert.ok(bounds.max.y <= 1.1);
  }
});

test('gentle foliage motion is absolute-time deterministic, finite and bounded in resources', t => {
  const { art, group } = fixture(t), peer = fixture(t), objects = meshes(group), references = objects.map(mesh => mesh.geometry);
  const before = group.getObjectByName('entry-layered-ferns').instanceMatrix.array.slice();
  for (const time of [0.1, 5, 120, 86400, 1794400000, NaN]) {
    art.update(time, 1); group.updateMatrixWorld(true);
    for (const object of objects) { assert.ok(object.matrixWorld.elements.every(Number.isFinite)); assert.ok(object.instanceMatrix.array.every(Number.isFinite)); assert.ok(object.geometry.attributes.position.array.every(Number.isFinite)); }
  }
  art.update(123, 0.5); peer.art.update(123, 0.5);
  assert.notDeepEqual(group.getObjectByName('entry-layered-ferns').instanceMatrix.array, before);
  for (const object of objects) assert.deepEqual(object.instanceMatrix.array, peer.group.getObjectByName(object.name).instanceMatrix.array);
  assert.deepEqual(meshes(group).map(mesh => mesh.geometry), references);
});

test('disposal restores the original shore rail visibility and never disposes caller-owned PBR surfaces', t => {
  const surfaces = Object.fromEntries(['stone', 'iron', 'gold'].map(key => [key, new THREE.MeshStandardMaterial()]));
  const { art, group, legacy } = fixture(t, surfaces), resources = new Set(), counts = new Map();
  for (const mesh of meshes(group)) { resources.add(mesh.geometry); resources.add(mesh.material); }
  for (const resource of resources) { counts.set(resource, 0); resource.addEventListener('dispose', () => counts.set(resource, counts.get(resource) + 1)); }
  assert.equal(group.getObjectByName('entry-cut-limestone').material, surfaces.stone);
  assert.equal(group.getObjectByName('entry-sculpted-iron-bars').material, surfaces.iron);
  art.dispose(); art.dispose(); art.update(1, 1);
  assert.equal(group.parent, null); assert.equal(legacy.visible, true);
  for (const resource of resources) assert.equal(counts.get(resource), Object.values(surfaces).includes(resource) ? 0 : 1);
  for (const mat of Object.values(surfaces)) mat.dispose();
});
