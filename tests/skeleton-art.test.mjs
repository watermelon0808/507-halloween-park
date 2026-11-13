import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createSkeleton, createFirstPersonHands } from '../src/avatar.js';
import { registerSkeletonArt, installSkeletonArt, disposeSkeletonArt, updateSkeletonHands } from '../src/skeleton-art.js';
async function model(path='../assets/park/skeleton-soldier.glb'){
 const bytes=await readFile(new URL(path,import.meta.url)),length=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+length)),original=structuredClone(json);
 json.images=[];json.textures=[];for(const m of json.materials){delete m.normalTexture;delete m.occlusionTexture;delete m.emissiveTexture;delete m.pbrMetallicRoughness.baseColorTexture;delete m.pbrMetallicRoughness.metallicRoughnessTexture;}
 json.buffers[0].uri=`data:application/octet-stream;base64,${bytes.subarray(28+length).toString('base64')}`;globalThis.ProgressEvent??=class{constructor(type,values){Object.assign(this,{type},values);}};
 return{asset:await new GLTFLoader().parseAsync(JSON.stringify(json),''),original};
}
function parts(group,firstPerson=false){
 const find=name=>group.getObjectByName('skeleton-'+name),arm=side=>({upper:find(side+'-upper-arm'),lower:find(side+'-forearm')}),leg=side=>({upper:find(side+'-thigh'),lower:find(side+'-shin')});
 const head=find('head');return{group,body:firstPerson?null:find('body'),head,eyes:head?.children.filter(n=>n.isMesh).at(-1),leftArm:arm('left'),rightArm:arm('right'),leftLeg:firstPerson?null:leg('left'),rightLeg:firstPerson?null:leg('right')};
}
function meshes(root){const found=[];root.traverse(n=>{if(n.isMesh)found.push(n);});return found;}
function visible(node){while(node){if(!node.visible)return false;node=node.parent;}return true;}
test('skeleton has actual deep orbital cavities, all rigid PBR segments and a compact embedded texture pack',async()=>{
 const{asset,original}=await model();assert.equal(asset.scene.children.length,7);assert.equal(original.materials.length,5);assert.equal(original.images.length,3);
 assert.equal(original.materials.filter(m=>m.pbrMetallicRoughness.baseColorTexture&&m.normalTexture&&m.pbrMetallicRoughness.metallicRoughnessTexture).length,4);
 for(const node of meshes(asset.scene))assert.ok(node.geometry.attributes.uv&&node.geometry.attributes.normal&&node.geometry.attributes.position.array.every(Number.isFinite));
 asset.scene.updateMatrixWorld(true);const head=asset.scene.getObjectByName('skeleton-head'),direction=new THREE.Vector3(0,0,1);
 const hit=(x,y)=>new THREE.Raycaster(new THREE.Vector3(x,y,-1),direction,0,2).intersectObject(head,true)[0].point.z;
 const forehead=hit(0,.15),orbital=hit(.074,.047);assert.ok(orbital>forehead+.04,`actual cavity ${orbital} must be recessed behind forehead ${forehead}`);
 const hand=asset.scene.getObjectByName('skeleton-forearm');const p=meshes(hand).flatMap(n=>Array.from(n.geometry.attributes.position.array));assert.ok(p.length>3000,'five separately modelled fingers have real phalanges/joints');
 const prior=await model('../assets/production/skeleton-v1/skeleton-before-grip.glb');
 for(const key of['body','head','eyes','upper-arm','thigh','shin']){
  const current=meshes(asset.scene.getObjectByName('skeleton-'+key)),before=meshes(prior.asset.scene.getObjectByName('skeleton-'+key));
  assert.equal(current.length,before.length);for(let i=0;i<current.length;i++)for(const field of['position','uv'])assert.deepEqual(current[i].geometry.attributes[field].array,before[i].geometry.attributes[field].array,'Grip refinement preserves the existing '+key+' '+field);
 }
});
test('registration upgrades existing and new avatars while preserving every pivot/socket and grounded height',async()=>{
 const a=createSkeleton({accent:0x77aadd}),pa=parts(a.group),sockets=[a.group.getObjectByName('skeleton-left-hand-socket'),a.group.getObjectByName('skeleton-right-hand-socket')];
 a.update(.1,{moving:true,time:4});a.group.updateMatrixWorld(true);const before=sockets.map(n=>n.getWorldPosition(new THREE.Vector3()).toArray()),undo=registerSkeletonArt(pa,{accent:0x77aadd});
 const{asset}=await model();installSkeletonArt(asset);a.group.updateMatrixWorld(true);
 assert.equal(a.group.userData.artAuthoring,'Blender');assert.deepEqual(sockets.map(n=>n.getWorldPosition(new THREE.Vector3()).toArray()),before);
 const b=createSkeleton({accent:0xee7755}),ub=registerSkeletonArt(parts(b.group),{accent:0xee7755});assert.equal(b.group.userData.artAuthoring,'Blender');
 const ma=meshes(pa.body.getObjectByName('authored-skeleton-body')),mb=meshes(b.group.getObjectByName('authored-skeleton-body'));
 assert.equal(ma[0].geometry,mb[0].geometry);assert.equal(ma[0].material,mb[0].material);assert.notEqual(ma.find(n=>n.material.name==='Skeleton_Oxblood_Leather_Enamel').material,mb.find(n=>n.material.name==='Skeleton_Oxblood_Leather_Enamel').material);
 b.group.updateMatrixWorld(true);const bounds=new THREE.Box3();for(const mesh of meshes(b.group))if(visible(mesh))bounds.expandByObject(mesh);
 assert.ok(Math.abs(bounds.min.y)<.015);assert.ok(bounds.max.y>1.9&&bounds.max.y<2.05);
 for(const options of[{moving:true},{running:true,moving:true},{seated:true},{wave:true},{broom:true,flightMoving:true},{mode:'dive',moving:true}]){a.update(.1,{...options,time:12});a.group.updateMatrixWorld(true);a.group.traverse(n=>assert.ok(n.matrixWorld.elements.every(Number.isFinite),n.name));assert.ok(sockets.every(n=>n.parent));}
 undo();ub();a.dispose();b.dispose();disposeSkeletonArt();
});
test('first-person rigid arms keep palm sockets, and removing one avatar never disposes shared resources',async()=>{
 const a=createSkeleton(),ua=registerSkeletonArt(parts(a.group)),camera=new THREE.PerspectiveCamera(),fp=createFirstPersonHands(camera),pf=parts(fp.group,true),uf=registerSkeletonArt(pf,{firstPerson:true});
 const{asset}=await model(),geometries=new Set(meshes(asset.scene).map(n=>n.geometry));let released=0;geometries.forEach(g=>g.addEventListener('dispose',()=>released++));installSkeletonArt(asset);
 assert.equal(fp.group.getObjectByName('authored-skeleton-body'),undefined);assert.ok(pf.leftArm.lower.getObjectByName('authored-skeleton-forearm'));
 const socket=fp.group.getObjectByName('skeleton-right-hand-socket'),position=socket.position.toArray();fp.update(.1,{active:true,broom:true,time:4});camera.updateMatrixWorld(true);assert.deepEqual(socket.position.toArray(),position);
 ua();a.dispose();assert.equal(released,0);assert.equal(fp.group.userData.artAuthoring,'Blender');uf();fp.dispose();disposeSkeletonArt();disposeSkeletonArt();assert.equal(released,geometries.size);
});

