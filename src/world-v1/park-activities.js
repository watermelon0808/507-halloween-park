import {createWorldAction,isWorldPoint,worldDistance} from './game-rules.js';
import {getParadePose,getParadeState,sampleParadeRoute,PARADE_ROUTE_LENGTH,WORLD_PARADE} from './parade-rules.js';

const REGIONS=['sky','ocean','underground','forest','academy','ancient','anime'];
const DEFAULT_PADS=[[-42,6,-237],[-8,6,-237]];
const point=value=>Array.isArray(value)?{x:value[0],y:value[1],z:value[2]}:value;
const horizontal=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const playersOf=players=>players instanceof Map?players:new Map((Array.isArray(players)?players:[]).filter(p=>p&&typeof p.id==='string').map(p=>[p.id,p]));
const walking=(p,time)=>p&&isWorldPoint(p.position)&&p.mode==='walk'&&p.grounded!==false&&!p.ride&&!p.fishing&&!(p.giantUntil>time);
const busy=(p,time)=>p.action&&time<p.action.endAt;
const reward=(p,id)=>{if(!Array.isArray(p.souvenirs))p.souvenirs=[];if(p.souvenirs.includes(id))return false;p.souvenirs.push(id);return true;};
const notice=(result,playerId,text)=>result.notices.push({playerId,text});

function padsFrom(config){
 const source=config.duetPads??DEFAULT_PADS;
 if(!Array.isArray(source)||source.length!==2)throw new TypeError('Exactly two duet pads are required');
 const pads=source.map((raw,i)=>{
  const position=point(raw?.position??raw),contact=point(raw?.contactPosition??(isWorldPoint(position)?{...position,y:position.y+1.15}:null));
  if(!isWorldPoint(position)||!isWorldPoint(contact))throw new TypeError('Duet pad positions must be finite world points');
  return{id:raw.id??(i?'lake-duet-right':'lake-duet-left'),role:'duet-bell',position:{...position},contactPosition:{...contact},radius:1.8};
 });
 if(pads[0].id===pads[1].id||pads.some(p=>typeof p.id!=='string'||!p.id.length)||worldDistance(pads[0].position,pads[1].position)<5)throw new TypeError('Duet pads must have unique ids and be at least five metres apart');
 return pads;
}

/** Server-owned state. Never accept this structure, souvenirs or quest stamps
 * from a client message. Only publicParkActivities() is a network snapshot. */
export function createParkActivities(time,config={}){
 if(!Number.isFinite(time))throw new TypeError('A finite server clock is required');
 const photoPosition=point(config.paradePhotoSpot??[0,4,38]);if(!isWorldPoint(photoPosition))throw new TypeError('Invalid parade photo spot');
 const state={updatedAt:time,config:{duetPads:padsFrom(config),paradePhotoSpot:{...photoPosition}},duet:{phase:'waiting',round:0,owners:[null,null],hits:[null,null],pulseAt:[null,null],pending:[],beatAt:null,lastBeatAt:null,windowEnd:null,readyAt:time,completedAt:null,prompt:'两位同学各到一台钟旁，按 E 准备合奏。'},parade:{show:null,present:false,cancelled:false,visits:new Map(),rewardedShows:new Set(),photo:{phase:'closed',members:new Set(),endAt:null,lastShot:null,serial:0}},snapshot:null};
 refreshSnapshot(state,time);return state;
}

function resetDuetRound(duet,time,{progress=false}={}){
 duet.hits=[null,null];duet.pending=[];duet.beatAt=duet.windowEnd=null;duet.readyAt=time;
 if(progress){duet.round=0;duet.completedAt=null;}
 duet.phase='waiting';
}

function refreshSnapshot(state,time){
 const d=state.duet,p=state.parade,phase=getParadeState(p.show,time),photo=p.photo;
 state.snapshot={time,duet:{id:'lake-duet',name:'双人共鸣钟',phase:d.phase,round:d.round,rounds:3,beatAt:d.beatAt,lastBeatAt:d.lastBeatAt,windowEnd:d.windowEnd,readyAt:d.readyAt,prompt:d.prompt,pads:state.config.duetPads.map((pad,i)=>({...pad,position:{...pad.position},contactPosition:{...pad.contactPosition},occupied:!!d.owners[i],active:d.pulseAt[i]!==null&&time-d.pulseAt[i]<.7,waitingForReply:d.hits[i]!==null,hitAt:d.pulseAt[i]}))},parade:{showId:p.show?.id??null,phase:p.cancelled?'cancelled':phase?.phase??'unavailable',canJoin:p.present&&!p.cancelled&&!!phase?.active,participants:[...p.visits.values()].filter(v=>v.active).length,requiredFollowSeconds:20,requiredRouteStages:2,photo:{id:'parade-photo',position:{...state.config.paradePhotoSpot},radius:3.5,phase:photo.phase,countdownEndAt:photo.endAt,participantCount:photo.members.size,lastShot:photo.lastShot?{...photo.lastShot}:null}}};
}

