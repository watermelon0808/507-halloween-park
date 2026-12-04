import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldPlayer,advanceWorldPlayer,advanceWorldPlayerToTime,validateWorldInput,startWorldAction,getWorldInputLease,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {scheduleInputEdge,trimInputHistory} from '../src/world-v1/input-edges.js';
import {createWorldPrediction} from '../src/world-v1/motion.js';

const epoch=1790000000;
const control=(seq,forward=0,more={})=>({seq,forward,strafe:0,lift:0,yaw:0,pitch:0,sprint:false,...more});
function simulate({rtt=.5,jitter=.08,fps=60,legacy=false,mode='walk',jump=false,wall=false,corner=false,stall=false,timedSteering=false,landing=false,authoredBroom=false,stopAt=5.2}={}){
 const initial=createWorldPlayer('k3-motion','K3 motion',epoch,landing?{x:0,y:7,z:68}:mode==='fly'?{x:0,y:45,z:-80}:{x:0,y:4,z:-80});initial.mode=mode;
 const environment={quickParkActions:landing,authoredBroom,colliders:wall?[{id:'actual-wall',minX:-10,maxX:10,minY:3,maxY:60,minZ:-90,maxZ:-89}]:corner?[{id:'shop-corner',minX:-3,maxX:2,minY:3,maxY:60,minZ:-94,maxZ:-89}]:[]},prediction=createWorldPrediction(),session={lastSeq:-1,inputHistory:[]},uploads=[],downloads=[];
 let authority=initial,seq=0,edgeSeq=0,lastUpload=0,lastDownload=0,lastSend=-1,pending=null,forward=0,sprint=false,lift=0,yaw=0,lastFrameAt=0,lastShown=null,lastMode=mode,stopPoint=null,stopDrawn=null,maxStopDrift=0,maxDrawnStopDrift=0,maxReverse=0,maxBeyondSpeed=0,maxHeight=0,maxJumpRise=0,jumpOrigin=initial.position.y,jumpSerial=0,jumpRequests=0,jumpAccepted=0,maxPenetration=0,maxStep=0;
 prediction.receive(initial,environment);
 const up=(message,t)=>{lastUpload=Math.max(lastUpload,t,t+rtt/2+jitter*Math.sin(t*8.7));uploads.push({at:lastUpload,message});};
 const down=(message,t)=>{lastDownload=Math.max(lastDownload,t,t+rtt/2+jitter*Math.sin(t*6.3+2));downloads.push({at:lastDownload,message});};
 const packet=t=>control(++seq,forward,{type:'input',edgeSeq,strafe:0,lift,yaw,sprint,...(timedSteering?{controlAt:t}:{})});
 function edge(t,next){prediction.advance(packet(t),epoch+t,0,environment);if(next.forward!==undefined)forward=next.forward;if(next.sprint!==undefined)sprint=next.sprint;if(next.lift!==undefined)lift=next.lift;const input=packet(t);edgeSeq=input.seq;input.edgeSeq=edgeSeq;input.edgeAt=t;prediction.noteInputEdge(input.seq,epoch+t);if(timedSteering)prediction.setInputAt(input,epoch+t);else prediction.setInput(input);up(input,t);lastSend=t;if(!forward&&!lift){stopPoint=prediction.presentation();stopDrawn=lastShown;}}
 for(let step=1;step<=4800;step++){
  const t=step/600,time=epoch+t;
  while(uploads[0]?.at<=t){const {message:m}=uploads.shift();if(m.type==='input'){
   const input=validateWorldInput(m),scheduled=scheduleInputEdge(session,m,time,...(legacy?[]:[authority.updatedAt]));assert.ok(scheduled,'Valid native controls must remain schedulable');session.lastSeq=input.seq;
   if(scheduled.forceNeutral||!legacy&&m.edgeAt!==undefined)while(session.inputHistory.at(-1)?.at>=scheduled.at)session.inputHistory.pop();
   const frame={at:scheduled.at,input,leaseSeconds:2,...(!legacy?{edgeSeq:session.edgeSeq,edgeAt:session.edgeScheduleAt}:{})};if(session.inputHistory.at(-1)?.at===frame.at)session.inputHistory[session.inputHistory.length-1]=frame;else session.inputHistory.push(frame);trimInputHistory(session.inputHistory,authority.updatedAt);
  }else if(m.kind==='broom'){
   const inputFrame=session.inputHistory.at(-1),startAt=inputFrame?.input.seq===m.inputSeq?Math.max(authority.updatedAt,Math.min(time,inputFrame.at)):time;
   authority=advanceWorldPlayerToTime(authority,session.inputHistory,startAt,{...environment,inputLeaseSeconds:getWorldInputLease(rtt*1000)});
   const result=startWorldAction(authority,m,startAt,environment);assert.ok(result.player.action?.kind==='broom-land',result.error);authority=result.player;
   down({type:'broom-result',requestId:m.requestId,accepted:true,action:structuredClone(authority.action)},t);
  }else{
   const result=startWorldAction(authority,m,time,environment);if(result.error)down({type:'jump-result',requestId:m.requestId,accepted:false,player:structuredClone(authority)},t);
   else{authority=result.player;jumpAccepted++;down({type:'jump-result',requestId:m.requestId,accepted:true,action:structuredClone(authority.action)},t);}
  }}
  if(step%30===0){authority=advanceWorldPlayerToTime(authority,session.inputHistory,time,{...environment,inputLeaseSeconds:getWorldInputLease(rtt*1000)});trimInputHistory(session.inputHistory,authority.updatedAt);down({type:'state',player:structuredClone(authority)},t);}
  while(downloads[0]?.at<=t){const {message:m}=downloads.shift();if(m.type==='state')pending=m.player;else if(m.type==='broom-result')prediction.resolveBroomLanding(m,environment);else prediction.resolveJump(m,environment);}
  if(step===60)edge(t,{forward:1,sprint:true,lift:mode==='fly'&&!landing?1:0});
  if(landing&&step===1037){
   const input=packet(t),requestId='k3-motion:land:1';
   prediction.advance(input,time,0,environment);
   assert.equal(prediction.predictBroomLanding(requestId,time,environment)?.action?.requestId,requestId);
   up(input,t);lastSend=t;up({type:'action',kind:'broom',requestId,inputSeq:input.seq},t);
  }
  if(step===Math.round(stopAt*600))edge(t,{forward:0,sprint:false,lift:0});
  if(jump&&step>=600&&step<=3000&&(step-600)%84===0){const input=packet(t);prediction.advance(input,time,0,environment);const id='k3-motion:jump:'+ ++jumpSerial,local=prediction.predictJump(id,time,environment);if(local){jumpOrigin=local.action.origin.y;jumpRequests++;up(input,t);lastSend=t;up({type:'action',kind:'jump',requestId:id},t);}}
  if(step%(600/fps)!==0||stall&&t>=5.18&&t<5.38)continue;
  if(pending){prediction.receive(pending,environment);pending=null;}
  // Arrow/mouse changes are sampled by native rendering, while keyboard
  // edges above happen at their event time even between rendered frames.
  if(!wall)yaw=Math.min(Math.PI/2,Math.max(0,t-2)*Math.PI/(corner?4:2));
  const input=packet(t),dt=t-lastFrameAt,state=prediction.advance(input,time,dt,environment);if(t-lastSend>=.0499){up(input,t);lastSend=t;}
  const shown=prediction.presentation();maxHeight=Math.max(maxHeight,shown.y-initial.position.y);if(jump)maxJumpRise=Math.max(maxJumpRise,shown.y-jumpOrigin);
  if(lastShown){const dx=shown.x-lastShown.x,dy=shown.y-lastShown.y,dz=shown.z-lastShown.z,distance=Math.hypot(dx,dy,dz);maxStep=Math.max(maxStep,distance);if(forward){maxReverse=Math.max(maxReverse,Math.sin(yaw)*dx+Math.cos(yaw)*dz);maxBeyondSpeed=Math.max(maxBeyondSpeed,distance-(mode==='fly'?Math.hypot(20,12):10)*dt);}}
  if(stopPoint&&t>=stopAt){maxStopDrift=Math.max(maxStopDrift,Math.hypot(shown.x-stopPoint.x,shown.z-stopPoint.z));if(stopDrawn)maxDrawnStopDrift=Math.max(maxDrawnStopDrift,Math.hypot(shown.x-stopDrawn.x,shown.z-stopDrawn.z));}
  if(wall){maxPenetration=Math.max(maxPenetration,-88.65-shown.z);assert.ok(state.position.z>=-88.650001,'Authority and prediction may not cross wall');}
  if(corner){const b=environment.colliders[0],dx=Math.max(b.minX-shown.x,0,shown.x-b.maxX),dz=Math.max(b.minZ-shown.z,0,shown.z-b.maxZ);maxPenetration=Math.max(maxPenetration,.35-Math.hypot(dx,dz));const sx=Math.max(b.minX-state.position.x,0,state.position.x-b.maxX),sz=Math.max(b.minZ-state.position.z,0,state.position.z-b.maxZ);assert.ok(Math.hypot(sx,sz)>=.35-1e-7,'Actual body must stay outside the model corner');}
  lastShown=shown;lastFrameAt=t;lastMode=state.mode;
 }
 return{rtt,jitter,fps,legacy,mode,jump,wall,corner,stall,maxStopDrift,maxDrawnStopDrift,maxReverse,maxBeyondSpeed,maxHeight,maxJumpRise,maxPenetration,maxStep,jumpRequests,jumpAccepted,finalMode:lastMode,stats:prediction.stats()};
}

