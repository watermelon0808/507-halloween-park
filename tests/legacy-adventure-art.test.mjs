import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createQuests } from '../src/quests.js';
import { createRelicWorld } from '../src/relic-world.js';
import { attachLegacyAdventureArt } from '../src/legacy-adventure-art.js';

async function model() {
  const bytes = await readFile(new URL('../assets/park/legacy-adventures.glb', import.meta.url));
  const length = bytes.readUInt32LE(12), json = JSON.parse(bytes.subarray(20, 20 + length)), original = structuredClone(json);
  json.images = []; json.textures = [];
  for (const material of json.materials) {
    delete material.normalTexture; delete material.occlusionTexture; delete material.emissiveTexture;
    delete material.pbrMetallicRoughness.baseColorTexture; delete material.pbrMetallicRoughness.metallicRoughnessTexture;
  }
  json.buffers[0].uri = `data:application/octet-stream;base64,${bytes.subarray(28 + length).toString('base64')}`;
  globalThis.ProgressEvent ??= class { constructor(type, values) { Object.assign(this, { type }, values); } };
  return { asset: await new GLTFLoader().parseAsync(JSON.stringify(json), ''), original };
}
function fixture() {
  const scene = new THREE.Scene(), state = { player: { position: new THREE.Vector3(-133, 0, -143), mode: 'walk' }, dayMode: 'night', time: 10 };
  const quests = createQuests({ scene, getState: () => state }), relicWorld = createRelicWorld(scene);
  return { scene, state, quests, relicWorld };
}
const snapshot = (phase = 0, extra = {}) => ({ id: 'test-party', phase, status: 'active', collected: [], runeProgress: 0, guard: { hp: 180, maxHp: 180, weakElement: 'water' }, ...extra });
function meshes(root) { const values = []; root.traverse(node => { if (node.isMesh) values.push(node); }); return values; }
function finite(root) { root.updateMatrixWorld(true); root.traverse(node => assert.ok(node.matrixWorld.elements.every(Number.isFinite), node.name)); }

test('all seven challenge and eight relic asset classes have new UV/PBR authoring and separate motion templates', async () => {
  const { asset, original } = await model(), report = JSON.parse(await readFile(new URL('../assets/production/legacy-adventures-v1/report.json', import.meta.url), 'utf8'));
  assert.equal(report.coverage.length, 15); assert.equal(asset.scene.children.length, 36); assert.equal(original.images.length, 3);
  assert.ok(original.images.every(image => Number.isInteger(image.bufferView) && !image.uri));
  assert.equal(original.materials.filter(m => m.pbrMetallicRoughness.baseColorTexture && m.normalTexture && m.pbrMetallicRoughness.metallicRoughnessTexture).length, 5);
  for (const node of meshes(asset.scene)) {
    assert.ok(node.geometry.attributes.uv && node.geometry.attributes.normal);
    assert.ok(node.geometry.attributes.position.array.every(Number.isFinite));
  }
  for (const key of ['relic-guard-body', 'relic-guard-arm-left', 'relic-guard-arm-right', 'relic-guard-core', 'relic-chest', 'relic-chest-lid', 'relic-gate', 'quest-maze-wall']) assert.ok(asset.scene.getObjectByName('adventure-' + key));
});

test('replacement retains all shared collider phases and existing quest triggers while new pieces follow their parents', async () => {
  const f = fixture(), q = f.quests.artHooks, r = f.relicWorld.artHooks, before = [];
  for (let phase = 0; phase <= 5; phase++) { f.relicWorld.update(phase, snapshot(phase)); before.push(JSON.stringify(f.relicWorld.colliders)); }
  f.scene.updateMatrixWorld(true);
  const questColliders = JSON.stringify(f.quests.colliders), ringTransforms = q.rings.map(node => node.matrix.toArray()), { asset } = await model();
  const art = attachLegacyAdventureArt({ ...f, asset });
  try {
    for (let phase = 0; phase <= 5; phase++) {
      f.relicWorld.update(100 + phase, snapshot(phase)); art.update(100 + phase, 1); finite(f.scene);
      assert.equal(JSON.stringify(f.relicWorld.colliders), before[phase]);
    }
    assert.equal(JSON.stringify(f.quests.colliders), questColliders);
    assert.deepEqual(q.rings.map(node => node.matrix.toArray()), ringTransforms);
    assert.equal(q.walls.geometry.attributes.position.count > 8, true);
    assert.ok(q.walls.geometry.attributes.uv); assert.ok(q.debris.geometry.attributes.normal);
    assert.ok(f.quests.start('runes')); f.quests.update(.016, 10); art.update(10, 1); finite(f.scene);
    const plate = q.pads[0].getObjectByName('authored-quest-pad'), s1 = plate.getWorldScale(new THREE.Vector3()).y;
    f.quests.update(.016, 11); art.update(11, 1);
    assert.ok(s1 > plate.getWorldScale(new THREE.Vector3()).y * 2.5, 'real memory demo still raises the selected plate');
    assert.ok(r.gates.every(gate => gate.parts.every(node => node.children.length > 0)));
  } finally { art.dispose(); f.quests.dispose(); f.relicWorld.dispose(); }
});

