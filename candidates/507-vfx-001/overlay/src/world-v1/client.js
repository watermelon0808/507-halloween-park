import * as THREE from 'three';
import {getPassengerVehicle} from './ride-scale-v5.js';
import { createWorldScene } from './scene.js';
import { createWorldEffects } from './effects.js';
import {createGroundAbilityView,giantPresentationScale} from './ground-ability-view.js';
import { createCharacterCollision } from './character-collision.js';
import { getWorldEnvironment } from './environment.js';
import { createWorldClock, createWorldPrediction, locomotionFacing, flightTurnBank, cameraArmLength } from './motion.js';
import {traceWorldRay,WORLD_LIMITS} from './game-rules.js';
import { createClientProfiler } from './client-performance.js';
import {createWorldNetworkReceiver,worldNetworkProtocols} from './network-transport.js';
import {createWorldSessionIdentity} from './session-identity.js';
import {isWorldShortcut,WORLD_DESCEND_CODE,WORLD_SPRINT_CODE,worldControlIntent} from './control-intent.js';
import { createActorPoseVisibility, hasFishingPose, writeText, placeLabel } from './actor-work.js';
import { getInviteDetails } from './invite.js';
import { createSkillHud } from './skill-hud.js';
import { createRideCamera, getBoundedRideSeat, rideRecallOpacity } from './ride-camera.js';
import {nearbyRideBooking,passengerExitLabel,queuedRideFor,rideBookingStatus} from './ride-display.js';
import {createChaseCameraProbe} from './chase-camera.js';
import { createSkeleton } from '../avatar.js';
import { loadPlayerArt } from './player-art.js';
import { createWardrobeRoom } from './wardrobe-room.js';
import { isInsideWardrobe, readWardrobe, normalizeWardrobe, WARDROBE_STORAGE, wardrobeKey } from './wardrobe.js';
import {isFairyAppearance} from './wardrobe-guests.js';
import { usesAuthoredBroom } from './day-visitor-profiles.js';
import { loadFishingView, getFishingPose } from '../fishing-view.js';
import { createRideAudio } from '../ride-audio.js';
import { WORLD_V1_DATA } from './terrain-data.js';
import { WORLD_REGION_TASKS,NPC_INTERACTION_PADDING } from './npcs.js';
import { isActionBusy } from '../action-rules.js';
import {loadNamedNPCArt} from './named-npc-art.js';
import {createVisitorActivitiesView} from './visitor-activities-view.js';
import {createVisitorMap,renderVisitorPassport} from './visitor-map.js';
import {cameraBodyOpacity,createCameraComfortOrientation,createCameraSoftOcclusionFade} from './camera-comfort.js';
import {createPlayerShadowReceiver} from './player-shadow-receiver.js';
import {getGroundSurface} from './terrain-rules.js';
import {createFireworksAudio} from './fireworks-audio.js';
import {createParkAmbience} from './park-ambience.js';
import {getParadePose,getParadeState} from './parade-rules.js';
import {castActionForPresentation,castAim,castAimPreferenceKey,castPoseAim,castPresentationYaw,getCastAimMode} from './aim-control.js';
import {loadElementCombatView} from './element-combat-view.js';
import {createFireHitFeedback} from './fire-hit-feedback.js';
import {loadForestAdventureView} from './forest-adventure-view.js';
import {loadAcademyAdventureView} from './academy-adventure-view.js';
import {loadIndoorGamesView} from './indoor-games-view.js';
import {loadIndoorGamesGView} from './indoor-games-g-view.js';
import {indoorGInteractionAt,indoorGTimingCue,isInsideIndoorG} from './indoor-games-g.js';
import {createLakeShowView} from './lake-show-view.js';
import {loadParkCastView} from './park-cast-view.js';
import {selectNPCFocusH,stripNPCPromptH} from './npc-focus-h.js';
import {loadQuidditchFView} from './quidditch-view-f.js';
import {isInQuidditchF} from './quidditch-f.js';
import {entranceStaff} from './load-plan.js';
import {createBossTableView,loadParkMarketView} from './park-market-view.js';
import {loadMainParkWall, loadMainParkForum, loadMainParkShore, loadMainParkStreet, loadMainParkShopDressing} from './main-park-wall.js';
import {installMainParkPlanting} from './main-park-planting.js';
import {installMainParkGround, hideLegacyEntranceDressing} from './main-park-ground.js';
import {installMainParkPalette} from './main-park-palette.js';
import {installGateGravelShoulders, installGateJunction} from './main-park-gate-bed.js';
import {retunePathMaterials} from './main-park-paths-view.js';
import {findGhostInSight,GHOST_CAPTURE_RANGE} from './ghost-capture.js';
import {DENSE_CROWD_PEERS} from './render-work.js';