test('independent Grip morph closes fingers around a handle without moving the palm or changing shared peers',async()=>{
 const a=createSkeleton(),b=createSkeleton(),camera=new THREE.PerspectiveCamera(),fp=createFirstPersonHands(camera);
 const ua=registerSkeletonArt(parts(a.group)),ub=registerSkeletonArt(parts(b.group)),uf=registerSkeletonArt(parts(fp.group,true),{firstPerson:true});
 updateSkeletonHands(a.group,{grip:{left:1,right:0}});const{asset}=await model();installSkeletonArt(asset);
 const hand=(group,side)=>meshes(group.getObjectByName('skeleton-'+side+'-forearm').getObjectByName('authored-skeleton-forearm'))[0];
 const left=hand(a.group,'left'),right=hand(a.group,'right'),peer=hand(b.group,'left'),first=hand(fp.group,'right');
 assert.equal(left.geometry,peer.geometry);assert.equal(first.geometry,left.geometry);
 assert.notEqual(left.morphTargetInfluences,peer.morphTargetInfluences);assert.notEqual(first.morphTargetInfluences,right.morphTargetInfluences);
 const index=left.morphTargetDictionary.Grip;assert.equal(left.morphTargetInfluences[index],1);assert.equal(right.morphTargetInfluences[index],0);assert.equal(peer.morphTargetInfluences[index],0);
 const sockets=['left','right'].map(side=>a.group.getObjectByName('skeleton-'+side+'-hand-socket'));a.group.updateMatrixWorld(true);const before=sockets.map(n=>n.getWorldPosition(new THREE.Vector3()).toArray());
 const minY=mesh=>{let y=Infinity;const v=new THREE.Vector3();for(let i=0;i<mesh.geometry.attributes.position.count;i++){mesh.getVertexPosition(i,v);y=Math.min(y,v.y);}return y;};
 const open=minY(right),closed=minY(left);assert.ok(open<-.395&&closed>open+.045,'fingertips curl back into the grip instead of translating the entire hand');
 updateSkeletonHands(a.group,{grip:1});updateSkeletonHands(fp.group,{grip:.5});assert.equal(right.morphTargetInfluences[index],1);assert.equal(first.morphTargetInfluences[index],.5);assert.equal(peer.morphTargetInfluences[index],0);
 a.group.updateMatrixWorld(true);assert.deepEqual(sockets.map(n=>n.getWorldPosition(new THREE.Vector3()).toArray()),before);
 updateSkeletonHands(a.group,{grip:{left:NaN,right:9}});assert.equal(left.morphTargetInfluences[index],0);assert.equal(right.morphTargetInfluences[index],1);
 ua();a.dispose();assert.equal(peer.morphTargetInfluences[index],0);ub();b.dispose();uf();fp.dispose();disposeSkeletonArt();
});
