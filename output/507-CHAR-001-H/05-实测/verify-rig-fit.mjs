import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {Vector3} from 'three';
import {createRigFit, fitCharacterRig, offsetsForShape} from '../03-编辑器/rig-fit.js';

async function loadGeometry(url) {
  const file = await readFile(url);
  const end = 20 + file.readUInt32LE(12);
  const document = JSON.parse(file.toString('utf8', 20, end));
  delete document.images;
  delete document.textures;
  delete document.materials;
  for (const mesh of document.meshes) for (const primitive of mesh.primitives) delete primitive.material;
  const json = Buffer.from(JSON.stringify(document));
  const padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
  const header = Buffer.from(file.subarray(0, 20));
  header.writeUInt32LE(header.length + padded.length + file.length - end, 8);
  header.writeUInt32LE(padded.length, 12);
  const binary = Buffer.concat([header, padded, file.subarray(end)]);
  return new GLTFLoader().parseAsync(binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.length), '');
}

function positions(model) {
  model.updateWorldMatrix(true, true);
  const meshes = new Map();
  const point = new Vector3();
  model.traverse(object => {
    if (!object.isSkinnedMesh) return;
    const data = new Float64Array(3 * object.geometry.attributes.position.count);
    for (let i = 0; i < data.length / 3; i++) {
      object.getVertexPosition(i, point).applyMatrix4(object.matrixWorld);
      point.toArray(data, i * 3);
    }
    meshes.set(object.name, data);
  });
  return meshes;
}

function largestError(before, after) {
  let worst = 0;
  for (const [name, reference] of before) {
    const sample = after.get(name);
    for (let i = 0; i < sample.length; i += 3) {
      worst = Math.max(worst, Math.hypot(
        sample[i] - reference[i], sample[i + 1] - reference[i + 1], sample[i + 2] - reference[i + 2],
      ));
    }
  }
  return worst;
}

function setShapes(model, shape) {
  model.traverse(mesh => {
    for (const [name, index] of Object.entries(mesh.morphTargetDictionary ?? {})) {
      const match = /^shape_(.+)_(plus|minus)$/.exec(name);
      if (match) mesh.morphTargetInfluences[index] = Math.max(0, (shape[match[1]] ?? 0) * (match[2] === 'plus' ? 1 : -1));
    }
  });
}

function rigOrigin(model, name) {
  const position = model.getObjectByName(name).getWorldPosition(new Vector3());
  return model.worldToLocal(position);
}

const results = [];
for (const base of ['male', 'female']) {
  const folder = new URL('../02-角色/', import.meta.url);
  const {scene} = await loadGeometry(new URL(base + '.glb', folder));
  const {boneOffsets} = JSON.parse(await readFile(new URL(base + '-morph-report.json', folder), 'utf8'));
  const model = clone(scene);
  const witness = clone(scene);
  for (const subject of [model, witness]) {
    subject.position.set(2, .16, -4);
    subject.rotation.y = .78;
    subject.scale.setScalar(.91);
    subject.updateWorldMatrix(true, true);
  }
  const shape = {height: .78, shoulders: .48, eyeSpacing: -.54, legLength: .58};
  const offsets = offsetsForShape(shape, boneOffsets);
  const anchors = ['head', 'calf_l', 'upperarm_l', 'eye_l'];
  const headRest = Object.fromEntries(anchors.map(anchor => [anchor, rigOrigin(model, anchor)]));
  const witnessBefore = positions(witness);
  setShapes(model, shape);
  const before = positions(model);
  fitCharacterRig(model, shape, boneOffsets);
  const after = positions(model);
  const roundTrip = largestError(before, after);
  const otherCloneError = largestError(witnessBefore, positions(witness));
  const anchorsMetres = Object.fromEntries(anchors.map(anchor => [
    anchor,
    {delta: rigOrigin(model, anchor).sub(headRest[anchor]).toArray(),
      expected: offsets[anchor]},
  ]));
  for (const {delta, expected} of Object.values(anchorsMetres)) {
    assert(new Vector3().fromArray(delta).distanceTo(new Vector3().fromArray(expected)) < 1e-5);
  }
  assert(roundTrip < 1e-5, `Double deformation at transformed rest: ${roundTrip}`);
  assert(otherCloneError < 1e-6, `A different clone was altered: ${otherCloneError}`);
  const resettable = clone(scene);
  const apply = createRigFit(resettable);
  const initial = positions(resettable);
  apply(offsets);
  apply();
  const resetErrorMetres = largestError(initial, positions(resettable));
  assert(resetErrorMetres < 1e-6, `Rebind/reset changed neutral: ${resetErrorMetres}`);
  results.push({base, geometryErrorAtRebasedRestMetres: roundTrip, otherCloneErrorMetres: otherCloneError,
    resetErrorMetres, anchorsMetres});
}
await writeFile(new URL('./rig-fit-qa.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
console.log('Rig fit passed on both imported, independently transformed model clones.');
