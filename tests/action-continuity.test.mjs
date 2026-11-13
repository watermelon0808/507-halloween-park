import test from 'node:test';
import assert from 'node:assert/strict';
import {createAction,getActionPose,getActionPosition} from '../src/action-rules.js';
import * as THREE from 'three';
import {createSkeleton} from '../src/avatar.js';

test('palms and torso remain continuous when anticipation becomes release or recovery',()=>{
  for(const kind of ['element-fire','element-water','element-lightning','giant','jump','fishing-cast','fishing-reel','strike','contact']){
    const action=createAction(kind,10);
    for(const boundary of [action.effectAt,action.recoverAt,action.endAt]){
      const a=getActionPose(action,boundary-.0001),b=getActionPose(action,boundary+.0001);
      for(const hand of ['left','right'])for(let i=0;i<3;i++)assert.ok(Math.abs((a[hand]?.[i]||0)*a.weight-(b[hand]?.[i]||0)*b.weight)<.004,`${kind} ${hand} jumps at ${boundary}`);
      assert.ok(Math.abs(a.crouch*a.weight-b.crouch*b.weight)<.004);
    }
  }
});

test('entering and leaving the water crossfades posture and limbs',()=>{
  const actor=createSkeleton(),hip=actor.group.getObjectByName('skeleton-hip-pivot');
  for(let i=0;i<60;i++)actor.update(1/60,{mode:'walk',time:i/60});
  const before=hip.rotation.x;
  actor.update(1/60,{mode:'dive',time:1});
  assert.ok(Math.abs(hip.rotation.x-before)<.12,'first swimming frame must not snap to a horizontal body');
  for(let i=0;i<120;i++)actor.update(1/60,{mode:'dive',time:1+i/60});
  const submerged=hip.rotation.x;assert.ok(submerged<-.45);
  actor.update(1/60,{mode:'walk',time:3});
  assert.ok(Math.abs(hip.rotation.x-submerged)<.12,'leaving the water also blends');
  actor.dispose();
});

test('minecart movement uses its own timed contract and ends at the real destination',()=>{
  const origin={x:0,y:-42,z:0},target={x:10,y:-42,z:15};
  const action=createAction('minecart-ride',10,{origin,target});
  assert.deepEqual(getActionPosition(action,10.8),origin);
  assert.deepEqual(getActionPosition(action,action.recoverAt),target);
  assert.ok(Object.values(getActionPosition(action,17)).every(Number.isFinite));
});
