// Publish only Blender-rebaked rotation bytes; keep existing visual buffers.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {getRideSeatPose} from '../src/world-v1/game-rules.js';

const directory='assets/production/world-v1/common/coaster-motion-r2',build=JSON.parse(fs.readFileSync(directory+'/build-report.json','utf8'));
const runtime='assets/world-v1/rides/coaster.glb',layoutFile='assets/world-v1/rides/layout.json',productionFile='assets/production/world-v1/common/rides-layout.json';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),jsonHash=v=>sha(Buffer.from(JSON.stringify(v))),write=(file,value)=>fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n');
assert.equal(sha(fs.readFileSync(build.source)),build.sourceSha256);assert.equal(sha(fs.readFileSync(build.originalMaster)),build.originalMasterSha256);assert.equal(sha(fs.readFileSync(build.rotationExport)),build.rotationExportSha256);
const previousFile=`${directory}/history/coaster-${build.originalRuntimeSha256}.glb`,original=fs.readFileSync(previousFile);assert.equal(sha(original),build.originalRuntimeSha256);
function glb(bytes){const jsonLength=bytes.readUInt32LE(12),binHeader=20+jsonLength,binLength=bytes.readUInt32LE(binHeader);assert.equal(bytes.readUInt32LE(0),0x46546c67);assert.equal(bytes.readUInt32LE(binHeader+4),0x004e4942);return{bytes,json:JSON.parse(bytes.subarray(20,20+jsonLength)),binStart:binHeader+8,bin:bytes.subarray(binHeader+8,binHeader+8+binLength)};}
const old=glb(original),fresh=glb(fs.readFileSync(build.rotationExport)),patched=Buffer.from(original),allowed=new Uint8Array(original.length),rotationViews=new Set(),tracks=[];
function accessor(g,index){const a=g.json.accessors[index],v=g.json.bufferViews[a.bufferView];assert.equal(a.componentType,5126);const size={SCALAR:1,VEC3:3,VEC4:4}[a.type];assert(size);return{a,v,size,stride:v.byteStride||size*4,start:(v.byteOffset||0)+(a.byteOffset||0)};}
function values(g,index){const r=accessor(g,index),out=[];for(let i=0;i<r.a.count;i++)for(let k=0;k<r.size;k++)out.push(g.bin.readFloatLE(r.start+i*r.stride+k*4));return out;}
function channels(g,kind){const rows=[];for(const animation of g.json.animations)for(const c of animation.channels)if(c.target.path===kind)rows.push({name:g.json.nodes[c.target.node].name,sampler:animation.samplers[c.sampler]});return rows;}
const originalRotations=channels(old,'rotation'),freshRotations=channels(fresh,'rotation');assert.equal(originalRotations.length,4);
for(const track of originalRotations){
 const replacement=freshRotations.find(t=>t.name===track.name);assert(replacement,track.name);assert.deepEqual(values(old,track.sampler.input),values(fresh,replacement.sampler.input));
 const a=accessor(old,track.sampler.output),b=accessor(fresh,replacement.sampler.output);assert.equal(a.size,4);assert.equal(a.a.count,2161);assert.equal(a.a.count,b.a.count);assert.equal(track.sampler.interpolation,'LINEAR');rotationViews.add(a.a.bufferView);
 for(let i=0;i<a.a.count;i++){const target=old.binStart+a.start+i*a.stride,source=b.start+i*b.stride;fresh.bin.copy(patched,target,source,source+16);allowed.fill(1,target,target+16);}
 tracks.push({node:track.name,samples:a.a.count,patchedBytes:a.a.count*16});
}
// Translation/time bytes are independent of quaternion signs and must match
// the real fresh export, proving the original speed profile was not retimed.
for(const track of channels(old,'translation')){const replacement=channels(fresh,'translation').find(t=>t.name===track.name);assert(replacement);assert.deepEqual(values(old,track.sampler.input),values(fresh,replacement.sampler.input));assert.deepEqual(values(old,track.sampler.output),values(fresh,replacement.sampler.output));}
let changedBytes=0;for(let i=0;i<original.length;i++)if(original[i]!==patched[i]){changedBytes++;assert.equal(allowed[i],1,'Unexpected non-rotation byte change at '+i);}assert(changedBytes>0);
const next=glb(patched);assert.deepEqual(next.json,old.json);for(const[i,v]of old.json.bufferViews.entries())if(!rotationViews.has(i))assert.equal(sha(next.bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength)),sha(old.bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength)));

