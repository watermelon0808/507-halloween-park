import {createWorldAction,isWorldPoint} from './game-rules.js';

const copy=v=>structuredClone(v),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const angle=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const FAMILIES={costume:'craft',paper:'craft',cargo:'delivery',book:'delivery',repair:'repair',alloy:'alloy',chart:'aim',shell:'memory',herb:'care',care:'care',recipe:'recipe',pressure:'pressure',theatre:'theatre',riddle:'riddle',parry:'parry',prism:'prism'};
const RIDDLES=[{text:'有圆有缺，照水不湿。选月纹杯，将月光倒入台上的空碗。',answer:0},{text:'没有脚却能送船，找风纹杯，把它的回声送入空碗。',answer:1},{text:'生在水中，花开不沾泥。选莲纹杯，把灯影倒入空碗。',answer:2}];
const WORDS={cargo:['青羽邮袋','红封邮袋','金线邮袋'],book:['潮汐卷','星图卷','森林卷'],repair:['弧形银榫','齿形铜榫','尖角黑榫'],costume:['月纹面具','羽翼面具','花纹面具'],paper:['月兔纸','蝠翼纸','莲花纸'],recipe:['月莓','薄荷','星糖'],riddle:['月纹杯','风纹杯','莲纹杯'],shell:['低音贝壳','中音贝壳','高音贝壳']};
const seed=s=>[...s].reduce((a,c)=>(a*31+c.codePointAt(0))>>>0,7);

