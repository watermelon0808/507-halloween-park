import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldPlayer,startWorldAction,advanceWorldPlayerToTime,worldLookDirection} from '../src/world-v1/game-rules.js';
import {locomotionFacing} from '../src/world-v1/motion.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`),sameDirection=(actual,expected)=>{for(const axis of['x','y','z'])near(actual[axis],expected[axis])};

test('an omitted cast direction preserves current independent aim before saving the accepted preparation pose',()=>{
 for(const element of['fire','water','lightning','ice','shadow'])for(const[yaw,pitch]of[[Math.PI,0],[Math.PI/2,.4],[-Math.PI/2,-.7],[0,-Math.PI/2],[1.2,Math.PI/2]]){
  const p=createWorldPlayer('aim','Aim',1000,{x:0,y:100,z:0});p.aimYaw=yaw;p.aimPitch=pitch;const before=structuredClone(p),r=startWorldAction(p,{kind:'cast',element},1000,{});assert.ifError(r.error);
  sameDirection(r.player.action.direction,worldLookDirection(yaw,pitch));near(r.player.aimPitch,pitch);near(r.player.aimYaw,yaw);near(locomotionFacing(r.player,0,0),yaw);assert.deepEqual(p,before);
 }
});

test('a cast without prior aim fields retains the body yaw/pitch fallback',()=>{
 const p=createWorldPlayer('body','Body',1000,{x:0,y:100,z:0});p.yaw=.8;p.pitch=-.3;const r=startWorldAction(p,{kind:'cast',element:'water'},1000,{});assert.ifError(r.error);sameDirection(r.player.action.direction,worldLookDirection(p.yaw,p.pitch));near(r.player.aimYaw,p.yaw);near(r.player.aimPitch,p.pitch);
});

test('an explicit accepted direction still overrides stale aim immediately and live moving aim can replace it during windup',()=>{
 const p=createWorldPlayer('explicit','Explicit',1000,{x:0,y:100,z:0});p.aimYaw=Math.PI;p.aimPitch=.5;const r=startWorldAction(p,{kind:'cast',element:'fire',direction:{x:1,y:0,z:0}},1000,{});assert.ifError(r.error);near(r.player.aimYaw,-Math.PI/2);near(r.player.aimPitch,0);sameDirection(r.player.action.direction,{x:1,y:0,z:0});near(locomotionFacing(r.player,0,0),-Math.PI/2);
 const controls={seq:1,forward:0,strafe:1,lift:0,sprint:false,yaw:0,pitch:0,aimYaw:0,aimPitch:-.4},moving=advanceWorldPlayerToTime(r.player,controls,1000.2,{});assert.ok(moving.position.x>p.position.x);sameDirection(moving.action.direction,worldLookDirection(0,-.4));near(locomotionFacing(moving,0,0),0);
});
