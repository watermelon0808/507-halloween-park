import {getWorldSurface,isWorldPoint,normalizeWorldDirection,resolveWorldStep,traceWorldRay,worldDistance,worldLookDirection} from './game-rules.js';
import {getWaterVolume} from './terrain-rules.js';

const SUPPORTED=['underground','ocean','anime'],ELEMENTS=['fire','lightning','shadow'],TEMPLATES=['lantern-warden','bell','veil'];
const point=v=>Array.isArray(v)?{x:v[0],y:v[1],z:v[2]}:v;
const add=(a,b,k=1)=>({x:a.x+b.x*k,y:a.y+b.y*k,z:a.z+b.z*k});
const subtract=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const normal=(a,b)=>normalizeWorldDirection(subtract(b,a));
const clone=p=>({...p});
const ground=(p,environment)=>{if(!isWorldPoint(p))return null;const floor=getWorldSurface(p,environment);if(!floor||Math.abs(floor.height-p.y)>.7)return null;const q={...p,y:floor.height};return getWaterVolume(q)||resolveWorldStep(q,q,environment).blocked?null:q;};
function walkingLine(a,b,environment){let previous=ground(a,environment);if(!previous)return null;const length=worldDistance(a,b),count=Math.max(1,Math.ceil(length/.3));for(let i=1;i<=count;i++){const q={x:a.x+(b.x-a.x)*i/count,y:previous.y,z:a.z+(b.z-a.z)*i/count},next=ground(q,environment);if(!next||resolveWorldStep(previous,next,environment).blocked)return null;previous=next;}return previous;}
const wet=p=>{const w=getWaterVolume(p);return !!w&&p.y>w.bottom+1.2&&!!getWaterVolume({...p,y:p.y+1.8});};
function swimmingLine(a,b,environment){const count=Math.max(1,Math.ceil(worldDistance(a,b)/.4));let previous=a;for(let i=0;i<=count;i++){const q=add(a,subtract(b,a),i/count);if(!wet(q)||resolveWorldStep(previous,q,{...environment,mode:'dive'}).blocked)return false;previous=q;}return true;}

/** Uses the actual terrain/architecture. Unavailable space remains unavailable;
 * it never falls back to an invented floor or a dry underwater target. */
export function buildDistinctRegionChallengeConfig(regionId,{npcs=[],environment={},targets,checkpoint,timeOrigin=0}={}){
 if(!SUPPORTED.includes(regionId))return null;
 const core=npcs.find(n=>n.id===regionId+'-core'),fallback=regionId==='ocean'?{x:350,y:-38,z:-90}:regionId==='underground'?{x:-235,y:-50,z:-600}:{x:206,y:4,z:-652};
 const start=ground(point(checkpoint??core?.position??fallback),environment),unavailable=reason=>({regionId,available:false,reason,targets:[]});
 if(!start)return unavailable('项目入口缺少已验证的安全步面，暂不开放。');
 const result={regionId,available:true,checkpoint:start,timeOrigin:Number.isFinite(timeOrigin)?timeOrigin:0,targets:[]};
 if(regionId==='underground'){
  let chosen=targets;
  if(!chosen)for(let direction=0;direction<16&&!chosen;direction++){
   const n={x:Math.cos(direction*Math.PI/8),y:0,z:Math.sin(direction*Math.PI/8)},end=walkingLine(start,add(start,n,22),environment);if(!end)continue;
   chosen=[6,12,18].map((distance,i)=>({id:'lava-gate-'+i,position:add(start,n,distance),normal:n,checkpoint:add(start,n,distance+3.2)}));
  }
  if(!chosen||chosen.length!==3)return unavailable('热区路线未能连通安全步面。');
  let previous=start;
  for(let i=0;i<3;i++){const raw=chosen[i],center=walkingLine(previous,point(raw.position??raw),environment),n=normalizeWorldDirection(point(raw.normal)??(center?subtract(center,previous):null));if(!center||!n)return unavailable('热区路线被实际地形阻挡。');const safe=walkingLine(center,point(raw.checkpoint)??add(center,n,3.2),environment);if(!safe)return unavailable('热区后没有可用检查点。');result.targets.push({id:raw.id??'lava-gate-'+i,position:center,normal:n,radius:3,hazardRadius:2.1,checkpoint:safe,phaseOffset:i*1.1});previous=safe;}
 }else if(regionId==='ocean'){
  const chosen=targets??[{position:[255,-31,-90]},{position:[239,-23,-96]},{position:[221,-14,-107]}];if(chosen.length!==3)return unavailable('需要三道真实水门。');
  let previous={x:269,y:-38,z:-90};
  for(let i=0;i<3;i++){const raw=chosen[i],center=point(raw.position??raw),n=normalizeWorldDirection(point(raw.normal)??(isWorldPoint(center)?subtract(center,previous):null));if(!isWorldPoint(center)||!n||!wet(center)||!swimmingLine(previous,center,environment)||!swimmingLine(add(center,n,-2.5),add(center,n,2.5),environment))return unavailable('水门或相连海域不在真实可潜水空间。');result.targets.push({id:raw.id??'ocean-gate-'+i,position:clone(center),normal:n,radius:2.3,waterId:getWaterVolume(center).id,depth:getWaterVolume(center).surface-center.y});previous=center;}
 }else{
  const chosen=targets??[[-7,0,-7],[0,0,-10],[7,0,-7]].map(offset=>({position:{x:start.x+offset[0],y:start.y+1.3,z:start.z+offset[2]}}));if(chosen.length!==3)return unavailable('需要三只训练靶灵。');
  for(let i=0;i<3;i++){const raw=chosen[i],center=point(raw.position??raw);if(!isWorldPoint(center))return unavailable('靶灵位置无效。');const foot=ground({...center,y:center.y-1.3},environment),origin={...start,y:start.y+1.3},direction=normal(origin,center),range=worldDistance(origin,center),block=direction&&traceWorldRay(origin,direction,Math.min(22,range),environment);if(!foot||range>20||!walkingLine(start,foot,environment)||block&&block.distance<range-.9)return unavailable('靶灵被实体遮挡或缺少可达场地。');result.targets.push({id:raw.id??'anime-target-'+i,position:clone(center),radius:.85,element:ELEMENTS[i],templateId:raw.templateId??TEMPLATES[i],modelHeight:2.3});}
 }
 return result;
}