const native=JSON.parse(fs.readFileSync(directory+'/native-seat-poses.json','utf8')),ride=native.rides.coaster;assert.equal(ride.duration,90);assert.equal(ride.period,90);assert.equal(ride.seats.length,8);
const current=JSON.parse(fs.readFileSync(layoutFile,'utf8')),before=current.rides.coaster;
function poseScan(def){
 return def.seats.map(seat=>{let maxStepDegrees=0,maxAt=0,minForwardTangentDot=1;const q=new THREE.Quaternion(),prev=new THREE.Quaternion();
  for(let i=0;i<seat.samples.length;i++){
   const t=seat.samples[i].time,p=getRideSeatPose(def,seat.index,t);q.fromArray(p.rotation).normalize();if(i){const degrees=q.angleTo(prev)*180/Math.PI;if(degrees>maxStepDegrees){maxStepDegrees=degrees;maxAt=t;}}prev.copy(q);
   if(t>.02&&t<89.98){const a=getRideSeatPose(def,seat.index,t-.02).position,b=getRideSeatPose(def,seat.index,t+.02).position,tangent=new THREE.Vector3(b.x-a.x,b.y-a.y,b.z-a.z).normalize();minForwardTangentDot=Math.min(minForwardTangentDot,tangent.dot(new THREE.Vector3(p.forward.x,p.forward.y,p.forward.z)));}
  }return{seat:seat.id,maxStepDegrees,maxAt,minForwardTangentDot};
 });
}
const baselineLayout=JSON.parse(fs.readFileSync(`${directory}/history/layout-${build.originalLayoutSha256}.json`,'utf8'));
const beforeScan=poseScan(baselineLayout.rides.coaster),afterScan=poseScan(ride);assert.ok(afterScan.every(s=>s.maxStepDegrees<30&&s.minForwardTangentDot>.9));
const loader=new GLTFLoader();loader.register(()=>({name:'CPU_GEOMETRY_AUDIT',loadTexture:()=>Promise.resolve(new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1))}));
const gltf=await loader.parseAsync(patched.buffer.slice(patched.byteOffset,patched.byteOffset+patched.byteLength),'');const mixer=new THREE.AnimationMixer(gltf.scene);for(const clip of gltf.animations)mixer.clipAction(clip).play();
let maxFootError=0,maxEyeError=0,maxRotationErrorRadians=0;const hip=new THREE.Vector3(),eye=new THREE.Vector3(),up=new THREE.Vector3(),q=new THREE.Quaternion(),expectedQ=new THREE.Quaternion();
for(let n=0;n<=720;n++){
 const time=n*.125;mixer.setTime(time);gltf.scene.updateMatrixWorld(true);
 for(const seat of ride.seats){const pose=getRideSeatPose(ride,seat.index,time),seatNode=gltf.scene.getObjectByName(seat.id),eyeNode=gltf.scene.getObjectByName(seat.id.replace('seat-','eye-'));assert(seatNode&&eyeNode);seatNode.getWorldPosition(hip);seatNode.getWorldQuaternion(q);eyeNode.getWorldPosition(eye);up.set(0,1,0).applyQuaternion(q);
  const foot=hip.clone().addScaledVector(up,-.94);maxFootError=Math.max(maxFootError,foot.distanceTo(new THREE.Vector3(pose.position.x,pose.position.y,pose.position.z)));maxEyeError=Math.max(maxEyeError,eye.distanceTo(new THREE.Vector3(pose.eye.x,pose.eye.y,pose.eye.z)));maxRotationErrorRadians=Math.max(maxRotationErrorRadians,q.angleTo(expectedQ.fromArray(pose.rotation).normalize()));
 }
}
assert.ok(maxFootError<.002,'Foot drift '+maxFootError);assert.ok(maxEyeError<.002,'Eye drift '+maxEyeError);assert.ok(maxRotationErrorRadians<.001,'Rotation drift '+maxRotationErrorRadians);
const denseFoot=[],denseEye=[],nodes=ride.seats.map(s=>({index:s.index,hip:gltf.scene.getObjectByName(s.id),eye:gltf.scene.getObjectByName(s.id.replace('seat-','eye-'))}));let worstFoot={error:0},worstEye={error:0};
for(let frame=0;frame<=10800;frame++){
 const time=frame/120;mixer.setTime(time);gltf.scene.updateMatrixWorld(true);
 for(const n of nodes){const pose=getRideSeatPose(ride,n.index,time);n.hip.getWorldPosition(hip);n.hip.getWorldQuaternion(q);n.eye.getWorldPosition(eye);up.set(0,1,0).applyQuaternion(q);const footError=hip.clone().addScaledVector(up,-.94).distanceTo(new THREE.Vector3(pose.position.x,pose.position.y,pose.position.z)),eyeError=eye.distanceTo(new THREE.Vector3(pose.eye.x,pose.eye.y,pose.eye.z));denseFoot.push(footError);denseEye.push(eyeError);if(footError>worstFoot.error)worstFoot={time,seat:n.index,error:footError};if(eyeError>worstEye.error)worstEye={time,seat:n.index,error:eyeError};}
}
assert.ok(worstFoot.error<.02,'Interstitial foot drift '+worstFoot.error);assert.ok(worstEye.error<.02,'Interstitial eye drift '+worstEye.error);denseFoot.sort((a,b)=>a-b);denseEye.sort((a,b)=>a-b);
const interstitial={stepSeconds:1/120,samples:denseFoot.length,worstFoot,worstEye,footP95:denseFoot[Math.floor(denseFoot.length*.95)],eyeP95:denseEye[Math.floor(denseEye.length*.95)],scope:'Actual runtime GLB hierarchy versus getRideSeatPose at every 1/120 second, including times between table entries.'};

