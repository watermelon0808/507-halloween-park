import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSkeleton, createNPCs } from '../src/avatar.js';
import { createWorld } from '../src/world.js';
import { TICKET_NPCS } from '../src/ride-state.js';
import { LAKE, SITES, DIVE_SPAWN, DIVE_EXIT, isInLake } from '../src/adventure-rules.js';
import { ARCADE_STALLS, DISTRICTS, EXPANSION_RIDES, PARK_BOUNDS } from '../src/expansion-rules.js';
import { FESTIVAL_RIDES } from '../src/festival-rules.js';
import { OCEAN, OCEAN_CITY, OCEAN_GATE, OCEAN_SITES, OCEAN_TRANSPORTS, isInOcean } from '../src/ocean-rules.js';

const meshes = group => {
  const result = [];
  group.traverse(object => { if (object.isMesh) result.push(object); });
  return result;
};

function finiteTransforms(group) {
  group.updateMatrixWorld(true);
  group.traverse(object => {
    assert.ok(object.matrixWorld.elements.every(Number.isFinite), `${object.name || object.type}: invalid transform`);
  });
}

function poseSnapshot(group) {
  group.updateMatrixWorld(true);
  return meshes(group).flatMap(object => object.matrixWorld.elements.slice());
}

function worldFixture() {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  // Only the sign painter is stubbed: these tests do not create a renderer.
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      return { width: 0, height: 0, getContext(type) {
        assert.equal(type, '2d');
        return { fillRect() {}, strokeRect() {}, fillText() {} };
      } };
    },
  };
  try {
    const scene = new THREE.Scene();
    return { scene, world: createWorld(scene) };
  } finally {
    if (original) Object.defineProperty(globalThis, 'document', original);
    else delete globalThis.document;
  }
}

test('skeletons share immutable resources while disposing one leaves its peers intact', () => {
  const first = createSkeleton();
  const second = createSkeleton();
  const npc = createSkeleton({ npc: true, accent: 0x73d9cb });
  const a = meshes(first.group), b = meshes(second.group), c = meshes(npc.group);
  assert.notEqual(first.group, second.group);
  assert.ok(a.length > 0);
  assert.equal(a.length, b.length);
  assert.equal(a.length, c.length);
  a.forEach((part, index) => {
    assert.notEqual(part, b[index]);
    assert.equal(part.geometry, b[index].geometry);
    assert.equal(part.geometry, c[index].geometry);
    assert.equal(part.material, b[index].material);
  });
  assert.ok(a.some((part, index) => part.material !== c[index].material), 'accent can distinguish NPCs');
  const scene = new THREE.Scene();
  scene.add(first.group, second.group);
  const shared = new Set(a.flatMap(part => [part.geometry, part.material]));
  let disposed = 0;
  const onDispose = () => { disposed++; };
  shared.forEach(resource => resource.addEventListener('dispose', onDispose));
  try { first.dispose(); }
  finally { shared.forEach(resource => resource.removeEventListener('dispose', onDispose)); }
  assert.equal(first.group.parent, null);
  assert.equal(second.group.parent, scene);
  assert.equal(disposed, 0, 'avatar removal must not free shared resources');
  finiteTransforms(second.group);
});

test('standing skeleton has grounded feet and a human-scale height', () => {
  const avatar = createSkeleton();
  const bounds = new THREE.Box3().setFromObject(avatar.group);
  assert.ok(Math.abs(bounds.min.y) <= 0.02, `feet should meet y=0, got ${bounds.min.y}`);
  const height = bounds.max.y - bounds.min.y;
  assert.ok(height >= 1.7 && height <= 2.1, `unexpected avatar height ${height}`);
  assert.ok(avatar.group.userData.eyeHeight > 1.5 && avatar.group.userData.eyeHeight < bounds.max.y);
});

