import test from'node:test';import assert from'node:assert/strict';import{castAim,castPoseAim,getCastAimMode}from'../src/world-v1/aim-control.js';import{advanceWorldPlayerToTime,createWorldPlayer,startWorldAction}from'../src/world-v1/game-rules.js';import{locomotionFacing}from'../src/world-v1/motion.js';
import {getActionPose} from '../src/action-rules.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
test('third person casts follow eight intended travel headings with a stationary camera',()=>{const seen=new Set();for(const[f,s]of[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]]){const a=castAim({forward:f,strafe:s}),n=Math.hypot(f,s);near(a.direction.x,s/n);near(a.direction.z,-f/n);seen.add(a.yaw.toFixed(6));}assert.equal(seen.size,8);});
test('idle cast keeps actual body facing; first person and deliberate reticle override it',()=>{near(castAim({bodyYaw:Math.PI/2}).direction.x,-1);near(castAim({bodyYaw:Math.PI/2,firstPerson:true}).direction.z,-1);near(castAim({strafe:1,reticle:true}).direction.z,-1);});
test('vertical and diagonal casts remain normalized and do not mutate camera or movement input',()=>{const v={lookYaw:1,bodyYaw:2,pitch:.7,forward:1,strafe:1},before=structuredClone(v),a=castAim(v);near(Math.hypot(...Object.values(a.direction)),1);near(a.direction.y,Math.sin(.7));assert.deepEqual(v,before);});
test('stable reticle is the default while an explicit body-facing choice is preserved',()=>{const make=data=>({getItem:key=>data[key]??null});assert.equal(getCastAimMode(make({})),'reticle');assert.equal(getCastAimMode(make({'world-v1-aim-mode-v2':'avatar'})),'reticle');assert.equal(getCastAimMode(make({'world-v1-aim-mode-v3':'avatar'})),'avatar');assert.equal(getCastAimMode(make({'world-v1-aim-mode-v3':'reticle'})),'reticle');assert.equal(getCastAimMode(make({'world-v1-aim-mode-v3':'invalid'})),'reticle');});
test('the main park starts with body-facing aim even when the old build saved a camera preference',()=>{
 const make=data=>({getItem:key=>data[key]??null});
 assert.equal(getCastAimMode(make({}),true),'avatar');
 assert.equal(getCastAimMode(make({'world-v1-aim-mode-v3':'reticle'}),true),'avatar');
 assert.equal(getCastAimMode(make({'world-v1-main-aim-mode-v4':'reticle'}),true),'reticle');
});
test('main-park body aim follows the shown forward through movement, stopping and independent camera turns',()=>{
 for(const [bodyYaw,x,z] of [[0,0,-1],[Math.PI/2,-1,0],[Math.PI,0,1],[-Math.PI/2,1,0]]){
  for(const forward of [0,1]){
   const a=castAim({bodyYaw,bodyFacing:true,lookYaw:.8,pitch:.7,reticle:true,firstPerson:true,forward,strafe:1,
    origin:{x:0,y:1.3,z:0},target:{x:0,y:1.3,z:5}});
   near(a.direction.x,x);near(a.direction.z,z);near(a.direction.y,0);
  }
 }
});
test('off-centre third-person casting converges on the camera target rather than a parallel displaced ray',()=>{const origin={x:2,y:1.3,z:0},target={x:0,y:2,z:-12},before=structuredClone({origin,target});for(const firstPerson of[false,true]){const a=castAim({origin,target,reticle:true,firstPerson}),distance=Math.hypot(target.x-origin.x,target.y-origin.y,target.z-origin.z);for(const k of['x','y','z'])near(origin[k]+a.direction[k]*distance,target[k]);}assert.deepEqual({origin,target},before);const body=castAim({origin,target,bodyYaw:Math.PI,reticle:false});near(body.direction.z,1);});
test('replayed movement and expired inputs preserve the accepted cast direction for all five spells',()=>{
 const oldInput={seq:9,forward:0,strafe:0,lift:0,sprint:false,yaw:0,pitch:0,aimYaw:0};
 for(const element of ['fire','water','lightning','ice','shadow']){
  const p=createWorldPlayer('a','A',1000),aim=castAim({reticle:true,lookYaw:Math.PI});
  const started=startWorldAction(p,{kind:'cast',element,direction:aim.direction,aimSeq:10},1000);
  assert.equal(started.error,undefined);
  const replayed=advanceWorldPlayerToTime(started.player,[{at:999.75,input:oldInput}],1000.22);
  near(replayed.action.direction.z,1);
  near(replayed.yaw,0);
  near(locomotionFacing(replayed,Math.PI,0),0);
  assert.equal(replayed.action.aimSeq,10);
 }
});
test('a valid later view steers through windup and the released direction stays fixed during recovery',()=>{
 const p=createWorldPlayer('a','A',1000);
 const {player}=startWorldAction(p,{kind:'cast',element:'lightning',aimSeq:10},1000);
 const controls={seq:11,forward:0,strafe:0,lift:0,sprint:false,yaw:0,pitch:0,aimYaw:Math.PI/2};
 const aimed=advanceWorldPlayerToTime(player,controls,player.action.effectAt);
 near(aimed.action.direction.x,-1);
 const recovering=advanceWorldPlayerToTime(aimed,{...controls,seq:12,aimYaw:Math.PI},aimed.action.effectAt+.1);
 near(recovering.action.direction.x,-1);
 assert.equal(recovering.action.aimSeq,11);
});
test('a wall behind the player cannot turn a reticle cast to the opposite direction',()=>{
 const origin={x:0,y:1.3,z:0};
 for(const target of [{x:0,y:1.5,z:1},{x:1,y:1.5,z:-.02}]){
  const a=castAim({reticle:true,lookYaw:0,origin,target});
  near(a.direction.z,-1);near(a.direction.x,0);
 }
});
test('cast pose aims the hands relative to body yaw while preserving anticipation',()=>{
 const {player}=startWorldAction(createWorldPlayer('a','A',1000),{kind:'cast',element:'fire'},1000);
 const {action}=player,bent={...action,...castPoseAim({x:1,y:.25,z:-.4},0)};
 assert.deepEqual(getActionPose(bent,action.startAt+.18).right,getActionPose(action,action.startAt+.18).right);
 const forward=getActionPose(action,action.effectAt+.14).right,side=getActionPose(bent,action.effectAt+.14).right;
 assert.ok(side[0]>forward[0]+.22);
 assert.ok(side[1]>forward[1]+.05);
});
test('a vertical aimed cast preserves heading instead of inventing a180 degree turn',()=>{const p={...createWorldPlayer('a','A',1000),aimYaw:1.2};const r=startWorldAction(p,{kind:'cast',element:'water',direction:{x:0,y:1,z:0}},1000,{});near(r.player.aimYaw,1.2);near(r.player.aimPitch,Math.PI/2);});
