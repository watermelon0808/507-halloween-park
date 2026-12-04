import assert from 'node:assert/strict';
import test from 'node:test';
import {AnimationClip,Group,QuaternionKeyframeTrack,VectorKeyframeTrack} from 'three';
import {dayVisitorBroomTransition,loadDayVisitorBroomMotion,VISITOR_BROOM_MOTION_NODE} from '../src/world-v1/day-visitor-broom.js';

const phases={mountVisiblePhase:.14,mountLiftPhase:.78,mountFlightPhase:.95,
 landContactPhase:.28,landDismountPhase:.45,landHiddenPhase:.93};

function fixture(landStart=[0,.818,-.12]){
 const root=new Group(),prop=new Group();
 prop.name=VISITOR_BROOM_MOTION_NODE;
 prop.userData={...phases};
 root.add(prop);
 const frame=(name,positions)=>[name,new AnimationClip(name,2,[
  new VectorKeyframeTrack(prop.name+'.position',[0,2],positions),
  new QuaternionKeyframeTrack(prop.name+'.quaternion',[0,2],[0,1,0,0,0,1,0,0]),
 ])];
 const clips=new Map([frame('mount',[.35,.2,-.1,0,.818,-.12]),frame('land',[...landStart,.35,.2,-.1])]);
 return {root,clips};
}

test('the authored broom uses a matching mount endpoint and landing entry',()=>{
 const {root,clips}=fixture();
 const profile=loadDayVisitorBroomMotion(root,clips);
 assert.ok(profile.steadyPosition.distanceTo({x:0,y:.818,z:-.12})<1e-6);
 assert.deepEqual(profile.steadyRotation.toArray(),[0,1,0,0]);
 const incompatible=fixture([.2,.818,-.12]);
 assert.throws(()=>loadDayVisitorBroomMotion(incompatible.root,incompatible.clips),/姿势不连续/);
});

test('broom animation follows lift, air settle and real touchdown through different descent lengths',()=>{
 const mount={kind:'broom-takeoff',startAt:7,effectAt:7.96,recoverAt:8.48,endAt:8.66};
 const sample=(action,time)=>dayVisitorBroomTransition(phases,action,time);
 assert.deepEqual(sample(mount,7),{name:'mount',phase:0,visible:false});
 assert.ok(sample(mount,7.26).visible);
 assert.equal(sample(mount,mount.effectAt).phase,phases.mountLiftPhase);
 assert.equal(sample(mount,mount.recoverAt).phase,phases.mountFlightPhase);
 for(const descent of [.48,2.45]){
  const effectAt=12+descent,land={kind:'broom-land',startAt:12,effectAt,recoverAt:effectAt+.18,endAt:effectAt+.68};
  assert.deepEqual(sample(land,12),{name:'land',phase:0,visible:true});
  assert.equal(sample(land,effectAt).phase,phases.landContactPhase);
  assert.equal(sample(land,land.recoverAt).phase,phases.landDismountPhase);
  assert.ok(sample(land,land.endAt-.1).visible);
  assert.equal(sample(land,land.endAt-.02).visible,false);
  assert.equal(sample(land,land.endAt).phase,1);
 }
});
