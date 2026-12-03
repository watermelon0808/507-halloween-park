import {Matrix4, Vector3} from 'three';

/** Capture the neutral clone before a driver modifies the skeleton. */
export function createRigFit(model) {
  const bones = [];
  const skeletons = new Set();
  const baselines = new Map();
  const inverse = new Matrix4();
  const translation = new Matrix4();
  const parentInverse = new Matrix4();
  const point = new Vector3();
  const origin = new Vector3();
  const offset = new Vector3();
  model.updateWorldMatrix(true, true);
  inverse.copy(model.matrixWorld).invert();
  model.traverse(node => {
    if (node.isBone) {
      bones.push(node);
      baselines.set(node, {
        position: node.position.clone(),
        rotation: node.quaternion.clone(),
        origin: node.getWorldPosition(new Vector3()).applyMatrix4(inverse)
      });
    }
    if (node.isSkinnedMesh) skeletons.add(node.skeleton);
  });
  const bindingRows = [...skeletons].map(skeleton => {
    const bind = skeleton.boneInverses.map(matrix => matrix.clone());
    skeleton.boneInverses = bind.map(matrix => matrix.clone());
    return {skeleton, bind};
  });
  const shifts = new Map(bones.map(bone => [bone, new Vector3()]));
  return function applyOffsets(offsets = {}) {
    for (const bone of bones) {
      const baseline = baselines.get(bone);
      bone.position.copy(baseline.position);
      bone.quaternion.copy(baseline.rotation);
    }
    model.updateWorldMatrix(true, true);
    inverse.copy(model.matrixWorld).invert();
    for (const bone of bones) {
      const baseline = baselines.get(bone);
      const delta = offsets[bone.name];
      bone.updateWorldMatrix(true, false);
      if (delta?.length === 3 && delta.every(Number.isFinite)) {
        parentInverse.copy(bone.parent.matrixWorld).invert().multiply(model.matrixWorld);
        offset.fromArray(delta).add(baseline.origin).applyMatrix4(parentInverse);
        bone.position.copy(offset);
        bone.updateWorldMatrix(false, false);
      }
      bone.getWorldPosition(point).applyMatrix4(inverse);
      shifts.get(bone).copy(point).sub(baseline.origin);
    }
    for (const {skeleton, bind} of bindingRows) {
      for (const [i, bone] of skeleton.bones.entries()) {
        const delta = shifts.get(bone) ?? origin;
        translation.makeTranslation(-delta.x, -delta.y, -delta.z);
        skeleton.boneInverses[i].copy(bind[i]).multiply(translation);
      }
    }
  };
}

export function offsetsForShape(shape, targetOffsets) {
  const offsets = Object.create(null);
  if (!shape || !targetOffsets) return offsets;
  for (const [key, value] of Object.entries(shape)) {
    if (!Number.isFinite(value) || value === 0) continue;
    const suffix = value < 0 ? 'minus' : 'plus';
    const influence = Math.min(1, Math.abs(value));
    const target = targetOffsets[`shape_${key}_${suffix}`];
    for (const [bone, delta] of Object.entries(target ?? {})) {
      const shift = offsets[bone] ??= [0, 0, 0];
      for (let axis = 0; axis < 3; axis++) shift[axis] += delta[axis] * influence;
    }
  }
  return offsets;
}

/** Use the same fitted rest for a new game clone before constructing its driver. */
export function fitCharacterRig(model, shape, targetOffsets) {
  const offsets = offsetsForShape(shape, targetOffsets);
  if (Object.keys(offsets).length) createRigFit(model)(offsets);
}
