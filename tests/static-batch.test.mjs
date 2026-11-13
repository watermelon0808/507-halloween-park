import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { batchParkScenery } from '../src/static-batch.js';

test('scenery batching preserves placements and references used by moving rides and camera picking',()=>{
  const root=new THREE.Group(),geometry=new THREE.BoxGeometry(),material=new THREE.MeshStandardMaterial();
  const moving=new THREE.Group();moving.name='moving-ride';root.add(moving);
  const movingPart=new THREE.Mesh(geometry,material);moving.add(movingPart);
  const signs=[];const expected=[];
  for(let i=0;i<6;i++){const mesh=new THREE.Mesh(geometry,material);mesh.position.set(i*2,1,-5);mesh.rotation.y=i*.2;mesh.scale.set(1,2,1);mesh.castShadow=true;mesh.updateMatrix();expected.push(mesh.matrix.clone());root.add(mesh);}
  for(let i=0;i<3;i++){const panel=new THREE.Mesh(geometry,material);root.add(panel);signs.push(panel);}
  const named=new THREE.Mesh(geometry,material);named.name='central-lake-water';root.add(named);
  assert.deepEqual(batchParkScenery(root,signs),{before:6,after:1});
  assert.equal(movingPart.parent,moving);assert.equal(named.parent,root);assert.ok(signs.every(sign=>sign.parent===root));
  const batch=root.getObjectByName('park-static-batch'),matrix=new THREE.Matrix4();
  expected.forEach((placement,index)=>{batch.getMatrixAt(index,matrix);for(let j=0;j<16;j++)assert.ok(Math.abs(placement.elements[j]-matrix.elements[j])<1e-6);});
  assert.equal(batch.castShadow,true);assert.ok(batch.boundingSphere.radius>4);
});
