import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createAdventureEffects } from '../src/adventure-effects.js';

function fixture() {
  const scene = new THREE.Scene();
  const effects = createAdventureEffects(scene);
  return { scene, effects, root: scene.getObjectByName('adventure-effects') };
}

const event = (id, element = 'fire', startAt = 10, until = 13) => ({
  id, element, startAt, until,
  position: { x: 2, y: 1.2, z: -3 },
  direction: { x: 0.2, y: 0.1, z: -1 },
});

const slots = root => root.children.filter(object => object.name === 'element-effect');

function snapshot(root) {
  const result = [];
  root.updateMatrixWorld(true);
  root.traverse(object => {
    result.push(...object.matrixWorld.elements);
    if (object.geometry) for (const attribute of Object.values(object.geometry.attributes)) result.push(...attribute.array);
  });
  assert.ok(result.every(Number.isFinite), 'all transforms and particle attributes must remain finite');
  return result;
}

test('all three elements advance from absolute time, handle zero direction and expire', () => {
  const { root, effects } = fixture();
  effects.update(0, 10);
  for (const element of ['fire', 'water', 'lightning']) assert.equal(effects.cast(event(element, element)), true);
  assert.equal(effects.cast({ ...event('zero'), direction: { x: 0, y: 0, z: 0 } }), true);
  effects.update(1 / 60, 10.4);
  const first = snapshot(root);
  assert.equal(slots(root).filter(slot => slot.visible).length, 4);
  effects.update(0.2, 10.8);
  assert.notDeepEqual(snapshot(root), first, 'particles should move');
  effects.update(10, 14);
  assert.ok(slots(root).every(slot => !slot.visible));
  assert.equal(effects.cast(event('late', 'water', 8, 12)), false, 'expired network events must be skipped');
  assert.equal(effects.cast({ ...event('bad'), direction: { x: NaN, y: 0, z: -1 } }), false);
  assert.equal(effects.cast({ ...event('invalid'), element: 'unknown' }), false);
  assert.equal(effects.cast(event('future', 'lightning', 16, 18)), true);
  effects.update(0.1, 15);
  assert.ok(slots(root).every(slot => !slot.visible));
  effects.update(0.1, 16.5);
  assert.equal(slots(root).filter(slot => slot.visible).length, 1);
  snapshot(root);
  effects.dispose();
});

test('cast deduplication and the forty-slot pool bound nodes and reuse geometry buffers', () => {
  const { root, effects } = fixture();
  effects.update(0, 10);
  assert.equal(effects.cast(event('same')), true);
  assert.equal(effects.cast(event('same')), false);
  for (let i = 0; i < 200; i++) effects.cast(event(`burst-${i}`, ['fire', 'water', 'lightning'][i % 3], 10, 20));
  assert.equal(slots(root).length, 40);
  const buffers = slots(root).flatMap(slot => slot.children.map(child => child.geometry.attributes.position.array));
  const materials = new Set(slots(root).flatMap(slot => slot.children.map(child => child.material)));
  assert.ok(materials.size <= 6, 'element-specific point sizes still use a fixed shared material pool');
  effects.update(0.1, 11);
  snapshot(root);
  effects.update(30, 30);
  assert.ok(slots(root).every(slot => !slot.visible));
  for (let i = 0; i < 40; i++) effects.cast(event(`again-${i}`, ['fire', 'water', 'lightning'][i % 3], 30, 32));
  assert.equal(slots(root).length, 40);
  const reused = slots(root).flatMap(slot => slot.children.map(child => child.geometry.attributes.position.array));
  // Beam geometry can switch element; both dynamic buffers must be retained.
  for (let i = 0; i < buffers.length; i++) if (i % 3 !== 0) assert.equal(reused[i], buffers[i]);
  effects.update(0.1, 31);
  snapshot(root);
  effects.dispose();
});

test('independent clients reproduce casts and seven lake fireworks from event IDs and timestamps', () => {
  const a = fixture(), b = fixture();
  const fireworks = { id: 'shared-show', startAt: 100, duration: 18 };
  for (const client of [a, b]) {
    client.effects.update(0, 100);
    for (const element of ['fire', 'water', 'lightning']) client.effects.cast(event(element, element, 100, 118));
  }
  a.effects.update(1 / 60, 105.125, fireworks);
  b.effects.update(3, 105.125, fireworks);
  assert.deepEqual(snapshot(a.root), snapshot(b.root), 'frame rates must not change trajectories');
  const points = a.root.getObjectByName('lake-fireworks');
  assert.deepEqual(points.position.toArray(), [0, 0, 7]);
  assert.equal(points.geometry.attributes.position.count, 7 * 80);
  assert.equal(points.material.blending, THREE.AdditiveBlending);
  const stable = snapshot(a.root);
  a.effects.update(0, 105.125, { ...fireworks, startAt: 105 });
  assert.deepEqual(snapshot(a.root), stable, 'a duplicate event ID cannot restart the show');
  const hues = new Set();
  for (let shell = 0; shell < 7; shell++) {
    a.effects.update(0, 100 + shell * 18 / 8.5 + 1.5);
    const colors = points.geometry.attributes.color.array;
    const offset = shell * 80 * 3;
    const peak = Math.max(colors[offset], colors[offset + 1], colors[offset + 2]);
    hues.add([0, 1, 2].map(i => Math.round(colors[offset + i] / peak * 100)).join(','));
  }
  assert.equal(hues.size, 7, 'the seven explosions should have distinct colors');
  a.effects.update(20, 119, fireworks);
  assert.equal(points.visible, false);
  a.effects.update(0, 119, { id: 'late-show', startAt: 80, duration: 18 });
  assert.equal(points.userData.eventId, 'shared-show', 'late fireworks must be ignored');
  a.effects.dispose(); b.effects.dispose();
});

test('dispose removes the effect subtree and releases each owned resource exactly once', () => {
  const { scene, root, effects } = fixture();
  effects.cast(event('fire')); effects.cast(event('water', 'water')); effects.cast(event('arc', 'lightning'));
  effects.update(0.1, 10.3, { id: 'show', startAt: 10, duration: 18 });
  const resources = new Set();
  root.traverse(object => {
    if (object.geometry) resources.add(object.geometry);
    if (object.material) resources.add(object.material);
    if (object.material?.map) resources.add(object.material.map);
  });
  const textures = [...resources].filter(resource => resource.isTexture);
  assert.equal(textures.length, 1, 'all particles share one glow texture');
  const glow = textures[0].image;
  assert.ok(glow.data instanceof Uint8Array && glow.width === 32 && glow.height === 32);
  assert.equal(glow.data[3], 0, 'point corners are transparent');
  assert.ok(glow.data[(16 * 32 + 16) * 4 + 3] > 240, 'point center is bright');
  const counts = new Map();
  for (const resource of resources) resource.addEventListener('dispose', () => counts.set(resource, (counts.get(resource) || 0) + 1));
  effects.dispose(); effects.dispose();
  assert.equal(scene.getObjectByName('adventure-effects'), undefined);
  assert.ok([...resources].every(resource => counts.get(resource) === 1));
  assert.equal(effects.cast(event('after-dispose')), false);
  effects.update(1, 12);
  assert.equal(scene.children.length, 0);
});
