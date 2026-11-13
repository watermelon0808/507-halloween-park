import * as THREE from 'three';
import { createWorldScene } from './scene.js';
import { createWorldEffects } from './effects.js';
import { getWorldEnvironment } from './environment.js';
import { createWorldClock, createWorldPrediction, locomotionFacing, flightTurnBank, cameraArmLength } from './motion.js';
import { createClientProfiler } from './client-performance.js';
import { createActorPoseVisibility, hasFishingPose, writeText, placeLabel } from './actor-work.js';
import { getInviteDetails } from './invite.js';
import { createSkillHud } from './skill-hud.js';
import { STATIC_CAMERA_PROXY_LAYER } from './static-batches.js';
import { createRideCamera, getBoundedRideSeat, rideRecallOpacity, isCameraObstacle } from './ride-camera.js';
import { createSkeleton, createFirstPersonHands } from '../avatar.js';
import { loadSkeletonArt } from '../skeleton-art.js';
import { loadBroomArt } from '../broom-model.js';
import { createBroomView } from '../broom-view.js';
import { loadFishingView, getFishingPose } from '../fishing-view.js';
import { createRideAudio } from '../ride-audio.js';
import { WORLD_V1_DATA } from './terrain-data.js';
import { WORLD_REGION_TASKS,NPC_INTERACTION_PADDING } from './npcs.js';
import { isActionBusy } from '../action-rules.js';
import {loadNamedNPCArt} from './named-npc-art.js';
import {createVisitorActivitiesView} from './visitor-activities-view.js';
import {createVisitorMap,renderVisitorPassport} from './visitor-map.js';
import {terrainSafeCameraEnd,cameraBodyOpacity,cameraSideAngles} from './camera-comfort.js';
import {getGroundSurface} from './terrain-rules.js';
import {createFireworksAudio} from './fireworks-audio.js';
import {getParadePose,getParadeState} from './parade-rules.js';

