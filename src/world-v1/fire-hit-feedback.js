import {Euler,Quaternion} from 'three';

const holdMs=1000*4/60;
const shakeMs=115;
const zoomMs=60;
const ease=x=>x*x*(3-2*x);

// Only the confirmed local contact starts an envelope. Snapshots, muzzle releases,
// speculative projectiles and remote hits never feed the camera or the pose clock.
export function createFireHitFeedback(){
 const seen=new Set(),visualAction={},savedRotation=new Quaternion(),shakeRotation=new Quaternion(),angles=new Euler();
 let start=-Infinity,actionId=null,phase=0,frameAge=Infinity,poseLag=0,zoom=0,tilt=0;
 let applied=false,savedFov=0,triggers=0,peakZoom=0,peakHold=0;
 function confirm(event,ownId,receivedMs,worldTime){
   if(event?.type!=='impact'||event.element!=='fire'||!ownId||event.actorId!==ownId||
     !event.actionId||!event.id||seen.has(event.actionId)||!Number.isFinite(receivedMs)||
     !Number.isFinite(event.startAt)||worldTime-event.startAt>.6)return false;
   seen.add(event.actionId);
   if(seen.size>64)seen.delete(seen.values().next().value);
   start=receivedMs;actionId=event.actionId;triggers++;
   let hash=0;for(const ch of event.id)hash=(hash*31+ch.charCodeAt(0))|0;
   phase=(hash>>>0)%256*Math.PI/128;
   return true;
 }
 function sample(frameMs,reduced){
   frameAge=Math.max(0,frameMs-start);
   const duration=reduced?holdMs*.5:holdMs,catchup=duration*1.5;
   // Advance only the copied cast timestamps; gait, root travel and actor turns
   // still follow the current simulation even at the peak of the recoil.
   poseLag=frameAge<=duration?frameAge:duration*(1-ease(Math.min(1,(frameAge-duration)/catchup)));
   const envelope=frameAge<12?ease(frameAge/12):frameAge<=32?1:1-ease(Math.min(1,(frameAge-32)/(zoomMs-32)));
   zoom=(reduced?1.5:3)*envelope;
   tilt=reduced?0:Math.max(0,1-frameAge/shakeMs)**2;
   peakZoom=Math.max(peakZoom,zoom);peakHold=Math.max(peakHold,poseLag);
 }
 function pose(action){
   if(!poseLag||action?.id!==actionId||action.kind!=='element-fire')return action;
   const lag=poseLag*.001;
   Object.assign(visualAction,action);
   visualAction.startAt=action.startAt+lag;visualAction.effectAt=action.effectAt+lag;
   visualAction.recoverAt=action.recoverAt+lag;visualAction.endAt=action.endAt+lag;
   return visualAction;
 }
 function applyCamera(camera){
   if(!zoom&&!tilt)return;
   savedRotation.copy(camera.quaternion);savedFov=camera.fov;applied=true;
   if(tilt){
     const t=frameAge*.001;
     angles.set(tilt*.005*Math.sin(t*76+phase),tilt*.0035*Math.sin(t*101-phase),
       tilt*.003*Math.sin(t*87+phase),'YXZ');
     camera.quaternion.multiply(shakeRotation.setFromEuler(angles));
   }
   if(zoom){camera.fov=savedFov-zoom;camera.updateProjectionMatrix();}
   camera.updateMatrixWorld();
 }
 function restoreCamera(camera){
   if(!applied)return;
   camera.quaternion.copy(savedRotation);
   if(camera.fov!==savedFov){camera.fov=savedFov;camera.updateProjectionMatrix();}
   camera.updateMatrixWorld();applied=false;
 }
 function reset(){
   seen.clear();start=-Infinity;actionId=null;poseLag=zoom=tilt=0;peakZoom=peakHold=triggers=0;
 }
 return {confirm,sample,pose,applyCamera,restoreCamera,reset,
   stats:()=>({triggers,poseLagMs:poseLag,zoomDegrees:zoom,trauma:tilt,peakZoomDegrees:peakZoom,peakPoseLagMs:peakHold})};
}
