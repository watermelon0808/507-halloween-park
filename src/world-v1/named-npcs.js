import {createWorldAction,getWorldSurface,isWorldPoint,resolveWorldStep,worldDistance} from './game-rules.js';
import {getParadePose,WORLD_PARADE} from './parade-rules.js';

const IDS=['noface','nyanko','hagrid'],SPEED={noface:.65,nyanko:1.05,hagrid:.8};
const RANGE={noface:3.2,nyanko:3.2,hagrid:3.5,'hagrid-creature':2.5};
const GREET={noface:1.4,nyanko:1.2,hagrid:1.2};
const CONTACT_RANGE=1.55;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const yawTo=(from,to)=>Math.atan2(from.x-to.x,from.z-to.z);
const defsOf=v=>Array.isArray(v)?v:v?.characters??getNamedNPCDefinitions(v);
const definition=(definitions,id)=>defsOf(definitions).find(d=>d.id===id);
const validTime=t=>typeof t==='number'&&Number.isFinite(t)&&Math.abs(t)<1e12;
const normal=(p,t)=>p&&isWorldPoint(p.position)&&p.mode==='walk'&&p.grounded===true&&!p.ride&&!(p.giantUntil>t);
const near=(p,s,r=RANGE[s.id]??3)=>!!p&&isWorldPoint(p.position)&&worldDistance(p.position,s.position)<=r;
const contactNear=(p,s)=>near(p,s,CONTACT_RANGE+1e-7);
const busy=(p,t)=>p.action&&t<p.action.endAt;
const result=notice=>({handled:true,notice});
const error=error=>({handled:true,error});

export function getNamedNPCDefinitions(world){return world?.namedNPCs?.characters??[];}

