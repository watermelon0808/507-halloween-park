import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadFerrisArt } from '../src/ferris-art.js';

const bytes = readFileSync(new URL('../assets/park/ferris-cabinet.glb', import.meta.url));
const buffer = () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const meshes = root => { const result = []; root.traverse(object => { if (object.isMesh) result.push(object); }); return result; };

function fixture() {
  const root = new THREE.Group(), wheel = new THREE.Group(); wheel.name = 'ferris-wheel'; root.add(wheel);
  const external = new THREE.Group(), cameraOccluders = [external], originals = [];
  const oldGeometry = new THREE.BoxGeometry(1, 1, 1), oldMaterial = new THREE.MeshStandardMaterial();
  const cabins = Array.from({ length: 8 }, (_, index) => {
    const cabin = new THREE.Group(); cabin.name = `ferris-cabin-${index}`;
    cabin.position.set(Math.cos(index) * 11.6 - 25, 15.6 + Math.sin(index) * 11.6, -8.8); root.add(cabin);
    const shell = new THREE.Mesh(oldGeometry, oldMaterial), crown = new THREE.Group(), lamp = new THREE.PointLight();
    crown.add(lamp); const hidden = new THREE.Mesh(oldGeometry, oldMaterial); hidden.visible = false;
    cabin.add(shell, crown, hidden); originals.push({ shell, crown, lamp, hidden });
    cameraOccluders.push(index % 2 ? shell : cabin);
    return cabin;
  });
  return { root, wheel, cabins, originals, cameraOccluders, oldGeometry, oldMaterial };
}

test('the actual cabinet stays within its size budget and leaves the true first-person window open', async () => {
  const gltf = await new GLTFLoader().parseAsync(buffer(), ''), cabinet = gltf.scene.getObjectByName('cabinet');
  assert.ok(cabinet); gltf.scene.updateMatrixWorld(true);
  assert.deepEqual(cabinet.position.toArray(), [0, 0, 0]);
  const parts = meshes(cabinet), material = new Set(parts.map(part => part.material));
  const bounds = new THREE.Box3().setFromObject(cabinet), size = bounds.getSize(new THREE.Vector3());
  assert.ok(size.x <= 3.1 && size.z <= 2.6 && bounds.min.y >= -0.88 && bounds.max.y <= 2.35);
  const triangles = parts.reduce((sum, part) => sum + (part.geometry.index?.count ?? part.geometry.attributes.position.count) / 3, 0);
  assert.ok(triangles <= 20000 && bytes.length <= 1_000_000 && parts.length <= 10 && material.size <= 10);
  for (const part of parts) {
    assert.ok(part.material.isMeshStandardMaterial, 'the GLB must contain real PBR materials');
    assert.ok(part.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(part.geometry.attributes.normal.array.every(Number.isFinite));
  }
  for (let x = -0.6; x <= 0.601; x += 0.15) for (let y = 0.2; y <= 1.051; y += 0.17) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, -0.34), new THREE.Vector3(0, 0, 1), 0, 3);
    assert.equal(ray.intersectObjects(parts).length, 0, `front window blocked at ${x},${y}`);
  }
  const eye = new THREE.Vector3(0, 0.51, -0.34);
  assert.equal(new THREE.Raycaster(eye, new THREE.Vector3(0, 0, 1), 0, 4).intersectObjects(parts).length, 0);
  const ceiling = new THREE.Raycaster(eye, new THREE.Vector3(0, 1, 0), 0, 3).intersectObjects(parts)[0];
  assert.ok(ceiling && ceiling.point.y >= 1.55, 'the curved roof must remain above the passenger');
  const seat = new THREE.Raycaster(new THREE.Vector3(0, 0.6, -0.51), new THREE.Vector3(0, -1, 0), 0, 2).intersectObjects(parts)[0];
  assert.ok(seat && Math.abs(seat.point.y + 0.15) < 0.002, 'the original seating surface must stay at -.15');
  const floor = new THREE.Raycaster(new THREE.Vector3(0, 0.2, 0.20), new THREE.Vector3(0, -1, 0), 0, 2).intersectObjects(parts)[0];
  assert.ok(floor && Math.abs(floor.point.y + 0.7) < 0.015, 'the carved apron must not cap over the footwell');
});

