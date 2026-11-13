import test from 'node:test';
import assert from 'node:assert/strict';
import { OCEAN, OCEAN_CITY, OCEAN_SITES, OCEAN_TRANSPORTS, isInOcean, isInOceanCityAir, isOnOceanDock, isOceanSurfaceWater, resolveOceanStep, getOceanSubPose } from '../src/ocean-rules.js';

test('ocean bounds, dock surfaces and the half-ellipsoid air volume match the shared geometry', () => {
  assert.equal(isInOcean(760, -10), true); assert.equal(isInOcean(760.01, -10), false);
  assert.equal(isInOcean(760.01, -10, 0.1), true);
  assert.equal(isOnOceanDock(320, 42), true); assert.equal(isOnOceanDock(312, 50), true);
  assert.equal(isOceanSurfaceWater(320, 42), false); assert.equal(isOceanSurfaceWater(324, 50), true);
  for (const point of [OCEAN_SITES.gateDry, OCEAN_SITES.returnDock, { x: 530, y: -42, z: -10 }, { x: 530, y: -12, z: -10 }]) assert.equal(isInOceanCityAir(point), true);
  for (const point of [OCEAN_SITES.gateWet, { x: 530, y: -11.99, z: -10 }, { x: 530, y: -42.01, z: -10 }, { x: 603, y: -42, z: -10 }]) assert.equal(isInOceanCityAir(point), false);
});

test('only the west airlock changes dry walking and free diving, while city jumps remain possible', () => {
  const entering = resolveOceanStep({ x: 456, y: -40, z: -10 }, { x: 460, y: -40, z: -10 }, 'dive');
  assert.deepEqual(entering, { position: { x: 460, y: -42, z: -10 }, mode: 'walk', blocked: false });
  const leaving = resolveOceanStep({ x: 460, y: -42, z: -10 }, { x: 456, y: -40, z: -10 }, 'walk');
  assert.deepEqual(leaving, { position: { x: 456, y: -40, z: -10 }, mode: 'dive', blocked: false });
  const jump = resolveOceanStep({ x: 530, y: -42, z: -10 }, { x: 531, y: -40.9, z: -10 }, 'walk');
  assert.equal(jump.blocked, false); assert.equal(jump.position.y, -40.9);
  const headBlocked = resolveOceanStep({ x: 601, y: -42, z: -10 }, { x: 601.9, y: -42, z: -10 }, 'walk');
  assert.equal(headBlocked.blocked, true);
  const edge = { x: 601, y: -42, z: -10 };
  assert.equal(resolveOceanStep({ x: 600, y: -42, z: -10 }, edge, 'walk').blocked, false);
  assert.equal(resolveOceanStep({ x: 600, y: -42, z: -10 }, edge, 'walk', 5.4).blocked, true);
  assert.equal(resolveOceanStep({ x: 456, y: -40, z: -10 }, { x: 460, y: -40, z: -10 }, 'dive', 5.4).blocked, false);
  const oldLake = resolveOceanStep({ x: 0, y: -2.2, z: 7 }, { x: 1, y: -3, z: 8 }, 'dive');
  assert.deepEqual(oldLake, { position: { x: 1, y: -3, z: 8 }, mode: 'dive', blocked: false });
});

test('glass and the city floor block direct or tunnelling entry but leave water above the dome open', () => {
  for (const [current, next] of [
    [{ x: 530, y: -38, z: -86 }, { x: 530, y: -38, z: -80 }],
    [{ x: 530, y: -50, z: -10 }, { x: 530, y: -40, z: -10 }],
    [{ x: 450, y: -38, z: -40 }, { x: 610, y: -38, z: -40 }],
    [{ x: 458, y: -35, z: -5.1 }, { x: 459, y: -35, z: -4.9 }],
  ]) {
    const result = resolveOceanStep(current, next, 'dive');
    assert.equal(result.blocked, true); assert.deepEqual(result.position, current);
  }
  const above = resolveOceanStep({ x: 450, y: -5, z: -10 }, { x: 610, y: -5, z: -10 }, 'dive');
  assert.equal(above.blocked, false); assert.equal(above.mode, 'dive');
});

test('both one-way submarine paths keep finite perpendicular passenger frames and opposite endpoints', () => {
  const start = getOceanSubPose(0, 'out').position, end = getOceanSubPose(1, 'out').position;
  assert.ok(Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z) > 100);
  for (const [id, definition] of Object.entries(OCEAN_TRANSPORTS)) {
    assert.equal(definition.transport, true); assert.equal(definition.seats, 8); assert.equal(definition.duration, 42);
    assert.equal(definition.period, 1);
    for (const p of [0, 0.15, 0.4, 0.7, 0.9, 1]) {
      const pose = getOceanSubPose(p, definition.direction);
      assert.ok(Object.values(pose).every(vector => Object.values(vector).every(Number.isFinite)), id);
      const forward = { x: (pose.target.x - pose.position.x) / 9, y: (pose.target.y - pose.position.y) / 9, z: (pose.target.z - pose.position.z) / 9 };
      assert.ok(Math.abs(forward.x * pose.up.x + forward.y * pose.up.y + forward.z * pose.up.z) < 1e-9);
      assert.ok(Math.abs(Math.hypot(pose.up.x, pose.up.y, pose.up.z) - 1) < 1e-9);
      assert.ok(pose.position.y >= OCEAN.bottom && pose.position.y <= OCEAN.surface);
    }
  }
  for (const p of [0, 0.15, 0.4, 0.7, 0.9, 1]) {
    const out = getOceanSubPose(p, 'out'), back = getOceanSubPose(1 - p, 'back');
    assert.ok(Math.abs(out.position.x - back.position.x) < 1e-8 && Math.abs(out.position.y - back.position.y) < 1e-8);
    assert.ok(Math.abs(back.position.z - out.position.z - 5.2) < 1e-8, 'opposite submarines need separate lanes');
  }
  assert.equal(OCEAN_CITY.floor, OCEAN_SITES.gateDry.y);
});
