import{getWorldSurface,getWorldCollidersInBounds,resolveWorldStep,worldDistance,createWorldAction,isWorldPoint}from'./game-rules.js';
import{getParadePose}from'./parade-rules.js';
import{WORLD_V1_DATA as TERRAIN,getWaterVolume,isInDryCityAir}from'./terrain-rules.js';
import{getWorldEnvironment}from'./environment.js';
import{getCastPersonalityF}from'./cast-personality-f.js';
const existing=new Set(['noface','nyanko','hagrid']);
const pt=p=>Array.isArray(p)?{x:p[0],y:p[1],z:p[2]}:{...p};
const hash=s=>[...s].reduce((n,c)=>(Math.imul(n,31)+c.charCodeAt(0))>>>0,1);
const fallback={common:['turnip-head','jack-skellington','totoro'],sky:['haku','kiki','turnip-head','totoro-small'],ocean:['haku','oshira','noface'],underground:['calcifer','kamaji','oogie-boogie'],forest:['totoro','nyanko','jiji','kodama','boh'],academy:['hagrid','dumbledore','harry','kiki'],ancient:['yubaba','oshira','halloween-mayor','noface'],anime:['noface','jack-skellington','kodama']};
const unsuitableService=new Set([...existing,'catbus','jiji','coraline-cat','dante','yakul','forest-spirit','calcifer']);
function serviceFit(d){
 if(!d.assetId||!d.art?.characterRoot||unsuitableService.has(d.id)||(d.locomotion??d.art?.locomotion??'land')!=='land')return false;
 const shape=castShape(d);return shape.radius<=1.1&&shape.height-.08>=.9&&shape.height-.08<2.6;
}

