import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {Water} from 'three/addons/objects/Water.js';
import {createFrameReflectionUpdate,createViewRefresh,denseLakeMirrorWeight,shouldSampleRidePose} from '../src/world-v1/render-work.js';
import {partitionStaticInstances} from '../src/world-v1/spatial-instances.js';
import {configureParkLakeWater,parkLakeMirrorWeight,PARK_LAKE_LOOK} from '../src/world-v1/lake-water-look.js';

test('transmission and main draws share one reflection per camera within each frame',()=>{
 const calls=[],water={},a={},b={},render=createFrameReflectionUpdate(function(...args){calls.push({receiver:this,args});});
 render.beginFrame();render.render.call(water,1,2,a);render.render.call(water,1,2,a);
 assert.equal(calls.length,1);assert.equal(calls[0].receiver,water);assert.deepEqual(render.stats(),{draws:2,updates:1});
 render.render.call(water,1,2,b);assert.equal(calls.length,2);
 render.beginFrame();render.render.call(water,1,2,a);assert.equal(calls.length,3);assert.deepEqual(render.stats(),{draws:1,updates:1});
 render.beginFrame(false);render.render.call(water,1,2,a);
 assert.equal(calls.length,3);assert.deepEqual(render.stats(),{draws:1,updates:0});
});

test('cached auxiliary passes age out and refresh immediately after a sharp turn or travel',()=>{
 const camera=new THREE.PerspectiveCamera(),update=createViewRefresh({seconds:.04,move:1,turn:.07});
 assert.equal(update(0,camera),true);
 assert.equal(update(.02,camera),false);
 assert.equal(update(.041,camera),true);
 camera.rotation.y=.12;
 assert.equal(update(.05,camera),true);
 camera.position.x=20;
 assert.equal(update(.06,camera),true);
 assert.equal(update(.03,camera),true);
});

test('dense lake mirror remains physical at the shore and for high views',()=>{
 const lake={center:{x:0,z:-330},radii:{x:130,z:95}};
 assert.equal(denseLakeMirrorWeight({x:0,y:6,z:-235},lake),1);
 assert.ok(Math.abs(denseLakeMirrorWeight({x:0,y:6,z:-205},lake)-.5)<1e-8);
 assert.equal(denseLakeMirrorWeight({x:0,y:6,z:-184.4},lake),0);
 assert.equal(denseLakeMirrorWeight({x:0,y:22,z:-184.4},lake),1);
 assert.equal(denseLakeMirrorWeight({x:0,y:6,z:-184.4}),1);
});

test('main park lake reflection fades by shoreline distance and keeps the authored shader controls',()=>{
 const lake={center:{x:0,z:-330},radii:{x:130,z:95}};
 assert.equal(parkLakeMirrorWeight({x:0,z:-330},lake),1);
 assert.equal(parkLakeMirrorWeight({x:0,z:-165},lake),1);
 assert.ok(Math.abs(parkLakeMirrorWeight({x:0,z:-160},lake)-.5)<1e-8);
 assert.equal(parkLakeMirrorWeight({x:0,z:-155},lake),0);
 assert.equal(parkLakeMirrorWeight({x:210,z:-330},lake),0);
 const surface=new Water(new THREE.PlaneGeometry(1,1),{textureWidth:PARK_LAKE_LOOK.mirrorSize,textureHeight:PARK_LAKE_LOOK.mirrorSize});
 const material=configureParkLakeWater(surface.material);
 assert.equal(material.uniforms.mirrorSampler.value.image.width,512);
 assert.equal(material.uniforms.mirrorSampler.value.image.height,512);
 const skyCube=material.uniforms.parkWaterSkyCube.value;
 assert.equal(skyCube.isCubeTexture,true);
 assert.equal(skyCube.images.length,6);
 assert.ok(skyCube.images.every(face=>face.isDataTexture&&face.image.width===32&&face.image.height===32));
 const centerPixel=(16*32+16)*4;
 assert.ok(skyCube.images[0].image.data[centerPixel]>skyCube.images[2].image.data[centerPixel]);
 assert.ok(skyCube.images[2].image.data[centerPixel]>skyCube.images[3].image.data[centerPixel]);
 assert.match(material.fragmentShader,/uniform samplerCube parkWaterSkyCube/);
 assert.match(material.fragmentShader,/textureCube\(parkWaterSkyCube, skyRay\)/);
 for(const [name,value] of Object.entries({parkLakeRoughness:.04,parkLakeReflectivity:.8,parkLakeRippleStrength:.15,parkLakeStreakAspect:7})){
  assert.equal(material.uniforms[name].value,value);
  assert.ok(material.fragmentShader.split(name).length>=3,name+' is declared and used');
 }
 assert.deepEqual(material.uniforms.parkLakeMirrorRange.value,[70,80]);
 assert.match(material.fragmentShader,/mirrorWeight = parkMirrorStrength \* .*waterDistance/);
 assert.match(material.fragmentShader,/mirrorColor \*= 1.0 - glint/);
 assert.match(material.fragmentShader,/#include <tonemapping_fragment>[\s\S]+#include <colorspace_fragment>[\s\S]+#include <fog_fragment>/);
 let disposed=false;skyCube.addEventListener('dispose',()=>{disposed=true;});
 material.dispose();surface.geometry.dispose();assert.equal(disposed,true);
});

test('idle rides skip equal clip/gate poses while boarding, running and rewinds still sample',()=>{
 const pack={};assert.equal(shouldSampleRidePose(pack,0,1),true);
 for(let frame=0;frame<100;frame++)assert.equal(shouldSampleRidePose(pack,0,1),false);
 for(const pose of [[0,.8],[0,.2],[0,0],[.04,0],[.08,0],[0,1]])assert.equal(shouldSampleRidePose(pack,...pose),true);
});

function scattered(count=13){
 const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshStandardMaterial(),count),m=new THREE.Matrix4();mesh.name='Authored flower group';
 for(let i=0;i<count;i++)mesh.setMatrixAt(i,m.makeTranslation((i-6)*100,0,0));
 return mesh;
}