test('idle, walk, run, sit and wave stay finite and animate without moving the controlled root', () => {
  const avatar = createSkeleton();
  avatar.group.position.set(12, 0, -8);
  avatar.group.rotation.y = 0.7;
  const initial = poseSnapshot(avatar.group);
  let time = 0;
  for (const state of [{}, { moving: true }, { moving: true, running: true }, { seated: true }, { wave: true }]) {
    const before = poseSnapshot(avatar.group);
    for (let frame = 0; frame < 90; frame++) {
      time += 1 / 60;
      avatar.update(1 / 60, { ...state, time });
      finiteTransforms(avatar.group);
    }
    const after = poseSnapshot(avatar.group);
    assert.ok(after.some((value, index) => Math.abs(value - before[index]) > 0.001), `state did not animate: ${JSON.stringify(state)}`);
  }
  for (const dt of [0, -0.01, 0.2, 4]) {
    avatar.update(dt, { moving: true, running: true, time });
    finiteTransforms(avatar.group);
  }
  assert.deepEqual(avatar.group.position.toArray(), [12, 0, -8]);
  assert.equal(avatar.group.rotation.y, 0.7);
  assert.notDeepEqual(poseSnapshot(avatar.group), initial);
});

test('park attaches to the scene and has eighteen rides with accessible entrances', () => {
  const { scene, world } = worldFixture();
  assert.ok(scene.children.length > 0);
  assert.ok(meshes(scene).length > 0);
  assert.ok(world.colliders.length > 0);
  const rides = world.attractions.filter(attraction => attraction.type === 'ride');
  assert.deepEqual(rides.map(ride => ride.id).sort(), ['carousel', 'coaster', 'ferris', 'pirate', ...Object.keys(EXPANSION_RIDES)].sort());
  assert.equal(new Set(world.attractions.map(attraction => attraction.id)).size, world.attractions.length);
  const entrances = [new THREE.Vector3(0, 0, 56), ...world.attractions.filter(attraction => attraction.type !== 'transport').map(attraction => attraction.boarding)];
  for (const entrance of entrances) {
    assert.ok(entrance.toArray().every(Number.isFinite));
    assert.equal(entrance.y, 0);
    assert.ok(!world.colliders.some(collider => entrance.x >= collider.minX && entrance.x <= collider.maxX && entrance.z >= collider.minZ && entrance.z <= collider.maxZ), `entrance blocked at ${entrance.toArray()}`);
  }
  for (const collider of world.colliders) {
    assert.ok(Object.values(collider).every(Number.isFinite));
    assert.ok(collider.minX < collider.maxX && collider.minZ < collider.maxZ);
  }
  finiteTransforms(scene);
});

test('the original ticket sellers match their shared ride entrances without blocking paths', () => {
  const { scene, world } = worldFixture();
  const npcs = createNPCs(scene);
  assert.ok(npcs.length >= 8);
  assert.equal(new Set(npcs.map(npc => npc.id)).size, npcs.length);
  const sellers = npcs.filter(npc => Object.hasOwn(TICKET_NPCS, npc.rideId));
  assert.equal(sellers.length, 4);
  assert.deepEqual(sellers.map(npc => npc.rideId).sort(), Object.keys(TICKET_NPCS).sort());
  for (const npc of sellers) {
    const shared = TICKET_NPCS[npc.rideId];
    const ride = world.attractions.find(attraction => attraction.id === npc.rideId);
    assert.equal(npc.id, shared.id);
    assert.equal(npc.name, shared.name);
    assert.deepEqual(npc.position.toArray(), [shared.position.x, shared.position.y, shared.position.z]);
    assert.deepEqual(npc.avatar.group.position.toArray(), npc.position.toArray());
    assert.equal(npc.avatar.group.rotation.y, Math.PI);
    assert.match(npc.role, /售票员$/);
    assert.ok(npc.position.distanceTo(ride.boarding) < 4, `${npc.id} must be near its boarding gate`);
    assert.ok(!world.colliders.some(collider => npc.position.x >= collider.minX && npc.position.x <= collider.maxX && npc.position.z >= collider.minZ && npc.position.z <= collider.maxZ), `${npc.id} is inside scenery`);
    assert.deepEqual(npc.route, [], 'ticket sellers stay beside their entrance');
    assert.match(npc.lines.join(' '), /按 1.*体验票.*入场/);
    assert.match(npc.lines.join(' '), /运行中.*下一班/);
  }
  for (const npc of npcs) assert.equal(npc.avatar.group.userData.characterType, 'skeleton-soldier');
  const parade = npcs.filter(npc => npc.id.startsWith('parade'));
  assert.equal(parade.length, 2);
  assert.ok(parade.every(npc => npc.rideId === null && npc.route.length === 16));
  for (const npc of parade) {
    assert.ok(!isInLake(npc.position.x, npc.position.z, 0.6));
    for (let i = 0; i < npc.route.length; i++) for (let step = 0; step <= 10; step++) {
      const p = npc.route[i].clone().lerp(npc.route[(i + 1) % npc.route.length], step / 10);
      assert.ok(!isInLake(p.x, p.z, 0.6), `${npc.id} must parade around the lake`);
    }
  }
  assert.match(npcs.find(npc => npc.id === 'usher').lines.join(' '), /门口售票员.*按 E 对话/);
  finiteTransforms(scene);
});

