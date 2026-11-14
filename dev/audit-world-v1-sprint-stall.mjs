import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {createWorldPlayer,advanceWorldPlayerToTime,validateWorldInput,getWorldInputLease} from '../src/world-v1/game-rules.js';
import {createWorldPrediction} from '../src/world-v1/motion.js';
import {scheduleInputEdge,trimInputHistory} from '../src/world-v1/input-edges.js';

// One shared real-time axis. The flat authored support isolates networking
// from scenery, water, walls and portals; it is not a park-art validation.
const EPOCH=1790000000,DURATION=60000;
const environment={colliders:[],walkSurfaces:[{id:'cpu-clear-support',vertices:[[-900,200,-1200],[900,200,-1200],[900,200,800],[-900,200,800]]}]};
const inWindow=(ms,windows)=>windows.some(([a,b])=>ms>=a&&ms<b);
const releaseAt=(ms,windows)=>windows.find(([a,b])=>ms>=a&&ms<b)?.[1]??ms;
const direction=yaw=>({x:-Math.sin(yaw),z:-Math.cos(yaw)});
const projection=(a,b,d)=>(b.x-a.x)*d.x+(b.z-a.z)*d.z;
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

export function simulateSprint({fps=60,tickMs=50,name='baseline',turn='straight',clientStalls=[],serverStalls=[],packetBatches=[],oneWayMs=0,durationMs=DURATION,predictionFactory=createWorldPrediction}={}){
 const yawAt=ms=>turn==='circle'?ms/1000*.15:turn==='gentle'?.7*Math.sin(ms/4000):turn==='right-angle'?Math.floor(ms/5000)*Math.PI/2:0;
 const packet=(seq,ms)=>({type:'input',seq,edgeSeq:1,forward:1,strafe:0,lift:0,yaw:yawAt(ms),pitch:0,sprint:true});
 let authority=createWorldPlayer('sprint','Sprint',EPOCH,{x:0,y:200,z:0});
 const prediction=predictionFactory();prediction.receive(authority,environment);
 const session={inputHistory:[],lastSeq:-1,input:null,inputAt:EPOCH,transportRttMs:oneWayMs*2,heldInputGapSeconds:0};
 let seq=1,nextFrame=1000/fps,lastFrame=0,lastSend=0,nextTick=tickMs,lastInboundAt=-1,lastOutboundAt=-1;
 const outbound=[],inbound=[],rows=[],reverseSamples=[],receiveChanges=[];
 const first={...packet(seq,0),edgeAt:0};prediction.noteInputEdge(1,EPOCH);prediction.setInput(first);
 function transmit(value,ms){const at=Math.max(lastOutboundAt,releaseAt(ms+oneWayMs,packetBatches));lastOutboundAt=at;outbound.push({at,value});}
 transmit(first,0);
 let previous=prediction.presentation(),previousYaw=0,maxReverse=0,trueReverse=0,cumulativeReverse=0,reverseFrames=0,trueReverseFrames=0,maxLagMs=0,maxDisplayError=0,maxCorrection=0,blockedFrames=0,maxFrameGapMs=0,maxReceiveBackwards=0;
 for(let ms=0;ms<=durationMs;ms++){
  if(!inWindow(ms,serverStalls)){
   while(outbound.length&&outbound[0].at<=ms){
    const {value}=outbound.shift(),receivedAt=EPOCH+ms/1000,schedule=scheduleInputEdge(session,value,receivedAt);assert.ok(schedule,'valid actual input scheduling');
    const input=validateWorldInput(value),gap=receivedAt-session.inputAt;
    session.heldInputGapSeconds=session.input&&gap>=0&&gap<=2?Math.max(gap,session.heldInputGapSeconds*Math.exp(-gap/8)):0;
    session.lastSeq=input.seq;session.input=input;session.inputAt=receivedAt;
    const frame={at:schedule.at,input,leaseSeconds:2},history=session.inputHistory;if(schedule.forceNeutral)history.length=0;
    if(history.at(-1)?.at===frame.at)history[history.length-1]=frame;else history.push(frame);trimInputHistory(history,authority.updatedAt);
   }
   if(ms>=nextTick){
    authority=advanceWorldPlayerToTime(authority,session.inputHistory,EPOCH+ms/1000,{...environment,inputLeaseSeconds:getWorldInputLease(session.transportRttMs,session.heldInputGapSeconds)});
    trimInputHistory(session.inputHistory,authority.updatedAt);
    const at=Math.max(lastInboundAt,releaseAt(ms+oneWayMs,packetBatches));lastInboundAt=at;inbound.push({at,state:structuredClone(authority)});nextTick=ms+tickMs;
   }
  }
  if(!inWindow(ms,clientStalls)){
   while(inbound.length&&inbound[0].at<=ms){
    const event=inbound.shift(),before=prediction.presentation(),beforeStats=prediction.stats();prediction.receive(event.state,environment);const after=prediction.presentation(),d=direction(previousYaw),back=-projection(before,after,d);
    maxReceiveBackwards=Math.max(maxReceiveBackwards,back);
    if(back>1e-5||prediction.stats().hardSnaps>beforeStats.hardSnaps)receiveChanges.push({ms,authorityTimeMs:(event.state.updatedAt-EPOCH)*1000,before,after,backwardAlongLastInput:back,authorityPosition:event.state.position,beforeStats,afterStats:prediction.stats()});
   }
  }
  if(ms+1e-6>=nextFrame){
   nextFrame+=1000/fps;if(inWindow(ms,clientStalls))continue;
   const dt=(ms-lastFrame)/1000,input=packet(++seq,ms);if(ms-lastSend>50){transmit(input,ms);lastSend=ms;}
   const state=prediction.advance(input,EPOCH+ms/1000,dt,environment),shown=prediction.presentation(),stats=prediction.stats(),current=projection(previous,shown,direction(input.yaw)),old=projection(previous,shown,direction(previousYaw));
   const reversed=Math.max(0,-current),both=Math.max(0,-Math.max(current,old));
   if(reversed>1e-5){reverseFrames++;cumulativeReverse+=reversed;if(reversed>maxReverse){maxReverse=reversed;reverseSamples.unshift({ms,frameGapMs:ms-lastFrame,previous,shown,yaw:input.yaw,previousYaw,forwardDisplacement:current,previousForwardDisplacement:old,statePosition:state.position,stats});reverseSamples.length=Math.min(reverseSamples.length,8);}}
   if(both>1e-5){trueReverseFrames++;trueReverse=Math.max(trueReverse,both);}
   maxLagMs=Math.max(maxLagMs,stats.simulationLagMs);maxDisplayError=Math.max(maxDisplayError,stats.remainingDisplayError);maxCorrection=Math.max(maxCorrection,stats.correctionDistance);maxFrameGapMs=Math.max(maxFrameGapMs,ms-lastFrame);if(state.blocked)blockedFrames++;
   rows.push({ms,position:shown,authorityPosition:{...authority.position},yaw:input.yaw,forwardDisplacement:current,oldForwardDisplacement:old,stats});previous=shown;previousYaw=input.yaw;lastFrame=ms;
  }
 }
 return{name,fps,tickMs,turn,durationMs,oneWayMs,clientStalls,serverStalls,packetBatches,frames:rows.length,reverseFrames,maxReverse,cumulativeReverse,trueReverseFrames,trueReverse,maxReceiveBackwards,maxLagMs,maxDisplayError,maxCorrection,maxFrameGapMs,blockedFrames,stats:prediction.stats(),reverseSamples,receiveChanges:receiveChanges.slice(-12),last:rows.at(-1)};
}

