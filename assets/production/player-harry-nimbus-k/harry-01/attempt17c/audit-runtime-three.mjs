import fs from 'node:fs';
import crypto from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// This revision's exported default nodes are posed. Bind calibration MUST use
// the actual inverse binds, never a default-node-to-binding-rest quotient.
const file = name => new URL(name, import.meta.url);
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const bytes = fs.readFileSync(file('harry-player-candidate.glb'));
const rawProfileBytes = fs.readFileSync(file('rig-profile.json'));
const profile = JSON.parse(rawProfileBytes);
if (sha(bytes) !== 'b2f56f4ba39a96593db66fd40b4384736a8fbae5a74ea7a72f6c4da14880046b'
    || profile.glbSha256 !== sha(bytes) || !profile.exportedDefaultNodesAreAuthoredNeutralNotBindingRest)
  throw new Error('The exact reviewed 17c neutral export is required');
for (const name of ['runtime-three-profile.json', 'runtime-independent-audit.json',
  'pose-contact-three-profile.json', 'ride-pose-independent-audit.json'])
  if (fs.existsSync(file(name))) throw new Error('Refusing to replace existing evidence: ' + name);
const length = bytes.readUInt32LE(12), json = JSON.parse(bytes.subarray(20, 20 + length));
const original = structuredClone(json), issues = [];
function stripTextures(object) {
  if (!object || typeof object !== 'object') return;
  for (const key of Object.keys(object)) {
    if (/texture$/i.test(key)) delete object[key]; else stripTextures(object[key]);
  }
}
json.images = []; json.textures = []; json.materials.forEach(stripTextures);
json.buffers[0].uri = 'data:application/octet-stream;base64,' + bytes.subarray(28 + length).toString('base64');
globalThis.ProgressEvent ??= class { constructor(type, values) { Object.assign(this, { type }, values); } };
const gltf = await new GLTFLoader().parseAsync(JSON.stringify(json), '');
gltf.scene.updateMatrixWorld(true);
const byIndex = new Map();
for (const [object, association] of gltf.parser.associations)
  if (Number.isInteger(association.nodes)) byIndex.set(association.nodes, object);
function resolve(rawName) {
  const object = byIndex.get(original.nodes.findIndex(node => node.name === rawName));
  if (!object) throw new Error('Missing actual GLTFLoader node association: ' + rawName);
  return object;
}
const mat = rows => new THREE.Matrix4().set(...rows.flat());
const matrixError = (a, b) => Math.max(...a.elements.map((value, i) => Math.abs(value - b.elements[i])));
const C = new THREE.Matrix4().set(1,0,0,0, 0,0,1,0, 0,-1,0,0, 0,0,0,1), identity = new THREE.Matrix4();
if (matrixError(mat(profile.authoredNeutralRigWorldMatrixRows), identity) > 1e-9)
  throw new Error('This source-pose parser requires the verified identity authoring armature root');
const nameChanges = [...byIndex].filter(([index, object]) => original.nodes[index].name !== object.name)
  .map(([node, object]) => ({ node, rawGltfName: original.nodes[node].name, actualThreeName: object.name }));
const runtimeProfile = { ...profile,
  rawGltfRootNode: profile.rootNode, rawGltfBoneMap: profile.boneMap, rawGltfHandSockets: profile.handSockets,
  rootNode: resolve(profile.rootNode).name,
  boneMap: Object.fromEntries(Object.entries(profile.boneMap).map(([role, name]) => [role, resolve(name).name])),
  semanticBones: Object.fromEntries(Object.entries(profile.semanticBones).map(([role, name]) => [role, resolve(name).name])),
  handSockets: Object.fromEntries(Object.entries(profile.handSockets).map(([side, name]) => [side, resolve(name).name])),
  rawRigProfileSha256: sha(rawProfileBytes), runtimeNamesVerified: true, nameChanges,
  loadedDefaultIsAuthoredNeutral: true,
  actualExportedRestJointsMeaning: 'Legacy adapter field name: these full matrices guard the actual loaded default authored-neutral nodes, not inverse-bind rest.',
  namingNote: 'Actual GLTFLoader parser.associations by node index; original GLB and raw profile are unchanged.' };
