import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldPlayer,advanceWorldPlayer,advanceWorldPlayerToTime,validateWorldInput,getWorldInputLease,startWorldAction} from '../src/world-v1/game-rules.js';
import {scheduleInputEdge,trimInputHistory} from '../src/world-v1/input-edges.js';
import {createWorldPrediction} from '../src/world-v1/motion.js';

const epoch=1790000000;
function simulate({rtt=.3,jitter=.08,sprint=true,turn=true,wireTiming=true,mode='walk'}={}){
 const prediction=createWorldPrediction(),initial=createWorldPlayer('wan-turn','WAN turn',epoch,mode==='fly'?{x:0,y:110,z:-900}:undefined),session={lastSeq:-1,inputAt:-Infinity,inputHistory:[]},uploads=[],downloads=[],trace=[];initial.mode=mode;
 let server=initial,seq=0,edgeSeq=0,lastSignature='0:0:0:0',lastUpload=0,lastDownload=0,lastSend=-1,lastShown=null,ideal=initial,maxSide=0,maxReverse=0,maxError=0,holdReverse=0,stopDrift=0,stoppedAt=null,lastControls={seq:0,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false};
 prediction.receive(initial,{});
 function controls(t){return{type:'input',seq:++seq,edgeSeq,forward:t>=.1&&t<5.2?1:0,strafe:0,lift:0,yaw:turn?Math.min(Math.PI/2,Math.max(0,t-2)*Math.PI/2):0,pitch:0,sprint:t>=.1&&t<5.2&&sprint};}
 function send(packet,t){lastUpload=Math.max(lastUpload,t+rtt/2+jitter*Math.sin(t*8.7));uploads.push({at:lastUpload,packet});}
 for(let step=1;step<=4800;step++){
  const t=step/600,time=epoch+t;
  while(uploads[0]?.at<=t){const{packet}=uploads.shift(),v=validateWorldInput(packet),schedule=scheduleInputEdge(session,packet,time);if(!schedule)throw Error('fixture input rejected');session.lastSeq=v.seq;session.input=v;session.inputAt=time;const frame={at:schedule.at,input:v,leaseSeconds:2};if(session.inputHistory.at(-1)?.at===frame.at)session.inputHistory[session.inputHistory.length-1]=frame;else session.inputHistory.push(frame);trimInputHistory(session.inputHistory,server.updatedAt);}
  if(step%30===0){server=advanceWorldPlayerToTime(server,session.inputHistory,time,{inputLeaseSeconds:getWorldInputLease(rtt*1000)});trimInputHistory(session.inputHistory,server.updatedAt);lastDownload=Math.max(lastDownload,t+rtt/2+jitter*Math.sin(t*6.3+2));const snapshot=structuredClone(server);if(!wireTiming)delete snapshot.lastInputAt;downloads.push({at:lastDownload,player:snapshot});}
  while(downloads[0]?.at<=t)prediction.receive(downloads.shift().player,{});
  if(step%10!==0)continue;
  const input=controls(t),signature=[input.forward,input.strafe,input.lift,input.sprint?1:0].join(':');
  const changed=signature!==lastSignature;
  // Native key events first integrate the old held keys up to their event
  // time, then mark and send the new edge (synchronizeInputEdge/flushInputEdge).
  if(changed){const old={...lastControls,seq:input.seq};prediction.advance(old,time,0,{});ideal=advanceWorldPlayer(ideal,old,1/60,time,{});input.seq=++seq;lastSignature=signature;edgeSeq=input.seq;input.edgeSeq=edgeSeq;input.edgeAt=t;prediction.noteInputEdge(input.seq,time);prediction.setInput(input);send(input,t);lastSend=t;}
  else if(t-lastSend>=.0499){send(input,t);lastSend=t;}
  const state=prediction.advance(input,time,1/60,{}),shown=prediction.presentation();if(!changed)ideal=advanceWorldPlayer(ideal,input,1/60,time,{});lastControls=input;
  if(lastShown){const x=shown.x-lastShown.x,z=shown.z-lastShown.z,forward=-Math.sin(input.yaw)*x-Math.cos(input.yaw)*z,side=Math.cos(input.yaw)*x-Math.sin(input.yaw)*z;if(input.forward){maxSide=Math.max(maxSide,Math.abs(side)*60);maxReverse=Math.max(maxReverse,-forward);if(t>1&&t<1.8)holdReverse=Math.max(holdReverse,-forward);}if(!input.forward&&t>=5.2){stoppedAt??=lastShown;stopDrift=Math.max(stopDrift,Math.hypot(shown.x-stoppedAt.x,shown.z-stoppedAt.z));}}
  maxError=Math.max(maxError,Math.hypot(shown.x-ideal.position.x,shown.z-ideal.position.z));
  if(step%30===0)trace.push({t,shown:{...shown},state:state.position,authority:server.position,seq:input.seq,ack:server.lastSeq,stats:prediction.stats()});
  lastShown=shown;
 }
 return{rtt,jitter,sprint,turn,wireTiming,mode,maxSide,maxReverse,maxError,holdReverse,stopDrift,finalError:Math.hypot(lastShown.x-ideal.position.x,lastShown.z-ideal.position.z),stats:prediction.stats(),trace};
}

