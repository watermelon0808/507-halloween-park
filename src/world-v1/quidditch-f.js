import {createWorldAction,createWorldPlayer,startWorldAction,advanceWorldPlayer,worldLookDirection,worldDistance,isWorldPoint,getWorldSurface,resolveWorldStep,traceWorldRay} from './game-rules.js';

export const QUIDDITCH_F_RULES=Object.freeze({duration:300,countdown:8,goalScore:10,snitchScore:50,ballRadius:.27,ballSpeed:32,passSpeed:23,gravity:2.4,reach:2.5,stealReach:2.7,snitchReach:2.1,snitchAfter:25,botCatchAfter:90});
const TEAMS=['amber','violet'],sign=t=>t==='amber'?1:-1;
const clone=v=>structuredClone(v),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const add=(a,b)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z}),sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const scale=(a,n)=>({x:a.x*n,y:a.y*n,z:a.z*n}),dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const norm=a=>{const n=Math.hypot(a.x,a.y,a.z);return n>.00001?scale(a,1/n):{x:0,y:0,z:-1};};
const busy=(s,t)=>s.action&&t<s.action.endAt;
const notice=(text,events=[])=>({handled:true,notice:text,events}),error=text=>({handled:true,error:text,events:[]});
const phase=(a,t)=>!a?'idle':t<a.effectAt?'windup':t<a.recoverAt?'contact':t<a.endAt?'recovery':'idle';
const airborne=p=>p.mode==='fly'&&!p.ride&&p.giantUntil<=p.updatedAt;
function clearSegment(a,b,environment){const n=worldDistance(a,b);return !n||!traceWorldRay(a,norm(sub(b,a)),Math.min(60,n),environment);}
function segmentDistance(p,a,b){const d=sub(b,a),t=clamp(dot(sub(p,a),d)/(dot(d,d)||1),0,1);return worldDistance(p,add(a,scale(d,t)));}

