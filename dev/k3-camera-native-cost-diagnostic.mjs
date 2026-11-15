import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {loadCameraDiagnosticScene} from './k3-camera-cpu-scene.mjs';

const option=name=>{const i=process.argv.indexOf(name);return i<0?null:process.argv[i+1];},frozen=path.resolve(option('--frozen')||'.runtime/world-v1-published/20261115K3'),capturePath=option('--capture')||'output/K3-native-prewarm-local-wall-round1.txt',outputPath=option('--output')||'output/K3-native-camera-cost-diagnostic.json';
const capture=JSON.parse((await fs.readFile(capturePath,'utf8')).split(/\r?\n/).find(l=>l.startsWith('{'))),requested=(option('--frames')||'22801.9,23081.1,28689.4,32843.5').split(',').map(Number),selected=new Set(requested.map(at=>capture.frames.reduce((best,f,i)=>Math.abs(f.at-at)<Math.abs(capture.frames[best].at-at)?i:best,0))),last=Math.max(...selected);
const pins=capture.sourceMetadata.performanceFixesK3.sourceSha256;
for(const file of ['src/world-v1/chase-camera.js','src/world-v1/camera-comfort.js','src/world-v1/camera-raycast.js','src/world-v1/scene.js','src/world-v1/terrain-rules.js'])assert.equal(createHash('sha256').update(await fs.readFile(path.join(frozen,file))).digest('hex'),pins[file],file);
const [{createChaseCameraProbe},{getGroundSurface,getBaseTerrainCacheStats},{isCameraObstacle}]=await Promise.all(['chase-camera.js','terrain-rules.js','ride-camera.js'].map(file=>import(pathToFileURL(path.join(frozen,'src/world-v1',file)).href)));
const parsed=await loadCameraDiagnosticScene({frozenRoot:frozen,capture}),probe=createChaseCameraProbe(),head=new THREE.Vector3(),target=new THREE.Vector3(),direction=new THREE.Vector3(),euler=new THREE.Euler(0,0,0,'YXZ'),cameraPosition=new THREE.Vector3(...capture.before.camera.position),floorPoint={x:0,y:0,z:0},floorOptions={layer:'ground',maxStep:0},originalIntersect=THREE.Raycaster.prototype.intersectObjects;
const genericIndexes=process.argv.includes('--generic-indexes');
if(genericIndexes){
 const groups=new Map();for(const mesh of new Set([...parsed.occluders,...parsed.modeOccluders.day,...parsed.modeOccluders.night])){const id=parsed.assetOf.get(mesh);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(mesh);}
 for(const[assetId,meshes]of groups)await parsed.acceleration.prepare(meshes,{assetId});
}
let profile=null,stateIndex=0,side=0,lastTime=capture.before.camera.time;const records=[],trace=[],sourceCount=parsed.candidates.length;
THREE.Raycaster.prototype.intersectObjects=function(objects,recursive,out){
 if(!profile)return originalIntersect.call(this,objects,recursive,out);const original=new Map();
 profile.rays.push({origin:this.ray.origin.toArray(),direction:this.ray.direction.toArray(),near:this.near,far:this.far});
 for(const mesh of objects){const picker=mesh.raycast;original.set(mesh,picker);mesh.raycast=function(ray,hits){const start=performance.now(),before=hits.length;try{return picker.call(this,ray,hits);}finally{let r=profile.meshes.get(this);if(!r){r={assetId:parsed.assetOf.get(this),name:this.name,type:this.type,instances:this.isInstancedMesh?this.count:1,trianglesPerInstance:(this.geometry.index?.count??this.geometry.attributes.position.count)/3,calls:0,hits:0,milliseconds:0};profile.meshes.set(this,r);}r.calls++;r.hits+=hits.length-before;r.milliseconds+=performance.now()-start;}};}
 const start=performance.now();try{return originalIntersect.call(this,objects,recursive,out);}finally{profile.intersectObjectsMs+=performance.now()-start;for(const[mesh,picker]of original)mesh.raycast=picker;}
};
console.log(JSON.stringify({stage:'scene-ready',parsedMs:parsed.parseMs,sourceCandidates:sourceCount,visible:parsed.candidates.filter(m=>isCameraObstacle(m)).length,nativeExpected:capture.nearModel.camera.collision,loadedAssets:parsed.sourceAssets.length}));
try{
 for(let i=0;i<=last;i++){
  const f=capture.frames[i],dt=i?(f.at-capture.frames[i-1].at)/1000:1/60,time=f.motion.prediction.requestedTime;
  while(stateIndex+1<capture.states.length&&capture.states[stateIndex+1].at<=f.at)stateIndex++;
  const a=capture.states[stateIndex],b=capture.states[Math.min(stateIndex+1,capture.states.length-1)],t=Math.max(0,Math.min(1,(f.at-a.at)/Math.max(1,b.at-a.at))),yaw=THREE.MathUtils.lerp(a.yaw||0,b.yaw||0,t),body=f.motion.position,shown=f.motion.presentation;
  parsed.updatePose(lastTime,cameraPosition);parsed.updateIndoorPose(dt,time,shown);lastTime=time;
  head.set(shown.x,shown.y+1.65,shown.z);target.copy(head).add(new THREE.Vector3(Math.cos(yaw)*.82,0,-Math.sin(yaw)*.82));direction.set(0,0,-1).applyEuler(euler.set(.12,yaw,0));
  const measure=selected.has(i);if(measure)profile={meshes:new Map(),rays:[],intersectObjectsMs:0,floorCalls:0,floorMs:0,layerMs:0,baseBefore:getBaseTerrainCacheStats()};
  const layerAt=performance.now();floorOptions.layer=getGroundSurface(body)?.layer||'ground';floorPoint.y=body.y+6;if(profile)profile.layerMs=performance.now()-layerAt;
  const floor=q=>{floorPoint.x=q.x;floorPoint.z=q.z;if(!profile)return getGroundSurface(floorPoint,floorOptions)?.height;const start=performance.now();try{return getGroundSurface(floorPoint,floorOptions)?.height;}finally{profile.floorMs+=performance.now()-start;profile.floorCalls++;}};
  const start=performance.now(),result=probe.sample({target,anchor:head,direction,distance:5.5,lift:.55,scale:1,side,dt,reset:i===0,continuous:true,sampleFloor:floor,occluders:parsed.candidates}),elapsed=performance.now()-start;side=result.angle;cameraPosition.copy(result.position);
  const native=f.motion.cameraCollision,stats=probe.stats();trace.push({at:f.at,phase:f.phase,cpuMs:elapsed,cameraErrorMetres:cameraPosition.distanceTo(new THREE.Vector3(...f.camera)),position:cameraPosition.toArray(),angle:result.angle,allowed:result.allowed,softOccluders:result.softOccluders.map(m=>m.name).sort(),safetyClamped:stats.safetyClamped,raycasts:stats.raycasts,floorSamples:stats.floorSamples,nativeRaycasts:native.raycasts,nativeFloorSamples:native.floorSamples});
  if(measure){const meshes=[...profile.meshes.values()].sort((a,b)=>b.milliseconds-a.milliseconds),meshTotal=meshes.reduce((s,r)=>s+r.milliseconds,0),record={at:f.at,phase:f.phase,body,presentation:shown,yaw,pitch:.12,position:cameraPosition.toArray(),nativeCamera:f.camera,cameraErrorMetres:trace.at(-1).cameraErrorMetres,nativeCounts:native,replayCounts:stats,helperMs:elapsed,layerLookupMs:profile.layerMs,floorMs:profile.floorMs,floorCalls:profile.floorCalls,meshRaycastMs:meshTotal,intersectObjectsMs:profile.intersectObjectsMs,remainingHelperMs:elapsed-profile.floorMs-meshTotal,layer:floorOptions.layer,baseTerrainCacheBefore:profile.baseBefore,baseTerrainCacheAfter:getBaseTerrainCacheStats(),rays:profile.rays,meshes};records.push(record);console.log(JSON.stringify({stage:'sample',at:f.at,phase:f.phase,helperMs:elapsed,floorMs:profile.floorMs,meshMs:meshTotal,positionError:record.cameraErrorMetres,raycasts:[native.raycasts,stats.raycasts],floorSamples:[native.floorSamples,stats.floorSamples],top:meshes.slice(0,3)}));profile=null;}
 }
 const report={checkedAt:new Date().toISOString(),scope:'CPU-only reconstruction of all source assets listed by a native local browser snapshot, with real frozen glTF triangles and the actual frozen getGroundSurface callback. No browser/GPU/FPS or WAN measurement. Mesh profiling wraps calls only after the production broad-phase prepared its bounds; wrappers are restored immediately. Real floor uses body height+6, selected ground layer and maxStep0; does not invoke world colliders or getWorldSurface.',indexMode:genericIndexes?'generic-static-mesh-8192':'historical-five-mesh',frozen,capturePath,runtimeSourceEdited:false,sourceCandidates:sourceCount,nativeExpectedCandidates:capture.nearModel.camera.collision,sourceAssets:parsed.sourceAssets,templateSourceAssets:parsed.templateSourceAssets,skipped:parsed.skipped,limitations:[...parsed.limitations,'Yaw is interpolated from sparse native snapshots; native-vs-replay differences must not be confused with a same-input index-policy comparison.'],productionIndexStats:parsed.acceleration.stats(),records,trace,sourcePins:pins};
 await fs.writeFile(outputPath,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({stage:'complete',outputPath,records:records.length,maxCameraError:Math.max(...trace.map(r=>r.cameraErrorMetres))}));
}finally{THREE.Raycaster.prototype.intersectObjects=originalIntersect;parsed.dispose();}