test('the central lake has an open terrain hole, deep floor and accessible waterfront sites', () => {
  const { scene, world } = worldFixture();
  scene.updateMatrixWorld(true);
  const ground = scene.getObjectByName('park-ground-with-lake-hole');
  const bed = scene.getObjectByName('lake-bed');
  const shore = scene.getObjectByName('lake-ring-path');
  const water = scene.getObjectByName('central-lake-water');
  assert.ok(ground && bed && shore && water);
  const ray = new THREE.Raycaster(new THREE.Vector3(LAKE.x, 3, LAKE.z), new THREE.Vector3(0, -1, 0));
  assert.equal(ray.intersectObject(ground).length, 0, 'grass must not cover the water or underwater view');
  assert.equal(ray.intersectObject(shore).length, 0, 'ring roads must not cross the lake');
  const bottomHits = ray.intersectObject(bed);
  assert.ok(bottomHits.length > 0);
  assert.equal(bottomHits[0].point.y, LAKE.bottom);
  ray.ray.origin.set(25, 3, 7);
  assert.ok(ray.intersectObject(ground).length > 0, 'land outside the opening remains present');
  assert.ok(water.material.isShaderMaterial && water.material.transparent && !water.material.depthWrite);
  world.update(1 / 60, 123, 0.8);
  assert.ok(Math.abs(water.material.uniforms.uTime.value - 123 % (20 * Math.PI)) < 1e-10);
  world.update(1 / 60, 1794300000.125, 0.8);
  const epochPhase = water.material.uniforms.uTime.value;
  world.update(1 / 60, 1794300000.141, 0.8);
  assert.ok(Math.abs(water.material.uniforms.uTime.value - epochPhase - 0.016) < 1e-6, 'water animation must retain precision with epoch server times');
  assert.equal(water.material.uniforms.uNight.value, 0.8);
  for (const p of [...Object.values(SITES), DIVE_EXIT]) {
    assert.ok(!isInLake(p.x, p.z), 'surface activity sites must remain on shore');
    assert.ok(!world.colliders.some(c => p.x > c.minX && p.x < c.maxX && p.z > c.minZ && p.z < c.maxZ));
  }
  assert.ok(isInLake(DIVE_SPAWN.x, DIVE_SPAWN.z));
  ray.ray.origin.set(DIVE_SPAWN.x, 2, DIVE_SPAWN.z);
  assert.equal(ray.intersectObject(ground).length, 0, 'the diving spawn must lead into open water');
  assert.equal(world.colliders.some(c => c.minX < 0 && c.maxX > 0 && c.minZ < 7 && c.maxZ > 7), false);
  finiteTransforms(scene);
});

test('the original ride seats have distinct finite moving poses after a long session', () => {
  const { scene, world } = worldFixture();
  for (const ride of world.attractions.filter(attraction => Object.hasOwn(TICKET_NPCS, attraction.id))) {
    assert.ok(ride.seats.length > 0);
    for (const time of [0, 1 / 60, 3, 20, 90, 3600]) {
      world.update(1 / 60, time, time % 2);
      finiteTransforms(scene);
      const positions = [];
      ride.seats.forEach((seat, index) => {
        const pose = ride.getSeatPose(index, time);
        for (const vector of [pose.position, pose.target]) {
          assert.ok(vector?.isVector3 && vector.toArray().every(Number.isFinite), `${ride.id} seat ${index} at ${time}`);
        }
        assert.ok(pose.position.distanceTo(pose.target) > 0.1, 'camera direction must be defined');
        assert.ok(positions.every(position => position.distanceTo(pose.position) > 0.1), 'seats must not overlap');
        positions.push(pose.position.clone());
        const later = ride.getSeatPose(index, time + 3);
        assert.ok(pose.position.distanceTo(later.position) > 0.01, `${ride.id} seat ${index} is stationary`);
      });
    }
  }
});

