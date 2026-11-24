import {worldLookDirection} from './game-rules.js';

// New visitors aim through the stable screen centre. Keep an explicit choice
// of body-facing casting; the old v2 forced-camera preference is obsolete.
export function getCastAimMode(storage){return storage?.getItem('world-v1-aim-mode-v3')==='avatar'?'avatar':'reticle';}

export function castAim({lookYaw=0,pitch=0,bodyYaw=lookYaw,forward=0,strafe=0,firstPerson=false,reticle=false,origin=null,target=null}={}){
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
