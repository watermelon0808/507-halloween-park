import test from 'node:test';
import assert from 'node:assert/strict';
import {BROOM,canUseBroomAt,resolveBroomStep} from '../src/broom-rules.js';
import {createAction} from '../src/action-rules.js';
import {isInLake} from '../src/adventure-rules.js';
import {BROOM_MAX_COMBINED_SPEED,updateFlightVelocity,getBroomMotionPolicy,resolveFlightMotion} from '../src/flight-motion.js';

const keys=(...codes)=>new Set(codes),zero=()=>({x:0,y:0,z:0});
function settle(held,yaw=0){const v=zero();for(let i=0;i<120;i++)updateFlightVelocity(v,{keys:held,yaw,dt:1/60});return v;}
const near=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);

test('WASD plus lift or descent preserves both axes without dividing normal planar speed',()=>{
  const forward=settle(keys('KeyW')),rising=settle(keys('KeyW','Space')),falling=settle(keys('KeyW','KeyT'));
  near(forward.z,-BROOM.speed);near(rising.z,forward.z);near(rising.y,BROOM.speed);near(falling.z,forward.z);near(falling.y,-BROOM.speed);
  const diagonal=settle(keys('KeyW','KeyD','Space'),.73);
  near(Math.hypot(diagonal.x,diagonal.z),BROOM.speed);near(diagonal.y,BROOM.speed);
  assert.ok(Math.hypot(diagonal.x,diagonal.y,diagonal.z)<14);
});

test('Shift accelerates combined controls within the existing authority cap of 14',()=>{
  const v=settle(keys('KeyW','KeyD','Space','ShiftLeft'));
  near(Math.hypot(v.x,v.y,v.z),BROOM_MAX_COMBINED_SPEED);
  assert.ok(Math.hypot(v.x,v.z)>BROOM.speed&&v.y>BROOM.speed,'boost improves both axes over normal combined movement');
  near(Math.hypot(...Object.values(settle(keys('Space','ShiftRight')))),BROOM.boostSpeed);
});

test('releasing lift keeps forward velocity; counter-steering altitude has no opposite residual',()=>{
  const v=settle(keys('KeyW','Space'));const horizontal=v.z;
  updateFlightVelocity(v,{keys:keys('KeyW'),dt:1/60});near(v.z,horizontal);assert.equal(v.y,0);
  Object.assign(v,settle(keys('KeyW','Space')));updateFlightVelocity(v,{keys:keys('KeyW','KeyT'),dt:1/60});assert.ok(v.y<0);near(v.z,horizontal);
  updateFlightVelocity(v,{keys:keys('KeyW','Space'),dt:1/60});assert.ok(v.y>0);
  updateFlightVelocity(v,{keys:keys('KeyW','Space','KeyT'),dt:1/60});assert.equal(v.y,0);near(v.z,horizontal);
});

test('arrows and Ctrl alias controls remain finite, and zero input never normalizes a zero vector',()=>{
  const a=settle(keys('ArrowUp','ArrowRight','ControlLeft')),b=settle(keys('KeyW','KeyD','KeyT'));
  near(a.x,b.x);near(a.y,b.y);near(a.z,b.z);
  const v={x:NaN,y:Infinity,z:-Infinity};updateFlightVelocity(v,{keys:keys(),dt:NaN,yaw:NaN});assert.deepEqual(v,zero());
  for(let i=0;i<60;i++)updateFlightVelocity(v,{keys:keys('Space'),dt:1/60});assert.ok(v.y>8.9);assert.equal(v.x,0);assert.equal(v.z,0);
});

