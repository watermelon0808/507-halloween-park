import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { attachProductionRides } from '../src/production-rides.js';
import { createWorld } from '../src/world.js';

const runtime = new URL('../assets/park/production-rides.glb', import.meta.url);
async function model() {
  const bytes = await readFile(runtime);
  const length = bytes.readUInt32LE(12), json = JSON.parse(bytes.subarray(20, 20 + length));
  const original = structuredClone(json);
  // Geometry-only parse: Node does not decode browser textures. The independent
  // GLB checks below inspect the original embedded PBR graph instead.
  json.images = []; json.textures = []; json.materials = [];
  for (const mesh of json.meshes) for (const primitive of mesh.primitives) delete primitive.material;
  json.buffers[0].uri = `data:application/octet-stream;base64,${bytes.subarray(28 + length).toString('base64')}`;
  globalThis.ProgressEvent ??= class ProgressEvent { constructor(type, values) { Object.assign(this, { type }, values); } };
  return { asset: await new GLTFLoader().parseAsync(JSON.stringify(json), ''), original };
}
const group = (name, parent) => { const object = new THREE.Group(); object.name = name; parent?.add(object); return object; };
function fixture() {
  const root = group('park'), geometry = new THREE.BoxGeometry(), material = new THREE.MeshBasicMaterial();
  const old = parent => { const mesh = new THREE.Mesh(geometry, material); parent.add(mesh); return mesh; };
  const wheel = group('wheel', root), carousel = group('carousel', root), swing = group('swing', root), hull = group('hull', swing);
  wheel.position.set(-25, 15.6, -10); carousel.position.set(23, .35, 22); swing.position.set(-27, 12, 25); hull.position.y = -8;
  const cabins = Array.from({ length: 8 }, (_, i) => group(`cabin-${i}`, root));
  const horses = Array.from({ length: 8 }, (_, i) => group(`horse-${i}`, carousel));
  const carts = Array.from({ length: 4 }, (_, i) => group(`cart-${i}`, root));
  const legacyStatic = Object.fromEntries(['ferris', 'carousel', 'pirate', 'coaster'].map(id => [id, group(id, root)]));
  const originals = [...Object.values(legacyStatic), wheel, ...cabins, carousel, ...horses, swing, hull, ...carts].map(old);
  let stopped = 0;
  const hooks = { wheel, cabins, carousel, horses, swing, hull, carts, legacyStatic, stopLegacyArt() { stopped++; } };
  return { root, hooks, originals, cameraOccluders: [...originals], get stopped() { return stopped; } };
}
function meshList(root) { const meshes = []; root.traverse(object => { if (object.isMesh) meshes.push(object); }); return meshes; }
function hits(root, origin, direction, far = 14) {
  root.updateMatrixWorld(true);
  return new THREE.Raycaster(origin, direction, .075, far).intersectObjects(root.children, true);
}

test('runtime has material-batched parts, embedded PBR, UV and correct local frames', async () => {
  const { asset, original } = await model();
  assert.equal(original.materials.length, 7); assert.equal(original.images.length, 3);
  assert.ok(original.images.every(image => Number.isInteger(image.bufferView) && !image.uri));
  assert.ok(original.materials.every(material => !material.doubleSided));
  assert.ok(original.materials.some(material => material.name.startsWith('Small_amber_fairground_glass') && material.emissiveFactor?.[0] > 0));
  for (const material of original.materials.filter(material => material.name.startsWith('Ride_'))) {
    assert.ok(material.pbrMetallicRoughness.baseColorTexture);
    assert.ok(material.pbrMetallicRoughness.metallicRoughnessTexture);
    assert.ok(material.normalTexture); assert.ok(!material.doubleSided);
  }
  assert.equal(asset.scene.children.length, 11);
  for (const object of asset.scene.children) {
    assert.deepEqual(object.position.toArray(), [0, 0, 0]);
    assert.ok(meshList(object).length >= 1 && meshList(object).length <= 6);
  }
  for (const mesh of meshList(asset.scene)) {
    assert.ok(mesh.geometry.getAttribute('uv')); assert.ok(mesh.geometry.getAttribute('normal'));
    assert.ok([...mesh.geometry.getAttribute('position').array].every(Number.isFinite));
  }
  const horse = asset.scene.getObjectByName('production-carousel-horse-template');
  const bounds = new THREE.Box3().setFromObject(horse);
  assert.ok(bounds.max.y < 1.11 && bounds.min.z < -1.45 && bounds.max.z > 1);
  const cabin = asset.scene.getObjectByName('production-ferris-cabin-template');
  const size = new THREE.Box3().setFromObject(cabin).getSize(new THREE.Vector3());
  assert.ok(size.y > 3 && size.y < 4.5, `upright cabin height ${size.y}`);
});

test('actual boat, horse and cart geometry preserve forward seat eye lines', async () => {
  const { asset } = await model();
  const hull = asset.scene.getObjectByName('production-pirate-hull');
  for (let i = 0; i < 8; i++) {
    const origin = new THREE.Vector3(-3.2 + Math.floor(i / 2) * 2.1, 1.51, i % 2 ? 1.2 : -1.2);
    assert.equal(hits(hull, origin, new THREE.Vector3(1, 0, 0)).length, 0, `pirate seat ${i}`);
  }
  const horse = asset.scene.getObjectByName('production-carousel-horse-template');
  assert.equal(hits(horse, new THREE.Vector3(0, 1.25, 0), new THREE.Vector3(0, 0, -1)).length, 0);
  const cart = asset.scene.getObjectByName('production-coaster-cart-template');
  assert.equal(hits(cart, new THREE.Vector3(0, 1.17, -.1), new THREE.Vector3(0, 0, -1)).length, 0);
  const rotor = asset.scene.getObjectByName('production-carousel-rotor');
  assert.equal(hits(rotor, new THREE.Vector3(4.6, 3.35, 0), new THREE.Vector3(0, 0, -1)).length, 0, 'horse pole outside first-person eye');
  const cabin = asset.scene.getObjectByName('production-ferris-cabin-template');
  assert.equal(hits(cabin, new THREE.Vector3(0, .51, -.34), new THREE.Vector3(0, 0, 1)).length, 0, 'ferris front aperture');
});

