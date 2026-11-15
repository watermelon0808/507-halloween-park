import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { Bone, Euler, Matrix4, Object3D, PropertyBinding, Quaternion, Vector3 } from 'three';
import { createTwoBoneIK } from '../src/world-v1/humanoid-ik.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const harryDir = new URL('../assets/production/player-harry-nimbus-k/harry-01/attempt07/', import.meta.url);
const profile = JSON.parse(fs.readFileSync(new URL('runtime-three-profile.json', harryDir)));
const harryBytes = fs.readFileSync(new URL('harry-player-candidate.glb', harryDir));
const broomBytes = fs.readFileSync(new URL('../assets/production/player-harry-nimbus-k/nimbus-01/attempt05/nimbus-2000-flight-candidate.glb', import.meta.url));
const jsonChunk = bytes => JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
const harry = jsonChunk(harryBytes), nimbus = jsonChunk(broomBytes);
const position = node => node.getWorldPosition(new Vector3());
const localPoint = (root, value) => root.localToWorld(value.clone());
const localDirection = (root, value) => value.clone().transformDirection(root.matrixWorld);
function modelRotation(node, root) {
  node.updateWorldMatrix(true, false);
  const matrix = new Matrix4().multiplyMatrices(root.matrixWorld.clone().invert(), node.matrixWorld);
  const q = new Quaternion(); matrix.decompose(new Vector3(), q, new Vector3()); return q.normalize();
}
function closeVector(a, b, tolerance = 1e-9) { assert.ok(a.distanceTo(b) < tolerance, `${a.toArray()} vs ${b.toArray()}`); }
function unchanged(node) {
  const before = { p: node.position.toArray(), q: node.quaternion.toArray(), s: node.scale.toArray() };
  return () => assert.deepEqual({ p: node.position.toArray(), q: node.quaternion.toArray(), s: node.scale.toArray() }, before);
}

// Reconstruct the REAL GLB node TRS hierarchy and skin joint types, without a
// renderer, texture loader, geometry stand-in or invented arm measurements.
function actualHarry(flight = true) {
  const actor = new Object3D(), pivot = new Object3D(), root = new Object3D(), broom = new Object3D();
  pivot.position.y = .95; pivot.rotation.x = flight ? -.55 : 0;
  root.position.y = -.95; broom.position.y = .95;
  actor.add(pivot, broom); pivot.add(root);
  const joints = new Set(harry.skins.flatMap(skin => skin.joints));
  const nodes = harry.nodes.map((row, index) => {
    const node = joints.has(index) ? new Bone() : new Object3D();
    node.name = PropertyBinding.sanitizeNodeName(row.name ?? '');
    if (row.matrix) {
      node.matrix.fromArray(row.matrix); node.matrix.decompose(node.position, node.quaternion, node.scale);
    } else {
      if (row.translation) node.position.fromArray(row.translation);
      if (row.rotation) node.quaternion.fromArray(row.rotation);
      if (row.scale) node.scale.fromArray(row.scale);
    }
    return node;
  });
  harry.nodes.forEach((row, i) => row.children?.forEach(child => nodes[i].add(nodes[child])));
  for (const index of harry.scenes[harry.scene ?? 0].nodes) root.add(nodes[index]);
  const grips = {};
  for (const side of ['left', 'right']) {
    const row = nimbus.nodes.find(node => node.name === `broom-grip-${side}`), marker = new Object3D();
    marker.position.fromArray(row.translation); broom.add(marker); grips[side] = marker;
  }
  actor.updateWorldMatrix(true, true);
  function arm(side) {
    const semantic = side === 'left' ? 'L' : 'R', get = key => root.getObjectByName(profile.boneMap[`${key}.${semantic}`]);
    return { root, upper: get('upperArm'), lower: get('forearm'), end: get('hand'),
      effector: root.getObjectByName(profile.handSockets[semantic]) };
  }
  return { actor, pivot, root, broom, grips, arm };
}

function generic(equalLengths = false) {
  const parent = new Object3D(), root = new Object3D(), upper = new Bone(), lower = new Bone(), end = new Bone(), effector = new Object3D();
  parent.add(root); root.add(upper); upper.add(lower); lower.add(end); end.add(effector);
  upper.position.set(.13, 1.2, .04); upper.rotation.set(.3, -.7, .4);
  lower.position.set(.31, 0, 0); lower.rotation.set(-.4, .6, .2);
  end.position.set(equalLengths ? .31 : .02, equalLengths ? 0 : .24, equalLengths ? 0 : .03);
  end.rotation.set(.4, .1, -.5); effector.position.set(.015, .03, .02);
  parent.updateWorldMatrix(true, true);
  return { parent, root, upper, lower, end, effector };
}

