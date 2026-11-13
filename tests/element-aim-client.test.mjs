import test from 'node:test';
import assert from 'node:assert/strict';
import {createAction} from '../src/action-rules.js';
import {createElementAimSender,getLookDirection} from '../src/element-aim.js';

test('mouse aim streams during anticipation and release, at 12Hz, without restarting the action',()=>{
  const sent=[],aim=createElementAimSender(msg=>sent.push(msg)),a=createAction('element-fire',10,{id:'cast',aimSeq:0,direction:getLookDirection(0,0)}),end=a.endAt;
  assert.equal(aim.update(a,10.1,getLookDirection(.4,.2)),true);
  assert.equal(aim.update(a,10.12,getLookDirection(.6,.2)),false);
  assert.equal(aim.update(a,10.2,getLookDirection(.6,.2)),true);
  assert.equal(aim.update(a,10.3,getLookDirection(.6,.2)),false);
  assert.equal(aim.update(a,a.effectAt+.2,getLookDirection(.8,-.3)),true);
  assert.equal(aim.update(a,a.recoverAt,getLookDirection(1,0)),false);
  assert.deepEqual(sent.map(m=>m.seq),[1,2,3]);assert.equal(a.endAt,end);assert.equal(a.aimSeq,0);
  assert.ok(sent.every(m=>Math.abs(Math.hypot(...Object.values(m.direction))-1)<1e-10));
});
test('aim never queues while a modal blocks input, on old servers, or for stale/invalid actions',()=>{
  const sent=[],aim=createElementAimSender(msg=>sent.push(msg)),a=createAction('element-water',5,{id:'a',aimSeq:4,direction:getLookDirection(0,0)});
  assert.equal(aim.update(a,5.2,getLookDirection(1,0),true),false);
  assert.equal(aim.update({...a,aimSeq:undefined},5.2,getLookDirection(1,0)),false);
  assert.equal(aim.update(a,4,getLookDirection(1,0)),false);
  assert.equal(aim.update(a,5.2,{x:NaN,y:0,z:1}),false);
  assert.equal(aim.update(a,5.2,{x:0,y:0,z:0}),false);
  assert.equal(aim.update(a,5.2,getLookDirection(1,0)),true);assert.equal(sent[0].seq,5);
  aim.reset();assert.equal(aim.update({...a,id:'b',aimSeq:0},5.3,getLookDirection(1,0)),true);assert.equal(sent[1].seq,1);
});
test('an immediate mouse turn waits for the authority acceptance window then sends the held direction',()=>{
  const sent=[],aim=createElementAimSender(msg=>sent.push(msg)),a=createAction('element-fire',10,{id:'first',aimSeq:0,aimAt:10,direction:getLookDirection(0,0)}),d=getLookDirection(1,.2);
  assert.equal(aim.update(a,10.01,d),false);assert.equal(aim.update(a,10.04,d),false);
  assert.equal(aim.update(a,10.09,d),true);assert.equal(sent.length,1);
  assert.deepEqual(sent[0].direction,d);
});
