import test from 'node:test';
import assert from 'node:assert/strict';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {resolveWorldStep} from '../src/world-v1/game-rules.js';

test('day replacement and Halloween solids block only in their own phase, without phantom shared walls',()=>{
 const daySolid={id:'day-basket',minX:.5,maxX:1.5,minY:3.9,maxY:7,minZ:-82,maxZ:-78};
 const nightSolid={id:'night-pumpkin',minX:-1.5,maxX:-.5,minY:3.9,maxY:7,minZ:-82,maxZ:-78};
 const shared=[{id:'shared-plinth',minX:5,maxX:6,minY:3.9,maxY:7,minZ:-82,maxZ:-78}];
 const source={colliders:shared,walkSurfaces:[],dayColliders:[daySolid],nightColliders:[nightSolid]};
 const day=getWorldEnvironment(source,'day'),night=getWorldEnvironment(source,'night'),from={x:0,y:4.06,z:-80};
 assert.equal(resolveWorldStep(from,{...from,x:.8},day).blocked,true);
 assert.equal(resolveWorldStep(from,{...from,x:.8},night).blocked,false);
 assert.equal(resolveWorldStep(from,{...from,x:-.8},day).blocked,false);
 assert.equal(resolveWorldStep(from,{...from,x:-.8},night).blocked,true);
 assert.equal(source.colliders.length,1);assert.equal(day.colliders.includes(nightSolid),false);assert.equal(night.colliders.includes(daySolid),false);
 assert.equal(getWorldEnvironment(source,'day'),day);assert.equal(getWorldEnvironment(source,'night').colliders,night.colliders);
});

test('legacy environments retain identity and phase supports never leak into the other mode',()=>{
 const old={colliders:[],walkSurfaces:[]};assert.equal(getWorldEnvironment(old,'night'),old);
 const dayFloor={id:'day-only-deck'},source={...old,dayWalkSurfaces:[dayFloor]};
 assert.deepEqual(getWorldEnvironment(source,'day').walkSurfaces,[dayFloor]);assert.deepEqual(getWorldEnvironment(source,'night').walkSurfaces,[]);
});
