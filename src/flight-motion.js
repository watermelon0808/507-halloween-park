import {BROOM,getBroomFlightRange,resolveBroomSlidingStep} from './broom-rules.js';
import {getActionPosition,isActionBusy} from './action-rules.js';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const smooth=value=>{const p=clamp(value,0,1);return p*p*(3-2*p);};
const finite=(value,fallback)=>Number.isFinite(value)?value:fallback;
export const BROOM_MAX_COMBINED_SPEED=14;

// Horizontal diagonals share one planar budget. Vertical keys never consume it.
// The caller may supply a lower combined cap while an older authority is live.
export function updateFlightVelocity(velocity,{keys,yaw=0,dt=0,speed=BROOM.speed,boostSpeed=BROOM.boostSpeed,maxSpeed=BROOM_MAX_COMBINED_SPEED,horizontalScale=1,allowVertical=true,damping=12}={}){
  const held=code=>!!keys?.has(code),forward=Number(held('KeyW')||held('ArrowUp'))-Number(held('KeyS')||held('ArrowDown'));
  const strafe=Number(held('KeyD')||held('ArrowRight'))-Number(held('KeyA')||held('ArrowLeft'));
  const up=allowVertical?Number(held('Space'))-Number(held('KeyT')||held('ControlLeft')||held('ControlRight')):0;
  const planar=Math.max(1,Math.hypot(forward,strafe)),heading=finite(yaw,0);
  const chosen=Math.max(0,finite(held('ShiftLeft')||held('ShiftRight')?boostSpeed:speed,BROOM.speed));
  const scale=clamp(finite(horizontalScale,1),0,1),gain=1-Math.exp(-Math.max(0,finite(damping,12))*clamp(finite(dt,0),0,.1));
  const tx=(-Math.sin(heading)*forward+Math.cos(heading)*strafe)/planar*chosen*scale;
  const tz=(-Math.cos(heading)*forward-Math.sin(heading)*strafe)/planar*chosen*scale;
  velocity.x=scale===0?0:finite(velocity.x,0)+(tx-finite(velocity.x,0))*gain;
  velocity.z=scale===0?0:finite(velocity.z,0)+(tz-finite(velocity.z,0))*gain;
  // Release/counter-steer must not leave an upward tail or an opposite drift.
  if(!up)velocity.y=0;
  else{const current=finite(velocity.y,0)*up<0?0:finite(velocity.y,0);velocity.y=current+(up*chosen-current)*gain;}
  const cap=Math.max(0,finite(maxSpeed,BROOM_MAX_COMBINED_SPEED)),length=Math.hypot(velocity.x,velocity.y,velocity.z);
  if(length>cap){const ratio=cap/length;velocity.x*=ratio;velocity.y*=ratio;velocity.z*=ratio;}
  return velocity;
}

// This supplies policy only; action clocks and mode changes remain authoritative.
export function getBroomMotionPolicy(action,time){
  if(!isActionBusy(action,time)||!['broom-takeoff','broom-land'].includes(action?.kind))return null;
  const scripted=getActionPosition(action,time);
  if(action.kind==='broom-takeoff'){
    if(time>=action.recoverAt)return{kind:action.kind,scriptedY:null,locked:false,horizontalScale:1,allowVertical:true};
    const airborne=scripted&&scripted.y>action.origin.y+.08;
    const horizontalScale=airborne?smooth((time-action.effectAt)/.35):0;
    return{kind:action.kind,scriptedY:scripted?.y??action.origin.y,locked:horizontalScale===0,horizontalScale,allowVertical:false};
  }
  const clearance=Math.max(0,(scripted?.y??action.target.y)-action.target.y);
  const horizontalScale=time<action.effectAt ? .35*smooth(clearance/1.2) : 0;
  return{kind:action.kind,scriptedY:scripted?.y??action.target.y,locked:horizontalScale===0,horizontalScale,allowVertical:false};
}

// One candidate and the existing strict sweep/sliding resolver, not new physics.
// Ground obstacles can be included through the caller's resolver wrapper.
export function resolveFlightMotion(position,velocity,{dt=0,scriptedY=null,landing=false,bounds=null,canLandAt=null,getRange=getBroomFlightRange,resolve=resolveBroomSlidingStep}={}){
  const step=clamp(finite(dt,0),0,.1),candidate={x:position.x+velocity.x*step,y:Number.isFinite(scriptedY)?scriptedY:position.y+velocity.y*step,z:position.z+velocity.z*step};
  if(bounds){candidate.x=clamp(candidate.x,bounds.minX,bounds.maxX);candidate.z=clamp(candidate.z,bounds.minZ,bounds.maxZ);}
  // A descending player may adjust only over a checked landing site. Missing
  // site policy safely retains the existing XZ instead of drifting over water.
  if(landing&&(candidate.x!==position.x||candidate.z!==position.z)&&(!canLandAt||!canLandAt(candidate))){candidate.x=position.x;candidate.z=position.z;velocity.x=0;velocity.z=0;}
  const range=getRange(candidate),rawY=candidate.y;
  candidate.y=clamp(candidate.y,Number.isFinite(scriptedY)?range.floor:range.min,range.max);
  const resolved=resolve(position,candidate),p=resolved.position;
  if(Math.abs(p.x-candidate.x)>1e-8||Math.abs(candidate.x-position.x-velocity.x*step)>1e-8)velocity.x=0;
  if(Math.abs(p.z-candidate.z)>1e-8||Math.abs(candidate.z-position.z-velocity.z*step)>1e-8)velocity.z=0;
  if(Math.abs(p.y-candidate.y)>1e-8||Math.abs(rawY-candidate.y)>1e-8)velocity.y=0;
  const horizontalMoving=Math.hypot(p.x-position.x,p.z-position.z)>1e-6;
  return{...resolved,horizontalMoving,moving:horizontalMoving||Math.abs(p.y-position.y)>1e-6};
}
