import {gameCourtSurface} from './entrance-004-site.js';
import {WORLD_V1_DATA as D,getGroundSurface,getWaterVolume,isInDryCityAir,resolveTerrainStep} from './terrain-rules.js';
import {getRideClipElapsed} from './ride-playback.js';
import {getCoasterSeatPose} from './coaster-playback.js';
import {isFairyAppearance} from './wardrobe-guests.js';

export const WORLD_LIMITS=Object.freeze({roomCapacity:50,tickRate:20,radius:.35,bodyHeight:1.8,walkSpeed:3.8,sprintSpeed:8,flySpeed:10.4,flySprintSpeed:20,flyLiftSpeed:6.4,flySprintLiftSpeed:12,swimSpeed:2.6,swimSprintSpeed:5.6,swimLiftSpeed:1.9,swimSprintLiftSpeed:4,inputTimeout:.35});
export const WORLD_SPAWN=Object.freeze({...D.transportNodes.entry});
export const WORLD_ELEMENTS=Object.freeze({fire:{windup:.55,active:1.5,recovery:.3},water:{windup:.75,active:1.5,recovery:.35},lightning:{windup:.9,active:.8,recovery:.4},ice:{windup:.8,active:1.25,recovery:.4},shadow:{windup:.9,active:1.4,recovery:.5}});
export const WORLD_GIANT=Object.freeze({windup:.95,active:.25,recovery:.3,duration:15,cooldown:45});
const PARK_CAST_WINDUP={fire:.35,water:.46,lightning:.5,ice:.48,shadow:.52};
const PARK_LANDING_CONTACT=.12,PARK_LANDING_RECOVERY=.34;
const AUTHORED_BROOM_TAKEOFF=Object.freeze({windup:.96,active:.52,recovery:.18});
const AUTHORED_BROOM_LANDING=Object.freeze({active:.18,recovery:.50});
export const WORLD_INPUT_GRACE=Object.freeze({warmup:.75,maximum:2});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const CONTACT_SKIN=.012;
const FAIRY_CLEARANCE=.52;
const overlapsFootprint=(dx,dz,radius)=>dx*dx+dz*dz<radius*radius-1e-10;
// Native server-measured RTT, plus bounded delivery/scheduling tolerance.
export const getWorldInputLease=(rttMs,receiptGapSeconds=0)=>clamp(Math.max(Number.isFinite(rttMs)&&rttMs>=0?rttMs*.001*1.5+.25:WORLD_INPUT_GRACE.warmup,Number.isFinite(receiptGapSeconds)&&receiptGapSeconds>0?receiptGapSeconds+.15:0),WORLD_LIMITS.inputTimeout,WORLD_INPUT_GRACE.maximum);
export const isWorldPoint=p=>!!p&&['x','y','z'].every(k=>typeof p[k]==='number'&&Number.isFinite(p[k]));
export const isWorldJumpRequestId=value=>typeof value==='string'&&/^[A-Za-z0-9:_-]{1,64}$/.test(value);
export const worldDistance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const copy=s=>({...s,position:{...s.position},velocity:{...(s.velocity??{x:0,y:0,z:0})},cooldowns:{...s.cooldowns},quest:structuredClone(s.quest??{}),action:s.action?structuredClone(s.action):null,ride:s.ride?structuredClone(s.ride):null});
const colliderIndexes=new WeakMap(),COLLIDER_CELL=16;
export function getWorldCollidersInBounds(colliders,bounds){
  if(!bounds||!['minX','maxX','minY','maxY','minZ','maxZ'].every(k=>Number.isFinite(bounds[k]))||['X','Y','Z'].some(k=>bounds['min'+k]>bounds['max'+k]))return[];
  const queryCells=['X','Y','Z'].reduce((n,k)=>n*(Math.floor(bounds['max'+k]/COLLIDER_CELL)-Math.floor(bounds['min'+k]/COLLIDER_CELL)+1),1);
  if(colliders.length<64||queryCells>4096)return colliders;let index=colliderIndexes.get(colliders);
  // The asset catalog arrays are immutable for the process/session lifetime.
  if(!index){index={cells:new Map(),large:[]};for(const collider of colliders){const b=collider.gameBounds??collider;if(!['minX','maxX','minY','maxY','minZ','maxZ'].every(k=>Number.isFinite(b[k])))continue;const x0=Math.floor(b.minX/COLLIDER_CELL),x1=Math.floor(b.maxX/COLLIDER_CELL),y0=Math.floor(b.minY/COLLIDER_CELL),y1=Math.floor(b.maxY/COLLIDER_CELL),z0=Math.floor(b.minZ/COLLIDER_CELL),z1=Math.floor(b.maxZ/COLLIDER_CELL);if((x1-x0+1)*(y1-y0+1)*(z1-z0+1)>4096){index.large.push(collider);continue;}for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(let z=z0;z<=z1;z++){const key=x+','+y+','+z;if(!index.cells.has(key))index.cells.set(key,[]);index.cells.get(key).push(collider);}}colliderIndexes.set(colliders,index);}
  const found=new Set(index.large);for(let x=Math.floor(bounds.minX/COLLIDER_CELL);x<=Math.floor(bounds.maxX/COLLIDER_CELL);x++)for(let y=Math.floor(bounds.minY/COLLIDER_CELL);y<=Math.floor(bounds.maxY/COLLIDER_CELL);y++)for(let z=Math.floor(bounds.minZ/COLLIDER_CELL);z<=Math.floor(bounds.maxZ/COLLIDER_CELL);z++)for(const c of index.cells.get(x+','+y+','+z)??[])found.add(c);return [...found];
}
export function worldLookDirection(yaw=0,pitch=0){return{x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)};}
export function normalizeWorldDirection(p){if(!isWorldPoint(p))return null;const n=Math.hypot(p.x,p.y,p.z);return n>.001&&n<1e6?{x:p.x/n,y:p.y/n,z:p.z/n}:null;}
export function validateWorldInput(v){
  if(!v||!Number.isSafeInteger(v.seq)||v.seq<0||!['forward','strafe','lift','yaw','pitch'].every(k=>typeof v[k]==='number'&&Number.isFinite(v[k]))||['forward','strafe','lift'].some(k=>Math.abs(v[k])>1)||Math.abs(v.yaw)>1e6||Math.abs(v.pitch)>Math.PI/2+.01||typeof v.sprint!=='boolean')return null;
  if(['aimYaw','aimPitch'].some(k=>v[k]!==undefined&&(typeof v[k]!=='number'||!Number.isFinite(v[k])))||v.aimYaw!==undefined&&Math.abs(v.aimYaw)>1e6||v.aimPitch!==undefined&&Math.abs(v.aimPitch)>Math.PI/2+.01)return null;
  return {seq:v.seq,forward:v.forward,strafe:v.strafe,lift:v.lift,yaw:Math.atan2(Math.sin(v.yaw),Math.cos(v.yaw)),pitch:clamp(v.pitch,-1.5,1.5),sprint:v.sprint,...(v.aimYaw===undefined?{}:{aimYaw:Math.atan2(Math.sin(v.aimYaw),Math.cos(v.aimYaw))}),...(v.aimPitch===undefined?{}:{aimPitch:clamp(v.aimPitch,-1.5,1.5)})};
}
export function createWorldPlayer(id,name,time,position=WORLD_SPAWN){
  if(!Number.isFinite(time)||!isWorldPoint(position))throw new TypeError('Invalid player clock/position');
  return {id,name,position:{...position},yaw:0,pitch:0,mode:'walk',action:null,velocity:{x:0,y:0,z:0},giantUntil:0,ride:null,quest:{completed:[],active:null,fish:0},cooldowns:{},grounded:true,lastSeq:-1,updatedAt:time};
}
export function createWorldAction(kind,time,phases,details={}){
  if(!Number.isFinite(time)||![phases.windup,phases.active,phases.recovery].every(v=>Number.isFinite(v)&&v>0))throw new TypeError('Action phases must be positive');
  const effectAt=time+phases.windup,recoverAt=effectAt+phases.active;
  return {...details,kind,startAt:time,effectAt,recoverAt,endAt:recoverAt+phases.recovery};
}
export function getWorldActionState(action,time){
  if(!action)return{kind:null,phase:'idle',progress:0};const phase=time<action.startAt?'pending':time<action.effectAt?'windup':time<action.recoverAt?'active':time<action.endAt?'recovery':'finished';
  return {kind:action.kind,phase,progress:clamp((time-action.startAt)/(action.endAt-action.startAt),0,1)};
}
function polygonHeight(p,vertices){
  const vs=Array.isArray(vertices[0])?vertices.map(v=>({x:v[0],y:v[1],z:v[2]})):vertices;for(let i=1;i<vs.length-1;i++){const[a,b,c]=[vs[0],vs[i],vs[i+1]],den=(b.z-c.z)*(a.x-c.x)+(c.x-b.x)*(a.z-c.z);if(Math.abs(den)<1e-8)continue;const u=((b.z-c.z)*(p.x-c.x)+(c.x-b.x)*(p.z-c.z))/den,v=((c.z-a.z)*(p.x-c.x)+(a.x-c.x)*(p.z-c.z))/den;if(u>=-.00001&&v>=-.00001&&u+v<=1.00001)return u*a.y+v*b.y+(1-u-v)*c.y;}return null;
}
const surfaceIndexes=new WeakMap(),SURFACE_CELL=16;
function nearbyWalkSurfaces(surfaces,p){
 if(surfaces.length<32)return surfaces;
 let index=surfaceIndexes.get(surfaces);
 if(!index){index={cells:new Map(),large:[]};surfaces.forEach((surface,order)=>{const raw=surface.gameVertices??surface.vertices;if(!raw?.length)return;const vs=raw.map(v=>Array.isArray(v)?{x:v[0],y:v[1],z:v[2]}:v);if(!vs.every(isWorldPoint))return;const xs=vs.map(v=>v.x),zs=vs.map(v=>v.z),padding=(Math.max(...xs)-Math.min(...xs)+Math.max(...zs)-Math.min(...zs))*.00003+.00001,x0=Math.floor((Math.min(...xs)-padding)/SURFACE_CELL),x1=Math.floor((Math.max(...xs)+padding)/SURFACE_CELL),z0=Math.floor((Math.min(...zs)-padding)/SURFACE_CELL),z1=Math.floor((Math.max(...zs)+padding)/SURFACE_CELL),entry={surface,vs,order};if((x1-x0+1)*(z1-z0+1)>4096){index.large.push(entry);return;}for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){const key=x+','+z;if(!index.cells.has(key))index.cells.set(key,[]);index.cells.get(key).push(entry);}});
  for(const list of index.cells.values()){list.push(...index.large);list.sort((a,b)=>a.order-b.order);}surfaceIndexes.set(surfaces,index);
 }
 return index.cells.get(Math.floor(p.x/SURFACE_CELL)+','+Math.floor(p.z/SURFACE_CELL))??index.large;
}
export function getWorldSurface(p,{walkSurfaces=[],colliders=[],solidSupports=false,solidStepUp=.65,radius=.35,bodyHeight=1.8}={},maxStep=.65){
  if(!isWorldPoint(p))return null;let best=gameCourtSurface(p,getGroundSurface(p,{maxStep}),walkSurfaces);const indexed=walkSurfaces.length>=32;for(const record of nearbyWalkSurfaces(walkSurfaces,p)){const w=indexed?record.surface:record,vs=indexed?record.vs:w.gameVertices??w.vertices;if(!vs)continue;const h=polygonHeight(p,vs);if(h!==null&&h<=p.y+maxStep&&(!best||h>best.height))best={id:w.id,height:h,layer:'authored',walkable:true};}
  // A low solid's real top must support landing/stepping. Otherwise the
  // terrain snap can lower feet inside that solid and pin every direction.
  if(solidSupports){const ceiling=p.y+Math.max(CONTACT_SKIN,Math.min(maxStep,solidStepUp)),nearby=getWorldCollidersInBounds(colliders,{minX:p.x-radius,maxX:p.x+radius,minY:best?.height??p.y-2,maxY:ceiling,minZ:p.z-radius,maxZ:p.z+radius});let obstructed=null;for(const c of nearby){const b=c.gameBounds??c,h=b.maxY;if(!Number.isFinite(h)||h>ceiling||best&&h<=best.height+.001||Math.min(b.maxX-b.minX,b.maxZ-b.minZ)<radius*2)continue;const dx=Math.max(b.minX-p.x,0,p.x-b.maxX),dz=Math.max(b.minZ-p.z,0,p.z-b.maxZ);if(!overlapsFootprint(dx,dz,radius))continue;
   // Explicit stair/ramp support owns an ordinary side-step, just as blockAt
   // permits its authored tread crossing. A higher slab must still support
   // the circular foot at its edge instead of banking blocked gravity.
   if((dx!==0||dz!==0)&&best?.layer==='authored'&&h-best.height<=Math.min(maxStep,solidStepUp))continue;
   if(blockAt({...p,y:h},colliders,radius,bodyHeight,0)){if(h>p.y&&h-p.y<=CONTACT_SKIN&&!blockAt(p,colliders,radius,bodyHeight,0)){best={id:c.id,height:p.y,solidHeight:h,layer:'solid',walkable:true};continue;}if(h>p.y+CONTACT_SKIN&&(!obstructed||h>obstructed.height))obstructed={id:c.id,height:h};continue;}best={id:c.id,height:h,layer:'solid',walkable:true};}if(obstructed&&(!best||best.height<obstructed.height-.001))best={...(best??{id:obstructed.id,height:p.y,layer:'blocked',walkable:false}),blockedSolid:obstructed.id};}
  return best;
}
function blockAt(p,colliders,radius,height,stepHeight=.65,steppingSolid=null,authoredStep=false){
  const nearby=getWorldCollidersInBounds(colliders,{minX:p.x-radius,maxX:p.x+radius,minY:p.y,maxY:p.y+height,minZ:p.z-radius,maxZ:p.z+radius});
  for(const c of nearby){const b=c.gameBounds??c;if(steppingSolid!==null&&c.id===steppingSolid||!Number.isFinite(b.minX)||p.y+height<=b.minY+CONTACT_SKIN||p.y>=b.maxY-CONTACT_SKIN)continue;const dx=Math.max(b.minX-p.x,0,p.x-b.maxX),dz=Math.max(b.minZ-p.z,0,p.z-b.maxZ);if(b.maxY<=p.y+stepHeight&&(dx!==0||dz!==0||authoredStep))continue;if(overlapsFootprint(dx,dz,radius))return c.id??'region-solid';}return null;
}
export function resolveWorldStep(current,next,{mode='walk',colliders=[],walkSurfaces=[],bodyHeight=1.8,radius=.35,airborne=false}={}){
  let intended={...next},support=getWorldSurface({...next,y:Math.max(current.y,next.y)},{walkSurfaces,colliders,solidSupports:true,solidStepUp:mode==='walk'&&!airborne?.65:0,radius,bodyHeight},.7);
  if(support?.blockedSolid)return{position:{...current},mode,blocked:true,reason:support.blockedSolid,surface:null};
  if(mode==='walk'&&support&&(!airborne&&next.y-support.height<=.7||next.y<=support.height))intended.y=support.height;
  // The shared solver handles bridges, water, roofs and the dome. An authored
  // deck is a real extra support; airborne prevents snapping through it.
  const supported=support?.layer==='authored'||support?.layer==='solid',result=resolveTerrainStep(current,intended,{mode,bodyHeight,radius,airborne:airborne||supported});
  if(result.blocked)return result;
  if(mode==='walk'&&supported&&intended.y>=support.height-.01){result.position.y=intended.y;result.mode='walk';result.surface=support;}
  const stepUp=mode==='walk'&&!airborne&&support?.layer==='solid'&&result.position.y>current.y+CONTACT_SKIN&&result.position.y-current.y<=.650001,raised={...current,y:result.position.y},segments=stepUp?[{from:current,to:raised,steppingSolid:support.id},{from:raised,to:result.position}]:[{from:current,to:result.position}];
  for(const segment of segments){if(stepUp){const clear=resolveTerrainStep(segment.from,segment.to,{mode,bodyHeight,radius,airborne:true});if(clear.blocked)return{...clear,position:{...current}};}const length=worldDistance(segment.from,segment.to),steps=Math.max(1,Math.ceil(length/.2));for(let i=1;i<=steps;i++){const t=i/steps,p={x:segment.from.x+(segment.to.x-segment.from.x)*t,y:segment.from.y+(segment.to.y-segment.from.y)*t,z:segment.from.z+(segment.to.z-segment.from.z)*t},hit=blockAt(p,colliders,radius,bodyHeight,mode==='walk'&&!airborne?.65:0,segment.steppingSolid,support?.layer==='authored');if(hit)return{position:{...current},mode,blocked:true,reason:hit,surface:null};}}return result;
}
export function traceWorldRay(origin,direction,range=22,environment={},withContact=false){
  const d=normalizeWorldDirection(direction);if(!isWorldPoint(origin)||!d||!Number.isFinite(range)||range<=0||range>60)return null;let closest=range,hit=null;
  const end={x:origin.x+d.x*range,y:origin.y+d.y*range,z:origin.z+d.z*range},nearby=getWorldCollidersInBounds(environment.colliders??[],{minX:Math.min(origin.x,end.x),maxX:Math.max(origin.x,end.x),minY:Math.min(origin.y,end.y),maxY:Math.max(origin.y,end.y),minZ:Math.min(origin.z,end.z),maxZ:Math.max(origin.z,end.z)});
  let faceAxis,land;
  for(const c of nearby){
    const b=c.gameBounds??c;let near=0,far=closest,axisAtEntry;
    for(const axis of ['x','y','z']){
      const suffix=axis.toUpperCase(),lo=b['min'+suffix],hi=b['max'+suffix];
      if(Math.abs(d[axis])<1e-9){if(origin[axis]<lo||origin[axis]>hi){far=-1;break;}}
      else{
        const a=(lo-origin[axis])/d[axis],z=(hi-origin[axis])/d[axis],entry=Math.min(a,z);
        if(entry>near){near=entry;axisAtEntry=axis;}far=Math.min(far,Math.max(a,z));
      }
    }
    if(near<=far&&near>.05&&near<closest){closest=near;hit={id:c.id??'solid',distance:near};faceAxis=axisAtEntry;}
  }
  for(let distance=.5;distance<closest;distance+=.5){const p={x:origin.x+d.x*distance,y:origin.y+d.y*distance,z:origin.z+d.z*distance},ground=getWorldSurface(p,environment,.65);if(ground&&p.y<=ground.height+.06){closest=distance;hit={id:ground.id,distance};land=ground;break;}}
  if(!hit)return null;
  const position={x:origin.x+d.x*closest,y:origin.y+d.y*closest,z:origin.z+d.z*closest},normal={x:-d.x,y:-d.y,z:-d.z};
  if(!withContact)return {...hit,position,normal};
  if(!land){
    const face={x:0,y:0,z:0};face[faceAxis]=-Math.sign(d[faceAxis]);
    return {...hit,position,normal:face,contact:position};
  }
  const contact={...position,y:land.height},delta=.08;
  const slope=axis=>{
    for(const step of [delta,-delta]){
      const sample=getWorldSurface({...contact,[axis]:contact[axis]+step},environment,.65);
      if(sample?.id===land.id)return (sample.height-land.height)/step;
    }
    return 0;
  };
  return {...hit,position,contact,normal:normalizeWorldDirection({x:-slope('x'),y:1,z:-slope('z')})};
}
function actionBusy(p,time){return p.action&&time<p.action.endAt;}
export function startWorldAction(state,message,time,environment={}){
  const p=copy(state),fail=error=>({player:state,error});if(!Number.isFinite(time)||time<state.updatedAt-.1)return fail('Invalid clock');
  const kind=message?.kind,correlated=message?.requestId!==undefined&&(kind==='jump'||kind==='broom');
  if(correlated&&!isWorldJumpRequestId(message.requestId))return fail('无效动作请求。');
  if(p.ride||actionBusy(p,time))return fail('当前动作尚未结束。');
  if(!['jump','broom','cast','giant','dive'].includes(kind))return fail('未知动作。');
  if((kind==='jump'||kind==='broom')&&isFairyAppearance(p.appearance))return fail('小精灵会自动悬浮，按 Space 上升，按 T 下降。');
  if((p.cooldowns[kind]??0)>time)return fail('技能仍在恢复。');
  let phases,actualKind=kind,details={id:`${p.id}:${kind}:${time}`,actorId:p.id,origin:{...p.position},position:{...p.position},...(correlated?{requestId:message.requestId}:{})};
  if(kind==='cast'){
    if(!Object.hasOwn(WORLD_ELEMENTS,message.element))return fail('未知元素。');const direction=normalizeWorldDirection(message.direction??worldLookDirection(Number.isFinite(p.aimYaw)?p.aimYaw:p.yaw,Number.isFinite(p.aimPitch)?p.aimPitch:p.pitch));if(!direction)return fail('无效施法方向。');
    // The accepted cast is already aimed. Do not render its preparation with
    // an older idle heartbeat's yaw before the next simulation tick arrives.
    p.aimYaw=Math.hypot(direction.x,direction.z)>1e-6?Math.atan2(-direction.x,-direction.z):(p.aimYaw??p.yaw);p.aimPitch=Math.asin(clamp(direction.y,-1,1));
    // Earlier movement frames may still be queued when the cast is accepted.
    const aimSeq=Math.max(0,p.lastSeq,Number.isSafeInteger(message.aimSeq)?message.aimSeq:-1);
    phases=WORLD_ELEMENTS[message.element];if(environment.quickParkActions)phases={...phases,windup:PARK_CAST_WINDUP[message.element],recovery:.2};actualKind='element-'+message.element;details={...details,element:message.element,direction,range:22,aimSeq};p.cooldowns.cast=time+phases.windup+phases.active+phases.recovery+.1;
  }else if(kind==='jump'){
    if(p.mode!=='walk'||!p.grounded)return fail('需要在地面起跳。');phases=environment.quickParkActions?{windup:.095,active:.75,recovery:.105}:{windup:.12,active:.75,recovery:.14};p.cooldowns.jump=time+(environment.quickParkActions?.96:1.05);
  }else if(kind==='giant'){
    if(p.mode!=='walk'||p.giantUntil>time)return fail('当前无法变大。');
    if(blockAt(p.position,environment.colliders??[],1.05,5.4)||resolveTerrainStep(p.position,p.position,{bodyHeight:5.4,radius:1.05}).blocked)return fail('这里没有足够空间变大。');phases=WORLD_GIANT;p.cooldowns.giant=time+WORLD_GIANT.cooldown;
  }else if(kind==='dive'){
    if(!['swim','dive'].includes(p.mode))return fail('需要先进入水域。');phases=environment.quickParkActions?{windup:.27,active:.42,recovery:.2}:{windup:.45,active:.65,recovery:.3};details.targetMode=p.mode==='swim'?'dive':'swim';
  }else if(p.mode==='fly'){
    const ground=getWorldSurface(p.position,environment);if(!ground||p.position.y-ground.height>12||getWaterVolume({...p.position,y:ground.height})||blockAt({...p.position,y:ground.height},environment.colliders??[],.35,1.8))return fail('先飞到安全陆地上方，按 T 降到离地十二米内，再按 F 降落。');
    const quick=environment.quickParkActions;
    actualKind='broom-land';
    const duration=Math.max(environment.authoredBroom?.58:quick?.48:.9,(p.position.y-ground.height)/(quick?4.8:3));
    phases={windup:duration,active:quick?PARK_LANDING_CONTACT:.15,recovery:quick?PARK_LANDING_RECOVERY:.75,
      ...(environment.authoredBroom?AUTHORED_BROOM_LANDING:{})};
    details.target={...p.position,y:ground.height};details.landingSpeed=(p.position.y-ground.height)/duration;
  }else{
    if(p.mode!=='walk'||!p.grounded||isInDryCityAir(p.position)||p.giantUntil>time)return fail('这里无法骑上扫帚。');
    actualKind='broom-takeoff';
    phases=environment.authoredBroom?AUTHORED_BROOM_TAKEOFF:environment.quickParkActions?{windup:.55,active:.55,recovery:.14}:{windup:1.05,active:.8,recovery:.2};
    const probe=resolveWorldStep(p.position,{...p.position,y:p.position.y+1.6},{...environment,mode:'fly'});if(probe.blocked)return fail('上方空间不足。');
  }
  if(kind==='broom'&&environment.authoredBroom)details.authoredBroom=true;
  p.action=createWorldAction(actualKind,time,phases,details);return{player:p,event:{type:'action',playerId:p.id,action:p.action}};
}
export function changeWorldAppearance(p,appearance){
  if(p.mode==='fly'&&isFairyAppearance(p.appearance)!==isFairyAppearance(appearance)&&!p.ride){
    // Changing species dismisses its flight. The walking solver lands safely.
    p.mode='walk';p.grounded=false;p.action=null;p.velocity={x:0,y:0,z:0};
  }
  p.appearance=appearance;
}
export function forceWorldTravel(state,target,time){const p=copy(state);if(!isWorldPoint(target)||!Number.isFinite(time))return p;p.position={...target};p.mode='walk';p.action=null;p.ride=null;p.fishing=null;p.arena=null;p.velocity={x:0,y:0,z:0};p.grounded=true;p.updatedAt=time;return p;}
const pointOf=p=>Array.isArray(p)?{x:p[0],y:p[1],z:p[2]}:p;
function interpolatePoint(a,b,t){a=pointOf(a);b=pointOf(b);return isWorldPoint(a)&&isWorldPoint(b)?{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t}:null;}
function slerp(a,b,t){if(!Array.isArray(a)||!Array.isArray(b)||a.length!==4||b.length!==4||![...a,...b].every(Number.isFinite))return null;let dot=a.reduce((s,n,i)=>s+n*b[i],0);if(dot<0){b=b.map(n=>-n);dot=-dot;}const angle=Math.acos(clamp(dot,-1,1)),s=Math.sin(angle),q=dot>.9995?a.map((n,i)=>n+(b[i]-n)*t):a.map((n,i)=>(n*Math.sin((1-t)*angle)+b[i]*Math.sin(t*angle))/s),len=Math.hypot(...q);return q.map(n=>n/len);}
export function getRideSeatPose(rideDef,seatIndex,elapsedSeconds){
  if(!rideDef||!Number.isFinite(rideDef.duration)||rideDef.duration<=0||!Number.isFinite(elapsedSeconds))return null;
  if(rideDef.coasterRoute)return getCoasterSeatPose(rideDef,seatIndex,elapsedSeconds);
  const seat=rideDef.seats?.find(s=>s.index===seatIndex||s.id===seatIndex)??rideDef.seats?.[seatIndex],samples=seat?.samples;if(!samples?.length)return null;
  const duration=rideDef.duration,elapsed=rideDef.playback&&elapsedSeconds===duration?duration:((elapsedSeconds%duration)+duration)%duration,t=getRideClipElapsed(rideDef,elapsed);let lo=0,hi=samples.length-1;while(lo+1<hi){const m=(lo+hi)>>1;if(samples[m].time<=t)lo=m;else hi=m;}
  const a=samples[lo],b=samples[Math.min(lo+1,samples.length-1)],u=clamp((t-a.time)/Math.max(.00001,b.time-a.time),0,1),position=interpolatePoint(a.foot,b.foot,u),rotation=slerp(a.rotation,b.rotation,u),eye=interpolatePoint(a.eye,b.eye,u),forward=normalizeWorldDirection(interpolatePoint(a.forward,b.forward,u)),up=normalizeWorldDirection(interpolatePoint(a.up,b.up,u));
  if(!position||!rotation||!eye||!forward||!up)return null;
  // A vertically guided vehicle uses one translation track for all seats.
  if(rideDef.seatVerticalTrack){
    const {sampleStep,offsets}=rideDef.seatVerticalTrack;
    const frame=t/sampleStep,index=Math.min(offsets.length-2,Math.floor(frame));
    const fraction=clamp(frame-index,0,1),offset=offsets[index]+(offsets[index+1]-offsets[index])*fraction;
    position.y+=offset;eye.y+=offset;
  }
  return{position,foot:position,eye,rotation,forward,up,yaw:Math.atan2(-forward.x,-forward.z),seatIndex:seat.index??seatIndex,elapsed};
}
export function worldPathLength(path){let length=0;for(let i=1;i<path.length;i++)length+=worldDistance(pointOf(path[i-1]),pointOf(path[i]));return length;}
export function sampleWorldPath(path,distance){if(!path?.length)return null;let left=Math.max(0,distance);for(let i=1;i<path.length;i++){const a=pointOf(path[i-1]),b=pointOf(path[i]),n=worldDistance(a,b);if(left<=n)return interpolatePoint(a,b,n?left/n:1);left-=n;}return{...pointOf(path.at(-1))};}
// Integral of the landing speed curve over height. The 20 Hz room and a
// 60 Hz client must brake over the same distance, including a partial last step.
function landingTravel(height){
  const rampHeight=1.1,u=clamp(height/rampHeight,0,1);
  const ramp=.18*u+.82*u*u*u*(1-.5*u);
  return rampHeight*ramp+Math.max(0,height-rampHeight);
}
export function advanceWorldPlayer(state,input,dt,time,{colliders=[],walkSurfaces=[],rides={},quickParkActions=false}={}){
  const p=copy(state);if(!Number.isFinite(dt)||dt<=0||dt>.25||!Number.isFinite(time)||time<=state.updatedAt)return p;
  const v=validateWorldInput(input)??{seq:p.lastSeq,forward:0,strafe:0,lift:0,yaw:p.yaw,pitch:p.pitch,aimYaw:p.aimYaw,aimPitch:p.aimPitch,sprint:false},environment={colliders,walkSurfaces,solidSupports:true};
  p.yaw=v.yaw;p.pitch=v.pitch;p.lastSeq=Math.max(p.lastSeq,v.seq);p.updatedAt=time;
  const a=p.action,busy=actionBusy(p,time);
  const steerCast=a?.element&&state.updatedAt<a.effectAt&&v.seq>(a.aimSeq??-1);
  if(!a?.element||steerCast){p.aimYaw=v.aimYaw??v.yaw;p.aimPitch=v.aimPitch??v.pitch;}
  if(a?.element){
    if(steerCast){a.aimSeq=v.seq;a.direction=worldLookDirection(p.aimYaw,p.aimPitch);}
    a.position={...p.position};
  }
  // A running ride keeps its passenger attached during the visible fade-out.
  // Only the authoritative recall action carries a validated return target.
  if(a?.kind==='ride-recall'&&!a.applied&&time>=a.recoverAt&&isWorldPoint(a.target)){
    const arrived=forceWorldTravel(p,a.target,time);arrived.action=time<a.endAt?{...a,applied:true}:null;arrived.travelEpoch=(p.travelEpoch??0)+1;return arrived;
  }
  if(a&&time>=a.effectAt){if(a.kind==='giant'&&!a.applied){p.giantUntil=a.effectAt+WORLD_GIANT.duration;a.applied=true;}if(a.kind==='dive'&&!a.applied){p.mode=a.targetMode;a.applied=true;}}
  const giant=p.giantUntil>time,radius=giant?1.05:.35,bodyHeight=giant?5.4:1.8;
  environment.radius=radius;environment.bodyHeight=bodyHeight;environment.solidStepUp=p.mode==='walk'&&p.grounded&&!(busy&&a?.kind==='jump')?.65:0;
  if(p.ride){const r=p.ride,definition=rides[r.id],elapsed=r.startAt===null||r.startAt===undefined?0:Math.max(0,Math.min(time-r.startAt,definition?.duration??0)),pose=getRideSeatPose(definition,r.seatIndex,elapsed);if(pose){
    if(r.phase==='boarding'){p.position=sampleWorldPath(r.path,(time-r.boardAt)*(r.walkSpeed??3));if(time>=r.sitAt){const u=clamp((time-r.sitAt)/Math.max(.001,r.readyAt-r.sitAt),0,1),blend=u*u*(3-2*u);p.position=interpolatePoint(r.path.at(-1),pose.position,blend);if(time>=r.readyAt)r.phase='seated';}}
    else if(r.phase==='exiting'){if(time<r.exitAt){const u=clamp((time-r.standStartAt)/Math.max(.001,r.standEndAt-r.standStartAt),0,1);p.position=interpolatePoint(r.exitOrigin,r.exitPath[0],u*u*(3-2*u));}else p.position=sampleWorldPath(r.exitPath,(time-r.exitAt)*3);if(time>=r.exitEndAt&&a?.kind!=='ride-recall'){p.ride=null;p.action=null;p.mode='walk';p.grounded=true;}}
    else{p.position={...pose.position};if(r.startAt!==null&&time>=r.startAt)r.phase='running';}
    const elapsed=Math.max(dt,time-state.updatedAt),vx=(p.position.x-state.position.x)/elapsed,vz=(p.position.z-state.position.z)/elapsed,walking=['boarding','exiting'].includes(r.phase);p.yaw=walking&&Math.hypot(vx,vz)>.01?Math.atan2(-vx,-vz):pose.yaw;p.velocity=walking?{x:vx,y:(p.position.y-state.position.y)/elapsed,z:vz}:{x:0,y:0,z:0};if(p.ride)p.ride.pose=pose;return p;
  }p.ride=null;}
  const fairy=isFairyAppearance(p.appearance);
  if(fairy&&p.mode==='walk'&&p.grounded&&!busy&&!giant){
    const target={...p.position,y:p.position.y+FAIRY_CLEARANCE};
    const rise=resolveWorldStep(p.position,target,{...environment,mode:'walk',airborne:true});
    const hover=resolveWorldStep(target,target,{...environment,mode:'fly'});
    if(!rise.blocked&&rise.mode==='walk'&&!hover.blocked){
      p.mode='fly';p.position=rise.position;p.grounded=false;
    }
  }
  const locked=busy&&!a.element&&!['jump','broom-takeoff','broom-land'].includes(a.kind)||busy&&a.kind==='broom-land'&&a.groundContact,broomLocked=busy&&a.kind==='broom-takeoff'&&time<a.effectAt;
  let forward=locked||broomLocked?0:v.forward,strafe=locked||broomLocked?0:v.strafe,n=Math.hypot(forward,strafe);if(n>1){forward/=n;strafe/=n;}
  let speed=p.mode==='fly'?(v.sprint?WORLD_LIMITS.flySprintSpeed:WORLD_LIMITS.flySpeed):p.mode==='swim'||p.mode==='dive'?(v.sprint?WORLD_LIMITS.swimSprintSpeed:WORLD_LIMITS.swimSpeed):v.sprint?WORLD_LIMITS.sprintSpeed:WORLD_LIMITS.walkSpeed;
  if(a?.authoredBroom&&a.kind==='broom-land'&&!a.groundContact){
    const clearance=p.position.y-a.target.y;
    const descent=Math.max(.2,a.landingSpeed)*dt;
    speed*=clamp((landingTravel(clearance)-landingTravel(clearance-descent))/descent,0,1);
  }
  let next={x:p.position.x+(-Math.sin(p.yaw)*forward+Math.cos(p.yaw)*strafe)*speed*dt,y:p.position.y,z:p.position.z+(-Math.cos(p.yaw)*forward-Math.sin(p.yaw)*strafe)*speed*dt},airborne=false,walkIntent=null,walkPlan=null,landingIntent=null,landingPlan=null;
  if(a?.kind==='broom-takeoff'&&time>=a.effectAt&&!a.liftCompleted){
    p.mode='fly';
    const progress=clamp((time-a.effectAt)/Math.max(.001,a.recoverAt-a.effectAt),0,1);
    const rise=a.authoredBroom?progress*progress*(3-2*progress):progress;
    next.y=Math.max(p.position.y,a.origin.y+1.6*rise);
    if(progress===1)a.liftCompleted=true;
  }
  else if(a?.kind==='broom-land'&&(!a.groundContact||busy)){
    if(a.groundContact){p.mode='walk';next={...p.position};}
    else{
      landingIntent=horizontal=>{
       const floor=getWorldSurface({...horizontal,y:p.position.y},environment);
       if(!floor||floor.blockedSolid||p.position.y-floor.height>12||getWaterVolume({...horizontal,y:floor.height}))return null;
       return {position:{...horizontal,y:Math.max(floor.height,p.position.y-Math.max(.2,a.landingSpeed)*dt)},floor};
      };
      landingPlan=landingIntent(next)??landingIntent(p.position);
      if(landingPlan){next=landingPlan.position;airborne=true;}
      else{p.action=null;next={...p.position};}
    }
  }else if(p.mode==='fly'||p.mode==='dive')next.y+=(locked?0:v.lift)*(p.mode==='fly'?(v.sprint?WORLD_LIMITS.flySprintLiftSpeed:WORLD_LIMITS.flyLiftSpeed):(v.sprint?WORLD_LIMITS.swimSprintLiftSpeed:WORLD_LIMITS.swimLiftSpeed))*dt;
  else if(p.mode==='walk'){
    const jump=busy&&a.kind==='jump'&&time>=a.effectAt&&time<a.recoverAt;
    // A blocked diagonal may aim at a different floor from its X/Z slide.
    // Plan every path from the original foot/velocity, not a failed path's
    // already-lowered Y, and commit vertical state only for the chosen path.
    walkIntent=horizontal=>{
      const position={...horizontal,y:p.position.y},ground=getWorldSurface(position,environment);
      if(jump){const age=time-a.effectAt;position.y=a.origin.y+Math.max(0,6*age-8*age*age);return{position,velocityY:6-16*age,airborne:true,grounded:false};}
      if(ground&&(p.grounded&&p.position.y-ground.height<=.7||p.position.y<=ground.height+CONTACT_SKIN)){position.y=ground.height;return{position,velocityY:0,airborne:false,grounded:true};}
      const velocityY=Math.max(-30,p.velocity.y-18*dt);position.y+=velocityY*dt;return{position,velocityY,airborne:true,grounded:false};
    };
    walkPlan=walkIntent(next);next=walkPlan.position;airborne=walkPlan.airborne;
  }
  if(fairy&&p.mode==='fly'){
    const floor=getWorldSurface({...next,y:p.position.y},environment,.12);
    if(floor)next.y=Math.max(next.y,floor.height+FAIRY_CLEARANCE);
    // Stop at the same world ceiling as broom flight.
    next.y=Math.min(next.y,D.flight.max);
  }
  const previous={...p.position},landing=p.action?.kind==='broom-land'&&!p.action.groundContact,takeoff=busy&&a?.kind==='broom-takeoff'&&time>=a.effectAt&&time<a.recoverAt,transition=landing||takeoff,stepMode=transition?'walk':p.mode;let result=resolveWorldStep(p.position,next,{...environment,mode:stepMode,radius,bodyHeight,airborne:airborne||takeoff});
  if(result.blocked){
    const slides=[];if(next.x!==p.position.x&&next.z!==p.position.z)slides.push({position:{...next,z:p.position.z},replan:true},{position:{...next,x:p.position.x},replan:true});
    if(next.y!==p.position.y&&(airborne||p.mode==='fly'||p.mode==='dive'))slides.push({position:{...p.position,y:next.y},replan:true},{position:{...next,y:p.position.y},replan:false});
    for(const candidate of slides){
     const plan=walkIntent&&candidate.replan?walkIntent(candidate.position):walkPlan,land=landing&&landingIntent(candidate.position);
     if(landing&&!land)continue;
     const slide=land?(candidate.replan?land.position:{...candidate.position}):plan&&candidate.replan?plan.position:candidate.position;
     const r=resolveWorldStep(p.position,slide,{...environment,mode:stepMode,radius,bodyHeight,airborne:plan?.airborne??(airborne||takeoff)}),progress=(r.position.x-p.position.x)*(slide.x-p.position.x)+(r.position.y-p.position.y)*(slide.y-p.position.y)+(r.position.z-p.position.z)*(slide.z-p.position.z);
     if(!r.blocked&&progress>1e-12){result=r;walkPlan=plan;landingPlan=land;break;}
    }
  }
  if(walkPlan){p.grounded=walkPlan.grounded;p.velocity.y=walkPlan.velocityY;}
  p.position=result.position;p.mode=transition?'fly':result.mode;p.blocked=result.blocked?result.reason:null;
  if(landing&&!result.blocked){
   // Only the accepted sweep determines where the rider actually touches down.
   const height=landingPlan.floor.height,remaining=Math.max(0,p.position.y-height);
   a.target={...p.position,y:height};a.groundContact=remaining<=.005;
   a.effectAt=time+(a.groundContact?0:remaining/Math.max(.2,a.landingSpeed));
   a.recoverAt=a.effectAt+(a.authoredBroom?AUTHORED_BROOM_LANDING.active:quickParkActions?PARK_LANDING_CONTACT:.15);
   a.endAt=a.recoverAt+(a.authoredBroom?AUTHORED_BROOM_LANDING.recovery:quickParkActions?PARK_LANDING_RECOVERY:.75);
   if(a.groundContact)p.mode='walk';
  }else if(result.blocked&&(a?.kind==='broom-takeoff'||landing)){p.action=null;p.mode=landing?'fly':'walk';}
  const ground=getWorldSurface(p.position,environment);if(p.mode==='walk'&&ground&&Math.abs(p.position.y-ground.height)<=CONTACT_SKIN){p.grounded=true;p.velocity.y=0;}
  else if(p.mode==='fly'){p.grounded=false;p.velocity.y=(p.position.y-previous.y)/dt;}
  p.velocity.x=(p.position.x-previous.x)/dt;p.velocity.z=(p.position.z-previous.z)/dt;
  if(a&&time>=a.endAt)p.action=null;
  return p;
}

