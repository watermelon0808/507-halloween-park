import {isActionBusy} from './action-rules.js';

export function getLookDirection(yaw,pitch){
  return {x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)};
}

// Local visuals sample the mouse every frame; only changed aim goes over the wire.
export function createElementAimSender(send){
  let actionId=null,seq=0,lastAt=-Infinity,lastDirection=null;
  function reset(){actionId=null;seq=0;lastAt=-Infinity;lastDirection=null;}
  function update(action,time,direction,blocked=false){
    if(!action?.kind?.startsWith('element-')||!isActionBusy(action,time)||time>=action.recoverAt||blocked||!Number.isSafeInteger(action.aimSeq))return false;
    if(!direction||!['x','y','z'].every(axis=>Number.isFinite(direction[axis])))return false;
    const length=Math.hypot(direction.x,direction.y,direction.z);if(length<1e-8)return false;
    const d={x:direction.x/length,y:direction.y/length,z:direction.z/length};
    if(action.id!==actionId){actionId=action.id;seq=action.aimSeq;lastAt=action.aimAt??action.startAt;lastDirection=action.direction;}
    if(time-lastAt<1/12)return false;
    if(lastDirection&&Math.hypot(d.x-lastDirection.x,d.y-lastDirection.y,d.z-lastDirection.z)<.003)return false;
    const next=Math.max(seq,action.aimSeq)+1;
    if(send({type:'aim',actionId,seq:next,direction:d})===false)return false;
    seq=next;lastAt=time;lastDirection=d;return true;
  }
  return {update,reset};
}