test('authority still drives gate rise, clue pickup, sentinel death fade and chest hinge without fading architecture', async () => {
  const f = fixture(), { asset } = await model(), art = attachLegacyAdventureArt({ ...f, asset }), r = f.relicWorld.artHooks;
  try {
    f.relicWorld.update(1, snapshot(0)); art.update(1, 0);
    const gate = r.gates[0].parts[0], initialY = gate.position.y;
    f.relicWorld.update(2, snapshot(1)); art.update(2, 0); f.relicWorld.update(2.4, snapshot(1)); art.update(2.4, 0);
    assert.ok(gate.position.y > initialY + 3 && gate.visible);
    f.relicWorld.update(3, snapshot(1)); assert.equal(gate.visible, false);
    f.relicWorld.update(4, { ...snapshot(0), id: 'new-party' });
    f.relicWorld.update(5, { ...snapshot(0, { collected: ['clue-0'] }), id: 'new-party' });
    f.relicWorld.update(5.24, { ...snapshot(0, { collected: ['clue-0'] }), id: 'new-party' });
    assert.ok(r.clues[0].base.visible && r.clues[0].base.scale.x < .48);
    f.relicWorld.update(6, snapshot(4)); art.update(6, 1);
    f.relicWorld.update(7, snapshot(5, { guard: { hp: 0 } })); f.relicWorld.update(7.8, snapshot(5, { guard: { hp: 0 } })); art.update(7.8, 1);
    assert.ok(Math.abs(r.guard.rotation.z) > 1);
    const guardian = r.guard.getObjectByName('authored-relic-guard-body');
    assert.ok(meshes(guardian).every(node => node.material.opacity < 1));
    assert.ok(meshes(r.root.getObjectByName('authored-relic-static')).every(node => node.material.opacity === 1));
    f.relicWorld.update(8, snapshot(5, { status: 'complete', guard: { hp: 0 } })); f.relicWorld.update(8.35, snapshot(5, { status: 'complete', guard: { hp: 0 } })); art.update(8.35, 1);
    assert.ok(r.lid.rotation.x < -.4 && r.lid.rotation.x > -1.15); finite(f.scene);
    assert.equal(r.lid.getObjectByName('authored-relic-chest-lid').parent, r.lid);
  } finally { art.dispose(); f.quests.dispose(); f.relicWorld.dispose(); }
});

test('shared replacement disposes once and restores original visuals/instancing/occluders', async () => {
  const f = fixture(), { asset } = await model(), q = f.quests.artHooks, oldGeometry = q.walls.geometry, oldMaterial = q.walls.material;
  const geometry = new Set(meshes(asset.scene).map(node => node.geometry)), oldOccluders = [...f.relicWorld.cameraOccluders]; let released = 0, originalReleased = 0;
  geometry.forEach(g => g.addEventListener('dispose', () => released++)); oldGeometry.addEventListener('dispose', () => originalReleased++);
  const art = attachLegacyAdventureArt({ ...f, asset }); art.dispose(); art.dispose();
  assert.equal(released, geometry.size); assert.equal(originalReleased, 0); assert.equal(q.walls.geometry, oldGeometry); assert.equal(q.walls.material, oldMaterial);
  assert.deepEqual(f.relicWorld.cameraOccluders, oldOccluders);
  f.quests.dispose(); f.relicWorld.dispose();
});
