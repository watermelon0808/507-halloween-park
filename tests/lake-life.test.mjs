import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createLakeLife } from '../src/lake-life.js';

test('talking host pauses its route, faces the listener and rejoins smoothly while the other hosts keep moving', () => {
  const scene = new THREE.Scene(), life = createLakeLife(scene);
  life.update(.016, 100, 1);
  const host = life.interactables[0], other = life.interactables[1], held = host.position.clone(), beforeOther = other.position.clone();
  life.setTalking(host.id, held.clone().add(new THREE.Vector3(4, 0, 0)));
  for (let i = 1; i <= 60; i++) life.update(1 / 60, 100 + i / 60, 1);
  assert.ok(Math.hypot(host.position.x - held.x, host.position.z - held.z) < 1e-10);
  assert.ok(Math.abs(host.position.y - held.y) < .031); assert.ok(other.position.distanceTo(beforeOther) > .5);
  assert.ok(Math.abs(host.object.rotation.y - Math.PI / 2) < .02);
  life.setTalking(null); const beforeRelease = host.position.clone(); life.update(.016, 101.016, 1);
  assert.ok(host.position.distanceTo(beforeRelease) < .04, 'release does not teleport to the live route');
  const reference = createLakeLife(new THREE.Scene()); reference.update(.016, 103, 1); life.update(.016, 103, 1);
  assert.ok(host.position.distanceTo(reference.interactables[0].position) < 1e-8);
  reference.dispose(); life.dispose();
});
import { LAKE,SITES,isInLake } from '../src/adventure-rules.js';

function fixture() {
  const scene = new THREE.Scene();
  const life = createLakeLife(scene);
  return { scene, life, root: scene.getObjectByName('star-lake-life') };
}

function snapshot(root) {
  const values = [];
  root.updateMatrixWorld(true);
  root.traverse(object => {
    values.push(...object.matrixWorld.elements);
    if (object.instanceMatrix) values.push(...object.instanceMatrix.array);
  });
  assert.ok(values.every(Number.isFinite), 'lake life transforms must stay finite');
  return values;
}

test('fish and two recognizable sharks stay in the lake at valid underwater depths', () => {
  const { root, life } = fixture();
  const fish = root.getObjectByName('lake-fish-school');
  assert.ok(fish.isInstancedMesh && fish.count === 64);
  const sharks = [0, 1].map(index => root.getObjectByName(`viewing-shark-${index}`));
  assert.ok(sharks.every(shark => shark?.children.length >= 9), 'sharks need bodies, fins, eyes and tails');
  assert.ok(root.getObjectByName('lake-coral-garden').isInstancedMesh);
  assert.ok(root.getObjectByName('lake-seagrass').isInstancedMesh);
  assert.ok(root.getObjectByName('lake-shipwreck'));
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3();
  for (const time of [0, 0.1, 4, 15, 30, 70, 500, 3600, 86400]) {
    life.update(1 / 60, time, 1);
    snapshot(root);
    for (const shark of sharks) {
      assert.ok(isInLake(shark.position.x, shark.position.z, -1), 'shark stays clear of the bank');
      assert.ok(shark.position.y >= -6 && shark.position.y <= -4);
      const bounds = new THREE.Box3().setFromObject(shark);
      assert.ok(bounds.max.y < LAKE.surface && bounds.min.y > LAKE.bottom, 'whole shark remains underwater');
    }
    for (let i = 0; i < fish.count; i++) {
      fish.getMatrixAt(i, matrix); position.setFromMatrixPosition(matrix);
      assert.ok(isInLake(position.x, position.z, -0.4));
      assert.ok(position.y > LAKE.bottom && position.y < LAKE.surface);
    }
  }
  life.dispose();
});

