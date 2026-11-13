import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createWorld } from '../src/world.js';
import { loadProductionScenery } from '../src/production-scenery.js';
import { MAIN_SCENERY_COLLIDERS } from '../src/production-layout.js';
import { ALL_TICKET_NPCS } from '../src/ride-state.js';
import { SITES } from '../src/adventure-rules.js';
import { TRAVEL_DESTINATIONS } from '../src/travel-rules.js';

async function model() {
  const bytes = await readFile(new URL('../assets/park/production-scenery.glb', import.meta.url));
  const length = bytes.readUInt32LE(12), json = JSON.parse(bytes.subarray(20, 20 + length));
  const original = structuredClone(json);
  function removeTextureSlots(object) {
    if (!object || typeof object !== 'object') return;
    for (const key of Object.keys(object)) {
      if (key.endsWith('Texture')) delete object[key]; else removeTextureSlots(object[key]);
    }
  }
  json.images = []; json.textures = []; json.materials.forEach(removeTextureSlots);
  json.buffers[0].uri = `data:application/octet-stream;base64,${bytes.subarray(28 + length).toString('base64')}`;
  globalThis.ProgressEvent ??= class ProgressEvent { constructor(type, values) { Object.assign(this, { type }, values); } };
  return { asset: await new GLTFLoader().parseAsync(JSON.stringify(json), ''), original };
}

test('static export excludes rides and offline sky/lights, embeds images and shares one layout contract', async () => {
  const { original } = await model();
  const manifest = original.scenes[0].extras.productionManifest;
  assert.equal(manifest.status, 'integrated-under-review');
  assert.deepEqual(manifest.colliders, [...MAIN_SCENERY_COLLIDERS]);
  assert.ok(original.images.length >= 30 && original.images.every(image => Number.isInteger(image.bufferView)));
  assert.ok(!original.cameras?.length && !original.extensions?.KHR_lights_punctual);
  assert.ok(!original.nodes.some(node => /ride-ferris|ride-carousel|ride-pirate|ride-coaster|PREVIEW_|SOURCE_/.test(node.name ?? '')));
  assert.ok(manifest.declutteredObjects.length >= 8);
  assert.ok(!original.nodes.some(node => ['rail_201','rail_202'].includes(node.extras?.source_name)), 'coaster opening must remove visible rail geometry too');
  const points = [...Object.values(ALL_TICKET_NPCS).map(npc => npc.position), ...Object.values(SITES), ...TRAVEL_DESTINATIONS.map(d => d.position), { x: 0, y: 0, z: 78 }];
  for (const p of points) assert.ok(!manifest.colliders.some(b => p.x > b.minX-.35 && p.x < b.maxX+.35 && p.z > b.minZ-.35 && p.z < b.maxZ+.35 && p.y < b.maxY && p.y+1.8 > b.minY), `walking landing blocked at ${p.x},${p.y},${p.z}`);
  for (const x of [-4.5, 0, 4.5]) for (const z of [35, 48, 62, 80]) {
    assert.ok(!manifest.colliders.some(b => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && b.minY < 2.2 && b.maxY > .3), `main route blocked at ${x},${z}`);
  }
});

test('static attachment replaces duplicate old scenery and collider identities, preserves rides and restores on disposal', async () => {
  const previous = globalThis.document;
  globalThis.document = { createElement() { return { width: 0, height: 0, getContext() { return { fillRect() {}, strokeRect() {}, fillText() {} }; } }; } };
  let world, scene;
  try { scene = new THREE.Scene(); world = createWorld(scene); } finally { globalThis.document = previous; }
  const root = scene.getObjectByName('Halloween Park'), { asset } = await model();
  const oldColliders = [...world.colliders], oldCamera = [...world.cameraOccluders];
  const ground = scene.getObjectByName('park-ground-with-lake-hole'), oldGeometry = ground.geometry;
  const oldWater = scene.getObjectByName('central-lake-water'), wheel = world.productionRideHooks.wheel;
  const geometryRefs = new Set(); asset.scene.traverse(o => { if (o.isMesh) geometryRefs.add(o.geometry); });
  let disposed = 0; geometryRefs.forEach(g => g.addEventListener('dispose', () => disposed++));
  const result = await loadProductionScenery({ root, legacy: world.productionLegacy, colliders: world.colliders, cameraOccluders: world.cameraOccluders, loader: { loadAsync: async () => asset } });
  assert.equal(result.root.parent, root); assert.equal(oldWater.visible, false);
  result.root.traverse(object => { if (object.isMesh) assert.ok([object.material].flat().every(material => !(material.transmission > 0)), 'no small offline water surface may trigger a second whole-scene transmission render'); });
  assert.equal(wheel.visible, true); assert.equal(wheel.parent, root);
  assert.ok(world.productionLegacy.colliders.every(b => !world.colliders.includes(b)));
  assert.equal(world.colliders.length, oldColliders.length - world.productionLegacy.colliders.length + MAIN_SCENERY_COLLIDERS.length);
  assert.notEqual(ground.geometry, oldGeometry); scene.updateMatrixWorld(true);
  const down = new THREE.Vector3(0, -1, 0);
  assert.equal(new THREE.Raycaster(new THREE.Vector3(0, 20, 48), down).intersectObject(ground).length, 0);
  assert.ok(new THREE.Raycaster(new THREE.Vector3(110, 20, 0), down).intersectObject(ground).length > 0);
  result.update(100, 1); world.update(.016, 101, 1, {}); result.update(101, 1);
  assert.equal(oldWater.visible, false);
  result.dispose(); result.dispose();
  assert.equal(disposed, geometryRefs.size); assert.equal(ground.geometry, oldGeometry);
  assert.equal(oldWater.visible, true); assert.deepEqual(world.colliders, oldColliders); assert.deepEqual(world.cameraOccluders, oldCamera);
});

test('a resolved GLB with undecoded required textures cannot hide legacy scenery or replace collisions', async () => {
  const root = new THREE.Group(), model = new THREE.Group();
  model.userData.productionManifest = { status: 'integrated-under-review', colliders: [], lightMarkers: [] };
  const material = new THREE.MeshStandardMaterial(); material.name = 'RequiredStone';
  model.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  const old = { minX: 1, maxX: 2, minZ: 1, maxZ: 2 }, colliders = [old]; let activated = false;
  await assert.rejects(loadProductionScenery({ root, colliders, legacy: { colliders: [old], activate() { activated = true; } }, loader: { loadAsync: async () => ({ scene: model, parser: { json: { materials: [{ name: 'RequiredStone', pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }] } } }) } }), /texture did not decode/);
  assert.equal(activated, false); assert.deepEqual(colliders, [old]); assert.equal(root.children.length, 0);
});
