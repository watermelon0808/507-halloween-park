import {ZONES,ZONE_POOLS,getZoneMissionSpec} from './world-zone-rules.js';
import {SIGNATURE_NAMES} from './zone-variants.js';

const localLore={
  sky:{day:'今天风小，先看清上下风向，再练起飞和落地。',night:'云下的灯不是地面。认准下一座信标，别向岩岛底部俯冲。',tip:'逆航精度赛要从第六环依次飞回第一环，贴近环心更容易拿到好成绩。'},
  ocean:{day:'穹顶里有空气，出城才能游泳。接应时记住幽灵的深度。',night:'海底幽光是向导，不是捷径。它会等你，别隔着穹顶追过去。',tip:'护送时保持八米以内和相近深度。返城要实际穿过西气闸，地图传送不算交接。'},
  underground:{day:'先制动，再冷却。取矿前确认喷口已经熄灭。',night:'红光突然变亮时留意炉温，别带着过热矿核抢上车。',tip:'熔脉值班的冷却不是永久的；过热就回冷却炉，已经拉下的制动不用重做。'},
  forest:{day:'白天的同行挑战需要安静的脚步。慢一点，等苔角兽靠近。',night:'夜林里的兽影会先蓄势再扑来。沿地面环路跑，别用扫帚躲掉追逐。',tip:'白天同行与夜间追逐采用开局规则；中途切昼夜不会突然改变幻兽的习性。'},
  academy:{day:'水先留下湿润，雷随后才有连携。先练清楚动作，再追求速度。',night:'今晚是实验考核。看祭台的元素状态，别只盯着冷却数字。',tip:'水雷实验的最后一座祭台要先水后雷；火会解除湿润，超时可重新用水准备。'},
  ancient:{day:'白天也能查案。记录见证者说了什么，再决定顺序。',night:'鬼影的名号不等于解法。先读这一次的证词，别照着上一轮背答案。',tip:'轮换案件每次的证词与元素线索都自洽。查到的内容可以在 U 面板重新读。'},
  anime:{day:'先观察招式，在预警范围外等它落空，再反击。',night:'裂隙守卫不会一直露出破绽。闪过攻击后抓住短暂窗口。',tip:'专属反击战需要真正躲开预警；水雷连携能帮助延长反击机会，站着连按不行。'},
  trial:{day:'先逆读讲义，再用清水显影，最后校准折光仪。',night:'镜面会发亮，但亮纹不等于已经操作成功。看金色触碰预告。',tip:'白针是现在，金针是准备动作结束后的触点。阶段完成会保存，计时结束后继续当前机关。'},
  expedition:{day:'先查看测绘遗页，再去唤醒两枚古印。',night:'两枚古印没有先后之分；最后那只石匣要等时机。',tip:'火印用火，雷印用雷；双印阶段完成后保存检查点，再去开归途机关石匣。'},
};
const seconds=value=>Math.max(0,Math.round(Number(value)||0));

// Dialogue reads the same public progress as the mission HUD. It grants nothing.
export function getZoneNpcDialogue(npc,{worldZone={},dayMode='day',time=0}={}){
  const id=npc?.zoneId,zone=ZONES[id]||ZONE_POOLS[id],lore=localLore[id];
  if(!zone||!lore||npc.action==='worldPortal')return null;
  const mission=worldZone.mission,own=mission?.id===id?mission:null,spec=own?getZoneMissionSpec(own):null;
  const lines=[lore[(own?.profile||dayMode)==='night'?'night':'day'],lore.tip];
  if(own?.status==='active'){
    const stage=spec.stages?.[own.phase||0];
    lines.unshift(`你正在「${spec.name}」的${stage?.name||'当前阶段'}，已完成 ${own.completed.length}/${spec.targets.length} 个目标。${time<own.recoveryUntil?'检查点正在恢复，稍等片刻。':stage?.instruction||''}`);
    if(own.notes?.length)lines.push(`你已经查到的记录：${own.notes.join(' ')}`);
    if(own.health<100)lines.push(`当前体力 ${own.health}/100。留意预警；需要重试时会保留已经完成的阶段。`);
  }else if(own?.status==='complete'){
    lines.unshift(`你完成了「${spec.name}」。用时 ${seconds(own.completedAt-own.startedAt)} 秒，检查点重试 ${own.mistakes||0} 次，成绩 ${own.summary?.score??own.reward?.score??0}。`);
  }else if(worldZone.completed?.includes(id))lines.unshift('本次入园已经完成过这里的主线，印章在手册里。还可以尝试本区的专属挑战。');
  const record=worldZone.signatureResults?.[id];
  if(record?.latest){const result=record.latest;lines.push(`最近一次「${SIGNATURE_NAMES[id]||'专属挑战'}」：${seconds(result.elapsed)} 秒，${result.mistakes||0} 次重试，${result.score} 分。${record.best?`本次入园最好成绩 ${record.best.score} 分。`:''}`);}
  else if(SIGNATURE_NAMES[id])lines.push(`本区还有「${SIGNATURE_NAMES[id]}」。到入口向导面前查看项目，选择专属挑战；原来的入门项目也保留。`);
  return {greeting:lines[0],lines:[...new Set(lines)],zoneId:id};
}
