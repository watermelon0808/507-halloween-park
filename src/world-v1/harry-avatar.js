import { Box3, Group, Matrix4, Object3D, PropertyBinding, Quaternion, Vector3 } from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { createSkeleton } from '../avatar.js';
import { getActionPose, isActionBusy } from '../action-rules.js';
import { captureHumanoidDriverRest, createHumanoidPoseBridge } from './humanoid-pose.js';
import { createTwoBoneIK } from './humanoid-ik.js';

const clamp = value => Math.max(0, Math.min(1, value));
const down = new Vector3(0, -1, 0), loopAxis = new Vector3(1, 0, 0);
const blenderToGame = new Matrix4().set(1,0,0,0, 0,0,1,0, 0,-1,0,0, 0,0,0,1);
const gameToBlender = blenderToGame.clone().invert();
function authorMatrix(rows) {
  return new Matrix4().multiplyMatrices(blenderToGame, new Matrix4().fromArray(rows.flat()).transpose()).multiply(gameToBlender);
}
function sceneOf(asset) { return asset?.scene ?? asset; }
function validateProfileRest(prototype, profile, poseProfile) {
  if (!/^[a-f0-9]{64}$/i.test(profile.glbSha256 ?? '')
      || poseProfile && poseProfile.glbSha256 !== profile.glbSha256
      || poseProfile?.rawProfileSha256 && profile.rawRigProfileSha256
        && poseProfile.rawProfileSha256 !== profile.rawRigProfileSha256)
    throw new Error('Harry runtime/pose profile identity mismatch');
  if (!Array.isArray(profile.actualExportedRestJoints) || !profile.actualExportedRestJoints.length)
    throw new Error('Harry profile requires actual exported rest matrices');
  prototype.updateWorldMatrix(true, true);
  const inverse = prototype.matrixWorld.clone().invert(), actual = new Matrix4(), expected = new Matrix4();
  let count = 0; prototype.traverse(node => { if (node.isBone) count++; });
  if (count !== profile.actualExportedRestJoints.length || !inverse.elements.every(Number.isFinite))
    throw new Error('Harry loaded skeleton/rest profile mismatch');
  for (const row of profile.actualExportedRestJoints) {
    const node = prototype.getObjectByName(PropertyBinding.sanitizeNodeName(row.name));
    const values = row.restWorldMatrixRows?.flat();
    if (!node?.isBone || values?.length !== 16 || !values.every(Number.isFinite))
      throw new Error('Harry loaded skeleton/rest profile mismatch: ' + row.name);
    expected.fromArray(values).transpose(); actual.multiplyMatrices(inverse, node.matrixWorld);
    // Float32 exported matrices differ from Three's composed TRS by ~2e-6.
    // Compare the full basis as well as position, so same-name PCA finger axes
    // from another revision cannot silently receive incompatible pose deltas.
    if (actual.elements.some((value, i) => !Number.isFinite(value) || Math.abs(value - expected.elements[i]) > 1e-5))
      throw new Error('Harry loaded skeleton/rest profile mismatch: ' + row.name);
  }
}

/** Shared Harry body adapter. Callers own loading and shared assets.
 * Pass the actual GLTFLoader scene, runtime-three-profile and, for08+, its
 * pose-contact-three-profile. Construct before sampling any gameplay pose.
 */