export function publicParkActivities(state){return structuredClone(state.snapshot);}

/** Pure display derivation. This function never grants a stamp or souvenir. */
export function getVisitorProgress(player){
 const completed=Array.isArray(player?.quest?.completed)?player.quest.completed:[],stamps=REGIONS.filter(id=>completed.includes(id)),souvenirs=Array.isArray(player?.souvenirs)?player.souvenirs:[];
 const labels={'lake-duet':'湖畔合奏','parade-visit':'巡游同行','parade-photo':'巡游留影','parade-photo-group':'巡游同框'},badges=Object.entries(labels).filter(([id])=>souvenirs.includes(id)).map(([id,name])=>({id,name})),titles=[];
 if(stamps.length>=3)titles.push('七域探游者');if(souvenirs.includes('lake-duet'))titles.push('湖畔合奏者');if(souvenirs.includes('parade-photo-group'))titles.push('百鬼同行者');if(stamps.length===7)titles.push('七域夜游大师');
 return{stampCount:stamps.length,stampTotal:7,stamps,badges,title:titles.at(-1)??'初访游园者',titles,unlocks:stamps.length>=3?['firefly-trail']:[]};
}

function authoritativePlayer(players,player){return player&&typeof player.id==='string'&&players.get(player.id)===player&&isWorldPoint(player.position);}
function cancelDuet(state,players,time,result){
 const d=state.duet;let released=false;
 d.owners.forEach((id,i)=>{if(!id)return;const p=players.get(id);if(!walking(p,time)||worldDistance(p.position,state.config.duetPads[i].position)>2.4){d.owners[i]=null;released=true;}});
 if(released){resetDuetRound(d,time,{progress:true});d.prompt='台位已释放，请两位同学重新合奏。';for(const id of d.owners)if(id)notice(result,id,d.prompt);}
}

function advanceDuet(state,players,time,result){
 const d=state.duet;cancelDuet(state,players,time,result);
 const pending=d.pending;d.pending=[];
 for(const strike of pending){
  if(time<strike.effectAt){d.pending.push(strike);continue;}
  const p=players.get(strike.playerId),pad=state.config.duetPads[strike.padIndex];
  if(!walking(p,time)||d.owners[strike.padIndex]!==p.id||p.action?.id!==strike.actionId||time>strike.effectAt+.30||worldDistance(p.position,pad.position)>pad.radius)continue;
  p.action.parkActivityApplied=true;d.hits[strike.padIndex]=strike.effectAt;d.pulseAt[strike.padIndex]=strike.effectAt;d.lastBeatAt=strike.effectAt;
  if(d.beatAt===null){d.beatAt=strike.effectAt;d.windowEnd=d.beatAt+1.2;d.phase='playing';d.prompt=`第 ${d.round+1} 轮：另一台请在 1.2 秒内接上。`;}
  if(d.hits.every(t=>t!==null)&&d.owners[0]!==d.owners[1]){
   if(Math.abs(d.hits[0]-d.hits[1])>1.2+.000001)continue;
   d.round++;d.readyAt=Math.max(time,strike.endAt,...pending.map(s=>s.endAt));d.beatAt=d.windowEnd=null;d.hits=[null,null];d.pending=[];
   if(d.round===3){d.phase='completed';d.completedAt=time;d.prompt='三轮共鸣完成，湖畔合奏印记已收入护照。';for(const id of d.owners){const member=players.get(id);if(member){reward(member,'lake-duet');notice(result,id,d.prompt);}}result.events.push({type:'park-duet-complete',at:time});}
   else{d.phase='between';d.prompt=`第 ${d.round}／3 轮完成，准备下一轮。`;for(const id of d.owners)notice(result,id,d.prompt);}
  }
 }
 if(d.windowEnd!==null&&time>d.windowEnd+.000001){resetDuetRound(d,time);d.phase='retry';d.prompt=`第 ${d.round+1} 轮没接上，再一起试一次。`;for(const id of d.owners)if(id)notice(result,id,d.prompt);}
}

