import {worldDistance} from './game-rules.js';
import {collectParkPickup,createParkEconomy,creditParkCoins,openParkWallet,parkBalance,parkRidePrice,spendParkCoins,PARK_START_COINS} from './park-economy.js';
import {createParkBoss,parkBossAction,publicParkBoss,PARK_BOSS_HOST_ID} from './park-boss.js';

const hostRadius=4.5;
export const MAIN_PARK_BOSS_NAME='中央 BOSS 擂台';
export const MAIN_PARK_INDOOR_PRICE=2;
const toPoint=([x,y,z])=>({x,y,z});

export function installMainParkMarket(data,layout){
 const folder='/assets/world-v1/main-park-boss';
 const host=toPoint(layout.steward);
 data.world.parkMarket={
  // The championship hero is the approved 6 m Hero_rigged derivative standing on
  // the deck socket. The retired 13 m memorial statue (`hero-court.glb`) used to
  // be pinned to a legacy monumentPosition 17 m off the stage; it is no longer
  // referenced here, so the normal game cannot load it a second time.
  // `statueHeight` is the staged height in metres, kept in the layout with the
  // socket so height, footprint and collider stay one record.
  court:{url:folder+'/court.glb',position:toPoint(layout.origin),statueSocket:toPoint(layout.statueSocket),
    statueUrl:folder+'/hero-court-6m.glb',statueYaw:0,statueHeight:layout.statueHeight??6},
  pickups:folder+'/pickups.glb',
  lights:layout.lights??[],
  startCoins:PARK_START_COINS,
  indoorPrice:MAIN_PARK_INDOOR_PRICE,
  ridePrices:Object.fromEntries(Object.keys(data.rideDefs).map(id=>[id,parkRidePrice(id)])),
 };
 data.world.park.destinations.push({
  id:'park:boss-court',regionId:'common',name:MAIN_PARK_BOSS_NAME,position:layout.arrival??[host.x,host.y,host.z+3.1],yaw:0,
  description:'沿暮光大街直行到月湖前的中央广场，金字门牌下按 E。六种挑战，满员后每人支付 100 游园币开局。',
 });
 data.npcs.push({
  id:PARK_BOSS_HOST_ID,regionId:'common',role:'park-boss',name:MAIN_PARK_BOSS_NAME,
  position:host,interactionRadius:hostRadius,prompt:'挑战中央 BOSS',visibleNPC:false,
 });
 data.environment.colliders.push(...layout.colliders);
 data.environment.walkSurfaces.push(...layout.walkSurfaces);
 data.environment.quickParkActions=true;
 const guide=data.npcs.find(npc=>npc.id==='park-arrival-host');
 if(guide){
  guide.brief='欢迎来到暮光乐园。沿暮光大街直走，尽头的金字门牌是中央 BOSS 擂台。擂台右侧通往月湖栈桥与湖心剧场。';
  guide.details='入园赠送 100 游园币。主街、设施旁、擂台广场、两岸步道和湖心栈桥都会随机出现金币，走近按 E 可得 1 币。夜间用画面中央瞄准 11 米内的幽灵，出现提示后按 E 捕捉。捉一只幽灵或钓一条鱼也可挣 1 币。地图上有设施票价，擂台满员后每人支付 100 币。';
 }
 data.world.build=data.world.mainParkBuild??'20261130-MAIN-20-LOCAL';
}

// The park wall is the visible boundary the producer asked for. Its survey and
// collision come from one record (assets/world-v1/main-park-wall/layout.json),
// so what the player sees and what stops them are the same wall.
// The brief asks that nothing leaks at 12 m or below: the stone is only 2.6 m high,
// so every wall collider also gets an invisible air barrier above it. Flying over
// the wall is not a route out of the park.
export const MAIN_PARK_WALL_AIR_CEILING = 12;
function withAirBarrier(colliders){
 return colliders.flatMap(collider=>{
  const b=collider.gameBounds;
  if(!b)return [collider];
  return [collider,{
   ...collider,
   id:`${collider.id}:air`,
   // From the wall's own base to the ceiling: on a hillside the stone top can be
   // well above 12 m, and a barrier hung above it would leave a gap underneath.
   gameBounds:{...b,minY:b.minY,maxY:MAIN_PARK_WALL_AIR_CEILING},
   air:true,
  }];
 });
}

