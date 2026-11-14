import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const root = path.resolve(import.meta.dirname, '..');
const base = 'assets/production/world-v1/cast-detail-g';
const batch = process.argv[2] ?? 'forest-ghibli-04';
const layout = JSON.parse(fs.readFileSync(path.join(root, base, batch, 'layout.json'), 'utf8'));
const roster = JSON.parse(fs.readFileSync(path.join(root, 'assets/production/world-v1/parade-cast-f/roster.json'), 'utf8'));
globalThis.self = globalThis;
globalThis.createImageBitmap = async blob => {
  const buffer = Buffer.from(await blob.arrayBuffer());
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), close() {} };
};
const buffer = fs.readFileSync(path.join(root, layout.runtime));
const gltf = await new GLTFLoader().parseAsync(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength), '');
gltf.scene.updateMatrixWorld(true);
const records = [];
const character = id => gltf.scene.getObjectByName(layout.characters.find(row => row.id === id).characterRoot);
const canonicalHeight = id => roster.characters.find(row => row.id === id).height;
const rayHits = (object, x, y, meshes) => new THREE.Raycaster(new THREE.Vector3(x, y, -10), new THREE.Vector3(0, 0, 1), 0, 20).intersectObjects(meshes ?? object.children, true);

{
  const object = character('chihiro');
  const height = canonicalHeight('chihiro');
  const level = height * .51 - .13;
  const red = [];
  object.traverse(mesh => {
    if (mesh.isMesh && [mesh.material].flat().some(material => material.name.includes('rust_red_cloth'))) red.push(mesh);
  });
  assert(red.length > 0);
  const left = rayHits(object, -height * .052, level, red);
  const right = rayHits(object, height * .052, level, red);
  const gap = rayHits(object, 0, level, red);
  assert(left.length && right.length, 'Both actual separate short trouser legs must exist at the hem');
  assert.equal(gap.length, 0, 'The space between short trouser legs must be a real opening, not a red skirt ring');
  records.push({ check: 'Real split shorts', leftHits: left.length, rightHits: right.length, centralGapHits: gap.length, sampleHeightMeters: level });
}
{
  const object = character('lin');
  const hits = rayHits(object, canonicalHeight('lin') * .052, .092);
  assert(hits.length, 'The lower leg must meet the bare foot, without the previously visible ankle gap');
  records.push({ check: 'Actual ankle-to-foot overlap', hits: hits.length, sampleHeightMeters: .092 });
}
{
  const object = character('chihiro');
  const row = layout.characters.find(row => row.id === 'chihiro');
  const head = object.getObjectByName(row.headSocket).getWorldPosition(new THREE.Vector3());
  const sample = head.y + .147 * .94;
  let width = 0;
  object.traverse(mesh => {
    if (!mesh.isMesh || ![mesh.material].flat().some(material => material.name.includes('G_chihiro_hair_volume'))) return;
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      const vertex = mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
      if (Math.abs(vertex.y - sample) < .004) width = Math.max(width, Math.abs(vertex.x - head.x));
    }
  });
  assert(width > .050, 'The high crown must retain a rounded skull section, instead of narrowing into the rejected pointed cap');
  records.push({ check: 'Rounded crown section', halfWidthMeters: width, sampleHeightMeters: sample });
}
for (const row of layout.characters) {
  const object = character(row.id);
  const bones = [];
  const skins = [];
  object.traverse(node => { if (node.isBone && /Finger_|Thumb_/.test(node.name)) bones.push(node); if (node.isSkinnedMesh) skins.push(node); });
  assert.equal(bones.length, 20, row.id + ' must have real two-segment finger/thumb joints on both hands');
  let supported = 0;
  for (const bone of bones) {
    let count = 0;
    for (const mesh of skins) {
      const index = mesh.skeleton.bones.indexOf(bone);
      if (index < 0) continue;
      const indices = mesh.geometry.attributes.skinIndex;
      const weights = mesh.geometry.attributes.skinWeight;
      for (let vertex = 0; vertex < indices.count; vertex++) {
        for (let component = 0; component < 4; component++) {
          if (indices.getComponent(vertex, component) === index && weights.getComponent(vertex, component) > .05) count++;
        }
      }
    }
    if (count > 2) supported++;
  }
  assert.equal(supported, 20, row.id + ' all new finger joints must deform real geometry, not be unused metadata');
  records.push({ check: 'Actual weighted finger phalanges', id: row.id, weightedJoints: supported });
}
const report = { passed: true, sourceSha256: layout.sourceSha256, runtimeSha256: layout.runtimeSha256, records, scope: 'Targeted anatomy regressions in actual G04 GLB. These checks cannot accept character likeness or final art.' };
fs.writeFileSync(path.join(root, base, batch, 'anatomy-verification.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
