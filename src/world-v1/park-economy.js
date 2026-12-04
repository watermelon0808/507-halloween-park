import {getWorldSurface,isWorldPoint,resolveWorldStep,traceWorldRay} from './game-rules.js';
import {getWaterFootprint} from './terrain-rules.js';
import {checkGhostCapture} from './ghost-capture.js';

export const PARK_START_COINS=100;
export const PARK_PICKUP_RADIUS=Object.freeze({coin:1.9});
const ridePrices=Object.freeze({ferris:5,carousel:3,pirate:6,coaster:8,drop:6});

const ghostAnchors=[
 [-7,4,58],[7,4,52],[-13,4,30],[12,4,22],[-9,4,6],[8,4,-7],[-25,4,-12],
 [24,4,-56],[-15,4,-68],[0,4,-83],[8,4,-96],[-24,4,-122],[23,4,-128],[42,4,-144],[-36,4,-147],
 [-22,4,-174],[2,4,-183],[34,4,-191],[-62,4,-205],[-44,4,-225],[-17,4,-213],[26,4,-215],
 [60,4,-226],[89,4,-216],[-105,4,-205],[-123,4,-215],[-146,4,-229],[-156,4,-245],[-148,4,-272],
 [-150,8,-319],[151,8,-325],
];
// Surveyed walking areas. Roll both the anchor and the exact point around it.
const coinAreas={
 entrance:[[-7,4,58],[9,4,51],[-23,4,36],[16,4,24],[0,4,10]],
 avenue:[[-7,4,-14],[0,4,-52],[-7,4,-88],[0,4,-120],[8,4,-146]],
 rides:[[-46,4,-81],[-60,4,-99],[47,4,-21],[58,4,-74],[68,4,-122]],
 court:[[-17,4,-178],[15,4,-184],[-41,4,-209],[26,4,-215],[61,4,-225]],
 westShore:[[-148,4,-268],[-145,4,-295],[-155,8,-320],[-148,8,-381],[-135,8,-420]],
 eastShore:[[146,4,-275],[150,4,-309],[150,8,-338],[151,8,-379],[150,8,-400]],
 lakeWalk:[[38,4.08,-231],[31.9,5.37,-258.4],[10.4,7.09,-283.9],[6.2,8,-311.7],[10.99,8.03,-340.77],[42.12,7.39,-360.27],[64,5.88,-378]],
 northShore:[[86,4,-417],[80,4,-439],[99,8,-440],[28,8,-459],[-31,8,-459],[-57,8,-460]],
};
const limits={coin:Object.keys(coinAreas).length*2,ghost:12};
const lifespan={coin:155,ghost:60};
const coinApproaches=[[1.9,0],[-1.9,0],[0,1.9],[0,-1.9]];
const validKey=key=>typeof key==='string'&&key.length>0&&key.length<=128;
const validAmount=amount=>Number.isSafeInteger(amount)&&amount>0;