export function installMainParkWall(data,wall){
 const colliders=Array.isArray(wall?.colliders)?wall.colliders:[];
 data.environment.colliders.push(...withAirBarrier(colliders));
 // Lanterns share the park's existing pooled lighting instead of adding a
 // second lighting system; the layout records where each luminaire is.
 const lights=Array.isArray(wall?.lights)?wall.lights:[];
 if(lights.length){
  data.world.parkMarket??={};
  data.world.parkMarket.lights=[...(data.world.parkMarket.lights??[]),...lights];
 }
 data.world.mainParkWall={
  url:'/assets/world-v1/main-park-wall/wall-front.glb',
  colliders:colliders.length,
  lights:lights.length,
  openingMeters:wall?.design?.openingM||14,
  lengthMeters:wall?.summary?.lengthM??null,
  closed:false,
 };
}

// The forum is the Ø28 m paving the S13 plan asks for, with the six card tables
// at r=8 m. Its walk surface and table colliders come from the same plan file as
// the mesh, so what the player stands on and what stops them do not drift apart.
export function installMainParkForum(data,forum){
 const colliders=Array.isArray(forum?.colliders)?forum.colliders:[];
 const walkSurfaces=Array.isArray(forum?.walkSurfaces)?forum.walkSurfaces:[];
 data.environment.colliders.push(...colliders);
 data.environment.walkSurfaces.push(...walkSurfaces);
 // Each brazier carries one pooled light so the plaza rim reads at night.
 const lights=Array.isArray(forum?.lights)?forum.lights:[];
 if(lights.length){
  data.world.parkMarket??={};
  data.world.parkMarket.lights=[...(data.world.parkMarket.lights??[]),...lights];
 }
 data.world.mainParkForum={
  url:'/assets/world-v1/main-park-boss/forum.glb',
  colliders:colliders.length,
  walkSurfaces:walkSurfaces.length,
  tables:forum?.tables?.length??0,
  braziers:forum?.braziers?.length??0,
  lights:lights.length,
  radiusMeters:forum?.design?.radiusM??null,
 };
}

// The lake bank in front of the boardwalk is a bare mud slope; this lays a stone
// waterline over it. It is a visual skin only - the terrain stays the walk surface
// and nothing is added to collision.
export function installMainParkShore(data,shore){
 data.world.mainParkShore={
  url:'/assets/world-v1/main-park-shore/revetment.glb',
  cells:shore?.cells?.length??0,
  bandY:[shore?.band?.low??null,shore?.band?.high??null],
 };
}

// Shop dressing: plinth, cornice and pilasters, drawn only.
export function installMainParkShopDressing(data,dressing){
 data.world.mainParkShopDressing={url:dressing?.asset??'/assets/world-v1/main-park-street/shop-dressing.glb',shops:dressing?.shops?.length??0};
}

// Main Street kerbs: a visual edge, no collision - the player steps over them.
export function installMainParkStreetKerbs(data,kerbs){
 data.world.mainParkStreet={url:kerbs?.asset??'/assets/world-v1/main-park-street/kerbs.glb',lengthM:kerbs?.summary?.lengthM??null};
}

// Ride fill lights join the same pool as the wall lanterns and braziers: they are
// candidates only, so the nearest few light up and nothing new is allocated.
export function installMainParkRideGlow(data,glow){
 const lights=Array.isArray(glow?.lights)?glow.lights:[];
 if(!lights.length)return;
 data.world.parkMarket??={};
 data.world.parkMarket.lights=[...(data.world.parkMarket.lights??[]),...lights];
 data.world.mainParkRideGlow={lights:lights.length};
}