export function createDistinctRegionChallenge(regionId,time,config={}){
 if(!Number.isFinite(time))throw new TypeError('A finite authoritative clock is required');
 const layout=buildDistinctRegionChallengeConfig(regionId,config);if(!layout)return null;
 return{regionId,layout,stage:Number.isInteger(config.stage)?Math.max(0,Math.min(3,config.stage)):0,total:3,startedAt:time,updatedAt:time,checkpoint:layout.checkpoint?clone(layout.checkpoint):null,previous:null,failures:0,cooldownUntil:time,attack:null,nextAttackAt:time+1.5,consumedCasts:[],lastRejectedCast:null,notice:layout.reason??''};
}
function hazard(target,time,origin){const phase=((time-origin+target.phaseOffset)%5.6+5.6)%5.6;return{phase:phase<1.3?'warning':phase<2.75?'erupting':'safe',secondsRemaining:phase<1.3?1.3-phase:phase<2.75?2.75-phase:5.6-phase};}
function targetAt(state,i,time){const target=state.layout.targets[i];return{...target,position:state.regionId==='anime'?{...target.position,y:target.position.y+.16*Math.sin((time-state.startedAt)*1.7+i)}:clone(target.position)};}
export function publicDistinctRegionChallenge(state,time=state.updatedAt){
 const targets=state.layout.targets.map((_,i)=>{const t=targetAt(state,i,time);return{...t,active:i===state.stage,completed:i<state.stage,...(state.regionId==='underground'?{hazard:hazard(t,time,state.layout.timeOrigin)}:{}),...(state.regionId==='anime'?{modelPosition:{...t.position,y:t.position.y-1.15}}:{})};});
 return structuredClone({regionId:state.regionId,available:state.layout.available,reason:state.layout.reason??null,stage:state.stage,total:3,completed:state.stage>=3,failures:state.failures,notice:state.notice,targets,checkpoint:state.checkpoint?clone(state.checkpoint):null,cooldownUntil:state.cooldownUntil,telegraph:state.attack?{...state.attack,position:clone(state.attack.position)}:null});
}
function crossed(previous,current,target){const before=dot(subtract(previous,target.position),target.normal),after=dot(subtract(current,target.position),target.normal);if(before>=0||after<0)return false;const hit=add(previous,subtract(current,previous),-before/(after-before));return worldDistance(hit,target.position)<=target.radius;}
function fail(state,time,environment,reason){state.failures++;state.cooldownUntil=time+1;state.attack=null;state.nextAttackAt=time+2.5;state.previous=null;state.notice=reason+'；已完成进度保留。';const safe=ground(state.checkpoint,environment);return{reason,checkpoint:safe,retryAt:state.cooldownUntil};}
function attackHit(state,player,time){const a=state.attack;if(!a||time<a.impactAt)return false;const distance=Math.hypot(player.position.x-a.position.x,player.position.z-a.position.z),hit=distance<=a.radius&&Math.abs(player.position.y-a.position.y)<.9;state.attack=null;state.nextAttackAt=time+2.2;return hit;}

/** Only mutates its private challenge. The integration copies stage/snapshot
 * to the active quest and handles a safe checkpoint return on failure. */