export function createParkEconomy({random=Math.random,wallets=new Map()}={}){
 if(typeof random!=='function')throw new TypeError('Park economy requires a random source');
 return{wallets,pickups:new Map(),nextCoinAt:null,nextGhostAt:null,serial:0,random};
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

function pickupPosition([x,y,z],environment,allowsPosition,coin=false){
 const surface=getWorldSurface({x,y,z},environment);
 if(!surface?.walkable||Math.abs(surface.height-y)>(coin ? .6 : 2))return null;
 if(getWaterFootprint(x,z)&&(!coin||surface.layer!=='authored'))return null;
 const position={x,y:surface.height,z};
 if(!allowsPosition(position))return null;
 const walking={...environment,mode:'walk',radius:.6};
 const path=resolveWorldStep(position,position,walking);
 if(path.blocked||path.mode!=='walk')return null;
 if(coin){
  let openSides=0;
  for(const [dx,dz] of coinApproaches){
   const from={x:x+dx,y:position.y,z:z+dz};
   const neighbor=getWorldSurface(from,environment);
   if(!neighbor?.walkable||Math.abs(neighbor.height-position.y)>.42)continue;
   if(getWaterFootprint(from.x,from.z)&&neighbor.layer!=='authored')continue;
   from.y=neighbor.height;
   if(!allowsPosition(from))continue;
   const approach=resolveWorldStep(from,position,walking);
   if(!approach.blocked&&approach.mode==='walk'&&++openSides>=3)return position;
  }
  return null;
 }
 return position;
}

function spawnCoin(economy,time,environment,allowsPosition,preferredArea){
 const coins=[...economy.pickups.values()].filter(p=>p.kind==='coin');
 if(coins.length>=limits.coin)return;
 const areas=Object.keys(coinAreas);
 const offset=randomIndex(economy,areas.length);
 const count=area=>coins.filter(p=>p.area===area).length;
 const order=preferredArea?[preferredArea]:[...areas.slice(offset),...areas.slice(0,offset)].sort((a,b)=>count(a)-count(b));
 for(const area of order){
  if(count(area)>=2)continue;
  const anchors=coinAreas[area].slice();
  while(anchors.length){
   const [[x,y,z]]=anchors.splice(randomIndex(economy,anchors.length),1);
   const jitter=()=> (randomIndex(economy,19)-9)*.2;
   for(const spot of [[x+jitter(),y,z+jitter()],[x,y,z]]){
    if(coins.some(p=>Math.hypot(p.position.x-spot[0],p.position.z-spot[2])<7))continue;
    const position=pickupPosition(spot,environment,allowsPosition,true);
    if(!position)continue;
    const id=`park-coin-${++economy.serial}`;
    economy.pickups.set(id,{id,kind:'coin',area,position,value:1,expiresAt:time+lifespan.coin+randomIndex(economy,26)});
    return;
   }
  }
 }
}

function spawnGhost(economy,time,environment,allowsPosition,preferredSpots=ghostAnchors){
 const kind='ghost';
 const present=[...economy.pickups.values()];
 if(present.filter(p=>p.kind===kind).length>=limits[kind])return;
 const candidates=preferredSpots.filter(([x,,z])=>!present.some(p=>p.kind===kind&&p.position.x===x&&p.position.z===z));
 while(candidates.length){
  const [spot]=candidates.splice(randomIndex(economy,candidates.length),1);
  const position=pickupPosition(spot,environment,allowsPosition);
  if(!position)continue;
  const id=`park-${kind}-${++economy.serial}`;
  economy.pickups.set(id,{id,kind,position,spawnAt:time,seed:randomIndex(economy,0x7fffffff),expiresAt:time+lifespan.ghost,value:1});
  break;
 }
}

export function advanceParkEconomy(economy,{time,night,environment={},hasVisitors=true,visitors=[],allowsPosition=()=>true}){
 if(!Number.isFinite(time))return;
 for(const [id,pickup] of economy.pickups){
  if(pickup.expiresAt<=time||(!night&&pickup.kind==='ghost'))economy.pickups.delete(id);
 }
 if(!night)economy.nextGhostAt=null;
 if(!hasVisitors)return;
 if(economy.nextCoinAt===null||time>=economy.nextCoinAt){
  if(economy.nextCoinAt===null){
   for(const area of Object.keys(coinAreas))spawnCoin(economy,time,environment,allowsPosition,area);
  }else spawnCoin(economy,time,environment,allowsPosition);
  economy.nextCoinAt=time+8+randomIndex(economy,8);
 }
 if(!night)return;
 if(economy.nextGhostAt===null){
  economy.nextGhostAt=time+6+randomIndex(economy,9);
 }else if(time>=economy.nextGhostAt){
  const visitor=visitors.length?visitors[randomIndex(economy,visitors.length)]:null;
  const distance=spot=>Math.hypot(spot[0]-visitor.x,spot[2]-visitor.z);
  const nearby=visitor?[...ghostAnchors].sort((a,b)=>distance(a)-distance(b)).slice(0,4):ghostAnchors.slice(0,7);
  spawnGhost(economy,time,environment,allowsPosition,nearby);
  spawnGhost(economy,time,environment,allowsPosition);
  economy.nextGhostAt=time+10+randomIndex(economy,9);
 }
}

export function parkPickupSnapshot(economy){
 return [...economy.pickups.values()].map(pickup=>({...pickup,position:{...pickup.position}}));
}

export function collectParkPickup(economy,key,pickupId,{position,time,night,command,environment={}}){
 const pickup=economy.pickups.get(pickupId);
 if(!pickup||!Number.isFinite(time)||pickup.expiresAt<=time||pickup.kind==='ghost'&&!night){
  return{ok:false,reason:'它已经消失或被其他游客收走。'};
 }
 let capture;
 if(pickup.kind==='ghost'){
  capture=checkGhostCapture(pickup,position,time,command,environment);
  if(!capture)return{ok:false,reason:'请在 11 米内瞄准空中幽灵，等它飞出遮挡再捕捉。'};
 }else{
  if(!isWorldPoint(position)||Math.hypot(
   position.x-pickup.position.x,position.y-pickup.position.y,position.z-pickup.position.z
  )>PARK_PICKUP_RADIUS.coin){
   return{ok:false,reason:'靠近后再按 E 收取。'};
  }
  const origin={...position,y:position.y+1};
  const direction={x:pickup.position.x-origin.x,y:pickup.position.y+.7-origin.y,z:pickup.position.z-origin.z};
  const range=Math.hypot(direction.x,direction.y,direction.z);
  const obstruction=traceWorldRay(origin,direction,range,environment);
  if(obstruction&&obstruction.distance<range-.08)return{ok:false,reason:'绕到同一侧再收取。'};
 }
 const balance=creditParkCoins(economy,key,pickup.value);
 if(balance===null)return{ok:false,reason:'游园币暂时无法结算。'};
 economy.pickups.delete(pickup.id);
 return{ok:true,kind:pickup.kind,value:pickup.value,balance,...(capture?{capture}:{})};
}
