import { Matrix4, Quaternion, Vector3 } from 'three';

const finiteMatrix = matrix => matrix.elements.every(Number.isFinite);
const relativeMatrix = (node, inverseRoot, out) => out.multiplyMatrices(inverseRoot, node.matrixWorld);
const restRoots = new WeakMap();
// Float32 glTF export introduces ~2.5e-6 relative bone-scale spread in the
// actual Harry rig. Admit numerical noise, while rejecting authored stretch,
// shear, reflection and singular transforms that invalidate this rotation map.
const bindTolerance = 1e-5;

function checkBonePath(node, root, checked) {
  for (let current = node; current !== root; current = current.parent) {
    if (!current) throw new Error('Humanoid pose node must descend from its root');
    if (checked.has(current)) continue;
    const e = current.matrix.elements;
    const lengths = [Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])];
    const max = Math.max(...lengths), min = Math.min(...lengths), tolerance = max * max * bindTolerance;
    if (!finiteMatrix(current.matrix) || min < 1e-9 || max - min > max * bindTolerance
        || Math.abs(e[0]*e[4]+e[1]*e[5]+e[2]*e[6]) > tolerance
        || Math.abs(e[0]*e[8]+e[1]*e[9]+e[2]*e[10]) > tolerance
        || Math.abs(e[4]*e[8]+e[5]*e[9]+e[6]*e[10]) > tolerance
        || current.matrix.determinant() <= 0) throw new Error('Humanoid internal bone transforms require applied uniform positive scale');
    checked.add(current);
  }
}

// Capture the driver's neutral construction pose before its first animation.
// Loading an authored character halfway through an action must not redefine it.
export function captureHumanoidDriverRest(root, nodes) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert(), result = new Map();
  if (!finiteMatrix(inverse) || !root.matrixWorld.determinant()) throw new Error('Invalid driver root');
  for (const node of new Set(nodes)) {
    const rest = relativeMatrix(node, inverse, new Matrix4());
    if (!finiteMatrix(rest)) throw new Error('Invalid driver bind pose');
    result.set(node, rest);
  }
  restRoots.set(result, root);
  return result;
}

// Transfer model-space rotation deltas, preserving each authored bone's rest
// orientation, offsets and skin inverse binds. Source and target axes may differ.
// Only an explicitly marked pelvis/root binding copies translation; animation
// never writes the player's world root or changes the gameplay action clock.
export function createHumanoidPoseBridge({ root, driverRoot, bindings, driverRest, translationScale = 1 }) {
  if (!root?.isObject3D || !driverRoot?.isObject3D || !(driverRest instanceof Map)
      || !Array.isArray(bindings) || !bindings.length
      || !Number.isFinite(translationScale) || translationScale <= 0) throw new Error('Invalid humanoid pose bridge');
  if (restRoots.get(driverRest) !== driverRoot) throw new Error('Humanoid rest belongs to a different driver root');
  driverRoot.updateWorldMatrix(true, true);
  root.updateWorldMatrix(true, true);
  const targetInverse = root.matrixWorld.clone().invert(), sourceInverse = new Matrix4();
  if (!root.matrixWorld.determinant() || !finiteMatrix(targetInverse)) throw new Error('Invalid humanoid root');
  const sourceMatrix = new Matrix4(), parentMatrix = new Matrix4();
  const sourceRotation = new Quaternion(), parentRotation = new Quaternion(), desired = new Quaternion();
  const sourcePosition = new Vector3(), parentPosition = new Vector3(), unusedScale = new Vector3();
  const targets = new Set(), targetPath = new Set(), sourcePath = new Set(), rows = [];
  for (const binding of bindings) {
    const { bone, source, translate = false } = binding;
    if (!bone?.isBone || bone === root || !source?.isObject3D || targets.has(bone) || !driverRest.has(source))
      throw new Error('Invalid or duplicate humanoid bone binding');
    let ancestor = bone;
    while (ancestor && ancestor !== root) ancestor = ancestor.parent;
    if (!ancestor) throw new Error('Humanoid bone must descend from its model root');
    ancestor = source;
    while (ancestor && ancestor !== driverRoot) ancestor = ancestor.parent;
    if (!ancestor) throw new Error('Humanoid driver node must descend from its root');
    checkBonePath(bone, root, targetPath);
    checkBonePath(source, driverRoot, sourcePath);
    const sourceBind = driverRest.get(source), targetBind = relativeMatrix(bone, targetInverse, new Matrix4());
    if (!finiteMatrix(sourceBind) || !finiteMatrix(targetBind)) throw new Error('Invalid humanoid bind matrix');
    const sourceBindRotation = new Quaternion(), sourceBindPosition = new Vector3();
    sourceBind.decompose(sourceBindPosition, sourceBindRotation, unusedScale);
    const targetBindRotation = new Quaternion(), targetBindPosition = new Vector3();
    targetBind.decompose(targetBindPosition, targetBindRotation, unusedScale);
    let depth = 0;
    for (let p = bone; p !== root; p = p.parent) depth++;
    rows.push({ bone, source, translate, depth, sourceBindPosition, targetBindPosition,
      inverseSourceBindRotation: sourceBindRotation.invert(), targetBindRotation,
      targetLocalPosition: bone.position.clone() });
    targets.add(bone);
  }
  rows.sort((a, b) => a.depth - b.depth);
  return {
    update() {
      driverRoot.updateWorldMatrix(true, true);
      root.updateWorldMatrix(true, true);
      sourceInverse.copy(driverRoot.matrixWorld).invert();
      targetInverse.copy(root.matrixWorld).invert();
      for (const row of rows) {
        relativeMatrix(row.source, sourceInverse, sourceMatrix);
        sourceMatrix.decompose(sourcePosition, sourceRotation, unusedScale);
        desired.copy(sourceRotation).multiply(row.inverseSourceBindRotation).multiply(row.targetBindRotation);
        // Unmapped twist/helper bones can sit between two mapped joints. Bring
        // that entire parent chain forward after the preceding mapped update.
        row.bone.parent.updateWorldMatrix(true, false);
        relativeMatrix(row.bone.parent, targetInverse, parentMatrix);
        parentMatrix.decompose(parentPosition, parentRotation, unusedScale);
        row.bone.quaternion.copy(parentRotation.invert()).multiply(desired).normalize();
        row.bone.position.copy(row.targetLocalPosition);
        if (row.translate) row.bone.position.copy(sourcePosition.sub(row.sourceBindPosition)
          .multiplyScalar(translationScale).add(row.targetBindPosition)).applyMatrix4(parentMatrix.invert());
        row.bone.updateMatrix();
        row.bone.updateWorldMatrix(false, false);
      }
    },
    boneCount: rows.length,
  };
}
