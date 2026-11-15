import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createSkeleton, createFirstPersonHands } from '../src/avatar.js';
import { createAction } from '../src/action-rules.js';

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/k3-avatar-observed-action-entry-6dbd.json', import.meta.url), 'utf8'));
const movingTargetFixture = JSON.parse(fs.readFileSync(new URL('./fixtures/k3-native-mid-entry-3736-first-fire.json', import.meta.url), 'utf8'));
const names = fixture.beforeArms.map(a => a.name);
const joints = actor => names.map(name => actor.group.getObjectByName(name));
const pose = actor => joints(actor).map(node => node.quaternion.clone());
const maxChange = (a, b) => Math.max(...a.map((q, i) => q.angleTo(b[i])));
const same = (a, b, message) => assert.ok(maxChange(a, b) < 1e-7, message);
const seed = actor => joints(actor).forEach(node => node.quaternion.fromArray(fixture.beforeArms.find(a => a.name === node.name).quaternion));
const finite = actor => joints(actor).forEach(node => assert.ok(node.quaternion.toArray().every(Number.isFinite), node.name));
const makeFP = () => createFirstPersonHands(new THREE.PerspectiveCamera());

test('the actual 6dbd first-observed cast preserves the shown pose at 0dt and bounds 1ms/25.2ms entry', () => {
  const original = JSON.stringify(fixture.action);
  const oldJump = maxChange(fixture.beforeArms.map(a => new THREE.Quaternion().fromArray(a.quaternion)), fixture.oldAfterArms.map(a => new THREE.Quaternion().fromArray(a.quaternion)));
  assert.ok(oldJump > 1.7, 'fixture retains the native first-frame defect');
  for (const dt of [0, .001, fixture.observedDeltaSeconds]) {
    const actor = createSkeleton();
    try {
      actor.update(0, { time: fixture.beforeTime }); seed(actor);
      const before = pose(actor);
      actor.update(dt, { action: fixture.action, time: fixture.time });
      const change = maxChange(before, pose(actor));
      assert.ok(change <= 8 * dt + 1e-7, `dt=${dt}, change=${change}`);
      finite(actor);
    } finally { actor.dispose(); }
  }
  assert.equal(JSON.stringify(fixture.action), original, 'animation must not rewrite effectAt, startAt or any action data');
});

test('first-person entry obeys the same actual seeded 0dt/1ms/25.2ms arm bounds', () => {
  for (const dt of [0, .001, fixture.observedDeltaSeconds]) {
    const hands = makeFP();
    try {
      hands.update(0, { active: true, seated: true, time: fixture.beforeTime }); seed(hands);
      const shown = pose(hands);
      hands.update(dt, { active: true, action: fixture.action, time: fixture.time });
      assert.ok(maxChange(shown, pose(hands)) <= 8 * dt + 1e-7);
      finite(hands);
    } finally { hands.dispose(); }
  }
});

test('fresh first-person idle history bounds the very first cast without seated or visible-hand prewarming', () => {
  for (const active of [true, false]) for (const dt of [0, .001, fixture.observedDeltaSeconds]) {
    const hands = makeFP();
    try {
      hands.update(.016, { active, time: fixture.beforeTime });
      assert.equal(hands.group.visible, false, 'ordinary idle has no visible hand gesture');
      const idle = pose(hands);
      hands.update(dt, { active: true, action: fixture.action, time: fixture.time });
      assert.equal(hands.group.visible, true);
      const change = maxChange(idle, pose(hands));
      assert.ok(change <= 8 * dt + 1e-7, `initial active=${active}, dt=${dt}, change=${change}`);
      finite(hands);
      for (let i = 1; i <= 20; i++) hands.update(.02, { active: true, action: fixture.action, time: fixture.time + i * .02 });
      const direct = makeFP();
      try { direct.update(0, { active: true, action: fixture.action, time: fixture.time + .4 }); same(pose(hands), pose(direct), 'the first cast still settles to its unchanged absolute target before release'); assert.ok(fixture.time + .4 < fixture.action.effectAt); }
      finally { direct.dispose(); }
    } finally { hands.dispose(); }
  }
});

test('entry settles onto the current absolute pose before the actual spell release', () => {
  const actor = createSkeleton(), direct = createSkeleton(), action = structuredClone(fixture.action);
  try {
    actor.update(0, { time: fixture.beforeTime }); seed(actor);
    for (let i = 0; i < 20; i++) actor.update(.02, { action, time: fixture.time + i * .02 });
    const time = fixture.time + .38;
    direct.update(0, { action, time });
    same(pose(actor), pose(direct), 'finite transition must stop filtering the absolute target');
    assert.ok(time < action.effectAt);
    assert.deepEqual(action, fixture.action);
  } finally { actor.dispose(); direct.dispose(); }
});

