import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {planIndoorResidentRoutesG} from '../src/world-v1/npc-residents-g.js';
import {buildParkCastConfig,checkedIndoorCastRoute} from '../src/world-v1/park-cast.js';
import {worldDistance} from '../src/world-v1/game-rules.js';

test('actual G world: fifty-four original unique indoor actors receive full-envelope grounded routes and survive park-cast integration',async t=>{
 const app=await createWorldV1Server({port:0,host:'127.0.0.1'});t.after(()=>app.close());
 const api=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json()),world=api.world;
 const environment={colliders:api.worldColliders,walkSurfaces:api.walkSurfaces,dayColliders:api.dayColliders,nightColliders:api.nightColliders,dayWalkSurfaces:api.dayWalkSurfaces,nightWalkSurfaces:api.nightWalkSurfaces};
 const result=planIndoorResidentRoutesG(world,environment);
 assert.equal(world.indoorGamesG.rooms.length,54);assert.equal(result.bindings.length,54);assert.deepEqual(result.unassigned,[]);assert.equal(new Set(result.bindings.map(b=>b.castId)).size,54);
 for(const binding of result.bindings){
  assert.equal(binding.castId,binding.requestedCastId);assert.equal(['noface','nyanko','hagrid'].includes(binding.castId),false);
  const room=world.indoorGamesG.rooms.find(r=>r.id===binding.roomId),def=world.paradeCast.characters.find(d=>d.id===binding.castId);
  assert.ok(binding.route.length>=2);assert.ok(worldDistance(binding.route[0],binding.route.at(-1))>=1.5);
  assert.ok(checkedIndoorCastRoute(def,{...room,npcPatrolRoute:binding.route},environment).route,binding.roomId+' complete model route');
 }
 const integrated=buildParkCastConfig({...world,indoorResidents:result.bindings},environment);
 for(const binding of result.bindings)assert.equal(integrated.diagnostics.find(d=>d.id===binding.castId).residentRoomId,binding.roomId);
 t.diagnostic('Actual current G API/physics from a fresh isolated server. Full day/night character-envelope routes; no source geometry changed, no standing duplicates, no browser walk-through claim.');
});
