import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const folder='assets/production/world-v1/cast-detail-h/'+process.argv[2];
const layout=JSON.parse(fs.readFileSync(folder+'/layout.json'));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
globalThis.self=globalThis;
globalThis.createImageBitmap=async blob=>{const b=Buffer.from(await blob.arrayBuffer());return{width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}};};
const bytes=fs.readFileSync(layout.runtime);assert.equal(hash(bytes),layout.runtimeSha256);assert.equal(hash(fs.readFileSync(layout.source)),layout.sourceSha256);
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
const records=[];
for(const row of layout.characters){
 const character=gltf.scene.getObjectByName(row.characterRoot);assert.ok(character);const meshes=[],materials=new Set();let triangles=0;
 character.traverse(n=>{if(!n.isMesh)return;assert.ok(n.isSkinnedMesh,n.name+' native skin');meshes.push(n);triangles+=(n.geometry.index?.count??n.geometry.attributes.position.count)/3;for(const m of[n.material].flat())materials.add(m);for(const key of['position','normal','uv','skinWeight'])for(const value of n.geometry.attributes[key].array)assert.ok(Number.isFinite(value),n.name+' finite '+key);const weight=n.geometry.attributes.skinWeight;for(let i=0;i<weight.count;i++)assert.ok(Math.abs(weight.getX(i)+weight.getY(i)+weight.getZ(i)+weight.getW(i)-1)<.001,n.name+' normalized skin');});
 for(const key of['headSocket','mouthSocket','handSocket'])if(row[key])assert.ok(character.getObjectByName(row[key]),key);
 for(const prop of Object.values(row.props??{}))assert.ok(gltf.scene.getObjectByName(prop.root),'original native prop template');
 const creatureClips=[];
 if(row.creature){
  const cub=gltf.scene.getObjectByName(row.creature.root);assert.ok(cub,'original cub root');let sample;cub.traverse(n=>{if(n.isSkinnedMesh&&!sample)sample=n;});assert.ok(sample);
  assert.equal(Object.keys(row.creature.clips).length,3);
  for(const [label,name]of Object.entries(row.creature.clips)){
   const clip=gltf.animations.find(c=>c.name===name);assert.ok(clip,'original cub '+label);const mix=new THREE.AnimationMixer(cub);mix.clipAction(clip).play();mix.setTime(0);cub.updateMatrixWorld(true);const i=Math.floor(sample.geometry.attributes.position.count*.37),before=sample.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(sample.matrixWorld);mix.setTime(clip.duration*.31);cub.updateMatrixWorld(true);const motion=sample.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(sample.matrixWorld).distanceTo(before);assert.ok(motion>.00001,'native cub '+label+' skin motion');creatureClips.push({label,name,duration:clip.duration,sampledSkinMotionMeters:motion});mix.stopAllAction();mix.uncacheRoot(cub);
  }
 }
 assert.ok([...materials].some(m=>m.map&&m.normalMap&&m.roughnessMap),'actual original UV/PBR maps');
 assert.ok([...materials].every(m=>m.emissiveIntensity===0||m.emissive.getHex()===0||(row.id==='calcifer'&&/H_calcifer_(orange_flame|inner_heat)/.test(m.name))),'face and eyes must not glow; only an authored fire envelope may emit');
 if(row.id==='nyanko')assert.ok([...materials].some(m=>m.name==='NYANKO_original_calico_coat'&&m.map.name==='NYANKO_H_reference_calico_paint'),'actual calico coat must not be erased into the accessory atlas');
 assert.equal(Object.keys(row.clips).length,['noface','nyanko','hagrid'].includes(row.id)?7:4);
 const clips=[];
 for(const [label,name]of Object.entries(row.clips)){
  const clip=gltf.animations.find(c=>c.name===name);assert.ok(clip&&clip.duration>.5,label);const mixer=new THREE.AnimationMixer(character);mixer.clipAction(clip).play();mixer.setTime(0);character.updateMatrixWorld(true);const before=meshes.map(n=>n.getVertexPosition(Math.floor(n.geometry.attributes.position.count*.37),new THREE.Vector3()).applyMatrix4(n.matrixWorld));mixer.setTime(clip.duration*.36);character.updateMatrixWorld(true);const motion=meshes.map((n,i)=>n.getVertexPosition(Math.floor(n.geometry.attributes.position.count*.37),new THREE.Vector3()).applyMatrix4(n.matrixWorld).distanceTo(before[i]));assert.ok(Math.max(...motion)>.0001,label+' must move actual weighted vertices');clips.push({label,name,duration:clip.duration,maximumSampledSkinMotionMeters:Math.max(...motion)});mixer.stopAllAction();mixer.uncacheRoot(character);
 }
 character.updateMatrixWorld(true);const rays=[];
 if(row.id==='noface')for(const [x,y]of[[-.107,1.943],[.107,1.943],[0,1.535]]){const ray=new THREE.Raycaster(new THREE.Vector3(x,y,-5),new THREE.Vector3(0,0,1));const hit=ray.intersectObject(character,true)[0];assert.ok(hit);const m=Array.isArray(hit.object.material)?hit.object.material[hit.face.materialIndex]:hit.object.material;assert.equal(m.name,'NOFACE_SHADOW_HANDS_AND_CAVITIES','real pierced mask aperture');rays.push({x,y,material:m.name});}
 if(row.id==='calcifer'){
  const ray=new THREE.Raycaster(new THREE.Vector3(0,.419,-5),new THREE.Vector3(0,0,1));const hit=ray.intersectObject(character,true)[0];assert.ok(hit,'actual fire mouth ray');const m=Array.isArray(hit.object.material)?hit.object.material[hit.face.materialIndex]:hit.object.material;assert.ok(m.name.includes('H_calcifer_nonemissive_mouth_cavity'),'fire mouth must remain visible in front of the actual fire envelope');rays.push({x:0,y:.419,material:m.name});
 }
 if(row.id==='kodama')for(const [x,depth,y]of row.authoredApertureCenters){
  const ray=new THREE.Raycaster(new THREE.Vector3(x,y,-5),new THREE.Vector3(0,0,1));const hit=ray.intersectObject(character,true)[0];assert.ok(hit,'actual asymmetric forest spirit aperture');const m=Array.isArray(hit.object.material)?hit.object.material[hit.face.materialIndex]:hit.object.material;assert.ok(m.name.includes('kodama_deep_holes'),'head reshaping must keep the real cut eye/mouth cavities visible');rays.push({x,y,material:m.name});
 }
 if(['jiji','totoro','totoro-small'].includes(row.id)){
  const prefix='C_'+row.id.replaceAll('-','_')+'_';const eye=meshes.find(m=>[m.material].flat().some(mat=>mat.name.includes(row.id==='jiji'?'H_jiji_warm_offwhite_sclera':'H_'+row.id+'_natural_nonemissive_eye_white')));assert.ok(eye,'real eye mesh');const head=character.getObjectByName(prefix+'Head');assert.ok(head);const clip=gltf.animations.find(c=>c.name===row.clips.idle);const mixer=new THREE.AnimationMixer(character);mixer.clipAction(clip).play();
  mixer.setTime(0);character.updateMatrixWorld(true);const blink=character.getObjectByName(prefix+'H_Blink_L');assert.ok(blink);const axis=new THREE.Vector3(0,1,0).transformDirection(blink.matrixWorld).transformDirection(head.matrixWorld.clone().invert());
  const eyeHeight=t=>{mixer.setTime(t);character.updateMatrixWorld(true);const inverse=head.matrixWorld.clone().invert();let min=Infinity,max=-Infinity;for(let i=0;i<eye.geometry.attributes.position.count;i++){const d=eye.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(eye.matrixWorld).applyMatrix4(inverse).dot(axis);min=Math.min(min,d);max=Math.max(max,d);}return max-min;};
  const open=eyeHeight(0),closed=eyeHeight(clip.duration*(row.id==='jiji'?.28:.33));assert.ok(open>row.height*.025&&closed<open*.18,'native blinking must flatten actual weighted eye vertices '+JSON.stringify({open,closed,scale:blink.scale.toArray()}));rays.push({nativeBlink:{openHeightInHeadSpace:open,closedHeightInHeadSpace:closed,ratio:closed/open}});mixer.stopAllAction();mixer.uncacheRoot(character);
  if(row.id!=='jiji')for(const side of['L','R'])assert.ok(meshes.some(m=>{const index=m.skeleton.bones.findIndex(b=>b.name===prefix+'H_Ear_'+side);if(index<0)return false;const si=m.geometry.attributes.skinIndex,sw=m.geometry.attributes.skinWeight;for(let v=0;v<si.count;v++)for(let component=0;component<4;component++)if(si.getComponent(v,component)===index&&sw.getComponent(v,component)>.25)return true;return false;}),'native ear must influence actual body vertices '+side);
 }
 const box=new THREE.Box3().setFromObject(character,true);const size=box.getSize(new THREE.Vector3());records.push({id:row.id,meshes:meshes.length,materials:[...materials].map(m=>({name:m.name,baseColor:m.color.toArray(),emissive:m.emissive.toArray(),emissiveIntensity:m.emissiveIntensity,roughness:m.roughness,map:m.map?.name,normal:m.normalMap?.name})),triangles,boundsGame:{min:box.min.toArray(),max:box.max.toArray(),size:size.toArray()},nominalHeight:row.height,clips,creatureClips,apertureRays:rays,userApproved:false});
}
const report={passed:true,source:layout.source,sourceSha256:layout.sourceSha256,runtime:layout.runtime,runtimeSha256:layout.runtimeSha256,runtimeBytes:bytes.length,scope:'Actual GLB source/UV/PBR/semantic-template/weighted-clip checks only, not a substitute for source visual review or user approval.',records,userApproved:false};
fs.writeFileSync(folder+'/geometry-verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({id:layout.id,passed:true,characters:records.map(r=>({id:r.id,triangles:r.triangles,nativeClips:r.clips.length,meshes:r.meshes})),runtimeBytes:bytes.length}));
