import test from 'node:test';import assert from 'node:assert/strict';
import{scheduleInputEdge,trimInputHistory}from'../src/world-v1/input-edges.js';
import{createWorldPlayer,advanceWorldPlayerToTime,WORLD_LIMITS}from'../src/world-v1/game-rules.js';
const epoch=1790000000,controls=(seq,forward=0,extra={})=>({seq,forward,strafe:0,lift:0,yaw:0,pitch:0,sprint:false,...extra});
const edge=(seq,forward,edgeAt,extra={})=>controls(seq,forward,{edgeSeq:seq,edgeAt,...extra});
const near=(a,b,epsilon=.00001)=>assert.ok(Math.abs(a-b)<epsilon,`${a} != ${b}`);

test('same-batch 32ms press/release retains a real control interval and does not change physics time',()=>{
 const session={inputHistory:[]};const a=scheduleInputEdge(session,edge(1,1,10),epoch),b=scheduleInputEdge(session,edge(2,0,10.032),epoch);near(a.at,epoch);near(b.at,epoch+.032);assert.equal(b.forceNeutral,false);
 session.inputHistory.push({...a,input:edge(1,1,10),leaseSeconds:.75},{...b,input:edge(2,0,10.032),leaseSeconds:.75});let p=createWorldPlayer('a','A',epoch);
 p=advanceWorldPlayerToTime(p,session.inputHistory,epoch+.02,{});trimInputHistory(session.inputHistory,p.updatedAt);assert.equal(session.inputHistory.length,2);
 p=advanceWorldPlayerToTime(p,session.inputHistory,epoch+.05,{});near(-80-p.position.z,WORLD_LIMITS.walkSpeed*.032);near(p.updatedAt,epoch+.05);
});

test('600ms and 1s batches retain input edge spacing while real elapsed clock still caps movement speed',()=>{
 for(const duration of[.6,1]){const session={inputHistory:[]},start=edge(1,1,40),stop=edge(2,0,40+duration),a=scheduleInputEdge(session,start,epoch),b=scheduleInputEdge(session,stop,epoch);near(b.at-a.at,duration);session.inputHistory.push({...a,input:start,leaseSeconds:2},{...b,input:stop,leaseSeconds:2});let p=createWorldPlayer('p','P',epoch),previous=p;
  for(let tick=1;tick<=30;tick++){const time=epoch+tick*.05;p=advanceWorldPlayerToTime(p,session.inputHistory,time,{});assert.ok(Math.abs(p.position.z-previous.position.z)<=WORLD_LIMITS.walkSpeed*.05001);near(p.updatedAt,time);trimInputHistory(session.inputHistory,time);previous=p;}near(-80-p.position.z,WORLD_LIMITS.walkSpeed*duration);
 }
});

test('malformed clocks and sequence metadata do not mutate the session or schedule arbitrary futures',()=>{
 const session={};assert.ok(scheduleInputEdge(session,edge(1,1,20),epoch));const before=structuredClone(session);
 for(const packet of[edge(2,0,NaN),edge(2,0,Infinity),edge(2,0,-1),edge(2,0,1e12),edge(1,0,21),edge(2,0,21,{edgeSeq:3}),edge(2,0,21,{edgeSeq:-1}),edge(2,0,21,{edgeSeq:1.5}),edge(2,0,21,{forceNeutral:'true'}),edge(2,0,21,{forward:999})]){assert.equal(scheduleInputEdge(session,packet,epoch),null);assert.deepEqual(session,before);}
 assert.equal(scheduleInputEdge({...session,lastSeq:9},edge(2,0,21),epoch),null);
});

test('excess client-clock growth rejects movement but neutral can clear queued future controls',()=>{
 const session={};scheduleInputEdge(session,edge(1,1,0),epoch);const before=structuredClone(session);assert.equal(scheduleInputEdge(session,edge(2,-1,100),epoch),null);assert.deepEqual(session,before);
 const stopped=scheduleInputEdge(session,edge(3,0,100),epoch);assert.equal(stopped.at,epoch);assert.equal(stopped.forceNeutral,true);
 const backward=scheduleInputEdge(session,edge(4,0,99),epoch+.01);assert.equal(backward.forceNeutral,true);assert.equal(backward.at,epoch+.01);
});

test('heartbeats retain the current edge schedule and cannot overtake a pending press or release',()=>{
 const session={};scheduleInputEdge(session,edge(1,1,4),epoch);const stop=scheduleInputEdge(session,edge(2,0,4.6),epoch);
 const heartbeat=scheduleInputEdge(session,controls(3,0,{edgeSeq:2}),epoch+.1);near(heartbeat.at,stop.at);assert.equal(session.edgeSeq,2);assert.equal(scheduleInputEdge(session,controls(4,1,{edgeSeq:2}),epoch+.1),null);assert.equal(scheduleInputEdge(session,controls(4,0,{edgeSeq:4}),epoch+.1),null);
});

test('forced neutral is immediate, requires all controls released and starts a fresh timing anchor',()=>{
 const session={};scheduleInputEdge(session,edge(1,1,4),epoch);scheduleInputEdge(session,edge(2,0,5),epoch);const before=structuredClone(session);
 assert.equal(scheduleInputEdge(session,edge(3,1,5.1,{forceNeutral:true}),epoch+.1),null);assert.deepEqual(session,before);
 const stop=scheduleInputEdge(session,controls(4,0,{forceNeutral:true}),epoch+.1);near(stop.at,epoch+.1);assert.equal(stop.forceNeutral,true);
 const restart=scheduleInputEdge(session,edge(5,1,5.2),epoch+.2);near(restart.at,epoch+.2);
});

test('long idle, initial neutral heartbeats and old clients retain predictable receipt-time behavior',()=>{
 const legacy={};near(scheduleInputEdge(legacy,controls(1,1),epoch).at,epoch);assert.deepEqual(legacy,{});
 const session={};assert.ok(scheduleInputEdge(session,controls(1,0,{edgeSeq:0}),epoch));scheduleInputEdge(session,edge(2,1,1),epoch+.1);scheduleInputEdge(session,edge(3,0,1.032),epoch+.1);
 near(scheduleInputEdge(session,edge(4,1,301),epoch+300.1).at,epoch+300.1);
});

test('queue pruning keeps last consumed state and every pending edge; overload cannot remove the next press',()=>{
 const history=[0,.1,.2,.3,.4].map((t,i)=>({at:epoch+t,input:controls(i+1,i%2)}));trimInputHistory(history,epoch+.15);assert.deepEqual(history.map(x=>x.at),[.1,.2,.3,.4].map(x=>epoch+x));
 const future=Array.from({length:140},(_,i)=>({at:epoch+i*.001,input:controls(i+1,i%2)})),first=future[0],last=future.at(-1);trimInputHistory(future,epoch-.1);assert.equal(future.length,96);assert.equal(future[0],first);assert.equal(future.at(-1),last);
 const session={inputHistory:Array.from({length:95},(_,i)=>({at:epoch+.001+i*.001})),edgeSeq:1,edgeStamp:0,edgeScheduleAt:epoch,edgeHeld:'1:0:0:0',edgeOriginStamp:0,edgeOriginReceivedAt:epoch};assert.equal(scheduleInputEdge(session,edge(2,-1,.1),epoch),null);assert.equal(scheduleInputEdge(session,edge(3,0,.1),epoch).forceNeutral,true);
});