function say(s,line,time,prompt=s.prompt){s.line=line;s.lineAt=time;s.prompt=prompt;}
function phase(s,name,clip,time){
  if(s.phase!==name||s.clip!==clip){s.phase=name;s.clip=clip;s.clipAt=time;delete s.holdAt;s.epoch++;}
}
function idle(s,time){
  s.ownerId=null;s.interaction=null;s.opacity=1;delete s.holdAt;
  phase(s,'idle',s.id==='hagrid-creature'?'creature_idle':s.id==='nyanko'?'rest':'idle',time);
  s._private.waitUntil=time+3.2+(IDS.indexOf(s.id)+1)*.4;
  s.prompt=s.id==='noface'?'E 靠近打招呼':s.id==='nyanko'?'E 请猫咪老师带路':s.id==='hagrid'?'E 领取照料饲料':'E 照料小幻兽';
}
function makeState(id,characterId,p,yaw,time){
  const s={id,characterId,position:{...p},yaw:Number.isFinite(yaw)?yaw:0,phase:'idle',clip:'idle',clipAt:time,line:'',lineAt:time,prompt:'',opacity:1,ownerId:null,epoch:0,interaction:null,_private:{lastAt:time,targetIndex:1,feedHolders:{}}};
  idle(s,time);return s;
}
export function createNamedNPCs(definitions,time){
  if(!validTime(time))throw new TypeError('Invalid named NPC clock');
  const states={};
  for(const id of IDS){const d=definition(definitions,id);if(!d||!isWorldPoint(d.home))continue;states[id]=makeState(id,id,d.home,d.yaw,time);}
  const h=definition(definitions,'hagrid');
  if(states.hagrid&&isWorldPoint(h.creaturePosition)){const s=makeState('hagrid-creature','hagrid',h.creaturePosition,h.yaw,time);s.isCreature=true;states[s.id]=s;}
  return states;
}
function eligibility(p,time){
  if(!p||!isWorldPoint(p.position))return '请先进入园区。';
  if(p.ride)return '请先完成登乘，再来打招呼。';
  if(p.fishing)return '先收好鱼竿，再空出手来打招呼吧。';
  if(p.giantUntil>time)return '先恢复正常体型，我们再慢慢聊。';
  if(p.mode!=='walk'||!p.grounded)return '请先平稳落地，再靠近互动。';
  return null;
}
function startPlayerAction(p,s,kind,prop,time,phases={windup:.35,active:.3,recovery:.45},target=s.position){
  const action=createWorldAction(kind,time,phases,{id:`${p.id}:${s.id}:${kind}:${time}`,actorId:p.id,npcId:s.id,prop,faceYaw:yawTo(p.position,target),origin:{...p.position}});
  p.action=action;return {playerId:p.id,actionId:action.id,effectAt:action.effectAt,endAt:action.endAt,travelEpoch:p.travelEpoch??0,applied:false};
}
function reward(p,id){if(!Array.isArray(p.souvenirs))p.souvenirs=[];if(!p.souvenirs.includes(id))p.souvenirs.push(id);}
function cancelAction(p,time,npcId){
  const a=p?.action;if(a?.npcId!==npcId||time>=a.endAt)return;
  // Keep a short visible recovery when contact is cancelled, rather than
  // snapping the player's reaching arm straight back to idle.
  a.cancelled=true;a.recoverAt=Math.min(a.recoverAt,time);a.endAt=Math.min(a.endAt,time+.25);
}
function resetSession(s,players,time,{returnHome=false,definitions}={}){
  const retract=s.id==='noface'&&['offer','receive'].includes(s.phase),offerTime=Math.min(2.15,Math.max(1.2,time-s.clipAt));
  if(s._private.pending)cancelAction(players.get(s._private.pending.playerId),time,s.id);
  delete s._private.pending;delete s._private.participants;delete s._private.ownerEpoch;
  if(s.id==='nyanko'&&returnHome){const path=definition(definitions,'nyanko')?.path??[];s._private.returnIndex=path.reduce((best,p,i)=>worldDistance(p,s.position)<worldDistance(path[best],s.position)?i:best,0);phase(s,'follow-return','walk',time);s.ownerId=null;s.interaction=null;s.prompt='猫咪老师正在散步返岗';return;}
  phase(s,'recover',retract?'offer':s.id==='hagrid-creature'?'creature_idle':'idle',time);
  s._private.recoverUntil=time+(retract?2.4-offerTime:.35);s.ownerId=null;s.interaction=null;s.prompt='稍等，正在收手';
  if(retract)s.clipAt=time-offerTime;
}
function stillOwner(s,players,time,r=RANGE[s.id]+1){
  const p=players.get(s.ownerId);return normal(p,time)&&near(p,s,r)&&(p.travelEpoch??0)===s._private.ownerEpoch?p:null;
}
function askCloser(s,players,time){
  resetSession(s,players,time);
  const line=s.id==='noface'?'……（他缓缓收回手，示意你再靠近一点。）':s.id==='nyanko'?'点心够不着啦。再靠近一点，本老师等着。':s.id==='hagrid-creature'?'小家伙嗅了嗅，等你把手再靠近一点。':'再靠近一点，我才能把饲料递到你手里。';
  say(s,line,time,'再靠近一点，等收手后按 E 重新互动');
}
function pendingContact(s,players,time,onContact){
  const q=s._private.pending;if(!q)return false;
  const p=players.get(q.playerId),a=p?.action;
  if(!normal(p,time)||(p.travelEpoch??0)!==q.travelEpoch||!q.applied&&(a?.id!==q.actionId||a.cancelled)){resetSession(s,players,time);return false;}
  if(!near(p,s,RANGE[s.id]+.3)||!q.applied&&time+1e-8>=q.effectAt&&!contactNear(p,s)){askCloser(s,players,time);return false;}
  if(!q.applied&&time+1e-8>=q.effectAt){q.applied=true;a.npcContactApplied=true;onContact(p,q);}
  return true;
}
function beginGreeting(s,p,time){
  phase(s,'greet','greet',time);s.ownerId=p.id;s._private.ownerEpoch=p.travelEpoch??0;s.yaw=yawTo(s.position,p.position);
  s._private.greetEnd=time+GREET[s.id];s.interaction={kind:s.id,step:'greet',targetId:p.id};
}