test('the original ride clocks isolate motion and passenger frames repeat their cycles', () => {
  const { scene, world } = worldFixture();
  const rides = world.attractions.filter(ride => Object.hasOwn(TICKET_NPCS, ride.id));
  const clocks = Object.fromEntries(rides.map(ride => [ride.id, 0]));
  const objects = {
    ferris: Array.from({ length: 8 }, (_, i) => scene.getObjectByName(`ferris-cabin-${i}`)),
    carousel: [scene.getObjectByName('carousel-platform')],
    pirate: [scene.getObjectByName('pirate-swing')],
    coaster: Array.from({ length: 4 }, (_, i) => scene.getObjectByName(`coaster-cart-${i}`)),
  };
  const snapshot = id => objects[id].flatMap(object => {
    assert.ok(object, `${id} rendered ride must exist`);
    return poseSnapshot(object);
  });
  world.update(1 / 60, 100, 0, clocks);
  const initial = Object.fromEntries(rides.map(ride => [ride.id, snapshot(ride.id)]));
  world.update(1 / 60, 900, 0, clocks);
  for (const ride of rides) assert.deepEqual(snapshot(ride.id), initial[ride.id], `${ride.id} must wait while its clock is zero`);
  for (const active of rides) {
    world.update(1 / 60, 1200, 0, { ...clocks, [active.id]: 3.25 });
    for (const ride of rides) {
      const actual = snapshot(ride.id);
      if (ride === active) assert.notDeepEqual(actual, initial[ride.id], `${ride.id} should run`);
      else assert.deepEqual(actual, initial[ride.id], `${ride.id} must ignore another ride's clock`);
    }
    assert.ok(Number.isFinite(active.period) && active.period > 0);
    for (let i = 0; i < active.seats.length; i++) for (const time of [0, 3.25]) {
      const pose = active.getSeatPose(i, time), repeated = active.getSeatPose(i, time + active.period);
      for (const vector of [pose.position, pose.target, pose.up]) {
        assert.ok(vector?.isVector3 && vector.toArray().every(Number.isFinite), `${active.id} seat ${i} has a finite passenger frame`);
      }
      const forward = pose.target.clone().sub(pose.position);
      assert.ok(forward.length() > 0.1);
      assert.ok(Math.abs(pose.up.length() - 1) < 1e-8, 'up must be a unit vector');
      assert.ok(Math.abs(forward.normalize().dot(pose.up)) < 1e-8, 'up must be perpendicular to travel');
      for (const key of ['position', 'target', 'up']) assert.ok(pose[key].distanceTo(repeated[key]) < 1e-6, `${active.id} ${key} must repeat after one period`);
      if (active.id === 'coaster' && time === 3.25) {
        const cart = objects.coaster[i];
        assert.ok(cart.localToWorld(new THREE.Vector3(0, 0.51, -0.1)).distanceTo(pose.position) < 1e-8, 'passenger must sit in the rendered cart');
        assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(cart.quaternion).distanceTo(forward) < 1e-8, 'cart front must match passenger gaze');
      }
    }
  }
});

