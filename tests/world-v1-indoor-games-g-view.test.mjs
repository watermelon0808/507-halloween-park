import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {loadIndoorGamesGView} from '../src/world-v1/indoor-games-g-view.js';
globalThis.self=globalThis;globalThis.createImageBitmap=async()=>({width:512,height:512,close(){}});
const layout=JSON.parse(fs.readFileSync('assets/production/world-v1/interiors-g/layout.json'));
async function setup(){const packs=new Map(),scene=new THREE.Scene(),stage={scene,packs,async load(id){const file=layout.packs.find(p=>p.id===id).runtime,b=fs.readFileSync(file),pack=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');packs.set(id,pack);return pack;}};const view=await loadIndoorGamesGView({stage,world:{indoorGamesG:layout}});return{view,scene,packs};}
test('real G GLB prop templates produce finite world hands and local/remote held meshes',async()=>{
 const {view,scene}=await setup(),room=layout.rooms.find(r=>r.id==='main-street-books'),player={id:'me',position:{x:18,y:4.24,z:-110},yaw:1.35},heldProp={roomId:room.id,kind:'book',index:0,pickedAt:10},remote={id:'classmate',position:{x:22,y:4.24,z:-112},yaw:-.72,indoorGHeld:{roomId:room.id,kind:'book',index:2,pickedAt:9}};
 view.update(.016,10,{player,remotePlayers:[remote],indoorGamesG:{games:[{roomId:room.id,kind:'book',family:'delivery',phase:'carry',startedAt:8,heldProp,orientations:[],beat:.5}]}});scene.updateMatrixWorld(true);
 const own=view.getHandWorldTargets('me'),others=view.getHandWorldTargets('classmate');assert.ok(own.left.isVector3&&own.right.isVector3&&others.right.isVector3);for(const point of[own.left,own.right,others.left,others.right])assert.ok(point.toArray().every(Number.isFinite));
 const prop=scene.getObjectByName(view.getHeldProp().node),clone=scene.getObjectByName('G_REMOTE_HELD_classmate');assert.ok(prop?.visible&&clone?.visible);const box=new THREE.Box3().setFromObject(prop,true),remoteBox=new THREE.Box3().setFromObject(clone,true);assert.ok(box.distanceToPoint(own.left)<.15);assert.ok(box.distanceToPoint(own.right)<.15);assert.ok(remoteBox.distanceToPoint(others.left)<.15);assert.ok(remoteBox.distanceToPoint(others.right)<.15);
 const avatar=new THREE.Object3D();avatar.position.set(-3,2,5);avatar.rotation.set(.2,-1.7,.1);scene.add(avatar);avatar.updateMatrixWorld(true);for(const target of Object.values(own)){const local=avatar.worldToLocal(target.clone());assert.ok(avatar.localToWorld(local).distanceTo(target)<1e-10);}
 view.update(.016,11,{player,remotePlayers:[],indoorGamesG:{games:[]}});assert.equal(view.getHandWorldTargets('me'),null);assert.equal(view.getHandWorldTargets('classmate'),null);assert.equal(scene.getObjectByName('G_REMOTE_HELD_classmate'),undefined);view.dispose();
});