test('spatial partition preserves exact authored matrices, colors, geometry, material and named transform hierarchy',()=>{
 const root=new THREE.Group(),parent=new THREE.Group(),source=scattered();root.add(parent);parent.add(source);
 parent.position.set(40,5,-30);parent.rotation.y=.4;parent.scale.set(1.5,1,2);source.position.set(3,1,-4);source.rotation.z=.2;
 source.userData={role:'authored fixture',runtime_camera_occluder:false};source.castShadow=true;source.receiveShadow=true;source.layers.set(2);source.renderOrder=7;
 source.instanceColor=new THREE.InstancedBufferAttribute(new Uint8Array(source.count*3),3,true);for(let i=0;i<source.instanceColor.array.length;i++)source.instanceColor.array[i]=i*5;
 root.updateMatrixWorld(true);const expected=[],m=new THREE.Matrix4();
 for(let i=0;i<source.count;i++){source.getMatrixAt(i,m);expected.push({matrix:new THREE.Matrix4().multiplyMatrices(source.matrixWorld,m).toArray(),raw:source.instanceMatrix.array.slice(i*16,i*16+16),color:source.instanceColor.array.slice(i*3,i*3+3)});}
 const stats=partitionStaticInstances(root),wrapper=root.getObjectByName(source.name);assert.equal(stats.sourceMeshes,1);assert.equal(stats.instances,13);assert.equal(wrapper.parent,parent);assert.equal(wrapper.isGroup,true);
 const actual=[];wrapper.traverse(n=>{if(!n.isInstancedMesh)return;assert.equal(n.geometry,source.geometry);assert.equal(n.material,source.material);assert.equal(n.castShadow,true);assert.equal(n.receiveShadow,true);assert.equal(n.layers.mask,source.layers.mask);assert.equal(n.renderOrder,7);assert.equal(n.userData.runtime_camera_occluder,false);assert.equal(n.instanceColor.normalized,true);
  for(let i=0;i<n.count;i++){n.getMatrixAt(i,m);actual.push({matrix:new THREE.Matrix4().multiplyMatrices(n.matrixWorld,m).toArray(),raw:n.instanceMatrix.array.slice(i*16,i*16+16),color:n.instanceColor.array.slice(i*3,i*3+3)});}
 });
 assert.equal(actual.length,expected.length);for(const entry of expected){const found=actual.find(a=>a.raw.every((v,i)=>v===entry.raw[i]));assert.ok(found);assert.deepEqual(found.color,entry.color);found.matrix.forEach((v,i)=>assert.ok(Math.abs(v-entry.matrix[i])<1e-9));}
});

test('tight per-cell bounds reject offscreen instances without dropping any source occurrence',()=>{
 const root=new THREE.Group(),source=scattered();root.add(source);root.updateMatrixWorld(true);source.computeBoundingSphere();
 const camera=new THREE.PerspectiveCamera(60,1,.1,2000);camera.position.set(0,4,20);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 assert.equal(frustum.intersectsObject(source),true);partitionStaticInstances(root);
 let all=0,visible=0;root.traverse(n=>{if(!n.isInstancedMesh)return;all+=n.count;if(frustum.intersectsObject(n))visible+=n.count;});assert.equal(all,13);assert.equal(visible,1);
});

test('runtime-animated hierarchies and custom per-instance attributes remain untouched',()=>{
 const root=new THREE.Group(),animated=new THREE.Group(),moving=scattered(),custom=scattered();animated.name='Authored animation pivot';animated.add(moving);root.add(animated,custom);
 custom.geometry=custom.geometry.clone();custom.geometry.setAttribute('customWind',new THREE.InstancedBufferAttribute(new Float32Array(custom.count),1));
 const stats=partitionStaticInstances(root,{excludedNodes:new Set([animated.name])});assert.equal(stats.sourceMeshes,0);assert.equal(animated.children[0],moving);assert.equal(root.children[1],custom);
});

test('transparent and transmissive groups retain their original sorting granularity',()=>{
 const root=new THREE.Group(),transparent=scattered(),glass=scattered();transparent.material.transparent=true;glass.material=new THREE.MeshPhysicalMaterial({transmission:.7});root.add(transparent,glass);
 assert.equal(partitionStaticInstances(root).sourceMeshes,0);assert.equal(root.children[0],transparent);assert.equal(root.children[1],glass);
});
