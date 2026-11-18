import { Vector3 } from 'three';
import { createHarryAvatar } from './harry-avatar.js';

/** The headless 17c derivative shares the full body's rig, materials and clock. */
export function createHarryFirstPersonHands(camera, { character, broom, profile, poseProfile, firstPersonProfile }) {
  if (!camera?.isCamera || firstPersonProfile?.sourcePins?.['harry-player-candidate.glb'] !== profile?.glbSha256
      || poseProfile?.glbSha256 !== profile?.glbSha256
      || !firstPersonProfile?.same56BindingRestAndAuthoredNeutral
      || firstPersonProfile.actualExported?.actualExportedJointCount !== profile.actualExportedRestJoints?.length)
    throw new Error('Harry first-person derivative/source profile mismatch');
  const firstProfile = { ...profile, glbSha256: firstPersonProfile.glbSha256,
    actualExportedRestJoints: firstPersonProfile.actualExported.actualExportedRestJoints };
  const avatar = createHarryAvatar({ character, broom, profile: firstProfile,
    poseProfile: { ...poseProfile, glbSha256: firstPersonProfile.glbSha256 } });
  const group = avatar.group;
  group.name = 'harry-first-person-body'; group.position.set(0, -profile.eyeHeight, 0); group.visible = false;
  camera.add(group);
  group.traverse(node => { if (node.isMesh) node.castShadow = false; });
  const frame = group.getObjectByName('harry-nimbus-flight-frame');
  const summon = group.getObjectByName('harry-nimbus-summon-mesh');
  const leftGrip = group.getObjectByName('harry-full-size-left-grip');
  const rightGrip = group.getObjectByName('harry-full-size-right-grip');
  const point = new Vector3(), direction = new Vector3();
  // Keep the torso beneath the eye instead of putting the upper back in front
  // of the camera. Only the native broom/grip frame moves into the hand view.
  const broomOffset = new Vector3(0, .4, -.26);
  let view = { active: false, bank: 0, moving: false };
  const diagnostics = avatar.getDiagnostics(); diagnostics.firstPersonReplacement = true;
  diagnostics.limitations = diagnostics.limitations.filter(line => !line.startsWith('First-person replacement art'));
  return {
    group,
    getHandPosition: avatar.getHandPosition,
    getHandQuaternion: avatar.getHandQuaternion,
    getHandGrip: avatar.getHandGrip,
    getDiagnostics: avatar.getDiagnostics,
    // The same native Nimbus and its own grip IK are used in both views. No
    // camera-space target is echoed back into its source one frame later.
    broomView: {
      root: frame,
      getHandTargets() { return null; },
      getGripAxis() {
        leftGrip.getWorldPosition(point); rightGrip.getWorldPosition(direction);
        return direction.sub(point).normalize();
      },
      update(active, time, bank = 0, moving = false) { view = { active: !!active, bank, moving }; },
      dispose() {},
    },
    update(dt, options = {}) {
      const handTargets = options.handTargets ? {} : null;
      if (handTargets) for (const side of ['left', 'right']) {
        const value = options.handTargets[side]; if (!value) continue;
        point.set(value.x ?? value[0], value.y ?? value[1], value.z ?? value[2]);
        camera.localToWorld(point); group.worldToLocal(point); handTargets[side] = point.clone();
      }
      avatar.update(dt, { ...options, handTargets, broomOffset, flightBank: view.bank, flightMoving: view.moving });
      group.visible = Boolean(options.active);
      frame.visible = group.visible && view.active;
      // An external seat or photo camera can hide the whole first-person rig.
      if (!group.visible) summon.visible = false;
    },
    dispose: avatar.dispose,
  };
}