export function interactNamedNPC(states,id,player,{time,environment={},definitions=[]}={}){
  const s=states?.[id];if(!s)return{handled:false};
  if(!validTime(time)||time<s._private.lastAt-1e-7||time>s._private.lastAt+.3||Number.isFinite(player?.updatedAt)&&player.updatedAt>time+.25)return error('互动时间已更新，请再试一次。');
  const invalid=eligibility(player,time);if(invalid)return error(invalid);
  if(['depart','parade','return'].includes(s.phase))return result('这位嘉宾正在参加百鬼夜游，返岗后再来打招呼吧。');
  if(!near(player,s))return error('再靠近一点，才能把东西递到手上。');
  if(busy(player,time))return error('先完成手上的动作，再来互动。');
  if((id!=='noface'||s.phase==='offer')&&!contactNear(player,s))return result('再向前靠近一点，到嘉宾一臂以内，才能把东西真正递到手上。');
  if(id==='hagrid-creature'){
    const h=states.hagrid,token=h?._private.feedHolders[player.id];
    if(!token||(player.travelEpoch??0)!==token.travelEpoch)return result('它轻轻嗅了嗅你。先向旁边的海格领取适合它的饲料吧。');
    if(s.ownerId||h.ownerId&&h.ownerId!==player.id)return result('它正慢慢吃着，等这一位同学照料完就轮到你。');
    s.ownerId=player.id;s._private.ownerEpoch=player.travelEpoch??0;s.yaw=yawTo(s.position,player.position);
    phase(s,'feed','creature_eat',time);s._private.feedStart=time;s._private.pending=startPlayerAction(player,s,'npc-feed','feed',time,{windup:.35,active:.8,recovery:.5});
    s.interaction={kind:'hagrid-care',step:'feed',targetId:player.id};say(s,'小家伙凑近手掌，开始慢慢吃。',time,'正在投喂');
    phase(h,'care','interact',time);h.yaw=yawTo(h.position,s.position);h.ownerId=player.id;h._private.careUntil=time+3;h.interaction={kind:'hagrid-care',step:'care',targetId:s.id};say(h,'手掌放平，别急。它会记住你的温柔。',time,'正在照料');
    return {...result('把饲料送到它嘴边，等它吃完。'),event:{type:'action',playerId:player.id,action:player.action}};
  }
  if(id==='noface'){
    if(s.phase==='offer'&&s.ownerId===player.id){
      if(time+1e-7<s.clipAt+1.2)return result('……（他正在把纸票递到你的面前。）');
      phase(s,'receive','offer',time);s.clipAt=time-1.2;s.holdAt=1.2;s._private.pending=startPlayerAction(player,s,'npc-receive','ticket',time);s._private.releaseAt=null;
      s.interaction={kind:'noface-ticket',step:'receive',targetId:player.id};say(s,'……（他摊开手掌，等你接过纸票。）',time,'伸手接票');
      return {handled:true,event:{type:'action',playerId:player.id,action:player.action}};
    }
    if(!['idle','wander','turn'].includes(s.phase))return result(s.ownerId===player.id?'……（他正缓缓回应，请稍等。）':'……（他正在招呼前面的同学，你可以在旁边等一会儿。）');
    beginGreeting(s,player,time);say(s,'……（他安静地点头，从衣袖中找出一张纸票。）',time,'请等他递出票');return result('无脸男注意到了你。');
  }
  if(id==='nyanko'){
    if(s._private.participants&&['greet','snack','guide','wait','arrival'].includes(s.phase)){
      s._private.participants[player.id]={travelEpoch:player.travelEpoch??0,rewarded:false};s.interaction.participantIds=Object.keys(s._private.participants);say(s,'想跟就一起走，别掉队啊。',time,'跟着猫咪老师走');return result('已加入这次林间带路，跟上猫咪老师。');
    }
    if(!['idle','wander','turn'].includes(s.phase))return result('本老师正在返程，等我站稳了再说。');
    beginGreeting(s,player,time);s._private.participants={[player.id]:{travelEpoch:player.travelEpoch??0,rewarded:false}};s.interaction.participantIds=[player.id];say(s,'有点心？那本老师就带你认认路。',time,'准备递点心');return result('猫咪老师凑过来，准备接点心。');
  }
  if(!['idle','wander','turn','await-feed'].includes(s.phase))return result('海格正照顾旁边的同学，稍等一下就好。');
  if(s._private.feedHolders[player.id])return result('饲料还在你手里。走到旁边的小幻兽面前，按E喂给它吧。');
  beginGreeting(s,player,time);say(s,'来，先闻闻这袋饲料。小家伙喜欢耐心的人。',time,'等海格递出饲料');return result('海格弯下身向你打招呼。');
}

