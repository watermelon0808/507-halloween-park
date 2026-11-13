import test from 'node:test';
import assert from 'node:assert/strict';
import {canUseBroomAt,resolveBroomStep,resolveBroomSlidingStep} from '../src/broom-rules.js';

test('the authored harbor blocks posts and head-height roof sweeps while leaving the real canopy clearance usable',()=>{
  assert.equal(canUseBroomAt({x:291.5,y:2,z:38.7}),false);
  const step=y=>resolveBroomStep({x:288,y,z:42},{x:302,y,z:42});
  assert.equal(step(4).blocked,true,'outside-to-outside motion cannot tunnel the rider head through the canopy');
  assert.equal(step(2.9).blocked,false,'the open passage beneath the raised barrel canopy stays open');
});

test('holding forward and ascend against a canopy slides below the roof without bypassing strict server collision',()=>{
  const a={x:289.7,y:3.4,z:42},b={x:290.2,y:3.9,z:42};
  assert.equal(resolveBroomStep(a,b).blocked,true);
  const slide=resolveBroomSlidingStep(a,b);
  assert.equal(slide.sliding,true);assert.equal(slide.position.y,a.y);assert.ok(slide.position.x>a.x);
  assert.equal(resolveBroomStep(a,slide.position).blocked,false,'the final endpoint is still a valid straight authoritative sweep');
  const tunnel=resolveBroomSlidingStep({x:288,y:4,z:42},{x:302,y:4,z:42});
  assert.deepEqual(tunnel.position,{x:288,y:4,z:42});
});
