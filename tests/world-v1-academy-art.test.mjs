import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {loadAcademyAdventureView} from '../src/world-v1/academy-adventure-view.js';
import {createAcademyAdventure,publicAcademyAdventure} from '../src/world-v1/academy-adventure.js';

test('actual academy GLB view keeps templates private and uses only local clips and authored warning geometry',async()=>{
 globalThis.self=globalThis;globalThis.createImageBitmap=async()=>({width:512,height:512,close(){}});
 const layout=JSON.parse(fs.readFileSync(new URL('../assets/production/world-v1/academy-adventure-f/layout.json',import.meta.url))),bytes=fs.readFileSync(layout.runtime),gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 const stage={scene:new THREE.Scene(),packs:new Map([['adventure-academy',gltf]])},world={'adventure-academy':layout},view=await loadAcademyAdventureView({stage,world});
 const worldData=JSON.parse(fs.readFileSync('assets/world-v1/world.json')),components=[...['common','sky','ocean','underground','forest','academy','ancient','anime'].map(id=>JSON.parse(fs.readFileSync('assets/production/world-v1/regions/'+id+'/layout.json'))),worldData.practicals,worldData.corrections,worldData.seasonal,...(worldData.park?.components??[]).map(id=>worldData[id]),...(worldData.life?.components??[]).map(id=>worldData[id])].filter(Boolean),environment={colliders:components.flatMap(c=>c.colliders??[]),walkSurfaces:components.flatMap(c=>c.walkSurfaces??[])};
 const state=createAcademyAdventure(0,{environment});assert.equal(state.layout.available,true);const snapshot=publicAcademyAdventure(state,0),player={position:{x:-130,y:10.045,z:-684}};
 view.update(.05,0,{challenge:snapshot,player});assert.equal(view.group.visible,true);assert.notEqual(view.group,gltf.scene);assert.equal(view.warning.visible,false);
 const rest=view.group.getObjectByName('ACADEMY_GUARDIAN_ARM_R').quaternion.clone();snapshot.stage=3;snapshot.guardian.phase='windup';snapshot.telegraph={position:{x:-128,y:10.045,z:-700},radius:1.75,warningAt:0,impactAt:1.4};
 view.update(.05,.1,{challenge:snapshot,player});view.update(.05,.9,{challenge:snapshot,player});assert.ok(rest.angleTo(view.group.getObjectByName('ACADEMY_GUARDIAN_ARM_R').quaternion)>.5);assert.equal(view.warning.visible,true);assert.equal(view.warning.position.x,-128);
 assert.ok(gltf.scene.getObjectByName('ACADEMY_GUARDIAN_ARM_R').quaternion.angleTo(new THREE.Quaternion())<1e-4);const sourceMesh=gltf.scene.getObjectByProperty('isMesh',true),copy=view.group.getObjectByName(sourceMesh.name);assert.equal(copy.geometry,sourceMesh.geometry);assert.notEqual(copy.material,sourceMesh.material);
 view.dispose();assert.equal(stage.scene.children.length,0);assert.ok(sourceMesh.geometry.attributes.position.count>0);
});
