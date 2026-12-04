import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createSpiritSystem} from '../src/world-v1/spirit-system.js';
import {sampleCatchableGhost,GHOST_BODY_HEIGHT} from '../src/world-v1/ghost-capture.js';
import {GHOST_TAIL_MORPHS,updateGhostTailMorph,transformAuthoredMorphs,prepareInstancedGhostMorph,makeRefinedGhostMaterial} from '../src/world-v1/ghost-tail-morph-k.js';
const folder='assets/production/world-v1/ghost-refinement-k/pearl-04',layout=JSON.parse(fs.readFileSync(folder+'/layout.json'));
const zero={x:0,y:0,z:0},pose=(speed=0,ax=0)=>({velocity:{x:0,y:0,z:-speed},acceleration:{x:ax,y:0,z:0},breath:.5});

test('airborne capture centers the actual ghost mesh on the shared hit position, reels it in and preserves the guide',async()=>{
 const scene=new THREE.Scene(),spirits=createSpiritSystem(scene),camera=new THREE.Vector3(0,5,5);
 spirits.install(await load(layout.runtime),layout);spirits.installAmbient(await load(layout.guide.runtime),layout.guide);
 spirits.setGuideTarget({x:6,y:4,z:3});
 const ghost={id:'park-ghost-1',kind:'ghost',seed:12,position:{x:0,y:4,z:0},spawnAt:50,expiresAt:110};
 spirits.update(54,1,camera,null,[ghost]);
 assert.equal(spirits.hunt.visible(ghost.id),true);assert.equal(spirits.stats().guideVisible,true);
 const template=layout.templates[ghost.seed%layout.templates.length];
 const mesh=scene.getObjectByName('SPIRITS_'+template.id+'_'+template.bodyNode);
 assert.equal(mesh.count,1);
 const matrix=new THREE.Matrix4();mesh.getMatrixAt(0,matrix);
 const visualCenter=new THREE.Vector3(0,.60*template.height,0).applyMatrix4(matrix);
 const {center}=sampleCatchableGhost(ghost,54);
 assert.ok(visualCenter.distanceTo(center)<.00001);
 const event={ghost,startAt:54,target:center,palm:{x:0,y:5.35,z:3}};
 spirits.hunt.capture(event);spirits.update(54.4,1,camera,null,[ghost]);mesh.getMatrixAt(0,matrix);
 assert.equal(spirits.hunt.visible(ghost.id),false);assert.equal(mesh.count,1);
 assert.ok(scene.getObjectByName('Spirit capture ring')?.visible);
 assert.ok(new THREE.Vector3().setFromMatrixScale(matrix).x<GHOST_BODY_HEIGHT/template.height);
 spirits.update(55,1,camera,null,[]);assert.equal(mesh.count,0);
 assert.equal(scene.getObjectByName('Spirit capture ring'),undefined);assert.equal(spirits.stats().guideVisible,true);
 spirits.dispose();
});
async function load(file){const bytes=fs.readFileSync(file);return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');}

test('actual K export keeps each independent native target bounded and every head vertex fixed',async()=>{
 const packs=[await load(layout.runtime),await load(layout.guide.runtime)];
 for(const [gltf,defs]of[[packs[0],layout.templates],[packs[1],[layout.guide.template]]]){
  gltf.scene.updateMatrixWorld(true);
  for(const def of defs){const body=gltf.scene.getObjectByName(def.bodyNode),face=gltf.scene.getObjectByName(def.faceNode),position=body.geometry.attributes.position;
   assert.ok(body.material.isMeshBasicMaterial&&face.material.isMeshBasicMaterial);assert.deepEqual(Object.keys(body.morphTargetDictionary),GHOST_TAIL_MORPHS);assert.ok(body.morphTargetInfluences.every(w=>w===0));assert.ok(Math.abs(body.material.opacity-.46)<1e-6);assert.equal(body.geometry.attributes.color.itemSize,4);
   const thresholds=[1.85,.85,.85,.50,.08].map(v=>v*def.height/2.55),linear=new THREE.Matrix3().setFromMatrix4(body.matrixWorld);let heads=0;
   for(let i=0;i<position.count;i++){const base=new THREE.Vector3().fromBufferAttribute(position,i).applyMatrix4(body.matrixWorld);for(let target=0;target<5;target++){const delta=new THREE.Vector3().fromBufferAttribute(body.geometry.morphAttributes.position[target],i).applyMatrix3(linear);assert.ok(delta.length()<=thresholds[target]);if(base.y>=def.fixedHeadStartY){assert.equal(delta.length(),0);heads++;}}}assert.ok(heads>1000);
  }
 }
});

test('speed tail response uses seconds and agrees at 30, 60 and 120 fps',()=>{
 const final=[];for(const fps of[30,60,120]){const state={};updateGhostTailMorph(state,pose(0),zero,0);for(let f=1;f<=fps;f++)updateGhostTailMorph(state,pose(23),zero,f/fps);final.push(state.weights.RushTail);assert.ok(state.weights.RushTail>.7&&state.weights.RushTail<.88);}assert.ok(Math.max(...final)-Math.min(...final)<1e-9);
});

test('a reversing turn retains lag while left and right targets remain mutually exclusive',()=>{
 const state={};updateGhostTailMorph(state,pose(),zero,0);for(let i=1;i<90;i++){const value=updateGhostTailMorph(state,pose(15,i<45?30:-30),zero,i/60,{yaw:0});assert.equal(value.TurnLeft*value.TurnRight,0);assert.ok(value.TurnLeft<=.45&&value.TurnRight<=.45);if(i===44)assert.ok(value.TurnLeft>0);}assert.ok(state.weights.TurnRight>0);
});

test('deceleration curls the authored tail and settles without changing the actor scale',()=>{
 const state={};updateGhostTailMorph(state,pose(20),zero,0);let maxBrake=0;for(let f=1;f<=150;f++){const p=f<=12?{velocity:{x:0,y:0,z:-12},acceleration:{x:0,y:0,z:40},breath:.5}:pose();const result=updateGhostTailMorph(state,p,zero,f/60);maxBrake=Math.max(maxBrake,result.BrakeBounce);assert.ok(Object.values(result).every(Number.isFinite));}assert.ok(maxBrake>.3);assert.ok(state.weights.BrakeBounce<.001);assert.ok(state.weights.RushTail<.001);
});

test('guide finite differences use metres per second and reduced motion freezes decorative weights',()=>{
 const state={};updateGhostTailMorph(state,{},zero,0);for(let f=1;f<=60;f++)updateGhostTailMorph(state,{}, {x:f/3,y:0,z:0},f/60);assert.ok(state.weights.RushTail>.7);const previous={...state.weights};updateGhostTailMorph(state,{}, {x:40,y:0,z:0},2,{reducedMotion:true});assert.deepEqual(state.weights,previous);assert.equal(state.position.x,40);
});

test('relative morph vectors inherit linear transforms exactly once, without translation',()=>{
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([1,2,3],3));geometry.morphTargetsRelative=true;geometry.morphAttributes.position=[new THREE.Float32BufferAttribute([0,1,0],3)];geometry.morphAttributes.normal=[new THREE.Float32BufferAttribute([0,1,0],3)];
 const matrix=new THREE.Matrix4().makeRotationX(-Math.PI/2);matrix.setPosition(100,200,300);geometry.applyMatrix4(matrix);transformAuthoredMorphs(geometry,matrix);const actual=new THREE.Vector3().fromBufferAttribute(geometry.morphAttributes.position[0],0);assert.ok(actual.distanceTo(new THREE.Vector3(0,0,-1))<1e-6);
});