const elements=new Map(),$=s=>{let node=elements.get(s);if(!node){node=document.querySelector(s);if(node)elements.set(s,node);}return node;},params=new URLSearchParams(location.search);
const cpu=createClientProfiler({enabled:params.has('review')||params.has('profile')});
const quality=localStorage.getItem('world-v1-quality')||'medium';$('#quality').value=quality;
const keys=new Set(),actors=new Map(),npcActors=new Map(),seenActions=new Set(),seenShows=new Set();
const heldControlCodes=new Set(['KeyW','KeyA','KeyS','KeyD','Space','ControlLeft','ControlRight','KeyT','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
const movementControlCodes=new Set([...heldControlCodes].filter(code=>!code.startsWith('Arrow')));
let movementEdgeSeq=0,movementSignature='0:0:0:0';
const skillHud=createSkillHud($('#skills'));
const stage=createWorldScene($('#game'),{quality,onProgress:(id,loaded,total)=>{if(!ready)$('#load-text').textContent=`正在准备 ${label(id)} · ${Math.min(100,Math.round(loaded/total*100))}%`;},onError:(id,error)=>{console.error('Authored scene failed',id,error);notify('场景载入失败，请刷新重试：'+label(id),9000);}});
const effects=createWorldEffects(stage.scene,{quality,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches});
const fireworksAudio=createFireworksAudio();
const audio=createRideAudio();let lastSoundAction=null;
const firstHands=createFirstPersonHands(stage.camera),broomView=createBroomView(stage.camera);
const look=new THREE.Euler(0,0,0,'YXZ'),direction=new THREE.Vector3(),cameraTarget=new THREE.Vector3(),follow=new THREE.Vector3();
const projected=new THREE.Vector3(),tmp=new THREE.Vector3(),ray=new THREE.Raycaster();
ray.layers.enable(STATIC_CAMERA_PROXY_LAYER);
const actorDesired=new THREE.Vector3(),audioPosition=new THREE.Vector3(),stagePlayer={position:new THREE.Vector3(0,4,-60),active:false};
const frameTimer=new THREE.Timer();frameTimer.connect(document);
const poseVisibility=createActorPoseVisibility(stage.camera),inactiveFishing={active:false},fishingPlayers=[];
let posedPlayers=0,posedNPCs=0,nearbyNPCs=0,frameDelta=0;
let yaw=0,pitch=-.12,firstPerson=false,playing=false,ready=false,ws=null,network=null,self=null,predicted=null,api=null;
let dayMode='day',inputSeq=0,sendAt=0,pingAt=0,nearest=null,noticeTimer=null,hostId=null,frameAt=performance.now(),fps=0,frameCount=0,fpsAt=0;
let reviewCamera=null,lastCamera=false,previousSelfPosition=null,fireworkRacks=[],fishingView=null,rideVehicle=null,rideVehicleKey=null;
let cameraSampleTime=0,cameraSampleSeat=null,cameraSampleRide=null;
let recallCoverFrame=false,recallOpacityDrawn=0,lastArrivalAction=null;
let paradeStatusAt=0;
let namedArt=null,activityView=null,namedStates=new Map(),photoPending=false;
let noticeExpiresAt=0,visitorMap=null,cameraSide=0,passportAt=0;
const rideCamera=createRideCamera();
let lookDrag=null,suppressLookClick=false,pointerLockFailed=false,frameInput=null;
const room=(params.get('room')||'CLASS507').slice(0,32);
const worldClock=createWorldClock(Date.now()/1000,performance.now()),prediction=createWorldPrediction();
const now=()=>worldClock.now(performance.now());
let baseEnvironment={colliders:[],walkSurfaces:[],rides:{}};
const environment=()=>getWorldEnvironment(baseEnvironment,dayMode);
const send=message=>{if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(message));};
const label=id=>id==='arrival-landmarks'?'迎宾城堡与湖畔天象剧场':id==='spirits'?'百鬼巡游角色':id.startsWith('landmark-')?(api?.world?.[id]?.name||'区域地标建筑'):({common:'暮光大街',sky:'坠月天域',ocean:'沉冠海国',underground:'灰烬深城',forest:'噬影密林',academy:'黑月学院',ancient:'灯尽古都',anime:'结界之都',landscape:'水岸绿化',practicals:'园区灯具',corrections:'建筑与候乘铺装',festival:'万圣节街景布置',icons:'七域主题地标',seasonal:'昼夜主题布景',vfx:'烟花与元素','terrain-base':'山体与河床','terrain-structures':'道路、桥梁与港口','terrain-water':'连续湖河水系','ride-ferris':'月蚀摩天轮','ride-carousel':'幻夜旋转木马','ride-pirate':'幽灵海盗船','ride-coaster':'暗林过山车'})[id]||id;
function notify(message,duration=4200){$('#notice').textContent=message;$('#notice').hidden=false;noticeExpiresAt=performance.now()+duration;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#notice').hidden=true,duration);}
function endLookDrag(){if(lookDrag&&$('#game').hasPointerCapture?.(lookDrag.id))$('#game').releasePointerCapture(lookDrag.id);lookDrag=null;$('#game').classList.remove('looking');}
function synchronizeInputEdge(){if(playing&&predicted)predicted=prediction.advance(input(),now(),0,environment());}
function flushInputEdge(forceNeutral=false){if(!playing)return;const packet=input(),signature=[packet.forward,packet.strafe,packet.lift,packet.sprint?1:0].join(':');if(!forceNeutral&&signature===movementSignature)return;movementSignature=signature;movementEdgeSeq=packet.seq;packet.edgeSeq=packet.seq;packet.edgeAt=performance.now()/1000;if(forceNeutral)packet.forceNeutral=true;prediction.noteInputEdge(packet.seq,now());prediction.setInput(packet);send(packet);sendAt=performance.now();}
function stopControls(){synchronizeInputEdge();keys.clear();endLookDrag();flushInputEdge(true);}
function release(){document.exitPointerLock?.();stopControls();}
const dialogs=[...document.querySelectorAll('dialog')];
function anyDialog(){return dialogs.some(d=>d.open);}
function openDialog(id){release();if(id==='#map'&&predicted)visitorMap?.update(predicted,stage.getRegion(predicted.position),{expand:true});if(id==='#passport')renderVisitorPassport($('#passport-content'),predicted,id=>{$('#passport').close();travel(id);});if(!$(id).open)$(id).showModal();}
for(const d of dialogs){d.querySelector('.close').onclick=()=>d.close();d.addEventListener('close',()=>{keys.clear();$('#game').focus();});}
function aim(out=direction){return out.set(0,0,-1).applyEuler(look.set(pitch,yaw,0,'YXZ')).normalize();}
function canCastHere(){return dayMode==='night'||!!predicted?.arena||predicted?.quest?.active?.regionId==='anime'&&!!predicted.quest.active.challenge?.targets?.some(t=>Math.hypot(t.position.x-predicted.position.x,t.position.y-predicted.position.y,t.position.z-predicted.position.z)<26)||!!predicted&&api.npcs.some(n=>(n.role==='lesson'||predicted.quest?.active?.regionId==='anime'&&n.id==='anime-core')&&Math.hypot(predicted.position.x-n.position.x,predicted.position.y-n.position.y,predicted.position.z-n.position.z)<=n.interactionRadius);}
function action(kind,element){if(!playing||anyDialog())return;if(kind==='cast'&&!canCastHere()){notify('白天请到魔法学院的元素练习点施法；20点后全园开放。房主也可在设置切换万圣夜。',6000);return;}send({type:'action',kind,element,direction:{x:aim().x,y:direction.y,z:direction.z}});}
for(const b of document.querySelectorAll('[data-element]'))b.onclick=()=>action('cast',b.dataset.element);
for(const b of document.querySelectorAll('[data-action]'))b.onclick=()=>action(b.dataset.action);
for(const b of document.querySelectorAll('[data-host]'))b.onclick=()=>send({type:'host',action:b.dataset.host});
function toggleView(){firstPerson=!firstPerson;rideCamera.manualView(predicted?.ride);lastCamera=false;}
function endRide(){const r=predicted?.ride;if(!r||predicted.action?.kind==='ride-recall')return;release();send({type:'interact',npcId:'ride:'+r.id,choice:'ride-leave'});}
$('#passport-button').onclick=()=>openDialog('#passport');$('#day-training').onclick=()=>travel('academy');
$('#map-button').onclick=()=>openDialog('#map');$('#settings-button').onclick=()=>openDialog('#settings');$('#view-button').onclick=toggleView;$('#ride-exit').onclick=endRide;
$('#invite-button').onclick=async()=>{
 openDialog('#invite');writeText($('#invite-room'),room);$('#invite-link').value='';$('#invite-copy').disabled=true;$('#invite-qr-box').hidden=true;$('#invite-qr').removeAttribute('src');writeText($('#invite-status'),'正在读取同学加入入口……');
 let config=null;try{const response=await fetch('/assets/world-v1/preview/access.json',{cache:'no-store'});if(response.ok)config=await response.json();}catch{}
 const invite=getInviteDetails(config,location.origin,room);
 if(!invite.url){writeText($('#invite-status'),'当前暂无可分享的公网入口。请让房主先开启试玩通道；本机地址不能发给同学。');return;}
 $('#invite-link').value=invite.url;$('#invite-copy').disabled=false;writeText($('#invite-status'),'请分享这条公网链接。本机的 127.0.0.1 地址只在你自己的电脑有效。');
 if(invite.qr){$('#invite-qr').src=invite.qr;$('#invite-qr-box').hidden=false;$('#invite-qr').onerror=()=>{$('#invite-qr-box').hidden=true;};}
};
$('#invite-copy').onclick=async()=>{
 const link=$('#invite-link');if(!link.value)return;
 try{await navigator.clipboard.writeText(link.value);writeText($('#invite-status'),'邀请链接已复制，发给同学即可。');}
 catch{link.focus();link.select();link.setSelectionRange(0,link.value.length);writeText($('#invite-status'),'浏览器未允许自动复制。链接已选中，请按 Ctrl+C 复制。');}
};
$('#interact').onclick=()=>{if(nearest)send({type:'interact',npcId:nearest.id});};
$('#quality').onchange=e=>{stage.setQuality(e.target.value);localStorage.setItem('world-v1-quality',e.target.value);notify('画质已调整；特效密度在下次进入时应用。');};
$('#reduced-motion').checked=matchMedia('(prefers-reduced-motion: reduce)').matches;
$('#reduced-motion').onchange=e=>stage.setReducedMotion(e.target.checked);
$('#mute').checked=localStorage.getItem('world-v1-muted')==='true';audio.setMuted($('#mute').checked);fireworksAudio.setMuted($('#mute').checked);$('#mute').onchange=e=>{audio.setMuted(e.target.checked);fireworksAudio.setMuted(e.target.checked);localStorage.setItem('world-v1-muted',e.target.checked);};
function turnLook(dx,dy){if(rideCamera.turn(-dx*.002,-dy*.002))return;yaw=Math.atan2(Math.sin(yaw-dx*.002),Math.cos(yaw-dx*.002));pitch=THREE.MathUtils.clamp(pitch-dy*.002,-1.35,1.25);}
function updateLookHint(){const locked=document.pointerLockElement===$('#game');$('#look-button').textContent=locked?'释放鼠标':'鼠标跟随';$('#look-button').setAttribute('aria-pressed',String(locked));$('#look-status').textContent=locked?'移动鼠标看向 · Esc 释放':'拖动场景看向 · 方向键转向 · 点击场景或“鼠标跟随”可隐藏光标';}
function pointerLockFallback(){pointerLockFailed=true;updateLookHint();notify('当前浏览器未开启鼠标跟随。按住鼠标拖动场景，或使用方向键，也可以自由转向。',6500);}
async function requestLookLock(){if(!playing||anyDialog())return;$('#game').focus();if(typeof $('#game').requestPointerLock!=='function'){pointerLockFallback();return;}try{await $('#game').requestPointerLock();}catch{pointerLockFallback();}}
$('#look-button').onclick=()=>{if(document.pointerLockElement===$('#game'))release();else{pointerLockFailed=false;requestLookLock();}};
$('#game').addEventListener('click',()=>{if(suppressLookClick){suppressLookClick=false;return;}if(!pointerLockFailed)requestLookLock();});
$('#game').addEventListener('pointerdown',e=>{if(!playing||anyDialog()||document.pointerLockElement===$('#game')||![0,2].includes(e.button))return;lookDrag={id:e.pointerId,x:e.clientX,y:e.clientY,distance:0};suppressLookClick=false;$('#game').focus();$('#game').setPointerCapture?.(e.pointerId);$('#game').classList.add('looking');e.preventDefault();});
$('#game').addEventListener('pointermove',e=>{if(!lookDrag||lookDrag.id!==e.pointerId||document.pointerLockElement===$('#game'))return;if(!playing||anyDialog()){endLookDrag();return;}const dx=e.clientX-lookDrag.x,dy=e.clientY-lookDrag.y;lookDrag.distance+=Math.hypot(dx,dy);turnLook(dx,dy);lookDrag.x=e.clientX;lookDrag.y=e.clientY;e.preventDefault();});
$('#game').addEventListener('pointerup',e=>{if(lookDrag?.id!==e.pointerId)return;suppressLookClick=lookDrag.distance>4;endLookDrag();});
$('#game').addEventListener('pointercancel',endLookDrag);
$('#game').addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('mousemove',e=>{if(document.pointerLockElement===$('#game')&&playing&&!anyDialog())turnLook(e.movementX,e.movementY);});
document.addEventListener('pointerlockchange',()=>{endLookDrag();if(document.pointerLockElement!==$('#game'))stopControls();updateLookHint();});
document.addEventListener('pointerlockerror',pointerLockFallback);
addEventListener('blur',stopControls);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopControls();});
updateLookHint();
addEventListener('keydown',e=>{
 if(!playing||e.target.matches('input,select,textarea'))return;
 if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
 if(e.repeat){if(heldControlCodes.has(e.code)&&!anyDialog()&&document.hasFocus()&&!document.hidden&&!keys.has(e.code)){synchronizeInputEdge();keys.add(e.code);if(movementControlCodes.has(e.code))flushInputEdge();}return;}
 if(e.code==='KeyM'){if($('#map').open)$('#map').close();else openDialog('#map');return;}
 if(e.code==='Escape'){release();return;}if(anyDialog())return;
 if(movementControlCodes.has(e.code)&&!keys.has(e.code))synchronizeInputEdge();
 const fresh=!keys.has(e.code);keys.add(e.code);if(fresh&&movementControlCodes.has(e.code))flushInputEdge();
 if(e.code==='KeyV')toggleView();
 else if(e.code==='KeyQ'&&predicted?.ride)endRide();
 else if(e.code==='KeyE'&&nearest)send({type:'interact',npcId:nearest.id});
 else if(e.code==='KeyF')action('broom');else if(e.code==='KeyG')action('giant');else if(e.code==='KeyR')action('dive');
 else if(e.code==='Space'&&predicted?.mode==='walk')action('jump');
 else if(e.code==='KeyZ')action('cast','fire');else if(e.code==='KeyX')action('cast','water');else if(e.code==='KeyC')action('cast','lightning');
 else if(e.code==='Digit1')action('cast','ice');else if(e.code==='Digit2')action('cast','shadow');
 else if(e.code==='KeyN'&&self?.id===hostId)send({type:'host',action:dayMode==='night'?'day':'night'});
 else if(e.code==='KeyH'&&self?.id===hostId)send({type:'host',action:'fireworks'});
});
addEventListener('keyup',e=>{const held=keys.has(e.code);if(held&&movementControlCodes.has(e.code))synchronizeInputEdge();keys.delete(e.code);if(held&&movementControlCodes.has(e.code))flushInputEdge();});addEventListener('resize',stage.resize);

