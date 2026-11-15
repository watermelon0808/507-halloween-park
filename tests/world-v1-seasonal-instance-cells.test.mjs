import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {partitionStaticInstances} from '../src/world-v1/spatial-instances.js';
import {createAuthoredAtmosphere} from '../src/world-v1/atmosphere.js';

const modeNames=['SEASONAL_DAY_ROOT','SEASONAL_NIGHT_ROOT'];
function repeated(name,geometry,material){const mesh=new THREE.InstancedMesh(geometry,material,2),matrix=new THREE.Matrix4();mesh.name=name;mesh.setMatrixAt(0,matrix.makeTranslation(1,0,1));mesh.setMatrixAt(1,matrix.makeTranslation(3,0,1));return mesh;}
function smallFixture(){const root=new THREE.Group(),day=new THREE.Group(),night=new THREE.Group(),g=new THREE.BoxGeometry(),m=new THREE.MeshStandardMaterial();root.name='authored:seasonal';day.name=modeNames[0];night.name=modeNames[1];root.add(day,night);for(const scope of [day,night])scope.add(repeated(scope.name+'1',g,m),repeated(scope.name+'2',g.clone(),m));return root;}

test('only the named seasonal pack with both independent mode roots enables automatic cross-source merging',()=>{
 for(const variant of ['other-pack','missing-mode','complete']){const root=smallFixture(),visibilityRoots=new Set(modeNames);if(variant==='other-pack')root.name='authored:common';if(variant==='missing-mode')visibilityRoots.delete(modeNames[1]);const stats=partitionStaticInstances(root,{visibilityRoots,mergeAcrossSources:false});assert.equal(stats.crossSourceSavedDraws||0,variant==='complete'?2:0);if(variant==='complete')for(const name of modeNames)assert.equal(root.getObjectByName(name).children.filter(n=>n.isInstancedMesh).length,1);}
});

test('post-load shadow and camera-occlusion metadata remain separate before renderer flags are assigned',()=>{
 const root=smallFixture(),scope=root.getObjectByName(modeNames[0]);root.getObjectByName(modeNames[1]).clear();const [a,b]=scope.children;a.userData.runtime_cast_shadow=true;b.userData.runtime_cast_shadow=false;
 assert.equal(a.castShadow,b.castShadow);assert.equal(partitionStaticInstances(root,{visibilityRoots:new Set(modeNames)}).crossSourceSavedDraws,0);
 b.userData.runtime_cast_shadow=true;a.userData.w1_occluder=false;b.userData.w1_occluder=true;assert.equal(partitionStaticInstances(root,{visibilityRoots:new Set(modeNames)}).crossSourceSavedDraws,0);
});