const meshes = []; gltf.scene.traverse(object => { if (object.isMesh) meshes.push(object); });
const inverseBinds = new Map(), parts = [], usedJoints = new Map();
let maxWeightSumError = 0, invalidAttributes = 0, inverseBindAgreementError = 0;
for (const mesh of meshes) {
  const geometry = mesh.geometry, weights = geometry.getAttribute('skinWeight'), indices = geometry.getAttribute('skinIndex');
  if (!mesh.isSkinnedMesh || !weights || !indices) { issues.push({ mesh: mesh.name, issue: 'Missing actual skin' }); continue; }
  for (const attribute of Object.values(geometry.attributes)) for (const value of attribute.array)
    if (!Number.isFinite(value)) invalidAttributes++;
  mesh.skeleton.bones.forEach((bone, index) => {
    const inverse = mesh.skeleton.boneInverses[index];
    if (inverseBinds.has(bone)) inverseBindAgreementError = Math.max(inverseBindAgreementError, matrixError(inverse, inverseBinds.get(bone)));
    else inverseBinds.set(bone, inverse.clone());
  });
  let multipleInfluenceVertices = 0;
  for (let vertex = 0; vertex < weights.count; vertex++) {
    let sum = 0, count = 0;
    for (let component = 0; component < 4; component++) {
      const weight = weights.getComponent(vertex, component), index = indices.getComponent(vertex, component);
      sum += weight;
      if (weight > 1e-6) {
        count++;
        if (!mesh.skeleton.bones[index]) issues.push({ mesh: mesh.name, vertex, invalidJoint: index });
        else { const name = mesh.skeleton.bones[index].name; usedJoints.set(name, (usedJoints.get(name) ?? 0) + 1); }
      }
      if (weight < 0) issues.push({ mesh: mesh.name, vertex, negativeWeight: weight });
    }
    maxWeightSumError = Math.max(maxWeightSumError, Math.abs(1 - sum));
    if (count > 1) multipleInfluenceVertices++;
  }
  parts.push({ name: mesh.name, material: mesh.material.name, vertices: weights.count, multipleInfluenceVertices, bones: mesh.skeleton.bones.length });
}
const p = new THREE.Vector3();
function capture() {
  const vertices = new Map(), box = new THREE.Box3(); let invalidVertices = 0;
  for (const mesh of meshes) {
    mesh.skeleton?.update(); const points = [];
    for (let vertex = 0; vertex < mesh.geometry.attributes.position.count; vertex++) {
      mesh.getVertexPosition(vertex, p).applyMatrix4(mesh.matrixWorld);
      if (!p.toArray().every(Number.isFinite)) invalidVertices++; else box.expandByPoint(p);
      points.push(p.clone());
    }
    vertices.set(mesh, points);
  }
  return { vertices, bounds: { min: box.min.toArray(), max: box.max.toArray(), invalidVertices } };
}
const defaultCapture = capture(), defaultSaved = profile.restBonesBlender.map(row => {
  const bone = resolve(row.name); return { bone, matrix: bone.matrix.clone(), auto: bone.matrixAutoUpdate };
});
const restRows = new Map(profile.restBonesBlender.map(row => [row.name, row])), bridges = new Map(), bindings = [];
let defaultNodeGuardError = 0, rawSourceNeutralWorldError = 0, inverseBindVsSourceRestError = 0;
for (const row of profile.actualExportedRestJoints)
  defaultNodeGuardError = Math.max(defaultNodeGuardError, matrixError(resolve(row.name).matrixWorld, mat(row.restWorldMatrixRows)));
for (const row of profile.authoredNeutralBonesBlender)
  rawSourceNeutralWorldError = Math.max(rawSourceNeutralWorldError, matrixError(resolve(row.name).matrixWorld, C.clone().multiply(mat(row.worldMatrixRows))));
