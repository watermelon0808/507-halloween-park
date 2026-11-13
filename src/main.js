import * as THREE from 'three';
import { createWorld } from './world.js';
import * as avatars from './avatar.js';
const { createSkeleton, createNPCs } = avatars;
import { RIDE_DEFS, getRidePhase, getRideProgress, getRideClock, getRideBoardingClosesAt } from './ride-state.js';
import {getRidePassengerView,retainRideActionUntilCommit} from './ride-passenger-view.js';
import { createRideAudio } from './ride-audio.js';
import { GIANT_SKILL, getGiantScale, getBeijingDayMode } from './park-rules.js';
import { createGiantEffect } from './giant-effect.js';
import { resolveAvatarSpace } from './avatar-space.js';
import { LAKE,SITES,isInLake,isOnDock,isSurfaceWater,SWIM_Y,LAKE_DOCK_HEIGHT } from './adventure-rules.js';
import { createAdventureClient, createElementFocus, bindElementButtonInterceptors } from './adventure-client.js';
import { createLakeLife } from './lake-life.js';
import { PARK_BOUNDS,DISTRICTS,EXPANSION_RIDES,ARCADE_STALLS } from './expansion-rules.js';
import { createParkGuide } from './park-guide.js';
import { createArcade } from './arcade.js';
import { QUESTS } from './quest-rules.js';
import { createQuests } from './quests.js';
import { createPassport } from './passport.js';
import { createSky } from './sky.js';
import { batchParkScenery } from './static-batch.js';
import { BROOM,resolveBroomSlidingStep,resolveBroomStep,getBroomFlightRange } from './broom-rules.js';
import {getBroomMotionPolicy,updateFlightVelocity,resolveFlightMotion} from './flight-motion.js';
import { createBroomView } from './broom-view.js';
import { loadBroomArt } from './broom-model.js';
import { OCEAN,OCEAN_CITY,OCEAN_GATE,OCEAN_SITES,OCEAN_TRANSPORTS,isInOcean,isInOceanCityAir,isOnOceanDock,isOceanSurfaceWater,resolveOceanStep } from './ocean-rules.js';
import { createRelicClient } from './relic-client.js';
import { RELIC } from './relic-rules.js';
import { createParkRendering } from './park-rendering.js';
import { loadParkPaving } from './park-paving.js';
import { loadProductionScenery } from './production-scenery.js';
import { loadProductionRides } from './production-rides.js';
import { loadExpandedRideArt } from './expanded-ride-art.js';
import { loadArcadeBooths } from './arcade-booths.js';
import { loadSubmarineArt } from './submarine-art.js';
import { loadLegacyAdventureArt } from './legacy-adventure-art.js';
import { loadWorldDetails } from './world-details-art.js';
import { loadSkeletonArt } from './skeleton-art.js';
import { loadOuterParkArt } from './outer-park-art.js';
import { loadLakeBasinArt } from './lake-basin-art.js';
import { createProductionLighting } from './production-lighting.js';
import { loadFishingView, getFishingPose } from './fishing-view.js';
import { getActionState,isActionBusy,isActionMovementLocked,getActionPosition,getJumpMotion,getActionPose } from './action-rules.js';
import { ZONE_NPCS,getWorldZone,getWorldZoneFloor,resolveWorldZoneStep,getZoneTrainPose,ZONE_TRAIN,ACADEMY_FIELD } from './world-zone-rules.js';
import { createSevenZoneWorld } from './seven-zone-world.js';
import { createWorldZoneClient, getMinecartSeatPose } from './world-zone-client.js';
import { COMMON_PORTALS } from './seven-zone-layout.js';
import { WORLD_RESIDENTS } from './world-zone-population.js';
import {getZoneNpcDialogue} from './zone-npc-dialogue.js';
import { getVisibleWorldZone } from './world-zone-visibility.js';
import { createInteractionFeedback } from './interaction-feedback.js';
import { applyZoneAtmosphere } from './zone-atmosphere.js';
import { createRealmDiscoveries } from './realm-discoveries-client.js';
import { createRealmWeather } from './realm-weather.js';
import { resolveZonePolishStep } from './zone-polish-collision.js';

const $ = id => document.getElementById(id);
let preferences = {};
try { preferences = JSON.parse(localStorage.getItem('park-preferences')) || {}; } catch {}
let lowQuality = preferences.lowQuality === true;
let reducedMotion = typeof preferences.reducedMotion === 'boolean' ? preferences.reducedMotion : matchMedia('(prefers-reduced-motion: reduce)').matches;
function savePreferences() {
  try { localStorage.setItem('park-preferences', JSON.stringify({lowQuality,reducedMotion,muted})); } catch {}
}
const canvas = $('world');
canvas.tabIndex=0;
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch { $('loading').textContent = '浏览器未能启动 WebGL，请开启硬件加速后刷新。'; throw new Error('WebGL unavailable'); }
renderer.setPixelRatio(lowQuality ? 1 : Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = !lowQuality;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const sky=createSky(scene);
scene.fog = new THREE.Fog('#a9c5be', 65, 180);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, .1, 440);
scene.add(camera);const broomView=createBroomView(camera);
const firstPersonHands=avatars.createFirstPersonHands?.(camera);
const ambient = new THREE.HemisphereLight('#c7e5ed', '#5a6551', 2);
scene.add(ambient);
const sun = new THREE.DirectionalLight('#ffdb9a', 3);
sun.position.set(-35, 65, 25); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.near = 1; sun.shadow.camera.far = 160;
Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65 });
sun.shadow.normalBias = .04; scene.add(sun,sun.target);
const parkRendering=createParkRendering({renderer,scene,camera});
const world = createWorld(scene);
const zoneWorld=createSevenZoneWorld({scene,renderer});
let activeZoneId=null,zoneLoadSerial=0,streamingZoneId;
const loadedZoneColliders=new Set();
const compiledZones=new Set();
const failedZoneLoads=new Set();
world.setQuality(lowQuality ? 'low' : 'high');
parkRendering.setQuality(lowQuality);
let productionScenery=null,productionRides=null,expandedRideArt=null,arcadeBoothArt=null,submarineArt=null,legacyAdventureArt=null,worldDetailArt=null,outerParkArt=null,lakeBasinArt=null,productionLights=null,fishingView=null,artReady=false,externalSeat=false;
loadParkPaving({material:world.surfaces.paving,renderer}).catch(error=>console.warn('步道材质暂未载入，保留本地备用材质。',error));
batchParkScenery(scene.getObjectByName('Halloween Park'),world.cameraOccluders);
scene.updateMatrixWorld(true);
const npcs = createNPCs(scene);
const entranceHost=npcs.find(npc=>npc.id==='usher');if(entranceHost)entranceHost.position.set(4,0,73);
const lakeLife=createLakeLife(scene);
function addDistrictNPC({id,name,role,position,greeting,rideId,action,gameId,zoneId,accent,route=[],patrolSpeed}){
  const avatar=createSkeleton({npc:true,accent}),point=new THREE.Vector3(position.x,position.y,position.z);
  avatar.group.position.copy(point);avatar.group.rotation.y=Math.PI;scene.add(avatar.group);
  npcs.push({id,name,role,position:point,greeting,lines:[greeting],rideId,action,gameId,zoneId,avatar,route:route.map(p=>new THREE.Vector3(p.x,p.y,p.z)),patrolSpeed});
}
for(const resident of WORLD_RESIDENTS)addDistrictNPC(resident);
for(const npc of ZONE_NPCS)if(npc.zoneId!=='ocean')addDistrictNPC({...npc,action:'worldZone',accent:0xd3b47d});
for(const portal of COMMON_PORTALS)addDistrictNPC({id:portal.id,name:`${portal.name}引路人`,role:'七域交通门廊',position:{...portal.position,z:portal.position.z+3.5},greeting:`这道门通往${portal.name}。抵达后可找当地向导接任务；随时按 M 返回主园区。`,action:'worldPortal',zoneId:portal.zoneId,accent:0xbca5df});
for(const [id,ride] of Object.entries(EXPANSION_RIDES))addDistrictNPC({...ride.ticket,role:`${DISTRICTS[ride.district].name} · 售票员`,rideId:id,greeting:ride.description,accent:0xeab576});
for(const [id,ride] of Object.entries(OCEAN_TRANSPORTS))addDistrictNPC({...ride.ticket,role:'海洋世界 · 潜艇领航员',rideId:id,greeting:ride.description,accent:0x7fdbcf});
addDistrictNPC({id:'ocean-diving-guide',name:'海港潜水向导',role:'海洋世界 · 自由潜水',position:OCEAN_SITES.diving,greeting:'主要海域可以自由呼吸。沿海底灯光寻找西城门，穿过气闸后可以在王城里步行。',action:'oceanDive',accent:0x7fdbcf});
addDistrictNPC({id:'ocean-city-guide',name:'沉冠司书',role:'沉冠海国 · 西城门',position:{x:478,y:OCEAN_CITY.floor,z:-20},greeting:'欢迎来到空气穹顶。领取王国巡礼，探索新王城；西门通道通往外海，返程潜艇停在气闸附近。',action:'worldZone',zoneId:'ocean',accent:0xc6d4a0});
addDistrictNPC({id:'ocean-palace-guide',name:'石殿守望者',role:'失落海底王国 · 遗迹探险',position:{x:530,y:OCEAN_CITY.floor,z:-31},greeting:'古殿地宫已经开启。1至4人组队潜水寻找碑文，合作解机关、躲避光束，再用火、水、雷对抗守卫。白天也能借用遗迹的元素力量。',action:'relic',accent:0xd8c585});
addDistrictNPC({id:'ocean-market-guide',name:'珊瑚集市向导',role:'失落海底王国 · 集市广场',position:{x:494,y:OCEAN_CITY.floor,z:9},greeting:'透过穹顶看看鱼群吧。沿主街向西走，可以找到城门和返程潜艇。',accent:0x9ed7c8});
for(const stall of ARCADE_STALLS)addDistrictNPC({id:`stall-${stall.id}`,name:`${stall.name}摊主`,role:`${DISTRICTS[stall.district].name} · 摊位挑战`,position:stall.position,greeting:stall.description,action:'arcade',gameId:stall.id,accent:0xba99e4});
for(const quest of QUESTS)addDistrictNPC({id:`quest-${quest.id}`,name:`${quest.name}引导员`,role:'星雾高地 · 园区挑战',position:quest.position,greeting:quest.description,action:'quest',gameId:quest.id,accent:0xa7dbba});
for(const [action,site] of Object.entries(SITES)){
  const avatar=createSkeleton({npc:true,accent:action==='fishing'?0x78c6b0:action==='diving'?0x6faee9:0xeac17e});
  const position=new THREE.Vector3(site.x,site.y,site.z);avatar.group.position.copy(position);avatar.group.rotation.y=Math.PI;scene.add(avatar.group);
  const content={fishing:['骨钓师','湖畔钓鱼向导','想试试手气吗？抛竿后等浮漂咬钩，再按 B 收竿。'],diving:['泡泡教练','潜水向导','水下有鱼群、鲨鱼和幽灵。按空格上浮、T 下潜，R 回水面。'],photo:['咔嚓先生','湖畔摄影师','叫上同学，六秒倒计时后一起留张合照。其他人按 P 就能加入。']}[action];
  npcs.push({id:'site-'+action,name:content[0],role:content[1],greeting:content[2],lines:[content[2]],position,avatar,route:[],action});
}
const rides = new Map(world.attractions.filter(a => ['ride','transport'].includes(a.type)).map(a => [a.id, a]));
const local = createSkeleton(); scene.add(local.group);
const localGiantEffect=createGiantEffect(scene);
const player = { position: new THREE.Vector3(-2.4, 0, 78), yaw: 0, moving: false, seated: false, rideId: null, seatIndex: -1,rideState:null,mode:'walk',flightType:null,broomOwned:false };
const remotes = new Map(), keys = new Set(), labels = [];
let ws, myId = '', hostId = '', joined = false, connecting = false, modePending=false, dayMode = getBeijingDayMode(Date.now()), night = 0;
let timeMode='auto',selfState={giantUntil:0,giantReadyAt:0};
const beijingClock=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
let yaw = 0, pitch = -.12, firstPerson = false, vertical = 0, serverOffset = 0, lastSend = 0, waveUntil = 0;
let travelEpoch=0,travelRequestId=0,travelPendingId=null,travelTimer;
let near = null, talking = null, lineIndex = 0, toastTimer, dragging = false;
let rideSessions = {}, beforeRide = null, boardingRequest = false, muted = preferences.muted === true;
let cameraTransition=null,sceneTransitionActive=false,transitionTimer,transitionGuard;
let roomEvents={},frameTime=0;
function castOrigin(message){
  const actor=message.id===myId?(firstPerson?firstPersonHands:local):remotes.get(message.id)?.avatar;
  const right=actor?.getHandPosition?.('right');
  if(right&&(message.element==='water'||message.action?.kind==='element-water')){const left=actor.getHandPosition('left');if(left)right.add(left).multiplyScalar(.5);}
  return right??null;
}
const focusAim=createElementFocus(canvas);
const adventure=createAdventureClient({scene,renderer,send,toast,onCue:kind=>audio.feedback(kind),onAimRequested:focusAim,getActionActors:actionPlayers,getCastOrigin:castOrigin,getState:()=>({player,selfState,dayMode,hostId,myId,events:roomEvents,time:frameTime,yaw,pitch,flightBlocked:quests.active||relic.active,relicActive:relic.active,zoneMission:worldZone.state.mission,inputBlocked:modalOpen()})});
$('ability-hud').addEventListener('click',event=>{if(event.target.closest('button')?.id!=='collection-open')canvas.focus({preventScroll:true});});
const guide=createParkGuide({getPlayer:()=>player,release,onTravel:requestTravel});
const passport=createPassport({release});
const arcade=createArcade({onResult:({id,score})=>passport.stamp('arcade',id,score)});
const quests=createQuests({scene,send,toast,release,getState:()=>({player,myId,dayMode,time:frameTime,yaw,pitch,scale:getGiantScale(selfState,frameTime),selfState}),onResult:({id,score,success})=>{if(success)passport.stamp('quest',id,score);}});
const relic=createRelicClient({scene,send,toast,release,getState:()=>({player,selfState,myId,time:frameTime,yaw,pitch,dayMode}),onWarp:({position,mode,yaw:heading})=>{quests.stop();guide.close();arcade.close();passport.close();for(const id of ['invite-dialog','collection-dialog','photo-dialog'])if($(id).open)$(id).close();release();player.position.set(position.x,position.y,position.z);Object.assign(player,{mode,flightType:null,seated:false,rideId:null,seatIndex:-1});vertical=0;modePending=false;yaw=heading??0;player.yaw=yaw;pitch=0;selfState.giantUntil=0;local.group.scale.setScalar(1);$('dialogue').hidden=true;$('ride-result').hidden=true;closeHelp();talking=null;},onComplete:()=>{passport.stamp('quest','relic');toast('遗迹合作探险完成，游园手册已盖章！');}});
const realmWeather=createRealmWeather(scene);
const discoveries=createRealmDiscoveries({scene,getTemplate:name=>zoneWorld.getTemplate(name),getState:()=>({player,selfState,myId,time:frameTime,joined,relicActive:relic.active,inputBlocked:modalOpen()}),send,toast,release,onFeedback:event=>interactionFeedback.event(event)});
const worldZone=createWorldZoneClient({scene,send,toast,release,onTravel:requestTravel,onWarp:arriveByZone,getTemplate:name=>name==='ghost-water'?worldDetailArt?.getTemplate(name):zoneWorld.getTemplate(name),getPlayers:()=>[...remotes.values()].map(remote=>remote.state),getBallObjects:()=>zoneWorld.getBallObjects?.(),getPlayerHand:id=>(id===myId?(firstPerson?firstPersonHands:local):remotes.get(id)?.avatar)?.getHandPosition('right'),getState:()=>({player,selfState,myId,time:frameTime,yaw,pitch,dayMode}),onComplete:({kind,id,score})=>passport.stamp(kind,id,score)});
const parkGroups=['Halloween Park','highland-quests','star-lake-life'].map(name=>scene.getObjectByName(name)).filter(Boolean);
world.colliders.push(...quests.colliders);
bindElementButtonInterceptors({getButton:id=>$('element-'+id),command:key=>quests.command(key),focusAim});
const rideCount=Object.values(RIDE_DEFS).filter(d=>!d.transport).length,projectCount=rideCount+ARCADE_STALLS.length+QUESTS.length+11;
$('project-summary').textContent=`七大主区 · ${projectCount} 项体验 · 学院特快与3对3飞行赛`;
$('guide-intro').textContent=`${projectCount} 项体验。先选择区域或地点，传送到入口后按 E 与 NPC 交谈；U 查看本区任务与跨区交通。`;
$('realm-discovery-dialog').addEventListener('close',()=>canvas.focus({preventScroll:true}));
$('return-home').onclick=()=>guide.travelHome();
const waypointBeacon=new THREE.Mesh(new THREE.ConeGeometry(.36,.74,4),new THREE.MeshBasicMaterial({color:'#ffd693',toneMapped:false}));
waypointBeacon.rotation.z=Math.PI;waypointBeacon.visible=false;scene.add(waypointBeacon);
$('guide-open').onclick=()=>guide.open();
$('guide-open').title='全园地图与传送；遗迹路线可在探险面板查看。';
const rideTimes = {}, audio = createRideAudio();
const interactionFeedback=createInteractionFeedback({onCue:kind=>audio.feedback(kind)});
audio.setMuted(muted);
const seatMatrix = new THREE.Matrix4(), lookEuler = new THREE.Euler(0,0,0,'YXZ'), lookQuaternion = new THREE.Quaternion(), seatUp = new THREE.Vector3(0,1,0);
const minecartMounts=new WeakMap(),cartRotation=new THREE.Quaternion();
const clock = new THREE.Timer(); clock.connect(document);
const daySky = new THREE.Color('#add3cf'), nightSky = new THREE.Color('#14283e');
const forward = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3(), head = new THREE.Vector3(), desired = new THREE.Vector3();
const moveVelocity=new THREE.Vector3(),cameraGoal=new THREE.Vector3(),cameraGoalRotation=new THREE.Quaternion();
const projected = new THREE.Vector3(), ray = new THREE.Ray(), rayHit = new THREE.Vector3();
const cameraRaycaster=new THREE.Raycaster(),cameraHits=[];
const cameraBoxes = [];
function rebuildCameraBoxes(){cameraBoxes.splice(0,cameraBoxes.length,...world.colliders.map(c=>new THREE.Box3(new THREE.Vector3(c.minX,c.minY??0,c.minZ),new THREE.Vector3(c.maxX,c.maxY??9,c.maxZ))));}
rebuildCameraBoxes();
const params = new URLSearchParams(location.search);
$('room').value = (params.get('room') || 'CLASS').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24) || 'CLASS';
try { $('name').value = localStorage.getItem('park-name') || '骷髅同学'; } catch {}

