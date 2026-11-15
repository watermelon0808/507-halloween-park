import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldPlayer,advanceWorldPlayer,advanceWorldPlayerToTime,validateWorldInput,startWorldAction,getWorldInputLease,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {scheduleInputEdge,trimInputHistory} from '../src/world-v1/input-edges.js';
import {createWorldPrediction} from '../src/world-v1/motion.js';

const epoch=1790000000;
const control=(seq,forward=0,more={})=>({seq,forward,strafe:0,lift:0,yaw:0,pitch:0,sprint:false,...more});
function simulate({rtt=.5,jitter=.08,fps=60,legacy=false,mode='walk',jump=false,wall=false,stall=false}={}){
 const initial=createWorldPlayer('k3-motion','K3 motion',epoch,mode==='fly'?{x:0,y:45,z:-80}:{x:0,y:4,z:-80});initial.mode=mode;
 const environment={colliders:wall?[{id:'actual-wall',minX:-10,maxX:10,minY:3,maxY:60,minZ:-90,maxZ:-89}]:[]},prediction=createWorldPrediction(),session={lastSeq:-1,inputHistory:[]},uploads=[],downloads=[];
 let authority=initial,seq=0,edgeSeq=0,lastUpload=0,lastDownload=0,lastSend=-1,pending=null,forward=0,sprint=false,lift=0,yaw=0,lastFrameAt=0,lastShown=null,lastMode=mode,stopPoint=null,stopDrawn=null,maxStopDrift=0,maxDrawnStopDrift=0,maxReverse=0,maxBeyondSpeed=0,maxHeight=0,jumpSerial=0,jumpRequests=0,jumpAccepted=0,maxPenetration=0,maxStep=0;
 prediction.receive(initial,environment);const traces=[];
 const up=(message,t)=>{lastUpload=Math.max(lastUpload,t,t+rtt/2+jitter*Math.sin(t*8.7));uploads.push({at:lastUpload,message});};
 const down=(message,t)=>{lastDownload=Math.max(lastDownload,t,t+rtt/2+jitter*Math.sin(t*6.3+2));downloads.push({at:lastDownload,message});};
 const packet=()=>control(++seq,forward,{type:'input',edgeSeq,strafe:0,lift,yaw,sprint});
 function edge(t,next){prediction.advance(packet(),epoch+t,0,environment);Object.assign({},{...next});if(next.forward!==undefined)forward=next.forward;if(next.sprint!==undefined)sprint=next.sprint;if(next.lift!==undefined)lift=next.lift;const input=packet();edgeSeq=input.seq;input.edgeSeq=edgeSeq;input.edgeAt=t;prediction.noteInputEdge(input.seq,epoch+t);prediction.setInput(input);up(input,t);lastSend=t;if(!forward&&!lift){stopPoint=prediction.presentation();stopDrawn=lastShown;}}
 for(let step=1;step<=4800;step++){
  const t=step/600,time=epoch+t;
  while(uploads[0]?.at<=t){const {message:m}=uploads.shift();if(m.type==='input'){
   const input=validateWorldInput(m),scheduled=scheduleInputEdge(session,m,time,...(legacy?[]:[authority.updatedAt]));assert.ok(scheduled,'Valid native controls must remain schedulable');session.lastSeq=input.seq;
   if(scheduled.forceNeutral)session.inputHistory.length=0;else if(!legacy&&m.edgeAt!==undefined)while(session.inputHistory.at(-1)?.at>=scheduled.at)session.inputHistory.pop();
   const frame={at:scheduled.at,input,leaseSeconds:2,...(!legacy?{edgeSeq:session.edgeSeq,edgeAt:session.edgeScheduleAt}:{})};if(session.inputHistory.at(-1)?.at===frame.at)session.inputHistory[session.inputHistory.length-1]=frame;else session.inputHistory.push(frame);trimInputHistory(session.inputHistory,authority.updatedAt);
  }else{
   const result=startWorldAction(authority,m,time,environment);if(result.error)down({type:'jump-result',requestId:m.requestId,accepted:false,player:structuredClone(authority)},t);
   else{authority=result.player;jumpAccepted++;down({type:'jump-result',requestId:m.requestId,accepted:true,action:structuredClone(authority.action)},t);}
  }}
  if(step%30===0){authority=advanceWorldPlayerToTime(authority,session.inputHistory,time,{...environment,inputLeaseSeconds:getWorldInputLease(rtt*1000)});trimInputHistory(session.inputHistory,authority.updatedAt);down({type:'state',player:structuredClone(authority)},t);}
  while(downloads[0]?.at<=t){const {message:m}=downloads.shift();if(m.type==='state')pending=m.player;else prediction.resolveJump(m,environment);}
  if(step===60)edge(t,{forward:1,sprint:true,lift:mode==='fly'?1:0});
  if(step===3120)edge(t,{forward:0,sprint:false,lift:0});
  if(jump&&step>=600&&step<=3000&&(step-600)%84===0){prediction.advance(packet(),time,0,environment);const id='k3-motion:jump:'+ ++jumpSerial;if(prediction.predictJump(id,time,environment)){jumpRequests++;up({type:'action',kind:'jump',requestId:id},t);}}
  if(step%(600/fps)!==0||stall&&t>=5.18&&t<5.38)continue;
  if(pending){prediction.receive(pending,environment);pending=null;}
  // Arrow/mouse changes are sampled by native rendering, while keyboard
  // edges above happen at their event time even between rendered frames.
  if(!wall)yaw=Math.min(Math.PI/2,Math.max(0,t-2)*Math.PI/2);
  const input=packet(),dt=t-lastFrameAt;prediction.advance(input,time,dt,environment);if(t-lastSend>=.0499){up(input,t);lastSend=t;}
  const shown=prediction.presentation(),state=prediction.advance(input,time,0,environment);maxHeight=Math.max(maxHeight,shown.y-initial.position.y);
  if(lastShown){const dx=shown.x-lastShown.x,dy=shown.y-lastShown.y,dz=shown.z-lastShown.z,distance=Math.hypot(dx,dy,dz);maxStep=Math.max(maxStep,distance);if(forward){maxReverse=Math.max(maxReverse,Math.sin(yaw)*dx+Math.cos(yaw)*dz);maxBeyondSpeed=Math.max(maxBeyondSpeed,distance-(mode==='fly'?Math.hypot(20,12):10)*dt);}}
  if(stopPoint&&t>=5.2){maxStopDrift=Math.max(maxStopDrift,Math.hypot(shown.x-stopPoint.x,shown.z-stopPoint.z));if(stopDrawn)maxDrawnStopDrift=Math.max(maxDrawnStopDrift,Math.hypot(shown.x-stopDrawn.x,shown.z-stopDrawn.z));}
  if(wall){maxPenetration=Math.max(maxPenetration,-88.65-shown.z);assert.ok(state.position.z>=-88.650001,'Authority and prediction may not cross wall');}
  if(t>=4.8&&t<=6.2)traces.push({t,shown,state:state.position,grounded:state.grounded,action:state.action,authority:authority.position,authorityAction:authority.action,edge:authority.lastMotionEdgeSeq,edgeAt:authority.lastMotionEdgeAt,stats:prediction.stats()});lastShown=shown;lastFrameAt=t;lastMode=state.mode;
 }
 return{traces,rtt,jitter,fps,legacy,mode,jump,wall,stall,maxStopDrift,maxDrawnStopDrift,maxReverse,maxBeyondSpeed,maxHeight,maxPenetration,maxStep,jumpRequests,jumpAccepted,finalMode:lastMode,stats:prediction.stats()};
}


console.log(JSON.stringify(simulate({fps:30,jump:true}),null,2));