// Only after source, byte preservation, full-table motion and actual GLB
// hierarchy checks pass do we replace the one runtime ride and its pose table.
const digest=sha(patched);if(sha(fs.readFileSync(runtime))!==digest)fs.writeFileSync(runtime,patched);if(fs.existsSync(runtime+'.gz')){const oldGzip=fs.readFileSync(runtime+'.gz'),target=`${directory}/history/coaster-${sha(oldGzip)}.glb.gz`;if(!fs.existsSync(target))fs.copyFileSync(runtime+'.gz',target);}const compressed=gzipSync(patched,{level:6,mtime:0});if(!fs.existsSync(runtime+'.gz')||!fs.readFileSync(runtime+'.gz').equals(compressed))fs.writeFileSync(runtime+'.gz',compressed);
const otherRideHashes=Object.fromEntries(Object.entries(current.rides).filter(([id])=>id!=='coaster').map(([id,value])=>[id,jsonHash(value)]));
for(const key of ['duration','period','sampleStep','startFrame','endFrame','fps'])assert.equal(before[key],ride[key]);
current.rides.coaster={...before,seats:ride.seats,sampling:ride.sampling,source:build.source,sourceSha256:build.sourceSha256,sha256:digest,motionRevision:'quaternion-hemisphere-r2',sourceInterpolation:ride.sourceInterpolation};
current.derivedRideSources={...current.derivedRideSources,coaster:{path:build.source,sha256:build.sourceSha256,revision:'quaternion-hemisphere-r2'}};write(layoutFile,current);
const production=JSON.parse(fs.readFileSync(productionFile,'utf8')),prodBefore=sha(fs.readFileSync(productionFile)),history=`${directory}/history/production-layout-${prodBefore}.json`;if(!fs.existsSync(history))fs.copyFileSync(productionFile,history);
const row=production.rides.find(r=>r.id==='coaster');Object.assign(row,{sha256:digest,bytes:patched.length,source:build.source,sourceSha256:build.sourceSha256,motionRevision:'quaternion-hemisphere-r2'});write(productionFile,production);
const reloaded=JSON.parse(fs.readFileSync(layoutFile,'utf8'));for(const[id,hash]of Object.entries(otherRideHashes))assert.equal(jsonHash(reloaded.rides[id]),hash);assert.equal(sha(fs.readFileSync(build.originalMaster)),build.originalMasterSha256);
const report={checkedAt:new Date().toISOString(),passed:true,source:build.source,sourceSha256:build.sourceSha256,originalMaster:build.originalMaster,originalMasterSha256:build.originalMasterSha256,originalMasterUnchanged:true,runtime:{path:runtime,sha256:digest,bytes:patched.length},tracks,changedBytes,nonRotationBytesUnchanged:true,jsonGeometryMaterialImageDescriptorsUnchanged:true,allNonRotationBufferViewsUnchanged:true,locationAndTimeAccessorsEqualToBlenderExport:true,otherRideDefinitionsUnchanged:true,durationSeconds:90,laps:2,sourceRepairs:build.repairs,beforeScan,afterScan,sampling:ride.sampling,glbSeatEyeChecks:{times:721,seats:8,samples:5768,maxFootErrorMetres:maxFootError,maxEyeErrorMetres:maxEyeError,maxRotationErrorRadians},interstitial,gpuRendered:false,scope:'Actual Blender source repair and real Blender transform export; only the existing runtime rotation bytes are replaced. This is CPU mathematical/export verification, not browser visual acceptance. Original geometry, materials, image payloads, translation, track and speed timing are retained. The nonuniform authority table includes all original location/rotation key times to avoid interpolating across a speed-curve knot.'};
write(directory+'/report.json',report);write('output/world-v1-coaster-motion-r2-verification.json',report);write('output/world-v1-coaster-interstitial-verification.json',{checkedAt:report.checkedAt,...interstitial});console.log(JSON.stringify(report,null,2));
