import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBroomModel } from '../src/broom-model.js';
import { createSkeleton, createNPCs } from '../src/avatar.js';

function meshes(group) {
  const result = [];
  group.traverse(object => { if (object.isMesh) result.push(object); });
  return result;
}

function matrices(group) {
  group.updateMatrixWorld(true);
  const result = [];
  group.traverse(object => result.push(...object.matrixWorld.elements));
  assert.ok(result.every(Number.isFinite));
  return result;
}

function settle(avatar, state, frames = 120, start = 0) {
  for (let frame = 0; frame < frames; frame++) avatar.update(1 / 60, { ...state, time: start + frame / 60 });
}

test('the broom points forward along -Z and uses three shared draw resources', () => {
  const first = createBroomModel(), second = createBroomModel();
  assert.equal(first.name, 'skeleton-broom');
  assert.ok(first.getObjectByName('broom-front-handle').position.z < -1.3);
  const tail = first.getObjectByName('broom-bristle-tail');
  tail.geometry.computeBoundingBox();
  assert.ok(tail.geometry.boundingBox.min.z > 0.7);
  assert.ok(tail.geometry.boundingBox.max.z > 1.6);
  const a = meshes(first), b = meshes(second);
  assert.equal(a.length, 3);
  a.forEach((part, index) => {
    assert.notEqual(part, b[index]);
    assert.equal(part.geometry, b[index].geometry);
    assert.equal(part.material, b[index].material);
  });
});

test('riding bends both knees and places both hands on the shaft during banking and motion', () => {
  const avatar = createSkeleton();
  avatar.group.position.set(-12, 20, 7);
  avatar.group.rotation.y = 1.3;
  for (const bank of [-1, 0, 1, 50, NaN]) for (const moving of [false, true]) {
    settle(avatar, { broom: true, flightMoving: moving, flightBank: bank });
    matrices(avatar.group);
    assert.equal(avatar.group.getObjectByName('skeleton-broom').visible, true);
    for (const side of ['left', 'right']) {
      const shin = avatar.group.getObjectByName(`skeleton-${side}-shin`);
      assert.ok(shin.rotation.x < -0.8, 'knees must remain bent while riding');
      const forearm = avatar.group.getObjectByName(`skeleton-${side}-forearm`);
      const palm = forearm.localToWorld(new THREE.Vector3(0, -0.305, -0.005));
      const grip = avatar.group.getObjectByName(`broom-grip-${side}`).getWorldPosition(new THREE.Vector3());
      assert.ok(palm.distanceTo(grip) < 0.025, `${side} hand must grip the broom`);
    }
    const head = avatar.group.getObjectByName('skeleton-head').getWorldPosition(new THREE.Vector3());
    assert.ok(head.y - 20 > 1.45 && head.y - 20 < 1.8, 'rider eye/head anchor remains near the camera height');
    assert.ok(Math.abs(avatar.group.getObjectByName('skeleton-flight-rig').rotation.z) <= 0.141);
  }
  assert.deepEqual(avatar.group.position.toArray(), [-12, 20, 7]);
  assert.equal(avatar.group.rotation.y, 1.3);
});

test('landing promptly hides the broom and restores idle, walking, running and waving poses', () => {
  for (const state of [{}, { moving: true }, { moving: true, running: true }, { wave: true }]) {
    const rider = createSkeleton(), reference = createSkeleton();
    settle(rider, { broom: true, moving: true, flightMoving: true });
    settle(reference, {});
    settle(rider, state, 20, 2);
    assert.equal(rider.group.getObjectByName('skeleton-broom').visible, false, 'the broom retracts within one third of a second');
    settle(reference, state, 20, 2);
    settle(rider, state, 120, 3);
    settle(reference, state, 120, 3);
    const actual = matrices(rider.group), expected = matrices(reference.group);
    assert.equal(actual.length, expected.length);
    assert.ok(actual.every((value, index) => Math.abs(value - expected[index]) < 1e-7), `pose did not recover for ${JSON.stringify(state)}`);
  }
});

test('a ride seat takes priority over stale broom flags and NPCs keep their normal appearance', () => {
  const rider = createSkeleton(), seated = createSkeleton();
  settle(rider, { broom: true, flightMoving: true, flightBank: 1 });
  const arms = ['left-upper-arm', 'left-forearm', 'right-upper-arm', 'right-forearm'].map(name => rider.group.getObjectByName('skeleton-' + name));
  const before = arms.map(arm => arm.quaternion.clone());
  rider.update(1 / 60, { seated: true, broom: true, flightMoving: true, flightBank: 1, time: 3 });
  seated.update(1 / 60, { seated: true, time: 3 });
  assert.equal(rider.group.getObjectByName('skeleton-broom').visible, false);
  arms.forEach((arm, i) => assert.ok(arm.quaternion.angleTo(before[i]) < .2, 'seat entry releases the actually displayed broom grip without a first-frame snap'));
  for (let i = 1; i <= 30; i++) {
    const prior = arms.map(arm => arm.quaternion.clone());
    rider.update(1 / 60, { seated: true, broom: true, flightMoving: true, flightBank: 1, time: 3 + i / 60 });
    seated.update(1 / 60, { seated: true, time: 3 + i / 60 });
    assert.equal(rider.group.getObjectByName('skeleton-broom').visible, false, 'the seat hides the stale broom immediately throughout entry');
    arms.forEach((arm, j) => assert.ok(arm.quaternion.angleTo(prior[j]) <= 8 / 60 + 1e-7, 'each seat-entry frame respects the angular budget'));
  }
  const actual = matrices(rider.group), expected = matrices(seated.group);
  assert.ok(actual.every((value, index) => Math.abs(value - expected[index]) < 1e-10));
  const scene = new THREE.Scene(), npcs = createNPCs(scene);
  assert.equal(npcs.length, 8);
  assert.ok(npcs.every(npc => !npc.avatar.group.getObjectByName('skeleton-broom').visible));
});

test('twenty riders and replacement avatars reuse resources and removing one frees no shared assets', () => {
  const scene = new THREE.Scene();
  const avatars = Array.from({ length: 20 }, () => createSkeleton());
  avatars.forEach(avatar => scene.add(avatar.group));
  const broomMeshes = avatars.map(avatar => meshes(avatar.group.getObjectByName('skeleton-broom')));
  assert.equal(new Set(broomMeshes.flat().map(mesh => mesh.geometry)).size, 3);
  assert.equal(new Set(broomMeshes.flat().map(mesh => mesh.material)).size, 3);
  const resources = new Set(broomMeshes[0].flatMap(mesh => [mesh.geometry, mesh.material]));
  let released = 0;
  const onDispose = () => released++;
  resources.forEach(resource => resource.addEventListener('dispose', onDispose));
  try {
    avatars[0].dispose(); avatars[0].dispose();
    assert.equal(scene.children.length, 19);
    assert.equal(released, 0);
    const replacement = createSkeleton();
    meshes(replacement.group.getObjectByName('skeleton-broom')).forEach((mesh, index) => {
      assert.equal(mesh.geometry, broomMeshes[0][index].geometry);
      assert.equal(mesh.material, broomMeshes[0][index].material);
    });
    settle(avatars[1], { broom: true, flightMoving: true });
    matrices(avatars[1].group);
  } finally { resources.forEach(resource => resource.removeEventListener('dispose', onDispose)); }
});
