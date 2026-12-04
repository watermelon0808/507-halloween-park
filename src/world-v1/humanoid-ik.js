import { Matrix4, Quaternion, Vector3 } from 'three';

const finiteVector = value => value?.isVector3 && Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z);
const finiteQuaternion = value => value?.isQuaternion && Number.isFinite(value.x) && Number.isFinite(value.y)
  && Number.isFinite(value.z) && Number.isFinite(value.w) && value.lengthSq() > 1e-12;
function descendsFrom(node, ancestor) {
  for (let current = node; current; current = current.parent) if (current === ancestor) return true;
  return false;
}

// A model-space solve cancels even a nonuniform/mirrored external world root.
// Inside the articulated chain, scale must be applied/uniform: a sheared bone
// cannot be represented by the quaternion-only joint updates performed here.
function checkPath(end, root) {
  for (let node = end; node !== root; node = node.parent) {
    if (!node) throw new Error('IK joints must descend from the model root');
    const m = node.matrix, e = m.elements;
    const a = Math.hypot(e[0], e[1], e[2]), b = Math.hypot(e[4], e[5], e[6]), c = Math.hypot(e[8], e[9], e[10]);
    const max = Math.max(a, b, c), tolerance = max * max * 1e-6;
    if (!e.every(Number.isFinite) || Math.min(a, b, c) < 1e-9 || Math.max(a, b, c) - Math.min(a, b, c) > max * 1e-6
        || Math.abs(e[0]*e[4] + e[1]*e[5] + e[2]*e[6]) > tolerance
        || Math.abs(e[0]*e[8] + e[1]*e[9] + e[2]*e[10]) > tolerance
        || Math.abs(e[4]*e[8] + e[5]*e[9] + e[6]*e[10]) > tolerance || m.determinant() <= 0)
      throw new Error('IK internal joints require applied uniform positive scale');
  }
}

/**
 * Construct in the authored neutral pose, after loading the actual skeleton.
 * Only upper/lower/end quaternions change; positions, scale, world root and
 * gameplay clocks are never driven. Helpers between joints are supported.
 *
 * solve({ target, pole, endRotation, weight }): target is a world-space grip
 * point; pole is a world-space elbow bend direction (not a position).
 * endRotation, when supplied, is the wrist quaternion in MODEL-ROOT space.
 * The effector may be a palm socket below the wrist: its actual offset is
 * subtracted before the two-bone solve, rather than pretending it is the wrist.
 * Pole hints choose a bend plane; the previous bend selects its continuous
 * branch, including at a parallel-pole singularity. reset() permits a new branch.
 * The returned result/vectors are reused. error is measured at the REAL world
 * effector after optional pose blending; clamped never claims an out-of-reach hit.
 * solvedTarget is the full-weight geometric grip target before pose blending;
 * actual/error describe the pose that was really applied. Reach lengths are in
 * model-root units; error/actual/solvedTarget/elbow are in world space.
 */
