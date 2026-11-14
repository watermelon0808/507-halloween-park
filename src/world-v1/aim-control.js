import {worldLookDirection} from './game-rules.js';

// H1 stored a forced-camera default under v2. It must not silently override
// free third-person movement after this control correction.
export function getCastAimMode(storage){return storage?.getItem('world-v1-aim-mode-v3')==='reticle'?'reticle':'avatar';}

// Free third-person movement turns the character. Shooting back along an
// unrelated stationary camera was the source of the fixed-direction feeling.
export function castAim({lookYaw=0,pitch=0,bodyYaw=lookYaw,forward=0,strafe=0,firstPerson=false,reticle=false}={}){
 let yaw=lookYaw;
 if(!firstPerson&&!reticle){
  if(Math.hypot(forward,strafe)>.01){const x=-Math.sin(lookYaw)*forward+Math.cos(lookYaw)*strafe,z=-Math.cos(lookYaw)*forward-Math.sin(lookYaw)*strafe;yaw=Math.atan2(-x,-z);}
  else yaw=bodyYaw;
 }
 return{yaw,pitch:Math.max(-1.35,Math.min(1.25,pitch)),direction:worldLookDirection(yaw,Math.max(-1.35,Math.min(1.25,pitch)))};
}
