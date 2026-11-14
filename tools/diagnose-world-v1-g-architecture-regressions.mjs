import fs from 'node:fs';
import {createParkArchitectureFixture,checkArchitectureCatalog,checkTenDestinations} from './verify-world-v1-park-architecture.mjs';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {getWorldSurface,resolveWorldStep,getWorldCollidersInBounds} from '../src/world-v1/game-rules.js';
const fixture=await createParkArchitectureFixture(),rows=[];let destination=null,lastPlayer=null,lastRoom=null;
const original=fixture.catalog.world.park.destinations;
fixture.catalog.world.park.destinations=new Proxy(original,{get(target,key,receiver){if(key===Symbol.iterator)return function*(){for(const d of target){destination=d;yield d;}};return Reflect.get(target,key,receiver);}});
const connect=fixture.connect;fixture.connect=async(...args)=>{const client=await connect(...args),close=client.close;client.close=async()=>{lastPlayer=structuredClone(client.player);lastRoom=client.room;return close();};return client;};
try{
 for(const [name,check]of [['catalog',checkArchitectureCatalog],['destinations',checkTenDestinations]]){
  try{rows.push({name,pass:true,evidence:await check(fixture)});}catch(error){
   const point=lastPlayer?.action?.target??lastPlayer?.position,giant=(lastPlayer?.giantUntil??0)>fixture.time,env=getWorldEnvironment(fixture.environment,lastRoom?.dayMode??'day'),r=giant?1.05:.35,h=giant?5.4:1.8;
   const nearby=point?getWorldCollidersInBounds(env.colliders,{minX:point.x-r,maxX:point.x+r,minY:point.y,maxY:point.y+h,minZ:point.z-r,maxZ:point.z+r}).map(c=>({id:c.id,bounds:c.gameBounds??c})):[];
   rows.push({name,pass:false,error:error.stack,destination,phase:lastRoom?.dayMode,giant,time:fixture.time,player:lastPlayer,point,floor:point?getWorldSurface(point,env):null,stationaryStep:point?resolveWorldStep(point,point,{...env,mode:'walk',radius:r,bodyHeight:h}):null,nearbyColliders:nearby});
  }
 }
}finally{await fixture.app.close();}
fs.writeFileSync('output/G-architecture-regression-diagnostics.json',JSON.stringify({checkedAt:new Date().toISOString(),scope:'Isolated actual G server; original two architecture checks unmodified. Iterator observes only which destination is under test.',rows},null,2));
console.log(JSON.stringify(rows.map(({name,pass,error,destination,phase,giant,point,stationaryStep,nearbyColliders})=>({name,pass,error,destination,phase,giant,point,stationaryStep,nearbyColliders})),null,2));
