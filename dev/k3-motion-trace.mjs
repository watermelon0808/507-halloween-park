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



const r=simulate({rtt:.3,jitter:.08}); console.log(JSON.stringify(r.trace.filter(f=>f.t>4.8&&f.t<6.5).map(f=>({t:f.t,shown:f.shown,state:f.state,authority:f.authority,seq:f.seq,ack:f.ack,error:f.stats.remainingDisplayError,clamps:f.stats.presentationClamps,correction:f.stats.correctionDistance})),null,2));