test('native instanced morph allocation reserves all 64 rows before hiding unused instances',()=>{
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0],3));geometry.morphTargetsRelative=true;geometry.morphAttributes.position=GHOST_TAIL_MORPHS.map(()=>new THREE.Float32BufferAttribute([0,0,0],3));const material=new THREE.MeshBasicMaterial(),mesh=new THREE.InstancedMesh(geometry,material,64),dictionary={TurnRight:0,RushTail:1,BrakeBounce:2,BreathAndHands:3,TurnLeft:4},binding=prepareInstancedGhostMorph(mesh,{morphTargetDictionary:dictionary});mesh.count=0;binding.morphObject.morphTargetInfluences=[.1,.2,.3,.4,.5];mesh.setMorphAt(63,binding.morphObject);assert.equal(mesh.morphTexture.image.height,64);assert.equal(binding.morphNames.RushTail,1);assert.ok(Math.abs(mesh.morphTexture.image.data[63*6+2]-.2)<1e-6);assert.equal(mesh.morphTexture.image.data.byteLength,1536);
});

test('both actual install paths retain low-alpha unlit volumes and leave the 100 NPC parade separate',async()=>{
 const scene=new THREE.Scene(),system=createSpiritSystem(scene);system.install(await load(layout.runtime),layout);system.installAmbient(await load(layout.guide.runtime),layout.guide);const anchors=new THREE.Group(),animations=[];for(let i=0;i<8;i++){const n=new THREE.Object3D();n.name='K_TEST_GHOST_'+i;anchors.add(n);animations.push({type:'ghost',node:n.name});}system.registerAmbient(anchors,{animations});const camera=new THREE.Vector3(0,5,0);system.update(30,1,camera,{id:'isolated-fallback',startAt:0,seed:31});const stats=system.stats();assert.equal(stats.refinedWhiteTemplates,9);assert.equal(stats.nativeMorphParts,9);assert.equal(stats.drawBatches,18);assert.ok(stats.ambientVisible>0&&stats.paradeVisible>0);scene.traverse(mesh=>{if(!mesh.isInstancedMesh)return;assert.ok(mesh.material.isMeshBasicMaterial&&mesh.material.transparent);assert.equal(mesh.material.depthWrite,false);assert.equal(mesh.material.alphaHash,false);assert.equal(mesh.material.side,THREE.FrontSide);assert.equal(mesh.material.opacity,mesh.name.endsWith('_EYES')?.70:.30);});system.update(30.1,1,camera,{id:'actual-cast',startAt:0,castIds:Array.from({length:100},(_,i)=>'npc-'+i)});assert.equal(system.stats().paradeVisible,0);system.dispose();
});