export function advanceDistinctRegionChallenge(state,player,time,environment={},context={}){
 if(!state)return{handled:false};
 const result={handled:true,stage:state.stage,total:3,completed:state.stage>=3,failure:null};
 const finish=()=>({...result,stage:state.stage,completed:state.stage>=3,notice:state.notice,snapshot:publicDistinctRegionChallenge(state,Number.isFinite(time)?time:state.updatedAt)});
 if(!Number.isFinite(time)||time<state.updatedAt)return finish();state.updatedAt=time;
 if(player?.action?.kind==='zone-transit'&&player.quest?.active?.regionId===state.regionId&&player.quest.active.startedAt===state.startedAt){
  state.attack=null;state.nextAttackAt=Infinity;state.previous=null;state.consumedCasts=[];state.lastRejectedCast=null;state.notice='已退出本区挑战。返回向导可重新领取，传送将继续。';player.quest.active=null;result.cancelled=true;return finish();
 }
 if(!state.layout.available||state.stage>=3||!isWorldPoint(player?.position)||time<state.cooldownUntil)return finish();
 const previous=state.previous,position=player.position,dt=previous?time-previous.time:0,travel=previous?worldDistance(previous.position,position):0,continuous=previous&&dt>0&&dt<=.30&&travel>0&&travel<=(player.mode==='fly'?22:10)*dt+.35&&(previous.travelEpoch??0)===(player.travelEpoch??0);
 state.previous={position:clone(position),mode:player.mode,time,travelEpoch:player.travelEpoch??0};
 const target=targetAt(state,state.stage,time),normalBody=!player.ride&&!(player.giantUntil>time);
 if(state.regionId==='underground'){
  if(player.mode!=='walk'||!normalBody)return finish();
  for(let i=state.stage;i<3;i++){const t=state.layout.targets[i],h=hazard(t,time,state.layout.timeOrigin);if(h.phase==='erupting'&&Math.hypot(position.x-t.position.x,position.z-t.position.z)<=t.hazardRadius&&position.y-t.position.y<.8&&position.y-t.position.y>-.5){result.failure=fail(state,time,environment,'踩入了喷涌热区，请观察地面预警再通过');return finish();}}
  if(continuous&&previous.mode==='walk'&&crossed(previous.position,position,target)){state.stage++;state.checkpoint=clone(target.checkpoint);state.notice=`热区 ${state.stage}／3 已通过，检查点已更新。`;}
 }else if(state.regionId==='ocean'){
  const water=getWaterVolume(position),validMode=player.mode==='dive'||player.mode==='swim'&&water&&water.surface-position.y<1.5;
  if(normalBody&&validMode&&water&&continuous&&['swim','dive'].includes(previous.mode)&&swimmingLine(previous.position,position,environment)&&crossed(previous.position,position,target)){state.stage++;state.notice=`真实潜水穿门 ${state.stage}／3。`;}
 }else{
  if(!normalBody||!['walk','fly'].includes(player.mode))return finish();
  if(attackHit(state,player,time)){result.failure=fail(state,time,environment,'靶灵的预警圈落下了，请移出圈外再反击');return finish();}
  const a=player.action;
  if(Array.isArray(context.elementHits)){
   for(const hit of context.elementHits){if(hit.actorId!==player.id||hit.targetId!==target.id||state.consumedCasts.includes(hit.projectileId))continue;state.consumedCasts.push(hit.projectileId);state.consumedCasts=state.consumedCasts.slice(-20);if(hit.element===target.element){state.stage++;state.attack=null;state.nextAttackAt=time+1.5;state.notice=`实体命中 ${state.stage}／3，下一只靶灵已准备。`;break;}state.notice='命中了护盾，请使用目标标出的元素。';}
  }else if(a?.element&&typeof a.id==='string'&&time>=a.effectAt&&time<a.recoverAt&&!state.consumedCasts.includes(a.id)){
   const origin={...position,y:position.y+1.3},direction=normalizeWorldDirection(a.direction??worldLookDirection(player.yaw,player.pitch)),offset=subtract(target.position,origin),distance=direction?dot(offset,direction):-1,miss=direction?worldDistance(add(origin,direction,distance),target.position):Infinity,range=Math.min(22,Number.isFinite(a.range)?a.range:22);
   if(distance>0&&distance<=range&&miss<=target.radius&&time-a.effectAt>=distance/24){const obstruction=traceWorldRay(origin,direction,range,environment);if(!obstruction||obstruction.distance>=distance-target.radius){if(a.element===target.element){state.consumedCasts.push(a.id);state.consumedCasts=state.consumedCasts.slice(-12);state.stage++;state.attack=null;state.nextAttackAt=time+1.5;state.notice=`瞄准命中 ${state.stage}／3，下一只靶灵已准备。`;}else if(state.lastRejectedCast!==a.id){state.lastRejectedCast=a.id;state.notice='命中了护盾，请改用目标标出的元素。';}}}
  }
  if(state.stage<3&&!state.attack&&time>=state.nextAttackAt&&worldDistance(position,target.position)<16)state.attack={id:'spirit-warning-'+state.failures+'-'+time,position:clone(position),radius:1.55,warningAt:time,impactAt:time+1.2,endAt:time+1.45};
 }
 if(state.stage>=3)state.notice='本区挑战完成，请返回向导交回记录。';return finish();
}
