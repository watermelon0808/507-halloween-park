import {PARK_BOSS_ENTRY_FEE} from '../src/world-v1/park-boss.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {readWorldCatalog} from './world-v1-api-fixture.mjs';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {getWorldSurface,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {isMainParkPosition} from '../src/world-v1/main-park-scope.js';
import {getWaterFootprint} from '../src/world-v1/terrain-rules.js';
import {
 advanceParkEconomy,collectParkPickup,createParkEconomy,creditParkCoins,openParkWallet,
 parkBalance,parkPickupSnapshot,parkRidePrice,spendParkCoins,
} from '../src/world-v1/park-economy.js';

test('park wallets are independent and reopening a visitor wallet preserves actual spending',()=>{
 const economy=createParkEconomy();
 assert.equal(openParkWallet(economy,'visitor-a'),100);
 assert.equal(openParkWallet(economy,'visitor-b'),100);
 assert.equal(PARK_BOSS_ENTRY_FEE,100);
 assert.ok(spendParkCoins(economy,'visitor-a',parkRidePrice('coaster')));
 assert.equal(openParkWallet(economy,'visitor-a'),92);
 assert.equal(parkBalance(economy,'visitor-b'),100);
 assert.equal(spendParkCoins(economy,'visitor-a',PARK_BOSS_ENTRY_FEE),false);
 assert.equal(spendParkCoins(economy,'visitor-a',-1),false);
 assert.equal(spendParkCoins(economy,'visitor-a',1.5),false);
 assert.equal(creditParkCoins(economy,'visitor-a',1),93);
 assert.equal(creditParkCoins(economy,'forged',100),null);
 assert.equal(creditParkCoins(economy,'visitor-a',Number.MAX_SAFE_INTEGER),null);
 assert.ok(spendParkCoins(economy,'visitor-b',PARK_BOSS_ENTRY_FEE));
 assert.equal(parkBalance(economy,'visitor-b'),0);
 const layout=JSON.parse(readFileSync(new URL('../assets/world-v1/rides/layout.json',import.meta.url),'utf8'));
 for(const id of Object.keys(layout.rides))assert.ok(parkRidePrice(id)>0,id);
});

test('room-shared loose coins are detached and only one nearby player receives one',()=>{
 const economy=createParkEconomy({random:()=>0});
 openParkWallet(economy,'first');openParkWallet(economy,'second');
 advanceParkEconomy(economy,{time:100,night:false});
 const snapshot=parkPickupSnapshot(economy);
 assert.equal(snapshot.length,8);
 assert.equal(new Set(snapshot.map(p=>p.area)).size,8);
 assert.ok(snapshot.every(pickup=>pickup.kind==='coin'));
 assert.equal(new Set(snapshot.map(pickup=>`${pickup.position.x}:${pickup.position.z}`)).size,snapshot.length);
 const coin=structuredClone(snapshot[0]);
 snapshot[0].position.x=999999;snapshot[0].value=999;
 assert.deepEqual(parkPickupSnapshot(economy)[0],coin);
 assert.equal(collectParkPickup(economy,'first',coin.id,{position:{...coin.position,y:coin.position.y+10},time:100,night:false}).ok,false);
 assert.equal(collectParkPickup(economy,'first',coin.id,{position:{...coin.position,x:coin.position.x+10},time:100,night:false}).ok,false);
 const {x,y,z}=coin.position;
 const wall={id:'test-wall',minX:x-.6,maxX:x-.4,minY:y,maxY:y+2,minZ:z-.5,maxZ:z+.5};
 assert.equal(collectParkPickup(economy,'first',coin.id,{position:{x:x-1,y,z},time:100,night:false,environment:{colliders:[wall]}}).ok,false);
 const valid={position:coin.position,time:100,night:false};
 assert.deepEqual(collectParkPickup(economy,'first',coin.id,{...valid,amount:999}),{ok:true,kind:'coin',value:1,balance:101});
 assert.equal(collectParkPickup(economy,'second',coin.id,valid).ok,false);
 assert.equal(parkBalance(economy,'second'),100);
 assert.equal(parkPickupSnapshot(economy).length,snapshot.length-1);
});

import {findGhostInSight,ghostReachOrigin,sampleCatchableGhost} from '../src/world-v1/ghost-capture.js';

