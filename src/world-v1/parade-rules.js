// Absolute-time choreography. This module has no renderer, network or wall clock.
const TAU=Math.PI*2,BEIJING_OFFSET=8*3600;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=v=>{v=clamp(v,0,1);return v*v*(3-2*v);};
const types=Object.freeze(['veil','lantern-warden','paper-mask','antler','tide','ash','bell','wisp']);
export const WORLD_PARADE=Object.freeze({duration:210,announcementSeconds:60,openingSeconds:8,mainSeconds:180,finaleSeconds:22,hostPreparationSeconds:8,participantCount:48,typeCount:8,participantsPerType:6,staggerSeconds:.5,routeSeconds:184,entryFadeSeconds:1.2,exitFadeSeconds:2,lateralLimit:.6,minimumHeight:1.8,maximumHeight:4.5,routeId:'mainstreet-ghost-loop-v1',types});

// Regional performers keep their own safe routes. Their nominal parade poses
// must never create a join prompt on an otherwise empty main street.
export function getParadeInteractionIndices(parade){
 const cast=Array.isArray(parade?.castIds)?parade.castIds.slice(0,100):null;
 const mainstreet=Array.isArray(parade?.mainstreetCastIds)?new Set(parade.mainstreetCastIds):null;
 if(mainstreet&&!cast)return[];
 const candidates=Array.from({length:cast?.length??WORLD_PARADE.participantCount},(_,i)=>i).filter(i=>!mainstreet||mainstreet.has(cast[i]));
 const sampled=candidates.filter((_,i)=>i%4===0),last=candidates.at(-1);
 if(last!==undefined&&sampled.at(-1)!==last)sampled.push(last);
 return sampled;
}

