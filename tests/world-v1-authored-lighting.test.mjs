import test from 'node:test';import assert from 'node:assert/strict';import * as THREE from 'three';
import {calibratedAuthoredMarker,calibrateAuthoredDiffuser} from '../src/world-v1/authored-lighting.js';
import {calibratedEmission} from '../src/world-v1/render-stability.js';
test('explicit shop calibration preserves authored lamp geometry/powers and leaves other layouts unchanged',()=>{
 const source={id:'lamp',game:[1,2,3],candela:92,dayCandela:65,range:12,color:'#f0d1a3',mode:'shared'},before=structuredClone(source);
 assert.equal(calibratedAuthoredMarker(source),source);const runtime=calibratedAuthoredMarker(source,{candelaScale:.4,dayCandelaScale:.4});
 assert.equal(runtime.candela,36.800000000000004);assert.equal(runtime.dayCandela,26);assert.equal(runtime.game,source.game);assert.equal(runtime.range,12);assert.deepEqual(source,before);
});
test('only named physical diffusers are calibrated; their colour ratio survives repeated shared-material references',()=>{
 const material=new THREE.MeshStandardMaterial({emissive:new THREE.Color(.95,.72,.4),emissiveIntensity:3});material.name='BOOKS_BULB';
 const policy={diffusers:{BOOKS_BULB:.75}};const first=calibrateAuthoredDiffuser(material,policy),colour=material.emissive.clone();
 assert.equal(first.baseEmission,.75);assert.ok(calibratedEmission(first.baseEmission,1,true)<2);assert.ok(Math.abs(material.emissive.g/material.emissive.r-.72/.95)<1e-12);
 calibrateAuthoredDiffuser(material,policy);assert.ok(material.emissive.equals(colour));
 material.name='spell-fire';material.emissiveIntensity=8;assert.equal(calibrateAuthoredDiffuser(material,policy),null);assert.equal(material.emissiveIntensity,8);
});