test('interruption and cancellation begin at the actual displayed pose, including antipodal quaternions', () => {
  const actor = createSkeleton(), fire = createAction('element-fire', 10, { id: 'fire' }), water = createAction('element-water', 10.2, { id: 'water' });
  try {
    actor.update(0, { time: 10 });
    for (let i = 1; i <= 10; i++) actor.update(.02, { action: fire, time: 10 + i * .02 });
    for (const action of [water, null]) {
      const shown = pose(actor);
      joints(actor).forEach(node => { const q = node.quaternion; q.set(-q.x, -q.y, -q.z, -q.w); });
      actor.update(0, { action, time: 10.3 }); same(pose(actor), shown, '0dt interruption must not pop or take a long quaternion arc');
      actor.update(.001, { action, time: 10.301 }); assert.ok(maxChange(shown, pose(actor)) <= .008 + 1e-7);
      actor.update(.025, { action, time: 10.326 }); assert.ok(maxChange(shown, pose(actor)) < .5);
      for (let i = 1; i <= 10; i++) actor.update(.02, { action, time: 10.326 + i * .02 });
      finite(actor);
    }
  } finally { actor.dispose(); }
});

test('clock rewind and invalid/zero dt remain finite and do not consume an entry transition', () => {
  const actor = createSkeleton(), action = createAction('element-fire', 20, { id: 'clock' });
  try {
    actor.update(0, { action, time: 20.4 });
    let shown = pose(actor);
    for (const dt of [0, -.2, NaN, Infinity]) {
      actor.update(dt, { action, time: 20.05 }); same(pose(actor), shown, 'a rewind with no finite positive dt holds the displayed arms'); finite(actor);
      shown = pose(actor);
    }
    actor.update(.001, { action, time: 20.051 }); assert.ok(maxChange(shown, pose(actor)) <= .008 + 1e-7);
    actor.update(.025, { action, time: 20.076 }); finite(actor);
  } finally { actor.dispose(); }
});

test('fresh IK vectors do not restart a transition and leaving IK restores the unfiltered gait', () => {
  const actor = createSkeleton(), control = createSkeleton(), targets = { left: { x: -.18, y: 1.2, z: -.35 }, right: { x: .18, y: 1.2, z: -.35 } };
  try {
    actor.update(0, { time: 30 }); control.update(0, { time: 30 });
    for (let i = 1; i <= 60; i++) {
      const state = { time: 30 + i / 60, moving: true, running: true };
      actor.update(1 / 60, state); control.update(1 / 60, state);
      same(pose(actor), pose(control), 'ordinary gait is not damped by the arm transition');
    }
    for (let i = 1; i <= 12; i++) {
      actor.update(.02, { time: 31 + i * .02, handTargets: structuredClone(targets) });
      control.update(.02, { time: 31 + i * .02, handTargets: targets });
    }
    same(pose(actor), pose(control), 'new target objects must behave exactly like a stable target object');
    const before = pose(actor); actor.update(0, { time: 31.25 }); same(pose(actor), before, 'IK exit preserves the last displayed pose');
    control.update(0, { time: 31.25 });
    for (let i = 1; i <= 20; i++) {
      actor.update(.02, { time: 31.25 + i * .02 });
      control.update(.02, { time: 31.25 + i * .02 });
    }
    same(pose(actor), pose(control), 'no object-identity-dependent transition tail remains');
  } finally { actor.dispose(); control.dispose(); }
});

test('walk, run, walk and stopping reproduce all 80 pre-change frozen gait poses exactly', () => {
  const actor = createSkeleton();
  try {
    for (const frame of fixture.gaitFrames) {
      actor.update(frame.dt, frame.state);
      same(pose(actor), frame.arms.map(a => new THREE.Quaternion().fromArray(a.quaternion)), `original gait at ${frame.state.time}`);
    }
  } finally { actor.dispose(); }
});

