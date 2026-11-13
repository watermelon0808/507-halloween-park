import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ACTION_DEFS, createAction, getActionState, getActionPose, getActionPosition, isActionBusy, isActionMovementLocked } from '../src/action-rules.js';
import { createSkeleton, createFirstPersonHands } from '../src/avatar.js';

test('all actions have a real windup and recover without frame-dependent timing', () => {
  for (const kind of Object.keys(ACTION_DEFS)) {
    const action = createAction(kind, 100);
    assert.ok(action.effectAt > action.startAt && action.endAt > action.effectAt, kind);
    assert.equal(getActionState(action, 100).weight, 0);
    assert.equal(getActionState(action, action.effectAt - .001).phase, 'windup');
    assert.equal(isActionBusy(action, action.endAt), false);
    assert.equal(getActionState(action, action.endAt).weight, 0);
  }
  const jump = createAction('jump', 100);
  assert.equal(isActionMovementLocked(jump, 100.1), false, 'the short anticipation preserves running momentum');
  assert.equal(isActionMovementLocked(jump, 100.17), false);
  assert.equal(getActionPosition(jump, 100.5), null, 'jump horizontal/ballistic motion belongs to physics');
});

test('broom launch and high-altitude landing interpolate continuously and finish on the ground', () => {
  const launch = createAction('broom-takeoff', 10, { origin: { x: 4, y: 0, z: 78 }, target: { x: 4, y: 2.5, z: 78 } });
  assert.equal(getActionPosition(launch, 10.9).y, 0);
  const middle = getActionPosition(launch, 11.45).y;
  assert.ok(middle > 0 && middle < 2.5);
  assert.equal(getActionPosition(launch, launch.endAt).y, 2.5);
  const land = createAction('broom-land', 20, { effectAt: 25, recoverAt: 25, endAt: 25.75, origin: { x: 4, y: 20, z: 78 }, target: { x: 4, y: 0, z: 78 } });
  assert.equal(getActionPosition(land, 20).y, 20);
  assert.equal(getActionPosition(land, 22.5).y, 10);
  assert.equal(getActionPosition(land, 25).y, 0);
  assert.equal(getActionState(land, 25).mount, 1);
  assert.equal(getActionState(land, 25.75).mount, 0);
  let previous = 20;
  for (let t = 20; t < 25; t += 1 / 30) {
    const y = getActionPosition(land, t).y;
    assert.ok(y <= previous && y >= 0); previous = y;
  }
});

test('fire, water, lightning and giant use distinct existing-limb poses, including visible first-person arms', () => {
  const avatar = createSkeleton(), camera = new THREE.PerspectiveCamera(), hands = createFirstPersonHands(camera);
  const geometry = new Set(); avatar.group.traverse(o => { if (o.isMesh) geometry.add(o.geometry); });
  hands.group.traverse(o => { if (o.isMesh) assert.ok(geometry.has(o.geometry), 'FP arms reuse existing skeleton meshes'); });
  const poses = [];
  for (const kind of ['element-fire', 'element-water', 'element-lightning', 'giant', 'fishing-cast', 'fishing-reel', 'dive-enter']) {
    const action = createAction(kind, 100), time = action.effectAt - .05;
    avatar.update(1 / 60, { action, time }); hands.update(1 / 60, { active: true, action, time });
    assert.equal(hands.group.visible, true);
    avatar.group.updateMatrixWorld(true); hands.group.updateMatrixWorld(true);
    for (const root of [avatar.group, hands.group]) root.traverse(o => assert.ok(o.matrixWorld.elements.every(Number.isFinite)));
    poses.push(JSON.stringify(getActionPose(action, time).right));
  }
  assert.equal(new Set(poses.slice(0, 4)).size, 4);
  const giant = createAction('giant', 100);
  avatar.update(1 / 60, { action: giant, time: 100.8 });
  assert.ok(avatar.group.getObjectByName('skeleton-body').position.y < -1.05, 'giant must crouch before it grows');
  hands.update(1 / 60, { active: false, action: giant, time: 100.8 }); assert.equal(hands.group.visible, false);
  hands.dispose(); assert.equal(camera.children.length, 0);
});

test('swimming and diving animate arms and kicks rather than a walking stride', () => {
  const walk = createSkeleton(), swim = createSkeleton(), dive = createSkeleton();
  for (let i = 0; i < 60; i++) {
    const options = { moving: true, time: 10 + i / 60 };
    walk.update(1 / 60, options); swim.update(1 / 60, { ...options, mode: 'swim' }); dive.update(1 / 60, { ...options, mode: 'dive' });
  }
  assert.notEqual(walk.group.getObjectByName('skeleton-left-upper-arm').rotation.z, swim.group.getObjectByName('skeleton-left-upper-arm').rotation.z);
  assert.ok(dive.group.getObjectByName('skeleton-hip-pivot').rotation.x < -.4);
});

test('first-person wave raises the existing right arm gradually and settles after the wave ends', () => {
  const hands = createFirstPersonHands(new THREE.PerspectiveCamera());
  const arm = hands.group.getObjectByName('skeleton-right-upper-arm');
  hands.update(1 / 60, { active: true, wave: true, time: 10 }); const first = arm.quaternion.clone();
  for (let i = 1; i <= 30; i++) hands.update(1 / 60, { active: true, wave: true, time: 10 + i / 60 });
  assert.equal(hands.group.visible, true); assert.ok(first.angleTo(arm.quaternion) > .1);
  for (let i = 0; i < 40; i++) hands.update(1 / 60, { active: true, wave: false, time: 11 + i / 60 });
  assert.equal(hands.group.visible, false); hands.dispose();
});

test('hand-origin getters follow actual posed palm sockets through avatar scale and camera transforms', () => {
  const avatar = createSkeleton(), camera = new THREE.PerspectiveCamera(), hands = createFirstPersonHands(camera);
  avatar.group.position.set(5, 3, -8); avatar.group.rotation.y = 1.2; avatar.group.scale.setScalar(3);
  camera.position.set(-4, 1.6, 7); camera.rotation.set(.2, -.7, .1);
  const action = createAction('element-lightning', 100);
  avatar.update(1 / 60, { action, time: action.effectAt }); hands.update(1 / 60, { active: true, action, time: action.effectAt });
  for (const actor of [avatar, hands]) for (const side of ['left', 'right']) {
    const forearm = actor.group.getObjectByName(`skeleton-${side}-forearm`);
    const expected = forearm.localToWorld(new THREE.Vector3(0, -.305, -.005));
    const output = new THREE.Vector3(); assert.equal(actor.getHandPosition(side, output), output);
    assert.ok(expected.distanceTo(output) < 1e-10);
    assert.ok(output.toArray().every(Number.isFinite));
    const socket = actor.group.getObjectByName(`skeleton-${side}-hand-socket`);
    assert.equal(socket.isMesh, undefined); assert.equal(socket.visible, false);
  }
  assert.ok(avatar.getHandPosition('right').y > avatar.getHandPosition('left').y + .5, 'raised lightning hand must be above its support hand');
  assert.ok(hands.getHandPosition('right').distanceTo(camera.position) < 1.2, 'FP origin is in the actual camera rig, not a guessed world eye height');
  hands.dispose(); avatar.dispose();
});
