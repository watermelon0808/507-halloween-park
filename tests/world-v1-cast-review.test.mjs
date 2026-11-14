import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {cloneReviewCharacter,measureReviewActor,frameReviewCamera,transitionReviewAction,disposeReviewActor} from '../src/world-v1/cast-review.js';

globalThis.self=globalThis;
// This adapter checks actual embedded PNG headers/dimensions. It does not
// replace browser texture decoding or claim a rendered visual approval.
globalThis.createImageBitmap=async blob=>{const data=Buffer.from(await blob.arrayBuffer());assert.equal(data.subarray(1,4).toString(),'PNG');return{width:data.readUInt32BE(16),height:data.readUInt32BE(20),close(){}};};
const world=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url))),cache=new Map(),loader=new GLTFLoader();

test('the review page actually clones all 100 source characters with local skeletons, four native clips and finite mesh bounds',async t=>{
 assert.equal(world.paradeCast.characters.length,100);let reviewed=0;
 for(const d of world.paradeCast.characters){
  if(!cache.has(d.assetId)){const info=world.assets.find(a=>a.id===d.assetId);assert.ok(info,d.id+' asset URL registered');const bytes=fs.readFileSync(new URL('..'+info.url,import.meta.url));cache.set(d.assetId,await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),''));}
  const gltf=cache.get(d.assetId),template=gltf.scene.getObjectByName(d.art.characterRoot),r=cloneReviewCharacter(gltf,d);assert.notEqual(r.actor,template);assert.ok(r.meshes>0);assert.ok(r.size.y>.05);assert.deepEqual(Object.keys(r.clips),['idle','walk','greet','parade']);
  const sourceBones=new Set();template.traverse(n=>{if(n.isBone)sourceBones.add(n);});r.actor.traverse(n=>{if(n.isSkinnedMesh)for(const b of n.skeleton.bones)assert.equal(sourceBones.has(b),false,d.id+' cloned rig must not bind source bones');});
  for(const role of ['walk','greet','parade']){const mixer=new THREE.AnimationMixer(r.actor);mixer.clipAction(r.clips[role]).play();mixer.setTime(r.clips[role].duration*.45);const posed=measureReviewActor(r.actor);assert.ok(posed.size.length()>0&&posed.size.length()<r.size.length()*5,d.id+' finite posed geometry');mixer.stopAllAction();mixer.uncacheRoot(r.actor);}
  const camera=new THREE.PerspectiveCamera(42),controls={target:new THREE.Vector3(),update(){}};for(const aspect of[.7,1,2]){camera.aspect=aspect;frameReviewCamera(camera,controls,r.bounds,aspect);camera.lookAt(controls.target);camera.updateMatrixWorld(true);for(const x of[r.bounds.min.x,r.bounds.max.x])for(const y of[r.bounds.min.y,r.bounds.max.y])for(const z of[r.bounds.min.z,r.bounds.max.z]){const p=new THREE.Vector3(x,y,z).project(camera);assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1,d.id+' complete actual bounds framed');}}
  reviewed++;
 }
 t.diagnostic(JSON.stringify({sourceCharacters:reviewed,cachedAssetPacks:cache.size,scope:'CPU actual GLB decode structure, clone bones, native animation and exact mesh-based camera bounds; texture colour and visual browser QA remain separate'}));
});

test('missing geometry and missing native animation produce explicit review errors',()=>{
 assert.throws(()=>measureReviewActor(new THREE.Group()),/实体网格/);
 const scene=new THREE.Scene(),root=new THREE.Group();root.name='empty-character';scene.add(root);assert.throws(()=>cloneReviewCharacter({scene,animations:[]},{id:'bad',art:{characterRoot:root.name,clips:{}}}),/原生动作缺失/);
});

test('initial URL walk/parade fades the recorded real idle action to zero, with no two full-weight actions',async()=>{
 const d=world.paradeCast.characters.find(d=>d.id==='haku'),gltf=cache.get(d.assetId);
 for(const role of['walk','parade']){const r=cloneReviewCharacter(gltf,d),mixer=new THREE.AnimationMixer(r.actor),idle=transitionReviewAction(mixer,null,r.clips.idle);mixer.setTime(0);const selected=transitionReviewAction(mixer,idle,r.clips[role]);
  mixer.update(.09);assert.ok(idle.getEffectiveWeight()<.51&&idle.getEffectiveWeight()>.49);assert.ok(selected.getEffectiveWeight()<.51&&selected.getEffectiveWeight()>.49);assert.ok(Math.abs(idle.getEffectiveWeight()+selected.getEffectiveWeight()-1)<.001);
  mixer.update(.2);assert.equal(idle.getEffectiveWeight(),0);assert.equal(selected.getEffectiveWeight(),1);assert.ok(measureReviewActor(r.actor).size.length()>0);mixer.stopAllAction();mixer.uncacheRoot(r.actor);disposeReviewActor(r.actor);
 }
});

test('review actor disposal frees its cloned bone textures and leaves cached geometry/materials/source skeletons alive',()=>{
 const d=world.paradeCast.characters.find(d=>d.id==='haku'),gltf=cache.get(d.assetId),r=cloneReviewCharacter(gltf,d),source=gltf.scene.getObjectByName(d.art.characterRoot),cloneSkeletons=new Set(),sourceSkeletons=new Set();let privateDisposed=0,sharedDisposed=0;
 source.traverse(n=>{if(n.isSkinnedMesh)sourceSkeletons.add(n.skeleton);});r.actor.traverse(n=>{if(!n.isMesh)return;n.geometry.addEventListener('dispose',()=>sharedDisposed++);for(const m of[n.material].flat())m.addEventListener('dispose',()=>sharedDisposed++);if(n.isSkinnedMesh)cloneSkeletons.add(n.skeleton);});
 for(const s of cloneSkeletons){assert.equal(sourceSkeletons.has(s),false);s.computeBoneTexture();s.boneTexture.addEventListener('dispose',()=>privateDisposed++);}
 disposeReviewActor(r.actor);assert.equal(privateDisposed,cloneSkeletons.size);assert.equal(sharedDisposed,0);for(const s of cloneSkeletons)assert.equal(s.boneTexture,null);assert.ok(cloneReviewCharacter(gltf,d).meshes>0,'source pack remains usable after clone release');
});
