import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {mergeStaticFixtures,STATIC_CAMERA_PROXY_LAYER} from '../src/world-v1/static-batches.js';

function fixture(name,material,x=0){const mesh=new THREE.Mesh(new THREE.BoxGeometry(1,2,1),material);mesh.name=name;mesh.position.set(x,0,0);mesh.castShadow=true;mesh.receiveShadow=true;return mesh;}
function worldTriangles(mesh){
 const g=mesh.geometry,rows=[],p=new THREE.Vector3(),normal=new THREE.Vector3(),normalMatrix=new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
 for(let i=0;i<(g.index?.count??g.attributes.position.count);i++){
  const index=g.index?g.index.getX(i):i;p.fromBufferAttribute(g.attributes.position,index).applyMatrix4(mesh.matrixWorld);normal.fromBufferAttribute(g.attributes.normal,index).applyNormalMatrix(normalMatrix);
  rows.push({position:p.toArray(),normal:normal.toArray(),uv:[g.attributes.uv.getX(index),g.attributes.uv.getY(index)]});
 }
 return rows;
}

test('fixture batches preserve world triangles, inverse-transpose normals, exact UVs and original material identity',()=>{
 const root=new THREE.Group(),parent=new THREE.Group(),material=new THREE.MeshStandardMaterial({roughness:.37}),sources=[fixture('left',material,0),fixture('right',material,3)];root.add(parent);parent.add(...sources);
 root.position.set(1010,8,-2030);root.rotation.y=.31;root.scale.set(1.2,1.4,.8);parent.rotation.x=.2;parent.position.set(2,3,1);sources[1].scale.set(.6,1.3,.9);sources[1].rotation.z=.2;
 root.updateMatrixWorld(true);const expected=sources.flatMap(worldTriangles),refs=sources.map(n=>({geometry:n.geometry,material:n.material,parent:n.parent,position:n.position.clone(),rotation:n.quaternion.clone(),scale:n.scale.clone()}));
 const result=mergeStaticFixtures(root),batch=root.children.find(n=>n.userData.runtime_static_batch);assert.equal(result.stats.sourceMeshes,2);assert.equal(result.stats.batchMeshes,1);assert.equal(result.stats.triangles,24);assert.equal(batch.material,material);
 const actual=worldTriangles(batch);assert.equal(actual.length,expected.length);
 for(let i=0;i<actual.length;i++){assert.deepEqual(actual[i].uv,expected[i].uv);for(let k=0;k<3;k++){assert.ok(Math.abs(actual[i].position[k]-expected[i].position[k])<2e-5);assert.ok(Math.abs(actual[i].normal[k]-expected[i].normal[k])<1e-6);}}
 for(const[i,n]of sources.entries()){assert.equal(root.getObjectByName(n.name),n);assert.equal(n.geometry,refs[i].geometry);assert.equal(n.material,refs[i].material);assert.equal(n.parent,refs[i].parent);assert.equal(n.visible,true);assert.equal(n.position.equals(refs[i].position),true);assert.equal(n.quaternion.equals(refs[i].rotation),true);assert.equal(n.scale.equals(refs[i].scale),true);assert.equal(n.layers.mask,(1<<STATIC_CAMERA_PROXY_LAYER)>>>0);}
 assert.equal(batch.layers.mask,1);assert.equal(batch.castShadow,true);assert.equal(batch.receiveShadow,true);
});

test('camera rays still hit the exact original mesh at the same distance after rendering is merged',()=>{
 const root=new THREE.Group(),material=new THREE.MeshStandardMaterial({side:THREE.DoubleSide}),a=fixture('exact camera proxy',material),b=fixture('second fixture',material,3);root.add(a,b);root.updateMatrixWorld(true);
 const ray=new THREE.Raycaster(new THREE.Vector3(0,0,5),new THREE.Vector3(0,0,-1),0,10),references=[a,b],before=ray.intersectObjects(references,false)[0];assert.equal(before.object,a);
 mergeStaticFixtures(root);assert.equal(ray.intersectObjects(references,false).length,0);ray.layers.enable(STATIC_CAMERA_PROXY_LAYER);
 const after=ray.intersectObjects(references,false).find(h=>{for(let n=h.object;n;n=n.parent)if(!n.visible)return false;return true;});assert.equal(after.object,before.object);assert.equal(after.distance,before.distance);assert.equal(after.point.equals(before.point),true);assert.equal(references[0],a);
});