test('held-control edge anchors eliminate per-heartbeat jitter in long run, turn and release',t=>{
 for(const rtt of[.3,.5,.8,1.6]){const before=simulate({rtt,legacy:true}),after=simulate({rtt});t.diagnostic(JSON.stringify({before,after}));assert.ok(after.maxStopDrift<.13);assert.ok(after.maxStopDrift<before.maxStopDrift*.3);assert.ok(after.maxReverse<.00001);assert.equal(after.stats.hardSnaps,0);assert.ok(after.stats.remainingDisplayError<.001);}
});

test('releasing boost during a turn and after a predicted broom landing avoids multi-metre rewinds',()=>{
 for(const rtt of [.12,.5,.8]){
  const runner=simulate({rtt,timedSteering:true,stopAt:3.05});
  assert.ok(runner.maxStopDrift<.16,runner.maxStopDrift);
  assert.ok(runner.maxReverse<.01);
  const landing=simulate({rtt,mode:'fly',landing:true,timedSteering:true,stopAt:2.75});
  assert.equal(landing.finalMode,'walk');
  assert.equal(landing.stats.hardSnaps,0);
  assert.ok(landing.maxStopDrift<.7,landing.maxStopDrift);
  assert.ok(landing.maxReverse<.01);
 }
});

test('an input release between snapshots stops sprint and broom movement on the drawn position',()=>{
 for(const options of [{mode:'walk',stopAt:4.66},{mode:'fly',stopAt:4.66},{mode:'fly',landing:true,stopAt:1.7}]){
  const state=simulate({...options,rtt:.12,fps:60,timedSteering:true,authoredBroom:true});
  assert.ok(state.maxStopDrift<.015,`${options.mode} release drift: ${state.maxStopDrift}m`);
  assert.equal(state.stats.hardSnaps,0);
 }
});

