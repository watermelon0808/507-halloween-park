import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import crypto from 'node:crypto';
import {gzipSync,brotliCompressSync,constants as zlibConstants} from 'node:zlib';
import {WebSocketServer,WebSocket} from 'ws';
import {WORLD_LIMITS,WORLD_SPAWN,createWorldPlayer,advanceWorldPlayerToTime,getWorldInputLease,validateWorldInput,startWorldAction,createWorldAction,changeWorldAppearance,forceWorldTravel,getWorldSurface,resolveWorldStep,worldDistance,isWorldPoint,isWorldJumpRequestId,getBeijingDayMode,getNightFireworkSlot,getRideSeatPose,worldPathLength,normalizeWorldDirection,worldLookDirection,traceWorldRay} from './src/world-v1/game-rules.js';
import {createDistinctRegionChallenge,advanceDistinctRegionChallenge} from './src/world-v1/distinct-region-challenges.js';
import {createAcademyAdventure,advanceAcademyAdventure,interactAcademyAdventure,publicAcademyAdventure} from './src/world-v1/academy-adventure.js';
import {createForestAdventure,advanceForestAdventure,interactForestAdventure,publicForestAdventure} from './src/world-v1/forest-adventure.js';
import {createElementCombat,advanceElementCombat,publicElementCombat} from './src/world-v1/element-combat.js';
import {createNamedNPCs,advanceNamedNPCs,interactNamedNPC,publicNamedNPCs} from './src/world-v1/named-npcs.js';
import {createParkActivities,advanceParkActivities,interactParkActivity,publicParkActivities} from './src/world-v1/park-activities.js';
import {completeRoofColliders} from './src/world-v1/roof-collision.js';
import {createCharacterCollision} from './src/world-v1/character-collision.js';
import {createWorldNPCs,interactWorldNPC,advanceWorldQuest,applyWorldTransit} from './src/world-v1/npcs.js';
import {WORLD_V1_DATA as D,getWaterFootprint,getWaterVolume} from './src/world-v1/terrain-rules.js';
import {getWorldEnvironment} from './src/world-v1/environment.js';
import {usesAuthoredBroom} from './src/world-v1/day-visitor-profiles.js';
import {getScheduledParade,createHostParade} from './src/world-v1/parade-rules.js';
import {scheduleInputEdge,trimInputHistory} from './src/world-v1/input-edges.js';
import {emptyRideCycle,emptyShowPose,queuedRideFor} from './src/world-v1/ride-display.js';
import {withMainParkRidePlayback} from './src/world-v1/ride-playback.js';
import {withCoasterPlayback} from './src/world-v1/coaster-playback.js';
import {recordVisitorProgress} from './src/world-v1/region-location.js';
import {createLakeShow,interactLakeShow,advanceLakeShow,publicLakeShow,lakeNightFireworks} from './src/world-v1/lake-show.js';
import {playerStateForViewer,remoteWorldPlayer,withinWorldView} from './src/world-v1/player-wire.js';
import {buildParkCastConfig,createParkCast,advanceParkCast,publicParkCast,interactParkCast} from './src/world-v1/park-cast.js';
import {createIndoorGames,advanceIndoorGames,interactIndoorGame,publicIndoorGames} from './src/world-v1/indoor-games.js';
import {createIndoorGamesG,advanceIndoorGamesG,interactIndoorGameG,isInsideIndoorG,publicIndoorGamesG} from './src/world-v1/indoor-games-g.js';
import {buildQuidditchFConfig,createQuidditchF,commandQuidditchF,advanceQuidditchF,publicQuidditchF,isInQuidditchF} from './src/world-v1/quidditch-f.js';
import {applyMainParkScope,isClosedMainParkDestination,isMainParkPosition,MAIN_PARK_CLOSED_NOTICE} from './src/world-v1/main-park-scope.js';
import {MAIN_PARK_PACK_FILES,MAIN_PARK_CONSTRUCTION_PREVIEW_FILES,registerMainParkPacks} from './src/world-v1/main-park-layout.js';
import { WARDROBE_TAILOR, isInsideWardrobe, normalizeWardrobe } from './src/world-v1/wardrobe.js';
import {isFairyAppearance} from './src/world-v1/wardrobe-guests.js';
import {siteMainWardrobe} from './src/world-v1/wardrobe-placement.js';
import {siteConstructionEntrance} from './src/world-v1/main-park-construction-entrance.js';
import {sitePlayableMainStreet} from './src/world-v1/playable-main-street.js';
import {registerHighlandExhibits} from './src/world-v1/highland-plan.js';
import {publicInviteOrigin} from './src/world-v1/invite.js';

import {advanceParkEconomy,parkPickupSnapshot,parkBalance,parkRidePrice,spendParkCoins,creditParkCoins} from './src/world-v1/park-economy.js';
import {advanceParkBoss,removeParkBossPlayer,PARK_BOSS_HOST_ID} from './src/world-v1/park-boss.js';
import {installMainParkStaff} from './src/world-v1/main-park-staff.js';
import {installMainParkMarket,installMainParkWall,installMainParkForum,installMainParkShore,installMainParkRideGlow,installMainParkStreetKerbs,installMainParkShopDressing,installMainParkWallRun,createMainParkRoom,openMainParkWallet,privateMainParkState,canUseBossCourt,handleMainParkBoss,collectMainParkPickup,MAIN_PARK_INDOOR_PRICE} from './src/world-v1/main-park-service.js';

