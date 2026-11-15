import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldPlayer,advanceWorldPlayerToTime,validateWorldInput,startWorldAction,getWorldInputLease} from '../src/world-v1/game-rules.js';
import {scheduleInputEdge,trimInputHistory} from '../src/world-v1/input-edges.js';
import {createWorldPrediction} from '../src/world-v1/motion.js';

const epoch=1790000000,environment={};
function simulateJump({rtt=.5,jitter=.08,predict=true,mash=true,turn=false,taps=7}={}){
 const initial=createWorldPlayer('wan-jump','WAN jump',epoch,{x:0,y:4.014999866485596,z:68}),prediction=createWorldPrediction(),session={lastSeq:-1,inputHistory:[]},uploads=[],downloads=[];
 let authority=initial,seq=0,edgeSeq=0,signature='0:0:0:0',lastSend=-1,lastUpload=0,lastDownload=0,lastShown=null,current={seq:0,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false},firstRise=null,maxHeight=0,maxReverse=0,maxCorrection=0,accepted=0,rejected=0,sentJumps=0;
 const presses=mash?Array.from({length:taps},(_,i)=>1+i*.14):[1],trace=[];let pressIndex=0;
 prediction.receive(initial,environment);
 const upload=(message,t)=>{lastUpload=Math.max(lastUpload,t+rtt/2+jitter*Math.sin(t*8.7));uploads.push({at:lastUpload,message});};
 const download=(message,t)=>{lastDownload=Math.max(lastDownload,t+rtt/2+jitter*Math.sin(t*6.3+2));downloads.push({at:lastDownload,message});};
 for(let step=1;step<=(taps>7?7200:3600);step++){
  const t=step/600,time=epoch+t;
  while(uploads[0]?.at<=t){const{message:m}=uploads.shift();if(m.type==='input'){
   const input=validateWorldInput(m),schedule=scheduleInputEdge(session,m,time);assert.ok(schedule);session.lastSeq=input.seq;session.input=input;
   const frame={at:schedule.at,input,leaseSeconds:2};if(session.inputHistory.at(-1)?.at===frame.at)session.inputHistory[session.inputHistory.length-1]=frame;else session.inputHistory.push(frame);trimInputHistory(session.inputHistory,authority.updatedAt);
  }else{
   const result=startWorldAction(authority,m,time,environment);
   if(result.error){rejected++;if(predict)download({type:'jump-result',accepted:false,requestId:m.requestId,player:structuredClone(authority)},t);}
   else{authority=result.player;authority.action.requestId=m.requestId;accepted++;if(predict)download({type:'jump-result',accepted:true,requestId:m.requestId,action:structuredClone(authority.action)},t);}
  }}
  if(step%30===0){authority=advanceWorldPlayerToTime(authority,session.inputHistory,time,{inputLeaseSeconds:getWorldInputLease(rtt*1000)});trimInputHistory(session.inputHistory,authority.updatedAt);download({type:'state',player:structuredClone(authority)},t);}
  while(downloads[0]?.at<=t){const{message:m}=downloads.shift();if(m.type==='state')prediction.receive(m.player,environment);else prediction.resolveJump(m,environment);}
  if(step%10!==0)continue;
  const moving=t>=.1&&t<(taps>7?8.8:4.8),input={type:'input',seq:++seq,edgeSeq,forward:moving?1:0,strafe:0,lift:!predict&&presses.some(at=>t>=at&&t<at+.05)?1:0,yaw:turn?Math.max(0,Math.min(Math.PI/2,(t-1.2)*Math.PI/2)):0,pitch:0,sprint:moving},nextSignature=[input.forward,input.strafe,input.lift,input.sprint?1:0].join(':');
  if(nextSignature!==signature){prediction.advance({...current,seq:input.seq},time,0,environment);input.seq=++seq;signature=nextSignature;edgeSeq=input.seq;input.edgeSeq=edgeSeq;input.edgeAt=t;prediction.noteInputEdge(input.seq,time);prediction.setInput(input);upload(input,t);lastSend=t;}
  else if(t-lastSend>=.0499){upload(input,t);lastSend=t;}
  prediction.advance(input,time,1/60,environment);current=input;
  if(pressIndex<presses.length&&t>=presses[pressIndex]){
   const requestId='wan-jump:jump:'+ ++pressIndex,local=predict?prediction.predictJump(requestId,time,environment):true;
   if(local){sentJumps++;upload({type:'action',kind:'jump',requestId},t);}
  }
  const shown=prediction.presentation();maxHeight=Math.max(maxHeight,shown.y-initial.position.y);if(firstRise===null&&shown.y>initial.position.y+.03)firstRise=t;
  if(lastShown&&input.forward&&t>1&&t<4.5)maxReverse=Math.max(maxReverse,Math.sin(input.yaw)*(shown.x-lastShown.x)+Math.cos(input.yaw)*(shown.z-lastShown.z));
  maxCorrection=Math.max(maxCorrection,prediction.stats().correctionDistance);if(step%30===0)trace.push({t,position:{...shown},authority:{...authority.position},action:authority.action?.kind,pending:prediction.stats().pendingJumpRequestId});lastShown=shown;
 }
 return{rtt,jitter,predict,mash,turn,taps,firstRise,maxHeight,maxReverse,maxCorrection,accepted,rejected,sentJumps,finalPending:prediction.stats().pendingJumpRequestId,stats:prediction.stats(),trace};
}

