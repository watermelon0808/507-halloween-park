import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRelicWorld } from '../src/relic-world.js';
import {
  RELIC, RELIC_CLUES, RELIC_RUNES, RELIC_RUNE_SEQUENCE, RELIC_PADS, RELIC_GATES,
  RELIC_OBSTACLES, RELIC_BEAMS, RELIC_GUARD, getClosedRelicGates, getRelicBeamState,
} from '../src/relic-rules.js';

function resources(root) {
  const geometry = new Set(), material = new Set(), texture = new Set(); let nodes = 0;
  root.traverse(object => {
    nodes++;
    if (object.geometry) geometry.add(object.geometry);
    for (const item of [object.material ?? []].flat()) {
      material.add(item);
      for (const value of Object.values(item)) if (value?.isTexture) texture.add(value);
    }
  });
  return { geometry, material, texture, nodes };
}

function finite(root) {
  root.updateMatrixWorld(true);
  root.traverse(object => {
    assert.ok(object.matrixWorld.elements.every(Number.isFinite), `${object.name}: transform`);
    if (object.isInstancedMesh) assert.ok(object.instanceMatrix.array.every(Number.isFinite), `${object.name}: instances`);
    if (object.geometry?.attributes.position) assert.ok(object.geometry.attributes.position.array.every(Number.isFinite), `${object.name}: vertices`);
  });
}

