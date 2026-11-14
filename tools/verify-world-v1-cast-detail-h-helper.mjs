// CPU-only exact-GLB contract and actual weighted-geometry motion checks.
// Does not alter character source, material pixels, indices or runtime files.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';

globalThis.self=globalThis;
globalThis.createImageBitmap=async blob=>{const b=Buffer.from(await blob.arrayBuffer());return{width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}};};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const base='assets/production/world-v1/cast-detail-h';
 const selected=(process.argv[2]||'forest-helper-oshira-01,forest-helper-kamaji-03,forest-helper-turnip-01,forest-helper-boh-01').split(',');
const reports=[];
for(const batch of selected){
 const folder=`${base}/${batch}`,layout=JSON.parse(fs.readFileSync(folder+'/layout.json'));
 const source=fs.readFileSync(layout.source),bytes=fs.readFileSync(layout.runtime),row=layout.characters[0];
 assert.equal(sha(source),layout.sourceSha256,'actual editable source hash');
 assert.equal(sha(bytes),layout.runtimeSha256,'actual runtime hash');
 assert.equal(sha(fs.readFileSync(layout.readOnlyParent.source)),layout.readOnlyParent.sourceSha256,'read-only original parent preserved');
 assert.equal(row.userApproved,false);assert.equal(row.originalFidelityAccepted,false);
 assert.equal(row.latestSourceImagesActuallyViewed,false,'No inherited G image review may approve current H source');
 const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
 assert.deepEqual(gltf.animations.map(c=>c.name).sort(),Object.values(row.clips).sort());
 const root=clone(gltf.scene.getObjectByName(row.characterRoot));assert.ok(root);
 assert.ok(root.getObjectByName(row.rig));assert.ok(root.getObjectByName(row.headSocket));assert.ok(root.getObjectByName(row.mouthSocket));
 const meshes=[];root.traverse(o=>{if(o.isMesh)meshes.push(o);});assert.ok(meshes.length);
 const allBones=new Set(),materials=new Set(),tex=new Map(),statistics={meshes:meshes.length,triangles:0,vertices:0,weightedVertices:0,uvFinite:true,weightsNormalized:true};
 for(const m of meshes){
  assert.ok(m.isSkinnedMesh,`${m.name}: real skin`);
  const {position,uv,skinWeight,skinIndex}=m.geometry.attributes;
  statistics.vertices+=position.count;statistics.triangles+=(m.geometry.index?.count||position.count)/3;
  assert.equal(uv.count,position.count);assert.equal(skinWeight.count,position.count);
  for(const bone of m.skeleton.bones)allBones.add(bone.name);
  for(let i=0;i<position.count;i++){
   assert.ok(Number.isFinite(uv.getX(i))&&Number.isFinite(uv.getY(i)));
   let sum=0;for(let j=0;j<4;j++){const w=skinWeight.array[i*4+j];assert.ok(Number.isFinite(w)&&w>=0);sum+=w;if(w>0)assert.ok(m.skeleton.bones[skinIndex.array[i*4+j]]);}
   assert.ok(Math.abs(sum-1)<.002,`${m.name} vertex ${i} normalized weights ${sum}`);statistics.weightedVertices++;
  }
  for(const mat of [m.material].flat()){
   materials.add(mat.name);assert.ok(Math.max(mat.emissive.r,mat.emissive.g,mat.emissive.b)<.00001&&(!mat.emissiveIntensity||mat.emissiveIntensity<=1),`${mat.name}: no emissive eye or hidden emission`);
   for(const key of['map','normalMap','roughnessMap','aoMap'])if(mat[key])tex.set(mat[key].uuid,{kind:key,width:mat[key].image.width,height:mat[key].image.height});
  }
 }
 const pfx='C_'+row.id.replaceAll('-','_')+'_';
 const movingGroups=row.id==='kamaji'?[...allBones].filter(n=>n.startsWith(pfx+'G_WorkFinger_')&&!n.endsWith('_tip')):[...allBones].filter(n=>n.startsWith(pfx+'H_GloveFinger_')||n.startsWith(pfx+'H_InfantFinger_')||n.startsWith(pfx+'H_CoatTail_'));
 if(row.id==='kamaji'){
  assert.equal(movingGroups.length,24,'all six hands retain four actually weighted native fingers');
  assert.equal([...allBones].filter(n=>n.startsWith(pfx+'G_Hand_')).length,6);
  assert.equal([...allBones].filter(n=>/^C_kamaji_Arm_(?:[12])?[LR]$/.test(n)).length,6);
 }
 const probeGroups=[...new Set([pfx+'Head',pfx+'Spine',...movingGroups])],probes=new Map();
 for(const name of probeGroups){
  outer:for(const mesh of meshes){const si=mesh.geometry.attributes.skinIndex,sw=mesh.geometry.attributes.skinWeight,bi=mesh.skeleton.bones.findIndex(b=>b.name===name);if(bi<0)continue;
   for(let i=0;i<si.count;i++)for(let j=0;j<4;j++)if(si.array[i*4+j]===bi&&sw.array[i*4+j]>.3){probes.set(name,{mesh,index:i});break outer;}
  }
  assert.ok(probes.has(name),`${row.id} joint ${name} must really influence a visible vertex`);
 }
 const clips=[];
 for(const[role,name]of Object.entries(row.clips)){
  const clip=gltf.animations.find(c=>c.name===name);assert.ok(clip.duration>.2);const mixer=new THREE.AnimationMixer(root);mixer.clipAction(clip).play();
  const nativeJointTrackVariation={};
  for(const joint of movingGroups){
   const tracks=clip.tracks.filter(t=>t.name.startsWith(joint+'.'));
   assert.ok(tracks.length,`${row.id}/${role}/${joint}: native clip must bind actual joint`);
   let variation=0;
   for(const track of tracks){const size=track.getValueSize();for(let i=size;i<track.values.length;i++)variation=Math.max(variation,Math.abs(track.values[i]-track.values[i%size]));}
   assert.ok(variation>.00001,`${row.id}/${role}/${joint}: static tracks are not native joint articulation`);nativeJointTrackVariation[joint]=variation;
  }
  const ranges=new Map([...probes].map(([name])=>[name,new THREE.Box3()]));let first=null,maxVertexMotion=0;const samples=[];
  for(const u of[0,.125,.25,.375,.5,.625,.75,.875,.99999]){
   mixer.setTime(clip.duration*u);root.updateMatrixWorld(true);const bounds=new THREE.Box3(),now=[];
   for(const mesh of meshes){mesh.skeleton.update();for(let i=0;i<mesh.geometry.attributes.position.count;i++){
    const v=mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);assert.ok(v.toArray().every(Number.isFinite));bounds.expandByPoint(v);
    if(i%101===0)now.push(v);
   }}
   if(first)for(let i=0;i<now.length;i++)maxVertexMotion=Math.max(maxVertexMotion,now[i].distanceTo(first[i]));else first=now;
   for(const[n,p]of probes)ranges.get(n).expandByPoint(p.mesh.getVertexPosition(p.index,new THREE.Vector3()).applyMatrix4(p.mesh.matrixWorld));
   const h=bounds.max.y-bounds.min.y;assert.ok(h>row.height*.45&&h<row.height*1.8,`${row.id}/${role} implausible native bounds`);
   samples.push({fraction:u,boundsGame:{min:bounds.min.toArray(),max:bounds.max.toArray()}});
  }
  assert.ok(maxVertexMotion>.00015,`${row.id}/${role}: actual geometry must move`);
  const weightedJointGeometryMotion=Object.fromEntries([...ranges].map(([n,b])=>[n,b.getSize(new THREE.Vector3()).length()]));
  for(const n of movingGroups)assert.ok(weightedJointGeometryMotion[n]>.00001,`${role} ${n}: weighted finger/tail must move`);
  clips.push({role,name,duration:clip.duration,tracks:clip.tracks.length,maxSampledVertexMotion:maxVertexMotion,nativeJointTrackVariation,weightedJointGeometryMotion,samples});
  mixer.stopAllAction();mixer.uncacheRoot(root);
 }
 const report={scope:'Exact H source/runtime hashes and isolated real-GLB clone; CPU only, no source render, runtime mutation or original-likeness approval.',id:row.id,batch,source:layout.source,sourceSha256:layout.sourceSha256,runtime:layout.runtime,runtimeSha256:layout.runtimeSha256,runtimeBytes:bytes.length,statistics,bones:allBones.size,materials:[...materials],textures:[...tex.values()],clips,sourceViewsPending:true,userApproved:false,originalFidelityAccepted:false};
 fs.writeFileSync(folder+'/cpu-verification.json',JSON.stringify(report,null,2)+'\n');reports.push(report);
 console.log(JSON.stringify({id:row.id,batch,bytes:bytes.length,triangles:statistics.triangles,meshes:meshes.length,clips:clips.length,weightedMovingJoints:movingGroups.length,passed:true}));
}
fs.writeFileSync(base+'/forest-helper-diagnostics/h-four-cpu-summary.json',JSON.stringify({scope:'Four actual H sources, no GPU or final visual acceptance.',characters:reports.map(r=>({id:r.id,batch:r.batch,runtimeSha256:r.runtimeSha256,statistics:r.statistics,sourceViewsPending:true,userApproved:false}))},null,2)+'\n');