test('WAN jump starts locally, keeps a full visible trajectory, and ignores mash requests while unresolved',t=>{
 for(const rtt of[.3,.5,.7,1,1.6]){
  const before=simulateJump({rtt,predict:false}),after=simulateJump({rtt,predict:true});
  t.diagnostic(JSON.stringify({before:{...before,trace:undefined},after:{...after,trace:undefined}}));
  assert.ok(after.firstRise<1.18);assert.ok(after.maxHeight>1.05);assert.equal(after.sentJumps,1);assert.equal(after.accepted,1);assert.equal(after.rejected,0);assert.equal(after.finalPending,null);assert.ok(after.maxReverse<.02);
 }
});

test('jumping and mashing while turning does not reverse the held direction or leave a pending request',t=>{
 for(const rtt of[.5,1.6]){const result=simulateJump({rtt,turn:true});t.diagnostic(JSON.stringify({...result,trace:undefined}));assert.ok(result.maxReverse<.02);assert.ok(result.maxHeight>1);assert.equal(result.sentJumps,1);assert.equal(result.finalPending,null);assert.equal(result.stats.hardSnaps,0);}
});

test('thirty repeated presses can start later legitimate jumps but never queue air-time requests or lock the action',t=>{
 for(const rtt of[.5,1.6]){const result=simulateJump({rtt,taps:30});t.diagnostic(JSON.stringify({...result,trace:undefined}));assert.ok(result.sentJumps>=2&&result.sentJumps<10);assert.equal(result.sentJumps,result.accepted);assert.equal(result.rejected,0);assert.equal(result.finalPending,null);assert.ok(result.maxHeight>1);assert.equal(result.stats.jumpTimeouts,0);}
});

test('a delayed expired previous cast cannot cancel a newer locally predicted jump',()=>{
 const p=createWorldPlayer('causal','Causal',epoch);p.updatedAt=epoch+2.3;p.action={id:'previous-cast',kind:'element-fire',element:'fire',startAt:epoch,effectAt:epoch+.55,recoverAt:epoch+2.05,endAt:epoch+2.35,origin:{...p.position}};
 const prediction=createWorldPrediction();prediction.receive(p,environment);prediction.advance({seq:1,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false},epoch+2.4,.1,environment);assert.ok(prediction.predictJump('causal:jump:1',epoch+2.4,environment));
 const state=prediction.receive({...p,updatedAt:epoch+2.31},environment);assert.equal(prediction.stats().pendingJumpRequestId,'causal:jump:1');assert.equal(state.action.kind,'jump');
});

test('pending jump cannot queue a later phantom jump and matching rejection restores the authoritative state',()=>{
 const p=createWorldPlayer('reject','Reject',epoch),prediction=createWorldPrediction();prediction.receive(p,environment);assert.ok(prediction.predictJump('reject:jump:1',epoch,environment));
 assert.equal(prediction.predictJump('reject:jump:2',epoch+.2,environment),null);prediction.advance({seq:1,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false},epoch+.25,.25,environment);
 const rejected={...structuredClone(p),updatedAt:epoch+.3};prediction.resolveJump({requestId:'reject:jump:1',accepted:false,player:rejected},environment);
 assert.equal(prediction.stats().pendingJumpRequestId,null);assert.equal(prediction.stats().jumpRejections,1);
 for(let i=1;i<=120;i++)prediction.advance({seq:i+2,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false},epoch+.3+i/60,1/60,environment);
 assert.equal(prediction.stats().jumpPredictions,1);assert.ok(Math.abs(prediction.presentation().y-p.position.y)<1e-6);
});

test('own jump clock mapping never conceals authoritative travel, blocking, mode or ride changes',()=>{
 for(const kind of['travel','wall','mode','ride','other-action']){
  const p=createWorldPlayer(kind,kind,epoch),prediction=createWorldPrediction();prediction.receive(p,environment);prediction.predictJump(kind+':jump:1',epoch,environment);
  const authority={...structuredClone(p),updatedAt:epoch+.1};
  if(kind==='travel'){authority.travelEpoch++;authority.position={x:40,y:4,z:-80};}
  if(kind==='wall')authority.blocked='solid-wall';
  if(kind==='mode')authority.mode='fly';
  if(kind==='ride')authority.ride={id:'carousel'};
  if(kind==='other-action')authority.action={id:'forced',kind:'giant',startAt:epoch,effectAt:epoch+.5,recoverAt:epoch+.8,endAt:epoch+1};
  const state=prediction.receive(authority,environment);assert.equal(prediction.stats().pendingJumpRequestId,kind==='wall'?kind+':jump:1':null,kind);assert.equal(state.blocked,authority.blocked);assert.equal(state.ride?.id,authority.ride?.id);assert.equal(state.mode,authority.mode);if(kind==='other-action')assert.equal(state.action.id,'forced');
 }
});

test('only a matching jump result can confirm an intent, and timeout/disconnect clear the pending gate',()=>{
 const p=createWorldPlayer('timeout','Timeout',epoch),prediction=createWorldPrediction();prediction.receive(p,environment);prediction.predictJump('timeout:jump:1',epoch,environment);
 prediction.resolveJump({requestId:'another',accepted:false,player:p},environment);assert.equal(prediction.stats().pendingJumpRequestId,'timeout:jump:1');
 prediction.advance({seq:1,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false},epoch+4.1,.1,environment);assert.equal(prediction.stats().pendingJumpRequestId,null);assert.equal(prediction.stats().jumpTimeouts,1);
 prediction.clearPendingJump();assert.equal(prediction.stats().pendingJumpRequestId,null);
});
