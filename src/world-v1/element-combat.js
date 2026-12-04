import{worldLookDirection,normalizeWorldDirection,traceWorldRay,isWorldPoint,worldDistance}from'./game-rules.js';
export const ELEMENT_PROJECTILES=Object.freeze({fire:{speed:24,range:30,radius:.24,damage:22},water:{speed:20,range:26,radius:.22,damage:14},ice:{speed:25,range:30,radius:.18,damage:12},shadow:{speed:19,range:26,radius:.3,damage:18},lightning:{speed:Infinity,range:28,radius:.12,damage:18}});
const add=(a,b,t)=>({x:a.x+b.x*t,y:a.y+b.y*t,z:a.z+b.z*t}),sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z}),dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z,clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export function createElementCombat(time){return{time,projectiles:[],flashes:[],reactions:[],seen:new Map(),statuses:new Map(),serial:0};}
function sphereRay(origin,direction,max,target,radius){const v=sub(origin,target),b=dot(v,direction),c=dot(v,v)-radius*radius;if(c<=0)return 0;const disc=b*b-c;if(disc<0)return null;const d=-b-Math.sqrt(disc);return d>=0&&d<=max?d:null;}
function targetKey(t){return(t.ownerId||'shared')+':'+t.id;}
function allowed(projectile,target){return target.combattable!==false&&isWorldPoint(target.position)&&(!target.ownerId||target.ownerId===projectile.actorId)&&target.playerId!==projectile.actorId&&(target.arenaTeam==null||projectile.team!=null&&String(target.arenaTeam)!==String(projectile.team));}
function collision(p,distance,targets,environment){
 let world=traceWorldRay(p.position,p.direction,distance,environment),best=world?{distance:world.distance,position:world.position,normal:world.normal,worldId:world.id}:null;
 let hitRayOrigin=p.position;
 // The visible orb has volume: edge rays keep it from clipping a wall while
 // its centre narrowly misses. Terrain and authored solids use the same trace.
 for(const axis of['x','y','z'])for(const sign of[-1,1]){const o={...p.position,[axis]:p.position[axis]+p.radius*sign},h=traceWorldRay(o,p.direction,distance,environment);if(h&&(!best||h.distance<best.distance)){hitRayOrigin=o;best={distance:h.distance,position:add(p.position,p.direction,h.distance),normal:h.normal,worldId:h.id};}}
 for(const t of targets){if(!allowed(p,t))continue;const d=sphereRay(p.position,p.direction,distance,t.position,(t.radius||.7)+p.radius);if(d!==null&&(!best||d<best.distance))best={distance:d,position:add(p.position,p.direction,d),normal:sub(p.position,t.position),target:t};}
 // Sample a real contact plane once, only for the winning static collision.
 if(best&&!best.target){
   const surface=traceWorldRay(hitRayOrigin,p.direction,distance,environment,true);
   if(surface){best.contact=surface.contact;best.normal=surface.normal;}
 }
 return best;
}
function reaction(state,type,position,time,extra={}){const r={id:'reaction-'+(++state.serial),type,position:{...position},startAt:time,endAt:time+(type==='steam'?2.4:1.1),...extra};state.reactions.push(r);if(state.reactions.length>32)state.reactions.shift();return r;}
function applyHit(state,p,t,position,time,result,{chain=false}={}){
 const key=targetKey(t),s=state.statuses.get(key)||{wetUntil:0,burningUntil:0,frozenUntil:0,exposedUntil:0,lastReactionAt:-Infinity};let kind=null,multiplier=1;
 if(p.element==='fire'){if(s.wetUntil>time){kind='steam';s.wetUntil=0;s.burningUntil=0;}else if(s.frozenUntil>time){kind='melt';s.frozenUntil=0;}else s.burningUntil=time+6;}
 if(p.element==='water'){if(s.burningUntil>time){kind='steam';s.burningUntil=0;}s.wetUntil=time+6;}
 if(p.element==='ice'&&s.wetUntil>time){kind='freeze';s.frozenUntil=time+6;s.wetUntil=0;}
 if(p.element==='lightning'&&s.wetUntil>time){kind='conduct';multiplier=1.35;}
 if(p.element==='shadow')s.exposedUntil=time+6;else if(s.exposedUntil>time&&p.element!=='water'){kind??='expose';multiplier*=1.25;s.exposedUntil=0;}
 let event=null;if(kind&&time-s.lastReactionAt>.35){s.lastReactionAt=time;event=reaction(state,kind,position,time,{actorId:p.actorId,targetId:t.id});}
 state.statuses.set(key,s);const hit={projectileId:p.id,actionId:p.actionId,actorId:p.actorId,targetId:t.id,targetPlayerId:t.playerId||null,element:p.element,position:{...position},time,at:time,damage:Math.round(ELEMENT_PROJECTILES[p.element].damage*multiplier),reaction:kind,status:{...s}};result.hits.push(hit);
 result.events.push({type:'impact',id:p.id+':'+t.id,actionId:p.actionId,actorId:p.actorId,targetId:t.playerId||t.id,element:p.element,position:{...position},startAt:time,normal:{x:-p.direction.x,y:-p.direction.y,z:-p.direction.z},reaction:event?.type});
 if(kind==='conduct'&&!chain){const candidates=result.targets.filter(o=>o.id!==t.id&&allowed(p,o)&&worldDistance(o.position,t.position)<5&&(state.statuses.get(targetKey(o))?.wetUntil||0)>time).sort((a,b)=>worldDistance(a.position,t.position)-worldDistance(b.position,t.position)).slice(0,2);for(const other of candidates){const direction=normalizeWorldDirection(sub(other.position,t.position)),wall=traceWorldRay(t.position,direction,worldDistance(t.position,other.position),result.environment);if(!wall||wall.distance>=worldDistance(t.position,other.position)-other.radius){applyHit(state,p,other,other.position,time,result,{chain:true});state.flashes.push({id:p.id+':chain:'+other.id,element:'lightning',origin:{...t.position},position:{...other.position},startAt:time,endAt:time+.3});}}}
}
function worldHit(p,hit,time,result){result.events.push({type:'impact',id:p.id+':world',actionId:p.actionId,actorId:p.actorId,element:p.element,position:p.element==='lightning'&&hit.contact?hit.contact:hit.position,contact:hit.contact,startAt:time,normal:hit.normal||{x:0,y:1,z:0}});}
export function advanceElementCombat(state,{time,players=new Map(),targets=[],environment={}}={}){
 const result={hits:[],events:[],targets,environment};if(!Number.isFinite(time)||time<state.time)return{hits:[],events:[]};
 state.flashes=state.flashes.filter(f=>f.endAt>time);state.reactions=state.reactions.filter(r=>r.endAt>time);
 for(const[id,until]of state.seen)if(until<time)state.seen.delete(id);
 for(const[key,s]of state.statuses)if(Math.max(s.wetUntil,s.burningUntil,s.frozenUntil,s.exposedUntil)<time-1)state.statuses.delete(key);
 const map=players instanceof Map?players:new Map(players.map(p=>[p.id,p]));
 for(const p of map.values()){
  const a=p.action;if(!a||typeof a.id!=='string'||!a.id.trim()||a.id.length>256||!Object.hasOwn(ELEMENT_PROJECTILES,a.element)||!Number.isFinite(a.effectAt)||a.cancelled||p.ride||!isWorldPoint(p.position)||state.seen.has(a.id)||time<a.effectAt||time>a.effectAt+.4)continue;const def=ELEMENT_PROJECTILES[a.element];state.seen.set(a.id,time+8);
  const direction=normalizeWorldDirection(a.direction??worldLookDirection(p.aimYaw??p.yaw,p.aimPitch??p.pitch));if(!direction)continue;
  const scale=p.giantUntil>time?3:1,origin={x:p.position.x,y:p.position.y+1.3*scale,z:p.position.z},at=Math.max(a.effectAt,time-.12),projectile={id:a.id+':orb',actionId:a.id,actorId:p.id,team:p.arena?.team==null?null:String(p.arena.team),travelEpoch:p.travelEpoch??0,element:a.element,origin,direction,position:{...origin},startAt:at,updatedAt:at,speed:def.speed,range:def.range,radius:def.radius,travelled:0,endAt:at+(Number.isFinite(def.speed)?def.range/def.speed:.3)};
  if(a.element==='lightning'){const hit=collision(projectile,def.range,targets,environment),tip=hit?.position||add(origin,direction,def.range);state.flashes.push({id:projectile.id,element:'lightning',origin,position:tip,startAt:at,endAt:at+.3,...(hit?.contact?{contact:hit.contact,normal:hit.normal}:{})});if(hit?.target)applyHit(state,projectile,hit.target,tip,at,result);else if(hit)worldHit(projectile,hit,at,result);}
  else if(state.projectiles.length<64)state.projectiles.push(projectile);
 }
 let start=Math.min(time,Math.max(state.time,time-2));while(start<time-1e-8){const end=Math.min(time,start+.05),moves=[];
  for(const p of state.projectiles){const owner=map.get(p.actorId);if(!owner||owner.ride||(owner.travelEpoch??0)!==p.travelEpoch){p.dead=true;continue;}const from=Math.max(p.updatedAt,start,p.startAt),dt=Math.max(0,end-from);if(!dt)continue;const distance=Math.min(p.speed*dt,p.range-p.travelled),hit=collision(p,distance,targets,environment);moves.push({p,from:{...p.position},delta:add({x:0,y:0,z:0},p.direction,distance),distance,hit,limit:hit?hit.distance/Math.max(.0001,distance):1});}
  for(let i=0;i<moves.length;i++)for(let j=i+1;j<moves.length;j++){const a=moves[i],b=moves[j];if(a.p.dead||b.p.dead||a.p.actorId===b.p.actorId||!((a.p.element==='fire'&&b.p.element==='water')||(a.p.element==='water'&&b.p.element==='fire')))continue;const v=sub(a.from,b.from),d=sub(a.delta,b.delta),limit=Math.min(a.limit,b.limit),t=clamp(-dot(v,d)/(dot(d,d)||1),0,limit);if(Math.hypot(...Object.values(add(v,d,t)))<a.p.radius+b.p.radius){a.p.dead=b.p.dead=true;reaction(state,'steam',add(a.from,a.delta,t),start+(end-start)*t,{actorIds:[a.p.actorId,b.p.actorId]});}}
  for(const m of moves){const p=m.p;if(p.dead)continue;const at=start+(end-start)*m.limit;if(m.hit){p.dead=true;if(m.hit.target)applyHit(state,p,m.hit.target,m.hit.position,at,result);else worldHit(p,m.hit,at,result);}else{p.position=add(m.from,m.delta,1);p.travelled+=m.distance;p.updatedAt=end;if(p.travelled>=p.range-.001||end>=p.endAt)p.dead=true;}}
  state.projectiles=state.projectiles.filter(p=>!p.dead);start=end;
 }
 state.time=time;return{hits:result.hits,events:result.events};
}
export function publicElementCombat(state){return{time:state.time,projectiles:state.projectiles.map(p=>({id:p.id,actionId:p.actionId,actorId:p.actorId,element:p.element,origin:{...p.origin},position:{...p.position},direction:{...p.direction},speed:p.speed,startAt:p.startAt,updatedAt:p.updatedAt,endAt:p.endAt,radius:p.radius})),flashes:structuredClone(state.flashes),reactions:structuredClone(state.reactions)};}