// A fixed polyline derived from the real parade route, used only to measure
// a visitor's progress. No renderer positions or client-reported checkpoints.
const ROUTE=Array.from({length:129},(_,i)=>sampleParadeRoute(i/128));
function projectRoute(position){
 let best=Infinity,progress=0;
 for(let i=0;i<128;i++){
  const a=ROUTE[i].position,b=ROUTE[i+1].position,dx=b.x-a.x,dz=b.z-a.z,length2=dx*dx+dz*dz,t=Math.max(0,Math.min(1,((position.x-a.x)*dx+(position.z-a.z)*dz)/Math.max(1e-9,length2))),distance=(position.x-a.x-dx*t)**2+(position.z-a.z-dz*t)**2;
  if(distance<best){best=distance;progress=(i+t)/128;}
 }return{progress:progress%1,distance:Math.sqrt(best)};
}
function paradeNear(parade,time,position){
 if(!getParadeState(parade,time)?.active)return false;
 for(let i=0;i<WORLD_PARADE.participantCount;i+=4){const pose=getParadePose(parade,i,time);if(pose&&horizontal(position,pose.position)<8&&Math.abs(position.y-pose.groundHeight)<3)return true;}
 const last=getParadePose(parade,WORLD_PARADE.participantCount-1,time);return !!last&&horizontal(position,last.position)<8&&Math.abs(position.y-last.groundHeight)<3;
}
function syncParade(state,parade,time,players){
 const p=state.parade;
 p.present=!!parade;
 if(parade&&typeof parade.id==='string'&&Number.isFinite(parade.startAt)&&p.show?.id!==parade.id){
  for(const [id,visit]of p.visits){const player=players.get(id);if(player?.paradeVisit)player.paradeVisit.active=false;visit.active=false;}
  for(const id of p.photo.members){const player=players.get(id);if(player?.paradePhoto)player.paradePhoto.active=false;}
  p.show={...parade};p.cancelled=false;p.visits.clear();p.photo={phase:'closed',members:new Set(),endAt:null,lastShot:null,serial:0};
 }
 const phase=getParadeState(p.show,time),photo=p.photo;
 // Retain a short, visible final photo opportunity after the server removes
 // the expired parade event. Cancelling a show early closes it immediately.
 const naturalEnd=p.show&&time>=p.show.startAt+WORLD_PARADE.duration;
 if(p.show&&!parade&&!naturalEnd)p.cancelled=true;
 const photoAllowed=p.show&&!p.cancelled&&(phase?.phase==='finale'||naturalEnd&&time<p.show.startAt+WORLD_PARADE.duration+45)&&(!parade?naturalEnd:true);
 if(photoAllowed&&photo.phase==='closed')photo.phase='available';
 if(!photoAllowed){for(const id of photo.members){const player=players.get(id);if(player?.paradePhoto)player.paradePhoto.active=false;}photo.phase='closed';photo.members.clear();photo.endAt=null;}
 return {phase,active:!!parade&&!p.cancelled&&!!phase?.active,photoAllowed};
}
function syncVisit(player,visit){player.paradeVisit={showId:visit.showId,active:visit.active,paused:visit.paused,followSeconds:Math.round(visit.seconds*10)/10,requiredSeconds:20,routeStages:visit.stages.size,requiredRouteStages:2,completed:visit.rewarded};}

