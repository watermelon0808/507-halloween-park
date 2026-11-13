import * as THREE from 'three';
import { createWorldScene } from './scene.js';
import { createWorldEffects } from './effects.js';
import { getRideSeatPose } from './game-rules.js';
import { getWorldEnvironment } from './environment.js';
import { createWorldClock, createWorldPrediction, locomotionFacing, cameraArmLength } from './motion.js';
import { createSkeleton, createFirstPersonHands } from '../avatar.js';
import { loadSkeletonArt } from '../skeleton-art.js';
import { loadBroomArt } from '../broom-model.js';
import { createBroomView } from '../broom-view.js';
import { loadFishingView, getFishingPose } from '../fishing-view.js';
import { createRideAudio } from '../ride-audio.js';
import { WORLD_V1_DATA } from './terrain-data.js';
import { WORLD_REGION_TASKS } from './npcs.js';
import { isActionBusy } from '../action-rules.js';

const $=s=>document.querySelector(s),params=new URLSearchParams(location.search);
const quality=localStorage.getItem('world-v1-quality')||'medium';$('#quality').value=quality;
const keys=new Set(),actors=new Map(),npcActors=new Map(),seenActions=new Set(),seenShows=new Set();
const stage=createWorldScene($('#game'),{quality,onProgress:(id,loaded,total)=>{if(!ready)$('#load-text').textContent=`正在准备 ${label(id)} · ${Math.min(100,Math.round(loaded/total*100))}%`;},onError:(id,error)=>{console.error('Authored scene failed',id,error);notify('场景载入失败，请刷新重试：'+label(id),9000);}});
const effects=createWorldEffects(stage.scene,{quality,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches});
const audio=createRideAudio();let lastSoundAction=null;
const firstHands=createFirstPersonHands(stage.camera),broomView=createBroomView(stage.camera);
const look=new THREE.Euler(0,0,0,'YXZ'),direction=new THREE.Vector3(),cameraTarget=new THREE.Vector3(),follow=new THREE.Vector3();
const projected=new THREE.Vector3(),tmp=new THREE.Vector3(),ray=new THREE.Raycaster(),bodyQ=new THREE.Quaternion();
let yaw=0,pitch=-.12,firstPerson=false,playing=false,ready=false,ws=null,network=null,self=null,predicted=null,api=null;
let dayMode='day',inputSeq=0,sendAt=0,pingAt=0,nearest=null,noticeTimer=null,hostId=null,frameAt=performance.now(),fps=0,frameCount=0,fpsAt=0;
let reviewCamera=null,lastCamera=false,previousSelfPosition=null,fireworkRacks=[],fishingView=null,rideLookId=null,rideLookYaw=0;
let lookDrag=null,suppressLookClick=false,pointerLockFailed=false,frameInput=null;
const room=(params.get('room')||'CLASS507').slice(0,32);
const worldClock=createWorldClock(Date.now()/1000,performance.now()),prediction=createWorldPrediction();
const now=()=>worldClock.now(performance.now());
let baseEnvironment={colliders:[],walkSurfaces:[],rides:{}};
const environment=()=>getWorldEnvironment(baseEnvironment,dayMode);
const send=message=>{if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(message));};
const label=id=>({common:'暮光大街',sky:'坠月天域',ocean:'沉冠海国',underground:'灰烬深城',forest:'噬影密林',academy:'黑月学院',ancient:'灯尽古都',anime:'结界之都',landscape:'水岸绿化',practicals:'园区灯具',corrections:'建筑与候乘铺装',festival:'万圣节街景布置',icons:'七域主题地标',seasonal:'昼夜主题布景',vfx:'烟花与元素','terrain-base':'山体与河床','terrain-structures':'道路、桥梁与港口','terrain-water':'连续湖河水系','ride-ferris':'月蚀摩天轮','ride-carousel':'幻夜旋转木马','ride-pirate':'幽灵海盗船','ride-coaster':'暗林过山车'})[id]||id;
function notify(message,duration=4200){$('#notice').textContent=message;$('#notice').hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#notice').hidden=true,duration);}
function endLookDrag(){if(lookDrag&&$('#game').hasPointerCapture?.(lookDrag.id))$('#game').releasePointerCapture(lookDrag.id);lookDrag=null;$('#game').classList.remove('looking');}
function stopControls(){keys.clear();endLookDrag();if(playing){const stopped=input();prediction.setInput(stopped);send(stopped);}}
function release(){document.exitPointerLock?.();stopControls();}
function anyDialog(){return [...document.querySelectorAll('dialog')].some(d=>d.open);}
function openDialog(id){release();if(!$(id).open)$(id).showModal();}
for(const d of document.querySelectorAll('dialog')){d.querySelector('.close').onclick=()=>d.close();d.addEventListener('close',()=>{keys.clear();$('#game').focus();});}
function aim(){return direction.set(0,0,-1).applyEuler(look.set(pitch,yaw,0,'YXZ')).normalize();}
function action(kind,element){if(!playing||anyDialog())return;send({type:'action',kind,element,direction:{x:aim().x,y:direction.y,z:direction.z}});}
for(const b of document.querySelectorAll('[data-element]'))b.onclick=()=>action('cast',b.dataset.element);
for(const b of document.querySelectorAll('[data-action]'))b.onclick=()=>action(b.dataset.action);
for(const b of document.querySelectorAll('[data-host]'))b.onclick=()=>send({type:'host',action:b.dataset.host});
$('#map-button').onclick=()=>openDialog('#map');$('#settings-button').onclick=()=>openDialog('#settings');$('#view-button').onclick=()=>{firstPerson=!firstPerson;lastCamera=false;};
$('#interact').onclick=()=>{if(nearest)send({type:'interact',npcId:nearest.id});};
$('#quality').onchange=e=>{stage.setQuality(e.target.value);localStorage.setItem('world-v1-quality',e.target.value);notify('画质已调整；特效密度在下次进入时应用。');};
$('#reduced-motion').checked=matchMedia('(prefers-reduced-motion: reduce)').matches;
$('#reduced-motion').onchange=e=>stage.setReducedMotion(e.target.checked);
$('#mute').checked=localStorage.getItem('world-v1-muted')==='true';audio.setMuted($('#mute').checked);$('#mute').onchange=e=>{audio.setMuted(e.target.checked);localStorage.setItem('world-v1-muted',e.target.checked);};
function turnLook(dx,dy){yaw=Math.atan2(Math.sin(yaw-dx*.002),Math.cos(yaw-dx*.002));pitch=THREE.MathUtils.clamp(pitch-dy*.002,-1.35,1.25);}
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
 if(e.repeat)return;
 if(e.code==='KeyM'){if($('#map').open)$('#map').close();else openDialog('#map');return;}
 if(e.code==='Escape'){release();return;}if(anyDialog())return;
 keys.add(e.code);
 if(e.code==='KeyV'){firstPerson=!firstPerson;lastCamera=false;}
 else if(e.code==='KeyE'&&nearest)send({type:'interact',npcId:nearest.id});
 else if(e.code==='KeyF')action('broom');else if(e.code==='KeyG')action('giant');else if(e.code==='KeyR')action('dive');
 else if(e.code==='Space'&&predicted?.mode==='walk')action('jump');
 else if(e.code==='KeyZ')action('cast','fire');else if(e.code==='KeyX')action('cast','water');else if(e.code==='KeyC')action('cast','lightning');
 else if(e.code==='Digit1')action('cast','ice');else if(e.code==='Digit2')action('cast','shadow');
 else if(e.code==='KeyN'&&self?.id===hostId)send({type:'host',action:dayMode==='night'?'day':'night'});
 else if(e.code==='KeyH'&&self?.id===hostId)send({type:'host',action:'fireworks'});
});
addEventListener('keyup',e=>keys.delete(e.code));addEventListener('resize',stage.resize);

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
    network=m;hostId=m.hostId;dayMode=m.dayMode||dayMode;
    if(m.id&&!self)self={id:m.id};
    const players=Array.isArray(m.players)?m.players:Object.values(m.players||{});
    const p=players.find(p=>p.id===self?.id);
    if(p){self=p;predicted=prediction.receive(p,environment());}
    for(const player of players)updateNetworkActor(player);
    const active=new Set(players.map(p=>p.id));for(const [id,a]of actors)if(!active.has(id)){a.avatar.dispose();a.label?.remove();actors.delete(id);effects.cancelActor(id);}
    const shows=Array.isArray(m.fireworks)?m.fireworks:m.fireworks?[m.fireworks]:[];
    for(const show of shows)if(!seenShows.has(show.id)){seenShows.add(show.id);effects.fireworks(show);for(const rack of fireworkRacks)rack.removeFromParent();fireworkRacks=effects.getLaunchSites().map(p=>effects.placeLauncher(p)).filter(Boolean);}
    $('#host-controls').hidden=self?.id!==hostId;
    $('#connection').textContent=`${room} · ${players.length} / 20 人${self?.id===hostId?' · 房主':''}`;
    if(m.type==='welcome'&&!welcomed){welcomed=true;resolve(m);}
   }
  };
  ws.onerror=()=>{if(!welcomed)reject(new Error('无法连接试玩服务器'));};
  ws.onclose=()=>{keys.clear();$('#connection').textContent='连接已断开';if(playing)notify('连接已断开，请刷新重新入园。',15000);else if(!welcomed)reject(new Error('入园连接已关闭'));};
 });
}
function updateNetworkActor(player){
 let a=actors.get(player.id);if(!a){const avatar=createSkeleton({accent:player.accent||0xd8a06e});stage.scene.add(avatar.group);let label=null;if(player.id!==self?.id){label=document.createElement('div');label.className='npc-label player-label';label.textContent=player.name;label.style.color='#bdd9ed';label.style.borderColor='#7096b3';label.hidden=true;$('#npc-labels').append(label);}a={avatar,label,target:player,display:new THREE.Vector3(player.position.x,player.position.y,player.position.z),yaw:player.yaw||0};actors.set(player.id,a);}a.target=player;
 const action=player.action,element=action?.element||action?.kind?.replace('element-','');
 if(a.castId&&action?.id!==a.castId){effects.cancelActor(player.id,a.castId);a.castId=null;}
 if(action?.kind==='fishing-reel'&&action.success&&!seenActions.has(action.id)){seenActions.add(action.id);fishingView?.handle({type:'catch',id:player.id,startAt:action.effectAt,endAt:action.recoverAt,fish:{id:'silver'}});}
 if(action?.kind?.startsWith('element-')&&!seenActions.has(action.id)&&action.endAt>now()){
  seenActions.add(action.id);a.castId=action.id;effects.cast({...action,id:action.id,actorId:player.id,element,position:player.position,direction:aimFor(player),getOrigin:()=>{
   if(player.id===self?.id&&firstPerson){firstHands.group.updateMatrixWorld(true);return firstHands.getHandPosition('right',new THREE.Vector3())||stage.camera.position;}
   a.avatar.group.updateMatrixWorld(true);return a.avatar.getHandPosition('right',new THREE.Vector3())||a.avatar.group.position;
  },getDirection:()=>player.id===self?.id?aim():aimFor(a.target)});
 }
}
function aimFor(p){const y=p.yaw||0,pi=p.pitch||0;return{x:-Math.sin(y)*Math.cos(pi),y:Math.sin(pi),z:-Math.cos(y)*Math.cos(pi)};}
function poseAction(a){if(!a)return null;return a.kind==='element-ice'?{...a,kind:'element-water'}:a.kind==='element-shadow'?{...a,kind:'element-lightning'}:{...a};}
function playerPose(p,time){const a=poseAction(p.action);return a?.kind==='ride-board'&&time<a.startAt||a?.kind==='ride-leave'&&time>=a.endAt?null:a;}
function isSeated(p,time){return !!p.ride&&(['seated','running'].includes(p.ride.phase)||p.ride.phase==='boarding'&&time>=p.ride.sitAt);}
function showDialogue(message){
 audio.feedback('talk');
 const npc=api.npcs.find(n=>n.id===message.npcId)||{};
 $('#npc-name').textContent=message.name||npc.name||'园区工作人员';$('#npc-role').textContent=message.role||npc.role||'';
 $('#npc-line').textContent=message.line||message.message||'';$('#npc-choices').replaceChildren();
 for(const c of message.choices||[]){const b=document.createElement('button');b.textContent=c.label||c.text||c.id;b.onclick=()=>{send({type:'interact',npcId:message.npcId,choice:c.id});$('#dialogue').close();};$('#npc-choices').append(b);}openDialog('#dialogue');
}
function createNPCs(){for(const n of api.npcs){let avatar=null;if(n.visibleNPC!==false){avatar=createSkeleton({npc:true,accent:n.accent||0xbb945e});avatar.group.position.set(n.position.x,n.position.y,n.position.z);avatar.group.rotation.y=n.yaw??Math.PI;stage.scene.add(avatar.group);}const el=document.createElement('div');el.className='npc-label';el.textContent=n.name;el.hidden=true;$('#npc-labels').append(el);npcActors.set(n.id,{...n,avatar,el});}}
function buildMap(){
 const ns='http://www.w3.org/2000/svg',svg=$('#world-map');const append=(name,attrs)=>{const e=document.createElementNS(ns,name);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);svg.append(e);return e;};
 for(const w of WORLD_V1_DATA.waters.filter(w=>w.layer==='ground'))append('ellipse',{cx:w.center.x,cy:w.center.z,rx:w.radii.x,ry:w.radii.z,fill:'#254b5a',stroke:'#508593','stroke-width':2});
 for(const c of WORLD_V1_DATA.channels)append('polyline',{points:c.points.map(p=>p.x+','+p.z).join(' '),fill:'none',stroke:'#254b5a','stroke-width':c.width,'stroke-linecap':'round'});
 for(const r of WORLD_V1_DATA.roads)append('polyline',{points:r.points.map(p=>p.x+','+p.z).join(' '),fill:'none',stroke:r.layer==='sky'?'#778797':r.layer==='cave'?'#9c685a':'#b3a280','stroke-width':6,'stroke-dasharray':r.layer==='ground'?'none':'9 6'});
 for(const r of api.world.regions){const x=r.nativeOrigin[0],z=-r.nativeOrigin[1];const b=document.createElement('button');b.textContent=r.name||label(r.id);b.onclick=()=>travel(r.id);$('#destinations').append(b);const c=append('circle',{cx:x,cy:z,r:15,fill:r.id==='ocean'?'#68afbb':r.id==='sky'?'#b7c9df':'#d6a45e',stroke:'#f2ebdd','stroke-width':2,class:'map-node',tabindex:0});c.addEventListener('click',()=>travel(r.id));c.addEventListener('keydown',e=>{if(e.key==='Enter')travel(r.id);});const t=append('text',{x:x+21,y:z+6});t.textContent=label(r.id);}
 for(const [id,r]of Object.entries(api.rideDefs||{})){if(!r.boarding?.entrance)continue;const b=document.createElement('button');b.textContent=label('ride-'+id);b.onclick=()=>travel('ride:'+id);$('#destinations').append(b);const p=r.boarding.entrance;const c=append('circle',{cx:p.x,cy:p.z,r:9,fill:'#d19380',stroke:'#f2ebdd','stroke-width':2,class:'map-node',tabindex:0});c.addEventListener('click',()=>travel('ride:'+id));c.addEventListener('keydown',e=>{if(e.key==='Enter')travel('ride:'+id);});}
 for(const icon of api.world.seasonal?.landmarks||api.world.icons?.landmarks||[]){const[x,,z]=icon.position;const diamond=append('path',{d:`M ${x} ${z-9} l 9 9 -9 9 -9 -9 Z`,fill:icon.color||'#d6a45e',stroke:'#f2ebdd','stroke-width':2,role:'img','aria-label':icon.name});const title=document.createElementNS(ns,'title');title.textContent=icon.name;diamond.append(title);}
 const p=append('circle',{id:'map-player',cx:0,cy:0,r:8,fill:'#fff',stroke:'#10151d','stroke-width':3});p.style.pointerEvents='none';
}
async function travel(id){$('#map').close();notify('正在准备目的地……');try{await stage.load(id.startsWith('ride:')?'ride-'+id.slice(5):id);send({type:'travel',destination:id==='common'?'entry':id});lastCamera=false;}catch{notify('目的地载入失败，暂时无法传送。');}}
function input(){const blocked=anyDialog()||!playing;return{type:'input',seq:++inputSeq,forward:blocked?0:Number(keys.has('KeyW'))-Number(keys.has('KeyS')),strafe:blocked?0:Number(keys.has('KeyD'))-Number(keys.has('KeyA')),lift:blocked?0:Number(keys.has('Space'))-Number(keys.has('ControlLeft')||keys.has('ControlRight')||keys.has('KeyT')),yaw,pitch,sprint:!blocked&&(keys.has('ShiftLeft')||keys.has('ShiftRight'))};}
function getSeat(p,time){if(!p.ride||['boarding','exiting'].includes(p.ride.phase))return null;const id=typeof p.ride==='string'?p.ride:p.ride.id||p.ride.rideId;const def=api.rideDefs?.[id]||api.world.rides?.[id];const state=network?.rides?.[id];return def&&getRideSeatPose(def,p.ride.seatIndex??p.ride.seat??0,Math.max(0,time-(p.ride.startAt??state?.startAt??time)));}
function updateActors(dt,time){
 for(const [id,a]of actors){const p=id===self?.id?predicted:a.target;if(!p)continue;const local=id===self?.id;
  const shown=local?prediction.presentation():p.position,desired=new THREE.Vector3(shown.x,shown.y,shown.z),displacement=a.display.distanceTo(desired);a.display.lerp(desired,local?1:1-Math.exp(-dt*14));a.avatar.group.position.copy(a.display);
  const seat=getSeat(p,time);if(seat){a.avatar.group.quaternion.fromArray(seat.rotation);}else{const targetYaw=locomotionFacing(p,local?yaw:p.yaw||0,a.yaw,local?frameInput:null);let diff=THREE.MathUtils.euclideanModulo(targetYaw-a.yaw+Math.PI,Math.PI*2)-Math.PI;a.yaw+=diff*(1-Math.exp(-dt*14));a.avatar.group.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,a.yaw);}
  const giant=p.giantUntil>time?3:1;const s=THREE.MathUtils.lerp(a.avatar.group.scale.x,giant,1-Math.exp(-dt*4));a.avatar.group.scale.setScalar(s);a.avatar.group.visible=!local||!firstPerson;
  const moving=Math.hypot(p.velocity?.x||0,p.velocity?.z||0)>.1||p.ride&&['boarding','exiting'].includes(p.ride.phase)&&displacement>.0005||local&&(keys.has('KeyW')||keys.has('KeyA')||keys.has('KeyS')||keys.has('KeyD'));
  const fishing=getFishingPose(p,time);if(fishing.active)a.avatar.group.rotation.y=fishing.facing;
  const posed=playerPose(p,time);if(posed?.kind?.startsWith('element-'))posed.aimPitch=local?pitch:p.pitch;
  a.avatar.update(dt,{time,moving,running:moving&&keys.has('ShiftLeft'),seated:isSeated(p,time),broom:p.mode==='fly',flightMoving:moving,flightBank:local?(Number(keys.has('KeyA'))-Number(keys.has('KeyD'))):0,action:posed,mode:p.mode,handTargets:fishing.active?fishing.handTargets:null,handGrip:fishing.active?1:null,gripAxis:fishing.active?fishing.direction:null});
 }
}
let followDistance=NaN;
function updateCamera(dt,time){
 if(reviewCamera){stage.camera.position.copy(reviewCamera.position);stage.camera.lookAt(reviewCamera.target);return;}
 if(!predicted)return;const p=predicted,scale=actors.get(p.id)?.avatar.group.scale.x||1,seat=getSeat(p,time);
 if(seat&&rideLookId!==p.ride.id){rideLookId=p.ride.id;rideLookYaw=yaw;}else if(!p.ride)rideLookId=null;
 const shown=prediction.presentation()||p.position;cameraTarget.set(shown.x,shown.y+1.65*scale,shown.z);
 if(seat?.eye){cameraTarget.copy(seat.eye);}const dir=aim();
 if(firstPerson){stage.camera.position.copy(cameraTarget);if(seat&&!$('#reduced-motion').checked){stage.camera.quaternion.fromArray(seat.rotation).multiply(bodyQ.setFromEuler(look.set(pitch,yaw-rideLookYaw,0,'YXZ')));}else stage.camera.quaternion.setFromEuler(look.set(pitch,yaw,0,'YXZ'));}
 else{
  const distance=p.mode==='fly'?6.5:5.5*scale;follow.copy(cameraTarget).addScaledVector(dir,-distance);follow.y+=.55*scale;
  ray.set(cameraTarget,tmp.copy(follow).sub(cameraTarget).normalize());ray.far=cameraTarget.distanceTo(follow);
  const hit=ray.intersectObjects(stage.getCameraOccluders?.()||stage.occluders,false).find(h=>{if(h.distance<=.05)return false;for(let n=h.object;n;n=n.parent)if(!n.visible)return false;return true;});
  const allowed=hit?Math.max(.35,hit.distance-.22):ray.far;followDistance=cameraArmLength(followDistance,allowed,dt,!lastCamera);stage.camera.position.copy(cameraTarget).addScaledVector(ray.ray.direction,followDistance);stage.camera.lookAt(cameraTarget);lastCamera=true;
 }
 broomView.update(firstPerson&&(p.mode==='fly'||p.action?.kind?.startsWith('broom-')&&isActionBusy(p.action,time)),time,0,!!p.velocity,poseAction(p.action));
 const fishing=getFishingPose(p,time);let targets=p.mode==='fly'?broomView.getHandTargets():null;
 if(fishing.active){targets={};for(const side of ['left','right']){const point=fishing.handTargets[side].clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP,fishing.facing).add(fishing.origin);targets[side]=stage.camera.worldToLocal(point);}}
 const posed=playerPose(p,time);if(posed?.kind?.startsWith('element-'))posed.aimPitch=0;
 firstHands.update(dt,{active:firstPerson,seated:isSeated(p,time),action:posed,time,broom:p.mode==='fly',handTargets:targets,handGrip:fishing.active?1:null,gripAxis:fishing.active?fishing.direction:broomView.getGripAxis(),mode:p.mode});
}
function updateNPCs(dt,time){
 for(const a of actors.values())if(a.label){projected.copy(a.avatar.group.position);const distance=projected.distanceTo(stage.camera.position);projected.y+=a.avatar.group.scale.y*2.2;projected.project(stage.camera);a.label.hidden=!playing||distance>60||projected.z>1||projected.z< -1||Math.abs(projected.x)>1||Math.abs(projected.y)>1;a.label.style.left=((projected.x*.5+.5)*innerWidth)+'px';a.label.style.top=((-projected.y*.5+.5)*innerHeight)+'px';}
 nearest=null;let distance=Infinity;
 for(const n of npcActors.values()){
  const p=n.avatar?.group.position||tmp.set(n.position.x,n.position.y,n.position.z),d=predicted?p.distanceTo(new THREE.Vector3(predicted.position.x,predicted.position.y,predicted.position.z)):Infinity;
  if(n.avatar)n.avatar.group.visible=d<100;if(d>=100){n.el.hidden=true;continue;}
  const near=d<(n.interactionRadius||4.5);n.avatar?.update(dt,{time,wave:d<9&&!near,conversing:near});
  if(near&&d<distance){nearest=n;distance=d;}
  if(d<(n.avatar?30:12)&&playing){projected.copy(p).add(new THREE.Vector3(0,n.avatar?2.5:1.2,0)).project(stage.camera);n.el.hidden=projected.z>1||projected.z< -1;const x=(projected.x*.5+.5)*innerWidth,y=(-projected.y*.5+.5)*innerHeight;n.el.style.left=x+'px';n.el.style.top=y+'px';if(x<0||x>innerWidth||y<0||y>innerHeight)n.el.hidden=true;}else n.el.hidden=true;
 }
 $('#interact').hidden=!nearest||anyDialog();if(nearest)$('#interact span').textContent='与'+nearest.name+'交谈';
}
function frame(t){
 const dt=Math.min(.05,Math.max(0,(t-frameAt)/1000));frameAt=t;const time=now();frameCount++;if(t-fpsAt>1000){fps=Math.round(frameCount*1000/(t-fpsAt));fpsAt=t;frameCount=0;}
 if(playing&&predicted){if(!anyDialog())turnLook((Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft')))*750*dt,(Number(keys.has('ArrowDown'))-Number(keys.has('ArrowUp')))*550*dt);const i=input();if(t-sendAt>50){send(i);sendAt=t;}if(t-pingAt>5000){send({type:'ping',echo:t});pingAt=t;}
  frameInput=i;predicted=prediction.advance(i,time,dt,environment());
  stage.sampleRides(time,network?.rides||{});updateActors(dt,time);updateCamera(dt,time);updateNPCs(dt,time);
  const region=stage.getRegion(predicted.position);$('#region').textContent=label(region);$('#time-label').textContent=dayMode==='night'?'万圣夜 · 百鬼巡游':'白昼 · 自由游园';
  const quest=predicted.quest,q=quest?.active,task=q&&WORLD_REGION_TASKS[q.regionId];$('#objective-text').textContent=task?`${task.name} ${q.stage}/${q.total} · ${q.stage===q.total?'返回向导交回记录':task.brief}`:'靠近工作人员，按 E 交谈与参加项目';
  const r=predicted.ride,remaining=r?Math.max(0,Math.ceil((r.startAt||time)+(api.rideDefs?.[r.id]?.duration||0)-time)):0;$('#ride-state').textContent=r?(r.phase==='boarding'?'正在沿入口登乘':r.phase==='exiting'?'起身与离场':r.phase==='seated'?`等待发车 · ${Math.max(0,Math.ceil(r.startAt-time))} 秒`:`运行中 · 剩余 ${remaining} 秒 · V 切换视角`):predicted.mode==='fly'?'扫帚飞行 · Space 上升 / Ctrl 下降':predicted.mode==='dive'?'水下探索 · Space 上游 / Ctrl 下潜':'';
  const shown=prediction.presentation(),currentPosition=new THREE.Vector3(shown.x,shown.y,shown.z),speed=previousSelfPosition?currentPosition.distanceTo(previousSelfPosition)/Math.max(.001,dt):0,dy=previousSelfPosition?currentPosition.y-previousSelfPosition.y:0;previousSelfPosition=currentPosition;
  audio.update({rideId:r?.id||null,phase:r?.phase==='exiting'?'finished':r?.phase||'idle',speed:Math.min(1,speed/32),stage:dy>0&&speed<8?'lift':''});
  const a=predicted.action;if(a?.element&&time>=a.effectAt&&time<a.endAt&&lastSoundAction!==a.id){lastSoundAction=a.id;audio.feedback(a.element==='ice'?'water':a.element==='shadow'?'damage':a.element);}
  const dot=$('#map-player');if(dot){dot.setAttribute('cx',predicted.position.x);dot.setAttribute('cy',predicted.position.z);}
 }
 const p=predicted||{position:new THREE.Vector3(0,4,-60)};stage.update(dt,time,dayMode,{...p,active:playing,position:new THREE.Vector3(p.position.x,p.position.y,p.position.z)},network?.rides||{});effects.update(time,{camera:stage.camera});
 if(fishingView)fishingView.update(dt,time,[...actors.entries()].map(([id,a])=>id===self?.id?predicted:a.target));
 stage.render(dt);
 if($('#settings').open){const s=stage.stats();$('#diagnostics').textContent=`${fps} FPS · 已载入 ${s.loaded.filter(x=>api?.world.regions.some(r=>r.id===x)).length}/8 区 · 绘制 ${s.calls} · 三角形 ${s.triangles.toLocaleString()}`;}
 requestAnimationFrame(frame);
}
async function boot(){
 try{
  const response=await fetch('/api/world');if(!response.ok)throw new Error('场景目录不可用');api=await response.json();if(!api.world?.regions?.length)throw new Error('场景清单不完整');api.npcs||=[];
  if(api.rideDefs)api.world.rides=api.rideDefs;
  baseEnvironment={colliders:api.worldColliders||[],dayColliders:api.dayColliders||[],nightColliders:api.nightColliders||[],walkSurfaces:api.walkSurfaces||[],dayWalkSurfaces:api.dayWalkSurfaces||[],nightWalkSurfaces:api.nightWalkSurfaces||[],rides:api.rideDefs||api.world.rides||{}};
  stage.camera.position.set(0,9,17);stage.camera.lookAt(0,8,-35);
  await Promise.all([stage.init(api.world),loadSkeletonArt({renderer:stage.renderer}),loadBroomArt({renderer:stage.renderer}),effects.loadArt()]);
  fishingView=await loadFishingView({scene:stage.scene,renderer:stage.renderer,getState:()=>({myId:self?.id,time:now()})});
  $('.load-bar i').style.width='100%';$('#load-text').textContent='场景与人物已准备好';$('#enter').disabled=false;$('#enter').textContent='进入乐园';ready=true;
  createNPCs();buildMap();
  $('#enter').onclick=async()=>{if(!ready)return;audio.unlock();$('#enter').disabled=true;$('#enter').textContent='正在入园';try{await connect();playing=true;$('#loading').hidden=true;document.body.classList.add('playing');stage.stream(new THREE.Vector3(self.position.x,self.position.y,self.position.z)).catch(console.error);$('#game').focus();}catch(error){notify(error.message,8000);$('#enter').disabled=false;$('#enter').textContent='重新连接';}};
  if(params.has('review')){
   window.worldV1Review={async loadAll(){await stage.stream(new THREE.Vector3(0,4,-400),true);return stage.stats();},setCamera(position,target){reviewCamera={position:new THREE.Vector3(...position),target:new THREE.Vector3(...target)};},clearCamera(){reviewCamera=null;lastCamera=false;},setDay(mode){dayMode=mode;},stats:()=>({...stage.stats(),effects:effects.getStats(),fps,ready,playing,self:predicted,npcs:api.npcs.length,presentation:{position:prediction.presentation(),bodyYaw:actors.get(self?.id)?.yaw,camera:stage.camera.position.toArray(),prediction:prediction.stats(),clock:worldClock.stats()},controls:{yaw,pitch,firstPerson,pointerLocked:document.pointerLockElement===$('#game'),dragging:!!lookDrag,pointerLockFailed}}),stage,effects,send,enter:()=>$('#enter').click()};
  }
 }catch(error){console.error(error);$('#load-text').textContent='准备失败：'+error.message;$('#enter').textContent='刷新后重试';notify(error.message,15000);}
}
requestAnimationFrame(frame);boot();
