import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createSpiritSystem} from '../src/world-v1/spirit-system.js';
import {createHostParade,getParadePose,WORLD_PARADE} from '../src/world-v1/parade-rules.js';
import fs from 'node:fs';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const epoch=Date.UTC(2026,10,14,12,15)/1000;
const camera=new THREE.Vector3(0,12,-70);
const vecNear=(a,b,epsilon=.00003)=>assert.ok(a.distanceTo(b)<epsilon,JSON.stringify({a:a.toArray(),b:b.toArray(),epsilon}));
function fixture(t,{ambient=false}={}){
 const scene=new THREE.Scene(),system=createSpiritSystem(scene),source=new THREE.Group();source.position.set(12,2,-9);source.rotation.y=.13;
 const original=[],layout={forwardAxis:'-Z',templates:WORLD_PARADE.types.map((id,index)=>{
  const root=new THREE.Group();root.name='GHOST_ROOT_'+index;root.position.set(index*4,0,index*.4);source.add(root);
  for(const [part,dimensions,color]of[['body',[.8,3,1.1],0x91bad2],['eyes',[.3,.15,.08],0xffc57b]]){
   const geometry=new THREE.BoxGeometry(...dimensions),material=new THREE.MeshStandardMaterial({color,opacity:.95}),mesh=new THREE.Mesh(geometry,material);mesh.name=part+'_'+index;mesh.position.set(part==='body'?.2:0,part==='body'?1.5:2.5,part==='body'?.1:-.5);root.add(mesh);original.push({mesh,geometry,material,positions:Array.from(geometry.getAttribute('position').array)});
  }
  return {id,root:root.name,height:3,bodyNode:'body_'+index,tailAnchorY:1.2,forwardAxis:index===1?'+Z':'-Z'};
 })};
 const group=scene.getObjectByName('night-spirits-and-procession');
 const ambientRoot=new THREE.Group();ambientRoot.position.set(3,0,-25);const animations=[];
 if(ambient)for(let index=0;index<8;index++){const name='ambient.spirit['+index+']',anchor=new THREE.Object3D();anchor.name=THREE.PropertyBinding.sanitizeNodeName(name);anchor.position.set(index*2,7+index*.1,-index*2);ambientRoot.add(anchor);animations.push({type:'ghost',node:name});}
 animations.push({type:'ghost',node:'missing-ghost'},{type:'wind',node:'not-a-ghost'});
 system.registerAmbient(ambientRoot,{animations});
 const owned=new Set();t.after(()=>{if(group.parent)system.dispose();for(const {geometry,material}of original){if(!owned.has(geometry)){geometry.dispose();owned.add(geometry);}if(!owned.has(material)){material.dispose();owned.add(material);}}});
 return {scene,system,source,layout,original,group,install:()=>system.install({scene:source},layout),meshes:()=>group.children.filter(n=>n.isInstancedMesh),body:index=>group.getObjectByName('SPIRITS_'+WORLD_PARADE.types[index]+'_body_'+index)};
}
function position(mesh,index=0){const matrix=new THREE.Matrix4();mesh.getMatrixAt(index,matrix);return new THREE.Vector3().setFromMatrixPosition(matrix);}
function matrixValues(mesh,index=0){const matrix=new THREE.Matrix4();mesh.getMatrixAt(index,matrix);return matrix.toArray();}
function activeWind(mesh){return Array.from(mesh.geometry.getAttribute('spiritWind').array.slice(0,4));}