if(process.argv[1]?.replaceAll('\\','/').endsWith('/audit-world-v1-sprint-stall.mjs')){
 const motionHashBefore=hash('src/world-v1/motion.js'),cases=[];
 for(const fps of[8,20,60])for(const tickMs of[50,62])for(const turn of['straight','gentle','circle']){
  cases.push(simulateSprint({name:'steady',fps,tickMs,turn}));
  cases.push(simulateSprint({name:'client-stalls-and-batches',fps,tickMs,turn,clientStalls:[[5000,5300],[12000,12800],[21000,21500],[37000,37800],[48000,48300]],packetBatches:[[8000,8800],[28000,28500],[44000,44800]]}));
 }
 for(const fps of[8,20,60])for(const tickMs of[50,62]){
  cases.push(simulateSprint({name:'server-stalls',fps,tickMs,serverStalls:[[5000,5800],[21000,21300],[37000,37800]]}));
  cases.push(simulateSprint({name:'consecutive-server-and-joint-stalls',fps,tickMs,serverStalls:[[5000,5800],[6000,6800],[21000,21800],[22000,22800]],clientStalls:[[6000,6800],[22000,22800]]}));
  cases.push(simulateSprint({name:'right-angle-turns-and-batches',fps,tickMs,turn:'right-angle',oneWayMs:35,clientStalls:[[12000,12800],[37000,37500]],packetBatches:[[8000,8800],[28000,28800]]}));
 }
 const report={checkedAt:new Date().toISOString(),scope:'Pure CPU 60-second held-sprint simulations with a shared real-time axis, production prediction, production authoritative elapsed-time integration, and production input-edge scheduling. No browser, GPU, socket, service or motion/client edits.',sourceHashes:{motionBefore:motionHashBefore,motionAfter:hash('src/world-v1/motion.js'),rules:hash('src/world-v1/game-rules.js'),inputEdges:hash('src/world-v1/input-edges.js')},definitions:{reverse:'Negative displacement projected onto the current input forward direction.',trueReverse:'Negative displacement along both the previous-frame and current-frame input forward directions, excluding a normal turn-direction change.',lease:'Negotiated edge packets use the production two-second lease; sends follow the actual >50ms RAF poll.',stalls:'A stalled event loop does not run frames/packet handlers. Its first resumed authority tick uses production .25-second maximum catch-up.'},cases};
 fs.writeFileSync('output/world-v1-sprint-stall-cpu-audit.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({cases:cases.length,rows:cases.map(({name,fps,tickMs,turn,reverseFrames,maxReverse,trueReverseFrames,trueReverse,maxReceiveBackwards,maxLagMs,blockedFrames,stats})=>({name,fps,tickMs,turn,reverseFrames,maxReverse,trueReverseFrames,trueReverse,maxReceiveBackwards,maxLagMs,blockedFrames,hardSnaps:stats.hardSnaps,presentationClamps:stats.presentationClamps}))}));
}