export function createTwoBoneIK({ root, upper, lower, end, effector = end }) {
  if (!root?.isObject3D || !upper?.isBone || !lower?.isBone || !end?.isBone || !effector?.isObject3D
      || new Set([upper, lower, end]).size !== 3 || [upper, lower, end].includes(root)
      || !descendsFrom(upper, root) || !descendsFrom(lower, upper) || !descendsFrom(end, lower)
      || !descendsFrom(effector, end)) throw new Error('Invalid two-bone IK chain');

  const inverseRoot = new Matrix4(), relative = new Matrix4(), frame = new Matrix4();
  const shoulder = new Vector3(), elbow = new Vector3(), wrist = new Vector3(), grip = new Vector3();
  const requestedWorld = new Vector3(), targetModel = new Vector3(), wristTarget = new Vector3(), offset = new Vector3(), scale = new Vector3();
  const direction = new Vector3(), bend = new Vector3(), previousBend = new Vector3(), previousDirection = new Vector3();
  const oldBend = new Vector3(), normal = new Vector3(), first = new Vector3(), second = new Vector3();
  const x = new Vector3(), y = new Vector3(), z = new Vector3(), wantedElbow = new Vector3(), wantedWrist = new Vector3();
  const upperLocalNormal = new Vector3(), lowerLocalNormal = new Vector3(), upperAxis = new Vector3(), lowerAxis = new Vector3();
  const rotation = new Quaternion(), parentRotation = new Quaternion(), endWanted = new Quaternion(), desired = new Quaternion();
  const upperFrameInverse = new Quaternion(), lowerFrameInverse = new Quaternion();
  const originals = [new Quaternion(), new Quaternion(), new Quaternion()], joints = [upper, lower, end];
  const result = { error: 0, clamped: false, targetDistance: 0, solvedDistance: 0, minReach: 0, maxReach: 0,
    upperLength: 0, lowerLength: 0, weight: 1, poleFallback: false, poleAdjusted: false,
    actual: new Vector3(), solvedTarget: new Vector3(), elbow: new Vector3() };
  let hasBend = false;

  function refresh() {
    effector.updateWorldMatrix(true, false);
    const determinant = root.matrixWorld.determinant();
    if (!root.matrixWorld.elements.every(Number.isFinite) || !Number.isFinite(determinant) || Math.abs(determinant) < 1e-12)
      throw new Error('Invalid IK model world root');
    checkPath(end, root);
    inverseRoot.copy(root.matrixWorld).invert();
  }
  function read(node, position, quaternion) {
    relative.multiplyMatrices(inverseRoot, node.matrixWorld);
    relative.decompose(position, quaternion, scale);
    quaternion.normalize();
  }
  function perpendicular(axis, out) {
    // Choose the least-aligned basis only when no authored/current plane exists.
    const ax = Math.abs(axis.x), ay = Math.abs(axis.y), az = Math.abs(axis.z);
    out.set(ax <= ay && ax <= az ? 1 : 0, ay < ax && ay <= az ? 1 : 0, az < ax && az < ay ? 1 : 0);
    return out.addScaledVector(axis, -out.dot(axis)).normalize();
  }
  function makeFrame(axis, planeNormal, out) {
    x.copy(axis).normalize(); z.copy(planeNormal).addScaledVector(x, -planeNormal.dot(x));
    if (z.lengthSq() < 1e-16) perpendicular(x, z); else z.normalize();
    y.crossVectors(z, x).normalize();
    return out.setFromRotationMatrix(frame.makeBasis(x, y, z)).normalize();
  }
  function write(node, modelRotation) {
    node.parent.updateWorldMatrix(true, false);
    read(node.parent, grip, parentRotation);
    node.quaternion.copy(parentRotation.invert()).multiply(modelRotation).normalize();
    node.updateMatrix(); node.updateWorldMatrix(false, false);
  }

  refresh();
  read(upper, shoulder, rotation); read(lower, elbow, desired); read(end, wrist, endWanted);
  first.subVectors(elbow, shoulder); second.subVectors(wrist, elbow);
  if (Math.min(first.length(), second.length()) < 1e-8) throw new Error('IK requires nonzero actual bone lengths');
  normal.crossVectors(first, second);
  if (normal.lengthSq() < 1e-16) perpendicular(first.clone().normalize(), normal); else normal.normalize();
  upperLocalNormal.copy(normal).applyQuaternion(rotation.invert());
  lowerLocalNormal.copy(normal).applyQuaternion(desired.invert());

  return {
    reset() { hasBend = false; },
    solve({ target, pole, endRotation, followForearm = false, weight = 1 }) {
      if (!finiteVector(target) || (pole !== undefined && !finiteVector(pole))
          || (endRotation !== undefined && !finiteQuaternion(endRotation))
          || !Number.isFinite(weight) || weight < 0 || weight > 1) throw new Error('Invalid IK target, pole, wrist rotation or weight');
      if (!descendsFrom(lower, upper) || !descendsFrom(end, lower) || !descendsFrom(effector, end))
        throw new Error('IK chain hierarchy changed');
      requestedWorld.copy(target);
      refresh();
      for (let i = 0; i < joints.length; i++) originals[i].copy(joints[i].quaternion);
      read(upper, shoulder, rotation);
      read(lower, elbow, desired);
      first.subVectors(elbow, shoulder); upperAxis.copy(first).applyQuaternion(rotation.invert()).normalize();
      read(end, wrist, endWanted);
      read(effector, grip, rotation);
      // For free reaches, preserve the authored wrist angle and solve to the
      // actual palm as the tip of the lower arm. Tools with a prescribed axis
      // still compensate the palm offset for their specified wrist orientation.
      const freeWrist = followForearm && !endRotation;
      if (freeWrist) wrist.copy(grip);
      second.subVectors(wrist, elbow); lowerAxis.copy(second).applyQuaternion(desired.invert()).normalize();
      const l1 = first.length(), l2 = second.length();
      if (Math.min(l1, l2) < 1e-8) throw new Error('IK requires nonzero actual bone lengths');
      // Read the actual palm offset in model space before changing any joint.
      offset.subVectors(grip, wrist).applyQuaternion(desired.copy(endWanted).invert());
      if (endRotation) endWanted.copy(endRotation).normalize();
      offset.applyQuaternion(endWanted);
      targetModel.copy(requestedWorld).applyMatrix4(inverseRoot);
      wristTarget.copy(targetModel).sub(offset);
      direction.subVectors(wristTarget, shoulder);
      const requested = direction.length(), minimum = Math.abs(l1 - l2), maximum = l1 + l2;
      const distance = Math.min(maximum, Math.max(minimum, requested));
      if (requested > 1e-12) direction.multiplyScalar(1 / requested);
      else if (hasBend) direction.copy(previousDirection);
      else direction.copy(first).normalize();

      oldBend.copy(previousBend).addScaledVector(direction, -previousBend.dot(direction));
      if (pole) bend.copy(pole).transformDirection(inverseRoot); else bend.copy(first);
      bend.addScaledVector(direction, -bend.dot(direction));
      result.poleFallback = bend.lengthSq() < 1e-10;
      if (result.poleFallback) {
        if (hasBend && oldBend.lengthSq() > 1e-10) bend.copy(oldBend);
        else {
          bend.copy(first).addScaledVector(direction, -first.dot(direction));
          if (bend.lengthSq() < 1e-10) perpendicular(direction, bend);
        }
      }
      bend.normalize();
      result.poleAdjusted = hasBend && oldBend.lengthSq() > 1e-10 && bend.dot(oldBend) < 0;
      if (result.poleAdjusted) bend.negate();
      previousBend.copy(bend); previousDirection.copy(direction); hasBend = true;
      const along = distance > 1e-12 ? (l1*l1 + distance*distance - l2*l2) / (2 * distance) : 0;
      const height = Math.sqrt(Math.max(0, l1*l1 - along*along));
      wantedElbow.copy(shoulder).addScaledVector(direction, along).addScaledVector(bend, height);
      wantedWrist.copy(shoulder).addScaledVector(direction, distance);
      normal.crossVectors(bend, direction).normalize();
      makeFrame(upperAxis, upperLocalNormal, upperFrameInverse).invert();
      makeFrame(lowerAxis, lowerLocalNormal, lowerFrameInverse).invert();
      first.subVectors(wantedElbow, shoulder); second.subVectors(wantedWrist, wantedElbow);
      if (weight > 0) {
        makeFrame(first, normal, desired).multiply(upperFrameInverse); write(upper, desired);
        makeFrame(second, normal, desired).multiply(lowerFrameInverse); write(lower, desired);
        if (!freeWrist) write(end, endWanted);
        if (weight < 1) for (let i = 0; i < joints.length; i++) {
          // slerpQuaternions(a, this, t) overwrites its own target when it first
          // copies a. Start from the solved pose and interpolate back instead.
          joints[i].quaternion.slerp(originals[i], 1 - weight).normalize();
          joints[i].updateMatrix();
        }
      }
      effector.updateWorldMatrix(true, false);
      result.actual.setFromMatrixPosition(effector.matrixWorld);
      result.elbow.setFromMatrixPosition(lower.matrixWorld);
      result.solvedTarget.copy(wantedWrist).add(offset).applyMatrix4(root.matrixWorld);
      result.error = result.actual.distanceTo(requestedWorld);
      result.clamped = requested < minimum - 1e-12 || requested > maximum + 1e-12;
      result.targetDistance = requested; result.solvedDistance = distance;
      result.minReach = minimum; result.maxReach = maximum;
      result.upperLength = l1; result.lowerLength = l2; result.weight = weight;
      return result;
    },
  };
}
