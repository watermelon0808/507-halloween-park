import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const root=path.resolve(import.meta.dirname,'..');
const folder=path.join(root,'assets/production/world-v1/parade-cast-f/academy-cast');
const layout=JSON.parse(fs.readFileSync(path.join(folder,'layout.json')));
globalThis.self=globalThis;
globalThis.createImageBitmap=async blob=>{
 const b=Buffer.from(await blob.arrayBuffer());
 return {width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}};
};
const bytes=fs.readFileSync(path.join(root,layout.runtime));
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
gltf.scene.updateMatrixWorld(true);
const rows=[];
for(const [id,h,x,y,n]of [['fawkes',1.4,.068,.81,.18],['buckbeak',1.85,.073,.91,.405]]){
 const row=layout.characters.find(r=>r.id===id),obj=gltf.scene.getObjectByName(row.characterRoot);
 obj.traverse(n=>{if(n.isSkinnedMesh)n.skeleton.update();});
 for(const side of [-1,1]){
  const target=new THREE.Vector3(side*x*h,y*h,-n*h);
  const ray=new THREE.Raycaster(target.clone().add(new THREE.Vector3(0,0,-1)),new THREE.Vector3(0,0,1),0,1.5);
  const hit=ray.intersectObject(obj,true)[0];
  assert.ok(hit,`${id} eye ${side} visible geometry`);
  const material=Array.isArray(hit.object.material)?hit.object.material[hit.face.materialIndex]:hit.object.material;
  assert.ok(/(?:iris|ink)/.test(material.name),`${id} eye ${side} must precede head surface, found ${material.name}`);
  rows.push({id,side,material:material.name,distance:hit.distance});
 }
}
const report={passed:true,sourceSha256:layout.sourceSha256,runtimeSha256:layout.runtimeSha256,scope:'Actual exported eye centre ray visibility from the front; prevents hidden pupils behind head surfaces. Shape and expression are separately source-image reviewed.',rows};
fs.writeFileSync(path.join(folder,'eye-visibility-verification.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));
