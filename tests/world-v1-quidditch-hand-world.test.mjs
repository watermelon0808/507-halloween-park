import test,{before,after}from'node:test';
import assert from'node:assert/strict';
import fs from'node:fs';
import path from'node:path';
import crypto from'node:crypto';
import * as THREE from'three';
import {GLTFLoader}from'three/addons/loaders/GLTFLoader.js';
import {loadQuidditchFView}from'../src/world-v1/quidditch-view-f.js';
import {buildQuidditchFConfig,createQuidditchF,publicQuidditchF}from'../src/world-v1/quidditch-f.js';

const root=path.resolve(import.meta.dirname,'..');
let art,pack,view,stage,state,slot,ball,clock=101,oldBitmap,oldSelf;
const id='sideways-flight-student';
const vector=p=>new THREE.Vector3(p.x,p.y,p.z);
const close=(a,b,context)=>assert.ok(a.distanceTo(b)<1e-8,`${context}: ${a.distanceTo(b)}m`);
function update(){
 clock+=.17;
 const snapshot=publicQuidditchF(state,id,clock);
 view.update(1/60,clock,{quidditch:snapshot,player:{position:{...slot.position}},dayMode:'night'});
 stage.scene.updateMatrixWorld(true);
 return ball.getWorldPosition(new THREE.Vector3());
}
before(async()=>{
 oldBitmap=globalThis.createImageBitmap;oldSelf=globalThis.self;globalThis.self=globalThis;
 // Parse the actual embedded PNG headers for the CPU loader. This does not
 // pretend to decode pixels or replace the separately reviewed source images.
 globalThis.createImageBitmap=async blob=>{const b=Buffer.from(await blob.arrayBuffer());assert.equal(b.subarray(1,4).toString(),'PNG');return{width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}};};
 art=JSON.parse(fs.readFileSync(path.join(root,'assets/production/world-v1/quidditch-f/layout.json')));
 const b=fs.readFileSync(path.join(root,art.runtime));assert.equal(crypto.createHash('sha256').update(b).digest('hex'),art.runtimeSha256);
 pack=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
 const actualBody=pack.scene.getObjectByName('PARADE_HARRY_ROOT');let skinned=0;actualBody.traverse(n=>{if(n.isSkinnedMesh)skinned++;});assert.ok(skinned>0);assert.ok(actualBody.getObjectByName('C_harry_ForeArm_R'));
 const sourceBall=pack.scene.getObjectByName('QF_QUAFFLE');let actualBallVertices=0;sourceBall.traverse(n=>{if(n.isMesh){actualBallVertices+=n.geometry.attributes.position.count;assert.ok(n.geometry.attributes.uv);}});assert.ok(actualBallVertices>100,'use the authored ball, not a substitute Object3D');
 stage={scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),packs:new Map([['quidditch-f',pack]]),load:async asset=>assert.fail('unexpected asset '+asset)};
 view=await loadQuidditchFView({stage,world:{quidditch:{assetId:'quidditch-f',art}}});await view.ready;
 const config=buildQuidditchFConfig({environment:{colliders:art.colliders,walkSurfaces:art.walkSurfaces},layout:art});assert.ok(config.available,config.reason);
 state=createQuidditchF(100,{config});state.status='running';state.startAt=100;state.endAt=400;
 slot=state.slots.find(q=>q.id==='amber-1');Object.assign(slot,{playerId:id,npc:false,mode:'fly',entered:true,tookOff:true,position:{...config.center},yaw:0,aimYaw:0,aimPitch:0});state.quaffle.ownerId=slot.id;
 ball=view.group.getObjectByName('QF_QUAFFLE');assert.ok(ball);
});
after(()=>{view?.dispose();globalThis.createImageBitmap=oldBitmap;globalThis.self=oldSelf;});

test('actual authored ball and absolute hand target coincide while sideways body facing differs by 90 degrees',t=>{
 slot.position={x:-80,y:34,z:-590};slot.yaw=slot.aimYaw=slot.aimPitch=0;slot.action=null;state.quaffle.ownerId=slot.id;
 const centre=update(),world=view.getHandWorldTargets(id,clock).right;
 const avatar=new THREE.Object3D();avatar.position.copy(vector(slot.position));avatar.rotation.y=Math.PI/2;avatar.updateMatrixWorld(true);
 const targetInAvatar=avatar.worldToLocal(world.clone());close(avatar.localToWorld(targetInAvatar.clone()),centre,'third-person target at actual ball centre');
 // Exercise the retained old API itself. This confirms that the fixture
 // exposes the former wrong-yaw problem rather than passing at yaw=bodyYaw.
 const oldLocal=view.getHandTargets(id,clock).right,legacyPoint=avatar.localToWorld(oldLocal.clone()),oldDrift=legacyPoint.distanceTo(centre);
 assert.ok(oldDrift>.64&&oldDrift<.65,`fixture must reproduce the previous ~0.645m offset: ${oldDrift}`);
 t.diagnostic(`Legacy yaw-relative target drifts ${oldDrift.toFixed(6)}m; absolute target reconstructs the actual GLB ball centre within 1e-8m. No browser/GPU claim.`);
});