function toast(text) { $('toast').textContent = text; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3200); }
function send(data) { if (ws?.readyState !== WebSocket.OPEN)return false;if(data.type==='mode'){if(modePending||travelPendingId!==null)return false;modePending=true;}ws.send(JSON.stringify(data.type==='move'?{...data,travelEpoch}:data));return true; }
function beginSceneTransition(callback){
  release();sceneTransitionActive=true;$('scene-transition').classList.add('cover');clearTimeout(transitionTimer);clearTimeout(transitionGuard);
  if(callback)transitionTimer=setTimeout(callback,190);
  transitionGuard=setTimeout(endSceneTransition,4500);
}
function endSceneTransition(){clearTimeout(transitionTimer);clearTimeout(transitionGuard);sceneTransitionActive=false;$('scene-transition').classList.remove('cover');}
function sendRideLeave(){if(getRidePassengerView(localActionPlayer(),frameTime).reserved&&player.rideState!=='exiting')send({type:'ride',action:'leave'});}
function requestTravel(destination){
  if(!joined||ws?.readyState!==WebSocket.OPEN){guide.failTravel('连接已断开，请重新入园后再传送。');return;}
  if(travelPendingId!==null)return;
  release();travelPendingId=++travelRequestId;
  beginSceneTransition(()=>send({type:'teleport',destination,requestId:travelPendingId}));
  clearTimeout(travelTimer);travelTimer=setTimeout(()=>{travelPendingId=null;endSceneTransition();guide.failTravel('传送等待超时，请检查连接后再试。');},10000);
}
async function prepareWorldAt(position){
  const id=getVisibleWorldZone(position,activeZoneId)?.id??null,serial=++zoneLoadSerial;
  let record=null;
  try{if(id)record=await zoneWorld.load(id);if(id==='academy'&&!zoneWorld.getBallObjects())throw new Error('Academy ball models are missing');}catch(error){failedZoneLoads.add(id);throw error;}
  failedZoneLoads.delete(id);
  if(serial!==zoneLoadSerial)return false;
  if(record&&!compiledZones.has(id)){await renderer.compileAsync(record.root,camera,scene);compiledZones.add(id);if(serial!==zoneLoadSerial)return false;}
  if(record&&!loadedZoneColliders.has(id)){
    if(id==='ocean')world.oceanScenery?.replaceCity?.();
    world.colliders.push(...record.colliders);world.cameraOccluders.push(...record.cameraOccluders);loadedZoneColliders.add(id);rebuildCameraBoxes();
  }
  await zoneWorld.setActive(id);activeZoneId=id;
  productionLights?.setMarkers([...(productionScenery?.lightMarkers||[]),...(worldDetailArt?.lightMarkers||[]),...(outerParkArt?.lightMarkers||[]),...(zoneWorld.get('common')?.lightMarkers||[]),...(record?.lightMarkers||[])]);
  scene.updateMatrixWorld(true);return true;
}
async function arriveByZone(message){
  if(!Number.isInteger(message.travelEpoch)||message.travelEpoch<travelEpoch)return;
  const epoch=message.travelEpoch;travelEpoch=epoch;
  beginSceneTransition();
  try{if(!await prepareWorldAt(message.position)||epoch!==travelEpoch)return;}catch(error){if(epoch!==travelEpoch)return;console.error(error);endSceneTransition();return toast('区域载入失败，请用地图返回主园区后重试。');}
  if(!joined)return endSceneTransition();
  release();player.position.set(message.position.x,message.position.y,message.position.z);
  Object.assign(player,{mode:message.mode||'walk',flightType:null,seated:false,rideId:null,seatIndex:-1,moving:false});
  vertical=0;moveVelocity.set(0,0,0);modePending=false;yaw=message.yaw??0;pitch=-.12;player.yaw=yaw;
  endSceneTransition();
}
async function arriveByTravel(message){
  if(!Number.isInteger(message.travelEpoch)||message.travelEpoch<travelEpoch)return;
  travelEpoch=message.travelEpoch;clearTimeout(travelTimer);
  try{if(!await prepareWorldAt(message.position))return;}catch(error){if(message.travelEpoch!==travelEpoch)return;console.error(error);travelPendingId=null;endSceneTransition();guide.failTravel('区域载入失败，请重新选择目的地。');return;}
  if(message.travelEpoch!==travelEpoch)return;
  travelPendingId=null;
  relic.reset();quests.stop();arcade.close();passport.close();guide.finishTravel();
  for(const id of ['invite-dialog','collection-dialog','photo-dialog','world-zone-dialog'])if($(id)?.open)$(id).close();
  audio.stop();finishRideView();release();boardingRequest=false;modePending=false;vertical=0;moveVelocity.set(0,0,0);fishingView?.reset();endSceneTransition();
  Object.assign(player,{mode:'walk',flightType:null,seated:false,rideId:null,seatIndex:-1,moving:false});
  player.position.set(message.position.x,message.position.y,message.position.z);
  yaw=message.yaw??0;pitch=-.12;player.yaw=yaw;selfState.giantUntil=0;local.group.scale.setScalar(1);local.group.position.copy(player.position);
  $('dialogue').hidden=true;$('ride-result').hidden=true;closeHelp();talking=null;near=null;lastSend=0;
  canvas.focus({preventScroll:true});
  toast(message.destination?.startsWith('discovery:')?`已抵达${message.name}。按 E 开始见闻，I 查看记录。`:`已抵达${message.name}。走近 NPC 按 E 交谈。`);
}
function castGiant(){
  if(!joined)return;
  if(isActionBusy(selfState.action,frameTime))return toast('先完成当前动作，再施放巨化。');
  if(relic.active)return toast('遗迹中使用 Z 火焰、X 水流、C 闪电对抗守卫。');
  if(quests.id==='maze')return toast('迷宫通道较窄，请完成挑战或按 J 离开后再巨化。');
  const now=performance.now()/1000+serverOffset;
  if(player.seated)return toast('先下车，再释放巨化。');
  if(player.mode==='fly'&&player.flightType==='broom')return toast('先落地收起扫帚，再释放巨化。');
  if(dayMode!=='night')return toast('万圣夜才能释放巨化。');
  if(isInOceanCityAir(player.position)&&!isInOceanCityAir({...player.position,y:player.position.y+1.8*GIANT_SKILL.scale}))return toast('这里太靠近穹顶，请走到更开阔的地方再巨化。');
  if(selfState.giantReadyAt>now)return toast(`巨化冷却中，还需 ${Math.ceil(selfState.giantReadyAt-now)} 秒。`);
  send({type:'ability',ability:'giant'});
}
$('giant-button').onclick=castGiant;
$('time-auto').onclick=()=>{if(hostId!==myId)return toast('只有房主可以调整昼夜。');send({type:'setTime',mode:'auto'});};
function release() { document.exitPointerLock?.(); keys.clear(); dragging = false; }
function modalOpen() { return sceneTransitionActive||travelPendingId!==null||discoveries.modal||worldZone.modal||relic.modal||guide.active||passport.active||quests.modal||arcade.active||adventure.isModal() || $('park-menu').open || $('invite-dialog').open || !$('ride-result').hidden || $('help-panel').open || !$('dialogue').hidden; }
function setView(first) { if(first!==firstPerson&&joined&&!reducedMotion)cameraTransition={position:camera.position.clone(),rotation:camera.quaternion.clone(),start:performance.now()/1000};firstPerson = first; $('view').textContent = `${firstPerson ? '第一人称' : '第三人称'} · V`; }
function finishRideView() {
  document.body.classList.remove('riding'); $('ride-hud').hidden = true; $('ride-countdown').hidden = true;
  if (beforeRide) { yaw=beforeRide.yaw; pitch=beforeRide.pitch; setView(beforeRide.firstPerson); beforeRide=null; }
  camera.up.set(0,1,0); camera.fov=65; camera.updateProjectionMatrix();
}
function takeTicket() {
  if(talking?.action){
    const {action,gameId,zoneId}=talking;
    if(['arcade','quest','relic'].includes(action)&&player.mode!=='walk')return toast('先落地或上岸，再来参加挑战。');
    $('dialogue').hidden=true;talking=null;
    if(action==='worldPortal'){requestTravel(`zone:${zoneId}`);}else if(action==='worldZone'){quests.stop();release();worldZone.site(zoneId);}else if(action==='relic'){quests.stop();release();relic.open();}else if(action==='arcade'){quests.stop();release();if(!arcade.open(gameId))toast('这个摊位暂未开放。');}else if(action==='quest'){release();quests.start(gameId);}else adventure.site(action);
    return;
  }
  if (!joined || boardingRequest || getRidePassengerView(localActionPlayer(),frameTime).reserved || !talking?.rideId) return;
  if(selfState.fishing)return toast('请先收线、收起钓竿，再来检票。');
  if(isActionBusy(selfState.action,frameTime))return toast('先完成当前动作，再来检票。');
  if(player.mode!=='walk')return toast('请先落地或上岸，再找售票员入场。');
  if (player.position.distanceTo(talking.position)>3.5) return toast('请先走到售票员面前。');
  const id=talking.rideId, phase=getRidePhase(rideSessions[id],performance.now()/1000+serverOffset);
  if(phase==='running'||phase==='finished'||phase==='boarding'&&frameTime>getRideBoardingClosesAt(rideSessions[id]))return toast('这一班正在准备出发，请在售票处等下一班。');
  audio.unlock(); release(); boardingRequest=true;
  quests.stop();
  beginSceneTransition(()=>send({type:'ride',action:'board',rideId:id})); updateTicketDialogue(performance.now()/1000+serverOffset);
}
function updateTicketDialogue(now) {
  if($('dialogue').hidden||!talking?.rideId)return;
  const id=talking.rideId,def=RIDE_DEFS[id],session=rideSessions[id],phase=getRidePhase(session,now);
  const closing=phase==='boarding'&&now>getRideBoardingClosesAt(session);
  $('ticket-enter').disabled=boardingRequest||closing||phase==='running'||phase==='finished';
  $('npc-ride-status').textContent=phase==='running'?`这一班正在运行，还需 ${Math.max(1,Math.ceil(session.startAt+session.duration-now))} 秒。请稍等。`:closing?'本班检票已结束，正在确认所有人坐稳。':phase==='boarding'?`正在检票，${Math.max(1,Math.ceil(session.startAt-now))} 秒后出发。现在可以加入。`:`${def.name} · 一轮 ${def.duration} 秒 · 课堂试玩免费`;
  $('ticket-enter').textContent=boardingRequest?'正在检票…':'1 · 领取体验票并入场';
}
$('ticket-enter').onclick=takeTicket;
$('close-result').onclick=()=>$('ride-result').hidden=true;
$('ride-forward').onclick=()=>{ yaw=0;pitch=0;setView(true); };
function updateSound() {
  audio.setMuted(muted);
  for(const id of ['ride-mute','sound']) { $(id).textContent=`声音：${muted?'关':'开'}`;$(id).setAttribute('aria-pressed',String(muted)); }
}
$('ride-mute').onclick=$('sound').onclick=()=>{muted=!muted;updateSound();savePreferences();};
updateSound();
$('ride-exit').onclick=sendRideLeave;
function label(text, object) {
  const element = document.createElement('div'); element.className = 'label'; element.textContent = text; $('labels').append(element);
  const item = { element, object }; labels.push(item); return item;
}
for (const npc of npcs) {
  const project=String(npc.id).startsWith('zone-host-');
  const item=label(npc.rideId?`${RIDE_DEFS[npc.rideId].name}售票员 · E`:project?`${npc.name} · 本区项目 · E`:npc.name,npc.avatar.group);
  item.parkOnly=true;if(project)item.element.classList.add('project-npc-label');
}
for(const ghost of lakeLife.interactables){const item=label(ghost.name,ghost.avatar.group);item.onlyNight=true;item.medium=ghost.medium;item.parkOnly=true;}
function updatePlayers(message) {
  if(Number.isFinite(message.time))serverOffset=message.time-performance.now()/1000;
  rideSessions=message.rideSessions || {};
  roomEvents=message.events||{};
  updateTicketDialogue(message.time);
  const present = new Set();
  for (const p of message.players) {
    if (p.id === myId) {
      if(!relic.active){if(p.mode&&p.mode!==player.mode&&(['fly','dive'].includes(player.mode)||['fly','dive'].includes(p.mode))){player.position.set(p.x,p.y,p.z);vertical=0;}if(p.mode)player.mode=p.mode;}
      player.flightType=p.flightType||null;player.broomOwned=!!p.broomOwned;selfState=p;Object.assign(player,{seated:!!p.seated,rideId:p.rideId??null,seatIndex:p.seatIndex??-1,rideState:p.rideState??null});continue;
    }
    present.add(p.id);
    let remote = remotes.get(p.id);
    if (!remote) {
      const avatar = createSkeleton({ accent: p.accent }); scene.add(avatar.group);
      avatar.group.position.set(p.x, p.y, p.z);
      remote = { avatar, effect:createGiantEffect(scene),label: label(p.name, avatar.group), state: p, waveUntil: 0 }; remotes.set(p.id, remote);
    }
    const turn=p.yaw-(remote.state?.yaw??p.yaw);remote.flightBank=THREE.MathUtils.clamp(-Math.atan2(Math.sin(turn),Math.cos(turn))*10,-1,1);remote.state = p;
  }
  for (const [id, remote] of remotes) if (!present.has(id)) {
    adventure.forgetActor(id);
    remote.avatar.dispose(); remote.effect.dispose();remote.label.element.remove(); labels.splice(labels.indexOf(remote.label), 1); remotes.delete(id);
  }
  hostId = message.hostId; dayMode = message.dayMode;timeMode=message.timeMode||'auto';
  $('room-status').textContent = `${$('room').value.toUpperCase()} · ${message.playerCount??message.players.length}/20${hostId === myId ? ' · 房主' : ''}`;
  $('time').textContent = `${dayMode === 'day' ? '切换夜晚' : '切换白天'} · N`;
  $('time').title = hostId === myId ? '为整个房间切换昼夜' : '仅房主可以切换昼夜';
  $('time-auto').textContent=timeMode==='auto'?'自动同步中':'恢复实时';
  $('time-auto').disabled=timeMode==='auto'||hostId!==myId;
  $('time-auto').title='北京时间 20:00 进入万圣夜，06:00 恢复白天；仅房主可恢复自动同步。';
}
$('join').addEventListener('submit', event => {
  event.preventDefault(); if (connecting || joined) return;
  connecting = true; $('enter').disabled = true; $('join-status').textContent = '正在连接房间…';
  audio.unlock();
  try { localStorage.setItem('park-name', $('name').value); } catch {}
  const room = $('room').value.toUpperCase(); $('room').value = room;
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws?room=${encodeURIComponent(room)}&name=${encodeURIComponent($('name').value)}`);
  ws.addEventListener('message', event => {
    const msg = JSON.parse(event.data);
    if(msg.type==='mode'&&msg.reason==='relic-exit')relic.reset();
    if(msg.type!=='welcome')relic.handle(msg);
    adventure.handle(msg);
    if(msg.type==='world-feedback'&&msg.playerId===myId&&msg.source!=='discovery')interactionFeedback.event(msg);
    quests.handle?.(msg);
    worldZone.handle(msg);discoveries.handle(msg);
    fishingView?.handle(msg);
    if(msg.type==='action'){
      if(msg.id===myId){
        const enteringTransit=msg.action&&['zone-transit','minecart-ride'].includes(msg.action.kind)&&msg.action.id!==selfState.action?.id;
        selfState={...selfState,action:retainRideActionUntilCommit({...selfState,rideId:player.rideId,rideState:player.rideState},msg)?selfState.action:msg.action};modePending=false;
        if(enteringTransit){if(!reducedMotion)cameraTransition={position:camera.position.clone(),rotation:camera.quaternion.clone(),start:performance.now()/1000};yaw=0;pitch=-.08;}
      }
      else if(remotes.has(msg.id)){const state=remotes.get(msg.id).state;if(!retainRideActionUntilCommit(state,msg))state.action=msg.action;}
    }
    if(msg.type==='aim'){
      const actor=msg.id===myId?selfState:remotes.get(msg.id)?.state;
      if(actor?.action?.id===msg.actionId&&msg.seq>(actor.action.aimSeq??-1))Object.assign(actor.action,{direction:msg.direction,aimSeq:msg.seq,aimAt:msg.time});
    }
    if (msg.type === 'welcome') {
      myId = msg.id; serverOffset = msg.time - performance.now() / 1000;
      const self = msg.players.find(p => p.id === myId); player.position.set(self.x, self.y, self.z);
      travelEpoch=self.travelEpoch??0;travelRequestId=0;travelPendingId=null;clearTimeout(travelTimer);guide.finishTravel();
      Object.assign(player, { seated: false, rideId: null, seatIndex: -1,mode:self.mode||'walk',flightType:self.flightType||null,broomOwned:!!self.broomOwned });
      joined = true; connecting = false; modePending=false; $('welcome').hidden = true; $('hud').hidden = false;
      boardingRequest=false;relic.handle(msg);updatePlayers(msg);prepareWorldAt(player.position).catch(console.error);$('join-status').textContent='已连接房间。';toast('入园扫帚已领取！F 骑乘，M 看地图；走近 NPC 按 E 对话。');
    } else if (msg.type === 'teleport') arriveByTravel(msg);
    else if (msg.type === 'state') updatePlayers(msg);
    else if (msg.type === 'ride') {
      moveVelocity.set(0,0,0);
      const previous = rides.get(player.rideId);
      const previousRideState=player.rideState,wasReserved=!!player.rideId;boardingRequest=false;
      const phase=msg.phase||(msg.seated?'waiting':'idle');
      Object.assign(player, { seated:!!msg.seated, rideId:msg.rideId??null, seatIndex:msg.seatIndex??-1,rideState:['finished','idle'].includes(phase)?null:phase });
      if(Object.hasOwn(msg,'action'))selfState={...selfState,action:msg.action};
      if(Number.isSafeInteger(msg.travelEpoch))travelEpoch=msg.travelEpoch;
      if(!['finished','idle'].includes(phase)) {
        local.group.scale.setScalar(1);
        if(msg.session)rideSessions[msg.rideId]=msg.session;
        if(!wasReserved)beforeRide={firstPerson,yaw,pitch};
        if(phase==='waiting'&&previousRideState==='boarding'){yaw=0;pitch=0;setView(true);endSceneTransition();}
        $('dialogue').hidden=true;talking=null;$('ride-result').hidden=true;document.body.classList.add('riding');$('ride-hud').hidden=false;
        if(phase==='boarding')toast('座位已预留，准备落座；坐稳后才开始乘坐。');
        else if(phase==='exiting'){audio.stop();toast(msg.action?.reason==='early'?'正在安全退出，返回后才恢复步行。':'本轮已停稳，完成离座后领取成绩。');}
        else if(phase==='waiting')toast('已经坐稳，等待本班出发。V 可切换视角。');
      } else {
        endSceneTransition();
        if(msg.position)player.position.set(msg.position.x,msg.position.y,msg.position.z);
        else if(previous)player.position.copy(previous.boarding);
        vertical=0;release();finishRideView();
        if(msg.completed){const definition=RIDE_DEFS[msg.completedRideId];if(!definition.transport)passport.stamp('ride',msg.completedRideId);audio.update({rideId:msg.completedRideId,phase:'finished'});$('result-title').textContent=`${definition.name} · ${definition.transport?'已抵达':'完成'}`;$('result-detail').textContent=definition.transport?(msg.completedRideId==='oceanOut'?'已进入穹顶王国。这里可以正常步行，西门通往外海，返程领航员在气闸附近。':'已回到地面海港。可以继续逛园区，或找潜水向导下海。'):'已平稳返回设施入口。想再坐一轮，可以回到门口找售票员重新领票。';if(definition.transport)yaw=msg.completedRideId==='oceanOut'?-Math.PI/2:0;$('ride-result').hidden=false;}
        else {audio.stop();toast('已结束乘坐，回到设施入口。');}
      }
    } else if(msg.type==='mode'){
      modePending=false;
      const previousMode=player.mode;
      const previousFlightType=player.flightType;
      player.mode=msg.mode;player.flightType=msg.flightType||null;if(typeof msg.broomOwned==='boolean')player.broomOwned=msg.broomOwned;player.position.set(msg.position.x,msg.position.y,msg.position.z);vertical=0;
      if(msg.flightType==='broom'){selfState.giantUntil=0;local.group.scale.setScalar(1);}
      if(Number.isFinite(msg.yaw))player.yaw=msg.yaw;
      $('dialogue').hidden=true;$('ride-result').hidden=true;talking=null;
      if(msg.reason==='ocean-blocked')toast('穹顶阻挡了这条路线，请从西侧气闸进出。');
      else if(msg.mode==='dive'){const sea=isInOcean(player.position.x,player.position.z),atGate=sea&&Math.abs(player.position.x-OCEAN_GATE.x)<22&&Math.abs(player.position.z-OCEAN_GATE.z)<8&&player.position.y<-30;if(!atGate){setView(true);yaw=Math.atan2(player.position.x-(sea?OCEAN.x:LAKE.x),player.position.z-(sea?OCEAN.z:LAKE.z));pitch=-.12;}toast(sea?'已进入海域。WASD 游动，空格上浮、T 下潜；从西门气闸进入王城。':'潜入湖底。WASD 游动，空格上浮，T 下潜，R 回水面。');}
      else if(msg.mode==='walk'&&isInOceanCityAir(player.position))toast('已进入空气穹顶，可以正常步行。西门附近可乘返程潜艇。');
      if(msg.mode==='fly')toast(msg.reason==='broom-blocked'?'前方是建筑，请绕行或飞到屋顶上方。':msg.flightType==='broom'?'已骑上扫帚！WASD 水平飞行，空格上升、T 下降，Shift 加速。':'幽灵飞行！空格上升，T 下降，F 降落。');
      if(msg.mode==='walk'&&previousMode==='fly')toast(previousFlightType==='broom'?'已降落并收起扫帚，继续步行探索。':'已降落，继续步行探索。');
      if(msg.reason==='photo'){release();setView(false);yaw=Math.PI;toast('已站好合照位置，G 挥手，等待倒计时。');}
    } else if(msg.type==='ability'&&msg.ability==='giant'){
      if(msg.id===myId){selfState.giantUntil=msg.until;selfState.giantReadyAt=msg.readyAt;setView(false);toast('万圣巨化！体型变为 3 倍，持续 10 秒。');}
    } else if (msg.type === 'emote') {
      if (msg.id === myId) waveUntil = performance.now() + 2200;
      else if (remotes.has(msg.id)) remotes.get(msg.id).waveUntil = performance.now() + 2200;
    } else if (msg.type === 'error') { endSceneTransition();if(msg.requestId===travelPendingId){travelPendingId=null;clearTimeout(travelTimer);guide.failTravel(msg.message);}modePending=false;boardingRequest=false;updateTicketDialogue(performance.now()/1000+serverOffset);toast(msg.message); $('join-status').textContent = msg.message; }
  });
  ws.addEventListener('close', () => {
    endSceneTransition();fishingView?.reset();moveVelocity.set(0,0,0);
    const wasJoined = joined; joined = false; connecting = false;modePending=false;travelPendingId=null;clearTimeout(travelTimer);guide.failTravel('连接已断开，请重新入园。');release();audio.stop();finishRideView();boardingRequest=false;
    for(const id of ['invite-dialog','park-menu'])if($(id).open)$(id).close();closeHelp();$('dialogue').hidden=true;talking=null;$('ride-result').hidden=true;
    relic.reset();guide.close();arcade.close();passport.close();quests.stop();
    adventure.reset();worldZone.reset();discoveries.reset();zoneWorld.setActive(null);activeZoneId=null;roomEvents={};
    $('welcome').hidden = false; $('hud').hidden = true; $('enter').disabled = false;
    if (wasJoined) $('join-status').textContent = '连接断开。确认主机仍在运行，再次入园。';
    else if ($('join-status').textContent === '正在连接房间…') $('join-status').textContent = '无法连接房间，请确认服务器正在运行。';
  });
  ws.addEventListener('error', () => { $('join-status').textContent = '房间连接失败，请重试。'; });
});
function toggleView() { setView(!firstPerson); }
function toggleTime() { if (hostId !== myId) return toast('昼夜由房主统一切换。'); send({ type: 'setTime', mode: dayMode === 'day' ? 'night' : 'day' }); }
function interact() {
  if (!joined) return;
  if(relic.active)return relic.interact();
  if (getRidePassengerView(localActionPlayer(),frameTime).reserved) return sendRideLeave();
  if (!$('dialogue').hidden) { $('dialogue').hidden = true; talking = null; return; }
  if (!near) return;
  if (near.kind === 'npc'||near.kind==='ghost') {
    release(); talking = near.object; lineIndex = -1;
    const contextual=getZoneNpcDialogue(talking,{worldZone:worldZone.state,dayMode,time:frameTime});
    talking.conversationLines=contextual?.lines??talking.lines;lineIndex=contextual?0:-1;
    $('npc-role').textContent = talking.role||'夜游幽灵'; $('npc-name').textContent = talking.name; $('npc-line').textContent = contextual?.greeting??talking.greeting; $('dialogue').hidden = false;
    $('ticket-enter').hidden=!(talking.rideId||talking.action);$('npc-ride-status').hidden=!talking.rideId;
    $('next-line').hidden=!!talking.rideId||!!talking.action&&!contextual;$('next-line').textContent=contextual?'询问提示与近况':'再聊一句';$('close-dialogue').textContent=talking.rideId||talking.action?'2 · 稍后再来':'继续逛（E）';
    if(talking.action){$('ticket-enter').disabled=false;$('ticket-enter').textContent={worldPortal:'1 · 穿过异域之门',worldZone:'1 · 查看本区项目',fishing:'1 · 开始钓鱼',diving:'1 · 潜入湖底',photo:'1 · 召集合照',arcade:'1 · 开始挑战',quest:'1 · 进入园区挑战',relic:'1 · 组队探索遗迹',oceanDive:'1 · 开始自由潜水',oceanGate:'1 · 从西门出城游泳'}[talking.action];}
    updateTicketDialogue(performance.now()/1000+serverOffset);
  } else toast('幽灵庄园已建成外观，室内解谜会在后续开放。');
}
$('view').onclick = toggleView; $('time').onclick = toggleTime; $('interact').onclick = interact;
function closeHelp(){if($('help-panel').open)$('help-panel').close();}
$('help').onclick = () => { release();if($('park-menu').open)$('park-menu').close();$('help-panel').showModal();$('help-title').tabIndex=-1;$('help-title').focus({preventScroll:true});$('help-panel').scrollTop=0; };
const qualityButton=$('quality');
function updateQualityLabel(){qualityButton.textContent=`画质：${lowQuality?'流畅':'细节'}`;qualityButton.setAttribute('aria-pressed',String(lowQuality));}
updateQualityLabel();
qualityButton.onclick=()=>{lowQuality=!lowQuality;renderer.setPixelRatio(lowQuality?1:Math.min(devicePixelRatio,1.5));renderer.shadowMap.enabled=!lowQuality;world.setQuality(lowQuality?'low':'high');parkRendering.setQuality(lowQuality);parkRendering.resize(innerWidth,innerHeight);updateQualityLabel();savePreferences();};
function updateMotion(){document.body.classList.toggle('reduced-motion',reducedMotion);$('motion').textContent=`减少镜头效果：${reducedMotion?'开':'关'}`;$('motion').setAttribute('aria-pressed',String(reducedMotion));}
updateMotion();
$('motion').onclick=()=>{reducedMotion=!reducedMotion;updateMotion();savePreferences();};
$('menu-open').onclick=()=>{release();$('park-menu').showModal();};
$('menu-close').onclick=()=>$('park-menu').close();
$('park-menu').addEventListener('click',event=>{if(event.target.closest('#passport-open,#help'))$('park-menu').close();});
$('close-help').onclick = closeHelp;
$('close-dialogue').onclick = () => { $('dialogue').hidden = true; talking = null; };
$('next-line').onclick = () => { if (talking) $('npc-line').textContent = (talking.conversationLines||talking.lines)[++lineIndex % (talking.conversationLines||talking.lines).length]; };
addEventListener('keydown', e => {
  if (!joined || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if(e.code==='KeyE'&&!e.repeat&&getRidePassengerView(localActionPlayer(),frameTime).reserved){e.preventDefault();sendRideLeave();return;}
  if ($('park-menu').open || $('help-panel').open) return;
  if(discoveries.modal&&['KeyI','Escape'].includes(e.code)){e.preventDefault();discoveries.command(e.code);return;}
  if(!modalOpen()&&['KeyW','KeyA','KeyS','KeyD','KeyF','KeyV','KeyZ','KeyX','KeyC','KeyQ','KeyG','KeyR','KeyB','KeyP','KeyH','KeyK','KeyL','KeyT'].includes(e.code)&&e.target.closest('button,a'))canvas.focus({preventScroll:true});
  if (['Space','Enter'].includes(e.code) && e.target.closest('button,a')) return;
  if(!modalOpen()&&e.ctrlKey&&['KeyW','KeyA','KeyS','KeyD'].includes(e.code))e.preventDefault();
  if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.code === 'Escape') { closeHelp(); $('dialogue').hidden = true; $('ride-result').hidden=true;release(); }
  if(e.code==='KeyN'&&!e.repeat&&!worldZone.modal&&!relic.modal&&!arcade.active&&!quests.modal&&!passport.active&&!adventure.isModal()){toggleTime();return;}
  if(e.code==='KeyM'&&!e.repeat&&!relic.modal&&!arcade.active&&!quests.modal&&!passport.active&&!adventure.isModal()&&!$('invite-dialog').open){if(discoveries.modal)$('realm-discovery-dialog').close();if(worldZone.modal)$('world-zone-dialog').close();if(relic.active)relic.openInfo();else guide.open();return;}
  if(!$('dialogue').hidden){
    if(!e.repeat&&(talking?.rideId||talking?.action)&&['Digit1','Numpad1'].includes(e.code)){e.preventDefault();takeTicket();}
    if(!e.repeat&&['Digit2','Numpad2','KeyE'].includes(e.code)){$('dialogue').hidden=true;talking=null;}
    return;
  }
  if(!$('ride-result').hidden&&e.code==='KeyE'){$('ride-result').hidden=true;return;}
  if (modalOpen()) return;
  keys.add(e.code); if (e.repeat) return;
  if(relic.active){if(e.code==='KeyV')toggleView();else if(e.code==='KeyE')relic.interact();else if(['KeyZ','KeyX','KeyC'].includes(e.code))adventure.command(e.code);else if(e.code==='KeyG')send({type:'emote',emote:'wave'});else if(e.code==='KeyQ')castGiant();else if(['KeyF','KeyR','KeyB','KeyP','KeyH'].includes(e.code))toast('遗迹内步行或游泳；E 互动，Z/X/C 使用元素，J 返回王城。');else relic.command(e.code);return;}
  if(discoveries.command(e.code))return;
  if(worldZone.command(e.code))return;
  if(e.code==='KeyE'&&getRidePassengerView(localActionPlayer(),frameTime).reserved){sendRideLeave();return;}
  if (e.code === 'KeyV') toggleView(); if (e.code === 'KeyE') interact();
  if(e.code==='KeyQ')castGiant();
  if(!quests.command(e.code))adventure.command(e.code);
  if (e.code === 'KeyG') send({ type: 'emote', emote: 'wave' });
  if (e.code === 'Space' && player.mode==='walk'&&!player.seated && !isActionBusy(selfState.action,frameTime) && player.position.y <= walkFloor(player.position)+.02) send({type:'action',kind:'jump'});
});
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); dragging = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
canvas.addEventListener('pointerdown', () => { if (joined && !modalOpen()) dragging = true; });
addEventListener('pointerup', () => dragging = false);
canvas.addEventListener('click', () => { if (joined && !modalOpen()) { const promise = canvas.requestPointerLock?.(); promise?.catch?.(() => toast('按住鼠标拖动，也可以环顾园区。')); } });
document.addEventListener('pointerlockchange', () => { if(document.pointerLockElement!==canvas)keys.clear(); });
document.addEventListener('mousemove', e => {
  const aiming=selfState.action?.kind?.startsWith('element-')&&isActionBusy(selfState.action,frameTime);
  if (!joined || modalOpen() || (document.pointerLockElement !== canvas && !dragging&&!aiming)) return;
  yaw -= e.movementX * .0025; yaw = THREE.MathUtils.euclideanModulo(yaw + Math.PI, Math.PI * 2) - Math.PI;
  pitch = THREE.MathUtils.clamp(pitch - e.movementY * .0025, -1.15, 1.1);
});
function blocked(x, z) {const r=.35*local.group.scale.x,y=player.position.y;return world.colliders.some(c => y<(c.maxY??9)&&y+1.8*local.group.scale.x>(c.minY??0)&&x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r); }
function walkFloor(point){if(isInOceanCityAir(point))return OCEAN_CITY.floor;return getWorldZoneFloor(point)??(isOnDock(point.x,point.z)?LAKE_DOCK_HEIGHT:isOnOceanDock(point.x,point.z)?.29:0);}
function seatPose(state, object, t) {
  const ride = rides.get(state.rideId); if (!ride) return false;
  const pose = ride.getSeatPose(state.seatIndex, rideTimes[state.rideId] ?? 0);
  seatUp.copy(pose.up || THREE.Object3D.DEFAULT_UP).normalize();
  object.position.copy(pose.position).addScaledVector(seatUp,-.94+getRidePassengerView(state,t).standingOffset);
  object.quaternion.setFromRotationMatrix(seatMatrix.lookAt(pose.position,pose.target,seatUp));return pose;
}
function transitSeatPose(state,object,time){
  if(state.action?.kind==='minecart-ride'&&isActionBusy(state.action,time)){
    const action=state.action,pose=getMinecartSeatPose(state,time);if(!pose)return false;
    if(minecartMounts.get(object)?.id!==action.id)minecartMounts.set(object,{id:action.id,rotation:object.quaternion.clone()});
    const foot=pose.position.clone().addScaledVector(pose.up,-.94),p=THREE.MathUtils.smoothstep((time-action.startAt)/Math.max(.2,action.effectAt-action.startAt),0,1);
    object.position.lerpVectors(new THREE.Vector3(action.origin.x,action.origin.y,action.origin.z),foot,p);
    object.position.y+=Math.sin(p*Math.PI)*.16;
    cartRotation.setFromRotationMatrix(seatMatrix.lookAt(pose.position,pose.target,pose.up));
    object.quaternion.slerpQuaternions(minecartMounts.get(object).rotation,cartRotation,p);
    object.userData.trainBoarding=false;return true;
  }
  const action=state.action;if(action?.kind!=='zone-transit'||!isActionBusy(action,time))return false;
  if(object.userData.trainActionId!==action.id){object.userData.trainActionId=action.id;object.userData.trainPoseTime=time;}
  const seat=zoneWorld.trainSeats[action.trainSeat];if(!seat)return false;
  const progress=THREE.MathUtils.clamp((time-action.effectAt)/ZONE_TRAIN.duration,0,1),pose=getZoneTrainPose(progress);
  const authored=zoneWorld.getTrainSeatPose?.(action.trainSeat,progress);
  const position=authored?.position??new THREE.Vector3(seat.x,seat.y,seat.z).applyAxisAngle(THREE.Object3D.DEFAULT_UP,pose.yaw).add(new THREE.Vector3(pose.position.x,pose.position.y,pose.position.z));
  const duration=Math.min(3.15,Math.max(.25,action.effectAt-action.startAt-.05));
  const mount=THREE.MathUtils.smoothstep((time-action.startAt)/duration,0,1);
  object.userData.trainBoarding=mount<.87;
  if(mount<1){
    const coach=action.trainSeat<4?2.5:10.5;
    const localPoint=(x,y,z)=>authored?.carPosition?new THREE.Vector3(x,y,z-coach).applyQuaternion(authored.carQuaternion).add(authored.carPosition):new THREE.Vector3(x,y,z).applyAxisAngle(THREE.Object3D.DEFAULT_UP,pose.yaw).add(new THREE.Vector3(pose.position.x,pose.position.y,pose.position.z));
    const basisYaw=authored?.carQuaternion?new THREE.Euler().setFromQuaternion(authored.carQuaternion,'YXZ').y:pose.yaw;
    const side=Math.sign(Math.cos(basisYaw)*(action.origin.x-position.x)-Math.sin(basisYaw)*(action.origin.z-position.z))||-1;
    const points=[new THREE.Vector3(action.origin.x,action.origin.y,action.origin.z),localPoint(side*3,0,coach),localPoint(side*2.25,.13,coach),localPoint(side*1.85,.26,coach),localPoint(0,.26,coach),localPoint(0,.26,seat.z),position];
    const path=new THREE.CurvePath();for(let i=1;i<points.length;i++)path.add(new THREE.LineCurve3(points[i-1],points[i]));
    const p=path.getPoint(mount),q=path.getPoint(Math.min(1,mount+.01)),heading=Math.atan2(p.x-q.x,p.z-q.z);
    const turn=Math.atan2(Math.sin(heading-object.rotation.y),Math.cos(heading-object.rotation.y)),delta=Math.min(.05,Math.max(0,time-(object.userData.trainPoseTime??time-.016)));
    object.position.copy(p);object.rotation.set(0,object.rotation.y+turn*(1-Math.exp(-delta*10)),0);
  }else{object.position.copy(position);if(authored)object.quaternion.copy(authored.quaternion);else object.rotation.set(0,pose.yaw+seat.yaw,0);}
  object.userData.trainPoseTime=time;
  return true;
}
function updateWorldTrain(time){
  const train=worldZone.state.train,model=zoneWorld.trainRoot;if(!model)return;
  if(!model.parent)zoneWorld.root.add(model);
  const progress=train?THREE.MathUtils.clamp((time-train.startAt)/ZONE_TRAIN.duration,0,1):0;
  if(zoneWorld.updateTrain)zoneWorld.updateTrain(progress);else{const pose=getZoneTrainPose(progress);model.position.set(pose.position.x,pose.position.y,pose.position.z);model.rotation.y=pose.yaw;}
  model.visible=!relic.active;
  const balls=zoneWorld.getBallObjects();if(balls)for(const object of Object.values(balls))if(!object.parent)zoneWorld.root.add(object);
  if(train&&progress>.55){
    if(externalSeat&&selfState.action?.kind==='zone-transit'&&model.userData.approachId!==train.id){model.userData.approachId=train.id;prepareWorldAt(ZONE_TRAIN.destination).catch(console.error);}
    else if(!zoneWorld.get('academy'))zoneWorld.load('academy').catch(console.error);
  }
}
async function openInvite() {
  release(); $('invite-dialog').showModal();
  try {
    const info = await fetch('/api/info').then(r => r.json());
    const lans = [...info.lanUrls].sort((a,b) => Number(!a.includes('192.168.'))-Number(!b.includes('192.168.')));
    const addresses = [...new Set([...(location.hostname !== 'localhost' && location.hostname !== '127.0.0.1' ? [location.origin] : []), ...lans, info.localUrl])];
    $('address').replaceChildren(...addresses.map(url => new Option(url, url))); updateQR();
  } catch { toast('暂时无法获取邀请地址。'); }
}
function updateQR() {
  const url = new URL($('address').value); url.searchParams.set('room', $('room').value.toUpperCase());
  $('share-url').value = url.href; $('qr').src = `/api/qr?url=${encodeURIComponent(url.href)}`;
}
$('invite').onclick = openInvite; $('address').onchange = updateQR;
$('close-invite').onclick = () => $('invite-dialog').close();
$('copy-url').onclick = async () => {
  try { await navigator.clipboard.writeText($('share-url').value); toast('邀请链接已复制。'); }
  catch { $('share-url').select(); document.execCommand('copy'); toast('链接已选中，可按 T+C 复制。'); }
};
function drawMap() {
  $('map-legend').textContent=relic.active?'向北深入古殿 · M 查看目标与操作':'圆：乘坐 / 方：摊位 / 三角：挑战';
  if(relic.active){relic.drawMap($('map').getContext('2d'));$('district-label').textContent='古殿遗迹 · 小队探险';return;}
  guide.update($('map').getContext('2d'),player,[...remotes.values()].map(r=>r.avatar.group.position),yaw);
  const p=player.position,area=p.x>245?'ocean':p.z<-113?'highland':p.z<-59?'north':p.x<-61?'west':p.x>61?'east':null;
  const inCore=p.x>=-155&&p.x<=170&&p.z>=-222&&p.z<=104;
  $('district-label').textContent=getWorldZone(p)?.name||(isInOceanCityAir(p)?'空气穹顶 · 失落王城':!inCore&&!isInOcean(p.x,p.z)?'七域旷野 · M 地图':area?DISTRICTS[area].name:'星湖中心');
}
let frames = 0, statsTime = 0, lastDebugTime = -Infinity;
function localActionPlayer(){return {...selfState,id:myId,x:player.position.x,y:player.position.y,z:player.position.z,yaw:player.yaw,seated:player.seated,rideId:player.rideId,seatIndex:player.seatIndex,rideState:player.rideState};}
function actionPlayers(){return [localActionPlayer(),...[...remotes.values()].map(r=>({...r.state,x:r.avatar.group.position.x,y:r.avatar.group.position.y,z:r.avatar.group.position.z}))];}
function actionHands(state,time){
  if(getRidePassengerView(state,time).reserved)return null;
  if(state.action?.kind==='minecart-ride'&&isActionBusy(state.action,time)){
    const p=THREE.MathUtils.smoothstep((time-state.action.startAt)/Math.max(.2,state.action.effectAt-state.action.startAt),0,1);
    return Object.fromEntries([['left',-1],['right',1]].map(([name,side])=>[name,{x:side*(.255-.035*p),y:.84+.26*p,z:-.005-.355*p}]));
  }
  return discoveries.getHandTargets(state,time)||fishingView?.getHandTargets(state,time)||worldZone.getHandTargets(state.id);
}
function gripOptions(state,time,actor){
  if(state.fishing||state.action?.kind?.startsWith('fishing-')){const fishing=getFishingPose(state,time);if(fishing.active)return{handGrip:1,gripAxis:fishing.direction};}
  if(state.action?.kind==='minecart-ride'&&isActionBusy(state.action,time))return{handGrip:1,gripAxis:new THREE.Vector3(1,0,0).applyQuaternion(actor.quaternion)};
  return{};
}
renderer.setAnimationLoop(() => {
  clock.update(); const dt = Math.min(clock.getDelta(), .05), elapsed = clock.getElapsed(), t = performance.now()/1000 + serverOffset;
  frameTime=t;
  externalSeat=isActionBusy(selfState.action,t)&&['zone-transit','minecart-ride'].includes(selfState.action?.kind);
  if(joined&&externalSeat&&t>=selfState.action.endAt-.25&&!sceneTransitionActive&&travelPendingId===null)beginSceneTransition();
  const passenger=getRidePassengerView(localActionPlayer(),t);
  if(joined&&passenger.transfer?.kind==='ride-board'&&passenger.attached&&local.group.userData.rideReveal!==selfState.action.id){local.group.userData.rideReveal=selfState.action.id;endSceneTransition();}
  if(joined&&passenger.transfer?.kind==='ride-leave'&&t>=selfState.action.effectAt&&local.group.userData.rideCover!==selfState.action.id){local.group.userData.rideCover=selfState.action.id;beginSceneTransition();}
  const waypoint=guide.selected;waypointBeacon.visible=joined&&!relic.active&&!player.seated&&!!waypoint;
  if(relic.active)$('waypoint-status').hidden=true;
  const physicalZone=getWorldZone(player.position);
  for(const group of parkGroups)group.visible=!relic.active&&(!joined||!physicalZone||physicalZone.id==='ocean');
  zoneWorld.root.visible=!relic.active;
  document.body.classList.toggle('relic-active',relic.active);
  if(waypoint)waypointBeacon.position.set(waypoint.position.x,(waypoint.position.y||0)+3.6+(reducedMotion?0:Math.sin(t*2.8)*.28),waypoint.position.z);
  night = THREE.MathUtils.damp(night, dayMode === 'night' ? 1 : 0, 2, dt);
  scene.background = daySky.clone().lerp(nightSky, night); scene.fog.color.copy(scene.background); scene.fog.far = 180 - night*40;
  ambient.color.set('#c7e5ed');ambient.groundColor.set('#5a6551');ambient.intensity = 2 - night*1.25; sun.intensity = 3 - night*2.35; sun.color.set('#ffdb9a').lerp(new THREE.Color('#9ab7ff'), night);
  for(const id of rides.keys())rideTimes[id]=getRideClock(id,rideSessions[id],t);
  renderer.toneMappingExposure = 1.1; world.update(dt, t, night, rideTimes,camera);productionScenery?.update(t,night);productionRides?.update(t,night);expandedRideArt?.update(t,night);arcadeBoothArt?.update(t,night);submarineArt?.update(t,night);zoneWorld.update(t,night);updateWorldTrain(t);
  lakeLife.setTalking?.(talking?.id??null,player.position);
  lakeLife.update(dt,t,night);
  worldDetailArt?.update(t,night);
  outerParkArt?.update(t,night);lakeBasinArt?.update();
  if (joined) {
    const action=selfState.action,broomMotion=getBroomMotionPolicy(action,t),actionLocked=isActionMovementLocked(action,t)||broomMotion?.locked,scripted=!broomMotion&&isActionBusy(action,t)?getActionPosition(action,t):null;
    if(scripted){player.position.set(scripted.x,scripted.y,scripted.z);vertical=0;moveVelocity.set(0,0,0);}
    const jumping=player.mode==='walk'&&action?.kind==='jump'&&isActionBusy(action,t);
    if(jumping&&!relic.active){player.position.y=getJumpMotion(action,t,walkFloor(player.position)).y;vertical=0;}
    if(broomMotion&&Number.isFinite(broomMotion.scriptedY)){
      const step=resolveFlightMotion(player.position,moveVelocity,{dt:0,scriptedY:broomMotion.scriptedY});player.position.set(step.position.x,step.position.y,step.position.z);vertical=0;
    }
    sun.position.set(player.position.x-35,player.position.y+65,player.position.z+25);sun.target.position.set(player.position.x,player.position.y,player.position.z);
    const broom=player.mode==='fly'&&player.flightType==='broom'&&!player.seated;
    const avatarSeated=passenger.attached||externalSeat;
    const targetScale=avatarSeated||broom?1:getGiantScale(selfState,t);
    const localScale=THREE.MathUtils.damp(local.group.scale.x,targetScale,8,dt);local.group.scale.setScalar(localScale);
    if(!relic.active&&!passenger.reserved&&player.mode==='walk')resolveAvatarSpace(player.position,.35*localScale,world.colliders);
    player.moving = false;
    if (passenger.attached) {
      const proxy = local.group; seatPose(localActionPlayer(), proxy, t); player.position.copy(proxy.position);
    } else if(externalSeat){
      transitSeatPose(selfState,local.group,t);player.position.copy(local.group.position);
    } else if(relic.active){if(!modalOpen()&&!actionLocked)relic.move(dt,{keys,yaw,pitch});}
    else if (!modalOpen()&&!modePending&&!actionLocked) {
      const previousPoint={x:player.position.x,y:player.position.y,z:player.position.z},previousTravelMode=player.mode;
      const free3d=player.mode==='fly'||player.mode==='dive',followPitch=free3d&&!broom;
      forward.set(-Math.sin(yaw)*(followPitch?Math.cos(pitch):1),followPitch?Math.sin(pitch):0,-Math.cos(yaw)*(followPitch?Math.cos(pitch):1)); right.set(Math.cos(yaw),0,-Math.sin(yaw)); move.set(0,0,0);
      move.addScaledVector(forward, Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown')));
      move.addScaledVector(right, Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft')));
      if(free3d)move.y+=Number(keys.has('Space'))-Number(keys.has('KeyT')||keys.has('ControlLeft')||keys.has('ControlRight'));
      const speed=player.mode==='dive'?4:player.mode==='swim'?3.7:broom?(keys.has('ShiftLeft')||keys.has('ShiftRight')?BROOM.boostSpeed:BROOM.speed):player.mode==='fly'?9:keys.has('ShiftLeft')||keys.has('ShiftRight')?10:5.5;
      if(broom||broomMotion)updateFlightVelocity(moveVelocity,{keys,yaw,dt,horizontalScale:broomMotion?.horizontalScale??1,allowVertical:broomMotion?.allowVertical??true});
      else{move.normalize().multiplyScalar(speed);moveVelocity.lerp(move,1-Math.exp(-dt*12));}
      player.moving=moveVelocity.lengthSq()>.04;move.copy(moveVelocity).multiplyScalar(dt);
      const nx = THREE.MathUtils.clamp(player.position.x + move.x,PARK_BOUNDS.minX,PARK_BOUNDS.maxX),nz = THREE.MathUtils.clamp(player.position.z + move.z,PARK_BOUNDS.minZ,PARK_BOUNDS.maxZ);
      if(player.mode==='dive'){
        const water=isInOcean(player.position.x,player.position.z)?OCEAN:LAKE;
        if((water===OCEAN?isInOcean:isInLake)(nx,nz,-.5)){player.position.x=nx;player.position.z=nz;}
        player.position.y=THREE.MathUtils.clamp(player.position.y+move.y,water.bottom+.35,water.surface-1.7);
      }else if(player.mode==='fly'){
        const flightRange=getBroomFlightRange(player.position);
        if(broom||broomMotion){
          const resolved=resolveFlightMotion(player.position,moveVelocity,{dt,scriptedY:broomMotion?.scriptedY??null,landing:broomMotion?.kind==='broom-land',bounds:PARK_BOUNDS,
            canLandAt:point=>{const ground={...point,y:walkFloor(point)};return !isSurfaceWater(point.x,point.z)&&!isOceanSurfaceWater(point.x,point.z)&&!blocked(point.x,point.z)&&!resolveBroomStep(point,ground).blocked;},
            resolve:(from,candidate)=>{const safe={...candidate};if(from.y<=9){if(blocked(safe.x,from.z))safe.x=from.x;if(blocked(safe.x,safe.z))safe.z=from.z;}return resolveBroomSlidingStep(from,safe);}});
          player.position.set(resolved.position.x,resolved.position.y,resolved.position.z);player.moving=resolved.moving;
        }else{
          if(player.position.y>9||!blocked(nx,player.position.z))player.position.x=nx;
          if(player.position.y>9||!blocked(player.position.x,nz))player.position.z=nz;
          player.position.y=THREE.MathUtils.clamp(player.position.y+move.y,flightRange.min,flightRange.max);
        }
        const match=worldZone.match,slot=match?.slots.find(slot=>slot.playerId===myId);
        if(match?.status==='running'&&slot?.entered){const c=ACADEMY_FIELD.center;player.position.x=THREE.MathUtils.clamp(player.position.x,c.x-45.8,c.x+45.8);player.position.z=THREE.MathUtils.clamp(player.position.z,c.z-27.8,c.z+27.8);player.position.y=THREE.MathUtils.clamp(player.position.y,2.2,23.8);}
      }else{
        if (!blocked(nx, player.position.z)) player.position.x = nx;
        if (!blocked(player.position.x, nz)) player.position.z = nz;
        if(isSurfaceWater(player.position.x,player.position.z)){player.mode='swim';player.position.y=SWIM_Y;vertical=0;}
        else if(isOceanSurfaceWater(player.position.x,player.position.z)&&!isInOceanCityAir(previousPoint)){player.mode='swim';player.position.y=OCEAN.surface-1.25;vertical=0;}
        else{const floor=isInOceanCityAir(previousPoint)?OCEAN_CITY.floor:walkFloor(player.position);if(player.mode==='swim'){player.mode='walk';player.position.y=floor;}if(jumping){player.position.y=getJumpMotion(action,t,floor).y;vertical=0;}else{vertical-=16*dt;player.position.y=Math.max(floor,player.position.y+vertical*dt);if(player.position.y===floor)vertical=0;}}
      }
      if(previousPoint.x>245||player.position.x>245){const resolved=resolveOceanStep(previousPoint,player.position,previousTravelMode,1.8*localScale);player.position.set(resolved.position.x,resolved.position.y,resolved.position.z);if(player.mode!==resolved.mode)vertical=0;player.mode=resolved.mode;}
      {const resolved=resolveWorldZoneStep(previousPoint,player.position,player.mode);player.position.set(resolved.position.x,resolved.position.y,resolved.position.z);const encounter=worldZone.resolveStep(previousPoint,player.position);player.position.set(encounter.position.x,encounter.position.y,encounter.position.z);const discoveryStep=discoveries.resolveStep(previousPoint,player.position);player.position.set(discoveryStep.position.x,discoveryStep.position.y,discoveryStep.position.z);const polished=resolveZonePolishStep(previousPoint,player.position,player.mode);player.position.set(polished.position.x,polished.position.y,polished.position.z);}
      if (player.moving&&move.x*move.x+move.z*move.z>1e-8) player.yaw = Math.atan2(-move.x, -move.z);
    }
    else {moveVelocity.set(0,0,0);if(!player.seated&&!relic.active&&!scripted&&!broomMotion&&!jumping&&player.mode==='walk'){const floor=walkFloor(player.position);vertical-=16*dt;player.position.y=Math.max(floor,player.position.y+vertical*dt);if(player.position.y===floor)vertical=0;}}
    quests.update(modalOpen()||actionLocked?0:dt,t);
    const facing=fishingView?.getFacingYaw(localActionPlayer(),t);
    if(facing!==null&&facing!==undefined){player.yaw=facing;if(action?.kind?.startsWith('fishing-')&&t<action.effectAt){const turn=THREE.MathUtils.euclideanModulo(facing-yaw+Math.PI,Math.PI*2)-Math.PI;yaw+=turn*(1-Math.exp(-dt*12));pitch=THREE.MathUtils.damp(pitch,-.18,10,dt);}}
    else if(action?.direction&&isActionBusy(action,t))player.yaw=action.kind?.startsWith('element-')?yaw:Math.atan2(-action.direction.x,-action.direction.z);
    local.group.position.copy(player.position);
    if (!avatarSeated) {
      const turn=Math.atan2(Math.sin(player.yaw-local.group.rotation.y),Math.cos(player.yaw-local.group.rotation.y));
      local.group.rotation.set(THREE.MathUtils.damp(local.group.rotation.x,player.mode==='dive'?-.15:0,12,dt),local.group.rotation.y+turn*(1-Math.exp(-dt*16)),0);
      player.yaw=local.group.rotation.y;
    }
    const handTargets=actionHands(localActionPlayer(),t);
    const dialogueBlend=reducedMotion?0:interactionFeedback.blend;
    local.group.visible = !firstPerson; local.update(dt,{moving:player.moving||externalSeat&&local.group.userData.trainBoarding,running:keys.has('ShiftLeft'),conversing:!!talking&&!$('dialogue').hidden,seated:passenger.attached||externalSeat&&!local.group.userData.trainBoarding,wave:performance.now()<waveUntil,time:t,broom,flightMoving:player.moving,flightBank:Number(keys.has('KeyA'))-Number(keys.has('KeyD')),action,handTargets,...gripOptions(localActionPlayer(),t,local.group),mode:player.mode});
    if(talking&&!$('dialogue').hidden){
      const point=talking.avatar?.group.position||talking.position,heading=Math.atan2(player.position.x-point.x,player.position.z-point.z);
      player.yaw=heading;
      if(!reducedMotion){yaw+=Math.atan2(Math.sin(heading-yaw),Math.cos(heading-yaw))*(1-Math.exp(-dt*7));pitch=THREE.MathUtils.damp(pitch,firstPerson?-.02:-.08,7,dt);}
    }
    const jumpCrouch=jumping?getActionPose(action,t).crouch*getActionState(action,t).weight*.24:0;
    head.set(0,(1.6-jumpCrouch)*localScale,0);if(avatarSeated)head.applyQuaternion(local.group.quaternion);head.add(player.position);
    camera.up.set(0,1,0);if(avatarSeated)camera.up.applyQuaternion(local.group.quaternion);
    if (firstPerson) {
      camera.position.copy(head);lookQuaternion.setFromEuler(lookEuler.set(pitch,yaw,0,'YXZ'));
      if(avatarSeated)camera.quaternion.copy(local.group.quaternion).multiply(lookQuaternion);else camera.quaternion.copy(lookQuaternion);
    }
    else {
      const cartSeat=externalSeat&&action?.kind==='minecart-ride',closeSeat=player.seated&&['coaster','pendulum','tower','octopus','jets','drop','chairs','train'].includes(player.rideId),ferrisView=player.seated&&player.rideId==='ferris',followDistance=cartSeat?4.5:externalSeat?18:ferrisView?4.7:closeSeat?1.65:6-dialogueBlend*1.3,orbitYaw=yaw+(cartSeat?.3:externalSeat?.6:ferrisView?Math.PI:0);
      desired.set(Math.sin(orbitYaw)*followDistance*Math.cos(pitch), (cartSeat?1.5:externalSeat?7:ferrisView?1.3:closeSeat?1.05:avatarSeated?1.4:.65)-Math.sin(pitch)*followDistance, Math.cos(orbitYaw)*followDistance*Math.cos(pitch)).multiplyScalar(Math.sqrt(localScale));if(avatarSeated)desired.applyQuaternion(local.group.quaternion);desired.add(head);if(player.mode==='dive')desired.y=Math.min(desired.y,(relic.active?RELIC.water.surface:LAKE.surface)-.15);
      if(!avatarSeated){desired.x+=Math.cos(yaw)*dialogueBlend*1.1;desired.z-=Math.sin(yaw)*dialogueBlend*1.1;}
      if(!avatarSeated&&!relic.active&&player.mode==='walk')desired.y=Math.max(desired.y,walkFloor(player.position)+.2);
      ray.origin.copy(head); ray.direction.copy(desired).sub(head).normalize(); let distance = head.distanceTo(desired);
      if(!relic.active&&!avatarSeated)for (const box of cameraBoxes) if (ray.intersectBox(box, rayHit)) { const d = head.distanceTo(rayHit); if (d > .3) distance = Math.min(distance, Math.max(.4, d-.3)); }
      if(!avatarSeated){cameraRaycaster.set(ray.origin,ray.direction);cameraRaycaster.near=relic.active ? .05 : .1;cameraRaycaster.far=distance;cameraHits.length=0;cameraRaycaster.intersectObjects(relic.active?relic.world.cameraOccluders.filter(mesh=>mesh.visible):world.cameraOccluders,true,cameraHits);if(cameraHits.length)distance=Math.max(relic.active ? .12 : .4,cameraHits[0].distance-(relic.active ? .2 : .35));}
      if(!player.seated&&isInOceanCityAir(head)&&!isInOceanCityAir(ray.at(distance,rayHit))){let inside=0,outside=distance;for(let i=0;i<13;i++){const middle=(inside+outside)/2;if(isInOceanCityAir(ray.at(middle,rayHit)))inside=middle;else outside=middle;}distance=Math.max(.01,inside-.025);}
      if(!avatarSeated)local.group.visible=distance>1.05*localScale;
      camera.position.copy(head).addScaledVector(ray.direction, distance);desired.copy(head);if(!avatarSeated)desired.y+=.45*localScale;
      if(talking&&!$('dialogue').hidden&&!avatarSeated){const point=talking.avatar?.group.position||talking.position;desired.lerp(new THREE.Vector3(point.x,point.y+1.42,point.z),dialogueBlend*.65);}
      camera.lookAt(desired);
    }
    if(!player.seated){const targetFov=!reducedMotion&&broom&&player.moving&&(keys.has('ShiftLeft')||keys.has('ShiftRight'))?71:65;camera.fov=THREE.MathUtils.damp(camera.fov,targetFov,7,dt);camera.updateProjectionMatrix();}
    if (!modePending&&travelPendingId===null&&elapsed - lastSend > .05) { lastSend = elapsed; send({type:'move',x:player.position.x,y:player.position.y,z:player.position.z,yaw:local.group.rotation.y,moving:player.moving,mode:player.mode,...relic.movementPayload}); }
    near = null; let closest = 3.5;
    for (const a of world.attractions.filter(a=>a.type==='explore')) { const d = player.position.distanceTo(a.boarding); if (d<closest) { closest=d; near={kind:'explore',object:a}; } }
    for (const npc of npcs) { const d = player.position.distanceTo(npc.avatar.group.position); if (d<closest) { closest=d; near={kind:'npc',object:npc}; } }
    if(night>.5)for(const ghost of lakeLife.interactables){const d=player.position.distanceTo(ghost.position);if(d<closest){closest=d;near={kind:'ghost',object:ghost};}}
    $('interact').hidden = relic.active || (!near && !passenger.reserved) || modalOpen();
    $('prompt').textContent = passenger.reserved ? '提前结束，返回入口' : near ? (near.kind==='npc'||near.kind==='ghost'?'与 '+near.object.name+(near.object.rideId?' 售票员交谈':' 交谈'):'查看 '+near.object.name) : '';
    $('mode-label').textContent = relic.active?'遗迹合作探险':night > .5 ? '百鬼夜游' : '白昼漫游';
    const active=targetScale>1,remaining=Math.max(0,(selfState.giantUntil||0)-t),cooldown=Math.max(0,(selfState.giantReadyAt||0)-t);
    $('ability-hud').classList.toggle('active',active);
    $('giant-button').disabled=isActionBusy(selfState.action,t)||relic.active||player.seated||broom||quests.id==='maze'||dayMode!=='night'||cooldown>0;
    $('giant-status').textContent=relic.active?'遗迹内可用火、水、雷':player.seated?'乘坐中，暂不可释放':broom?'落地收起扫帚后可施放':quests.id==='maze'?'迷宫通道较窄，J 离开后可施放':dayMode!=='night'?'万圣夜可释放':active?`巨化中 · 剩余 ${Math.ceil(remaining)} 秒`:cooldown>0?`冷却中 · ${Math.ceil(cooldown)} 秒`:'已就绪，按 Q 释放';
    $('giant-progress').style.width=`${100*(active?remaining/GIANT_SKILL.duration:cooldown>0?1-cooldown/GIANT_SKILL.cooldown:1)}%`;
    localGiantEffect.update({position:player.position,scale:localScale,active:active||(player.mode==='fly'&&!broom),time:t,dt});
    adventure.update(dt,t,relic.active?{}:roomEvents);
    if(externalSeat)$('movement-status').textContent=selfState.action?.kind==='minecart-ride'?(frameTime<selfState.action.effectAt?'跨坐矿车 · 抓住前方扶手':`矿车沿轨道行驶 · ${Math.max(0,Math.ceil(selfState.action.recoverAt-frameTime))} 秒后到站`):frameTime<selfState.action.effectAt?'沿车厢走道入座 · 即将出发':`学院特快行驶中 · ${Math.max(0,Math.ceil(selfState.action.recoverAt-frameTime))} 秒后抵达 · M 可提前返回`;
    const wantedZone=getVisibleWorldZone(player.position,activeZoneId)?.id??null;
    if(!relic.active&&!travelPendingId&&!sceneTransitionActive&&!failedZoneLoads.has(wantedZone)&&selfState.action?.kind!=='zone-transit'&&wantedZone!==activeZoneId&&streamingZoneId!==wantedZone){
      const fade=!!getWorldZone(player.position);streamingZoneId=wantedZone;if(fade)beginSceneTransition();
      prepareWorldAt(player.position).then(ready=>{if(fade&&ready)endSceneTransition();}).catch(error=>{console.error(error);if(fade&&streamingZoneId===wantedZone){endSceneTransition();toast('区域载入失败，请使用地图返回主园区。');}}).finally(()=>{if(streamingZoneId===wantedZone)streamingZoneId=undefined;});
    }
    relic.update(dt,t);
    if(relic.active)$('movement-status').textContent=player.mode==='dive'?'空格上浮 / T 下潜 · E 拾取碑文 · J 返回王城':'WASD 移动 · E 互动 · Z/X/C 元素技能 · J 返回王城';
    if(passenger.reserved){
      const session=rideSessions[player.rideId],phase=getRidePhase(session,t),progress=getRideProgress(session,t);
      const motion=rides.get(player.rideId)?.getMotion?.(rideTimes[player.rideId]);
      const speed=motion?Math.min(1,motion.speed/20):4*progress*(1-progress);
      $('ride-name').textContent=RIDE_DEFS[player.rideId].name;
      $('ride-phase').textContent=phase==='boarding'?`${Math.max(1,Math.ceil(session.startAt-t))} 秒后出发`:`${motion?`${motion.label} · 模拟 ${Math.round(motion.speed*3.6)} km/h · `:''}剩余 ${Math.max(0,Math.ceil(session.startAt+session.duration-t))} 秒`;
      $('ride-hint').textContent=phase==='boarding'?'已经入座，同学可以趁倒计时加入这一班。':progress>.9?(RIDE_DEFS[player.rideId].transport?'正在减速，即将抵达目的地。':'正在减速，即将回到入口。'):`${RIDE_DEFS[player.rideId].description} V 切换视角。`;
      $('ride-progress').style.width=`${progress*100}%`;$('ride-countdown').hidden=phase!=='boarding';$('countdown-number').textContent=phase==='boarding'?Math.max(1,Math.ceil(session.startAt-t)):'';
      if(player.rideState==='boarding'||player.rideState==='exiting'){
        const exiting=player.rideState==='exiting';
        $('ride-phase').textContent=exiting?'解除乘姿 · 安全返站中':'座位已预留 · 正在坐稳';
        $('ride-hint').textContent=exiting?'离座完成后恢复步行；正常游玩将在落地后记录成绩。':'先准备双手，再屈膝落座。坐稳后等待同班同学一起出发。';
        $('ride-countdown').hidden=true;$('ride-progress').style.width=`${100*(passenger.transfer?.progress??0)}%`;
      }
      const fov=!reducedMotion&&['coaster','drop','raft'].includes(player.rideId)&&firstPerson?65+speed*(player.rideId==='coaster'?19:12):65;
      camera.fov=THREE.MathUtils.damp(camera.fov,fov,5,dt);camera.updateProjectionMatrix();
      audio.update({rideId:player.rideId,phase,progress,speed,stage:motion?.stage,dt});
      if(params.has('debug'))Object.assign($('performance').dataset,{rideSpeed:motion?.speed.toFixed(3)||'',rideStage:motion?.stage||''});
    }
  } else {
    localGiantEffect.update({position:player.position,scale:1,active:false,time:t,dt});
    local.group.visible = false; camera.position.set(44 + Math.sin(elapsed*.025)*2.5, 19, 50); camera.lookAt(0,6,-5);
  }
  for (const remote of remotes.values()) {
    const s=remote.state,remoteFlight=getBroomMotionPolicy(s.action,t),scripted=!remoteFlight&&isActionBusy(s.action,t)?getActionPosition(s.action,t):null;
    const trainPassenger=transitSeatPose(s,remote.avatar.group,t);
    if (!trainPassenger&&(!getRidePassengerView(s,t).attached || !seatPose(s,remote.avatar.group,t))) { const jump=s.mode==='walk'&&isActionBusy(s.action,t)?getJumpMotion(s.action,t,s.action.relicId?RELIC.floor:walkFloor(s)):null;desired.set(scripted?.x??s.x,jump?.y??remoteFlight?.scriptedY??scripted?.y??s.y,scripted?.z??s.z);if(scripted)remote.avatar.group.position.copy(desired);else{remote.avatar.group.position.lerp(desired,1-Math.exp(-dt*14));if(jump||Number.isFinite(remoteFlight?.scriptedY))remote.avatar.group.position.y=desired.y;}const facing=fishingView?.getFacingYaw(s,t),castFacing=s.action?.direction&&isActionBusy(s.action,t)&&(!s.action.kind?.startsWith('element-')||t<s.action.recoverAt)?Math.atan2(-s.action.direction.x,-s.action.direction.z):null,targetYaw=facing??castFacing??s.yaw;remote.avatar.group.rotation.set(s.mode==='dive'?-.15:0,remote.avatar.group.rotation.y+Math.atan2(Math.sin(targetYaw-remote.avatar.group.rotation.y),Math.cos(targetYaw-remote.avatar.group.rotation.y))*(1-Math.exp(-dt*16)),0); }
    const remoteTarget=s.seated?1:getGiantScale(s,t),remoteScale=s.seated?1:THREE.MathUtils.damp(remote.avatar.group.scale.x,remoteTarget,8,dt);remote.avatar.group.scale.setScalar(remoteScale);
    remote.effect.update({position:remote.avatar.group.position,scale:remoteScale,active:joined&&(remoteTarget>1||(s.mode==='fly'&&s.flightType!=='broom')),time:t,dt});
    remote.avatar.update(dt,{moving:s.moving||trainPassenger&&remote.avatar.group.userData.trainBoarding,seated:getRidePassengerView(s,t).attached||trainPassenger&&!remote.avatar.group.userData.trainBoarding,wave:performance.now()<remote.waveUntil,time:t,broom:s.mode==='fly'&&s.flightType==='broom'&&!s.seated,flightMoving:s.moving,flightBank:remote.flightBank||0,action:s.action,handTargets:actionHands(s,t),...gripOptions(s,t,remote.avatar.group),mode:s.mode}); remote.avatar.group.visible=joined;
  }
  for (const npc of npcs) {
    const route=npc.route; const active=route.length && (night>.5||npc.patrolSpeed);
    if(active&&npc.patrolSpeed){
      npc.patrolDistance??=0;
      if(talking!==npc){
        npc.patrolDistance+=dt*npc.patrolSpeed;
        const lengths=route.slice(1).map((point,i)=>point.distanceTo(route[i])),total=lengths.reduce((a,b)=>a+b,0),phase=npc.patrolDistance%(total*2);
        let distance=phase>total?total*2-phase:phase,index=0;
        while(index<lengths.length-1&&distance>lengths[index])distance-=lengths[index++];
        npc.avatar.group.position.lerpVectors(route[index],route[index+1],distance/Math.max(.001,lengths[index]));
        const direction=phase>total?-1:1,target=Math.atan2((route[index].x-route[index+1].x)*direction,(route[index].z-route[index+1].z)*direction),turn=Math.atan2(Math.sin(target-npc.avatar.group.rotation.y),Math.cos(target-npc.avatar.group.rotation.y));
        npc.avatar.group.rotation.y+=turn*(1-Math.exp(-dt*6));
      }
    }
    else if (active) { const step=(t*.12)%route.length, i=Math.floor(step); npc.avatar.group.position.lerpVectors(route[i],route[(i+1)%route.length],step-i); npc.avatar.group.rotation.y=Math.atan2(route[i].x-route[(i+1)%route.length].x,route[i].z-route[(i+1)%route.length].z); }
    else npc.avatar.group.position.copy(npc.position);
    npc.avatar.group.visible=joined&&!relic.active&&npc.avatar.group.position.distanceToSquared(camera.position)<(scene.fog.far+15)**2;
    if(talking===npc){const target=Math.atan2(npc.avatar.group.position.x-player.position.x,npc.avatar.group.position.z-player.position.z),turn=THREE.MathUtils.euclideanModulo(target-npc.avatar.group.rotation.y+Math.PI,Math.PI*2)-Math.PI;npc.avatar.group.rotation.y+=turn*(1-Math.exp(-dt*8));}
    if(npc.avatar.group.visible)npc.avatar.update(dt,{moving:!!active&&talking!==npc,time:t,conversing:talking===npc});
  }
  broomView.update(joined&&firstPerson&&((player.mode==='fly'&&player.flightType==='broom')||selfState.action?.kind?.startsWith('broom-'))&&!player.seated,t,Number(keys.has('KeyA'))-Number(keys.has('KeyD')),player.moving,selfState.action);
  if(cameraTransition){
    const p=THREE.MathUtils.clamp((performance.now()/1000-cameraTransition.start)/.24,0,1),blend=p*p*(3-2*p);cameraGoal.copy(camera.position);cameraGoalRotation.copy(camera.quaternion);camera.position.lerpVectors(cameraTransition.position,cameraGoal,blend);camera.quaternion.slerpQuaternions(cameraTransition.rotation,cameraGoalRotation,blend);if(p===1)cameraTransition=null;
  }
  camera.updateMatrixWorld();
  interactionFeedback.update(dt,{joined,talking,near,camera,reducedMotion});
  const hands=actionHands(localActionPlayer(),t);
  let cameraHands=null;
  if(hands){cameraHands={};for(const key of ['left','right'])if(hands[key]){const point=local.group.localToWorld(new THREE.Vector3(hands[key].x,hands[key].y,hands[key].z));cameraHands[key]=camera.worldToLocal(point);}}
  const fpBroom=joined&&firstPerson&&broomView.root.visible;
  const heldHands=cameraHands;
  if(fpBroom)cameraHands={...broomView.getHandTargets(),...cameraHands};
  const broomHandWeight=selfState.action?.kind==='broom-takeoff'&&isActionBusy(selfState.action,t)?THREE.MathUtils.smoothstep((t-selfState.action.startAt-.25)/.55,0,1):selfState.action?.kind==='broom-land'&&isActionBusy(selfState.action,t)?getActionState(selfState.action,t).mount:1;
  firstPersonHands?.update(dt,{active:joined&&firstPerson&&(!externalSeat||selfState.action?.kind==='minecart-ride'),seated:passenger.attached,action:selfState.action,time:t,handTargets:cameraHands,...gripOptions(localActionPlayer(),t,local.group),...(fpBroom?{handWeight:broomHandWeight,handGrip:{left:heldHands?.left ? .35 :1,right:heldHands?.right ? .35 :1},gripAxis:{left:heldHands?.left?null:broomView.getGripAxis(),right:heldHands?.right?null:broomView.getGripAxis()}}:{}),broom:player.mode==='fly'&&player.flightType==='broom',mode:player.mode,wave:performance.now()<waveUntil});
  if(joined)adventure.afterPose(dt,t);
  fishingView?.update(dt,t,joined&&!relic.active?actionPlayers():[]);
  if(joined){worldZone.update(dt,t);discoveries.update(dt,t);}
  legacyAdventureArt?.update(t,night);
  const actionState=getActionState(selfState.action,t),actionLabels={'element-fire':'凝聚火焰','element-water':'引导水流','element-lightning':'聚集雷电',giant:'万圣巨化','broom-takeoff':'骑乘与起飞','broom-land':'减速降落','fishing-cast':'挥竿抛线','fishing-reel':'提竿收鱼','fishing-stow':'收线与收竿',jump:'起跳与落地','dive-enter':'准备入水','dive-exit':'浮出水面',contact:'伸手互动',strike:'挥击','ride-board':'检票入座','ride-leave':'离开座位'};
  $('action-feedback').hidden=!joined||!isActionBusy(selfState.action,t);
  if(actionState.kind==='zone-transit')actionLabels['zone-transit']='学院特快';
  if(actionState.kind==='minecart-ride')actionLabels['minecart-ride']='矿车归途';
  if(!$('action-feedback').hidden)$('action-feedback').textContent=`${actionLabels[actionState.kind]||'正在互动'} · ${{windup:'准备',active:'进行中',recovery:'收势'}[actionState.phase]||'准备'}${actionState.kind?.startsWith('element-')?' · 鼠标瞄准 · WASD移动施法 · Esc释放鼠标':''}`;
  for (const item of labels) {
    projected.copy(item.object.position).y+=2.25*item.object.scale.y; const distance=camera.position.distanceTo(projected); projected.project(camera);
    const focusedNPC=talking?.avatar?.group||(['npc','ghost'].includes(near?.kind)?near.object.avatar?.group:null);
    const visible=joined && item.object!==focusedNPC && (!item.parkOnly||!relic.active)&&(!item.onlyNight||night>.5)&&(!item.medium||item.medium!=='water'||camera.position.y<LAKE.surface)&&distance<24 && projected.z>-1 && projected.z<1; item.element.hidden=!visible;
    if (visible) { item.element.style.left=`${(projected.x*.5+.5)*innerWidth}px`; item.element.style.top=`${(-projected.y*.5+.5)*innerHeight}px`; }
  }
  const viewZone=getWorldZone(camera.position),belowGround=viewZone?.id==='underground';
  const oceanView=joined&&isInOcean(camera.position.x,camera.position.z)&&camera.position.y<OCEAN.surface,cityView=oceanView&&isInOceanCityAir(camera.position),subCabin=player.seated&&!!RIDE_DEFS[player.rideId]?.transport;
  const underwater=joined&&(relic.active?relic.isUnderwater(camera.position):!subCabin&&((oceanView&&!cityView)||(isInLake(camera.position.x,camera.position.z)&&camera.position.y<LAKE.surface)));
  const mainParkView=!relic.active&&!underwater&&!oceanView&&(!joined||(camera.position.x<220&&camera.position.y>LAKE.surface+.08));
  document.body.classList.toggle('underwater',underwater);
  sky.update(camera,night,t,underwater||oceanView||relic.active||belowGround);
  if(relic.active){scene.background.set(underwater?'#064555':'#092a33');scene.fog.color.copy(scene.background);scene.fog.near=underwater?2:12;scene.fog.far=underwater?34:65;ambient.intensity=2.4;sun.intensity=1.4;}
  else if(oceanView){scene.background.set(night>.5?'#042938':'#0b4853');scene.fog.color.copy(scene.background);scene.fog.near=cityView?35:1;scene.fog.far=cityView?180:85;ambient.intensity=cityView?(night>.5?2.5:3.2):(night>.5?2:3.2);}
  else if(underwater){scene.background.set(night>.5?'#09283d':'#17636b');scene.fog.color.copy(scene.background);scene.fog.near=1;scene.fog.far=30;ambient.intensity=night>.5?2:3.2;}else scene.fog.near=joined?65:92;
  if(mainParkView){
    scene.fog.color.set('#a9bbc9').lerp(new THREE.Color('#121327'),night);
    scene.fog.near=(joined?85:100)-night*30;scene.fog.far=260-night*50;
    ambient.color.set('#cbdce8').lerp(new THREE.Color('#a2b3ee'),night);
    ambient.groundColor.set('#6b6654').lerp(new THREE.Color('#302642'),night);
    ambient.intensity=1.35-night*.87;sun.intensity=3-night*2.28;
    sun.color.set('#ffe3b0').lerp(new THREE.Color('#9eafff'),night);
    renderer.toneMappingExposure=1+night*.03;
  }
  if(belowGround&&!relic.active){scene.background.set('#241c20');scene.fog.color.copy(scene.background);scene.fog.near=32;scene.fog.far=170;ambient.color.set('#c3a7a7');ambient.groundColor.set('#46323a');ambient.intensity=.95;sun.intensity=.35;renderer.toneMappingExposure=1.04;}
  if(joined&&physicalZone&&!relic.active&&(!underwater||cityView))applyZoneAtmosphere({zoneId:physicalZone.id,night,scene,ambient,sun,renderer});
  productionLights?.update(t,belowGround?1:night,camera,!relic.active&&!underwater);
  realmWeather.update({joined,zone:physicalZone,position:player.position,time:t,night,underwater,relic:relic.active,lowQuality,reducedMotion});
  parkRendering.render(dt,mainParkView||!!viewZone&&!underwater);
  const frameCalls=renderer.info.render.calls,frameTriangles=renderer.info.render.triangles;
  if(joined)adventure.afterRender();frames++;
  if(params.has('debug')&&elapsed-lastDebugTime>=1/30){lastDebugTime=elapsed;Object.assign($('performance').dataset,{x:player.position.x.toFixed(4),y:player.position.y.toFixed(4),z:player.position.z.toFixed(4),yaw:yaw.toFixed(5),facingYaw:player.yaw.toFixed(5),pitch:pitch.toFixed(5),mode:player.mode,action:selfState.action?.kind||'',actionPhase:getActionState(selfState.action,t).phase});}
  if (elapsed-statsTime>.5) { const fps=Math.round(frames/(elapsed-statsTime));$('performance').textContent=`${fps} FPS`;$('performance').title=`${frameCalls} draws / ${frameTriangles} triangles`;if(params.has('debug'))Object.assign($('performance').dataset,{x:player.position.x.toFixed(2),y:player.position.y.toFixed(2),z:player.position.z.toFixed(2),ride:player.rideId||'',mode:player.mode,flightType:player.flightType||'',broomOwned:String(player.broomOwned),calls:String(frameCalls),triangles:String(frameTriangles),fov:camera.fov.toFixed(2),quality:lowQuality?'low':'high',reducedMotion:String(reducedMotion),artReady:String(artReady),broomOverlay:String(broomView.root.visible),broomAuthoring:local.group.getObjectByName('skeleton-broom')?.userData.authoring||'legacy',action:selfState.action?.kind||'',actionPhase:getActionState(selfState.action,t).phase,actionStart:String(selfState.action?.startAt??''),actionEffect:String(selfState.action?.effectAt??''),handsVisible:String(!!firstPersonHands?.group.visible),fishingPhase:fishingView?.root.userData.phase||'',fishVisible:String(!!fishingView?.root.userData.catchActive),relicId:relic.party?.id||'',relicStatus:relic.party?.status||'',relicPhase:String(relic.party?.phase??''),relicHealth:String(relic.party?.self?.health??''),guardHp:String(relic.party?.guard?.hp??'')});frames=0;statsTime=elapsed;if(joined){drawMap();$('park-clock').textContent=`北京时间 ${beijingClock.format(new Date(t*1000))} · ${timeMode==='auto'?'自动同步':'房主手动'}`;} }
});
addEventListener('resize', () => { camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);parkRendering.resize(innerWidth,innerHeight); });
async function initializeProduction(){
  $('loading').textContent='正在准备主园区、交通和动作道具（0/13）…';
  try{
    const root=scene.getObjectByName('Halloween Park');let completed=0;
    [productionScenery,productionRides,fishingView]=await Promise.all([
      loadProductionScenery({root,renderer,legacy:world.productionLegacy,colliders:world.colliders,cameraOccluders:world.cameraOccluders}).then(async art=>{lakeBasinArt=await loadLakeBasinArt({root:art.root,renderer});return art;}),
      loadProductionRides({root,hooks:world.productionRideHooks,cameraOccluders:world.cameraOccluders,renderer}),
      loadFishingView({scene,renderer,getState:()=>({myId,time:frameTime})}),
      loadBroomArt({renderer}),
      zoneWorld.loadCommon().then(record=>{world.colliders.push(...record.colliders);world.cameraOccluders.push(...record.cameraOccluders);return record;}),
      loadExpandedRideArt({root,hooks:world.expandedRideHooks,renderer,cameraOccluders:world.cameraOccluders}).then(art=>{expandedRideArt=art;return art;}),
      loadArcadeBooths({root,renderer,cameraOccluders:world.cameraOccluders}).then(art=>{arcadeBoothArt=art;return art;}),
      loadSubmarineArt({root,hooks:world.oceanSubmarineHooks,renderer,cameraOccluders:world.cameraOccluders}).then(art=>{submarineArt=art;return art;}),
      loadLegacyAdventureArt({quests,relicWorld:relic.world,renderer}).then(art=>{legacyAdventureArt=art;return art;}),
      loadWorldDetails({world,lakeLife,renderer}).then(art=>{worldDetailArt=art;return art;}),
      loadSkeletonArt({renderer}),
      adventure.loadArt(),
      loadOuterParkArt({root,hooks:world.outerEnvironmentHooks,renderer,cameraOccluders:world.cameraOccluders}).then(art=>{outerParkArt=art;return art;}),
    ].map(promise=>promise.then(asset=>{$('loading').textContent=`正在准备主园区、交通和动作道具（${++completed}/13）…`;return asset;})));
    if(!zoneWorld.trainRoot||!zoneWorld.getTrainSeatPose(0,0))throw new Error('Authored train rig is incomplete');
    productionLights=createProductionLighting({scene,markers:[...productionScenery.lightMarkers,...(worldDetailArt?.lightMarkers||[]),...(outerParkArt?.lightMarkers||[]),...(zoneWorld.get('common')?.lightMarkers||[])]});
    $('loading').textContent='正在预编译材质、灯光与技能效果…';
    await adventure.prewarm(camera);
    realmWeather.object.visible=true;await renderer.compileAsync(scene,camera);realmWeather.object.visible=false;
    rebuildCameraBoxes();scene.updateMatrixWorld(true);artReady=true;
    $('loading').hidden=true;$('enter').disabled=false;$('enter').textContent='进入乐园 →';
  }catch(error){console.error('Blender场景载入失败',error);$('loading').textContent='场景载入未完成，请刷新重试。';$('join-status').textContent='新场景尚未载入，暂不入园。';}
}
initializeProduction();