test('Harry07 actual exported axes, lengths, sockets and Nimbus05 grip spacing are verified', () => {
  assert.equal(hash(harryBytes), profile.glbSha256);
  const f = actualHarry(false);
  for (const side of ['left', 'right']) {
    const a = f.arm(side), suffix = side === 'left' ? 'L' : 'R';
    assert.ok(a.upper.isBone && a.lower.isBone && a.end.isBone && a.effector);
    const exported = profile.actualExportedRestJoints.find(row => row.name === profile.rawGltfBoneMap[`upperArm.${suffix}`]);
    closeVector(position(a.upper), new Vector3().fromArray(exported.restWorldPosition), 2e-6);
    const bind = profile.restBonesBlender.find(row => row.name === profile.rawGltfBoneMap[`upperArm.${suffix}`]);
    assert.ok(Math.abs(position(a.upper).distanceTo(position(a.lower)) - bind.length) < 1e-6);
    const forearm = profile.restBonesBlender.find(row => row.name === profile.rawGltfBoneMap[`forearm.${suffix}`]);
    assert.ok(Math.abs(position(a.lower).distanceTo(position(a.end)) - forearm.length) < 1e-6);
    assert.ok(Math.abs(a.upper.quaternion.w) < .9, 'authored rest axes are not identity or skeleton -Y');
    assert.ok(position(a.end).distanceTo(position(a.effector)) > .03);
  }
  closeVector(f.grips.left.position, new Vector3(0, .035, -.34), 1e-8);
  closeVector(f.grips.right.position, new Vector3(0, .035, -.50), 1e-8);
  assert.ok(Math.abs(position(f.grips.left).distanceTo(position(f.grips.right)) - .16) < 1e-8);
});

test('real Harry arms grip real Nimbus markers with wrist orientation and no avatar rescaling', () => {
  const f = actualHarry(), keepActor = unchanged(f.actor), keepRoot = unchanged(f.root), keepPivot = unchanged(f.pivot);
  for (const [side, sign] of [['left', -1], ['right', 1]]) {
    const a = f.arm(side), preserve = [a.upper, a.lower, a.end].map(n => ({ node: n, p: n.position.toArray(), s: n.scale.toArray() }));
    const ik = createTwoBoneIK(a), target = position(f.grips[side]);
    // Socket +X is the grip loop's axis; align it with the broom's longitudinal
    // +Z while deriving wrist rotation through the real socket's rest quaternion.
    const socketWantedWorld = f.broom.getWorldQuaternion(new Quaternion()).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2));
    const endRotation = f.root.getWorldQuaternion(new Quaternion()).invert().multiply(socketWantedWorld)
      .multiply(a.effector.quaternion.clone().normalize().invert()).normalize();
    const result = ik.solve({ target, pole: localDirection(f.root, new Vector3(sign, -.2, .15)), endRotation });
    assert.equal(result.clamped, false, `${side} is reachable in the actual leaning ride posture`);
    assert.ok(result.error < 2e-6, `${side} grip error ${result.error}`);
    closeVector(position(a.effector), target, 2e-6);
    assert.ok(modelRotation(a.end, f.root).angleTo(endRotation) < 2e-6);
    const socketAxis = new Vector3(1, 0, 0).transformDirection(a.effector.matrixWorld);
    assert.ok(Math.abs(socketAxis.dot(new Vector3(0, 0, 1).transformDirection(f.broom.matrixWorld))) > .999999);
    for (const item of preserve) {
      assert.deepEqual(item.node.position.toArray(), item.p); assert.deepEqual(item.node.scale.toArray(), item.s);
    }
  }
  keepActor(); keepRoot(); keepPivot();
});

test('Harry straight posture honestly clamps the farther grip instead of enlarging the model', () => {
  const f = actualHarry(false), a = f.arm('right'), keep = unchanged(f.root), ik = createTwoBoneIK(a), target = position(f.grips.right);
  const result = ik.solve({ target, pole: new Vector3(1, -.2, 0) });
  assert.equal(result.clamped, true);
  assert.ok(result.error > .02, `unreachable residual must be reported: ${result.error}`);
  assert.ok(result.targetDistance > result.maxReach);
  assert.equal(result.solvedDistance, result.maxReach);
  assert.ok(Math.abs(result.error - position(a.effector).distanceTo(target)) < 1e-12);
  keep();
});

