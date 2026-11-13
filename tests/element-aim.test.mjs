import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createAdventureEffects } from '../src/adventure-effects.js';

const event = overrides => ({ id: 'cast', actionId: 'action', actorId: 'player', element: 'water', position: { x: 0, y: 1, z: 0 }, direction: { x: 0, y: 0, z: -1 }, startAt: 10, until: 12, ...overrides });
const directionOf = group => new THREE.Vector3(0, 0, 1).applyQuaternion(group.quaternion);
const near = (a, b) => assert.ok(a.distanceTo(new THREE.Vector3(b.x, b.y, b.z).normalize()) < 1e-10, `${a.toArray()} does not follow ${JSON.stringify(b)}`);
function fixture() {
  const scene = new THREE.Scene(), effects = createAdventureEffects(scene);
  return { scene, effects, stream: () => scene.getObjectByName('element-effect') };
}

test('sequenced aim turns the live channel without replaying particles, accepts only finite nonzero vectors, and expires on its original clock', () => {
  const { effects, stream } = fixture();
  assert.equal(effects.cast(event()), true); effects.update(.1, 10.5);
  const group = stream(), beam = group.children[0], buffer = group.children[1].geometry.attributes.position;
  const particles = buffer.array.slice(), scale = beam.scale.clone();
  assert.equal(effects.aim({ actionId: 'unknown', direction: { x: 1, y: 0, z: 0 } }), false);
  assert.equal(effects.aim({ actionId: 'action', direction: { x: 1, y: 0, z: 0 }, seq: 2 }), true);
  near(directionOf(group), { x: 1, y: 0, z: 0 });
  effects.update(0, 10.5);
  assert.deepEqual(buffer.array, particles, 'turning changes orientation, not the absolute particle clock or seed');
  assert.deepEqual(beam.scale, scale);
  for (const bad of [{ x: 0, y: 0, z: 0 }, { x: NaN, y: 0, z: 1 }, { x: 1, y: Infinity, z: 0 }]) {
    assert.equal(effects.aim({ actionId: 'action', direction: bad, seq: 3 }), false);
    near(directionOf(group), { x: 1, y: 0, z: 0 });
  }
  assert.equal(effects.aim({ actionId: 'action', direction: { x: 0, y: 1, z: 0 }, seq: 2 }), false, 'duplicate sequence cannot roll aim back');
  assert.equal(effects.aim({ actionId: 'action', direction: { x: 0, y: 1, z: 0 }, seq: 1 }), false);
  assert.equal(effects.aim({ actionId: 'action', direction: { x: 0, y: 1, z: 0 }, seq: -.5 }), false);
  assert.equal(effects.aim({ actionId: 'action', direction: { x: 1e308, y: 1e308, z: 0 }, seq: 3 }), true);
  near(directionOf(group), { x: 1, y: 1, z: 0 });
  effects.update(1, 12);
  assert.equal(group.visible, false);
  assert.equal(effects.aim({ actionId: 'action', direction: { x: 1, y: 0, z: 0 }, seq: 4 }), false);
  effects.dispose();
});

test('camera direction follows a moving palm and an old hit never pulls a turned beam back', () => {
  const { effects, stream } = fixture();
  let palm = { x: 0, y: 1, z: 0 }, direction = { x: 0, y: 0, z: -1 };
  effects.cast(event({ getOrigin: () => palm, getDirection: () => direction }));
  effects.update(.1, 10.5);
  const group = stream(), beam = group.children[0];
  effects.impact({ id: 'old-hit', actionId: 'action', kind: 'hit', element: 'water', startAt: 10.5, position: { x: 0, y: 1, z: -2 } });
  effects.update(0, 10.5); assert.equal(beam.scale.z, 2);
  direction = { x: 1, y: 0, z: 0 }; palm = { x: 2, y: 3, z: 4 };
  effects.update(.1, 10.6);
  near(directionOf(group), direction); assert.deepEqual(group.position.toArray(), [2, 3, 4]);
  assert.equal(beam.scale.z, 6, 'a changed aim invalidates the previous wall hit');
  // A late collision feedback can cap range, but may never rotate the stream.
  effects.impact({ id: 'late-hit', actionId: 'action', kind: 'hit', element: 'water', startAt: 10.6, position: { x: 2, y: 3, z: 2 } });
  effects.update(0, 10.6); near(directionOf(group), direction); assert.equal(beam.scale.z, 2);
  direction = { x: 0, y: 0, z: 0 }; effects.update(.1, 10.7);
  near(directionOf(group), { x: 1, y: 0, z: 0 });
  direction = { x: 0, y: 1, z: 0 }; effects.update(.1, 10.8);
  near(directionOf(group), direction); assert.equal(beam.scale.z, 6);
  effects.dispose();
});

test('cast dedupe, actor cancellation and reset keep aim isolated when pooled slots are reused', () => {
  const { effects, stream } = fixture(); let reads = 0;
  const first = event({ getDirection: () => { reads++; return { x: 1, y: 0, z: 0 }; } });
  effects.cast(first); effects.update(.1, 10.3);
  const group = stream(), geometry = group.children[1].geometry;
  effects.aim({ actionId: 'action', direction: { x: 0, y: 1, z: 0 }, seq: 10 });
  assert.equal(effects.cast(first), false, 'duplicate cast cannot restart its aim sequence or clock');
  assert.equal(effects.aim({ actionId: 'action', direction: { x: 0, y: 0, z: -1 }, seq: 9 }), false);
  effects.cancelActor('player'); effects.update(.1, 10.4);
  assert.equal(group.visible, false); assert.equal(reads, 1, 'cancelled stream releases its callback');
  assert.equal(effects.aim({ actionId: 'action', direction: { x: 0, y: 1, z: 0 } }), false);
  effects.reset(); assert.equal(effects.cast(event()), true);
  effects.update(.1, 10.5);
  assert.equal(stream(), group); assert.equal(group.children[1].geometry, geometry);
  near(directionOf(group), { x: 0, y: 0, z: -1 }); assert.equal(reads, 1);
  assert.equal(effects.aim({ actionId: 'action', direction: { x: 0, y: 1, z: 0 }, seq: 0 }), true, 'reset clears the previous sequence');
  effects.dispose();
  assert.equal(effects.aim({ actionId: 'action', direction: { x: 1, y: 0, z: 0 } }), false);
});
