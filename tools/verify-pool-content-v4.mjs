import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {WORLD_ZONE_MISSIONS,ZONE_POOLS} from '../src/world-zone-rules.js';
const root=new URL('../',import.meta.url),read=p=>fs.readFile(new URL(p,root)),hash=b=>createHash('sha256').update(b).digest('hex'),records=[],bounds={};
globalThis.ProgressEvent??=class{constructor(type,values){Object.assign(this,{type},values);}};
for(const id of ['trial','expedition']){
  const report=JSON.parse(await read(`assets/production/pool-content-v4/${id}/report.json`)),bytes=await read(report.glb),j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12))),json=structuredClone(j),manifest=JSON.parse(j.scenes[0].extras.sevenZoneManifest);
  assert.equal(hash(bytes),report.glbSha256);assert.equal(hash(await read(report.sourceParent)),report.sourceParentSha256);assert.equal(manifest.generation,4);assert.equal(report.userApproved,false);
  assert.ok(j.images.every(i=>Number.isInteger(i.bufferView)),'PBR images embedded');
  const original=JSON.parse(await read(`assets/production/seven-zones-v3/${id}/report.json`));
  for(const key of ['floor','colliders','polishColliders','buildings','paths'])assert.deepEqual(manifest[key],original[key],key);
  const remove=v=>{if(v&&typeof v==='object')for(const k of Object.keys(v))if(k.endsWith('Texture'))delete v[k];else remove(v[k]);};json.materials.forEach(remove);json.images=[];json.textures=[];json.buffers[0].uri='data:application/octet-stream;base64,'+bytes.subarray(bytes.readUInt32LE(12)+28).toString('base64');
  const gltf=await new GLTFLoader().parseAsync(JSON.stringify(json),'');let triangles=0;
  gltf.scene.traverse(o=>{if(!o.isMesh)return;assert.ok(o.geometry.attributes.uv,o.name);assert.ok([...o.geometry.attributes.position.array].every(Number.isFinite));triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});
  for(const target of WORLD_ZONE_MISSIONS[id].targets){
    const group=new THREE.Group();gltf.scene.traverse(o=>{if(o.userData.runtime_template===target.template)group.add(o.clone());});assert.ok(group.children.length,target.template);group.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(group),declared=report.newTemplates.find(t=>t.name===target.template);assert.ok(declared);
    assert.ok(box.max.z+.35<declared.frontStandOffset.z,'front stand clear');
    if(target.kind==='timing')assert.equal(declared.timingWindowFraction,target.window/target.period,'physical timing window matches gameplay');
    for(const o of group.children)assert.deepEqual(o.userData.template_origin,[0,0,0]);
    const parts=[];group.traverse(o=>{if(o.userData.mission_part)parts.push(o);});
    for(const part of parts){assert.equal(part.userData.keep_dynamic,true);assert.equal(part.userData.pool_action_axis,part.userData.mission_part==='reward-lid'?'x':'z');}
    if(target.kind==='timing')assert.ok(parts.some(o=>o.userData.mission_part==='calibration-needle'));
    if(target===WORLD_ZONE_MISSIONS[id].targets.at(-1))assert.ok(parts.some(o=>o.userData.mission_part==='reward-lid'));
    bounds[target.template]=declared.bounds;
  }
  const discovery=j.nodes.filter(n=>n.extras?.runtime_template===`discovery-${id}`),dynamic=discovery.filter(n=>n.extras?.keep_dynamic);assert.ok(discovery.length>5&&dynamic.length>5,'existing discovery remains');
  assert.ok(bytes.length<24*1024*1024&&triangles<400000,'pool budget');
  records.push({id,bytes:bytes.length,triangles,templates:report.newTemplates.length,originalSourceUnchanged:true,legacyObjectivesRemoved:report.removedLegacyPoolObjects.length,discoveryKeepers:dynamic.length,styleApproved:false});
}
await fs.writeFile(new URL('src/pool-content-layout.js',root),'// Bounds measured from the editable Blender V4 mechanism sources.\nexport const POOL_CONTENT_BOUNDS=Object.freeze('+JSON.stringify(bounds)+');\n');
await fs.writeFile(new URL('output/pool-content-v4-verification.json',root),JSON.stringify({passed:true,records,limits:['Export checks are not art approval or browser performance verification.']},null,2)+'\n');console.log(JSON.stringify({passed:true,records}));
