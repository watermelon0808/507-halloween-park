import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {getRideSeatPose} from '../src/world-v1/game-rules.js';
import {createCoasterRoute,MAIN_COASTER_CARS,MAIN_COASTER_OFFSET,removeOriginalCoasterTrack,sampleCoasterCarPose,withCoasterPlayback} from '../src/world-v1/coaster-playback.js';
import {rideDisplayPose} from '../src/world-v1/ride-display.js';

const ride=JSON.parse(fs.readFileSync('assets/world-v1/rides/layout.json','utf8')).rides.coaster;
const bytes=fs.readFileSync('assets/world-v1/rides/coaster.glb');

test('all eight coaster seats retain the base grid and every source motion knot without half-turns',()=>{
 assert.equal(ride.duration,90);assert.equal(ride.period,90);assert.equal(ride.sampling.kind,'base-grid-plus-source-motion-keys');assert.equal(ride.seats.length,8);
 for(const seat of ride.seats){
  const times=new Set(seat.samples.map(s=>s.time));assert.equal(times.size,1081);for(let n=0;n<=720;n++)assert.ok(times.has(n*.125));for(const t of ride.sampling.nativeMotionKeyTimes)assert.ok(times.has(t));
  let previous=null;for(const row of seat.samples){const q=new THREE.Quaternion().fromArray(row.rotation).normalize();if(previous)assert.ok(q.angleTo(previous)<Math.PI/6);previous=q;}
  const first=getRideSeatPose(ride,seat.index,0),lap=getRideSeatPose(ride,seat.index,45);assert.ok(Math.hypot(first.position.x-lap.position.x,first.position.y-lap.position.y,first.position.z-lap.position.z)<.002);
 }
});

test('actual GLB seat and eye nodes agree with authority between samples and at the old spin points',async()=>{
 const loader=new GLTFLoader();loader.register(()=>({name:'CPU_NO_IMAGE_DECODE',loadTexture:()=>Promise.resolve(new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1))}));
 const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),''),mixer=new THREE.AnimationMixer(gltf.scene);for(const clip of gltf.animations)mixer.clipAction(clip).play();
 const hip=new THREE.Vector3(),eye=new THREE.Vector3(),q=new THREE.Quaternion(),up=new THREE.Vector3();
 for(const time of [3.15,3+1/6,41.25,41.27,44.25,44.29,47+112/120,86+8/120,86.25,89.25,89.99]){
  mixer.setTime(time);gltf.scene.updateMatrixWorld(true);
  for(const seat of ride.seats){const pose=getRideSeatPose(ride,seat.index,time),node=gltf.scene.getObjectByName(seat.id),eyeNode=gltf.scene.getObjectByName(seat.id.replace('seat-','eye-'));node.getWorldPosition(hip);node.getWorldQuaternion(q);eyeNode.getWorldPosition(eye);up.set(0,1,0).applyQuaternion(q);
   assert.ok(hip.clone().addScaledVector(up,-.94).distanceTo(new THREE.Vector3(pose.position.x,pose.position.y,pose.position.z))<.02);assert.ok(eye.distanceTo(new THREE.Vector3(pose.eye.x,pose.eye.y,pose.eye.z))<.02);assert.ok(q.angleTo(new THREE.Quaternion().fromArray(pose.rotation).normalize())<.002);
  }
 }
});

test('runtime coaster keeps all non-rotation bytes and serves a matching gzip derivative',()=>{
 const build=JSON.parse(fs.readFileSync('assets/production/world-v1/common/coaster-motion-r2/build-report.json','utf8')),old=fs.readFileSync(`assets/production/world-v1/common/coaster-motion-r2/history/coaster-${build.originalRuntimeSha256}.glb`),jsonLength=old.readUInt32LE(12),g=JSON.parse(old.subarray(20,20+jsonLength)),binStart=20+jsonLength+8,allowed=new Uint8Array(old.length);assert.equal(bytes.length,old.length);assert.deepEqual(bytes.subarray(0,binStart),old.subarray(0,binStart));
 for(const clip of g.animations)for(const channel of clip.channels)if(channel.target.path==='rotation'){const a=g.accessors[clip.samplers[channel.sampler].output],v=g.bufferViews[a.bufferView],start=binStart+(v.byteOffset||0)+(a.byteOffset||0);for(let i=0;i<a.count;i++)allowed.fill(1,start+i*(v.byteStride||16),start+i*(v.byteStride||16)+16);}
 let changes=0;for(let i=0;i<old.length;i++)if(old[i]!==bytes[i]){changes++;assert.equal(allowed[i],1);}assert.ok(changes>0);assert.deepEqual(gunzipSync(fs.readFileSync('assets/world-v1/rides/coaster.glb.gz')),bytes);
});

