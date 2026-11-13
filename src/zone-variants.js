// Pure per-run specifications. Core catalogs, layouts and authored meshes stay fixed.
export const SIGNATURE_ZONES = Object.freeze(['sky','ocean','underground','forest','academy','ancient','anime']);
export const SIGNATURE_NAMES = Object.freeze({sky:'逆航信标精度赛',ocean:'迷航幽灵护送',underground:'熔脉值班',forest:'苔角兽同行',academy:'水雷连携实验',ancient:'三更轮换案件',anime:'裂隙闪避反击'});
const cache = new Map();
const p3 = p => ({x:p.x,y:p.y,z:p.z});
export function variantSeed(value) {
  let seed=2166136261;
  for(const char of String(value))seed=Math.imul(seed^char.charCodeAt(0),16777619);
  return seed>>>0;
}
function shuffled(list,seed) {
  const result=[...list];let random=seed>>>0;
  for(let i=result.length-1;i>0;i--){random=(Math.imul(random,1664525)+1013904223)>>>0;const j=random%(i+1);[result[i],result[j]]=[result[j],result[i]];}
  return result;
}
export function signatureSpec(base,mission) {
  if(!base||mission?.variant!=='signature'||!SIGNATURE_ZONES.includes(base.id))return base;
  const profile=mission.profile==='night'?'night':'day',seed=mission.seed>>>0,key=`${base.id}:${profile}:${seed}`;
  if(cache.has(key))return cache.get(key);
  const spec={...base,name:SIGNATURE_NAMES[base.id],targets:base.targets.map(t=>({...t,position:p3(t.position)})),stages:base.stages.map(s=>({...s})),signature:true};
  if(base.id==='sky') {
    const rings=base.targets.filter(t=>t.kind==='flight').slice().reverse();
    const original=base.targets.find(t=>t.kind==='flight'),origin={x:original.position.x+25,y:original.position.y-7,z:original.position.z+37};
    spec.targets=rings.map((t,i)=>{const a=i?rings[i-1].position:origin,dx=t.position.x-a.x,dz=t.position.z-a.z,l=Math.hypot(dx,dz)||1;return{...t,position:p3(t.position),normal:{x:dx/l,y:0,z:dz/l},approach:{x:t.position.x-dx/l*8,y:t.position.y-1,z:t.position.z-dz/l*8},transferHeight:99,checkpoint:i===2,precisionRadius:1.2};}).concat({...base.targets.at(-1)});
    spec.stages[0]={name:'逆向信标投递',instruction:'从第六环逆向穿到第一环；远距离转场先升到脚点 99 米，移到迎环侧再下降穿环，避开建筑屋顶。环心 1.2 米内记精度命中，最后落地交付。'};
  } else if(base.id==='ocean') {
    const path=[{x:444,y:-46,z:-11},{x:433,y:-51,z:-27},{x:439,y:-48,z:15},{x:449,y:-40,z:-10}];
    spec.duration=0;spec.ordered=true;spec.escort={path,speed:profile==='night'?2.8:2.4,followRadius:8,depthTolerance:3.5};
    spec.stages=[{name:'海底接应护送',instruction:'从西气闸出城，在浅水月珊瑚附近接应水中幽灵；跟随它潜过深槽，保持八米内和相近深度。掉队时它会等待。'},{name:'穿门交接',instruction:'到西门外升到约 −40 米，真实穿过气闸回城，再找沉冠司书按 E 交接；地图传送不能代替穿门。'},{name:'校准返航潮泵',instruction:'回到潮轮，让金色手触预告进入亮窗后按 E 完成调压。'}];
    spec.targets=[{id:'ocean-guide',name:'迷航潜航员',position:p3(path[0]),kind:'escort',stage:0,radius:8,template:'ghost-water'},
      {id:'ocean-return',name:'沉冠司书交接',position:{x:478,y:-42,z:-20},kind:'contact',stage:1,radius:3.4,requireMode:'walk',requireGateReturn:true},
      {...base.targets.at(-1),stage:2}];
  } else if(base.id==='underground') {
    spec.coolingDuration=profile==='night'?28:40;
    spec.stages[1]={name:'限时冷却值班',instruction:`瞄准冷却炉用 X 水流降温；冷却维持 ${spec.coolingDuration} 秒，过热后须重新冷却，制动杆进度保留。`};
    spec.stages[2]={name:'冷炉取矿',instruction:'冷却有效期内赶到矿核，观察喷口间隙按 E 取矿；炉温耗尽会回到冷却阶段。'};
  } else if(base.id==='forest') {
    spec.friendly=profile==='day';spec.duration=240;
    if(spec.friendly){spec.beast={...base.beast,speed:4.8};spec.stages[2]={name:'温和引兽回巢',instruction:'慢行引兽，保持约三到十米；疾跑会让它警戒停步，离太远它会等待。积累三秒信任后一起抵达庇护树。'};}
    else spec.stages[2]={name:'夜林预警追逐',instruction:'幻兽先蓄势再追来；沿地面奔跑，把它引到庇护树。观察扑击预警，及时拉开距离。'};
  } else if(base.id==='academy') {
    spec.targets[2].combo={first:'water',second:'lightning',window:6};
    spec.stages[2]={name:'水雷连携实作',instruction:'瞄准最后祭台先按 X 施水，再在六秒湿润期内按 C 命中雷电；水本身不完成任务，火会蒸干湿润。'};
  } else if(base.id==='ancient') {
    const ghosts=spec.targets.filter(t=>t.kind==='exorcise'),order=shuffled(ghosts,seed),elements=shuffled(['water','lightning','fire'],seed^0x7abc9123);
    order.forEach((t,i)=>{t.order=i;t.element=elements[i];});
    const elementName={water:'水流',lightning:'雷电',fire:'火焰'};
    spec.targets[0].text=`本轮送客次序：${order.map(t=>t.name).join(' → ')}。请按这份证词送行。`;
    spec.targets[1].text=`本轮解咒线索：${order.map(t=>`${t.name}借${elementName[t.element]}归途`).join('；')}。`;
    spec.curseDamage=profile==='day'?10:25;
    spec.stages[0]={name:profile==='day'?'戏台排演取证':'三更案件取证',instruction:'读取本轮两份证词；每次重开案件会更换自洽的身份顺序和元素对应，不能沿用上轮答案。'};
  } else if(base.id==='anime') {
    spec.counterWindow=profile==='night'?3.4:4.5;spec.combat={...base.combat,damage:profile==='night'?25:10};
    spec.targets=spec.targets.map(t=>t.kind==='enemy'?{...t,weakSequence:shuffled(t.weakSequence,seed^variantSeed(t.id))}:t);
    for(let i=1;i<spec.stages.length;i++)spec.stages[i]={name:`闪避反击 · ${i}`,instruction:`先走出守卫预警圈；躲开落击后开放 ${spec.counterWindow} 秒破甲窗口，可命中一次当前弱点。窗口外施法被护甲弹开。`};
  }
  if(cache.size>=128)cache.delete(cache.keys().next().value);cache.set(key,spec);return spec;
}

export function signatureSummary(mission,now) {
  const metrics={...(mission.metrics||{})},elapsed=Math.max(0,now-mission.startedAt);
  const meanError=metrics.rings?metrics.errorSum/metrics.rings:null;
  const score=Math.max(0,Math.round(1200-elapsed-mission.mistakes*50+(metrics.centerHits||0)*25+(metrics.dodges||0)*10));
  return{id:mission.id,variant:'signature',profile:mission.profile,seed:mission.seed,completedAt:now,elapsed,health:mission.health,mistakes:mission.mistakes,score,metrics,...(meanError!==null?{meanRingError:meanError}:{}),title:SIGNATURE_NAMES[mission.id]};
}