test('trusted consumed-input time excludes queued future controls and expired or forged timing',()=>{
 const initial=createWorldPlayer('consumed','Consumed',epoch),input=seq=>({seq,forward:1,strafe:0,lift:0,yaw:0,pitch:0,sprint:false,lastInputAt:1e12}),history=[{at:epoch,input:input(1),leaseSeconds:.35},{at:epoch+.4,input:input(2),leaseSeconds:.35}];
 let state=advanceWorldPlayerToTime(initial,history,epoch+.1,{});assert.equal(state.lastSeq,1);assert.equal(state.lastInputAt,epoch);
 state=advanceWorldPlayerToTime(state,history,epoch+.45,{});assert.equal(state.lastSeq,2);assert.equal(state.lastInputAt,epoch+.4);
 for(let i=1;i<=12;i++)state=advanceWorldPlayerToTime(state,history,epoch+.45+i*.05,{});assert.equal(state.lastInputAt,null);
});

test('new timing cannot delay authoritative collision, travel, boarding or timed action choreography',()=>{
 for(const kind of['blocked','travel','ride','jump','broom','airborne','mode']){
  const initial=createWorldPlayer('safety','Safety',epoch),prediction=createWorldPrediction(),input={seq:2,forward:1,strafe:0,lift:0,yaw:0,pitch:0,sprint:false};prediction.receive(initial,{});prediction.noteInputEdge(1,epoch);prediction.advance(input,epoch+.1,.1,{});
  const authority={...structuredClone(initial),lastSeq:2,updatedAt:epoch+.15,lastInputAt:epoch+.05};
  if(kind==='blocked')authority.blocked='wall';
  if(kind==='travel'){authority.travelEpoch=1;authority.position={x:40,y:4,z:-80};}
  if(kind==='ride')authority.ride={id:'carousel'};
  if(kind==='jump')authority.action={kind:'jump',id:'jump',startAt:epoch+.1,effectAt:epoch+.2,recoverAt:epoch+.8,endAt:epoch+.9,origin:{...initial.position}};
  if(kind==='broom')authority.action={kind:'broom-takeoff',id:'broom',startAt:epoch+.1,effectAt:epoch+.2,recoverAt:epoch+.8,endAt:epoch+.9,origin:{...initial.position}};
  if(kind==='airborne')authority.grounded=false;
  if(kind==='mode')authority.mode='fly';
  const received=prediction.receive(authority,{});assert.equal(prediction.stats().timelineRebases,0,kind);assert.equal(received.blocked,authority.blocked);assert.equal(received.action?.id,authority.action?.id);assert.equal(received.ride?.id,authority.ride?.id);
 }
});

test('moving element casts retain their absolute gesture clock and the replayed live aim',()=>{
 const p=createWorldPlayer('casting','Casting',epoch),casting=startWorldAction(p,{kind:'cast',element:'fire',direction:{x:0,y:0,z:-1}},epoch,{}).player,prediction=createWorldPrediction(),input={seq:2,forward:1,strafe:0,lift:0,yaw:.3,aimYaw:.3,pitch:0,aimPitch:0,sprint:true};
 prediction.receive(casting,{});prediction.noteInputEdge(1,epoch);prediction.advance(input,epoch+.1,.1,{});prediction.advance({...input,seq:3,yaw:.7,aimYaw:.7},epoch+.3,.2,{});
 const authority=advanceWorldPlayer(casting,input,.2,epoch+.2,{});authority.lastInputAt=epoch+.15;const state=prediction.receive(authority,{});
 assert.equal(prediction.stats().timelineRebases,1);assert.equal(state.action.id,casting.action.id);assert.equal(state.action.effectAt,casting.action.effectAt);assert.ok(Math.abs(state.action.direction.x+Math.sin(.7))<1e-8);assert.ok(Math.abs(state.action.direction.z+Math.cos(.7))<1e-8);
});

test('WAN run/turn/stop aligns acknowledged input history instead of replaying delayed wall-clock controls',t=>{
 for(const rtt of[.15,.3,.5]){
  const before=simulate({rtt,jitter:0,wireTiming:false}),after=simulate({rtt,jitter:0});
  assert.equal(after.stats.hardSnaps,0);assert.ok(after.stats.timelineRebases>50);assert.ok(after.maxSide<.6);assert.ok(after.stopDrift<.2);assert.ok(after.stopDrift<before.stopDrift*.25);
  t.diagnostic(JSON.stringify({before:{...before,trace:undefined},after:{...after,trace:undefined}}));
 }
});

test('ordered WAN jitter preserves held progression and reduces release drift without hiding server disagreement',t=>{
 for(const rtt of[.15,.3,.5]){
  const before=simulate({rtt,jitter:.08,wireTiming:false}),after=simulate({rtt,jitter:.08});
  assert.equal(after.stats.hardSnaps,0);assert.equal(after.maxReverse,0);assert.ok(after.maxError<before.maxError);assert.ok(after.stopDrift<before.stopDrift*.85);
  t.diagnostic(JSON.stringify({before:{...before,trace:undefined},after:{...after,trace:undefined},limitation:'Real server paths still differ under variable uplink delivery; this does not remove line latency.'}));
 }
});

test('acknowledged history also keeps flying and walking speeds unchanged across WAN turns',t=>{
 for(const[mode,sprint]of[['walk',false],['fly',false],['fly',true]]){
  const before=simulate({rtt:.5,jitter:0,mode,sprint,wireTiming:false}),after=simulate({rtt:.5,jitter:0,mode,sprint});
  assert.equal(after.stats.hardSnaps,0);assert.equal(after.maxReverse,0);assert.ok(after.stopDrift<before.stopDrift*.25);assert.ok(after.maxSide<1.5);
  t.diagnostic(JSON.stringify({mode,sprint,before:{...before,trace:undefined},after:{...after,trace:undefined}}));
 }
});
