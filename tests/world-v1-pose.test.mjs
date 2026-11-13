import test from 'node:test';
import assert from 'node:assert/strict';
import {createAction,getActionPose} from '../src/action-rules.js';
import {getFishingPose} from '../src/fishing-view.js';

test('pitched mobile casts steer release hands without changing anticipation or snapping at release',()=>{
 for(const kind of ['element-fire','element-water','element-lightning']){
  const base=createAction(kind,100),aimed={...base,aimPitch:.7};
  assert.deepEqual(getActionPose(aimed,100.1),getActionPose(base,100.1));
  const level=getActionPose(base,base.effectAt+.3),up=getActionPose(aimed,base.effectAt+.3);
  assert.ok(up.right[1]>level.right[1]);
  const a=getActionPose(aimed,base.effectAt-.001),b=getActionPose(aimed,base.effectAt+.001);
  assert.ok(Math.hypot(...a.right.map((x,i)=>x-b.right[i]))<.025);
 }
});
test('a cast into a different lake lands at its authoritative water time and retrieves along the same line',()=>{
 const action=createAction('fishing-cast',100,{effectAt:100.5,recoverAt:101.35,endAt:101.7,origin:{x:140,y:8,z:-400}});
 const target={x:152,y:3,z:-410},p={position:action.origin,action,fishing:{origin:action.origin,target,releaseAt:100.5,waterAt:101.35,biteAt:106}};
 const before=getFishingPose(p,101.1),landed=getFishingPose(p,101.35);
 assert.ok(before.bob.distanceTo(landed.waterTarget)>.1);
 assert.ok(Math.abs(landed.bob.x-target.x)<1e-8&&Math.abs(landed.bob.z-target.z)<1e-8);
 assert.ok(Math.abs(landed.bob.y-(target.y+.07))<.02);
 p.action=createAction('fishing-reel',107,{effectAt:107.3,recoverAt:107.95,endAt:108.45,target});
 const end=getFishingPose(p,107.95);assert.ok(end.bob.distanceTo(end.tip)<1e-8);
});