test('attach replaces legacy once, follows existing parents, shares resources and restores on disposal', async () => {
  const { asset } = await model(), f = fixture();
  const resources = new Set(meshList(asset.scene).map(mesh => mesh.geometry));
  let disposed = 0; resources.forEach(resource => resource.addEventListener('dispose', () => disposed++));
  const sharedTexture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const sharedMaterial = meshList(asset.scene)[0].material;
  sharedMaterial.map = sharedMaterial.normalMap = sharedTexture;
  let textureDisposed = 0; sharedTexture.addEventListener('dispose', () => textureDisposed++);
  const legacyGeo = f.originals[0].geometry; let legacyDisposed = 0;
  legacyGeo.addEventListener('dispose', () => legacyDisposed++);
  const result = attachProductionRides({ ...f, asset });
  assert.equal(f.stopped, 1);
  assert.ok(f.originals.every(object => !object.visible || !object.parent.visible));
  assert.ok(f.cameraOccluders.every(object => !f.originals.includes(object)));
  assert.ok(f.hooks.horses.every(object => object.visible && object.parent === f.hooks.carousel));
  assert.equal(f.hooks.hull.visible, true);
  const h0 = f.hooks.horses[0].getObjectByName('production-carousel-horse-template-0');
  const h1 = f.hooks.horses[1].getObjectByName('production-carousel-horse-template-1');
  assert.equal(meshList(h0)[0].geometry, meshList(h1)[0].geometry);
  f.hooks.horses[0].position.y = 2.45; f.hooks.carousel.rotation.y = 1.2;
  f.hooks.swing.rotation.z = .95; f.hooks.wheel.rotation.z = 2;
  f.root.updateMatrixWorld(true); result.update(100, 1);
  f.root.traverse(object => assert.ok(object.matrixWorld.elements.every(Number.isFinite)));
  assert.equal(f.hooks.horses[0].position.y, 2.45);
  assert.equal(f.hooks.swing.rotation.z, .95);
  assert.equal(f.hooks.wheel.rotation.z, 2);
  result.dispose(); result.dispose();
  assert.equal(disposed, resources.size); assert.equal(legacyDisposed, 0);
  assert.equal(textureDisposed, 1);
  assert.ok(f.originals.every(object => object.visible));
  assert.deepEqual(new Set(f.cameraOccluders), new Set(f.originals));
  assert.equal(f.root.getObjectByName('production-pirate-hull'), undefined);
});

test('production attachment leaves all real ride seats and complete cycles unchanged', async () => {
  const previous = globalThis.document;
  globalThis.document = { createElement() { return { getContext() { return { fillRect() {}, strokeRect() {}, fillText() {} }; } }; } };
  let scene, world;
  try { scene = new THREE.Scene(); world = createWorld(scene); }
  finally { if (previous) globalThis.document = previous; else delete globalThis.document; }
  const rides = world.attractions.filter(ride => ['ferris', 'carousel', 'pirate', 'coaster'].includes(ride.id));
  const samples = [0, .07, .25, .5, .82, .999999];
  const poses = () => rides.flatMap(ride => samples.flatMap(t => Array.from({ length: ride.seats.length }, (_, i) => {
    const pose = ride.getSeatPose(i, t * ride.period);
    return [...pose.position.toArray(), ...pose.target.toArray(), ...pose.up.toArray()];
  }).flat()));
  const before = poses();
  assert.ok(before.length > 1000 && before.every(Number.isFinite));
  const { asset } = await model();
  const result = attachProductionRides({ root: scene.getObjectByName('Halloween Park'), hooks: world.productionRideHooks, asset, cameraOccluders: world.cameraOccluders });
  assert.deepEqual(poses(), before);
  for (const t of samples) {
    const clocks = Object.fromEntries(rides.map(ride => [ride.id, t * ride.period]));
    world.update(.016, 10, 1, clocks); scene.updateMatrixWorld(true);
    for (const object of [world.productionRideHooks.wheel, ...world.productionRideHooks.cabins, ...world.productionRideHooks.horses, world.productionRideHooks.hull, ...world.productionRideHooks.carts]) {
      assert.ok(object.matrixWorld.elements.every(Number.isFinite));
      assert.ok(object.children.some(child => child.name.startsWith('production-') && child.visible));
    }
    world.productionRideHooks.cabins.forEach(cabin => assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(cabin.getWorldQuaternion(new THREE.Quaternion())).dot(new THREE.Vector3(0, 1, 0)) > .999));
  }
  assert.deepEqual(poses(), before);
  result.dispose();
});

test('incomplete asset never hides old ride or stops its decorator', async () => {
  const { asset } = await model(), f = fixture();
  asset.scene.getObjectByName('production-pirate-hull').removeFromParent();
  assert.throws(() => attachProductionRides({ ...f, asset }), /incomplete/);
  assert.equal(f.stopped, 0); assert.ok(f.originals.every(object => object.visible));
});
