import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { addFestivalRides } from '../src/festival-rides.js';
import { FESTIVAL_RIDES } from '../src/festival-rules.js';
import { EXPANSION_RIDES, PARK_BOUNDS } from '../src/expansion-rules.js';
import { ALL_TICKET_NPCS, RIDE_DEFS } from '../src/ride-state.js';

function fixture() {
  const root = new THREE.Group(), animated = [], attractions = [];
  const material = new THREE.MeshStandardMaterial();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const mesh = (geometry, mat, x = 0, y = 0, z = 0, parent = root) => {
    const object = new THREE.Mesh(geometry, mat);
    object.position.set(x, y, z); parent.add(object); return object;
  };
  const cylinder = (top, bottom, height, mat, x, y, z, parent, segments = 12) => mesh(new THREE.CylinderGeometry(top, bottom, height, segments), mat, x, y, z, parent);
  addFestivalRides({
    root, animated, V,
    mat: (color, options) => new THREE.MeshStandardMaterial({ color, ...options }),
    glow: color => new THREE.MeshStandardMaterial({ color, emissive: color }),
    materials: new Proxy({}, { get: () => material }),
    box: (width, height, depth, mat, x, y, z, parent) => mesh(new THREE.BoxGeometry(width, height, depth), mat, x, y, z, parent),
    cylinder,
    sphere: (radius, mat, x, y, z, parent) => mesh(new THREE.SphereGeometry(radius, 8, 6), mat, x, y, z, parent),
    beam: (a, b, radius, mat, parent) => {
      const delta = b.clone().sub(a), middle = a.clone().add(b).multiplyScalar(0.5);
      const object = cylinder(radius, radius, delta.length(), mat, ...middle.toArray(), parent);
      object.quaternion.setFromUnitVectors(V(0, 1, 0), delta.normalize()); return object;
    },
    ring: (radius, tube, mat, x, y, z, parent, horizontal) => {
      const object = mesh(new THREE.TorusGeometry(radius, tube, 4, 12), mat, x, y, z, parent);
      if (horizontal) object.rotation.x = -Math.PI / 2;
      return object;
    },
    platform() {}, sign() {}, collider() {},
    attraction(id, name, type, x, z, boarding, seats, getSeatPose, period) {
      attractions.push({ id, name, seats, getSeatPose, period, boarding });
    },
  });
  return { root, animated, attractions };
}

test('eight festival rides share definitions, ticket positions and the larger bounds', () => {
  assert.equal(Object.keys(FESTIVAL_RIDES).length, 8);
  assert.ok(PARK_BOUNDS.minX<=-155&&PARK_BOUNDS.maxX>=155&&PARK_BOUNDS.minZ<=-222&&PARK_BOUNDS.maxZ>=62,'festival grounds stay inside the expanded common bounds');
  for (const [id, definition] of Object.entries(FESTIVAL_RIDES)) {
    assert.equal(EXPANSION_RIDES[id], definition); assert.equal(RIDE_DEFS[id], definition);
    assert.equal(ALL_TICKET_NPCS[id], definition.ticket);
    assert.equal(definition.period, 1);
    assert.equal(definition.boarding.z, definition.position.z + 14);
    assert.equal(definition.ticket.position.x, definition.boarding.x + 3);
    assert.ok(definition.duration >= 24 && definition.seats >= 4);
  }
});

test('every festival seat follows its rendered anchor through a closed independent cycle', () => {
  const { root, animated, attractions } = fixture();
  assert.equal(attractions.length, 8);
  const position = new THREE.Vector3(), quaternion = new THREE.Quaternion();
  const update = (active, time) => {
    for (const ride of animated) ride.update(ride.id === active ? time : 0);
    root.updateMatrixWorld(true);
  };
  update(null, 0);
  const parked = new Map(attractions.map(ride => [ride.id, root.getObjectByName(`ride-seat-${ride.id}-0`).getWorldPosition(new THREE.Vector3())]));
  for (const ride of attractions) {
    const start = Array.from({ length: ride.seats }, (_, index) => ride.getSeatPose(index, 0));
    let maximumTravel = 0;
    for (const time of [0, 0.07, 0.2, 0.37, 0.5, 0.71, 0.86, 1]) {
      update(ride.id, time);
      const positions = [];
      for (let index = 0; index < ride.seats; index++) {
        const pose = ride.getSeatPose(index, time);
        const anchor = root.getObjectByName(`ride-seat-${ride.id}-${index}`);
        assert.ok(anchor, `${ride.id} must have a rendered seat anchor`);
        assert.ok([pose.position, pose.target, pose.up].every(vector => vector.toArray().every(Number.isFinite)));
        assert.ok(anchor.getWorldPosition(position).distanceTo(pose.position) < 1e-7);
        anchor.getWorldQuaternion(quaternion);
        const forward = pose.target.clone().sub(pose.position).normalize();
        assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion).distanceTo(forward) < 1e-7);
        assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion).distanceTo(pose.up) < 1e-7);
        assert.ok(Math.abs(pose.up.length() - 1) < 1e-7);
        assert.ok(Math.abs(forward.dot(pose.up)) < 1e-7);
        assert.ok(positions.every(other => other.distanceTo(pose.position) > 0.5), `${ride.id} seats overlap`);
        positions.push(pose.position);
        maximumTravel = Math.max(maximumTravel, pose.position.distanceTo(start[index].position));
        assert.ok(pose.position.y > 0 && pose.position.y < 33, `${ride.id} passenger outside ride height`);
        assert.ok(pose.position.x >= PARK_BOUNDS.minX && pose.position.x <= PARK_BOUNDS.maxX);
        assert.ok(pose.position.z >= PARK_BOUNDS.minZ && pose.position.z <= PARK_BOUNDS.maxZ);
        if (time === 1) for (const key of ['position', 'target', 'up']) assert.ok(pose[key].distanceTo(start[index][key]) < 1e-7, `${ride.id} must return to its initial pose`);
      }
      for (const idle of attractions.filter(other => other !== ride)) {
        assert.ok(root.getObjectByName(`ride-seat-${idle.id}-0`).getWorldPosition(position).distanceTo(parked.get(idle.id)) < 1e-7);
      }
    }
    assert.ok(maximumTravel > 2, `${ride.id} must move its riders through a meaningful trajectory`);
  }
});
