import {checkedIndoorCastRoute,createIndoorCastRouteProbe} from './park-cast.js';
import {getWorldSurface,worldDistance} from './game-rules.js';
import {getWorldEnvironment} from './environment.js';
import {indoorGPoint} from './indoor-games-g.js';

// Offline placement advice only. Never teleports an actor or changes a room.
// Every graph edge uses the shared full-model, day/night physical validator.
export function matchIndoorResidentsG(world,environment={}){
 const reserved=new Set(['noface','nyanko','hagrid']);
 const rooms=world.indoorGamesG?.rooms??[];
 const actors=(world.paradeCast?.characters??[]).filter(d=>!reserved.has(d.id)&&d.assetId&&d.art?.characterRoot&&(d.locomotion??d.art?.locomotion??'land')==='land');
 const previous=new Map((world.indoorResidents??[]).map(r=>[r.roomId,r.castId]));
 const choices=new Map(),checked=new Map();
 for(const room of rooms){
  const options=[];
  for(const actor of actors){
   const result=checkedIndoorCastRoute(actor,room,environment);
   if(!result.route)continue;
   checked.set(room.id+':'+actor.id,result);
   options.push(actor);
  }
  options.sort((a,b)=>(a.id===previous.get(room.id)?-1:0)-(b.id===previous.get(room.id)?-1:0)||((a.regionId??a.region)===room.regionId?-1:0)-((b.regionId??b.region)===room.regionId?-1:0)||a.id.localeCompare(b.id));
  choices.set(room.id,options.map(d=>d.id));
 }
 const owner=new Map(),assignment=new Map();
 function assign(roomId,visited){
  for(const castId of choices.get(roomId)){
   if(visited.has(castId))continue;visited.add(castId);
   const other=owner.get(castId);
   if(other===undefined||assign(other,visited)){owner.set(castId,roomId);assignment.set(roomId,castId);return true;}
  }return false;
 }
 for(const room of [...rooms].sort((a,b)=>choices.get(a.id).length-choices.get(b.id).length||a.id.localeCompare(b.id)))assign(room.id,new Set());
 return{bindings:rooms.filter(r=>assignment.has(r.id)).map(r=>{const castId=assignment.get(r.id),c=checked.get(r.id+':'+castId);return{roomId:r.id,castId,requestedCastId:previous.get(r.id)??r.npcCastId??null,route:c.route,shape:{radius:c.shape.radius,height:c.shape.height,footOffset:c.shape.footOffset}};}),unassigned:rooms.filter(r=>!assignment.has(r.id)).map(r=>({roomId:r.id,regionId:r.regionId,roomName:r.name,compatibleCastIds:choices.get(r.id),reason:choices.get(r.id).length?'No unique remaining compatible terrestrial actor':'No available terrestrial actor fits the authored work route in both phases'})),compatibility:rooms.map(r=>({roomId:r.id,compatibleCastIds:choices.get(r.id)}))};
}

