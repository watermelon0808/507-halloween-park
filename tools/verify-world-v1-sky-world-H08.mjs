import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createSkyWorldCollisionH} from '../src/world-v1/sky-world-collision-h.js';
import {SKY_SHAPE_H_DATA} from '../src/world-v1/sky-shape-h-data.js';

// Geometry/PBR contract checks only. A dummy bitmap allows CPU inspection of
// the actual GLB buffers; this deliberately does not certify rendered texture.
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
const base='assets/production/world-v1/sky-world-H-08';
const layout=JSON.parse(fs.readFileSync(base+'/layout.json'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
assert.equal(sha(fs.readFileSync(layout.source)),layout.sourceSha256);
assert.equal(SKY_SHAPE_H_DATA.sourceSha256,layout.sourceSha256);
const h=createSkyWorldCollisionH(SKY_SHAPE_H_DATA),records=[],loaded=new Map();
for(const asset of layout.assets){
 const b=fs.readFileSync(asset.runtime);assert.equal(sha(b),asset.runtimeSha256);
 const gltf=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
 gltf.scene.updateMatrixWorld(true);loaded.set(asset.id,gltf.scene);
 let triangles=0,drawCalls=0;const materials=new Set();
 gltf.scene.traverse(o=>{
  if(!o.isMesh)return;const a=o.geometry.attributes;
  assert.ok(a.position&&a.normal&&a.uv,asset.id+' has full PBR vertex attributes');
  for(let i=0;i<a.position.array.length;i++)assert.ok(Number.isFinite(a.position.array[i]));
  triangles+=(o.geometry.index?.count??a.position.count)/3;
  drawCalls+=o.geometry.groups.length||1;
  for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m.name);
 });
 const bounds=new THREE.Box3().setFromObject(gltf.scene);
 assert.equal(triangles,asset.triangles);assert.equal(drawCalls,asset.drawCalls);
 records.push({id:asset.id,runtime:asset.runtime,sha256:sha(b),bytes:b.length,triangles,drawCalls,materials:materials.size,boundsGame:{min:bounds.min.toArray(),max:bounds.max.toArray()}});
}
const island=loaded.get('sky-island-H-08'),far=loaded.get('sky-district-lod-H-08');
const down=(scene,x,z)=>new THREE.Raycaster(new THREE.Vector3(x,250,z),new THREE.Vector3(0,-1,0),0,300).intersectObject(scene,true);
for(const[x,z]of[[60,-780],[53,-814]]){
 assert.equal(h.topSurface({x,y:110,z}),null);
 assert.equal(down(island,x,z).length,0,`Near actual GLB must leave true gap ${x},${z}`);
 // Far LOD can contain the old flight course but cannot fill the missing floor.
 assert.ok(down(far,x,z).every(hit=>Math.abs(hit.point.y-100)>.5),`LOD hidden floor at ${x},${z}`);
}
for(const[x,z,y]of[[100,-820,100],[100,-832,100],[22,-770,100],[-14,-796.8,100],[120,-760,106],[114,-792,103.02]]){
 assert.ok(down(island,x,z).some(hit=>Math.abs(hit.point.y-y)<.015),`Actual near GLB support ${x},${z} at ${y}`);
}
const report={passed:true,scope:'Actual H08 runtime buffers, support holes and PBR attributes; no rendered texture/visual acceptance implied.',source:layout.source,sourceSha256:layout.sourceSha256,bounds:h.bounds,assets:records,replaceLegacySkyEllipse:true,sourceVisualReviewed:layout.sourceVisualReviewed,userApproved:false};
fs.writeFileSync(base+'/cpu-export-verification.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));