test('authored broom braking covers the same horizontal distance at server and display rates',()=>{
 const initial=createWorldPlayer('descent','Descent',epoch,{x:0,y:6.7,z:68});
 initial.mode='fly';
 const environment={quickParkActions:true,authoredBroom:true};
 const descend=fps=>{
  let player=startWorldAction(initial,{kind:'broom'},epoch,environment).player;
  for(let i=1;i<=fps*2&&!player.action.groundContact;i++){
   player=advanceWorldPlayer(player,control(i,1,{sprint:true}),1/fps,epoch+i/fps,environment);
  }
  assert.ok(player.action.groundContact);
  return player.position.z;
 };
 assert.ok(Math.abs(descend(20)-descend(60))<.005);
});

test('render-rate changes, repeated run-jumps, flight lift and 200ms suspended rendering preserve stable movement',t=>{
 for(const options of[{fps:30,jump:true},{fps:20,jump:true},{fps:12,jump:true},{fps:30,mode:'fly'},{fps:20,mode:'fly'},{fps:60,stall:true}]){const result=simulate(options);t.diagnostic(JSON.stringify(result));assert.ok(result.maxStopDrift<.25);assert.ok(result.maxReverse<.05);assert.equal(result.stats.hardSnaps,0);assert.equal(result.stats.jumpTimeouts,0);if(options.jump){assert.ok(result.maxHeight>1);assert.equal(result.jumpRequests,result.jumpAccepted);}}
});