test('eight cabins share one asset without changing parent motion, and the old crown and occluders restore on disposal', async () => {
  const f = fixture(), originalLoad = GLTFLoader.prototype.loadAsync;
  let fetches = 0, api;
  GLTFLoader.prototype.loadAsync = async () => { fetches++; return new GLTFLoader().parseAsync(buffer(), ''); };
  try {
    f.root.updateMatrixWorld(true);
    const transforms = f.cabins.map(cabin => cabin.matrixWorld.elements.slice()), oldOccluders = f.cameraOccluders.slice(), rootChildren = f.root.children.slice();
    const pending = loadFerrisArt(f);
    assert.equal(loadFerrisArt(f), pending); api = await pending;
    assert.equal(fetches, 1); assert.deepEqual(f.root.children, rootChildren);
    const instances = f.cabins.map((cabin, index) => cabin.getObjectByName(`ferris-art-cabinet-${index}`));
    assert.ok(instances.every(Boolean));
    f.root.updateMatrixWorld(true);
    f.cabins.forEach((cabin, index) => assert.deepEqual(cabin.matrixWorld.elements, transforms[index]));
    f.originals.forEach(({ shell, crown, hidden }) => assert.ok(!shell.visible && !crown.visible && !hidden.visible));
    assert.equal(f.wheel.children.length, 0, 'loading a cabinet must not mutate wheel animation or structure');
    assert.equal(f.cameraOccluders.length, 9); assert.ok(instances.every(instance => f.cameraOccluders.includes(instance)));
    const first = meshes(instances[0]);
    instances.slice(1).forEach(instance => meshes(instance).forEach((part, index) => {
      assert.equal(part.geometry, first[index].geometry); assert.equal(part.material, first[index].material);
    }));
    const resourceGeometry = new Set(first.map(part => part.geometry)), resourceMaterial = new Set(first.map(part => part.material));
    const versions = [...resourceMaterial].map(material => material.version);
    const beforeCount = meshes(f.root).length;
    for (let i = 0; i < 120; i++) { api.update(i, i % 2); f.cabins.forEach((cabin, index) => { cabin.position.y = 15 + Math.sin(i + index) * 11.6; }); }
    assert.equal(meshes(f.root).length, beforeCount);
    [...resourceMaterial].forEach((material, index) => assert.equal(material.version, versions[index]));
    f.root.updateMatrixWorld(true);
    instances.forEach(instance => assert.ok(instance.matrixWorld.elements.every(Number.isFinite)));
    api.update(0, 1);
    assert.ok([...resourceMaterial].filter(material => material.name.startsWith('Ferris_Glow')).every(material => Math.abs(material.emissiveIntensity - 2.22) < 1e-8));
    let freed = 0, legacyFreed = 0;
    [...resourceGeometry, ...resourceMaterial].forEach(resource => resource.addEventListener('dispose', () => freed++));
    f.oldGeometry.addEventListener('dispose', () => legacyFreed++); f.oldMaterial.addEventListener('dispose', () => legacyFreed++);
    api.dispose(); api.dispose(); api.update(10, 1);
    assert.equal(freed, resourceGeometry.size + resourceMaterial.size); assert.equal(legacyFreed, 0);
    assert.deepEqual(f.cameraOccluders, oldOccluders);
    f.originals.forEach(({ shell, crown, hidden }) => assert.ok(shell.visible && crown.visible && !hidden.visible));
    assert.ok(instances.every(instance => !instance.parent));
  } finally { api?.dispose(); GLTFLoader.prototype.loadAsync = originalLoad; f.oldGeometry.dispose(); f.oldMaterial.dispose(); }
});

test('an unavailable asset keeps legacy cabins intact and allows a later retry', async () => {
  const f = fixture(), originalLoad = GLTFLoader.prototype.loadAsync; let api;
  try {
    GLTFLoader.prototype.loadAsync = async () => { throw new Error('offline'); };
    await assert.rejects(loadFerrisArt(f), /offline/);
    assert.ok(f.originals.every(({ shell, crown }) => shell.visible && crown.visible));
    assert.equal(f.cameraOccluders.length, 9);
    GLTFLoader.prototype.loadAsync = async () => new GLTFLoader().parseAsync(buffer(), '');
    api = await loadFerrisArt(f); assert.ok(f.cabins.every((cabin, i) => cabin.getObjectByName(`ferris-art-cabinet-${i}`)));
  } finally { api?.dispose(); GLTFLoader.prototype.loadAsync = originalLoad; f.oldGeometry.dispose(); f.oldMaterial.dispose(); }
});