export function serviceCastBindings(npcs,characters=[]){
 // A service counter is an upright terrestrial costume role. A swimming
 // spirit or flying dragon retains its guest identity and native route.
 const ready=characters.filter(serviceFit),bindings={};if(!ready.length)return bindings;
 for(const n of npcs){if(n.visibleNPC===false||n.role==='named-character')continue;const roles=n.role==='wardrobe-host'?['sally','sophie']:n.role==='park-guide'?['halloween-mayor','jack-skellington']:n.role==='fishing'?['miguel','hector']:n.role==='guide'?['turnip-head','halloween-mayor']:n.role==='ride-ticket'?({ferris:['halloween-mayor','sally'],carousel:['turnip-head','sally'],coaster:['jack-skellington','kitaro'],pirate:['miguel','hector']})[n.rideId]:null,regional=ready.filter(d=>(d.regionId||d.region)===n.regionId),preferred=(roles||fallback[n.regionId]||[]).map(id=>ready.find(d=>d.id===id)).filter(Boolean),pool=preferred.length?preferred:regional.length?regional:ready;
  bindings[n.id]=pool[hash(n.id)%pool.length].id;
 }return bindings;
}
const mixPoint=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});
const routeLength=route=>route.slice(1).reduce((n,p,i)=>n+worldDistance(route[i],p),0);
// Native X,N,H maps to game X,H,-N. Long dragons, backpacks and parasols
// occupy depth too. The authored radius alone measures only native X.
function castShape(def){
 const b=def.boundsNative??def.art?.boundsNative,valid=Array.isArray(b?.min)&&Array.isArray(b?.max)&&b.min.length===3&&b.max.length===3&&[...b.min,...b.max].every(Number.isFinite),height=Math.max(.05,def.height??(valid?b.max[2]-b.min[2]:1.8),valid?b.max[2]-b.min[2]:0),radius=Math.max(.05,def.radius??.35,valid?Math.hypot(Math.max(Math.abs(b.min[0]),Math.abs(b.max[0])),Math.max(Math.abs(b.min[1]),Math.abs(b.max[1]))):0)+.06;
 const probes=[{x:0,z:0}],count=Math.max(8,Math.ceil(radius*6));for(let i=0;i<count;i++){const a=i/count*Math.PI*2;probes.push({x:Math.cos(a)*radius,z:Math.sin(a)*radius});}
 // The shared terrain solver's radius contract ends at 3m. Larger actors
 // retain their full authored envelope; overlapping 0.75m terrain probes
 // cover its interior, while the authored AABB check uses the full radius.
 if(radius>3)for(let x=-radius;x<=radius;x+=1)for(let z=-radius;z<=radius;z+=1)if(x*x+z*z<radius*radius)probes.push({x,z});
 return{height:height+.08,radius,footOffset:valid?b.min[2]:0,probes};
}
function castSolid(foot,shape,environment){
 const r=shape.radius,h=shape.height;
 for(const c of getWorldCollidersInBounds(environment.colliders??[],{minX:foot.x-r,maxX:foot.x+r,minY:foot.y,maxY:foot.y+h,minZ:foot.z-r,maxZ:foot.z+r})){const b=c.gameBounds??c;if(foot.y+h<=b.minY+.01||foot.y>=b.maxY-.025)continue;const x=Math.max(b.minX-foot.x,0,foot.x-b.maxX),z=Math.max(b.minZ-foot.z,0,foot.z-b.maxZ);if(x*x+z*z<r*r)return c.id??'solid';}return null;
}
function routeValidator(shape,mode,environments){
 const foot=p=>({...p,y:p.y+shape.footOffset});
 function solver(p){
  const f=foot(p);if(mode!=='water')return{position:f,mode:mode==='air'?'fly':'walk',bodyHeight:shape.height};
  const water=getWaterVolume(f);if(!water)return null;
  // Player swimming fixes its body at 1.25m depth. A conservative dive
  // envelope below the NPC checks the entire half-immersed body without
  // moving the visual root to that unrelated player swimming depth.
  const y=Math.min(f.y,water.surface-1.85);if(water.depth<2.25||y<water.bottom+.36)return null;
  return{position:{...f,y},mode:'dive',bodyHeight:shape.height+f.y-y};
 }
 function at(p){
  if(!isWorldPoint(p))return false;const f=foot(p),v=solver(p);if(!v||f.y+shape.height>TERRAIN.flight.max)return false;
  for(const e of environments){
   if(castSolid(f,shape,e))return false;
   const s=resolveWorldStep(v.position,v.position,{...e,mode:v.mode,radius:shape.radius<=3?shape.radius:0,bodyHeight:v.bodyHeight});if(s.blocked||s.mode!==v.mode||worldDistance(s.position,v.position)>.04)return false;
   for(const q of mode==='land'&&shape.radius<=3?[]:shape.probes){const a={x:f.x+q.x,y:f.y,z:f.z+q.z};
    if(mode==='water'){const water=getWaterVolume(a);if(!water||water.bottom+.15>a.y||Math.abs(water.surface-(f.y+(shape.height-.08)*.55))>.08||[0,.5,1].some(t=>isInDryCityAir({...a,y:a.y+shape.height*t})))return false;}
    if(mode==='air'||shape.radius>3){const probe={...v.position,x:a.x,z:a.z},r=resolveWorldStep(probe,probe,{...e,mode:v.mode,radius:shape.radius>3?.75:0,bodyHeight:v.bodyHeight});if(r.blocked||r.mode!==v.mode)return false;}
   }
  }return true;
 }
 function line(a,b){
  const n=Math.max(1,Math.ceil(worldDistance(a,b)/(mode==='water'?.6:2)));let previous=a;
  for(let i=1;i<=n;i++){const p=mixPoint(a,b,i/n);if(i<n&&!at(p))return false;const x=solver(previous),y=solver(p);if(!x||!y)return false;
   for(const e of environments){const step=resolveWorldStep(x.position,y.position,{...e,mode:y.mode,radius:shape.radius<=3?shape.radius:0,bodyHeight:Math.max(x.bodyHeight,y.bodyHeight)});if(step.blocked||step.mode!==y.mode||worldDistance(step.position,y.position)>.04)return false;}
   previous=p;
  }return true;
 }return{at,line};
}
export function createIndoorCastRouteProbe(def,environment={}){
 const shape=castShape(def),check=routeValidator(shape,'land',[getWorldEnvironment(environment,'day'),getWorldEnvironment(environment,'night')]),root=p=>({...p,y:p.y-shape.footOffset});
 return{shape,root,at:foot=>check.at(root(foot)),line:(a,b)=>check.line(root(a),root(b))};
}
export function checkedIndoorCastRoute(def,room,environment={}){
 if((def.locomotion??def.art?.locomotion??'land')!=='land')return{route:null,reason:'Not a terrestrial indoor actor'};
 const probe=createIndoorCastRouteProbe(def,environment),feet=room.npcPatrolRoute??(room.npcWorkSockets??[]).map(s=>s.position),points=feet.map(probe.root);
 return points.length>=2&&feet.every(probe.at)&&feet.slice(1).every((p,i)=>probe.line(feet[i],p))?{route:points,shape:probe.shape}:{route:null,shape:probe.shape,reason:'Complete model envelope does not fit both phase routes'};
}
function longestRoute(points,check){
 let best=[],part=[];for(const p of points){if(!p||!check.at(p)){if(routeLength(part)>routeLength(best)||!best.length)best=part;part=[];continue;}if(part.length&&!check.line(part.at(-1),p)){if(routeLength(part)>routeLength(best))best=part;part=[];}part.push(p);}return routeLength(part)>routeLength(best)||!best.length?part:best;
}
const regionalWaters={ocean:['bay'],common:['moon'],forest:['forest-pond','wetland'],academy:['college'],ancient:['ancient-loop','moon-ancient'],underground:['cave-pool'],sky:['sky-garden'],anime:['north-canal']};
function waterRoute(region,shape,id,check){
 let best=[],waterId=null,closedRoute=false;
 const root=(x,z,surface)=>({x,y:surface-shape.footOffset-(shape.height-.08)*.55,z});
 for(const wanted of regionalWaters[region]??[]){
  const w=TERRAIN.waters.find(w=>w.id===wanted),channel=TERRAIN.channels.find(w=>w.id===wanted),paths=[];
  if(w)for(const offset of[[0,0],[.22,0],[-.22,0],[0,.25],[0,-.25]])for(const r of[Math.max(5,shape.radius*2+2),3]){const phase=hash(id)/0xffffffff*Math.PI*2;paths.push(Array.from({length:13},(_,i)=>{const a=phase+i/12*Math.PI*2;return root(w.center.x+offset[0]*w.radii.x+Math.cos(a)*r,w.center.z+offset[1]*w.radii.z+Math.sin(a)*r,w.surface);}));}
  if(channel)paths.push(channel.points.map(p=>root(p.x,p.z,p.y)));
  for(const path of paths){const candidate=longestRoute(path,check),length=routeLength(candidate);if(length>routeLength(best)||!best.length&&candidate.length){best=candidate;waterId=wanted;closedRoute=candidate.length===path.length&&worldDistance(path[0],path.at(-1))<.01;}if(length>20)return{route:best,waterId,closedRoute};}
 }return{route:best,waterId,closedRoute};
}
// Once per world load; both daytime and nighttime physics must permit a route.
export function buildParkCastConfig(world,environment={}){
 const definitions=world.paradeCast?.characters||[],characters=[],diagnostics=[],environments=[getWorldEnvironment(environment,'day'),getWorldEnvironment(environment,'night')];
 for(const def of definitions){if(existing.has(def.id)||!def.assetId||!def.art?.characterRoot)continue;
  const region=def.regionId||def.region,mode=def.locomotion==='water'?'water':def.locomotion==='air'?'air':'land',shape=castShape(def),check=routeValidator(shape,mode,environments),raw=world['street-'+region]?.authoredPaths?.[0]?.gamePoints??[],r=world.regions?.find(r=>r.id===region),home=pt(r?.markers?.find(m=>m.id==='region-host')?.game??r?.gameOrigin??raw[0]??[]);let route=[],closedRoute=false,waterId=null;
  const project=(p,elevation=0)=>{const ground=getWorldSurface(p,environments[0]);return ground?{...p,y:ground.height+elevation-shape.footOffset}:null;};
  if(mode==='water')({route,waterId,closedRoute}=waterRoute(region,shape,def.id,check));
  else{
   const base=def.id==='haku'?18:def.id==='buckbeak'?7:3,levels=mode==='air'?[base,base+4,base+9]:[0];
   for(const level of levels){const candidate=longestRoute(raw.map(p=>project(pt(p),level)),check);if(routeLength(candidate)>routeLength(route)||!route.length)route=candidate;if(routeLength(route)>10)break;}
   if(routeLength(route)<3&&isWorldPoint(home))for(const distance of[0,4,8,14,22]){let found=false;for(let i=0;i<(distance?12:1);i++){const a=i/12*Math.PI*2,p=project({...home,x:home.x+Math.cos(a)*distance,z:home.z+Math.sin(a)*distance},mode==='air'?levels[0]:0);if(!p||!check.at(p))continue;const candidates=[p];for(const delta of[[6,0],[-6,0],[0,6],[0,-6]]){const end=project({...p,x:p.x+delta[0],z:p.z+delta[1]},mode==='air'?levels[0]:0);if(end&&check.at(end)&&check.line(p,end)){candidates.push(end);break;}}if(routeLength(candidates)>routeLength(route)||!route.length)route=candidates;if(routeLength(route)>3){found=true;break;}}if(found)break;}
  }
  const paradeRouteGood=routeLength(route)>=10,resident=world.indoorResidents?.find(r=>r.castId===def.id),room=resident&&world.indoorGamesG?.rooms.find(r=>r.id===resident.roomId);let residentRoomId=null,residentRejected=null;
  if(room&&mode==='land'){
   const checked=checkedIndoorCastRoute(def,resident.route?{...room,npcPatrolRoute:resident.route}:room,environment);
   if(checked.route){route=checked.route;closedRoute=false;residentRoomId=room.id;}
   else residentRejected='Full character envelope does not fit the checked resident route; retained outdoor route.';
  }
  const status=!route.length?'unavailable':routeLength(route)<.1?'stationary':routeLength(route)<10?'short-patrol':'patrol';diagnostics.push({id:def.id,mode,status,points:route.length,length:routeLength(route),radius:shape.radius,bodyHeight:shape.height,waterId,residentRoomId,residentRejected,reason:status==='unavailable'?'No placement fits the complete model in both world phases.':status==='stationary'?'Only a checked standing/hover position fits; long route rejected.':status==='short-patrol'?'Only a short checked patrol fits near the assigned zone.':null});
  if(route.length)characters.push({...def,regionId:room&&residentRoomId?room.regionId:region,route,closedRoute,waterId,residentRoomId,residentFunction:residentRoomId?room.roomFunction:null,routeStatus:status,collisionRadius:shape.radius,bodyHeight:shape.height,footOffset:shape.footOffset,paradePlacement:mode!=='land'||shape.radius>1.1||shape.height>3.2||!paradeRouteGood?'regional-safe-route':'mainstreet',speed:status==='stationary'?0:def.id==='nurikabe'?.12:.65+(hash(def.id)%4)*.12});
 }return{characters,diagnostics};
}
export function createParkCast(config,time){return{time,origin:time,characters:config.characters,states:new Map(config.characters.map(d=>[d.id,{id:d.id,phase:d.speed?'walk':'idle',phaseAt:time,waitUntil:0,...sample(d,time,time),routeTime:0,clip:d.speed?'walk':'idle',clipAt:time}]))};}
function sample(d,time,origin){const route=d.route,total=routeLength(route);if(!total)return{position:{...route[0]},yaw:0};let t=((time-origin)*d.speed+(hash(d.id)%100)/100*total)%(total*(d.closedRoute?1:2)),reverse=!d.closedRoute&&t>total;if(reverse)t=total*2-t;
 for(let i=1;i<route.length;i++){const a=route[i-1],b=route[i],length=worldDistance(a,b);if(t<=length){const u=t/Math.max(length,.001);return{position:{x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,z:a.z+(b.z-a.z)*u},yaw:Math.atan2((reverse?b.x-a.x:a.x-b.x),(reverse?b.z-a.z:a.z-b.z))};}t-=length;}return{position:{...route.at(-1)},yaw:0};}
