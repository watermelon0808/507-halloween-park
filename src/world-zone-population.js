import { ZONES, ZONE_POOLS } from './seven-zone-layout.js';

const residents={
  sky:['风铃修缮师','云桥巡夜人','浮石下方是云海。先在城内练习起降，再沿外环寻找风向信标。'],
  ocean:['珊瑚抄图员','潮汐守望人','穹顶里可以步行和自由呼吸。向西穿过气闸，才会真正进入游泳海域。'],
  underground:['余烬矿工','回声巡灯人','这里的地面在地下四十二米。扫帚也以深城地面为起点，别朝低矮的岩顶猛冲。'],
  forest:['银叶药师','夜林守路人','先调查兽踪、放下诱饵，再沿地面引导幻兽。白天同行与夜间追逐各有不同节奏。'],
  academy:['禁书馆抄写员','飞行课助教','学院内白天也能练火、水、雷。找球手负责飞贼，另外两位队员负责投球和回防。'],
  ancient:['纸灯匠','三更打更人','先记录证词，再推断鬼影的顺序和元素；错误会先出现反噬预警，调查阶段会保留。'],
  anime:['结界制图师','界门巡检员','主城是集合点。镜廊试炼和荒垣远征各有自己的场地、机关和计时。'],
  trial:['镜廊记录员','晶核巡查员','沿路依次解开晶核封印，终点还有宝匣。不要只盯着眼前的镜面，远端也有路。'],
  expedition:['荒垣修复师','遗垒巡夜人','先读测绘遗页，再用火、雷唤醒双印，最后校准并打开石匣；完成阶段会保存。'],
};

export const WORLD_RESIDENTS=Object.freeze(Object.values({...ZONES,...ZONE_POOLS}).flatMap(zone=>{
  const [archivist,guard,line]=residents[zone.id],house=zone.buildings[3],route=zone.paths[2].points;
  return [
    {id:`resident-${zone.id}-archive`,zoneId:zone.id,name:archivist,role:`${zone.name} · 常驻居民`,position:{x:house.position.x+3.8,y:zone.floor,z:house.position.z+house.depth/2+2.5},greeting:line,accent:0xc2a68b},
    {id:`resident-${zone.id}-patrol`,zoneId:zone.id,name:guard,role:`${zone.name} · 园区巡游`,position:{...route[0],x:route[0].x+3},greeting:`${line} 想返回入口，按 M 选主园区；走进屋里时先收好扫帚。`,route,patrolSpeed:1.15,accent:0x94b4bd},
  ];
}));
