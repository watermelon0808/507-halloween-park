import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createHarryFirstPersonHands } from '../src/world-v1/harry-first-person.js';
import { createAction } from '../src/action-rules.js';

const root = new URL('../assets/production/player-harry-nimbus-k/', import.meta.url);
const json = path => JSON.parse(fs.readFileSync(new URL(path, root)));
async function geometry(path) {
  const bytes = fs.readFileSync(new URL(path, root)), length = bytes.readUInt32LE(12);
  const data = JSON.parse(bytes.subarray(20, 20 + length));
  function strip(value) { if (!value || typeof value !== 'object') return;
    for (const key of Object.keys(value)) { if (/texture$/i.test(key)) delete value[key]; else strip(value[key]); } }
  data.images = []; data.textures = []; data.materials?.forEach(strip);
  data.buffers[0].uri = 'data:application/octet-stream;base64,' + bytes.subarray(28 + length).toString('base64');
  return new GLTFLoader().parseAsync(JSON.stringify(data), '');
}

test('actual headless Harry shares actions, camera targets, native Nimbus and owned skeletons', async t => {
  globalThis.ProgressEvent ??= class { constructor(type, values) { Object.assign(this, { type }, values); } };
  const character = await geometry('harry-01/attempt17c-first-person01/harry-first-person-candidate.glb');
  const broom = await geometry('nimbus-01/attempt05/nimbus-2000-flight-candidate.glb');
  const profile = json('harry-01/attempt17c/runtime-three-profile.json');
  const poseProfile = json('harry-01/attempt17c/pose-contact-three-profile.json');
  const firstPersonProfile = json('harry-01/attempt17c-first-person01/first-person-profile.json');
  const camera = new PerspectiveCamera(62, 16 / 9, .05, 1000);
  camera.position.set(14, 4, -6); camera.rotation.set(.1, .7, 0); camera.updateMatrixWorld();
  const options = { character, broom, profile, poseProfile, firstPersonProfile };
  assert.throws(() => createHarryFirstPersonHands(camera, { ...options, firstPersonProfile: { ...firstPersonProfile, same56BindingRestAndAuthoredNeutral: false } }), /derivative\/source profile mismatch/);
  const actor = createHarryFirstPersonHands(camera, options);
  try {
    const prototypes = new Set(); character.scene.traverse(node => { if (node.isSkinnedMesh) prototypes.add(node.skeleton); });
    actor.group.traverse(node => { if (node.isSkinnedMesh && node.name.startsWith('Harry')) assert.ok(!prototypes.has(node.skeleton)); });
    assert.equal(actor.getDiagnostics().firstPersonReplacement, true);
    assert.equal(actor.group.visible, false);
    assert.equal(actor.group.position.z, 0, 'camera framing must not push the torso in front of the eye');
    for (const kind of ['jump', 'element-fire', 'element-water', 'element-lightning']) {
      const action = Object.freeze(createAction(kind, 10)); const before = JSON.stringify(action);
      for (let frame = 0; frame < 120; frame++) actor.update(1 / 60, { active: true, moving: true, running: true, action, time: 10 + frame / 60 });
      for (const side of ['left', 'right']) {
        assert.ok(actor.getHandPosition(side).toArray().every(Number.isFinite));
        assert.ok(actor.getHandQuaternion(side).toArray().every(Number.isFinite));
      }
      assert.equal(JSON.stringify(action), before);
    }
    const targets = { left: new Vector3(-.18, -.35, -.45), right: new Vector3(.18, -.35, -.45) };
    for (let frame = 0; frame < 180; frame++) actor.update(1 / 60, { active: true, handTargets: targets, time: 30 + frame / 60 });
    for (const side of ['left', 'right']) {
      const actual = camera.worldToLocal(actor.getHandPosition(side)), error = actual.distanceTo(targets[side]);
      assert.ok(error < 2e-4, `camera-space ${side} target error ${error}, actual ${actual.toArray()}, wanted ${targets[side].toArray()}`);
    }
    actor.broomView.update(true, 40, .3, true);
    assert.equal(actor.broomView.getHandTargets(), null);
    for (let frame = 0; frame < 180; frame++) actor.update(1 / 60, { active: true, broom: true, time: 40 + frame / 60 });
    const projected = {};
    for (const side of ['left', 'right']) {
      const marker = actor.group.getObjectByName(`harry-full-size-${side}-grip`);
      assert.ok(actor.getHandPosition(side).distanceTo(marker.getWorldPosition(new Vector3())) < 2e-4);
      projected[side] = actor.getHandPosition(side).project(camera).toArray();
      assert.ok(Math.abs(projected[side][0]) < 1 && Math.abs(projected[side][1]) < .95, 'native shaft grips stay inside the camera');
    }
    assert.ok(actor.broomView.root.visible);
    const fire = Object.freeze(createAction('element-fire', 50));
    for (let frame = 0; frame < 72; frame++) actor.update(1 / 60, { active: true, broom: true, action: fire, time: 50 + frame / 60 });
    const distanceToGrip = side => actor.getHandPosition(side).distanceTo(actor.group.getObjectByName(`harry-full-size-${side}-grip`).getWorldPosition(new Vector3()));
    assert.ok(distanceToGrip('right') > .08, 'native first-person fire releases the casting hand');
    assert.ok(distanceToGrip('left') < 2e-4, 'native first-person fire retains the support hand');
    for (let frame = 0; frame < 180; frame++) actor.update(1 / 60, { active: true, broom: true, action: fire, time: 51.2 + frame / 60 });
    for (const side of ['left', 'right']) assert.ok(distanceToGrip(side) < 2e-4, 'recovery restores the same native shaft grips');
    actor.update(1 / 60, { active: false, broom: true, time: 44 }); assert.equal(actor.group.visible, false);
    t.diagnostic(JSON.stringify({ projectedGrips: projected, scope: 'Actual GLTFLoader geometry/rig, CPU only; texture pixels and browser framing require visual review.' }));
  } finally { actor.dispose(); }
  assert.equal(camera.getObjectByName('harry-first-person-body'), undefined);
});
