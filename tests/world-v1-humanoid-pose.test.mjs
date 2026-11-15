import test from 'node:test';
import assert from 'node:assert/strict';
import { Object3D, Bone, Matrix4, Quaternion, Vector3 } from 'three';
import { captureHumanoidDriverRest, createHumanoidPoseBridge } from '../src/world-v1/humanoid-pose.js';

function fixture() {
  const scene = new Object3D(), driverRoot = new Object3D(), root = new Object3D();
  scene.add(driverRoot, root);
  const shoulder = new Object3D(), elbow = new Object3D();
  shoulder.position.set(.3, 1.4, 0); elbow.position.set(0, -.3, 0);
  shoulder.rotation.z = .15; elbow.rotation.y = -.12;
  driverRoot.add(shoulder); shoulder.add(elbow);
  const pelvis = new Bone(), upper = new Bone(), lower = new Bone();
  pelvis.position.y = .8; pelvis.rotation.y = .2;
  upper.position.set(.2, .4, 0); upper.rotation.set(.1, .3, Math.PI);
  lower.position.y = .25; lower.rotation.x = -.2;
  root.add(pelvis); pelvis.add(upper); upper.add(lower);
  scene.updateWorldMatrix(true, true);
  return { scene, driverRoot, root, shoulder, elbow, pelvis, upper, lower };
}
const closeVector = (a, b, message) => assert.ok(a.distanceTo(b) < 1e-10, message);
const closeRotation = (a, b, message) => assert.ok(1 - Math.abs(a.dot(b)) < 1e-11, message);
function relative(node, root) {
  root.updateWorldMatrix(true, true);
  return new Matrix4().multiplyMatrices(root.matrixWorld.clone().invert(), node.matrixWorld);
}
function rotation(matrix) { const q = new Quaternion(); matrix.decompose(new Vector3(), q, new Vector3()); return q; }

test('different authored rest axes and limb lengths preserve the neutral bind pose', () => {
  const f = fixture(), rest = captureHumanoidDriverRest(f.driverRoot, [f.shoulder, f.elbow]);
  const before = [f.pelvis, f.upper, f.lower].map(n => n.matrixWorld.clone());
  const bridge = createHumanoidPoseBridge({ root: f.root, driverRoot: f.driverRoot, driverRest: rest,
    bindings: [{ bone: f.lower, source: f.elbow }, { bone: f.upper, source: f.shoulder }] });
  bridge.update(); f.root.updateWorldMatrix(true, true);
  assert.equal(bridge.boneCount, 2);
  [f.pelvis, f.upper, f.lower].forEach((n, i) => n.matrixWorld.elements.forEach((v, j) => assert.ok(Math.abs(v - before[i].elements[j]) < 1e-10)));
});

test('late model attachment uses saved neutral driver rest and model-space rotations', () => {
  const f = fixture(), rest = captureHumanoidDriverRest(f.driverRoot, [f.shoulder, f.elbow]);
  const targetRest = [f.upper, f.lower].map(n => rotation(relative(n, f.root)));
  f.driverRoot.position.set(30, 7, -16); f.driverRoot.rotation.set(.3, -.8, .2); f.driverRoot.scale.set(2, 3, 4);
  f.root.position.set(-20, 9, 12); f.root.rotation.set(-.5, .6, .3); f.root.scale.set(3, 2, 4);
  f.shoulder.rotation.x += .7; f.elbow.rotation.z -= .4;
  const bridge = createHumanoidPoseBridge({ root: f.root, driverRoot: f.driverRoot, driverRest: rest,
    bindings: [{ bone: f.lower, source: f.elbow }, { bone: f.upper, source: f.shoulder }] });
  // Bridge bind capture is target-local; target's world transform is independent.
  const rootBefore = f.root.matrix.clone();
  bridge.update(); f.root.updateWorldMatrix(true, true);
  for (const [i, node] of [f.upper, f.lower].entries()) {
    const source = i ? f.elbow : f.shoulder;
    const wanted = rotation(relative(source, f.driverRoot)).multiply(rotation(rest.get(source)).invert()).multiply(targetRest[i]);
    closeRotation(rotation(relative(node, f.root)), wanted, 'target follows world rotation delta in its own model space');
  }
  assert.deepEqual(f.root.matrix.elements, rootBefore.elements, 'animation does not move the player root');
});

