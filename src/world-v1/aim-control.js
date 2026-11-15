import {worldLookDirection} from './game-rules.js';

// New visitors aim through the stable screen centre. Keep an explicit choice
// of body-facing casting; the old v2 forced-camera preference is obsolete.
export function getCastAimMode(storage){return storage?.getItem('world-v1-aim-mode-v3')==='avatar'?'avatar':'reticle';}

// Free third-person movement turns the character. Shooting back along an
// unrelated stationary camera was the source of the fixed-direction feeling.
export function castAim({lookYaw=0,pitch=0,bodyYaw=lookYaw,forward=0,strafe=0,firstPerson=false,reticle=false,origin=null,target=null}={}){
 let yaw=lookYaw;
 if((firstPerson||reticle)&&origin&&target){const x=target.x-origin.x,y=target.y-origin.y,z=target.z-origin.z;if([x,y,z].every(Number.isFinite)&&Math.hypot(x,y,z)>.001){yaw=Math.atan2(-x,-z);pitch=Math.atan2(y,Math.hypot(x,z));}}
 if(!firstPerson&&!reticle){
  if(Math.hypot(forward,strafe)>.01){const x=-Math.sin(lookYaw)*forward+Math.cos(lookYaw)*strafe,z=-Math.cos(lookYaw)*forward-Math.sin(lookYaw)*strafe;yaw=Math.atan2(-x,-z);}
  else yaw=bodyYaw;
 }
 return{yaw,pitch:Math.max(-1.35,Math.min(1.25,pitch)),direction:worldLookDirection(yaw,Math.max(-1.35,Math.min(1.25,pitch)))};
}
