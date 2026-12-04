import * as THREE from'three';
import{loadNamedNPCArt}from'./named-npc-art.js';
import{serviceCastBindings}from'./park-cast.js';
import{getCastPersonalityF}from'./cast-personality-f.js';
export async function loadParkCastView({stage,world,npcs=[]}={}){
 const serviceOnly=!!world.parkServiceCast;
 const definitions=(world.parkServiceCast?.characters??world.paradeCast?.characters??[]).map(d=>({...d,art:{...d.art,conservativeCulling:true}}));if(!definitions.length)return null;
 const byId=new Map(definitions.map(d=>[d.id,d]));
 const bindings=serviceOnly?Object.fromEntries(npcs.filter(n=>byId.has(n.serviceCastId)).map(n=>[n.id,n.serviceCastId])):serviceCastBindings(npcs,definitions);
 const factories=new Map(),pending=new Map(),guests=new Map(),services=new Set();let disposed=false,visible=0,posed=0,interactions=[],labels=[];
 const point=p=>new THREE.Vector3(p.x,p.y,p.z),angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
 async function ensure(id){const d=byId.get(id);if(!d)return null;if(factories.has(d.assetId))return factories.get(d.assetId);if(pending.has(d.assetId))return pending.get(d.assetId);const task=loadNamedNPCArt({stage,world:{namedNPCs:{characters:definitions.filter(c=>c.assetId===d.assetId)}}}).then(f=>{factories.set(d.assetId,f);return f;}).finally(()=>pending.delete(d.assetId));pending.set(d.assetId,task);return task;}
 async function loadServices(list){await Promise.all([...new Set(list.map(n=>bindings[n.id]).filter(Boolean))].map(ensure));}
 function createServiceActor(n){const characterId=bindings[n.id],d=byId.get(characterId),f=d&&factories.get(d.assetId);if(!f)return null;const actor=f.createActor({id:n.id,characterId}),baseUpdate=actor.update;let phase='idle',phaseAt=0,wasNear=false,yaw=n.yaw??Math.PI;
  const position=n.displayPosition??n.position;
  actor.group.position.set(position.x,position.y,position.z);actor.group.rotation.y=yaw;actor.castName=d.name+'装扮';actor.castHeight=d.height;
  actor.update=(dt,{time,wave=false,conversing=false,playerPosition}={})=>{const near=wave||conversing;if(near&&!wasNear){phase='greet';phaseAt=time;}if(phase==='greet'&&time-phaseAt>1.5){phase='idle';phaseAt=time;}if(playerPosition&&near)yaw+=angle(yaw,Math.atan2(actor.group.position.x-playerPosition.x,actor.group.position.z-playerPosition.z))*(1-Math.exp(-dt*8));wasNear=near;baseUpdate(dt,{time,state:{position:{x:actor.group.position.x,y:actor.group.position.y,z:actor.group.position.z},yaw,clip:phase,clipAt:phaseAt,phase,opacity:d.opacity??1}});};services.add(actor);return actor;
 }
 function update(dt,time,{player,states=[],parade,region,night=false}={}){
  if(disposed||!player)return;visible=posed=0;interactions=[];labels=[];
  const view=stage.camera.position;
  // Placement belongs to the authoritative cast, including aquatic and large
  // performers. Reconstructing a generic land parade here bypassed its route
  // checks and put swimming characters back onto the street.
  for(const s of states){const d=byId.get(s.id);if(!d)continue;const state=s,foot=s.position;
   let item=guests.get(s.id);if(view.distanceToSquared(point(foot))>125**2||state.opacity===0){if(item)item.actor.group.visible=false;continue;}
   if(!item){const f=factories.get(d.assetId);if(!f){ensure(d.id).catch(e=>console.error('Cast load failed',e));continue;}const actor=f.createActor({id:'guest:'+s.id,characterId:s.id});stage.scene.add(actor.group);item={actor,display:point(foot),yaw:state.yaw,lastPoseAt:time,phase:state.phase};guests.set(s.id,item);}
   item.display.lerp(point(foot),item.display.distanceTo(point(foot))>20?1:1-Math.exp(-dt*13));item.yaw+=angle(item.yaw,state.yaw)*(1-Math.exp(-dt*10));item.actor.group.visible=true;visible++;
   const near=stage.camera.position.distanceToSquared(item.display)<60**2;if(near||time-item.lastPoseAt>.15){item.actor.update(dt,{time,state:{...state,position:{x:item.display.x,y:item.display.y,z:item.display.z},yaw:item.yaw,opacity:state.opacity??1}});item.lastPoseAt=time;posed++;}
   if(worldDistance2(player.position,foot)<24**2){const personality=getCastPersonalityF(s.id),greeting=state.phase==='greet'&&time-state.phaseAt<3.2;labels.push({id:s.id,position:{x:item.display.x,y:item.display.y+(d.height||1.8)+.25,z:item.display.z},text:d.name+(greeting&&personality?' · '+personality.response:'')});}
   if(worldDistance2(player.position,foot)<3.2**2)interactions.push({id:'guest:'+s.id,name:d.name,position:foot,interactionRadius:3.2,prompt:'向'+d.name+'打招呼 · 可并肩合照'});
  }
 }
 const worldDistance2=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2;
 return{bindings,loadServices,createServiceActor,update,getInteractions:()=>interactions,getLabels:()=>labels,getGuest:id=>guests.get(id.replace('guest:',''))?.actor,stats:()=>({uniqueReadyModels:definitions.filter(d=>factories.has(d.assetId)).length,definedModels:definitions.length,requestedTotal:serviceOnly?npcs.filter(n=>n.serviceCastId).length:world.paradeCast?.requestedTotal||100,loadedLibraries:factories.size,visibleGuests:visible,posedGuests:posed,serviceInstances:services.size}),dispose(){if(disposed)return;disposed=true;for(const f of factories.values())f.dispose();factories.clear();guests.clear();services.clear();}};
}
