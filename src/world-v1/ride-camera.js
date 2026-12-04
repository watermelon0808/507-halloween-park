import {Quaternion,Euler,Vector3} from 'three';
import {getRideSeatPose} from './game-rules.js';

const wrap=value=>Math.atan2(Math.sin(value),Math.cos(value));
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const rideKey=r=>r?`${r.id}:${r.seatIndex??0}:${r.boardAt??r.readyAt??r.startAt}`:null;

// Rendering stops at the native cycle end while the next 20Hz snapshot may
// still say running. Do not let the cyclic table start another lap meanwhile.
export function getBoundedRideSeat(def,seatIndex,elapsed){return getRideSeatPose(def,seatIndex,Math.max(0,Math.min(def?.duration??0,elapsed)));}

// World aim and seated free-look have different reference frames. Keep head
// offsets explicit rather than subtracting two independently wrapped yaws.
export function createRideCamera(){
 let key=null,active=false,manual=false,automatic=false,yaw=0,pitch=0,heading=0,chaseOffset=0;
 const look=new Euler(0,0,0,'YXZ'),offset=new Quaternion(),up=new Vector3(0,1,0);
 function select(ride){
  const next=rideKey(ride);
  if(next===key)return;
  key=next;manual=false;automatic=false;yaw=0;
  pitch=ride?.id==='ferris'?-.14:0;
  // From the lake side, the rider's face and window remain in front of the
  // wheel truss. The tower has a different shaft clearance angle.
  chaseOffset=ride?.id==='drop'?.98:ride?.id==='ferris'?2.24:0;
 }
 return {
  update(ride,seat,dt){const wasActive=active;select(ride);active=!!seat;
   if(active){if(!wasActive)heading=seat.yaw;else heading+=wrap(seat.yaw-heading)*(1-Math.exp(-Math.max(0,dt)*12));}
   const hasOnboardView=active&&(ride.id==='coaster'||ride.id==='drop');
   const autoFirstPerson=hasOnboardView&&!automatic&&!manual;
   if(hasOnboardView)automatic=true;
   return{autoFirstPerson,entered:active&&!wasActive,left:!active&&wasActive};
  },
  turn(deltaYaw,deltaPitch){if(!active)return false;yaw=wrap(yaw+deltaYaw);pitch=clamp(pitch+deltaPitch,-1.35,1.25);return true;},
  manualView(ride){select(ride);if(ride)manual=true;},
  orientation(seat,reducedMotion,out){if(reducedMotion)out.setFromAxisAngle(up,heading);else out.fromArray(seat.rotation).normalize();return out.multiply(offset.setFromEuler(look.set(pitch,yaw,0,'YXZ')));},
  // A centred chase position behind a drop-tower rider is inside the shaft.
  chaseDirection(out){return out.set(0,0,-1).applyEuler(look.set(clamp(-.12+pitch,-1.35,1.25),heading+yaw+chaseOffset,0,'YXZ')).normalize();},
  stats:()=>({active,key,yaw,pitch,heading,automatic,manual}),
 };
}

export function rideRecallOpacity(action,time){
 if(action?.kind!=='ride-recall'||time<action.startAt||time>=action.endAt)return 0;
 if(time<action.effectAt)return clamp((time-action.startAt)/Math.max(.001,action.effectAt-action.startAt),0,1);
 if(time<action.recoverAt)return 1;
 return 1-clamp((time-action.recoverAt)/Math.max(.001,action.endAt-action.recoverAt),0,1);
}

export function isCameraObstacle(object,ignoredVehicle=null){
 for(let n=object;n;n=n.parent)if(!n.visible||n===ignoredVehicle)return false;
 return true;
}