function advanceParade(state,players,parade,time,result){
 const p=state.parade,{active,photoAllowed}=syncParade(state,parade,time,players),show=p.show;
 for(const[id,visit]of p.visits){
  const player=players.get(id);if(!player){p.visits.delete(id);p.photo.members.delete(id);continue;}
  const dt=time-visit.lastAt,position=player.position,distance=isWorldPoint(position)?horizontal(position,visit.position):Infinity,project=isWorldPoint(position)?projectRoute(position):null;
  const near=active&&walking(player,time)&&paradeNear(show,time,position),continuous=dt>0&&dt<=.30&&distance>=.01&&distance<=Math.max(.8,dt*12)&&Math.abs(position.y-visit.position.y)<1;
  let along=project?project.progress-visit.progress:0;if(along>.5)along-=1;if(along<-.5)along+=1;along*=PARADE_ROUTE_LENGTH;
  const follows=visit.active&&near&&continuous&&Math.abs(along)<=distance*1.8+1;
  visit.paused=!follows;
  if(follows){visit.seconds+=dt;visit.netDistance+=along;visit.maxDistance=Math.max(visit.maxDistance,Math.abs(visit.netDistance));visit.stages.add(Math.min(7,Math.floor(project.progress*8)));}
  visit.lastAt=time;if(isWorldPoint(position))visit.position={...position};if(project)visit.progress=project.progress;
  if(!active)visit.active=false;
  const key=show?.id+':'+id;
  if(!visit.rewarded&&visit.seconds>=20-.00001&&visit.stages.size>=2&&visit.maxDistance>=24&&!p.rewardedShows.has(key)){
   visit.rewarded=true;p.rewardedShows.add(key);if(p.rewardedShows.size>256)p.rewardedShows.delete(p.rewardedShows.values().next().value);reward(player,'parade-visit');player.lastParadeRewardShow=show.id;notice(result,id,'巡游同行完成，同行印记已收入护照。');result.events.push({type:'park-parade-follow-complete',playerId:id,showId:show.id,at:time});
  }
  syncVisit(player,visit);
 }
 const photo=p.photo;
 for(const id of [...photo.members]){const player=players.get(id);if(!walking(player,time)||worldDistance(player.position,state.config.paradePhotoSpot)>3.5){photo.members.delete(id);if(player?.paradePhoto)player.paradePhoto.active=false;}}
 if(photo.phase==='countdown'&&!photo.members.size){photo.phase=photoAllowed?'available':'closed';photo.endAt=null;}
 if(photo.phase==='countdown'&&time>=photo.endAt){
  const count=photo.members.size,group=count>=2,at=photo.endAt;photo.phase='complete';photo.lastShot={id:show.id+':photo:'+photo.serial,at,participantCount:count,group};photo.endAt=null;
  for(const id of photo.members){const player=players.get(id);reward(player,'parade-photo');if(group)reward(player,'parade-photo-group');player.paradePhoto={active:false,showId:show.id,photoId:photo.lastShot.id,collectedAt:time,group,participantCount:count};notice(result,id,group?'巡游合照完成，同框纪念已收入护照。':'巡游留影完成，单人照片已收入护照。');}
  result.events.push({type:'park-parade-photo',...photo.lastShot});photo.members.clear();
 }
}

/** Mutates server-owned activity/player objects. The caller must pass current
 * authoritative Map values AFTER movement and BEFORE broadcasting a snapshot. */
export function advanceParkActivities(state,{time,players,parade=null,dayMode,environment={}}={}){
 const result={notices:[],events:[]};if(!Number.isFinite(time)||time<state.updatedAt)return result;
 const visitors=playersOf(players);state.updatedAt=time;advanceDuet(state,visitors,time,result);advanceParade(state,visitors,(dayMode??environment.dayMode)==='day'?null:parade,time,result);refreshSnapshot(state,time);return result;
}