function ground(p,environment){return getWorldSurface(p,environment,.7);}
function move(s,target,dt,time,environment,definitions){
  if(!isWorldPoint(target)||dt<=0)return false;
  const dx=target.x-s.position.x,dz=target.z-s.position.z,d=Math.hypot(dx,dz),step=Math.min(d,(SPEED[s.id]??.65)*Math.min(.25,dt));
  if(d<.025)return true;
  const next={x:s.position.x+dx/d*step,y:s.position.y,z:s.position.z+dz/d*step},floor=ground(next,environment);
  if(!floor||Math.abs(floor.height-s.position.y)>.75)return false;next.y=floor.height;
  const def=definition(definitions,s.characterId),resolved=resolveWorldStep(s.position,next,{...environment,mode:'walk',airborne:false,radius:def?.radius??.35,bodyHeight:def?.height??1.8});
  if(resolved.blocked||resolved.mode!=='walk')return false;
  const turn=angle(s.yaw,yawTo(s.position,target));s.position={...resolved.position};s.yaw+=turn*Math.min(1,dt*8);return d<=step+.025;
}
function daily(s,players,dt,time,environment,definitions){
  if(s.id==='hagrid-creature')return;
  if(['idle','await-feed','turn','wander'].includes(s.phase)&&[...players.values()].some(p=>normal(p,time)&&near(p,s,4))){
    if(['turn','wander'].includes(s.phase))idle(s,time);
    s._private.waitUntil=Math.max(s._private.waitUntil,time+.4);return;
  }
  const d=definition(definitions,s.id),path=d?.path?.filter(isWorldPoint)??[];if(path.length<2)return;
  if(['idle','await-feed'].includes(s.phase)&&time>=s._private.waitUntil){phase(s,'turn','idle',time);s._private.turnUntil=time+.3;s._private.targetIndex%=path.length;}
  const target=path[s._private.targetIndex];
  if(s.phase==='turn'){s.yaw+=angle(s.yaw,yawTo(s.position,target))*Math.min(1,dt*9);if(time>=s._private.turnUntil)phase(s,'wander','walk',time);}
  if(s.phase==='wander'&&move(s,target,dt,time,environment,definitions)){s._private.targetIndex=(s._private.targetIndex+1)%path.length;idle(s,time);}
}
function noface(s,players,time){
  if(['greet','offer'].includes(s.phase)&&!stillOwner(s,players,time)){resetSession(s,players,time);return;}
  if(s.phase==='greet'&&time>=s._private.greetEnd){const start=s._private.greetEnd;phase(s,'offer','offer',start);s.holdAt=1.2;s._private.offerDeadline=start+9.2;s.interaction.step='offer';say(s,'……（纸票停在掌心。他静静等你接过。）',start,'E 伸手接票');}
  if(s.phase==='offer'&&time>s._private.offerDeadline){say(s,'……（他收起纸票，轻轻点头。）',time);resetSession(s,players,time);}
  if(s.phase==='receive'){
    if(!pendingContact(s,players,time,(p,q)=>{reward(p,'noface-ticket');delete s.holdAt;s.clipAt=q.effectAt-1.2;s._private.releaseAt=q.effectAt+1.2;s.interaction.step='received';say(s,'……（他收回空手，向你点头。）',q.effectAt,'已接过夜游纸票');}))return;
    if(s._private.releaseAt&&time>=s._private.releaseAt){delete s._private.pending;phase(s,'celebrate','celebrate',s._private.releaseAt);s._private.celebrateEnd=s._private.releaseAt+1.6;}
  }
  if(s.phase==='celebrate'&&time>=s._private.celebrateEnd)idle(s,time);
}
function cat(s,players,dt,time,environment,definitions){
  const priv=s._private,path=definition(definitions,'nyanko')?.path??[];
  if(priv.participants){
    for(const[id,member]of Object.entries(priv.participants)){const p=players.get(id);if(!normal(p,time)||(p.travelEpoch??0)!==member.travelEpoch||!near(p,s,35))delete priv.participants[id];}
    if(s.interaction)s.interaction.participantIds=Object.keys(priv.participants);
    if(!Object.keys(priv.participants).length){resetSession(s,players,time,{returnHome:true,definitions});return;}
  }
  if(s.phase==='greet'&&!stillOwner(s,players,time)){resetSession(s,players,time,{returnHome:true,definitions});return;}
  if(s.phase==='greet'&&time>=priv.greetEnd){
    const p=stillOwner(s,players,time);if(!p||busy(p,time)){resetSession(s,players,time,{returnHome:true,definitions});return;}
    if(!contactNear(p,s)){askCloser(s,players,time);return;}
    phase(s,'snack','interact',time);priv.snackEnd=time+2;priv.pending=startPlayerAction(p,s,'npc-offer','treat',time);s.interaction.step='snack';say(s,'嗯，点心不错。走吧。',time,'递出点心');
  }
  if(s.phase==='snack'){
    if(priv.pending&&!priv.pending.applied&&!pendingContact(s,players,time,()=>{s.interaction.step='snack-received';}))return;
    if(time>=priv.snackEnd){delete priv.pending;phase(s,'guide','walk',priv.snackEnd);priv.routeIndex=1;s.interaction.step='guide';s.ownerId=null;s.prompt='跟随猫咪老师，同学可按E加入';}
  }
  if(['guide','wait','arrival'].includes(s.phase)){
    const members=Object.entries(priv.participants??{}),lagging=members.find(([id,m])=>!m.rewarded&&!near(players.get(id),s,7));
    if(lagging){phase(s,'wait','idle',time);say(s,'喂，跟紧点！本老师在这儿等你。',time,'靠近后继续带路');s.yaw=yawTo(s.position,players.get(lagging[0]).position);return;}
    if(priv.routeIndex<path.length){
      phase(s,'guide','walk',time);if(move(s,path[priv.routeIndex],dt,time,environment,definitions))priv.routeIndex++;return;
    }
    phase(s,'arrival','idle',time);
    for(const[id,member]of members){const p=players.get(id);if(!member.rewarded&&normal(p,time)&&near(p,s,5)){reward(p,'nyanko-guide');member.rewarded=true;}}
    if(members.every(([,m])=>m.rewarded)){phase(s,'celebrate','celebrate',time);priv.celebrateEnd=time+1.2;s.interaction.step='complete';say(s,'认清这条路了吧？下次可别迷路。',time,'林间带路完成');}
  }
  if(s.phase==='celebrate'&&time>=priv.celebrateEnd){delete priv.participants;priv.returnIndex=Math.max(0,path.length-2);phase(s,'follow-return','walk',priv.celebrateEnd);s.ownerId=null;s.interaction=null;}
  if(s.phase==='follow-return'){
    if(priv.returnIndex<0){idle(s,time);return;}
    if(move(s,path[priv.returnIndex],dt,time,environment,definitions))priv.returnIndex--;
  }
}
function hagrid(s,creature,players,time){
  const priv=s._private;
  for(const[id,token]of Object.entries(priv.feedHolders)){const p=players.get(id);if(!normal(p,time)||(p.travelEpoch??0)!==token.travelEpoch||!near(p,creature??s,25))delete priv.feedHolders[id];}
  if(s.phase==='greet'&&!stillOwner(s,players,time)){resetSession(s,players,time);return;}
  if(s.phase==='greet'&&time>=priv.greetEnd){
    const p=stillOwner(s,players,time);if(!p||busy(p,time)){resetSession(s,players,time);return;}
    if(!contactNear(p,s)){askCloser(s,players,time);return;}
    phase(s,'receive','greet',time);s.holdAt=.6;priv.pending=startPlayerAction(p,s,'npc-receive','feed',time);s.interaction.step='receive-feed';say(s,'接稳了。手掌放平，去和它打个招呼。',time,'接取幼兽饲料');
  }
  if(s.phase==='receive'){
    if(!priv.pending.applied&&!pendingContact(s,players,time,(p,q)=>{priv.feedHolders[p.id]={travelEpoch:q.travelEpoch,issuedAt:q.effectAt};s.interaction.step='feed-received';}))return;
    if(time>=priv.pending.endAt){delete priv.pending;idle(s,time);phase(s,'await-feed','idle',time);say(s,'去旁边的小家伙那里吧，我在这儿看着。',time,'已领饲料后，走近幼兽按E');}
  }
  if(s.phase==='care'&&time>=priv.careUntil){idle(s,time);phase(s,'await-feed','idle',time);}
}
function cub(s,h,players,time){
  const priv=s._private;if(!['feed','happy'].includes(s.phase))return;
  const p=stillOwner(s,players,time,3.1);
  if(!p){resetSession(s,players,time);if(h?.phase==='care')resetSession(h,players,time);return;}
  if(s.phase==='feed'){
    if(priv.pending&&!priv.pending.applied&&!pendingContact(s,players,time,()=>{delete h._private.feedHolders[p.id];s.interaction.step='eating';})){if(h?.phase==='care')resetSession(h,players,time);return;}
    if(time>=priv.feedStart+2){
      if(!priv.pending?.applied){resetSession(s,players,time);return;}
      delete priv.pending;reward(p,'hagrid-care');phase(s,'happy','creature_happy',priv.feedStart+2);priv.happyEnd=priv.feedStart+4;s.interaction.step='happy';say(s,'小幻兽吃完了，轻轻扇动翅膀。',time,'照料完成');if(h)say(h,'你做得很好，它已经把你当朋友啦。',time);
    }
  }
  if(s.phase==='happy'&&time>=priv.happyEnd)idle(s,time);
}
function paradeStep(s,players,dt,time,parade,environment,definitions){
  const priv=s._private,isGuest=s.id!=='hagrid-creature';
  const active=parade&&validTime(parade.startAt)&&environment.dayMode!=='day'&&time>=Math.max(parade.announcementAt??parade.startAt-60,parade.startAt-60)&&time<parade.startAt+WORLD_PARADE.duration;
  if(!isGuest)return false;
  if(active&&priv.paradeId!==parade.id){
    if(priv.pending)cancelAction(players.get(priv.pending.playerId),time,s.id);
    delete priv.pending;delete priv.participants;priv.feedHolders={};priv.paradeId=parade.id;priv.departAt=time;s.ownerId=null;s.interaction=null;phase(s,'depart','walk',time);say(s,s.id==='noface'?'……（他向巡游的灯火望去。）':s.id==='nyanko'?'本老师也去巡游里走一圈。':'我去巡游里向大家打个招呼，待会儿见。',time,'正在前往夜游巡游');
  }
  if(active&&['depart','parade'].includes(s.phase)){
    if(s.phase==='depart'){
      const d=definition(definitions,s.id);move(s,d?.path?.[1]??d?.home,dt,time,environment,definitions);s.opacity=1-smooth((time-priv.departAt)/1.2);
      if(time<priv.departAt+1.2)return true;phase(s,'parade','parade',priv.departAt+1.2);s.prompt='正在参加百鬼夜游';
    }
    const index=Array.isArray(parade.castIds)?parade.castIds.indexOf(s.id):{noface:8,nyanko:14,hagrid:20}[s.id],pose=index>=0?getParadePose(parade,index,time,{sampleGround:p=>ground(p,environment)?.height}):null;
    if(pose){const lateral=pose.finale?0:{noface:1.05,nyanko:-1.2,hagrid:1.4}[s.id];s.position={x:pose.position.x+pose.tangent.z*lateral,y:pose.groundHeight+(s.id==='noface'?.12:0),z:pose.position.z-pose.tangent.x*lateral};s.yaw=pose.yaw;s.opacity=pose.opacity;}
    else s.opacity=0;
    return true;
  }
  if(['depart','parade'].includes(s.phase)){
    const d=definition(definitions,s.id);s.position={...d.home};s.yaw=d.yaw??0;s.opacity=0;phase(s,'return','idle',time);priv.returnAt=time;priv.paradeId=null;s.prompt='嘉宾正在返岗';return true;
  }
  if(s.phase==='return'){s.opacity=smooth((time-priv.returnAt)/1.2);if(time>=priv.returnAt+1.2)idle(s,time);return true;}
  return false;
}
function tick(states,players,dt,time,parade,environment,definitions){
  for(const s of Object.values(states)){
    if(!s?._private)continue;
    if(paradeStep(s,players,dt,time,parade,environment,definitions)){s._private.lastAt=time;continue;}
    if(s.phase==='recover'){if(time>=s._private.recoverUntil)idle(s,time);}
    else if(s.id==='noface')noface(s,players,time);
    else if(s.id==='nyanko')cat(s,players,dt,time,environment,definitions);
    else if(s.id==='hagrid')hagrid(s,states['hagrid-creature'],players,time);
    else if(['depart','parade','return'].includes(states.hagrid?.phase)){
      if(['feed','happy'].includes(s.phase)){resetSession(s,players,time);idle(s,time);}
    }else cub(s,states.hagrid,players,time);
    daily(s,players,dt,time,environment,definitions);s._private.lastAt=time;
  }
}
export function advanceNamedNPCs(states,{time,players=new Map(),parade=null,environment={},definitions=[]}={}){
  const actors=Object.values(states??{}).filter(s=>s?._private);if(!actors.length||!validTime(time)||!(players instanceof Map))return states;
  const last=Math.max(...actors.map(s=>s._private.lastAt));if(time<=last)return states;
  // Bounded fixed substeps make ordinary server ticks and a short pause agree.
  // An offline/future-clock jump does not manufacture completed interactions.
  if(time-last>30){
    const inParade=parade&&validTime(parade.startAt)&&environment.dayMode!=='day'&&time>=parade.announcementAt&&time<parade.startAt+WORLD_PARADE.duration;
    for(const s of actors){
      resetSession(s,players,time);s._private.feedHolders={};idle(s,time);s._private.lastAt=time;
      if(s.id==='hagrid-creature')continue;
      if(inParade){s._private.paradeId=parade.id;phase(s,'parade','parade',parade.startAt);s.opacity=0;}
      else {const d=definition(definitions,s.id);if(d)s.position={...d.home};s._private.paradeId=null;s._private.returnAt=time;phase(s,'return','idle',time);s.opacity=0;}
    }
    tick(states,players,0,time,parade,environment,definitions);return states;
  }
  const count=Math.ceil((time-last)/.05),dt=(time-last)/count;
  for(let i=1;i<=count;i++)tick(states,players,dt,last+(time-last)*i/count,parade,environment,definitions);
  return states;
}
export function publicNamedNPCs(states){
  return Object.values(states??{}).filter(s=>s?._private).map(s=>{
    const out={};for(const key of['id','characterId','isCreature','position','yaw','phase','clip','clipAt','holdAt','line','lineAt','prompt','opacity','ownerId','epoch','interaction'])if(s[key]!==undefined)out[key]=structuredClone(s[key]);return out;
  });
}