const signatures=new WeakMap();
function signature(geometry){
 if(signatures.has(geometry))return signatures.get(geometry);const hash=createHash('sha256');
 for(const [name,a]of [['index',geometry.index],...Object.entries(geometry.attributes).sort(([a],[b])=>a.localeCompare(b))]){if(!a)continue;const data=a.isInterleavedBufferAttribute?a.data.array:a.array,stride=a.isInterleavedBufferAttribute?a.data.stride:a.itemSize,offset=a.isInterleavedBufferAttribute?a.offset:0,values=new data.constructor(a.count*a.itemSize);for(let i=0;i<a.count;i++)for(let k=0;k<a.itemSize;k++)values[i*a.itemSize+k]=data[i*stride+offset+k];hash.update(JSON.stringify([name,a.itemSize,a.count,data.constructor.name,a.normalized,a.gpuType]));hash.update(Buffer.from(values.buffer));}
 hash.update(JSON.stringify([geometry.groups,geometry.drawRange]));const result=hash.digest('hex');signatures.set(geometry,result);return result;
}
function scopeName(node,root){for(let p=node;p&&p!==root;p=p.parent)if(modeNames.includes(p.name))return p.name;return 'shared';}
function records(root){
 root.updateMatrixWorld(true);const out=[],matrix=new THREE.Matrix4();root.traverse(n=>{if(!n.isMesh)return;const count=n.isInstancedMesh?n.count:1;
 const key=JSON.stringify([signature(n.geometry),[n.material].flat().map(m=>m.uuid),scopeName(n,root),n.layers.mask,n.castShadow,n.receiveShadow,n.frustumCulled,n.renderOrder,n.visible,n.userData.runtime_cast_shadow,n.userData.runtime_camera_occluder,n.userData.w1_occluder]);
 for(let i=0;i<count;i++){if(n.isInstancedMesh)n.getMatrixAt(i,matrix);else matrix.identity();out.push({key,matrix:new THREE.Matrix4().multiplyMatrices(n.matrixWorld,matrix),geometry:n.geometry});}
 });return out;
}
function protectedNodes(root,names){const map=new Map();for(const name of names){const n=root.getObjectByName(name);if(!n)continue;const descendants=[];n.traverse(child=>descendants.push({node:child,parent:child.parent,geometry:child.geometry,material:child.material,position:child.position.toArray(),quaternion:child.quaternion.toArray(),scale:child.scale.toArray()}));map.set(name,{node:n,parent:n.parent,descendants});}return map;}
function protectedEqual(root,before){for(const [name,snapshot]of before){assert.equal(root.getObjectByName(name),snapshot.node);assert.equal(snapshot.node.parent,snapshot.parent);const descendants=[];snapshot.node.traverse(n=>descendants.push(n));assert.deepEqual(descendants,snapshot.descendants.map(d=>d.node));for(const d of snapshot.descendants){assert.equal(d.node.parent,d.parent);assert.equal(d.node.geometry,d.geometry);assert.equal(d.node.material,d.material);assert.deepEqual(d.node.position.toArray(),d.position);assert.deepEqual(d.node.quaternion.toArray(),d.quaternion);assert.deepEqual(d.node.scale.toArray(),d.scale);}}}
function transparentNodes(root){const out=[];root.traverse(n=>{if(n.isMesh&&[n.material].flat().some(m=>m.transparent||m.transmission>0))out.push(n);});return out;}

