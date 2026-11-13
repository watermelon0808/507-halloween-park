import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {loadNamedNPCArt} from '../src/world-v1/named-npc-art.js';

globalThis.self=globalThis;
globalThis.createImageBitmap=async blob=>{const bytes=Buffer.from(await blob.arrayBuffer());assert.equal(bytes.subarray(1,4).toString(),'PNG');return{width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),close(){}};};
const definitions=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/named-npc-placements.json',import.meta.url))).characters.map(def=>({...def,art:JSON.parse(fs.readFileSync(new URL('../assets/production/world-v1/named-npcs/'+def.id+'/layout.json',import.meta.url)))}));
const world={namedNPCs:{characters:definitions}};
const loader=new GLTFLoader(),packs=new Map(),loadCounts=new Map(),stageScene=new THREE.Scene();
const stage={async load(id){loadCounts.set(id,(loadCounts.get(id)??0)+1);if(!packs.has(id)){const def=definitions.find(d=>d.assetId===id),bytes=fs.readFileSync(new URL('../'+def.art.runtime,import.meta.url));packs.set(id,await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),''));}const pack=packs.get(id);stageScene.add(pack.scene);return pack;}};
const factory=await loadNamedNPCArt({stage,world});
const meshes=root=>{const a=[];root.traverse(n=>{if(n.isMesh)a.push(n);});return a;};
const bones=root=>meshes(root).find(m=>m.isSkinnedMesh)?.skeleton.bones??[];
const state=(id,overrides={})=>({id,characterId:id==='hagrid-creature'?'hagrid':id,isCreature:id==='hagrid-creature',position:{x:10,y:4,z:-20},yaw:.3,phase:'idle',clip:id==='hagrid-creature'?'creature_idle':'idle',clipAt:1000,opacity:1,epoch:1,interaction:null,...overrides});
const near=(a,b,epsilon=1e-5)=>assert.ok(a.distanceTo(b)<epsilon,`${a.toArray()} differs from ${b.toArray()}`);

