import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {createChaseCameraProbe,isNearHeadSoftCameraHit} from '../src/world-v1/chase-camera.js';
import {createCameraComfortOrientation} from '../src/world-v1/camera-comfort.js';
import {createCameraRaycastAcceleration,markCameraRaycaster,CAMERA_RAYCAST_TARGETS} from '../src/world-v1/camera-raycast.js';
import {freezeAuthoredMatrices} from '../src/world-v1/authored-transforms.js';
import {isCameraObstacle} from '../src/world-v1/ride-camera.js';

// No browser, services or GPU: dimensions-only image decoding, real GLTFLoader
// geometry/transforms and exact arrival-gate triangles from the frozen build.
const frozen=path.resolve('.runtime/world-v1-published/20261115K3'),nativeFetch=globalThis.fetch;
const argument=name=>{const i=process.argv.indexOf(name);return i<0?null:process.argv[i+1];},diagnostic=process.argv.includes('--diagnostic'),verifyWindow=process.argv.includes('--verify-window'),verifyEquivalence=process.argv.includes('--verify-equivalence'),captureNames=argument('--capture')?[argument('--capture')]:['K3-native-K3-local-wall-round1.txt','K3-native-K3-local-wall-round2.txt'];
let frozenProbeFactory=null,frozenOrientationFactory=null,frozenHelperSha256=null;
if(process.argv.includes('--compare-frozen')){
 const helper=path.join(frozen,'src/world-v1/chase-camera.js'),source=await fs.readFile(helper,'utf8');frozenHelperSha256=createHash('sha256').update(source).digest('hex');
 const remapped=source.replace(/from 'three'/g,`from '${import.meta.resolve('three')}'`).replace(/from '(\.\/[^']+)'/g,(_,relative)=>`from '${relative==='./camera-raycast.js'?pathToFileURL(path.resolve('src/world-v1/camera-raycast.js')).href:pathToFileURL(path.resolve(path.dirname(helper),relative)).href}'`);
 frozenProbeFactory=(await import('data:text/javascript;base64,'+Buffer.from(remapped).toString('base64'))).createChaseCameraProbe;
 frozenOrientationFactory=(await import(pathToFileURL(path.join(frozen,'src/world-v1/camera-comfort.js')).href)).createCameraComfortOrientation||null;
}
globalThis.self=globalThis;globalThis.ProgressEvent=class{constructor(type,values){this.type=type;Object.assign(this,values);}};
globalThis.fetch=async input=>{const url=typeof input==='string'?input:input.url;if(url.startsWith('blob:'))return nativeFetch(input);const file=fileURLToPath(url);assert.ok(path.resolve(file).startsWith(frozen+path.sep));const b=await fs.readFile(file);return new Response(b,{headers:{'Content-Length':String(b.length)}});};
globalThis.createImageBitmap=async blob=>{const b=Buffer.from(await blob.arrayBuffer());let width,height;if(b[0]===137){width=b.readUInt32BE(16);height=b.readUInt32BE(20);}else if(b.readUInt16BE(0)===0xffd8)for(let at=2;at<b.length;){if(b[at++]!==255)continue;const marker=b[at++];if(marker===0xd8||marker===0xd9)continue;const n=b.readUInt16BE(at);if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){height=b.readUInt16BE(at+3);width=b.readUInt16BE(at+5);break;}at+=n;}assert.ok(width&&height);return{width,height,close(){}};};
const world=JSON.parse(await fs.readFile(path.join(frozen,'assets/world-v1/world.json'),'utf8')),sourceAssets=[],occluders=[],loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),nearby=new THREE.Box3(new THREE.Vector3(-10,0,-10),new THREE.Vector3(25,20,85));
for(const id of ['arrival-landmarks','common','street-common','terrain-structures']){
 const info=world.assets.find(a=>a.id===id),bytes=await fs.readFile(path.join(frozen,info.url.slice(1)));assert.equal(createHash('sha256').update(bytes).digest('hex'),info.sha256);sourceAssets.push(info);
 const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),pathToFileURL(path.join(frozen,path.dirname(info.url.slice(1)))+path.sep).href);gltf.scene.updateMatrixWorld(true);freezeAuthoredMatrices(gltf.scene);
 gltf.scene.traverse(n=>{if(!n.isMesh)return;let permitted=true;for(let p=n;p;p=p.parent)if(p.userData.runtime_camera_occluder===false||p.userData.w1_occluder===false)permitted=false;if(permitted&&![n.material].flat().some(m=>m.transmission>.3||m.transparent)&&isCameraObstacle(n)&&new THREE.Box3().setFromObject(n).intersectsBox(nearby)){n.userData.fixtureAsset=id;occluders.push(n);}});
}
// Broader offline indexing only accelerates this diagnostic. Production scene
// registration remains restricted to the two measured arrival-gate meshes.
const nativePickers=new Map(occluders.map(mesh=>[mesh,mesh.raycast])),acceleration=createCameraRaycastAcceleration({yieldTask:async()=>{}});await acceleration.prepare(occluders,{assetId:'offline-entrance-fixture'});
const indexedPickers=new Map(occluders.filter(mesh=>mesh.raycast!==nativePickers.get(mesh)).map(mesh=>[mesh,mesh.raycast]));
function productionPicking(enabled,previous=false){const targets=previous?['ARRIVAL_arrival-gate_shared_1','ARRIVAL_arrival-gate_shared_11']:Object.values(CAMERA_RAYCAST_TARGETS).flat();for(const[mesh,picker]of indexedPickers)mesh.raycast=enabled&&!targets.includes(mesh.name)?nativePickers.get(mesh):picker;}
const meshProfiles={},originalIntersectObjects=THREE.Raycaster.prototype.intersectObjects;let meshProfileName=null;
if(process.argv.includes('--profile-meshes'))THREE.Raycaster.prototype.intersectObjects=function(objects,recursive,target){
 if(!meshProfileName)return originalIntersectObjects.call(this,objects,recursive,target);const originals=new Map(),profile=meshProfiles[meshProfileName]||(meshProfiles[meshProfileName]={});
 for(const mesh of objects){const original=mesh.raycast;originals.set(mesh,original);mesh.raycast=function(ray,hits){const at=performance.now(),before=hits.length;try{return original.call(this,ray,hits);}finally{const row=profile[this.name]||(profile[this.name]={asset:this.userData.fixtureAsset,triangles:(this.geometry.index?.count??this.geometry.attributes.position.count)/3,calls:0,hits:0,milliseconds:0});row.calls++;row.hits+=hits.length-before;row.milliseconds+=performance.now()-at;}};}
 try{return originalIntersectObjects.call(this,objects,recursive,target);}finally{for(const[mesh,original]of originals)mesh.raycast=original;}
};
const visibilityRay=markCameraRaycaster(new THREE.Raycaster());visibilityRay.layers.enable(31);
const detailedVisibilityRay=new THREE.Raycaster();detailedVisibilityRay.layers.enable(31);
function historicalArm(current,desired,dt){if(!Number.isFinite(current)||desired<current-.03)return desired;return current+Math.max(0,desired-current)*(1-Math.exp(-dt*6));}
function actualSteps(frames){let max=0,worst=null,maxRotationRadians=0,maxRotationRadiansPerSecond=0;for(let i=1;i<frames.length;i++){const a=frames[i-1],b=frames[i],dt=(b.at-a.at)/1000;if(dt>.07||dt<=0)continue;const step=Math.hypot(...b.camera.map((n,k)=>n-b.p[k]-(a.camera[k]-a.p[k])));if(step>max){max=step;worst={phase:b.phase,dt,step,before:a,after:b};}if(a.q&&b.q){const angle=new THREE.Quaternion(...a.q).angleTo(new THREE.Quaternion(...b.q));maxRotationRadians=Math.max(maxRotationRadians,angle);maxRotationRadiansPerSecond=Math.max(maxRotationRadiansPerSecond,angle/dt);}}return{max,worst,maxRotationRadians,maxRotationRadiansPerSecond};}
function replay(capture,continuous,factory=createChaseCameraProbe){
 const probe=factory(),comfort=factory===createChaseCameraProbe?createCameraComfortOrientation():frozenOrientationFactory?.(),head=new THREE.Vector3(),target=new THREE.Vector3(),dir=new THREE.Vector3(),euler=new THREE.Euler(0,0,0,'YXZ'),camera=new THREE.PerspectiveCamera(),frames=[],phases={},failures=[],solidFailures=[];let side=0,arm=NaN,stateIndex=0,clamps=0;
 const profileAt=Number(argument('--profile-at')),profileIndex=argument('--profile-at')?capture.frames.reduce((best,f,i)=>Math.abs(f.at-profileAt)<Math.abs(capture.frames[best].at-profileAt)?i:best,0):-1;
 for(let i=0;i<capture.frames.length;i++){
  const f=capture.frames[i],dt=i?(f.at-capture.frames[i-1].at)/1000:1/60;
  while(stateIndex+1<capture.states.length&&capture.states[stateIndex+1].at<=f.at)stateIndex++;
  const a=capture.states[stateIndex],b=capture.states[Math.min(stateIndex+1,capture.states.length-1)],t=Math.max(0,Math.min(1,(f.at-a.at)/Math.max(1,b.at-a.at))),yaw=THREE.MathUtils.lerp(a.yaw||0,b.yaw||0,t);
  head.fromArray(f.p);head.y+=1.65;target.copy(head).add(new THREE.Vector3(Math.cos(yaw)*.82,0,-Math.sin(yaw)*.82));dir.set(0,0,-1).applyEuler(euler.set(.12,yaw,0));
  if(continuous&&i===Math.max(0,profileIndex-1))productionPicking(true,factory!==createChaseCameraProbe);
  if(i===profileIndex&&continuous)meshProfileName=factory===createChaseCameraProbe?'current':'frozen';
  const cpuAt=performance.now(),r=probe.sample({target,anchor:head,direction:dir,distance:5.5,lift:.55,side,dt,continuous,reset:i===0,sampleFloor:()=>4,occluders}),sampleCpuMs=performance.now()-cpuAt;side=r.angle;meshProfileName=null;
  if(continuous&&i===profileIndex)productionPicking(false);
  let position;if(continuous)position=r.position.clone();else{arm=historicalArm(arm,r.allowed,dt);position=r.target.clone().addScaledVector(r.direction,arm);}
  const beam=position.clone().sub(head);visibilityRay.set(head,beam.clone().normalize());visibilityRay.far=beam.length();let blockers=visibilityRay.intersectObjects(occluders,false).filter(h=>h.distance<beam.length()-1e-6);
  if(blockers.length){failures.push({at:f.at,phase:f.phase});if(blockers.some(h=>isNearHeadSoftCameraHit(h,head))){detailedVisibilityRay.set(head,beam.clone().normalize());detailedVisibilityRay.far=beam.length();blockers=detailedVisibilityRay.intersectObjects(occluders,false).filter(h=>h.distance<beam.length()-1e-6);}if(blockers.some(h=>!isNearHeadSoftCameraHit(h,head)))solidFailures.push({at:f.at,phase:f.phase,meshes:blockers.filter(h=>!isNearHeadSoftCameraHit(h,head)).map(h=>h.object.name)});}
  if(probe.stats().safetyClamped)clamps++;
  camera.position.copy(position);if(continuous&&comfort)comfort(position,r.target,head,dir,{dt,scale:1,reset:i===0,limited:r.limited},camera.quaternion);else camera.lookAt(position.distanceTo(r.target)>.001?r.target:r.target.clone().sub(r.direction));
  frames.push({at:f.at,phase:f.phase,p:f.p,camera:position.toArray(),q:camera.quaternion.toArray(),safetyClamp:probe.stats().safetyClamped,raycasts:probe.stats().raycasts,slides:probe.stats().trajectorySlides,escapes:probe.stats().trajectoryEscapes,softOcclusions:probe.stats().softOcclusions||0,...(i===profileIndex&&continuous?{productionPickingCpuMs:sampleCpuMs,queryCounts:probe.stats()}:{} )});
 }
 for(const phase of new Set(frames.map(f=>f.phase)))phases[phase]=actualSteps(frames.filter(f=>f.phase===phase));
 return{step:actualSteps(frames),phases,safetyClamps:clamps,visibilityFailures:failures,solidVisibilityFailures:solidFailures,frames};
}
const reports=[];
for(const name of captureNames){
 const capture=JSON.parse((await fs.readFile('output/'+name,'utf8')).split(/\r?\n/).find(l=>l.startsWith('{'))),old=replay(capture,false),current=replay(capture,true),previous=frozenProbeFactory?replay(capture,true,frozenProbeFactory):null;
 if(frozenHelperSha256&&capture.sourceMetadata?.performanceFixesK3?.sourceSha256?.['src/world-v1/chase-camera.js'])assert.equal(frozenHelperSha256,capture.sourceMetadata.performanceFixesK3.sourceSha256['src/world-v1/chase-camera.js'],'comparison source must match the captured native helper, not a newly replaced freeze');
 if(!diagnostic&&!verifyWindow&&!verifyEquivalence){assert.ok(old.phases['wall-look-around'].max>4,'real geometry and captured control reconstruction must reproduce the reported radial jump');
 assert.equal(current.safetyClamps,0,'ordinary captured motion must not use exceptional emergency clipping');assert.equal(current.solidVisibilityFailures.length,0,'a solid wall or distant canvas must never become a local head fade');}
 if(verifyWindow){
  assert.ok(previous&&previous.step.max>5,'the captured frozen continuous algorithm must reproduce the actual five-metre jump');assert.ok(previous.safetyClamps>0);
  assert.equal(current.safetyClamps,0);assert.equal(current.solidVisibilityFailures.length,0);assert.ok(current.frames.some(f=>f.softOcclusions),'the source geometry must exercise actual nearby canvas contact');
  for(let i=1;i<current.frames.length;i++){
   const a=current.frames[i-1],b=current.frames[i],dt=(b.at-a.at)/1000;if(dt<=0||dt>.07)continue;
   const relative=new THREE.Vector3(...b.camera).sub(new THREE.Vector3(...b.p)).sub(new THREE.Vector3(...a.camera).sub(new THREE.Vector3(...a.p))).length(),body=new THREE.Vector3(...a.p).distanceTo(new THREE.Vector3(...b.p));
   assert.ok(relative<=12*Math.min(.05,dt)+body+1e-5,'camera changes must follow the swept path, including collision-projected body translation');assert.ok(new THREE.Quaternion(...a.q).angleTo(new THREE.Quaternion(...b.q))<=4*Math.min(.05,dt)+1e-5,'near-wall view changes must finish their continuous rotation recovery');
  }
 }
 if(verifyEquivalence){
  assert.ok(previous,'equivalence requires the actual captured frozen algorithm');assert.equal(previous.frames.length,current.frames.length);
  for(let i=0;i<current.frames.length;i++){assert.deepEqual(current.frames[i].camera,previous.frames[i].camera,'exact camera positions must remain unchanged by query/prewarm work');assert.ok(new THREE.Quaternion(...current.frames[i].q).angleTo(new THREE.Quaternion(...previous.frames[i].q))<1e-7);}
  assert.equal(current.safetyClamps,0);assert.equal(current.solidVisibilityFailures.length,0);
  if(argument('--profile-at')){const a=previous.frames.find(f=>'productionPickingCpuMs' in f),b=current.frames.find(f=>'productionPickingCpuMs' in f);assert.ok(b.raycasts<a.raycasts);assert.equal(b.queryCounts.floorSamples,a.queryCounts.floorSamples,'the measured reduction must not come from dropping terrain samples');}
 }
 for(let i=1;i<current.frames.length;i++){
  const a=current.frames[i-1],b=current.frames[i],dt=(b.at-a.at)/1000;if(a.phase!=='wall-look-around'||b.phase!==a.phase||dt>.07||a.p.some((v,k)=>v!==b.p[k]))continue;
  if(!diagnostic)assert.ok(new THREE.Vector3(...a.camera).distanceTo(new THREE.Vector3(...b.camera))<=12*Math.min(.05,dt)+1e-6,'a stationary-body orbit must obey the actual Cartesian trajectory step');
 }
 const headDiagnostics=[];
 if(process.argv.includes('--inspect-head'))for(const at of [17372.4,17414,17905.7,17943.2]){
  const i=capture.frames.reduce((best,f,i)=>Math.abs(f.at-at)<Math.abs(capture.frames[best].at-at)?i:best,0),f=capture.frames[i],head=new THREE.Vector3(...f.p).add(new THREE.Vector3(0,1.65,0)),directions=[new THREE.Vector3(...capture.frames[Math.max(0,i-1)].camera).sub(head).normalize(),new THREE.Vector3(1,0,0),new THREE.Vector3(-1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(0,-1,0),new THREE.Vector3(0,0,1),new THREE.Vector3(0,0,-1)],rays=[];
  const sides=new Map();for(const mesh of occluders)for(const m of [mesh.material].flat())if(!sides.has(m)){sides.set(m,m.side);m.side=THREE.DoubleSide;}
  for(const direction of directions){visibilityRay.set(head,direction);visibilityRay.far=6;const hits=visibilityRay.intersectObjects(occluders,false);rays.push({direction:direction.toArray(),hits:hits.slice(0,5).map(h=>({asset:h.object.userData.fixtureAsset,name:h.object.name,distance:h.distance,point:h.point.toArray(),normalDot:h.face.normal.clone().transformDirection(h.object.matrixWorld).dot(direction),faceIndex:h.faceIndex}))});}
  for(const[m,side]of sides)m.side=side;headDiagnostics.push({at:f.at,head:head.toArray(),rays});
 }
 reports.push({capture:name,originalNativeSteps:actualSteps(capture.frames),historicalAlgorithmReconstruction:old,previousFrozenContinuousCamera:previous,continuousCamera:current,headDiagnostics});
 console.log(JSON.stringify({capture:name,old:old.phases['wall-look-around']?.max,new:current.phases['wall-look-around']?.max,safetyClamps:current.safetyClamps,visibilityFailures:current.visibilityFailures.length}));
}
const result={checkedAt:new Date().toISOString(),passed:!diagnostic||verifyEquivalence,diagnostic,verifyWindow,verifyEquivalence,nativeRetestPending:true,scope:'CPU-only real frozen gate/common/street/terrain geometry with real captured player positions and interpolated captured control yaw. Images decoded for dimensions only. The68 nearby blockers are not the full native scene; floor callback is fixed same-layer height4, so target timing is a geometry CPU diagnosis, not full camera/FPS/GPU performance. All offline blocker meshes are indexed solely to speed trajectory warmup. At the optional profiled frame, original native pickers are restored except the historical two/current five measured meshes; its preceding frame prepares exact bound caches. Frozen-source statements are unchanged; only import URLs map to the same Three.js/shared diagnostic index. Native shader/prewarm and performance retest required.',sourceAssets,occluders:occluders.length,productionTargets:CAMERA_RAYCAST_TARGETS,acceleration:acceleration.stats(),reports,meshProfiles,frozenHelperSha256,helperSha256:createHash('sha256').update(await fs.readFile('src/world-v1/chase-camera.js')).digest('hex')};
await fs.writeFile(argument('--output')||'output/K3-camera-wall-replay-verification.json',JSON.stringify(result,null,2)+'\n');THREE.Raycaster.prototype.intersectObjects=originalIntersectObjects;acceleration.dispose();
