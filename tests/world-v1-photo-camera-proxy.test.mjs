import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createPhotoCameraProxy} from '../src/world-v1/photo-camera-proxy.js';
import {STATIC_CAMERA_PROXY_LAYER} from '../src/world-v1/static-batches.js';

test('the camera box comes from actual glTF geometry bounds and inherits the same placed root transform',()=>{
 const root=new THREE.Group(),material=new THREE.MeshStandardMaterial(),source=new THREE.Mesh(new THREE.TorusKnotGeometry(2,.4,80,12),material);root.name='placed source';root.position.set(-25,4,-219);root.rotation.y=.4;root.scale.setScalar(2.14);source.position.set(.2,.5,-.3);source.rotation.z=.2;source.castShadow=true;root.add(source);root.updateMatrixWorld(true);source.geometry.computeBoundingBox();
 const expected=source.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(root.matrixWorld.clone().invert(),source.matrixWorld)),geometry=source.geometry,positions=geometry.attributes.position.array.slice(),matrix=source.matrixWorld.clone();
 const result=createPhotoCameraProxy(root),proxy=result.proxy;assert.equal(proxy.parent,root);assert.equal(proxy.geometry.index.count/3,12);assert.equal(proxy.layers.mask,(1<<STATIC_CAMERA_PROXY_LAYER)>>>0);assert.equal(proxy.castShadow,false);assert.equal(proxy.receiveShadow,false);assert.equal(proxy.userData.runtime_cast_shadow,false);
 assert.deepEqual(result.stats.boundsLocal.min,expected.min.toArray());assert.deepEqual(result.stats.boundsLocal.max,expected.max.toArray());assert.equal(source.geometry,geometry);assert.equal(source.material,material);assert.equal(source.layers.mask,1);assert.equal(source.castShadow,true);assert.deepEqual(source.matrixWorld.elements,matrix.elements);assert.deepEqual(geometry.attributes.position.array,positions);assert.equal(source.userData.runtime_camera_occluder,false);
 const expectedWorld=expected.clone().applyMatrix4(root.matrixWorld),proxyWorld=new THREE.Box3().setFromObject(proxy);assert.ok(proxyWorld.min.distanceTo(expectedWorld.min)<1e-5);assert.ok(proxyWorld.max.distanceTo(expectedWorld.max)<1e-5);
});

test('camera rays use the twelve-triangle box without invoking the original dense mesh raycast',()=>{
 const root=new THREE.Group(),source=new THREE.Mesh(new THREE.TorusKnotGeometry(2,.4,120,16),new THREE.MeshStandardMaterial());root.add(source);source.raycast=()=>{throw new Error('Dense source must not be camera-picked');};
 const {proxy}=createPhotoCameraProxy(root),cameraRefs=[];root.traverse(n=>{if(n.isMesh&&n.userData.runtime_camera_occluder!==false)cameraRefs.push(n);});assert.deepEqual(cameraRefs,[proxy]);
 const ray=new THREE.Raycaster(new THREE.Vector3(0,0,20),new THREE.Vector3(0,0,-1));assert.equal(ray.intersectObjects(cameraRefs,false).length,0);ray.layers.enable(STATIC_CAMERA_PROXY_LAYER);const hits=ray.intersectObjects(cameraRefs,false);assert.ok(hits.length>0);assert.equal(hits[0].object,proxy);
});

test('proxy disposal removes only engine-owned data and restores original camera flags',()=>{
 const root=new THREE.Group(),source=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());root.add(source);let sourceDisposals=0,proxyDisposals=0;source.geometry.addEventListener('dispose',()=>sourceDisposals++);
 const result=createPhotoCameraProxy(root);result.proxy.geometry.addEventListener('dispose',()=>proxyDisposals++);result.dispose();result.dispose();assert.equal(root.children.length,1);assert.equal(root.children[0],source);assert.equal(Object.hasOwn(source.userData,'runtime_camera_occluder'),false);assert.equal(sourceDisposals,0);assert.equal(proxyDisposals,1);
});