test('preloads the three actual GLBs once, validates exact roots and never leaves a source template in the world',()=>{
  assert.equal(loadCounts.size,3);for(const count of loadCounts.values())assert.equal(count,1);assert.equal(stageScene.children.length,0);
  for(const pack of packs.values()){assert.equal(pack.scene.visible,false);assert.ok(pack.animations.length>=7);}
});
test('each hero and the original creature clone only their own skinned subtree with independent bones',()=>{
  for(const id of['noface','nyanko','hagrid','hagrid-creature']){
    const a=factory.createActor(state(id)),b=factory.createActor(state(id));
    assert.equal(a.group.visible,false);assert.notEqual(bones(a.root)[0],bones(b.root)[0]);assert.equal(a.group.children.length,1);
    if(id==='hagrid'){assert.equal(bones(a.root).length,21);assert.equal(a.root.getObjectByName('HAGRID_CREATURE_ROOT'),undefined);assert.equal(a.root.getObjectByName('PROP_HAGRID_FEED'),undefined);}
    if(id==='hagrid-creature'){assert.equal(bones(a.root).length,10);assert.equal(a.root.name,'HAGRID_CREATURE_ROOT');assert.equal(a.root.getObjectByName('HAGRID_RIG'),undefined);}
    a.dispose();b.dispose();
  }
});
test('No-Face absolute native offer animation moves a real hand, holds its palm, and matches a late-created actor',()=>{
  const a=factory.createActor(state('noface')),b=factory.createActor(state('noface'));
  a.update(.01,{time:1000,state:state('noface')});const rest=a.getHandPosition();
  const offer=state('noface',{clip:'offer',phase:'offer',clipAt:1000.01,holdAt:1.2,interaction:{step:'offer'}});
  a.update(.01,{time:1000.01,state:offer});a.update(.25,{time:1001.3,state:offer});const held=a.getHandPosition();assert.ok(rest.distanceTo(held)>.25);
  a.update(.1,{time:1010,state:offer});near(a.getHandPosition(),held);b.update(.1,{time:1010,state:offer});near(a.getHandPosition(),b.getHandPosition());
  const ticket=a.root.getObjectByName('PROP_NOFACE_TICKET');assert.ok(ticket?.visible);assert.equal(ticket.parent.name,'NOFACE_HAND_R_SOCKET');near(ticket.getWorldPosition(new THREE.Vector3()),held);
  assert.ok(Number.isFinite(a.getHandQuaternion().w));assert.ok(a.getHeadPosition().y>5.7);a.dispose();b.dispose();
});
test('native pose transitions blend rather than snapping to an already extended incoming action',()=>{
  const a=factory.createActor(state('noface'));a.update(.01,{time:1000,state:state('noface')});const before=a.getHandPosition();
  const offer=state('noface',{clip:'offer',phase:'offer',clipAt:999,holdAt:1.2});a.update(.01,{time:1000.01,state:offer});near(a.getHandPosition(),before,.003);
  a.update(.1,{time:1000.12,state:offer});const midway=a.getHandPosition();a.update(.2,{time:1000.3,state:offer});const after=a.getHandPosition();assert.ok(before.distanceTo(midway)>.02);assert.ok(midway.distanceTo(after)>.02);assert.ok(before.distanceTo(after)>.25);a.dispose();
});
test('ticket leaves the NPC hand at authoritative contact and does not reappear during cancellation recovery',()=>{
  const a=factory.createActor(state('noface')),offer=state('noface',{clip:'offer',phase:'offer',clipAt:999,holdAt:1.2});a.update(.1,{time:1000,state:offer});assert.equal(a.root.getObjectByName('PROP_NOFACE_TICKET').visible,true);
  const received={...offer,phase:'receive',holdAt:undefined,interaction:{step:'received'}};a.update(.1,{time:1000.1,state:received});assert.equal(a.root.getObjectByName('PROP_NOFACE_TICKET').visible,false);
  a.update(.1,{time:1000.3,state:{...received,phase:'recover',interaction:null}});assert.equal(a.root.getObjectByName('PROP_NOFACE_TICKET').visible,false);a.dispose();
});
test('Hagrid crouches and the independent cub moves its real mouth without cross-binding the other character',()=>{
  const h=factory.createActor(state('hagrid')),c=factory.createActor(state('hagrid-creature'));
  h.update(.1,{time:1000,state:state('hagrid')});c.update(.1,{time:1000,state:state('hagrid-creature')});const head=h.getHeadPosition(),mouth=c.getMouthPosition();
  const greet=state('hagrid',{phase:'care',clip:'interact',clipAt:1000.01});h.update(.01,{time:1000.01,state:greet});h.update(.2,{time:1001.51,state:greet});assert.ok(h.getHeadPosition().y<head.y-.4);near(c.getMouthPosition(),mouth);
  c.update(.1,{time:1001.6,state:state('hagrid-creature',{phase:'feed',clip:'creature_eat',clipAt:1000.6})});c.update(.2,{time:1001.9,state:state('hagrid-creature',{phase:'feed',clip:'creature_eat',clipAt:1000.6})});assert.ok(c.getMouthPosition().distanceTo(mouth)>.02);assert.equal(c.getHandPosition(),null);h.dispose();c.dispose();
});
test('private actor opacity preserves PBR textures, other actors, and shared source materials',()=>{
  const a=factory.createActor(state('nyanko')),b=factory.createActor(state('nyanko')),source=meshes(packs.get('npc-nyanko').scene.getObjectByName('NYANKO_CHARACTER_ROOT'))[0],ma=meshes(a.root)[0],mb=meshes(b.root)[0];
  assert.notEqual(ma.material,mb.material);assert.notEqual(ma.material,source.material);assert.equal(ma.geometry,source.geometry);assert.equal(ma.material.map,source.material.map);
  a.update(.1,{time:1000,state:state('nyanko',{opacity:.25})});b.update(.1,{time:1000,state:state('nyanko')});assert.equal(ma.material.opacity,.25);assert.equal(mb.material.opacity,1);assert.equal(source.material.opacity,1);assert.equal(ma.material.transparent,true);assert.equal(ma.material.depthWrite,false);
  a.update(.1,{time:1000.1,state:state('nyanko',{opacity:0})});assert.equal(a.group.visible,false);a.update(.1,{time:1000.2,state:state('nyanko')});assert.equal(ma.material.transparent,source.material.transparent);assert.equal(ma.material.depthWrite,source.material.depthWrite);a.dispose();b.dispose();
});
test('real authored ticket/treat/feed prop clones stay local and dispose only their private materials',()=>{
  let geometryDisposed=0,textureDisposed=0;
  for(const [id,kind]of[['noface','ticket'],['nyanko','treat'],['hagrid','feed']]){
    const p=factory.cloneProp(id,kind);assert.ok(p?.isObject3D);assert.equal(p.position.length(),0);assert.ok(meshes(p).length>0);
    for(const mesh of meshes(p)){mesh.geometry.addEventListener('dispose',()=>geometryDisposed++);mesh.material.map?.addEventListener('dispose',()=>textureDisposed++);}
    const materials=new Set(meshes(p).flatMap(m=>[m.material].flat()));let freed=0;for(const material of materials)material.addEventListener('dispose',()=>freed++);p.dispose();p.dispose();assert.equal(freed,materials.size);
  }
  assert.equal(geometryDisposed,0);assert.equal(textureDisposed,0);assert.equal(factory.cloneProp('noface','unknown'),null);
});
test('disposing an actor releases its rig/materials while another actor can continue its own native animation',()=>{
  const a=factory.createActor(state('hagrid')),b=factory.createActor(state('hagrid'));let geometryDisposed=0;
  for(const mesh of meshes(a.root))mesh.geometry.addEventListener('dispose',()=>geometryDisposed++);
  const privateMaterials=new Set(meshes(a.root).flatMap(m=>[m.material].flat()));let freed=0;for(const material of privateMaterials)material.addEventListener('dispose',()=>freed++);
  a.dispose();a.dispose();assert.equal(freed,privateMaterials.size);assert.equal(geometryDisposed,0);
  b.update(.1,{time:1002,state:state('hagrid',{clip:'walk',phase:'wander'})});assert.ok(b.getHandPosition().toArray().every(Number.isFinite));assert.equal(a.getHandPosition(),null);b.dispose();
});
test('invalid pose/time input cannot create NaN transforms or rewind a live native animation',()=>{
  const a=factory.createActor(state('nyanko'));a.update(.1,{time:1002,state:state('nyanko')});const position=a.group.position.clone(),head=a.getHeadPosition();a.update(.1,{time:NaN,state:state('nyanko')});a.update(.1,{time:1000,state:state('nyanko',{position:{x:0,y:0,z:0}})});near(a.group.position,position);near(a.getHeadPosition(),head);
  a.update(.1,{time:1003,state:state('nyanko',{position:{x:NaN,y:0,z:0},yaw:Infinity})});assert.ok(a.group.matrixWorld.elements.every(Number.isFinite));a.dispose();
});
test('factory cleanup owns every live clone but keeps the stage asset cache reusable',()=>{
  const actor=factory.createActor(state('noface')),p=factory.cloneProp('hagrid','feed');stageScene.add(actor.group,p);factory.dispose();assert.equal(stageScene.children.length,0);assert.throws(()=>factory.createActor(state('noface')),/disposed/);assert.throws(()=>factory.cloneProp('noface','ticket'),/disposed/);assert.ok(packs.get('npc-hagrid').scene.getObjectByName('HAGRID_CHARACTER_ROOT'));
});
