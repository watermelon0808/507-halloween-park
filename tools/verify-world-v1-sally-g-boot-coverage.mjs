import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const root = path.resolve(import.meta.dirname, '..');
const base = path.join(root, 'assets/production/world-v1/cast-detail-g');
globalThis.self = globalThis;
globalThis.createImageBitmap = async blob => {
  const b = Buffer.from(await blob.arrayBuffer());
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), close() {} };
};
const results = [];
for (const name of process.argv.slice(2)) {
  const directory = path.join(base, name), layout = JSON.parse(fs.readFileSync(path.join(directory, 'layout.json')));
  const bytes = fs.readFileSync(path.join(root, layout.runtime));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), layout.runtimeSha256);
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const row = layout.characters.find(r => r.id === 'sally'), actor = gltf.scene.getObjectByName(row.characterRoot);
  actor.updateMatrixWorld(true);
  const candidates = [];
  actor.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const a = mesh.geometry.attributes;
    const groups = mesh.geometry.groups.length ? mesh.geometry.groups : [{ start: 0, count: mesh.geometry.index?.count ?? a.position.count, materialIndex: 0 }];
    const vertices = new Set();
    for (const group of groups) {
      const material = [mesh.material].flat()[group.materialIndex];
      if (!material?.name.includes('sally_sculpted_skin')) continue;
      for (let q = group.start; q < group.start + group.count; q++) vertices.add(mesh.geometry.index ? mesh.geometry.index.getX(q) : q);
    }
    for (const vertex of vertices) {
      const p = new THREE.Vector3().fromBufferAttribute(a.position, vertex);
      if (!(Math.abs(p.x) > .07 && ((p.y > .115 && p.y < .195) || (p.y > .24 && p.y < .345)))) continue;
      const normal = new THREE.Vector3().fromBufferAttribute(a.normal, vertex);
      normal.y = 0;
      if (normal.length() < .4) continue;
      candidates.push({ mesh, vertex, normal: normal.normalize(), section: p.y < .20 ? 'boot' : 'stocking' });
    }
  });
  const frames = [];
  for (const [clipName, ratio] of [['idle', 0], ['walk', .25], ['walk', .65], ['greet', .3]]) {
    const clip = gltf.animations.find(c => c.name === row.clips[clipName]);
    const mixer = new THREE.AnimationMixer(actor), action = mixer.clipAction(clip);
    action.play(); mixer.setTime(clip.duration * ratio); actor.updateMatrixWorld(true);
    // Freeze each actual native pose once. Raycasting a SkinnedMesh recomputes
    // bone transforms per triangle per ray and made this screen unnecessarily slow.
    const surface = new THREE.Group();
    actor.traverse(mesh => {
      if (!mesh.isSkinnedMesh) return;
      const geometry = mesh.geometry.clone(), p = geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const value = new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i);
        mesh.applyBoneTransform(i, value).applyMatrix4(mesh.matrixWorld);
        p.setXYZ(i, value.x, value.y, value.z);
      }
      geometry.computeBoundingBox(); geometry.computeBoundingSphere();
      surface.add(new THREE.Mesh(geometry, mesh.material));
    });
    surface.updateMatrixWorld(true);
    const counts = { boot: { rays: 0, skinFirstHit: 0, otherSkinOccluders: 0 }, stocking: { rays: 0, skinFirstHit: 0, otherSkinOccluders: 0 } };
    const samples = [];
    for (let q = 0; q < candidates.length; q += Math.max(1, Math.floor(candidates.length / 120))) {
      const c = candidates[q], position = new THREE.Vector3().fromBufferAttribute(c.mesh.geometry.attributes.position, c.vertex);
      c.mesh.applyBoneTransform(c.vertex, position).applyMatrix4(c.mesh.matrixWorld);
      const ray = new THREE.Raycaster(position.clone().addScaledVector(c.normal, .25), c.normal.clone().negate(), 0, .5);
      const hit = ray.intersectObject(surface, true)[0];
      const material = hit && [hit.object.material].flat()[hit.face.materialIndex ?? 0];
      counts[c.section].rays++;
      if (material?.name.includes('sally_sculpted_skin')) {
        const distanceFromTargetSkin = hit.point.distanceTo(position);
        // Inner-leg rays can meet the other, legitimately bare leg first.
        // Only a skin hit at this sampled surface proves local cloth exposure.
        if (distanceFromTargetSkin < .012) counts[c.section].skinFirstHit++;
        else counts[c.section].otherSkinOccluders++;
        if (samples.length < 12) samples.push({ section: c.section, firstMaterial: material.name, point: position.toArray(), hitPoint: hit.point.toArray(), distanceFromTargetSkin });
      }
    }
    frames.push({ clip: clipName, ratio, counts, exposedSkinSamples: samples });
    for (const mesh of surface.children) mesh.geometry.dispose();
    mixer.stopAllAction(); mixer.uncacheRoot(actor);
  }
  results.push({ sourceRevision: layout.id, sourceSha256: layout.sourceSha256, runtimeSha256: layout.runtimeSha256,
    sampledSourceSkinVertices: candidates.length, frames });
}
const report = { scope: 'Actual native skin deformations and outside-in rays on expected covered lower leg. Screening for skin-through-cloth only; exact silhouette, visual quality and native contact still require source renders.', results, userApproved: false };
fs.writeFileSync(path.join(base, 'art-sally-boot-coverage-verification.json'), JSON.stringify(report, null, 2) + '\n');
for (const r of results) console.log(JSON.stringify({ sourceRevision: r.sourceRevision, candidates: r.sampledSourceSkinVertices,
  frames: r.frames.map(f => ({ clip: f.clip, ratio: f.ratio, counts: f.counts })) }));