const elements=new Map(),$=s=>{let node=elements.get(s);if(!node){node=document.querySelector(s);if(node)elements.set(s,node);}return node;},params=new URLSearchParams(location.search);
const cpu=createClientProfiler({enabled:params.has('review')||params.has('profile')});
const quality=localStorage.getItem('world-v1-quality')||'medium';$('#quality').value=quality;
const keys=new Set(),actors=new Map(),npcActors=new Map(),seenActions=new Set(),seenShows=new Set();
const movementControlCodes=new Set(['KeyW','KeyA','KeyS','KeyD','Space',WORLD_DESCEND_CODE,WORLD_SPRINT_CODE]);
const lookControlCodes=new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
const editableTarget=target=>target?.isContentEditable||!!target?.closest?.('input,select,textarea');
let movementEdgeSeq=0,movementSignature='0:0:0:0',jumpRequestSerial=0,landingRequestSerial=0;
const skillHud=createSkillHud($('#skills'));
const sceneLoadStates=new Map();let entryBar=0,travelRequest=0,activeTravel=null;
const cameraSoftFade=createCameraSoftOcclusionFade();
const stage=createWorldScene($('#game'),{quality,prepareCameraMaterials:meshes=>cameraSoftFade.prepare(meshes),refractionLOD:!(params.has('review')&&params.get('refraction')==='0'),instanceCellSize:params.has('review')&&params.get('instanceCell')==='64'?64:96,fixtureBatchLimit:params.has('review')&&params.get('batchLimit')==='512'?512:4096,fixtureCellSize:params.has('review')&&Number(params.get('fixtureCell'))>0?Number(params.get('fixtureCell')):64,seasonalCull:!(params.has('review')&&params.get('seasonalCull')==='0'),mirrorRefreshHz:Number(params.get('mirrorHz'))||28,onProgress:(id,loaded,total,phase='fetch')=>{sceneLoadStates.set(id,phase);if(ready&&activeTravel){if(phase==='ready')activeTravel.done.add(id);notify(`正在前往${activeTravel.name} · 已准备${activeTravel.done.size}项 · ${phase==='prepare'?'准备画面':phase==='ready'?'已就绪':'下载'}：${label(id)}${phase==='fetch'&&total>0?'（此文件'+Math.min(100,Math.round(loaded/total*100))+'%）':''}`,30000);}if(!ready){const done=[...sceneLoadStates.values()].filter(s=>s==='ready').length;entryBar=Math.max(entryBar,Math.min(92,done/Math.max(1,sceneLoadStates.size)*92));$('.load-bar i').style.width=entryBar+'%';$('#load-text').textContent=`已准备 ${done} 项 · ${phase==='prepare'?'正在准备画面：':phase==='ready'?'已就绪：':'正在下载：'}${label(id)}${phase==='fetch'&&total>0?'（此文件 '+Math.min(100,Math.round(loaded/total*100))+'%）':''}`;}},onError:(id,error)=>{console.error('Authored scene failed',id,error);notify('场景载入失败，请刷新重试：'+label(id),9000);}});
const effects=createWorldEffects(stage.scene,{quality,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches});
const groundAbilityView=createGroundAbilityView(stage.scene);
const fireworksAudio=createFireworksAudio();
const parkAmbience=createParkAmbience({review:params.has('review')});
const audio=createRideAudio();let lastSoundAction=null;
let playerArt=null,firstHands=null,broomView=null;
const look=new THREE.Euler(0,0,0,'YXZ'),direction=new THREE.Vector3(),cameraTarget=new THREE.Vector3(),cameraHead=new THREE.Vector3();
const projected=new THREE.Vector3(),tmp=new THREE.Vector3(),chaseCamera=createChaseCameraProbe();
const cameraComfortOrientation=createCameraComfortOrientation();
const cameraAimDirection=new THREE.Vector3(),cameraAimTarget=new THREE.Vector3(),castOrigin=new THREE.Vector3(),castPoseDirection=new THREE.Vector3();
const castCameraInverse=new THREE.Quaternion();
const actorDesired=new THREE.Vector3(),audioPosition=new THREE.Vector3(),stagePlayer={position:new THREE.Vector3(0,4,-60),visualPosition:new THREE.Vector3(),active:false};
const frameTimer=new THREE.Timer();frameTimer.connect(document);
const poseVisibility=createActorPoseVisibility(stage.camera),inactiveFishing={active:false},fishingPlayers=[];
const crowdPoses=[],candidateLabels=[],placedLabels=[];
const remotePoseLimit=12,playerLabelLimit=12,remoteCastLimit=8;
let crowdFullPoses=0,crowdReducedPoses=0,crowdPausedPoses=0,crowdVisible=0,crowdNearCount=0,crowdLabels=0,culledRemoteCasts=0;
let posedPlayers=0,posedNPCs=0,nearbyNPCs=0,frameDelta=0;
let yaw=0,pitch=-.12,firstPerson=false,playing=false,ready=false,ws=null,network=null,self=null,predicted=null,api=null,pendingAuthorityPlayer=null;
let dayMode='day',inputSeq=0,sendAt=0,pingAt=0,nearest=null,noticeTimer=null,hostId=null,frameAt=performance.now(),fps=0,frameCount=0,fpsAt=0;
const movementHeartbeatMs=50,linkStallMs=15000;
let reviewCamera=null,lastCamera=false,previousSelfPosition=null,fireworkRacks=[],fishingView=null,rideVehicle=null,rideVehicleKey=null;
let cameraSampleTime=0,cameraSampleSeat=null,cameraSampleRide=null;
let recallCoverFrame=false,recallOpacityDrawn=0,lastArrivalAction=null;
let paradeStatusAt=0;
let namedArt=null,activityView=null,namedStates=new Map(),photoPending=false;
const namedFactories=new Map(),namedLoads=new Map(),regionViewLoads=new Map();
let combatView=null,forestView=null,academyView=null;
const fireHitFeedback=createFireHitFeedback();
let lakeView=null,indoorView=null,indoorGView=null,castView=null,castStates=[];const staffRegions=new Set(),staffLoads=new Map(),staffRetryAt=new Map();
let nextStaffProbe=0;
const guestLabels=new Map();
let quidditchView=null,quidditchLoading=false,quidditchFailed=false;
let photographCamera=false,photoCameraUntil=0,lastPhotoCameraId=null;
let noticeExpiresAt=0,visitorMap=null,cameraSide=0,passportAt=0;
const rideCamera=createRideCamera();
let lookDrag=null,suppressLookClick=false,pointerLockFailed=false,frameInput=null,rightAim=false,lookAim=false;
let mainParkAim=false,aimMode=getCastAimMode(localStorage);
const usesBodyAim=()=>aimMode==='avatar'&&!firstPerson&&!rightAim;
const room=(params.get('room')||'CLASS507').slice(0,32);
let worldClock=createWorldClock(Date.now()/1000,performance.now()),prediction=createWorldPrediction();
const sessionIdentity=createWorldSessionIdentity();let entryRequest=0;
const now=()=>worldClock.now(performance.now());
let baseEnvironment={colliders:[],walkSurfaces:[],rides:{}};
let characterBodies;
const environment=()=>({...getWorldEnvironment(baseEnvironment,dayMode),characterBodies});
const send=message=>{const connection=sessionIdentity.current();if(connection?.welcomed&&connection.socket===ws&&ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(message));};
let bufferedAction=null;
let marketView;
let ghostInReach=false;
const ghostSightDirection=new THREE.Vector3();
function ghostFocus(time){
 if(dayMode!=='night'||!predicted||predicted.ride||predicted.mode==='swim'||predicted.mode==='dive'||predicted.action?.endAt>time||predicted.fishing&&predicted.fishing.phase!=='stowed')return null;
 const eligible=(network?.parkPickups||[]).filter(item=>item.kind==='ghost'&&stage.ghostHunt.visible(item.id));
 return findGhostInSight(eligible,predicted,stage.camera.position,stage.camera.getWorldDirection(ghostSightDirection),time,environment());
}
const bossTableView=createBossTableView({dialog:$('#boss-table'),send:message=>send({type:'park-boss',...message})});
const entryUrl=new URL(location.href);
let savedAppearance=readWardrobe(localStorage);
const submitted=entryUrl.searchParams.get('appearance');
if(submitted&&submitted.length<10000){
 try{
  const char001=JSON.parse(submitted);
  if(char001?.base==='male'||char001?.base==='female'){
   savedAppearance=normalizeWardrobe({character:'char001-'+char001.base,char001});
   localStorage.setItem(WARDROBE_STORAGE,JSON.stringify(savedAppearance));
  }
 }catch(error){console.warn('无法读取全身造型',error);}
}
if(entryUrl.searchParams.has('appearance')){
 entryUrl.searchParams.delete('appearance');
 history.replaceState(null,'',entryUrl);
}
let handsCharacter=savedAppearance.character,handsAppearance=wardrobeKey(savedAppearance);
function rememberAppearance(appearance){
 savedAppearance=appearance;
 try{localStorage.setItem(WARDROBE_STORAGE,JSON.stringify(appearance));}catch{}
}
const wardrobeRoom=createWardrobeRoom($('#wardrobe'),{getArt:()=>playerArt,onWear:(appearance,{beforeEntry}={})=>{
 if(!beforeEntry){send({type:'wardrobe',appearance});return;}
 rememberAppearance(appearance);
 const status=$('#entry-appearance');
 status.textContent='入园造型已保存。';status.hidden=false;
 wardrobeRoom.acknowledge();
}});
const quidditchCommand=action=>send({type:'quidditch',action});
for(const b of document.querySelectorAll('[data-quidditch]'))b.onclick=()=>quidditchCommand(b.dataset.quidditch);
async function ensureQuidditch(){if(!api?.world.quidditch||quidditchView||quidditchLoading||quidditchFailed)return;quidditchLoading=true;try{quidditchView=await loadQuidditchFView({stage,world:api.world,onNote:notify});await quidditchView?.ready;await quidditchView?.prewarm?.();}catch(error){quidditchFailed=true;console.error('Quidditch view failed',error);notify('飞行赛场加载失败，请刷新重试。');}finally{quidditchLoading=false;}}
const label=id=>id==='arrival-landmarks'?'迎宾城堡与湖畔天象剧场':id==='spirits'?'百鬼巡游角色':id.startsWith('landmark-')?(api?.world?.[id]?.name||'区域地标建筑'):({common:'暮光大街',sky:'坠月天域',ocean:'沉冠海国',underground:'灰烬深城',forest:'噬影密林',academy:'黑月学院',ancient:'灯尽古都',anime:'结界之都',landscape:'水岸绿化',practicals:'园区灯具',corrections:'建筑与候乘铺装',festival:'万圣节街景布置',icons:'七域主题地标',seasonal:'昼夜主题布景',vfx:'烟花与元素','terrain-base':'山体与河床','terrain-structures':'道路、桥梁与港口','terrain-water':'连续湖河水系','ride-ferris':'月蚀摩天轮','ride-carousel':'幻夜旋转木马','ride-pirate':'幽灵海盗船','ride-coaster':'暗林过山车'})[id]||id;
function notify(message,duration=4200){$('#notice').textContent=message;$('#notice').hidden=false;noticeExpiresAt=performance.now()+duration;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#notice').hidden=true,duration);}
function endLookDrag(){if(lookDrag&&$('#game').hasPointerCapture?.(lookDrag.id))$('#game').releasePointerCapture(lookDrag.id);lookDrag=null;$('#game').classList.remove('looking');}
function synchronizeInputEdge(){if(playing&&predicted)predicted=prediction.advance(input(),now(),0,environment());}
function flushInputEdge(forceNeutral=false,packet){if(!playing)return;packet??=input();const signature=[packet.forward,packet.strafe,packet.lift,packet.sprint?1:0].join(':');if(!forceNeutral&&signature===movementSignature)return;movementSignature=signature;movementEdgeSeq=packet.seq;packet.edgeSeq=packet.seq;packet.edgeAt=packet.controlAt;if(forceNeutral)packet.forceNeutral=true;prediction.noteInputEdge(packet.seq,now());prediction.setInputAt(packet,now());send(packet);sendAt=performance.now();}
function stopControls(){synchronizeInputEdge();bufferedAction=null;keys.clear();rightAim=false;endLookDrag();flushInputEdge(true);}
function release(){document.exitPointerLock?.();stopControls();}
const dialogs=[...document.querySelectorAll('dialog')];
function anyDialog(){return dialogs.some(d=>d.open);}
function openDialog(id){release();if(id==='#map'&&predicted)visitorMap?.update(predicted,stage.getRegion(predicted.position),{expand:true});if(id==='#passport')renderVisitorPassport($('#passport-content'),predicted,id=>{$('#passport').close();travel(id);},api?.world);if(!$(id).open)$(id).showModal();}
for(const d of dialogs){d.querySelector('.close').onclick=()=>d.close();d.addEventListener('close',()=>{keys.clear();(d.id==='wardrobe'&&!playing?$('#entry-customize'):$('#game')).focus();});}
$('#entry-customize').onclick=()=>{
 if(!ready||playing||$('#enter').disabled)return;
 openDialog('#wardrobe');wardrobeRoom.show(savedAppearance,{preEntry:true});
};
$('#entry-full-customize').onclick=()=>{
 if(!ready||playing||$('#enter').disabled)return;
 const editor=new URL('/public/char001/03-编辑器/index.html',location.origin);
 editor.searchParams.set('game',location.origin);
 editor.searchParams.set('room',entryUrl.searchParams.get('room')||'CLASS507');
 if(entryUrl.searchParams.get('review')==='1')editor.searchParams.set('review','1');
 if(savedAppearance.char001)editor.searchParams.set('profile',JSON.stringify(savedAppearance.char001));
 sessionStorage.setItem('twilight.entry-name', $('#player-name').value);
 location.assign(editor.href);
};
function currentAim(){
 const bodyYaw=actors.get(self?.id)?.yaw??predicted?.yaw??yaw;
 const forward=Number(keys.has('KeyW'))-Number(keys.has('KeyS'));
 const strafe=Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
 if(usesBodyAim())return castAim({lookYaw:yaw,bodyYaw,forward:predicted?.blocked?0:forward,strafe:predicted?.blocked?0:strafe});
 const reticle=rightAim||lookAim||aimMode==='reticle';let target=null;
 if(predicted&&(firstPerson||reticle)){
  stage.camera.getWorldDirection(cameraAimDirection);const hit=traceWorldRay(stage.camera.position,cameraAimDirection,30,environment());
  target=hit?.position??cameraAimTarget.copy(stage.camera.position).addScaledVector(cameraAimDirection,30);castOrigin.set(predicted.position.x,predicted.position.y+1.3,predicted.position.z);
 }
 return castAim({lookYaw:yaw,pitch,bodyYaw,forward,strafe,firstPerson,reticle,origin:target?castOrigin:null,target});
}
function canCastHere(){
 if(dayMode==='night')return true;
 if(api?.world.parkScope?.id==='main')return false;
 return !!predicted?.quidditch&&network?.quidditch?.status==='running'&&isInQuidditchF(predicted.position,network.quidditch.field)||!!predicted?.indoorGamesG?.targets?.some(t=>Math.hypot(t.position.x-predicted.position.x,t.position.y-predicted.position.y,t.position.z-predicted.position.z)<15)||!!predicted?.indoorGames?.targets?.some(t=>Math.hypot(t.position.x-predicted.position.x,t.position.y-predicted.position.y,t.position.z-predicted.position.z)<15)||!!predicted?.arena||['anime','academy','forest'].includes(predicted?.quest?.active?.regionId)&&!!predicted.quest.active.challenge?.targets?.some(t=>Math.hypot(t.position.x-predicted.position.x,t.position.y-predicted.position.y,t.position.z-predicted.position.z)<30)||!!predicted&&api.npcs.some(n=>n.role==='lesson'&&Math.hypot(predicted.position.x-n.position.x,predicted.position.y-n.position.y,predicted.position.z-n.position.z)<=n.interactionRadius);}
function requestJump(){
 if(!playing||anyDialog()||!predicted||ws?.readyState!==WebSocket.OPEN)return false;
 const time=now(),packet=input();predicted=prediction.advance(packet,time,0,environment());
 const requestId=`${self.id}:jump:${++jumpRequestSerial}`,jump=prediction.predictJump(requestId,time,environment());
 if(!jump)return false;predicted=jump;send(packet);send({type:'action',kind:'jump',requestId});sendAt=performance.now();return true;
}
function actionReadyAt(kind){return Math.max(predicted?.action?.endAt??0,predicted?.cooldowns?.[kind]??0);}
function action(kind,element,fromBuffer=false){
 if(!playing||anyDialog())return;
 if(kind==='cast'&&!canCastHere()||kind==='giant'&&dayMode!=='night')return;
 const time=now(),readyAt=actionReadyAt(kind),current=predicted?.action;
 if(!fromBuffer&&baseEnvironment.quickParkActions&&!predicted?.ride&&current&&['jump','broom','cast','dive'].includes(kind)){
  if(readyAt>time){
   if(readyAt-time<=.24)bufferedAction={kind,element,expires:readyAt+.4,epoch:predicted.travelEpoch};
   return;
  }
 }
 bufferedAction=null;
 if(kind==='jump'){
  if(!requestJump()&&baseEnvironment.quickParkActions&&predicted?.mode==='walk'&&predicted.grounded&&!predicted.ride){
   bufferedAction={kind,expires:time+.2,epoch:predicted.travelEpoch};
  }
  return;
 }
 if(kind==='broom'&&predicted?.mode==='fly'){
  const packet=input(),requestId=`${self.id}:land:${++landingRequestSerial}`,worldEnvironment=environment();
  predicted=prediction.advance(packet,time,0,worldEnvironment);
  predicted=prediction.predictBroomLanding(requestId,time,worldEnvironment)??predicted;
  send(packet);send({type:'action',kind,requestId,inputSeq:packet.seq});sendAt=performance.now();return;
 }
 const a=currentAim();send(input(a));send({type:'action',kind,element,direction:a.direction});
}
function flushBufferedAction(time){
 if(!bufferedAction)return;
 const {kind,element,expires,epoch}=bufferedAction;
 if(time>expires||epoch!==predicted.travelEpoch||predicted.ride){bufferedAction=null;return;}
 if(time<actionReadyAt(kind)||kind==='jump'&&(!predicted.grounded||!requestJump()))return;
 if(kind==='jump'){bufferedAction=null;return;}
 bufferedAction=null;action(kind,element,true);
}
function returnPointerFocus(event){if(event.detail>0&&playing&&!anyDialog())$('#game').focus({preventScroll:true});}
for(const b of document.querySelectorAll('[data-element]'))b.onclick=event=>{action('cast',b.dataset.element);returnPointerFocus(event);};
for(const b of document.querySelectorAll('[data-action]'))b.onclick=event=>{action(b.dataset.action);returnPointerFocus(event);};
for(const b of document.querySelectorAll('[data-host]'))b.onclick=()=>send({type:'host',action:b.dataset.host});
function toggleView(){firstPerson=!firstPerson;rideCamera.manualView(predicted?.ride);lastCamera=false;}
function endRide(){
 const ride=predicted?.ride??queuedRideFor(network?.rides,self?.id)?.ride;
 if(!ride||predicted?.action?.kind==='ride-recall')return;
 if(predicted?.ride&&!passengerExitLabel(ride,network?.rides?.[ride.id],now()))return;
 release();
 send({type:'interact',npcId:'ride:'+ride.id,choice:predicted?.ride?'ride-leave':'ride-queue-cancel'});
}
$('#passport-button').onclick=()=>openDialog('#passport');
$('#map-button').onclick=()=>openDialog('#map');$('#settings-button').onclick=()=>openDialog('#settings');$('#view-button').onclick=event=>{toggleView();returnPointerFocus(event);};$('#ride-exit').onclick=event=>{endRide();returnPointerFocus(event);};
$('#invite-button').onclick=async()=>{
 openDialog('#invite');writeText($('#invite-room'),room);$('#invite-link').value='';$('#invite-copy').disabled=true;$('#invite-qr-box').hidden=true;$('#invite-qr').removeAttribute('src');writeText($('#invite-status'),'正在读取同学加入入口……');
 const inviteConfigUrl=api?.world?.inviteConfigUrl;
 let config=null;try{const response=await fetch(inviteConfigUrl||'/assets/world-v1/preview/access.json',{cache:'no-store'});if(response.ok)config=await response.json();}catch{}
 const invite=getInviteDetails(config,inviteConfigUrl?null:location.origin,room);
 if(!invite.url){writeText($('#invite-status'),'当前暂无可分享的公网入口。请让房主先开启试玩通道；本机地址不能发给同学。');return;}
 $('#invite-link').value=invite.url;$('#invite-copy').disabled=false;writeText($('#invite-status'),'请分享这条公网链接。本机的 127.0.0.1 地址只在你自己的电脑有效。');
 if(invite.qr){$('#invite-qr').src=invite.qr;$('#invite-qr-box').hidden=false;$('#invite-qr').onerror=()=>{$('#invite-qr-box').hidden=true;};}
};
$('#invite-copy').onclick=async()=>{
 const link=$('#invite-link');if(!link.value)return;
 try{await navigator.clipboard.writeText(link.value);writeText($('#invite-status'),'邀请链接已复制，发给同学即可。');}
 catch{link.focus();link.select();link.setSelectionRange(0,link.value.length);writeText($('#invite-status'),'浏览器未允许自动复制。链接已选中，请按 Ctrl+C 复制。');}
};
function requestInteraction(){
 if(!nearest)return;
 if(nearest.ghostId){
   const target=ghostFocus(now());
   if(target?.ghostId===nearest.ghostId)send({type:'interact',npcId:target.id,aim:target.aim,sampleAt:target.sampleAt});
   return;
 }
 if(nearest.canInteract===false){notify(nearest.prompt,2500);return;}
 send({type:'interact',npcId:nearest.id});
}
$('#interact').onclick=event=>{requestInteraction();returnPointerFocus(event);};
$('#quality').onchange=e=>{stage.setQuality(e.target.value);localStorage.setItem('world-v1-quality',e.target.value);notify('画质已调整；特效密度在下次进入时应用。');};
$('#aim-mode').onchange=e=>{aimMode=e.target.value;localStorage.setItem(castAimPreferenceKey(mainParkAim),aimMode);};
const reducedMotionControl=$('#reduced-motion');
reducedMotionControl.checked=matchMedia('(prefers-reduced-motion: reduce)').matches;
reducedMotionControl.onchange=e=>{stage.setReducedMotion(e.target.checked);effects.setReducedMotion(e.target.checked);combatView?.setReducedMotion(e.target.checked);};
$('#mute').checked=localStorage.getItem('world-v1-muted')==='true';audio.setMuted($('#mute').checked);fireworksAudio.setMuted($('#mute').checked);parkAmbience.setMuted($('#mute').checked);$('#mute').onchange=e=>{audio.setMuted(e.target.checked);fireworksAudio.setMuted(e.target.checked);parkAmbience.setMuted(e.target.checked);if(!e.target.checked&&playing&&mainParkAim)parkAmbience.unlock();indoorView?.setMuted(e.target.checked);indoorGView?.setMuted(e.target.checked);localStorage.setItem('world-v1-muted',e.target.checked);};
$('#enter').addEventListener('click',()=>{if(ready&&mainParkAim&&!$('#mute').checked)void parkAmbience.unlock();});
function turnLook(dx,dy){if(Math.abs(dx)+Math.abs(dy)<=.001)return;if(rideCamera.turn(-dx*.002,-dy*.002))return;lookAim=true;yaw=Math.atan2(Math.sin(yaw-dx*.002),Math.cos(yaw-dx*.002));pitch=THREE.MathUtils.clamp(pitch-dy*.002,-1.35,1.25);if(playing&&predicted)prediction.setInputAt(input(),now());}
function updateLookHint(){const locked=document.pointerLockElement===$('#game');$('#look-button').textContent=locked?'释放鼠标':'鼠标跟随';$('#look-button').setAttribute('aria-pressed',String(locked));$('#look-status').textContent=locked?'移动鼠标看向 · Esc 释放':'拖动场景看向 · 方向键转向 · 点击场景或“鼠标跟随”可隐藏光标';}
function pointerLockFallback(){pointerLockFailed=true;updateLookHint();notify('当前浏览器未开启鼠标跟随。按住鼠标拖动场景，或使用方向键，也可以自由转向。',6500);}
async function requestLookLock(){if(!playing||anyDialog())return;$('#game').focus();if(typeof $('#game').requestPointerLock!=='function'){pointerLockFallback();return;}try{await $('#game').requestPointerLock();}catch{pointerLockFallback();}}
$('#look-button').onclick=()=>{if(document.pointerLockElement===$('#game'))release();else{pointerLockFailed=false;requestLookLock();}};
$('#game').addEventListener('click',()=>{if(suppressLookClick){suppressLookClick=false;return;}if(!pointerLockFailed)requestLookLock();});
$('#game').addEventListener('pointerdown',e=>{if(!playing||anyDialog()||![0,2].includes(e.button))return;if(e.button===2)rightAim=true;if(document.pointerLockElement===$('#game'))return;lookDrag={id:e.pointerId,x:e.clientX,y:e.clientY,distance:0};suppressLookClick=false;$('#game').focus();$('#game').setPointerCapture?.(e.pointerId);$('#game').classList.add('looking');e.preventDefault();});
$('#game').addEventListener('pointermove',e=>{if(!lookDrag||lookDrag.id!==e.pointerId||document.pointerLockElement===$('#game'))return;if(!playing||anyDialog()){endLookDrag();return;}const dx=e.clientX-lookDrag.x,dy=e.clientY-lookDrag.y;lookDrag.distance+=Math.hypot(dx,dy);turnLook(dx,dy);lookDrag.x=e.clientX;lookDrag.y=e.clientY;e.preventDefault();});
addEventListener('pointerup',e=>{if(e.button===2)rightAim=false;if(lookDrag?.id!==e.pointerId)return;suppressLookClick=lookDrag.distance>4;endLookDrag();});
$('#game').addEventListener('pointercancel',()=>{rightAim=false;endLookDrag();});
$('#game').addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('mousemove',e=>{if(document.pointerLockElement===$('#game')&&playing&&!anyDialog())turnLook(e.movementX,e.movementY);});
document.addEventListener('pointerlockchange',()=>{endLookDrag();if(document.pointerLockElement!==$('#game'))stopControls();updateLookHint();});
document.addEventListener('pointerlockerror',pointerLockFallback);
addEventListener('blur',stopControls);
addEventListener('pagehide',stopControls);
document.addEventListener('visibilitychange',()=>{parkAmbience.setHidden(document.hidden);if(document.hidden)stopControls();});
document.addEventListener('focusin',e=>{if(editableTarget(e.target))stopControls();});
document.addEventListener('compositionstart',stopControls);
updateLookHint();
addEventListener('keydown',e=>{
 if(!playing||document.hidden||!document.hasFocus()||editableTarget(e.target)||e.defaultPrevented)return;
 if(isWorldShortcut(e)){if(keys.size||rightAim)stopControls();return;}
 const dialogOpen=anyDialog(),activatesButton=e.code==='Space'&&e.target?.closest?.('button,a[href],[role="button"]');
 if(!dialogOpen&&!activatesButton&&(e.code==='Space'||lookControlCodes.has(e.code)))e.preventDefault();
 // Key repeats from a hold that began before blur or a dialog must not resume movement.
 if(e.repeat)return;
 if(e.code==='KeyM'){if($('#map').open)$('#map').close();else if(!dialogOpen)openDialog('#map');return;}
 if(e.code==='Escape'){if(predicted?.paradePhoto?.active){send({type:'interact',npcId:'parade-photo-cancel'});photoCameraUntil=0;}release();return;}
 if(dialogOpen||activatesButton)return;
 const movement=movementControlCodes.has(e.code);
 if((movement||lookControlCodes.has(e.code))&&!keys.has(e.code)){
  if(movement)synchronizeInputEdge();
  keys.add(e.code);
  if(['KeyW','KeyA','KeyS','KeyD'].includes(e.code)&&!rightAim)lookAim=false;
  if(movement)flushInputEdge();
 }
 if(e.code==='KeyV')toggleView();
 else if(e.code==='KeyQ'&&(predicted?.ride||queuedRideFor(network?.rides,self?.id)))endRide();
 else if(e.code==='KeyQ'&&predicted?.quidditch)quidditchCommand('leave');
 else if(e.code==='KeyB'&&predicted?.quidditch)quidditchCommand('throw');
 else if(e.code==='KeyP'&&predicted?.quidditch)quidditchCommand('pass');
 else if(e.code==='KeyJ'&&predicted?.quidditch)quidditchCommand('catch-snitch');
 else if(e.code==='KeyE'&&nearest)requestInteraction();
 else if(e.code==='KeyE'&&predicted?.quidditch)quidditchCommand('reach');
 else if(e.code==='KeyF'){if(isFairyAppearance(predicted?.appearance))notify('小精灵会自动悬浮，按 Space 上升，按 T 下降。');else action('broom');}else if(e.code==='KeyG')action('giant');else if(e.code==='KeyR')action('dive');
 else if(e.code==='Space'&&predicted?.mode==='walk'&&!isFairyAppearance(predicted.appearance))action('jump');
 else if(e.code==='KeyZ')action('cast','fire');else if(e.code==='KeyX')action('cast','water');else if(e.code==='KeyC')action('cast','lightning');
 else if(e.code==='Digit1')action('cast','ice');else if(e.code==='Digit2')action('cast','shadow');
 else if(e.code==='KeyN'&&self?.id===hostId)send({type:'host',action:dayMode==='night'?'day':'night'});
 else if(e.code==='KeyH'&&self?.id===hostId)send({type:'host',action:'fireworks'});
});
addEventListener('keyup',e=>{const held=keys.has(e.code);if(held&&movementControlCodes.has(e.code))synchronizeInputEdge();keys.delete(e.code);if(held&&movementControlCodes.has(e.code))flushInputEdge();});addEventListener('resize',stage.resize);

function disposeSessionPlayers(){
 for(const[id,a]of actors){for(const entry of a.cameraMaterials||[])if(!entry.m.userData?.wardrobeActorOwned)entry.m.dispose();a.avatar.dispose();a.label?.remove();effects.cancelActor(id);}
 actors.clear();groundAbilityView.reset();
}
function resetWorldSession(){
 playing=false;bufferedAction=null;keys.clear();rightAim=lookAim=false;endLookDrag();document.exitPointerLock?.();
 pendingAuthorityPlayer=null;prediction.clearPendingJump();disposeSessionPlayers();
 self=predicted=network=hostId=null;nearest=null;frameInput=null;stagePlayer.active=false;
 worldClock=createWorldClock(Date.now()/1000,performance.now());prediction=createWorldPrediction();
 inputSeq=movementEdgeSeq=jumpRequestSerial=landingRequestSerial=0;movementSignature='0:0:0:0';sendAt=pingAt=0;
 yaw=0;pitch=.12;firstPerson=false;cameraSide=0;lastCamera=false;followDistance=NaN;previousSelfPosition=null;
 photographCamera=photoPending=false;photoCameraUntil=0;lastPhotoCameraId=lastArrivalAction=lastSoundAction=null;
 cameraSampleTime=0;cameraSampleSeat=cameraSampleRide=rideVehicle=rideVehicleKey=null;recallCoverFrame=false;recallOpacityDrawn=0;
 rideCamera.update(null,null,0);travelRequest++;activeTravel=null;seenActions.clear();seenShows.clear();namedStates.clear();castStates=[];
 for(const rack of fireworkRacks)rack.removeFromParent();fireworkRacks=[];effects.reset();fireworksAudio.setShow({id:'session-reset'},[]);audio.stop();parkAmbience.stop();
 firstHands&&(firstHands.group.visible=false);if(firstHands)delete firstHands.group.userData.indoorRelease;broomView?.update(false,now());
 if(api?.world.parkMarket){
  marketView?.update([],0);stage.ghostHunt.reset();ghostInReach=false;
  $('#park-wallet').hidden=true;
 }
 lakeView?.update(now(),null,false);combatView?.reset();combatView?.update(now(),null);fireHitFeedback.reset();cameraSoftFade.update(null,cameraHead,1,1);
 for(const dialog of dialogs)if(dialog.open)dialog.close();
 clearTimeout(noticeTimer);noticeExpiresAt=0;$('#notice').hidden=true;
 for(const id of ['#host-controls','#interact','#ride-exit','#quidditch-hud','#parade-status','#skills','#day-broom-hint','#aim-setting','#skill-countdown','#indoor-cue'])$(id).hidden=true;
 $('#ride-recall-screen').style.opacity='0';document.body.classList.remove('playing','photographing');
}
function disconnectWorldSession(connection,message='连接已断开，操作已暂停；资源已保留，可重新连接'){
 if(!sessionIdentity.close(connection))return false;
 ws=null;entryRequest++;resetWorldSession();$('#connection').textContent='连接已断开';
 $('#loading').hidden=false;$('#load-text').textContent=message;$('#enter').disabled=false;$('#entry-customize').disabled=!ready;$('#enter').textContent='重新连接';
 return true;
}
function connect(){
 return new Promise((resolve,reject)=>{
  const socket=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}/ws`,worldNetworkProtocols());socket.binaryType='arraybuffer';
  let welcomed=false,joinSentAt=0,settled=false,receiver,joinTimer;
  const fail=error=>{if(!settled){settled=true;reject(error);}};
  const connection=sessionIdentity.begin(socket,room,{onSuperseded:()=>{clearTimeout(joinTimer);receiver?.close();fail(Object.assign(new Error('已开始新的入园连接'),{code:'SESSION_SUPERSEDED'}));try{socket.close(1000,'Superseded by a newer connection');}catch{}}});ws=socket;
  resetWorldSession();$('#loading').hidden=false;$('#load-text').textContent='正在连接乐园';$('#enter').disabled=true;$('#entry-customize').disabled=true;
  const sendLocal=message=>{if(sessionIdentity.isCurrent(connection)&&socket.readyState===WebSocket.OPEN)socket.send(JSON.stringify(message));};
  const stop=(error,code=1007)=>{clearTimeout(joinTimer);receiver?.close();if(!sessionIdentity.isCurrent(connection))return;disconnectWorldSession(connection,error.message);fail(error);try{socket.close(code,'Game session ended');}catch{}};
  joinTimer=setTimeout(()=>stop(new Error('入园连接超时，资源已保留，请点击重新连接'),1000),30000);
  const walletStorage='twilight-park-wallet:'+room;
  socket.onopen=()=>{
   if(!sessionIdentity.isCurrent(connection))return;
   joinSentAt=performance.now();
   let parkWalletToken;
   if(api.world.parkMarket)try{parkWalletToken=sessionStorage.getItem(walletStorage);}catch{}
   sendLocal({type:'join',aoi:1,room,name:$('#player-name').value.trim()||'游园同学',appearance:savedAppearance,...(parkWalletToken?{parkWalletToken}:{})});
  };
  receiver=createWorldNetworkReceiver({onMessage:m=>{
   if(!sessionIdentity.isCurrent(connection))return;
   if(m.type==='notice'){if(!welcomed){stop(new Error(m.message||'入园请求未被接受'),1000);return;}notify(m.message);return;}
   if(!welcomed&&m.type!=='welcome')return;
   if(m.type==='wardrobe-open'){
    if(!$('#wardrobe').open&&isInsideWardrobe(predicted?.position,api.world.park?.wardrobe)){openDialog('#wardrobe');wardrobeRoom.show(m.appearance);}
    return;
   }
   if(m.type==='wardrobe-result'){
    if(m.appearance){
     rememberAppearance(m.appearance);
     notify('已换好，可以继续游园。',2200);
    }
    wardrobeRoom.acknowledge(m.error);return;
   }
   if(m.type==='welcome'&&m.build&&m.build!==api.world.build){
    const address=new URL(location.href);
    const retry=address.searchParams.get('v')!==m.build;
    stop(new Error(retry?'乐园已更新，正在载入新版':'版本正在切换，请稍后刷新页面'),1000);
    if(retry){address.searchParams.set('v',m.build);location.replace(address);}
    return;
   }
   if(m.type==='park-boss-open'){
    openDialog('#boss-table');
    bossTableView.update(m.parkBoss,m.parkBalance,network?.roster??[],self?.id);
    return;
   }
   if(m.type==='park-boss-feedback'){bossTableView.error(m.message);return;}
   if(m.type==='dialogue'){showDialogue(m);return;}
   if(m.type==='impact'){
    if(m.element==='fire'){
     combatView?.impact(m);
     if(playing&&!document.hidden&&!anyDialog())fireHitFeedback.confirm(m,self?.id,performance.now(),now());
    }else effects.impact(m);
    return;
   }
   if(m.type==='ghost-captured'){stage.ghostHunt.capture(m);return;}
   if(m.type==='cast-state'){castStates=m.characters||[];return;}
   if(m.type==='jump-result'){if(predicted)predicted=prediction.resolveJump(m,environment());return;}
   if(m.type==='broom-result'){if(predicted)predicted=prediction.resolveBroomLanding(m,environment());return;}
   if(m.type==='pong'){worldClock.sample(m.time,m.echo,performance.now());return;}
   if(m.type==='welcome'||m.type==='state'){
    const identity=sessionIdentity.acceptSnapshot(connection,m);if(!identity.accepted){if(identity.fatal)stop(new Error('入园身份数据不一致，请重新连接'));return;}
    connection.lastStateAt=performance.now();
    if(identity.welcome){resetWorldSession();self={id:identity.ownId};}
    const t=m.time??m.serverTime;if(m.type==='state'&&Number.isFinite(t)&&network&&t<network.time)return;
    if(!welcomed&&Number.isFinite(t))worldClock.sample(t,joinSentAt,performance.now());
    if(Number.isFinite(t))worldClock.observe(t,performance.now());
    network={...m,roster:identity.roster};namedStates=new Map((m.namedNPCs||[]).map(n=>[n.id,n]));hostId=identity.hostId;dayMode=m.dayMode||dayMode;
    if(dayMode==='day'&&api.world.parkScope?.id==='main'&&bufferedAction?.kind==='cast')bufferedAction=null;
    if(m.parkCast)castStates=m.parkCast;
    const players=identity.players,p=identity.player;
    characterBodies?.update(players,namedStates.values(),castStates,t,dayMode==='night'?network.parade:null);
    if(Number.isSafeInteger(m.parkBalance)){
     if(identity.welcome&&m.parkWalletToken)try{sessionStorage.setItem(walletStorage,m.parkWalletToken);}catch{}
     $('#park-wallet').hidden=false;
     writeText($('#park-wallet b'),String(m.parkBalance));
     bossTableView.update(m.parkBoss,m.parkBalance,identity.roster,identity.ownId);
    }
    if(p){if(self?.travelEpoch!==undefined&&p.travelEpoch!==self.travelEpoch){notify('已抵达。走近工作人员按 E 互动，或打开地图继续游园。',2600);}if(p.action?.kind==='zone-transit'&&p.action.applied&&p.action.id!==lastArrivalAction){lastArrivalAction=p.action.id;if(Number.isFinite(p.action.targetYaw)){yaw=p.action.targetYaw;pitch=.08;lastCamera=false;}}self=p;if(m.type==='welcome'){pendingAuthorityPlayer=null;predicted=prediction.receive(p,environment());}else pendingAuthorityPlayer=p;}
    const shot=m.activities?.parade?.photo?.lastShot;if(shot&&shot.id!==lastPhotoCameraId&&p?.paradePhoto?.photoId===shot.id){lastPhotoCameraId=shot.id;photoCameraUntil=performance.now()+900;}
    for(const player of identity.updatedPlayers)updateNetworkActor(player);
    const active=new Set(players.map(p=>p.id));for(const [id,a]of actors)if(!active.has(id)){for(const entry of a.cameraMaterials||[])if(!entry.m.userData?.wardrobeActorOwned)entry.m.dispose();a.avatar.dispose();a.label?.remove();actors.delete(id);effects.cancelActor(id);}
    const shows=Array.isArray(m.fireworks)?m.fireworks:m.fireworks?[m.fireworks]:[];
    for(const show of shows)if(!seenShows.has(show.id)){seenShows.add(show.id);effects.fireworks(show);fireworksAudio.setShow(show,effects.getFireworkCues());for(const rack of fireworkRacks)rack.removeFromParent();fireworkRacks=effects.getLaunchSites().map(p=>effects.placeLauncher(p)).filter(Boolean);}
    $('#host-controls').hidden=!identity.isHost;
    $('#connection').textContent=`${room} · ${identity.playerCount} / ${api.limits?.roomCapacity??WORLD_LIMITS.roomCapacity} 人 · ${identity.isHost?'本房主持人':'游客'}`;
    if(m.type==='welcome'&&!welcomed){welcomed=true;clearTimeout(joinTimer);if(api.world.park?.arrivalSpawn){yaw=p?.yaw??0;pitch=.12;}for(const delay of[0,250,750])setTimeout(()=>sendLocal({type:'ping',echo:performance.now()}),delay);settled=true;resolve(connection);}
   }
  },onError:error=>{if(!sessionIdentity.isCurrent(connection))return;console.error('World transport failed',error);stop(new Error('试玩连接数据无法读取，资源已保留，请重新连接'));}});socket.onmessage=receiver.receive;
  socket.onerror=()=>{if(sessionIdentity.isCurrent(connection))stop(new Error('无法连接试玩服务器，资源已保留，请重新连接'));};
  socket.onclose=()=>{clearTimeout(joinTimer);receiver.close();if(disconnectWorldSession(connection))fail(new Error('入园连接已关闭'));};
 });
}
function updateNetworkActor(player){
  let a=actors.get(player.id);
  const appearanceId=wardrobeKey(player.appearance);
  if(!a){
   let label=null;
   if(player.id!==self?.id){label=document.createElement('div');label.className='npc-label player-label';label.textContent=player.name;label.style.color='#bdd9ed';label.style.borderColor='#7096b3';label.hidden=true;$('#npc-labels').append(label);}
   a={label,target:player,display:new THREE.Vector3(player.position.x,player.position.y,player.position.z),yaw:player.yaw||0,poseAt:-Infinity,poseDistance:0,labelX:0,labelY:0};
   actors.set(player.id,a);
  }
  if(a.appearanceId!==appearanceId){
   for(const entry of a.cameraMaterials||[])if(!entry.m.userData?.wardrobeActorOwned)entry.m.dispose();
   a.avatar?.dispose();
   const avatar=playerArt.create({appearance:player.appearance,accent:player.accent||0xd8a06e});
   avatar.group.userData.playerId=player.id;avatar.group.position.copy(a.display);avatar.group.rotation.y=a.yaw;
   stage.scene.add(avatar.group);a.avatar=avatar;a.appearanceId=appearanceId;a.cameraMaterials=null;a.cameraMeshes=new WeakSet();
   if(player.id===self?.id)a.shadowReceiver=createPlayerShadowReceiver(avatar.group);
   a.poseAt=-Infinity;a.poseDistance=0;
   a.shadowMeshes=new Set();a.shadowsDirty=true;
   avatar.wardrobeReady.then(()=>{if(a.avatar===avatar){a.newFittings=true;a.shadowsDirty=true;}},()=>{});
  }
  const character=player.appearance?.character||'visitor';
  if(player.id===self?.id&&handsAppearance!==appearanceId){
   handsAppearance=appearanceId;
   if(handsCharacter!==character){
    handsCharacter=character;firstHands?.dispose();firstHands=playerArt.createFirstPerson(stage.camera,player.appearance);broomView=firstHands.broomView;
   }else firstHands?.setFaceShape?.(player.appearance?.faceShape);
  }
  if(a.target?.travelEpoch!==player.travelEpoch){
   a.yaw=player.yaw||0;
   a.display.copy(player.position);
   a.poseAt=-Infinity;a.poseDistance=0;
  }
  a.target=player;
 const action=player.action,element=action?.element||action?.kind?.replace('element-','');
 if(a.castId&&action?.id!==a.castId){effects.cancelActor(player.id,a.castId);a.castId=null;}
 if(action?.kind==='fishing-reel'&&action.success&&!seenActions.has(action.id)){seenActions.add(action.id);fishingView?.handle({type:'catch',id:player.id,startAt:action.effectAt,endAt:action.recoverAt,fish:{id:'silver'}});}
 if(action?.kind?.startsWith('element-')&&!seenActions.has(action.id)&&action.endAt>now()){
  seenActions.add(action.id);
  const remote=player.id!==self?.id;
  if(remote&&(stage.camera.position.distanceToSquared(player.position)>50**2||activeRemoteCasts(now())>=remoteCastLimit)){
   culledRemoteCasts++;
   return;
  }
  const shown=effects.cast({...action,projectileDriven:!!combatView,id:action.id,actorId:player.id,element,position:player.position,direction:aimFor(player),getOrigin:out=>{
   // The socket getter updates only its ancestor chain; updating the entire
   // authored character here would repeat hundreds of transforms per effect.
   if(player.id===self?.id&&firstPerson)return firstHands.getHandPosition('right',out)||out.copy(stage.camera.position);
   return a.avatar.getHandPosition('right',out)||out.copy(a.avatar.group.position);
  },getDirection:out=>{
   const p=player.id===self?.id&&predicted?.action?.id===action.id?predicted:a.target;
   const presented=a.frame?.castAction;
   return aimFor(p,out,presented?.id===action.id?presented:p.action);
  }});
  if(shown)a.castId=action.id;
 }
}
function activeRemoteCasts(time){
 let count=0;
 for(const [id,a]of actors)if(id!==self?.id&&a.castId&&a.target?.action?.endAt>time)count++;
 return count;
}
function aimFor(p,out={},action=p.action){
 const castDirection=action?.direction;
 if(castDirection){out.x=castDirection.x;out.y=castDirection.y;out.z=castDirection.z;return out;}
 const y=p.aimYaw??p.yaw??0,pi=p.aimPitch??p.pitch??0;
 out.x=-Math.sin(y)*Math.cos(pi);out.y=Math.sin(pi);out.z=-Math.cos(y)*Math.cos(pi);return out;
}
function fishingPose(p,time){return hasFishingPose(p,time)?getFishingPose(p,time):inactiveFishing;}
function quidditchLocalHandTargets(id,time,object){const world=quidditchView?.getHandWorldTargets(id,time);if(!world)return null;return Object.fromEntries(Object.entries(world).map(([side,point])=>[side,object.worldToLocal(point.clone())]));}
function updateRideHud(time){
 const passenger=predicted.ride,rides=network?.rides,defs=api.rideDefs??api.world.rides;
 const queued=!passenger&&queuedRideFor(rides,self?.id);
 const nearby=!passenger&&!queued&&nearbyRideBooking(defs,rides,predicted.position);
 const id=passenger?.id??queued?.ride?.id??nearby?.id;
 const shared=rides?.[id],def=defs?.[id];
 const booking=shared?.phase==='boarding'?rideBookingStatus(def,shared,time):null;
 const name=id?(npcActors.get('ride:'+id)?.name.replace(/售票员$/,'')??def?.name??label('ride-'+id)):'';
 const start=shared?.startAt??passenger?.startAt;
 const untilReturn=Number.isFinite(start)?Math.max(0,Math.ceil(start+(def?.duration??0)-time)):0;
 let text='';
 if(passenger){
  if(passenger.phase==='exiting')text=name+' · 起身离场';
  else if(booking)text=`${name} · ${passenger.phase==='seated'?'已就座':'已订票'} · ${booking.text}`;
  else if(passenger.phase==='boarding'&&!shared)text=name+' · 正在登乘';
  else text=`${name} · 运行中，剩余 ${untilReturn} 秒 · V 切换视角`;
 }else if(queued){
  const next=booking?.text??(untilReturn?`约 ${untilReturn} 秒回站`:'等待空位');
  text=`${name} · 排队第 ${queued.index+1} 位 · ${next}`;
 }else if(booking)text=name+' · '+booking.text;
 else if(predicted.mode==='fly')text=isFairyAppearance(predicted.appearance)?'小精灵飞行 · Y 加速 · Space 上升 / T 下降':'扫帚飞行 · Y 加速 · Space 上升 / T 下降';
 else if(predicted.mode==='dive')text='水下探索 · Y 加速 · Space 上游 / T 下潜';
 writeText($('#ride-state'),text);
 const exitLabel=queued?'取消排队':passengerExitLabel(passenger,shared,time);
 const exit=$('#ride-exit');
 exit.hidden=!exitLabel;exit.disabled=predicted.action?.kind==='ride-recall';
 if(exitLabel&&exit.firstChild.nodeValue!==exitLabel+' ')exit.firstChild.nodeValue=exitLabel+' ';
 const dialogue=$('#dialogue'),ticket=dialogue.dataset.ticketRide;
 if(!dialogue.open||!ticket)return;
 const status=rideBookingStatus(defs?.[ticket],rides?.[ticket],time),line=$('#ride-ticket-status');
 line.hidden=!status;
 if(!status)return;
 writeText(line,status.text);
 const purchase=dialogue.querySelector('[data-ride-purchase]'),leave=dialogue.querySelector('[data-ride-leave]');
 if(purchase){
  purchase.hidden=!!passenger||!!queued&&id===ticket;
  const price=purchase.dataset.ridePrice;
  writeText(purchase,status.queueOnly?'排下一班'+(price?' · 确认座位时支付 '+price:''):purchase.dataset.ridePurchase);
 }
 if(leave){leave.hidden=id!==ticket||!exitLabel;if(!leave.hidden)writeText(leave,exitLabel);}
}

function updateQuidditchHud(time){
 const q=network?.quidditch,member=predicted?.quidditch,panel=$('#quidditch-hud');panel.hidden=!member;if(!member||!q)return;
 const team=member.team==='amber'?'琥珀队':'紫月队',role=member.role==='seeker'?'找球手':'攻守手',seconds=Math.max(0,Math.ceil(q.status==='countdown'?q.startAt-time:q.secondsRemaining));
 const clock=q.status==='countdown'?'起飞准备 '+seconds+' 秒':q.status==='running'?`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`:q.status==='complete'?q.winner==='draw'?'本场平局':(q.winner==='amber'?'琥珀队':'紫月队')+'获胜':'等待开赛';
 writeText($('#quidditch-score'),`镜湖 3V3 · ${q.scores.amber} : ${q.scores.violet} · ${clock}`);
 writeText($('#quidditch-role'),team+' · '+role+(q.status==='complete'?' · 飞回岸边，F 降落后找裁判领奖':!member.entered?' · F 起飞，进入球场亮线内':' · Y 加速，移动中也能投球'));
 const held=q.quaffle.ownerId===member.slotId,live=q.status==='running'&&member.entered;
 for(const b of panel.querySelectorAll('[data-quidditch]')){const a=b.dataset.quidditch;b.hidden=a==='start'?q.captainId!==self?.id||!['lobby','complete'].includes(q.status):a==='catch-snitch'?member.role!=='seeker':['throw','pass','reach'].includes(a)?member.role!=='chaser':false;b.disabled=a==='leave'?false:a==='start'?false:!live||(['throw','pass'].includes(a)?!held:a==='reach'?held:a==='catch-snitch'?!q.snitch.visible:false);}
}
function isBroomFlight(p){return p.mode==='fly'&&!isFairyAppearance(p.appearance);}
function poseAction(a){if(!a)return null;return a.kind==='element-ice'?{...a,kind:'element-water'}:a.kind==='element-shadow'?{...a,kind:'element-lightning'}:{...a};}
function playerPose(p,time){
 const a=poseAction(p.action);
 if(a?.kind==='ride-recall'||a?.kind==='ride-board'&&time<a.startAt||a?.kind==='ride-leave'&&time>=a.endAt)return null;
 return p.id===self?.id?fireHitFeedback.pose(a):a;
}
function isSeated(p,time){return !!p.ride&&(['seated','running'].includes(p.ride.phase)||p.ride.phase==='boarding'&&time>=p.ride.sitAt);}
function showDialogue(message){
 audio.feedback('talk');
 const npc=api.npcs.find(n=>n.id===message.npcId)||{};
 $('#npc-name').textContent=message.name||npc.name||'园区工作人员';const role=message.role||npc.role||'';$('#npc-role').textContent=({'park-guide':'入园服务','wardrobe-host':'换装服务','landmark-host':'地标向导','region-host':'区域项目',guide:'游园导览','room-host':'房间接待',lesson:'元素教学','ride-ticket':'设施售票',fishing:'湖畔垂钓',arena:'试炼裁判',delivery:'水街委托',mechanism:'机关互动'})[role]||'园区服务';
 $('#npc-line').textContent=message.line||message.message||'';$('#npc-choices').replaceChildren();
 const choices=message.choices||[],transport=c=>c.id==='travel-menu'||c.id==='return'||c.id.startsWith('travel:');
 const ticketId=role==='ride-ticket'?npc.rideId??message.npcId?.slice(5):'';
 $('#dialogue').dataset.ticketRide=ticketId??'';
 $('#ride-ticket-status').hidden=true;
 for(const c of choices.filter(c=>!transport(c))){const b=document.createElement('button');b.textContent=c.label||c.text||c.id;
  if(ticketId&&c.id==='ride-board'){
   b.dataset.ridePurchase=b.textContent;
   b.dataset.ridePrice=b.textContent.match(/\d+\s*(?:游园)?币/)?.[0]??'';
  }
  if(ticketId&&c.id==='ride-leave')b.dataset.rideLeave='';
  b.onclick=()=>{if(b.hasAttribute('data-ride-leave'))endRide();else send({type:'interact',npcId:message.npcId,choice:c.id});$('#dialogue').close();};$('#npc-choices').append(b);}
 if(choices.some(transport)){const b=document.createElement('button');b.textContent='打开游园地图';b.onclick=()=>{$('#dialogue').close();openDialog('#map');};$('#npc-choices').append(b);}openDialog('#dialogue');
}
function attachNPC(n,avatar){if(!avatar)return;const p=n.displayPosition??n.position;n.avatar=avatar;n.height=avatar.castHeight||n.height;avatar.group.position.set(p.x,p.y,p.z);avatar.group.rotation.y=n.yaw??Math.PI;avatar.group.visible=false;stage.scene.add(avatar.group);n.el.textContent=avatar.castName?avatar.castName+' · '+n.name:n.name;}
function createNPCs(){for(const data of api.npcs){const el=document.createElement('div');el.className='npc-label';el.textContent=data.name;el.hidden=true;$('#npc-labels').append(el);const n={...data,el,avatar:null};npcActors.set(n.id,n);
 if(n.serviceAvatar){
  const avatar=playerArt.create({appearance:{character:n.serviceAvatar}});
  const update=avatar.update;
  avatar.update=(dt,options)=>update(dt,{...options,grounded:true});
  avatar.wardrobeReady.then(()=>attachNPC(n,avatar)).catch(error=>{avatar.dispose();console.warn('服务角色尚未载入',error);});
 }else if(n.visibleNPC!==false)attachNPC(n,n.role==='named-character'?namedArt.createActor(n):castView?.createServiceActor(n));
}}
function getPlayerHand(id,fp){const avatar=id===self?.id&&fp?firstHands:actors.get(id)?.avatar;return avatar?{position:avatar.getHandPosition('right',new THREE.Vector3()),quaternion:avatar.getHandQuaternion('right',new THREE.Quaternion())}:null;}
async function ensureNamed(region){
 const definitions=api.world.namedNPCs?.characters||[];
 await Promise.all(definitions.filter(d=>d.regionId===region).map(d=>{
  if(namedFactories.has(d.id))return;if(namedLoads.has(d.id))return namedLoads.get(d.id);
  const task=loadNamedNPCArt({stage,world:{...api.world,namedNPCs:{...api.world.namedNPCs,characters:[d]}}}).then(factory=>{namedFactories.set(d.id,factory);for(const n of npcActors.values())if(n.role==='named-character'&&(n.characterId||n.id)===d.id&&!n.avatar&&n.visibleNPC!==false)attachNPC(n,factory.createActor(n));}).finally(()=>namedLoads.delete(d.id));namedLoads.set(d.id,task);return task;
 }));
}
async function ensureRegionViews(region){
 if(region==='common')return;if(regionViewLoads.has(region))return regionViewLoads.get(region);
 const task=Promise.all([
  region==='forest'&&!forestView?loadForestAdventureView({stage,world:api.world,getPlayerHand}).then(v=>forestView=v):null,
  region==='academy'&&!academyView?loadAcademyAdventureView({stage,world:api.world}).then(v=>academyView=v):null,
  !indoorView?loadIndoorGamesView({stage,world:api.world}).then(v=>{indoorView=v;v?.setMuted($('#mute').checked);}):null,
 ]).catch(e=>{regionViewLoads.delete(region);throw e;});regionViewLoads.set(region,task);return task;
}
async function ensureStaff(region){
 if(staffRegions.has(region))return true;if(staffLoads.has(region))return staffLoads.get(region);if(Date.now()<(staffRetryAt.get(region)||0))return false;
 const task=(async()=>{try{const list=api.npcs.filter(n=>n.regionId===region&&!n.serviceCastId);await Promise.all([castView?.loadServices(list),ensureNamed(region),ensureRegionViews(region)]);for(const n of list){const a=npcActors.get(n.id);if(!a||a.avatar||a.visibleNPC===false||a.role==='named-character')continue;attachNPC(a,castView?.createServiceActor(a));}staffRegions.add(region);staffRetryAt.delete(region);return true;}catch(error){staffRetryAt.set(region,Date.now()+10000);console.error('Theme cast failed',error);return false;}finally{staffLoads.delete(region);}})();staffLoads.set(region,task);return task;
}
function ensureNearbyParkStaff(position){
 if(!castView)return;
 const now=Date.now();
 for(const npc of npcActors.values()){
  if(!npc.serviceCastId||npc.avatar||staffLoads.has(npc.id)||now<(staffRetryAt.get(npc.id)||0))continue;
  const anchor=npc.displayPosition??npc.position;
  if(Math.hypot(position.x-anchor.x,position.y-anchor.y,position.z-anchor.z)>55)continue;
  const task=castView.loadServices([npc]).then(()=>{
   if(!npc.avatar)attachNPC(npc,castView.createServiceActor(npc));
   staffRetryAt.delete(npc.id);
  }).catch(error=>{
   staffRetryAt.set(npc.id,Date.now()+10000);
   console.warn('服务角色尚未载入',error);
  }).finally(()=>staffLoads.delete(npc.id));
  staffLoads.set(npc.id,task);
 }
}
async function prepareRegion(region,extra=[]){const[,staffReady,indoorReady]=await Promise.all([stage.loadArrival(region,extra),ensureStaff(region),indoorGView?.ensureRegion(region)]);if(!staffReady||indoorReady===false)throw new Error('目的地尚未准备好，请稍后重试。');}
function buildMap(){visitorMap=createVisitorMap({svg:$('#world-map'),list:$('#destinations'),status:$('#map-location'),api,onTravel:travel});}
async function travel(id){const request=++travelRequest;activeTravel={name:api.world.park?.destinations?.find(d=>d.id===id)?.name||api.world.indoorDestinations?.find(d=>d.id===id)?.name||label(id),done:new Set()};$('#map').close();notify('正在准备目的地与沿途场景……',30000);try{const park=[...(api.world.park?.destinations||[]),...(api.world.indoorDestinations||[])].find(d=>d.id===id);if(park){await prepareRegion(park.regionId||'common',[park.assetId]);}else if(id==='photo'){if(!api.world.photoProps?.models?.length)throw new Error('合照区尚未就绪');await Promise.all(api.world.photoProps.models.map(m=>stage.load(m.id)));}else if(id.startsWith('ride:'))await stage.load('ride-'+id.slice(5));else await prepareRegion(id);if(id.startsWith('room-g:')){const r=api.world.indoorGamesG?.rooms.find(r=>'room-g:'+r.id===id);if(r)stage.setGuideTarget(r.console,{waypoints:r.samples});}else if(id.startsWith('room:')){const r=api.world.indoorGames?.rooms.find(r=>'room:'+r.id===id);if(r)stage.setGuideTarget({...r.console,y:r.room.y},{waypoints:r.samples});}else if(park)stage.setGuideTarget({x:park.position[0],y:park.position[1],z:park.position[2]});if(request!==travelRequest)return;send({type:'travel',destination:id==='common'?'entry':id});}catch{if(request===travelRequest)notify('目的地载入失败，暂时无法传送。');}finally{if(request===travelRequest)activeTravel=null;}}
function input(a=currentAim()){return{type:'input',seq:++inputSeq,edgeSeq:movementEdgeSeq,controlAt:performance.now()/1000,...worldControlIntent(keys,predicted?.mode,anyDialog()||!playing),yaw,pitch,aimYaw:a.yaw,aimPitch:a.pitch};}
function updateSessionTransport(){
 if(!playing||!predicted)return;
 const connection=sessionIdentity.current(),at=performance.now();
 if(!connection?.welcomed)return;
 if(!document.hidden&&document.hasFocus()&&at-connection.lastStateAt>=linkStallMs){
  if(disconnectWorldSession(connection,'服务器暂未响应，操作已暂停；资源已保留，可重新连接'))try{connection.socket.close(1000,'Game state timeout');}catch{}
  return;
 }
 if(at-sendAt>=movementHeartbeatMs-3){send(input());sendAt=at;}
 if(at-pingAt>=5000){send({type:'ping',echo:at});pingAt=at;}
}
function getSeat(p,time){if(!p.ride||['boarding','exiting'].includes(p.ride.phase))return null;const id=typeof p.ride==='string'?p.ride:p.ride.id||p.ride.rideId;const def=api.rideDefs?.[id]||api.world.rides?.[id];const state=network?.rides?.[id];return def&&getBoundedRideSeat(def,p.ride.seatIndex??p.ride.seat??0,time-(p.ride.startAt??state?.startAt??time));}
function updateRideView(dt,time){
 const p=predicted,seat=getSeat(p,time),change=rideCamera.update(p.ride,seat,dt);
 // The first rendered frame after the authoritative relocation stays fully
 // covered, even when that frame straddles recoverAt by a few milliseconds.
 recallCoverFrame=!!cameraSampleRide&&!p.ride&&p.action?.kind==='ride-recall';
 if(change.left){stage.camera.getWorldDirection(tmp);yaw=Math.atan2(-tmp.x,-tmp.z);pitch=THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(tmp.y,-1,1)),-1.35,1.25);lastCamera=false;}
 if(change.autoFirstPerson&&p.action?.kind!=='ride-recall'){firstPerson=true;lastCamera=false;}
 const hasCabin=seat&&(p.ride.id==='ferris'||p.ride.id==='coaster');
 const rideState=hasCabin?network?.rides?.[p.ride.id]:null;
 const key=hasCabin?`${p.ride.id}:${p.ride.seatIndex}:${rideState?.stationOffset??0}`:null;
 if(key!==rideVehicleKey||(key&&!rideVehicle)){
  rideVehicleKey=key;
  rideVehicle=key?getPassengerVehicle(stage.ridePacks,p.ride,rideState):null;
 }
}
function updateActorTransforms(dt,time){
 for(const [id,a]of actors){const p=id===self?.id?predicted:a.target;if(!p)continue;const local=id===self?.id;
  const seat=getSeat(p,time),shown=seat?.position||(local?prediction.presentation():p.position),desired=actorDesired.set(shown.x,shown.y,shown.z);
  const displacement=a.display.distanceTo(desired),blend=seat||local?1:1-Math.exp(-dt*14);
  const moveDistance=displacement<3?Math.hypot(desired.x-a.display.x,desired.z-a.display.z)*blend:0;
  a.display.lerp(desired,blend);a.avatar.group.position.copy(a.display);
  const castAction=p.action?.element?castActionForPresentation(p,a.target,time):null;
  let flightBank=0;
  if(seat){a.yaw=seat.yaw;a.avatar.group.quaternion.fromArray(seat.rotation);}
  else{
   const photographing=p.paradePhoto?.active||local&&photographCamera;
   const targetYaw=photographing?Math.PI:locomotionFacing(p,local?yaw:p.yaw||0,a.yaw,local?frameInput:null);
   const diff=THREE.MathUtils.euclideanModulo(targetYaw-a.yaw+Math.PI,Math.PI*2)-Math.PI;
   const turn=diff*(1-Math.exp(-dt*14));
   const travelYaw=a.yaw+turn;
   a.yaw=castAction&&!photographing?castPresentationYaw(castAction,time,travelYaw):travelYaw;
   if(p.mode==='fly')flightBank=flightTurnBank(turn,dt);
   a.avatar.group.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,a.yaw);
  }
  a.avatar.group.scale.setScalar(giantPresentationScale(time,p.giantUntil));a.avatar.group.visible=!local||!firstPerson||photographCamera;
  a.frame={p,local,seat,flightBank,displacement,moveDistance,castAction};
 }
 groundAbilityView.update(actors,time,stage.camera,innerHeight,reducedMotionControl.checked);
}
function indoorHandTargets(id,root){const points=indoorGView?.getHandWorldTargets(id);if(!points)return null;const result={};for(const[side,point]of Object.entries(points))result[side]=root.worldToLocal(point.clone());return result;}
function updateIndoorGView(dt,time){
 if(!indoorGView)return;const players=[];for(const[id,a]of actors){const p=a.frame?.p;if(!p)continue;players.push({...p,position:a.avatar.group.position,yaw:a.yaw});}
 const local=players.find(p=>p.id===self?.id);indoorGView.update(dt,time,{indoorGamesG:predicted?.indoorGamesG,player:local,remotePlayers:players});
}
function updateActors(dt,time){
 posedPlayers=crowdFullPoses=crowdReducedPoses=crowdPausedPoses=crowdVisible=crowdNearCount=0;
 crowdPoses.length=0;
 poseVisibility.update();
 for(const a of actors.values()){
  if(!a.frame||a.frame.local)continue;
  const root=a.avatar.group,distance=stage.camera.position.distanceToSquared(root.position);
  const visible=poseVisibility.inView(root.position,root.scale.x);
  a.crowdShadow=false;
  if(visible)crowdVisible++;
  if(distance<=50**2)crowdNearCount++;
  // Keep nearby shadows moving, and space out pose solves on distant visitors.
  a.poseInterval=visible||distance<12**2?(distance<32**2?.075:.1):distance<28**2?.15:Infinity;
  if(visible||distance<9**2){
   a.poseRank=distance+(visible?0:80);
   crowdPoses.push(a);
  }
 }
 crowdPoses.sort((a,b)=>a.poseRank-b.poseRank);
 for(let i=0;i<Math.min(remotePoseLimit,crowdPoses.length);i++){
  crowdPoses[i].poseInterval=0;
  crowdPoses[i].crowdShadow=i<8&&crowdPoses[i].poseRank<26**2;
 }
 const denseShadows=crowdNearCount>=DENSE_CROWD_PEERS&&api.world?.parkScope?.id==='main'&&$('#quality').value==='medium'&&!photographCamera&&!photoPending;
  for(const[id,a]of actors){if(!a.frame)continue;const{p,local,seat,flightBank,displacement,castAction}=a.frame;
  if(!local&&a.shadowMeshes)updateRemoteShadow(a,!denseShadows||a.crowdShadow);
  const interval=local?0:a.poseInterval;
  if(!local){
   if(interval===0)crowdFullPoses++;
   else if(Number.isFinite(interval))crowdReducedPoses++;
   else crowdPausedPoses++;
  }
  a.poseDistance=(a.poseDistance??0)+a.frame.moveDistance;
  const elapsed=time-(a.poseAt??-Infinity);
  if(!Number.isFinite(interval)){a.poseAt=-Infinity;a.poseDistance=0;continue;}
  if(elapsed<interval&&a.poseActionId===p.action?.id)continue;
  const poseDt=!local&&Number.isFinite(elapsed)?Math.min(.1,Math.max(dt,elapsed)):dt;
  const moving=Math.hypot(p.velocity?.x||0,p.velocity?.z||0)>.1||p.ride&&['boarding','exiting'].includes(p.ride.phase)&&displacement>.0005||local&&(keys.has('KeyW')||keys.has('KeyA')||keys.has('KeyS')||keys.has('KeyD'));
  const fishing=fishingPose(p,time);if(fishing.active)a.avatar.group.rotation.y=fishing.facing;if(p.action?.kind?.startsWith('npc-')&&Number.isFinite(p.action.faceYaw)){a.yaw=p.action.faceYaw;a.avatar.group.rotation.y=a.yaw;}
  const posed=playerPose(p,time);if(posed?.kind?.startsWith('element-'))Object.assign(posed,castPoseAim(aimFor(p,castPoseDirection,castAction),a.yaw));if(posed?.kind?.startsWith('npc-')){const npc=posed.npcId==='forest-beast'?forestView:posed.npcId?.startsWith('guest:')?castView?.getGuest(posed.npcId):npcActors.get(posed.npcId)?.avatar,point=(posed.kind==='npc-receive'?npc?.getHandPosition?.(new THREE.Vector3()):npc?.getMouthPosition?.(new THREE.Vector3()));if(point)posed.npcContactPoint=a.avatar.group.worldToLocal(point).toArray();}if(posed?.kind==='contact'&&posed.target)posed.contactPoint=a.avatar.group.worldToLocal(new THREE.Vector3(posed.target.x,posed.target.y,posed.target.z)).toArray();
  const running=moving&&(local?!!frameInput?.sprint:Math.hypot(p.velocity?.x||0,p.velocity?.z||0)>(api.limits.walkSpeed+.5));
   a.frame.moving=moving;a.frame.running=running;
  a.avatar.update(poseDt,{time,wave:!!p.paradePhoto?.active||local&&photographCamera,moving,running,grounded:p.grounded,moveDistance:a.poseDistance,seated:isSeated(p,time),broom:isBroomFlight(p),flightMoving:moving,flightBank,action:posed,mode:p.mode,handTargets:fishing.active?fishing.handTargets:quidditchLocalHandTargets(p.id,time,a.avatar.group)??indoorHandTargets(p.id,a.avatar.group)??(p.npcHeldProp?{right:new THREE.Vector3(.22,1.05,-.3)}:null),handGrip:fishing.active?1:p.indoorGHeld?.75:p.npcHeldProp?.8:null,gripAxis:fishing.active?fishing.direction:null});
  a.poseAt=time;a.poseActionId=p.action?.id;a.poseDistance=0;
  posedPlayers++;
 }
}
function updateRemoteShadow(a,cast){
 if(a.shadowsDirty){
  a.avatar.group.traverse(node=>{if(node.isMesh&&node.castShadow)a.shadowMeshes.add(node);});
 }else if(a.shadowsActive===cast)return;
 for(const mesh of a.shadowMeshes)mesh.castShadow=cast;
 a.shadowsDirty=false;a.shadowsActive=cast;
}
let followDistance=NaN,observedCameraTravel=0;
const cameraFloorPoint={x:0,y:0,z:0},cameraFloorOptions={layer:'ground',maxStep:0};
function updateCamera(dt,time){
 if(reviewCamera){cameraSoftFade.update(null,cameraHead,dt);stage.camera.position.copy(reviewCamera.position);stage.camera.lookAt(reviewCamera.target);return;}
 if(!predicted)return;const p=predicted,scale=actors.get(p.id)?.avatar.group.scale.x||1,seat=getSeat(p,time);
 const travelEpoch=p.travelEpoch??0;if(travelEpoch!==observedCameraTravel){observedCameraTravel=travelEpoch;lastCamera=false;}
 const desiredFov=photographCamera?40:62;if(Math.abs(stage.camera.fov-desiredFov)>.01){stage.camera.fov=THREE.MathUtils.lerp(stage.camera.fov,desiredFov,1-Math.exp(-dt*6));stage.camera.updateProjectionMatrix();}
 if(photographCamera){cameraSoftFade.update(null,cameraHead,dt,scale);const spot=network?.activities?.parade?.photo?.position||{x:0,y:4,z:38},target=new THREE.Vector3(spot.x,spot.y+3.5,spot.z-12),cameraPosition=new THREE.Vector3(spot.x,spot.y+9,spot.z+18);stage.camera.position.lerp(cameraPosition,1-Math.exp(-dt*5));stage.camera.lookAt(target);for(const e of actors.get(p.id)?.cameraMaterials||[]){e.m.opacity=e.opacity;e.m.transparent=e.transparent;e.m.depthWrite=e.depthWrite;}firstHands.group.visible=false;lastCamera=false;return;}
 cameraSampleTime=time;cameraSampleSeat=seat;cameraSampleRide=p.ride;
  const eyeHeight=actors.get(p.id)?.avatar.group.userData.eyeHeight??1.65;
  const shown=prediction.presentation()||p.position;cameraTarget.set(shown.x,shown.y+eyeHeight*scale,shown.z);
 if(seat?.eye){cameraTarget.copy(seat.eye);}const dir=seat?rideCamera.chaseDirection(direction):direction.set(0,0,-1).applyEuler(look.set(pitch,yaw,0,'YXZ')).normalize();
 if(firstPerson){cameraSoftFade.update(null,cameraHead,dt,scale);for(const e of actors.get(p.id)?.cameraMaterials||[]){e.m.opacity=e.opacity;e.m.transparent=e.transparent;e.m.depthWrite=e.depthWrite;}stage.camera.position.copy(cameraTarget);if(seat)rideCamera.orientation(seat,$('#reduced-motion').checked,stage.camera.quaternion);else stage.camera.quaternion.setFromEuler(look.set(pitch,yaw,0,'YXZ'));}
 else{
  // Look over the shoulder rather than through the back of the head. Keep
  // the reticle's horizontal heading equal to the movement/aim heading.
  if(!seat){cameraHead.copy(cameraTarget);cameraTarget.addScaledVector(tmp.set(Math.cos(yaw),0,-Math.sin(yaw)),.82*scale);}
  const distance=seat&&p.ride.id==='coaster'?12:p.mode==='fly'?6.5:5.5*scale;
  cameraFloorPoint.y=p.position.y+6*scale;cameraFloorOptions.layer=getGroundSurface(p.position)?.layer||'ground';const floor=q=>{cameraFloorPoint.x=q.x;cameraFloorPoint.z=q.z;return getGroundSurface(cameraFloorPoint,cameraFloorOptions)?.height;};
  const best=chaseCamera.sample({target:cameraTarget,anchor:seat?null:cameraHead,direction:dir,distance,lift:.55*scale,scale,side:cameraSide,dt,reset:!lastCamera,seated:!!seat,continuous:!seat,sampleFloor:floor,occluders:stage.getCameraOccluders?.()||stage.occluders,ignoredVehicle:rideVehicle});cameraTarget.copy(best.target);
  cameraSide=best.angle;if(seat){followDistance=cameraArmLength(followDistance,best.allowed,dt,!lastCamera);stage.camera.position.copy(cameraTarget).addScaledVector(best.direction,followDistance);stage.camera.lookAt(followDistance>.001?cameraTarget:tmp.copy(cameraTarget).sub(best.direction));cameraSoftFade.update(null,cameraHead,dt,scale);}else{stage.camera.position.copy(best.position);followDistance=stage.camera.position.distanceTo(cameraHead);cameraComfortOrientation(stage.camera.position,cameraTarget,cameraHead,dir,{dt,scale,reset:!lastCamera,limited:best.limited},stage.camera.quaternion);cameraSoftFade.update(best.softOccluders,cameraHead,dt,scale,stage.camera.position);}lastCamera=true;
  const actor=actors.get(p.id);
  if(actor){
   if(!actor.cameraMaterials||actor.newFittings){
    actor.newFittings=false;
    actor.cameraMaterials??=[];
    actor.avatar.group.traverse(node=>{
     if(!node.isMesh||actor.cameraMeshes.has(node))return;
     actor.cameraMeshes.add(node);
     const copy=material=>{
      const m=material.userData.wardrobeActorOwned?material:material.clone();
      actor.shadowReceiver?.prepare(m);
      actor.cameraMaterials.push({m,transparent:m.transparent,opacity:m.opacity,depthWrite:m.depthWrite});
      return m;
     };
     node.material=Array.isArray(node.material)?node.material.map(copy):copy(node.material);
    });
   }
   const opacity=seat?1:cameraBodyOpacity(followDistance,scale);
   for(const entry of actor.cameraMaterials){entry.m.opacity=entry.opacity*opacity;entry.m.transparent=entry.transparent||opacity<.999;entry.m.depthWrite=opacity<.999?false:entry.depthWrite;}
  }

 }
  const motion=actors.get(p.id)?.frame||{};
  broomView?.update(firstPerson&&(isBroomFlight(p)||p.action?.kind?.startsWith('broom-')&&isActionBusy(p.action,time)),time,motion.flightBank||0,!!motion.moving,poseAction(p.action));
 const fishing=fishingPose(p,time);let targets=isBroomFlight(p)?broomView?.getHandTargets():null;
 const gHand=indoorGView?.getHandWorldTargets(p.id);if(gHand){targets={};for(const[side,point]of Object.entries(gHand))targets[side]=stage.camera.worldToLocal(point.clone());}
 const qHand=quidditchView?.getHandWorldTargets(p.id,time);if(qHand){targets={};for(const [side,point]of Object.entries(qHand))targets[side]=stage.camera.worldToLocal(point.clone());}
 if(fishing.active){targets={};for(const side of ['left','right']){const point=fishing.handTargets[side].clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP,fishing.facing).add(fishing.origin);targets[side]=stage.camera.worldToLocal(point);}}
 const posed=playerPose(p,time);
 if(posed?.kind?.startsWith('element-')){
  stage.camera.getWorldQuaternion(castCameraInverse).invert();
  Object.assign(posed,castPoseAim(aimFor(p,castPoseDirection,motion.castAction).applyQuaternion(castCameraInverse),0));
 }
 if(p.npcHeldProp)targets={right:new THREE.Vector3(.2,-.27,-.7)};if(posed?.kind?.startsWith('npc-')){const npc=posed.npcId==='forest-beast'?forestView:posed.npcId?.startsWith('guest:')?castView?.getGuest(posed.npcId):npcActors.get(posed.npcId)?.avatar,point=posed.kind==='npc-receive'?npc?.getHandPosition?.(new THREE.Vector3()):npc?.getMouthPosition?.(new THREE.Vector3());if(point)targets={right:stage.camera.worldToLocal(point)};}
 if(posed?.kind==='contact'&&posed.target)posed.contactPoint=firstHands.group.worldToLocal(new THREE.Vector3(posed.target.x,posed.target.y,posed.target.z)).toArray();
 let handWeight=posed?.kind?.startsWith('npc-')?THREE.MathUtils.smoothstep(time,posed.startAt,posed.effectAt):1;
 const release=posed?.indoorGRoomId&&['place','feed','launch'].includes(posed.indoorOperation)&&posed.target;
 if(release&&gHand){
  const points=Object.values(gHand),center=points.reduce((sum,point)=>sum.add(point),new THREE.Vector3()).multiplyScalar(1/points.length),contact=new THREE.Vector3(posed.target.x,posed.target.y,posed.target.z);
  firstHands.group.userData.indoorRelease={actionId:posed.id,points:Object.fromEntries(Object.entries(gHand).map(([side,point])=>[side,point.clone().sub(center).add(contact)]))};
 }else if(release&&firstHands.group.userData.indoorRelease?.actionId===posed.id&&time<posed.endAt){
  targets=Object.fromEntries(Object.entries(firstHands.group.userData.indoorRelease.points).map(([side,point])=>[side,stage.camera.worldToLocal(point.clone())]));
  handWeight=1-THREE.MathUtils.smoothstep(time,posed.recoverAt,posed.endAt);
 }else delete firstHands.group.userData.indoorRelease;
  firstHands.update(dt,{active:firstPerson&&!photographCamera,moving:!!motion.moving,running:!!motion.running,seated:isSeated(p,time),action:posed,time,broom:isBroomFlight(p),flightBank:motion.flightBank||0,handTargets:targets,handWeight,handGrip:fishing.active?1:p.indoorGHeld?.75:p.npcHeldProp?.8:null,gripAxis:fishing.active?fishing.direction:broomView?.getGripAxis(),mode:p.mode});
}
function updatePlayerLabels(){
 candidateLabels.length=placedLabels.length=0;
 for(const a of actors.values()){
  if(!a.label)continue;
  projected.copy(a.avatar.group.position);
  a.labelDistance=projected.distanceToSquared(stage.camera.position);
  if(playing&&a.labelDistance<=60**2){
   projected.y+=a.avatar.group.scale.y*2.2;projected.project(stage.camera);
   if(projected.z<=1&&projected.z>=-1&&Math.abs(projected.x)<=1&&Math.abs(projected.y)<=1){
    a.labelX=(projected.x*.5+.5)*innerWidth;a.labelY=(-projected.y*.5+.5)*innerHeight;
    candidateLabels.push(a);continue;
   }
  }
  placeLabel(a.label,false);
 }
 candidateLabels.sort((a,b)=>a.labelDistance-b.labelDistance);
 for(const a of candidateLabels){
  const free=placedLabels.length<playerLabelLimit&&!placedLabels.some(b=>Math.abs(a.labelX-b.labelX)<112&&Math.abs(a.labelY-b.labelY)<24);
  if(free)placedLabels.push(a);
  placeLabel(a.label,free,a.labelX,a.labelY);
 }
 crowdLabels=placedLabels.length;
}
function crowdStats(time){
 return {playerCount:network?.playerCount??actors.size,renderActors:actors.size,visibleRemote:crowdVisible,
  nearbyRemote:crowdNearCount,
  fullPoses:crowdFullPoses,reducedPoses:crowdReducedPoses,pausedPoses:crowdPausedPoses,
  posedThisFrame:posedPlayers,visibleLabels:crowdLabels,labelLimit:playerLabelLimit,
  activeRemoteCastVisuals:activeRemoteCasts(time),culledRemoteCastVisuals:culledRemoteCasts,remoteCastLimit};
}
function updateNPCs(dt,time){
 poseVisibility.update();posedNPCs=0;nearbyNPCs=0;
 const currentGuestLabels=new Set();for(const guest of castView?.getLabels()||[]){currentGuestLabels.add(guest.id);let el=guestLabels.get(guest.id);if(!el){el=document.createElement('div');el.className='npc-label';$('#npc-labels').append(el);guestLabels.set(guest.id,el);}writeText(el,guest.text);projected.set(guest.position.x,guest.position.y,guest.position.z).project(stage.camera);placeLabel(el,projected.z<=1&&projected.z>=-1&&Math.abs(projected.x)<=1&&Math.abs(projected.y)<=1,(projected.x*.5+.5)*innerWidth,(-projected.y*.5+.5)*innerHeight);}for(const[id,el]of guestLabels)if(!currentGuestLabels.has(id))placeLabel(el,false);
 updatePlayerLabels();
 nearest=null;let distance=Infinity;
 for(const n of npcActors.values()){
  if(n.visibleNPC!==false&&!n.avatar&&!n.serviceCastId){const p=n.position,q=predicted?.position,close=q&&Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)<24;if(close){writeText(n.el,n.name+' · 正在就位');projected.set(p.x,p.y+2.2,p.z).project(stage.camera);placeLabel(n.el,projected.z<=1&&projected.z>=-1&&Math.abs(projected.x)<=1&&Math.abs(projected.y)<=1,(projected.x*.5+.5)*innerWidth,(-projected.y*.5+.5)*innerHeight);}else placeLabel(n.el,false);continue;}
  const state=namedStates.get(n.id);if(n.role==='named-character'){if(!n.avatar){placeLabel(n.el,false);continue;}if(!state){n.avatar.group.visible=false;placeLabel(n.el,false);continue;}const previous=n.display||new THREE.Vector3(state.position.x,state.position.y,state.position.z),far=previous.distanceTo(new THREE.Vector3(state.position.x,state.position.y,state.position.z))>10;previous.lerp(new THREE.Vector3(state.position.x,state.position.y,state.position.z),far?1:1-Math.exp(-dt*14));n.display=previous;const diff=Math.atan2(Math.sin(state.yaw-(n.displayYaw??state.yaw)),Math.cos(state.yaw-(n.displayYaw??state.yaw)));n.displayYaw=(n.displayYaw??state.yaw)+diff*(1-Math.exp(-dt*12));n.renderState={...state,position:{x:previous.x,y:previous.y,z:previous.z},yaw:n.displayYaw};n.avatar.update(dt,{time,state:n.renderState});n.el.textContent=state.line&&time-state.lineAt<7?n.name+'：'+state.line:n.name;}
  const p=n.avatar?.group.position||n.position,q=predicted?.position,dx=q?p.x-q.x:Infinity,dy=q?p.y-q.y:0,dz=q?p.z-q.z:0,d2=dx*dx+dy*dy+dz*dz;
  if(n.avatar)n.avatar.group.visible=d2<10000&&(!state||state.opacity>.001);if(d2>=10000){placeLabel(n.el,false);continue;}nearbyNPCs++;
  const radius=(n.interactionRadius||4.5)+NPC_INTERACTION_PADDING;
  const interactionDistance=q?(n.position.x-q.x)**2+(n.position.y-q.y)**2+(n.position.z-q.z)**2:Infinity;
  const near=interactionDistance<=radius*radius;
  if(n.avatar&&n.role!=='named-character'&&poseVisibility.needsPose(p)){n.avatar.update(Math.max(dt,time-(n.poseAt??time-dt)),{time,wave:d2<81&&!near,conversing:near,playerPosition:predicted.position});n.poseAt=time;posedNPCs++;}
  if(n.role==='room-host'&&!isInsideIndoorG(api.world.indoorGamesG?.rooms.find(room=>room.id===n.roomId),predicted,0)){placeLabel(n.el,false);continue;}
  if(n.role!=='named-character'&&(n.role!=='wardrobe-host'||isInsideWardrobe(q,api.world.park?.wardrobe))&&near&&(!state||state.opacity>.5)&&interactionDistance<distance){nearest=n;distance=interactionDistance;}
  if(n.serviceCastId&&!n.avatar){placeLabel(n.el,false);continue;}
  if(d2<(n.avatar?900:144)&&playing){projected.set(p.x,p.y+(n.avatar?(n.height||2.1)+.35:1.2),p.z).project(stage.camera);const visible=projected.z<=1&&projected.z>=-1&&Math.abs(projected.x)<=1&&Math.abs(projected.y)<=1;placeLabel(n.el,visible,(projected.x*.5+.5)*innerWidth,(-projected.y*.5+.5)*innerHeight);}else placeLabel(n.el,false);
 }
 const pickups=network?.parkPickups??[];
 marketView?.update(pickups,time,predicted.position);
 const lakeInteraction=lakeView?.interaction(time,dayMode==='night',predicted.position);
 const dynamic=[...(marketView?.interactions(pickups)??[]),...(lakeInteraction?[lakeInteraction]:[]),...(castView?.getInteractions()||[]),...(predicted.indoorGamesG?.interactions||[]).map(n=>{
  const state=predicted.indoorGamesG.games?.find(g=>g.roomId===n.roomId);
  const price=n.id.endsWith(':start')&&state?.phase!=='rest'?api.world.parkMarket?.indoorPrice:0;
  return {...n,interactionRadius:n.radius,prompt:n.name+(price?' · '+price+' 游园币':'')};
 }),...(predicted.indoorGames?.interactions||[]).map(n=>({...n,interactionRadius:n.radius,prompt:n.name}))];const interaction=forestView?.getInteraction(predicted.quest?.active?.challenge);if(interaction)dynamic.push({...interaction,interactionRadius:interaction.radius,prompt:interaction.name});const parade=dayMode==='night'&&activityView?.paradeInteraction(network?.parade,time,predicted.position);if(parade)dynamic.push(parade);const photo=network?.activities?.parade?.photo;if(photo&&['available','countdown','complete'].includes(photo.phase))dynamic.push({id:'parade-photo',name:'巡游合照',position:photo.position,interactionRadius:photo.radius,prompt:photo.phase==='countdown'?'加入合照 · '+Math.max(0,Math.ceil(photo.countdownEndAt-time))+' 秒':'参加巡游终点合照'});
 for(const n of dynamic){const d=Math.hypot(predicted.position.x-n.position.x,predicted.position.y-n.position.y,predicted.position.z-n.position.z);if(d<=n.interactionRadius&&d*d<distance){nearest=n;distance=d*d;}}
 const namedFocus=selectNPCFocusH({player:predicted,candidates:[...npcActors.values()].filter(n=>n.role==='named-character'),namedStates,time,padding:NPC_INTERACTION_PADDING});if(namedFocus&&(namedFocus.distanceSquared<distance||namedFocus.npc.id==='hagrid-creature'&&predicted.npcHeldProp?.kind==='feed'))nearest={...namedFocus.npc,prompt:namedFocus.prompt,canInteract:namedFocus.canInteract};
 nearest=indoorGInteractionAt(api.world.indoorGamesG?.rooms||[],predicted,dynamic)||nearest;
 ghostInReach=dayMode==='night'&&pickups.some(item=>item.kind==='ghost'&&stage.ghostHunt.visible(item.id)&&Math.hypot(item.position.x-predicted.position.x,item.position.z-predicted.position.z)<GHOST_CAPTURE_RANGE+6);
 if(ghostInReach)nearest=ghostFocus(time)??nearest;
 if(isInsideWardrobe(predicted.position,api.world.park?.wardrobe)){
   const tailor=npcActors.get('park-wardrobe-host');
   if(tailor&&Math.hypot(predicted.position.x-tailor.position.x,predicted.position.y-tailor.position.y,predicted.position.z-tailor.position.z)<=tailor.interactionRadius)
     nearest={...tailor,prompt:'在月影换装室试穿'};
 }
 const hidden=!nearest||anyDialog();if($('#interact').hidden!==hidden)$('#interact').hidden=hidden;$('#interact').setAttribute('aria-disabled',String(nearest?.canInteract===false));if(nearest)writeText($('#interact span'),stripNPCPromptH(nearest.prompt||namedStates.get(nearest.id)?.prompt||(nearest.role==='park-activity'?'敲响'+nearest.name+'（需要两位同学）':'与'+nearest.name+'交谈')));
}
async function downloadParadePhoto(focused) {
 const live=stage.renderer.domElement;
 try {
  let source=live;
  if(focused){
   // The WebGL back buffer is transient. Preserve this same shutter frame
   // for the unfiltered fallback while the GPU read completes.
   const backup=document.createElement('canvas');
   backup.width=live.width;backup.height=live.height;
   backup.getContext('2d').drawImage(live,0,0);
   source=await focused.catch(()=>backup);
  }
  const blob=await new Promise(resolve=>source.toBlob(resolve,'image/png'));
  if(!blob)throw new Error('PNG unavailable');
  const link=document.createElement('a'),url=URL.createObjectURL(blob);
  link.download='暮光乐园-巡游合照.png';link.href=url;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
  notify('合照已保存到浏览器下载。');
 }catch{notify('同框纪念已收入护照，可使用系统截图保存画面。');}
}
function frame(t){
 if(!$('#notice').hidden&&t>=noticeExpiresAt)$('#notice').hidden=true;
 if(!ready&&(!api||api.world.parkScope?.id==='main')){
  // Keep the loader responsive while model decoding, uploads and shader work run.
  frameTimer.update(t);frameAt=t;requestAnimationFrame(frame);return;
 }
 const frameStart=cpu.start();cpu.record('frameInterval',Math.max(0,t-frameAt));let segment=frameStart;
 frameTimer.update(t);const dt=Math.max(0,frameTimer.getDelta());frameDelta=dt;frameAt=t;const time=now();frameCount++;if(t-fpsAt>1000){fps=Math.round(frameCount*1000/(t-fpsAt));fpsAt=t;frameCount=0;}
 fireHitFeedback.sample(t,reducedMotionControl.checked);
 // Full self snapshots can arrive in a burst. Reconcile the newest once per
 // rendered frame; ordered actions, notices, peer state and effects above
 // still run for every message, and welcome remains immediate.
 if(playing&&pendingAuthorityPlayer){const start=cpu.start(),authority=pendingAuthorityPlayer;pendingAuthorityPlayer=null;predicted=prediction.receive(authority,environment());cpu.end('replay',start);}
 if(playing&&predicted){if(!anyDialog())turnLook((Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft')))*750*dt,(Number(keys.has('ArrowDown'))-Number(keys.has('ArrowUp')))*550*dt);const i=input();flushInputEdge(false,i);
  frameInput=i;predicted=prediction.advance(i,time,dt,environment());flushBufferedAction(time);photographCamera=!!predicted.paradePhoto?.active||t<photoCameraUntil;document.body.classList.toggle('photographing',photographCamera);
  skillHud.update({player:predicted,time,dayMode,mainParkOnly:api.world.parkScope?.id==='main',canCastByDay:canCastHere()});
  cpu.end('prediction',segment);segment=cpu.start();stage.sampleRides(time,network?.rides||{});updateRideView(dt,time);cpu.end('rides',segment);segment=cpu.start();updateActorTransforms(dt,time);updateIndoorGView(dt,time);updateActors(dt,time);cpu.end('actors',segment);segment=cpu.start();updateCamera(dt,time);cpu.end('camera',segment);segment=cpu.start();updateNPCs(dt,time);cpu.end('npcs',segment);segment=cpu.start();
  const region=stage.getRegion(predicted.position);writeText($('#region'),api.world.park&&region==='common'&&predicted.position.z>0?'入园广场':label(region));writeText($('#time-label'),dayMode==='night'?'万圣夜 · 奇幻夜游':'白昼 · 自由游园');
  if(time>=paradeStatusAt){paradeStatusAt=time+.25;const event=dayMode==='night'&&getParadeState(network?.parade,time),node=$('#parade-status');node.hidden=!event||event.phase==='finished';if(!node.hidden){const text=event.phase==='announcement'?`百鬼夜行 · ${Math.ceil(event.secondsUntilStart)} 秒后开场`:`百鬼夜行 · ${event.phase==='finale'?'谢幕':'主街巡游中'}`;writeText(node,text);}}
  const quest=predicted.quest,q=quest?.active,task=q&&WORLD_REGION_TASKS[q.regionId],wardrobe=api.world.park?.wardrobe;writeText($('#objective-text'),task?`${task.name} ${q.stage}/${q.total} · ${q.stage===q.total?'返回向导交回记录':q.challenge?.notice||task.brief}`:api.world.park&&region==='common'&&predicted.position.z>0?(isInsideWardrobe(predicted.position,wardrobe)?'月影换装室 · 靠近裁缝按 E 试穿':wardrobe?.directions??'左前方月影换装室 · 前方双塔城门'):'靠近工作人员，按 E 交谈与参加项目');
  updateRideHud(time);
  recallOpacityDrawn=recallCoverFrame?1:rideRecallOpacity(predicted.action,time);$('#ride-recall-screen').style.opacity=recallOpacityDrawn;
  const shown=prediction.presentation(),currentPosition=audioPosition.set(shown.x,shown.y,shown.z),speed=previousSelfPosition?currentPosition.distanceTo(previousSelfPosition)/Math.max(.001,dt):0,dy=previousSelfPosition?currentPosition.y-previousSelfPosition.y:0;if(!previousSelfPosition)previousSelfPosition=new THREE.Vector3();previousSelfPosition.copy(currentPosition);
  const ride=predicted.ride;
  audio.update({rideId:ride?.id||null,phase:ride?.phase==='exiting'?'finished':ride?.phase||'idle',speed:Math.min(1,speed/32),stage:dy>0&&speed<8?'lift':''});
  const a=predicted.action;if(a?.element&&time>=a.effectAt&&time<a.endAt&&lastSoundAction!==a.id){lastSoundAction=a.id;audio.feedback(a.element==='ice'?'water':a.element==='shadow'?'damage':a.element);}
  if($('#map').open)visitorMap?.update(predicted,region);if($('#passport').open&&time>passportAt){passportAt=time+.5;renderVisitorPassport($('#passport-content'),predicted,id=>{$('#passport').close();travel(id);},api?.world);}fireworksAudio.update(time,stage.camera);
  const visit=predicted.paradeVisit,duet=network?.activities?.duet,photo=network?.activities?.parade?.photo;if(visit?.active)writeText($('#activity-status'),'巡游同行 '+Math.floor(visit.followSeconds||0)+'/20 秒 · '+(visit.routeStages||0)+'/2 路段'+(visit.paused?' · 请跟上队伍':''));else if(photo?.phase==='countdown')writeText($('#activity-status'),'合照倒计时 '+Math.max(0,Math.ceil(photo.countdownEndAt-time))+' 秒 · '+photo.participantCount+' 人');else if(duet&&Math.hypot(predicted.position.x+50,predicted.position.z+188.1)<18)writeText($('#activity-status'),duet.prompt+' · '+duet.round+'/3');else writeText($('#activity-status'),'');
  const activeG=predicted.indoorGamesG?.games?.find(g=>g.phase!=='complete'&&api.world.indoorGamesG?.rooms.some(r=>r.id===g.roomId&&Math.hypot(predicted.position.x-r.room.x,predicted.position.y-r.room.y,predicted.position.z-r.room.z)<Math.max(18,r.width)));if(activeG)writeText($('#activity-status'),activeG.notice);
  const indoorCue=indoorGTimingCue(activeG,time);$('#indoor-cue').hidden=!indoorCue;if(indoorCue){const busy=activeG.actionPhase==='preparation'||activeG.actionPhase==='contact'||activeG.actionPhase==='recovery';$('#indoor-cue').dataset.ready=String(indoorCue.ready&&!busy);$('#indoor-cue-pointer').style.left=(indoorCue.value*100)+'%';$('#indoor-cue-meter').setAttribute('aria-valuenow',Math.round(indoorCue.value*100));writeText($('#indoor-cue-hint'),busy?'动作进行中，等待收手':indoorCue.hint);}
  const activeIndoor=predicted.indoorGames?.games?.find(g=>g.phase!=='complete'&&api.world.indoorGames?.rooms.some(r=>r.id===g.roomId&&Math.hypot(predicted.position.x-r.room.x,predicted.position.y-r.room.y,predicted.position.z-r.room.z)<18));if(activeIndoor)writeText($('#activity-status'),activeIndoor.notice+(activeIndoor.kind==='wind'?' · '+Math.floor(activeIndoor.progress/activeIndoor.requiredProgress*100)+'%':''));
  activityView?.update(time,dt,{player:predicted,actors,network,onPhoto:()=>{photoPending=true;}});
  if(region==='academy'||Math.hypot(predicted.position.x+80,predicted.position.z+590)<260)ensureQuidditch();quidditchView?.update(dt,time,{quidditch:network?.quidditch,player:predicted,dayMode});updateQuidditchHud(time);
  lakeView?.update(time,network?.lakeShow,dayMode==='night',stage.camera.position);
  indoorView?.update(dt,time,{indoor:predicted.indoorGames,player:predicted});castView?.update(dt,time,{player:predicted,states:castStates,parade:network?.parade,region,night:dayMode==='night'});ensureStaff(region);
  if(api.world.parkServiceCast&&time>=nextStaffProbe){nextStaffProbe=time+.5;ensureNearbyParkStaff(predicted.position);}
  forestView?.update(dt,time,{challenge:predicted.quest?.active?.challenge,player:predicted,firstPerson});academyView?.update(dt,time,{challenge:predicted.quest?.active?.challenge,player:predicted});
  cpu.end('hudAudio',segment);
 }
 segment=cpu.start();if(predicted){stagePlayer.position.copy(predicted.position);stagePlayer.visualPosition.copy(prediction.presentation());stagePlayer.grounded=predicted.grounded;stagePlayer.mode=predicted.mode;stagePlayer.ride=predicted.ride;stagePlayer.giant=predicted.giantUntil>time;}stagePlayer.active=playing;stagePlayer.parkPickups=network?.parkPickups;stagePlayer.combat=network?.combat;stage.update(dt,time,dayMode,stagePlayer,network?.rides||{},network?.parade);cpu.end('stage',segment);segment=cpu.start();effects.update(time,{camera:stage.camera,night:api?.world.parkScope?.id!=='main'||dayMode==='night'});cpu.end('effects',segment);
 if(playing&&predicted&&mainParkAim)parkAmbience.update({position:stagePlayer.visualPosition,nightBlend:stage.nightBlend,
  indoors:isInsideWardrobe(predicted.position,api.world.park?.wardrobe),underwater:predicted.mode==='dive',riding:!!predicted.ride});
 combatView?.update(time,network?.combat);
 const reticle=$('#crosshair');reticle.hidden=!(playing&&predicted&&!predicted.ride&&!reviewCamera&&(ghostInReach||!usesBodyAim()&&(firstPerson||rightAim||lookAim||aimMode==='reticle')));reticle.style.left='50%';reticle.style.top='50%';reticle.textContent=nearest?.ghostId?'◎':'+';

 segment=cpu.start();fishingPlayers.length=0;if(fishingView){for(const[id,a]of actors){const p=id===self?.id?predicted:a.target;if(p&&(id===self?.id||hasFishingPose(p,time)))fishingPlayers.push(p);}fishingView.update(dt,time,fishingPlayers);}cpu.end('fishing',segment);
 let photoSubjects=null;
 if(photoPending){
  const shotId=predicted?.paradePhoto?.photoId;
  photoSubjects=[];
  for(const [id,actor] of actors){
   if(id===self?.id||shotId&&actor.target?.paradePhoto?.photoId===shotId)photoSubjects.push(actor.avatar.group);
  }
 }
 segment=cpu.start();let focusedPhoto;
 if(playing&&!reviewCamera&&!photographCamera&&!photoPending&&!anyDialog())fireHitFeedback.applyCamera(stage.camera);
 try{focusedPhoto=stage.render(dt,photoSubjects,photographCamera?0:crowdNearCount,actors.get(self?.id)?.shadowReceiver);}finally{fireHitFeedback.restoreCamera(stage.camera);}
 cpu.end('renderSubmit',segment);cpu.end('frameCpu',frameStart);
 cpu.setCounts({players:actors.size,playerPosed:posedPlayers,npcs:npcActors.size,npcNearby:nearbyNPCs,npcPosed:posedNPCs,fishingPlayers:fishingPlayers.length,frameDeltaMs:frameDelta*1000,prediction:prediction.stats()});
 if($('#settings').open){const s=stage.stats(),session=sessionIdentity.stats(),code=session.serverInstanceId&&session.roomInstanceId?`${session.serverInstanceId.slice(0,6)}-${session.roomInstanceId.slice(0,6)}`:'旧版连接';$('#diagnostics').textContent=`${fps} FPS · 已载入 ${s.loaded.filter(x=>api?.world.regions.some(r=>r.id===x)).length}/8 区 · 绘制 ${s.calls} · 三角形 ${s.triangles.toLocaleString()} · 房间核对 ${code} · 玩家 ${session.ownId?.slice(-6)||'未连接'}`;}
 if(photoPending){photoPending=false;void downloadParadePhoto(focusedPhoto);}
 requestAnimationFrame(frame);
}
async function boot(){
 try{
  const response=await fetch('/api/world');if(!response.ok)throw new Error('场景目录不可用');api=await response.json();if(!api.world?.regions?.length)throw new Error('场景清单不完整');api.npcs||=[];
  if(api.rideDefs)api.world.rides=api.rideDefs;
  const mainParkOnly=api.world.parkScope?.id==='main';
  mainParkAim=mainParkOnly;
  const actionProfile=api.world.dayVisitorActionProfile;
  aimMode=getCastAimMode(localStorage,mainParkAim);
  $('#aim-mode').value=aimMode;
  if(mainParkOnly){
   $('#park-build').textContent='TWILIGHT PARK / 主院区试玩 · '+api.world.build;
   // Old homepage redirects and bookmarked invitations may carry the launch build.
   // Keep the room and other options, and show the release actually serving this visit.
   if(api.world.build && params.has('v') && params.get('v')!==api.world.build){
    const address=new URL(location.href);
    address.searchParams.set('v',api.world.build);
    history.replaceState(history.state,'',address);
   }
   $('#park-entry-scope').textContent='月蚀之夜 · 主院区';
   $('#map-title').textContent='主院区导览';
   $('#map-scope').textContent='入口、主街与月湖';
   $('#map-vertical-legend').hidden=true;
  }
  baseEnvironment={colliders:api.worldColliders||[],dayColliders:api.dayColliders||[],nightColliders:api.nightColliders||[],walkSurfaces:api.walkSurfaces||[],dayWalkSurfaces:api.dayWalkSurfaces||[],nightWalkSurfaces:api.nightWalkSurfaces||[],rides:api.rideDefs||api.world.rides||{},quickParkActions:api.world.parkScope?.id==='main',authoredBroom:usesAuthoredBroom(actionProfile)};
  if(mainParkOnly)stage.scene.userData.visitorCollision=characterBodies=createCharacterCollision(api.world,api.npcs);
  api.world.runtimeEnvironment=baseEnvironment;
  if(api.world.park?.arrivalSpawn){const[x,y,z]=api.world.park.arrivalSpawn;stage.camera.position.set(x,y+12,z+25);stage.camera.lookAt(0,19,18);}else{stage.camera.position.set(0,9,17);stage.camera.lookAt(0,8,-35);}
   const playerReady=loadPlayerArt({renderer:stage.renderer,dayVisitorActionProfile:api.world.dayVisitorActionProfile}).then(art=>{playerArt=art;firstHands=art.createFirstPerson(stage.camera,savedAppearance);broomView=firstHands.broomView;});
   const sceneryReady=stage.init(api.world);castView=await loadParkCastView({stage,world:api.world,npcs:api.npcs});namedArt={createActor:n=>namedFactories.get(n.characterId||n.id)?.createActor(n)||null,cloneProp:(id,kind)=>namedFactories.get(id)?.cloneProp(id,kind)||null};
  const interactionReady=Promise.all([api.world.parkMarket&&loadParkMarketView(stage.scene,api.world.parkMarket,stage).then(view=>marketView=view),api.world.mainParkWall&&loadMainParkWall(stage.scene,api.world.mainParkWall,stage),api.world.mainParkForum&&loadMainParkForum(stage.scene,api.world.mainParkForum,stage),api.world.mainParkShore&&loadMainParkShore(stage.scene,api.world.mainParkShore,stage),api.world.mainParkStreet&&loadMainParkStreet(stage.scene,api.world.mainParkStreet,stage),api.world.mainParkShopDressing&&loadMainParkShopDressing(stage.scene,api.world.mainParkShopDressing,stage),loadElementCombatView({stage,world:api.world,getCastOrigin:effects.getCastOrigin}).then(v=>{combatView=v;v?.setReducedMotion($('#reduced-motion').checked);}),loadIndoorGamesGView({stage,world:api.world,deferInitial:true}).then(v=>indoorGView=v)]).then(result=>{
   // The landscape pack arrives with the base world, after the interaction packs, so the
   // planting pass waits for it: raycasting before it lands finds no ground to plant on.
   if(api.world.parkScope?.id==='main'){
     let attempts=0;
     const plantWhenReady=()=>{
       const ready=(stage.scene.getObjectByName('authored:landscape')&&stage.scene.getObjectByName('authored:terrain-base'))||++attempts>120;
       if(!ready)return void setTimeout(plantWhenReady,250);
       stage.gateShoulders=installGateGravelShoulders(stage.scene);
       stage.gateJunction=installGateJunction(stage.scene);
       stage.groundStats=installMainParkGround(stage.scene);
       stage.plantingStats=installMainParkPlanting(stage.scene,api.world.park?.wardrobe?.bounds);
       // The paving sets arrive with different packs, so the palette swipe keeps running
       // until it stops finding anything new, rather than firing once at a lucky moment.
       let paletteTries=0, paletteSwaps=0;
       const sweepPalette=()=>{
         const result=installMainParkPalette(stage.scene);
         paletteSwaps+=result.swaps||0;
         stage.paletteStats={swaps:paletteSwaps,canon:result.canon};
         if(paletteTries++<60)setTimeout(sweepPalette,300);
       };
       sweepPalette();
       // The retired costume-atelier room belongs to the deferred indoor-games view, so
       // its props appear after this point; sweep for them until they do.
       let legacyTries=0;
       const sweepLegacy=()=>{
         const hidden=hideLegacyEntranceDressing(stage.scene);
         stage.legacyHidden=(stage.legacyHidden||0)+hidden;
         if(!hidden&&legacyTries++<40)setTimeout(sweepLegacy,250);
       };
       sweepLegacy();
     };
     plantWhenReady();
   }
   return result;
 });
   await Promise.all([playerReady,sceneryReady,interactionReady,effects.loadArt(),castView?.loadServices(entranceStaff(api.npcs,api.world.park?.arrivalSpawn))]);
 if(api.world.mainParkPaths)retunePathMaterials(stage.scene);stage.spiritsLayout=api.world.spirits;createNPCs();activityView=createVisitorActivitiesView({stage,art:namedArt,getNPC:id=>npcActors.get(id)?.avatar,getPlayerHand:id=>{const avatar=id===self?.id&&firstPerson&&!photographCamera?firstHands:actors.get(id)?.avatar;return avatar?{position:avatar.getHandPosition('right',new THREE.Vector3()),quaternion:avatar.getHandQuaternion('right',new THREE.Quaternion())}:null;}});
  indoorGView?.setMuted($('#mute').checked);
  lakeView=api.world.lakeLife?createLakeShowView(stage.scene):null;
  const prepareShows=async()=>{
   await lakeView?.prewarm(stage,stage.camera,stage.scene);
   await effects.prewarm(stage,stage.camera);
  };
  const prepareFishing=async()=>{
   fishingView=await loadFishingView({scene:stage.scene,renderer:stage.renderer,getState:()=>({myId:self?.id,time:now()})});
  };
  if(!mainParkOnly)await prepareShows();
  const character=[...npcActors.values()].find(n=>n.avatar)?.avatar.group;
  if(character)await stage.compileAsync(character,stage.camera,stage.scene);
   await stage.compileAsync(playerArt.prototype,stage.camera,stage.scene);
   await stage.compileAsync(firstHands.group,stage.camera,stage.scene);
  // Include live derived ghosts and hidden night-light pools, which are outside
  // individual glTF warmup scopes. Compilation also visits hidden scene nodes.
  if(!mainParkOnly){await prepareFishing();await stage.compileAsync(stage.scene,stage.camera);}
  $('.load-bar i').style.width='100%';$('#load-text').textContent='场景与人物已准备好';$('#enter').disabled=false;$('#entry-customize').disabled=false;$('#entry-full-customize').disabled=false;$('#enter').textContent='进入乐园';ready=true;
  if(savedAppearance.char001){
   const status=$('#entry-appearance');status.textContent='已选择全身定制造型。';status.hidden=false;
  }
  const entryName=sessionStorage.getItem('twilight.entry-name');
  if(entryName){$('#player-name').value=entryName;sessionStorage.removeItem('twilight.entry-name');}
  buildMap();
  $('#enter').onclick=async()=>{if(!ready)return;const request=++entryRequest;audio.unlock();fireworksAudio.unlock();indoorView?.unlock();indoorGView?.unlock();$('#enter').disabled=true;$('#enter').textContent='正在入园';try{const connection=await connect();if(request!==entryRequest||!sessionIdentity.isCurrent(connection)||self?.id!==connection.ownId)return;playing=true;$('#loading').hidden=true;document.body.classList.add('playing');stage.stream(new THREE.Vector3(self.position.x,self.position.y,self.position.z)).catch(console.error);$('#game').focus();}catch(error){if(request!==entryRequest||error.code==='SESSION_SUPERSEDED')return;notify(error.message,8000);$('#load-text').textContent=error.message;$('#enter').disabled=false;$('#entry-customize').disabled=!ready;$('#enter').textContent='重新连接';}};
  if(mainParkOnly)requestAnimationFrame(()=>setTimeout(()=>{
   stage.loadBackgroundDetails().catch(error=>console.warn('Background scenery preparation failed',error));
   prepareShows().catch(error=>console.warn('Show preparation failed',error));
   prepareFishing().catch(error=>console.warn('Fishing preparation failed',error));
  },0));
  if(params.has('review')){
   window.worldV1Review={cpu,cameraStats:()=>({time:cameraSampleTime,firstPerson,position:stage.camera.position.toArray(),rotation:stage.camera.quaternion.toArray(),seat:cameraSampleSeat,ride:cameraSampleRide,look:rideCamera.stats(),ignoredVehicle:rideVehicle?.name||null,collision:chaseCamera.stats(),cameraSide,followDistance,recallOpacity:recallOpacityDrawn,action:predicted?.action}),async loadAll(){await stage.stream(new THREE.Vector3(0,4,-400),true);return stage.stats();},setCamera(position,target){reviewCamera={position:new THREE.Vector3(...position),target:new THREE.Vector3(...target)};},clearCamera(){reviewCamera=null;lastCamera=false;},setDay(mode){dayMode=mode;},stats:()=>({...stage.stats(),parkCast:castView?.stats(),combat:network?.combat,quidditch:network?.quidditch,indoor:predicted?.indoorGames,indoorG:predicted?.indoorGamesG,lake:lakeView?.stats(),namedNPCs:network?.namedNPCs,activities:network?.activities,effects:effects.getStats(),combatView:combatView?.stats(),crowd:crowdStats(now()),cpu:cpu.stats(),fps,ready,playing,session:sessionIdentity.stats(),self:predicted,npcs:api.npcs.length,presentation:{position:prediction.presentation(),bodyYaw:actors.get(self?.id)?.yaw,camera:stage.camera.position.toArray(),prediction:prediction.stats(),clock:worldClock.stats()},controls:{yaw,pitch,firstPerson,pointerLocked:document.pointerLockElement===$('#game'),dragging:!!lookDrag,pointerLockFailed}}),stage,effects,send,enter:()=>$('#enter').click()};
   window.worldV1Review.characterCandidates=()=>Array.from(actors.entries(),([id,{avatar}])=>{
     const mount=avatar.group.getObjectsByProperty('type','Group').find(n=>n.userData.characterProfile);
     return {id,visible:avatar.group.visible,profile:mount?.userData.characterProfile??null};
   });
   window.worldV1Review.fireHitFeedback=fireHitFeedback.stats;
   window.worldV1Review.parkAmbience=parkAmbience.stats;
   window.worldV1Review.motionSample=()=>({sampleAt:performance.now(),position:predicted?.position?{...predicted.position}:null,velocity:predicted?.velocity?{...predicted.velocity}:null,updatedAt:predicted?.updatedAt,grounded:predicted?.grounded,blocked:predicted?.blocked,action:predicted?.action?{id:predicted.action.id,kind:predicted.action.kind,requestId:predicted.action.requestId,startAt:predicted.action.startAt,effectAt:predicted.action.effectAt,endAt:predicted.action.endAt}:null,prediction:prediction.stats(),clock:worldClock.stats(),presentation:{...prediction.presentation()},cameraCollision:chaseCamera.stats(),cameraOcclusion:cameraSoftFade.stats()});
  }
 }catch(error){console.error(error);$('#load-text').textContent='场景传输中断，请重新加载。';$('#enter').textContent='重新加载';$('#enter').disabled=false;$('#enter').onclick=()=>location.reload();notify(error.message,15000);}
}
setInterval(updateSessionTransport,movementHeartbeatMs);
requestAnimationFrame(frame);boot();