test('all district gates connect to the park and the expanded ground covers the map', () => {
  const { scene, world } = worldFixture();
  scene.updateMatrixWorld(true);
  const ground = scene.getObjectByName('park-ground-with-lake-hole');
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const checkLand = (x, z) => {
    assert.ok(x >= PARK_BOUNDS.minX && x <= PARK_BOUNDS.maxX && z >= PARK_BOUNDS.minZ && z <= PARK_BOUNDS.maxZ);
    assert.ok(!isInLake(x, z, 0.35), `walkway enters the lake at ${x},${z}`);
    assert.ok(!world.colliders.some(c => x > c.minX - 0.35 && x < c.maxX + 0.35 && z > c.minZ - 0.35 && z < c.maxZ + 0.35), `walkway blocked at ${x},${z}`);
    ray.ray.origin.set(x, 4, z);
    assert.ok(ray.intersectObject(ground).length, `ground missing at ${x},${z}`);
  };
  const approaches = {
    west: [[0, 25]], east: [[0, 25]],
    north: [[0, -29], [16, -29], [16, -52], [0, -52]],
    highland: [[0, -63]],
    ocean: [[104, 38], [108, 25], [172, 25]],
  };
  for (const [id, { entrance }] of Object.entries(DISTRICTS)) {
    const gate = scene.getObjectByName(`district-gate-${id}`);
    assert.deepEqual(gate?.position.toArray(), [entrance.x, entrance.y, entrance.z]);
    const route = [...approaches[id], [entrance.x, entrance.z]];
    for (let i = 1; i < route.length; i++) {
      const [ax, az] = route[i - 1], [bx, bz] = route[i];
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az));
      for (let j = 0; j <= steps; j++) checkLand(ax + (bx - ax) * j / steps, az + (bz - az) * j / steps);
    }
  }
  for (const x of [PARK_BOUNDS.minX, PARK_BOUNDS.maxX]) for (const z of [PARK_BOUNDS.minZ, PARK_BOUNDS.maxZ]) checkLand(x, z);
  for (const stall of ARCADE_STALLS) {
    assert.ok(scene.getObjectByName(`arcade-stall-${stall.id}`));
    checkLand(stall.position.x, stall.position.z);
  }
  for (const [id, def] of Object.entries(EXPANSION_RIDES)) {
    assert.ok(scene.getObjectByName(`ticket-sign-${id}`));
    checkLand(def.boarding.x, def.boarding.z);
    checkLand(def.ticket.position.x, def.ticket.position.z);
  }
});

test('ocean terrain stays open below the surface and the coastal road reaches both dock branches', () => {
  const { scene, world } = worldFixture();
  world.update(1 / 60, 1794300100.125, 0.7);
  scene.updateMatrixWorld(true);
  const ground = scene.getObjectByName('park-ground-with-lake-hole');
  const coast = scene.getObjectByName('ocean-coast-ground');
  const bed = scene.getObjectByName('ocean-seabed');
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  for (const p of [OCEAN, OCEAN_SITES.diveSpawn, OCEAN_SITES.gateWet]) {
    assert.ok(isInOcean(p.x, p.z));
    ray.ray.origin.set(p.x, 5, p.z);
    assert.equal(ray.intersectObject(ground).length, 0, 'park grass must leave the entire ocean open');
    assert.equal(ray.intersectObject(coast).length, 0, 'coastal terrain must leave the entire ocean open');
    assert.ok(Math.abs(ray.intersectObject(bed)[0].point.y - OCEAN.bottom) < 1e-7);
  }
  const walkable = [ground, coast, scene.getObjectByName('ocean-harbor-plaza'), scene.getObjectByName('ocean-harbor-pier'), scene.getObjectByName('ocean-diving-pier')];
  const route = [[108, 25], [172, 25], [292, 42], [312, 42], [312, 50]];
  for (let i = 1; i < route.length; i++) {
    const [ax, az] = route[i - 1], [bx, bz] = route[i];
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az));
    for (let j = 0; j <= steps; j++) {
      const x = ax + (bx - ax) * j / steps, z = az + (bz - az) * j / steps;
      assert.ok(!world.colliders.some(c => 0 < (c.maxY ?? 9) && 1.8 > (c.minY ?? 0) && x > c.minX - 0.35 && x < c.maxX + 0.35 && z > c.minZ - 0.35 && z < c.maxZ + 0.35), `harbor approach blocked at ${x},${z}`);
      ray.ray.origin.set(x, 4, z);
      assert.ok(ray.intersectObjects(walkable).length > 0, `harbor walkway missing at ${x},${z}`);
    }
  }
  const water = scene.getObjectByName('ocean-water-surface');
  assert.ok(water.material.isShaderMaterial && water.material.transparent && !water.material.depthWrite);
  assert.ok(water.material.uniforms.uTime.value < 20 * Math.PI, 'epoch seconds must retain wave precision');
  finiteTransforms(scene);
});

