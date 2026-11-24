import {getWorldSurface,isWorldPoint,resolveWorldStep,traceWorldRay} from './game-rules.js';
import {getWaterFootprint} from './terrain-rules.js';

export const PARK_START_COINS=100;
export const PARK_PICKUP_RADIUS=Object.freeze({coin:1.9,ghost:2.8});
const ridePrices=Object.freeze({ferris:5,carousel:3,pirate:6,coaster:8,drop:6});

// Entrance lanes, the promenade, the photo forecourt, and both lake approaches.
// Keep an authored surface check at spawn time so reshaping the park cannot put
// a reward inside a new prop or in the water.
const pickupSpots=[
 [-7,4,58],[7,4,52],[-13,4,30],[12,4,22],[-9,4,6],[8,4,-7],[-25,4,-12],
 [24,4,-56],[-15,4,-68],[0,4,-83],[8,4,-96],[-24,4,-122],[23,4,-128],[42,4,-144],[-36,4,-147],
 [-22,4,-174],[2,4,-183],[34,4,-191],[-62,4,-205],[-44,4,-225],[-17,4,-213],[26,4,-215],
 [60,4,-226],[89,4,-216],[-105,4,-205],[-123,4,-215],[-146,4,-229],[-156,4,-245],[-148,4,-272],
 [-150,8,-319],[151,8,-325],
];
const limits={coin:6,ghost:4};
const lifespan={coin:105,ghost:36};
const validKey=key=>typeof key==='string'&&key.length>0&&key.length<=128;
const validAmount=amount=>Number.isSafeInteger(amount)&&amount>0;

export function createParkEconomy({random=Math.random}={}){
 if(typeof random!=='function')throw new TypeError('Park economy requires a random source');
 return{wallets:new Map(),pickups:new Map(),nextCoinAt:null,nextGhostAt:null,serial:0,random};
}

export function parkRidePrice(id){
 return Object.hasOwn(ridePrices,id)?ridePrices[id]:5;
}

export function openParkWallet(economy,key){
 if(!validKey(key))return null;
 if(!economy.wallets.has(key))economy.wallets.set(key,PARK_START_COINS);
 return economy.wallets.get(key);
}

export function parkBalance(economy,key){
 return economy.wallets.get(key)??null;
}

export function spendParkCoins(economy,key,amount){
 const balance=parkBalance(economy,key);
 if(balance===null||!validAmount(amount)||amount>balance)return false;
 economy.wallets.set(key,balance-amount);
 return true;
}

export function creditParkCoins(economy,key,amount){
 const balance=parkBalance(economy,key);
 if(balance===null||!validAmount(amount)||!Number.isSafeInteger(balance+amount))return null;
 const nextBalance=balance+amount;
 economy.wallets.set(key,nextBalance);
 return nextBalance;
}

function randomIndex(economy,count){
 const sample=Math.min(.999999999,Math.max(0,economy.random()));
 return Math.floor(sample*count);
}

function pickupPosition([x,y,z],environment,allowsPosition){
 if(getWaterFootprint(x,z))return null;
 const surface=getWorldSurface({x,y,z},environment);
 if(!surface?.walkable||Math.abs(surface.height-y)>2)return null;
 const position={x,y:surface.height,z};
 if(!allowsPosition(position))return null;
 const path=resolveWorldStep(position,position,{...environment,mode:'walk',radius:.6});
 return path.blocked||path.mode!=='walk'?null:position;
}

function spawn(economy,kind,time,environment,allowsPosition,preferredSpots=pickupSpots){
 const present=[...economy.pickups.values()];
 if(present.filter(p=>p.kind===kind).length>=limits[kind])return;
 const candidates=preferredSpots.filter(([x,,z])=>!present.some(p=>p.position.x===x&&p.position.z===z));
 while(candidates.length){
  const [spot]=candidates.splice(randomIndex(economy,candidates.length),1);
  const position=pickupPosition(spot,environment,allowsPosition);
  if(!position)continue;
  const id=`park-${kind}-${++economy.serial}`;
  economy.pickups.set(id,{id,kind,position,expiresAt:time+lifespan[kind],value:1});
  break;
 }
}

export function advanceParkEconomy(economy,{time,night,environment={},hasVisitors=true,allowsPosition=()=>true}){
 if(!Number.isFinite(time))return;
 for(const [id,pickup] of economy.pickups){
  if(pickup.expiresAt<=time||(!night&&pickup.kind==='ghost'))economy.pickups.delete(id);
 }
 if(!night)economy.nextGhostAt=null;
 if(!hasVisitors)return;
 if(economy.nextCoinAt===null||time>=economy.nextCoinAt){
  if(economy.nextCoinAt===null){
   spawn(economy,'coin',time,environment,allowsPosition,pickupSpots.slice(0,7));
   for(let i=0;i<4;i++)spawn(economy,'coin',time,environment,allowsPosition);
  }else spawn(economy,'coin',time,environment,allowsPosition);
  economy.nextCoinAt=time+12+randomIndex(economy,13);
 }
 if(!night)return;
 if(economy.nextGhostAt===null){
  economy.nextGhostAt=time+6+randomIndex(economy,9);
 }else if(time>=economy.nextGhostAt){
  const grounds=pickupSpots.filter(spot=>spot[2]<=-56);
  for(let i=0;i<2;i++)spawn(economy,'ghost',time,environment,allowsPosition,grounds);
  economy.nextGhostAt=time+18+randomIndex(economy,15);
 }
}

export function parkPickupSnapshot(economy){
 return [...economy.pickups.values()].map(pickup=>({...pickup,position:{...pickup.position}}));
}

export function collectParkPickup(economy,key,pickupId,{position,time,night,environment={}}){
 const pickup=economy.pickups.get(pickupId);
 if(!pickup||!Number.isFinite(time)||pickup.expiresAt<=time||pickup.kind==='ghost'&&!night){
  return{ok:false,reason:'它已经消失或被其他游客收走。'};
 }
 if(!isWorldPoint(position)||Math.hypot(
  position.x-pickup.position.x,position.y-pickup.position.y,position.z-pickup.position.z
 )>PARK_PICKUP_RADIUS[pickup.kind]){
  return{ok:false,reason:'靠近后再按 E 收取。'};
 }
 const origin={...position,y:position.y+1};
 const direction={x:pickup.position.x-origin.x,y:pickup.position.y+.7-origin.y,z:pickup.position.z-origin.z};
 const range=Math.hypot(direction.x,direction.y,direction.z);
 const obstruction=traceWorldRay(origin,direction,range,environment);
 if(obstruction&&obstruction.distance<range-.08)return{ok:false,reason:'绕到同一侧再收取。'};
 const balance=creditParkCoins(economy,key,pickup.value);
 if(balance===null)return{ok:false,reason:'游园币暂时无法结算。'};
 economy.pickups.delete(pickup.id);
 return{ok:true,kind:pickup.kind,value:pickup.value,balance};
}
