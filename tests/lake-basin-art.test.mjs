import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LAKE } from '../src/adventure-rules.js';
import { loadLakeBasinArt } from '../src/lake-basin-art.js';

const base = new URL('../', import.meta.url);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const report = JSON.parse(await readFile(new URL('assets/production/lake-basin-v2/production-report.json', base), 'utf8'));

async function parse(path) {
  const bytes = await readFile(new URL(path, base)), size = bytes.readUInt32LE(12);
  const original = JSON.parse(bytes.subarray(20, 20 + size)), json = structuredClone(original);
  const removeTextures = value => {
    if (!value || typeof value !== 'object') return;
    for (const key of Object.keys(value)) if (key.endsWith('Texture')) delete value[key]; else removeTextures(value[key]);
  };
  json.images = []; json.textures = []; json.materials.forEach(removeTextures);
  json.buffers[0].uri = `data:application/octet-stream;base64,${bytes.subarray(28 + size).toString('base64')}`;
  globalThis.ProgressEvent ??= class { constructor(type, values) { Object.assign(this, { type }, values); } };
  const asset = await new GLTFLoader().parseAsync(JSON.stringify(json), '');
  asset.scene.updateMatrixWorld(true);
  return { asset, original, bytes };
}
const baseline = parse('assets/park/production-scenery.glb');
const originalBasins = root => {
  const found = []; root.traverse(node => { if (node.isMesh && (/^Shaped_lake_basin/.test(node.name) || /^Shaped_lake_basin/.test(node.userData.source_name || ''))) found.push(node); }); return found;
};
const down = new THREE.Vector3(0, -1, 0);
function hit(object, x, z) {
  return new THREE.Raycaster(new THREE.Vector3(x, 20, z), down).intersectObject(object, true)[0];
}

test('the depth revision is a separate editable Blender file; both protected baselines retain exact bytes', async () => {
  for (const [path, expected] of Object.entries(report.baselineHashes)) assert.equal(digest(await readFile(new URL(path.replaceAll('\\', '/'), base))), expected, path);
  const blend = await readFile(new URL(report.sourceBlend, base));
  assert.equal(blend.subarray(0, 7).toString(), 'BLENDER');
  assert.equal(digest(blend), report.sourceSha256);
  const model = await parse(report.runtime);
  assert.equal(digest(model.bytes), report.runtimeSha256);
  assert.equal(model.original.materials.length, 1);
  assert.equal(model.original.materials[0].name, 'Lake_bottom');
  assert.equal(report.styleReview, 'pending');
  assert.equal(report.userApproved, false);
  assert.equal(report.baselinesUnchanged, true);
});