test('relic floors, wet depth, shared pillars and phase gates match the movement layout', () => {
  const scene = new THREE.Scene(), world = createRelicWorld(scene);
  try {
    assert.equal(world.root.visible, false);
    assert.equal(world.root.parent, scene);
    const floor = world.root.getObjectByName('relic-floor-tiles');
    world.root.updateMatrixWorld(true);
    for (const point of [RELIC.spawn, ...RELIC_CLUES.map(clue => clue.position), ...RELIC_RUNES.map(rune => rune.position), ...RELIC_PADS.map(pad => pad.position), { x: RELIC.x + 11, z: -99 }, { x: RELIC.x, z: -123 }]) {
      const expected = point.z >= RELIC.water.minZ && point.z <= RELIC.water.maxZ ? RELIC.water.bottom : RELIC.floor;
      const ray = new THREE.Raycaster(new THREE.Vector3(point.x, RELIC.ceiling + 2, point.z), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(floor)[0]; assert.ok(hit, `missing floor ${point.x},${point.z}`);
      assert.ok(hit.point.y >= expected - 0.001 && hit.point.y <= expected + 0.03);
    }
    assert.equal(world.root.getObjectByName('relic-wet-room-water').position.y, RELIC.water.surface);
    RELIC_OBSTACLES.forEach(box => assert.ok(world.colliders.includes(box)));
    const stableColliders = world.colliders, stableOccluders = world.cameraOccluders;
    for (let phase = 0; phase <= 5; phase++) {
      world.update(phase * 2, { phase });
      world.update(phase * 2 + 1, { phase });
      const closed = getClosedRelicGates(phase);
      assert.equal(world.colliders, stableColliders); assert.equal(world.cameraOccluders, stableOccluders);
      RELIC_GATES.forEach(gate => {
        const expected = closed.some(item => item.id === gate.id), panel = world.root.getObjectByName(`relic-gate-${gate.id}-1`);
        assert.equal(panel.position.z, gate.z); assert.equal(panel.visible, expected);
        assert.equal(world.colliders.some(box => box.id === gate.id), expected);
        assert.ok(world.cameraOccluders.includes(panel));
      });
    }
    assert.ok(!world.colliders.some(box => RELIC.x > box.minX && RELIC.x < box.maxX && box.maxZ < RELIC.spawn.z && box.minZ > RELIC.bounds.minZ), 'the open center route must have no extra blocking scenery');
    finite(world.root);
  } finally { world.dispose(); }
});

test('collected clues, ordered runes, occupied pads and completed treasure follow party state', () => {
  const world = createRelicWorld(new THREE.Scene());
  try {
    world.update(4, { phase: 0, collected: [RELIC_CLUES[0].id] });
    assert.equal(world.root.getObjectByName(`relic-${RELIC_CLUES[0].id}`).visible, false);
    assert.equal(world.root.getObjectByName(`relic-${RELIC_CLUES[1].id}`).visible, true);
    world.update(5, { phase: 1, runeProgress: 2 });
    for (const rune of RELIC_RUNES) {
      const selected = RELIC_RUNE_SEQUENCE.indexOf(rune.id) < 2;
      assert.equal(world.root.getObjectByName(`relic-${rune.id}`).material.color.getHex() === 0xffda8d, selected);
    }
    world.update(6, { phase: 2, requiredPads: 2, activePads: [RELIC_PADS[0].id], padCharge: 1.2 });
    assert.equal(world.root.getObjectByName(`relic-${RELIC_PADS[0].id}`).material.color.getHex(), 0x8cf0cd);
    assert.ok(world.root.getObjectByName(`relic-${RELIC_PADS[0].id}-charge`).position.y > RELIC.floor + 0.4);
    world.update(10, { phase: 5, status: 'active' });
    assert.equal(world.root.getObjectByName('relic-treasure-lid').rotation.x, 0);
    world.update(11, { phase: 5, status: 'complete' });
    assert.equal(world.root.getObjectByName('relic-treasure-lid').rotation.x, 0, 'the hinge starts closed on the new result');
    world.update(11.35, { phase: 5, status: 'complete' });
    assert.ok(world.root.getObjectByName('relic-treasure-lid').rotation.x < 0 && world.root.getObjectByName('relic-treasure-lid').rotation.x > -1);
    world.update(11.8, { phase: 5, status: 'complete' });
    assert.ok(world.root.getObjectByName('relic-treasure-lid').rotation.x < -1);
    assert.equal(world.root.getObjectByName('relic-treasure-coins').visible, true);
  } finally { world.dispose(); }
});

test('all beam openings track the authoritative safe ranges while guardian attacks warn before impact', () => {
  const world = createRelicWorld(new THREE.Scene());
  try {
    for (const time of [0, 3.6, 4, 8.5, 109.2]) {
      world.update(time, { phase: 3 });
      RELIC_BEAMS.forEach((beam, index) => {
        const state = getRelicBeamState(time, index), gap = world.root.getObjectByName(`relic-${beam.id}-safe-gap`);
        assert.equal(gap.position.z, beam.z);
        assert.equal(gap.position.x, (state.safeMinX + state.safeMaxX) / 2);
        assert.ok(gap.scale.x < state.safeMaxX - state.safeMinX);
        for (const side of [-1, 1]) {
          const hazard = world.root.getObjectByName(`relic-${beam.id}-${side}`);
          if (!hazard.visible) continue;
          const min = hazard.position.x - hazard.scale.x / 2, max = hazard.position.x + hazard.scale.x / 2;
          assert.ok(max <= state.safeMinX || min >= state.safeMaxX, 'the safe opening must remain clear');
          if (state.active) assert.equal(hazard.material.color.getHex(), 0xff6e69);
        }
      });
    }
    const state = { phase: 4, guard: { hp: 100, maxHp: 180, weakElement: 'lightning', attack: { id: 'slam', x: RELIC.x - 4, z: -92, hitAt: 51, endsAt: 51.5 } } };
    world.update(50.6, state);
    const circle = world.root.getObjectByName('relic-guardian-attack-circle');
    assert.equal(circle.visible, true); assert.equal(circle.material.color.getHex(), 0xffce79);
    assert.equal(circle.position.x, state.guard.attack.x); assert.equal(circle.scale.x, RELIC_GUARD.attackRadius);
    assert.equal(world.root.getObjectByName('relic-guardian-weak-core').material.color.getHex(), 0xc7a0ff);
    const corePosition = world.root.getObjectByName('relic-guardian-weak-core').getWorldPosition(new THREE.Vector3());
    assert.ok(Math.abs(corePosition.y - RELIC_GUARD.target.y) < 0.06, 'the visible weak point must match the shared aiming height');
    const health = world.root.getObjectByName('relic-guardian-health'), matrix = new THREE.Matrix4();
    health.getMatrixAt(7, matrix); assert.equal(matrix.elements[0], 0, 'lost health pips must disappear rather than becoming visible flat quads');
    world.update(51.1, state); assert.equal(circle.material.color.getHex(), 0xff645f);
    world.update(51.6, state); assert.equal(circle.visible, false);
  } finally { world.dispose(); }
});

test('repeated state changes keep resources bounded and disposal releases only its own scene', () => {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  globalThis.document = { createElement() { return { width: 0, height: 0, getContext() { return { fillRect() {}, strokeRect() {}, fillText() {} }; } }; } };
  const scene = new THREE.Scene(), first = createRelicWorld(scene), second = createRelicWorld(scene);
  try {
    const before = resources(first.root), other = resources(second.root);
    const firstResources = [...before.geometry, ...before.material, ...before.texture];
    assert.ok(before.geometry.size < 24 && before.material.size < 42, 'guardian fade has private materials; architecture and all geometry still share bounded pools');
    assert.ok([...before.geometry].every(resource => !other.geometry.has(resource)));
    for (let i = 0; i < 250; i++) first.update(i / 7, { phase: i % 6, requiredPads: i % 4 + 1, padCharge: i % 21 / 10, activePads: ['pad-0'], guard: { hp: i % 180, maxHp: 180, weakElement: 'water' } });
    first.update(Number.NaN, null); finite(first.root);
    const after = resources(first.root);
    assert.equal(after.nodes, before.nodes);
    for (const key of ['geometry', 'material', 'texture']) assert.deepEqual(after[key], before[key]);
    let disposed = 0, peerDisposed = 0;
    firstResources.forEach(resource => resource.addEventListener('dispose', () => disposed++));
    [...other.geometry, ...other.material, ...other.texture].forEach(resource => resource.addEventListener('dispose', () => peerDisposed++));
    first.dispose(); first.dispose(); first.update(100, {});
    assert.equal(disposed, firstResources.length); assert.equal(peerDisposed, 0);
    assert.equal(first.root.parent, null); assert.equal(first.root.children.length, 0);
    assert.deepEqual(scene.children, [second.root]); second.update(2, { phase: 4 }); finite(second.root);
  } finally {
    first.dispose(); second.dispose();
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument); else delete globalThis.document;
  }
});

