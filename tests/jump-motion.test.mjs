import test from 'node:test';
import assert from 'node:assert/strict';
import { createAction, getActionPose, getJumpMotion, isActionMovementLocked, JUMP_MOTION } from '../src/action-rules.js';
import { createSkeleton } from '../src/avatar.js';

const near = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);

test('absolute jump sampling preserves the ring jump height and lands after exactly .75 seconds', () => {
  const action = createAction('jump', 100, { origin: { x: 4, y: -90, z: 6 } });
  const takeoff = getJumpMotion(action, action.effectAt), apex = getJumpMotion(action, action.effectAt + .375);
  assert.equal(takeoff.airborne, true); near(takeoff.velocity, 6); near(takeoff.y, -90);
  near(apex.offset, 1.125); near(apex.velocity, 0); near(apex.y, -88.875);
  near(JUMP_MOTION.maxHeight, apex.offset);
  const landed = getJumpMotion(action, action.effectAt + .75);
  assert.equal(landed.airborne, false); assert.equal(landed.landed, true);
  near(landed.y, -90); near(landed.velocity, 0); near(landed.landAt - landed.takeoffAt, .75);
  assert.equal(getJumpMotion(action, action.startAt).airborne, false);
  assert.equal(getJumpMotion(action, action.startAt).offset, 0);
  assert.equal(getJumpMotion(action, action.endAt + 30).offset, 0, 'a delayed packet must not restart the jump');
  assert.equal(getJumpMotion(null, 100), null);
  assert.equal(getJumpMotion(createAction('giant', 100), 101), null);
  assert.equal(getJumpMotion(action, NaN), null);
  assert.equal(getJumpMotion(action, 101, Infinity), null);
});

test('epoch clocks, late frames and explicit floor overrides produce the same vertical trajectory', () => {
  const local = createAction('jump', 0), epoch = createAction('jump', 1_790_000_000);
  for (const offset of [-.1, .02, .12, .21, .375, .52, .72, .749, .75, 2]) {
    const a = getJumpMotion(local, local.effectAt + offset, 3);
    const b = getJumpMotion(epoch, epoch.effectAt + offset, 3);
    near(a.y, b.y, .000002); near(a.velocity, b.velocity, .000004);
  }
  const late = getJumpMotion(local, local.effectAt + .6, 12);
  assert.ok(late.y > 12 && late.y < 12.8 && late.velocity < 0, 'joining late samples the descending part');
  const before = getJumpMotion(local, local.effectAt + .75 - .00001, 12);
  near(before.y, getJumpMotion(local, local.effectAt + .75, 12).y, .000061);
  for (const t of [local.startAt + .01, local.effectAt, local.effectAt + .5, local.recoverAt + .05]) {
    assert.equal(isActionMovementLocked(local, t), false, 'neither anticipation nor landing stops a run');
  }
});

test('jump pose anticipates, tucks in flight and cushions impact before returning to a live running stride', () => {
  const action = createAction('jump', 10);
  const prep = getActionPose(action, action.effectAt - .001);
  const air = getActionPose(action, action.effectAt + .375);
  const impact = getActionPose(action, action.recoverAt + .04);
  const end = getActionPose(action, action.endAt);
  assert.ok(prep.crouch * prep.weight > .3 && prep.crouch * prep.weight < .4);
  assert.ok(air.jump.tuck > .9 && air.jump.gaitScale < .2);
  assert.ok(air.left[1] > prep.left[1] + .3, 'arms swing upwards during takeoff');
  assert.ok(impact.crouch * impact.weight > .2, 'impact has a short visible knee cushion');
  assert.ok(impact.jump.gaitScale > air.jump.gaitScale);
  assert.equal(end.weight, 0);

  const actor = createSkeleton(), runner = createSkeleton();
  const body = actor.group.getObjectByName('skeleton-body');
  const legNames = ['skeleton-left-thigh', 'skeleton-right-thigh', 'skeleton-left-shin', 'skeleton-right-shin'];
  let previous = null, maxStep = 0, maxStepAt = 0, lowestLanding = 0;
  for (let frame = 0; frame <= 144; frame++) {
    const time = 9 + frame / 60, options = { moving: true, running: true, time };
    actor.update(1 / 60, { ...options, action }); runner.update(1 / 60, options);
    actor.group.updateMatrixWorld(true);
    actor.group.traverse(o => assert.ok(o.matrixWorld.elements.every(Number.isFinite), o.name));
    const snapshot = [body.position.y, ...legNames.map(name => actor.group.getObjectByName(name).rotation.x)];
    if (previous && time >= action.startAt && time <= action.endAt + .03) {
      const step = Math.max(...snapshot.map((value, i) => Math.abs(value - previous[i])));
      if (step > maxStep) { maxStep = step; maxStepAt = time; }
    }
    if (time >= action.recoverAt && time < action.endAt) lowestLanding = Math.min(lowestLanding, body.position.y + .95);
    previous = snapshot;
  }
  assert.ok(maxStep < .47, `no limb should snap at a phase boundary: ${maxStep} at ${maxStepAt}`);
  assert.ok(lowestLanding < -.04, 'avatar knees/body actually absorb impact');
  for (const name of legNames) near(actor.group.getObjectByName(name).rotation.x, runner.group.getObjectByName(name).rotation.x, 1e-12);
  near(body.position.y, runner.group.getObjectByName('skeleton-body').position.y, 1e-12);
  actor.dispose(); runner.dispose();
});

test('broom horizontal movement is locked only during mounting and final dismount', () => {
  const launch = createAction('broom-takeoff', 10, { lockMovementUntil: 99 });
  const landing = createAction('broom-land', 20, { lockMovementUntil: 99 });
  assert.equal(isActionMovementLocked(launch, launch.effectAt - .001), true);
  assert.equal(isActionMovementLocked(launch, launch.effectAt), false);
  assert.equal(isActionMovementLocked(launch, launch.endAt - .001), false);
  assert.equal(isActionMovementLocked(landing, landing.effectAt - .001), false);
  assert.equal(isActionMovementLocked(landing, landing.effectAt), true);
  assert.equal(isActionMovementLocked(landing, landing.endAt - .001), true);
  assert.equal(isActionMovementLocked(landing, landing.endAt), false);
});