test('explicit pelvis translation is converted through a rotated authored parent', () => {
  const f = fixture();
  f.pelvis.rotation.set(.2, -.4, .8); f.scene.updateWorldMatrix(true, true);
  const rest = captureHumanoidDriverRest(f.driverRoot, [f.shoulder]);
  const targetPosition = new Vector3().setFromMatrixPosition(relative(f.upper, f.root));
  const bridge = createHumanoidPoseBridge({ root: f.root, driverRoot: f.driverRoot, driverRest: rest, translationScale: .8,
    bindings: [{ bone: f.upper, source: f.shoulder, translate: true }] });
  f.shoulder.position.add(new Vector3(.1, .2, -.3));
  bridge.update(); f.root.updateWorldMatrix(true, true);
  closeVector(new Vector3().setFromMatrixPosition(relative(f.upper, f.root)), targetPosition.add(new Vector3(.08, .16, -.24)));
});

test('bridge rejects missing rest, duplicate target bones and out-of-root nodes', () => {
  const f = fixture(), rest = captureHumanoidDriverRest(f.driverRoot, [f.shoulder]);
  const make = bindings => createHumanoidPoseBridge({ root: f.root, driverRoot: f.driverRoot, driverRest: rest, bindings });
  assert.throws(() => make([{ bone: f.upper, source: f.elbow }]), /Invalid or duplicate/);
  assert.throws(() => make([{ bone: f.upper, source: f.shoulder }, { bone: f.upper, source: f.shoulder }]), /Invalid or duplicate/);
  assert.throws(() => make([{ bone: new Bone(), source: f.shoulder }]), /descend/);
  const outside = new Object3D(), outsideRest = captureHumanoidDriverRest(outside, [outside]);
  rest.set(outside, new Matrix4());
  assert.throws(() => make([{ bone: f.upper, source: outside }]), /driver node must descend/);
  assert.throws(() => createHumanoidPoseBridge({ root: f.root, driverRoot: f.driverRoot, driverRest: outsideRest,
    bindings: [{ bone: f.upper, source: outside }] }), /different driver root/);
});

test('unmapped twist bones between mapped joints use the current parent pose', () => {
  const f = fixture(), twist = new Bone();
  f.upper.remove(f.lower); f.upper.add(twist); twist.add(f.lower);
  twist.position.y = .08; twist.rotation.z = .3;
  const rest = captureHumanoidDriverRest(f.driverRoot, [f.shoulder, f.elbow]);
  const targetRest = rotation(relative(f.lower, f.root));
  const bridge = createHumanoidPoseBridge({ root: f.root, driverRoot: f.driverRoot, driverRest: rest,
    bindings: [{ bone: f.upper, source: f.shoulder }, { bone: f.lower, source: f.elbow }] });
  f.shoulder.rotation.x += Math.PI / 2;
  bridge.update(); f.root.updateWorldMatrix(true, true);
  const wanted = rotation(relative(f.elbow, f.driverRoot)).multiply(rotation(rest.get(f.elbow)).invert()).multiply(targetRest);
  closeRotation(rotation(relative(f.lower, f.root)), wanted, 'helper matrix must include this frame upper-arm motion');
});

test('internal nonuniform or singular bone scale is rejected without rejecting scaled world roots', () => {
  for (const scale of [[2, 1, 1], [0, 1, 1]]) {
    const f = fixture(), rest = captureHumanoidDriverRest(f.driverRoot, [f.shoulder]);
    f.pelvis.scale.set(...scale);
    assert.throws(() => createHumanoidPoseBridge({ root: f.root, driverRoot: f.driverRoot, driverRest: rest,
      bindings: [{ bone: f.upper, source: f.shoulder }] }), /applied uniform positive scale/);
  }
});

test('a bone used as the avatar root cannot be driven by its own binding', () => {
  const driverRoot = new Object3D(), source = new Object3D(), root = new Bone();
  driverRoot.add(source);
  const rest = captureHumanoidDriverRest(driverRoot, [source]);
  assert.throws(() => createHumanoidPoseBridge({ root, driverRoot, driverRest: rest,
    bindings: [{ bone: root, source }] }), /Invalid or duplicate/);
});