test('actual GLB rays reveal sharks and bottom props throughout the inner lake, with an unchanged shoreline and UV interpolation', async () => {
  const { asset, original } = await parse(report.runtime), old = originalBasins((await baseline).asset.scene);
  assert.equal(old.length, 1);
  const basin = asset.scene.getObjectByName('Lake_basin_v2');
  assert.ok(basin?.isMesh);
  const sharkRays = [];
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, x = Math.cos(a) * 7.4, z = LAKE.z + Math.sin(a) * 10.2;
    const before = hit(old[0], x, z), after = hit(asset.scene, x, z);
    assert.ok(before && after);
    assert.ok(before.point.y > -4.3 && before.point.y < -3.6);
    assert.ok(Math.abs(after.point.y - LAKE.bottom) < 1e-5);
    assert.ok(after.point.y + 2.9 < -5.45, 'lower shark still has vertical floor clearance');
    sharkRays.push({ x, z, beforeY: before.point.y, afterY: after.point.y, lowerSharkHeight: -5.45, floorClearance: -5.45 - after.point.y });
  }
  for (const radius of [0, .25, .60, .80, .83, .84]) for (let i = 0; i < 32; i++) {
    const a = i * Math.PI / 16 + .007, result = hit(asset.scene, Math.cos(a) * LAKE.radiusX * radius, LAKE.z + Math.sin(a) * LAKE.radiusZ * radius);
    assert.ok(result && Math.abs(result.point.y - LAKE.bottom) < 1e-5, `floor r=${radius}, sector=${i}`);
  }
  const chestFloor = hit(asset.scene, 3, 8).point.y;
  assert.ok(chestFloor <= -9 && chestFloor < -8.55 - .375, 'the original chest body and new props are not buried');
  const vertices = basin.geometry.attributes.position, uv = basin.geometry.attributes.uv;
  for (const shore of report.shore) {
    const p = new THREE.Vector3(...shore.position), found = [];
    for (let i = 0; i < vertices.count; i++) {
      const point = new THREE.Vector3().fromBufferAttribute(vertices, i).applyMatrix4(basin.matrixWorld);
      if (Math.hypot(point.x - p.x, point.z - p.z) < 1e-5) found.push(point);
    }
    assert.ok(found.length > 0 && found.every(point => Math.abs(point.y - p.y) < 1e-6), 'original shoreline vertex moved');
  }
  for (let i = 0; i < vertices.count; i += 11) {
    const p = new THREE.Vector3().fromBufferAttribute(vertices, i).applyMatrix4(basin.matrixWorld), reference = hit(old[0], p.x, p.z);
    if (!reference) continue; // Points exactly on the perimeter can round outside the source triangle.
    assert.ok(reference.uv.distanceTo(new THREE.Vector2().fromBufferAttribute(uv, i)) < 2e-5, `UV changed at ${i}`);
  }
  assert.deepEqual(original.materials, (await baseline).original.materials.filter(m => m.name === 'Lake_bottom'));
  await writeFile(new URL('output/lake-basin-v2-ray-verification.json', base), JSON.stringify({ source: report.sourceBlend, runtime: report.runtime, baselinesUnchanged: true, sharkRays, innerFloorRayCount: 32 * 6, shoreVerticesChecked: report.shore.length, chestFloor, physicalBottom: LAKE.bottom, limitations: 'Geometry and loader verification, not a browser GL or 20-device performance claim.' }, null, 2));
});

test('loading replaces only the old basin, is idempotent, and disposal restores exact visibility without editing old buffers', async () => {
  const root = new THREE.Group(), old = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshStandardMaterial());
  old.name = 'Shaped_lake_basin001'; root.add(old);
  const oldHidden = new THREE.Group(); oldHidden.userData.source_name = 'Shaped_lake_basin'; oldHidden.visible = false; root.add(oldHidden);
  const neighbour = new THREE.Group(); neighbour.name = 'Lake_water_mesh'; root.add(neighbour);
  const before = [...old.geometry.attributes.position.array], asset = (await parse(report.runtime)).asset;
  let loads = 0, disposals = 0; asset.scene.traverse(node => { if (node.isMesh) node.geometry.addEventListener('dispose', () => disposals++); });
  const options = { root, loader: { loadAsync: async () => { loads++; return asset; } } };
  const pending = loadLakeBasinArt(options);
  assert.equal(loadLakeBasinArt(options), pending);
  const art = await pending;
  assert.equal(loads, 1);
  assert.equal(art.root.parent, root); assert.equal(old.visible, false); assert.equal(oldHidden.visible, false); assert.equal(neighbour.visible, true);
  old.visible = true; art.update(); assert.equal(old.visible, false);
  art.dispose(); art.dispose();
  assert.equal(old.visible, true); assert.equal(oldHidden.visible, false); assert.equal(neighbour.visible, true);
  assert.deepEqual([...old.geometry.attributes.position.array], before);
  assert.equal(disposals, 1); assert.equal(root.children.length, 3);
});

test('a failed revision load cannot hide the working original basin and can be retried', async () => {
  const root = new THREE.Group(), old = new THREE.Group(); old.name = 'Shaped_lake_basin'; root.add(old);
  await assert.rejects(loadLakeBasinArt({ root, loader: { loadAsync: async () => { throw new Error('offline'); } } }), /offline/);
  assert.equal(old.visible, true); assert.equal(root.children.length, 1);
  const asset = (await parse(report.runtime)).asset;
  const art = await loadLakeBasinArt({ root, loader: { loadAsync: async () => asset } });
  assert.equal(old.visible, false); art.dispose(); assert.equal(old.visible, true);
});
