import fs from 'node:fs';
import crypto from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const file = name => new URL(name, import.meta.url);
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const profile = JSON.parse(fs.readFileSync(file('rig-profile.json')));
const bytes = fs.readFileSync(file('harry-player-candidate.glb')), length = bytes.readUInt32LE(12);
const json = JSON.parse(bytes.subarray(20, 20 + length)), original = structuredClone(json);
function strip(value) { if (!value || typeof value !== 'object') return; for (const key of Object.keys(value)) { if (/texture$/i.test(key)) delete value[key]; else strip(value[key]); } }
json.images = []; json.textures = []; json.materials.forEach(strip);
json.buffers[0].uri = 'data:application/octet-stream;base64,' + bytes.subarray(28 + length).toString('base64');
globalThis.ProgressEvent ??= class { constructor(type, values) { Object.assign(this, { type }, values); } };
const gltf = await new GLTFLoader().parseAsync(JSON.stringify(json), ''); gltf.scene.updateMatrixWorld(true);
const byIndex = new Map(); for (const [node, association] of gltf.parser.associations) if (Number.isInteger(association.nodes)) byIndex.set(association.nodes, node);
const resolve = name => { const node = byIndex.get(original.nodes.findIndex(row => row.name === name)); if (!node) throw new Error('Missing actual node ' + name); return node; };
const mat = rows => new THREE.Matrix4().set(...rows.flat());
const C = new THREE.Matrix4().makeRotationX(-Math.PI / 2), rests = new Map(profile.restBonesBlender.map(row => [row.name, row]));
const basis = profile.actualNimbusContact.authoredRideBoneBasisRows, sourcePoses = new Map(), targets = new Map(), bridges = {};
function sourcePose(name) {
  if (sourcePoses.has(name)) return sourcePoses.get(name);
  const rest = rests.get(name), local = mat(basis[name]);
  const pose = rest.parent ? sourcePose(rest.parent).clone().multiply(mat(rests.get(rest.parent).matrixLocalRows).invert()).multiply(mat(rest.matrixLocalRows)).multiply(local) : mat(rest.matrixLocalRows).multiply(local);
  sourcePoses.set(name, pose); return pose;
}
for (const rest of rests.values()) {
  const node = resolve(rest.name);
  const bridge = C.clone().multiply(mat(rest.matrixLocalRows)).invert().multiply(node.matrixWorld);
  bridges[rest.name] = bridge.toArray(); targets.set(node, C.clone().multiply(sourcePose(rest.name)).multiply(bridge));
}
gltf.scene.traverse(node => {
  if (!targets.has(node)) return;
  node.parent?.updateWorldMatrix(true, false);
  node.matrixAutoUpdate = false;
  node.matrix.copy(node.parent ? node.parent.matrixWorld.clone().invert().multiply(targets.get(node)) : targets.get(node));
  node.matrix.decompose(node.position, node.quaternion, node.scale); node.updateMatrixWorld(true);
});
gltf.scene.updateMatrixWorld(true);
const skins = []; gltf.scene.traverse(node => { if (node.isSkinnedMesh) { node.skeleton.update(); skins.push(node); } });
const body = skins.find(node => node.material.name === 'Harry_Skin'); if (!body) throw new Error('Actual exported body skin missing');
const results = {}, p = new THREE.Vector3();
for (const side of ['L', 'R']) {
  const handBones = new Set([...rests.keys()].filter(name => name.endsWith('.' + side) && ['_Hand.', '_Thumb.', '_Index.', '_Middle.', '_Ring.', '_Little.'].some(part => name.includes(part))).map(name => resolve(name).name));
  const box = new THREE.Box3(), weights = body.geometry.attributes.skinWeight, indices = body.geometry.attributes.skinIndex; let samples = 0;
  for (let vertex = 0; vertex < weights.count; vertex++) {
    let score = 0; for (let i = 0; i < 4; i++) if (handBones.has(body.skeleton.bones[indices.getComponent(vertex, i)].name)) score += weights.getComponent(vertex, i);
    if (score <= .2) continue;
    body.getVertexPosition(vertex, p); box.expandByPoint(p.applyMatrix4(body.matrixWorld)); samples++;
  }
  const hand = profile.actualNimbusContact.hands[side], raw = hand.actualSkinSurface.boundsBlender;
  const expectedMin = [raw[0][0], raw[0][2], -raw[1][1]], expectedMax = [raw[1][0], raw[1][2], -raw[0][1]];
  const socket = resolve(profile.handSockets[side]).getWorldPosition(new THREE.Vector3()), goal = new THREE.Vector3(...hand.actualPalmSocketBlender).applyMatrix4(C);
  results[side] = { samples, actualBoundsGame: [box.min.toArray(), box.max.toArray()], expectedBoundsGame: [expectedMin, expectedMax],
    maximumBoundsErrorMeters: Math.max(...box.min.toArray().map((v, i) => Math.abs(v - expectedMin[i])), ...box.max.toArray().map((v, i) => Math.abs(v - expectedMax[i]))),
    actualSocketGame: socket.toArray(), expectedSocketGame: goal.toArray(), socketErrorMeters: socket.distanceTo(goal) };
}
const nameChanges = new Map(JSON.parse(fs.readFileSync(file('runtime-three-profile.json'))).nameChanges.map(row => [row.rawGltfName, row.actualThreeName]));
const name = raw => nameChanges.get(raw) || raw, contact = profile.actualNimbusContact;
const poseMetadata = { glbSha256: sha(bytes), boneRestRevision: 'geometry-fitted-hand-PCA-after-attempt13', coordinateRule: 'Blender world(x,y,z) -> game(x,z,-y); local deltas are in each actual authored bone frame',
  robeHelperBones: Object.fromEntries(Object.entries(profile.robeHelperBones).map(([role, raw]) => [role, name(raw)])),
  robeRideDrivers: { control: profile.robeRideDrivers.control, localDeltaWXYZ: Object.fromEntries(Object.entries(profile.robeRideDrivers.localDeltaWXYZ).map(([raw, value]) => [name(raw), value])) },
  fingerGripLocalDeltas: Object.fromEntries(Object.entries(profile.fingerGripLocalDeltas).map(([raw, value]) => [name(raw), value])),
  actualNimbusContact: contact, gripsGame: Object.fromEntries(Object.entries(contact.nimbus.grips).map(([side, row]) => [side, Object.fromEntries(['point', 'surface', 'axis'].map(key => [key, new THREE.Vector3(...row[key]).applyMatrix3(new THREE.Matrix3().setFromMatrix4(C)).toArray()]))])),
  bodyLeanRadians: .62, headCounterLean: true, acceptance: 'Pending style/native gameplay review; finite surface samples are not an exact triangle intersection certificate' };
