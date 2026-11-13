import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createParkArchitecture } from '../src/park-architecture.js';

function fixture(sharedSurfaces) {
  const root = new THREE.Group(), colliders = [], cameraOccluders = [], signs = [];
  const surfaces = sharedSurfaces ?? Object.fromEntries(['stone', 'paving', 'wood', 'roof', 'plaster', 'iron', 'gold', 'grass'].map(key => [key, new THREE.MeshStandardMaterial()]));
  const api = createParkArchitecture({ root, surfaces, cameraOccluders,
    collider(x, z, w, d, minY, maxY) { colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY, maxY }); },
    sign(text, width, x, y, z, parent) { const object = new THREE.Group(); object.position.set(x, y, z); parent.add(object); signs.push({ text, width, object }); return object; },
  });
  return { root, surfaces, colliders, cameraOccluders, signs, api };
}

function nodes(root, match) { const result = []; root.traverse(object => { if (match(object)) result.push(object); }); return result; }
function finite(root) {
  root.updateMatrixWorld(true);
  root.traverse(object => {
    assert.ok(object.matrixWorld.elements.every(Number.isFinite), object.name);
    if (object.isInstancedMesh) assert.ok(object.instanceMatrix.array.every(Number.isFinite), object.name);
  });
}

test('entrance, named north clock and manor keep the existing centers, spawn and walking clearances', () => {
  const f = fixture();
  try {
    const entrance = f.api.entrance(), clock = f.api.clockTower(), manor = f.api.manor();
    assert.equal(f.api.entrance(), entrance); assert.equal(f.api.clockTower(), clock); assert.equal(f.api.manor(), manor);
    assert.equal(f.colliders.length, 4, 'idempotent builders must not duplicate collisions');
    assert.equal(clock.name, 'north-clock-tower'); assert.equal(clock.position.z, -20);
    assert.ok(f.colliders.some(box => box.minX === -2.2 && box.maxX === 2.2 && box.minZ === -20.2 && box.maxZ === -15.8));
    const blocked = (x, z) => f.colliders.some(box => x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ);
    for (let x = -9; x <= 9; x += 0.5) for (const z of [48, 54, 56, 58]) assert.equal(blocked(x, z), false, 'at least 18m of central entrance must remain open');
    assert.equal(blocked(0, -29), false);
    for (const x of [-16, 16]) for (let z = -53; z <= -26; z++) assert.equal(blocked(x, z), false, 'both manor bypasses must remain open');
    finite(f.root);
    const pieces = nodes(entrance, object => object.isMesh);
    for (const x of [-9, -4, 0, 4, 9]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 1.6, 52), new THREE.Vector3(0, 0, 1), 0, 7);
      assert.equal(ray.intersectObjects(pieces).length, 0, 'gate decoration must stay above the walking eye line');
    }
  } finally { f.api.dispose(); }
});

test('legacy manor fallback keeps real window apertures and its declared height', () => {
  const f = fixture();
  try {
    const manor = f.api.manor(); finite(f.root);
    const front = nodes(manor, object => object.geometry?.name === 'architecture-manor-front-with-openings')[0];
    assert.ok(front);
    const ray = new THREE.Raycaster(new THREE.Vector3(5.3, 2.6, -30), new THREE.Vector3(0, 0, -1));
    assert.equal(ray.intersectObject(front).length, 0, 'the wall must be cut away behind the inset glass');
    ray.ray.origin.x = 7.3; assert.ok(ray.intersectObject(front).length > 0, 'the stone pier next to the aperture must remain solid');
    // The live no-fly envelope now comes from the production Blender layout;
    // the hidden legacy fallback is deliberately not that building's geometry.
    assert.ok(new THREE.Box3().setFromObject(manor).max.y <= 18.55);
  } finally { f.api.dispose(); }
});