test('three conversation ghosts move in their habitats and fade completely with daylight', () => {
  const { root, life } = fixture();
  const ghosts = root.getObjectByName('night-lake-ghosts');
  assert.equal(life.interactables.length, 3);
  assert.deepEqual(life.interactables.map(ghost => ghost.medium).sort(), ['air', 'land', 'water']);
  const ghostMaterials = new Set();
  ghosts.traverse(object => { if (object.material) ghostMaterials.add(object.material); });
  life.update(0, 2, 0);
  assert.equal(ghosts.visible, false);
  assert.ok(life.interactables.every(ghost => !ghost.active));
  assert.ok([...ghostMaterials].every(material => material.transparent && material.opacity === 0), 'even hats and eyes must fade');
  life.update(0, 2, 1);
  const fullOpacity = [...ghostMaterials].map(material => material.opacity);
  assert.equal(ghosts.visible, true);
  assert.ok(life.interactables.every(ghost => ghost.active));
  assert.ok(fullOpacity.every(opacity => opacity > 0));
  life.update(0, 2, 0.5);
  [...ghostMaterials].forEach((material, index) => assert.ok(Math.abs(material.opacity - fullOpacity[index] / 2) < 1e-12));
  const before = life.interactables.map(ghost => ghost.position.clone());
  for (const time of [6, 20, 60, 120]) {
    life.update(0.1, time, 1);
    for (const ghost of life.interactables) {
      assert.equal(ghost.kind, 'ghost');
      assert.equal(ghost.position, ghost.object.position, 'dialogue must use the actual moving model position');
      assert.ok(ghost.greeting && ghost.lines.length > 0);
      const { x, y, z } = ghost.position;
      if (ghost.medium === 'air') assert.ok(y >= 4 && y <= 10);
      if (ghost.medium === 'water') assert.ok(y >= -6 && y <= -4 && isInLake(x, z, -1));
      if (ghost.medium === 'land') {
        assert.ok(!isInLake(x, z, 0.5), 'shore ghost follows the dry perimeter');
        assert.ok(Object.values(SITES).every(site=>Math.hypot(x-site.x,z-site.z)>=3.5),'shore ghost leaves interaction and fishing areas clear');
      }
    }
    snapshot(root);
  }
  life.interactables.forEach((ghost, index) => assert.ok(ghost.position.distanceTo(before[index]) > 0.1));
  assert.equal(root.getObjectByName('decorative-lake-ghosts').count, 10);
  life.dispose();
});

test('absolute time keeps clients deterministic without growing nodes or replacing buffers', () => {
  const a = fixture(), b = fixture();
  const fish = a.root.getObjectByName('lake-fish-school');
  const originalBuffer = fish.instanceMatrix.array;
  let originalNodes = 0;
  a.root.traverse(() => originalNodes++);
  for (let i = 0; i < 300; i++) a.life.update(1 / 60, i / 60, 0.6);
  a.life.update(1 / 60, 123.25, 0.6);
  b.life.update(15, 123.25, 0.6);
  assert.deepEqual(snapshot(a.root), snapshot(b.root));
  assert.equal(fish.instanceMatrix.array, originalBuffer);
  let finalNodes = 0;
  a.root.traverse(() => finalNodes++);
  assert.equal(finalNodes, originalNodes);
  a.life.dispose(); b.life.dispose();
});

test('disposal releases resources once and preserves an independent lake instance', () => {
  const a = fixture(), b = fixture();
  const resources = new Set();
  a.root.traverse(object => {
    if (object.geometry) resources.add(object.geometry);
    if (object.material) resources.add(object.material);
    if (object.isInstancedMesh) resources.add(object);
  });
  const counts = new Map();
  for (const resource of resources) resource.addEventListener('dispose', () => counts.set(resource, (counts.get(resource) || 0) + 1));
  a.life.dispose(); a.life.dispose();
  assert.equal(a.scene.children.length, 0);
  assert.ok([...resources].every(resource => counts.get(resource) === 1));
  a.life.update(1, 200, 1);
  b.life.update(1, 200, 1);
  assert.equal(b.root.parent, b.scene);
  assert.ok(b.life.interactables.every(ghost => ghost.active));
  snapshot(b.root);
  b.life.dispose();
});
