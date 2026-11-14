import {writeFile,mkdir} from 'node:fs/promises';
import {buildParkCastConfig,checkedIndoorCastRoute} from '../src/world-v1/park-cast.js';
import {matchIndoorResidentsG,planIndoorResidentRoutesG} from '../src/world-v1/npc-residents-g.js';

const origin=process.argv[2]??'http://127.0.0.1:8796';
const response=await fetch(new URL('/api/world',origin));
if(!response.ok)throw Error('World API HTTP '+response.status);
const api=await response.json(),world=api.world;
const environment={colliders:api.worldColliders,walkSurfaces:api.walkSurfaces,dayColliders:api.dayColliders,nightColliders:api.nightColliders,dayWalkSurfaces:api.dayWalkSurfaces,nightWalkSurfaces:api.nightWalkSurfaces};
const config=buildParkCastConfig(world,environment),definitions=new Map(world.paradeCast.characters.map(d=>[d.id,d]));
const rooms=new Map(world.indoorGamesG.rooms.map(r=>[r.id,r]));
const rows=(world.indoorResidents??[]).map(binding=>{
 const room=rooms.get(binding.roomId),def=definitions.get(binding.castId),diagnostic=config.diagnostics.find(d=>d.id===binding.castId);
 const checked=room&&def?checkedIndoorCastRoute(def,room,environment):null;
 return{...binding,roomName:room?.name,regionId:room?.regionId,locomotion:def?.locomotion??def?.art?.locomotion??'land',accepted:diagnostic?.residentRoomId===binding.roomId&&!!checked?.route,reason:diagnostic?.residentRoomId===binding.roomId&&checked?.route?null:checked?.reason??diagnostic?.residentRejected??'Missing available room or park-cast definition',shape:checked?.shape?{radius:checked.shape.radius,height:checked.shape.height,footOffset:checked.shape.footOffset}:null,route:checked?.route??null,diagnostic:diagnostic??null};
});
const sourceSha=world.indoorGamesG.art?.sourceSha256??world.indoorGamesG.art?.sourceSha??world.indoorGamesG.sourceSha256??world.indoorGamesG.sourceSha??null;
const assigned=new Set(rows.map(r=>r.roomId)),report={checkedAt:new Date().toISOString(),origin,scope:'Actual current API world; complete authored character envelope and shared day/night terrain/collider solver. Route eligibility only: no browser walking or visual approval claimed.',sourceSha,rooms:rooms.size,bindings:rows.length,uniqueCast:new Set(rows.map(r=>r.castId)).size,accepted:rows.filter(r=>r.accepted).length,rejected:rows.filter(r=>!r.accepted),unassignedRooms:[...rooms.keys()].filter(id=>!assigned.has(id)),rows};
await mkdir('output',{recursive:true});
await writeFile('output/indoor-residents-g-server-audit.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({rooms:report.rooms,bindings:report.bindings,uniqueCast:report.uniqueCast,accepted:report.accepted,rejected:report.rejected.map(r=>({roomId:r.roomId,castId:r.castId,reason:r.reason,shape:r.shape})),unassignedRooms:report.unassignedRooms},null,2));
if(process.argv.includes('--match')){
 const matching=matchIndoorResidentsG(world,environment);
 await writeFile('output/indoor-residents-g-matching.json',JSON.stringify({checkedAt:new Date().toISOString(),origin,sourceSha,scope:report.scope,...matching},null,2));
 console.log(JSON.stringify({proposedBindings:matching.bindings.length,unassigned:matching.unassigned},null,2));
}
if(process.argv.includes('--routes')){
 const planned=planIndoorResidentRoutesG(world,environment);
 await writeFile('output/indoor-residents-g-route-overrides.json',JSON.stringify({checkedAt:new Date().toISOString(),origin,sourceSha,scope:report.scope,...planned},null,2));
 console.log(JSON.stringify({routedBindings:planned.bindings.length,changedCast:planned.bindings.filter(r=>r.castId!==r.requestedCastId).map(r=>({roomId:r.roomId,castId:r.castId,requestedCastId:r.requestedCastId})),unassigned:planned.unassigned},null,2));
}