export function interactParkActivity(state,id,player,{time,players,parade=null,dayMode,environment={}}={}){
 const padIndex=state.config.duetPads.findIndex(p=>p.id===id),known=padIndex>=0||['lake-duet','parade-join','parade-leave','parade-photo','parade-photo-cancel'].includes(id);
 if(!known)return{handled:false};
 const fail=error=>({handled:true,error}),visitors=playersOf(players);
 if(!Number.isFinite(time)||time<state.updatedAt||!authoritativePlayer(visitors,player))return fail('活动状态已变化，请稍后再试。');
 if(id==='parade-leave'){const visit=state.parade.visits.get(player.id);if(visit)visit.active=false;if(player.paradeVisit)player.paradeVisit.active=false;refreshSnapshot(state,time);return{handled:true,notice:'已退出巡游同行，可继续自由游园。'};}
 if(id==='parade-photo-cancel'){state.parade.photo.members.delete(player.id);if(player.paradePhoto)player.paradePhoto.active=false;if(!state.parade.photo.members.size&&state.parade.photo.phase==='countdown'){state.parade.photo.phase='available';state.parade.photo.endAt=null;}refreshSnapshot(state,time);return{handled:true,notice:'已离开合照，镜头保持自由。'};}
 if(!walking(player,time))return fail('请先在地面落稳、收起钓竿并恢复正常体型。');
 if(busy(player,time))return fail('请等当前动作结束，再按 E。');
 let result;
 if(padIndex>=0||id==='lake-duet'){
  const index=padIndex>=0?padIndex:state.config.duetPads.findIndex(p=>worldDistance(player.position,p.position)<=p.radius),pad=state.config.duetPads[index],d=state.duet;
  if(!pad||worldDistance(player.position,pad.position)>pad.radius)return fail('请走到其中一台共鸣钟的 1.8 米内。');
  if(d.phase==='completed'){if(time<d.completedAt+3)return{handled:true,notice:d.prompt};resetDuetRound(d,time,{progress:true});d.owners=[null,null];}
  if(d.windowEnd!==null&&time>d.windowEnd&&!d.pending.some(s=>s.effectAt<=d.windowEnd&&time<=s.effectAt+.30)){resetDuetRound(d,time);d.phase='retry';}
  if(time<d.readyAt)return fail('请等这一轮动作收好，再敲下一轮。');
  if(d.owners[1-index]===player.id)return fail('另一台钟需要另一位同学，不能一个人换台完成。');
  if(d.owners[index]&&d.owners[index]!==player.id)return fail('这台钟已有同学，请到另一台或等台位空出。');
  if(d.hits[index]!==null||d.pending.some(s=>s.padIndex===index))return fail('这一轮已经敲过，请等另一台钟回应。');
  d.owners[index]=player.id;player.action=createWorldAction('contact',time,{windup:.3,active:.25,recovery:.3},{id:player.id+':duet:'+time,actorId:player.id,activityId:'lake-duet',padId:pad.id,origin:{...player.position},target:{...pad.contactPosition}});
  d.pending.push({playerId:player.id,padIndex:index,actionId:player.action.id,effectAt:player.action.effectAt,endAt:player.action.endAt});d.phase='preparing';d.prompt=d.owners.every(Boolean)?'准备敲钟，手部触到钟面后计入本轮。':'已站好，邀请另一位同学到另一台钟旁。';
  result={handled:true,notice:d.prompt,event:{type:'action',playerId:player.id,action:structuredClone(player.action)}};
 }else if(id==='parade-join'){
  if((dayMode??environment.dayMode)==='day')return fail('巡游同行只在夜游巡游期间开放。');
  if(!getParadeState(parade,time)?.active||!paradeNear(parade,time,player.position))return fail('请在巡游出发后走到队伍 8 米内，再按 E 加入。');
  syncParade(state,parade,time,visitors);const existing=state.parade.visits.get(player.id);
  if(existing?.active)return{handled:true,notice:'已在同行中，跟随队伍经过两段路线并步行至少 20 秒。'};
  const projection=projectRoute(player.position),visit=existing??{showId:parade.id,seconds:0,stages:new Set(),netDistance:0,maxDistance:0,rewarded:state.parade.rewardedShows.has(parade.id+':'+player.id)};
  Object.assign(visit,{active:true,paused:true,lastAt:time,position:{...player.position},progress:projection.progress});state.parade.visits.set(player.id,visit);syncVisit(player,visit);result={handled:true,notice:'已加入巡游同行。跟上队伍，护照会显示真实同行进度。'};
 }else if(id==='parade-photo'){
  const {photoAllowed}=syncParade(state,parade,time,visitors),photo=state.parade.photo;
  if((dayMode??environment.dayMode)==='day'||!photoAllowed)return fail('请等巡游尾声，到主街合照点留影。');
  if(worldDistance(player.position,state.config.paradePhotoSpot)>3.5)return fail('请走到巡游合照点的 3.5 米内。');
  if(photo.phase!=='countdown'&&time+5>state.parade.show.startAt+WORLD_PARADE.duration+45)return fail('本场留影即将收场，请参加下一场巡游合照。');
  if(photo.phase==='complete'){photo.phase='available';photo.members.clear();}
  photo.members.add(player.id);player.paradePhoto={active:true,showId:state.parade.show.id};
  if(photo.phase!=='countdown'){photo.phase='countdown';photo.endAt=time+5;photo.serial++;}
  result={handled:true,notice:'已站入合照，五秒倒计时中；可自由转动镜头，走开或再次选择取消。'};
 }
 refreshSnapshot(state,time);return result??fail('活动暂不可用。');
}
