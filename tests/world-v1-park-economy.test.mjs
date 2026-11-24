import {PARK_BOSS_ENTRY_FEE} from '../src/world-v1/park-boss.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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
 assert.equal(snapshot.length,5);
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
 assert.equal(parkPickupSnapshot(economy).length,4);
});

test('random timed ghost waves spawn at night, expire and clear at dawn',()=>{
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
 assert.deepEqual(collectParkPickup(economy,'visitor',wave[0].id,{position:wave[0].position,time:130,night:true}),{ok:true,kind:'ghost',value:1,balance:101});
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
 assert.equal(snapshot.length,7);
 assert.ok(snapshot.every(pickup=>pickup.position.x>0));
});