const r=1.5,k=.5522847498307936*r;
const line=(a,b)=>({kind:'line',a,b});
const cubic=(a,b,c,d)=>({kind:'cubic',a,b,c,d});
const segments=[line([-r,38],[-r,-182]),cubic([-r,-182],[-r,-182-k],[-k,-182-r],[0,-182-r]),cubic([0,-182-r],[k,-182-r],[r,-182-k],[r,-182]),line([r,-182],[r,38]),cubic([r,38],[r,38+k],[k,38+r],[0,38+r]),cubic([0,38+r],[-k,38+r],[-r,38+k],[-r,38])];
function curve(segment,t){
 if(segment.kind==='line')return {x:segment.a[0]+(segment.b[0]-segment.a[0])*t,z:segment.a[1]+(segment.b[1]-segment.a[1])*t,dx:segment.b[0]-segment.a[0],dz:segment.b[1]-segment.a[1]};
 const u=1-t,{a,b,c,d}=segment;
 return{x:u*u*u*a[0]+3*u*u*t*b[0]+3*u*t*t*c[0]+t*t*t*d[0],z:u*u*u*a[1]+3*u*u*t*b[1]+3*u*t*t*c[1]+t*t*t*d[1],dx:3*u*u*(b[0]-a[0])+6*u*t*(c[0]-b[0])+3*t*t*(d[0]-c[0]),dz:3*u*u*(b[1]-a[1])+6*u*t*(c[1]-b[1])+3*t*t*(d[1]-c[1])};
}
let routeLength=0;
for(const segment of segments){
 const steps=segment.kind==='line'?1:64,lut=[0];let previous=curve(segment,0),length=0;
 for(let i=1;i<=steps;i++){const p=curve(segment,i/steps);length+=Math.hypot(p.x-previous.x,p.z-previous.z);lut.push(length);previous=p;}
 segment.start=routeLength;segment.length=length;segment.lut=lut;segment.steps=steps;routeLength+=length;
}
export const PARADE_ROUTE_LENGTH=routeLength;
export function sampleParadeRoute(progress){
 if(!Number.isFinite(progress))return null;const u=((progress%1)+1)%1,distance=u*routeLength,segment=segments.find(s=>distance<s.start+s.length)??segments.at(-1),local=distance-segment.start;let lo=0,hi=segment.steps;
 while(hi-lo>1){const mid=(lo+hi)>>1;if(segment.lut[mid]<=local)lo=mid;else hi=mid;}
 const fraction=(local-segment.lut[lo])/Math.max(1e-12,segment.lut[hi]-segment.lut[lo]),t=(lo+fraction)/segment.steps,p=curve(segment,t),length=Math.hypot(p.dx,p.dz);
 return {position:{x:p.x,y:4,z:p.z},tangent:{x:p.dx/length,y:0,z:p.dz/length},progress:u,distance};
}
function mix(value){value=(value^(value>>>16))>>>0;value=Math.imul(value,0x7feb352d);value=(value^(value>>>15))>>>0;value=Math.imul(value,0x846ca68b);return(value^(value>>>16))>>>0;}
const random=(seed,index,salt)=>mix(seed^Math.imul(index+2,0x9e3779b1)^salt)/4294967296;
function leader(value){if(value===null)return null;if(typeof value!=='string'||!value.length||value.length>128||/[\u0000-\u001f\u007f]/.test(value))throw new TypeError('Invalid parade leader NPC id');return value;}
function event(startAt,seed,source,leaderNpcId){return {id:`parade:${source}:${Math.round(startAt*1000)}:${seed}`,source,startAt,duration:WORLD_PARADE.duration,announcementAt:startAt-WORLD_PARADE.announcementSeconds,openingSeconds:WORLD_PARADE.openingSeconds,mainSeconds:WORLD_PARADE.mainSeconds,finaleSeconds:WORLD_PARADE.finaleSeconds,seed,participantCount:WORLD_PARADE.participantCount,typeCount:WORLD_PARADE.typeCount,participantsPerType:WORLD_PARADE.participantsPerType,routeId:WORLD_PARADE.routeId,routeLength,routeSeconds:WORLD_PARADE.routeSeconds,staggerSeconds:WORLD_PARADE.staggerSeconds,leaderNpcId:leader(leaderNpcId)};}
export function getScheduledParade(time,effectiveDayMode,leaderNpcId=null,{duration=WORLD_PARADE.duration}={}){
 if(!Number.isFinite(time)||effectiveDayMode!=='night')return null;const hour=Math.floor((time+BEIJING_OFFSET)/3600)*3600-BEIJING_OFFSET,startAt=hour+15*60;
 if(time<startAt-WORLD_PARADE.announcementSeconds||time>=startAt+duration)return null;
 return event(startAt,mix(Math.floor(startAt/60)),'scheduled',leaderNpcId);
}
export function createHostParade(time,seed,leaderNpcId=null){
 if(!Number.isFinite(time)||!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw new TypeError('Invalid parade clock or seed');return event(time+WORLD_PARADE.hostPreparationSeconds,seed,'host',leaderNpcId);
}
export function getParadeState(parade,time){
 if(!parade||!Number.isFinite(parade.startAt)||!Number.isFinite(time))return null;const elapsed=time-parade.startAt,duration=parade.duration??WORLD_PARADE.duration;
 return {phase:elapsed<0?'announcement':elapsed<(parade.openingSeconds??WORLD_PARADE.openingSeconds)?'opening':elapsed<(parade.openingSeconds??WORLD_PARADE.openingSeconds)+(parade.mainSeconds??WORLD_PARADE.mainSeconds)?'main':elapsed<duration?'finale':'finished',elapsed,progress:clamp(elapsed/duration,0,1),secondsUntilStart:Math.max(0,-elapsed),secondsRemaining:Math.max(0,duration-elapsed),active:elapsed>=0&&elapsed<duration};
}
export function getParadePose(parade,index,time,{sampleGround}={}){
 const count=Array.isArray(parade?.castIds)?Math.min(100,parade.castIds.length):WORLD_PARADE.participantCount,routeSeconds=parade?.routeSeconds??WORLD_PARADE.routeSeconds;
 if(!parade||!Number.isFinite(parade.startAt)||!Number.isFinite(time)||!Number.isInteger(index)||index<-1||index>=count||index===-1&&!parade.leaderNpcId)return null;
 const isLeader=index===-1,delay=isLeader?0:(index+(parade.leaderNpcId?1:0))*(parade.staggerSeconds??WORLD_PARADE.staggerSeconds),age=time-parade.startAt-delay;
 if(age<0||time>=parade.startAt+(parade.duration??WORLD_PARADE.duration))return null;
 if(age>=routeSeconds){
  if(!Array.isArray(parade.castIds))return null;
  const columns=Math.min(10,Math.max(4,Math.ceil(Math.sqrt(count)))),row=Math.floor(index/columns),column=index%columns,target={x:(column-(columns-1)/2)*1.8,y:4,z:20+row*1.6},end=sampleParadeRoute(.999999).position,settle=parade.formationSeconds??12,u=clamp((age-routeSeconds)/settle,0,1),s=smooth(u),position={x:end.x+(target.x-end.x)*s,y:4,z:end.z+(target.z-end.z)*s},moveYaw=Math.atan2(end.x-target.x,end.z-target.z),yaw=u<.8?moveYaw:moveYaw+Math.atan2(Math.sin(Math.PI-moveYaw),Math.cos(Math.PI-moveYaw))*smooth((u-.8)/.2),opacity=smooth((parade.startAt+(parade.duration??WORLD_PARADE.duration)-time)/2);
  return{index,isLeader:false,typeIndex:index%WORLD_PARADE.typeCount,typeId:types[index%WORLD_PARADE.typeCount],position,tangent:{x:0,y:0,z:1},yaw,progress:1,routeDistance:routeLength,opacity,visible:opacity>0,lateralOffset:0,heightAboveGround:0,groundHeight:4,finale:true,settling:u<1};
 }
 const progress=age/routeSeconds,route=sampleParadeRoute(progress),typeIndex=isLeader?-1:index%WORLD_PARADE.typeCount,phase=random(parade.seed,index,0x842)*TAU,lateralOffset=(random(parade.seed,index,0x731)-.5)*.36+.42*Math.sin(progress*TAU*2+phase),normal={x:route.tangent.z,z:-route.tangent.x};
 const position={x:route.position.x+normal.x*lateralOffset,y:4,z:route.position.z+normal.z*lateralOffset},sample=sampleGround?.({...position}),ground=typeof sample==='number'?sample:sample?.height,groundHeight=Number.isFinite(ground)?ground:4;
 const height=clamp((isLeader?2.4:[1.8,2.1,2.5,2.9,3.2,3.6,4,4.5][typeIndex])+(random(parade.seed,index,0x129)-.5)*.24,WORLD_PARADE.minimumHeight,WORLD_PARADE.maximumHeight);position.y=groundHeight+height;
 const opacity=smooth(age/WORLD_PARADE.entryFadeSeconds)*(parade.castIds?1:smooth((routeSeconds-age)/WORLD_PARADE.exitFadeSeconds));
 return {index,isLeader,leaderNpcId:isLeader?parade.leaderNpcId:null,typeIndex,typeId:isLeader?'leader':types[typeIndex],position,tangent:route.tangent,yaw:Math.atan2(-route.tangent.x,-route.tangent.z),progress,routeDistance:progress*routeLength,opacity,visible:opacity>0,lateralOffset,heightAboveGround:height,groundHeight};
}