test('new authoritative results animate existing clue, stone gate, guardian and chest over time', () => {
  const world = createRelicWorld(new THREE.Scene()), samples = [];
  try {
    const clueId = RELIC_CLUES[0].id, clue = world.root.getObjectByName(`relic-${clueId}`);
    world.update(100, { id: 'animation-party', phase: 0, collected: [] });
    const collected = { id: 'animation-party', phase: 0, collected: [clueId], self: { position: { x: 540, y: -90, z: 2 } }, lastInteraction: { target: clueId, actorId: 'teammate', at: 101, position: { x: 524, y: -95, z: -26 } } };
    world.update(101, collected); assert.equal(clue.visible, true); assert.equal(clue.scale.x, .48);
    world.update(101.24, collected);
    assert.ok(clue.visible && clue.scale.x > 0 && clue.scale.x < .48);
    assert.ok(clue.position.z > -27 && clue.position.z < -26, 'moves toward actual teammate, not the distant local player');
    samples.push({ kind: 'pickup-mid', scale: clue.scale.x, position: clue.position.toArray() });
    world.update(101.5, collected); assert.equal(clue.visible, false);
    const panel = world.root.getObjectByName('relic-gate-clue-gate-1'), beforeY = panel.position.y;
    world.update(102, { ...collected, phase: 1 });
    assert.equal(panel.visible, true); assert.equal(panel.position.y, beforeY);
    assert.equal(world.colliders.some(box => box.id === 'clue-gate'), false, 'collision follows authoritative unlock immediately');
    world.update(102.425, { ...collected, phase: 1 });
    assert.ok(panel.visible && panel.position.y > beforeY && panel.position.y < beforeY + 10.4);
    samples.push({ kind: 'stone-gate-mid', rise: panel.position.y - beforeY, collisionPresent: false });
    world.update(103, { ...collected, phase: 1 }); assert.equal(panel.visible, false);
    world.update(104, { id: 'animation-party', phase: 4, guard: { hp: 100 } });
    const guardian = world.root.getObjectByName('relic-tidal-guardian');
    const environment = world.root.getObjectByName('relic-floor-tiles').material;
    world.update(105, { id: 'animation-party', phase: 5, guard: { hp: 0 } });
    assert.ok(guardian.visible && Math.abs(guardian.rotation.z) < .001);
    world.update(105.28, { id: 'animation-party', phase: 5, guard: { hp: 0 } });
    assert.ok(guardian.rotation.z < 0 && guardian.rotation.z > -Math.PI / 2);
    world.update(105.9, { id: 'animation-party', phase: 5, guard: { hp: 0 } });
    const opacity = guardian.getObjectByName('relic-guardian-torso').material.opacity;
    assert.ok(guardian.visible && opacity > 0 && opacity < 1); assert.equal(environment.opacity, 1);
    samples.push({ kind: 'guardian-fade', angle: guardian.rotation.z, opacity });
    world.update(106.3, { id: 'animation-party', phase: 5, guard: { hp: 0 } }); assert.equal(guardian.visible, false);
    world.update(107, { id: 'animation-party', phase: 5, status: 'complete' });
    world.update(107.35, { id: 'animation-party', phase: 5, status: 'complete' });
    const lid = world.root.getObjectByName('relic-treasure-lid');
    assert.ok(lid.rotation.x < 0 && lid.rotation.x > -1.15); samples.push({ kind: 'chest-hinge-mid', angle: lid.rotation.x });
    world.update(108, { id: 'animation-party', phase: 5, status: 'complete' }); assert.equal(lid.rotation.x, -1.15);
    finite(world.root);
    console.log('RELIC_ANIMATION_TIME_EVIDENCE', JSON.stringify(samples));
  } finally { world.dispose(); }
});

test('first snapshot of an unlocked saved party displays final states without replay', () => {
  const world = createRelicWorld(new THREE.Scene());
  try {
    world.update(1000, { id: 'saved-party', phase: 5, status: 'complete', guard: { hp: 0 }, collected: RELIC_CLUES.map(clue => clue.id) });
    assert.equal(world.root.getObjectByName('relic-tidal-guardian').visible, false);
    assert.equal(world.root.getObjectByName('relic-treasure-lid').rotation.x, -1.15);
    for (const clue of RELIC_CLUES) assert.equal(world.root.getObjectByName(`relic-${clue.id}`).visible, false);
    for (const gate of RELIC_GATES) assert.equal(world.root.getObjectByName(`relic-gate-${gate.id}-1`).visible, false);
    finite(world.root);
  } finally { world.dispose(); }
});
