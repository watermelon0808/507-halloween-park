import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import * as THREE from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const root=path.resolve(import.meta.dirname,'..'),folder=path.join(root,'assets/production/world-v1/parade-cast-f',process.argv[2]??'haku-longbody-02'),layout=JSON.parse(fs.readFileSync(path.join(folder,'layout.json')));
globalThis.self=globalThis;globalThis.createImageBitmap=async blob=>{const p=Buffer.from(await blob.arrayBuffer());return{width:p.readUInt32BE(16),height:p.readUInt32BE(20),close(){}};};
const bytes=fs.readFileSync(path.join(root,layout.runtime)),gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
const row=layout.characters.find(c=>c.id==='haku'),character=gltf.scene.getObjectByName(row.characterRoot);let body=null;const joints=[];
character.traverse(o=>{if(o.isMesh&&[o.material].flat().some(m=>m.name.includes('haku_long_pearl_fur')))body=o;if(o.isBone&&(o.name==='C_haku_Spine'||o.name.startsWith('C_haku_Segment_')))joints.push(o);});
assert(body?.isSkinnedMesh);assert.equal(joints.length,26);assert(row.boundsNative.max[1]-row.boundsNative.min[1]>11,'actual source span must retain the long flying-serpent silhouette');
const ids=Array.from({length:48},(_,i)=>Math.round(i*(body.geometry.attributes.position.count-1)/47));
function samples(){gltf.scene.updateMatrixWorld(true);return ids.map(i=>body.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(body.matrixWorld));}
const records=[];
for(const[name,id]of Object.entries(row.clips)){
 const mixer=new THREE.AnimationMixer(character),clip=gltf.animations.find(c=>c.name===id);mixer.clipAction(clip).play();mixer.setTime(0);const start=samples();mixer.setTime(clip.duration*.31);const middle=samples();mixer.setTime(clip.duration-.00001);const end=samples();
 const distances=start.map((p,i)=>p.distanceTo(middle[i])),motion=distances.reduce((s,n)=>s+n,0)/distances.length,seam=Math.max(...start.map((p,i)=>p.distanceTo(end[i])));
 assert(motion>.004,name+' must deform the weighted long body, not only animate unweighted bones');assert(seam<.012,name+' must return continuously at the loop/recovery seam');
 assert(middle.every(p=>[p.x,p.y,p.z].every(Number.isFinite)),name+' finite skin pose');records.push({name,duration:clip.duration,meanSampledBodyMotionMeters:motion,endSeamMeters:seam});mixer.stopAllAction();mixer.uncacheRoot(character);
}
const report={passed:true,batch:layout.id,sourceSha256:layout.sourceSha256,runtimeSha256:layout.runtimeSha256,bodyChainBones:joints.length,sourceLongitudinalSpanMeters:row.boundsNative.max[1]-row.boundsNative.min[1],skinSamples:ids.length,records,scope:'Actual exported SkinnedMesh vertices CPU sampled across four native clips; long source bounds, weighted-body motion and loop/recovery seam checked. Actual source images and final user likeness are separate.'};
fs.writeFileSync(path.join(folder,'longbody-motion-verification.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