// Plain perimeter runs (the flanks that are not the bespoke entrance front).
// A run carries its own colliders, lights and mesh URL, so a new flank is one
// record and one file, and the loop record tracks what is still open.
export function installMainParkWallRun(data,run){
 const colliders=Array.isArray(run?.colliders)?run.colliders:[];
 const lights=Array.isArray(run?.lights)?run.lights:[];
 data.environment.colliders.push(...withAirBarrier(colliders));
 if(lights.length){
  data.world.parkMarket??={};
  data.world.parkMarket.lights=[...(data.world.parkMarket.lights??[]),...lights];
 }
 data.world.mainParkWall??={url:'/assets/world-v1/main-park-wall/wall-front.glb',colliders:0,lights:0,closed:false};
 const id=run?.design?.id??run?.segments?.[0]?.id??'run';
 const url=run?.asset??`/assets/world-v1/main-park-wall/${id==='west-1'?'perimeter-west':id}.glb`;
 data.world.mainParkWall.runs=[...(data.world.mainParkWall.runs??[]),{
  id,url,lengthM:run?.design?.lengthM??run?.summary?.lengthM??null,colliders:colliders.length,lights:lights.length,
  remainingRuns:run?.summary?.remainingRuns??[],
 }];
 data.world.mainParkWall.closed=!!run?.summary?.closedLoop;
 return data.world.mainParkWall;
}

export function createMainParkRoom(walletBook={balances:new Map(),receipts:new Map(),transaction:fn=>fn()}){
 return {economy:createParkEconomy({wallets:walletBook.balances}),walletBook,walletSeats:new Map(),boss:createParkBoss()};
}

export function openMainParkWallet(room,id,token,newToken){
 const reusable=typeof token==='string'&&room.economy.wallets.has(token)&&![...room.walletSeats.values()].includes(token);
 const key=reusable?token:newToken();
 openParkWallet(room.economy,key);
 room.walletSeats.set(id,key);
}

export function privateMainParkState(room,id,time,welcome=false){
 const token=room.walletSeats.get(id);
 const parkBoss=publicParkBoss(room.boss,id,time);
 parkBoss.lastReceipt=room.walletBook.receipts.get(token)??null;
 return {
  parkBalance:parkBalance(room.economy,token),parkBoss,
  ...(welcome?{parkWalletToken:token}:{}),
 };
}

export function canUseBossCourt(player,host,time){
 return player?.mode==='walk'&&!player.ride&&!(player.giantUntil>time)&&worldDistance(host.position,player.position)<=hostRadius;
}

export function handleMainParkBoss(room,player,host,message,time){
 if(message.action!=='leave'&&!canUseBossCourt(player,host,time))return {error:'请先到中央擂台旁，再报名或出牌。'};
 const charge=(ids,fee)=>room.walletBook.transaction(()=>{
  const paid=new Map(ids.map(id=>[id,room.walletSeats.get(id)]));
  if(!ids.every(id=>canUseBossCourt(room.players.get(id),host,time)&&parkBalance(room.economy,paid.get(id))>=fee))return false;
  for(const key of paid.values())spendParkCoins(room.economy,key,fee);
  const gameId=message.gameId;
  function settle(outcomes){
   const eligible=outcomes.filter(row=>paid.has(row.id));
   const payouts=room.walletBook.transaction(()=>eligible.map(({id,outcome})=>{
    const key=paid.get(id);
    const amount=outcome==='win'?fee*2:outcome==='draw'?fee:0;
    if(amount&&creditParkCoins(room.economy,key,amount)===null)throw new Error('Could not settle a paid park wallet');
    const receipt={gameId,outcome,fee,amount};
    room.walletBook.receipts.set(key,receipt);
    return {id,...receipt};
   }));
   for(const row of payouts)paid.delete(row.id);
   return payouts;
  }
  return {settle};
 });
 return parkBossAction(room.boss,player.id,message,{time,charge});
}

export function collectMainParkPickup(room,player,id,{time,dayMode,environment,command}){
 if(player.ride||player.mode==='swim')return {error:'请靠近后下车或上岸再拾取。'};
 if(room.economy.pickups.get(id)?.kind==='ghost'&&(player.action?.endAt>time||player.fishing&&player.fishing.phase!=='stowed'||player.mode==='dive'))return {error:'请先收势或回到水面，再捕捉幽灵。'};
 return collectParkPickup(room.economy,room.walletSeats.get(player.id),id,{position:player.position,time,night:dayMode==='night',command,environment});
}