function routeFor(def,room,environment){
 const probe=createIndoorCastRouteProbe(def,environment),day=getWorldEnvironment(environment,'day'),night=getWorldEnvironment(environment,'night'),authored=(room.npcWorkSockets??[]).map(s=>s.position);
 const endpointChecks=authored.map(p=>probe.at(p)),lineChecks=authored.slice(1).map((p,i)=>probe.line(authored[i],p));
 const margin=Math.max(.25,probe.shape.radius),c=Math.cos(room.yawNative??0),s=Math.sin(room.yawNative??0);
 function local(p){const dx=p.x-room.room.x,dn=room.room.z-p.z;return{x:dx*c+dn*s,n:-dx*s+dn*c};}
 function project(p){
  const q=local(p);if(Math.abs(q.x)>room.width/2-margin||Math.abs(q.n)>room.depth/2-margin)return null;
  const d=getWorldSurface(p,day),n=getWorldSurface(p,night);if(!d||!n||Math.abs(d.height-n.height)>.04||Math.abs(d.height-room.room.y)>.65)return null;
  const foot={...p,y:d.height};return probe.at(foot)?foot:null;
 }
 const projected=authored.map(project);
 if(projected.length>=2&&projected.every(Boolean)&&projected.slice(1).every((p,i)=>probe.line(projected[i],p))&&worldDistance(projected[0],projected.at(-1))>=1.5)return{route:projected,shape:probe.shape,endpointChecks,lineChecks,change:'Ground-projected original work sockets'};
 // Full-model footprint nodes, not point-agent paths; each edge is swept by
 // the same authoritative terrain solver in both phases. .35m is offline.
 const step=.35,nodes=new Map();
 for(let ix=Math.ceil((-room.width/2+margin)/step);ix<=Math.floor((room.width/2-margin)/step);ix++)for(let iz=Math.ceil((-room.depth/2+margin)/step);iz<=Math.floor((room.depth/2-margin)/step);iz++){
  const p=project(indoorGPoint(room,ix*step,iz*step));if(p)nodes.set(ix+','+iz,{ix,iz,p});
 }
 if(nodes.size<2)return{route:null,endpointChecks,lineChecks,reason:'No two full-model indoor floor positions'};
 const list=[...nodes.values()],near=p=>list.reduce((best,v)=>!best||worldDistance(v.p,p)<worldDistance(best.p,p)?v:best,null),start=near(projected[0]??authored[0]??room.console);
 const desired=projected.at(-1)??authored.at(-1)??room.console;
 const goal=near(desired),queue=[start],parents=new Map([[start.ix+','+start.iz,null]]),reached=[];
 for(let i=0;i<queue.length;i++){
  const node=queue[i];reached.push(node);
  for(const [dx,dz]of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
   const k=(node.ix+dx)+','+(node.iz+dz),next=nodes.get(k);
   if(!next||parents.has(k)||!probe.line(node.p,next.p))continue;
   parents.set(k,node);queue.push(next);
  }
 }
 let end=reached.find(v=>v===goal&&worldDistance(v.p,start.p)>=1.5);
 if(!end)end=reached.filter(v=>worldDistance(v.p,start.p)>=1.5).sort((a,b)=>worldDistance(a.p,desired)-worldDistance(b.p,desired))[0];
 if(!end)return{route:null,endpointChecks,lineChecks,reason:'No connected full-model indoor patrol spans 1.5m'};
 const path=[];for(let p=end;p;p=parents.get(p.ix+','+p.iz))path.unshift(p.p);
 const route=[path[0]];for(let i=0;i<path.length-1;){let next=i+1;for(let j=path.length-1;j>i+1;j--)if(probe.line(path[i],path[j])){next=j;break;}route.push(path[next]);i=next;}
 const verified=checkedIndoorCastRoute(def,{...room,npcPatrolRoute:route},environment);
 if(!verified.route)return{route:null,endpointChecks,lineChecks,reason:'Final shared-validator recheck rejected the proposed patrol'};
 return{route,shape:probe.shape,endpointChecks,lineChecks,change:'Full-model indoor grid route around furniture; grounded safe work sockets'};
}

export function planIndoorResidentRoutesG(world,environment={}){
 const reserved=new Set(['noface','nyanko','hagrid']),rooms=world.indoorGamesG?.rooms??[],actors=(world.paradeCast?.characters??[]).filter(d=>!reserved.has(d.id)&&d.assetId&&d.art?.characterRoot&&(d.locomotion??d.art?.locomotion??'land')==='land');
 const previous=new Map((world.indoorResidents??[]).map(r=>[r.roomId,r])),byId=new Map(actors.map(d=>[d.id,d])),assigned=new Map(),diagnoses=new Map(),unassigned=[],used=new Set();
 const accept=(room,actor,requestedCastId,result)=>{assigned.set(room.id,{roomId:room.id,castId:actor.id,requestedCastId,route:result.route,change:result.change,shape:{radius:result.shape.radius,height:result.shape.height,footOffset:result.shape.footOffset},originalEndpointChecks:result.endpointChecks,originalLineChecks:result.lineChecks});used.add(actor.id);};
 // Reserve every still-valid original resident before choosing replacements.
 // Otherwise the first changed room can steal an actor from a later valid
 // room and cause an unnecessary chain of identity changes across the park.
 for(const room of rooms){
  const old=previous.get(room.id),requestedCastId=old?.castId??room.npcCastId,actor=byId.get(requestedCastId);if(!actor||used.has(actor.id))continue;
  const retained=old?.route&&checkedIndoorCastRoute(actor,{...room,npcPatrolRoute:old.route},environment);
  const result=retained?.route?{route:old.route.map(p=>({...p})),shape:retained.shape,change:'Retained original full-model day/night checked patrol'}:routeFor(actor,room,environment);
  diagnoses.set(room.id,result);if(result.route)accept(room,actor,requestedCastId,result);
 }
 for(const room of rooms){
  if(assigned.has(room.id))continue;
  const requestedCastId=previous.get(room.id)?.castId??room.npcCastId,candidates=[...actors.filter(d=>(d.regionId??d.region)===room.regionId),...actors];
  for(const actor of candidates){
   if(used.has(actor.id))continue;const result=routeFor(actor,room,environment);
   if(result.route){accept(room,actor,requestedCastId,result);break;}
  }
  if(!assigned.has(room.id)){const diagnosis=diagnoses.get(room.id);unassigned.push({roomId:room.id,requestedCastId,reason:diagnosis?.reason??'No unreserved land actor has a checked indoor route',originalEndpointChecks:diagnosis?.endpointChecks,originalLineChecks:diagnosis?.lineChecks});}
 }
 return{bindings:rooms.filter(r=>assigned.has(r.id)).map(r=>assigned.get(r.id)),unassigned};
}
