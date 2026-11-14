import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {auditMaterialContracts} from '../tools/audit-world-v1-material-contracts-j.mjs';
import {shareWorldMaterial} from '../src/world-v1/material-cache.js';

let evidence;
before(async()=>{evidence=await auditMaterialContracts();});
test('actual J paper lamps retain their own explicit base after either load order with the I bookshop',()=>{
 for(const order of evidence.orders){assert.equal(order.bookAndNewShopSeparated,true,'Different calibrated contracts aliased');assert.equal(order.newShopMaterialShared,true,'Identical J contracts should still share');for(const r of order.rows){assert.equal(r.textureChannels.length,0);assert.ok(Math.abs(r.actualNightIntensity-r.declaredBase*2.1)<1e-12,r.id+' calibration overwritten by another pack');}}
 for(const order of evidence.orders){assert.equal(order.contracts.length,24);for(const r of order.contracts){assert.ok(Math.abs(r.actualDayIntensity-r.declaredBase*.15)<1e-12,r.id+' '+r.name+' daytime contract');assert.ok(Math.abs(r.actualNightIntensity-r.declaredBase*2.1)<1e-12,r.id+' '+r.name+' nighttime contract');}}
});
test('actual hidden guidance pulses cannot change another slot or another room while each slot retains internal sharing',()=>{
 const r=evidence.slots;assert.equal(r.sameCarryAndGuidance,false);assert.equal(r.sameCarryAcrossRooms,false);assert.equal(r.sameMaterialWithinCarry,true);assert.ok(r.carryReferences>=2);assert.equal(r.sameCarryAndSource,false);assert.equal(r.slotClonesDisposedExactlyOnce,true);assert.equal(r.authoredSourceDisposed,false);
 for(const s of r.samples){assert.equal(s.carryIntensity,r.before);assert.equal(s.otherRoomIntensity,r.before);assert.equal(s.sourceIntensity,r.sourceBefore);assert.equal(s.guidanceVisible,false);assert.ok(s.guidanceIntensity>r.before);if(r.staticBefore!==undefined)assert.equal(s.staticIntensity,r.staticBefore);}
});
test('actual memory shell lights only the selected ITEM slot instead of the last item winning',()=>{const r=evidence.memory;assert.equal(r.independentItemMaterials,true);for(const s of r.samples)for(let i=0;i<3;i++)assert.ok(i===s.selected?s.intensities[i]>1.5:s.intensities[i]<1,'Only the selected memory shell should be bright');});
test('uncalibrated material sharing, sampler distinctions and existing photo/glass namespaces remain intact',()=>{
 const make=()=>{const m=new THREE.MeshStandardMaterial({color:'#abcdef',emissive:'#112233',emissiveIntensity:.5});m.name='legacy-shared';return m;},cache=new Map(),a=make();assert.equal(shareWorldMaterial(cache,a,'legacy-a'),shareWorldMaterial(cache,make(),'legacy-b'));
 const equivalent=make();assert.equal(shareWorldMaterial(cache,equivalent,'legacy-c',{lightingCalibration:{diffusers:{'a-different-name':.22}}}),a);
 for(const invalid of[-1,NaN,Infinity])assert.equal(shareWorldMaterial(cache,make(),'legacy-c',{lightingCalibration:{diffusers:{'legacy-shared':invalid}}}),a);
 assert.notEqual(shareWorldMaterial(cache,make(),'legacy-c',{lightingCalibration:{diffusers:{'legacy-shared':0}}}),a,'An explicit zero contract is distinct from uncalibrated');
 const glassA=make(),glassB=make();glassA.name=glassB.name='E2_glass';assert.notEqual(shareWorldMaterial(cache,glassA,'zone-a'),shareWorldMaterial(cache,glassB,'zone-b'));
 assert.notEqual(shareWorldMaterial(cache,make(),'user-photo-figure'),shareWorldMaterial(cache,make(),'user-photo-sofa'));
 const one=make(),two=make();one.map=new THREE.Texture();two.map=new THREE.Texture();one.map.wrapS=THREE.RepeatWrapping;two.map.wrapS=THREE.ClampToEdgeWrapping;assert.notEqual(shareWorldMaterial(cache,one,'legacy-a'),shareWorldMaterial(cache,two,'legacy-b'));
});