test('random airborne ghost waves require a clear aimed shot, expire, and clear at dawn',()=>{
 const economy=createParkEconomy({random:()=>.5});
 openParkWallet(economy,'visitor');
 const ghosts=()=>parkPickupSnapshot(economy).filter(pickup=>pickup.kind==='ghost');
 advanceParkEconomy(economy,{time:100,night:false});
 advanceParkEconomy(economy,{time:120,night:true});
 assert.equal(ghosts().length,0);
 advanceParkEconomy(economy,{time:129,night:true});
 assert.equal(ghosts().length,0);
 advanceParkEconomy(economy,{time:130,night:true});
 const wave=ghosts();assert.equal(wave.length,2);
 assert.equal(collectParkPickup(economy,'visitor',wave[0].id,{position:wave[0].position,time:130,night:false}).ok,false);
 assert.equal(collectParkPickup(economy,'visitor',wave[0].id,{position:wave[0].position,time:130,night:true}).ok,false);
 const {center}=sampleCatchableGhost(wave[0],130);
 assert.ok(center.y-wave[0].position.y>2);
 assert.notDeepEqual(sampleCatchableGhost(wave[0],131).center,center);
 const position={x:center.x,y:wave[0].position.y,z:center.z+6},origin=ghostReachOrigin(position);
 const camera={x:origin.x+1,y:origin.y+1,z:origin.z+4};
 const direction={x:center.x-camera.x,y:center.y-camera.y,z:center.z-camera.z};
 const length=Math.hypot(direction.x,direction.y,direction.z);
 for(const key of ['x','y','z'])direction[key]/=length;
 const sight=findGhostInSight(wave,{position},camera,direction,130,{});
 assert.equal(sight?.ghostId,wave[0].id);
 const shot={position,time:130.12,night:true,command:sight};
 assert.equal(collectParkPickup(economy,'visitor',wave[0].id,{...shot,command:{...sight,aim:{x:0,y:0,z:1}}}).ok,false);
 assert.equal(collectParkPickup(economy,'visitor',wave[0].id,{...shot,position:{...position,z:center.z+20}}).ok,false);
 const wall={minX:center.x-5,maxX:center.x+5,minY:position.y,maxY:center.y+3,minZ:center.z+2,maxZ:center.z+3};
 assert.equal(collectParkPickup(economy,'visitor',wave[0].id,{...shot,environment:{colliders:[wall]}}).ok,false);
 const caught=collectParkPickup(economy,'visitor',wave[0].id,shot);
 assert.equal(caught.ok,true);assert.equal(caught.balance,101);assert.deepEqual(caught.capture.target,center);
 assert.equal(collectParkPickup(economy,'visitor',wave[0].id,shot).ok,false);
 assert.equal(collectParkPickup(economy,'visitor',wave[1].id,{position:wave[1].position,time:wave[1].expiresAt,night:true}).ok,false);
 advanceParkEconomy(economy,{time:wave[1].expiresAt,night:true});
 assert.equal(ghosts().some(pickup=>pickup.id===wave[1].id),false);
 assert.equal(ghosts().length,2);
 advanceParkEconomy(economy,{time:200,night:false});
 assert.equal(ghosts().length,0);
});

test('pickup spawn honors playable bounds and does not stock unvisited rooms',()=>{
 const economy=createParkEconomy({random:()=>0});
 advanceParkEconomy(economy,{time:100,night:false,hasVisitors:false});
 assert.deepEqual(parkPickupSnapshot(economy),[]);
 const allowsPosition=position=>position.x>0;
 advanceParkEconomy(economy,{time:110,night:true,allowsPosition});
 advanceParkEconomy(economy,{time:116,night:true,allowsPosition});
 const snapshot=parkPickupSnapshot(economy);
 assert.equal(snapshot.filter(p=>p.kind==='coin').length,7);
 assert.equal(snapshot.filter(p=>p.kind==='ghost').length,2);
 assert.ok(snapshot.every(pickup=>pickup.position.x>0));
});

test('both shores, the main street and the lake walk stock reachable coins in the real day and night layouts',async t=>{
 const app=await createWorldV1Server({host:'127.0.0.1',port:0,parkScope:'main'});
 t.after(()=>app.close());
 const api=await readWorldCatalog(app.port);
 const environment={colliders:api.worldColliders,walkSurfaces:api.walkSurfaces,dayColliders:api.dayColliders,nightColliders:api.nightColliders,
  dayWalkSurfaces:api.dayWalkSurfaces,nightWalkSurfaces:api.nightWalkSurfaces};
 const variants=new Map();
 for(const phase of ['day','night']){
  const env=getWorldEnvironment(environment,phase);
  for(let run=0;run<12;run++){
   let seed=507+run*10213;
   const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
   const econ=createParkEconomy({random});
   const frame={environment:env,night:phase==='night',allowsPosition:isMainParkPosition};
   advanceParkEconomy(econ,{...frame,time:100});
   const initial=parkPickupSnapshot(econ);
   assert.deepEqual(initial.map(row=>row.area).sort(),['avenue','court','eastShore','entrance','lakeWalk','northShore','rides','westShore']);
   for(const coin of initial){
    if(!variants.has(coin.area))variants.set(coin.area,new Set());
    variants.get(coin.area).add(coin.position.x+'/'+coin.position.z);
    const p=coin.position,terrain=getWorldSurface(p,env);
    assert.ok(isMainParkPosition(p)&&terrain.walkable&&Math.abs(terrain.height-p.y)<.01);
    if(getWaterFootprint(p.x,p.z))assert.equal(terrain.layer,'authored');
    const clear=[[1.9,0],[-1.9,0],[0,1.9],[0,-1.9]].filter(([dx,dz])=>{
     const start={x:p.x+dx,y:p.y,z:p.z+dz},s=getWorldSurface(start,env);
     if(!s?.walkable||Math.abs(s.height-p.y)>.42)return false;
     start.y=s.height;
     const step=resolveWorldStep(start,p,{...env,mode:'walk',radius:.6});
     return !step.blocked&&step.mode==='walk';
    });
    assert.ok(clear.length>=3,`${phase} ${coin.area} ${JSON.stringify(p)}`);
   }
   for(let n=0;n<8;n++)advanceParkEconomy(econ,{...frame,time:econ.nextCoinAt});
   const coins=parkPickupSnapshot(econ).filter(p=>p.kind==='coin');
   assert.equal(coins.length,16);
   assert.equal(Math.max(...initial.map(({area})=>coins.filter(p=>p.area===area).length)),2);
  }
 }
 for(const positions of variants.values())assert.ok(positions.size>=5);
});
