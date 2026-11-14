import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createNightLighting,tuneNightMaterial} from '../src/world-v1/night-lighting.js';

test('window treatment reaches luminous values without turning glass or plants into lamps',()=>{
 const window=new THREE.MeshStandardMaterial({emissive:new THREE.Color(.405,.171,.045)});window.name='E2_LIGHT_window_glow';
 assert.equal(tuneNightMaterial(window).role,'lit-window');assert.equal(window.emissive.r,1);assert.equal(window.emissiveIntensity,1.1);
 for(const name of ['E2_glass','E2_stone','fern_02','WILD_magenta_spell']){
  const m=new THREE.MeshPhysicalMaterial({emissive:0x123456});m.name=name;const before=m.emissive.getHex();assert.equal(tuneNightMaterial(m),null);assert.equal(m.emissive.getHex(),before);
 }
});

test('bounded spill batch deduplicates, respects floors and culls other height layers',()=>{
 const scene=new THREE.Scene(),system=createNightLighting(scene,{maxSpills:2,viewRadius:20,surfaceAt:p=>({height:p.x===40?100:4})});
 assert.equal(system.register({id:'broken',game:[0,NaN,0]}),false);
 assert.equal(system.registerLamp({id:'normal',position:[0,7,0],ordinaryLamp:true}),true);
 assert.equal(system.registerLamp({id:'dome',position:[0,7,0]}),false);
 assert.equal(system.registerLamp({id:'wrong-floor',position:[40,7,0],ordinaryLamp:true}),false);
 system.registerLayout({featureMarkers:[{id:'one',kind:'ground-light-spill',game:[2,4.03,0],radius:3},{id:'one',kind:'ground-light-spill',game:[2,4.03,0],radius:3},{id:'sky',kind:'ground-light-spill',game:[0,100,0]},{id:'two',kind:'ground-light-spill',game:[3,4.03,0]}]});
 system.update(1,new THREE.Vector3(0,5,0));assert.equal(system.stats().sources,4);assert.equal(system.stats().visible,2);assert.equal(system.stats().realtimeLights,0);assert.equal(system.stats().drawCalls,1);
 const mesh=scene.children[0],matrix=new THREE.Matrix4();for(let i=0;i<mesh.count;i++){mesh.getMatrixAt(i,matrix);assert.ok(matrix.elements.every(Number.isFinite));assert.ok(matrix.elements[13]<5);}
 system.update(0,new THREE.Vector3(0,5,0));assert.equal(mesh.visible,false);assert.equal(system.stats().drawCalls,0);
 system.dispose();system.dispose();assert.equal(scene.children.length,0);
});