function connect(){
 return new Promise((resolve,reject)=>{
  ws=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}/ws`);
  let welcomed=false,joinSentAt=0;
  ws.onopen=()=>{joinSentAt=performance.now();send({type:'join',room,name:$('#player-name').value.trim()||'游园同学'});};
  ws.onmessage=event=>{let m;try{m=JSON.parse(event.data);}catch{return;}
   if(m.type==='notice'){notify(m.message);return;}
   if(m.type==='dialogue'){showDialogue(m);return;}
   if(m.type==='impact'){effects.impact(m);return;}
   if(m.type==='pong'){worldClock.sample(m.time,m.echo,performance.now());return;}
   if(m.type==='welcome'||m.type==='state'){
    const t=m.time??m.serverTime;if(m.type==='state'&&Number.isFinite(t)&&network&&t<network.time)return;
    if(!welcomed&&Number.isFinite(t))worldClock.sample(t,joinSentAt,performance.now());
    network=m;namedStates=new Map((m.namedNPCs||[]).map(n=>[n.id,n]));hostId=m.hostId;dayMode=m.dayMode||dayMode;
    if(m.id&&!self)self={id:m.id};
    const players=Array.isArray(m.players)?m.players:Object.values(m.players||{});
    const p=players.find(p=>p.id===self?.id);
    if(p){const start=cpu.start();if(self?.travelEpoch!==undefined&&p.travelEpoch!==self.travelEpoch){notify('已抵达。走近工作人员按 E 互动，或打开地图继续游园。',2600);}if(p.action?.kind==='zone-transit'&&p.action.applied&&p.action.id!==lastArrivalAction){lastArrivalAction=p.action.id;if(Number.isFinite(p.action.targetYaw)){yaw=p.action.targetYaw;pitch=.08;lastCamera=false;}}self=p;predicted=prediction.receive(p,environment());cpu.end('replay',start);}
    for(const player of players)updateNetworkActor(player);
    const active=new Set(players.map(p=>p.id));for(const [id,a]of actors)if(!active.has(id)){a.avatar.dispose();a.label?.remove();actors.delete(id);effects.cancelActor(id);}
    const shows=Array.isArray(m.fireworks)?m.fireworks:m.fireworks?[m.fireworks]:[];
    for(const show of shows)if(!seenShows.has(show.id)){seenShows.add(show.id);effects.fireworks(show);fireworksAudio.setShow(show,effects.getFireworkCues());for(const rack of fireworkRacks)rack.removeFromParent();fireworkRacks=effects.getLaunchSites().map(p=>effects.placeLauncher(p)).filter(Boolean);}
    $('#host-controls').hidden=self?.id!==hostId;
    $('#connection').textContent=`${room} · ${players.length} / 20 人${self?.id===hostId?' · 房主':''}`;
    if(m.type==='welcome'&&!welcomed){welcomed=true;if(api.world.park?.arrivalSpawn){yaw=p?.yaw??0;pitch=.12;}const joinedSocket=ws;for(const delay of[0,250,750])setTimeout(()=>{if(ws===joinedSocket&&ws.readyState===WebSocket.OPEN)send({type:'ping',echo:performance.now()});},delay);resolve(m);}
   }
  };
  ws.onerror=()=>{if(!welcomed)reject(new Error('无法连接试玩服务器'));};
  ws.onclose=()=>{keys.clear();$('#connection').textContent='连接已断开';if(playing)notify('连接已断开，请刷新重新入园。',15000);else if(!welcomed)reject(new Error('入园连接已关闭'));};
 });
}
function updateNetworkActor(player){
 let a=actors.get(player.id);if(!a){const avatar=createSkeleton({accent:player.accent||0xd8a06e});avatar.group.userData.playerId=player.id;stage.scene.add(avatar.group);let label=null;if(player.id!==self?.id){label=document.createElement('div');label.className='npc-label player-label';label.textContent=player.name;label.style.color='#bdd9ed';label.style.borderColor='#7096b3';label.hidden=true;$('#npc-labels').append(label);}a={avatar,label,target:player,display:new THREE.Vector3(player.position.x,player.position.y,player.position.z),yaw:player.yaw||0};actors.set(player.id,a);}else if(a.target?.travelEpoch!==player.travelEpoch)a.yaw=player.yaw||0;a.target=player;
 const action=player.action,element=action?.element||action?.kind?.replace('element-','');
 if(a.castId&&action?.id!==a.castId){effects.cancelActor(player.id,a.castId);a.castId=null;}
 if(action?.kind==='fishing-reel'&&action.success&&!seenActions.has(action.id)){seenActions.add(action.id);fishingView?.handle({type:'catch',id:player.id,startAt:action.effectAt,endAt:action.recoverAt,fish:{id:'silver'}});}
 if(action?.kind?.startsWith('element-')&&!seenActions.has(action.id)&&action.endAt>now()){
  seenActions.add(action.id);a.castId=action.id;effects.cast({...action,id:action.id,actorId:player.id,element,position:player.position,direction:aimFor(player),getOrigin:out=>{
   // The socket getter updates only its ancestor chain; updating the entire
   // authored character here would repeat hundreds of transforms per effect.
   if(player.id===self?.id&&firstPerson)return firstHands.getHandPosition('right',out)||out.copy(stage.camera.position);
   return a.avatar.getHandPosition('right',out)||out.copy(a.avatar.group.position);
  },getDirection:out=>player.id===self?.id?aim(out):aimFor(a.target,out)});
 }
}
function aimFor(p,out={}){const y=p.yaw||0,pi=p.pitch||0;out.x=-Math.sin(y)*Math.cos(pi);out.y=Math.sin(pi);out.z=-Math.cos(y)*Math.cos(pi);return out;}
function fishingPose(p,time){return hasFishingPose(p,time)?getFishingPose(p,time):inactiveFishing;}
function poseAction(a){if(!a)return null;return a.kind==='element-ice'?{...a,kind:'element-water'}:a.kind==='element-shadow'?{...a,kind:'element-lightning'}:{...a};}
function playerPose(p,time){const a=poseAction(p.action);return a?.kind==='ride-recall'||a?.kind==='ride-board'&&time<a.startAt||a?.kind==='ride-leave'&&time>=a.endAt?null:a;}
function isSeated(p,time){return !!p.ride&&(['seated','running'].includes(p.ride.phase)||p.ride.phase==='boarding'&&time>=p.ride.sitAt);}
function showDialogue(message){
 audio.feedback('talk');
 const npc=api.npcs.find(n=>n.id===message.npcId)||{};
 $('#npc-name').textContent=message.name||npc.name||'园区工作人员';const role=message.role||npc.role||'';$('#npc-role').textContent=({'park-guide':'入园服务','wardrobe-host':'换装服务','landmark-host':'地标向导','region-host':'区域项目',guide:'游园导览',lesson:'元素教学','ride-ticket':'设施售票',fishing:'湖畔垂钓',arena:'试炼裁判',delivery:'水街委托',mechanism:'机关互动'})[role]||'园区服务';
 $('#npc-line').textContent=message.line||message.message||'';$('#npc-choices').replaceChildren();
 const choices=message.choices||[],transport=c=>c.id==='travel-menu'||c.id==='return'||c.id.startsWith('travel:');
 for(const c of choices.filter(c=>!transport(c))){const b=document.createElement('button');b.textContent=c.label||c.text||c.id;b.onclick=()=>{send({type:'interact',npcId:message.npcId,choice:c.id});$('#dialogue').close();};$('#npc-choices').append(b);}
 if(choices.some(transport)){const b=document.createElement('button');b.textContent='打开游园地图';b.onclick=()=>{$('#dialogue').close();openDialog('#map');};$('#npc-choices').append(b);}openDialog('#dialogue');
}
function createNPCs(){for(const n of api.npcs){let avatar=null;if(n.visibleNPC!==false){avatar=n.role==='named-character'?namedArt.createActor(n):createSkeleton({npc:true,accent:n.accent||0xbb945e});avatar.group.position.set(n.position.x,n.position.y,n.position.z);avatar.group.rotation.y=n.yaw??Math.PI;avatar.group.visible=false;stage.scene.add(avatar.group);}const el=document.createElement('div');el.className='npc-label';el.textContent=n.name;el.hidden=true;$('#npc-labels').append(el);npcActors.set(n.id,{...n,avatar,el});}}
function buildMap(){visitorMap=createVisitorMap({svg:$('#world-map'),list:$('#destinations'),status:$('#map-location'),api,onTravel:travel});}
async function travel(id){$('#map').close();notify('正在准备目的地……');try{const park=api.world.park?.destinations?.find(d=>d.id===id);if(park){await Promise.all([stage.load(park.assetId),...(park.regionId&&park.regionId!=='common'?[stage.load(park.regionId)]:[])]);}else if(id==='photo'){if(!api.world.photoProps?.models?.length)throw new Error('合照区尚未就绪');await Promise.all(api.world.photoProps.models.map(m=>stage.load(m.id)));}else await stage.load(id.startsWith('ride:')?'ride-'+id.slice(5):id);send({type:'travel',destination:id==='common'?'entry':id});lastCamera=false;}catch{notify('目的地载入失败，暂时无法传送。');}}
function input(){const blocked=anyDialog()||!playing;return{type:'input',seq:++inputSeq,edgeSeq:movementEdgeSeq,forward:blocked?0:Number(keys.has('KeyW'))-Number(keys.has('KeyS')),strafe:blocked?0:Number(keys.has('KeyD'))-Number(keys.has('KeyA')),lift:blocked?0:Number(keys.has('Space'))-Number(keys.has('ControlLeft')||keys.has('ControlRight')||keys.has('KeyT')),yaw,pitch,sprint:!blocked&&(keys.has('ShiftLeft')||keys.has('ShiftRight'))};}
function getSeat(p,time){if(!p.ride||['boarding','exiting'].includes(p.ride.phase))return null;const id=typeof p.ride==='string'?p.ride:p.ride.id||p.ride.rideId;const def=api.rideDefs?.[id]||api.world.rides?.[id];const state=network?.rides?.[id];return def&&getBoundedRideSeat(def,p.ride.seatIndex??p.ride.seat??0,time-(p.ride.startAt??state?.startAt??time));}
function updateRideView(dt,time){
 const p=predicted,seat=getSeat(p,time),change=rideCamera.update(p.ride,seat,dt);
 // The first rendered frame after the authoritative relocation stays fully
 // covered, even when that frame straddles recoverAt by a few milliseconds.
 recallCoverFrame=!!cameraSampleRide&&!p.ride&&p.action?.kind==='ride-recall';
 if(change.left){stage.camera.getWorldDirection(tmp);yaw=Math.atan2(-tmp.x,-tmp.z);pitch=THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(tmp.y,-1,1)),-1.35,1.25);lastCamera=false;}
 if(change.autoFirstPerson&&p.action?.kind!=='ride-recall'){firstPerson=true;lastCamera=false;}
 const key=seat&&p.ride.id==='coaster'?`${p.ride.id}:${p.ride.seatIndex}`:null;
 if(key!==rideVehicleKey){rideVehicleKey=key;rideVehicle=null;if(key){let n=stage.ridePacks.get('coaster')?.gltf.scene.getObjectByName('seat-coaster-'+String(p.ride.seatIndex).padStart(2,'0'));for(;n;n=n.parent)if(n.name.startsWith('train-coaster-')){rideVehicle=n;break;}}}
}
function updateActors(dt,time){
 posedPlayers=0;
 for(const [id,a]of actors){const p=id===self?.id?predicted:a.target;if(!p)continue;const local=id===self?.id;
  const seat=getSeat(p,time),shown=seat?.position||(local?prediction.presentation():p.position),desired=actorDesired.set(shown.x,shown.y,shown.z),displacement=a.display.distanceTo(desired);a.display.lerp(desired,seat||local?1:1-Math.exp(-dt*14));a.avatar.group.position.copy(a.display);
  let flightBank=0;if(seat){a.yaw=seat.yaw;a.avatar.group.quaternion.fromArray(seat.rotation);}else{const targetYaw=locomotionFacing(p,local?yaw:p.yaw||0,a.yaw,local?frameInput:null);const diff=THREE.MathUtils.euclideanModulo(targetYaw-a.yaw+Math.PI,Math.PI*2)-Math.PI,turn=diff*(1-Math.exp(-dt*14));a.yaw+=turn;if(p.mode==='fly')flightBank=flightTurnBank(turn,dt);a.avatar.group.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,a.yaw);}
  const giant=p.giantUntil>time?3:1;const s=THREE.MathUtils.lerp(a.avatar.group.scale.x,giant,1-Math.exp(-dt*4));a.avatar.group.scale.setScalar(s);a.avatar.group.visible=!local||!firstPerson;
  const moving=Math.hypot(p.velocity?.x||0,p.velocity?.z||0)>.1||p.ride&&['boarding','exiting'].includes(p.ride.phase)&&displacement>.0005||local&&(keys.has('KeyW')||keys.has('KeyA')||keys.has('KeyS')||keys.has('KeyD'));
  const fishing=fishingPose(p,time);if(fishing.active)a.avatar.group.rotation.y=fishing.facing;if(p.action?.kind?.startsWith('npc-')&&Number.isFinite(p.action.faceYaw)){a.yaw=p.action.faceYaw;a.avatar.group.rotation.y=a.yaw;}
  const posed=playerPose(p,time);if(posed?.kind?.startsWith('element-'))posed.aimPitch=local?pitch:p.pitch;if(posed?.kind?.startsWith('npc-')){const npc=npcActors.get(posed.npcId)?.avatar,point=(posed.kind==='npc-receive'?npc?.getHandPosition?.(new THREE.Vector3()):npc?.getMouthPosition?.(new THREE.Vector3()));if(point)posed.npcContactPoint=a.avatar.group.worldToLocal(point).toArray();}if(posed?.kind==='contact'&&posed.target)posed.contactPoint=a.avatar.group.worldToLocal(new THREE.Vector3(posed.target.x,posed.target.y,posed.target.z)).toArray();
  const running=moving&&(local?!!frameInput?.sprint:Math.hypot(p.velocity?.x||0,p.velocity?.z||0)>(api.limits.walkSpeed+.5));
  a.avatar.update(dt,{time,moving,running,seated:isSeated(p,time),broom:p.mode==='fly',flightMoving:moving,flightBank,action:posed,mode:p.mode,handTargets:fishing.active?fishing.handTargets:p.npcHeldProp?{right:new THREE.Vector3(.22,1.05,-.3)}:null,handGrip:fishing.active?1:p.npcHeldProp?.8:null,gripAxis:fishing.active?fishing.direction:null});
  posedPlayers++;
 }
}
let followDistance=NaN;
function updateCamera(dt,time){
 if(reviewCamera){stage.camera.position.copy(reviewCamera.position);stage.camera.lookAt(reviewCamera.target);return;}
 if(!predicted)return;const p=predicted,scale=actors.get(p.id)?.avatar.group.scale.x||1,seat=getSeat(p,time);
 cameraSampleTime=time;cameraSampleSeat=seat;cameraSampleRide=p.ride;
 const shown=prediction.presentation()||p.position;cameraTarget.set(shown.x,shown.y+1.65*scale,shown.z);
 if(seat?.eye){cameraTarget.copy(seat.eye);}const dir=seat?rideCamera.chaseDirection(direction):aim();
 if(firstPerson){for(const e of actors.get(p.id)?.cameraMaterials||[]){e.m.opacity=e.opacity;e.m.transparent=e.transparent;e.m.depthWrite=e.depthWrite;}stage.camera.position.copy(cameraTarget);if(seat)rideCamera.orientation(seat,$('#reduced-motion').checked,stage.camera.quaternion);else stage.camera.quaternion.setFromEuler(look.set(pitch,yaw,0,'YXZ'));}
 else{
  const distance=seat&&p.ride.id==='coaster'?12:p.mode==='fly'?6.5:5.5*scale;follow.copy(cameraTarget).addScaledVector(dir,-distance);follow.y+=.55*scale;
  const layer=getGroundSurface(p.position)?.layer||'ground',floor=q=>getGroundSurface({...q,y:p.position.y+6*scale},{layer,maxStep:0})?.height;
  const base=follow.clone().sub(cameraTarget),angles=seat?[0]:cameraSideAngles(cameraSide);let best=null;
  for(const angle of angles){const offset=base.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP,angle),end=terrainSafeCameraEnd(cameraTarget,cameraTarget.clone().add(offset),{sampleFloor:floor,maxLift:5*scale});follow.set(end.x,end.y,end.z);ray.set(cameraTarget,tmp.copy(follow).sub(cameraTarget).normalize());ray.far=cameraTarget.distanceTo(follow);
   const hit=ray.intersectObjects(stage.getCameraOccluders?.()||stage.occluders,false).find(h=>h.distance>.05&&isCameraObstacle(h.object,rideVehicle));const allowed=hit?Math.max(.35,hit.distance-.25):ray.far;
   if(!best||allowed>best.allowed+.1)best={allowed,angle,direction:ray.ray.direction.clone()};if(allowed>=Math.min(ray.far-.1,2.6*scale))break;
  }
  cameraSide=best.angle;followDistance=cameraArmLength(followDistance,best.allowed,dt,!lastCamera);stage.camera.position.copy(cameraTarget).addScaledVector(best.direction,followDistance);stage.camera.lookAt(cameraTarget);lastCamera=true;
  const actor=actors.get(p.id);if(actor){if(!actor.cameraMaterials){actor.cameraMaterials=[];actor.avatar.group.traverse(n=>{if(!n.isMesh)return;const copy=m=>{const c=m.clone();actor.cameraMaterials.push({m:c,transparent:m.transparent,opacity:m.opacity,depthWrite:m.depthWrite});return c;};n.material=Array.isArray(n.material)?n.material.map(copy):copy(n.material);});}const opacity=seat?1:cameraBodyOpacity(followDistance,scale);for(const entry of actor.cameraMaterials){entry.m.opacity=entry.opacity*opacity;entry.m.transparent=entry.transparent||opacity<.999;entry.m.depthWrite=opacity<.999?false:entry.depthWrite;}}

 }
 broomView.update(firstPerson&&(p.mode==='fly'||p.action?.kind?.startsWith('broom-')&&isActionBusy(p.action,time)),time,0,!!p.velocity,poseAction(p.action));
 const fishing=fishingPose(p,time);let targets=p.mode==='fly'?broomView.getHandTargets():null;
 if(fishing.active){targets={};for(const side of ['left','right']){const point=fishing.handTargets[side].clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP,fishing.facing).add(fishing.origin);targets[side]=stage.camera.worldToLocal(point);}}
 const posed=playerPose(p,time);if(posed?.kind?.startsWith('element-'))posed.aimPitch=0;if(p.npcHeldProp)targets={right:new THREE.Vector3(.2,-.27,-.7)};if(posed?.kind?.startsWith('npc-')){const npc=npcActors.get(posed.npcId)?.avatar,point=posed.kind==='npc-receive'?npc?.getHandPosition?.(new THREE.Vector3()):npc?.getMouthPosition?.(new THREE.Vector3());if(point)targets={right:stage.camera.worldToLocal(point)};}
 firstHands.update(dt,{active:firstPerson,seated:isSeated(p,time),action:posed,time,broom:p.mode==='fly',handTargets:targets,handWeight:posed?.kind?.startsWith('npc-')?THREE.MathUtils.smoothstep(time,posed.startAt,posed.effectAt):1,handGrip:fishing.active?1:p.npcHeldProp?.8:null,gripAxis:fishing.active?fishing.direction:broomView.getGripAxis(),mode:p.mode});
}
function updateNPCs(dt,time){
 poseVisibility.update();posedNPCs=0;nearbyNPCs=0;
 for(const a of actors.values())if(a.label){projected.copy(a.avatar.group.position);if(!playing||projected.distanceToSquared(stage.camera.position)>3600){placeLabel(a.label,false);continue;}projected.y+=a.avatar.group.scale.y*2.2;projected.project(stage.camera);const visible=projected.z<=1&&projected.z>=-1&&Math.abs(projected.x)<=1&&Math.abs(projected.y)<=1;placeLabel(a.label,visible,(projected.x*.5+.5)*innerWidth,(-projected.y*.5+.5)*innerHeight);}
 nearest=null;let distance=Infinity;
 for(const n of npcActors.values()){
  const state=namedStates.get(n.id);if(n.role==='named-character'){if(!state){n.avatar.group.visible=false;placeLabel(n.el,false);continue;}const previous=n.display||new THREE.Vector3(state.position.x,state.position.y,state.position.z),far=previous.distanceTo(new THREE.Vector3(state.position.x,state.position.y,state.position.z))>10;previous.lerp(new THREE.Vector3(state.position.x,state.position.y,state.position.z),far?1:1-Math.exp(-dt*14));n.display=previous;const diff=Math.atan2(Math.sin(state.yaw-(n.displayYaw??state.yaw)),Math.cos(state.yaw-(n.displayYaw??state.yaw)));n.displayYaw=(n.displayYaw??state.yaw)+diff*(1-Math.exp(-dt*12));n.renderState={...state,position:{x:previous.x,y:previous.y,z:previous.z},yaw:n.displayYaw};n.avatar.update(dt,{time,state:n.renderState});n.el.textContent=state.line&&time-state.lineAt<7?n.name+'：'+state.line:n.name;}
  const p=n.avatar?.group.position||n.position,q=predicted?.position,dx=q?p.x-q.x:Infinity,dy=q?p.y-q.y:0,dz=q?p.z-q.z:0,d2=dx*dx+dy*dy+dz*dz;
  if(n.avatar)n.avatar.group.visible=d2<10000&&(!state||state.opacity>.001);if(d2>=10000){placeLabel(n.el,false);continue;}nearbyNPCs++;
  const radius=(n.interactionRadius||4.5)+NPC_INTERACTION_PADDING,near=d2<=radius*radius;
  if(n.avatar&&n.role!=='named-character'&&poseVisibility.needsPose(p)){n.avatar.update(Math.max(dt,time-(n.poseAt??time-dt)),{time,wave:d2<81&&!near,conversing:near});n.poseAt=time;posedNPCs++;}
  if(near&&(!state||state.opacity>.5)&&!(n.id==='hagrid-creature'&&!predicted.npcHeldProp&&namedStates.get('hagrid')&&Math.hypot(predicted.position.x-namedStates.get('hagrid').position.x,predicted.position.y-namedStates.get('hagrid').position.y,predicted.position.z-namedStates.get('hagrid').position.z)<3.5)&&d2<distance){nearest=n;distance=d2;}
  if(d2<(n.avatar?900:144)&&playing){projected.set(p.x,p.y+(n.avatar?(n.height||2.1)+.35:1.2),p.z).project(stage.camera);const visible=projected.z<=1&&projected.z>=-1&&Math.abs(projected.x)<=1&&Math.abs(projected.y)<=1;placeLabel(n.el,visible,(projected.x*.5+.5)*innerWidth,(-projected.y*.5+.5)*innerHeight);}else placeLabel(n.el,false);
 }
 const dynamic=[];const parade=dayMode==='night'&&activityView?.paradeInteraction(network?.parade,time,predicted.position);if(parade)dynamic.push(parade);const photo=network?.activities?.parade?.photo;if(photo&&['available','countdown','complete'].includes(photo.phase))dynamic.push({id:'parade-photo',name:'巡游合照',position:photo.position,interactionRadius:photo.radius,prompt:photo.phase==='countdown'?'加入合照 · '+Math.max(0,Math.ceil(photo.countdownEndAt-time))+' 秒':'参加巡游终点合照'});
 for(const n of dynamic){const d=Math.hypot(predicted.position.x-n.position.x,predicted.position.y-n.position.y,predicted.position.z-n.position.z);if(d<=n.interactionRadius&&d*d<distance){nearest=n;distance=d*d;}}
 const hidden=!nearest||anyDialog();if($('#interact').hidden!==hidden)$('#interact').hidden=hidden;if(nearest)writeText($('#interact span'),nearest.prompt||namedStates.get(nearest.id)?.prompt||(nearest.role==='park-activity'?'敲响'+nearest.name+'（需要两位同学）':'与'+nearest.name+'交谈'));
}
function frame(t){
 if(!$('#notice').hidden&&t>=noticeExpiresAt)$('#notice').hidden=true;
 const frameStart=cpu.start();cpu.record('frameInterval',Math.max(0,t-frameAt));let segment=frameStart;
 frameTimer.update(t);const dt=Math.max(0,frameTimer.getDelta());frameDelta=dt;frameAt=t;const time=now();frameCount++;if(t-fpsAt>1000){fps=Math.round(frameCount*1000/(t-fpsAt));fpsAt=t;frameCount=0;}
 if(playing&&predicted){if(!anyDialog())turnLook((Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft')))*750*dt,(Number(keys.has('ArrowDown'))-Number(keys.has('ArrowUp')))*550*dt);const i=input();if(t-sendAt>50){send(i);sendAt=t;}if(t-pingAt>5000){send({type:'ping',echo:t});pingAt=t;}
  frameInput=i;predicted=prediction.advance(i,time,dt,environment());
  skillHud.update({player:predicted,time,dayMode,canCastByDay:canCastHere()});
  cpu.end('prediction',segment);segment=cpu.start();stage.sampleRides(time,network?.rides||{});updateRideView(dt,time);cpu.end('rides',segment);segment=cpu.start();updateActors(dt,time);cpu.end('actors',segment);segment=cpu.start();updateCamera(dt,time);cpu.end('camera',segment);segment=cpu.start();updateNPCs(dt,time);cpu.end('npcs',segment);segment=cpu.start();
  const region=stage.getRegion(predicted.position);writeText($('#region'),api.world.park&&region==='common'&&predicted.position.z>0?'入园广场':label(region));writeText($('#time-label'),dayMode==='night'?'万圣夜 · 奇幻夜游':'白昼 · 自由游园');
  if(time>=paradeStatusAt){paradeStatusAt=time+.25;const event=dayMode==='night'&&getParadeState(network?.parade,time),node=$('#parade-status');node.hidden=!event||event.phase==='finished';if(!node.hidden){const text=event.phase==='announcement'?`百鬼夜行 · ${Math.ceil(event.secondsUntilStart)} 秒后开场`:`百鬼夜行 · ${event.phase==='finale'?'谢幕':'主街巡游中'}`;writeText(node,text);}}
  const quest=predicted.quest,q=quest?.active,task=q&&WORLD_REGION_TASKS[q.regionId];writeText($('#objective-text'),task?`${task.name} ${q.stage}/${q.total} · ${q.stage===q.total?'返回向导交回记录':q.challenge?.notice||task.brief}`:api.world.park&&region==='common'&&predicted.position.z>0?'左侧换装室，前方双塔城门 · 走近迎宾员按 E 交谈':'靠近工作人员，按 E 交谈与参加项目');
  const r=predicted.ride,remaining=r?Math.max(0,Math.ceil((r.startAt||time)+(api.rideDefs?.[r.id]?.duration||0)-time)):0;writeText($('#ride-state'),r?(r.phase==='boarding'?'正在沿入口登乘':r.phase==='exiting'?'起身与离场':r.phase==='seated'?`等待发车 · ${Math.max(0,Math.ceil(r.startAt-time))} 秒`:`运行中 · 剩余 ${remaining} 秒 · V 切换视角`):predicted.mode==='fly'?'扫帚飞行 · Shift 加速 · Space 上升 / Ctrl 下降':predicted.mode==='dive'?'水下探索 · Shift 加速 · Space 上游 / Ctrl 下潜':'');
  $('#ride-exit').hidden=!r;$('#ride-exit').disabled=predicted.action?.kind==='ride-recall';recallOpacityDrawn=recallCoverFrame?1:rideRecallOpacity(predicted.action,time);$('#ride-recall-screen').style.opacity=recallOpacityDrawn;
  const shown=prediction.presentation(),currentPosition=audioPosition.set(shown.x,shown.y,shown.z),speed=previousSelfPosition?currentPosition.distanceTo(previousSelfPosition)/Math.max(.001,dt):0,dy=previousSelfPosition?currentPosition.y-previousSelfPosition.y:0;if(!previousSelfPosition)previousSelfPosition=new THREE.Vector3();previousSelfPosition.copy(currentPosition);
  audio.update({rideId:r?.id||null,phase:r?.phase==='exiting'?'finished':r?.phase||'idle',speed:Math.min(1,speed/32),stage:dy>0&&speed<8?'lift':''});
  const a=predicted.action;if(a?.element&&time>=a.effectAt&&time<a.endAt&&lastSoundAction!==a.id){lastSoundAction=a.id;audio.feedback(a.element==='ice'?'water':a.element==='shadow'?'damage':a.element);}
  if($('#map').open)visitorMap?.update(predicted,region);if($('#passport').open&&time>passportAt){passportAt=time+.5;renderVisitorPassport($('#passport-content'),predicted,id=>{$('#passport').close();travel(id);});}$('#day-training').hidden=dayMode!=='day'||canCastHere();fireworksAudio.update(time,stage.camera);
  const visit=predicted.paradeVisit,duet=network?.activities?.duet,photo=network?.activities?.parade?.photo;if(visit?.active)writeText($('#activity-status'),'巡游同行 '+Math.floor(visit.followSeconds||0)+'/20 秒 · '+(visit.routeStages||0)+'/2 路段'+(visit.paused?' · 请跟上队伍':''));else if(photo?.phase==='countdown')writeText($('#activity-status'),'合照倒计时 '+Math.max(0,Math.ceil(photo.countdownEndAt-time))+' 秒 · '+photo.participantCount+' 人');else if(duet&&Math.hypot(predicted.position.x+50,predicted.position.z+188.1)<18)writeText($('#activity-status'),duet.prompt+' · '+duet.round+'/3');else writeText($('#activity-status'),'');
  activityView?.update(time,dt,{player:predicted,actors,network,onPhoto:()=>{photoPending=true;}});
  cpu.end('hudAudio',segment);
 }
 segment=cpu.start();if(predicted)stagePlayer.position.copy(predicted.position);stagePlayer.active=playing;stage.update(dt,time,dayMode,stagePlayer,network?.rides||{},network?.parade);cpu.end('stage',segment);segment=cpu.start();effects.update(time,{camera:stage.camera});cpu.end('effects',segment);
 segment=cpu.start();fishingPlayers.length=0;if(fishingView){for(const[id,a]of actors){const p=id===self?.id?predicted:a.target;if(p&&(id===self?.id||hasFishingPose(p,time)))fishingPlayers.push(p);}fishingView.update(dt,time,fishingPlayers);}cpu.end('fishing',segment);
 segment=cpu.start();stage.render(dt);cpu.end('renderSubmit',segment);cpu.end('frameCpu',frameStart);
 cpu.setCounts({players:actors.size,playerPosed:posedPlayers,npcs:npcActors.size,npcNearby:nearbyNPCs,npcPosed:posedNPCs,fishingPlayers:fishingPlayers.length,frameDeltaMs:frameDelta*1000,prediction:prediction.stats()});
 if($('#settings').open){const s=stage.stats();$('#diagnostics').textContent=`${fps} FPS · 已载入 ${s.loaded.filter(x=>api?.world.regions.some(r=>r.id===x)).length}/8 区 · 绘制 ${s.calls} · 三角形 ${s.triangles.toLocaleString()}`;}
 if(photoPending){photoPending=false;try{const link=document.createElement('a');link.download='暮光乐园-巡游合照.png';link.href=stage.renderer.domElement.toDataURL('image/png');link.click();notify('合照已保存到浏览器下载。');}catch{notify('同框纪念已收入护照，可使用系统截图保存画面。');}}
 requestAnimationFrame(frame);
}
async function boot(){
 try{
  const response=await fetch('/api/world');if(!response.ok)throw new Error('场景目录不可用');api=await response.json();if(!api.world?.regions?.length)throw new Error('场景清单不完整');api.npcs||=[];
  if(api.rideDefs)api.world.rides=api.rideDefs;
  baseEnvironment={colliders:api.worldColliders||[],dayColliders:api.dayColliders||[],nightColliders:api.nightColliders||[],walkSurfaces:api.walkSurfaces||[],dayWalkSurfaces:api.dayWalkSurfaces||[],nightWalkSurfaces:api.nightWalkSurfaces||[],rides:api.rideDefs||api.world.rides||{}};
  if(api.world.park?.arrivalSpawn){const[x,y,z]=api.world.park.arrivalSpawn;stage.camera.position.set(x,y+12,z+25);stage.camera.lookAt(0,19,18);}else{stage.camera.position.set(0,9,17);stage.camera.lookAt(0,8,-35);}
  await Promise.all([stage.init(api.world),loadSkeletonArt({renderer:stage.renderer}),loadBroomArt({renderer:stage.renderer}),effects.loadArt()]);
  namedArt=await loadNamedNPCArt({stage,world:api.world});stage.spiritsLayout=api.world.spirits;createNPCs();activityView=createVisitorActivitiesView({stage,art:namedArt,getNPC:id=>npcActors.get(id)?.avatar,getPlayerHand:id=>{const avatar=id===self?.id&&firstPerson?firstHands:actors.get(id)?.avatar;return avatar?{position:avatar.getHandPosition('right',new THREE.Vector3()),quaternion:avatar.getHandQuaternion('right',new THREE.Quaternion())}:null;}});
  await effects.prewarm(stage.renderer,stage.camera);
  const character=[...npcActors.values()].find(n=>n.avatar)?.avatar.group;
  if(character)await stage.renderer.compileAsync(character,stage.camera,stage.scene);
  await stage.renderer.compileAsync(firstHands.group,stage.camera,stage.scene);
  fishingView=await loadFishingView({scene:stage.scene,renderer:stage.renderer,getState:()=>({myId:self?.id,time:now()})});
  $('.load-bar i').style.width='100%';$('#load-text').textContent='场景与人物已准备好';$('#enter').disabled=false;$('#enter').textContent='进入乐园';ready=true;
  buildMap();
  $('#enter').onclick=async()=>{if(!ready)return;audio.unlock();fireworksAudio.unlock();$('#enter').disabled=true;$('#enter').textContent='正在入园';try{await connect();playing=true;$('#loading').hidden=true;document.body.classList.add('playing');stage.stream(new THREE.Vector3(self.position.x,self.position.y,self.position.z)).catch(console.error);$('#game').focus();}catch(error){notify(error.message,8000);$('#enter').disabled=false;$('#enter').textContent='重新连接';}};
  if(params.has('review')){
   window.worldV1Review={cpu,cameraStats:()=>({time:cameraSampleTime,firstPerson,position:stage.camera.position.toArray(),rotation:stage.camera.quaternion.toArray(),seat:cameraSampleSeat,ride:cameraSampleRide,look:rideCamera.stats(),ignoredVehicle:rideVehicle?.name||null,followDistance,recallOpacity:recallOpacityDrawn,action:predicted?.action}),async loadAll(){await stage.stream(new THREE.Vector3(0,4,-400),true);return stage.stats();},setCamera(position,target){reviewCamera={position:new THREE.Vector3(...position),target:new THREE.Vector3(...target)};},clearCamera(){reviewCamera=null;lastCamera=false;},setDay(mode){dayMode=mode;},stats:()=>({...stage.stats(),namedNPCs:network?.namedNPCs,activities:network?.activities,effects:effects.getStats(),cpu:cpu.stats(),fps,ready,playing,self:predicted,npcs:api.npcs.length,presentation:{position:prediction.presentation(),bodyYaw:actors.get(self?.id)?.yaw,camera:stage.camera.position.toArray(),prediction:prediction.stats(),clock:worldClock.stats()},controls:{yaw,pitch,firstPerson,pointerLocked:document.pointerLockElement===$('#game'),dragging:!!lookDrag,pointerLockFailed}}),stage,effects,send,enter:()=>$('#enter').click()};
  }
 }catch(error){console.error(error);$('#load-text').textContent='准备失败：'+error.message;$('#enter').textContent='刷新后重试';notify(error.message,15000);}
}
requestAnimationFrame(frame);boot();
