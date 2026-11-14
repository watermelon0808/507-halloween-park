import test from'node:test';import assert from'node:assert/strict';import{createWorldPrediction}from'../src/world-v1/motion.js';import{createWorldPlayer,advanceWorldPlayer}from'../src/world-v1/game-rules.js';
const input=(seq,forward)=>({seq,forward,strafe:0,lift:0,yaw:0,pitch:0,sprint:false});
test('a slightly shorter acknowledged tap does not visibly roll backwards while idle; next movement converges',()=>{
 const p=createWorldPlayer('tap','Tap',1000),prediction=createWorldPrediction();prediction.receive(p,{});prediction.noteInputEdge(1,1000);prediction.advance(input(1,1),1000.10,.10,{});prediction.noteInputEdge(2,1000.10);prediction.setInput(input(2,0));const shown=prediction.presentation();
 const authority=advanceWorldPlayer(p,input(1,1),.08,1000.08,{});authority.lastSeq=2;authority.updatedAt=1000.10;authority.velocity={x:0,y:0,z:0};prediction.receive(authority,{});
 for(let i=1;i<=90;i++) {prediction.advance(input(2+i,0),1000.1+i/60,1/60,{});assert.ok(prediction.presentation().z<=shown.z+1e-9);}
 assert.ok(prediction.stats().idleStopHolds>0);assert.ok(prediction.stats().remainingDisplayError<=.18);
 const before=prediction.presentation().z;prediction.advance(input(100,1),1001.62,.02,{});assert.ok(prediction.presentation().z<before);for(let i=1;i<=60;i++)prediction.advance(input(100+i,1),1001.62+i/60,1/60,{});assert.ok(prediction.stats().remainingDisplayError<.001);
});