test('the ocean dome has a real west opening and the stone temple has a walkable entrance and hall', () => {
  const { scene, world } = worldFixture();
  scene.updateMatrixWorld(true);
  const dome = scene.getObjectByName('ocean-city-glass-dome');
  assert.ok(dome && world.cameraOccluders.includes(dome));
  assert.equal(dome.material.side, THREE.DoubleSide);
  const gateRay = new THREE.Raycaster(new THREE.Vector3(449, -39.5, OCEAN_GATE.z), new THREE.Vector3(1, 0, 0), 0, 24);
  assert.equal(gateRay.intersectObject(dome).length, 0, 'glass must not cover the airlock doorway');
  gateRay.ray.origin.z += 12;
  assert.ok(gateRay.intersectObject(dome).length > 0, 'the adjoining dome wall remains present');
  const blockedAtFloor = p => world.colliders.some(c => p.y < (c.maxY ?? 9) && p.y + 1.8 > (c.minY ?? 0) && p.x > c.minX - 0.35 && p.x < c.maxX + 0.35 && p.z > c.minZ - 0.35 && p.z < c.maxZ + 0.35);
  const floor = scene.getObjectByName('ocean-city-floor');
  const down = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const landings = [OCEAN_SITES.gateDry, OCEAN_SITES.returnDock, ...Object.values(OCEAN_TRANSPORTS).flatMap(d => [d.boarding, d.destination, d.ticket.position]).filter(p => p.y < -10), { x: 478, y: -42, z: -20 }];
  for (const p of landings) {
    assert.ok(!blockedAtFloor(p), `ocean passenger or NPC landing blocked at ${JSON.stringify(p)}`);
    down.ray.origin.set(p.x, OCEAN_CITY.floor + 2, p.z);
    const hits = down.intersectObject(floor);
    assert.ok(hits.length > 0 && Math.abs(hits[0].point.y - OCEAN_CITY.floor) < 1e-7, 'city landings share the declared floor');
  }
  for (let z = OCEAN_CITY.z; z >= OCEAN_CITY.z - 21; z -= 0.5) {
    assert.ok(!blockedAtFloor({ x: OCEAN_CITY.x, y: OCEAN_CITY.floor, z }), `temple entrance blocked at ${z}`);
  }
  const templeWall = scene.getObjectByName('ocean-temple-side-1');
  assert.ok(templeWall && world.cameraOccluders.includes(templeWall));
  assert.ok(blockedAtFloor({ x: OCEAN_CITY.x + 12.6, y: OCEAN_CITY.floor, z: OCEAN_CITY.z - 21 }));
  assert.ok(!blockedAtFloor({ x: OCEAN_CITY.x + 12.6, y: 0, z: OCEAN_CITY.z - 21 }), 'underwater buildings must not block the surface above them');
  assert.ok(world.colliders.filter(c => c.maxY < 0).every(c => Number.isFinite(c.minY) && c.minY < c.maxY));
  assert.equal(world.attractions.filter(a => a.type === 'ride').length, 18);
  assert.equal(world.attractions.filter(a => a.type === 'transport').length, 2);
});

test('highland roads reach every boarding gate and world challenge without crossing a ride', () => {
  const { scene, world } = worldFixture();
  scene.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const ground = scene.getObjectByName('park-ground-with-lake-hole');
  function clearRoute(points) {
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1], [bx, bz] = points[i];
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az));
      for (let j = 0; j <= steps; j++) {
        const x = ax + (bx - ax) * j / steps, z = az + (bz - az) * j / steps;
        assert.ok(!world.colliders.some(c => x > c.minX - 0.35 && x < c.maxX + 0.35 && z > c.minZ - 0.35 && z < c.maxZ + 0.35), `highland route blocked at ${x},${z}`);
        ray.ray.origin.set(x, 4, z);
        assert.ok(ray.intersectObject(ground).length > 0, `highland terrain missing at ${x},${z}`);
      }
    }
  }
  for (const [id, def] of Object.entries(FESTIVAL_RIDES)) {
    const cross = def.position.z > -170 ? -124 : -174;
    assert.ok(scene.getObjectByName(`festival-road-boarding-${id}`));
    clearRoute([[0, -116], [0, cross], [def.boarding.x, cross], [def.boarding.x, def.boarding.z]]);
  }
  for (const radius of [0.35, 1.05]) for (let z = -62; z >= -124; z--) {
    assert.ok(!world.colliders.some(c => 0 > c.minX - radius && 0 < c.maxX + radius && z > c.minZ - radius && z < c.maxZ + radius), `north corridor blocked for radius ${radius} at 0,${z}`);
  }
  for (const side of [-1, 1]) for (const z of [-125, -153, -183]) {
    clearRoute([[0, -124], [side * 112, -124], [side * 112, z + 11.5], [side * 133, z + 11.5]]);
  }
  clearRoute([[0, -116], [0, -204]]);
  const centralRoad = scene.getObjectByName('festival-road-central');
  assert.ok(new THREE.Box3().setFromObject(centralRoad).min.z > -206, 'the central road stops before the maze greeter');
  const flowers = scene.getObjectByName('festival-flower-stems');
  assert.ok(flowers?.isInstancedMesh && flowers.count > 700, 'landscaping should be batched into a shared flower mesh');
  world.update(1 / 60, 1794300000.25, 1);
  finiteTransforms(scene);
  const mist = scene.getObjectByName('festival-mist-bank');
  assert.ok(mist?.material.isShaderMaterial);
  assert.ok(mist.material.uniforms.uTime.value >= 0 && mist.material.uniforms.uTime.value < Math.PI * 50);
  assert.equal(mist.material.uniforms.uNight.value, 1);
});