// Timers may run late (notably ~62ms for a requested 50ms on Windows).
// Integrate elapsed wall time, capped at .25s after a long suspension. Split
// <=50ms steps at input receipt/expiry too, so a new control is never applied
// retroactively. Absolute-time rides/actions still settle at the real time.
export function advanceWorldPlayerToTime(state,input,time,environment={}){
  if(!Number.isFinite(time)||!Number.isFinite(state.updatedAt)||time<=state.updatedAt)return state;
  const start=Math.max(state.updatedAt,time-.25),history=Array.isArray(input)?input.slice(-96):null;
  const inputLease=Number.isFinite(environment.inputLeaseSeconds)?clamp(environment.inputLeaseSeconds,WORLD_LIMITS.inputTimeout,WORLD_INPUT_GRACE.maximum):WORLD_LIMITS.inputTimeout;
  let p=state.updatedAt<start?{...state,updatedAt:start}:state;
  let cursor=-1;
  for(let i=0;p.updatedAt<time&&i<6+(history?.length??0)*2;i++){
    const from=p.updatedAt;let sample=time-from<=.050001?time:from+.05,controls=input,consumedAt=null,motionEdge=null;
    if(history){
      while(cursor+1<history.length&&history[cursor+1].at<=from)cursor++;
      const frame=history[cursor],next=history[cursor+1]?.at,lease=Number.isFinite(frame?.leaseSeconds)?clamp(frame.leaseSeconds,WORLD_LIMITS.inputTimeout,WORLD_INPUT_GRACE.maximum):inputLease,expiry=frame?frame.at+lease:-Infinity;
      if(next>from)sample=Math.min(sample,next);if(expiry>from)sample=Math.min(sample,expiry);
      controls=frame&&from<expiry?frame.input:{seq:Math.max(0,p.lastSeq),forward:0,strafe:0,lift:0,yaw:p.yaw,pitch:p.pitch,aimYaw:p.aimYaw,aimPitch:p.aimPitch,sprint:false};
      if(frame&&from<expiry){consumedAt=frame.at;if(Number.isSafeInteger(frame.edgeSeq)&&frame.edgeSeq>=0&&frame.edgeSeq<=frame.input.seq&&Number.isFinite(frame.edgeAt)&&frame.edgeAt<=frame.at)motionEdge=frame;}
    }
    p=advanceWorldPlayer(p,controls,sample-from,sample,environment);
    // This is the frame the solver actually consumed, never the newest queued
    // input. Its trusted receipt time lets prediction align an acknowledged
    // command with the client's own history rather than a delayed wall clock.
    p.lastInputAt=consumedAt;
    p.lastMotionEdgeSeq=motionEdge?.edgeSeq??null;p.lastMotionEdgeAt=motionEdge?.edgeAt??null;
  }
  return p;
}

export function getBeijingDayMode(time,override='auto'){if(override==='day'||override==='night')return override;const hour=new Date((time+8*3600)*1000).getUTCHours();return hour>=6&&hour<20?'day':'night';}
export function getNightFireworkSlot(time){if(!Number.isFinite(time)||getBeijingDayMode(time)!=='night')return null;const startAt=Math.floor(time/3600)*3600;return time-startAt<90?{id:`hour:${startAt}`,startAt,seed:`world-v1:${startAt}`,position:{x:0,y:4,z:-190},span:240,duration:65}:null;}