export function createHarryAvatar({ character, broom, profile, poseProfile = null, accent, npc = false }) {
  const prototype = sceneOf(character), broomPrototype = sceneOf(broom);
  if (!prototype?.isObject3D || !broomPrototype?.getObjectByName('BROOM_MODEL') || !profile?.boneMap
      || !Number.isFinite(profile.height) || profile.height <= 0 || !Number.isFinite(profile.eyeHeight))
    throw new Error('Harry candidate requires actual character, Nimbus and runtime profile');
  validateProfileRest(prototype, profile, poseProfile);
  const group = new Group(), model = cloneSkeleton(prototype), visual = cloneSkeleton(broomPrototype);
  group.name = npc ? 'harry-npc-candidate' : 'harry-player-candidate';
  group.userData.characterType = 'harry-potter-candidate';
  group.userData.eyeHeight = profile.eyeHeight;
  group.add(model);
  const bone = key => {
    const node = model.getObjectByName(profile.boneMap[key]);
    if (!node?.isBone) throw new Error('Harry runtime bone/profile mismatch: ' + key);
    return node;
  };
  const driver = createSkeleton({ accent, npc, authoredArt: false });
  driver.group.visible = false; group.add(driver.group);
  const body = driver.group.getObjectByName('skeleton-body'), head = driver.group.getObjectByName('skeleton-head');
  const driverFlight = driver.group.getObjectByName('skeleton-flight-rig');
  const legacyBroom = driver.group.getObjectByName('skeleton-broom');
  const measuredDriverHeight = new Box3().setFromObject(body).getSize(new Vector3()).y;
  const translationScale = profile.height / measuredDriverHeight;
  const hip = new Object3D(); hip.name = 'harry-driver-true-hip'; hip.position.y = .95; body.add(hip);
  group.updateWorldMatrix(true, true);
  const inverse = new Matrix4(), relative = new Matrix4(), q = new Quaternion(), parentQ = new Quaternion();
  const point = new Vector3(), other = new Vector3(), scale = new Vector3(), axis = new Vector3();
  function rotationInGroup(node, out) {
    node.updateWorldMatrix(true, false); inverse.copy(group.matrixWorld).invert();
    relative.multiplyMatrices(inverse, node.matrixWorld); relative.decompose(point, out, scale); return out.normalize();
  }
  function setModelRotation(node, wanted) {
    rotationInGroup(node.parent, parentQ);
    node.quaternion.copy(parentQ.invert()).multiply(wanted).normalize();
    node.updateMatrix(); node.updateWorldMatrix(false, false);
  }
  function directionBetween(a, b) {
    a.getWorldPosition(point); b.getWorldPosition(other);
    return axis.subVectors(other, point).transformDirection(inverse.copy(group.matrixWorld).invert());
  }
  const sides = [];
  const bindings = [{ bone: bone('hips'), source: hip, translate: true }, { bone: bone('chest'), source: body }, { bone: bone('head'), source: head }];
  for (const [name, suffix, sign] of [['left', 'L', -1], ['right', 'R', 1]]) {
    const upper = bone('upperArm.' + suffix), lower = bone('forearm.' + suffix), end = bone('hand.' + suffix);
    const dUpper = driver.group.getObjectByName(`skeleton-${name}-upper-arm`), dLower = driver.group.getObjectByName(`skeleton-${name}-forearm`);
    const dHand = driver.group.getObjectByName(`skeleton-${name}-hand-socket`);
    // Capture the driver's bind while its -Y limbs point along the authored
    // Harry limb directions. Its next normal update resets them downward: the
    // bridge then removes the A-pose instead of preserving it as runtime idle.
    q.setFromUnitVectors(down, directionBetween(upper, lower)); setModelRotation(dUpper, q);
    q.setFromUnitVectors(down, directionBetween(lower, end)); setModelRotation(dLower, q);
    bindings.push({ bone: upper, source: dUpper }, { bone: lower, source: dLower }, { bone: end, source: dHand });
    const thigh = bone('thigh.' + suffix), shin = bone('shin.' + suffix), foot = bone('foot.' + suffix);
    const dThigh = driver.group.getObjectByName(`skeleton-${name}-thigh`), dShin = driver.group.getObjectByName(`skeleton-${name}-shin`);
    // Natural leg angles and the authored Foot neutral already plant the real
    // sole. Capture the driver's ordinary idle legs so its first update applies
    // no leg delta; only the arms above need their authored A-pose removed.
    bindings.push({ bone: thigh, source: dThigh }, { bone: shin, source: dShin }, { bone: foot, source: dShin });
    const effector = model.getObjectByName(profile.handSockets?.[suffix]);
    if (!effector) throw new Error('Harry runtime palm socket missing: ' + suffix);
    const joints = [upper, lower, end];
    sides.push({ name, suffix, sign, upper, lower, end, effector, joints, restHand: end.quaternion.clone(),
      ik: createTwoBoneIK({ root: group, upper, lower, end, effector }), blend: 0,
      lastTarget: new Vector3(), lastRotation: new Quaternion(), hasTarget: false,
      shown: joints.map(node => node.quaternion.clone()),
      desired: [new Quaternion(), new Quaternion(), new Quaternion()], key: null, joining: false });
  }
  const rest = captureHumanoidDriverRest(driver.group, bindings.map(row => row.source));
  const bridge = createHumanoidPoseBridge({ root: group, driverRoot: driver.group, driverRest: rest, bindings, translationScale });

  const poses = poseProfile ?? profile, flightFrame = new Group(), broomBase = new Group(), meshScale = new Group();
  flightFrame.name = 'harry-nimbus-flight-frame'; broomBase.name = 'harry-nimbus-full-size-reference'; meshScale.name = 'harry-nimbus-summon-mesh';
  group.add(flightFrame); flightFrame.add(broomBase); broomBase.add(meshScale); meshScale.add(visual);
  const placement = poses.actualNimbusContact?.nimbus?.rootPlacementBlenderRows;
  const baseMatrix = placement ? authorMatrix(placement) : new Matrix4().makeTranslation(0, .77, .015);
  baseMatrix.decompose(broomBase.position, broomBase.quaternion, broomBase.scale);
  if (broomBase.scale.distanceTo(new Vector3(1, 1, 1)) > 1e-5) throw new Error('Nimbus candidate must retain its authored full size');
  const baseInverse = baseMatrix.clone().invert(), seat = new Object3D();
  seat.name = 'harry-nimbus-seat'; seat.position.set(0, .79, 0).applyMatrix4(baseInverse); broomBase.add(seat);
  for (const side of sides) {
    const reference = new Object3D(); reference.name = `harry-full-size-${side.name}-grip`; broomBase.add(reference);
    const measured = poses.gripsGame?.[side.suffix]?.palmTarget;
    if (measured) reference.position.fromArray(measured).applyMatrix4(baseInverse);
    else reference.position.copy(broomPrototype.getObjectByName(`broom-grip-${side.name}`).position);
    side.marker = reference;
    const rows = poses.actualNimbusContact?.hands?.[side.suffix]?.actualSocketMatrixBlenderRows;
    side.socketReference = rows ? new Quaternion().setFromRotationMatrix(authorMatrix(rows)).normalize()
      : new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2);
  }
  function poseRows(values, quaternionOf) {
    return Object.entries(values ?? {}).map(([name, value]) => {
      const node = model.getObjectByName(PropertyBinding.sanitizeNodeName(name));
      if (!node?.isBone) throw new Error('Harry authored pose bone missing: ' + name);
      return { node, rest: node.quaternion.clone(), delta: quaternionOf(value), side: name.endsWith('L') ? 'left' : 'right' };
    });
  }
  const fingers = poseRows(poses.fingerGripLocalDeltas, value => new Quaternion().fromArray(value.localRestToGripXYZW).normalize());
  const robes = poseRows(poses.robeRideDrivers?.localDeltaWXYZ, value => new Quaternion(value[1], value[2], value[3], value[0]).normalize());
  const temporary = new Quaternion(), wanted = new Quaternion(), forearmQ = new Quaternion(), preferred = new Quaternion(), twist = new Quaternion(), wristShown = new Quaternion();
  const pole = new Vector3(), target = new Vector3(), forearmAxis = new Vector3();
  const ownedSkeletons = new Set(); model.traverse(node => { if (node.isSkinnedMesh) ownedSkeletons.add(node.skeleton); });
  const diagnostics = { candidate: true, firstPersonReplacement: false, height: profile.height, translationScale,
    fingerBones: fingers.length, robeHelpers: robes.length, ik: { left: null, right: null },
    limitations: ['First-person replacement art is not provided; this adapter is a third-person candidate.',
      ...(!fingers.length ? ['This profile has no authored finger grip deltas.'] : []),
      ...(!robes.length ? ['This profile has no authored robe ride helpers.'] : []),
      'Actual browser deformation, hand-surface contact and visuals require review.'] };
  let flight = 0, sit = 0, disposed = false, previousTime = null;

  function distributeForearmRoll(side, handRotation, weight) {
    // Rotate only about the real elbow-wrist axis, so pronation does not move
    // either joint. Counter-rotate the wrist to retain the requested palm pose.
    rotationInGroup(side.lower, forearmQ);
    preferred.copy(handRotation).multiply(temporary.copy(side.restHand).invert()).multiply(temporary.copy(forearmQ).invert()).normalize();
    forearmAxis.copy(directionBetween(side.lower, side.end));
    const projection = preferred.x*forearmAxis.x + preferred.y*forearmAxis.y + preferred.z*forearmAxis.z;
    twist.set(forearmAxis.x*projection, forearmAxis.y*projection, forearmAxis.z*projection, preferred.w);
    if (twist.lengthSq() < 1e-12) return;
    twist.normalize(); if (twist.w < 0) twist.set(-twist.x, -twist.y, -twist.z, -twist.w);
    twist.slerp(temporary.identity(), 1 - weight);
    setModelRotation(side.lower, wanted.copy(twist).multiply(forearmQ)); setModelRotation(side.end, handRotation);
  }
  function update(dt, options = {}) {
    if (disposed) return;
    const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0, smoothing = 1 - Math.exp(-Math.min(delta, .1) * 12);
    const time = options.time ?? 0, pose = getActionPose(options.action, time);
    const busy = isActionBusy(options.action, time), broomAction = busy && options.action.kind.startsWith('broom-');
    const active = busy ? `${options.action.kind}:${options.action.id ?? options.action.startAt}` : 'idle';
    const riding = Boolean((options.broom || broomAction) && !options.seated && !pose.ride);
    flight = options.seated || pose.ride ? 0 : broomAction ? pose.mount : flight + ((riding ? 1 : 0) - flight) * smoothing;
    sit = pose.ride ? pose.ride.seatBlend : sit + ((options.seated ? 1 : 0) - sit) * smoothing;
    for (const side of sides) for (let i = 0; i < side.joints.length; i++) side.shown[i].copy(side.joints[i].quaternion);
    driver.update(delta, options); bridge.update();
    flightFrame.position.copy(driverFlight.position).multiplyScalar(translationScale); flightFrame.quaternion.copy(driverFlight.quaternion);
    if (options.broomOffset?.isVector3) flightFrame.position.add(options.broomOffset);
    meshScale.scale.copy(legacyBroom.scale); meshScale.visible = legacyBroom.visible;
    group.updateWorldMatrix(true, true);
    for (const side of sides) {
      const external = options.handTargets?.[side.name], taking = Boolean(external) || flight > 1e-6;
      const key = `${external ? 'external' : riding || flight > 1e-6 ? 'broom' : 'free'}|${active}|${!!options.seated}|${options.mode ?? 'walk'}`;
      if (side.key !== null && (key !== side.key || Number.isFinite(previousTime) && time < previousTime)) side.joining = true;
      side.key = key;
      // Fire/lightning use the right hand while the left keeps steering;
      // water's two-handed gather releases both. Only hands with an actual
      // shared action pose relinquish the broom, using that absolute envelope.
      const casts = busy && options.action.kind.startsWith('element-') && pose[side.name]
        && (side.name === 'right' || options.action.kind === 'element-water');
      const holdWeight = flight * (1 - (casts ? pose.weight : 0));
      const blend = external ? clamp(options.handWeight ?? pose.ride?.handWeight ?? 1) : holdWeight;
      side.blend += ((taking ? blend : 0) - side.blend) * smoothing;
      if (external) {
        target.set(external.x ?? external[0], external.y ?? external[1], external.z ?? external[2]); group.localToWorld(target);
        rotationInGroup(side.end, side.lastRotation);
        const gripAxis = options.gripAxis?.isVector3 ? options.gripAxis : options.gripAxis?.[side.name];
        if (gripAxis?.isVector3 && gripAxis.lengthSq() > 1e-12) {
          rotationInGroup(side.effector, q); axis.copy(loopAxis).applyQuaternion(q);
          pole.copy(gripAxis).transformDirection(inverse.copy(group.matrixWorld).invert());
          side.lastRotation.copy(temporary.setFromUnitVectors(axis, pole)).multiply(q).multiply(temporary.copy(side.effector.quaternion).invert()).normalize();
        }
      } else if (flight > 1e-6) {
        side.marker.getWorldPosition(target);
        rotationInGroup(flightFrame, side.lastRotation);
        side.lastRotation.multiply(side.socketReference).multiply(temporary.copy(side.effector.quaternion).normalize().invert()).normalize();
      }
      if (taking) {
        side.lastTarget.copy(target); group.worldToLocal(side.lastTarget); side.hasTarget = true;
      } else if (side.hasTarget) target.copy(side.lastTarget).applyMatrix4(group.matrixWorld);
      if (side.hasTarget && side.blend > 1e-6) {
        pole.set(side.sign, -.25, .1).transformDirection(group.matrixWorld);
        const result = side.ik.solve({ target, pole, endRotation: side.lastRotation, weight: side.blend });
        result.beforeForearmRollError = result.error;
        // Preserve the actually blended palm pose while gradually distributing
        // pronation into the forearm, without a full-weight threshold snap.
        rotationInGroup(side.end, wristShown); distributeForearmRoll(side, wristShown, side.blend);
        side.effector.getWorldPosition(result.actual); result.error = result.actual.distanceTo(target);
        diagnostics.ik[side.name] = result;
      } else diagnostics.ik[side.name] = null;
      if (side.joining) {
        let joined = true;
        for (let i = 0; i < side.joints.length; i++) {
          const node = side.joints[i];
          side.desired[i].copy(node.quaternion);
          node.quaternion.copy(side.shown[i]).rotateTowards(side.desired[i], 8 * Math.min(delta, .1));
          if (node.quaternion.angleTo(side.desired[i]) > 1e-7) joined = false;
          node.updateMatrix();
        }
        side.joining = !joined;
      }
    }
    for (const row of fingers) row.node.quaternion.copy(row.rest).multiply(temporary.identity().slerp(row.delta, driver.getHandGrip(row.side))).normalize();
    for (const row of robes) row.node.quaternion.copy(row.rest).multiply(temporary.identity().slerp(row.delta, clamp(Math.max(flight, sit)))).normalize();
    model.updateWorldMatrix(true, true);
    for (const side of sides) {
      const result = diagnostics.ik[side.name];
      if (!result) continue;
      side.effector.getWorldPosition(result.actual); side.lower.getWorldPosition(result.elbow);
      target.copy(side.lastTarget).applyMatrix4(group.matrixWorld);
      result.error = result.actual.distanceTo(target); result.displayTransition = side.joining;
    }
    previousTime = time;
  }
  update(0, { time: 0 });
  return { group, update,
    getHandPosition(side = 'right', out = new Vector3()) { return sides.find(row => row.name === side)?.effector.getWorldPosition(out) ?? null; },
    getHandQuaternion(side = 'right', out = new Quaternion()) { return sides.find(row => row.name === side)?.effector.getWorldQuaternion(out) ?? null; },
    getHandGrip(side = 'right') { return driver.getHandGrip(side); },
    getDiagnostics() { return diagnostics; },
    dispose() {
      if (disposed) return; disposed = true;
      driver.dispose(); for (const skeleton of ownedSkeletons) skeleton.dispose();
      group.removeFromParent(); group.clear();
    },
  };
}