test('actual Harry targets survive turning, translated roots and nonuniform external world transforms', () => {
  const f = actualHarry(), solvers = new Map(['left', 'right'].map(side => [side, createTwoBoneIK(f.arm(side))]));
  const untouched = [f.root, f.pivot].map(unchanged), previous = new Map();
  for (const yaw of [0, .7, Math.PI, -2.8]) {
    f.actor.position.set(18, 6, -23); f.actor.rotation.set(.12, yaw, -.08); f.actor.scale.set(1.3, .8, 1.1);
    f.actor.updateWorldMatrix(true, true);
    const keepWorld = unchanged(f.actor);
    for (const [side, sign] of [['left', -1], ['right', 1]]) {
      const arm = f.arm(side), result = solvers.get(side).solve({ target: position(f.grips[side]), pole: localDirection(f.root, new Vector3(sign, -.3, 0)) });
      assert.equal(result.clamped, false); assert.ok(result.error < 4e-6, `${side} yaw ${yaw}: ${result.error}`);
      const rotations = [arm.upper, arm.lower, arm.end].map(n => n.quaternion.clone());
      if (previous.has(side)) for (const [i, q] of rotations.entries()) assert.ok(q.angleTo(previous.get(side)[i]) < 5e-5);
      previous.set(side, rotations);
    }
    keepWorld();
  }
  untouched.forEach(check => check());
});

test('different rest axes and a sheared external root still solve actual socket offsets', () => {
  const f = generic();
  f.parent.position.set(-9, 3, 11); f.parent.rotation.set(.4, -.2, .1); f.parent.scale.set(1.2, .7, 1.4);
  f.root.position.set(2, 4, -3); f.root.rotation.set(-.3, .6, .2); f.root.scale.set(.8, 1.3, 1.1);
  f.parent.updateWorldMatrix(true, true);
  const preserve = [f.parent, f.root].map(unchanged), ik = createTwoBoneIK(f), shoulder = f.root.worldToLocal(position(f.upper));
  const target = localPoint(f.root, shoulder.clone().add(new Vector3(.12, -.26, -.2)));
  const endRotation = modelRotation(f.end, f.root).multiply(new Quaternion().setFromEuler(new Euler(.2, -.3, .4)));
  const result = ik.solve({ target, pole: localDirection(f.root, new Vector3(-1, -.2, .3)), endRotation });
  assert.equal(result.clamped, false); assert.ok(result.error < 1e-9, result.error);
  closeVector(position(f.effector), target);
  assert.ok(modelRotation(f.end, f.root).angleTo(endRotation) < 1e-7);
  preserve.forEach(check => check());
});

test('parallel-pole crossings retain a continuous elbow branch and reset permits the opposite branch', () => {
  // Use the actual wrist here so its shoulder-target line crosses the pole
  // exactly; an offset palm would follow a different, nonsingular wrist line.
  const f = generic(), ik = createTwoBoneIK({ ...f, effector: f.end }), shoulder = position(f.upper), pole = new Vector3(0, 1, 0);
  let previous;
  for (const angle of [-.02, -.01, -.001, 0, .001, .01, .02]) {
    const target = shoulder.clone().add(new Vector3(Math.sin(angle), Math.cos(angle), 0).multiplyScalar(.35));
    const result = ik.solve({ target, pole });
    assert.equal(result.clamped, false); assert.ok(result.error < 1e-9);
    if (previous) assert.ok(result.elbow.distanceTo(previous) < .02, 'pole singularity must not flip the elbow');
    previous = result.elbow.clone();
  }
  const target = shoulder.clone().add(new Vector3(0, 0, -.35));
  ik.reset(); const a = ik.solve({ target, pole: new Vector3(1, 0, 0) }).elbow.clone();
  const b = ik.solve({ target, pole: new Vector3(-1, 0, 0) }).elbow.clone();
  closeVector(a, b);
  ik.reset(); const c = ik.solve({ target, pole: new Vector3(-1, 0, 0) }).elbow.clone();
  assert.ok(a.distanceTo(c) > .2);
});

test('too-far and too-close targets report residual, preserve lengths and never fake a hit', () => {
  const f = generic(), ik = createTwoBoneIK({ ...f, effector: f.end }), shoulder = position(f.upper), lengths = [position(f.upper).distanceTo(position(f.lower)), position(f.lower).distanceTo(position(f.end))];
  for (const distance of [5, 0]) {
    const target = shoulder.clone().add(new Vector3(0, 0, -distance));
    const result = ik.solve({ target, pole: new Vector3(1, 0, 0) });
    assert.equal(result.clamped, true); assert.ok(result.error > .01);
    assert.ok(Math.abs(result.error - position(f.end).distanceTo(target)) < 1e-12);
    assert.ok(Math.abs(position(f.upper).distanceTo(position(f.lower)) - lengths[0]) < 1e-10);
    assert.ok(Math.abs(position(f.lower).distanceTo(position(f.end)) - lengths[1]) < 1e-10);
    closeVector(result.actual, result.solvedTarget);
  }
});

test('equal-length full fold and zero target direction remain finite without artificial reach error', () => {
  const f = generic(true), ik = createTwoBoneIK({ ...f, effector: f.end }), target = position(f.upper);
  const result = ik.solve({ target, pole: new Vector3(0, 0, 1) });
  assert.equal(result.clamped, false); assert.ok(result.error < 1e-10); assert.ok(result.solvedDistance < 1e-12);
  for (const joint of [f.upper, f.lower, f.end]) assert.ok(joint.quaternion.toArray().every(Number.isFinite));
});

