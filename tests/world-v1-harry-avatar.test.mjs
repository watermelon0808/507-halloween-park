import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createHarryAvatar } from '../src/world-v1/harry-avatar.js';
import { createAction } from '../src/action-rules.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const world = node => node.getWorldPosition(new Vector3());
const poseSignature = root => {
  const result = []; root.traverse(node => { if (node.isBone) result.push([node.name, node.position.toArray(), node.quaternion.toArray(), node.scale.toArray()]); });
  return result;
};
const get = (avatar, name) => avatar.group.getObjectByName(name);
const rootTransform = group => [group.position.toArray(), group.quaternion.toArray(), group.scale.toArray()];

for (const revision of ['attempt08', 'attempt15', 'attempt16d3-poses']) test(`actual Harry ${revision}/Nimbus05 adapter preserves action, grip, clone and profile contracts`, async t => {
  const directory = new URL(`../assets/production/player-harry-nimbus-k/harry-01/${revision}/`, import.meta.url);
  const profile = JSON.parse(fs.readFileSync(new URL('runtime-three-profile.json', directory)));
  const poseProfile = JSON.parse(fs.readFileSync(new URL('pose-contact-three-profile.json', directory)));
  const characterBytes = fs.readFileSync(new URL('harry-player-candidate.glb', directory));
  const nimbusBytes = fs.readFileSync(new URL('../assets/production/player-harry-nimbus-k/nimbus-01/attempt05/nimbus-2000-flight-candidate.glb', import.meta.url));
  assert.equal(hash(characterBytes), profile.glbSha256); assert.equal(profile.glbSha256, poseProfile.glbSha256);
  if (revision === 'attempt15') assert.equal(profile.glbSha256, 'e06fe1f85bc07ba74a3a26eb412c888decd1a8c33c0662e7d41ecc5a28fa23f3');
  if (revision === 'attempt16d3-poses') assert.equal(profile.glbSha256, '67aa73050adabe8219cd0f68f7ee135961a46e38b28a6e316ed2b86e78282cf3');
  const oldBitmap = globalThis.createImageBitmap, oldSelf = globalThis.self;
  const avatars = [];
  let character, nimbus;
  try {
    globalThis.self = globalThis;
    // CPU-only GLTFLoader parses the REAL geometry, skins, inverse binds and
    // hierarchy. Header sizes stand in for image decode; no pixel/GPU claim.
    globalThis.createImageBitmap = async blob => {
      const bytes = Buffer.from(await blob.arrayBuffer()); assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
      return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), close() {} };
    };
    const loader = new GLTFLoader();
    const parse = bytes => loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    character = await parse(characterBytes); nimbus = await parse(nimbusBytes);
    assert.throws(() => createHarryAvatar({ character, broom: nimbus, profile,
      poseProfile: { ...poseProfile, glbSha256: '0'.repeat(64) } }), /profile identity mismatch/);
    const other = revision === 'attempt08' ? 'attempt15' : 'attempt08';
    const otherBase = new URL(`../assets/production/player-harry-nimbus-k/harry-01/${other}/`, import.meta.url);
    const otherProfile = JSON.parse(fs.readFileSync(new URL('runtime-three-profile.json', otherBase)));
    const otherPose = JSON.parse(fs.readFileSync(new URL('pose-contact-three-profile.json', otherBase)));
    assert.throws(() => createHarryAvatar({ character, broom: nimbus, profile: otherProfile, poseProfile: otherPose }),
      /skeleton\/rest profile mismatch/, 'matching stale profile hashes cannot hide actual same-name finger rest changes');
    const changedRest = character.scene.clone(true), changedFinger = changedRest.getObjectByName(Object.keys(poseProfile.fingerGripLocalDeltas)[0]);
    changedFinger.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), .02));
    assert.throws(() => createHarryAvatar({ character: changedRest, broom: nimbus, profile, poseProfile }), /skeleton\/rest profile mismatch/);
    const sourcePose = poseSignature(character.scene), sourceGeometry = new Set(), sourceMaterials = new Set(), sourceSkeletons = new Set();
    let sourceDisposals = 0;
    character.scene.traverse(node => {
      if (!node.isMesh) return;
      sourceGeometry.add(node.geometry); node.geometry.addEventListener('dispose', () => sourceDisposals++);
      for (const material of [node.material].flat()) { sourceMaterials.add(material); material.addEventListener('dispose', () => sourceDisposals++); }
      if (node.isSkinnedMesh) sourceSkeletons.add(node.skeleton);
    });
    const make = () => { const avatar = createHarryAvatar({ character, broom: nimbus, profile, poseProfile }); avatars.push(avatar); return avatar; };
    const avatar = make(), second = make(), diagnostics = avatar.getDiagnostics();
    assert.equal(diagnostics.fingerBones, 30); assert.equal(diagnostics.robeHelpers, 4); assert.equal(diagnostics.firstPersonReplacement, false);
    assert.ok(diagnostics.translationScale > .7 && diagnostics.translationScale < .9);
    let realVertices = 0;
    avatar.group.traverse(node => {
      if (!node.isSkinnedMesh) return;
      realVertices += node.geometry.attributes.position.count;
      assert.ok(sourceGeometry.has(node.geometry));
      for (const material of [node.material].flat()) assert.ok(sourceMaterials.has(material));
      assert.ok(!sourceSkeletons.has(node.skeleton));
      assert.ok(node.skeleton.bones.every(bone => !character.scene.getObjectById(bone.id)), 'per-instance bones must be cloned');
    });
    assert.ok(realVertices > 10000, 'actual continuous authored skin, not dummy transforms');
    assert.equal(get(avatar, 'skeleton-player').visible, false, 'the old geometry is only a hidden motion driver');
    for (const [side, suffix] of [['left', 'L'], ['right', 'R']]) {
      const shoulder = get(avatar, profile.boneMap[`upperArm.${suffix}`]), elbow = get(avatar, profile.boneMap[`forearm.${suffix}`]);
      const direction = world(elbow).sub(world(shoulder)).normalize();
      assert.ok(direction.dot(new Vector3(0, -1, 0)) > .99, `${side} must leave the authored A-pose: ${direction.toArray()}`);
    }
    const pelvis = get(avatar, profile.boneMap.hips), restPelvis = world(pelvis);
    const authoredPelvis = world(character.scene.getObjectByName(profile.boneMap.hips));
    assert.ok(restPelvis.distanceTo(authoredPelvis) < 2e-5,
      `neutral hip must remain at the real authored pelvis ${authoredPelvis.toArray()}, got ${restPelvis.toArray()}`);
    assert.equal(get(avatar, 'harry-driver-true-hip').position.y, .95);
    const seat = get(avatar, 'harry-nimbus-seat'); assert.ok(Math.abs(world(seat).y - .79) < 1e-8);
    const baseline = rootTransform(avatar.group), secondPose = poseSignature(second.group);
    const jump = Object.freeze(createAction('jump', 10));
    const jumpSnapshot = JSON.stringify(jump);
    for (let i = 0; i < 85; i++) avatar.update(1 / 60, { moving: true, running: true, action: jump, time: 10 + i / 60 });
    assert.deepEqual(rootTransform(avatar.group), baseline); assert.equal(JSON.stringify(jump), jumpSnapshot);
    assert.deepEqual(poseSignature(second.group), secondPose, 'one avatar cannot animate another instance');
    avatar.group.position.set(11, 4, -8); avatar.group.rotation.y = 1.2;
    const movedRoot = rootTransform(avatar.group);
    for (let i = 0; i < 180; i++) avatar.update(1 / 60, { broom: true, flightMoving: true, flightBank: .3, time: 30 + i / 60 });
    assert.deepEqual(rootTransform(avatar.group), movedRoot, 'adapter animation cannot change the physical player transform');
    assert.deepEqual(avatar.group.scale.toArray(), [1, 1, 1], 'Harry is not enlarged to reach the broom');
    const reference = get(avatar, 'harry-nimbus-full-size-reference'), meshScale = get(avatar, 'harry-nimbus-summon-mesh');
    assert.deepEqual(reference.scale.toArray(), [1, 1, 1]); assert.equal(meshScale.visible, true);
    const markerLeft = get(avatar, 'harry-full-size-left-grip'), markerRight = get(avatar, 'harry-full-size-right-grip');
    assert.ok(Math.abs(world(markerLeft).distanceTo(world(markerRight)) - poseProfile.actualNimbusContact.longitudinalGripSeparationMeters) < 2e-6);
    for (const side of ['left', 'right']) {
      const result = diagnostics.ik[side]; assert.ok(result); assert.equal(result.clamped, false);
      const marker = side === 'left' ? markerLeft : markerRight;
      const error = avatar.getHandPosition(side).distanceTo(world(marker));
      assert.ok(error < 2e-5, `${side} real palm grip error ${error}; hand=${avatar.getHandPosition(side).toArray()}; marker=${world(marker).toArray()}; IK=${JSON.stringify(result)}`);
      assert.ok(result.beforeForearmRollError < 2e-5, 'IK must already hit before pronation redistribution');
      assert.ok(Math.abs(result.error - error) < 2e-6, 'diagnostic error must describe actual post-roll hand position');
    }
    const fingerName = Object.keys(poseProfile.fingerGripLocalDeltas)[0], robeName = Object.keys(poseProfile.robeRideDrivers.localDeltaWXYZ)[0];
    assert.ok(get(avatar, fingerName).quaternion.angleTo(character.scene.getObjectByName(fingerName).quaternion.clone().normalize()) > .3);
    assert.ok(get(avatar, robeName).quaternion.angleTo(character.scene.getObjectByName(robeName).quaternion.clone().normalize()) > .3);
    // An active cast keeps the exact shared action object and absolute timeline.
    const fire = Object.freeze(createAction('element-fire', 40));
    const fireSnapshot = JSON.stringify(fire);
    for (let i = 0; i < 60; i++) avatar.update(1 / 60, { broom: true, moving: true, action: fire, time: 40 + i / 60 });
    assert.equal(JSON.stringify(fire), fireSnapshot); assert.deepEqual(rootTransform(avatar.group), movedRoot);
    const rails = { left: new Vector3(-.16, 1.1, -.3), right: new Vector3(.16, 1.1, -.3) };
    const gripAxis = new Vector3(0, 0, -1).transformDirection(avatar.group.matrixWorld);
    const shownBeforeRail = ['L', 'R'].flatMap(suffix => ['upperArm', 'forearm', 'hand'].map(key => get(avatar, profile.boneMap[`${key}.${suffix}`]).quaternion.clone()));
    avatar.update(0, { seated: true, handTargets: rails, gripAxis, time: 80 });
    let index = 0;
    for (const suffix of ['L', 'R']) for (const key of ['upperArm', 'forearm', 'hand'])
      assert.ok(get(avatar, profile.boneMap[`${key}.${suffix}`]).quaternion.angleTo(shownBeforeRail[index++]) < 1e-7,
        'new hand roles cannot snap the displayed joint at zero dt');
    for (let i = 0; i < 120; i++) avatar.update(1 / 60, { seated: true, handTargets: rails, handGrip: .9, gripAxis, time: 80 + (i + 1) / 60 });
    for (const side of ['left', 'right']) {
      const expected = avatar.group.localToWorld(rails[side].clone()), actual = avatar.getHandPosition(side);
      assert.ok(actual.distanceTo(expected) < 2e-5, 'actual ride rail target remains aligned under a rotated world root');
      assert.ok(Math.abs(diagnostics.ik[side].error - actual.distanceTo(expected)) < 1e-9);
    }
    // The independent full-size grip frame cannot collapse during summon.
    const takeoff = Object.freeze(createAction('broom-takeoff', 100));
    second.update(1 / 60, { action: takeoff, time: 100.02 });
    assert.ok(get(second, 'harry-nimbus-summon-mesh').scale.x < .1);
    const fullDistance = world(get(second, 'harry-full-size-left-grip')).distanceTo(world(get(second, 'harry-full-size-right-grip')));
    assert.ok(Math.abs(fullDistance - poseProfile.actualNimbusContact.longitudinalGripSeparationMeters) < 2e-6,
      'summon scale cannot shrink the actual revision-specific full-size contact points');
    assert.deepEqual(get(second, 'harry-nimbus-full-size-reference').scale.toArray(), [1, 1, 1]);
    const aiming = [make(), make()], fireActions = [.9, -.9].map(aimPitch => Object.freeze(createAction('element-fire', 140, { aimPitch })));
    const originals = fireActions.map(action => JSON.stringify(action));
    for (let frame = 0; frame < 180; frame++) for (const actor of aiming)
      actor.update(1 / 60, { broom: true, time: 130 + frame / 60 });
    for (let frame = 0; frame < 73; frame++) for (const [i, actor] of aiming.entries()) {
      actor.group.position.set(4 + frame * .005, 2, -3); actor.group.rotation.y = .6 + frame * .002;
      const before = rootTransform(actor.group);
      actor.update(1 / 60, { broom: true, moving: true, action: fireActions[i], time: 140 + frame / 60 });
      assert.deepEqual(rootTransform(actor.group), before);
    }
    const aimed = aiming.map(actor => actor.getHandPosition('right'));
    const castingEvidence = { revision, rightPitchSeparationMeters: aimed[0].distanceTo(aimed[1]),
      castingHandToGripMeters: aiming.map(actor => actor.getHandPosition('right').distanceTo(world(get(actor, 'harry-full-size-right-grip')))),
      supportHandToGripMeters: aiming.map(actor => actor.getHandPosition('left').distanceTo(world(get(actor, 'harry-full-size-left-grip')))) };
    assert.ok(aimed[0].distanceTo(aimed[1]) > .2, 'flying fire must retain genuinely different positive/negative pitch gestures');
    for (const actor of aiming) {
      assert.ok(actor.getHandPosition('right').distanceTo(world(get(actor, 'harry-full-size-right-grip'))) > .08,
        'casting hand must leave the broom instead of being overwritten by grip IK');
      assert.ok(actor.getHandPosition('left').distanceTo(world(get(actor, 'harry-full-size-left-grip'))) < 2e-4,
        'support hand must retain the broom grip');
    }
    const beforeAimChange = aiming[1].getHandPosition('right'), liveAim = Object.freeze({ ...fireActions[1], aimPitch: .6 });
    for (let frame = 0; frame < 18; frame++) aiming[1].update(1 / 60, { broom: true, action: liveAim, time: 141.22 + frame / 60 });
    assert.ok(aiming[1].getHandPosition('right').distanceTo(beforeAimChange) > .1, 'live aim changes must reach the actual visible hand within the same action');
    for (let frame = 0; frame < 180; frame++) for (const [i, actor] of aiming.entries())
      actor.update(1 / 60, { broom: true, action: fireActions[i], time: 141.6 + frame / 60 });
    for (const actor of aiming) for (const side of ['left', 'right'])
      assert.ok(actor.getHandPosition(side).distanceTo(world(get(actor, `harry-full-size-${side}-grip`))) < 2e-4,
        'recovery must smoothly restore both broom grips');
    assert.deepEqual(fireActions.map(action => JSON.stringify(action)), originals);
    t.diagnostic(JSON.stringify({ ...castingEvidence, scope: 'Actual CPU skin hierarchy/pose; image headers only, no GPU or hand-surface acceptance.' }));
    assert.deepEqual(poseSignature(character.scene), sourcePose, 'loaded authoring prototype bones remain untouched');
    avatar.dispose(); avatar.dispose();
    assert.equal(sourceDisposals, 0, 'disposing an avatar must not destroy shared prototype geometry/materials');
    assert.ok(character.scene.getObjectByName(profile.boneMap['hand.R']).isBone);
    assert.ok(second.getHandPosition('right').toArray().every(Number.isFinite));
  } finally {
    for (const avatar of avatars) avatar.dispose();
    globalThis.createImageBitmap = oldBitmap; globalThis.self = oldSelf;
  }
});