for (const row of restRows.values()) {
  const bone = resolve(row.name), inverse = inverseBinds.get(bone);
  if (!inverse) throw new Error('Missing true inverse bind: ' + row.name);
  const bind = inverse.clone().invert(), expected = C.clone().multiply(mat(row.matrixLocalRows));
  inverseBindVsSourceRestError = Math.max(inverseBindVsSourceRestError, matrixError(bind, expected));
  const bridge = expected.clone().invert().multiply(bind); bridges.set(row.name, bridge);
  bindings.push({ name: row.name, actualThreeName: bone.name, bindWorldMatrixRows: [0,1,2,3].map(r => [0,1,2,3].map(c => bind.elements[c*4+r])) });
}
runtimeProfile.actualInverseBindRestJoints = bindings;
runtimeProfile.defaultVersusBindingRestSeparated = true;
function applySourcePose(basis) {
  const source = new Map(), desired = new Map();
  function world(name) {
    if (source.has(name)) return source.get(name);
    const row = restRows.get(name), parent = restRows.get(row.parent);
    const local = parent ? mat(parent.matrixLocalRows).invert().multiply(mat(row.matrixLocalRows)) : mat(row.matrixLocalRows);
    const result = (parent ? world(parent.name).clone().multiply(local) : local)
      .multiply(basis[name] ? mat(basis[name]) : identity);
    source.set(name, result); return result;
  }
  for (const name of restRows.keys()) desired.set(name, C.clone().multiply(world(name)).multiply(bridges.get(name)));
  for (const row of restRows.values()) {
    const bone = resolve(row.name), parent = restRows.has(row.parent) ? desired.get(row.parent) : bone.parent?.matrixWorld ?? identity;
    bone.matrix.copy(parent.clone().invert().multiply(desired.get(row.name))); bone.matrixAutoUpdate = false;
  }
  gltf.scene.updateMatrixWorld(true); return desired;
}
const cases = {}, legNames = [...restRows.keys()].filter(name => /HARRY_(Thigh|Shin|Foot|Toe)\.[LR]$/.test(name));
let bindingCapture, maximumStandVersusDefaultSkinMeters = 0, maximumNeutralFootDisplacementMeters = 0;
try {
  applySourcePose({}); bindingCapture = capture();
  for (const mesh of meshes) if (mesh.material.name === 'Harry_Leather')
    for (let i = 0; i < defaultCapture.vertices.get(mesh).length; i++)
      maximumNeutralFootDisplacementMeters = Math.max(maximumNeutralFootDisplacementMeters,
        defaultCapture.vertices.get(mesh)[i].distanceTo(bindingCapture.vertices.get(mesh)[i]));
  for (const kind of ['stand', 'raised-hand', 'riding']) {
    const basis = profile.clothTopologyAndWeights.attempt17ReviewPoseBasisRows[kind];
    if (Object.keys(basis).length !== restRows.size) throw new Error('Incomplete actual pose basis: ' + kind);
    applySourcePose(basis); const posed = capture(), bones = [];
    for (const name of restRows.keys()) bones.push({ name,
      maximumMatrixError: matrixError(resolve(name).matrixWorld, C.clone().multiply(mat(profile.authoredReviewPoseWorldBlender[kind][name]))) });
    if (kind === 'stand') for (const mesh of meshes) for (let i = 0; i < posed.vertices.get(mesh).length; i++)
      maximumStandVersusDefaultSkinMeters = Math.max(maximumStandVersusDefaultSkinMeters,
        posed.vertices.get(mesh)[i].distanceTo(defaultCapture.vertices.get(mesh)[i]));
    const hands = {};
    if (kind === 'riding') for (const side of ['L', 'R']) {
      const body = meshes.find(mesh => mesh.material.name === 'Harry_Skin');
      const handBones = new Set([...restRows.keys()].filter(name => name.endsWith('.' + side)
        && ['_Hand.', '_Thumb.', '_Index.', '_Middle.', '_Ring.', '_Little.'].some(part => name.includes(part))).map(name => resolve(name).name));
      const box = new THREE.Box3(), weights = body.geometry.getAttribute('skinWeight'), indices = body.geometry.getAttribute('skinIndex');
      let samples = 0;
      for (let vertex = 0; vertex < weights.count; vertex++) {
        let score = 0; for (let component = 0; component < 4; component++)
          if (handBones.has(body.skeleton.bones[indices.getComponent(vertex, component)].name)) score += weights.getComponent(vertex, component);
        if (score > .2) { box.expandByPoint(posed.vertices.get(body)[vertex]); samples++; }
      }
      const hand = profile.actualNimbusContact.hands[side], raw = hand.actualSkinSurface.boundsBlender;
      const min = [raw[0][0], raw[0][2], -raw[1][1]], max = [raw[1][0], raw[1][2], -raw[0][1]];
      const socket = resolve(profile.handSockets[side]).getWorldPosition(new THREE.Vector3()), target = new THREE.Vector3(...hand.actualPalmSocketBlender).applyMatrix4(C);
      hands[side] = { samples, actualBoundsGame: [box.min.toArray(), box.max.toArray()], expectedBoundsGame: [min, max],
        maximumBoundsErrorMeters: Math.max(...box.min.toArray().map((x,i) => Math.abs(x-min[i])), ...box.max.toArray().map((x,i) => Math.abs(x-max[i]))),
        actualSocketGame: socket.toArray(), expectedSocketGame: target.toArray(), socketErrorMeters: socket.distanceTo(target) };
    }
    cases[kind] = { replayedBones: bones.length, bones,
      maximumWorldMatrixError: Math.max(...bones.map(row => row.maximumMatrixError)),
      legFootWorldMatrixErrors: bones.filter(row => legNames.includes(row.name)), bounds: posed.bounds, hands };
  }
} finally {
  for (const row of defaultSaved) { row.bone.matrix.copy(row.matrix); row.bone.matrixAutoUpdate = row.auto; }
  gltf.scene.updateMatrixWorld(true);
}
if (restRows.size !== 56 || legNames.length !== 8) issues.push({ issue: 'Expected complete 56-bone and 8-leg-foot replay' });
if (maxWeightSumError > 1e-5 || invalidAttributes || inverseBindAgreementError > 1e-9)
  issues.push({ issue: 'Skin attribute or inverse-bind mismatch', maxWeightSumError, invalidAttributes, inverseBindAgreementError });
