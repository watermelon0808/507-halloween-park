import test from'node:test';import assert from'node:assert/strict';
import{createWorldClock,createWorldPrediction,locomotionFacing}from'../src/world-v1/motion.js';
import{createWorldPlayer,advanceWorldPlayer,validateWorldInput}from'../src/world-v1/game-rules.js';
test('fresh server snapshot cannot hold a newly pressed movement behind an asymmetric clock',()=>{
 const clock=createWorldClock(1000,0),prediction=createWorldPrediction();clock.sample(1000,0,200);clock.observe(1000.25,220);const p=createWorldPlayer('a','A',1000.25);prediction.receive(p,{});const next=clock.now(237),input={seq:1,forward:1,strafe:0,lift:0,yaw:0,pitch:0,sprint:false};prediction.advance(input,next,.017,{});assert.ok(prediction.presentation().z<p.position.z-.05);const before=clock.now(300);clock.observe(999,301);assert.ok(clock.now(302)>=before);
});
test('view/movement yaw remains independent from validated casting yaw and body faces its spell',()=>{
 const input={seq:1,forward:0,strafe:1,lift:0,yaw:0,pitch:0,sprint:false,aimYaw:-Math.PI/2,aimPitch:.3},p=createWorldPlayer('a','A',1000);p.action={id:'a',kind:'element-fire',element:'fire',effectAt:1001,endAt:1003};const next=advanceWorldPlayer(p,input,.05,1000.05,{});assert.ok(next.position.x>p.position.x);assert.ok(next.action.direction.x>.9);assert.equal(locomotionFacing(next,0,0),-Math.PI/2);assert.equal(validateWorldInput({...input,aimYaw:NaN}),null);assert.equal(validateWorldInput({...input,aimPitch:Infinity}),null);
});
