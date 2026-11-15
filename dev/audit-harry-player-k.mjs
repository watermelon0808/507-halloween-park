import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const dir = process.argv[2];
if (!dir) throw new Error('Provide one authored attempt directory');
const file = name => path.join(dir, name);
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const bytes = fs.readFileSync(file('harry-player-candidate.glb'));
const profile = JSON.parse(fs.readFileSync(file('rig-profile.json')));
const length = bytes.readUInt32LE(12), json = JSON.parse(bytes.subarray(20, 20 + length));
const actual = structuredClone(json);
function stripTextures(object) {
  if (!object || typeof object !== 'object') return;
  for (const key of Object.keys(object)) {
    if (/texture$/i.test(key)) delete object[key];
    else stripTextures(object[key]);
  }
}
json.images = []; json.textures = [];
json.materials.forEach(stripTextures);
json.buffers[0].uri = 'data:application/octet-stream;base64,' + bytes.subarray(28 + length).toString('base64');
globalThis.ProgressEvent ??= class { constructor(type, values) { Object.assign(this, { type }, values); } };
const gltf = await new GLTFLoader().parseAsync(JSON.stringify(json), '');
gltf.scene.updateMatrixWorld(true);
const nodes = new Map();
for (const [object, association] of gltf.parser.associations) {
  if (Number.isInteger(association.nodes)) nodes.set(association.nodes, object);
}
function resolve(rawName) {
  const index = actual.nodes.findIndex(node => node.name === rawName), object = nodes.get(index);
  if (!object) throw new Error('Missing actual loaded node association: ' + rawName);
  return object;
}
const nameChanges = [...nodes].filter(([index, object]) => actual.nodes[index].name !== object.name)
  .map(([node, object]) => ({ node, rawGltfName: actual.nodes[node].name, actualThreeName: object.name }));
const runtimeProfile = { ...profile,
  rawGltfRootNode: profile.rootNode, rawGltfBoneMap: profile.boneMap, rawGltfHandSockets: profile.handSockets,
  rootNode: resolve(profile.rootNode).name,
  boneMap: Object.fromEntries(Object.entries(profile.boneMap).map(([role, name]) => [role, resolve(name).name])),
  semanticBones: Object.fromEntries(Object.entries(profile.semanticBones).map(([role, name]) => [role, resolve(name).name])),
  handSockets: Object.fromEntries(Object.entries(profile.handSockets).map(([side, name]) => [side, resolve(name).name])),
  rawRigProfileSha256: sha(fs.readFileSync(file('rig-profile.json'))), runtimeNamesVerified: true,
  namingNote: 'Actual Three.js GLTFLoader parser.associations by node index. Punctuation is sanitized in Object3D names; original GLB and original raw profile remain unchanged.',
  nameChanges };