test('moving/aiming hand targets remain at the real held ball across rotated parents, presentation offsets, scaling and first-person camera pitch',()=>{
 const cases=[
  {p:[-79.7,34.2,-590.1],yaw:0,aim:1.1,body:-.9,parent:.32,scale:[1,1,1],pitch:.24},
  {p:[-78.8,36.4,-589.3],yaw:Math.PI-.01,aim:-Math.PI+.03,body:.4,parent:-.73,scale:[1.25,1.25,1.25],pitch:-.41},
  {p:[-81.2,32.6,-591.8],yaw:-1.3,aim:2.4,body:1.7,parent:.91,scale:[.95,1.15,1.08],pitch:.63},
 ];
 for(const c of cases){
  slot.position={x:c.p[0],y:c.p[1],z:c.p[2]};slot.yaw=c.yaw;slot.aimYaw=c.aim;slot.aimPitch=c.pitch;
  const centre=update(),world=view.getHandWorldTargets(id,clock).right,original=world.clone();
  const parent=new THREE.Object3D();parent.position.set(12,2.5,-9);parent.rotation.y=c.parent;
  const avatar=new THREE.Object3D();parent.add(avatar);avatar.position.copy(parent.worldToLocal(vector(slot.position).add(new THREE.Vector3(.13,.025,-.09))));avatar.rotation.set(.025,c.body,-.04);avatar.scale.set(...c.scale);parent.updateMatrixWorld(true);
  const local=avatar.worldToLocal(world.clone());close(avatar.localToWorld(local.clone()),centre,'avatar parent/body/scale conversion');
  const cameraRig=new THREE.Object3D();cameraRig.position.set(-8,1,13);cameraRig.rotation.y=-.22;
  const camera=new THREE.PerspectiveCamera(65,16/9,.1,1000);cameraRig.add(camera);camera.position.copy(cameraRig.worldToLocal(vector(slot.position).add(new THREE.Vector3(.08,1.65,.04))));camera.quaternion.setFromEuler(new THREE.Euler(c.pitch,c.aim,.035,'YXZ'));cameraRig.updateMatrixWorld(true);
  const inCamera=camera.worldToLocal(world.clone());close(camera.localToWorld(inCamera.clone()),centre,'first-person camera conversion');
  close(view.getHandWorldTargets(id,clock).right,original,'one consumer cannot mutate the next consumer world target');
 }
});

test('moving throw windup stays attached, released ball follows its own trajectory and recovery clears the hand override',()=>{
 state.quaffle.ownerId=slot.id;slot.position={x:-82,y:35,z:-588};slot.yaw=.15;slot.aimYaw=-.8;
 slot.action={kind:'quidditch-throw',operation:'throw',startAt:clock,effectAt:clock+.36,recoverAt:clock+.49,endAt:clock+.81};
 const held=update();close(view.getHandWorldTargets(id,clock).right,held,'windup hand/ball attachment');
 slot.position={x:-81.4,y:35.3,z:-588.4};slot.aimYaw=1.35;const moving=update();close(view.getHandWorldTargets(id,clock).right,moving,'latest moving windup target');assert.ok(moving.distanceTo(held)>.5);
 state.quaffle.ownerId=null;state.quaffle.position={x:-77,y:36,z:-591};const flying=update();close(flying,vector(state.quaffle.position),'actual authored ball uses the release trajectory');assert.ok(view.getHandWorldTargets(id,clock).right.distanceTo(flying)>1,'recovery hand does not drag a released ball back');
 clock=slot.action.endAt+.02;update();assert.equal(view.getHandWorldTargets(id,clock),null);assert.equal(view.getHandWorldTargets('another-student',clock),null);
});

test('actual authored match prewarm uses the stage compiler and restores visibility/lights before its promise yields',async()=>{
 const originalRenderer=stage.renderer,originalCompile=stage.compileAsync,visibility=[],intensities=[];stage.scene.traverse(n=>{visibility.push([n,n.visible]);if(n.isLight)intensities.push([n,n.intensity]);});
 let release,entered,uploads=0;const pending=new Promise(resolve=>{release=resolve;}),called=new Promise(resolve=>{entered=resolve;});
 stage.renderer={initTexture(){uploads++;},compileAsync(){assert.fail('Match prewarm must not compile against the raw default framebuffer');}};
 stage.compileAsync=(group,camera,scene)=>{assert.equal(group,view.group);assert.equal(camera,stage.camera);assert.equal(scene,stage.scene);assert.equal(group.visible,true);entered();return pending;};
 try{
  const warming=view.prewarm();await called;
  assert.ok(uploads>0,'Use the actual authored texture set');
  for(const[n,visible]of visibility)assert.equal(n.visible,visible,'No pooled rider/ball may remain exposed during the async wait');
  for(const[n,intensity]of intensities)assert.equal(n.intensity,intensity);
  release();assert.equal(await warming,true);
 }finally{release();stage.renderer=originalRenderer;stage.compileAsync=originalCompile;}
});

test('match prewarm restores its actual group on compile failure and does not compile after disposal',async()=>{
 const originalRenderer=stage.renderer,originalCompile=stage.compileAsync,visibility=[],intensities=[];stage.scene.traverse(n=>{visibility.push([n,n.visible]);if(n.isLight)intensities.push([n,n.intensity]);});
 stage.renderer={initTexture(){}};stage.compileAsync=()=>{throw Error('controlled match compile failure');};
 try{
  await assert.rejects(view.prewarm(),/controlled match compile failure/);
  for(const[n,visible]of visibility)assert.equal(n.visible,visible);for(const[n,intensity]of intensities)assert.equal(n.intensity,intensity);
  view.dispose();stage.compileAsync=()=>assert.fail('Disposed match cannot compile');assert.equal(await view.prewarm(),false);
 }finally{stage.renderer=originalRenderer;stage.compileAsync=originalCompile;}
});
