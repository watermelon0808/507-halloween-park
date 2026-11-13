import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createWorld} from '../src/world.js';
import {createQuests} from '../src/quests.js';
import {TRAVEL_DESTINATIONS,getTravelDestination} from '../src/travel-rules.js';
import {isSurfaceWater} from '../src/adventure-rules.js';
import {isInOceanCityAir,isOceanSurfaceWater} from '../src/ocean-rules.js';
import {getWorldZoneFloor,ZONES,ZONE_POOLS} from '../src/world-zone-rules.js';
import {getZoneColliders,COMMON_COLLIDERS} from '../src/seven-zone-layout.js';
import {WORLD_DETAIL_COLLIDERS} from '../src/world-details-layout.js';

test('every map arrival is dry and clears the actual park and challenge walking colliders',()=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document'),scene=new THREE.Scene();
  let world;
  globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})};
  try{world=createWorld(scene);}finally{if(previous)Object.defineProperty(globalThis,'document',previous);else delete globalThis.document;}
  const quests=createQuests({scene,getState:()=>({player:{position:new THREE.Vector3()},time:0})});
  try{
    for(const item of TRAVEL_DESTINATIONS){
      const {position:p}=getTravelDestination(item.key);
      const floor=getWorldZoneFloor(p);
      assert.ok(floor!==null?p.y===floor:p.y<0?isInOceanCityAir(p):!isSurfaceWater(p.x,p.z)&&!isOceanSurfaceWater(p.x,p.z),`${item.key}: wet or mismatched-floor arrival`);
      const newWalls=[...COMMON_COLLIDERS,...WORLD_DETAIL_COLLIDERS,...[...Object.keys(ZONES),...Object.keys(ZONE_POOLS)].flatMap(getZoneColliders)];
      for(const box of [...world.colliders,...quests.colliders,...newWalls]){
        if(p.y>=(box.maxY??9)||p.y+1.8<=(box.minY??0))continue;
        const inside=p.x>box.minX-.35&&p.x<box.maxX+.35&&p.z>box.minZ-.35&&p.z<box.maxZ+.35;
        assert.equal(inside,false,`${item.key}: arrival intersects ${JSON.stringify(box)}`);
      }
    }
  }finally{quests.dispose();}
});
