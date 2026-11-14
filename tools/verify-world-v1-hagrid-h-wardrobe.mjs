import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

globalThis.self=globalThis;
globalThis.createImageBitmap=async blob=>{
  const bytes=Buffer.from(await blob.arrayBuffer());
  return {width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),close(){}};
};
const batch=process.argv[2];
assert.match(batch,/^forest-hagrid-\d+$/);
const folder='assets/production/world-v1/cast-detail-h/'+batch;
const layout=JSON.parse(fs.readFileSync(folder+'/layout.json'));
const row=layout.characters[0];
const bytes=fs.readFileSync(layout.runtime);
assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),layout.runtimeSha256);
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
const root=gltf.scene.getObjectByName(row.characterRoot);
const coats=[],shirts=[];
root.traverse(object=>{
  if(!object.isSkinnedMesh)return;
  const materials=[object.material].flat();
  if(materials.some(m=>m.name==='HAGRID_WORN_BROWN_TWEED')){
    coats.push(object);
    materials.forEach(m=>{m.side=THREE.DoubleSide;});
  }
  if(materials.some(m=>m.name==='HAGRID_KNITTED_INNER_SHIRT'))shirts.push(object);
});
assert.ok(coats.length&&shirts.length,'real outer and inner cloth meshes');
root.updateMatrixWorld(true);
const bins=new Map();
for(const shirt of shirts){
  for(let vertex=0;vertex<shirt.geometry.attributes.position.count;vertex++){
    const p=shirt.getVertexPosition(vertex,new THREE.Vector3()).applyMatrix4(shirt.matrixWorld);
    if(p.y<1.35||p.y>1.98||Math.abs(p.x)>.30||p.z<.10)continue;
    const key=Math.floor((p.x+.30)/.10)+':'+Math.floor((p.y-1.35)/.09);
    if(!bins.has(key)||bins.get(key).restPosition[2]<p.z)bins.set(key,{shirt,vertex,restPosition:p.toArray()});
  }
}
const samples=[...bins.values()];
assert.ok(samples.length>=18,'representative actual inner-shirt back samples');
const outward=new THREE.Vector3(0,0,1);
const records=[];
let totalMissing=0;
for(const [role,name]of Object.entries(row.clips)){
  const clip=gltf.animations.find(c=>c.name===name);
  const mixer=new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  for(const fraction of [0,.15,.36,.5,.73,.90,.999]){
    mixer.setTime(clip.duration*fraction);
    root.updateMatrixWorld(true);
    coats.forEach(coat=>{coat.computeBoundingBox();coat.computeBoundingSphere();});
    const missing=[];
    for(const sample of samples){
      const p=sample.shirt.getVertexPosition(sample.vertex,new THREE.Vector3()).applyMatrix4(sample.shirt.matrixWorld);
      const ray=new THREE.Raycaster(p.clone().addScaledVector(outward,.0005),outward,0,.75);
      if(!ray.intersectObjects(coats,false).length)missing.push({vertex:sample.vertex,restPosition:sample.restPosition,posedPosition:p.toArray()});
    }
    totalMissing+=missing.length;
    records.push({role,fraction,seconds:clip.duration*fraction,samples:samples.length,missingCoatCover:missing});
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
}
const report={
  batch,sourceSha256:layout.sourceSha256,runtime:layout.runtime,runtimeSha256:layout.runtimeSha256,
  scope:'Actual skinned inner-shirt back points must have real outer coat geometry along the outward back ray through all seven native clips. This is a bounded wardrobe regression, not a claim of complete collision-free cloth simulation or original-character acceptance.',
  roles:7,poseSamples:records.length,backSamplesPerPose:samples.length,
  totalMissingCoatCover:totalMissing,passed:totalMissing===0,records,
  requiresActualBackGestureSourceView:true,userApproved:false,
};
fs.writeFileSync(folder+'/wardrobe-motion-verification.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({batch,poses:records.length,samples:samples.length,missing:totalMissing,passed:report.passed}));
if(process.argv.includes('--assert'))assert.equal(totalMissing,0,'actual inner shirt protrudes beyond the outer back coat');
