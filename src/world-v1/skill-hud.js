import {WORLD_ELEMENTS,WORLD_GIANT,getWorldActionState} from './game-rules.js';

const names={fire:'火焰',water:'水流',lightning:'雷电',ice:'寒冰',shadow:'暗影'};
const keys={fire:'Z',water:'X',lightning:'C',ice:'1',shadow:'2'};
const exact=value=>Number(value.toFixed(2)).toString();
const remaining=(end,time)=>Number.isFinite(end)?Math.max(0,end-time):0;
const seconds=value=>(Math.ceil(Math.max(0,value)*10-1e-6)/10).toFixed(1)+'秒';

export function skillActionPhase(action,time){
 if(!action||!Number.isFinite(time)||!['startAt','effectAt','recoverAt','endAt'].every(key=>Number.isFinite(action[key])))return null;
 const phase=getWorldActionState(action,time).phase;
 const end=({pending:action.startAt,windup:action.effectAt,active:action.recoverAt,recovery:action.endAt})[phase];
 return end===undefined?null:{phase,remaining:remaining(end,time)};
}

export function getSkillHudState({player=null,time,dayMode='night',mainParkOnly=false,canCastByDay}={}){
 if(!Number.isFinite(time)||mainParkOnly&&dayMode!=='night')return[];
 const action=player?.action,phase=skillActionPhase(action,time),castRemaining=remaining(player?.cooldowns?.cast,time),giantRemaining=remaining(player?.giantUntil,time),giantCooldown=remaining(player?.cooldowns?.giant,time);
 const phaseText=(label='释放')=>phase?({pending:'即将开始',windup:'准备',active:label,recovery:'收招'})[phase.phase]+' '+seconds(phase.remaining):'';
 const available=kind=>!player?'入园后可用':player.ride?'乘坐中':phase?'动作尚未结束':kind==='cast'&&dayMode==='day'&&canCastByDay!==true?'夜晚开放':kind==='giant'&&dayMode==='day'?'夜晚开放':kind==='giant'&&player.mode!=='walk'?'需在地面使用':'可释放';
 const rows=Object.entries(WORLD_ELEMENTS).map(([id,phases])=>{
  const cooldown=phases.windup+phases.active+phases.recovery+.1,own=action?.kind==='element-'+id&&phase,status=[];
  if(own)status.push(phaseText());else if(!castRemaining)status.push(available('cast'));
  if(castRemaining)status.push('共享冷却 '+seconds(castRemaining));
  const title=`${names[id]}：准备${exact(phases.windup)}秒，释放${exact(phases.active)}秒，收招${exact(phases.recovery)}秒。五种元素共享冷却；此技能从开始施法到冷却结束共${exact(cooldown)}秒，动作结束后另有0.1秒间隔。`;
  return{id,selector:`[data-element="${id}"]`,name:names[id],key:keys[id],timing:`释放 ${exact(phases.active)}秒\n共享CD${exact(cooldown)}秒`,status:status.join('\n'),title,phase:own?phase.phase:castRemaining?'cooldown':'idle',cooldownRemaining:castRemaining,activeRemaining:own&&phase.phase==='active'?phase.remaining:0};
 });
 const giantStatus=[];if(action?.kind==='giant'&&phase)giantStatus.push(phaseText('变身'));if(giantRemaining)giantStatus.push('巨化 '+seconds(giantRemaining));if(giantCooldown)giantStatus.push('冷却 '+seconds(giantCooldown));if(!giantStatus.length)giantStatus.push(available('giant'));
 rows.push({id:'giant',selector:'[data-action="giant"]',name:'巨化',key:'G',timing:`持续 ${exact(WORLD_GIANT.duration)}秒\n冷却 ${exact(WORLD_GIANT.cooldown)}秒`,status:giantStatus.join('\n'),title:`巨化：准备${exact(WORLD_GIANT.windup)}秒，变身${exact(WORLD_GIANT.active)}秒，收招${exact(WORLD_GIANT.recovery)}秒。变大效果从准备结束起持续${exact(WORLD_GIANT.duration)}秒；${exact(WORLD_GIANT.cooldown)}秒冷却从开始动作时计时。夜晚在地面、有足够空间时使用。`,phase:action?.kind==='giant'&&phase?phase.phase:giantRemaining?'buff':giantCooldown?'cooldown':'idle',cooldownRemaining:giantCooldown,buffRemaining:giantRemaining});
 const broomOwn=action?.kind?.startsWith('broom-')&&phase,landing=action?.kind==='broom-land',broomStatus=broomOwn?((landing?{pending:'即将降落',windup:'下降',active:'触地',recovery:'收起'}:{pending:'即将起飞',windup:'取出扫帚',active:'升空',recovery:'稳定'})[phase.phase]+' '+seconds(phase.remaining)):!player?'入园后可用':player.ride?'乘坐中':phase?'动作尚未结束':player.mode==='fly'?'飞行中 · F 降落':player.mode!=='walk'?'需在地面起飞':giantRemaining?'巨化结束后起飞':'可起飞';
 rows.unshift({id:'broom',selector:'[data-action="broom"]',name:'扫帚',key:'F',timing:'起飞 2.05秒\n降落随高度变化',status:broomStatus,title:'扫帚：起飞准备1.05秒、升空0.8秒、收招0.2秒，无额外冷却。降落按实际高度计算下降时间，触地后0.15秒稳定、0.75秒收起；请先到安全陆地上方十二米内。',phase:broomOwn?phase.phase:'idle',cooldownRemaining:0});
 return rows;
}

