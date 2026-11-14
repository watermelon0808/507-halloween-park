import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';import * as THREE from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const root=path.resolve(import.meta.dirname,'..'),folder=path.resolve(root,'assets/production/world-v1/parade-cast-f',process.argv[2]??'first-02'),meta=JSON.parse(fs.readFileSync(path.join(folder,'layout.json'))),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
globalThis.self=globalThis;globalThis.createImageBitmap=async blob=>{const b=Buffer.from(await blob.arrayBuffer());assert.equal(b.subarray(1,4).toString(),'PNG');return{width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}};};
const source=fs.readFileSync(path.join(root,meta.source)),bytes=fs.readFileSync(path.join(root,meta.runtime));assert.equal(sha(source),meta.sourceSha256);assert.equal(sha(bytes),meta.runtimeSha256);
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),''),records=[];
for(const row of meta.characters){
 const obj=gltf.scene.getObjectByName(row.characterRoot),rig=gltf.scene.getObjectByName(row.rig);assert.ok(obj&&rig,row.id+' source root and rig');assert.ok(obj.getObjectByName(row.headSocket)&&obj.getObjectByName(row.mouthSocket),row.id+' actual sockets');assert.ok(row.matchingFeatures.length>=3&&row.referenceImages.length);
 let meshes=0,triangles=0,bones=0,materials=new Set(),positions=[],skinChecks=0;
 obj.traverse(n=>{if(n.isBone)bones++;if(!n.isMesh)return;assert.ok(n.isSkinnedMesh,row.id+' unskinned body');const g=n.geometry;meshes++;triangles+=(g.index?.count??g.attributes.position.count)/3;positions.push(Buffer.from(g.attributes.position.array.buffer));assert.ok(g.attributes.uv,row.id+' UV');assert.ok(g.attributes.normal,row.id+' normals');const w=g.attributes.skinWeight;assert.ok(w);for(let i=0;i<w.count;i++){assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<.001,row.id+' normalized skin');skinChecks++;}for(const attribute of['position','normal','uv'])for(const value of g.attributes[attribute].array)assert.ok(Number.isFinite(value),row.id+' finite '+attribute);for(const m of Array.isArray(n.material)?n.material:[n.material]){materials.add(m);assert.ok(m.map&&m.roughnessMap&&m.normalMap,row.id+' actual PBR images');}});
 assert.ok(triangles>400&&meshes>1&&bones>=7,row.id+' real multi-part rig');
 const clips=[];for(const[name,id]of Object.entries(row.clips)){
  const c=gltf.animations.find(a=>a.name===id);assert.ok(c&&c.duration>1,row.id+' '+name+' native clip');const mixer=new THREE.AnimationMixer(obj),bone=obj.getObjectByName(rig.children.find(n=>n.isBone)?.name??'');
  const transforms=[];obj.traverse(n=>{if(n.isBone)transforms.push({node:n,p:n.position.clone(),q:n.quaternion.clone(),s:n.scale.clone()});});mixer.clipAction(c).play();mixer.setTime(c.duration*.27);obj.updateMatrixWorld(true);
  const changed=transforms.filter(x=>x.node.position.distanceTo(x.p)>1e-5||x.node.quaternion.angleTo(x.q)>1e-5||x.node.scale.distanceTo(x.s)>1e-5).length;assert.ok(changed>0,row.id+' '+name+' cannot be all-zero');clips.push({name,duration:c.duration,animatedBones:changed});mixer.stopAllAction();mixer.uncacheRoot(obj);
 }
 gltf.scene.updateMatrixWorld(true);const mouth=obj.getObjectByName(row.mouthSocket).getWorldPosition(new THREE.Vector3());assert.ok(mouth.y>0&&mouth.y<row.height*1.2,row.id+' mouth height');
 if(['lin','chihiro','ashitaka','san','kiki','howl'].includes(row.id)){
  const head=obj.getObjectByName(row.headSocket).getWorldPosition(new THREE.Vector3()),ray=new THREE.Raycaster(new THREE.Vector3(head.x,head.y+.11,head.z-2),new THREE.Vector3(0,0,1),0,3);const hit=ray.intersectObject(obj,true)[0];assert.ok(hit,row.id+' scalp ray must reach geometry');const mat=Array.isArray(hit.object.material)?hit.object.material[hit.face.materialIndex]:hit.object.material;assert.ok(mat.name.includes(row.id+'_hair'),row.id+' actual upper scalp must have hair in front of skin, not a bald band ('+mat.name+')');
 }
 const eyeVisibility=[];
 if(['tanjiro','nezuko','zenitsu','giyu','rengoku','shinobu','muzan','akaza','douma','kokushibo','tamayo','yushiro','yuji','megumi','nobara','sukuna','mahito','yuta'].includes(row.id)){
  const head=obj.getObjectByName(row.headSocket).getWorldPosition(new THREE.Vector3());
  for(const side of[-1,1]){const ray=new THREE.Raycaster(new THREE.Vector3(side*.043,head.y+.008,-2),new THREE.Vector3(0,0,1),0,3),hit=ray.intersectObject(obj,true)[0];assert.ok(hit,row.id+' actual eye ray reaches the face');const mat=Array.isArray(hit.object.material)?hit.object.material[hit.face.materialIndex]:hit.object.material;assert.ok(!mat.name.toLowerCase().includes('hair'),row.id+' eye '+side+' must not be hidden by hair ('+mat.name+')');eyeVisibility.push({side,firstMaterial:mat.name,surfaceZ:hit.point.z});}
 }
 if(row.id==='gojo'){
  const head=obj.getObjectByName(row.headSocket).getWorldPosition(new THREE.Vector3());
  for(const side of[-1,1]){const ray=new THREE.Raycaster(new THREE.Vector3(side*.043,head.y+.008,-2),new THREE.Vector3(0,0,1),0,3),hit=ray.intersectObject(obj,true)[0];assert.ok(hit&&hit.point.z<-.105,'gojo cloth blindfold must physically cover the protruding eyeballs');}
 }
 records.push({id:row.id,meshes,triangles,bones,materials:materials.size,skinChecks,eyeVisibility,geometrySha256:sha(Buffer.concat(positions)),clips,headSocket:row.headSocket,mouthSocket:row.mouthSocket});
}
assert.equal(new Set(records.map(r=>r.geometrySha256)).size,records.length,'distinct geometry, not recolored duplicates');
const report={passed:true,batch:meta.id,scope:'Actual exported glTF parsed, normalized skin weights, UV/PBR image nodes, socket height, CPU AnimationMixer changes for every native clip. PNG adapter validates headers/dimensions only; actual source renders are separately reviewed.',characters:records.length,triangles:records.reduce((s,r)=>s+r.triangles,0),meshes:records.reduce((s,r)=>s+r.meshes,0),nativeClips:records.reduce((s,r)=>s+r.clips.length,0),runtimeBytes:bytes.length,sourceSha256:meta.sourceSha256,runtimeSha256:meta.runtimeSha256,records};
fs.writeFileSync(path.join(folder,'geometry-verification.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,batch:report.batch,characters:report.characters,triangles:report.triangles,meshes:report.meshes,nativeClips:report.nativeClips,runtimeBytes:bytes.length}));
