import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { decoratePirateArt } from '../src/pirate-art.js';

function fixture(t, surfaces = {}) {
  const root = new THREE.Group(), swing = new THREE.Group(), hull = new THREE.Group();
  hull.name = 'pirate-hull'; hull.position.y = -8; swing.position.set(-27, 12, 25); swing.add(hull); root.add(swing);
  const old = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), hidden = new THREE.Group(); hidden.visible = false;
  hull.add(old, hidden);
  const art = decoratePirateArt({ root, surfaces });
  t.after(() => { art.dispose(); old.geometry.dispose(); old.material.dispose(); });
  return { root, swing, hull, old, hidden, art, group: art.group };
}
function meshes(group) { const result = []; group.traverse(object => { if (object.isMesh) result.push(object); }); return result; }

test('curved replacement retains the moving hull and eight exact seat and hand-bar coordinates', t => {
  const { hull, group, old, hidden } = fixture(t);
  assert.equal(group.parent, hull); assert.equal(hull.position.y, -8);
  assert.equal(old.visible, false); assert.equal(hidden.visible, false);
  for (let i = 0; i < 8; i++) assert.deepEqual(group.getObjectByName(`pirate-art-seat-${i}`).position.toArray(), [-3.2 + Math.floor(i / 2) * 2.1, 0.85, i % 2 ? 1.2 : -1.2]);
  const grips = group.getObjectByName('pirate-original-grip-bars').geometry.attributes.position;
  for (let row = 0; row < 4; row++) {
    const centre = -2.45 + row * 2.1; let found = 0;
    for (let i = 0; i < grips.count; i++) if (Math.abs(grips.getX(i) - centre) <= 0.061 && Math.abs(grips.getY(i) - 1.25) <= 0.061) found++;
    assert.ok(found > 20, `row ${row} retains its original hand bar`);
  }
});

test('lofted hull has raised ends, outward wood normals and layered ship detail within the mesh budget', t => {
  const { group } = fixture(t), objects = meshes(group);
  const triangles = objects.reduce((sum, mesh) => sum + (mesh.geometry.index?.count || mesh.geometry.attributes.position.count) / 3, 0);
  assert.ok(triangles <= 60000, `${triangles} triangles`); assert.ok(objects.length <= 35);
  for (const name of ['pirate-lofted-planks', 'pirate-inner-hull', 'pirate-curved-deck', 'pirate-carved-timbers', 'pirate-copper-trim', 'pirate-glazed-ports', 'pirate-copper-figurehead', 'pirate-billowed-skull-sail', 'pirate-raised-skull-emblem']) assert.ok(group.getObjectByName(name), name);
  let lights = 0; group.traverse(object => { if (object.isLight) lights++; }); assert.equal(lights, 0);
  const hull = group.getObjectByName('pirate-lofted-planks').geometry, p = hull.attributes.position, normal = hull.attributes.normal;
  let midBottom = Infinity, endBottom = Infinity, normalSamples = 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (Math.abs(x) < 0.2) midBottom = Math.min(midBottom, y);
    if (Math.abs(x) > 5.8) endBottom = Math.min(endBottom, y);
    if (Math.abs(x) < 1 && z > 2.1 && y < 0.7) { assert.ok(normal.getZ(i) > 0); normalSamples++; }
  }
  assert.ok(endBottom - midBottom > 1, 'both ends must sweep upward from the keel'); assert.ok(normalSamples > 5);
});

test('all eight real FP eye lines clear the ship and sail throughout its swing', t => {
  const { root, swing, hull, group } = fixture(t), ray = new THREE.Raycaster(), eye = new THREE.Vector3(), direction = new THREE.Vector3();
  for (const angle of [-0.9, -0.45, 0, 0.45, 0.9]) {
    swing.rotation.z = angle; root.updateMatrixWorld(true);
    for (let i = 0; i < 8; i++) for (const look of [-0.1, 0, 0.1]) {
      eye.set(-3.2 + Math.floor(i / 2) * 2.1, 1.51, i % 2 ? 1.2 : -1.2).applyMatrix4(hull.matrixWorld);
      direction.set(1, 0, look).normalize().transformDirection(hull.matrixWorld); ray.set(eye, direction);
      assert.deepEqual(ray.intersectObject(group, true), [], `seat ${i}, swing ${angle}, look ${look}`);
    }
  }
  const sail = group.getObjectByName('pirate-billowed-skull-sail').geometry.attributes.position;
  assert.ok(sail.array.filter((value, index) => index % 3 === 1).every(y => y >= 3));
  for (const mesh of meshes(group)) {
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getX(i) >= 5.6) assert.ok(p.getY(i) <= 1.35, `${mesh.name} rises into the bow eye line`);
  }
});

test('absolute-time cloth animation stays finite without shifting passenger furniture or growing resources', t => {
  const { group, art } = fixture(t), peer = fixture(t);
  const objects = meshes(group), geometries = objects.map(mesh => mesh.geometry), furniture = group.getObjectByName('pirate-sculpted-seat-cushions').geometry.attributes.position.array.slice();
  const initial = group.getObjectByName('pirate-billowed-skull-sail').geometry.attributes.position.array.slice();
  for (const time of [3, 8, 400, 86400, 1794400000, NaN]) {
    art.update(time, 1); group.updateMatrixWorld(true);
    for (const mesh of objects) {
      assert.ok(mesh.matrixWorld.elements.every(Number.isFinite));
      assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
      assert.ok(mesh.geometry.attributes.normal.array.every(Number.isFinite));
    }
  }
  art.update(2, 1); assert.notDeepEqual(group.getObjectByName('pirate-billowed-skull-sail').geometry.attributes.position.array, initial);
  for (let i = 0; i < 80; i++) art.update(i / 30, 0.5);
  art.update(100, 1); peer.art.update(100, 1);
  assert.deepEqual(group.getObjectByName('pirate-billowed-skull-sail').geometry.attributes.position.array, peer.group.getObjectByName('pirate-billowed-skull-sail').geometry.attributes.position.array);
  assert.deepEqual(group.getObjectByName('pirate-sculpted-seat-cushions').geometry.attributes.position.array, furniture);
  assert.deepEqual(meshes(group).map(mesh => mesh.geometry), geometries);
  assert.ok(group.getObjectByName('pirate-lantern-glass').material.emissiveIntensity <= 0.65);
});

test('disposal restores legacy visibility and releases only its own resources once', t => {
  const surfaces = Object.fromEntries(['wood', 'gold', 'iron', 'plaster'].map(key => [key, new THREE.MeshStandardMaterial()]));
  const { old, hidden, art, group, hull } = fixture(t, surfaces), resources = new Set();
  for (const mesh of meshes(group)) { resources.add(mesh.geometry); resources.add(mesh.material); }
  const counts = new Map(); for (const resource of resources) { counts.set(resource, 0); resource.addEventListener('dispose', () => counts.set(resource, counts.get(resource) + 1)); }
  art.dispose(); art.dispose(); art.update(1, 1);
  assert.equal(group.parent, null); assert.equal(hull.children.includes(group), false);
  assert.equal(old.visible, true); assert.equal(hidden.visible, false);
  for (const resource of resources) assert.equal(counts.get(resource), Object.values(surfaces).includes(resource) ? 0 : 1);
  for (const surface of Object.values(surfaces)) surface.dispose();
});
