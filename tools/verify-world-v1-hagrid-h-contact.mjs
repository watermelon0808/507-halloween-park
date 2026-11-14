import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
globalThis.self=globalThis;
globalThis.createImageBitmap=async blob=>{
  const b=Buffer.from(await blob.arrayBuffer());
  return {width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}};
};
const batch=process.argv[2];
assert.match(batch,/^forest-hagrid-\d+$/);
const folder='assets/production/world-v1/cast-detail-h/'+batch;
async function readModel(path){
  const layout=JSON.parse(fs.readFileSync(path));
  const data=fs.readFileSync(layout.runtime);
  assert.equal(crypto.createHash('sha256').update(data).digest('hex'),layout.runtimeSha256);
  const gltf=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'');
  const art=layout.characters?.[0]??layout;
  const root=gltf.scene.getObjectByName(art.characterRoot),hand=root.getObjectByName(art.handSocket);
  assert.ok(hand,'original authored right hand socket');
  return {layout,gltf,art,root,hand};
}
const original=await readModel('assets/production/world-v1/named-npcs/hagrid/layout.json');
const revised=await readModel(folder+'/layout.json');
const records=[];
let maximumPositionDifference=0,maximumRotationDifference=0;
for(const role of Object.keys(original.art.clips)){
  const a=original.gltf.animations.find(c=>c.name===original.art.clips[role]);
  const b=revised.gltf.animations.find(c=>c.name===revised.art.clips[role]);
  assert.equal(a.duration,b.duration,'unchanged semantic clip duration '+role);
  const ma=new THREE.AnimationMixer(original.root),mb=new THREE.AnimationMixer(revised.root);
  ma.clipAction(a).play();mb.clipAction(b).play();
  let maximumRoleDifference=0;
  for(let frame=0;frame<=90;frame++){
    const seconds=a.duration*frame/90;
    ma.setTime(seconds);mb.setTime(seconds);
    original.root.updateMatrixWorld(true);revised.root.updateMatrixWorld(true);
    const pa=original.hand.getWorldPosition(new THREE.Vector3()),pb=revised.hand.getWorldPosition(new THREE.Vector3());
    const qa=original.hand.getWorldQuaternion(new THREE.Quaternion()).normalize(),qb=revised.hand.getWorldQuaternion(new THREE.Quaternion()).normalize();
    const distance=pa.distanceTo(pb),rotation=qa.angleTo(qb);
    maximumPositionDifference=Math.max(maximumPositionDifference,distance);
    maximumRoleDifference=Math.max(maximumRoleDifference,distance);
    maximumRotationDifference=Math.max(maximumRotationDifference,rotation);
  }
  records.push({role,duration:a.duration,actualPoseSamples:91,maximumHandSocketPositionDifference:maximumRoleDifference});
  ma.stopAllAction();mb.stopAllAction();
  ma.uncacheRoot(original.root);mb.uncacheRoot(revised.root);
}
const report={
  scope:'Actual original F versus H glTF right-hand socket trajectories across all native roles. This verifies the existing receive/feed hand and held prop contract while changing cloth/face/hair, not a substitute for actual source/back-gesture images or live play.',
  originalRuntimeSha256:original.layout.runtimeSha256,revisedRuntimeSha256:revised.layout.runtimeSha256,
  sourceSha256:revised.layout.sourceSha256,records,
  maximumPositionDifference,maximumRotationDifference,
  passed:maximumPositionDifference<.00001&&maximumRotationDifference<.00001,userApproved:false,
};
fs.writeFileSync(folder+'/contact-motion-verification.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({batch,poses:records.length*91,maximumPositionDifference,maximumRotationDifference,passed:report.passed}));
assert.ok(report.passed,'refinement must preserve the actual authoritative original hand/held prop trajectory');