test('installs all eight real 3D template trees as per-material instances while preserving source resources and transforms',t=>{
 const f=fixture(t);f.source.updateMatrixWorld(true);const expected=[];
 for(const def of f.layout.templates){const root=f.source.getObjectByName(def.root),center=root.getWorldPosition(new THREE.Vector3());for(const node of root.children){const p=new THREE.Vector3().fromBufferAttribute(node.geometry.getAttribute('position'),0).applyMatrix4(node.matrixWorld).sub(center);expected.push(p);}}
 assert.equal(f.group.visible,false);f.install();const stats=f.system.stats();assert.equal(stats.ready,true);assert.equal(stats.templates,8);assert.equal(stats.drawBatches,16);assert.equal(stats.maxParticipants,48);assert.equal(f.meshes().length,16);
 f.meshes().forEach((mesh,index)=>{
  assert.ok(mesh.isInstancedMesh);assert.equal(mesh.count,0);assert.ok(mesh.instanceMatrix.count>=6);assert.equal(mesh.frustumCulled,false);assert.equal(mesh.castShadow,false);assert.equal(mesh.material.depthWrite,false);assert.equal(mesh.material.side,THREE.DoubleSide);assert.ok(mesh.material.opacity<1);
  vecNear(new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'),0),expected[index]);assert.ok(mesh.geometry.getAttribute('normal'));assert.ok(mesh.geometry.getAttribute('uv'));assert.equal(mesh.geometry.getAttribute('spiritWind').itemSize,4);assert.equal(mesh.geometry.getAttribute('spiritAlpha').itemSize,1);
 });
 for(const {geometry,material,positions}of f.original){assert.deepEqual(Array.from(geometry.getAttribute('position').array),positions);assert.equal(geometry.getAttribute('spiritWind'),undefined);assert.equal(material.transparent,false);assert.equal(material.depthWrite,true);assert.equal(material.opacity,.95);}
 assert.throws(()=>f.install(),/already installed/);
});
test('installation rejects missing roots, material arrays and incomplete type sets instead of accepting an invisible template',t=>{
 const missing=fixture(t);missing.layout.templates[3].root='absent-root';assert.throws(()=>missing.install(),/缺少建模根节点/);
 const material=fixture(t);material.original[0].mesh.material=[material.original[0].material];assert.throws(()=>material.install(),/按材质分件/);
 const incomplete=fixture(t);incomplete.layout.templates.pop();assert.throws(()=>incomplete.install(),/八种/);
});
test('nighttime submits all ambient and procession instances, blend changes actual alpha, and daytime hides the complete group',t=>{
 const f=fixture(t,{ambient:true});f.system.update(epoch,1,camera,null);assert.equal(f.system.stats().ready,false);assert.equal(f.group.visible,false);f.install();const parade=createHostParade(epoch,42),time=parade.startAt+60;
 f.system.update(time,1,camera,parade);assert.equal(f.group.visible,true);assert.equal(f.system.stats().ambientAnchors,16);assert.equal(f.system.stats().ambientVisible,16);assert.equal(f.system.stats().paradeVisible,48);for(const mesh of f.meshes())assert.equal(mesh.count,8);
 const mesh=f.body(0),alpha=mesh.geometry.getAttribute('spiritAlpha').getX(0);assert.ok(alpha>0);f.system.update(time,.5,camera,parade);assert.ok(Math.abs(mesh.geometry.getAttribute('spiritAlpha').getX(0)-alpha*.5)<1e-6);
 f.system.update(time,0,camera,parade);assert.equal(f.group.visible,false);assert.equal(f.system.stats().ambientVisible,0);assert.equal(f.system.stats().paradeVisible,0);
 f.system.update(time,1,new THREE.Vector3(10000,12,10000),parade);assert.equal(f.system.stats().ambientVisible,0);assert.equal(f.system.stats().paradeVisible,0);for(const part of f.meshes())assert.equal(part.count,0);
});
test('instance matrices follow absolute procession time and remain independent of camera facing',t=>{
 const f=fixture(t);f.install();const parade=createHostParade(epoch,713),time=parade.startAt+60;f.system.update(time,1,camera,parade);const start=position(f.body(0)),rotation=matrixValues(f.body(0));
 f.system.update(time,1,new THREE.Vector3(50,20,-30),parade);assert.deepEqual(matrixValues(f.body(0)),rotation,'No billboard rotation toward the camera');
 f.system.update(time+2,1,camera,parade);const end=position(f.body(0));assert.ok(end.z<start.z-4,'Ghosts must advance along the actual street, not hover on one point');assert.ok(Math.abs(end.x)<3);
 f.system.update(time,1,camera,parade);assert.deepEqual(matrixValues(f.body(0)),rotation,'Absolute seek returns the same matrix');
});
test('reduced motion freezes decorative drift and cloth phase while absolute parade movement continues',t=>{
 const f=fixture(t,{ambient:true});f.install();const parade=createHostParade(epoch,121),time=parade.startAt+55;f.system.update(time,1,camera,parade);const idle=matrixValues(f.body(0),0),wind=activeWind(f.body(0)),before=position(f.body(0),2),routeBefore=getParadePose(parade,0,time);f.system.setReducedMotion(true);
 f.system.update(time+3,1,camera,parade);assert.deepEqual(matrixValues(f.body(0),0),idle);assert.deepEqual(activeWind(f.body(0)),wind);const after=position(f.body(0),2),routeAfter=getParadePose(parade,0,time+3);assert.ok(after.distanceTo(before)>6);
 vecNear(after.clone().sub(before),new THREE.Vector3(routeAfter.position.x-routeBefore.position.x,routeAfter.position.y-routeBefore.position.y,routeAfter.position.z-routeBefore.position.z),.0001);assert.equal(f.system.stats().reducedMotion,true);
 f.system.setReducedMotion(false);f.system.update(time+3,1,camera,parade);assert.notDeepEqual(matrixValues(f.body(0),0),idle);
});
test('shader deformation consumes instance wind/alpha and retains the authored face rather than replacing geometry',t=>{
 const f=fixture(t);f.install();const mesh=f.body(0),shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>'};mesh.material.onBeforeCompile(shader);
 assert.equal(shader.uniforms.spiritHeight.value,3);assert.equal(shader.uniforms.spiritTailAnchor.value,1.2);assert.match(shader.vertexShader,/attribute vec4 spiritWind/);assert.match(shader.vertexShader,/spiritTailAnchor/);assert.match(shader.fragmentShader,/diffuseColor\.a\*=vSpiritAlpha/);assert.ok(mesh.material.customProgramCacheKey().length>0);
 const eyes=f.group.getObjectByName('SPIRITS_'+WORLD_PARADE.types[0]+'_eyes_0'),eyeShader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>'};eyes.material.onBeforeCompile(eyeShader);assert.equal(eyeShader.uniforms.spiritTailAnchor.value,0,'Eyes and attached face parts stay rigid');
 const original=mesh.geometry;f.system.update(epoch,1,camera,null);f.system.update(epoch+1,1,camera,null);assert.strictEqual(mesh.geometry,original,'Frame updates reuse real authored buffers');
});
test('future real NPC leader receives route position and mixer time, then hides after end, removal, replacement and daytime',t=>{
 const f=fixture(t);f.install();const leader=new THREE.Group(),body=new THREE.Mesh(new THREE.BoxGeometry(.6,1.8,.6),new THREE.MeshStandardMaterial());leader.add(body);const mixer=new THREE.AnimationMixer(body),clip=new THREE.AnimationClip('fixture-idle',2,[new THREE.NumberKeyframeTrack('.rotation[y]',[0,1,2],[0,.3,0])]);mixer.clipAction(clip).play();const callbacks=[];f.system.registerLeader('fixture-real-npc',{group:leader,mixer,update:(head,time)=>callbacks.push({head,time})});
 t.after(()=>{body.geometry.dispose();body.material.dispose();mixer.stopAllAction();});assert.equal(leader.visible,false);const parade=createHostParade(epoch,19,'fixture-real-npc'),time=parade.startAt+20;
 f.system.update(time,1,camera,parade);assert.equal(leader.visible,true);assert.equal(f.system.stats().registeredLeaders,1);assert.ok(callbacks.length>0);assert.equal(mixer.time,20);vecNear(leader.position,new THREE.Vector3(callbacks.at(-1).head.position.x,callbacks.at(-1).head.position.y,callbacks.at(-1).head.position.z));
 f.system.update(parade.startAt+210,1,camera,parade);assert.equal(leader.visible,false,'Finished leader cannot linger in the last pose');
 f.system.update(time,1,camera,parade);assert.equal(leader.visible,true);f.system.update(time,1,camera,null);assert.equal(leader.visible,false,'Removed event hides leader');
 f.system.update(time,1,camera,parade);f.system.update(time,1,camera,createHostParade(epoch,20,null));assert.equal(leader.visible,false,'An unrelated parade cannot retain a previous leader');
 f.system.update(time,1,camera,parade);f.system.update(time,0,camera,parade);assert.equal(leader.visible,false,'Daytime hides the future NPC binding');
 assert.throws(()=>f.system.registerLeader('bad',{group:{}}),/3D group/);
});
test('dispose releases owned clones and detaches the system while preserving reusable loaded model resources',t=>{
 const f=fixture(t);f.install();let clonedGeometry=0,clonedMaterial=0,sourceDisposed=0;
 for(const mesh of f.meshes()){mesh.geometry.addEventListener('dispose',()=>clonedGeometry++);mesh.material.addEventListener('dispose',()=>clonedMaterial++);}
 for(const {geometry,material}of f.original){geometry.addEventListener('dispose',()=>sourceDisposed++);material.addEventListener('dispose',()=>sourceDisposed++);}
 f.system.dispose();assert.equal(clonedGeometry,16);assert.equal(clonedMaterial,16);assert.equal(sourceDisposed,0);assert.equal(f.scene.getObjectByName('night-spirits-and-procession'),undefined);
});

test('actual Blender white ghost retains volume, native morphs, moving heading and separate parade silhouettes',async t=>{
 const f=fixture(t,{ambient:true}),bytes=fs.readFileSync('assets/production/world-v1/spirits-f/white-spirit-f.glb'),layout=JSON.parse(fs.readFileSync('assets/production/world-v1/spirits-f/layout.json'));
 const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');f.install();f.system.installAmbient(gltf,layout);
 const body=f.group.getObjectByName('WHITE_AMBIENT_WHITE_SPIRIT_F_BODY');assert.ok(body);assert.ok(body.geometry.morphAttributes.position.length===3);assert.equal(body.morphTexture.image.height,64);assert.equal(body.material.depthWrite,true);
 body.geometry.computeBoundingBox();const size=body.geometry.boundingBox.getSize(new THREE.Vector3());assert.ok(size.x>1.6&&size.y>2.2&&size.z>.9,'A true closed volume has depth as well as height');
 const parade=createHostParade(epoch,4);f.system.update(parade.startAt+30,1,camera,parade);assert.equal(f.system.stats().whiteAmbientReady,true);assert.equal(f.system.stats().ambientVisible,16);assert.equal(f.system.stats().paradeVisible,48);assert.equal(body.count,4);assert.equal(f.body(0).count,6,'Old parade shapes are not replaced by the ambient ghost');
 const matrix=matrixValues(body),weights=Array.from(body.morphTexture.image.data.slice(0,4));f.system.update(parade.startAt+31,1,camera,parade);assert.notDeepEqual(matrixValues(body),matrix);assert.notDeepEqual(Array.from(body.morphTexture.image.data.slice(0,4)),weights);
 const saved=matrixValues(body);f.system.update(parade.startAt+31,1,new THREE.Vector3(50,20,-30),parade);assert.deepEqual(matrixValues(body),saved,'No camera-facing billboard rotation');
 f.system.update(parade.startAt+31,0,camera,parade);assert.equal(f.group.visible,false);assert.equal(f.system.stats().ambientRealtimeLights,0);assert.throws(()=>f.system.installAmbient(gltf,layout),/already installed/);
 gltf.scene.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});
});