for (const grip of Object.values(poseMetadata.gripsGame)) grip.palmTarget = grip.point;
const audit = { schemaVersion: 1, glbSha256: sha(bytes), sourceProfileSha256: sha(fs.readFileSync(file('rig-profile.json'))),
  method: 'Independent actual GLTFLoader/SkinnedMesh CPU replay of all authored rest+basis matrices, with measured per-node export frame bridges; no renderer, game input or runtime source edit',
  replayedBones: targets.size, exportFrameBridges: bridges, hands: results, boundsWithin10Micrometers: Object.values(results).every(row => row.maximumBoundsErrorMeters < 1e-5), socketsWithin10Micrometers: Object.values(results).every(row => row.socketErrorMeters < 1e-5),
  glbUnchanged: sha(fs.readFileSync(file('harry-player-candidate.glb'))) === sha(bytes), nativeGameplayAcceptance: false, filmLikenessAcceptance: false };
fs.writeFileSync(file('pose-contact-three-profile.json'), JSON.stringify(poseMetadata, null, 2) + '\n', { flag: 'wx' });
fs.writeFileSync(file('ride-pose-independent-audit.json'), JSON.stringify(audit, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ hands: results, boundsWithin10Micrometers: audit.boundsWithin10Micrometers, socketsWithin10Micrometers: audit.socketsWithin10Micrometers, auditSha256: sha(fs.readFileSync(file('ride-pose-independent-audit.json'))), poseMetadataSha256: sha(fs.readFileSync(file('pose-contact-three-profile.json'))) }));
