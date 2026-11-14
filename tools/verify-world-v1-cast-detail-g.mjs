import fs from'node:fs';import path from'node:path';import crypto from'node:crypto';import assert from'node:assert/strict';
import * as THREE from'three';import{GLTFLoader}from'three/addons/loaders/GLTFLoader.js';
const root=path.resolve(import.meta.dirname,'..'),folder=path.join(root,'assets/production/world-v1/cast-detail-g',process.argv[2]),layout=JSON.parse(fs.readFileSync(path.join(folder,'layout.json'))),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
globalThis.self=globalThis;globalThis.createImageBitmap=async blob=>{const b=Buffer.from(await blob.arrayBuffer());assert.equal(b.subarray(1,4).toString(),'PNG');return{width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}};};
const bytes=fs.readFileSync(path.join(root,layout.runtime));assert.equal(sha(bytes),layout.runtimeSha256);assert.equal(sha(fs.readFileSync(path.join(root,layout.source))),layout.sourceSha256);
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),''),records=[];
const subset=process.argv[3]?.split(',');let loadedLibraryTriangles=0;gltf.scene.traverse(o=>{if(o.isMesh)loadedLibraryTriangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});
for(const row of layout.characters.filter(row=>!subset||subset.includes(row.id))){
 const character=gltf.scene.getObjectByName(row.characterRoot);assert(character,row.id+' root');for(const key of['headSocket','mouthSocket','handSocket'])if(row[key])assert(character.getObjectByName(row[key]),row.id+' '+key);
 for(const prop of Object.values(row.props??{}))assert(gltf.scene.getObjectByName(prop.root),row.id+' prop must survive');
 if(row.creature){assert(gltf.scene.getObjectByName(row.creature.root));for(const clip of Object.values(row.creature.clips))assert(gltf.animations.some(a=>a.name===clip),row.id+' original creature performance');}
 let meshes=0,triangles=0,bones=0,vertices=0;const materials=new Set(),skinned=[];
 character.traverse(o=>{
  if(o.isBone)bones++;if(!o.isMesh)return;meshes++;assert(o.isSkinnedMesh,row.id+' native skin, not a posed static prop');skinned.push(o);const g=o.geometry;triangles+=(g.index?.count??g.attributes.position.count)/3;vertices+=g.attributes.position.count;assert(g.attributes.uv&&g.attributes.normal);for(const key of['position','normal','uv','skinWeight'])for(const n of g.attributes[key].array)assert(Number.isFinite(n),row.id+' finite '+key);
  for(let i=0;i<g.attributes.skinWeight.count;i++){const w=g.attributes.skinWeight;assert(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<.001,row.id+' normalized weights');}
  for(const material of[o.material].flat())materials.add(material);
 });
 assert(skinned.length>1);assert([...materials].some(m=>m.map&&m.roughnessMap&&m.normalMap),row.id+' actual original PBR maps');
 const clips=[];
 for(const[label,name]of Object.entries(row.clips)){
  const clip=gltf.animations.find(c=>c.name===name);assert(clip&&clip.duration>.5,row.id+' '+label);const mixer=new THREE.AnimationMixer(character);mixer.clipAction(clip).play();mixer.setTime(0);character.updateMatrixWorld(true);
  const start=skinned.map(o=>o.getVertexPosition(Math.floor(o.geometry.attributes.position.count*.37),new THREE.Vector3()).applyMatrix4(o.matrixWorld));mixer.setTime(clip.duration*.33);character.updateMatrixWorld(true);const motion=skinned.map((o,i)=>o.getVertexPosition(Math.floor(o.geometry.attributes.position.count*.37),new THREE.Vector3()).applyMatrix4(o.matrixWorld).distanceTo(start[i]));assert(Math.max(...motion)>.0001,row.id+' '+label+' must move actual weighted vertices');clips.push({label,name,duration:clip.duration,maxSampledSkinMotionMeters:Math.max(...motion)});mixer.stopAllAction();mixer.uncacheRoot(character);
 }
 const scalp=[];
 if(['chihiro','san','kiki','sophie','lin','ashitaka','howl'].includes(row.id)){
  character.updateMatrixWorld(true);const h=character.getObjectByName(row.headSocket).getWorldPosition(new THREE.Vector3()),offset=row.headProfile?.crownProbeOffsetMeters??.15,ray=new THREE.Raycaster(new THREE.Vector3(h.x,h.y+offset,h.z-2),new THREE.Vector3(0,0,1),0,3),hit=ray.intersectObject(character,true)[0];assert(hit,row.id+' crown check reaches source');const m=Array.isArray(hit.object.material)?hit.object.material[hit.face.materialIndex]:hit.object.material;assert(m.userData.G_materialClass==='hair'||m.name.includes('hair')||row.id==='sophie'&&m.name.includes('sophie_woven_hat'),row.id+' crown must be actual hair or original headwear, not exposed skin ('+m.name+' at '+JSON.stringify(hit.point)+')');scalp.push({material:m.name,classification:m.userData.G_materialClass??null,crownProbeOffsetMeters:offset});
 }
 if(row.id==='noface'){assert.equal(Object.keys(row.clips).length,7);assert(character.getObjectByName('NOFACE_MOUTH_SOCKET'));assert([...materials].some(m=>m.aoMap),'authored porcelain cavity occlusion must survive actual GLB export');}
 character.updateMatrixWorld(true);const eyeVisibility=[];
 if(row.id!=='gojo'){
  const pupilPoints=[];for(const mesh of skinned){if(![mesh.material].flat().some(m=>m.name.includes('G_pupil')))continue;for(let i=0;i<mesh.geometry.attributes.position.count;i++)pupilPoints.push(mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));}
  const centers=[pupilPoints.filter(p=>p.x>0),pupilPoints.filter(p=>p.x<0)].filter(points=>points.length).map(points=>points.reduce((a,p)=>a.add(p),new THREE.Vector3()).multiplyScalar(1/points.length));
  if(row.id==='kokushibo'){
   const head=character.getObjectByName(row.headSocket).getWorldPosition(new THREE.Vector3());for(const sign of[-1,1])for(const level of[-1,1])centers.push(new THREE.Vector3(sign*.060,head.y+level*.060,0));
  }
  for(const center of centers){const ray=new THREE.Raycaster(new THREE.Vector3(center.x,center.y,-10),new THREE.Vector3(0,0,1),0,20),hit=ray.intersectObject(character,true)[0];assert(hit,row.id+' actual eye ray');const m=Array.isArray(hit.object.material)?hit.object.material[hit.face.materialIndex]:hit.object.material;assert(/pupil|iris|eye_white|eyeball/.test(m.name)||row.id==='kokushibo'&&/kimetsu_two_(ivory|gold|ink)/.test(m.name),row.id+' actual eye must not be buried under skin/hair/clothes: '+m.name);eyeVisibility.push({center:[center.x,center.y],firstVisibleMaterial:m.name});}
 }
 records.push({id:row.id,meshes,triangles,bones,vertices,materials:materials.size,sourcePbrTextures:[...new Set([...materials].flatMap(m=>['map','roughnessMap','normalMap','aoMap'].map(k=>m[k]).filter(Boolean)))].map(t=>({name:t.name,width:t.image?.width,height:t.image?.height})),clips,scalp,eyeVisibility,scope:'Export integrity and skin-motion checks; this is not original-character likeness acceptance.'});
}
const report={passed:true,id:layout.id,sourceSha256:layout.sourceSha256,runtimeSha256:layout.runtimeSha256,runtimeBytes:bytes.length,characters:records.length,characterIds:records.map(r=>r.id),subset:!!subset,nativeClips:records.reduce((n,r)=>n+r.clips.length,0),loadedLibraryNativeClips:gltf.animations.length,loadedLibraryTriangles,triangles:records.reduce((n,r)=>n+r.triangles,0),records,userApproved:false,scope:'Actual G GLB parsed on CPU, original semantic props/creatures checked, UV/PBR/weights and real skinned-vertex motion tested. Source multi-angle art review remains separate.'};
fs.writeFileSync(path.join(folder,'geometry-verification.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,id:report.id,characters:report.characters,triangles:report.triangles,nativeClips:report.nativeClips,runtimeBytes:bytes.length}));
