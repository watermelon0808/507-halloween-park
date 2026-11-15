import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import * as THREE from 'three';
import {WebGLProperties} from 'three/src/renderers/webgl/WebGLProperties.js';

const source=await fs.readFile(new URL('../dev/k3-night-fireworks-profile.cjs',import.meta.url),'utf8'),start=source.indexOf('   function collectFinalProgramMaterialMapping('),end=source.indexOf('   // K3-PROGRAM-MATERIAL-MAPPING-END',start);
assert.ok(start>0&&end>start);const functionSource=source.slice(start,end).trim(),collect=vm.runInNewContext('('+functionSource+')',{Map,Set,performance});
const guard={profilerDisabled:true,running:false,phase:'post-measurement'};

test('actual WebGLProperties Maps map night programs to shared materials and final mesh features without GL work',()=>{
 const p1={id:1,cacheKey:'day-key',type:'MeshStandardMaterial',name:'day',usedTimes:1},p2={id:2,cacheKey:'night-key',type:'MeshStandardMaterial',name:'night',usedTimes:2},p3={id:3,cacheKey:'off-scene-fireworks',usedTimes:1};
 for(const p of[p1,p2,p3])Object.defineProperty(p,'program',{get(){assert.fail('The mapping must not inspect WebGL handles');}});
 const material=new THREE.MeshStandardMaterial({transparent:true,opacity:.75}),uncached=new THREE.MeshBasicMaterial(),scene=new THREE.Scene(),hidden=new THREE.Group();hidden.visible=false;material.name='shared-cloth';material.defines={FEATURE:1,FLAG:true};scene.add(hidden);
 const geometry=new THREE.PlaneGeometry();geometry.morphAttributes.position=[geometry.attributes.position.clone()];
 const instance=new THREE.InstancedMesh(geometry,material,1);instance.name='night-instances';instance.setColorAt(0,new THREE.Color('white'));instance.morphTexture=new THREE.DataTexture(new Float32Array(4),1,1);hidden.add(instance);
 const skinned=new THREE.SkinnedMesh(geometry,material);skinned.name='skin-sharing-material';scene.add(skinned,new THREE.Mesh(new THREE.PlaneGeometry(),uncached));
 const properties=WebGLProperties(),cached=properties.get(material),programs=new Map([['day-key',p1],['night-key',p2]]);Object.assign(cached,{programs,currentProgram:p2,instancing:true,instancingColor:true,instancingMorph:true,skinning:false});
 const renderer={info:{programs:[p1,p2,p3]},properties,toneMapping:4,outputColorSpace:'srgb',shadowMap:{enabled:true},getContext(){assert.fail('No GL context queries');},compileAsync(){assert.fail('No compile');},render(){assert.fail('No render');}};
 const result=collect(renderer,[scene,scene],[{id:1,phase:'day-baseline',firstObservedAt:1},{id:2,phase:'night-first-no-fireworks',firstObservedAt:2},{id:3,phase:'fireworks-alone',firstObservedAt:3}],guard);
 assert.deepEqual(Array.from(result.targetProgramIds),[2,3]);assert.deepEqual(Array.from(result.unmappedTargetProgramIds),[3]);assert.equal(result.programs.length,3);assert.equal(result.programs[1].cacheKey,'night-key');assert.equal(result.materials.length,1);assert.equal(result.materials[0].cachedProgramEntries.length,2);assert.equal(result.materials[0].currentProgramId,2);assert.equal(result.materials[0].lastCachedParameters.instancingMorph,true);assert.equal(result.materials[0].defines.FEATURE,1);
 assert.equal(result.meshes.length,2,'Shared material users remain explicit candidate links, with no duplicate traversal rows');const row=result.meshes.find(m=>m.name===instance.name);assert.equal(row.isInstancedMesh,true);assert.equal(row.instanceColor.present,true);assert.equal(row.morphTexture.present,true);assert.equal(row.morphTexture.width,1);assert.equal(row.morphAttributes.position,1);assert.equal(row.effectiveVisible,false);assert.equal(result.meshes.find(m=>m.name===skinned.name).isSkinnedMesh,true);
 assert.equal(properties.has(uncached),false,'Read-only inspection must not allocate a cache record for an unseen material');assert.equal(cached.programs,programs);assert.equal(cached.currentProgram,p2);assert.equal(programs.size,2);assert.equal(material.opacity,.75);assert.equal(result.glCallsPerformed,0);assert.equal(result.runtimeMutationsPerformed,false);
 geometry.dispose();material.dispose();uncached.dispose();instance.morphTexture.dispose();
});

test('mapping rejects active sampling/profiling and any phase other than the final collection',()=>{
 const renderer={get info(){assert.fail('Guard must run before inspecting renderer state');}};
 for(const state of[{...guard,profilerDisabled:false},{...guard,running:true},{...guard,phase:'night-first-no-fireworks'}])assert.throws(()=>collect(renderer,[],[],state),/post-measurement only/);
});

test('actual helper calls mapping only after profiler disable and sampler stop; mapping errors preserve original measurements',()=>{
 const call=source.indexOf('try{finalProgramMaterialMapping=profilerDisabled?collectFinalProgramMaterialMapping(');assert.ok(call>source.indexOf("await cdp.send('Profiler.disable')"));assert.ok(call>source.indexOf("p.phase='post-measurement'"));assert.ok(call>source.indexOf('const finalLinkAudit='));
 assert.doesNotMatch(functionSource,/getContext\(|getProgramParameter\(|\.render\(|compileAsync\(|initTexture\(/);assert.match(source.slice(call),/catch\(error\)\{finalProgramMaterialMapping=\{outsideMeasurement:true,error:error.message\};\}/);assert.match(source.slice(call),/return\{frames:p.frames,states:p.states,[^\n]*finalProgramMaterialMapping/);
});