test('bindings, animation roots, glass, transparent parts and differing render flags are never merged together',()=>{
 const root=new THREE.Group(),material=new THREE.MeshStandardMaterial(),binding=new THREE.Group(),animated=new THREE.Group();binding.name='ride binding';animated.name='animated pivot';binding.add(fixture('attached1',material),fixture('attached2',material,2));animated.add(fixture('animated1',material),fixture('animated2',material,2));root.add(binding,animated);
 const glass=new THREE.MeshPhysicalMaterial({transmission:.6}),transparent=new THREE.MeshStandardMaterial({transparent:true}),g=[fixture('glass1',glass),fixture('glass2',glass,2)],t=[fixture('alpha1',transparent),fixture('alpha2',transparent,2)];root.add(...g,...t);
 const shadow=fixture('casts',material),noShadow=fixture('does not cast',material,3);noShadow.castShadow=false;root.add(shadow,noShadow);
 const result=mergeStaticFixtures(root,{excludedNodes:new Set([binding.name,animated.name])});assert.equal(result.stats.sourceMeshes,0);assert.equal([...g,...t,shadow,noShadow,...binding.children,...animated.children].every(n=>n.layers.mask===1),true);
});

test('different cells and different material objects retain independent submissions',()=>{
 const root=new THREE.Group(),material=new THREE.MeshStandardMaterial(),a=fixture('first',material),b=fixture('far',material,150),c=fixture('different material',material.clone(),2);root.add(a,b,c);assert.equal(mergeStaticFixtures(root).stats.batchMeshes,0);
});

test('merged geometry disposal restores source layers and never disposes authored geometry or shared materials',()=>{
 const root=new THREE.Group(),material=new THREE.MeshStandardMaterial(),a=fixture('first',material),b=fixture('second',material,2);root.add(a,b);let sourceDisposals=0,batchDisposals=0,materialDisposals=0;a.geometry.addEventListener('dispose',()=>sourceDisposals++);material.addEventListener('dispose',()=>materialDisposals++);
 const result=mergeStaticFixtures(root);root.children.find(n=>n.userData.runtime_static_batch).geometry.addEventListener('dispose',()=>batchDisposals++);result.dispose();result.dispose();assert.equal(sourceDisposals,0);assert.equal(materialDisposals,0);assert.equal(batchDisposals,1);assert.equal(a.layers.mask,1);assert.equal(b.layers.mask,1);assert.equal(root.children.length,2);
});

test('separate day/night roots keep their batches and camera proxies under the original visibility controller',()=>{
 const root=new THREE.Group(),day=new THREE.Group(),night=new THREE.Group(),m=new THREE.MeshStandardMaterial();day.name='DAY';night.name='NIGHT';root.add(day,night);day.add(fixture('day1',m),fixture('day2',m,2));night.add(fixture('night1',m),fixture('night2',m,2));
 const result=mergeStaticFixtures(root,{visibilityRoots:new Set(['DAY','NIGHT'])});assert.equal(result.stats.batchMeshes,2);assert.equal(day.children.filter(n=>n.userData.runtime_static_batch).length,1);assert.equal(night.children.filter(n=>n.userData.runtime_static_batch).length,1);night.visible=false;assert.equal(night.children.find(n=>n.userData.runtime_static_batch).parent.visible,false);result.dispose();assert.equal(day.children.length,2);assert.equal(night.children.length,2);
});

test('interleaved source geometry deinterleaves only its owned copy and preserves full UV and normal data',()=>{
 const root=new THREE.Group(),m=new THREE.MeshStandardMaterial(),g=new THREE.BufferGeometry(),buffer=new THREE.InterleavedBuffer(new Float32Array([0,0,0,0,1,0,0,0,1,0,0,0,1,0,1,0,0,0,1,0,1,0,0,1]),8);g.setAttribute('position',new THREE.InterleavedBufferAttribute(buffer,3,0));g.setAttribute('normal',new THREE.InterleavedBufferAttribute(buffer,3,3));g.setAttribute('uv',new THREE.InterleavedBufferAttribute(buffer,2,6));
 const a=new THREE.Mesh(g,m),b=new THREE.Mesh(g,m);a.name='interleaved-a';b.name='interleaved-b';b.position.x=3;root.add(a,b);root.updateMatrixWorld(true);const expected=[...worldTriangles(a),...worldTriangles(b)],original=Array.from(buffer.array),result=mergeStaticFixtures(root),batch=root.children.find(n=>n.userData.runtime_static_batch);assert.equal(result.stats.sourceMeshes,2);assert.deepEqual(worldTriangles(batch),expected);assert.ok(g.attributes.position.isInterleavedBufferAttribute);assert.deepEqual(Array.from(buffer.array),original);result.dispose();
});
