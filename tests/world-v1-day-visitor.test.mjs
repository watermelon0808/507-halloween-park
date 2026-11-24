import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {DataTexture,PerspectiveCamera,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createAction} from '../src/action-rules.js';
import {createDayVisitor,createDayVisitorBroomView,loadDayVisitorPrototype} from '../src/world-v1/day-visitor-avatar.js';

async function readRigWithoutImageDecoding(){
 const bytes=await readFile(new URL('../assets/world-v1/day-visitor/player.glb',import.meta.url));
 const jsonEnd=20+bytes.readUInt32LE(12);
 const json=JSON.parse(bytes.subarray(20,jsonEnd));
 assert.equal(json.skins[0].joints.length,42);
 assert.equal(json.materials.length,1);
 for(const mesh of json.meshes)for(const primitive of mesh.primitives)delete primitive.material;
 for(const field of ['extensionsRequired','extensionsUsed','images','textures','materials'])delete json[field];
 const header=Buffer.from(JSON.stringify(json));
 const paddedLength=(header.byteLength+3)&~3;
 const rebuilt=Buffer.alloc(20+paddedLength+bytes.length-jsonEnd,0x20);
 bytes.copy(rebuilt,0,0,20);rebuilt.writeUInt32LE(rebuilt.length,8);rebuilt.writeUInt32LE(paddedLength,12);
 header.copy(rebuilt,20);bytes.copy(rebuilt,20+paddedLength,jsonEnd);
 const gltf=await new GLTFLoader().parseAsync(rebuilt.buffer.slice(rebuilt.byteOffset,rebuilt.byteOffset+rebuilt.length),'');
 const map=new DataTexture(new Uint8Array([255,255,255,255]),1,1);
 gltf.scene.traverse(node=>{if(node.isSkinnedMesh)node.material.map=map;});
 return loadDayVisitorPrototype(gltf);
}

test('visitor assets keep human hands through running, cast, takeoff, landing and both ride views',async()=>{
 const asset=await readRigWithoutImageDecoding(),camera=new PerspectiveCamera(),actor=createDayVisitor(asset),hands=createDayVisitor(asset,{camera}),prop=createDayVisitorBroomView(camera);
 try{
  for(const [kind,options,clip] of [
   ['walk',{moving:true},'walk'],['run',{moving:true,running:true},'run'],['jump',{action:createAction('jump',10)},'jump'],
   ['cast',{action:createAction('element-fire',10)},'cast'],
   ['takeoff',{action:createAction('broom-takeoff',10)},'mount'],['flight',{broom:true},'broom'],
   ['swimming',{mode:'swim'},'swim'],['seated',{seated:true},'sit'],
  ]){
   actor.update(1/60,{time:10.15,...options});
   assert.equal(actor.activeClip,clip,kind);
   assert.ok(actor.getHandPosition('right').toArray().every(Number.isFinite),kind);
  }
  camera.position.set(4,7,-6);
  camera.rotation.set(.18,.87,0,'YXZ');
  const broom=actor.group.getObjectByName('skeleton-broom');
  for(let i=0;i<90;i++){
   const time=20+i/60;
   prop.update(true,time);
   actor.update(1/60,{time,broom:true});
   hands.update(1/60,{time,active:true,broom:true,handTargets:prop.getHandTargets(),gripAxis:prop.getGripAxis()});
  }
  for(const side of ['left','right']){
   const marker=broom.getObjectByName('broom-grip-'+side);
   const target=prop.root.getObjectByName('broom-grip-'+side);
   assert.ok(actor.getHandPosition(side).distanceTo(marker.getWorldPosition(new Vector3()))<.045,side+' third-person grip');
   assert.ok(hands.getHandPosition(side).distanceTo(target.getWorldPosition(new Vector3()))<.045,side+' first-person grip');
  }
  for(let i=0;i<35;i++)hands.update(1/60,{time:22+i/60,active:true});
  assert.equal(hands.group.visible,false);
  assert.equal(hands.group.getObjectByName('VisitorBody').visible,false);
 }finally{actor.dispose();hands.dispose();prop.dispose();}
});
