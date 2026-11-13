import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { addOceanSubmarines } from '../src/ocean-submarine.js';
import { OCEAN_TRANSPORTS, getOceanSubPose } from '../src/ocean-rules.js';

function fixture() {
  const root = new THREE.Group(), animated = [], attractions = [];
  const transports = addOceanSubmarines({
    root, animated,
    mat: (color, options) => new THREE.MeshStandardMaterial({ color, ...options }),
    attraction(id, name, type, x, z, boarding, seats, getSeatPose, period) {
      const ride = { id, name, type, position: new THREE.Vector3(x, 0, z), boarding: new THREE.Vector3(...boarding), seats, getSeatPose, period };
      attractions.push(ride); return ride;
    },
  });
  return { root, animated, attractions, transports };
}

function finite(root) {
  root.updateMatrixWorld(true);
  root.traverse(object => assert.ok(object.matrixWorld.elements.every(Number.isFinite), `${object.name} matrix`));
}

test('two independent eight-seat transports register the shared boarding definitions', () => {
  const { root, attractions, animated, transports } = fixture();
  assert.equal(attractions.length, 2); assert.equal(animated.length, 2);
  assert.deepEqual(attractions.map(ride => ride.id).sort(), ['oceanBack', 'oceanOut']);
  for (const ride of attractions) {
    const definition = OCEAN_TRANSPORTS[ride.id], initial = getOceanSubPose(0, definition.direction).position;
    assert.equal(ride.type, 'transport'); assert.equal(ride.transport, true);
    assert.equal(ride.seats, 8); assert.equal(ride.period, 1); assert.equal(definition.duration, 42);
    assert.deepEqual(ride.boarding.toArray(), Object.values(definition.boarding));
    assert.deepEqual(ride.position.toArray(), [initial.x, initial.y, initial.z]);
    assert.equal(ride.destination, definition.destination);
    assert.equal(transports.find(transport => transport.id === ride.id).seats.length, 8);
    for (let i = 0; i < 8; i++) assert.ok(root.getObjectByName(`ride-seat-${ride.id}-${i}`));
  }
  finite(root);
});

test('all rendered seats follow their exact pure seat poses during diving, arrival and return', () => {
  const { root, animated, attractions } = fixture();
  const p = new THREE.Vector3(), q = new THREE.Quaternion();
  const idleStarts = new Map(attractions.map(ride => [ride.id, root.getObjectByName(`ride-seat-${ride.id}-0`).getWorldPosition(new THREE.Vector3())]));
  for (const active of attractions) for (const progress of [0, 0.08, 0.22, 0.43, 0.68, 0.86, 1]) {
    animated.forEach(transport => transport.update(transport.id === active.id ? progress : 0));
    finite(root);
    const positions = [];
    for (let index = 0; index < 8; index++) {
      const pose = active.getSeatPose(index, progress), seat = root.getObjectByName(`ride-seat-${active.id}-${index}`);
      assert.ok([pose.position, pose.target, pose.up].every(vector => vector.toArray().every(Number.isFinite)));
      assert.ok(seat.getWorldPosition(p).distanceTo(pose.position) < 1e-8);
      seat.getWorldQuaternion(q);
      const forward = pose.target.clone().sub(pose.position).normalize();
      assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(q).distanceTo(forward) < 1e-8);
      assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(q).distanceTo(pose.up) < 1e-8);
      assert.ok(Math.abs(pose.up.length() - 1) < 1e-9);
      assert.ok(Math.abs(forward.dot(pose.up)) < 1e-9);
      assert.ok(positions.every(other => other.distanceTo(pose.position) > 1), 'passengers must have distinct seats');
      positions.push(pose.position);
    }
    const idle = attractions.find(ride => ride.id !== active.id);
    assert.ok(root.getObjectByName(`ride-seat-${idle.id}-0`).getWorldPosition(p).distanceTo(idleStarts.get(idle.id)) < 1e-8);
  }
});

