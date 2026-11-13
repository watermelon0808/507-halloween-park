import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_LIMITS as L, WORLD_SPAWN, createWorldPlayer, advanceWorldPlayerToTime } from '../src/world-v1/game-rules.js';

test('comfortable normal pace is distinct from held-Shift boost without changing true-time integration', () => {
  for (const [key, expected] of Object.entries({ walkSpeed: 3.8, sprintSpeed: 8, flySpeed: 10.4, flySprintSpeed: 20, flyLiftSpeed: 6.4, flySprintLiftSpeed: 12, swimSpeed: 2.6, swimSprintSpeed: 5.6, swimLiftSpeed: 1.9, swimSprintLiftSpeed: 4 })) assert.equal(L[key], expected, key);
  const epoch = 1.79e9;
  for (const [mode, start, normal, fast, giant, lift, normalLift, fastLift] of [
    ['walk', { ...WORLD_SPAWN }, L.walkSpeed, L.sprintSpeed, false, 0, 0, 0],
    ['walk', { ...WORLD_SPAWN }, L.walkSpeed, L.sprintSpeed, true, 0, 0, 0],
    ['fly', { x: 0, y: 40, z: -80 }, L.flySpeed, L.flySprintSpeed, false, 1, L.flyLiftSpeed, L.flySprintLiftSpeed],
    ['swim', { x: 50, y: -1.25, z: -345 }, L.swimSpeed, L.swimSprintSpeed, false, 0, 0, 0],
    ['dive', { x: 50, y: -8, z: -345 }, L.swimSpeed, L.swimSprintSpeed, false, 1, L.swimLiftSpeed, L.swimSprintLiftSpeed],
  ]) {
    let p = createWorldPlayer(mode, mode, epoch, start); p.mode = mode; if (giant) p.giantUntil = epoch + 15;
    const events = [];
    for (const [index, sprint] of [false, true, false].entries()) {
      const before = { ...p.position }, from = epoch + index * .25;
      events.push({ at: from, input: { seq: index + 1, forward: 1, strafe: 0, lift, yaw: 0, pitch: 0, sprint } });
      p = advanceWorldPlayerToTime(p, events, from + .25);
      assert(Math.abs((before.z - p.position.z) / .25 - (sprint ? fast : normal)) < 1e-6, mode + (giant ? ' giant' : '') + ' stage ' + index);
      if (lift) assert(Math.abs((p.position.y - before.y) / .25 - (sprint ? fastLift : normalLift)) < 1e-6);
    }
  }
});