test('the new coaster covers three physical inversions, gains speed in the drop and brakes at the relocated station',()=>{
 const route=createCoasterRoute(),start=route[0],end=route.at(-1),up=new THREE.Vector3(),q=new THREE.Quaternion();
 assert.deepEqual(start.position,end.position);
 assert.ok(end.distance>1100);
 assert.ok(end.seconds>45&&end.seconds<55);
 const section=(name)=>route.filter(p=>p.section===name);
 const lift=section('launch-and-drop').slice(0,-1);
 const crest=lift.reduce((best,row)=>row.position[1]>best.position[1]?row:best,lift[0]);
 assert.ok(crest.seconds<13&&crest.position[1]>60);
 assert.ok(lift.at(-1).position[1]<20&&lift.at(-1).seconds-crest.seconds<6);
 for(const name of ['vertical-1','vertical-2','inclined']){
  const loop=section(name),top=loop.reduce((best,row)=>row.position[1]>best.position[1]?row:best,loop[0]);
  assert.ok(top.position[1]-loop[0].position[1]>28);
  up.set(0,1,0).applyQuaternion(q.fromArray(top.quaternion));
  assert.ok(up.y<-.75);
  assert.ok(name==='inclined'?Math.abs(up.x)>.58:Math.abs(up.x)<.2);
  for(let i=1;i<loop.length;i++){
   assert.ok(loop[i].distance>loop[i-1].distance&&loop[i].seconds>loop[i-1].seconds);
   assert.ok(q.fromArray(loop[i].quaternion).angleTo(new THREE.Quaternion().fromArray(loop[i-1].quaternion))<.05);
  }
 }
 const almostEnd=route.at(-2);
 assert.ok((end.distance-almostEnd.distance)/(end.seconds-almostEnd.seconds)<2);
 const main=withCoasterPlayback({...ride,trackAssetId:'ride-coaster-track-main'});
 for(const index of ride.boarding.boardableSeatIndices){
  const old=getRideSeatPose(ride,index,0),after=getRideSeatPose(main,index,0),returned=getRideSeatPose(main,index,main.duration);
  const {x,y,z}=MAIN_COASTER_OFFSET;
  assert.ok(Math.hypot(old.position.x+x-after.position.x,old.position.y+y-after.position.y,old.position.z+z-after.position.z)<.004);
  assert.deepEqual(returned.position,after.position);
 }
});

test('the rendered original coaster cars and camera seat anchors agree through all new inversions',async()=>{
 const main=withCoasterPlayback({...ride,trackAssetId:'ride-coaster-track-main'});
 const loader=new GLTFLoader();
 loader.register(()=>({name:'CPU_RIDE_CARS',loadTexture:()=>Promise.resolve(new THREE.Texture())}));
 const {scene}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 removeOriginalCoasterTrack(scene);
 assert.equal(scene.getObjectByName('train-coaster-01'),undefined);
 assert.equal(scene.getObjectByName('W1_ride-coaster__E2_bronze'),undefined);
 const cars=MAIN_COASTER_CARS.map(name=>scene.getObjectByName(name));
 const up=new THREE.Vector3(),q=new THREE.Quaternion(),hip=new THREE.Vector3(),eye=new THREE.Vector3();
 let prior=null,upsides=0,lastWasUpside=false;
 for(let n=0;n<=Math.ceil(main.duration*60);n++){
  const elapsed=Math.min(n/60,main.duration);
  const {clipTime}=rideDisplayPose(main,{phase:'running',startAt:10},10+elapsed);
  for(const [index,car] of cars.entries())sampleCoasterCarPose(clipTime,index,car.position,car.quaternion);
  scene.updateMatrixWorld(true);
  for(const {id,index} of main.seats){
   const seat=scene.getObjectByName(id),pose=getRideSeatPose(main,index,elapsed);
   seat.getWorldPosition(hip);seat.getWorldQuaternion(q);
   scene.getObjectByName(id.replace('seat-','eye-')).getWorldPosition(eye);
   up.set(0,1,0).applyQuaternion(q);
   assert.ok(hip.addScaledVector(up,-.94).distanceTo(new THREE.Vector3(...Object.values(pose.position)))<.001);
   assert.ok(eye.distanceTo(new THREE.Vector3(...Object.values(pose.eye)))<.001);
   if(index===0){
    assert.ok(!prior||q.angleTo(prior)<.065);
    if(up.y<-.7&&!lastWasUpside)upsides++;
    lastWasUpside=up.y<-.7;
    prior??=new THREE.Quaternion();prior.copy(q);
   }
  }
 }
 assert.equal(upsides,3);
});