test('stalls expose a stocked interior above the counter and rotate the original local footprint', () => {
  const f = fixture();
  try {
    const booth = f.api.stall(0, 0, '南瓜糖果屋', f.surfaces.gold);
    f.api.stall(12, 8, '魔法票亭', '#635783', Math.PI / 2); finite(f.root);
    const box = f.colliders[1];
    assert.ok(Math.abs(box.maxX - box.minX - 4) < 1e-8);
    assert.ok(Math.abs(box.maxZ - box.minZ - 5.2) < 1e-8);
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 1.8, 4), new THREE.Vector3(0, 0, -1));
    const hits = ray.intersectObjects(nodes(booth, object => object.isMesh));
    assert.ok(hits.length > 0 && hits[0].distance > 5, 'a solid front box must not hide the shelves and back window');
    const undersideRay = new THREE.Raycaster(new THREE.Vector3(0, 2.3, 1.7), new THREE.Vector3(0, 1, 0), 0, 1.2);
    assert.ok(undersideRay.intersectObjects(nodes(booth, object => object.geometry?.name === 'architecture-curved-awning')).length > 0, 'the curved awning must also be visible from a first-person view below it');
    assert.ok(nodes(booth, object => object.geometry?.name === 'architecture-potion-bottle').reduce((sum, object) => sum + object.count, 0) >= 14);
    assert.equal(f.signs.length, 2); assert.ok(f.signs.every(item => item.object.position.y > 3.5));
  } finally { f.api.dispose(); }
});

test('shared PBR materials retain their hooks, night light changes do not recompile, and resources remain bounded', () => {
  const f = fixture();
  const hook = () => {}; Object.values(f.surfaces).forEach(material => { material.onBeforeCompile = hook; });
  const peer = fixture(f.surfaces);
  try {
    f.api.entrance(); f.api.clockTower(); f.api.manor(); f.api.stall(-16, 43, '南瓜屋', f.surfaces.gold);
    peer.api.manor();
    const allMaterials = new Set(nodes(f.root, object => object.isMesh).map(object => object.material));
    for (const surface of Object.values(f.surfaces)) if (allMaterials.has(surface)) assert.equal(surface.onBeforeCompile, hook);
    assert.ok(allMaterials.has(f.surfaces.stone) && allMaterials.has(f.surfaces.roof) && allMaterials.has(f.surfaces.plaster));
    const before = nodes(f.root, () => true).length, geometryBefore = new Set(nodes(f.root, object => object.geometry).map(object => object.geometry));
    const versions = new Map([...allMaterials].map(material => [material, material.version]));
    f.api.update(0, 0);
    const windows = [...allMaterials].filter(material => material.emissive?.getHex() === 0xffbb65 || material.emissive?.getHex() === 0x77efd1);
    assert.ok(windows.length === 2 && windows.every(material => material.emissiveIntensity === 0.15));
    f.api.update(90, 1); assert.ok(windows.every(material => material.emissiveIntensity > 1 && material.emissiveIntensity < 2),'night windows stay readable without the former overbright white glow');
    const lights = nodes(f.root, object => object.isLight);
    assert.equal(lights.length, 2); assert.ok(lights.every(light => !light.castShadow && light.visible && light.intensity === 220));
    for (let i = 0; i < 120; i++) f.api.update(i * 0.25, i % 2);
    finite(f.root); assert.equal(nodes(f.root, () => true).length, before);
    assert.deepEqual(new Set(nodes(f.root, object => object.geometry).map(object => object.geometry)), geometryBefore);
    [...allMaterials].forEach(material => assert.equal(material.version, versions.get(material)));
    let disposedSurfaces = 0; Object.values(f.surfaces).forEach(material => material.addEventListener('dispose', () => disposedSurfaces++));
    f.api.dispose(); f.api.dispose();
    assert.equal(disposedSurfaces, 0); assert.equal(f.root.children.length, 0); assert.equal(f.cameraOccluders.length, 0);
    peer.api.update(0, 1); finite(peer.root);
  } finally { f.api.dispose(); peer.api.dispose(); }
});
