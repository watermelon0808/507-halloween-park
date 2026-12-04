import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createSkeleton,createFirstPersonHands} from '../src/avatar.js';
import {installSkeletonArt,disposeSkeletonArt} from '../src/skeleton-art.js';
import {isActionBusy} from '../src/action-rules.js';
import {locomotionFacing,flightTurnBank} from '../src/world-v1/motion.js';
import {loadIndoorGamesGView} from '../src/world-v1/indoor-games-g-view.js';
import {createGroundAbilityView,giantPresentationScale} from '../src/world-v1/ground-ability-view.js';
import {loadDayVisitorPrototype,createDayVisitor} from '../src/world-v1/day-visitor-avatar.js';
import {createCameraSoftOcclusionFade} from '../src/world-v1/camera-comfort.js';
import {createFireHitFeedback} from '../src/world-v1/fire-hit-feedback.js';
import {createActorPoseVisibility} from '../src/world-v1/actor-work.js';
import {DENSE_CROWD_PEERS} from '../src/world-v1/render-work.js';

globalThis.self=globalThis;globalThis.createImageBitmap=async()=>({width:512,height:512,close(){}});
const layout=JSON.parse(fs.readFileSync('assets/production/world-v1/interiors-g/layout.json'));
const client=fs.readFileSync('src/world-v1/client.js','utf8');
const measurements={scope:'CPU execution of actual client actor/camera functions, authored G GLB and skeleton GLB. Position/time are explicit pose fixtures; no browser/GPU or visual approval claim.',baseline:{fpReleasePalmMetres:.498,delayedHeldGripMetres:.182,rotatedSameFrame:'Passed before the fix; the earlier .197m report used mismatched camera/body yaw and is excluded as a game regression.'},cases:[]};
after(()=>{fs.mkdirSync('output',{recursive:true});fs.writeFileSync('output/indoor-g-handoff-verification.json',JSON.stringify({...measurements,checkedAt:new Date().toISOString(),tests:5,passed:measurements.cases.filter(c=>c.passed).length,result:measurements.cases.length===5?'pass':'failed-or-incomplete'},null,2));});
const section=(start,end)=>client.slice(client.indexOf(start),client.indexOf(end,client.indexOf(start)));
// Execute the actual client functions. Browser boot/DOM and unrelated rides
// are omitted; no second copy of transform or handoff logic is tested here.
const actual=section('function poseAction(','function showDialogue(')+section('function quidditchLocalHandTargets(','function updateQuidditchHud(')+section('function updateActorTransforms(','let followDistance=')+section('function updateCamera(','function updatePlayerLabels(');
async function fixture({visitor=false,roomId='main-street-books'}={}){
 const parse=async file=>{const b=fs.readFileSync(file);return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');};
 installSkeletonArt(await parse('assets/park/skeleton-soldier.glb'));
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(62),packs=new Map();scene.add(camera);
 const stage={scene,camera,packs,load:async id=>{const pack=await parse(layout.packs.find(p=>p.id===id).runtime);packs.set(id,pack);return pack;}};
 const view=await loadIndoorGamesGView({stage,world:{indoorGamesG:layout}});
 const asset=visitor?loadDayVisitorPrototype(await parse('assets/world-v1/day-visitor/action-reference-03.glb')):null;
 const avatar=visitor?createDayVisitor(asset):createSkeleton(),firstHands=visitor?createDayVisitor(asset,{camera}):createFirstPersonHands(camera);scene.add(avatar.group);
 const r=layout.rooms.find(r=>r.id===roomId),p={id:'me',position:{x:r.fixtures.output.x+.45,y:r.room.y,z:r.fixtures.output.z},yaw:1.2,pitch:0,mode:'walk',velocity:{x:0,y:0,z:0},indoorGHeld:{roomId:r.id,kind:'book',index:0,pickedAt:8}};
 const a={avatar,target:p,display:new THREE.Vector3(p.position.x,p.position.y,p.position.z),yaw:p.yaw},actors=new Map([[p.id,a]]);
 const context={THREE,stage,actors,self:{id:p.id},predicted:p,indoorGView:view,indoorView:null,frameInput:{forward:0,strafe:0,sprint:false},prediction:{presentation:()=>p.position},yaw:p.yaw,pitch:.12,keys:new Set(),firstPerson:false,photographCamera:false,reviewCamera:null,network:null,frameDelta:.016,poseAction:null,posedPlayers:0,api:{limits:{walkSpeed:4}},currentAim:()=>({pitch:0}),getSeat:()=>null,locomotionFacing,flightTurnBank,isActionBusy,fishingPose:()=>({active:false}),quidditchView:null,forestView:null,castView:null,npcActors:new Map(),actorDesired:new THREE.Vector3(),direction:new THREE.Vector3(),cameraTarget:new THREE.Vector3(),look:new THREE.Euler(),tmp:new THREE.Vector3(),follow:new THREE.Vector3(),lastCamera:false,cameraSampleTime:0,cameraSampleSeat:null,cameraSampleRide:null,firstHands,broomView:{update(){},getHandTargets:()=>null,getGripAxis:()=>null}};
 // These module-level camera dependencies precede scene creation in the real
 // client, outside the extracted function ranges. Use their real constructor.
 context.giantPresentationScale=giantPresentationScale;context.groundAbilityView=createGroundAbilityView(scene);
 context.innerHeight=720;context.reducedMotionControl={checked:false};context.observedCameraTravel=0;
 context.cameraSoftFade=createCameraSoftOcclusionFade();context.cameraHead=new THREE.Vector3();
 context.fireHitFeedback=createFireHitFeedback();
 context.poseVisibility=createActorPoseVisibility(camera);context.crowdPoses=[];context.remotePoseLimit=12;
 context.DENSE_CROWD_PEERS=DENSE_CROWD_PEERS;
 vm.createContext(context);vm.runInContext(actual,context,{filename:'actual-world-v1-client-poses.js'});
 const frame=(time,game)=>{p.indoorGamesG={games:[game]};context.updateActorTransforms(.016,time);context.updateIndoorGView(.016,time);context.updateActors(.016,time);context.firstPerson=true;context.updateCamera(.016,time);context.firstPerson=false;scene.updateMatrixWorld(true);};
 return{r,p,a,view,avatar,firstHands,camera,frame,setLookYaw(yaw){context.yaw=yaw;},addRemote(id){const remote={...p,id,position:{...p.position,x:p.position.x-.6},yaw:-.8,indoorGHeld:{...p.indoorGHeld}},model=createSkeleton();scene.add(model.group);actors.set(id,{avatar:model,target:remote,display:new THREE.Vector3(remote.position.x,remote.position.y,remote.position.z),yaw:remote.yaw});return{player:remote,avatar:model};},close(){context.groundAbilityView.dispose();context.cameraSoftFade.dispose();view.dispose();for(const actor of actors.values())actor.avatar.dispose();firstHands.dispose();disposeSkeletonArt();}};
}
test('actual client + authored G prop/skeleton: current-frame rotated TP/FP palms track the same held book',async()=>{
 const f=await fixture();try{
  const prop={...f.p.indoorGHeld},game={roomId:f.r.id,kind:'book',family:'delivery',phase:'carry',startedAt:8,heldProp:prop,orientations:[],beat:.5};
  let time=10,tpMax=0,fpMax=0;for(const yaw of [.2,1.3,-2.1]){
   f.a.yaw=yaw;f.p.yaw=yaw;f.setLookYaw(yaw);f.frame(time++,game);
   const targets=f.view.getHandWorldTargets('me');
   for(const side of ['left','right']){
    const tp=f.avatar.getHandPosition(side),fp=f.firstHands.getHandPosition(side);
    tpMax=Math.max(tpMax,tp.distanceTo(targets[side]));fpMax=Math.max(fpMax,fp.distanceTo(targets[side]));
    assert.ok(tp.distanceTo(targets[side])<.09,`TP ${side}: ${tp.distanceTo(targets[side])}`);
    assert.ok(fp.distanceTo(targets[side])<.09,`FP ${side}: ${fp.distanceTo(targets[side])}`);
   }
  }
  measurements.cases.push({name:'current-frame-rotated-held-palms',passed:true,tpMaxMetres:tpMax,fpMaxMetres:fpMax,yawRadians:[.2,1.3,-2.1],cameraYawMatchesBody:true});
 }finally{f.close();}
});
test('actual client + authored props: FP release keeps the palm at the real contact point across held→placed snapshot',async()=>{
 const f=await fixture();try{
  const prop={...f.p.indoorGHeld},action={id:'place-fixture',kind:'contact',startAt:10,windup:.32,effectAt:10.32,recoverAt:10.67,endAt:10.99,indoorGRoomId:f.r.id,indoorOperation:'place',hand:'both',target:{...f.r.fixtures.output,y:f.r.room.y+1.05}};f.p.action=action;
  const base={roomId:f.r.id,kind:'book',family:'delivery',startedAt:8,orientations:[],beat:.5};
  f.frame(10.319,{...base,phase:'carry',heldProp:prop});const before=f.firstHands.getHandPosition('right').clone();
  f.p.indoorGHeld=null;f.frame(10.321,{...base,phase:'stamp',heldProp:null,placedProp:{...prop,height:.825,yaw:f.p.yaw,placedAt:10.32}});const after=f.firstHands.getHandPosition('right').clone();
  assert.ok(before.distanceTo(after)<.12,`FP palm moved ${before.distanceTo(after).toFixed(3)}m across 2ms contact handoff`);
  measurements.cases.push({name:'authoritative-release-fp-palm',passed:true,from:10.319,to:10.321,previousJumpMetres:.498,currentJumpMetres:before.distanceTo(after)});
 }finally{f.close();}
});
test('actual view + client: a normally delayed held snapshot does not pull the prop back after its contact time',async()=>{
 const f=await fixture();try{
  const prop={...f.p.indoorGHeld};f.p.action={id:'delayed-place-fixture',kind:'contact',startAt:10,effectAt:10.32,recoverAt:10.67,endAt:10.99,indoorGRoomId:f.r.id,indoorOperation:'place',hand:'both',target:{...f.r.fixtures.output,y:f.r.room.y+1.05}};
  const game={roomId:f.r.id,kind:'book',family:'delivery',phase:'carry',startedAt:8,heldProp:prop,orientations:[],beat:.5};
  f.frame(10.319,game);const before=f.view.getHandWorldTargets('me').right.clone(),propBefore=f.view.root.getObjectByName(f.view.getHeldProp().node).getWorldPosition(new THREE.Vector3());
  // The same authoritative snapshot legitimately remains current until the
  // next 20Hz packet arrives. No client-side progress/ownership is invented.
  f.frame(10.321,game);const after=f.view.getHandWorldTargets('me').right.clone();
  const propAfter=f.view.root.getObjectByName(f.view.getHeldProp().node).getWorldPosition(new THREE.Vector3());
  assert.ok(before.distanceTo(after)<.08,`Held grip moved ${before.distanceTo(after).toFixed(3)}m while waiting 2ms for the next snapshot`);
  f.p.action=null;f.frame(11.1,game);const expiredAction=f.view.getHandWorldTargets('me').right.clone();assert.ok(expiredAction.distanceTo(after)<.08,'An expired local action cannot prematurely undo authoritative ownership');
  measurements.cases.push({name:'delayed-authoritative-release',passed:true,from:10.319,to:10.321,previousJumpMetres:.182,currentGripJumpMetres:before.distanceTo(after),currentPropOriginJumpMetres:propBefore.distanceTo(propAfter),afterExpiredActionJumpMetres:expiredAction.distanceTo(after)});
 }finally{f.close();}
});
test('actual client/view: authoritative interruption clears old contact grips; remote release removes its prop and settles its real hand',async()=>{
 const f=await fixture();try{
  const prop={...f.p.indoorGHeld},remote=f.addRemote('classmate'),action={id:'interrupt-fixture',kind:'contact',startAt:10,effectAt:10.32,recoverAt:10.67,endAt:10.99,indoorGRoomId:f.r.id,indoorOperation:'place',hand:'both',target:{...f.r.fixtures.output,y:f.r.room.y+1.05}};
  f.p.action=action;remote.player.action={...action,id:'remote-place-fixture'};
  const base={roomId:f.r.id,kind:'book',family:'delivery',startedAt:8,orientations:[],beat:.5};
  f.frame(10.321,{...base,phase:'carry',heldProp:prop});assert.ok(f.view.getHandWorldTargets('classmate'));assert.ok(f.view.root.getObjectByName('G_REMOTE_HELD_classmate'));
  f.p.action={id:'travel-interrupt',kind:'zone-transit',startAt:10.4,effectAt:14.4,recoverAt:18,endAt:18.7};f.p.indoorGHeld=null;remote.player.indoorGHeld=null;
  f.frame(10.4,{...base,phase:'rest',heldProp:null});assert.equal(f.view.getHandWorldTargets('me'),null);assert.equal(f.view.getHandWorldTargets('classmate'),null);assert.equal(f.view.root.getObjectByName('G_REMOTE_HELD_classmate'),undefined);assert.equal(f.firstHands.group.userData.indoorRelease,undefined);
  remote.player.action=null;f.p.action=null;
  // The fixture's frame supplies 16ms, regardless of its absolute time jump.
  // Observe real elapsed exit frames while ownership/targets remain cleared.
  for(let i=0;i<10;i++){f.frame(10.94+i*.016,{...base,phase:'rest',heldProp:null});assert.equal(f.view.getHandWorldTargets('classmate'),null);assert.equal(f.view.root.getObjectByName('G_REMOTE_HELD_classmate'),undefined);}
  f.frame(11.1,{...base,phase:'rest',heldProp:null});const restDistance=remote.avatar.getHandPosition('right').distanceTo(new THREE.Vector3(action.target.x,action.target.y,action.target.z));assert.ok(restDistance>.15,'Remote palm is not permanently pinned to the old worktop');
  const fresh={...prop,pickedAt:11.2,index:1};f.p.indoorGHeld=fresh;f.frame(11.2,{...base,phase:'carry',heldProp:fresh});const newPoint=f.view.getHandWorldTargets('me').right;assert.ok(newPoint.distanceTo(new THREE.Vector3(action.target.x,action.target.y,action.target.z))>.3,'A new acquisition cannot inherit a prior contact latch');
  measurements.cases.push({name:'interrupt-and-remote-release',passed:true,oldLocalTargetsCleared:true,oldFpContactCacheCleared:true,remotePropRemoved:true,remoteTargetsCleared:true,remoteRestDistanceFromOldTargetMetres:restDistance,newPickupDidNotInheritContact:true});
 }finally{f.close();}
});

test('the day visitor reaches for, holds and lifts a real mask with aligned wrists in both views', async()=>{
 const f=await fixture({visitor:true,roomId:'entrance-costume-atelier'});
 try{
  const item=f.r.fixtures['item-1'],output=f.r.fixtures.output;
  f.a.yaw=f.p.yaw=0;f.setLookYaw(0);
  f.p.position={x:item.x,y:f.r.room.y,z:item.z+.39};f.p.indoorGHeld=null;
  const prop={roomId:f.r.id,index:1,kind:'mask',pickedAt:10.42};
  const game={roomId:f.r.id,kind:'costume',family:'craft',phase:'select',startedAt:8,beat:.5,orientations:[]};
  function reach(op,start,target){
   return {id:op,kind:'contact',indoorGRoomId:f.r.id,indoorOperation:op,startAt:start,effectAt:start+.42,
    recoverAt:start+.77,endAt:start+1.09,target};
  }
  f.p.action=reach('pick-1',10,{...item,y:item.y+1.24});
  const error=[0,0],bend=[0,0],bones=[f.avatar,f.firstHands].map(actor=>['L','R'].map(s=>[
   actor.group.getObjectByName('ForeArm_'+s),actor.group.getObjectByName('Hand_'+s),actor.group.getObjectByName('day-visitor-palm-'+(s==='L'?'left':'right'))]));
  for(let i=0;i<=210;i++){
   const t=10+i/60;
   if(i===26){f.p.indoorGHeld=prop;game.heldProp=prop;game.phase='craft';}
   if(i===72){f.p.action=null;f.p.position={x:output.x,y:f.r.room.y,z:output.z+.30};}
   if(i===120){f.p.action=reach('launch',12,{...output,y:output.y+1.8});game.phase='launch';}
   if(i===146){game.phase='result';game.heldProp=null;f.p.indoorGHeld=null;game.launchAt=12.42;game.launchYaw=0;game.placedProp={...prop,placedAt:12.42,yaw:0,height:1.65};}
   f.frame(t,game);
   for(const [view,hands] of bones.entries())for(const [hand,[fore,wrist,palm]] of hands.entries()){
    const w=wrist.getWorldPosition(new THREE.Vector3()),p=palm.getWorldPosition(new THREE.Vector3()),e=fore.getWorldPosition(new THREE.Vector3());
    bend[view]=Math.max(bend[view],THREE.MathUtils.radToDeg(w.clone().sub(e).angleTo(p.clone().sub(w))));
    if(i>=87&&i<120){const grip=f.view.getHandWorldTargets('me')[hand?'right':'left'];error[view]=Math.max(error[view],p.distanceTo(grip));}
   }
  }
  for(const [i,value] of bend.entries())assert.ok(value<55,'wrist bend in '+['third','first'][i]+' person: '+JSON.stringify({bend,error}));
  for(const value of error)assert.ok(value<.08,'mask grip misses '+JSON.stringify(error));
  measurements.cases.push({name:'visitor-mask-pick-hold-lift',passed:true,maxWristBendDegrees:bend,heldGripErrorMetres:error,views:['third','first'],frames:211});
 }finally{f.close();}
});
