import {isWorldPoint,normalizeWorldDirection,traceWorldRay} from './game-rules.js';
import {sampleAmbientSpiritMotion} from './spirit-motion.js';

export const GHOST_CAPTURE_RANGE=11;
export const GHOST_BODY_HEIGHT=1.75;
const targetRadius=.77;
const maxInputDelay=.25;

// The same room seed and clock drive the authored mesh, the reticle and the server hit test.
export function sampleCatchableGhost(ghost,time,out={}){
 const age=time-ghost.spawnAt;
 const pose=sampleAmbientSpiritMotion(age,{seed:ghost.seed,index:ghost.seed%13,radius:4.8,height:2.4,baseHeight:3.6,period:19+ghost.seed%8},out);
 const center=pose.center??={};
 center.x=ghost.position.x+pose.offset.x;
 center.y=ghost.position.y+pose.offset.y;
 center.z=ghost.position.z+pose.offset.z;
 return pose;
}

export function ghostReachOrigin(position){
 return {x:position.x,y:position.y+1.35,z:position.z};
}

function clearLine(origin,center,environment){
 const delta={x:center.x-origin.x,y:center.y-origin.y,z:center.z-origin.z};
 const range=Math.hypot(delta.x,delta.y,delta.z);
 const hit=traceWorldRay(origin,delta,range,environment);
 return !hit||hit.distance>=range-.08;
}

function rayProjection(origin,unit,center){
 const x=center.x-origin.x,y=center.y-origin.y,z=center.z-origin.z;
 const along=x*unit.x+y*unit.y+z*unit.z;
 return {along,offset:Math.hypot(x-along*unit.x,y-along*unit.y,z-along*unit.z)};
}

export function findGhostInSight(items,player,cameraOrigin,cameraDirection,time,environment){
 const origin=ghostReachOrigin(player.position);
 let selected=null,best=Infinity;
 for(const ghost of items){
  if(ghost.kind!=='ghost'||time<ghost.spawnAt||time>=ghost.expiresAt)continue;
  const {center}=sampleCatchableGhost(ghost,time);
  if(Math.hypot(center.x-origin.x,center.y-origin.y,center.z-origin.z)>GHOST_CAPTURE_RANGE)continue;
  const {along,offset}=rayProjection(cameraOrigin,cameraDirection,center);
  if(along<=0||offset>targetRadius||along>=best)continue;
  if(!clearLine(cameraOrigin,center,environment)||!clearLine(origin,center,environment))continue;
  const aim=normalizeWorldDirection({x:cameraOrigin.x+along*cameraDirection.x-origin.x,y:cameraOrigin.y+along*cameraDirection.y-origin.y,z:cameraOrigin.z+along*cameraDirection.z-origin.z});
  if(!aim||rayProjection(origin,aim,center).along<=0)continue;
  selected={id:'park-pickup:'+ghost.id,ghostId:ghost.id,prompt:'收拢灵环 · 捕捉幽灵（+1 游园币）',aim,sampleAt:time};
  best=along;
 }
 return selected;
}

export function checkGhostCapture(ghost,position,time,command,environment){
 const direction=normalizeWorldDirection(command?.aim);
 if(!direction||!Number.isFinite(command.sampleAt)||!isWorldPoint(position))return null;
 const sampleAt=Math.max(ghost.spawnAt,time-maxInputDelay,Math.min(time,command.sampleAt));
 const {center}=sampleCatchableGhost(ghost,sampleAt);
 const origin=ghostReachOrigin(position);
 const {along,offset}=rayProjection(origin,direction,center);
 if(along<=0||offset>targetRadius||Math.hypot(center.x-origin.x,center.y-origin.y,center.z-origin.z)>GHOST_CAPTURE_RANGE)return null;
 return clearLine(origin,center,environment)?{origin,target:center,direction}:null;
}