test('server and locally predicted run-jumps stop at a real wall while vertical jumping remains possible',t=>{
 for(const fps of[60,20]){const result=simulate({fps,jump:true,wall:true,stall:true});t.diagnostic(JSON.stringify(result));assert.ok(result.maxJumpRise>1);assert.equal(result.maxPenetration,0);assert.equal(result.stats.hardSnaps,0);assert.ok(result.maxStep<.8);}
});

test('sprinting and running jumps around a solid shop corner never warp the displayed body through its wall',t=>{
 for(const [fps,jump]of[[60,false],[60,true],[20,true]]){const result=simulate({fps,jump,corner:true});t.diagnostic(JSON.stringify(result));assert.ok(result.maxPenetration<1e-7);assert.equal(result.stats.hardSnaps,0);assert.ok(result.maxStep<.75);assert.equal(result.stats.jumpTimeouts,0);}
});

test('contact with a wall preserves independent upward and downward flight rather than pinning all axes',()=>{
 const environment={colliders:[{id:'wall',minX:-2,maxX:2,minY:3,maxY:60,minZ:-90,maxZ:-89}]};let p=createWorldPlayer('wall-flight','Wall flight',epoch,{x:0,y:30,z:-88.65});p.mode='fly';
 for(const lift of[1,-1]){const before={...p.position};p=advanceWorldPlayer(p,control(1,1,{sprint:true,lift}),.05,p.updatedAt+.05,environment);assert.ok(Math.abs(p.position.y-before.y-lift*12*.05)<1e-5);assert.ok(p.position.z>=-88.650001);assert.equal(p.mode,'fly');}
 assert.equal(resolveWorldStep({x:0,y:30,z:-88},{x:0,y:30,z:-92},{...environment,mode:'fly'}).blocked,true);
});

test('consumed edge metadata is server-scheduled, expires with controls, and cannot acknowledge a queued future edge',()=>{
 const p=createWorldPlayer('anchor','Anchor',epoch),history=[{at:epoch,input:control(1,1),leaseSeconds:.35,edgeSeq:1,edgeAt:epoch},{at:epoch+.4,input:control(3,0),leaseSeconds:.35,edgeSeq:3,edgeAt:epoch+.4}];
 let state=advanceWorldPlayerToTime(p,history,epoch+.1,{});assert.equal(state.lastMotionEdgeSeq,1);assert.equal(state.lastMotionEdgeAt,epoch);
 state=advanceWorldPlayerToTime(state,history,epoch+.45,{});assert.equal(state.lastMotionEdgeSeq,3);assert.equal(state.lastMotionEdgeAt,epoch+.4);
 for(let i=1;i<=8;i++)state=advanceWorldPlayerToTime(state,history,epoch+.45+i*.05,{});assert.equal(state.lastMotionEdgeSeq,null);assert.equal(state.lastMotionEdgeAt,null);
 const invalid=advanceWorldPlayerToTime(p,[{at:epoch,input:control(1,1),edgeSeq:2,edgeAt:epoch-.1}],epoch+.1,{});assert.equal(invalid.lastMotionEdgeSeq,null);
});