export function indoorGPoint(room,x=0,n=0,h=0){
 const p=room.room,c=Math.cos(room.yawNative??0),s=Math.sin(room.yawNative??0);
 return{x:p.x+x*c-n*s,y:p.y+h,z:p.z-x*s-n*c};
}
export function isInsideIndoorG(room,p,margin=.2){
 if(!isWorldPoint(p?.position)||p.mode!=='walk'||p.ride||p.quidditch||p.giantUntil>p.updatedAt)return false;
 const q=p.position,c=Math.cos(room.yawNative??0),s=Math.sin(room.yawNative??0),dx=q.x-room.room.x,dn=room.room.z-q.z;
 return Math.abs(dx*c+dn*s)<room.width/2-margin&&Math.abs(-dx*s+dn*c)<room.depth/2-margin&&Math.abs(q.y-room.room.y)<.8;
}
// A resident greeting must not mask the workbench the player has walked up to.
export function indoorGInteractionAt(rooms,p,interactions=[]){
 let nearest=null,best=Infinity;
 for(const n of interactions){
  if(n.role!=='indoor-game-g'||n.id.endsWith(':exit'))continue;
  const room=rooms.find(r=>r.id===n.roomId);
  if(!room?.available||!isInsideIndoorG(room,p))continue;
  const d=distance(p.position,n.position);
  if(d<=n.interactionRadius&&d<best){nearest=n;best=d;}
 }
 return nearest;
}
export function createIndoorGamesG(time,{rooms=[]}={}){
 if(!Number.isFinite(time))throw TypeError('Indoor G requires an authoritative time');
 const ids=new Set();for(const r of rooms){if(ids.has(r.id))throw Error('Duplicate indoor G room '+r.id);ids.add(r.id);if(!FAMILIES[r.kind]||!isWorldPoint(r.room)||!isWorldPoint(r.console))throw TypeError('Invalid indoor G room '+r.id);}
 return{time,rooms:copy(rooms.filter(r=>r.available)),games:new Map(),serial:0};
}
function ownGame(state,p,room,time){
 const key=p.id+':'+room.id;let g=state.games.get(key);
 if(!g){g={id:key,playerId:p.id,roomId:room.id,kind:room.kind,family:FAMILIES[room.kind],phase:'idle',progress:0,round:0,failures:0,serial:0,startedAt:time,updatedAt:time,seen:[],notice:'走进体验屋，在工作台旁按 E 开始。',lastEpoch:p.travelEpoch??0};state.games.set(key,g);}return g;
}
function fixture(room,slot){
 if(room.fixtures?.[slot])return copy(room.fixtures[slot]);
 const w=Math.min(room.width/2-1.05,2.1),d=Math.min(room.depth/2-1.2,2.1);
 return slot==='output'?indoorGPoint(room,w,d):slot==='source'?indoorGPoint(room,-w,d):slot==='target'?{...room.console,y:room.room.y+1.35}:slot.startsWith('item-')?indoorGPoint(room,(Number(slot.at(-1))-1)*Math.min(.75,w*.6),d):copy(room.console);
}
function actionPhase(g,time){return g.pending?(time<g.pending.effectAt?'preparation':time<g.pending.contactEnd?'contact':'recovery'):g.phase==='result'?'result':g.phase;}
function options(g,r,time){
 const a=[],add=(op,name,slot='console',radius=2.4)=>a.push({id:`indoor-g:${r.id}:${op}`,name,position:fixture(r,slot),radius,interactionRadius:radius,roomId:r.id,role:'indoor-game-g'});
 if(!g||['idle','complete'].includes(g.phase)||g.phase==='rest'&&time>=g.readyAt)add('start',g?.phase==='complete'?'重玩：'+r.name:'体验：'+r.name);
 else if(!g.pending){
  if(g.phase==='choose')for(let i=0;i<3;i++)add('pick-'+i,'拿起'+(WORDS[r.kind]?.[i]??['低音贝壳','中音贝壳','高音贝壳'][i]),'item-'+i,2.1);
  if(g.phase==='carry')add('place',g.family==='riddle'?'倾倒杯中的光':'放到标记台','output',1.8);
  if(g.phase==='stamp')add('stamp','在绿光时压下印章','output',1.8);
  if(g.phase==='repair')for(let i=0;i<3;i++)add('turn-'+i,'把零件转动一格','item-'+i,2.1);
  if(g.phase==='repair'&&g.orientations.every((v,i)=>v===g.solution[i]))add('assemble','双手装入对齐的榫片','console',1.8);
  if(g.phase==='hammer')add('hammer','在绿区锻打','console',1.9);
  if(g.phase==='align'&&g.progress>=2)add('lock','稳住镜片并锁定星图','console',1.9);
  if(g.phase==='memory')for(let i=0;i<3;i++)add('note-'+i,'轻触'+WORDS.shell[i],'item-'+i,2.1);
  if(g.phase==='prune')add('prune','在叶脉亮起时修剪','console',1.9);
  if(g.phase==='harvest')add('harvest','托住根部，收下魔草','source',1.8);
  if(g.phase==='clean-food')add('take-food','从托盘拿起洗净的食物','source',1.8);
  if(g.phase==='feed')add('feed','伸出手掌，递出清洁的食物','output',1.8);
  if(g.phase==='craft')add('fold','沿亮起的折线收拢','console',1.9);
  if(g.phase==='launch')add('launch',r.kind==='costume'?'举起面具完成镜前谢幕':'托起灯笼，松手放飞','output',1.8);
  if(g.phase==='ingredients')for(let i=0;i<3;i++)add('ingredient-'+i,'倒入'+WORDS.recipe[i],'item-'+i,2.1);
  if(g.phase==='bake')add('serve','在绿色烘焙区取出点心','console',1.9);
  if(g.phase==='pressure')add('release','松开阀门，释放压力','console',1.9);
  if(g.phase==='theatre')add('pose','跟上节拍，亮出当前影偶','console',2.2);
  if(g.phase==='prism')add('rotate','将棱镜转动一格','console',1.9);
  add('exit','收起道具，退出本轮','console',6);
 }
 return a;
}
export function indoorGameGInteractions(state,p,time=state.time){
 return state.rooms.filter(r=>isInsideIndoorG(r,p)||distance(p.position,r.room)<Math.max(12,r.width*.7)).flatMap(r=>options(state.games.get(p.id+':'+r.id),r,time));
}
function fail(g,time,notice){g.failures++;g.phase='rest';g.readyAt=time+1.25;g.pending=null;g.heldProp=null;g.placedProp=null;g.telegraph=null;g.progress=0;g.notice=notice+'。工作台已安全复位，稍候可重试。';}
function begin(g,r,time){
 const hash=seed(g.id+':'+(++g.round));g.progress=0;g.startedAt=time;g.lastContactAt=time;g.phase={craft:'choose',delivery:'choose',repair:'repair',alloy:'heat',aim:'align',memory:'listen',care:'wash',recipe:'ingredients',pressure:'pressure',theatre:'theatre',riddle:'choose',parry:'warning',prism:'prism'}[g.family];
 g.selected=null;g.expected=hash%3;g.sequence=[hash%3,Math.floor(hash/3)%3,(hash+1)%3,Math.floor(hash/7)%3];g.index=0;g.orientations=[0,0,0];g.solution=[hash%3,(hash+1)%3,(hash+2)%3];g.temperature=0;g.wetUntil=0;g.frozenUntil=0;g.orientation=0;g.pressure=0;g.stir=0;g.aimAccum=0;g.heldProp=null;g.placedProp=null;g.telegraph=null;g.launchAt=null;g.question=hash%RIDDLES.length;
 g.notice={craft:'挑选'+(WORDS[r.kind]?.[g.expected]??'面具')+'。观察工具台的亮线，用动作完成制作。',delivery:'委托需要'+(WORDS[r.kind]?.[g.expected]??'委托物品')+'。拿起真实道具，步行送到另一侧标记台。',repair:'观察三个榫口的目标刻线，分别转动零件，对齐后装入，再以雷电充能。',alloy:'以火球为熔炉加热，温度进入橙色区域后用水淬火；再把握三次锻打。',aim:'瞄准空中的移动星纹，稳定两秒，再压下锁片。',memory:'先听四个贝壳的示范音，再按顺序弹奏。',care:r.kind==='herb'?'水洗叶片、观察叶脉修剪，再双手托起根部移栽。':'先用水清洁食物，再把它拿到照料口缓缓喂出。',recipe:'配方顺序：月莓、薄荷、星糖。依次实际倒入，左右移动准星搅拌，最后观察炉温取出。',pressure:'面向阀门并缓慢左右转动准星加压；压力进入绿区时释放。',theatre:'用准星带动影偶，跟随投影轮廓，再在节拍绿色时完成三次定格。',riddle:RIDDLES[g.question].text,parry:'地面出现符纹时先闪出圈外，核心开放后以暗影击中，再以雷电完成封印。',prism:'水→寒冰稳定镜面；按三次刻线，再以火融化，看到光线穿过晶体才算完成。'}[g.family];
}
function result(g,time,text){g.phase='result';g.until=time+1.1;g.notice=text;g.heldProp=null;g.pending=null;}
function windowValue(g,time,period=2.5){return .5+.5*Math.sin((time-g.startedAt)*Math.PI*2/period);}
function okayBeat(g,time){return windowValue(g,time)>=.64&&windowValue(g,time)<=.93;}
export function indoorGTimingCue(g,time){
 if(!g||!['stamp','hammer','prune','craft','theatre','bake'].includes(g.phase))return null;
 const value=windowValue(g,time+.32);
 // Keep a margin inside the actual scoring window for frame/input delivery.
 return{value,min:.72,max:.86,ready:value>=.72&&value<=.86,hint:'绿色时按 E · 已计入 0.32 秒落手动作'};
}
export function interactIndoorGameG(state,id,p,{time=state.time,sessionPrice=0,charge}={}){
 const bits=typeof id==='string'?id.split(':'):[];if(bits.length!==3||bits[0]!=='indoor-g')return{handled:false};const room=state.rooms.find(r=>r.id===bits[1]);
 if(!room)return{handled:true,error:'这间屋子尚未通过连续步行验证。'};
 if(!Number.isFinite(time)||time<state.time-.02||time>state.time+.3||!isInsideIndoorG(room,p))return{handled:true,error:'请实际步行进入这间屋子，再操作室内物品。'};
 const g=ownGame(state,p,room,time),option=options(g,room,time).find(o=>o.id===id);
 if(!option||distance(p.position,option.position)>option.radius+.12)return{handled:true,error:'请靠近当前可操作的实物。'};
 if(g.pending||p.action&&time<p.action.endAt)return{handled:true,error:'请等手上的动作收好。'};
 const op=bits[2],requiresTicket=op==='start'&&g.phase!=='rest'&&sessionPrice>0;
 if(requiresTicket&&!charge?.(sessionPrice))return{handled:true,error:'余额不足，单轮票价 '+sessionPrice+' 游园币。'};
 if(op==='exit'){g.phase='idle';g.heldProp=null;g.placedProp=null;g.pending=null;g.telegraph=null;g.notice='道具已收回，随时可以重新开始。';return{handled:true,notice:g.notice};}
 const scale=room.heldPropScale??1,pickGrip=room.kind==='cargo'?.8:room.kind==='paper'?.92:.15,targetHeight=op.startsWith('pick-')?1.09+pickGrip*scale:op==='take-food'?1.37:op==='harvest'?.3+.45*scale:op==='launch'?room.kind==='paper'?2:1.8:op==='place'&&g.heldProp?.kind==='satchel'?.825+.8*scale:1.05;
 const action=createWorldAction(op==='feed'?'npc-feed':'contact',time,{windup:op.startsWith('pick')?.42:.32,active:op==='feed'?.85:.35,recovery:.32},{id:`${p.id}:indoor-g:${room.id}:${++g.serial}:${time}`,actorId:p.id,origin:copy(p.position),target:{...option.position,y:option.position.y+targetHeight},indoorGRoomId:room.id,indoorOperation:op,heldProp:g.heldProp?.kind??null,hand:op==='place'||op==='harvest'||op==='assemble'?'both':'right'});
 p.action=action;g.pending={operation:op,actionId:action.id,effectAt:action.effectAt,contactEnd:action.effectAt+.35,endAt:action.endAt,travelEpoch:p.travelEpoch??0,target:copy(option.position),applied:false};return{handled:true,notice:(requiresTicket?'已购票 · '+sessionPrice+' 币。':'')+'正在'+option.name,event:{type:'action',playerId:p.id,action:copy(action)}};
}
function contact(g,r,p,time){
 const a=g.pending;if(!a)return;
 if(a.travelEpoch!==(p.travelEpoch??0)||p.action?.id!==a.actionId&&time<a.endAt||!isInsideIndoorG(r,p)||distance(p.position,a.target)>2.8){g.pending=null;g.notice='手势已中断，道具没有被瞬间提交。请靠近后重新操作。';return;}
 if(time>=a.effectAt&&!a.applied){a.applied=true;const op=a.operation;
  if(op==='start')begin(g,r,a.effectAt);
  else if(op.startsWith('pick-')){const i=Number(op.at(-1)),expected=g.family==='riddle'?RIDDLES[g.question].answer:g.expected;if(i!==expected){fail(g,time,'图案与委托不符，物品仍留在架上');return;}g.selected=i;g.heldProp={kind:g.family==='riddle'?'cup':g.kind==='book'?'book':g.kind==='cargo'?'satchel':g.kind==='costume'?'mask':'lantern',index:i,roomId:r.id,pickedAt:time};g.phase=g.family==='craft'?'craft':'carry';g.progress=0;g.notice=g.family==='craft'?'把准星贴近台上移动的亮线，再趁绿光按 E 完成三次制作。':'道具已经拿在手中，步行到另一侧标记台，靠近后放下。';}
  else if(op==='place'){if(!g.heldProp){fail(g,time,'双手没有持有委托物品');return;}if(g.family==='riddle')result(g,time,'杯中的微光落进碗里，谜底显影。');else if(g.family==='care')result(g,time,'魔草根部顺利落进花盆，枝叶舒展开来。');else{g.placedProp={...g.heldProp,placedAt:time,yaw:p.yaw,height:.825};g.heldProp=null;g.phase='stamp';g.notice='物品已落台。绿光经过时压下印章，完成交接。';}}
  else if(op==='stamp'){if(!okayBeat(g,a.effectAt))fail(g,time,'印章落在亮光到达之前');else result(g,time,'封印清晰落在交接物上，委托完成。');}
  else if(op.startsWith('turn-')){const i=Number(op.at(-1));g.orientations[i]=(g.orientations[i]+1)%3;g.notice='第'+(i+1)+'片零件转到'+g.orientations[i]+'号，目标'+g.solution[i]+'号。';}
  else if(op==='assemble'){if(g.orientations.some((v,i)=>v!==g.solution[i]))fail(g,time,'榫片没有对齐');else{g.phase='charge';g.notice='零件真正装入槽中。以雷电对准修复台的导电晶核充能。';}}
  else if(op==='hammer'){if(!okayBeat(g,a.effectAt)){fail(g,time,'锻锤落点偏离绿色节拍');return;}g.progress++;if(g.progress>=3)result(g,time,'三次锻打落点准确，合金器物已成形。');else g.notice='第'+g.progress+'次锻打成功，继续观察节拍。';}
  else if(op==='lock'){if(g.progress<2)fail(g,time,'星图尚未稳定');else result(g,time,'锁片压下，镜面映出完整星图。');}
  else if(op.startsWith('note-')){const i=Number(op.at(-1));g.lastNote={index:i,at:time};if(i!==g.sequence[g.index]){fail(g,time,'这一枚贝壳的回声与示范不同');return;}g.index++;if(g.index===g.sequence.length)result(g,time,'最后一个音符与王国回声和鸣。');else g.notice='回声相合：'+g.index+'／'+g.sequence.length;}
  else if(op==='prune'){if(!okayBeat(g,a.effectAt)){fail(g,time,'修剪时叶脉尚未亮起');return;}g.phase='harvest';g.notice='叶片修剪完成，走到育苗架旁托住根部。';}
  else if(op==='harvest'){g.heldProp={kind:'seedling',index:0,roomId:r.id,pickedAt:time};g.phase='carry';g.notice='幼苗已经托在掌中，把它放进另一侧花盆。';}
  else if(op==='take-food'){g.heldProp={kind:'food',index:0,roomId:r.id,pickedAt:time};g.phase='feed';g.notice='食物已经放在掌心。走到照料口，放平手掌缓缓递出。';}
  else if(op==='feed')result(g,time,'掌心的食物被轻轻接走，照料对象向你靠近致意。');
  else if(op==='fold'){if(!okayBeat(g,a.effectAt)||g.aimAccum<.3){fail(g,time,'手没有沿着亮线收拢，请跟准星引导再操作');return;}g.progress++;g.aimAccum=0;if(g.progress>=3){g.phase='launch';g.notice='三处制作已经完成，走到展示口举起成品。';}else g.notice='第'+g.progress+'道折线完成，继续跟随下一道。';}
  else if(op==='launch'){g.launchAt=time;g.launchYaw=p.yaw;if(g.kind==='costume')g.placedProp={...g.heldProp,placedAt:time,yaw:p.yaw,height:1.8-.15*(r.heldPropScale??1)};result(g,time,g.kind==='costume'?'面具随举手动作展示，镜前灯带逐一亮起。':'灯笼从掌心抬升，沿屋内挑空缓缓飞起。');}
  else if(op.startsWith('ingredient-')){const i=Number(op.at(-1));if(i!==g.index){fail(g,time,'配料顺序改变了味道，请先月莓再薄荷最后星糖');return;}g.lastIngredient={index:i,at:time};g.index++;if(g.index===3){g.phase='stir';g.lastYaw=p.aimYaw??p.yaw;g.lastStirSign=0;g.notice='配料已真实落锅。左右来回移动准星，完成四次方向交替搅拌。';}}
  else if(op==='serve'){if(!okayBeat(g,a.effectAt))fail(g,time,'出炉时机错过了绿色区');else result(g,time,'香气与热气从锅中升起，亲手做好的点心已经装盘。');}
  else if(op==='release'){if(g.pressure<.58||g.pressure>.8)fail(g,time,g.pressure<.58?'阀压还未达到绿色范围':'阀压已越过绿色范围');else result(g,time,'压力平稳释放，管道里的水轮重新转动。');}
  else if(op==='pose'){if(!okayBeat(g,a.effectAt)||g.aimAccum<.35){fail(g,time,'影偶没有跟上投影或节拍');return;}g.progress++;g.aimAccum=0;if(g.progress===3)result(g,time,'三幕影戏衔接完成，幕布灯光缓缓谢幕。');else g.notice='影戏第'+g.progress+'幕完成，跟随新的投影轮廓。';}
  else if(op==='rotate'){if(g.frozenUntil<=time)g.notice='晶面尚未冻结，用水与寒冰稳定它再转动。';else{g.orientation=(g.orientation+1)%8;g.notice='棱镜停在第'+g.orientation+'号刻线，目标三号。';}}
 }
 if(time>=a.endAt)g.pending=null;
}
function elementHit(g,r,h,time){
 if(g.phase==='wash'){if(h.element!=='water'){g.notice='清洁需要温和的水流，其他元素无法代替。';return;}g.phase='washing';g.until=time+.9;g.notice='清水沿盆壁流走，清洗结束后才可继续。';}
 else if(g.phase==='heat'){if(h.element==='fire'){g.temperature=clamp(g.temperature+.36,0,1.2);g.notice='火球命中炉口，温度上升。橙区后用水淬火。';}else if(h.element==='water'){if(g.temperature>=.65&&g.temperature<=.98){g.phase='quench';g.until=time+1.1;g.notice='水击中热坯，蒸汽升起。等待冷却后锻打。';}else fail(g,time,'淬火温度偏低或过热，工件已安全回收');}else g.notice='用火球加热，再用水淬火。';}
 else if(g.phase==='charge'){if(h.element==='lightning')result(g,time,'电流沿装好的零件连通，修复器重新运转。');else g.notice='导电晶核需要雷电，其他元素无法接通回路。';}
 else if(g.phase==='prism'){if(h.element==='water'){g.wetUntil=time+7;g.notice='镜面有了水膜，七秒内用寒冰冻结。';}else if(h.element==='ice'&&g.wetUntil>time){g.wetUntil=0;g.frozenUntil=time+18;g.notice='镜面已冻结，转动到三号刻线再以火融化。';}else if(h.element==='fire'&&g.frozenUntil>time){if(g.orientation===3){g.phase='melt';g.until=time+1.1;g.notice='火球融化冰面，光线正在穿过晶体。';}else{g.frozenUntil=0;g.notice='刻线未对齐，重新形成水膜与冰面后再试。';}}else g.notice='此步需要水、寒冰、转到三号，然后火的顺序。';}
 else if(g.phase==='counter'&&h.element==='shadow'){g.phase='seal';g.until=time+3;g.notice='暗影揭开了弱点，三秒内以雷电命中同一核心封印。';}
 else if(g.phase==='seal'&&h.element==='lightning')result(g,time,'暗影与雷电衔接，练习结界合拢，守卫收势致礼。');
 else if(g.phase==='counter'||g.phase==='seal')g.notice='先暗影暴露弱点，再以雷电封印。';
}
function targetFor(g,r){return{id:'indoor-g-target:'+r.id+':core',ownerId:g.playerId,roomId:r.id,position:fixture(r,'target'),radius:.72,combattable:true,active:['wash','heat','charge','prism','counter','seal'].includes(g.phase)};}
function guidance(g,r,time){const phase=(time-g.startedAt)*.8+(g.progress??0)*1.7;return indoorGPoint({...r,room:r.console},Math.sin(phase)*.6*(r.worktopWidthScale??1),-.15,1.6+Math.cos(phase*.7)*.2);}
function aiming(p,target,tolerance=.17){const eye={...p.position,y:p.position.y+1.3},dx=target.x-eye.x,dz=target.z-eye.z,dy=target.y-eye.y,h=Math.hypot(dx,dz),yaw=Math.atan2(-dx,-dz),pitch=Math.atan2(dy,h);return Math.abs(angle(p.aimYaw??p.yaw,yaw))<tolerance&&Math.abs((p.aimPitch??p.pitch??0)-pitch)<tolerance;}
export function advanceIndoorGamesG(state,{time,players=new Map(),elementHits=[]}={}){
 const events=[],notices=[];if(!Number.isFinite(time)||time<state.time)return{events,notices};state.time=time;
 for(const g of state.games.values()){
  const p=players.get(g.playerId),r=state.rooms.find(r=>r.id===g.roomId);if(!p||!r)continue;const dt=clamp(time-g.updatedAt,0,.15);g.updatedAt=time;
  if(!isInsideIndoorG(r,p)||(p.travelEpoch??0)!==g.lastEpoch){if(!['idle','rest','complete'].includes(g.phase))fail(g,time,'离开室内、起飞或传送中断了本轮');g.lastEpoch=p.travelEpoch??0;continue;}
  contact(g,r,p,time);
  for(const h of elementHits){if(h.actorId!==p.id||h.targetId!=='indoor-g-target:'+r.id+':core'||!Number.isFinite(h.time??h.at)||Math.abs(time-(h.time??h.at))>.35||typeof h.projectileId!=='string'||g.seen.includes(h.projectileId))continue;g.seen.push(h.projectileId);g.seen=g.seen.slice(-24);elementHit(g,r,h,time);}
  if(g.phase==='align'){g.guidance=guidance(g,r,time);g.progress=clamp(g.progress+(aiming(p,g.guidance)?dt:-dt*.7),0,2.1);}
  else if(g.phase==='listen'){g.playbackIndex=Math.floor((time-g.startedAt)/.8);if(g.playbackIndex>=g.sequence.length){g.phase='memory';g.notice='示范结束，轮到你按实物贝壳回奏四音。';}}
  else if(g.phase==='washing'&&time>=g.until){g.phase=g.kind==='herb'?'prune':'clean-food';g.notice=g.kind==='herb'?'叶片已干净，在亮起的叶脉处完成修剪。':'清洁完成，从托盘拿起食物，再到照料口喂食。';}
  else if(g.phase==='heat'){g.temperature=Math.max(0,g.temperature-dt*.018);if(g.temperature>1.01)fail(g,time,'炉温过高，工件已安全回收');}
  else if(g.phase==='quench'&&time>=g.until){g.phase='hammer';g.notice='淬火结束，观察绿色节拍完成三次锻打。';}
  else if(['craft','theatre'].includes(g.phase)){g.guidance=guidance(g,r,time);g.aimAccum=clamp(g.aimAccum+(aiming(p,g.guidance,.25)?dt:-dt*.5),0,1);}
  else if(g.phase==='stir'){const yaw=p.aimYaw??p.yaw,d=angle(yaw,g.lastYaw);g.lastYaw=yaw;if(Math.abs(d)>.06&&Math.abs(d)<1){const sign=Math.sign(d);if(sign!==g.lastStirSign){g.stir++;g.lastStirSign=sign;}}if(g.stir>=4){g.phase='bake';g.notice='四次交替搅拌完成，炉盘开始转动。绿区取出点心。';}}
  else if(g.phase==='pressure'){const yaw=p.aimYaw??p.yaw,d=g.lastYaw===undefined?0:angle(yaw,g.lastYaw);g.lastYaw=yaw;const atConsole=distance(p.position,r.console)<2.2;g.pressure=clamp(g.pressure+(atConsole&&Math.abs(d)>.015&&Math.abs(d)<.5?Math.abs(d)*.2:0)-dt*.035,0,1.05);if(g.pressure>1)fail(g,time,'压力超过安全线，泄压器已自动复位');}
  else if(g.phase==='warning'){g.telegraph??={position:copy(p.position),radius:1.5,warningAt:time,impactAt:time+1.15};if(time>=g.telegraph.impactAt){if(Math.hypot(p.position.x-g.telegraph.position.x,p.position.z-g.telegraph.position.z)<g.telegraph.radius){fail(g,time,'没有离开预警圈，练习守卫已停止这一轮');}else{g.phase='counter';g.until=time+3;g.notice='闪避成功，三秒内以暗影命中打开的核心。';g.telegraph=null;}}}
  else if(['counter','seal'].includes(g.phase)&&time>=g.until)fail(g,time,'元素衔接窗口已过，重新观察预警再试');
  else if(g.phase==='melt'&&time>=g.until)result(g,time,'三号镜面反射出学院纹章，元素配合完成。');
  else if(g.phase==='result'&&time>=g.until){g.phase='complete';g.completedAt=time;g.notice='体验完成，纪念章已放进游园护照。可以重玩或继续游园。';const souvenir='indoor-g-'+r.id;p.souvenirs??=[];if(!p.souvenirs.includes(souvenir))p.souvenirs.push(souvenir);events.push({type:'indoor-g-complete',playerId:p.id,roomId:r.id,souvenir});}
 }
 return{events,notices};
}
export function publicIndoorGamesG(state,playerId,time=state.time){
 const games=[...state.games.values()].filter(g=>g.playerId===playerId).map(g=>{const r=state.rooms.find(r=>r.id===g.roomId);return{
  roomId:g.roomId,kind:g.kind,family:g.family,phase:g.phase,actionPhase:actionPhase(g,time),startedAt:g.startedAt,completedAt:g.completedAt??null,
  progress:g.progress,index:g.index??0,expected:g.expected,sequence:g.phase==='listen'?copy(g.sequence):undefined,playbackIndex:g.playbackIndex??-1,lastNote:g.lastNote??null,lastIngredient:g.lastIngredient??null,
  orientations:copy(g.orientations??[]),solution:copy(g.solution??[]),temperature:g.temperature??0,pressure:g.pressure??0,stir:g.stir??0,beat:windowValue(g,time),orientation:g.orientation??0,wetUntil:g.wetUntil??0,frozenUntil:g.frozenUntil??0,
  failures:g.failures,notice:g.notice,heldProp:copy(g.heldProp??null),placedProp:copy(g.placedProp??null),guidance:g.guidance?copy(g.guidance):null,telegraph:g.telegraph?copy(g.telegraph):null,launchAt:g.launchAt??null,launchYaw:g.launchYaw??0,target:targetFor(g,r)
 };});
 return{time,rooms:state.rooms.map(({id,regionId,name,kind,roomFunction,room,console,npcCastId,npcSocket,npcWorkSockets,interiorBounds})=>({id,regionId,name,kind,roomFunction,room:copy(room),console:copy(console),npcCastId,npcSocket:copy(npcSocket),npcWorkSockets:copy(npcWorkSockets??[]),interiorBounds:copy(interiorBounds??null)})),games,interactions:state.rooms.flatMap(r=>options(state.games.get(playerId+':'+r.id),r,time)),targets:games.map(g=>g.target).filter(t=>t.active),heldProp:copy(games.find(g=>g.heldProp)?.heldProp??null)};
}
