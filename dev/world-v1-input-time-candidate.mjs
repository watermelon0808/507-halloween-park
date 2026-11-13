// Audit candidate only. This module is not imported by the live game.
// It maps a monotonic client control clock into a bounded input schedule;
// it never changes player.updatedAt, action clocks, position or speed.
export function createInputTimeCandidate({maximumAhead=.5}={}){
 let offset=null,originClient=null,originReceipt=null,lastClient=-Infinity,lastReceipt=-Infinity,lastScheduled=-Infinity;
 const reset=()=>{offset=null;originClient=originReceipt=null;lastClient=lastReceipt=lastScheduled=-Infinity;};
 function accept(input,clientTime,receivedAt,simulationAt){
  if(!Number.isFinite(receivedAt)||!Number.isFinite(simulationAt))throw new TypeError('Invalid server clock');
  if(clientTime===undefined)return{accepted:true,legacy:true,at:receivedAt,input};
  const neutral=Math.abs(input.forward)+Math.abs(input.strafe)+Math.abs(input.lift)===0;
  const fail=reason=>{if(neutral){reset();return{accepted:true,at:receivedAt,input,clearFuture:true,clockReset:true,reason};}return{accepted:false,reason};};
  if(!Number.isFinite(clientTime)||clientTime<lastClient||receivedAt<lastReceipt)return fail('invalid-input-clock');
  if(offset===null){offset=receivedAt-clientTime;originClient=clientTime;originReceipt=receivedAt;}
  if(clientTime-originClient>receivedAt-originReceipt+maximumAhead+1e-8)return fail('client-clock-exceeds-total-budget');
  const earliest=Math.min(receivedAt,simulationAt);if(clientTime+offset<earliest)offset=earliest-clientTime;
  const at=Math.max(lastScheduled,clientTime+offset);
  if(at>receivedAt+maximumAhead+1e-8)return fail('input-queue-exceeds-total-budget');
  lastClient=clientTime;lastReceipt=receivedAt;lastScheduled=at;
  return{accepted:true,legacy:false,at,input,inputTime:clientTime};
 }
 return{accept,stats:()=>({offset,originClient,originReceipt,lastClient,lastReceipt,lastScheduled,maximumAhead})};
}

export function pruneConsumedInputCandidate(history,simulationAt){
 let last=-1;for(let i=0;i<history.length&&history[i].at<=simulationAt;i++)last=i;
 if(last>0)history.splice(0,last);
}

export function consumedInputTimeCandidate(history,simulationAt){
 let index=-1;for(let i=0;i<history.length&&history[i].at<=simulationAt;i++)index=i;
 if(index<0||!Number.isFinite(history[index].inputTime))return null;
 const frame=history[index],next=history[index+1];let value=frame.inputTime+Math.max(0,simulationAt-frame.at);
 if(Number.isFinite(next?.inputTime))value=Math.min(value,next.inputTime);return value;
}
