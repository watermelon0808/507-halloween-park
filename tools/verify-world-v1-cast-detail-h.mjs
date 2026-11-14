/** CPU geometry/native-clip/PBR checks; this cannot grant visual approval. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const root=path.resolve(import.meta.dirname,'..'),base=path.join(root,'assets/production/world-v1/cast-detail-h');
const folders=process.argv.slice(2);assert.ok(folders.length,'Pass explicit H source revisions');
globalThis.self=globalThis;globalThis.createImageBitmap=async blob=>{const b=Buffer.from(await blob.arrayBuffer());assert.equal(b.subarray(1,4).toString(),'PNG');return{width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}};};
const digest=b=>crypto.createHash('sha256').update(b).digest('hex'),reports=[];
for(const folder of folders){
 const layout=JSON.parse(fs.readFileSync(path.join(base,folder,'layout.json'))),row=layout.characters[0];
 assert.equal(digest(fs.readFileSync(path.join(root,layout.source))),layout.sourceSha256);assert.equal(digest(fs.readFileSync(path.join(root,layout.upstreamSource))),layout.upstreamSourceSha256,'G parent immutable');
 const bytes=fs.readFileSync(path.join(root,layout.runtime));assert.equal(digest(bytes),layout.runtimeSha256);assert.equal(layout.userApproved,false);assert.equal(layout.runtimeIntegrated,false);
 const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');const actor=gltf.scene.getObjectByName(row.characterRoot);assert.ok(actor?.getObjectByName(row.rig));
 for(const socket of ['headSocket','mouthSocket'])assert.ok(actor.getObjectByName(row[socket]));
 const meshes=[];actor.traverse(o=>{if(o.isMesh)meshes.push(o);});assert.ok(meshes.length>2);
 let samples=0;const maps=new Set(),materials=new Set();
 for(const mesh of meshes){
  assert.ok(mesh.isSkinnedMesh);const attrs=mesh.geometry.attributes;assert.ok(attrs.uv&&attrs.normal&&attrs.skinIndex&&attrs.skinWeight);
  for(let i=0;i<attrs.position.count;i++){const w=attrs.skinWeight;assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<.001);samples++;}
  for(const m of[mesh.material].flat()){
   materials.add(m);assert.ok(m.map&&m.normalMap&&m.roughnessMap,m.name+' actual exported PBR');assert.ok(m.emissive.r===0&&m.emissive.g===0&&m.emissive.b===0,m.name+' faces/body do not glow');
   for(const key of['map','normalMap','roughnessMap','aoMap'])if(m[key])maps.add(m[key]);
  }
 }
 const mixer=new THREE.AnimationMixer(actor),poses=[];
 for(const semantic of['idle','walk','greet','parade']){
  const clip=gltf.animations.find(c=>c.name===row.clips[semantic]);assert.ok(clip?.duration>0);const action=mixer.clipAction(clip);action.play();
  let peak=0;const last=new Map();
  for(let frame=0;frame<=30;frame++){
   mixer.setTime(clip.duration*frame/30);actor.updateMatrixWorld(true);for(const m of meshes)m.skeleton.update();
   for(const mesh of meshes)for(let i=0;i<mesh.geometry.attributes.position.count;i+=Math.max(1,Math.floor(mesh.geometry.attributes.position.count/80))){const p=mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);assert.ok(p.toArray().every(Number.isFinite));assert.ok(p.length()<row.height*3,'No exploded native skin');const key=mesh.uuid+':'+i,old=last.get(key);if(old)peak=Math.max(peak,p.distanceTo(old));last.set(key,p);}
  }
  action.stop();poses.push({semantic,nativeClip:clip.name,duration:clip.duration,samples:31,largestSampledVertexStep:peak});
 }
 mixer.stopAllAction();mixer.uncacheRoot(actor);actor.updateMatrixWorld(true);for(const m of meshes)m.skeleton.update();
 const eyeProbes={sally:[[-.075,1.680],[.075,1.680]],dagon:[[-.282,1.287],[.282,1.287]],harry:[[-.032,1.588],[.032,1.588]]}[row.id].map(([x,y])=>{
  const ray=new THREE.Raycaster(new THREE.Vector3(x,y,-3),new THREE.Vector3(0,0,1),0,6),hit=ray.intersectObject(actor,true)[0],m=hit&&[hit.object.material].flat()[hit.face.materialIndex??0];assert.ok(m&&/pupil|iris|sclera|ivory_eyes|eye_ivory/.test(m.name),'Actual eye surface must be visible '+row.id+' '+x+' '+m?.name);
  const bounds=row.faceProfile.framingBoundsNative,width=bounds.max[0]-bounds.min[0],height=bounds.max[2]-bounds.min[2],scale=Math.max(height*1.10,width/.84*1.12),centerX=(bounds.min[0]+bounds.max[0])/2,centerY=(bounds.min[2]+bounds.max[2])/2;
  const nx=(x-centerX)/(scale*.84*.5),ny=(y-centerY)/(scale*.5);assert.ok(Math.abs(nx)<.90&&Math.abs(ny)<.90,'Both actual eye targets inside the face review frame');return{x,y,firstMaterial:m.name,normalizedCamera:[nx,ny]};
 });
 const materialReport=[...materials].map(m=>({name:m.name,mapDimensions:[m.map.image.width,m.map.image.height],normalDimensions:[m.normalMap.image.width,m.normalMap.image.height],roughnessDimensions:[m.roughnessMap.image.width,m.roughnessMap.image.height],emissive:m.emissive.toArray()}));
 const report={id:row.id,source:layout.source,sourceSha256:layout.sourceSha256,runtime:layout.runtime,runtimeSha256:layout.runtimeSha256,runtimeBytes:bytes.length,triangles:layout.triangles,boundsNative:row.boundsNative,meshCount:meshes.length,materialCount:materials.size,textureCount:maps.size,baseRGBA8Bytes:[...maps].reduce((n,t)=>n+t.image.width*t.image.height*4,0),sampledWeightVertices:samples,poses,eyeProbes,materials:materialReport,technicalExportVerified:true,visualApproved:false,userApproved:false,limitations:['CPU image stub only reads actual embedded PNG dimensions, not rendered pixels.','Native geometry samples verify finite deformation; contact/floor quality still needs actual source and game review.','No FPS/GPU memory/20-device performance claim.']};
 fs.writeFileSync(path.join(base,folder,'technical-verification.json'),JSON.stringify(report,null,2)+'\n');reports.push(report);console.log(JSON.stringify({id:row.id,triangles:report.triangles,bytes:report.runtimeBytes,clips:poses.map(p=>p.nativeClip),pbrTextureCount:maps.size,technicalExportVerified:true,visualApproved:false}));
}
fs.writeFileSync(path.join(root,'output/H-cast-technical-verification.json'),JSON.stringify({scope:'Explicit H source revisions on Three.js CPU, not visual acceptance',characters:reports},null,2)+'\n');