test('each expanded ride moves its rendered seats through one complete, synchronized cycle', () => {
  const { scene, world } = worldFixture();
  const ids = Object.keys(EXPANSION_RIDES);
  const stopped = Object.fromEntries(ids.map(id => [id, 0]));
  const q = new THREE.Quaternion(), p = new THREE.Vector3();
  world.update(1 / 60, 10, 0, stopped);
  const rides = new Map(world.attractions.filter(ride => ids.includes(ride.id)).map(ride => [ride.id, ride]));
  const parked = new Map(ids.map(id => [id, scene.getObjectByName(`ride-seat-${id}-0`).getWorldPosition(new THREE.Vector3())]));
  for (const id of ids) {
    const def = EXPANSION_RIDES[id], ride = rides.get(id);
    assert.equal(ride.name, def.name);
    assert.equal(ride.seats.length, def.seats);
    assert.equal(ride.period, 1);
    assert.deepEqual(ride.position.toArray(), [def.position.x, def.position.y, def.position.z]);
    assert.deepEqual(ride.boarding.toArray(), [def.boarding.x, def.boarding.y, def.boarding.z]);
    const start = ride.seats.map((_, i) => ride.getSeatPose(i, 0));
    let moved = false;
    for (const time of [0, 0.14, 0.31, 0.57, 0.75, 0.91, 1]) {
      world.update(1 / 60, 102.47, 0, { ...stopped, [id]: time });
      finiteTransforms(scene);
      const positions = [];
      for (let i = 0; i < ride.seats.length; i++) {
        const pose = ride.getSeatPose(i, time);
        assert.ok([pose.position, pose.target, pose.up].every(v => v.toArray().every(Number.isFinite)));
        assert.ok(positions.every(other => pose.position.distanceTo(other) > 0.1), `${id} seats overlap`);
        positions.push(pose.position);
        const node = scene.getObjectByName(`ride-seat-${id}-${i}`);
        assert.ok(node.getWorldPosition(p).distanceTo(pose.position) < 1e-7, `${id} seat ${i} is detached from its vehicle`);
        node.getWorldQuaternion(q);
        const forward = pose.target.clone().sub(pose.position).normalize();
        assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(q).distanceTo(forward) < 1e-7, `${id} seat faces away from its vehicle`);
        assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(q).distanceTo(pose.up) < 1e-7, `${id} seat up must follow its vehicle`);
        if (pose.position.distanceTo(start[i].position) > 0.05) moved = true;
        if (time === 1) for (const key of ['position', 'target', 'up']) {
          assert.ok(pose[key].distanceTo(start[i][key]) < 1e-7, `${id} failed to return to its boarding pose`);
        }
      }
      for (const idle of ids.filter(other => other !== id)) {
        const node = scene.getObjectByName(`ride-seat-${idle}-0`);
        assert.ok(node.getWorldPosition(p).distanceTo(parked.get(idle)) < 1e-7, `${idle} moved on the ${id} clock`);
      }
    }
    assert.ok(moved, `${id} must have moving seats`);
  }
});
