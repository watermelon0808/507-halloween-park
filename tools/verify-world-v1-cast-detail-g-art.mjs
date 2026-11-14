import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const root=path.resolve(import.meta.dirname,'..');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
globalThis.self=globalThis;
globalThis.createImageBitmap=async blob=>{const b=Buffer.from(await blob.arrayBuffer());assert.equal(b.subarray(1,4).toString(),'PNG');return{width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}};};
assert.ok(process.argv.length>2,'Pass explicit current batch folders.');
for(const folder of process.argv.slice(2)){
 const dir=path.join(root,'assets/production/world-v1/cast-detail-g',folder),layout=JSON.parse(fs.readFileSync(path.join(dir,'layout.json'))),delta=JSON.parse(fs.readFileSync(path.join(dir,'model-delta.json')));
 assert.equal(sha(fs.readFileSync(path.join(root,layout.source))),layout.sourceSha256);
 const bytes=fs.readFileSync(path.join(root,layout.runtime));assert.equal(sha(bytes),layout.runtimeSha256);
 const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');const records=[];
 for(const row of layout.characters){
  assert.equal(row.userApproved,false);assert.equal(sha(fs.readFileSync(path.join(root,row.fSource))),row.fSourceSha256,'F source frozen');
  const actor=gltf.scene.getObjectByName(row.characterRoot);assert.ok(actor?.getObjectByName(row.rig));
  for(const k of['headSocket','mouthSocket','rightHandSocket'])assert.ok(actor.getObjectByName(row[k]),row.id+' '+k);
  let meshes=0,vertices=0,bones=0,newPbr=0,aoMeshes=0;const positions=[];
  actor.traverse(o=>{
   if(o.isBone)bones++;if(!o.isMesh)return;assert.ok(o.isSkinnedMesh);meshes++;const a=o.geometry.attributes;vertices+=a.position.count;positions.push(Buffer.from(a.position.array.buffer));assert.ok(a.uv&&a.normal&&a.skinWeight);
   for(let i=0;i<a.skinWeight.count;i+=Math.max(1,Math.floor(a.skinWeight.count/120))){const w=a.skinWeight;assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<.001);}
   for(const m of[o.material].flat())if(m.name.startsWith('DETAIL_G_')){newPbr++;assert.ok(m.map&&m.roughnessMap&&m.normalMap);assert.ok(a.color,row.id+' actual AO color export');aoMeshes++;}
  });
  assert.ok(vertices>500&&meshes>1&&bones>3&&newPbr>0,JSON.stringify({id:row.id,vertices,meshes,bones,newPbr}));const d=delta.characters.find(q=>q.id===row.id);assert.ok(d.newParts.length&&d.changes.length,row.id+' actual new geometry');
  const hasSculptedSkin=[];actor.traverse(o=>{if(o.isMesh)for(const m of[o.material].flat())if(m.name.includes('_sculpted_skin'))hasSculptedSkin.push(m);});
  let torsoProbe=null,mouthProbe=null;
  if(hasSculptedSkin.length){
   actor.updateMatrixWorld(true);const prefix='C_'+row.id.replaceAll('-','_')+'_',spine=actor.getObjectByName(prefix+'Spine'),head=actor.getObjectByName(prefix+'Head');
   const p=spine.getWorldPosition(new THREE.Vector3()).lerp(head.getWorldPosition(new THREE.Vector3()),.5);let hits=0;
   for(const offset of[-.035,0,.035]){const ray=new THREE.Raycaster(new THREE.Vector3(p.x+offset,p.y,p.z-2),new THREE.Vector3(0,0,1),0,4);if(ray.intersectObject(actor,true).length)hits++;}
   assert.ok(hits>=2,row.id+' must retain an actual torso/garment volume, not floating shirt buttons');torsoProbe={hits,required:2,height:p.y};
   if(!['dumbledore','yan-chixia','nearly-headless-nick','nezumi-otoko'].includes(row.id)){
    const p=actor.getObjectByName(row.mouthSocket).getWorldPosition(new THREE.Vector3()),ray=new THREE.Raycaster(new THREE.Vector3(p.x,p.y,p.z-1),new THREE.Vector3(0,0,1),0,2),hit=ray.intersectObject(actor,true)[0];assert.ok(hit,row.id+' mouth probe reaches physical source');
    const m=Array.isArray(hit.object.material)?hit.object.material[hit.face.materialIndex]:hit.object.material;
    assert.ok(/sculpted_skin|lip_tissue|embroidery_smile|continuous_flowing_hair|sculpted.*hair|anatomical_pupil|crease_ink/.test(m.name),row.id+' mouth covered by unrelated garment '+m.name);mouthProbe={firstMaterial:m.name,height:p.y};
   }
  }
  const clips=[];
  for(const[name,id]of Object.entries(row.clips)){
   const c=gltf.animations.find(q=>q.name===id);assert.ok(c&&c.duration>1);const nodes=[],samples=[];actor.updateMatrixWorld(true);actor.traverse(o=>{
    if(o.isBone)nodes.push({o,p:o.position.clone(),q:o.quaternion.clone()});if(!o.isSkinnedMesh)return;
    const pos=o.geometry.attributes.position,indices=o.geometry.attributes.skinIndex,weights=o.geometry.attributes.skinWeight;
    for(let v=0;v<pos.count;v+=Math.max(1,Math.floor(pos.count/60))){samples.push({o,v,p:o.applyBoneTransform(v,new THREE.Vector3().fromBufferAttribute(pos,v))});}
    for(let v=0,chosen=0;v<pos.count&&chosen<8;v++){
     let digit=false;for(let k=0;k<4;k++)if(weights.array[v*4+k]>.1&&o.skeleton.bones[indices.array[v*4+k]]?.name.includes('Digit_'))digit=true;
     if(digit){samples.push({o,v,p:o.applyBoneTransform(v,new THREE.Vector3().fromBufferAttribute(pos,v)),digit:true});chosen++;}
    }
   });
   const mix=new THREE.AnimationMixer(actor);mix.clipAction(c).play();mix.setTime(c.duration*.31);actor.updateMatrixWorld(true);const changed=nodes.filter(n=>n.o.position.distanceTo(n.p)>1e-6||n.o.quaternion.angleTo(n.q)>1e-6);assert.ok(changed.length);if(nodes.some(n=>n.o.name.includes('Digit_')))assert.ok(changed.some(n=>n.o.name.includes('Digit_')),row.id+' actual new finger animation');
   const moved=samples.filter(s=>s.o.applyBoneTransform(s.v,new THREE.Vector3().fromBufferAttribute(s.o.geometry.attributes.position,s.v)).distanceTo(s.p)>1e-6);assert.ok(moved.length,row.id+' native clip must actually deform skinned geometry');if(samples.some(s=>s.digit))assert.ok(moved.some(s=>s.digit),row.id+' new digit skin must move with its joint');
   clips.push({name,duration:c.duration,changedBones:changed.length,changedDigitBones:changed.filter(n=>n.o.name.includes('Digit_')).length,movedSkinSamples:moved.length,movedDigitSkinSamples:moved.filter(s=>s.digit).length});mix.stopAllAction();mix.uncacheRoot(actor);
  }
  const lo=row.boundsNative.min,hi=row.boundsNative.max;assert.ok(lo.every(Number.isFinite)&&hi.every(Number.isFinite));assert.ok(Math.abs(hi[2]-lo[2]-row.height)<1e-5);
  records.push({id:row.id,meshes,vertices,bones,newPbr,aoMeshes,newParts:d.newParts.length,removedParts:d.removedParts.length,retargetedVertices:d.retargetedVertices,geometrySha256:sha(Buffer.concat(positions)),torsoProbe,mouthProbe,clips});
 }
 assert.equal(new Set(records.map(r=>r.geometrySha256)).size,records.length);
 const report={passed:true,scope:'Actual CPU GLTFLoader/AnimationMixer/native fingers/AO export/frozen F SHA; original-work likeness and source visual review remain separate.',sourceSha256:layout.sourceSha256,runtimeSha256:layout.runtimeSha256,characters:records.length,userApproved:false,records};fs.writeFileSync(path.join(dir,'art-geometry-verification.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({batch:layout.id,passed:true,characters:records.length}));
}
