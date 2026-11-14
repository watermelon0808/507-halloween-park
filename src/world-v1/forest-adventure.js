import {createWorldAction,getWorldSurface,isWorldPoint,resolveWorldStep,worldDistance,worldLookDirection} from './game-rules.js';
import {getWaterVolume} from './terrain-rules.js';

const TOTAL=4,PHASES=['track','befriend','escort','feed','completed'];
const copy=p=>({...p}),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const horizontal=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
// A real downhill step may briefly clear the solver's grounded flag. Walking
// and normal jumps remain a ground route; flight/transport/ride cannot count.
const normal=p=>p&&p.mode==='walk'&&!p.ride;
const busy=(p,t)=>p.action&&t<p.action.endAt;
const directionTo=(a,b)=>Math.atan2(a.x-b.x,a.z-b.z);
const DEFAULT_PATH=[[-304,7.75325870513916,-358],[-298,7.7282732888919945,-358],[-291.1,7.862182554759492,-358],[-283,9.089497456718924,-358],[-274,8.811607909938777,-358]];
const point=v=>Array.isArray(v)?{x:v[0],y:v[1],z:v[2]}:v;

function floor(p,environment){const f=getWorldSurface(p,environment);if(!f||Math.abs(f.height-p.y)>.7)return null;const q={...p,y:f.height};return getWaterVolume(q)||resolveWorldStep(q,q,environment).blocked?null:q;}
function line(a,b,environment,width=0){
 let previous=floor(a,environment);if(!previous)return null;const count=Math.max(1,Math.ceil(worldDistance(a,b)/.3)),nx=-(b.z-a.z)/(horizontal(a,b)||1),nz=(b.x-a.x)/(horizontal(a,b)||1),samples=[previous];
 for(let i=1;i<=count;i++){const q=floor({x:a.x+(b.x-a.x)*i/count,y:previous.y,z:a.z+(b.z-a.z)*i/count},environment);if(!q||resolveWorldStep(previous,q,environment).blocked)return null;
  for(const side of width?[-width/2,width/2]:[]){if(!floor({...q,x:q.x+nx*side,z:q.z+nz*side},environment))return null;}samples.push(q);previous=q;
 }return samples;
}
export function buildForestAdventureConfig({environment={},route=DEFAULT_PATH}={}){
 if(!Array.isArray(route)||route.length<5||route.some(p=>!isWorldPoint(point(p))))return{available:false,reason:'森林步道尚未完成安全验证。',route:[]};
 const projected=route.map(p=>floor(point(p),environment));if(projected.some(p=>!p))return{available:false,reason:'森林步道缺少真实步面。',route:[]};
 const samples=[];for(let i=1;i<projected.length;i++){const segment=line(projected[i-1],projected[i],environment,2.6);if(!segment)return{available:false,reason:'森林步道被实际建筑或水体阻挡。',route:[]};samples.push(...segment.slice(i===1?0:1));}
 const gates=[3,2].map((i,index)=>{const a=projected[i],b=projected[i-1],distance=horizontal(a,b),after={x:a.x+(b.x-a.x)*3.2/distance,y:a.y,z:a.z+(b.z-a.z)*3.2/distance},checkpoint=line(a,after,environment)?.at(-1);return checkpoint?{id:'forest-vine-'+index,position:copy(a),radius:2.6,hazardRadius:1.9,checkpoint:copy(checkpoint),phaseOffset:index*1.7}:null;});
 if(gates.some(g=>!g))return{available:false,reason:'荧藤后的检查点缺少安全步面。',route:[]};
 return{available:true,route:projected,samples,entry:copy(projected[0]),home:copy(projected.at(-1)),den:copy(projected[0]),tracks:[1,2].map((i,index)=>({id:'forest-track-'+index,position:copy(projected[i]),radius:2.4})),gates,routeLength:projected.slice(1).reduce((s,p,i)=>s+horizontal(p,projected[i]),0)};
}
export function createForestAdventure(time,config={}){
 if(!Number.isFinite(time))throw new TypeError('Forest adventure requires an authoritative clock');
 const layout=config.layout??buildForestAdventureConfig(config),home=layout.home??{x:-274,y:8.82,z:-358};
 return{regionId:'forest',ownerId:config.playerId??null,layout,stage:0,total:TOTAL,phase:PHASES[0],startedAt:time,updatedAt:time,checkpoint:layout.entry?copy(layout.entry):null,observed:[],observation:0,trust:0,offered:false,carryBerry:true,pending:null,gate:0,failures:0,cooldownUntil:time,alarmedUntil:time,reactions:{},shadowUntil:time,notice:layout.available?'观察地面的两组兽踪：松开 Shift，靠近并面向足迹。':layout.reason,beast:{position:copy(home),yaw:Math.PI/2,clip:'idle',clipAt:time,moving:false,waiting:false,affinity:0},_previous:null,_speedSamples:[],_trail:[],_escortDistance:0,_lastStageAt:time,_feedApplied:false,_alarmCount:0};
}
function vineState(state,gate,time,dayMode){const cooled=state.reactions[gate.id]??0;if(time<cooled)return{phase:'cooled',secondsRemaining:cooled-time};const cycle=dayMode==='night'?5.2:6.4,t=((time-state.startedAt+gate.phaseOffset)%cycle+cycle)%cycle;return{phase:t<1.2?'warning':t<2.6?'sweeping':'safe',secondsRemaining:t<1.2?1.2-t:t<2.6?2.6-t:cycle-t};}
function clip(state,name,time){if(state.beast.clip!==name){state.beast.clip=name;state.beast.clipAt=time;}}
function stage(state,value,time){state.stage=value;state.phase=PHASES[value];state._lastStageAt=time;state.observation=0;}
function speed(state,p,time){const samples=state._speedSamples;samples.push({position:copy(p.position),time});while(samples.length>2&&samples[1].time<time-.55)samples.shift();const span=time-samples[0].time;if(span<.25)return Math.hypot(p.velocity?.x||0,p.velocity?.z||0);let distance=0;for(let i=1;i<samples.length;i++)distance+=horizontal(samples[i-1].position,samples[i].position);return distance/span;}
function routeFloor(state,p,environment){const sample=state.layout.samples.reduce((best,q)=>horizontal(q,p)<horizontal(best,p)?q:best,state.layout.samples[0]);return floor({...p,y:sample.y},environment);}
function fail(state,time,message,environment){state.failures++;state.cooldownUntil=time+1.1;state.pending=null;state._previous=null;state._speedSamples=[];state._trail=[];clip(state,'startle',time);state.alarmedUntil=time+1.1;state.notice=message+'；已观察兽踪和通过的藤门保留。';if(state.stage===2&&state.checkpoint)state.beast.position=routeFloor(state,{...state.checkpoint,x:state.checkpoint.x+2.3},environment)??copy(state.checkpoint);return{reason:message,checkpoint:state.checkpoint?copy(state.checkpoint):null,retryAt:state.cooldownUntil};}
function eligible(state,p,time){return p&&isWorldPoint(p.position)&&(!state.ownerId||p.id===state.ownerId)&&normal(p)&&!(p.giantUntil>time);}
function finish(state,time,dayMode,result={}){return{handled:true,stage:state.stage,total:TOTAL,completed:state.stage>=TOTAL,notice:state.notice,...result,snapshot:publicForestAdventure(state,time,dayMode)};}
export function publicForestAdventure(state,time=state.updatedAt,dayMode='day'){
 const targets=[...(state.layout.tracks??[]).map((t,i)=>({...t,kind:'track',active:state.stage===0&&!state.observed.includes(i),completed:state.observed.includes(i),combattable:true,elementReactions:['shadow']})),...(state.layout.gates??[]).map((t,i)=>({...t,kind:'forest-vine',active:state.stage===2&&i===state.gate,completed:i<state.gate,combattable:true,elementReactions:['water','ice'],position:{...t.position,y:t.position.y+.08},hazard:vineState(state,t,time,dayMode)}))];
 return structuredClone({regionId:'forest',available:state.layout.available,reason:state.layout.reason??null,stage:state.stage,total:TOTAL,phase:state.phase,completed:state.stage>=TOTAL,notice:state.notice,observed:state.observed.length,observation:state.observation,trust:state.trust,requiredTrust:dayMode==='night'?3.5:2.5,offered:state.offered,carryBerry:state.carryBerry,gate:state.gate,gates:2,failures:state.failures,cooldownUntil:state.cooldownUntil,alarmedUntil:state.alarmedUntil,shadowRevealed:time<state.shadowUntil,beast:{...state.beast,id:'forest-mossling',height:1.68,templateId:'forest-mossling'},den:state.layout.den??null,checkpoint:state.checkpoint,route:state.layout.route,targets,interaction:state.stage===1&&!state.offered?{id:'forest-offer',name:'递出月莓，让幻兽认识你',position:state.beast.position,radius:3.2}:state.stage===3?{id:'forest-feed',name:'放平手掌，喂食并完成归巢',position:state.beast.position,radius:1.55}:null});
}
export function interactForestAdventure(state,id,player,{time,environment={},dayMode='day'}={}){
 if(!state||!['forest-offer','forest-feed'].includes(id))return{handled:false};const error=message=>({handled:true,error:message});
 if(!Number.isFinite(time)||time<state.updatedAt-.01||time>state.updatedAt+.3)return error('互动时间已变化，请再试一次。');if(!state.layout.available)return error(state.layout.reason);if(!eligible(state,player,time))return error('请恢复正常体型并平稳落地，再来照料幻兽。');if(busy(player,time)||time<state.cooldownUntil)return error('先完成手上的动作，让它看清你的手势。');
 const feed=id==='forest-feed',range=feed?1.55:3.2;if(horizontal(player.position,state.beast.position)>range)return error(feed?'再走近一点，手掌需要真正靠近它的嘴边。':'先慢行靠近幻兽，再递出月莓。');if(feed?state.stage!==3:state.stage!==1||state.offered)return error('请按照当前的照料提示继续。');
 if(feed&&(horizontal(player.position,state.layout.den)>3||horizontal(state.beast.position,state.layout.den)>3))return error('先和幻兽一起回到根巢。');
 const action=createWorldAction(feed?'npc-feed':'npc-offer',time,feed?{windup:.45,active:.9,recovery:.45}:{windup:.45,active:.6,recovery:.35},{id:`${player.id}:forest:${id}:${time}`,actorId:player.id,npcId:'forest-beast',prop:'forest-berry',faceYaw:directionTo(player.position,state.beast.position),origin:copy(player.position),target:{...state.beast.position,y:state.beast.position.y+.95},forestInteraction:id});
 player.action=action;state.pending={actionId:action.id,playerId:player.id,kind:id,effectAt:action.effectAt,endAt:action.endAt,travelEpoch:player.travelEpoch??0,applied:false};state.notice=feed?'手掌放平，让它慢慢吃。':'取出守林人给你的月莓，缓缓递向它。';clip(state,feed?'eat':'sniff',time);
 return{handled:true,notice:state.notice,event:{type:'action',playerId:player.id,action:structuredClone(action)}};
}
export function advanceForestAdventure(state,player,time,{environment={},dayMode='day',elementHits=[]}={}){
 if(!state)return{handled:false};if(!Number.isFinite(time)||time<state.updatedAt)return finish(state,state.updatedAt,dayMode);const raw=time-state.updatedAt,dt=raw>0&&raw<=.3?raw:0;state.updatedAt=time;
 if(player?.action?.kind==='zone-transit'&&player.quest?.active?.regionId==='forest'&&player.quest.active.startedAt===state.startedAt&&(!state.ownerId||player.id===state.ownerId)){
  state.pending=null;state._previous=null;state._trail=[];state.beast.moving=false;state.beast.waiting=false;clip(state,'idle',time);state.notice='已退出森林照料。返回守林人可重新领取，传送将继续。';player.quest.active=null;return finish(state,time,dayMode,{cancelled:true});
 }
 if(!state.layout.available||state.stage>=TOTAL||!player||state.ownerId&&player.id!==state.ownerId)return finish(state,time,dayMode);
 const previous=state._previous,continuous=dt>0&&previous&&(previous.travelEpoch??0)===(player.travelEpoch??0)&&worldDistance(previous.position,player.position)<=(player.mode==='fly'?22:10)*dt+.4;
 state._previous={position:copy(player.position),travelEpoch:player.travelEpoch??0};
 for(const hit of elementHits){if(!hit||typeof hit.targetId!=='string'||!Number.isFinite(hit.at)||Math.abs(time-hit.at)>.35)continue;if(['water','ice'].includes(hit.element)&&state.layout.gates.some(g=>g.id===hit.targetId)){state.reactions[hit.targetId]=Math.max(state.reactions[hit.targetId]??0,time+(hit.element==='ice'?7:4));state.notice=hit.element==='ice'?'寒冰暂时封住了荧藤，可以带它通过。':'水流安抚了发热的荧藤，抓住这个窗口。';}if(hit.element==='shadow'&&state.layout.tracks.some(t=>t.id===hit.targetId)){state.shadowUntil=time+10;state.notice='暗影照出了兽踪边缘，靠近观察即可。';}}
 if(time<state.cooldownUntil)return finish(state,time,dayMode);
 if(state.stage>=2&&(!eligible(state,player,time)||previous&&(previous.travelEpoch??0)!==(player.travelEpoch??0)))return finish(state,time,dayMode,{failure:fail(state,time,'引兽途中请沿地面同行，不用飞行或传送代替',environment)});
 const grounded=eligible(state,player,time),v=grounded?speed(state,player,time):Infinity,near=horizontal(player.position,state.beast.position);
 state.beast.moving=false;state.beast.waiting=false;
 const pending=state.pending;
 if(pending){
  const range=pending.kind==='forest-feed'?1.55:3.2;
  if(!grounded||!pending.applied&&(player.action?.id!==pending.actionId||player.action?.cancelled)||(player.travelEpoch??0)!==pending.travelEpoch||near>range+.03){state.pending=null;clip(state,'idle',time);state.notice='它收回了头。慢慢靠近，再试着递给它。';}
  else if(!pending.applied&&time>=pending.effectAt&&time<=pending.effectAt+.3){pending.applied=true;player.action.forestContactApplied=true;if(pending.kind==='forest-offer'){state.offered=true;state.notice='它闻到了月莓。松开 Shift，在它身边慢行或停步，让它安心。';}else state._feedApplied=true;}
  else if(!pending.applied&&time>pending.effectAt+.3){state.pending=null;clip(state,'idle',time);state.notice='这次递食没有实际接触，请再试一次。';}
  if(state.pending&&time>=pending.endAt){state.pending=null;if(state._feedApplied){stage(state,4,time);state.carryBerry=false;clip(state,'celebrate',time);state.notice='苔角灵兽安心归巢！返回守林人领取森林印记。';return finish(state,time,dayMode);}}
 }
 if(state.stage===0){
  const index=state.observed.length,target=state.layout.tracks[index];if(target&&grounded&&v<=4.5&&horizontal(player.position,target.position)<=target.radius&&continuous){const look=worldLookDirection(player.yaw||0,0),dx=target.position.x-player.position.x,dz=target.position.z-player.position.z,d=Math.hypot(dx,dz),facing=d<.65||(look.x*dx+look.z*dz)/d>.35;if(facing){state.observation+=dt;if(state.observation>=1.1){state.observed.push(index);state.observation=0;state.notice=index===0?'发现苔光爪印，继续沿步道寻找第二组。':'两组兽踪吻合。前方就是苔角灵兽，慢行靠近并递出月莓。';if(index===1)stage(state,1,time);}}else state.observation=Math.max(0,state.observation-dt);}else state.observation=Math.max(0,state.observation-dt*.6);
 }else if(state.stage===1&&state.offered){
  if(v>5.8&&near<9){state.alarmedUntil=time+1.4;state.trust=Math.max(0,state.trust-.65*dt);clip(state,'startle',time);state.notice='跑得太快会惊动它。松开 Shift，停一小会儿。';}
  else if(grounded&&continuous&&near<5.2&&near>.65&&time>=state.alarmedUntil){state.trust+=dt;clip(state,'sniff',time);state.beast.yaw=directionTo(state.beast.position,player.position);if(state.trust>=(dayMode==='night'?3.5:2.5)){stage(state,2,time);state.checkpoint=copy(state.layout.home);state._trail=[copy(player.position)];state.notice='它愿意跟着你了！向根巢慢行，经过两道荧藤；绿色时通过，橙色预警时等待。';}}
 }else if(state.stage===2){
  if(v>5.8&&near<10){state.alarmedUntil=time+1.4;state.notice='它被奔跑惊动了。松开 Shift，等它重新跟上。';clip(state,'startle',time);}
  state.beast.waiting=near>11||time<state.alarmedUntil;const nextGate=state.layout.gates[state.gate],hazard=nextGate&&vineState(state,nextGate,time,dayMode);
  if(nextGate&&hazard.phase==='sweeping'&&horizontal(player.position,nextGate.position)<nextGate.hazardRadius&&Math.abs(player.position.y-nextGate.position.y)<1.2)return finish(state,time,dayMode,{failure:fail(state,time,'荧藤伸出了枝条，请等绿色窗口，或用水与冰安抚',environment)});
  if(continuous){const last=state._trail.at(-1);if(!last||horizontal(last,player.position)>.25)state._trail.push(copy(player.position));while(state._trail.length>240)state._trail.shift();state._escortDistance+=horizontal(previous.position,player.position);}
  if(!state.beast.waiting&&dt){while(state._trail.length>1&&horizontal(state.beast.position,state._trail[0])<.35)state._trail.shift();const target=state._trail[0]??player.position,d=horizontal(state.beast.position,target),distance=Math.min(d,3.3*dt,Math.max(0,near-2.25));if(distance>.001){const n={x:(target.x-state.beast.position.x)/d,z:(target.z-state.beast.position.z)/d},q=routeFloor(state,{x:state.beast.position.x+n.x*distance,y:state.beast.position.y,z:state.beast.position.z+n.z*distance},environment),current=routeFloor(state,state.beast.position,environment),r=q&&current&&resolveWorldStep(current,q,{...environment,radius:.36,bodyHeight:1.4});if(r&&!r.blocked&&r.mode==='walk'){state.beast.position=copy(r.position);state.beast.yaw=directionTo(state.beast.position,target);state.beast.moving=true;clip(state,'walk',time);}}}
  if(!state.beast.moving&&time>=state.alarmedUntil)clip(state,'idle',time);
  if(nextGate&&continuous&&hazard.phase!=='sweeping'){const a=state.layout.home,b=state.layout.den,nx=(b.x-a.x)/(horizontal(a,b)||1),nz=(b.z-a.z)/(horizontal(a,b)||1),signed=p=>(p.x-nextGate.position.x)*nx+(p.z-nextGate.position.z)*nz;if(signed(player.position)>2.2&&signed(state.beast.position)>.1&&near<6&&horizontal(state.beast.position,nextGate.position)<7){state.gate++;state.checkpoint=copy(nextGate.checkpoint);state.notice=`荧藤 ${state.gate}/2 已通过，幻兽已经跟上。`;}}
  if(state.gate>=2&&state._escortDistance>=20&&horizontal(player.position,state.layout.den)<3&&horizontal(state.beast.position,state.layout.den)<3){stage(state,3,time);state.notice='回到根巢了。走近幻兽，按 E 放平手掌喂食，完成照料。';clip(state,'sniff',time);}
 }else if(state.stage===3&&!state.pending){clip(state,'sniff',time);state.beast.yaw=directionTo(state.beast.position,player.position);}
 state.beast.affinity=clamp(state.trust/(dayMode==='night'?3.5:2.5),0,1);return finish(state,time,dayMode);
}
