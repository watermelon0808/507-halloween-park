import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createWorld } from '../src/world.js';
import { createQuests } from '../src/quests.js';
import { getZoneTrainPose, ZONES } from '../src/world-zone-rules.js';
import { getZoneColliders } from '../src/seven-zone-layout.js';

test('the complete authored train corridor bypasses all park rides, challenge walls and academy buildings', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document'), scene = new THREE.Scene(); let world;
  globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, strokeRect() {}, fillText() {} }) }) };
  try { world = createWorld(scene); } finally { if (previous) Object.defineProperty(globalThis, 'document', previous); else delete globalThis.document; }
  const quests = createQuests({ scene, getState: () => ({ player: { position: new THREE.Vector3() }, time: 0 }) });
  const boxes = [...world.colliders, ...quests.colliders, ...getZoneColliders('academy')];
  try {
    for (let index = 0; index <= 400; index++) {
      const pose = getZoneTrainPose(index / 400), c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
      for (const side of [-2.1, 0, 2.1]) for (let along = -10; along <= 15; along += 1) {
        const x = pose.position.x + c * side + s * along, z = pose.position.z - s * side + c * along;
        for (const box of boxes) {
          if ((box.maxY ?? 9) <= .2 || (box.minY ?? 0) >= 5.8) continue;
          assert.equal(x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ, false, `train corridor at t=${index / 400}: ${JSON.stringify(box)}`);
        }
      }
    }
    const end = getZoneTrainPose(1).position;
    assert.ok(end.z - 10 > ZONES.academy.host.position.z + 2, 'the nose stops before the gate-side teacher');
  } finally { quests.dispose(); }
});