export function createSkillHud(root){
 if(!root)return{update(){return false;}};
 const nodes=new Map([...root.querySelectorAll('button')].map(button=>[button.dataset.element||button.dataset.action,{button,cooldown:button.querySelector('.skill-cooldown')}])) ;
 const doc=root.ownerDocument,countdown=doc?.querySelector('#skill-countdown'),aimSetting=doc?.querySelector('#aim-setting'),dayBroomHint=doc?.querySelector('#day-broom-hint');
 let last=-Infinity,lastDayMode;
 return{update(state){
  if(!Number.isFinite(state?.time)||state.dayMode===lastDayMode&&state.time>=last&&state.time-last<.1-1e-6)return false;last=state.time;lastDayMode=state.dayMode;
  const rows=getSkillHudState(state),hidden=rows.length===0;
  if(root.hidden!==hidden)root.hidden=hidden;
  if(aimSetting&&aimSetting.hidden!==hidden)aimSetting.hidden=hidden;
  if(dayBroomHint&&dayBroomHint.hidden!==!hidden)dayBroomHint.hidden=!hidden;
  for(const row of rows){
   const node=nodes.get(row.id);if(!node)continue;
   if(node.cooldown){const value=row.cooldownRemaining>0?seconds(row.cooldownRemaining):'';if(node.cooldown.textContent!==value)node.cooldown.textContent=value;if(node.cooldown.hidden!==!value)node.cooldown.hidden=!value;}
   const label=`${row.name}，快捷键 ${row.key}。${row.title} 当前：${row.status}`;
   if(node.button.title!==row.title)node.button.title=row.title;
   if(node.button.getAttribute('aria-label')!==label)node.button.setAttribute('aria-label',label);
   if(node.button.dataset.phase!==row.phase)node.button.dataset.phase=row.phase;
  }
  if(countdown){const text=getSkillCountdown(state,rows);if(countdown.textContent!==text)countdown.textContent=text;if(countdown.hidden!==!text)countdown.hidden=!text;}
  return true;
 }};
}

export function getSkillCountdown(state,rows=getSkillHudState(state)){
 const {player,time}=state??{};if(!player||!rows.length||!Number.isFinite(time))return'';
 const phase=skillActionPhase(player.action,time);
 if(phase){const id=player.action.kind.startsWith('element-')?player.action.kind.slice(8):player.action.kind.startsWith('broom-')?'broom':player.action.kind,row=rows.find(row=>row.id===id);if(row)return row.name+' · '+row.status.split('\n')[0];}
 return remaining(player.giantUntil,time)>0?'巨化剩余 '+seconds(player.giantUntil-time):'';
}