if (Math.max(defaultNodeGuardError, rawSourceNeutralWorldError, inverseBindVsSourceRestError) > 1e-5)
  issues.push({ issue: 'Default/source neutral or binding rest mismatch', defaultNodeGuardError, rawSourceNeutralWorldError, inverseBindVsSourceRestError });
if (maximumStandVersusDefaultSkinMeters > 1e-5 || maximumNeutralFootDisplacementMeters < .01)
  issues.push({ issue: 'Neutral/bind separation or neutral replay failed', maximumStandVersusDefaultSkinMeters, maximumNeutralFootDisplacementMeters });
if (Object.values(cases).some(row => row.maximumWorldMatrixError > 1e-5 || row.bounds.invalidVertices))
  issues.push({ issue: 'Full authored pose world mismatch or nonfinite skin' });
if (Object.values(cases.riding.hands).some(row => row.maximumBoundsErrorMeters > 1e-5 || row.socketErrorMeters > 1e-5))
  issues.push({ issue: 'Actual riding hands/socket mismatch', hands: cases.riding.hands });
const name = raw => resolve(raw).name, contact = profile.actualNimbusContact;
const poseProfile = { glbSha256: sha(bytes), rawProfileSha256: sha(rawProfileBytes), boneRestRevision: 'attempt17c-geometry-fitted-legs-corrected-authored-foot-neutral',
  coordinateRule: 'Blender(x,y,z)->game(x,z,-y); local deltas retain authored bone axes; default is neutral, IBM is binding rest.',
  robeHelperBones: Object.fromEntries(Object.entries(profile.robeHelperBones).map(([role, raw]) => [role, name(raw)])),
  robeRideDrivers: { control: profile.robeRideDrivers.control, localDeltaWXYZ: Object.fromEntries(Object.entries(profile.robeRideDrivers.localDeltaWXYZ).map(([raw,value]) => [name(raw), value])) },
  fingerGripLocalDeltas: Object.fromEntries(Object.entries(profile.fingerGripLocalDeltas).map(([raw,value]) => [name(raw), value])),
  actualNimbusContact: contact,
  gripsGame: Object.fromEntries(Object.entries(contact.nimbus.grips).map(([side,row]) => [side,
    Object.fromEntries(['point', 'surface', 'axis'].map(key => [key, new THREE.Vector3(...row[key]).applyMatrix3(new THREE.Matrix3().setFromMatrix4(C)).toArray()]))])),
  bodyLeanRadians: .62, headCounterLean: true, defaultAlreadyIncludesFootNeutral: true,
  acceptance: 'CPU candidate metadata only; actual browser anatomy/contact and game integration remain pending.' };
