import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createAction, getActionPose, ACTION_DEFS, RIDE_HAND_TARGETS } from '../src/action-rules.js';
import { getRideTransferState, RIDE_TRANSFER_TIMINGS } from '../src/ride-transfer-rules.js';
import { createSkeleton, createFirstPersonHands } from '../src/avatar.js';
import { installSkeletonArt, disposeSkeletonArt } from '../src/skeleton-art.js';

const named = (actor, name) => actor.group.getObjectByName('skeleton-' + name);
const near = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`);
const joints = actor => ['left-thigh', 'right-thigh', 'left-shin', 'right-shin', 'left-upper-arm', 'right-upper-arm', 'left-forearm', 'right-forearm'].map(name => named(actor, name));
async function installAuthoredHands() {
  const bytes = await readFile(new URL('../assets/park/skeleton-soldier.glb', import.meta.url)), length = bytes.readUInt32LE(12), json = JSON.parse(bytes.subarray(20, 20 + length));
  json.images = []; json.textures = [];
  for (const m of json.materials) { delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; delete m.pbrMetallicRoughness.baseColorTexture; delete m.pbrMetallicRoughness.metallicRoughnessTexture; }
  json.buffers[0].uri = `data:application/octet-stream;base64,${bytes.subarray(28 + length).toString('base64')}`;
  globalThis.ProgressEvent ??= class { constructor(type, values) { Object.assign(this, { type }, values); } };
  installSkeletonArt(await new GLTFLoader().parseAsync(JSON.stringify(json), ''));
}

test('boarding prepares then bends actual hips and knees; relaxed FP/TP palms remain stable and only marked prop grips close', async () => {
  await installAuthoredHands();
  const actor = createSkeleton(), hands = createFirstPersonHands(new THREE.PerspectiveCamera()), action = createAction('ride-board', 100);
  try {
    assert.equal(ACTION_DEFS['ride-board'], RIDE_TRANSFER_TIMINGS['ride-board']);
    const frame = time => { actor.update(0, { action, time }); hands.update(0, { active: true, action, time }); };
    frame(action.startAt + .12); near(named(actor, 'left-thigh').rotation.x, 0);
    const gripMeshes = []; for (const root of [actor.group, hands.group]) root.traverse(mesh => { if (mesh.morphTargetDictionary?.Grip !== undefined) gripMeshes.push(mesh); });
    assert.equal(gripMeshes.length, 4); for (const mesh of gripMeshes) near(mesh.morphTargetInfluences[mesh.morphTargetDictionary.Grip], .06);
    frame((action.effectAt + action.recoverAt) / 2); near(named(actor, 'left-thigh').rotation.x, Math.PI / 4); near(named(actor, 'left-shin').rotation.x, -Math.PI / 4);
    assert.equal(getActionPose(action, action.effectAt + .1).crouch, 0, 'boarding is not a giant-style squat overlay');
    frame(action.endAt); near(named(actor, 'left-thigh').rotation.x, Math.PI / 2);
    const palms = [actor.getHandPosition('right'), hands.getHandPosition('right')];
    actor.update(0, { seated: true, time: action.endAt }); hands.update(0, { active: true, seated: true, time: action.endAt });
    assert.equal(hands.group.visible, true);
    near(actor.getHandPosition('right').distanceTo(palms[0]), 0); near(hands.getHandPosition('right').distanceTo(palms[1]), 0);
    for (const mesh of gripMeshes) near(mesh.morphTargetInfluences[mesh.morphTargetDictionary.Grip], .12, 1e-9);
    const marker = new THREE.Vector3(...RIDE_HAND_TARGETS.right), axis = new THREE.Vector3(1, 0, 0);
    actor.update(0, { action, time: action.endAt, handTargets: { right: marker }, gripAxis: axis });
    hands.update(0, { active: true, action, time: action.endAt, handTargets: { right: marker.clone().add(hands.group.position) }, gripAxis: axis });
    for (const mesh of gripMeshes) near(mesh.morphTargetInfluences[mesh.morphTargetDictionary.Grip], .12, 1e-9);
    // A newly supplied physical grip is a semantic IK entry. Its fingers now
    // close from the displayed relaxed hand, rather than snapping at dt=0.
    for (let i = 1; i <= 8; i++) {
      const time = action.endAt + i * .02;
      actor.update(.02, { action, time, handTargets: { right: marker }, gripAxis: axis });
      hands.update(.02, { active: true, action, time, handTargets: { right: marker.clone().add(hands.group.position) }, gripAxis: axis });
    }
    for (const group of [actor.group, hands.group]) for (const side of ['left', 'right']) {
      named({group}, side + '-forearm').traverse(mesh => { if (mesh.morphTargetDictionary?.Grip !== undefined) near(mesh.morphTargetInfluences[mesh.morphTargetDictionary.Grip], side === 'right' ? .9 : .12); });
    }
    assert.deepEqual(actor.group.position.toArray(), [0, 0, 0], 'the animator never moves the authoritative foot root');
  } finally { actor.dispose(); hands.dispose(); disposeSkeletonArt(); }
});

test('leaving releases the fingers before standing and FP/TP arms sample the same absolute transfer rather than frame history', () => {
  const actor = createSkeleton(), hands = createFirstPersonHands(new THREE.PerspectiveCamera()), leave = createAction('ride-leave', 200);
  for (const time of [leave.startAt, leave.effectAt, (leave.effectAt + leave.recoverAt) / 2, leave.recoverAt, leave.endAt]) {
    actor.update(0, { action: leave, seated: true, time }); hands.update(0, { active: true, seated: true, action: leave, time });
    const transfer = getRideTransferState(leave, time);
    near(named(actor, 'left-thigh').rotation.x, transfer.seatBlend * Math.PI / 2);
    for (const name of ['left-upper-arm', 'right-upper-arm', 'left-forearm', 'right-forearm']) {
      const a = named(actor, name).quaternion, b = named(hands, name).quaternion;
      assert.ok(a.angleTo(b) < 1e-7, name);
    }
    if (time === leave.effectAt) { near(transfer.grip, 0); near(transfer.seatBlend, 1); }
  }
  actor.update(0, { seated: false, time: leave.endAt }); near(named(actor, 'left-thigh').rotation.x, 0); near(named(actor, 'left-shin').rotation.x, 0);
  actor.dispose(); hands.dispose();
});

test('cancelling a partially mounted ride starts leaving from that actual pose, without a full seated-frame jump', () => {
  const actor = createSkeleton(), board = createAction('ride-board', 300), time = board.effectAt + .18;
  actor.update(0, { action: board, time }); const before = joints(actor).map(joint => joint.quaternion.clone());
  const partial = getRideTransferState(board, time);
  const leave = createAction('ride-leave', time, { initialSeatBlend: partial.seatBlend, initialGrip: partial.grip, initialHandWeight: partial.handWeight });
  actor.update(0, { action: leave, time });
  joints(actor).forEach((joint, index) => assert.ok(joint.quaternion.angleTo(before[index]) < 1e-7, joint.name));
  actor.update(0, { action: leave, time: leave.endAt }); near(named(actor, 'left-thigh').rotation.x, 0); actor.dispose();
});

test('transfer boundaries are continuous, late frames reproduce the same pose, and no meshes are created while animating', () => {
  for (const kind of ['ride-board', 'ride-leave']) {
    const actor = createSkeleton(), late = createSkeleton(), action = createAction(kind, 400), geometry = new Set();
    actor.group.traverse(node => { if (node.isMesh) geometry.add(node.geometry); });
    const sample = (model, time) => { model.update(0, { action, time }); model.group.updateMatrixWorld(true); model.group.traverse(node => assert.ok(node.matrixWorld.elements.every(Number.isFinite), node.name)); return joints(model).map(joint => joint.quaternion.clone()); };
    for (const boundary of [action.startAt, action.effectAt, action.recoverAt, action.endAt]) {
      // Fresh rigs inspect the unchanged authored absolute pose at each seek;
      // live first-seen transitions are covered separately with elapsed dt.
      const beforeRig = createSkeleton(), afterRig = createSkeleton();
      try {
        const before = sample(beforeRig, boundary - .0001), after = sample(afterRig, boundary + .0001);
        after.forEach((q, index) => assert.ok(q.angleTo(before[index]) < .004, `${kind} at ${boundary}`));
      } finally { beforeRig.dispose(); afterRig.dispose(); }
    }
    const time = action.effectAt + .31;
    sample(actor, action.startAt);
    for (let t = action.startAt + 1 / 120; t < time; t += 1 / 120) actor.update(1 / 120, { action, time: t });
    const a = sample(actor, time), b = sample(late, time);
    a.forEach((q, index) => assert.ok(q.angleTo(b[index]) < 1e-7));
    actor.group.traverse(node => { if (node.isMesh) assert.ok(geometry.has(node.geometry)); }); actor.dispose(); late.dispose();
  }
});
