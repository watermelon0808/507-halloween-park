import assert from 'node:assert/strict';import fs from 'node:fs';
import{createInputTimeCandidate,pruneConsumedInputCandidate,consumedInputTimeCandidate}from'./world-v1-input-time-candidate.mjs';
import{createWorldPlayer,advanceWorldPlayerToTime,WORLD_LIMITS}from'../src/world-v1/game-rules.js';
const base=1790000000,control=(seq,forward)=>({seq,forward,strafe:0,lift:0,yaw:0,pitch:0,sprint:false});
function batch({prune=pruneConsumedInputCandidate}={}){
 const schedule=createInputTimeCandidate(),history=[];let player=createWorldPlayer('batch','Batch',base),clientTime=100;
 const pattern=[[0,0],[.1,1],[.132,0],[.2,1],[.232,0],[.3,1],[.332,0],[.4,1],[.432,0],[.5,0]];
 for(const[index,[t,moving]]of pattern.entries()){
  const receipt=t===0?base:base+1,event=schedule.accept(control(index+1,moving),clientTime+t,receipt,t===0?base:base+1);assert.ok(event.accepted);history.push({...event,leaseSeconds:.75});
 }
 player={...player,updatedAt:base+1};const rows=[];
 for(let i=1;i<=30;i++){const time=base+1+i*.025;player=advanceWorldPlayerToTime(player,history,time,{});rows.push({time,position:player.position,ackInputTime:consumedInputTimeCandidate(history,time),lastSeq:player.lastSeq});prune(history,time);}
 return{distance:-80-player.position.z,expected:4*.032*WORLD_LIMITS.walkSpeed,playerTime:player.updatedAt,rows};
}
const protectedBatch=batch(),oldTrimBatch=batch({prune:h=>{if(h.length>1)h.splice(0,h.length-1);}});assert.ok(Math.abs(protectedBatch.distance-protectedBatch.expected)<.00001);assert.ok(oldTrimBatch.distance<protectedBatch.distance/2);
const hostile=createInputTimeCandidate(),accepted=[],rejected=[];for(let i=0;i<=1000;i++){const item=hostile.accept(control(i+1,1),i*.001,base,base);(item.accepted?accepted:rejected).push(item);}assert.ok(accepted.length>0&&rejected.length>0);assert.ok(accepted.every(x=>x.at<=base+.500001));
const stop=hostile.accept(control(2000,0),10000,base,base);assert.ok(stop.accepted&&stop.clearFuture&&stop.at===base);
const clock=createInputTimeCandidate(),first=clock.accept(control(1,1),5555,base,base),bad=clock.accept(control(2,1),5554,base+.1,base+.1),neutral=clock.accept(control(3,0),5554,base+.1,base+.1),legacy=clock.accept(control(4,1),undefined,base+.2,base+.2);assert.ok(first.accepted&&!bad.accepted&&neutral.accepted&&neutral.clearFuture&&legacy.legacy&&legacy.at===base+.2);
const report={createdAt:new Date().toISOString(),passed:true,scope:'Independent pure-CPU input-schedule candidate; not wired to any server or client and not a claimed complete game fix.',protectedBatch,oldTrimBatch,hostile:{accepted:accepted.length,rejected:rejected.length,maximumAcceptedAhead:Math.max(...accepted.map(x=>x.at-base)),neutralClearsFuture:stop.clearFuture},compatibility:{initialClockOffsetAllowed:true,decreasingClockRejected:true,neutralClockFailureStopsImmediately:true,legacyReceiptPathPreserved:true},limits:['A corresponding prediction policy is still necessary; this schedule alone does not resolve unacknowledged local edge rollback.','Only input schedule timestamps change; action/player clocks and physical elapsed-time integration remain untouched.','Changing server queue pruning is required to preserve unconsumed future edges.','Maximum real movement speed is still bounded by the shared server solver; client time is never passed as a physics delta.']};
fs.writeFileSync('output/world-v1-input-time-candidate-verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,protectedDistance:protectedBatch.distance,expected:protectedBatch.expected,oldPruneDistance:oldTrimBatch.distance,hostile:report.hostile}));
