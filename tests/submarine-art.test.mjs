import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addOceanSubmarines } from '../src/ocean-submarine.js';
import { getOceanSubPose } from '../src/ocean-rules.js';
import { attachSubmarineArt } from '../src/submarine-art.js';

async function model() {
  const bytes = await readFile(new URL('../assets/park/production-submarine.glb', import.meta.url));
  const length = bytes.readUInt32LE(12), json = JSON.parse(bytes.subarray(20, 20 + length)), original = structuredClone(json);
  // Geometry/material parameters in Node. Actual image decoding is verified in
  // the real browser; this test deliberately does not pretend to render pixels.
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
  const root = new THREE.Group(), animated = [];
  const boats = addOceanSubmarines({ root, animated, mat: (color, rest) => new THREE.MeshStandardMaterial({ color, ...rest }), attraction() {} });
  return { root, boats, animated };
}
function meshes(root) { const found = []; root.traverse(node => { if (node.isMesh) found.push(node); }); return found; }
function poses(boats) {
  return boats.flatMap(boat => [0, .07, .3, .61, .88, 1].flatMap(t => boat.seats.flatMap((_, i) => {
    const p = boat.getSeatPose(i, t); return [...p.position.toArray(), ...p.target.toArray(), ...p.up.toArray()];
  })));
}
test('new Blender template has actual UV/PBR, thin glass and separately editable rotating screw', async () => {
  const { asset, original } = await model();
  assert.deepEqual(asset.scene.children.map(node => node.name).sort(), ['submarine-body', 'submarine-propeller']);
  assert.equal(original.images.length, 3); assert.ok(original.images.every(image => Number.isInteger(image.bufferView)));
  assert.equal(original.materials.length, 7);
  const pbr = original.materials.filter(m => m.pbrMetallicRoughness.baseColorTexture && m.normalTexture && m.pbrMetallicRoughness.metallicRoughnessTexture);
  assert.equal(pbr.length, 5);
  const glass = original.materials.find(m => m.name === 'Submarine_Clear_Glass');
  assert.equal(glass.alphaMode, 'BLEND'); assert.ok(Math.abs(glass.pbrMetallicRoughness.baseColorFactor[3] - .045) < 1e-7);
  assert.ok(!glass.extensions?.KHR_materials_transmission);
  assert.ok(original.materials.filter(m => m !== glass).every(m => m.doubleSided !== true));
  let tris = 0;
  for (const mesh of meshes(asset.scene)) {
    const geometry = mesh.geometry;
    assert.ok(geometry.attributes.uv && geometry.attributes.normal); assert.ok(geometry.attributes.position.array.every(Number.isFinite));
    tris += (geometry.index?.count ?? geometry.attributes.position.count) / 3;
  }
  assert.ok(tris > 30000 && tris < 60000); assert.equal(meshes(asset.scene).length, 8);
});

test('both actual submarine rigs keep every hip anchor and noncyclic pose exact through full voyages', async () => {
  const { root, boats } = fixture(), before = poses(boats), anchors = boats.flatMap(boat => boat.seats), { asset } = await model();
  const art = attachSubmarineArt({ root, hooks: boats, asset });
  for (const t of [0, .1, .25, .5, .75, 1]) {
    boats.forEach(boat => boat.update(t)); art.update(t * 42, 1); root.updateMatrixWorld(true);
    root.traverse(node => assert.ok(node.matrixWorld.elements.every(Number.isFinite), node.name));
    for (const boat of boats) for (let i = 0; i < 8; i++) assert.ok(boat.seats[i].getWorldPosition(new THREE.Vector3()).distanceTo(boat.getSeatPose(i, t).position) < 1e-7);
    assert.ok(Math.abs(boats[0].propeller.rotation.z - t * Math.PI * 2 * 38) < 1e-9);
  }
  assert.deepEqual(poses(boats), before); assert.ok(anchors.every(anchor => anchor.parent));
  assert.ok(boats.every(boat => boat.group.getObjectByName(`submarine-hull-${boat.id}`).visible === false));
  const twins = boats.map(boat => meshes(boat.group.getObjectByName(`authored-submarine-${boat.id}-body`)));
  twins[0].forEach((mesh, i) => { assert.equal(mesh.geometry, twins[1][i].geometry); assert.equal(mesh.material, twins[1][i].material); });
  art.dispose(); assert.deepEqual(poses(boats), before);
});

test('all sixteen real seated eye rays stay clear and opposite lanes leave fin clearance', async () => {
  const { root, boats } = fixture(), { asset } = await model(), art = attachSubmarineArt({ root, hooks: boats, asset });
  try {
    for (const t of [0, .18, .5, .81, 1]) {
      boats.forEach(boat => boat.update(t)); root.updateMatrixWorld(true);
      for (const boat of boats) {
        const shell = boat.group.getObjectByName(`authored-submarine-${boat.id}-body`), opaque = meshes(shell).filter(node => !node.material.transparent);
        for (let i = 0; i < 8; i++) {
          const pose = boat.getSeatPose(i, t), eye = pose.position.clone().addScaledVector(pose.up, .66), forward = pose.target.clone().sub(pose.position).normalize();
          assert.equal(new THREE.Raycaster(eye, forward, .04, 9).intersectObjects(opaque, false).length, 0, `${boat.id}/${i}/${t}`);
        }
        const glass = meshes(shell).find(node => node.material.transparent);
        assert.equal(glass.material.opacity, .045); assert.equal(glass.material.depthWrite, false); assert.equal(glass.material.forceSinglePass, true);
        assert.equal(glass.material.transmission, 0);
      }
    }
    const body = asset.scene.getObjectByName('submarine-body'); body.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(body), width = box.max.x - box.min.x;
    assert.ok(width <= 4.5);
    for (let i = 0; i <= 200; i++) {
      const pose = getOceanSubPose(i / 200, 'out'), dx = pose.target.x - pose.position.x, dz = pose.target.z - pose.position.z;
      assert.ok(5.2 * Math.abs(dx) / Math.hypot(dx, dz) > width + .1, 'passing vehicles retain clearance at every sampled bend');
    }
  } finally { art.dispose(); }
});

test('replacement restores legacy surfaces/propellers and releases shared new resources once', async () => {
  const { root, boats } = fixture(), { asset } = await model(), geometries = new Set(meshes(asset.scene).map(node => node.geometry));
  const old = boats.map(boat => boat.propeller.geometry), occluders = [boats[0].group.children[0]]; let released = 0, oldReleased = 0;
  const materials = new Set(meshes(asset.scene).map(node => node.material)), texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  let materialsReleased = 0, texturesReleased = 0;
  materials.forEach(material => { material.map = texture; material.addEventListener('dispose', () => materialsReleased++); });
  texture.addEventListener('dispose', () => texturesReleased++);
  geometries.forEach(g => g.addEventListener('dispose', () => released++)); old.forEach(g => g.addEventListener('dispose', () => oldReleased++));
  const art = attachSubmarineArt({ root, hooks: Object.fromEntries(boats.map(boat => [boat.id, boat])), asset, cameraOccluders: occluders });
  assert.ok(occluders.length > 1); assert.ok(occluders.every(node => !node.material?.transparent));
  art.dispose(); art.dispose(); assert.equal(released, geometries.size); assert.equal(oldReleased, 0);
  assert.equal(materialsReleased, materials.size); assert.equal(texturesReleased, 1);
  boats.forEach((boat, i) => { assert.equal(boat.propeller.geometry, old[i]); assert.equal(boat.group.children[0].visible, true); });
  assert.deepEqual(occluders, [boats[0].group.children[0]]);
});
