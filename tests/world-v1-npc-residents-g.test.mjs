import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {readWorldCatalog} from './world-v1-api-fixture.mjs';
import {planIndoorResidentRoutesG} from '../src/world-v1/npc-residents-g.js';
import {buildParkCastConfig,checkedIndoorCastRoute} from '../src/world-v1/park-cast.js';
import {worldDistance} from '../src/world-v1/game-rules.js';

test('actual current world: fifty-four unique indoor actors receive full-envelope grounded routes; changed geometry requires proven safe replacements',async t=>{
 const app=await createWorldV1Server({port:0,host:'127.0.0.1'});t.after(()=>app.close());
 const api=await readWorldCatalog(app.port),world=api.world;
 const environment={colliders:api.worldColliders,walkSurfaces:api.walkSurfaces,dayColliders:api.dayColliders,nightColliders:api.nightColliders,dayWalkSurfaces:api.dayWalkSurfaces,nightWalkSurfaces:api.nightWalkSurfaces};
 const result=planIndoorResidentRoutesG(world,environment);
 assert.equal(world.indoorGamesG.rooms.length,54);assert.equal(result.bindings.length,54);assert.deepEqual(result.unassigned,[]);assert.equal(new Set(result.bindings.map(b=>b.castId)).size,54);
 const replacements=[];
 for(const binding of result.bindings){
  const previous=world.indoorResidents.find(r=>r.roomId===binding.roomId);
  assert.equal(binding.requestedCastId,previous?.castId??world.indoorGamesG.rooms.find(r=>r.id===binding.roomId).npcCastId);assert.equal(['noface','nyanko','hagrid'].includes(binding.castId),false);
  const room=world.indoorGamesG.rooms.find(r=>r.id===binding.roomId),def=world.paradeCast.characters.find(d=>d.id===binding.castId);
  assert.ok(def?.assetId&&def.art?.characterRoot,binding.castId+' actual authored character');assert.equal(def.locomotion??def.art?.locomotion??'land','land');
  if(binding.castId!==binding.requestedCastId){
   const requested=world.paradeCast.characters.find(d=>d.id===binding.requestedCastId),original=checkedIndoorCastRoute(requested,previous?.route?{...room,npcPatrolRoute:previous.route}:room,environment);
   assert.equal(original.route,null,binding.roomId+' must retain its requested actor while the original full-model route remains valid');
   replacements.push({roomId:binding.roomId,requestedCastId:binding.requestedCastId,castId:binding.castId,reason:original.reason});
  }
  assert.equal(binding.castId,binding.requestedCastId,binding.roomId+' current authored resident should still fit after the short-wide capsule fix');
  assert.ok(binding.route.length>=2);assert.ok(worldDistance(binding.route[0],binding.route.at(-1))>=1.5);
  assert.ok(checkedIndoorCastRoute(def,{...room,npcPatrolRoute:binding.route},environment).route,binding.roomId+' complete model route');
 }
 const integrated=buildParkCastConfig({...world,indoorResidents:result.bindings},environment);
 assert.deepEqual(integrated.characters.map(d=>d.id).sort(),world.paradeCast.characters.filter(d=>!['noface','nyanko','hagrid'].includes(d.id)).map(d=>d.id).sort(),'Indoor reassignment must not silently remove the original actor from its safe outdoor route');
 for(const binding of result.bindings)assert.equal(integrated.diagnostics.find(d=>d.id===binding.castId).residentRoomId,binding.roomId);
 // Explicit failure fixture: an intentionally impossible 500m character in
 // the first room must not steal Boh from the later, still-valid room. This
 // is placement policy verification, not evidence of an actual huge model.
 const oldJiji=world.indoorResidents.find(b=>b.castId==='jiji'),oldBoh=world.indoorResidents.find(b=>b.castId==='boh'),jiji=world.paradeCast.characters.find(d=>d.id==='jiji'),boh=world.paradeCast.characters.find(d=>d.id==='boh');
 assert.ok(oldJiji&&oldBoh);
 const fixture={...world,paradeCast:{characters:[{...jiji,height:500},boh]},indoorGamesG:{rooms:[oldJiji,oldBoh].map(b=>world.indoorGamesG.rooms.find(r=>r.id===b.roomId))},indoorResidents:[oldJiji,oldBoh]},failure=planIndoorResidentRoutesG(fixture,environment);
 assert.deepEqual(failure.bindings.map(b=>({castId:b.castId,roomId:b.roomId})),[{castId:'boh',roomId:oldBoh.roomId}]);assert.deepEqual(failure.unassigned.map(r=>r.roomId),[oldJiji.roomId]);assert.deepEqual(failure.bindings[0].route,oldBoh.route);
 t.diagnostic(JSON.stringify({scope:'Actual current API/physics from a fresh isolated server. Full day/night character envelopes; no geometry changed, no browser walk-through claim.',bindings:result.bindings.length,replacements}));
});