test('mounting stays grounded, lift unlocks XZ progressively, and recovery admits held altitude keys',()=>{
  const action=createAction('broom-takeoff',10,{origin:{x:0,y:0,z:78},target:{x:0,y:2.5,z:78},targetMode:'fly'});
  const mount=getBroomMotionPolicy(action,10.8);assert.equal(mount.locked,true);assert.equal(mount.horizontalScale,0);assert.equal(mount.scriptedY,0);
  const lift=getBroomMotionPolicy(action,11.3);assert.ok(lift.horizontalScale>0&&lift.horizontalScale<1);assert.ok(lift.scriptedY>.08);assert.equal(lift.allowVertical,false);
  const recovery=getBroomMotionPolicy(action,11.9);assert.equal(recovery.locked,false);assert.equal(recovery.scriptedY,null);assert.equal(recovery.allowVertical,true);
  assert.equal(getBroomMotionPolicy(action,action.endAt),null);assert.equal(getBroomMotionPolicy(createAction('jump',10),10.3),null);
});

test('landing allows only checked micro-adjustment and reduces horizontal control before touchdown',()=>{
  const action=createAction('broom-land',20,{origin:{x:0,y:10,z:78},target:{x:0,y:0,z:78},effectAt:22.5,recoverAt:22.5,endAt:23.25});
  const high=getBroomMotionPolicy(action,21),low=getBroomMotionPolicy(action,22.4),ground=getBroomMotionPolicy(action,22.6);
  near(high.horizontalScale,.35);assert.ok(low.horizontalScale<.01);assert.equal(ground.locked,true);assert.equal(ground.horizontalScale,0);assert.equal(ground.scriptedY,0);
  const current={x:0,y:10,z:78},v={x:3,y:0,z:0};const safe=resolveFlightMotion(current,v,{dt:.05,scriptedY:9.9,landing:true,canLandAt:()=>true});assert.ok(safe.position.x>0);near(safe.position.y,9.9);
  const failClosed=resolveFlightMotion(current,{x:3,y:0,z:0},{dt:.05,scriptedY:9.9,landing:true});assert.equal(failClosed.position.x,0);near(failClosed.position.y,9.9);
});

test('a real station roof blocks ascent while legal horizontal flight continues',()=>{
  const current={x:0,y:4.6,z:-119};assert.ok(canUseBroomAt(current));
  const v={x:6,y:8,z:0},result=resolveFlightMotion(current,v,{dt:.1});
  assert.ok(result.blocked&&result.sliding);assert.ok(result.position.x>current.x);near(result.position.y,current.y);assert.equal(v.y,0);assert.equal(result.horizontalMoving,true);
  assert.equal(resolveBroomStep(current,result.position).blocked,false);
});

test('max height and water clearance clamp Y independently without stopping horizontal flight',()=>{
  const v={x:6,y:8,z:0},top=resolveFlightMotion({x:0,y:29.99,z:78},v,{dt:.1});near(top.position.y,30);assert.ok(top.position.x>0);assert.equal(v.y,0);
  const below={x:0,y:1,z:7},waterVelocity={x:6,y:-9,z:0},water=resolveFlightMotion(below,waterVelocity,{dt:.1});near(water.position.y,.8);assert.ok(water.position.x>0);assert.equal(waterVelocity.y,0);
  const shore={x:-13.8,y:2,z:7},land=resolveFlightMotion(shore,{x:12,y:0,z:0},{dt:.1,landing:true,scriptedY:1.9,canLandAt:p=>!isInLake(p.x,p.z)});assert.equal(land.position.x,shore.x);near(land.position.y,1.9);
});

test('pure lift leaves horizontal heading unchanged and collision/boundary blocks reset only blocked axes',()=>{
  const lift=resolveFlightMotion({x:0,y:5,z:78},{x:0,y:5,z:0},{dt:.05});assert.equal(lift.horizontalMoving,false);assert.equal(lift.moving,true);
  const v={x:6,y:4,z:-3},edge=resolveFlightMotion({x:0,y:5,z:78},v,{dt:.1,bounds:{minX:-1,maxX:0,minZ:70,maxZ:90}});
  assert.equal(edge.position.x,0);assert.equal(v.x,0);assert.ok(edge.position.y>5&&edge.position.z<78);assert.equal(v.y,4);assert.equal(v.z,-3);
});
