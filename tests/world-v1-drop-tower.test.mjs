import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {getRideSeatPose, getWorldSurface, resolveWorldStep} from '../src/world-v1/game-rules.js';
import {createRideCamera} from '../src/world-v1/ride-camera.js';
import {dropMotion} from '../src/ride-motion.js';

const folder = new URL('../assets/world-v1/rides/', import.meta.url);
const pack = JSON.parse(readFileSync(new URL('drop.layout.json', folder), 'utf8'));
const ride = pack.rides.drop;
const glb = readFileSync(new URL('drop.glb', folder));
const jsonLength = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.toString('utf8', 20, 20 + jsonLength));
const value = (accessor, frame, component = 0) => {
  const {bufferView, byteOffset = 0, type} = gltf.accessors[accessor];
  const view = gltf.bufferViews[bufferView];
  const width = type === 'VEC3' ? 3 : 1;
  return glb.readFloatLE(28 + jsonLength + (view.byteOffset ?? 0) + byteOffset + (frame * width + component) * 4);
};

test('main park drop tower is a verified standalone Blender ride asset', () => {
  assert.equal(glb.length, pack.asset.bytes);
  assert.equal(createHash('sha256').update(glb).digest('hex'), pack.asset.sha256);
  assert.deepEqual(gunzipSync(readFileSync(new URL('drop.glb.gz', folder))), glb);
  assert.ok(gltf.meshes.length <= 12, 'tower geometry stays material-batched');
  assert.equal(gltf.images.length, 3);
  assert.ok(gltf.materials.some(m => m.normalTexture && m.pbrMetallicRoughness.baseColorTexture && m.pbrMetallicRoughness.metallicRoughnessTexture));
  assert.ok(gltf.materials.some(m => m.emissiveFactor?.some(value => value > 0)));
  assert.ok(readFileSync(new URL('drop.layout.json', folder)).length < 25000, 'the common seat track must stay compact');
});

test('three distinct drops share their actual animation track with the eight passengers', () => {
  const [clip] = gltf.animations;
  const [channel] = clip.channels;
  const {input, output} = clip.samplers[channel.sampler];
  const count = gltf.accessors[input].count;
  const bottom = value(output, 0, 1);
  assert.equal(ride.duration, 30);
  assert.equal(count, 721);
  assert.equal(value(input, count - 1), ride.duration);
  assert.match(gltf.nodes[channel.target.node].name, /drop-carriage/);
  const displacement = (t, seat) => getRideSeatPose(ride, seat, t).eye.y - getRideSeatPose(ride, seat, 0).eye.y;
  const peak = new Map();
  let brakeSamples = 0;
  for (let frame = 0; frame < count; frame++) {
    const t = value(input, frame);
    const p = t / ride.duration;
    const result = dropMotion(p * p * (3 - 2 * p));
    if (result.stage === 'brake') brakeSamples++;
    peak.set(result.cycle, Math.max(peak.get(result.cycle) ?? 0, result.height - .86));
    const expected = value(output, frame, 1) - bottom;
    for (const seat of ride.seats) assert.ok(Math.abs(displacement(t, seat.index) - expected) < .00008);
  }
  assert.ok(brakeSamples > 20);
  assert.deepEqual([...peak.values()].map(value => value.toFixed(1)), ['24.4', '12.2', '24.4']);
  assert.ok(Math.abs(displacement(ride.duration - .08, 2)) < .0001);
});

test('the front arrival and all eight authored boarding paths clear the tower and railings', () => {
  const {boarding} = ride;
  const physics = {walkSurfaces: ride.walkSurfaces, colliders: ride.staticColliders};
  assert.ok(Math.abs(getWorldSurface(boarding.entrance, physics).height - boarding.entrance.y) < .15);
  for (const index of boarding.boardableSeatIndices) {
    const route = boarding.paths[index];
    for (const path of [route, boarding.exitPaths[index]]) {
      for (let i = 1; i < path.length; i++) {
        const hit = resolveWorldStep(path[i - 1], path[i], physics);
        assert.equal(hit.blocked, false, `seat ${index} segment ${i}: ${hit.reason}`);
      }
    }
    const seat = ride.seats[index].samples[0];
    const radialX = seat.position.x - ride.position.x;
    const radialZ = seat.position.z - ride.position.z;
    assert.ok(seat.forward.x * radialX + seat.forward.z * radialZ >= 3.3, 'every seat looks outwards');
  }
});

test('drop tower opens onboard view once and keeps its third-person arm outside the shaft', () => {
  const seat = getRideSeatPose(ride, 2, 8);
  const camera = createRideCamera(), state = {id: 'drop', seatIndex: 2, startAt: 100};
  assert.equal(camera.update(state, seat, .016).autoFirstPerson, true);
  camera.manualView(state);
  assert.equal(camera.update(state, seat, .016).autoFirstPerson, false);
  const origin = new Vector3(seat.eye.x - ride.position.x, 0, seat.eye.z - ride.position.z);
  const arm = camera.chaseDirection(new Vector3()).multiplyScalar(-1).setY(0).normalize();
  const closest = origin.clone().addScaledVector(arm, -origin.dot(arm));
  assert.ok(closest.length() > 2.65);
});