export function advanceParkCast(state,{time,players=new Map(),parade=null}={}){
 if(!Number.isFinite(time)||time<state.time)return;const dt=Math.min(.15,time-state.time);state.time=time;
 for(const d of state.characters){const s=state.states.get(d.id),index=parade?.castIds?.indexOf(d.id)??-1,pose=index>=0?getParadePose(parade,index,time):null;if(pose){if(d.paradePlacement==='regional-safe-route'){s.routeTime+=dt;const local=sample(d,state.origin+s.routeTime,state.origin);s.position=local.position;s.yaw=local.yaw;}else{s.position={...pose.position,y:pose.groundHeight-(d.footOffset??0)};s.yaw=pose.yaw;}s.opacity=pose.opacity*(d.opacity??1);if(s.clip==='greet'&&time<s.waitUntil){s.phase='greet';continue;}const clip=pose.finale?(pose.settling&&d.speed?'walk':'greet'):'parade';if(s.phase!=='parade'||s.clip!==clip){s.phase='parade';s.clip=clip;s.phaseAt=s.clipAt=clip==='parade'?parade.startAt:time;}continue;}if(s.phase==='parade'){s.position=sample(d,state.origin+s.routeTime,state.origin).position;s.phase=s.clip='idle';s.phaseAt=s.clipAt=time;s.waitUntil=time+1.2;s.returnAt=time;}s.opacity=(s.returnAt?Math.min(1,(time-s.returnAt)/1.2):1)*(d.opacity??1);const near=[...players.values()].filter(p=>!p.ride&&worldDistance(p.position,s.position)<3.5).sort((a,b)=>worldDistance(a.position,s.position)-worldDistance(b.position,s.position))[0];
  if(time<s.waitUntil){if(near)s.yaw=Math.atan2(s.position.x-near.position.x,s.position.z-near.position.z);continue;}
  if(s.phase==='greet'&&near){s.phase='idle';s.clip='idle';s.phaseAt=s.clipAt=time;s.waitUntil=time+2.2;continue;}
  if(near&&time-(s.lastGreetAt??-Infinity)>8){s.phase='greet';s.clip='greet';s.phaseAt=s.clipAt=s.lastGreetAt=time;s.waitUntil=time+1.4;continue;}
  s.routeTime+=dt;const p=sample(d,state.origin+s.routeTime,state.origin);s.position=p.position;s.yaw=p.yaw;const phase=d.speed?'walk':'idle';if(s.phase!==phase){s.phase=s.clip=phase;s.phaseAt=s.clipAt=time;}
 }
}
export function publicParkCast(state){return[...state.states.values()].map(s=>({id:s.id,position:{...s.position},yaw:s.yaw,phase:s.phase,phaseAt:s.phaseAt,clip:s.clip,clipAt:s.clipAt,opacity:s.opacity??1}));}
export function interactParkCast(state,id,p,time){
 if(typeof id!=='string'||!id.startsWith('guest:'))return{handled:false};const key=id.slice(6),s=state.states.get(key),d=state.characters.find(d=>d.id===key);if(!s||!d)return{handled:true,error:'这位嘉宾正在换场，请稍后再来。'};if(!isWorldPoint(p?.position)||worldDistance(p.position,s.position)>3.2)return{handled:true,error:'请先走近嘉宾。'};
 if(p.ride||p.action&&time<p.action.endAt)return{handled:true,error:'请完成当前动作再打招呼。'};s.phase='greet';s.clip='greet';s.phaseAt=s.clipAt=time;s.waitUntil=time+2.3;s.lastGreetAt=time;s.yaw=Math.atan2(s.position.x-p.position.x,s.position.z-p.position.z);p.action=createWorldAction('guest-greet',time,{windup:.35,active:.65,recovery:.3},{id:p.id+':greet:'+key+':'+time,actorId:p.id,npcId:id,origin:{...p.position}});
 p.guestGreetings??=[];if(!p.guestGreetings.includes(key))p.guestGreetings.push(key);
 const response=d.paradePlacement==='regional-safe-route'?(d.locomotion==='water'?'可以在水边合照；巡游时会在这片水域呼应表演。':d.locomotion==='air'?'巡游时会在本区空中呼应表演，也可以在附近合照。':'可以在身边合照；巡游时会在本区宽阔路线呼应表演。'):'可以走到身边合照，巡游开场时再一起同行。';
 const personality=getCastPersonalityF(key),line=(personality?(personality.mode==='gesture'?d.name+'：'+personality.response:d.name+'说：'+personality.response)+' '+personality.parkTip:d.name+'回应了你的招呼。'+response)+(d.residentFunction?' 这里可以'+d.residentFunction+'。走到实物工作台旁按 E 参加。':'');
 return{handled:true,event:{type:'action',playerId:p.id,action:p.action},notice:line};
}