for(const cellSize of [64,96])test(`actual seasonal GLB at ${cellSize}m cells preserves every occurrence, vertex/UV/normal byte, material, mode and animated pivot`,async t=>{
 const world=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url))),asset=world.assets.find(a=>a.id==='seasonal'),bytes=fs.readFileSync(new URL('..'+asset.url,import.meta.url)),sha256=createHash('sha256').update(bytes).digest('hex');assert.equal(sha256,asset.sha256);
 const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);loader.register(()=>({name:'CPU_ONLY_TEXTURE_STUB',loadTexture(){return Promise.resolve(new THREE.Texture());}}));
 const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),''),root=gltf.scene;root.name='authored:seasonal';assert.equal(gltf.animations.length,0);
 const layout=world.seasonal,excludedNodes=new Set([...(layout.animations||[]).flatMap(a=>[a.node,...(a.wingNodes||[]).map(w=>w.node)]),...(layout.bindings||[]).map(b=>b.rootNode)].filter(Boolean).map(THREE.PropertyBinding.sanitizeNodeName)),visibilityRoots=new Set([...layout.dayNodes,...layout.nightNodes].map(THREE.PropertyBinding.sanitizeNodeName));
 const pivots=protectedNodes(root,excludedNodes),alpha=transparentNodes(root),before=records(root),originalBuffers=new Map();root.traverse(n=>{if(n.isMesh)originalBuffers.set(n.geometry,signature(n.geometry));});
 const partitionStart=performance.now(),stats=partitionStaticInstances(root,{excludedNodes,visibilityRoots,cellSize,mergeAcrossSources:false}),partitionCpuMs=performance.now()-partitionStart,after=records(root),buckets=new Map();assert.ok(stats.crossSourceSavedDraws>0);assert.equal(after.length,before.length);
 for(const record of after){if(!buckets.has(record.key))buckets.set(record.key,[]);buckets.get(record.key).push(record);}
 let maxMatrixDifference=0,maxPositionDifference=0,maxNormalDifference=0;
 const vertex=new THREE.Vector3(),other=new THREE.Vector3(),normal=new THREE.Vector3(),otherNormal=new THREE.Vector3();
 for(const original of before){const candidates=buckets.get(original.key);assert.ok(candidates?.length,'geometry/material/mode/flags occurrence missing');let index=-1,difference=Infinity;for(let i=0;i<candidates.length;i++){const value=Math.max(...original.matrix.elements.map((v,k)=>Math.abs(v-candidates[i].matrix.elements[k])));if(value<difference){difference=value;index=i;}}
  assert.ok(difference<4e-5,'world transform changed');maxMatrixDifference=Math.max(maxMatrixDifference,difference);const matched=candidates.splice(index,1)[0],geometry=original.geometry;if(!geometry.boundingBox)geometry.computeBoundingBox();
  // A linear transform's maximum coordinate error over a triangle is bounded
  // by its box corners, so this checks every authored vertex conservatively.
  for(let corner=0;corner<8;corner++){vertex.set(corner&1?geometry.boundingBox.max.x:geometry.boundingBox.min.x,corner&2?geometry.boundingBox.max.y:geometry.boundingBox.min.y,corner&4?geometry.boundingBox.max.z:geometry.boundingBox.min.z);other.copy(vertex).applyMatrix4(matched.matrix);vertex.applyMatrix4(original.matrix);maxPositionDifference=Math.max(maxPositionDifference,vertex.distanceTo(other));}
  const firstNormal=new THREE.Matrix3().getNormalMatrix(original.matrix),secondNormal=new THREE.Matrix3().getNormalMatrix(matched.matrix);for(const axis of [[1,0,0],[0,1,0],[0,0,1],[1,1,1]]){normal.fromArray(axis).applyNormalMatrix(firstNormal);otherNormal.fromArray(axis).applyNormalMatrix(secondNormal);maxNormalDifference=Math.max(maxNormalDifference,normal.distanceTo(otherNormal));}
 }
 assert.ok([...buckets.values()].every(items=>items.length===0));assert.ok(maxPositionDifference<.0001);assert.ok(maxNormalDifference<1e-6);protectedEqual(root,pivots);assert.deepEqual(transparentNodes(root),alpha);for(const [geometry,digest]of originalBuffers){signatures.delete(geometry);assert.equal(signature(geometry),digest);}
 const controller=createAuthoredAtmosphere(root,layout,{hiddenAnimationTypes:['ghost']}),modeSamples=[];for(const [time,blend]of [[0,0],[12,.5],[24,1],[36,0]]){controller.update(time,blend,new THREE.Vector3(0,6,73));root.updateMatrixWorld(true);const day=root.getObjectByName(modeNames[0]),night=root.getObjectByName(modeNames[1]);assert.equal(day.visible,blend<.999);assert.equal(night.visible,blend>.001);for(const n of root.children.filter(n=>n.userData.runtime_cross_instance_batch))assert.equal(scopeName(n,root),'shared');modeSamples.push({time,blend,day:day.visible,night:night.visible});}controller.dispose();
 const report={createdAt:new Date().toISOString(),scope:'CPU-only selected seasonal GLB verification; no GPU, browser, image decoding or source-asset mutation.',asset:asset.url,sha256,geometrySignatures:originalBuffers.size,occurrencesBefore:before.length,occurrencesAfter:after.length,animatedOrBoundPivots:pivots.size,transparentMeshesUnchanged:alpha.length,maxWorldMatrixElementDifference:maxMatrixDifference,maxVertexPositionErrorMetresBound:maxPositionDifference,maxUnitNormalBasisDifference:maxNormalDifference,partitionCpuMs,modeSamples,stats,passed:true};
 // The invoking run captures its own receipt; preserve prior verification
 // files instead of overwriting an unrelated working result during testing.
 t.diagnostic(JSON.stringify(report));
});