for (const grip of Object.values(poseProfile.gripsGame)) grip.palmTarget = grip.point;
const audit = { schemaVersion: 2, glbSha256: sha(bytes), rawProfileSha256: sha(rawProfileBytes), helperSha256: sha(fs.readFileSync(import.meta.filename)),
  method: 'Actual GLTFLoader geometry, skins and inverse binds; textures omitted only in memory. Full 56-bone/three-pose CPU replay from true IBM calibration, not default-node bridge.',
  naming: nameChanges, actualLoadedMeshes: meshes.length, actualLoadedSkinnedMeshes: meshes.filter(mesh => mesh.isSkinnedMesh).length,
  drawPrimitives: original.meshes.reduce((n, mesh) => n + mesh.primitives.length, 0), parts,
  skin: { maxWeightSumError, invalidAttributes, usedJointCount: usedJoints.size, inverseBindAgreementError },
  authoredNeutralBoundsYUp: defaultCapture.bounds, bindingRestBoundsYUp: bindingCapture.bounds,
  defaultNodeGuardError, rawSourceNeutralWorldError, inverseBindVsSourceRestError,
  maximumStandVersusDefaultSkinMeters, maximumNeutralFootDisplacementMeters,
  neutralDeformationMeaning: 'Nonzero foot deformation from binding rest to the authored neutral is expected. No all-body geometry guard is relaxed.',
  sourceFilesUnchanged: sha(fs.readFileSync(file('harry-player-candidate.glb'))) === sha(bytes) && sha(fs.readFileSync(file('rig-profile.json'))) === sha(rawProfileBytes),
  cases, issues, passed: issues.length === 0,
  acceptance: { gameIntegration: false, actualBrowser: false, filmLikeness: false, skinSurfaceContact: false },
  limitations: ['CPU geometry evaluation does not decode pixels or render materials.', 'Material primitives remain separate draws.',
    'This replay verifies authored pose matrices; procedural game motion and actual finger/cloth surfaces need separate checks.'] };
const write = (name, value) => fs.writeFileSync(file(name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
write('runtime-three-profile.json', runtimeProfile); write('runtime-independent-audit.json', audit);
write('pose-contact-three-profile.json', poseProfile); write('ride-pose-independent-audit.json', audit);
console.log(JSON.stringify({ passed: audit.passed, glbSha256: audit.glbSha256,
  runtimeProfileSha256: sha(fs.readFileSync(file('runtime-three-profile.json'))), poseProfileSha256: sha(fs.readFileSync(file('pose-contact-three-profile.json'))),
  defaultNodeGuardError, rawSourceNeutralWorldError, inverseBindVsSourceRestError, maximumStandVersusDefaultSkinMeters,
  maximumNeutralFootDisplacementMeters, cases: Object.fromEntries(Object.entries(cases).map(([kind, row]) => [kind,
    { replayedBones: row.replayedBones, maximumWorldMatrixError: row.maximumWorldMatrixError, hands: row.hands }])), issues }));
if (!audit.passed) process.exitCode = 1;
