import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {retunePathMaterials} from '../src/world-v1/main-park-paths-view.js';

function sceneWith(wallName) {
  const scene = new THREE.Scene();
  const texture = new THREE.Texture();
  texture.colorSpace = THREE.SRGBColorSpace;
  const wallMaterial = new THREE.MeshStandardMaterial({name: wallName, map: texture});
  wallMaterial.normalMap = new THREE.Texture();
  wallMaterial.roughnessMap = new THREE.Texture();
  const pathMaterial = new THREE.MeshStandardMaterial({name: 'Channelled limestone'});
  const wall = new THREE.Mesh(new THREE.BoxGeometry(), wallMaterial);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(), pathMaterial);
  scene.add(wall, path);
  return {scene, pathMaterial, wallMaterial};
}

test('the dark path grain is replaced by the wall stone set at a 2 m tile', () => {
  const {scene, pathMaterial} = sceneWith('Limestone dressed face.001');
  const changed = retunePathMaterials(scene);
  assert.equal(changed, 1);
  assert.notEqual(pathMaterial.map, null);
  assert.equal(pathMaterial.map.repeat.x, 0.5);
  assert.equal(pathMaterial.map.repeat.y, 0.5);
  assert.equal(pathMaterial.map.wrapS, THREE.RepeatWrapping);
  assert.notEqual(pathMaterial.normalMap, null);
  assert.notEqual(pathMaterial.roughnessMap, null);
  assert.equal(pathMaterial.color.getHexString(), 'b3ab9d');
});

test('the retune is a no-op when the wall stone is not in the scene', () => {
  const {scene, pathMaterial} = sceneWith('Something else');
  assert.equal(retunePathMaterials(scene), 1);
  assert.equal(pathMaterial.map, null, 'no source means no borrowed map');
  assert.equal(pathMaterial.color.getHexString(), 'b3ab9d', 'colour still leaves flat mud behind');
});
