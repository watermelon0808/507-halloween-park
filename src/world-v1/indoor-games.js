import {createWorldAction,worldDistance,isWorldPoint} from './game-rules.js';
const KINDS={sky:'wind',ocean:'shell',underground:'pressure',forest:'care',academy:'prism',ancient:'riddle',anime:'parry'};
const clone=v=>structuredClone(v),angle=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b))),flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const QUESTIONS=[{line:'有圆有缺，照水不湿。猜一种天上的景物。',answer:'moon'},{line:'看不见脚步，却能送船、摇铃和吹动旗帜。',answer:'wind'}];
export function createIndoorGames(time,{rooms=[]}={}){
 if(!Number.isFinite(time))throw TypeError('Indoor games require an authoritative clock');return{time,rooms:clone(rooms.filter(r=>r.available&&KINDS[r.id])),games:new Map(),serial:0};
}
function gameFor(state,p,room,time){const key=p.id+':'+room.id;let g=state.games.get(key);if(!g){g={id:key,playerId:p.id,roomId:room.id,kind:KINDS[room.id],phase:'idle',startedAt:time,updatedAt:time,progress:0,noteIndex:0,pressure:0,wetUntil:0,frozenUntil:0,orientation:0,failures:0,notice:'走近室内工作台，按 E 开始。',pending:null,telegraph:null,seen:[],question:(++state.serial)%QUESTIONS.length,lastEpoch:p.travelEpoch??0};state.games.set(key,g);}return g;}
const safe=(p,room)=>p&&p.mode==='walk'&&!p.ride&&!(p.giantUntil>0&&p.giantUntil>p.updatedAt)&&Math.abs(p.position.y-room.room.y)<.75&&flat(p.position,room.room)<7;
function reset(g,time,message){g.phase='rest';g.readyAt=time+1.5;g.pending=null;g.telegraph=null;g.progress=0;g.noteIndex=0;g.pressure=0;g.wetUntil=0;g.frozenUntil=0;g.failures++;g.notice=message+'；稍候可重新尝试。';}
function finish(g,p,time,events){g.phase='complete';g.completedAt=time;g.notice='室内挑战完成，纪念章已收入游园护照。';p.souvenirs??=[];const id='indoor-'+g.roomId;if(!p.souvenirs.includes(id))p.souvenirs.push(id);events.push({type:'indoor-complete',playerId:p.id,roomId:g.roomId,souvenir:id});}
function start(g,time){g.startedAt=time;g.progress=0;g.noteIndex=0;g.pressure=0;g.orientation=0;g.wetUntil=0;g.frozenUntil=0;g.phase={wind:'align',shell:'listen',pressure:'pump',care:'wash',prism:'freeze',riddle:'answer',parry:'warning'}[g.kind];g.notice={wind:'面向罗盘的发光风标，连续稳定瞄准两秒。',shell:'先听完贝壳的示范：低音、高音、中音。',pressure:'压力正在上升，在绿色区间按 E 释放阀门。',care:'瞄准照料台施水清洗，再放平手掌递出草药。',prism:'先水后冰冻结晶面，转到三号刻线，再以火融化。',riddle:QUESTIONS[g.question].line,parry:'脚下符纹开始蓄势，离开预警圈后用暗影反击。'}[g.kind];}
function options(g,room,time){
 const c=room.console,items=[],add=(operation,name,position=c,radius=2.6)=>items.push({id:`indoor:${room.id}:${operation}`,name,position:{...position,y:room.room.y},radius,interactionRadius:radius,roomId:room.id,role:'indoor-game'});
 if(!g||['idle','complete'].includes(g.phase)||g.phase==='rest'&&time>=g.readyAt)add('start',g?.phase==='complete'?'再玩一轮':'体验：'+room.name);
 else if(g.phase==='perform')for(let i=0;i<3;i++)add('note-'+i,['按下低音贝壳','按下中音贝壳','按下高音贝壳'][i],{...c,x:c.x+(i-1)*1.1});
 else if(g.phase==='pump')add('release','松开压力阀');
 else if(g.phase==='feed')add('feed','放平手掌递出草药');
 else if(g.kind==='prism'&&g.phase==='freeze'&&g.frozenUntil>time)add('rotate','转动棱镜到下一刻线');
 else if(g.phase==='answer')Object.entries({moon:'月亮',wind:'风',lotus:'荷花',fish:'鱼'}).forEach(([id,name],i)=>add('answer-'+id,'轻敲：'+name,{...c,x:c.x+(i-1.5)*.8,z:c.z+.5},1.8));
 return items;
}
export function indoorGameInteractions(state,p,time=state.time){return state.rooms.flatMap(r=>options(state.games.get(p.id+':'+r.id),r,time));}
export function interactIndoorGame(state,id,p,{time=state.time}={}){
 const bits=typeof id==='string'?id.split(':'):[];if(bits.length!==3||bits[0]!=='indoor')return{handled:false};const room=state.rooms.find(r=>r.id===bits[1]);if(!room)return{handled:true,error:'这间体验屋还没有通过步行通路验证。'};
 if(!Number.isFinite(time)||time<state.time-.01||time>state.time+.3||!isWorldPoint(p?.position)||!safe(p,room))return{handled:true,error:'请步行进入这间屋子，再操作室内工作台。'};
 const g=gameFor(state,p,room,time),option=options(g,room,time).find(o=>o.id===id);if(!option||flat(p.position,option.position)>option.radius)return{handled:true,error:'请走近当前可操作的机关。'};if(g.pending||p.action&&time<p.action.endAt)return{handled:true,error:'请等手上的动作完成。'};
 const kind=bits[2],action=createWorldAction(kind==='feed'?'npc-feed':'contact',time,{windup:kind==='feed'?.45:.28,active:kind==='feed'?.8:.25,recovery:.25},{id:p.id+':indoor:'+id+':'+time,actorId:p.id,npcId:'indoor-'+room.id,origin:{...p.position},target:{...option.position,y:option.position.y+1.05},indoorOperation:kind});p.action=action;g.pending={actionId:action.id,operation:kind,effectAt:action.effectAt,endAt:action.endAt,travelEpoch:p.travelEpoch??0,applied:false};return{handled:true,notice:'正在操作：'+option.name,event:{type:'action',playerId:p.id,action:clone(action)}};
}
function contact(g,p,time,room,events){
 const a=g.pending;if(!a)return;if(a.travelEpoch!==(p.travelEpoch??0)||p.action?.id!==a.actionId&&time<a.endAt||!safe(p,room)||flat(p.position,room.console)>3.5){g.pending=null;g.notice='手势中断，请走回机关旁重新操作。';return;}
 if(time>=a.effectAt&&!a.applied){a.applied=true;
  if(a.operation==='start')start(g,time);
  else if(a.operation==='release'){if(g.pressure>=.58&&g.pressure<=.78)g.phase='finishing';else reset(g,time,g.pressure<.58?'释放过早，压力还没有到绿色区':'释放过迟，安全阀已泄压');}
  else if(a.operation.startsWith('note-')){const note=Number(a.operation.at(-1)),expected=[0,2,1][g.noteIndex];if(note!==expected)reset(g,time,'音序不对，先重新听一遍低、高、中');else{g.noteIndex++;g.notice='贝壳回声 '+g.noteIndex+'／3';if(g.noteIndex===3)g.phase='finishing';}}
  else if(a.operation==='feed')g.phase='finishing';
  else if(a.operation==='rotate'){g.orientation=(g.orientation+1)%8;g.notice='棱镜停在第 '+g.orientation+' 号刻线，目标是三号。';}
  else if(a.operation.startsWith('answer-')){if(a.operation.slice(7)===QUESTIONS[g.question].answer)g.phase='finishing';else reset(g,time,'这盏灯没有响应，读读灯面的线索再试');}
 }
 if(time>=a.endAt){if(g.phase==='finishing')finish(g,p,time,events);g.pending=null;}
}
function hit(g,h,time){
 if(g.kind==='care'&&g.phase==='wash'){if(h.element==='water'){g.phase='cleaning';g.until=time+.8;g.notice='清水正在沿托盘流走，等清洗完成再递草药。';}else g.notice='清洗需要温和的水流，不要朝幼兽的照料台喷火。';}
 if(g.kind==='prism'&&g.phase==='freeze'){
  if(h.element==='water'){g.wetUntil=time+6;g.notice='晶面已经湿润，六秒内用寒冰冻结水膜。';}
  else if(h.element==='ice'&&g.wetUntil>time){g.frozenUntil=time+12;g.wetUntil=0;g.notice='冰面稳定了，按 E 转到三号刻线，再以火融化。';}
  else if(h.element==='fire'&&g.frozenUntil>time){if(g.orientation===3){g.phase='melting';g.until=time+1.1;g.notice='光线穿过融冰，正在点亮课堂纹章。';}else{g.frozenUntil=0;g.notice='刻线还没有对齐，冰面被融化。重新用水与冰稳定镜面。';}}
  else g.notice='先用水形成水膜，再用寒冰稳定晶面。';
 }
 if(g.kind==='parry'&&h.element==='shadow'&&g.phase==='counter'&&time<g.until){g.phase='salute';g.until=time+.8;g.notice='暗影命中露出的结界核心，演武器正在收势。';}
}
export function advanceIndoorGames(state,{time,players=new Map(),elementHits=[]}={}){
 const events=[],notices=[];if(!Number.isFinite(time)||time<state.time)return{events,notices};state.time=time;
 for(const g of state.games.values()){
  const p=players.get(g.playerId),room=state.rooms.find(r=>r.id===g.roomId);if(!p||!room)continue;const raw=time-g.updatedAt,dt=raw>0&&raw<=.3?raw:0;g.updatedAt=time;
  if(!safe(p,room)||(p.travelEpoch??0)!==g.lastEpoch){if(!['idle','complete','rest'].includes(g.phase))reset(g,time,'离开房间或传送已中止这轮');g.lastEpoch=p.travelEpoch??0;continue;}
  contact(g,p,time,room,events);
  for(const h of elementHits){if(h.actorId!==p.id||h.targetId!=='indoor-'+g.roomId||!Number.isFinite(h.time)||Math.abs(time-h.time)>.35||typeof h.projectileId!=='string'||g.seen.includes(h.projectileId))continue;g.seen.push(h.projectileId);g.seen=g.seen.slice(-32);hit(g,h,time);}
  if(g.phase==='align'){
   const heading=.1*Math.sin((time-g.startedAt)*.6),position={x:room.console.x+.85*Math.cos(heading),y:room.room.y+1.75,z:room.console.z-.85*Math.sin(heading)},dx=position.x-p.position.x,dz=position.z-p.position.z,yaw=Math.atan2(-dx,-dz),pitch=Math.atan2(position.y-p.position.y-1.3,Math.hypot(dx,dz)),still=Math.hypot(p.velocity?.x||0,p.velocity?.z||0)<.7;g.wind={heading,position,yaw,pitch};
   const correct=still&&angle(p.aimYaw??p.yaw,yaw)<.13&&Math.abs((p.aimPitch??p.pitch??0)-pitch)<.13;g.progress=Math.max(0,Math.min(2.2,g.progress+(correct?dt:-dt*.6)));if(g.progress>=2.2)finish(g,p,time,events);
  }else if(g.phase==='listen'&&time-g.startedAt>=3.1){g.phase='perform';g.notice='轮到你：在三个贝壳上奏出低、高、中。';}
  else if(g.phase==='pump'){g.pressure=Math.max(0,(time-g.startedAt)*.27);if(g.pressure>.96)reset(g,time,'压力太高，安全阀自动泄压');}
  else if(g.phase==='cleaning'&&time>=g.until){g.phase='feed';g.notice='托盘已经清洁。走近托盘，放平手掌递出草药。';}
  else if(['melting','salute'].includes(g.phase)&&time>=g.until)finish(g,p,time,events);
  else if(g.phase==='warning'){
   g.telegraph??={position:{...p.position},radius:1.65,warningAt:time,impactAt:time+1.1};if(time>=g.telegraph.impactAt){const a=g.telegraph;g.telegraph=null;if(flat(p.position,a.position)<a.radius)reset(g,time,'没有离开预警符纹，练习器已收回');else{g.phase='counter';g.until=time+2.4;g.notice='躲闪成功，护符打开！用暗影瞄准台上的结界核心。';}}
  }else if(g.phase==='counter'&&time>=g.until){g.phase='warning';g.telegraph=null;g.notice='反击窗口过去了，观察下一次符纹。';}
 }
 return{events,notices};
}
export function publicIndoorGames(state,playerId,time=state.time){
 const games=[...state.games.values()].filter(g=>g.playerId===playerId).map(g=>{const room=state.rooms.find(r=>r.id===g.roomId);return{roomId:g.roomId,kind:g.kind,phase:g.phase,startedAt:g.startedAt,progress:g.progress,requiredProgress:2.2,noteIndex:g.noteIndex,pressure:g.pressure,orientation:g.orientation,wetUntil:g.wetUntil,frozenUntil:g.frozenUntil,failures:g.failures,notice:g.notice,completedAt:g.completedAt??null,wind:g.wind?clone(g.wind):null,telegraph:g.telegraph?clone(g.telegraph):null,target:{id:'indoor-'+g.roomId,ownerId:playerId,position:{...room.console,y:room.room.y+1.35},radius:.85,combattable:true,active:['wash','freeze','counter'].includes(g.phase)}};});
 return{time,rooms:state.rooms.map(({id,name,room,console,npcSocket})=>({id,name,room:clone(room),console:clone(console),npcSocket:clone(npcSocket)})),games,interactions:state.rooms.flatMap(r=>options(state.games.get(playerId+':'+r.id),r,time)),targets:games.map(g=>g.target).filter(t=>t.active)};
}
