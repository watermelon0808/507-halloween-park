import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WORLD_LIMITS, WORLD_SPAWN, createWorldPlayer, createWorldAction, startWorldAction, advanceWorldPlayer, getRideSeatPose, worldDistance } from '../src/world-v1/game-rules.js';
const epoch = 1.79e9;
const input = (seq, change = {}) => ({ seq, forward: 1, strafe: 0, lift: 0, yaw: 0, pitch: 0, sprint: false, ...change });
function run(mode, sprint, position, options = {}) {
  let p = createWorldPlayer(mode, mode, epoch, position); p.mode = mode;
  if (options.giant) p.giantUntil = epoch + 15;
  for (let i = 1; i <= 5; i++) p = advanceWorldPlayer(p, input(i, { sprint, ...options.input }), .05, epoch + i * .05, options.environment);
  return p;
}

test('Shift boosts actual flight and underwater horizontal/lift speed, keeping finite input caps', () => {
  for (const [mode, position, normal, fast, normalLift, fastLift] of [
    ['fly', { x: 100, y: 110, z: -820 }, WORLD_LIMITS.flySpeed, WORLD_LIMITS.flySprintSpeed, WORLD_LIMITS.flyLiftSpeed, WORLD_LIMITS.flySprintLiftSpeed],
    ['dive', { x: 50, y: -5, z: -345 }, WORLD_LIMITS.swimSpeed, WORLD_LIMITS.swimSprintSpeed, WORLD_LIMITS.swimLiftSpeed, WORLD_LIMITS.swimSprintLiftSpeed],
  ]) {
    for (const sprint of [false, true]) {
      const p = run(mode, sprint, position, { input: { lift: 1 } });
      assert.equal(p.mode, mode);
      assert(Math.abs((position.z - p.position.z) / .25 - (sprint ? fast : normal)) < .0001, mode);
      assert(Math.abs((p.position.y - position.y) / .25 - (sprint ? fastLift : normalLift)) < .0001, mode + ' lift');
      const diagonal = run(mode, sprint, position, { input: { forward: 1, strafe: 1 } });
      assert(Math.abs(Math.hypot(diagonal.position.x - position.x, diagonal.position.z - position.z) / .25 - (sprint ? fast : normal)) < .0001);
    }
  }
  assert(WORLD_LIMITS.flySprintSpeed > WORLD_LIMITS.flySpeed); assert(WORLD_LIMITS.swimSprintSpeed > WORLD_LIMITS.swimSpeed);
});

test('boosted flight, dive and giant movement still sweep through thin walls and ceilings', () => {
  const cases = [
    { mode: 'fly', point: { x: 0, y: 20, z: -80 }, wall: { minX: -2, maxX: 2, minY: 0, maxY: 40, minZ: -82.01, maxZ: -82 } },
    { mode: 'dive', point: { x: 50, y: -2, z: -345 }, wall: { minX: 48, maxX: 52, minY: -20, maxY: 10, minZ: -346.01, maxZ: -346 } },
    { mode: 'walk', giant: true, point: { ...WORLD_SPAWN }, wall: { minX: -2, maxX: 2, minY: 3, maxY: 15, minZ: -82.01, maxZ: -82 } },
  ];
  for (const c of cases) {
    let p = createWorldPlayer(c.mode, c.mode, epoch, c.point); p.mode = c.mode; if (c.giant) p.giantUntil = epoch + 15;
    for (let i = 1; i <= 4; i++) p = advanceWorldPlayer(p, input(i, { sprint: true }), .25, epoch + i * .25, { colliders: [{ id: 'thin-wall', ...c.wall }] });
    assert(p.position.z > c.wall.maxZ, c.mode + ' crossed wall'); assert.equal(p.blocked, 'thin-wall');
  }
  const ceiling = { id: 'thin-ceiling', minX: -2, maxX: 2, minY: 23.1, maxY: 23.11, minZ: -82, maxZ: -78 };
  let p = createWorldPlayer('up', 'up', epoch, { x: 0, y: 20, z: -80 }); p.mode = 'fly';
  p = advanceWorldPlayer(p, input(1, { forward: 0, lift: 1, sprint: true }), .25, epoch + .25, { colliders: [ceiling] });
  assert(p.position.y + WORLD_LIMITS.bodyHeight <= ceiling.minY); assert.equal(p.blocked, 'thin-ceiling');
});

test('giant preparation intentionally holds movement, then normal/Shift movement follows the walking limits with its large body', () => {
  const started = startWorldAction(createWorldPlayer('giant', 'giant', epoch), { kind: 'giant' }, epoch);
  assert(!started.error);
  let p = advanceWorldPlayer(started.player, input(1, { sprint: true }), .05, epoch + .5);
  assert.deepEqual(p.position, WORLD_SPAWN);
  p = advanceWorldPlayer(p, input(2, { sprint: true }), .05, epoch + 1.0); assert(p.giantUntil > epoch + 10); assert.deepEqual(p.position, WORLD_SPAWN);
  const active = structuredClone(p); active.action = null; active.updatedAt = epoch;
  for (const sprint of [false, true]) {
    let q = structuredClone(active);
    for (let i = 1; i <= 5; i++) q = advanceWorldPlayer(q, input(i, { sprint }), .05, epoch + i * .05);
    assert(Math.abs((active.position.z - q.position.z) / .25 - (sprint ? WORLD_LIMITS.sprintSpeed : WORLD_LIMITS.walkSpeed)) < .0001);
  }
  const q = advanceWorldPlayer(p, input(3, { sprint: true }), .05, p.action.endAt + .01);
  assert(q.position.z < p.position.z); assert.equal(q.action, null);
});

test('ride recall remains attached through fade-out and returns only at the hidden authority boundary', () => {
  const ride = JSON.parse(fs.readFileSync(new URL('../assets/world-v1/rides/layout.json', import.meta.url))).rides.carousel;
  const startAt = epoch - 12, pose = getRideSeatPose(ride, 0, 12), initial = createWorldPlayer('rider', 'rider', epoch, pose.position);
  initial.ride = { id: 'carousel', seatIndex: 0, phase: 'running', startAt };
  initial.action = createWorldAction('ride-recall', epoch, { windup: .35, active: .35, recovery: .4 }, { id: 'recall', rideId: 'carousel', target: { ...WORLD_SPAWN }, origin: { ...pose.position } });
  const action = initial.action, environment = { rides: { carousel: ride } }; let p = initial;
  for (const time of [action.effectAt - .01, action.effectAt + .1, action.recoverAt - .001]) {
    p = advanceWorldPlayer(p, input(1, { sprint: true, lift: 1 }), .05, time, environment);
    assert(p.ride); assert(worldDistance(p.position, getRideSeatPose(ride, 0, time - startAt).position) < .00001);
  }
  p = advanceWorldPlayer(p, input(2, { sprint: true }), .05, action.recoverAt + .001, environment);
  assert.equal(p.ride, null); assert.equal(p.mode, 'walk'); assert.deepEqual(p.position, WORLD_SPAWN); assert.deepEqual(p.velocity, { x: 0, y: 0, z: 0 }); assert.equal(p.travelEpoch, 1); assert(p.action.applied);
  p = advanceWorldPlayer(p, input(3, { forward: 0 }), .05, action.endAt + .01, environment); assert.equal(p.action, null);
  const late = advanceWorldPlayer(initial, input(4), .05, action.endAt + 10, environment);
  assert.deepEqual(late.position, WORLD_SPAWN); assert.equal(late.action, null); assert.equal(late.travelEpoch, 1);
});