test('transport queries are pure and reach a different endpoint rather than looping', () => {
  const { root, transports } = fixture();
  for (const transport of transports) {
    transport.update(0.25);
    const before = transport.group.position.clone(), rotation = transport.group.quaternion.clone();
    transport.getSeatPose(4, 0.9);
    assert.ok(transport.group.position.equals(before)); assert.ok(transport.group.quaternion.equals(rotation));
    const start = transport.getSeatPose(0, 0), end = transport.getSeatPose(0, 1);
    assert.ok(start.position.distanceTo(end.position) > 140, 'one-way trip must not return to its start');
    assert.ok(transport.getSeatPose(0, -10).position.distanceTo(start.position) < 1e-10);
    assert.ok(transport.getSeatPose(0, 10).position.distanceTo(end.position) < 1e-10);
    assert.throws(() => transport.getSeatPose(8, 0), RangeError);
  }
  const out = transports.find(transport => transport.id === 'oceanOut'), back = transports.find(transport => transport.id === 'oceanBack');
  for (const progress of [0, 0.3, 0.7, 1]) {
    out.update(progress); back.update(1 - progress);
    assert.ok(Math.abs(out.group.position.x - back.group.position.x) < 1e-9, 'both lanes share the same longitudinal progress');
    assert.ok(Math.abs(out.group.position.y - back.group.position.y) < 1e-9, 'both lanes share the same dive depth');
    assert.ok(Math.abs(back.group.position.z - out.group.position.z - 5.2) < 1e-9, 'opposite directions stay 5.2 metres apart');
  }
  const brass = out.group.getObjectByName('submarine-brass-oceanOut').geometry;
  brass.computeBoundingBox();
  const width = brass.boundingBox.max.x - brass.boundingBox.min.x;
  for (let index = 0; index <= 200; index++) {
    const pose = getOceanSubPose(index / 200, 'out');
    const dx = pose.target.x - pose.position.x, dz = pose.target.z - pose.position.z;
    const perpendicularGap = 5.2 * Math.abs(dx) / Math.hypot(dx, dz);
    assert.ok(perpendicularGap > width + 0.1, 'opposite lanes must leave clearance around both sets of fins, including bends');
  }
  finite(root);
});

test('each seated passenger has an unobstructed outward eye-level view through a transparent canopy', () => {
  const { root, transports } = fixture();
  const raycaster = new THREE.Raycaster();
  for (const transport of transports) {
    transport.update(0.42); finite(root);
    const opaque = transport.group.children.filter(object => object.isMesh && !object.material.transparent);
    for (let index = 0; index < 8; index++) {
      const pose = transport.getSeatPose(index, 0.42);
      const eye = pose.position.clone().addScaledVector(pose.up, 0.66);
      const direction = pose.target.clone().sub(pose.position).normalize();
      raycaster.set(eye, direction); raycaster.near = 0.03; raycaster.far = 10;
      assert.equal(raycaster.intersectObjects(opaque, false).length, 0, `${transport.id} seat ${index} window is obstructed`);
      const camera = eye.clone().addScaledVector(direction, -6).addScaledVector(pose.up, 1.4);
      transport.group.worldToLocal(camera);
      assert.ok(Math.abs(camera.x) > 5, 'default third-person camera stays outside the side of the cabin');
    }
    const canopy = root.getObjectByName(`submarine-canopy-${transport.id}`);
    assert.ok(canopy.material.transparent && canopy.material.opacity < 0.1);
    assert.equal(canopy.material.depthWrite, false); assert.equal(canopy.material.forceSinglePass, true);
  }
});

test('both submarines share their six mesh geometries, materials and procedural stone texture', () => {
  const { transports } = fixture();
  const a = transports[0].group.children.filter(object => object.isMesh), b = transports[1].group.children.filter(object => object.isMesh);
  assert.equal(a.length, 6); assert.equal(b.length, 6);
  a.forEach((mesh, index) => {
    assert.equal(mesh.geometry, b[index].geometry);
    assert.equal(mesh.material, b[index].material);
  });
  const texture = a[0].material.map;
  assert.ok(texture.isDataTexture && texture.image.data instanceof Uint8Array);
  assert.equal(texture.image.width, 32); assert.equal(texture.image.height, 32);
  const lights = a.find(mesh => mesh.name.startsWith('submarine-lights'));
  assert.equal(lights.material.emissiveIntensity, 1.2);
  for (const progress of [0, 0.3, 0.8, 1]) transports.forEach(transport => transport.update(progress));
  assert.equal(lights.material.emissiveIntensity, 1.2, 'navigation lights keep their own day/night material');
});