test('first-person hidden/reopened hands use the prior shown pose and cancel through a finite visible exit', () => {
  const hands = makeFP(), action = createAction('element-fire', 40, { id: 'fp' });
  try {
    hands.update(0, { active: true, seated: true, time: 39 });
    const shown = pose(hands);
    hands.update(.1, { active: false, action, time: 40.4 }); assert.equal(hands.group.visible, false);
    hands.update(0, { active: true, action, time: 40.4 }); assert.equal(hands.group.visible, true); same(pose(hands), shown, 'reopening must start from the last actually shown arms');
    for (const dt of [NaN, Infinity, -.1]) {
      hands.update(dt, { active: true, action, time: 40.4 }); same(pose(hands), shown); finite(hands);
    }
    hands.update(.001, { active: true, action, time: 40.401 }); assert.ok(maxChange(shown, pose(hands)) <= .008 + 1e-7);
    for (let i = 1; i <= 8; i++) hands.update(.02, { active: true, action, time: 40.401 + i * .02 });
    const cast = pose(hands); hands.update(0, { active: true, time: 40.57 }); assert.equal(hands.group.visible, true); same(pose(hands), cast);
    hands.update(.025, { active: true, time: 40.595 }); assert.equal(hands.group.visible, true);
    let exitFrames = 0;
    for (; exitFrames < 30 && hands.group.visible; exitFrames++) {
      const before = pose(hands);
      hands.update(.02, { active: true, time: 40.595 + (exitFrames + 1) * .02 });
      assert.ok(maxChange(before, pose(hands)) <= .16 + 1e-7, 'cancellation never spends a deadline residual in one frame');
    }
    assert.equal(hands.group.visible, false); assert.ok(exitFrames < 30, 'the exit joins and hides in finite presentation time'); finite(hands);
    hands.update(.02, { active: true, action, time: 40.4 });
    hands.update(0, { active: false, action, time: 40.4 });
    assert.equal(hands.group.visible, false, 'explicit third-person/view hide is immediate even during an entry transition');
  } finally { hands.dispose(); }
});

test('both actual 3736 mid-entry failures now obey every RAF angular budget and join the original target before release', () => {
  for (const run of movingTargetFixture.runs) {
    const actor = run.mode === 'fp' ? makeFP() : createSkeleton();
    const nodeNames = run.frames[0].nativeJoints.map(a => a.name), nodes = nodeNames.map(name => actor.group.getObjectByName(name));
    let previous = null, previousNative = null, localElapsed = 0, oldMaximum = 0, joinedAt = null;
    try {
      for (const frame of run.frames) {
        const action = frame.hasAction ? { ...run.action, aimPitch: run.aimPitch } : null;
        actor.update(frame.dt, { active: frame.firstPerson, time: frame.time, action, mode: 'walk', moving: frame.moving, running: frame.running, handTargets: null, broom: false, seated: false });
        const current = nodes.map(node => node.quaternion.clone()), native = frame.nativeJoints.map(a => new THREE.Quaternion().fromArray(a.quaternion));
        if (frame.hasAction) {
          localElapsed += frame.dt;
          const budget = 8 * Math.min(frame.dt, .1) + 1e-7;
          assert.ok(maxChange(current, previous) <= budget, `${run.mode} at ${frame.sampleAt}: every frame, including the former third-frame peak, must be bounded`);
          oldMaximum = Math.max(oldMaximum, maxChange(native, previousNative));
          if (localElapsed >= .12 && maxChange(current, native) < 1e-7) joinedAt ??= frame.time;
          if (joinedAt !== null) same(current, native, 'after finite join, use the unfiltered original absolute target');
        }
        previous = current; previousNative = native;
      }
      assert.ok(oldMaximum > (run.mode === 'fp' ? .8 : .63), 'retain the actual pre-fix failure, not only a synthetic first-frame case');
      assert.ok(joinedAt !== null && joinedAt < run.action.effectAt, `${run.mode} must actually join before the unchanged authoritative release`);
    } finally { actor.dispose(); }
  }
});

test('late observed actions stay bounded without moving their already-passed release or cooldown contract', () => {
  for (const firstPerson of [false, true]) {
    const actor = firstPerson ? makeFP() : createSkeleton(), action = Object.freeze(createAction('element-fire', 60, { id: 'late' }));
    try {
      actor.update(.016, { active: firstPerson, time: 59.9 });
      let previous = pose(actor);
      const firstObservedAt = action.effectAt + .15;
      for (let i = 0; i < 25; i++) {
        actor.update(.02, { active: firstPerson, action, time: firstObservedAt + i * .02 });
        const current = pose(actor); assert.ok(maxChange(previous, current) <= .16 + 1e-7); previous = current;
      }
      assert.equal(action.effectAt, 60.55); assert.ok(firstObservedAt > action.effectAt, 'the animation cannot claim a late packet joined before its original effect');
    } finally { actor.dispose(); }
  }
});

test('shared mode entries cover broom, water, jump and fishing without replaying their clocks', () => {
  for (const [kind, mode, broom] of [['broom-takeoff', 'fly', true], ['dive', 'dive', false], ['jump', 'walk', false], ['fishing-cast', 'walk', false]]) {
    const actor = createSkeleton(), action = createAction(kind, 50, { id: kind }), snapshot = structuredClone(action);
    try {
      actor.update(0, { time: 49.9 }); const shown = pose(actor);
      actor.update(0, { action, mode, broom, time: 50.09 }); same(pose(actor), shown, kind);
      actor.update(.025, { action, mode, broom, time: 50.115 }); assert.ok(maxChange(shown, pose(actor)) < .45, kind); finite(actor);
      assert.deepEqual(action, snapshot);
    } finally { actor.dispose(); }
  }
});