test('point-lit PBR impostors are rejected and source dark features receive no emissive lamp',()=>{
 assert.throws(()=>makeRefinedGhostMaterial(new THREE.MeshStandardMaterial()),/KHR_materials_unlit/);const source=new THREE.MeshBasicMaterial({opacity:.46}),body=makeRefinedGhostMaterial(source),face=makeRefinedGhostMaterial(new THREE.MeshBasicMaterial({color:0x080a10,opacity:.82}),{face:true});assert.equal(body.opacity,.30);assert.equal(face.opacity,.70);assert.equal(body.emissive,undefined);assert.equal(body.toneMapped,false);
});

test('runtime05 softens volume edges and lowers opacity while preserving authored materials and five native morphs',()=>{
 const source=new THREE.MeshBasicMaterial({opacity:.46,color:0xb8c0ce}),faceSource=new THREE.MeshBasicMaterial({opacity:.82,color:0x080a10}),body=makeRefinedGhostMaterial(source),face=makeRefinedGhostMaterial(faceSource,{face:true});assert.equal(source.opacity,.46);assert.equal(faceSource.opacity,.82);assert.notEqual(body,source);assert.ok(body.color.equals(source.color));assert.ok(face.color.equals(faceSource.color));assert.equal(makeRefinedGhostMaterial(new THREE.MeshBasicMaterial({opacity:.15})).opacity,.15);
 const shader={uniforms:{},vertexShader:THREE.ShaderLib.basic.vertexShader,fragmentShader:THREE.ShaderLib.basic.fragmentShader};body.onBeforeCompile(shader);assert.ok(shader.fragmentShader.includes('pow(kFacing,0.60)'));assert.ok(shader.vertexShader.includes('getMorph(gl_VertexID,i,1)'));assert.equal(body.customProgramCacheKey(),'ghost-k-native-unlit-soft-volume-v2');const frontAlpha=.30,quarterFacingAlpha=frontAlpha*Math.pow(.25,.60),oldQuarter=.46*Math.pow(.25,.38);assert.ok(quarterFacingAlpha>0&&quarterFacingAlpha<oldQuarter*.55);assert.equal(Math.pow(0,.60),0);assert.equal(GHOST_TAIL_MORPHS.length,5);
});
