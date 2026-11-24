import {WORLD_V1_DATA as D} from './terrain-data.js';
import {WORLD_LIMITS,worldDistance,createWorldAction,forceWorldTravel,getWorldSurface,isWorldPoint,normalizeWorldDirection} from './game-rules.js';

export const WORLD_REGION_TASKS=Object.freeze({
  sky:{name:'逐风环线',brief:'骑扫帚先绕到第一环西侧，向东穿入；按顺序从指定方向飞过六个风环内圈。完成后按 F 平稳降落、收好扫帚，再向向导交回记录。',type:'rings'},
  forest:{name:'苔角归巢',brief:'慢行观察两处足迹，向苔角灵兽递出月莓，取得信任后带它穿过两道预警荧藤回巢，再近身喂食。奔跑会惊动它，水与冰可安抚荧藤。',type:'adventure',sequence:['observe','offer','escort','feed']},
  underground:{name:'熔流穿越',brief:'前往矿站东侧三道热区，观察橙色预警，等绿色安全窗口再向东穿越。触到喷涌回最近检查点，保留进度。',type:'sequence',sequence:['vent','drain','ignite']},
  ocean:{name:'深海潮门',brief:'从王城西闸进入海域，按顺序潜游穿过三道青色水门；先向西游，再向浅海上升，最后返回领航员。',type:'sequence',sequence:['west','east','crown']},
  academy:{name:'黑月学徒考核',brief:'真实命中炉膛，以火水蒸汽升镜，再用水雷导通；骑扫帚实飞三环并落地，最后躲开守卫预警，完成两次水雷反击。',type:'adventure',sequence:['fire','water','lightning','guardian']},
  ancient:{name:'水街送笺',brief:'依次到纸坊、药铺、茶馆送笺，再返回街口。',type:'deliveries',sequence:['PAPER WORKS-door','HERBAL HOUSE-door','MOON TEA-door']},
  anime:{name:'靶灵试炼',brief:'前往道场北侧，瞄准三只靶灵依次使用火、雷、暗影。施法时可移动，提前离开脚下预警圈。',type:'elements',sequence:['fire','lightning','shadow']},
});
const names={sky:'观风师',forest:'守林人',underground:'矿站站长',ocean:'沉冠领航员',academy:'元素导师',ancient:'水街信使',anime:'道场导师'};
const rideNames={ferris:'月蚀摩天轮售票员',carousel:'幻夜旋转木马售票员',pirate:'幽灵海盗船售票员',coaster:'暗林过山车售票员',drop:'月坠跳楼机售票员'};
export const NPC_INTERACTION_PADDING=.15;
export const DELIVERY_NAMES={'HERBAL HOUSE-door':'本草铺','PAPER WORKS-door':'纸作坊','MOON TEA-door':'月下茶馆'};
const choice=(id,label)=>({id,label});
const position=m=>Array.isArray(m.game)?{x:m.game[0],y:m.game[1],z:m.game[2]}:m.position;
// Authored in world_v1_region_wild.py: major 3.2m, tube .14m.
const SKY_RING_TUBE_RADIUS=.14;
const flightCourse=p=>({epoch:p.travelEpoch??0,previous:null,landingAction:null,landedAt:null});
const signedRing=(p,n)=>(p.x-n.position.x)*n.normal.x+(p.y-n.position.y)*n.normal.y+(p.z-n.position.z)*n.normal.z;
const ringSide=(n,sign=1)=>Math.abs(n.x)>Math.abs(n.z)?n.x*sign>0?'东':'西':n.z*sign>0?'南':'北';
const ringHint=(n,total)=>n?.normal?`下一环 ${n.sequence+1}/${total}，高度 ${n.position.y} 米：从${ringSide(n.normal,-1)}侧进入，向${ringSide(n.normal)}穿出。`:'风环方向资料缺失，请向向导重新领取。';
export function createWorldNPCs({layouts={},rides={},park=null}={}){
  const commonHost=layouts.common?.markers?.find(m=>m.id==='region-host');
  const list=[{id:'entry-guide',regionId:'common',name:'园区引路人',role:'guide',position:commonHost?position(commonHost):{x:6,y:4,z:-84},interactionRadius:4,visibleNPC:true,choices:[choice('travel-menu','查看区域传送'),choice('return','回入口'),...Object.keys(WORLD_REGION_TASKS).map(id=>choice('travel:'+id,names[id]+'所在区域'))]}];
  for(const[id,task]of Object.entries(WORLD_REGION_TASKS)){
    const layout=layouts[id],host=layout?.markers?.find(m=>m.id==='region-host');if(!host)continue;
    list.push({id:id+'-host',regionId:id,name:names[id],role:'region-host',position:position(host),interactionRadius:4,visibleNPC:true,brief:task.brief,choices:[choice('start','开始：'+task.name),choice('status','查看任务进度'),choice('finish','交回记录'),choice('return','返回入口'),choice('travel-menu','查看区域传送'),...Object.keys(WORLD_REGION_TASKS).filter(x=>x!==id).map(x=>choice('travel:'+x,'前往'+names[x]+'所在区域'))]});
    const core=layout.markers.find(m=>m.id==='core-play-entrance');
    if(core)list.push({id:id+'-core',regionId:id,name:task.name,role:'mechanism',position:position(core),interactionRadius:3.5,visibleNPC:false,brief:task.brief,choices:task.type==='sequence'&&id==='forest'?task.sequence.map(x=>choice('step:'+x,({root:'树根',moon:'月纹',owl:'枭纹'})[x])):[choice('status','查看目标')]});
    if(id==='ancient')for(const m of layout.markers.filter(m=>task.sequence.includes(m.id)))list.push({id:id+':'+m.id,markerId:m.id,regionId:id,name:DELIVERY_NAMES[m.id]||m.id.replace('-door',''),role:'delivery',position:position(m),interactionRadius:3,visibleNPC:false,choices:[choice('deliver','递交信笺')]});
    if(id==='academy')for(const m of layout.markers.filter(m=>/^element-lesson-/.test(m.id)))list.push({id:id+':'+m.id,markerId:m.id,regionId:id,name:'元素教学点',role:'lesson',element:task.sequence[Number(m.id.at(-1))],position:position(m),interactionRadius:3,visibleNPC:false,choices:[choice('status','在此释放对应元素')]});
    if(id==='sky')for(const m of layout.markers.filter(m=>m.role==='wind-ring'))list.push({id:id+':'+m.id,markerId:m.id,sequence:m.sequence,regionId:id,name:'风环'+(m.sequence+1),role:'wind-ring',position:position(m),normal:Array.isArray(m.normalNative)?normalizeWorldDirection({x:m.normalNative[0],y:m.normalNative[2],z:-m.normalNative[1]}):null,innerRadius:m.clearRadius-SKY_RING_TUBE_RADIUS,interactionRadius:m.clearRadius,visibleNPC:false,choices:[]});
  }
  list.push({id:'moon-fisher',regionId:'common',name:'月湖钓手',role:'fishing',position:{x:-24,y:8,z:-330},interactionRadius:4,visibleNPC:true,choices:[choice('fish-cast','抛竿'),choice('fish-reel','收线'),choice('fish-stow','收竿'),choice('return','返回入口')]});
  const arenaPosition={x:-224,y:10,z:-675};arenaPosition.y=getWorldSurface(arenaPosition)?.height??arenaPosition.y;
  list.push({id:'academy-arena',regionId:'academy',name:'三对三试炼裁判',role:'arena',position:arenaPosition,interactionRadius:4,visibleNPC:true,choices:[choice('arena-join','加入三对三排队'),choice('arena-leave','退出试炼'),choice('status','查看排队'),choice('return','返回入口')]});
  for(const[id,ride]of Object.entries(rides)){const entrance=ride.boarding?.entrance??ride.entrance;if(!isWorldPoint(entrance))continue;list.push({id:'ride:'+id,regionId:'common',name:rideNames[id]??ride.name??'游乐设施售票员',role:'ride-ticket',rideId:id,position:{...entrance},interactionRadius:4,visibleNPC:true,choices:[choice('ride-board','排队登乘'),choice('ride-leave','下车')]});}
  if(park){
    const point=a=>({x:a[0],y:a[1],z:a[2]});
    if(park.entranceGuide?.position)list.push({id:'park-arrival-host',regionId:'common',name:'月蚀迎宾员',role:'park-guide',position:point(park.entranceGuide.position),interactionRadius:4,visibleNPC:true,accent:0xb993db,brief:'欢迎来到暮光乐园。你现在在入口外广场，左侧是换装室；穿过双塔城门与内闸，就是暮光大街。沿主街抵达湖畔天象剧场，再走水岸和支路进入七个主题区。',choices:[choice('park-info','查看游园说明'),choice('travel-menu','查看区域交通'),choice('return','前往暮光大街')],details:'扫帚已随身配备，按 F 取出，按住 Y 加速。各区的大建筑前有向导，可领取本区项目；地图可直接选择地标、设施和合照区。'});
    if(park.wardrobe?.position)list.push({id:'park-wardrobe-host',regionId:'common',name:'月影裁缝',role:'wardrobe-host',position:point(park.wardrobe.position),interactionRadius:4,visibleNPC:true,accent:0xa47cc7,brief:'这里是入口换装室，可以进屋看看陈列和试装空间。当前试玩统一使用骷髅兵，正式角色与自由搭配会在角色资源完成后开放。',choices:[choice('park-info','了解换装室'),choice('return','前往暮光大街')],details:'已建好换装室建筑与入口。当前尚未开放角色器官、颜色及服饰自定义，暂不提供不能生效的换装按钮。'});
    const colors={sky:0x9acbdf,ocean:0x62b9b0,underground:0xd99753,forest:0x83ad72,academy:0xb7a0df,ancient:0xdba477,anime:0xd67baf};
    for(const landmark of park.landmarks??[]){const task=WORLD_REGION_TASKS[landmark.regionId];if(!task||!landmark.host)continue;list.push({id:'landmark-host:'+landmark.regionId,regionId:landmark.regionId,name:landmark.name+'向导',role:'landmark-host',position:point(landmark.host),interactionRadius:4,visibleNPC:true,accent:colors[landmark.regionId],brief:'这里是'+landmark.name+'。前场和建筑入口可步行探索、合影；本区项目：'+task.brief,details:'建筑支路连接原区域主路。可在这里领取或交回本区记录，按M查看项目与其他地标的位置。',choices:[choice('park-info','查看地标与游园说明'),choice('start','开始：'+task.name),choice('status','查看任务进度'),choice('finish','交回记录'),choice('return','返回暮光大街')]});}
  }
  return list;
}
export function interactWorldNPC(state,npc,choiceId,time,{environment={}}={}){
  const error=message=>({player:state,error:message});if(!npc||worldDistance(state.position,npc.position)>npc.interactionRadius+NPC_INTERACTION_PADDING)return error('请走到交互点附近。');
  if(!choiceId)return{player:state,dialogue:{npcId:npc.id,name:npc.name,text:npc.brief??'请选择服务。',choices:npc.choices}};
  if(!npc.choices.some(c=>c.id===choiceId))return error('无效的选项。');
  if(choiceId==='park-info')return{player:state,dialogue:{npcId:npc.id,name:npc.name,text:npc.details??npc.brief,choices:npc.choices}};
  if(choiceId==='status')return{player:state,dialogue:{npcId:npc.id,name:npc.name,text:questStatus(state),choices:npc.choices}};
  if(choiceId==='travel-menu')return{player:state,dialogue:{npcId:npc.id,name:npc.name,text:'区域传送包含三秒准备与两秒过渡；抵达会中止当前动作。',choices:npc.choices}};
  const landedForRide=environment.quickParkActions&&npc.role==='ride-ticket'&&choiceId==='ride-board'&&state.action?.kind==='zone-transit'&&state.action.applied;
  if(state.ride||!landedForRide&&state.action&&time<state.action.endAt)return error('当前动作尚未结束。');
  const p=structuredClone(state);
  if(choiceId==='return'||choiceId.startsWith('travel:')){
    const id=choiceId==='return'?'entry':choiceId.slice(7),target=id==='ocean'?D.transportNodes.dome:D.transportNodes[id];if(!target)return error('目的地不存在。');const floor=getWorldSurface(target,environment);if(!floor||Math.abs(floor.height-target.y)>.7)return error('目的地暂不可用。');
    p.fishing=null;p.action=createWorldAction('zone-transit',time,{windup:3,active:2,recovery:.7},{id:`${p.id}:travel:${time}`,actorId:p.id,origin:{...p.position},target:{...target},zoneId:id});return{player:p,event:{type:'action',playerId:p.id,action:p.action}};
  }
  const task=WORLD_REGION_TASKS[npc.regionId];
  if(choiceId==='start'&&['region-host','landmark-host'].includes(npc.role)){p.quest.active={regionId:npc.regionId,stage:0,total:task.type==='rings'?6:task.sequence.length,startedAt:time,lastAt:time,...(task.type==='rings'?{_flight:flightCourse(p)}:{})};return{player:p,notice:task.brief};}
  if(choiceId==='finish'){
    const q=p.quest.active;if(!q||q.regionId!==npc.regionId||q.stage<q.total)return error('请先完成本区目标，再返回交回记录。');
    if(q.regionId==='sky'){const floor=getWorldSurface(p.position,environment);if(p.mode!=='walk'||p.grounded!==true||p.giantUntil>time||q._flight?.landedAt==null||q._flight.epoch!==(p.travelEpoch??0)||!floor||Math.abs(floor.height-p.position.y)>.12)return error('请先按 F 平稳降落并收好扫帚，再步行回来封存航迹。');}
    if(!p.quest.completed.includes(npc.regionId))p.quest.completed.push(npc.regionId);p.quest.active=null;return{player:p,notice:task.name+'完成！'+p.quest.completed.length+'/7 区印记已收入游园护照。'+(p.quest.completed.length===3?'萤火尾迹已解锁！':p.quest.completed.length===7?'获得七域夜游大师称号！':'打开右上角护照，选择下一段旅程。')};
  }
  if(choiceId.startsWith('step:')||choiceId==='deliver'){
    const q=p.quest.active;if(!q||q.regionId!==npc.regionId)return error('请先向区域向导领取任务。');if(time-q.lastAt<.6)return error('请完成上一步再操作。');p.action=createWorldAction('contact',time,{windup:.28,active:.22,recovery:.25},{id:`${p.id}:interact:${time}`,actorId:p.id,origin:{...p.position},npcId:npc.id,choice:choiceId,questRegion:npc.regionId});return{player:p,event:{type:'action',playerId:p.id,action:p.action}};
  }
  return{player:p,service:{kind:choiceId,npcId:npc.id,rideId:npc.rideId}};
}
export function questStatus(p){const q=p.quest.active;return q?`${WORLD_REGION_TASKS[q.regionId].name}：${q.stage}/${q.total}；${q.regionId==='sky'&&q.challenge?.notice||WORLD_REGION_TASKS[q.regionId].brief}`:'已记录区域：'+(p.quest.completed.join('、')||'无')+'。先向区域向导领取任务。';}
export function advanceWorldQuest(state,time,npcs){
  let p=state,q=p.quest.active;if(!q)return p;const task=WORLD_REGION_TASKS[q.regionId],a=p.action;let advance=false,reset=false;
  if(task.type==='rings'){
    if(!Number.isFinite(time)||!isWorldPoint(p.position)||q._flight?.previous&&time<q._flight.previous.time)return p;
    p=structuredClone(state);q=p.quest.active;if(a?.kind==='zone-transit'){p.quest.active=null;return p;}
    let course=q._flight??=flightCourse(p),notice=course.notice;
    if(course.epoch!==(p.travelEpoch??0)){q.stage=0;delete q.objectivesCompletedAt;course=q._flight=flightCourse(p);notice='传送或强制移动中断了航迹，请从第一环重新起飞。';}
    const previous=course.previous,normal=p.mode==='fly'&&!p.ride&&!(p.giantUntil>time),dt=previous?time-previous.time:0,continuous=previous&&normal&&previous.normal&&dt>0&&dt<=.3&&worldDistance(previous.position,p.position)<=Math.hypot(WORLD_LIMITS.flySprintSpeed,WORLD_LIMITS.flySprintLiftSpeed)*dt+.2;
    const rings=npcs.filter(n=>n.regionId===q.regionId&&n.role==='wind-ring').sort((a,b)=>a.sequence-b.sequence),n=rings[q.stage];
    if(n?.normal&&Number.isFinite(n.innerRadius)&&continuous){
      const before=signedRing(previous.position,n),after=signedRing(p.position,n);
      if(before<0&&after>=0){const t=-before/(after-before),hit={x:previous.position.x+(p.position.x-previous.position.x)*t,y:previous.position.y+(p.position.y-previous.position.y)*t,z:previous.position.z+(p.position.z-previous.position.z)*t},side=Math.abs((hit.x-n.position.x)*n.normal.z-(hit.z-n.position.z)*n.normal.x)+WORLD_LIMITS.radius,top=Math.abs(hit.y+WORLD_LIMITS.bodyHeight/2-n.position.y)+WORLD_LIMITS.bodyHeight/2;
        advance=Math.hypot(side,top)<=n.innerRadius;notice=advance?`真实穿环 ${q.stage+1}/${q.total}。`:'擦到了风环边缘，这次未计入；绕回进环侧，已通过的风环保留。';
      }else if(before>0&&after<=0)notice='这次是反向穿环；请绕回指定进环侧再试，已通过的风环保留。';
    }else if(previous&&normal&&!continuous&&dt>0)notice='本段航迹不连续，不能计作穿环；请绕回当前环的进环侧重试。';
    course.previous={position:{...p.position},time,normal};
    if(advance){q.stage++;q.lastAt=time;if(q.stage===q.total)q.objectivesCompletedAt=time;}
    course.notice=notice;
    if(q.stage===q.total){
      if(p.mode==='fly'){course.landedAt=null;if(a?.kind!=='broom-land')course.landingAction=null;}
      if(a?.kind==='broom-land'&&a.startAt>=q.objectivesCompletedAt)course.landingAction={id:a.id,endAt:a.endAt};
      if(course.landingAction&&p.mode==='walk'&&p.grounded===true&&!p.action&&time>=course.landingAction.endAt)course.landedAt??=time;
      notice=course.landedAt==null?'六环航迹已完成。飞回向导附近，按 F 平稳降落并收好扫帚，再交回记录。':'已平稳落地，步行到向导身边交回记录，领取天空印记。';
    }else notice=(notice?notice+' ':'')+ringHint(rings[q.stage],q.total);
    q.challenge={regionId:'sky',stage:q.stage,total:q.total,completed:q.stage>=q.total,notice,landed:course.landedAt!=null,targets:rings.map(r=>({id:r.id,position:{...r.position},normal:r.normal?{...r.normal}:null,innerRadius:r.innerRadius,active:r.sequence===q.stage,completed:r.sequence<q.stage}))};
    return p;
  }else if(a&&time>=a.effectAt&&time<a.endAt&&!a.questApplied){
    const n=npcs.find(n=>n.id===a.npcId);
    if(a.kind==='contact'&&n&&worldDistance(p.position,n.position)<=n.interactionRadius){
      if(task.type==='sequence'){advance=a.choice==='step:'+task.sequence[q.stage];reset=!advance;}
      else if(task.type==='deliveries')advance=n.markerId===task.sequence[q.stage];
    }else if(task.type==='elements'&&a.element===task.sequence[q.stage]){
      const point=q.regionId==='academy'?npcs.find(n=>n.role==='lesson'&&n.element===a.element):npcs.find(n=>n.id==='anime-core');advance=!!point&&worldDistance(p.position,point.position)<=point.interactionRadius;
    }
    if(advance||reset){p=structuredClone(p);p.action.questApplied=true;q=p.quest.active;}
  }
  if(advance||reset){if(p===state){p=structuredClone(p);q=p.quest.active;}q.stage=reset?0:Math.min(q.total,q.stage+1);q.lastAt=time;if(q.stage===q.total)q.objectivesCompletedAt=time;}
  return p;
}
export function applyWorldTransit(state,time){const a=state.action;if(a?.kind!=='zone-transit'||time<a.recoverAt||a.applied)return state;const p=forceWorldTravel(state,a.target,time);if(Number.isFinite(a.targetYaw))p.yaw=a.targetYaw;p.action={...a,applied:true};p.travelEpoch=(state.travelEpoch??0)+1;return p;}
