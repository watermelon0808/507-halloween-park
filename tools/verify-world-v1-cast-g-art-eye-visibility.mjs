import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const root = path.resolve(import.meta.dirname, '..');
const base = path.join(root, 'assets/production/world-v1/cast-detail-g');
const index = JSON.parse(fs.readFileSync(path.join(base, 'art-index.json')));
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
globalThis.self = globalThis;
globalThis.createImageBitmap = async blob => {
  const bytes = Buffer.from(await blob.arrayBuffer());
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), close() {} };
};
const records = [];
for (const batch of index.batches) {
  const layout = JSON.parse(fs.readFileSync(path.join(root, batch.layout)));
  const bytes = fs.readFileSync(path.join(root, layout.runtime));
  assert.equal(sha(bytes), layout.runtimeSha256);
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  for (const row of layout.characters) {
    const actor = gltf.scene.getObjectByName(row.characterRoot);
    actor.updateMatrixWorld(true);
    const centres = [[], []];
    actor.traverse(mesh => {
      if (!mesh.isSkinnedMesh) return;
      const materials = [mesh.material].flat();
      const geometry = mesh.geometry;
      const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: geometry.index?.count ?? geometry.attributes.position.count, materialIndex: 0 }];
      for (const group of groups) {
        if (!materials[group.materialIndex]?.name.includes('anatomical_pupil')) continue;
        const links = new Map();
        for (let i = group.start; i < group.start + group.count; i += 3) {
          const ids = [0, 1, 2].map(k => geometry.index ? geometry.index.getX(i + k) : i + k);
          for (const a of ids) {
            if (!links.has(a)) links.set(a, new Set());
            for (const b of ids) links.get(a).add(b);
          }
        }
        const unseen = new Set(links.keys());
        while (unseen.size) {
          const queue = [unseen.values().next().value], vertices = [];
          unseen.delete(queue[0]);
          for (let q = 0; q < queue.length; q++) {
            const i = queue[q]; vertices.push(i);
            for (const adjacent of links.get(i)) if (unseen.delete(adjacent)) queue.push(adjacent);
          }
          // The same black material is used by small mouth/nostril creases.
          // Actual authored pupil lenses are the connected 300+ vertex parts.
          if (vertices.length < 100) continue;
          for (const i of vertices) {
            const point = new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, i);
            mesh.applyBoneTransform(i, point).applyMatrix4(mesh.matrixWorld);
            centres[point.x < 0 ? 0 : 1].push(point);
          }
        }
      }
    });
    const eyes = centres.map((vertices, side) => {
      if (!vertices.length) return null;
      const point = vertices.reduce((sum, v) => sum.add(v), new THREE.Vector3()).multiplyScalar(1 / vertices.length);
      const ray = new THREE.Raycaster(point.clone().add(new THREE.Vector3(0, 0, -3)), new THREE.Vector3(0, 0, 1), 0, 6);
      const hit = ray.intersectObject(actor, true)[0];
      const material = hit && ([hit.object.material].flat()[hit.face.materialIndex ?? 0]);
      const visibleEyeSurface = !!material && /anatomical_pupil|living_sclera|_iris/.test(material.name);
      const intentionalCover = row.id === 'kuang-tianyou' && material?.name === 'PARADE_kuang_tianyou_gray_sunglasses_lens';
      return { side: side ? 'right' : 'left', sampledPupilVertices: vertices.length, actualPupilCentre: point.toArray(),
        firstMaterial: material?.name ?? null, firstMesh: hit?.object.name ?? null, visibleEyeSurface,
        intentionalCover: intentionalCover ? 'Source character wears opaque grey sunglasses.' : null };
    }).filter(Boolean);
    records.push({ id: row.id, sourceRevision: batch.id, sourceSha256: layout.sourceSha256,
      status: !eyes.length ? 'not-applicable-no-new-pupil-geometry' : eyes.every(e => e.visibleEyeSurface || e.intentionalCover) ? 'physical-eye-surface-visible-or-documented-cover' : 'occlusion-needs-investigation', eyes });
  }
}
const result = { scope: 'Actual selected GLB pupil vertices and native skin transforms, frontal first-hit rays. Physical visibility only, not anatomical or original-work quality acceptance.',
  selectedCharacters: records.length, checkedCharacters: records.filter(r => r.eyes.length).length,
  flaggedIds: records.filter(r => r.status === 'occlusion-needs-investigation').map(r => r.id), records, userApproved: false };
fs.writeFileSync(path.join(base, 'art-eye-visibility-verification.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ selected: result.selectedCharacters, checked: result.checkedCharacters, flags: result.flaggedIds }));