test('zero weight preserves exact joint pose and partial blending reports the actual remaining error', () => {
  const f = generic(), ik = createTwoBoneIK(f), preserve = [f.upper, f.lower, f.end].map(unchanged);
  const target = position(f.upper).add(new Vector3(.1, -.2, -.2));
  const zero = ik.solve({ target, pole: new Vector3(-1, 0, 0), weight: 0 });
  preserve.forEach(check => check()); assert.ok(zero.error > .05);
  const unweightedError = zero.error, start = position(f.effector), before = f.upper.quaternion.clone();
  const partial = ik.solve({ target, pole: new Vector3(-1, 0, 0), weight: .5 });
  assert.equal(partial.clamped, false); assert.ok(partial.error > 1e-4);
  assert.ok(position(f.effector).distanceTo(start) > .02, 'partial IK must really move the effector');
  assert.ok(f.upper.quaternion.angleTo(before) > .05, 'partial IK must really rotate a joint');
  assert.ok(partial.error < unweightedError - .01, 'partial IK must reduce the real target residual');
  assert.ok(Math.abs(partial.error - position(f.effector).distanceTo(target)) < 1e-12);
});

test('invalid chain, nonuniform internal scale and nonfinite targets fail without moving joints', () => {
  const f = generic(), preserve = [f.root, f.upper, f.lower, f.end].map(unchanged), ik = createTwoBoneIK(f);
  assert.throws(() => createTwoBoneIK({ ...f, end: f.lower }), /Invalid two-bone/);
  assert.throws(() => createTwoBoneIK({ ...f, root: f.upper }), /Invalid two-bone/);
  assert.throws(() => ik.solve({ target: new Vector3(NaN, 0, 0) }), /Invalid IK target/);
  assert.throws(() => ik.solve({ target: new Vector3(), weight: 2 }), /Invalid IK target/);
  preserve.forEach(check => check());
  f.lower.scale.set(1, 2, 1);
  const keep = [f.upper, f.lower, f.end].map(unchanged);
  assert.throws(() => ik.solve({ target: new Vector3() }), /uniform positive scale/);
  keep.forEach(check => check());
});

test('neutral actual bone axes preserve rest rotations rather than replacing them with a fixed axis', () => {
  const f = generic(), quaternions = [f.upper, f.lower, f.end].map(node => node.quaternion.clone()), ik = createTwoBoneIK(f);
  const result = ik.solve({ target: position(f.effector), pole: position(f.lower).sub(position(f.upper)) });
  assert.ok(result.error < 1e-10); assert.equal(result.clamped, false);
  for (const [i, node] of [f.upper, f.lower, f.end].entries()) assert.ok(node.quaternion.angleTo(quaternions[i]) < 1e-7);
});

test('fixed twist/helper parents and a mirrored external world root are respected', () => {
  const f = generic(), twist = new Bone(), wristHelper = new Bone();
  f.upper.remove(f.lower); f.upper.add(twist); twist.add(f.lower);
  twist.position.set(.025, .01, .02); twist.rotation.set(.2, .3, -.1);
  f.lower.remove(f.end); f.lower.add(wristHelper); wristHelper.add(f.end);
  wristHelper.position.set(.015, 0, -.01); wristHelper.rotation.set(-.1, .2, .3);
  f.root.position.set(9, 4, -7); f.root.rotation.set(.2, -.8, .3); f.root.scale.set(-1.2, .9, 1.1);
  f.parent.updateWorldMatrix(true, true);
  const preserve = [twist, wristHelper, f.root].map(unchanged), ik = createTwoBoneIK(f);
  const shoulder = f.root.worldToLocal(position(f.upper)), target = localPoint(f.root, shoulder.add(new Vector3(.12, -.23, -.2)));
  const result = ik.solve({ target, pole: localDirection(f.root, new Vector3(-1, 0, .3)) });
  assert.equal(result.clamped, false); assert.ok(result.error < 1e-9, result.error);
  preserve.forEach(check => check());
});

test('reusing a previous result vector as target cannot turn a real residual into a fake zero', () => {
  const f = generic(), ik = createTwoBoneIK(f), target = position(f.upper).add(new Vector3(.1, -.2, -.2));
  const result = ik.solve({ target, pole: new Vector3(-1, 0, 0) }), alias = result.actual, requested = alias.clone();
  f.upper.rotation.z += .35;
  const next = ik.solve({ target: alias, pole: new Vector3(-1, 0, 0), weight: 0 });
  assert.ok(next.error > .01);
  assert.ok(Math.abs(next.error - next.actual.distanceTo(requested)) < 1e-12);
});
