import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {emptyRideCycle,rideDisplayPose} from '../src/world-v1/ride-display.js';
const rides=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/rides/layout.json',import.meta.url))).rides;
test('four actual rides animate with no room state and close every restraint during empty operation',()=>{
 for(const def of Object.values(rides)){
  assert.notEqual(rideDisplayPose(def,null,2).clipTime,rideDisplayPose(def,null,3).clipTime);
  assert.equal(rideDisplayPose(def,null,3).gateOpen,0);
  const t=def.duration+2;assert.equal(rideDisplayPose(def,null,t).gateOpen,1);
  assert.equal(rideDisplayPose(def,null,t).clipTime,def.duration);
 }
});
test('an arriving passenger waits for the current empty run to finish, never teleports a moving train to frame zero',()=>{
 const def=rides.coaster,requestAt=17,park=emptyRideCycle(def,requestAt).parkAt,r={phase:'boarding',emptyRunEndAt:park,startAt:park+12};
 assert.equal(park,90);assert.equal(rideDisplayPose(def,r,18).clipTime,18);
 assert.equal(rideDisplayPose(def,r,park-.01).gateOpen,0);
 assert.equal(rideDisplayPose(def,r,park+1).clipTime,0);
 assert.equal(rideDisplayPose(def,r,park+1).gateOpen,1);
 r.phase='running';assert.equal(rideDisplayPose(def,r,r.startAt+5).clipTime,5);
 r.phase='idle';r.idleSince=200;assert.equal(rideDisplayPose(def,r,201).clipTime,1);
});
