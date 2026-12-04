import {worldLookDirection} from './game-rules.js';

export const castAimPreferenceKey=(mainPark=false)=>mainPark?'world-v1-main-aim-mode-v4':'world-v1-aim-mode-v3';
export function getCastAimMode(storage,mainPark=false){
 const choice=storage?.getItem(castAimPreferenceKey(mainPark));
 return choice==='avatar'||choice==='reticle'?choice:mainPark?'avatar':'reticle';
}

export function castAim({lookYaw=0,pitch=0,bodyYaw=lookYaw,bodyFacing=false,forward=0,strafe=0,firstPerson=false,reticle=false,origin=null,target=null}={}){
 if(bodyFacing)return {yaw:bodyYaw,pitch:0,direction:worldLookDirection(bodyYaw,0)};
 let yaw=lookYaw;
 if((firstPerson||reticle)&&origin&&target){
  const x=target.x-origin.x,y=target.y-origin.y,z=target.z-origin.z,dist=Math.hypot(x,y,z);
  const view=worldLookDirection(lookYaw,pitch);
  // An obstructed chase camera can hit the wall behind or beside the player.
  // Converge only when that hit still lies close to the intended view ray.
  if(Number.isFinite(dist)&&dist>.001&&x*view.x+y*view.y+z*view.z>dist*Math.SQRT1_2){
   yaw=Math.atan2(-x,-z);pitch=Math.atan2(y,Math.hypot(x,z));
  }
 }
 if(!firstPerson&&!reticle){
  if(Math.hypot(forward,strafe)>.01){const x=-Math.sin(lookYaw)*forward+Math.cos(lookYaw)*strafe,z=-Math.cos(lookYaw)*forward-Math.sin(lookYaw)*strafe;yaw=Math.atan2(-x,-z);}
  else yaw=bodyYaw;
 }
 return{yaw,pitch:Math.max(-1.35,Math.min(1.25,pitch)),direction:worldLookDirection(yaw,Math.max(-1.35,Math.min(1.25,pitch)))};
}

export function castPoseAim(direction,bodyYaw){
 const horizontal=Math.hypot(direction.x,direction.z);
 const offset=horizontal>1e-6?Math.atan2(-direction.x,-direction.z)-bodyYaw:0;
 return {aimYawOffset:Math.atan2(Math.sin(offset),Math.cos(offset)),aimPitch:Math.atan2(direction.y,horizontal)};
}

export function castActionForPresentation(player,authority,time){
 const action=player.action,confirmed=authority?.action;
 if(!action?.element)return null;
 if(confirmed&&confirmed.id===action.id&&authority.updatedAt>=confirmed.effectAt&&time>=confirmed.effectAt)return confirmed;
 return action;
}

const ease=value=>{const t=Math.max(0,Math.min(1,value));return t*t*(3-2*t);};

export function castPresentationYaw(action,time,travelYaw){
 const direction=action?.direction;
 if(!direction||time<=action.startAt||time>=action.endAt||Math.hypot(direction.x,direction.z)<1e-6)return travelYaw;
 // Reach the shot heading at release. Fade back to the direction of travel
 // during follow-through, independently of movement and camera controls.
 const before=time<action.effectAt;
 const weight=before?ease((time-action.startAt)/Math.max(.001,action.effectAt-action.startAt))
  :1-ease((time-action.effectAt-.10)/.23);
 const delta=Math.atan2(-direction.x,-direction.z)-travelYaw;
 return travelYaw+weight*Math.atan2(Math.sin(delta),Math.cos(delta));
}