const ROOT=path.dirname(fileURLToPath(import.meta.url));
const gatePreviewDirectory='assets/world-v1/main-park-construction/entrance/';
const gatePreviewManifest=gatePreviewDirectory+'tripo-gate-preview-v03.json';
const gatePreviewVisual=gatePreviewDirectory+'tripo-gate-v03.glb';
const gatePreviewPhysics=gatePreviewDirectory+'tripo-gate-collision-v03.json';
const flightPreviewManifest='assets/world-v1/main-park-construction/dressing/tripo-flight-ring-preview-v02.json';
const flightPreviewVisual='assets/world-v1/main-park-construction/dressing/tripo-flight-ring-v02.glb';
const constructionPreviewFiles=new Set([gatePreviewManifest,gatePreviewVisual,gatePreviewPhysics,flightPreviewManifest,flightPreviewVisual]);
const MAX_STATE_BACKLOG=256*1024;
const TRANSPORT_LIVENESS_MS=15000;
const RIDE_TICKET_WINDOW=120;
const json=p=>{try{return JSON.parse(fs.readFileSync(path.join(ROOT,p),'utf8').replace(/^\uFEFF/,''));}catch{return null;}};
const sha256=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function checkedPreviewVisual(record,location){
  if(record?.url!=='/'+location)throw new Error('预览模型路径登记不一致');
  const asset=fs.readFileSync(path.join(ROOT,location));
  if(asset.length!==record.bytes||sha256(asset)!==record.sha256)throw new Error('模型摘要不匹配');
}
function loadGatePreview(){
  const preview=json(gatePreviewManifest);
  try{
    if(preview?.asset?.url!=='/'+gatePreviewVisual||preview?.collision?.url!=='/'+gatePreviewPhysics||
        preview.collision.modelSha256!==preview.asset.sha256||!Array.isArray(preview.lightMarkers))throw new Error('预览登记不完整');
    checkedPreviewVisual(preview.asset,gatePreviewVisual);
    const physics=fs.readFileSync(path.join(ROOT,gatePreviewPhysics));
    if(sha256(physics)!==preview.collision.sha256)throw new Error('碰撞摘要不匹配');
    const {colliders}=JSON.parse(physics);
    if(!Array.isArray(colliders)||!colliders.length||colliders.length!==preview.collision.count)throw new Error('碰撞记录不完整');
    return {...preview,colliders};
  }catch(error){throw new Error('V03 月蚀门楼预览校验失败：'+error.message,{cause:error});}
}
function loadFlightPreview(){
  try{
    const preview=json(flightPreviewManifest);
    checkedPreviewVisual(preview?.asset,flightPreviewVisual);
    if(!Array.isArray(preview.center)||preview.center.length!==3||!preview.center.every(Number.isFinite)||
        !(preview.measuredClearDiameter>=9.2)||preview.retainNightParticles!==true)throw new Error('飞行环尺寸登记不完整');
    return preview;
  }catch(error){throw new Error('V02 飞行环预览校验失败：'+error.message,{cause:error});}
}
const send=(ws,v)=>{if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(v));};
const zero=p=>({seq:p.lastSeq<0?0:p.lastSeq,forward:0,strafe:0,lift:0,yaw:p.yaw,pitch:p.pitch,sprint:false});
const movingInput=v=>v&&Math.abs(v.forward)+Math.abs(v.strafe)+Math.abs(v.lift)>0;
const inputLease=s=>getWorldInputLease(s.transportRttMs,s.heldInputGapSeconds);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.css':'text/css; charset=utf-8','.glb':'model/gltf-binary','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.ogg':'audio/ogg','.m4a':'audio/mp4','.wasm':'application/wasm'};
const parkFiles=new Set(['skeleton-soldier.glb','broom-v1.glb','fishing-action-props.glb']);
function encodingOrder(req){
  const qualities=new Map();
  for(const item of(req.headers['accept-encoding']??'').split(',')){
    const[token,...params]=item.trim().toLowerCase().split(';');if(!token)continue;let q=1;
    for(const param of params){const match=/^\s*q\s*=\s*(.*?)\s*$/.exec(param);if(match)q=/^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(match[1])?Number(match[1]):0;}
    qualities.set(token,Math.min(qualities.get(token)??1,q));
  }
  const entries=['br','gzip'].map((id,index)=>({id,q:qualities.get(id)??qualities.get('*')??0,index})).filter(e=>e.q>0),identity=qualities.get('identity')??(qualities.get('*')===0?0:1);
  // Implicit identity is the fallback; an explicitly weighted identity can
  // outrank a compressed representation. Explicit q=0 always stays excluded.
  if(identity>0)entries.push({id:'identity',q:qualities.has('identity')?identity:-1,index:2});
  return entries.sort((a,b)=>b.q-a.q||a.index-b.index).map(e=>e.id);
}
function byteRange(header,size){
  const match=/^bytes=(\d*)-(\d*)$/.exec(header.trim());if(!match||(!match[1]&&!match[2]))return null;
  const first=match[1]?Number(match[1]):null,last=match[2]?Number(match[2]):null;
  if(!size||(first!==null&&!Number.isSafeInteger(first))||(last!==null&&!Number.isSafeInteger(last)))return{unsatisfiable:true};
  const start=first===null?Math.max(0,size-last):first,end=first===null?size-1:Math.min(last??size-1,size-1);
  return start>=size||start>end||last===0&&first===null?{unsatisfiable:true}:{start,end};
}
export function resolveWorldParadeLeader(world,npcs){const id=world?.spirits?.leaderNpcId;return typeof id==='string'&&npcs.some(n=>n.id===id&&n.visibleNPC!==false)?id:null;}
export function projectWorldPhysicsForWire(environment){
  // Native authoring coordinates duplicate the exact exported game coordinates.
  // Remove only these known redundant fields; retain unknown future rules.
  const result={};for(const key of ['colliders','dayColliders','nightColliders'])result[key]=(environment[key]??[]).map(({nativeBounds,...collider})=>collider);
  for(const key of ['walkSurfaces','dayWalkSurfaces','nightWalkSurfaces'])result[key]=(environment[key]??[]).map(({nativeVertices,...surface})=>surface);return result;
}
function staticFile(raw,{sidecar=false}={}){
  let p;try{p=decodeURIComponent(raw.split('?')[0]);}catch{return null;}if(p.includes('\0')||p.includes('\\')||p.split('/').some(s=>s==='..'||s==='.')||p.includes(':'))return null;
  if(!sidecar&&/\.(?:gz|br)$/i.test(p))return null;
  if(p==='/')p='/public/world-v1.html';let relative,base;
  if(p.startsWith('/public/')){relative=p.slice(1);base='public';}
  else if(p.startsWith('/src/')){relative=p.slice(1);base='src';}
  else if(p.startsWith('/assets/world-v1/')){relative=p.slice(1);base='assets/world-v1';}
  else if(p.startsWith('/assets/park/')&&parkFiles.has(p.slice('/assets/park/'.length).replace(/\.gz$/,''))){relative=p.slice(1);base='assets/park';}
  else if(p.startsWith('/vendor/three/build/')){relative='node_modules/three/build/'+p.slice('/vendor/three/build/'.length);base='node_modules/three/build';}
  else if(p.startsWith('/vendor/three/examples/jsm/')){relative='node_modules/three/examples/jsm/'+p.slice('/vendor/three/examples/jsm/'.length);base='node_modules/three/examples/jsm';}
  else return null;
  try{const real=fs.realpathSync(path.join(ROOT,relative)),root=fs.realpathSync(path.join(ROOT,base)),r=path.relative(root,real);if(r.startsWith('..')||path.isAbsolute(r)||!fs.statSync(real).isFile())return null;return real;}catch{return null;}
}
function loadWorld(mainParkOnly,constructionPreview){
  const manifest=json('assets/world-v1/world.json'),layouts={};for(const id of ['common','sky','forest','underground','ocean','academy','ancient','anime']){const fromManifest=Array.isArray(manifest?.regions)?manifest.regions.find(r=>r.id===id):manifest?.regions?.[id];layouts[id]=fromManifest?.colliders?fromManifest:json(`assets/production/world-v1/regions/${id}/layout.json`);}
  const world=manifest??{version:'1.0-dev',regions:Object.values(layouts).filter(Boolean)},worldColliders=Object.values(layouts).filter(Boolean).flatMap(l=>l.colliders??[]),walkSurfaces=Object.values(layouts).filter(Boolean).flatMap(l=>l.walkSurfaces??[]);
  worldColliders.push(...(json('assets/world-v1/terrain-extra-colliders.json')?.boxes??[]));
  worldColliders.push(...(manifest?.practicals?.colliders??[]));
  worldColliders.push(...(manifest?.corrections?.colliders??[]));walkSurfaces.push(...(manifest?.corrections?.walkSurfaces??[]));
  for(const id of manifest?.seasonal?['seasonal']:['festival','icons']){worldColliders.push(...(manifest?.[id]?.colliders??[]));walkSurfaces.push(...(manifest?.[id]?.walkSurfaces??[]));}
  worldColliders.push(...(manifest?.photoProps?.colliders??[]));
  const quidditchArt=manifest?.quidditch?.art??manifest?.['quidditch-f']??json('assets/production/world-v1/quidditch-f/layout.json');
  if(quidditchArt){world.quidditch={...(world.quidditch??{}),assetId:'quidditch-f',art:quidditchArt};world['quidditch-f']??=quidditchArt;}
  const componentIds=[...(manifest?.park?.components??[]),...(manifest?.life?.components??[]),...(manifest?.streets?.components??[]),...(manifest?.adventures?.components??[]),manifest?.academyAdventure?.assetId,manifest?.forestAdventure?.assetId,world.quidditch?.assetId,...Object.values(world.indoorGamesG?.assetIds??{})];
  if(mainParkOnly)siteMainWardrobe(world);
  const architecture=[...new Set(componentIds.filter(Boolean))].map(id=>world[id]??(id===manifest?.academyAdventure?.assetId?manifest.academyAdventure.art:id===manifest?.forestAdventure?.assetId?manifest.forestAdventure.art:null)).filter(Boolean);
  for(const layout of architecture){worldColliders.push(...(layout.colliders??[]));walkSurfaces.push(...(layout.walkSurfaces??[]));}
  const ridePack=json('assets/world-v1/rides/layout.json'),rideDefs=ridePack?.rides??{};
  if(mainParkOnly){
    const files=constructionPreview?[...MAIN_PARK_PACK_FILES,...MAIN_PARK_CONSTRUCTION_PREVIEW_FILES]:MAIN_PARK_PACK_FILES;
    registerMainParkPacks(world,rideDefs,files.map(json),{openCarouselAccess:!constructionPreview});
    if(!constructionPreview)registerHighlandExhibits(world,worldColliders,walkSurfaces,
      json('assets/world-v1/main-park-construction/highland/layout.json'),json('assets/world-v1/highland-access-004/layout.json'));
    worldColliders.push(...(world.mainParkPaths?.colliders??[]),...(world.mainParkLandscape?.colliders??[]));
    walkSurfaces.push(...(world.mainParkPaths?.walkSurfaces??[]));
    // The lake boardwalk is the darkest walking route after dusk: its rail lanterns
    // were authored at 12 cd over 6.5 m, which leaves lit posts with a black deck
    // between them. Lift those lanterns only, and only at night, rather than adding
    // more luminaires to the pool.
    for(const light of world.mainParkPaths?.lights??[]){
      if(!/^moon-walk-lantern/.test(light.id??''))continue;
      light.candela=Math.round((light.candela??12)*1.45);
      light.range=+((light.range??6.5)*1.28).toFixed(1);
    }
    const constructionRoutes=constructionPreview&&json('assets/world-v1/main-park-construction/routes/layout.json');
    if(constructionRoutes){
      const {colliders,walkSurfaces:surfaces,lightMarkers,eastDining,waterOutlook}=constructionRoutes;
      worldColliders.push(...colliders);
      walkSurfaces.push(...surfaces);
      world['construction-routes']={lightMarkers};
      world.park.destinations.push(
        {id:'park:moon-tea',regionId:'common',name:'月茶露台',position:[eastDining[0]-6,eastDining[1],eastDining[2]+3],yaw:0},
        {id:'park:east-outlook',regionId:'common',name:'东岸水幕观景台',position:waterOutlook,yaw:0},
      );
    }
  }
  delete world.entranceExhibits;
  if(!mainParkOnly&&world.park?.wardrobe){
    world.park.wardrobe={...world.park.wardrobe,position:[...WARDROBE_TAILOR],customizationReady:true};
    const stop=world.park.destinations?.find(d=>d.id==='wardrobe');
    if(stop)Object.assign(stop,{position:[-39,4.025,34],yaw:.78,brief:'走进入口左侧，在月影裁缝处更换人物、套装和配饰。'});
  }
  // Ride support and guard geometry must join the same physics catalog as
  // scenery; loading the visible GLB alone does not block free movement.
  for(const ride of Object.values(rideDefs)){worldColliders.push(...(ride.staticColliders??[]));walkSurfaces.push(...(ride.walkSurfaces??[]));}
  const phaseLayers=[manifest?.seasonal,...architecture].filter(Boolean);
  const environment={colliders:worldColliders,walkSurfaces,rides:rideDefs,dayColliders:phaseLayers.flatMap(l=>l.dayColliders??[]),nightColliders:phaseLayers.flatMap(l=>l.nightColliders??[]),dayWalkSurfaces:phaseLayers.flatMap(l=>l.dayWalkSurfaces??[]),nightWalkSurfaces:phaseLayers.flatMap(l=>l.nightWalkSurfaces??[])};
  // Shallow final paving is an authored support. Reproject walking endpoints
  // and routes together: waiting at the entrance must not change its height.
  // Real seat/eye samples and animation timing remain unmodified.
  for(const ride of Object.values(rideDefs)){
    const b=ride.boarding;if(!b)continue;const project=raw=>{const p=Array.isArray(raw)?{x:raw[0],y:raw[1],z:raw[2]}:raw,h=getWorldSurface(p,environment,.16);return h&&h.height>p.y&&h.height-p.y<=.16?{...p,y:h.height}:{...p};};
    if(b.entrance)b.entrance=project(b.entrance);if(b.exit)b.exit=project(b.exit);
    if(b.path)b.path=b.path.map(project);if(b.exitPath)b.exitPath=b.exitPath.map(project);
    for(const paths of [b.paths,b.exitPaths])if(paths)for(const key of Object.keys(paths))paths[key]=paths[key].map(project);
  }
  const npcs=createWorldNPCs({layouts,rides:rideDefs,park:world.park});for(const n of npcs){if(n.role==='wind-ring')continue;const ground=getWorldSurface(n.position,environment);if(ground)n.position.y=ground.height;}
  if(world.lakeLife?.fishingNPCPosition){const fisher=npcs.find(n=>n.id==='moon-fisher');if(fisher)fisher.position={...world.lakeLife.fishingNPCPosition};}
  if(quidditchArt){
    const config=buildQuidditchFConfig({environment,layout:quidditchArt});
    npcs.push({id:'academy-quidditch',name:'镜湖飞行赛裁判',regionId:'academy',role:'quidditch-referee',position:{...config.referee},interactionRadius:4.5,visibleNPC:true,accent:0xc3a275,brief:'镜湖上空的三对三飞行赛：每队一名找球手、两名攻守手；单人可由嘉宾补位。投环10分，飞贼50分并结束，五分钟到时允许平局。'});
    world.park??={};world.park.destinations??=[];
    if(!world.park.destinations.some(d=>d.id==='quidditch:mirror-lake'))world.park.destinations.push({id:'quidditch:mirror-lake',name:'镜湖飞行赛 · 岸边裁判',regionId:'academy',assetId:'quidditch-f',position:[config.landing.x,config.landing.y,config.landing.z],yaw:Math.PI/4,description:'1–6人，嘉宾补位；先报名，再骑扫帚飞入真实三维球场。'});
  }
  for(const d of world.namedNPCs?.characters||[])npcs.push({id:d.id,characterId:d.id,assetId:d.assetId,name:d.name,regionId:d.regionId,role:'named-character',position:{...d.home},height:d.height,interactionRadius:d.id==='hagrid'?3.5:3.2,visibleNPC:true});
  const h=world.namedNPCs?.characters?.find(d=>d.id==='hagrid');if(h)npcs.push({id:'hagrid-creature',characterId:'hagrid',assetId:h.assetId,isCreature:true,name:'微翼幼兽',regionId:'academy',role:'named-character',position:{...h.creaturePosition},height:.65,interactionRadius:2.5,visibleNPC:true});
  const pads=world['life-common']?.featureMarkers?.filter(m=>m.kind==='duet-pad')||[];
  for(const m of pads){const p=m.game||m.position;npcs.push({id:m.id==='duet-left'?'lake-duet-left':'lake-duet-right',name:'双人共鸣钟 · '+(m.id==='duet-left'?'月':'星'),regionId:'common',role:'park-activity',position:Array.isArray(p)?{x:p[0],y:p[1],z:p[2]}:p,interactionRadius:1.8,visibleNPC:false});}
  const assets=manifest?.assets??{terrain:'/assets/world-v1/terrain-base.glb',structures:'/assets/world-v1/terrain-structures.glb',water:'/assets/world-v1/terrain-water.glb',vfx:'/assets/world-v1/vfx.glb',skeleton:'/assets/park/skeleton-soldier.glb',broom:'/assets/park/broom-v1.glb',fishing:'/assets/park/fishing-action-props.glb'};
  return{world,assets,layouts,worldColliders,walkSurfaces,rideDefs,environment,npcs};
}
export async function createWorldV1Server({port=8790,host='0.0.0.0',now=()=>Date.now()/1000,parkScope='full',constructionPreview=false,walletDb=process.env.WORLD_V1_WALLET_DB,onTick}={}){
  if(!Number.isInteger(port)||port<0||port>65535||typeof now!=='function'||!['main','full'].includes(parkScope)||onTick!==undefined&&typeof onTick!=='function')throw new TypeError('Invalid server options');
  const mainParkOnly=parkScope==='main';
  const gatePreview=mainParkOnly&&constructionPreview?loadGatePreview():null;
  const loadedWorld=loadWorld(mainParkOnly,constructionPreview),data=mainParkOnly?applyMainParkScope(loadedWorld):loadedWorld,rooms=new Map(),sessions=new Map(),serverInstanceId=crypto.randomUUID();
  // Nearby avatars and room fields repeat across frames. Reuse the negotiated
  // compression window on each connection to shrink that wire cost.
  const wss=new WebSocketServer({noServer:true,maxPayload:8192,perMessageDeflate:{
    zlibDeflateOptions:{level:1,memLevel:6},concurrencyLimit:8,clientNoContextTakeover:true
  }});
  let lastTime=now();if(!Number.isFinite(lastTime))throw new TypeError('now must return epoch seconds');
  if(mainParkOnly){
    const layout=json('assets/world-v1/main-park-boss/layout.json');
    if(!layout)throw new Error('Main park market layout is missing');
    const entrance=json('assets/world-v1/main-park-construction/entrance/layout.json');
    if(gatePreview&&!entrance)throw new Error('V03 月蚀门楼预览缺少入口布局');
    if(entrance)siteConstructionEntrance(data,entrance,gatePreview,{gameEntrance:!constructionPreview});
    if(!constructionPreview){
      sitePlayableMainStreet(data);
      data.world.mainParkBuild=data.world.publicGameOrigin?data.world.build:'20261204-507-10PLAY-CHAR001-LOCAL';
      data.world.inviteConfigUrl='/api/classroom-invite';
    }
    const dressing=constructionPreview&&json('assets/world-v1/main-park-construction/dressing/layout.json');
    if(dressing?.assets){
      data.world.constructionDressing=true;
      data.world.constructionFlightRing=loadFlightPreview();
    }
    if(constructionPreview){data.world.constructionPreview=true;data.world.mainParkBuild='20261202-V5-GEOMETRY-REVIEW';}
    installMainParkMarket(data,layout);
    const wall=json('assets/world-v1/main-park-wall/layout.json');
    if(wall)installMainParkWall(data,wall);
    const westRun=json('assets/world-v1/main-park-wall/perimeter-west.json');
    if(westRun)installMainParkWallRun(data,westRun);
    const northRun=json('assets/world-v1/main-park-wall/perimeter-north.json');
    if(northRun)installMainParkWallRun(data,northRun);
    const eastRun=json('assets/world-v1/main-park-wall/perimeter-east.json');
    if(eastRun)installMainParkWallRun(data,eastRun);
    const west2Run=json('assets/world-v1/main-park-wall/perimeter-west2.json');
    if(west2Run)installMainParkWallRun(data,west2Run);
    const streetKerbs=json('assets/world-v1/main-park-street/kerbs.json');
    if(streetKerbs)installMainParkStreetKerbs(data,streetKerbs);
    const shopDressing=json('assets/world-v1/main-park-street/shop-dressing.json');
    if(shopDressing)installMainParkShopDressing(data,shopDressing);
    const forum=json('assets/world-v1/main-park-boss/forum.json');
    if(forum)installMainParkForum(data,forum);
    const shore=json('assets/world-v1/main-park-shore/revetment.json');
    if(shore)installMainParkShore(data,shore);
    const rideGlow=json('assets/world-v1/main-park-ride-glow/layout.json');
    if(rideGlow)installMainParkRideGlow(data,rideGlow);
    for(const [id,def] of Object.entries(data.rideDefs)){
      const playback=id==='coaster'?withCoasterPlayback(def,data.environment):withMainParkRidePlayback(id,def);
      data.rideDefs[id]={...playback,idleAtStation:true,emptyShow:id};
    }
    data.environment.rides=data.rideDefs;
    if(!constructionPreview){
      installMainParkStaff(data);
      // Shop footprints have now been translated to the playable street.
      const solids=[...data.environment.colliders,...completeRoofColliders(data.world)];
      data.environment={...data.environment,colliders:solids};
      data.worldColliders=solids;
    }
  }
  data.environment.authoredBroom=usesAuthoredBroom(data.world.dayVisitorActionProfile);
  const walletStore=mainParkOnly?(await import('./src/world-v1/park-wallet-store.mjs')).createParkWalletStore(walletDb):null;
  const bossHost=data.npcs.find(npc=>npc.id===PARK_BOSS_HOST_ID);
  const paradeLeaderNpcId=resolveWorldParadeLeader(data.world,data.npcs);
  const castConfig=buildParkCastConfig(data.world,data.environment);
  const castIds=(data.world.paradeCast?.characters||[]).map(d=>d.id),castRouteSeconds=castIds.length>48?230:184,castStagger=castIds.length>48?1.1:.5,castDuration=castIds.length?Math.ceil(castRouteSeconds+Math.max(0,castIds.length-1)*castStagger+12)+22:210;
  function castParade(event){if(event&&castIds.length){event.castIds=castIds;event.mainstreetCastIds=castIds.filter(id=>['noface','nyanko','hagrid'].includes(id)||castConfig.characters.some(d=>d.id===id&&d.paradePlacement==='mainstreet'));event.participantCount=castIds.length;event.duration=castDuration;event.routeSeconds=castRouteSeconds;event.staggerSeconds=castStagger;event.formationSeconds=12;event.mainSeconds=castDuration-event.openingSeconds-22;event.finaleSeconds=22;}return event;}
  const clock=()=>{const n=now();if(Number.isFinite(n)&&n>=lastTime)lastTime=n;return lastTime;};
  const catalogWorld={...data.world,regions:Object.values(data.world.regions).map(({colliders,walkSurfaces,...region})=>region)};
  for(const id of new Set([...(data.world.park?.components??[]),...(data.world.life?.components??[]),...(data.world.streets?.components??[]),...(data.world.adventures?.components??[]),data.world.academyAdventure?.assetId,data.world.forestAdventure?.assetId,data.world.quidditch?.assetId,...Object.values(data.world.indoorGamesG?.assetIds??{})].filter(Boolean))){if(!data.world[id])continue;const{colliders,walkSurfaces,dayColliders,nightColliders,dayWalkSurfaces,nightWalkSurfaces,...appearance}=data.world[id];catalogWorld[id]=appearance;}
  // Source cutting/audit data and duplicate room routes are not renderer data.
  // Authoritative physics and full production manifests remain unchanged.
  for(const p of data.world.indoorGamesG?.patches??[]){const d=data.world[p.newAssetId];if(d)catalogWorld[p.newAssetId]={id:p.newAssetId,runtime:d.runtime,source:d.source,sourceSha256:d.sourceSha256,runtimeSha256:d.runtimeSha256};}
  if(catalogWorld.indoorGamesG){const d=catalogWorld.indoorGamesG,{rooms:duplicateRooms,...art}=d.art;catalogWorld.indoorGamesG={...d,art,rooms:d.rooms.map(({verifiedRoute,routeNative,accessRouteNative,...r})=>r)};for(const id of Object.values(d.assetIds??{}))if(catalogWorld[id]){const{rooms,...appearance}=catalogWorld[id];catalogWorld[id]=appearance;}}
  const wire=projectWorldPhysicsForWire(data.environment),apiPlain=Buffer.from(JSON.stringify({version:'1.0-dev',serverInstanceId,world:catalogWorld,assets:data.assets,npcs:data.npcs,worldColliders:wire.colliders,walkSurfaces:wire.walkSurfaces,dayColliders:wire.dayColliders,nightColliders:wire.nightColliders,dayWalkSurfaces:wire.dayWalkSurfaces,nightWalkSurfaces:wire.nightWalkSurfaces,rideDefs:data.rideDefs,limits:WORLD_LIMITS,serverTime:clock()})),apiGzip=gzipSync(apiPlain,{level:6}),apiBrotli=brotliCompressSync(apiPlain,{params:{[zlibConstants.BROTLI_PARAM_QUALITY]:5}});
  const roomBodies=new WeakMap();
  function collisionsFor(room,time){
    if(!mainParkOnly)return;
    let index=roomBodies.get(room);
    if(!index){
      index=createCharacterCollision(data.world,data.npcs);
      index.update(room.players.values(),Object.values(room.namedNPCs),room.cast.states.values(),time,getBeijingDayMode(time,room.dayMode)==='night'?room.parade:null);
      roomBodies.set(room,index);
    }
    return index;
  }
  const environmentFor=(room,time)=>({...getWorldEnvironment(data.environment,getBeijingDayMode(time,room.dayMode)),characterBodies:collisionsFor(room,time)});
  const server=http.createServer((req,res)=>{
    const raw=req.url??'/';if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}
    const encodings=encodingOrder(req);
    if(raw.split('?')[0]==='/api/classroom-invite'){
      const origin=publicInviteOrigin(data.world.publicGameOrigin||process.env.WORLD_V1_VERIFIED_INVITE_ORIGIN);
      res.writeHead(200,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});
      res.end(req.method==='HEAD'?undefined:JSON.stringify({publicOrigin:origin}));return;
    }
    if(raw.split('?')[0]==='/api/world'){
      const encoding=encodings[0];if(!encoding){res.writeHead(406,{'Vary':'Accept-Encoding','Cache-Control':'no-cache','Content-Length':0});res.end();return;}
      const body=encoding==='br'?apiBrotli:encoding==='gzip'?apiGzip:apiPlain;res.writeHead(200,{'Content-Type':mime['.json'],'Cache-Control':'no-cache','Date':new Date().toUTCString(),'Vary':'Accept-Encoding','Content-Length':body.length,...(encoding!=='identity'?{'Content-Encoding':encoding}:{}),'X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:body);return;
    }
    const source=staticFile(raw),assetPath=source&&path.relative(ROOT,source).split(path.sep).join('/');
    if(!source||!gatePreview&&constructionPreviewFiles.has(assetPath.toLowerCase())||data.closedAssetUrls?.has('/'+assetPath)){
      res.writeHead(404);res.end('Not found');return;
    }
    let originalStat;try{originalStat=fs.statSync(source);}catch{res.writeHead(404);res.end('Not found');return;}
    const pathname=raw.split('?')[0],extension=path.extname(source).toLowerCase(),available=new Map([['identity',{file:source,stat:originalStat}]]),formats=['.js','.mjs','.css'].includes(extension)?[['br','.br'],['gzip','.gz']]:extension==='.glb'?[['gzip','.gz']]:[];
    for(const[encoding,suffix]of formats){const candidate=staticFile(pathname+suffix,{sidecar:true});if(!candidate)continue;try{const stat=fs.statSync(candidate);if(stat.mtimeMs>=originalStat.mtimeMs&&stat.size<originalStat.size)available.set(encoding,{file:candidate,stat});}catch{}}
    // Never send a truncated gzip/br stream as a partial decoded file. Honor
    // GET ranges on identity; if identity is forbidden, ignore Range and send
    // a complete acceptable representation instead. HEAD ignores Range.
    const requestedRange=req.method==='GET'&&typeof req.headers.range==='string',encoding=requestedRange&&encodings.includes('identity')?'identity':encodings.find(id=>available.has(id));
    if(!encoding){res.writeHead(406,{'Vary':'Accept-Encoding','Cache-Control':'no-cache','Content-Length':0});res.end();return;}
    const{file,stat}=available.get(encoding),etag=`W/"${originalStat.size.toString(16)}-${Math.trunc(originalStat.mtimeMs).toString(16)}-${encoding}-${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`,headers={'Content-Type':mime[extension]??'application/octet-stream','Content-Length':stat.size,'Vary':'Accept-Encoding',...(encoding!=='identity'?{'Content-Encoding':encoding}:{}),'Cache-Control':pathname.startsWith('/vendor/')?'public, max-age=3600':/^\/assets\/world-v1\/shared-h-01\/[a-f0-9]{64}\.(?:png|jpg)$/.test(pathname)?'public, max-age=31536000, immutable':'no-cache','ETag':etag,'Last-Modified':originalStat.mtime.toUTCString(),'Accept-Ranges':encoding==='identity'?'bytes':'none','X-Content-Type-Options':'nosniff'};
    if((req.headers['if-none-match']??'').split(',').some(tag=>tag.trim()==='*'||tag.trim().replace(/^W\//,'')===etag.replace(/^W\//,''))){const{'Content-Length':_length,'Content-Encoding':_encoding,...validationHeaders}=headers;res.writeHead(304,validationHeaders);res.end();return;}
    const ifRange=req.headers['if-range'],rangeCurrent=!ifRange||!ifRange.includes('"')&&Number.isFinite(Date.parse(ifRange))&&Math.trunc(originalStat.mtimeMs/1000)<=Math.trunc(Date.parse(ifRange)/1000),range=requestedRange&&encoding==='identity'&&rangeCurrent?byteRange(req.headers.range,originalStat.size):null;
    if(range?.unsatisfiable){res.writeHead(416,{...headers,'Content-Length':0,'Content-Range':`bytes */${originalStat.size}`});res.end();return;}
    if(range){res.writeHead(206,{...headers,'Content-Length':range.end-range.start+1,'Content-Range':`bytes ${range.start}-${range.end}/${originalStat.size}`});fs.createReadStream(file,{start:range.start,end:range.end}).on('error',()=>res.destroy()).pipe(res);return;}
    res.writeHead(200,headers);if(req.method==='HEAD')res.end();else fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  });
  function notice(session,message){send(session.ws,{type:'notice',message});}
  function combatForViewer(combat,viewer){
    const visible=event=>event.actorId===viewer.id||event.targetId===viewer.id||event.actorIds?.includes(viewer.id)||
      withinWorldView(viewer.position,event.position)||withinWorldView(viewer.position,event.origin);
    return {...combat,projectiles:combat.projectiles.filter(visible),flashes:combat.flashes.filter(visible),reactions:combat.reactions.filter(visible)};
  }
  function stateForViewer(room,message,session,remotePlayers){
    const {id,presence}=session;
    const combat=presence?combatForViewer(message.combat,room.players.get(id)):message.combat;
    const roster=presence?(room.roster??=[...room.players.values()].map(({id,name})=>({id,name}))):undefined;
    return playerStateForViewer({
      ...message,combat,quidditch:inQuidditch(room,id)?publicQuidditchF(room.quidditch,id,message.time):message.quidditch,
      ...(room.economy?privateMainParkState(room,id,message.time,message.type==='welcome'):{})
    },id,{presence,roster,remotePlayers});
  }
  function emit(room,message){
    const state=message.type==='state';
    // Projection of shared public data is reused across viewers. Private rows
    // are serialized to their own sockets only.
    const remotePlayers=state?new Map(message.players.map(p=>[p.id,remoteWorldPlayer(p)])):undefined;
    const positional=message.type==='impact'||message.type==='ghost-captured';
    const actorAction=message.type==='action'||message.type==='action-cancelled';
    const point=positional?(message.position??message.target):actorAction?room.players.get(message.playerId)?.position:null;
    for(const s of sessions.values()){
      if(s.room!==room||s.ws.readyState!==WebSocket.OPEN)continue;
      if(state){
        // Skip obsolete simulation frames for a slow transport before advancing
        // the recipient's delta state. Its next deliverable frame catches up.
        if(room.players.has(s.id)&&s.ws.bufferedAmount<MAX_STATE_BACKLOG)send(s.ws,stateForViewer(room,message,s,remotePlayers));
      }else if(!s.presence||!(positional||actorAction)||message.actorId===s.id||message.playerId===s.id||message.targetId===s.id||
        withinWorldView(room.players.get(s.id)?.position,point)){
        send(s.ws,message);
      }
    }
  }
  function publicPlayer(p){return structuredClone(p);}
  const paradeOverlaps=(a,b)=>a&&b&&a.startAt<b.startAt+b.duration&&a.startAt+a.duration>b.announcementAt;
  function stopParade(room,time){const scheduled=getScheduledParade(time,'night',paradeLeaderNpcId);if(room.parade)room.paradeSuppressedId=paradeOverlaps(room.parade,scheduled)?scheduled.id:room.parade.id;room.parade=null;}
  function announceParade(room,time){if(!room.parade||room.paradeLastAnnouncedId===room.parade.id)return;room.paradeLastAnnouncedId=room.parade.id;emit(room,{type:'notice',message:time<room.parade.startAt?'百鬼巡游即将在暮光大街开始，可在道路两侧观看。':'百鬼巡游正在暮光大街进行。'});}
  function updateParade(room,time,announce=true){
    const scheduled=castParade(getScheduledParade(time,'night',paradeLeaderNpcId,{duration:castDuration}));
    if(getBeijingDayMode(time,room.dayMode)!=='night'){if(room.parade)stopParade(room,time);return;}
    if(room.parade){
      if(room.parade.source==='host'&&paradeOverlaps(room.parade,scheduled))room.paradeSuppressedId=scheduled.id;
      if(time<room.parade.startAt+room.parade.duration)return;
      if(room.parade.source==='scheduled')room.paradeSuppressedId=room.parade.id;room.parade=null;
    }
    if(scheduled&&scheduled.id!==room.paradeSuppressedId){room.parade=castParade(scheduled);if(announce)announceParade(room,time);}
  }
  function snapshot(room,type='state',id){const time=clock();updateParade(room,time,type!=='welcome');return{type,...(id?{id}:{}),time,room:room.id,serverInstanceId,roomInstanceId:room.instanceId,hostId:room.hostId,dayMode:getBeijingDayMode(time,room.dayMode),timeMode:room.dayMode,players:[...room.players.values()],rides:structuredClone(room.rides),fireworks:room.fireworks?{...room.fireworks}:null,parade:room.parade?{...room.parade}:null,lakeShow:data.world.lakeLife?publicLakeShow(room.lakeShow,time):null,arena:structuredClone(room.arena),quidditch:publicQuidditchF(room.quidditch,id,time),combat:publicElementCombat(room.combat),namedNPCs:publicNamedNPCs(room.namedNPCs),activities:publicParkActivities(room.activities),...(room.economy?{parkPickups:parkPickupSnapshot(room.economy)}:{}),...(type==='welcome'?{parkCast:publicParkCast(room.cast)}:{})};}
  function newRoom(id){const time=clock(),markers=data.world['life-common']?.featureMarkers?.filter(m=>m.kind==='duet-pad')||[],pads=markers.length===2?markers.map(m=>({id:m.id==='duet-left'?'lake-duet-left':'lake-duet-right',position:m.game||m.position,contactPosition:m.contactPosition})):undefined;const r={id,instanceId:crypto.randomUUID(),quidditch:createQuidditchF(time,{config:buildQuidditchFConfig({environment:getWorldEnvironment(data.environment,getBeijingDayMode(time)),layout:data.world.quidditch?.art})}),cast:createParkCast(castConfig,time),indoor:createIndoorGames(time,{rooms:data.world.indoorGames?.rooms??[]}),indoorG:createIndoorGamesG(time,{rooms:data.world.indoorGamesG?.rooms??[]}),lakeShow:createLakeShow(),regionChallenges:new Map(),adventures:new Map(),combat:createElementCombat(time),namedNPCs:createNamedNPCs(data.world.namedNPCs,time),activities:createParkActivities(time,{duetPads:pads??[{id:'lake-duet-left',position:[-55,4,-188.1],contactPosition:[-55,5.19,-189.2]},{id:'lake-duet-right',position:[-45,4,-188.1],contactPosition:[-45,5.19,-189.2]}]}),players:new Map(),hostId:null,dayMode:'auto',rides:{},fireworks:null,lastFireworkSlot:null,parade:null,paradeLastAnnouncedId:null,paradeSuppressedId:null,arena:{phase:'waiting',queue:[],scores:[0,0],startAt:null,endAt:null},...(mainParkOnly?createMainParkRoom(walletStore.room(id)):{})};rooms.set(id,r);return r;}
  function adventureFor(room,p,time){
    const q=p.quest.active;if(!q||!['forest','academy'].includes(q.regionId)){room.adventures.delete(p.id);return null;}
    let state=room.adventures.get(p.id);if(!state||state.regionId!==q.regionId||state.startedAt!==q.startedAt){const config={environment:environmentFor(room,time),playerId:p.id};state=q.regionId==='forest'?createForestAdventure(q.startedAt,config):createAcademyAdventure(q.startedAt,config);state.regionId=q.regionId;room.adventures.set(p.id,state);}
    q.total=4;q.challenge=q.regionId==='forest'?publicForestAdventure(state,time,getBeijingDayMode(time,room.dayMode)):publicAcademyAdventure(state,time);return state;
  }
  function checkpointReturn(room,p,failure,time){
    if(!failure?.checkpoint)return p;const landing=safeWalkingLanding(failure.checkpoint,environmentFor(room,time));if(!landing)return p;
    const quest=p.quest,next=forceWorldTravel(p,landing,time);next.quest=quest;next.travelEpoch=(p.travelEpoch??0)+1;return next;
  }
  function actionEvent(room,p,event){if(event)emit(room,event);else if(p.action)emit(room,{type:'action',playerId:p.id,action:p.action});}
  const inQuidditch=(room,id)=>room.quidditch?.slots.some(q=>q.playerId===id);
  function quidditchEvents(room,events){for(const event of events??[]){
    if(event.kind==='reward'){const p=room.players.get(event.playerId);if(p){p.souvenirs??=[];if(!p.souvenirs.includes(event.stamp))p.souvenirs.push(event.stamp);p.quidditchResults??=[];if(!p.quidditchResults.some(r=>r.matchId===room.quidditch.id))p.quidditchResults=[...p.quidditchResults.slice(-7),{matchId:room.quidditch.id,at:event.time,score:event.score,winner:event.winner}];}}
    emit(room,{type:'quidditch-event',event});
    if(event.kind==='boundary')for(const session of sessions.values())if(session.room===room&&session.id===event.playerId)notice(session,event.notice);
    if(event.kind==='complete')for(const session of sessions.values())if(session.room===room&&inQuidditch(room,session.id))notice(session,`飞行赛结束 ${room.quidditch.scores.amber} : ${room.quidditch.scores.violet}${event.winner==='draw'?' · 平局':''}。请飞回岸边，用 F 降落后找裁判领取。`);
  }}
  function leaveQuidditch(room,p,time){if(!p||!inQuidditch(room,p.id))return;const result=commandQuidditchF(room.quidditch,p,{action:'leave'},time,{players:room.players,environment:environmentFor(room,time)});quidditchEvents(room,result.events);}
  function quidditchService(s,m,time){
    const room=s.room,p=room.players.get(s.id),action=m.action;
    if(typeof action!=='string'){notice(s,'飞行赛指令无效。');return;}
    if(action==='join'&&(p.ride||p.arena||room.arena.queue.includes(p.id)||p.fishing||p.giantUntil>time||p.action&&time<p.action.endAt)){const message='请先结束当前乘坐、试炼、钓鱼或变身，再报名飞行赛。';notice(s,message);send(s.ws,{type:'quidditch-result',action,accepted:false,message,requestId:Number.isSafeInteger(m.requestId)||typeof m.requestId==='string'?m.requestId:null});return;}
    const result=commandQuidditchF(room.quidditch,p,{action,team:m.team,role:m.role},time,{players:room.players,environment:environmentFor(room,time)});
    if(result.error)notice(s,result.error);else if(result.notice)notice(s,result.notice);quidditchEvents(room,result.events);
    send(s.ws,{type:'quidditch-result',action,accepted:!result.error,message:result.error??result.notice??'',requestId:Number.isSafeInteger(m.requestId)||typeof m.requestId==='string'?m.requestId:null});
    emit(room,snapshot(room));
  }
  function quidditchDialogue(s,m,time){
    const npc=data.npcs.find(n=>n.id==='academy-quidditch'),p=s.room.players.get(s.id);if(!npc||worldDistance(p.position,npc.position)>npc.interactionRadius+.15){notice(s,'请走近岸边飞行赛裁判。');return;}
    if(m.choice?.startsWith('qf-join-')){const[,team,role]=m.choice.slice(3).split('-');quidditchService(s,{action:'join',team,role},time);return;}
    const actions={'qf-start':'start','qf-leave':'leave','qf-claim':'claim','qf-role-seeker':'role','qf-role-chaser':'role'};
    if(Object.hasOwn(actions,m.choice??'')){quidditchService(s,{action:actions[m.choice],...(m.choice.startsWith('qf-role-')?{role:m.choice.slice(8)}:{})},time);return;}
    const match=publicQuidditchF(s.room.quidditch,p.id,time),joined=!!match.selfSlotId,choices=joined?[{id:'qf-start',label:'准备开赛 · 嘉宾补齐空位'},{id:'qf-claim',label:'降落后领取本场记录'},{id:'qf-role-seeker',label:'局间轮换为找球手'},{id:'qf-role-chaser',label:'局间轮换为攻守手'},{id:'qf-leave',label:'退出本场 · 自由飞回降落'}]:['amber','violet'].flatMap(team=>['seeker','chaser'].map(role=>({id:`qf-join-${team}-${role}`,label:`${team==='amber'?'金队':'紫队'} · ${role==='seeker'?'找球手':'攻守手'}`})));
    send(s.ws,{type:'dialogue',npcId:npc.id,name:npc.name,role:npc.role,line:npc.brief+' 按 F 真实起飞，沿西侧入口飞入场；B 投球、P 传球、E 接球或抢断、J 抓飞贼、Q 退出本场。球出手前可以移动转向。',choices});
  }
  function leave(s){clearTimeout(s.joinTimer);const r=s.room;if(!r)return;refundRideTicket(r,r.players.get(s.id),clock());leaveRideQueue(r,s.id);if(r.boss){removeParkBossPlayer(r.boss,s.id,clock());r.walletSeats.delete(s.id);}leaveQuidditch(r,r.players.get(s.id),clock());const wasArena=r.arena.queue.includes(s.id);r.players.delete(s.id);r.roster=null;r.regionChallenges.delete(s.id);r.adventures.delete(s.id);for(const games of[r.indoor.games,r.indoorG.games])for(const[key,g]of games)if(g.playerId===s.id)games.delete(key);r.arena.queue=r.arena.queue.filter(id=>id!==s.id);if(wasArena&&r.arena.phase==='running'){r.arena.phase='waiting';for(const p of r.players.values())p.arena=null;emit(r,{type:'notice',message:'试炼成员离开，本轮结束。'});}for(const ride of Object.values(r.rides))for(const[key,id]of Object.entries(ride.seats??{}))if(id===s.id)delete ride.seats[key];if(r.hostId===s.id)r.hostId=r.players.keys().next().value??null;if(!r.players.size)rooms.delete(r.id);else emit(r,snapshot(r));s.room=null;}
  function join(s,m){
    if(s.room){notice(s,'已经进入房间。');return;}if(typeof m.room!=='string'||!/^[a-zA-Z0-9_-]{1,32}$/.test(m.room)||typeof m.name!=='string'){notice(s,'房间名请用1–32位字母、数字、下划线或连字符。');return;}
    const name=m.name.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,24);if(!name){notice(s,'请填写昵称。');return;}let room=rooms.get(m.room);if(!room&&rooms.size>=32){notice(s,'房间数量已满。');return;}room??=newRoom(m.room);if(room.players.size>=WORLD_LIMITS.roomCapacity){notice(s,'本房间已满'+WORLD_LIMITS.roomCapacity+'人。');return;}
    clearTimeout(s.joinTimer);s.id=crypto.randomUUID();s.room=room;s.inputAt=-Infinity;s.inputHistory=[];s.lastSeq=-1;s.presence=m.aoi===1?{actors:new Map(),roster:null}:undefined;const environment=environmentFor(room,clock()),arrival=data.world.park?.arrivalSpawn;
    const target=Array.isArray(arrival)?safeWalkingLanding({x:arrival[0],y:arrival[1],z:arrival[2]},environment,{occupants:[...room.players.values()],searchRadii:[1.8,3.6,5.4,7.2,9,10.8,12.6,14.4]}):null;
    if(arrival&&!target){notice(s,'入口外广场缺少安全落点，请联系房主。');s.ws.close(1011,'Park arrival unavailable');s.room=null;s.id=null;if(!room.players.size)rooms.delete(room.id);return;}
    const p=createWorldPlayer(s.id,name,clock(),target??WORLD_SPAWN);p.appearance=normalizeWardrobe(m.appearance);const floor=getWorldSurface(p.position,environment);if(floor)p.position.y=floor.height;room.players.set(s.id,p);environment.characterBodies?.setPlayer(p,clock());room.roster=null;room.hostId??=s.id;if(room.economy)openMainParkWallet(room,s.id,m.parkWalletToken,crypto.randomUUID);
    // A pre-welcome notice is interpreted by the client as an entry rejection.
    send(s.ws,{...stateForViewer(room,snapshot(room,'welcome',s.id),s),build:data.world.build});
    announceParade(room,clock());emit(room,snapshot(room));
  }
  function safeWalkingLanding(target,environment,{skipExact=false,angle=Math.PI/2,radius=.35,bodyHeight=1.8,occupants=[],searchRadii=[1.8,1.6,2]}={}){
    if(!isWorldPoint(target))return null;
    const check=point=>{const floor=getWorldSurface(point,environment);if(!floor||Math.abs(floor.height-target.y)>.7)return null;const q={...point,y:floor.height};if((mainParkOnly&&!isMainParkPosition(q))||getWaterVolume(q)||data.npcs.some(n=>n.visibleNPC!==false&&worldDistance(q,n.displayPosition??n.position)<1.2)||occupants.some(p=>{const other=p.position,height=bodyHeight*(p.giantUntil>clock()?3:1);return q.y<other.y+height&&other.y<q.y+bodyHeight&&Math.hypot(q.x-other.x,q.z-other.z)<1.6;})||resolveWorldStep(q,q,{...environment,radius,bodyHeight}).blocked)return null;return q;};
    let landing=skipExact?null:check(target);
    if(!landing)for(const searchRadius of searchRadii){for(let i=0;i<16&&!landing;i++){const a=angle+i*Math.PI/8;landing=check({x:target.x+Math.cos(a)*searchRadius,y:target.y,z:target.z+Math.sin(a)*searchRadius});}if(landing)break;}
    return landing;
  }
  function performTravel(s,destination,time){
    if(mainParkOnly&&isClosedMainParkDestination(destination)){notice(s,MAIN_PARK_CLOSED_NOTICE);return;}
    const rideId=typeof destination==='string'&&destination.startsWith('ride:')?destination.slice(5):null;
    const photo=data.world.photoProps;
    const parkDestination=[...(data.world.park?.destinations||[]),...(data.world.indoorDestinations||[])].find(d=>d.id===destination);
    if(typeof destination!=='string'||!(parkDestination|| (rideId?Object.hasOwn(data.rideDefs,rideId):['entry',...(Array.isArray(photo?.arrival)?['photo']:[]),...Object.keys(data.layouts)].includes(destination)))){notice(s,'目的地不存在。');return;}
    const p=s.room.players.get(s.id);
    if(p.action?.kind==='ride-recall'&&time<p.action.endAt){notice(s,'正在安全返回，请稍候。');return;}
    const marker=data.layouts[destination]?.markers?.find(m=>m.role==='arrival');let target=parkDestination?{x:parkDestination.position[0],y:parkDestination.position[1],z:parkDestination.position[2]}:rideId?data.rideDefs[rideId].boarding?.entrance:destination==='entry'?WORLD_SPAWN:destination==='photo'?{x:photo.arrival[0],y:photo.arrival[1],z:photo.arrival[2]}:marker?{x:marker.game[0],y:marker.game[1],z:marker.game[2]}:null;
    const regionHost=marker&&data.npcs.find(n=>n.id===destination+'-host');let regionYaw;
    if(regionHost&&target){const d=worldDistance(target,regionHost.position);if(d>2.8){const u=2.8/d;target={x:regionHost.position.x+(target.x-regionHost.position.x)*u,y:regionHost.position.y+(target.y-regionHost.position.y)*u,z:regionHost.position.z+(target.z-regionHost.position.z)*u};}regionYaw=Math.atan2(target.x-regionHost.position.x,target.z-regionHost.position.z);}
    if(!isWorldPoint(target)){notice(s,'目的地尚未就绪。');return;}
    const environment=environmentFor(s.room,time),next=rideId?data.rideDefs[rideId].boarding.path?.[1]:null,angle=next?Math.atan2(target.z-next.z,target.x-next.x):Math.PI/2;
    const giant=p.giantUntil>time,landing=safeWalkingLanding(target,environment,{skipExact:!!rideId,angle,radius:giant?1.05:.35,bodyHeight:giant?5.4:1.8});
    if(!landing){notice(s,'目的地缺少安全步面。');return;}const safe=forceWorldTravel(p,landing,time);
    leaveQuidditch(s.room,p,time);
    leaveRideQueue(s.room,p.id);
    if(p.ride){
      refundRideTicket(s.room,p,time);
      const r=s.room.rides[p.ride.id];
      if(r?.seats[p.ride.seatIndex]===p.id)delete r.seats[p.ride.seatIndex];
    }if(p.arena){s.room.arena.queue=s.room.arena.queue.filter(id=>id!==p.id);s.room.arena.phase='waiting';for(const q of s.room.players.values())q.arena=null;}
    const phases=mainParkOnly?{windup:.9,active:.65,recovery:.25}:{windup:3,active:2,recovery:.7};
    const q=structuredClone(p);q.fishing=null;q.ride=null;q.arena=null;q.action=createWorldAction('zone-transit',time,phases,{id:`${p.id}:travel:${time}`,actorId:p.id,origin:{...p.position},target:{...safe.position},zoneId:destination,...(Number.isFinite(parkDestination?.yaw)?{targetYaw:parkDestination.yaw}:Number.isFinite(regionYaw)?{targetYaw:regionYaw}:destination==='entry'?{targetYaw:0}:{})});s.room.players.set(s.id,q);actionEvent(s.room,q);notice(s,mainParkOnly?'传送中，马上抵达。':'传送准备中，五秒后抵达。');
  }
  function fishService(s,kind,time){
    const room=s.room,p=room.players.get(s.id);if(inQuidditch(room,p.id)){notice(s,'请先退出飞行赛，再使用钓竿。');return;}if(kind==='fish-cast'){
      if(p.fishing){notice(s,'请先收竿。');return;}let target=null;for(let radius=4;radius<=20&&!target;radius+=2)for(let i=0;i<16;i++){const angle=i*Math.PI/8,x=p.position.x+Math.cos(angle)*radius,z=p.position.z+Math.sin(angle)*radius,w=getWaterFootprint(x,z);if(w?.inside&&w.depth>.5){target={x,y:w.surface,z};break;}}
      if(!target){notice(s,'附近没有可垂钓水面。');return;}p.action=createWorldAction('fishing-cast',time,{windup:.5,active:.85,recovery:.35},{id:`${p.id}:fish:${time}`,actorId:p.id,origin:{...p.position},target});const delay=3+parseInt(crypto.createHash('sha256').update(p.action.id).digest('hex').slice(0,4),16)%5000/1000;
      p.fishing={phase:'casting',target,origin:{...p.position},castAt:time,releaseAt:p.action.effectAt,waterAt:p.action.recoverAt,biteAt:p.action.endAt+delay,biteEndAt:p.action.endAt+delay+2.5};actionEvent(room,p);
    }else if(kind==='fish-reel'){
      const f=p.fishing;if(!f){notice(s,'请先抛竿。');return;}const success=time>=f.biteAt&&time<=f.biteEndAt;p.action=createWorldAction('fishing-reel',time,{windup:.3,active:.65,recovery:.5},{id:`${p.id}:reel:${time}`,actorId:p.id,origin:{...p.position},target:f.target,success,species:success?'月鳞鱼':null});f.phase='retrieving';actionEvent(room,p);
    }else{p.action=createWorldAction('fishing-stow',time,{windup:.2,active:.25,recovery:.2},{id:`${p.id}:stow:${time}`,actorId:p.id});p.fishing=null;actionEvent(room,p);}
  }
  function leaveRideQueue(room,playerId){
    const queued=queuedRideFor(room.rides,playerId);
    if(queued)queued.ride.queue.splice(queued.index,1);
  }
  function refundRideTicket(room,p,time){
    const ticket=p?.ride,ride=room.rides[ticket?.id];
    if(!ticket?.ticketCost||ride?.phase!=='boarding'||time>=ride.startAt)return 0;
    const amount=ticket.ticketCost;
    creditParkCoins(room.economy,room.walletSeats.get(p.id),amount);
    ticket.ticketCost=0;
    return amount;
  }
  function canBoardAtFloor(p,room,time,fast){
    if(p.mode==='walk')return !fast||p.grounded;
    if(p.mode!=='fly'||!isFairyAppearance(p.appearance))return false;
    const floor=getWorldSurface(p.position,environmentFor(room,time));
    return !!floor&&p.position.y-floor.height<.85;
  }
  function boardRide(s,id,time,{queued=false}={}){
    const room=s.room,p=room.players.get(s.id),def=data.rideDefs[id],boarding=def?.boarding;
    if(!boarding||!Array.isArray(boarding.path)||boarding.path.length<2){notice(s,'本设施尚缺已验证的实际登乘路径，暂不开放。');return;}
    if(inQuidditch(room,p.id)){notice(s,'请先退出飞行赛，再排队乘坐。');return;}
    const fast=!!def.idleAtStation,walkSpeed=fast?4.8:3;
    const arrived=fast&&p.action?.kind==='zone-transit'&&p.action.applied;
    if(p.ride){notice(s,'你已有座位，按 Q 可取消本班或提前离场。');return;}
    if(!canBoardAtFloor(p,room,time,fast)||p.giantUntil>time||!arrived&&p.action&&time<p.action.endAt){notice(s,isFairyAppearance(p.appearance)?'按 T 降到站台附近，再登乘。':'请在地面停稳后再登乘。');return;}
    const ride=room.rides[id]??={id,phase:'idle',seats:{},startAt:null,departAt:null};
    const toPoint=v=>Array.isArray(v)?{x:v[0],y:v[1],z:v[2]}:v;
    const entrance=toPoint(boarding.path[0]);
    if(!isWorldPoint(entrance)||worldDistance(entrance,p.position)>5){notice(s,'请先走到设施入口。');return;}
    const key=room.economy&&room.walletSeats.get(s.id),price=parkRidePrice(id);
    if(room.economy&&parkBalance(room.economy,key)<price){
      leaveRideQueue(room,p.id);
      notice(s,'余额不足，本设施票价 '+price+' 游园币。');return;
    }
    function waitForNextRide(){
      if(queued)return;
      if(ride.queue?.includes(p.id)){notice(s,'你已在下一班的队列中。');return;}
      leaveRideQueue(room,p.id);
      (ride.queue??=[]).push(p.id);
      notice(s,'已排入下一班。留在售票口附近，有空位时自动购票，按 Q 取消。');
    }
    const bookingOpen=ride.phase==='idle'||(ride.phase==='boarding'&&time<ride.admissionClosesAt);
    if(!bookingOpen||(!queued&&ride.queue?.length)){waitForNextRide();return;}

    const allowed=boarding.boardableSeatIndices??def.boardableSeatIndices??def.seats.map(x=>x.index);
    const openSeats=def.seats.filter(seat=>allowed.includes(seat.index)&&!ride.seats[seat.index]);
    if(!openSeats.length){waitForNextRide();return;}
    const candidates=openSeats.map(seat=>{
      const provided=(boarding.paths?.[seat.index]??boarding.path).map(toPoint);
      if(provided.length<2||!provided.every(isWorldPoint)||worldDistance(provided[0],p.position)>5||!getRideSeatPose(def,seat.index,0))return null;
      const path=[{...p.position},...provided];
      return{seat,path,length:worldPathLength(path)};
    }).filter(Boolean);
    if(fast)candidates.sort((a,b)=>a.length-b.length);
    const candidate=candidates[0];
    if(!candidate){notice(s,'座位登乘路径暂不可用。');return;}

    const emptyShow=ride.phase==='idle'?emptyShowPose(def,time,ride.idleSince,ride.stationOffset):null;
    const parkAt=ride.phase==='idle'?(emptyShow??emptyRideCycle(def,time,ride.idleSince)).parkAt:ride.emptyRunEndAt;
    // Walk the queue path while the empty vehicle brakes. Reach the final
    // platform after the gate opens, even on the shortest boarding path.
    const boardAt=fast?Math.max(time+.12,(parkAt??time)+.8-candidate.length/walkSpeed):Math.max(time+.3,(parkAt??time)+.9);
    const sitAt=boardAt+Math.max(.35,candidate.length/walkSpeed),readyAt=sitAt+(fast?.55:.8);
    if(room.economy&&!spendParkCoins(room.economy,key,price)){
      leaveRideQueue(room,p.id);
      notice(s,'余额不足，本设施票价 '+price+' 游园币。');
      return;
    }
    leaveRideQueue(room,p.id);
    if(ride.phase==='idle'){
      ride.emptyRunEndAt=parkAt;
      if(emptyShow?.dock!==undefined){
        ride.emptyBrake={at:time,clip:emptyShow.clip,advance:emptyShow.advance};
        ride.stationOffset=emptyShow.dock;
      }
      ride.admissionClosesAt=time+RIDE_TICKET_WINDOW;
    }
    ride.phase='boarding';
    ride.seats[candidate.seat.index]=p.id;
    // Ticket sales end on a fixed clock. A last-second guest must still finish
    // the real boarding path before the whole vehicle can depart.
    ride.departAt=Math.max(ride.admissionClosesAt,ride.departAt??0,readyAt+(fast?.6:1));
    ride.startAt=ride.departAt;
    p.fishing=null;
    p.ride={
      id,seatIndex:candidate.seat.index,phase:'boarding',path:candidate.path,walkSpeed,
      boardAt,sitAt,readyAt,startAt:ride.startAt,...(room.economy?{ticketCost:price}:{})
    };
    p.action=createWorldAction('ride-board',sitAt-(fast?.24:.3),{windup:fast?.24:.3,active:fast?.55:.8,recovery:fast?.1:.15},{id:`${p.id}:board:${time}`,actorId:p.id,origin:{...p.position}});
    for(const other of room.players.values())if(other.ride?.id===id)other.ride.startAt=ride.startAt;
    const ticket=room.economy?'已购票，花费 '+price+' 币，余额 '+parkBalance(room.economy,key)+' 币。':'已预留座位。';
    notice(s,ticket+' 本班预计 '+Math.ceil(ride.startAt-time)+' 秒后发车。');
    actionEvent(room,p);
  }
  function advanceRideQueue(room,ride,time){
    if(!ride.queue?.length)return;
    const def=data.rideDefs[ride.id],entrance=def?.boarding?.entrance;
    const capacity=(def?.boarding?.boardableSeatIndices??def?.boardableSeatIndices??def?.seats??[]).length;
    const fast=!!def?.idleAtStation;
    for(const id of [...ride.queue]){
      const player=room.players.get(id);
      const session=[...sessions.values()].find(s=>s.room===room&&s.id===id);
      if(!session||!player||player.ride||!entrance||worldDistance(player.position,entrance)>5){
        leaveRideQueue(room,id);
        if(session)notice(session,'已离开售票口，排队已取消。');
        continue;
      }
      const canSell=ride.phase==='idle'||(ride.phase==='boarding'&&time<ride.admissionClosesAt);
      if(!canSell||Object.keys(ride.seats).length>=capacity||
        !canBoardAtFloor(player,room,time,fast)||player.action&&time<player.action.endAt||player.giantUntil>time)continue;
      boardRide(session,ride.id,time,{queued:true});
    }
  }
  function exitRide(room,p,time){const r=p.ride,def=data.rideDefs[r?.id];if(!r||!def)return;const toPoint=v=>Array.isArray(v)?{x:v[0],y:v[1],z:v[2]}:v,seatPath=def.boarding.paths?.[r.seatIndex],pathPoints=def.boarding.exitPaths?.[r.seatIndex]?.map(toPoint)??(seatPath?[...seatPath].reverse().map(toPoint):def.boarding.exitPath?.map(toPoint))??[...r.path].reverse();r.phase='exiting';r.exitOrigin={...p.position};r.exitPath=pathPoints;r.standStartAt=time+.1;r.standEndAt=time+.8;r.exitAt=time+.95;r.exitEndAt=r.exitAt+worldPathLength(pathPoints)/3+.15;p.action=createWorldAction('ride-leave',time,{windup:.1,active:.7,recovery:.15},{id:`${p.id}:leave:${time}`,actorId:p.id});actionEvent(room,p);}
  function recallRide(s,npc,time){
    const room=s.room,p=room.players.get(s.id),r=p.ride;
    if(!r||npc?.role!=='ride-ticket'||npc.rideId!==r.id){notice(s,'只能提前结束自己正在乘坐的设施。');return;}
    if(p.action?.kind==='ride-recall'&&time<p.action.endAt){notice(s,'正在安全返回，请稍候。');return;}
    const def=data.rideDefs[r.id],environment=environmentFor(room,time),toPoint=v=>Array.isArray(v)?{x:v[0],y:v[1],z:v[2]}:v;
    const endpoints=[def?.boarding?.exit,def?.boarding?.exitPaths?.[r.seatIndex]?.at(-1),def?.boarding?.exitPath?.at(-1),def?.boarding?.entrance].map(toPoint);
    let target=null;for(const endpoint of endpoints){target=safeWalkingLanding(endpoint,environment);if(target)break;}
    if(!target){notice(s,'设施出口暂不可安全到达，请等待正常回站。');return;}
    p.action=createWorldAction('ride-recall',time,{windup:.35,active:.35,recovery:.4},{id:`${p.id}:ride-recall:${time}`,actorId:p.id,rideId:r.id,origin:{...p.position},target});
    const refund=refundRideTicket(room,p,time);
    actionEvent(room,p);
    notice(s,refund?'已取消本班并退回 '+refund+' 游园币，正在送回设施出口。':'正在安全送回设施出口，同学可继续乘坐。');
  }
  function arenaService(s,kind,time){
    const room=s.room,a=room.arena,p=room.players.get(s.id);if(kind==='arena-join'){
      if(inQuidditch(room,p.id)){notice(s,'请先退出飞行赛，再报名地面试炼。');return;}
      if(a.phase==='running'||p.ride||p.mode!=='walk'){notice(s,'请等待下一轮地面试炼。');return;}if(!a.queue.includes(p.id))a.queue.push(p.id);notice(s,`三对三排队：${a.queue.length}/6。`);
      if(a.queue.length===6){a.phase='running';a.startAt=time+3;a.endAt=a.startAt+90;a.scores=[0,0];for(let i=0;i<6;i++){const q=room.players.get(a.queue[i]),target={x:-285+(i<3?-13:13),y:10,z:-675+((i%3)-1)*7},floor=getWorldSurface(target,environmentFor(room,time));Object.assign(q,forceWorldTravel(q,{...target,y:floor?.height??10},time));q.arena={team:i<3?0:1,hp:100,respawnAt:null};}}
    }else{a.queue=a.queue.filter(id=>id!==p.id);p.arena=null;Object.assign(p,forceWorldTravel(p,D.transportNodes.academy,time));if(a.phase==='running'){a.phase='waiting';for(const q of room.players.values())q.arena=null;notice(s,'人数变化，本轮试炼结束。');}}
  }
  function interact(s,m,time){
    const room=s.room,p=room.players.get(s.id),context={time,players:room.players,parade:room.parade,environment:environmentFor(room,time),dayMode:getBeijingDayMode(time,room.dayMode),definitions:data.world.namedNPCs};
    if(m.npcId==='park-wardrobe-host'){
      if(!isInsideWardrobe(p.position,data.world.park?.wardrobe)){notice(s,data.world.park?.wardrobe?.directions??'请走进月影换装室，靠近裁缝按 E 试穿。');return;}
      send(s.ws,{type:'wardrobe-open',appearance:p.appearance});return;
    }
    if(room.economy&&m.npcId===PARK_BOSS_HOST_ID){
      if(!canUseBossCourt(p,bossHost,time)){notice(s,'请走到中央擂台旁。');return;}
      send(s.ws,{type:'park-boss-open',...privateMainParkState(room,s.id,time)});return;
    }
    if(room.economy&&typeof m.npcId==='string'&&m.npcId.startsWith('park-pickup:')){
      const pickupId=m.npcId.slice('park-pickup:'.length),ghost=room.economy.pickups.get(pickupId);
      const result=collectMainParkPickup(room,p,pickupId,{...context,command:m});
      if(result.capture){
        const {origin,target,direction}=result.capture;
        // The hand reaches only to arm's length; the ring travels the rest.
        const palm={x:origin.x+direction.x*.47,y:origin.y+direction.y*.47,z:origin.z+direction.z*.47};
        p.action=createWorldAction('contact',time,{windup:.22,active:.26,recovery:.21},{id:p.id+':capture:'+pickupId,actorId:p.id,target:palm,lockMovementUntil:time});
        actionEvent(room,p);
        emit(room,{type:'ghost-captured',playerId:p.id,ghost,startAt:time,palm,target});
      }
      notice(s,result.ok?(result.kind==='ghost'?'捕捉成功':'拾取成功')+' · +1 游园币':result.reason??result.error);return;
    }
    if(mainParkOnly&&(m.npcId==='academy-quidditch'||m.choice==='travel-menu'||typeof m.choice==='string'&&m.choice.startsWith('travel:'))){notice(s,MAIN_PARK_CLOSED_NOTICE);return;}
    if(m.npcId==='academy-quidditch'){quidditchDialogue(s,m,time);return;}
    if(data.world.lakeLife&&m.npcId==='lake-show:start'){
      if(context.dayMode!=='night'){notice(s,'水幕夜游在万圣夜开放，白天可以游园、垂钓和参观餐厅。');return;}
      const result=interactLakeShow(room.lakeShow,m.npcId,p,time);if(result.error)notice(s,result.error);if(result.notice)notice(s,result.notice);if(result.event)actionEvent(room,p,result.event);return;
    }
    const cast=interactParkCast(room.cast,m.npcId,p,time),indoorG=cast.handled?null:interactIndoorGameG(room.indoorG,m.npcId,p,{time,...(room.economy?{
      sessionPrice:MAIN_PARK_INDOOR_PRICE,charge:price=>spendParkCoins(room.economy,room.walletSeats.get(p.id),price)
    }:{})}),indoor=cast.handled||indoorG?.handled?null:interactIndoorGame(room.indoor,m.npcId,p,{time}),newInteraction=cast.handled?cast:indoorG?.handled?indoorG:indoor;
    if(newInteraction?.handled){if(newInteraction.error)notice(s,newInteraction.error);if(newInteraction.notice)notice(s,newInteraction.notice);if(newInteraction.event)actionEvent(room,p,newInteraction.event);return;}
    const adventure=adventureFor(room,p,time),adventureId=m.npcId??m.choice;
    const course=adventure?.regionId==='forest'?interactForestAdventure(adventure,adventureId,p,context):adventure?.regionId==='academy'?interactAcademyAdventure(adventure,p,adventureId,time,context.environment):null;
    if(course?.handled){if(course.error)notice(s,course.error);if(course.notice)notice(s,course.notice);if(course.event)actionEvent(room,p,course.event);if(course.failure)room.players.set(p.id,checkpointReturn(room,p,course.failure,time));return;}
    advanceNamedNPCs(room.namedNPCs,context);
    const named=interactNamedNPC(room.namedNPCs,m.npcId,p,context),activity=named.handled?null:interactParkActivity(room.activities,m.npcId,p,context),special=named.handled?named:activity;
    if(special?.handled){if(special.error)notice(s,special.error);if(special.notice)notice(s,special.notice);if(special.event)actionEvent(room,p,special.event);return;}
    const npc=data.npcs.find(n=>n.id===m.npcId);
    if(npc?.role==='room-host'){
      const room=data.world.indoorGamesG?.rooms.find(item=>item.id===npc.roomId);
      if(!room||!isInsideIndoorG(room,p,0)){notice(s,'请先走进房间，再和接待员交谈。');return;}
    }
    if(m.choice==='ride-queue-cancel'&&npc?.role==='ride-ticket'){
      if(queuedRideFor(room.rides,p.id)?.ride.id===npc.rideId){
        leaveRideQueue(room,p.id);
        notice(s,'已取消排队。');
      }
      return;
    }
    // A seated guest is intentionally far from the ticket NPC. This one choice
    // authenticates against the session's current ride, never a client role/id.
    if(m.choice==='ride-leave'){recallRide(s,npc,time);return;}
    const result=interactWorldNPC(p,npc,m.choice,time,{environment:environmentFor(s.room,time)});if(result.error){notice(s,result.error);return;}
    if(m.choice==='finish'&&adventure&&p.quest.active?.stage>=4&&result.player.quest.active===null){const reward=adventure.regionId==='academy'?'academy-apprentice':'forest-mossling-friend';result.player.souvenirs??=[];if(!result.player.souvenirs.includes(reward))result.player.souvenirs.push(reward);room.adventures.delete(p.id);result.notice+=' '+(adventure.regionId==='academy'?'学徒徽章':'幻兽友谊纪念')+'已收入护照。';}
    if(result.player.action?.kind==='zone-transit'&&inQuidditch(room,p.id)){leaveQuidditch(room,p,time);result.player.quidditch=null;}
    s.room.players.set(s.id,result.player);if(m.choice==='start')adventureFor(room,result.player,time);
    if(result.dialogue){
      const price=room.economy&&npc.role==='ride-ticket'?parkRidePrice(npc.rideId):null;
      const booking=npc.role==='ride-ticket'?' 首位购票后开放两分钟，同班到点一起发车。座满可排下一班。':'';
      const line=result.dialogue.text+(price?' 本设施票价 '+price+' 游园币。':'')+booking;
      const choices=price?result.dialogue.choices.map(c=>c.id==='ride-board'?{...c,label:'购票登乘 · '+price+' 币'}:c):result.dialogue.choices;
      send(s.ws,{type:'dialogue',npcId:npc.id,name:npc.name,role:npc.role,line,choices});
    }if(result.notice)notice(s,result.notice);if(result.event)actionEvent(s.room,result.player,result.event);
    if(result.service){const kind=result.service.kind;if(kind.startsWith('fish-'))fishService(s,kind,time);else if(kind==='ride-board')boardRide(s,result.service.rideId,time);else if(kind==='ride-leave'){const p=s.room.players.get(s.id);if(p.ride&&s.room.rides[p.ride.id]?.phase!=='running')exitRide(s.room,p,time);else notice(s,'设施运行中，请等待回站。');}else if(kind.startsWith('arena-'))arenaService(s,kind,time);}
  }
  function handle(s,m,time){
    if(!m||typeof m!=='object'||Array.isArray(m)||typeof m.type!=='string')return;if(m.type==='join'){join(s,m);return;}if(!s.room){notice(s,'请先加入房间。');return;}const room=s.room,p=room.players.get(s.id);
    if(m.type==='wardrobe'){
      if(!isInsideWardrobe(p.position,data.world.park?.wardrobe)){send(s.ws,{type:'wardrobe-result',error:'走进换装室后才能更衣。'});return;}
      changeWorldAppearance(p,normalizeWardrobe(m.appearance));
      send(s.ws,{type:'wardrobe-result',appearance:p.appearance});return;
    }
    if(m.type==='input'){const v=validateWorldInput(m);if(!v){notice(s,'无效移动输入。');return;}if(v.seq<=s.lastSeq)return;const schedule=scheduleInputEdge(s,m,time,p.updatedAt);if(!schedule){notice(s,'无效移动时序。');return;}const gap=time-s.inputAt;
      // Learn application delivery gaps only during continuous held movement.
      // Idle/resume and long absences cannot inflate the next movement lease.
      s.heldInputGapSeconds=movingInput(v)&&movingInput(s.input)&&gap>=0&&gap<=2?Math.max(gap,(s.heldInputGapSeconds??0)*Math.exp(-gap/8)):0;
      s.lastSeq=v.seq;s.input=v;s.inputAt=time;s.latestAim={yaw:v.aimYaw??v.yaw,pitch:v.aimPitch??v.pitch};const frame={at:schedule.at,input:v,leaseSeconds:m.edgeSeq===undefined?inputLease(s):2,edgeSeq:s.edgeSeq,edgeAt:s.edgeScheduleAt},history=s.inputHistory;if(schedule.forceNeutral||m.edgeAt!==undefined)while(history.at(-1)?.at>=frame.at)history.pop();if(history.at(-1)?.at===frame.at)history[history.length-1]=frame;else history.push(frame);trimInputHistory(history,p.updatedAt);return;}
    if(m.type==='ping'){send(s.ws,{type:'pong',time,echo:typeof m.echo==='number'&&Number.isFinite(m.echo)?m.echo:null,inputLeaseSeconds:inputLease(s),transportRttMs:s.transportRttMs??null,inputReceiptGapSeconds:s.heldInputGapSeconds??0});return;}
    if(m.type==='cancel'||m.type==='action'&&m.kind==='cancel'){if(p.action?.kind==='zone-transit'&&time<p.action.recoverAt){p.action=null;notice(s,'传送已取消。');emit(room,{type:'action-cancelled',playerId:p.id});}return;}
    if(m.type==='action'){
      if(m.kind==='jump'&&m.requestId!==undefined){
        const requestId=isWorldJumpRequestId(m.requestId)?m.requestId:null,prefix=s.id+':jump:',serial=requestId?.startsWith(prefix)?Number(requestId.slice(prefix.length)):NaN;
        const reject=reason=>send(s.ws,{type:'jump-result',requestId,accepted:false,reason,time,player:publicPlayer(p)});
        if(!requestId||!requestId.startsWith(prefix)||!/^[1-9]\d{0,15}$/.test(requestId.slice(prefix.length))||!Number.isSafeInteger(serial)){reject('无效跳跃请求。');return;}
        if(serial<=(s.lastJumpRequestSerial??0)){reject('重复的跳跃请求。');return;}s.lastJumpRequestSerial=serial;
        if(p.arena?.respawnAt&&p.arena.respawnAt>time){reject('请等待复位。');return;}
        const result=startWorldAction(p,m,time,environmentFor(room,time));
        if(result.error){reject(result.error);if(p.action?.kind!=='jump'&&p.grounded&&(p.cooldowns.jump??0)<=time)notice(s,result.error);return;}
        room.players.set(s.id,result.player);send(s.ws,{type:'jump-result',requestId,accepted:true,time,action:result.player.action});actionEvent(room,result.player,result.event);return;
      }
      if(m.kind==='broom'&&m.requestId!==undefined){
        const requestId=isWorldJumpRequestId(m.requestId)?m.requestId:null,prefix=s.id+':land:',suffix=requestId?.startsWith(prefix)?requestId.slice(prefix.length):'',serial=Number(suffix);
        let current=p;
        const reject=reason=>{send(s.ws,{type:'broom-result',requestId,accepted:false,reason,player:publicPlayer(current)});notice(s,reason);};
        if(!/^[1-9]\d{0,15}$/.test(suffix)||!Number.isSafeInteger(serial)||serial<=(s.lastLandingRequestSerial??0)){reject('无效降落请求。');return;}
        s.lastLandingRequestSerial=serial;
        if(p.arena?.respawnAt&&p.arena.respawnAt>time){reject('请等待复位。');return;}
        const environment=environmentFor(room,time);
        const inputFrame=s.inputHistory.at(-1),startAt=inputFrame?.input.seq===m.inputSeq
          ?Math.max(p.updatedAt,Math.min(time,inputFrame.at)):time;
        current=advanceWorldPlayerToTime(p,s.inputHistory,startAt,{...environment,inputLeaseSeconds:inputLease(s)});
        room.players.set(s.id,current);
        if(current.mode!=='fly'){reject('需要在飞行中才能降落。');return;}
        const result=startWorldAction(current,m,startAt,environment);
        if(result.error){reject(result.error);return;}
        room.players.set(s.id,result.player);send(s.ws,{type:'broom-result',requestId,accepted:true,action:result.player.action});actionEvent(room,result.player,result.event);return;
      }
      if(p.arena?.respawnAt&&p.arena.respawnAt>time){notice(s,'请等待复位。');return;}
      if((m.kind==='cast'||m.kind==='giant')&&getBeijingDayMode(time,room.dayMode)!=='night'){
        if(mainParkOnly)return;
        if(m.kind==='giant'){notice(s,'巨化在夜晚开放。');return;}
        const teaching=data.npcs.some(n=>n.role==='lesson'&&worldDistance(p.position,n.position)<=n.interactionRadius);
        const trial=['anime','forest','academy'].includes(p.quest.active?.regionId)&&(p.quest.active.challenge?.targets?.some(t=>t.active&&worldDistance(p.position,t.position)<30)||data.npcs.some(n=>n.id===p.quest.active.regionId+'-core'&&worldDistance(p.position,n.position)<=n.interactionRadius));
        const flyingMatch=inQuidditch(room,p.id)&&room.quidditch.status==='running'&&isInQuidditchF(p.position,room.quidditch.config);
        if(!teaching&&!trial&&!p.arena&&!flyingMatch&&!p.indoorGames?.targets?.some(t=>worldDistance(p.position,t.position)<15)&&!p.indoorGamesG?.targets?.some(t=>worldDistance(p.position,t.position)<15)){notice(s,'元素施法在夜晚开放。');return;}
      }
      const action=m.kind==='cast'?{...m,aimSeq:s.lastSeq}:m,result=startWorldAction(p,action,time,environmentFor(room,time));if(result.error)notice(s,result.error);else{room.players.set(s.id,result.player);actionEvent(room,result.player,result.event);}return;}
    if(m.type==='park-boss'&&room.boss){
      const result=handleMainParkBoss(room,p,bossHost,m,time);
      if(result.error)send(s.ws,{type:'park-boss-feedback',message:result.error});
      return;
    }
    if(m.type==='quidditch'){if(mainParkOnly)notice(s,MAIN_PARK_CLOSED_NOTICE);else quidditchService(s,m,time);return;}
    if(m.type==='interact'){interact(s,m,time);return;}if(m.type==='travel'){performTravel(s,m.destination,time);return;}
    if(m.type==='host'){if(room.hostId!==p.id){notice(s,'只有主持人可调整演出。');return;}if(['day','night','auto'].includes(m.action))room.dayMode=m.action;
      else if(m.action==='parade'){
        updateParade(room,time);if(getBeijingDayMode(time,room.dayMode)!=='night'){notice(s,'百鬼巡游仅在夜晚开放，请先切换夜晚。');return;}if(room.parade){notice(s,'当前巡游已经安排或正在进行，请等待结束或先停止。');return;}
        room.parade=castParade(createHostParade(time,crypto.randomBytes(4).readUInt32LE(),paradeLeaderNpcId));announceParade(room,time);
      }else if(m.action==='parade-stop'){updateParade(room,time);if(!room.parade){notice(s,'当前没有正在安排或进行的巡游。');return;}stopParade(room,time);notice(s,'本场百鬼巡游已停止，当前场次不会自动重播。');}
      else if(m.action==='fireworks'){
        if(mainParkOnly&&getBeijingDayMode(time,room.dayMode)!=='night'){notice(s,'湖上烟花在万圣夜开放。');return;}
        room.fireworks={id:'host:'+crypto.randomUUID(),startAt:time+(mainParkOnly?1:3),seed:crypto.randomBytes(4).readUInt32LE(),position:data.world.lakeLife?.showPosition??{x:0,y:4,z:-190},span:mainParkOnly?188:240,duration:mainParkOnly?48:65,continuous:mainParkOnly};
      }else{notice(s,'未知主持指令。');return;}emit(room,snapshot(room));return;}
    notice(s,'未知消息。');
  }
  server.on('upgrade',(req,socket,head)=>{if(req.url!=='/ws'){socket.destroy();return;}wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));});
  function probeTransport(s){
    const at=performance.now();if(s.ws.readyState!==WebSocket.OPEN)return;
    if(at-s.transportSeenAt>=TRANSPORT_LIVENESS_MS){s.ws.terminate();return;}
    if(s.transportProbe&&at-s.transportProbe.at<5000)return;
    const probe={token:crypto.randomBytes(8),at};s.transportProbe=probe;
    s.ws.ping(probe.token,false,error=>{if(error&&s.transportProbe===probe)s.transportProbe=null;});
  }
  wss.on('connection',ws=>{
    if(sessions.size>=640){ws.close(1013,'Server full');return;}const s={ws,room:null,id:null,tokens:80,tokenAt:clock(),lastSeq:-1,transportSeenAt:performance.now()};sessions.set(ws,s);s.joinTimer=setTimeout(()=>{if(!s.room)ws.close(1008,'Join required');},10000);s.joinTimer.unref();
    ws.on('message',(raw,binary)=>{const time=clock();s.tokens=Math.min(80,s.tokens+Math.max(0,time-s.tokenAt)*50);s.tokenAt=time;if(binary||raw.length>8192||s.tokens<1){ws.close(1008,'Message limit');return;}s.tokens--;let m;try{m=JSON.parse(raw.toString());}catch{notice(s,'消息格式错误。');return;}s.transportSeenAt=performance.now();try{handle(s,m,time);}catch(error){notice(s,'请求未能执行。');console.error('World v1 request failed:',error.message);}});
    ws.on('pong',data=>{const probe=s.transportProbe;if(!probe||!data.equals(probe.token))return;const at=performance.now(),measured=Math.max(0,at-probe.at);s.transportSeenAt=at;s.transportRttMs=s.transportRttMs===undefined?measured:s.transportRttMs*.8+measured*.2;s.transportProbe=null;});
    ws.on('close',()=>{leave(s);sessions.delete(ws);});ws.on('error',()=>{});
    probeTransport(s);
  });
  function updateCombat(room,time){
    const targets=[];
    for(const p of room.players.values()){
      adventureFor(room,p,time);
      for(const t of p.quest.active?.challenge?.targets??[])if(t.active&&t.combattable!==false&&['academy','forest','anime'].includes(p.quest.active.regionId))targets.push({...t,ownerId:p.id});
      for(const t of p.indoorGames?.targets??[])if(t.active)targets.push({...t,ownerId:p.id});
      for(const t of p.indoorGamesG?.targets??[])if(t.active)targets.push({...t,ownerId:p.id});
      if(room.arena.phase==='running'&&time>=room.arena.startAt&&p.arena&&!p.arena.respawnAt)targets.push({id:'arena:'+p.id,playerId:p.id,position:{...p.position,y:p.position.y+.9},radius:.75,arenaTeam:String(p.arena.team),combattable:true});
    }
    const result=advanceElementCombat(room.combat,{time,players:room.players,targets,environment:environmentFor(room,time)});
    for(const event of result.events)emit(room,event);
    for(const hit of result.hits){
      if(!hit.targetPlayerId)continue;const target=room.players.get(hit.targetPlayerId),actor=room.players.get(hit.actorId);
      if(room.arena.phase!=='running'||time<room.arena.startAt||!actor?.arena||!target?.arena||actor.arena.team===target.arena.team||target.arena.respawnAt)continue;
      target.arena.hp=Math.max(0,target.arena.hp-hit.damage);if(target.arena.hp===0){room.arena.scores[actor.arena.team]++;target.arena.respawnAt=time+3;target.action=null;}
    }
    return result.hits;
  }
  function updateQuests(room,time,hits){
    const environment=environmentFor(room,time),dayMode=getBeijingDayMode(time,room.dayMode);
    for(const s of sessions.values()){
      if(s.room!==room)continue;let p=room.players.get(s.id);const q=p.quest.active;let result=null;
      if(q&&['forest','academy'].includes(q.regionId)){
        room.regionChallenges.delete(p.id);const state=adventureFor(room,p,time),elementHits=hits.filter(h=>h.actorId===p.id);
        result=q.regionId==='forest'?advanceForestAdventure(state,p,time,{environment,dayMode,elementHits}):advanceAcademyAdventure(state,p,time,environment,{elementHits});
      }else if(q&&['underground','ocean','anime'].includes(q.regionId)){
        room.adventures.delete(p.id);let challenge=room.regionChallenges.get(p.id);if(!challenge||challenge.startedAt!==q.startedAt||challenge.regionId!==q.regionId){challenge=createDistinctRegionChallenge(q.regionId,q.startedAt,{npcs:data.npcs,environment,timeOrigin:q.startedAt,stage:q.stage});room.regionChallenges.set(p.id,challenge);}
        result=advanceDistinctRegionChallenge(challenge,p,time,environment,{elementHits:hits.filter(h=>h.actorId===p.id)});
      }else{room.adventures.delete(p.id);room.regionChallenges.delete(p.id);p=advanceWorldQuest(p,time,data.npcs);}
      if(result){q.stage=result.stage;q.total=result.total??result.snapshot.total;q.challenge=result.snapshot;if(result.completed)q.objectivesCompletedAt??=time;if(result.failure){p=checkpointReturn(room,p,result.failure,time);notice(s,result.notice);}}
      room.players.set(p.id,p);
    }
  }
  let previousTickAt=null;
  function tick(){
    const startedAtMs=onTick?performance.now():0;
    let playerCount=0;
    const time=clock();for(const room of rooms.values()){
      if(onTick)playerCount+=room.players.size;
      const bodies=collisionsFor(room,time);
      bodies?.update(room.players.values(),Object.values(room.namedNPCs),room.cast.states.values(),time,getBeijingDayMode(time,room.dayMode)==='night'?room.parade:null);
      updateParade(room,time);
      const showOrigin=data.world.lakeLife?.showPosition??{x:0,y:4,z:-190};
      if(mainParkOnly){
        const night=getBeijingDayMode(time,room.dayMode)==='night';
        const manual=room.fireworks?.id.startsWith('host:')&&time<room.fireworks.startAt+room.fireworks.duration;
        if(!night)room.fireworks=null;
        else if(!manual){
          const next=lakeNightFireworks(time,showOrigin);
          if(room.fireworks?.id!==next.id)room.fireworks=next;
        }
      }else{
        const slot=room.dayMode==='day'?null:getNightFireworkSlot(time);
        if(slot&&slot.id!==room.lastFireworkSlot&&(!room.fireworks||time>room.fireworks.startAt+room.fireworks.duration)){
          room.fireworks={...slot,position:showOrigin};room.lastFireworkSlot=slot.id;
        }
        if(room.fireworks&&time>room.fireworks.startAt+room.fireworks.duration+8)room.fireworks=null;
      }
      for(const s of sessions.values()){if(s.room!==room)continue;let p=room.players.get(s.id);
        const transit=p.action;if(transit?.kind==='zone-transit'&&!transit.applied&&time>=transit.recoverAt&&transit.zoneId?.startsWith('npc:')){const id=transit.zoneId.slice(4),npc=room.namedNPCs[id];if(npc){for(let i=0;i<16;i++){const cub=id==='hagrid'?room.namedNPCs['hagrid-creature']:null,away=cub?Math.atan2(npc.position.z-cub.position.z,npc.position.x-cub.position.x):0,angle=away+i*Math.PI/8,point={x:npc.position.x+Math.cos(angle)*1.32,y:npc.position.y,z:npc.position.z+Math.sin(angle)*1.32},landing=safeWalkingLanding(point,environmentFor(room,time),{radius:p.giantUntil>time?1.05:.35,bodyHeight:p.giantUntil>time?5.4:1.8});if(landing&&worldDistance(landing,npc.position)<1.55&&!Object.values(room.namedNPCs).some(other=>other.id!==id&&worldDistance(landing,other.position)<1.6)){transit.target=landing;transit.targetYaw=Math.atan2(landing.x-npc.position.x,landing.z-npc.position.z);break;}}}}
        if(mainParkOnly&&transit?.kind==='zone-transit'&&!transit.applied&&!isMainParkPosition(transit.target)){p.action=null;notice(s,MAIN_PARK_CLOSED_NOTICE);}
        const beforeTravelEpoch=p.travelEpoch;p=applyWorldTransit(p,time);if(p.travelEpoch!==beforeTravelEpoch)notice(s,'已抵达，走近工作人员按 E 互动。');if(p.action?.kind==='zone-transit'&&p.action.applied&&time>=p.action.endAt)p.action=null;const pending=p.action;if(pending?.kind==='fishing-reel'&&time>=pending.recoverAt&&!pending.applied){pending.applied=true;if(pending.success){p.quest.fish++;if(room.economy){creditParkCoins(room.economy,room.walletSeats.get(p.id),1);notice(s,'钓到月鳞鱼 · +1 游园币');}}p.fishing={...p.fishing,phase:'stowed',success:pending.success,retrievedAt:time};}
        const rideBefore=p.ride,history=s.inputHistory;
        p=advanceWorldPlayerToTime(p,p.arena?.respawnAt&&time<p.arena.respawnAt?zero(p):history,time,{...environmentFor(room,time),inputLeaseSeconds:inputLease(s)});recordVisitorProgress(p);if(mainParkOnly&&(p.visitedRegions.length!==1||p.visitedRegions[0]!=='common'))p.visitedRegions=['common'];
        if(s.latestAim&&!p.action?.element){p.aimYaw=s.latestAim.yaw;p.aimPitch=s.latestAim.pitch;}
        trimInputHistory(history,p.updatedAt);
        if(rideBefore&&!p.ride&&pending?.kind==='ride-recall'){const ride=room.rides[rideBefore.id];if(ride?.seats?.[rideBefore.seatIndex]===p.id)delete ride.seats[rideBefore.seatIndex];}
        if(p.fishing?.phase==='casting'&&time>=p.fishing.waterAt)p.fishing.phase='waiting';if(p.fishing?.phase==='waiting'&&time>=p.fishing.biteAt)p.fishing.phase='bite';if(p.fishing?.phase==='bite'&&time>p.fishing.biteEndAt)p.fishing.phase='missed';
        if(p.arena?.respawnAt&&time>=p.arena.respawnAt){const team=p.arena.team,target={x:-285+(team===0?-13:13),y:10,z:-675};target.y=getWorldSurface(target,environmentFor(room,time))?.height??target.y;const q=forceWorldTravel(p,target,time);p={...q,arena:{team,hp:100,respawnAt:null}};}
        if(p.arena){const center={x:-285,z:-675};if(Math.abs(p.position.x-center.x)>25||Math.abs(p.position.z-center.z)>18)p.position={x:Math.max(-310,Math.min(-260,p.position.x)),y:p.position.y,z:Math.max(-693,Math.min(-657,p.position.z))};}
        room.players.set(s.id,p);
        bodies?.setPlayer(p,time);
      }
      quidditchEvents(room,advanceQuidditchF(room.quidditch,{time,players:room.players,environment:environmentFor(room,time)}).events);
      const context={time,players:room.players,parade:room.parade,environment:environmentFor(room,time),dayMode:getBeijingDayMode(time,room.dayMode),definitions:data.world.namedNPCs};
      if(room.economy){
        advanceParkEconomy(room.economy,{time,night:context.dayMode==='night',environment:context.environment,allowsPosition:isMainParkPosition,visitors:Array.from(room.players.values(),visitor=>visitor.position)});
        advanceParkBoss(room.boss,{time});
      }
      advanceNamedNPCs(room.namedNPCs,context);for(const p of room.players.values())p.npcHeldProp=room.namedNPCs.hagrid?._private.feedHolders[p.id]?{characterId:'hagrid',kind:'feed'}:null;
      if(data.world.lakeLife)for(const event of advanceLakeShow(room.lakeShow,{time,players:room.players,night:context.dayMode==='night',continuous:mainParkOnly}))emit(room,event);
      const activityResult=advanceParkActivities(room.activities,context);for(const n of activityResult.notices)for(const session of sessions.values())if(session.room===room&&session.id===n.playerId)notice(session,n.text);for(const event of activityResult.events)emit(room,event);
      const hits=updateCombat(room,time);updateQuests(room,time,hits);
      const indoorResult=advanceIndoorGames(room.indoor,{time,players:room.players,elementHits:hits});for(const n of indoorResult.notices)for(const s of sessions.values())if(s.room===room&&s.id===n.playerId)notice(s,n.text||n.message);for(const event of indoorResult.events)emit(room,event);
      const indoorGResult=advanceIndoorGamesG(room.indoorG,{time,players:room.players,elementHits:hits});for(const n of indoorGResult.notices)for(const s of sessions.values())if(s.room===room&&s.id===n.playerId)notice(s,n.text||n.message);for(const event of indoorGResult.events)emit(room,event);
      for(const p of room.players.values()){const{rooms,...personal}=publicIndoorGames(room.indoor,p.id,time);personal.interactions=personal.interactions.filter(i=>worldDistance(p.position,i.position)<55);p.indoorGames=personal;}
      for(const p of room.players.values()){const{rooms,...personal}=publicIndoorGamesG(room.indoorG,p.id,time);personal.interactions=personal.interactions.filter(i=>worldDistance(p.position,i.position)<55);p.indoorGamesG=personal;const h=personal.heldProp;p.indoorGHeld=h?{roomId:h.roomId,kind:h.kind,index:h.index,pickedAt:h.pickedAt}:null;}
      advanceParkCast(room.cast,{time,players:room.players,parade:room.parade});if(time-(room.castSentAt??0)>=.2){room.castSentAt=time;emit(room,{type:'cast-state',time,characters:publicParkCast(room.cast)});}
      for(const[id,r]of Object.entries(room.rides)){
        const def=data.rideDefs[id],vacated=r.phase==='boarding'&&!Object.keys(r.seats).length;
        if(!vacated&&r.phase==='boarding'&&time>=r.departAt){r.phase='running';r.startAt=r.departAt;}
        if(r.phase==='running'&&time>=r.startAt+def.duration){
          r.phase='exiting';
          for(const p of room.players.values())if(p.ride?.id===id&&p.action?.kind!=='ride-recall')exitRide(room,p,time);
        }
        if(vacated&&time>=(r.emptyRunEndAt??0)||r.phase==='exiting'&&![...room.players.values()].some(p=>p.ride?.id===id)){
          r.phase='idle';r.seats={};r.startAt=null;r.departAt=null;r.admissionClosesAt=null;r.idleSince=time;r.emptyRunEndAt=null;r.emptyBrake=null;
        }
        advanceRideQueue(room,r,time);
      }
      if(room.arena.phase==='running'&&time>=room.arena.endAt){room.arena.phase='finished';for(const p of room.players.values())p.arena=null;emit(room,{type:'notice',message:'试炼结束：'+room.arena.scores.join(' : ')});room.arena.queue=[];}
      emit(room,snapshot(room));
    }
    if(onTick){
      const intervalMs=previousTickAt===null?null:startedAtMs-previousTickAt;
      previousTickAt=startedAtMs;
      onTick({durationMs:performance.now()-startedAtMs,startedAtMs,intervalMs,roomCount:rooms.size,playerCount});
    }
  }
  const tickMs=1000/WORLD_LIMITS.tickRate;
  let tickDeadline=performance.now()+tickMs,tickTimer;
  function scheduleTick(){
    tickTimer=setTimeout(()=>{
      tick();
      // Schedule against a monotonic deadline so rounded Windows timers do
      // not add their overshoot to every simulation interval.
      tickDeadline+=tickMs;
      const after=performance.now();
      if(tickDeadline<after)tickDeadline=after+1;
      scheduleTick();
    },Math.max(1,Math.floor(tickDeadline-performance.now())));
    tickTimer.unref();
  }
  scheduleTick();
  const transportInterval=setInterval(()=>{for(const s of sessions.values())probeTransport(s);},2000);transportInterval.unref();
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,()=>{server.off('error',reject);resolve();});}).catch(error=>{clearTimeout(tickTimer);clearInterval(transportInterval);wss.close();walletStore?.close();throw error;});
  let closed=false;async function close(){if(closed)return;closed=true;clearTimeout(tickTimer);clearInterval(transportInterval);for(const ws of sessions.keys())ws.terminate();await new Promise(resolve=>wss.close(()=>resolve()));await new Promise(resolve=>server.close(()=>resolve()));walletStore?.close();}
  return{server,wss,port:server.address().port,address:server.address(),close,rooms,tick};
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const port=Number(process.env.WORLD_V1_PORT??8790);
  const stateDir=process.env.STATE_DIRECTORY??(process.platform==='win32'?path.join(ROOT,'.runtime','wallets',String(port)):null);
  const walletDb=process.env.WORLD_V1_WALLET_DB??(stateDir?path.join(stateDir,'park-wallets.sqlite'):undefined);
  const app=await createWorldV1Server({port,host:process.env.WORLD_V1_HOST??'0.0.0.0',parkScope:process.env.WORLD_V1_SCOPE??'main',constructionPreview:process.env.WORLD_V1_CONSTRUCTION_PREVIEW==='1',walletDb});
  console.log(`World 1.0 development server: http://127.0.0.1:${app.port}`);
  for(const signal of['SIGINT','SIGTERM'])process.on(signal,async()=>{await app.close();process.exit(0);});
}
