import {getWorldSurface,isWorldPoint,resolveWorldStep,worldDistance,createWorldAction} from './game-rules.js';
import {getWaterVolume} from './terrain-rules.js';

const POINTS={start:{x:-130,y:10.045,z:-684},landing:{x:-130,y:10.045,z:-674},furnace:{x:-144,y:10.045,z:-706},conductor:{x:-130,y:10.045,z:-706},guardian:{x:-116,y:10.045,z:-706}};
const RINGS=[{x:-142,y:20,z:-692},{x:-114,y:25,z:-680},{x:-134,y:20,z:-663}];
const NAMES=['蒸汽折光炉','水雷导电镜','扫帚折返考核','守卫联携考核'];
const copy=v=>structuredClone(v),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const normal=(a,b)=>{const d={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},n=Math.hypot(d.x,d.y,d.z);return{x:d.x/n,y:d.y/n,z:d.z/n};};
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const subtract=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
function ground(point,environment){const p={...point},floor=getWorldSurface(p,environment);if(!floor||Math.abs(floor.height-p.y)>.7)return null;p.y=floor.height;return getWaterVolume(p)||resolveWorldStep(p,p,environment).blocked?null:p;}
function corridor(a,b,environment,mode='walk'){
 const steps=Math.max(1,Math.ceil(worldDistance(a,b)/.4));let previous={...a};
 for(let i=1;i<=steps;i++){const t=i/steps,p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t},next=mode==='walk'?ground(p,environment):p;if(!next||resolveWorldStep(previous,next,{...environment,mode}).blocked)return false;previous=next;}return true;
}
export function buildAcademyAdventureConfig({environment={},points=POINTS,rings=RINGS}={}){
 const baseEnvironment={...environment,colliders:(environment.colliders??[]).filter(c=>!c.id?.startsWith('academy-course:'))},positions={};for(const[id,p]of Object.entries(points)){const q=ground(p,['start','landing'].includes(id)?environment:baseEnvironment);if(!q)return{available:false,reason:'学院考核缺少安全地面：'+id};positions[id]=q;}
 const walks={};for(const id of['furnace','conductor','guardian','landing']){const end=id==='landing'?positions[id]:{...positions[id],z:positions[id].z+2.2},route=id==='conductor'?[positions.start,{...positions.start,x:positions.start.x-6,z:positions.start.z-2},{...positions.conductor,x:positions.conductor.x-6,z:positions.conductor.z+4},end]:[positions.start,end];for(let i=1;i<route.length;i++)if(!corridor(route[i-1],route[i],environment))return{available:false,reason:'学院庭院路径被实际建筑阻挡：'+id};walks[id]=route;}
 let previous={...positions.start,y:positions.start.y+2};const flight=[];
 for(const[i,p]of rings.entries()){if(!isWorldPoint(p)||resolveWorldStep(p,p,{...environment,mode:'fly'}).blocked||!corridor(previous,p,environment,'fly'))return{available:false,reason:'学院飞行环或进场通道被建筑遮挡。'};flight.push({id:'academy-flight-'+i,position:{...p},normal:normal(previous,p),radius:2.5});previous=p;}
 if(!corridor(previous,{...positions.landing,y:positions.landing.y+2},environment,'fly'))return{available:false,reason:'最后风环与降落坪之间尚未连通。'};
 return{available:true,positions,walks,rings:flight,targets:[{id:'academy-furnace',position:{...positions.furnace,y:positions.furnace.y+1.65},radius:.95,modelId:'academy-furnace'},{id:'academy-conductor',position:{...positions.conductor,y:positions.conductor.y+1.65},radius:.95,modelId:'academy-conductor'},{id:'academy-guardian',position:{...positions.guardian,y:positions.guardian.y+1.7},radius:1.05,modelId:'academy-guardian'}]};
}
export function createAcademyAdventure(time,config={}){
 if(!Number.isFinite(time))throw new TypeError('A finite authority clock is required');const layout=config.layout?copy(config.layout):buildAcademyAdventureConfig(config);
 return{kind:'academy-adventure',layout,stage:0,total:4,startedAt:time,updatedAt:time,checkpoint:layout.positions?.start?{...layout.positions.start}:null,notice:layout.reason||'先瞄准蒸汽折光炉施火，再用水让蒸汽托起镜片。',heatUntil:0,wetUntil:0,animation:null,ringIndex:0,previous:null,landingArmedAt:null,landingAction:null,guardian:{charges:0,attack:null,nextAttackAt:time+1.5,counterUntil:0,wetUntil:0,staggerUntil:0},failures:0,retryAt:time,seenHits:[],lastEpoch:null,completedAt:null};
}
function reaction(state,kind,time,targetId){state.animation=createWorldAction('academy-'+kind,time,{windup:.15,active:.8,recovery:.25},{id:kind+':'+time,targetId});}
function advanceStage(state,time){state.stage++;state.animation=null;state.previous=null;if(state.stage===1){state.checkpoint={...state.layout.positions.start};state.notice='折光炉已升起。瞄准导电镜施水，再在六秒湿润期内用雷电点亮三段导轨。';}else if(state.stage===2){state.notice='导轨已接通。去中央升空坪按 F 骑扫帚，依次穿过三座高低风环，再到落地坪用 F 平稳降落。';}else if(state.stage===3){state.checkpoint={...state.layout.positions.landing};state.notice='飞行考核完成。靠近东侧守卫：先施水，躲开地面预警，护盾打开后用雷电导通。完成两次联携。';state.guardian.nextAttackAt=time+1.5;}else{state.completedAt=time;state.notice='学院考核完成！回导师处交回记录，领取学院印记与学徒徽章。';}}
function fail(state,time,environment,reason){state.failures++;state.retryAt=time+1;state.previous=null;state.guardian.attack=null;state.guardian.counterUntil=0;state.guardian.nextAttackAt=time+2.2;state.notice=reason+'；已完成课程和守卫进度保留。';return{reason,checkpoint:ground(state.checkpoint,environment),retryAt:state.retryAt};}
function consumeHits(state,player,time,hits){
 if(!Array.isArray(hits))return[];const accepted=[];
 for(const h of hits){if(!h||h.actorId!==player.id||typeof h.projectileId!=='string'||typeof h.targetId!=='string'||!Number.isFinite(h.time)||h.time>time+.05||time-h.time>.6||!['fire','water','lightning','ice','shadow'].includes(h.element))continue;const key=h.projectileId+':'+h.targetId;if(state.seenHits.includes(key))continue;state.seenHits.push(key);accepted.push(h);}
 state.seenHits=state.seenHits.slice(-64);return accepted;
}
function elementHits(state,player,time,hits){
 for(const h of consumeHits(state,player,time,hits)){
  if(state.stage===0&&h.targetId==='academy-furnace'&&!state.animation){
   if(h.element==='fire'){state.heatUntil=time+8;state.notice='炉水已经受热：八秒内施水，观察蒸汽推动镜片。';}
   else if(h.element==='water'&&time<=state.heatUntil&&state.heatUntil>0){reaction(state,'steam',time,h.targetId);state.notice='火与水形成蒸汽，镜片正在缓缓升起。';}
   else state.notice=h.element==='water'?'冷水不能推动镜片，先用火加热炉膛。':'这个炉膛需要火与水，观察装置上的红蓝纹章。';
  }else if(state.stage===1&&h.targetId==='academy-conductor'&&!state.animation){
   if(h.element==='water'){state.wetUntil=time+6;state.notice='镜面已湿润：六秒内用雷电引发导电反应。';}
   else if(h.element==='lightning'&&time<=state.wetUntil&&state.wetUntil>0){reaction(state,'conduct',time,h.targetId);state.notice='湿润镜面正在传导，三段导轨依次亮起。';}
   else if(h.element==='fire'){state.wetUntil=0;state.notice='火把镜面蒸干了，重新施水后再接雷电。';}
   else state.notice='雷电需要湿润的导电面。先施水，再用雷电命中同一镜片。';
  }else if(state.stage===3&&h.targetId==='academy-guardian'){
   const g=state.guardian;if(h.element==='water'){g.wetUntil=time+6;state.notice='守卫表面已湿润。躲开预警圈，在护盾打开时用雷电连携。';}
   else if(h.element==='fire'){g.wetUntil=0;state.notice='火蒸干了水膜；重新施水才能触发雷电导通。';}
   else if(h.element==='lightning'&&time<g.counterUntil&&time<g.wetUntil){g.charges++;g.wetUntil=0;g.counterUntil=0;g.staggerUntil=time+.75;g.nextAttackAt=time+1.8;state.notice=`水雷连携 ${g.charges}／2，守卫正在收招。`;if(g.charges>=2)advanceStage(state,time);}
   else state.notice=time>=g.counterUntil?'护盾仍关闭：先走出预警圈，躲开落击再反击。':'护盾已打开，但需要先用水制造导电水膜。';
  }
 }
}
function crossed(previous,current,ring){const a=dot(subtract(previous,ring.position),ring.normal),b=dot(subtract(current,ring.position),ring.normal);if(a>=0||b<0)return false;const t=-a/(b-a),hit={x:previous.x+(current.x-previous.x)*t,y:previous.y+(current.y-previous.y)*t,z:previous.z+(current.z-previous.z)*t};return worldDistance(hit,ring.position)<=ring.radius;}
export function advanceAcademyAdventure(state,player,time,environment={},context={}){
 if(!state)return{handled:false};let failure=null;const finish=()=>({handled:true,stage:state.stage,total:4,completed:state.stage>=4,notice:state.notice,failure,snapshot:publicAcademyAdventure(state,Number.isFinite(time)?time:state.updatedAt)});
 if(!Number.isFinite(time)||time<state.updatedAt)return finish();const oldAt=state.updatedAt;state.updatedAt=time;
 if(player?.action?.kind==='zone-transit'&&player.quest?.active?.regionId==='academy'&&player.quest.active.startedAt===state.startedAt){
  state.animation=null;state.previous=null;state.guardian.attack=null;state.guardian.counterUntil=0;state.landingAction=null;state.notice='已退出学院考核。返回导师可重新领取，传送将继续。';player.quest.active=null;return{...finish(),cancelled:true};
 }
 if(!state.layout.available||state.stage>=4||!isWorldPoint(player?.position)||time<state.retryAt)return finish();
 const epoch=player.travelEpoch??0;if(state.lastEpoch!==null&&state.lastEpoch!==epoch){state.previous=null;if(state.stage===2){state.ringIndex=0;state.landingAction=null;state.landingArmedAt=null;state.notice='传送会中止本轮飞行；已完成的元素课程保留，请重新从第一环起飞。';}}state.lastEpoch=epoch;
 const normalBody=!player.ride&&!(player.giantUntil>time);if(!normalBody)return finish();
 elementHits(state,player,time,context.elementHits);
 if(state.animation&&time>=state.animation.endAt)advanceStage(state,time);
 if(state.stage===2){
  const p=player.position,previous=state.previous,dt=previous?time-previous.time:0,continuous=previous&&dt>0&&dt<=.3&&(previous.epoch??0)===epoch&&worldDistance(previous.position,p)<=22*dt+.35;
  if(state.ringIndex<3&&player.mode==='fly'&&previous?.mode==='fly'&&continuous&&crossed(previous.position,p,state.layout.rings[state.ringIndex])){state.ringIndex++;state.notice=`真实穿环 ${state.ringIndex}／3${state.ringIndex===3?'，现在飞回落地坪，按 F 降落并收好扫帚。':'，请保持高度继续下一环。'}`;if(state.ringIndex===3)state.landingArmedAt=time;}
  if(state.ringIndex===3){if(player.action?.kind==='broom-land')state.landingAction=player.action.id;if(state.landingAction&&player.mode==='walk'&&player.grounded===true&&!player.action&&worldDistance(p,state.layout.positions.landing)<3)advanceStage(state,time);}
  state.previous={position:{...p},mode:player.mode,time,epoch};
 }else if(state.stage===3){
  const g=state.guardian,target=state.layout.targets[2];
  if(g.attack&&time>=g.attack.impactAt){const a=g.attack;g.attack=null;const d=Math.hypot(player.position.x-a.position.x,player.position.z-a.position.z);if(d<a.radius&&Math.abs(player.position.y-a.position.y)<1.1){failure=fail(state,time,environment,'没有躲开守卫预警');return finish();}g.counterUntil=time+5;g.nextAttackAt=time+6;state.notice='成功躲闪，护盾打开五秒！让水膜遇上雷电，完成连携。';}
  if(!g.attack&&time>=g.nextAttackAt&&time>=g.staggerUntil&&worldDistance(player.position,target.position)<18){g.attack={id:'academy-warning:'+time,position:{...player.position},radius:1.75,warningAt:time,impactAt:time+1.4,endAt:time+1.7};state.notice='守卫正在蓄势：移出脚下橙色预警圈，落击后再反击。';}
 }
 if(time-oldAt>1&&state.stage===2)state.previous=null;return finish();
}
export function interactAcademyAdventure(state,player,id,time,environment={}){
 if(!state||!['academy-retry','academy-hint'].includes(id))return{handled:false};if(!Number.isFinite(time)||!isWorldPoint(player?.position))return{handled:true,error:'请先平稳进入学院。'};
 if(id==='academy-hint')return{handled:true,notice:state.notice};const error=message=>({handled:true,error:message});
 if(!state.layout.available||state.stage>=4)return error('请向导师领取新的学院考核。');
 if(time<state.updatedAt||time<state.retryAt)return error('请等装备整理结束，再重新准备。');
 if(player.ride||player.mode!=='walk'||player.grounded!==true||player.giantUntil>time||player.action&&time<player.action.endAt)return error('请正常落地并完成手上的动作，再整理装备。');
 if(!state.checkpoint||worldDistance(player.position,state.checkpoint)>3||!ground(state.checkpoint,environment))return error('请走到当前检查点附近，再整理装备。');
 const failure=fail(state,time,environment,'重新整理装备');if(state.stage===2){state.ringIndex=0;state.landingAction=null;state.landingArmedAt=null;}return{handled:true,notice:state.notice,failure};
}
export function publicAcademyAdventure(state,time=state.updatedAt){
 const g=state.guardian,positions=state.layout.positions,targets=(state.layout.targets??[]).map((t,i)=>({...copy(t),combattable:true,active:i===2?state.stage===3:state.stage===i,completed:i===0?state.stage>0:i===1?state.stage>1:state.stage>3,element:i===0?(time<state.heatUntil?'water':'fire'):i===1?(time<state.wetUntil?'lightning':'water'):time<g.wetUntil?'lightning':'water',status:i===0?{heatedUntil:state.heatUntil}:i===1?{wetUntil:state.wetUntil}:{wetUntil:g.wetUntil,shieldOpenUntil:g.counterUntil,charges:g.charges},modelPosition:positions?{...positions[['furnace','conductor','guardian'][i]]}:null}));
 return{kind:'academy-adventure',regionId:'academy',available:state.layout.available,reason:state.layout.reason??null,stage:state.stage,total:4,phase:state.stage>=4?'complete':NAMES[state.stage],notice:state.notice,targets,rings:(state.layout.rings??[]).map((r,i)=>({...copy(r),active:state.stage===2&&i===state.ringIndex,completed:i<state.ringIndex})),ringIndex:state.ringIndex,landing:positions?{position:{...positions.landing},radius:3,active:state.stage===2&&state.ringIndex===3}:null,launch:positions?{...positions.start}:null,checkpoint:state.checkpoint?{...state.checkpoint}:null,telegraph:g.attack?copy(g.attack):null,guardian:{position:positions?{...positions.guardian}:null,phase:state.stage>=4?'salute':g.attack?'windup':time<g.staggerUntil?'stagger':time<g.counterUntil?'open':'guard',charges:g.charges,totalCharges:2},animation:state.animation?copy(state.animation):null,failures:state.failures,retryAt:state.retryAt,reward:state.stage>=4?'academy-apprentice':null};
}
