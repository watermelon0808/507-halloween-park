import {worldDistance} from './game-rules.js';
import {collectParkPickup,createParkEconomy,openParkWallet,parkBalance,parkRidePrice,spendParkCoins,PARK_START_COINS} from './park-economy.js';
import {createParkBoss,parkBossAction,publicParkBoss,PARK_BOSS_HOST_ID} from './park-boss.js';

const hostRadius=4.5;
export const MAIN_PARK_INDOOR_PRICE=2;
const toPoint=([x,y,z])=>({x,y,z});

export function installMainParkMarket(data,layout){
 const folder='/assets/world-v1/main-park-boss';
 const host=toPoint(layout.steward);
 data.world.parkMarket={
  court:{url:folder+'/court.glb',position:toPoint(layout.origin)},
  pickups:folder+'/pickups.glb',
  lights:layout.lights??[],
  startCoins:PARK_START_COINS,
  indoorPrice:MAIN_PARK_INDOOR_PRICE,
  ridePrices:Object.fromEntries(Object.keys(data.rideDefs).map(id=>[id,parkRidePrice(id)])),
 };
 data.world.park.destinations.push({
  id:'park:boss-court',regionId:'common',name:'中央擂台',position:[host.x,host.y,host.z+3.1],yaw:0,
  description:'六种桌游，满员后每人支付 100 游园币开局。',
 });
 data.npcs.push({
  id:PARK_BOSS_HOST_ID,regionId:'common',role:'park-boss',name:'中央擂台',
  position:host,interactionRadius:hostRadius,prompt:'查看中央擂台',visibleNPC:false,
 });
 data.environment.colliders.push(...layout.colliders);
 data.environment.walkSurfaces.push(...layout.walkSurfaces);
 data.environment.quickParkActions=true;
 const guide=data.npcs.find(npc=>npc.id==='park-arrival-host');
 if(guide){
  guide.brief='欢迎来到暮光乐园。目前开放暮光大街、月湖和主院区设施。沿着主街往前走，可以从湖畔支路到中央擂台。';
  guide.details='入园赠送 100 游园币。靠近散落的金币或夜间幽灵后按 E，成功钓到鱼也能挣 1 币。设施票价可在地图查看，擂台凑齐人数后每人支付 100 币。';
 }
 data.world.build=data.world.mainParkBuild??'20261124-MAIN-01';
}

export function createMainParkRoom(){
 return {economy:createParkEconomy(),walletSeats:new Map(),boss:createParkBoss()};
}

export function openMainParkWallet(room,id,token,newToken){
 const reusable=typeof token==='string'&&room.economy.wallets.has(token)&&![...room.walletSeats.values()].includes(token);
 const key=reusable?token:newToken();
 openParkWallet(room.economy,key);
 room.walletSeats.set(id,key);
}

export function privateMainParkState(room,id,time,welcome=false){
 const token=room.walletSeats.get(id);
 return {
  parkBalance:parkBalance(room.economy,token),parkBoss:publicParkBoss(room.boss,id,time),
  ...(welcome?{parkWalletToken:token}:{}),
 };
}

export function canUseBossCourt(player,host,time){
 return player?.mode==='walk'&&!player.ride&&!(player.giantUntil>time)&&worldDistance(host.position,player.position)<=hostRadius;
}

export function handleMainParkBoss(room,player,host,message,time){
 if(message.action!=='leave'&&!canUseBossCourt(player,host,time))return {error:'请先到中央擂台旁，再报名或出牌。'};
 const charge=(ids,fee)=>{
  if(!ids.every(id=>canUseBossCourt(room.players.get(id),host,time)&&parkBalance(room.economy,room.walletSeats.get(id))>=fee))return false;
  for(const id of ids)spendParkCoins(room.economy,room.walletSeats.get(id),fee);
  return true;
 };
 return parkBossAction(room.boss,player.id,message,{time,charge});
}

export function collectMainParkPickup(room,player,id,{time,dayMode,environment}){
 if(player.ride||player.mode==='swim')return {error:'请靠近后下车或上岸再拾取。'};
 return collectParkPickup(room.economy,room.walletSeats.get(player.id),id,{position:player.position,time,night:dayMode==='night',environment});
}