test('late edges affect only unsimulated time, while duplicate, forged, force-neutral and legacy behavior stays bounded',()=>{
 const session={lastSeq:-1,inputHistory:[]},first={...control(1,1),edgeSeq:1,edgeAt:10};assert.equal(scheduleInputEdge(session,first,epoch,epoch).at,epoch);session.lastSeq=1;
 const stop={...control(3,0),edgeSeq:3,edgeAt:10.1},scheduled=scheduleInputEdge(session,stop,epoch+.14,epoch+.1);assert.ok(Math.abs(scheduled.at-epoch-.1)<1e-5);session.lastSeq=3;
 assert.equal(scheduleInputEdge(session,{...stop,seq:2},epoch+.15,epoch+.1),null);
 assert.equal(scheduleInputEdge(session,{...control(4,1),edgeSeq:4,edgeAt:1000},epoch+.15,epoch+.1),null);
 const forced=scheduleInputEdge(session,{...control(5,0),forceNeutral:true},epoch+.16,epoch+.1);assert.equal(forced.at,epoch+.16);assert.equal(forced.forceNeutral,true);
 const legacy={};assert.equal(scheduleInputEdge(legacy,control(1,1),epoch+.14,epoch).at,epoch+.14);
 const long={};scheduleInputEdge(long,first,epoch,epoch);const clipped=scheduleInputEdge(long,{...control(2,0),edgeSeq:2,edgeAt:10.1},epoch+.8,epoch);assert.ok(clipped.at>=epoch+.55);
});

test('new edge clocks cannot defer real travel, mode changes, boarding or locked action choreography',()=>{
 for(const kind of['travel','mode','ride','broom','giant']){
  const p=createWorldPlayer(kind,kind,epoch),prediction=createWorldPrediction();prediction.receive(p,{});prediction.noteInputEdge(1,epoch);prediction.advance(control(1,1),epoch+.1,.1,{});
  const authority={...structuredClone(p),lastSeq:1,lastInputAt:epoch+.05,lastMotionEdgeSeq:1,lastMotionEdgeAt:epoch+.05,updatedAt:epoch+.15};
  if(kind==='travel'){authority.travelEpoch=1;authority.position={x:40,y:4,z:-80};}if(kind==='mode')authority.mode='fly';if(kind==='ride')authority.ride={id:'carousel'};
  if(kind==='broom'||kind==='giant')authority.action={kind:kind==='broom'?'broom-takeoff':'giant',id:kind,startAt:epoch+.1,effectAt:epoch+.5,recoverAt:epoch+.8,endAt:epoch+.9,origin:{...p.position}};
  const state=prediction.receive(authority,{});assert.equal(prediction.stats().edgeTimelineRebases,0,kind);assert.equal(state.mode,authority.mode);assert.equal(state.action?.id,authority.action?.id);assert.equal(state.ride?.id,authority.ride?.id);if(kind==='travel')assert.deepEqual(state.position,authority.position);
 }
 const p=createWorldPlayer('wall-clock','Wall clock',epoch),prediction=createWorldPrediction(),environment={colliders:[{id:'real-wall',minX:-2,maxX:2,minY:3,maxY:15,minZ:-82,maxZ:-81}]};prediction.receive(p,environment);prediction.noteInputEdge(1,epoch);prediction.advance(control(1,1),epoch+.1,.1,environment);
 const state=prediction.receive({...p,updatedAt:epoch+.15,lastSeq:1,lastInputAt:epoch+.05,lastMotionEdgeSeq:1,lastMotionEdgeAt:epoch+.05,position:{...p.position,z:-80.5},blocked:'real-wall'},environment);assert.ok(state.position.z>=-80.650001);assert.ok(prediction.presentation().z>=-80.650001);
});
