import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
globalThis.self=globalThis;
globalThis.createImageBitmap=async blob=>{const b=Buffer.from(await blob.arrayBuffer());return {width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}};};
const batch=process.argv[2];assert.match(batch,/^forest-hagrid-\d+$/);
const folder='assets/production/world-v1/cast-detail-h/'+batch;
const layout=JSON.parse(fs.readFileSync(folder+'/layout.json'));
const bytes=fs.readFileSync(layout.runtime);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),layout.runtimeSha256);
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
const row=layout.characters[0],root=gltf.scene.getObjectByName(row.characterRoot);
root.updateMatrixWorld(true);
const meshes=[];root.traverse(o=>{if(o.isSkinnedMesh&&[o.material].flat().some(m=>m.name==='HAGRID_WORN_LEATHER'))meshes.push(o);});
assert.ok(meshes.length);
const samples=[];
for(const sign of[-1,1]){
 const points=[];
 for(const mesh of meshes)for(let index=0;index<mesh.geometry.attributes.position.count;index++){
  const p=mesh.getVertexPosition(index,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
  if(Math.abs(p.y-.8)<.015&&Math.abs(p.x-sign*.24)<.025)points.push({mesh,index,rest:p});
 }
 assert.ok(points.length>=6,'actual knee skin ring samples');
 points.sort((a,b)=>a.rest.z-b.rest.z);
 const a=points[0],b=points.at(-1),restDistance=a.rest.distanceTo(b.rest);
 assert.ok(restDistance>.30&&restDistance<.40,'actual front/back trouser diameter');
 samples.push({side:sign<0?'R':'L',a,b,restDistance});
}
const clip=gltf.animations.find(c=>c.name===row.clips.interact),mixer=new THREE.AnimationMixer(root);mixer.clipAction(clip).play();
const records=[];
for(const fraction of[0,.18,.36,.5,.73,.88,.999]){
 mixer.setTime(clip.duration*fraction);root.updateMatrixWorld(true);
 for(const s of samples){
  const a=s.a.mesh.getVertexPosition(s.a.index,new THREE.Vector3()).applyMatrix4(s.a.mesh.matrixWorld),b=s.b.mesh.getVertexPosition(s.b.index,new THREE.Vector3()).applyMatrix4(s.b.mesh.matrixWorld);
  records.push({side:s.side,fraction,seconds:clip.duration*fraction,restDiameter:s.restDistance,posedDiameter:a.distanceTo(b),diameterRatio:a.distanceTo(b)/s.restDistance});
 }
}
const minimumDiameterRatio=Math.min(...records.map(r=>r.diameterRatio));
const report={batch,sourceSha256:layout.sourceSha256,runtimeSha256:layout.runtimeSha256,scope:'Actual front/back knee skin chords across the existing native feeding crouch. A bounded cross-section preservation regression, not a complete cloth-simulation or original-fidelity judgment.',samples:records.length,minimumDiameterRatio,passed:minimumDiameterRatio>.88,records,requiresActualSourceActionViews:true,userApproved:false};
fs.writeFileSync(folder+'/knee-motion-verification.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({batch,minimumDiameterRatio,passed:report.passed}));
if(!report.passed)process.exitCode=1;