export function buildQuidditchFConfig({environment={},layout}={}){
 const c=layout?.field?.center??{x:-80,y:34,z:-590};
 const landing=layout?.landing??{x:-140,y:10.045,z:-654},floor=getWorldSurface({...landing,y:landing.y+.65},environment);
 const config={available:true,center:{...c},halfLength:54,halfWidth:30,minY:24,maxY:54,landing:{...landing,y:floor?.height??landing.y},referee:{x:landing.x-2,y:floor?.height??landing.y,z:landing.z-2},entryGate:{x:c.x-57,y:c.y-3,z:c.z-34},refereeId:'academy-quidditch',goals:[],botCastIds:['harry','ron','hermione','luna','mcgonagall','snape']};
 for(const team of TEAMS)for(let i=0;i<3;i++)config.goals.push({id:`quidditch-goal-${team}-${i}`,team,position:{x:c.x-sign(team)*45,y:c.y+(i-1)*4,z:c.z+(i-1)*13},radius:3,normal:{x:-sign(team),y:0,z:0}});
 if(!floor||resolveWorldStep(config.landing,config.landing,environment).blocked)return{...config,available:false,reason:'报名坪没有连续安全步面。'};
 for(const x of[-48,-24,0,24,48])for(const z of[-24,0,24])for(const y of[24,34,48]){
  const p={x:c.x+x,y,z:c.z+z};if(resolveWorldStep(p,p,{...environment,mode:'fly'}).blocked)return{...config,available:false,reason:'镜湖飞行赛场被现有建筑占用。'};
 }
 return config;
}
export function isInQuidditchF(p,c,margin=0){return isWorldPoint(p)&&Math.abs(p.x-c.center.x)<=c.halfLength-margin&&Math.abs(p.z-c.center.z)<=c.halfWidth-margin&&p.y>=c.minY&&p.y<=c.maxY;}
export function getQuidditchFSnitch(c,elapsed){
 const t=Math.max(0,elapsed),speedPhase=.52+.28*Math.sin(t*.043),u=t*.21;
 return{x:c.center.x+Math.sin(u)*35,y:c.center.y+4+Math.sin(t*.49)*6,z:c.center.z+Math.sin(u*1.71+.8)*20*speedPhase};
}
export function getQuidditchFHand(slot,time=0){
 const a=slot.action,u=a?clamp((time-a.startAt)/(a.endAt-a.startAt),0,1):0,reach=a&&['reach','steal','catch-snitch'].includes(a.operation)?Math.sin(u*Math.PI)*.55:0;
 const yaw=slot.aimYaw??slot.yaw??0,c=Math.cos(yaw),s=Math.sin(yaw),local={x:.28,y:1.20,z:-.36-reach};
 return{x:slot.position.x+c*local.x+s*local.z,y:slot.position.y+local.y,z:slot.position.z-s*local.x+c*local.z};
}
function resetBall(s,time,serveTeam=null){s.quaffle={ownerId:null,position:{...s.config.center,x:s.config.center.x-(serveTeam?sign(serveTeam)*28:0)},velocity:{x:0,y:0,z:0},freeAt:time+1.2,lastThrow:null,possessedAt:0,serveTeam};}
function resetBot(s,slot,time,position){
 const i=s.slots.indexOf(slot),base=s.config.landing,p=position??{x:base.x+(i%3-1)*1.1,y:base.y,z:base.z+(Math.floor(i/3)-.5)*1.1};
 slot.body=createWorldPlayer('quidditch-bot:'+slot.id,slot.name,time,p);if(position&&isInQuidditchF(position,s.config)){slot.body.mode='fly';slot.body.grounded=false;slot.tookOff=true;}slot.pending=null;slot.action=null;slot.launchRequested=!!position;slot.passedEntry=!!position;slot.returnedGate=false;slot.mode=slot.body.mode;
}
export function createQuidditchF(time,{config,environment={}}={}){
 if(!Number.isFinite(time))throw new TypeError('A finite authority clock is required');
 const s={kind:'quidditch-f',id:`quidditch-f:${time}`,config:clone(config??buildQuidditchFConfig({environment})),status:'lobby',captainId:null,startAt:null,endAt:null,finishedAt:null,winner:null,result:null,scores:{amber:0,violet:0},slots:[],lastTick:time,log:[],serial:0,snitch:null};
 for(const team of TEAMS)for(let i=0;i<3;i++){
  const index=s.slots.length,castId=s.config.botCastIds[index];s.slots.push({id:`${team}-${i}`,team,role:i?'chaser':'seeker',playerId:null,npc:true,castId,name:castId,position:{...s.config.landing},yaw:0,aimYaw:0,aimPitch:0,mode:'walk',entered:false,tookOff:false,landed:false,action:null,pending:null,readyAt:0,claimed:false,outsideAt:null,lastValid:null,joinedAt:time});
 }
 for(const slot of s.slots)resetBot(s,slot,time);resetBall(s,time);s.snitch=getQuidditchFSnitch(s.config,0);return s;
}
function member(s,id){return s.slots.find(r=>r.playerId===id);}
function syncHuman(slot,p,time){
 slot.position={...p.position};slot.yaw=p.yaw??0;slot.aimYaw=p.aimYaw??p.yaw??0;slot.aimPitch=p.aimPitch??p.pitch??0;slot.mode=p.mode;slot.velocity={...p.velocity};
 if(p.action?.kind==='broom-takeoff')slot.takeoffId=p.action.id;
 if(slot.takeoffId&&airborne(p))slot.tookOff=true;
 if(p.action?.kind==='broom-land')slot.landingId=p.action.id;
 if(slot.tookOff&&slot.landingId&&p.mode==='walk'&&p.grounded&&time>=p.action?.effectAt)slot.landed=true;
 if(slot.tookOff&&slot.landingId&&p.mode==='walk'&&p.grounded&&!p.action)slot.landed=true;
}
function record(s,kind,time,details={}){const e={id:`${s.id}:${++s.serial}`,kind,time,...details};s.log=[...s.log.slice(-11),e];return e;}
function releaseMembership(p){if(p)p.quidditch=null;}
function leave(s,p,time,disconnected=false){
 const slot=member(s,p.id);if(!slot)return error('你还没有加入本场飞行赛。');
 if(s.quaffle.ownerId===slot.id){s.quaffle.ownerId=null;s.quaffle.position=getQuidditchFHand(slot,time);s.quaffle.velocity={x:0,y:0,z:0};s.quaffle.freeAt=time+.35;}
 const position=slot.entered&&isInQuidditchF(slot.position,s.config)?{...slot.position}:null;Object.assign(slot,{playerId:null,npc:true,name:slot.castId,entered:!!position,claimed:false,readyAt:time+.5});resetBot(s,slot,time,position);
 if(s.captainId===p.id)s.captainId=s.slots.find(r=>!r.npc)?.playerId??null;releaseMembership(p);
 return notice(disconnected?'同学断线，替补已接管同一位置。':'已退出本场；可飞回岸边降落坪，按 F 平稳降落。',[record(s,'leave',time,{playerId:p.id,slotId:slot.id})]);
}
function schedule(s,slot,operation,time){
 const phases=operation==='throw'||operation==='pass'?{windup:.36,active:.13,recovery:.32}:operation==='catch-snitch'?{windup:.22,active:.30,recovery:.34}:operation==='steal'?{windup:.26,active:.12,recovery:.4}:{windup:.16,active:.60,recovery:.25};
 slot.action=createWorldAction('quidditch-'+operation,time,phases,{id:`${slot.id}:${++s.serial}`,operation,actorId:slot.playerId??slot.id});slot.pending={operation,contactDone:false};slot.readyAt=slot.action.endAt+.08;
}
export function commandQuidditchF(s,p,command,time,{players=new Map(),environment={}}={}){
 if(!s||!p||!Number.isFinite(time)||time<s.lastTick-.1)return error('比赛操作时间无效。');
 if(!s.config.available)return error(s.config.reason??'球场尚未开放。');
 const action=command?.action;let slot=member(s,p.id);
 if(action==='leave')return leave(s,p,time);
 if(action==='join'){
  if(slot)return notice('你已在队内，直接骑扫帚飞入球场。');
  if(worldDistance(p.position,s.config.referee)>4.5||p.mode!=='walk'||!p.grounded)return error('先在岸边步行靠近飞行赛裁判报名。');
  const team=command.team??TEAMS.reduce((a,b)=>s.slots.filter(r=>!r.npc&&r.team===a).length<=s.slots.filter(r=>!r.npc&&r.team===b).length?a:b),role=command.role??'chaser';
  if(!TEAMS.includes(team)||!['chaser','seeker'].includes(role))return error('每队一名找球手、两名攻守手，请选择空位。');
  slot=s.slots.find(r=>r.team===team&&r.role===role&&r.npc);if(!slot)return error('所选位置已由同学占用。');
  Object.assign(slot,{playerId:p.id,npc:false,name:p.name??'游园同学',entered:false,tookOff:false,landed:false,takeoffId:null,landingId:null,claimed:false,action:null,pending:null,joinedAt:time,outsideAt:null});syncHuman(slot,p,time);s.captainId??=p.id;
  publishSelf(s,p,slot,time);return notice('报名成功。按 F 骑扫帚，飞进镜湖上空发光边线；不要传送或直接站到空中。',[record(s,'join',time,{playerId:p.id,team,role,slotId:slot.id})]);
 }
 if(!slot)return error('先找岸边裁判报名。');syncHuman(slot,p,time);
 if(action==='role'){
  if(!['lobby','complete'].includes(s.status))return error('本局角色已锁定，可在下一局轮换。');
  const target=s.slots.find(r=>r.team===slot.team&&r.role===command.role&&r.npc);if(!target)return error('这个位置已有同学。');
  const old={...slot};Object.assign(target,{playerId:old.playerId,npc:false,name:old.name,position:{...old.position},tookOff:old.tookOff,takeoffId:old.takeoffId,landed:false,claimed:false});Object.assign(slot,{playerId:null,npc:true,name:slot.castId});resetBot(s,slot,time);publishSelf(s,p,target,time);return notice('已轮换位置。');
 }
 if(action==='start'){
  if(s.captainId!==p.id)return error('由最先报名的同学开赛。');
  if(s.status==='running'||s.status==='countdown')return error('比赛已经在进行。');
  if(s.status==='complete'&&time-s.finishedAt<45&&s.slots.some(q=>!q.npc&&q.entered&&!q.claimed))return error('还有同学正返回裁判领奖。请领取或退出本场后再开赛；结算最多保留四十五秒。');
  s.id=`quidditch-f:${time}:${s.serial}`;s.status='countdown';s.startAt=time+QUIDDITCH_F_RULES.countdown;s.endAt=s.startAt+QUIDDITCH_F_RULES.duration;s.finishedAt=s.winner=s.result=null;s.scores={amber:0,violet:0};resetBall(s,s.startAt);
  for(const q of s.slots){q.action=q.pending=null;q.readyAt=s.startAt;q.claimed=false;q.outsideAt=null;q.entered=false;q.landed=false;q.landingId=null;if(q.npc)resetBot(s,q,time);}
  return notice('八秒起飞准备，空位由学院嘉宾补齐。飞入场内后才可触球。',[record(s,'start',time)]);
 }
 if(action==='claim'){
  if(s.status!=='complete'||!slot.entered)return error('完成一场实际飞入的比赛后再来领取。');
  if(slot.claimed)return error('本场记录已经领取。');
  if(worldDistance(p.position,s.config.referee)>4.5||p.mode!=='walk'||!p.grounded||!slot.landed)return error('先飞回岸边降落坪，用 F 完成降落，再与裁判领取比赛记录。');
  slot.claimed=true;const reward=record(s,'reward',time,{playerId:p.id,slotId:slot.id,stamp:'academy-quidditch',score:s.scores[slot.team],winner:s.winner}),left=leave(s,p,time);return notice('本场飞行赛已记录。可以重新报名、轮换找球手并再赛一局。',[reward,...left.events]);
 }
 if(s.status!=='running'||time<s.startAt||time>=s.endAt)return error('等待开赛，比赛结束后请回岸边。');
 if(!slot.entered||!airborne(p)||!isInQuidditchF(p.position,s.config))return error('请先完成扫帚起飞，并飞入球场亮线以内。');
 if(busy(slot,time)||time<slot.readyAt)return error('等本次伸手或投掷收招后再操作。');
 if(action==='throw'||action==='pass'){
  if(slot.role!=='chaser'||s.quaffle.ownerId!==slot.id)return error('攻守手持球后才能投掷。');
  schedule(s,slot,action,time);return notice(action==='pass'?'传球准备：继续移动和转向，出手时采用当前瞄准。':'举球蓄势：继续移动瞄准，球会从手边实际飞出。');
 }
 if(action==='reach'){
  if(slot.role!=='chaser')return error('找球手负责金色飞贼，鬼飞球由攻守手争夺。');
  if(s.quaffle.ownerId===slot.id)return error('已经持球，按投球或传球。');
  const owner=s.slots.find(r=>r.id===s.quaffle.ownerId);if(owner?.team===slot.team)return error('队友正在持球，拉开位置准备接应。');
  schedule(s,slot,owner?'steal':'reach',time);return notice(owner?'伸手抢断，对手可以飞开躲避。':'张手接球：接球窗口在起手后开启。');
 }
 if(action==='catch-snitch'){
  if(slot.role!=='seeker')return error('只有找球手可以捕捉金色飞贼。');
  if(time<s.startAt+QUIDDITCH_F_RULES.snitchAfter)return error('飞贼会在开赛二十五秒后现身。');
  schedule(s,slot,action,time);return notice('伸手捕捉，需在接触时仍贴近飞贼。');
 }
 return error('未知飞行赛操作。');
}
function finish(s,reason,time,events){
 s.status='complete';s.finishedAt=time;s.result=reason;s.winner=s.scores.amber===s.scores.violet?'draw':s.scores.amber>s.scores.violet?'amber':'violet';
 for(const q of s.slots){q.action=q.pending=null;q.returning=q.npc;}
 events.push(record(s,'complete',time,{winner:s.winner,reason,scores:{...s.scores}}));
}
function giveBall(s,slot,time,events){s.quaffle.ownerId=slot.id;s.quaffle.velocity={x:0,y:0,z:0};s.quaffle.possessedAt=time;s.quaffle.position=getQuidditchFHand(slot,time);events.push(record(s,'possession',time,{slotId:slot.id,team:slot.team}));}
function aimAt(slot,target,gravity=0,speed=32){const d=sub(target,getQuidditchFHand(slot)),t=Math.hypot(d.x,d.z)/speed;d.y+=.5*gravity*t*t;slot.aimYaw=Math.atan2(-d.x,-d.z);slot.aimPitch=Math.atan2(d.y,Math.hypot(d.x,d.z));}
function stepBot(s,q,time,dt,environment){
 let p=q.body;if(!p)return;
 const formation={x:s.config.center.x-sign(q.team)*24,y:s.config.center.y+(q.role==='seeker'?6:0),z:s.config.center.z+(Number(q.id.at(-1))-1)*13};
 const entry=s.config.entryGate??{x:s.config.center.x-57,y:s.config.center.y-3,z:s.config.center.z-34};
 let target=formation;
 if(!q.passedEntry){target=entry;if(worldDistance(p.position,entry)<3)q.passedEntry=true;}
 if(s.status==='complete'){if(p.mode==='walk'&&!p.action)target={...p.position};else if(!q.returnedGate){target=entry;if(worldDistance(p.position,entry)<3)q.returnedGate=true;}else target={...s.config.landing,y:s.config.landing.y+6};}
 else if(s.status==='running'){
  const owner=s.slots.find(r=>r.id===s.quaffle.ownerId),elapsed=time-s.startAt;
  if(q.role==='seeker')target=time>=s.startAt+25?getQuidditchFSnitch(s.config,elapsed+.45):formation;
  else if(owner?.id===q.id)target={x:s.config.center.x+sign(q.team)*29,y:s.config.center.y-1.2,z:s.config.center.z};
  else if(owner?.team===q.team)target={x:owner.position.x-sign(q.team)*8,y:s.config.center.y,z:s.config.center.z+(q.id.endsWith('1')?-14:14)};
  else if(owner&&q.id.endsWith('2'))target={x:s.config.center.x-sign(q.team)*34,y:s.config.center.y-1.2,z:clamp(owner.position.z,s.config.center.z-15,s.config.center.z+15)};
  else target=owner?add(owner.position,scale(owner.velocity??{x:0,y:0,z:0},.2)):add(s.quaffle.position,scale(s.quaffle.velocity,q.id.endsWith('2')?.18:0));
 }
 if(!q.passedEntry&&s.status!=='complete')target=entry;
 if(!q.launchRequested&&p.mode==='walk'&&s.status!=='lobby'&&s.status!=='complete'){
  const result=startWorldAction(p,{kind:'broom'},time,environment);if(!result.error){p=result.player;q.launchRequested=true;q.takeoffId=p.action.id;}
 }
 const d=sub(target,p.position),horizontal=Math.hypot(d.x,d.z),yaw=horizontal>.15?Math.atan2(-d.x,-d.z):p.yaw;
 if(s.status==='complete'&&p.mode==='fly'&&horizontal<1.2&&p.position.y-s.config.landing.y<9&&!p.action){const result=startWorldAction(p,{kind:'broom'},time,environment);if(!result.error)p=result.player;}
 const pressured=s.quaffle.ownerId===q.id&&s.slots.some(other=>other.team!==q.team&&other.role==='chaser'&&worldDistance(other.position,p.position)<8);
 const input={seq:p.lastSeq+1,forward:horizontal>.75?clamp(horizontal/7,0,.92):0,strafe:0,lift:Math.abs(d.y)>.45?clamp(d.y/5,-.8,.8):0,yaw,pitch:0,sprint:pressured};
 p=advanceWorldPlayer(p,input,dt,time,environment);q.body=p;q.position={...p.position};q.yaw=p.yaw;q.mode=p.mode;q.velocity={...p.velocity};q.broomAction=p.action?clone(p.action):null;
 if(q.takeoffId&&p.mode==='fly')q.tookOff=true;
 if(q.tookOff&&isInQuidditchF(p.position,s.config)){q.entered=true;q.lastValid={...p.position};}
 if(s.quaffle.ownerId===q.id){const goal=s.config.goals.find(g=>g.team!==q.team&&g.id.endsWith('1'));aimAt(q,goal.position,2.4,32);}
 else if(q.action?.operation==='catch-snitch')aimAt(q,s.snitch);
 else if(q.action?.operation==='steal'){const owner=s.slots.find(r=>r.id===s.quaffle.ownerId);if(owner)aimAt(q,getQuidditchFHand(owner,time));}
 if(s.status!=='running'||!q.entered||q.mode!=='fly'||busy(q,time)||time<q.readyAt)return;
 if(q.role==='seeker'){
  aimAt(q,s.snitch);if(time>=s.startAt+90&&worldDistance(getQuidditchFHand(q),s.snitch)<2.0)schedule(s,q,'catch-snitch',time);
 }else if(s.quaffle.ownerId===q.id){
  const goal=s.config.goals.find(g=>g.team!==q.team&&g.id.endsWith('1'));aimAt(q,goal.position,QUIDDITCH_F_RULES.gravity,QUIDDITCH_F_RULES.ballSpeed);
  if(worldDistance(q.position,goal.position)<23)schedule(s,q,'throw',time);
 }else{
  const owner=s.slots.find(r=>r.id===s.quaffle.ownerId);aimAt(q,owner?getQuidditchFHand(owner):s.quaffle.position);
  if(owner&&owner.team!==q.team&&worldDistance(q.position,owner.position)<2.5)schedule(s,q,'steal',time);
  else if(!owner&&worldDistance(q.position,s.quaffle.position)<3.2&&time>s.startAt+4)schedule(s,q,'reach',time);
 }
}
function contact(s,q,time,environment,events){
 const a=q.action,pending=q.pending;if(!a||!pending||time<a.effectAt||time>=a.recoverAt||q.mode!=='fly'||!isInQuidditchF(q.position,s.config))return;
 const ball=s.quaffle,hand=getQuidditchFHand(q,time),facing=worldLookDirection(q.aimYaw??q.yaw,q.aimPitch??0);
 if(pending.operation==='reach'){
  if(!ball.ownerId&&time>=ball.freeAt&&worldDistance(hand,ball.position)<2.5&&dot(facing,norm(sub(ball.position,hand)))>-.4&&clearSegment(hand,ball.position,environment)){giveBall(s,q,time,events);pending.contactDone=true;q.action.recoverAt=time+.08;q.action.endAt=time+.33;}
  return;
 }
 if(pending.contactDone)return;pending.contactDone=true;
 if(pending.operation==='throw'||pending.operation==='pass'){
  if(ball.ownerId!==q.id)return;const speed=pending.operation==='pass'?23:32,velocity=add(scale(facing,speed),scale(q.velocity??{x:0,y:0,z:0},.25));
  if(!clearSegment(q.position,hand,environment))return;
  ball.ownerId=null;ball.position=hand;ball.velocity=velocity;ball.freeAt=time+.18;ball.lastThrow={slotId:q.id,team:q.team,time,operation:pending.operation};events.push(record(s,'throw',time,{slotId:q.id,position:{...hand},velocity:{...velocity},operation:pending.operation}));
 }else if(pending.operation==='steal'){
  const owner=s.slots.find(r=>r.id===ball.ownerId),target=owner&&getQuidditchFHand(owner,time);
  if(owner&&owner.team!==q.team&&time-ball.possessedAt>.5&&worldDistance(hand,target)<=2.7&&dot(facing,norm(sub(target,hand)))>.05&&clearSegment(hand,target,environment))giveBall(s,q,time,events);
  else events.push(record(s,'miss',time,{slotId:q.id,operation:'steal',notice:'对手飞离了伸手范围。'}));
 }else if(pending.operation==='catch-snitch'){
  const gazeOrigin={...q.position,y:q.position.y+1.2};
  if(time>=s.startAt+25&&worldDistance(hand,s.snitch)<=2.1&&dot(facing,norm(sub(s.snitch,gazeOrigin)))>-.15&&clearSegment(hand,s.snitch,environment)){s.scores[q.team]+=50;events.push(record(s,'snitch',time,{slotId:q.id,team:q.team,points:50,position:{...s.snitch}}));finish(s,'snitch',time,events);}
  else events.push(record(s,'miss',time,{slotId:q.id,operation:'catch-snitch',notice:'飞贼已从指尖掠过，继续靠近。'}));
 }
}
function advanceBall(s,time,dt,environment,events){
 const b=s.quaffle,owner=s.slots.find(q=>q.id===b.ownerId);
 if(owner){b.position=getQuidditchFHand(owner,time);return;}
 if(time<b.freeAt&&!b.lastThrow)return;
 const before={...b.position};b.velocity.y-=2.4*dt;b.position=add(b.position,scale(b.velocity,dt));
 const obstacle=!clearSegment(before,b.position,environment);
 if(!obstacle&&b.lastThrow){
  for(const goal of s.config.goals){
   const a=dot(sub(before,goal.position),goal.normal),c=dot(sub(b.position,goal.position),goal.normal);if(a>=0||c<0)continue;
   const t=-a/(c-a),point=add(before,scale(sub(b.position,before),t));
   if(worldDistance(point,goal.position)<=goal.radius-QUIDDITCH_F_RULES.ballRadius){const team=goal.team==='amber'?'violet':'amber';s.scores[team]+=10;events.push(record(s,'goal',time,{team,goalId:goal.id,points:10,position:point,serveTeam:goal.team}));resetBall(s,time,goal.team);return;}
  }
 }
 if(obstacle){b.position=before;b.velocity=scale(b.velocity,-.42);}
 for(const [axis,low,high]of [['x',s.config.center.x-53,s.config.center.x+53],['z',s.config.center.z-29,s.config.center.z+29],['y',24.5,53]])if(b.position[axis]<low||b.position[axis]>high){b.position[axis]=clamp(b.position[axis],low,high);b.velocity[axis]*=-.6;}
 for(const q of s.slots)if(q.action?.operation==='reach'&&!q.pending?.contactDone&&phase(q.action,time)==='contact'&&q.entered&&q.mode==='fly'&&time>=b.freeAt&&segmentDistance(getQuidditchFHand(q,time),before,b.position)<2.5){
  if(dot(worldLookDirection(q.aimYaw??q.yaw,q.aimPitch??0),norm(sub(b.position,q.position)))>-.4&&clearSegment(getQuidditchFHand(q,time),b.position,environment)){giveBall(s,q,time,events);q.pending.contactDone=true;q.action.recoverAt=time+.08;q.action.endAt=time+.33;break;}
 }
}
function publishSelf(s,p,q,time){
 p.quidditch={matchId:s.id,slotId:q.id,team:q.team,role:q.role,status:s.status,entered:q.entered,tookOff:q.tookOff,landed:q.landed,action:q.action?clone(q.action):null,phase:phase(q.action,time),canClaim:s.status==='complete'&&q.entered&&!q.claimed,landing:{...s.config.landing},entryGate:s.config.entryGate?{...s.config.entryGate}:null,outsideAt:q.outsideAt,returnDeadline:q.outsideAt===null?null:q.outsideAt+15};
}
export function advanceQuidditchF(s,{time,players=new Map(),environment={}}={}){
 const events=[];if(!s||!Number.isFinite(time)||time<=s.lastTick)return{events};const elapsed=Math.min(.25,time-s.lastTick),steps=Math.max(1,Math.ceil(elapsed/.025)),dt=elapsed/steps,begin=time-elapsed;s.lastTick=time;
 for(const q of s.slots)if(!q.npc){const p=players.get(q.playerId);if(!p){events.push(...leave(s,{id:q.playerId},time,true).events);continue;}syncHuman(q,p,time);
  if(q.tookOff&&airborne(p)&&isInQuidditchF(q.position,s.config)){q.entered=true;q.lastValid={...q.position};q.outsideAt=null;}
  else if(q.entered&&s.status==='running'){if(q.outsideAt===null){q.outsideAt=time;events.push(record(s,'boundary',time,{playerId:p.id,notice:'已离开球场，十五秒内自行飞回亮线；人物不会被强制拉回。',returnDeadline:time+15}));}if(s.quaffle.ownerId===q.id){s.quaffle.ownerId=null;s.quaffle.position={...(q.lastValid??s.config.center)};s.quaffle.velocity={x:0,y:0,z:0};s.quaffle.freeAt=time+.5;}if(time-q.outsideAt>15)events.push(...leave(s,p,time).events);}
 }
 if((s.status==='running'||s.status==='countdown')&&time>=s.endAt){finish(s,'time',s.endAt,events);}
 for(let i=1;i<=steps;i++){
  const t=begin+i*dt;if(s.status==='countdown'&&t>=s.startAt){s.status='running';events.push(record(s,'whistle',t));}
  s.snitch=getQuidditchFSnitch(s.config,s.startAt===null?0:t-s.startAt);
  for(const q of s.slots){if(q.npc&&s.status!=='lobby')stepBot(s,q,t,dt,environment);if(q.action&&t>=q.action.endAt){q.action=q.pending=null;}}
  if(s.status!=='running')continue;
  for(const q of s.slots){contact(s,q,t,environment,events);if(s.status!=='running')break;}
  if(s.status==='running')advanceBall(s,t,dt,environment,events);
 }
 for(const q of s.slots)if(!q.npc){const p=players.get(q.playerId);if(p)publishSelf(s,p,q,time);}
 return{events};
}
export function publicQuidditchF(s,viewerId,time){
 if(!s)return null;const q=member(s,viewerId),config=s.config;
 return{kind:s.kind,id:s.id,available:config.available,reason:config.reason,status:s.status,captainId:s.captainId,startAt:s.startAt,endAt:s.endAt,finishedAt:s.finishedAt,scores:{...s.scores},winner:s.winner,result:s.result,secondsRemaining:s.endAt===null?300:Math.max(0,Math.ceil(s.endAt-time)),selfSlotId:q?.id??null,self:q?{...playersSelf(q,s,time)}:null,field:{center:{...config.center},halfLength:config.halfLength,halfWidth:config.halfWidth,minY:config.minY,maxY:config.maxY},landing:{...config.landing},referee:{id:config.refereeId,position:{...config.referee}},goals:clone(config.goals),quaffle:clone(s.quaffle),snitch:{position:{...s.snitch},visible:s.startAt!==null&&time>=s.startAt+25&&s.status==='running',availableAt:s.startAt===null?null:s.startAt+25},slots:s.slots.map(r=>({id:r.id,team:r.team,role:r.role,playerId:r.playerId,npc:r.npc,castId:r.castId,name:r.name,position:{...r.position},yaw:r.yaw,aimYaw:r.aimYaw,aimPitch:r.aimPitch,mode:r.mode,entered:r.entered,action:r.action?clone(r.action):null,broomAction:r.npc&&r.broomAction?clone(r.broomAction):null,returning:!!r.returning})),log:clone(s.log),rules:{duration:300,goalScore:10,snitchScore:50,drawAllowed:true,description:'每队1名找球手、2名攻守手；机器人前90秒陪练，之后也会争夺飞贼。'}};
}
function playersSelf(q,s,time){return{slotId:q.id,team:q.team,role:q.role,entered:q.entered,tookOff:q.tookOff,landed:q.landed,phase:phase(q.action,time),canClaim:s.status==='complete'&&q.entered&&!q.claimed};}
