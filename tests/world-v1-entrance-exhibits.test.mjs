import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEntranceExhibits, fitExhibit } from '../src/world-v1/entrance-exhibits.js';
import { entranceStandPosition, entranceExhibitColliders } from '../src/world-v1/entrance-exhibit-layout.js';

function model() {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 3, 1), new THREE.MeshStandardMaterial());
  mesh.position.set(12, -2, 7);
  const scene = new THREE.Group();
  scene.add(mesh);
  return {scene, animations:[]};
}

test('off-center imported mesh sits level on the platform without changing its authored transform', () => {
  const {scene} = model();
  const mesh = scene.children[0];
  const p = mesh.position.clone();
  const result = fitExhibit(scene, {height:1.8, yaw:.7}, false);
  const bounds = new THREE.Box3().setFromObject(result);
  assert.ok(Math.abs(bounds.min.y) < 1e-6);
  assert.ok(Math.abs(bounds.max.y - 1.8) < 1e-6);
  assert.ok(Math.abs(bounds.min.x + bounds.max.x) < 1e-6);
  assert.ok(mesh.position.equals(p));
});

test('foreground and distance models switch with hysteresis; switching accessory never replaces character', async () => {
  const releases = new Map();
  const loader = { loadAsync(url) {return new Promise(resolve=>releases.set(url.split('/').pop(),resolve));} };
  const gallery = createEntranceExhibits(new THREE.Scene(),loader);
  const def = {id:'sample',name:'展品',variants:[{file:'near.glb',lodFile:'far.glb',height:2},{file:'other.glb',height:2}],
    accessories:[{file:'prop.glb',height:.15}]};
  gallery.install({stands:[def]});
  const stand = entranceStandPosition(0);
  const place = distance => ({...stand, z:stand.z + distance});
  const advance = () => new Promise(resolve => setImmediate(resolve));
  gallery.update(.016,place(22)); releases.get('far.glb')(model()); await advance();
  assert.equal(gallery.stats().stands[0].detail,'far');
  gallery.update(.016,place(9));
  assert.equal(gallery.stats().stands[0].loaded,true);
  releases.get('near.glb')(model()); await advance();
  gallery.update(.016,place(13));
  assert.equal(gallery.stats().loading,0);
  assert.equal(gallery.stats().stands[0].detail,'near');
  const change = gallery.select('sample','variant',1);
  const restore = gallery.select('sample','variant',0);
  releases.get('near.glb')(model()); await restore;
  releases.get('other.glb')(model()); await change;
  assert.equal(gallery.stats().stands[0].variant,0);
  const prop = gallery.select('sample','accessory',0); releases.get('prop.glb')(model()); await prop;
  assert.equal(gallery.stats().stands[0].accessory,0);
  await gallery.select('sample','accessory',-1);
  assert.equal(gallery.stats().stands[0].accessory,-1);
  assert.equal(gallery.stats().stands[0].variant,0);
  assert.equal(gallery.nearest(place(2)).exhibit.def.id,'sample');
  assert.equal(gallery.nearest(place(4)),null);
  const collider = entranceExhibitColliders([def])[0];
  assert.ok(collider.gameBounds.minX < stand.x && collider.gameBounds.maxX < -5);
  gallery.dispose();
  assert.equal(gallery.stats().total,0);
});