test('guide follows a supplied public corner and otherwise marks the target without claiming a route',async t=>{
 const f=fixture(t,{ambient:true}),bytes=fs.readFileSync('assets/production/world-v1/spirits-f/white-spirit-f.glb'),layout=JSON.parse(fs.readFileSync('assets/production/world-v1/spirits-f/layout.json')),gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');f.install();f.system.installAmbient(gltf,layout);
 const p=new THREE.Vector3(0,4,0),body=f.group.getObjectByName('WHITE_AMBIENT_WHITE_SPIRIT_F_BODY');f.system.update(20,1,p,null);
 f.system.setGuideTarget({x:10,y:4,z:-10},{waypoints:[{x:0,y:4,z:0},{x:10,y:4,z:0},{x:10,y:4,z:-10}]});f.system.update(21,1,p,null);let guide=position(body,body.count-1);nearScalar(guide.x,7);nearScalar(guide.z,0);assert.equal(f.system.stats().guideMode,'public-path');
 f.system.update(22,1,new THREE.Vector3(9,4,0),null);guide=position(body,body.count-1);nearScalar(guide.x,10);nearScalar(guide.z,-6);
 f.system.setGuideTarget({x:20,y:4,z:20});f.system.update(23,1,p,null);guide=position(body,body.count-1);nearScalar(guide.x,20);nearScalar(guide.z,20);assert.equal(f.system.stats().guideMode,'destination-beacon');
 f.system.setGuideTarget(null);f.system.update(24,1,p,null);assert.equal(f.system.stats().guideVisible,false);assert.equal(body.count,4);assert.throws(()=>f.system.setGuideTarget({x:NaN,y:0,z:0}),/finite/);
 gltf.scene.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});
});
function nearScalar(a,b){assert.ok(Math.abs(a-b)<.0001,`${a} != ${b}`);}
