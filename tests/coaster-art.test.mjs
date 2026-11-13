import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { decorateCoasterArt } from '../src/coaster-art.js';

function fixture() {
  const root = new THREE.Group(), surfaces = { stone: new THREE.MeshStandardMaterial(), iron: new THREE.MeshStandardMaterial() };
  const carts = Array.from({ length: 4 }, (_, i) => {
    const cart = new THREE.Group(); cart.name = `coaster-cart-${i}`; cart.position.set(i * 4, i, -i);
    const legacy = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), surfaces.iron); cart.add(legacy); root.add(cart); return cart;
  });
  const points = [[11, 2, -11], [20, 4, -5], [40, 5, -5], [48, 15, -18], [41, 20, -31], [25, 7, -35], [12, 3, -28], [8, 7, -19]].map(p => new THREE.Vector3(...p));
  const track = new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.5);
  const art = decorateCoasterArt({ root, surfaces, track });
  return { root, surfaces, carts, art };
}

const triangles = root => { let result = 0; root.traverse(object => { if (object.isMesh) result += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3 * (object.isInstancedMesh ? object.count : 1); }); return result; };

test('coaster art preserves cart transforms, seat height, original wheel centers and first-person forward clearance', () => {
  const { root, carts, art } = fixture();
  for (const [i, cart] of carts.entries()) {
    assert.deepEqual(cart.position.toArray(), [i * 4, i, -i]); assert.equal(cart.children[0].visible, false);
    const group = root.getObjectByName(`coaster-art-car-${i}`);
    assert.deepEqual(group.userData.seat, { x: 0, y: 0.51, z: -0.1 });
    const wheels = root.getObjectByName(`coaster-art-wheels-${i}`);
    assert.equal(wheels.count, 12);
    assert.deepEqual(wheels.userData.wheels.filter(wheel => wheel.kind === 'load').map(wheel => wheel.position), [[-0.85, -0.25, -0.8], [-0.85, -0.25, 0.8], [0.85, -0.25, -0.8], [0.85, -0.25, 0.8]]);
    cart.position.set(0, 0, 0); root.updateMatrixWorld(true);
    const down = new THREE.Raycaster(new THREE.Vector3(0, 0.7, -0.1), new THREE.Vector3(0, -1, 0));
    const seatHits = down.intersectObject(root.getObjectByName(`coaster-art-interior-${i}`));
    assert.ok(seatHits.length > 0); assert.ok(Math.abs(seatHits[0].point.y - 0.51) < 1e-6);
    for (const yaw of [-0.2, 0, 0.2]) for (const pitch of [-0.1, 0, 0.12]) {
      const direction = new THREE.Vector3(Math.sin(yaw), Math.sin(pitch), -Math.cos(yaw)).normalize();
      const ray = new THREE.Raycaster(new THREE.Vector3(0, 1.17, -0.1), direction, 0, 3);
      assert.equal(ray.intersectObject(group, true).length, 0, `cart ${i} obstructs the first-person view`);
    }
    for (const name of [`coaster-art-shell-${i}`, `coaster-art-metal-${i}`]) {
      const vertices = root.getObjectByName(name).geometry.attributes.position;
      for (let index = 0; index < vertices.count; index++) if (vertices.getZ(index) < -0.25) assert.ok(vertices.getY(index) < 0.9);
    }
  }
  art.dispose();
});

test('coaster supports stay decorative, clear the ticket and north walkway and remain inside geometry budgets', () => {
  const { root, art } = fixture();
  const track = root.getObjectByName('coaster-art-track');
  for (const foot of track.userData.feet) {
    assert.ok(Math.hypot(foot.x - 11, foot.z + 3.5) > 4.5);
    assert.ok(Math.hypot(foot.x - 11, foot.z + 6) > 3);
    assert.ok(!(Math.abs(foot.x - 17) < 3.3 && foot.z > -54 && foot.z < -24));
  }
  assert.ok(triangles(track) < 35000);
  let cartTriangles = 0, draws = 0, shadowDraws = 0;
  root.traverse(object => { if (object.isMesh && object.name.startsWith('coaster-art')) { draws++; if (object.castShadow) shadowDraws++; } });
  for (let i = 0; i < 4; i++) cartTriangles += triangles(root.getObjectByName(`coaster-art-car-${i}`));
  assert.ok(cartTriangles < 50000); assert.ok(draws + shadowDraws <= 25);
  for (const t of [0, 1 / 60, 9, 71.428571, 3600]) {
    art.update(t, 1); root.updateMatrixWorld(true);
    root.traverse(object => { assert.ok(object.matrixWorld.elements.every(Number.isFinite)); if (object.isInstancedMesh) assert.ok(object.instanceMatrix.array.every(Number.isFinite)); });
  }
  art.dispose();
});

test('coaster cleanup removes only owned additions and restores legacy visibility without disposing shared surfaces', () => {
  const { root, surfaces, carts, art } = fixture();
  let sharedDisposals = 0; for (const material of Object.values(surfaces)) material.addEventListener('dispose', () => { sharedDisposals++; });
  const wheel = root.getObjectByName('coaster-art-wheels-0'), original = wheel.instanceMatrix.array.slice();
  art.update(4, 0.5); assert.notDeepEqual(wheel.instanceMatrix.array, original);
  const later = new THREE.Group(); later.name = 'later-cart-decoration'; carts[0].add(later);
  art.dispose(); art.dispose();
  assert.equal(sharedDisposals, 0); assert.equal(root.getObjectByName('coaster-art-track'), undefined);
  for (const cart of carts) assert.equal(cart.children[0].visible, true);
  assert.equal(later.parent, carts[0]);
});
