import {validateWorldInput,WORLD_INPUT_GRACE} from './game-rules.js';

const neutral=v=>v.forward===0&&v.strafe===0&&v.lift===0&&!v.sprint;
const held=v=>[v.forward,v.strafe,v.lift,v.sprint?1:0].join(':');
const validStamp=t=>Number.isFinite(t)&&t>=0&&t<1e9;
const validSeq=n=>Number.isSafeInteger(n)&&n>=0;

// Only control scheduling changes. Physics steps and every action keep the
// real server clock; an untrusted client timestamp is never a movement delta.
export function scheduleInputEdge(session,message,receivedAt,consumedAt=receivedAt){
 const input=validateWorldInput(message),limit=WORLD_INPUT_GRACE.maximum;
 if(!input||!Number.isFinite(receivedAt)||validSeq(session.lastSeq)&&message.seq<=session.lastSeq||message.forceNeutral!==undefined&&typeof message.forceNeutral!=='boolean')return null;
 const isNeutral=neutral(input),signature=held(input),hasStamp=message.edgeAt!==undefined,hasEdge=message.edgeSeq!==undefined;
 const reset=(reason)=>{
  if(!isNeutral)return null;
  const stamp=validStamp(message.edgeAt)?message.edgeAt:undefined;
  Object.assign(session,{edgeStamp:stamp,edgeScheduleAt:receivedAt,edgeSeq:message.seq,edgeHeld:signature,edgeReceiptAt:receivedAt,edgeOriginStamp:stamp,edgeOriginReceivedAt:receivedAt});
  return{at:receivedAt,forceNeutral:true,...(reason?{reason}:{})};
 };
 if(message.forceNeutral===true)return reset();
 // Old clients retain their receipt-time and frozen-lease behavior. A session
 // cannot escape its queued controls by omitting negotiated edge metadata.
 if(!hasStamp&&!hasEdge)return session.edgeSeq===undefined?{at:receivedAt,forceNeutral:false}:reset('missing-edge-metadata');
 if(!validSeq(message.edgeSeq)||message.edgeSeq>message.seq)return null;
 const earliest=Number.isFinite(consumedAt)&&consumedAt<=receivedAt?Math.max(consumedAt,receivedAt-.25):receivedAt;
 if(!hasStamp){
  if(session.edgeSeq===undefined&&message.edgeSeq===0&&isNeutral){Object.assign(session,{edgeSeq:0,edgeHeld:signature,edgeScheduleAt:receivedAt});return{at:receivedAt,forceNeutral:false};}
  if(message.edgeSeq!==session.edgeSeq||signature!==session.edgeHeld)return null;
  const receipt=Math.max(receivedAt,session.edgeScheduleAt??receivedAt);
  // Carry mouse/arrow steering on the same timeline as the held controls.
  // Only the unsimulated interval may be placed earlier than its receipt.
  const at=validStamp(message.controlAt)&&session.edgeStamp!==undefined?session.edgeScheduleAt+(message.controlAt-session.edgeStamp):NaN;
  const previous=session.inputHistory?.at(-1)?.at??earliest;
  return{at:at>=session.edgeScheduleAt&&at<=receivedAt+.25?Math.max(earliest,previous,at):Math.max(previous,receipt),forceNeutral:false};
 }
 if(message.edgeSeq!==message.seq||!validStamp(message.edgeAt)||session.edgeSeq!==undefined&&message.edgeSeq<=session.edgeSeq)return null;
 if(session.edgeStamp!==undefined&&message.edgeAt<session.edgeStamp)return reset('backwards-edge-clock');
 if(session.edgeHeld===signature&&session.edgeStamp!==undefined)return null;
 let originStamp=session.edgeOriginStamp,originReceipt=session.edgeOriginReceivedAt;
 if(originStamp===undefined||originReceipt===undefined){originStamp=message.edgeAt;originReceipt=receivedAt;}
 if(message.edgeAt-originStamp>receivedAt-originReceipt+limit+1e-8)return reset('edge-clock-budget');
 // Once stopped for a genuinely long idle, there is no pending pulse whose
 // spacing needs to be carried into the next start.
 const idleReset=session.edgeHeld==='0:0:0:0'&&receivedAt-(session.edgeReceiptAt??receivedAt)>limit;
 // A delayed edge may still belong to the server's unconsumed tick. Honour
 // that verified interval without ever rewinding already simulated movement.
 const at=idleReset||session.edgeStamp===undefined?receivedAt:Math.max(earliest,session.edgeScheduleAt+(message.edgeAt-session.edgeStamp));
 if(at>receivedAt+limit+1e-8)return reset('edge-queue-budget');
 // Normal edge/heartbeat traffic fits well below this bound. On hostile
 // saturation, reject more movement; a stop is allowed to clear the future.
 if((session.inputHistory?.filter(frame=>frame.at>receivedAt).length??0)>=95)return reset('edge-queue-full');
 Object.assign(session,{edgeStamp:message.edgeAt,edgeScheduleAt:at,edgeSeq:message.edgeSeq,edgeHeld:signature,edgeReceiptAt:receivedAt,edgeOriginStamp:idleReset?message.edgeAt:originStamp,edgeOriginReceivedAt:idleReset?receivedAt:originReceipt});
 return{at,forceNeutral:false};
}

export function trimInputHistory(history,consumedAt){
 let last=-1;for(let i=0;i<history.length&&history[i].at<=consumedAt;i++)last=i;
 if(last>0)history.splice(0,last);
 if(history.length>96){
  // Keep the next pending edge and the newest stop under defensive overload.
  // scheduleInputEdge rejects new motion before this normal-path cap is hit.
  const latest=history.at(-1);history.splice(95);history.push(latest);
 }
 return history;
}