const meshes = []; gltf.scene.traverse(object => { if (object.isMesh) meshes.push(object); });
const issues = [], joints = new Map(), parts = [];
let maxWeightSumError = 0, invalidAttributes = 0;
for (const mesh of meshes) {
  const geometry = mesh.geometry, weights = geometry.getAttribute('skinWeight'), indices = geometry.getAttribute('skinIndex');
  if (!mesh.isSkinnedMesh || !weights || !indices) { issues.push({ mesh: mesh.name, issue: 'Missing actual skin' }); continue; }
  mesh.skeleton.update(); let multipleInfluenceVertices = 0;
  for (const attribute of Object.values(geometry.attributes)) for (const value of attribute.array) if (!Number.isFinite(value)) invalidAttributes++;
  for (let vertex = 0; vertex < weights.count; vertex++) {
    let sum = 0, count = 0;
    for (let component = 0; component < 4; component++) {
      const weight = weights.getComponent(vertex, component), index = indices.getComponent(vertex, component);
      sum += weight;
      if (weight > 1e-6) {
        count++;
        if (!mesh.skeleton.bones[index]) issues.push({ mesh: mesh.name, vertex, invalidJoint: index });
        else { const name = mesh.skeleton.bones[index].name; joints.set(name, (joints.get(name) || 0) + 1); }
      }
      if (weight < 0) issues.push({ mesh: mesh.name, vertex, negativeWeight: weight });
    }
    maxWeightSumError = Math.max(maxWeightSumError, Math.abs(1 - sum));
    if (count > 1) multipleInfluenceVertices++;
  }
  parts.push({ name: mesh.name, material: mesh.material.name, vertices: geometry.attributes.position.count, multipleInfluenceVertices, bones: mesh.skeleton.bones.length });
}
const point = new THREE.Vector3();
function bounds() {
  const box = new THREE.Box3(); let invalidVertices = 0;
  for (const mesh of meshes) {
    mesh.skeleton?.update();
    for (let vertex = 0; vertex < mesh.geometry.attributes.position.count; vertex++) {
      mesh.getVertexPosition(vertex, point); point.applyMatrix4(mesh.matrixWorld);
      if (!point.toArray().every(Number.isFinite)) invalidVertices++;
      else box.expandByPoint(point);
    }
  }
  return { min: box.min.toArray(), max: box.max.toArray(), invalidVertices };
}
const restBoundsYUp = bounds(); let maxWorldMatrixError = 0;
for (const row of profile.actualExportedRestJoints) {
  const bone = resolve(row.name), expected = new THREE.Matrix4().set(...row.restWorldMatrixRows.flat());
  maxWorldMatrixError = Math.max(maxWorldMatrixError, ...bone.matrixWorld.elements.map((value, i) => Math.abs(value - expected.elements[i])));
}
const root = resolve(profile.rootNode), rootBefore = root.matrix.toArray();
const forearm = resolve(profile.boneMap['forearm.R']), original = forearm.quaternion.clone();
forearm.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), .35));
gltf.scene.updateMatrixWorld(true);
const memoryPose = bounds(), rootUnchanged = rootBefore.every((value, i) => value === root.matrix.elements[i]);
forearm.quaternion.copy(original); gltf.scene.updateMatrixWorld(true);
const unusedJointNames = profile.actualExportedRestJoints.map(row => resolve(row.name).name).filter(name => !joints.has(name));
if (maxWeightSumError > 1e-5) issues.push({ issue: 'Weight sums', maxWeightSumError });
if (invalidAttributes) issues.push({ issue: 'Nonfinite attributes', invalidAttributes });
if (maxWorldMatrixError > 1e-5) issues.push({ issue: 'Rest mismatch', maxWorldMatrixError });
const report = { schemaVersion: 1, glbSha256: sha(bytes), rawProfileSha256: sha(fs.readFileSync(file('rig-profile.json'))),
  method: 'Independent Node GLTFLoader actual SkinnedMesh evaluation; only texture references omitted in memory; no fabricated rig or renderer',
  gltfMeshDefinitions: actual.meshes.length, gltfPrimitives: actual.meshes.reduce((count, mesh) => count + mesh.primitives.length, 0),
  actualLoadedMeshes: meshes.length, actualLoadedSkinnedMeshes: meshes.filter(mesh => mesh.isSkinnedMesh).length, parts,
  skin: { maxWeightSumError, invalidAttributes, usedJointCount: joints.size, used: [...joints].map(([name, influences]) => ({ name, influences })), unusedJointNames },
  nameChanges, restBoundsYUp, restProfile: { maxWorldMatrixError },
  finiteForearmMemoryPose: { localRadians: .35, bounds: memoryPose, rootUnchanged, meaning: 'Numerical deformation only; not contact or animation quality acceptance' },
  actualExportedExtensions: actual.extensionsUsed, sourceGlbUnchanged: sha(fs.readFileSync(file('harry-player-candidate.glb'))) === sha(bytes), issues,
  acceptance: { filmLikeness: false, gameIntegration: false, fullAnimationQuality: false, visualReviewRequired: true },
  limitations: ['2 glTF mesh definitions are 13 material draw primitives, not 2 draw calls.', 'Studio images use Blender Cycles; glTF material extensions are a different rendering contract.', 'Continuous numerical skinning does not prove anatomical finger placement or believable cloth deformation.', 'Jump/flight/cast gameplay and first-person skin have not been tested with this candidate.'] };
fs.writeFileSync(file('runtime-three-profile.json'), JSON.stringify(runtimeProfile, null, 2) + '\n', { flag: 'wx' });
fs.writeFileSync(file('runtime-independent-audit.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ file: file('runtime-independent-audit.json'), sha256: sha(fs.readFileSync(file('runtime-independent-audit.json'))),
  runtimeProfileSha256: sha(fs.readFileSync(file('runtime-three-profile.json'))), drawPrimitives: report.gltfPrimitives,
  loadedSkins: report.actualLoadedSkinnedMeshes, maxWeightSumError, maxWorldMatrixError, restBoundsYUp, unusedJointNames, issues, rootUnchanged,
  actualForearmName: forearm.name }));
